import { describe, expect, it } from "vitest";

import { DEFAULT_HOME, normalizeHome } from "@/lib/home-content";

describe("home page content", () => {
  it("uses the owner's text and falls back to defaults for empty fields", () => {
    const c = normalizeHome({ headline: "  Welcome to Transfer Set  ", intro: "   ", unknown: "x" });
    expect(c.headline).toBe("Welcome to Transfer Set");
    expect(c.intro).toBe(DEFAULT_HOME.intro);
    expect("unknown" in c).toBe(false);
  });
});
