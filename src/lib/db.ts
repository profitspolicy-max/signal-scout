import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";

// node:sqlite (built-in, Node >= 22.5) over better-sqlite3/Drizzle:
// zero native build steps on Windows, good enough for single-operator v1.
// Schema is deliberately multi-operator (operator_id everywhere) so the
// Postgres migration later is a transport problem, not a redesign.

const SCHEMA = `
CREATE TABLE IF NOT EXISTS operators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operator_id INTEGER NOT NULL REFERENCES operators(id),
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'EUR',
  cadence TEXT NOT NULL DEFAULT 'monthly' CHECK (cadence IN ('one_time','monthly')),
  deliverable_kind TEXT NOT NULL DEFAULT 'none'
    CHECK (deliverable_kind IN ('review_replies','website_outline','ad_brief','custom','none')),
  deliverable_prompt TEXT,
  threshold INTEGER NOT NULL DEFAULT 60,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS scoring_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  offer_id INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  signal_key TEXT NOT NULL,
  op TEXT NOT NULL CHECK (op IN ('gte','lte','eq','is_true','is_false','exists','in')),
  value TEXT,
  signal_key2 TEXT,
  op2 TEXT CHECK (op2 IN ('gte','lte','eq','is_true','is_false','exists','in')),
  value2 TEXT,
  points INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS businesses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operator_id INTEGER NOT NULL REFERENCES operators(id),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  website_url TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','csv','api')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','verified','disqualified')),
  disqualify_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(operator_id, name, address)
);

CREATE TABLE IF NOT EXISTS signal_values (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  signal_key TEXT NOT NULL,
  value TEXT NOT NULL DEFAULT '',
  verified INTEGER NOT NULL DEFAULT 0,
  evidence TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'manual'
    CHECK (method IN ('live_fetch','pagespeed','apify','manual','csv_unverified')),
  checked_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(business_id, signal_key)
);

CREATE TABLE IF NOT EXISTS checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  check_key TEXT NOT NULL CHECK (check_key IN ('business_alive','name_cross_search')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','passed','failed','not_required')),
  evidence TEXT NOT NULL DEFAULT '',
  checked_at TEXT,
  UNIQUE(business_id, check_key)
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  author TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL DEFAULT '',
  review_date TEXT NOT NULL DEFAULT '',
  owner_response TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  offer_id INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  qualified INTEGER NOT NULL DEFAULT 0,
  is_primary INTEGER NOT NULL DEFAULT 0,
  blocked_by TEXT NOT NULL DEFAULT '',
  breakdown TEXT NOT NULL DEFAULT '[]',
  pitch TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(business_id, offer_id)
);

CREATE TABLE IF NOT EXISTS audit_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  cost_micro_eur INTEGER NOT NULL DEFAULT 0,
  cost_breakdown TEXT NOT NULL DEFAULT '[]',
  summary TEXT NOT NULL DEFAULT '',
  summary_source TEXT NOT NULL DEFAULT 'deterministic'
    CHECK (summary_source IN ('deterministic','claude')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS demos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('reviews','website')),
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(business_id, kind)
);

CREATE TABLE IF NOT EXISTS deliverables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL UNIQUE REFERENCES matches(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_signal_values_business ON signal_values(business_id);
CREATE INDEX IF NOT EXISTS idx_audit_runs_business ON audit_runs(business_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_matches_business ON matches(business_id);
CREATE INDEX IF NOT EXISTS idx_businesses_operator ON businesses(operator_id, status);
`;

function seed(db: DatabaseSync): void {
  const count = db.prepare("SELECT COUNT(*) AS c FROM operators").get() as { c: number };
  if (count.c > 0) return;
  const op = db.prepare("INSERT INTO operators (name) VALUES (?)").run("AutomateProfit");
  const operatorId = Number(op.lastInsertRowid);

  const insertOffer = db.prepare(
    `INSERT INTO offers (operator_id, name, price_cents, currency, cadence, deliverable_kind, threshold)
     VALUES (?, ?, ?, 'EUR', ?, ?, 60)`,
  );
  const insertRule = db.prepare(
    `INSERT INTO scoring_rules (offer_id, signal_key, op, value, signal_key2, op2, value2, points)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  // Seed template 1: Review Reply Service (spec: BUILD-PROMPT.md)
  const reviewOffer = Number(
    insertOffer.run(operatorId, "Review Reply Service", 40000, "monthly", "review_replies").lastInsertRowid,
  );
  insertRule.run(reviewOffer, "unanswered_review_count", "gte", "3", null, null, null, 40);
  insertRule.run(reviewOffer, "rating", "gte", "4.0", null, null, null, 20);
  insertRule.run(reviewOffer, "review_count", "gte", "20", null, null, null, 20);
  insertRule.run(reviewOffer, "reviews_recent_negative_flag", "is_true", null, null, null, null, 20);

  // Seed template 2: Local Ad Management
  const adOffer = Number(
    insertOffer.run(operatorId, "Local Ad Management", 30000, "monthly", "ad_brief").lastInsertRowid,
  );
  insertRule.run(adOffer, "has_active_ads", "is_false", null, null, null, null, 40);
  insertRule.run(adOffer, "rating", "gte", "4.2", "review_count", "gte", "30", 30);
  insertRule.run(
    adOffer,
    "category",
    "in",
    "restaurant,cafe,bar,bakery,salon,barber,dentist,zahnarzt,physio,gym,friseur",
    null,
    null,
    null,
    30,
  );

  // Seed template 3: Outdated/No Website Fix
  const siteOffer = Number(
    insertOffer.run(operatorId, "Outdated/No Website Fix", 99000, "one_time", "website_outline").lastInsertRowid,
  );
  // Spec says "+40, treat as near-auto-qualify" -- 40 alone can never reach
  // the 60 threshold, so the seed encodes the intent: dead domain qualifies
  // by itself (still gated by business-alive + cross-search checks).
  insertRule.run(siteOffer, "website_dead", "is_true", null, null, null, null, 60);
  insertRule.run(siteOffer, "pagespeed_mobile_score", "lte", "49", null, null, null, 40);
  insertRule.run(siteOffer, "has_ssl", "is_false", null, null, null, null, 20);
  insertRule.run(siteOffer, "has_viewport", "is_false", null, null, null, null, 20);
}

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dir = path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, process.env.SCOUT_DB_FILE ?? "scout.db");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA);
  // GDPR (locked 2026-07-07): reviewer names are never persisted. Scrub on
  // open so rows written before the rule also comply.
  db.exec("UPDATE reviews SET author = '' WHERE author <> '';");
  seed(db);
  dbInstance = db;
  return db;
}

/** Test hook: in-memory DB, fresh schema + seed. */
export function createTestDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA);
  seed(db);
  return db;
}
