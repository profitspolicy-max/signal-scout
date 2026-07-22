import Link from "next/link";
import { getDefaultOperatorId, listBusinesses } from "@/lib/repo";
import { addBusiness, importCsvAction, verifyBusinessAction } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, firstParam } from "@/components/Flash";

export const dynamic = "force-dynamic";

const STATUS_BADGE: Record<string, string> = {
  new: "bg-zinc-800 text-zinc-300",
  verified: "bg-emerald-900 text-emerald-200",
  disqualified: "bg-red-950 text-red-300",
};

export default async function BusinessesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const businesses = listBusinesses(getDefaultOperatorId());

  return (
    <div>
      <Flash ok={firstParam(sp.ok)} error={firstParam(sp.error)} />
      <h1 className="mb-4 text-2xl font-bold">Businesses</h1>

      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <form action={addBusiness} className="card space-y-2">
          <h2 className="font-semibold">Add manually</h2>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label" htmlFor="name">Name *</label>
              <input className="input" id="name" name="name" required maxLength={200} />
            </div>
            <div>
              <label className="label" htmlFor="category">Category</label>
              <input className="input" id="category" name="category" placeholder="dentist, restaurant..." />
            </div>
            <div>
              <label className="label" htmlFor="address">Address</label>
              <input className="input" id="address" name="address" />
            </div>
            <div>
              <label className="label" htmlFor="district">District</label>
              <input className="input" id="district" name="district" placeholder="Charlottenburg" />
            </div>
            <div>
              <label className="label" htmlFor="phone">Phone</label>
              <input className="input" id="phone" name="phone" />
            </div>
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input className="input" id="email" name="email" type="text" />
            </div>
            <div className="col-span-2">
              <label className="label" htmlFor="websiteUrl">Website URL (leave empty if none)</label>
              <input className="input" id="websiteUrl" name="websiteUrl" placeholder="example.de" />
            </div>
          </div>
          <SubmitButton>Add business</SubmitButton>
        </form>

        <form action={importCsvAction} className="card space-y-2">
          <h2 className="font-semibold">Import CSV</h2>
          <p className="text-xs text-zinc-500">
            Columns understood: name/business, category, district, address, phone, email, website. Optional signal
            hints (rating, review_count, unanswered_review_count, has_active_ads, ...) import as UNVERIFIED and only
            score after live verification or manual confirm.
          </p>
          <textarea className="input h-40 font-mono text-xs" name="csv" placeholder="paste CSV content here" />
          <SubmitButton pendingText="Importing...">Import</SubmitButton>
        </form>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full">
          <thead className="border-b border-zinc-800">
            <tr>
              <th className="th">Business</th>
              <th className="th">Website</th>
              <th className="th">Source</th>
              <th className="th">Status</th>
              <th className="th">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {businesses.length === 0 && (
              <tr><td className="td text-zinc-500" colSpan={5}>Nothing yet. Add or import above.</td></tr>
            )}
            {businesses.map((b) => (
              <tr key={b.id}>
                <td className="td">
                  <Link href={`/businesses/${b.id}`} className="font-medium text-emerald-400 hover:underline">{b.name}</Link>
                  <div className="text-xs text-zinc-500">{b.category} {b.address && `-- ${b.address}`}</div>
                </td>
                <td className="td text-xs text-zinc-400">{b.websiteUrl || <span className="text-zinc-600">none</span>}</td>
                <td className="td text-xs text-zinc-500">{b.source}</td>
                <td className="td">
                  <span className={`badge ${STATUS_BADGE[b.status]}`}>{b.status}</span>
                  {b.disqualifyReason && <div className="mt-1 max-w-xs text-xs text-red-400">{b.disqualifyReason}</div>}
                </td>
                <td className="td">
                  <form action={verifyBusinessAction}>
                    <input type="hidden" name="id" value={b.id} />
                    <SubmitButton className="btn-secondary" pendingText="Verifying live...">
                      {b.status === "new" ? "Verify" : "Re-verify"}
                    </SubmitButton>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
