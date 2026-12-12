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
 * Pocket corners on blue or green cloth.
 * The playing-surface edge is the cushion nose (a short brightness step), not the
 * bright middle of the bed and not the outer cushion. Four nose lines meet in the
 * pocket openings. Null when that frame is not confident.
 */
export function detectClothQuad(raster: Raster): Vec2[] | null {
  const maxSide = 720;
  const scale = Math.min(1, maxSide / Math.max(raster.width, raster.height));
  const w = Math.max(24, Math.round(raster.width * scale));
  const h = Math.max(24, Math.round(raster.height * scale));
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(raster.height - 1, Math.round(y / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(raster.width - 1, Math.round(x / scale));
      const i = (sy * raster.width + sx) * 4;
      const o = (y * w + x) * 3;
      rgb[o] = raster.data[i];
      rgb[o + 1] = raster.data[i + 1];
      rgb[o + 2] = raster.data[i + 2];
    }
  }
  const bed = estimateBed(rgb, w, h);
  if (!bed) return null;
  const mask = clothFamily(rgb, w, h, bed);
  if (!mask) return null;
  const noses = trimNoseOutliers(nosePoints(rgb, mask, w, h));
  const quad = clothBoundaryQuad(mask, w, h) ?? (noses.length >= 48 ? noseQuad(noses) : null);
  if (!quad) return null;
  const snapped = seatInPockets(rgb, w, h, quad);
  const full = orderPocketCorners(snapped.map((point) => ({ x: point.x / scale, y: point.y / scale })));
  if (tableQuadIssue(full) !== "") return null;
  return full;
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

function estimateBed(rgb: Uint8Array, w: number, h: number): { r: number; g: number; b: number } | null {
  const samples: { m: number; r: number; g: number; b: number }[] = [];
  const x0 = Math.floor(w * 0.3);
  const x1 = Math.floor(w * 0.7);
  const y0 = Math.floor(h * 0.34);
  const y1 = Math.floor(h * 0.66);
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * w + x) * 3;
      const r = rgb[i];
      const g = rgb[i + 1];
      const b = rgb[i + 2];
      const c = chromaOf(r, g, b);
      if (c.n < 22) continue;
      if (b > r + 12 || g > r + 18) samples.push({ m: c.m, r, g, b });
    }
  }
  if (samples.length < 30) return null;
  samples.sort((a, b) => b.m - a.m);
  const top = samples.slice(0, Math.max(40, Math.floor(samples.length / 5)));
  const n = top.length;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const sample of top) {
    r += sample.r;
    g += sample.g;
    b += sample.b;
  }
  return { r: r / n, g: g / n, b: b / n };
}

function chromaOf(r: number, g: number, b: number): { x: number; y: number; z: number; m: number; n: number } {
  const m = (r + g + b) / 3;
  const x = r - m;
  const y = g - m;
  const z = b - m;
  return { x, y, z, m, n: Math.hypot(x, y, z) };
}

/** Largest region whose hue matches the bed, including the darker cushion cloth. */
function clothFamily(rgb: Uint8Array, w: number, h: number, bed: { r: number; g: number; b: number }): Uint8Array | null {
  const hue = chromaOf(bed.r, bed.g, bed.b);
  if (hue.n < 16) return null;
  const greenBed = hue.y > hue.z + 4;
  const floor = greenBed ? Math.max(36, hue.m * 0.28) : Math.max(70, hue.m * 0.5);
  const mask = new Uint8Array(w * h);
  let count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const c = chromaOf(rgb[i], rgb[i + 1], rgb[i + 2]);
      // Dark navy (jeans, booths in shadow) is not the bed, even when the hue matches.
      if (c.n < 12 || c.m < floor || c.m > 250) continue;
      const dot = (c.x * hue.x + c.y * hue.y + c.z * hue.z) / (c.n * hue.n);
      if (dot < 0.86) continue;
      mask[y * w + x] = 1;
      count++;
    }
  }
  if (count < w * h * 0.04 || count > w * h * 0.82) return null;
  // A thin blue bridge, such as jeans beside the rail, must not join the bed.
  const kept = largestComponent(openMask(mask, w, h, 2), w);
  let keptCount = 0;
  for (const value of kept) keptCount += value;
  if (keptCount < w * h * 0.03) return null;
  // The bright middle of a vignetted blue bed is only the seed. Grow into the
  // darker cushion cloth that touches it, and stop at wood, pockets, and the floor.
  return growCloth(kept, rgb, w, h, hue, Math.max(28, hue.m * 0.2));
}

/** Same-hue pixels that touch the bed, down to the darker cushion. Disconnected navy stays out. */
function growCloth(
  seed: Uint8Array,
  rgb: Uint8Array,
  w: number,
  h: number,
  hue: { x: number; y: number; z: number; m: number; n: number },
  floor: number,
): Uint8Array {
  const mask = new Uint8Array(seed);
  const stack: number[] = [];
  for (let i = 0; i < mask.length; i++) if (mask[i]) stack.push(i);
  const matches = (index: number) => {
    const c = chromaOf(rgb[index * 3], rgb[index * 3 + 1], rgb[index * 3 + 2]);
    if (c.n < 12 || c.m < floor || c.m > 250) return false;
    const dot = (c.x * hue.x + c.y * hue.y + c.z * hue.z) / (c.n * hue.n);
    return dot >= 0.86;
  };
  while (stack.length) {
    const current = stack.pop() as number;
    const x = current % w;
    const y = (current - x) / w;
    const neighbors = [
      x > 0 ? current - 1 : -1,
      x + 1 < w ? current + 1 : -1,
      y > 0 ? current - w : -1,
      y + 1 < h ? current + w : -1,
    ];
    for (const next of neighbors) {
      if (next < 0 || mask[next] || !matches(next)) continue;
      mask[next] = 1;
      stack.push(next);
    }
  }
  return mask;
}

function clothAt(mask: Uint8Array, w: number, h: number, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  return mask[y * w + x] === 1;
}

/** A gap is a ball when it is not wood and not a black pocket, and cloth resumes. */
function ballGap(rgb: Uint8Array, w: number, h: number, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  const i = (y * w + x) * 3;
  const r = rgb[i];
  const g = rgb[i + 1];
  const b = rgb[i + 2];
  const m = (r + g + b) / 3;
  const wood = r > g + 6 && r > b + 6 && m < 170;
  return !wood && m >= 22;
}

/**
 * One point per ray on the cushion nose. A short darker band outside a brightness
 * step is the cushion; a slow vignette keeps the outer cloth pixel.
 */
function nosePoints(rgb: Uint8Array, mask: Uint8Array, w: number, h: number): Vec2[] {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    sx += i % w;
    sy += Math.floor(i / w);
    n++;
  }
  if (n < 80) return [];
  const cx = sx / n;
  const cy = sy / n;
  const noses: Vec2[] = [];
  const rays = 360;
  for (let k = 0; k < rays; k++) {
    const ang = (k / rays) * Math.PI * 2;
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    const samples: { x: number; y: number; luma: number }[] = [];
    let t = 0;
    const limit = Math.hypot(w, h);
    while (t < limit) {
      const x = Math.round(cx + ux * t);
      const y = Math.round(cy + uy * t);
      if (x < 0 || y < 0 || x >= w || y >= h) break;
      if (!mask[y * w + x]) {
        let resume = -1;
        let wood = false;
        for (let gap = 1; gap <= 26; gap++) {
          const x2 = Math.round(cx + ux * (t + gap));
          const y2 = Math.round(cy + uy * (t + gap));
          if (!ballGap(rgb, w, h, x2, y2)) {
            wood = true;
            break;
          }
          if (clothAt(mask, w, h, x2, y2)) {
            resume = t + gap;
            break;
          }
        }
        if (resume > 0 && !wood) {
          t = resume;
          continue;
        }
        break;
      }
      const i = (y * w + x) * 3;
      samples.push({ x, y, luma: (rgb[i] + rgb[i + 1] + rgb[i + 2]) / 3 });
      t += 1;
    }
    if (samples.length < 12) continue;
    let nose = samples[samples.length - 1];
    const start = Math.floor(samples.length * 0.55);
    let bestDrop = 0;
    let bestAt = -1;
    for (let i = start; i < samples.length - 4; i++) {
      const before = samples[i].luma;
      let after = 0;
      for (let j = 1; j <= 4; j++) after += samples[i + j].luma;
      after /= 4;
      const drop = before - after;
      const tailCount = samples.length - i - 1;
      let tail = 0;
      for (let j = i + 1; j < samples.length; j++) tail += samples[j].luma;
      tail /= tailCount;
      if (drop > 8 && tail < before - 5 && tailCount >= 3 && tailCount <= samples.length * 0.28 && drop > bestDrop) {
        bestDrop = drop;
        bestAt = i;
      }
    }
    if (bestAt >= 0) nose = samples[bestAt];
    noses.push({ x: nose.x, y: nose.y });
  }
  return noses;
}

function noseQuad(noses: readonly Vec2[]): Vec2[] | null {
  const hull = convexHull(noses.map((point) => ({ x: point.x, y: point.y })));
  const quad = simplifyQuad(hull);
  if (!quad) return null;
  const center = centroid(quad);
  const lines: { x: number; y: number; dx: number; dy: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const line = railLine(noses, quad[i], quad[(i + 1) % 4], center);
    if (!line) return null;
    lines.push(line);
  }
  const corners: Vec2[] = [];
  for (let i = 0; i < 4; i++) {
    const hit = intersectLines(lines[i], lines[(i + 1) % 4]);
    if (!hit) return null;
    corners.push(hit);
  }
  return corners;
}

function railLine(
  points: readonly Vec2[],
  a: Vec2,
  b: Vec2,
  center: Vec2,
): { x: number; y: number; dx: number; dy: number } | null {
  const span = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const band = Math.max(10, span * 0.08);
  const near: { point: Vec2; radius: number }[] = [];
  for (const point of points) {
    const distance = Math.abs((b.x - a.x) * (a.y - point.y) - (a.x - point.x) * (b.y - a.y)) / span;
    const t = ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / (span * span);
    if (t >= 0.04 && t <= 0.96 && distance < band) {
      near.push({ point, radius: Math.hypot(point.x - center.x, point.y - center.y) });
    }
  }
  near.sort((p, q) => p.radius - q.radius);
  // The outer cushion sits farther from the bed than the nose. Fit the inner run.
  const inner = near.slice(0, Math.max(6, Math.ceil(near.length * 0.55)));
  const use = inner.length >= 6 ? inner.map((item) => item.point) : [a, b];
  let mx = 0;
  let my = 0;
  for (const point of use) {
    mx += point.x;
    my += point.y;
  }
  mx /= use.length;
  my /= use.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const point of use) {
    sxx += (point.x - mx) * (point.x - mx);
    syy += (point.y - my) * (point.y - my);
    sxy += (point.x - mx) * (point.y - my);
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { x: mx, y: my, dx: Math.cos(theta), dy: Math.sin(theta) };
}

function intersectLines(
  a: { x: number; y: number; dx: number; dy: number },
  b: { x: number; y: number; dx: number; dy: number },
): Vec2 | null {
  const det = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(det) < 1e-6) return null;
  const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / det;
  return { x: a.x + a.dx * t, y: a.y + a.dy * t };
}

/** Drop rays that jumped onto a second table, which sit much farther out than their neighbors. */
function trimNoseOutliers(noses: readonly Vec2[]): Vec2[] {
  if (noses.length < 16) return [...noses];
  const center = centroid(noses);
  const ranked = noses.map((point) => ({
    point,
    ang: Math.atan2(point.y - center.y, point.x - center.x),
    radius: Math.hypot(point.x - center.x, point.y - center.y),
  }));
  ranked.sort((a, b) => a.ang - b.ang);
  const kept: Vec2[] = [];
  for (let i = 0; i < ranked.length; i++) {
    const window: number[] = [];
    for (let k = -10; k <= 10; k++) window.push(ranked[(i + k + ranked.length) % ranked.length].radius);
    window.sort((a, b) => a - b);
    const median = window[Math.floor(window.length / 2)];
    if (ranked[i].radius < median * 1.08) kept.push(ranked[i].point);
  }
  return kept;
}

function isPocketDark(rgb: Uint8Array, w: number, h: number, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  const i = (y * w + x) * 3;
  const r = rgb[i];
  const g = rgb[i + 1];
  const b = rgb[i + 2];
  const luma = (r + g + b) / 3;
  return luma < 42 && Math.max(r, g, b) - Math.min(r, g, b) < 28;
}

/** Four corners of the one cloth component. The hull stops at the wood, so it cannot include the booths. */
function clothBoundaryQuad(mask: Uint8Array, w: number, h: number): Vec2[] | null {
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
  const hull = convexHull(boundary);
  return simplifyQuad(hull);
}

/** A few pixels into a dark pocket, and no further. The rail line stays on the cloth edge. */
function seatInPockets(rgb: Uint8Array, w: number, h: number, corners: readonly Vec2[]): Vec2[] {
  const center = centroid(corners);
  return corners.map((corner) => {
    const dx = corner.x - center.x;
    const dy = corner.y - center.y;
    const span = Math.hypot(dx, dy) || 1;
    const ux = dx / span;
    const uy = dy / span;
    let dark = 0;
    for (let t = 1; t <= 8; t++) {
      const x = Math.round(corner.x + ux * t);
      const y = Math.round(corner.y + uy * t);
      if (!isPocketDark(rgb, w, h, x, y)) break;
      dark = t;
    }
    const step = dark >= 3 ? Math.min(6, dark * 0.5) : 0;
    return { x: corner.x + ux * step, y: corner.y + uy * step };
  });
}

function openMask(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const eroded = new Uint8Array(mask.length);
  const r2 = radius * radius;
  for (let y = radius; y < h - radius; y++) {
    for (let x = radius; x < w - radius; x++) {
      let solid = true;
      for (let oy = -radius; oy <= radius && solid; oy++) {
        for (let ox = -radius; ox <= radius; ox++) {
          if (ox * ox + oy * oy > r2) continue;
          if (!mask[(y + oy) * w + (x + ox)]) {
            solid = false;
            break;
          }
        }
      }
      if (solid) eroded[y * w + x] = 1;
    }
  }
  const opened = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      let hit = false;
      for (let oy = -radius; oy <= radius && !hit; oy++) {
        for (let ox = -radius; ox <= radius; ox++) {
          if (ox * ox + oy * oy > r2) continue;
          const xx = x + ox;
          const yy = y + oy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          if (eroded[yy * w + xx]) {
            hit = true;
            break;
          }
        }
      }
      if (hit) opened[y * w + x] = 1;
    }
  }
  return opened;
}

function largestComponent(mask: Uint8Array, w: number): Uint8Array {
  const seen = new Uint8Array(mask.length);
  let best: number[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const comp: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const current = stack.pop() as number;
      comp.push(current);
      const x = current % w;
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
    if (comp.length > best.length) best = comp;
  }
  const out = new Uint8Array(mask.length);
  for (const index of best) out[index] = 1;
  return out;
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
