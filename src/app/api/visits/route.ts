/** GET /api/visits — raw per-visit records (signal vectors never merged). */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";


export async function GET(req: Request) {
  const url = new URL(req.url);
  const take = Math.min(Number(url.searchParams.get("limit") ?? 50) || 50, 200);
  const visits = await db.visit.findMany({
    orderBy: { createdAt: "desc" },
    take,
    include: { device: { select: { id: true, webglRenderer: true, timezone: true } } },
  });
  return NextResponse.json({ visits });
}
