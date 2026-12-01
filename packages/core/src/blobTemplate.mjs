// SpriteTerrain — build a full 47-tile blob autotile set from a small hand-drawn template.
// Pure functions on RGBA byte arrays: works in browsers (canvas ImageData) and Node (PNG codec in the CLI).
//
// Template layout ("3x3 + inner", 4 x 3 tiles of size T):
//
//   col:   0            1             2            3
//   row 0  outer TL     top edge      outer TR     inner corners (solid, all four corners notched)
//   row 1  left edge    center        right edge   (unused)
//   row 2  outer BL     bottom edge   outer BR     (unused)
//
// Every output tile is assembled from four quadrants. A quadrant depends only on its two
// neighbouring edges and the corner between them, so each quadrant is copied from one of five
// source pieces: outer corner, vertical side, horizontal side, center, or inner (concave) corner.

import { BLOB_47_MASKS } from './terrain47.mjs';

export const TEMPLATE_COLUMNS = 4;
export const TEMPLATE_ROWS = 3;
export const ATLAS_COLUMNS = 12; // matches the Godot / Tiled / LDtk / Unity exporters
export const ATLAS_ROWS = 4;

// neighbour bits used by BLOB_47_MASKS
const N = 1, NE = 2, E = 4, SE = 8, S = 16, SW = 32, W = 64, NW = 128;

const QUADRANTS = [
  { name: 'TL', vert: N, horiz: W, corner: NW, outer: [0, 0], side: [0, 1], edge: [1, 0] },
  { name: 'TR', vert: N, horiz: E, corner: NE, outer: [2, 0], side: [2, 1], edge: [1, 0] },
  { name: 'BL', vert: S, horiz: W, corner: SW, outer: [0, 2], side: [0, 1], edge: [1, 2] },
  { name: 'BR', vert: S, horiz: E, corner: SE, outer: [2, 2], side: [2, 1], edge: [1, 2] },
];
const CENTER = [1, 1];
const INNER = [3, 0];

/**
 * Which template tile each quadrant of a 47-blob tile comes from.
 * @param {number} mask canonical blob mask
 * @returns {{ TL: [number, number], TR: [number, number], BL: [number, number], BR: [number, number] }}
 */
export function quadrantSources(mask) {
  const out = {};
  for (const q of QUADRANTS) {
    const v = (mask & q.vert) !== 0;
    const hz = (mask & q.horiz) !== 0;
    const c = (mask & q.corner) !== 0;
    if (!v && !hz) out[q.name] = q.outer; // convex corner
    else if (v && !hz) out[q.name] = q.side; // neighbour above/below only → left/right side
    else if (!v && hz) out[q.name] = q.edge; // neighbour left/right only → top/bottom edge
    else out[q.name] = c ? CENTER : INNER; // both sides: filled, or a concave notch
  }
  return out;
}

/**
 * Compose the 47-tile atlas (12 x 4 tiles, index = position in BLOB_47_MASKS) from a template.
 * @param {Uint8Array|Uint8ClampedArray} rgba template pixels, RGBA, row-major
 * @param {number} width template width in px
 * @param {number} height template height in px
 * @param {number} [tileSize] defaults to width / 4
 * @returns {{ rgba: Uint8ClampedArray, width: number, height: number, tileSize: number,
 *   tiles: Array<{ index: number, mask: number, col: number, row: number }> }}
 */
export function composeBlob47FromTemplate(rgba, width, height, tileSize = Math.floor(width / TEMPLATE_COLUMNS)) {
  const T = tileSize;
  if (!Number.isInteger(T) || T < 2) throw new Error('Tile size must be an integer of at least 2 px.');
  if (width < T * TEMPLATE_COLUMNS || height < T * TEMPLATE_ROWS) {
    throw new Error(`Template must be at least ${T * TEMPLATE_COLUMNS} x ${T * TEMPLATE_ROWS} px for ${T} px tiles (4 x 3 tiles); got ${width} x ${height}.`);
  }
  if (rgba.length < width * height * 4) throw new Error('Pixel buffer is smaller than width x height x 4.');

  const outW = ATLAS_COLUMNS * T;
  const outH = ATLAS_ROWS * T;
  const out = new Uint8ClampedArray(outW * outH * 4);
  const half = Math.floor(T / 2);
  // quadrant rectangles inside a tile (odd sizes give the extra row/column to the right/bottom halves)
  const rect = { TL: [0, 0, half, half], TR: [half, 0, T - half, half], BL: [0, half, half, T - half], BR: [half, half, T - half, T - half] };

  const copy = (srcTile, quad, dstX, dstY) => {
    const [qx, qy, qw, qh] = rect[quad];
    const sx0 = srcTile[0] * T + qx;
    const sy0 = srcTile[1] * T + qy;
    for (let y = 0; y < qh; y++) {
      const s = ((sy0 + y) * width + sx0) * 4;
      const d = ((dstY + qy + y) * outW + dstX + qx) * 4;
      out.set(rgba.subarray(s, s + qw * 4), d);
    }
  };

  const tiles = BLOB_47_MASKS.map((mask, index) => {
    const col = index % ATLAS_COLUMNS;
    const row = Math.floor(index / ATLAS_COLUMNS);
    const src = quadrantSources(mask);
    for (const q of ['TL', 'TR', 'BL', 'BR']) copy(src[q], q, col * T, row * T);
    return { index, mask, col, row };
  });
  return { rgba: out, width: outW, height: outH, tileSize: T, tiles };
}

/**
 * Tangent-space normal map from luminance (Sobel), for lit 2.5D / HD-2D scenes.
 * Transparent pixels get a flat normal and keep alpha 0.
 * @returns {Uint8ClampedArray} RGBA
 */
export function normalMapFromLuminance(rgba, width, height, strength = 2.0) {
  const lum = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const a = rgba[i * 4 + 3] / 255;
    lum[i] = ((0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255) * a;
  }
  const at = (x, y) => lum[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))];
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      let nx = -dx * strength, ny = -dy * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const o = (y * width + x) * 4;
      out[o] = Math.round((nx * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[o + 3] = rgba[o + 3];
    }
  }
  return out;
}

/**
 * A blank template that shows artists where to draw: each slot is tinted and outlined, and the
 * expected shape (filled area) is drawn in a darker shade.
 * @param {number} tileSize
 * @returns {{ rgba: Uint8ClampedArray, width: number, height: number }}
 */
export function makeTemplateGuide(tileSize = 16) {
  const T = tileSize;
  const width = TEMPLATE_COLUMNS * T;
  const height = TEMPLATE_ROWS * T;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const border = Math.max(1, Math.round(T / 5));
  const notch = Math.max(1, Math.round(T / 4));
  // which part of each slot is "terrain" (true) for the guide shape
  const solid = (col, row, x, y) => {
    if (col === 3 && row === 0) {
      const inCorner = (x < notch || x >= T - notch) && (y < notch || y >= T - notch);
      return !inCorner;
    }
    if (col === 3) return false;
    const left = col === 0 ? border : 0;
    const right = col === 2 ? T - border : T;
    const top = row === 0 ? border : 0;
    const bottom = row === 2 ? T - border : T;
    return x >= left && x < right && y >= top && y < bottom;
  };
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const col = Math.floor(px / T);
      const row = Math.floor(py / T);
      const x = px % T;
      const y = py % T;
      const i = (py * width + px) * 4;
      const unused = col === 3 && row > 0;
      const edge = x === 0 || y === 0;
      let c;
      if (unused) c = [0, 0, 0, 0];
      else if (edge) c = [120, 120, 120, 255];
      else if (solid(col, row, x, y)) c = [86, 140, 76, 255];
      else c = [214, 205, 180, 255];
      rgba.set(c, i);
    }
  }
  return { rgba, width, height };
}
