// Template -> 47-blob atlas: quadrant logic, full atlas assembly, PNG codec and CLI round trip.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

import { BLOB_47_MASKS } from '../packages/core/src/terrain47.mjs';
import { composeBlob47FromTemplate, makeTemplateGuide, quadrantSources } from '../packages/core/src/blobTemplate.mjs';
import { decodePng, encodePng } from '../packages/cli/lib/png.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'packages/cli/bin/spriteterrain.mjs');
const N = 1, NE = 2, E = 4, SE = 8, S = 16, SW = 32, W = 64, NW = 128;

// 1. Quadrant rules
assert.deepEqual(quadrantSources(0), { TL: [0, 0], TR: [2, 0], BL: [0, 2], BR: [2, 2] }, 'isolated tile = four outer corners');
assert.deepEqual(quadrantSources(255), { TL: [1, 1], TR: [1, 1], BL: [1, 1], BR: [1, 1] }, 'surrounded tile = center');
assert.deepEqual(quadrantSources(N | E | S | W), { TL: [3, 0], TR: [3, 0], BL: [3, 0], BR: [3, 0] }, 'plus shape = inner corners');
assert.deepEqual(quadrantSources(N), { TL: [0, 1], TR: [2, 1], BL: [0, 2], BR: [2, 2] }, 'peninsula pointing down');
assert.deepEqual(quadrantSources(E | SE | S), { TL: [0, 0], TR: [1, 0], BL: [0, 1], BR: [1, 1] }, 'top-left corner of a big area');
assert.deepEqual(quadrantSources(N | NE | E | S | W | NW), { TL: [1, 1], TR: [1, 1], BL: [3, 0], BR: [3, 0] }, 'missing SE/SW corners');

// 2. Full atlas from a template whose ten slots each have a unique colour
const T = 8;
const tplW = 4 * T, tplH = 3 * T;
const tpl = new Uint8ClampedArray(tplW * tplH * 4);
const colourOf = (col, row) => [col * 50 + 10, row * 70 + 20, 200, 255];
for (let y = 0; y < tplH; y++) for (let x = 0; x < tplW; x++) tpl.set(colourOf(Math.floor(x / T), Math.floor(y / T)), (y * tplW + x) * 4);

const atlas = composeBlob47FromTemplate(tpl, tplW, tplH, T);
assert.equal(atlas.width, 12 * T);
assert.equal(atlas.height, 4 * T);
assert.equal(atlas.tiles.length, 47);
const px = (x, y) => Array.from(atlas.rgba.subarray((y * atlas.width + x) * 4, (y * atlas.width + x) * 4 + 4));
const offsets = { TL: [1, 1], TR: [T - 2, 1], BL: [1, T - 2], BR: [T - 2, T - 2] };
for (const tile of atlas.tiles) {
  assert.equal(tile.mask, BLOB_47_MASKS[tile.index]);
  const src = quadrantSources(tile.mask);
  for (const [q, [ox, oy]] of Object.entries(offsets)) {
    assert.deepEqual(px(tile.col * T + ox, tile.row * T + oy), colourOf(...src[q]), `tile ${tile.index} (mask ${tile.mask}) quadrant ${q}`);
  }
}
// slot 48 of the 12x4 atlas stays transparent
assert.deepEqual(px(11 * T + 1, 3 * T + 1), [0, 0, 0, 0]);

// odd tile sizes still fill every pixel of every tile
const T3 = 5;
const odd = composeBlob47FromTemplate(new Uint8ClampedArray(4 * T3 * 3 * T3 * 4).fill(255), 4 * T3, 3 * T3, T3);
const filled = odd.tiles.every((t) => { for (let y = 0; y < T3; y++) for (let x = 0; x < T3; x++) if (odd.rgba[((t.row * T3 + y) * odd.width + t.col * T3 + x) * 4 + 3] !== 255) return false; return true; });
assert.ok(filled, 'odd tile size leaves no gaps');

assert.throws(() => composeBlob47FromTemplate(tpl, tplW, tplH, 16), /at least 64 x 48 px/);

// 3. PNG codec: RGBA round trip and a 1-bit palette PNG with transparency (common pixel-art export)
const back = decodePng(encodePng(atlas.rgba, atlas.width, atlas.height));
assert.equal(back.width, atlas.width);
assert.deepEqual(Buffer.from(back.rgba), Buffer.from(atlas.rgba));

const chunkOf = (type, body) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body, Buffer.alloc(4)]); // decoder ignores CRCs
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(3, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 1; ihdr[9] = 3;
const rows = Buffer.from([0, 0b10100000, 0, 0b01000000]); // filter 0 + pixels 1,0,1 / 0,1,0
const palettePng = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunkOf('IHDR', ihdr),
  chunkOf('PLTE', Buffer.from([255, 0, 0, 0, 0, 255])), chunkOf('tRNS', Buffer.from([0])),
  chunkOf('IDAT', zlib.deflateSync(rows)), chunkOf('IEND', Buffer.alloc(0)),
]);
const pal = decodePng(palettePng);
assert.deepEqual(Array.from(pal.rgba.subarray(0, 8)), [0, 0, 255, 255, 255, 0, 0, 0], 'palette index 1 = blue, index 0 = transparent red');

// 4. CLI: template-guide -> from-template writes the atlas where every engine file expects it
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'st-template-'));
const guidePath = path.join(tmp, 'template.png');
const guideRun = spawnSync(process.execPath, [CLI, 'template-guide', '--tile', '16', '--out', guidePath], { encoding: 'utf8' });
assert.equal(guideRun.status, 0, guideRun.stderr);
const guide = decodePng(fs.readFileSync(guidePath));
assert.equal(guide.width, 64);
assert.deepEqual(Buffer.from(guide.rgba), Buffer.from(makeTemplateGuide(16).rgba));

const outDir = path.join(tmp, 'export');
const run = spawnSync(process.execPath, [CLI, 'from-template', guidePath, '--out', outDir], { encoding: 'utf8' });
assert.equal(run.status, 0, run.stderr);
const report = JSON.parse(run.stdout);
assert.equal(report.tileSize, 16, 'tile size inferred from the template width');
assert.equal(report.tiles, 47);
for (const rel of ['assets/spriteterrain_47blob_16px.png', 'godot/assets/spriteterrain_47blob_16px.png', 'godot/assets/spriteterrain_47blob_16px_normal.png',
  'tiled/spriteterrain_47blob_16px.png', 'unity/spriteterrain_47blob_16px.png', 'tiled/spriteterrain_47blob_16px.tsx', 'godot/godot4_hd2d_terrainset_16px.tres']) {
  assert.ok(fs.existsSync(path.join(outDir, rel)), `missing ${rel}`);
}
const atlasPng = decodePng(fs.readFileSync(path.join(outDir, 'tiled/spriteterrain_47blob_16px.png')));
assert.equal(`${atlasPng.width}x${atlasPng.height}`, '192x64');

const bad = spawnSync(process.execPath, [CLI, 'from-template', path.join(tmp, 'missing.png')], { encoding: 'utf8' });
assert.equal(bad.status, 1);
assert.match(bad.stderr, /Could not read/);

console.log('ALL_TEMPLATE_TO_BLOB47_TESTS_PASSED');
