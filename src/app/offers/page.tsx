import { getDefaultOperatorId, listOffers, listRules } from "@/lib/repo";
import {
  addOfferAction,
  addRuleAction,
  deleteOfferAction,
  deleteRuleAction,
  toggleOfferAction,
} from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, firstParam } from "@/components/Flash";
import { KNOWN_SIGNAL_KEYS } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OffersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const offers = listOffers(getDefaultOperatorId());

  return (
    <div>
      <Flash ok={firstParam(sp.ok)} error={firstParam(sp.error)} />
      <h1 className="mb-1 text-2xl font-bold">Offer templates</h1>
      <p className="mb-4 text-sm text-zinc-400">
        Niche-agnostic engine: an offer = signals + weights + threshold. The three below are seed examples, not limits.
        Known signal keys the built-in verifiers fill: <span className="font-mono text-xs">{KNOWN_SIGNAL_KEYS.join(", ")}</span>.
        You can also invent your own key and verify it manually per business.
      </p>

      <div className="space-y-4">
        {offers.map((o) => {
          const rules = listRules(o.id);
          return (
            <div key={o.id} className={`card ${o.active ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold">{o.name}</h2>
                <span className="badge bg-zinc-800 text-zinc-300">
                  EUR {(o.priceCents / 100).toFixed(0)}{o.cadence === "monthly" ? "/mo" : " one-time"}
                </span>
                <span className="badge bg-zinc-800 text-zinc-300">threshold {o.threshold}+</span>
                <span className="badge bg-zinc-800 text-zinc-300">deliverable: {o.deliverableKind}</span>
                {!o.active && <span className="badge bg-amber-950 text-amber-300">inactive</span>}
                <div className="ml-auto flex gap-2">
                  <form action={toggleOfferAction}>
                    <input type="hidden" name="offerId" value={o.id} />
                    <input type="hidden" name="active" value={String(!o.active)} />
                    <button className="btn-secondary" type="submit">{o.active ? "Deactivate" : "Activate"}</button>
                  </form>
                  <form action={deleteOfferAction}>
                    <input type="hidden" name="offerId" value={o.id} />
                    <button className="btn-danger" type="submit">Delete</button>
                  </form>
                </div>
              </div>
              <table className="mt-3 w-full">
                <thead className="border-b border-zinc-800">
                  <tr>
                    <th className="th">Condition</th>
                    <th className="th">Points</th>
                    <th className="th"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <td className="td font-mono text-xs">
                        {r.signalKey} {r.op} {r.value ?? ""}
                        {r.signalKey2 && ` AND ${r.signalKey2} ${r.op2} ${r.value2 ?? ""}`}
                      </td>
                      <td className="td font-mono">+{r.points}</td>
                      <td className="td">
                        <form action={deleteRuleAction}>
                          <input type="hidden" name="ruleId" value={r.id} />
                          <button className="btn-danger" type="submit">remove</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-zinc-500">Add rule</summary>
                <form action={addRuleAction} className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-7">
                  <input type="hidden" name="offerId" value={o.id} />
                  <div>
                    <label className="label">signal_key</label>
                    <input className="input" name="signalKey" required pattern="[a-z0-9_]+" placeholder="rating" />
                  </div>
                  <div>
                    <label className="label">op</label>
                    <select className="input" name="op">
                      <option value="gte">&gt;=</option>
                      <option value="lte">&lt;=</option>
                      <option value="eq">=</option>
                      <option value="is_true">is true</option>
                      <option value="is_false">is false</option>
                      <option value="exists">exists</option>
                      <option value="in">in list</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">value</label>
                    <input className="input" name="value" placeholder="4.0" />
                  </div>
                  <div>
                    <label className="label">AND key (opt.)</label>
                    <input className="input" name="signalKey2" pattern="[a-z0-9_]*" />
                  </div>
                  <div>
                    <label className="label">AND op</label>
                    <select className="input" name="op2">
                      <option value=""></option>
                      <option value="gte">&gt;=</option>
                      <option value="lte">&lt;=</option>
                      <option value="eq">=</option>
                      <option value="is_true">is true</option>
                      <option value="is_false">is false</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">AND value</label>
                    <input className="input" name="value2" />
                  </div>
                  <div className="flex items-end gap-2">
                    <div>
                      <label className="label">points</label>
                      <input className="input" name="points" type="number" min={1} max={100} required />
                    </div>
                    <SubmitButton className="btn-secondary">Add</SubmitButton>
                  </div>
                </form>
              </details>
            </div>
          );
        })}
      </div>

      <div className="card mt-6">
        <h2 className="mb-2 font-semibold">New offer</h2>
        <form action={addOfferAction} className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <div>
            <label className="label">Name</label>
            <input className="input" name="name" required maxLength={120} placeholder="Booking Calendar Setup" />
          </div>
          <div>
            <label className="label">Price (EUR)</label>
            <input className="input" name="priceEur" type="number" min={0} step="1" required />
          </div>
          <div>
            <label className="label">Cadence</label>
            <select className="input" name="cadence">
              <option value="monthly">monthly</option>
              <option value="one_time">one-time</option>
            </select>
          </div>
          <div>
            <label className="label">Deliverable</label>
            <select className="input" name="deliverableKind">
              <option value="none">none</option>
              <option value="review_replies">review replies</option>
              <option value="website_outline">website outline</option>
              <option value="ad_brief">ad brief</option>
              <option value="custom">custom prompt</option>
            </select>
          </div>
          <div>
            <label className="label">Threshold</label>
            <input className="input" name="threshold" type="number" defaultValue={60} min={1} max={1000} />
          </div>
          <div className="col-span-2 md:col-span-5">
            <label className="label">Custom deliverable prompt (only for kind = custom)</label>
            <textarea className="input h-20" name="deliverablePrompt" placeholder="Draft a ... using the verified context data." />
          </div>
          <div className="col-span-2 md:col-span-5">
            <SubmitButton>Create offer</SubmitButton>
          </div>
        </form>
      </div>
    </div>
  );
}
