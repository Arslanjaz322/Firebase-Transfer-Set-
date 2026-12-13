/**
 * Google Drive storage for "Records".
 *
 * Everything a user saves (record name, date, notes, images, PDFs) lives in THEIR OWN Google Drive,
 * inside a folder called "Transfer Set Records". Nothing is copied to our servers.
 * We only ask for the `drive.file` scope: the app can see ONLY the files it created itself,
 * never the rest of the user's Drive.
 */

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const ROOT_FOLDER_NAME = "Transfer Set Records";
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/heic", "application/pdf"];

const FOLDER_MIME = "application/vnd.google-apps.folder";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const TOKEN_KEY = "ts.drive.token";
const CONNECTED_KEY = "ts.drive.connected";

/* ------------------------------------------------------------------ types */

export type DriveRecord = {
  id: string;
  name: string;
  /** yyyy-MM-dd chosen by the user */
  date: string;
  notes: string;
  createdTime: string;
  modifiedTime: string;
  webViewLink: string | undefined;
};

export type DriveAttachment = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdTime: string;
  webViewLink: string | undefined;
};

export type ShareState = { shared: boolean; link: string | undefined };

export class DriveAuthError extends Error {
  constructor(message = "Google Drive is not connected.") {
    super(message);
    this.name = "DriveAuthError";
  }
}

type TokenResponse = { access_token?: string; expires_in?: number | string; error?: string; error_description?: string };
type TokenClient = { requestAccessToken: (o?: { prompt?: string }) => void };
type GoogleGlobal = {
  accounts: {
    oauth2: {
      initTokenClient: (c: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type?: string; message?: string }) => void;
        login_hint?: string;
      }) => TokenClient;
      revoke: (token: string, done?: () => void) => void;
    };
  };
};

declare global {
  interface Window {
    google?: GoogleGlobal;
  }
}

/* ------------------------------------------------------------------ pure helpers (unit tested) */

export function escapeQuery(v: string) {
  return v.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export function validateRecord(name: string, date: string): string | null {
  if (!name.trim()) return "Please enter a record name.";
  if (name.trim().length > 120) return "Record names can be at most 120 characters.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date).getTime())) return "Please choose a valid date.";
  return null;
}

export function validateUpload(file: { name: string; type: string; size: number }): string | null {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const isImage = file.type.startsWith("image/");
  if (!isPdf && !isImage) return `“${file.name}” is not an image or PDF.`;
  if (file.size > MAX_UPLOAD_BYTES) return `“${file.name}” is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`;
  if (file.size === 0) return `“${file.name}” is empty.`;
  return null;
}

export function formatBytes(n: number) {
  if (!n) return "0 KB";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function todayISO(d = new Date()) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export type SharePlatform = "whatsapp" | "telegram" | "facebook" | "x" | "linkedin" | "email";

export function shareUrl(platform: SharePlatform, link: string, title: string): string {
  const u = encodeURIComponent(link);
  const t = encodeURIComponent(title);
  switch (platform) {
    case "whatsapp":
      return `https://wa.me/?text=${encodeURIComponent(`${title} ${link}`)}`;
    case "telegram":
      return `https://t.me/share/url?url=${u}&text=${t}`;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case "x":
      return `https://twitter.com/intent/tweet?url=${u}&text=${t}`;
    case "linkedin":
      return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
    case "email":
      return `mailto:?subject=${t}&body=${encodeURIComponent(`${title}\n${link}`)}`;
  }
}

/* ------------------------------------------------------------------ auth (Google Identity Services) */

let gsiLoading: Promise<void> | null = null;

function loadGsi(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Google sign-in only works in the browser."));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gsiLoading) return gsiLoading;
  gsiLoading = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gsiLoading = null;
      reject(new Error("Couldn't load Google sign-in. Check your internet connection."));
    };
    document.head.appendChild(s);
  });
  return gsiLoading;
}

export function googleClientId(): string | undefined {
  const v = import.meta.env["VITE_GOOGLE_CLIENT_ID"] as string | undefined;
  return v && v.trim() ? v.trim() : undefined;
}

type StoredToken = { value: string; exp: number };

function readToken(): StoredToken | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw) as StoredToken;
    return t.exp > Date.now() + 30_000 ? t : null;
  } catch {
    return null;
  }
}

export function hasDriveToken() {
  return typeof window !== "undefined" && !!readToken();
}

export function wasConnectedBefore() {
  try {
    return localStorage.getItem(CONNECTED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Opens Google's consent popup (must be called from a click) or reuses a still-valid token. */
export async function connectDrive(opts: { loginHint?: string | undefined; silent?: boolean } = {}): Promise<string> {
  const existing = readToken();
  if (existing) return existing.value;
  const clientId = googleClientId();
  if (!clientId) throw new Error("Google Drive isn't set up yet: add VITE_GOOGLE_CLIENT_ID (see GOOGLE-DRIVE-SETUP.md).");
  await loadGsi();
  return new Promise<string>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      ...(opts.loginHint ? { login_hint: opts.loginHint } : {}),
      callback: (r) => {
        if (!r.access_token) {
          reject(new DriveAuthError(r.error_description || "Google Drive access was not granted."));
          return;
        }
        const ttl = Number(r.expires_in ?? 3600);
        try {
          sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ value: r.access_token, exp: Date.now() + ttl * 1000 } satisfies StoredToken));
          localStorage.setItem(CONNECTED_KEY, "1");
        } catch {
          /* storage blocked: token still works for this call */
        }
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new DriveAuthError(e.type === "popup_closed" ? "The Google window was closed before finishing." : e.message || "Google Drive access failed.")),
    });
    client.requestAccessToken({ prompt: opts.silent ? "" : wasConnectedBefore() ? "" : "consent" });
  });
}

export function disconnectDrive() {
  const t = readToken();
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(CONNECTED_KEY);
  } catch {
    /* ignore */
  }
  if (t && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(t.value);
}

/* ------------------------------------------------------------------ REST plumbing */

async function authHeader(): Promise<Record<string, string>> {
  const t = readToken();
  if (!t) throw new DriveAuthError("Your Google Drive session ended. Please connect again.");
  return { Authorization: `Bearer ${t.value}` };
}

async function failure(res: Response): Promise<never> {
  if (res.status === 401) {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
    throw new DriveAuthError("Your Google Drive session ended. Please connect again.");
  }
  let msg = `Google Drive error (${res.status}).`;
  try {
    const j = (await res.json()) as { error?: { message?: string } };
    if (j.error?.message) msg = j.error.message;
  } catch {
    /* keep default */
  }
  throw new Error(msg);
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { ...(await authHeader()), ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers as Record<string, string> | undefined) },
  });
  if (!res.ok) return failure(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

type RawFile = {
  id: string;
  name: string;
  mimeType?: string;
  size?: string;
  description?: string;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
  appProperties?: Record<string, string>;
  permissions?: { id: string; type: string; role: string }[];
};

/* ------------------------------------------------------------------ folders & records */

async function ensureRootFolder(): Promise<string> {
  const q = `mimeType='${FOLDER_MIME}' and trashed=false and name='${escapeQuery(ROOT_FOLDER_NAME)}' and appProperties has { key='tsKind' and value='root' }`;
  const found = await api<{ files: RawFile[] }>(`/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`);
  const hit = found.files[0];
  if (hit) return hit.id;
  const made = await api<RawFile>(`/files?fields=id`, {
    method: "POST",
    body: JSON.stringify({ name: ROOT_FOLDER_NAME, mimeType: FOLDER_MIME, appProperties: { tsKind: "root" } }),
  });
  return made.id;
}

function toRecord(f: RawFile): DriveRecord {
  return {
    id: f.id,
    name: f.name,
    date: f.appProperties?.["date"] ?? (f.createdTime ?? "").slice(0, 10),
    notes: f.description ?? "",
    createdTime: f.createdTime ?? "",
    modifiedTime: f.modifiedTime ?? "",
    webViewLink: f.webViewLink,
  };
}

const RECORD_FIELDS = "id,name,description,createdTime,modifiedTime,webViewLink,appProperties";

export async function listRecords(): Promise<DriveRecord[]> {
  const root = await ensureRootFolder();
  const q = `'${root}' in parents and trashed=false and mimeType='${FOLDER_MIME}' and appProperties has { key='tsKind' and value='record' }`;
  const out: DriveRecord[] = [];
  let pageToken = "";
  do {
    const r = await api<{ files: RawFile[]; nextPageToken?: string }>(
      `/files?q=${encodeURIComponent(q)}&fields=nextPageToken,files(${RECORD_FIELDS})&pageSize=200&orderBy=modifiedTime desc${pageToken ? `&pageToken=${pageToken}` : ""}`,
    );
    out.push(...r.files.map(toRecord));
    pageToken = r.nextPageToken ?? "";
  } while (pageToken);
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export async function createRecord(input: { name: string; date: string; notes: string }): Promise<DriveRecord> {
  const err = validateRecord(input.name, input.date);
  if (err) throw new Error(err);
  const root = await ensureRootFolder();
  const f = await api<RawFile>(`/files?fields=${RECORD_FIELDS}`, {
    method: "POST",
    body: JSON.stringify({
      name: input.name.trim(),
      mimeType: FOLDER_MIME,
      parents: [root],
      description: input.notes.trim(),
      appProperties: { tsKind: "record", date: input.date },
    }),
  });
  return toRecord(f);
}

export async function updateRecord(id: string, input: { name: string; date: string; notes: string }): Promise<DriveRecord> {
  const err = validateRecord(input.name, input.date);
  if (err) throw new Error(err);
  const f = await api<RawFile>(`/files/${id}?fields=${RECORD_FIELDS}`, {
    method: "PATCH",
    body: JSON.stringify({ name: input.name.trim(), description: input.notes.trim(), appProperties: { tsKind: "record", date: input.date } }),
  });
  return toRecord(f);
}

/** Moves the record folder (with its files) to the Drive bin, so it can still be restored from Drive. */
export async function deleteRecord(id: string) {
  await api(`/files/${id}`, { method: "PATCH", body: JSON.stringify({ trashed: true }) });
}

/* ------------------------------------------------------------------ attachments */

export async function listAttachments(recordId: string): Promise<DriveAttachment[]> {
  const q = `'${recordId}' in parents and trashed=false and mimeType!='${FOLDER_MIME}'`;
  const r = await api<{ files: RawFile[] }>(
    `/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,size,createdTime,webViewLink)&pageSize=200&orderBy=createdTime`,
  );
  return r.files.map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType ?? "application/octet-stream",
    size: Number(f.size ?? 0),
    createdTime: f.createdTime ?? "",
    webViewLink: f.webViewLink,
  }));
}

export async function uploadAttachment(recordId: string, file: File): Promise<DriveAttachment> {
  const bad = validateUpload(file);
  if (bad) throw new Error(bad);
  const mime = file.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : "application/octet-stream");
  const start = await fetch(`${UPLOAD}/files?uploadType=resumable&fields=id,name,mimeType,size,createdTime,webViewLink`, {
    method: "POST",
    headers: {
      ...(await authHeader()),
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": mime,
      "X-Upload-Content-Length": String(file.size),
    },
    body: JSON.stringify({ name: file.name, parents: [recordId], mimeType: mime }),
  });
  if (!start.ok) return failure(start);
  const session = start.headers.get("Location");
  if (!session) throw new Error("Google Drive did not start the upload.");
  const put = await fetch(session, { method: "PUT", headers: { "Content-Type": mime }, body: file });
  if (!put.ok) return failure(put);
  const f = (await put.json()) as RawFile;
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType ?? mime,
    size: Number(f.size ?? file.size),
    createdTime: f.createdTime ?? "",
    webViewLink: f.webViewLink,
  };
}

/** Splits "scan.final.pdf" into ["scan.final", ".pdf"] so renaming never drops the extension. */
export function splitFileName(name: string): [string, string] {
  const i = name.lastIndexOf(".");
  return i > 0 && i >= name.length - 6 ? [name.slice(0, i), name.slice(i)] : [name, ""];
}

export function validateFileName(base: string): string | null {
  const t = base.trim();
  if (!t) return "Please enter a file name.";
  if (t.length > 120) return "File names can be at most 120 characters.";
  if (/[\\/]/.test(t)) return "File names can't contain slashes.";
  return null;
}

/** Renames a file that is already saved in Google Drive. Keeps the original extension. */
export async function renameAttachment(a: Pick<DriveAttachment, "id" | "name">, newBase: string): Promise<DriveAttachment> {
  const err = validateFileName(newBase);
  if (err) throw new Error(err);
  const [, ext] = splitFileName(a.name);
  const f = await api<RawFile>(`/files/${a.id}?fields=id,name,mimeType,size,createdTime,webViewLink`, {
    method: "PATCH",
    body: JSON.stringify({ name: `${newBase.trim()}${ext}` }),
  });
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType ?? "application/octet-stream",
    size: Number(f.size ?? 0),
    createdTime: f.createdTime ?? "",
    webViewLink: f.webViewLink,
  };
}

export async function deleteAttachment(id: string) {
  await api(`/files/${id}`, { method: "PATCH", body: JSON.stringify({ trashed: true }) });
}

export async function fetchFileBlob(id: string): Promise<Blob> {
  const res = await fetch(`${API}/files/${id}?alt=media`, { headers: await authHeader() });
  if (!res.ok) return failure(res);
  return res.blob();
}

export async function downloadAttachment(a: Pick<DriveAttachment, "id" | "name">) {
  const blob = await fetchFileBlob(a.id);
  const url = URL.createObjectURL(blob);
  const el = document.createElement("a");
  el.href = url;
  el.download = a.name;
  document.body.appendChild(el);
  el.click();
  el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Downloads every file of a record, one after another. */
export async function downloadAll(items: Pick<DriveAttachment, "id" | "name">[]) {
  for (const a of items) {
    await downloadAttachment(a);
    await new Promise((r) => setTimeout(r, 400));
  }
}

/* ------------------------------------------------------------------ sharing */

export async function getShareState(id: string): Promise<ShareState> {
  const f = await api<RawFile>(`/files/${id}?fields=webViewLink,permissions(id,type,role)`);
  return { shared: !!f.permissions?.some((p) => p.type === "anyone"), link: f.webViewLink };
}

/** "Anyone with the link can view". Works for a single file or a whole record folder. */
export async function enableSharing(id: string): Promise<ShareState> {
  await api(`/files/${id}/permissions`, { method: "POST", body: JSON.stringify({ type: "anyone", role: "reader" }) });
  return getShareState(id);
}

export async function disableSharing(id: string): Promise<ShareState> {
  try {
    await api(`/files/${id}/permissions/anyoneWithLink`, { method: "DELETE" });
  } catch (e) {
    if (e instanceof DriveAuthError) throw e;
    /* already private */
  }
  return getShareState(id);
}

/** Share with one specific person by email (Drive also emails them). */
export async function shareWithEmail(id: string, email: string) {
  await api(`/files/${id}/permissions?sendNotificationEmail=true`, {
    method: "POST",
    body: JSON.stringify({ type: "user", role: "reader", emailAddress: email.trim() }),
  });
}
