# Using fingerslice on your existing site (drop-in embed)

fingerslice is not only a standalone demo app — the browser SDK ships as a single
JavaScript file that any site, on any stack, can load with one script tag. Your existing
site keeps serving its pages; fingerslice (self-hosted, on its own host) does the signal
collection and identification in the background and answers with a decision.

## 1. Deploy fingerslice somewhere public

One host runs the whole thing (app + API + the SDK file). See [DEPLOY.md](DEPLOY.md) —
Docker on a VPS/Lightsail/EC2 with a persistent volume is the standard path. Call that
address `https://fs.yourdomain.com` below.

## 2. Add the script tag

```html
<script src="https://fs.yourdomain.com/fingerslice.js"
        data-endpoint="https://fs.yourdomain.com"></script>
```

`data-endpoint` tells the SDK where the API lives (it defaults to the current origin, so
it is only needed when fingerslice runs on a different host — the usual setup).

## 3. Identify visitors

```js
window.fingerslice.identify().then(({ vector, result }) => {
  console.log(result.decision);  // "matched" | "new" | "ambiguous"
  console.log(result.score);     // normalized similarity score of the best candidate
  console.log(result.deviceId);  // stable device record the visit was attributed to
  console.log(result.breakdown); // per-signal contribution that built the score
});
```

You get the same inspectable decision the demo shows — not an opaque ID. The `vector`
return value is the raw signal vector that was sent (useful for logging/debugging).

Options (all optional, passed as one object):

```js
window.fingerslice.identify({
  endpoint: "https://fs.yourdomain.com", // overrides data-endpoint
  ignoreCookie: true,                    // skip the Phase 0 cookie bucket (signal-only)
});
```

`collectSignals()` is also exported if you want the raw vector without sending it.

## What happens across origins

- **Cookie-free by design.** The cross-origin fetch omits credentials, so fingerslice's
  first-party cookie is neither read nor written on your visitors' browsers. Matching in
  embed mode is driven by signals alone — WebGL, audio, canvas, fonts, hardware, screen —
  which is exactly the capability the project exists to demonstrate.
- **CORS.** `/api/identify` answers preflights and cross-origin POSTs. The default allows
  any origin so the embed works out of the box; lock it to your site in production:

  ```
  FINGERSLICE_CORS_ORIGINS=https://yoursite.com,https://www.yoursite.com
  ```

  (set it on the fingerslice deployment; see the env table in DEPLOY.md)

## Operational notes

- **One host, one database.** Visits from your site land in the same SQLite file as the
  dashboard/panel demo. Filter by `uaFamily`, or deploy a second instance (a separate
  `FINGERSLICE_DB_PATH`/volume) if you want your site's traffic isolated.
- **Bundle freshness.** `public/fingerslice.js` is built from `src/sdk/` with
  `npm run build:sdk`; CI fails if the committed bundle is stale. Pin a git tag for the
  URL you embed in production (`https://fs.yourdomain.com/fingerslice.js` is rebuilt per
  deploy, so upgrade consciously).
- **Secure context.** Serve fingerslice over HTTPS — several signal APIs require it, and
  mixed content will block the script on HTTPS sites.
- **Consent.** Device fingerprinting has real legal exposure in many jurisdictions (GDPR
  and similar regimes treat it as tracking). Get advice for your jurisdiction, disclose it
  in your privacy policy, and honor consent choices — do not call `identify()` for
  visitors who opted out. The project's own stance (what is stored, what never is) is in
  [PRIVACY.md](PRIVACY.md).
- **Accuracy expectations.** The heuristic targets ≥ 85% correct re-identification over a
  rolling 30-day window (TRD Section 9, measured by the dashboard's Accuracy tab). The
  labeled pairs your traffic generates are exported at `/api/export/pairs` — that is the
  dataset the ML layer trains on toward ~99%.
