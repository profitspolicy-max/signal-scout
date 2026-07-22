import { describe, expect, it } from "vitest";
import { classifyBody, extractSocialLinks, isDeadStatus, isForbiddenTarget, normalizeUrl } from "@/lib/website-check";

describe("isForbiddenTarget (SSRF guard)", () => {
  it("blocks loopback, private ranges, link-local, and internal names", () => {
    for (const bad of [
      "https://localhost/admin",
      "https://127.0.0.1/",
      "https://10.0.0.5/",
      "https://172.20.1.1/",
      "https://192.168.1.1/router",
      "https://169.254.169.254/latest/meta-data/",
      "https://nas.local/",
      "https://db.internal/",
    ]) {
      expect(isForbiddenTarget(bad), bad).toBe(true);
    }
  });
  it("allows normal public hosts", () => {
    expect(isForbiddenTarget("https://example.com")).toBe(false);
    expect(isForbiddenTarget("https://praxis-muster.de/kontakt")).toBe(false);
  });
});

describe("normalizeUrl", () => {
  it("adds https and rejects none-ish values", () => {
    expect(normalizeUrl("example.de")).toBe("https://example.de");
    expect(normalizeUrl("http://example.de")).toBe("http://example.de");
    expect(normalizeUrl("none found")).toBeNull();
    expect(normalizeUrl("  ")).toBeNull();
  });
});

describe("extractSocialLinks", () => {
  it("finds profile links, skips share widgets, dedupes", () => {
    const body = `
      <a href="https://www.instagram.com/praxismuster/">IG</a>
      <a href="https://facebook.com/praxismuster">FB</a>
      <a href="https://www.facebook.com/sharer/sharer.php?u=x">share</a>
      <a href="https://instagram.com/praxismuster/">dup</a>
      <a href="https://example.com/about">not social</a>`;
    const links = extractSocialLinks(body);
    expect(links).toContain("https://instagram.com/praxismuster/");
    expect(links.some((l) => l.includes("facebook.com/praxismuster"))).toBe(true);
    expect(links.some((l) => l.includes("sharer"))).toBe(false);
    expect(links.some((l) => l.includes("example.com"))).toBe(false);
  });

  it("live classifyBody populates socialLinks; dead paths return empty", () => {
    const live = classifyBody(200, `<a href="https://instagram.com/x1">i</a>`, "https://a.de");
    expect(live.socialLinks).toEqual(["https://instagram.com/x1"]);
    expect(classifyBody(404, "", "https://a.de").socialLinks).toEqual([]);
  });
});

describe("classifyBody", () => {
  it("flags STRATO-style German placeholder pages (zahn-wiesner pattern)", () => {
    const body = "<html><body><h1>Hier entsteht eine neue Internetpräsenz</h1>hosted by STRATO</body></html>";
    const r = classifyBody(200, body, "https://zahn-example.de");
    expect(r.status).toBe("placeholder");
    expect(isDeadStatus(r.status)).toBe(true);
  });

  it("flags parked/coming-soon pages", () => {
    expect(classifyBody(200, "This domain is parked free, courtesy of X", "https://x.de").status).toBe("placeholder");
    expect(classifyBody(200, "Our Website is coming soon!", "https://y.de").status).toBe("placeholder");
  });

  it("classifies HTTP errors", () => {
    const r = classifyBody(404, "not found", "https://x.de");
    expect(r.status).toBe("http_error");
    expect(r.evidence).toContain("404");
  });

  it("live site: detects missing viewport and stale copyright", () => {
    const year = new Date().getFullYear() - 5;
    const r = classifyBody(200, `<html><body>Willkommen! &copy; ${year} Praxis Muster</body></html>`, "https://praxis.de");
    expect(r.status).toBe("live");
    expect(r.hasViewport).toBe(false);
    expect(r.copyrightYear).toBe(year);
    expect(r.copyrightStale).toBe(true);
    expect(r.hasSsl).toBe(true);
  });

  it("live modern site: viewport present, current copyright, not stale", () => {
    const year = new Date().getFullYear();
    const body = `<html><head><meta name="viewport" content="width=device-width"></head><body>© ${year}</body></html>`;
    const r = classifyBody(200, body, "https://modern.de");
    expect(r.status).toBe("live");
    expect(r.hasViewport).toBe(true);
    expect(r.copyrightStale).toBe(false);
  });

  it("uses the NEWEST year in a range (© 2018-2026)", () => {
    const body = `<html><body>copyright 2018 - ${new Date().getFullYear()}</body></html>`;
    const r = classifyBody(200, body, "https://range.de");
    expect(r.copyrightStale).toBe(false);
  });

  it("http (no ssl) final url reports hasSsl false", () => {
    const r = classifyBody(200, "<html><body>hi</body></html>", "http://old.de");
    expect(r.hasSsl).toBe(false);
  });
});
