export const dynamic = "force-dynamic";

// Shows only WHETHER a provider is configured -- never the secret itself.
export default function SettingsPage() {
  const providers = [
    {
      name: "Claude API (deliverable drafts)",
      env: "ANTHROPIC_API_KEY",
      configured: Boolean(process.env.ANTHROPIC_API_KEY),
      without: "Generate-deliverable buttons return a clear error.",
    },
    {
      name: "PageSpeed Insights (mobile score)",
      env: "PAGESPEED_API_KEY",
      configured: Boolean(process.env.PAGESPEED_API_KEY),
      without: "pagespeed_mobile_score stays unverified; confirm manually per business.",
    },
    {
      name: "Apify (live Google reviews)",
      env: "APIFY_TOKEN",
      configured: Boolean(process.env.APIFY_TOKEN),
      without: "Review signals stay unverified; add reviews manually per business.",
    },
    {
      name: "Access token (auth gate)",
      env: "SCOUT_ACCESS_TOKEN",
      configured: Boolean(process.env.SCOUT_ACCESS_TOKEN),
      without: "App is OPEN -- fine on localhost, NOT fine deployed. Set it before any public deploy.",
    },
  ];
  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">Settings / providers</h1>
      <div className="space-y-3">
        {providers.map((p) => (
          <div key={p.env} className="card flex items-start gap-3">
            <span className={`badge mt-0.5 ${p.configured ? "bg-emerald-900 text-emerald-200" : "bg-amber-950 text-amber-300"}`}>
              {p.configured ? "configured" : "not set"}
            </span>
            <div>
              <div className="font-medium">{p.name}</div>
              <div className="text-xs text-zinc-500">
                env: <span className="font-mono">{p.env}</span> (set in .env.local, restart dev server)
              </div>
              {!p.configured && <div className="mt-1 text-xs text-zinc-400">Fallback: {p.without}</div>}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-6 text-xs text-zinc-600">
        Ads presence (Meta Ad Library / Google Ads Transparency Center) has no clean API -- check manually and record
        has_active_ads as a manually verified signal on the business page. Auto-posting review replies is deliberately
        NOT built: output is ready-to-paste only.
      </p>
    </div>
  );
}
