#!/usr/bin/env node
/**
 * SpriteTerrain MCP Server (Stdio JSON-RPC 2.0)
 * Enables Claude Code, Cursor, and Codex agents to run 2.5D polygon rigging,
 * OKLab palette harmonization, Normal Map generation, and Godot/Phaser exports headlessly.
 */
import readline from 'node:readline';
import {
  BUILTIN_PALETTES,
  extractRigGeometry,
  generateNormalMap,
  exportGodot4Tres,
  exportPhaser3RigJSON,
  exportTiledTsx
} from '../../core/src/index.js';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, any>;
}

const TOOLS = [
  {
    name: 'list_palettes',
    description: 'List built-in Style Bible palettes available for OKLab pixel harmonization.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'rig_sprite_polygon',
    description: 'Run Marching Squares + RDP + Convex Hull on a sprite RGBA buffer to extract 2.5D collision polygon, LightOccluder2D polygon, and Y-Sort origin.',
    inputSchema: {
      type: 'object',
      required: ['width', 'height', 'rgba'],
      properties: {
        width: { type: 'number' },
        height: { type: 'number' },
        rgba: { type: 'array', items: { type: 'number' } },
        footprintHeightRatio: { type: 'number', default: 0.25 },
        rdpEpsilon: { type: 'number', default: 1.2 }
      }
    }
  },
  {
    name: 'generate_normal_map_stats',
    description: 'Generate a chamfer distance-field + Sobel tangent-space Normal Map from a sprite RGBA buffer and return quality telemetry.',
    inputSchema: {
      type: 'object',
      required: ['width', 'height', 'rgba'],
      properties: {
        width: { type: 'number' },
        height: { type: 'number' },
        rgba: { type: 'array', items: { type: 'number' } },
        strength: { type: 'number', default: 2.8 },
        bevelWeight: { type: 'number', default: 0.65 },
        invertY: { type: 'boolean', default: false }
      }
    }
  },
  {
    name: 'export_engine_rig',
    description: 'Generate production Godot 4 .tres (with CanvasTexture Normal Map), Phaser 3 Atlas JSON, or Tiled .tsx XML from rigged entries.',
    inputSchema: {
      type: 'object',
      required: ['format', 'packName', 'entries'],
      properties: {
        format: { type: 'string', enum: ['godot', 'phaser', 'tiled'] },
        packName: { type: 'string' },
        columns: { type: 'number', default: 4 },
        cellWidth: { type: 'number', default: 48 },
        cellHeight: { type: 'number', default: 64 },
        entries: { type: 'array' }
      }
    }
  }
];

function handleRequest(req: JsonRpcRequest) {
  if (req.method === 'initialize') {
    return {
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'sprite-terrain-mcp', version: '0.4.0' }
    };
  }
  if (req.method === 'tools/list') {
    return { tools: TOOLS };
  }
  if (req.method === 'tools/call') {
    const name = req.params?.name;
    const args = req.params?.arguments || {};

    if (name === 'list_palettes') {
      return { content: [{ type: 'text', text: JSON.stringify(BUILTIN_PALETTES) }] };
    }
    if (name === 'rig_sprite_polygon') {
      const rig = extractRigGeometry(
        { width: args.width, height: args.height, data: new Uint8ClampedArray(args.rgba) },
        { footprintHeightRatio: args.footprintHeightRatio ?? 0.25, rdpEpsilon: args.rdpEpsilon ?? 1.2, convexCollision: true }
      );
      return { content: [{ type: 'text', text: JSON.stringify(rig) }] };
    }
    if (name === 'generate_normal_map_stats') {
      const nmap = generateNormalMap(
        { width: args.width, height: args.height, data: new Uint8ClampedArray(args.rgba) },
        { strength: args.strength ?? 2.8, bevelWeight: args.bevelWeight ?? 0.65, invertY: Boolean(args.invertY) }
      );
      let opaque = 0;
      for (let i = 3; i < nmap.data.length; i += 4) if (nmap.data[i] > 0) opaque++;
      return { content: [{ type: 'text', text: JSON.stringify({ width: nmap.width, height: nmap.height, opaqueNormalPixels: opaque }) }] };
    }
    if (name === 'export_engine_rig') {
      const meta = {
        packName: args.packName,
        diffuseFile: `${args.packName}_diffuse.png`,
        normalFile: `${args.packName}_normal.png`,
        columns: args.columns ?? 4,
        cellWidth: args.cellWidth ?? 48,
        cellHeight: args.cellHeight ?? 64,
        entries: args.entries
      };
      const out = args.format === 'godot' ? exportGodot4Tres(meta)
        : (args.format === 'phaser' ? exportPhaser3RigJSON(meta) : exportTiledTsx(meta));
      return { content: [{ type: 'text', text: out }] };
    }
    throw new Error(`Unknown tool: ${name}`);
  }
  return {};
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', line => {
  if (!line.trim()) return;
  try {
    const req = JSON.parse(line) as JsonRpcRequest;
    if (req.id === undefined) return;
    const result = handleRequest(req);
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result }) + '\n');
  } catch (err: any) {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: err?.message || 'Internal error' } }) + '\n');
  }
});
