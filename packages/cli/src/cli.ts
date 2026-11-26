#!/usr/bin/env node
/**
 * SpriteTerrain CLI — Batch 2.5D Pixel Asset Rigging & Engine Export
 * Usage:
 *   spriteterrain rig --manifest ./pack.json --palette twilight --export godot --out ./export
 *   spriteterrain palettes
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  BUILTIN_PALETTES,
  parseLospecHexPalette,
  runBatchRigPipeline,
  type BatchInputSprite
} from '../../core/src/index.js';

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean> = { _: '' };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) { args[key] = next; i++; }
      else args[key] = true;
    } else if (!args._) {
      args._ = token;
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = String(args._ || 'help');

  if (cmd === 'palettes') {
    console.log(JSON.stringify(Object.keys(BUILTIN_PALETTES), null, 2));
    return;
  }

  if (cmd === 'rig') {
    const manifestPath = String(args.manifest || '');
    if (!manifestPath || !fs.existsSync(manifestPath)) {
      console.error('Error: --manifest <path-to-rgba-manifest.json> is required.');
      process.exit(1);
    }
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      packName: string;
      sprites: { id: string; name: string; width: number; height: number; rgba: number[] }[];
    };

    const palName = String(args.palette || 'twilight');
    let paletteHex = BUILTIN_PALETTES[palName];
    if (!paletteHex && fs.existsSync(palName)) {
      paletteHex = parseLospecHexPalette(fs.readFileSync(palName, 'utf8'));
    }
    if (!paletteHex?.length) paletteHex = BUILTIN_PALETTES.twilight;

    const inputs: BatchInputSprite[] = raw.sprites.map(s => ({
      id: s.id,
      name: s.name,
      image: { width: s.width, height: s.height, data: new Uint8ClampedArray(s.rgba) }
    }));

    const result = runBatchRigPipeline(inputs, {
      packName: raw.packName || 'spriteterrain_pack',
      columns: Number(args.columns || 4),
      harmonize: {
        paletteHex,
        strength: Number(args.strength ?? 0.85),
        bgTolerance: Number(args.bgTolerance ?? 34),
        mode: args.dither ? 'oklab-bayer' : 'oklab-luma',
        hueShiftedOutline: args.outline !== 'false'
      },
      rig: {
        footprintHeightRatio: Number(args.footprint ?? 0.25),
        rdpEpsilon: Number(args.epsilon ?? 1.2),
        convexCollision: true
      },
      normal: {
        strength: Number(args.normalStrength ?? 2.8),
        bevelWeight: Number(args.bevelWeight ?? 0.65),
        invertY: Boolean(args.directx)
      }
    });

    const outDir = path.resolve(String(args.out || './spriteterrain-out'));
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `${raw.packName || 'pack'}.tres`), result.godotTres);
    fs.writeFileSync(path.join(outDir, `${raw.packName || 'pack'}.phaser.json`), result.phaserJson);
    fs.writeFileSync(path.join(outDir, `${raw.packName || 'pack'}.tsx`), result.tiledTsx);

    console.log(JSON.stringify({
      status: 'ok',
      outDir,
      spriteCount: result.entries.length,
      files: [`${raw.packName || 'pack'}.tres`, `${raw.packName || 'pack'}.phaser.json`, `${raw.packName || 'pack'}.tsx`]
    }, null, 2));
    return;
  }

  console.log(`SpriteTerrain CLI v0.4.0
Commands:
  spriteterrain palettes
  spriteterrain rig --manifest <file.json> [--palette twilight|<file.hex>] [--footprint 0.25] [--out ./export]`);
}

main();
