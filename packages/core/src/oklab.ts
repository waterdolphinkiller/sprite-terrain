/**
 * SpriteTerrain Core — OKLab Perceptual Color Space & Style Harmonizer
 * Zero-dependency TypeScript implementation for browser & Node.js.
 */

export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface OKLab {
  L: number;
  a: number;
  b: number;
}

export interface HarmonizeOptions {
  paletteHex: string[];
  strength: number;        // 0..1
  bgTolerance: number;     // 0..120 (0 disables corner flood-fill)
  mode: 'oklab-luma' | 'oklab-bayer';
  hueShiftedOutline: boolean;
}

export const BUILTIN_PALETTES: Record<string, string[]> = {
  twilight: ['#141824', '#243042', '#3d5263', '#2e5e4e', '#4a825c', '#7bb36b', '#b8d483', '#7a5843', '#b0855c', '#e6c687', '#2e6b8f', '#69b4d4'],
  endesga:  ['#181425', '#3a243b', '#7a3656', '#c45a47', '#e89b54', '#f7e28b', '#3e6958', '#6da85d', '#a7d979', '#3b5dc9', '#73a8f0', '#f4f4f4'],
  frost:    ['#131b2b', '#22334d', '#3c5678', '#6284a8', '#9ab8d4', '#d6eaf7', '#ffffff', '#495e6b', '#7b94a3', '#265c87', '#4ea4d4', '#99e5ff'],
  amber:    ['#1a1412', '#4a3326', '#8c5e35', '#c99449', '#ebca75', '#fff2c2']
};

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const n = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function parseLospecHexPalette(raw: string): string[] {
  return raw
    .split(/[\r\n,\s]+/)
    .map(s => s.trim().replace(/^#/, ''))
    .filter(s => /^[0-9a-fA-F]{6}$/.test(s))
    .map(s => `#${s.toLowerCase()}`);
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** Björn Ottosson's OKLab perceptual color space conversion */
export function rgbToOklab(r: number, g: number, b: number): OKLab {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return {
    L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  };
}

const BAYER_4X4 = [
  [ 0,  8,  2, 10],
  [12,  4, 14,  6],
  [ 3, 11,  1,  9],
  [15,  7, 13,  5]
];

export function removeBackgroundFloodFill(img: RGBAImage, tolerance: number): number {
  if (tolerance <= 0) return 0;
  const { width: w, height: h, data: d } = img;
  if (d[3] < 128) return 0;
  const bgR = d[0], bgG = d[1], bgB = d[2];
  const visited = new Uint8Array(w * h);
  const queue: number[] = [];
  const corners = [0, w - 1, (h - 1) * w, h * w - 1];
  for (const c of corners) {
    if (!visited[c]) { visited[c] = 1; queue.push(c); }
  }
  let removed = 0;
  let head = 0;
  const maxDist = tolerance * 3;
  while (head < queue.length) {
    const idx = queue[head++];
    const p = idx * 4;
    if (d[p + 3] < 128) continue;
    const dist = Math.abs(d[p] - bgR) + Math.abs(d[p + 1] - bgG) + Math.abs(d[p + 2] - bgB);
    if (dist <= maxDist) {
      d[p + 3] = 0;
      removed++;
      const x = idx % w, y = (idx / w) | 0;
      if (x > 0 && !visited[idx - 1]) { visited[idx - 1] = 1; queue.push(idx - 1); }
      if (x < w - 1 && !visited[idx + 1]) { visited[idx + 1] = 1; queue.push(idx + 1); }
      if (y > 0 && !visited[idx - w]) { visited[idx - w] = 1; queue.push(idx - w); }
      if (y < h - 1 && !visited[idx + w]) { visited[idx + w] = 1; queue.push(idx + w); }
    }
  }
  return removed;
}

export function applyHueShiftedOutline(img: RGBAImage, darkHex: string): void {
  const { width: w, height: h, data: d } = img;
  const out = new Uint8ClampedArray(d);
  const [or, og, ob] = hexToRgb(darkHex);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] > 20) continue;
      let nbr = -1;
      if (x > 0 && d[i - 4 + 3] > 200) nbr = i - 4;
      else if (x < w - 1 && d[i + 4 + 3] > 200) nbr = i + 4;
      else if (y > 0 && d[i - w * 4 + 3] > 200) nbr = i - w * 4;
      else if (y < h - 1 && d[i + w * 4 + 3] > 200) nbr = i + w * 4;
      if (nbr >= 0) {
        out[i]     = Math.round(or * 0.72 + d[nbr] * 0.18);
        out[i + 1] = Math.round(og * 0.72 + d[nbr + 1] * 0.18);
        out[i + 2] = Math.round(ob * 0.72 + d[nbr + 2] * 0.18);
        out[i + 3] = 255;
      }
    }
  }
  d.set(out);
}

export function harmonizeSprite(source: RGBAImage, opts: HarmonizeOptions): { image: RGBAImage; removedBgPixels: number } {
  const image: RGBAImage = {
    width: source.width,
    height: source.height,
    data: new Uint8ClampedArray(source.data)
  };
  const removedBgPixels = removeBackgroundFloodFill(image, opts.bgTolerance);

  const palRgb = opts.paletteHex.map(hexToRgb);
  const palLab = palRgb.map(([r, g, b]) => rgbToOklab(r, g, b));
  const { width: w, height: h, data: d } = image;
  const blend = Math.max(0, Math.min(1, opts.strength));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 128) { d[i + 3] = 0; continue; }
      d[i + 3] = 255;

      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (opts.mode === 'oklab-bayer') {
        const off = ((BAYER_4X4[y & 3][x & 3] / 16) - 0.5) * 30;
        r = Math.max(0, Math.min(255, r + off));
        g = Math.max(0, Math.min(255, g + off));
        b = Math.max(0, Math.min(255, b + off));
      }

      const lab = rgbToOklab(r, g, b);
      let bestIdx = 0, bestDist = Infinity;
      for (let k = 0; k < palLab.length; k++) {
        const dL = lab.L - palLab[k].L;
        const da = lab.a - palLab[k].a;
        const db = lab.b - palLab[k].b;
        const dist = opts.mode === 'oklab-luma'
          ? (dL * dL * 2.2 + da * da + db * db)
          : (dL * dL + da * da + db * db);
        if (dist < bestDist) { bestDist = dist; bestIdx = k; }
      }

      const [tr, tg, tb] = palRgb[bestIdx];
      d[i]     = Math.round(r + (tr - r) * blend);
      d[i + 1] = Math.round(g + (tg - g) * blend);
      d[i + 2] = Math.round(b + (tb - b) * blend);
    }
  }

  if (opts.hueShiftedOutline && opts.paletteHex.length > 0) {
    applyHueShiftedOutline(image, opts.paletteHex[0]);
  }
  return { image, removedBgPixels };
}
