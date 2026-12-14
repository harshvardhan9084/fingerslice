/**
 * Unit tests for the dependency-free UA family parser.
 * Run: npm run test:unit
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUserAgent } from "./ua";

test("Chrome desktop", () => {
  const ua = parseUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  );
  assert.equal(ua.family, "Chrome");
  assert.equal(ua.major, "126");
});

test("Edge wins over Chrome (order matters)", () => {
  const ua = parseUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
  );
  assert.equal(ua.family, "Edge");
});

test("Opera (OPR token)", () => {
  const ua = parseUserAgent("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36 OPR/106.0.0.0");
  assert.equal(ua.family, "Opera");
});

test("Firefox desktop and iOS (FxiOS)", () => {
  assert.equal(parseUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0").family, "Firefox");
  assert.equal(parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 FxiOS/127.0").family, "Firefox");
});

test("CriOS reports Chrome family", () => {
  const ua = parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/126.0.0.0 Mobile/15E148 Safari/604.1");
  assert.equal(ua.family, "Chrome");
});

test("Safari with Version token", () => {
  const ua = parseUserAgent(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  );
  assert.equal(ua.family, "Safari");
  assert.equal(ua.major, "17");
});

test("obvious bots/tools are labelled", () => {
  assert.equal(parseUserAgent("curl/8.5.0").family, "Bot/Tool");
  assert.equal(parseUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)").family, "Bot/Tool");
  assert.equal(parseUserAgent("HeadlessChrome/126").family, "Bot/Tool");
});

test("empty or unknown UA -> Other, never throws", () => {
  assert.equal(parseUserAgent(null).family, "Other");
  assert.equal(parseUserAgent("").family, "Other");
  assert.equal(parseUserAgent("weird-thing/1.0").family, "Other");
});
