import type { Offer, OfferScore, Rule, RuleResult, SignalValue } from "./types";

// Pure scoring engine. No IO. Everything auditable: every rule produces a
// RuleResult with a human-readable reason, hit or miss. Unverified signals
// NEVER contribute points -- the whole product promise is verify-before-list.

export interface Gates {
  /** Google Maps not "permanently closed" / recent activity confirmed. */
  aliveConfirmed: boolean;
  /**
   * Dead-domain cross-search done: no live site under the business name,
   * and no successor business at the same address/phone (Wiesner/Radtke rule).
   */
  crossSearchConfirmed: boolean;
}

function asNumber(v: string): number | null {
  if (v.trim() === "" || v.toLowerCase() === "n/a") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function asBool(v: string): boolean | null {
  const s = v.trim().toLowerCase();
  if (["true", "1", "yes"].includes(s)) return true;
  if (["false", "0", "no"].includes(s)) return false;
  return null;
}

function conditionHit(
  signal: SignalValue | undefined,
  op: Rule["op"],
  value: string | null,
): { hit: boolean; reason: string } {
  if (!signal) return { hit: false, reason: "signal missing" };
  if (!signal.verified) return { hit: false, reason: "signal not verified yet" };
  const sv = signal.value;
  switch (op) {
    case "exists":
      return { hit: sv.trim() !== "", reason: `value="${sv}"` };
    case "gte":
    case "lte": {
      const a = asNumber(sv);
      const b = value === null ? null : asNumber(value);
      if (a === null || b === null) return { hit: false, reason: `not numeric (${sv})` };
      const hit = op === "gte" ? a >= b : a <= b;
      return { hit, reason: `${a} ${op === "gte" ? ">=" : "<="} ${b}` };
    }
    case "eq":
      return {
        hit: sv.trim().toLowerCase() === (value ?? "").trim().toLowerCase(),
        reason: `"${sv}" == "${value}"`,
      };
    case "is_true":
    case "is_false": {
      const b = asBool(sv);
      if (b === null) return { hit: false, reason: `not boolean (${sv})` };
      return { hit: op === "is_true" ? b : !b, reason: `value=${b}` };
    }
    case "in": {
      const list = (value ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
      const hit = list.includes(sv.trim().toLowerCase());
      return { hit, reason: `"${sv}" in [${list.join(", ")}]` };
    }
  }
}

export function evaluateRule(rule: Rule, signals: Map<string, SignalValue>): RuleResult {
  const c1 = conditionHit(signals.get(rule.signalKey), rule.op, rule.value);
  let hit = c1.hit;
  let reason = `${rule.signalKey}: ${c1.reason}`;
  if (rule.signalKey2 && rule.op2) {
    const c2 = conditionHit(signals.get(rule.signalKey2), rule.op2, rule.value2);
    hit = hit && c2.hit;
    reason += ` AND ${rule.signalKey2}: ${c2.reason}`;
  }
  return { ruleId: rule.id, hit, points: hit ? rule.points : 0, reason };
}

export function scoreOffer(
  offer: Offer,
  rules: Rule[],
  signalList: SignalValue[],
  gates: Gates,
): OfferScore {
  const signals = new Map(signalList.map((s) => [s.key, s]));
  const results = rules.map((r) => evaluateRule(r, signals));
  const score = results.reduce((sum, r) => sum + r.points, 0);
  const meetsThreshold = score >= offer.threshold;

  const blockedBy: string[] = [];
  // Gate 1: a lead is never qualified while the business itself is unconfirmed.
  // Encodes the Bertram Steiner walk-in (dead domain, permanently closed).
  if (!gates.aliveConfirmed) blockedBy.push("business_alive not confirmed");
  // Gate 2: dead-domain points only count as qualified after cross-search.
  // Encodes Wiesner (moved domain) + Radtke (practice succession at same address).
  const deadDomainScored = results.some(
    (r) => r.hit && rules.find((x) => x.id === r.ruleId)?.signalKey === "website_dead",
  );
  if (deadDomainScored && !gates.crossSearchConfirmed) {
    blockedBy.push("name/address cross-search not confirmed");
  }

  return {
    offerId: offer.id,
    offerName: offer.name,
    score,
    threshold: offer.threshold,
    meetsThreshold,
    blockedBy: meetsThreshold ? blockedBy : [],
    qualified: meetsThreshold && blockedBy.length === 0,
    results,
  };
}

/** Score against every active offer; primary = highest qualified (or highest meeting threshold). */
export function scoreAll(
  offersWithRules: { offer: Offer; rules: Rule[] }[],
  signalList: SignalValue[],
  gates: Gates,
): OfferScore[] {
  return offersWithRules
    .filter(({ offer }) => offer.active)
    .map(({ offer, rules }) => scoreOffer(offer, rules, signalList, gates))
    .sort((a, b) => b.score - a.score);
}
