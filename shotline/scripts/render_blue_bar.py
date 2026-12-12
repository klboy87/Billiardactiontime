#!/usr/bin/env python3
"""Blue-cloth bar box used to check Shot Line on a phone-sized photo."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / "public" / "fixtures"
WIDTH_IN, LENGTH_IN = 39.0, 78.0
BALL_R = 1.125
IMAGE_W, IMAGE_H = 1080, 1440
CORNERS = np.array([[90, 1288], [990, 1312], [812, 292], [268, 262]], dtype=float)
BALLS = [
    {"at": (8.0, 12.0), "color": (232, 186, 42)},
    {"at": (24.0, 6.0), "color": (246, 242, 230)},
    {"at": (18.0, 16.0), "color": (236, 232, 220)},
    {"at": (24.0, 48.0), "color": (186, 42, 48)},
    {"at": (16.0, 28.0), "color": (36, 64, 150)},
]


def homography(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    rows = []
    for (x, y), (X, Y) in zip(src, dst):
        rows.append([x, y, 1, 0, 0, 0, -X * x, -X * y, -X])
        rows.append([0, 0, 0, x, y, 1, -Y * x, -Y * y, -Y])
    _, _, vt = np.linalg.svd(np.asarray(rows, dtype=float))
    h = vt[-1].reshape(3, 3)
    return h / h[2, 2]


def apply(h: np.ndarray, x: np.ndarray, y: np.ndarray):
    tx = h[0, 0] * x + h[0, 1] * y + h[0, 2]
    ty = h[1, 0] * x + h[1, 1] * y + h[1, 2]
    tw = h[2, 0] * x + h[2, 1] * y + h[2, 2]
    return tx / tw, ty / tw


def main() -> None:
    table = np.array([[0, 0], [WIDTH_IN, 0], [WIDTH_IN, LENGTH_IN], [0, LENGTH_IN]], dtype=float)
    to_table = np.linalg.inv(homography(table, CORNERS))
    ys, xs = np.mgrid[0:IMAGE_H, 0:IMAGE_W]
    tx, ty = apply(to_table, xs.astype(float), ys.astype(float))
    margin = 6.2
    in_frame = (tx >= -margin) & (tx <= WIDTH_IN + margin) & (ty >= -margin) & (ty <= LENGTH_IN + margin)
    felt = (tx >= 0) & (tx <= WIDTH_IN) & (ty >= 0) & (ty <= LENGTH_IN)
    holes = np.zeros((IMAGE_H, IMAGE_W), dtype=bool)
    hole_specs = [
        (-1.15, -1.15, 3.2),
        (WIDTH_IN + 1.15, -1.15, 3.2),
        (WIDTH_IN + 1.15, LENGTH_IN + 1.15, 3.2),
        (-1.15, LENGTH_IN + 1.15, 3.2),
        (-1.6, LENGTH_IN / 2, 2.7),
        (WIDTH_IN + 1.6, LENGTH_IN / 2, 2.7),
    ]
    for cx, cy, radius in hole_specs:
        holes |= (tx - cx) ** 2 + (ty - cy) ** 2 < radius**2
    wood = in_frame & ~felt & ~holes
    rng = np.random.default_rng(7)
    cloth = np.asarray(
        Image.fromarray((rng.random((IMAGE_H // 5, IMAGE_W // 5)) * 255).astype(np.uint8)).resize(
            (IMAGE_W, IMAGE_H), Image.Resampling.BILINEAR
        ),
        dtype=float,
    ) / 255.0
    grain = np.asarray(
        Image.fromarray((rng.random((IMAGE_H // 2, max(8, IMAGE_W // 16))) * 255).astype(np.uint8)).resize(
            (IMAGE_W, IMAGE_H), Image.Resampling.BILINEAR
        ),
        dtype=float,
    ) / 255.0
    light = np.exp(-((tx - 18) ** 2) / (2 * 22**2) - ((ty - 28) ** 2) / (2 * 36**2))
    edge = np.minimum(np.minimum(tx, WIDTH_IN - tx), np.minimum(ty, LENGTH_IN - ty))
    edge_shade = np.clip(edge / 8.0, 0, 1)
    img = np.zeros((IMAGE_H, IMAGE_W, 3), dtype=float)
    floor_y = ys / IMAGE_H
    img[:] = (16 + 22 * (1 - floor_y))[..., None] * np.array([0.55, 0.38, 0.22])
    img += rng.normal(0, 2.4, (IMAGE_H, IMAGE_W, 1))
    wood_col = np.array([98, 58, 32], dtype=float) * (0.58 + 0.6 * grain)[..., None]
    wood_col *= 0.5 + 0.65 * np.clip(light, 0, 1)[..., None]
    img[wood] = wood_col[wood]
    felt_rgb = np.array([36, 92, 176], dtype=float) * (0.42 + 0.72 * np.clip(light, 0, 1))[..., None]
    felt_rgb *= (0.9 + 0.16 * cloth)[..., None]
    felt_rgb *= (0.62 + 0.38 * edge_shade)[..., None]
    nose = felt & (edge < 0.55)
    felt_rgb[nose] = felt_rgb[nose] * 0.55 + np.array([210, 176, 110]) * 0.45
    img[felt] = felt_rgb[felt]
    for mark_y in (19.5, 39.0, 58.5):
        for mark_x in (-2.3, WIDTH_IN + 2.3):
            diamond = (np.abs(tx - mark_x) / 0.85 + np.abs(ty - mark_y) / 0.48) < 1
            img[diamond & wood] = np.array([228, 210, 176])
    spot = (tx - WIDTH_IN / 2) ** 2 + (ty - LENGTH_IN * 0.25) ** 2 < 0.18**2
    img[spot & felt] = np.array([230, 224, 206])

    def paint_ball(cx: float, cy: float, color: tuple[int, int, int]) -> None:
        dx = tx - cx
        dy = ty - cy
        radius = np.sqrt(dx * dx + dy * dy)
        coverage = np.clip((BALL_R - radius) / 0.06, 0, 1)
        shadow = np.clip((BALL_R * 1.2 - np.sqrt((tx - cx - 0.25) ** 2 + (ty - cy - 0.38) ** 2)) / 0.32, 0, 1)
        shadow *= (radius > BALL_R).astype(float)
        img[:] = img * (1 - 0.45 * shadow)[..., None]
        rr = np.clip(radius / BALL_R, 0, 1)
        nz = np.sqrt(np.clip(1 - rr * rr, 0, 1))
        nx = np.divide(dx, BALL_R, out=np.zeros_like(dx), where=radius > 1e-6)
        ny = np.divide(dy, BALL_R, out=np.zeros_like(dy), where=radius > 1e-6)
        lam = np.clip(nx * -0.25 + ny * -0.48 + nz * 0.82, 0, 1)
        shaded = np.array(color, dtype=float) * (0.2 + 1.02 * lam)[..., None]
        spec = np.clip(lam - 0.74, 0, 1) ** 2
        shaded = np.clip(shaded + (240 * spec)[..., None], 0, 255)
        rim = (radius > BALL_R * 0.9) & (coverage > 0)
        shaded[rim] *= 0.7
        cov = coverage[..., None]
        img[:] = img * (1 - cov) + shaded * cov

    for ball in BALLS:
        paint_ball(*ball["at"], ball["color"])
    img[holes] = (8, 9, 11)
    rim = np.zeros_like(holes)
    for cx, cy, radius in hole_specs:
        rim |= ((tx - cx) ** 2 + (ty - cy) ** 2 < (radius + 0.5) ** 2) & ~holes
    img[rim & in_frame] = img[rim & in_frame] * 0.35 + np.array([28, 20, 14]) * 0.65
    yy = (ys - IMAGE_H * 0.46) / IMAGE_H
    xx = (xs - IMAGE_W * 0.5) / IMAGE_W
    img *= np.clip(1.04 - (xx**2 * 1.05 + yy**2 * 0.7), 0.5, 1)[..., None]
    img += rng.normal(0, 1.6, img.shape)
    image = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), mode="RGB")
    OUT.mkdir(parents=True, exist_ok=True)
    jpg = OUT / "blue-bar.jpg"
    image.save(jpg, format="JPEG", quality=88, optimize=True)
    payload = {
        "image": "blue-bar.jpg",
        "width": IMAGE_W,
        "height": IMAGE_H,
        "tableSize": "7",
        "filming": "end",
        "pocketFit": "standard",
        "corners": CORNERS.round(2).tolist(),
        "cue": [24.0, 6.0],
        "object": [8.0, 12.0],
        "extras": [[18.0, 16.0], [24.0, 48.0], [16.0, 28.0]],
        "note": "Blue-cloth bar box, phone perspective. Ball centers are in table inches.",
    }
    (OUT / "blue-bar.json").write_text(json.dumps(payload, indent=2) + "\n")
    print(f"wrote {jpg}")


if __name__ == "__main__":
    main()
