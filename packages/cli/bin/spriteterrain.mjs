#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  generateWorldGrid, genGodot4Tres, genGodot4Tscn, genGodotWaterShader,
  genTiledTsx, genTiledTmj, genUnityRuleTile, genLdtkJson
} from '../../core/src/terrain47.mjs';
import { composeBlob47FromTemplate, makeTemplateGuide, normalMapFromLuminance, TEMPLATE_COLUMNS } from '../../core/src/blobTemplate.mjs';
import { decodePng, encodePng } from '../lib/png.mjs';

const args = process.argv.slice(2);
const cmd = args[0] || 'help';
const getArg = (flag, def) => { const i = args.indexOf(flag); return i >= 0 && args[i + 1] ? args[i + 1] : def; };

function writeEngineFiles(outDir, { grid, mapW, mapH, tileSize, seed, projection }) {
  for (const d of ['godot', 'tiled', 'unity', 'ldtk']) fs.mkdirSync(path.join(outDir, d), { recursive: true });
  fs.writeFileSync(path.join(outDir, `godot/godot4_hd2d_terrainset_${tileSize}px.tres`), genGodot4Tres({ tileSize, projection }));
  fs.writeFileSync(path.join(outDir, `godot/world_${seed}.tscn`), genGodot4Tscn({ grid, mapW, mapH, tileSize, seed }));
  fs.writeFileSync(path.join(outDir, 'godot/godot4_living_water.gdshader'), genGodotWaterShader());
  fs.writeFileSync(path.join(outDir, `tiled/spriteterrain_47blob_${tileSize}px.tsx`), genTiledTsx({ tileSize }));
  fs.writeFileSync(path.join(outDir, `tiled/world_${seed}.tmj`), genTiledTmj({ grid, mapW, mapH, tileSize, seed, projection }));
  fs.writeFileSync(path.join(outDir, `unity/SpriteTerrain_RuleTile_47_${tileSize}px.json`), genUnityRuleTile({ tileSize }));
  fs.writeFileSync(path.join(outDir, `ldtk/world_${seed}.ldtk`), genLdtkJson({ grid, mapW, mapH, tileSize, seed }));
}

if (cmd === 'generate') {
  const seed = Number(getArg('--seed', '73104'));
  const [mapW, mapH] = getArg('--size', '28x17').split('x').map(Number);
  const tileSize = Number(getArg('--tile', '32'));
  const projection = getArg('--proj', 'topdown');
  const outDir = path.resolve(getArg('--out', './spriteterrain_out'));
  const grid = generateWorldGrid(mapW, mapH, seed);
  writeEngineFiles(outDir, { grid, mapW, mapH, tileSize, seed, projection });
  console.log(JSON.stringify({ status: 'ok', seed, mapW, mapH, tileSize, projection, outDir, files: 6 }));
} else if (cmd === 'from-template') {
  const input = args[1];
  if (!input || input.startsWith('--')) {
    console.error('Usage: spriteterrain from-template <template.png> [--tile 16] [--out ./export] [--seed 73104] [--size 28x17] [--proj topdown]');
    process.exit(1);
  }
  let template;
  try {
    template = decodePng(fs.readFileSync(input));
  } catch (err) {
    console.error(`Could not read ${input}: ${err.message}`);
    process.exit(1);
  }
  const tileSize = Number(getArg('--tile', String(Math.floor(template.width / TEMPLATE_COLUMNS))));
  let atlas;
  try {
    atlas = composeBlob47FromTemplate(template.rgba, template.width, template.height, tileSize);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const seed = Number(getArg('--seed', '73104'));
  const [mapW, mapH] = getArg('--size', '28x17').split('x').map(Number);
  const projection = getArg('--proj', 'topdown');
  const outDir = path.resolve(getArg('--out', './spriteterrain_out'));
  writeEngineFiles(outDir, { grid: generateWorldGrid(mapW, mapH, seed), mapW, mapH, tileSize, seed, projection });

  const png = encodePng(atlas.rgba, atlas.width, atlas.height);
  const normal = encodePng(normalMapFromLuminance(atlas.rgba, atlas.width, atlas.height), atlas.width, atlas.height);
  const name = `spriteterrain_47blob_${tileSize}px`;
  // each engine file looks for the atlas next to itself (Tiled, Unity), in res://assets (Godot) or ../assets (LDtk)
  const targets = ['assets', 'godot/assets', 'tiled', 'unity'];
  for (const dir of targets) {
    fs.mkdirSync(path.join(outDir, dir), { recursive: true });
    fs.writeFileSync(path.join(outDir, dir, `${name}.png`), png);
  }
  fs.writeFileSync(path.join(outDir, 'godot/assets', `${name}_normal.png`), normal);
  console.log(JSON.stringify({ status: 'ok', template: path.resolve(input), tileSize, tiles: atlas.tiles.length, atlas: `${atlas.width}x${atlas.height}`, outDir, atlasFiles: targets.map((d) => `${d}/${name}.png`) }));
} else if (cmd === 'template-guide') {
  const tileSize = Number(getArg('--tile', '16'));
  const out = path.resolve(getArg('--out', `spriteterrain_template_${tileSize}px.png`));
  const guide = makeTemplateGuide(tileSize);
  fs.writeFileSync(out, encodePng(guide.rgba, guide.width, guide.height));
  console.log(JSON.stringify({ status: 'ok', out, size: `${guide.width}x${guide.height}`, layout: '4 x 3 tiles: outer corners, edges and center in a 3x3 block; inner corners in column 4, row 1' }));
} else {
  console.log(`SpriteTerrain CLI v9.0
Usage:
  spriteterrain generate --seed 73104 --size 28x17 --tile 32 --proj topdown|iso|side --out ./export
  spriteterrain template-guide --tile 16 --out template.png      Blank 4x3-tile template showing where to draw
  spriteterrain from-template template.png --tile 16 --out ./export
                                                                Your 10 hand-drawn tiles -> full 47-tile blob atlas,
                                                                normal map, and Godot / Tiled / Unity / LDtk files`);
}
