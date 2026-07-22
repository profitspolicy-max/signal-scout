import type { WebsiteStatus } from "./types";

// Live website verification. The classification logic is pure (testable);
// only checkWebsite() touches the network.

export interface WebsiteAnalysis {
  status: WebsiteStatus;
  finalUrl: string;
  hasSsl: boolean | null;
  hasViewport: boolean | null;
  copyrightYear: number | null;
  copyrightStale: boolean | null;
  /** Social profile URLs found on the page (instagram/facebook/tiktok/youtube/linkedin). */
  socialLinks: string[];
  evidence: string;
}

const SOCIAL_HOSTS = ["instagram.com", "facebook.com", "tiktok.com", "youtube.com", "linkedin.com"];

export function extractSocialLinks(body: string): string[] {
  const found = new Set<string>();
  for (const m of body.matchAll(/https?:\/\/(?:www\.)?([a-z0-9.-]+)(\/[^\s"'<>)]*)?/gi)) {
    const host = (m[1] ?? "").toLowerCase();
    const social = SOCIAL_HOSTS.find((s) => host === s || host.endsWith(`.${s}`));
    if (!social) continue;
    const path = (m[2] ?? "").replace(/[.,;]+$/, "");
    // skip bare share/widget links with no profile path
    if (!path || path === "/" || /\/(sharer|share|plugins|intent)\b/.test(path)) continue;
    found.add(`https://${host}${path}`.slice(0, 200));
    if (found.size >= 10) break;
  }
  return [...found];
}

// Hosting-provider placeholder fingerprints. zahn-wiesner.de (STRATO) was a
// real confirmed find -- keep "strato" style markers broad but paired with
// placeholder wording to avoid flagging sites merely hosted there.
export const PLACEHOLDER_PATTERNS: RegExp[] = [
  /diese\s+domain\s+(ist|wurde)/i,
  /hier\s+entsteht\s+(eine\s+)?(neue\s+)?(internetpr[aä]senz|webseite|website)/i,
  /no\s+content\s+uploaded/i,
  /website\s+is\s+coming\s+soon/i,
  /this\s+domain\s+(is|has been)\s+(parked|registered)/i,
  /domain\s+(is\s+)?parked/i,
  /parkingcrew/i,
  /sedoparking|sedo\s+domain\s+parking/i,
  /account\s+suspended/i,
  /default\s+(plesk|web\s*site)\s+page/i,
  /strato[^a-z].{0,120}(domain|webseite|platzhalter)/is,
  /apache2?\s+(ubuntu|debian)\s+default\s+page/i,
  /welcome\s+to\s+nginx/i,
];

export function normalizeUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t || ["none", "none found", "n/a", "-"].includes(t.toLowerCase())) return null;
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}

// SSRF guard: the verifier fetches operator-supplied URLs. Refuse anything
// that points at loopback, link-local, or private ranges so a hostile URL
// can't probe the host network (matters once this runs multi-operator).
export function isForbiddenTarget(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return true;
  }
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return true;
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  if (host.includes(":") || host.startsWith("[")) return true; // IPv6 literals: refuse outright
  return false;
}

export function classifyBody(
  httpStatus: number,
  body: string,
  finalUrl: string,
): WebsiteAnalysis {
  const hasSsl = finalUrl.startsWith("https://");
  if (httpStatus >= 400) {
    return {
      status: "http_error",
      finalUrl,
      hasSsl,
      hasViewport: null,
      copyrightYear: null,
      copyrightStale: null,
      socialLinks: [],
      evidence: `HTTP ${httpStatus} at ${finalUrl}`,
    };
  }
  const placeholder = PLACEHOLDER_PATTERNS.find((p) => p.test(body));
  if (placeholder) {
    return {
      status: "placeholder",
      finalUrl,
      hasSsl,
      hasViewport: null,
      copyrightYear: null,
      copyrightStale: null,
      socialLinks: [],
      evidence: `hosting placeholder page detected (pattern: ${placeholder.source.slice(0, 60)})`,
    };
  }
  const hasViewport = /<meta[^>]+name=["']?viewport/i.test(body);
  // dash class covers ASCII hyphen + en-dash (char code 0x2013) in year ranges
  const dashClass = "[-" + String.fromCharCode(0x2013) + "]";
  const yearRe = new RegExp(
    "(?:" + String.fromCharCode(0xa9) + "|&copy;|&#169;|copyright)\\s*(?:\\d{4}\\s*" + dashClass + "\\s*)?(\\d{4})",
    "gi",
  );
  const yearMatches = [...body.matchAll(yearRe)]
    .map((m) => Number(m[1]))
    .filter((y) => y >= 1995 && y <= 2100);
  const copyrightYear = yearMatches.length ? Math.max(...yearMatches) : null;
  const copyrightStale =
    copyrightYear === null ? null : copyrightYear < new Date().getFullYear() - 1;
  const socialLinks = extractSocialLinks(body);
  return {
    status: "live",
    finalUrl,
    hasSsl,
    hasViewport,
    copyrightYear,
    copyrightStale,
    socialLinks,
    evidence: `live at ${finalUrl}; viewport=${hasViewport}; copyright=${copyrightYear ?? "none found"}`,
  };
}

function classifyFetchError(err: unknown, url: string): WebsiteAnalysis {
  const base = {
    finalUrl: url,
    hasSsl: null,
    hasViewport: null,
    copyrightYear: null,
    copyrightStale: null,
    socialLinks: [] as string[],
  };
  const cause = (err as { cause?: { code?: string } })?.cause;
  const code = cause?.code ?? (err as { code?: string })?.code ?? "";
  const msg = err instanceof Error ? err.message : String(err);
  if (err instanceof Error && err.name === "AbortError") {
    return { ...base, status: "timeout", evidence: `timed out fetching ${url}` };
  }
  if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) {
    return { ...base, status: "dead_dns", evidence: `DNS does not resolve for ${url} (${code})` };
  }
  if (/CERT|TLS|SSL|HANDSHAKE/i.test(code) || /certificate|TLS|SSL/i.test(msg)) {
    return { ...base, status: "ssl_fail", evidence: `SSL/TLS handshake failed for ${url} (${code || msg})` };
  }
  // ECONNREFUSED, ECONNRESET, unknown network errors: treat as dead host.
  return { ...base, status: "dead_dns", evidence: `unreachable: ${url} (${code || msg})` };
}

export async function checkWebsite(rawUrl: string): Promise<WebsiteAnalysis> {
  const url = normalizeUrl(rawUrl);
  if (!url) {
    return {
      status: "none",
      finalUrl: "",
      hasSsl: null,
      hasViewport: null,
      copyrightYear: null,
      copyrightStale: null,
      socialLinks: [],
      evidence: "no website URL on record",
    };
  }
  if (isForbiddenTarget(url)) {
    return {
      status: "none",
      finalUrl: url,
      hasSsl: null,
      hasViewport: null,
      copyrightYear: null,
      copyrightStale: null,
      socialLinks: [],
      evidence: `refused to fetch ${url}: private/internal address not allowed`,
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "user-agent": "SignalScout/0.1 (+lead verification; contact operator)" },
    });
    const body = (await res.text()).slice(0, 500_000);
    return classifyBody(res.status, body, res.url || url);
  } catch (err) {
    return classifyFetchError(err, url);
  } finally {
    clearTimeout(timer);
  }
}

/** true when the status means "this business effectively has no working website". */
export function isDeadStatus(status: WebsiteStatus): boolean {
  return ["none", "dead_dns", "ssl_fail", "http_error", "placeholder", "timeout"].includes(status);
}
