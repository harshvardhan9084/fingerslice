/**
 * Minimal user-agent family parser (server-side).
 *
 * The full UA string is low-trust (Section 3: "the signal that breaks hardest
 * across browsers"), so the matcher only uses the FAMILY (e.g. "Chrome",
 * "Firefox") — enough for the conditional canvas rule and for display.
 * Deliberately dependency-free: ~40 lines beat a UA-parsing library whose
 * main job (full version matrices) we do not need.
 */

export interface UaInfo {
  family: string;
  major: string | null;
  full: string;
}

export function parseUserAgent(ua: string | null | undefined): UaInfo {
  const full = ua ?? "";
  const s = full;

  // Headless markers are automation regardless of the rendering family
  // (TRD Section 7: bots are "flagged and routed separately", not scored).
  if (/HeadlessChrome|HeadlessEdge/i.test(s)) {
    return { family: "Bot/Tool", major: null, full };
  }

  // Order matters: Edge/Opera/Brave/Android report Chrome; iOS browsers report Safari.
  const patterns: Array<[string, RegExp]> = [
    ["Edge", /Edg(?:e|A|iOS)?\/([\d.]+)/],
    ["Opera", /(?:OPR|Opera)\/([\d.]+)/],
    ["SamsungBrowser", /SamsungBrowser\/([\d.]+)/],
    ["Firefox", /(?:Firefox|FxiOS)\/([\d.]+)/],
    ["Chrome", /(?:Chrome|CriOS)\/([\d.]+)/],
    ["Safari", /Version\/([\d.]+).*Safari/],
    ["Vivaldi", /Vivaldi\/([\d.]+)/],
    ["DuckDuckGo", /DuckDuckGo\/([\d.]+)/],
    ["Yandex", /YaBrowser\/([\d.]+)/],
  ];
  for (const [family, re] of patterns) {
    const m = re.exec(s);
    if (m) return { family, major: m[1]?.split(".")[0] ?? null, full };
  }

  // No browser token at all: likely a bot or an exotic client.
  if (/bot|crawl|spider|headless|curl|wget|python|node|java|okhttp/i.test(s)) {
    return { family: "Bot/Tool", major: null, full };
  }
  return { family: "Other", major: null, full };
}
