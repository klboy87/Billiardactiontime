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
