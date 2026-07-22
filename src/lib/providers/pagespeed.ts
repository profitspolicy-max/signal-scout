// Google PageSpeed Insights (free API). Returns null when no key configured
// or the call fails -- the signal then simply stays unverified.

export async function fetchPagespeedMobileScore(
  url: string,
): Promise<{ score: number; evidence: string } | null> {
  const key = process.env.PAGESPEED_API_KEY;
  if (!key) return null;
  const endpoint = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  endpoint.searchParams.set("url", url);
  endpoint.searchParams.set("strategy", "mobile");
  endpoint.searchParams.set("category", "performance");
  endpoint.searchParams.set("key", key);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    const res = await fetch(endpoint, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      lighthouseResult?: { categories?: { performance?: { score?: number } } };
    };
    const raw = json.lighthouseResult?.categories?.performance?.score;
    if (typeof raw !== "number") return null;
    const score = Math.round(raw * 100);
    return { score, evidence: `PageSpeed Insights mobile performance ${score}/100 for ${url}` };
  } catch {
    return null;
  }
}
