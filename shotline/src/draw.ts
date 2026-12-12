import { bankLabels, type BankPath } from "./engine/bank.ts";
import { railNormal, type KickHit, type KickPath } from "./engine/kick.ts";
import { chooseLabelSpot } from "./engine/labels.ts";
import { BALL_RING_SCALE } from "./engine/rings.ts";
import { BALL_RADIUS_IN } from "./engine/table.ts";
import type { Pocket } from "./engine/table.ts";
import type { ShotRead } from "./engine/shot.ts";
import { closestPointOnSegment, type Vec2 } from "./engine/vec.ts";
import { easeAmount, easePoints, LINE_WIDTH } from "./lines.ts";

const IVORY = "#f4efe4";
const GOLD = "#f0c14d";
/** Inner hairline, just inside the 1.12× ball ring. */
const HAIRLINE_SCALE = 0.94;
const SKY = "#8fd0ff";
const SCRATCH = "#ff5d6c";
const POCKET = "#5dffe0";
const BANK = "#ff8bd2";
const INK = "rgba(8, 10, 12, 0.78)";
const KICK_COLORS = ["#ff8bd2", "#ffb15a", "#f0c14d", "#b7f3c8", "#5dffe0", "#8fd0ff", "#c9b6ff", "#ff9aa8", "#ffe08a", "#9ad7ff", "#e7f0c3"];

export type OverlayScene = {
  project: (p: Vec2) => Vec2;
  cornersCss: Vec2[];
  calibrating: boolean;
  xIn: number;
  yIn: number;
  pockets: Pocket[];
  selectedId: string | null;
  cue: Vec2 | null;
  objectBall: Vec2 | null;
  extras: Vec2[];
  shot: ShotRead | null;
  bank: BankPath | null;
  banks: BankPath[];
  showAllRails: boolean;
  kick: KickPath | null;
  kickStart: Vec2 | null;
  kickEnd: Vec2 | null;
  viewW: number;
  viewH: number;
  /** Diamond numbers and contact indexes. Defaults on. */
  showNumbers?: boolean;
  /** Angle readouts drawn on the table. Defaults on. */
  showDegrees?: boolean;
  /** Cue ball's own path. No object ball and no ghost. */
  cueOnly?: boolean;
  /** Big corner handles, like a photo crop. */
  cropping?: boolean;
  /** Finger position while a corner is dragged. The loupe sits above it. */
  loupe?: Vec2 | null;
  /** Numbered chips drawn on the scanned balls while the player is picking. */
  badges?: { at: Vec2; text: string; color: string }[];
  /** Object-ball path of two or more rails. The one-rail bank stays on `bank`. */
  railBank?: { path: KickPath; ghost: Vec2; cue: Vec2 | null } | null;
};

const easeMemo = new Map<string, Vec2[]>();
let easeClock = 0;

function smoothWorld(key: string, points: Vec2[]): Vec2[] {
  const next = easePoints(easeMemo.get(key), points, easeFrameAmount);
  easeMemo.set(key, next);
  return next;
}

let easeFrameAmount = 1;

export function drawOverlay(ctx: CanvasRenderingContext2D, scene: OverlayScene) {
  const now = performance.now();
  easeFrameAmount = easeAmount(easeClock ? now - easeClock : 16);
  easeClock = now;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const { project } = scene;
  if (scene.cornersCss.length > 0) {
    strokePoly(
      ctx,
      scene.cornersCss,
      scene.cropping ? "rgba(244, 239, 228, 0.92)" : "rgba(244, 239, 228, 0.72)",
      scene.cropping ? 2.4 : 1.6,
      scene.cornersCss.length === 4,
    );
  }
  if (!scene.calibrating && scene.cornersCss.length === 4) {
    for (const point of scene.cornersCss) {
      if (!finite(point)) continue;
      if (scene.cropping) cropHandle(ctx, point.x, point.y);
      else {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 11, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(8, 10, 12, 0.55)";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#e4b56a";
        ctx.stroke();
      }
    }
  }
  if (scene.calibrating) {
    scene.cornersCss.forEach((point, index) => {
      marker(ctx, point.x, point.y, String(index + 1), "#e4b56a");
    });
    return;
  }

  for (const pocket of scene.pockets) {
    const selected = pocket.id === scene.selectedId;
    const mouth = project(pocket.aim);
    if (!finite(mouth)) continue;
    const radius = selected ? BALL_RADIUS_IN * 1.35 : 0.95;
    ring(ctx, project, pocket.aim, radius, selected ? POCKET : "rgba(93, 255, 224, 0.85)", selected ? 2.2 : 1.6);
  }

  for (const extra of scene.extras) {
    ballRing(ctx, project, extra, "rgba(244, 239, 228, 0.8)");
  }
  if (scene.objectBall) ballRing(ctx, project, scene.objectBall, GOLD);
  if (scene.cue) ballRing(ctx, project, scene.cue, IVORY);
  drawBadges(ctx, project, scene.badges, ghostAvoid(project, scene));

  const showNumbers = scene.showNumbers !== false;
  const showDegrees = scene.showDegrees !== false;

  if (scene.kick && scene.kickStart) {
    drawKick(ctx, project, scene.kick, scene.kickStart, scene.kickEnd, showNumbers, showDegrees);
    return;
  }

  if (scene.railBank) {
    drawRailBank(ctx, project, scene.railBank);
    return;
  }

  if (scene.showAllRails && (scene.objectBall || scene.cueOnly)) {
    for (const other of scene.banks) {
      if (scene.bank && other.rail === scene.bank.rail && other.pocket.id === scene.bank.pocket.id) continue;
      ctx.save();
      ctx.globalAlpha = 0.5;
      strokeWorld(ctx, project, bankPolyline(other, false), BANK, 2, [8, 8]);
      ctx.restore();
      const at = project(other.bounces?.[0]?.cushionContact ?? other.contact);
      if (finite(at)) tag(ctx, at.x, at.y - 12, other.warning ? `${other.railName.split(" ")[0]} · ${other.warning}` : other.railName.split(" ")[0], "rgba(255,139,210,0.8)");
    }
  }
  const avoid = screenPoints(project, [
    scene.cue,
    scene.objectBall,
    scene.shot?.ghost ?? null,
    scene.kickStart,
    scene.kickEnd,
    ...scene.extras,
    ...scene.pockets.map((pocket) => pocket.aim),
  ]);
  if (scene.bank && (scene.objectBall || (scene.cueOnly && scene.cue))) {
    drawBank(ctx, project, scene.bank, scene.viewW, scene.viewH, avoid, showNumbers, showDegrees);
    if (scene.cueOnly) {
      if (scene.cue) {
        const at = project(scene.cue);
        if (finite(at)) tag(ctx, at.x, at.y - 24, "CUE", IVORY);
      }
      return;
    }
  }

  const shot = scene.shot;
  if (scene.cueOnly && scene.cue && shot) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 4;
    const stop = shot.blocked ? closestPointOnSegment(shot.blocked.at, scene.cue, shot.pocket.aim) : shot.objectEnd;
    strokeWorld(ctx, project, smoothWorld("cue-only", [scene.cue, stop]), IVORY, LINE_WIDTH, []);
    ctx.restore();
    const at = project(scene.cue);
    if (finite(at)) tag(ctx, at.x, at.y - 24, "CUE", IVORY);
    return;
  }
  if (!shot || !scene.cue || !scene.objectBall) {
    if (scene.cue) {
      const at = project(scene.cue);
      if (finite(at)) tag(ctx, at.x, at.y - 24, "CUE", IVORY);
    }
    return;
  }

  const usable = !shot.wrongSide && !shot.overlapping && !shot.ghostOffTable;
  if (usable || !shot.ghostOffTable) {
    const ghost = smoothWorld("ghost", [shot.ghost])[0];
    drawGhost(ctx, project, ghost, usable ? IVORY : "rgba(244,239,228,0.55)");
  }

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 4;

  if (usable) {
    const aimEnd =
      shot.blocked?.phase === "aim"
        ? closestPointOnSegment(shot.blocked.at, scene.cue, shot.ghost)
        : shot.ghost;
    strokeWorld(ctx, project, smoothWorld("aim", [scene.cue, aimEnd]), IVORY, LINE_WIDTH, []);
    if (!scene.bank) {
      const objectColor = shot.enters && shot.blocked?.phase !== "object" ? GOLD : "rgba(244, 239, 228, 0.45)";
      const objectStop =
        shot.blocked?.phase === "object"
          ? closestPointOnSegment(shot.blocked.at, scene.objectBall, shot.pocket.aim)
          : shot.objectEnd;
      strokeWorld(ctx, project, smoothWorld("object", [scene.objectBall, objectStop]), objectColor, LINE_WIDTH, []);
    }
    if (shot.stopsAtContact) {
      ballRing(ctx, project, shot.ghost, SKY, true);
    } else if (shot.cuePath.length > 1) {
      const cueColor = shot.scratches ? SCRATCH : SKY;
      strokeWorld(ctx, project, smoothWorld("cue-path", shot.cuePath), cueColor, 2.75, [9, 8]);
    }
  }

  ctx.restore();

  if (shot.blocked) {
    const at = project(shot.blocked.at);
    if (finite(at)) crossMark(ctx, at.x, at.y);
  }

  const cueAt = project(scene.cue);
  if (finite(cueAt)) tag(ctx, cueAt.x, cueAt.y - 24, "CUE", IVORY);
  if (usable) {
    const ghostAt = project(shot.ghost);
    if (finite(ghostAt)) tag(ctx, ghostAt.x + 30, ghostAt.y - 6, "ghost", "rgba(244,239,228,0.92)");
    if (shot.contact) {
      const at = project(shot.contact);
      if (finite(at)) contactDot(ctx, at.x, at.y, GOLD);
    }
  }
}

function ghostAvoid(project: (p: Vec2) => Vec2, scene: OverlayScene): Vec2[] {
  const points: Vec2[] = [];
  const add = (at: Vec2 | null | undefined, labelX: number, labelY: number) => {
    if (!at || !Number.isFinite(at.x)) return;
    const screen = project(at);
    if (!finite(screen)) return;
    points.push(screen, { x: screen.x + labelX, y: screen.y + labelY });
  };
  add(scene.shot?.ghost, 30, -6);
  add(scene.railBank?.ghost, 28, -6);
  return points;
}

function drawBadges(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  badges: { at: Vec2; text: string; color: string }[] | undefined,
  avoid: Vec2[] = [],
) {
  if (!badges?.length) return;
  for (const badge of badges) {
    const at = project(badge.at);
    if (!finite(at)) continue;
    let x = at.x;
    let y = at.y - 16;
    const crowded = avoid.some((other) => Math.hypot(other.x - x, other.y - y) < 44 || Math.hypot(other.x - at.x, other.y - at.y) < 26);
    if (crowded && avoid[0]) {
      const dx = at.x - avoid[0].x;
      const dy = at.y - avoid[0].y;
      const span = Math.hypot(dx, dy) || 1;
      x = at.x + (dx / span) * 22;
      y = at.y + (dy / span) * 22;
    }
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8, 10, 12, 0.78)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = badge.color;
    ctx.stroke();
    ctx.fillStyle = "#f4efe4";
    ctx.font = "700 11px Outfit, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(badge.text, x, y + 0.5);
  }
}

function drawRailBank(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  rail: { path: KickPath; ghost: Vec2; cue: Vec2 | null },
) {
  const pts = smoothWorld("rail-bank", rail.path.points);
  strokeWorld(ctx, project, pts, BANK, LINE_WIDTH, []);
  drawGhost(ctx, project, rail.ghost, IVORY);
  if (rail.cue) strokeWorld(ctx, project, smoothWorld("rail-cue", [rail.cue, rail.ghost]), SKY, 2.75, [9, 8]);
  for (const hit of rail.path.hits) {
    drawRailGhost(ctx, project, hit.center ?? hit.contact, BANK);
    const nose = project(hit.cushionContact ?? noseContact(hit));
    if (!finite(nose)) continue;
    contactDot(ctx, nose.x, nose.y, BANK);
    tag(ctx, nose.x + 12, nose.y - 12, String(hit.index), BANK);
  }
  const ghostAt = project(rail.ghost);
  if (finite(ghostAt)) tag(ctx, ghostAt.x + 28, ghostAt.y - 6, "ghost", "rgba(244,239,228,0.92)");
}

function drawKick(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  kick: KickPath,
  start: Vec2,
  end: Vec2 | null,
  showNumbers: boolean,
  showDegrees: boolean,
) {
  for (const hit of kick.hits) {
    drawRailGhost(ctx, project, hit.center ?? hit.contact, KICK_COLORS[(hit.index - 1) % KICK_COLORS.length]);
  }
  const pts = smoothWorld("kick", kick.points);
  for (let i = 1; i < pts.length; i++) {
    const color = KICK_COLORS[(i - 1) % KICK_COLORS.length];
    strokeWorld(ctx, project, [pts[i - 1], pts[i]], color, LINE_WIDTH, []);
  }
  ballRing(ctx, project, start, IVORY);
  const startAt = project(start);
  if (finite(startAt)) tag(ctx, startAt.x - 46, startAt.y, "START", IVORY);
  if (end) {
    ballRing(ctx, project, end, POCKET);
    const endAt = project(end);
    if (finite(endAt)) tag(ctx, endAt.x, endAt.y - 34, "END", POCKET);
  }
  for (const hit of kick.hits) {
    const center = project(hit.center ?? hit.contact);
    const nose = project(hit.cushionContact ?? noseContact(hit));
    if (!finite(nose)) continue;
    const color = KICK_COLORS[(hit.index - 1) % KICK_COLORS.length];
    if (finite(center)) contactTick(ctx, center, nose, color);
    contactDot(ctx, nose.x, nose.y, color);
    if (showNumbers) tag(ctx, nose.x + 12, nose.y - 12, String(hit.index), color);
    if (showDegrees) tag(ctx, nose.x + 14, nose.y + 12, `${Math.round(hit.intoDeg)}°`, color);
  }
  for (const mark of kick.marks) {
    const at = project(mark.at);
    if (!finite(at)) continue;
    tag(ctx, at.x, at.y + 16, mark.kind === "pocket" ? mark.name : "Ball", mark.kind === "pocket" ? POCKET : SCRATCH);
  }
}

function screenPoints(project: (p: Vec2) => Vec2, points: (Vec2 | null | undefined)[]): Vec2[] {
  const out: Vec2[] = [];
  for (const point of points) {
    if (!point || !Number.isFinite(point.x)) continue;
    const at = project(point);
    if (finite(at)) out.push(at);
  }
  return out;
}

function bounceCenters(bank: BankPath): Vec2[] {
  if (bank.bounces?.length) return bank.bounces.map((bounce) => bounce.center ?? bounce.contact);
  return [bank.contact];
}

function bounceCushions(bank: BankPath): Vec2[] {
  if (bank.bounces?.length) return bank.bounces.map((bounce) => bounce.cushionContact ?? bounce.nose);
  return [
    {
      x: bank.contact.x - bank.normal.x * BALL_RADIUS_IN,
      y: bank.contact.y - bank.normal.y * BALL_RADIUS_IN,
    },
  ];
}

function bankPolyline(bank: BankPath, toPocket: boolean): Vec2[] {
  const points = [bank.object, ...bounceCenters(bank)];
  if (toPocket) points.push(bank.pocket.aim);
  return points;
}

function drawBank(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  bank: BankPath,
  viewW: number,
  viewH: number,
  avoid: Vec2[],
  showNumbers: boolean,
  showDegrees: boolean,
) {
  const centers = bounceCenters(bank);
  const cushions = bounceCushions(bank);
  for (const center of centers) drawRailGhost(ctx, project, center, BANK);
  const laneEnd = bank.ballHit ?? bank.pocket.aim;
  const solid = bank.ballHit ? [bank.object, ...centers] : [bank.object, ...centers, laneEnd];
  strokeWorld(ctx, project, smoothWorld("bank", solid), BANK, LINE_WIDTH, []);
  if (bank.ballHit) strokeWorld(ctx, project, smoothWorld("bank-rest", [bank.ballHit, bank.pocket.aim]), "rgba(255,139,210,0.7)", 2.25, [8, 8]);
  if (bank.correctedEnd) {
    const last = centers[centers.length - 1] ?? bank.contact;
    strokeWorld(ctx, project, smoothWorld("bank-correct", [last, bank.correctedEnd]), "#ffd2ee", 2.25, [9, 8]);
  }
  if (bank.ballHit) {
    const hit = project(bank.ballHit);
    if (finite(hit)) crossMark(ctx, hit.x, hit.y);
  }

  const multi = (bank.bounces?.length ?? 1) > 1;
  const anchor = project(cushions[0] ?? bank.contact);
  if (!finite(anchor)) return;
  for (let i = 0; i < centers.length; i++) {
    const atCenter = project(centers[i]);
    const atCushion = project(cushions[i] ?? centers[i]);
    if (!finite(atCushion)) continue;
    if (finite(atCenter)) contactTick(ctx, atCenter, atCushion, BANK);
    contactDot(ctx, atCushion.x, atCushion.y, BANK);
    if (!multi) continue;
    const bounce = bank.bounces[i];
    if (!bounce) continue;
    if (showNumbers) tag(ctx, atCushion.x + 12, atCushion.y - 12, String(bounce.index), BANK);
    if (showDegrees) tag(ctx, atCushion.x + 14, atCushion.y + 12, `${Math.round(bounce.intoDeg)}°`, BANK);
  }

  const at = anchor;
  const labels = bankLabels(bank);
  if (multi) {
    const lines = bank.bounces.map(
      (bounce) => `${bounce.index}. ${bounce.railName} ${Math.round(bounce.intoDeg)}° / ${Math.round(bounce.offDeg)}°`,
    );
    ctx.save();
    ctx.font = "700 13px Outfit, sans-serif";
    const textW = Math.max(...lines.map((line) => ctx.measureText(line).width));
    ctx.restore();
    const boxW = Math.min(viewW - 20, Math.max(96, Math.ceil(textW) + 8));
    const boxH = lines.length * 16 + 4;
    const spot = chooseLabelSpot(at, [...avoid, at], viewW, viewH, boxW, boxH);
    leader(ctx, at, spot, boxW, boxH, BANK);
    labelStack(ctx, spot.x, spot.y, lines, BANK);
    return;
  }
  const lines = [
    ...(bank.aimSystem === "immonen" ? [bank.aimLabel] : []),
    ...(showDegrees ? [labels.into, labels.off] : []),
    ...(showNumbers ? [labels.diamonds] : []),
  ];
  const blockers = [...avoid, at];
  const pocketAt = project(bank.pocket.aim);
  if (finite(pocketAt)) blockers.push(pocketAt);
  if (lines.length > 0) {
    ctx.save();
    ctx.font = "700 14px Outfit, sans-serif";
    const textW = Math.max(...lines.map((line) => ctx.measureText(line).width));
    ctx.restore();
    const boxW = Math.min(viewW - 20, Math.max(96, Math.ceil(textW) + 8));
    const boxH = lines.length * 18 + 4;
    const spot = chooseLabelSpot(at, blockers, viewW, viewH, boxW, boxH);
    leader(ctx, at, spot, boxW, boxH, BANK);
    labelStack(ctx, spot.x, spot.y, lines, BANK);
  }
}

function labelStack(ctx: CanvasRenderingContext2D, x: number, y: number, lines: string[], color: string) {
  ctx.save();
  ctx.font = "700 14px Outfit, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  lines.forEach((line, index) => {
    const ly = y + index * 18;
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.82)";
    ctx.strokeText(line, x, ly);
    ctx.fillStyle = color;
    ctx.fillText(line, x, ly);
  });
  ctx.restore();
}

function leader(ctx: CanvasRenderingContext2D, anchor: Vec2, label: Vec2, boxW: number, boxH: number, color: string) {
  const x = Math.max(label.x, Math.min(anchor.x, label.x + boxW));
  const y = Math.max(label.y, Math.min(anchor.y, label.y + boxH));
  if (Math.hypot(x - anchor.x, y - anchor.y) < 26) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(anchor.x, anchor.y);
  ctx.lineTo(x, y);
  ctx.lineCap = "round";
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();
}

function cropHandle(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 22, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(8, 10, 12, 0.28)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#f4efe4";
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 11, y);
  ctx.lineTo(x + 11, y);
  ctx.moveTo(x, y - 11);
  ctx.lineTo(x, y + 11);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#e4b56a";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = "#e4b56a";
  ctx.fill();
  ctx.restore();
}

export function drawLoupe(ctx: CanvasRenderingContext2D, finger: Vec2, viewW: number, viewH: number) {
  const radius = 56;
  const zoom = 2.2;
  const cx = Math.max(radius + 8, Math.min(viewW - radius - 8, finger.x));
  const cy = Math.max(radius + 8, Math.min(viewH - radius - 8, finger.y - 86));
  const dpr = ctx.getTransform().a || 1;
  const source = (radius * 2) / zoom;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(
    ctx.canvas,
    (finger.x - source / 2) * dpr,
    (finger.y - source / 2) * dpr,
    source * dpr,
    source * dpr,
    cx - radius,
    cy - radius,
    radius * 2,
    radius * 2,
  );
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#f4efe4";
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy);
  ctx.lineTo(cx + 12, cy);
  ctx.moveTo(cx, cy - 12);
  ctx.lineTo(cx, cy + 12);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = "#e4b56a";
  ctx.stroke();
  ctx.restore();
}

function contactDot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 3.1, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(8, 10, 12, 0.85)";
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

/** Ball-center contact, pulled out to the rubber nose. */
function noseContact(hit: KickHit): Vec2 {
  const n = railNormal(hit.rail);
  return { x: hit.contact.x - n.x * BALL_RADIUS_IN, y: hit.contact.y - n.y * BALL_RADIUS_IN };
}

/** Short stroke from the ball-center turn to the dot on the rubber. */
function contactTick(ctx: CanvasRenderingContext2D, center: Vec2, cushion: Vec2, color: string) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(center.x, center.y);
  ctx.lineTo(cushion.x, cushion.y);
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();
}

/**
 * Faint ball at a rail bounce. Radius is the real 1.125 in ball, projected
 * through the same homography as the object and ghost rings, so the outer
 * edge meets the cushion dot.
 */
function drawRailGhost(ctx: CanvasRenderingContext2D, project: (p: Vec2) => Vec2, center: Vec2, color: string) {
  const pts: Vec2[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    pts.push(project({ x: center.x + Math.cos(a) * BALL_RADIUS_IN, y: center.y + Math.sin(a) * BALL_RADIUS_IN }));
  }
  if (pts.some((p) => !finite(p))) return;
  traceScreen(ctx, pts);
  ctx.save();
  ctx.fillStyle = "rgba(255, 214, 236, 0.16)";
  ctx.fill();
  ctx.restore();
  paintStroke(ctx, color, 1.35, []);
}

function strokeWorld(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  points: Vec2[],
  color: string,
  width: number,
  dash: number[],
): Vec2[] {
  const projected = points.map(project).filter(finite);
  if (projected.length < 2) return projected;
  traceScreen(ctx, projected);
  paintStroke(ctx, color, width, dash);
  return projected;
}

function traceScreen(ctx: CanvasRenderingContext2D, points: Vec2[]) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
}

/** Dark edge, a soft halo in the line color, then the line. Widths are CSS pixels. */
function paintStroke(ctx: CanvasRenderingContext2D, color: string, width: number, dash: number[]) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  ctx.setLineDash(dash);
  ctx.lineWidth = width + 1.5;
  ctx.strokeStyle = "rgba(6, 8, 10, 0.82)";
  ctx.stroke();
  ctx.lineWidth = width + 0.6;
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

function drawGhost(ctx: CanvasRenderingContext2D, project: (p: Vec2) => Vec2, center: Vec2, color: string) {
  ballRing(ctx, project, center, color, true);
  const pts: Vec2[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    pts.push(project({ x: center.x + Math.cos(a) * BALL_RADIUS_IN, y: center.y + Math.sin(a) * BALL_RADIUS_IN }));
  }
  if (pts.some((p) => !finite(p))) return;
  traceScreen(ctx, pts);
  ctx.save();
  ctx.fillStyle = "rgba(244, 239, 228, 0.1)";
  ctx.fill();
  ctx.restore();
}

function ballRing(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  center: Vec2,
  color: string,
  dot = false,
) {
  ring(ctx, project, center, BALL_RADIUS_IN * BALL_RING_SCALE, color, 1.6);
  ctx.save();
  ctx.globalAlpha = 0.55;
  ring(ctx, project, center, BALL_RADIUS_IN * HAIRLINE_SCALE, color, 0.8);
  ctx.restore();
  if (!dot) return;
  const at = project(center);
  if (!finite(at)) return;
  ctx.beginPath();
  ctx.arc(at.x, at.y, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function ring(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  center: Vec2,
  radius: number,
  color: string,
  width: number,
) {
  const pts: Vec2[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    pts.push(project({ x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius }));
  }
  if (pts.some((p) => !finite(p))) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  paintStroke(ctx, color, width, []);
}

function strokePoly(ctx: CanvasRenderingContext2D, points: Vec2[], color: string, width: number, close: boolean) {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  if (close) ctx.closePath();
  paintStroke(ctx, color, width, []);
}

function marker(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string) {
  ctx.beginPath();
  ctx.arc(x, y, 14, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = "700 13px Syne, Outfit, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
}

function tag(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string) {
  ctx.font = "600 12px Outfit, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.72)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function crossMark(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.strokeStyle = SCRATCH;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 5);
  ctx.lineTo(x + 5, y + 5);
  ctx.moveTo(x + 5, y - 5);
  ctx.lineTo(x - 5, y + 5);
  ctx.stroke();
}

function finite(p: Vec2): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y);
}
