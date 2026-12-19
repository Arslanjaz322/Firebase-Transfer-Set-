/**
 * Free limits, who can pay, and what each person has unlocked (server only).
 *
 *  - "fields" = Field save: only the filled-in details.   Free: 10 saves. After that a payment unlocks unlimited.
 *  - "files"  = File save:  the generated pages of the chosen category. Free: 1 save. The 2nd save needs a payment,
 *               after which there is no limit.
 *
 * Payments are switched on per option and per country in PAYMENT_REGIONS. For now only the File save option is
 * connected, and only for Pakistan ("PK"). To open Field save payments later, add a country code to `fields`.
 */
import type { D1Database } from "./db.server";

export type Kind = "fields" | "files";
export const KINDS: Kind[] = ["fields", "files"];

export const FREE_LIMITS: Record<Kind, number> = { fields: 10, files: 1 };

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

export type PayMethodInfo = { id: PaymentMethod; label: string; account: string };

/** Where the money should be sent. Everything comes from the website settings (environment variables). */
export function payInstructions(): { accountName: string; methods: PayMethodInfo[]; note: string } {
  const methods: PayMethodInfo[] = [];
  if (env("PAY_EASYPAISA_NUMBER")) methods.push({ id: "easypaisa", label: "Easypaisa", account: env("PAY_EASYPAISA_NUMBER") });
  if (env("PAY_JAZZCASH_NUMBER")) methods.push({ id: "jazzcash", label: "JazzCash", account: env("PAY_JAZZCASH_NUMBER") });
  if (env("PAY_BANK_DETAILS")) methods.push({ id: "bank", label: "Bank transfer", account: env("PAY_BANK_DETAILS") });
  return { accountName: env("PAY_ACCOUNT_NAME"), methods, note: env("PAY_NOTE") };
}

export type KindPlan = {
  used: number;
  free: number;
  unlimited: boolean;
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

export async function isUnlimited(db: D1Database, uid: string, kind: Kind) {
  const row = await db
    .prepare("SELECT unlimited FROM entitlements WHERE user_id = ? AND kind = ?")
    .bind(uid, kind)
    .first<{ unlimited: number }>();
  return !!row?.unlimited;
}

export async function getPlan(db: D1Database, uid: string, country: string | null): Promise<Plan> {
  const [fUsed, gUsed, ents, pend] = await Promise.all([
    countSaves(db, uid, "fields"),
    countSaves(db, uid, "files"),
    db.prepare("SELECT kind, unlimited FROM entitlements WHERE user_id = ?").bind(uid).all<{ kind: Kind; unlimited: number }>(),
    db.prepare("SELECT kind FROM payments WHERE user_id = ? AND status = 'pending'").bind(uid).all<{ kind: Kind }>(),
  ]);
  const unlimited = new Set(ents.results.filter((e) => e.unlimited).map((e) => e.kind));
  const pending = new Set(pend.results.map((p) => p.kind));
  const make = (kind: Kind, used: number): KindPlan => ({
    used,
    free: FREE_LIMITS[kind],
    unlimited: unlimited.has(kind),
    canPay: canPay(kind, country),
    pending: pending.has(kind),
    price: priceFor(kind),
  });
  const files = make("files", gUsed);
  return {
    country,
    fields: make("fields", fUsed),
    files,
    payInfo: files.canPay ? payInstructions() : null,
  };
}

/** True when this person may add another save of this kind right now. */
export async function mayAddSave(db: D1Database, uid: string, kind: Kind) {
  if (await isUnlimited(db, uid, kind)) return true;
  return (await countSaves(db, uid, kind)) < FREE_LIMITS[kind];
}
