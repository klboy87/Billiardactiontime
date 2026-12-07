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
