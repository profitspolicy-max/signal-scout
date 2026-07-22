import type { DatabaseSync } from "node:sqlite";
import { getDb } from "./db";
import * as repo from "./repo";
import { claudeComplete } from "./anthropic";

// Walk-in demo generation. Hard rules (locked 2026-07-07):
// - Grounded: only verified/stored data goes in; the LLM writes COPY, never facts.
// - Public-facing: no em/en dashes, no internal tool or client names, German for
//   German businesses (their reviews' language decides).
// - GDPR: reviewer names are not stored and must never be invented.

export interface ReviewsDemoPayload {
  businessName: string;
  category: string;
  unansweredCount: number;
  totalRecent: number;
  windowDays: number;
  language: string;
  items: { rating: number; date: string; text: string; reply: string }[];
}

export interface WebsiteDemoPayload {
  businessName: string;
  category: string;
  language: string;
  hero: { headline: string; subheadline: string; cta: string };
  about: string;
  services: { title: string; description: string }[];
  testimonials: { rating: number; date: string; text: string }[];
  /** Real photo URLs supplied by the operator (their Instagram etc.). Empty = styled placeholder tiles. */
  gallery: string[];
  /** Category-fitting labels for placeholder gallery tiles (LLM copy, clearly placeholders). */
  galleryIdeas: { title: string; tag: string }[];
  /** Real team members supplied by the operator. NEVER invented. Empty = section hidden. */
  team: { name: string; role: string }[];
  contact: { address: string; phone: string; email: string };
}

export interface WebsiteDemoExtras {
  gallery?: string[];
  team?: { name: string; role: string }[];
}

/** Backstop for the public-output rule: no em/en dashes survive, ever. */
export function stripForbiddenDashes(s: string): string {
  return s.replace(new RegExp(String.fromCharCode(0x2013, 0x7c) + String.fromCharCode(0x2014), "g"), ", ").replace(/\s+,/g, ",");
}

function deepStripDashes<T>(obj: T): T {
  if (typeof obj === "string") return stripForbiddenDashes(obj) as T;
  if (Array.isArray(obj)) return obj.map(deepStripDashes) as T;
  if (obj && typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) out[k] = deepStripDashes(v);
    return out as T;
  }
  return obj;
}

/** Parse Claude JSON output tolerantly (code fences, leading prose). */
export function parseLlmJson<T>(raw: string): T {
  const cleaned = raw.replace(/```(?:json)?/g, "").trim();
  const start = cleaned.search(/[[{]/);
  const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
  if (start === -1 || end <= start) throw new Error("Model did not return JSON");
  return JSON.parse(cleaned.slice(start, end + 1)) as T;
}

const REPLY_DEMO_SYSTEM = `You draft owner replies to Google reviews for a local business. Output ONLY a JSON array, one string per review, same order as given.
Rules for every reply:
- Under 70 words, warm, human, specific to what the review says.
- Reviewer names are withheld for privacy. NEVER invent a name or use a placeholder. Address the reviewer directly.
- Same language as the review (German review gets a German reply).
- Negative reviews: calm, take it seriously, no excuses, offer to resolve in person or by phone.
- Never mention prices, medical or health details.
- Never use em dashes or en dashes. Use commas or full stops.`;

export async function generateReviewsDemo(businessId: number, db: DatabaseSync = getDb()): Promise<ReviewsDemoPayload> {
  const business = repo.getBusiness(businessId, db);
  if (!business) throw new Error("business not found");
  const reviews = repo.listReviews(businessId, db);
  const unanswered = reviews.filter((r) => !r.ownerResponse.trim()).slice(0, 8);
  if (unanswered.length === 0) throw new Error("No unanswered reviews on record. Run the audit first (Apify) or add reviews manually.");

  const language = unanswered.find((r) => r.language)?.language || "de";
  const user = `Business: ${business.name} (${business.category || "local business"})
Reviews (reply to each, JSON array of ${unanswered.length} strings):
${JSON.stringify(unanswered.map((r) => ({ rating: r.rating, date: r.reviewDate.slice(0, 10), text: r.text || "(rating only, no text)" })), null, 1)}`;

  const raw = await claudeComplete(REPLY_DEMO_SYSTEM, user);
  const replies = parseLlmJson<string[]>(raw);
  if (!Array.isArray(replies) || replies.length !== unanswered.length) {
    throw new Error(`Model returned ${Array.isArray(replies) ? replies.length : "no"} replies for ${unanswered.length} reviews. Regenerate.`);
  }

  const recent = reviews.filter((r) => {
    const d = new Date(r.reviewDate);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 60);
    return !Number.isNaN(d.getTime()) && d >= cutoff;
  });

  const payload: ReviewsDemoPayload = deepStripDashes({
    businessName: business.name,
    category: business.category,
    unansweredCount: recent.filter((r) => !r.ownerResponse.trim()).length,
    totalRecent: recent.length,
    windowDays: 60,
    language,
    items: unanswered.map((r, i) => ({
      rating: r.rating,
      date: r.reviewDate.slice(0, 10),
      text: r.text,
      reply: String(replies[i] ?? ""),
    })),
  });
  repo.upsertDemo(businessId, "reviews", payload, db);
  return payload;
}

const WEBSITE_DEMO_SYSTEM = `You write the copy for a premium one-page website preview for a local Berlin business. Output ONLY JSON:
{"hero":{"headline":"...","subheadline":"...","cta":"..."},"about":"...","services":[{"title":"...","description":"..."}],"galleryIdeas":[{"title":"...","tag":"..."}]}
Rules:
- Language: German unless told otherwise. Warm, confident, editorial. Short poetic headline (3 to 6 words), no hype words, no exclamation marks.
- 3 or 4 services fitting the business category. Descriptions 1 to 2 sentences, concrete craft language (what it is, how it is done), no marketing fluff.
- about: 2 to 3 sentences. Ground it in the facts given (category, district, what reviewers praise). NEVER invent facts like founding year, team size, awards, or prices.
- galleryIdeas: exactly 8 realistic portfolio piece labels for this category (title max 4 words, tag = discipline). These label placeholder tiles.
- cta: short action text for a booking button, e.g. "Termin anfragen".
- Never use em dashes or en dashes anywhere.`;

export async function generateWebsiteDemo(
  businessId: number,
  extras: WebsiteDemoExtras = {},
  db: DatabaseSync = getDb(),
): Promise<WebsiteDemoPayload> {
  const business = repo.getBusiness(businessId, db);
  if (!business) throw new Error("business not found");
  // Regenerating without new inputs keeps previously supplied photos/team.
  const previous = repo.getDemo(businessId, "website", db)?.payload as Partial<WebsiteDemoPayload> | undefined;
  const gallery = (extras.gallery?.length ? extras.gallery : previous?.gallery ?? [])
    .filter((u) => /^https?:\/\//i.test(u))
    .slice(0, 8);
  const team = (extras.team?.length ? extras.team : previous?.team ?? [])
    .filter((t) => t.name.trim().length > 0)
    .slice(0, 6);
  const reviews = repo.listReviews(businessId, db);
  const testimonials = reviews
    .filter((r) => r.rating >= 4 && r.text.trim().length > 20 && r.text.trim().length < 600)
    .slice(0, 3)
    .map((r) => ({ rating: r.rating, date: r.reviewDate.slice(0, 10), text: r.text.trim() }));

  const praise = testimonials.map((t) => t.text.slice(0, 140)).join(" | ") || "(no review texts on record)";
  const user = `Business: ${business.name}
Category: ${business.category || "local business"}
District: ${business.district || "Berlin"}
What reviewers praise (real quotes): ${praise}
Write the JSON now.`;

  const raw = await claudeComplete(WEBSITE_DEMO_SYSTEM, user);
  const copy = parseLlmJson<Pick<WebsiteDemoPayload, "hero" | "about" | "services" | "galleryIdeas">>(raw);
  if (!copy?.hero?.headline || !Array.isArray(copy.services) || copy.services.length < 2) {
    throw new Error("Model returned incomplete website copy. Regenerate.");
  }

  const payload: WebsiteDemoPayload = deepStripDashes({
    businessName: business.name,
    category: business.category,
    language: "de",
    hero: copy.hero,
    about: copy.about ?? "",
    services: copy.services.slice(0, 4),
    testimonials,
    gallery,
    galleryIdeas: (copy.galleryIdeas ?? []).slice(0, 8),
    team,
    contact: { address: business.address, phone: business.phone, email: business.email },
  });
  repo.upsertDemo(businessId, "website", payload, db);
  return payload;
}
