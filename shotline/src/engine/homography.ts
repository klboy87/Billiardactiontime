import { cross, sub, type Vec2 } from "./vec.ts";

/** Row-major 3×3 matrix. */
export type Mat3 = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/**
 * Homography mapping src → dst, solved by a normalized direct linear
 * transform. Four point pairs. Straight lines stay straight, which is what
 * lets a table-space aim line draw correctly over a phone photo.
 */
export function computeHomography(src: readonly Vec2[], dst: readonly Vec2[]): Mat3 {
  if (src.length !== 4 || dst.length !== 4) {
    throw new Error("A homography needs four point pairs");
  }
  const ns = normalizePointSet(src);
  const nd = normalizePointSet(dst);
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const x = ns.pts[i].x;
    const y = ns.pts[i].y;
    const X = nd.pts[i].x;
    const Y = nd.pts[i].y;
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y, -X]);
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y, -Y]);
  }
  const h = smallestEigenvector(ata(A));
  const Hn = h as Mat3;
  return mul3(mul3(invert3(nd.T), Hn), ns.T);
}

export function applyH(H: Mat3, p: Vec2): Vec2 {
  const x = H[0] * p.x + H[1] * p.y + H[2];
  const y = H[3] * p.x + H[4] * p.y + H[5];
  const w = H[6] * p.x + H[7] * p.y + H[8];
  if (Math.abs(w) < 1e-10) return { x: Number.NaN, y: Number.NaN };
  return { x: x / w, y: y / w };
}

export function calibrationHomography(
  imageCorners: readonly Vec2[],
  xIn: number,
  yIn: number,
): { toImage: Mat3; toTable: Mat3 } {
  const table: Vec2[] = [
    { x: 0, y: 0 },
    { x: xIn, y: 0 },
    { x: xIn, y: yIn },
    { x: 0, y: yIn },
  ];
  return {
    toImage: computeHomography(table, imageCorners),
    toTable: computeHomography(imageCorners, table),
  };
}

export function isConvexQuad(pts: readonly Vec2[], minArea = 1e-3): boolean {
  if (pts.length !== 4) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    const cr = cross(sub(b, a), sub(c, b));
    if (Math.abs(cr) < 1e-6) return false;
    const s = Math.sign(cr);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return quadArea(pts) >= minArea;
}

export function pointInQuad(p: Vec2, quad: readonly Vec2[]): boolean {
  if (quad.length !== 4) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const cr = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(cr) < 1e-7) continue;
    const s = Math.sign(cr);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function quadArea(pts: readonly Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

function normalizePointSet(pts: readonly Vec2[]): { pts: Vec2[]; T: Mat3 } {
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p.x;
    my += p.y;
  }
  mx /= pts.length;
  my /= pts.length;
  let mean = 0;
  for (const p of pts) mean += Math.hypot(p.x - mx, p.y - my);
  mean /= pts.length;
  const s = mean < 1e-9 ? 1 : Math.SQRT2 / mean;
  const T: Mat3 = [s, 0, -s * mx, 0, s, -s * my, 0, 0, 1];
  return {
    T,
    pts: pts.map((p) => ({ x: (p.x - mx) * s, y: (p.y - my) * s })),
  };
}

function ata(A: number[][]): number[][] {
  const n = A[0].length;
  const S = Array.from({ length: n }, () => Array.from({ length: n }, () => 0));
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let sum = 0;
      for (let k = 0; k < A.length; k++) sum += A[k][i] * A[k][j];
      S[i][j] = sum;
      S[j][i] = sum;
    }
  }
  return S;
}

/** Inverse iteration on AᵀA. The smallest eigenvector is the homography's null space. */
function smallestEigenvector(matrix: number[][]): number[] {
  const n = matrix.length;
  let x = Array.from({ length: n }, () => 1 / Math.sqrt(n));
  const ridge = 1e-12;
  for (let iter = 0; iter < 10; iter++) {
    const shifted = matrix.map((row, i) => row.map((v, j) => v + (i === j ? ridge : 0)));
    const y = solveLinear(shifted, x);
    if (!y) break;
    const norm = Math.hypot(...y);
    if (norm < 1e-18) break;
    x = y.map((v) => v / norm);
  }
  return x;
}

function solveLinear(matrix: number[][], b: number[]): number[] | null {
  const n = matrix.length;
  const rows = matrix.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(rows[r][col]) > Math.abs(rows[piv][col])) piv = r;
    }
    if (Math.abs(rows[piv][col]) < 1e-18) return null;
    [rows[col], rows[piv]] = [rows[piv], rows[col]];
    const div = rows[col][col];
    for (let c = col; c <= n; c++) rows[col][c] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = rows[r][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) rows[r][c] -= factor * rows[col][c];
    }
  }
  return rows.map((row) => row[n]);
}

export function invert3(M: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = M;
  const c00 = e * i - f * h;
  const c01 = f * g - d * i;
  const c02 = d * h - e * g;
  const c10 = c * h - b * i;
  const c11 = a * i - c * g;
  const c12 = b * g - a * h;
  const c20 = b * f - c * e;
  const c21 = c * d - a * f;
  const c22 = a * e - b * d;
  const det = a * c00 + b * c01 + c * c02;
  if (Math.abs(det) < 1e-18) throw new Error("Singular homography");
  const s = 1 / det;
  return [
    c00 * s,
    c10 * s,
    c20 * s,
    c01 * s,
    c11 * s,
    c21 * s,
    c02 * s,
    c12 * s,
    c22 * s,
  ];
}

export function mul3(A: Mat3, B: Mat3): Mat3 {
  const o = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      o[r * 3 + c] =
        A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
    }
  }
  return o as Mat3;
}
