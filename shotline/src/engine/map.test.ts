import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyH, calibrationHomography } from "./homography.ts";
import { pocketMap } from "./map.ts";
import { tableInches } from "./orient.ts";
import { buildPockets } from "./table.ts";
import { dist, type Vec2 } from "./vec.ts";

/** Camera in front of y = 0, looking toward +y. Near edge is y = 0. */
function project(p: Vec2, camY: number, focal: number): Vec2 {
  const depth = p.y - camY;
  return { x: ((p.x - 25) * focal) / depth, y: (focal * 20) / depth };
}

function cycle(corners: Vec2[], start: number, reverse: boolean): Vec2[] {
  const ordered = reverse ? [corners[0], corners[3], corners[2], corners[1]] : corners;
  return [0, 1, 2, 3].map((i) => ordered[(start + i) % 4]);
}

describe("mini map follows the camera", () => {
  const width = 50;
  const length = 100;
  const endCorners: Vec2[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: length },
    { x: 0, y: length },
  ];
  const sideCorners: Vec2[] = [
    { x: 0, y: 0 },
    { x: length, y: 0 },
    { x: length, y: width },
    { x: 0, y: width },
  ];

  it("puts each corner dot on the image corner for every tap order", () => {
    const cornerIds = ["near-left", "near-right", "far-right", "far-left"];
    for (const reverse of [false, true]) {
      for (let start = 0; start < 4; start++) {
        for (const [table, camY] of [
          [endCorners, -30],
          [sideCorners, -40],
        ] as const) {
          const image = cycle(
            table.map((point) => project(point, camY, 400)),
            start,
            reverse,
          );
          const size = tableInches("9", image);
          const homography = calibrationHomography(image, size.xIn, size.yIn);
          const pockets = buildPockets(size.xIn, size.yIn, "standard");
          const diagram = pocketMap(
            image,
            pockets.map((pocket) => ({
              id: pocket.id,
              name: pocket.name,
              at: applyH(homography.toImage, pocket.aim),
            })),
          );
          expect(diagram).not.toBeNull();
          expect(diagram!.dots.map((dot) => dot.id).sort()).toEqual(pockets.map((pocket) => pocket.id).sort());
          for (let i = 0; i < 4; i++) {
            const dot = diagram!.dots.find((item) => item.id === cornerIds[i])!;
            let nearest = 0;
            let best = Infinity;
            diagram!.quad.forEach((corner, index) => {
              const gap = dist(dot, corner);
              if (gap < best) {
                best = gap;
                nearest = index;
              }
            });
            expect(nearest, `start ${start} rev ${reverse} ${cornerIds[i]}`).toBe(i);
          }
          const longX = size.xIn > size.yIn;
          const side = diagram!.dots.find((dot) => dot.id === (longX ? "near-side" : "left-side"))!;
          const edgeA = longX ? [diagram!.quad[0], diagram!.quad[1]] : [diagram!.quad[0], diagram!.quad[3]];
          const edgeB = longX ? [diagram!.quad[3], diagram!.quad[2]] : [diagram!.quad[1], diagram!.quad[2]];
          expect(pointSegmentDistance(side, edgeA[0], edgeA[1])).toBeLessThan(pointSegmentDistance(side, edgeB[0], edgeB[1]));
        }
      }
    }
  });

  it("draws the sample photo's map taller than it is wide, with near-left at the bottom", () => {
    const scene = JSON.parse(readFileSync("public/sample/table.json", "utf8")) as { corners: number[][] };
    const corners = scene.corners.map(([x, y]) => ({ x, y }));
    const size = tableInches("9", corners);
    const homography = calibrationHomography(corners, size.xIn, size.yIn);
    const pockets = buildPockets(size.xIn, size.yIn, "standard");
    const diagram = pocketMap(
      corners,
      pockets.map((pocket) => ({ id: pocket.id, name: pocket.name, at: applyH(homography.toImage, pocket.aim) })),
    )!;
    expect(diagram.aspect).toBeLessThan(1);
    const nearLeft = diagram.dots.find((dot) => dot.id === "near-left")!;
    const farLeft = diagram.dots.find((dot) => dot.id === "far-left")!;
    expect(nearLeft.y).toBeGreaterThan(farLeft.y);
    expect(nearLeft.x).toBeLessThan(diagram.dots.find((dot) => dot.id === "near-right")!.x);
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
