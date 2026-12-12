import { TABLE_PRESETS } from "shot-engine";
import type { Vec2 } from "./vec.ts";

/** World Pool-Billiard Association ball, from the shared shot engine. */
export const BALL_RADIUS_IN = TABLE_PRESETS["9ft"].ballR;
export const BALL_DIAMETER_IN = BALL_RADIUS_IN * 2;

/**
 * Pocket jaws on a real table sit about this far outside the rubber.
 * The white frame in Shot Line sits on the cushions themselves, so rail
 * contact uses the frame as the rubber and does not add this inset.
 */
export const NOSE_FROM_POCKET_IN = 2.5;

/** Move a pocket jaw from the pocket-center frame onto the ball-center cushion. */
export function jawOnBallPath(jaw: Vec2, xIn: number, yIn: number): Vec2 {
  const box = ballCenterLimits(xIn, yIn);
  let x = jaw.x;
  let y = jaw.y;
  if (jaw.x <= 0.45) x = box.minX;
  else if (jaw.x >= xIn - 0.45) x = box.maxX;
  if (jaw.y <= 0.45) y = box.minY;
  else if (jaw.y >= yIn - 0.45) y = box.maxY;
  return { x, y };
}

export function ballCenterLimits(xIn: number, yIn: number) {
  // The calibrated frame is the rubber. The ball's center meets it one radius in.
  const inset = BALL_RADIUS_IN;
  return {
    inset,
    minX: inset,
    maxX: xIn - inset,
    minY: inset,
    maxY: yIn - inset,
    w: Math.max(1, xIn - 2 * inset),
    h: Math.max(1, yIn - 2 * inset),
  };
}

export type TableSizeId = "7" | "8" | "9";
export type Filming = "end" | "side";
export type PocketFit = "tight" | "standard" | "easy";

export type TableSpec = {
  id: TableSizeId;
  label: string;
  /** Playing surface, not the outer rails. */
  lengthIn: number;
  widthIn: number;
};

export const TABLE_SPECS: Record<TableSizeId, TableSpec> = {
  "7": { id: "7", label: "7 ft", lengthIn: TABLE_PRESETS["7ft"].w, widthIn: TABLE_PRESETS["7ft"].h },
  "8": { id: "8", label: "8 ft", lengthIn: TABLE_PRESETS["8ft"].w, widthIn: TABLE_PRESETS["8ft"].h },
  "9": { id: "9", label: "9 ft", lengthIn: TABLE_PRESETS["9ft"].w, widthIn: TABLE_PRESETS["9ft"].h },
};

/**
 * Nominal jaw-to-jaw openings. Real tables vary by an inch or more;
 * the fit presets are a coaching stand-in, not a measured Diamond or Brunswick.
 */
export const POCKET_MOUTHS: Record<PocketFit, { corner: number; side: number }> = {
  tight: { corner: 4.5, side: 4.875 },
  standard: { corner: 4.75, side: 5.25 },
  easy: { corner: 5.125, side: 5.5 },
};

export type Pocket = {
  id: string;
  name: string;
  short: string;
  kind: "corner" | "side";
  jawA: Vec2;
  jawB: Vec2;
  /** Center of the opening. The ghost ball is aimed here. */
  aim: Vec2;
  /** A point just outside the mouth, so the drawn line enters the pocket. */
  hole: Vec2;
};

/**
 * View coordinates: x runs along the near rail, left to right as the phone
 * sees it. y runs away from the camera. "From the end" means the near rail
 * is a short rail; "from the side" means it is a long rail.
 */
/** Centers of the two side pockets: midpoints of the long rails, in table inches. */
export function longRailMidpoints(xIn: number, yIn: number): [Vec2, Vec2] {
  if (yIn >= xIn) {
    return [
      { x: 0, y: yIn / 2 },
      { x: xIn, y: yIn / 2 },
    ];
  }
  return [
    { x: xIn / 2, y: 0 },
    { x: xIn / 2, y: yIn },
  ];
}

export function viewSize(size: TableSizeId, filming: Filming): { xIn: number; yIn: number } {
  const spec = TABLE_SPECS[size];
  if (filming === "end") return { xIn: spec.widthIn, yIn: spec.lengthIn };
  return { xIn: spec.lengthIn, yIn: spec.widthIn };
}

export function buildPockets(xIn: number, yIn: number, fit: PocketFit): Pocket[] {
  const mouths = POCKET_MOUTHS[fit];
  const a = mouths.corner / Math.SQRT2;
  const sideHalf = mouths.side / 2;
  const pockets: Pocket[] = [
    {
      id: "near-left",
      name: "Near-left corner",
      short: "Near left",
      kind: "corner",
      jawA: { x: a, y: 0 },
      jawB: { x: 0, y: a },
      aim: { x: a / 2, y: a / 2 },
      hole: { x: -0.85, y: -0.85 },
    },
    {
      id: "near-right",
      name: "Near-right corner",
      short: "Near right",
      kind: "corner",
      jawA: { x: xIn - a, y: 0 },
      jawB: { x: xIn, y: a },
      aim: { x: xIn - a / 2, y: a / 2 },
      hole: { x: xIn + 0.85, y: -0.85 },
    },
    {
      id: "far-right",
      name: "Far-right corner",
      short: "Far right",
      kind: "corner",
      jawA: { x: xIn, y: yIn - a },
      jawB: { x: xIn - a, y: yIn },
      aim: { x: xIn - a / 2, y: yIn - a / 2 },
      hole: { x: xIn + 0.85, y: yIn + 0.85 },
    },
    {
      id: "far-left",
      name: "Far-left corner",
      short: "Far left",
      kind: "corner",
      jawA: { x: 0, y: yIn - a },
      jawB: { x: a, y: yIn },
      aim: { x: a / 2, y: yIn - a / 2 },
      hole: { x: -0.85, y: yIn + 0.85 },
    },
  ];

  if (yIn >= xIn) {
    pockets.push(
      {
        id: "left-side",
        name: "Left side",
        short: "Left side",
        kind: "side",
        jawA: { x: 0, y: yIn / 2 - sideHalf },
        jawB: { x: 0, y: yIn / 2 + sideHalf },
        aim: { x: 0, y: yIn / 2 },
        hole: { x: -1.15, y: yIn / 2 },
      },
      {
        id: "right-side",
        name: "Right side",
        short: "Right side",
        kind: "side",
        jawA: { x: xIn, y: yIn / 2 - sideHalf },
        jawB: { x: xIn, y: yIn / 2 + sideHalf },
        aim: { x: xIn, y: yIn / 2 },
        hole: { x: xIn + 1.15, y: yIn / 2 },
      },
    );
  } else {
    pockets.push(
      {
        id: "near-side",
        name: "Near side",
        short: "Near side",
        kind: "side",
        jawA: { x: xIn / 2 - sideHalf, y: 0 },
        jawB: { x: xIn / 2 + sideHalf, y: 0 },
        aim: { x: xIn / 2, y: 0 },
        hole: { x: xIn / 2, y: -1.15 },
      },
      {
        id: "far-side",
        name: "Far side",
        short: "Far side",
        kind: "side",
        jawA: { x: xIn / 2 - sideHalf, y: yIn },
        jawB: { x: xIn / 2 + sideHalf, y: yIn },
        aim: { x: xIn / 2, y: yIn },
        hole: { x: xIn / 2, y: yIn + 1.15 },
      },
    );
  }
  return pockets;
}

export function clampToTable(p: Vec2, xIn: number, yIn: number): Vec2 {
  const r = BALL_RADIUS_IN;
  return {
    x: Math.max(r, Math.min(xIn - r, p.x)),
    y: Math.max(r, Math.min(yIn - r, p.y)),
  };
}
