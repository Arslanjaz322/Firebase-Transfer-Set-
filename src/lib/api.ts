import { firebaseAuth } from "@/lib/firebase";

/** An error from the data API. `code === "payment_required"` means the free saves of `kind` are used up. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public kind?: "fields" | "files",
  ) {
    super(message);
  }
}

/** Calls the site's own data API (Cloudflare D1) as the signed-in user. Plain JSON, no special serialization. */
export async function api<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const user = firebaseAuth().currentUser;
  if (!user) throw new Error("Please sign in first.");
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch("/api/app", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new Error("Couldn't reach the server. Check your internet connection and try again.");
  }
  let body: { data?: T; error?: string; code?: string; kind?: "fields" | "files" } | null = null;
  try {
    body = (await res.json()) as { data?: T; error?: string; code?: string; kind?: "fields" | "files" };
  } catch {
    /* not JSON */
  }
  if (!res.ok || !body || body.error) {
    throw new ApiRequestError(body?.error || `The server returned an error (${res.status}).`, res.status, body?.code, body?.kind);
  }
  return body.data as T;
}
