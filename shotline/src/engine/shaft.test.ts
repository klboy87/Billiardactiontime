import { describe, expect, it } from "vitest";
import { BALL_RADIUS_IN } from "./table.ts";
import { contactPoint, shaftTip } from "./shaft.ts";
import { dist } from "./vec.ts";

describe("shaft aiming", () => {
  it("puts the contact point one radius behind the object ball, on the pocket line", () => {
    const object = { x: 20, y: 30 };
    const aim = { x: 20, y: 80 };
    const cp = contactPoint(object, aim);
    expect(cp.x).toBeCloseTo(20, 6);
    expect(cp.y).toBeCloseTo(30 - BALL_RADIUS_IN, 6);
    expect(dist(cp, object)).toBeCloseTo(BALL_RADIUS_IN, 6);
  });

  it("names the shaft edge from the cut", () => {
    expect(shaftTip(4, "straight").text).toBe("Center of shaft on ball center");
    expect(shaftTip(8, "left").text).toBe("Center of shaft on ball center");
    expect(shaftTip(30, "left")).toEqual({
      text: "Left edge of shaft on contact point",
      note: "Inside english flips edge",
    });
    expect(shaftTip(45, "right").text).toBe("Right edge of shaft on contact point");
    expect(shaftTip(75, "left").text).toBe("Thin cut (>70°): outside shaft-edge range, use ghost ball");
  });
});
