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
