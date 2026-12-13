import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { isLogoDataUrl, LOGO_MAX_CHARS } from "./branding";

/** Public: tells every page whether a custom logo exists (and its version for caching). Never throws. */
export const getBranding = createServerFn({ method: "GET" }).handler(async (): Promise<{ version: string | null }> => {
  try {
    const { getDb } = await import("./db.server");
    const db = await getDb();
    const row = await db
      .prepare("SELECT updated_at FROM site_branding WHERE id = 1 AND logo_data IS NOT NULL")
      .first<{ updated_at: string }>();
    return { version: row?.updated_at ?? null };
  } catch {
    return { version: null };
  }
});

/** Owner only: replace the logo (data URL) or remove it (null). */
export const saveBranding = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ logo: z.string().max(LOGO_MAX_CHARS).nullable() }).parse(d))
  .handler(async ({ data }): Promise<{ version: string | null }> => {
    const { requestIsAdmin } = await import("./admin-session.server");
    if (!(await requestIsAdmin())) throw new Error("Owner sign-in required");
    if (data.logo !== null && !isLogoDataUrl(data.logo)) throw new Error("Please use a PNG, JPG or WebP image.");
    const { getDb } = await import("./db.server");
    const db = await getDb();
    const now = new Date().toISOString();
    try {
      await db
        .prepare("INSERT INTO site_branding (id, logo_data, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET logo_data = excluded.logo_data, updated_at = excluded.updated_at")
        .bind(data.logo, now)
        .run();
    } catch {
      throw new Error("Could not save the logo. Check that the D1 database is connected.");
    }
    return { version: data.logo ? now : null };
  });
