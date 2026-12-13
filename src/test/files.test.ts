import { describe, expect, it } from "vitest";

import { safeRedirect } from "@/lib/auth";
import { canSaveAnotherFile, filledLabel, MAX_FILES, validateFileName } from "@/lib/files";
import { fillOnly } from "@/lib/tool-bridge";

describe("file names", () => {
  it("requires a non-empty name of at most 120 characters", () => {
    expect(validateFileName("   ")).not.toBeNull();
    expect(validateFileName("a".repeat(121))).not.toBeNull();
    expect(validateFileName("Plot 12 transfer")).toBeNull();
  });
});

describe("file limit", () => {
  it("allows at most 10 saved files per account", () => {
    expect(MAX_FILES).toBe(10);
    expect(canSaveAnotherFile(9)).toBe(true);
    expect(canSaveAnotherFile(10)).toBe(false);
  });
});

describe("what gets saved", () => {
  it("keeps the filled-in details and drops the generated pages", () => {
    const saved = fillOnly({ v: 1, form: { plot_no: "1001" }, cats: ["sale"], doc: { v: 2, pages: [{}, {}] } });
    expect(saved).toEqual({ v: 1, form: { plot_no: "1001" }, cats: ["sale"] });
    expect("doc" in saved).toBe(false);
  });
});

describe("post-login redirect", () => {
  it("only allows same-site paths and never the owner panel", () => {
    expect(safeRedirect("/files")).toBe("/files");
    expect(safeRedirect("https://evil.example")).toBeUndefined();
    expect(safeRedirect("//evil.example")).toBeUndefined();
    expect(safeRedirect("/admin")).toBeUndefined();
  });
});

describe("filled details label", () => {
  it("counts filled details instead of pages", () => {
    expect(filledLabel(1)).toBe("1 detail filled");
    expect(filledLabel(5)).toBe("5 details filled");
  });
});
