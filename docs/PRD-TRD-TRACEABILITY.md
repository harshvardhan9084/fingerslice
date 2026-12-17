# PRD/TRD traceability — requirement-by-requirement audit

Every requirement in the companion **Device Fingerprinting — PRD + TRD** (the
authoritative spec, 12 sections) mapped to where fingerslice implements it and
what proves it works. Statuses: **done** (implemented + tested), **deferred**
(deliberate, documented trade-off), **needs data** (built; only real traffic
completes it). Last audited: 2026-12-16, against the full 250-line spec.

| Spec | Requirement | Implementation | Proof | Status |
| --- | --- | --- | --- | --- |
| §1 | Device-level ID across cleared storage, incognito, browser switch | weighted similarity on stable signals, no storage-tied id as primary | e2e sections A/B/C (re-identify after storage wipe, incognito, second browser) | done |
| §1 | ~85% primary target, ML path to ~99% | accuracy framing in README; Methods 2/4 measurement loop; labeled-pair export | `/api/accuracy`, `/api/export/pairs`, dashboard Accuracy tab | done (85% itself needs data) |
| §1 | Non-goals respected (no adversarial defense, no cross-device, web only) | no WebRTC local-IP collector, no person-level linkage, web SDK only | docs/PRIVACY.md "Scoped-out threats" | done |
| §2 | Device = unit; browser/session conflations documented | terms pinned in README; shared-computer caveat documented | README "How it works"; docs/PRIVACY.md "Known limitations" | done |
| §2 | Login identity wins; fingerprint is a probabilistic hint | `/api/link` records login ground truth; docs state hint-not-assertion | docs/PRIVACY.md; `/api/accuracy` loginCorrelated | done |
| §3 | Collector per inventory signal (stability × cross-browser rationale) | `src/sdk/collectors/`: canvas (double-render), WebGL vendor/renderer/params, OfflineAudioContext (double-render), font probe, hardwareConcurrency + deviceMemory, screen + depth + DPR, timezone, languages, platform, maxTouchPoints | unit tests per collector output shape; e2e sections A–D | done |
| §3 | Avoid-list: Battery (removed), WebRTC local-IP (disproportionate), UA as identity | none of the three collected/weighted; UA used only for the conditional-canvas rule and display | docs/PRIVACY.md "deliberately NOT collected"; `src/lib/matching/weights.ts` (no UA weight) | done |
| §3 | TLS/JA3 needs reverse-proxy infrastructure | explicit Phase 4 deferral, documented with reasoning | README "What's next"; §10 below | deferred (per §10) |
| §4.1 | Store signal vectors, not one hash | `Visit.raw` JSON, unmerged, immutable | `prisma/schema.prisma` Visit model; e2e section J exports raw vectors | done |
| §4.2 | Starting weights: WebGL .25 / Audio .20 / Canvas .15 conditional / Fonts .12 / Hardware .10 / Screen .08; TZ + IP penalty-only | exact values in one tunable table | `src/lib/matching/weights.ts`; unit tests for each similarity function | done |
| §4.2 | Canvas conditional: scored only within a known UA family, removed from numerator AND denominator | conditional skip in scoring + normalization over comparable signals only | `src/lib/matching/similarity.ts` (`scoreSignals`, `combine`); e2e section D (cross-browser canvas skip) | done |
| §4.3 | Bucket candidates by cheap high-stability key, not the whole DB | cookie id → WebGL renderer → recent-fallback; 90-day window; cap 50 | `findCandidateDevices` in `src/lib/matching/pipeline.ts`; unit + e2e coverage | done |
| §4.4 | Three-way threshold, grey zone logged not forced | match ≥ 0.82 / new ≤ 0.58 / between → AmbiguousCase row | e2e section F (grey zone + resolution) | done |
| §4.5 | Drift tolerance: ≤2 differing signals update canonical, don't fork | `maxDriftedSignals: 2`; `mergeVectorIntoDevice` writes drifted fields, volatile signals always refresh | e2e section E (screen + hardware drift absorbed into same device) | done |
| §5 | Raw per-visit vector separate from canonical per-device vector | Visit (raw) vs Device (canonical) split | `prisma/schema.prisma`; `/api/visits` returns raw vectors | done |
| §5 | Ambiguous queue is the ML data asset | AmbiguousCase with status open/merged/new_device + dashboard resolution UI | e2e section F; `/api/ambiguous` | done |
| §6 | Client/server split; bucketing keeps scoring O(bucket) | SDK collectors client-side; bucket keys indexed as columns for cheap queries | Device schema comment + `findCandidateDevices` | done |
| §7 | Browser auto-update / OS update / new font → drift tolerance + Jaccard fonts + GPU-vendor weighting | drift ≤2, `jaccardSimilarity` for fonts, renderer exact vs vendor-only partial credit (0.5–0.75) | unit tests (similarity.test.ts); e2e E | done |
| §7 | Timezone travel → soft penalty, never hard mismatch | `timezonePenalty` ×0.95 multiplier only | e2e section G (time-zone-shifted same-device visit still matches) | done |
| §7 | VPN / NAT → never bucket or weight IP heavily | IP is penalty-only (×0.95) and never a bucket key; salted /24 hash only | `weights.ts` PENALTY_MULTIPLIERS; `src/lib/request-context.ts` | done |
| §7 | Privacy-hardened browsers: detect noise, don't score garbage | canvas + audio rendered twice; disagreement → noise flag → signal excluded, device marked `privacyHardened` | e2e section H (noise flags) | done |
| §7 | Adversarial modes fail predictably | scoped out; noise-flagged/empty vectors score low and land as new devices | docs/PRIVACY.md "Scoped-out threats" | deferred (per §1) |
| §8 | Disclose device-signal collection | PRIVACY.md mirrors into the operator's privacy policy | docs/PRIVACY.md header + consent framing | done |
| §8 | Deletion path built in from the schema | `DELETE /api/devices/[id]` + dashboard delete button; cascade ordering | e2e section I (deletion removes device + visits + links) | done |
| §8 | Retention window defined AND enforced (13 months) | 396-day default (`FINGERSLICE_RETENTION_DAYS`), hourly lazy sweep on identify + `npm run prune` | `src/lib/retention.ts`; e2e covers prune ordering | done |
| §8 | IP proportionality (never store the address) | salted SHA-256 of /24 (/48 IPv6) subnet only; salt via `FINGERSLICE_IP_SALT` | unit tests for salt-hash rules; docs/PRIVACY.md | done |
| §8 | Purpose limitation (fraud/analytics, not ad targeting) | stated stance + embed consent guidance | docs/PRIVACY.md "Purpose limitation"; docs/INTEGRATION.md consent note | done |
| §9 | Method 1 self-test matrix | landing-page toggles: incognito / other browser / other device on the live demo | `/` demo section | done |
| §9 | Method 2 login-correlated accuracy, rolling 30-day window | `POST /api/link` at login; `/api/accuracy?days=30` consolidation; honesty caveat in response | e2e section J (fork = MISS); `src/lib/accuracy.ts` unit tests | done |
| §9 | Method 3 ambiguous rate as continuous health signal | `/api/stats` ambiguousRate; dashboard stat card | e2e stats assertions | done |
| §9 | Method 4 volunteer panel (primary today) | `/panel` scenario flow + `PanelReport`; accuracy tab panel rate; volunteer playbook | e2e section J; docs/VOLUNTEER-TESTING.md | done |
| §9 | Guardrail on ambiguous rate; Method-1 sanity check | dashboard shows ambiguous rate (Method 3); live demo is the Method-1 check | `/dashboard`, `/` | done (threshold value needs baseline data) |
| §10 | Phase 0 storage baseline | `fs_vid` cookie bucket as secondary candidate key | `findCandidateDevices` cookie branch; e2e B (cookie path) | done |
| §10 | Phase 1 collectors, raw vectors stored alongside cookie id | all collectors shipped; Visit.raw independent of cookie | e2e A (first visit persists full raw vector) | done |
| §10 | Phase 2 exact-match validation step | absorbed into Phase 3: exact-match is the degenerate case of the same pipeline, and its known ceiling is why §4's similarity design exists | README "matching algorithm" rationale | absorbed (documented) |
| §10 | Phase 3 weighted scoring + thresholds + drift | the core pipeline | e2e A–G | done |
| §10 | Phase 4 TLS/JA3 server-side layer | explicit documented deferral with trade-off reasoning | README "What's next"; §3 above | deferred (per spec) |
| §10 | Phase 5 measurement loop live as an ongoing metric | `/api/accuracy` + dashboard Accuracy tab, not a one-off test | e2e J | done |
| §10 | Phase 6 tune weights against measurement to reach ~85% | tunable table + raw-vector re-scoring designed for exactly this | `weights.ts` header; §4.2 above | needs data |
| §10 | Phase 7 ML-data accumulation runs in parallel | pairs export live since the queue existed | `/api/export/pairs` | done |
| §11 | Labeled pairs from ambiguous queue + logins + panel | all three sources in one JSONL export, raw vectors included | `/api/export/pairs` route; e2e K (export shape after resolutions) | done |
| §11 | Heuristic's own score/decision stored beside raw vectors | Visit.score, Visit.decision, Visit.breakdown, Visit.candidates, Visit.driftedSignals | `prisma/schema.prisma` Visit model | done |
| §11 | Dense time data (not just first/last seen) | per-visit `createdAt` + immutable raw vector = full time series of vectors | Visit schema; `/api/visits` | done |
| §11 | "Ready to train" threshold (thousands of labeled pairs) | documented expectation; export is the accumulating dataset | docs/INTEGRATION.md accuracy expectations | needs data |
| §12 | Entropy-reduction risk treated as ongoing maintenance | collectors null-tolerant; quarterly re-check documented | docs/PRIVACY.md "Signal maintenance" | done |
| §12 | Ambiguous-rate-stays-high risk → more labeled data, not new architecture | queue + export + tuning table are the feedback loop | §4/§9/§11 rows above | done (loop), needs data (outcome) |
| §12 | No single signal is load-bearing | normalization over comparable signals: any signal can drop out without breaking matching | `combine()` in similarity.ts; unit tests for partial skips | done |

## Deliberate deferrals (all per the spec's own sequencing)

1. **Phase 4 TLS/JA3 + true-IP capture** — needs a reverse-proxy layer the
   spec itself says to budget separately; no cross-browser value anyway
   (§3). Revisit only after the measurement loop shows the 85% gap is
   dominated by something TLS could fix.
2. **Adversarial defense (§1, §7)** — spoofing extensions, Tor, headless
   farms. The system detects and flags *noise*, then fails predictably
   (new device), never silently corrupting an existing record.
3. **Phase 2 as a separate shipped stage** — the spec used exact-match as a
   mid-build validation step, not a final feature; the shipped pipeline
   implements Phase 3 directly with Phase 0's cookie as the continuity
   bridge, and e2e covers the cookie path.

## What only real traffic can complete

- The **85% number itself** (Phase 6): the measurement loop, thresholds and
  tuning table are live; the number comes from volunteer-panel and
  login-correlated data over a rolling 30-day window.
- **Ambiguous-rate guardrail value** (§9): the spec says pick the threshold
  after a few months of baseline; `/api/stats` provides the series.
- **ML layer** (§11): the export produces the dataset; training is a later
  project by design ("recognize when you're ready, not something to build
  now").

## How this was verified

- **47 unit assertions** (`npm run test:unit`): per-signal similarity,
  conditional skips, Jaccard fonts, penalty multipliers, normalization,
  untrusted-vector normalization, UA parsing, salted subnet hashing,
  consolidation accuracy.
- **e2e sections A–K** (`npm run test:e2e`): drive the real HTTP pipeline —
  new-device creation, repeat re-identification, cookie vs signal-only,
  cross-browser conditional scoring, drift absorption, grey-zone queue +
  merge/new resolution, timezone penalty, noise flags, deletion, malformed
  input, login links, volunteer panel, pairs export, embed bundle.
- **CI** runs both suites plus lint and a bundle-freshness check on every
  push to main.
