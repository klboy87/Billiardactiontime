// Shared billiard shot engine. Inches and seconds. No dependencies.
// One module for Shot Lab (this site) and Shot Line. Do not fork the geometry.

export const BALL_R = 1.125;

/** Playing-surface size, ball radius, and pocket radii. Side pockets sit just outside the long rails. */
export const TABLE_PRESETS = Object.freeze({
  "7ft": Object.freeze({ w: 78, h: 39, ballR: BALL_R, cornerPocketR: 2.4, sidePocketR: 2.1 }),
  "8ft": Object.freeze({ w: 88, h: 44, ballR: BALL_R, cornerPocketR: 2.4, sidePocketR: 2.1 }),
  "9ft": Object.freeze({ w: 100, h: 50, ballR: BALL_R, cornerPocketR: 2.4, sidePocketR: 2.1 }),
});

/** Cloth rolling deceleration, inches per second squared. */
export const CLOTH_DECEL = 5;

/** Named cue speeds, inches per second. Break is a real rack speed, fast enough to tunnel a coarse timestep. */
export const SPEED_PRESETS = Object.freeze({
  soft: 48,
  medium: 85,
  firm: 130,
  break: 440,
});

const RAIL_EPS = 1e-6;
const RAIL_NUDGE = 1e-5;
const SPIN_SCALE = 2 / 7;

export function resolveTable(table) {
  if (typeof table === "string") {
    const preset = TABLE_PRESETS[table];
    if (!preset) throw new Error("Unknown table preset");
    return { w: preset.w, h: preset.h, ballR: preset.ballR, cornerPocketR: preset.cornerPocketR, sidePocketR: preset.sidePocketR };
  }
  const w = Number(table?.w);
  const h = Number(table?.h);
  if (!(w > 0) || !(h > 0)) throw new Error("Custom table needs w and h");
  return {
    w,
    h,
    ballR: Number(table.ballR) > 0 ? Number(table.ballR) : BALL_R,
    cornerPocketR: Number(table.cornerPocketR) > 0 ? Number(table.cornerPocketR) : 2.4,
    sidePocketR: Number(table.sidePocketR) > 0 ? Number(table.sidePocketR) : 2.1,
  };
}

export function ghostPoint(object, aim, diameter = BALL_R * 2) {
  const dx = aim.x - object.x;
  const dy = aim.y - object.y;
  const l = Math.hypot(dx, dy);
  if (l < 1e-9) return { x: object.x - diameter, y: object.y };
  return { x: object.x - (dx / l) * diameter, y: object.y - (dy / l) * diameter };
}

export function pocketLayout(table) {
  const t = resolveTable(table);
  return {
    corners: [
      { index: 0, x: 0, y: 0, r: t.cornerPocketR },
      { index: 1, x: t.w, y: 0, r: t.cornerPocketR },
      { index: 2, x: 0, y: t.h, r: t.cornerPocketR },
      { index: 3, x: t.w, y: t.h, r: t.cornerPocketR },
    ],
    sides: [
      { index: 4, x: t.w / 2, y: -0.35, r: t.sidePocketR },
      { index: 5, x: t.w / 2, y: t.h + 0.35, r: t.sidePocketR },
    ],
  };
}

/** A point on the pocket mouth the object ball is aimed at. */
export function pocketMouth(table, index) {
  const t = resolveTable(table);
  const layout = pocketLayout(t);
  if (index >= 0 && index < 4) {
    const c = layout.corners[index];
    const ix = c.x === 0 ? 1 : -1;
    const iy = c.y === 0 ? 1 : -1;
    return { x: c.x + ix * 0.85, y: c.y + iy * 0.85 };
  }
  if (index === 4) return { x: t.w / 2, y: 0 };
  if (index === 5) return { x: t.w / 2, y: t.h };
  return { x: t.w / 2, y: t.h / 2 };
}

function unit(v) {
  const l = Math.hypot(v.x, v.y);
  if (l < 1e-12) return { x: 0, y: 0 };
  return { x: v.x / l, y: v.y / l };
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function sideMouth(table) {
  return Math.sqrt(Math.max(0, table.sidePocketR * table.sidePocketR - 0.35 * 0.35));
}

/** True when a rail-contact point is in a pocket mouth, so the rubber does not exist there. */
function railInMouth(point, table) {
  const { w, h, ballR, cornerPocketR } = table;
  const corners = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ];
  for (const [cx, cy] of corners) {
    if (Math.hypot(point.x - cx, point.y - cy) <= cornerPocketR + 0.2) return true;
  }
  const mouth = sideMouth(table);
  if (Math.abs(point.y - ballR) < 0.4 && Math.abs(point.x - w / 2) <= mouth + 0.08) return true;
  if (Math.abs(point.y - (h - ballR)) < 0.4 && Math.abs(point.x - w / 2) <= mouth + 0.08) return true;
  return false;
}

function centerInSideMouth(p, table) {
  const mouth = sideMouth(table) + table.ballR * 0.15;
  const { w, h, ballR } = table;
  if (p.y < ballR + 0.02 && Math.abs(p.x - w / 2) <= mouth) return true;
  if (p.y > h - ballR - 0.02 && Math.abs(p.x - w / 2) <= mouth) return true;
  return false;
}

/** Rubber nose for a ball-center hit. Left/right are x = 0 and x = w. Bottom/top are y = 0 and y = h. */
export function cushionContact(center, edge, table) {
  const t = resolveTable(table);
  if (edge === "left") return { x: 0, y: center.y };
  if (edge === "right") return { x: t.w, y: center.y };
  if (edge === "bottom") return { x: center.x, y: 0 };
  if (edge === "top") return { x: center.x, y: t.h };
  return { x: center.x, y: center.y };
}

/**
 * First cushion the ball center hits.
 * Hits at t <= 1e-6 are ignored so a ball sitting on the rubber cannot bounce forever.
 * v may be a velocity or a unit direction; t uses the same units.
 * `center` is the ball center (one radius inside the rubber). `cushionContact` is on the nose.
 */
export function firstRailHit(p, v, table) {
  const t = resolveTable(table);
  const { w, h, ballR } = t;
  let best = null;
  const consider = (time, normal, edge) => {
    if (!(time > RAIL_EPS)) return;
    const point = { x: p.x + v.x * time, y: p.y + v.y * time };
    if (edge === "bottom" || edge === "top") {
      if (point.x < -1 || point.x > w + 1) return;
    } else if (point.y < -1 || point.y > h + 1) return;
    if (railInMouth(point, t)) return;
    if (!best || time < best.t) {
      best = {
        t: time,
        normal,
        point,
        center: { x: point.x, y: point.y },
        cushionContact: cushionContact(point, edge, t),
        edge,
      };
    }
  };
  if (v.x < -1e-8) consider((ballR - p.x) / v.x, { x: 1, y: 0 }, "left");
  if (v.x > 1e-8) consider((w - ballR - p.x) / v.x, { x: -1, y: 0 }, "right");
  if (v.y < -1e-8) consider((ballR - p.y) / v.y, { x: 0, y: 1 }, "bottom");
  if (v.y > 1e-8) consider((h - ballR - p.y) / v.y, { x: 0, y: -1 }, "top");
  return best;
}

/** Reflect v and step the center 1e-5 back onto the cloth so the next query cannot see t = 0. */
export function applyRail(p, v, hit, english = 0) {
  const n = hit.normal;
  const vn = v.x * n.x + v.y * n.y;
  let rx = v.x - 2 * vn * n.x;
  let ry = v.y - 2 * vn * n.y;
  const speed = Math.hypot(rx, ry);
  const kick = clamp(english, -1, 1);
  if (Math.abs(kick) > 1e-6 && speed > 1e-8) {
    const tx = -n.y;
    const ty = n.x;
    rx += tx * kick * 0.42 * speed;
    ry += ty * kick * 0.42 * speed;
  }
  return {
    p: { x: hit.point.x + n.x * RAIL_NUDGE, y: hit.point.y + n.y * RAIL_NUDGE },
    v: { x: rx, y: ry },
  };
}

function rayCircle(p, v, center, radius) {
  const fx = p.x - center.x;
  const fy = p.y - center.y;
  const a = v.x * v.x + v.y * v.y;
  if (a < 1e-18) return null;
  const b = 2 * (fx * v.x + fy * v.y);
  const c = fx * fx + fy * fy - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / (2 * a);
  const t2 = (-b + s) / (2 * a);
  if (t1 > RAIL_EPS) return t1;
  if (t2 > RAIL_EPS) return t2;
  return null;
}

/** Soonest pocket entry along v. Side pockets count only once the center has left the cloth. */
function rayPocket(p, v, table, maxT = Infinity) {
  const t = resolveTable(table);
  let best = null;
  const take = (time, index) => {
    if (!(time > RAIL_EPS) || time > maxT) return;
    if (!best || time < best.t) best = { t: time, index };
  };
  const corners = [
    [0, 0],
    [t.w, 0],
    [0, t.h],
    [t.w, t.h],
  ];
  for (let i = 0; i < 4; i++) {
    const hit = rayCircle(p, v, { x: corners[i][0], y: corners[i][1] }, t.cornerPocketR);
    if (hit != null) take(hit, i);
  }
  const mouths = [
    { y: 0, index: 4, cx: t.w / 2, cy: -0.35 },
    { y: t.h, index: 5, cx: t.w / 2, cy: t.h + 0.35 },
  ];
  for (const mouth of mouths) {
    if (Math.abs(v.y) < 1e-12) continue;
    const time = (mouth.y - p.y) / v.y;
    if (!(time > RAIL_EPS)) continue;
    const x = p.x + v.x * time;
    const yOut = mouth.index === 4 ? -1e-4 : t.h + 1e-4;
    if (Math.hypot(x - mouth.cx, yOut - mouth.cy) <= t.sidePocketR) take(time, mouth.index);
  }
  return best;
}

function pocketIndexAt(p, table) {
  const t = resolveTable(table);
  const corners = [
    [0, 0],
    [t.w, 0],
    [0, t.h],
    [t.w, t.h],
  ];
  for (let i = 0; i < 4; i++) {
    if (Math.hypot(p.x - corners[i][0], p.y - corners[i][1]) <= t.cornerPocketR) return i;
  }
  const sides = [
    { index: 4, x: t.w / 2, y: -0.35, outside: p.y < 0 },
    { index: 5, x: t.w / 2, y: t.h + 0.35, outside: p.y > t.h },
  ];
  for (const side of sides) {
    if (side.outside && Math.hypot(p.x - side.x, p.y - side.y) <= t.sidePocketR) return side.index;
  }
  return null;
}

function pushInside(ball, table) {
  if (ball.pocketed) return;
  const { w, h, ballR } = table;
  if (centerInSideMouth(ball, table)) return;
  const nearCorner =
    Math.hypot(ball.x, ball.y) <= table.cornerPocketR + 0.05 ||
    Math.hypot(ball.x - w, ball.y) <= table.cornerPocketR + 0.05 ||
    Math.hypot(ball.x, ball.y - h) <= table.cornerPocketR + 0.05 ||
    Math.hypot(ball.x - w, ball.y - h) <= table.cornerPocketR + 0.05;
  if (nearCorner) return;
  if (ball.x < ballR) {
    ball.x = ballR + RAIL_NUDGE;
    if (ball.vx < 0) ball.vx = -ball.vx;
  } else if (ball.x > w - ballR) {
    ball.x = w - ballR - RAIL_NUDGE;
    if (ball.vx > 0) ball.vx = -ball.vx;
  }
  if (ball.y < ballR) {
    ball.y = ballR + RAIL_NUDGE;
    if (ball.vy < 0) ball.vy = -ball.vy;
  } else if (ball.y > h - ballR) {
    ball.y = h - ballR - RAIL_NUDGE;
    if (ball.vy > 0) ball.vy = -ball.vy;
  }
}

/**
 * Cue velocity just after the first object-ball hit.
 * Equal masses, object at rest, then the follow/draw impulse (2/7) * spin * vrel along the normal.
 * A dead-straight stun returns cueStops and a null direction, never a {0,0} vector.
 */
export function cueAfterContact(dir, normal, spin, speed) {
  const d = unit(dir);
  const n = unit(normal);
  const along = d.x * n.x + d.y * n.y;
  if (along <= 1e-8 || !(speed > 0)) {
    return { velocity: { x: 0, y: 0 }, cueStops: false, direction: null };
  }
  const sigma = clamp(spin, -1, 1);
  const vrel = speed * along;
  const factor = 1 - SPIN_SCALE * sigma;
  const vx = speed * d.x - n.x * vrel * factor;
  const vy = speed * d.y - n.y * vrel * factor;
  const mag = Math.hypot(vx, vy);
  const straightStun = along > 0.999 && Math.abs(sigma) <= 1e-6;
  if (straightStun || mag < 1e-3) {
    return { velocity: { x: 0, y: 0 }, cueStops: true, direction: null };
  }
  return { velocity: { x: vx, y: vy }, cueStops: false, direction: { x: vx / mag, y: vy / mag } };
}

/** Object-ball direction, shifted toward the cut (the cue's sliding tangent) when throw is on. */
export function objectTravel(normal, incoming, throwDeg) {
  const n = unit(normal);
  const d = unit(incoming);
  const along = d.x * n.x + d.y * n.y;
  let tx = d.x - n.x * along;
  let ty = d.y - n.y * along;
  const tl = Math.hypot(tx, ty);
  const deg = clamp(Number(throwDeg) || 0, 0, 2.5);
  if (deg <= 0 || tl < 1e-8) return n;
  tx /= tl;
  ty /= tl;
  const rad = (deg * Math.PI) / 180;
  return unit({ x: n.x * Math.cos(rad) + tx * Math.sin(rad), y: n.y * Math.cos(rad) + ty * Math.sin(rad) });
}

function rayObstacles(p, v, obstacles, radius, maxT) {
  let best = null;
  for (let i = 0; i < obstacles.length; i++) {
    const hit = rayCircle(p, v, obstacles[i], radius);
    if (hit == null || hit > maxT) continue;
    if (!best || hit < best.t) best = { t: hit, index: i };
  }
  return best;
}

/**
 * Straight roll with pocket drops checked before cushion bounces.
 * direction is the travel direction (it does not have to be a unit vector).
 */
export function rollPath(origin, direction, table, opts = {}) {
  const t = resolveTable(table);
  let dir = unit(direction);
  const maxDist = opts.maxDist == null ? 1e9 : Math.max(0, opts.maxDist);
  const english = opts.english || 0;
  const obstacles = opts.obstacles || [];
  const points = [{ x: origin.x, y: origin.y }];
  const bounces = [];
  let p = { x: origin.x, y: origin.y };
  let remaining = maxDist;
  let pocketIndex = null;
  let blockedBy = null;
  if (Math.hypot(dir.x, dir.y) < 0.5 || remaining <= 0.02) {
    return { points, bounces, pocketIndex, blockedBy, distance: 0 };
  }
  for (let bounce = 0; bounce < 8 && remaining > 0.05; bounce++) {
    const pk = rayPocket(p, dir, t, remaining);
    const rail = firstRailHit(p, dir, t);
    const block = rayObstacles(p, dir, obstacles, t.ballR * 2, remaining);
    const tP = pk ? pk.t : Infinity;
    const tR = rail ? rail.t : Infinity;
    const tB = block ? block.t : Infinity;
    if (tP <= tR && tP <= tB && tP <= remaining) {
      p = { x: p.x + dir.x * tP, y: p.y + dir.y * tP };
      points.push({ x: p.x, y: p.y });
      pocketIndex = pk.index;
      remaining = 0;
      break;
    }
    if (tB <= tR && tB <= remaining) {
      p = { x: p.x + dir.x * tB, y: p.y + dir.y * tB };
      points.push({ x: p.x, y: p.y });
      blockedBy = block.index;
      remaining = 0;
      break;
    }
    if (tR <= remaining) {
      points.push({ x: rail.point.x, y: rail.point.y });
      bounces.push({
        edge: rail.edge,
        center: { x: rail.center.x, y: rail.center.y },
        cushionContact: { x: rail.cushionContact.x, y: rail.cushionContact.y },
      });
      remaining -= tR;
      const applied = applyRail(p, dir, rail, english);
      dir = unit(applied.v);
      p = { x: applied.p.x, y: applied.p.y };
      if (Math.hypot(dir.x, dir.y) < 0.5 || remaining <= 0.05) break;
      continue;
    }
    p = { x: p.x + dir.x * remaining, y: p.y + dir.y * remaining };
    points.push({ x: p.x, y: p.y });
    remaining = 0;
  }
  let distance = 0;
  for (let i = 1; i < points.length; i++) {
    distance += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return { points, bounces, pocketIndex, blockedBy, distance };
}

function rollBudget(speed) {
  if (!(speed > 0)) return 0;
  return (speed * speed) / (2 * CLOTH_DECEL);
}

/**
 * Aim geometry: ghost, cut, cue path, and the object ball's path.
 * Pocket drops stop the path. They are tested before any cushion bounce.
 */
export function traceAim(input) {
  const table = resolveTable(input.table);
  const balls = (input.balls || []).map((b) => ({ x: b.x, y: b.y }));
  const spin = clamp(Number(input.spin) || 0, -1, 1);
  const speed = Number(input.speed) > 0 ? Number(input.speed) : SPEED_PRESETS.medium;
  const throwDeg = clamp(Number(input.throwDeg) || 0, 0, 2.5);
  const english = Number(input.english) || 0;
  const aim = Number(input.aim) || 0;
  const dir = { x: Math.cos(aim), y: Math.sin(aim) };
  const empty = {
    ghost: null,
    cutDeg: 0,
    cuePath: [{ x: input.cue.x, y: input.cue.y }],
    cueDirection: null,
    cueStops: false,
    scratched: false,
    scratchPocketIndex: null,
    objectPath: [],
    objectPocketed: false,
    objectPocketIndex: null,
    objectBlockedBy: null,
    cueBlockedBy: null,
    normal: null,
    contact: null,
  };
  if (!input.cue || !balls.length) {
    const rolled = rollPath(input.cue, dir, table, { maxDist: input.maxDist ?? rollBudget(speed), english });
    return {
      ...empty,
      cuePath: rolled.points,
      cueDirection: dir,
      scratched: rolled.pocketIndex != null,
      scratchPocketIndex: rolled.pocketIndex,
    };
  }
  const prefer = input.objectIndex == null ? 0 : input.objectIndex;
  let hit = null;
  for (let i = 0; i < balls.length; i++) {
    const tHit = rayCircle(input.cue, dir, balls[i], table.ballR * 2);
    if (tHit == null) continue;
    if (!hit || tHit < hit.t || (Math.abs(tHit - hit.t) < 1e-6 && i === prefer)) hit = { t: tHit, index: i };
  }
  if (!hit) {
    const rolled = rollPath(input.cue, dir, table, { maxDist: input.maxDist ?? rollBudget(speed), english, obstacles: balls });
    return {
      ...empty,
      cuePath: rolled.points,
      cueDirection: dir,
      scratched: rolled.pocketIndex != null,
      scratchPocketIndex: rolled.pocketIndex,
    };
  }
  const contact = { x: input.cue.x + dir.x * hit.t, y: input.cue.y + dir.y * hit.t };
  const object = balls[hit.index];
  const normal = unit({ x: object.x - contact.x, y: object.y - contact.y });
  const along = dir.x * normal.x + dir.y * normal.y;
  const cutDeg = (Math.acos(clamp(along, -1, 1)) * 180) / Math.PI;
  const ghost = { x: contact.x, y: contact.y };
  const outcome = cueAfterContact(dir, normal, spin, speed);
  const travel = objectTravel(normal, dir, throwDeg);
  const vrel = speed * Math.max(0, along);
  const objectSpeed = vrel;
  const others = balls.filter((_, i) => i !== hit.index);
  const objectRoll = rollPath(object, travel, table, {
    maxDist: rollBudget(objectSpeed),
    obstacles: others,
  });
  let cuePath = [ghost];
  let scratched = false;
  let scratchPocketIndex = null;
  let cueBlockedBy = null;
  if (!outcome.cueStops && outcome.direction) {
    const cueRoll = rollPath(ghost, outcome.direction, table, {
      maxDist: input.maxDist ?? rollBudget(Math.hypot(outcome.velocity.x, outcome.velocity.y)),
      english,
      obstacles: others,
    });
    cuePath = cueRoll.points;
    scratched = cueRoll.pocketIndex != null;
    scratchPocketIndex = cueRoll.pocketIndex;
    if (cueRoll.blockedBy != null) {
      let seen = -1;
      for (let i = 0; i < balls.length; i++) {
        if (i === hit.index) continue;
        seen += 1;
        if (seen === cueRoll.blockedBy) cueBlockedBy = i;
      }
    }
  }
  const blockedBy = objectRoll.blockedBy == null ? null : objectRoll.blockedBy >= hit.index ? objectRoll.blockedBy + 1 : objectRoll.blockedBy;
  return {
    ghost,
    cutDeg,
    cuePath,
    cueDirection: outcome.direction,
    cueStops: outcome.cueStops,
    scratched,
    scratchPocketIndex,
    objectPath: objectRoll.points,
    objectPocketed: objectRoll.pocketIndex != null,
    objectPocketIndex: objectRoll.pocketIndex,
    objectBlockedBy: blockedBy,
    cueBlockedBy,
    normal,
    contact,
  };
}

function sweepPair(a, b, minDist, maxT) {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const vx = b.vx - a.vx;
  const vy = b.vy - a.vy;
  const A = vx * vx + vy * vy;
  const B = 2 * (rx * vx + ry * vy);
  const C = rx * rx + ry * ry - minDist * minDist;
  if (A < 1e-18) return null;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = (-B - s) / (2 * A);
  const t2 = (-B + s) / (2 * A);
  let time = null;
  if (t1 > RAIL_EPS) time = t1;
  else if (t2 > RAIL_EPS) time = t2;
  if (time == null || time > maxT) return null;
  return time;
}

function resolvePair(a, b, table, throwDeg, onCue) {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  let dist = Math.hypot(dx, dy);
  if (dist < 1e-9) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const minDist = table.ballR * 2;
  if (dist < minDist) {
    const push = (minDist - dist) / 2 + 1e-6;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
    dx = b.x - a.x;
    dy = b.y - a.y;
    dist = Math.hypot(dx, dy);
  }
  const vrel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (vrel <= 1e-8) return;
  const cue = a.cue ? a : b.cue ? b : null;
  const obj = cue === a ? b : cue === b ? a : null;
  const cnx = cue === a ? nx : cue === b ? -nx : nx;
  const cny = cue === a ? ny : cue === b ? -ny : ny;
  const cueDir = cue ? { x: cue.vx, y: cue.vy } : null;
  a.vx -= vrel * nx;
  a.vy -= vrel * ny;
  b.vx += vrel * nx;
  b.vy += vrel * ny;
  if (cue && obj && !cue.spinUsed) {
    const sigma = clamp(cue.spin || 0, -1, 1);
    cue.vx += cnx * SPIN_SCALE * sigma * vrel;
    cue.vy += cny * SPIN_SCALE * sigma * vrel;
    cue.spin = 0;
    cue.spinUsed = true;
    if (throwDeg > 0) {
      const incoming = unit(cueDir);
      const normal = { x: cnx, y: cny };
      const turned = objectTravel(normal, incoming, throwDeg);
      const os = Math.hypot(obj.vx, obj.vy);
      obj.vx = turned.x * os;
      obj.vy = turned.y * os;
    }
    const mag = Math.hypot(cue.vx, cue.vy);
    const along = unit(cueDir).x * cnx + unit(cueDir).y * cny;
    const straightStun = along > 0.999 && Math.abs(sigma) <= 1e-6;
    if (straightStun || mag < 1e-3) {
      cue.vx = 0;
      cue.vy = 0;
      onCue({ cueStops: true, direction: null });
    } else {
      onCue({ cueStops: false, direction: { x: cue.vx / mag, y: cue.vy / mag } });
    }
  }
}

/**
 * Full shot. Sub-steps whenever maxSpeed * dt would move a ball more than R * 0.25,
 * so a 440 in/s break cannot tunnel through another ball.
 */
export function simulateShot(input) {
  const table = resolveTable(input.table);
  const R = table.ballR;
  const dt = input.dt > 0 ? input.dt : 1 / 120;
  const aim = Number(input.aim) || 0;
  const speed = Number(input.speed) > 0 ? Number(input.speed) : SPEED_PRESETS.medium;
  const throwDeg = clamp(Number(input.throwDeg) || 0, 0, 2.5);
  const english = Number(input.english) || 0;
  const balls = [
    {
      x: input.cue.x,
      y: input.cue.y,
      vx: Math.cos(aim) * speed,
      vy: Math.sin(aim) * speed,
      spin: clamp(Number(input.spin) || 0, -1, 1),
      spinUsed: false,
      cue: true,
      pocketed: false,
      pocket: null,
    },
    ...(input.balls || []).map((b) => ({
      x: b.x,
      y: b.y,
      vx: 0,
      vy: 0,
      spin: 0,
      spinUsed: false,
      cue: false,
      pocketed: false,
      pocket: null,
    })),
  ];
  let cueDirection = null;
  let cueStops = false;
  let sawContact = false;
  let substeps = 0;
  let subdivided = false;
  const samples = [];
  const paths = balls.map((b) => [{ x: b.x, y: b.y }]);
  const maxTime = input.maxTime > 0 ? input.maxTime : 3;
  let time = 0;
  let guard = 0;

  const remember = () => {
    const snap = balls.map((b) => ({ x: b.x, y: b.y, pocketed: b.pocketed, pocket: b.pocket }));
    samples.push({ t: time, balls: snap });
    for (let i = 0; i < balls.length; i++) {
      const last = paths[i][paths[i].length - 1];
      if (Math.hypot(balls[i].x - last.x, balls[i].y - last.y) > 0.2) paths[i].push({ x: balls[i].x, y: balls[i].y });
    }
  };
  remember();

  while (time < maxTime && guard++ < 20000) {
    let maxSpeed = 0;
    for (const b of balls) {
      if (!b.pocketed) maxSpeed = Math.max(maxSpeed, Math.hypot(b.vx, b.vy));
    }
    if (maxSpeed < 0.4) break;
    let frame = Math.min(dt, maxTime - time);
    if (maxSpeed * frame > R * 0.25) {
      frame = (R * 0.25) / maxSpeed;
      subdivided = true;
    }
    let left = frame;
    let inner = 0;
    while (left > 1e-8 && inner++ < 12) {
      substeps += 1;
      let event = null;
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (b.pocketed) continue;
        const pk = rayPocket(b, { x: b.vx, y: b.vy }, table, left);
        const rail = firstRailHit(b, { x: b.vx, y: b.vy }, table);
        if (pk && (!rail || pk.t <= rail.t) && (!event || pk.t < event.t)) event = { t: pk.t, type: "pocket", i, pocket: pk.index };
        if (rail && rail.t <= left && (!pk || rail.t < pk.t) && (!event || rail.t < event.t)) {
          event = { t: rail.t, type: "rail", i, hit: rail };
        }
      }
      for (let i = 0; i < balls.length; i++) {
        for (let j = i + 1; j < balls.length; j++) {
          if (balls[i].pocketed || balls[j].pocketed) continue;
          const hitT = sweepPair(balls[i], balls[j], R * 2, left);
          if (hitT != null && (!event || hitT < event.t)) event = { t: hitT, type: "ball", i, j };
        }
      }
      const step = event ? event.t : left;
      if (!(step > 0)) break;
      for (const b of balls) {
        if (b.pocketed) continue;
        b.x += b.vx * step;
        b.y += b.vy * step;
      }
      left -= step;
      time += step;
      if (!event) {
        for (const b of balls) {
          if (b.pocketed) continue;
          const sp = Math.hypot(b.vx, b.vy);
          if (sp > 1e-8) {
            const ns = Math.max(0, sp - CLOTH_DECEL * step);
            b.vx *= ns / sp;
            b.vy *= ns / sp;
          }
          pushInside(b, table);
        }
        break;
      }
      if (event.type === "pocket") {
        const b = balls[event.i];
        b.pocketed = true;
        b.pocket = event.pocket;
        b.vx = 0;
        b.vy = 0;
        paths[event.i].push({ x: b.x, y: b.y });
      } else if (event.type === "rail") {
        const b = balls[event.i];
        const applied = applyRail(b, { x: b.vx, y: b.vy }, event.hit, b.cue ? english : 0);
        b.x = applied.p.x;
        b.y = applied.p.y;
        b.vx = applied.v.x;
        b.vy = applied.v.y;
        paths[event.i].push({ x: b.x, y: b.y });
      } else {
        resolvePair(balls[event.i], balls[event.j], table, throwDeg, (info) => {
          if (sawContact) return;
          sawContact = true;
          cueStops = info.cueStops;
          cueDirection = info.direction;
        });
      }
      for (const b of balls) {
        if (b.pocketed) continue;
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > 1e-8) {
          const ns = Math.max(0, sp - CLOTH_DECEL * step);
          b.vx *= ns / sp;
          b.vy *= ns / sp;
        }
      }
    }
    remember();
  }
  for (let i = 0; i < balls.length; i++) {
    const last = paths[i][paths[i].length - 1];
    if (Math.hypot(balls[i].x - last.x, balls[i].y - last.y) > 0.05) paths[i].push({ x: balls[i].x, y: balls[i].y });
  }
  const cue = balls[0];
  return {
    cueStops,
    cueDirection,
    cuePath: paths[0],
    ballPaths: paths.slice(1),
    samples,
    scratched: cue.pocket != null,
    scratchPocketIndex: cue.pocket,
    pocketed: balls.map((b) => b.pocket),
    substeps,
    subdivided,
  };
}

const TABLE_CODE = { "7ft": 0, "8ft": 1, "9ft": 2 };
const CODE_TABLE = ["7ft", "8ft", "9ft"];
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function putI16(out, n) {
  let v = Math.max(-32768, Math.min(32767, Math.round(n)));
  if (v < 0) v += 65536;
  out.push((v >> 8) & 255, v & 255);
}

function getI16(bytes, i) {
  let v = (bytes[i] << 8) | bytes[i + 1];
  if (v & 0x8000) v -= 65536;
  return v;
}

function normDeg(rad) {
  let d = (rad * 180) / Math.PI;
  d = ((((d + 180) % 360) + 360) % 360) - 180;
  return d;
}

function encodeBytes(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out += ALPHA[(n >> 18) & 63] + ALPHA[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += ALPHA[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += ALPHA[n & 63];
  }
  return out;
}

function decodeBytes(text) {
  const clean = String(text || "").replace(/[^A-Za-z0-9_-]/g, "");
  const map = new Map();
  for (let i = 0; i < ALPHA.length; i++) map.set(ALPHA[i], i);
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = map.get(clean[i]);
    const c1 = map.get(clean[i + 1]);
    if (c0 == null || c1 == null) return null;
    const c2 = i + 2 < clean.length ? map.get(clean[i + 2]) : null;
    const c3 = i + 3 < clean.length ? map.get(clean[i + 3]) : null;
    const n = (c0 << 18) | (c1 << 12) | ((c2 == null ? 0 : c2) << 6) | (c3 == null ? 0 : c3);
    bytes.push((n >> 16) & 255);
    if (c2 != null) bytes.push((n >> 8) & 255);
    if (c3 != null) bytes.push(n & 255);
  }
  return bytes;
}

/** Compact URL-safe shot: table, balls, aim, spin, speed, target pocket. */
export function encodeShotState(state) {
  const table = TABLE_CODE[state.table] ?? 2;
  const balls = [state.cue, ...(state.balls || [])].slice(0, 16);
  const out = [1, table, balls.length];
  for (const b of balls) {
    putI16(out, b.x * 100);
    putI16(out, b.y * 100);
  }
  putI16(out, normDeg(Number(state.aim) || 0) * 10);
  out.push(clamp(Math.round(clamp(Number(state.spin) || 0, -1, 1) * 100), -100, 100) + 128);
  const speed = clamp(Math.round(Number(state.speed) || 0), 0, 65535);
  out.push((speed >> 8) & 255, speed & 255);
  const pocket = state.pocket == null || state.pocket < 0 || state.pocket > 5 ? 255 : state.pocket;
  out.push(pocket);
  return encodeBytes(out);
}

export function decodeShotState(text) {
  const bytes = decodeBytes(text);
  if (!bytes || bytes.length < 8 || bytes[0] !== 1) return null;
  const table = CODE_TABLE[bytes[1]];
  if (!table) return null;
  const count = bytes[2];
  if (count < 1 || count > 16) return null;
  let i = 3;
  if (bytes.length < i + count * 4 + 6) return null;
  const pts = [];
  for (let n = 0; n < count; n++) {
    pts.push({ x: getI16(bytes, i) / 100, y: getI16(bytes, i + 2) / 100 });
    i += 4;
  }
  const deg = getI16(bytes, i) / 10;
  i += 2;
  const spin = (bytes[i] - 128) / 100;
  i += 1;
  const speed = (bytes[i] << 8) | bytes[i + 1];
  i += 2;
  const pocketByte = bytes[i];
  return {
    table,
    cue: pts[0],
    balls: pts.slice(1),
    aim: (deg * Math.PI) / 180,
    spin: clamp(spin, -1, 1),
    speed,
    pocket: pocketByte === 255 ? null : pocketByte,
  };
}

/** Same layout for everyone on a given UTC date. */
export function dailyPuzzle(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  let seed = (y * 10000 + m * 100 + d) >>> 0;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const names = ["7ft", "8ft", "9ft"];
  const tableName = names[Math.floor(rand() * names.length)];
  const table = TABLE_PRESETS[tableName];
  const pocket = Math.floor(rand() * 6);
  const mouth = pocketMouth(table, pocket);
  const margin = 7;
  let ball = { x: table.w / 2, y: table.h / 2 };
  for (let k = 0; k < 12; k++) {
    ball = {
      x: margin + rand() * (table.w - margin * 2),
      y: margin + rand() * (table.h - margin * 2),
    };
    if (Math.hypot(ball.x - mouth.x, ball.y - mouth.y) > 14) break;
  }
  const nx = mouth.x - ball.x;
  const ny = mouth.y - ball.y;
  const nl = Math.hypot(nx, ny) || 1;
  const n = { x: nx / nl, y: ny / nl };
  const back = 10 + rand() * 16;
  const cut = (rand() * 2 - 1) * 8;
  const cue = {
    x: clamp(ball.x - n.x * back + -n.y * cut, 3, table.w - 3),
    y: clamp(ball.y - n.y * back + n.x * cut, 3, table.h - 3),
  };
  const ghost = ghostPoint(ball, mouth);
  const aim = Math.atan2(ghost.y - cue.y, ghost.x - cue.x);
  const spins = [-1, 0, 0, 1];
  const speeds = [SPEED_PRESETS.soft, SPEED_PRESETS.medium, SPEED_PRESETS.firm];
  return {
    table: tableName,
    cue,
    balls: [ball],
    aim,
    spin: spins[Math.floor(rand() * spins.length)],
    speed: speeds[Math.floor(rand() * speeds.length)],
    pocket,
    date: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
  };
}
