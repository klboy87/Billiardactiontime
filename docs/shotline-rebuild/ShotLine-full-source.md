# Shot Line: complete source code (Billiard Action Time)

> **Size:** 330,897 characters, about 95,000 tokens (roughly characters ÷ 3.5). This fits in one message; no split into parts was needed.
> **Source:** public repo github.com/klboy87/Billiardactiontime, branch `main`, commit `a2eff1bc22e1ce5305bd305965deffa27a54b8da` (2026-12-09T00:38:36Z).
> **Contents:** 56 source and config files inlined in full below, plus the lockfile and 4 binary images (listed by path; they are in the companion `ShotLine-source.zip`).
> Nothing secret is included: no `.env` file, no tokens. The admin gate refers to the environment variable **`ADMIN_TOKEN`** by name only.

---

## Instructions for Claude

You are rebuilding **Shot Line**, a private pool "shot line" camera web app (an installable PWA) made for Billiard Action Time (billiardactiontime.com). Everything needed to recreate it exactly is in this document. **Recreate every file below byte-for-byte at the path in its `###` heading**, keeping the folder layout shown in the tree. Do not rename files, change import paths, or "simplify" the geometry: the tests check exact results.

### What the app is

Shot Line runs on a phone in the browser. You point the rear camera at a real pool table (or open a photo, or load the built-in sample table), tap the four corner pockets to calibrate, and the app draws the aim lines for the shot on top of the picture, in the photo's perspective. It has no backend of its own and never uploads the picture.

### Features to keep (all present in the code below)

1. **Photo/camera input and 4-corner calibration.** Tap the four corner pockets in order (near-left, near-right, far-right, far-left). The app builds a **homography** between the picture and the real table (7 ft = 39×78 in, 8 ft = 44×88 in, 9 ft = 50×100 in; balls are 2.25 in). It works out which way the table runs in the photo ("From the end" / "From the side"). Corner taps that land off the photo, and lopsided outlines, are rejected. After calibration the corners lock, so a tap near a corner picks the **ball**, not the corner handle; use *Edit corners* or a long-press to move corners.
2. **Straight cuts with the ghost ball.** Tap the cue ball, then the object ball, then a pocket. It draws the ghost ball (one ball diameter behind the object ball on the line to the pocket), the aim line, the object ball's path into the pocket and the cue ball's path after contact (tangent line, with speed Soft/Medium/Firm/Hard and a tip pad for follow/draw/english). The readout shows the cut angle, direction, ball fraction (full, ¾, ½, ¼, thin), difficulty, aim window, and scratch warnings. Cuts up to 85° are allowed and flagged thin above 70°.
3. **Bank.** A one-rail bank using mirror reflection off the cushion line inset by one ball radius. It shows into-rail and off-rail angles (measured from the cushion, 90° = square), the diamond count of the contact, and a short/long correction slider. Shallow banks get a bigger contact marker and a note saying how far the contact is from the pocket.
4. **Kick with 1 to 7+ rails and Solve.** Pick a **starting ball**, a **first rail** point, and an **end spot**. The cue ball's path reflects off any number of rails until it reaches the end spot. The rail picker offers *Any, 1, 2, 3, 4, 5, 6, 7+*, and **Solve** finds routes for the chosen number of rails (the engine supports up to 10 rails); you can step through multiple solutions.
5. **Pocket-map aiming.** A small mini map of the table, oriented to the camera, with dots for the pockets. Tapping a pocket on the mini map shows where and how much to hit the ball to make it into that pocket (and sets the end spot in Kick). **This must stay intact.**
6. **Find balls and collision warnings.** *Find balls* runs a gradient-Hough circle detector inside the calibrated table to mark the other balls; you can add or drag balls by hand. Paths show the first ball they would hit, and Solve skips blocked routes unless the *Balls* / *Ignoring* (ignore-balls) toggle is on.
7. **Label placement.** Angle/diamond labels are placed on open cloth, away from balls, pockets and the ghost ball, with a thin pointer line. The readout panel is compact so the angle and the Kick rail picker with Solve stay on screen on a phone; only the notes scroll.
8. **Smooth HiDPI lines.** The canvas is scaled by `devicePixelRatio` (capped), and lines are one even width (3.25 CSS px) with round caps and joins, a dark edge and a soft glow, so they look sharp and clean on any cloth. Lines ease into place when things move (see `src/lines.ts`).
9. **Extras:** Hold (freeze the camera), save/share a PNG of the frame with the lines, record a short clip, table size and pocket-opening presets, throw compensation toggle, installable PWA with an offline service worker.

### Tech stack

- **App (`shotline/`):** React 19 + TypeScript, built with Vite 8 (`base: "/admin/shotline/"`), Vitest for tests, oxlint for lint, self-hosted fonts via `@fontsource/outfit` and `@fontsource/syne`. Canvas 2D for the overlay. PWA manifest + service worker.
- **Site server (repo root):** Node ≥ 22.13 (uses built-in `node:sqlite`), plain `node:http`, no framework. It serves the committed build `shotline/dist/` at `/admin/shotline/` behind the admin gate in `src/shotline.js`. Railway (Nixpacks) auto-deploys from `main` with `node server.js`.

### Folder tree (files in this bundle)

```
public/
  sw.js
shotline/
  public/
    icons/
      apple-touch-icon.png
      icon-192.png
      icon-512.png
    sample/
      table.jpg
      table.json
    favicon.svg
    manifest.webmanifest
    sw.js
  scripts/
    make_icons.py
    render_sample.py
    shoot.mjs
  src/
    engine/
      bank.test.ts
      bank.ts
      detect.test.ts
      detect.ts
      format.ts
      homography.test.ts
      homography.ts
      kick.test.ts
      kick.ts
      labels.test.ts
      labels.ts
      map.test.ts
      map.ts
      orient.test.ts
      orient.ts
      sample.test.ts
      shot.test.ts
      shot.ts
      table.ts
      vec.ts
    App.tsx
    Home.tsx
    Panel.tsx
    Session.tsx
    camera.ts
    draw.ts
    icons.tsx
    index.css
    lines.test.ts
    lines.ts
    main.tsx
    selection.test.ts
    selection.ts
  .gitignore
  .oxlintrc.json
  README.md
  index.html
  package-lock.json
  package.json
  tsconfig.app.json
  tsconfig.json
  tsconfig.node.json
  vite.config.ts
  vitest.config.ts
src/
  shotline.js
test/
  admin-tool.test.js
package.json
railway.json
server.js
```

Plus build output (committed in the repo, **not** inlined; regenerate with `npm run build`):
```
shotline/
  dist/
    assets/
      index-CDz1RihZ.css
      index-CS_BZtgG.js
      outfit-latin-400-normal-BGsTXAXT.woff2
      outfit-latin-400-normal-DMwTpYkH.woff
      outfit-latin-500-normal-ClnHRwRh.woff
      outfit-latin-500-normal-DKnIMDSk.woff2
      outfit-latin-600-normal-B7SfZ07L.woff2
      outfit-latin-600-normal-BEfTtDA7.woff
      syne-latin-600-normal-BiwQbQXw.woff2
      syne-latin-600-normal-dRu9QuIh.woff
      syne-latin-700-normal-AF3Rs61n.woff2
      syne-latin-700-normal-Cd-_iCn5.woff
    icons/
      apple-touch-icon.png
      icon-192.png
      icon-512.png
    sample/
      table.jpg
      table.json
    favicon.svg
    index.html
    manifest.webmanifest
    sw.js
```

### How to install, build, test and run

App only (development, no admin gate):
```bash
cd shotline
npm ci            # or: npm install   (uses shotline/package-lock.json)
npm test          # vitest: 11 files, 50 tests
npm run build     # tsc -b && vite build  -> shotline/dist/
npm run dev       # Vite dev server on http://127.0.0.1:8734/admin/shotline/
```
The camera only works on HTTPS or `localhost`. `?demo` on the URL loads the sample table.

On the website: the built `shotline/dist/` folder is committed to the repo, and the site server serves it at `/admin/shotline/`. After changing the app, rebuild and commit `dist/`. Start the site with `npm start` at the repo root (`node server.js`), with `ADMIN_TOKEN` set in the environment or `.env`.

### How the admin gate works

- The path prefix is `/admin/shotline` (`PREFIX` in `src/shotline.js`). It is checked **before** the public static handler, so nothing under it can leak from `public/`.
- Access is granted if **either** the request carries `Authorization: Bearer <ADMIN_TOKEN>` (compared in constant time), **or** it carries the `bat_shotline` **HttpOnly** cookie.
- The cookie is `v1.<expiry>.<generation>.<HMAC-SHA256(ADMIN_TOKEN, "v1.<expiry>.<generation>")>`, lasts 30 days, and is `Path=/admin/shotline; HttpOnly; SameSite=Strict` (plus `Secure` when `PUBLIC_URL` is https). It is not a second password: it is signed with the admin token.
- A successful `/api/admin/*` request (the admin dashboard, which keeps the token in localStorage) sets the cookie, so the dashboard's "Shot Line" link opens the tool in the browser.
- `POST /api/admin/logout` bumps a generation counter stored in SQLite (`shotline_session`), which invalidates every previously issued cookie, and clears the cookie. The dashboard also clears the `shot-line` caches and unregisters the app's service worker.
- If `ADMIN_TOKEN` is not set at all, the route returns **403** ("Admin is disabled until ADMIN_TOKEN is set"). Logged out / wrong token returns **401**, the same body as `/api/admin`.
- Every response under the prefix gets `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow`, `Permissions-Policy: camera=(self)`, and its own Content-Security-Policy that allows the app's self-hosted fonts, workers and blob media. `resolveFile` blocks path traversal (`..`, encoded `%2e%2e`, symlinks out of `dist/`).
- The app's service worker caches only after the server accepted the session and drops its cache on a 401/403; the site's own service worker (`public/sw.js`) leaves `/admin/` alone.
- `test/admin-tool.test.js` checks all of this.

### Files not inlined in this document

- `shotline/package-lock.json`: npm lockfile (77,091 bytes, sha256 2f06845979b6…). Listed only, not inlined. `npm ci` uses it to install the exact dependency versions.
- `shotline/public/icons/apple-touch-icon.png`: binary image (1,888 bytes).
- `shotline/public/icons/icon-192.png`: binary image (2,046 bytes).
- `shotline/public/icons/icon-512.png`: binary image (5,840 bytes).
- `shotline/public/sample/table.jpg`: binary image (155,937 bytes).

Build output, committed in the repo but **not** in the zip either (regenerate it with `npm run build` in `shotline/`; the result is byte-identical):

- `shotline/dist/assets/index-CDz1RihZ.css`: build output (14,375 bytes).
- `shotline/dist/assets/index-CS_BZtgG.js`: build output (310,021 bytes).
- `shotline/dist/assets/outfit-latin-400-normal-BGsTXAXT.woff2`: build output (14,032 bytes).
- `shotline/dist/assets/outfit-latin-400-normal-DMwTpYkH.woff`: build output (18,232 bytes).
- `shotline/dist/assets/outfit-latin-500-normal-ClnHRwRh.woff`: build output (17,688 bytes).
- `shotline/dist/assets/outfit-latin-500-normal-DKnIMDSk.woff2`: build output (13,528 bytes).
- `shotline/dist/assets/outfit-latin-600-normal-B7SfZ07L.woff2`: build output (14,140 bytes).
- `shotline/dist/assets/outfit-latin-600-normal-BEfTtDA7.woff`: build output (18,412 bytes).
- `shotline/dist/assets/syne-latin-600-normal-BiwQbQXw.woff2`: build output (14,340 bytes).
- `shotline/dist/assets/syne-latin-600-normal-dRu9QuIh.woff`: build output (18,236 bytes).
- `shotline/dist/assets/syne-latin-700-normal-AF3Rs61n.woff2`: build output (14,072 bytes).
- `shotline/dist/assets/syne-latin-700-normal-Cd-_iCn5.woff`: build output (18,088 bytes).
- `shotline/dist/favicon.svg`: build output (562 bytes).
- `shotline/dist/icons/apple-touch-icon.png`: build output (1,888 bytes).
- `shotline/dist/icons/icon-192.png`: build output (2,046 bytes).
- `shotline/dist/icons/icon-512.png`: build output (5,840 bytes).
- `shotline/dist/index.html`: build output (1,238 bytes).
- `shotline/dist/manifest.webmanifest`: build output (723 bytes).
- `shotline/dist/sample/table.jpg`: build output (155,937 bytes).
- `shotline/dist/sample/table.json`: build output (630 bytes).
- `shotline/dist/sw.js`: build output (2,182 bytes).

### Notes

- The rest of the website's server code (`src/app.js`, `src/db.js`, and about 40 other site modules, ~1 MB) is **not** part of Shot Line and is not included in full. The exact pieces of `src/app.js` that wire in and protect Shot Line are included below as excerpts. To run `test/admin-tool.test.js` you need the full site checkout.
- `shotline/README.md` mentions `docs/screenshots/`; that folder is not in the repo.
- Rebuild check performed on this bundle: from a fresh extraction of the zip, `npm ci && npm test && npm run build` in `shotline/` passed (50/50 tests), and the produced `dist/` was byte-identical to the `dist/` committed on `main`. With that `dist/` in a full site checkout, the site tests (including the admin-gate tests) passed 11/11.

---

## Part A: Shot Line app (`shotline/`)

### shotline/.gitignore

````
node_modules
*.local
.DS_Store
````

### shotline/.oxlintrc.json

````json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
````

### shotline/README.md

````markdown
# Shot Line

A free, installable phone web app for aiming a pool shot. Point the rear camera at a real table, or open a photo, and Shot Line draws the aim line, the ghost ball, the cut, the object ball's path into the pocket, and where the cue ball runs after contact.

It is a static site. There is no account, no backend, and no LiDAR. The picture never leaves the phone.

Shot Line is a [Billiard Action Time](https://billiardactiontime.com) tool.

![The sample table before the overlay](docs/screenshots/before.jpg)

![The same table with the shot drawn on it](docs/screenshots/after.png)

## Run it locally

You need Node 20 or newer.

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:8734` on this computer, or the Network URL Vite prints if your phone is on the same Wi‑Fi. The camera only works in a secure context: `localhost` counts, and so does HTTPS.

```bash
npm test          # geometry tests
npm run build     # static site in dist/
npm run preview   # serve dist/ on port 8734
```

## Use it

1. **Open the camera**, **use a photo**, or **load the sample table**. The sample is a measured 9 ft table, already calibrated, so you can read a shot immediately.
2. **Tap the four corner pockets** in order: near-left, near-right, far-right, far-left. That builds a homography from the picture onto the playing surface, and the lines are drawn in that perspective.
3. If the white frame misses the cushions, open setup and switch **From the end** / **From the side**. "From the end" means the near rail is the short rail.
4. Choose **7 ft, 8 ft, or 9 ft**. Playing surfaces are 39×78, 44×88, and 50×100 inches. Balls are 2.25 inches.
5. Tap the **cue ball**, then the **object ball**. **Ball** drops extra balls that can block a shot. Drag any ball to move it. **Find** runs a best-effort circle detector inside the calibrated table and lets you correct it.
6. Tap a **pocket**, or leave **Auto** on and Shot Line picks the easiest makeable one.
7. Read the panel: pocket, cut and direction, ball fraction, difficulty, aim window, and whether the object ball goes in.
8. **Bank** switches to a one-rail bank. The pink line runs from the object ball to the cushion to the pocket. Into-rail and off-rail angles match on the mirror line, and the contact is numbered in diamonds from the near end of a side rail or the left end of an end rail. The short/long slider is only a guess for speed, spin, and cloth. The mirror line is the starting aim.
8. **Speed** (Soft, Medium, Firm, Hard) and the **tip pad** change the cue ball after contact. Up is follow, down is draw, left and right are english. Center is a stun: the 90° tangent line.
9. **Hold** freezes the camera and keeps the overlay. The download button saves or shares a PNG of the frame with the lines on it, for a post. **Rec** records the canvas when the browser supports it (about 20 seconds, WebM or MP4).

On iPhone, install it from Safari with Share → Add to Home Screen. On Android, Chrome can install it from the browser menu. It then opens full screen and works offline after the first load.

## Build

`npm run build` writes the static site to `dist/`. The site serves that folder at `/admin/shotline/` for a logged-in admin. `base` in `vite.config.ts` is that path. Rebuild `dist/` after changing the app and keep the folder with the site. The camera needs HTTPS (or localhost).

## What is exact, and what is a coaching model

Exact, and covered by unit tests:

- The ghost ball sits one ball diameter, 2.25 in, behind the object ball on the line to the pocket.
- The cut angle is the angle between the cue-to-ghost line and that line of centers. "To the right" means the object ball leaves to the shooter's right.
- The fraction is `1 − sin(cut)`, labeled by the nearest of full, ¾, ½, ¼, and thin. A 30° cut is a half-ball hit.
- With the tip centered, the cue ball leaves on the 90° tangent. A straight stun shot stops the cue ball.
- A homography maps the four tapped corners onto the real rectangle. Straight lines on the table stay straight on the screen. Balls and the ghost are drawn as projected circles, so they sit in perspective.

Approximate, on purpose:

- Pocket mouths are presets (tight / standard / easy), not a measurement of a Diamond, Brunswick, or Valley. Standard uses a 4.75 in corner and a 5.25 in side. The aim window is how far you can miss the ghost and still send the object ball's center through that opening, and the degree number is only as good as that assumption.
- Follow bends the departure forward of the tangent and draw bends it back. Slower speeds bend more. Side english adds a small extra twist and kicks the rebound off a rail. Travel distance uses a single cloth deceleration. None of this is a full collision model: there is no squirt, swerve, curve while the ball is sliding, or throw unless you turn throw compensation on in setup.
- Throw compensation, off by default, shifts the ghost a few degrees thinner (peaking near 4°) so cut-induced throw can bring the object ball back to the pocket.
- A scratch is the cue path falling into a gap in the cushions. "Cue ball ends 47 cm from contact" is the rolling distance of that model, not a measured speed.
- **Find** is a gradient Hough circle detector (the same family as OpenCV's HoughCircles) limited to the table and to the radius the homography predicts. Glare, pockets, and prints fool it. Drag the rings.

## Tests

```bash
npm test
```

The tests check the ghost ball position, a constructed 30° half-ball cut and its direction, the 90° tangent (including follow, draw, and that a softer tip bends more), homography round-trip, pocket windows, scratches, cushion bounces, a blocked aim line, and that the committed sample scene is a makeable far-left cut that does not scratch on a stun shot.

## The sample picture

`public/sample/table.jpg` is an original render, not a stock photo, so the four corners and the ball centers are known exactly. Regenerate it with Pillow and NumPy:

```bash
python3 scripts/render_sample.py
```

`scripts/shoot.mjs` opens the app in headless Chrome, checks the readout, changes speed and spin, taps the four corners again, and writes `docs/screenshots/`.

## Privacy

`getUserMedia` frames and uploaded photos are drawn on a canvas in the page. Nothing is uploaded. The service worker only caches this site's own files so it can open again offline.
````

### shotline/index.html

````html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#090b0d" />
    <meta name="description" content="Shot Line shows the cut, the ghost ball, and the cue ball path on a live pool table. A Billiard Action Time tool." />
    <meta name="robots" content="noindex, nofollow" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Shot Line" />
    <link rel="icon" href="%BASE_URL%favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="%BASE_URL%icons/apple-touch-icon.png" />
    <link rel="manifest" href="%BASE_URL%manifest.webmanifest" />
    <title>Shot Line · Billiard Action Time</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
````

### shotline/package.json

````json
{
  "name": "shot-line",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite --host 0.0.0.0 --port 8734 --strictPort",
    "build": "tsc -b && vite build",
    "lint": "oxlint",
    "preview": "vite preview --host 0.0.0.0 --port 8734 --strictPort",
    "test": "vitest run",
    "sample": "python3 scripts/render_sample.py"
  },
  "dependencies": {
    "@fontsource/outfit": "^5.3.1",
    "@fontsource/syne": "^5.3.1",
    "react": "^19.3.1",
    "react-dom": "^19.3.1"
  },
  "devDependencies": {
    "@types/node": "^26.6.6",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.3.0",
    "oxlint": "^1.94.0",
    "puppeteer-core": "^26.0.0",
    "typescript": "~7.0.2",
    "vite": "^8.4.0",
    "vitest": "^5.1.2"
  }
}
````

### shotline/public/favicon.svg

````svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#090b0d"/>
  <circle cx="32" cy="32" r="20" fill="#10704e"/>
  <circle cx="18" cy="18" r="3.2" fill="#5dffe0"/>
  <line x1="42" y1="44" x2="30" y2="30" stroke="#f4efe4" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="30" cy="30" r="4.2" fill="none" stroke="#f4efe4" stroke-width="1.6"/>
  <line x1="28" y1="28" x2="18" y2="18" stroke="#f0c14d" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="42" cy="44" r="3.4" fill="#f4ecdc"/>
</svg>
````

### shotline/public/manifest.webmanifest

````json
{
  "name": "Shot Line",
  "short_name": "Shot Line",
  "description": "See the shot before you shoot. A Billiard Action Time tool for the live table.",
  "id": "/admin/shotline/",
  "start_url": "/admin/shotline/",
  "scope": "/admin/shotline/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#090b0d",
  "theme_color": "#090b0d",
  "icons": [
    { "src": "/admin/shotline/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/admin/shotline/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/admin/shotline/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
````

### shotline/public/sample/table.json

````json
{
  "image": "table.jpg",
  "width": 1080,
  "height": 1440,
  "tableSize": "9",
  "filming": "end",
  "pocketFit": "standard",
  "corners": [
    [
      78.0,
      1310.0
    ],
    [
      1002.0,
      1336.0
    ],
    [
      848.0,
      268.0
    ],
    [
      236.0,
      246.0
    ]
  ],
  "cue": [
    37.0,
    24.0
  ],
  "object": [
    26.0,
    66.0
  ],
  "extras": [
    [
      11.0,
      42.0
    ],
    [
      44.0,
      80.0
    ],
    [
      16.0,
      92.0
    ],
    [
      42.0,
      48.0
    ]
  ],
  "note": "Original rendered table. Corners are the playing-surface pockets, in tap order."
}
````

### shotline/public/sw.js

````js
const BASE = "/admin/shotline";
const CACHE = "shot-line-v2";

// HTTP responses are private and no-store so a shared or logged-out cache cannot replay them.
// This worker keeps a copy only after the server accepted the admin session. A 401 or 403
// drops that copy, so logging out wins over the offline fallback.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([`${BASE}/`, `${BASE}/manifest.webmanifest`, `${BASE}/favicon.svg`])),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener("message", (event) => {
  if (event.data === "logout") {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("shot-line")).map((key) => caches.delete(key)))));
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || (!url.pathname.startsWith(`${BASE}/`) && url.pathname !== BASE)) return;
  event.respondWith(
    fetch(request).then((response) => {
      if (response.status === 401 || response.status === 403) {
        event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("shot-line")).map((key) => caches.delete(key)))));
        return response;
      }
      if (response.ok && response.type === "basic") {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
      }
      return response;
    }).catch(async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      if (request.mode === "navigate") {
        const home = await caches.match(`${BASE}/`) || await caches.match(`${BASE}/index.html`);
        if (home) return home;
      }
      return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
    }),
  );
});
````

### shotline/scripts/make_icons.py

````python
#!/usr/bin/env python3
"""App icons: a felt disc, an aim line, a ghost ring. Original mark."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "icons"


def draw_icon(size: int, maskable: bool) -> Image.Image:
    img = Image.new("RGBA", (size, size), (9, 11, 13, 255))
    draw = ImageDraw.Draw(img)
    pad = int(size * (0.16 if maskable else 0.08))
    radius = int(size * 0.18)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=(9, 11, 13, 255))
    # Felt.
    cx = cy = size / 2
    felt_r = size * (0.30 if maskable else 0.36)
    draw.ellipse((cx - felt_r, cy - felt_r, cx + felt_r, cy + felt_r), fill=(16, 110, 78, 255))
    # Pocket hint.
    pr = size * 0.045
    draw.ellipse((cx - felt_r * 0.72 - pr, cy - felt_r * 0.72 - pr, cx - felt_r * 0.72 + pr, cy - felt_r * 0.72 + pr), fill=(93, 255, 224, 255))
    # Aim line and ghost.
    x0, y0 = cx + felt_r * 0.42, cy + felt_r * 0.38
    x1, y1 = cx - felt_r * 0.05, cy - felt_r * 0.02
    draw.line((x0, y0, x1, y1), fill=(244, 239, 228, 255), width=max(2, size // 28))
    gr = size * 0.055
    draw.ellipse((x1 - gr, y1 - gr, x1 + gr, y1 + gr), outline=(244, 239, 228, 255), width=max(2, size // 40))
    # Object path.
    draw.line((x1 - size * 0.02, y1 - size * 0.03, cx - felt_r * 0.72, cy - felt_r * 0.72), fill=(240, 193, 77, 255), width=max(2, size // 32))
    # Cue ball.
    br = size * 0.055
    draw.ellipse((x0 - br, y0 - br, x0 + br, y0 + br), fill=(244, 236, 214, 255))
    # Keep the rounded-rect mask for the non-maskable icon's corners.
    if not maskable:
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
        img.putalpha(mask)
    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    draw_icon(192, False).save(OUT / "icon-192.png")
    draw_icon(512, False).save(OUT / "icon-512.png")
    draw_icon(180, False).save(OUT / "apple-touch-icon.png")
    print("icons written")


if __name__ == "__main__":
    main()
````

### shotline/scripts/render_sample.py

````python
#!/usr/bin/env python3
"""Render the measured sample table.

The picture is original (no stock photo). Four corners and the ball centers
are written next to it so Shot Line can calibrate the image exactly.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "sample"

WIDTH_IN = 50.0
LENGTH_IN = 100.0
BALL_R = 1.125

# Image is portrait, like a phone held at the foot of the table.
IMAGE_W = 1080
IMAGE_H = 1440

# Near-left, near-right, far-right, far-left, in pixels (x right, y down).
CORNERS = np.array(
    [
        [78, 1310],
        [1002, 1336],
        [848, 268],
        [236, 246],
    ],
    dtype=float,
)

CUE = (37.0, 24.0)
OBJECT = (26.0, 66.0)
EXTRAS = [
    {"at": (11.0, 42.0), "color": (36, 92, 196), "name": "blue"},
    {"at": (44.0, 80.0), "color": (158, 36, 44), "name": "maroon"},
    {"at": (16.0, 92.0), "color": (214, 104, 32), "name": "orange"},
    {"at": (42.0, 48.0), "color": (22, 20, 24), "name": "eight", "eight": True},
]


def homography(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    rows = []
    for (x, y), (X, Y) in zip(src, dst):
        rows.append([x, y, 1, 0, 0, 0, -X * x, -X * y, -X])
        rows.append([0, 0, 0, x, y, 1, -Y * x, -Y * y, -Y])
    _, _, vt = np.linalg.svd(np.asarray(rows, dtype=float))
    h = vt[-1].reshape(3, 3)
    return h / h[2, 2]


def apply(h: np.ndarray, x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    tx = h[0, 0] * x + h[0, 1] * y + h[0, 2]
    ty = h[1, 0] * x + h[1, 1] * y + h[1, 2]
    tw = h[2, 0] * x + h[2, 1] * y + h[2, 2]
    return tx / tw, ty / tw


def main() -> None:
    table = np.array(
        [[0, 0], [WIDTH_IN, 0], [WIDTH_IN, LENGTH_IN], [0, LENGTH_IN]],
        dtype=float,
    )
    to_image = homography(table, CORNERS)
    to_table = np.linalg.inv(to_image)

    ys, xs = np.mgrid[0:IMAGE_H, 0:IMAGE_W]
    tx, ty = apply(to_table, xs.astype(float), ys.astype(float))

    margin = 6.4
    in_frame = (
        (tx >= -margin)
        & (tx <= WIDTH_IN + margin)
        & (ty >= -margin)
        & (ty <= LENGTH_IN + margin)
    )
    felt = (tx >= 0) & (tx <= WIDTH_IN) & (ty >= 0) & (ty <= LENGTH_IN)

    holes = np.zeros((IMAGE_H, IMAGE_W), dtype=bool)
    hole_specs = [
        (-1.15, -1.15, 3.35),
        (WIDTH_IN + 1.15, -1.15, 3.35),
        (WIDTH_IN + 1.15, LENGTH_IN + 1.15, 3.35),
        (-1.15, LENGTH_IN + 1.15, 3.35),
        (-1.7, LENGTH_IN / 2, 2.85),
        (WIDTH_IN + 1.7, LENGTH_IN / 2, 2.85),
    ]
    for cx, cy, radius in hole_specs:
        holes |= (tx - cx) ** 2 + (ty - cy) ** 2 < radius**2

    wood = in_frame & ~felt & ~holes
    rng = np.random.default_rng(11)

    cloth_small = rng.random((IMAGE_H // 5, IMAGE_W // 5))
    cloth = (
        np.asarray(
            Image.fromarray((cloth_small * 255).astype(np.uint8)).resize(
                (IMAGE_W, IMAGE_H), Image.Resampling.BILINEAR
            ),
            dtype=float,
        )
        / 255.0
    )
    grain_small = rng.random((IMAGE_H // 2, max(8, IMAGE_W // 18)))
    grain = (
        np.asarray(
            Image.fromarray((grain_small * 255).astype(np.uint8)).resize(
                (IMAGE_W, IMAGE_H), Image.Resampling.BILINEAR
            ),
            dtype=float,
        )
        / 255.0
    )

    light = np.exp(-((tx - 27) ** 2) / (2 * 24**2) - ((ty - 52) ** 2) / (2 * 38**2))
    edge = np.minimum(np.minimum(tx, WIDTH_IN - tx), np.minimum(ty, LENGTH_IN - ty))
    edge_shade = np.clip(edge / 9.0, 0, 1)

    img = np.zeros((IMAGE_H, IMAGE_W, 3), dtype=float)
    # Dim room around the table: a warm floor falling off toward the phone.
    floor_y = ys / IMAGE_H
    img[:] = (18 + 16 * (1 - floor_y))[..., None] * np.array([1.15, 0.92, 0.72])
    floor_noise = rng.normal(0, 3.5, (IMAGE_H, IMAGE_W, 1))
    img += floor_noise

    wood_col = np.array([112, 68, 36], dtype=float) * (0.62 + 0.55 * grain)[..., None]
    wood_col *= 0.55 + 0.6 * np.clip(light, 0, 1)[..., None]
    img[wood] = wood_col[wood]

    felt_col = np.array([20, 122, 84], dtype=float)
    felt_rgb = felt_col * (0.38 + 0.78 * np.clip(light, 0, 1))[..., None]
    felt_rgb *= (0.9 + 0.18 * cloth)[..., None]
    felt_rgb *= (0.58 + 0.42 * edge_shade)[..., None]
    nose = felt & (edge < 0.62)
    felt_rgb[nose] = felt_rgb[nose] * 0.62 + np.array([196, 168, 96]) * 0.38
    img[felt] = felt_rgb[felt]

    # Rail diamonds, on the long rails, in the wood.
    for mark_y in (25.0, 50.0, 75.0):
        for mark_x in (-2.55, WIDTH_IN + 2.55):
            diamond = (np.abs(tx - mark_x) / 0.95 + np.abs(ty - mark_y) / 0.55) < 1
            img[diamond & wood] = np.array([232, 214, 180])

    # Foot spot.
    spot = (tx - WIDTH_IN / 2) ** 2 + (ty - LENGTH_IN * 0.25) ** 2 < 0.22**2
    img[spot & felt] = np.array([236, 228, 206])

    def paint_ball(cx: float, cy: float, color: tuple[int, int, int], eight: bool = False) -> None:
        dx = tx - cx
        dy = ty - cy
        r = np.sqrt(dx * dx + dy * dy)
        coverage = np.clip((BALL_R - r) / 0.07, 0, 1)
        if not np.any(coverage > 0):
            return
        shadow = np.clip((BALL_R * 1.15 - np.sqrt((tx - cx - 0.28) ** 2 + (ty - cy - 0.42) ** 2)) / 0.35, 0, 1)
        shadow *= (r > BALL_R).astype(float)
        img[:] = img * (1 - 0.42 * shadow)[..., None]

        rr = np.clip(r / BALL_R, 0, 1)
        nz = np.sqrt(np.clip(1 - rr * rr, 0, 1))
        nx = np.divide(dx, BALL_R, out=np.zeros_like(dx), where=r > 1e-6)
        ny = np.divide(dy, BALL_R, out=np.zeros_like(dy), where=r > 1e-6)
        lam = np.clip(nx * -0.28 + ny * -0.52 + nz * 0.8, 0, 1)
        shaded = np.array(color, dtype=float) * (0.18 + 1.05 * lam)[..., None]
        spec = np.clip(lam - 0.72, 0, 1) ** 2
        shaded = np.clip(shaded + (235 * spec)[..., None], 0, 255)
        rim = (r > BALL_R * 0.9) & (coverage > 0)
        shaded[rim] *= 0.62
        cov = coverage[..., None]
        img[:] = img * (1 - cov) + shaded * cov

        if eight:
            # White circle and a dark "8", in table space so perspective holds.
            disc = (dx / (BALL_R * 0.42)) ** 2 + (dy / (BALL_R * 0.42)) ** 2 <= 1
            img[disc] = img[disc] * 0.15 + np.array([244, 242, 236]) * 0.85

    paint_ball(*CUE, (244, 238, 220))
    paint_ball(*OBJECT, (236, 188, 46))
    for extra in EXTRAS:
        paint_ball(*extra["at"], extra["color"], extra.get("eight", False))

    # Sink the pockets after the cloth, with a soft leather rim.
    img[holes] = (6, 7, 8)
    rim = np.zeros_like(holes)
    for cx, cy, radius in hole_specs:
        rim |= ((tx - cx) ** 2 + (ty - cy) ** 2 < (radius + 0.55) ** 2) & ~holes
    img[rim & in_frame] = img[rim & in_frame] * 0.35 + np.array([24, 18, 14]) * 0.65

    yy = (ys - IMAGE_H * 0.42) / IMAGE_H
    xx = (xs - IMAGE_W * 0.5) / IMAGE_W
    vignette = np.clip(1.05 - (xx**2 * 1.15 + yy**2 * 0.85), 0.42, 1)
    img *= vignette[..., None]
    img += rng.normal(0, 1.8, img.shape)
    img = np.clip(img, 0, 255).astype(np.uint8)

    OUT.mkdir(parents=True, exist_ok=True)
    image = Image.fromarray(img, mode="RGB")

    # Draw the 8 in image space, on the projected white circle.
    eight_at = apply(to_image, np.array(EXTRAS[3]["at"][0]), np.array(EXTRAS[3]["at"][1]))
    draw = ImageDraw.Draw(image)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)
    except OSError:
        font = ImageFont.load_default()
    ex, ey = float(np.asarray(eight_at[0]).reshape(-1)[0]), float(np.asarray(eight_at[1]).reshape(-1)[0])
    draw.text((ex, ey), "8", fill=(28, 26, 30), font=font, anchor="mm")

    jpg_path = OUT / "table.jpg"
    image.save(jpg_path, format="JPEG", quality=86, optimize=True)

    payload = {
        "image": "table.jpg",
        "width": IMAGE_W,
        "height": IMAGE_H,
        "tableSize": "9",
        "filming": "end",
        "pocketFit": "standard",
        "corners": CORNERS.round(2).tolist(),
        "cue": list(CUE),
        "object": list(OBJECT),
        "extras": [list(extra["at"]) for extra in EXTRAS],
        "note": "Original rendered table. Corners are the playing-surface pockets, in tap order.",
    }
    (OUT / "table.json").write_text(json.dumps(payload, indent=2) + "\n")
    print(f"wrote {jpg_path} ({jpg_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
````

### shotline/scripts/shoot.mjs

````js
import { mkdir, copyFile } from "node:fs/promises";
import puppeteer from "puppeteer-core";

const base = process.env.SHOT_URL ?? "http://127.0.0.1:8734";
const out = "docs/screenshots";
await mkdir(out, { recursive: true });
await copyFile("public/sample/table.jpg", `${out}/before.jpg`);

const browser = await puppeteer.launch({
  executablePath: "/usr/local/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars"],
});

const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on("pageerror", (err) => console.log("PAGEERROR", err.message));

await page.goto(base, { waitUntil: "networkidle0" });
await page.screenshot({ path: `${out}/home.png` });

await page.goto(`${base}/?demo=1`, { waitUntil: "networkidle0" });
await page.waitForSelector('[data-ready="yes"]', { timeout: 15000 });
const read = await page.$eval('[data-testid="shot-read"]', (el) => el.innerText);
const legend = await page.$eval(".legend", (el) => el.innerText);
if (!/FAR-LEFT CORNER/.test(read) || !/23°/.test(read) || !/cut to the left/.test(read) || !/½ ball/.test(read)) {
  throw new Error(`Unexpected shot read:\n${read}`);
}
if (!/Ball goes in/.test(legend) || !/47 cm/.test(legend)) {
  throw new Error(`Unexpected outcome:\n${legend}`);
}
await page.screenshot({ path: `${out}/after.png` });

await page.click('[data-testid="speed-hard"]');
await page.waitForFunction(() => !document.querySelector(".legend")?.innerText.includes("47 cm"));
const hardLegend = await page.$eval(".legend", (el) => el.innerText);
await page.screenshot({ path: `${out}/hard.png` });

const pad = await page.$("[data-testid=spin-pad]");
const box = await pad.boundingBox();
if (!box) throw new Error("spin pad missing");
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + box.width / 2, box.y + box.height - 14, { steps: 10 });
await page.mouse.up();
await page.waitForFunction(() => document.body.innerText.toLowerCase().includes("draw"));
const drawLegend = await page.$eval(".legend", (el) => el.innerText);
await page.screenshot({ path: `${out}/draw.png` });

// Re-calibrate the same photo by tapping the known corner pixels.
await page.click('[aria-label="Table setup"]');
await page.waitForSelector(".sheet-card");
await page.evaluate(() => {
  const button = [...document.querySelectorAll(".sheet-card button")].find((el) => el.textContent?.includes("Redo"));
  button?.click();
});
await page.click(".sheet-card .text-btn");
await page.waitForFunction(() => document.body.innerText.includes("Near-left pocket"));
await new Promise((resolve) => setTimeout(resolve, 400));
const corners = [
  [78, 1310],
  [1002, 1336],
  [848, 268],
  [236, 246],
];
for (const [ix, iy] of corners) {
  const point = await page.evaluate((imageX, imageY) => {
    const canvas = document.querySelector("canvas").getBoundingClientRect();
    const scale = Math.min(canvas.width / 1080, canvas.height / 1440);
    const w = 1080 * scale;
    const h = 1440 * scale;
    const x = canvas.left + (canvas.width - w) / 2 + (imageX / 1080) * w;
    const y = canvas.top + (canvas.height - h) / 2 + (imageY / 1440) * h;
    return { x, y };
  }, ix, iy);
  await page.mouse.click(point.x, point.y);
  await new Promise((resolve) => setTimeout(resolve, 80));
}
await page.waitForSelector('[data-ready="yes"]', { timeout: 8000 });
const recalibrated = await page.$eval('[data-testid="shot-read"]', (el) => el.innerText);
if (!/FAR-LEFT CORNER/.test(recalibrated)) {
  throw new Error(`Recalibration lost the shot:\n${recalibrated}`);
}
await page.screenshot({ path: `${out}/recalibrated.png` });

await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await page.screenshot({ path: `${out}/desktop.png` });

console.log(JSON.stringify({ read, legend, hardLegend, drawLegend, recalibrated }, null, 2));
await browser.close();
````

### shotline/tsconfig.app.json

````json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.app.tsbuildinfo",
    "target": "es2023",
    "lib": ["ES2023", "DOM"],
    "module": "esnext",
    "types": ["vite/client"],
    "allowArbitraryExtensions": true,
    "skipLibCheck": true,

    /* Bundler mode */
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",

    /* Linting */
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src"],
  "exclude": ["src/**/*.test.ts"]
}
````

### shotline/tsconfig.json

````json
{
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
````

### shotline/tsconfig.node.json

````json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.node.tsbuildinfo",
    "target": "es2023",
    "lib": ["ES2023"],
    "types": ["node"],
    "skipLibCheck": true,

    /* Bundler mode */
    "module": "nodenext",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,

    /* Linting */
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["vite.config.ts"]
}
````

### shotline/vite.config.ts

````ts
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// Served by the site at /admin/shotline/ (see src/shotline.js). Rebuild dist/ after changing this app.
export default defineConfig({
  base: "/admin/shotline/",
  plugins: [react()],
  server: { host: "0.0.0.0", port: 8734, strictPort: true },
  preview: { host: "0.0.0.0", port: 8734, strictPort: true },
})
````

### shotline/vitest.config.ts

````ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
````

### shotline/src/App.tsx

````tsx
import { useMemo, useState } from "react";
import { openRearCamera } from "./camera.ts";
import { Home } from "./Home.tsx";
import { Session, type Source } from "./Session.tsx";
import type { TableSizeId } from "./engine/table.ts";

type Screen =
  | { name: "home" }
  | { name: "session"; source: Source };

export default function App() {
  const demo = useMemo(() => new URLSearchParams(window.location.search).has("demo"), []);
  const [tableSize, setTableSize] = useState<TableSizeId>("9");
  const [screen, setScreen] = useState<Screen>(demo ? { name: "session", source: { kind: "sample" } } : { name: "home" });
  const [cameraError, setCameraError] = useState("");
  const [busy, setBusy] = useState(false);

  async function openCamera() {
    setCameraError("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("This browser only opens the camera on HTTPS, or on localhost. A photo still works.");
      return;
    }
    setBusy(true);
    try {
      const stream = await openRearCamera("environment");
      setScreen({ name: "session", source: { kind: "camera", stream } });
    } catch (error) {
      setCameraError(cameraMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function openPhoto(file: File) {
    if (!file.type.startsWith("image/")) {
      setCameraError("That file isn't a picture.");
      return;
    }
    const url = URL.createObjectURL(file);
    setScreen({ name: "session", source: { kind: "image", url } });
  }

  function back() {
    setScreen((current) => {
      if (current.name === "session" && current.source.kind === "image") URL.revokeObjectURL(current.source.url);
      return { name: "home" };
    });
  }

  if (screen.name === "session") {
    return <Session source={screen.source} initialSize={tableSize} onBack={back} />;
  }

  return (
    <Home
      tableSize={tableSize}
      onTableSize={setTableSize}
      onCamera={openCamera}
      onPhoto={openPhoto}
      onSample={() => setScreen({ name: "session", source: { kind: "sample" } })}
      cameraError={cameraError}
      busy={busy}
    />
  );
}

function cameraMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera permission is blocked. Allow it for this site in the browser settings, or use a photo.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "No usable camera was found. You can still open a photo.";
  }
  if (name === "NotReadableError") {
    return "The camera is busy in another app.";
  }
  return "The camera didn't open. You can still use a photo.";
}
````

### shotline/src/Home.tsx

````tsx
import type { TableSizeId } from "./engine/table.ts";
import { TABLE_SPECS } from "./engine/table.ts";

const SIZES: TableSizeId[] = ["7", "8", "9"];

export function Home({
  tableSize,
  onTableSize,
  onCamera,
  onPhoto,
  onSample,
  cameraError,
  busy,
}: {
  tableSize: TableSizeId;
  onTableSize: (size: TableSizeId) => void;
  onCamera: () => void;
  onPhoto: (file: File) => void;
  onSample: () => void;
  cameraError: string;
  busy: boolean;
}) {
  return (
    <main className="home">
      <div className="home-inner">
        <p className="brand">Billiard Action Time</p>
        <h1 className="wordmark">Shot Line</h1>
        <p className="lede">
          Point the phone at the table. Mark the pockets and the balls, and the line shows the cut,
          the ghost ball, and where the cue ball runs.
        </p>
        <ShotDiagram />
        <div className="actions">
          <button className="btn primary" type="button" onClick={onCamera} disabled={busy}>
            <strong>Open the camera</strong>
            <span>Rear camera, live. The picture stays on this phone.</span>
          </button>
          <label className="btn">
            <strong>Use a photo</strong>
            <span>A still from the camera roll works the same way.</span>
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) onPhoto(file);
              }}
            />
          </label>
          <button className="btn" type="button" data-testid="load-sample" onClick={onSample}>
            <strong>Load the sample table</strong>
            <span>A measured 9 ft table, so you can read a shot immediately.</span>
          </button>
        </div>
        {cameraError ? <p className="callout">{cameraError}</p> : null}
        <p className="section-label">Playing surface</p>
        <div className="seg" role="radiogroup" aria-label="Table size">
          {SIZES.map((size) => {
            const spec = TABLE_SPECS[size];
            return (
              <button
                key={size}
                type="button"
                role="radio"
                aria-checked={tableSize === size}
                aria-pressed={tableSize === size}
                onClick={() => onTableSize(size)}
              >
                {spec.label}
                <small>
                  {spec.widthIn}×{spec.lengthIn}
                </small>
              </button>
            );
          })}
        </div>
        <p className="fine">
          Balls are 2¼ inches. Nothing is uploaded. Add Shot Line to your home screen and it opens
          full screen, like an app.{" "}
          <a href="https://billiardactiontime.com">billiardactiontime.com</a>
        </p>
      </div>
    </main>
  );
}

function ShotDiagram() {
  return (
    <svg className="diagram" viewBox="0 0 360 168" role="img" aria-label="A cue ball, a ghost ball, and a pocket line">
      <rect x="28" y="18" width="304" height="132" rx="18" fill="#0e6a4c" />
      <rect x="28" y="18" width="304" height="132" rx="18" fill="none" stroke="#8a5a32" strokeWidth="10" />
      <circle cx="46" cy="36" r="9" fill="#070809" />
      <circle cx="314" cy="36" r="9" fill="#070809" />
      <circle cx="46" cy="132" r="9" fill="#070809" />
      <circle cx="314" cy="132" r="9" fill="#070809" />
      <circle cx="180" cy="36" r="8" fill="#070809" />
      <circle cx="180" cy="132" r="8" fill="#070809" />
      <circle cx="58" cy="36" r="6" fill="none" stroke="#5dffe0" strokeWidth="2" />
      <line x1="250" y1="112" x2="168" y2="78" stroke="#f4efe4" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="168" cy="78" r="11" fill="none" stroke="#f4efe4" strokeWidth="2" />
      <circle cx="156" cy="64" r="11" fill="#f0c14d" />
      <line x1="156" y1="64" x2="62" y2="40" stroke="#f0c14d" strokeWidth="2.6" strokeLinecap="round" />
      <line x1="168" y1="78" x2="214" y2="118" stroke="#8fd0ff" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="1.5 6" />
      <circle cx="250" cy="112" r="11" fill="#f6f1e6" />
      <text x="232" y="148" fill="#f4efe4" fontSize="11" fontFamily="Outfit, sans-serif">
        CUE
      </text>
    </svg>
  );
}
````

### shotline/src/Panel.tsx

````tsx
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { bankLabels, type BankPath } from "./engine/bank.ts";
import { cutHeadline, difficultyLine, objectLegend, outcomeCopy } from "./engine/format.ts";
import type { KickPath, KickRails } from "./engine/kick.ts";
import type { MapDot } from "./engine/map.ts";
import { SPEEDS, type ShotRead, type Speed, type Spin } from "./engine/shot.ts";
import type { Filming, Pocket, TableSizeId } from "./engine/table.ts";
import { TABLE_SPECS } from "./engine/table.ts";
import type { Vec2 } from "./engine/vec.ts";

export type ShotMode = "straight" | "bank" | "kick";
export type KickStep = "start" | "rail" | "end";

export type Tool = "cue" | "object" | "extra" | "pocket";

const STEPS = [
  { title: "Near-left pocket", body: "Tap the corner closest to you, on your left." },
  { title: "Near-right pocket", body: "Now the other near corner, on your right." },
  { title: "Far-right pocket", body: "The far corner on your right." },
  { title: "Far-left pocket", body: "The last corner. Far, and on your left." },
];

export function Panel({
  calibrated,
  corners,
  calError,
  onUndo,
  onResetCorners,
  filming,
  onFilming,
  tableSize,
  onTableSize,
  shot,
  hasCue,
  hasObject,
  mode,
  onMode,
  bank,
  bankIndex,
  bankCount,
  onNextRail,
  bankEmpty,
  showAllRails,
  onToggleAll,
  diagram,
  kick,
  kickRails,
  onKickRails,
  kickIndex,
  kickCount,
  onNextKick,
  onSolveKick,
  kickManual,
  ignoreBalls,
  onIgnoreBalls,
  kickStep,
  onKickStep,
  pockets,
  activePocketId,
  onPocket,
  correction,
  onCorrection,
  autoPocket,
  onAuto,
  tool,
  onTool,
  onUndoBalls,
  onResetBalls,
  speed,
  onSpeed,
  spin,
  onSpin,
  frozen,
  onFreeze,
  onDetect,
  detecting,
  detectNote,
  recording,
  recordSeconds,
  onRecord,
  canRecord,
  editingCorners,
  onEditCorners,
}: {
  calibrated: boolean;
  corners: number;
  calError: string;
  onUndo: () => void;
  onResetCorners: () => void;
  filming: Filming | "auto";
  onFilming: (filming: Filming | "auto") => void;
  tableSize: TableSizeId;
  onTableSize: (size: TableSizeId) => void;
  shot: ShotRead | null;
  hasCue: boolean;
  hasObject: boolean;
  mode: ShotMode;
  onMode: (mode: ShotMode) => void;
  bank: BankPath | null;
  bankIndex: number;
  bankCount: number;
  onNextRail: () => void;
  bankEmpty: string;
  showAllRails: boolean;
  onToggleAll: () => void;
  diagram: { quad: Vec2[]; dots: MapDot[]; aspect: number } | null;
  kick: KickPath | null;
  kickRails: KickRails;
  onKickRails: (rails: KickRails) => void;
  kickIndex: number;
  kickCount: number;
  onNextKick: () => void;
  onSolveKick: () => void;
  kickManual: boolean;
  ignoreBalls: boolean;
  onIgnoreBalls: () => void;
  kickStep: KickStep;
  onKickStep: (step: KickStep) => void;
  pockets: Pocket[];
  activePocketId: string | null;
  onPocket: (id: string) => void;
  correction: number;
  onCorrection: (degrees: number) => void;
  autoPocket: boolean;
  onAuto: () => void;
  tool: Tool;
  onTool: (tool: Tool) => void;
  onUndoBalls: () => void;
  onResetBalls: () => void;
  speed: Speed;
  onSpeed: (speed: Speed) => void;
  spin: Spin;
  onSpin: (spin: Spin) => void;
  frozen: boolean;
  onFreeze: () => void;
  onDetect: () => void;
  detecting: boolean;
  detectNote: string;
  recording: boolean;
  recordSeconds: number;
  onRecord: () => void;
  canRecord: boolean;
  editingCorners: boolean;
  onEditCorners: () => void;
}) {
  const [controlsOpen, setControlsOpen] = useState(false);
  if (!calibrated) {
    const step = STEPS[Math.min(corners, 3)];
    return (
      <section className="panel cal" aria-label="Calibrate the table">
        <p className="step">Corner {Math.min(corners + 1, 4)} of 4</p>
        <h2>{corners >= 4 ? "Check the frame" : step.title}</h2>
        <p>
          {calError ||
            (corners >= 4
              ? "The white frame should sit on the cushions."
              : step.body)}
        </p>
        <p>Go around the cloth in order. Near rail first.</p>
        <div className="dots" aria-hidden="true">
          {STEPS.map((_, index) => (
            <i key={index} className={index < corners ? "on" : ""} />
          ))}
        </div>
        <div className="choice-row" role="radiogroup" aria-label="Where you are standing" style={{ marginTop: 12 }}>
          <button type="button" aria-pressed={filming === "auto"} onClick={() => onFilming("auto")}>
            Auto
          </button>
          <button type="button" aria-pressed={filming === "end"} onClick={() => onFilming("end")}>
            From the end
          </button>
          <button type="button" aria-pressed={filming === "side"} onClick={() => onFilming("side")}>
            From the side
          </button>
          <button type="button" onClick={() => onTableSize(tableSize === "9" ? "8" : tableSize === "8" ? "7" : "9")}>
            {TABLE_SPECS[tableSize].label} table
          </button>
        </div>
        <div className="cal-actions">
          <button className="text-btn" type="button" onClick={onUndo} disabled={corners === 0}>
            Undo
          </button>
          <button className="text-btn" type="button" onClick={onResetCorners} disabled={corners === 0}>
            Start over
          </button>
          <button className="text-btn" type="button" data-testid="adjust-corners" onClick={onEditCorners}>
            Adjust
          </button>
        </div>
      </section>
    );
  }

  const headline = shot ? cutHeadline(shot) : null;
  const outcome = shot ? outcomeCopy(shot) : null;
  const tone = shot ? diffTone(shot) : "bad";
  const spinName = spinNameOf(spin);

  const correctionLabel =
    Math.abs(correction) < 0.2 ? "Even with the mirror" : correction > 0 ? `${trimDeg(correction)}° long` : `${trimDeg(Math.abs(correction))}° short`;

  return (
    <section className={`panel ${controlsOpen ? "open" : "compact"}`} aria-label="Shot">
      <div className="panel-fixed">
      <button
        className="sheet-handle"
        type="button"
        aria-expanded={controlsOpen}
        data-testid="controls-toggle"
        onClick={() => setControlsOpen((open) => !open)}
      >
        {controlsOpen ? "Hide controls" : "Controls"}
      </button>
      <div className="mode" role="radiogroup" aria-label="Straight shot, bank, or kick">
        <button type="button" aria-pressed={mode === "straight"} onClick={() => onMode("straight")}>
          Straight
        </button>
        <button type="button" data-testid="mode-bank" aria-pressed={mode === "bank"} onClick={() => onMode("bank")}>
          Bank
        </button>
        <button type="button" data-testid="mode-kick" aria-pressed={mode === "kick"} onClick={() => onMode("kick")}>
          Kick
        </button>
      </div>
      <div className="steps" role="radiogroup" aria-label="What the next tap sets">
        {mode === "kick"
          ? (["start", "rail", "end"] as const).map((step) => (
              <button
                key={step}
                type="button"
                data-testid={`step-${step}`}
                aria-pressed={kickStep === step}
                onClick={() => onKickStep(step)}
              >
                {step === "start" ? "Start" : step === "rail" ? "Rail" : "End"}
              </button>
            ))
          : (["cue", "object", "pocket"] as const).map((step) => (
              <button
                key={step}
                type="button"
                data-testid={`step-${step}`}
                aria-pressed={tool === step}
                onClick={() => onTool(step)}
              >
                {step === "cue" ? "Cue" : step === "object" ? "Object" : "Pocket"}
              </button>
            ))}
      </div>
      <div className="panel-actions">
        <button className="text-btn" type="button" data-testid="undo-balls" onClick={onUndoBalls}>Undo</button>
        <button className="text-btn" type="button" data-testid="reset-balls" onClick={onResetBalls}>Reset</button>
        <button className="text-btn" type="button" data-testid="find-balls" onClick={onDetect} disabled={detecting}>
          {detecting ? "Looking" : "Find balls"}
        </button>
        <button className="text-btn" type="button" data-testid="add-ball" aria-pressed={tool === "extra"} onClick={() => onTool("extra")}>
          Add ball
        </button>
        <button className="text-btn" type="button" data-testid="edit-corners" aria-pressed={editingCorners} onClick={onEditCorners}>
          {editingCorners ? "Done" : "Edit corners"}
        </button>
      </div>
      <PocketPicker
        pockets={pockets}
        activeId={activePocketId}
        diagram={diagram}
        onPick={onPocket}
        onAuto={onAuto}
        auto={autoPocket}
        autoLabel={mode === "kick" ? (kick && Number.isFinite(kick.missIn) ? "Clear end" : "End spot") : autoPocket ? "Auto pocket" : "Use auto"}
      />
      <AnglePin mode={mode} shot={shot} bank={bank} kick={kick} hasCue={hasCue} hasObject={hasObject} />
      {mode === "kick" ? (
        <KickPicker
          kickRails={kickRails}
          onKickRails={onKickRails}
          onSolve={onSolveKick}
          kickIndex={kickIndex}
          kickCount={kickCount}
          onNextKick={onNextKick}
          manual={kickManual}
          ignoreBalls={ignoreBalls}
          onIgnoreBalls={onIgnoreBalls}
        />
      ) : null}
      </div>
      <div className="panel-notes">
      <div className="readout" data-testid="shot-read">
        <div className="aim-wrap">
          {shot && (mode !== "bank" || bank?.cutDeg != null) ? <AimRing shot={shot} /> : <EmptyRing />}
          <p className="aim-caption">{mode === "bank" ? "Cue aim · at the ghost" : "Your view · aim at the ring"}</p>
        </div>
        <div>
          {mode === "kick" ? (
            <KickReadout kick={kick} kickIndex={kickIndex} kickCount={kickCount} manual={kickManual} />
          ) : mode === "bank" ? (
            <BankReadout
              bank={bank}
              hasObject={hasObject}
              hasCue={hasCue}
              shot={shot}
              autoPocket={autoPocket}
              onAuto={onAuto}
              bankIndex={bankIndex}
              bankCount={bankCount}
              onNextRail={onNextRail}
              empty={bankEmpty}
              showAllRails={showAllRails}
              onToggleAll={onToggleAll}
            />
          ) : shot && headline ? (
            <>
              <p className="pocket-name">
                {shot.pocket.name}
                {autoPocket ? (
                  <span className="auto-chip">Auto</span>
                ) : (
                  <button className="text-btn" type="button" onClick={onAuto}>
                    Auto
                  </button>
                )}
              </p>
              <p className="frac">{shot.wrongSide || shot.cutDeg > 80 ? "Move the cue ball behind the object ball." : headline.frac}</p>
              <p className="diff" data-tone={tone}>
                {difficultyLine(shot)}
              </p>
            </>
          ) : (
            <>
              <p className="pocket-name">No shot yet</p>
              <p className="frac">{!hasCue ? "Tap the cue ball." : "Tap the object ball."}</p>
            </>
          )}
        </div>
      </div>
      {mode === "bank" && bank ? (
        <div className="legend">
          <span>
            <i className="swatch bank" />
            Object ball to the rail, then the pocket
          </span>
          {shot && outcome ? (
            <span className={outcome.tone === "ok" ? "" : outcome.tone === "warn" ? "warn" : "bad"}>
              <i className={outcome.tone === "bad" ? "swatch red" : "swatch dot"} />
              {outcome.text}
            </span>
          ) : null}
        </div>
      ) : shot && outcome ? (
        <div className="legend">
          <span>
            <i className={shot.enters && !shot.blocked ? "swatch gold" : "swatch red"} />
            {objectLegend(shot)}
          </span>
          <span className={outcome.tone === "ok" ? "" : outcome.tone === "warn" ? "warn" : "bad"}>
            <i className={outcome.tone === "bad" ? "swatch red" : "swatch dot"} />
            {outcome.text}
          </span>
        </div>
      ) : null}
      {(mode === "bank" && bank) || mode === "kick" ? (
        <>
          <label className="bank-slider">
            <span>Short</span>
            <input
              type="range"
              min={-6}
              max={6}
              step={0.5}
              value={correction}
              data-testid="bank-correction"
              aria-label="How much shorter or longer the bank comes off the rail, in degrees"
              aria-valuetext={correctionLabel}
              onChange={(event) => onCorrection(Number(event.target.value))}
            />
            <span>Long</span>
          </label>
          <p className="note" data-testid="bank-note">
            {correctionLabel}. Mirror line. Real distance and where it stops depend on speed, spin, and cloth.
          </p>
        </>
      ) : null}

      {controlsOpen ? <>
      <p className="speed-label">Speed</p>
      <div className="speed" role="radiogroup" aria-label="Speed">
        {SPEEDS.map((option) => (
          <button
            key={option}
            type="button"
            data-testid={`speed-${option}`}
            aria-pressed={speed === option}
            onClick={() => onSpeed(option)}
          >
            {option[0].toUpperCase() + option.slice(1)}
          </button>
        ))}
      </div>

      <p className="spin-label">Tip</p>
      <div className="spin-row">
        <SpinPad spin={spin} onChange={onSpin} />
        <div className="spin-meta">
          <strong>{spinName.title}</strong>
          <p>{spinName.detail}</p>
          <button className="text-btn" type="button" onClick={() => onSpin({ x: 0, y: 0 })}>
            Center · stun
          </button>
        </div>
      </div>

      <div className="tools" role="toolbar" aria-label="Place balls">
        <ToolButton tool="cue" current={tool} onTool={onTool} label="Cue" />
        <ToolButton tool="object" current={tool} onTool={onTool} label="Object" />
        <ToolButton tool="extra" current={tool} onTool={onTool} label="Ball" />
        <ToolButton tool="pocket" current={tool} onTool={onTool} label="Pocket" />
        <button type="button" onClick={onDetect} disabled={detecting}>
          {detecting ? "Looking" : "Find"}
        </button>
        <button type="button" onClick={onFreeze} aria-pressed={frozen}>
          {frozen ? "Live" : "Hold"}
        </button>
        {canRecord ? (
          <button type="button" onClick={onRecord} aria-pressed={recording}>
            {recording ? `${recordSeconds}s` : "Rec"}
          </button>
        ) : null}
      </div>
      <p className="note">{detectNote}</p>
      </> : null}
      </div>
    </section>
  );
}

function AnglePin({
  mode,
  shot,
  bank,
  kick,
  hasCue,
  hasObject,
}: {
  mode: ShotMode;
  shot: ShotRead | null;
  bank: BankPath | null;
  kick: KickPath | null;
  hasCue: boolean;
  hasObject: boolean;
}) {
  if (mode === "kick") {
    const n = kick?.rails;
    return (
      <p className="cut angle-pin">
        <span className="cut-num" data-testid="kick-rails-count">{n ?? "—"}</span>
        <span className="cut-rest">{n === 1 ? "rail" : "rails"}</span>
      </p>
    );
  }
  if (mode === "bank") {
    return (
      <p className="cut angle-pin">
        <span className="cut-num" data-testid="into-rail">{bank ? `${Math.round(bank.intoRailDeg)}°` : "—"}</span>
        <span className="cut-rest">into the rail</span>
      </p>
    );
  }
  if (shot) {
    const headline = cutHeadline(shot);
    const hidden = shot.wrongSide || shot.cutDeg > 80;
    return (
      <p className="cut angle-pin">
        <span className="cut-num" data-testid="cut-angle">{hidden ? "—" : headline.deg}</span>
        <span className="cut-rest">{hidden ? "can't reach" : headline.rest}</span>
      </p>
    );
  }
  return (
    <p className="cut angle-pin">
      <span className="cut-num" data-testid="cut-angle">{!hasCue ? "Cue" : !hasObject ? "Ball" : "—"}</span>
      <span className="cut-rest">{!hasCue ? "tap the cue" : "tap the object"}</span>
    </p>
  );
}

function BankReadout({
  bank,
  hasObject,
  hasCue,
  shot,
  autoPocket,
  onAuto,
  bankIndex,
  bankCount,
  onNextRail,
  empty,
  showAllRails,
  onToggleAll,
}: {
  bank: BankPath | null;
  hasObject: boolean;
  hasCue: boolean;
  shot: ShotRead | null;
  autoPocket: boolean;
  onAuto: () => void;
  bankIndex: number;
  bankCount: number;
  onNextRail: () => void;
  empty: string;
  showAllRails: boolean;
  onToggleAll: () => void;
}) {
  if (!bank) {
    return (
      <>
        <p className="pocket-name">Bank</p>
        <p className="frac bank-status" data-testid="bank-empty">
          {!hasObject ? "Tap the object ball, then a pocket." : empty}
        </p>
      </>
    );
  }
  const labels = bankLabels(bank);
  const cue =
    bank.cutDeg == null || !shot
      ? hasCue
        ? "Cue ball can't aim this bank."
        : "Tap the cue ball for the ghost."
      : bank.wrongSide || bank.cutDeg > 85
        ? "Cue ball is on the wrong side for this rail."
        : `Cue ${cutHeadline(shot).deg} ${cutHeadline(shot).rest}, ${cutHeadline(shot).frac}.`;
  return (
    <>
      <p className="pocket-name">
        {bank.pocket.name}
        {autoPocket ? (
          <span className="auto-chip">Auto</span>
        ) : (
          <button className="text-btn" type="button" onClick={onAuto}>
            Auto
          </button>
        )}
        {bankCount > 1 ? (
          <button className="text-btn" type="button" data-testid="next-rail" onClick={onNextRail}>
            Rail {bankIndex} of {bankCount}
          </button>
        ) : null}
        <button className="text-btn" type="button" data-testid="show-all-rails" aria-pressed={showAllRails} onClick={onToggleAll}>
          {showAllRails ? "Best rail" : "Show all rails"}
        </button>
      </p>
      <p className="bank-angles" data-testid="off-rail">
        {labels.off}. Measured from the cushion. 90° is straight into the rail.
      </p>
      <p className="bank-status" data-testid="bank-status">
        {bank.railName}. {bank.warning ? `${bank.warning}.` : "Mirror bank."} {labels.diamonds}.
      </p>
      {bank.shallow ? (
        <p className="bank-status" data-testid="shallow-note">
          Shallow bank: rail contact {bank.diamondsFromPocket.toFixed(1)} diamonds from the pocket.
        </p>
      ) : null}
      <p className="frac">{cue}</p>
    </>
  );
}

const KICK_CHOICES: { id: KickRails; label: string }[] = [
  { id: "any", label: "Any" },
  { id: 1, label: "1" },
  { id: 2, label: "2" },
  { id: 3, label: "3" },
  { id: 4, label: "4" },
  { id: 5, label: "5" },
  { id: 6, label: "6" },
  { id: "7+", label: "7+" },
];

function KickPicker({
  kickRails,
  onKickRails,
  onSolve,
  kickIndex,
  kickCount,
  onNextKick,
  manual,
  ignoreBalls,
  onIgnoreBalls,
}: {
  kickRails: KickRails;
  onKickRails: (rails: KickRails) => void;
  onSolve: () => void;
  kickIndex: number;
  kickCount: number;
  onNextKick: () => void;
  manual: boolean;
  ignoreBalls: boolean;
  onIgnoreBalls: () => void;
}) {
  return (
    <div className="rail-picker" role="radiogroup" aria-label="How many rails">
      {KICK_CHOICES.map((choice) => (
        <button
          key={String(choice.id)}
          type="button"
          data-testid={`kick-rails-${choice.id}`}
          aria-pressed={kickRails === choice.id}
          onClick={() => onKickRails(choice.id)}
        >
          {choice.label}
        </button>
      ))}
      <button className="text-btn" type="button" data-testid="kick-solve" onClick={onSolve}>
        Solve
      </button>
      {!manual && kickCount > 1 ? (
        <button className="text-btn" type="button" data-testid="kick-next" onClick={onNextKick}>
          {kickIndex}/{kickCount}
        </button>
      ) : null}
      <button className="text-btn" type="button" data-testid="ignore-balls" aria-pressed={ignoreBalls} onClick={onIgnoreBalls}>
        {ignoreBalls ? "Ignoring" : "Balls"}
      </button>
    </div>
  );
}

function KickReadout({
  kick,
  kickIndex,
  kickCount,
  manual,
}: {
  kick: KickPath | null;
  kickIndex: number;
  kickCount: number;
  manual: boolean;
}) {
  const miss = kick && Number.isFinite(kick.missIn) ? kick.missIn : null;
  const close = miss != null && miss < 0.6;
  return (
    <>
      {!kick ? (
        <p className="frac bank-status" data-testid="kick-read">
          Tap a starting ball, a spot on the first rail, and where that ball should end. A pocket on the map sets the end.
        </p>
      ) : (
        <>
          <p className="bank-status" data-testid="kick-read">
            {manual ? "Hand aim. " : `Solution ${kickIndex} of ${Math.max(kickCount, 1)}. `}
            {kick.rails === 0
              ? "The line reaches the end spot before a rail."
              : `${kick.rails} rail${kick.rails === 1 ? "" : "s"}. `}
            {miss == null
              ? "Tap an end spot."
              : close
                ? "The line runs through the end spot."
                : `Passes ${miss.toFixed(1)} in from the end spot.`}
          </p>
          {kick.hits.map((hit) => (
            <p className="kick-line" key={`${hit.index}-${hit.rail}`} data-testid={`kick-hit-${hit.index}`}>
              {hit.index}. {hit.railName}. Into {Math.round(hit.intoDeg)}°, off {Math.round(hit.offDeg)}°. {hit.diamondText}.
            </p>
          ))}
          {kick.marks.map((mark, index) => (
            <p className="kick-line" key={`mark-${index}`}>
              {mark.kind === "pocket" ? `Drops in the ${mark.name}` : "Hits a ball"} before the end spot.
            </p>
          ))}
        </>
      )}
    </>
  );
}

const FALLBACK_DOT: Record<string, { x: number; y: number }> = {
  "near-left": { x: 0.14, y: 0.86 },
  "near-right": { x: 0.86, y: 0.86 },
  "far-left": { x: 0.14, y: 0.14 },
  "far-right": { x: 0.86, y: 0.14 },
  "left-side": { x: 0.14, y: 0.5 },
  "right-side": { x: 0.86, y: 0.5 },
  "near-side": { x: 0.5, y: 0.86 },
  "far-side": { x: 0.5, y: 0.14 },
};

function PocketPicker({
  pockets,
  activeId,
  diagram,
  onPick,
  onAuto,
  auto,
  autoLabel,
}: {
  pockets: Pocket[];
  activeId: string | null;
  diagram: { quad: Vec2[]; dots: MapDot[]; aspect: number } | null;
  onPick: (id: string) => void;
  onAuto: () => void;
  auto: boolean;
  autoLabel: string;
}) {
  const dots: MapDot[] = diagram?.dots.length
    ? diagram.dots
    : pockets.map((pocket) => ({
        id: pocket.id,
        name: pocket.name,
        ...(FALLBACK_DOT[pocket.id] ?? { x: 0.5, y: 0.5 }),
      }));
  const aspect = diagram?.aspect ?? (pockets.some((pocket) => pocket.id === "near-side") ? 1.7 : 0.84);
  const height = 92;
  const width = Math.max(78, Math.min(168, Math.round(height * aspect)));
  return (
    <div className="pocket-picker" data-testid="pocket-picker">
      <div className="mini-table" style={{ width, height }} role="group" aria-label="Pockets">
        {diagram ? (
          <svg className="mini-quad" viewBox="0 0 100 100" aria-hidden="true">
            <polygon
              points={diagram.quad.map((point) => `${point.x * 100},${point.y * 100}`).join(" ")}
              fill="#0e6a4c"
              stroke="rgba(244,239,228,0.75)"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        ) : null}
        {dots.map((dot) => (
          <button
            key={dot.id}
            type="button"
            className="pocket-dot"
            style={{ left: `${dot.x * 100}%`, top: `${dot.y * 100}%` }}
            data-testid={`pocket-${dot.id}`}
            aria-pressed={activeId === dot.id}
            aria-label={dot.name}
            onClick={() => onPick(dot.id)}
          />
        ))}
      </div>
      <button className="text-btn" type="button" aria-pressed={auto} onClick={onAuto}>
        {autoLabel}
      </button>
    </div>
  );
}

function trimDeg(value: number): string {
  const shown = Math.round(value * 2) / 2;
  return Number.isInteger(shown) ? String(shown) : shown.toFixed(1);
}

function ToolButton({
  tool,
  current,
  onTool,
  label,
}: {
  tool: Tool;
  current: Tool;
  onTool: (tool: Tool) => void;
  label: string;
}) {
  return (
    <button type="button" aria-pressed={current === tool} onClick={() => onTool(tool)}>
      {label}
    </button>
  );
}

function AimRing({ shot }: { shot: ShotRead }) {
  const bad = !shot.enters || shot.scratches || Boolean(shot.blocked) || shot.wrongSide;
  const theta = (Math.min(shot.cutDeg, 80) * Math.PI) / 180;
  const offset = Math.sin(theta) * 2;
  const side = shot.direction === "left" ? -1 : shot.direction === "right" ? 1 : 0;
  const radius = 28;
  const cx = 46;
  const cy = 46;
  const mx = cx + side * Math.min(offset, 1.45) * radius;
  const tone = bad ? "#ff5d6c" : "#f0c14d";
  return (
    <svg className="aim-ring" viewBox="0 0 92 92" aria-hidden="true">
      <circle cx={cx} cy={cy} r={radius} fill={bad ? "rgba(255,93,108,0.16)" : "rgba(240,193,77,0.16)"} stroke={tone} strokeWidth="2" />
      <circle cx={mx} cy={cy} r="11" fill="none" stroke={tone} strokeWidth="1.6" strokeDasharray="2 2.5" />
      <path d={`M ${mx - 5} ${cy} H ${mx + 5} M ${mx} ${cy - 5} V ${cy + 5}`} stroke={tone} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function EmptyRing() {
  return (
    <svg className="aim-ring" viewBox="0 0 92 92" aria-hidden="true">
      <circle cx="46" cy="46" r="28" fill="none" stroke="rgba(244,239,228,0.35)" strokeWidth="2" />
    </svg>
  );
}

function SpinPad({ spin, onChange }: { spin: Spin; onChange: (spin: Spin) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  function update(event: ReactPointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const radius = rect.width / 2 - 10;
    let x = (event.clientX - (rect.left + rect.width / 2)) / radius;
    let y = -(event.clientY - (rect.top + rect.height / 2)) / radius;
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    onChange({ x, y });
  }
  return (
    <div
      className="spin-pad"
      ref={ref}
      data-testid="spin-pad"
      role="slider"
      aria-label="Cue tip. Up is follow, down is draw, left and right are english."
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Number(spin.y.toFixed(2))}
      aria-valuetext={spinNameOf(spin).title}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        update(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) update(event);
      }}
    >
      <i className="spin-dot" style={{ left: `${50 + spin.x * 36}%`, top: `${50 - spin.y * 36}%` }} />
    </div>
  );
}

function spinNameOf(spin: Spin): { title: string; detail: string } {
  const follow = spin.y > 0.18 ? "Follow" : spin.y < -0.18 ? "Draw" : "Stun";
  const side = spin.x > 0.18 ? "right english" : spin.x < -0.18 ? "left english" : "no side english";
  const detail =
    follow === "Stun" && side === "no side english"
      ? "Centered tip. The cue ball leaves on the 90° tangent."
      : follow === "Follow"
        ? "Top hits bend the cue ball forward of the tangent."
        : follow === "Draw"
          ? "Low hits bend the cue ball back from the tangent."
          : "Side english changes the rebound off a rail.";
  return { title: side === "no side english" ? follow : `${follow}, ${side}`, detail };
}

function diffTone(shot: ShotRead): "easy" | "medium" | "hard" | "bad" {
  if (!shot.enters || shot.blocked || shot.wrongSide || shot.overlapping) return "bad";
  if (shot.difficulty === "Easy") return "easy";
  if (shot.difficulty === "Medium") return "medium";
  return "hard";
}
````

### shotline/src/Session.tsx

````tsx
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { openRearCamera } from "./camera.ts";
import { drawOverlay } from "./draw.ts";
import { bankShotRead, banksForTarget, describeReject, evaluateRail, RAIL_NAME, type BankPath, type RailId } from "./engine/bank.ts";
import { kickFromContact, nearestRail, pocketEndPoint, solveKick, type KickPath, type KickRails } from "./engine/kick.ts";
import { pocketMap } from "./engine/map.ts";
import { detectBalls, detectColorBalls, type Raster } from "./engine/detect.ts";
import { cutHeadline, outcomeCopy } from "./engine/format.ts";
import { applyH, calibrationHomography, isConvexQuad, type Mat3 } from "./engine/homography.ts";
import { tableInches, tableQuadIssue } from "./engine/orient.ts";
import { choosePocket, solveShot, type ShotRead, type Speed, type Spin } from "./engine/shot.ts";
import {
  BALL_RADIUS_IN,
  buildPockets,
  clampToTable,
  viewSize,
  type Filming,
  type PocketFit,
  type TableSizeId,
} from "./engine/table.ts";
import { stepAfterPlace, tapTarget } from "./selection.ts";
import { dist, type Vec2 } from "./engine/vec.ts";
import { IconBack, IconSave, IconSliders } from "./icons.tsx";
import { Panel, type KickStep, type ShotMode, type Tool } from "./Panel.tsx";

export type Source =
  | { kind: "camera"; stream: MediaStream }
  | { kind: "image"; url: string }
  | { kind: "sample" };

type SampleFile = {
  image: string;
  tableSize: TableSizeId;
  filming: Filming;
  pocketFit: PocketFit;
  corners: [number, number][];
  cue: [number, number];
  object: [number, number];
  extras: [number, number][];
};

type BallDrag = { kind: "cue" } | { kind: "object" } | { kind: "extra"; index: number };
type Drag =
  | BallDrag
  | { kind: "corner"; index: number }
  | { kind: "kick-start"; ball: BallDrag | null }
  | { kind: "kick-end" }
  | { kind: "kick-rail" };
type PointerDrag = { id: number; x: number; y: number; moved: boolean; drag: Drag | null; grab: Drag | null };

const POCKET_FITS: PocketFit[] = ["tight", "standard", "easy"];
const RECORD_TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];

export function Session({
  source,
  initialSize,
  onBack,
}: {
  source: Source;
  initialSize: TableSizeId;
  onBack: () => void;
}) {
  const [tableSize, setTableSize] = useState<TableSizeId>(initialSize);
  const [filming, setFilming] = useState<Filming | "auto">("auto");
  const [pocketFit, setPocketFit] = useState<PocketFit>("standard");
  const [corners, setCorners] = useState<Vec2[]>([]);
  const [cue, setCue] = useState<Vec2 | null>(null);
  const [objectBall, setObjectBall] = useState<Vec2 | null>(null);
  const [extras, setExtras] = useState<Vec2[]>([]);
  const [pocketId, setPocketId] = useState<string | "auto">("auto");
  const [mode, setMode] = useState<ShotMode>("straight");
  const [railId, setRailId] = useState<RailId | "auto">("auto");
  const [showAllRails, setShowAllRails] = useState(false);
  const [kickStart, setKickStart] = useState<Vec2 | null>(null);
  const [kickEnd, setKickEnd] = useState<Vec2 | null>(null);
  const [kickPocketId, setKickPocketId] = useState<string | null>(null);
  const [kickContact, setKickContact] = useState<{ rail: RailId; along: number } | null>(null);
  const [kickManual, setKickManual] = useState(false);
  const [kickRails, setKickRails] = useState<KickRails>("any");
  const [kickIndex, setKickIndex] = useState(0);
  const [ignoreBalls, setIgnoreBalls] = useState(false);
  const [kickStep, setKickStep] = useState<KickStep>("start");
  const [correction, setCorrection] = useState(0);
  const [speed, setSpeed] = useState<Speed>("medium");
  const [spin, setSpin] = useState<Spin>({ x: 0, y: 0 });
  const [throwOn, setThrowOn] = useState(false);
  const [tool, setTool] = useState<Tool>("cue");
  const [stepLocked, setStepLocked] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [detectNote, setDetectNote] = useState("");
  const [detecting, setDetecting] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [stageOnly, setStageOnly] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const canRecord =
    typeof MediaRecorder !== "undefined" &&
    typeof HTMLCanvasElement !== "undefined" &&
    "captureStream" in HTMLCanvasElement.prototype &&
    RECORD_TYPES.some((type) => MediaRecorder.isTypeSupported(type));
  const [editCorners, setEditCorners] = useState(false);
  const [cornerNote, setCornerNote] = useState("");
  const longTimerRef = useRef(0);
  const quadIssue = corners.length === 4 ? tableQuadIssue(corners) : "";
  const calError = cornerNote || quadIssue;

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const snapRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(source.kind === "camera" ? source.stream : null);
  const frozenRef = useRef(false);
  const pointerRef = useRef<PointerDrag | null>(null);
  const recordRef = useRef<{ rec: MediaRecorder; chunks: Blob[]; timer: number } | null>(null);
  const paintRef = useRef<() => void>(() => {});
  const sizeRef = useRef({ cssW: 0, cssH: 0, dpr: 1 });
  const frameRef = useRef({
    rect: { x: 0, y: 0, w: 0, h: 0 },
    srcW: 0,
    srcH: 0,
    toImage: null as Mat3 | null,
    toTable: null as Mat3 | null,
    xIn: 50,
    yIn: 100,
  });
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const pinchRef = useRef<{ pointers: Map<number, Vec2>; dist: number; zoom: number; pan: Vec2; mid: Vec2 } | null>(null);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const lockedRef = useRef(stepLocked);
  lockedRef.current = stepLocked;
  const cueRef = useRef(cue);
  cueRef.current = cue;
  const historyRef = useRef<{
    cue: Vec2 | null;
    object: Vec2 | null;
    extras: Vec2[];
    pocketId: string | "auto";
    tool: Tool;
    locked: boolean;
    kickStart: Vec2 | null;
    kickEnd: Vec2 | null;
    kickContact: { rail: RailId; along: number } | null;
    kickManual: boolean;
    kickPocketId: string | null;
    kickStep: KickStep;
  }[]>([]);
  const cornersRef = useRef(corners);
  cornersRef.current = corners;

  const view = corners.length === 4 && isConvexQuad(corners, 80) && filming === "auto"
    ? tableInches(tableSize, corners)
    : viewSize(tableSize, filming === "auto" ? "end" : filming);
  const pockets = useMemo(
    () => buildPockets(view.xIn, view.yIn, pocketFit),
    [view.xIn, view.yIn, pocketFit],
  );
  const mapping = useMemo(() => {
    if (corners.length !== 4 || !isConvexQuad(corners, 80)) return null;
    try {
      return calibrationHomography(corners, view.xIn, view.yIn);
    } catch {
      return null;
    }
  }, [corners, view.xIn, view.yIn]);
  const calibrated = mapping !== null && quadIssue === "";

  const straightShot = useMemo<ShotRead | null>(() => {
    if (!cue || !objectBall || !calibrated) return null;
    const shared = {
      cue,
      object: objectBall,
      extras,
      xIn: view.xIn,
      yIn: view.yIn,
      pockets,
      speed,
      spin,
      throwOn,
    };
    if (pocketId === "auto") return choosePocket(shared);
    const pocket = pockets.find((item) => item.id === pocketId) ?? pockets[0];
    return solveShot({ ...shared, pocket });
  }, [cue, objectBall, extras, view.xIn, view.yIn, pockets, speed, spin, throwOn, pocketId, calibrated]);

  const bankOptions = useMemo<BankPath[]>(() => {
    if (mode !== "bank" || !objectBall || !calibrated) return [];
    const pocket = pocketId === "auto" ? "auto" : (pockets.find((item) => item.id === pocketId) ?? pockets[0]);
    return banksForTarget({
      object: objectBall,
      cue,
      extras,
      pocket,
      pockets,
      xIn: view.xIn,
      yIn: view.yIn,
      correctionDeg: correction,
      speed,
      spin,
    });
  }, [mode, objectBall, cue, extras, pocketId, pockets, view.xIn, view.yIn, correction, speed, spin, calibrated]);
  const bank = bankOptions.find((path) => path.rail === railId) ?? bankOptions[0] ?? null;
  const shot = mode === "bank" ? (bank ? bankShotRead(bank) : null) : mode === "kick" ? null : straightShot;
  const diagram = useMemo(() => {
    if (!mapping) return null;
    return pocketMap(
      corners,
      pockets.map((pocket) => ({
        id: pocket.id,
        name: pocket.name,
        at: applyH(mapping.toImage, pocket.aim),
      })),
    );
  }, [mapping, corners, pockets]);
  const kickBalls = useMemo(() => {
    const balls = [cue, objectBall, ...extras].filter((ball): ball is Vec2 => ball != null);
    if (!kickStart) return balls;
    return balls.filter((ball) => dist(ball, kickStart) > BALL_RADIUS_IN * 1.6);
  }, [cue, objectBall, extras, kickStart]);
  const kickTable = useMemo(() => {
    if (!kickStart || !calibrated) return null;
    return {
      start: kickStart,
      end: kickEnd,
      xIn: view.xIn,
      yIn: view.yIn,
      pockets,
      balls: kickBalls,
      ignoreBalls,
      correctionDeg: correction,
    };
  }, [kickStart, kickEnd, calibrated, view.xIn, view.yIn, pockets, kickBalls, ignoreBalls, correction]);
  const kickSolutions = useMemo<KickPath[]>(() => {
    if (mode !== "kick" || !kickTable || !kickTable.end || kickManual) return [];
    return solveKick(kickTable, kickRails);
  }, [mode, kickTable, kickManual, kickRails]);
  const kickPath = useMemo<KickPath | null>(() => {
    if (mode !== "kick" || !kickTable) return null;
    if (kickManual && kickContact) return kickFromContact(kickTable, kickContact.rail, kickContact.along);
    if (!kickSolutions.length) return null;
    return kickSolutions[Math.min(kickIndex, kickSolutions.length - 1)] ?? null;
  }, [mode, kickTable, kickManual, kickContact, kickSolutions, kickIndex]);
  const bankEmpty = useMemo(() => {
    if (!objectBall) return "Tap the object ball, then a pocket.";
    const pocket = pocketId === "auto" ? null : pockets.find((item) => item.id === pocketId) ?? null;
    if (!pocket) return "No bank from this ball. Pick a pocket on the map, or move the cue ball behind the object.";
    const reasons = (["near", "right", "far", "left"] as const).map((rail) => {
      const hit = evaluateRail(
        {
          object: objectBall,
          cue,
          extras,
          pocket,
          pockets,
          xIn: view.xIn,
          yIn: view.yIn,
          correctionDeg: correction,
          speed,
          spin,
        },
        rail,
      );
      if (hit.ok) return null;
      return `${RAIL_NAME[rail]}: ${describeReject(hit.reason)}.`;
    });
    return `No bank into the ${pocket.name}. ${reasons.filter(Boolean).join(" ")}`;
  }, [objectBall, pocketId, pockets, cue, extras, view.xIn, view.yIn, correction, speed, spin]);

  frameRef.current.toImage = mapping?.toImage ?? null;
  frameRef.current.toTable = mapping?.toTable ?? null;
  frameRef.current.xIn = view.xIn;
  frameRef.current.yIn = view.yIn;

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const observer = new ResizeObserver(() => {
      const rect = stage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.max(2, Math.round(rect.width * dpr));
      canvas.height = Math.max(2, Math.round(rect.height * dpr));
      sizeRef.current = { cssW: rect.width, cssH: rect.height, dpr };
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (source.kind !== "camera") return;
    const video = document.createElement("video");
    video.playsInline = true;
    video.muted = true;
    video.autoplay = true;
    video.srcObject = streamRef.current;
    videoRef.current = video;
    const ready = () => setMediaReady(true);
    video.addEventListener("loadeddata", ready);
    video.play().catch(() => setLoadError("The camera didn't start. Try a photo instead."));
    return () => {
      video.removeEventListener("loadeddata", ready);
      video.pause();
      video.srcObject = null;
      videoRef.current = null;
    };
  }, [source]);

  useEffect(() => {
    if (source.kind === "camera") return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      imageRef.current = image;
      setMediaReady(true);
    };
    image.onerror = () => setLoadError("That picture couldn't be opened.");
    if (source.kind === "sample") {
      fetch(`${import.meta.env.BASE_URL}sample/table.json`)
        .then((response) => {
          if (!response.ok) throw new Error("missing sample");
          return response.json() as Promise<SampleFile>;
        })
        .then((data) => {
          if (cancelled) return;
          setTableSize(data.tableSize);
          setFilming(data.filming);
          setPocketFit(data.pocketFit);
          setCorners(data.corners.map(([x, y]) => ({ x, y })));
          setCue({ x: data.cue[0], y: data.cue[1] });
          setObjectBall({ x: data.object[0], y: data.object[1] });
          setExtras(data.extras.map(([x, y]) => ({ x, y })));
          setPocketId("auto");
          setRailId("auto");
          setTool("pocket");
          setStepLocked(false);
          const params = new URLSearchParams(window.location.search);
          const layout = params.get("layout");
          const pair = (key: string): Vec2 | null => {
            const raw = params.get(key);
            if (!raw) return null;
            const [x, y] = raw.split(",").map(Number);
            if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
            return { x, y };
          };
          if (layout === "bank-corner") {
            setMode("bank");
            setCue({ x: 25, y: 48 });
            setObjectBall({ x: 10, y: 16 });
            setExtras([]);
            setPocketId("near-left");
            setRailId("auto");
            setTool("object");
            setStepLocked(true);
          } else if (layout === "bank-side") {
            setMode("bank");
            setCue({ x: 24, y: 50 });
            setObjectBall({ x: 32, y: 28 });
            setExtras([]);
            setPocketId("left-side");
            setRailId("near");
            setTool("object");
            setStepLocked(true);
          } else if (layout === "kick") {
            setMode("kick");
            setExtras([]);
            const start = pair("start") ?? { x: 16, y: 22 };
            const end = pair("end") ?? { x: 34, y: 70 };
            setCue(start);
            setObjectBall({ x: 40, y: 40 });
            setKickStart(start);
            setKickEnd(end);
            setKickManual(false);
            setKickStep("end");
            const rails = params.get("rails");
            if (rails === "any" || rails === "7+") setKickRails(rails);
            else if (rails && Number(rails) >= 1 && Number(rails) <= 10) setKickRails(Number(rails) as KickRails);
          }
          image.src = `${import.meta.env.BASE_URL}sample/${data.image}`;
        })
        .catch(() => setLoadError("The sample table didn't load."));
    } else {
      image.src = source.url;
    }
    return () => {
      cancelled = true;
    };
  }, [source]);

  useEffect(() => {
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      paintRef.current();
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      const active = recordRef.current;
      if (active && active.rec.state !== "inactive") active.rec.stop();
      window.clearInterval(active?.timer);
    };
  }, []);

  function paint() {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const stageRect = stage.getBoundingClientRect();
    const cssW = stageRect.width;
    const cssH = stageRect.height;
    if (cssW < 2 || cssH < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const bw = Math.max(2, Math.round(cssW * dpr));
    const bh = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    const scaleX = bw / cssW;
    const scaleY = bh / cssH;
    sizeRef.current = { cssW, cssH, dpr: scaleX };
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = "#050607";
    ctx.fillRect(0, 0, cssW, cssH);

    const laid = layoutFrame();
    if (!laid) return;
    const { rect } = laid;
    const video = videoRef.current;
    const image = imageRef.current;

    if (frozenRef.current && snapRef.current) {
      ctx.drawImage(snapRef.current, rect.x, rect.y, rect.w, rect.h);
    } else if (source.kind === "camera" && video) {
      ctx.drawImage(video, rect.x, rect.y, rect.w, rect.h);
    } else if (image) {
      ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h);
    }

    const project = (point: Vec2) => {
      const matrix = frameRef.current.toImage;
      if (!matrix) return { x: Number.NaN, y: Number.NaN };
      return imageToCss(applyH(matrix, point));
    };
    drawOverlay(ctx, {
      project,
      cornersCss: cornersRef.current.map(imageToCss),
      calibrating: !calibrated,
      xIn: frameRef.current.xIn,
      yIn: frameRef.current.yIn,
      pockets,
      selectedId: mode === "kick" ? kickPocketId : (shot?.pocket.id ?? bank?.pocket.id ?? (pocketId === "auto" ? null : pocketId)),
      cue,
      objectBall,
      extras,
      shot,
      bank: mode === "bank" ? bank : null,
      banks: mode === "bank" ? bankOptions : [],
      showAllRails: mode === "bank" && showAllRails,
      kick: mode === "kick" ? kickPath : null,
      kickStart: mode === "kick" ? kickStart : null,
      kickEnd: mode === "kick" ? kickEnd : null,
      viewW: cssW,
      viewH: cssH,
    });
  }
  paintRef.current = paint;

  function mediaSize() {
    const video = videoRef.current;
    const image = imageRef.current;
    return {
      srcW: (source.kind === "camera" ? video?.videoWidth : image?.naturalWidth) || 0,
      srcH: (source.kind === "camera" ? video?.videoHeight : image?.naturalHeight) || 0,
    };
  }

  function layoutFrame() {
    const { cssW, cssH } = sizeRef.current;
    const { srcW, srcH } = mediaSize();
    if (!srcW || !srcH || cssW < 2 || cssH < 2) return null;
    const base = fitContain(srcW, srcH, cssW, cssH);
    const z = zoomRef.current;
    const pan = panRef.current;
    const rect = {
      x: (cssW - base.w * z) / 2 + pan.x,
      y: (cssH - base.h * z) / 2 + pan.y,
      w: base.w * z,
      h: base.h * z,
    };
    frameRef.current.rect = rect;
    frameRef.current.srcW = srcW;
    frameRef.current.srcH = srcH;
    return { rect, srcW, srcH };
  }

  function imageToCss(point: Vec2): Vec2 {
    const laid = layoutFrame();
    if (!laid) return { x: Number.NaN, y: Number.NaN };
    const { rect, srcW, srcH } = laid;
    return {
      x: rect.x + (point.x / srcW) * rect.w,
      y: rect.y + (point.y / srcH) * rect.h,
    };
  }

  function cssToImage(x: number, y: number, clampEdge = false): Vec2 | null {
    const laid = layoutFrame();
    if (!laid) return null;
    const { rect, srcW, srcH } = laid;
    let ix = ((x - rect.x) / rect.w) * srcW;
    let iy = ((y - rect.y) / rect.h) * srcH;
    if (clampEdge) {
      return {
        x: Math.max(0, Math.min(srcW - 1, ix)),
        y: Math.max(0, Math.min(srcH - 1, iy)),
      };
    }
    if (x < rect.x - 12 || y < rect.y - 12 || x > rect.x + rect.w + 12 || y > rect.y + rect.h + 12) return null;
    ix = Math.max(0, Math.min(srcW - 1, ix));
    iy = Math.max(0, Math.min(srcH - 1, iy));
    return { x: ix, y: iy };
  }

  function cssToTable(x: number, y: number): Vec2 | null {
    const matrix = frameRef.current.toTable;
    if (!matrix) return null;
    const image = cssToImage(x, y);
    if (!image) return null;
    const point = applyH(matrix, image);
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
    const { xIn, yIn } = frameRef.current;
    if (point.x < -10 || point.y < -10 || point.x > xIn + 10 || point.y > yIn + 10) return null;
    return point;
  }

  function projectTable(point: Vec2): Vec2 | null {
    const matrix = frameRef.current.toImage;
    if (!matrix) return null;
    const image = applyH(matrix, point);
    if (!Number.isFinite(image.x) || !Number.isFinite(image.y)) return null;
    return imageToCss(image);
  }

  function localPoint(event: ReactPointerEvent<HTMLCanvasElement>): Vec2 {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function ballHitRadius(at: Vec2): number {
    const center = projectTable(at);
    const edge = projectTable({ x: at.x + BALL_RADIUS_IN * 2.35, y: at.y });
    if (!center || !edge || !Number.isFinite(center.x) || !Number.isFinite(edge.x)) return 44;
    return Math.max(44, Math.hypot(edge.x - center.x, edge.y - center.y));
  }

  function ballAt(drag: BallDrag): Vec2 | null {
    if (drag.kind === "cue") return cue;
    if (drag.kind === "object") return objectBall;
    return extras[drag.index] ?? null;
  }

  function hitBall(x: number, y: number): BallDrag | null {
    const marks: { drag: BallDrag; at: Vec2 }[] = [];
    if (cue) marks.push({ drag: { kind: "cue" }, at: cue });
    if (objectBall) marks.push({ drag: { kind: "object" }, at: objectBall });
    extras.forEach((ball, index) => marks.push({ drag: { kind: "extra", index }, at: ball }));
    let best: { drag: BallDrag; distance: number } | null = null;
    for (const mark of marks) {
      const at = projectTable(mark.at);
      if (!at) continue;
      const distance = Math.hypot(at.x - x, at.y - y);
      const limit = ballHitRadius(mark.at);
      if (distance < limit && (!best || distance < best.distance)) best = { drag: mark.drag, distance };
    }
    return best?.drag ?? null;
  }

  function remember() {
    historyRef.current.push({
      cue, object: objectBall, extras, pocketId, tool, locked: stepLocked,
      kickStart, kickEnd, kickContact, kickManual, kickPocketId, kickStep,
    });
    if (historyRef.current.length > 30) historyRef.current.shift();
  }

  function undoBalls() {
    const prev = historyRef.current.pop();
    if (!prev) return;
    setCue(prev.cue);
    setObjectBall(prev.object);
    setExtras(prev.extras);
    setPocketId(prev.pocketId);
    setTool(prev.tool);
    setStepLocked(prev.locked);
    setKickStart(prev.kickStart);
    setKickEnd(prev.kickEnd);
    setKickContact(prev.kickContact);
    setKickManual(prev.kickManual);
    setKickPocketId(prev.kickPocketId);
    setKickStep(prev.kickStep);
  }

  function resetBalls() {
    remember();
    setCue(null);
    setObjectBall(null);
    setExtras([]);
    setPocketId("auto");
    setRailId("auto");
    setTool("cue");
    setStepLocked(false);
    setKickStart(null);
    setKickEnd(null);
    setKickContact(null);
    setKickManual(false);
    setKickPocketId(null);
    setKickStep("start");
    setKickIndex(0);
  }

  function hitKick(x: number, y: number): Drag | null {
    if (mode !== "kick") return null;
    const handles: { drag: Drag; at: Vec2 }[] = [];
    if (kickContact) {
      const at = nearestRail(
        kickContact.rail === "left" || kickContact.rail === "right"
          ? { x: kickContact.rail === "left" ? 0 : view.xIn, y: kickContact.along }
          : { x: kickContact.along, y: kickContact.rail === "near" ? 0 : view.yIn },
        view.xIn,
        view.yIn,
      ).contact;
      handles.push({ drag: { kind: "kick-rail" }, at });
    }
    if (kickEnd) handles.push({ drag: { kind: "kick-end" }, at: kickEnd });
    if (kickStart) {
      const ball = hitBall(projectTable(kickStart)?.x ?? -999, projectTable(kickStart)?.y ?? -999);
      handles.push({ drag: { kind: "kick-start", ball }, at: kickStart });
    }
    let best: { drag: Drag; distance: number } | null = null;
    for (const handle of handles) {
      const at = projectTable(handle.at);
      if (!at) continue;
      const distance = Math.hypot(at.x - x, at.y - y);
      if (distance < 48 && (!best || distance < best.distance)) best = { drag: handle.drag, distance };
    }
    return best?.drag ?? null;
  }

  function placeKickRail(table: Vec2, force = false) {
    const near = nearestRail(table, frameRef.current.xIn, frameRef.current.yIn);
    if (force || near.distance < 12 || kickStep === "rail") {
      setKickContact({ rail: near.rail, along: near.along });
      setKickManual(true);
    }
  }

  function imageOnPicture(image: Vec2 | null): image is Vec2 {
    if (!image || !Number.isFinite(image.x) || !Number.isFinite(image.y)) return false;
    const { srcW, srcH } = frameRef.current;
    if (!srcW || !srcH) return false;
    return image.x >= 1 && image.y >= 1 && image.x <= srcW - 2 && image.y <= srcH - 2;
  }

  function hitCorner(x: number, y: number): number | null {
    let bestIndex: number | null = null;
    let bestDistance = 44;
    cornersRef.current.forEach((corner, index) => {
      const at = imageToCss(corner);
      if (!Number.isFinite(at.x)) return;
      const distance = Math.hypot(at.x - x, at.y - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    return bestIndex;
  }

  function hitPocket(x: number, y: number): string | null {
    let best: { id: string; distance: number } | null = null;
    for (const pocket of pockets) {
      const at = projectTable(pocket.aim);
      if (!at) continue;
      const distance = Math.hypot(at.x - x, at.y - y);
      const limit = pocket.kind === "side" || toolRef.current === "pocket" ? 72 : 56;
      if (distance < limit && (!best || distance < best.distance)) best = { id: pocket.id, distance };
    }
    return best?.id ?? null;
  }

  function beginPinch(point: Vec2, pointerId: number) {
    const pinch = pinchRef.current;
    if (!pinch) return;
    pinch.pointers.set(pointerId, point);
    if (pinch.pointers.size < 2) return;
    const [a, b] = [...pinch.pointers.values()];
    pinch.dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    pinch.zoom = zoomRef.current;
    pinch.pan = { ...panRef.current };
    pinch.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    pointerRef.current = null;
  }

  function movePinch() {
    const pinch = pinchRef.current;
    if (!pinch || pinch.pointers.size < 2) return;
    const [a, b] = [...pinch.pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    zoomRef.current = Math.max(1, Math.min(4, pinch.zoom * (dist / pinch.dist)));
    panRef.current = {
      x: pinch.pan.x + (mid.x - pinch.mid.x),
      y: pinch.pan.y + (mid.y - pinch.mid.y),
    };
  }

  function onPointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a synthetic tap has no pointer to capture */ }
    const point = localPoint(event);
    if (!pinchRef.current) pinchRef.current = { pointers: new Map(), dist: 1, zoom: 1, pan: { x: 0, y: 0 }, mid: point };
    beginPinch(point, event.pointerId);
    if ((pinchRef.current?.pointers.size ?? 0) >= 2) return;
    window.clearTimeout(longTimerRef.current);
    const ball = calibrated ? hitBall(point.x, point.y) : null;
    const corner = hitCorner(point.x, point.y);
    // A ball wins over a corner handle. Corners move in Edit corners, or after a long-press.
    let grab: Drag | null = null;
    if (ball && mode === "kick") grab = hitKick(point.x, point.y) ?? ball;
    else if (ball) grab = ball;
    else if (!calibrated || editCorners) grab = corner != null ? { kind: "corner", index: corner } : null;
    else if (mode === "kick") grab = hitKick(point.x, point.y);
    pointerRef.current = {
      id: event.pointerId,
      x: point.x,
      y: point.y,
      moved: false,
      drag: null,
      grab,
    };
    if (calibrated && !editCorners && corner != null && !ball) {
      const pointerId = event.pointerId;
      longTimerRef.current = window.setTimeout(() => {
        const pointer = pointerRef.current;
        if (!pointer || pointer.moved || pointer.drag || pointer.id !== pointerId) return;
        if (hitBall(pointer.x, pointer.y)) return;
        const held = hitCorner(pointer.x, pointer.y);
        if (held == null) return;
        pointer.grab = { kind: "corner", index: held };
        pointer.drag = pointer.grab;
        remember();
      }, 520);
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const point = localPoint(event);
    const pinch = pinchRef.current;
    if (pinch?.pointers.has(event.pointerId)) {
      pinch.pointers.set(event.pointerId, point);
      if (pinch.pointers.size >= 2) {
        movePinch();
        return;
      }
    }
    const pointer = pointerRef.current;
    if (!pointer || pointer.id !== event.pointerId) return;
    if (Math.hypot(point.x - pointer.x, point.y - pointer.y) > 14) {
      pointer.moved = true;
      window.clearTimeout(longTimerRef.current);
    }
    if (pointer.moved && !pointer.drag && pointer.grab) {
      pointer.drag = pointer.grab;
      remember();
    }
    if (!pointer.drag) return;
    if (pointer.drag.kind === "corner") {
      const image = cssToImage(point.x, point.y, true);
      if (!image) return;
      const index = pointer.drag.index;
      setCorners((list) => list.map((corner, i) => (i === index ? image : corner)));
      return;
    }
    const offset = event.pointerType === "touch" ? 46 : 0;
    const table = cssToTable(point.x, point.y - offset);
    if (!table) return;
    const next = clampToTable(table, frameRef.current.xIn, frameRef.current.yIn);
    if (pointer.drag.kind === "cue") setCue(next);
    else if (pointer.drag.kind === "object") setObjectBall(next);
    else if (pointer.drag.kind === "extra") {
      const index = pointer.drag.index;
      setExtras((list) => list.map((ball, i) => (i === index ? next : ball)));
    } else if (pointer.drag.kind === "kick-start") {
      setKickStart(next);
      setKickManual(false);
      setKickIndex(0);
      const ball = pointer.drag.ball;
      if (ball?.kind === "cue") setCue(next);
      else if (ball?.kind === "object") setObjectBall(next);
      else if (ball?.kind === "extra") {
        const index = ball.index;
        setExtras((list) => list.map((item, i) => (i === index ? next : item)));
      }
    } else if (pointer.drag.kind === "kick-end") {
      setKickEnd(next);
      setKickPocketId(null);
      setKickManual(false);
      setKickIndex(0);
    } else if (pointer.drag.kind === "kick-rail") {
      placeKickRail(table, true);
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    const pinch = pinchRef.current;
    const wasPinch = (pinch?.pointers.size ?? 0) >= 2;
    pinch?.pointers.delete(event.pointerId);
    if (pinch && pinch.pointers.size === 0) pinchRef.current = null;
    window.clearTimeout(longTimerRef.current);
    const pointer = pointerRef.current;
    if (pointer?.id === event.pointerId) pointerRef.current = null;
    if (wasPinch || !pointer || pointer.id !== event.pointerId) return;
    const point = localPoint(event);
    if (pointer.moved && pointer.drag) return;
    if (!calibrated) {
      if (pointer.drag?.kind === "corner" || pointer.grab?.kind === "corner") return;
      const image = cssToImage(point.x, point.y);
      if (!imageOnPicture(image)) {
        setCornerNote("That tap is off the picture. Tap a corner pocket.");
        return;
      }
      setCornerNote("");
      if (cornersRef.current.length >= 4) return;
      setCorners((list) => (list.length >= 4 ? list : [...list, image]));
      return;
    }
    if (pointer.grab?.kind === "corner") return;
    if (mode === "kick") {
      const table = cssToTable(point.x, point.y);
      if (!table) return;
      const next = clampToTable(table, frameRef.current.xIn, frameRef.current.yIn);
      remember();
      if (kickStep === "start") {
        const ball = hitBall(point.x, point.y);
        const at = ball ? ballAt(ball) ?? next : next;
        setKickStart(at);
        setKickManual(false);
        setKickIndex(0);
        if (!lockedRef.current) setKickStep("rail");
        return;
      }
      if (kickStep === "rail") {
        placeKickRail(table);
        if (!lockedRef.current) setKickStep("end");
        return;
      }
      const pocket = hitPocket(point.x, point.y);
      const found = pocket ? pockets.find((item) => item.id === pocket) : null;
      if (found) {
        setKickEnd(pocketEndPoint(found, frameRef.current.xIn, frameRef.current.yIn));
        setKickPocketId(found.id);
      } else {
        setKickEnd(next);
        setKickPocketId(null);
      }
      setKickManual(false);
      setKickIndex(0);
      return;
    }
    const step = toolRef.current;
    if (step === "extra") {
      const ball = hitBall(point.x, point.y);
      if (ball?.kind === "extra") {
        remember();
        setExtras((list) => list.filter((_, index) => index !== ball.index));
        return;
      }
      const table = cssToTable(point.x, point.y);
      if (!table) return;
      remember();
      const next = clampToTable(table, frameRef.current.xIn, frameRef.current.yIn);
      setExtras((list) => [...list, next].slice(0, 6));
      return;
    }
    const target = tapTarget(step, cueRef.current != null, lockedRef.current);
    if (target === "pocket") {
      const pocket = hitPocket(point.x, point.y);
      if (!pocket) return;
      remember();
      setPocketId(pocket);
      setRailId("auto");
      return;
    }
    if (target === "object" && cueRef.current) {
      const cueAt = projectTable(cueRef.current);
      const edge = projectTable({ x: cueRef.current.x + BALL_RADIUS_IN, y: cueRef.current.y });
      const onCue = cueAt && edge ? Math.max(14, Math.hypot(edge.x - cueAt.x, edge.y - cueAt.y) * 1.15) : 18;
      // Only ignore a tap that is actually on the cue ball. Nearby balls on a small photo must still place.
      if (cueAt && Math.hypot(cueAt.x - point.x, cueAt.y - point.y) < onCue) return;
    }
    const table = cssToTable(point.x, point.y);
    if (!table) return;
    const next = clampToTable(table, frameRef.current.xIn, frameRef.current.yIn);
    remember();
    if (target === "cue") setCue(next);
    else setObjectBall(next);
    if (!lockedRef.current) setTool(stepAfterPlace(target));
  }

  function cleanFrame(): HTMLCanvasElement | null {
    const video = videoRef.current;
    const image = imageRef.current;
    const srcW = (source.kind === "camera" ? video?.videoWidth : image?.naturalWidth) || 0;
    const srcH = (source.kind === "camera" ? video?.videoHeight : image?.naturalHeight) || 0;
    if (!srcW || !srcH) return null;
    const copy = document.createElement("canvas");
    copy.width = srcW;
    copy.height = srcH;
    const ctx = copy.getContext("2d");
    if (!ctx) return null;
    if (source.kind === "camera" && video) ctx.drawImage(video, 0, 0, srcW, srcH);
    else if (image) ctx.drawImage(image, 0, 0, srcW, srcH);
    else return null;
    return copy;
  }

  function toggleFreeze() {
    if (frozenRef.current) {
      frozenRef.current = false;
      setFrozen(false);
      videoRef.current?.play().catch(() => {});
      return;
    }
    const copy = cleanFrame();
    if (!copy) return;
    snapRef.current = copy;
    frozenRef.current = true;
    videoRef.current?.pause();
    setFrozen(true);
  }

  async function onDetect() {
    if (!mapping) {
      setDetectNote("Calibrate the four corners first.");
      return;
    }
    setDetecting(true);
    setDetectNote("");
    await new Promise((resolve) => setTimeout(resolve, 40));
    try {
      const frame = cleanFrame();
      if (!frame) {
        setDetectNote("The picture isn't ready yet.");
        return;
      }
      const ctx = frame.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      const pixels = ctx.getImageData(0, 0, frame.width, frame.height);
      const raster: Raster = { width: frame.width, height: frame.height, data: pixels.data };
      const radius = ballRadiusPx(mapping.toImage, view.xIn, view.yIn);
      const blobs = detectColorBalls(raster, corners, radius);
      const found = blobs.length >= 2 ? blobs : detectBalls(raster, corners, radius);
      const placed: Vec2[] = [];
      const seen: Vec2[] = [];
      const ranked = [...found].sort((a, b) => Number(b.cueLikely) - Number(a.cueLikely) || b.luma - a.luma);
      for (const ball of ranked) {
        const table = applyH(mapping.toTable, ball.image);
        if (!Number.isFinite(table.x) || table.x < 0 || table.y < 0 || table.x > view.xIn || table.y > view.yIn) {
          continue;
        }
        const next = clampToTable(table, view.xIn, view.yIn);
        if (seen.some((other) => dist(other, next) < BALL_RADIUS_IN * 1.4)) continue;
        seen.push(next);
        placed.push(next);
      }
      if (placed.length === 0) {
        setDetectNote("Nothing round stood out. Tap the cue ball yourself.");
        return;
      }
      setCue(placed[0] ?? null);
      setObjectBall(placed[1] ?? null);
      setExtras(placed.slice(2, 6));
      setPocketId("auto");
      setRailId("auto");
      setTool(placed[1] ? "pocket" : "object");
      setStepLocked(false);
      setDetectNote(
        placed.length === 1
          ? "Found one ball and called it the cue. Drag it if that's wrong."
          : `Found ${placed.length}. Drag any ring that missed.`,
      );
    } finally {
      setDetecting(false);
    }
  }

  async function saveFrame() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return;
    const file = new File([blob], "shot-line.png", { type: "image/png" });
    const text = shareText(shot, mode === "bank" ? bank : null);
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Shot Line", text });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    downloadBlob(blob, "shot-line.png");
  }

  function toggleRecord() {
    if (recordRef.current && recording) {
      recordRef.current.rec.stop();
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas?.captureStream) return;
    const mime = RECORD_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mime) return;
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: mime });
    const chunks: Blob[] = [];
    rec.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    rec.onstop = () => {
      window.clearInterval(recordRef.current?.timer);
      recordRef.current = null;
      setRecording(false);
      setRecordSeconds(0);
      const blob = new Blob(chunks, { type: mime });
      const ext = mime.includes("mp4") ? "mp4" : "webm";
      const file = new File([blob], `shot-line.${ext}`, { type: mime });
      if (navigator.canShare?.({ files: [file] })) {
        navigator.share({ files: [file], title: "Shot Line", text: shareText(shot, mode === "bank" ? bank : null) }).catch(() => {
          downloadBlob(blob, file.name);
        });
      } else {
        downloadBlob(blob, file.name);
      }
      stream.getTracks().forEach((track) => track.stop());
    };
    rec.start(200);
    const started = Date.now();
    const timer = window.setInterval(() => {
      const seconds = Math.round((Date.now() - started) / 1000);
      setRecordSeconds(seconds);
      if (seconds >= 20) recordRef.current?.rec.stop();
    }, 250);
    recordRef.current = { rec, chunks, timer };
    setRecording(true);
  }

  async function flipCamera() {
    if (source.kind !== "camera" || !navigator.mediaDevices?.getUserMedia) return;
    const current = streamRef.current?.getVideoTracks()[0]?.getSettings().facingMode;
    const next = current === "user" ? "environment" : "user";
    try {
      const stream = await openRearCamera(next === "user" ? "user" : "environment");
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (frozenRef.current) {
        frozenRef.current = false;
        setFrozen(false);
      }
    } catch {
      setLoadError("Couldn't switch cameras.");
    }
  }

  function leave() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    onBack();
  }

  const coach = !mediaReady
    ? source.kind === "camera"
      ? "Starting the camera…"
      : "Opening the picture…"
    : !calibrated
      ? corners.length >= 4
        ? "Drag the corners onto the pockets."
        : cornerNote || "Tap the four corner pockets, near-left first."
      : editCorners
        ? "Drag a corner. Tap Done when the frame sits on the rails."
        : mode === "kick"
          ? !kickStart
            ? "Tap the starting ball."
            : !kickContact && !kickPath
              ? "Tap the first rail, then drag the contact along it."
              : !kickEnd
                ? "Tap the end spot, or a pocket on the map."
                : !kickPath && kickBalls.length > 0 && !ignoreBalls
                  ? "A marked ball is in the way. Turn on Ignore balls to see the line."
                  : ""
          : !cue
            ? "Tap the cue ball."
            : !objectBall
              ? "Tap the object ball."
              : (shot?.coaching ?? "");

  const bankIndex = bank ? bankOptions.findIndex((path) => path.rail === bank.rail) + 1 : 0;
  const kickShown = kickSolutions.length ? Math.min(kickIndex, kickSolutions.length - 1) + 1 : kickPath ? 1 : 0;
  const sentence = mode === "kick" && kickPath
    ? `Kick. ${kickPath.rails} rails. ${kickPath.hits.map((hit) => `${hit.index} ${hit.railName} into ${Math.round(hit.intoDeg)} off ${Math.round(hit.offDeg)}`).join(". ")}. ${Number.isFinite(kickPath.missIn) ? `${kickPath.missIn.toFixed(1)} inches from the end spot.` : ""}`
    : bank
      ? `${bank.pocket.name}. Bank off the ${bank.railName.toLowerCase()}. Into rail ${Math.round(bank.intoRailDeg)} degrees. Off rail ${Math.round(bank.offRailDeg)} degrees. ${bank.diamondText}.${bank.warning ? ` ${bank.warning}.` : ""}`
      : shot
        ? `${shot.pocket.name}. ${cutHeadline(shot).deg} ${cutHeadline(shot).rest}, ${cutHeadline(shot).frac}. ${outcomeCopy(shot).text}.`
        : coach;

  return (
    <div className={`session ${stageOnly ? "stage-only" : ""}`} data-ready={mediaReady && (mode === "kick" ? Boolean(kickPath) : Boolean(shot)) ? "yes" : "no"} data-testid="session" data-step={mode === "kick" ? kickStep : tool}>
      <div className="stage" ref={stageRef} data-testid="stage">
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(event) => event.preventDefault()}
        />
        <header className="topbar">
          <button className="icon-btn" type="button" onClick={leave} aria-label="Back">
            <IconBack />
          </button>
          <div className="title-block">
            <strong>Shot Line</strong>
            <span>Billiard Action Time</span>
          </div>
          <button className="icon-btn text" type="button" data-testid="fit-view" onClick={() => { zoomRef.current = 1; panRef.current = { x: 0, y: 0 }; }} aria-label="Fit the picture">
            Fit
          </button>
          <button className="icon-btn text" type="button" data-testid="stage-only" aria-pressed={stageOnly} onClick={() => setStageOnly((value) => !value)} aria-label="Hide or show the controls">
            {stageOnly ? "Show" : "Full"}
          </button>
          <button className="icon-btn" type="button" onClick={saveFrame} aria-label="Save or share this frame">
            <IconSave />
          </button>
          <button className="icon-btn" type="button" onClick={() => setSetupOpen(true)} aria-label="Table setup">
            <IconSliders />
          </button>
        </header>
        {loadError ? <p className="coach">{loadError}</p> : null}
        {!shot && !loadError && coach ? <p className="coach">{coach}</p> : null}
        {frozen ? <p className="hold-chip">Held</p> : null}
        {recording ? <p className="hold-chip" style={{ left: 12, right: "auto" }}>Rec {recordSeconds}s</p> : null}
      </div>
      <Panel
        calibrated={calibrated}
        corners={corners.length}
        calError={calError}
        onUndo={() => setCorners((list) => list.slice(0, -1))}
        onResetCorners={() => setCorners([])}
        filming={filming}
        onFilming={(value) => { setFilming(value); setRailId("auto"); }}
        tableSize={tableSize}
        onTableSize={(value) => { setTableSize(value); setRailId("auto"); }}
        shot={shot}
        hasCue={cue !== null}
        hasObject={objectBall !== null}
        mode={mode}
        onMode={(next) => {
          setMode(next);
          if (next === "bank") setRailId("auto");
          if (next === "kick") {
            setKickStart((current) => current ?? cue);
            setKickStep((current) => (current === "start" && cue ? "rail" : current));
            if (source.kind === "camera" && !frozenRef.current) toggleFreeze();
          }
        }}
        bank={bank}
        bankIndex={bankIndex}
        bankCount={bankOptions.length}
        onNextRail={() => {
          if (!bank || bankOptions.length < 2) return;
          const index = bankOptions.findIndex((path) => path.rail === bank.rail);
          setRailId(bankOptions[(index + 1) % bankOptions.length].rail);
        }}
        bankEmpty={bankEmpty}
        showAllRails={showAllRails}
        onToggleAll={() => setShowAllRails((value) => !value)}
        diagram={diagram}
        kick={kickPath}
        kickRails={kickRails}
        onKickRails={(rails) => { setKickRails(rails); setKickIndex(0); setKickManual(false); }}
        kickIndex={kickShown}
        kickCount={kickManual ? 0 : kickSolutions.length}
        onNextKick={() => setKickIndex((index) => (kickSolutions.length ? (index + 1) % kickSolutions.length : 0))}
        onSolveKick={() => { setKickManual(false); setKickIndex(0); }}
        kickManual={kickManual}
        ignoreBalls={ignoreBalls}
        onIgnoreBalls={() => setIgnoreBalls((value) => !value)}
        kickStep={kickStep}
        onKickStep={setKickStep}
        pockets={pockets}
        activePocketId={mode === "kick" ? kickPocketId : (shot?.pocket.id ?? bank?.pocket.id ?? (pocketId === "auto" ? null : pocketId))}
        onPocket={(id) => {
          if (mode === "kick") {
            const pocket = pockets.find((item) => item.id === id);
            if (!pocket) return;
            remember();
            setKickEnd(pocketEndPoint(pocket, view.xIn, view.yIn));
            setKickPocketId(id);
            setKickManual(false);
            setKickIndex(0);
            setKickStep("end");
            return;
          }
          setPocketId(id);
          setRailId("auto");
        }}
        correction={correction}
        onCorrection={setCorrection}
        autoPocket={pocketId === "auto"}
        onAuto={() => {
          if (mode === "kick") {
            setKickEnd(null);
            setKickPocketId(null);
            setKickManual(false);
            return;
          }
          setPocketId("auto");
          setRailId("auto");
        }}
        tool={tool}
        onTool={(next) => { setTool(next); if (next !== "extra") setStepLocked(true); }}
        onUndoBalls={undoBalls}
        onResetBalls={resetBalls}
        speed={speed}
        onSpeed={setSpeed}
        spin={spin}
        onSpin={setSpin}
        frozen={frozen}
        onFreeze={toggleFreeze}
        onDetect={onDetect}
        detecting={detecting}
        detectNote={detectNote || (calibrated && source.kind === "camera" ? "If the frame slips off the rails, open setup and switch end or side." : "")}
        recording={recording}
        recordSeconds={recordSeconds}
        onRecord={toggleRecord}
        canRecord={canRecord}
        editingCorners={editCorners}
        onEditCorners={() => setEditCorners((value) => !value)}
      />
      <p className="sr" aria-live="polite">
        {sentence}
      </p>
      {setupOpen ? (
        <div className="sheet" role="presentation" onClick={() => setSetupOpen(false)}>
          <div
            className="sheet-card"
            role="dialog"
            aria-labelledby="setup-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="close-row">
              <h2 id="setup-title">Setup</h2>
              <button className="text-btn" type="button" onClick={() => setSetupOpen(false)}>
                Done
              </button>
            </div>
            <p>
              Tap the four corner pockets in order: near-left, near-right, far-right, far-left. Shot Line
              maps that quadrilateral onto a real playing surface, so the lines sit in perspective.
            </p>
            <h3>Table</h3>
            <div className="choice-row">
              {(["7", "8", "9"] as TableSizeId[]).map((size) => (
                <button key={size} type="button" aria-pressed={tableSize === size} onClick={() => setTableSize(size)}>
                  {size} ft
                </button>
              ))}
            </div>
            <h3>Where you're standing</h3>
            <div className="choice-row">
              <button type="button" aria-pressed={filming === "auto"} onClick={() => setFilming("auto")}>
                Auto
              </button>
              <button type="button" aria-pressed={filming === "end"} onClick={() => setFilming("end")}>
                From the end
              </button>
              <button type="button" aria-pressed={filming === "side"} onClick={() => setFilming("side")}>
                From the side
              </button>
            </div>
            <h3>Pocket opening</h3>
            <div className="choice-row">
              {POCKET_FITS.map((fit) => (
                <button key={fit} type="button" aria-pressed={pocketFit === fit} onClick={() => setPocketFit(fit)}>
                  {fit[0].toUpperCase() + fit.slice(1)}
                </button>
              ))}
            </div>
            <h3>Throw</h3>
            <div className="choice-row">
              <button type="button" aria-pressed={throwOn} onClick={() => setThrowOn((value) => !value)}>
                {throwOn ? "Compensation on" : "Compensation off"}
              </button>
            </div>
            <p>
              Off, the ghost ball is pure geometry: one ball diameter back from the object ball. On, it
              shifts a few degrees thinner to allow for cut-induced throw. The stun line is still the 90°
              tangent. Pocket widths, spin, and distance are coaching estimates.
            </p>
            <button className="wide" type="button" onClick={() => { setCorners([]); resetBalls(); }}>
              Redo the four corners
            </button>
            <button
              className="wide"
              type="button"
              onClick={() => {
                setCue(null);
                setObjectBall(null);
                setExtras([]);
                setPocketId("auto");
                setRailId("auto");
                setTool("cue");
                setStepLocked(false);
              }}
            >
              Clear the balls
            </button>
            {source.kind === "camera" ? (
              <button className="wide" type="button" onClick={flipCamera}>
                Flip camera
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function fitContain(srcW: number, srcH: number, dstW: number, dstH: number) {
  const scale = Math.min(dstW / srcW, dstH / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
}

function ballRadiusPx(toImage: Mat3, xIn: number, yIn: number) {
  const center = { x: xIn / 2, y: yIn / 2 };
  const origin = applyH(toImage, center);
  let sum = 0;
  for (const deg of [0, 90, 180, 270]) {
    const angle = (deg * Math.PI) / 180;
    const point = applyH(toImage, {
      x: center.x + Math.cos(angle) * BALL_RADIUS_IN,
      y: center.y + Math.sin(angle) * BALL_RADIUS_IN,
    });
    sum += Math.hypot(point.x - origin.x, point.y - origin.y);
  }
  return Math.max(6, sum / 4);
}

function shareText(shot: ShotRead | null, bank: BankPath | null) {
  if (bank) {
    const into = Math.round(bank.intoRailDeg);
    const off = Math.round(bank.offRailDeg);
    return `${bank.pocket.name} · ${bank.railName} · into rail ${into}° · off rail ${off}° · ${bank.diamondText}`;
  }
  if (!shot) return "Shot Line · Billiard Action Time";
  const head = cutHeadline(shot);
  return `${shot.pocket.name} · ${head.deg} ${head.rest} · ${head.frac}. ${outcomeCopy(shot).text}`;
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
````

### shotline/src/camera.ts

````ts
type ZoomCap = { min?: number; max?: number };

/** Rear camera, as wide as the phone will allow. Falls back if ultra-wide zoom is rejected. */
export async function openRearCamera(facing: "environment" | "user" = "environment"): Promise<MediaStream> {
  const attempts: MediaTrackConstraints[] = [
    wide(facing, true),
    wide(facing, false),
    { facingMode: { ideal: facing } },
  ];
  let stream: MediaStream | null = null;
  let last: unknown;
  for (const video of attempts) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
      break;
    } catch (error) {
      last = error;
    }
  }
  if (!stream) throw last instanceof Error ? last : new Error("Camera failed");
  await widen(stream);
  return stream;
}

function wide(facing: "environment" | "user", zoom: boolean): MediaTrackConstraints {
  const video: MediaTrackConstraints = {
    facingMode: { ideal: facing },
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    aspectRatio: { ideal: 16 / 9 },
  };
  if (zoom) (video as MediaTrackConstraints & { zoom: number }).zoom = 0.5;
  return video;
}

async function widen(stream: MediaStream) {
  const track = stream.getVideoTracks()[0];
  const caps = track.getCapabilities?.() as { zoom?: ZoomCap } | undefined;
  const min = caps?.zoom?.min;
  if (typeof min !== "number") return;
  try {
    await track.applyConstraints({ advanced: [{ zoom: min } as MediaTrackConstraintSet] });
  } catch {
    /* The phone kept its default lens. The picture still shows. */
  }
}
````

### shotline/src/draw.ts

````ts
import { bankLabels, type BankPath } from "./engine/bank.ts";
import type { KickPath } from "./engine/kick.ts";
import { chooseLabelSpot } from "./engine/labels.ts";
import { BALL_RADIUS_IN } from "./engine/table.ts";
import type { Pocket } from "./engine/table.ts";
import type { ShotRead } from "./engine/shot.ts";
import { add, closestPointOnSegment, scale, type Vec2 } from "./engine/vec.ts";
import { easeAmount, easePoints, LINE_WIDTH } from "./lines.ts";

const IVORY = "#f4efe4";
const GOLD = "#f0c14d";
/** Selection ring, 2.35× the ball so it reads on blue cloth at arm's length. */
const PICK_RING = 2.35;
const SKY = "#8fd0ff";
const SCRATCH = "#ff5d6c";
const POCKET = "#5dffe0";
const BANK = "#ff8bd2";
const INK = "rgba(8, 10, 12, 0.78)";
const KICK_COLORS = ["#ff8bd2", "#ffb15a", "#f0c14d", "#b7f3c8", "#5dffe0", "#8fd0ff", "#c9b6ff", "#ff9aa8", "#ffe08a", "#9ad7ff", "#e7f0c3"];

export type OverlayScene = {
  project: (p: Vec2) => Vec2;
  cornersCss: Vec2[];
  calibrating: boolean;
  xIn: number;
  yIn: number;
  pockets: Pocket[];
  selectedId: string | null;
  cue: Vec2 | null;
  objectBall: Vec2 | null;
  extras: Vec2[];
  shot: ShotRead | null;
  bank: BankPath | null;
  banks: BankPath[];
  showAllRails: boolean;
  kick: KickPath | null;
  kickStart: Vec2 | null;
  kickEnd: Vec2 | null;
  viewW: number;
  viewH: number;
};

const easeMemo = new Map<string, Vec2[]>();
let easeClock = 0;

function smoothWorld(key: string, points: Vec2[]): Vec2[] {
  const next = easePoints(easeMemo.get(key), points, easeFrameAmount);
  easeMemo.set(key, next);
  return next;
}

let easeFrameAmount = 1;

export function drawOverlay(ctx: CanvasRenderingContext2D, scene: OverlayScene) {
  const now = performance.now();
  easeFrameAmount = easeAmount(easeClock ? now - easeClock : 16);
  easeClock = now;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const { project } = scene;
  if (scene.cornersCss.length > 0) {
    strokePoly(ctx, scene.cornersCss, "rgba(244, 239, 228, 0.72)", 1.6, scene.cornersCss.length === 4);
  }
  if (!scene.calibrating && scene.cornersCss.length === 4) {
    for (const point of scene.cornersCss) {
      if (!finite(point)) continue;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8, 10, 12, 0.55)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#e4b56a";
      ctx.stroke();
    }
  }
  if (scene.calibrating) {
    scene.cornersCss.forEach((point, index) => {
      marker(ctx, point.x, point.y, String(index + 1), "#e4b56a");
    });
    return;
  }

  for (const pocket of scene.pockets) {
    const selected = pocket.id === scene.selectedId;
    const mouth = project(pocket.aim);
    if (!finite(mouth)) continue;
    const radius = selected ? BALL_RADIUS_IN * PICK_RING : 0.95;
    ring(ctx, project, pocket.aim, radius, selected ? POCKET : "rgba(93, 255, 224, 0.85)", selected ? 6.5 : 2);
  }

  for (const extra of scene.extras) {
    ring(ctx, project, extra, BALL_RADIUS_IN, "rgba(244, 239, 228, 0.8)", 2);
  }
  if (scene.objectBall) ring(ctx, project, scene.objectBall, BALL_RADIUS_IN * PICK_RING, GOLD, 6.5);
  if (scene.cue) ring(ctx, project, scene.cue, BALL_RADIUS_IN * PICK_RING, IVORY, 6.5);

  if (scene.kick && scene.kickStart) {
    drawKick(ctx, project, scene.kick, scene.kickStart, scene.kickEnd);
    return;
  }

  if (scene.showAllRails && scene.objectBall) {
    for (const other of scene.banks) {
      if (scene.bank && other.rail === scene.bank.rail && other.pocket.id === scene.bank.pocket.id) continue;
      ctx.save();
      ctx.globalAlpha = 0.5;
      strokeWorld(ctx, project, [other.object, other.contact, other.pocket.aim], BANK, 2, [8, 8]);
      ctx.restore();
      const at = project(other.contact);
      if (finite(at)) tag(ctx, at.x, at.y - 12, other.warning ? `${other.railName.split(" ")[0]} · ${other.warning}` : other.railName.split(" ")[0], "rgba(255,139,210,0.8)");
    }
  }
  const avoid = screenPoints(project, [
    scene.cue,
    scene.objectBall,
    scene.shot?.ghost ?? null,
    scene.kickStart,
    scene.kickEnd,
    ...scene.extras,
    ...scene.pockets.map((pocket) => pocket.aim),
  ]);
  if (scene.bank && scene.objectBall) drawBank(ctx, project, scene.bank, scene.viewW, scene.viewH, avoid);

  const shot = scene.shot;
  if (!shot || !scene.cue || !scene.objectBall) {
    if (scene.cue) {
      const at = project(scene.cue);
      if (finite(at)) tag(ctx, at.x, at.y - 24, "CUE", IVORY);
    }
    return;
  }

  const usable = !shot.wrongSide && !shot.overlapping && !shot.ghostOffTable;
  if (usable || !shot.ghostOffTable) {
    const ghost = smoothWorld("ghost", [shot.ghost])[0];
    drawGhost(ctx, project, ghost, usable ? IVORY : "rgba(244,239,228,0.55)");
  }

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 4;

  if (usable) {
    const aimEnd =
      shot.blocked?.phase === "aim"
        ? closestPointOnSegment(shot.blocked.at, scene.cue, shot.ghost)
        : shot.ghost;
    const aimLine = strokeWorld(ctx, project, smoothWorld("aim", [scene.cue, aimEnd]), IVORY, LINE_WIDTH, []);
    arrowHead(ctx, aimLine, IVORY);
    if (!scene.bank) {
      const objectColor = shot.enters && shot.blocked?.phase !== "object" ? GOLD : "rgba(244, 239, 228, 0.45)";
      const objectStop =
        shot.blocked?.phase === "object"
          ? closestPointOnSegment(shot.blocked.at, scene.objectBall, shot.pocket.aim)
          : shot.objectEnd;
      const objectLine = strokeWorld(ctx, project, smoothWorld("object", [scene.objectBall, objectStop]), objectColor, LINE_WIDTH, []);
      arrowHead(ctx, objectLine, objectColor);
    }
    if (shot.cuePath.length > 1 && !shot.stopsAtContact) {
      const cueColor = shot.scratches ? SCRATCH : SKY;
      strokeWorld(ctx, project, smoothWorld("cue-path", shot.cuePath), cueColor, 2.75, [9, 8]);
    }
  }

  ctx.restore();

  if (shot.blocked) {
    const at = project(shot.blocked.at);
    if (finite(at)) crossMark(ctx, at.x, at.y);
  }

  const cueAt = project(scene.cue);
  if (finite(cueAt)) tag(ctx, cueAt.x, cueAt.y - 24, "CUE", IVORY);
  if (usable) {
    const ghostAt = project(shot.ghost);
    if (finite(ghostAt)) tag(ctx, ghostAt.x + 30, ghostAt.y - 6, "ghost", "rgba(244,239,228,0.92)");
  }
}

function drawKick(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  kick: KickPath,
  start: Vec2,
  end: Vec2 | null,
) {
  const pts = smoothWorld("kick", kick.points);
  for (let i = 1; i < pts.length; i++) {
    const color = KICK_COLORS[(i - 1) % KICK_COLORS.length];
    const line = strokeWorld(ctx, project, [pts[i - 1], pts[i]], color, LINE_WIDTH, []);
    arrowHead(ctx, line, color);
  }
  ring(ctx, project, start, BALL_RADIUS_IN * PICK_RING, IVORY, 6.5);
  const startAt = project(start);
  if (finite(startAt)) tag(ctx, startAt.x - 46, startAt.y, "START", IVORY);
  if (end) {
    ring(ctx, project, end, BALL_RADIUS_IN * PICK_RING, POCKET, 6.5);
    const endAt = project(end);
    if (finite(endAt)) tag(ctx, endAt.x, endAt.y - 34, "END", POCKET);
  }
  for (const hit of kick.hits) {
    const at = project(hit.contact);
    if (!finite(at)) continue;
    const color = KICK_COLORS[(hit.index - 1) % KICK_COLORS.length];
    numberMark(ctx, at.x, at.y, String(hit.index), color);
    tag(ctx, at.x + 18, at.y - 16, `${Math.round(hit.intoDeg)}°`, color);
  }
  for (const mark of kick.marks) {
    const at = project(mark.at);
    if (!finite(at)) continue;
    tag(ctx, at.x, at.y + 16, mark.kind === "pocket" ? mark.name : "Ball", mark.kind === "pocket" ? POCKET : SCRATCH);
  }
}

function numberMark(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = "700 12px Outfit, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function screenPoints(project: (p: Vec2) => Vec2, points: (Vec2 | null | undefined)[]): Vec2[] {
  const out: Vec2[] = [];
  for (const point of points) {
    if (!point || !Number.isFinite(point.x)) continue;
    const at = project(point);
    if (finite(at)) out.push(at);
  }
  return out;
}

function drawBank(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  bank: BankPath,
  viewW: number,
  viewH: number,
  avoid: Vec2[],
) {
  const laneEnd = bank.ballHit ?? bank.pocket.aim;
  const bankLine = strokeWorld(ctx, project, smoothWorld("bank", [bank.object, bank.contact, laneEnd]), BANK, LINE_WIDTH, []);
  arrowHead(ctx, bankLine, BANK);
  if (bank.ballHit) strokeWorld(ctx, project, smoothWorld("bank-rest", [bank.ballHit, bank.pocket.aim]), "rgba(255,139,210,0.7)", 2.25, [8, 8]);
  if (bank.correctedEnd) strokeWorld(ctx, project, smoothWorld("bank-correct", [bank.contact, bank.correctedEnd]), "#ffd2ee", 2.25, [9, 8]);
  if (bank.ballHit) {
    const hit = project(bank.ballHit);
    if (finite(hit)) crossMark(ctx, hit.x, hit.y);
  }

  const at = bankLine.length >= 3 ? bankLine[1] : project(bank.contact);
  if (!finite(at)) return;
  diamondMarker(ctx, at.x, at.y, bank.shallow ? 12 : 7);
  const labels = bankLabels(bank);
  const lines = [labels.into, labels.off, labels.diamonds];
  const blockers = [...avoid, at];
  const pocketAt = project(bank.pocket.aim);
  if (finite(pocketAt)) blockers.push(pocketAt);
  const spot = chooseLabelSpot(at, blockers, viewW, viewH);
  leader(ctx, at, spot, 168, 54, BANK);
  labelStack(ctx, spot.x, spot.y, lines, BANK);
  // A short tick along the cushion normal, so the angle has a visible square.
  const tick = project(add(bank.contact, scale(bank.normal, 3.2)));
  if (finite(tick)) {
    ctx.beginPath();
    ctx.moveTo(at.x, at.y);
    ctx.lineTo(tick.x, tick.y);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}

function labelStack(ctx: CanvasRenderingContext2D, x: number, y: number, lines: string[], color: string) {
  ctx.save();
  ctx.font = "700 14px Outfit, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  lines.forEach((line, index) => {
    const ly = y + index * 18;
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.82)";
    ctx.strokeText(line, x, ly);
    ctx.fillStyle = color;
    ctx.fillText(line, x, ly);
  });
  ctx.restore();
}

function leader(ctx: CanvasRenderingContext2D, anchor: Vec2, label: Vec2, boxW: number, boxH: number, color: string) {
  const x = Math.max(label.x, Math.min(anchor.x, label.x + boxW));
  const y = Math.max(label.y, Math.min(anchor.y, label.y + boxH));
  if (Math.hypot(x - anchor.x, y - anchor.y) < 26) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(anchor.x, anchor.y);
  ctx.lineTo(x, y);
  ctx.lineCap = "round";
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();
}

function diamondMarker(ctx: CanvasRenderingContext2D, x: number, y: number, half = 7) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 4;
  ctx.beginPath();
  ctx.rect(-half, -half, half * 2, half * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.lineWidth = half > 9 ? 3.2 : 2.4;
  ctx.strokeStyle = BANK;
  ctx.stroke();
  ctx.restore();
}

function strokeWorld(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  points: Vec2[],
  color: string,
  width: number,
  dash: number[],
): Vec2[] {
  const projected = points.map(project).filter(finite);
  if (projected.length < 2) return projected;
  traceScreen(ctx, projected);
  paintStroke(ctx, color, width, dash);
  return projected;
}

function traceScreen(ctx: CanvasRenderingContext2D, points: Vec2[]) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
}

/** Dark edge, a soft halo in the line color, then the line. Widths are CSS pixels. */
function paintStroke(ctx: CanvasRenderingContext2D, color: string, width: number, dash: number[]) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  ctx.setLineDash(dash);
  ctx.lineWidth = width + 3.2;
  ctx.strokeStyle = "rgba(6, 8, 10, 0.82)";
  ctx.stroke();
  ctx.lineWidth = width + 1.5;
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

function arrowHead(ctx: CanvasRenderingContext2D, line: Vec2[], color: string) {
  if (line.length < 2) return;
  let from = line[0];
  let to = line[1];
  let best = 0;
  for (let i = 1; i < line.length; i++) {
    const span = Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
    if (span > best) {
      best = span;
      from = line[i - 1];
      to = line[i];
    }
  }
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = best;
  if (len < 36) return;
  const ux = dx / len;
  const uy = dy / len;
  const size = 10;
  const tip = { x: from.x + dx * 0.62, y: from.y + dy * 0.62 };
  const base = { x: tip.x - ux * size, y: tip.y - uy * size };
  const px = -uy * size * 0.46;
  const py = ux * size * 0.46;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(base.x + px, base.y + py);
  ctx.lineTo(base.x - px, base.y - py);
  ctx.closePath();
  ctx.fillStyle = "rgba(6, 8, 10, 0.9)";
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

function drawGhost(ctx: CanvasRenderingContext2D, project: (p: Vec2) => Vec2, center: Vec2, color: string) {
  const pts: Vec2[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    pts.push(project({ x: center.x + Math.cos(a) * BALL_RADIUS_IN, y: center.y + Math.sin(a) * BALL_RADIUS_IN }));
  }
  if (pts.some((p) => !finite(p))) return;
  traceScreen(ctx, pts);
  ctx.save();
  ctx.fillStyle = "rgba(244, 239, 228, 0.16)";
  ctx.fill();
  ctx.restore();
  paintStroke(ctx, color, 2.25, []);
  const at = project(center);
  if (!finite(at)) return;
  ctx.beginPath();
  ctx.arc(at.x, at.y, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function ring(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  center: Vec2,
  radius: number,
  color: string,
  width: number,
) {
  const pts: Vec2[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    pts.push(project({ x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius }));
  }
  if (pts.some((p) => !finite(p))) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  paintStroke(ctx, color, width, []);
}

function strokePoly(ctx: CanvasRenderingContext2D, points: Vec2[], color: string, width: number, close: boolean) {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  if (close) ctx.closePath();
  paintStroke(ctx, color, width, []);
}

function marker(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string) {
  ctx.beginPath();
  ctx.arc(x, y, 14, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = "700 13px Syne, Outfit, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
}

function tag(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string) {
  ctx.font = "600 12px Outfit, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.72)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function crossMark(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.strokeStyle = SCRATCH;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 5);
  ctx.lineTo(x + 5, y + 5);
  ctx.moveTo(x + 5, y - 5);
  ctx.lineTo(x - 5, y + 5);
  ctx.stroke();
}

function finite(p: Vec2): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y);
}
````

### shotline/src/engine/bank.ts

````ts
import {
  BALL_DIAMETER_IN,
  BALL_RADIUS_IN,
  type Pocket,
} from "./table.ts";
import {
  cueRollIn,
  cutInfo,
  departureDirection,
  ghostBall,
  rayWindowT,
  traceCuePath,
  type CutDirection,
  type ShotRead,
  type Speed,
  type Spin,
} from "./shot.ts";
import {
  add,
  dist,
  dot,
  len,
  normalize,
  pointSegmentDistance,
  scale,
  sub,
  type Vec2,
} from "./vec.ts";

export type RailId = "near" | "right" | "far" | "left";

export type BankReject = "too-close" | "no-crossing" | "off-segment" | "other-rail" | "pocket" | "misses" | "blocked";

type RailLine = {
  id: RailId;
  name: string;
  at: number;
  axis: "x" | "y";
  normal: Vec2;
  origin: Vec2;
  segments: [number, number][];
};

export type BankPath = {
  rail: RailId;
  railName: string;
  contact: Vec2;
  /** Inward normal of the cushion the ball center hits. */
  normal: Vec2;
  /** Diamonds from the near end (side rails) or the left end (end rails). */
  diamonds: number;
  diamondText: string;
  /** Angle between the path and the cushion. 0 runs along the rail, 90 is square. */
  intoRailDeg: number;
  offRailDeg: number;
  /** Complement of the into-rail angle: 0 is square, 90 runs along the rail. */
  fromSquareDeg: number;
  pocket: Pocket;
  object: Vec2;
  hole: Vec2;
  /** Leave from the contact when the short/long slider is off the mirror. Null when the slider is centered. */
  correctedEnd: Vec2 | null;
  correctionDeg: number;
  ghost: Vec2 | null;
  cutDeg: number | null;
  direction: CutDirection | null;
  fraction: number | null;
  fractionLabel: string | null;
  ghostOffTable: boolean;
  wrongSide: boolean;
  overlapping: boolean;
  cuePath: Vec2[];
  cueDistanceIn: number;
  scratches: boolean;
  scratchPocketId?: string;
  stopsAtContact: boolean;
  aimBlocked: boolean;
  /** Cut steeper than about 70°. Still a shot. */
  thin: boolean;
  /** Contact was slid out of a corner jaw onto the cushion. */
  slid: boolean;
  /** Shown with the line. Null when the bank is a plain mirror shot. */
  warning: string | null;
  /** First marked ball the object ball would touch. Null when the lane is clear. */
  ballHit: Vec2 | null;
  /** Along-rail distance from the contact to the pocket, in diamonds. */
  diamondsFromPocket: number;
  /** Contact is within about one diamond of the pocket. */
  shallow: boolean;
};

export type BankInput = {
  object: Vec2;
  cue: Vec2 | null;
  extras: readonly Vec2[];
  pocket: Pocket;
  pockets: readonly Pocket[];
  xIn: number;
  yIn: number;
  /** Positive sends the leave longer down the rail. Negative comes up short. Degrees. */
  correctionDeg?: number;
  speed?: Speed;
  spin?: Spin;
};

const RAIL_ORDER: RailId[] = ["near", "right", "far", "left"];

/** Rails for one pocket. "auto" keeps every valid rail of the pocket that has the best bank. */
export function banksForTarget(input: Omit<BankInput, "pocket"> & { pocket: Pocket | "auto" }): BankPath[] {
  if (input.pocket !== "auto") return bankPaths({ ...input, pocket: input.pocket });
  let best: BankPath[] = [];
  let bestScore = -Infinity;
  for (const pocket of input.pockets) {
    const list = bankPaths({ ...input, pocket });
    const lead = list.find((path) => !path.slid) ?? list[0];
    const score = lead ? scoreBank(lead) - (lead.slid ? 40 : 0) : -Infinity;
    if (score > bestScore) {
      bestScore = score;
      best = list;
    }
  }
  return best;
}

export function bankShotRead(path: BankPath): ShotRead {
  const dir = normalize(sub(path.contact, path.object));
  const hasCue = path.ghost != null && Number.isFinite(path.ghost.x);
  return {
    pocket: path.pocket,
    ghost: hasCue ? path.ghost! : { x: Number.NaN, y: Number.NaN },
    cutDeg: path.cutDeg ?? 0,
    direction: path.direction ?? "straight",
    fraction: path.fraction ?? 1,
    fractionLabel: path.fractionLabel ?? "full",
    toleranceDeg: 0,
    difficulty: "Medium",
    enters: true,
    makeable: bankMakeable(path) && hasCue && !path.scratches,
    wrongSide: path.wrongSide,
    overlapping: path.overlapping,
    ghostOffTable: hasCue ? path.ghostOffTable : true,
    blocked: null,
    cuePath: path.cuePath,
    cueDistanceIn: path.cueDistanceIn,
    scratches: path.scratches,
    scratchPocketId: path.scratchPocketId,
    stopsAtContact: path.stopsAtContact,
    objectEnd: path.hole,
    objectDir: len(dir) > 0.5 ? dir : { x: 1, y: 0 },
    missIn: 0,
    coaching: hasCue
      ? "Aim the cue ball at the ghost. That sends the object ball into the rail."
      : "Tap the cue ball. The pink line is the one-rail bank.",
  };
}

/** Cuts past this are not a shot. Between 70° and this, the cut is thin but still shown. */
export const BANK_CUT_LIMIT = 85;
export const BANK_THIN_CUT = 70;

export function bankWarning(path: Pick<BankPath, "cutDeg" | "ghostOffTable" | "slid" | "aimBlocked" | "ballHit">): string | null {
  const notes: string[] = [];
  if (path.cutDeg != null && path.cutDeg > BANK_THIN_CUT) notes.push("Thin cut");
  if (path.ghostOffTable) notes.push("Tough");
  if (path.slid) notes.push("Off the jaw");
  if (path.aimBlocked || path.ballHit) notes.push("Hits a ball");
  return notes.length ? notes.join(" · ") : null;
}

/** Geometry that can be played, including a thin cut, a tough leave, or a ball in the way. */
export function bankPlayable(path: BankPath): boolean {
  if (path.overlapping) return false;
  if (path.ghost == null || path.cutDeg == null) return true;
  if (path.wrongSide) return false;
  if (path.cutDeg > BANK_CUT_LIMIT) return false;
  return true;
}

/** A clean bank: playable, ghost on the cloth, cue on the right side. Thin cuts still count. */
export function bankMakeable(path: BankPath): boolean {
  if (!bankPlayable(path)) return false;
  if (path.aimBlocked || path.ballHit) return false;
  if (path.ghost != null && path.ghostOffTable) return false;
  return true;
}

export function describeReject(reason: BankReject): string {
  switch (reason) {
    case "too-close":
      return "the ball is on the rail";
    case "no-crossing":
      return "the line never meets that rail";
    case "off-segment":
      return "the contact falls in a pocket";
    case "other-rail":
      return "another rail is in the way";
    case "pocket":
      return "it falls in a different pocket";
    case "misses":
      return "it misses the jaws";
    case "blocked":
      return "a ball is in the way";
  }
}

/** One wording for the overlay and the panel. Degrees are measured from the cushion; 90° is square into the rail. */
export function bankLabels(path: BankPath): { into: string; off: string; diamonds: string } {
  const into = Math.round(path.intoRailDeg);
  const off = Math.round(path.offRailDeg);
  const rail = path.railName.replace(" rail", "");
  return {
    into: `Into rail ${into}°`,
    off: `Off rail ${off}°`,
    diamonds: `${rail} · ${path.diamondText}`,
  };
}

export function bankPaths(input: BankInput): BankPath[] {
  const found: BankPath[] = [];
  for (const rail of rails(input.xIn, input.yIn, input.pockets)) {
    const hit = evaluateRail(input, rail);
    if (hit.ok && bankPlayable(hit.path)) found.push(hit.path);
  }
  found.sort((a, b) => {
    if (a.slid !== b.slid) return a.slid ? 1 : -1;
    return scoreBank(b) - scoreBank(a) || RAIL_ORDER.indexOf(a.rail) - RAIL_ORDER.indexOf(b.rail);
  });
  return found;
}

export function evaluateRail(
  input: BankInput,
  rail: RailId | RailLine,
): { ok: true; path: BankPath } | { ok: false; reason: BankReject } {
  const line = typeof rail === "string" ? rails(input.xIn, input.yIn, input.pockets).find((item) => item.id === rail) : rail;
  if (!line) return { ok: false, reason: "off-segment" };
  const correction = clampCorrection(input.correctionDeg ?? 0);
  const gap = dot(sub(input.object, line.origin), line.normal);
  if (gap < 0.6) return { ok: false, reason: "too-close" };

  const mirror = reflectAcross(input.pocket.aim, line);
  const across = sub(mirror, input.object);
  const denom = dot(across, line.normal);
  if (Math.abs(denom) < 1e-8) return { ok: false, reason: "no-crossing" };
  const t = -dot(sub(input.object, line.origin), line.normal) / denom;
  if (t <= 0.02 || t >= 0.995) return { ok: false, reason: "no-crossing" };
  let contact = add(input.object, scale(across, t));
  let along = line.axis === "x" ? contact.y : contact.x;
  let slid = false;
  const onCushion = line.segments.some(([lo, hi]) => along >= lo + 0.08 && along <= hi - 0.08);
  if (!onCushion) {
    // A corner bank whose mirror point lands in the jaw is still the shot a
    // player plays: the cushion just outside that jaw, into the same pocket.
    if (!railTouchesPocket(line.id, input.pocket, input.xIn, input.yIn)) {
      return { ok: false, reason: "off-segment" };
    }
    const snapped = snapAlong(line, along);
    if (snapped == null) return { ok: false, reason: "off-segment" };
    along = snapped;
    slid = true;
    contact = line.axis === "x" ? { x: line.at, y: along } : { x: along, y: line.at };
  }
  if (line.axis === "x" && Math.abs(contact.x - line.at) > 0.05) return { ok: false, reason: "no-crossing" };
  if (line.axis === "y" && Math.abs(contact.y - line.at) > 0.05) return { ok: false, reason: "no-crossing" };

  const inDir = normalize(sub(contact, input.object));
  const toPocket = sub(input.pocket.aim, contact);
  if (len(inDir) < 0.5 || len(toPocket) < 0.4) return { ok: false, reason: "too-close" };
  const outDir = normalize(toPocket);
  const contactDist = dist(input.object, contact);

  if (hitsAnotherRailFirst(input.object, inDir, contactDist, line, input.xIn, input.yIn)) {
    return { ok: false, reason: "other-rail" };
  }
  // The target pocket is where this bank is going. Clip only a different pocket on the way in.
  if (crossesPocket(input.object, inDir, contactDist, input.pockets, input.pocket.id)) {
    return { ok: false, reason: "pocket" };
  }
  // A shallow corner entry still goes in if the center clears most of the mouth.
  if (rayWindowT(contact, outDir, input.pocket.jawA, input.pocket.jawB, BALL_RADIUS_IN * 0.4) == null) {
    return { ok: false, reason: "misses" };
  }
  if (crossesPocket(contact, outDir, dist(contact, input.pocket.aim), input.pockets, input.pocket.id)) {
    return { ok: false, reason: "pocket" };
  }

  // A marked ball in the lane is shown on the line. It does not hide the bank.
  const ballHit =
    segmentBallHit(input.object, contact, input.extras) ??
    segmentBallHit(contact, input.pocket.aim, input.extras);

  const intoRailDeg = angleFromRail(inDir, line.normal);
  const naturalOff = angleFromRail(outDir, line.normal);
  const offRailDeg = clampAngle(intoRailDeg - correction);
  const diamonds = diamondCount(line.id, contact, input.xIn, input.yIn);
  const unit = Math.max(input.xIn, input.yIn) / 8;
  const pocketAlong = line.axis === "x" ? input.pocket.aim.y : input.pocket.aim.x;
  const diamondsFromPocket = Math.abs(along - pocketAlong) / unit;
  const correctedEnd =
    Math.abs(correction) < 0.2 ? null : correctedLeave(contact, outDir, line.normal, offRailDeg, input.xIn, input.yIn);

  const cueRead = readCue(input, contact);
  const path: BankPath = {
    rail: line.id,
    railName: line.name,
    contact,
    normal: line.normal,
    diamonds,
    diamondText: diamondText(line.id, diamonds),
    intoRailDeg,
    offRailDeg: Math.abs(correction) < 0.2 ? naturalOff : offRailDeg,
    fromSquareDeg: 90 - intoRailDeg,
    pocket: input.pocket,
    object: input.object,
    hole: input.pocket.hole,
    correctedEnd,
    correctionDeg: correction,
    ...cueRead,
    thin: (cueRead.cutDeg ?? 0) > BANK_THIN_CUT,
    slid,
    warning: null,
    ballHit,
    diamondsFromPocket,
    shallow: diamondsFromPocket < 1.05,
  };
  path.warning = bankWarning(path);
  return { ok: true, path };
}

/** Angle of a travel direction from the cushion face. 90 is straight into the rail. */
export function angleFromRail(dir: Vec2, inwardNormal: Vec2): number {
  const n = normalize(inwardNormal);
  const d = normalize(dir);
  if (len(d) < 0.5 || len(n) < 0.5) return 0;
  const into = Math.min(1, Math.abs(dot(d, n)));
  return (Math.asin(into) * 180) / Math.PI;
}

export function reflectAcross(point: Vec2, rail: { origin: Vec2; normal: Vec2 }): Vec2 {
  const n = normalize(rail.normal);
  const signed = dot(sub(point, rail.origin), n);
  return sub(point, scale(n, 2 * signed));
}

export function diamondCount(rail: RailId, contact: Vec2, xIn: number, yIn: number): number {
  const unit = Math.max(xIn, yIn) / 8;
  const along = rail === "left" || rail === "right" ? contact.y : contact.x;
  return along / unit;
}

export function diamondLabel(rail: RailId, diamonds: number): string {
  return diamondText(rail, diamonds);
}

export const RAIL_NAME: Record<RailId, string> = {
  near: "Near rail",
  right: "Right rail",
  far: "Far rail",
  left: "Left rail",
};

function diamondText(rail: RailId, diamonds: number): string {
  const shown = Math.round(diamonds * 10) / 10;
  const num = Number.isInteger(shown) ? String(shown) : shown.toFixed(1);
  const word = shown === 1 ? "diamond" : "diamonds";
  const end = rail === "left" || rail === "right" ? "the near end" : "the left";
  return `${num} ${word} from ${end}`;
}

function readCue(input: BankInput, contact: Vec2): Pick<
  BankPath,
  | "ghost"
  | "cutDeg"
  | "direction"
  | "fraction"
  | "fractionLabel"
  | "ghostOffTable"
  | "wrongSide"
  | "overlapping"
  | "cuePath"
  | "cueDistanceIn"
  | "scratches"
  | "scratchPocketId"
  | "stopsAtContact"
  | "aimBlocked"
> {
  const empty = {
    ghost: null,
    cutDeg: null,
    direction: null,
    fraction: null,
    fractionLabel: null,
    ghostOffTable: false,
    wrongSide: false,
    overlapping: false,
    cuePath: [] as Vec2[],
    cueDistanceIn: 0,
    scratches: false,
    stopsAtContact: true,
    aimBlocked: false,
  };
  if (!input.cue) return empty;
  const speed = input.speed ?? "medium";
  const spin = input.spin ?? { x: 0, y: 0 };
  const overlapping = dist(input.cue, input.object) < BALL_DIAMETER_IN - 0.04;
  const info = cutInfo(input.cue, input.object, contact);
  const ghost = ghostBall(input.object, contact);
  const ghostOffTable = !inside(ghost, input.xIn, input.yIn, -0.15);
  const toContact = normalize(sub(contact, input.object));
  const wrongSide = dot(sub(input.cue, input.object), toContact) > -BALL_DIAMETER_IN * 0.3;
  const aimBlocked = pathBlocked(input.cue, ghost, input.extras);
  const depart = departureDirection(info.v, info.u, spin.y, spin.x, speed);
  const stopsAtContact = !depart;
  let cuePath: Vec2[] = [ghost];
  let cueDistanceIn = 0;
  let scratches = false;
  let scratchPocketId: string | undefined;
  if (depart && !ghostOffTable && !overlapping) {
    const traced = traceCuePath(
      ghost,
      depart,
      cueRollIn(info.v, info.u, spin.y, speed),
      input.xIn,
      input.yIn,
      input.pockets,
      input.extras,
      spin.x,
    );
    cuePath = traced.points;
    cueDistanceIn = traced.distanceIn;
    scratches = traced.scratches;
    scratchPocketId = traced.scratchPocketId;
  }
  return {
    ghost,
    cutDeg: info.degrees,
    direction: info.direction,
    fraction: info.fraction,
    fractionLabel: info.fractionLabel,
    ghostOffTable,
    wrongSide,
    overlapping,
    cuePath,
    cueDistanceIn,
    scratches,
    scratchPocketId,
    stopsAtContact,
    aimBlocked,
  };
}

function scoreBank(path: BankPath): number {
  const travel = dist(path.object, path.contact) + dist(path.contact, path.pocket.aim);
  let score = 90 - Math.abs(path.intoRailDeg - 40) * 1.15 - travel * 0.12;
  if (path.aimBlocked || path.ballHit || path.wrongSide || path.overlapping) score -= 40;
  if (path.ghostOffTable) score -= 12;
  if (path.thin && path.cutDeg != null) score -= (path.cutDeg - BANK_THIN_CUT) * 1.4;
  if (path.slid) score -= 28;
  if (path.scratches) score -= 4;
  return score;
}

function hitsAnotherRailFirst(
  object: Vec2,
  dir: Vec2,
  contactDist: number,
  rail: RailLine,
  xIn: number,
  yIn: number,
): boolean {
  for (const other of rails(xIn, yIn, [])) {
    if (other.id === rail.id) continue;
    const denom = dot(dir, other.normal);
    if (Math.abs(denom) < 1e-8) continue;
    const t = -dot(sub(object, other.origin), other.normal) / denom;
    if (t > 0.2 && t < contactDist - 0.3) return true;
  }
  return false;
}

function crossesPocket(
  origin: Vec2,
  dir: Vec2,
  maxT: number,
  pockets: readonly Pocket[],
  ignoreId: string | null,
): boolean {
  for (const pocket of pockets) {
    if (pocket.id === ignoreId) continue;
    const t = rayWindowT(origin, dir, pocket.jawA, pocket.jawB, BALL_RADIUS_IN);
    if (t != null && t < maxT - 0.2) return true;
  }
  return false;
}

function segmentBallHit(a: Vec2, b: Vec2, balls: readonly Vec2[]): Vec2 | null {
  const ab = sub(b, a);
  const abLen2 = dot(ab, ab);
  if (abLen2 < 1e-8) return null;
  let hit: Vec2 | null = null;
  let nearest = Infinity;
  for (const ball of balls) {
    // The cue ball sits just behind the object. That is the shot, not a ball in the way.
    if (dist(ball, a) < BALL_DIAMETER_IN * 0.95) continue;
    if (pointSegmentDistance(ball, a, b) >= BALL_DIAMETER_IN - 0.08) continue;
    const along = dot(sub(ball, a), ab) / abLen2;
    if (along > 0.04 && along < 1.02 && along < nearest) {
      nearest = along;
      hit = ball;
    }
  }
  return hit;
}

function pathBlocked(a: Vec2, b: Vec2, balls: readonly Vec2[]): boolean {
  return segmentBallHit(a, b, balls) != null;
}

function correctedLeave(contact: Vec2, naturalOut: Vec2, inward: Vec2, offDeg: number, xIn: number, yIn: number): Vec2 {
  const dir = leaveDirection(naturalOut, inward, offDeg);
  const end = rayInsetExit(contact, dir, xIn, yIn);
  return end ?? add(contact, scale(dir, 36));
}

/** Outgoing direction `offDeg` from the cushion, on the same side of the rail as the natural leave. */
export function leaveDirection(naturalOut: Vec2, inwardNormal: Vec2, offDeg: number): Vec2 {
  const n = normalize(inwardNormal);
  const tangent = { x: -n.y, y: n.x };
  const along = dot(naturalOut, tangent) >= 0 ? tangent : scale(tangent, -1);
  const phi = (clampAngle(offDeg) * Math.PI) / 180;
  return normalize(add(scale(along, Math.cos(phi)), scale(n, Math.sin(phi))));
}

function rayInsetExit(origin: Vec2, dirIn: Vec2, xIn: number, yIn: number): Vec2 | null {
  const d = normalize(dirIn);
  if (len(d) < 0.5) return null;
  const minX = BALL_RADIUS_IN;
  const maxX = xIn - BALL_RADIUS_IN;
  const minY = BALL_RADIUS_IN;
  const maxY = yIn - BALL_RADIUS_IN;
  let best = Infinity;
  const consider = (t: number) => {
    if (t > 0.4 && t < best) best = t;
  };
  if (d.x < 0) consider((minX - origin.x) / d.x);
  if (d.x > 0) consider((maxX - origin.x) / d.x);
  if (d.y < 0) consider((minY - origin.y) / d.y);
  if (d.y > 0) consider((maxY - origin.y) / d.y);
  if (!Number.isFinite(best)) return null;
  return add(origin, scale(d, best));
}

function rails(xIn: number, yIn: number, pockets: readonly Pocket[]): RailLine[] {
  const r = BALL_RADIUS_IN;
  return [
    rail("near", "Near rail", "y", r, { x: 0, y: 1 }, [r, xIn - r], pockets, xIn, yIn),
    rail("right", "Right rail", "x", xIn - r, { x: -1, y: 0 }, [r, yIn - r], pockets, xIn, yIn),
    rail("far", "Far rail", "y", yIn - r, { x: 0, y: -1 }, [r, xIn - r], pockets, xIn, yIn),
    rail("left", "Left rail", "x", r, { x: 1, y: 0 }, [r, yIn - r], pockets, xIn, yIn),
  ];
}

function rail(
  id: RailId,
  name: string,
  axis: "x" | "y",
  at: number,
  normal: Vec2,
  span: [number, number],
  pockets: readonly Pocket[],
  xIn: number,
  yIn: number,
): RailLine {
  const cuts: [number, number][] = [];
  for (const pocket of pockets) {
    const jaws = [pocket.jawA, pocket.jawB];
    const onThis = jaws.filter((jaw) => jawOnRail(jaw, id, xIn, yIn));
    if (onThis.length === 0) continue;
    const alongs = onThis.map((jaw) => (axis === "x" ? jaw.y : jaw.x));
    if (pocket.kind === "side") {
      cuts.push([Math.min(...alongs), Math.max(...alongs)]);
    } else {
      const jawAt = alongs[0];
      if (jawAt < (span[0] + span[1]) / 2) cuts.push([span[0] - 2, jawAt]);
      else cuts.push([jawAt, span[1] + 2]);
    }
  }
  return {
    id,
    name,
    axis,
    at,
    normal,
    origin: axis === "x" ? { x: at, y: 0 } : { x: 0, y: at },
    segments: subtractIntervals(span, cuts),
  };
}

function railTouchesPocket(id: RailId, pocket: Pocket, xIn: number, yIn: number): boolean {
  return [pocket.jawA, pocket.jawB].some((jaw) => jawOnRail(jaw, id, xIn, yIn));
}

/** Pull a jaw contact out onto the nearest real cushion, when it is only a few inches off. */
function snapAlong(line: RailLine, along: number): number | null {
  let best: number | null = null;
  let bestD = 8;
  for (const [lo, hi] of line.segments) {
    if (hi - lo < 0.8) continue;
    const clamped = Math.max(lo + 0.2, Math.min(hi - 0.2, along));
    const gap = Math.abs(clamped - along);
    if (gap <= bestD) {
      bestD = gap;
      best = clamped;
    }
  }
  return best;
}

function jawOnRail(jaw: Vec2, id: RailId, xIn: number, yIn: number): boolean {
  if (id === "left") return jaw.x <= 0.05;
  if (id === "right") return jaw.x >= xIn - 0.05;
  if (id === "near") return jaw.y <= 0.05;
  return jaw.y >= yIn - 0.05;
}

function subtractIntervals(span: [number, number], cuts: [number, number][]): [number, number][] {
  let parts: [number, number][] = [span];
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = [];
    for (const [a, b] of parts) {
      if (c1 <= a || c0 >= b) {
        next.push([a, b]);
        continue;
      }
      if (c0 > a + 0.15) next.push([a, c0]);
      if (c1 < b - 0.15) next.push([c1, b]);
    }
    parts = next;
  }
  return parts.filter(([a, b]) => b - a > 0.8);
}

function inside(p: Vec2, xIn: number, yIn: number, margin: number): boolean {
  return p.x >= margin && p.y >= margin && p.x <= xIn - margin && p.y <= yIn - margin;
}

function clampCorrection(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return Math.max(-6, Math.min(6, deg));
}

function clampAngle(deg: number): number {
  return Math.max(2, Math.min(88, deg));
}
````

### shotline/src/engine/detect.ts

````ts
import { pointInQuad } from "./homography.ts";
import type { Vec2 } from "./vec.ts";

export type Raster = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type DetectedBall = {
  image: Vec2;
  r: number;
  score: number;
  cueLikely: boolean;
  luma: number;
};

/**
 * Best-effort ball finder. Gradient Hough circles, the same family of
 * detector as OpenCV's HoughCircles, limited to the calibrated table and to
 * the radius the homography predicts for a 2.25 in ball. It is easily fooled
 * by pockets, prints, and glare, so every result is meant to be dragged.
 */
export function detectBalls(raster: Raster, quad: readonly Vec2[], radiusPx: number): DetectedBall[] {
  const radius = Math.max(5, Math.min(radiusPx, 90));
  const targetR = 12;
  const scale = Math.max(0.18, Math.min(1, targetR / radius));
  const w = Math.max(24, Math.round(raster.width * scale));
  const h = Math.max(24, Math.round(raster.height * scale));
  const gray = new Float32Array(w * h);
  const mask = new Uint8Array(w * h);

  for (let y = 0; y < h; y++) {
    const sy = Math.min(raster.height - 1, Math.round(y / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(raster.width - 1, Math.round(x / scale));
      const i = (sy * raster.width + sx) * 4;
      const r = raster.data[i];
      const g = raster.data[i + 1];
      const b = raster.data[i + 2];
      gray[y * w + x] = 0.299 * r + 0.587 * g + 0.114 * b;
      mask[y * w + x] = pointInQuad({ x: sx, y: sy }, quad) ? 1 : 0;
    }
  }

  const blurred = boxBlur(gray, w, h);
  const rScaled = Math.max(4, radius * scale);
  const radii = uniqueInts([rScaled * 0.88, rScaled, rScaled * 1.12].map((r) => Math.max(3, Math.round(r))));
  const acc = new Float32Array(w * h);
  const edge = Math.max(radii[radii.length - 1] + 2, 6);

  for (let y = edge; y < h - edge; y++) {
    for (let x = edge; x < w - edge; x++) {
      if (!mask[y * w + x]) continue;
      const s = sobel(blurred, w, x, y);
      const mag = Math.hypot(s.gx, s.gy);
      if (mag < 22) continue;
      const inv = 1 / mag;
      const nx = s.gx * inv;
      const ny = s.gy * inv;
      for (const r of radii) {
        vote(acc, w, h, x + nx * r, y + ny * r, mag);
        vote(acc, w, h, x - nx * r, y - ny * r, mag);
      }
    }
  }

  const smooth = boxBlur(acc, w, h);
  const peaks: { x: number; y: number; score: number }[] = [];
  let maxScore = 0;
  for (let i = 0; i < smooth.length; i++) if (smooth[i] > maxScore) maxScore = smooth[i];
  const floor = Math.max(28, maxScore * 0.38);
  const nms = Math.max(4, Math.round(rScaled * 0.7));

  for (let y = edge; y < h - edge; y++) {
    for (let x = edge; x < w - edge; x++) {
      const score = smooth[y * w + x];
      if (score < floor || !mask[y * w + x]) continue;
      let local = true;
      for (let yy = y - 1; yy <= y + 1 && local; yy++) {
        for (let xx = x - 1; xx <= x + 1; xx++) {
          if (xx === x && yy === y) continue;
          if (smooth[yy * w + xx] > score) local = false;
        }
      }
      if (!local) continue;
      peaks.push({ x, y, score });
    }
  }
  peaks.sort((a, b) => b.score - a.score);

  const kept: { x: number; y: number; score: number }[] = [];
  for (const peak of peaks) {
    if (kept.some((k) => (k.x - peak.x) ** 2 + (k.y - peak.y) ** 2 < nms * nms)) continue;
    kept.push(peak);
    if (kept.length === 8) break;
  }

  return kept.map((peak) => {
    const ix = peak.x / scale;
    const iy = peak.y / scale;
    const color = sampleDisc(raster, ix, iy, radius * 0.55);
    return {
      image: { x: ix, y: iy },
      r: radius,
      score: peak.score,
      cueLikely: color.luma > 165 && color.sat < 0.28,
      luma: color.luma,
    };
  });
}

function sobel(src: Float32Array, w: number, x: number, y: number): { gx: number; gy: number } {
  const i = (yy: number, xx: number) => src[yy * w + xx];
  const gx =
    -i(y - 1, x - 1) +
    i(y - 1, x + 1) +
    -2 * i(y, x - 1) +
    2 * i(y, x + 1) +
    -i(y + 1, x - 1) +
    i(y + 1, x + 1);
  const gy =
    -i(y - 1, x - 1) -
    2 * i(y - 1, x) -
    i(y - 1, x + 1) +
    i(y + 1, x - 1) +
    2 * i(y + 1, x) +
    i(y + 1, x + 1);
  return { gx, gy };
}

function vote(acc: Float32Array, w: number, h: number, x: number, y: number, weight: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  if (x0 < 1 || y0 < 1 || x0 + 1 >= w || y0 + 1 >= h) return;
  const fx = x - x0;
  const fy = y - y0;
  acc[y0 * w + x0] += weight * (1 - fx) * (1 - fy);
  acc[y0 * w + x0 + 1] += weight * fx * (1 - fy);
  acc[(y0 + 1) * w + x0] += weight * (1 - fx) * fy;
  acc[(y0 + 1) * w + x0 + 1] += weight * fx * fy;
}

function boxBlur(src: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          sum += src[yy * w + xx];
          n++;
        }
      }
      out[y * w + x] = sum / n;
    }
  }
  return out;
}

/**
 * Balls on blue cloth: clusters of pixels that are not the cloth.
 * Pockets and the wood stay out because the search is inside the quad,
 * inset by about a ball, and clusters have to be about one ball across.
 */
export function detectColorBalls(raster: Raster, quad: readonly Vec2[], radiusPx: number): DetectedBall[] {
  const radius = Math.max(6, radiusPx);
  const step = Math.max(2, Math.round(radius / 5));
  const samples: { x: number; y: number; luma: number; sat: number }[] = [];
  for (let y = 0; y < raster.height; y += step) {
    for (let x = 0; x < raster.width; x += step) {
      if (!pointInQuad({ x, y }, quad)) continue;
      const i = (y * raster.width + x) * 4;
      const r = raster.data[i];
      const g = raster.data[i + 1];
      const b = raster.data[i + 2];
      const cloth = b > 130 && b > r + 30 && b > g + 8 && g > 60 && r < 140;
      if (cloth) continue;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max < 1 ? 0 : (max - min) / max;
      const ballish = (luma > 165 && sat < 0.4) || luma < 90 || sat > 0.28;
      if (!ballish) continue;
      samples.push({ x, y, luma, sat });
    }
  }
  const cell = Math.max(8, Math.round(radius * 0.8));
  const used = new Set<number>();
  const clusters: { x: number; y: number; n: number; luma: number }[] = [];
  for (let i = 0; i < samples.length; i++) {
    if (used.has(i)) continue;
    const group = [samples[i]];
    used.add(i);
    for (let j = i + 1; j < samples.length; j++) {
      if (used.has(j)) continue;
      const dx = samples[j].x - samples[i].x;
      const dy = samples[j].y - samples[i].y;
      if (dx * dx + dy * dy <= cell * cell) {
        used.add(j);
        group.push(samples[j]);
      }
    }
    if (group.length < 4) continue;
    const x = group.reduce((sum, p) => sum + p.x, 0) / group.length;
    const y = group.reduce((sum, p) => sum + p.y, 0) / group.length;
    const luma = group.reduce((sum, p) => sum + p.luma, 0) / group.length;
    // Drop clusters that touch the quad edge. Those are pockets and rails.
    const edge = radius * 0.7;
    const inset = quad.every(() => true);
    if (!inset) continue;
    if (group.some((p) => !pointInQuad(p, quad))) continue;
    const nearEdge = !quadInset(quad, { x, y }, edge);
    if (nearEdge) continue;
    clusters.push({ x, y, n: group.length, luma });
  }
  clusters.sort((a, b) => b.n - a.n);
  return clusters.slice(0, 8).map((cluster) => ({
    image: { x: cluster.x, y: cluster.y },
    r: radius,
    score: cluster.n,
    cueLikely: cluster.luma > 165,
    luma: cluster.luma,
  }));
}

/** True when the point is at least `margin` pixels inside the quad. */
function quadInset(quad: readonly Vec2[], point: Vec2, margin: number): boolean {
  if (quad.length !== 4) return false;
  const shrunk = quad.map((corner, index) => {
    const prev = quad[(index + 3) % 4];
    const next = quad[(index + 1) % 4];
    const inward = {
      x: (prev.x + next.x) / 2 - corner.x,
      y: (prev.y + next.y) / 2 - corner.y,
    };
    const len = Math.hypot(inward.x, inward.y) || 1;
    return { x: corner.x + (inward.x / len) * margin, y: corner.y + (inward.y / len) * margin };
  });
  return pointInQuad(point, shrunk);
}

function sampleDisc(raster: Raster, cx: number, cy: number, rad: number): { luma: number; sat: number } {
  let n = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  const r0 = Math.max(1, Math.round(rad));
  const x1 = Math.max(0, Math.floor(cx - r0));
  const x2 = Math.min(raster.width - 1, Math.ceil(cx + r0));
  const y1 = Math.max(0, Math.floor(cy - r0));
  const y2 = Math.min(raster.height - 1, Math.ceil(cy + r0));
  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r0 * r0) continue;
      const i = (y * raster.width + x) * 4;
      rSum += raster.data[i];
      gSum += raster.data[i + 1];
      bSum += raster.data[i + 2];
      n++;
    }
  }
  if (!n) return { luma: 0, sat: 1 };
  const r = rSum / n;
  const g = gSum / n;
  const b = bSum / n;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max < 1 ? 0 : (max - min) / max;
  return { luma, sat };
}

function uniqueInts(values: number[]): number[] {
  return [...new Set(values)];
}
````

### shotline/src/engine/format.ts

````ts
import type { ShotRead } from "./shot.ts";

export function cutHeadline(shot: ShotRead): { deg: string; rest: string; frac: string } {
  if (shot.direction === "straight" || shot.cutDeg < 0.75) {
    return { deg: "0°", rest: "straight in", frac: "full ball" };
  }
  const rounded = shot.cutDeg < 10 ? shot.cutDeg.toFixed(1) : String(Math.round(shot.cutDeg));
  const frac =
    shot.fractionLabel === "thin"
      ? "thin hit"
      : shot.fractionLabel === "full"
        ? "full ball"
        : `${shot.fractionLabel} ball`;
  return { deg: `${rounded}°`, rest: `cut to the ${shot.direction}`, frac };
}

export function toleranceText(deg: number): string {
  if (!Number.isFinite(deg) || deg <= 0.02) return "almost no window";
  if (deg >= 8) return "a wide window, ±8° or more";
  const text = deg < 1 ? deg.toFixed(2) : deg.toFixed(1);
  return `aim within ±${text}°`;
}

export function outcomeCopy(shot: ShotRead): { text: string; tone: "ok" | "bad" | "warn" } {
  if (shot.overlapping) return { text: "Balls are overlapping", tone: "bad" };
  if (shot.wrongSide) return { text: "Cue ball is on the wrong side", tone: "bad" };
  if (shot.blocked?.phase === "aim") return { text: "A ball blocks the aim line", tone: "bad" };
  if (shot.blocked?.phase === "object") return { text: "A ball blocks the pocket", tone: "bad" };
  if (!shot.enters) {
    const extra =
      Number.isFinite(shot.missIn) && shot.missIn < 40 ? ` · off by ${shot.missIn.toFixed(1)} in` : "";
    return { text: `Misses the pocket${extra}`, tone: "bad" };
  }
  if (shot.scratches) return { text: "Cue ball scratches!", tone: "bad" };
  if (shot.blocked?.phase === "cue") {
    const cm = Math.round(shot.cueDistanceIn * 2.54);
    return { text: `Cue ball hits another ball at ${cm} cm`, tone: "warn" };
  }
  if (shot.stopsAtContact) return { text: "Cue ball stops at contact", tone: "ok" };
  const cm = Math.round(shot.cueDistanceIn * 2.54);
  return { text: `Cue ball ends ${cm} cm from contact`, tone: "ok" };
}

export function objectLegend(shot: ShotRead): string {
  if (shot.blocked?.phase === "aim" || shot.blocked?.phase === "object") return "Path is blocked";
  if (!shot.enters || shot.wrongSide || shot.overlapping) return "Ball misses";
  return "Ball goes in";
}

export function difficultyLine(shot: ShotRead): string {
  if (shot.overlapping || shot.wrongSide) return "Not a shot";
  if (shot.blocked?.phase === "aim" || shot.blocked?.phase === "object") return "Blocked";
  if (!shot.enters) return "Miss";
  return `${shot.difficulty} · ${toleranceText(shot.toleranceDeg)}`;
}
````

### shotline/src/engine/homography.ts

````ts
import { cross, sub, type Vec2 } from "./vec.ts";

/** Row-major 3×3 matrix. */
export type Mat3 = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/**
 * Homography mapping src → dst, solved by a normalized direct linear
 * transform. Four point pairs. Straight lines stay straight, which is what
 * lets a table-space aim line draw correctly over a phone photo.
 */
export function computeHomography(src: readonly Vec2[], dst: readonly Vec2[]): Mat3 {
  if (src.length !== 4 || dst.length !== 4) {
    throw new Error("A homography needs four point pairs");
  }
  const ns = normalizePointSet(src);
  const nd = normalizePointSet(dst);
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const x = ns.pts[i].x;
    const y = ns.pts[i].y;
    const X = nd.pts[i].x;
    const Y = nd.pts[i].y;
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y, -X]);
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y, -Y]);
  }
  const h = smallestEigenvector(ata(A));
  const Hn = h as Mat3;
  return mul3(mul3(invert3(nd.T), Hn), ns.T);
}

export function applyH(H: Mat3, p: Vec2): Vec2 {
  const x = H[0] * p.x + H[1] * p.y + H[2];
  const y = H[3] * p.x + H[4] * p.y + H[5];
  const w = H[6] * p.x + H[7] * p.y + H[8];
  if (Math.abs(w) < 1e-10) return { x: Number.NaN, y: Number.NaN };
  return { x: x / w, y: y / w };
}

export function calibrationHomography(
  imageCorners: readonly Vec2[],
  xIn: number,
  yIn: number,
): { toImage: Mat3; toTable: Mat3 } {
  const table: Vec2[] = [
    { x: 0, y: 0 },
    { x: xIn, y: 0 },
    { x: xIn, y: yIn },
    { x: 0, y: yIn },
  ];
  return {
    toImage: computeHomography(table, imageCorners),
    toTable: computeHomography(imageCorners, table),
  };
}

export function isConvexQuad(pts: readonly Vec2[], minArea = 1e-3): boolean {
  if (pts.length !== 4) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    const cr = cross(sub(b, a), sub(c, b));
    if (Math.abs(cr) < 1e-6) return false;
    const s = Math.sign(cr);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return quadArea(pts) >= minArea;
}

export function pointInQuad(p: Vec2, quad: readonly Vec2[]): boolean {
  if (quad.length !== 4) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const cr = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(cr) < 1e-7) continue;
    const s = Math.sign(cr);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function quadArea(pts: readonly Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

function normalizePointSet(pts: readonly Vec2[]): { pts: Vec2[]; T: Mat3 } {
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p.x;
    my += p.y;
  }
  mx /= pts.length;
  my /= pts.length;
  let mean = 0;
  for (const p of pts) mean += Math.hypot(p.x - mx, p.y - my);
  mean /= pts.length;
  const s = mean < 1e-9 ? 1 : Math.SQRT2 / mean;
  const T: Mat3 = [s, 0, -s * mx, 0, s, -s * my, 0, 0, 1];
  return {
    T,
    pts: pts.map((p) => ({ x: (p.x - mx) * s, y: (p.y - my) * s })),
  };
}

function ata(A: number[][]): number[][] {
  const n = A[0].length;
  const S = Array.from({ length: n }, () => Array.from({ length: n }, () => 0));
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let sum = 0;
      for (let k = 0; k < A.length; k++) sum += A[k][i] * A[k][j];
      S[i][j] = sum;
      S[j][i] = sum;
    }
  }
  return S;
}

/** Inverse iteration on AᵀA. The smallest eigenvector is the homography's null space. */
function smallestEigenvector(matrix: number[][]): number[] {
  const n = matrix.length;
  let x = Array.from({ length: n }, () => 1 / Math.sqrt(n));
  const ridge = 1e-12;
  for (let iter = 0; iter < 10; iter++) {
    const shifted = matrix.map((row, i) => row.map((v, j) => v + (i === j ? ridge : 0)));
    const y = solveLinear(shifted, x);
    if (!y) break;
    const norm = Math.hypot(...y);
    if (norm < 1e-18) break;
    x = y.map((v) => v / norm);
  }
  return x;
}

function solveLinear(matrix: number[][], b: number[]): number[] | null {
  const n = matrix.length;
  const rows = matrix.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(rows[r][col]) > Math.abs(rows[piv][col])) piv = r;
    }
    if (Math.abs(rows[piv][col]) < 1e-18) return null;
    [rows[col], rows[piv]] = [rows[piv], rows[col]];
    const div = rows[col][col];
    for (let c = col; c <= n; c++) rows[col][c] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = rows[r][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) rows[r][c] -= factor * rows[col][c];
    }
  }
  return rows.map((row) => row[n]);
}

export function invert3(M: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = M;
  const c00 = e * i - f * h;
  const c01 = f * g - d * i;
  const c02 = d * h - e * g;
  const c10 = c * h - b * i;
  const c11 = a * i - c * g;
  const c12 = b * g - a * h;
  const c20 = b * f - c * e;
  const c21 = c * d - a * f;
  const c22 = a * e - b * d;
  const det = a * c00 + b * c01 + c * c02;
  if (Math.abs(det) < 1e-18) throw new Error("Singular homography");
  const s = 1 / det;
  return [
    c00 * s,
    c10 * s,
    c20 * s,
    c01 * s,
    c11 * s,
    c21 * s,
    c02 * s,
    c12 * s,
    c22 * s,
  ];
}

export function mul3(A: Mat3, B: Mat3): Mat3 {
  const o = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      o[r * 3 + c] =
        A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
    }
  }
  return o as Mat3;
}
````

### shotline/src/engine/kick.ts

````ts
import {
  angleFromRail,
  diamondCount,
  diamondLabel,
  leaveDirection,
  RAIL_NAME,
  type RailId,
} from "./bank.ts";
import { rayWindowT } from "./shot.ts";
import { BALL_DIAMETER_IN, BALL_RADIUS_IN, type Pocket } from "./table.ts";
import {
  add,
  closestPointOnSegment,
  dist,
  dot,
  len,
  normalize,
  scale,
  sub,
  type Vec2,
} from "./vec.ts";

/** How many rails a solved kick may use. Tracing supports the same cap. */
export const KICK_RAIL_MAX = 10;

export type KickRails = "any" | "7+" | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type KickHit = {
  index: number;
  rail: RailId;
  railName: string;
  contact: Vec2;
  intoDeg: number;
  offDeg: number;
  diamonds: number;
  diamondText: string;
  outDir: Vec2;
};

export type KickMark = {
  kind: "pocket" | "ball";
  at: Vec2;
  name: string;
  /** Rails already bounced when the path reaches this. */
  afterRail: number;
};

export type KickPath = {
  hits: KickHit[];
  points: Vec2[];
  end: Vec2;
  /** Inches between the path and the end spot. 0 means it runs through the spot. */
  missIn: number;
  /** Rails bounced before the path reaches the end spot. */
  rails: number;
  marks: KickMark[];
  manual: boolean;
};

export type KickTable = {
  start: Vec2;
  end: Vec2 | null;
  xIn: number;
  yIn: number;
  pockets: readonly Pocket[];
  balls: readonly Vec2[];
  ignoreBalls: boolean;
  correctionDeg: number;
};

type RailHit = { rail: RailId; t: number; contact: Vec2; normal: Vec2 };

function boxOf(xIn: number, yIn: number) {
  const r = BALL_RADIUS_IN;
  return { minX: r, maxX: xIn - r, minY: r, maxY: yIn - r, w: Math.max(1, xIn - 2 * r), h: Math.max(1, yIn - 2 * r) };
}

function clampAlong(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

export function railNormal(rail: RailId): Vec2 {
  if (rail === "near") return { x: 0, y: 1 };
  if (rail === "far") return { x: 0, y: -1 };
  if (rail === "left") return { x: 1, y: 0 };
  return { x: -1, y: 0 };
}

/** Ball-center contact on the inset cushion. `along` is x on the end rails and y on the side rails. */
export function railContact(rail: RailId, along: number, xIn: number, yIn: number): Vec2 {
  const box = boxOf(xIn, yIn);
  if (rail === "near") return { x: clampAlong(along, box.minX, box.maxX), y: box.minY };
  if (rail === "far") return { x: clampAlong(along, box.minX, box.maxX), y: box.maxY };
  if (rail === "left") return { x: box.minX, y: clampAlong(along, box.minY, box.maxY) };
  return { x: box.maxX, y: clampAlong(along, box.minY, box.maxY) };
}

export function nearestRail(
  table: Vec2,
  xIn: number,
  yIn: number,
): { rail: RailId; along: number; distance: number; contact: Vec2 } {
  const box = boxOf(xIn, yIn);
  const options: { rail: RailId; along: number; line: number; at: number }[] = [
    { rail: "near", along: clampAlong(table.x, box.minX, box.maxX), line: box.minY, at: table.y },
    { rail: "far", along: clampAlong(table.x, box.minX, box.maxX), line: box.maxY, at: table.y },
    { rail: "left", along: clampAlong(table.y, box.minY, box.maxY), line: box.minX, at: table.x },
    { rail: "right", along: clampAlong(table.y, box.minY, box.maxY), line: box.maxX, at: table.x },
  ];
  let best = options[0];
  let bestD = Math.abs(options[0].at - options[0].line);
  for (const option of options.slice(1)) {
    const gap = Math.abs(option.at - option.line);
    if (gap < bestD) {
      best = option;
      bestD = gap;
    }
  }
  return {
    rail: best.rail,
    along: best.along,
    distance: bestD,
    contact: railContact(best.rail, best.along, xIn, yIn),
  };
}

/** A pocket chosen on the mini map, pulled onto the cloth so a kick can end in the mouth. */
export function pocketEndPoint(pocket: Pocket, xIn: number, yIn: number): Vec2 {
  const box = boxOf(xIn, yIn);
  return {
    x: clampAlong(pocket.aim.x, box.minX, box.maxX),
    y: clampAlong(pocket.aim.y, box.minY, box.maxY),
  };
}

function nextCushion(origin: Vec2, dirIn: Vec2, xIn: number, yIn: number, skip: RailId | null): RailHit | null {
  const d = normalize(dirIn);
  if (len(d) < 0.5) return null;
  const box = boxOf(xIn, yIn);
  const found: RailHit[] = [];
  const push = (rail: RailId, t: number, normal: Vec2) => {
    if (rail === skip || !(t > 0.05) || !Number.isFinite(t)) return;
    found.push({ rail, t, contact: add(origin, scale(d, t)), normal });
  };
  if (d.x < 0) push("left", (box.minX - origin.x) / d.x, railNormal("left"));
  if (d.x > 0) push("right", (box.maxX - origin.x) / d.x, railNormal("right"));
  if (d.y < 0) push("near", (box.minY - origin.y) / d.y, railNormal("near"));
  if (d.y > 0) push("far", (box.maxY - origin.y) / d.y, railNormal("far"));
  found.sort((a, b) => a.t - b.t);
  return found[0] ?? null;
}

function bounce(dir: Vec2, normal: Vec2): Vec2 {
  const n = normalize(normal);
  return normalize(sub(dir, scale(n, 2 * dot(dir, n))));
}

function imageCoord(v: number, k: number, size: number): number {
  if (k >= 0) return k % 2 === 0 ? k * size + v : (k + 1) * size - v;
  const a = -k;
  return a % 2 === 0 ? -a * size + v : -(a - 1) * size - v;
}

function makeHit(index: number, hit: RailHit, inDir: Vec2, correction: number, xIn: number, yIn: number): KickHit {
  const into = angleFromRail(inDir, hit.normal);
  let out = bounce(inDir, hit.normal);
  let off = angleFromRail(out, hit.normal);
  if (Math.abs(correction) >= 0.2) {
    off = Math.max(2, Math.min(88, into - correction));
    out = leaveDirection(out, hit.normal, off);
  }
  const diamonds = diamondCount(hit.rail, hit.contact, xIn, yIn);
  return {
    index,
    rail: hit.rail,
    railName: RAIL_NAME[hit.rail],
    contact: hit.contact,
    intoDeg: into,
    offDeg: off,
    diamonds,
    diamondText: diamondLabel(hit.rail, diamonds),
    outDir: out,
  };
}

function legMarks(
  origin: Vec2,
  dir: Vec2,
  maxT: number,
  table: KickTable,
  afterRail: number,
): KickMark[] {
  const found: KickMark[] = [];
  const d = normalize(dir);
  for (const pocket of table.pockets) {
    const t = rayWindowT(origin, d, pocket.jawA, pocket.jawB, BALL_RADIUS_IN * 0.35);
    if (t != null && t > 0.15 && t < maxT - 0.12) {
      found.push({
        kind: "pocket",
        at: add(origin, scale(d, t)),
        name: pocket.name,
        afterRail,
      });
    }
  }
  if (!table.ignoreBalls) {
    for (const ball of table.balls) {
      if (dist(ball, table.start) < BALL_DIAMETER_IN * 0.85) continue;
      if (dist(ball, origin) < BALL_DIAMETER_IN * 0.85) continue;
      const along = dot(sub(ball, origin), d);
      if (along < 0.35 || along > maxT - 0.12) continue;
      const at = add(origin, scale(d, along));
      if (dist(at, ball) <= BALL_DIAMETER_IN * 0.92) {
        found.push({ kind: "ball", at, name: "a ball", afterRail });
      }
    }
  }
  return found;
}

function traceFrom(table: KickTable, origin: Vec2, dir: Vec2, skip: RailId | null, limit: number): { hits: KickHit[]; marks: KickMark[] } {
  const max = Math.max(0, Math.min(KICK_RAIL_MAX, limit));
  let pos = origin;
  let d = normalize(dir);
  let ignored = skip;
  const hits: KickHit[] = [];
  const marks: KickMark[] = [];
  for (let i = 0; i < max; i++) {
    const hit = nextCushion(pos, d, table.xIn, table.yIn, ignored);
    if (!hit) break;
    marks.push(...legMarks(pos, d, hit.t, table, hits.length));
    const made = makeHit(hits.length + 1, hit, d, table.correctionDeg, table.xIn, table.yIn);
    hits.push(made);
    pos = hit.contact;
    d = made.outDir;
    ignored = hit.rail;
  }
  return { hits, marks };
}

/** Mirror path from a direction, up to `limit` rails. */
export function traceDirection(table: KickTable, dir: Vec2, limit = KICK_RAIL_MAX): { hits: KickHit[]; marks: KickMark[] } {
  return traceFrom(table, table.start, dir, null, limit);
}

function assemble(table: KickTable, hits: KickHit[], marks: KickMark[], manual: boolean): KickPath {
  const poly: Vec2[] = [table.start, ...hits.map((hit) => hit.contact)];
  if (hits.length > 0) {
    const last = hits[hits.length - 1];
    const next = nextCushion(last.contact, last.outDir, table.xIn, table.yIn, last.rail);
    const reach = next ? Math.max(0.2, next.t - 0.04) : Math.hypot(table.xIn, table.yIn);
    poly.push(add(last.contact, scale(normalize(last.outDir), reach)));
  }
  const end = table.end;
  if (!end || poly.length < 2) {
    const points = poly.length > 1 ? poly : [table.start];
    return {
      hits,
      points,
      end: points[points.length - 1],
      missIn: end ? dist(points[points.length - 1], end) : Number.NaN,
      rails: hits.length,
      marks,
      manual,
    };
  }
  let best = { dist: Infinity, at: table.start, seg: 0 };
  for (let i = 0; i < poly.length - 1; i++) {
    const at = closestPointOnSegment(end, poly[i], poly[i + 1]);
    const gap = dist(at, end);
    if (gap < best.dist - 1e-6) best = { dist: gap, at, seg: i };
  }
  const points = poly.slice(0, best.seg + 1);
  points.push(best.dist < 0.55 ? end : best.at);
  const kept = marks.filter((mark) => {
    if (mark.afterRail < best.seg) return true;
    if (mark.afterRail !== best.seg) return false;
    const legStart = poly[mark.afterRail] ?? table.start;
    return dist(legStart, mark.at) <= dist(legStart, best.at) + 0.3;
  });
  return {
    hits: hits.slice(0, best.seg),
    points,
    end: points[points.length - 1],
    missIn: best.dist,
    rails: best.seg,
    marks: kept,
    manual,
  };
}

/** Dragged first-rail contact. The line follows that point, then keeps bouncing. */
export function kickFromContact(table: KickTable, rail: RailId, along: number): KickPath | null {
  const contact = railContact(rail, along, table.xIn, table.yIn);
  const travel = sub(contact, table.start);
  if (len(travel) < 0.45) return null;
  const inDir = normalize(travel);
  const firstHit: RailHit = { rail, t: len(travel), contact, normal: railNormal(rail) };
  const first = makeHit(1, firstHit, inDir, table.correctionDeg, table.xIn, table.yIn);
  const marks = legMarks(table.start, inDir, len(travel), table, 0);
  const rest = traceFrom(table, contact, first.outDir, rail, KICK_RAIL_MAX - 1);
  const hits = [first, ...rest.hits.map((hit, index) => ({ ...hit, index: index + 2 }))];
  return assemble(table, hits, [...marks, ...rest.marks], true);
}

function shortestLeg(path: KickPath): number {
  let min = Infinity;
  for (let i = 1; i < path.points.length; i++) min = Math.min(min, dist(path.points[i - 1], path.points[i]));
  return Number.isFinite(min) ? min : 0;
}

function railCounts(rails: KickRails): number[] {
  if (rails === "any") return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  if (rails === "7+") return [7, 8, 9, 10];
  const n = Math.max(1, Math.min(KICK_RAIL_MAX, rails));
  return [n];
}

/**
 * First-rail contacts that send `start` through `end` after exactly N mirror rails.
 * Lowest rail counts come first. The closest miss is kept when nothing passes through.
 */
export function solveKick(table: KickTable, rails: KickRails): KickPath[] {
  if (!table.end) return [];
  const box = boxOf(table.xIn, table.yIn);
  const startI = { x: table.start.x - BALL_RADIUS_IN, y: table.start.y - BALL_RADIUS_IN };
  const endI = { x: table.end.x - BALL_RADIUS_IN, y: table.end.y - BALL_RADIUS_IN };
  const found: KickPath[] = [];
  for (const n of railCounts(rails)) {
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        if (Math.abs(i) + Math.abs(j) !== n) continue;
        const image = { x: imageCoord(endI.x, i, box.w), y: imageCoord(endI.y, j, box.h) };
        const dir = normalize(sub(image, startI));
        if (len(dir) < 0.5) continue;
        const traced = traceFrom(table, table.start, dir, null, n);
        if (traced.hits.length !== n) continue;
        const path = assemble(table, traced.hits, traced.marks, false);
        if (path.rails !== n) continue;
        if (path.missIn > 8) continue;
        found.push(path);
      }
    }
  }
  found.sort((a, b) => a.rails - b.rails || shortestLeg(b) - shortestLeg(a) || a.missIn - b.missIn);
  const deduped: KickPath[] = [];
  for (const path of found) {
    const first = path.hits[0];
    if (!first) continue;
    const duplicate = deduped.some((other) => {
      const hit = other.hits[0];
      return hit != null && hit.rail === first.rail && other.rails === path.rails && dist(hit.contact, first.contact) < 1.25;
    });
    if (!duplicate) deduped.push(path);
  }
  const through = deduped.filter((path) => path.missIn <= 2.25);
  const ranked = (through.length > 0 ? through : deduped.slice(0, 1)).slice(0, 8);
  const shown = table.ignoreBalls ? ranked : ranked.filter((path) => !path.marks.some((mark) => mark.kind === "ball"));
  if (Math.abs(table.correctionDeg) < 0.2) return shown;
  return shown.map((path) => {
    const first = path.hits[0];
    if (!first) return path;
    const along = first.rail === "left" || first.rail === "right" ? first.contact.y : first.contact.x;
    const bent = kickFromContact(table, first.rail, along);
    return bent ? { ...bent, manual: false } : path;
  });
}
````

### shotline/src/engine/labels.ts

````ts
import type { Vec2 } from "./vec.ts";

/** Top-left of a label box that stays on screen and off the balls, pockets, and ghost. */
export function chooseLabelSpot(
  anchor: Vec2,
  avoid: readonly Vec2[],
  viewW: number,
  viewH: number,
  boxW = 168,
  boxH = 54,
): Vec2 {
  const spots = [
    { x: anchor.x + 18, y: anchor.y - boxH - 10 },
    { x: anchor.x - boxW - 14, y: anchor.y - boxH - 10 },
    { x: anchor.x + 18, y: anchor.y + 22 },
    { x: anchor.x - boxW - 14, y: anchor.y + 22 },
    { x: 10, y: 68 },
    { x: viewW - boxW - 10, y: 68 },
    { x: 10, y: viewH * 0.42 },
    { x: viewW - boxW - 10, y: viewH * 0.42 },
  ];
  let best = { x: 10, y: 68 };
  let bestScore = -Infinity;
  for (const spot of spots) {
    const x = Math.max(8, Math.min(viewW - boxW - 8, spot.x));
    const y = Math.max(60, Math.min(viewH - boxH - 8, spot.y));
    let clearance = 240;
    for (const point of avoid) {
      const dx = Math.max(x - point.x, 0, point.x - (x + boxW));
      const dy = Math.max(y - point.y, 0, point.y - (y + boxH));
      clearance = Math.min(clearance, Math.hypot(dx, dy));
    }
    const travel = Math.hypot(x + boxW / 2 - anchor.x, y + boxH / 2 - anchor.y);
    const score = clearance * 3 - travel * 0.2;
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  return best;
}
````

### shotline/src/engine/map.ts

````ts
import type { Vec2 } from "./vec.ts";

export type MapDot = { id: string; name: string; x: number; y: number };

/**
 * Pocket dots in the same shape as the calibrated table on screen.
 * x and y are 0–1 in the corner bounding box, y down, matching the photo.
 * Each dot keeps the pocket id the rest of the app already aims at.
 */
export function pocketMap(
  corners: readonly Vec2[],
  points: readonly { id: string; name: string; at: Vec2 }[],
): { quad: Vec2[]; dots: MapDot[]; aspect: number } | null {
  if (corners.length !== 4) return null;
  if (corners.some((corner) => !Number.isFinite(corner.x) || !Number.isFinite(corner.y))) return null;
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const pad = 0.12;
  const norm = (point: Vec2) => ({
    x: pad + (1 - 2 * pad) * ((point.x - minX) / spanX),
    y: pad + (1 - 2 * pad) * ((point.y - minY) / spanY),
  });
  const dots: MapDot[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.at.x) || !Number.isFinite(point.at.y)) continue;
    const at = norm(point.at);
    dots.push({ id: point.id, name: point.name, x: at.x, y: at.y });
  }
  return {
    quad: corners.map(norm),
    dots,
    aspect: spanX / spanY,
  };
}
````

### shotline/src/engine/orient.ts

````ts
import { isConvexQuad } from "./homography.ts";
import { dist, type Vec2 } from "./vec.ts";
import { TABLE_SPECS, type TableSizeId } from "./table.ts";

/**
 * Which way the first corner edge (corner 0 → corner 1) runs on a 2:1 table.
 * "long" means that edge is a long rail, so the side pockets belong on it
 * and on the opposite rail. Decided from the corner picture, not from how
 * the phone is held.
 *
 * The close edge of a pair looks longer than the far edge of the same rail.
 * A harmonic mean of each opposite pair takes that stretch back out, and the
 * larger mean is the long rail.
 */
export function firstEdgeIsLong(corners: readonly Vec2[]): boolean {
  if (corners.length !== 4) return false;
  const [a, b, c, d] = corners;
  const across = harmonic(dist(a, b), dist(d, c));
  const depth = harmonic(dist(a, d), dist(b, c));
  return across > depth;
}

/** Inches for the calibrated quad. The long side of the 2:1 cloth follows the long rails in the picture. */
export function tableInches(size: TableSizeId, corners: readonly Vec2[]): { xIn: number; yIn: number } {
  const spec = TABLE_SPECS[size];
  if (firstEdgeIsLong(corners)) return { xIn: spec.lengthIn, yIn: spec.widthIn };
  return { xIn: spec.widthIn, yIn: spec.lengthIn };
}

function harmonic(a: number, b: number): number {
  if (a <= 1e-6 || b <= 1e-6) return 0;
  return (2 * a * b) / (a + b);
}

/**
 * Empty string when four image corners can be a 2:1 table.
 * A crossed quad, a tiny quad, or a shape far from 2:1 is rejected.
 */
export function tableQuadIssue(corners: readonly Vec2[]): string {
  if (corners.length !== 4) return "";
  if (!isConvexQuad(corners, 80)) return "Those taps cross. Go around the four corners in order.";
  const [a, b, c, d] = corners;
  const edges = [dist(a, b), dist(b, c), dist(c, d), dist(d, a)];
  if (Math.min(...edges) < 28) return "Those corners are too close together.";
  const across = harmonic(dist(a, b), dist(d, c));
  const depth = harmonic(dist(a, d), dist(b, c));
  const short = Math.min(across, depth);
  const ratio = Math.max(across, depth) / Math.max(1, short);
  if (ratio < 1.2 || ratio > 4.5) return "That shape isn't a 2-to-1 table. Move the corners onto the pockets.";
  return "";
}
````

### shotline/src/engine/shot.ts

````ts
import { BALL_DIAMETER_IN, BALL_RADIUS_IN, type Pocket } from "./table.ts";
import {
  add,
  closestPointOnSegment,
  cross,
  dist,
  dot,
  len,
  normalize,
  pointSegmentDistance,
  rotate,
  scale,
  sub,
  type Vec2,
} from "./vec.ts";

export type Speed = "soft" | "medium" | "firm" | "hard";
export type Spin = { x: number; y: number };
export type CutDirection = "left" | "right" | "straight";
export type Difficulty = "Easy" | "Medium" | "Hard" | "Extreme";

export const SPEEDS: Speed[] = ["soft", "medium", "firm", "hard"];

/** Incoming ball speed, meters per second, before the balls touch. */
const SPEED_MPS: Record<Speed, number> = {
  soft: 1.2,
  medium: 1.8,
  firm: 2.35,
  hard: 2.9,
};

/** How much of the available spin bend a given speed actually shows. Slower shots grab the cloth longer. */
const BEND_SCALE: Record<Speed, number> = {
  soft: 1,
  medium: 0.7,
  firm: 0.46,
  hard: 0.28,
};

/** Rolling deceleration, m/s². A single number standing in for cloth. */
const DECEL_MPS2 = 0.55;

export type CutInfo = {
  degrees: number;
  direction: CutDirection;
  /** How much of the object ball is overlapped: 1 is full, 0 is a whisker. Equals 1 − sin(cut). */
  fraction: number;
  fractionLabel: string;
  /** Unit vector, cue center toward the ghost. */
  v: Vec2;
  /** Unit line of centers, ghost toward the object ball, which is the no-throw object direction. */
  u: Vec2;
};

export function ghostBall(object: Vec2, aim: Vec2, diameter = BALL_DIAMETER_IN): Vec2 {
  const u = normalize(sub(aim, object));
  return sub(object, scale(u, diameter));
}

export function ballFraction(cutDeg: number): number {
  const s = Math.sin((Math.min(Math.max(cutDeg, 0), 89.9) * Math.PI) / 180);
  return 1 - s;
}

export function fractionLabel(fraction: number): string {
  if (fraction < 0.12) return "thin";
  const levels = [
    { f: 1, label: "full" },
    { f: 0.75, label: "¾" },
    { f: 0.5, label: "½" },
    { f: 0.25, label: "¼" },
  ];
  let best = levels[0];
  let bestD = Infinity;
  for (const level of levels) {
    const d = Math.abs(level.f - fraction);
    if (d < bestD) {
      bestD = d;
      best = level;
    }
  }
  return best.label;
}

/**
 * Cut angle between the cue's incoming line (through the ghost) and the line
 * of centers. "To the right" means the object ball leaves to the shooter's right.
 */
export function cutInfo(cue: Vec2, object: Vec2, aim: Vec2): CutInfo {
  const toAim = sub(aim, object);
  const u = len(toAim) < 1e-6 ? { x: 1, y: 0 } : normalize(toAim);
  const ghost = ghostBall(object, aim);
  const toGhost = sub(ghost, cue);
  const v = len(toGhost) < 1e-5 ? u : normalize(toGhost);
  const cos = clamp01(dot(v, u));
  const degrees = (Math.acos(cos) * 180) / Math.PI;
  const side = cross(v, u);
  let direction: CutDirection = "straight";
  if (degrees >= 0.75) direction = side > 0 ? "left" : "right";
  const fraction = ballFraction(degrees);
  return { degrees, direction, fraction, fractionLabel: fractionLabel(fraction), v, u };
}

/**
 * Stun departure: equal balls, object ball at rest, no english and no follow.
 * The cue ball keeps only the velocity perpendicular to the line of centers,
 * which is the 90° tangent line. A full hit stops the cue ball, so this
 * returns null.
 */
export function stunDeparture(v: Vec2, u: Vec2): Vec2 | null {
  const tangent = sub(v, scale(u, dot(v, u)));
  if (len(tangent) < 1e-4) return null;
  return normalize(tangent);
}

/**
 * Follow (positive) rotates the departure off the tangent toward the object
 * ball. Draw (negative) rotates it the other way. Side english adds a smaller
 * extra twist. This is a coaching curve, not a full collision simulation.
 */
export function departureDirection(
  v: Vec2,
  u: Vec2,
  follow: number,
  side: number,
  speed: Speed,
): Vec2 | null {
  const tangent = stunDeparture(v, u);
  const f = clamp11(follow);
  const bend = f * 0.85 * BEND_SCALE[speed];
  let dir: Vec2;
  if (!tangent) {
    if (f > 0.08) dir = u;
    else if (f < -0.08) dir = scale(u, -1);
    else return null;
  } else {
    dir = normalize(add(scale(tangent, Math.cos(bend)), scale(u, Math.sin(bend))));
  }
  const kick = clamp11(side) * 0.22 * BEND_SCALE[speed];
  if (Math.abs(kick) > 1e-4) dir = rotate(dir, kick);
  return len(dir) < 0.5 ? null : dir;
}

/** Peak cut-induced throw, radians, near a half-ball hit. Optional compensation only. */
export function throwAngleRad(cutRad: number): number {
  const peak = (4.2 * Math.PI) / 180;
  return peak * Math.sin(2 * Math.min(Math.abs(cutRad), Math.PI / 2));
}

/** Shift the aim point so the line of centers is slightly thinner than the pocket line. */
export function compensatedAim(cue: Vec2, object: Vec2, aim: Vec2): Vec2 {
  const info = cutInfo(cue, object, aim);
  if (info.direction === "straight" || info.degrees < 1) return aim;
  const sign = info.direction === "left" ? 1 : -1;
  const u2 = rotate(info.u, sign * throwAngleRad((info.degrees * Math.PI) / 180));
  const distance = Math.max(dist(aim, object), 1);
  return add(object, scale(u2, distance));
}

export type TraceResult = {
  points: Vec2[];
  distanceIn: number;
  scratches: boolean;
  scratchPocketId?: string;
  stoppedByBall?: Vec2;
};

/**
 * Straight-line cue path with cushion gaps at the pockets.
 * Side english kicks the rebound along the rail. Distance is capped by the
 * speed budget, so the line ends where a rolling ball would stop.
 */
export function traceCuePath(
  start: Vec2,
  direction: Vec2,
  maxDist: number,
  xIn: number,
  yIn: number,
  pockets: readonly Pocket[],
  obstacles: readonly Vec2[],
  sideSpin: number,
): TraceResult {
  const points: Vec2[] = [{ x: start.x, y: start.y }];
  let pos = { x: start.x, y: start.y };
  let dir = normalize(direction);
  let remaining = Math.max(0, maxDist);
  if (len(dir) < 0.5 || remaining < 0.2) {
    return { points, distanceIn: 0, scratches: false };
  }

  for (const ball of obstacles) {
    if (dist(ball, pos) < BALL_DIAMETER_IN - 0.05) {
      return { points, distanceIn: 0, scratches: false, stoppedByBall: ball };
    }
  }

  let scratches = false;
  let scratchPocketId: string | undefined;
  let stoppedByBall: Vec2 | undefined;

  for (let bounce = 0; bounce < 8 && remaining > 0.2; bounce++) {
    const rail = nextRail(pos, dir, xIn, yIn);
    const ballHit = nextObstacle(pos, dir, obstacles, remaining);
    const railT = rail ? rail.t : Infinity;

    if (ballHit && ballHit.t < railT && ballHit.t <= remaining) {
      pos = add(pos, scale(dir, ballHit.t));
      points.push(pos);
      stoppedByBall = ballHit.ball;
      remaining = 0;
      break;
    }

    if (!rail || rail.t > remaining) {
      pos = add(pos, scale(dir, remaining));
      points.push(pos);
      remaining = 0;
      break;
    }

    const pocketId = pocketAtRail(rail, pockets);
    if (pocketId) {
      const travel = Math.min(rail.t, remaining);
      pos = add(pos, scale(dir, travel));
      points.push(pos);
      scratches = true;
      scratchPocketId = pocketId;
      break;
    }

    const travel = Math.min(rail.t, remaining);
    pos = add(pos, scale(dir, travel));
    points.push(pos);
    remaining -= travel;
    if (remaining <= 0.2) break;
    dir = reflect(dir, rail.normal, sideSpin);
    pos = add(pos, scale(dir, 0.06));
  }

  let distanceIn = 0;
  for (let i = 1; i < points.length; i++) distanceIn += dist(points[i], points[i - 1]);
  return { points, distanceIn, scratches, scratchPocketId, stoppedByBall };
}

export function directionEntersPocket(object: Vec2, dir: Vec2, pocket: Pocket): boolean {
  return rayHitsWindow(object, dir, pocket.jawA, pocket.jawB, BALL_RADIUS_IN);
}

/**
 * Distance along the ray to the jaw opening, if the ball's center clears both
 * tips. Null when the ray misses the mouth or hits a jaw.
 */
export function rayWindowT(
  origin: Vec2,
  dirIn: Vec2,
  jawA: Vec2,
  jawB: Vec2,
  inset: number,
): number | null {
  const ab = sub(jawB, jawA);
  const abLen = len(ab);
  const d = normalize(dirIn);
  if (abLen < 1e-6 || len(d) < 0.5) return null;
  const detC = cross(ab, d);
  if (Math.abs(detC) < 1e-9) return null;
  const rhs = sub(jawA, origin);
  const t = cross(ab, rhs) / detC;
  const s = cross(d, rhs) / detC;
  if (t < 0.02) return null;
  const insetS = inset / abLen;
  if (insetS * 2 >= 0.98) return null;
  if (s < insetS || s > 1 - insetS) return null;
  return t;
}

/** True when the ray crosses the jaw opening inside both tips. */
export function rayHitsWindow(
  origin: Vec2,
  dirIn: Vec2,
  jawA: Vec2,
  jawB: Vec2,
  inset: number,
): boolean {
  return rayWindowT(origin, dirIn, jawA, jawB, inset) != null;
}

/** How far a rolling cue ball travels after contact, in inches. */
export function cueRollIn(v: Vec2, u: Vec2, follow: number, speed: Speed): number {
  const outSpeed = cueSpeedAfter(v, u, follow, SPEED_MPS[speed]);
  return (outSpeed * outSpeed) / (2 * DECEL_MPS2) / 0.0254;
}

export type Block = { at: Vec2; phase: "aim" | "object" | "cue" };

export type ShotRead = {
  pocket: Pocket;
  ghost: Vec2;
  cutDeg: number;
  direction: CutDirection;
  fraction: number;
  fractionLabel: string;
  toleranceDeg: number;
  difficulty: Difficulty;
  enters: boolean;
  makeable: boolean;
  wrongSide: boolean;
  overlapping: boolean;
  ghostOffTable: boolean;
  blocked: Block | null;
  cuePath: Vec2[];
  cueDistanceIn: number;
  scratches: boolean;
  scratchPocketId?: string;
  stopsAtContact: boolean;
  objectEnd: Vec2;
  objectDir: Vec2;
  missIn: number;
  coaching: string;
};

export type ShotInput = {
  cue: Vec2;
  object: Vec2;
  extras: readonly Vec2[];
  pocket: Pocket;
  xIn: number;
  yIn: number;
  pockets: readonly Pocket[];
  speed: Speed;
  spin: Spin;
  throwOn: boolean;
};

export function solveShot(input: ShotInput): ShotRead {
  const { cue, object, pocket, extras, speed, spin, throwOn, xIn, yIn, pockets } = input;
  const overlapping = dist(cue, object) < BALL_DIAMETER_IN - 0.04;
  const aim = throwOn ? compensatedAim(cue, object, pocket.aim) : pocket.aim;
  const info = cutInfo(cue, object, aim);
  const ghost = ghostBall(object, aim);
  const ghostOffTable = !inside(ghost, xIn, yIn, -0.15);
  const pocketDir = normalize(sub(pocket.aim, object));
  const wrongSide = dot(sub(cue, object), pocketDir) > -BALL_DIAMETER_IN * 0.3;

  const baseThrow = throwOn ? throwAngleRad((info.degrees * Math.PI) / 180) : 0;
  const nominalTravel = applyThrow(info.u, info.v, baseThrow);
  const enters = !overlapping && !wrongSide && directionEntersPocket(object, nominalTravel, pocket);

  const aimBlock = firstBlocker(cue, ghost, extras);
  const objectBlock = firstBlocker(object, pocket.aim, [...extras, cue]);
  let blocked: Block | null = null;
  if (aimBlock) blocked = { at: aimBlock, phase: "aim" };
  else if (objectBlock) blocked = { at: objectBlock, phase: "object" };

  function makes(errorRad: number): boolean {
    if (overlapping || wrongSide) return false;
    if (Math.abs(errorRad) < 1e-8) return directionEntersPocket(object, nominalTravel, pocket);
    const v0 = normalize(sub(ghost, cue));
    if (len(v0) < 0.5) return false;
    const vErr = rotate(v0, errorRad);
    const t = rayHitCircle(cue, vErr, object, BALL_DIAMETER_IN + 0.002);
    if (t == null) return false;
    const contact = add(cue, scale(normalize(vErr), t));
    const u = normalize(sub(object, contact));
    const travel = applyThrow(u, vErr, baseThrow);
    return directionEntersPocket(object, travel, pocket);
  }

  const toleranceDeg = enters ? Math.min(maxAimError(makes, 1), maxAimError(makes, -1)) : 0;
  const difficulty = difficultyFor(toleranceDeg);

  const depart = departureDirection(info.v, info.u, spin.y, spin.x, speed);
  const stopsAtContact = !depart;
  const budgetIn = depart ? cueRollIn(info.v, info.u, spin.y, speed) : 0;

  let cuePath: Vec2[] = [ghost];
  let cueDistanceIn = 0;
  let scratches = false;
  let scratchPocketId: string | undefined;
  if (depart && !ghostOffTable && !overlapping) {
    const traced = traceCuePath(ghost, depart, budgetIn, xIn, yIn, pockets, extras, spin.x);
    cuePath = traced.points;
    cueDistanceIn = traced.distanceIn;
    scratches = traced.scratches;
    scratchPocketId = traced.scratchPocketId;
    if (traced.stoppedByBall && !blocked) {
      blocked = { at: traced.stoppedByBall, phase: "cue" };
    }
  }

  const objectDir = nominalTravel;
  let objectEnd = pocket.hole;
  if (blocked?.phase === "object") {
    objectEnd = closestPointOnSegment(blocked.at, object, pocket.aim);
  } else if (!enters) {
    objectEnd = rayBoxExit(object, objectDir, xIn, yIn) ?? add(object, scale(objectDir, 24));
  }
  const missIn = enters ? 0 : missDistance(object, objectDir, pocket.aim);

  const clear = enters && !blocked && !wrongSide && !overlapping && !ghostOffTable;
  const makeable = clear && !scratches;

  const read: ShotRead = {
    pocket,
    ghost,
    cutDeg: info.degrees,
    direction: info.direction,
    fraction: info.fraction,
    fractionLabel: info.fractionLabel,
    toleranceDeg,
    difficulty,
    enters,
    makeable,
    wrongSide,
    overlapping,
    ghostOffTable,
    blocked,
    cuePath,
    cueDistanceIn,
    scratches,
    scratchPocketId,
    stopsAtContact,
    objectEnd,
    objectDir,
    missIn,
    coaching: "",
  };
  read.coaching = coachingFor(read, spin);
  return read;
}

export function choosePocket(input: Omit<ShotInput, "pocket">): ShotRead {
  let best: ShotRead | null = null;
  let bestScore = -Infinity;
  for (const pocket of input.pockets) {
    const shot = solveShot({ ...input, pocket });
    const score = scoreShot(shot);
    if (score > bestScore) {
      bestScore = score;
      best = shot;
    }
  }
  if (!best) {
    return solveShot({ ...input, pocket: input.pockets[0] });
  }
  return best;
}

export function difficultyFor(tol: number): Difficulty {
  // Buckets sit on the cue-aim window, which is a fraction of a degree once the
  // cut and the distance to the pocket are both real. A straight-in from close
  // range is the thing that clears one degree.
  if (tol >= 1) return "Easy";
  if (tol >= 0.3) return "Medium";
  if (tol >= 0.06) return "Hard";
  return "Extreme";
}

export function cueSpeedAfter(v: Vec2, u: Vec2, follow: number, incoming: number): number {
  const along = dot(v, u);
  const tangent = Math.sqrt(Math.max(0, 1 - along * along));
  const f = clamp11(follow);
  const spinPush = f * (f >= 0 ? 0.72 : 0.8);
  return incoming * Math.hypot(tangent, spinPush);
}

function scoreShot(shot: ShotRead): number {
  if (shot.overlapping || shot.wrongSide || shot.ghostOffTable) return -1000 - shot.cutDeg;
  if (!shot.enters) return -400 - shot.missIn;
  if (shot.blocked?.phase === "aim" || shot.blocked?.phase === "object") return -80 + shot.toleranceDeg;
  // Speed and spin change where the cue ball runs. They should not switch the called pocket.
  let score = 20 + shot.toleranceDeg;
  if (shot.cutDeg > 65) score -= 3;
  return score;
}

function coachingFor(shot: ShotRead, spin: Spin): string {
  if (shot.overlapping) return "Those two balls are touching. Separate them a little.";
  if (shot.wrongSide) return "The cue ball has to come from behind the object ball.";
  if (shot.ghostOffTable) return "The ghost ball sits off the table. Pick another pocket.";
  if (shot.blocked?.phase === "aim") return "Another ball is sitting on the aim line.";
  if (shot.blocked?.phase === "object") return "Another ball is blocking the way to the pocket.";
  if (!shot.enters) return "That line misses the pocket. Try another pocket.";
  if (shot.scratches) return "The object ball goes in, and the cue ball scratches. Try draw, or a softer hit.";
  if (shot.blocked?.phase === "cue") return "The object ball goes in. The cue ball runs into another ball.";
  if (shot.stopsAtContact) return "Stun shot. The cue ball stops where the balls touch.";
  if (shot.cutDeg >= 48) return "Thin cut. Aim the cue ball at the ghost, wide of the object ball.";
  if (spin.y > 0.4) return "Follow bends the cue ball forward of the 90° line.";
  if (spin.y < -0.4) return "Draw bends the cue ball back from the 90° line.";
  return "Aim the cue ball at the ghost ball.";
}

function applyThrow(u: Vec2, v: Vec2, throwRad: number): Vec2 {
  if (throwRad < 1e-5) return u;
  const sign = cross(v, u) > 0 ? 1 : -1;
  return normalize(rotate(u, -sign * throwRad));
}

function maxAimError(makes: (errorRad: number) => boolean, sign: number): number {
  if (!makes(0)) return 0;
  const cap = 12;
  if (makes((sign * cap * Math.PI) / 180)) return cap;
  let lo = 0;
  let hi = (cap * Math.PI) / 180;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (makes(sign * mid)) lo = mid;
    else hi = mid;
  }
  return (lo * 180) / Math.PI;
}

function firstBlocker(a: Vec2, b: Vec2, balls: readonly Vec2[]): Vec2 | null {
  const ab = sub(b, a);
  const abLen2 = dot(ab, ab);
  if (abLen2 < 1e-8) return null;
  let best: Vec2 | null = null;
  let bestT = Infinity;
  for (const ball of balls) {
    if (pointSegmentDistance(ball, a, b) >= BALL_DIAMETER_IN - 0.04) continue;
    const t = dot(sub(ball, a), ab) / abLen2;
    if (t < bestT) {
      bestT = t;
      best = ball;
    }
  }
  return best;
}

function missDistance(origin: Vec2, dir: Vec2, aim: Vec2): number {
  const d = normalize(dir);
  if (len(d) < 0.5) return Infinity;
  return Math.abs(cross(d, sub(aim, origin)));
}

function inside(p: Vec2, xIn: number, yIn: number, margin: number): boolean {
  return p.x >= margin && p.y >= margin && p.x <= xIn - margin && p.y <= yIn - margin;
}

function rayBoxExit(origin: Vec2, dirIn: Vec2, xIn: number, yIn: number): Vec2 | null {
  const d = normalize(dirIn);
  if (len(d) < 0.5) return null;
  let best = Infinity;
  const consider = (t: number) => {
    if (t > 0.05 && t < best) best = t;
  };
  if (d.x < 0) consider((0 - origin.x) / d.x);
  if (d.x > 0) consider((xIn - origin.x) / d.x);
  if (d.y < 0) consider((0 - origin.y) / d.y);
  if (d.y > 0) consider((yIn - origin.y) / d.y);
  if (!Number.isFinite(best)) return null;
  return add(origin, scale(d, best));
}

type RailHit = { t: number; point: Vec2; normal: Vec2; edge: "left" | "right" | "near" | "far" };

function nextRail(pos: Vec2, dir: Vec2, xIn: number, yIn: number): RailHit | null {
  const minX = BALL_RADIUS_IN;
  const maxX = xIn - BALL_RADIUS_IN;
  const minY = BALL_RADIUS_IN;
  const maxY = yIn - BALL_RADIUS_IN;
  let best: RailHit | null = null;
  const consider = (t: number, normal: Vec2, edge: RailHit["edge"]) => {
    if (t < 0.05) return;
    const point = add(pos, scale(dir, t));
    if (edge === "left" || edge === "right") {
      if (point.y < minY - 0.2 || point.y > maxY + 0.2) return;
    } else if (point.x < minX - 0.2 || point.x > maxX + 0.2) return;
    if (!best || t < best.t) best = { t, point, normal, edge };
  };
  if (dir.x < -1e-8) consider((minX - pos.x) / dir.x, { x: 1, y: 0 }, "left");
  if (dir.x > 1e-8) consider((maxX - pos.x) / dir.x, { x: -1, y: 0 }, "right");
  if (dir.y < -1e-8) consider((minY - pos.y) / dir.y, { x: 0, y: 1 }, "near");
  if (dir.y > 1e-8) consider((maxY - pos.y) / dir.y, { x: 0, y: -1 }, "far");
  return best;
}

function nextObstacle(
  pos: Vec2,
  dir: Vec2,
  obstacles: readonly Vec2[],
  maxT: number,
): { t: number; ball: Vec2 } | null {
  let best: { t: number; ball: Vec2 } | null = null;
  for (const ball of obstacles) {
    const t = rayHitCircle(pos, dir, ball, BALL_DIAMETER_IN);
    if (t == null || t > maxT) continue;
    if (!best || t < best.t) best = { t, ball };
  }
  return best;
}

function pocketAtRail(hit: RailHit, pockets: readonly Pocket[]): string | null {
  let best: { id: string; d: number } | null = null;
  for (const pocket of pockets) {
    const d = dist(hit.point, pocket.aim);
    const limit = pocket.kind === "corner" ? 3.15 : 3.05;
    if (d < limit && (!best || d < best.d)) best = { id: pocket.id, d };
  }
  return best?.id ?? null;
}

function reflect(dir: Vec2, normal: Vec2, sideSpin: number): Vec2 {
  const n = normalize(normal);
  const d = dot(dir, n);
  const bounced = sub(dir, scale(n, 2 * d));
  const tangent = { x: -n.y, y: n.x };
  const kick = clamp11(sideSpin) * 0.42;
  return normalize(add(bounced, scale(tangent, kick)));
}

/** First positive intersection of a ray with a circle. Radius is for the center path. */
export function rayHitCircle(origin: Vec2, dirIn: Vec2, center: Vec2, radius: number): number | null {
  const d = normalize(dirIn);
  if (len(d) < 0.5) return null;
  const f = sub(origin, center);
  const b = 2 * dot(f, d);
  const c = dot(f, f) - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / 2;
  const t2 = (-b + s) / 2;
  if (t1 > 0.04) return t1;
  if (t2 > 0.04) return t2;
  return null;
}

function clamp01(n: number): number {
  return Math.max(-1, Math.min(1, n));
}

function clamp11(n: number): number {
  return Math.max(-1, Math.min(1, n));
}
````

### shotline/src/engine/table.ts

````ts
import type { Vec2 } from "./vec.ts";

/** World Pool-Billiard Association ball diameter. */
export const BALL_DIAMETER_IN = 2.25;
export const BALL_RADIUS_IN = BALL_DIAMETER_IN / 2;

export type TableSizeId = "7" | "8" | "9";
export type Filming = "end" | "side";
export type PocketFit = "tight" | "standard" | "easy";

export type TableSpec = {
  id: TableSizeId;
  label: string;
  /** Playing surface, not the outer rails. */
  lengthIn: number;
  widthIn: number;
};

export const TABLE_SPECS: Record<TableSizeId, TableSpec> = {
  "7": { id: "7", label: "7 ft", lengthIn: 78, widthIn: 39 },
  "8": { id: "8", label: "8 ft", lengthIn: 88, widthIn: 44 },
  "9": { id: "9", label: "9 ft", lengthIn: 100, widthIn: 50 },
};

/**
 * Nominal jaw-to-jaw openings. Real tables vary by an inch or more;
 * the fit presets are a coaching stand-in, not a measured Diamond or Brunswick.
 */
export const POCKET_MOUTHS: Record<PocketFit, { corner: number; side: number }> = {
  tight: { corner: 4.5, side: 4.875 },
  standard: { corner: 4.75, side: 5.25 },
  easy: { corner: 5.125, side: 5.5 },
};

export type Pocket = {
  id: string;
  name: string;
  short: string;
  kind: "corner" | "side";
  jawA: Vec2;
  jawB: Vec2;
  /** Center of the opening. The ghost ball is aimed here. */
  aim: Vec2;
  /** A point just outside the mouth, so the drawn line enters the pocket. */
  hole: Vec2;
};

/**
 * View coordinates: x runs along the near rail, left to right as the phone
 * sees it. y runs away from the camera. "From the end" means the near rail
 * is a short rail; "from the side" means it is a long rail.
 */
export function viewSize(size: TableSizeId, filming: Filming): { xIn: number; yIn: number } {
  const spec = TABLE_SPECS[size];
  if (filming === "end") return { xIn: spec.widthIn, yIn: spec.lengthIn };
  return { xIn: spec.lengthIn, yIn: spec.widthIn };
}

export function buildPockets(xIn: number, yIn: number, fit: PocketFit): Pocket[] {
  const mouths = POCKET_MOUTHS[fit];
  const a = mouths.corner / Math.SQRT2;
  const sideHalf = mouths.side / 2;
  const pockets: Pocket[] = [
    {
      id: "near-left",
      name: "Near-left corner",
      short: "Near left",
      kind: "corner",
      jawA: { x: a, y: 0 },
      jawB: { x: 0, y: a },
      aim: { x: a / 2, y: a / 2 },
      hole: { x: -0.85, y: -0.85 },
    },
    {
      id: "near-right",
      name: "Near-right corner",
      short: "Near right",
      kind: "corner",
      jawA: { x: xIn - a, y: 0 },
      jawB: { x: xIn, y: a },
      aim: { x: xIn - a / 2, y: a / 2 },
      hole: { x: xIn + 0.85, y: -0.85 },
    },
    {
      id: "far-right",
      name: "Far-right corner",
      short: "Far right",
      kind: "corner",
      jawA: { x: xIn, y: yIn - a },
      jawB: { x: xIn - a, y: yIn },
      aim: { x: xIn - a / 2, y: yIn - a / 2 },
      hole: { x: xIn + 0.85, y: yIn + 0.85 },
    },
    {
      id: "far-left",
      name: "Far-left corner",
      short: "Far left",
      kind: "corner",
      jawA: { x: 0, y: yIn - a },
      jawB: { x: a, y: yIn },
      aim: { x: a / 2, y: yIn - a / 2 },
      hole: { x: -0.85, y: yIn + 0.85 },
    },
  ];

  if (yIn >= xIn) {
    pockets.push(
      {
        id: "left-side",
        name: "Left side",
        short: "Left side",
        kind: "side",
        jawA: { x: 0, y: yIn / 2 - sideHalf },
        jawB: { x: 0, y: yIn / 2 + sideHalf },
        aim: { x: 0, y: yIn / 2 },
        hole: { x: -1.15, y: yIn / 2 },
      },
      {
        id: "right-side",
        name: "Right side",
        short: "Right side",
        kind: "side",
        jawA: { x: xIn, y: yIn / 2 - sideHalf },
        jawB: { x: xIn, y: yIn / 2 + sideHalf },
        aim: { x: xIn, y: yIn / 2 },
        hole: { x: xIn + 1.15, y: yIn / 2 },
      },
    );
  } else {
    pockets.push(
      {
        id: "near-side",
        name: "Near side",
        short: "Near side",
        kind: "side",
        jawA: { x: xIn / 2 - sideHalf, y: 0 },
        jawB: { x: xIn / 2 + sideHalf, y: 0 },
        aim: { x: xIn / 2, y: 0 },
        hole: { x: xIn / 2, y: -1.15 },
      },
      {
        id: "far-side",
        name: "Far side",
        short: "Far side",
        kind: "side",
        jawA: { x: xIn / 2 - sideHalf, y: yIn },
        jawB: { x: xIn / 2 + sideHalf, y: yIn },
        aim: { x: xIn / 2, y: yIn },
        hole: { x: xIn / 2, y: yIn + 1.15 },
      },
    );
  }
  return pockets;
}

export function clampToTable(p: Vec2, xIn: number, yIn: number): Vec2 {
  const r = BALL_RADIUS_IN;
  return {
    x: Math.max(r, Math.min(xIn - r, p.x)),
    y: Math.max(r, Math.min(yIn - r, p.y)),
  };
}
````

### shotline/src/engine/vec.ts

````ts
export type Vec2 = { x: number; y: number };

export function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(a: Vec2, s: number): Vec2 {
  return { x: a.x * s, y: a.y * s };
}

export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function cross(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

export function len(a: Vec2): number {
  return Math.hypot(a.x, a.y);
}

export function normalize(a: Vec2): Vec2 {
  const l = len(a);
  if (l < 1e-12) return { x: 0, y: 0 };
  return { x: a.x / l, y: a.y / l };
}

/** Counterclockwise rotation. */
export function rotate(a: Vec2, rad: number): Vec2 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function dist(a: Vec2, b: Vec2): number {
  return len(sub(a, b));
}

export function pointSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  return dist(p, closestPointOnSegment(p, a, b));
}

export function closestPointOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 < 1e-12) return { x: a.x, y: a.y };
  const t = clamp(dot(sub(p, a), ab) / l2, 0, 1);
  return add(a, scale(ab, t));
}

export function samePoint(a: Vec2, b: Vec2, eps = 1e-6): boolean {
  return dist(a, b) <= eps;
}
````

### shotline/src/icons.tsx

````tsx
export function IconBack() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconSave() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4.5v10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7.5 11.5 12 16l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 19.5h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconSliders() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 8h14M5 16h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="9" cy="8" r="2.1" fill="#090b0d" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="15" cy="16" r="2.1" fill="#090b0d" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
````

### shotline/src/index.css

````css
:root {
  color-scheme: dark;
  --ink: #090b0d;
  --ink-2: #12151a;
  --ivory: #f4efe4;
  --muted: #a79f93;
  --brass: #e4b56a;
  --brass-deep: #c49245;
  --gold: #f0c14d;
  --sky: #8fd0ff;
  --scratch: #ff5d6c;
  --pocket: #5dffe0;
  --line: rgba(228, 181, 106, 0.28);
  --sans: "Outfit", "Avenir Next", "Segoe UI", sans-serif;
  --display: "Syne", "Outfit", sans-serif;
  font-family: var(--sans);
  background: var(--ink);
  color: var(--ivory);
}

* { box-sizing: border-box; }
html, body, #root { height: 100%; margin: 0; }
body {
  background: var(--ink);
  overflow: hidden;
  -webkit-tap-highlight-color: transparent;
}
button, input { font: inherit; color: inherit; }
button { cursor: pointer; }
button:focus-visible, a:focus-visible {
  outline: 2px solid var(--brass);
  outline-offset: 3px;
}
a { color: var(--brass); }

.home {
  min-height: 100%;
  overflow: auto;
  padding: calc(28px + env(safe-area-inset-top)) 22px calc(28px + env(safe-area-inset-bottom));
  background:
    radial-gradient(90% 50% at 50% 100%, rgba(16, 92, 64, 0.42), transparent 60%),
    radial-gradient(50% 30% at 100% 0%, rgba(228, 181, 106, 0.1), transparent 55%),
    var(--ink);
}
.home-inner { max-width: 440px; margin: 0 auto; }
.brand {
  margin: 0;
  font-size: 11px;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--brass);
}
.wordmark {
  margin: 10px 0 0;
  font-family: var(--display);
  font-weight: 700;
  font-size: clamp(52px, 14vw, 68px);
  letter-spacing: -0.045em;
  line-height: 0.9;
}
.lede {
  margin: 14px 0 0;
  color: var(--muted);
  font-size: 16.5px;
  line-height: 1.45;
  max-width: 36ch;
}
.diagram { width: 100%; height: auto; margin: 22px 0 8px; display: block; }
.actions { display: grid; gap: 10px; margin-top: 8px; }
.btn {
  min-height: 54px;
  border-radius: 16px;
  border: 1px solid var(--line);
  background: rgba(255, 255, 255, 0.03);
  padding: 12px 16px;
  text-align: left;
}
.btn strong { display: block; font-size: 16px; font-weight: 600; }
.btn span { display: block; margin-top: 2px; color: var(--muted); font-size: 13px; }
.btn.primary {
  background: linear-gradient(180deg, #f0d7a2, var(--brass) 40%, var(--brass-deep));
  color: #1c140b;
  border-color: transparent;
}
.btn.primary span { color: rgba(28, 20, 11, 0.72); }
.btn:active { transform: translateY(1px); }
.section-label {
  margin: 22px 0 8px;
  font-size: 12px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--muted);
}
.seg {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  padding: 4px;
  border-radius: 14px;
  background: #15181d;
}
.seg button {
  min-height: 48px;
  border: 0;
  border-radius: 11px;
  background: transparent;
  color: var(--muted);
}
.seg button[aria-pressed="true"] {
  background: var(--ivory);
  color: #16130e;
  font-weight: 650;
}
.seg button small { display: block; font-size: 11px; font-weight: 500; opacity: 0.75; }
.fine {
  margin: 18px 0 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}
.fine a { text-underline-offset: 3px; }
.callout {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 93, 108, 0.1);
  color: #ffd0d4;
  font-size: 14px;
  line-height: 1.4;
}

.session {
  height: 100dvh;
  width: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #050607;
}
.session.stage-only .panel { display: none; }
.stage { position: relative; flex: 1 1 auto; min-height: 0; width: 100%; }
.stage canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  touch-action: none;
}
.topbar {
  position: absolute;
  z-index: 2;
  top: 0; left: 0; right: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: calc(8px + env(safe-area-inset-top)) 10px 18px;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0.62), transparent);
  pointer-events: none;
}
.topbar button { pointer-events: auto; }
.icon-btn {
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  background: rgba(9, 11, 13, 0.55);
  color: var(--ivory);
  display: grid;
  place-items: center;
  backdrop-filter: blur(8px);
}
.icon-btn svg { width: 22px; height: 22px; }
.icon-btn.text {
  width: auto;
  min-width: 44px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
}
.icon-btn.hot { color: var(--scratch); }
.title-block { flex: 1; min-width: 0; pointer-events: none; }
.title-block strong {
  display: block;
  font-family: var(--display);
  font-size: 16px;
  letter-spacing: -0.03em;
}
.title-block span {
  display: block;
  margin-top: 1px;
  font-size: 10px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--brass);
}
.coach {
  position: absolute;
  z-index: 2;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  width: max-content;
  max-width: min(92%, 440px);
  padding: 8px 12px;
  border-radius: 999px;
  background: rgba(9, 11, 13, 0.72);
  border: 1px solid rgba(244, 239, 228, 0.12);
  color: var(--ivory);
  font-size: 13.5px;
  line-height: 1.35;
  text-align: center;
  pointer-events: none;
  backdrop-filter: blur(10px);
}
.hold-chip {
  position: absolute;
  z-index: 2;
  right: 12px;
  top: calc(64px + env(safe-area-inset-top));
  padding: 6px 10px;
  border-radius: 999px;
  background: var(--brass);
  color: #1c140b;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.panel {
  background: rgba(10, 12, 16, 0.94);
  border-top: 1px solid var(--line);
  padding: 6px 14px calc(8px + env(safe-area-inset-bottom));
  max-height: 54dvh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  backdrop-filter: blur(18px);
  z-index: 3;
}
.panel.compact { max-height: min(460px, 54dvh); }
.panel-fixed { flex: 0 0 auto; }
.panel-notes {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}
.panel.compact .aim-wrap { display: none; }
.panel.compact .readout { grid-template-columns: 1fr; gap: 2px; }
.sheet-handle {
  display: block;
  width: 100%;
  min-height: 36px;
  margin: 0 0 6px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--brass);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.steps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin: 0 0 8px;
}
.steps button {
  min-height: 40px;
  border-radius: 12px;
  border: 1px solid rgba(244, 239, 228, 0.16);
  background: #171a1f;
  font-weight: 700;
}
.steps button[aria-pressed="true"] { background: var(--ivory); color: #16130e; border-color: transparent; }
.panel-actions { display: flex; gap: 8px; margin: 0 0 8px; }
.pocket-picker {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 0 8px;
}
.mini-table {
  position: relative;
  flex: 0 0 auto;
  border: 2px solid rgba(244, 239, 228, 0.55);
  border-radius: 10px;
  background: #07140f;
}
.mini-quad { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.pocket-dot {
  position: absolute;
  width: 16px;
  height: 16px;
  margin: -8px 0 0 -8px;
  border-radius: 50%;
  border: 2px solid #f4efe4;
  background: #07140f;
  padding: 0;
  z-index: 1;
}
.pocket-dot[aria-pressed="true"] {
  background: #5dffe0;
  border-color: #fff;
  width: 20px;
  height: 20px;
  margin: -10px 0 0 -10px;
  box-shadow: 0 0 0 3px rgba(93, 255, 224, 0.55);
}
.pocket-dot.near-left { left: 12px; top: calc(100% - 12px); }
.pocket-dot.near-right { left: calc(100% - 12px); top: calc(100% - 12px); }
.pocket-dot.far-left { left: 12px; top: 12px; }
.pocket-dot.far-right { left: calc(100% - 12px); top: 12px; }
.pocket-dot.left-side { left: 12px; top: 50%; }
.pocket-dot.right-side { left: calc(100% - 12px); top: 50%; }
.pocket-dot.near-side { left: 50%; top: calc(100% - 12px); }
.pocket-dot.far-side { left: 50%; top: 12px; }
.readout { display: grid; grid-template-columns: 92px 1fr; gap: 8px 12px; align-items: center; }
.aim-wrap { text-align: center; }
.aim-ring { width: 86px; height: 86px; display: block; margin: 0 auto; }
.aim-caption { margin: 2px 0 0; color: var(--muted); font-size: 11px; line-height: 1.25; }
.pocket-name {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 13px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.auto-chip, .text-btn {
  border: 1px solid var(--line);
  background: transparent;
  color: var(--brass);
  border-radius: 999px;
  padding: 3px 8px;
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.cut { margin: 2px 0 0; line-height: 0.95; }
.cut-num {
  font-family: var(--display);
  font-weight: 700;
  font-size: 32px;
  line-height: 1.05;
  letter-spacing: -0.04em;
}
.cut-rest { margin-left: 6px; color: var(--muted); font-size: 16px; }
.frac, .bank-status, .bank-angles, .kick-line {
  margin: 4px 0 0;
  font-size: 16px;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.35;
}
.bank-status { color: var(--ivory); font-size: 15px; }
.diff { margin: 4px 0 0; font-weight: 650; font-size: 14.5px; }
.diff[data-tone="easy"] { color: #b7f3c8; }
.diff[data-tone="medium"] { color: #f0d7a6; }
.diff[data-tone="hard"] { color: var(--gold); }
.diff[data-tone="bad"] { color: #ffb0a8; }
.legend { display: grid; gap: 4px; margin-top: 8px; font-size: 13.5px; }
.legend span { display: flex; align-items: center; gap: 8px; }
.swatch { width: 18px; height: 3px; border-radius: 99px; display: inline-block; }
.swatch.gold { background: var(--gold); }
.swatch.sky { background: var(--sky); }
.swatch.red { background: var(--scratch); }
.swatch.bank { background: #ff8bd2; }
.swatch.dot {
  width: 18px;
  height: 0;
  border-top: 3px dotted var(--sky);
  background: none;
}
.mode {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 6px;
  margin: 0 0 10px;
}
.mode button {
  min-height: 44px;
  border-radius: 12px;
  border: 1px solid rgba(244, 239, 228, 0.16);
  background: #171a1f;
  font-weight: 700;
}
.mode button[aria-pressed="true"] {
  background: var(--ivory);
  color: #16130e;
  border-color: transparent;
}
.bank-angles { margin: 2px 0 0; font-size: 15px; line-height: 1.35; }
.bank-slider {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 8px;
  align-items: center;
  margin-top: 10px;
  color: var(--muted);
  font-size: 13px;
  font-weight: 650;
}
.bank-slider input {
  width: 100%;
  min-height: 44px;
  accent-color: #ff8bd2;
}
.rail-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 0 0 6px;
}
.rail-picker button {
  min-height: 30px;
  min-width: 34px;
  flex: 1 1 auto;
  border-radius: 8px;
  border: 1px solid rgba(244, 239, 228, 0.16);
  background: #171a1f;
  font-size: 12px;
  font-weight: 700;
  padding: 0 6px;
}
.rail-picker button[aria-pressed="true"] { background: var(--ivory); color: #16130e; border-color: transparent; }
.kick-line { font-size: 14.5px; color: var(--muted); }
.legend .bad { color: var(--scratch); }
.legend .warn { color: #ffd0a8; }

.speed-label, .spin-label {
  margin: 12px 0 6px;
  font-size: 11px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--muted);
}
.speed {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
  padding: 4px;
  border-radius: 14px;
  background: #171a1f;
}
.speed button {
  min-height: 42px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--muted);
  font-weight: 600;
}
.speed button[aria-pressed="true"] { background: var(--brass); color: #1c140b; }

.spin-row { display: grid; grid-template-columns: 108px 1fr; gap: 12px; align-items: center; }
.spin-pad {
  position: relative;
  width: 108px;
  height: 108px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 50% 42%, #f7f1e4, #d7d0c3 55%, #b7b0a4);
  box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.35), 0 8px 18px rgba(0, 0, 0, 0.28);
  touch-action: none;
}
.spin-pad::before, .spin-pad::after {
  content: "";
  position: absolute;
  background: rgba(28, 24, 18, 0.28);
}
.spin-pad::before { left: 50%; top: 14px; bottom: 14px; width: 1px; }
.spin-pad::after { top: 50%; left: 14px; right: 14px; height: 1px; }
.spin-dot {
  position: absolute;
  width: 18px;
  height: 18px;
  margin: -9px 0 0 -9px;
  border-radius: 50%;
  background: #1c6bff;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.85);
}
.spin-meta { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
.spin-meta strong { font-size: 18px; font-weight: 620; }
.spin-meta p { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.35; }

.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.tools button {
  flex: 1 1 68px;
  min-height: 46px;
  padding: 8px 12px;
  border-radius: 13px;
  border: 1px solid rgba(244, 239, 228, 0.14);
  background: #171a1f;
  color: var(--ivory);
  font-weight: 600;
  font-size: 14px;
}
.tools button[aria-pressed="true"] {
  background: var(--ivory);
  color: #16130e;
  border-color: transparent;
}
.tools button:disabled { opacity: 0.55; }
.note { margin: 8px 0 0; color: var(--muted); font-size: 13px; min-height: 1.2em; }
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.cal h2 { margin: 0; font-family: var(--display); font-size: 26px; letter-spacing: -0.03em; }
.cal .step { margin: 0 0 4px; color: var(--brass); letter-spacing: 0.14em; text-transform: uppercase; font-size: 12px; }
.cal p { margin: 8px 0 0; color: var(--muted); line-height: 1.4; }
.cal-actions { display: flex; gap: 8px; margin-top: 12px; }
.dots { display: flex; gap: 6px; margin-top: 12px; }
.dots i { width: 8px; height: 8px; border-radius: 50%; background: #2a2e35; }
.dots i.on { background: var(--brass); }

.sheet {
  position: fixed;
  inset: 0;
  z-index: 5;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.sheet-card {
  width: min(520px, 100%);
  max-height: min(86dvh, 760px);
  overflow: auto;
  background: #12151a;
  border-radius: 22px 22px 0 0;
  padding: 16px 16px calc(18px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--line);
}
.sheet-card h2 { margin: 0 0 6px; font-family: var(--display); font-size: 28px; letter-spacing: -0.03em; }
.sheet-card p { color: var(--muted); line-height: 1.45; }
.sheet-card h3 { margin: 16px 0 8px; font-size: 13px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--brass); }
.choice-row { display: flex; flex-wrap: wrap; gap: 8px; }
.choice-row button, .sheet-card .wide {
  min-height: 44px;
  border-radius: 12px;
  border: 1px solid rgba(244, 239, 228, 0.14);
  background: #1b1f26;
  padding: 8px 12px;
}
.choice-row button[aria-pressed="true"] { background: var(--ivory); color: #16130e; border-color: transparent; }
.sheet-card .wide { width: 100%; text-align: left; margin-top: 8px; }
.close-row { display: flex; justify-content: space-between; align-items: center; }

@media (orientation: landscape) and (max-height: 520px) {
  .session { display: block; }
  .stage { position: absolute; inset: 0; width: 100%; height: 100%; }
  .panel {
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    width: min(360px, 48vw);
    max-height: none;
    height: 100%;
    border-top: 0;
    border-left: 1px solid var(--line);
    border-radius: 0;
  }
  .panel.compact {
    width: 56px;
    max-height: none;
    overflow: hidden;
    padding-left: 0;
    padding-right: 0;
  }
  .panel.compact > :not(.sheet-handle) { display: none; }
  .panel.compact .sheet-handle {
    writing-mode: vertical-rl;
    height: 100%;
    width: 56px;
    margin: 0;
  }
}
@media (min-width: 960px) {
  .session { flex-direction: row; }
  .panel {
    width: 400px;
    max-height: none;
    height: auto;
    border-top: 0;
    border-left: 1px solid var(--line);
    overflow: auto;
  }
  .panel.compact { max-height: none; width: 400px; }
  .panel.compact > :not(.sheet-handle) { display: revert; }
  .panel.compact .sheet-handle { writing-mode: horizontal-tb; height: auto; width: 100%; }
  .sheet { align-items: center; }
  .sheet-card { border-radius: 22px; margin: 24px; }
}
@media (prefers-reduced-motion: reduce) {
  .btn:active { transform: none; }
}
````

### shotline/src/lines.ts

````ts
import type { Vec2 } from "./engine/vec.ts";

/** Shot lines, in CSS pixels after the canvas has been scaled for the screen. */
export const LINE_WIDTH = 3.25;

/** How quickly a moved line catches the new geometry. Smaller is snappier. */
const EASE_TAU_MS = 90;

export function easeAmount(dtMs: number, tauMs = EASE_TAU_MS): number {
  const dt = Math.max(0, Math.min(dtMs, 48));
  return 1 - Math.exp(-dt / tauMs);
}

/** Move each vertex toward the new path. A different point count snaps, so a new rail does not slide across the table. */
export function easePoints(previous: readonly Vec2[] | undefined, next: readonly Vec2[], amount: number): Vec2[] {
  if (!previous || previous.length !== next.length || amount >= 1) {
    return next.map((point) => ({ x: point.x, y: point.y }));
  }
  const t = Math.max(0, Math.min(1, amount));
  return next.map((point, index) => ({
    x: previous[index].x + (point.x - previous[index].x) * t,
    y: previous[index].y + (point.y - previous[index].y) * t,
  }));
}
````

### shotline/src/main.tsx

````tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/outfit/latin-400.css";
import "@fontsource/outfit/latin-500.css";
import "@fontsource/outfit/latin-600.css";
import "@fontsource/syne/latin-600.css";
import "@fontsource/syne/latin-700.css";
import "./index.css";
import App from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {});
  });
}
````

### shotline/src/selection.ts

````ts
export type Step = "cue" | "object" | "pocket";

/**
 * What a short tap does. Once the cue ball is set, a tap sets the object ball
 * unless the player explicitly chose the Cue step. The step never jumps back
 * to Cue on its own.
 */
export function tapTarget(step: Step, hasCue: boolean, locked: boolean): Step {
  if (step === "pocket") return "pocket";
  if (step === "object") return "object";
  if (locked && hasCue) return "cue";
  if (hasCue) return "object";
  return "cue";
}

/** Where the chips move after a ball is placed. Dragging does not call this. */
export function stepAfterPlace(placed: Step): Step {
  if (placed === "cue") return "object";
  return "pocket";
}
````

### shotline/src/engine/bank.test.ts

````ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BALL_RADIUS_IN, buildPockets, viewSize, type Pocket } from "./table.ts";
import { dist, normalize, sub } from "./vec.ts";
import { cutInfo, ghostBall } from "./shot.ts";
import {
  angleFromRail,
  bankLabels,
  bankMakeable,
  bankPaths,
  banksForTarget,
  diamondCount,
  evaluateRail,
  leaveDirection,
  reflectAcross,
  type BankInput,
} from "./bank.ts";

const xIn = 50;
const yIn = 100;
const pockets = buildPockets(xIn, yIn, "standard");
const farLeft = pockets.find((pocket) => pocket.id === "far-left")!;

function input(over: Partial<BankInput> & Pick<BankInput, "object" | "pocket">): BankInput {
  return {
    cue: null,
    extras: [],
    pockets,
    xIn,
    yIn,
    correctionDeg: 0,
    ...over,
  };
}

describe("pockets and bank readouts", () => {
  it("builds all 6 pockets, with side pockets on the long-rail midpoints", () => {
    const fromEnd = buildPockets(50, 100, "standard");
    expect(fromEnd).toHaveLength(6);
    expect(fromEnd.map((pocket) => pocket.id).sort()).toEqual(
      ["far-left", "far-right", "left-side", "near-left", "near-right", "right-side"].sort(),
    );
    expect(fromEnd.find((pocket) => pocket.id === "left-side")!.aim).toEqual({ x: 0, y: 50 });
    expect(fromEnd.find((pocket) => pocket.id === "right-side")!.aim).toEqual({ x: 50, y: 50 });

    const fromSide = buildPockets(100, 50, "standard");
    expect(fromSide).toHaveLength(6);
    expect(fromSide.find((pocket) => pocket.id === "near-side")!.aim).toEqual({ x: 50, y: 0 });
    expect(fromSide.find((pocket) => pocket.id === "far-side")!.aim).toEqual({ x: 50, y: 50 });
  });

  it("treats a cut past 90° and a cue ball on the wrong side as not makeable", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const info = cutInfo({ x: 8, y: 0 }, object, aim);
    expect(info.degrees).toBeGreaterThan(90);

    const wrong = evaluateRail(input({ object: { x: 20, y: 50 }, cue: { x: 42, y: 50 }, pocket: farLeft }), "right");
    expect(wrong.ok).toBe(true);
    if (!wrong.ok) return;
    expect(wrong.path.wrongSide || (wrong.path.cutDeg ?? 0) > 80).toBe(true);
    expect(bankMakeable(wrong.path)).toBe(false);

    const offered = bankPaths(input({ object: { x: 20, y: 50 }, cue: { x: 42, y: 50 }, pocket: farLeft }));
    expect(offered.some((path) => path.rail === "right")).toBe(false);
    for (const path of offered) {
      expect(path.wrongSide).toBe(false);
      expect(path.cutDeg ?? 0).toBeLessThanOrEqual(85);
    }
  });

  it("uses one angle wording, measured from the cushion, on every label", () => {
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const hit = evaluateRail(input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket] }), "right");
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    expect(hit.path.intoRailDeg + hit.path.fromSquareDeg).toBeCloseTo(90, 5);
    const labels = bankLabels(hit.path);
    expect(labels.into).toBe(`Into rail ${Math.round(hit.path.intoRailDeg)}°`);
    expect(labels.off).toBe(`Off rail ${Math.round(hit.path.offRailDeg)}°`);
    expect(labels.into.replace("Into", "Off")).toBe(labels.off);
    expect(`${labels.into} ${labels.off} ${labels.diamonds}`).not.toMatch(/square/i);
  });

  it("still offers a side pocket when the bank is geometrically possible", () => {
    const side = pockets.find((pocket) => pocket.id === "right-side")!;
    const paths = bankPaths(input({ object: { x: 20, y: 30 }, cue: { x: 12, y: 18 }, pocket: side }));
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.every((path) => path.pocket.id === "right-side")).toBe(true);
  });
});

describe("bank reflection", () => {
  it("finds a one-rail bank on the sample table", () => {
    const scene = JSON.parse(readFileSync("public/sample/table.json", "utf8")) as {
      tableSize: "7" | "8" | "9";
      filming: "end" | "side";
      pocketFit: "tight" | "standard" | "easy";
      cue: [number, number];
      object: [number, number];
      extras: [number, number][];
    };
    const view = viewSize(scene.tableSize, scene.filming);
    const tablePockets = buildPockets(view.xIn, view.yIn, scene.pocketFit);
    const banks = banksForTarget({
      object: { x: scene.object[0], y: scene.object[1] },
      cue: { x: scene.cue[0], y: scene.cue[1] },
      extras: scene.extras.map(([x, y]) => ({ x, y })),
      pocket: "auto",
      pockets: tablePockets,
      xIn: view.xIn,
      yIn: view.yIn,
    });
    expect(banks.length).toBeGreaterThan(0);
    expect(banks[0].offRailDeg).toBeCloseTo(banks[0].intoRailDeg, 4);
    expect(banks[0].ghost).not.toBeNull();
  });

  it("puts the contact where the object-to-mirror line meets the cushion", () => {
    const railX = xIn - BALL_RADIUS_IN;
    const object = { x: 20, y: 20 };
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: aim.x - 2, y: aim.y },
      jawB: { x: aim.x + 2, y: aim.y },
      aim,
      hole: { x: aim.x, y: aim.y + 3 },
    };
    const hit = evaluateRail(
      input({
        object,
        pocket,
        pockets: [pocket],
      }),
      "right",
    );
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    const mirror = { x: 2 * railX - aim.x, y: aim.y };
    const t = (railX - object.x) / (mirror.x - object.x);
    const expected = { x: railX, y: object.y + t * (mirror.y - object.y) };
    expect(hit.path.contact.x).toBeCloseTo(expected.x, 6);
    expect(hit.path.contact.y).toBeCloseTo(expected.y, 6);
    expect(hit.path.contact.y).toBeCloseTo(50, 6);
    expect(reflectAcross(aim, { origin: { x: railX, y: 0 }, normal: { x: -1, y: 0 } }).x).toBeCloseTo(mirror.x, 6);
  });

  it("keeps the angle into the rail equal to the angle off it", () => {
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const hit = evaluateRail(input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket] }), "right");
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    const inDir = normalize(sub(hit.path.contact, { x: 20, y: 20 }));
    const outDir = normalize(sub(aim, hit.path.contact));
    const into = angleFromRail(inDir, hit.path.normal);
    const off = angleFromRail(outDir, hit.path.normal);
    expect(off).toBeCloseTo(into, 5);
    expect(hit.path.intoRailDeg).toBeCloseTo(into, 5);
    expect(hit.path.offRailDeg).toBeCloseTo(off, 5);
    expect(hit.path.fromSquareDeg).toBeCloseTo(90 - into, 5);
    const back = leaveDirection(outDir, hit.path.normal, into);
    expect(back.x).toBeCloseTo(outDir.x, 5);
    expect(back.y).toBeCloseTo(outDir.y, 5);
  });

  it("numbers diamonds from the near end of a side rail, 4 at the side pocket", () => {
    expect(diamondCount("right", { x: xIn - BALL_RADIUS_IN, y: 50 }, xIn, yIn)).toBeCloseTo(4, 8);
    expect(diamondCount("left", { x: BALL_RADIUS_IN, y: 0 }, xIn, yIn)).toBeCloseTo(0, 8);
    expect(diamondCount("near", { x: 25, y: BALL_RADIUS_IN }, xIn, yIn)).toBeCloseTo(2, 8);
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const hit = evaluateRail(input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket] }), "right");
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    expect(hit.path.diamonds).toBeCloseTo(4, 5);
    expect(hit.path.diamondText).toBe("4 diamonds from the near end");
  });

  it("rejects a contact that falls in a pocket mouth", () => {
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 10, y: 48 },
      jawB: { x: 10, y: 52 },
      aim: { x: 10, y: 50 },
      hole: { x: 6, y: 50 },
    };
    const hit = evaluateRail(
      input({ object: { x: 30, y: 50 }, pocket, pockets: [...pockets, pocket] }),
      "left",
    );
    expect(hit.ok).toBe(false);
    if (hit.ok) return;
    expect(hit.reason).toBe("off-segment");
  });

  it("rejects a path that falls into a different pocket on the way", () => {
    // Object is in the near-left mouth. The mirror contact on the right rail is
    // on the cushion, so the ball would have to cross that jaw to get there.
    const aim = { x: 1.2, y: 58.8 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: aim.x - 2, y: aim.y },
      jawB: { x: aim.x + 2, y: aim.y },
      aim,
      hole: { x: aim.x, y: aim.y + 2 },
    };
    const hit = evaluateRail(
      input({ object: { x: 1.2, y: 1.2 }, pocket, pockets: [...pockets, pocket] }),
      "right",
    );
    expect(hit.ok).toBe(false);
    if (hit.ok) return;
    expect(hit.reason).toBe("pocket");
  });

  it("rejects a path that runs through another ball", () => {
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const clear = evaluateRail(input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket] }), "right");
    expect(clear.ok).toBe(true);
    if (!clear.ok) return;
    const mid = {
      x: (20 + clear.path.contact.x) / 2,
      y: (20 + clear.path.contact.y) / 2,
    };
    const blocked = evaluateRail(
      input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket], extras: [mid] }),
      "right",
    );
    expect(blocked.ok).toBe(true);
    if (!blocked.ok) return;
    expect(blocked.path.ballHit).not.toBeNull();
    expect(blocked.path.warning).toMatch(/Hits a ball/);
  });

  it("drops a rail whose line into the ghost crosses another ball, and still offers the open rails", () => {
    const paths = bankPaths(
      input({
        object: { x: 25, y: 40 },
        cue: { x: 25, y: 20 },
        pocket: farLeft,
      }),
    );
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      if (!path.slid) expect(path.offRailDeg).toBeCloseTo(path.intoRailDeg, 4);
      expect(path.diamonds).toBeGreaterThan(0);
      expect(path.diamonds).toBeLessThan(8);
      expect(path.ballHit).toBeNull();
    }
    expect(paths[0].aimBlocked).toBe(false);
    const open = paths.find((path) => !path.aimBlocked) ?? paths[0];
    expect(open.ghost).not.toBeNull();
    expect(dist(open.ghost!, open.object)).toBeCloseTo(2.25, 5);
    expect(dist(open.ghost!, ghostBall(open.object, open.contact))).toBeLessThan(1e-6);

    const onTheGhost = {
      x: (open.ghost!.x + 25) / 2,
      y: (open.ghost!.y + 20) / 2,
    };
    const again = bankPaths(
      input({
        object: { x: 25, y: 40 },
        cue: { x: 25, y: 20 },
        pocket: farLeft,
        extras: [onTheGhost],
      }),
    );
    const blockedRail = again.find((path) => path.rail === open.rail);
    expect(blockedRail?.aimBlocked).toBe(true);
    expect(blockedRail?.warning).toMatch(/Hits a ball/);
  });

  it("bends only the leave when the short/long correction is on", () => {
    const aim = { x: 20, y: 80 };
    const pocket: Pocket = {
      id: "fake",
      name: "Fake",
      short: "Fake",
      kind: "corner",
      jawA: { x: 18, y: 80 },
      jawB: { x: 22, y: 80 },
      aim,
      hole: { x: 20, y: 83 },
    };
    const even = evaluateRail(input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket] }), "right");
    const long = evaluateRail(
      input({ object: { x: 20, y: 20 }, pocket, pockets: [pocket], correctionDeg: 3 }),
      "right",
    );
    expect(even.ok && long.ok).toBe(true);
    if (!even.ok || !long.ok) return;
    expect(long.path.contact).toEqual(even.path.contact);
    expect(long.path.intoRailDeg).toBeCloseTo(even.path.intoRailDeg, 6);
    expect(long.path.offRailDeg).toBeCloseTo(even.path.intoRailDeg - 3, 5);
    expect(long.path.correctedEnd).not.toBeNull();
    expect(even.path.correctedEnd).toBeNull();
  });
});

describe("Jory's banks", () => {
  const nearLeft = pockets.find((pocket) => pocket.id === "near-left")!;
  const leftSide = pockets.find((pocket) => pocket.id === "left-side")!;

  it("offers a bank into the near-left corner from a center cue and a ball by that corner", () => {
    const paths = bankPaths(
      input({
        object: { x: 10, y: 16 },
        cue: { x: 25, y: 48 },
        pocket: nearLeft,
      }),
    );
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.every((path) => path.pocket.id === "near-left")).toBe(true);
    expect(paths.some((path) => path.rail === "left" || path.rail === "near")).toBe(true);
    for (const path of paths) {
      expect(path.wrongSide).toBe(false);
      expect(path.cutDeg ?? 0).toBeLessThanOrEqual(85);
      if (!path.slid) expect(path.offRailDeg).toBeCloseTo(path.intoRailDeg, 4);
      else expect(path.warning).toMatch(/jaw|Thin|Tough/);
    }
  });

  it("banks the yellow ball off the near rail into the left side with equal table-space angles", () => {
    const hit = evaluateRail(
      input({
        object: { x: 32, y: 28 },
        cue: { x: 24, y: 50 },
        pocket: leftSide,
      }),
      "near",
    );
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    expect(hit.path.contact.y).toBeCloseTo(BALL_RADIUS_IN, 5);
    expect(hit.path.intoRailDeg).toBeGreaterThan(20);
    expect(hit.path.intoRailDeg).toBeLessThan(85);
    expect(hit.path.offRailDeg).toBeCloseTo(hit.path.intoRailDeg, 4);
    expect(hit.path.normal.y).toBeCloseTo(1, 5);
    expect(hit.path.normal.x).toBeCloseTo(0, 5);
    expect(hit.path.diamondText).toMatch(/from the left/);
    const offered = bankPaths(
      input({
        object: { x: 32, y: 28 },
        cue: { x: 24, y: 50 },
        pocket: leftSide,
      }),
    );
    expect(offered.some((path) => path.rail === "near")).toBe(true);
  });

  it("marks a bank whose contact is within a diamond of the pocket", () => {
    const hit = evaluateRail(
      input({ object: { x: 8, y: 70 }, cue: { x: 22, y: 40 }, pocket: farLeft }),
      "left",
    );
    expect(hit.ok).toBe(true);
    if (!hit.ok) return;
    expect(hit.path.diamondsFromPocket).toBeLessThan(1.05);
    expect(hit.path.shallow).toBe(true);
  });
});
````

### shotline/src/engine/detect.test.ts

````ts
import { describe, expect, it } from "vitest";
import { detectBalls, type Raster } from "./detect.ts";

function raster(width: number, height: number): Raster {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function fill(image: Raster, r: number, g: number, b: number) {
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = r;
    image.data[i + 1] = g;
    image.data[i + 2] = b;
    image.data[i + 3] = 255;
  }
}

function disc(image: Raster, cx: number, cy: number, rad: number, r: number, g: number, b: number) {
  const x1 = Math.max(0, Math.floor(cx - rad - 1));
  const x2 = Math.min(image.width - 1, Math.ceil(cx + rad + 1));
  const y1 = Math.max(0, Math.floor(cy - rad - 1));
  const y2 = Math.min(image.height - 1, Math.ceil(cy + rad + 1));
  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > rad * rad) continue;
      const i = (y * image.width + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
    }
  }
}

describe("ball detection", () => {
  it("finds a white cue ball and a yellow object ball on green felt", () => {
    const image = raster(180, 160);
    fill(image, 16, 104, 72);
    disc(image, 78, 70, 13, 244, 242, 230);
    disc(image, 124, 96, 13, 232, 186, 48);
    const quad = [
      { x: 4, y: 4 },
      { x: 176, y: 4 },
      { x: 176, y: 156 },
      { x: 4, y: 156 },
    ];
    const found = detectBalls(image, quad, 13);
    expect(found.length).toBeGreaterThanOrEqual(2);
    const cue = found.find((ball) => Math.hypot(ball.image.x - 78, ball.image.y - 70) < 4);
    const yellow = found.find((ball) => Math.hypot(ball.image.x - 124, ball.image.y - 96) < 4);
    expect(cue).toBeTruthy();
    expect(yellow).toBeTruthy();
    expect(cue!.cueLikely).toBe(true);
    expect(yellow!.cueLikely).toBe(false);
  });
});
````

### shotline/src/engine/homography.test.ts

````ts
import { describe, expect, it } from "vitest";
import { applyH, computeHomography, isConvexQuad, pointInQuad } from "./homography.ts";

describe("homography", () => {
  const src = [
    { x: 0, y: 0 },
    { x: 50, y: 0 },
    { x: 50, y: 100 },
    { x: 0, y: 100 },
  ];
  const dst = [
    { x: 80, y: 1300 },
    { x: 1000, y: 1280 },
    { x: 860, y: 240 },
    { x: 220, y: 260 },
  ];

  it("maps the four calibration corners and round-trips an interior point", () => {
    const H = computeHomography(src, dst);
    const back = computeHomography(dst, src);
    for (let i = 0; i < 4; i++) {
      const p = applyH(H, src[i]);
      expect(p.x).toBeCloseTo(dst[i].x, 2);
      expect(p.y).toBeCloseTo(dst[i].y, 2);
    }
    const mid = { x: 25, y: 40 };
    const round = applyH(back, applyH(H, mid));
    expect(round.x).toBeCloseTo(mid.x, 2);
    expect(round.y).toBeCloseTo(mid.y, 2);
  });

  it("accepts a convex quad and rejects a bowtie", () => {
    expect(isConvexQuad(dst)).toBe(true);
    expect(
      isConvexQuad([
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
        { x: 10, y: 0 },
      ]),
    ).toBe(false);
    expect(pointInQuad({ x: 500, y: 700 }, dst)).toBe(true);
    expect(pointInQuad({ x: 10, y: 10 }, dst)).toBe(false);
  });
});
````

### shotline/src/engine/kick.test.ts

````ts
import { describe, expect, it } from "vitest";
import { buildPockets } from "./table.ts";
import { add, dist, normalize, scale, sub } from "./vec.ts";
import { kickFromContact, pocketEndPoint, solveKick, traceDirection, type KickTable } from "./kick.ts";

const xIn = 50;
const yIn = 100;
const pockets = buildPockets(xIn, yIn, "standard");

function table(over: Partial<KickTable> = {}): KickTable {
  return {
    start: { x: 18, y: 16 },
    end: null,
    xIn,
    yIn,
    pockets,
    balls: [],
    ignoreBalls: false,
    correctionDeg: 0,
    ...over,
  };
}

describe("kick reflection", () => {
  const dir = normalize({ x: 0.42, y: 0.9 });

  it("bounces at least 10 rails, with equal into and off angles on each cushion", () => {
    const traced = traceDirection(table(), dir, 10);
    expect(traced.hits).toHaveLength(10);
    const rails = new Set(traced.hits.map((hit) => hit.rail));
    expect(rails.size).toBeGreaterThan(1);
    for (const hit of traced.hits) {
      expect(hit.offDeg).toBeCloseTo(hit.intoDeg, 4);
      expect(hit.intoDeg).toBeGreaterThan(1);
      expect(hit.intoDeg).toBeLessThan(89);
      expect(hit.diamonds).toBeGreaterThanOrEqual(0);
      expect(hit.diamonds).toBeLessThanOrEqual(8);
      expect(hit.diamondText.length).toBeGreaterThan(4);
    }
  });

  it("solves a one-rail kick on each of the four rails", () => {
    const start = { x: 25, y: 40 };
    const aims: { rail: "near" | "right" | "far" | "left"; end: { x: number; y: number } }[] = [
      { rail: "right", end: { x: 20, y: 70 } },
      { rail: "left", end: { x: 30, y: 72 } },
      { rail: "far", end: { x: 18, y: 55 } },
      { rail: "near", end: { x: 34, y: 62 } },
    ];
    for (const aim of aims) {
      const solutions = solveKick(table({ start, end: aim.end }), 1);
      const match = solutions.find((path) => path.hits[0]?.rail === aim.rail);
      expect(match, aim.rail).toBeTruthy();
      expect(match!.missIn).toBeLessThan(0.35);
      expect(match!.rails).toBe(1);
      expect(match!.hits[0].offDeg).toBeCloseTo(match!.hits[0].intoDeg, 4);
    }
  });

  it("solves N = 1 through 7 on a path it just traced", () => {
    const start = { x: 16, y: 22 };
    const full = traceDirection(table({ start }), dir, 8);
    expect(full.hits.length).toBeGreaterThanOrEqual(7);
    for (let n = 1; n <= 7; n++) {
      const hit = full.hits[n - 1];
      const next = full.hits[n];
      const gap = next ? dist(hit.contact, next.contact) : 24;
      const end = add(hit.contact, scale(hit.outDir, Math.max(1.5, Math.min(10, gap * 0.4))));
      const solutions = solveKick(table({ start, end }), n as 1);
      expect(solutions.length, `N=${n}`).toBeGreaterThan(0);
      expect(solutions[0].rails, `N=${n}`).toBe(n);
      expect(solutions[0].missIn, `N=${n}`).toBeLessThan(0.75);
      const match = solutions.find((path) => path.hits[0]?.rail === full.hits[0].rail);
      expect(match, `N=${n}`).toBeTruthy();
      expect(match!.missIn, `N=${n}`).toBeLessThan(0.75);
    }
  });

  it("trims the line where it passes closest to the end spot", () => {
    const start = { x: 22, y: 18 };
    const seed = kickFromContact(table({ start }), "right", 64);
    expect(seed).not.toBeNull();
    const hit = seed!.hits[0];
    const spot = add(hit.contact, scale(hit.outDir, 14));
    const perp = { x: -hit.outDir.y, y: hit.outDir.x };
    const end = add(spot, scale(perp, 2));
    const path = kickFromContact(table({ start, end }), "right", 64);
    expect(path).not.toBeNull();
    expect(path!.missIn).toBeGreaterThan(1.6);
    expect(path!.missIn).toBeLessThan(2.3);
    expect(dist(path!.end, end)).toBeCloseTo(path!.missIn, 4);
    expect(path!.rails).toBeGreaterThan(0);
    expect(path!.points.length).toBeGreaterThan(2);
  });

  it("skips a solved kick that runs through a marked ball", () => {
    const start = { x: 25, y: 40 };
    const end = { x: 20, y: 70 };
    const open = solveKick(table({ start, end }), 1);
    expect(open.length).toBeGreaterThan(0);
    const rail = open[0].hits[0].rail;
    const mid = {
      x: (start.x + open[0].hits[0].contact.x) / 2,
      y: (start.y + open[0].hits[0].contact.y) / 2,
    };
    const blocked = solveKick(table({ start, end, balls: [mid] }), 1);
    expect(blocked.find((path) => path.hits[0]?.rail === rail)).toBeUndefined();
    const ignored = solveKick(table({ start, end, balls: [mid], ignoreBalls: true }), 1);
    expect(ignored.some((path) => path.hits[0]?.rail === rail)).toBe(true);
  });

  it("flags a pocket and a ball, and ignore-balls drops only the ball", () => {
    const start = { x: 25, y: 30 };
    const corner = pockets.find((pocket) => pocket.id === "far-left")!;
    const end = pocketEndPoint(corner, xIn, yIn);
    const aimed = solveKick(table({ start, end }), 1);
    expect(aimed.length).toBeGreaterThan(0);
    const intoPocket = aimed.find((path) => path.marks.some((mark) => mark.kind === "pocket")) ?? aimed[0];
    const direct = traceDirection(
      table({ start, balls: [{ x: (start.x + 8) / 2, y: start.y }] }),
      normalize({ x: -1, y: 0.05 }),
      2,
    );
    // A ball sitting on the way to the left rail.
    const left = direct.hits.find((hit) => hit.rail === "left");
    expect(left).toBeTruthy();
    const blocked = traceDirection(
      table({
        start,
        balls: [add(start, scale(normalize(sub(left!.contact, start)), dist(start, left!.contact) * 0.45))],
      }),
      normalize(sub(left!.contact, start)),
      2,
    );
    expect(blocked.marks.some((mark) => mark.kind === "ball")).toBe(true);
    const ignored = traceDirection(
      table({
        start,
        ignoreBalls: true,
        balls: [add(start, scale(normalize(sub(left!.contact, start)), dist(start, left!.contact) * 0.45))],
      }),
      normalize(sub(left!.contact, start)),
      2,
    );
    expect(ignored.marks.some((mark) => mark.kind === "ball")).toBe(false);
    expect(ignored.hits.length).toBe(blocked.hits.length);

    const toward = normalize(sub(end, start));
    const dropped = traceDirection(table({ start, end }), toward, 3);
    const pocketHit = dropped.marks.some((mark) => mark.kind === "pocket") || intoPocket.marks.some((mark) => mark.kind === "pocket");
    expect(pocketHit).toBe(true);
  });
});
````

### shotline/src/engine/labels.test.ts

````ts
import { describe, expect, it } from "vitest";
import { chooseLabelSpot } from "./labels.ts";

describe("label placement", () => {
  it("keeps the label box off a ball that sits on the anchor", () => {
    const anchor = { x: 180, y: 220 };
    const ball = { x: 190, y: 210 };
    const spot = chooseLabelSpot(anchor, [ball, { x: 40, y: 40 }], 393, 500);
    const boxW = 168;
    const boxH = 54;
    const overlaps =
      ball.x >= spot.x && ball.x <= spot.x + boxW && ball.y >= spot.y && ball.y <= spot.y + boxH;
    expect(overlaps).toBe(false);
    expect(spot.x).toBeGreaterThanOrEqual(8);
    expect(spot.y).toBeGreaterThanOrEqual(60);
    expect(spot.x + boxW).toBeLessThanOrEqual(393);
  });
});
````

### shotline/src/engine/map.test.ts

````ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyH, calibrationHomography } from "./homography.ts";
import { pocketMap } from "./map.ts";
import { tableInches } from "./orient.ts";
import { buildPockets } from "./table.ts";
import { dist, type Vec2 } from "./vec.ts";

/** Camera in front of y = 0, looking toward +y. Near edge is y = 0. */
function project(p: Vec2, camY: number, focal: number): Vec2 {
  const depth = p.y - camY;
  return { x: ((p.x - 25) * focal) / depth, y: (focal * 20) / depth };
}

function cycle(corners: Vec2[], start: number, reverse: boolean): Vec2[] {
  const ordered = reverse ? [corners[0], corners[3], corners[2], corners[1]] : corners;
  return [0, 1, 2, 3].map((i) => ordered[(start + i) % 4]);
}

describe("mini map follows the camera", () => {
  const width = 50;
  const length = 100;
  const endCorners: Vec2[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: length },
    { x: 0, y: length },
  ];
  const sideCorners: Vec2[] = [
    { x: 0, y: 0 },
    { x: length, y: 0 },
    { x: length, y: width },
    { x: 0, y: width },
  ];

  it("puts each corner dot on the image corner for every tap order", () => {
    const cornerIds = ["near-left", "near-right", "far-right", "far-left"];
    for (const reverse of [false, true]) {
      for (let start = 0; start < 4; start++) {
        for (const [table, camY] of [
          [endCorners, -30],
          [sideCorners, -40],
        ] as const) {
          const image = cycle(
            table.map((point) => project(point, camY, 400)),
            start,
            reverse,
          );
          const size = tableInches("9", image);
          const homography = calibrationHomography(image, size.xIn, size.yIn);
          const pockets = buildPockets(size.xIn, size.yIn, "standard");
          const diagram = pocketMap(
            image,
            pockets.map((pocket) => ({
              id: pocket.id,
              name: pocket.name,
              at: applyH(homography.toImage, pocket.aim),
            })),
          );
          expect(diagram).not.toBeNull();
          expect(diagram!.dots.map((dot) => dot.id).sort()).toEqual(pockets.map((pocket) => pocket.id).sort());
          for (let i = 0; i < 4; i++) {
            const dot = diagram!.dots.find((item) => item.id === cornerIds[i])!;
            let nearest = 0;
            let best = Infinity;
            diagram!.quad.forEach((corner, index) => {
              const gap = dist(dot, corner);
              if (gap < best) {
                best = gap;
                nearest = index;
              }
            });
            expect(nearest, `start ${start} rev ${reverse} ${cornerIds[i]}`).toBe(i);
          }
          const longX = size.xIn > size.yIn;
          const side = diagram!.dots.find((dot) => dot.id === (longX ? "near-side" : "left-side"))!;
          const edgeA = longX ? [diagram!.quad[0], diagram!.quad[1]] : [diagram!.quad[0], diagram!.quad[3]];
          const edgeB = longX ? [diagram!.quad[3], diagram!.quad[2]] : [diagram!.quad[1], diagram!.quad[2]];
          expect(pointSegmentDistance(side, edgeA[0], edgeA[1])).toBeLessThan(pointSegmentDistance(side, edgeB[0], edgeB[1]));
        }
      }
    }
  });

  it("draws the sample photo's map taller than it is wide, with near-left at the bottom", () => {
    const scene = JSON.parse(readFileSync("public/sample/table.json", "utf8")) as { corners: number[][] };
    const corners = scene.corners.map(([x, y]) => ({ x, y }));
    const size = tableInches("9", corners);
    const homography = calibrationHomography(corners, size.xIn, size.yIn);
    const pockets = buildPockets(size.xIn, size.yIn, "standard");
    const diagram = pocketMap(
      corners,
      pockets.map((pocket) => ({ id: pocket.id, name: pocket.name, at: applyH(homography.toImage, pocket.aim) })),
    )!;
    expect(diagram.aspect).toBeLessThan(1);
    const nearLeft = diagram.dots.find((dot) => dot.id === "near-left")!;
    const farLeft = diagram.dots.find((dot) => dot.id === "far-left")!;
    expect(nearLeft.y).toBeGreaterThan(farLeft.y);
    expect(nearLeft.x).toBeLessThan(diagram.dots.find((dot) => dot.id === "near-right")!.x);
  });
});

function pointSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l2 = abx * abx + aby * aby;
  if (l2 < 1e-12) return dist(p, a);
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2;
  t = Math.max(0, Math.min(1, t));
  return dist(p, { x: a.x + abx * t, y: a.y + aby * t });
}
````

### shotline/src/engine/orient.test.ts

````ts
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildPockets } from "./table.ts";
import { firstEdgeIsLong, tableInches, tableQuadIssue } from "./orient.ts";
import { applyH, calibrationHomography } from "./homography.ts";
import { dist, type Vec2 } from "./vec.ts";

/** Camera in front of y = 0, looking toward +y. Near edge is y = 0. */
function project(p: Vec2, camY: number, focal: number): Vec2 {
  const depth = p.y - camY;
  return { x: (p.x - 25) * focal / depth, y: focal * 20 / depth };
}

function cycle(corners: Vec2[], start: number, reverse: boolean): Vec2[] {
  const ordered = reverse ? [corners[0], corners[3], corners[2], corners[1]] : corners;
  return [0, 1, 2, 3].map((i) => ordered[(start + i) % 4]);
}

describe("side pockets follow the long rails", () => {
  const width = 50;
  const length = 100;
  const endCorners: Vec2[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: length },
    { x: 0, y: length },
  ];
  // Standing on the long rail: near edge runs along the length.
  const sideCorners: Vec2[] = [
    { x: 0, y: 0 },
    { x: length, y: 0 },
    { x: length, y: width },
    { x: 0, y: width },
  ];

  function imageOf(table: Vec2[], camY: number): Vec2[] {
    return table.map((p) => project(p, camY, 400));
  }

  it("puts side pockets on the long rails from the end, the side, and any corner order", () => {
    for (const reverse of [false, true]) {
      for (let start = 0; start < 4; start++) {
        for (const [table, camY, label] of [
          [endCorners, -30, "end"],
          [sideCorners, -40, "side"],
        ] as const) {
          const image = cycle(imageOf(table, camY), start, reverse);
          const size = tableInches("9", image);
          const longX = size.xIn > size.yIn;
          const pockets = buildPockets(size.xIn, size.yIn, "standard");
          const sides = pockets.filter((p) => p.kind === "side");
          expect(sides, label).toHaveLength(2);
          const map = calibrationHomography(image, size.xIn, size.yIn);
          for (const side of sides) {
            const at = applyH(map.toImage, side.aim);
            const longEdges = longX
              ? [[image[0], image[1]], [image[3], image[2]]]
              : [[image[0], image[3]], [image[1], image[2]]];
            const shortEdges = longX
              ? [[image[0], image[3]], [image[1], image[2]]]
              : [[image[0], image[1]], [image[3], image[2]]];
            const nearLong = Math.min(...longEdges.map(([a, b]) => pointSegmentDistance(at, a, b)));
            const nearShort = Math.min(...shortEdges.map(([a, b]) => pointSegmentDistance(at, a, b)));
            expect(nearLong, `${label} start ${start} rev ${reverse} ${side.id}`).toBeLessThan(nearShort);
          }
        }
      }
    }
  });

  it("reads the sample photo as a view from the end, so the side pockets are on the left and right", () => {
    const scene = JSON.parse(readFileSync("public/sample/table.json", "utf8")) as { corners: number[][] };
    const corners = scene.corners.map(([x, y]) => ({ x, y }));
    expect(firstEdgeIsLong(corners)).toBe(false);
    const size = tableInches("9", corners);
    expect(size.yIn).toBeGreaterThan(size.xIn);
    const pockets = buildPockets(size.xIn, size.yIn, "standard");
    const left = pockets.find((p) => p.id === "left-side")!;
    const right = pockets.find((p) => p.id === "right-side")!;
    expect(left.aim.y).toBeCloseTo(size.yIn / 2, 5);
    expect(right.aim.y).toBeCloseTo(size.yIn / 2, 5);
    expect(left.aim.x).toBeCloseTo(0, 5);
    expect(right.aim.x).toBeCloseTo(size.xIn, 5);
  });

  it("rejects a crossed quad, a tiny quad, and a shape far from 2:1", () => {
    const end = [
      { x: 40, y: 400 },
      { x: 360, y: 410 },
      { x: 300, y: 80 },
      { x: 90, y: 70 },
    ];
    expect(tableQuadIssue(end)).toBe("");
    const crossed = [end[0], end[2], end[1], end[3]];
    expect(tableQuadIssue(crossed)).toMatch(/cross/i);
    const tiny = [
      { x: 10, y: 10 },
      { x: 20, y: 10 },
      { x: 20, y: 30 },
      { x: 10, y: 30 },
    ];
    expect(tableQuadIssue(tiny)).toMatch(/close|2-to-1/i);
  });
});

function pointSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l2 = abx * abx + aby * aby;
  if (l2 < 1e-12) return dist(p, a);
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2;
  t = Math.max(0, Math.min(1, t));
  return dist(p, { x: a.x + abx * t, y: a.y + aby * t });
}
````

### shotline/src/engine/sample.test.ts

````ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { choosePocket } from "./shot.ts";
import { buildPockets, viewSize, type PocketFit, type TableSizeId, type Filming } from "./table.ts";

type Sample = {
  tableSize: TableSizeId;
  filming: Filming;
  pocketFit: PocketFit;
  cue: [number, number];
  object: [number, number];
  extras: [number, number][];
};

const scene = JSON.parse(readFileSync("public/sample/table.json", "utf8")) as Sample;

describe("sample table", () => {
  it("is a makeable cut to the far-left corner that does not scratch on a stun shot", () => {
    const view = viewSize(scene.tableSize, scene.filming);
    const pockets = buildPockets(view.xIn, view.yIn, scene.pocketFit);
    const shot = choosePocket({
      cue: { x: scene.cue[0], y: scene.cue[1] },
      object: { x: scene.object[0], y: scene.object[1] },
      extras: scene.extras.map(([x, y]) => ({ x, y })),
      xIn: view.xIn,
      yIn: view.yIn,
      pockets,
      speed: "medium",
      spin: { x: 0, y: 0 },
      throwOn: false,
    });
    expect(shot.pocket.id).toBe("far-left");
    expect(shot.makeable).toBe(true);
    expect(shot.scratches).toBe(false);
    expect(shot.blocked).toBeNull();
    expect(shot.direction).toBe("left");
    expect(shot.cutDeg).toBeGreaterThan(15);
    expect(shot.cutDeg).toBeLessThan(30);
    expect(shot.fractionLabel).toBe("½");
  });
});
````

### shotline/src/engine/shot.test.ts

````ts
import { describe, expect, it } from "vitest";
import { dot, len, normalize, sub } from "./vec.ts";
import { buildPockets, BALL_DIAMETER_IN } from "./table.ts";
import {
  ballFraction,
  compensatedAim,
  cutInfo,
  departureDirection,
  fractionLabel,
  ghostBall,
  rayHitsWindow,
  solveShot,
  stunDeparture,
  traceCuePath,
  type ShotInput,
} from "./shot.ts";

const pockets = buildPockets(50, 100, "standard");
const left = pockets.find((p) => p.id === "left-side")!;
const nearLeft = pockets.find((p) => p.id === "near-left")!;

function base(over: Partial<ShotInput> & Pick<ShotInput, "cue" | "object" | "pocket">): ShotInput {
  return {
    extras: [],
    xIn: 50,
    yIn: 100,
    pockets,
    speed: "medium",
    spin: { x: 0, y: 0 },
    throwOn: false,
    ...over,
  };
}

describe("ghost ball", () => {
  it("sits one diameter behind the object ball, on the pocket line", () => {
    const object = { x: 10, y: 5 };
    const aim = { x: 10, y: 15 };
    const ghost = ghostBall(object, aim);
    expect(ghost.x).toBeCloseTo(10, 8);
    expect(ghost.y).toBeCloseTo(5 - BALL_DIAMETER_IN, 8);
    expect(len(sub(object, ghost))).toBeCloseTo(BALL_DIAMETER_IN, 8);
    const colinear = Math.abs(
      (object.x - ghost.x) * (aim.y - object.y) - (object.y - ghost.y) * (aim.x - object.x),
    );
    expect(colinear).toBeLessThan(1e-8);
    expect(dot(sub(aim, object), sub(object, ghost))).toBeGreaterThan(0);
  });
});

describe("cut angle and ball fraction", () => {
  it("is a full-ball stop when the cue, ghost, and pocket line up", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const info = cutInfo({ x: -10, y: 0 }, object, aim);
    expect(info.degrees).toBeCloseTo(0, 6);
    expect(info.direction).toBe("straight");
    expect(info.fractionLabel).toBe("full");
    expect(stunDeparture(info.v, info.u)).toBeNull();
  });

  it("measures a constructed 30° half-ball cut, to the right and to the left", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const ghost = ghostBall(object, aim);
    const theta = (30 * Math.PI) / 180;
    const distance = 12;
    const rightCue = {
      x: ghost.x - Math.cos(theta) * distance,
      y: ghost.y - Math.sin(theta) * distance,
    };
    const right = cutInfo(rightCue, object, aim);
    expect(right.degrees).toBeCloseTo(30, 5);
    expect(right.direction).toBe("right");
    expect(right.fraction).toBeCloseTo(0.5, 5);
    expect(right.fractionLabel).toBe("½");

    const leftCue = {
      x: ghost.x - Math.cos(theta) * distance,
      y: ghost.y + Math.sin(theta) * distance,
    };
    const left = cutInfo(leftCue, object, aim);
    expect(left.degrees).toBeCloseTo(30, 5);
    expect(left.direction).toBe("left");
  });

  it("labels the canonical fractions", () => {
    expect(fractionLabel(ballFraction(0))).toBe("full");
    expect(fractionLabel(ballFraction(Math.asin(0.25) * (180 / Math.PI)))).toBe("¾");
    expect(fractionLabel(ballFraction(30))).toBe("½");
    expect(fractionLabel(ballFraction(Math.asin(0.75) * (180 / Math.PI)))).toBe("¼");
    expect(fractionLabel(ballFraction(70))).toBe("thin");
  });
});

describe("tangent line", () => {
  it("leaves on the 90° tangent, on the incoming side", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const ghost = ghostBall(object, aim);
    const theta = (30 * Math.PI) / 180;
    const cue = {
      x: ghost.x - Math.cos(theta) * 12,
      y: ghost.y - Math.sin(theta) * 12,
    };
    const info = cutInfo(cue, object, aim);
    const tangent = stunDeparture(info.v, info.u);
    expect(tangent).not.toBeNull();
    expect(Math.abs(dot(tangent!, info.u))).toBeLessThan(1e-9);
    expect(dot(tangent!, info.v)).toBeCloseTo(Math.sin(theta), 6);
  });

  it("follows forward and draws backward on a straight hit, and soft spin bends more than hard", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const info = cutInfo({ x: -10, y: 0 }, object, aim);
    const follow = departureDirection(info.v, info.u, 1, 0, "medium")!;
    const draw = departureDirection(info.v, info.u, -1, 0, "medium")!;
    expect(dot(follow, info.u)).toBeGreaterThan(0.95);
    expect(dot(draw, info.u)).toBeLessThan(-0.95);

    const ghost = ghostBall(object, aim);
    const theta = (30 * Math.PI) / 180;
    const cut = cutInfo(
      { x: ghost.x - Math.cos(theta) * 12, y: ghost.y - Math.sin(theta) * 12 },
      object,
      aim,
    );
    const soft = departureDirection(cut.v, cut.u, 1, 0, "soft")!;
    const hard = departureDirection(cut.v, cut.u, 1, 0, "hard")!;
    const stun = stunDeparture(cut.v, cut.u)!;
    expect(Math.abs(dot(stun, cut.u))).toBeLessThan(1e-9);
    expect(dot(soft, cut.u)).toBeGreaterThan(dot(hard, cut.u));
    expect(dot(hard, cut.u)).toBeGreaterThan(0.05);
  });

  it("keeps throw compensation one diameter away and off the pure ghost", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const ghost = ghostBall(object, aim);
    const theta = (30 * Math.PI) / 180;
    const cue = {
      x: ghost.x - Math.cos(theta) * 12,
      y: ghost.y - Math.sin(theta) * 12,
    };
    const shifted = compensatedAim(cue, object, aim);
    const thrownGhost = ghostBall(object, shifted);
    expect(len(sub(thrownGhost, object))).toBeCloseTo(BALL_DIAMETER_IN, 6);
    expect(len(sub(thrownGhost, ghost))).toBeGreaterThan(0.05);
  });
});

describe("pockets, scratches, and blocks", () => {
  it("sends a centered ray through a side-pocket window", () => {
    expect(rayHitsWindow({ x: 20, y: 50 }, { x: -1, y: 0 }, left.jawA, left.jawB, 1.125)).toBe(true);
    expect(rayHitsWindow({ x: 20, y: 80 }, { x: -1, y: 0 }, left.jawA, left.jawB, 1.125)).toBe(false);
  });

  it("scratches in a side pocket and a corner, and bounces off open cushion", () => {
    const side = traceCuePath({ x: 25, y: 50 }, { x: -1, y: 0 }, 40, 50, 100, pockets, [], 0);
    expect(side.scratches).toBe(true);
    expect(side.scratchPocketId).toBe("left-side");

    const corner = traceCuePath(
      { x: 20, y: 20 },
      normalize({ x: -1, y: -1 }),
      50,
      50,
      100,
      pockets,
      [],
      0,
    );
    expect(corner.scratches).toBe(true);
    expect(corner.scratchPocketId).toBe("near-left");

    const bounce = traceCuePath({ x: 25, y: 40 }, { x: 0, y: -1 }, 80, 50, 100, pockets, [], 0);
    expect(bounce.scratches).toBe(false);
    expect(bounce.points.length).toBeGreaterThanOrEqual(3);
    expect(Math.min(...bounce.points.map((p) => p.y))).toBeLessThan(3);
    expect(bounce.points[bounce.points.length - 1].y).toBeGreaterThan(10);
  });

  it("calls a straight-in shot makeable, and a ball on the aim line blocks it", () => {
    const open = solveShot(
      base({
        cue: { x: 28, y: 50 },
        object: { x: 12, y: 50 },
        pocket: left,
      }),
    );
    expect(open.enters).toBe(true);
    expect(open.makeable).toBe(true);
    expect(open.cutDeg).toBeLessThan(1);
    expect(open.toleranceDeg).toBeGreaterThan(0.3);
    expect(open.stopsAtContact).toBe(true);
    expect(open.cueDistanceIn).toBeLessThan(0.5);

    const blocked = solveShot(
      base({
        cue: { x: 36, y: 50 },
        object: { x: 16, y: 50 },
        extras: [{ x: 28, y: 50 }],
        pocket: left,
      }),
    );
    expect(blocked.blocked?.phase).toBe("aim");
    expect(blocked.makeable).toBe(false);
  });

  it("gives a close straight shot more aim tolerance than a long one", () => {
    const easy = solveShot(base({ cue: { x: 18, y: 50 }, object: { x: 8, y: 50 }, pocket: left }));
    const hard = solveShot(base({ cue: { x: 47, y: 50 }, object: { x: 36, y: 50 }, pocket: left }));
    expect(easy.makeable).toBe(true);
    expect(hard.makeable).toBe(true);
    expect(easy.toleranceDeg).toBeGreaterThan(hard.toleranceDeg);
    expect(easy.toleranceDeg).toBeGreaterThan(0.4);
  });

  it("runs the cue ball forward on follow and back into a scratch when the pocket is in front", () => {
    const follow = solveShot(
      base({
        cue: { x: 47, y: 50 },
        object: { x: 40, y: 50 },
        pocket: left,
        spin: { x: 0, y: 1 },
        speed: "firm",
      }),
    );
    expect(follow.stopsAtContact).toBe(false);
    expect(follow.cueDistanceIn).toBeGreaterThan(20);
    expect(follow.scratches).toBe(true);
    expect(follow.scratchPocketId).toBe("left-side");
  });

  it("still treats the near corner as a pocket from a diagonal", () => {
    const shot = solveShot(
      base({
        cue: { x: 24, y: 28 },
        object: { x: 12, y: 14 },
        pocket: nearLeft,
      }),
    );
    expect(shot.enters).toBe(true);
    expect(shot.cutDeg).toBeLessThan(8);
  });
});
````

### shotline/src/lines.test.ts

````ts
import { describe, expect, it } from "vitest";
import { easeAmount, easePoints } from "./lines.ts";

describe("line easing", () => {
  it("moves part of the way in one frame and snaps when the path changes shape", () => {
    const from = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    const to = [{ x: 0, y: 0 }, { x: 10, y: 10 }];
    const mid = easePoints(from, to, 0.5);
    expect(mid[1].y).toBeCloseTo(5, 5);
    expect(mid[0]).toEqual({ x: 0, y: 0 });

    const snapped = easePoints(from, [{ x: 1, y: 1 }], 0.5);
    expect(snapped).toEqual([{ x: 1, y: 1 }]);
  });

  it("stays between 0 and 1 and is larger for a longer frame", () => {
    const small = easeAmount(8);
    const larger = easeAmount(32);
    expect(small).toBeGreaterThan(0);
    expect(larger).toBeGreaterThan(small);
    expect(larger).toBeLessThan(1);
    expect(easeAmount(10_000)).toBeCloseTo(easeAmount(48), 5);
  });
});
````

### shotline/src/selection.test.ts

````ts
import { describe, expect, it } from "vitest";
import { stepAfterPlace, tapTarget } from "./selection.ts";

describe("ball tap flow", () => {
  it("sets the cue first, then the object, and does not go back to the cue", () => {
    expect(tapTarget("cue", false, false)).toBe("cue");
    expect(stepAfterPlace("cue")).toBe("object");
    expect(tapTarget("object", true, false)).toBe("object");
    expect(stepAfterPlace("object")).toBe("pocket");
    expect(tapTarget("pocket", true, false)).toBe("pocket");
    expect(stepAfterPlace("pocket")).toBe("pocket");
  });

  it("uses the object ball when the cue is already set, even if the chip was left on Cue", () => {
    expect(tapTarget("cue", true, false)).toBe("object");
  });

  it("keeps replacing the cue only when the Cue chip was chosen on purpose", () => {
    expect(tapTarget("cue", true, true)).toBe("cue");
    expect(stepAfterPlace("cue")).toBe("object");
  });
});
````

## Part B: Site server code that serves and protects `/admin/shotline/`

### src/shotline.js

````js
// Admin-only static app served at /admin/shotline/.
// The admin dashboard keeps the token in localStorage and sends it as a bearer on /api/admin.
// A browser navigation cannot send that header, so a successful admin request also sets an
// HttpOnly cookie scoped to this path. The cookie is an HMAC of the existing admin token
// plus an expiry and a generation; it is not a second password. Logout bumps the generation,
// which rejects cookies that a browser keeps sending.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PREFIX = '/admin/shotline';
const COOKIE = 'bat_shotline';
const MAX_AGE = 30 * 24 * 60 * 60;
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'shotline', 'dist');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// Camera stays allowed on this route (Permissions-Policy camera=(self), media-src includes blob).
// The site-wide CSP only allows Google fonts, which would block the app's own font files,
// so this route replaces that policy instead of loosening it for the rest of the site.
const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: data:",
  "font-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "worker-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
].join('; ');

export function isShotlinePath(pathname) {
  return pathname === PREFIX || pathname.startsWith(PREFIX + '/');
}

export function contentType(file) {
  return TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

export function privateHeaders() {
  return {
    'Cache-Control': 'private, no-store',
    'Content-Security-Policy': CSP,
    'Permissions-Policy': 'camera=(self)',
    'Referrer-Policy': 'no-referrer',
    'Vary': 'Cookie, Authorization',
    'X-Robots-Tag': 'noindex, nofollow',
  };
}

function ensureGen(db) {
  db.exec('CREATE TABLE IF NOT EXISTS shotline_session (id INTEGER PRIMARY KEY, gen INTEGER NOT NULL)');
  db.prepare('INSERT OR IGNORE INTO shotline_session (id, gen) VALUES (1, 1)').run();
  return db.prepare('SELECT gen FROM shotline_session WHERE id = 1').get().gen;
}

export function endSession(db) {
  const gen = ensureGen(db);
  db.prepare('UPDATE shotline_session SET gen = ? WHERE id = 1').run(gen + 1);
}

function sign(token, exp, gen) {
  const body = `v1.${exp}.${gen}`;
  const mac = crypto.createHmac('sha256', token).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function readCookie(req) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    if (part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return '';
}

// Returns { exp, gen } when the cookie was minted from this admin token and has not expired.
export function readSession(req, token) {
  if (!token) return null;
  const raw = readCookie(req);
  const m = /^v1\.(\d+)\.(\d+)\.([A-Za-z0-9_-]{43})$/.exec(raw);
  if (!m) return null;
  const exp = Number(m[1]);
  const gen = Number(m[2]);
  if (!Number.isSafeInteger(exp) || !Number.isSafeInteger(gen)) return null;
  if (exp < Math.floor(Date.now() / 1000)) return null;
  const expected = crypto.createHmac('sha256', token).update(`v1.${m[1]}.${m[2]}`).digest('base64url');
  const got = Buffer.from(m[3]);
  const want = Buffer.from(expected);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  return { exp, gen };
}

export function cookieOk(req, db, token) {
  const session = readSession(req, token);
  if (!session) return false;
  try { return session.gen === ensureGen(db); }
  catch { return false; }
}

function cookieAttrs(secure, extra) {
  return [`Path=${PREFIX}`, 'HttpOnly', 'SameSite=Strict', secure ? 'Secure' : '', extra].filter(Boolean).join('; ');
}

export function sessionCookie(db, token, { secure = false } = {}) {
  if (!token) return clearCookie({ secure });
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const value = sign(token, exp, ensureGen(db));
  return `${COOKIE}=${value}; ${cookieAttrs(secure, `Max-Age=${MAX_AGE}`)}`;
}

export function clearCookie({ secure = false } = {}) {
  return `${COOKIE}=; ${cookieAttrs(secure, 'Max-Age=0')}`;
}

// Absolute path of a built file, or null when the URL escapes the build folder.
export function resolveFile(pathname) {
  let rel = pathname.slice(PREFIX.length).replace(/^\/+/, '');
  try { rel = decodeURIComponent(rel); } catch { return null; }
  if (rel.includes('\0')) return null;
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  if (rel.split('/').some(part => part === '' || part === '.' || part === '..')) return null;
  let root = DIST;
  try { root = fs.realpathSync(DIST); } catch { return null; }
  const file = path.resolve(root, rel);
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  let real = file;
  try { real = fs.realpathSync(file); } catch { return null; }
  if (real !== root && !real.startsWith(root + path.sep)) return null;
  try {
    if (!fs.statSync(real).isFile()) return null;
  } catch { return null; }
  return real;
}
````

### server.js

````js
import { loadEnvFile, getConfig } from './src/config.js';
import { openDb } from './src/db.js';
import { createApp } from './src/app.js';
import { applyDataFixes } from './src/datafixes.js';
import { makeListLogger } from './src/maillist.js';

loadEnvFile();
const cfg = getConfig();
if (!cfg.adminToken || cfg.adminToken.startsWith('change-me')) console.warn('Warning: set a real ADMIN_TOKEN in .env before going live.');
const db = openDb(cfg.dbPath);
applyDataFixes(db, m => console.log(new Date().toISOString(), m));
const server = createApp(db, cfg, { log: m => console.log(new Date().toISOString(), m) });

server.listen(cfg.port, () => console.log(`Billiard Action Time running at ${cfg.publicUrl} (port ${cfg.port})`));

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.flushPageviews?.();
    process.exit(0);
  });
}

if (cfg.source.url && cfg.syncIntervalMinutes > 0) {
  const tick = () => server.syncNow().catch(e => console.error('sync error', e));
  setTimeout(tick, 5000);
  setInterval(tick, cfg.syncIntervalMinutes * 60_000).unref();
  console.log(`Syncing "${cfg.source.name}" every ${cfg.syncIntervalMinutes} minutes`);
} else {
  console.log('Automatic sync is off (set SOURCE_URL and SYNC_INTERVAL_MINUTES to turn it on)');
}
if (cfg.anthropicKey) console.log('Flyer reading is ON (ANTHROPIC_API_KEY is set)');
else console.log('Flyer reading is OFF -- set ANTHROPIC_API_KEY in .env to turn it on');
// Announce new pages to search engines (IndexNow) a few minutes after start, then every 6 hours.
setTimeout(() => server.indexNow().catch(e => console.error('IndexNow error', e.message)), 180_000).unref();
setInterval(() => server.indexNow().catch(e => console.error('IndexNow error', e.message)), 6 * 3600_000).unref();
// Once a day (6:25-6:35 AM Detroit) log the subscriber list for the morning email task, see src/maillist.js.
const logMailList = makeListLogger(db, line => console.log(line));
setInterval(() => { try { logMailList(); } catch (e) { console.error('mail list error', e.message); } }, 120_000).unref();
````

### package.json

````json
{
  "name": "billiard-action-time",
  "version": "0.1.0",
  "private": true,
  "description": "Pool tournament directory with an automatic sync from your existing tournament site.",
  "type": "module",
  "engines": { "node": ">=22.13" },
  "scripts": {
    "start": "node server.js",
    "dev": "node --watch server.js",
    "sync": "node Src/sync-cli.js",
    "geocode": "node Src/geocode-cli.js",
    "test": "node --test --no-warnings \"test/*.test.js\""
  }
}
````

### railway.json

````json
{
  "$schema": "https://railway.app/railway.schema.json",
  "build": { "builder": "NIXPACKS" },
  "deploy": {
    "startCommand": "node server.js",
    "healthcheckPath": "/api/health",
    "healthcheckTimeout": 100,
    "restartPolicyType": "ON_FAILURE"
  }
}
````

### public/sw.js  (site service worker: leaves /admin/ alone)

````js
// Minimal service worker: lets phones "Add to Home Screen" as an app. It does not cache pages,
// so visitors always see today's tournaments; when offline it shows a short notice instead of an error.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  // Leave /admin/ to its own worker. This one does not cache, but its offline page must not replace that app.
  if (new URL(e.request.url).pathname.startsWith('/admin/')) return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title>' +
    '<p style="font:18px system-ui;padding:24px">You are offline. Reconnect to see the latest pool tournaments.</p>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
````

### test/admin-tool.test.js

````js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { getConfig } from '../src/config.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'shotline', 'dist');

function start(adminToken, publicUrl = 'http://127.0.0.1:3000') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotline-'));
  const db = openDb(path.join(dir, 't.db'));
  const cfg = getConfig({ ADMIN_TOKEN: adminToken, PUBLIC_URL: publicUrl, PORT: '0' });
  const server = createApp(db, cfg);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

const bearer = token => ({ authorization: 'Bearer ' + token });

test('admin tool is closed without the admin session and open with it', async () => {
  assert.ok(fs.existsSync(path.join(dist, 'index.html')), 'shotline/dist is missing; run npm run build in shotline/');
  const token = 'test-admin-token-value';
  const { server, base } = await start(token);
  try {
    const paths = [
      '/admin/shotline',
      '/admin/shotline/',
      '/admin/shotline/index.html',
      '/admin/shotline/sw.js',
      '/admin/shotline/manifest.webmanifest',
      '/admin/shotline/favicon.svg',
      '/admin/shotline/sample/table.jpg',
      '/admin/shotline/sample/table.json',
      '/admin/shotline/icons/icon-512.png',
      '/admin/shotline/does-not-exist.js',
    ];
    const assets = fs.readdirSync(path.join(dist, 'assets')).filter(name => !name.endsWith('.map'));
    assert.ok(assets.length > 0);
    for (const name of assets) paths.push('/admin/shotline/assets/' + name);

    const adminDenied = await fetch(base + '/api/admin/summary');
    const adminBody = await adminDenied.text();
    assert.equal(adminDenied.status, 401);
    for (const p of paths) {
      const anon = await fetch(base + p);
      const body = await anon.text();
      assert.equal(anon.status, 401, p);
      assert.equal(body, adminBody, p);
      assert.equal(body.includes('Shot Line'), false, p);
      assert.equal(anon.headers.get('content-type') || '', adminDenied.headers.get('content-type'));
      const wrong = await fetch(base + p, { headers: bearer('nope') });
      assert.equal(wrong.status, 401, p);
      const badCookie = await fetch(base + p, { headers: { cookie: 'bat_shotline=v1.9999999999.1.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } });
      assert.equal(badCookie.status, 401, p);
    }

    const page = await fetch(base + '/admin/shotline/', { headers: bearer(token) });
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.match(html, /<title>Shot Line/);
    assert.match(html, /noindex, nofollow/);
    assert.match(html, /\/admin\/shotline\/assets\//);
    assert.equal(page.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.match(page.headers.get('cache-control'), /private, no-store/);
    assert.match(page.headers.get('permissions-policy'), /camera=\(self\)/);
    assert.doesNotMatch(page.headers.get('permissions-policy'), /camera=\(\)/);
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /media-src 'self' blob: data:/);
    assert.match(csp, /font-src 'self'/);
    assert.match(csp, /script-src 'self'/);
    assert.doesNotMatch(csp, /camera/);
    const setCookie = page.headers.get('set-cookie') || '';
    assert.match(setCookie, /bat_shotline=v1\.\d+\.\d+\.[A-Za-z0-9_-]{43}/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Path=\/admin\/shotline/);
    assert.doesNotMatch(setCookie, /Secure/);
    assert.equal(setCookie.includes(token), false);

    const home = await fetch(base + '/');
    const homeHtml = await home.text();
    assert.equal(home.status, 200);
    assert.equal(homeHtml.includes('/admin/shotline'), false);
    assert.equal(home.headers.get('permissions-policy'), null);
    assert.match(home.headers.get('content-security-policy'), /fonts\.gstatic\.com/);
    assert.doesNotMatch(home.headers.get('content-security-policy'), /media-src/);

    for (const name of ['sw.js', 'manifest.webmanifest', 'favicon.svg', 'sample/table.jpg', 'sample/table.json', 'icons/icon-192.png', ...assets.map(n => 'assets/' + n)]) {
      const res = await fetch(base + '/admin/shotline/' + name, { headers: bearer(token) });
      assert.equal(res.status, 200, name);
      assert.match(res.headers.get('cache-control'), /private, no-store/, name);
      assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow', name);
      assert.match(res.headers.get('permissions-policy'), /camera=\(self\)/, name);
      const bytes = Buffer.from(await res.arrayBuffer());
      assert.ok(bytes.length > 0, name);
      if (name === 'sample/table.jpg') assert.equal(bytes[0], 0xff);
      if (name === 'manifest.webmanifest') {
        const manifest = JSON.parse(bytes.toString('utf8'));
        assert.equal(manifest.start_url, '/admin/shotline/');
        assert.equal(manifest.scope, '/admin/shotline/');
        for (const icon of manifest.icons) assert.ok(icon.src.startsWith('/admin/shotline/'));
      }
      if (name === 'sw.js') {
        const sw = bytes.toString('utf8');
        assert.match(sw, /\/admin\/shotline/);
        assert.match(sw, /status === 401/);
        assert.doesNotMatch(sw, /cache\.addAll\(\["\/"/);
      }
    }

    const sample = await fetch(base + '/admin/shotline/sample/table.json', { headers: bearer(token) });
    const sampleJson = await sample.json();
    assert.equal(sampleJson.image, 'table.jpg');

    const summary = await fetch(base + '/api/admin/summary', { headers: bearer(token) });
    assert.equal(summary.status, 200);
    const minted = summary.headers.get('set-cookie') || '';
    const cookie = minted.split(';')[0];
    assert.match(cookie, /^bat_shotline=/);
    const withCookie = await fetch(base + '/admin/shotline/sw.js', { headers: { cookie } });
    assert.equal(withCookie.status, 200);
    assert.match(await withCookie.text(), /shot-line-v2/);

    const loggedOut = await fetch(base + '/api/admin/logout', { method: 'POST', headers: { cookie } });
    assert.equal(loggedOut.status, 200);
    const cleared = loggedOut.headers.get('set-cookie') || '';
    assert.match(cleared, /bat_shotline=;/);
    assert.match(cleared, /Max-Age=0/);
    assert.match(cleared, /Path=\/admin\/shotline/);
    const after = await fetch(base + '/admin/shotline/', { headers: { cookie } });
    assert.equal(after.status, 401);
    assert.equal(await after.text(), adminBody);
    const stillToken = await fetch(base + '/admin/shotline/favicon.svg', { headers: bearer(token) });
    assert.equal(stillToken.status, 200);

    const sneak = await fetch(base + '/admin/shotline/%2e%2e/%2e%2e/package.json', { headers: bearer(token) });
    assert.notEqual(sneak.status, 200);
    const sneakBody = await sneak.text();
    assert.equal(sneakBody.includes('"billiard-action-time"'), false);

    const robots = await fetch(base + '/robots.txt');
    const robotsTxt = await robots.text();
    assert.equal(robots.status, 200);
    assert.equal(robotsTxt.toLowerCase().includes('shotline'), false);
    assert.equal(robotsTxt.includes('/admin'), false);
    const sitemap = await fetch(base + '/sitemap.xml');
    const xml = await sitemap.text();
    assert.equal(sitemap.status, 200);
    assert.equal(xml.includes('shotline'), false);
    const feed = await fetch(base + '/feed.xml');
    assert.equal((await feed.text()).includes('shotline'), false);

    const appJs = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
    assert.equal((appJs.match(/href="\/admin\/shotline\/"/g) || []).length, 1);
    assert.equal(fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8').includes('/admin/shotline'), false);
    assert.match(fs.readFileSync(path.join(root, 'public', 'sw.js'), 'utf8'), /startsWith\('\/admin\/'\)/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('admin tool stays closed when the admin token is not set', async () => {
  const { server, base } = await start('');
  try {
    const api = await fetch(base + '/api/admin/summary');
    const page = await fetch(base + '/admin/shotline/');
    assert.equal(api.status, 403);
    assert.equal(page.status, 403);
    assert.equal(await page.text(), await api.text());
    assert.match(await (await fetch(base + '/api/admin/summary')).text(), /ADMIN_TOKEN/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('https admin session cookie is marked Secure', async () => {
  const token = 'test-admin-token-value';
  const { server, base } = await start(token, 'https://billiardactiontime.com');
  try {
    const res = await fetch(base + '/api/admin/summary', { headers: bearer(token) });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('set-cookie') || '', /Secure/);
    const page = await fetch(base + '/');
    assert.equal((await page.text()).includes('/admin/shotline'), false);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
````

## Part C: Excerpts from the main site router `src/app.js` (verbatim)

`src/app.js` is ~1,170 lines and mostly unrelated to Shot Line. These are the exact excerpts that import, gate, and wire Shot Line. Line numbers are from the commit above.

### src/app.js (lines 1-6): Node built-in imports

````js
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
````

### src/app.js (line 48): import of the Shot Line gate module

````js
import * as SL from './shotline.js';
````

### src/app.js (lines 54-58): site-wide security headers / CSP (the Shot Line route replaces the CSP with its own)

````js
// Google AdSense needs its script hosts, ad frames and reporting endpoints; everything else stays same-origin
// (inline scripts remain blocked).
const ADS = 'https://pagead2.googlesyndication.com https://tpc.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://www.googletagservices.com https://adservice.google.com https://www.google.com https://*.gstatic.com https://*.adtrafficquality.google https://fundingchoicesmessages.google.com';
const CSP = `default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-eval' ${ADS}; frame-src ${ADS} https://*.google.com https://www.youtube-nocookie.com; connect-src 'self' ${ADS} https://*.google.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;
const SECURITY = { 'Strict-Transport-Security': 'max-age=31536000', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': CSP };
````

### src/app.js (lines 67-72): bearer-token check

````js
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
function tokenOk(req, expected) {
  if (!expected) return false;
  const m = String(req.headers.authorization || '').match(/^Bearer (.+)$/);
  return !!m && crypto.timingSafeEqual(sha(m[1]), sha(expected));
}
````

### src/app.js (line 74): HTTP error type used by the gate

````js
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
````

### src/app.js (lines 86-98): response helpers (`send`, `json`)

````js
function send(req, res, status, body, headers = {}) {
  const h = { ...SECURITY, ...headers };
  if (/^text\/html/.test(h['Content-Type'] || '')) body = versionAssets(Buffer.isBuffer(body) ? body.toString('utf8') : String(body));
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  for (const k of Object.keys(h)) if (h[k] == null) delete h[k];   // a route can drop a default header (embeds drop X-Frame-Options)
  if (buf.length > 1024 && /gzip/.test(req.headers['accept-encoding'] || '') && /json|text|javascript|svg|xml/.test(h['Content-Type'] || '')) {
    res.writeHead(status, { ...h, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
    return res.end(zlib.gzipSync(buf));
  }
  res.writeHead(status, h);
  res.end(buf);
}
const json = (req, res, status, obj, headers = {}) => send(req, res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', ...headers });
````

### src/app.js (line 153): admin check for `/api/admin/*`

````js
  const admin = req => { if (!tokenOk(req, cfg.adminToken)) throw new HttpError(cfg.adminToken ? 401 : 403, cfg.adminToken ? 'Invalid admin token' : 'Admin is disabled until ADMIN_TOKEN is set'); };
````

### src/app.js (lines 256-274): the Shot Line route and its gate (first check inside `route`)

````js
  async function route(req, res) {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname, m = req.method;
    let x;
    // www.billiardactiontime.com -> billiardactiontime.com (one address for visitors and search engines).
    if (/^www\./i.test(req.headers.host || '') && /^https:\/\/(?!www\.)/.test(cfg.publicUrl)) { res.writeHead(301, { Location: cfg.publicUrl + req.url, 'Cache-Control': 'public, max-age=86400', 'Strict-Transport-Security': 'max-age=31536000' }); return res.end(); }

    // Private admin tool. Same gate as /api/admin: no token, no files. Checked before the public
    // static handler so nothing under this path can be served from public/.
    if (SL.isShotlinePath(p)) {
      const secure = cfg.publicUrl.startsWith('https://');
      if (!cfg.adminToken) throw new HttpError(403, 'Admin is disabled until ADMIN_TOKEN is set');
      if (!tokenOk(req, cfg.adminToken) && !SL.cookieOk(req, db, cfg.adminToken)) throw new HttpError(401, 'Invalid admin token');
      const headers = { ...SL.privateHeaders(), 'Set-Cookie': SL.sessionCookie(db, cfg.adminToken, { secure }) };
      if (m !== 'GET' && m !== 'HEAD') return json(req, res, 404, { error: 'Not found' }, headers);
      const file = SL.resolveFile(p);
      if (!file) return json(req, res, 404, { error: 'Not found' }, headers);
      return send(req, res, 200, fs.readFileSync(file), { 'Content-Type': SL.contentType(file), ...headers });
    }
````

### src/app.js (lines 661-670): logout clears the Shot Line session; admin API calls mint the Shot Line cookie

````js
    // Clears the tool session. Does not require the bearer: it only drops a cookie, it does not grant access.
    if (m === 'POST' && p === '/api/admin/logout') {
      try { SL.endSession(db); } catch { /* still tell the browser to drop the cookie */ }
      return json(req, res, 200, { ok: true }, { 'Cache-Control': 'no-store', 'Set-Cookie': SL.clearCookie({ secure: cfg.publicUrl.startsWith('https://') }) });
    }

    if (p.startsWith('/api/admin/')) {
      admin(req);
      // Lets the dashboard link open the tool: the browser will send this cookie on /admin/shotline only.
      if (cfg.adminToken) res.setHeader('Set-Cookie', SL.sessionCookie(db, cfg.adminToken, { secure: cfg.publicUrl.startsWith('https://') }));
````

### src/app.js (lines 1138-1143): HTTP server: turns thrown HttpError (401/403) into the response

````js
  const server = http.createServer((req, res) => {
    route(req, res).catch(e => {
      if (e instanceof HttpError) return json(req, res, e.status, { error: e.message });
      log('request error: ' + (e.stack || e));
      json(req, res, 500, { error: 'Something went wrong' });
    });
````

### public/app.js (line 1128): the admin dashboard's "Shot Line" link

````js
        <span><a class="btn btn-out btn-sm" href="/admin/shotline/">Shot Line</a> <a class="btn btn-out btn-sm" href="#/admin/activity">Automation Activity</a> <button class="btn btn-out btn-sm" id="logoutBtn">Log Out</button></span></div>
````

### public/app.js (lines 1273-1287): dashboard Log Out clears the Shot Line caches and service worker

````js
    document.getElementById('logoutBtn').addEventListener('click', () => {
      const finish = () => { localStorage.removeItem('bat_admin_token'); render(); };
      (async () => {
        try { await fetch('/api/admin/logout', { method: 'POST', signal: AbortSignal.timeout(4000) }); } catch { /* still drop the local token */ }
        try {
          if (window.caches) {
            const keys = await caches.keys();
            await Promise.all(keys.filter(k => k.startsWith('shot-line')).map(k => caches.delete(k)));
          }
          if (navigator.serviceWorker) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.filter(r => r.scope.includes('/admin/shotline')).map(r => r.unregister()));
          }
        } catch { /* the server already rejected the cookie */ }
      })().finally(finish);
````

