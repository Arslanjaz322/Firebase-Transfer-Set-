import { createFileRoute } from "@tanstack/react-router";

import { bigTextStatements, getDb, nowIso, readBigText, type D1Database } from "@/lib/db.server";
import { verifyFirebaseToken, type FirebaseUser } from "@/lib/firebase-verify.server";
import {
  canPay,
  FREE_LIMITS,
  getPlan,
  getQr,
  isKind,
  mayAddSave,
  PAYMENT_METHODS,
  payInstructions,
  priceFor,
  type Kind,
} from "@/lib/plans.server";

/**
 * The signed-in user's data (files, activity, profile) lives in Cloudflare D1.
 * Every call carries the Firebase ID token; we verify it here and only ever touch that user's own rows.
 * Plain JSON in, plain JSON out.
 */
const MAX_DATA_CHARS = 1_500_000;
const MAX_PAGES_CHARS = 8_000_000;
/** Payment screenshot (base64 JPEG data URL). The browser shrinks it to ~300 KB first. */
const MAX_PROOF_CHARS = 900_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

class ApiError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code?: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** The person has used their free saves of this kind; a payment unlocks more. */
function paymentRequired(kind: Kind) {
  const msg =
    kind === "files"
      ? `Your free file save is used. Make a monthly payment to save more files (no limit while it is active).`
      : `You have used your ${FREE_LIMITS.fields} free field saves. Make a monthly payment to save unlimited fields.`;
  return new ApiError(msg, 402, "payment_required", { kind });
}

type Body = Record<string, unknown>;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function cleanName(v: unknown) {
  const n = str(v, 400).trim();
  if (!n) throw new ApiError("Please enter a file name.");
  if (n.length > 120) throw new ApiError("File names can be at most 120 characters.");
  return n;
}

/** Only the filled-in work is stored; generated pages are rebuilt by the tool when a file opens. */
function cleanData(v: unknown) {
  const obj = v && typeof v === "object" && !Array.isArray(v) ? { ...(v as Record<string, unknown>) } : {};
  delete obj["doc"];
  const text = JSON.stringify(obj);
  if (text.length > MAX_DATA_CHARS) throw new ApiError("File is too large to save (over 1.5 MB).");
  const form = obj["form"];
  let filled = 0;
  if (form && typeof form === "object") {
    for (const val of Object.values(form as Record<string, unknown>)) if (typeof val === "string" && val.trim()) filled++;
  }
  return { text, filled };
}

async function ensureProfile(db: D1Database, u: FirebaseUser) {
  const now = nowIso();
  const row = await db
    .prepare("SELECT id, last_sign_in_at FROM profiles WHERE id = ?")
    .bind(u.uid)
    .first<{ id: string; last_sign_in_at: string | null }>();
  if (!row) {
    await db
      .prepare("INSERT OR IGNORE INTO profiles (id, email, full_name, avatar_url, created_at, updated_at, last_sign_in_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(u.uid, u.email, u.name, u.picture, now, now, now)
      .run();
  } else if (!row.last_sign_in_at || Date.now() - Date.parse(row.last_sign_in_at) > 30 * 60_000) {
    await db.prepare("UPDATE profiles SET last_sign_in_at = ?, email = COALESCE(?, email) WHERE id = ?").bind(now, u.email, u.uid).run();
  }
}

function logActivity(db: D1Database, userId: string, docId: string | null, docName: string, action: string, details: string | null = null) {
  return db
    .prepare("INSERT INTO activity_log (id, user_id, document_id, document_name, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), userId, docId, docName, action, details, nowIso());
}

/* ---------- Field save: only the filled-in details ---------- */
async function fieldsAction(db: D1Database, uid: string, action: string, b: Body): Promise<unknown> {
  switch (action) {
    case "list": {
      const { results } = await db
        .prepare("SELECT id, name, filled_count, created_at, updated_at FROM field_saves WHERE user_id = ? ORDER BY updated_at DESC")
        .bind(uid)
        .all();
      return results;
    }
    case "get": {
      const row = await db
        .prepare("SELECT id, name, data, filled_count, updated_at FROM field_saves WHERE id = ? AND user_id = ?")
        .bind(str(b["id"], 64), uid)
        .first<{ id: string; name: string; data: string; filled_count: number; updated_at: string }>();
      if (!row) return null;
      let data: unknown = {};
      try {
        data = JSON.parse(row.data);
      } catch {
        /* keep empty */
      }
      return { ...row, data };
    }
    case "create": {
      const name = cleanName(b["name"]);
      const { text, filled } = cleanData(b["data"]);
      if (!(await mayAddSave(db, uid, "fields"))) throw paymentRequired("fields");
      const id = crypto.randomUUID();
      const now = nowIso();
      await db.batch([
        db
          .prepare("INSERT INTO field_saves (id, user_id, name, data, filled_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(id, uid, name, text, filled, now, now),
        logActivity(db, uid, id, name, "created"),
      ]);
      return { id, name };
    }
    case "update": {
      const id = str(b["id"], 64);
      const { text, filled } = cleanData(b["data"]);
      const cur = await db
        .prepare("SELECT name, data FROM field_saves WHERE id = ? AND user_id = ?")
        .bind(id, uid)
        .first<{ name: string; data: string }>();
      if (!cur) throw new ApiError("That file could not be found in your account.", 404);
      const stmts = [db.prepare("UPDATE field_saves SET data = ?, filled_count = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(text, filled, nowIso(), id, uid)];
      if (cur.data !== text) stmts.push(logActivity(db, uid, id, cur.name, "saved"));
      await db.batch(stmts);
      return { ok: true };
    }
    case "rename": {
      const id = str(b["id"], 64);
      const name = cleanName(b["name"]);
      const cur = await db.prepare("SELECT name FROM field_saves WHERE id = ? AND user_id = ?").bind(id, uid).first<{ name: string }>();
      if (!cur) throw new ApiError("That file could not be found in your account.", 404);
      const stmts = [db.prepare("UPDATE field_saves SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(name, nowIso(), id, uid)];
      if (cur.name !== name) stmts.push(logActivity(db, uid, id, name, "renamed", `Renamed from "${cur.name}"`));
      await db.batch(stmts);
      return { ok: true };
    }
    case "delete": {
      const id = str(b["id"], 64);
      const cur = await db.prepare("SELECT name FROM field_saves WHERE id = ? AND user_id = ?").bind(id, uid).first<{ name: string }>();
      if (!cur) return { ok: true };
      await db.batch([
        db.prepare("DELETE FROM field_saves WHERE id = ? AND user_id = ?").bind(id, uid),
        logActivity(db, uid, id, cur.name, "deleted"),
      ]);
      return { ok: true };
    }
    default:
      throw new ApiError("Unknown request.");
  }
}

/* ---------- File save: the generated pages of the chosen category ---------- */
const FILE_DETAIL = "File save";
const pagesKey = (id: string) => `filepages:${id}`;

function cleanFile(v: unknown) {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const pages = o["pages"];
  if (!Array.isArray(pages) || !pages.length) throw new ApiError("There are no pages to save. Select a document category that has pages.");
  if (pages.length > 300 || pages.some((p) => !p || typeof p !== "object" || Array.isArray(p))) throw new ApiError("The pages could not be saved.");
  const pagesText = JSON.stringify(pages);
  if (pagesText.length > MAX_PAGES_CHARS) throw new ApiError("File is too large to save (over 8 MB).");

  const catsRaw = Array.isArray(o["cats"]) ? (o["cats"] as unknown[]) : [];
  const cats = catsRaw.filter((c): c is string => typeof c === "string").map((c) => c.slice(0, 64)).slice(0, 100);
  if (!cats.length) throw new ApiError("Select a document category first.");
  const namesRaw = Array.isArray(o["catNames"]) ? (o["catNames"] as unknown[]) : [];
  const catNames = namesRaw.filter((c): c is string => typeof c === "string").map((c) => c.slice(0, 80)).slice(0, 100).join(", ").slice(0, 400);

  const snap: Record<string, unknown> = {};
  for (const k of ["form", "applied", "shown"]) if (o[k] !== undefined) snap[k] = o[k];
  const formText = JSON.stringify(snap);
  if (formText.length > MAX_DATA_CHARS) throw new ApiError("File is too large to save (over 1.5 MB).");
  return { pagesText, cats: JSON.stringify(cats), catNames, formText, pageCount: pages.length };
}

async function filesAction(db: D1Database, uid: string, action: string, b: Body): Promise<unknown> {
  switch (action) {
    case "list": {
      const { results } = await db
        .prepare("SELECT id, name, cat_names, page_count, created_at, updated_at FROM file_saves WHERE user_id = ? ORDER BY updated_at DESC")
        .bind(uid)
        .all();
      return results;
    }
    case "get": {
      const row = await db
        .prepare("SELECT id, name, cats, cat_names, form, page_count, updated_at FROM file_saves WHERE id = ? AND user_id = ?")
        .bind(str(b["id"], 64), uid)
        .first<{ id: string; name: string; cats: string; cat_names: string; form: string; page_count: number; updated_at: string }>();
      if (!row) return null;
      const parse = <T>(t: string, fb: T): T => {
        try {
          return JSON.parse(t) as T;
        } catch {
          return fb;
        }
      };
      const pages = parse<unknown[]>(await readBigText(db, pagesKey(row.id), "[]"), []);
      return {
        id: row.id,
        name: row.name,
        cat_names: row.cat_names,
        page_count: row.page_count,
        updated_at: row.updated_at,
        cats: parse<string[]>(row.cats, []),
        form: parse<Record<string, unknown>>(row.form, {}),
        pages,
      };
    }
    case "create": {
      const name = cleanName(b["name"]);
      const f = cleanFile(b["data"]);
      if (!(await mayAddSave(db, uid, "files"))) throw paymentRequired("files");
      const id = crypto.randomUUID();
      const now = nowIso();
      await db.batch([
        db
          .prepare("INSERT INTO file_saves (id, user_id, name, cats, cat_names, form, page_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(id, uid, name, f.cats, f.catNames, f.formText, f.pageCount, now, now),
        ...bigTextStatements(db, pagesKey(id), f.pagesText),
        logActivity(db, uid, id, name, "created", FILE_DETAIL),
      ]);
      return { id, name };
    }
    case "update": {
      const id = str(b["id"], 64);
      const f = cleanFile(b["data"]);
      const cur = await db.prepare("SELECT name FROM file_saves WHERE id = ? AND user_id = ?").bind(id, uid).first<{ name: string }>();
      if (!cur) throw new ApiError("That file could not be found in your account.", 404);
      await db.batch([
        db
          .prepare("UPDATE file_saves SET cats = ?, cat_names = ?, form = ?, page_count = ?, updated_at = ? WHERE id = ? AND user_id = ?")
          .bind(f.cats, f.catNames, f.formText, f.pageCount, nowIso(), id, uid),
        ...bigTextStatements(db, pagesKey(id), f.pagesText),
        logActivity(db, uid, id, cur.name, "saved", FILE_DETAIL),
      ]);
      return { ok: true };
    }
    case "rename": {
      const id = str(b["id"], 64);
      const name = cleanName(b["name"]);
      const cur = await db.prepare("SELECT name FROM file_saves WHERE id = ? AND user_id = ?").bind(id, uid).first<{ name: string }>();
      if (!cur) throw new ApiError("That file could not be found in your account.", 404);
      const stmts = [db.prepare("UPDATE file_saves SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(name, nowIso(), id, uid)];
      if (cur.name !== name) stmts.push(logActivity(db, uid, id, name, "renamed", `Renamed from "${cur.name}" · ${FILE_DETAIL}`));
      await db.batch(stmts);
      return { ok: true };
    }
    case "delete": {
      const id = str(b["id"], 64);
      const cur = await db.prepare("SELECT name FROM file_saves WHERE id = ? AND user_id = ?").bind(id, uid).first<{ name: string }>();
      if (!cur) return { ok: true };
      await db.batch([
        db.prepare("DELETE FROM file_saves WHERE id = ? AND user_id = ?").bind(id, uid),
        db.prepare("DELETE FROM kv_chunks WHERE key = ?").bind(pagesKey(id)),
        logActivity(db, uid, id, cur.name, "deleted", FILE_DETAIL),
      ]);
      return { ok: true };
    }
    default:
      throw new ApiError("Unknown request.");
  }
}

/* ---------- Payments ---------- */
async function createPayment(db: D1Database, uid: string, country: string | null, b: Body) {
  const kind = b["kind"];
  if (!isKind(kind)) throw new ApiError("Unknown payment option.");
  if (!canPay(kind, country)) {
    throw new ApiError("Payments for this option aren't available in your country yet.", 403, "payment_unavailable", { kind });
  }
  // No "already unlocked" block: paying again while a month is running is a renewal and adds 30 days.

  const method = str(b["method"], 20);
  if (!(PAYMENT_METHODS as readonly string[]).includes(method) || !payInstructions().methods.some((m) => m.id === method)) {
    throw new ApiError("Please choose one of the available payment methods.");
  }
  // Proof of payment: a transaction ID, a screenshot, or both.
  const proofRaw = typeof b["proof"] === "string" ? (b["proof"] as string) : "";
  const proof = proofRaw.trim();
  if (proof && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(proof) || proof.length > MAX_PROOF_CHARS)) {
    throw new ApiError("The screenshot could not be used. Please choose a smaller JPG/PNG picture.");
  }
  let txn = str(b["txn_ref"], 64).trim().toUpperCase();
  if (!txn && proof) txn = `SHOT-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
  if (!/^[A-Z0-9][A-Z0-9 _-]{3,63}$/.test(txn)) throw new ApiError("Enter the transaction ID from your payment confirmation message, or attach a screenshot of the payment.");
  const sender = str(b["sender"], 40).trim();

  const pending = await db
    .prepare("SELECT id FROM payments WHERE user_id = ? AND kind = ? AND status = 'pending'")
    .bind(uid, kind)
    .first();
  if (pending) throw new ApiError("You already have a payment waiting for review.", 409, "payment_pending", { kind });

  const price = priceFor(kind);
  if (!price) throw new ApiError("Payments for this option aren't available yet.", 403, "payment_unavailable", { kind });
  const id = crypto.randomUUID();
  try {
    await db
      .prepare("INSERT INTO payments (id, user_id, kind, amount, currency, country, method, sender, txn_ref, status, created_at, proof) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)")
      .bind(id, uid, kind, price.amount, price.currency, country, method, sender || null, txn, nowIso(), proof || null)
      .run();
  } catch (e) {
    if (e instanceof Error && /UNIQUE/i.test(e.message)) throw new ApiError("This transaction ID was already submitted.", 409);
    throw e;
  }
  return { id, status: "pending" as const };
}

async function handle(db: D1Database, user: FirebaseUser, b: Body, country: string | null): Promise<unknown> {
  const uid = user.uid;
  const action = typeof b["action"] === "string" ? (b["action"] as string) : "";
  const [group, op = ""] = action.split(".");

  // "files.*" is the old name of the Field save actions and keeps working.
  if (group === "fields" || group === "files") return fieldsAction(db, uid, op, b);
  if (group === "filesaves") return filesAction(db, uid, op, b);

  switch (action) {
    case "plan.get":
      return getPlan(db, uid, country);
    case "payments.create":
      return createPayment(db, uid, country, b);
    case "payments.qr": {
      const method = str(b["method"], 20);
      if (!(PAYMENT_METHODS as readonly string[]).includes(method)) return null;
      return getQr(db, method);
    }
    case "payments.list": {
      const { results } = await db
        .prepare("SELECT id, kind, amount, currency, method, txn_ref, status, note, created_at, reviewed_at FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 50")
        .bind(uid)
        .all();
      return results;
    }
    case "activity.list": {
      const limit = Math.min(Math.max(Number(b["limit"]) || 200, 1), 500);
      const { results } = await db
        .prepare("SELECT id, document_id, document_name, action, details, created_at FROM activity_log WHERE user_id = ? ORDER BY created_at DESC LIMIT ?")
        .bind(uid, limit)
        .all();
      return results;
    }
    case "profile.get":
      return await db.prepare("SELECT id, email, full_name, avatar_url, created_at FROM profiles WHERE id = ?").bind(uid).first();
    case "profile.setName": {
      const name = str(b["name"], 80).trim();
      await db.prepare("UPDATE profiles SET full_name = ?, updated_at = ? WHERE id = ?").bind(name || null, nowIso(), uid).run();
      return { ok: true };
    }
    default:
      throw new ApiError("Unknown request.");
  }
}

export const Route = createFileRoute("/api/app")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const auth = request.headers.get("authorization") ?? "";
          if (!auth.startsWith("Bearer ")) return json({ error: "Please sign in." }, 401);
          let user: FirebaseUser;
          try {
            user = await verifyFirebaseToken(auth.slice(7));
          } catch (e) {
            return json({ error: e instanceof Error ? e.message : "Please sign in again." }, 401);
          }
          let body: Body;
          try {
            body = (await request.json()) as Body;
          } catch {
            return json({ error: "Invalid request." }, 400);
          }
          const db = await getDb();
          await ensureProfile(db, user);
          // Cloudflare tells us which country the request comes from.
          const country = (request.headers.get("cf-ipcountry") ?? "").trim().toUpperCase().slice(0, 2) || null;
          return json({ data: await handle(db, user, body, country === "XX" || country === "T1" ? null : country) });
        } catch (e) {
          if (e instanceof ApiError) return json({ error: e.message, code: e.code, ...e.extra }, e.status);
          console.error("[api/app]", e);
          return json({ error: e instanceof Error ? e.message : "Something went wrong on the server." }, 500);
        }
      },
    },
  },
});
