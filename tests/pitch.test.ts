import { describe, expect, it } from "vitest";
import { buildPitch } from "@/lib/pitch";
import type { Offer, OfferScore, Rule, SignalValue } from "@/lib/types";

function sig(key: string, value: string, verified = true, evidence = ""): SignalValue {
  return { key, value, verified, evidence: evidence || `evidence: ${key}=${value}`, method: "manual", checkedAt: "2026-07-05" };
}

const biz = { name: "Praxis Muster", websiteUrl: "praxis-muster.de" };

function mkScore(offerId: number, results: OfferScore["results"]): OfferScore {
  return {
    offerId,
    offerName: "x",
    score: results.reduce((s, r) => s + r.points, 0),
    threshold: 60,
    meetsThreshold: true,
    blockedBy: [],
    qualified: true,
    results,
  };
}

describe("buildPitch", () => {
  it("references the actual unanswered review count", () => {
    const rules: Rule[] = [
      { id: 1, offerId: 1, signalKey: "unanswered_review_count", op: "gte", value: "3", signalKey2: null, op2: null, value2: null, points: 40 },
    ];
    const pitch = buildPitch(
      mkScore(1, [{ ruleId: 1, hit: true, points: 40, reason: "5 >= 3" }]),
      rules,
      [sig("unanswered_review_count", "5")],
      biz,
    );
    expect(pitch).toContain("5 of your Google reviews");
  });

  it("dead DNS pitch names the actual domain", () => {
    const rules: Rule[] = [
      { id: 1, offerId: 2, signalKey: "website_dead", op: "is_true", value: null, signalKey2: null, op2: null, value2: null, points: 40 },
    ];
    const pitch = buildPitch(
      mkScore(2, [{ ruleId: 1, hit: true, points: 40, reason: "value=true" }]),
      rules,
      [sig("website_dead", "true"), sig("website_status", "dead_dns")],
      biz,
    );
    expect(pitch).toContain("praxis-muster.de");
    expect(pitch).toContain("resolving");
  });

  it("placeholder status gets the placeholder wording", () => {
    const rules: Rule[] = [
      { id: 1, offerId: 2, signalKey: "website_dead", op: "is_true", value: null, signalKey2: null, op2: null, value2: null, points: 40 },
    ];
    const pitch = buildPitch(
      mkScore(2, [{ ruleId: 1, hit: true, points: 40, reason: "value=true" }]),
      rules,
      [sig("website_dead", "true"), sig("website_status", "placeholder")],
      biz,
    );
    expect(pitch).toContain("placeholder");
  });

  it("returns null when nothing hit -- never a generic claim", () => {
    const rules: Rule[] = [
      { id: 1, offerId: 1, signalKey: "unanswered_review_count", op: "gte", value: "3", signalKey2: null, op2: null, value2: null, points: 40 },
    ];
    const pitch = buildPitch(mkScore(1, [{ ruleId: 1, hit: false, points: 0, reason: "signal missing" }]), rules, [], biz);
    expect(pitch).toBeNull();
  });

  it("falls back to raw evidence for operator-defined custom signals", () => {
    const rules: Rule[] = [
      { id: 9, offerId: 5, signalKey: "booking_link_missing", op: "is_true", value: null, signalKey2: null, op2: null, value2: null, points: 50 },
    ];
    const pitch = buildPitch(
      mkScore(5, [{ ruleId: 9, hit: true, points: 50, reason: "value=true" }]),
      rules,
      [sig("booking_link_missing", "true", true, "no booking widget found on site 2026-07-05")],
      biz,
    );
    expect(pitch).toContain("no booking widget found");
  });
});
