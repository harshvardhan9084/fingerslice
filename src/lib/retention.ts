/**
 * Data-retention enforcement (TRD Section 8).
 *
 * Raw per-visit signal vectors are the most sensitive data the system holds,
 * so they must not live forever. The default window is 13 months (~396 days,
 * TRD Section 8 / Section 12 resolution), overridable with
 * FINGERSLICE_RETENTION_DAYS (clamped to 30..3650).
 *
 * Enforcement runs two ways:
 *  - lazily, at most once per hour, from the identify pipeline (maybePrune)
 *  - on demand, via `npm run prune` (scripts/prune-retention.ts)
 *
 * Order matters: expired visits and ambiguous cases are deleted BEFORE
 * expired devices, and device deletion cascades via the schema's
 * onDelete: SetNull for surviving visits' device references.
 */

import { db } from "./db";

export const DEFAULT_RETENTION_DAYS = 396;

export function retentionDays(): number {
  const raw = Number(process.env.FINGERSLICE_RETENTION_DAYS);
  if (!Number.isFinite(raw) || raw < 30 || raw > 3650) return DEFAULT_RETENTION_DAYS;
  return Math.floor(raw);
}

export interface PruneResult {
  visits: number;
  ambiguous: number;
  devices: number;
  cutoff: Date;
}

export async function pruneExpiredData(days: number = retentionDays()): Promise<PruneResult> {
  const cutoff = new Date(Date.now() - days * 86_400_000);
  const visits = await db.visit.deleteMany({ where: { createdAt: { lt: cutoff } } });
  const ambiguous = await db.ambiguousCase.deleteMany({ where: { createdAt: { lt: cutoff } } });
  const devices = await db.device.deleteMany({ where: { lastSeen: { lt: cutoff } } });
  return { visits: visits.count, ambiguous: ambiguous.count, devices: devices.count, cutoff };
}

const HOUR = 3_600_000;
let lastPruneAt = 0;

/**
 * Fire-and-forget hourly sweep from the identify pipeline. Never blocks a
 * request and never breaks identification: failures reset the throttle so
 * the next visit retries.
 */
export function maybePrune(): void {
  const now = Date.now();
  if (now - lastPruneAt < HOUR) return;
  lastPruneAt = now;
  pruneExpiredData().catch(() => {
    lastPruneAt = 0;
  });
}
