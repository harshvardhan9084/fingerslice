/**
 * fingerslice e2e — drives the real /api/identify pipeline on localhost:3000
 * and asserts every TRD behavior:
 *   A. first visit -> new device + Phase 0 cookie set
 *   B. same visit + cookie -> matched (cookie bucket)
 *   C. same visit, cookie ignored (incognito) -> matched (WebGL bucket)
 *   D. different UA family, canvas+fonts dropped -> matched (conditional canvas)
 *   E. confident match with 2 drifted signals -> matched + canonical updated
 *   F. same GPU bucket, audio+fonts disagree -> ambiguous case + resolvable
 *   G. different GPU/audio/hardware -> new device
 *   H. deletion path works; stats endpoints consistent
 */

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
let failures = 0;

function assert(cond, label, extra = "") {
  if (cond) console.log(`  PASS  ${label}`);
  else {
    failures++;
    console.log(`  FAIL  ${label} ${extra}`);
  }
}

function makeVector(overrides = {}) {
  return {
    webgl: {
      vendor: "Google Inc. (NVIDIA)",
      renderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)",
      paramsHash: "ph_aaa111",
    },
    canvas: { hash: "ch_canvashash01", noise: false },
    audio: { hash: "ah_audiohash0001", noise: false },
    fonts: ["Arial", "Georgia", "Times New Roman", "Verdana", "Courier New", "Impact", "Tahoma"],
    hardware: { concurrency: 8, deviceMemory: 8 },
    screen: { width: 1920, height: 1080, depth: 24, pixelRatio: 1 },
    timezone: "Asia/Kolkata",
    languages: "en-IN,en",
    platform: "Win32",
    touchPoints: 0,
    ...overrides,
  };
}

async function identify({ vector, ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36", cookie, ignoreCookie = false }) {
  const headers = { "Content-Type": "application/json", "User-Agent": ua };
  if (cookie) headers["Cookie"] = cookie;
  const res = await fetch(`${BASE}/api/identify`, {
    method: "POST",
    headers,
    body: JSON.stringify({ vector, ignoreCookie }),
  });
  const setCookie = res.headers.get("set-cookie");
  const json = await res.json();
  return { res, json, setCookie };
}

async function main() {
  console.log("A. first visit -> new");
  const a = await identify({ vector: makeVector() });
  assert(a.res.status === 200, "A1 200 OK");
  assert(a.json.decision === "new", "A2 decision=new", JSON.stringify(a.json.decision));
  const D1 = a.json.deviceId;
  assert(Boolean(D1), "A3 device created");
  const cookieA = (a.setCookie ?? "").split(";")[0];
  assert(cookieA.startsWith("fs_vid=fsv_"), "A4 phase-0 cookie set", cookieA);

  console.log("B. same vector + cookie -> matched");
  const b = await identify({ vector: makeVector(), cookie: cookieA });
  assert(b.json.decision === "matched", "B1 decision=matched", b.json.decision);
  assert(b.json.deviceId === D1, "B2 same device id");
  assert(b.json.bucketKey?.startsWith("cookie:"), "B3 cookie bucket used", b.json.bucketKey);

  console.log("C. incognito (cookie ignored) -> matched by signals alone");
  const c = await identify({ vector: makeVector(), ignoreCookie: true });
  assert(c.json.decision === "matched", "C1 decision=matched", c.json.decision);
  assert(c.json.deviceId === D1, "C2 same device id");
  assert(c.json.bucketKey?.startsWith("webgl:"), "C3 webgl bucket used", c.json.bucketKey);
  assert(c.json.score >= 0.999, "C4 near-perfect score", String(c.json.score));

  console.log("D. cross-browser (Firefox UA, canvas+fonts dropped) -> matched");
  const d = await identify({
    vector: makeVector({ canvas: { hash: null, noise: false }, fonts: null }),
    ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0",
    ignoreCookie: true,
  });
  assert(d.json.decision === "matched", "D1 decision=matched", d.json.decision);
  const canvasScore = (d.json.winningBreakdown ?? []).find((s) => s.key === "canvas");
  assert(canvasScore?.skipped === true, "D2 canvas skipped by conditional rule", JSON.stringify(canvasScore));
  assert(d.json.score >= 0.95, "D3 cross-browser score stays high", String(d.json.score));

  console.log("E. drift tolerance (screen + concurrency changed, <=2 signals)");
  const e = await identify({
    vector: makeVector({
      screen: { width: 1366, height: 768, depth: 24, pixelRatio: 1 },
      hardware: { concurrency: 4, deviceMemory: 8 },
    }),
    ignoreCookie: true,
  });
  assert(e.json.decision === "matched", "E1 decision=matched", e.json.decision);
  assert(
    Array.isArray(e.json.driftedSignals) && e.json.driftedSignals.includes("screen") && e.json.driftedSignals.includes("hardware"),
    "E2 driftedSignals reported",
    JSON.stringify(e.json.driftedSignals),
  );
  const devE = await fetch(`${BASE}/api/devices`).then((r) => r.json());
  const updated = devE.devices.find((x) => x.id === D1);
  assert(updated?.screenHeight === 768 && updated?.hardwareConcurrency === 4, "E3 canonical record absorbed drift", JSON.stringify({ h: updated?.screenHeight, c: updated?.hardwareConcurrency }));

  console.log("F. grey zone -> ambiguous case + manual resolution");
  // NOTE: E's drift moved the canonical record to 1366x768 / 4 cores; F keeps
  // those values and differs only on audio + fonts -> 2 of 6 signals, which
  // lands the score in the grey zone rather than below the low threshold.
  const f = await identify({
    vector: makeVector({
      screen: { width: 1366, height: 768, depth: 24, pixelRatio: 1 },
      hardware: { concurrency: 4, deviceMemory: 8 },
      audio: { hash: "ah_DIFFERENTaudio", noise: false },
      fonts: ["DejaVu Sans", "Liberation Serif", "Noto Sans"],
    }),
    ignoreCookie: true,
  });
  assert(f.json.decision === "ambiguous", "F1 decision=ambiguous", f.json.decision);
  assert(Boolean(f.json.ambiguousCaseId), "F2 ambiguous case queued");
  const grey = f.json.score;
  assert(grey > 0.58 && grey < 0.82, "F3 score inside grey zone", String(grey));
  const resolveRes = await fetch(`${BASE}/api/ambiguous/${f.json.ambiguousCaseId}/resolve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "merge" }),
  });
  const resolved = await resolveRes.json();
  assert(resolveRes.status === 200, "F4 resolve->merge 200", JSON.stringify(resolved));
  assert(resolved.deviceId === D1, "F5 merged into top-scoring candidate");

  console.log("G. genuinely different device -> new");
  const g = await identify({
    vector: makeVector({
      webgl: { vendor: "Apple", renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)", paramsHash: "ph_bbb222" },
      audio: { hash: "ah_machash", noise: false },
      hardware: { concurrency: 10, deviceMemory: 16 },
      screen: { width: 3456, height: 2234, depth: 30, pixelRatio: 2 },
      platform: "MacIntel",
      languages: "en-US",
      timezone: "America/New_York",
      fonts: ["Menlo", "Monaco", "Helvetica Neue"],
    }),
    ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
    ignoreCookie: true,
  });
  assert(g.json.decision === "new", "G1 decision=new", g.json.decision);
  const D3 = g.json.deviceId;
  const g2 = await identify({
    vector: makeVector({
      webgl: { vendor: "Apple", renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)", paramsHash: "ph_bbb222" },
      audio: { hash: "ah_machash", noise: false },
      hardware: { concurrency: 10, deviceMemory: 16 },
      screen: { width: 3456, height: 2234, depth: 30, pixelRatio: 2 },
      platform: "MacIntel",
      languages: "en-US",
      timezone: "Europe/Paris", // traveled: penalty-only signal must apply
      fonts: ["Menlo", "Monaco", "Helvetica Neue"],
    }),
    ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
    ignoreCookie: true,
  });
  assert(g2.json.decision === "matched" && g2.json.deviceId === D3, "G2 mac visit abroad still matches");
  assert(g2.json.score >= 0.9 && g2.json.score < 1, "G3 timezone change applied penalty", String(g2.json.score));

  console.log("H. privacy-hardened noise flag + stats + deletion");
  const h = await identify({
    vector: makeVector({ canvas: { hash: "noise", noise: true }, audio: { hash: "noise", noise: true } }),
    ignoreCookie: true,
  });
  const hbd = (h.json.winningBreakdown ?? []);
  assert(h.json.hardened === true, "H1 hardened flag returned");
  assert(hbd.find((s) => s.key === "canvas")?.skipped === true, "H2 noisy canvas skipped");
  const stats = await fetch(`${BASE}/api/stats`).then((r) => r.json());
  assert(stats.totalDevices >= 2, "H3 stats devices >= 2", JSON.stringify(stats));
  assert(stats.totalVisits >= 9, "H4 stats visits counted", JSON.stringify(stats));
  const del = await fetch(`${BASE}/api/devices/${D3}`, { method: "DELETE" });
  const delJson = await del.json();
  assert(del.status === 200 && delJson.deleted === D3, "H5 deletion path works");
  const bad = await fetch(`${BASE}/api/identify`, { method: "POST", body: "not json" });
  assert(bad.status === 400, "H6 malformed body -> 400");

  console.log(failures === 0 ? "\nALL E2E CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("e2e crashed:", e);
  process.exit(1);
});
