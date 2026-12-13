/**
 * Owner-panel session: a signed, expiring token in an HttpOnly cookie.
 * The signing key mixes ADMIN_SESSION_SECRET with the current owner password,
 * so changing the password signs out every existing owner session.
 */
import { getCookie } from "@tanstack/react-start/server";

export const ADMIN_COOKIE = "pdt_admin";
export const ADMIN_SESSION_SECONDS = 8 * 60 * 60;
export const MAX_FAILED_ATTEMPTS = 8;
export const LOCKOUT_MINUTES = 15;

const enc = new TextEncoder();

function b64url(bytes: ArrayBuffer | Uint8Array) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256(value: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}

async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}

export function timingSafeEqual(a: string | Uint8Array, b: string | Uint8Array) {
  const x = typeof a === "string" ? enc.encode(a) : a;
  const y = typeof b === "string" ? enc.encode(b) : b;
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export type AdminEnv = { username: string; password: string; secret: string };

export function readAdminEnv(): AdminEnv | null {
  const username = process.env["ADMIN_USERNAME"];
  const password = process.env["ADMIN_PASSWORD"];
  const secret = process.env["ADMIN_SESSION_SECRET"];
  if (!username || !password || !secret) return null;
  return { username, password, secret };
}

async function signingKey(env: AdminEnv) {
  return `${env.secret}|${b64url(await sha256(env.password))}`;
}

/** Compares both fields in constant time (no early exit on the username). */
export async function credentialsMatch(env: AdminEnv, username: string, password: string) {
  const [a, b, c, d] = await Promise.all([sha256(username), sha256(env.username), sha256(password), sha256(env.password)]);
  const userOk = timingSafeEqual(a, b);
  const passOk = timingSafeEqual(c, d);
  return userOk && passOk;
}

export async function createAdminToken(env: AdminEnv, nowMs = Date.now()) {
  const exp = Math.floor(nowMs / 1000) + ADMIN_SESSION_SECONDS;
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const payload = `v1.${exp}.${nonce}`;
  return `${payload}.${await hmac(await signingKey(env), payload)}`;
}

export async function verifyAdminToken(env: AdminEnv, token: string | undefined | null, nowMs = Date.now()) {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp * 1000 <= nowMs) return false;
  const payload = parts.slice(0, 3).join(".");
  const expected = await hmac(await signingKey(env), payload);
  return timingSafeEqual(expected, parts[3] ?? "");
}

export function isLockedOut(recentFailures: number) {
  return recentFailures >= MAX_FAILED_ATTEMPTS;
}

export const adminCookieOptions = {
  httpOnly: true,
  secure: true,
  // The site can be shown inside another page (e.g. the editor preview); partitioned keeps the cookie to that context.
  sameSite: "none" as const,
  partitioned: true,
  path: "/",
  maxAge: ADMIN_SESSION_SECONDS,
};

/** True when the current request carries a valid owner session cookie. */
export async function requestIsAdmin() {
  const env = readAdminEnv();
  if (!env) return false;
  return verifyAdminToken(env, getCookie(ADMIN_COOKIE));
}

export function clientIp(headers: Headers) {
  return (
    headers.get("cf-connecting-ip") ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown"
  );
}
