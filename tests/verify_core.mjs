import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BLOB_47_MASKS, canonicalizeMask, getTileCollisionPoly, generateWorldGrid,
  encodeGodot43TileMapData, genGodot4Tres, genGodot4Tscn, genGodotWaterShader,
  genTiledTsx, genTiledTmj, genUnityRuleTile, genLdtkJson
} from '../packages/core/dist/terrain47.mjs';

// 1. Verify exact 47 canonical Blob bitmasks
assert.equal(BLOB_47_MASKS.length, 47, 'Must produce exactly 47 canonical blob masks');
assert.equal(canonicalizeMask(255), 255);
assert.equal(canonicalizeMask(2), 0, 'Isolated NE diagonal without N & E must canonicalize to 0');

// 2. Verify chamfered shoreline collision polygons
const poly0 = getTileCollisionPoly(0, 32);
assert.equal(poly0.length, 8, 'Isolated island tile must have 8-point chamfered collision hull');
assert.equal(getTileCollisionPoly(255, 32), null, 'Interior solid tile 255 must have no barrier');

// 3. Verify Godot 4.3+ .tres, .tscn (with binary tile_map_data!), .gdshader, Tiled .tsx/.tmj & Unity RuleTile
const grid = generateWorldGrid(28, 17, 73104);
const bytes = encodeGodot43TileMapData(grid, 28, 17);
assert.equal(bytes.length, 2 + 28 * 17 * 12, 'Godot 4.3 tile_map_data must be 2 + W*H*12 bytes');

const tres = genGodot4Tres({ tileSize: 32 });
assert.ok(tres.includes('physics_layer_0/polygon_0/points = PackedVector2Array('));
assert.ok(tres.includes('terrain_set_0/terrain_2/name = "HighlandCliff"'));

const tscn = genGodot4Tscn({ grid, mapW: 28, mapH: 17, tileSize: 32, seed: 73104 });
assert.ok(tscn.includes('tile_map_data = PackedByteArray(0, 0,'));
assert.ok(tscn.includes('godot4_living_water.gdshader'));

const tsx = genTiledTsx({ tileSize: 32 });
assert.ok(tsx.includes('<objectgroup draworder="index"><object id="1" x="0" y="0"><polygon points='));

const unity = JSON.parse(genUnityRuleTile({ tileSize: 32 }));
assert.equal(unity.ruleCount, 47);
const ldtk = JSON.parse(genLdtkJson({ grid, mapW: 28, mapH: 17, tileSize: 32, seed: 73104 }));
assert.equal(ldtk.levels[0].layerInstances[0].intGridCsv.length, 28 * 17);

// 4. End-to-End CLI execution test
const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'st_cli_'));
const cliRes = spawnSync('node', ['packages/cli/bin/spriteterrain.mjs', 'generate', '--seed', '73104', '--size', '28x17', '--out', tmpOut], { encoding: 'utf8' });
assert.equal(cliRes.status, 0, cliRes.stderr);
assert.ok(fs.existsSync(path.join(tmpOut, 'godot/world_73104.tscn')));
assert.ok(fs.existsSync(path.join(tmpOut, 'godot/godot4_living_water.gdshader')));
fs.rmSync(tmpOut, { recursive: true, force: true });

// 5. End-to-End MCP JSON-RPC 2.0 Server test (tools/list + tools/call)
const mcpIn = [
  JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
  JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
  JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'inspect_47_bitmask', arguments: { rawMask: 5, tileSize: 32 } } })
].join('\n') + '\n';
const mcpRes = spawnSync('node', ['packages/mcp-server/bin/mcp-server.mjs'], { input: mcpIn, encoding: 'utf8' });
assert.equal(mcpRes.status, 0, mcpRes.stderr);
const mcpOut = mcpRes.stdout.trim().split('\n').map(l => JSON.parse(l));
assert.equal(mcpOut.length, 3);
assert.equal(mcpOut[1].result.tools.length, 3);
const inspected = JSON.parse(mcpOut[2].result.content[0].text);
assert.equal(inspected.canonicalMask, 5);
assert.ok(Array.isArray(inspected.collisionPolygon));

console.log('ALL_V9_CORE_CLI_MCP_TESTS_PASSED');
