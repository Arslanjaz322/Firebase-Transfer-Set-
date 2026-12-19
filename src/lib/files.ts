import { queryOptions } from "@tanstack/react-query";

import { api } from "@/lib/api";

/** All reads/writes go through the site's API as the signed-in user; the server only returns that user's own rows. */

export type FileSummary = {
  id: string;
  name: string;
  filled_count: number;
  created_at: string;
  updated_at: string;
};

export type ActivityItem = {
  id: string;
  document_id: string | null;
  document_name: string;
  action: "created" | "saved" | "renamed" | "deleted";
  details: string | null;
  created_at: string;
};

/** "Field save": the saved filled-in details. (The query key stays ["files"] so existing refreshes keep working.) */
export const filesQuery = () =>
  queryOptions({
    queryKey: ["files"],
    queryFn: (): Promise<FileSummary[]> => api<FileSummary[]>("fields.list"),
  });

/** "File save": the saved generated pages of a chosen category. */
export type FileSaveSummary = {
  id: string;
  name: string;
  cat_names: string;
  page_count: number;
  created_at: string;
  updated_at: string;
};

export const fileSavesQuery = () =>
  queryOptions({
    queryKey: ["filesaves"],
    queryFn: (): Promise<FileSaveSummary[]> => api<FileSaveSummary[]>("filesaves.list"),
  });

export type SaveKind = "fields" | "files";
export type KindPlan = {
  used: number;
  free: number;
  unlimited: boolean;
  expiresAt: string | null;
  expired: boolean;
  canPay: boolean;
  pending: boolean;
  price: { amount: number; currency: string } | null;
};
export type PayMethodInfo = { id: "easypaisa" | "jazzcash" | "bank"; label: string; account: string; qr: boolean };
export type Plan = {
  country: string | null;
  fields: KindPlan;
  files: KindPlan;
  payInfo: { accountName: string; methods: PayMethodInfo[]; note: string } | null;
};

export const planQuery = () =>
  queryOptions({
    queryKey: ["plan"],
    queryFn: (): Promise<Plan> => api<Plan>("plan.get"),
  });

export type PaymentRow = {
  id: string;
  kind: SaveKind;
  amount: number;
  currency: string;
  method: string;
  txn_ref: string;
  status: "pending" | "approved" | "rejected";
  note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

/** The owner's QR image for a payment method (null if none was uploaded). */
export async function getPayQr(method: string) {
  return api<string | null>("payments.qr", { method });
}

export async function createPayment(input: { kind: SaveKind; method: string; txn_ref: string; sender: string; proof?: string }) {
  return api<{ id: string; status: "pending" }>("payments.create", input);
}

export type FileSaveRow = {
  id: string;
  name: string;
  cat_names: string;
  page_count: number;
  updated_at: string;
  cats: string[];
  form: { form?: Record<string, string>; applied?: Record<string, string>; shown?: string[] };
  pages: unknown[];
};

export type FileSavePayload = {
  cats: string[];
  catNames: string[];
  pages: unknown[];
  form?: Record<string, string> | undefined;
  applied?: Record<string, string> | undefined;
  shown?: string[] | undefined;
};

export async function getFileSave(id: string) {
  return api<FileSaveRow | null>("filesaves.get", { id });
}
export async function createFileSave(name: string, data: FileSavePayload) {
  return api<{ id: string; name: string }>("filesaves.create", { name: name.trim(), data });
}
export async function updateFileSave(id: string, data: FileSavePayload) {
  await api("filesaves.update", { id, data });
}
export async function renameFileSave(id: string, name: string) {
  await api("filesaves.rename", { id, name: name.trim() });
}
export async function deleteFileSave(id: string) {
  await api("filesaves.delete", { id });
}

export const activityQuery = (limit = 200) =>
  queryOptions({
    queryKey: ["activity", limit],
    queryFn: (): Promise<ActivityItem[]> => api<ActivityItem[]>("activity.list", { limit }),
  });

export type Profile = { id: string; email: string | null; full_name: string | null; avatar_url: string | null; created_at: string } | null;

export const profileQuery = (userId: string) =>
  queryOptions({
    queryKey: ["profile", userId],
    queryFn: (): Promise<Profile> => api<Profile>("profile.get"),
  });

export async function getFile(id: string) {
  return api<{ id: string; name: string; data: unknown; filled_count: number; updated_at: string } | null>("fields.get", { id });
}

export async function createFile(name: string, data: unknown) {
  return api<{ id: string; name: string }>("fields.create", { name: name.trim(), data });
}

export async function updateFileContent(id: string, data: unknown) {
  await api("fields.update", { id, data });
}

export async function renameFile(id: string, name: string) {
  await api("fields.rename", { id, name: name.trim() });
}

export async function deleteFile(id: string) {
  await api("fields.delete", { id });
}

export async function updateProfileName(_userId: string, fullName: string) {
  await api("profile.setName", { name: fullName.trim() });
}

export function validateFileName(name: string): string | null {
  const n = name.trim();
  if (!n) return "Please enter a file name.";
  if (n.length > 120) return "File names can be at most 120 characters.";
  return null;
}

export function suggestFileName(form: Record<string, string> | undefined, now = new Date()) {
  const plot = form?.["plot_no"]?.trim();
  const sector = form?.["sector"]?.trim();
  const seller = form?.["seller_name"]?.trim();
  const parts = [plot && `Plot ${plot}`, sector && `Sector ${sector}`, seller].filter(Boolean);
  if (parts.length) return parts.join(" · ").slice(0, 120);
  return `Untitled document – ${now.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
}

export const ACTION_LABEL: Record<ActivityItem["action"], string> = {
  created: "Created",
  saved: "Saved changes to",
  renamed: "Renamed",
  deleted: "Deleted",
};

/** Free Field saves per account (also enforced by the server). After this a payment unlocks unlimited. */
export const MAX_FILES = 10;
/** Free File saves per account. The 2nd needs a payment; after paying there is no limit. */
export const FREE_FILE_SAVES = 1;

/** "3 details filled" — files keep only the filled-in details, never the generated pages. */
export function filledLabel(n: number) {
  return `${n} detail${n === 1 ? "" : "s"} filled`;
}

export function canSaveAnotherFile(count: number, unlimited = false) {
  return unlimited || count < MAX_FILES;
}

export function errorMessage(e: unknown, fallback: string) {
  if (e && typeof e === "object" && "message" in e && typeof e.message === "string" && e.message) return e.message;
  return fallback;
}

/** "Active until 18 Jan 2027" for a monthly plan. */
export function untilLabel(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** Shrinks a payment screenshot (JPG/PNG) to a small JPEG data URL (about 100-300 KB) so it uploads fast. */
export async function shrinkImage(file: File, maxSide = 1200, quality = 0.72, format: "jpeg" | "png" = "jpeg"): Promise<string> {
  if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error("Please choose a JPG or PNG screenshot.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext("2d");
    if (!x) throw new Error("Couldn't read the picture.");
    x.fillStyle = "#fff";
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    return format === "png" ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}
