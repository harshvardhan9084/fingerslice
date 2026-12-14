/** GET /api/devices — canonical device records, most recently seen first. */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";


export async function GET(req: Request) {
  const url = new URL(req.url);
  const take = Math.min(Number(url.searchParams.get("limit") ?? 100) || 100, 500);
  const devices = await db.device.findMany({
    orderBy: { lastSeen: "desc" },
    take,
    include: { visits: { orderBy: { createdAt: "desc" }, take: 1, select: { decision: true, score: true } } },
  });
  return NextResponse.json({ devices });
}
