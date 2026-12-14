/**
 * fingerslice — the tunable heart of the matcher.
 *
 * These are the TRD Section 4 Step 2 starting weights: a reasoned starting
 * point, not derived constants. Retune them against measured accuracy
 * (TRD Section 9) in Phase 6 — that is the intended workflow, not a hack.
 *
 * Weight rationale = stability x cross-browser stability x entropy:
 *  - webgl 0.25   — reports the actual GPU; the most cross-browser-stable signal
 *  - audio 0.20   — sound hardware/driver dependent, browser-independent
 *  - canvas 0.15  — high stability but only partial cross-browser stability,
 *                   so it is CONDITIONAL (skipped across browser families)
 *  - fonts 0.12   — medium stability; scored as set similarity, never exact
 *  - hardware 0.10 — low entropy alone, sharpens a match in combination
 *  - screen 0.08  — stable but low entropy (millions share 1920x1080)
 */

export const WEIGHTS = {
  webgl: 0.25,
  audio: 0.2,
  canvas: 0.15,
  fonts: 0.12,
  hardware: 0.1,
  screen: 0.08,
} as const;

/**
 * Penalty-only volatile signals (Section 4 Step 2). They never contribute
 * positively: timezone and IP subnet both change legitimately (travel, VPN,
 * DHCP), so they only multiply the total score DOWN when they mismatch.
 */
export const PENALTY_MULTIPLIERS = {
  timezone: 0.95,
  ipSubnet: 0.95,
} as const;

/**
 * Three-way threshold (Section 4 Step 4): confident match / ambiguous grey
 * zone / confident new. The grey zone is deliberately kept unresolved — it
 * is the raw material for ML training data (Section 11) and its size is a
 * health metric (Section 9 Method 3).
 */
export const THRESHOLDS = {
  /** score >= MATCH: confident returning device. */
  match: 0.82,
  /** score <= NEW: confident new device. Between NEW and MATCH: ambiguous. */
  new: 0.58,
  /**
   * Drift tolerance (Step 5): when a confident match differs on at most this
   * many scored signals, update the canonical record instead of creating a
   * new device — the direct fix for the ">4 week drift" failure mode.
   */
  maxDriftedSignals: 2,
} as const;

/**
 * Candidate bucketing window (Section 4 Step 3): only devices seen recently
 * are scored against, and a bucket is capped to keep scoring cheap as data
 * grows. Bucket keys are cheap, high-stability signals (WebGL renderer, or
 * the Phase 0 cookie id).
 */
export const BUCKETING = {
  /** Ignore candidate devices whose lastSeen is older than this many days. */
  candidateWindowDays: 90,
  /** Upper bound on candidates scored per identify call. */
  maxCandidates: 50,
} as const;
