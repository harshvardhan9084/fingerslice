/** GET /api/ambiguous — the grey-zone queue (open first, then resolved). */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";


export async function GET() {
  const cases = await db.ambiguousCase.findMany({
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 100,
  });
  return NextResponse.json({ cases });
}
