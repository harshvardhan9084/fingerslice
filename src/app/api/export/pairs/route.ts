/**
 * GET /api/export/pairs — labeled training pairs, JSONL (TRD Section 11).
 *
 * The TRD's definition of "ML-ready": labeled (visit A, visit B,
 * same_device) pairs produced as a side effect of normal operation. Three
 * sources feed this export:
 *
 *   ambiguous — every resolved grey-zone case: merge = same_device true
 *     against the chosen device, new = false against every candidate.
 *   login     — Method 2 links: later logins by the same user either land
 *     on the user's first-linked device (true) or fork a record (false).
 *   panel     — Method 4 self-reports: same machineLabel, judged the same
 *     way against the machine's first-reported device.
 *
 * Vector A and B carry the raw signal vectors (never pre-merged hashes —
 * §11: "a model needs the individual features"). One JSON object per line.
 */

import { NextResponse } from "next/server";
import { connection } from "next/server";
import { db } from "@/lib/db";
import type { SignalVector } from "@/lib/matching/types";

interface PairLine {
  source: "ambiguous" | "login" | "panel";
  sameDevice: boolean;
  /** For ambiguous pairs this is the visit id; for login/panel pairs both are device ids. */
  idA: string;
  idB: string;
  meta: Record<string, string | null>;
  vectors: { a: SignalVector; b: SignalVector } | null;
}

function parseVector(raw: string | null | undefined): SignalVector | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as SignalVector;
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

export async function GET() {
  await connection();

  try {
    const lines: string[] = [];
    const push = (p: PairLine) => lines.push(JSON.stringify(p));

    // Representative raw vector for a device: its earliest visit. The first
    // impression is the cleanest anchor — later visits may have absorbed
    // drift updates into the canonical record, but Visit.raw is immutable.
    const repCache = new Map<string, SignalVector | null>();
    async function representativeVector(deviceId: string): Promise<SignalVector | null> {
      if (repCache.has(deviceId)) return repCache.get(deviceId)!;
      const visit = await db.visit.findFirst({
        where: { deviceId },
        orderBy: { createdAt: "asc" },
        select: { raw: true },
      });
      const vec = parseVector(visit?.raw);
      repCache.set(deviceId, vec);
      return vec;
    }

    // 1. Resolved ambiguous cases.
    const cases = await db.ambiguousCase.findMany({
      where: { status: { not: "open" } },
      orderBy: { createdAt: "asc" },
    });
    for (const kase of cases) {
      const a = parseVector(kase.raw);
      if (!a || !kase.chosenDeviceId) continue;
      if (kase.status === "merged") {
        const b = await representativeVector(kase.chosenDeviceId);
        push({
          source: "ambiguous",
          sameDevice: true,
          idA: kase.visitId,
          idB: kase.chosenDeviceId,
          meta: { note: kase.note ?? null, resolvedAt: kase.resolvedAt?.toISOString() ?? null },
          vectors: b ? { a, b } : null,
        });
      } else {
        // Declared a new device: same_device = false against every candidate
        // that was scored but not chosen.
        const candidates = safeParseCandidates(kase.candidateScores);
        for (const c of candidates) {
          if (c.deviceId === kase.chosenDeviceId) continue;
          const b = await representativeVector(c.deviceId);
          if (!b) continue;
          push({
            source: "ambiguous",
            sameDevice: false,
            idA: kase.visitId,
            idB: c.deviceId,
            meta: { score: String(c.score), resolvedAt: kase.resolvedAt?.toISOString() ?? null },
            vectors: { a, b },
          });
        }
      }
    }

    // 2. Login-correlated links (Method 2).
    const links = await db.userLink.findMany({ orderBy: { createdAt: "asc" } });
    const byUser = groupBy(links, (l) => l.userId);
    for (const [userId, group] of byUser) {
      if (group.length < 2) continue;
      const sorted = [...group].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const anchor = sorted[0];
      const anchorVec = await representativeVector(anchor.deviceId);
      if (!anchorVec) continue;
      for (const l of sorted.slice(1)) {
        const b = await representativeVector(l.deviceId);
        if (!b) continue;
        push({
          source: "login",
          sameDevice: l.deviceId === anchor.deviceId,
          idA: anchor.deviceId,
          idB: l.deviceId,
          meta: { userId, linkedAt: l.createdAt.toISOString() },
          vectors: { a: anchorVec, b },
        });
      }
    }

    // 3. Volunteer panel reports (Method 4).
    const reports = await db.panelReport.findMany({ orderBy: { createdAt: "asc" } });
    const byMachine = groupBy(reports, (r) => r.machineLabel);
    for (const [machine, group] of byMachine) {
      if (group.length < 2) continue;
      const sorted = [...group].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const anchor = sorted[0];
      if (!anchor.deviceId) continue;
      const anchorVec = await representativeVector(anchor.deviceId);
      if (!anchorVec) continue;
      for (const r of sorted.slice(1)) {
        if (!r.deviceId) continue;
        const b = await representativeVector(r.deviceId);
        if (!b) continue;
        push({
          source: "panel",
          sameDevice: r.deviceId === anchor.deviceId,
          idA: anchor.deviceId,
          idB: r.deviceId,
          meta: {
            machine,
            scenario: r.scenario,
            browser: r.browserFamily,
            os: r.osFamily,
            reportedAt: r.createdAt.toISOString(),
          },
          vectors: { a: anchorVec, b },
        });
      }
    }

    return new NextResponse(lines.join("\n") + (lines.length > 0 ? "\n" : ""), {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[export/pairs]", err);
    return NextResponse.json({ error: "export failed" }, { status: 500 });
  }
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k) ?? [];
    list.push(item);
    map.set(k, list);
  }
  return map;
}

function safeParseCandidates(json: string): Array<{ deviceId: string; score: number }> {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v)
      ? v.filter(
          (c): c is { deviceId: string; score: number } =>
            c && typeof c.deviceId === "string" && typeof c.score === "number",
        )
      : [];
  } catch {
    return [];
  }
}
