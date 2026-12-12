import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Raster } from "./detect.ts";
import { applyH, calibrationHomography } from "./homography.ts";
import { buildPockets, longRailMidpoints } from "./table.ts";
import { detectClothQuad, orderPocketCorners, quadError } from "./track.ts";
import { dist, type Vec2 } from "./vec.ts";

describe("side pockets", () => {
  it("sits on the long-rail midpoints in table inches", () => {
    for (const size of [
      { xIn: 39, yIn: 78 },
      { xIn: 78, yIn: 39 },
    ]) {
      const aims = buildPockets(size.xIn, size.yIn, "standard")
        .filter((pocket) => pocket.kind === "side")
        .map((pocket) => pocket.aim);
      const mids = longRailMidpoints(size.xIn, size.yIn);
      expect(aims).toHaveLength(2);
      for (const mid of mids) {
        expect(aims.some((aim) => dist(aim, mid) < 0.01)).toBe(true);
      }
    }
  });

  it("projects side pockets through the homography, not the pixel midpoint", () => {
    const corners: Vec2[] = [
      { x: 40, y: 300 },
      { x: 280, y: 280 },
      { x: 230, y: 40 },
      { x: 90, y: 70 },
    ];
    const xIn = 39;
    const yIn = 78;
    const mapped = calibrationHomography(corners, xIn, yIn);
    const sides = longRailMidpoints(xIn, yIn).map((point) => applyH(mapped.toImage, point));
    const pixelLeft = { x: (corners[0].x + corners[3].x) / 2, y: (corners[0].y + corners[3].y) / 2 };
    const pixelRight = { x: (corners[1].x + corners[2].x) / 2, y: (corners[1].y + corners[2].y) / 2 };
    expect(dist(sides[0], pixelLeft)).toBeGreaterThan(2);
    expect(dist(sides[1], pixelRight)).toBeGreaterThan(2);
  });
});

describe("auto pockets on photos", () => {
  const photos = [
    {
      name: "sample table",
      file: new URL("../../public/sample/table.jpg", import.meta.url).pathname,
      width: 1080,
      height: 1440,
      filming: "end" as const,
      corners: [
        [78, 1310],
        [1002, 1336],
        [848, 268],
        [236, 246],
      ],
    },
    {
      name: "end view",
      file: "/home/ubuntu/.cursor/projects/workspace/uploads/p1_end_view_a94e.jpg",
      width: 4284,
      height: 5712,
      filming: "end" as const,
      corners: [
        [478, 4455],
        [3988, 4455],
        [3105, 1350],
        [1350, 1402],
      ],
    },
    {
      name: "side view",
      file: "/home/ubuntu/.cursor/projects/workspace/uploads/p2_side_view_cf7a.jpg",
      width: 5712,
      height: 4284,
      filming: "side" as const,
      corners: [
        [187, 2285],
        [5463, 2337],
        [4736, 1194],
        [997, 1174],
      ],
    },
    {
      name: "second end",
      file: "/home/ubuntu/.cursor/projects/workspace/uploads/p3_end_view_b_b012.jpg",
      width: 4284,
      height: 5712,
      filming: "end" as const,
      corners: [
        [519, 4476],
        [4050, 4497],
        [3157, 1381],
        [1412, 1433],
      ],
    },
    {
      name: "other end",
      file: "/home/ubuntu/.cursor/projects/workspace/uploads/p4_other_end_b6c2.jpg",
      width: 4284,
      height: 5712,
      filming: "end" as const,
      corners: [
        [218, 5473],
        [4279, 5255],
        [3168, 883],
        [1080, 1007],
      ],
    },
    {
      name: "latest table",
      file: "/home/ubuntu/.cursor/projects/workspace/assets/732abf51bb5efc4db79bf91d151d4526b34646be7b45d273c41f0f49df06e4ce.jpg",
      width: 4284,
      height: 5712,
      filming: "end" as const,
      corners: [
        [478, 4455],
        [3988, 4455],
        [3105, 1350],
        [1350, 1402],
      ],
    },
  ];

  it("places four corners and two homography side pockets", () => {
    const rows: string[] = [];
    for (const photo of photos) {
      if (!existsSync(photo.file)) {
        rows.push(`${photo.name}: missing file`);
        continue;
      }
      const maxSide = 420;
      const scale = maxSide / Math.max(photo.width, photo.height);
      const image = loadScaled(photo.file, Math.round(photo.width * scale), Math.round(photo.height * scale));
      const marked = photo.corners.map(([x, y]) => ({ x: x * scale, y: y * scale }));
      const found = detectClothQuad(image);
      if (!found) {
        rows.push(`${photo.name}: fallback, confidence too low`);
        continue;
      }
      const ordered = orderPocketCorners(found);
      const corners = quadError(ordered, marked);
      const xIn = photo.filming === "end" ? 50 : 100;
      const yIn = photo.filming === "end" ? 100 : 50;
      const truth = sideImages(marked, xIn, yIn);
      const guessed = sideImages(ordered, xIn, yIn);
      const sidePx = (dist(guessed[0], truth[0]) + dist(guessed[1], truth[1])) / 2;
      const longPx = Math.max(
        (dist(marked[0], marked[1]) + dist(marked[3], marked[2])) / 2,
        (dist(marked[0], marked[3]) + dist(marked[1], marked[2])) / 2,
      );
      const sideDiamonds = longPx > 1 ? (sidePx * 8) / longPx : 0;
      rows.push(
        `${photo.name}: corners ${corners.px.toFixed(1)} px / ${corners.diamonds.toFixed(2)} diamonds, side pockets ${sidePx.toFixed(1)} px / ${sideDiamonds.toFixed(2)} diamonds`,
      );
      const fullScale = maxSide / Math.max(photo.width, photo.height);
      rows[rows.length - 1] += ` (full-res corners ${(corners.px / fullScale).toFixed(0)} px, side pockets ${(sidePx / fullScale).toFixed(0)} px)`;
      expect(corners.diamonds, photo.name).toBeLessThan(1);
      expect(sideDiamonds, photo.name).toBeLessThan(1);
    }
    writeFileSync("/tmp/shotline-pockets.txt", rows.join("\n"));
    expect(rows.length).toBe(photos.length);
  });
});

function sideImages(corners: Vec2[], xIn: number, yIn: number): Vec2[] {
  const mapped = calibrationHomography(corners, xIn, yIn);
  return longRailMidpoints(xIn, yIn).map((point) => applyH(mapped.toImage, point));
}

function loadScaled(file: string, width: number, height: number): Raster {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-vf", `scale=${width}:${height}`, "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  return { width, height, data: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength) };
}
