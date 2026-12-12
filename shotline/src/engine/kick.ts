import {
  angleFromRail,
  cushionContactPoint,
  diamondCount,
  diamondLabel,
  leaveDirection,
  RAIL_NAME,
  type RailId,
} from "./bank.ts";
import { sidLabel } from "./sid.ts";
import { rayWindowT } from "./shot.ts";
import { BALL_DIAMETER_IN, BALL_RADIUS_IN, NOSE_FROM_POCKET_IN, ballCenterLimits, type Pocket } from "./table.ts";
import {
  add,
  closestPointOnSegment,
  dist,
  dot,
  len,
  normalize,
  scale,
  sub,
  type Vec2,
} from "./vec.ts";

/** How many rails a solved kick may use. Tracing supports the same cap. */
export const KICK_RAIL_MAX = 10;

/** "Any" stays short. A longer kick is a deliberate 7+ choice. */
export const KICK_ANY_RAILS = 4;

export function kickRailLimit(rails: KickRails): number {
  if (rails === "any") return KICK_ANY_RAILS;
  if (rails === "7+") return KICK_RAIL_MAX;
  return Math.max(1, Math.min(KICK_RAIL_MAX, rails));
}

export type KickRails = "any" | "7+" | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type KickHit = {
  index: number;
  rail: RailId;
  railName: string;
  /** Ball center, one radius inside the rubber. */
  contact: Vec2;
  /** Same point as `contact`. */
  center: Vec2;
  /** Rubber nose: x = 0 or x = w on the side rails, y = 0 or y = h on the end rails. */
  cushionContact: Vec2;
  intoDeg: number;
  offDeg: number;
  diamonds: number;
  diamondText: string;
  outDir: Vec2;
};

export type KickMark = {
  kind: "pocket" | "ball";
  at: Vec2;
  name: string;
  /** Rails already bounced when the path reaches this. */
  afterRail: number;
};

export type KickPath = {
  hits: KickHit[];
  points: Vec2[];
  end: Vec2;
  /** Inches between the path and the end spot. 0 means it runs through the spot. */
  missIn: number;
  /** Rails bounced before the path reaches the end spot. */
  rails: number;
  marks: KickMark[];
  manual: boolean;
  /** SID one-rail readout. Null for every other kick. */
  sid: string | null;
};

export type KickTable = {
  start: Vec2;
  end: Vec2 | null;
  xIn: number;
  yIn: number;
  pockets: readonly Pocket[];
  balls: readonly Vec2[];
  ignoreBalls: boolean;
  correctionDeg: number;
  /** When set, only paths whose first cushion is this rail. */
  firstRail?: RailId | "auto" | null;
};

type RailHit = { rail: RailId; t: number; contact: Vec2; normal: Vec2 };

function boxOf(xIn: number, yIn: number) {
  return ballCenterLimits(xIn, yIn);
}

function clampAlong(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

export function railNormal(rail: RailId): Vec2 {
  if (rail === "near") return { x: 0, y: 1 };
  if (rail === "far") return { x: 0, y: -1 };
  if (rail === "left") return { x: 1, y: 0 };
  return { x: -1, y: 0 };
}

/** Ball-center contact on the inset cushion. `along` is x on the end rails and y on the side rails. */
export function railContact(rail: RailId, along: number, xIn: number, yIn: number): Vec2 {
  const box = boxOf(xIn, yIn);
  if (rail === "near") return { x: clampAlong(along, box.minX, box.maxX), y: box.minY };
  if (rail === "far") return { x: clampAlong(along, box.minX, box.maxX), y: box.maxY };
  if (rail === "left") return { x: box.minX, y: clampAlong(along, box.minY, box.maxY) };
  return { x: box.maxX, y: clampAlong(along, box.minY, box.maxY) };
}

export function nearestRail(
  table: Vec2,
  xIn: number,
  yIn: number,
): { rail: RailId; along: number; distance: number; contact: Vec2 } {
  const box = boxOf(xIn, yIn);
  const options: { rail: RailId; along: number; line: number; at: number }[] = [
    { rail: "near", along: clampAlong(table.x, box.minX, box.maxX), line: box.minY, at: table.y },
    { rail: "far", along: clampAlong(table.x, box.minX, box.maxX), line: box.maxY, at: table.y },
    { rail: "left", along: clampAlong(table.y, box.minY, box.maxY), line: box.minX, at: table.x },
    { rail: "right", along: clampAlong(table.y, box.minY, box.maxY), line: box.maxX, at: table.x },
  ];
  let best = options[0];
  let bestD = Math.abs(options[0].at - options[0].line);
  for (const option of options.slice(1)) {
    const gap = Math.abs(option.at - option.line);
    if (gap < bestD) {
      best = option;
      bestD = gap;
    }
  }
  return {
    rail: best.rail,
    along: best.along,
    distance: bestD,
    contact: railContact(best.rail, best.along, xIn, yIn),
  };
}

/** A pocket chosen on the mini map, pulled onto the cloth so a kick can end in the mouth. */
export function pocketEndPoint(pocket: Pocket, xIn: number, yIn: number): Vec2 {
  const box = boxOf(xIn, yIn);
  return {
    x: clampAlong(pocket.aim.x, box.minX, box.maxX),
    y: clampAlong(pocket.aim.y, box.minY, box.maxY),
  };
}

function nextCushion(origin: Vec2, dirIn: Vec2, xIn: number, yIn: number, skip: RailId | null): RailHit | null {
  const d = normalize(dirIn);
  if (len(d) < 0.5) return null;
  const box = boxOf(xIn, yIn);
  const found: RailHit[] = [];
  const push = (rail: RailId, t: number, normal: Vec2) => {
    if (rail === skip || !(t > 0.05) || !Number.isFinite(t)) return;
    found.push({ rail, t, contact: add(origin, scale(d, t)), normal });
  };
  if (d.x < 0) push("left", (box.minX - origin.x) / d.x, railNormal("left"));
  if (d.x > 0) push("right", (box.maxX - origin.x) / d.x, railNormal("right"));
  if (d.y < 0) push("near", (box.minY - origin.y) / d.y, railNormal("near"));
  if (d.y > 0) push("far", (box.maxY - origin.y) / d.y, railNormal("far"));
  found.sort((a, b) => a.t - b.t);
  return found[0] ?? null;
}

function bounce(dir: Vec2, normal: Vec2): Vec2 {
  const n = normalize(normal);
  return normalize(sub(dir, scale(n, 2 * dot(dir, n))));
}

function imageCoord(v: number, k: number, size: number): number {
  if (k >= 0) return k % 2 === 0 ? k * size + v : (k + 1) * size - v;
  const a = -k;
  return a % 2 === 0 ? -a * size + v : -(a - 1) * size - v;
}

function makeHit(index: number, hit: RailHit, inDir: Vec2, correction: number, xIn: number, yIn: number): KickHit {
  const into = angleFromRail(inDir, hit.normal);
  let out = bounce(inDir, hit.normal);
  let off = angleFromRail(out, hit.normal);
  if (Math.abs(correction) >= 0.2) {
    off = Math.max(2, Math.min(88, into - correction));
    out = leaveDirection(out, hit.normal, off);
  }
  const diamonds = diamondCount(hit.rail, hit.contact, xIn, yIn);
  const center = { x: hit.contact.x, y: hit.contact.y };
  return {
    index,
    rail: hit.rail,
    railName: RAIL_NAME[hit.rail],
    contact: hit.contact,
    center,
    cushionContact: cushionContactPoint(hit.rail, center, xIn, yIn),
    intoDeg: into,
    offDeg: off,
    diamonds,
    diamondText: diamondLabel(hit.rail, diamonds),
    outDir: out,
  };
}

function legMarks(
  origin: Vec2,
  dir: Vec2,
  maxT: number,
  table: KickTable,
  afterRail: number,
): KickMark[] {
  const found: KickMark[] = [];
  const d = normalize(dir);
  for (const pocket of table.pockets) {
    const t = rayWindowT(origin, d, pocket.jawA, pocket.jawB, NOSE_FROM_POCKET_IN + BALL_RADIUS_IN + 0.35);
    if (t != null && t > 0.15 && t < maxT - 0.12) {
      found.push({
        kind: "pocket",
        at: add(origin, scale(d, t)),
        name: pocket.name,
        afterRail,
      });
    }
  }
  if (!table.ignoreBalls) {
    for (const ball of table.balls) {
      if (dist(ball, table.start) < BALL_DIAMETER_IN * 0.85) continue;
      if (dist(ball, origin) < BALL_DIAMETER_IN * 0.85) continue;
      const along = dot(sub(ball, origin), d);
      if (along < 0.35 || along > maxT - 0.12) continue;
      const at = add(origin, scale(d, along));
      if (dist(at, ball) < BALL_DIAMETER_IN) {
        found.push({ kind: "ball", at, name: "a ball", afterRail });
      }
    }
  }
  return found;
}

function pocketBeside(contact: Vec2, rail: RailId, table: KickTable) {
  for (const pocket of table.pockets) {
    const onRail =
      (rail === "left" && pocket.aim.x < 2) ||
      (rail === "right" && pocket.aim.x > table.xIn - 2) ||
      (rail === "near" && pocket.aim.y < 2) ||
      (rail === "far" && pocket.aim.y > table.yIn - 2);
    if (!onRail) continue;
    const along = rail === "left" || rail === "right" ? Math.abs(contact.y - pocket.aim.y) : Math.abs(contact.x - pocket.aim.x);
    if (along < 3.2) return pocket;
  }
  return null;
}

function traceFrom(table: KickTable, origin: Vec2, dir: Vec2, skip: RailId | null, limit: number): { hits: KickHit[]; marks: KickMark[] } {
  const max = Math.max(0, Math.min(KICK_RAIL_MAX, limit));
  let pos = origin;
  let d = normalize(dir);
  let ignored = skip;
  const hits: KickHit[] = [];
  const marks: KickMark[] = [];
  for (let i = 0; i < max; i++) {
    const hit = nextCushion(pos, d, table.xIn, table.yIn, ignored);
    if (!hit) break;
    marks.push(...legMarks(pos, d, hit.t, table, hits.length));
    const made = makeHit(hits.length + 1, hit, d, table.correctionDeg, table.xIn, table.yIn);
    const pocket = pocketBeside(made.contact, made.rail, table);
    if (pocket) marks.push({ kind: "pocket", at: made.contact, name: pocket.name, afterRail: hits.length });
    hits.push(made);
    pos = hit.contact;
    d = made.outDir;
    ignored = hit.rail;
  }
  return { hits, marks };
}

/** Mirror path from a direction, up to `limit` rails. */
export function traceDirection(table: KickTable, dir: Vec2, limit = KICK_RAIL_MAX): { hits: KickHit[]; marks: KickMark[] } {
  return traceFrom(table, table.start, dir, null, limit);
}

function assemble(table: KickTable, hits: KickHit[], marks: KickMark[], manual: boolean): KickPath {
  const poly: Vec2[] = [table.start, ...hits.map((hit) => hit.contact)];
  if (hits.length > 0) {
    const last = hits[hits.length - 1];
    const next = nextCushion(last.contact, last.outDir, table.xIn, table.yIn, last.rail);
    const reach = next ? Math.max(0.2, next.t - 0.04) : Math.hypot(table.xIn, table.yIn);
    poly.push(add(last.contact, scale(normalize(last.outDir), reach)));
  }
  const end = table.end;
  if (!end || poly.length < 2) {
    const points = poly.length > 1 ? poly : [table.start];
    return {
      hits,
      points,
      end: points[points.length - 1],
      missIn: end ? dist(points[points.length - 1], end) : Number.NaN,
      rails: hits.length,
      marks,
      manual,
      sid: null,
    };
  }
  let best = { dist: Infinity, at: table.start, seg: 0 };
  for (let i = 0; i < poly.length - 1; i++) {
    const at = closestPointOnSegment(end, poly[i], poly[i + 1]);
    const gap = dist(at, end);
    if (gap < best.dist - 1e-6) best = { dist: gap, at, seg: i };
  }
  const points = poly.slice(0, best.seg + 1);
  points.push(best.dist < 0.55 ? end : best.at);
  const kept = marks.filter((mark) => {
    if (mark.afterRail < best.seg) return true;
    if (mark.afterRail !== best.seg) return false;
    const legStart = poly[mark.afterRail] ?? table.start;
    return dist(legStart, mark.at) <= dist(legStart, best.at) + 0.3;
  });
  return {
    hits: hits.slice(0, best.seg),
    points,
    end: points[points.length - 1],
    missIn: best.dist,
    rails: best.seg,
    marks: kept,
    manual,
    sid:
      best.seg === 1 && hits[0] && end
        ? sidLabel({
            start: table.start,
            end,
            contact: hits[0].contact,
            rail: hits[0].rail,
            xIn: table.xIn,
            yIn: table.yIn,
          })
        : null,
  };
}

/** Dragged first-rail contact. The line follows that point, then bounces `limit` rails in all. */
export function kickFromContact(table: KickTable, rail: RailId, along: number, limit = KICK_RAIL_MAX): KickPath | null {
  const contact = railContact(rail, along, table.xIn, table.yIn);
  const travel = sub(contact, table.start);
  if (len(travel) < 0.45) return null;
  const capped = Math.max(1, Math.min(KICK_RAIL_MAX, limit));
  const inDir = normalize(travel);
  const firstHit: RailHit = { rail, t: len(travel), contact, normal: railNormal(rail) };
  const first = makeHit(1, firstHit, inDir, table.correctionDeg, table.xIn, table.yIn);
  const marks = legMarks(table.start, inDir, len(travel), table, 0);
  const rest = traceFrom(table, contact, first.outDir, rail, capped - 1);
  const hits = [first, ...rest.hits.map((hit, index) => ({ ...hit, index: index + 2 }))];
  return assemble(table, hits, [...marks, ...rest.marks], true);
}

function shortestLeg(path: KickPath): number {
  let min = Infinity;
  for (let i = 1; i < path.points.length; i++) min = Math.min(min, dist(path.points[i - 1], path.points[i]));
  return Number.isFinite(min) ? min : 0;
}

function railCounts(rails: KickRails): number[] {
  if (rails === "any") return [1, 2, 3, 4];
  if (rails === "7+") return [7, 8, 9, 10];
  return [kickRailLimit(rails)];
}

/**
 * First-rail contacts that send `start` through `end` after exactly N mirror rails.
 * Lowest rail counts come first. The closest miss is kept when nothing passes through.
 */
export function solveKick(table: KickTable, rails: KickRails): KickPath[] {
  if (!table.end) return [];
  const box = boxOf(table.xIn, table.yIn);
  const startI = { x: table.start.x - box.minX, y: table.start.y - box.minY };
  const endI = { x: table.end.x - box.minX, y: table.end.y - box.minY };
  const found: KickPath[] = [];
  for (const n of railCounts(rails)) {
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        if (Math.abs(i) + Math.abs(j) !== n) continue;
        const image = { x: imageCoord(endI.x, i, box.w), y: imageCoord(endI.y, j, box.h) };
        const dir = normalize(sub(image, startI));
        if (len(dir) < 0.5) continue;
        const traced = traceFrom(table, table.start, dir, null, n);
        if (traced.hits.length !== n) continue;
        if (table.firstRail && table.firstRail !== "auto" && traced.hits[0]?.rail !== table.firstRail) continue;
        const path = assemble(table, traced.hits, traced.marks, false);
        if (path.rails !== n) continue;
        if (path.missIn > 8) continue;
        found.push(path);
      }
    }
  }
  found.sort((a, b) => a.rails - b.rails || shortestLeg(b) - shortestLeg(a) || a.missIn - b.missIn);
  const deduped: KickPath[] = [];
  for (const path of found) {
    const first = path.hits[0];
    if (!first) continue;
    const duplicate = deduped.some((other) => {
      const hit = other.hits[0];
      return hit != null && hit.rail === first.rail && other.rails === path.rails && dist(hit.contact, first.contact) < 1.25;
    });
    if (!duplicate) deduped.push(path);
  }
  const through = deduped.filter((path) => path.missIn <= 2.25);
  const ranked = (through.length > 0 ? through : deduped.slice(0, 1)).slice(0, 8);
  const shown = table.ignoreBalls ? ranked : ranked.filter((path) => !path.marks.some((mark) => mark.kind === "ball"));
  if (Math.abs(table.correctionDeg) < 0.2) return shown;
  return shown.map((path) => {
    const first = path.hits[0];
    if (!first) return path;
    const along = first.rail === "left" || first.rail === "right" ? first.contact.y : first.contact.x;
    const bent = kickFromContact(table, first.rail, along, path.rails);
    return bent ? { ...bent, manual: false } : path;
  });
}
