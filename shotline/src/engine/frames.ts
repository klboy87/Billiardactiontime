/** A recent camera frame scored for motion and detail. */
export type ScoredFrame<T> = {
  delta: number;
  sharp: number;
  at: number;
  item: T;
};

/** Mean absolute luma change. A steady phone sits near 0; a swing is tens of levels. */
export function deltaOf(previous: Float32Array, next: Float32Array): number {
  const n = Math.min(previous.length, next.length);
  if (!n) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs(previous[i] - next[i]);
  return sum / n;
}

/** Mean squared gradient. Motion blur and misfocus both drive this down. */
export function sharpnessOf(grid: Float32Array, cols: number, rows: number): number {
  if (cols < 3 || rows < 3) return 0;
  let sum = 0;
  let n = 0;
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const i = y * cols + x;
      const gx = grid[i + 1] - grid[i - 1];
      const gy = grid[i + cols] - grid[i - cols];
      sum += gx * gx + gy * gy;
      n++;
    }
  }
  return n ? sum / n : 0;
}

/**
 * Pick the frame to freeze.
 * A steady latest frame is what the person is looking at, so it wins.
 * If the phone is moving at the shutter, use the sharpest calm frame from the last half second.
 */
export function chooseFrame<T>(
  frames: readonly ScoredFrame<T>[],
  now: number,
  windowMs = 500,
  moving = 10,
): T | null {
  const recent = frames.filter((frame) => now - frame.at <= windowMs && now - frame.at >= 0);
  if (!recent.length) return null;
  const last = recent[recent.length - 1];
  if (last.delta <= moving) return last.item;
  let best = recent[0];
  let bestScore = score(best);
  for (const frame of recent) {
    const next = score(frame);
    if (next > bestScore) {
      best = frame;
      bestScore = next;
    }
  }
  return best.item;
}

function score<T>(frame: ScoredFrame<T>): number {
  return frame.sharp / (1 + frame.delta);
}
