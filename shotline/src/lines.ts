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
