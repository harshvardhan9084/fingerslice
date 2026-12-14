/**
 * fingerslice — the identify pipeline (TRD Section 4 + Section 6).
 *
 *   normalize vector -> bucket candidates -> weighted similarity scoring
 *   -> three-way threshold -> drift-tolerant persistence
 *
 * The pipeline never merges raw vectors: every visit stores its complete raw
 * signal vector (Visit.raw) so old data can be re-scored when weights change
 * or an ML layer arrives (Section 11).
 */

import type { PrismaClient } from "@/generated/prisma/client";
import type {
  CandidateScore,
  CanonicalVector,
  Decision,
  IdentifyContext,
  SignalScore,
  SignalVector,
} from "./types";
import {
  combine,
  driftedSignalNames,
  ipPenalty,
  scoreSignals,
  timezonePenalty,
} from "./similarity";
import { BUCKETING, THRESHOLDS } from "./weights";
import { maybePrune } from "../retention";
/** Pick a PrismaClient type without importing the client at module scope of the pipeline (kept DI-friendly for tests). */
type DB = PrismaClient;

export interface DeviceRow {
  id: string;
  webglVendor: string | null;
  webglRenderer: string | null;
  webglParams: string | null;
  canvas: string | null;
  canvasNoise: boolean;
  audio: string | null;
  audioNoise: boolean;
  fonts: string | null;
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
  screenWidth: number | null;
  screenHeight: number | null;
  screenDepth: number | null;
  pixelRatio: number | null;
  timezone: string | null;
  languages: string | null;
  platform: string | null;
  touchPoints: number | null;
  ipHash: string | null;
  uaFamilies: string;
  cookieIds: string;
  privacyHardened: boolean;
}

export function deviceRowToCanonical(row: DeviceRow): CanonicalVector {
  return {
    webglVendor: row.webglVendor,
    webglRenderer: row.webglRenderer,
    webglParams: row.webglParams,
    canvas: row.canvas,
    canvasNoise: row.canvasNoise,
    audio: row.audio,
    audioNoise: row.audioNoise,
    fonts: safeParseArray(row.fonts),
    hardwareConcurrency: row.hardwareConcurrency,
    deviceMemory: row.deviceMemory,
    screenWidth: row.screenWidth,
    screenHeight: row.screenHeight,
    screenDepth: row.screenDepth,
    pixelRatio: row.pixelRatio,
    timezone: row.timezone,
    languages: row.languages,
    platform: row.platform,
    touchPoints: row.touchPoints,
    uaFamilies: safeParseArray(row.uaFamilies),
    ipHash: row.ipHash,
  };
}

function safeParseArray(json: string | null): string[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * Step 3 — candidate bucketing. Compare against a cheap, high-stability
 * bucket key instead of the whole table: WebGL renderer string is the primary
 * key (Section 6); the Phase 0 cookie id is a secondary bucket (it is ground
 * truth for "same browser instance" and costs one index lookup); when neither
 * is available we fall back to the most recent devices inside the window.
 */
export async function findCandidateDevices(
  db: DB,
  vector: SignalVector,
  ctx: IdentifyContext,
): Promise<{ devices: DeviceRow[]; bucketKey: string }> {
  const windowStart = new Date(Date.now() - BUCKETING.candidateWindowDays * 86_400_000);
  const baseWhere = { lastSeen: { gte: windowStart } };

  if (ctx.cookieId) {
    // Devices that ever carried this storage id: contains-check on the JSON column.
    const rows = await db.device.findMany({
      where: { ...baseWhere, cookieIds: { contains: ctx.cookieId } },
      orderBy: { lastSeen: "desc" },
      take: BUCKETING.maxCandidates,
    });
    if (rows.length > 0) return { devices: rows, bucketKey: `cookie:${ctx.cookieId}` };
  }

  const renderer = vector.webgl?.renderer;
  if (renderer) {
    const rows = await db.device.findMany({
      where: { ...baseWhere, webglRenderer: renderer },
      orderBy: { lastSeen: "desc" },
      take: BUCKETING.maxCandidates,
    });
    if (rows.length > 0) return { devices: rows, bucketKey: `webgl:${renderer}` };
  }

  const rows = await db.device.findMany({
    where: baseWhere,
    orderBy: { lastSeen: "desc" },
    take: BUCKETING.maxCandidates,
  });
  return { devices: rows, bucketKey: "recent-fallback" };
}

/** Steps 1-4 — score one candidate device against the incoming vector. */
export function scoreCandidate(
  vector: SignalVector,
  row: DeviceRow,
  ctx: IdentifyContext,
): CandidateScore {
  const stored = deviceRowToCanonical(row);
  const scores = scoreSignals(vector, stored, ctx.uaFamily);
  const { normalized } = combine(scores);
  const penalty = timezonePenalty(vector, stored) * ipPenalty(ctx.ipSubnetHash, stored);
  const final = normalized * penalty;
  return { deviceId: row.id, score: Math.round(final * 10000) / 10000, breakdown: scores };
}

export interface IdentifyOutcome {
  decision: Decision;
  deviceId: string | null;
  score: number | null;
  candidates: CandidateScore[];
  winningBreakdown: SignalScore[] | null;
  driftedSignals: string[];
  bucketKey: string;
  ambiguousCaseId: string | null;
  visitId: string;
}

/**
 * Full identify flow for one visit. Persists: Visit (raw vector + decision),
 * Device (create on "new", drift-update on "matched"), AmbiguousCase (grey
 * zone). Returns everything the API/UI needs to explain the decision.
 */
export async function identify(
  db: DB,
  vector: SignalVector,
  ctx: IdentifyContext,
): Promise<IdentifyOutcome> {
  // Retention enforcement (TRD Section 8): at most one hourly fire-and-forget
  // sweep of expired visits/cases/devices. Never blocks or fails the request.
  maybePrune();

  const { devices, bucketKey } = await findCandidateDevices(db, vector, ctx);
  const scored = devices
    .map((d) => scoreCandidate(vector, d, ctx))
    .sort((a, b) => b.score - a.score);

  const best = scored[0] ?? null;
  const now = new Date();

  // Nothing to compare against, or confidently new (Step 4, outcome 2).
  if (!best || best.score <= THRESHOLDS.new) {
    const device = await createDevice(db, vector, ctx, now);
    const visit = await db.visit.create({
      data: {
        deviceId: device.id,
        raw: JSON.stringify(vector),
        ipHash: ctx.ipSubnetHash,
        uaFamily: ctx.uaFamily,
        uaFull: ctx.uaFull,
        bucketKey,
        score: best?.score ?? null,
        decision: "new",
        matchedDeviceId: device.id,
        candidates: JSON.stringify(scored),
      },
    });
    return {
      decision: "new",
      deviceId: device.id,
      score: best?.score ?? null,
      candidates: scored,
      winningBreakdown: best?.breakdown ?? null,
      driftedSignals: [],
      bucketKey,
      ambiguousCaseId: null,
      visitId: visit.id,
    };
  }

  // Confident match (Step 4, outcome 1) — apply drift tolerance (Step 5).
  if (best.score >= THRESHOLDS.match) {
    const drifted = driftedSignalNames(best.breakdown);
    const driftAllowed = drifted.length <= THRESHOLDS.maxDriftedSignals;
    await updateMatchedDevice(db, best.deviceId, vector, ctx, driftAllowed ? drifted : []);
    const visit = await db.visit.create({
      data: {
        deviceId: best.deviceId,
        raw: JSON.stringify(vector),
        ipHash: ctx.ipSubnetHash,
        uaFamily: ctx.uaFamily,
        uaFull: ctx.uaFull,
        bucketKey,
        score: best.score,
        decision: "matched",
        matchedDeviceId: best.deviceId,
        candidates: JSON.stringify(scored),
        breakdown: JSON.stringify(best.breakdown),
        driftedSignals: JSON.stringify(driftAllowed ? drifted : []),
      },
    });
    return {
      decision: "matched",
      deviceId: best.deviceId,
      score: best.score,
      candidates: scored,
      winningBreakdown: best.breakdown,
      driftedSignals: driftAllowed ? drifted : [],
      bucketKey,
      ambiguousCaseId: null,
      visitId: visit.id,
    };
  }

  // Ambiguous grey zone (Step 4, outcome 3) — logged, not forced.
  const visit = await db.visit.create({
    data: {
      raw: JSON.stringify(vector),
      ipHash: ctx.ipSubnetHash,
      uaFamily: ctx.uaFamily,
      uaFull: ctx.uaFull,
      bucketKey,
      score: best.score,
      decision: "ambiguous",
      candidates: JSON.stringify(scored),
      breakdown: JSON.stringify(best.breakdown),
    },
  });
  const ambiguous = await db.ambiguousCase.create({
    data: {
      visitId: visit.id,
      raw: JSON.stringify(vector),
      candidateScores: JSON.stringify(
        scored.map((c) => ({ deviceId: c.deviceId, score: c.score })),
      ),
    },
  });
  return {
    decision: "ambiguous",
    deviceId: null,
    score: best.score,
    candidates: scored,
    winningBreakdown: best.breakdown,
    driftedSignals: [],
    bucketKey,
    ambiguousCaseId: ambiguous.id,
    visitId: visit.id,
  };
}

/** Create a canonical Device record from a raw vector. Exported for the ambiguous-queue resolver. */
export async function createDeviceRecord(
  db: DB,
  vector: SignalVector,
  ctx: IdentifyContext,
  now: Date,
) {
  const hardened = Boolean(vector.canvas?.noise || vector.audio?.noise);
  return db.device.create({
    data: {
      webglVendor: vector.webgl?.vendor ?? null,
      webglRenderer: vector.webgl?.renderer ?? null,
      webglParams: vector.webgl?.paramsHash ?? null,
      canvas: vector.canvas?.hash ?? null,
      canvasNoise: Boolean(vector.canvas?.noise),
      audio: vector.audio?.hash ?? null,
      audioNoise: Boolean(vector.audio?.noise),
      fonts: JSON.stringify(vector.fonts ?? []),
      hardwareConcurrency: vector.hardware?.concurrency ?? null,
      deviceMemory: vector.hardware?.deviceMemory ?? null,
      screenWidth: vector.screen?.width ?? null,
      screenHeight: vector.screen?.height ?? null,
      screenDepth: vector.screen?.depth ?? null,
      pixelRatio: vector.screen?.pixelRatio ?? null,
      timezone: vector.timezone,
      languages: vector.languages,
      platform: vector.platform,
      touchPoints: vector.touchPoints,
      ipHash: ctx.ipSubnetHash,
      uaFamilies: JSON.stringify([ctx.uaFamily]),
      cookieIds: JSON.stringify(ctx.cookieId ? [ctx.cookieId] : []),
      privacyHardened: hardened,
      firstSeen: now,
      lastSeen: now,
      visitCount: 1,
    },
  });
}

async function createDevice(
  db: DB,
  vector: SignalVector,
  ctx: IdentifyContext,
  now: Date,
) {
  return createDeviceRecord(db, vector, ctx, now);
}

/**
 * Merge a resolved/visited vector into the canonical record (used by drift
 * tolerance AND by the ambiguous-queue resolver). Volatile signals always
 * refresh; noise-free canvas/audio refresh; provided drifted keys overwrite
 * their canonical fields; UA-family and cookie-id bookkeeping is merged.
 */
export async function mergeVectorIntoDevice(
  db: DB,
  deviceId: string,
  vector: SignalVector,
  ctx: IdentifyContext,
  drifted: string[] = [],
) {
  const row = await db.device.findUnique({ where: { id: deviceId } });
  if (!row) return;
  const data: Record<string, unknown> = {
    lastSeen: new Date(),
    ipHash: ctx.ipSubnetHash,
    timezone: vector.timezone,
    languages: vector.languages,
  };

  if (vector.canvas?.hash && !vector.canvas.noise) data.canvas = vector.canvas.hash;
  if (vector.audio?.hash && !vector.audio.noise) data.audio = vector.audio.hash;

  for (const key of drifted) {
    if (key === "webgl" && vector.webgl) {
      data.webglVendor = vector.webgl.vendor;
      data.webglRenderer = vector.webgl.renderer;
      data.webglParams = vector.webgl.paramsHash;
    } else if (key === "fonts" && vector.fonts) {
      data.fonts = JSON.stringify(vector.fonts);
    } else if (key === "hardware" && vector.hardware) {
      data.hardwareConcurrency = vector.hardware.concurrency;
      if (vector.hardware.deviceMemory != null) data.deviceMemory = vector.hardware.deviceMemory;
    } else if (key === "screen" && vector.screen) {
      data.screenWidth = vector.screen.width;
      data.screenHeight = vector.screen.height;
      data.screenDepth = vector.screen.depth;
      data.pixelRatio = vector.screen.pixelRatio;
    }
  }

  // Merge UA family + cookie id bookkeeping.
  const families = new Set(safeParseArray(row.uaFamilies));
  if (ctx.uaFamily) families.add(ctx.uaFamily);
  data.uaFamilies = JSON.stringify([...families]);
  const cookies = new Set(safeParseArray(row.cookieIds));
  if (ctx.cookieId) cookies.add(ctx.cookieId);
  data.cookieIds = JSON.stringify([...cookies]);

  await db.device.update({ where: { id: deviceId }, data });
}

/**
 * Step 5 — drift tolerance. A confident match with at most maxDriftedSignals
 * differing scored signals UPDATES the canonical vector to the incoming
 * values (a font got installed, a driver changed) instead of forking a new
 * device. Volatile signals (timezone, IP) always refresh.
 */
async function updateMatchedDevice(
  db: DB,
  deviceId: string,
  vector: SignalVector,
  ctx: IdentifyContext,
  drifted: string[],
) {
  await db.device.update({
    where: { id: deviceId },
    data: { visitCount: { increment: 1 } },
  });
  await mergeVectorIntoDevice(db, deviceId, vector, ctx, drifted);
}
