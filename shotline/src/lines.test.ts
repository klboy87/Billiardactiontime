import { describe, expect, it } from "vitest";
import { easeAmount, easePoints } from "./lines.ts";

describe("line easing", () => {
  it("moves part of the way in one frame and snaps when the path changes shape", () => {
    const from = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    const to = [{ x: 0, y: 0 }, { x: 10, y: 10 }];
    const mid = easePoints(from, to, 0.5);
    expect(mid[1].y).toBeCloseTo(5, 5);
    expect(mid[0]).toEqual({ x: 0, y: 0 });

    const snapped = easePoints(from, [{ x: 1, y: 1 }], 0.5);
    expect(snapped).toEqual([{ x: 1, y: 1 }]);
  });

  it("stays between 0 and 1 and is larger for a longer frame", () => {
    const small = easeAmount(8);
    const larger = easeAmount(32);
    expect(small).toBeGreaterThan(0);
    expect(larger).toBeGreaterThan(small);
    expect(larger).toBeLessThan(1);
    expect(easeAmount(10_000)).toBeCloseTo(easeAmount(48), 5);
  });
});
