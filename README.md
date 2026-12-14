# fingerslice

[![CI](https://github.com/harshvardhan9084/fingerslice/actions/workflows/ci.yml/badge.svg)](https://github.com/harshvardhan9084/fingerslice/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Open-source, self-hosted device fingerprinting — an inspectable take on fingerprint.com.
Recognizes the same **physical device** across cleared storage, incognito mode, and browser
switching, using **weighted similarity scoring** instead of one brittle hash.

Built to the architecture specified in the companion PRD/TRD: this repo implements **Phases 0–3**
(storage baseline, signal collection, candidate bucketing, weighted scoring with a three-way
threshold) plus the ambiguous-queue tooling that makes the system ML-ready (Phase 7 data asset).

## How it works

```
Browser (SDK)                      Server
┌───────────────────────┐          ┌───────────────────────────────────────────┐
│ collectSignals()      │   POST   │ normalize -> bucket candidates            │
│  canvas hash + noise  │  ──────> │   (WebGL renderer / cookie / recent)      │
│  WebGL vendor+renderer│          │ -> weighted similarity per signal         │
│  OfflineAudioContext  │          │    (skips unstable-in-context signals)    │
│  fonts (probe)        │          │ -> three-way threshold                    │
│  hardware/screen/tz   │          │    matched | ambiguous | new              │
└───────────────────────┘          │ -> drift tolerance (<=2 diffs: update     │
                                   │    canonical record, don't fork)          │
        dashboard  <────────────── │ -> persist Visit (raw) + Device (canon)   │
        live demo   <────────────── │    + AmbiguousCase (grey zone)            │
                                   └───────────────────────────────────────────┘
```

### The matching algorithm (the part worth building yourself)

1. **Signal vector, not a hash** — every visit stores its complete raw vector
   (`Visit.raw`), so old data can be re-scored when weights improve or an ML layer arrives.
2. **Weighted similarity** — each signal has a weight reflecting stability × cross-browser
   stability × entropy:

   | Signal | Weight | Scoring |
   | --- | --- | --- |
   | WebGL vendor/renderer | 0.25 | renderer exact → 1.0; vendor-only → 0.5–0.75 |
   | AudioContext hash | 0.20 | exact match; noise-flagged → skipped |
   | Canvas hash | 0.15 | **conditional**: scored only when the stored device has seen this UA family |
   | Installed fonts | 0.12 | Jaccard set similarity, never exact |
   | CPU cores + deviceMemory | 0.10 | mean of comparable parts |
   | Screen res + depth + DPR | 0.08 | mean of comparable parts |
   | Timezone | penalty | ×0.95 on mismatch, never positive |
   | IP /24 subnet | penalty | ×0.95 on mismatch (salted hash, never the address) |

3. **Normalization over scored signals only** — `score = Σ(wᵢ·simᵢ) / Σ(wᵢ over comparable
   signals)`. The conditional canvas rule removes canvas from *both* numerator and denominator
   across browser families, so switching browsers never silently caps the score.
4. **Three-way threshold** — `score ≥ 0.82` → confident match; `score ≤ 0.58` → confident new;
   in between → **ambiguous**, logged to a resolution queue instead of forced. The grey zone is
   a data asset: resolving cases (manually today, a model later) produces the labeled
   `(visit A, visit B, same_device)` pairs a future ML matcher needs.
5. **Drift tolerance** — a confident match differing on ≤ 2 scored signals updates the canonical
   record instead of forking a new device (the fix for the ">4 week drift" failure mode).
6. **Candidate bucketing** — candidates come from a cheap high-stability key (WebGL renderer
   string, or the Phase 0 cookie), inside a 90-day window, capped at 50 — scoring stays
   O(bucket), not O(database).

Noise detection is built in: canvas and audio are rendered twice; disagreement flags a
privacy-hardened browser and excludes the signal (treated as information, not as a mismatch).

## Running it

```bash
npm install
npx prisma db push        # creates prisma/dev.db (SQLite) + generates client
npm run dev               # http://localhost:3000
```

- `/` — landing page with a **live demo**: run identification in your own browser, see the
  per-signal breakdown, and toggle "incognito / different browser / different device" to watch
  the decision change.
- `/dashboard` — stats (match rate, ambiguous rate = Section 9 health metrics), device list,
  raw visit log, ambiguous queue with merge/new resolution actions.

Environment: set `FINGERSLICE_IP_SALT` in production to a stable random value (IP hashing salt).

## API

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/identify` | POST | `{ vector, ignoreCookie? }` → decision, score, per-signal breakdown |
| `/api/devices` | GET | canonical device records |
| `/api/devices/[id]` | DELETE | data-deletion path (device + its visits) |
| `/api/visits` | GET | raw per-visit vectors + decisions |
| `/api/ambiguous` | GET | grey-zone queue (open first) |
| `/api/ambiguous/[id]/resolve` | POST | `{ action: "merge" \| "new", deviceId? }` |
| `/api/stats` | GET | match rate, ambiguous rate, counts |

## Privacy notes (not legal advice)

- IPs are never stored — only a salted SHA-256 of the /24 (/48 for IPv6) subnet.
- Raw vectors and the heuristic's own decision are stored per visit (auditability).
- **Retention is enforced, not aspirational**: visits, ambiguous cases, and devices older
  than `FINGERSLICE_RETENTION_DAYS` (default 396 ≈ 13 months) are pruned by an hourly lazy
  sweep on traffic and by `npm run prune`.
- Deletion endpoint removes a device and all its visits.
- Timezone/IP are penalty-only; WebRTC local-IP enumeration is deliberately NOT collected.
- Fingerprint IDs are probabilistic hints, not identity assertions — keep login identity as
  ground truth wherever it exists. Get real legal review before third-party traffic.

## Testing

**Unit tests** (`npm run test:unit`, 39 assertions, `node:test` + tsx, no browser needed):
per-signal similarity functions (partial credit, conditional skips, Jaccard fonts, penalty
multipliers, score normalization), the untrusted-vector normalizer (type coercion, length
caps, unknown-key dropping), the UA family parser, and the salted IP-subnet hashing rules.

**End-to-end behavioral suite** (`npm run build && npm run start`, then `npm run test:e2e`):
drives the real `/api/identify` pipeline with 31 assertions — same-device re-identification,
cookie vs signal-only matching, cross-browser conditional scoring, drift absorption,
grey-zone queuing + resolution, timezone penalty, noise flags, deletion, and malformed-input
handling.

## What's next (per the PRD roadmap)

- **Phase 4** — server-side TLS/JA3 + true-IP capture via a reverse proxy layer (deferred on
  purpose; documented trade-off).
- **Phase 5–6** — measurement loop: login-correlated validation (Method 2) replaces the
  ambiguous-rate guardrail (Method 3) once real users exist; retune weights against it.
- **Phase 7** — the ambiguous queue + visit log are already accumulating labeled training data.
- **Packaging** — extract `src/sdk/` into a publishable `@fingerslice/sdk` package.

## Repo layout

```
prisma/schema.prisma          Device (canonical) / Visit (raw) / AmbiguousCase (grey zone)
src/lib/matching/weights.ts   the tunable table: weights, penalties, thresholds, bucketing
src/lib/matching/similarity.ts per-signal similarity functions
src/lib/matching/pipeline.ts  bucketing + scoring + threshold + drift persistence
src/lib/retention.ts          data-retention enforcement (TRD §8): hourly sweep + prune CLI
src/sdk/                      browser collectors (canvas, webgl, audio, fonts, environment)
src/app/api/                  route handlers (identify, devices, visits, ambiguous, stats)
src/app/                      landing + live demo; /dashboard operator UI
scripts/e2e-identify.mjs      31-assertion behavioral suite against the real pipeline
scripts/prune-retention.ts    standalone retention sweep (npm run prune)
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the commands table, and the six-step
recipe for adding a signal. Security/privacy issues go to [SECURITY.md](SECURITY.md).

License: MIT.
