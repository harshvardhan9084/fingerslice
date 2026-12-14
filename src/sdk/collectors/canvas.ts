/**
 * Canvas fingerprint collector with noise detection (TRD Sections 3, 7).
 *
 * Renders the same mixed text + gradient scene twice; the data URL hash is
 * the signal, and a mismatch between the two renders means the browser is
 * randomizing canvas output (Safari private mode, hardened extensions).
 * We flag that as `noise` — "privacy-hardened browser" is itself a signal —
 * instead of storing garbage as a device trait.
 */

import { sha256Hex } from "./hash";

function render(): string | null {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 280;
    canvas.height = 60;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Gradient background + overlaid text with varied fonts and transforms
    // exercises rasterization, font shaping, and antialiasing paths.
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, "#f0f4ff");
    grad.addColorStop(1, "#132a4a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "rgb(20,60,130)";
    ctx.font = "17px 'Arial'";
    ctx.fillText("fingerslice \u2713 \u00e9\u00fc\u00f1 09/2026", 4, 22);

    ctx.fillStyle = "rgba(180,40,60,0.85)";
    ctx.font = "13px 'Times New Roman'";
    ctx.fillText("g1@LQ | ww il1 O0 mnn \u2260 \u2248", 6, 40);

    ctx.strokeStyle = "rgba(30,120,90,0.9)";
    ctx.beginPath();
    ctx.arc(250, 30, 18, 0, Math.PI * 1.5);
    ctx.stroke();

    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "rgba(90,90,200,0.35)";
    ctx.fillRect(60, 8, 40, 44);
    ctx.globalCompositeOperation = "source-over";

    return canvas.toDataURL();
  } catch {
    return null;
  }
}

export async function collectCanvas(): Promise<{ hash: string | null; noise: boolean }> {
  const first = render();
  const second = render();
  if (!first) return { hash: null, noise: false };
  const noise = second !== null && second !== first;
  return { hash: await sha256Hex(first), noise };
}
