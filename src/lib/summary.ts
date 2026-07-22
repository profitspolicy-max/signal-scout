import { claudeComplete } from "./anthropic";
import type { Business } from "./types";
import type { ScorecardEntry } from "./report";

// AI why-summary for the Audit Report. Strictly grounded: the prompt gets
// ONLY verified findings; inventing anything beyond them is forbidden.
// Public-facing output rules apply (a lead may read this on a printout).

const SYSTEM = `You write short sales preparation summaries for a consultant visiting local businesses in Berlin.
Rules, all mandatory:
- 5 to 8 sentences, plain confident English, pitch ready.
- Cite ONLY the findings provided. Never invent numbers, facts, or problems.
- Recommend the top scored service first, mention the runner up once.
- Never use em dashes or en dashes. Use commas or separate sentences.
- No internal tool names, no file paths, no company names other than the business itself.
- Tone appropriate for German business culture: direct, factual, respectful, no hype.`;

export async function generateWhySummary(
  business: Business,
  scorecard: ScorecardEntry[],
): Promise<string> {
  const findings = scorecard
    .filter((e) => e.hitReasons.length > 0)
    .map((e) => ({
      service: e.offerName,
      score: `${e.score10}/10`,
      verifiedFindings: e.hitReasons,
    }));
  const user = `Business: ${business.name}${business.category ? ` (${business.category})` : ""}${business.district ? `, ${business.district}` : ""}.
Scored services with their verified findings, best first:
${JSON.stringify(findings, null, 2)}

Write the summary now.`;
  return claudeComplete(SYSTEM, user);
}
