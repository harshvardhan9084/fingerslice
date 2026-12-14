/**
 * Accuracy measurement (PRD/TRD Section 9) — pure, unit-tested computation.
 *
 * The TRD's problem: "you have no ground truth. You have to construct proxy
 * measurements." Two ground-truth sources share one shape:
 *
 *   Method 2 (login-correlated): each row is a login event (userId, deviceId).
 *   When the same userId appears again — from another browser or after
 *   clearing storage — the system should attribute it to the SAME device
 *   record it attributed the user's first login to.
 *
 *   Method 4 (volunteer panel): each row is a self-report (machineLabel,
 *   deviceId). Later reports claiming the same physical machine should land
 *   on the machine's first device record.
 *
 * Operationally this is one computation, defined here once:
 * within each group, the first event's device is the ground-truth anchor;
 * every later event is "correct" iff the system mapped it to that device.
 * The group rate is correct / counted. Events in groups with a single
 * member carry no information (nothing to compare against) and are excluded,
 * as the TRD warns these methods only mean something with repeat visits.
 */

export interface AttributionEvent {
  /** Grouping key: userId (Method 2) or machineLabel (Method 4). */
  key: string;
  /** Device record the system attributed this event to. */
  deviceId: string;
  /** When the event happened (used to pick the earliest event as anchor). */
  at: Date;
}

export interface ConsolidationResult {
  /** Keys with enough events (>1) to judge the system on. */
  groups: number;
  /** Events judged (events in computable groups beyond each group's first). */
  events: number;
  /** Of those, events mapped to the group's anchor device. */
  correct: number;
  /** correct / events — null while nothing is computable yet. */
  rate: number | null;
}

export function consolidationAccuracy(events: AttributionEvent[]): ConsolidationResult {
  const byKey = new Map<string, AttributionEvent[]>();
  for (const e of events) {
    if (!e.key || !e.deviceId) continue;
    const list = byKey.get(e.key) ?? [];
    list.push(e);
    byKey.set(e.key, list);
  }

  let groups = 0;
  let counted = 0;
  let correct = 0;

  for (const list of byKey.values()) {
    if (list.length < 2) continue;
    groups += 1;
    // Earliest event anchors the group's ground truth.
    const sorted = [...list].sort((a, b) => a.at.getTime() - b.at.getTime());
    const anchor = sorted[0].deviceId;
    for (const e of sorted.slice(1)) {
      counted += 1;
      if (e.deviceId === anchor) correct += 1;
    }
  }

  return {
    groups,
    events: counted,
    correct,
    rate: counted > 0 ? Math.round((correct / counted) * 10000) / 10000 : null,
  };
}
