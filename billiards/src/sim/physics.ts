import type { Ball, SimEvent } from "./types";
import {
  BALL_R,
  HALF_L,
  HALF_W,
  HEAD_STRING,
  SIDE_INSET,
  JAW_R,
  RAILS,
  POCKETS,
  JAWS,
  clamp,
  sideOf,
  projectUnit,
  distToSeg,
} from "./table";

const G = 9.81;
const MU_SLIDE = 0.2;
const MU_ROLL = 0.052;
const BALL_E = 0.96;
const RAIL_E = 0.76;
const RAIL_MU = 0.22;

export function createBall(id: number, x: number, z: number, yaw = 0): Ball {
  return {
    id,
    x,
    z,
    y: BALL_R,
    vx: 0,
    vz: 0,
    vy: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    qx: 0,
    qy: Math.sin(yaw / 2),
    qz: 0,
    qw: Math.cos(yaw / 2),
    pocketed: false,
    falling: false,
    pocketIndex: -1,
  };
}

/** ex: right english −1..1, ey: draw −1 .. follow +1. Speed in m/s. */
export function strikeCue(ball: Ball, dirX: number, dirZ: number, speed: number, ex: number, ey: number): void {
  let sx = ex;
  let sy = ey;
  const mag = Math.hypot(sx, sy);
  if (mag > 1) {
    sx /= mag;
    sy /= mag;
  }
  const clampedX = clamp(sx, -1, 1);
  const clampedY = clamp(sy, -1, 1);
  const off = Math.hypot(clampedX, clampedY);
  const v = Math.max(0.05, speed * (1 - 0.1 * off * off));
  ball.pocketed = false;
  ball.falling = false;
  ball.y = BALL_R;
  ball.vx = dirX * v;
  ball.vz = dirZ * v;
  ball.vy = 0;
  const spinScale = clampedY >= 0 ? clampedY * 1.75 : clampedY * 1.4;
  ball.wx = (ball.vz / BALL_R) * spinScale;
  ball.wz = (-ball.vx / BALL_R) * spinScale;
  ball.wy = clampedX * (v / BALL_R) * 0.95;
}

export function rackBalls(seed = 1): Ball[] {
  const balls: Ball[] = new Array(16);
  balls[0] = createBall(0, -HALF_L * 0.62, 0.02, 0.2);
  const spacing = BALL_R * 2 + 0.0004;
  const rowGap = spacing * Math.sqrt(3) / 2;
  const foot = HALF_L / 2;
  const slots: { x: number; z: number; row: number; i: number }[] = [];
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i <= row; i++) {
      slots.push({ x: foot + row * rowGap, z: (i - row / 2) * spacing, row, i });
    }
  }
  const ids = new Array<number>(slots.length).fill(0);
  const at = (row: number, i: number) => slots.findIndex((s) => s.row === row && s.i === i);
  ids[at(0, 0)] = 1;
  ids[at(2, 1)] = 8;
  ids[at(4, 0)] = 6;
  ids[at(4, 4)] = 9;
  const used = new Set([1, 8, 6, 9]);
  const rest: number[] = [];
  for (let id = 1; id <= 15; id++) if (!used.has(id)) rest.push(id);
  let rng = seed >>> 0;
  const rand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  };
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  let k = 0;
  for (let s = 0; s < ids.length; s++) if (!ids[s]) ids[s] = rest[k++];
  for (let s = 0; s < slots.length; s++) {
    const id = ids[s];
    const yaw = id === 1 || id === 8 ? 0 : ((id * 13) % 11 - 5) * 0.045;
    balls[id] = createBall(id, slots[s].x, slots[s].z, yaw);
  }
  return balls;
}

function integrateSpin(b: Ball, h: number): void {
  const wlen = Math.hypot(b.wx, b.wy, b.wz);
  if (wlen < 1e-4) return;
  const half = wlen * h * 0.5;
  const s = Math.sin(half) / wlen;
  const dw = Math.cos(half);
  const dx = b.wx * s;
  const dy = b.wy * s;
  const dz = b.wz * s;
  const qw = b.qw;
  const qx = b.qx;
  const qy = b.qy;
  const qz = b.qz;
  b.qw = dw * qw - dx * qx - dy * qy - dz * qz;
  b.qx = dw * qx + dx * qw + dy * qz - dz * qy;
  b.qy = dw * qy - dx * qz + dy * qw + dz * qx;
  b.qz = dw * qz + dx * qy - dy * qx + dz * qw;
  const m = Math.hypot(b.qx, b.qy, b.qz, b.qw) || 1;
  b.qx /= m;
  b.qy /= m;
  b.qz /= m;
  b.qw /= m;
}

function applyCloth(b: Ball, h: number): void {
  const R = BALL_R;
  const sx = b.vx + R * b.wz;
  const sz = b.vz - R * b.wx;
  const slip = Math.hypot(sx, sz);
  const speed = Math.hypot(b.vx, b.vz);
  if (slip > 0.012) {
    const aSlip = 3.5 * MU_SLIDE * G;
    const newSlip = Math.max(0, slip - aSlip * h);
    const dv = (slip - newSlip) / 3.5;
    const ux = sx / slip;
    const uz = sz / slip;
    b.vx -= ux * dv;
    b.vz -= uz * dv;
    b.wx += (uz * dv) / (0.4 * R);
    b.wz += (-ux * dv) / (0.4 * R);
    if (newSlip === 0) {
      b.wx = b.vz / R;
      b.wz = -b.vx / R;
    }
  } else if (speed > 0.0008) {
    b.wx = b.vz / R;
    b.wz = -b.vx / R;
    const dec = Math.min(speed, MU_ROLL * G * h);
    const k = (speed - dec) / speed;
    b.vx *= k;
    b.vz *= k;
    b.wx = b.vz / R;
    b.wz = -b.vx / R;
  } else {
    b.vx = 0;
    b.vz = 0;
    b.wx = 0;
    b.wz = 0;
  }
  b.wy *= Math.exp(-h * 1.7);
  const sp = Math.hypot(b.vx, b.vz);
  const sl = Math.hypot(b.vx + R * b.wz, b.vz - R * b.wx);
  if (sp < 0.026 && sl < 0.02) {
    b.vx = 0;
    b.vz = 0;
    b.wx = 0;
    b.wz = 0;
    b.wy = 0;
  }
  const v = Math.hypot(b.vx, b.vz);
  if (v > 14) {
    b.vx *= 14 / v;
    b.vz *= 14 / v;
  }
}

function integrateFall(b: Ball, h: number): void {
  const p = POCKETS[b.pocketIndex];
  b.vy -= 16 * h;
  b.y += b.vy * h;
  const k = Math.min(1, 8 * h);
  b.x += (p.x - b.x) * k;
  b.z += (p.z - b.z) * k;
  b.vx *= Math.exp(-h * 4);
  b.vz *= Math.exp(-h * 4);
  integrateSpin(b, h);
  if (b.y < -0.2) {
    b.pocketed = true;
    b.falling = false;
    b.vx = b.vz = b.vy = b.wx = b.wy = b.wz = 0;
    b.y = -0.35;
  }
}

function startFall(b: Ball, idx: number, events: SimEvent[]): void {
  if (b.falling || b.pocketed) return;
  b.falling = true;
  b.pocketIndex = idx;
  b.vy = Math.min(b.vy, -0.25);
  events.push({ type: "pocket", id: b.id, pocket: idx, speed: Math.hypot(b.vx, b.vz) });
}

function pocketCapture(b: Ball): number | null {
  const speed = Math.hypot(b.vx, b.vz);
  for (let i = 0; i < POCKETS.length; i++) {
    const p = POCKETS[i];
    if (Math.hypot(b.x - p.x, b.z - p.z) < p.r * 0.7) return i;
    if (!p.corner) {
      const inGap = Math.abs(b.x) <= SIDE_INSET + BALL_R * 0.2;
      const railZ = Math.sign(p.z) * HALF_W;
      const past = Math.abs(b.z) > HALF_W - 0.006 && Math.sign(b.z) === Math.sign(p.z);
      const near = Math.abs(b.z - railZ) < BALL_R * 0.95;
      const into = Math.sign(p.z) * b.vz > -0.02;
      if (inGap && (past || (near && speed > 0.16 && into))) return i;
      continue;
    }
    const s = sideOf(p.j1.x, p.j1.z, p.j2.x, p.j2.z, b.x, b.z);
    const sp = sideOf(p.j1.x, p.j1.z, p.j2.x, p.j2.z, p.x, p.z);
    const u = projectUnit(p.j1.x, p.j1.z, p.j2.x, p.j2.z, b.x, b.z);
    const d = distToSeg(b.x, b.z, p.j1.x, p.j1.z, p.j2.x, p.j2.z).dist;
    if (s * sp > 0 && u > -0.08 && u < 1.08 && d < 0.1) return i;
    const toward = (p.x - b.x) * b.vx + (p.z - b.z) * b.vz;
    if (u > 0.06 && u < 0.94 && d < BALL_R * 0.9 && toward > 0.25) return i;
  }
  return null;
}

function collidePair(a: Ball, b: Ball, events: SimEvent[] | null): void {
  let dx = b.x - a.x;
  let dz = b.z - a.z;
  let dist = Math.hypot(dx, dz);
  const minDist = BALL_R * 2;
  if (dist >= minDist) return;
  if (dist < 1e-8) {
    dx = minDist;
    dz = 0;
    dist = minDist;
  }
  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = minDist - dist;
  a.x -= nx * overlap * 0.5;
  a.z -= nz * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.z += nz * overlap * 0.5;
  const rvn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (rvn <= 0.0001) return;
  const e = rvn < 0.07 ? 0.2 : BALL_E;
  const j = ((1 + e) * rvn) / 2;
  a.vx -= j * nx;
  a.vz -= j * nz;
  b.vx += j * nx;
  b.vz += j * nz;
  const tx = -nz;
  const tz = nx;
  const relT = (a.vx - b.vx) * tx + (a.vz - b.vz) * tz;
  const slipT = relT - BALL_R * (a.wy + b.wy);
  const jt = clamp(slipT * 0.35, -0.09 * rvn, 0.09 * rvn);
  a.vx -= jt * tx;
  a.vz -= jt * tz;
  b.vx += jt * tx;
  b.vz += jt * tz;
  a.wy -= (jt / BALL_R) * 0.22;
  b.wy -= (jt / BALL_R) * 0.22;
  if (events && rvn > 0.045) events.push({ type: "hit", a: a.id, b: b.id, speed: rvn });
}

function collideRail(b: Ball, events: SimEvent[] | null): void {
  for (const rail of RAILS) {
    const dx = rail.x2 - rail.x1;
    const dz = rail.z2 - rail.z1;
    const l2 = dx * dx + dz * dz || 1;
    const t = ((b.x - rail.x1) * dx + (b.z - rail.z1) * dz) / l2;
    if (t <= 0.02 || t >= 0.98) continue;
    const cx = rail.x1 + dx * t;
    const cz = rail.z1 + dz * t;
    const signed = (b.x - cx) * rail.nx + (b.z - cz) * rail.nz;
    if (signed >= BALL_R) continue;
    b.x += rail.nx * (BALL_R - signed);
    b.z += rail.nz * (BALL_R - signed);
    const vn = b.vx * rail.nx + b.vz * rail.nz;
    if (vn >= -0.012) continue;
    const approach = -vn;
    const e = approach < 0.08 ? 0.3 : RAIL_E;
    b.vx += rail.nx * (1 + e) * approach;
    b.vz += rail.nz * (1 + e) * approach;
    const tx = -rail.nz;
    const tz = rail.nx;
    const slip = b.vx * tx + b.vz * tz + BALL_R * b.wy;
    const jt = clamp(-slip / 3.5, -RAIL_MU * (1 + e) * approach, RAIL_MU * (1 + e) * approach);
    b.vx += tx * jt;
    b.vz += tz * jt;
    b.wy += jt / (0.4 * BALL_R);
    if (events && approach > 0.06) events.push({ type: "rail", id: b.id, speed: approach });
  }
}

function collideJaw(b: Ball, events: SimEvent[] | null): void {
  for (const jaw of JAWS) {
    const pocket = POCKETS[jaw.pocketIndex];
    let jx = jaw.x;
    let jz = jaw.z;
    if (!pocket.corner) jz += Math.sign(pocket.z) * JAW_R;
    const dx = b.x - jx;
    const dz = b.z - jz;
    const dist = Math.hypot(dx, dz);
    const min = BALL_R + JAW_R;
    if (dist >= min || dist < 1e-8) continue;
    const toward = (pocket.x - b.x) * b.vx + (pocket.z - b.z) * b.vz;
    const u = projectUnit(pocket.j1.x, pocket.j1.z, pocket.j2.x, pocket.j2.z, b.x, b.z);
    if (toward > 0.2 && u > -0.12 && u < 1.12) continue;
    const nx = dx / dist;
    const nz = dz / dist;
    b.x += nx * (min - dist);
    b.z += nz * (min - dist);
    const vn = b.vx * nx + b.vz * nz;
    if (vn >= -0.02) continue;
    const approach = -vn;
    b.vx += nx * (1 + 0.5) * approach;
    b.vz += nz * (1 + 0.5) * approach;
    if (events && approach > 0.1) events.push({ type: "rail", id: b.id, speed: approach * 0.65 });
  }
}

function substep(balls: Ball[], h: number, events: SimEvent[]): void {
  for (const b of balls) {
    if (b.pocketed) continue;
    if (b.falling) {
      integrateFall(b, h);
      continue;
    }
    applyCloth(b, h);
    b.x += b.vx * h;
    b.z += b.vz * h;
    integrateSpin(b, h);
  }
  for (const b of balls) {
    if (b.pocketed || b.falling) continue;
    const idx = pocketCapture(b);
    if (idx !== null) startFall(b, idx, events);
  }
  for (let iter = 0; iter < 5; iter++) {
    const ev = iter === 0 ? events : null;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.pocketed || a.falling) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.pocketed || b.falling) continue;
        collidePair(a, b, ev);
      }
    }
    for (const b of balls) {
      if (b.pocketed || b.falling) continue;
      collideRail(b, ev);
      collideJaw(b, ev);
    }
  }
  for (const b of balls) {
    if (b.pocketed || b.falling) continue;
    if (Math.abs(b.x) > HALF_L + 0.18 || Math.abs(b.z) > HALF_W + 0.18) {
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < POCKETS.length; i++) {
        const d = Math.hypot(POCKETS[i].x - b.x, POCKETS[i].z - b.z);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      startFall(b, best, events);
    }
  }
}

export function step(balls: Ball[], dt: number): SimEvent[] {
  const events: SimEvent[] = [];
  let left = Math.min(dt, 0.05);
  let guard = 0;
  while (left > 1e-5 && guard++ < 280) {
    let maxV = 0.05;
    for (const b of balls) {
      if (b.pocketed || b.falling) continue;
      maxV = Math.max(maxV, Math.hypot(b.vx, b.vz));
    }
    const h = Math.min(left, (BALL_R * 0.18) / maxV);
    substep(balls, h, events);
    left -= h;
  }
  return events;
}

export function allResting(balls: Ball[]): boolean {
  for (const b of balls) {
    if (b.pocketed) continue;
    if (b.falling) return false;
    if (Math.hypot(b.vx, b.vz) > 0.03) return false;
    if (Math.hypot(b.vx + BALL_R * b.wz, b.vz - BALL_R * b.wx) > 0.03) return false;
  }
  return true;
}

export function measureOverlap(balls: Ball[]): number {
  let m = 0;
  for (let i = 0; i < balls.length; i++) {
    if (balls[i].pocketed || balls[i].falling) continue;
    for (let j = i + 1; j < balls.length; j++) {
      if (balls[j].pocketed || balls[j].falling) continue;
      const d = Math.hypot(balls[i].x - balls[j].x, balls[i].z - balls[j].z);
      m = Math.max(m, BALL_R * 2 - d);
    }
  }
  return m;
}

export function simulate(balls: Ball[], seconds: number): { time: number; events: SimEvent[]; maxOverlap: number } {
  let t = 0;
  let maxOverlap = 0;
  const events: SimEvent[] = [];
  while (t < seconds) {
    events.push(...step(balls, 1 / 90));
    maxOverlap = Math.max(maxOverlap, measureOverlap(balls));
    t += 1 / 90;
    if (t > 0.15 && allResting(balls)) break;
  }
  return { time: t, events, maxOverlap };
}

export function spotLegal(balls: Ball[], x: number, z: number, kitchenOnly: boolean): boolean {
  const inset = BALL_R + 0.006;
  if (Math.abs(x) > HALF_L - inset || Math.abs(z) > HALF_W - inset) return false;
  if (kitchenOnly && x > HEAD_STRING - 0.001) return false;
  for (const b of balls) {
    if (b.id === 0 || b.pocketed || b.falling) continue;
    if (Math.hypot(b.x - x, b.z - z) < BALL_R * 2 + 0.002) return false;
  }
  for (const p of POCKETS) {
    if (Math.hypot(p.x - x, p.z - z) < p.r * 0.85) return false;
  }
  return true;
}

export function findOpenSpot(balls: Ball[], kitchenOnly: boolean): { x: number; z: number } {
  const preferX = kitchenOnly ? -HALF_L * 0.72 : 0;
  let best = { x: preferX, z: 0, score: Infinity };
  for (let x = -HALF_L + 0.05; x <= HALF_L - 0.05; x += 0.07) {
    if (kitchenOnly && x > HEAD_STRING - 0.01) continue;
    for (let z = -HALF_W + 0.05; z <= HALF_W - 0.05; z += 0.07) {
      if (!spotLegal(balls, x, z, kitchenOnly)) continue;
      const score = Math.abs(x - preferX) + Math.abs(z) * 0.8;
      if (score < best.score) best = { x, z, score };
    }
  }
  return { x: best.x, z: best.z };
}

export function hasNaN(balls: Ball[]): boolean {
  return balls.some(
    (b) =>
      !Number.isFinite(b.x) ||
      !Number.isFinite(b.z) ||
      !Number.isFinite(b.vx) ||
      !Number.isFinite(b.vz) ||
      !Number.isFinite(b.wx),
  );
}
