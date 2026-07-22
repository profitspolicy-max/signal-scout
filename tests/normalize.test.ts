import { describe, expect, it } from "vitest";
import { normalizeSignalValue } from "@/lib/normalize";

describe("normalizeSignalValue (manual input tolerance)", () => {
  it("converts German decimal comma", () => {
    expect(normalizeSignalValue("4,9")).toBe("4.9");
    expect(normalizeSignalValue("4.6")).toBe("4.6");
  });
  it("strips trailing words from pasted values", () => {
    expect(normalizeSignalValue("474 reviews")).toBe("474");
    expect(normalizeSignalValue("4,9 Sterne")).toBe("4.9");
    expect(normalizeSignalValue("  31  ")).toBe("31");
  });
  it("leaves non-numeric values untouched", () => {
    expect(normalizeSignalValue("true")).toBe("true");
    expect(normalizeSignalValue("live")).toBe("live");
    expect(normalizeSignalValue("dentist")).toBe("dentist");
    expect(normalizeSignalValue("2026-06-01")).toBe("2026-06-01");
    expect(normalizeSignalValue("10 of 12")).toBe("10 of 12");
  });
});
