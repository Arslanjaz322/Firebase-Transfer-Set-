/** Texts on the home page. The owner edits them in /admin → Home page; missing fields fall back to these defaults. */
export type HomeContent = {
  topNote: string;
  eyebrow: string;
  headline: string;
  headlineAccent: string;
  intro: string;
  feature1: string;
  feature2: string;
  feature3: string;
  chooseTitle: string;
  guestTitle: string;
  guestBadge: string;
  guestText: string;
  loginTitle: string;
  loginBadge: string;
  loginText: string;
  privacyNote: string;
  footer: string;
};

export const DEFAULT_HOME: HomeContent = {
  topNote: "Your files stay private to your account",
  eyebrow: "Property transfer paperwork",
  headline: "Every deed, letter and form —",
  headlineAccent: "ready to print.",
  intro: "Fill in the parties once, pick a document set, and print. Sign in to keep your work and pick it up on any device.",
  feature1: "Ready-made templates",
  feature2: "Print-perfect pages",
  feature3: "Saved to your account",
  chooseTitle: "How would you like to continue?",
  guestTitle: "Guest access",
  guestBadge: "No account",
  guestText: "Use the full tool right away. Your work stays on this device only.",
  loginTitle: "User login",
  loginBadge: "Recommended",
  loginText: "Sign in with Google or email to save, reopen and manage your files from anywhere.",
  privacyNote: "Signed-in files are private: only you can open, change or delete them.",
  footer: "Transfer Set",
};

export const HOME_FIELDS = Object.keys(DEFAULT_HOME) as (keyof HomeContent)[];

/** Longest text the owner can save in one field. */
export const HOME_FIELD_MAX = 400;

/** Keeps known fields only, trims them, and falls back to the default for empty or invalid values. */
export function normalizeHome(raw: unknown): HomeContent {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_HOME };
  for (const k of HOME_FIELDS) {
    const v = src[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, HOME_FIELD_MAX);
  }
  return out;
}
