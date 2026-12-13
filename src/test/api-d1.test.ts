// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";

import { Route } from "@/routes/api.app";

/**
 * End-to-end check of the data API against a real (local) D1 database, with real RS256-signed
 * Firebase-style tokens. Google's key endpoint is stubbed with our own test key.
 */
const PROJECT = "demo-proj";
let privateKey: CryptoKey;
let dispose: () => Promise<void>;

const b64u = (b: ArrayBuffer | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b);
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function token(uid: string, extra: Record<string, unknown> = {}, aud = PROJECT) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", kid: "k1", typ: "JWT" }));
  const body = b64u(
    JSON.stringify({
      iss: `https://securetoken.google.com/${PROJECT}`, aud, sub: uid, iat: now - 5, exp: now + 3600, auth_time: now - 5,
      email: `${uid}@example.com`, email_verified: true, name: `User ${uid}`, firebase: { sign_in_provider: "google.com" }, ...extra,
    }),
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64u(sig)}`;
}

async function call(tok: string | null, payload: Record<string, unknown>) {
  const handlers = (Route.options as unknown as { server: { handlers: { POST: (c: { request: Request }) => Promise<Response> } } }).server.handlers;
  const res = await handlers.POST({
    request: new Request("http://x/api/app", {
      method: "POST",
      headers: { "content-type": "application/json", ...(tok ? { authorization: `Bearer ${tok}` } : {}) },
      body: JSON.stringify(payload),
    }),
  });
  return { status: res.status, body: (await res.json()) as { data?: any; error?: string } };
}

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  privateKey = pair.privateKey;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  vi.stubGlobal(
    "fetch",
    async (input: unknown) => {
      if (String(input).includes("securetoken@system.gserviceaccount.com")) return new Response(JSON.stringify({ keys: [jwk] }));
      throw new Error("unexpected fetch " + String(input));
    },
  );
  process.env["FIREBASE_PROJECT_ID"] = PROJECT;
  const proxy = await getPlatformProxy({ configPath: "wrangler.jsonc", persist: false });
  (globalThis as Record<string, unknown>)["__env__"] = proxy.env;
  dispose = proxy.dispose;
}, 60_000);

afterAll(async () => {
  await dispose?.();
});

describe("data API on D1", () => {
  it("rejects missing, forged and wrong-project tokens", async () => {
    expect((await call(null, { action: "files.list" })).status).toBe(401);
    expect((await call("aaa.bbb.ccc", { action: "files.list" })).status).toBe(401);
    expect((await call(await token("u1", {}, "other-project"), { action: "files.list" })).status).toBe(401);
    const good = await token("u1");
    const tampered = good.slice(0, -4) + (good.endsWith("AAAA") ? "BBBB" : "AAAA");
    expect((await call(tampered, { action: "files.list" })).status).toBe(401);
  });

  it("requires a confirmed email for password accounts", async () => {
    const t = await token("pw1", { email_verified: false, firebase: { sign_in_provider: "password" } });
    expect((await call(t, { action: "files.list" })).status).toBe(401);
  });

  it("saves, opens, updates, renames, lists and deletes a file and logs activity", async () => {
    const t = await token("u1");
    const created = await call(t, { action: "files.create", name: "  Plot 12  ", data: { v: 1, form: { plot_no: "12", sector: "" }, doc: { pages: [1] } } });
    expect(created.status).toBe(200);
    const id = created.body.data.id as string;
    expect(created.body.data.name).toBe("Plot 12");
    expect(id).toMatch(/^[0-9a-f-]{36}$/i);

    const opened = await call(t, { action: "files.get", id });
    expect(opened.body.data.data).toEqual({ v: 1, form: { plot_no: "12", sector: "" } }); // pages are not stored
    expect(opened.body.data.filled_count).toBe(1);

    expect((await call(t, { action: "files.update", id, data: { v: 1, form: { plot_no: "12", sector: "A" } } })).status).toBe(200);
    expect((await call(t, { action: "files.rename", id, name: "Plot 12 final" })).status).toBe(200);
    const list = await call(t, { action: "files.list" });
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ name: "Plot 12 final", filled_count: 2 });

    const acts = await call(t, { action: "activity.list" });
    expect(acts.body.data.map((a: { action: string }) => a.action).sort()).toEqual(["created", "renamed", "saved"]);

    expect((await call(t, { action: "files.delete", id })).status).toBe(200);
    expect((await call(t, { action: "files.list" })).body.data).toHaveLength(0);
  });

  it("keeps every person's files private", async () => {
    const a = await token("alice");
    const b = await token("bob");
    const id = (await call(a, { action: "files.create", name: "Alice file", data: { form: { x: "1" } } })).body.data.id as string;
    expect((await call(b, { action: "files.get", id })).body.data).toBeNull();
    expect((await call(b, { action: "files.update", id, data: {} })).status).toBe(404);
    expect((await call(b, { action: "files.rename", id, name: "hacked" })).status).toBe(404);
    await call(b, { action: "files.delete", id });
    expect((await call(a, { action: "files.list" })).body.data).toHaveLength(1);
    expect((await call(b, { action: "files.list" })).body.data).toHaveLength(0);
  });

  it("allows at most 10 files, a valid name and a sane size", async () => {
    const t = await token("limit");
    for (let i = 0; i < 10; i++) expect((await call(t, { action: "files.create", name: `F${i}`, data: {} })).status).toBe(200);
    const over = await call(t, { action: "files.create", name: "one more", data: {} });
    expect(over.status).toBe(400);
    expect(over.body.error).toMatch(/up to 10 files/);
    expect((await call(await token("names"), { action: "files.create", name: "   ", data: {} })).status).toBe(400);
    expect((await call(await token("names"), { action: "files.create", name: "x".repeat(121), data: {} })).status).toBe(400);
    expect((await call(await token("names"), { action: "files.create", name: "big", data: { form: { a: "x".repeat(1_600_000) } } })).status).toBe(400);
  });

  it("creates the profile from the sign-in and lets the person change their name", async () => {
    const t = await token("prof");
    expect((await call(t, { action: "profile.get" })).body.data).toMatchObject({ id: "prof", email: "prof@example.com", full_name: "User prof" });
    await call(t, { action: "profile.setName", name: "Ali Khan" });
    expect((await call(t, { action: "profile.get" })).body.data.full_name).toBe("Ali Khan");
  });
});
