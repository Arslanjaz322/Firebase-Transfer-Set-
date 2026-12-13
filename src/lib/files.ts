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

export const filesQuery = () =>
  queryOptions({
    queryKey: ["files"],
    queryFn: (): Promise<FileSummary[]> => api<FileSummary[]>("files.list"),
  });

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
  return api<{ id: string; name: string; data: unknown; filled_count: number; updated_at: string } | null>("files.get", { id });
}

export async function createFile(name: string, data: unknown) {
  return api<{ id: string; name: string }>("files.create", { name: name.trim(), data });
}

export async function updateFileContent(id: string, data: unknown) {
  await api("files.update", { id, data });
}

export async function renameFile(id: string, name: string) {
  await api("files.rename", { id, name: name.trim() });
}

export async function deleteFile(id: string) {
  await api("files.delete", { id });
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

/** Each account can keep this many saved files (also enforced by the database). */
export const MAX_FILES = 10;

/** "3 details filled" — files keep only the filled-in details, never the generated pages. */
export function filledLabel(n: number) {
  return `${n} detail${n === 1 ? "" : "s"} filled`;
}

export function canSaveAnotherFile(count: number) {
  return count < MAX_FILES;
}

export function errorMessage(e: unknown, fallback: string) {
  if (e && typeof e === "object" && "message" in e && typeof e.message === "string" && e.message) return e.message;
  return fallback;
}
