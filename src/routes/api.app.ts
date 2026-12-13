import { createFileRoute } from "@tanstack/react-router";

import { getDb, nowIso, type D1Database } from "@/lib/db.server";
import { verifyFirebaseToken, type FirebaseUser } from "@/lib/firebase-verify.server";

/**
 * The signed-in user's data (files, activity, profile) lives in Cloudflare D1.
 * Every call carries the Firebase ID token; we verify it here and only ever touch that user's own rows.
 * Plain JSON in, plain JSON out.
 */
const MAX_FILES = 10;
const MAX_DATA_CHARS = 1_500_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

class ApiError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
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

async function handle(db: D1Database, user: FirebaseUser, b: Body): Promise<unknown> {
  const uid = user.uid;
  switch (b["action"]) {
    case "files.list": {
      const { results } = await db
        .prepare("SELECT id, name, filled_count, created_at, updated_at FROM documents WHERE user_id = ? ORDER BY updated_at DESC")
        .bind(uid)
        .all();
      return results;
    }
    case "files.get": {
      const row = await db
        .prepare("SELECT id, name, data, filled_count, updated_at FROM documents WHERE id = ? AND user_id = ?")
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
    case "files.create": {
      const name = cleanName(b["name"]);
      const { text, filled } = cleanData(b["data"]);
      const count = await db.prepare("SELECT COUNT(*) AS c FROM documents WHERE user_id = ?").bind(uid).first<{ c: number }>();
      if ((count?.c ?? 0) >= MAX_FILES) throw new ApiError(`You can save up to ${MAX_FILES} files. Delete a file to save a new one.`);
      const id = crypto.randomUUID();
      const now = nowIso();
      await db.batch([
        db
          .prepare("INSERT INTO documents (id, user_id, name, data, filled_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(id, uid, name, text, filled, now, now),
        logActivity(db, uid, id, name, "created"),
      ]);
      return { id, name };
    }
    case "files.update": {
      const id = str(b["id"], 64);
      const { text, filled } = cleanData(b["data"]);
      const cur = await db
        .prepare("SELECT name, data FROM documents WHERE id = ? AND user_id = ?")
        .bind(id, uid)
        .first<{ name: string; data: string }>();
      if (!cur) throw new ApiError("That file could not be found in your account.", 404);
      const stmts = [db.prepare("UPDATE documents SET data = ?, filled_count = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(text, filled, nowIso(), id, uid)];
      if (cur.data !== text) stmts.push(logActivity(db, uid, id, cur.name, "saved"));
      await db.batch(stmts);
      return { ok: true };
    }
    case "files.rename": {
      const id = str(b["id"], 64);
      const name = cleanName(b["name"]);
      const cur = await db.prepare("SELECT name FROM documents WHERE id = ? AND user_id = ?").bind(id, uid).first<{ name: string }>();
      if (!cur) throw new ApiError("That file could not be found in your account.", 404);
      const stmts = [db.prepare("UPDATE documents SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(name, nowIso(), id, uid)];
      if (cur.name !== name) stmts.push(logActivity(db, uid, id, name, "renamed", `Renamed from "${cur.name}"`));
      await db.batch(stmts);
      return { ok: true };
    }
    case "files.delete": {
      const id = str(b["id"], 64);
      const cur = await db.prepare("SELECT name FROM documents WHERE id = ? AND user_id = ?").bind(id, uid).first<{ name: string }>();
      if (!cur) return { ok: true };
      await db.batch([
        db.prepare("DELETE FROM documents WHERE id = ? AND user_id = ?").bind(id, uid),
        logActivity(db, uid, id, cur.name, "deleted"),
      ]);
      return { ok: true };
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
          return json({ data: await handle(db, user, body) });
        } catch (e) {
          if (e instanceof ApiError) return json({ error: e.message }, e.status);
          console.error("[api/app]", e);
          return json({ error: e instanceof Error ? e.message : "Something went wrong on the server." }, 500);
        }
      },
    },
  },
});
