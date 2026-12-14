/**
 * Unit tests for the per-signal similarity scorers (TRD Section 4).
 * Run: npm run test:unit
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  scoreWebGL,
  scoreAudio,
  scoreCanvas,
  scoreHardware,
  scoreScreen,
  scoreFonts,
  timezonePenalty,
  ipPenalty,
  combine,
  driftedSignalNames,
} from "./similarity";
import type { CanonicalVector, SignalVector } from "./types";

function vec(overrides: Partial<SignalVector> = {}): SignalVector {
  return {
    webgl: {
      vendor: "Google Inc. (NVIDIA)",
      renderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)",
      paramsHash: "ph1",
    },
    canvas: { hash: "ch1", noise: false },
    audio: { hash: "ah1", noise: false },
    fonts: ["Arial", "Georgia"],
    hardware: { concurrency: 8, deviceMemory: 8 },
    screen: { width: 1920, height: 1080, depth: 24, pixelRatio: 1 },
    timezone: "Asia/Kolkata",
    languages: "en-IN,en",
    platform: "Win32",
    touchPoints: 0,
    ...overrides,
  };
}

function stored(overrides: Partial<CanonicalVector> = {}): CanonicalVector {
  return {
    webglVendor: "Google Inc. (NVIDIA)",
    webglRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)",
    webglParams: "ph1",
    canvas: "ch1",
    canvasNoise: false,
    audio: "ah1",
    audioNoise: false,
    fonts: ["Arial", "Georgia"],
    hardwareConcurrency: 8,
    deviceMemory: 8,
    screenWidth: 1920,
    screenHeight: 1080,
    screenDepth: 24,
    pixelRatio: 1,
    timezone: "Asia/Kolkata",
    languages: "en-IN,en",
    platform: "Win32",
    touchPoints: 0,
    uaFamilies: ["Chrome"],
    ipHash: "ip1",
    ...overrides,
  };
}

test("webgl: identical renderer + vendor -> full credit", () => {
  const s = scoreWebGL(vec(), stored());
  assert.equal(s.skipped, false);
  assert.equal(s.sim, 1);
  assert.equal(s.contribution, 0.25);
});

test("webgl: renderer differs but vendor matches -> partial 0.5 (driver-update case)", () => {
  const s = scoreWebGL(
    vec({ webgl: { vendor: "Google Inc. (NVIDIA)", renderer: "ANGLE (NVIDIA, RTX 5070)", paramsHash: null } }),
    stored(),
  );
  assert.equal(s.sim, 0.5);
});

test("webgl: incoming renderer unavailable, vendor matches -> 0.75", () => {
  const s = scoreWebGL(
    vec({ webgl: { vendor: "Google Inc. (NVIDIA)", renderer: null, paramsHash: null } }),
    stored(),
  );
  assert.equal(s.sim, 0.75);
});

test("webgl: incoming renderer unavailable, vendor differs -> 0.25", () => {
  const s = scoreWebGL(
    vec({ webgl: { vendor: "Apple", renderer: null, paramsHash: null } }),
    stored(),
  );
  assert.equal(s.sim, 0.25);
});

test("webgl: nothing on stored record -> skipped (excluded from score)", () => {
  const s = scoreWebGL(vec(), stored({ webglVendor: null, webglRenderer: null }));
  assert.equal(s.skipped, true);
});

test("audio: exact match -> 1, mismatch -> 0", () => {
  assert.equal(scoreAudio(vec(), stored()).sim, 1);
  assert.equal(scoreAudio(vec({ audio: { hash: "ah2", noise: false } }), stored()).sim, 0);
});

test("audio: noise-flagged on either side -> skipped, not punished", () => {
  const inc = scoreAudio(vec({ audio: { hash: "ah1", noise: true } }), stored());
  const storedFlag = scoreAudio(vec(), stored({ audioNoise: true }));
  for (const s of [inc, storedFlag]) {
    assert.equal(s.skipped, true);
    assert.match(s.reason ?? "", /noise/);
  }
});

test("canvas: cross-browser pair -> skipped by the conditional rule", () => {
  const s = scoreCanvas(vec({ canvas: { hash: "chOTHER", noise: false } }), stored({ uaFamilies: ["Firefox"] }), "Chrome");
  assert.equal(s.skipped, true);
  assert.match(s.reason ?? "", /conditional/);
});

test("canvas: same UA family, exact -> 1; different -> 0", () => {
  assert.equal(scoreCanvas(vec(), stored(), "Chrome").sim, 1);
  assert.equal(scoreCanvas(vec({ canvas: { hash: "ch9", noise: false } }), stored(), "Chrome").sim, 0);
});

test("canvas: noisy render -> skipped regardless of family", () => {
  const s = scoreCanvas(vec({ canvas: { hash: "n", noise: true } }), stored(), "Chrome");
  assert.equal(s.skipped, true);
});

test("hardware: mean of comparable parts; single-part fallback", () => {
  assert.equal(scoreHardware(vec(), stored()).sim, 1);
  const onlyCores = scoreHardware(
    vec({ hardware: { concurrency: 4, deviceMemory: 8 } }),
    stored({ deviceMemory: null }),
  );
  assert.equal(onlyCores.sim, 0);
  const none = scoreHardware(vec({ hardware: { concurrency: null, deviceMemory: null } }), stored());
  assert.equal(none.skipped, true);
});

test("screen: mean across resolution, depth, pixel ratio", () => {
  const changed = scoreScreen(
    vec({ screen: { width: 1366, height: 768, depth: 24, pixelRatio: 1 } }),
    stored(),
  );
  // resolution differs (0), depth matches (1), pixel ratio matches (1) -> mean 2/3
  assert.equal(changed.sim, 2 / 3);
});

test("fonts: Jaccard set similarity, not exact", () => {
  const s = scoreFonts(vec({ fonts: ["Arial", "Helvetica"] }), stored());
  // intersection {Arial} = 1, union {Arial, Georgia, Helvetica} = 3
  assert.equal(s.sim, 1 / 3);
});

test("fonts: empty set on either side -> skipped", () => {
  assert.equal(scoreFonts(vec({ fonts: [] }), stored()).skipped, true);
});

test("timezone/IP: penalty-only multipliers", () => {
  assert.equal(timezonePenalty(vec(), stored()), 1);
  assert.equal(timezonePenalty(vec({ timezone: "Europe/Paris" }), stored()), 0.95);
  assert.equal(ipPenalty("ip2", stored()), 0.95);
  // missing on either side -> neutral, never punished
  assert.equal(timezonePenalty(vec({ timezone: null }), stored()), 1);
  assert.equal(ipPenalty(null, stored()), 1);
});

test("combine: skipped signals leave BOTH numerator and denominator", () => {
  const scores = [
    scoreWebGL(vec(), stored()),                                                    // 0.25 * 1
    scoreAudio(vec({ audio: { hash: "ah2", noise: false } }), stored()),            // 0.20 * 0
    scoreCanvas(vec({ canvas: { hash: "ch9", noise: false } }), stored({ uaFamilies: ["Firefox"] }), "Chrome"), // skipped
    scoreFonts(vec({ fonts: ["Arial", "Helvetica"] }), stored()),                   // 0.12 * (1/3)
  ];
  const { raw, normalized } = combine(scores);
  assert.equal(raw, 0.25 + 0.12 / 3);
  assert.ok(Math.abs(normalized - 0.29 / 0.57) < 1e-9);
});

test("driftedSignalNames: only scored signals below 1.0", () => {
  const drifted = driftedSignalNames([
    { key: "webgl", weight: 0.25, sim: 1, contribution: 0.25, skipped: false },
    { key: "audio", weight: 0.2, sim: 0, contribution: 0, skipped: false },
    { key: "canvas", weight: 0.15, sim: null, contribution: null, skipped: true },
  ]);
  assert.deepEqual(drifted, ["audio"]);
});
