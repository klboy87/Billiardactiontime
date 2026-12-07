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
