/**
 * Server-side request context helpers.
 *
 * Privacy (TRD Section 8): the full IP address is NEVER stored. We reduce it
 * to a /24 subnet (IPv4) or /48 (IPv6), then salt-and-hash it. The hash keeps
 * just enough information for the penalty-only subnet signal, and nothing
 * that can be reversed into an address.
 */

import { createHash, randomBytes } from "node:crypto";

/**
 * Salt for IP hashing. Set FINGERSLICE_IP_SALT in production (a stable
 * per-deployment random value); the fallback keeps local dev deterministic
 * without committing a secret.
 */
const SALT = process.env.FINGERSLICE_IP_SALT ?? "fingerslice-dev-salt-change-me";

export function ipSubnetHash(
  forwardedFor: string | null | undefined,
  realIp: string | null | undefined,
): string | null {
  const raw = (forwardedFor ?? "").split(",")[0].trim() || realIp?.trim() || "";
  if (!raw) return null;
  const subnet = toSubnet(raw);
  if (!subnet) return null;
  return createHash("sha256").update(SALT + subnet).digest("hex");
}

function toSubnet(ip: string): string | null {
  if (ip.includes(".")) {
    // IPv4 -> /24
    const parts = ip.split(".");
    if (parts.length !== 4) return null;
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (ip.includes(":")) {
    // IPv6 -> /48 (first 3 hextets)
    const parts = ip.split(":").filter(Boolean);
    if (parts.length < 3) return null;
    return `${parts[0]}:${parts[1]}:${parts[2]}::/48`;
  }
  return null;
}

/** Phase 0 storage id (cookie/localStorage baseline, TRD Section 10 Phase 0). */
export function newVisitorCookieId(): string {
  return "fsv_" + randomBytes(16).toString("hex");
}
