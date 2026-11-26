#!/usr/bin/env node
import readline from 'node:readline';
import {
  BLOB_47_MASKS, MASK_TO_IDX, canonicalizeMask, getTileCollisionPoly,
  generateWorldGrid, genGodot4Tres, genGodot4Tscn, genGodotWaterShader, genTiledTsx, genUnityRuleTile
} from '../../core/dist/terrain47.mjs';

const TOOLS = [
  {
    name: 'generate_terrain_bundle',
    description: 'Generate a complete 47-Tile Blob terrain export bundle (Godot 4.3 .tres + runnable .tscn with tile_map_data + .gdshader + Tiled .tsx with physics polygons + Unity RuleTile).',
    inputSchema: {
      type: 'object',
      properties: {
        seed: { type: 'number', default: 73104 },
        mapW: { type: 'number', default: 28 },
        mapH: { type: 'number', default: 17 },
        tileSize: { type: 'number', default: 32 },
        projection: { type: 'string', enum: ['topdown', 'iso', 'side'], default: 'topdown' }
      }
    }
  },
  {
    name: 'inspect_47_bitmask',
    description: 'Canonicalize an 8-bit neighbor bitmask into its exact 47-Tile Blob atlas index (col:row) and chamfered collision polygon.',
    inputSchema: {
      type: 'object',
      properties: { rawMask: { type: 'number' }, tileSize: { type: 'number', default: 32 } },
      required: ['rawMask']
    }
  },
  {
    name: 'generate_godot_water_shader',
    description: 'Return a ready-to-use Godot 4 canvas_item Living Water .gdshader with animated dual-layer caustics and sun glints.',
    inputSchema: { type: 'object', properties: { waterSpeed: { type: 'number', default: 1.0 } } }
  }
];

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');

rl.on('line', line => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  if (req.method === 'initialize') {
    reply(req.id, { protocolVersion: '2024-11-05', serverInfo: { name: 'spriteterrain-mcp', version: '9.0.0' }, capabilities: { tools: {} } });
  } else if (req.method === 'tools/list') {
    reply(req.id, { tools: TOOLS });
  } else if (req.method === 'tools/call') {
    const { name, arguments: a = {} } = req.params || {};
    let payload;
    if (name === 'generate_terrain_bundle') {
      const seed = a.seed ?? 73104, mapW = a.mapW ?? 28, mapH = a.mapH ?? 17, tileSize = a.tileSize ?? 32, projection = a.projection ?? 'topdown';
      const grid = generateWorldGrid(mapW, mapH, seed);
      payload = {
        seed, mapW, mapH, tileSize, projection,
        godot_tres_bytes: genGodot4Tres({ tileSize, projection }).length,
        godot_tscn: genGodot4Tscn({ grid, mapW, mapH, tileSize, seed }),
        godot_water_shader: genGodotWaterShader(),
        tiled_tsx_bytes: genTiledTsx({ tileSize }).length,
        unity_rule_count: JSON.parse(genUnityRuleTile({ tileSize })).ruleCount
      };
    } else if (name === 'inspect_47_bitmask') {
      const canon = canonicalizeMask(a.rawMask ?? 0);
      const idx = MASK_TO_IDX.get(canon) ?? 46;
      payload = { rawMask: a.rawMask, canonicalMask: canon, tileIndex: idx, atlasCoord: [idx % 12, Math.floor(idx / 12)], collisionPolygon: getTileCollisionPoly(canon, a.tileSize ?? 32) };
    } else if (name === 'generate_godot_water_shader') {
      payload = { shader: genGodotWaterShader({ waterSpeed: a.waterSpeed ?? 1.0 }) };
    } else {
      payload = { error: `Unknown tool: ${name}` };
    }
    reply(req.id, { content: [{ type: 'text', text: JSON.stringify(payload) }] });
  }
});
