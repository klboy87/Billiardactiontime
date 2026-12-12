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

/** Best-effort pocket corners on blue or green cloth. Null when the picture isn't a clear table. */
export function detectClothQuad(raster: Raster): Vec2[] | null {
  const maxSide = 280;
  const scale = Math.min(1, maxSide / Math.max(raster.width, raster.height));
  const w = Math.max(24, Math.round(raster.width * scale));
  const h = Math.max(24, Math.round(raster.height * scale));
  const mask = new Uint8Array(w * h);
  let count = 0;
  for (let y = 0; y < h; y++) {
    const sy = Math.min(raster.height - 1, Math.round(y / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(raster.width - 1, Math.round(x / scale));
      const i = (sy * raster.width + sx) * 4;
      if (!blueCloth(raster.data[i], raster.data[i + 1], raster.data[i + 2])) continue;
      mask[y * w + x] = 1;
      count++;
    }
  }
  const fraction = count / (w * h);
  if (fraction < 0.08 || fraction > 0.78) return null;
  const pts: Vec2[] = [];
  const step = Math.max(1, Math.round(Math.min(w, h) / 80));
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      if (mask[y * w + x]) pts.push({ x, y });
    }
  }
  const component = largestComponent(mask, w);
  const kept: Vec2[] = [];
  for (const point of pts) {
    if (component[Math.round(point.y) * w + Math.round(point.x)]) kept.push(point);
  }
  const hull = convexHull(kept.length > 20 ? kept : pts);
  const quad = simplifyQuad(hull);
  if (!quad) return null;
  const full = orderPocketCorners(quad.map((point) => ({ x: point.x / scale, y: point.y / scale })));
  const extended = extendCornersToPockets(raster, full);
  const chosen = tableQuadIssue(extended) === "" ? extended : full;
  if (tableQuadIssue(chosen) !== "") return null;
  return chosen;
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

/** Walk out from each cloth corner into the dark pocket hole and sit on the darkest pixel. */
function extendCornersToPockets(raster: Raster, corners: readonly Vec2[]): Vec2[] {
  const center = centroid(corners);
  return corners.map((corner) => {
    const dx = corner.x - center.x;
    const dy = corner.y - center.y;
    const span = Math.hypot(dx, dy) || 1;
    const ux = dx / span;
    const uy = dy / span;
    const limit = Math.min(raster.width, raster.height) * 0.16;
    let best = corner;
    let darkest = 255;
    let leftCloth = false;
    for (let t = 0; t < limit; t += 1.4) {
      const x = corner.x + ux * t;
      const y = corner.y + uy * t;
      if (x < 1 || y < 1 || x >= raster.width - 2 || y >= raster.height - 2) break;
      const sample = pixel(raster, x, y);
      const luma = (sample.r + sample.g + sample.b) / 3;
      if (blueCloth(sample.r, sample.g, sample.b)) continue;
      leftCloth = true;
      if (luma < darkest) {
        darkest = luma;
        best = { x, y };
      }
      if (darkest < 50 && luma > darkest + 40 && t > 8) break;
    }
    return leftCloth && darkest < 90 ? best : corner;
  });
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
