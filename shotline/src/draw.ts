import { bankLabels, type BankPath } from "./engine/bank.ts";
import { BALL_RADIUS_IN } from "./engine/table.ts";
import type { Pocket } from "./engine/table.ts";
import type { ShotRead } from "./engine/shot.ts";
import { add, closestPointOnSegment, scale, type Vec2 } from "./engine/vec.ts";

const IVORY = "#f4efe4";
const GOLD = "#f0c14d";
const SKY = "#8fd0ff";
const SCRATCH = "#ff5d6c";
const POCKET = "#5dffe0";
const BANK = "#ff8bd2";
const INK = "rgba(8, 10, 12, 0.78)";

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
    const radius = selected ? 2.6 : pocket.kind === "side" ? 1.85 : 1.25;
    ring(ctx, project, pocket.aim, radius, selected ? POCKET : "rgba(93, 255, 224, 0.7)", selected ? 3 : 1.8);
    if (selected) ring(ctx, project, pocket.aim, radius + 1.1, "rgba(93, 255, 224, 0.45)", 1.5);
  }

  for (const extra of scene.extras) {
    ring(ctx, project, extra, BALL_RADIUS_IN, "rgba(244, 239, 228, 0.8)", 1.6);
  }
  if (scene.objectBall) ring(ctx, project, scene.objectBall, BALL_RADIUS_IN, GOLD, 2.4);
  if (scene.cue) ring(ctx, project, scene.cue, BALL_RADIUS_IN, IVORY, 2.2);

  if (scene.bank && scene.objectBall) drawBank(ctx, project, scene.bank, scene.viewW, scene.viewH);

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

function drawBank(
  ctx: CanvasRenderingContext2D,
  project: (p: Vec2) => Vec2,
  bank: BankPath,
  viewW: number,
  viewH: number,
) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 5;
  strokeWorld(ctx, project, [bank.object, bank.contact, bank.pocket.aim], BANK, 3.6, []);
  if (bank.correctedEnd) strokeWorld(ctx, project, [bank.contact, bank.correctedEnd], "#ffd2ee", 2.2, [1.5, 7]);
  ctx.restore();

  const at = project(bank.contact);
  if (!finite(at)) return;
  diamondMarker(ctx, at.x, at.y);
  const labels = bankLabels(bank);
  const lines = [labels.into, labels.off, labels.diamonds];
  const spot = labelSpot(at, viewW, viewH);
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

function labelSpot(at: Vec2, viewW: number, viewH: number): Vec2 {
  const cx = viewW / 2;
  const cy = viewH / 2;
  const vx = cx - at.x;
  const vy = cy - at.y;
  const vlen = Math.hypot(vx, vy) || 1;
  let x = at.x + (vx / vlen) * 22;
  let y = at.y + (vy / vlen) * 16;
  if (x > viewW - 168) x = Math.max(10, at.x - 158);
  if (x < 8) x = 8;
  if (y < 64) y = at.y + 20;
  if (y > viewH - 64) y = at.y - 58;
  return { x, y };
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

function diamondMarker(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.beginPath();
  ctx.rect(-7, -7, 14, 14);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.lineWidth = 2.4;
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
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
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
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.shadowColor = color === POCKET ? "rgba(93, 255, 224, 0.45)" : "transparent";
  ctx.shadowBlur = color === POCKET ? 12 : 0;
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
