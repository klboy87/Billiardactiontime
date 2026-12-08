import { describe, expect, it } from "vitest";
import { chooseLabelSpot } from "./labels.ts";

describe("label placement", () => {
  it("keeps the label box off a ball that sits on the anchor", () => {
    const anchor = { x: 180, y: 220 };
    const ball = { x: 190, y: 210 };
    const spot = chooseLabelSpot(anchor, [ball, { x: 40, y: 40 }], 393, 500);
    const boxW = 168;
    const boxH = 54;
    const overlaps =
      ball.x >= spot.x && ball.x <= spot.x + boxW && ball.y >= spot.y && ball.y <= spot.y + boxH;
    expect(overlaps).toBe(false);
    expect(spot.x).toBeGreaterThanOrEqual(8);
    expect(spot.y).toBeGreaterThanOrEqual(60);
    expect(spot.x + boxW).toBeLessThanOrEqual(393);
  });
});
