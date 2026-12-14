/**
 * Accept an untrusted JSON body and return a clean SignalVector.
 *
 * Everything the client sends is attacker-controllable, so every field is
 * type-checked, length-capped, and coerced; unknown keys are dropped. A
 * vector that is entirely absent is still valid — every collector can fail
 * and the pipeline handles a null-heavy vector (Section 7 failure modes).
 */

import type { SignalVector } from "./matching/types";

const MAX_STR = 512;
const MAX_FONTS = 400;
const MAX_FONTS_ENTRIES = 64; // per font name length

function asString(v: unknown, max = MAX_STR): string | null {
  return typeof v === "string" && v.length > 0 && v.length <= max ? v : null;
}

function asNumber(v: unknown, min = 0, max = 1e9): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;
}

function asBool(v: unknown): boolean {
  return v === true;
}

function asStringArray(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= MAX_FONTS_ENTRIES)
    .slice(0, MAX_FONTS);
}

export function normalizeSignalVector(input: unknown): SignalVector {
  const o = (input ?? {}) as Record<string, unknown>;
  const webgl = o.webgl as Record<string, unknown> | null | undefined;
  const canvas = o.canvas as Record<string, unknown> | null | undefined;
  const audio = o.audio as Record<string, unknown> | null | undefined;
  const hardware = o.hardware as Record<string, unknown> | null | undefined;
  const screen = o.screen as Record<string, unknown> | null | undefined;

  const vec: SignalVector = {
    webgl: webgl
      ? {
          vendor: asString(webgl.vendor, 256),
          renderer: asString(webgl.renderer, 256),
          paramsHash: asString(webgl.paramsHash, 128),
        }
      : null,
    canvas: canvas
      ? { hash: asString(canvas.hash, 128), noise: asBool(canvas.noise) }
      : null,
    audio: audio
      ? { hash: asString(audio.hash, 128), noise: asBool(audio.noise) }
      : null,
    fonts: asStringArray(o.fonts),
    hardware: hardware
      ? {
          concurrency: asNumber(hardware.concurrency, 1, 1024),
          deviceMemory: asNumber(hardware.deviceMemory, 1, 1024),
        }
      : null,
    screen: screen
      ? {
          width: asNumber(screen.width, 1, 100000),
          height: asNumber(screen.height, 1, 100000),
          depth: asNumber(screen.depth, 1, 256),
          pixelRatio: asNumber(screen.pixelRatio, 0.1, 100),
        }
      : null,
    timezone: asString(o.timezone, 128),
    languages: asString(o.languages, 256),
    platform: asString(o.platform, 128),
    touchPoints: asNumber(o.touchPoints, 0, 100),
  };
  return vec;
}
