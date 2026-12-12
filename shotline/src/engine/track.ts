import type { Raster } from "./detect.ts";
import { isConvexQuad } from "./homography.ts";
import { tableQuadIssue } from "./orient.ts";
import { dist, type Vec2 } from "./vec.ts";

const PATCH = 15;
const SEARCH = 22;

export type TrackLock = {
  patches: Float32Array[];
  inv: number[];
  cloth: { r: number; g: number; b: number };
  search: number;
};

export function scalePoint(point: Vec2, scale: number): Vec2 {
  return { x: point.x * scale, y: point.y * scale };
}

/** Mean corner error in pixels, and in diamonds along the long rail. */
export function quadError(found: readonly Vec2[], truth: readonly Vec2[]): { px: number; diamonds: number } {
  let sum = 0;
  for (let i = 0; i < 4; i++) sum += dist(found[i], truth[i]);
  const px = sum / 4;
  const across = (dist(truth[0], truth[1]) + dist(truth[3], truth[2])) / 2;
  const depth = (dist(truth[0], truth[3]) + dist(truth[1], truth[2])) / 2;
  const longPx = Math.max(across, depth);
  return { px, diamonds: longPx > 1 ? (px * 8) / longPx : 0 };
}

export function lockTable(raster: Raster, corners: readonly Vec2[], search = SEARCH): TrackLock {
  const patches: Float32Array[] = [];
  const inv: number[] = [];
  for (const corner of corners) {
    const stats = normalize(samplePatch(raster, corner.x, corner.y, PATCH));
    patches.push(stats.patch);
    inv.push(stats.inv);
  }
  return { patches, inv, cloth: clothColor(raster, corners), search };
}

/**
 * Move the locked corners onto this frame.
 * A low score, a broken quad, or cloth that left the center pauses the overlay.
 */
export function followTable(
  raster: Raster,
  lock: TrackLock,
  previous: readonly Vec2[],
): { corners: Vec2[]; score: number; lost: boolean } {
  if (previous.length !== 4 || lock.patches.length !== 4) {
    return { corners: previous.map(clone), score: 0, lost: true };
  }
  const matched: Vec2[] = [];
  let score = 1;
  for (let i = 0; i < 4; i++) {
    const hit = matchPatch(raster, previous[i], lock.patches[i], lock.inv[i], lock.search);
    matched.push(hit.at);
    score = Math.min(score, hit.score);
  }
  const areaPrev = quadArea(previous);
  const areaNext = quadArea(matched);
  const ratio = areaPrev > 1 ? areaNext / areaPrev : 1;
  const jumped = matched.some((point, i) => dist(point, previous[i]) > lock.search + 4);
  const clothOk = centerIsCloth(raster, matched, lock.cloth);
  const shapeOk = isConvexQuad(matched, 40) && ratio > 0.62 && ratio < 1.6 && !jumped;
  const lost = score < 0.52 || !shapeOk || (score < 0.72 && !clothOk);
  if (lost) return { corners: previous.map(clone), score, lost: true };
  const blend = 0.62;
  const corners = matched.map((point, i) => ({
    x: previous[i].x + (point.x - previous[i].x) * blend,
    y: previous[i].y + (point.y - previous[i].y) * blend,
  }));
  return { corners, score, lost: false };
}

/**
 * Four pocket corners on the inner rubber cushion nose.
 * The cloth region stops at the wood, then each rail is a straight line fit
 * through the dark crease where the flat bed meets the cushion, on the spans
 * away from the pockets. The corners are the four line intersections, so the
 * frame is the playing surface the ball actually banks off. Null when that
 * frame is not confident.
 */
export function detectClothQuad(raster: Raster): Vec2[] | null {
  const maxSeg = 880;
  const segScale = Math.min(1, maxSeg / Math.max(raster.width, raster.height));
  const w = Math.max(24, Math.round(raster.width * segScale));
  const h = Math.max(24, Math.round(raster.height * segScale));
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(raster.height - 1, Math.round(y / segScale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(raster.width - 1, Math.round(x / segScale));
      const i = (sy * raster.width + sx) * 4;
      const o = (y * w + x) * 3;
      rgb[o] = raster.data[i];
      rgb[o + 1] = raster.data[i + 1];
      rgb[o + 2] = raster.data[i + 2];
    }
  }
  const bed = estimateBed(rgb, w, h);
  if (!bed) return null;
  const mask = clothMask(rgb, w, h, bed);
  if (!mask) return null;
  const outer = boundaryQuad(mask, w, h);
  if (!outer) return null;
  const fullOuter = outer.map((point) => ({ x: point.x / segScale, y: point.y / segScale }));
  const lines = noseLines(raster, bed, fullOuter, { mask, w, h, scale: segScale });
  if (!lines) return null;
  const corners: Vec2[] = [];
  for (let i = 0; i < 4; i++) {
    const hit = intersectLines(lines[(i + 3) % 4], lines[i]);
    if (!hit || !Number.isFinite(hit.x) || !Number.isFinite(hit.y)) return null;
    corners.push(hit);
  }
  const outerArea = quadArea(fullOuter);
  const noseArea = quadArea(corners);
  if (outerArea > 1 && (noseArea < outerArea * 0.45 || noseArea > outerArea * 1.12)) return null;
  const ordered = orderPocketCorners(corners);
  if (tableQuadIssue(ordered) !== "") return null;
  return ordered;
}

/** Near-left, near-right, far-right, far-left. The near rail is the low edge of the picture. */
export function orderPocketCorners(points: readonly Vec2[]): Vec2[] {
  const center = centroid(points);
  const sorted = [...points].sort(
    (a, b) => Math.atan2(a.y - center.y, a.x - center.x) - Math.atan2(b.y - center.y, b.x - center.x),
  );
  let near = 0;
  let best = -Infinity;
  for (let i = 0; i < 4; i++) {
    const y = sorted[i].y + sorted[(i + 1) % 4].y;
    if (y > best) {
      best = y;
      near = i;
    }
  }
  const edgeA = sorted[near];
  const edgeB = sorted[(near + 1) % 4];
  const nearLeft = edgeA.x <= edgeB.x ? edgeA : edgeB;
  const nearRight = edgeA.x <= edgeB.x ? edgeB : edgeA;
  const rest = sorted.filter((point) => point !== nearLeft && point !== nearRight);
  const farRight = rest[0].x >= rest[1].x ? rest[0] : rest[1];
  const farLeft = rest[0].x >= rest[1].x ? rest[1] : rest[0];
  return [nearLeft, nearRight, farRight, farLeft];
}

export function warpRaster(
  source: Raster,
  change: { tx: number; ty: number; rot: number; scale: number },
): Raster {
  const { width, height, data } = source;
  const out = new Uint8ClampedArray(data.length);
  const cx = width / 2;
  const cy = height / 2;
  const cos = Math.cos(change.rot);
  const sin = Math.sin(change.rot);
  const inv = 1 / (change.scale || 1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx - change.tx;
      const dy = y - cy - change.ty;
      const sx = cx + inv * (cos * dx + sin * dy);
      const sy = cy + inv * (-sin * dx + cos * dy);
      const i = (y * width + x) * 4;
      if (sx < 0 || sy < 0 || sx >= width - 1 || sy >= height - 1) {
        out[i] = 28;
        out[i + 1] = 18;
        out[i + 2] = 12;
        out[i + 3] = 255;
        continue;
      }
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      for (let c = 0; c < 4; c++) {
        const p00 = data[(y0 * width + x0) * 4 + c];
        const p10 = data[(y0 * width + x0 + 1) * 4 + c];
        const p01 = data[((y0 + 1) * width + x0) * 4 + c];
        const p11 = data[((y0 + 1) * width + x0 + 1) * 4 + c];
        out[i + c] = (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy;
      }
    }
  }
  return { width, height, data: out };
}

export function warpPoint(point: Vec2, width: number, height: number, change: { tx: number; ty: number; rot: number; scale: number }): Vec2 {
  const cx = width / 2;
  const cy = height / 2;
  const dx = point.x - cx;
  const dy = point.y - cy;
  const cos = Math.cos(change.rot);
  const sin = Math.sin(change.rot);
  return {
    x: cx + change.scale * (cos * dx - sin * dy) + change.tx,
    y: cy + change.scale * (sin * dx + cos * dy) + change.ty,
  };
}

function clone(point: Vec2): Vec2 {
  return { x: point.x, y: point.y };
}

function samplePatch(raster: Raster, cx: number, cy: number, size: number): Float32Array {
  const patch = new Float32Array(size * size);
  const half = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      patch[y * size + x] = lumaAt(raster, cx + x - half, cy + y - half);
    }
  }
  return patch;
}

function normalize(patch: Float32Array): { patch: Float32Array; inv: number } {
  let mean = 0;
  for (const value of patch) mean += value;
  mean /= patch.length;
  let variance = 0;
  const next = new Float32Array(patch.length);
  for (let i = 0; i < patch.length; i++) {
    next[i] = patch[i] - mean;
    variance += next[i] * next[i];
  }
  const std = Math.sqrt(variance / patch.length);
  return { patch: next, inv: std < 1e-3 ? 0 : 1 / std };
}

function matchPatch(
  raster: Raster,
  around: Vec2,
  patch: Float32Array,
  inv: number,
  search: number,
): { at: Vec2; score: number } {
  if (inv === 0) return { at: around, score: 0 };
  const size = Math.round(Math.sqrt(patch.length));
  const coarse = searchAround(raster, around, patch, inv, size, search, 3);
  return searchAround(raster, coarse.at, patch, inv, size, 2, 1);
}

function searchAround(
  raster: Raster,
  around: Vec2,
  patch: Float32Array,
  inv: number,
  size: number,
  radius: number,
  step: number,
): { at: Vec2; score: number } {
  let best = -1;
  let at = around;
  for (let dy = -radius; dy <= radius; dy += step) {
    for (let dx = -radius; dx <= radius; dx += step) {
      const x = around.x + dx;
      const y = around.y + dy;
      const score = correlate(raster, x, y, patch, inv, size);
      if (score > best) {
        best = score;
        at = { x, y };
      }
    }
  }
  return { at, score: best };
}

function correlate(
  raster: Raster,
  cx: number,
  cy: number,
  patch: Float32Array,
  inv: number,
  size: number,
): number {
  const half = (size - 1) / 2;
  let sum = 0;
  let variance = 0;
  const values = new Float32Array(patch.length);
  for (let i = 0; i < patch.length; i++) {
    const x = cx + (i % size) - half;
    const y = cy + Math.floor(i / size) - half;
    const value = lumaAt(raster, x, y);
    values[i] = value;
    sum += value;
  }
  const windowMean = sum / patch.length;
  let dot = 0;
  for (let i = 0; i < patch.length; i++) {
    const centered = values[i] - windowMean;
    variance += centered * centered;
    dot += centered * patch[i];
  }
  const std = Math.sqrt(variance / patch.length);
  if (std < 1e-3) return 0;
  return ((dot / patch.length) * inv) / std;
}

function lumaAt(raster: Raster, x: number, y: number): number {
  const ix = Math.max(0, Math.min(raster.width - 1, Math.round(x)));
  const iy = Math.max(0, Math.min(raster.height - 1, Math.round(y)));
  const i = (iy * raster.width + ix) * 4;
  const r = raster.data[i];
  const g = raster.data[i + 1];
  const b = raster.data[i + 2];
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function clothColor(raster: Raster, corners: readonly Vec2[]): { r: number; g: number; b: number } {
  const center = centroid(corners);
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const point of [center, ...corners.map((corner) => ({ x: (corner.x + center.x) / 2, y: (corner.y + center.y) / 2 }))]) {
    const sample = pixel(raster, point.x, point.y);
    r += sample.r;
    g += sample.g;
    b += sample.b;
    n++;
  }
  return { r: r / n, g: g / n, b: b / n };
}

function centerIsCloth(raster: Raster, corners: readonly Vec2[], cloth: { r: number; g: number; b: number }): boolean {
  const center = centroid(corners);
  const sample = pixel(raster, center.x, center.y);
  const distance = Math.hypot(sample.r - cloth.r, sample.g - cloth.g, sample.b - cloth.b);
  return distance < 78 && blueCloth(sample.r, sample.g, sample.b);
}

function blueCloth(r: number, g: number, b: number): boolean {
  const blue = b > 70 && b > r + 12 && g > 35 && r < 190 && g < 230;
  const green = g > 80 && g > r + 25 && g + 15 > b && b < 180 && r < 140;
  return blue || green;
}

function pixel(raster: Raster, x: number, y: number): { r: number; g: number; b: number } {
  const ix = Math.max(0, Math.min(raster.width - 1, Math.round(x)));
  const iy = Math.max(0, Math.min(raster.height - 1, Math.round(y)));
  const i = (iy * raster.width + ix) * 4;
  return { r: raster.data[i], g: raster.data[i + 1], b: raster.data[i + 2] };
}

function centroid(points: readonly Vec2[]): Vec2 {
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point.x;
    y += point.y;
  }
  return { x: x / points.length, y: y / points.length };
}

function quadArea(points: readonly Vec2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}


type Bed = {
  r: number;
  g: number;
  b: number;
  m: number;
  grey: boolean;
  x: number;
  y: number;
  z: number;
  n: number;
};

type Line = { x: number; y: number; dx: number; dy: number };

function estimateBed(rgb: Uint8Array, w: number, h: number): Bed | null {
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  const x0 = Math.floor(w * 0.28);
  const x1 = Math.floor(w * 0.72);
  const y0 = Math.floor(h * 0.3);
  const y1 = Math.floor(h * 0.7);
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * w + x) * 3;
      const r = rgb[i];
      const g = rgb[i + 1];
      const b = rgb[i + 2];
      const m = (r + g + b) / 3;
      if (m < 30 || m > 235) continue;
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const bin = bins.get(key);
      if (bin) {
        bin.n += 1;
        bin.r += r;
        bin.g += g;
        bin.b += b;
      } else bins.set(key, { n: 1, r, g, b });
    }
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const bin of bins.values()) if (!best || bin.n > best.n) best = bin;
  if (!best || best.n < 20) return null;
  const seedR = best.r / best.n;
  const seedG = best.g / best.n;
  const seedB = best.b / best.n;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * w + x) * 3;
      const dr = rgb[i] - seedR;
      const dg = rgb[i + 1] - seedG;
      const db = rgb[i + 2] - seedB;
      if (dr * dr + dg * dg + db * db > 42 * 42) continue;
      r += rgb[i];
      g += rgb[i + 1];
      b += rgb[i + 2];
      n += 1;
    }
  }
  if (n < 20) return null;
  return bedFrom(r / n, g / n, b / n);
}

function bedFrom(r: number, g: number, b: number): Bed {
  const c = chromaOf(r, g, b);
  return { r, g, b, m: c.m, grey: c.n < 14, x: c.x, y: c.y, z: c.z, n: c.n };
}

function chromaOf(r: number, g: number, b: number): { x: number; y: number; z: number; m: number; n: number } {
  const m = (r + g + b) / 3;
  const x = r - m;
  const y = g - m;
  const z = b - m;
  return { x, y, z, m, n: Math.hypot(x, y, z) };
}

/** Warm rail wood. Red, orange, and grey cloth stay on the other side of this test. */
function isWood(r: number, g: number, b: number): boolean {
  const mean = (r + g + b) / 3;
  const redOverGreen = r - g;
  return mean > 40 && mean < 205 && r > 68 && r > b + 24 && g > b + 6 && redOverGreen > 8 && redOverGreen < 72;
}

function pixelIsCloth(r: number, g: number, b: number, bed: Bed): boolean {
  const mean = (r + g + b) / 3;
  if (mean < 20 || mean > 250) return false;
  if (isWood(r, g, b)) return false;
  const c = chromaOf(r, g, b);
  if (bed.grey || bed.n < 14) {
    if (mean > bed.m + 45) return false;
    return c.n < 22 && Math.abs(mean - bed.m) < 62;
  }
  if (c.n < 8 || bed.n < 8) return false;
  // A blue reflection on the chrome is bright and weakly saturated. The cushion is not.
  if (c.n < bed.n * 0.34) return false;
  if (mean > bed.m + 42 && c.n < bed.n * 0.72) return false;
  const dot = (c.x * bed.x + c.y * bed.y + c.z * bed.z) / (c.n * bed.n);
  return dot > 0.8;
}

/**
 * Largest cloth region that covers the middle of the picture.
 * A small open cuts thin bridges (a leg against the rail, a second table
 * touching at a corner) and the fill is grown back so the cushion cloth stays.
 */
function clothMask(rgb: Uint8Array, w: number, h: number, bed: Bed): Uint8Array | null {
  const raw = new Uint8Array(w * h);
  let count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      if (!pixelIsCloth(rgb[i], rgb[i + 1], rgb[i + 2], bed)) continue;
      raw[y * w + x] = 1;
      count += 1;
    }
  }
  if (count < w * h * 0.025) return null;
  const openR = Math.max(1, Math.round(Math.min(w, h) * 0.004));
  const closeR = Math.max(1, Math.round(Math.min(w, h) * 0.003));
  // Open cuts a thin bridge to jeans or a second table. Close fills the dark
  // cushion crease so the rubber stays attached to the bed.
  const opened = dilateBox(erodeBox(raw, w, h, openR), w, h, openR);
  const closed = erodeBox(dilateBox(opened, w, h, closeR), w, h, closeR);
  const seed = componentTouchingCenter(closed, w, h) ?? componentTouchingCenter(raw, w, h);
  if (!seed) return null;
  let kept = 0;
  for (const value of seed) kept += value;
  if (kept < w * h * 0.02) return null;
  return seed;
}

function boxSumImage(mask: Uint8Array, w: number, h: number): Uint32Array {
  const stride = w + 1;
  const integral = new Uint32Array(stride * (h + 1));
  for (let y = 1; y <= h; y++) {
    let row = 0;
    const src = (y - 1) * w;
    for (let x = 1; x <= w; x++) {
      row += mask[src + x - 1];
      integral[y * stride + x] = integral[(y - 1) * stride + x] + row;
    }
  }
  return integral;
}

function windowSum(integral: Uint32Array, w: number, x0: number, y0: number, x1: number, y1: number): number {
  const stride = w + 1;
  return (
    integral[(y1 + 1) * stride + (x1 + 1)] -
    integral[y0 * stride + (x1 + 1)] -
    integral[(y1 + 1) * stride + x0] +
    integral[y0 * stride + x0]
  );
}

function erodeBox(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius < 1) return mask;
  const integral = boxSumImage(mask, w, h);
  const out = new Uint8Array(mask.length);
  const need = (radius * 2 + 1) * (radius * 2 + 1);
  for (let y = radius; y < h - radius; y++) {
    for (let x = radius; x < w - radius; x++) {
      if (windowSum(integral, w, x - radius, y - radius, x + radius, y + radius) === need) out[y * w + x] = 1;
    }
  }
  return out;
}

function dilateBox(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius < 1) return mask;
  const integral = boxSumImage(mask, w, h);
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      if (windowSum(integral, w, x0, y0, x1, y1) > 0) out[y * w + x] = 1;
    }
  }
  return out;
}

function componentTouchingCenter(mask: Uint8Array, w: number, h: number): Uint8Array | null {
  const seen = new Uint8Array(mask.length);
  const x0 = Math.floor(w * 0.3);
  const x1 = Math.floor(w * 0.7);
  const y0 = Math.floor(h * 0.3);
  const y1 = Math.floor(h * 0.7);
  const stack: number[] = [];
  let best: number[] | null = null;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    stack.push(start);
    seen[start] = 1;
    const comp: number[] = [];
    let centerHits = 0;
    while (stack.length) {
      const current = stack.pop() as number;
      comp.push(current);
      const x = current % w;
      const y = (current - x) / w;
      if (x >= x0 && x < x1 && y >= y0 && y < y1) centerHits += 1;
      if (x > 0 && mask[current - 1] && !seen[current - 1]) {
        seen[current - 1] = 1;
        stack.push(current - 1);
      }
      if (x + 1 < w && mask[current + 1] && !seen[current + 1]) {
        seen[current + 1] = 1;
        stack.push(current + 1);
      }
      if (current >= w && mask[current - w] && !seen[current - w]) {
        seen[current - w] = 1;
        stack.push(current - w);
      }
      if (current + w < mask.length && mask[current + w] && !seen[current + w]) {
        seen[current + w] = 1;
        stack.push(current + w);
      }
    }
    if (centerHits < 12) continue;
    if (!best || comp.length > best.length) best = comp;
  }
  if (!best) return null;
  const out = new Uint8Array(mask.length);
  for (const index of best) out[index] = 1;
  return out;
}

/** Four corners of the cloth component. The hull stops at the wood. */
function boundaryQuad(mask: Uint8Array, w: number, h: number): Vec2[] | null {
  const boundary: Vec2[] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      if (mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w]) continue;
      if (((x + y) & 1) !== 0) continue;
      boundary.push({ x, y });
    }
  }
  if (boundary.length < 40) return null;
  return simplifyQuad(convexHull(boundary));
}

/**
 * One straight cushion-nose line per rail.
 * Samples stay off the pocket mouths: 18–40% and 60–82% on the long rails,
 * 20–80% on the short rails. Each sample walks in from the wood and keeps the
 * dark crease where the bed brightens.
 */
type ClothField = { mask: Uint8Array; w: number; h: number; scale: number };

function noseLines(raster: Raster, bed: Bed, quad: readonly Vec2[], field: ClothField): Line[] | null {
  const center = centroid(quad);
  const longSlot = longEdgeSlot(quad);
  const lines: Line[] = [];
  const bedLuma = 0.299 * bed.r + 0.587 * bed.g + 0.114 * bed.b;
  for (let edge = 0; edge < 4; edge++) {
    const a = quad[edge];
    const b = quad[(edge + 1) % 4];
    const oppositeA = quad[(edge + 2) % 4];
    const oppositeB = quad[(edge + 3) % 4];
    const normal = inwardNormal(a, b, center);
    const tangent = unit(b.x - a.x, b.y - a.y);
    const long = edge % 2 === longSlot;
    const points: Vec2[] = [];
    for (const t of railFractions(long)) {
      const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const span = railSpan(at, normal, oppositeA, oppositeB, center);
      const hit = nosePoint(raster, bed, field, at, normal, tangent, span, bedLuma);
      if (hit) points.push(hit);
    }
    const span = Math.max(32, dist(a, b));
    const thresh = Math.max(2.4, span * 0.008);
    let line = robustLine(points, thresh);
    if (line && long) {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const across = railSpan(mid, normal, oppositeA, oppositeB, center);
      const lip = sidePocketLip(raster, field, a, b, normal, across);
      // Only a lip that already lies on the nose may anchor the line. A leather flap must not tilt it.
      if (lip && perpDist(lip, line) < thresh * 1.6) {
        line = robustLine([...points, lip, lip], thresh) ?? line;
      }
    }
    if (!line) return null;
    lines.push(line);
  }
  return lines;
}

function longEdgeSlot(quad: readonly Vec2[]): 0 | 1 {
  const length = (index: number) => dist(quad[index], quad[(index + 1) % 4]);
  const harm = (p: number, q: number) => (p > 1 && q > 1 ? (2 * p * q) / (p + q) : 0);
  return harm(length(0), length(2)) >= harm(length(1), length(3)) ? 0 : 1;
}

function railFractions(long: boolean): number[] {
  const out: number[] = [];
  if (long) {
    for (let t = 0.18; t <= 0.401; t += 0.02) out.push(t);
    for (let t = 0.6; t <= 0.821; t += 0.02) out.push(t);
  } else {
    for (let t = 0.2; t <= 0.801; t += 0.04) out.push(t);
  }
  return out;
}

function railSpan(origin: Vec2, normal: Vec2, oppositeA: Vec2, oppositeB: Vec2, center: Vec2): number {
  const across = dist(origin, center) * 2;
  const hit = raySegment(origin, normal, oppositeA, oppositeB);
  if (hit != null && hit > across * 0.45 && hit < across * 2.4) return hit;
  return Math.max(24, across);
}

/** Cloth pixel where the cushion crease crosses this station, or the wood line when the bed has no crease. */
function nosePoint(
  raster: Raster,
  bed: Bed,
  field: ClothField,
  edge: Vec2,
  normal: Vec2,
  tangent: Vec2,
  span: number,
  bedLuma: number,
): Vec2 | null {
  const outer = outerClothEdge(field, edge, normal, span);
  if (!outer) return null;
  const limit = Math.max(8, Math.round(span * 0.14));
  const half = Math.max(1, Math.round(span * 0.004));
  const profile: number[] = [];
  let d = 0;
  while (d < limit) {
    const x = outer.x + normal.x * d;
    const y = outer.y + normal.y * d;
    if (d > 2 && !onField(field, x, y)) {
      const hole = Math.max(4, Math.round(span * 0.02));
      let resume = -1;
      for (let gap = 1; gap <= hole; gap++) {
        if (onField(field, outer.x + normal.x * (d + gap), outer.y + normal.y * (d + gap))) {
          resume = gap;
          break;
        }
      }
      if (resume < 0) break;
      d += resume;
      continue;
    }
    const sample = strip(raster, bed, x, y, tangent, half);
    if (!sample) break;
    profile.push(sample.luma);
    d += 1;
  }
  const offset = findNoseOffset(profile, bedLuma);
  return { x: outer.x + normal.x * offset, y: outer.y + normal.y * offset };
}

/** Last cloth pixel walking outward. The mask, not a loose color match, stops at the wood. */
function outerClothEdge(field: ClothField, edge: Vec2, normal: Vec2, span: number): Vec2 | null {
  let sx = edge.x + normal.x * span * 0.06;
  let sy = edge.y + normal.y * span * 0.06;
  if (!onField(field, sx, sy)) {
    let found = false;
    const step = Math.max(1, span * 0.004);
    for (let d = 0; d < span * 0.22; d += step) {
      const x = edge.x + normal.x * d;
      const y = edge.y + normal.y * d;
      if (!onField(field, x, y)) continue;
      sx = x;
      sy = y;
      found = true;
      break;
    }
    if (!found) return null;
  }
  let outer = { x: sx, y: sy };
  const maxOut = span * 0.22;
  for (let d = 1; d < maxOut; d += 1) {
    const x = sx - normal.x * d;
    const y = sy - normal.y * d;
    if (!onField(field, x, y)) break;
    outer = { x, y };
  }
  return outer;
}

function onField(field: ClothField, x: number, y: number): boolean {
  const ix = Math.round(x * field.scale);
  const iy = Math.round(y * field.scale);
  if (ix < 0 || iy < 0 || ix >= field.w || iy >= field.h) return false;
  return field.mask[iy * field.w + ix] === 1;
}

/** Innermost dark-to-bright crease that opens onto the flat bed. 0 keeps a hard cloth edge. */
function findNoseOffset(profile: number[], bedLuma: number): number {
  const n = profile.length;
  if (n < 10) return 0;
  const smooth = smoothBox(profile, Math.max(1, Math.round(n * 0.02)));
  const gap = Math.max(2, Math.round(n * 0.045));
  const interior = median(smooth.slice(Math.floor(n * 0.72)));
  const plateau = Math.abs(interior - bedLuma) < 26 ? interior : bedLuma;
  const riseMin = Math.max(4, Math.abs(plateau) * 0.03);
  const candidates: { i: number; rise: number }[] = [];
  for (let i = gap; i < n - gap * 2; i++) {
    const before = median(smooth.slice(i - gap, i));
    const after = median(smooth.slice(i, Math.min(n, i + gap)));
    const rise = after - before;
    if (rise < riseMin || before > plateau - 2) continue;
    const rest = smooth.slice(i + gap);
    if (rest.length < gap) continue;
    const restMed = median(rest);
    if (Math.abs(restMed - plateau) > 18) continue;
    if (percentile(rest, 0.2) < plateau - 28) continue;
    candidates.push({ i, rise });
  }
  if (!candidates.length) return 0;
  const maxRise = candidates.reduce((best, item) => Math.max(best, item.rise), 0);
  // The cushion step is the strong rise closest to the wood. A later ripple on the bed is weaker.
  const strong = candidates.filter((item) => item.rise >= maxRise * 0.72);
  const chosen = strong[0];
  let peak = chosen.i;
  let bestGradient = -Infinity;
  const lo = Math.max(1, chosen.i - gap);
  const hi = Math.min(n - 2, chosen.i + gap);
  for (let j = lo; j <= hi; j++) {
    const gradient = smooth[j + 1] - smooth[j - 1];
    if (gradient > bestGradient) {
      bestGradient = gradient;
      peak = j;
    }
  }
  const before = median(smooth.slice(Math.max(0, peak - gap), peak));
  const after = median(smooth.slice(peak, Math.min(n, peak + gap)));
  // The foot of the rise is the dark crease. The midpoint already sits on the bright bed.
  const level = before + Math.max(0, after - before) * 0.18;
  let at = peak;
  for (let j = Math.max(0, peak - gap); j <= Math.min(n - 1, peak + gap); j++) {
    if (smooth[j] >= level) {
      at = j;
      break;
    }
  }
  return Math.max(0, at);
}

/** Inner lip of a side-pocket mouth: the dark opening's edge toward the bed. */
function sidePocketLip(raster: Raster, field: ClothField, a: Vec2, b: Vec2, normal: Vec2, span: number): Vec2 | null {
  const step = Math.max(1, Math.round(span * 0.0035));
  const dark: { x: number; y: number; inward: number }[] = [];
  for (let t = 0.42; t <= 0.58; t += 0.02) {
    const ex = a.x + (b.x - a.x) * t;
    const ey = a.y + (b.y - a.y) * t;
    for (let d = -span * 0.02; d <= span * 0.1; d += step) {
      const x = ex + normal.x * d;
      const y = ey + normal.y * d;
      const pixel = readPixel(raster, x, y);
      if (!pixel || !isPocketDark(pixel.r, pixel.g, pixel.b)) continue;
      const nearCloth = onField(field, x + normal.x * span * 0.012, y + normal.y * span * 0.012);
      if (!nearCloth) continue;
      dark.push({ x, y, inward: d });
    }
  }
  if (dark.length < 14) return null;
  dark.sort((p, q) => p.inward - q.inward);
  const lip = dark.slice(Math.floor(dark.length * 0.8));
  let x = 0;
  let y = 0;
  for (const point of lip) {
    x += point.x;
    y += point.y;
  }
  return { x: x / lip.length, y: y / lip.length };
}

function isPocketDark(r: number, g: number, b: number): boolean {
  const mean = (r + g + b) / 3;
  return mean < 50 && chromaOf(r, g, b).n < 30;
}

function robustLine(points: Vec2[], thresh: number): Line | null {
  if (points.length < 4) return null;
  let best: Vec2[] = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const span = dist(points[i], points[j]);
      if (span < 6) continue;
      const inliers: Vec2[] = [];
      for (const point of points) {
        if (pointLineDistance(point, points[i], points[j]) <= thresh) inliers.push(point);
      }
      if (inliers.length > best.length) best = inliers;
    }
  }
  if (best.length < 4) best = points;
  return huberLine(best, thresh);
}

function huberLine(points: Vec2[], thresh: number): Line | null {
  let weights = points.map(() => 1);
  let line = weightedLine(points, weights);
  if (!line) return null;
  for (let iter = 0; iter < 5; iter++) {
    const current = line;
    weights = points.map((point) => {
      const error = perpDist(point, current);
      return error <= thresh ? 1 : thresh / error;
    });
    const next = weightedLine(points, weights);
    if (!next) break;
    line = next;
  }
  return line;
}

function weightedLine(points: readonly Vec2[], weights: readonly number[]): Line | null {
  let weightSum = 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < points.length; i++) {
    weightSum += weights[i];
    mx += points[i].x * weights[i];
    my += points[i].y * weights[i];
  }
  if (weightSum < 1e-6) return null;
  mx /= weightSum;
  my /= weightSum;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < points.length; i++) {
    const dx = points[i].x - mx;
    const dy = points[i].y - my;
    sxx += weights[i] * dx * dx;
    syy += weights[i] * dy * dy;
    sxy += weights[i] * dx * dy;
  }
  if (sxx + syy < 1) return null;
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { x: mx, y: my, dx: Math.cos(theta), dy: Math.sin(theta) };
}

function perpDist(point: Vec2, line: Line): number {
  return Math.abs((point.x - line.x) * -line.dy + (point.y - line.y) * line.dx);
}

function intersectLines(a: Line, b: Line): Vec2 | null {
  const det = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(det) < 1e-6) return null;
  const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / det;
  return { x: a.x + a.dx * t, y: a.y + a.dy * t };
}

function inwardNormal(a: Vec2, b: Vec2, center: Vec2): Vec2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let nx = -dy;
  let ny = dx;
  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;
  if ((center.x - midX) * nx + (center.y - midY) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return unit(nx, ny);
}

function unit(x: number, y: number): Vec2 {
  const span = Math.hypot(x, y) || 1;
  return { x: x / span, y: y / span };
}

function raySegment(origin: Vec2, dir: Vec2, a: Vec2, b: Vec2): number | null {
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const den = dir.x * sy - dir.y * sx;
  if (Math.abs(den) < 1e-8) return null;
  const qx = a.x - origin.x;
  const qy = a.y - origin.y;
  const t = (qx * sy - qy * sx) / den;
  const u = (qx * dir.y - qy * dir.x) / den;
  if (t <= 1 || u < -0.02 || u > 1.02) return null;
  return t;
}

function readPixel(raster: Raster, x: number, y: number): { r: number; g: number; b: number } | null {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= raster.width || iy >= raster.height) return null;
  const i = (iy * raster.width + ix) * 4;
  return { r: raster.data[i], g: raster.data[i + 1], b: raster.data[i + 2] };
}

function strip(
  raster: Raster,
  bed: Bed,
  x: number,
  y: number,
  tangent: Vec2,
  half: number,
): { luma: number; cloth: boolean } | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let cloth = 0;
  let n = 0;
  for (let s = -half; s <= half; s++) {
    const pixel = readPixel(raster, x + tangent.x * s, y + tangent.y * s);
    if (!pixel) continue;
    r += pixel.r;
    g += pixel.g;
    b += pixel.b;
    n += 1;
    if (pixelIsCloth(pixel.r, pixel.g, pixel.b, bed)) cloth += 1;
  }
  if (!n) return null;
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / n;
  return { luma, cloth: cloth / n >= 0.55 };
}

function smoothBox(values: number[], radius: number): number[] {
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    let n = 0;
    const a = Math.max(0, i - radius);
    const b = Math.min(values.length - 1, i + radius);
    for (let j = a; j <= b; j++) {
      sum += values[j];
      n += 1;
    }
    out[i] = sum / n;
  }
  return out;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const copy = values.slice().sort((a, b) => a - b);
  return copy[copy.length >> 1];
}

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const copy = values.slice().sort((a, b) => a - b);
  const index = Math.min(copy.length - 1, Math.max(0, Math.round(p * (copy.length - 1))));
  return copy[index];
}

function convexHull(points: Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 4) return sorted;
  const lower: Vec2[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: Vec2[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const point = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function cross(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function simplifyQuad(hull: Vec2[]): Vec2[] | null {
  if (hull.length < 4) return null;
  const pts = hull.slice();
  while (pts.length > 4) {
    let drop = 0;
    let best = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[(i + pts.length - 1) % pts.length];
      const next = pts[(i + 1) % pts.length];
      const distance = pointLineDistance(pts[i], prev, next);
      if (distance < best) {
        best = distance;
        drop = i;
      }
    }
    pts.splice(drop, 1);
  }
  return isConvexQuad(pts, 20) ? pts : null;
}

function pointLineDistance(point: Vec2, a: Vec2, b: Vec2): number {
  const len = dist(a, b) || 1;
  return Math.abs((b.x - a.x) * (a.y - point.y) - (a.x - point.x) * (b.y - a.y)) / len;
}
