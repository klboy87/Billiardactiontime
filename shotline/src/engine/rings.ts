import { applyH, type Mat3 } from "./homography.ts";
import { BALL_RADIUS_IN } from "./table.ts";
import type { Vec2 } from "./vec.ts";

/** Drawn ring, just outside the real ball. Not a selection halo. */
export const BALL_RING_SCALE = 1.12;

/**
 * Screen-pixel radius of a real ball at one table point.
 * The homography makes a far-rail ball smaller than the same ball on the near rail.
 * `radiusIn` defaults to the 1.125 in ball, so a diameter check is 2.25 in.
 */
export function projectedBallRadius(toImage: Mat3, at: Vec2, radiusIn = BALL_RADIUS_IN): number {
  const origin = applyH(toImage, at);
  if (!Number.isFinite(origin.x) || !Number.isFinite(origin.y)) return 0;
  let sum = 0;
  let count = 0;
  for (const deg of [0, 90, 180, 270]) {
    const angle = (deg * Math.PI) / 180;
    const point = applyH(toImage, {
      x: at.x + Math.cos(angle) * radiusIn,
      y: at.y + Math.sin(angle) * radiusIn,
    });
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    sum += Math.hypot(point.x - origin.x, point.y - origin.y);
    count += 1;
  }
  return count ? sum / count : 0;
}
