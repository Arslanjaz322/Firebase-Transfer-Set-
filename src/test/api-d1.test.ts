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

async function call(tok: string | null, payload: Record<string, unknown>, country?: string) {
  const handlers = (Route.options as unknown as { server: { handlers: { POST: (c: { request: Request }) => Promise<Response> } } }).server.handlers;
  const res = await handlers.POST({
    request: new Request("http://x/api/app", {
      method: "POST",
      headers: { "content-type": "application/json", ...(tok ? { authorization: `Bearer ${tok}` } : {}), ...(country ? { "cf-ipcountry": country } : {}) },
      body: JSON.stringify(payload),
    }),
  });
  return { status: res.status, body: (await res.json()) as { data?: any; error?: string; code?: string; kind?: string } };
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

  it("allows 10 free field saves, then asks for a payment; names and sizes are checked", async () => {
    const t = await token("limit");
    for (let i = 0; i < 10; i++) expect((await call(t, { action: "fields.create", name: `F${i}`, data: {} })).status).toBe(200);
    const over = await call(t, { action: "fields.create", name: "one more", data: {} });
    expect(over.status).toBe(402);
    expect(over.body.code).toBe("payment_required");
    expect(over.body.kind).toBe("fields");
    expect(over.body.error).toMatch(/10 free field saves/);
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

  describe("file saves and payments", () => {
    const pages = [{ pid: "p1", cats: "open", html: "<p>Hello</p>" }, { pid: "p2", cats: "open", html: "<p>World</p>" }];
    const data = { cats: ["open"], catNames: ["Open Transfer"], pages, form: { plot_no: "12" }, shown: [] };

    it("keeps file saves separate from field saves and round-trips the pages", async () => {
      const t = await token("fs1");
      const created = await call(t, { action: "filesaves.create", name: " Plot 12 · Open ", data });
      expect(created.status).toBe(200);
      const id = created.body.data.id as string;
      expect((await call(t, { action: "fields.list" })).body.data).toHaveLength(0);

      const list = (await call(t, { action: "filesaves.list" })).body.data;
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ name: "Plot 12 · Open", cat_names: "Open Transfer", page_count: 2 });

      const opened = (await call(t, { action: "filesaves.get", id })).body.data;
      expect(opened.pages).toEqual(pages);
      expect(opened.cats).toEqual(["open"]);
      expect(opened.form.form).toEqual({ plot_no: "12" });

      // saving the same file again is not a new save, so it is allowed
      const more = { ...data, pages: [...pages, { pid: "p3", cats: "open", html: "<p>!</p>" }] };
      expect((await call(t, { action: "filesaves.update", id, data: more })).status).toBe(200);
      expect((await call(t, { action: "filesaves.get", id })).body.data.pages).toHaveLength(3);
      expect((await call(t, { action: "filesaves.rename", id, name: "Renamed" })).status).toBe(200);

      expect((await call(t, { action: "filesaves.delete", id })).status).toBe(200);
      expect((await call(t, { action: "filesaves.list" })).body.data).toHaveLength(0);
      expect((await call(t, { action: "filesaves.get", id })).body.data).toBeNull();
    });

    it("rejects a file save without a category or pages, and keeps files private", async () => {
      const a = await token("fs2");
      expect((await call(a, { action: "filesaves.create", name: "x", data: { ...data, cats: [] } })).status).toBe(400);
      expect((await call(a, { action: "filesaves.create", name: "x", data: { ...data, pages: [] } })).status).toBe(400);
      const id = (await call(a, { action: "filesaves.create", name: "mine", data })).body.data.id as string;
      const b = await token("fs3");
      expect((await call(b, { action: "filesaves.get", id })).body.data).toBeNull();
      expect((await call(b, { action: "filesaves.update", id, data })).status).toBe(404);
      await call(b, { action: "filesaves.delete", id });
      expect((await call(a, { action: "filesaves.list" })).body.data).toHaveLength(1);
    });

    it("gives 1 free file save; the 2nd needs a payment (Pakistan), then there is no limit", async () => {
      process.env["PAY_EASYPAISA_NUMBER"] = "0300-0000000";
      const t = await token("pay1");
      expect((await call(t, { action: "filesaves.create", name: "first", data })).status).toBe(200);

      const blocked = await call(t, { action: "filesaves.create", name: "second", data });
      expect(blocked.status).toBe(402);
      expect(blocked.body).toMatchObject({ code: "payment_required", kind: "files" });

      const plan = (await call(t, { action: "plan.get" }, "PK")).body.data;
      expect(plan.files).toMatchObject({ used: 1, free: 1, unlimited: false, canPay: true });
      expect(plan.payInfo.methods[0]).toMatchObject({ id: "easypaisa" });
      expect((await call(t, { action: "plan.get" }, "US")).body.data.files.canPay).toBe(false);
      expect((await call(t, { action: "plan.get" }, "US")).body.data.payInfo).toBeNull();

      // outside Pakistan, and for field saves, paying is not connected yet
      const pay = { action: "payments.create", kind: "files", method: "easypaisa", txn_ref: "TID12345", sender: "03001234567" };
      expect((await call(t, pay, "US")).status).toBe(403);
      expect((await call(t, { ...pay, kind: "fields" }, "PK")).body.code).toBe("payment_unavailable");
      expect((await call(t, { ...pay, method: "paypal" }, "PK")).status).toBe(400);
      expect((await call(t, { ...pay, txn_ref: "x" }, "PK")).status).toBe(400);

      // a screenshot can replace the transaction ID; junk "screenshots" are refused (checked on a second user so the next steps are unchanged)
      const shotUser = await token("shot1");
      const shot = { ...pay, txn_ref: "" };
      expect((await call(shotUser, shot, "PK")).status).toBe(400);
      expect((await call(shotUser, { ...shot, proof: "data:text/html;base64,AAAA" }, "PK")).status).toBe(400);
      expect((await call(shotUser, { ...shot, proof: "data:image/jpeg;base64,/9j/4AAQSkZJRg==" }, "PK")).status).toBe(200);

      const sent = await call(t, pay, "PK");
      expect(sent.status).toBe(200);
      expect(sent.body.data.status).toBe("pending");
      expect((await call(t, { ...pay, txn_ref: "OTHER9999" }, "PK")).body.code).toBe("payment_pending");
      expect((await call(await token("pay2"), pay, "PK")).status).toBe(409); // same transaction ID can't be reused
      expect((await call(t, { action: "plan.get" }, "PK")).body.data.files.pending).toBe(true);
      expect((await call(t, { action: "payments.list" })).body.data[0]).toMatchObject({ kind: "files", amount: 500, currency: "PKR", status: "pending" });

      // still locked until the owner approves
      expect((await call(t, { action: "filesaves.create", name: "second", data })).status).toBe(402);

      // owner approval = payment approved + an unlimited unlock for this option
      const db = (globalThis as Record<string, any>)["__env__"].DB;
      await db.batch([
        db.prepare("UPDATE payments SET status = 'approved' WHERE user_id = ?").bind("pay1"),
        db.prepare("INSERT OR REPLACE INTO entitlements (user_id, kind, unlimited, payment_id, granted_at, expires_at) VALUES (?, 'files', 1, 'x', ?, ?)").bind("pay1", new Date().toISOString(), new Date(Date.now() + 30 * 864e5).toISOString()),
      ]);
      for (let i = 0; i < 3; i++) expect((await call(t, { action: "filesaves.create", name: `more ${i}`, data })).status).toBe(200);
      expect((await call(t, { action: "plan.get" }, "PK")).body.data.files).toMatchObject({ unlimited: true, used: 4 });
      // the field-save limit is separate and unaffected
      expect((await call(t, { action: "plan.get" }, "PK")).body.data.fields.unlimited).toBe(false);
    });
  });
});
