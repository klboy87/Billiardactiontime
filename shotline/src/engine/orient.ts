import { dist, type Vec2 } from "./vec.ts";
import { TABLE_SPECS, type TableSizeId } from "./table.ts";

/**
 * Which way the first corner edge (corner 0 → corner 1) runs on a 2:1 table.
 * "long" means that edge is a long rail, so the side pockets belong on it
 * and on the opposite rail. Decided from the corner picture, not from how
 * the phone is held.
 *
 * The close edge of a pair looks longer than the far edge of the same rail.
 * A harmonic mean of each opposite pair takes that stretch back out, and the
 * larger mean is the long rail.
 */
export function firstEdgeIsLong(corners: readonly Vec2[]): boolean {
  if (corners.length !== 4) return false;
  const [a, b, c, d] = corners;
  const across = harmonic(dist(a, b), dist(d, c));
  const depth = harmonic(dist(a, d), dist(b, c));
  return across > depth;
}

/** Inches for the calibrated quad. The long side of the 2:1 cloth follows the long rails in the picture. */
export function tableInches(size: TableSizeId, corners: readonly Vec2[]): { xIn: number; yIn: number } {
  const spec = TABLE_SPECS[size];
  if (firstEdgeIsLong(corners)) return { xIn: spec.lengthIn, yIn: spec.widthIn };
  return { xIn: spec.widthIn, yIn: spec.lengthIn };
}

function harmonic(a: number, b: number): number {
  if (a <= 1e-6 || b <= 1e-6) return 0;
  return (2 * a * b) / (a + b);
}
