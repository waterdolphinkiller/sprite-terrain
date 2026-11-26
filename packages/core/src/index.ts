export * from './oklab.js';
export * from './marchingSquares.js';
export * from './normalMap.js';
export * from './exporters.js';

import { harmonizeSprite, type HarmonizeOptions, type RGBAImage } from './oklab.js';
import { extractRigGeometry, type RigOptions, type RigGeometry } from './marchingSquares.js';
import { generateNormalMap, type NormalMapOptions } from './normalMap.js';
import { exportGodot4Tres, exportPhaser3RigJSON, exportTiledTsx, type PackedSpriteEntry } from './exporters.js';

export interface BatchInputSprite {
  id: string;
  name: string;
  image: RGBAImage;
}

export interface BatchPipelineOptions {
  packName: string;
  columns: number;
  harmonize: HarmonizeOptions;
  rig: RigOptions;
  normal: NormalMapOptions;
}

export interface BatchPipelineResult {
  entries: (PackedSpriteEntry & { diffuse: RGBAImage; normal: RGBAImage; removedBgPixels: number })[];
  godotTres: string;
  phaserJson: string;
  tiledTsx: string;
}

export function runBatchRigPipeline(inputs: BatchInputSprite[], opts: BatchPipelineOptions): BatchPipelineResult {
  const cols = Math.max(1, opts.columns);
  const entries = inputs.map((item, idx) => {
    const { image: diffuse, removedBgPixels } = harmonizeSprite(item.image, opts.harmonize);
    const rig: RigGeometry = extractRigGeometry(diffuse, opts.rig);
    const normal = generateNormalMap(diffuse, opts.normal);
    return {
      id: item.id,
      name: item.name,
      col: idx % cols,
      row: Math.floor(idx / cols),
      cellWidth: diffuse.width,
      cellHeight: diffuse.height,
      rig,
      diffuse,
      normal,
      removedBgPixels
    };
  });

  const cellWidth = entries[0]?.cellWidth ?? 32;
  const cellHeight = entries[0]?.cellHeight ?? 32;
  const meta = {
    packName: opts.packName,
    diffuseFile: `${opts.packName}_diffuse.png`,
    normalFile: `${opts.packName}_normal.png`,
    columns: cols,
    cellWidth,
    cellHeight,
    entries
  };

  return {
    entries,
    godotTres: exportGodot4Tres(meta),
    phaserJson: exportPhaser3RigJSON(meta),
    tiledTsx: exportTiledTsx(meta)
  };
}
