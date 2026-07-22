import type { DatabaseSync } from "node:sqlite";
import { getDb } from "./db";
import * as repo from "./repo";
import { scoreAll, type Gates } from "./scoring";
import type { Business, Check, OfferScore, SignalValue } from "./types";

// Audit Report assembly. Pure reads + pure formatting: every finding carries
// its evidence and source (A2: no claim without a source). Scores rescale
// 0-100 engine points to the 1-10 scale Jacob pitches with.

export function rescaleTo10(score: number): number {
  if (score <= 0) return 1;
  return Math.max(1, Math.min(10, Math.round(score / 10)));
}

export interface Finding {
  label: string;
  value: string;
  gap: boolean | null; // true = sellable gap, false = fine, null = unknown/not checked
  verified: boolean;
  evidence: string;
  source: string; // method + timestamp; the "where did this come from" line
}

export interface AuditSection {
  key: "website" | "google" | "social" | "ads";
  title: string;
  findings: Finding[];
}

export interface ScorecardEntry {
  offerId: number;
  offerName: string;
  priceCents: number;
  currency: string;
  cadence: string;
  score10: number;
  rawScore: number;
  meetsThreshold: boolean;
  qualified: boolean;
  blockedBy: string[];
  hitReasons: string[];
  results: OfferScore["results"];
}

export interface AuditReport {
  business: Business;
  checks: Check[];
  sections: AuditSection[];
  scorecard: ScorecardEntry[];
  summary: string;
  summarySource: "deterministic" | "claude" | "none";
  costMicroEur: number | null;
  costBreakdown: { item: string; microEur: number }[];
  auditedAt: string | null;
}

const SOURCE_LABEL: Record<string, string> = {
  live_fetch: "live website fetch",
  pagespeed: "Google PageSpeed API",
  apify: "Google Maps reviews via Apify",
  manual: "operator confirmed",
  csv_unverified: "CSV import (NOT verified)",
};

function sourceOf(s: SignalValue): string {
  return `${SOURCE_LABEL[s.method] ?? s.method}, ${s.checkedAt}`;
}

function bool(v: string): boolean {
  return v === "true";
}

// key -> section, human label, gap interpretation
function findingFor(s: SignalValue): { section: AuditSection["key"]; f: Finding } | null {
  const base = { verified: s.verified, evidence: s.evidence, source: sourceOf(s) };
  switch (s.key) {
    case "website_status":
      return {
        section: "website",
        f: {
          ...base,
          label: "Website status",
          value: s.value,
          gap: s.value === "live" ? false : true,
        },
      };
    case "pagespeed_mobile_score":
      return {
        section: "website",
        f: { ...base, label: "Mobile speed score", value: `${s.value}/100`, gap: Number(s.value) <= 49 },
      };
    case "has_ssl":
      return {
        section: "website",
        f: { ...base, label: "SSL (shows Not secure warning if missing)", value: s.value, gap: !bool(s.value) },
      };
    case "has_viewport":
      return {
        section: "website",
        f: { ...base, label: "Mobile layout (viewport meta)", value: s.value, gap: !bool(s.value) },
      };
    case "copyright_stale":
      return {
        section: "website",
        f: { ...base, label: "Copyright year stale", value: s.value, gap: bool(s.value) },
      };
    case "rating":
      return {
        section: "google",
        f: { ...base, label: "Google rating", value: s.value, gap: Number(s.value) < 4.0 },
      };
    case "review_count":
      return {
        section: "google",
        f: { ...base, label: "Google review count", value: s.value, gap: null },
      };
    case "unanswered_review_count":
      return {
        section: "google",
        f: { ...base, label: "Unanswered reviews (last 60 days)", value: s.value, gap: Number(s.value) >= 3 },
      };
    case "reviews_recent_negative_flag":
      return {
        section: "google",
        f: { ...base, label: "Unanswered negative review (last 60 days)", value: s.value, gap: bool(s.value) },
      };
    case "social_links_present":
      return {
        section: "social",
        f: { ...base, label: "Social profiles linked on website", value: s.value, gap: !bool(s.value) },
      };
    case "has_active_ads":
      return {
        section: "ads",
        f: { ...base, label: "Running ads (Meta or Google)", value: s.value, gap: !bool(s.value) },
      };
    default:
      return null; // website_dead is internal (mirrors website_status); custom keys shown in signals table
  }
}

export function buildSections(signals: SignalValue[], reviewStats: { total: number; unanswered: number }): AuditSection[] {
  const sections: Record<AuditSection["key"], AuditSection> = {
    website: { key: "website", title: "Website", findings: [] },
    google: { key: "google", title: "Google presence", findings: [] },
    social: { key: "social", title: "Social media", findings: [] },
    ads: { key: "ads", title: "Advertising", findings: [] },
  };
  for (const s of signals) {
    const hit = findingFor(s);
    if (hit) sections[hit.section].findings.push(hit.f);
  }
  if (reviewStats.total > 0) {
    sections.google.findings.push({
      label: "Reviews on record (all time)",
      value: `${reviewStats.total} total, ${reviewStats.unanswered} without owner response`,
      gap: reviewStats.unanswered > 0,
      verified: true,
      evidence: "counted from stored reviews (aggregate only, no reviewer names kept)",
      source: "review store",
    });
  }
  return [sections.website, sections.google, sections.social, sections.ads];
}

/** Score EVERY active offer (not just threshold-passers) for the 1-10 scorecard. */
export function buildScorecard(businessId: number, db: DatabaseSync = getDb()): ScorecardEntry[] {
  const business = repo.getBusiness(businessId, db);
  if (!business) return [];
  const signals = repo.listSignals(businessId, db);
  const checks = new Map(repo.listChecks(businessId, db).map((c) => [c.key, c]));
  const gates: Gates = {
    aliveConfirmed: checks.get("business_alive")?.status === "passed",
    crossSearchConfirmed:
      checks.get("name_cross_search")?.status === "passed" ||
      checks.get("name_cross_search")?.status === "not_required",
  };
  const offers = repo.listOffers(business.operatorId, db).map((offer) => ({
    offer,
    rules: repo.listRules(offer.id, db),
  }));
  const scores = scoreAll(offers, signals, gates);
  return scores.map((s) => {
    const offer = offers.find((o) => o.offer.id === s.offerId)!.offer;
    return {
      offerId: s.offerId,
      offerName: s.offerName,
      priceCents: offer.priceCents,
      currency: offer.currency,
      cadence: offer.cadence,
      score10: rescaleTo10(s.score),
      rawScore: s.score,
      meetsThreshold: s.meetsThreshold,
      qualified: s.qualified,
      blockedBy: s.blockedBy,
      hitReasons: s.results.filter((r) => r.hit).map((r) => r.reason),
      results: s.results,
    };
  });
}

/** No-LLM why-summary built strictly from verified findings. No dashes ever. */
export function deterministicSummary(business: Business, scorecard: ScorecardEntry[]): string {
  const scored = scorecard.filter((e) => e.hitReasons.length > 0);
  const top = scored[0];
  if (!top) {
    return `No verified gaps found for ${business.name} yet. Run verification or confirm signals manually before pitching.`;
  }
  const lines: string[] = [];
  lines.push(`Best opening for ${business.name}: ${top.offerName}, scored ${top.score10}/10.`);
  for (const reason of top.hitReasons.slice(0, 3)) {
    lines.push(`Checked: ${reason}.`);
  }
  const second = scored[1];
  if (second) {
    lines.push(`Second option: ${second.offerName} at ${second.score10}/10.`);
  }
  if (!top.qualified && top.blockedBy.length > 0) {
    lines.push(`Not a lead yet: confirm ${top.blockedBy.join(" and ")} first.`);
  }
  return lines.join(" ");
}

/** Assemble the full report from stored state (no network). */
export function buildAuditReport(businessId: number, db: DatabaseSync = getDb()): AuditReport | null {
  const business = repo.getBusiness(businessId, db);
  if (!business) return null;
  const signals = repo.listSignals(businessId, db);
  const checks = repo.listChecks(businessId, db);
  const reviews = repo.listReviews(businessId, db);
  const scorecard = buildScorecard(businessId, db);
  const run = repo.getLatestAuditRun(businessId, db);
  return {
    business,
    checks,
    sections: buildSections(signals, {
      total: reviews.length,
      unanswered: reviews.filter((r) => !r.ownerResponse.trim()).length,
    }),
    scorecard,
    summary: run?.summary || deterministicSummary(business, scorecard),
    summarySource: run ? run.summarySource : "none",
    costMicroEur: run?.costMicroEur ?? null,
    costBreakdown: run?.costBreakdown ?? [],
    auditedAt: run?.createdAt ?? null,
  };
}

/** Helper links for the manual ads confirm (deep links, operator clicks + confirms). */
export function adsCheckLinks(businessName: string): { label: string; url: string }[] {
  const q = encodeURIComponent(businessName);
  return [
    { label: "Meta Ad Library", url: `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=DE&q=${q}` },
    { label: "Google Ads Transparency", url: `https://adstransparency.google.com/?region=DE&query=${q}` },
  ];
}
