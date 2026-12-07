import { describe, expect, it } from "vitest";
import { detectBalls, type Raster } from "./detect.ts";

function raster(width: number, height: number): Raster {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function fill(image: Raster, r: number, g: number, b: number) {
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = r;
    image.data[i + 1] = g;
    image.data[i + 2] = b;
    image.data[i + 3] = 255;
  }
}

function disc(image: Raster, cx: number, cy: number, rad: number, r: number, g: number, b: number) {
  const x1 = Math.max(0, Math.floor(cx - rad - 1));
  const x2 = Math.min(image.width - 1, Math.ceil(cx + rad + 1));
  const y1 = Math.max(0, Math.floor(cy - rad - 1));
  const y2 = Math.min(image.height - 1, Math.ceil(cy + rad + 1));
  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > rad * rad) continue;
      const i = (y * image.width + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
    }
  }
}

describe("ball detection", () => {
  it("finds a white cue ball and a yellow object ball on green felt", () => {
    const image = raster(180, 160);
    fill(image, 16, 104, 72);
    disc(image, 78, 70, 13, 244, 242, 230);
    disc(image, 124, 96, 13, 232, 186, 48);
    const quad = [
      { x: 4, y: 4 },
      { x: 176, y: 4 },
      { x: 176, y: 156 },
      { x: 4, y: 156 },
    ];
    const found = detectBalls(image, quad, 13);
    expect(found.length).toBeGreaterThanOrEqual(2);
    const cue = found.find((ball) => Math.hypot(ball.image.x - 78, ball.image.y - 70) < 4);
    const yellow = found.find((ball) => Math.hypot(ball.image.x - 124, ball.image.y - 96) < 4);
    expect(cue).toBeTruthy();
    expect(yellow).toBeTruthy();
    expect(cue!.cueLikely).toBe(true);
    expect(yellow!.cueLikely).toBe(false);
  });
});
