import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Raster } from "./detect.ts";
import {
  detectClothQuad,
  followTable,
  lockTable,
  orderPocketCorners,
  quadError,
  warpPoint,
  warpRaster,
} from "./track.ts";
import type { Vec2 } from "./vec.ts";

function raster(width: number, height: number, fill: [number, number, number]): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = fill[0];
    data[i + 1] = fill[1];
    data[i + 2] = fill[2];
    data[i + 3] = 255;
  }
  return { width, height, data };
}

function fillQuad(image: Raster, corners: readonly Vec2[], color: [number, number, number]) {
  let minX = image.width;
  let minY = image.height;
  let maxX = 0;
  let maxY = 0;
  for (const corner of corners) {
    minX = Math.min(minX, corner.x);
    minY = Math.min(minY, corner.y);
    maxX = Math.max(maxX, corner.x);
    maxY = Math.max(maxY, corner.y);
  }
  for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
    for (let x = Math.floor(minX); x <= Math.ceil(maxX); x++) {
      if (!inside(corners, x, y)) continue;
      const i = (y * image.width + x) * 4;
      if (i < 0 || i >= image.data.length) continue;
      image.data[i] = color[0];
      image.data[i + 1] = color[1];
      image.data[i + 2] = color[2];
    }
  }
}

function inside(corners: readonly Vec2[], x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    if (Math.abs(cross) < 1e-6) continue;
    const next = Math.sign(cross);
    if (sign && next !== sign) return false;
    sign = next;
  }
  return true;
}

function dot(image: Raster, at: Vec2, radius: number, color: [number, number, number]) {
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      if (x * x + y * y > radius * radius) continue;
      const px = Math.round(at.x + x);
      const py = Math.round(at.y + y);
      if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
      const i = (py * image.width + px) * 4;
      image.data[i] = color[0];
      image.data[i + 1] = color[1];
      image.data[i + 2] = color[2];
    }
  }
}

const corners: Vec2[] = [
  { x: 46, y: 286 },
  { x: 198, y: 280 },
  { x: 172, y: 68 },
  { x: 70, y: 74 },
];

function clothPicture(cloth: [number, number, number]): { image: Raster; edge: Vec2[] } {
  const edge: Vec2[] = [
    { x: 64, y: 330 },
    { x: 246, y: 322 },
    { x: 210, y: 72 },
    { x: 100, y: 80 },
  ];
  const image = raster(340, 430, [98, 64, 38]);
  fillQuad(image, edge, cloth);
  return { image, edge };
}

function cushionPicture(): { image: Raster; inner: Vec2[]; outer: Vec2[] } {
  const { image, edge: inner } = clothPicture([38, 154, 218]);
  const center = inner.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), { x: 0, y: 0 });
  center.x /= 4;
  center.y /= 4;
  const outer = inner.map((point) => ({
    x: center.x + (point.x - center.x) * 1.13,
    y: center.y + (point.y - center.y) * 1.13,
  }));
  fillQuad(image, outer, [14, 92, 152]);
  fillQuad(image, inner, [38, 154, 218]);
  for (const corner of inner) dot(image, corner, 7, [8, 8, 10]);
  return { image, inner, outer };
}

function tablePicture(): Raster {
  const image = raster(240, 360, [92, 60, 34]);
  fillQuad(image, corners, [36, 148, 214]);
  for (const corner of corners) dot(image, corner, 7, [8, 10, 12]);
  dot(image, { x: 120, y: 180 }, 6, [236, 236, 232]);
  return image;
}

describe("table tracking", () => {
  it("orders the near rail along the bottom of the picture", () => {
    const scrambled = [corners[2], corners[0], corners[3], corners[1]];
    const ordered = orderPocketCorners(scrambled);
    expect(ordered[0].x).toBeLessThan(ordered[1].x);
    expect(ordered[0].y).toBeGreaterThan(ordered[3].y);
    expect(ordered[1].y).toBeGreaterThan(ordered[2].y);
  });

  it("finds the cloth corners on a blue table", () => {
    const found = detectClothQuad(tablePicture());
    expect(found).not.toBeNull();
    if (!found) return;
    const error = quadError(found, corners);
    expect(error.px).toBeLessThan(18);
  });

  it("locks onto the inner cushion nose instead of the outer cloth edge", () => {
    const { image, inner, outer } = cushionPicture();
    const found = detectClothQuad(image);
    expect(found).not.toBeNull();
    if (!found) return;
    const onNose = quadError(found, inner).px;
    const onOuter = quadError(found, outer).px;
    expect(onNose).toBeLessThan(8);
    expect(onOuter).toBeGreaterThan(onNose + 6);
  });

  it("finds red cloth and grey cloth bounded by the wood", () => {
    for (const cloth of [
      [168, 44, 52],
      [128, 130, 126],
    ] as [number, number, number][]) {
      const { image, edge } = clothPicture(cloth);
      const found = detectClothQuad(image);
      expect(found).not.toBeNull();
      if (!found) return;
      expect(quadError(found, edge).px).toBeLessThan(10);
    }
  });

  it("keeps the overlay on the cloth while the phone jitters, and pauses on a hard shake", () => {
    const picture = tablePicture();
    const lock = lockTable(picture, corners, 18);
    let tracked = corners.map((point) => ({ ...point }));
    let held = corners.map((point) => ({ ...point }));
    const change = { tx: 0, ty: 0, rot: 0, scale: 1 };
    const trackedErrors: number[] = [];
    const heldErrors: number[] = [];
    for (let step = 0; step < 8; step++) {
      change.tx += 4;
      change.ty += step % 2 ? -2 : 2;
      change.rot += 0.012;
      change.scale *= 1.004;
      const frame = warpRaster(picture, change);
      const truth = corners.map((point) => warpPoint(point, picture.width, picture.height, change));
      const followed = followTable(frame, lock, tracked);
      expect(followed.lost).toBe(false);
      tracked = followed.corners;
      trackedErrors.push(quadError(tracked, truth).px);
      heldErrors.push(quadError(held, truth).px);
    }
    const trackedMean = average(trackedErrors);
    const heldMean = average(heldErrors);
    expect(trackedMean).toBeLessThan(6);
    expect(heldMean).toBeGreaterThan(trackedMean * 3);

    const thrown = warpRaster(picture, { tx: 48, ty: -30, rot: 0, scale: 1 });
    const lost = followTable(thrown, lock, corners);
    expect(lost.lost).toBe(true);
    expect(quadError(lost.corners, corners).px).toBeLessThan(0.1);
  });
});

describe("handheld photos", () => {
  const photos = [
    {
      name: "end view",
      file: "/home/ubuntu/.cursor/projects/workspace/uploads/p1_end_view_a94e.jpg",
      width: 4284,
      height: 5712,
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
      corners: [
        [478, 4455],
        [3988, 4455],
        [3105, 1350],
        [1350, 1402],
      ],
    },
  ];

  it("reports overlay error with and without tracking", () => {
    const rows: string[] = [];
    for (const photo of photos) {
      if (!existsSync(photo.file)) {
        rows.push(`${photo.name}: missing`);
        continue;
      }
      const maxSide = 420;
      const scale = maxSide / Math.max(photo.width, photo.height);
      const image = loadScaled(photo.file, Math.round(photo.width * scale), Math.round(photo.height * scale));
      const marked = photo.corners.map(([x, y]) => ({ x: x * scale, y: y * scale }));
      const lock = lockTable(image, marked, 20);
      let tracked = marked.map((point) => ({ ...point }));
      const change = { tx: 0, ty: 0, rot: 0, scale: 1 };
      const trackedPx: number[] = [];
      const heldPx: number[] = [];
      const trackedDiamonds: number[] = [];
      const heldDiamonds: number[] = [];
      for (let step = 0; step < 6; step++) {
        change.tx += 3.5;
        change.ty += step % 2 ? 2 : -1.5;
        change.rot += 0.01;
        change.scale *= 1.006;
        const frame = warpRaster(image, change);
        const truth = marked.map((point) => warpPoint(point, image.width, image.height, change));
        const followed = followTable(frame, lock, tracked);
        if (!followed.lost) tracked = followed.corners;
        const withTrack = quadError(tracked, truth);
        const without = quadError(marked, truth);
        trackedPx.push(withTrack.px);
        heldPx.push(without.px);
        trackedDiamonds.push(withTrack.diamonds);
        heldDiamonds.push(without.diamonds);
      }
      rows.push(
        `${photo.name}: tracked ${average(trackedPx).toFixed(2)} px / ${average(trackedDiamonds).toFixed(3)} diamonds, held ${average(heldPx).toFixed(2)} px / ${average(heldDiamonds).toFixed(3)} diamonds`,
      );
      expect(average(trackedPx)).toBeLessThan(average(heldPx) / 2);
    }
    writeFileSync("/tmp/shotline-jitter.txt", rows.join("\n"));
    expect(rows.some((row) => row.startsWith("end view"))).toBe(true);
  });
});

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function loadScaled(file: string, width: number, height: number): Raster {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-vf", `scale=${width}:${height}`, "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"],
    { maxBuffer: width * height * 4 + 1024 },
  );
  return { width, height, data: new Uint8ClampedArray(raw) };
}
