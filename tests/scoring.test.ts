import { describe, expect, it } from "vitest";
import { scoreOffer, scoreAll, type Gates } from "@/lib/scoring";
import type { Offer, Rule, SignalValue } from "@/lib/types";

const offer: Offer = {
  id: 1,
  operatorId: 1,
  name: "Review Reply Service",
  priceCents: 40000,
  currency: "EUR",
  cadence: "monthly",
  deliverableKind: "review_replies",
  deliverablePrompt: null,
  threshold: 60,
  active: true,
};

const rules: Rule[] = [
  { id: 1, offerId: 1, signalKey: "unanswered_review_count", op: "gte", value: "3", signalKey2: null, op2: null, value2: null, points: 40 },
  { id: 2, offerId: 1, signalKey: "rating", op: "gte", value: "4.0", signalKey2: null, op2: null, value2: null, points: 20 },
  { id: 3, offerId: 1, signalKey: "review_count", op: "gte", value: "20", signalKey2: null, op2: null, value2: null, points: 20 },
  { id: 4, offerId: 1, signalKey: "reviews_recent_negative_flag", op: "is_true", value: null, signalKey2: null, op2: null, value2: null, points: 20 },
];

function sig(key: string, value: string, verified = true): SignalValue {
  return { key, value, verified, evidence: `test evidence for ${key}`, method: "manual", checkedAt: "2026-07-05" };
}

const openGates: Gates = { aliveConfirmed: true, crossSearchConfirmed: true };

describe("scoreOffer", () => {
  it("scores the spec's Review Reply template exactly", () => {
    const s = scoreOffer(offer, rules, [
      sig("unanswered_review_count", "5"),
      sig("rating", "4.4"),
      sig("review_count", "57"),
      sig("reviews_recent_negative_flag", "true"),
    ], openGates);
    expect(s.score).toBe(100);
    expect(s.qualified).toBe(true);
    expect(s.results.every((r) => r.hit)).toBe(true);
  });

  it("unverified signals NEVER contribute points (verify-before-list promise)", () => {
    const s = scoreOffer(offer, rules, [
      sig("unanswered_review_count", "5", false),
      sig("rating", "4.4", false),
    ], openGates);
    expect(s.score).toBe(0);
    expect(s.qualified).toBe(false);
    expect(s.results[0]!.reason).toContain("not verified");
  });

  it("below threshold = not qualified even with all gates open", () => {
    const s = scoreOffer(offer, rules, [sig("rating", "4.5"), sig("review_count", "25")], openGates);
    expect(s.score).toBe(40);
    expect(s.meetsThreshold).toBe(false);
    expect(s.qualified).toBe(false);
  });

  it("blocks qualification when business_alive unconfirmed (Steiner rule)", () => {
    const s = scoreOffer(offer, rules, [
      sig("unanswered_review_count", "5"),
      sig("rating", "4.4"),
      sig("review_count", "57"),
    ], { aliveConfirmed: false, crossSearchConfirmed: true });
    expect(s.meetsThreshold).toBe(true);
    expect(s.qualified).toBe(false);
    expect(s.blockedBy).toContain("business_alive not confirmed");
  });

  it("blocks dead-domain scores until cross-search confirmed (Wiesner/Radtke rule)", () => {
    const siteOffer: Offer = { ...offer, id: 2, name: "Website Fix", deliverableKind: "website_outline" };
    const siteRules: Rule[] = [
      { id: 10, offerId: 2, signalKey: "website_dead", op: "is_true", value: null, signalKey2: null, op2: null, value2: null, points: 40 },
      { id: 11, offerId: 2, signalKey: "has_ssl", op: "is_false", value: null, signalKey2: null, op2: null, value2: null, points: 20 },
    ];
    const s = scoreOffer({ ...siteOffer, threshold: 40 }, siteRules, [sig("website_dead", "true")], {
      aliveConfirmed: true,
      crossSearchConfirmed: false,
    });
    expect(s.meetsThreshold).toBe(true);
    expect(s.qualified).toBe(false);
    expect(s.blockedBy.join(" ")).toContain("cross-search");
  });

  it("compound AND rule requires both conditions", () => {
    const adRule: Rule[] = [
      { id: 20, offerId: 3, signalKey: "rating", op: "gte", value: "4.2", signalKey2: "review_count", op2: "gte", value2: "30", points: 30 },
    ];
    const adOffer: Offer = { ...offer, id: 3, name: "Ads", threshold: 30 };
    const both = scoreOffer(adOffer, adRule, [sig("rating", "4.5"), sig("review_count", "44")], openGates);
    expect(both.score).toBe(30);
    const onlyOne = scoreOffer(adOffer, adRule, [sig("rating", "4.5"), sig("review_count", "12")], openGates);
    expect(onlyOne.score).toBe(0);
  });

  it("'in' operator matches category case-insensitively", () => {
    const catRule: Rule[] = [
      { id: 30, offerId: 4, signalKey: "category", op: "in", value: "restaurant,cafe,dentist", signalKey2: null, op2: null, value2: null, points: 30 },
    ];
    const catOffer: Offer = { ...offer, id: 4, threshold: 30 };
    expect(scoreOffer(catOffer, catRule, [sig("category", "Dentist")], openGates).score).toBe(30);
    expect(scoreOffer(catOffer, catRule, [sig("category", "florist")], openGates).score).toBe(0);
  });
});

describe("scoreAll", () => {
  it("sorts by score and skips inactive offers", () => {
    const a = { offer: { ...offer, id: 1, name: "A" }, rules };
    const b = {
      offer: { ...offer, id: 2, name: "B (inactive)", active: false },
      rules,
    };
    const scores = scoreAll([a, b], [sig("unanswered_review_count", "9"), sig("rating", "4.8"), sig("review_count", "40")], openGates);
    expect(scores).toHaveLength(1);
    expect(scores[0]!.offerName).toBe("A");
  });
});
