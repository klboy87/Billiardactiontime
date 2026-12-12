import { BALL_RADIUS_IN } from "./table.ts";
import { normalize, scale, sub, type Vec2 } from "./vec.ts";
import type { CutDirection } from "./shot.ts";

/** Contact point on the back of the object ball: one radius back from the pocket line. */
export function contactPoint(object: Vec2, pocketAim: Vec2): Vec2 {
  const toPocket = sub(pocketAim, object);
  const u = Math.hypot(toPocket.x, toPocket.y) < 1e-6 ? { x: 1, y: 0 } : normalize(toPocket);
  return sub(object, scale(u, BALL_RADIUS_IN));
}

export type ShaftTip = {
  text: string;
  note: string | null;
};

/** Japanese shaft-edge aim, from the cut angle and which way the object ball leaves. */
export function shaftTip(cutDeg: number, direction: CutDirection): ShaftTip {
  if (cutDeg < 10 || direction === "straight") {
    return { text: "Center of shaft on ball center", note: null };
  }
  if (cutDeg > 70) {
    return { text: "Thin cut (>70°): outside shaft-edge range, use ghost ball", note: null };
  }
  if (direction === "left") {
    return { text: "Left edge of shaft on contact point", note: "Inside english flips edge" };
  }
  return { text: "Right edge of shaft on contact point", note: "Inside english flips edge" };
}
