import { NextResponse } from "next/server";
import { getDefaultOperatorId, listLeads } from "@/lib/repo";

// JSON export of the ranked, fully qualified leads table.
// Protected by the same middleware token gate as the UI.
export async function GET() {
  const leads = listLeads(getDefaultOperatorId())
    .filter((l) => l.primary?.qualified)
    .map(({ business, primary, secondary }) => ({
      name: business.name,
      category: business.category,
      address: business.address,
      phone: business.phone,
      email: business.email,
      website: business.websiteUrl,
      offer: primary!.offerName,
      score: primary!.score,
      pitch: primary!.pitch,
      upsell: secondary ? { offer: secondary.offerName, score: secondary.score } : null,
      provenance: primary!.breakdown.filter((b) => b.hit).map((b) => b.reason),
    }));
  return NextResponse.json({ generatedAt: new Date().toISOString(), count: leads.length, leads });
}
