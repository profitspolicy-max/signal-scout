import Link from "next/link";
import { getDefaultOperatorId, listLeads } from "@/lib/repo";
import { rescaleTo10 } from "@/lib/report";
import { auditBusinessAction } from "@/app/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, firstParam } from "@/components/Flash";

export const dynamic = "force-dynamic";

export default async function AuditHome({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const operatorId = getDefaultOperatorId();
  const leads = listLeads(operatorId);
  const audited = leads.filter((l) => l.business.status !== "new");
  const notAudited = leads.filter((l) => l.business.status === "new");

  return (
    <div className="space-y-8">
      <Flash ok={firstParam(sp.ok)} error={firstParam(sp.error)} />

      {/* Hero: audit a business */}
      <section className="card">
        <h1 className="text-2xl font-bold">Audit a business</h1>
        <p className="mt-1 text-sm text-zinc-400">
          One click runs the full check: website live or dead, mobile and SSL, review response rate, social links,
          then scores every service 1 to 10 with evidence. Nothing counts as a lead until the safety gates pass.
        </p>
        <form action={auditBusinessAction} className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-6">
          <div className="col-span-2">
            <label className="label">Business name *</label>
            <input className="input" name="name" required maxLength={200} placeholder="Zahnarztpraxis Beispiel" />
          </div>
          <div className="col-span-2">
            <label className="label">Website (leave empty if none known)</label>
            <input className="input" name="websiteUrl" maxLength={300} placeholder="example-praxis.de" />
          </div>
          <div>
            <label className="label">Category</label>
            <input className="input" name="category" maxLength={100} placeholder="dentist" />
          </div>
          <div>
            <label className="label">District</label>
            <input className="input" name="district" maxLength={100} placeholder="Charlottenburg" />
          </div>
          <div className="col-span-2 md:col-span-4">
            <label className="label">Address (helps the alive-check and dedupe)</label>
            <input className="input" name="address" maxLength={300} placeholder="Kantstr. 1, 10623 Berlin" />
          </div>
          <div className="col-span-2 flex items-end">
            <SubmitButton pendingText="Auditing: fetching site, running checks, scoring...">Run Audit</SubmitButton>
          </div>
        </form>
        <p className="mt-3 text-xs text-zinc-500">
          Have a list? <Link href="/businesses" className="text-emerald-400 underline">Import CSV</Link> and audit
          each one from its report page.
        </p>
      </section>

      {/* Recent audits ranked by opportunity */}
      <section>
        <div className="mb-2 flex items-end justify-between">
          <h2 className="text-lg font-semibold">Recent audits, best opportunity first</h2>
          <a href="/api/leads" className="btn-secondary">Export JSON</a>
        </div>
        {audited.length === 0 ? (
          <div className="card text-sm text-zinc-500">No audits yet. Run your first one above.</div>
        ) : (
          <div className="card overflow-x-auto p-0">
            <table className="w-full">
              <thead className="border-b border-zinc-800">
                <tr>
                  <th className="th">Business</th>
                  <th className="th">Top service</th>
                  <th className="th">Score</th>
                  <th className="th">Lead status</th>
                  <th className="th">Pitch (verified data)</th>
                  <th className="th"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {audited.map(({ business, primary }) => (
                  <tr key={business.id}>
                    <td className="td">
                      <span className="font-medium">{business.name}</span>
                      <div className="text-xs text-zinc-500">
                        {[business.category, business.district].filter(Boolean).join(", ")}
                      </div>
                    </td>
                    <td className="td text-sm">{primary ? primary.offerName : <span className="text-zinc-600">no service matched</span>}</td>
                    <td className="td font-mono">
                      {primary ? `${rescaleTo10(primary.score)}/10` : "-"}
                    </td>
                    <td className="td">
                      {business.status === "disqualified" ? (
                        <span className="badge bg-red-950 text-red-300">disqualified</span>
                      ) : primary?.qualified ? (
                        <span className="badge bg-emerald-900 text-emerald-200">qualified lead</span>
                      ) : primary ? (
                        <span className="badge bg-amber-950 text-amber-300">gates open</span>
                      ) : (
                        <span className="badge bg-zinc-800 text-zinc-400">audited</span>
                      )}
                    </td>
                    <td className="td max-w-sm text-xs text-zinc-400">{primary?.pitch || ""}</td>
                    <td className="td">
                      <Link href={`/businesses/${business.id}`} className="text-emerald-400 hover:underline">
                        Open report
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {notAudited.length > 0 && (
          <p className="mt-3 text-sm text-zinc-500">
            {notAudited.length} imported businesses not audited yet:{" "}
            {notAudited.slice(0, 5).map(({ business }, i) => (
              <span key={business.id}>
                {i > 0 && ", "}
                <Link href={`/businesses/${business.id}`} className="text-emerald-400 underline">{business.name}</Link>
              </span>
            ))}
            {notAudited.length > 5 && ` and ${notAudited.length - 5} more`}
          </p>
        )}
      </section>
    </div>
  );
}
