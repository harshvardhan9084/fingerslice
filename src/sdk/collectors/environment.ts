/**
 * Hardware, screen, timezone, and platform collectors — cheap synchronous
 * environment reads. Low entropy individually (TRD Section 3), useful in
 * combination; all are null-tolerant.
 */

import type { SignalVector } from "@/lib/matching/types";

export function collectHardware(): SignalVector["hardware"] {
  const n = navigator as Navigator & { deviceMemory?: number };
  return {
    concurrency: typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : null,
    deviceMemory: typeof n.deviceMemory === "number" ? n.deviceMemory : null,
  };
}

export function collectScreen(): SignalVector["screen"] {
  try {
    return {
      width: window.screen.width,
      height: window.screen.height,
      depth: window.screen.colorDepth,
      pixelRatio: window.devicePixelRatio ?? null,
    };
  } catch {
    return null;
  }
}

export function collectTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

export function collectLanguages(): string | null {
  try {
    const langs = navigator.languages;
    return langs && langs.length > 0 ? langs.join(",") : navigator.language || null;
  } catch {
    return null;
  }
}

export function collectPlatform(): string | null {
  try {
    const n = navigator as Navigator & { userAgentData?: { platform?: string } };
    if (n.userAgentData?.platform) return n.userAgentData.platform;
    return navigator.platform || null;
  } catch {
    return null;
  }
}

export function collectTouchPoints(): number | null {
  try {
    return typeof navigator.maxTouchPoints === "number" ? navigator.maxTouchPoints : null;
  } catch {
    return null;
  }
}
