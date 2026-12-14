# Deploying fingerslice (making it publicly accessible)

fingerslice is a self-hosted web app, not a hosted service: **you deploy it**, on any
machine volunteers can reach, and you own the visitor data it collects. This guide gives
three paths from cheapest-to-start to most-permanent, then explains exactly where the
visitor data lives in every case.

The mental model is small:

```
volunteers' browsers ──> your server (this app) ──> ONE SQLite file (all visitor data)
```

Everything the system knows about visitors — canonical devices, raw per-visit vectors,
ambiguous cases, login links, volunteer reports — is rows in that single file. Deploying
is therefore two requirements:

1. The app must be reachable at a URL volunteers can open.
2. That SQLite file must sit on a disk that **survives restarts** (not a throwaway one).

## Where the visitor data lives (any deployment)

| What | Where |
| --- | --- |
| The SQLite file | `FINGERSLICE_DB_PATH` env var, default `<project>/prisma/dev.db` (in the Docker image: `/data/fingerslice.db` on the mounted volume) |
| Canonical devices | `Device` table — the stable per-machine record (last updated by drift tolerance) |
| Every visit, raw | `Visit` table — the complete raw signal vector (`raw` JSON) + the decision, score, per-signal breakdown. Never merged or overwritten (ML-ready) |
| Grey-zone queue | `AmbiguousCase` table — the labeled pairs you resolve to tune weights |
| Login ground truth | `UserLink` table (Method 2) |
| Volunteer self-reports | `PanelReport` table (Method 4) |

Ways to look at it, in order of effort:

- **`/dashboard`** — devices, raw visit log, ambiguous queue (resolve merge/new), and the
  Accuracy tab. This is the normal operator view.
- **API endpoints** — `GET /api/devices`, `GET /api/visits`, `GET /api/stats`,
  `GET /api/ambiguous`, `GET /api/accuracy`, and the ML dataset `GET /api/export/pairs`.
- **Directly in the file** — it's plain SQLite, so any client works:

  ```bash
  sqlite3 prisma/dev.db "SELECT decision, score, datetime(createdAt/1000,'unixepoch') FROM Visit ORDER BY createdAt DESC LIMIT 10;"
  ```

  (With the Docker deployment: `docker compose exec fingerslice sh -c 'sqlite3 /data/fingerslice.db ...'`,
  or copy the file out — see the backup section below.)

Because it is one file, **backup = copy the file**, and **wipe = `npm run db:reset`**
(or delete the file; the Docker container recreates the schema on next boot).

---

## Path A — your laptop + a tunnel (5 minutes, no accounts)

Best for: a testing round this week. The server runs on your machine; a tunnel gives it a
public HTTPS URL. Full details (invite message, the 6-run volunteer script) are in
[docs/VOLUNTEER-TESTING.md](VOLUNTEER-TESTING.md).

```bash
npm install && npm run setup
npm run build && npm run start        # production server on :3000
npx cloudflared tunnel --url http://localhost:3000
```

Share the printed `https://…trycloudflare.com/panel` URL. Visitor data lands in your local
`prisma/dev.db`. The data lives as long as your machine does — fine for a round, not for
an always-on demo.

## Path B — Docker on a host with persistent disk (the real public demo)

Best for: a 24/7 public demo you can link from the GitHub README. Any host that gives you
a persistent disk works: a $5 VPS (Hetzner/DigitalOcean/Oracle free tier), or a platform
with a volume (Fly.io, Railway, Render). SQLite needs no database service — the file just
has to survive.

On your own VPS (Docker + Docker Compose installed):

```bash
git clone https://github.com/harshvardhan9084/fingerslice && cd fingerslice
export FINGERSLICE_IP_SALT=$(openssl rand -hex 32)   # generate once, then keep it in the env
docker compose up -d --build
```

- The schema is created inside the mounted volume on first boot (`prisma db push` runs
  automatically); visitor data persists across restarts and image upgrades.
- Put HTTPS in front (Caddy, nginx + certbot, or your platform's TLS). Example Caddyfile:
  `demo.yourdomain.com { reverse_proxy localhost:3000 }`
- Backups are one command — copy `/data/fingerslice.db` out of the volume
  (see the comment in [docker-compose.yml](../docker-compose.yml)).

Platform variants (same image, same volume idea):

| Host | What to configure |
| --- | --- |
| Fly.io | `fly launch` (or `fly deploy`), add a volume mounted at `/data`, set `FINGERSLICE_IP_SALT` secret |
| Railway / Render | Dockerfile deploy + persistent disk mounted at `/data`, set the salt env var |

## Path C — serverless (Vercel & friends): not yet

Serverless platforms have an **ephemeral filesystem** — a SQLite file written by one
request may not exist for the next, so visitor data would silently evaporate. Supporting
Vercel properly means swapping the storage layer to a hosted database (e.g. Postgres via
Neon/Supabase, or libSQL via Turso) behind the same Prisma client. That is a planned
adaptation, not a config change today — until then, use Path B. The codebase keeps raw
vectors per visit precisely so this migration stays mechanical.

---

## Environment variables

| Variable | Purpose | Default |
| --- | --- | --- |
| `FINGERSLICE_DB_PATH` | Location of the SQLite file. Absolute or relative to the project root. Read by the app, `prisma db push`, and `npm run db:reset` | `<project>/prisma/dev.db` |
| `FINGERSLICE_IP_SALT` | Salt for the hashed IP-subnet penalty signal. **Set a stable random value in production** (e.g. `openssl rand -hex 32`); changing it invalidates existing IP hashes | (dev fallback) |
| `FINGERSLICE_RETENTION_DAYS` | Retention window for visits/cases/devices (TRD §8); clamped to 30–3650 | `396` (≈ 13 months) |

## Updating a deployment

```bash
git pull
docker compose up -d --build     # rebuilds; the volume (and its data) stays
```

The schema is pushed idempotently on boot, so additive schema changes apply themselves.
Never change `FINGERSLICE_IP_SALT` after launch unless you accept stale IP hashes.

## Ops checklist for a public instance

1. `FINGERSLICE_IP_SALT` set to a long random string, kept stable.
2. HTTPS in front of the app (the SDK needs a secure context for several signals).
3. Backups: cron a copy of the SQLite file.
4. Link the demo from the README and invite volunteers via
   [VOLUNTEER-TESTING.md](VOLUNTEER-TESTING.md) — the `/panel` page is the entry point,
   the dashboard's Accuracy tab is the scoreboard.
5. Remember the privacy stance: this is your own demo database, pseudonyms only, and every
   device is deletable via `DELETE /api/devices/<id>` or the dashboard's Delete button.
