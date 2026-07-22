// Variable-cost model per audit run. Acceptance criterion A4: a 25-lead run
// must stay under EUR 2.50 TOTAL and the cost must be printed in the output.
// Amounts in micro-EUR (1 EUR = 1_000_000) to keep integer math in SQLite.

export interface CostLine {
  item: string;
  microEur: number;
}

// Conservative estimates; free tiers priced at 0.
export const COST_MICRO_EUR = {
  website_fetch: 0, // plain HTTPS fetch
  pagespeed: 0, // Google PSI API free tier
  apify_reviews: 30_000, // ~EUR 0.03 per business (actor compute, upper estimate)
  claude_summary: 20_000, // ~EUR 0.02 per why-summary (Sonnet, short prompt)
} as const;

export function totalMicroEur(lines: CostLine[]): number {
  return lines.reduce((sum, l) => sum + l.microEur, 0);
}

export function formatEur(microEur: number): string {
  return `EUR ${(microEur / 1_000_000).toFixed(4).replace(/0+$/, "").replace(/\.$/, ".00")}`;
}
