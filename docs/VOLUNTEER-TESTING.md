# Volunteer testing playbook

This is the step-by-step recipe for running a testing round with real volunteers — the
primary accuracy measurement (TRD §9, Method 4, target ≥ 85%) until real logged-in traffic
exists. Every volunteer session also produces labeled `(visit A, visit B, same_device)`
pairs in `/api/export/pairs`, which is exactly the dataset the future ML layer trains on.

Total effort for one round: **about 30 minutes of your time, 10 minutes per volunteer.**

## Step 1 — Put a server where volunteers can reach it

Volunteers just need a URL. Pick whichever is easiest:

**Same Wi-Fi / LAN (fastest for a quick round):**

```bash
npm run setup && npm install   # once
npm run dev
```

Then share `http://<your-lan-ip>:3000/panel` (find it with `ipconfig` on Windows or
`ip addr` / `ifconfig` on macOS/Linux). Make sure the port is reachable from their device.

**Anyone, anywhere (tunnel):**

```bash
npm run build && npm run start        # prod server on :3000
npx cloudflared tunnel --url http://localhost:3000
# or: npx localtunnel --port 3000
```

This prints a public `https://…trycloudflare.com` URL — share `<that-url>/panel`.

> Both options above run on your machine, so the visitor data stays in your local
> `prisma/dev.db`. For an always-on public deployment (Docker on a VPS with a persistent
> volume, HTTPS, backups), see **[DEPLOY.md](DEPLOY.md)**.

> The demo traffic script (`npm run demo`) is optional before a round: it makes the
> dashboard look alive for screenshots, but panel accuracy should be measured on a clean
> database. `npm run db:reset` wipes everything if you want a fresh start.

## Step 2 — Send the invite

Copy-paste this message (edit the URL):

> **Help me test my open-source browser-fingerprinting project (10 min, anonymous)**
>
> I built an open-source system that recognizes the same *device* across browsers and
> cleared cookies — without storing your IP or any real identity. I need help measuring how
> accurate it actually is.
>
> What you do: open this link and follow the 6 short steps on the page —
> **<YOUR-URL>/panel**
>
> Rules that make your reports count:
> 1. Same machine = same nickname, every time (e.g. `home-thinkpad`). Different machine = different nickname.
> 2. Use a pseudonym as volunteer code (e.g. `vol-alexa`) — never your real name.
> 3. No real name, email, or anything identifying in the notes.
>
> What gets stored: browser signals (GPU string, canvas/audio hashes, fonts, screen size, timezone) and your self-report. **No IP, no cookies-based tracking profile, deletable on request.** Everything is open source: <https://github.com/harshvardhan9084/fingerslice>

## Step 3 — The 10-minute volunteer script

The `/panel` page auto-identifies the browser on load; the volunteer just labels it. Ask
each volunteer to do these **6 runs**, always with the **same machine label** for the same
physical machine:

| # | Where to open the page | What this tests |
| --- | --- | --- |
| 1 | Normal window | Baseline — first visit creates the machine's device record |
| 2 | Reload the page | Cookie bucket: trivially matched |
| 3 | Incognito / private window | Signal-only match (no cookie) |
| 4 | Second browser (e.g. Firefox if they used Chrome) | Cross-browser match, conditional canvas rule |
| 5 | After clearing site data for the site | Drift + signal-only match |
| 6 | A *different* machine, new label | Control: must create a separate device |

Runs 3–5 are the judged events: each one should land on the *first* device record created
in run 1 for that machine label. Run 6 guards against everything matching everything.

If a volunteer has VPN/proxy running, ask them to leave it **on for the whole round** (IP is
a penalty-only signal; switching mid-round pollutes the sample) and mention it in Notes.

## Step 4 — Watch the results

Open **`/dashboard` → Accuracy tab** after volunteers start reporting:

- **Method 4 · volunteer panel** — the headline number: share of repeat reports landing on
  the machine's first device. TRD target: **≥ 85%** over a rolling 30-day window.
- **Ambiguous rate** (top card) — a healthy system keeps the grey zone small; a spike means
  weights need tuning.
- **`/api/export/pairs`** — download the labeled pairs your volunteers just generated.

## Step 5 — File the findings

Ask volunteers (or file yourself) a GitHub issue using the **"Volunteer test report"**
template: it captures per-scenario outcomes (matched / new / ambiguous / wrong device),
browser + OS versions, and anything unusual (extensions, VPN, uncommon fonts). Reports with
wrong-device outcomes are the most valuable — they're the retuning signal.

## Hygiene rules (these keep the metric honest)

1. **One label per machine, forever.** `home-thinkpad` must never cover two machines.
2. **Pseudonyms only.** Volunteer codes are stored in cleartext in the demo DB.
3. **Repeat scenarios**, not just one run per machine — accuracy is measured on repeats.
4. Don't reset the database mid-round unless everyone knows; resets orphan reports.
5. A volunteer's machine that reports only once produces no judged event (that's fine —
   it still creates the anchor for their next round).

## Privacy promise you can quote

- Full IPs are never stored — only a salted SHA-256 of the /24 subnet (penalty-only).
- Timezone is penalty-only; WebRTC local-IP enumeration is deliberately not collected.
- Everything a volunteer produced is deletable: `DELETE /api/devices/<id>` removes a device
  and all its visits (the dashboard's Delete button does this).
- Raw vectors are stored unmerged and un-overwritten (auditability), and pruned after
  `FINGERSLICE_RETENTION_DAYS` (default ≈ 13 months).

## Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| Volunteer sees "Signal collection failed" | They're offline, or an extension blocks `fetch`; ask for the exact message |
| Page stuck on "Collecting signals…" | A collector timing out under a hardened browser — wait ~2 s; it degrades to null signals by design |
| Everything shows "new" | Server restarted with a different `FINGERSLICE_IP_SALT`, or DB was reset mid-round |
| Two volunteers get the same device id | Genuinely interesting (identical hardware + timezone)! Check the Ambiguous queue and report it |
| Panel rate looks 0% or 100% with 1-2 events | Too few events — recruit more volunteers or more scenarios before drawing conclusions |
