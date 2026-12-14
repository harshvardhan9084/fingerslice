# Security Policy

## Reporting a vulnerability

Please open a [GitHub security advisory](https://github.com/harshvardhan9084/fingerslice/security/advisories/new)
rather than a public issue. You should get a response within a week; sensitive
fixes will be released before any public disclosure.

## What is in scope

- Injection or traversal through the identify API (the vector normalizer is
  the trust boundary — anything that slips past it is a bug).
- Re-identification or linking of IPs/addresses the system promises NOT to
  store (raw IPs, WebRTC local candidates).
- Data retention or deletion guarantees not holding (visits must be deletable
  via `/api/devices/[id]` and pruned after the retention window).

## What is explicitly out of scope

- **Evasion research** (spoofing canvas/WebGL, anti-fingerprinting testing).
  The PRD/TRD scopes v1 to ordinary users, not motivated adversaries.
- Deployment-specific misconfiguration (e.g. deploying without setting
  `FINGERSLICE_IP_SALT`, exposing the demo to third-party traffic without a
  privacy review). The README's privacy section and TRD Section 8 cover the
  operational checklist — this is a self-hosted tool, and running it against
  real users is the operator's responsibility.

## Privacy posture (what the system promises)

- IP addresses are never stored — only a salted SHA-256 of the IPv4 /24 or
  IPv6 /48 subnet, used as a penalty-only matching signal.
- Raw per-visit signal vectors are kept (never merged) for auditability and
  ML-readiness, and are deleted after the retention window (default 396 days,
  `FINGERSLICE_RETENTION_DAYS` to override).
- Device + visit deletion is a first-class API, not an afterthought.
