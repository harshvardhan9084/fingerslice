/**
 * fingerslice — per-signal similarity functions.
 *
 * Every scorer returns a SignalScore: either a similarity in [0, 1] or a
 * skip with a reason. Skipping is a deliberate design decision from the
 * TRD (Section 4, Step 2): unstable-in-context signals (canvas across
 * different browsers, noise-flagged canvas/audio in privacy-hardened
 * browsers) are excluded from BOTH the numerator and the denominator of
 * the final score, so they never silently punish a true same-device match.
 */

import type { CanonicalVector, SignalScore, SignalVector } from "./types";
import { PENALTY_MULTIPLIERS, WEIGHTS } from "./weights";

function score(key: string, weight: number, sim: number): SignalScore {
  return { key, weight, sim, contribution: weight * sim, skipped: false };
}

function skip(key: string, weight: number, reason: string): SignalScore {
  return { key, weight, sim: null, contribution: null, skipped: true, reason };
}

/** WebGL vendor/renderer string. High stability, cross-browser stable (Section 3). */
export function scoreWebGL(
  incoming: SignalVector,
  stored: CanonicalVector,
): SignalScore {
  const w = WEIGHTS.webgl;
  const inc = incoming.webgl;
  if (!inc || (!inc.renderer && !inc.vendor)) return skip("webgl", w, "unavailable client-side");
  if (!stored.webglRenderer && !stored.webglVendor) return skip("webgl", w, "not on stored record");

  const rendererMatch =
    inc.renderer && stored.webglRenderer ? inc.renderer === stored.webglRenderer : null;
  const vendorMatch =
    inc.vendor && stored.webglVendor ? inc.vendor === stored.webglVendor : null;

  // Renderer string equal -> full credit. Renderer differs but vendor matches
  // -> partial credit (driver-update scenario, Section 7 "OS update").
  if (rendererMatch === true) return score("webgl", w, 1);
  if (rendererMatch === false) {
    return vendorMatch === true ? score("webgl", w, 0.5) : score("webgl", w, 0);
  }
  return vendorMatch === true ? score("webgl", w, 0.75) : score("webgl", w, 0.25);
}

/**
 * AudioContext rendering hash. Depends on sound hardware/drivers, not the
 * browser (Section 3) — exact-match when both sides are noise-free.
 */
export function scoreAudio(incoming: SignalVector, stored: CanonicalVector): SignalScore {
  const w = WEIGHTS.audio;
  const inc = incoming.audio;
  if (!inc?.hash) return skip("audio", w, "unavailable client-side");
  if (inc.noise) return skip("audio", w, "noise detected (privacy-hardened browser)");
  if (!stored.audio) return skip("audio", w, "not on stored record");
  if (stored.audioNoise) return skip("audio", w, "stored record was noise-flagged");
  return score("audio", w, inc.hash === stored.audio ? 1 : 0);
}

/**
 * Canvas hash — CONDITIONAL signal (Section 4, Step 2). Only scored when the
 * stored device has previously been seen with the incoming UA family, because
 * canvas output differs across browser families even on identical hardware.
 * Noise-flagged renders are treated as a privacy-hardened indicator, not a
 * mismatch (Section 7).
 */
export function scoreCanvas(
  incoming: SignalVector,
  stored: CanonicalVector,
  incomingUaFamily: string,
): SignalScore {
  const w = WEIGHTS.canvas;
  if (!incoming.canvas?.hash) return skip("canvas", w, "unavailable client-side");
  if (incoming.canvas.noise) return skip("canvas", w, "noise detected (privacy-hardened browser)");
  if (!stored.canvas) return skip("canvas", w, "not on stored record");
  if (stored.canvasNoise) return skip("canvas", w, "stored record was noise-flagged");
  if (!stored.uaFamilies.includes(incomingUaFamily)) {
    return skip("canvas", w, "cross-browser pair: canvas excluded by conditional rule");
  }
  return score("canvas", w, incoming.canvas.hash === stored.canvas ? 1 : 0);
}

/**
 * Hardware concurrency + device memory. Low entropy individually; combined
 * they sharpen a match. deviceMemory is Chrome/Edge-only, so it is compared
 * only when both sides expose it; the score is the mean of comparable parts.
 */
export function scoreHardware(incoming: SignalVector, stored: CanonicalVector): SignalScore {
  const w = WEIGHTS.hardware;
  const subs: number[] = [];
  const incC = incoming.hardware?.concurrency;
  if (incC != null && stored.hardwareConcurrency != null) {
    subs.push(incC === stored.hardwareConcurrency ? 1 : 0);
  }
  const incM = incoming.hardware?.deviceMemory;
  if (incM != null && stored.deviceMemory != null) {
    subs.push(incM === stored.deviceMemory ? 1 : 0);
  }
  if (subs.length === 0) return skip("hardware", w, "no comparable parts");
  return score("hardware", w, subs.reduce((a, b) => a + b, 0) / subs.length);
}

/** Screen resolution + color depth + pixel ratio; mean of comparable parts. */
export function scoreScreen(incoming: SignalVector, stored: CanonicalVector): SignalScore {
  const w = WEIGHTS.screen;
  const subs: number[] = [];
  const s = incoming.screen;
  if (s?.width != null && s.height != null && stored.screenWidth != null && stored.screenHeight != null) {
    subs.push(s.width === stored.screenWidth && s.height === stored.screenHeight ? 1 : 0);
  }
  if (s?.depth != null && stored.screenDepth != null) {
    subs.push(s.depth === stored.screenDepth ? 1 : 0);
  }
  if (s?.pixelRatio != null && stored.pixelRatio != null) {
    subs.push(Math.abs(s.pixelRatio - stored.pixelRatio) < 0.01 ? 1 : 0);
  }
  if (subs.length === 0) return skip("screen", w, "no comparable parts");
  return score("screen", w, subs.reduce((a, b) => a + b, 0) / subs.length);
}

/**
 * Installed fonts — set similarity (Jaccard), never exact match, because a
 * newly installed font must not break the match (Section 7 "New font
 * installed"). Cross-browser font lists differ (browser-bundled fonts,
 * Section 3), so Jaccard absorbs that partial-overlap reality too.
 */
export function scoreFonts(incoming: SignalVector, stored: CanonicalVector): SignalScore {
  const w = WEIGHTS.fonts;
  const a = incoming.fonts ?? [];
  const b = stored.fonts ?? [];
  if (a.length === 0 || b.length === 0) return skip("fonts", w, "empty font set");
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const f of setA) if (setB.has(f)) inter++;
  const union = setA.size + setB.size - inter;
  return score("fonts", w, inter / union);
}

/** All positive-weight scorers in one pass. */
export function scoreSignals(
  incoming: SignalVector,
  stored: CanonicalVector,
  incomingUaFamily: string,
): SignalScore[] {
  return [
    scoreWebGL(incoming, stored),
    scoreAudio(incoming, stored),
    scoreCanvas(incoming, stored, incomingUaFamily),
    scoreHardware(incoming, stored),
    scoreScreen(incoming, stored),
    scoreFonts(incoming, stored),
  ];
}

/**
 * Penalty-only volatile signals (Section 4, Step 2): timezone and IP subnet
 * never contribute positively — they only multiply the total down when they
 * disagree, because both change legitimately (travel, VPN, DHCP).
 */
export function timezonePenalty(incoming: SignalVector, stored: CanonicalVector): number {
  if (!incoming.timezone || !stored.timezone) return 1;
  return incoming.timezone === stored.timezone ? 1 : PENALTY_MULTIPLIERS.timezone;
}

export function ipPenalty(incomingIpHash: string | null, stored: CanonicalVector): number {
  if (!incomingIpHash || !stored.ipHash) return 1;
  return incomingIpHash === stored.ipHash ? 1 : PENALTY_MULTIPLIERS.ipSubnet;
}

/**
 * Normalized weighted score: sum(w_i * sim_i) / sum(w_i over SCORED signals).
 * Normalizing over comparable signals only is what makes the conditional
 * canvas rule work — a cross-browser same-device pair loses canvas from both
 * numerator and denominator instead of being capped at ~75%.
 */
export function combine(scores: SignalScore[]): { raw: number; normalized: number } {
  let num = 0;
  let den = 0;
  for (const s of scores) {
    if (s.skipped || s.contribution == null) continue;
    num += s.contribution;
    den += s.weight;
  }
  return { raw: num, normalized: den > 0 ? num / den : 0 };
}

/** Names of scored signals that were less than a perfect match (drift, Step 5). */
export function driftedSignalNames(scores: SignalScore[]): string[] {
  return scores.filter((s) => !s.skipped && s.sim != null && s.sim < 1).map((s) => s.key);
}
