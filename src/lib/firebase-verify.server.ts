/**
 * Verifies a Firebase ID token (RS256 JWT) with Web Crypto only: no Firebase Admin SDK, no service account.
 * Checks signature, issuer, audience (= your Firebase project id), expiry and the subject.
 */

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

export type FirebaseUser = {
  uid: string;
  email: string | null;
  name: string | null;
  picture: string | null;
  emailVerified: boolean;
  provider: string;
};

type Jwk = JsonWebKey & { kid?: string };
let jwksCache: { keys: Jwk[]; at: number } | undefined;
const keyCache = new Map<string, CryptoKey>();

export function firebaseProjectId(): string | undefined {
  return (
    process.env["FIREBASE_PROJECT_ID"] ||
    (import.meta.env["VITE_FIREBASE_PROJECT_ID"] as string | undefined) ||
    undefined
  );
}

function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function parseJson<T>(part: string): T {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part))) as T;
}

async function signingKey(kid: string): Promise<CryptoKey> {
  const cached = keyCache.get(kid);
  if (cached && jwksCache && Date.now() - jwksCache.at < 3_600_000) return cached;
  if (!jwksCache || Date.now() - jwksCache.at >= 3_600_000 || !jwksCache.keys.some((k) => k.kid === kid)) {
    const res = await fetch(JWKS_URL);
    if (!res.ok) throw new Error("Could not load Google's sign-in keys.");
    const body = (await res.json()) as { keys: Jwk[] };
    jwksCache = { keys: body.keys, at: Date.now() };
    keyCache.clear();
  }
  const jwk = jwksCache.keys.find((k) => k.kid === kid);
  if (!jwk) throw new Error("Unknown signing key.");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  keyCache.set(kid, key);
  return key;
}

export async function verifyFirebaseToken(token: string): Promise<FirebaseUser> {
  const projectId = firebaseProjectId();
  if (!projectId) throw new Error("Firebase is not configured on the server (FIREBASE_PROJECT_ID).");

  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid token.");
  const [h, p, s] = parts as [string, string, string];
  let header: { alg?: string; kid?: string };
  try {
    header = parseJson<{ alg?: string; kid?: string }>(h);
  } catch {
    throw new Error("Invalid token.");
  }
  if (header.alg !== "RS256" || !header.kid) throw new Error("Invalid token.");

  const key = await signingKey(header.kid);
  const data = new TextEncoder().encode(`${h}.${p}`);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(s) as BufferSource, data);
  if (!ok) throw new Error("Invalid token signature.");

  let c: {
    iss?: string; aud?: string; sub?: string; exp?: number; iat?: number; auth_time?: number;
    email?: string; email_verified?: boolean; name?: string; picture?: string;
    firebase?: { sign_in_provider?: string };
  };
  try {
    c = parseJson<typeof c>(p);
  } catch {
    throw new Error("Invalid token.");
  }
  const now = Math.floor(Date.now() / 1000);
  if (c.aud !== projectId || c.iss !== `https://securetoken.google.com/${projectId}`) throw new Error("Token is for a different project.");
  if (!c.sub || c.sub.length > 128) throw new Error("Invalid token.");
  if (!c.exp || c.exp <= now) throw new Error("Your session expired. Please sign in again.");
  if (c.iat && c.iat > now + 300) throw new Error("Invalid token.");

  const provider = c.firebase?.sign_in_provider ?? "unknown";
  const emailVerified = c.email_verified === true;
  // Email + password accounts must have confirmed their address; Google accounts always arrive verified.
  if (provider === "password" && !emailVerified) throw new Error("Please confirm your email address first.");

  return { uid: c.sub, email: c.email ?? null, name: c.name ?? null, picture: c.picture ?? null, emailVerified, provider };
}
