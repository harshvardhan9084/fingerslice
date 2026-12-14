/**
 * AudioContext fingerprint with noise detection (TRD Section 3).
 *
 * Renders a fixed oscillator + compressor graph offline and hashes a summary
 * of the output buffer. Depends on the sound hardware/driver stack, not the
 * browser, which makes it one of the strongest cross-browser signals.
 * Two renders: disagreement => noise (privacy-hardened), flagged not stored.
 */

import { sha256Hex } from "./hash";

interface OfflineCtx {
  createOscillator(): {
    type: string;
    frequency: { value: number };
    connect(node: unknown): void;
    start(): void;
    disconnect(): void;
  };
  createDynamicsCompressor(): {
    threshold: { value: number };
    knee: { value: number };
    ratio: { value: number };
    attack: { value: number };
    release: { value: number };
    connect(node: unknown): void;
  };
  destination: unknown;
  startRendering(): Promise<{ getChannelData(ch: number): Float32Array }>;
  sampleRate: number;
}

function getOfflineContext(length = 5000): OfflineCtx | null {
  const w = window as unknown as Record<string, unknown>;
  try {
    const Ctor = (w.OfflineAudioContext ||
      (w.webkitOfflineAudioContext as unknown)) as
      | (new (channels: number, length: number, rate: number) => OfflineCtx)
      | undefined;
    if (!Ctor) return null;
    return new Ctor(1, length, 44100);
  } catch {
    return null;
  }
}

async function renderOnce(): Promise<string | null> {
  const ctx = getOfflineContext();
  if (!ctx) return null;
  try {
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = 10000;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -50;
    compressor.knee.value = 40;
    compressor.ratio.value = 12;
    compressor.attack.value = 0;
    compressor.release.value = 0.25;
    osc.connect(compressor);
    compressor.connect(ctx.destination);
    osc.start();
    const buffer = await ctx.startRendering();
    const data = buffer.getChannelData(0);
    // Sum absolute samples plus a couple of coarse cross-sections; a full
    // float serialization would overfit to float rounding details.
    let sum = 0;
    let max = 0;
    for (let i = 4500; i < 5000; i++) {
      const v = Math.abs(data[i]);
      sum += v;
      if (v > max) max = v;
    }
    return `${ctx.sampleRate}|${sum.toFixed(8)}|${max.toFixed(8)}|${data[4500]?.toFixed(6) ?? ""}`;
  } catch {
    return null;
  }
}

export async function collectAudio(): Promise<{ hash: string | null; noise: boolean }> {
  const first = await renderOnce();
  if (!first) return { hash: null, noise: false };
  const second = await renderOnce();
  const noise = second !== null && second !== first;
  return { hash: await sha256Hex(first), noise };
}
