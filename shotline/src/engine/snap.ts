import type { Raster } from "./detect.ts";
import { BALL_RADIUS_IN } from "./table.ts";
import { dist, type Vec2 } from "./vec.ts";

/** Tap or drag within this distance of a real ball snaps to its center. */
export const SNAP_LIMIT_IN = BALL_RADIUS_IN * 1.8;

export function nearestBallCenter(tap: Vec2, centers: readonly Vec2[], limit = SNAP_LIMIT_IN): Vec2 | null {
  let best: Vec2 | null = null;
  let bestD = limit;
  for (const center of centers) {
    const gap = dist(center, tap);
    if (gap <= bestD) {
      best = center;
      bestD = gap;
    }
  }
  return best;
}

/**
 * Center of the non-cloth pixels in a window around a tap, in image pixels.
 * Empty cloth returns null so a hypothetical ball can sit anywhere on the bed.
 */
export function nonClothCentroid(raster: Raster, tap: Vec2, radiusPx: number): Vec2 | null {
  const radius = Math.max(4, radiusPx);
  const x0 = Math.max(0, Math.floor(tap.x - radius));
  const y0 = Math.max(0, Math.floor(tap.y - radius));
  const x1 = Math.min(raster.width - 1, Math.ceil(tap.x + radius));
  const y1 = Math.min(raster.height - 1, Math.ceil(tap.y + radius));
  let sx = 0;
  let sy = 0;
  let count = 0;
  const limit2 = radius * radius;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - tap.x;
      const dy = y - tap.y;
      if (dx * dx + dy * dy > limit2) continue;
      const i = (y * raster.width + x) * 4;
      const red = raster.data[i];
      const green = raster.data[i + 1];
      const blue = raster.data[i + 2];
      const cloth = blue > 130 && blue > red + 30 && blue > green + 8 && green > 60 && red < 140;
      if (cloth) continue;
      const luma = 0.299 * red + 0.587 * green + 0.114 * blue;
      if (luma < 18) continue;
      sx += x;
      sy += y;
      count += 1;
    }
  }
  const windowArea = Math.PI * limit2;
  if (count < 8 || count > windowArea * 0.72) return null;
  return { x: sx / count, y: sy / count };
}

export type PixelWindow = { x: number; y: number; w: number; h: number };

/**
 * The rectangle `nonClothCentroid` actually reads.
 * Copying this window is the same search as cloning the whole photo.
 */
export function centroidSearchWindow(width: number, height: number, tap: Vec2, radiusPx: number): PixelWindow | null {
  const radius = Math.max(4, radiusPx);
  if (width < 2 || height < 2) return null;
  const x0 = Math.max(0, Math.floor(tap.x - radius));
  const y0 = Math.max(0, Math.floor(tap.y - radius));
  const x1 = Math.min(width - 1, Math.ceil(tap.x + radius));
  const y1 = Math.min(height - 1, Math.ceil(tap.y + radius));
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  if (w < 2 || h < 2) return null;
  return { x: x0, y: y0, w, h };
}

/** Centroid in full-image pixels. `raster` is the search window and `origin` is its top-left. */
export function centroidInWindow(raster: Raster, tap: Vec2, radiusPx: number, origin: Vec2): Vec2 | null {
  const found = nonClothCentroid(raster, { x: tap.x - origin.x, y: tap.y - origin.y }, radiusPx);
  if (!found) return null;
  return { x: found.x + origin.x, y: found.y + origin.y };
}

/** Detected centers win. A local cloth centroid is the fallback. Otherwise the tap stands. */
export function snapTablePoint(tap: Vec2, centers: readonly Vec2[], local: Vec2 | null, limit = SNAP_LIMIT_IN): Vec2 {
  const detected = nearestBallCenter(tap, centers, limit);
  if (detected) return detected;
  if (local && dist(local, tap) <= limit) return local;
  return tap;
}
