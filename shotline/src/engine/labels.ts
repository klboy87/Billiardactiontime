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
  const pad = 10;
  const spots = [
    { x: anchor.x + 14, y: anchor.y - boxH - 8 },
    { x: anchor.x - boxW - 10, y: anchor.y - boxH - 8 },
    { x: anchor.x + 14, y: anchor.y + 14 },
    { x: anchor.x - boxW - 10, y: anchor.y + 14 },
    { x: anchor.x - boxW / 2, y: anchor.y - boxH - 12 },
    { x: anchor.x - boxW / 2, y: anchor.y + 16 },
  ];
  let best = {
    x: Math.max(pad, Math.min(viewW - boxW - pad, anchor.x + 14)),
    y: Math.max(pad, Math.min(viewH - boxH - pad, anchor.y + 14)),
  };
  let bestScore = -Infinity;
  for (const spot of spots) {
    const x = Math.max(pad, Math.min(viewW - boxW - pad, spot.x));
    const y = Math.max(pad, Math.min(viewH - boxH - pad, spot.y));
    let clearance = 180;
    for (const point of avoid) {
      const dx = Math.max(x - point.x, 0, point.x - (x + boxW));
      const dy = Math.max(y - point.y, 0, point.y - (y + boxH));
      clearance = Math.min(clearance, Math.hypot(dx, dy));
    }
    const travel = Math.hypot(x + boxW / 2 - anchor.x, y + boxH / 2 - anchor.y);
    const score = clearance * 1.4 - travel * 1.6;
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  return best;
}
