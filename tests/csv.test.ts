import { describe, expect, it } from "vitest";
import { csvToBusinesses, parseCsv } from "@/lib/csv";

describe("parseCsv", () => {
  it("handles quoted fields with commas and escaped quotes", () => {
    const rows = parseCsv('a,"b, with comma","say ""hi"""\n1,2,3');
    expect(rows[0]).toEqual(["a", "b, with comma", 'say "hi"']);
    expect(rows[1]).toEqual(["1", "2", "3"]);
  });
  it("handles CRLF and trailing newline", () => {
    const rows = parseCsv("a,b\r\n1,2\r\n");
    expect(rows).toHaveLength(2);
  });
});

describe("csvToBusinesses (real HQ lead-list shape)", () => {
  const header = "name,business,phone,email,address,website,signal,confidence,notes";
  it("maps the dentist-charlottenburg CSV columns", () => {
    const csv = `${header}\nMichael Hahne,Zahnarztpraxis Michael Hahne,030 34098668,,"Nordhauser Str. 20, 10589 Berlin",none found,no_website,confirmed,note text`;
    const { businesses, errors } = csvToBusinesses(csv);
    expect(errors).toHaveLength(0);
    expect(businesses).toHaveLength(1);
    const b = businesses[0]!;
    expect(b.name).toBe("Zahnarztpraxis Michael Hahne"); // business column wins over person name
    expect(b.websiteUrl).toBe(""); // "none found" normalized to empty
    expect(b.address).toBe("Nordhauser Str. 20, 10589 Berlin");
  });

  it("imports signal hint columns as hints, not fields", () => {
    const csv = "business,website,rating,review_count\nCafe X,cafex.de,4.6,120";
    const { businesses } = csvToBusinesses(csv);
    expect(businesses[0]!.signalHints).toEqual({ rating: "4.6", review_count: "120" });
  });

  it("skips rows without a name and reports them", () => {
    const csv = "business,phone\n,123";
    const { businesses, errors } = csvToBusinesses(csv);
    expect(businesses).toHaveLength(0);
    expect(errors[0]).toContain("no business name");
  });
});
