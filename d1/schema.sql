-- Transfer Set: Cloudflare D1 schema.
-- The website creates these tables by itself the first time it runs, so running this file is OPTIONAL.
-- (Cloudflare dashboard -> Storage & databases -> D1 -> your database -> Console -> paste -> Execute)

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  email TEXT,
  full_name TEXT,
  avatar_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_sign_in_at TEXT
);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  filled_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS documents_user_updated_idx ON documents (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  document_id TEXT,
  document_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created','saved','renamed','deleted')),
  details TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS activity_log_user_created_idx ON activity_log (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  id TEXT PRIMARY KEY,
  ip TEXT NOT NULL,
  success INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_login_attempts_ip_idx ON admin_login_attempts (ip, created_at DESC);

-- Shared document templates (pages / categories are stored in chunks because D1 rows are limited to 2 MB).
CREATE TABLE IF NOT EXISTS site_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kv_chunks (
  key TEXT NOT NULL,
  idx INTEGER NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (key, idx)
);

CREATE TABLE IF NOT EXISTS home_content (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  content TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS site_branding (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  logo_data TEXT,
  updated_at TEXT NOT NULL
);

-- "Field save": only the filled-in details (the form).
CREATE TABLE IF NOT EXISTS field_saves (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  filled_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS field_saves_user_updated_idx ON field_saves (user_id, updated_at DESC);

-- "File save": the generated pages of the chosen category (pages are stored in kv_chunks under key filepages:<id>).
CREATE TABLE IF NOT EXISTS file_saves (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  cats TEXT NOT NULL DEFAULT '[]',
  cat_names TEXT NOT NULL DEFAULT '',
  form TEXT NOT NULL DEFAULT '{}',
  page_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS file_saves_user_updated_idx ON file_saves (user_id, updated_at DESC);

-- Paid unlocks (one row per person per kind) and the payment requests behind them.
CREATE TABLE IF NOT EXISTS entitlements (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('fields','files')),
  unlimited INTEGER NOT NULL DEFAULT 1,
  payment_id TEXT,
  granted_at TEXT NOT NULL,
  expires_at TEXT,            -- monthly plan: access ends here; paying again (renew) adds 30 days
  PRIMARY KEY (user_id, kind)
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('fields','files')),
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  country TEXT,
  method TEXT NOT NULL,
  sender TEXT,
  txn_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  note TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  proof TEXT                  -- optional payment screenshot (JPEG data URL)
);
CREATE INDEX IF NOT EXISTS payments_user_idx ON payments (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payments_status_idx ON payments (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS payments_txn_idx ON payments (method, txn_ref);

-- The owner's own payment QR images (one per method), shown in the payment window.
CREATE TABLE IF NOT EXISTS payment_qr (
  method TEXT PRIMARY KEY,
  image TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS migrations (
  name TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

-- One-time copy of the old `documents` table (filled details) into `field_saves`.
-- The website does this by itself on first run; running it here is OPTIONAL.
INSERT OR IGNORE INTO field_saves (id, user_id, name, data, filled_count, created_at, updated_at)
  SELECT id, user_id, name, data, filled_count, created_at, updated_at FROM documents;
