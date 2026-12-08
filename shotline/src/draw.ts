import { bankLabels, type BankPath } from "./engine/bank.ts";
import type { KickPath } from "./engine/kick.ts";
import { chooseLabelSpot } from "./engine/labels.ts";
import { BALL_RADIUS_IN } from "./engine/table.ts";
import type { Pocket } from "./engine/table.ts";
import type { ShotRead } from "./engine/shot.ts";
import { add, closestPointOnSegment, scale, type Vec2 } from "./engine/vec.ts";

const IVORY = "#f4efe4";
const GOLD = "#f0c14d";
/** Selection ring, 2.35× the ball so it reads on blue cloth at arm's length. */
const PICK_RING = 2.35;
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
};

export function drawOverlay(ctx: CanvasRenderingContext2D, scene: OverlayScene) {
  const { project } = scene;
  if (scene.cornersCss.length > 0) {
    strokePoly(ctx, scene.cornersCss, "rgba(244, 239, 228, 0.72)", 1.6, scene.cornersCss.length === 4);
  }
  if (!scene.calibrating && scene.cornersCss.length === 4) {
    for (const point of scene.cornersCss) {
      if (!finite(point)) continue;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8, 10, 12, 0.55)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#e4b56a";
      ctx.stroke();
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
    const radius = selected ? BALL_RADIUS_IN * PICK_RING : 0.95;
    ring(ctx, project, pocket.aim, radius, selected ? POCKET : "rgba(93, 255, 224, 0.85)", selected ? 6.5 : 2);
  }

  for (const extra of scene.extras) {
    ring(ctx, project, extra, BALL_RADIUS_IN, "rgba(244, 239, 228, 0.8)", 2);
  }
  if (scene.objectBall) ring(ctx, project, scene.objectBall, BALL_RADIUS_IN * PICK_RING, GOLD, 6.5);
  if (scene.cue) ring(ctx, project, scene.cue, BALL_RADIUS_IN * PICK_RING, IVORY, 6.5);

  if (scene.kick && scene.kickStart) {
    drawKick(ctx, project, scene.kick, scene.kickStart, scene.kickEnd);
    return;
  }

  if (scene.showAllRails && scene.objectBall) {
    for (const other of scene.banks) {
      if (scene.bank && other.rail === scene.bank.rail && other.pocket.id === scene.bank.pocket.id) continue;
      ctx.save();
      ctx.globalAlpha = 0.5;
      strokeWorld(ctx, project, [other.object, other.contact, other.pocket.aim], BANK, 2, [5, 6]);
      ctx.restore();
      const at = project(other.contact);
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
  if (scene.bank && scene.objectBall) drawBank(ctx, project, scene.bank, scene.viewW, scene.viewH, avoid);

  const shot = scene.shot;
  if (!shot || !scene.cue || !scene.objectBall) {
    if (scene.cue) {
      const at = project(scene.cue);
      if (finite(at)) tag(ctx, at.x, at.y - 24, "CUE", IVORY);
    }
    return;
  }

  const usable = !shot.wrongSide && !shot.overlapping && !shot.ghostOffTable;
  if (usable || !shot.ghostOffTable) {
    ring(ctx, project, shot.ghost, BALL_RADIUS_IN, usable ? IVORY : "rgba(244,239,228,0.45)", 2.2);
    fillProjected(ctx, project, shot.ghost, BALL_RADIUS_IN * 0.18, usable ? IVORY : "rgba(244,239,228,0.45)");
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
    strokeWorld(ctx, project, [scene.cue, aimEnd], IVORY, 2.6, []);
    if (!scene.bank) {
      const objectColor = shot.enters && shot.blocked?.phase !== "object" ? GOLD : "rgba(244, 239, 228, 0.45)";
      const objectStop =
        shot.blocked?.phase === "object"
          ? closestPointOnSegment(shot.blocked.at, scene.objectBall, shot.pocket.aim)
          : shot.objectEnd;
      strokeWorld(ctx, project, [scene.objectBall, objectStop], objectColor, 3, []);
    }
    if (shot.cuePath.length > 1 && !shot.stopsAtContact) {
      const cueColor = shot.scratches ? SCRATCH : SKY;
      strokeWorld(ctx, project, shot.cuePath, "rgba(0,0,0,0.55)", 5, [0.4, 9]);
      strokeWorld(ctx, project, shot.cuePath, cueColor, 3.2, [0.4, 9]);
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
  }
}

function drawKick(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  kick: KickPath,
  start: Vec2,
  end: Vec2 | null,
) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 5;
  for (let i = 1; i < kick.points.length; i++) {
    strokeWorld(ctx, project, [kick.points[i - 1], kick.points[i]], KICK_COLORS[(i - 1) % KICK_COLORS.length], 3.4, []);
  }
  ctx.restore();
  ring(ctx, project, start, BALL_RADIUS_IN * PICK_RING, IVORY, 6.5);
  const startAt = project(start);
  if (finite(startAt)) tag(ctx, startAt.x - 46, startAt.y, "START", IVORY);
  if (end) {
    ring(ctx, project, end, BALL_RADIUS_IN * PICK_RING, POCKET, 6.5);
    const endAt = project(end);
    if (finite(endAt)) tag(ctx, endAt.x, endAt.y - 34, "END", POCKET);
  }
  for (const hit of kick.hits) {
    const at = project(hit.contact);
    if (!finite(at)) continue;
    const color = KICK_COLORS[(hit.index - 1) % KICK_COLORS.length];
    numberMark(ctx, at.x, at.y, String(hit.index), color);
    tag(ctx, at.x + 18, at.y - 16, `${Math.round(hit.intoDeg)}°`, color);
  }
  for (const mark of kick.marks) {
    const at = project(mark.at);
    if (!finite(at)) continue;
    tag(ctx, at.x, at.y + 16, mark.kind === "pocket" ? mark.name : "Ball", mark.kind === "pocket" ? POCKET : SCRATCH);
  }
}

function numberMark(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = "700 12px Outfit, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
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

function drawBank(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  bank: BankPath,
  viewW: number,
  viewH: number,
  avoid: Vec2[],
) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const laneEnd = bank.ballHit ?? bank.pocket.aim;
  strokeWorld(ctx, project, [bank.object, bank.contact, laneEnd], BANK, 3.4, []);
  if (bank.ballHit) strokeWorld(ctx, project, [bank.ballHit, bank.pocket.aim], "rgba(255,139,210,0.45)", 2.2, [5, 6]);
  if (bank.correctedEnd) strokeWorld(ctx, project, [bank.contact, bank.correctedEnd], "#ffd2ee", 2.2, [1.5, 7]);
  ctx.restore();
  if (bank.ballHit) {
    const hit = project(bank.ballHit);
    if (finite(hit)) crossMark(ctx, hit.x, hit.y);
  }

  const at = project(bank.contact);
  if (!finite(at)) return;
  diamondMarker(ctx, at.x, at.y, bank.shallow ? 12 : 7);
  const labels = bankLabels(bank);
  const lines = [labels.into, labels.off, labels.diamonds];
  const blockers = [...avoid, at];
  const pocketAt = project(bank.pocket.aim);
  if (finite(pocketAt)) blockers.push(pocketAt);
  const spot = chooseLabelSpot(at, blockers, viewW, viewH);
  leader(ctx, at, spot, 168, 54, BANK);
  labelStack(ctx, spot.x, spot.y, lines, BANK);
  // A short tick along the cushion normal, so the angle has a visible square.
  const tick = project(add(bank.contact, scale(bank.normal, 3.2)));
  if (finite(tick)) {
    ctx.beginPath();
    ctx.moveTo(at.x, at.y);
    ctx.lineTo(tick.x, tick.y);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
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

function diamondMarker(ctx: CanvasRenderingContext2D, x: number, y: number, half = 7) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 4;
  ctx.beginPath();
  ctx.rect(-half, -half, half * 2, half * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.lineWidth = half > 9 ? 3.2 : 2.4;
  ctx.strokeStyle = BANK;
  ctx.stroke();
  ctx.restore();
}

function strokeWorld(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  points: Vec2[],
  color: string,
  width: number,
  dash: number[],
) {
  const projected = points.map(project).filter(finite);
  if (projected.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(projected[0].x, projected[0].y);
  for (let i = 1; i < projected.length; i++) ctx.lineTo(projected[i].x, projected[i].y);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash(dash);
  ctx.lineWidth = width + 2.4;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
  ctx.stroke();
  ctx.shadowColor = color;
  ctx.shadowBlur = 5;
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
  ctx.setLineDash([]);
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
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    pts.push(project({ x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius }));
  }
  if (pts.some((p) => !finite(p))) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.shadowColor = color === POCKET ? "rgba(93, 255, 224, 0.45)" : "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 4;
  ctx.stroke();
  ctx.shadowBlur = 0;
}

function fillProjected(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  center: Vec2,
  radius: number,
  color: string,
) {
  const pts: Vec2[] = [];
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    pts.push(project({ x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius }));
  }
  if (pts.some((p) => !finite(p))) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.fillStyle = color;
  ctx.fill();
}

function strokePoly(ctx: CanvasRenderingContext2D, points: Vec2[], color: string, width: number, close: boolean) {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  if (close) ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash([]);
  ctx.stroke();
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
