#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  generateWorldGrid, genGodot4Tres, genGodot4Tscn, genGodotWaterShader,
  genTiledTsx, genTiledTmj, genUnityRuleTile, genLdtkJson
} from '../../core/dist/terrain47.mjs';

const args = process.argv.slice(2);
const cmd = args[0] || 'help';
const getArg = (flag, def) => { const i = args.indexOf(flag); return i >= 0 && args[i + 1] ? args[i + 1] : def; };

if (cmd === 'generate') {
  const seed = Number(getArg('--seed', '73104'));
  const [mapW, mapH] = getArg('--size', '28x17').split('x').map(Number);
  const tileSize = Number(getArg('--tile', '32'));
  const projection = getArg('--proj', 'topdown');
  const outDir = path.resolve(getArg('--out', './spriteterrain_out'));

  fs.mkdirSync(path.join(outDir, 'godot'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'tiled'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'unity'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'ldtk'), { recursive: true });

  const grid = generateWorldGrid(mapW, mapH, seed);
  fs.writeFileSync(path.join(outDir, `godot/godot4_hd2d_terrainset_${tileSize}px.tres`), genGodot4Tres({ tileSize, projection }));
  fs.writeFileSync(path.join(outDir, `godot/world_${seed}.tscn`), genGodot4Tscn({ grid, mapW, mapH, tileSize, seed }));
  fs.writeFileSync(path.join(outDir, 'godot/godot4_living_water.gdshader'), genGodotWaterShader());
  fs.writeFileSync(path.join(outDir, `tiled/spriteterrain_47blob_${tileSize}px.tsx`), genTiledTsx({ tileSize }));
  fs.writeFileSync(path.join(outDir, `tiled/world_${seed}.tmj`), genTiledTmj({ grid, mapW, mapH, tileSize, seed, projection }));
  fs.writeFileSync(path.join(outDir, `unity/SpriteTerrain_RuleTile_47_${tileSize}px.json`), genUnityRuleTile({ tileSize }));
  fs.writeFileSync(path.join(outDir, `ldtk/world_${seed}.ldtk`), genLdtkJson({ grid, mapW, mapH, tileSize, seed }));

  console.log(JSON.stringify({ status: 'ok', seed, mapW, mapH, tileSize, projection, outDir, files: 6 }));
} else {
  console.log('SpriteTerrain CLI v9.0\nUsage: spriteterrain generate --seed 73104 --size 28x17 --tile 32 --proj topdown|iso|side --out ./export');
}
