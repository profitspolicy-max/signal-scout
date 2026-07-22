// Manual signal input tolerance. Field-found 2026-07-07: operator pasted
// "4,9474 reviews" from German Google Maps; engine rightly refused it but the
// friction is ours to fix. Numeric-looking values get German decimal comma
// converted and trailing words ("reviews", "Sterne") stripped. Anything not
// clearly numeric passes through untouched (category, status, dates, bools).

export function normalizeSignalValue(raw: string): string {
  const t = raw.trim();
  const m = t.match(/^(-?\d+)(?:[.,](\d+))?(?:\s+[^\d]*)?$/);
  if (!m) return t;
  return m[2] ? `${m[1]}.${m[2]}` : m[1]!;
}
