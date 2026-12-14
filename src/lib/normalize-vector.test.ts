/**
 * Unit tests for the untrusted-input normalizer (security boundary).
 * Run: npm run test:unit
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSignalVector } from "./normalize-vector";

const FULL = {
  webgl: { vendor: "v", renderer: "r", paramsHash: "p" },
  canvas: { hash: "ch", noise: true },
  audio: { hash: "ah", noise: false },
  fonts: ["Arial", "Georgia"],
  hardware: { concurrency: 8, deviceMemory: 8 },
  screen: { width: 1920, height: 1080, depth: 24, pixelRatio: 2 },
  timezone: "Asia/Kolkata",
  languages: "en-IN,en",
  platform: "Win32",
  touchPoints: 5,
};

test("a fully valid vector passes through unchanged", () => {
  const out = normalizeSignalVector(FULL);
  assert.deepEqual(out, {
    webgl: { vendor: "v", renderer: "r", paramsHash: "p" },
    canvas: { hash: "ch", noise: true },
    audio: { hash: "ah", noise: false },
    fonts: ["Arial", "Georgia"],
    hardware: { concurrency: 8, deviceMemory: 8 },
    screen: { width: 1920, height: 1080, depth: 24, pixelRatio: 2 },
    timezone: "Asia/Kolkata",
    languages: "en-IN,en",
    platform: "Win32",
    touchPoints: 5,
  });
});

test("unknown keys are dropped", () => {
  const out = normalizeSignalVector({ ...FULL, evil: "x", webgl: { ...FULL.webgl, extra: 1 } });
  assert.equal("evil" in (out as unknown as Record<string, unknown>), false);
  assert.equal("extra" in (out.webgl as unknown as Record<string, unknown>), false);
});

test("oversized or empty strings become null", () => {
  const out = normalizeSignalVector({
    ...FULL,
    timezone: "x".repeat(129),
    webgl: { vendor: "", renderer: "r".repeat(257), paramsHash: "p" },
  });
  assert.equal(out.timezone, null);
  assert.equal(out.webgl?.vendor, null);
  assert.equal(out.webgl?.renderer, null);
});

test("numbers outside sane ranges become null", () => {
  const out = normalizeSignalVector({
    ...FULL,
    hardware: { concurrency: 5000, deviceMemory: 8 },
    screen: { width: -5, height: 1080, depth: 300, pixelRatio: 0.05 },
    touchPoints: 101,
  });
  assert.equal(out.hardware?.concurrency, null);
  assert.equal(out.screen?.width, null);
  assert.equal(out.screen?.depth, null);
  assert.equal(out.screen?.pixelRatio, null);
  assert.equal(out.touchPoints, null);
});

test("noise flag is true only for boolean true", () => {
  const out = normalizeSignalVector({
    ...FULL,
    canvas: { hash: "ch", noise: "yes" as unknown as boolean },
  });
  assert.equal(out.canvas?.noise, false);
});

test("font array: non-strings filtered, entries length-capped, count capped at 400", () => {
  const junk = ["A", 42, null, "B".repeat(65), "C"] as unknown[];
  const many = Array.from({ length: 500 }, (_, i) => `F${i}`);
  const out = normalizeSignalVector({ ...FULL, fonts: [...junk, ...many] } as never);
  assert.deepEqual(out.fonts?.slice(0, 2), ["A", "C"]); // 42/null dropped, "B".repeat(65) dropped
  assert.equal(out.fonts?.length, 400); // junk survivors + count cap
});

test("absent or null body -> all-null vector (pipeline handles null-heavy input)", () => {
  const out = normalizeSignalVector(null);
  assert.equal(out.webgl, null);
  assert.equal(out.fonts, null);
  assert.equal(out.timezone, null);
  const out2 = normalizeSignalVector(undefined);
  assert.equal(out2.platform, null);
});
