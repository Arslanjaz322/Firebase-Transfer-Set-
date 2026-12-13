import { createFileRoute } from "@tanstack/react-router";

import { requestIsAdmin } from "@/lib/admin-session.server";
import { bigTextStatements, getDb, nowIso, readBigText } from "@/lib/db.server";

/**
 * Shared template store used by the embedded tool (public/pdt/tool.html calls ./api/config).
 * GET is public (everyone sees the owner's templates). PUT requires the owner-panel session.
 * Pages/categories are stored as the exact JSON text the tool sent (in D1 chunks), so its read-back check matches byte-for-byte.
 */
const MAX_BYTES = 25_000_000;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const Route = createFileRoute("/pdt/api/config")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const db = await getDb();
          const row = await db.prepare("SELECT rev FROM site_config WHERE id = 1").first<{ rev: number }>();
          if (!row) return json({ rev: 0, pages: [], cats: [] });
          const [pages, cats] = await Promise.all([readBigText(db, "site_config:pages", "[]"), readBigText(db, "site_config:cats", "[]")]);
          const body = `{"rev":${Number(row.rev) || 0},"pages":${pages},"cats":${cats}}`;
          return new Response(body, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
        } catch (e) {
          console.error("[pdt/api/config GET]", e);
          return json({ error: "Templates are unavailable right now." }, 503);
        }
      },
      PUT: async ({ request }) => {
        const origin = request.headers.get("origin");
        if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: "Forbidden" }, 403);
        if (request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Forbidden" }, 403);
        if (!(await requestIsAdmin())) return json({ error: "Owner sign-in required" }, 401);

        const raw = await request.text();
        if (raw.length > MAX_BYTES) return json({ error: "Templates are too large" }, 413);
        let body: { pages?: unknown; cats?: unknown; rev?: unknown };
        try {
          body = JSON.parse(raw);
        } catch {
          return json({ error: "Invalid data" }, 400);
        }
        if (!Array.isArray(body.pages) || !body.pages.length || !Array.isArray(body.cats)) {
          return json({ error: "Invalid data" }, 400);
        }
        const pagesText = JSON.stringify(body.pages);
        if (/<script|<iframe|javascript:/i.test(pagesText)) return json({ error: "Pages contain unsafe code" }, 400);

        try {
          const db = await getDb();
          const cur = await db.prepare("SELECT rev FROM site_config WHERE id = 1").first<{ rev: number }>();
          const curRev = cur?.rev ?? 0;
          if (Number(body.rev ?? 0) !== curRev) return json({ error: "Newer changes exist", rev: curRev }, 409);
          const next = curRev + 1;
          await db.batch([
            ...bigTextStatements(db, "site_config:pages", pagesText),
            ...bigTextStatements(db, "site_config:cats", JSON.stringify(body.cats)),
            db
              .prepare("INSERT INTO site_config (id, rev, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET rev = excluded.rev, updated_at = excluded.updated_at")
              .bind(next, nowIso()),
          ]);
          return json({ rev: next });
        } catch (e) {
          console.error("[pdt/api/config PUT]", e);
          return json({ error: "Could not save templates" }, 500);
        }
      },
    },
  },
});
