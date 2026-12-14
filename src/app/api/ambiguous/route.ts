/** GET /api/ambiguous — the grey-zone queue (open first, then resolved). */

import { NextResponse } from "next/server";
import { connection } from "next/server";
import { db } from "@/lib/db";


export async function GET() {
  // Live queue — never serve a build-time snapshot (same class of bug as
  // /api/stats: a zero-argument GET is otherwise prerendered as static).
  await connection();
  const cases = await db.ambiguousCase.findMany({
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 100,
  });
  return NextResponse.json({ cases });
}
