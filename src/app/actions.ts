"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import * as repo from "@/lib/repo";
import { csvToBusinesses } from "@/lib/csv";
import { runVerification, rescore, deriveReviewSignals } from "@/lib/verify";
import { formatEur } from "@/lib/costs";
import { normalizeSignalValue } from "@/lib/normalize";
import { generateReviewsDemo, generateWebsiteDemo } from "@/lib/demos";
import {
  generateAdBrief,
  generateCustom,
  generateReviewReplies,
  generateWebsiteOutline,
} from "@/lib/deliverables";

// All mutations go through these actions. Zod at every boundary; errors are
// surfaced via ?error= / ?ok= query params (no client state library needed).

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message.slice(0, 300))}`);
}

function ok(path: string, message: string): never {
  redirect(`${path}?ok=${encodeURIComponent(message.slice(0, 300))}`);
}

const businessSchema = z.object({
  name: z.string().trim().min(1, "name required").max(200),
  category: z.string().trim().max(100).default(""),
  district: z.string().trim().max(100).default(""),
  address: z.string().trim().max(300).default(""),
  phone: z.string().trim().max(50).default(""),
  email: z.string().trim().max(200).refine((v) => v === "" || z.string().email().safeParse(v).success, "invalid email").default(""),
  websiteUrl: z.string().trim().max(300).default(""),
});

export async function addBusiness(formData: FormData): Promise<void> {
  const parsed = businessSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) fail("/businesses", parsed.error.issues.map((i) => i.message).join("; "));
  const operatorId = repo.getDefaultOperatorId();
  repo.insertBusiness({ operatorId, source: "manual", ...parsed.data });
  revalidatePath("/businesses");
  ok("/businesses", `Added ${parsed.data.name}`);
}

export async function importCsvAction(formData: FormData): Promise<void> {
  const text = String(formData.get("csv") ?? "");
  if (text.trim().length === 0) fail("/businesses", "Paste CSV content first");
  if (text.length > 2_000_000) fail("/businesses", "CSV too large (2MB max)");
  const { businesses, errors } = csvToBusinesses(text);
  if (businesses.length === 0) fail("/businesses", errors[0] ?? "No valid rows found");
  const operatorId = repo.getDefaultOperatorId();
  let imported = 0;
  for (const b of businesses) {
    const id = repo.insertBusiness({
      operatorId,
      name: b.name,
      category: b.category,
      district: b.district,
      address: b.address,
      phone: b.phone,
      email: b.email,
      websiteUrl: b.websiteUrl,
      source: "csv",
    });
    // Pre-scraped hints land UNVERIFIED -- they cannot score until verified.
    for (const [key, value] of Object.entries(b.signalHints)) {
      repo.upsertSignal(id, key, value, false, "imported from CSV, not yet verified live", "csv_unverified");
    }
    imported++;
  }
  revalidatePath("/businesses");
  ok("/businesses", `Imported ${imported} businesses${errors.length ? ` (${errors.length} rows skipped)` : ""}`);
}

const idSchema = z.coerce.number().int().positive();

export async function verifyBusinessAction(formData: FormData): Promise<void> {
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) fail("/businesses", "bad business id");
  let cost = "";
  try {
    const result = await runVerification(id.data);
    cost = formatEur(result.costMicroEur);
  } catch (e) {
    fail(`/businesses/${id.data}`, e instanceof Error ? e.message : "verification failed");
  }
  revalidatePath("/");
  revalidatePath("/businesses");
  redirect(`/businesses/${id.data}?ok=${encodeURIComponent(`Audit complete. Variable cost this run: ${cost}`)}`);
}

/** One-shot: create (or update) a business and immediately run the full audit. */
export async function auditBusinessAction(formData: FormData): Promise<void> {
  const parsed = businessSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) fail("/", parsed.error.issues.map((i) => i.message).join("; "));
  const operatorId = repo.getDefaultOperatorId();
  const id = repo.insertBusiness({ operatorId, source: "manual", ...parsed.data });
  let cost = "";
  try {
    const result = await runVerification(id);
    cost = formatEur(result.costMicroEur);
  } catch (e) {
    fail(`/businesses/${id}`, e instanceof Error ? e.message : "audit failed");
  }
  revalidatePath("/");
  revalidatePath("/businesses");
  redirect(`/businesses/${id}?ok=${encodeURIComponent(`Audit complete. Variable cost this run: ${cost}`)}`);
}

const checkSchema = z.object({
  id: idSchema,
  checkKey: z.enum(["business_alive", "name_cross_search"]),
  status: z.enum(["passed", "failed"]),
  evidence: z.string().trim().min(3, "evidence required -- write down WHAT you checked").max(1000),
});

export async function confirmCheckAction(formData: FormData): Promise<void> {
  const parsed = checkSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const id = formData.get("id");
    fail(`/businesses/${id}`, parsed.error.issues.map((i) => i.message).join("; "));
  }
  const { id, checkKey, status, evidence } = parsed.data;
  repo.upsertCheck(id, checkKey, status, evidence);
  rescore(id);
  revalidatePath("/");
  redirect(`/businesses/${id}?ok=${encodeURIComponent(`${checkKey} marked ${status}`)}`);
}

const signalSchema = z.object({
  id: idSchema,
  signalKey: z.string().trim().min(1).max(60).regex(/^[a-z0-9_]+$/, "signal key: lowercase letters, digits, underscores"),
  value: z.string().trim().min(1).max(200),
  evidence: z.string().trim().min(3, "evidence required").max(1000),
});

export async function confirmSignalAction(formData: FormData): Promise<void> {
  const parsed = signalSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) fail(`/businesses/${formData.get("id")}`, parsed.error.issues.map((i) => i.message).join("; "));
  const { id, signalKey, value, evidence } = parsed.data;
  repo.upsertSignal(id, signalKey, normalizeSignalValue(value), true, evidence, "manual");
  rescore(id);
  revalidatePath("/");
  redirect(`/businesses/${id}?ok=${encodeURIComponent(`${signalKey} verified manually`)}`);
}

// GDPR (locked 2026-07-07): no author field. Reviewer names are never
// collected or persisted; replies are drafted transiently at generation time.
const reviewSchema = z.object({
  id: idSchema,
  rating: z.coerce.number().int().min(1).max(5),
  text: z.string().trim().max(3000).default(""),
  reviewDate: z.string().trim().max(30).default(""),
  ownerResponse: z.string().trim().max(3000).default(""),
});

export async function addReviewAction(formData: FormData): Promise<void> {
  const parsed = reviewSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) fail(`/businesses/${formData.get("id")}`, parsed.error.issues.map((i) => i.message).join("; "));
  const { id, ...rv } = parsed.data;
  repo.insertReview({ businessId: id, author: "", language: "", ...rv });
  deriveReviewSignals(id);
  rescore(id);
  redirect(`/businesses/${id}?ok=${encodeURIComponent("Review added")}`);
}

export async function generateDeliverableAction(formData: FormData): Promise<void> {
  const matchId = idSchema.safeParse(formData.get("matchId"));
  if (!matchId.success) fail("/", "bad match id");
  const match = repo.getMatch(matchId.data);
  if (!match) fail("/", "match not found");
  const back = `/businesses/${match.businessId}`;
  if (!match.qualified) fail(back, "Lead is not fully qualified yet -- confirm the pending checks before generating the deliverable.");
  const business = repo.getBusiness(match.businessId);
  const offer = repo.getOffer(match.offerId);
  if (!business || !offer) fail(back, "business or offer missing");
  if (offer.deliverableKind === "none") fail(back, `Offer "${offer.name}" has no deliverable kind configured.`);
  const signals = repo.listSignals(business.id);
  try {
    let content: string;
    switch (offer.deliverableKind) {
      case "review_replies":
        content = await generateReviewReplies(business, repo.listReviews(business.id));
        break;
      case "website_outline":
        content = await generateWebsiteOutline(business, signals);
        break;
      case "ad_brief":
        content = await generateAdBrief(business, signals);
        break;
      default:
        content = await generateCustom(business, signals, offer);
    }
    repo.upsertDeliverable(match.id, offer.deliverableKind, content);
  } catch (e) {
    // redirect() throws internally -- never swallow it into an error banner
    if (e instanceof Error && "digest" in e && String((e as { digest?: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    fail(back, e instanceof Error ? e.message : "generation failed");
  }
  redirect(`${back}?ok=${encodeURIComponent("First-draft deliverable generated")}`);
}

// ---- walk-in demos ----

const demoSchema = z.object({
  id: idSchema,
  kind: z.enum(["reviews", "website"]),
  galleryUrls: z.string().max(3000).default(""),
  team: z.string().max(1000).default(""),
});

export async function generateDemoAction(formData: FormData): Promise<void> {
  const parsed = demoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) fail("/", "bad demo request");
  const { id, kind } = parsed.data;
  const back = `/businesses/${id}`;
  // Optional real assets for the website demo: photo URLs (one per line) and
  // team lines "Name - Rolle". Only real data; nothing is invented.
  const gallery = parsed.data.galleryUrls
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^https?:\/\//i.test(l))
    .slice(0, 8);
  const team = parsed.data.team
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [name = "", role = ""] = l.split(/\s*[-,|]\s*/, 2);
      return { name: name.trim(), role: role.trim() };
    })
    .filter((t) => t.name)
    .slice(0, 6);
  try {
    if (kind === "reviews") await generateReviewsDemo(id);
    else await generateWebsiteDemo(id, { gallery, team });
  } catch (e) {
    if (e instanceof Error && "digest" in e && String((e as { digest?: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    fail(back, e instanceof Error ? e.message : "demo generation failed");
  }
  redirect(`/demo/${id}/${kind === "reviews" ? "reviews" : "site"}`);
}

// ---- offers ----

const offerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  priceEur: z.coerce.number().min(0).max(1_000_000),
  cadence: z.enum(["one_time", "monthly"]),
  deliverableKind: z.enum(["review_replies", "website_outline", "ad_brief", "custom", "none"]),
  deliverablePrompt: z.string().trim().max(5000).default(""),
  threshold: z.coerce.number().int().min(1).max(1000).default(60),
});

export async function addOfferAction(formData: FormData): Promise<void> {
  const parsed = offerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) fail("/offers", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const d = parsed.data;
  repo.insertOffer({
    operatorId: repo.getDefaultOperatorId(),
    name: d.name,
    priceCents: Math.round(d.priceEur * 100),
    currency: "EUR",
    cadence: d.cadence,
    deliverableKind: d.deliverableKind,
    deliverablePrompt: d.deliverablePrompt || null,
    threshold: d.threshold,
  });
  ok("/offers", `Offer "${d.name}" created -- now add its scoring rules`);
}

const ruleSchema = z.object({
  offerId: idSchema,
  signalKey: z.string().trim().min(1).max(60).regex(/^[a-z0-9_]+$/),
  op: z.enum(["gte", "lte", "eq", "is_true", "is_false", "exists", "in"]),
  value: z.string().trim().max(300).default(""),
  signalKey2: z.string().trim().max(60).regex(/^[a-z0-9_]*$/).default(""),
  op2: z.enum(["gte", "lte", "eq", "is_true", "is_false", "exists", "in", ""]).default(""),
  value2: z.string().trim().max(300).default(""),
  points: z.coerce.number().int().min(1).max(100),
});

export async function addRuleAction(formData: FormData): Promise<void> {
  const parsed = ruleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) fail("/offers", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const d = parsed.data;
  if (["gte", "lte", "eq", "in"].includes(d.op) && !d.value) fail("/offers", `operator ${d.op} needs a value`);
  repo.insertRule({
    offerId: d.offerId,
    signalKey: d.signalKey,
    op: d.op,
    value: d.value || null,
    signalKey2: d.signalKey2 || null,
    op2: d.op2 ? (d.op2 as Exclude<typeof d.op2, "">) : null,
    value2: d.value2 || null,
    points: d.points,
  });
  ok("/offers", "Rule added");
}

export async function deleteRuleAction(formData: FormData): Promise<void> {
  const id = idSchema.safeParse(formData.get("ruleId"));
  if (id.success) repo.deleteRule(id.data);
  ok("/offers", "Rule deleted");
}

export async function toggleOfferAction(formData: FormData): Promise<void> {
  const id = idSchema.safeParse(formData.get("offerId"));
  const active = formData.get("active") === "true";
  if (id.success) repo.setOfferActive(id.data, active);
  ok("/offers", active ? "Offer activated" : "Offer deactivated");
}

export async function deleteOfferAction(formData: FormData): Promise<void> {
  const id = idSchema.safeParse(formData.get("offerId"));
  if (id.success) repo.deleteOffer(id.data);
  ok("/offers", "Offer deleted");
}

// ---- auth (only active when SCOUT_ACCESS_TOKEN is set) ----

export async function loginAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const expected = process.env.SCOUT_ACCESS_TOKEN;
  if (!expected) redirect("/");
  if (token !== expected) fail("/login", "Wrong access token");
  const { cookies } = await import("next/headers");
  (await cookies()).set("scout_token", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });
  redirect("/");
}
