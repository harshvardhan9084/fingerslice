/**
 * fingerslice demo traffic — seeds a realistic multi-device story through the
 * REAL /api/identify pipeline (not direct DB writes), so a fresh clone shows a
 * meaningful dashboard immediately.
 *
 * The story (six machines, ~20 visits):
 *   D1  win-tower      Chrome, repeat visits + one screen drift (absorbed)
 *   D2  win-laptop     Edge, returns via Firefox (cross-browser conditional canvas)
 *   D3  macbook-air    Safari, incognito return (signal-only match)
 *   D4  linux-desktop  Firefox, second visit differs on audio+fonts -> grey zone
 *   D5  android-phone  Chrome mobile, quick reload (cookie bucket)
 *   D6  hardened-mac   Brave with randomized canvas/audio -> privacy-hardened flag
 * plus two login links (TRD §9 Method 2) and four volunteer panel reports
 * (Method 4), so the Accuracy tab has live numbers too.
 *
 * Usage:  npm run dev   (or npm run build && npm run start)  then:  npm run demo
 * Env:    DEMO_BASE=http://localhost:3000
 */

const BASE = process.env.DEMO_BASE ?? "http://localhost:3000";

const WIN_FONTS = [
  "Arial", "Arial Black", "Calibri", "Cambria", "Consolas", "Courier New",
  "Georgia", "Impact", "Segoe UI", "Tahoma", "Times New Roman", "Verdana",
];
const MAC_FONTS = [
  "American Typewriter", "Andale Mono", "Arial", "Avenir", "Avenir Next",
  "Courier New", "Geneva", "Helvetica Neue", "Menlo", "Monaco", "Times New Roman",
];
const LINUX_FONTS = [
  "DejaVu Sans", "DejaVu Serif", "Liberation Mono", "Liberation Sans",
  "Liberation Serif", "Noto Sans", "Noto Serif", "Ubuntu",
];
const HARDENED_FONTS = ["Arial", "Courier New", "Helvetica", "Times New Roman"];

const DEVICES = {
  D1: {
    label: "win-tower",
    ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    vector: {
      webgl: { vendor: "Google Inc. (NVIDIA)", renderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 2070 Direct3D11 vs_5_0 ps_5_0, D3D11)", paramsHash: "ph_4f11d1tower" },
      canvas: { hash: "cv_9f21tower44", noise: false },
      audio: { hash: "au_3c77win2000", noise: false },
      fonts: WIN_FONTS,
      hardware: { concurrency: 8, deviceMemory: 16 },
      screen: { width: 2560, height: 1440, depth: 24, pixelRatio: 1 },
      timezone: "Asia/Kolkata", languages: "en-IN,en", platform: "Win32", touchPoints: 0,
    },
  },
  D2: {
    label: "win-laptop",
    ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
    vector: {
      webgl: { vendor: "Google Inc. (Intel)", renderer: "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)", paramsHash: "ph_2ab7lapd2" },
      canvas: { hash: "cv_2ab7laptop88", noise: false },
      audio: { hash: "au_81delhi4411", noise: false },
      fonts: [...WIN_FONTS, "Bahnschrift"],
      hardware: { concurrency: 4, deviceMemory: 8 },
      screen: { width: 1920, height: 1080, depth: 24, pixelRatio: 1 },
      timezone: "Asia/Kolkata", languages: "en-IN,en", platform: "Win32", touchPoints: 0,
    },
  },
  D3: {
    label: "macbook-air",
    ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
    vector: {
      webgl: { vendor: "Apple", renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)", paramsHash: "ph_77cocoa31" },
      canvas: { hash: "cv_77cocoa31", noise: false },
      audio: { hash: "au_555mumbaibay", noise: false },
      fonts: MAC_FONTS,
      hardware: { concurrency: 8, deviceMemory: 8 },
      screen: { width: 1512, height: 982, depth: 30, pixelRatio: 2 },
      timezone: "Asia/Kolkata", languages: "en-IN,hi", platform: "MacIntel", touchPoints: 0,
    },
  },
  D4: {
    label: "linux-desktop",
    ua: "Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0",
    vector: {
      webgl: { vendor: "Mozilla", renderer: "ANGLE (AMD, AMD Radeon RX 6600 (radeonsi navi23 llvm), OpenGL 4.6)", paramsHash: "ph_0fe1linux59" },
      canvas: { hash: "cv_0fe1linux59", noise: false },
      audio: { hash: "au_999pune2323", noise: false },
      fonts: LINUX_FONTS,
      hardware: { concurrency: 12, deviceMemory: 32 },
      screen: { width: 3840, height: 2160, depth: 24, pixelRatio: 1 },
      timezone: "Asia/Calcutta", languages: "en-US,en", platform: "Linux x86_64", touchPoints: 0,
    },
  },
  D5: {
    label: "android-phone",
    ua: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
    vector: {
      webgl: { vendor: "Qualcomm", renderer: "ANGLE (Qualcomm, Adreno (TM) 730, OpenGL ES 3.2)", paramsHash: "ph_5bb2droid12" },
      canvas: { hash: "cv_5bb2droid12", noise: false },
      audio: { hash: "au_77jaipur8899", noise: false },
      fonts: ["Roboto", "Noto Sans", "Noto Serif", "Droid Sans Mono"],
      hardware: { concurrency: 8, deviceMemory: 8 },
      screen: { width: 412, height: 915, depth: 24, pixelRatio: 2.625 },
      timezone: "Asia/Kolkata", languages: "en-IN,hi", platform: "Linux armv81", touchPoints: 5,
    },
  },
  D6: {
    label: "hardened-mac",
    ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Brave/126",
    vector: {
      webgl: { vendor: "Apple", renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)", paramsHash: "ph_6f3hard1" },
      canvas: { hash: "cv_4d1af0random", noise: true },
      audio: { hash: "au_2b8f0arandom", noise: true },
      fonts: HARDENED_FONTS,
      hardware: { concurrency: 8, deviceMemory: 8 },
      screen: { width: 1440, height: 900, depth: 30, pixelRatio: 2 },
      timezone: "Asia/Kolkata", languages: "en-IN,en", platform: "MacIntel", touchPoints: 0,
    },
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function identify({ vector, ua, cookie, ignoreCookie = false }) {
  const headers = { "Content-Type": "application/json", "User-Agent": ua };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${BASE}/api/identify`, {
    method: "POST",
    headers,
    body: JSON.stringify({ vector, ignoreCookie }),
  });
  if (!res.ok) throw new Error(`identify -> HTTP ${res.status}: ${await res.text()}`);
  return { json: await res.json(), cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] };
}

async function main() {
  // Preflight: is the server up?
  try {
    const ping = await fetch(`${BASE}/api/stats`);
    if (!ping.ok) throw new Error(`HTTP ${ping.status}`);
  } catch {
    console.error(`
fingerslice demo — the server at ${BASE} is not responding.

Start it first, then run this again:

  npm run dev                    # terminal 1  (or: npm run build && npm run start)
  npm run demo                   # terminal 2

`);
    process.exit(1);
  }

  const visits = []; // { id, deviceId, decision, label }
  const cookies = {}; // device label -> fs_vid cookie
  let ambiguousOpen = 0;

  async function visit(key, { cookie = false, ignoreCookie = false, overrides = {}, ua } = {}) {
    const d = DEVICES[key];
    const vector = { ...d.vector, ...overrides };
    const { json, cookie: setCookie } = await identify({
      vector,
      ua: ua ?? d.ua,
      cookie: cookie ? cookies[key] : undefined,
      ignoreCookie,
    });
    if (setCookie && !cookies[key]) cookies[key] = setCookie;
    visits.push({ id: json.visitId, deviceId: json.deviceId, decision: json.decision, label: key });
    if (json.decision === "ambiguous") ambiguousOpen++;
    console.log(`  ${key.padEnd(3)} ${String(json.decision).padEnd(10)} score=${json.score != null ? json.score.toFixed(3) : "  —  "}  ${d.label}`);
    await sleep(120);
    return json;
  }

  console.log("\nSeeding demo traffic through the real pipeline...\n");

  console.log("D1 win-tower — repeat visits + absorbed screen drift");
  const d1v1 = await visit("D1");
  await visit("D1", { cookie: true });
  const d1v3 = await visit("D1", { ignoreCookie: true });
  await visit("D1", { overrides: { screen: { width: 1920, height: 1080, depth: 24, pixelRatio: 1 } } });

  console.log("D2 win-laptop — returns from Firefox (cross-browser)");
  await visit("D2");
  await visit("D2", { cookie: true });
  await visit("D2", {
    ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0",
    ignoreCookie: true,
    overrides: { canvas: { hash: null, noise: false }, fonts: null },
  });

  console.log("D3 macbook-air — incognito return (signal-only match)");
  await visit("D3");
  await visit("D3", { ignoreCookie: true });

  console.log("D4 linux-desktop — second visit differs on audio+fonts -> grey zone");
  await visit("D4");
  const d4v2 = await visit("D4", {
    ignoreCookie: true,
    overrides: { audio: { hash: "au_4f8altdiff1", noise: false }, fonts: LINUX_FONTS.slice(0, 4) },
  });

  console.log("D5 android-phone — quick reload (cookie bucket)");
  await visit("D5");
  await visit("D5", { cookie: true });

  console.log("D6 hardened-mac — randomized canvas/audio -> privacy-hardened");
  await visit("D6");

  console.log("\nLogin links (Method 2 ground truth)");
  const d1FirefoxVisit = await visit("D1", {
    ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0",
    ignoreCookie: true,
    overrides: { canvas: { hash: null, noise: false }, fonts: null },
  });
  const d3Repeat = await visit("D3", { cookie: true });
  for (const { userId, v } of [
    { userId: "maya@demo", v: d1v1 },
    { userId: "maya@demo", v: d1FirefoxVisit },
    { userId: "arjun@demo", v: d3Repeat },
  ]) {
    const res = await fetch(`${BASE}/api/link`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, visitId: v.visitId, deviceId: v.deviceId }),
    });
    if (!res.ok) throw new Error(`link -> HTTP ${res.status}: ${await res.text()}`);
    console.log(`  ${userId} linked to visit ${v.visitId.slice(0, 10)}…`);
    await sleep(120);
  }

  console.log("\nVolunteer panel reports (Method 4 ground truth)");
  const panels = [
    { visitId: d1v1.visitId, deviceId: d1v1.deviceId, machineLabel: "home-tower", volunteerCode: "vol-maya", scenario: "normal", deviceClass: "desktop", osFamily: "Windows 11", browserFamily: "Chrome 126" },
    { visitId: d1v3.visitId, deviceId: d1v3.deviceId, machineLabel: "home-tower", volunteerCode: "vol-maya", scenario: "incognito", deviceClass: "desktop", osFamily: "Windows 11", browserFamily: "Chrome 126" },
    { visitId: d3Repeat.visitId, deviceId: d3Repeat.deviceId, machineLabel: "macbook-air", volunteerCode: "vol-maya", scenario: "normal", deviceClass: "laptop", osFamily: "macOS 15", browserFamily: "Safari 17" },
    { visitId: visits.find((v) => v.label === "D5").id, deviceId: visits.find((v) => v.label === "D5").deviceId, machineLabel: "phone-pixel", volunteerCode: "vol-arun", scenario: "normal", deviceClass: "phone", osFamily: "Android 14", browserFamily: "Chrome 126" },
  ];
  for (const report of panels) {
    const res = await fetch(`${BASE}/api/panel/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
    });
    if (!res.ok) throw new Error(`panel/report -> HTTP ${res.status}: ${await res.text()}`);
    console.log(`  ${report.volunteerCode} · ${report.machineLabel} · ${report.scenario}`);
    await sleep(120);
  }

  const stats = await fetch(`${BASE}/api/stats`).then((r) => r.json());
  const byDecision = { matched: 0, new: 0, ambiguous: 0 };
  for (const v of visits) byDecision[v.decision] = (byDecision[v.decision] ?? 0) + 1;

  console.log("\nDone. The dashboard is now alive:");
  console.log(`  devices: ${stats.totalDevices}   visits: ${stats.totalVisits}   matched: ${byDecision.matched}   new: ${byDecision.new}   ambiguous: ${byDecision.ambiguous} (${stats.openAmbiguous} open)`);
  console.log(`\nOpen ${BASE}/dashboard`);
  if (ambiguousOpen > 0) {
    console.log(`Try resolving the open grey-zone case on the Ambiguous tab — merge or new, your call.`);
  }
}

main().catch((e) => {
  console.error("demo failed:", e.message);
  process.exit(1);
});
