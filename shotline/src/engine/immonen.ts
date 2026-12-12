import { ballCenterLimits, type Pocket } from "./table.ts";
import { add, cross, dist, normalize, scale, sub, type Vec2 } from "./vec.ts";
import type { RailId } from "./bank.ts";

const CORNERS = ["near-left", "near-right", "far-right", "far-left"] as const;
type CornerId = (typeof CORNERS)[number];

const F_N = [0, 4, 8, 12, 16, 20, 25, 30, 35, 40, 50, 60];

/** From-rail number for a diamond distance k from the target pocket. Piecewise linear. */
export function immonenNumber(k: number): number {
  if (k <= 0) return 0;
  if (k >= 11) return 60;
  const index = Math.min(10, Math.floor(k));
  const t = k - index;
  return F_N[index] * (1 - t) + F_N[index + 1] * t;
}

export function immonenNotes(number: number, reverseCut: boolean): string | null {
  const notes: string[] = [];
  if (number <= 30) notes.push("medium-slow");
  if (number >= 40) notes.push("hit firmer");
  if (reverseCut) notes.push("Reverse cut: overbank slightly or use outside english");
  return notes.length ? notes.join(". ") : null;
}

const RAIL_ENDS: Record<RailId, [CornerId, CornerId]> = {
  near: ["near-left", "near-right"],
  far: ["far-left", "far-right"],
  left: ["near-left", "far-left"],
  right: ["near-right", "far-right"],
};

function isCorner(id: string): id is CornerId {
  return (CORNERS as readonly string[]).includes(id);
}

function cornerAt(id: CornerId, xIn: number, yIn: number): Vec2 {
  if (id === "near-left") return { x: 0, y: 0 };
  if (id === "near-right") return { x: xIn, y: 0 };
  if (id === "far-right") return { x: xIn, y: yIn };
  return { x: 0, y: yIn };
}

function otherEnd(rail: RailId, from: CornerId): CornerId {
  const [a, b] = RAIL_ENDS[rail];
  return a === from ? b : a;
}

function railsAt(corner: CornerId): [RailId, RailId] {
  if (corner === "near-left") return ["near", "left"];
  if (corner === "near-right") return ["near", "right"];
  if (corner === "far-right") return ["far", "right"];
  return ["far", "left"];
}

function along(poly: readonly Vec2[], inches: number): Vec2 {
  let left = Math.max(0, inches);
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i];
    const b = poly[i + 1];
    const span = dist(a, b);
    if (left <= span || i === poly.length - 2) {
      const t = span < 1e-6 ? 0 : Math.min(1, left / span);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= span;
  }
  return poly[poly.length - 1];
}

export type ImmonenAim = {
  point: Vec2;
  number: number;
  k: number;
};

/**
 * Immonen matching-number aim. The object ball rides the equal-number line.
 * The returned point is where that line meets the bank rail's ball-center line.
 * Null when no matching line on this rail passes through the object ball.
 */
export function immonenAim(input: {
  object: Vec2;
  pocket: Pocket;
  rail: RailId;
  xIn: number;
  yIn: number;
}): ImmonenAim | null {
  if (input.pocket.kind !== "corner" || !isCorner(input.pocket.id)) return null;
  const target = input.pocket.id;
  const touching = railsAt(target);
  if (!touching.includes(input.rail)) return null;
  const fromRail = touching[0] === input.rail ? touching[1] : touching[0];
  const unit = Math.max(input.xIn, input.yIn) / 8;
  const opposite = otherEnd(input.rail, target);
  const origin = cornerAt(opposite, input.xIn, input.yIn);
  const targetAt = cornerAt(target, input.xIn, input.yIn);
  const toward = normalize(sub(targetAt, origin));
  const railLength = dist(origin, targetAt) / unit;

  const next = otherEnd(fromRail, target);
  const afterRail = railsAt(next).find((rail) => rail !== fromRail) ?? fromRail;
  const after = otherEnd(afterRail, next);
  const fromPoly = [
    targetAt,
    cornerAt(next, input.xIn, input.yIn),
    cornerAt(after, input.xIn, input.yIn),
  ];

  function bankAt(diamonds: number): Vec2 | null {
    if (diamonds < -0.05 || diamonds > railLength + 0.15) return null;
    return add(origin, scale(toward, Math.max(0, diamonds) * unit));
  }

  function side(k: number): number | null {
    const from = along(fromPoly, k * unit);
    const bank = bankAt(immonenNumber(k) / 10);
    if (!bank) return null;
    return cross(sub(bank, from), sub(input.object, from));
  }

  const samples: { k: number; side: number }[] = [];
  for (let k = 0.05; k <= 11; k += 0.2) {
    const value = side(k);
    if (value == null || !Number.isFinite(value)) continue;
    samples.push({ k, side: value });
  }
  let lo = -1;
  let hi = -1;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i - 1].side === 0 || samples[i - 1].side * samples[i].side < 0) {
      lo = samples[i - 1].k;
      hi = samples[i].k;
      break;
    }
  }
  if (lo < 0) return null;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const a = side(lo);
    const b = side(mid);
    if (a == null || b == null) return null;
    if (a === 0 || a * b <= 0) hi = mid;
    else lo = mid;
  }
  const k = (lo + hi) / 2;
  const number = immonenNumber(k);
  const from = along(fromPoly, k * unit);
  const bank = bankAt(number / 10);
  if (!bank) return null;

  const box = ballCenterLimits(input.xIn, input.yIn);
  const horizontal = input.rail === "near" || input.rail === "far";
  const at = input.rail === "near" ? box.minY : input.rail === "far" ? box.maxY : input.rail === "left" ? box.minX : box.maxX;
  const delta = sub(bank, from);
  let point: Vec2;
  if (horizontal) {
    if (Math.abs(delta.y) < 1e-6) return null;
    const t = (at - from.y) / delta.y;
    point = { x: from.x + delta.x * t, y: at };
    if (point.x < box.minX + 0.15 || point.x > box.maxX - 0.15) return null;
  } else {
    if (Math.abs(delta.x) < 1e-6) return null;
    const t = (at - from.x) / delta.x;
    point = { x: at, y: from.y + delta.y * t };
    if (point.y < box.minY + 0.15 || point.y > box.maxY - 0.15) return null;
  }
  return { point, number, k };
}
