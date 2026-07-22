import { notFound } from "next/navigation";
import { getDeliverable, getDemo, listMatches, listReviews, listSignals } from "@/lib/repo";
import { buildAuditReport, adsCheckLinks, type Finding } from "@/lib/report";
import { formatEur } from "@/lib/costs";
import { formatBerlin } from "@/lib/format";
import {
  addReviewAction,
  confirmCheckAction,
  confirmSignalAction,
  generateDeliverableAction,
  generateDemoAction,
  verifyBusinessAction,
} from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, firstParam } from "@/components/Flash";

export const dynamic = "force-dynamic";

const CHECK_LABEL: Record<string, string> = {
  business_alive: "Business still operating?",
  name_cross_search: "Cross-search: live site under another domain / successor at same address?",
};

function GapBadge({ gap }: { gap: boolean | null }) {
  if (gap === true) return <span className="badge bg-red-950 text-red-300">GAP</span>;
  if (gap === false) return <span className="badge bg-emerald-900 text-emerald-200">OK</span>;
  return <span className="badge bg-zinc-800 text-zinc-500">info</span>;
}

function FindingRow({ f }: { f: Finding }) {
  return (
    <div className="rounded border border-zinc-800 p-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <GapBadge gap={f.gap} />
        <span className="font-medium">{f.label}:</span>
        <span className="font-mono text-xs">{f.value}</span>
        {!f.verified && <span className="badge bg-amber-950 text-amber-300">unverified</span>}
      </div>
      <p className="mt-1 text-xs text-zinc-400">{f.evidence}</p>
      <p className="text-xs text-zinc-600">Source: {f.source}</p>
    </div>
  );
}

export default async function AuditReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id: idRaw } = await params;
  const sp = await searchParams;
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id < 1) notFound();
  const report = buildAuditReport(id);
  if (!report) notFound();
  const { business, checks, sections, scorecard, summary, summarySource } = report;

  const signals = listSignals(id);
  const matches = listMatches(id);
  const matchByOffer = new Map(matches.map((m) => [m.offerId, m]));
  const reviews = listReviews(id);
  const unanswered = reviews.filter((r) => !r.ownerResponse.trim()).length;
  const audited = report.auditedAt !== null || signals.length > 0;
  const reviewsDemo = getDemo(id, "reviews");
  const websiteDemo = getDemo(id, "website");
  const gatesOpen = checks.some((c) => c.status === "pending");

  return (
    <div className="space-y-6">
      <Flash ok={firstParam(sp.ok)} error={firstParam(sp.error)} />

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Audit Report: {business.name}</h1>
          <p className="text-sm text-zinc-400">
            {[business.category, business.district, business.address, business.phone].filter(Boolean).join(" | ")}
          </p>
          {business.websiteUrl && <p className="text-sm text-zinc-500">{business.websiteUrl}</p>}
          {business.status === "disqualified" && (
            <p className="mt-1 text-sm text-red-400">DISQUALIFIED: {business.disqualifyReason}</p>
          )}
          {report.auditedAt && (
            <p className="mt-1 text-xs text-zinc-500">
              Last audit: {formatBerlin(report.auditedAt)} | Variable cost: {formatEur(report.costMicroEur ?? 0)}
              {report.costBreakdown.length > 0 &&
                ` (${report.costBreakdown.map((c) => `${c.item}: ${formatEur(c.microEur)}`).join(", ")})`}
            </p>
          )}
        </div>
        <form action={verifyBusinessAction}>
          <input type="hidden" name="id" value={business.id} />
          <SubmitButton pendingText="Auditing: fetching site, running checks, scoring...">
            {audited ? "Re-run audit" : "Run audit"}
          </SubmitButton>
        </form>
      </div>

      {!audited && (
        <div className="card text-sm text-zinc-400">
          Not audited yet. Hit Run audit to fetch the website live, derive signals, set the safety gates, and score
          every service.
        </div>
      )}

      {/* Why summary */}
      {audited && (
        <section className="card border-emerald-900">
          <div className="mb-1 flex items-center gap-2">
            <h2 className="font-semibold">Why these services</h2>
            <span className="badge bg-zinc-800 text-zinc-400">
              {summarySource === "claude" ? "AI summary from verified findings" : "built from verified findings"}
            </span>
          </div>
          <p className="text-sm text-zinc-200">{summary}</p>
        </section>
      )}

      {/* Walk-in demos */}
      {audited && (
        <section className="card border-fuchsia-900">
          <h2 className="mb-1 font-semibold">Walk-in demos</h2>
          <p className="mb-3 text-xs text-zinc-500">
            Lead-facing pages built from THEIR real data. Show on your phone or send as link. No internal branding on them.
            {gatesOpen && " Gates are still open; confirm them before you actually walk in with this."}
          </p>
          <div className="flex flex-wrap gap-3">
            {reviewsDemo ? (
              <a href={`/demo/${business.id}/reviews`} className="btn">Open review demo</a>
            ) : (
              <form action={generateDemoAction}>
                <input type="hidden" name="id" value={business.id} />
                <input type="hidden" name="kind" value="reviews" />
                <SubmitButton pendingText="Drafting replies with Claude...">Generate review demo</SubmitButton>
              </form>
            )}
            {websiteDemo && <a href={`/demo/${business.id}/site`} className="btn">Open website demo</a>}
            {reviewsDemo && (
              <form action={generateDemoAction}>
                <input type="hidden" name="id" value={business.id} />
                <input type="hidden" name="kind" value="reviews" />
                <SubmitButton className="btn-secondary" pendingText="Redrafting...">Regenerate review demo</SubmitButton>
              </form>
            )}
          </div>
          <details className="mt-4" open={!websiteDemo}>
            <summary className="cursor-pointer text-sm text-zinc-400">
              {websiteDemo ? "Regenerate website demo (photos + team optional)" : "Website demo options (photos + team optional)"}
            </summary>
            <form action={generateDemoAction} className="mt-2 grid gap-2 md:grid-cols-2">
              <input type="hidden" name="id" value={business.id} />
              <input type="hidden" name="kind" value="website" />
              <div>
                <label className="label">Their photo URLs, one per line (e.g. from their Instagram; empty = styled placeholders)</label>
                <textarea className="input h-20" name="galleryUrls" placeholder={"https://...jpg\nhttps://...jpg"} />
              </div>
              <div>
                <label className="label">Team, one per line: Name - Rolle (empty = section hidden, names are never invented)</label>
                <textarea className="input h-20" name="team" placeholder={"Alex M. - Piercer\nSam K. - Studio Management"} />
              </div>
              <div className="md:col-span-2">
                <SubmitButton pendingText="Writing site copy with Claude...">
                  {websiteDemo ? "Regenerate website demo" : "Generate website demo"}
                </SubmitButton>
              </div>
            </form>
          </details>
        </section>
      )}

      {/* Scorecard */}
      {audited && (
        <section className="card">
          <h2 className="mb-2 font-semibold">Service scorecard (every service, ranked)</h2>
          <div className="space-y-3">
            {scorecard.map((e) => {
              const m = matchByOffer.get(e.offerId);
              return (
                <div key={e.offerId} className={`rounded-md border p-3 ${e.qualified ? "border-emerald-800" : "border-zinc-800"}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-lg font-bold">{e.score10}/10</span>
                    <span className="font-medium">{e.offerName}</span>
                    <span className="text-xs text-zinc-500">
                      EUR {(e.priceCents / 100).toFixed(0)}
                      {e.cadence === "monthly" ? "/mo" : " one-time"}
                    </span>
                    {e.qualified && <span className="badge bg-emerald-900 text-emerald-200">qualified lead</span>}
                    {e.meetsThreshold && !e.qualified && (
                      <span className="badge bg-amber-950 text-amber-300">blocked: {e.blockedBy.join("; ")}</span>
                    )}
                  </div>
                  {e.hitReasons.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-xs text-emerald-300">
                      {e.hitReasons.map((r, i) => (
                        <li key={i}>Verified: {r}</li>
                      ))}
                    </ul>
                  )}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-zinc-500">Full rule breakdown (hit and miss)</summary>
                    <ul className="mt-1 space-y-0.5 text-xs">
                      {e.results.map((r, i) => (
                        <li key={i} className={r.hit ? "text-emerald-300" : "text-zinc-600"}>
                          {r.hit ? `+${r.points}` : "+0"} {r.reason}
                        </li>
                      ))}
                    </ul>
                  </details>
                  {m?.pitch && <p className="mt-2 text-sm text-zinc-200">Pitch: {m.pitch}</p>}
                  {m && (
                    <div className="mt-3">
                      {m.hasDeliverable ? (
                        <DeliverableBlock matchId={m.id} />
                      ) : (
                        <form action={generateDeliverableAction}>
                          <input type="hidden" name="matchId" value={m.id} />
                          <SubmitButton className="btn-secondary" pendingText="Drafting with Claude...">
                            Generate first-draft deliverable
                          </SubmitButton>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {scorecard.length === 0 && <p className="text-sm text-zinc-500">No active offers configured.</p>}
          </div>
        </section>
      )}

      {/* Gates */}
      <section className="card">
        <h2 className="mb-2 font-semibold">Qualification gates</h2>
        <p className="mb-3 text-xs text-zinc-500">
          Nothing above becomes a lead until these pass. Field-proven: 3 of 3 dead-domain finds in Charlottenburg
          turned out closed or rebranded until checked.
        </p>
        <div className="space-y-3">
          {checks.map((c) => (
            <div key={c.key} className="rounded-md border border-zinc-800 p-3">
              <div className="mb-1 flex items-center gap-2">
                <span
                  className={`badge ${
                    c.status === "passed" || c.status === "not_required"
                      ? "bg-emerald-900 text-emerald-200"
                      : c.status === "failed"
                        ? "bg-red-950 text-red-300"
                        : "bg-amber-950 text-amber-300"
                  }`}
                >
                  {c.status}
                </span>
                <span className="text-sm font-medium">{CHECK_LABEL[c.key] ?? c.key}</span>
              </div>
              <p className="text-xs text-zinc-500">{c.evidence}</p>
              {c.status === "pending" && (
                <form action={confirmCheckAction} className="mt-2 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={business.id} />
                  <input type="hidden" name="checkKey" value={c.key} />
                  <div className="grow">
                    <label className="label">What did you check? (evidence, required)</label>
                    <input className="input" name="evidence" required minLength={3} placeholder="e.g. Maps listing open, 4 reviews in May 2026" />
                  </div>
                  <button type="submit" name="status" value="passed" className="btn">Pass</button>
                  <button type="submit" name="status" value="failed" className="btn-danger">Fail</button>
                </form>
              )}
            </div>
          ))}
          {checks.length === 0 && <p className="text-sm text-zinc-500">Run the audit first.</p>}
        </div>
      </section>

      {/* Audit sections */}
      {audited && (
        <div className="grid gap-4 md:grid-cols-2">
          {sections.map((sec) => (
            <section key={sec.key} className="card">
              <h2 className="mb-2 font-semibold">{sec.title}</h2>
              {sec.findings.length === 0 ? (
                <p className="text-sm text-zinc-500">
                  {sec.key === "google" && "No review data yet. Set APIFY_TOKEN for auto-fetch or add the numbers manually below."}
                  {sec.key === "ads" && "Not confirmed yet. Use the links below, then confirm."}
                  {sec.key === "social" && "Checked only when the website is live."}
                  {sec.key === "website" && "No data. Run the audit."}
                </p>
              ) : (
                <div className="space-y-2">
                  {sec.findings.map((f, i) => (
                    <FindingRow key={i} f={f} />
                  ))}
                </div>
              )}
              {sec.key === "ads" && (
                <div className="mt-3 border-t border-zinc-800 pt-3">
                  <p className="mb-2 text-xs text-zinc-500">Check in 30 seconds, then confirm:</p>
                  <div className="mb-2 flex gap-3 text-sm">
                    {adsCheckLinks(business.name).map((l) => (
                      <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="text-emerald-400 underline">
                        {l.label}
                      </a>
                    ))}
                  </div>
                  <form action={confirmSignalAction} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={business.id} />
                    <input type="hidden" name="signalKey" value="has_active_ads" />
                    <div>
                      <label className="label">Running ads?</label>
                      <select className="input" name="value">
                        <option value="false">false (no ads found)</option>
                        <option value="true">true (active ads)</option>
                      </select>
                    </div>
                    <div className="grow">
                      <label className="label">Evidence (what you saw)</label>
                      <input className="input" name="evidence" required minLength={3} placeholder="Meta Ad Library 2026-07-07: 0 active ads" />
                    </div>
                    <SubmitButton className="btn-secondary">Confirm</SubmitButton>
                  </form>
                </div>
              )}
              {sec.key === "google" && (
                <div className="mt-3 border-t border-zinc-800 pt-3">
                  <details>
                    <summary className="cursor-pointer text-xs text-zinc-500">Set rating / review count manually (from Google Maps)</summary>
                    <form action={confirmSignalAction} className="mt-2 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={business.id} />
                      <div>
                        <label className="label">signal_key</label>
                        <select className="input" name="signalKey">
                          <option value="rating">rating</option>
                          <option value="review_count">review_count</option>
                          <option value="unanswered_review_count">unanswered_review_count</option>
                        </select>
                      </div>
                      <div>
                        <label className="label">value</label>
                        <input className="input" name="value" required placeholder="4.6" />
                      </div>
                      <div className="grow">
                        <label className="label">Evidence</label>
                        <input className="input" name="evidence" required minLength={3} placeholder="Google Maps 2026-07-07: 4.6 stars, 82 reviews" />
                      </div>
                      <SubmitButton className="btn-secondary">Save</SubmitButton>
                    </form>
                  </details>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Reviews (aggregate + manual entry; NO reviewer names, GDPR) */}
      <section className="card">
        <h2 className="mb-1 font-semibold">Reviews on record ({reviews.length}, {unanswered} unanswered)</h2>
        <p className="mb-3 text-xs text-zinc-500">
          Feeds the review-reply deliverable. Reviewer names are never stored (GDPR); replies are drafted without
          names and pasted under the real review on Google.
        </p>
        <details className="mb-3">
          <summary className="cursor-pointer text-sm text-zinc-400">Add review manually</summary>
          <form action={addReviewAction} className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-3">
            <input type="hidden" name="id" value={business.id} />
            <div>
              <label className="label">Rating (1-5)</label>
              <input className="input" name="rating" type="number" min={1} max={5} required />
            </div>
            <div>
              <label className="label">Date (YYYY-MM-DD)</label>
              <input className="input" name="reviewDate" placeholder="2026-06-20" />
            </div>
            <div>
              <label className="label">Owner response (empty = unanswered)</label>
              <input className="input" name="ownerResponse" />
            </div>
            <div className="col-span-2 md:col-span-3">
              <label className="label">Review text (leave out any names)</label>
              <textarea className="input h-16" name="text" />
            </div>
            <div className="col-span-2 md:col-span-3">
              <SubmitButton className="btn-secondary">Add review</SubmitButton>
            </div>
          </form>
        </details>
        <ul className="space-y-2">
          {reviews.slice(0, 20).map((r) => (
            <li key={r.id} className="rounded border border-zinc-800 p-2 text-sm">
              <span className="text-amber-400">{"★".repeat(Math.max(0, Math.min(5, r.rating)))}</span>{" "}
              <span className="text-xs text-zinc-500">{r.reviewDate}</span>
              {!r.ownerResponse.trim() && <span className="badge ml-2 bg-amber-950 text-amber-300">unanswered</span>}
              {r.text && <p className="mt-1 text-xs text-zinc-400">{r.text}</p>}
            </li>
          ))}
        </ul>
      </section>

      {/* Raw signals with provenance */}
      <section className="card overflow-x-auto p-0">
        <div className="p-4 pb-0">
          <h2 className="font-semibold">All signals (provenance shown, always)</h2>
        </div>
        <table className="w-full">
          <thead className="border-b border-zinc-800">
            <tr>
              <th className="th">Signal</th>
              <th className="th">Value</th>
              <th className="th">Verified</th>
              <th className="th">Evidence</th>
              <th className="th">Method / when</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {signals.length === 0 && (
              <tr><td className="td text-zinc-500" colSpan={5}>No signals yet. Run the audit.</td></tr>
            )}
            {signals.map((s) => (
              <tr key={s.key}>
                <td className="td font-mono text-xs">{s.key}</td>
                <td className="td max-w-xs break-words font-mono text-xs">{s.value}</td>
                <td className="td">
                  {s.verified ? (
                    <span className="badge bg-emerald-900 text-emerald-200">verified</span>
                  ) : (
                    <span className="badge bg-amber-950 text-amber-300">unverified</span>
                  )}
                </td>
                <td className="td max-w-md text-xs text-zinc-400">{s.evidence}</td>
                <td className="td text-xs text-zinc-500">{s.method}<br />{formatBerlin(s.checkedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border-t border-zinc-800 p-4">
          <details>
            <summary className="cursor-pointer text-sm text-zinc-400">Manually verify / set any signal (evidence required)</summary>
            <form action={confirmSignalAction} className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
              <input type="hidden" name="id" value={business.id} />
              <div>
                <label className="label">signal_key</label>
                <input className="input" name="signalKey" required placeholder="rating" pattern="[a-z0-9_]+" />
              </div>
              <div>
                <label className="label">value</label>
                <input className="input" name="value" required placeholder="4.6" />
              </div>
              <div className="col-span-2">
                <label className="label">evidence -- what you saw, where</label>
                <input className="input" name="evidence" required minLength={3} placeholder="Google Maps 2026-07-07: 4.6 stars" />
              </div>
              <div className="col-span-2 md:col-span-4">
                <SubmitButton className="btn-secondary">Save verified signal</SubmitButton>
              </div>
            </form>
          </details>
        </div>
      </section>
    </div>
  );
}

async function DeliverableBlock({ matchId }: { matchId: number }) {
  const d = getDeliverable(matchId);
  if (!d) return null;
  return (
    <details open className="rounded-md border border-emerald-900 bg-zinc-950 p-3">
      <summary className="cursor-pointer text-sm font-medium text-emerald-300">
        First-draft deliverable ({d.kind}, {formatBerlin(d.createdAt)}) -- ready to copy, never auto-posted
      </summary>
      <pre className="mt-2 whitespace-pre-wrap break-words text-xs text-zinc-200">{d.content}</pre>
      <form action={generateDeliverableAction} className="mt-2">
        <input type="hidden" name="matchId" value={matchId} />
        <SubmitButton className="btn-secondary" pendingText="Redrafting...">Regenerate</SubmitButton>
      </form>
    </details>
  );
}
