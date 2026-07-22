// Canonical signal keys. Operators may define arbitrary additional keys;
// these are the ones the built-in verifiers know how to fill.
export const KNOWN_SIGNAL_KEYS = [
  "website_status",
  "website_dead",
  "has_ssl",
  "has_viewport",
  "copyright_stale",
  "pagespeed_mobile_score",
  "rating",
  "review_count",
  "unanswered_review_count",
  "reviews_recent_negative_flag",
  "has_active_ads",
  "social_links_present",
  "category",
] as const;

export type WebsiteStatus =
  | "live"
  | "none" // no url on record at all
  | "dead_dns"
  | "ssl_fail"
  | "http_error"
  | "placeholder"
  | "timeout";

export type SignalMethod =
  | "live_fetch"
  | "pagespeed"
  | "apify"
  | "manual"
  | "csv_unverified";

export interface SignalValue {
  key: string;
  value: string; // stored as string; scoring coerces
  verified: boolean;
  evidence: string;
  method: SignalMethod;
  checkedAt: string;
}

export type CheckKey = "business_alive" | "name_cross_search";
export type CheckStatus = "pending" | "passed" | "failed" | "not_required";

export interface Check {
  key: CheckKey;
  status: CheckStatus;
  evidence: string;
  checkedAt: string | null;
}

export type RuleOp =
  | "gte"
  | "lte"
  | "eq"
  | "is_true"
  | "is_false"
  | "exists"
  | "in"; // comma-separated list, case-insensitive

export interface Rule {
  id: number;
  offerId: number;
  signalKey: string;
  op: RuleOp;
  value: string | null;
  // Optional AND condition (e.g. rating >= 4.2 AND review_count >= 30)
  signalKey2: string | null;
  op2: RuleOp | null;
  value2: string | null;
  points: number;
}

export type DeliverableKind =
  | "review_replies"
  | "website_outline"
  | "ad_brief"
  | "custom"
  | "none";

export interface Offer {
  id: number;
  operatorId: number;
  name: string;
  priceCents: number;
  currency: string;
  cadence: "one_time" | "monthly";
  deliverableKind: DeliverableKind;
  deliverablePrompt: string | null;
  threshold: number;
  active: boolean;
}

export type BusinessStatus = "new" | "verified" | "disqualified";

export interface Business {
  id: number;
  operatorId: number;
  name: string;
  category: string;
  district: string;
  address: string;
  phone: string;
  email: string;
  websiteUrl: string; // "" = none on record
  source: "manual" | "csv" | "api";
  status: BusinessStatus;
  disqualifyReason: string;
  createdAt: string;
}

export interface RuleResult {
  ruleId: number;
  hit: boolean;
  points: number;
  reason: string;
}

export interface OfferScore {
  offerId: number;
  offerName: string;
  score: number;
  threshold: number;
  meetsThreshold: boolean;
  /** Qualification gates that are still unmet (empty = fully qualified). */
  blockedBy: string[];
  qualified: boolean;
  results: RuleResult[];
}

export interface Review {
  id: number;
  businessId: number;
  author: string;
  rating: number;
  text: string;
  reviewDate: string;
  ownerResponse: string; // "" = unanswered
  language: string;
}
