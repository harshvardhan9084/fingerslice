/**
 * POST /api/ambiguous/[id]/resolve — manual grey-zone resolution.
 *
 * Resolving a case is what converts ambiguity into a labeled training
 * example (TRD Section 11): merge -> (visit, device, same_device: true),
 * new -> same_device: false against every candidate. Two actions:
 *   { action: "merge", deviceId? } — attach the visit to a device
 *     (defaults to the highest-scoring candidate) and fold the raw vector
 *     into the canonical record.
 *   { action: "new" } — the visit was genuinely a different device: create
 *     a canonical record from the stored raw vector.
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  createDeviceRecord,
  mergeVectorIntoDevice,
} from "@/lib/matching/pipeline";
import type { IdentifyContext, SignalVector } from "@/lib/matching/types";


interface CandidateJson {
  deviceId: string;
  score: number;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as {
    action?: "merge" | "new";
    deviceId?: string;
  } | null;
  if (!body || (body.action !== "merge" && body.action !== "new")) {
    return NextResponse.json({ error: "action must be 'merge' or 'new'" }, { status: 400 });
  }

  const kase = await db.ambiguousCase.findUnique({ where: { id } });
  if (!kase) return NextResponse.json({ error: "case not found" }, { status: 404 });
  if (kase.status !== "open") {
    return NextResponse.json({ error: `case already resolved as ${kase.status}` }, { status: 409 });
  }

  let vector: SignalVector;
  try {
    vector = JSON.parse(kase.raw) as SignalVector;
  } catch {
    return NextResponse.json({ error: "corrupt raw vector on case" }, { status: 500 });
  }

  // Resolution happens after the fact: re-derive the visit's UA family from
  // its visit record (raw vectors do not carry it).
  const visit = await db.visit.findUnique({ where: { id: kase.visitId } });

  if (body.action === "merge") {
    const candidates = safeParseCandidates(kase.candidateScores);
    const targetId =
      body.deviceId && candidates.some((c) => c.deviceId === body.deviceId)
        ? body.deviceId
        : candidates.sort((a, b) => b.score - a.score)[0]?.deviceId;
    if (!targetId) {
      return NextResponse.json({ error: "no candidates to merge into" }, { status: 422 });
    }
    const ctx: IdentifyContext = {
      uaFamily: visit?.uaFamily ?? "",
      uaFull: visit?.uaFull ?? "",
      ipSubnetHash: visit?.ipHash ?? null,
      cookieId: null,
    };
    await db.device.update({
      where: { id: targetId },
      data: { visitCount: { increment: 1 } },
    });
    await mergeVectorIntoDevice(db, targetId, vector, ctx);
    await db.visit.update({
      where: { id: kase.visitId },
      data: { deviceId: targetId, matchedDeviceId: targetId },
    });
    const updated = await db.ambiguousCase.update({
      where: { id },
      data: {
        status: "merged",
        chosenDeviceId: targetId,
        resolvedAt: new Date(),
        note: body.deviceId ? "manual merge" : "merged into top candidate",
      },
    });
    return NextResponse.json({ case: updated, deviceId: targetId });
  }

  // action === "new"
  const ctx: IdentifyContext = {
    uaFamily: visit?.uaFamily ?? "",
    uaFull: visit?.uaFull ?? "",
    ipSubnetHash: visit?.ipHash ?? null,
    cookieId: null,
  };
  const device = await createDeviceRecord(db, vector, ctx, new Date());
  await db.visit.update({
    where: { id: kase.visitId },
    data: { deviceId: device.id, matchedDeviceId: device.id },
  });
  const updated = await db.ambiguousCase.update({
    where: { id },
    data: {
      status: "new_device",
      chosenDeviceId: device.id,
      resolvedAt: new Date(),
      note: "promoted to a new device",
    },
  });
  return NextResponse.json({ case: updated, deviceId: device.id });
}

function safeParseCandidates(json: string): CandidateJson[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v)
      ? v.filter(
          (c): c is CandidateJson =>
            c && typeof c.deviceId === "string" && typeof c.score === "number",
        )
      : [];
  } catch {
    return [];
  }
}
