/**
 * fingerslice SDK — public entry point.
 *
 * `collectSignals()` gathers every signal with a hard per-collector timeout,
 * so a blocked API can never hang the pipeline; each failure degrades to
 * `null` (TRD Section 7: missing signals are expected, not exceptional).
 *
 * `identify()` posts the vector to /api/identify and returns the decision,
 * score, and a per-signal breakdown that explains exactly how the score was
 * built — matching should be inspectable, not a black box.
 */

import type { IdentifyOutcome } from "@/lib/matching/pipeline";
import type { SignalVector } from "@/lib/matching/types";
import { collectCanvas } from "./collectors/canvas";
import { collectAudio } from "./collectors/audio";
import { collectFonts } from "./collectors/fonts";
import { collectWebGL } from "./collectors/webgl";
import {
  collectHardware,
  collectLanguages,
  collectPlatform,
  collectScreen,
  collectTimezone,
  collectTouchPoints,
} from "./collectors/environment";

const COLLECTOR_TIMEOUT_MS = 1500;

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then((v) => {
      clearTimeout(timer);
      resolve(v);
    }).catch(() => {
      clearTimeout(timer);
      resolve(fallback);
    });
  });
}

export async function collectSignals(): Promise<SignalVector> {
  const [webgl, canvas, audio, fonts] = await Promise.all([
    withTimeout(collectWebGL(), COLLECTOR_TIMEOUT_MS, { vendor: null, renderer: null, paramsHash: null }),
    withTimeout(collectCanvas(), COLLECTOR_TIMEOUT_MS, { hash: null, noise: false }),
    withTimeout(collectAudio(), COLLECTOR_TIMEOUT_MS, { hash: null, noise: false }),
    withTimeout(collectFonts(), COLLECTOR_TIMEOUT_MS, null),
  ]);

  return {
    webgl,
    canvas,
    audio,
    fonts,
    hardware: collectHardware(),
    screen: collectScreen(),
    timezone: collectTimezone(),
    languages: collectLanguages(),
    platform: collectPlatform(),
    touchPoints: collectTouchPoints(),
  };
}

export interface DemoToggles {
  /**
   * Simulate incognito / cleared storage: server ignores the Phase 0 cookie
   * for bucketing, so the decision is driven by signals alone.
   */
  ignoreCookie?: boolean;
  /**
   * Simulate switching browsers: drop canvas + fonts (the browser-specific
   * refinements). The conditional canvas rule would skip canvas anyway once
   * the server sees an unseen UA family; this makes the effect immediate.
   */
  simulateOtherBrowser?: boolean;
  /**
   * Simulate a genuinely different machine: drop the hardware anchor
   * signals (WebGL renderer, audio). Expect a "new" decision.
   */
  simulateNewDevice?: boolean;
}

function applyToggles(vector: SignalVector, t: DemoToggles): SignalVector {
  let v = vector;
  if (t.simulateOtherBrowser) {
    v = { ...v, canvas: { hash: null, noise: false }, fonts: null };
  }
  if (t.simulateNewDevice) {
    v = {
      ...v,
      webgl: { vendor: null, renderer: null, paramsHash: null },
      audio: { hash: null, noise: false },
      hardware: { concurrency: null, deviceMemory: null },
    };
  }
  return v;
}

export interface IdentifyResponse extends IdentifyOutcome {
  hardened: boolean;
  cookieId: string | null;
}

export interface IdentifyOptions extends DemoToggles {
  /**
   * Base URL of the fingerslice server (default: same origin). A drop-in
   * embed on another site usually sets it once via the script tag instead:
   * `<script src="https://fs.example.com/fingerslice.js" data-endpoint="https://fs.example.com">`
   */
  endpoint?: string;
}

/**
 * data-endpoint captured when the browser bundle evaluates (document.currentScript
 * is only valid at IIFE evaluation time; null on the server or in module use).
 */
const SCRIPT_ENDPOINT: string | null =
  typeof document !== "undefined" && document.currentScript instanceof HTMLScriptElement
    ? (document.currentScript.dataset.endpoint ?? null)
    : null;

function resolveUrl(endpoint?: string): string {
  const base = (endpoint ?? SCRIPT_ENDPOINT ?? "").replace(/\/+$/, "");
  return base + "/api/identify";
}

export async function identify({ endpoint, ...toggles }: IdentifyOptions = {}): Promise<{
  vector: SignalVector;
  result: IdentifyResponse;
}> {
  const vector = applyToggles(await collectSignals(), toggles);
  const url = resolveUrl(endpoint);
  // Cross-origin embeds run cookie-free: fetch omits credentials, so the
  // server's Phase 0 cookie is never read or written — the decision is
  // driven by signals alone (which is the point of the project).
  const crossOrigin =
    typeof location !== "undefined" && new URL(url, location.href).origin !== location.origin;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ vector, ignoreCookie: Boolean(toggles.ignoreCookie) }),
    credentials: crossOrigin ? "omit" : "same-origin",
  });
  if (!res.ok) {
    throw new Error(`identify failed: HTTP ${res.status}`);
  }
  const result = (await res.json()) as IdentifyResponse;
  return { vector, result };
}
