import { createFileRoute } from "@tanstack/react-router";

/** Serves the owner's logo as a normal cacheable image (set from /admin → Logo). 404 when none is set. */
export const Route = createFileRoute("/brand/logo")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        let logo: string | null = null;
        try {
          const { getDb } = await import("@/lib/db.server");
          const db = await getDb();
          const row = await db.prepare("SELECT logo_data FROM site_branding WHERE id = 1").first<{ logo_data: string | null }>();
          logo = row?.logo_data ?? null;
        } catch {
          logo = null;
        }
        const match = logo ? /^data:(image\/(?:png|webp|jpeg));base64,(.+)$/.exec(logo) : null;
        const type = match?.[1];
        const b64 = match?.[2];
        if (!type || !b64) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        // The address carries ?v=<version>, so a versioned URL never changes content and can be cached for a year.
        const versioned = new URL(request.url).searchParams.has("v");
        return new Response(bytes, {
          headers: {
            "content-type": type,
            "cache-control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
            "x-content-type-options": "nosniff",
          },
        });
      },
    },
  },
});
