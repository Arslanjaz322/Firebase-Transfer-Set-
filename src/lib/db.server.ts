/**
 * Cloudflare D1 access (server only).
 * The D1 binding is called `DB` (see wrangler.jsonc). src/server.ts hands the Worker `env` to this module.
 * The tables are created automatically the first time the site runs (same SQL as d1/schema.sql).
 */

export type D1Result<T> = { results: T[] };
export type D1Statement = {
  bind: (...values: unknown[]) => D1Statement;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
  all: <T = Record<string, unknown>>() => Promise<D1Result<T>>;
  run: () => Promise<unknown>;
};
export type D1Database = {
  prepare: (sql: string) => D1Statement;
  batch: (statements: D1Statement[]) => Promise<unknown[]>;
};

type WorkerEnv = { DB?: D1Database } | undefined;
type Holder = { __TS_ENV__?: WorkerEnv; __env__?: WorkerEnv };

/** Called once per request by src/server.ts. */
export function rememberWorkerEnv(env: unknown) {
  (globalThis as Holder).__TS_ENV__ = (env ?? undefined) as Holder["__TS_ENV__"];
}

export const nowIso = () => new Date().toISOString();

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, email TEXT, full_name TEXT, avatar_url TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_sign_in_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', filled_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS documents_user_updated_idx ON documents (user_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS activity_log (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, document_id TEXT, document_name TEXT NOT NULL, action TEXT NOT NULL CHECK (action IN ('created','saved','renamed','deleted')), details TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS activity_log_user_created_idx ON activity_log (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS admin_login_attempts (id TEXT PRIMARY KEY, ip TEXT NOT NULL, success INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS admin_login_attempts_ip_idx ON admin_login_attempts (ip, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS site_config (id INTEGER PRIMARY KEY CHECK (id = 1), rev INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS kv_chunks (key TEXT NOT NULL, idx INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY (key, idx))`,
  `CREATE TABLE IF NOT EXISTS home_content (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS site_branding (id INTEGER PRIMARY KEY CHECK (id = 1), logo_data TEXT, updated_at TEXT NOT NULL)`,
  // "Field save": only the filled-in details (the form).
  `CREATE TABLE IF NOT EXISTS field_saves (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', filled_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS field_saves_user_updated_idx ON field_saves (user_id, updated_at DESC)`,
  // "File save": the generated pages of the chosen category (pages live in kv_chunks under key filepages:<id>).
  `CREATE TABLE IF NOT EXISTS file_saves (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, cats TEXT NOT NULL DEFAULT '[]', cat_names TEXT NOT NULL DEFAULT '', form TEXT NOT NULL DEFAULT '{}', page_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS file_saves_user_updated_idx ON file_saves (user_id, updated_at DESC)`,
  // Paid unlocks (one row per person per kind) and the payment requests behind them.
  `CREATE TABLE IF NOT EXISTS entitlements (user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('fields','files')), unlimited INTEGER NOT NULL DEFAULT 1, payment_id TEXT, granted_at TEXT NOT NULL, PRIMARY KEY (user_id, kind))`,
  `CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('fields','files')), amount INTEGER NOT NULL, currency TEXT NOT NULL, country TEXT, method TEXT NOT NULL, sender TEXT, txn_ref TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')), note TEXT, created_at TEXT NOT NULL, reviewed_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS payments_user_idx ON payments (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS payments_status_idx ON payments (status, created_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS payments_txn_idx ON payments (method, txn_ref)`,
  // The owner's own payment QR images (one per method), shown to customers in the payment window.
  `CREATE TABLE IF NOT EXISTS payment_qr (method TEXT PRIMARY KEY, image TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)`,
];

let ready: Promise<D1Database> | undefined;

/** Returns the D1 database, creating the tables on first use. Throws a clear message if the binding is missing. */
export function getDb(): Promise<D1Database> {
  // Nitro publishes the Worker env as globalThis.__env__; src/server.ts also remembers it as a backup.
  const g = globalThis as Holder;
  const db = g.__env__?.DB ?? g.__TS_ENV__?.DB;
  if (!db) {
    return Promise.reject(
      new Error("The D1 database is not connected. Add a D1 binding named DB in wrangler.jsonc (see FIREBASE-CLOUDFLARE-GUIDE.md)."),
    );
  }
  if (!ready) {
    ready = db
      .batch(SCHEMA.map((sql) => db.prepare(sql)))
      .then(async () => {
        // Older versions kept the filled details in `documents`; copy them once into `field_saves`.
        const name = "fields_from_documents";
        const done = await db.prepare("SELECT name FROM migrations WHERE name = ?").bind(name).first();
        if (!done) {
          await db.batch([
            db.prepare(
              "INSERT OR IGNORE INTO field_saves (id, user_id, name, data, filled_count, created_at, updated_at) SELECT id, user_id, name, data, filled_count, created_at, updated_at FROM documents",
            ),
            db.prepare("INSERT OR IGNORE INTO migrations (name, applied_at) VALUES (?, ?)").bind(name, nowIso()),
          ]);
        }
        // Payments are monthly: each unlock lasts 30 days. Add the expiry column once; existing unlocks get 30 days from when they were granted.
        const m2 = "entitlements_expires_at";
        if (!(await db.prepare("SELECT name FROM migrations WHERE name = ?").bind(m2).first())) {
          try {
            await db.prepare("ALTER TABLE entitlements ADD COLUMN expires_at TEXT").run();
          } catch (e) {
            if (!/duplicate column/i.test(e instanceof Error ? e.message : String(e))) throw e;
          }
          await db.batch([
            db.prepare("UPDATE entitlements SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', granted_at, '+30 days') WHERE expires_at IS NULL"),
            db.prepare("INSERT OR IGNORE INTO migrations (name, applied_at) VALUES (?, ?)").bind(m2, nowIso()),
          ]);
        }
        // Payment proof: an optional screenshot (small JPEG, stored as a data URL) sent instead of / with the transaction ID.
        const m3 = "payments_proof";
        if (!(await db.prepare("SELECT name FROM migrations WHERE name = ?").bind(m3).first())) {
          try {
            await db.prepare("ALTER TABLE payments ADD COLUMN proof TEXT").run();
          } catch (e) {
            if (!/duplicate column/i.test(e instanceof Error ? e.message : String(e))) throw e;
          }
          await db.prepare("INSERT OR IGNORE INTO migrations (name, applied_at) VALUES (?, ?)").bind(m3, nowIso()).run();
        }
        return db;
      })
      .catch((e) => {
        ready = undefined;
        throw e;
      });
  }
  return ready;
}

/* ---- big text (templates can be many MB; one D1 row holds at most 2 MB, so they are stored in pieces) ---- */
const CHUNK_CHARS = 400_000;

export async function readBigText(db: D1Database, key: string, fallback: string): Promise<string> {
  const { results } = await db.prepare("SELECT value FROM kv_chunks WHERE key = ? ORDER BY idx").bind(key).all<{ value: string }>();
  return results.length ? results.map((r) => r.value).join("") : fallback;
}

/** Statements that replace a big text; run them inside one db.batch so the swap is all-or-nothing. */
export function bigTextStatements(db: D1Database, key: string, text: string): D1Statement[] {
  const out: D1Statement[] = [db.prepare("DELETE FROM kv_chunks WHERE key = ?").bind(key)];
  for (let i = 0, n = 0; i < text.length || n === 0; i += CHUNK_CHARS, n++) {
    out.push(db.prepare("INSERT INTO kv_chunks (key, idx, value) VALUES (?, ?, ?)").bind(key, n, text.slice(i, i + CHUNK_CHARS)));
  }
  return out;
}
