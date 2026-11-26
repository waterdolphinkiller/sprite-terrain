/**
 * SpriteTerrain Core — Production Engine Exporters
 * Outputs Godot 4 TileSet (.tres) with CanvasTexture Normal Map + Multi-Vertex Polygons,
 * Phaser 3 Atlas + Matter/Arcade Rig JSON, and Tiled (.tsx) XML.
 */
import type { RigGeometry, Point2D } from './marchingSquares.js';

export interface PackedSpriteEntry {
  id: string;
  name: string;
  col: number;
  row: number;
  cellWidth: number;
  cellHeight: number;
  rig: RigGeometry;
}

export interface ExportPackMeta {
  packName: string;
  diffuseFile: string;
  normalFile: string;
  columns: number;
  cellWidth: number;
  cellHeight: number;
  entries: PackedSpriteEntry[];
}

function toGodotPolygonArray(pts: Point2D[], w: number, h: number): string {
  const hw = w / 2, hh = h / 2;
  return pts.map(p => `${(p.x - hw).toFixed(1)}, ${(p.y - hh).toFixed(1)}`).join(', ');
}

/** Godot 4.x TileSet (.tres) with CanvasTexture (Diffuse + Normal Map) & Exact Marching Squares Polygons */
export function exportGodot4Tres(meta: ExportPackMeta): string {
  const occluderBlocks = meta.entries.map((e, i) => {
    const pts = toGodotPolygonArray(e.rig.occluderPolygon, e.cellWidth, e.cellHeight);
    return `[sub_resource type="OccluderPolygon2D" id="Occluder_${i}"]\npolygon = PackedVector2Array(${pts})`;
  }).join('\n\n');

  const tileEntries = meta.entries.map((e, i) => {
    const coord = `${e.col}:${e.row}`;
    const ySort = Math.round(e.rig.ySortOriginY - e.cellHeight / 2);
    const colPts = toGodotPolygonArray(e.rig.collisionPolygon, e.cellWidth, e.cellHeight);
    return [
      `${coord}/0 = 0`,
      `${coord}/0/y_sort_origin = ${ySort}`,
      e.rig.collisionPolygon.length >= 3
        ? `${coord}/0/physics_layer_0/polygon_0/points = PackedVector2Array(${colPts})`
        : `; ${coord} has no collision polygon`,
      e.rig.occluderPolygon.length >= 3
        ? `${coord}/0/occlusion_layer_0/polygon = SubResource("Occluder_${i}")`
        : ''
    ].filter(Boolean).join('\n');
  }).join('\n');

  return `[gd_resource type="TileSet" load_steps=${meta.entries.length + 5} format=3]

[ext_resource type="Texture2D" path="res://assets/${meta.diffuseFile}" id="1_diffuse"]
[ext_resource type="Texture2D" path="res://assets/${meta.normalFile}" id="2_normal"]

[sub_resource type="CanvasTexture" id="CanvasTexture_hd2d"]
diffuse_texture = ExtResource("1_diffuse")
normal_texture = ExtResource("2_normal")
texture_filter = 1

${occluderBlocks}

[sub_resource type="TileSetAtlasSource" id="TileSetAtlasSource_main"]
resource_name = "${meta.packName}"
texture = SubResource("CanvasTexture_hd2d")
texture_region_size = Vector2i(${meta.cellWidth}, ${meta.cellHeight})
${tileEntries}

[resource]
tile_size = Vector2i(${meta.cellWidth}, ${meta.cellHeight})
occlusion_layer_0/light_mask = 1
physics_layer_0/collision_layer = 1
sources/0 = SubResource("TileSetAtlasSource_main")
`;
}

/** Phaser 3 Multi-Atlas + 2.5D Rig JSON (supports Normal Map pipeline Light2D + polygon hitboxes) */
export function exportPhaser3RigJSON(meta: ExportPackMeta): string {
  const frames: Record<string, unknown> = {};
  for (const e of meta.entries) {
    frames[e.name] = {
      frame: { x: e.col * e.cellWidth, y: e.row * e.cellHeight, w: e.cellWidth, h: e.cellHeight },
      pivot: { x: 0.5, y: Number((e.rig.ySortOriginY / e.cellHeight).toFixed(3)) },
      collisionPolygon: e.rig.collisionPolygon,
      occluderPolygon: e.rig.occluderPolygon
    };
  }
  return JSON.stringify({
    generator: 'SpriteTerrain v1.0',
    textures: { diffuse: meta.diffuseFile, normalMap: meta.normalFile },
    cellSize: { w: meta.cellWidth, h: meta.cellHeight },
    frames
  }, null, 2);
}

/** Tiled (.tsx) Tileset XML with exact polygon collision shapes & ySortPivotY property */
export function exportTiledTsx(meta: ExportPackMeta): string {
  const rows = Math.ceil(meta.entries.length / meta.columns);
  const tilesXml = meta.entries.map((e, i) => {
    const ptsStr = e.rig.collisionPolygon.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    return `  <tile id="${i}">
    <properties>
      <property name="name" value="${e.name}"/>
      <property name="ySortPivotY" type="int" value="${e.rig.ySortOriginY}"/>
    </properties>
    <objectgroup draworder="index" id="2">
      <object id="1" name="collision" x="0" y="0">
        <polygon points="${ptsStr}"/>
      </object>
    </objectgroup>
  </tile>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<tileset version="1.10" tiledversion="1.10.2" name="${meta.packName}" tilewidth="${meta.cellWidth}" tileheight="${meta.cellHeight}" tilecount="${meta.entries.length}" columns="${meta.columns}">
  <image source="${meta.diffuseFile}" width="${meta.columns * meta.cellWidth}" height="${rows * meta.cellHeight}"/>
${tilesXml}
</tileset>`;
}
