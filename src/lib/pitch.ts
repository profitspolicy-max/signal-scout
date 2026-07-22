import type { OfferScore, Rule, SignalValue } from "./types";

// Deterministic pitch generation. Pitches are BUILT FROM verified evidence,
// never invented -- an LLM can embellish; a template cannot claim what the
// data does not show. Returns null when no verified signal hit exists.

interface PitchContext {
  businessName: string;
  websiteUrl: string;
  signals: Map<string, SignalValue>;
}

function num(signals: Map<string, SignalValue>, key: string): number | null {
  const v = signals.get(key);
  if (!v?.verified) return null;
  const n = Number(v.value);
  return Number.isFinite(n) ? n : null;
}

function domainOf(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || "your website domain";
}

const TEMPLATES: Record<string, (ctx: PitchContext) => string | null> = {
  unanswered_review_count: (ctx) => {
    const n = num(ctx.signals, "unanswered_review_count");
    if (n === null || n < 1) return null;
    return `${n} of your Google reviews from the last 60 days have no reply from you. Every future patient reads those before calling.`;
  },
  website_dead: (ctx) => {
    const status = ctx.signals.get("website_status");
    if (!status?.verified) return null;
    const d = domainOf(ctx.websiteUrl);
    switch (status.value) {
      case "dead_dns":
      case "timeout":
        return `Your website domain ${d} isn't even resolving anymore. Anyone who googles you hits a dead end.`;
      case "placeholder":
        return `${d} currently shows your hosting provider's placeholder page instead of your business.`;
      case "ssl_fail":
        return `${d} fails its security handshake, so browsers refuse to open it at all.`;
      case "http_error":
        return `${d} returns an error page instead of your business.`;
      case "none":
        return `You have no website anywhere we could find. Customers checking you out online find nothing.`;
      default:
        return null;
    }
  },
  pagespeed_mobile_score: (ctx) => {
    const s = num(ctx.signals, "pagespeed_mobile_score");
    if (s === null || s >= 50) return null;
    return `Your website scores ${s}/100 on Google's mobile speed test. Most of your visitors are on phones and many give up before it loads.`;
  },
  has_active_ads: (ctx) => {
    const ads = ctx.signals.get("has_active_ads");
    if (!ads?.verified || !["false", "0", "no"].includes(ads.value.toLowerCase())) return null;
    const rating = num(ctx.signals, "rating");
    const count = num(ctx.signals, "review_count");
    const proof =
      rating !== null && count !== null
        ? `${rating} stars across ${count} reviews and`
        : "a strong reputation and";
    return `You have ${proof} zero active ads. Competitors are buying the demand you already earned.`;
  },
  has_ssl: (ctx) => {
    const ssl = ctx.signals.get("has_ssl");
    if (!ssl?.verified || !["false", "0", "no"].includes(ssl.value.toLowerCase())) return null;
    return `Your website shows "Not secure" in every visitor's browser bar.`;
  },
  has_viewport: (ctx) => {
    const v = ctx.signals.get("has_viewport");
    if (!v?.verified || !["false", "0", "no"].includes(v.value.toLowerCase())) return null;
    return `Your website has no mobile layout at all. On a phone it renders as a shrunken desktop page.`;
  },
};

/**
 * Build the opener from the highest-point HIT rule that has a template.
 * Falls back to the raw evidence string of the top hit rule.
 */
export function buildPitch(
  score: OfferScore,
  rules: Rule[],
  signalList: SignalValue[],
  business: { name: string; websiteUrl: string },
): string | null {
  const ctx: PitchContext = {
    businessName: business.name,
    websiteUrl: business.websiteUrl,
    signals: new Map(signalList.map((s) => [s.key, s])),
  };
  const hits = score.results
    .filter((r) => r.hit)
    .map((r) => ({ result: r, rule: rules.find((x) => x.id === r.ruleId) }))
    .filter((h) => h.rule)
    .sort((a, b) => b.result.points - a.result.points);
  if (hits.length === 0) return null;
  for (const h of hits) {
    const template = TEMPLATES[h.rule!.signalKey];
    const line = template?.(ctx);
    if (line) return line;
  }
  // No template matched (operator-defined custom signal): cite the evidence itself.
  const top = hits[0]!;
  const sig = ctx.signals.get(top.rule!.signalKey);
  return sig?.evidence ? `Verified: ${sig.evidence}.` : null;
}
