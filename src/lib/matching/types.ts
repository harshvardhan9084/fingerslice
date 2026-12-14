/**
 * fingerslice — shared signal types.
 *
 * A SignalVector is the raw per-visit collection (stored unmerged on Visit,
 * PRD/TRD Section 5). A CanonicalVector is the flattened Device record that
 * scoring reads and drift updates (Section 4, Step 5) write back to.
 *
 * `null` always means "this signal was unavailable in this environment"
 * (blocked, missing API, or collection timeout) — never "no match".
 */

export interface WebGLSignal {
  vendor: string | null;
  renderer: string | null;
  /** Hash of ~15 static WebGL parameters (MAX_TEXTURE_SIZE, etc.). */
  paramsHash: string | null;
}

export interface CanvasSignal {
  /** SHA-256 of the rendered canvas data URL. */
  hash: string | null;
  /** True when two renders produced different output — anti-fingerprinting noise (Section 7). */
  noise: boolean;
}

export interface AudioSignal {
  /** SHA-256 of the OfflineAudioContext rendering summary. */
  hash: string | null;
  /** True when two renders disagreed — privacy-hardened browser indicator. */
  noise: boolean;
}

export interface HardwareSignal {
  concurrency: number | null;
  /** navigator.deviceMemory — Chrome/Edge only (Section 3). */
  deviceMemory: number | null;
}

export interface ScreenSignal {
  width: number | null;
  height: number | null;
  depth: number | null;
  pixelRatio: number | null;
}

export interface SignalVector {
  webgl: WebGLSignal | null;
  canvas: CanvasSignal | null;
  audio: AudioSignal | null;
  /** Detected font family names (browser-bundled fonts included, Section 3). */
  fonts: string[] | null;
  hardware: HardwareSignal | null;
  screen: ScreenSignal | null;
  timezone: string | null;
  /** navigator.languages joined with "," (e.g. "en-US,en"). */
  languages: string | null;
  platform: string | null;
  touchPoints: number | null;
}

/** Flattened view of a Device row used by the scorer. */
export interface CanonicalVector {
  webglVendor: string | null;
  webglRenderer: string | null;
  webglParams: string | null;
  canvas: string | null;
  canvasNoise: boolean;
  audio: string | null;
  audioNoise: boolean;
  fonts: string[];
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
  screenWidth: number | null;
  screenHeight: number | null;
  screenDepth: number | null;
  pixelRatio: number | null;
  timezone: string | null;
  languages: string | null;
  platform: string | null;
  touchPoints: number | null;
  /** UA families previously observed on this device (drives the conditional canvas rule). */
  uaFamilies: string[];
  ipHash: string | null;
}

export type Decision = "matched" | "new" | "ambiguous";

export interface CandidateScore {
  deviceId: string;
  score: number;
  breakdown: SignalScore[];
}

export interface SignalScore {
  key: string;
  weight: number;
  /** 0..1 similarity, or null when the signal was skipped for this pair. */
  sim: number | null;
  /** weight * sim, or null when skipped. */
  contribution: number | null;
  skipped: boolean;
  reason?: string;
}

export interface IdentifyContext {
  uaFamily: string;
  uaFull: string;
  /** Salted hash of the visitor's IPv4 /24 subnet (proportionality, Section 8). */
  ipSubnetHash: string | null;
  /** Phase 0 storage id (fs_vid cookie), when available and not ignored. */
  cookieId: string | null;
}
