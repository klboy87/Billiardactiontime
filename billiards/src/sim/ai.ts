import type { AiLevel } from "../catalog";
import type { Ball } from "./types";
import { BALL_R, HALF_L, HALF_W, POCKETS } from "./table";
import { suitOf, type Group, type RuleState } from "./rules";
import { distToSeg } from "./table";

export interface AiShot {
  angle: number;
  power: number;
  ex: number;
  ey: number;
  pocketName: string;
}

function rng(): number {
  return Math.random();
}

function playable(x: number, z: number): boolean {
  return Math.abs(x) < HALF_L - BALL_R * 0.9 && Math.abs(z) < HALF_W - BALL_R * 0.9;
}

function blocked(ax: number, az: number, bx: number, bz: number, balls: Ball[], ignore: number[], radius: number): boolean {
  for (const o of balls) {
    if (ignore.includes(o.id) || o.pocketed || o.falling) continue;
    if (distToSeg(o.x, o.z, ax, az, bx, bz).dist < radius) return true;
  }
  return false;
}

function targetsFor(balls: Ball[], state: RuleState): number[] {
  const live = (b: Ball) => !b.pocketed && !b.falling && b.id !== 0;
  if (state.mode === "solo") {
    const others = balls.some((b) => live(b) && b.id !== 8);
    return balls.filter((b) => live(b) && (others ? b.id !== 8 : b.id === 8)).map((b) => b.id);
  }
  if (!state.assignment) {
    return balls.filter((b) => live(b)).map((b) => b.id);
  }
  const g: Group = state.assignment[state.player];
  const mine = balls.filter((b) => live(b) && suitOf(b.id) === g);
  if (!mine.length) return balls.some((b) => b.id === 8 && live(b)) ? [8] : [];
  return mine.map((b) => b.id);
}

export function chooseShot(balls: Ball[], state: RuleState, level: AiLevel, isBreak: boolean): AiShot {
  const cue = balls[0];
  if (isBreak) {
    const apex = balls[1];
    const ang = Math.atan2(apex.z - cue.z, apex.x - cue.x);
    const err = level === "easy" ? 0.06 : level === "club" ? 0.02 : 0.008;
    return {
      angle: ang + (rng() * 2 - 1) * err,
      power: level === "easy" ? 0.62 : 0.8,
      ex: 0,
      ey: 0.12,
      pocketName: "break",
    };
  }

  const ids = targetsFor(balls, state);
  type Cand = { angle: number; score: number; name: string; dist: number };
  const cands: Cand[] = [];
  for (const id of ids) {
    const ball = balls[id];
    if (!ball || ball.pocketed) continue;
    for (const pocket of POCKETS) {
      const dx = pocket.x - ball.x;
      const dz = pocket.z - ball.z;
      const distBP = Math.hypot(dx, dz);
      if (distBP < 0.08) continue;
      const nx = dx / distBP;
      const nz = dz / distBP;
      const gx = ball.x - nx * BALL_R * 2;
      const gz = ball.z - nz * BALL_R * 2;
      if (!playable(gx, gz)) continue;
      if (blocked(cue.x, cue.z, gx, gz, balls, [0, ball.id], BALL_R * 1.92)) continue;
      if (blocked(ball.x, ball.z, pocket.x, pocket.z, balls, [ball.id], BALL_R * 1.7)) continue;
      const ax = gx - cue.x;
      const az = gz - cue.z;
      const aimLen = Math.hypot(ax, az);
      if (aimLen < 0.03) continue;
      const aimx = ax / aimLen;
      const aimz = az / aimLen;
      const dot = clampDot(aimx * nx + aimz * nz);
      const cut = Math.acos(dot);
      const maxCut = level === "easy" ? 0.85 : level === "club" ? 1.05 : 1.22;
      if (cut > maxCut) continue;
      const tx = aimx - nx * dot;
      const tz = aimz - nz * dot;
      const tlen = Math.hypot(tx, tz);
      let scratch = 0;
      if (tlen > 0.12) {
        const sx = tx / tlen;
        const sz = tz / tlen;
        for (const p of POCKETS) {
          const along = (p.x - gx) * sx + (p.z - gz) * sz;
          if (along < 0.05 || along > 1.3) continue;
          const px = gx + sx * along;
          const pz = gz + sz * along;
          if (Math.hypot(px - p.x, pz - p.z) < p.r * 0.8) scratch = 1;
        }
      }
      if (level === "pro" && scratch) continue;
      const score = (1.25 - cut) * 3.2 - distBP * 0.45 - aimLen * 0.12 - scratch * 2.4;
      cands.push({ angle: Math.atan2(aimz, aimx), score, name: pocket.name, dist: aimLen + distBP });
    }
  }
  cands.sort((a, b) => b.score - a.score);
  if (!cands.length) {
    let best: Ball | null = null;
    let bestD = Infinity;
    for (const id of ids) {
      const b = balls[id];
      if (!b || b.pocketed) continue;
      const d = Math.hypot(b.x - cue.x, b.z - cue.z);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    const ang = best ? Math.atan2(best.z - cue.z, best.x - cue.x) : 0;
    const err = level === "pro" ? 0.03 : 0.12;
    return { angle: ang + (rng() * 2 - 1) * err, power: 0.34, ex: 0, ey: 0, pocketName: "safe" };
  }
  const pool = level === "pro" ? cands.slice(0, 1) : level === "club" ? cands.slice(0, Math.min(3, cands.length)) : cands.slice(0, Math.min(5, cands.length));
  const pick = pool[Math.floor(rng() * pool.length)];
  const err = level === "easy" ? 0.1 : level === "club" ? 0.03 : 0.009;
  const power = clamp(0.24 + pick.dist * 0.16, 0.3, level === "easy" ? 0.62 : 0.78);
  return {
    angle: pick.angle + (rng() * 2 - 1) * err,
    power,
    ex: 0,
    ey: level === "easy" ? 0 : 0.18,
    pocketName: pick.name,
  };
}

function clampDot(v: number): number {
  return Math.max(-1, Math.min(1, v));
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}
