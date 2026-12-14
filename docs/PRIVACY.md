# fingerslice — privacy & data-handling notes

> Informational only — not legal advice. Device fingerprinting sits in an
> unsettled area of privacy law (GDPR/ePrivacy in the EU, India's DPDP Act
> 2023, CCPA/CPRA in California). The PRD/TRD's position applies here: build
> and learn on your own traffic freely; get a real legal review before
> pointing this at third-party users at any scale.

This document describes what fingerslice stores, what it deliberately does
not store, and the rights path (deletion, retention) the TRD Section 8 asks
to be built in from day one. If you deploy fingerslice in front of real
users, mirror this into your public privacy policy — the TRD is explicit
that the policy must describe device-signal collection, not just "cookies".

## What is collected

Per visit, a raw signal vector is stored (`Visit.raw`): canvas hash, WebGL
vendor/renderer, AudioContext hash, installed font list, CPU core count,
device memory, screen resolution/depth/pixel ratio, timezone, language list,
platform string, and max touch points. Server-side context adds the
user-agent string and the decision metadata (score, bucket, breakdown).

A stable Phase 0 cookie (`fs_vid`) is set for ordinary visits; it is neither
read nor set when a visit arrives without it (incognito / cleared storage),
so the decision in those cases is signal-only by design.

## What is deliberately NOT collected

- **Full IP addresses.** The IP is reduced to a /24 (IPv4) or /48 (IPv6)
  subnet, then salted and hashed. The hash is stored; the address never is.
- **WebRTC local-IP enumeration.** The TRD Section 3 lists it as powerful
  but disproportionate — it reveals internal network topology with no
  visitor-counting justification, so fingerslice does not implement it.
- **Battery API** (deprecated/removed by browsers, abuse-prone).
- Any cross-device (person-level) identity: the system models one physical
  machine, and a fingerprint-derived id is a probabilistic hint, never an
  assertion of fact.

## Purpose limitation

Keep the deployed purpose narrow: fraud prevention and first-party
analytics. Several consent frameworks treat "necessary for security/fraud
prevention" more leniently than advertising use; folding this data into
ad targeting would change that calculus and is not supported here.

## Retention

Raw signal vectors are kept for **13 months** (the TRD's resolved default,
roughly matching common analytics norms). Enforcement is built in: a lazy
sweep runs hourly on the identify path, and `npm run prune` applies the
window on demand. Indefinite retention is deliberately not an option.

## Deletion

- `DELETE /api/devices/{id}` removes a device record, all of its visits,
  and cascades to ambiguous cases and login links (SQLite foreign keys).
- The dashboard's device table has a Delete button per row.
- Volunteer panel reports are pseudonymous (a self-chosen machine label and
  optional volunteer code — never a real name). Deleting a device removes
  the attribution link; a report row can be identified by its visit id if a
  volunteer asks for removal.

## Accuracy data and ML exports

`/api/export/pairs` produces labeled pairs from resolved ambiguous cases,
login links, and volunteer reports. These pairs contain raw signal vectors
and boolean labels — no IPs, no names. Anyone re-deploying fingerslice
should treat the export as containing personal data under the frameworks
above and gate access accordingly.

## Consent framing

Fingerprinting generally requires the same consent treatment as cookies
under ePrivacy-style rules in most interpretations. If you operate where
that applies, gate the identify call behind the same banner flow you use
for cookies, and document the fraud/analytics purpose explicitly.
