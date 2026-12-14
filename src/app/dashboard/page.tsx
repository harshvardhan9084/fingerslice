"use client";

/**
 * Operator dashboard: health stats, device list, raw visit log, the
 * ambiguous queue with manual resolution — the resolution actions are the
 * labeled-data generation step (TRD Section 11), so they sit first-class —
 * and the accuracy loop (TRD Section 9 Methods 2 and 4).
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface Stats {
  totalDevices: number;
  totalVisits: number;
  decisions: { matched: number; new: number; ambiguous: number };
  openAmbiguous: number;
  ambiguousRate: number;
  matchRate: number;
}

interface DeviceRow {
  id: string;
  webglRenderer: string | null;
  webglVendor: string | null;
  screenWidth: number | null;
  screenHeight: number | null;
  timezone: string | null;
  platform: string | null;
  uaFamilies: string;
  privacyHardened: boolean;
  visitCount: number;
  firstSeen: string;
  lastSeen: string;
  visits: Array<{ decision: string; score: number | null }>;
}

interface VisitRow {
  id: string;
  decision: string;
  score: number | null;
  uaFamily: string | null;
  bucketKey: string | null;
  driftedSignals: string | null;
  createdAt: string;
  device: { id: string; webglRenderer: string | null; timezone: string | null } | null;
}

interface AmbiguousRow {
  id: string;
  visitId: string;
  status: string;
  candidateScores: string;
  note: string | null;
  chosenDeviceId: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

interface Accuracy {
  windowDays: number;
  loginCorrelated: {
    groups: number;
    events: number;
    correct: number;
    rate: number | null;
    caveat: string;
  };
  panel: {
    groups: number;
    events: number;
    correct: number;
    rate: number | null;
    machines: number;
    reports: number;
  };
}

interface PanelReportRow {
  id: string;
  visitId: string;
  deviceId: string | null;
  volunteerCode: string | null;
  machineLabel: string;
  scenario: string;
  deviceClass: string;
  osFamily: string;
  browserFamily: string;
  createdAt: string;
}

type Tab = "devices" | "visits" | "ambiguous" | "accuracy";

export default function DashboardPage() {
  const [tab, setTab] = useState<Tab>("devices");
  const [stats, setStats] = useState<Stats | null>(null);
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [visits, setVisits] = useState<VisitRow[]>([]);
  const [ambiguous, setAmbiguous] = useState<AmbiguousRow[]>([]);
  const [accuracy, setAccuracy] = useState<Accuracy | null>(null);
  const [panelReports, setPanelReports] = useState<PanelReportRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, d, v, a, acc, pr] = await Promise.all([
        fetch("/api/stats").then((r) => r.json()),
        fetch("/api/devices").then((r) => r.json()),
        fetch("/api/visits").then((r) => r.json()),
        fetch("/api/ambiguous").then((r) => r.json()),
        fetch("/api/accuracy").then((r) => r.json()),
        fetch("/api/panel/reports").then((r) => r.json()),
      ]);
      setStats(s as Stats);
      setDevices((d as { devices: DeviceRow[] }).devices);
      setVisits((v as { visits: VisitRow[] }).visits);
      setAmbiguous((a as { cases: AmbiguousRow[] }).cases);
      setAccuracy(acc as Accuracy);
      setPanelReports((pr as { reports: PanelReportRow[] }).reports);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    // Initial load via microtask + poll every 15s — setStates happen in
    // callbacks, not synchronously in the effect body.
    const t0 = queueMicrotask(() => void refresh());
    const interval = setInterval(() => void refresh(), 15000);
    return () => {
      clearInterval(interval);
      void t0;
    };
  }, [refresh]);

  async function resolveCase(id: string, action: "merge" | "new") {
    setBusy(true);
    try {
      await fetch(`/api/ambiguous/${id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function deleteDevice(id: string) {
    setBusy(true);
    try {
      await fetch(`/api/devices/${id}`, { method: "DELETE" });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-5 pb-16">
      <header className="flex items-center justify-between py-6">
        <div className="flex items-center gap-2.5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-lg text-emerald-400" aria-hidden>
              ✂
            </span>
            <span className="text-lg font-bold tracking-tight">fingerslice</span>
          </Link>
          <span className="badge badge-muted ml-1">dashboard</span>
        </div>
        <div className="flex items-center gap-4 text-sm text-slate-400">
          <button className="btn btn-ghost" onClick={() => void refresh()} disabled={busy}>
            Refresh
          </button>
          <Link href="/" className="hover:text-slate-200">
            Demo
          </Link>
        </div>
      </header>

      {error && (
        <p className="rounded-lg border border-red-900/50 bg-red-950/30 p-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {stats && (
        <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Devices" value={stats.totalDevices} />
          <Stat label="Visits" value={stats.totalVisits} />
          <Stat label="Matched" value={stats.decisions.matched} tone="emerald" />
          <Stat label="New" value={stats.decisions.new} tone="blue" />
          <Stat
            label="Ambiguous"
            value={stats.decisions.ambiguous}
            tone="amber"
            sub={`${stats.openAmbiguous} open`}
          />
          <div className="card p-4">
            <p className="text-xs text-slate-500">match / ambiguous rate</p>
            <p className="mt-1 text-xl font-bold text-emerald-400">{stats.matchRate}%</p>
            <p className="text-xs text-slate-400">{stats.ambiguousRate}% grey zone</p>
          </div>
        </section>
      )}

      {stats && stats.totalVisits === 0 && (
        <section className="card mt-6 border-emerald-900/50 bg-emerald-950/20 p-5">
          <h2 className="font-semibold">Make the dashboard come alive</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            This database is empty. Run{" "}
            <code className="mono rounded bg-slate-900 px-1.5 py-0.5 text-emerald-300">npm run demo</code>{" "}
            in a second terminal — it replays a realistic multi-device story (repeat visits,
            cross-browser returns, an absorbed screen change, one grey-zone case, login links and
            volunteer panel reports) through the real pipeline. Or open the{" "}
            <Link href="/" className="text-emerald-400 hover:underline">
              live demo
            </Link>{" "}
            and run identification in this very browser.
          </p>
        </section>
      )}

      <nav className="mt-8 flex gap-1 border-b border-slate-800">
        {(
          [
            ["devices", `Devices (${devices.length})`],
            ["visits", `Visits (${visits.length})`],
            ["ambiguous", `Ambiguous queue (${ambiguous.filter((c) => c.status === "open").length})`],
            ["accuracy", "Accuracy"],
          ] as Array<[Tab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium transition ${
              tab === key
                ? "border-emerald-400 text-emerald-300"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "accuracy" && accuracy && (
        <section className="mt-5 space-y-5">
          <p className="text-sm text-slate-400">
            The TRD Section 9 measurement loop. Method 2 (login-correlated) becomes meaningful
            once real users log in from more than one browser; Method 4 (volunteer panel) is the
            primary accuracy number until then — recruit volunteers to the{" "}
            <Link href="/panel" className="text-emerald-400 hover:underline">
              /panel page
            </Link>
            , and each repeat visit with the same machine label becomes a judged event. Export the
            labeled pairs for ML training at{" "}
            <a className="text-emerald-400 hover:underline" href="/api/export/pairs">
              /api/export/pairs
            </a>
            .
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="card p-5">
              <p className="text-xs text-slate-500">
                Method 2 · login-correlated ({accuracy.windowDays}-day window)
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-400">
                {accuracy.loginCorrelated.rate != null
                  ? `${(accuracy.loginCorrelated.rate * 100).toFixed(1)}%`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {accuracy.loginCorrelated.correct}/{accuracy.loginCorrelated.events} repeat logins
                on the anchor device · {accuracy.loginCorrelated.groups} users with repeat logins
              </p>
              <p className="mt-2 text-xs text-slate-500">{accuracy.loginCorrelated.caveat}</p>
            </div>
            <div className="card p-5">
              <p className="text-xs text-slate-500">
                Method 4 · volunteer panel ({accuracy.windowDays}-day window)
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-400">
                {accuracy.panel.rate != null ? `${(accuracy.panel.rate * 100).toFixed(1)}%` : "—"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {accuracy.panel.correct}/{accuracy.panel.events} repeat reports on the anchor
                device · {accuracy.panel.groups} machines with repeat reports ·{" "}
                {accuracy.panel.reports} reports total
              </p>
              <p className="mt-2 text-xs text-slate-500">
                TRD target: ≥ 85%. A rate below target means weights need retuning against the
                labeled pairs.
              </p>
            </div>
          </div>
          <div className="card overflow-x-auto p-2">
            <table className="fs-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Machine label</th>
                  <th>Volunteer</th>
                  <th>Scenario</th>
                  <th>Class</th>
                  <th>OS</th>
                  <th>Browser</th>
                  <th>System device</th>
                </tr>
              </thead>
              <tbody>
                {panelReports.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-slate-500">
                      No panel reports yet — share the /panel page with volunteers.
                    </td>
                  </tr>
                )}
                {panelReports.map((r) => (
                  <tr key={r.id}>
                    <td className="text-slate-400">{when(r.createdAt)}</td>
                    <td className="mono">{r.machineLabel}</td>
                    <td>{r.volunteerCode ?? "—"}</td>
                    <td>{r.scenario}</td>
                    <td>{r.deviceClass}</td>
                    <td>{r.osFamily}</td>
                    <td>{r.browserFamily}</td>
                    <td className="mono">{shortId(r.deviceId)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "devices" && (
        <section className="card mt-5 overflow-x-auto p-2">
          <table className="fs-table">
            <thead>
              <tr>
                <th>Device</th>
                <th>GPU renderer</th>
                <th>Screen</th>
                <th>Timezone</th>
                <th>UA families</th>
                <th>Visits</th>
                <th>Last seen</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {devices.length === 0 && (
                <tr><td colSpan={8} className="text-slate-500">No devices yet — run <span className="mono">npm run demo</span>, or visit the <Link href="/" className="text-emerald-400 hover:underline">live demo</Link>.</td></tr>
              )}
              {devices.map((d) => (
                <tr key={d.id}>
                  <td>
                    <span className="mono">{shortId(d.id)}</span>
                    {d.privacyHardened && <span className="badge badge-ambiguous ml-2">hardened</span>}
                  </td>
                  <td className="max-w-52 truncate text-slate-300" title={d.webglRenderer ?? ""}>
                    {d.webglRenderer ?? "—"}
                  </td>
                  <td className="mono">
                    {d.screenWidth && d.screenHeight ? `${d.screenWidth}×${d.screenHeight}` : "—"}
                  </td>
                  <td>{d.timezone ?? "—"}</td>
                  <td>{safeParse(d.uaFamilies, [] as string[]).join(", ") || "—"}</td>
                  <td className="mono">{d.visitCount}</td>
                  <td className="text-slate-400">{when(d.lastSeen)}</td>
                  <td>
                    <button
                      className="btn btn-danger-ghost px-2 py-1 text-xs"
                      disabled={busy}
                      onClick={() => void deleteDevice(d.id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === "visits" && (
        <section className="card mt-5 overflow-x-auto p-2">
          <table className="fs-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Decision</th>
                <th>Score</th>
                <th>UA family</th>
                <th>Bucket</th>
                <th>Drift absorbed</th>
                <th>Device</th>
              </tr>
            </thead>
            <tbody>
              {visits.length === 0 && (
                <tr><td colSpan={7} className="text-slate-500">No visits yet — run <span className="mono">npm run demo</span> or identify yourself on the <Link href="/" className="text-emerald-400 hover:underline">landing page</Link>.</td></tr>
              )}
              {visits.map((v) => (
                <tr key={v.id}>
                  <td className="text-slate-400">{when(v.createdAt)}</td>
                  <td><span className={`badge badge-${v.decision}`}>{v.decision}</span></td>
                  <td className="mono">{v.score != null ? v.score.toFixed(3) : "—"}</td>
                  <td>{v.uaFamily ?? "—"}</td>
                  <td className="mono max-w-48 truncate text-xs text-slate-500" title={v.bucketKey ?? ""}>
                    {v.bucketKey ?? "—"}
                  </td>
                  <td className="text-xs text-slate-400">
                    {safeParse(v.driftedSignals ?? "[]", [] as string[]).join(", ") || "—"}
                  </td>
                  <td className="mono">{v.device ? shortId(v.device.id) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === "ambiguous" && (
        <section className="mt-5 space-y-4">
          <p className="text-sm text-slate-400">
            Every case below is a visit the heuristic could not decide confidently. Resolving one
            — merge into a candidate, or declare it a new device — converts it into a labeled
            training pair for the future matching model.
          </p>
          {ambiguous.length === 0 && (
            <div className="card p-6 text-sm text-slate-500">
              Queue is empty. Ambiguous cases appear here when a visit&apos;s best score lands in
              the grey zone.
            </div>
          )}
          {ambiguous.map((c) => {
            const candidates = safeParse(c.candidateScores, [] as Array<{ deviceId: string; score: number }>).sort(
              (a, b) => b.score - a.score,
            );
            return (
              <div key={c.id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm">
                    <span className={`badge badge-${c.status === "open" ? "ambiguous" : "matched"}`}>
                      {c.status}
                    </span>
                    <span className="ml-3 text-slate-500">visit</span>{" "}
                    <span className="mono">{shortId(c.visitId)}</span>
                    <span className="ml-3 text-slate-500">{when(c.createdAt)}</span>
                  </div>
                  {c.status === "open" ? (
                    <div className="flex gap-2">
                      <button
                        className="btn btn-primary px-3 py-1.5 text-xs"
                        disabled={busy}
                        onClick={() => void resolveCase(c.id, "merge")}
                      >
                        Merge into top candidate
                      </button>
                      <button
                        className="btn btn-ghost px-3 py-1.5 text-xs"
                        disabled={busy}
                        onClick={() => void resolveCase(c.id, "new")}
                      >
                        New device
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-500">
                      resolved {c.resolvedAt ? when(c.resolvedAt) : ""} →{" "}
                      <span className="mono">{shortId(c.chosenDeviceId)}</span>
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {candidates.map((cd) => (
                    <span key={cd.deviceId} className="mono rounded-md bg-slate-800/60 px-2 py-1 text-xs text-slate-300">
                      {shortId(cd.deviceId)} · {cd.score.toFixed(3)}
                    </span>
                  ))}
                  {candidates.length === 0 && (
                    <span className="text-xs text-slate-500">no stored candidates</span>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </main>
  );
}

function Stat({
  label,
  value,
  tone,
  sub,
}: {
  label: string;
  value: number;
  tone?: "emerald" | "blue" | "amber";
  sub?: string;
}) {
  const color =
    tone === "emerald" ? "text-emerald-400" : tone === "blue" ? "text-blue-400" : tone === "amber" ? "text-amber-400" : "text-slate-100";
  return (
    <div className="card p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-xl font-bold ${color}`}>{value}</p>
      {sub && <p className="text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

function shortId(id: string | null | undefined): string {
  if (!id) return "—";
  return id.length > 14 ? `${id.slice(0, 14)}…` : id;
}

function when(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function safeParse<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}
