import { describe, expect, it } from "vitest";
import { extendedExpiry, PLAN_DAYS } from "@/lib/plans.server";

describe("monthly plan expiry", () => {
  const now = new Date("2026-12-19T00:00:00.000Z");
  it("starts a 30 day month from now when nothing is active", () => {
    expect(PLAN_DAYS).toBe(30);
    expect(extendedExpiry(null, now)).toBe("2027-01-18T00:00:00.000Z");
  });
  it("starts from now when the old month already ended", () => {
    expect(extendedExpiry("2026-12-01T00:00:00.000Z", now)).toBe("2027-01-18T00:00:00.000Z");
  });
  it("adds 30 days on top of time still left (early renewal)", () => {
    expect(extendedExpiry("2026-12-25T00:00:00.000Z", now)).toBe("2027-01-24T00:00:00.000Z");
  });
});
