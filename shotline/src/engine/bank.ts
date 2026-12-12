import { immonenAim, immonenNotes } from "./immonen.ts";
import {
  BALL_DIAMETER_IN,
  BALL_RADIUS_IN,
  ballCenterLimits,
  jawOnBallPath,
  NOSE_FROM_POCKET_IN,
  type Pocket,
} from "./table.ts";
import {
  cueRollIn,
  cutInfo,
  engineCueTrace,
  ghostBall,
  rayWindowT,
  type CutDirection,
  type ShotRead,
  type Speed,
  type Spin,
} from "./shot.ts";
import {
  add,
  cross,
  dist,
  dot,
  len,
  normalize,
  pointSegmentDistance,
  scale,
  sub,
  type Vec2,
} from "./vec.ts";

export type RailId = "near" | "right" | "far" | "left";

export type BankReject = "too-close" | "no-crossing" | "off-segment" | "other-rail" | "pocket" | "misses" | "blocked";

type RailLine = {
  id: RailId;
  name: string;
  at: number;
  axis: "x" | "y";
  normal: Vec2;
  origin: Vec2;
  segments: [number, number][];
};

export type BankPath = {
  rail: RailId;
  railName: string;
  contact: Vec2;
  /** Inward normal of the cushion the ball center hits. */
  normal: Vec2;
  /** Diamonds from the near end (side rails) or the left end (end rails). */
  diamonds: number;
  diamondText: string;
  /** Angle between the path and the cushion. 0 runs along the rail, 90 is square. */
  intoRailDeg: number;
  offRailDeg: number;
  /** Complement of the into-rail angle: 0 is square, 90 runs along the rail. */
  fromSquareDeg: number;
  pocket: Pocket;
  object: Vec2;
  hole: Vec2;
  /** Leave from the contact when the short/long slider is off the mirror. Null when the slider is centered. */
  correctedEnd: Vec2 | null;
  correctionDeg: number;
  ghost: Vec2 | null;
  cutDeg: number | null;
  direction: CutDirection | null;
  fraction: number | null;
  fractionLabel: string | null;
  ghostOffTable: boolean;
  wrongSide: boolean;
  overlapping: boolean;
  cuePath: Vec2[];
  cueDistanceIn: number;
  scratches: boolean;
  scratchPocketId?: string;
  stopsAtContact: boolean;
  aimBlocked: boolean;
  /** Cut steeper than about 70°. Still a shot. */
  thin: boolean;
  /** Contact was slid out of a corner jaw onto the cushion. */
  slid: boolean;
  /** Shown with the line. Null when the bank is a plain mirror shot. */
  warning: string | null;
  /** First marked ball the object ball would touch. Null when the lane is clear. */
  ballHit: Vec2 | null;
  /** Along-rail distance from the contact to the pocket, in diamonds. */
  diamondsFromPocket: number;
  /** Contact is within about one diamond of the pocket. */
  shallow: boolean;
  /** Immonen matching numbers, or the Sharivari mirror when no match fits. */
  aimSystem: "immonen" | "mirror";
  /** "Immonen 20 -> 20" or "Mirror aim". */
  aimLabel: string;
  aimNote: string | null;
};

export type BankInput = {
  object: Vec2;
  cue: Vec2 | null;
  extras: readonly Vec2[];
  pocket: Pocket;
  pockets: readonly Pocket[];
  xIn: number;
  yIn: number;
  /** Positive sends the leave longer down the rail. Negative comes up short. Degrees. */
  correctionDeg?: number;
  speed?: Speed;
  spin?: Spin;
};

const RAIL_ORDER: RailId[] = ["near", "right", "far", "left"];

/** Rails for one pocket. "auto" keeps every valid rail of the pocket that has the best bank. */
export function banksForTarget(input: Omit<BankInput, "pocket"> & { pocket: Pocket | "auto" }): BankPath[] {
  if (input.pocket !== "auto") return bankPaths({ ...input, pocket: input.pocket });
  let best: BankPath[] = [];
  let bestScore = -Infinity;
  for (const pocket of input.pockets) {
    const list = bankPaths({ ...input, pocket });
    const lead = list.find((path) => !path.slid) ?? list[0];
    const score = lead ? scoreBank(lead) - (lead.slid ? 40 : 0) : -Infinity;
    if (score > bestScore) {
      bestScore = score;
      best = list;
    }
  }
  return best;
}

export function bankShotRead(path: BankPath): ShotRead {
  const dir = normalize(sub(path.contact, path.object));
  const hasCue = path.ghost != null && Number.isFinite(path.ghost.x);
  return {
    pocket: path.pocket,
    ghost: hasCue ? path.ghost! : { x: Number.NaN, y: Number.NaN },
    cutDeg: path.cutDeg ?? 0,
    direction: path.direction ?? "straight",
    fraction: path.fraction ?? 1,
    fractionLabel: path.fractionLabel ?? "full",
    toleranceDeg: 0,
    difficulty: "Medium",
    enters: true,
    makeable: bankMakeable(path) && hasCue && !path.scratches,
    wrongSide: path.wrongSide,
    overlapping: path.overlapping,
    ghostOffTable: hasCue ? path.ghostOffTable : true,
    blocked: null,
    cuePath: path.cuePath,
    cueDistanceIn: path.cueDistanceIn,
    scratches: path.scratches,
    scratchPocketId: path.scratchPocketId,
    stopsAtContact: path.stopsAtContact,
    objectEnd: path.hole,
    objectDir: len(dir) > 0.5 ? dir : { x: 1, y: 0 },
    missIn: 0,
    coaching: hasCue
      ? "Aim the cue ball at the ghost. That sends the object ball into the rail."
      : "Tap the cue ball. The pink line is the one-rail bank.",
    contact: null,
    shaftText: null,
    shaftNote: null,
  };
}

/** Cuts past this are not a shot. Between 70° and this, the cut is thin but still shown. */
export const BANK_CUT_LIMIT = 85;
export const BANK_THIN_CUT = 70;

export function bankWarning(path: Pick<BankPath, "cutDeg" | "ghostOffTable" | "slid" | "aimBlocked" | "ballHit">): string | null {
  const notes: string[] = [];
  if (path.cutDeg != null && path.cutDeg > BANK_THIN_CUT) notes.push("Thin cut");
  if (path.ghostOffTable) notes.push("Tough");
  if (path.slid) notes.push("Off the jaw");
  if (path.aimBlocked || path.ballHit) notes.push("Hits a ball");
  return notes.length ? notes.join(" · ") : null;
}

/** Geometry that can be played, including a thin cut, a tough leave, or a ball in the way. */
export function bankPlayable(path: BankPath): boolean {
  if (path.overlapping) return false;
  if (path.ghost == null || path.cutDeg == null) return true;
  if (path.wrongSide) return false;
  if (path.cutDeg > BANK_CUT_LIMIT) return false;
  return true;
}

/** A clean bank: playable, ghost on the cloth, cue on the right side. Thin cuts still count. */
export function bankMakeable(path: BankPath): boolean {
  if (!bankPlayable(path)) return false;
  if (path.aimBlocked || path.ballHit) return false;
  if (path.ghost != null && path.ghostOffTable) return false;
  return true;
}

export function describeReject(reason: BankReject): string {
  switch (reason) {
    case "too-close":
      return "the ball is on the rail";
    case "no-crossing":
      return "the line never meets that rail";
    case "off-segment":
      return "the contact falls in a pocket";
    case "other-rail":
      return "another rail is in the way";
    case "pocket":
      return "it falls in a different pocket";
    case "misses":
      return "it misses the jaws";
    case "blocked":
      return "a ball is in the way";
  }
}

/** One wording for the overlay and the panel. Degrees are measured from the cushion; 90° is square into the rail. */
export function bankLabels(path: BankPath): { into: string; off: string; diamonds: string } {
  const into = Math.round(path.intoRailDeg);
  const off = Math.round(path.offRailDeg);
  const rail = path.railName.replace(" rail", "");
  return {
    into: `Into rail ${into}°`,
    off: `Off rail ${off}°`,
    diamonds: `${rail} · ${path.diamondText}`,
  };
}

export function bankPaths(input: BankInput): BankPath[] {
  const found: BankPath[] = [];
  for (const rail of rails(input.xIn, input.yIn, input.pockets)) {
    const hit = evaluateRail(input, rail);
    if (hit.ok && bankPlayable(hit.path)) found.push(hit.path);
  }
  found.sort((a, b) => {
    if (a.slid !== b.slid) return a.slid ? 1 : -1;
    return scoreBank(b) - scoreBank(a) || RAIL_ORDER.indexOf(a.rail) - RAIL_ORDER.indexOf(b.rail);
  });
  return found;
}

export function evaluateRail(
  input: BankInput,
  rail: RailId | RailLine,
): { ok: true; path: BankPath } | { ok: false; reason: BankReject } {
  const line = typeof rail === "string" ? rails(input.xIn, input.yIn, input.pockets).find((item) => item.id === rail) : rail;
  if (!line) return { ok: false, reason: "off-segment" };
  // A bank leaves a cushion and runs to a pocket on a different rail.
  if (railTouchesPocket(line.id, input.pocket, input.xIn, input.yIn)) {
    return { ok: false, reason: "off-segment" };
  }
  const correction = clampCorrection(input.correctionDeg ?? 0);
  const gap = dot(sub(input.object, line.origin), line.normal);
  if (gap < 0.6) return { ok: false, reason: "too-close" };

  const box = ballCenterLimits(input.xIn, input.yIn);
  const entry = {
    x: Math.min(box.maxX, Math.max(box.minX, input.pocket.aim.x)),
    y: Math.min(box.maxY, Math.max(box.minY, input.pocket.aim.y)),
  };
  let aimSystem: "immonen" | "mirror" = "mirror";
  let aimLabel = "Mirror aim";
  let aimNumber: number | null = null;
  let contact = { x: 0, y: 0 };
  let along = 0;
  let slid = false;
  const matched = immonenAim({
    object: input.object,
    pocket: input.pocket,
    rail: line.id,
    xIn: input.xIn,
    yIn: input.yIn,
  });
  if (matched) {
    const matchedAlong = line.axis === "x" ? matched.point.y : matched.point.x;
    const onCushionMatch = line.segments.some(([lo, hi]) => matchedAlong >= lo + 0.08 && matchedAlong <= hi - 0.08);
    const leave = sub(input.pocket.aim, matched.point);
    if (onCushionMatch && len(leave) > 0.4 && dist(input.object, matched.point) > 0.8) {
      contact = matched.point;
      along = matchedAlong;
      aimSystem = "immonen";
      aimNumber = matched.number;
      const shown = Math.round(matched.number);
      aimLabel = `Immonen ${shown} -> ${shown}`;
    }
  }
  if (aimSystem !== "immonen") {
    const mirror = reflectAcross(entry, line);
    const across = sub(mirror, input.object);
    const denom = dot(across, line.normal);
    if (Math.abs(denom) < 1e-8) return { ok: false, reason: "no-crossing" };
    const t = -dot(sub(input.object, line.origin), line.normal) / denom;
    if (t <= 0.02 || t >= 0.995) return { ok: false, reason: "no-crossing" };
    contact = add(input.object, scale(across, t));
    along = line.axis === "x" ? contact.y : contact.x;
    const onCushion = line.segments.some(([lo, hi]) => along >= lo + 0.08 && along <= hi - 0.08);
    if (!onCushion) {
      // A corner bank whose mirror point lands in the jaw is still the shot a
      // player plays: the cushion just outside that jaw, into the same pocket.
      if (!railTouchesPocket(line.id, input.pocket, input.xIn, input.yIn)) {
        return { ok: false, reason: "off-segment" };
      }
      const snapped = snapAlong(line, along);
      if (snapped == null) return { ok: false, reason: "off-segment" };
      along = snapped;
      slid = true;
      contact = line.axis === "x" ? { x: line.at, y: along } : { x: along, y: line.at };
    }
    if (line.axis === "x" && Math.abs(contact.x - line.at) > 0.05) return { ok: false, reason: "no-crossing" };
    if (line.axis === "y" && Math.abs(contact.y - line.at) > 0.05) return { ok: false, reason: "no-crossing" };
  }

  const inDir = normalize(sub(contact, input.object));
  const toPocket = sub(entry, contact);
  if (len(inDir) < 0.5 || len(toPocket) < 0.4) return { ok: false, reason: "too-close" };
  const outDir = normalize(toPocket);
  const contactDist = dist(input.object, contact);

  if (hitsAnotherRailFirst(input.object, inDir, contactDist, line, input.xIn, input.yIn)) {
    return { ok: false, reason: "other-rail" };
  }
  // The target pocket is where this bank is going. Clip only a different pocket on the way in.
  if (crossesPocket(input.object, inDir, contactDist, input.pockets, input.pocket.id)) {
    return { ok: false, reason: "pocket" };
  }
  // A shallow corner entry still goes in if the center clears most of the mouth.
  const mouthA = jawOnBallPath(input.pocket.jawA, input.xIn, input.yIn);
  const mouthB = jawOnBallPath(input.pocket.jawB, input.xIn, input.yIn);
  const throughMouth = rayWindowT(contact, outDir, mouthA, mouthB, BALL_RADIUS_IN * 0.6) != null;
  const towardEntry = dot(sub(entry, contact), outDir) > 0.3 && Math.abs(cross(outDir, sub(entry, contact))) < 0.55;
  if (!throughMouth && !towardEntry) {
    return { ok: false, reason: "misses" };
  }
  if (crossesPocket(contact, outDir, dist(contact, input.pocket.aim), input.pockets, input.pocket.id)) {
    return { ok: false, reason: "pocket" };
  }

  // A marked ball in the lane is shown on the line. It does not hide the bank.
  const ballHit =
    segmentBallHit(input.object, contact, input.extras) ??
    segmentBallHit(contact, input.pocket.aim, input.extras);

  const intoRailDeg = angleFromRail(inDir, line.normal);
  const naturalOff = angleFromRail(outDir, line.normal);
  const offRailDeg = clampAngle(intoRailDeg - correction);
  const shownOff = Math.abs(correction) < 0.2 ? naturalOff : offRailDeg;
  // Rolling along the cushion is not a bank.
  if (shownOff < 5 || naturalOff < 5) return { ok: false, reason: "misses" };
  const diamonds = diamondCount(line.id, contact, input.xIn, input.yIn);
  const unit = Math.max(input.xIn, input.yIn) / 8;
  const pocketAlong = line.axis === "x" ? entry.y : entry.x;
  const diamondsFromPocket = Math.abs(along - pocketAlong) / unit;
  const correctedEnd =
    Math.abs(correction) < 0.2 ? null : correctedLeave(contact, outDir, line.normal, offRailDeg, input.xIn, input.yIn);

  const cueRead = readCue(input, contact);
  const path: BankPath = {
    rail: line.id,
    railName: line.name,
    contact,
    normal: line.normal,
    diamonds,
    diamondText: diamondText(line.id, diamonds),
    intoRailDeg,
    offRailDeg: Math.abs(correction) < 0.2 ? naturalOff : offRailDeg,
    fromSquareDeg: 90 - intoRailDeg,
    pocket: input.pocket,
    object: input.object,
    hole: input.pocket.hole,
    correctedEnd,
    correctionDeg: correction,
    ...cueRead,
    thin: (cueRead.cutDeg ?? 0) > BANK_THIN_CUT,
    slid,
    warning: null,
    ballHit,
    diamondsFromPocket,
    shallow: diamondsFromPocket < 1.05,
    aimSystem,
    aimLabel,
    aimNote: null,
  };
  if (aimSystem === "immonen" && aimNumber != null) {
    const toContact = sub(contact, input.object);
    const toPocket = sub(entry, contact);
    const turn = cross(toContact, toPocket);
    const cutSign = cueRead.direction === "left" ? 1 : cueRead.direction === "right" ? -1 : 0;
    const reverse = cutSign !== 0 && Math.sign(turn) !== 0 && Math.sign(turn) === cutSign;
    path.aimNote = immonenNotes(aimNumber, reverse);
  }
  path.warning = bankWarning(path);
  return { ok: true, path };
}

/** Angle of a travel direction from the cushion face. 90 is straight into the rail. */
export function angleFromRail(dir: Vec2, inwardNormal: Vec2): number {
  const n = normalize(inwardNormal);
  const d = normalize(dir);
  if (len(d) < 0.5 || len(n) < 0.5) return 0;
  const into = Math.min(1, Math.abs(dot(d, n)));
  return (Math.asin(into) * 180) / Math.PI;
}

export function reflectAcross(point: Vec2, rail: { origin: Vec2; normal: Vec2 }): Vec2 {
  const n = normalize(rail.normal);
  const signed = dot(sub(point, rail.origin), n);
  return sub(point, scale(n, 2 * signed));
}

export function diamondCount(rail: RailId, contact: Vec2, xIn: number, yIn: number): number {
  const unit = Math.max(xIn, yIn) / 8;
  const along = rail === "left" || rail === "right" ? contact.y : contact.x;
  return along / unit;
}

export function diamondLabel(rail: RailId, diamonds: number): string {
  return diamondText(rail, diamonds);
}

export const RAIL_NAME: Record<RailId, string> = {
  near: "Near rail",
  right: "Right rail",
  far: "Far rail",
  left: "Left rail",
};

function diamondText(rail: RailId, diamonds: number): string {
  const shown = Math.round(diamonds * 10) / 10;
  const num = Number.isInteger(shown) ? String(shown) : shown.toFixed(1);
  const word = shown === 1 ? "diamond" : "diamonds";
  const end = rail === "left" || rail === "right" ? "the near end" : "the left";
  return `${num} ${word} from ${end}`;
}

function readCue(input: BankInput, contact: Vec2): Pick<
  BankPath,
  | "ghost"
  | "cutDeg"
  | "direction"
  | "fraction"
  | "fractionLabel"
  | "ghostOffTable"
  | "wrongSide"
  | "overlapping"
  | "cuePath"
  | "cueDistanceIn"
  | "scratches"
  | "scratchPocketId"
  | "stopsAtContact"
  | "aimBlocked"
> {
  const empty = {
    ghost: null,
    cutDeg: null,
    direction: null,
    fraction: null,
    fractionLabel: null,
    ghostOffTable: false,
    wrongSide: false,
    overlapping: false,
    cuePath: [] as Vec2[],
    cueDistanceIn: 0,
    scratches: false,
    stopsAtContact: true,
    aimBlocked: false,
  };
  if (!input.cue) return empty;
  const speed = input.speed ?? "medium";
  const spin = input.spin ?? { x: 0, y: 0 };
  const overlapping = dist(input.cue, input.object) < BALL_DIAMETER_IN - 0.04;
  const info = cutInfo(input.cue, input.object, contact);
  const ghost = ghostBall(input.object, contact);
  const ghostOffTable = !inside(ghost, input.xIn, input.yIn, -0.15);
  const toContact = normalize(sub(contact, input.object));
  const wrongSide = dot(sub(input.cue, input.object), toContact) > -BALL_DIAMETER_IN * 0.3;
  const aimBlocked = pathBlocked(input.cue, ghost, input.extras);
  let cuePath: Vec2[] = [ghost];
  let cueDistanceIn = 0;
  let scratches = false;
  let scratchPocketId: string | undefined;
  let stopsAtContact = true;
  if (!ghostOffTable && !overlapping) {
    const traced = engineCueTrace({
      cue: input.cue,
      object: input.object,
      aimAt: contact,
      extras: input.extras,
      xIn: input.xIn,
      yIn: input.yIn,
      pockets: input.pockets,
      speed,
      spin,
      maxDist: cueRollIn(info.v, info.u, spin.y, speed),
    });
    cuePath = traced.points;
    cueDistanceIn = traced.distanceIn;
    scratches = traced.scratches;
    scratchPocketId = traced.scratchPocketId;
    stopsAtContact = traced.cueStops;
  }
  return {
    ghost,
    cutDeg: info.degrees,
    direction: info.direction,
    fraction: info.fraction,
    fractionLabel: info.fractionLabel,
    ghostOffTable,
    wrongSide,
    overlapping,
    cuePath,
    cueDistanceIn,
    scratches,
    scratchPocketId,
    stopsAtContact,
    aimBlocked,
  };
}

function scoreBank(path: BankPath): number {
  const travel = dist(path.object, path.contact) + dist(path.contact, path.pocket.aim);
  let score = 90 - Math.abs(path.intoRailDeg - 40) * 1.15 - travel * 0.12;
  if (path.aimBlocked || path.ballHit || path.wrongSide || path.overlapping) score -= 40;
  if (path.ghostOffTable) score -= 12;
  if (path.thin && path.cutDeg != null) score -= (path.cutDeg - BANK_THIN_CUT) * 1.4;
  if (path.slid) score -= 28;
  if (path.scratches) score -= 4;
  return score;
}

function hitsAnotherRailFirst(
  object: Vec2,
  dir: Vec2,
  contactDist: number,
  rail: RailLine,
  xIn: number,
  yIn: number,
): boolean {
  for (const other of rails(xIn, yIn, [])) {
    if (other.id === rail.id) continue;
    const denom = dot(dir, other.normal);
    if (Math.abs(denom) < 1e-8) continue;
    const t = -dot(sub(object, other.origin), other.normal) / denom;
    if (t > 0.2 && t < contactDist - 0.3) return true;
  }
  return false;
}

function crossesPocket(
  origin: Vec2,
  dir: Vec2,
  maxT: number,
  pockets: readonly Pocket[],
  ignoreId: string | null,
): boolean {
  for (const pocket of pockets) {
    if (pocket.id === ignoreId) continue;
    const t = rayWindowT(origin, dir, pocket.jawA, pocket.jawB, NOSE_FROM_POCKET_IN + BALL_RADIUS_IN);
    if (t != null && t < maxT - 0.2) return true;
  }
  return false;
}

function segmentBallHit(a: Vec2, b: Vec2, balls: readonly Vec2[]): Vec2 | null {
  const ab = sub(b, a);
  const abLen2 = dot(ab, ab);
  if (abLen2 < 1e-8) return null;
  let hit: Vec2 | null = null;
  let nearest = Infinity;
  for (const ball of balls) {
    // The cue ball sits just behind the object. That is the shot, not a ball in the way.
    if (dist(ball, a) < BALL_DIAMETER_IN * 0.95) continue;
    if (pointSegmentDistance(ball, a, b) >= BALL_DIAMETER_IN - 0.08) continue;
    const along = dot(sub(ball, a), ab) / abLen2;
    if (along > 0.04 && along < 1.02 && along < nearest) {
      nearest = along;
      hit = ball;
    }
  }
  return hit;
}

function pathBlocked(a: Vec2, b: Vec2, balls: readonly Vec2[]): boolean {
  return segmentBallHit(a, b, balls) != null;
}

function correctedLeave(contact: Vec2, naturalOut: Vec2, inward: Vec2, offDeg: number, xIn: number, yIn: number): Vec2 {
  const dir = leaveDirection(naturalOut, inward, offDeg);
  const end = rayInsetExit(contact, dir, xIn, yIn);
  return end ?? add(contact, scale(dir, 36));
}

/** Outgoing direction `offDeg` from the cushion, on the same side of the rail as the natural leave. */
export function leaveDirection(naturalOut: Vec2, inwardNormal: Vec2, offDeg: number): Vec2 {
  const n = normalize(inwardNormal);
  const tangent = { x: -n.y, y: n.x };
  const along = dot(naturalOut, tangent) >= 0 ? tangent : scale(tangent, -1);
  const phi = (clampAngle(offDeg) * Math.PI) / 180;
  return normalize(add(scale(along, Math.cos(phi)), scale(n, Math.sin(phi))));
}

function rayInsetExit(origin: Vec2, dirIn: Vec2, xIn: number, yIn: number): Vec2 | null {
  const d = normalize(dirIn);
  if (len(d) < 0.5) return null;
  const box = ballCenterLimits(xIn, yIn);
  const minX = box.minX;
  const maxX = box.maxX;
  const minY = box.minY;
  const maxY = box.maxY;
  let best = Infinity;
  const consider = (t: number) => {
    if (t > 0.4 && t < best) best = t;
  };
  if (d.x < 0) consider((minX - origin.x) / d.x);
  if (d.x > 0) consider((maxX - origin.x) / d.x);
  if (d.y < 0) consider((minY - origin.y) / d.y);
  if (d.y > 0) consider((maxY - origin.y) / d.y);
  if (!Number.isFinite(best)) return null;
  return add(origin, scale(d, best));
}

function rails(xIn: number, yIn: number, pockets: readonly Pocket[]): RailLine[] {
  const box = ballCenterLimits(xIn, yIn);
  return [
    rail("near", "Near rail", "y", box.minY, { x: 0, y: 1 }, [box.minX, box.maxX], pockets, xIn, yIn),
    rail("right", "Right rail", "x", box.maxX, { x: -1, y: 0 }, [box.minY, box.maxY], pockets, xIn, yIn),
    rail("far", "Far rail", "y", box.maxY, { x: 0, y: -1 }, [box.minX, box.maxX], pockets, xIn, yIn),
    rail("left", "Left rail", "x", box.minX, { x: 1, y: 0 }, [box.minY, box.maxY], pockets, xIn, yIn),
  ];
}

function rail(
  id: RailId,
  name: string,
  axis: "x" | "y",
  at: number,
  normal: Vec2,
  span: [number, number],
  pockets: readonly Pocket[],
  xIn: number,
  yIn: number,
): RailLine {
  const cuts: [number, number][] = [];
  for (const pocket of pockets) {
    const jaws = [pocket.jawA, pocket.jawB];
    const onThis = jaws.filter((jaw) => jawOnRail(jaw, id, xIn, yIn));
    if (onThis.length === 0) continue;
    const alongs = onThis.map((jaw) => (axis === "x" ? jaw.y : jaw.x));
    if (pocket.kind === "side") {
      cuts.push([Math.min(...alongs), Math.max(...alongs)]);
    } else {
      const jawAt = alongs[0];
      if (jawAt < (span[0] + span[1]) / 2) cuts.push([span[0] - 2, jawAt]);
      else cuts.push([jawAt, span[1] + 2]);
    }
  }
  return {
    id,
    name,
    axis,
    at,
    normal,
    origin: axis === "x" ? { x: at, y: 0 } : { x: 0, y: at },
    segments: subtractIntervals(span, cuts),
  };
}

function railTouchesPocket(id: RailId, pocket: Pocket, xIn: number, yIn: number): boolean {
  return [pocket.jawA, pocket.jawB].some((jaw) => jawOnRail(jaw, id, xIn, yIn));
}

/** Pull a jaw contact out onto the nearest real cushion, when it is only a few inches off. */
function snapAlong(line: RailLine, along: number): number | null {
  let best: number | null = null;
  let bestD = 8;
  for (const [lo, hi] of line.segments) {
    if (hi - lo < 0.8) continue;
    const clamped = Math.max(lo + 0.2, Math.min(hi - 0.2, along));
    const gap = Math.abs(clamped - along);
    if (gap <= bestD) {
      bestD = gap;
      best = clamped;
    }
  }
  return best;
}

function jawOnRail(jaw: Vec2, id: RailId, xIn: number, yIn: number): boolean {
  if (id === "left") return jaw.x <= 0.05;
  if (id === "right") return jaw.x >= xIn - 0.05;
  if (id === "near") return jaw.y <= 0.05;
  return jaw.y >= yIn - 0.05;
}

function subtractIntervals(span: [number, number], cuts: [number, number][]): [number, number][] {
  let parts: [number, number][] = [span];
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = [];
    for (const [a, b] of parts) {
      if (c1 <= a || c0 >= b) {
        next.push([a, b]);
        continue;
      }
      if (c0 > a + 0.15) next.push([a, c0]);
      if (c1 < b - 0.15) next.push([c1, b]);
    }
    parts = next;
  }
  return parts.filter(([a, b]) => b - a > 0.8);
}

function inside(p: Vec2, xIn: number, yIn: number, margin: number): boolean {
  return p.x >= margin && p.y >= margin && p.x <= xIn - margin && p.y <= yIn - margin;
}

function clampCorrection(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return Math.max(-6, Math.min(6, deg));
}

function clampAngle(deg: number): number {
  return Math.max(2, Math.min(88, deg));
}
