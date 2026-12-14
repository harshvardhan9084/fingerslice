/**
 * GET /api/stats — health metrics (TRD Section 9).
 *
 * matchRate and ambiguousRate are the two continuous signals this system
 * exposes until login-correlated validation (Method 2) or a volunteer panel
 * (Method 4) provides real ground truth. A rising ambiguousRate is the
 * leading indicator that weights are drifting out of calibration.
 */

import { NextResponse } from "next/server";
import { connection } from "next/server";
import { db } from "@/lib/db";


export async function GET() {
  // Opt out of static prerendering (cacheComponents mode): metrics are live,
  // and next build would otherwise freeze the empty-DB snapshot as zeros.
  await connection();

  const [totalDevices, totalVisits, decisions, openAmbiguous] = await Promise.all([
    db.device.count(),
    db.visit.count(),
    db.visit.groupBy({ by: ["decision"], _count: { decision: true } }),
    db.ambiguousCase.count({ where: { status: "open" } }),
  ]);

  const counts = { matched: 0, new: 0, ambiguous: 0 };
  for (const d of decisions) {
    if (d.decision === "matched") counts.matched = d._count.decision;
    else if (d.decision === "new") counts.new = d._count.decision;
    else if (d.decision === "ambiguous") counts.ambiguous = d._count.decision;
  }

  const decided = counts.matched + counts.new;
  const ambiguousRate = totalVisits > 0 ? counts.ambiguous / totalVisits : 0;
  const matchRate = decided > 0 ? counts.matched / decided : 0;

  return NextResponse.json({
    totalDevices,
    totalVisits,
    decisions: counts,
    openAmbiguous,
    ambiguousRate: Math.round(ambiguousRate * 1000) / 10,
    matchRate: Math.round(matchRate * 1000) / 10,
  });
}
