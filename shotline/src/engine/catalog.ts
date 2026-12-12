import type { BankPath } from "./bank.ts";
import { banksForTarget } from "./bank.ts";
import { detectBalls, detectColorBalls, sampleAppearance, type BallAppearance, type DetectedBall, type Raster } from "./detect.ts";
import type { Mat3 } from "./homography.ts";
import { applyH } from "./homography.ts";
import type { KickPath, KickTable } from "./kick.ts";
import { pocketEndPoint, solveKick } from "./kick.ts";
import { ghostBall, type ShotRead } from "./shot.ts";
import { BALL_DIAMETER_IN, type Pocket } from "./table.ts";
import { clampToTable } from "./table.ts";
import { normalize, sub, type Vec2 } from "./vec.ts";

export type BallPattern = "cue" | "solid" | "stripe";

export type BallName = "White" | "Yellow" | "Blue" | "Red" | "Purple" | "Orange" | "Green" | "Maroon" | "Black";

/** Canonical cloth colors so a chip still reads when the photo is dim. */
export const BALL_SWATCH: Record<BallName, string> = {
  White: "#f4efe4",
  Yellow: "#f0c14d",
  Blue: "#2f6bff",
  Red: "#d23a3a",
  Purple: "#7a3db5",
  Orange: "#e07a22",
  Green: "#1f9a4a",
  Maroon: "#7a2430",
  Black: "#161616",
};

export type NamedBall = {
  name: BallName;
  pattern: BallPattern;
  swatch: string;
};

export type CatalogBall = {
  id: string;
  role: "cue" | "object";
  /** 1-based list number. The cue ball is 0. */
  number: number;
  table: Vec2;
  image: Vec2;
  /** Pixel radius of this ball in the photo. The chip crop is 1.3× this. */
  r: number;
  name: BallName;
  pattern: BallPattern;
  swatch: string;
  /** Sampled #rrggbb from the photo, before the canonical swatch. */
  sampled: string;
  /** `#1 Yellow`, or `Cue`. */
  label: string;
  /** Circular swatch, replaced by a photo crop in the browser when one exists. */
  thumb: string;
};

export type BallCatalog = {
  cue: CatalogBall | null;
  objects: CatalogBall[];
};

export type RailAction = "down" | "min" | "up";

const RAIL_CAP = 6;

/** Name a ball from the disc sampled out of the photo. */
export function nameBall(sample: BallAppearance): NamedBall {
  const hue = hueDeg(sample.r, sample.g, sample.b);
  let name: BallName = "Red";
  if (sample.luma > 168 && sample.sat < 0.22) name = "White";
  else if (sample.luma < 50 && !((hue < 18 || hue >= 344) && sample.sat > 0.45)) name = "Black";
  else if (hue < 16 || hue >= 344) name = sample.luma < 68 ? "Maroon" : "Red";
  else if (hue < 42) name = "Orange";
  else if (hue < 78) name = "Yellow";
  else if (hue < 198) name = "Green";
  else if (hue < 242) name = "Blue";
  else name = "Purple";
  const pattern: BallPattern =
    name === "White" ? "cue" : sample.whiteFrac > 0.16 && sample.sat > 0.2 ? "stripe" : "solid";
  return { name, pattern, swatch: BALL_SWATCH[name] };
}

export function circleThumb(swatch: string, stripe: boolean): string {
  const band = stripe ? `<rect x="0" y="11" width="32" height="10" fill="#f7f4ee"/>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="${swatch}"/>${band}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Scan every ball inside a locked table frame.
 * Color clustering on blue cloth first, then the circle detector when the cloth
 * is green or the clusters come up short. The whitest ball is the cue.
 */
export function scanClothBalls(
  raster: Raster,
  quad: readonly Vec2[],
  toTable: Mat3,
  xIn: number,
  yIn: number,
  radiusPx: number,
): BallCatalog {
  const color = [...detectColorBalls(raster, quad, radiusPx), ...detectColorBalls(raster, quad, radiusPx * 0.62)];
  const circles = detectBalls(raster, quad, radiusPx);
  const found = keepBallCores(raster, [...color, ...circles]);
  const placed: { image: Vec2; table: Vec2; appearance: BallAppearance; cueLikely: boolean; r: number }[] = [];
  for (const ball of found) {
    const table = applyH(toTable, ball.image);
    if (!Number.isFinite(table.x) || table.x < 0 || table.y < 0 || table.x > xIn || table.y > yIn) continue;
    const next = clampToTable(table, xIn, yIn);
    if (placed.some((other) => hypot(other.table, next) < BALL_DIAMETER_IN * 0.95)) continue;
    placed.push({ image: ball.image, table: next, appearance: ball.appearance, cueLikely: ball.cueLikely, r: ball.r });
  }
  return catalogFromPlaced(placed);
}

export function catalogFromPlaced(
  placed: { image: Vec2; table: Vec2; appearance: BallAppearance; cueLikely?: boolean; r?: number }[],
): BallCatalog {
  if (placed.length === 0) return { cue: null, objects: [] };
  const ranked = [...placed].sort((a, b) => whiteness(b) - whiteness(a));
  const cueSource = ranked.find((ball) => ball.cueLikely || (ball.appearance.luma > 160 && ball.appearance.sat < 0.25)) ?? null;
  const cue = cueSource ? toBall(cueSource, "cue", 0, "cue") : null;
  const objects = placed
    .filter((ball) => ball !== cueSource && (!cueSource || hypot(ball.table, cueSource.table) > BALL_DIAMETER_IN * 0.85))
    .sort((a, b) => a.image.y - b.image.y || a.image.x - b.image.x)
    .map((ball, index) => toBall(ball, "object", index + 1, idFor(ball.image)));
  return { cue, objects };
}

export function pickObject(catalog: BallCatalog, id: string): { cue: Vec2 | null; object: Vec2; extras: Vec2[]; ball: CatalogBall } | null {
  const ball = catalog.objects.find((item) => item.id === id);
  if (!ball) return null;
  return {
    cue: catalog.cue?.table ?? null,
    object: ball.table,
    extras: catalog.objects.filter((item) => item.id !== id).map((item) => item.table),
    ball,
  };
}

/** The tapped chip becomes the cue. Every other ball stays on the object list, renumbered. */
export function assignCue(catalog: BallCatalog, id: string): BallCatalog {
  const all = [catalog.cue, ...catalog.objects].filter((ball): ball is CatalogBall => ball != null);
  const chosen = all.find((ball) => ball.id === id);
  if (!chosen) return catalog;
  const cue = relabel(chosen, "cue", 0);
  const objects = all
    .filter((ball) => ball.id !== id)
    .sort((a, b) => a.image.y - b.image.y || a.image.x - b.image.x)
    .map((ball, index) => relabel(ball, "object", index + 1));
  return { cue, objects };
}

export function addObjectBall(catalog: BallCatalog, table: Vec2, image: Vec2, appearance: BallAppearance): BallCatalog {
  const named = nameBall(appearance);
  const number = catalog.objects.length + 1;
  const ball: CatalogBall = {
    id: idFor(image),
    role: "object",
    number,
    table,
    image,
    r: 12,
    name: named.name,
    pattern: named.pattern === "cue" ? "solid" : named.pattern,
    swatch: named.swatch,
    sampled: rgbHex(appearance),
    label: `#${number} ${named.name}`,
    thumb: circleThumb(named.swatch, named.pattern === "stripe"),
  };
  return { cue: catalog.cue, objects: [...catalog.objects, ball] };
}

export function stepRails(current: number, min: number, action: RailAction, max = RAIL_CAP): number {
  const floor = Math.max(0, Math.min(max, min));
  const at = Math.max(floor, Math.min(max, current));
  if (action === "min") return floor;
  if (action === "down") return Math.max(floor, at - 1);
  return Math.min(max, at + 1);
}

export type GuideTable = {
  cue: Vec2 | null;
  object: Vec2;
  extras: Vec2[];
  pocket: Pocket;
  pockets: readonly Pocket[];
  xIn: number;
  yIn: number;
};

/** Fewest rails that still reach the pocket. Straight is always 0. A bank starts at 1. */
export function minimumBankRails(table: GuideTable): number {
  const banks = banksForTarget({
    object: table.object,
    cue: table.cue,
    extras: table.extras,
    pocket: table.pocket,
    pockets: table.pockets,
    xIn: table.xIn,
    yIn: table.yIn,
    correctionDeg: 0,
  });
  if (banks.some((path) => !path.ballHit)) return 1;
  for (let n = 2; n <= 4; n++) {
    if (pathWithRails(bankTable(table), n)) return n;
  }
  return 1;
}

/** Fewest rails that kick the cue onto the ghost, so the object ball still heads for the pocket. */
export function minimumKickRails(table: GuideTable): number {
  if (!table.cue) return 1;
  const kick = kickTable(table);
  for (let n = 1; n <= 4; n++) {
    if (pathWithRails(kick, n)) return n;
  }
  return 1;
}

export function bankPathAt(table: GuideTable, rails: number): { bank: BankPath | null; multi: KickPath | null } {
  if (rails <= 1) {
    const banks = banksForTarget({
      object: table.object,
      cue: table.cue,
      extras: table.extras,
      pocket: table.pocket,
      pockets: table.pockets,
      xIn: table.xIn,
      yIn: table.yIn,
      correctionDeg: 0,
    }).filter((path) => !path.ballHit);
    return { bank: banks[0] ?? null, multi: null };
  }
  return { bank: null, multi: pathWithRails(bankTable(table), rails) };
}

export function kickPathAt(table: GuideTable, rails: number): KickPath | null {
  if (!table.cue) return null;
  return pathWithRails(kickTable(table), Math.max(1, rails));
}

/** Where a kick has to arrive so the object ball leaves toward the pocket. */
export function kickAimPoint(object: Vec2, pocket: Pocket, xIn: number, yIn: number): Vec2 {
  const ghost = ghostBall(object, pocket.aim);
  if (ghost.x > 0.5 && ghost.y > 0.5 && ghost.x < xIn - 0.5 && ghost.y < yIn - 0.5) return ghost;
  return object;
}

/** Ghost one diameter behind the object, opposite the first rail, so the circle kisses the aim line. */
export function ghostOnPath(object: Vec2, toward: Vec2): Vec2 {
  const dir = normalize(sub(toward, object));
  return { x: object.x - dir.x * BALL_DIAMETER_IN, y: object.y - dir.y * BALL_DIAMETER_IN };
}

export type GuidedResolution = {
  rails: number;
  minRails: number;
  bank: BankPath | null;
  multi: KickPath | null;
  kick: KickPath | null;
  pocketId: string;
};

/**
 * What the panel does after a chip, a pocket, a shot type, and a rail step.
 * `rails` is the count after Min / + / −. Straight ignores rails and stays a cut.
 */
export function resolveGuidedShot(
  table: GuideTable,
  mode: "straight" | "bank" | "kick",
  rails: number | "min",
  action?: RailAction,
): GuidedResolution {
  const minRails = mode === "straight" ? 0 : mode === "bank" ? minimumBankRails(table) : minimumKickRails(table);
  const requested = rails === "min" ? minRails : rails;
  const next = action ? stepRails(requested, minRails, action) : Math.max(minRails, requested);
  if (mode === "bank") {
    const path = bankPathAt(table, next);
    return { rails: next, minRails, bank: path.bank, multi: path.multi, kick: null, pocketId: table.pocket.id };
  }
  if (mode === "kick") {
    return { rails: next, minRails, bank: null, multi: null, kick: kickPathAt(table, next), pocketId: table.pocket.id };
  }
  return { rails: 0, minRails: 0, bank: null, multi: null, kick: null, pocketId: table.pocket.id };
}

export function straightStill(shot: ShotRead | null, pocketId: string): boolean {
  return shot != null && shot.pocket.id === pocketId && !shot.cueOnly;
}

function pathWithRails(table: KickTable, rails: number): KickPath | null {
  const found = solveKick(table, rails as 1);
  return found.find((path) => path.rails === rails && path.missIn <= 2.25) ?? null;
}

function bankTable(table: GuideTable): KickTable {
  return {
    start: table.object,
    end: pocketEndPoint(table.pocket, table.xIn, table.yIn),
    xIn: table.xIn,
    yIn: table.yIn,
    pockets: table.pockets,
    balls: [...table.extras, ...(table.cue ? [table.cue] : [])],
    ignoreBalls: false,
    correctionDeg: 0,
    firstRail: "auto",
  };
}

function kickTable(table: GuideTable): KickTable {
  return {
    start: table.cue ?? table.object,
    end: kickAimPoint(table.object, table.pocket, table.xIn, table.yIn),
    xIn: table.xIn,
    yIn: table.yIn,
    pockets: table.pockets,
    balls: table.extras,
    ignoreBalls: false,
    correctionDeg: 0,
    firstRail: "auto",
  };
}

function toBall(
  source: { image: Vec2; table: Vec2; appearance: BallAppearance; r?: number },
  role: "cue" | "object",
  number: number,
  id: string,
): CatalogBall {
  const named = nameBall(source.appearance);
  const pattern: BallPattern = role === "cue" ? "cue" : named.pattern === "cue" ? "solid" : named.pattern;
  const name: BallName = role === "cue" && named.name === "White" ? "White" : named.name;
  return {
    id: role === "cue" ? "cue" : id,
    role,
    number,
    table: source.table,
    image: source.image,
    r: source.r ?? 12,
    name,
    pattern,
    swatch: BALL_SWATCH[name],
    sampled: rgbHex(source.appearance),
    label: role === "cue" ? "Cue" : `#${number} ${name}`,
    thumb: circleThumb(BALL_SWATCH[name], pattern === "stripe"),
  };
}

function relabel(ball: CatalogBall, role: "cue" | "object", number: number): CatalogBall {
  if (role === "cue") {
    return { ...ball, id: "cue", role, number: 0, pattern: "cue", label: "Cue" };
  }
  const pattern: BallPattern = ball.pattern === "cue" ? "solid" : ball.pattern;
  return {
    ...ball,
    id: ball.id === "cue" ? idFor(ball.image) : ball.id,
    role,
    number,
    pattern,
    label: `#${number} ${ball.name}`,
    thumb: circleThumb(ball.swatch, pattern === "stripe"),
  };
}

/** Drop cloth glare. A real blue ball is darker or more saturated than the bed. */
function clothTint(sample: BallAppearance): boolean {
  return sample.b > sample.r + 28 && sample.b > sample.g + 8 && sample.luma > 78 && sample.sat < 0.5 && sample.whiteFrac < 0.12;
}

function keepBallCores(raster: Raster, found: DetectedBall[]): DetectedBall[] {
  const kept: DetectedBall[] = [];
  for (const ball of found) {
    const inner = sampleAppearance(raster, ball.image.x, ball.image.y, Math.max(4, ball.r * 0.72), true);
    if ((inner.ink ?? 0) < 6 || clothTint(inner)) continue;
    const minSep = Math.max(10, ball.r * 1.35);
    if (kept.some((other) => hypot(other.image, ball.image) < Math.max(minSep, other.r * 1.35))) continue;
    kept.push({
      ...ball,
      appearance: inner,
      luma: inner.luma,
      cueLikely: inner.luma > 160 && inner.sat < 0.25,
    });
  }
  return kept;
}

function whiteness(ball: { appearance: BallAppearance; cueLikely?: boolean }): number {
  return (ball.cueLikely ? 400 : 0) + ball.appearance.luma - ball.appearance.sat * 180;
}

function idFor(image: Vec2): string {
  return `b${Math.round(image.x)}-${Math.round(image.y)}`;
}

function rgbHex(sample: BallAppearance): string {
  const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${hex(sample.r)}${hex(sample.g)}${hex(sample.b)}`;
}

function hueDeg(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1) return 0;
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

function hypot(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
