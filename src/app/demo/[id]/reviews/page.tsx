import { notFound } from "next/navigation";
import { getBusiness, getDemo } from "@/lib/repo";
import type { ReviewsDemoPayload } from "@/lib/demos";

export const dynamic = "force-dynamic";

// Review-automation walk-in demo: their real Google reviews on the left,
// drafted owner replies on the right. Lead-facing: no internal branding,
// no reviewer names (GDPR), no em/en dashes.

function Stars({ n }: { n: number }) {
  return (
    <span className="text-amber-400">
      {"★".repeat(Math.max(0, Math.min(5, n)))}
      <span className="text-zinc-700">{"★".repeat(Math.max(0, 5 - n))}</span>
    </span>
  );
}

export default async function ReviewsDemoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idRaw } = await params;
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id < 1) notFound();
  const business = getBusiness(id);
  const demo = getDemo(id, "reviews");
  if (!business || !demo) notFound();
  const p = demo.payload as ReviewsDemoPayload;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
      <header className="border-b border-white/5 bg-gradient-to-b from-zinc-900 to-zinc-950">
        <div className="mx-auto max-w-4xl px-5 py-14 text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-400">Bewertungs Management</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight md:text-4xl">{p.businessName}</h1>
          <div className="mx-auto mt-8 inline-flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/10 px-6 py-4">
            <span className="text-2xl font-bold text-amber-300">
              {p.unansweredCount} von {p.totalRecent}
            </span>
            <span className="text-left text-sm leading-tight text-amber-200/80">
              Bewertungen der letzten {p.windowDays} Tage<br />ohne Antwort
            </span>
          </div>
          <p className="mx-auto mt-6 max-w-md text-sm text-zinc-400">
            So sehen die Antworten aus. Links die echte Bewertung, rechts der fertige Entwurf. Freigeben, einsetzen, fertig.
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-5 py-12">
        {p.items.map((item, i) => (
          <div key={i} className="grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-5">
              <div className="flex items-center justify-between">
                <Stars n={item.rating} />
                <span className="text-xs text-zinc-500">{item.date}</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-zinc-300">
                {item.text || <span className="italic text-zinc-500">Nur Sternebewertung, kein Text</span>}
              </p>
              <p className="mt-3 text-xs text-zinc-600">Google Rezension</p>
            </div>
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">Antwort Entwurf</p>
              <p className="mt-3 text-sm leading-relaxed text-zinc-100">{item.reply}</p>
            </div>
          </div>
        ))}
      </main>

      <footer className="border-t border-white/5 py-8 text-center text-xs text-zinc-600">
        Alle Antworten sind Entw{String.fromCharCode(0xfc)}rfe zur Freigabe. Nichts wird automatisch ver{String.fromCharCode(0xf6)}ffentlicht.
      </footer>
    </div>
  );
}
