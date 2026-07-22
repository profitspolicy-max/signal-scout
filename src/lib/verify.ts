import type { DatabaseSync } from "node:sqlite";
import { getDb } from "./db";
import * as repo from "./repo";
import { checkWebsite, isDeadStatus } from "./website-check";
import { fetchPagespeedMobileScore } from "./providers/pagespeed";
import { apifyConfigured, fetchReviews } from "./providers/apify";
import { scoreAll, type Gates } from "./scoring";
import { buildPitch } from "./pitch";
import { COST_MICRO_EUR, totalMicroEur, type CostLine } from "./costs";
import { buildScorecard, deterministicSummary } from "./report";
import { generateWhySummary } from "./summary";

// Verification pipeline. Live-verifies what it can automatically, and sets
// explicit manual gates for what it cannot. The three real-world false
// positives (Wiesner moved-domain, Radtke practice-succession, Steiner
// permanently-closed) are encoded as the two checks below: nothing with a
// dead domain qualifies until a human (or a future search provider) confirms
// cross-search + business-alive.

export interface VerificationResult {
  costMicroEur: number;
  costBreakdown: CostLine[];
}

export async function runVerification(businessId: number, db: DatabaseSync = getDb()): Promise<VerificationResult> {
  const business = repo.getBusiness(businessId, db);
  if (!business) throw new Error(`Business ${businessId} not found`);
  const costs: CostLine[] = [];

  // 1. Website: always live-checkable.
  const site = await checkWebsite(business.websiteUrl);
  costs.push({ item: "website fetch", microEur: COST_MICRO_EUR.website_fetch });
  repo.upsertSignal(businessId, "website_status", site.status, true, site.evidence, "live_fetch", db);
  repo.upsertSignal(
    businessId,
    "website_dead",
    String(isDeadStatus(site.status)),
    true,
    site.evidence,
    "live_fetch",
    db,
  );
  if (site.hasSsl !== null) {
    repo.upsertSignal(businessId, "has_ssl", String(site.hasSsl), true, site.evidence, "live_fetch", db);
  }
  if (site.hasViewport !== null) {
    repo.upsertSignal(
      businessId,
      "has_viewport",
      String(site.hasViewport),
      true,
      `viewport meta ${site.hasViewport ? "present" : "missing"} at ${site.finalUrl}`,
      "live_fetch",
      db,
    );
  }
  if (site.copyrightStale !== null) {
    repo.upsertSignal(
      businessId,
      "copyright_stale",
      String(site.copyrightStale),
      true,
      `newest copyright year found: ${site.copyrightYear}`,
      "live_fetch",
      db,
    );
  }
  if (site.status === "live") {
    repo.upsertSignal(
      businessId,
      "social_links_present",
      String(site.socialLinks.length > 0),
      true,
      site.socialLinks.length > 0
        ? `found on site: ${site.socialLinks.join(", ")}`
        : `no social profile links found on ${site.finalUrl}`,
      "live_fetch",
      db,
    );
  }

  // 2. PageSpeed (only meaningful for live sites, needs API key).
  if (site.status === "live") {
    const psi = await fetchPagespeedMobileScore(site.finalUrl);
    if (psi) {
      repo.upsertSignal(businessId, "pagespeed_mobile_score", String(psi.score), true, psi.evidence, "pagespeed", db);
      costs.push({ item: "PageSpeed API", microEur: COST_MICRO_EUR.pagespeed });
    }
  }

  // 3. Reviews via Apify when configured.
  if (apifyConfigured()) {
    try {
      const fetched = await fetchReviews(`${business.name} ${business.address}`.trim());
      costs.push({ item: "Apify reviews scrape (estimate)", microEur: COST_MICRO_EUR.apify_reviews });
      if (fetched && fetched.length > 0) {
        db.prepare("DELETE FROM reviews WHERE business_id = ?").run(businessId);
        for (const r of fetched) {
          // GDPR rule (locked 2026-07-07): reviewer names/handles are used only
          // transiently to draft replies, NEVER persisted to disk or DB.
          repo.insertReview(
            {
              businessId,
              author: "",
              rating: r.rating,
              text: r.text,
              reviewDate: r.reviewDate,
              ownerResponse: r.ownerResponse,
              language: r.language,
            },
            db,
          );
        }
        deriveReviewSignals(businessId, db);
      }
    } catch {
      // Apify failure leaves review signals unverified; manual confirm still available.
    }
  }

  // 4. Category is a fact of record, count it verified once set.
  if (business.category) {
    repo.upsertSignal(businessId, "category", business.category.toLowerCase(), true, "operator-provided category", "manual", db);
  }

  // 5. Gates. business_alive is ALWAYS required before a lead qualifies.
  //    name_cross_search only matters when the domain is dead.
  const existing = new Map(repo.listChecks(businessId, db).map((c) => [c.key, c]));
  if (existing.get("business_alive")?.status !== "passed" && existing.get("business_alive")?.status !== "failed") {
    repo.upsertCheck(
      businessId,
      "business_alive",
      "pending",
      "Confirm: Google Maps listing not 'permanently closed', reviews/activity within 6-12 months, or a directory (e.g. Doctolib) lists current hours.",
      db,
    );
  }
  if (isDeadStatus(site.status)) {
    // "none" needs this check MOST: a business with no site on record may
    // simply run one under a domain nobody scraped (Hahne verification: 10
    // directories checked before "no website" was confirmed).
    const cur = existing.get("name_cross_search")?.status;
    if (cur !== "passed" && cur !== "failed") {
      repo.upsertCheck(
        businessId,
        "name_cross_search",
        "pending",
        "No working website found. Confirm: (a) no live site under the business NAME on any other domain, (b) no successor business at the same address/phone under a different name (practice succession is common, 2-for-2 in field tests).",
        db,
      );
    }
  } else {
    repo.upsertCheck(businessId, "name_cross_search", "not_required", "Website is live; cross-search not needed.", db);
  }

  rescore(businessId, db);

  // 6. Why-summary for the report. Claude when configured (grounded on
  //    verified findings only), deterministic fallback otherwise. Cost line
  //    added only when the API actually ran.
  const scorecard = buildScorecard(businessId, db);
  let summary = deterministicSummary(business, scorecard);
  let summarySource: "deterministic" | "claude" = "deterministic";
  if (process.env.ANTHROPIC_API_KEY && scorecard.some((e) => e.hitReasons.length > 0)) {
    try {
      summary = await generateWhySummary(business, scorecard);
      summarySource = "claude";
      costs.push({ item: "Claude why-summary (estimate)", microEur: COST_MICRO_EUR.claude_summary });
    } catch {
      // fall back silently; deterministic summary already set
    }
  }

  const costMicroEur = totalMicroEur(costs);
  repo.insertAuditRun({ businessId, costMicroEur, costBreakdown: costs, summary, summarySource }, db);
  return { costMicroEur, costBreakdown: costs };
}

/** Derive review aggregate signals from stored reviews (Apify or manual). */
export function deriveReviewSignals(businessId: number, db: DatabaseSync = getDb()): void {
  const reviews = repo.listReviews(businessId, db);
  if (reviews.length === 0) return;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 60);
  const recent = reviews.filter((r) => {
    const d = new Date(r.reviewDate);
    return !Number.isNaN(d.getTime()) && d >= cutoff;
  });
  const unansweredRecent = recent.filter((r) => !r.ownerResponse.trim());
  const negativeUnanswered = unansweredRecent.some((r) => r.rating > 0 && r.rating <= 3);
  repo.upsertSignal(
    businessId,
    "unanswered_review_count",
    String(unansweredRecent.length),
    true,
    `${unansweredRecent.length} of ${recent.length} reviews in last 60 days have no owner response`,
    "apify",
    db,
  );
  repo.upsertSignal(
    businessId,
    "reviews_recent_negative_flag",
    String(negativeUnanswered),
    true,
    negativeUnanswered ? "unanswered review rated 3 stars or below in last 60 days" : "no unanswered negative reviews in last 60 days",
    "apify",
    db,
  );
}

/** Re-run scoring for one business against every active offer and persist matches. */
export function rescore(businessId: number, db: DatabaseSync = getDb()): void {
  const business = repo.getBusiness(businessId, db);
  if (!business) throw new Error(`Business ${businessId} not found`);
  const signals = repo.listSignals(businessId, db);
  const checks = new Map(repo.listChecks(businessId, db).map((c) => [c.key, c]));

  const alive = checks.get("business_alive");
  const cross = checks.get("name_cross_search");

  // A failed alive-check is a hard disqualifier (Steiner rule).
  if (alive?.status === "failed") {
    repo.setBusinessStatus(businessId, "disqualified", `business not operating: ${alive.evidence}`, db);
    repo.replaceMatches(businessId, [], db);
    return;
  }
  // A failed cross-search means the "no website" premise is false (Wiesner/Radtke rule).
  if (cross?.status === "failed") {
    repo.upsertSignal(businessId, "website_dead", "false", true, `cross-search found a live site: ${cross.evidence}`, "manual", db);
  }

  const gates: Gates = {
    aliveConfirmed: alive?.status === "passed",
    crossSearchConfirmed: cross?.status === "passed" || cross?.status === "not_required",
  };

  const offers = repo.listOffers(business.operatorId, db).map((offer) => ({
    offer,
    rules: repo.listRules(offer.id, db),
  }));
  const freshSignals = repo.listSignals(businessId, db);
  const scores = scoreAll(offers, freshSignals, gates);

  const best = scores.find((s) => s.meetsThreshold);
  const matches = scores
    .filter((s) => s.meetsThreshold)
    .map((s) => {
      const offerRules = offers.find((o) => o.offer.id === s.offerId)?.rules ?? [];
      return {
        offerId: s.offerId,
        score: s.score,
        qualified: s.qualified,
        isPrimary: s.offerId === best?.offerId,
        blockedBy: s.blockedBy,
        breakdown: s.results,
        pitch: buildPitch(s, offerRules, freshSignals, business) ?? "",
      };
    });
  repo.replaceMatches(businessId, matches, db);
  repo.setBusinessStatus(businessId, "verified", "", db);
}
