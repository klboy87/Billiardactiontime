import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TABLE_PRESETS,
  applyRail,
  cueAfterContact,
  cushionContact,
  dailyPuzzle,
  decodeShotState,
  encodeShotState,
  firstRailHit,
  ghostPoint,
  objectTravel,
  resolveTable,
  rollPath,
  simulateShot,
  traceAim,
} from '../public/shot-engine.js';

function angleBetween(a, b) {
  const d = a.x * b.x + a.y * b.y;
  return Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI;
}

test('table presets are the playing surfaces, with a custom table', () => {
  assert.deepEqual(
    { w: TABLE_PRESETS['7ft'].w, h: TABLE_PRESETS['7ft'].h, ballR: TABLE_PRESETS['7ft'].ballR },
    { w: 78, h: 39, ballR: 1.125 },
  );
  assert.equal(TABLE_PRESETS['8ft'].w, 88);
  assert.equal(TABLE_PRESETS['8ft'].h, 44);
  assert.equal(TABLE_PRESETS['9ft'].w, 100);
  assert.equal(TABLE_PRESETS['9ft'].h, 50);
  assert.equal(TABLE_PRESETS['9ft'].cornerPocketR, 2.4);
  assert.equal(TABLE_PRESETS['9ft'].sidePocketR, 2.1);
  const custom = resolveTable({ w: 90, h: 45, ballR: 1.125, cornerPocketR: 2.2, sidePocketR: 2 });
  assert.equal(custom.w, 90);
  assert.equal(custom.cornerPocketR, 2.2);
  assert.equal(custom.sidePocketR, 2);
});

test('simulateShot cue direction matches traceAim for draw, stun, and follow', () => {
  const object = { x: 48, y: 27 };
  const cut = 28 * Math.PI / 180;
  const normal = { x: Math.cos(cut), y: Math.sin(cut) };
  const ghost = { x: object.x - normal.x * 2.25, y: object.y - normal.y * 2.25 };
  const cue = { x: ghost.x - 16, y: ghost.y };
  const aim = Math.atan2(ghost.y - cue.y, ghost.x - cue.x);
  for (const spin of [-1, 0, 1]) {
    const traced = traceAim({ table: '9ft', cue, balls: [object], aim, spin, speed: 90, throwDeg: 0 });
    const sim = simulateShot({ table: '9ft', cue, balls: [object], aim, spin, speed: 90, throwDeg: 0, dt: 1 / 120, maxTime: 1 });
    assert.equal(sim.cueStops, traced.cueStops, `stops spin ${spin}`);
    if (traced.cueStops) {
      assert.equal(traced.cueDirection, null);
      assert.equal(sim.cueDirection, null);
      assert.notDeepEqual(traced.cueDirection, { x: 0, y: 0 });
    } else {
      assert.ok(traced.cueDirection);
      assert.ok(sim.cueDirection);
      assert.ok(angleBetween(sim.cueDirection, traced.cueDirection) < 0.5, `spin ${spin} diverged`);
    }
  }

  const straightCue = { x: 20, y: 25 };
  const straightObj = { x: 36, y: 25 };
  const straight = traceAim({ table: '9ft', cue: straightCue, balls: [straightObj], aim: 0, spin: 0, speed: 80 });
  const straightSim = simulateShot({ table: '9ft', cue: straightCue, balls: [straightObj], aim: 0, spin: 0, speed: 80, maxTime: 0.6 });
  assert.equal(straight.cueStops, true);
  assert.equal(straightSim.cueStops, true);
  assert.equal(straight.cueDirection, null);
  assert.equal(straightSim.cueDirection, null);
  const follow = cueAfterContact({ x: 1, y: 0 }, { x: 1, y: 0 }, 1, 80);
  const draw = cueAfterContact({ x: 1, y: 0 }, { x: 1, y: 0 }, -1, 80);
  assert.ok(follow.direction.x > 0.99);
  assert.ok(draw.direction.x < -0.99);
});

test('a ball on the cushion is not caught in a t = 0 rail loop', () => {
  const table = TABLE_PRESETS['9ft'];
  assert.equal(firstRailHit({ x: 40, y: table.ballR }, { x: 8, y: -4 }, table), null);
  const hit = firstRailHit({ x: 40, y: 12 }, { x: 0, y: -30 }, table);
  assert.ok(hit);
  assert.ok(hit.t > 1e-6);
  const next = applyRail({ x: 40, y: 12 }, { x: 0, y: -30 }, hit, 0);
  assert.ok(Math.abs(next.p.y - (hit.point.y + 1e-5)) < 1e-9);
  const again = firstRailHit(next.p, next.v, table);
  assert.ok(!again || again.t > 1e-4);
  const rolled = rollPath({ x: 40, y: table.ballR }, { x: 1, y: -0.001 }, '9ft', { maxDist: 30 });
  assert.ok(rolled.points.length >= 2);
  assert.ok(rolled.points.at(-1).x > 40);
});

test('side pockets are recessed: a rail-parallel roll is not sucked in, a shot into the pocket drops', () => {
  const y = TABLE_PRESETS['9ft'].ballR + 0.05;
  const past = rollPath({ x: 28, y }, { x: 1, y: 0 }, '9ft', { maxDist: 44 });
  assert.equal(past.pocketIndex, null);
  assert.ok(past.points.at(-1).x > 60);
  assert.ok(past.points.every(p => p.y > 0.4));

  const simPast = simulateShot({
    table: '9ft',
    cue: { x: 28, y },
    balls: [],
    aim: 0,
    spin: 0,
    speed: 40,
    maxTime: 1.2,
  });
  assert.equal(simPast.scratched, false);
  assert.ok(simPast.cuePath.some(p => p.x > 55));

  const drop = rollPath({ x: 50, y: 25 }, { x: 0, y: -1 }, '9ft', { maxDist: 40 });
  assert.equal(drop.pocketIndex, 4);
  assert.ok(drop.points.at(-1).y <= 0.05);
  assert.equal(drop.points.length, 2);

  const simDrop = simulateShot({
    table: '9ft',
    cue: { x: 50, y: 25 },
    balls: [],
    aim: -Math.PI / 2,
    spin: 0,
    speed: 70,
    maxTime: 1.5,
  });
  assert.equal(simDrop.scratched, true);
  assert.equal(simDrop.scratchPocketIndex, 4);
});

test('a 440 in/s break does not tunnel and keeps the contact angle', () => {
  const object = { x: 22, y: 26.15 };
  const cue = { x: 10, y: 25 };
  const aim = 0;
  const traced = traceAim({ table: '9ft', cue, balls: [object], aim, spin: 0, speed: 440 });
  const sim = simulateShot({
    table: '9ft',
    cue,
    balls: [object],
    aim,
    spin: 0,
    speed: 440,
    dt: 1 / 30,
    maxTime: 0.2,
  });
  assert.equal(sim.subdivided, true);
  assert.ok(sim.substeps > 4);
  const early = sim.ballPaths[0].find(p => Math.hypot(p.x - object.x, p.y - object.y) > 0.8);
  assert.ok(early, 'object ball was not struck');
  assert.ok(sim.cueDirection && traced.cueDirection);
  assert.ok(angleBetween(sim.cueDirection, traced.cueDirection) < 1);
  const objDir = { x: early.x - object.x, y: early.y - object.y };
  const objUnit = { x: objDir.x / Math.hypot(objDir.x, objDir.y), y: objDir.y / Math.hypot(objDir.x, objDir.y) };
  assert.ok(traced.normal);
  assert.ok(angleBetween(objUnit, traced.normal) < 2);
});

test('traceAim drops into a pocket before bouncing, and traces the object ball', () => {
  const scratch = traceAim({ table: '9ft', cue: { x: 50, y: 30 }, balls: [], aim: -Math.PI / 2, speed: 100 });
  assert.equal(scratch.scratched, true);
  assert.equal(scratch.scratchPocketIndex, 4);
  assert.ok(scratch.cuePath.at(-1).y <= 0.05);

  const object = { x: 70, y: 36 };
  const mouth = { x: 99.15, y: 49.15 };
  const ghost = ghostPoint(object, mouth);
  const n = { x: mouth.x - object.x, y: mouth.y - object.y };
  const nl = Math.hypot(n.x, n.y);
  const cue = { x: ghost.x - (n.x / nl) * 12, y: ghost.y - (n.y / nl) * 12 };
  const aim = Math.atan2(ghost.y - cue.y, ghost.x - cue.x);
  const made = traceAim({ table: '9ft', cue, balls: [object], aim, spin: 0.4, speed: 90 });
  assert.equal(made.objectPocketed, true);
  assert.equal(made.objectPocketIndex, 3);
  assert.ok(made.objectPath.length >= 2);
  assert.ok(made.ghost);

  const blocked = traceAim({
    table: '9ft',
    cue: { x: 18, y: 25 },
    balls: [{ x: 36, y: 25 }, { x: 52, y: 25 }],
    objectIndex: 0,
    aim: 0,
    spin: 0,
    speed: 80,
  });
  assert.equal(blocked.objectBlockedBy, 1);
  assert.equal(blocked.objectPocketed, false);

  const straight = objectTravel({ x: 1, y: 0 }, { x: 1, y: 0 }, 2);
  assert.ok(Math.abs(straight.y) < 1e-6);
  const thrown = objectTravel({ x: 1, y: 0 }, { x: Math.cos(0.5), y: Math.sin(0.5) }, 2);
  const plain = objectTravel({ x: 1, y: 0 }, { x: Math.cos(0.5), y: Math.sin(0.5) }, 0);
  assert.ok(thrown.y > plain.y);
});

test('shot state round-trips through a URL and the daily puzzle is stable for a UTC date', () => {
  const state = {
    table: '8ft',
    cue: { x: 22.25, y: 14.5 },
    balls: [{ x: 48.1, y: 30 }, { x: 60, y: 12.25 }],
    aim: -0.85,
    spin: -0.4,
    speed: 130,
    pocket: 3,
  };
  const encoded = encodeShotState(state);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  assert.equal(encoded.includes('+'), false);
  assert.equal(encoded.includes('/'), false);
  const back = decodeShotState(encoded);
  assert.equal(back.table, '8ft');
  assert.ok(Math.abs(back.cue.x - 22.25) < 0.02);
  assert.ok(Math.abs(back.balls[1].y - 12.25) < 0.02);
  assert.ok(Math.abs(back.aim - state.aim) < 0.002);
  assert.ok(Math.abs(back.spin - state.spin) < 0.02);
  assert.equal(back.speed, 130);
  assert.equal(back.pocket, 3);
  assert.equal(decodeShotState('@@@'), null);

  const day = new Date(Date.UTC(2026, 11, 12));
  const a = dailyPuzzle(day);
  const b = dailyPuzzle(day);
  assert.deepEqual(a, b);
  const other = dailyPuzzle(new Date(Date.UTC(2026, 11, 13)));
  assert.notEqual(encodeShotState(a), encodeShotState(other));
  const loaded = decodeShotState(encodeShotState(a));
  assert.equal(loaded.table, a.table);
  assert.equal(loaded.balls.length, 1);
  assert.equal(loaded.pocket, a.pocket);
});

test('every rail bounce exports the ball center and the cushion contact', () => {
  const table = TABLE_PRESETS['9ft'];
  const { w, h, ballR } = table;
  const shots = [
    { origin: { x: 40, y: 20 }, dir: { x: -1, y: 0.12 }, edge: 'left', axis: 'x', cushion: 0, center: ballR },
    { origin: { x: 40, y: 18 }, dir: { x: 1, y: 0.08 }, edge: 'right', axis: 'x', cushion: w, center: w - ballR },
    { origin: { x: 30, y: 24 }, dir: { x: 0.04, y: -1 }, edge: 'bottom', axis: 'y', cushion: 0, center: ballR },
    { origin: { x: 28, y: 22 }, dir: { x: -0.06, y: 1 }, edge: 'top', axis: 'y', cushion: h, center: h - ballR },
  ];
  for (const shot of shots) {
    const hit = firstRailHit(shot.origin, shot.dir, table);
    assert.ok(hit, shot.edge);
    assert.equal(hit.edge, shot.edge);
    const along = shot.axis === 'x' ? 'y' : 'x';
    assert.equal(hit.cushionContact[shot.axis], shot.cushion);
    assert.ok(Math.abs(hit.center[shot.axis] - shot.center) < 1e-9, shot.edge);
    assert.equal(hit.center[along], hit.cushionContact[along]);
    assert.ok(Math.abs(Math.hypot(hit.center.x - hit.cushionContact.x, hit.center.y - hit.cushionContact.y) - ballR) < 1e-9);
    assert.deepEqual(cushionContact(hit.center, shot.edge, table), hit.cushionContact);
  }

  const rolled = rollPath({ x: 22, y: 16 }, { x: 1, y: 0.35 }, table, { maxDist: 220 });
  assert.ok(rolled.bounces.length >= 2);
  for (const bounce of rolled.bounces) {
    const gap = Math.hypot(bounce.center.x - bounce.cushionContact.x, bounce.center.y - bounce.cushionContact.y);
    assert.ok(Math.abs(gap - ballR) < 1e-6, bounce.edge);
    const onNose =
      bounce.cushionContact.x === 0 ||
      bounce.cushionContact.x === w ||
      bounce.cushionContact.y === 0 ||
      bounce.cushionContact.y === h;
    assert.equal(onNose, true, bounce.edge);
    if (bounce.edge === 'left' || bounce.edge === 'right') {
      assert.equal(bounce.center.y, bounce.cushionContact.y);
    } else {
      assert.equal(bounce.center.x, bounce.cushionContact.x);
    }
  }
});
