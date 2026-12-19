import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getRequest, setCookie } from "@tanstack/react-start/server";
import { z } from "zod";

import {
  ADMIN_COOKIE,
  LOCKOUT_MINUTES,
  adminCookieOptions,
  clientIp,
  createAdminToken,
  credentialsMatch,
  isLockedOut,
  readAdminEnv,
  requestIsAdmin,
} from "./admin-session.server";

export const adminStatus = createServerFn({ method: "GET" }).handler(async () => {
  return { configured: !!readAdminEnv(), authorized: await requestIsAdmin() };
});

export const adminLogin = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ username: z.string().min(1).max(200), password: z.string().min(1).max(500) }).parse(d))
  .handler(async ({ data }) => {
    const env = readAdminEnv();
    if (!env) return { ok: false as const, error: "Owner login isn't set up yet." };

    const { getDb, nowIso } = await import("./db.server");
    const db = await getDb();
    const ip = clientIp(getRequest().headers);
    const since = new Date(Date.now() - LOCKOUT_MINUTES * 60_000).toISOString();
    const row = await db
      .prepare("SELECT COUNT(*) AS c FROM admin_login_attempts WHERE ip = ? AND success = 0 AND created_at >= ?")
      .bind(ip, since)
      .first<{ c: number }>();
    if (isLockedOut(row?.c ?? 0)) {
      return { ok: false as const, error: `Too many attempts. Try again in ${LOCKOUT_MINUTES} minutes.` };
    }

    const ok = await credentialsMatch(env, data.username.trim(), data.password);
    await db
      .prepare("INSERT INTO admin_login_attempts (id, ip, success, created_at) VALUES (?, ?, ?, ?)")
      .bind(crypto.randomUUID(), ip, ok ? 1 : 0, nowIso())
      .run();
    if (!ok) {
      await new Promise((r) => setTimeout(r, 500));
      return { ok: false as const, error: "Wrong username or password." };
    }
    setCookie(ADMIN_COOKIE, await createAdminToken(env), adminCookieOptions);
    return { ok: true as const };
  });

export const adminLogout = createServerFn({ method: "POST" }).handler(async () => {
  deleteCookie(ADMIN_COOKIE, { ...adminCookieOptions, maxAge: 0 });
  return { ok: true };
});

type AdminUser = {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  joined_at: string;
  last_sign_in_at: string | null;
  file_count: number;
  last_activity_at: string | null;
};
type AdminActivity = { id: string; user_id: string; document_name: string; action: string; created_at: string };

export const adminOverview = createServerFn({ method: "GET" }).handler(async () => {
  if (!(await requestIsAdmin())) throw new Error("Unauthorized");
  const { getDb } = await import("./db.server");
  const db = await getDb();
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();

  const [users, files, recent, weekActs] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.email, p.full_name, p.avatar_url, p.created_at AS joined_at, p.last_sign_in_at,
                ((SELECT COUNT(*) FROM field_saves d WHERE d.user_id = p.id) + (SELECT COUNT(*) FROM file_saves g WHERE g.user_id = p.id)) AS file_count,
                (SELECT MAX(a.created_at) FROM activity_log a WHERE a.user_id = p.id) AS last_activity_at
           FROM profiles p ORDER BY p.created_at DESC`,
      )
      .all<AdminUser>(),
    Promise.all([db.prepare("SELECT COUNT(*) AS c FROM field_saves").first<{ c: number }>(), db.prepare("SELECT COUNT(*) AS c FROM file_saves").first<{ c: number }>()]).then(([a, g]) => ({ c: (a?.c ?? 0) + (g?.c ?? 0) })),
    db.prepare("SELECT id, user_id, document_name, action, created_at FROM activity_log ORDER BY created_at DESC LIMIT 30").all<AdminActivity>(),
    db.prepare("SELECT COUNT(*) AS c FROM activity_log WHERE created_at >= ?").bind(weekAgo).first<{ c: number }>(),
  ]);
  const list = users.results;
  const nameOf = new Map(list.map((u) => [u.id, u.full_name || u.email || "Unknown user"]));
  return {
    totals: {
      users: list.length,
      newUsers: list.filter((u) => u.joined_at >= weekAgo).length,
      files: files?.c ?? 0,
      actionsThisWeek: weekActs?.c ?? 0,
    },
    users: list,
    recent: recent.results.map((a) => ({ ...a, who: nameOf.get(a.user_id) ?? "Removed user" })),
  };
});

export type AdminPayment = {
  id: string;
  user_id: string;
  who: string;
  kind: "fields" | "files";
  amount: number;
  currency: string;
  country: string | null;
  method: string;
  sender: string | null;
  txn_ref: string;
  status: "pending" | "approved" | "rejected";
  note: string | null;
  created_at: string;
  reviewed_at: string | null;
  has_proof: number;
};

/** Payment requests people have sent (newest first, waiting ones on top). */
export const adminPayments = createServerFn({ method: "GET" }).handler(async (): Promise<AdminPayment[]> => {
  if (!(await requestIsAdmin())) throw new Error("Unauthorized");
  const { getDb } = await import("./db.server");
  const db = await getDb();
  const { results } = await db
    .prepare(
      `SELECT pay.id, pay.user_id, COALESCE(p.full_name, p.email, 'Unknown user') AS who, pay.kind, pay.amount, pay.currency, pay.country,
              pay.method, pay.sender, pay.txn_ref, pay.status, pay.note, pay.created_at, pay.reviewed_at, (pay.proof IS NOT NULL AND pay.proof != '') AS has_proof
         FROM payments pay LEFT JOIN profiles p ON p.id = pay.user_id
        ORDER BY (pay.status = 'pending') DESC, pay.created_at DESC LIMIT 200`,
    )
    .all<AdminPayment>();
  return results;
});

/** Payment QR images the owner uploaded (which methods have one). */
export const adminQrList = createServerFn({ method: "GET" }).handler(async (): Promise<Record<string, string>> => {
  if (!(await requestIsAdmin())) throw new Error("Unauthorized");
  const { getDb } = await import("./db.server");
  const db = await getDb();
  const { results } = await db.prepare("SELECT method, image FROM payment_qr").all<{ method: string; image: string }>();
  return Object.fromEntries(results.map((r) => [r.method, r.image]));
});

/** Save (or remove, with image = null) the QR image shown to customers for one payment method. */
export const adminSetQr = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        method: z.enum(["easypaisa", "jazzcash", "bank"]),
        image: z
          .string()
          .max(600_000)
          .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/)
          .nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    if (!(await requestIsAdmin())) throw new Error("Unauthorized");
    const { getDb, nowIso } = await import("./db.server");
    const db = await getDb();
    if (data.image) {
      await db.prepare("INSERT OR REPLACE INTO payment_qr (method, image, updated_at) VALUES (?, ?, ?)").bind(data.method, data.image, nowIso()).run();
    } else {
      await db.prepare("DELETE FROM payment_qr WHERE method = ?").bind(data.method).run();
    }
    return { ok: true as const };
  });

/** The screenshot a customer attached to one payment (loaded only when the owner opens it). */
export const adminPaymentProof = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().min(1).max(64) }).parse(d))
  .handler(async ({ data }): Promise<string | null> => {
    if (!(await requestIsAdmin())) throw new Error("Unauthorized");
    const { getDb } = await import("./db.server");
    const db = await getDb();
    const row = await db.prepare("SELECT proof FROM payments WHERE id = ?").bind(data.id).first<{ proof: string | null }>();
    return row?.proof ?? null;
  });

/** Approve (unlocks unlimited saves for that option for 30 days; approving a renewal adds another 30 days) or reject a payment request. */
export const adminReviewPayment = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ id: z.string().min(1).max(64), decision: z.enum(["approve", "reject"]), note: z.string().max(300).optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    if (!(await requestIsAdmin())) throw new Error("Unauthorized");
    const { getDb, nowIso } = await import("./db.server");
    const db = await getDb();
    const pay = await db
      .prepare("SELECT id, user_id, kind, status FROM payments WHERE id = ?")
      .bind(data.id)
      .first<{ id: string; user_id: string; kind: string; status: string }>();
    if (!pay) return { ok: false as const, error: "Payment not found." };
    if (pay.status !== "pending") return { ok: false as const, error: "This payment was already reviewed." };
    const now = nowIso();
    const note = data.note?.trim() || null;
    if (data.decision === "approve") {
      const { extendedExpiry } = await import("./plans.server");
      const cur = await db
        .prepare("SELECT expires_at FROM entitlements WHERE user_id = ? AND kind = ?")
        .bind(pay.user_id, pay.kind)
        .first<{ expires_at: string | null }>();
      const expires = extendedExpiry(cur?.expires_at);
      await db.batch([
        db.prepare("UPDATE payments SET status = 'approved', note = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'").bind(note, now, pay.id),
        db
          .prepare("INSERT OR REPLACE INTO entitlements (user_id, kind, unlimited, payment_id, granted_at, expires_at) VALUES (?, ?, 1, ?, ?, ?)")
          .bind(pay.user_id, pay.kind, pay.id, now, expires),
      ]);
    } else {
      await db.prepare("UPDATE payments SET status = 'rejected', note = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'").bind(note, now, pay.id).run();
    }
    return { ok: true as const };
  });
