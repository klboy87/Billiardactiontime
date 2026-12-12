import type { Ball } from "./types";
import { BALL_R, RAILS } from "./table";

export interface AimRead {
  ghost: { x: number; z: number } | null;
  objectId: number | null;
  nx: number;
  nz: number;
  /** Where the cue-ball path meets a cushion, if it gets there first. */
  rail: { x: number; z: number } | null;
  t: number;
}

export function angDelta(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function raySeg(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): number | null {
  const sx = x2 - x1;
  const sz = z2 - z1;
  const den = dx * sz - dz * sx;
  if (Math.abs(den) < 1e-8) return null;
  const qx = x1 - ox;
  const qz = z1 - oz;
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * dz - qz * dx) / den;
  if (t > 0.001 && u >= 0 && u <= 1) return t;
  return null;
}

export function predictAim(balls: Ball[], dirX: number, dirZ: number): AimRead {
  const cue = balls[0];
  let bestT = Infinity;
  let hit: Ball | null = null;
  for (const b of balls) {
    if (b.id === 0 || b.pocketed || b.falling) continue;
    const ox = cue.x - b.x;
    const oz = cue.z - b.z;
    const bq = 2 * (ox * dirX + oz * dirZ);
    const c = ox * ox + oz * oz - 4 * BALL_R * BALL_R;
    const disc = bq * bq - 4 * c;
    if (disc < 0) continue;
    const t = (-bq - Math.sqrt(disc)) / 2;
    if (t > 0.012 && t < bestT) {
      bestT = t;
      hit = b;
    }
  }

  let railT = 12;
  let railPt = { x: cue.x + dirX, z: cue.z + dirZ, nx: 0, nz: 1 };
  for (const rail of RAILS) {
    const x1 = rail.x1 + rail.nx * BALL_R;
    const z1 = rail.z1 + rail.nz * BALL_R;
    const x2 = rail.x2 + rail.nx * BALL_R;
    const z2 = rail.z2 + rail.nz * BALL_R;
    const t = raySeg(cue.x, cue.z, dirX, dirZ, x1, z1, x2, z2);
    if (t !== null && t < railT) {
      railT = t;
      railPt = { x: cue.x + dirX * t, z: cue.z + dirZ * t, nx: rail.nx, nz: rail.nz };
    }
  }

  if (hit && bestT < railT) {
    const gx = cue.x + dirX * bestT;
    const gz = cue.z + dirZ * bestT;
    let nx = hit.x - gx;
    let nz = hit.z - gz;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    return { ghost: { x: gx, z: gz }, objectId: hit.id, nx, nz, rail: null, t: bestT };
  }

  const dot = dirX * railPt.nx + dirZ * railPt.nz;
  return {
    ghost: null,
    objectId: null,
    nx: dirX - 2 * dot * railPt.nx,
    nz: dirZ - 2 * dot * railPt.nz,
    rail: { x: railPt.x, z: railPt.z },
    t: railT,
  };
}
