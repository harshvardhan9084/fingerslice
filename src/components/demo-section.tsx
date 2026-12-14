"use client";

/**
 * Live demo: runs the SDK in this browser, posts to /api/identify, and
 * shows the decision together with the full per-signal breakdown — the
 * matcher is inspectable by design, not a black box.
 */

import { useState } from "react";
import Link from "next/link";
import { identify, type DemoToggles, type IdentifyResponse } from "@/sdk/fingerslice";
import type { SignalVector } from "@/lib/matching/types";

type Phase = "idle" | "running" | "done" | "error";

const TOGGLES: Array<{ key: keyof DemoToggles; label: string; hint: string }> = [
  {
    key: "ignoreCookie",
    label: "Incognito / cleared storage",
    hint: "Server ignores the fs_vid cookie — signals must carry the match alone",
  },
  {
    key: "simulateOtherBrowser",
    label: "Different browser on this device",
    hint: "Drops canvas + fonts; the conditional rule excludes them instead of punishing the match",
  },
  {
    key: "simulateNewDevice",
    label: "Genuinely different device",
    hint: "Drops WebGL + audio + hardware anchors — expect a 'new' decision",
  },
];

export function DemoSection() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [toggles, setToggles] = useState<DemoToggles>({});
  const [vector, setVector] = useState<SignalVector | null>(null);
  const [result, setResult] = useState<IdentifyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  async function run() {
    setPhase("running");
    setError(null);
    try {
      const { vector, result } = await identify(toggles);
      setVector(vector);
      setResult(result);
      setPhase("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("error");
    }
  }

  const bestCandidate = result?.candidates?.[0];

  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Live demo — identify this device</h2>
          <p className="mt-1 text-sm text-slate-400">
            Collects signals in your browser and runs the full server pipeline.
          </p>
        </div>
        <button className="btn btn-primary" onClick={run} disabled={phase === "running"}>
          {phase === "running"
            ? "Collecting + scoring…"
            : result
              ? "Run again"
              : "Run identification"}
        </button>
      </div>

      <div className="mt-5 space-y-2">
        {TOGGLES.map((t) => (
          <label key={t.key} className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={Boolean(toggles[t.key])}
              onChange={(e) =>
                setToggles((prev) => ({ ...prev, [t.key]: e.target.checked }))
              }
              className="mt-0.5 h-4 w-4 accent-emerald-500"
            />
            <span>
              <span className="text-slate-200">{t.label}</span>
              <span className="block text-xs text-slate-500">{t.hint}</span>
            </span>
          </label>
        ))}
      </div>

      {phase === "error" && (
        <p className="mt-4 rounded-lg border border-red-900/50 bg-red-950/30 p-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {phase === "running" && (
        <p className="mt-4 animate-pulse text-sm text-slate-500">
          Rendering canvas twice, probing fonts, hashing the audio graph…
        </p>
      )}

      {phase === "done" && result && (
        <div className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div>
              <span className={`badge badge-${result.decision}`}>{result.decision}</span>
            </div>
            <div className="text-sm">
              <span className="text-slate-500">device: </span>
              <span className="mono text-slate-200">{shortId(result.deviceId)}</span>
            </div>
            {result.score != null && (
              <div className="text-sm">
                <span className="text-slate-500">best score: </span>
                <span className="mono text-slate-200">{result.score.toFixed(3)}</span>
              </div>
            )}
            {result.hardened && (
              <div className="text-sm text-amber-300">
                privacy-hardened browser detected (noise-flagged signals excluded)
              </div>
            )}
            {result.driftedSignals.length > 0 && (
              <div className="text-sm text-emerald-300">
                drift absorbed: {result.driftedSignals.join(", ")} — canonical record updated
              </div>
            )}
            {result.ambiguousCaseId && (
              <div className="text-sm text-amber-200">
                grey zone: queued for resolution (
                <Link href="/dashboard" className="underline">
                  dashboard
                </Link>
                )
              </div>
            )}
          </div>

          {bestCandidate && (
            <div>
              <h3 className="text-sm font-semibold text-slate-300">
                Per-signal breakdown vs. winning candidate
              </h3>
              <table className="fs-table mt-2">
                <thead>
                  <tr>
                    <th>Signal</th>
                    <th>Weight</th>
                    <th>Similarity</th>
                    <th>Contribution</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {(result.winningBreakdown ?? []).map((s) => (
                    <tr key={s.key}>
                      <td className="font-medium text-slate-200">{s.key}</td>
                      <td className="mono">{s.weight.toFixed(2)}</td>
                      <td className="mono">{s.sim == null ? "—" : s.sim.toFixed(2)}</td>
                      <td className="mono">
                        {s.contribution == null ? "—" : s.contribution.toFixed(3)}
                      </td>
                      <td className="text-xs text-slate-500">{s.skipped ? s.reason : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-slate-500">
                Final score = sum(contributions) / sum(weights of scored signals), multiplied by
                the timezone/IP penalty terms. Skipping unstable-in-context signals removes them
                from both numerator and denominator, so a cross-browser same-device pair is never
                silently capped.
              </p>
            </div>
          )}

          {result.candidates.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-300">
                Scored candidates ({result.candidates.length}) — bucket:{" "}
                <span className="mono">{result.bucketKey}</span>
              </h3>
              <table className="fs-table mt-2">
                <tbody>
                  {result.candidates.slice(0, 5).map((c, i) => (
                    <tr key={c.deviceId}>
                      <td className="mono">{shortId(c.deviceId)}</td>
                      <td className="mono">{c.score.toFixed(4)}</td>
                      <td className="text-xs text-slate-500">{i === 0 ? "best" : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div>
            <button className="btn btn-ghost" onClick={() => setShowRaw((v) => !v)}>
              {showRaw ? "Hide" : "Show"} collected signals
            </button>
            {showRaw && vector && <RawVector vector={vector} />}
          </div>
        </div>
      )}
    </section>
  );
}

function RawVector({ vector }: { vector: SignalVector }) {
  const rows: Array<[string, string]> = [
    ["WebGL vendor", vector.webgl?.vendor ?? "unavailable"],
    ["WebGL renderer", vector.webgl?.renderer ?? "unavailable"],
    ["WebGL params hash", vector.webgl?.paramsHash ? vector.webgl.paramsHash.slice(0, 16) + "…" : "unavailable"],
    ["Canvas hash", vector.canvas?.hash ? vector.canvas.hash.slice(0, 16) + "…" : "unavailable"],
    ["Canvas noise", String(vector.canvas?.noise ?? false)],
    ["Audio hash", vector.audio?.hash ? vector.audio.hash.slice(0, 16) + "…" : "unavailable"],
    ["Audio noise", String(vector.audio?.noise ?? false)],
    ["Fonts detected", vector.fonts ? `${vector.fonts.length}` : "unavailable"],
    ["CPU cores", String(vector.hardware?.concurrency ?? "unavailable")],
    [
      "Device memory",
      vector.hardware?.deviceMemory != null ? `${vector.hardware.deviceMemory} GB` : "unavailable",
    ],
    [
      "Screen",
      vector.screen
        ? `${vector.screen.width}×${vector.screen.height} @${vector.screen.depth}bit dpr=${vector.screen.pixelRatio}`
        : "unavailable",
    ],
    ["Timezone", vector.timezone ?? "unavailable"],
    ["Languages", vector.languages ?? "unavailable"],
    ["Platform", vector.platform ?? "unavailable"],
    ["Touch points", String(vector.touchPoints ?? "unavailable")],
  ];
  return (
    <table className="fs-table mt-3">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k}>
            <td className="w-44 text-slate-400">{k}</td>
            <td className="mono text-slate-200">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function shortId(id: string | null): string {
  if (!id) return "—";
  return id.length > 14 ? `${id.slice(0, 14)}…` : id;
}
