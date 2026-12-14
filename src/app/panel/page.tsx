"use client";

/**
 * Volunteer device panel — TRD Section 9 Method 4, the primary accuracy
 * measurement until real logged-in traffic exists.
 *
 * A volunteer opens this page under a scenario (normally, in incognito, in
 * a second browser, or after clearing storage), says which of their own
 * machines this is, and the page records (a) what the system decided about
 * this visit and (b) the volunteer's self-report. Comparing the two across
 * many volunteers produces the panel match rate — and labeled training
 * pairs for the future ML layer.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { identify, type IdentifyResponse } from "@/sdk/fingerslice";

const SCENARIOS = [
  { value: "normal", label: "Normal visit" },
  { value: "incognito", label: "Incognito / private window" },
  { value: "second-browser", label: "A different browser on the same machine" },
  { value: "cleared-storage", label: "After clearing cookies / site data" },
] as const;

const DEVICE_CLASSES = ["laptop", "desktop", "phone", "tablet"] as const;

type Phase = "loading" | "ready" | "submitting" | "done" | "error";

export default function PanelPage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [identifyError, setIdentifyError] = useState<string | null>(null);
  const [result, setResult] = useState<IdentifyResponse | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);

  const [machineLabel, setMachineLabel] = useState("");
  const [volunteerCode, setVolunteerCode] = useState("");
  const [scenario, setScenario] = useState<string>("normal");
  const [deviceClass, setDeviceClass] = useState<string>("laptop");
  const [osFamily, setOsFamily] = useState("");
  const [browserFamily, setBrowserFamily] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(async () => {
      try {
        const { result } = await identify();
        if (!cancelled) {
          setResult(result);
          setPhase("ready");
        }
      } catch (e) {
        if (!cancelled) {
          setIdentifyError(e instanceof Error ? e.message : String(e));
          setPhase("error");
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit() {
    setPhase("submitting");
    setSubmitError(null);
    try {
      const res = await fetch("/api/panel/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitId: result?.visitId,
          deviceId: result?.deviceId,
          machineLabel,
          volunteerCode,
          scenario,
          deviceClass,
          osFamily,
          browserFamily,
          notes,
        }),
      });
      const json = (await res.json()) as { report?: { id: string }; error?: string };
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      setReportId(json.report?.id ?? null);
      setPhase("done");
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : String(e));
      setPhase("ready");
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-5 pb-16">
      <header className="flex items-center justify-between py-6">
        <div className="flex items-center gap-2.5">
          <Link href="/" className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-lg text-emerald-400"
              aria-hidden
            >
              ✂
            </span>
            <span className="text-lg font-bold tracking-tight">fingerslice</span>
          </Link>
          <span className="badge badge-muted ml-1">volunteer panel</span>
        </div>
        <Link href="/dashboard" className="text-sm text-slate-400 hover:text-slate-200">
          Dashboard
        </Link>
      </header>

      <section className="card p-5">
        <h1 className="text-lg font-bold">Help measure the matcher</h1>
        <p className="mt-2 text-sm text-slate-400">
          Open this page in the scenario you want to test — normally, in an incognito window, in a
          second browser, or right after clearing site data — then tell us which of your machines
          this is. Do it more than once per machine (same label each time) and the dashboard shows
          how often the system recognized it. The signal collection is fully transparent: no full
          IP is stored (only a salted subnet hash), and your reports are pseudonymous.
        </p>
      </section>

      {phase === "loading" && (
        <p className="mt-5 text-sm text-slate-400">Collecting signals…</p>
      )}

      {phase === "error" && (
        <p className="mt-5 rounded-lg border border-red-900/50 bg-red-950/30 p-3 text-sm text-red-300">
          Signal collection failed: {identifyError}
        </p>
      )}

      {result && phase !== "done" && (
        <section className="card mt-5 p-5">
          <p className="text-xs text-slate-500">What the system decided about this visit</p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <span className={`badge badge-${result.decision}`}>{result.decision}</span>
            <span className="text-slate-400">device</span>
            <span className="mono">{shortId(result.deviceId)}</span>
            {result.score != null && (
              <span className="text-slate-400">
                score <span className="mono">{result.score.toFixed(3)}</span>
              </span>
            )}
            {result.hardened && <span className="badge badge-ambiguous">hardened</span>}
          </div>
        </section>
      )}

      {phase === "done" ? (
        <section className="card mt-5 p-6">
          <h2 className="text-base font-bold text-emerald-400">Report recorded</h2>
          <p className="mt-2 text-sm text-slate-300">
            Thanks! Report <span className="mono">{shortId(reportId)}</span> is saved.
          </p>
          <p className="mt-3 text-sm text-slate-400">
            To make it count: visit again from <strong>another browser</strong>, an{" "}
            <strong>incognito window</strong>, or after <strong>clearing site data</strong> — and
            enter the exact same machine label (<span className="mono">{machineLabel}</span>).
            Each repeat tells us whether the system recognized your machine.
          </p>
          <button
            className="btn btn-ghost mt-4 px-3 py-1.5 text-xs"
            onClick={() => {
              setReportId(null);
              setPhase("loading");
              window.location.reload();
            }}
          >
            Submit another report
          </button>
        </section>
      ) : (
        result && (
          <section className="card mt-5 p-5">
            <h2 className="text-base font-bold">Your report</h2>
            <div className="mt-4 grid gap-4">
              <Field
                label="Which of your machines is this? (required)"
                hint="A stable nickname per machine, e.g. home-thinkpad. Same machine = same label, always."
              >
                <input
                  className="input"
                  value={machineLabel}
                  onChange={(e) => setMachineLabel(e.target.value)}
                  placeholder="home-thinkpad"
                  maxLength={80}
                />
              </Field>
              <Field
                label="Your volunteer code (optional)"
                hint="A pseudonym so your reports can be grouped, e.g. vol-arun. Never a real name."
              >
                <input
                  className="input"
                  value={volunteerCode}
                  onChange={(e) => setVolunteerCode(e.target.value)}
                  placeholder="vol-..."
                  maxLength={80}
                />
              </Field>
              <Field label="Scenario for this visit (required)">
                <select
                  className="input"
                  value={scenario}
                  onChange={(e) => setScenario(e.target.value)}
                >
                  {SCENARIOS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Device class (required)">
                <select
                  className="input"
                  value={deviceClass}
                  onChange={(e) => setDeviceClass(e.target.value)}
                >
                  {DEVICE_CLASSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="OS (required)" hint="e.g. Windows 11, macOS 15, Android 14">
                  <input
                    className="input"
                    value={osFamily}
                    onChange={(e) => setOsFamily(e.target.value)}
                    placeholder="Windows 11"
                    maxLength={60}
                  />
                </Field>
                <Field label="Browser (required)" hint="e.g. Chrome 126, Firefox 129, Safari 18">
                  <input
                    className="input"
                    value={browserFamily}
                    onChange={(e) => setBrowserFamily(e.target.value)}
                    placeholder="Chrome 126"
                    maxLength={60}
                  />
                </Field>
              </div>
              <Field label="Notes (optional)">
                <textarea
                  className="input min-h-20"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={500}
                  placeholder="Anything unusual — VPN on, extension installed, …"
                />
              </Field>
              {submitError && (
                <p className="rounded-lg border border-red-900/50 bg-red-950/30 p-3 text-sm text-red-300">
                  {submitError}
                </p>
              )}
              <button
                className="btn btn-primary"
                disabled={
                  phase === "submitting" ||
                  !machineLabel.trim() ||
                  !osFamily.trim() ||
                  !browserFamily.trim()
                }
                onClick={() => void submit()}
              >
                {phase === "submitting" ? "Submitting…" : "Submit report"}
              </button>
            </div>
          </section>
        )
      )}
    </main>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-300">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

function shortId(id: string | null | undefined): string {
  if (!id) return "—";
  return id.length > 14 ? `${id.slice(0, 14)}…` : id;
}
