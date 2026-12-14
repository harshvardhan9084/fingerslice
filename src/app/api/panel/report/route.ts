/**
 * POST /api/panel/report — TRD Section 9 Method 4, the volunteer device
 * panel (the primary accuracy method until real logged-in traffic exists).
 *
 * A volunteer visits /panel under a scenario (normal, incognito, second
 * browser, cleared storage), states which of their machines this is, and
 * this endpoint stores the system's own attribution of that same visit next
 * to the self-report. /api/accuracy groups reports by machineLabel and
 * reports the share of later reports that land on the machine's first
 * device — the panel match rate the TRD sets an >= 85% target on.
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

const SCENARIOS = ["normal", "incognito", "second-browser", "cleared-storage"] as const;
const DEVICE_CLASSES = ["laptop", "desktop", "phone", "tablet"] as const;

function clean(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v ? v.slice(0, max) : null;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
    }

    const visitId = clean(body.visitId, 64);
    const deviceId = clean(body.deviceId, 64);
    const machineLabel = clean(body.machineLabel, 80);
    const scenario = clean(body.scenario, 40);
    const deviceClass = clean(body.deviceClass, 20);
    const osFamily = clean(body.osFamily, 60);
    const browserFamily = clean(body.browserFamily, 60);
    const volunteerCode = clean(body.volunteerCode, 80);
    const notes = clean(body.notes, 500);

    const problems: string[] = [];
    if (!machineLabel) problems.push("machineLabel is required");
    if (!scenario || !SCENARIOS.includes(scenario as (typeof SCENARIOS)[number])) {
      problems.push(`scenario must be one of: ${SCENARIOS.join(", ")}`);
    }
    if (!deviceClass || !DEVICE_CLASSES.includes(deviceClass as (typeof DEVICE_CLASSES)[number])) {
      problems.push(`deviceClass must be one of: ${DEVICE_CLASSES.join(", ")}`);
    }
    if (!osFamily) problems.push("osFamily is required");
    if (!browserFamily) problems.push("browserFamily is required");
    if (problems.length > 0) {
      return NextResponse.json({ error: problems.join("; ") }, { status: 400 });
    }

    if (visitId) {
      const visit = await db.visit.findUnique({ where: { id: visitId } });
      if (!visit) {
        return NextResponse.json({ error: "visitId not found" }, { status: 404 });
      }
    }

    const report = await db.panelReport.create({
      data: {
        visitId: visitId ?? "",
        deviceId,
        volunteerCode,
        machineLabel: machineLabel as string,
        scenario: scenario as string,
        deviceClass: deviceClass as string,
        osFamily: osFamily as string,
        browserFamily: browserFamily as string,
        notes,
      },
    });

    return NextResponse.json({
      report: {
        id: report.id,
        machineLabel: report.machineLabel,
        scenario: report.scenario,
        deviceId: report.deviceId,
      },
    });
  } catch (err) {
    console.error("[panel/report]", err);
    return NextResponse.json({ error: "report failed" }, { status: 500 });
  }
}
