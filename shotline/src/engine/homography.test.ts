import { describe, expect, it } from "vitest";
import { applyH, computeHomography, isConvexQuad, pointInQuad } from "./homography.ts";

describe("homography", () => {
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

  it("maps the four calibration corners and round-trips an interior point", () => {
    const H = computeHomography(src, dst);
    const back = computeHomography(dst, src);
    for (let i = 0; i < 4; i++) {
      const p = applyH(H, src[i]);
      expect(p.x).toBeCloseTo(dst[i].x, 2);
      expect(p.y).toBeCloseTo(dst[i].y, 2);
    }
    const mid = { x: 25, y: 40 };
    const round = applyH(back, applyH(H, mid));
    expect(round.x).toBeCloseTo(mid.x, 2);
    expect(round.y).toBeCloseTo(mid.y, 2);
  });

  it("accepts a convex quad and rejects a bowtie", () => {
    expect(isConvexQuad(dst)).toBe(true);
    expect(
      isConvexQuad([
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
        { x: 10, y: 0 },
      ]),
    ).toBe(false);
    expect(pointInQuad({ x: 500, y: 700 }, dst)).toBe(true);
    expect(pointInQuad({ x: 10, y: 10 }, dst)).toBe(false);
  });
});
