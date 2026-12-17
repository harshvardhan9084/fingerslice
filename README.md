# fingerslice

[![CI](https://github.com/harshvardhan9084/fingerslice/actions/workflows/ci.yml/badge.svg)](https://github.com/harshvardhan9084/fingerslice/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Open-source, self-hosted device fingerprinting — inspectable end to end.
Recognizes the same **physical device** across cleared storage, incognito mode, and browser
switching, using **weighted similarity scoring** instead of one brittle hash.

Built to the architecture specified in the companion PRD/TRD: this repo implements **Phases 0–3**
(storage baseline, signal collection, candidate bucketing, weighted scoring with a three-way
threshold), the **Phase 5 measurement loop** (login-correlated validation + the volunteer
device panel with a live accuracy endpoint), and the **Phase 7 data asset** (raw vectors plus
labeled-pair export) that makes the system ML-ready without a rewrite. Phase 4 (TLS/JA3) is an
explicit, documented deferral. **[docs/PRD-TRD-TRACEABILITY.md](docs/PRD-TRD-TRACEABILITY.md)**
maps every requirement of that spec to the code, tests and endpoints that satisfy it.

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

## Try it in 2 minutes

```bash
git clone https://github.com/harshvardhan9084/fingerslice && cd fingerslice
npm install
npm run setup        # creates prisma/dev.db + generates the Prisma client
npm run dev          # terminal 1 — http://localhost:3000
npm run demo         # terminal 2 — seeds a realistic multi-device story through the REAL pipeline
```

The demo replays six machines: repeat visits, a cross-browser return, an absorbed screen
change, one grey-zone case, two login links and four volunteer panel reports. Then:

- **`/`** — run identification in your own browser and watch the per-signal breakdown
- **`/dashboard`** — the seeded devices, visit log, ambiguous queue and accuracy loop

<p>
  <img src="docs/screenshots/live-demo.png" width="49%" alt="Live demo: matched decision with the full per-signal breakdown" />
  <img src="docs/screenshots/dashboard-devices.png" width="49%" alt="Dashboard: devices, stats and the ambiguous queue" />
</p>

You don't need the demo script — open the landing page and click **Run identification**;
your own machine becomes device #1. But the demo makes the dashboard meaningful instantly,
on a clean database (`npm run db:reset` wipes it).

| Screen | What it shows |
| --- | --- |
| `/` live demo | decision + score + per-signal contribution, with incognito / other-browser / other-device toggles |
| `/dashboard` | devices, raw visit log, ambiguous queue with merge/new resolution, accuracy loop |
| `/panel` | the volunteer page — label your machine under a scenario (see below) |

## Getting it tested by volunteers

The accuracy target (≥ 85% correct re-identification, TRD §9) can only be measured against
real machines. **[docs/VOLUNTEER-TESTING.md](docs/VOLUNTEER-TESTING.md)** is the full
playbook: how to expose the server (LAN or a one-line tunnel), a copy-paste invite message,
the 10-minute / 6-run volunteer script, and how to read the numbers. Short version:

1. Run the server and share `http://<your-url>/panel`
2. Each volunteer repeats the page under 4 scenarios (normal, incognito, second browser,
   cleared storage) with one stable machine label
3. The dashboard's **Accuracy** tab turns those reports into the panel match rate — and
   every report becomes a labeled pair in `/api/export/pairs` for the ML layer

<p align="center">
  <img src="docs/screenshots/dashboard-accuracy.png" width="80%" alt="Accuracy tab: Method 2 login-correlated and Method 4 volunteer panel rates" />
</p>

<p align="center">
  <img src="docs/screenshots/panel.png" width="70%" alt="The /panel page: the volunteer sees what the system decided and labels their machine" />
</p>

Volunteer findings land as GitHub issues via the **Volunteer test report** template.

## Deploy it yourself (public demo)

fingerslice is self-hosted: **you run the server, you own the visitor data.** All data —
devices, raw visit vectors, ambiguous cases, volunteer reports — lives in **one SQLite
file** (`FINGERSLICE_DB_PATH`, default `prisma/dev.db`), which makes backup = copy the
file and wipe = delete it. Three ways to put it where volunteers can reach it:

| Path | Effort | Good for |
| --- | --- | --- |
| Laptop + tunnel (`cloudflared`) | 5 min, no accounts | a testing round this week |
| **Docker on a VPS / Fly.io / Railway** (`docker compose up -d --build`, volume at `/data`) | ~30 min once | the always-on public demo |
| Serverless (Vercel) | not yet | needs a hosted-DB adapter — see DEPLOY.md |

Full walkthrough (HTTPS, backups, env vars, updating, where the data lives):
**[docs/DEPLOY.md](docs/DEPLOY.md)**.

## Use it on your existing site (drop-in embed)

The browser SDK ships as a single file served from your deployment — add it to any site,
any stack, the way you would add any analytics snippet:

```html
<script src="https://your-fingerslice-host/fingerslice.js"
        data-endpoint="https://your-fingerslice-host"></script>
<script>
  window.fingerslice.identify().then(({ result }) => {
    console.log(result.decision, result.score, result.deviceId);
  });
</script>
```

- Cross-origin embeds run **cookie-free**: the fetch omits credentials, so the decision is
  driven by signals alone — no third-party cookie is read or written.
- CORS is open by default so the embed works out of the box; restrict it in production with
  `FINGERSLICE_CORS_ORIGINS="https://yoursite.com"`.
- After changing anything under `src/sdk/`, regenerate the bundle with `npm run build:sdk`
  (CI verifies the committed bundle is fresh).
- Full guide: **[docs/INTEGRATION.md](docs/INTEGRATION.md)**.

## Running it (details)

```bash
npm install
npm run setup            # = prisma db push + prisma generate (SQLite at prisma/dev.db)
npm run dev              # http://localhost:3000
npm run demo             # optional: seed realistic traffic through the real pipeline
npm run db:reset         # wipe visits/devices/cases (keeps the schema)
```

- `/` — landing page with a **live demo**: run identification in your own browser, see the
  per-signal breakdown, and toggle "incognito / different browser / different device" to watch
  the decision change.
- `/dashboard` — stats (match rate, ambiguous rate = Section 9 health metrics), device list,
  raw visit log, ambiguous queue with merge/new resolution actions.
- `/panel` — the volunteer page used to measure accuracy (see the section above).

Environment:

- `FINGERSLICE_IP_SALT` — set in production to a stable random value (salt for the IP-subnet hash).
- `FINGERSLICE_DB_PATH` — move the SQLite file anywhere (absolute or relative); read by the app, `prisma db push` and `npm run db:reset`. This is where all visitor data lives.
- `FINGERSLICE_RETENTION_DAYS` — retention window override (default 396 ≈ 13 months).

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
| `/api/link` | POST | TRD §9 Method 2: `{ userId, visitId? }` (or `{ userId, deviceId }`) → login ground truth |
| `/api/accuracy` | GET | rolling-window accuracy: Method 2 login-correlated + Method 4 panel rates |
| `/api/panel/report` | POST | TRD §9 Method 4: volunteer self-report linked to the visit's attribution |
| `/api/panel/reports` | GET | recent volunteer reports (dashboard) |
| `/api/export/pairs` | GET | JSONL labeled `(vectorA, vectorB, sameDevice)` pairs for the ML layer (TRD §11) |

## Measuring accuracy (TRD Section 9)

There is no ground truth for anonymous traffic, so the system builds it. Two accuracy
levels sit on top of that loop:

- **≥ 85% with the heuristic alone** — the weighted-similarity math described above is
  what the three methods below measure; ≥ 85% correct re-identification over a rolling
  30-day window is the TRD target for it.
- **~99% is what the ML layer is for** — every visit already stores its raw unmerged
  vector, and every login link, panel report and ambiguous resolution becomes a labeled
  `(vectorA, vectorB, sameDevice)` pair (`/api/export/pairs`). A model trained on that
  dataset is the path from 85 to ~99; the heuristic is the engine that manufactures the
  training data.

- **Method 4 — volunteer panel (primary today).** Share the `/panel` page: a volunteer opens
  it under a scenario (normal, incognito, second browser, cleared storage) and declares which
  of their machines this is. Repeat visits with the same machine label become judged events;
  the share that land on the machine's first device record is the panel match rate (TRD target
  ≥ 85%). The dashboard's Accuracy tab tracks it live.
- **Method 2 — login-correlated (preferred once real users exist).** Call `POST /api/link`
  with the authenticated user id at login time. Every repeat login from another browser or
  cleared storage should resolve to the user's first-linked device; `/api/accuracy` measures
  the share that do, over a rolling window, and the dashboard charts it.
- **Method 3 — ambiguous rate** (`/api/stats`) stays the cheap continuous health signal.

All three feed **`/api/export/pairs`** — JSONL `(vectorA, vectorB, sameDevice)` pairs with
raw unmerged signal vectors, which is exactly the labeled dataset the TRD Section 11 says a
future ML matcher needs. `docs/PRIVACY.md` documents the data-handling stance.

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

**Unit tests** (`npm run test:unit`, 47 assertions, `node:test` + tsx, no browser needed):
per-signal similarity functions (partial credit, conditional skips, Jaccard fonts, penalty
multipliers, score normalization), the untrusted-vector normalizer (type coercion, length
caps, unknown-key dropping), the UA family parser, the salted IP-subnet hashing rules, and
the accuracy consolidation computation shared by Methods 2 and 4.

**End-to-end behavioral suite** (`npm run build && npm run start`, then `npm run test:e2e`):
drives the real `/api/identify` pipeline — same-device re-identification, cookie vs signal-only
matching, cross-browser conditional scoring, drift absorption, grey-zone queuing + resolution,
timezone penalty, noise flags, deletion, malformed-input handling, plus login-correlated
validation, the volunteer panel, and the labeled-pair export.

## What's next (per the PRD roadmap)

- **Phase 4** — server-side TLS/JA3 + true-IP capture via a reverse proxy layer (deferred on
  purpose; documented trade-off).
- **Phase 6** — the measurement loop is live (Method 2 + Method 4 + `/api/export/pairs`);
  what remains is iterative: tune weights against real volunteer-panel and login data until
  the panel rate holds ≥ 85% over a rolling 30-day window.
- **Packaging** — extract `src/sdk/` into a publishable `@fingerslice/sdk` package.

## Repo layout

```
prisma/schema.prisma          Device (canonical) / Visit (raw) / AmbiguousCase (grey zone)
                              UserLink (login ground truth) / PanelReport (volunteer reports)
src/lib/matching/weights.ts   the tunable table: weights, penalties, thresholds, bucketing
src/lib/matching/similarity.ts per-signal similarity functions
src/lib/matching/pipeline.ts  bucketing + scoring + threshold + drift persistence
src/lib/accuracy.ts           TRD §9 consolidation metric (Methods 2 + 4)
src/lib/retention.ts          data-retention enforcement (TRD §8): hourly sweep + prune CLI
src/sdk/                      browser collectors (canvas, webgl, audio, fonts, environment)
src/app/api/                  route handlers (identify, devices, visits, ambiguous, stats,
                              link, accuracy, panel, export)
src/app/                      landing + live demo; /dashboard operator UI; /panel volunteers
scripts/e2e-identify.mjs      behavioral suite against the real pipeline (sections A–K)
scripts/demo-traffic.mjs      seeds a realistic multi-device story through the pipeline (npm run demo)
scripts/prune-retention.ts    standalone retention sweep (npm run prune)
public/fingerslice.js         the drop-in browser bundle for existing sites (npm run build:sdk)
Dockerfile + docker-compose.yml  production image; data volume at /data (see DEPLOY.md)
docs/DEPLOY.md                deploy paths (tunnel / Docker / AWS / serverless notes) + where the data lives
docs/INTEGRATION.md           add fingerslice to an existing site with one script tag
docs/VOLUNTEER-TESTING.md     the volunteer testing playbook (recruit → run → read results)
docs/PRIVACY.md               data-handling stance (what is stored, what is never stored)
docs/PRD-TRD-TRACEABILITY.md  requirement-by-requirement audit against the companion spec
docs/screenshots/             UI screenshots used in this README
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the commands table, and the six-step
recipe for adding a signal. Security/privacy issues go to [SECURITY.md](SECURITY.md).

License: MIT.
