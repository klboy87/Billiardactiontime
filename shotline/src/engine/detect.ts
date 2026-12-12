import { pointInQuad } from "./homography.ts";
import type { Vec2 } from "./vec.ts";

export type Raster = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type BallAppearance = {
  r: number;
  g: number;
  b: number;
  luma: number;
  sat: number;
  /** Share of the disc that is near-white. Stripes carry a white band; the cue ball is almost all of it. */
  whiteFrac: number;
  /** Pixels that counted. Cloth pixels are left out when the sample skips the bed. */
  ink?: number;
};

export type DetectedBall = {
  image: Vec2;
  r: number;
  score: number;
  cueLikely: boolean;
  luma: number;
  appearance: BallAppearance;
};

/**
 * Best-effort ball finder. Gradient Hough circles, the same family of
 * detector as OpenCV's HoughCircles, limited to the calibrated table and to
 * the radius the homography predicts for a 2.25 in ball. It is easily fooled
 * by pockets, prints, and glare, so every result is meant to be dragged.
 */
export function detectBalls(raster: Raster, quad: readonly Vec2[], radiusPx: number): DetectedBall[] {
  const radius = Math.max(5, Math.min(radiusPx, 90));
  const targetR = 12;
  const scale = Math.max(0.18, Math.min(1, targetR / radius));
  const w = Math.max(24, Math.round(raster.width * scale));
  const h = Math.max(24, Math.round(raster.height * scale));
  const gray = new Float32Array(w * h);
  const mask = new Uint8Array(w * h);

  for (let y = 0; y < h; y++) {
    const sy = Math.min(raster.height - 1, Math.round(y / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(raster.width - 1, Math.round(x / scale));
      const i = (sy * raster.width + sx) * 4;
      const r = raster.data[i];
      const g = raster.data[i + 1];
      const b = raster.data[i + 2];
      gray[y * w + x] = 0.299 * r + 0.587 * g + 0.114 * b;
      mask[y * w + x] = pointInQuad({ x: sx, y: sy }, quad) ? 1 : 0;
    }
  }

  const blurred = boxBlur(gray, w, h);
  const rScaled = Math.max(4, radius * scale);
  const radii = uniqueInts([rScaled * 0.88, rScaled, rScaled * 1.12].map((r) => Math.max(3, Math.round(r))));
  const acc = new Float32Array(w * h);
  const edge = Math.max(radii[radii.length - 1] + 2, 6);

  for (let y = edge; y < h - edge; y++) {
    for (let x = edge; x < w - edge; x++) {
      if (!mask[y * w + x]) continue;
      const s = sobel(blurred, w, x, y);
      const mag = Math.hypot(s.gx, s.gy);
      if (mag < 22) continue;
      const inv = 1 / mag;
      const nx = s.gx * inv;
      const ny = s.gy * inv;
      for (const r of radii) {
        vote(acc, w, h, x + nx * r, y + ny * r, mag);
        vote(acc, w, h, x - nx * r, y - ny * r, mag);
      }
    }
  }

  const smooth = boxBlur(acc, w, h);
  const peaks: { x: number; y: number; score: number }[] = [];
  let maxScore = 0;
  for (let i = 0; i < smooth.length; i++) if (smooth[i] > maxScore) maxScore = smooth[i];
  const floor = Math.max(28, maxScore * 0.38);
  const nms = Math.max(4, Math.round(rScaled * 0.7));

  for (let y = edge; y < h - edge; y++) {
    for (let x = edge; x < w - edge; x++) {
      const score = smooth[y * w + x];
      if (score < floor || !mask[y * w + x]) continue;
      let local = true;
      for (let yy = y - 1; yy <= y + 1 && local; yy++) {
        for (let xx = x - 1; xx <= x + 1; xx++) {
          if (xx === x && yy === y) continue;
          if (smooth[yy * w + xx] > score) local = false;
        }
      }
      if (!local) continue;
      peaks.push({ x, y, score });
    }
  }
  peaks.sort((a, b) => b.score - a.score);

  const kept: { x: number; y: number; score: number }[] = [];
  for (const peak of peaks) {
    if (kept.some((k) => (k.x - peak.x) ** 2 + (k.y - peak.y) ** 2 < nms * nms)) continue;
    kept.push(peak);
    if (kept.length === 8) break;
  }

  return kept.map((peak) => {
    const ix = peak.x / scale;
    const iy = peak.y / scale;
    const color = sampleAppearance(raster, ix, iy, radius * 0.55);
    return {
      image: { x: ix, y: iy },
      r: radius,
      score: peak.score,
      cueLikely: color.luma > 165 && color.sat < 0.28,
      luma: color.luma,
      appearance: color,
    };
  });
}

function sobel(src: Float32Array, w: number, x: number, y: number): { gx: number; gy: number } {
  const i = (yy: number, xx: number) => src[yy * w + xx];
  const gx =
    -i(y - 1, x - 1) +
    i(y - 1, x + 1) +
    -2 * i(y, x - 1) +
    2 * i(y, x + 1) +
    -i(y + 1, x - 1) +
    i(y + 1, x + 1);
  const gy =
    -i(y - 1, x - 1) -
    2 * i(y - 1, x) -
    i(y - 1, x + 1) +
    i(y + 1, x - 1) +
    2 * i(y + 1, x) +
    i(y + 1, x + 1);
  return { gx, gy };
}

function vote(acc: Float32Array, w: number, h: number, x: number, y: number, weight: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  if (x0 < 1 || y0 < 1 || x0 + 1 >= w || y0 + 1 >= h) return;
  const fx = x - x0;
  const fy = y - y0;
  acc[y0 * w + x0] += weight * (1 - fx) * (1 - fy);
  acc[y0 * w + x0 + 1] += weight * fx * (1 - fy);
  acc[(y0 + 1) * w + x0] += weight * (1 - fx) * fy;
  acc[(y0 + 1) * w + x0 + 1] += weight * fx * fy;
}

function boxBlur(src: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          sum += src[yy * w + xx];
          n++;
        }
      }
      out[y * w + x] = sum / n;
    }
  }
  return out;
}

/**
 * Balls on blue cloth: clusters of pixels that are not the cloth.
 * Pockets and the wood stay out because the search is inside the quad,
 * inset by about a ball, and clusters have to be about one ball across.
 */
export function detectColorBalls(raster: Raster, quad: readonly Vec2[], radiusPx: number): DetectedBall[] {
  const radius = Math.max(6, radiusPx);
  const step = Math.max(2, Math.round(radius / 8));
  const samples: { x: number; y: number; luma: number; sat: number }[] = [];
  for (let y = 0; y < raster.height; y += step) {
    for (let x = 0; x < raster.width; x += step) {
      if (!pointInQuad({ x, y }, quad)) continue;
      const i = (y * raster.width + x) * 4;
      const r = raster.data[i];
      const g = raster.data[i + 1];
      const b = raster.data[i + 2];
      const cloth = b > 130 && b > r + 30 && b > g + 8 && g > 60 && r < 140;
      if (cloth) continue;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max < 1 ? 0 : (max - min) / max;
      const ballish = (luma > 165 && sat < 0.4) || luma < 90 || sat > 0.28;
      if (!ballish) continue;
      samples.push({ x, y, luma, sat });
    }
  }
  const link = Math.max(6, Math.round(radius * 0.7));
  const groups = connectedDiscs(samples, link);
  const clusters: { x: number; y: number; n: number; luma: number; r: number }[] = [];
  for (const group of groups) {
    if (group.length < 3) continue;
    const x = group.reduce((sum, p) => sum + p.x, 0) / group.length;
    const y = group.reduce((sum, p) => sum + p.y, 0) / group.length;
    const luma = group.reduce((sum, p) => sum + p.luma, 0) / group.length;
    let reach = 0;
    for (const point of group) reach = Math.max(reach, Math.hypot(point.x - x, point.y - y));
    // A blob much wider than a ball is the rail or a pocket mouth.
    if (reach > radius * 1.8 || reach < radius * 0.45) continue;
    if (group.some((p) => !pointInQuad(p, quad))) continue;
    if (!quadInset(quad, { x, y }, Math.max(4, radius * 0.15))) continue;
    clusters.push({ x, y, n: group.length, luma, r: Math.max(4, reach) });
  }
  clusters.sort((a, b) => b.n - a.n);
  return clusters.slice(0, 10).map((cluster) => {
    const color = sampleAppearance(raster, cluster.x, cluster.y, cluster.r * 0.72);
    return {
      image: { x: cluster.x, y: cluster.y },
      r: cluster.r,
      score: cluster.n,
      cueLikely: color.luma > 165 && color.sat < 0.28,
      luma: color.luma,
      appearance: color,
    };
  });
}

/** Every sample that can reach another within `link` pixels. The center is the whole disc, not its top pixel. */
function connectedDiscs(
  samples: { x: number; y: number; luma: number; sat: number }[],
  link: number,
): { x: number; y: number; luma: number; sat: number }[][] {
  const parent = samples.map((_, index) => index);
  const find = (index: number) => {
    let at = index;
    while (parent[at] !== at) {
      parent[at] = parent[parent[at]];
      at = parent[at];
    }
    return at;
  };
  const buckets = new Map<string, number[]>();
  const keyOf = (x: number, y: number) => `${Math.floor(x / link)},${Math.floor(y / link)}`;
  for (let i = 0; i < samples.length; i++) {
    const key = keyOf(samples[i].x, samples[i].y);
    const list = buckets.get(key);
    if (list) list.push(i);
    else buckets.set(key, [i]);
  }
  const link2 = link * link;
  for (let i = 0; i < samples.length; i++) {
    const cx = Math.floor(samples[i].x / link);
    const cy = Math.floor(samples[i].y / link);
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const list = buckets.get(`${cx + ox},${cy + oy}`);
        if (!list) continue;
        for (const j of list) {
          if (j <= i) continue;
          const dx = samples[j].x - samples[i].x;
          const dy = samples[j].y - samples[i].y;
          if (dx * dx + dy * dy > link2) continue;
          const a = find(i);
          const b = find(j);
          if (a !== b) parent[b] = a;
        }
      }
    }
  }
  const groups = new Map<number, { x: number; y: number; luma: number; sat: number }[]>();
  for (let i = 0; i < samples.length; i++) {
    const root = find(i);
    const group = groups.get(root);
    if (group) group.push(samples[i]);
    else groups.set(root, [samples[i]]);
  }
  return [...groups.values()];
}

/** True when the point is at least `margin` pixels inside the quad. */
function quadInset(quad: readonly Vec2[], point: Vec2, margin: number): boolean {
  if (quad.length !== 4) return false;
  const shrunk = quad.map((corner, index) => {
    const prev = quad[(index + 3) % 4];
    const next = quad[(index + 1) % 4];
    const inward = {
      x: (prev.x + next.x) / 2 - corner.x,
      y: (prev.y + next.y) / 2 - corner.y,
    };
    const len = Math.hypot(inward.x, inward.y) || 1;
    return { x: corner.x + (inward.x / len) * margin, y: corner.y + (inward.y / len) * margin };
  });
  return pointInQuad(point, shrunk);
}

function looksLikeCloth(r: number, g: number, b: number): boolean {
  return b > 115 && b > r + 24 && b > g + 6 && g > 48 && r < 165;
}

/** Mean color inside a disc, plus how much of that disc is the white of a cue ball or a stripe. */
export function sampleAppearance(raster: Raster, cx: number, cy: number, rad: number, skipCloth = false): BallAppearance {
  let n = 0;
  let white = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let chromaN = 0;
  let cr = 0;
  let cg = 0;
  let cb = 0;
  const r0 = Math.max(1, Math.round(rad));
  const x1 = Math.max(0, Math.floor(cx - r0));
  const x2 = Math.min(raster.width - 1, Math.ceil(cx + r0));
  const y1 = Math.max(0, Math.floor(cy - r0));
  const y2 = Math.min(raster.height - 1, Math.ceil(cy + r0));
  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r0 * r0) continue;
      const i = (y * raster.width + x) * 4;
      const r = raster.data[i];
      const g = raster.data[i + 1];
      const b = raster.data[i + 2];
      if (skipCloth && looksLikeCloth(r, g, b)) continue;
      rSum += r;
      gSum += g;
      bSum += b;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max < 1 ? 0 : (max - min) / max;
      if (luma > 200 && sat < 0.22) white++;
      if (sat > 0.34 && luma > 28 && luma < 230) {
        const weight = sat * sat;
        cr += r * weight;
        cg += g * weight;
        cb += b * weight;
        chromaN += weight;
      }
      n++;
    }
  }
  if (!n) return { r: 0, g: 0, b: 0, luma: 0, sat: 1, whiteFrac: 0, ink: 0 };
  const whiteFrac = white / n;
  const meanR = rSum / n;
  const meanG = gSum / n;
  const meanB = bSum / n;
  const useChroma = chromaN >= 0.8 && whiteFrac < 0.62;
  const r = useChroma ? cr / chromaN : meanR;
  const g = useChroma ? cg / chromaN : meanG;
  const b = useChroma ? cb / chromaN : meanB;
  const luma = 0.299 * meanR + 0.587 * meanG + 0.114 * meanB;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max < 1 ? 0 : (max - min) / max;
  return { r, g, b, luma, sat, whiteFrac, ink: n };
}

function uniqueInts(values: number[]): number[] {
  return [...new Set(values)];
}
