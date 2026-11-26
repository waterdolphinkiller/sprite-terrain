/**
 * SpriteTerrain Core — Marching Squares Contour Extraction, RDP Simplification & 2.5D Footprint Rigging
 */
import type { RGBAImage } from './oklab.js';

export interface Point2D {
  x: number;
  y: number;
}

export interface RigGeometry {
  width: number;
  height: number;
  ySortOriginY: number;            // pixel Y from top
  collisionPolygon: Point2D[];     // simplified convex polygon for bottom trunk/base
  occluderPolygon: Point2D[];      // simplified contour polygon for LightOccluder2D
  fullContourVertexCount: number;
}

export interface RigOptions {
  footprintHeightRatio: number; // 0.12..0.60 (bottom slice used for collision)
  rdpEpsilon: number;           // 0.5..3.0 px simplification tolerance
  alphaThreshold?: number;      // default 64
  convexCollision?: boolean;    // default true (Godot/Box2D safe)
}

function simplifyRDPOpen(points: Point2D[], epsilon: number): Point2D[] {
  if (points.length <= 2) return points;
  let maxDist = 0, index = 0;
  const first = points[0], last = points[points.length - 1];
  const dx = last.x - first.x, dy = last.y - first.y;
  const denom = Math.hypot(dx, dy) || 1;

  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const dist = Math.abs(dy * p.x - dx * p.y + last.x * first.y - last.y * first.x) / denom;
    if (dist > maxDist) { maxDist = dist; index = i; }
  }

  if (maxDist > epsilon) {
    const left = simplifyRDPOpen(points.slice(0, index + 1), epsilon);
    const right = simplifyRDPOpen(points.slice(index), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

/** Ramer-Douglas-Peucker closed-loop polygon simplification */
export function simplifyRDP(points: Point2D[], epsilon: number): Point2D[] {
  if (points.length <= 4) return points;
  const mid = Math.floor(points.length / 2);
  const h1 = simplifyRDPOpen(points.slice(0, mid + 1), epsilon);
  const h2 = simplifyRDPOpen(points.slice(mid), epsilon);
  return h1.slice(0, -1).concat(h2.slice(0, -1));
}

/** Andrew's Monotone Chain 2D Convex Hull (guaranteed CCW convex polygon for physics engines) */
export function convexHull(pts: Point2D[]): Point2D[] {
  if (pts.length <= 3) return pts;
  const sorted = [...pts].sort((a, b) => a.x === b.x ? a.y - b.y : a.x - b.x);
  const cross = (o: Point2D, a: Point2D, b: Point2D) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point2D[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Point2D[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Marching Squares boundary segment extraction + loop stitching */
export function traceMarchingSquaresContour(mask: Uint8Array, w: number, h: number): Point2D[] {
  const sample = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h) ? mask[y * w + x] : 0;
  const segments: [Point2D, Point2D][] = [];

  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      const tl = sample(x, y);
      const tr = sample(x + 1, y);
      const br = sample(x + 1, y + 1);
      const bl = sample(x, y + 1);
      const state = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (state === 0 || state === 15) continue;

      const top: Point2D    = { x: x + 0.5, y: y };
      const right: Point2D  = { x: x + 1,   y: y + 0.5 };
      const bottom: Point2D = { x: x + 0.5, y: y + 1 };
      const left: Point2D   = { x: x,       y: y + 0.5 };

      switch (state) {
        case 1:  segments.push([left, bottom]); break;
        case 2:  segments.push([bottom, right]); break;
        case 3:  segments.push([left, right]); break;
        case 4:  segments.push([top, right]); break;
        case 5:  segments.push([left, top], [bottom, right]); break;
        case 6:  segments.push([top, bottom]); break;
        case 7:  segments.push([left, top]); break;
        case 8:  segments.push([top, left]); break;
        case 9:  segments.push([top, bottom]); break;
        case 10: segments.push([top, right], [left, bottom]); break;
        case 11: segments.push([top, right]); break;
        case 12: segments.push([right, left]); break;
        case 13: segments.push([bottom, right]); break;
        case 14: segments.push([left, bottom]); break;
      }
    }
  }

  if (!segments.length) return [];

  // Stitch connected segments into the longest closed contour loop
  const keyOf = (p: Point2D) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  const adj = new Map<string, { pt: Point2D; next: Point2D; segIdx: number }[]>();
  segments.forEach(([a, b], idx) => {
    const ka = keyOf(a), kb = keyOf(b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka)!.push({ pt: a, next: b, segIdx: idx });
    adj.get(kb)!.push({ pt: b, next: a, segIdx: idx });
  });

  const used = new Uint8Array(segments.length);
  let bestLoop: Point2D[] = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    const loop: Point2D[] = [segments[i][0]];
    let cur = segments[i][1];
    used[i] = 1;
    for (let guard = 0; guard < segments.length + 2; guard++) {
      loop.push(cur);
      const edges = adj.get(keyOf(cur)) || [];
      const edge = edges.find(e => !used[e.segIdx]);
      if (!edge) break;
      used[edge.segIdx] = 1;
      cur = edge.next;
    }
    if (loop.length > bestLoop.length) bestLoop = loop;
  }

  return bestLoop.map(p => ({
    x: Math.max(0, Math.min(w, Math.round(p.x * 2) / 2)),
    y: Math.max(0, Math.min(h, Math.round(p.y * 2) / 2))
  }));
}

export function extractRigGeometry(img: RGBAImage, opts: RigOptions): RigGeometry {
  const { width: w, height: h, data: d } = img;
  const alphaTh = opts.alphaThreshold ?? 64;

  const fullMask = new Uint8Array(w * h);
  let minY = h, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] >= alphaTh) {
        fullMask[y * w + x] = 1;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxY < minY) {
    return { width: w, height: h, ySortOriginY: h - 1, collisionPolygon: [], occluderPolygon: [], fullContourVertexCount: 0 };
  }

  const bandTop = Math.max(minY, Math.floor(maxY - (maxY - minY) * opts.footprintHeightRatio));
  const footMask = new Uint8Array(w * h);
  for (let y = bandTop; y <= maxY; y++) {
    for (let x = 0; x < w; x++) {
      if (fullMask[y * w + x]) footMask[y * w + x] = 1;
    }
  }

  const fullContour = traceMarchingSquaresContour(fullMask, w, h);
  const footContour = traceMarchingSquaresContour(footMask, w, h);

  const occluderPolygon = simplifyRDP(fullContour, Math.max(0.8, opts.rdpEpsilon * 1.2));
  let collisionPolygon = simplifyRDP(footContour, opts.rdpEpsilon);
  if (opts.convexCollision !== false && collisionPolygon.length >= 3) {
    collisionPolygon = convexHull(collisionPolygon);
  }

  const ySortOriginY = Math.round(maxY - (maxY - bandTop) * 0.35);
  return {
    width: w,
    height: h,
    ySortOriginY,
    collisionPolygon,
    occluderPolygon,
    fullContourVertexCount: fullContour.length
  };
}
