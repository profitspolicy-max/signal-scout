import { claudeComplete } from "./anthropic";
import type { Business, Offer, Review, SignalValue } from "./types";

// First-draft deliverable generation per offer kind. Spec constraints kept:
// <80 words, never mention service/medical details, calm non-defensive tone
// for negative reviews, match the review's language. Ready-to-paste text.
// GDPR (locked 2026-07-07): reviewer names are NOT stored, so replies must
// never use or invent a name; the operator pastes the reply under the real
// review where Google shows the name anyway.

const REVIEW_REPLY_SYSTEM = `You draft owner replies to Google reviews for a local business.
Hard rules for EVERY reply:
- Under 80 words.
- Open with warm thanks. Reviewer names are withheld for privacy: NEVER invent or guess a name, and never write a placeholder like [name]. Address the reviewer directly without a name.
- NEVER mention specific services, treatments, prices, or any medical/health details.
- For negative reviews: calm, non-defensive, offer to resolve offline. Never argue, never make excuses.
- Write the reply in the SAME LANGUAGE as the review.
- Never use em-dashes or en-dashes; use commas or periods instead.
- Output ready-to-paste text only. No commentary, no options, no markdown headers.`;

export async function generateReviewReplies(
  business: Business,
  reviews: Review[],
): Promise<string> {
  const unanswered = reviews.filter((r) => !r.ownerResponse.trim());
  if (unanswered.length === 0) {
    throw new Error("No unanswered reviews on record for this business -- add reviews first (Apify fetch or manual entry).");
  }
  const list = unanswered
    .map(
      (r, i) =>
        `Review ${i + 1}:\nRating: ${r.rating}/5\nDate: ${r.reviewDate}\nText: ${r.text || "(rating only, no text)"}`,
    )
    .join("\n\n");
  const user = `Business: ${business.name} (${business.category || "local business"})\n\nDraft one reply per review below. Format:\n\n--- Reply to Review [number] ---\n[reply text]\n\n${list}`;
  return claudeComplete(REVIEW_REPLY_SYSTEM, user);
}

export async function generateWebsiteOutline(
  business: Business,
  signals: SignalValue[],
): Promise<string> {
  const facts = signals
    .filter((s) => s.verified)
    .map((s) => `- ${s.key}: ${s.value} (${s.evidence})`)
    .join("\n");
  const system =
    "You are a senior web designer producing a rebuild outline for a small local business website. Output plain markdown: page list, per-page sections, copy angle, and 3 concrete improvements tied to the verified problems. Keep it under 400 words, actionable, no fluff.";
  const user = `Business: ${business.name}\nCategory: ${business.category}\nAddress: ${business.address}\nCurrent site: ${business.websiteUrl || "none"}\n\nVerified findings:\n${facts || "- (no verified signals)"}\n\nProduce the rebuild outline.`;
  return claudeComplete(system, user);
}

export async function generateAdBrief(
  business: Business,
  signals: SignalValue[],
): Promise<string> {
  const facts = signals
    .filter((s) => s.verified)
    .map((s) => `- ${s.key}: ${s.value}`)
    .join("\n");
  const system =
    "You are a local-business ad strategist. Produce a first-draft local ad campaign brief: 3 ad angles with headline + primary text (German if the business is German), target audience, suggested budget split Meta vs Google. Under 400 words, ready to show the owner. No markdown tables.";
  const user = `Business: ${business.name}\nCategory: ${business.category}\nDistrict: ${business.district}\nVerified data:\n${facts || "- none"}`;
  return claudeComplete(system, user);
}

export async function generateCustom(
  business: Business,
  signals: SignalValue[],
  offer: Offer,
): Promise<string> {
  if (!offer.deliverablePrompt?.trim()) {
    throw new Error(`Offer "${offer.name}" has deliverable kind "custom" but no deliverable prompt configured.`);
  }
  const context = JSON.stringify(
    {
      business: {
        name: business.name,
        category: business.category,
        district: business.district,
        address: business.address,
        website: business.websiteUrl,
      },
      verifiedSignals: signals
        .filter((s) => s.verified)
        .map((s) => ({ key: s.key, value: s.value, evidence: s.evidence })),
    },
    null,
    2,
  );
  const system =
    "You generate a first-draft client deliverable for a lead-generation operator. Use ONLY the verified data provided. Output ready-to-use text, no commentary.";
  return claudeComplete(system, `${offer.deliverablePrompt}\n\nContext data:\n${context}`);
}
