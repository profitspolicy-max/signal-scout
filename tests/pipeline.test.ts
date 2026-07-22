import { describe, expect, it } from "vitest";
import { createTestDb } from "@/lib/db";
import * as repo from "@/lib/repo";
import { rescore, deriveReviewSignals } from "@/lib/verify";

// End-to-end engine test on an in-memory DB with the real seeded templates.
// No network: signals are written as the verifier would write them.

function newBusiness(db: ReturnType<typeof createTestDb>, name: string, extra: Partial<Parameters<typeof repo.insertBusiness>[0]> = {}) {
  const operatorId = repo.getDefaultOperatorId(db);
  return repo.insertBusiness(
    { operatorId, name, category: "dentist", district: "Charlottenburg", address: `${name} street 1`, phone: "", email: "", websiteUrl: "dead-example.de", source: "manual", ...extra },
    db,
  );
}

describe("full pipeline on seeded templates", () => {
  it("seeds exactly 3 offer templates with rules", () => {
    const db = createTestDb();
    const offers = repo.listOffers(repo.getDefaultOperatorId(db), db);
    expect(offers.map((o) => o.name)).toEqual(["Review Reply Service", "Local Ad Management", "Outdated/No Website Fix"]);
    for (const o of offers) expect(repo.listRules(o.id, db).length).toBeGreaterThanOrEqual(3);
  });

  it("dead domain + alive-confirmed + cross-search-confirmed => qualified Website Fix lead with pitch", () => {
    const db = createTestDb();
    const id = newBusiness(db, "Praxis Dead Domain");
    repo.upsertSignal(id, "website_status", "dead_dns", true, "DNS does not resolve for https://dead-example.de", "live_fetch", db);
    repo.upsertSignal(id, "website_dead", "true", true, "DNS does not resolve", "live_fetch", db);
    repo.upsertCheck(id, "business_alive", "passed", "Maps open, review May 2026", db);
    repo.upsertCheck(id, "name_cross_search", "passed", "no live site under name; no successor at address", db);
    rescore(id, db);
    const matches = repo.listMatches(id, db);
    const primary = matches.find((m) => m.isPrimary);
    expect(primary?.offerName).toBe("Outdated/No Website Fix");
    expect(primary?.qualified).toBe(true);
    expect(primary?.pitch).toContain("dead-example.de");
  });

  it("dead domain WITHOUT confirmations stays blocked (the 3 field false positives)", () => {
    const db = createTestDb();
    const id = newBusiness(db, "Praxis Unconfirmed");
    repo.upsertSignal(id, "website_dead", "true", true, "DNS dead", "live_fetch", db);
    repo.upsertSignal(id, "website_status", "dead_dns", true, "DNS dead", "live_fetch", db);
    repo.upsertCheck(id, "business_alive", "pending", "", db);
    repo.upsertCheck(id, "name_cross_search", "pending", "", db);
    rescore(id, db);
    const primary = repo.listMatches(id, db).find((m) => m.isPrimary);
    expect(primary).toBeDefined();
    expect(primary!.qualified).toBe(false);
    expect(primary!.blockedBy.length).toBeGreaterThan(0);
  });

  it("failed alive-check disqualifies the business and clears matches (Steiner)", () => {
    const db = createTestDb();
    const id = newBusiness(db, "Praxis Closed");
    repo.upsertSignal(id, "website_dead", "true", true, "DNS dead", "live_fetch", db);
    repo.upsertCheck(id, "business_alive", "failed", "walk-in: permanently closed", db);
    rescore(id, db);
    expect(repo.getBusiness(id, db)!.status).toBe("disqualified");
    expect(repo.listMatches(id, db)).toHaveLength(0);
  });

  it("failed cross-search flips website_dead to false (Wiesner: site lives elsewhere)", () => {
    const db = createTestDb();
    const id = newBusiness(db, "Praxis Moved");
    repo.upsertSignal(id, "website_dead", "true", true, "old domain dead", "live_fetch", db);
    repo.upsertCheck(id, "business_alive", "passed", "open", db);
    repo.upsertCheck(id, "name_cross_search", "failed", "live modern site at new-domain.berlin", db);
    rescore(id, db);
    const sig = repo.listSignals(id, db).find((s) => s.key === "website_dead");
    expect(sig!.value).toBe("false");
    const primary = repo.listMatches(id, db).find((m) => m.isPrimary);
    // 40 dead-domain points gone; nothing else verified -> no match at all
    expect(primary).toBeUndefined();
  });

  it("review signals derive from stored reviews (60-day window, unanswered only)", () => {
    const db = createTestDb();
    const id = newBusiness(db, "Praxis Reviews", { websiteUrl: "" });
    const recent = new Date();
    recent.setDate(recent.getDate() - 10);
    const old = new Date();
    old.setDate(old.getDate() - 200);
    repo.insertReview({ businessId: id, author: "Anna", rating: 5, text: "Super", reviewDate: recent.toISOString(), ownerResponse: "", language: "de" }, db);
    repo.insertReview({ businessId: id, author: "Ben", rating: 2, text: "Lange Wartezeit", reviewDate: recent.toISOString(), ownerResponse: "", language: "de" }, db);
    repo.insertReview({ businessId: id, author: "Old", rating: 1, text: "alt", reviewDate: old.toISOString(), ownerResponse: "", language: "de" }, db);
    repo.insertReview({ businessId: id, author: "Cara", rating: 4, text: "Gut", reviewDate: recent.toISOString(), ownerResponse: "Danke!", language: "de" }, db);
    deriveReviewSignals(id, db);
    const signals = new Map(repo.listSignals(id, db).map((s) => [s.key, s]));
    expect(signals.get("unanswered_review_count")!.value).toBe("2");
    expect(signals.get("reviews_recent_negative_flag")!.value).toBe("true");
    expect(signals.get("unanswered_review_count")!.verified).toBe(true);
  });

  it("multi-match: primary is highest score, second qualified match is the upsell", () => {
    const db = createTestDb();
    const id = newBusiness(db, "Praxis Multi", { websiteUrl: "slow-site.de" });
    // Review Reply: 40+20+20 = 80
    repo.upsertSignal(id, "unanswered_review_count", "4", true, "4 unanswered", "manual", db);
    repo.upsertSignal(id, "rating", "4.3", true, "maps", "manual", db);
    repo.upsertSignal(id, "review_count", "35", true, "maps", "manual", db);
    // Website Fix: pagespeed 40 + ssl 20 = 60 (live site, no cross-search needed)
    repo.upsertSignal(id, "website_status", "live", true, "live", "live_fetch", db);
    repo.upsertSignal(id, "website_dead", "false", true, "live", "live_fetch", db);
    repo.upsertSignal(id, "pagespeed_mobile_score", "31", true, "PSI 31/100", "pagespeed", db);
    repo.upsertSignal(id, "has_ssl", "false", true, "http only", "live_fetch", db);
    repo.upsertCheck(id, "business_alive", "passed", "open", db);
    repo.upsertCheck(id, "name_cross_search", "not_required", "site live", db);
    rescore(id, db);
    const matches = repo.listMatches(id, db);
    const primary = matches.find((m) => m.isPrimary)!;
    expect(primary.offerName).toBe("Review Reply Service");
    expect(primary.score).toBe(80);
    const upsell = matches.find((m) => !m.isPrimary && m.qualified);
    expect(upsell).toBeDefined();
    expect(["Outdated/No Website Fix", "Local Ad Management"]).toContain(upsell!.offerName);
  });
});
