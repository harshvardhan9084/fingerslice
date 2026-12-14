/**
 * Unit tests for server-side request context: IP -> salted /24 (or /48)
 * subnet hash (TRD Section 8 privacy rules) and the Phase 0 cookie id.
 * Run: npm run test:unit
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { ipSubnetHash, newVisitorCookieId } from "./request-context";

const SALT = "fingerslice-dev-salt-change-me"; // default when FINGERSLICE_IP_SALT unset

function expectedHash(subnet: string): string {
  return createHash("sha256").update(SALT + subnet).digest("hex");
}

test("IPv4 is reduced to /24 before hashing", () => {
  const h = ipSubnetHash("203.0.113.57", null);
  assert.equal(h, expectedHash("203.0.113.0/24"));
  // a different host in the SAME subnet hashes identically (that's the point)
  assert.equal(ipSubnetHash("203.0.113.99", null), h);
  // a different SUBNET hashes differently
  assert.notEqual(ipSubnetHash("203.0.114.57", null), h);
});

test("x-forwarded-for: only the first hop is used", () => {
  const h = ipSubnetHash("198.51.100.7, 10.0.0.1", null);
  assert.equal(h, expectedHash("198.51.100.0/24"));
});

test("real-ip is the fallback when no forwarded header exists", () => {
  assert.equal(ipSubnetHash(null, "192.0.2.44"), expectedHash("192.0.2.0/24"));
});

test("IPv6 is reduced to /48 (first three hextets)", () => {
  const h = ipSubnetHash("2001:db8:1234:5678::1", null);
  assert.equal(h, expectedHash("2001:db8:1234::/48"));
});

test("malformed or missing addresses -> null, never a hash", () => {
  assert.equal(ipSubnetHash(null, null), null);
  assert.equal(ipSubnetHash("", ""), null);
  assert.equal(ipSubnetHash("not-an-ip", null), null);
});

test("hash is deterministic and never reversible to the address (shape check)", () => {
  const h = ipSubnetHash("203.0.113.57", null);
  assert.match(h ?? "", /^[0-9a-f]{64}$/);
  assert.equal(h, ipSubnetHash("203.0.113.57", null));
});

test("cookie id: fsv_ prefix + 32 hex chars, unique per call", () => {
  const a = newVisitorCookieId();
  const b = newVisitorCookieId();
  assert.match(a, /^fsv_[0-9a-f]{32}$/);
  assert.notEqual(a, b);
});
