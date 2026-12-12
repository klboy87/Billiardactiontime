import { describe, expect, it } from "vitest";
import { applyH, computeHomography } from "./homography.ts";
import { BALL_RADIUS_IN } from "./table.ts";
import { projectedBallRadius } from "./rings.ts";

describe("perspective ball rings", () => {
  const src = [
    { x: 0, y: 0 },
    { x: 50, y: 0 },
    { x: 50, y: 100 },
    { x: 0, y: 100 },
  ];
  const dst = [
    { x: 80, y: 1300 },
    { x: 1000, y: 1280 },
    { x: 860, y: 240 },
    { x: 220, y: 260 },
  ];

  it("shrinks from the near rail to the far rail and matches a 2.25 in ball", () => {
    const toImage = computeHomography(src, dst);
    const near = { x: 25, y: 8 };
    const far = { x: 25, y: 92 };
    const nearR = projectedBallRadius(toImage, near);
    const farR = projectedBallRadius(toImage, far);
    expect(farR).toBeLessThan(nearR * 0.8);
    expect(nearR).toBeGreaterThan(farR);

    const span = (at: { x: number; y: number }, dx: number, dy: number) => {
      const a = applyH(toImage, { x: at.x - dx, y: at.y - dy });
      const b = applyH(toImage, { x: at.x + dx, y: at.y + dy });
      return Math.hypot(b.x - a.x, b.y - a.y) / 2;
    };
    const diameter = BALL_RADIUS_IN * 2;
    expect(diameter).toBeCloseTo(2.25, 5);
    const local = (span(near, BALL_RADIUS_IN, 0) + span(near, 0, BALL_RADIUS_IN)) / 2;
    expect(nearR).toBeCloseTo(local, 4);
    const farLocal = (span(far, BALL_RADIUS_IN, 0) + span(far, 0, BALL_RADIUS_IN)) / 2;
    expect(farR).toBeCloseTo(farLocal, 4);
    expect(farLocal).toBeLessThan(local);
  });
});
