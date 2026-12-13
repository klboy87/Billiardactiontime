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
5. Tap the **cue ball**, then the **object ball**. The next tap moves on by itself. Drag a ball to move it. **Ball**, under More, drops extra balls that can block a shot. **Frame** lets you drag a corner if the cushion frame needs a nudge. **Degrees** stays off until you turn it on; the angle numbers then sit on the cloth.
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
- Ball positions are the ones you tap. A tap near a ball snaps to its center. The white frame is the inner rubber, and **Frame** is there when a corner needs a nudge.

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
