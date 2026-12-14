/**
 * GET /api/accuracy?days=30 — the TRD Section 9 measurement loop, live.
 *
 * Reports both ground-truth methods over a rolling window:
 *   loginCorrelated — Method 2: share of repeat login events that the
 *     system attributed to the user's first-linked device record.
 *   panel           — Method 4: share of later volunteer reports claiming
 *     the same physical machine that land on that machine's first device.
 *
 * A `rate` of null means "not computable yet" — no group has repeat events.
 * Method 3 (ambiguous rate as a leading indicator) lives on /api/stats.
 */

import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { consolidationAccuracy } from "@/lib/accuracy";

export async function GET(req: NextRequest) {
  // Live metric — never serve a build-time snapshot.
  await connection();

  try {
    const daysParam = Number(new URL(req.url).searchParams.get("days") ?? "30");
    const days = Number.isFinite(daysParam) ? Math.min(Math.max(daysParam, 1), 365) : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [links, reports] = await Promise.all([
      db.userLink.findMany({
        where: { createdAt: { gte: since } },
        orderBy: { createdAt: "asc" },
        select: { userId: true, deviceId: true, createdAt: true },
      }),
      db.panelReport.findMany({
        where: { createdAt: { gte: since } },
        orderBy: { createdAt: "asc" },
        select: {
          machineLabel: true,
          deviceId: true,
          createdAt: true,
          scenario: true,
          browserFamily: true,
          osFamily: true,
        },
      }),
    ]);

    const loginCorrelated = consolidationAccuracy(
      links.map((l) => ({ key: l.userId, deviceId: l.deviceId, at: l.createdAt })),
    );

    const panel = consolidationAccuracy(
      reports
        .filter((r) => r.deviceId)
        .map((r) => ({ key: r.machineLabel, deviceId: r.deviceId as string, at: r.createdAt })),
    );

    return NextResponse.json({
      windowDays: days,
      loginCorrelated: {
        ...loginCorrelated,
        // TRD §9 honesty note: this metric only covers users who log in;
        // fully anonymous traffic has no ground truth to validate against.
        caveat:
          "covers only logins in the window; anonymous traffic that never logs in cannot be validated",
      },
      panel: {
        ...panel,
        machines: new Set(reports.map((r) => r.machineLabel)).size,
        reports: reports.length,
      },
    });
  } catch (err) {
    console.error("[accuracy]", err);
    return NextResponse.json({ error: "accuracy computation failed" }, { status: 500 });
  }
}
