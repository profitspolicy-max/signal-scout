import { describe, expect, it } from "vitest";
import { formatBerlin } from "@/lib/format";

describe("formatBerlin", () => {
  it("converts SQLite UTC to Berlin time (CEST = UTC+2 in July)", () => {
    expect(formatBerlin("2026-07-07 12:30:00")).toBe("2026-07-07 14:30");
  });
  it("handles winter time (CET = UTC+1)", () => {
    expect(formatBerlin("2026-01-15 12:30:00")).toBe("2026-01-15 13:30");
  });
  it("passes through unparseable values and empties", () => {
    expect(formatBerlin(null)).toBe("");
    expect(formatBerlin("not a date")).toBe("not a date");
  });
});
