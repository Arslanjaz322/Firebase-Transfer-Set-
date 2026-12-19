/**
 * Free limits, who can pay, and what each person has unlocked (server only).
 *
 *  - "fields" = Field save: only the filled-in details.   Free: 10 saves. After that a payment unlocks unlimited.
 *  - "files"  = File save:  the generated pages of the chosen category. Free: 1 save. The 2nd save needs a payment,
 *               after which there is no limit.
 *
 * Payments are MONTHLY: an approved payment unlocks unlimited saves for PLAN_DAYS (30) days. When it ends the person
 * is back to the free limit for NEW saves (everything already saved stays) until they renew. Renewing adds another
 * 30 days on top of any time still left.
 *
 * Payments are switched on per option and per country in PAYMENT_REGIONS. For now only the File save option is
 * connected, and only for Pakistan ("PK"). To open Field save payments later, add a country code to `fields`.
 */
import type { D1Database } from "./db.server";

export type Kind = "fields" | "files";
export const KINDS: Kind[] = ["fields", "files"];

export const FREE_LIMITS: Record<Kind, number> = { fields: 10, files: 1 };

/** How long one approved payment lasts. */
export const PLAN_DAYS = 30;
const DAY_MS = 86_400_000;

/** New end date after an approved payment: PLAN_DAYS added to whichever is later - now, or the current end date (early renewals stack). */
export function extendedExpiry(currentExpiresAt: string | null | undefined, now = new Date()): string {
  const cur = currentExpiresAt ? Date.parse(currentExpiresAt) : NaN;
  const base = Number.isFinite(cur) && cur > now.getTime() ? cur : now.getTime();
  return new Date(base + PLAN_DAYS * DAY_MS).toISOString();
}

/** Countries (ISO codes) where paying is connected, per option. */
export const PAYMENT_REGIONS: Record<Kind, string[]> = {
  fields: [],
  files: ["PK"],
};

export const PAYMENT_METHODS = ["easypaisa", "jazzcash", "bank"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function isKind(v: unknown): v is Kind {
  return v === "fields" || v === "files";
}

export function canPay(kind: Kind, country: string | null) {
  return !!country && PAYMENT_REGIONS[kind].includes(country.toUpperCase());
}

function env(name: string) {
  return (process.env[name] ?? "").trim();
}

/** Price (in rupees) of the File save unlock. Set PAY_FILE_PRICE_PKR to change it. */
export function priceFor(kind: Kind): { amount: number; currency: string } | null {
  if (kind !== "files") return null;
  const n = Number(env("PAY_FILE_PRICE_PKR"));
  return { amount: Number.isFinite(n) && n > 0 ? Math.round(n) : 500, currency: "PKR" };
}

export type PayMethodInfo = { id: PaymentMethod; label: string; account: string; /** the owner uploaded a QR image for this method */ qr: boolean };

/** Where the money should be sent. Everything comes from the website settings (environment variables). */
export function payInstructions(): { accountName: string; methods: PayMethodInfo[]; note: string } {
  const methods: PayMethodInfo[] = [];
  if (env("PAY_EASYPAISA_NUMBER")) methods.push({ id: "easypaisa", label: "Easypaisa", account: env("PAY_EASYPAISA_NUMBER"), qr: false });
  if (env("PAY_JAZZCASH_NUMBER")) methods.push({ id: "jazzcash", label: "JazzCash", account: env("PAY_JAZZCASH_NUMBER"), qr: false });
  if (env("PAY_BANK_DETAILS")) methods.push({ id: "bank", label: "Bank transfer", account: env("PAY_BANK_DETAILS"), qr: false });
  return { accountName: env("PAY_ACCOUNT_NAME"), methods, note: env("PAY_NOTE") };
}

/** Which methods have a QR image uploaded by the owner. */
export async function qrMethods(db: D1Database): Promise<Set<string>> {
  const { results } = await db.prepare("SELECT method FROM payment_qr").all<{ method: string }>();
  return new Set(results.map((r) => r.method));
}

export async function getQr(db: D1Database, method: string): Promise<string | null> {
  const row = await db.prepare("SELECT image FROM payment_qr WHERE method = ?").bind(method).first<{ image: string }>();
  return row?.image ?? null;
}

export type KindPlan = {
  used: number;
  free: number;
  unlimited: boolean;
  /** When the paid month ends (null if never paid). */
  expiresAt: string | null;
  /** True when they paid before but the month has ended - they need to renew. */
  expired: boolean;
  canPay: boolean;
  pending: boolean;
  price: { amount: number; currency: string } | null;
};

export type Plan = {
  country: string | null;
  fields: KindPlan;
  files: KindPlan;
  payInfo: { accountName: string; methods: PayMethodInfo[]; note: string } | null;
};

const TABLE: Record<Kind, string> = { fields: "field_saves", files: "file_saves" };

export async function countSaves(db: D1Database, uid: string, kind: Kind) {
  const row = await db.prepare(`SELECT COUNT(*) AS c FROM ${TABLE[kind]} WHERE user_id = ?`).bind(uid).first<{ c: number }>();
  return row?.c ?? 0;
}

export async function getExpiry(db: D1Database, uid: string, kind: Kind) {
  const row = await db
    .prepare("SELECT expires_at FROM entitlements WHERE user_id = ? AND kind = ? AND unlimited = 1")
    .bind(uid, kind)
    .first<{ expires_at: string | null }>();
  return row ? (row.expires_at ?? "") : null;
}

/** True while a paid month is running. */
export async function isUnlimited(db: D1Database, uid: string, kind: Kind) {
  const exp = await getExpiry(db, uid, kind);
  return !!exp && Date.parse(exp) > Date.now();
}

async function withQr<T extends { methods: PayMethodInfo[] }>(db: D1Database, info: T): Promise<T> {
  const have = await qrMethods(db);
  return { ...info, methods: info.methods.map((m) => ({ ...m, qr: have.has(m.id) })) };
}

export async function getPlan(db: D1Database, uid: string, country: string | null): Promise<Plan> {
  const [fUsed, gUsed, ents, pend] = await Promise.all([
    countSaves(db, uid, "fields"),
    countSaves(db, uid, "files"),
    db.prepare("SELECT kind, unlimited, expires_at FROM entitlements WHERE user_id = ?").bind(uid).all<{ kind: Kind; unlimited: number; expires_at: string | null }>(),
    db.prepare("SELECT kind FROM payments WHERE user_id = ? AND status = 'pending'").bind(uid).all<{ kind: Kind }>(),
  ]);
  const nowMs = Date.now();
  const expiry = new Map<Kind, string>();
  for (const e of ents.results) if (e.unlimited) expiry.set(e.kind, e.expires_at ?? "");
  const unlimited = new Set([...expiry].filter(([, x]) => x && Date.parse(x) > nowMs).map(([k]) => k));
  const pending = new Set(pend.results.map((p) => p.kind));
  const make = (kind: Kind, used: number): KindPlan => ({
    used,
    free: FREE_LIMITS[kind],
    unlimited: unlimited.has(kind),
    expiresAt: expiry.get(kind) || null,
    expired: expiry.has(kind) && !unlimited.has(kind),
    canPay: canPay(kind, country),
    pending: pending.has(kind),
    price: priceFor(kind),
  });
  const files = make("files", gUsed);
  return {
    country,
    fields: make("fields", fUsed),
    files,
    payInfo: files.canPay ? await withQr(db, payInstructions()) : null,
  };
}

/** True when this person may add another save of this kind right now. */
export async function mayAddSave(db: D1Database, uid: string, kind: Kind) {
  if (await isUnlimited(db, uid, kind)) return true;
  return (await countSaves(db, uid, kind)) < FREE_LIMITS[kind];
}
