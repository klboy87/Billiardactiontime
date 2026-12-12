import * as THREE from "three";
import { ballColor } from "../catalog";

function hash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

export function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export interface FeltMaps {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  rough: THREE.CanvasTexture;
}

const feltCache = new Map<string, FeltMaps>();

export function makeFelt(hex: string): FeltMaps {
  const hit = feltCache.get(hex);
  if (hit) return hit;
  const S = 1024;
  const [br, bg, bb] = hexRgb(hex);
  const color = document.createElement("canvas");
  color.width = color.height = S;
  const cctx = color.getContext("2d", { willReadFrequently: true })!;
  const img = cctx.createImageData(S, S);
  const height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const warp = Math.abs(Math.sin(x * 3.4 + Math.sin(y * 0.21) * 0.8));
      const weft = Math.abs(Math.sin(y * 3.4 + Math.sin(x * 0.19) * 0.8));
      const weave = warp * 0.55 + weft * 0.45;
      const fiber = hash(x, y);
      const mott = hash(x >> 3, y >> 3);
      const cloud = hash(x >> 5, y >> 5);
      const h = weave * 0.72 + fiber * 0.28;
      height[y * S + x] = h;
      const lift = (h - 0.5) * 14 + (mott - 0.5) * 10 + (cloud - 0.5) * 8;
      const i = (y * S + x) * 4;
      img.data[i] = clampByte(br + lift);
      img.data[i + 1] = clampByte(bg + lift);
      img.data[i + 2] = clampByte(bb + lift * 0.95);
      img.data[i + 3] = 255;
    }
  }
  cctx.putImageData(img, 0, 0);

  const nc = document.createElement("canvas");
  nc.width = nc.height = S;
  const nctx = nc.getContext("2d")!;
  const nimg = nctx.createImageData(S, S);
  const rc = document.createElement("canvas");
  rc.width = rc.height = S;
  const rctx = rc.getContext("2d")!;
  const rimg = rctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const hl = height[y * S + ((x - 1 + S) % S)];
      const hr = height[y * S + ((x + 1) % S)];
      const hd = height[((y + 1) % S) * S + x];
      const hu = height[((y - 1 + S) % S) * S + x];
      let dx = (hl - hr) * 0.55;
      let dy = (hu - hd) * 0.55;
      const dz = 1;
      const len = Math.hypot(dx, dy, dz);
      dx /= len;
      dy /= len;
      const nz = dz / len;
      const i = (y * S + x) * 4;
      nimg.data[i] = (dx * 0.5 + 0.5) * 255;
      nimg.data[i + 1] = (dy * 0.5 + 0.5) * 255;
      nimg.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      nimg.data[i + 3] = 255;
      const rough = 168 + height[y * S + x] * 70;
      rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = rough;
      rimg.data[i + 3] = 255;
    }
  }
  nctx.putImageData(nimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);

  const map = texOf(color, true);
  const normal = texOf(nc, false);
  const rough = texOf(rc, false);
  const maps = { map, normal, rough };
  feltCache.set(hex, maps);
  return maps;
}

function texOf(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.set(2, 1);
  t.needsUpdate = true;
  return t;
}

let woodTex: THREE.CanvasTexture | null = null;
let carbonTex: THREE.CanvasTexture | null = null;

export function makeWood(): THREE.CanvasTexture {
  if (woodTex) return woodTex;
  const W = 512;
  const H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const g1 = Math.sin(y * 0.45 + Math.sin(x * 0.05) * 3) * 0.5 + 0.5;
      const g2 = Math.sin(y * 1.7 + x * 0.02) * 0.5 + 0.5;
      const pore = hash(x, y) * 0.25;
      const v = 145 + g1 * 70 + g2 * 28 + pore * 40;
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = clampByte(v);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  woodTex = new THREE.CanvasTexture(c);
  woodTex.colorSpace = THREE.LinearSRGBColorSpace;
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.anisotropy = 8;
  return woodTex;
}

export function makeCarbon(): THREE.CanvasTexture {
  if (carbonTex) return carbonTex;
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#1a1d22";
  ctx.fillRect(0, 0, S, S);
  const img = ctx.getImageData(0, 0, S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const twill = Math.sin((x + y) * 0.9) * Math.sin((x - y) * 0.9);
      const v = 28 + twill * 18 + hash(x, y) * 8;
      const i = (y * S + x) * 4;
      img.data[i] = v;
      img.data[i + 1] = v + 2;
      img.data[i + 2] = v + 6;
    }
  }
  ctx.putImageData(img, 0, 0);
  carbonTex = new THREE.CanvasTexture(c);
  carbonTex.wrapS = carbonTex.wrapT = THREE.RepeatWrapping;
  carbonTex.repeat.set(2, 6);
  carbonTex.colorSpace = THREE.SRGBColorSpace;
  return carbonTex;
}

function drawDisc(ctx: CanvasRenderingContext2D, W: number, cx: number, cy: number, radius: number, fill: string, stroke?: string): void {
  const blobs = [cx];
  if (cx - radius < 0) blobs.push(cx + W);
  if (cx + radius > W) blobs.push(cx - W);
  for (const x of blobs) {
    ctx.beginPath();
    ctx.arc(x, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = 5;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }
}

export function makeBallTexture(id: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const color = ballColor(id);
  if (id === 0) {
    ctx.fillStyle = "#f4f1ea";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#d10f16";
    const spots: Array<[number, number, number]> = [
      [0.5, 0.5, 16],
      [0.5, 0.39, 11],
      [0.44, 0.47, 11],
      [0.56, 0.47, 11],
      [0.46, 0.56, 11],
      [0.54, 0.56, 11],
      [0.0, 0.5, 16],
      [0.0, 0.38, 11],
      [0.06, 0.46, 10],
      [0.94, 0.55, 10],
      [0.25, 0.62, 9],
      [0.75, 0.4, 9],
      [0.5, 0.3, 13],
      [0.18, 0.72, 12],
      [0.82, 0.28, 12],
    ];
    for (const [u, v, r] of spots) drawDisc(ctx, W, u * W, v * H, r, "#d10f16");
  } else {
    const stripe = id > 8;
    ctx.fillStyle = stripe ? "#f7f4ee" : id === 8 ? "#101010" : color;
    ctx.fillRect(0, 0, W, H);
    if (stripe) {
      ctx.fillStyle = color;
      ctx.fillRect(0, H * 0.33, W, H * 0.34);
    }
    const label = String(id);
    const radius = label.length > 1 ? 74 : 80;
    const font = `800 ${label.length > 1 ? 78 : 96}px Inter, "Noto Sans", sans-serif`;
    for (const u of [0.5, 0]) {
      const cx = u * W;
      const cy = H * 0.5;
      drawDisc(ctx, W, cx, cy, radius, "#fbfbfb", "rgba(0,0,0,0.55)");
      ctx.fillStyle = "#141414";
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const centers = [cx];
      if (cx < radius) centers.push(cx + W);
      if (cx + radius > W) centers.push(cx - W);
      for (const x of centers) ctx.fillText(label, x, cy + 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function makeShadowBlob(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.1, S / 2, S / 2, S * 0.5);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
