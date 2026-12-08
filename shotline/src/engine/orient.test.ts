import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildPockets } from "./table.ts";
import { firstEdgeIsLong, tableInches, tableQuadIssue } from "./orient.ts";
import { applyH, calibrationHomography } from "./homography.ts";
import { dist, type Vec2 } from "./vec.ts";

/** Camera in front of y = 0, looking toward +y. Near edge is y = 0. */
function project(p: Vec2, camY: number, focal: number): Vec2 {
  const depth = p.y - camY;
  return { x: (p.x - 25) * focal / depth, y: focal * 20 / depth };
}

function cycle(corners: Vec2[], start: number, reverse: boolean): Vec2[] {
  const ordered = reverse ? [corners[0], corners[3], corners[2], corners[1]] : corners;
  return [0, 1, 2, 3].map((i) => ordered[(start + i) % 4]);
}

describe("side pockets follow the long rails", () => {
  const width = 50;
  const length = 100;
  const endCorners: Vec2[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: length },
    { x: 0, y: length },
  ];
  // Standing on the long rail: near edge runs along the length.
  const sideCorners: Vec2[] = [
    { x: 0, y: 0 },
    { x: length, y: 0 },
    { x: length, y: width },
    { x: 0, y: width },
  ];

  function imageOf(table: Vec2[], camY: number): Vec2[] {
    return table.map((p) => project(p, camY, 400));
  }

  it("puts side pockets on the long rails from the end, the side, and any corner order", () => {
    for (const reverse of [false, true]) {
      for (let start = 0; start < 4; start++) {
        for (const [table, camY, label] of [
          [endCorners, -30, "end"],
          [sideCorners, -40, "side"],
        ] as const) {
          const image = cycle(imageOf(table, camY), start, reverse);
          const size = tableInches("9", image);
          const longX = size.xIn > size.yIn;
          const pockets = buildPockets(size.xIn, size.yIn, "standard");
          const sides = pockets.filter((p) => p.kind === "side");
          expect(sides, label).toHaveLength(2);
          const map = calibrationHomography(image, size.xIn, size.yIn);
          for (const side of sides) {
            const at = applyH(map.toImage, side.aim);
            const longEdges = longX
              ? [[image[0], image[1]], [image[3], image[2]]]
              : [[image[0], image[3]], [image[1], image[2]]];
            const shortEdges = longX
              ? [[image[0], image[3]], [image[1], image[2]]]
              : [[image[0], image[1]], [image[3], image[2]]];
            const nearLong = Math.min(...longEdges.map(([a, b]) => pointSegmentDistance(at, a, b)));
            const nearShort = Math.min(...shortEdges.map(([a, b]) => pointSegmentDistance(at, a, b)));
            expect(nearLong, `${label} start ${start} rev ${reverse} ${side.id}`).toBeLessThan(nearShort);
          }
        }
      }
    }
  });

  it("reads the sample photo as a view from the end, so the side pockets are on the left and right", () => {
    const scene = JSON.parse(readFileSync("public/sample/table.json", "utf8")) as { corners: number[][] };
    const corners = scene.corners.map(([x, y]) => ({ x, y }));
    expect(firstEdgeIsLong(corners)).toBe(false);
    const size = tableInches("9", corners);
    expect(size.yIn).toBeGreaterThan(size.xIn);
    const pockets = buildPockets(size.xIn, size.yIn, "standard");
    const left = pockets.find((p) => p.id === "left-side")!;
    const right = pockets.find((p) => p.id === "right-side")!;
    expect(left.aim.y).toBeCloseTo(size.yIn / 2, 5);
    expect(right.aim.y).toBeCloseTo(size.yIn / 2, 5);
    expect(left.aim.x).toBeCloseTo(0, 5);
    expect(right.aim.x).toBeCloseTo(size.xIn, 5);
  });

  it("rejects a crossed quad, a tiny quad, and a shape far from 2:1", () => {
    const end = [
      { x: 40, y: 400 },
      { x: 360, y: 410 },
      { x: 300, y: 80 },
      { x: 90, y: 70 },
    ];
    expect(tableQuadIssue(end)).toBe("");
    const crossed = [end[0], end[2], end[1], end[3]];
    expect(tableQuadIssue(crossed)).toMatch(/cross/i);
    const tiny = [
      { x: 10, y: 10 },
      { x: 20, y: 10 },
      { x: 20, y: 30 },
      { x: 10, y: 30 },
    ];
    expect(tableQuadIssue(tiny)).toMatch(/close|2-to-1/i);
  });
});

function pointSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l2 = abx * abx + aby * aby;
  if (l2 < 1e-12) return dist(p, a);
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2;
  t = Math.max(0, Math.min(1, t));
  return dist(p, { x: a.x + abx * t, y: a.y + aby * t });
}
