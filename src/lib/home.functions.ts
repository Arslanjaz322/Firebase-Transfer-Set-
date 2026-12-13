import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { DEFAULT_HOME, HOME_FIELD_MAX, HOME_FIELDS, normalizeHome, type HomeContent } from "./home-content";

/** Public: anyone can read the home page texts. */
export const getHomeContent = createServerFn({ method: "GET" }).handler(async (): Promise<HomeContent> => {
  try {
    const { getDb } = await import("./db.server");
    const db = await getDb();
    const row = await db.prepare("SELECT content FROM home_content WHERE id = 1").first<{ content: string }>();
    if (!row) return DEFAULT_HOME;
    return normalizeHome(JSON.parse(row.content));
  } catch {
    return DEFAULT_HOME;
  }
});

export const homeContentQuery = () =>
  queryOptions({ queryKey: ["home-content"], queryFn: () => getHomeContent(), staleTime: 60_000 });

const homeSchema = z.object(
  Object.fromEntries(HOME_FIELDS.map((k) => [k, z.string().max(HOME_FIELD_MAX)])) as Record<keyof HomeContent, z.ZodString>,
);

/** Owner only: saves the home page texts for every visitor. */
export const saveHomeContent = createServerFn({ method: "POST" })
  .inputValidator((d) => homeSchema.parse(d))
  .handler(async ({ data }) => {
    const { requestIsAdmin } = await import("./admin-session.server");
    if (!(await requestIsAdmin())) throw new Error("Owner sign-in required");
    const content = normalizeHome(data);
    const { getDb, nowIso } = await import("./db.server");
    const db = await getDb();
    await db
      .prepare("INSERT INTO home_content (id, content, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at")
      .bind(JSON.stringify(content), nowIso())
      .run();
    return content;
  });
