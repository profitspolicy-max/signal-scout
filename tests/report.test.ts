import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/lib/db";
import * as repo from "@/lib/repo";
import { runVerification } from "@/lib/verify";
import {
  adsCheckLinks,
  buildAuditReport,
  buildScorecard,
  buildSections,
  deterministicSummary,
  rescaleTo10,
} from "@/lib/report";
import { formatEur, totalMicroEur } from "@/lib/costs";
import type { SignalValue } from "@/lib/types";

// Phase A acceptance-criteria coverage:
// A2 every finding has evidence + source, A3 gates before lead,
// A4 cost tracked + printable, GDPR reviewer names never persisted.

vi.mock("@/lib/website-check", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/lib/website-check")>();
  return {
    ...orig,
    checkWebsite: vi.fn(async () => ({
      status: "live" as const,
      finalUrl: "https://praxis-example.de/",
      hasSsl: true,
      hasViewport: false,
      copyrightYear: 2020,
      copyrightStale: true,
      socialLinks: ["https://instagram.com/praxisexample"],
      evidence: "live at https://praxis-example.de/; viewport=false; copyright=2020",
    })),
  };
});

vi.mock("@/lib/providers/apify", () => ({
  apifyConfigured: () => true,
  fetchReviews: vi.fn(async () => [
    {
      author: "Max Mustermann",
      rating: 2,
      text: "Lange Wartezeit",
      reviewDate: new Date().toISOString(),
      ownerResponse: "",
      language: "de",
    },
  ]),
}));

vi.mock("@/lib/providers/pagespeed", () => ({
  fetchPagespeedMobileScore: vi.fn(async () => null),
}));

beforeEach(() => {
  delete process.env.ANTHROPIC_API_KEY; // never call the API from tests
});

function seedBusiness(db: ReturnType<typeof createTestDb>) {
  return repo.insertBusiness(
    {
      operatorId: repo.getDefaultOperatorId(db),
      name: "Praxis Example",
      category: "dentist",
      district: "Charlottenburg",
      address: "Kantstr. 1",
      phone: "",
      email: "",
      websiteUrl: "praxis-example.de",
      source: "manual",
    },
    db,
  );
}

describe("rescaleTo10", () => {
  it("maps 0-100 engine points to 1-10", () => {
    expect(rescaleTo10(0)).toBe(1);
    expect(rescaleTo10(5)).toBe(1);
    expect(rescaleTo10(60)).toBe(6);
    expect(rescaleTo10(100)).toBe(10);
    expect(rescaleTo10(140)).toBe(10);
  });
});

describe("runVerification (mocked network)", () => {
  it("GDPR: reviewer names are NEVER persisted", async () => {
    const db = createTestDb();
    const id = seedBusiness(db);
    await runVerification(id, db);
    const reviews = repo.listReviews(id, db);
    expect(reviews.length).toBe(1);
    expect(reviews[0]!.author).toBe("");
    expect(reviews[0]!.text).toBe("Lange Wartezeit"); // content kept, identity not
  });

  it("stores social signal, audit run with cost, and deterministic summary", async () => {
    const db = createTestDb();
    const id = seedBusiness(db);
    const result = await runVerification(id, db);
    const signals = new Map(repo.listSignals(id, db).map((s) => [s.key, s]));
    expect(signals.get("social_links_present")!.value).toBe("true");
    expect(signals.get("social_links_present")!.evidence).toContain("instagram.com");

    const run = repo.getLatestAuditRun(id, db);
    expect(run).not.toBeNull();
    expect(run!.summarySource).toBe("deterministic");
    expect(run!.costMicroEur).toBe(result.costMicroEur);
    // apify ran -> cost line present; website fetch free
    expect(result.costBreakdown.some((c) => c.item.toLowerCase().includes("apify"))).toBe(true);
    // A4: 25 leads at this per-lead cost stay under EUR 2.50
    expect(result.costMicroEur * 25).toBeLessThan(2_500_000);
  });

  it("A3: nothing qualifies until business_alive is confirmed", async () => {
    const db = createTestDb();
    const id = seedBusiness(db);
    await runVerification(id, db);
    const report = buildAuditReport(id, db)!;
    for (const e of report.scorecard) expect(e.qualified).toBe(false);
  });
});

describe("report assembly", () => {
  it("A2: every finding carries evidence and a source", async () => {
    const db = createTestDb();
    const id = seedBusiness(db);
    await runVerification(id, db);
    const report = buildAuditReport(id, db)!;
    const findings = report.sections.flatMap((s) => s.findings);
    expect(findings.length).toBeGreaterThan(3);
    for (const f of findings) {
      expect(f.evidence.length, f.label).toBeGreaterThan(0);
      expect(f.source.length, f.label).toBeGreaterThan(0);
    }
  });

  it("scorecard ranks every active offer with a 1-10 score", async () => {
    const db = createTestDb();
    const id = seedBusiness(db);
    await runVerification(id, db);
    const card = buildScorecard(id, db);
    expect(card.length).toBe(3); // all seed offers, not just threshold-passers
    for (const e of card) {
      expect(e.score10).toBeGreaterThanOrEqual(1);
      expect(e.score10).toBeLessThanOrEqual(10);
    }
    const raw = card.map((e) => e.rawScore);
    expect([...raw].sort((a, b) => b - a)).toEqual(raw); // ranked desc
  });

  it("deterministic summary cites the top service and contains no em/en dashes", async () => {
    const db = createTestDb();
    const id = seedBusiness(db);
    await runVerification(id, db);
    const report = buildAuditReport(id, db)!;
    const summary = deterministicSummary(report.business, report.scorecard);
    expect(summary).toContain("Praxis Example");
    expect(summary).not.toMatch(/[–—]/);
    expect(summary).toMatch(/\/10/);
  });

  it("review aggregate finding never leaks reviewer identity", () => {
    const sections = buildSections([] as SignalValue[], { total: 12, unanswered: 7 });
    const google = sections.find((s) => s.key === "google")!;
    const agg = google.findings[0]!;
    expect(agg.value).toContain("12 total");
    expect(agg.value).toContain("7 without owner response");
    expect(agg.evidence).toContain("no reviewer names");
  });

  it("ads helper links are DE-scoped deep links", () => {
    const links = adsCheckLinks("Praxis Example");
    expect(links[0]!.url).toContain("facebook.com/ads/library");
    expect(links[0]!.url).toContain("Praxis%20Example");
    expect(links[1]!.url).toContain("adstransparency.google.com");
  });
});

describe("costs", () => {
  it("formats micro-EUR readably", () => {
    expect(formatEur(0)).toBe("EUR 0.00");
    expect(formatEur(30_000)).toBe("EUR 0.03");
    expect(totalMicroEur([{ item: "a", microEur: 30_000 }, { item: "b", microEur: 20_000 }])).toBe(50_000);
  });
});
