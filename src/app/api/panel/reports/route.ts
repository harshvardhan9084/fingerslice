/**
 * GET /api/panel/reports — recent volunteer panel reports for the dashboard.
 */

import { NextResponse } from "next/server";
import { connection } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  await connection();
  try {
    const reports = await db.panelReport.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return NextResponse.json({ reports });
  } catch (err) {
    console.error("[panel/reports]", err);
    return NextResponse.json({ error: "query failed" }, { status: 500 });
  }
}
