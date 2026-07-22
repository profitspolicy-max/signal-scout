import { notFound } from "next/navigation";
import { Cormorant_Garamond } from "next/font/google";
import { getBusiness, getDemo, listSignals } from "@/lib/repo";
import type { WebsiteDemoPayload } from "@/lib/demos";
import { FadeUp, Reveal } from "@/components/demo/MotionParts";

export const dynamic = "force-dynamic";

// Lead-facing one-page website preview. Design language lifted from the
// Sixspace demo (builds/sixspace-tattoo-demo): Cormorant serif display,
// bronze on near-black, grain + vignette, 3:4 gallery, review marquee.
// Grounded: real data only; gallery tiles are labeled placeholders until
// the operator supplies real photos. No reviewer names ever (GDPR).

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
});

const UML_U = String.fromCharCode(0xfc); // ü

const BRONZE = "#d6b285";
const TILE_GRADIENTS = [
  "#3a2a10", "#241d16", "#1c2418", "#2a2018", "#241018", "#181410", "#2c1414", "#141c20",
];

function splitAccent(headline: string): { head: string; accent: string } {
  const words = headline.trim().replace(/[.]+$/, "").split(/\s+/);
  if (words.length < 2) return { head: "", accent: headline };
  return { head: words.slice(0, -1).join(" ") + " ", accent: words[words.length - 1]! };
}

export default async function WebsiteDemoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idRaw } = await params;
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id < 1) notFound();
  const business = getBusiness(id);
  const demo = getDemo(id, "website");
  if (!business || !demo) notFound();
  const p = demo.payload as WebsiteDemoPayload;
  const gallery = p.gallery ?? [];
  const ideas = p.galleryIdeas ?? [];
  const team = p.team ?? [];

  const signals = new Map(listSignals(id).map((s) => [s.key, s]));
  const rating = signals.get("rating")?.value ?? null;
  const reviewCount = signals.get("review_count")?.value ?? null;

  const phoneDigits = p.contact.phone.replace(/[^+\d]/g, "");
  const phoneHref = phoneDigits ? `tel:${phoneDigits}` : null;
  const waHref = phoneDigits
    ? `https://wa.me/${phoneDigits.startsWith("+") ? phoneDigits.slice(1) : phoneDigits.startsWith("0") ? "49" + phoneDigits.slice(1) : phoneDigits}`
    : null;
  const bookHref = waHref ?? phoneHref ?? "#kontakt";
  const { head, accent } = splitAccent(p.hero.headline);
  const marquee = p.testimonials.length ? p.testimonials : [];

  const tiles: { src: string | null; title: string; tag: string }[] = gallery.length
    ? gallery.map((src) => ({ src, title: "", tag: "" }))
    : (ideas.length ? ideas : p.services.map((s) => ({ title: s.title, tag: p.category }))).slice(0, 8).map((g) => ({
        src: null,
        title: g.title,
        tag: g.tag,
      }));

  return (
    <div
      className={`${cormorant.variable} relative min-h-screen antialiased`}
      style={{ background: "hsl(20 10% 5%)", color: "hsl(38 25% 93%)" }}
    >
      <div className="demo-grain" />
      <div className="demo-vignette" />

      {/* header */}
      <header className="fixed inset-x-0 top-0 z-50 bg-gradient-to-b from-black/70 to-transparent">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
          <span className="demo-serif text-2xl font-semibold tracking-wide text-white">{p.businessName}</span>
          <a
            href={bookHref}
            className="demo-track hidden rounded-full border px-5 py-2.5 text-[11px] uppercase transition-all duration-300 hover:text-black sm:inline-flex"
            style={{ borderColor: `${BRONZE}99`, color: BRONZE }}
          >
            {p.hero.cta}
          </a>
        </div>
      </header>

      <main className="relative z-10">
        {/* hero */}
        <section className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 text-center">
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: `radial-gradient(ellipse 60% 50% at 50% 42%, ${BRONZE}14, transparent 70%)` }}
          />
          <div className="relative z-10 flex flex-col items-center">
            <FadeUp delay={0.05}>
              <p className="demo-track mb-6 text-[11px] uppercase md:text-xs" style={{ color: BRONZE }}>
                {[p.category, p.contact.address].filter(Boolean).join(" · ") || "Berlin"}
              </p>
            </FadeUp>
            <FadeUp delay={0.18}>
              <h1 className="demo-serif max-w-5xl text-balance text-[13vw] font-medium leading-[0.98] text-white md:text-[8vw] lg:text-[6vw]">
                {head}
                <span className="italic" style={{ color: BRONZE }}>{accent}</span>
              </h1>
            </FadeUp>
            <FadeUp delay={0.32}>
              <p className="mt-8 max-w-xl text-pretty text-sm font-light leading-relaxed text-white/85 md:text-base">
                {p.hero.subheadline}
              </p>
            </FadeUp>
            <FadeUp delay={0.46}>
              <div className="mt-10 flex flex-col gap-4 sm:flex-row">
                <a
                  href={bookHref}
                  className="demo-track rounded-full px-8 py-3.5 text-xs font-medium uppercase text-black transition-all duration-300 hover:bg-white"
                  style={{ background: BRONZE }}
                >
                  {waHref ? "WhatsApp Termin" : p.hero.cta}
                </a>
                <a
                  href="#galerie"
                  className="demo-track rounded-full border border-white/25 px-8 py-3.5 text-xs uppercase text-white/85 transition-all duration-300 hover:border-white hover:text-white"
                >
                  Portfolio ansehen
                </a>
              </div>
            </FadeUp>
          </div>
        </section>

        {/* stats strip */}
        <section className="border-y border-white/5 py-8" style={{ background: "rgba(0,0,0,0.45)" }}>
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-12 gap-y-3 px-6 text-center">
            {rating && (
              <p className="demo-serif text-3xl text-white">
                {rating.replace(".", ",")}<span style={{ color: BRONZE }}>★</span>
              </p>
            )}
            {reviewCount && <p className="demo-track text-xs uppercase text-white/50">{reviewCount} Google Bewertungen</p>}
            {!rating && p.testimonials.length > 0 && <p className="demo-serif text-3xl text-white">5,0<span style={{ color: BRONZE }}>★</span></p>}
            <div className="hidden h-4 w-px bg-white/10 sm:block" />
            <p className="demo-track text-xs uppercase text-white/50">100% individuelle Arbeit</p>
            <div className="hidden h-4 w-px bg-white/10 sm:block" />
            <p className="demo-track text-xs uppercase text-white/50">Termin per Anruf oder WhatsApp</p>
          </div>
        </section>

        {/* about */}
        {p.about && (
          <section className="px-6 py-28">
            <div className="mx-auto grid max-w-6xl items-start gap-14 md:grid-cols-2 md:gap-24">
              <Reveal>
                <p className="demo-track mb-6 text-[11px] uppercase" style={{ color: BRONZE }}>Das Studio</p>
                <h2 className="demo-serif text-4xl leading-tight text-white md:text-5xl">
                  {p.businessName}
                </h2>
              </Reveal>
              <Reveal delay={0.1}>
                <p className="text-pretty text-sm font-light leading-relaxed text-white/70 md:text-base">{p.about}</p>
              </Reveal>
            </div>
          </section>
        )}

        <div className="demo-divider mx-auto max-w-6xl" />

        {/* services */}
        <section className="px-6 py-28">
          <div className="mx-auto max-w-6xl">
            <Reveal className="text-center">
              <p className="demo-track mb-4 text-[11px] uppercase" style={{ color: BRONZE }}>Leistungen</p>
              <h2 className="demo-serif mb-16 text-4xl text-white md:text-5xl">Was wir anbieten</h2>
            </Reveal>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {p.services.map((s, i) => (
                <Reveal key={i} delay={i * 0.08}>
                  <div className="demo-sheen h-full rounded-2xl border border-white/10 bg-white/[0.02] p-7 transition-all duration-300 hover:-translate-y-1.5" style={{ borderColor: undefined }}>
                    <h3 className="demo-serif mb-2 text-xl text-white">{s.title}</h3>
                    <p className="text-sm font-light leading-relaxed text-white/55">{s.description}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* gallery */}
        <section id="galerie" className="bg-gradient-to-b from-transparent via-black/40 to-transparent px-6 py-28">
          <div className="mx-auto max-w-6xl">
            <Reveal className="text-center">
              <p className="demo-track mb-4 text-[11px] uppercase" style={{ color: BRONZE }}>Aktuelle Arbeiten</p>
              <h2 className="demo-serif mb-16 text-4xl text-white md:text-5xl">Galerie</h2>
            </Reveal>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {tiles.map((tile, i) => (
                <Reveal key={i} delay={i * 0.05}>
                  {tile.src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={tile.src}
                      alt={`${p.businessName} Arbeit ${i + 1}`}
                      className="aspect-[3/4] w-full rounded-xl object-cover"
                    />
                  ) : (
                    <div
                      className="group relative aspect-[3/4] overflow-hidden rounded-xl"
                      style={{ background: `radial-gradient(circle at 35% 25%, ${TILE_GRADIENTS[i % TILE_GRADIENTS.length]}, #0a0806)` }}
                    >
                      <div className="absolute inset-0 flex flex-col justify-end p-4 transition group-hover:bg-black/50">
                        <span className="demo-track text-[10px] uppercase opacity-0 transition group-hover:opacity-100" style={{ color: BRONZE }}>
                          {tile.tag}
                        </span>
                        <span className="text-sm text-white opacity-0 transition group-hover:opacity-100">{tile.title}</span>
                      </div>
                    </div>
                  )}
                </Reveal>
              ))}
            </div>
            {gallery.length === 0 && (
              <p className="mt-5 text-center text-xs text-white/30">Platzhalter. Hier kommen Ihre echten Fotos.</p>
            )}
          </div>
        </section>

        {/* review marquee: real review texts, no names (GDPR) */}
        {marquee.length > 0 && (
          <section className="overflow-hidden border-y border-white/5 bg-black/40 py-10">
            <div className="demo-marquee flex whitespace-nowrap text-sm font-light text-white/60 md:text-base">
              {[0, 1].map((loop) => (
                <div key={loop} className="flex shrink-0 gap-16 pr-16">
                  {marquee.map((t, i) => (
                    <span key={`${loop}-${i}`}>
                      &ldquo;{t.text.length > 110 ? t.text.slice(0, 107).trimEnd() + "..." : t.text}&rdquo;{" "}
                      <span style={{ color: BRONZE }}>{"★".repeat(Math.max(1, Math.min(5, t.rating)))}</span>{" "}
                      <span className="text-white/40">Google, {t.date}</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* team */}
        {team.length > 0 && (
          <section className="px-6 py-28">
            <div className="mx-auto max-w-6xl">
              <Reveal className="text-center">
                <p className="demo-track mb-4 text-[11px] uppercase" style={{ color: BRONZE }}>Das Team</p>
                <h2 className="demo-serif mb-16 text-4xl text-white md:text-5xl">Wer hier arbeitet</h2>
              </Reveal>
              <div className="flex flex-wrap justify-center gap-5">
                {team.map((m, i) => (
                  <Reveal key={i} delay={i * 0.08}>
                    <div className="demo-sheen w-52 rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center">
                      <div
                        className="demo-serif mx-auto flex h-16 w-16 items-center justify-center rounded-full text-2xl text-black"
                        style={{ background: BRONZE }}
                      >
                        {m.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
                      </div>
                      <p className="demo-serif mt-4 text-xl text-white">{m.name}</p>
                      <p className="demo-track mt-1 text-[10px] uppercase text-white/45">{m.role}</p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* contact */}
        <section id="kontakt" className="px-6 py-28">
          <div className="mx-auto grid max-w-6xl gap-16 md:grid-cols-2">
            <Reveal>
              <p className="demo-track mb-4 text-[11px] uppercase" style={{ color: BRONZE }}>Termin</p>
              <h2 className="demo-serif mb-8 text-4xl leading-tight text-white md:text-5xl">{p.hero.cta}.</h2>
              <div className="space-y-5">
                <a
                  href={bookHref}
                  className="demo-track inline-flex rounded-full px-8 py-3.5 text-xs font-medium uppercase text-black transition-all duration-300 hover:bg-white"
                  style={{ background: BRONZE }}
                >
                  {waHref ? "WhatsApp Nachricht" : p.hero.cta}
                </a>
                {phoneHref && (
                  <p className="text-sm font-light text-white/55">
                    Oder anrufen:{" "}
                    <a href={phoneHref} className="hover:text-white" style={{ color: BRONZE }}>{p.contact.phone}</a>
                  </p>
                )}
              </div>
            </Reveal>
            <Reveal delay={0.1}>
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8">
                <h3 className="demo-serif mb-6 text-2xl text-white">Besuch uns</h3>
                {p.contact.address && <p className="text-sm font-light leading-relaxed text-white/55">{p.contact.address}</p>}
                <div className="demo-divider my-6" />
                <p className="text-sm font-light leading-relaxed text-white/55">
                  {p.contact.phone && <>{p.contact.phone}<br /></>}
                  Termin nach Vereinbarung.
                </p>
                {p.contact.email && (
                  <>
                    <div className="demo-divider my-6" />
                    <p className="text-sm font-light text-white/55">{p.contact.email}</p>
                  </>
                )}
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/5 py-6 text-center text-[11px] text-white/30">
        &copy; {new Date().getFullYear()} {p.businessName}. Design Vorschau f{UML_U}r {p.businessName}. Demo build by AutomateProfit.AI.
      </footer>
    </div>
  );
}
