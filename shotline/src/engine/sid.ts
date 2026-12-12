import { normalize, sub, type Vec2 } from "./vec.ts";
import type { RailId } from "./bank.ts";

function diamondUnit(xIn: number, yIn: number): number {
  return Math.max(xIn, yIn) / 8;
}

function longRails(xIn: number, yIn: number): RailId[] {
  return yIn >= xIn ? ["left", "right"] : ["near", "far"];
}

function isLong(rail: RailId, xIn: number, yIn: number): boolean {
  return longRails(xIn, yIn).includes(rail);
}

function railDistance(point: Vec2, rail: RailId, xIn: number, yIn: number): number {
  if (rail === "near") return Math.abs(point.y);
  if (rail === "far") return Math.abs(yIn - point.y);
  if (rail === "left") return Math.abs(point.x);
  return Math.abs(xIn - point.x);
}

function nearestRail(point: Vec2, xIn: number, yIn: number): RailId {
  const rails: RailId[] = ["near", "far", "left", "right"];
  let best: RailId = "near";
  let bestD = Infinity;
  for (const rail of rails) {
    const gap = railDistance(point, rail, xIn, yIn);
    if (gap < bestD) {
      bestD = gap;
      best = rail;
    }
  }
  return best;
}

function alongDiamonds(point: Vec2, rail: RailId, xIn: number, yIn: number): number {
  const unit = diamondUnit(xIn, yIn);
  const along = rail === "near" || rail === "far" ? point.x : point.y;
  return along / unit;
}

/** T(k) for a full-length kick off the short rail, before the far corner. */
export function sidTargetNumber(k: number): number {
  if (k <= 2) return k;
  return 2 + (k - 2) / 2;
}

function formatNum(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * SID one-rail readout. The drawn contact stays on the mirror point.
 * Case A is a long-rail kick to a short rail. Case B is a full-length kick off a short rail.
 */
export function sidLabel(input: {
  start: Vec2;
  end: Vec2;
  contact: Vec2;
  rail: RailId;
  xIn: number;
  yIn: number;
}): string | null {
  const { start, end, contact, rail, xIn, yIn } = input;
  const unit = diamondUnit(xIn, yIn);
  const targetRail = nearestRail(end, xIn, yIn);
  if (isLong(rail, xIn, yIn)) {
    if (isLong(targetRail, xIn, yIn)) return null;
    const kX = Math.max(0, alongDiamonds(end, targetRail, xIn, yIn));
    const T = 1 + kX;
    const back = normalize(sub(start, contact));
    if (Math.hypot(back.x, back.y) < 0.5) return null;
    const sPoint = rayToRail(start, back, rail, xIn, yIn);
    if (!sPoint) return null;
    const S = Math.max(0, alongDiamonds(sPoint.point, sPoint.rail, xIn, yIn));
    const A = T * S;
    return `SID: ${formatNum(T)} × ${formatNum(S)} = ${formatNum(A)}`;
  }
  const opposite = rail === "near" ? "far" : rail === "far" ? "near" : rail === "left" ? "right" : "left";
  const k = railDistance(end, rail, xIn, yIn) / unit;
  let T: number;
  if (targetRail === opposite || k > 8) {
    const j = Math.max(0, alongDiamonds(end, opposite as RailId, xIn, yIn));
    T = 5 + j;
  } else {
    T = sidTargetNumber(Math.min(8, k));
  }
  const S = Math.max(0, Math.min(4, alongDiamonds(start, rail, xIn, yIn)));
  const A = T * S;
  return `SID: ${formatNum(T)} × ${formatNum(S)} = ${formatNum(A)}`;
}

function rayToRail(
  origin: Vec2,
  dir: Vec2,
  skip: RailId,
  xIn: number,
  yIn: number,
): { point: Vec2; rail: RailId } | null {
  let bestT = Infinity;
  let best: { point: Vec2; rail: RailId } | null = null;
  const consider = (rail: RailId, t: number, point: Vec2) => {
    if (rail === skip || t < 0.2 || t >= bestT) return;
    if (point.x < -1 || point.y < -1 || point.x > xIn + 1 || point.y > yIn + 1) return;
    bestT = t;
    best = { point, rail };
  };
  if (dir.y < 0) consider("near", (0 - origin.y) / dir.y, { x: origin.x + dir.x * ((0 - origin.y) / dir.y), y: 0 });
  if (dir.y > 0) consider("far", (yIn - origin.y) / dir.y, { x: origin.x + dir.x * ((yIn - origin.y) / dir.y), y: yIn });
  if (dir.x < 0) consider("left", (0 - origin.x) / dir.x, { x: 0, y: origin.y + dir.y * ((0 - origin.x) / dir.x) });
  if (dir.x > 0) consider("right", (xIn - origin.x) / dir.x, { x: xIn, y: origin.y + dir.y * ((xIn - origin.x) / dir.x) });
  return best;
}
