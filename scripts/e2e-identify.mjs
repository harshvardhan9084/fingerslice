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
 *   I–J. accuracy loop (Methods 2 + 4) + labeled-pair export
 *   K. embed mode — /fingerslice.js bundle + cross-origin CORS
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

  // Regression guard: the queue GET must hit the live DB, not a build-time
  // static snapshot (a zero-argument GET is otherwise prerendered as static
  // under cacheComponents — /api/stats had the same bug).
  const queue = await fetch(`${BASE}/api/ambiguous`).then((r) => r.json());
  const resolvedCase = (queue.cases ?? []).find((c) => c.id === f.json.ambiguousCaseId);
  assert(Boolean(resolvedCase), "F6 GET /api/ambiguous serves live data", "resolved case missing from queue");
  assert(resolvedCase?.status === "merged", "F7 queue reflects the resolution", JSON.stringify(resolvedCase?.status));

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

  // Sections I and J are self-contained: they create their own machines
  // with fresh vectors, because sections E (drift) and F (manual merge)
  // legitimately mutate D1's canonical vector along the way.
  const aliceDesktop = () =>
    makeVector({
      webgl: { vendor: "Google Inc. (AMD)", renderer: "ANGLE (AMD, AMD Radeon Pro 5500M Direct3D11 vs_5_0 ps_5_0, D3D11)", paramsHash: "ph_alice11" },
      hardware: { concurrency: 12, deviceMemory: 16 },
      screen: { width: 1680, height: 1050, depth: 24, pixelRatio: 1 },
      fonts: ["Arial", "Georgia", "Segoe UI", "Tahoma", "Verdana"],
    });

  console.log("I. login-correlated validation (TRD Section 9 Method 2)");
  const ia = await identify({ vector: aliceDesktop() });
  assert(ia.json.decision === "new", "I1 alice machine -> new", ia.json.decision);
  const DA = ia.json.deviceId;
  const cookieAlice = (ia.setCookie ?? "").split(";")[0];
  const LINKS = `${BASE}/api/link`;

  const i1res = await fetch(LINKS, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookieAlice },
    body: JSON.stringify({ userId: "e2e-alice", visitId: ia.json.visitId }),
  });
  const i1 = await i1res.json();
  assert(i1res.status === 200 && i1.created === true, "I2 link via cookie -> created", JSON.stringify(i1));
  assert(i1.link?.deviceId === DA, "I2b linked to alice's device", JSON.stringify(i1.link));

  // Re-linking the exact same (user, device, visit) is a no-op.
  const i2res = await fetch(LINKS, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookieAlice },
    body: JSON.stringify({ userId: "e2e-alice", visitId: ia.json.visitId }),
  });
  const i2 = await i2res.json();
  assert(i2.created === false, "I3 duplicate link is idempotent", JSON.stringify(i2));

  // Second login event: same machine, incognito (no cookie). The system
  // must re-identify it — a "correct" pre-match for Method 2.
  const i3id = await identify({ vector: aliceDesktop(), ignoreCookie: true });
  assert(i3id.json.decision === "matched" && i3id.json.deviceId === DA,
    "I4 incognito login resolves to same device", JSON.stringify([i3id.json.decision, i3id.json.deviceId]));
  const i3res = await fetch(LINKS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "e2e-alice", deviceId: i3id.json.deviceId, visitId: i3id.json.visitId }),
  });
  const i3 = await i3res.json();
  assert(i3res.status === 200 && i3.created === true, "I5 second login event recorded", JSON.stringify(i3));

  const acc1 = await fetch(`${BASE}/api/accuracy`).then((r) => r.json());
  assert(acc1.loginCorrelated?.groups >= 1, "I6 login metric has computable groups", JSON.stringify(acc1.loginCorrelated));
  assert(acc1.loginCorrelated?.rate === 1, "I7 alice fully consolidated -> rate 1", JSON.stringify(acc1.loginCorrelated));

  // A user whose second login forks into a new device record is a MISS.
  const carolLinux = await identify({
    vector: makeVector({
      webgl: { vendor: "Mesa/X.org", renderer: "ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL 4.6)", paramsHash: "ph_ccc333" },
      hardware: { concurrency: 4, deviceMemory: null },
      screen: { width: 2560, height: 1440, depth: 24, pixelRatio: 1 },
      platform: "Linux x86_64",
      languages: "en-GB",
      fonts: ["DejaVu Sans", "Liberation Sans", "Noto Sans"],
    }),
    ua: "Mozilla/5.0 (X11; Linux x86_64; rv:129.0) Gecko/20100101 Firefox/129.0",
    ignoreCookie: true,
  });
  assert(carolLinux.json.decision === "new", "I8 carol first machine -> new", carolLinux.json.decision);
  const carolRyzen = await identify({
    vector: makeVector({
      webgl: { vendor: "Google Inc. (NVIDIA)", renderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)", paramsHash: "ph_ryzen9" },
      audio: { hash: "ah_ryzen", noise: false },
      hardware: { concurrency: 16, deviceMemory: 32 },
      screen: { width: 2560, height: 1440, depth: 24, pixelRatio: 1.5 },
      fonts: ["Arial", "Segoe UI Variable", "Consolas"],
    }),
    ignoreCookie: true,
  });
  assert(carolRyzen.json.decision === "new", "I9 carol second machine -> new", carolRyzen.json.decision);
  await fetch(LINKS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "e2e-carol", deviceId: carolLinux.json.deviceId, visitId: carolLinux.json.visitId }),
  });
  await fetch(LINKS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "e2e-carol", deviceId: carolRyzen.json.deviceId, visitId: carolRyzen.json.visitId }),
  });
  const acc2 = await fetch(`${BASE}/api/accuracy`).then((r) => r.json());
  assert(acc2.loginCorrelated?.groups >= 2, "I10 two users with repeat logins", JSON.stringify(acc2.loginCorrelated));
  // alice contributes 1/1 correct, carol 0/1 -> overall 0.5 on the fresh db.
  assert(acc2.loginCorrelated?.rate === 0.5, "I11 forked login lowers accuracy to 0.5", JSON.stringify(acc2.loginCorrelated));

  console.log("J. volunteer panel (Method 4) + ML pair export (Section 11)");
  const thinkpad = () =>
    makeVector({
      webgl: { vendor: "Google Inc. (Intel)", renderer: "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)", paramsHash: "ph_tp0042" },
      screen: { width: 1920, height: 1080, depth: 24, pixelRatio: 2 },
      fonts: ["Arial", "Calibri", "Cambria", "Segoe UI"],
    });
  const jVisit1 = await identify({ vector: thinkpad() });
  assert(jVisit1.json.decision === "new", "J1 thinkpad first visit -> new", jVisit1.json.decision);
  const j1res = await fetch(`${BASE}/api/panel/report`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      visitId: jVisit1.json.visitId,
      deviceId: jVisit1.json.deviceId,
      machineLabel: "e2e-thinkpad",
      volunteerCode: "vol-e2e",
      scenario: "cleared-storage",
      deviceClass: "laptop",
      osFamily: "Windows 11",
      browserFamily: "Chrome 126",
    }),
  });
  const j1 = await j1res.json();
  assert(j1res.status === 200 && j1.report?.machineLabel === "e2e-thinkpad", "J2 panel report accepted", JSON.stringify(j1));

  const jVisit2 = await identify({ vector: thinkpad(), ignoreCookie: true });
  const j2res = await fetch(`${BASE}/api/panel/report`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      visitId: jVisit2.json.visitId,
      deviceId: jVisit2.json.deviceId,
      machineLabel: "e2e-thinkpad",
      volunteerCode: "vol-e2e",
      scenario: "second-browser",
      deviceClass: "laptop",
      osFamily: "Windows 11",
      browserFamily: "Firefox 129",
    }),
  });
  assert(j2res.status === 200, "J3 repeat report accepted");
  assert(jVisit2.json.decision === "matched" && jVisit2.json.deviceId === jVisit1.json.deviceId,
    "J4 repeat visit re-identified", JSON.stringify([jVisit2.json.decision, jVisit2.json.deviceId]));

  const acc3 = await fetch(`${BASE}/api/accuracy`).then((r) => r.json());
  assert(acc3.panel?.groups >= 1, "J5 panel metric computable", JSON.stringify(acc3.panel));
  assert(acc3.panel?.rate === 1, "J6 panel rate 1 for consolidated machine", JSON.stringify(acc3.panel));
  assert(acc3.panel?.reports >= 2, "J7 panel reports counted", JSON.stringify(acc3.panel));

  const jBad = await fetch(`${BASE}/api/panel/report`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ machineLabel: "x", scenario: "nonsense", deviceClass: "laptop", osFamily: "os", browserFamily: "br" }),
  });
  assert(jBad.status === 400, "J8 invalid scenario rejected");

  const exportRes = await fetch(`${BASE}/api/export/pairs`);
  const exportText = await exportRes.text();
  const lines = exportText.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert(exportRes.status === 200 && lines.length >= 3, "J9 pair export yields lines", String(lines.length));
  const sources = new Set(lines.map((l) => l.source));
  assert(sources.has("login"), "J10 login pairs exported");
  assert(sources.has("panel"), "J11 panel pairs exported");
  const carolPair = lines.find((l) => l.source === "login" && l.sameDevice === false);
  assert(Boolean(carolPair), "J12 forked login exported as a negative pair");
  const alicePair = lines.find((l) => l.source === "login" && l.sameDevice === true);
  assert(Boolean(alicePair) && alicePair.vectors?.a && alicePair.vectors?.b, "J13 consolidated login exported with raw vectors");
  assert(lines.every((l) => typeof l.sameDevice === "boolean"), "J14 every pair carries a boolean label");

  const panelPage = await fetch(`${BASE}/panel`);
  assert(panelPage.status === 200, "J15 /panel page renders");
  const reportsList = await fetch(`${BASE}/api/panel/reports`).then((r) => r.json());
  assert(reportsList.reports?.length >= 2, "J16 reports list endpoint works");

  // K. embed mode — the drop-in browser bundle served to other-origin sites
  console.log("\nK. embed mode — bundle + CORS");

  const bundleRes = await fetch(`${BASE}/fingerslice.js`);
  const bundleText = await bundleRes.text();
  assert(
    bundleRes.status === 200 && bundleText.length > 1000 && bundleText.includes("identify"),
    "K1 /fingerslice.js bundle served",
    `${bundleRes.status}, ${bundleText.length} bytes`,
  );

  const preflight = await fetch(`${BASE}/api/identify`, {
    method: "OPTIONS",
    headers: { Origin: "https://partner-site.example", "Access-Control-Request-Method": "POST" },
  });
  assert(preflight.status === 204, "K2 CORS preflight answered 204", String(preflight.status));
  assert(
    preflight.headers.get("access-control-allow-origin") === "*",
    "K3 preflight allows any origin by default",
    String(preflight.headers.get("access-control-allow-origin")),
  );

  const embedPost = await fetch(`${BASE}/api/identify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://partner-site.example",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    },
    body: JSON.stringify({ vector: makeVector() }),
  });
  assert(
    embedPost.headers.get("access-control-allow-origin") === "*",
    "K4 cross-origin POST carries the CORS header",
  );
  const embedJson = await embedPost.json();
  assert(
    ["matched", "new", "ambiguous"].includes(embedJson.decision),
    "K5 embed POST returns a valid decision",
    embedJson.decision,
  );

  console.log(failures === 0 ? "\nALL E2E CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("e2e crashed:", e);
  process.exit(1);
});
