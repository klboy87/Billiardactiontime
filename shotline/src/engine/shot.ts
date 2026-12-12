import { contactPoint, shaftTip } from "./shaft.ts";
import { BALL_DIAMETER_IN, BALL_RADIUS_IN, NOSE_FROM_POCKET_IN, ballCenterLimits, type Pocket } from "./table.ts";
import {
  add,
  closestPointOnSegment,
  cross,
  dist,
  dot,
  len,
  normalize,
  pointSegmentDistance,
  rotate,
  scale,
  sub,
  type Vec2,
} from "./vec.ts";

export type Speed = "soft" | "medium" | "firm" | "hard";
export type Spin = { x: number; y: number };
export type CutDirection = "left" | "right" | "straight";
export type Difficulty = "Easy" | "Medium" | "Hard" | "Extreme";

export const SPEEDS: Speed[] = ["soft", "medium", "firm", "hard"];

/** Incoming ball speed, meters per second, before the balls touch. */
const SPEED_MPS: Record<Speed, number> = {
  soft: 1.2,
  medium: 1.8,
  firm: 2.35,
  hard: 2.9,
};

/** How much of the available spin bend a given speed actually shows. Slower shots grab the cloth longer. */
const BEND_SCALE: Record<Speed, number> = {
  soft: 1,
  medium: 0.7,
  firm: 0.46,
  hard: 0.28,
};

/** Rolling deceleration, m/s². A single number standing in for cloth. */
const DECEL_MPS2 = 0.55;

export type CutInfo = {
  degrees: number;
  direction: CutDirection;
  /** How much of the object ball is overlapped: 1 is full, 0 is a whisker. Equals 1 − sin(cut). */
  fraction: number;
  fractionLabel: string;
  /** Unit vector, cue center toward the ghost. */
  v: Vec2;
  /** Unit line of centers, ghost toward the object ball, which is the no-throw object direction. */
  u: Vec2;
};

export function ghostBall(object: Vec2, aim: Vec2, diameter = BALL_DIAMETER_IN): Vec2 {
  const u = normalize(sub(aim, object));
  return sub(object, scale(u, diameter));
}

export function ballFraction(cutDeg: number): number {
  const s = Math.sin((Math.min(Math.max(cutDeg, 0), 89.9) * Math.PI) / 180);
  return 1 - s;
}

export function fractionLabel(fraction: number): string {
  if (fraction < 0.12) return "thin";
  const levels = [
    { f: 1, label: "full" },
    { f: 0.75, label: "¾" },
    { f: 0.5, label: "½" },
    { f: 0.25, label: "¼" },
  ];
  let best = levels[0];
  let bestD = Infinity;
  for (const level of levels) {
    const d = Math.abs(level.f - fraction);
    if (d < bestD) {
      bestD = d;
      best = level;
    }
  }
  return best.label;
}

/**
 * Cut angle between the cue's incoming line (through the ghost) and the line
 * of centers. "To the right" means the object ball leaves to the shooter's right.
 */
export function cutInfo(cue: Vec2, object: Vec2, aim: Vec2): CutInfo {
  const toAim = sub(aim, object);
  const u = len(toAim) < 1e-6 ? { x: 1, y: 0 } : normalize(toAim);
  const ghost = ghostBall(object, aim);
  const toGhost = sub(ghost, cue);
  const v = len(toGhost) < 1e-5 ? u : normalize(toGhost);
  const cos = clamp01(dot(v, u));
  const degrees = (Math.acos(cos) * 180) / Math.PI;
  const side = cross(v, u);
  let direction: CutDirection = "straight";
  if (degrees >= 0.75) direction = side > 0 ? "left" : "right";
  const fraction = ballFraction(degrees);
  return { degrees, direction, fraction, fractionLabel: fractionLabel(fraction), v, u };
}

/**
 * Stun departure: equal balls, object ball at rest, no english and no follow.
 * The cue ball keeps only the velocity perpendicular to the line of centers,
 * which is the 90° tangent line. A full hit stops the cue ball, so this
 * returns null.
 */
export function stunDeparture(v: Vec2, u: Vec2): Vec2 | null {
  const tangent = sub(v, scale(u, dot(v, u)));
  if (len(tangent) < 1e-4) return null;
  return normalize(tangent);
}

/**
 * Follow (positive) rotates the departure off the tangent toward the object
 * ball. Draw (negative) rotates it the other way. Side english adds a smaller
 * extra twist. This is a coaching curve, not a full collision simulation.
 */
export function departureDirection(
  v: Vec2,
  u: Vec2,
  follow: number,
  side: number,
  speed: Speed,
): Vec2 | null {
  const tangent = stunDeparture(v, u);
  const f = clamp11(follow);
  const bend = f * 0.85 * BEND_SCALE[speed];
  let dir: Vec2;
  if (!tangent) {
    if (f > 0.08) dir = u;
    else if (f < -0.08) dir = scale(u, -1);
    else return null;
  } else {
    dir = normalize(add(scale(tangent, Math.cos(bend)), scale(u, Math.sin(bend))));
  }
  const kick = clamp11(side) * 0.22 * BEND_SCALE[speed];
  if (Math.abs(kick) > 1e-4) dir = rotate(dir, kick);
  return len(dir) < 0.5 ? null : dir;
}

/** Peak cut-induced throw, radians, near a half-ball hit. Optional compensation only. */
export function throwAngleRad(cutRad: number): number {
  const peak = (4.2 * Math.PI) / 180;
  return peak * Math.sin(2 * Math.min(Math.abs(cutRad), Math.PI / 2));
}

/** Shift the aim point so the line of centers is slightly thinner than the pocket line. */
export function compensatedAim(cue: Vec2, object: Vec2, aim: Vec2): Vec2 {
  const info = cutInfo(cue, object, aim);
  if (info.direction === "straight" || info.degrees < 1) return aim;
  const sign = info.direction === "left" ? 1 : -1;
  const u2 = rotate(info.u, sign * throwAngleRad((info.degrees * Math.PI) / 180));
  const distance = Math.max(dist(aim, object), 1);
  return add(object, scale(u2, distance));
}

export type TraceResult = {
  points: Vec2[];
  distanceIn: number;
  scratches: boolean;
  scratchPocketId?: string;
  stoppedByBall?: Vec2;
};

/**
 * Straight-line cue path with cushion gaps at the pockets.
 * Side english kicks the rebound along the rail. Distance is capped by the
 * speed budget, so the line ends where a rolling ball would stop.
 */
export function traceCuePath(
  start: Vec2,
  direction: Vec2,
  maxDist: number,
  xIn: number,
  yIn: number,
  pockets: readonly Pocket[],
  obstacles: readonly Vec2[],
  sideSpin: number,
): TraceResult {
  const points: Vec2[] = [{ x: start.x, y: start.y }];
  let pos = { x: start.x, y: start.y };
  let dir = normalize(direction);
  let remaining = Math.max(0, maxDist);
  if (len(dir) < 0.5 || remaining < 0.2) {
    return { points, distanceIn: 0, scratches: false };
  }

  for (const ball of obstacles) {
    if (dist(ball, pos) < BALL_DIAMETER_IN - 0.05) {
      return { points, distanceIn: 0, scratches: false, stoppedByBall: ball };
    }
  }

  let scratches = false;
  let scratchPocketId: string | undefined;
  let stoppedByBall: Vec2 | undefined;

  for (let bounce = 0; bounce < 8 && remaining > 0.2; bounce++) {
    const rail = nextRail(pos, dir, xIn, yIn);
    const ballHit = nextObstacle(pos, dir, obstacles, remaining);
    const railT = rail ? rail.t : Infinity;

    if (ballHit && ballHit.t < railT && ballHit.t <= remaining) {
      pos = add(pos, scale(dir, ballHit.t));
      points.push(pos);
      stoppedByBall = ballHit.ball;
      remaining = 0;
      break;
    }

    if (!rail || rail.t > remaining) {
      pos = add(pos, scale(dir, remaining));
      points.push(pos);
      remaining = 0;
      break;
    }

    const pocketId = pocketAtRail(rail, pockets);
    if (pocketId) {
      const travel = Math.min(rail.t, remaining);
      pos = add(pos, scale(dir, travel));
      points.push(pos);
      scratches = true;
      scratchPocketId = pocketId;
      break;
    }

    const travel = Math.min(rail.t, remaining);
    pos = add(pos, scale(dir, travel));
    points.push(pos);
    remaining -= travel;
    if (remaining <= 0.2) break;
    dir = reflect(dir, rail.normal, sideSpin);
    pos = add(pos, scale(dir, 0.06));
  }

  let distanceIn = 0;
  for (let i = 1; i < points.length; i++) distanceIn += dist(points[i], points[i - 1]);
  return { points, distanceIn, scratches, scratchPocketId, stoppedByBall };
}

export function directionEntersPocket(object: Vec2, dir: Vec2, pocket: Pocket): boolean {
  return rayHitsWindow(object, dir, pocket.jawA, pocket.jawB, BALL_RADIUS_IN);
}

/**
 * Distance along the ray to the jaw opening, if the ball's center clears both
 * tips. Null when the ray misses the mouth or hits a jaw.
 */
export function rayWindowT(
  origin: Vec2,
  dirIn: Vec2,
  jawA: Vec2,
  jawB: Vec2,
  inset: number,
): number | null {
  const ab = sub(jawB, jawA);
  const abLen = len(ab);
  const d = normalize(dirIn);
  if (abLen < 1e-6 || len(d) < 0.5) return null;
  const detC = cross(ab, d);
  if (Math.abs(detC) < 1e-9) return null;
  const rhs = sub(jawA, origin);
  const t = cross(ab, rhs) / detC;
  const s = cross(d, rhs) / detC;
  if (t < 0.02) return null;
  const insetS = inset / abLen;
  if (insetS * 2 >= 0.98) return null;
  if (s < insetS || s > 1 - insetS) return null;
  return t;
}

/** True when the ray crosses the jaw opening inside both tips. */
export function rayHitsWindow(
  origin: Vec2,
  dirIn: Vec2,
  jawA: Vec2,
  jawB: Vec2,
  inset: number,
): boolean {
  return rayWindowT(origin, dirIn, jawA, jawB, inset) != null;
}

/** How far a rolling cue ball travels after contact, in inches. */
export function cueRollIn(v: Vec2, u: Vec2, follow: number, speed: Speed): number {
  const outSpeed = cueSpeedAfter(v, u, follow, SPEED_MPS[speed]);
  return (outSpeed * outSpeed) / (2 * DECEL_MPS2) / 0.0254;
}

export type Block = { at: Vec2; phase: "aim" | "object" | "cue" };

export type ShotRead = {
  pocket: Pocket;
  ghost: Vec2;
  cutDeg: number;
  direction: CutDirection;
  fraction: number;
  fractionLabel: string;
  toleranceDeg: number;
  difficulty: Difficulty;
  enters: boolean;
  makeable: boolean;
  wrongSide: boolean;
  overlapping: boolean;
  ghostOffTable: boolean;
  blocked: Block | null;
  cuePath: Vec2[];
  cueDistanceIn: number;
  scratches: boolean;
  scratchPocketId?: string;
  stopsAtContact: boolean;
  objectEnd: Vec2;
  objectDir: Vec2;
  missIn: number;
  coaching: string;
  /** Cue ball goes to the pocket itself. No object ball and no ghost. */
  cueOnly?: boolean;
  /** Contact point on the back of the object ball. Null for a cue-only shot. */
  contact: Vec2 | null;
  /** Shaft-edge aiming line. Null for a cue-only shot. */
  shaftText: string | null;
  shaftNote: string | null;
};

export type ShotInput = {
  cue: Vec2;
  object: Vec2;
  extras: readonly Vec2[];
  pocket: Pocket;
  xIn: number;
  yIn: number;
  pockets: readonly Pocket[];
  speed: Speed;
  spin: Spin;
  throwOn: boolean;
};

export function solveShot(input: ShotInput): ShotRead {
  const { cue, object, pocket, extras, speed, spin, throwOn, xIn, yIn, pockets } = input;
  const overlapping = dist(cue, object) < BALL_DIAMETER_IN - 0.04;
  const aim = throwOn ? compensatedAim(cue, object, pocket.aim) : pocket.aim;
  const info = cutInfo(cue, object, aim);
  const ghost = ghostBall(object, aim);
  const ghostOffTable = !inside(ghost, xIn, yIn, -0.15);
  const pocketDir = normalize(sub(pocket.aim, object));
  const wrongSide = dot(sub(cue, object), pocketDir) > -BALL_DIAMETER_IN * 0.3;

  const baseThrow = throwOn ? throwAngleRad((info.degrees * Math.PI) / 180) : 0;
  const nominalTravel = applyThrow(info.u, info.v, baseThrow);
  const enters = !overlapping && !wrongSide && directionEntersPocket(object, nominalTravel, pocket);

  const aimBlock = firstBlocker(cue, ghost, extras);
  const objectBlock = firstBlocker(object, pocket.aim, [...extras, cue]);
  let blocked: Block | null = null;
  if (aimBlock) blocked = { at: aimBlock, phase: "aim" };
  else if (objectBlock) blocked = { at: objectBlock, phase: "object" };

  function makes(errorRad: number): boolean {
    if (overlapping || wrongSide) return false;
    if (Math.abs(errorRad) < 1e-8) return directionEntersPocket(object, nominalTravel, pocket);
    const v0 = normalize(sub(ghost, cue));
    if (len(v0) < 0.5) return false;
    const vErr = rotate(v0, errorRad);
    const t = rayHitCircle(cue, vErr, object, BALL_DIAMETER_IN + 0.002);
    if (t == null) return false;
    const contact = add(cue, scale(normalize(vErr), t));
    const u = normalize(sub(object, contact));
    const travel = applyThrow(u, vErr, baseThrow);
    return directionEntersPocket(object, travel, pocket);
  }

  const toleranceDeg = enters ? Math.min(maxAimError(makes, 1), maxAimError(makes, -1)) : 0;
  const difficulty = difficultyFor(toleranceDeg);

  const depart = departureDirection(info.v, info.u, spin.y, spin.x, speed);
  const stopsAtContact = !depart;
  const budgetIn = depart ? cueRollIn(info.v, info.u, spin.y, speed) : 0;

  let cuePath: Vec2[] = [ghost];
  let cueDistanceIn = 0;
  let scratches = false;
  let scratchPocketId: string | undefined;
  if (depart && !ghostOffTable && !overlapping) {
    const traced = traceCuePath(ghost, depart, budgetIn, xIn, yIn, pockets, extras, spin.x);
    cuePath = traced.points;
    cueDistanceIn = traced.distanceIn;
    scratches = traced.scratches;
    scratchPocketId = traced.scratchPocketId;
    if (traced.stoppedByBall && !blocked) {
      blocked = { at: traced.stoppedByBall, phase: "cue" };
    }
  }

  const objectDir = nominalTravel;
  let objectEnd = pocket.hole;
  if (blocked?.phase === "object") {
    objectEnd = closestPointOnSegment(blocked.at, object, pocket.aim);
  } else if (!enters) {
    objectEnd = rayBoxExit(object, objectDir, xIn, yIn) ?? add(object, scale(objectDir, 24));
  }
  const missIn = enters ? 0 : missDistance(object, objectDir, pocket.aim);

  const clear = enters && !blocked && !wrongSide && !overlapping && !ghostOffTable;
  const makeable = clear && !scratches;
  const shaft = shaftTip(info.degrees, info.direction);

  const read: ShotRead = {
    pocket,
    ghost,
    cutDeg: info.degrees,
    direction: info.direction,
    fraction: info.fraction,
    fractionLabel: info.fractionLabel,
    toleranceDeg,
    difficulty,
    enters,
    makeable,
    wrongSide,
    overlapping,
    ghostOffTable,
    blocked,
    cuePath,
    cueDistanceIn,
    scratches,
    scratchPocketId,
    stopsAtContact,
    objectEnd,
    objectDir,
    missIn,
    coaching: "",
    contact: contactPoint(object, pocket.aim),
    shaftText: shaft.text,
    shaftNote: shaft.note,
  };
  read.coaching = coachingFor(read, spin);
  return read;
}

/** Cue ball's own line into a pocket. No object ball and no ghost. */
export function solveCueToPocket(input: Omit<ShotInput, "object" | "throwOn">): ShotRead {
  const { cue, pocket, extras, xIn, yIn } = input;
  const dir = normalize(sub(pocket.aim, cue));
  const travel = len(dir) > 0.5 ? dir : { x: 0, y: 1 };
  const enters = directionEntersPocket(cue, travel, pocket);
  const blocker = firstBlocker(cue, pocket.aim, extras);
  const blocked = blocker ? { at: blocker, phase: "object" as const } : null;
  const objectEnd = blocker
    ? closestPointOnSegment(blocker, cue, pocket.aim)
    : enters
      ? pocket.hole
      : rayBoxExit(cue, travel, xIn, yIn) ?? add(cue, scale(travel, 36));
  const read: ShotRead = {
    pocket,
    ghost: cue,
    cutDeg: 0,
    direction: "straight",
    fraction: 1,
    fractionLabel: "cue ball",
    toleranceDeg: 0,
    difficulty: enters && !blocked ? "Easy" : "Hard",
    enters,
    makeable: enters && !blocked,
    wrongSide: false,
    overlapping: false,
    ghostOffTable: false,
    blocked,
    cuePath: [],
    cueDistanceIn: 0,
    scratches: false,
    stopsAtContact: true,
    objectEnd,
    objectDir: travel,
    missIn: enters ? 0 : missDistance(cue, travel, pocket.aim),
    coaching: blocked ? "A ball is in the way." : enters ? "Cue ball to the pocket." : "The cue ball misses that pocket.",
    cueOnly: true,
    contact: null,
    shaftText: null,
    shaftNote: null,
  };
  return read;
}

export function chooseCuePocket(input: Omit<ShotInput, "object" | "throwOn" | "pocket">): ShotRead {
  let best: ShotRead | null = null;
  let bestScore = -Infinity;
  for (const pocket of input.pockets) {
    const shot = solveCueToPocket({ ...input, pocket });
    const score = (shot.enters ? 80 : 0) - (shot.blocked ? 30 : 0) - shot.missIn;
    if (score > bestScore) {
      bestScore = score;
      best = shot;
    }
  }
  return best ?? solveCueToPocket({ ...input, pocket: input.pockets[0] });
}

export function choosePocket(input: Omit<ShotInput, "pocket">): ShotRead {
  let best: ShotRead | null = null;
  let bestScore = -Infinity;
  for (const pocket of input.pockets) {
    const shot = solveShot({ ...input, pocket });
    const score = scoreShot(shot);
    if (score > bestScore) {
      bestScore = score;
      best = shot;
    }
  }
  if (!best) {
    return solveShot({ ...input, pocket: input.pockets[0] });
  }
  return best;
}

export function difficultyFor(tol: number): Difficulty {
  // Buckets sit on the cue-aim window, which is a fraction of a degree once the
  // cut and the distance to the pocket are both real. A straight-in from close
  // range is the thing that clears one degree.
  if (tol >= 1) return "Easy";
  if (tol >= 0.3) return "Medium";
  if (tol >= 0.06) return "Hard";
  return "Extreme";
}

export function cueSpeedAfter(v: Vec2, u: Vec2, follow: number, incoming: number): number {
  const along = dot(v, u);
  const tangent = Math.sqrt(Math.max(0, 1 - along * along));
  const f = clamp11(follow);
  const spinPush = f * (f >= 0 ? 0.72 : 0.8);
  return incoming * Math.hypot(tangent, spinPush);
}

function scoreShot(shot: ShotRead): number {
  if (shot.overlapping || shot.wrongSide || shot.ghostOffTable) return -1000 - shot.cutDeg;
  if (!shot.enters) return -400 - shot.missIn;
  if (shot.blocked?.phase === "aim" || shot.blocked?.phase === "object") return -80 + shot.toleranceDeg;
  // Speed and spin change where the cue ball runs. They should not switch the called pocket.
  let score = 20 + shot.toleranceDeg;
  if (shot.cutDeg > 65) score -= 3;
  return score;
}

function coachingFor(shot: ShotRead, spin: Spin): string {
  if (shot.overlapping) return "Those two balls are touching. Separate them a little.";
  if (shot.wrongSide) return "The cue ball has to come from behind the object ball.";
  if (shot.ghostOffTable) return "The ghost ball sits off the table. Pick another pocket.";
  if (shot.blocked?.phase === "aim") return "Another ball is sitting on the aim line.";
  if (shot.blocked?.phase === "object") return "Another ball is blocking the way to the pocket.";
  if (!shot.enters) return "That line misses the pocket. Try another pocket.";
  if (shot.scratches) return "The object ball goes in, and the cue ball scratches. Try draw, or a softer hit.";
  if (shot.blocked?.phase === "cue") return "The object ball goes in. The cue ball runs into another ball.";
  if (shot.stopsAtContact) return "Stun shot. The cue ball stops where the balls touch.";
  if (shot.cutDeg >= 48) return "Thin cut. Aim the cue ball at the ghost, wide of the object ball.";
  if (spin.y > 0.4) return "Follow bends the cue ball forward of the 90° line.";
  if (spin.y < -0.4) return "Draw bends the cue ball back from the 90° line.";
  return "Aim the cue ball at the ghost ball.";
}

function applyThrow(u: Vec2, v: Vec2, throwRad: number): Vec2 {
  if (throwRad < 1e-5) return u;
  const sign = cross(v, u) > 0 ? 1 : -1;
  return normalize(rotate(u, -sign * throwRad));
}

function maxAimError(makes: (errorRad: number) => boolean, sign: number): number {
  if (!makes(0)) return 0;
  const cap = 12;
  if (makes((sign * cap * Math.PI) / 180)) return cap;
  let lo = 0;
  let hi = (cap * Math.PI) / 180;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (makes(sign * mid)) lo = mid;
    else hi = mid;
  }
  return (lo * 180) / Math.PI;
}

function firstBlocker(a: Vec2, b: Vec2, balls: readonly Vec2[]): Vec2 | null {
  const ab = sub(b, a);
  const abLen2 = dot(ab, ab);
  if (abLen2 < 1e-8) return null;
  let best: Vec2 | null = null;
  let bestT = Infinity;
  for (const ball of balls) {
    if (pointSegmentDistance(ball, a, b) >= BALL_DIAMETER_IN - 0.04) continue;
    const t = dot(sub(ball, a), ab) / abLen2;
    if (t < bestT) {
      bestT = t;
      best = ball;
    }
  }
  return best;
}

function missDistance(origin: Vec2, dir: Vec2, aim: Vec2): number {
  const d = normalize(dir);
  if (len(d) < 0.5) return Infinity;
  return Math.abs(cross(d, sub(aim, origin)));
}

function inside(p: Vec2, xIn: number, yIn: number, margin: number): boolean {
  return p.x >= margin && p.y >= margin && p.x <= xIn - margin && p.y <= yIn - margin;
}

function rayBoxExit(origin: Vec2, dirIn: Vec2, xIn: number, yIn: number): Vec2 | null {
  const d = normalize(dirIn);
  if (len(d) < 0.5) return null;
  let best = Infinity;
  const consider = (t: number) => {
    if (t > 0.05 && t < best) best = t;
  };
  if (d.x < 0) consider((0 - origin.x) / d.x);
  if (d.x > 0) consider((xIn - origin.x) / d.x);
  if (d.y < 0) consider((0 - origin.y) / d.y);
  if (d.y > 0) consider((yIn - origin.y) / d.y);
  if (!Number.isFinite(best)) return null;
  return add(origin, scale(d, best));
}

type RailHit = { t: number; point: Vec2; normal: Vec2; edge: "left" | "right" | "near" | "far" };

function nextRail(pos: Vec2, dir: Vec2, xIn: number, yIn: number): RailHit | null {
  const box = ballCenterLimits(xIn, yIn);
  const minX = box.minX;
  const maxX = box.maxX;
  const minY = box.minY;
  const maxY = box.maxY;
  let best: RailHit | null = null;
  const consider = (t: number, normal: Vec2, edge: RailHit["edge"]) => {
    if (t < 0.05) return;
    const point = add(pos, scale(dir, t));
    if (edge === "left" || edge === "right") {
      if (point.y < minY - 0.2 || point.y > maxY + 0.2) return;
    } else if (point.x < minX - 0.2 || point.x > maxX + 0.2) return;
    if (!best || t < best.t) best = { t, point, normal, edge };
  };
  if (dir.x < -1e-8) consider((minX - pos.x) / dir.x, { x: 1, y: 0 }, "left");
  if (dir.x > 1e-8) consider((maxX - pos.x) / dir.x, { x: -1, y: 0 }, "right");
  if (dir.y < -1e-8) consider((minY - pos.y) / dir.y, { x: 0, y: 1 }, "near");
  if (dir.y > 1e-8) consider((maxY - pos.y) / dir.y, { x: 0, y: -1 }, "far");
  return best;
}

function nextObstacle(
  pos: Vec2,
  dir: Vec2,
  obstacles: readonly Vec2[],
  maxT: number,
): { t: number; ball: Vec2 } | null {
  let best: { t: number; ball: Vec2 } | null = null;
  for (const ball of obstacles) {
    const t = rayHitCircle(pos, dir, ball, BALL_DIAMETER_IN);
    if (t == null || t > maxT) continue;
    if (!best || t < best.t) best = { t, ball };
  }
  return best;
}

function pocketAtRail(hit: RailHit, pockets: readonly Pocket[]): string | null {
  const point = {
    x: hit.edge === "left" ? hit.point.x - NOSE_FROM_POCKET_IN : hit.edge === "right" ? hit.point.x + NOSE_FROM_POCKET_IN : hit.point.x,
    y: hit.edge === "near" ? hit.point.y - NOSE_FROM_POCKET_IN : hit.edge === "far" ? hit.point.y + NOSE_FROM_POCKET_IN : hit.point.y,
  };
  let best: { id: string; d: number } | null = null;
  for (const pocket of pockets) {
    const d = dist(point, pocket.aim);
    const limit = pocket.kind === "corner" ? 3.15 : 3.05;
    if (d < limit && (!best || d < best.d)) best = { id: pocket.id, d };
  }
  return best?.id ?? null;
}

function reflect(dir: Vec2, normal: Vec2, sideSpin: number): Vec2 {
  const n = normalize(normal);
  const d = dot(dir, n);
  const bounced = sub(dir, scale(n, 2 * d));
  const tangent = { x: -n.y, y: n.x };
  const kick = clamp11(sideSpin) * 0.42;
  return normalize(add(bounced, scale(tangent, kick)));
}

/** First positive intersection of a ray with a circle. Radius is for the center path. */
export function rayHitCircle(origin: Vec2, dirIn: Vec2, center: Vec2, radius: number): number | null {
  const d = normalize(dirIn);
  if (len(d) < 0.5) return null;
  const f = sub(origin, center);
  const b = 2 * dot(f, d);
  const c = dot(f, f) - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / 2;
  const t2 = (-b + s) / 2;
  if (t1 > 0.04) return t1;
  if (t2 > 0.04) return t2;
  return null;
}

function clamp01(n: number): number {
  return Math.max(-1, Math.min(1, n));
}

function clamp11(n: number): number {
  return Math.max(-1, Math.min(1, n));
}
