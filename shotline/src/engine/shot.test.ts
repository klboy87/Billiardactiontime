import { describe, expect, it } from "vitest";
import { dot, len, normalize, sub } from "./vec.ts";
import { buildPockets, BALL_DIAMETER_IN, BALL_RADIUS_IN, NOSE_FROM_POCKET_IN } from "./table.ts";
import {
  ballFraction,
  compensatedAim,
  cutInfo,
  departureDirection,
  fractionLabel,
  ghostBall,
  rayHitsWindow,
  solveShot,
  stunDeparture,
  traceCuePath,
  type ShotInput,
} from "./shot.ts";

const pockets = buildPockets(50, 100, "standard");
const left = pockets.find((p) => p.id === "left-side")!;
const nearLeft = pockets.find((p) => p.id === "near-left")!;

function base(over: Partial<ShotInput> & Pick<ShotInput, "cue" | "object" | "pocket">): ShotInput {
  return {
    extras: [],
    xIn: 50,
    yIn: 100,
    pockets,
    speed: "medium",
    spin: { x: 0, y: 0 },
    throwOn: false,
    ...over,
  };
}

describe("ghost ball", () => {
  it("sits one diameter behind the object ball, on the pocket line", () => {
    const object = { x: 10, y: 5 };
    const aim = { x: 10, y: 15 };
    const ghost = ghostBall(object, aim);
    expect(ghost.x).toBeCloseTo(10, 8);
    expect(ghost.y).toBeCloseTo(5 - BALL_DIAMETER_IN, 8);
    expect(len(sub(object, ghost))).toBeCloseTo(BALL_DIAMETER_IN, 8);
    const colinear = Math.abs(
      (object.x - ghost.x) * (aim.y - object.y) - (object.y - ghost.y) * (aim.x - object.x),
    );
    expect(colinear).toBeLessThan(1e-8);
    expect(dot(sub(aim, object), sub(object, ghost))).toBeGreaterThan(0);
  });
});

describe("cut angle and ball fraction", () => {
  it("is a full-ball stop when the cue, ghost, and pocket line up", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const info = cutInfo({ x: -10, y: 0 }, object, aim);
    expect(info.degrees).toBeCloseTo(0, 6);
    expect(info.direction).toBe("straight");
    expect(info.fractionLabel).toBe("full");
    expect(stunDeparture(info.v, info.u)).toBeNull();
  });

  it("measures a constructed 30° half-ball cut, to the right and to the left", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const ghost = ghostBall(object, aim);
    const theta = (30 * Math.PI) / 180;
    const distance = 12;
    const rightCue = {
      x: ghost.x - Math.cos(theta) * distance,
      y: ghost.y - Math.sin(theta) * distance,
    };
    const right = cutInfo(rightCue, object, aim);
    expect(right.degrees).toBeCloseTo(30, 5);
    expect(right.direction).toBe("right");
    expect(right.fraction).toBeCloseTo(0.5, 5);
    expect(right.fractionLabel).toBe("½");

    const leftCue = {
      x: ghost.x - Math.cos(theta) * distance,
      y: ghost.y + Math.sin(theta) * distance,
    };
    const left = cutInfo(leftCue, object, aim);
    expect(left.degrees).toBeCloseTo(30, 5);
    expect(left.direction).toBe("left");
  });

  it("labels the canonical fractions", () => {
    expect(fractionLabel(ballFraction(0))).toBe("full");
    expect(fractionLabel(ballFraction(Math.asin(0.25) * (180 / Math.PI)))).toBe("¾");
    expect(fractionLabel(ballFraction(30))).toBe("½");
    expect(fractionLabel(ballFraction(Math.asin(0.75) * (180 / Math.PI)))).toBe("¼");
    expect(fractionLabel(ballFraction(70))).toBe("thin");
  });
});

describe("tangent line", () => {
  it("leaves on the 90° tangent, on the incoming side", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const ghost = ghostBall(object, aim);
    const theta = (30 * Math.PI) / 180;
    const cue = {
      x: ghost.x - Math.cos(theta) * 12,
      y: ghost.y - Math.sin(theta) * 12,
    };
    const info = cutInfo(cue, object, aim);
    const tangent = stunDeparture(info.v, info.u);
    expect(tangent).not.toBeNull();
    expect(Math.abs(dot(tangent!, info.u))).toBeLessThan(1e-9);
    expect(dot(tangent!, info.v)).toBeCloseTo(Math.sin(theta), 6);
  });

  it("follows forward and draws backward on a straight hit, and soft spin bends more than hard", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const info = cutInfo({ x: -10, y: 0 }, object, aim);
    const follow = departureDirection(info.v, info.u, 1, 0, "medium")!;
    const draw = departureDirection(info.v, info.u, -1, 0, "medium")!;
    expect(dot(follow, info.u)).toBeGreaterThan(0.95);
    expect(dot(draw, info.u)).toBeLessThan(-0.95);

    const ghost = ghostBall(object, aim);
    const theta = (30 * Math.PI) / 180;
    const cut = cutInfo(
      { x: ghost.x - Math.cos(theta) * 12, y: ghost.y - Math.sin(theta) * 12 },
      object,
      aim,
    );
    const soft = departureDirection(cut.v, cut.u, 1, 0, "soft")!;
    const hard = departureDirection(cut.v, cut.u, 1, 0, "hard")!;
    const stun = stunDeparture(cut.v, cut.u)!;
    expect(Math.abs(dot(stun, cut.u))).toBeLessThan(1e-9);
    expect(dot(soft, cut.u)).toBeGreaterThan(dot(hard, cut.u));
    expect(dot(hard, cut.u)).toBeGreaterThan(0.05);
  });

  it("keeps throw compensation one diameter away and off the pure ghost", () => {
    const object = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const ghost = ghostBall(object, aim);
    const theta = (30 * Math.PI) / 180;
    const cue = {
      x: ghost.x - Math.cos(theta) * 12,
      y: ghost.y - Math.sin(theta) * 12,
    };
    const shifted = compensatedAim(cue, object, aim);
    const thrownGhost = ghostBall(object, shifted);
    expect(len(sub(thrownGhost, object))).toBeCloseTo(BALL_DIAMETER_IN, 6);
    expect(len(sub(thrownGhost, ghost))).toBeGreaterThan(0.05);
  });
});

describe("pockets, scratches, and blocks", () => {
  it("sends a centered ray through a side-pocket window", () => {
    expect(rayHitsWindow({ x: 20, y: 50 }, { x: -1, y: 0 }, left.jawA, left.jawB, 1.125)).toBe(true);
    expect(rayHitsWindow({ x: 20, y: 80 }, { x: -1, y: 0 }, left.jawA, left.jawB, 1.125)).toBe(false);
  });

  it("scratches in a side pocket and a corner, and bounces off open cushion", () => {
    const side = traceCuePath({ x: 25, y: 50 }, { x: -1, y: 0 }, 40, 50, 100, pockets, [], 0);
    expect(side.scratches).toBe(true);
    expect(side.scratchPocketId).toBe("left-side");

    const corner = traceCuePath(
      { x: 20, y: 20 },
      normalize({ x: -1, y: -1 }),
      50,
      50,
      100,
      pockets,
      [],
      0,
    );
    expect(corner.scratches).toBe(true);
    expect(corner.scratchPocketId).toBe("near-left");

    const bounce = traceCuePath({ x: 25, y: 40 }, { x: 0, y: -1 }, 80, 50, 100, pockets, [], 0);
    expect(bounce.scratches).toBe(false);
    expect(bounce.points.length).toBeGreaterThanOrEqual(3);
    expect(Math.min(...bounce.points.map((p) => p.y))).toBeCloseTo(NOSE_FROM_POCKET_IN + BALL_RADIUS_IN, 2);
    expect(bounce.points[bounce.points.length - 1].y).toBeGreaterThan(10);
  });

  it("calls a straight-in shot makeable, and a ball on the aim line blocks it", () => {
    const open = solveShot(
      base({
        cue: { x: 28, y: 50 },
        object: { x: 12, y: 50 },
        pocket: left,
      }),
    );
    expect(open.enters).toBe(true);
    expect(open.makeable).toBe(true);
    expect(open.cutDeg).toBeLessThan(1);
    expect(open.toleranceDeg).toBeGreaterThan(0.3);
    expect(open.stopsAtContact).toBe(true);
    expect(open.cueDistanceIn).toBeLessThan(0.5);

    const blocked = solveShot(
      base({
        cue: { x: 36, y: 50 },
        object: { x: 16, y: 50 },
        extras: [{ x: 28, y: 50 }],
        pocket: left,
      }),
    );
    expect(blocked.blocked?.phase).toBe("aim");
    expect(blocked.makeable).toBe(false);
  });

  it("gives a close straight shot more aim tolerance than a long one", () => {
    const easy = solveShot(base({ cue: { x: 18, y: 50 }, object: { x: 8, y: 50 }, pocket: left }));
    const hard = solveShot(base({ cue: { x: 47, y: 50 }, object: { x: 36, y: 50 }, pocket: left }));
    expect(easy.makeable).toBe(true);
    expect(hard.makeable).toBe(true);
    expect(easy.toleranceDeg).toBeGreaterThan(hard.toleranceDeg);
    expect(easy.toleranceDeg).toBeGreaterThan(0.4);
  });

  it("runs the cue ball forward on follow and back into a scratch when the pocket is in front", () => {
    const follow = solveShot(
      base({
        cue: { x: 47, y: 50 },
        object: { x: 40, y: 50 },
        pocket: left,
        spin: { x: 0, y: 1 },
        speed: "firm",
      }),
    );
    expect(follow.stopsAtContact).toBe(false);
    expect(follow.cueDistanceIn).toBeGreaterThan(20);
    expect(follow.scratches).toBe(true);
    expect(follow.scratchPocketId).toBe("left-side");
  });

  it("still treats the near corner as a pocket from a diagonal", () => {
    const shot = solveShot(
      base({
        cue: { x: 24, y: 28 },
        object: { x: 12, y: 14 },
        pocket: nearLeft,
      }),
    );
    expect(shot.enters).toBe(true);
    expect(shot.cutDeg).toBeLessThan(8);
  });
});
