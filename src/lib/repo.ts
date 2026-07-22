import type { DatabaseSync } from "node:sqlite";
import { getDb } from "./db";
import type {
  Business,
  Check,
  CheckKey,
  CheckStatus,
  Offer,
  Review,
  Rule,
  SignalMethod,
  SignalValue,
} from "./types";

// Thin typed data layer over node:sqlite. All statements parameterized.
// Every function takes an optional db handle so tests can inject :memory:.

type Row = Record<string, unknown>;

function mapBusiness(r: Row): Business {
  return {
    id: Number(r.id),
    operatorId: Number(r.operator_id),
    name: String(r.name),
    category: String(r.category),
    district: String(r.district),
    address: String(r.address),
    phone: String(r.phone),
    email: String(r.email),
    websiteUrl: String(r.website_url),
    source: String(r.source) as Business["source"],
    status: String(r.status) as Business["status"],
    disqualifyReason: String(r.disqualify_reason),
    createdAt: String(r.created_at),
  };
}

function mapOffer(r: Row): Offer {
  return {
    id: Number(r.id),
    operatorId: Number(r.operator_id),
    name: String(r.name),
    priceCents: Number(r.price_cents),
    currency: String(r.currency),
    cadence: String(r.cadence) as Offer["cadence"],
    deliverableKind: String(r.deliverable_kind) as Offer["deliverableKind"],
    deliverablePrompt: r.deliverable_prompt === null ? null : String(r.deliverable_prompt),
    threshold: Number(r.threshold),
    active: Number(r.active) === 1,
  };
}

function mapRule(r: Row): Rule {
  return {
    id: Number(r.id),
    offerId: Number(r.offer_id),
    signalKey: String(r.signal_key),
    op: String(r.op) as Rule["op"],
    value: r.value === null ? null : String(r.value),
    signalKey2: r.signal_key2 === null ? null : String(r.signal_key2),
    op2: r.op2 === null ? null : (String(r.op2) as Rule["op"]),
    value2: r.value2 === null ? null : String(r.value2),
    points: Number(r.points),
  };
}

function mapSignal(r: Row): SignalValue {
  return {
    key: String(r.signal_key),
    value: String(r.value),
    verified: Number(r.verified) === 1,
    evidence: String(r.evidence),
    method: String(r.method) as SignalValue["method"],
    checkedAt: String(r.checked_at),
  };
}

export function getDefaultOperatorId(db: DatabaseSync = getDb()): number {
  const r = db.prepare("SELECT id FROM operators ORDER BY id LIMIT 1").get() as Row;
  return Number(r.id);
}

// ---- businesses ----

export function listBusinesses(operatorId: number, db: DatabaseSync = getDb()): Business[] {
  return (
    db
      .prepare("SELECT * FROM businesses WHERE operator_id = ? ORDER BY created_at DESC, id DESC")
      .all(operatorId) as Row[]
  ).map(mapBusiness);
}

export function getBusiness(id: number, db: DatabaseSync = getDb()): Business | null {
  const r = db.prepare("SELECT * FROM businesses WHERE id = ?").get(id) as Row | undefined;
  return r ? mapBusiness(r) : null;
}

export function insertBusiness(
  b: Omit<Business, "id" | "status" | "disqualifyReason" | "createdAt">,
  db: DatabaseSync = getDb(),
): number {
  const res = db
    .prepare(
      `INSERT INTO businesses (operator_id, name, category, district, address, phone, email, website_url, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(operator_id, name, address) DO UPDATE SET
         category = excluded.category, phone = excluded.phone,
         email = excluded.email, website_url = excluded.website_url`,
    )
    .run(b.operatorId, b.name, b.category, b.district, b.address, b.phone, b.email, b.websiteUrl, b.source);
  if (res.lastInsertRowid && Number(res.changes) > 0) {
    const row = db
      .prepare("SELECT id FROM businesses WHERE operator_id = ? AND name = ? AND address = ?")
      .get(b.operatorId, b.name, b.address) as Row;
    return Number(row.id);
  }
  return Number(res.lastInsertRowid);
}

export function setBusinessStatus(
  id: number,
  status: Business["status"],
  reason = "",
  db: DatabaseSync = getDb(),
): void {
  db.prepare("UPDATE businesses SET status = ?, disqualify_reason = ? WHERE id = ?").run(status, reason, id);
}

// ---- signals ----

export function upsertSignal(
  businessId: number,
  key: string,
  value: string,
  verified: boolean,
  evidence: string,
  method: SignalMethod,
  db: DatabaseSync = getDb(),
): void {
  db.prepare(
    `INSERT INTO signal_values (business_id, signal_key, value, verified, evidence, method, checked_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(business_id, signal_key) DO UPDATE SET
       value = excluded.value, verified = excluded.verified,
       evidence = excluded.evidence, method = excluded.method, checked_at = excluded.checked_at`,
  ).run(businessId, key, value, verified ? 1 : 0, evidence, method);
}

export function listSignals(businessId: number, db: DatabaseSync = getDb()): SignalValue[] {
  return (
    db.prepare("SELECT * FROM signal_values WHERE business_id = ? ORDER BY signal_key").all(businessId) as Row[]
  ).map(mapSignal);
}

// ---- checks ----

export function upsertCheck(
  businessId: number,
  key: CheckKey,
  status: CheckStatus,
  evidence: string,
  db: DatabaseSync = getDb(),
): void {
  db.prepare(
    `INSERT INTO checks (business_id, check_key, status, evidence, checked_at)
     VALUES (?, ?, ?, ?, CASE WHEN ? IN ('passed','failed') THEN datetime('now') ELSE NULL END)
     ON CONFLICT(business_id, check_key) DO UPDATE SET
       status = excluded.status, evidence = excluded.evidence, checked_at = excluded.checked_at`,
  ).run(businessId, key, status, evidence, status);
}

export function listChecks(businessId: number, db: DatabaseSync = getDb()): Check[] {
  return (
    db.prepare("SELECT * FROM checks WHERE business_id = ?").all(businessId) as Row[]
  ).map((r) => ({
    key: String(r.check_key) as CheckKey,
    status: String(r.status) as CheckStatus,
    evidence: String(r.evidence),
    checkedAt: r.checked_at === null ? null : String(r.checked_at),
  }));
}

// ---- offers + rules ----

export function listOffers(operatorId: number, db: DatabaseSync = getDb()): Offer[] {
  return (
    db.prepare("SELECT * FROM offers WHERE operator_id = ? ORDER BY id").all(operatorId) as Row[]
  ).map(mapOffer);
}

export function getOffer(id: number, db: DatabaseSync = getDb()): Offer | null {
  const r = db.prepare("SELECT * FROM offers WHERE id = ?").get(id) as Row | undefined;
  return r ? mapOffer(r) : null;
}

export function listRules(offerId: number, db: DatabaseSync = getDb()): Rule[] {
  return (
    db.prepare("SELECT * FROM scoring_rules WHERE offer_id = ? ORDER BY points DESC, id").all(offerId) as Row[]
  ).map(mapRule);
}

export function insertOffer(
  o: Omit<Offer, "id" | "active">,
  db: DatabaseSync = getDb(),
): number {
  const res = db
    .prepare(
      `INSERT INTO offers (operator_id, name, price_cents, currency, cadence, deliverable_kind, deliverable_prompt, threshold)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(o.operatorId, o.name, o.priceCents, o.currency, o.cadence, o.deliverableKind, o.deliverablePrompt, o.threshold);
  return Number(res.lastInsertRowid);
}

export function setOfferActive(id: number, active: boolean, db: DatabaseSync = getDb()): void {
  db.prepare("UPDATE offers SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
}

export function deleteOffer(id: number, db: DatabaseSync = getDb()): void {
  db.prepare("DELETE FROM offers WHERE id = ?").run(id);
}

export function insertRule(r: Omit<Rule, "id">, db: DatabaseSync = getDb()): number {
  const res = db
    .prepare(
      `INSERT INTO scoring_rules (offer_id, signal_key, op, value, signal_key2, op2, value2, points)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(r.offerId, r.signalKey, r.op, r.value, r.signalKey2, r.op2, r.value2, r.points);
  return Number(res.lastInsertRowid);
}

export function deleteRule(id: number, db: DatabaseSync = getDb()): void {
  db.prepare("DELETE FROM scoring_rules WHERE id = ?").run(id);
}

// ---- reviews ----

export function listReviews(businessId: number, db: DatabaseSync = getDb()): Review[] {
  return (
    db.prepare("SELECT * FROM reviews WHERE business_id = ? ORDER BY review_date DESC, id DESC").all(businessId) as Row[]
  ).map((r) => ({
    id: Number(r.id),
    businessId: Number(r.business_id),
    author: String(r.author),
    rating: Number(r.rating),
    text: String(r.text),
    reviewDate: String(r.review_date),
    ownerResponse: String(r.owner_response),
    language: String(r.language),
  }));
}

export function insertReview(
  rv: Omit<Review, "id">,
  db: DatabaseSync = getDb(),
): number {
  const res = db
    .prepare(
      `INSERT INTO reviews (business_id, author, rating, text, review_date, owner_response, language)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(rv.businessId, rv.author, rv.rating, rv.text, rv.reviewDate, rv.ownerResponse, rv.language);
  return Number(res.lastInsertRowid);
}

// ---- audit runs (cost + why-summary per verification run) ----

export interface AuditRun {
  id: number;
  businessId: number;
  costMicroEur: number;
  costBreakdown: { item: string; microEur: number }[];
  summary: string;
  summarySource: "deterministic" | "claude";
  createdAt: string;
}

export function insertAuditRun(
  r: Omit<AuditRun, "id" | "createdAt">,
  db: DatabaseSync = getDb(),
): number {
  const res = db
    .prepare(
      `INSERT INTO audit_runs (business_id, cost_micro_eur, cost_breakdown, summary, summary_source)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(r.businessId, r.costMicroEur, JSON.stringify(r.costBreakdown), r.summary, r.summarySource);
  return Number(res.lastInsertRowid);
}

export function getLatestAuditRun(businessId: number, db: DatabaseSync = getDb()): AuditRun | null {
  const r = db
    .prepare("SELECT * FROM audit_runs WHERE business_id = ? ORDER BY id DESC LIMIT 1")
    .get(businessId) as Row | undefined;
  if (!r) return null;
  return {
    id: Number(r.id),
    businessId: Number(r.business_id),
    costMicroEur: Number(r.cost_micro_eur),
    costBreakdown: JSON.parse(String(r.cost_breakdown || "[]")) as AuditRun["costBreakdown"],
    summary: String(r.summary),
    summarySource: String(r.summary_source) as AuditRun["summarySource"],
    createdAt: String(r.created_at),
  };
}

// ---- demos (walk-in artifacts, per business + kind) ----

export function upsertDemo(businessId: number, kind: "reviews" | "website", payload: unknown, db: DatabaseSync = getDb()): void {
  db.prepare(
    `INSERT INTO demos (business_id, kind, payload) VALUES (?, ?, ?)
     ON CONFLICT(business_id, kind) DO UPDATE SET payload = excluded.payload, created_at = datetime('now')`,
  ).run(businessId, kind, JSON.stringify(payload));
}

export function getDemo(businessId: number, kind: "reviews" | "website", db: DatabaseSync = getDb()): { payload: unknown; createdAt: string } | null {
  const r = db.prepare("SELECT payload, created_at FROM demos WHERE business_id = ? AND kind = ?").get(businessId, kind) as Row | undefined;
  return r ? { payload: JSON.parse(String(r.payload)), createdAt: String(r.created_at) } : null;
}

// ---- matches + deliverables ----

export interface StoredMatch {
  id: number;
  businessId: number;
  offerId: number;
  offerName: string;
  score: number;
  qualified: boolean;
  isPrimary: boolean;
  blockedBy: string[];
  breakdown: { ruleId: number; hit: boolean; points: number; reason: string }[];
  pitch: string;
  hasDeliverable: boolean;
}

export function replaceMatches(
  businessId: number,
  matches: {
    offerId: number;
    score: number;
    qualified: boolean;
    isPrimary: boolean;
    blockedBy: string[];
    breakdown: unknown;
    pitch: string;
  }[],
  db: DatabaseSync = getDb(),
): void {
  db.prepare("DELETE FROM matches WHERE business_id = ?").run(businessId);
  const ins = db.prepare(
    `INSERT INTO matches (business_id, offer_id, score, qualified, is_primary, blocked_by, breakdown, pitch)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const m of matches) {
    ins.run(
      businessId,
      m.offerId,
      m.score,
      m.qualified ? 1 : 0,
      m.isPrimary ? 1 : 0,
      JSON.stringify(m.blockedBy),
      JSON.stringify(m.breakdown),
      m.pitch,
    );
  }
}

export function listMatches(businessId: number, db: DatabaseSync = getDb()): StoredMatch[] {
  return (
    db
      .prepare(
        `SELECT m.*, o.name AS offer_name,
                EXISTS(SELECT 1 FROM deliverables d WHERE d.match_id = m.id) AS has_deliverable
         FROM matches m JOIN offers o ON o.id = m.offer_id
         WHERE m.business_id = ? ORDER BY m.score DESC`,
      )
      .all(businessId) as Row[]
  ).map((r) => ({
    id: Number(r.id),
    businessId: Number(r.business_id),
    offerId: Number(r.offer_id),
    offerName: String(r.offer_name),
    score: Number(r.score),
    qualified: Number(r.qualified) === 1,
    isPrimary: Number(r.is_primary) === 1,
    blockedBy: JSON.parse(String(r.blocked_by || "[]")) as string[],
    breakdown: JSON.parse(String(r.breakdown || "[]")) as StoredMatch["breakdown"],
    pitch: String(r.pitch),
    hasDeliverable: Number(r.has_deliverable) === 1,
  }));
}

export function getMatch(id: number, db: DatabaseSync = getDb()): StoredMatch | null {
  const r = db
    .prepare(
      `SELECT m.*, o.name AS offer_name,
              EXISTS(SELECT 1 FROM deliverables d WHERE d.match_id = m.id) AS has_deliverable
       FROM matches m JOIN offers o ON o.id = m.offer_id WHERE m.id = ?`,
    )
    .get(id) as Row | undefined;
  if (!r) return null;
  return {
    id: Number(r.id),
    businessId: Number(r.business_id),
    offerId: Number(r.offer_id),
    offerName: String(r.offer_name),
    score: Number(r.score),
    qualified: Number(r.qualified) === 1,
    isPrimary: Number(r.is_primary) === 1,
    blockedBy: JSON.parse(String(r.blocked_by || "[]")) as string[],
    breakdown: JSON.parse(String(r.breakdown || "[]")) as StoredMatch["breakdown"],
    pitch: String(r.pitch),
    hasDeliverable: Number(r.has_deliverable) === 1,
  };
}

export function upsertDeliverable(matchId: number, kind: string, content: string, db: DatabaseSync = getDb()): void {
  db.prepare(
    `INSERT INTO deliverables (match_id, kind, content) VALUES (?, ?, ?)
     ON CONFLICT(match_id) DO UPDATE SET kind = excluded.kind, content = excluded.content, created_at = datetime('now')`,
  ).run(matchId, kind, content);
}

export function getDeliverable(matchId: number, db: DatabaseSync = getDb()): { kind: string; content: string; createdAt: string } | null {
  const r = db.prepare("SELECT * FROM deliverables WHERE match_id = ?").get(matchId) as Row | undefined;
  return r ? { kind: String(r.kind), content: String(r.content), createdAt: String(r.created_at) } : null;
}

// ---- leads dashboard query ----

export interface LeadRow {
  business: Business;
  primary: StoredMatch | null;
  secondary: StoredMatch | null;
}

export function listLeads(operatorId: number, db: DatabaseSync = getDb()): LeadRow[] {
  const businesses = listBusinesses(operatorId, db);
  return businesses
    .map((b) => {
      const matches = listMatches(b.id, db);
      const primary = matches.find((m) => m.isPrimary) ?? null;
      const secondary = matches.find((m) => !m.isPrimary && m.qualified) ?? null;
      return { business: b, primary, secondary };
    })
    .sort((a, b) => (b.primary?.score ?? -1) - (a.primary?.score ?? -1));
}
