import Link from "next/link";
import { DemoSection } from "@/components/demo-section";
import { WEIGHTS, THRESHOLDS } from "@/lib/matching/weights";

const STEPS = [
  {
    n: "1",
    title: "Collect",
    text: "The SDK gathers a raw signal vector in the browser: canvas render hash, WebGL vendor/renderer, OfflineAudioContext hash, installed fonts, hardware, screen, timezone. Every collector is null-tolerant and noise-flagged if a privacy-hardened browser randomizes it.",
  },
  {
    n: "2",
    title: "Bucket",
    text: "The server narrows candidates with a cheap, high-stability key (WebGL renderer string, or the storage cookie) instead of comparing against every stored device — scoring stays O(bucket), not O(database).",
  },
  {
    n: "3",
    title: "Score",
    text: "Weighted similarity per signal: 1.0 exact, 0.0 mismatch, partial where meaningful (Jaccard for fonts, vendor-only credit for GPU strings). Canvas is conditional — skipped across browser families, so switching browsers never silently caps the score.",
  },
  {
    n: "4",
    title: "Decide",
    text: "Three outcomes, not two: confident match, confident new, and an ambiguous grey zone that is logged as a data asset. Confident matches with 1-2 drifted signals update the canonical record instead of forking a new device.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 pb-16">
      <header className="flex items-center justify-between py-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-lg text-emerald-400" aria-hidden>
            ✂
          </span>
          <span className="text-lg font-bold tracking-tight">fingerslice</span>
          <span className="badge badge-muted ml-1">v0.3 · Phases 0-3 + 5 + 7</span>
        </div>
        <nav className="flex items-center gap-4 text-sm text-slate-400">
          <Link href="/panel" className="hover:text-slate-200">
            Volunteer panel
          </Link>
          <Link href="/dashboard" className="hover:text-slate-200">
            Dashboard
          </Link>
          <a
            href="https://github.com/harshvardhan9084/fingerslice"
            target="_blank"
            rel="noreferrer"
            className="hover:text-slate-200"
          >
            GitHub
          </a>
        </nav>
      </header>

      <section className="pt-10 pb-12 text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Recognize the <span className="text-emerald-400">device</span>, not the cookie.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-relaxed text-slate-400">
          Open-source, self-hosted device identification that survives cleared storage,
          incognito mode, and browser switching — built with weighted similarity scoring, a
          three-way threshold, and drift tolerance, not one brittle hash. Every decision is
          inspectable, and every visit feeds a labeled dataset.
        </p>
        <p className="mt-3 text-sm text-slate-500">
          The weighted-similarity heuristic targets ≥ 85% correct re-identification (TRD Section
          9); the labeled pairs it accumulates are what train the ML layer toward ~99%.
        </p>
      </section>

      <DemoSection />

      <section className="mt-16">
        <h2 className="text-xl font-semibold">How it works</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {STEPS.map((s) => (
            <div key={s.n} className="card p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-500/15 text-sm font-bold text-emerald-400">
                  {s.n}
                </span>
                <h3 className="font-semibold">{s.title}</h3>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-400">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10 grid gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <h3 className="font-semibold">Starting weights (tunable)</h3>
          <p className="mt-1 text-xs text-slate-500">
            Weight = stability × cross-browser stability × entropy. Timezone and IP are
            penalty-only multipliers — never positive contributors.
          </p>
          <table className="fs-table mt-3">
            <tbody>
              <tr><td>WebGL vendor/renderer</td><td className="mono">{WEIGHTS.webgl.toFixed(2)}</td></tr>
              <tr><td>AudioContext hash</td><td className="mono">{WEIGHTS.audio.toFixed(2)}</td></tr>
              <tr><td>Canvas hash (conditional)</td><td className="mono">{WEIGHTS.canvas.toFixed(2)}</td></tr>
              <tr><td>Installed fonts (Jaccard)</td><td className="mono">{WEIGHTS.fonts.toFixed(2)}</td></tr>
              <tr><td>Hardware cores + RAM</td><td className="mono">{WEIGHTS.hardware.toFixed(2)}</td></tr>
              <tr><td>Screen + depth + DPR</td><td className="mono">{WEIGHTS.screen.toFixed(2)}</td></tr>
            </tbody>
          </table>
        </div>
        <div className="card p-5">
          <h3 className="font-semibold">Decisions</h3>
          <p className="mt-1 text-xs text-slate-500">
            The grey zone between the two thresholds is kept unresolved on purpose: resolving it
            (manually, or with a future model) is exactly what produces labeled training pairs for
            the ML layer.
          </p>
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span><span className="badge badge-matched">matched</span></span>
              <span className="mono text-slate-400">score ≥ {THRESHOLDS.match}</span>
            </div>
            <div className="flex items-center justify-between">
              <span><span className="badge badge-ambiguous">ambiguous</span></span>
              <span className="mono text-slate-400">
                {THRESHOLDS.new} &lt; score &lt; {THRESHOLDS.match}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span><span className="badge badge-new">new</span></span>
              <span className="mono text-slate-400">score ≤ {THRESHOLDS.new}</span>
            </div>
            <div className="flex items-center justify-between border-t border-slate-800 pt-3">
              <span className="text-slate-300">Drift tolerance</span>
              <span className="mono text-slate-400">≤ {THRESHOLDS.maxDriftedSignals} drifted signals</span>
            </div>
          </div>
        </div>
      </section>

      <footer className="mt-14 border-t border-slate-800 pt-6 text-xs leading-relaxed text-slate-500">
        <p>
          <strong className="text-slate-400">Demo privacy:</strong> this instance stores signal
          vectors in a local SQLite database. IPs are never stored — only a salted hash of the /24
          subnet. Timezone and IP act as penalty-only signals. Full records are deletable via the
          dashboard. Treat fingerprint-derived IDs as probabilistic hints, never assertions of
          identity, and get real legal review before pointing this at third-party traffic (PRD,
          Section 8).
        </p>
      </footer>
    </main>
  );
}
