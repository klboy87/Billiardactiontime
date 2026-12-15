import { describe, expect, it } from "vitest";
import type { Raster } from "./detect.ts";
import { centroidInWindow, centroidSearchWindow, nonClothCentroid } from "./snap.ts";
import type { Vec2 } from "./vec.ts";

function clothRaster(width: number, height: number): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    data[o] = 40;
    data[o + 1] = 110;
    data[o + 2] = 190;
    data[o + 3] = 255;
  }
  return { width, height, data };
}

function paintDisc(raster: Raster, center: Vec2, radius: number) {
  const r2 = radius * radius;
  for (let y = Math.floor(center.y - radius); y <= Math.ceil(center.y + radius); y++) {
    for (let x = Math.floor(center.x - radius); x <= Math.ceil(center.x + radius); x++) {
      if (x < 0 || y < 0 || x >= raster.width || y >= raster.height) continue;
      const dx = x - center.x;
      const dy = y - center.y;
      if (dx * dx + dy * dy > r2) continue;
      const o = (y * raster.width + x) * 4;
      raster.data[o] = 210;
      raster.data[o + 1] = 40;
      raster.data[o + 2] = 36;
    }
  }
}

function crop(raster: Raster, x: number, y: number, w: number, h: number): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const src = ((y + row) * raster.width + (x + col)) * 4;
      const dst = (row * w + col) * 4;
      data[dst] = raster.data[src];
      data[dst + 1] = raster.data[src + 1];
      data[dst + 2] = raster.data[src + 2];
      data[dst + 3] = raster.data[src + 3];
    }
  }
  return { width: w, height: h, data };
}

describe("ball snap window", () => {
  it("reads the same center from a ball-sized window as from the full frame", () => {
    const frame = clothRaster(900, 1200);
    const center = { x: 640, y: 880 };
    paintDisc(frame, center, 18);
    const tap = { x: 646, y: 874 };
    const radius = 48;
    const full = nonClothCentroid(frame, tap, radius);
    const box = centroidSearchWindow(frame.width, frame.height, tap, radius);
    expect(box).not.toBeNull();
    const found = centroidInWindow(crop(frame, box!.x, box!.y, box!.w, box!.h), tap, radius, box!);
    expect(full).not.toBeNull();
    expect(found?.x).toBeCloseTo(full!.x, 5);
    expect(found?.y).toBeCloseTo(full!.y, 5);
    expect(found!.x).toBeCloseTo(center.x, 0);
    expect(found!.y).toBeCloseTo(center.y, 0);
    expect(box!.w * box!.h).toBeLessThan(frame.width * frame.height / 20);
  });

  it("keeps the same center when the ball is clipped by the photo edge", () => {
    const frame = clothRaster(200, 160);
    const center = { x: 8, y: 150 };
    paintDisc(frame, center, 14);
    const tap = { x: 12, y: 154 };
    const radius = 36;
    const full = nonClothCentroid(frame, tap, radius);
    const box = centroidSearchWindow(frame.width, frame.height, tap, radius);
    expect(box).not.toBeNull();
    expect(box!.x).toBe(0);
    expect(box!.y + box!.h).toBe(frame.height);
    const found = centroidInWindow(crop(frame, box!.x, box!.y, box!.w, box!.h), tap, radius, box!);
    expect(found).toEqual(full);
  });

  it("stays empty on open cloth, window or full frame", () => {
    const frame = clothRaster(300, 200);
    const tap = { x: 40, y: 50 };
    const radius = 24;
    const box = centroidSearchWindow(frame.width, frame.height, tap, radius)!;
    expect(nonClothCentroid(frame, tap, radius)).toBeNull();
    expect(centroidInWindow(crop(frame, box.x, box.y, box.w, box.h), tap, radius, box)).toBeNull();
  });
});
