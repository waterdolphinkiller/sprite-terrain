/**
 * SpriteTerrain Core — Pixel-Art Normal Map Generator (Distance-Field Bevel + Sobel Height)
 * Generates Godot 4 / Phaser 3 ready tangent-space normal maps directly from flat 2D sprites.
 */
import type { RGBAImage } from './oklab.js';

export interface NormalMapOptions {
  strength: number;      // 0.5..6.0 (normal steepness)
  bevelWeight: number;   // 0..1 (mix between alpha distance-field bevel and luminance height)
  invertY?: boolean;     // false = OpenGL/Godot (+Y up), true = DirectX (-Y)
  alphaThreshold?: number;
}

export function generateNormalMap(img: RGBAImage, opts: NormalMapOptions): RGBAImage {
  const { width: w, height: h, data: d } = img;
  const alphaTh = opts.alphaThreshold ?? 64;
  const heightMap = new Float32Array(w * h);

  // 1. Compute chamfer distance field from transparent edges (gives sprites genuine 3D pillow bevel)
  const dist = new Float32Array(w * h);
  const INF = 1e4;
  for (let i = 0; i < w * h; i++) dist[i] = d[i * 4 + 3] >= alphaTh ? INF : 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (dist[i] === 0) continue;
      let v = dist[i];
      if (x > 0) v = Math.min(v, dist[i - 1] + 1);
      if (y > 0) v = Math.min(v, dist[i - w] + 1);
      if (x > 0 && y > 0) v = Math.min(v, dist[i - w - 1] + 1.414);
      if (x < w - 1 && y > 0) v = Math.min(v, dist[i - w + 1] + 1.414);
      dist[i] = v;
    }
  }
  let maxDist = 1;
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (dist[i] === 0) continue;
      let v = dist[i];
      if (x < w - 1) v = Math.min(v, dist[i + 1] + 1);
      if (y < h - 1) v = Math.min(v, dist[i + w] + 1);
      if (x < w - 1 && y < h - 1) v = Math.min(v, dist[i + w + 1] + 1.414);
      if (x > 0 && y < h - 1) v = Math.min(v, dist[i + w - 1] + 1.414);
      dist[i] = v;
      if (v < INF && v > maxDist) maxDist = v;
    }
  }

  // 2. Blend soft distance-field bevel with pixel luminance relief
  const bw = Math.max(0, Math.min(1, opts.bevelWeight));
  for (let i = 0; i < w * h; i++) {
    if (d[i * 4 + 3] < alphaTh) { heightMap[i] = 0; continue; }
    const bevel = Math.min(1, Math.pow(dist[i] / Math.max(2, Math.min(maxDist, 10)), 0.65));
    const lum = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
    heightMap[i] = bevel * bw + lum * (1 - bw);
  }

  // 3. Sobel 3x3 gradient -> tangent-space unit normal
  const out = new Uint8ClampedArray(w * h * 4);
  const sampleH = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(w - 1, x));
    const cy = Math.max(0, Math.min(h - 1, y));
    return heightMap[cy * w + cx];
  };
  const ySign = opts.invertY ? -1 : 1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < alphaTh) {
        out[i] = 128; out[i + 1] = 128; out[i + 2] = 255; out[i + 3] = 0;
        continue;
      }
      const tl = sampleH(x - 1, y - 1), tc = sampleH(x, y - 1), tr = sampleH(x + 1, y - 1);
      const ml = sampleH(x - 1, y),                             mr = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1), bc = sampleH(x, y + 1), br = sampleH(x + 1, y + 1);

      const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);

      let nx = -gx * opts.strength;
      let ny = -gy * opts.strength * ySign;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      out[i]     = Math.round((nx * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}
