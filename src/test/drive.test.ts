import { describe, expect, it } from "vitest";

import { escapeQuery, formatBytes, shareUrl, splitFileName, todayISO, validateFileName, validateRecord, validateUpload } from "@/lib/drive";

describe("drive helpers", () => {
  it("keeps the extension when renaming a file", () => {
    expect(splitFileName("Staam 1001.jpg")).toEqual(["Staam 1001", ".jpg"]);
    expect(splitFileName("scan.final.pdf")).toEqual(["scan.final", ".pdf"]);
    expect(splitFileName("noext")).toEqual(["noext", ""]);
    expect(validateFileName("  ")).toMatch(/name/i);
    expect(validateFileName("a/b")).toMatch(/slash/i);
    expect(validateFileName("Sale deed")).toBeNull();
  });

  it("validates record name and date", () => {
    expect(validateRecord("", "2026-01-01")).toMatch(/name/i);
    expect(validateRecord("Plot 1", "nope")).toMatch(/date/i);
    expect(validateRecord("Plot 1", "2026-01-01")).toBeNull();
  });

  it("only accepts images and PDFs under the size limit", () => {
    expect(validateUpload({ name: "a.pdf", type: "application/pdf", size: 10 })).toBeNull();
    expect(validateUpload({ name: "a.png", type: "image/png", size: 10 })).toBeNull();
    expect(validateUpload({ name: "a.exe", type: "application/x-msdownload", size: 10 })).toMatch(/not an image or PDF/);
    expect(validateUpload({ name: "big.pdf", type: "application/pdf", size: 26 * 1024 * 1024 })).toMatch(/larger/);
  });

  it("escapes quotes for Drive queries", () => {
    expect(escapeQuery("O'Neil")).toBe("O\\'Neil");
  });

  it("builds share links", () => {
    expect(shareUrl("whatsapp", "https://x.y/z", "Plot 1")).toContain("wa.me");
    expect(shareUrl("facebook", "https://x.y/z", "Plot 1")).toContain(encodeURIComponent("https://x.y/z"));
    expect(shareUrl("email", "https://x.y/z", "Plot 1").startsWith("mailto:")).toBe(true);
  });

  it("formats sizes and dates", () => {
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.0 MB");
    expect(todayISO(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});
