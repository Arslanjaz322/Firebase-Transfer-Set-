import { describe, expect, it } from "vitest";

import {
  ADMIN_SESSION_SECONDS,
  createAdminToken,
  credentialsMatch,
  isLockedOut,
  verifyAdminToken,
} from "@/lib/admin-session.server";

const env = { username: "owner", password: "correct horse battery", secret: "s".repeat(64) };

describe("owner panel sign-in", () => {
  it("accepts only the exact owner username and password", async () => {
    expect(await credentialsMatch(env, "owner", "correct horse battery")).toBe(true);
    expect(await credentialsMatch(env, "owner", "wrong")).toBe(false);
    expect(await credentialsMatch(env, "someone", "correct horse battery")).toBe(false);
  });

  it("locks out after 8 failed attempts", () => {
    expect(isLockedOut(7)).toBe(false);
    expect(isLockedOut(8)).toBe(true);
  });

  it("issues a session that expires after 8 hours", async () => {
    const now = Date.UTC(2026, 0, 1);
    const token = await createAdminToken(env, now);
    expect(ADMIN_SESSION_SECONDS).toBe(8 * 60 * 60);
    expect(await verifyAdminToken(env, token, now + 60_000)).toBe(true);
    expect(await verifyAdminToken(env, token, now + ADMIN_SESSION_SECONDS * 1000 + 1000)).toBe(false);
  });

  it("rejects tampered tokens and tokens from before a password change", async () => {
    const token = await createAdminToken(env);
    expect(await verifyAdminToken(env, token.slice(0, -2) + "xx")).toBe(false);
    expect(await verifyAdminToken({ ...env, password: "new password value" }, token)).toBe(false);
  });
});
