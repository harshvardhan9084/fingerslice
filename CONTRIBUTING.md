# Contributing to fingerslice

Thanks for helping build an inspectable alternative to black-box fingerprinting.
This guide gets you from clone to useful PR in about five minutes.

## Development setup

Prerequisites: **Node >= 20.9** (22 recommended, see `.nvmrc`) and npm.

```bash
git clone https://github.com/harshvardhan9084/fingerslice.git
cd fingerslice
npm install
npx prisma db push      # creates prisma/dev.db (SQLite) + generates the client
npm run dev             # http://localhost:3000
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | dev server with hot reload |
| `npm run build` | production build (runs the TypeScript check) |
| `npm run lint` | ESLint |
| `npm run test:unit` | unit tests for scorers, normalizer, UA parsing, IP hashing |
| `npm run test:e2e` | 31-assertion behavioral suite against `localhost:3000` |
| `npm run db:reset` | empty the local database |
| `npm run prune` | manually run the retention sweep |

The e2e suite needs a server running: `npm run build && npm run start` in one
terminal, `npm run test:e2e` in another.

## Adding a signal

The matcher is designed so signals plug in without touching the pipeline:

1. **Collect** — add a collector in `src/sdk/collectors/`. Follow the house
   rules: hard timeout from the caller, failures degrade to `null`, never
   throw into the pipeline. If the signal can be privacy-randomized, render
   twice and set `noise: true` on disagreement (see `canvas.ts`).
2. **Type it** — add the field to `SignalVector` in `src/lib/matching/types.ts`
   and, if it is canonical, to `CanonicalVector` + the Device row mapping in
   `pipeline.ts`.
3. **Trust nothing** — extend `src/lib/normalize-vector.ts`: type-check, cap
   lengths, clamp ranges. Everything from the client is attacker-controllable.
4. **Store it** — add the column to `prisma/schema.prisma`, then `npx prisma
   db push`. Flattened columns (not JSON blobs) keep bucketing queryable.
5. **Score it** — add a scorer in `similarity.ts` and a weight in `weights.ts`.
   Read the comments there first: stability x cross-browser x entropy is the
   rationale, and volatile signals (timezone, IP) must stay penalty-only.
6. **Prove it** — add unit tests next to the scorer and an e2e scenario in
   `scripts/e2e-identify.mjs` that shows the signal changing a decision.

Signals that must NOT be added: raw IP addresses, WebRTC local/mDNS
enumeration, anything requiring a permission prompt without disclosure
(TRD Section 8 is the review checklist).

## Code style

- Comments explain *why* and cite the TRD section when a rule comes from it —
  the repo is meant to be read, not reverse-engineered.
- Zero client-side dependencies in the SDK; server deps are chosen sparingly.
- Keep the matcher pure: `similarity.ts` and `weights.ts` contain no I/O, so
  they stay unit-testable.

## Pull requests

- One logical change per PR; update tests and the README table when behavior
  changes.
- CI runs lint, build, unit tests, and the e2e suite on every push and PR.
- Fingerprinting is a sensitive domain: explain the privacy impact of your
  change in the PR description, even if the answer is "none".
