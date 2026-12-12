import {
  SPEED_PRESETS,
  TABLE_PRESETS,
  dailyPuzzle,
  decodeShotState,
  encodeShotState,
  ghostPoint,
  pocketLayout,
  pocketMouth,
  resolveTable,
  simulateShot,
  traceAim,
} from "/shot-engine.js";

const POWERS = [
  { id: "soft", label: "Soft", speed: SPEED_PRESETS.soft },
  { id: "medium", label: "Medium", speed: SPEED_PRESETS.medium },
  { id: "firm", label: "Firm", speed: SPEED_PRESETS.firm },
  { id: "break", label: "Break", speed: SPEED_PRESETS.break },
];

const PRACTICE = {
  table: "9ft",
  cue: { x: 36, y: 38 },
  balls: [{ x: 68, y: 30 }],
  pocket: 1,
  spin: 1,
  speed: SPEED_PRESETS.medium,
  throwDeg: 0,
};

const root = document.querySelector(".shotlab");
const canvas = root.querySelector("canvas");
const ctx = canvas.getContext("2d");
const readEl = root.querySelector("[data-read]");
const noteEl = root.querySelector("[data-note]");
const aimOut = root.querySelector("[data-aim]");
const fineEl = root.querySelector("[data-fine]");
const powerEl = root.querySelector("[data-power]");
const powerName = root.querySelector("[data-power-name]");
const dot = root.querySelector("[data-dot]");
const pad = root.querySelector("[data-pad]");
const exportBox = root.querySelector("[data-export-box]");
const exportImg = root.querySelector("[data-export-img]");

let mode = "practice";
let state = freshPractice();
let coarse = state.aim;
let fineTenths = 0;
let anim = null;
let moving = null;

function freshPractice() {
  const next = {
    table: PRACTICE.table,
    cue: { ...PRACTICE.cue },
    balls: PRACTICE.balls.map((b) => ({ ...b })),
    pocket: PRACTICE.pocket,
    spin: PRACTICE.spin,
    speed: PRACTICE.speed,
    throwDeg: 0,
    aim: 0,
  };
  next.aim = aimAtPocket(next);
  return next;
}

function aimAtPocket(shot) {
  if (!shot.balls.length || shot.pocket == null) return shot.aim || 0;
  const mouth = pocketMouth(shot.table, shot.pocket);
  const ghost = ghostPoint(shot.balls[0], mouth);
  return Math.atan2(ghost.y - shot.cue.y, ghost.x - shot.cue.x);
}

function currentAim() {
  return coarse + (fineTenths / 10) * (Math.PI / 180);
}

function powerIndex() {
  let best = 0;
  let bestD = Infinity;
  POWERS.forEach((p, i) => {
    const d = Math.abs(p.speed - state.speed);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

function spinName(spin) {
  if (spin > 0.18) return "Follow";
  if (spin < -0.18) return "Draw";
  return "Stun";
}

boot();

function boot() {
  const params = new URLSearchParams(location.search);
  const shared = params.get("s") ? decodeShotState(params.get("s")) : null;
  if (params.get("puzzle") === "1") loadPuzzle();
  else if (shared) applyState(shared);
  else state = freshPractice();
  coarse = state.aim;
  fineTenths = 0;
  syncControls();
  const observer = new ResizeObserver(paint);
  observer.observe(canvas);
  paint();
  bind();
}

function applyState(shared) {
  state = {
    table: shared.table,
    cue: { ...shared.cue },
    balls: shared.balls.map((b) => ({ ...b })),
    pocket: shared.pocket,
    spin: shared.spin,
    speed: shared.speed,
    throwDeg: 0,
    aim: shared.aim,
  };
  mode = "practice";
  moving = null;
}

function loadPuzzle() {
  const puzzle = dailyPuzzle(new Date());
  state = {
    table: puzzle.table,
    cue: { ...puzzle.cue },
    balls: puzzle.balls.map((b) => ({ ...b })),
    pocket: puzzle.pocket,
    spin: puzzle.spin,
    speed: puzzle.speed,
    throwDeg: 0,
    aim: puzzle.aim,
    date: puzzle.date,
  };
  mode = "puzzle";
  coarse = state.aim;
  fineTenths = 0;
  moving = null;
}

function syncControls() {
  root.querySelectorAll("[data-size]").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.dataset.size === state.table ? "true" : "false");
  });
  root.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.dataset.mode === mode ? "true" : "false");
  });
  root.querySelectorAll("[data-spin]").forEach((btn) => {
    const want = Number(btn.dataset.spin);
    const on = Math.abs(state.spin - want) < 0.05;
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
  powerEl.value = String(powerIndex());
  powerName.textContent = POWERS[powerIndex()].label;
  fineEl.value = String(fineTenths);
  aimOut.textContent = `${(fineTenths / 10).toFixed(1)}°`;
  root.querySelector("[data-throw]").checked = state.throwDeg > 0;
  dot.style.top = `${50 - state.spin * 36}%`;
}

function liveTrace() {
  return traceAim({
    table: state.table,
    cue: state.cue,
    balls: state.balls,
    objectIndex: 0,
    aim: currentAim(),
    spin: state.spin,
    speed: state.speed,
    throwDeg: state.throwDeg,
    maxDist: Math.min(52, (state.speed * state.speed) / 10),
  });
}

function paint() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const cssW = canvas.clientWidth || 360;
  const cssH = canvas.clientHeight || 214;
  canvas.width = Math.max(2, Math.round(cssW * dpr));
  canvas.height = Math.max(2, Math.round(cssH * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const trace = liveTrace();
  drawTable(ctx, cssW, cssH, { trace, balls: moving || ballList(), export: false });
  writeReadout(trace);
}

function ballList() {
  return [{ ...state.cue, cue: true }, ...state.balls.map((b) => ({ ...b, cue: false }))];
}

function writeReadout(trace) {
  const cut = `${trace.cutDeg.toFixed(1)}°`;
  let detail = "Open table";
  if (trace.objectPocketed) detail = "Object in the pocket";
  else if (trace.objectBlockedBy != null) detail = "Object blocked";
  else if (trace.objectPath.length > 1) detail = "Object to the rail";
  if (trace.cueStops) detail += " · cue stops";
  const puzzle = mode === "puzzle" && state.date ? `Daily ${prettyDate(state.date)} · ` : "";
  readEl.textContent = `${puzzle}Cut ${cut} · ${spinName(state.spin)} · ${detail}`;
  readEl.dataset.warn = trace.scratched ? "scratch" : "";
  if (trace.scratched) readEl.textContent += " · Scratch";
}

function prettyDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${months[m - 1]} ${y}`;
}

function fit(cssW, cssH, table, exporting) {
  const padX = exporting ? 56 : 18;
  const padTop = exporting ? 150 : 18;
  const padBottom = exporting ? 120 : 18;
  const scale = Math.min((cssW - padX * 2) / table.w, (cssH - padTop - padBottom) / table.h);
  const ox = (cssW - table.w * scale) / 2;
  const oy = padTop + (cssH - padTop - padBottom - table.h * scale) / 2;
  return {
    scale,
    toS(p) {
      return { x: ox + p.x * scale, y: oy + (table.h - p.y) * scale };
    },
    toW(x, y) {
      return { x: (x - ox) / scale, y: table.h - (y - oy) / scale };
    },
  };
}

function drawTable(context, cssW, cssH, { trace, balls, export: exporting }) {
  const table = resolveTable(state.table);
  const view = fit(cssW, cssH, table, exporting);
  const layout = pocketLayout(table);
  context.clearRect(0, 0, cssW, cssH);
  context.fillStyle = "#07111f";
  context.fillRect(0, 0, cssW, cssH);

  const origin = view.toS({ x: 0, y: table.h });
  const far = view.toS({ x: table.w, y: 0 });
  const rail = Math.max(8, 3.2 * view.scale);
  roundRect(context, origin.x - rail, origin.y - rail, far.x - origin.x + rail * 2, far.y - origin.y + rail * 2, 10);
  context.fillStyle = "#3a2618";
  context.fill();
  roundRect(context, origin.x, origin.y, far.x - origin.x, far.y - origin.y, 4);
  context.fillStyle = "#0d6a43";
  context.fill();

  for (const pocket of [...layout.corners, ...layout.sides]) {
    const at = view.toS(pocket);
    context.beginPath();
    context.fillStyle = "#070809";
    context.arc(at.x, at.y, Math.max(7, pocket.r * view.scale), 0, Math.PI * 2);
    context.fill();
  }
  if (trace?.objectPocketed && trace.objectPocketIndex != null) {
    const pocket = [...layout.corners, ...layout.sides].find((p) => p.index === trace.objectPocketIndex);
    if (pocket) {
      const at = view.toS(pocket);
      context.beginPath();
      context.strokeStyle = "#f0c14d";
      context.lineWidth = 2;
      context.arc(at.x, at.y, Math.max(9, pocket.r * view.scale) + 3, 0, Math.PI * 2);
      context.stroke();
    }
  }

  if (trace) {
    stroke(context, view, [state.cue, trace.ghost || state.cue], "#f4efe4", 2, []);
    if (trace.objectPath.length > 1) {
      const color = trace.objectPocketed ? "#f0c14d" : trace.objectBlockedBy != null ? "#ff8b96" : "rgba(244,239,228,.7)";
      stroke(context, view, trace.objectPath, color, 2.5, []);
    }
    if (trace.cueStops && trace.ghost) {
      const at = view.toS(trace.ghost);
      context.beginPath();
      context.strokeStyle = "#8fd0ff";
      context.lineWidth = 2;
      context.arc(at.x, at.y, Math.max(8, table.ballR * view.scale * 1.7), 0, Math.PI * 2);
      context.stroke();
    } else if (trace.cuePath.length > 1) {
      stroke(context, view, trace.cuePath, trace.scratched ? "#ff5d6c" : "#8fd0ff", 2.25, [7, 6]);
    }
    if (trace.ghost) {
      const g = view.toS(trace.ghost);
      context.beginPath();
      context.strokeStyle = "rgba(244,239,228,.95)";
      context.lineWidth = 1.75;
      context.arc(g.x, g.y, Math.max(4.5, table.ballR * view.scale), 0, Math.PI * 2);
      context.stroke();
    }
    if (trace.objectBlockedBy != null && trace.objectPath.length) {
      const at = view.toS(trace.objectPath[trace.objectPath.length - 1]);
      cross(context, at.x, at.y);
    }
  }

  for (const ball of balls) {
    const at = view.toS(ball);
    const r = Math.max(4.5, table.ballR * view.scale);
    context.beginPath();
    context.fillStyle = ball.cue ? "#f7f3ea" : "#f0c14d";
    context.strokeStyle = "#1a1408";
    context.lineWidth = 1.25;
    context.arc(at.x, at.y, r, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }

  if (exporting) {
    context.fillStyle = "#e8eef7";
    context.font = "700 28px Barlow, sans-serif";
    context.fillText("Billiard Action Time", 48, 52);
    if (trace) {
      context.fillStyle = "#f0c14d";
      context.font = "700 26px Barlow, sans-serif";
      context.fillText(`Cut ${trace.cutDeg.toFixed(1)}° · ${spinName(state.spin)}`, 48, 92);
    }
    context.fillStyle = "#9bacc2";
    context.font = "600 22px Barlow, sans-serif";
    const foot = view.toS({ x: 0, y: 0 });
    context.fillText("billiardactiontime.com/shot-lab", 48, foot.y + 84);
  }
  return view;
}

function stroke(context, view, points, color, width, dash) {
  if (!points || points.length < 2 || !points[0]) return;
  context.save();
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.setLineDash(dash);
  context.beginPath();
  points.forEach((p, i) => {
    const s = view.toS(p);
    if (i === 0) context.moveTo(s.x, s.y);
    else context.lineTo(s.x, s.y);
  });
  context.stroke();
  context.restore();
}

function cross(context, x, y) {
  context.save();
  context.strokeStyle = "#ff5d6c";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(x - 6, y - 6);
  context.lineTo(x + 6, y + 6);
  context.moveTo(x + 6, y - 6);
  context.lineTo(x - 6, y + 6);
  context.stroke();
  context.restore();
}

function roundRect(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function bind() {
  root.querySelectorAll("[data-size]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const name = btn.dataset.size;
      const next = TABLE_PRESETS[name];
      state.table = name;
      state.cue = clampPoint(state.cue, next);
      state.balls = state.balls.map((b) => clampPoint(b, next));
      moving = null;
      syncControls();
      paint();
    });
  });
  root.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.mode === "puzzle") loadPuzzle();
      else {
        mode = "practice";
        state = freshPractice();
        coarse = state.aim;
        fineTenths = 0;
      }
      noteEl.textContent = mode === "puzzle" ? "Same layout for everyone today, keyed to the UTC date." : "";
      syncControls();
      paint();
    });
  });
  root.querySelectorAll("[data-spin]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.spin = Number(btn.dataset.spin);
      moving = null;
      syncControls();
      paint();
    });
  });
  pad.addEventListener("pointerdown", (event) => aimSpin(event));
  pad.addEventListener("pointermove", (event) => {
    if (event.buttons) aimSpin(event);
  });
  powerEl.addEventListener("input", () => {
    state.speed = POWERS[Number(powerEl.value)].speed;
    moving = null;
    syncControls();
    paint();
  });
  root.querySelector("[data-throw]").addEventListener("change", (event) => {
    state.throwDeg = event.target.checked ? 1.5 : 0;
    moving = null;
    paint();
  });
  fineEl.addEventListener("input", () => {
    fineTenths = Number(fineEl.value);
    moving = null;
    syncControls();
    paint();
  });
  root.querySelectorAll("[data-nudge]").forEach((btn) => {
    btn.addEventListener("click", () => {
      fineTenths = Math.max(-150, Math.min(150, fineTenths + Number(btn.dataset.nudge)));
      moving = null;
      syncControls();
      paint();
    });
  });
  canvas.addEventListener("pointerdown", onAim);
  canvas.addEventListener("pointermove", (event) => {
    if (event.buttons) onAim(event);
  });
  root.querySelector("[data-shoot]").addEventListener("click", shoot);
  root.querySelector("[data-reset]").addEventListener("click", () => {
    if (anim) cancelAnimationFrame(anim);
    if (mode === "puzzle") loadPuzzle();
    else {
      state = freshPractice();
      coarse = state.aim;
      fineTenths = 0;
    }
    moving = null;
    noteEl.textContent = "";
    syncControls();
    paint();
  });
  root.querySelector("[data-share]").addEventListener("click", share);
  root.querySelector("[data-export-open]").addEventListener("click", openExport);
  root.querySelector("[data-export-close]").addEventListener("click", () => exportBox.classList.remove("open"));
}

function aimSpin(event) {
  const rect = pad.getBoundingClientRect();
  const y = (event.clientY - rect.top) / rect.height;
  state.spin = Math.max(-1, Math.min(1, (0.5 - y) / 0.36));
  moving = null;
  syncControls();
  paint();
}

function onAim(event) {
  if (moving) return;
  const rect = canvas.getBoundingClientRect();
  const table = resolveTable(state.table);
  const view = fit(rect.width, rect.height, table);
  const world = view.toW(event.clientX - rect.left, event.clientY - rect.top);
  coarse = Math.atan2(world.y - state.cue.y, world.x - state.cue.x);
  fineTenths = 0;
  syncControls();
  paint();
}

function clampPoint(p, table) {
  const m = 2.4;
  return {
    x: Math.max(m, Math.min(table.w - m, p.x)),
    y: Math.max(m, Math.min(table.h - m, p.y)),
  };
}

function shoot() {
  if (anim) cancelAnimationFrame(anim);
  const sim = simulateShot({
    table: state.table,
    cue: state.cue,
    balls: state.balls,
    aim: currentAim(),
    spin: state.spin,
    speed: state.speed,
    throwDeg: state.throwDeg,
    maxTime: state.speed >= SPEED_PRESETS.break ? 1.2 : 2.4,
  });
  const samples = sim.samples.length ? sim.samples : [{ balls: ballList() }];
  const started = performance.now();
  const duration = 1500;
  const step = (now) => {
    const u = Math.min(1, (now - started) / duration);
    const sample = samples[Math.min(samples.length - 1, Math.floor(u * (samples.length - 1)))];
    moving = sample.balls.map((b, i) => ({ x: b.x, y: b.y, cue: i === 0 }));
    paint();
    if (u < 1) anim = requestAnimationFrame(step);
    else {
      anim = null;
      noteEl.textContent = sim.scratched ? "Cue ball scratched." : sim.pocketed[1] != null ? "Object ball dropped." : "Shot finished.";
    }
  };
  anim = requestAnimationFrame(step);
}

async function share() {
  const encoded = encodeShotState({
    table: state.table,
    cue: state.cue,
    balls: state.balls,
    aim: currentAim(),
    spin: state.spin,
    speed: state.speed,
    pocket: state.pocket,
  });
  const url = `${location.origin}/shot-lab?s=${encoded}`;
  history.replaceState(null, "", url);
  try {
    await navigator.clipboard.writeText(url);
    noteEl.textContent = "Share link copied.";
  } catch {
    noteEl.textContent = url;
  }
}

function openExport() {
  const trace = liveTrace();
  const out = document.createElement("canvas");
  out.width = 1080;
  out.height = 1350;
  const exportCtx = out.getContext("2d");
  drawTable(exportCtx, 1080, 1350, { trace, balls: ballList(), export: true });
  const url = out.toDataURL("image/png");
  exportImg.src = url;
  root.querySelector("[data-download]").href = url;
  exportBox.classList.add("open");
}
