/** 9-foot table, meters. Playing surface is nose-to-nose. */
export const BALL_R = 0.028575;
export const HALF_L = 1.27;
export const HALF_W = 0.635;
export const CORNER_INSET = 0.072;
export const SIDE_INSET = 0.066;
export const JAW_R = 0.007;

export interface Rail {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  /** Inward normal (points back onto the playing surface). */
  nx: number;
  nz: number;
}

export interface Pocket {
  x: number;
  z: number;
  r: number;
  j1: { x: number; z: number };
  j2: { x: number; z: number };
  corner: boolean;
  name: string;
}

export interface Jaw {
  x: number;
  z: number;
  pocketIndex: number;
}

function rail(x1: number, z1: number, x2: number, z2: number, nx: number, nz: number): Rail {
  return { x1, z1, x2, z2, nx, nz };
}

function build(): { rails: Rail[]; pockets: Pocket[]; jaws: Jaw[] } {
  const HL = HALF_L;
  const HW = HALF_W;
  const CI = CORNER_INSET;
  const SI = SIDE_INSET;
  const rails: Rail[] = [
    rail(-HL + CI, HW, -SI, HW, 0, -1),
    rail(SI, HW, HL - CI, HW, 0, -1),
    rail(-HL + CI, -HW, -SI, -HW, 0, 1),
    rail(SI, -HW, HL - CI, -HW, 0, 1),
    rail(HL, -HW + CI, HL, HW - CI, -1, 0),
    rail(-HL, -HW + CI, -HL, HW - CI, 1, 0),
  ];

  const pockets: Pocket[] = [];
  const corners: Array<[number, number]> = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  for (const [sx, sz] of corners) {
    pockets.push({
      x: sx * (HL + 0.018),
      z: sz * (HW + 0.018),
      r: 0.052,
      j1: { x: sx * (HL - CI), z: sz * HW },
      j2: { x: sx * HL, z: sz * (HW - CI) },
      corner: true,
      name: `corner-${sx}-${sz}`,
    });
  }
  for (const sz of [1, -1]) {
    pockets.push({
      x: 0,
      z: sz * (HW + 0.03),
      r: 0.056,
      j1: { x: -SI, z: sz * HW },
      j2: { x: SI, z: sz * HW },
      corner: false,
      name: `side-${sz}`,
    });
  }

  const jaws: Jaw[] = [];
  pockets.forEach((p, pocketIndex) => {
    jaws.push({ x: p.j1.x, z: p.j1.z, pocketIndex });
    jaws.push({ x: p.j2.x, z: p.j2.z, pocketIndex });
  });
  return { rails, pockets, jaws };
}

const GEOM = build();
export const RAILS: Rail[] = GEOM.rails;
export const POCKETS: Pocket[] = GEOM.pockets;
export const JAWS: Jaw[] = GEOM.jaws;

export const HEAD_STRING = -HALF_L / 2;
export const FOOT_SPOT = HALF_L / 2;

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function cross(ax: number, az: number, bx: number, bz: number): number {
  return ax * bz - az * bx;
}

export function sideOf(j1x: number, j1z: number, j2x: number, j2z: number, px: number, pz: number): number {
  return (j2x - j1x) * (pz - j1z) - (j2z - j1z) * (px - j1x);
}

export function projectUnit(
  j1x: number,
  j1z: number,
  j2x: number,
  j2z: number,
  px: number,
  pz: number,
): number {
  const dx = j2x - j1x;
  const dz = j2z - j1z;
  const l2 = dx * dx + dz * dz || 1;
  return ((px - j1x) * dx + (pz - j1z) * dz) / l2;
}

export function distToSeg(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { dist: number; t: number; cx: number; cz: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / l2;
  t = clamp(t, 0, 1);
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return { dist: Math.hypot(px - cx, pz - cz), t, cx, cz };
}
