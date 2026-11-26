// SpriteTerrain v9.0 Core Engine — 47-Tile Blob Canonicalizer, Chamfered Physics Collisions,
// Deterministic World Generator, Godot 4.3+ (.tres / .tscn w/ tile_map_data / .gdshader), Tiled (.tsx / .tmj), Unity RuleTile

export function canonicalizeMask(raw) {
  let m = raw & (1 | 4 | 16 | 64);
  if ((m & 1) && (m & 4) && (raw & 2)) m |= 2;
  if ((m & 16) && (m & 4) && (raw & 8)) m |= 8;
  if ((m & 16) && (m & 64) && (raw & 32)) m |= 32;
  if ((m & 1) && (m & 64) && (raw & 128)) m |= 128;
  return m;
}

export const BLOB_47_MASKS = (() => {
  const s = new Set();
  for (let r = 0; r < 256; r++) s.add(canonicalizeMask(r));
  return Array.from(s).sort((a, b) => a - b);
})();

export const MASK_TO_IDX = new Map(BLOB_47_MASKS.map((m, i) => [m, i]));

export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTileCollisionPoly(mask, tileSize = 32, borderRatio = 0.20) {
  if (mask === 255) return null;
  const b = Math.round(tileSize * borderRatio);
  const ch = Math.max(2, Math.round(b * 0.55));
  const hasN = !!(mask & 1), hasE = !!(mask & 4), hasS = !!(mask & 16), hasW = !!(mask & 64);
  const x0 = hasW ? 0 : b, x1 = hasE ? tileSize : (tileSize - b);
  const y0 = hasN ? 0 : b, y1 = hasS ? tileSize : (tileSize - b);
  const pts = [];
  if (!hasN && !hasW) pts.push([x0, y0 + ch], [x0 + ch, y0]); else pts.push([x0, y0]);
  if (!hasN && !hasE) pts.push([x1 - ch, y0], [x1, y0 + ch]); else pts.push([x1, y0]);
  if (!hasS && !hasE) pts.push([x1, y1 - ch], [x1 - ch, y1]); else pts.push([x1, y1]);
  if (!hasS && !hasW) pts.push([x0 + ch, y1], [x0, y1 - ch]); else pts.push([x0, y1]);
  return pts;
}

export function generateWorldGrid(mapW = 28, mapH = 17, seed = 73104) {
  const rand = mulberry32(seed);
  const grid = new Uint8Array(mapW * mapH);
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const n2 = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const h = (a, b) => perm[(perm[a & 255] + (b & 255)) & 255] / 255;
    return (h(ix, iy) * (1 - u) + h(ix + 1, iy) * u) * (1 - v) + (h(ix, iy + 1) * (1 - u) + h(ix + 1, iy + 1) * u) * v;
  };
  for (let y = 0; y < mapH; y++) for (let x = 0; x < mapW; x++) {
    const v = n2(x / 5.4, y / 5.4) * 0.65 + n2(x / 2.7, y / 2.7) * 0.35;
    grid[y * mapW + x] = v > 0.45 ? 1 : 0;
  }
  let ry = Math.floor(mapH * 0.52);
  for (let x = 0; x < mapW; x++) {
    if (rand() < 0.42) ry = Math.max(3, Math.min(mapH - 4, ry + (rand() < 0.5 ? -1 : 1)));
    const halfW = (x > mapW * 0.35 && x < mapW * 0.65) ? 2 : 1;
    for (let dy = -halfW; dy <= halfW; dy++) {
      if (ry + dy >= 1 && ry + dy < mapH - 1) grid[(ry + dy) * mapW + x] = 0;
    }
  }
  // Connected-component puddle cleanup
  const vis = new Uint8Array(mapW * mapH);
  for (let i = 0; i < mapW * mapH; i++) {
    if (grid[i] !== 0 || vis[i]) continue;
    const comp = [i], q = [i]; vis[i] = 1;
    while (q.length) {
      const cur = q.pop(), cx = cur % mapW, cy = (cur / mapW) | 0;
      for (const [nx, ny] of [[cx-1,cy],[cx+1,cy],[cx,cy-1],[cx,cy+1]]) {
        if (nx >= 0 && ny >= 0 && nx < mapW && ny < mapH) {
          const ni = ny * mapW + nx;
          if (grid[ni] === 0 && !vis[ni]) { vis[ni] = 1; comp.push(ni); q.push(ni); }
        }
      }
    }
    if (comp.length < 14) comp.forEach(idx => { grid[idx] = 1; });
  }
  return grid;
}

export function getCellMask(grid, mapW, mapH, x, y) {
  const isT = (cx, cy) => (cx < 0 || cy < 0 || cx >= mapW || cy >= mapH) ? true : grid[cy * mapW + cx] === 1;
  let raw = 0;
  if (isT(x, y-1)) raw |= 1; if (isT(x+1, y-1)) raw |= 2; if (isT(x+1, y)) raw |= 4; if (isT(x+1, y+1)) raw |= 8;
  if (isT(x, y+1)) raw |= 16; if (isT(x-1, y+1)) raw |= 32; if (isT(x-1, y)) raw |= 64; if (isT(x-1, y-1)) raw |= 128;
  return canonicalizeMask(raw);
}

export function encodeGodot43TileMapData(grid, mapW, mapH) {
  const bytes = [0, 0]; // Format v0 little-endian header
  const pushU16 = v => { const u = v & 0xFFFF; bytes.push(u & 0xFF, (u >> 8) & 0xFF); };
  for (let y = 0; y < mapH; y++) for (let x = 0; x < mapW; x++) {
    const tid = grid[y * mapW + x] === 1 ? (MASK_TO_IDX.get(getCellMask(grid, mapW, mapH, x, y)) ?? 46) : 47;
    pushU16(x); pushU16(y); pushU16(0); pushU16(tid % 12); pushU16(Math.floor(tid / 12)); pushU16(0);
  }
  return bytes;
}

export function genGodot4Tres({ tileSize = 32, projection = 'topdown', borderRatio = 0.20 } = {}) {
  const peer = [[1,'top_side'],[2,'top_right_corner'],[4,'right_side'],[8,'bottom_right_corner'],[16,'bottom_side'],[32,'bottom_left_corner'],[64,'left_side'],[128,'top_left_corner']];
  const tiles = BLOB_47_MASKS.map((mask, idx) => {
    const col = idx % 12, row = Math.floor(idx / 12);
    const lines = [`${col}:${row}/0 = 0`, `${col}:${row}/0/terrain_set = 0`, `${col}:${row}/0/terrain = 0`];
    peer.forEach(([b, n]) => { if (mask & b) lines.push(`${col}:${row}/0/terrains_peering_bit/${n} = 0`); });
    const poly = getTileCollisionPoly(mask, tileSize, borderRatio);
    if (poly) {
      const pts = poly.map(([x, y]) => `${x - tileSize/2}, ${y - tileSize/2}`).join(', ');
      lines.push(`${col}:${row}/0/physics_layer_0/polygon_0/points = PackedVector2Array(${pts})`);
    }
    return lines.join('\n');
  }).join('\n');

  const shapeBlock = projection === 'iso'
    ? `tile_shape = 1\ntile_size = Vector2i(${tileSize * 2}, ${tileSize})`
    : `tile_size = Vector2i(${tileSize}, ${tileSize})`;

  return `[gd_resource type="TileSet" load_steps=5 format=3]

[ext_resource type="Texture2D" path="res://assets/spriteterrain_47blob_${tileSize}px.png" id="1_diffuse"]
[ext_resource type="Texture2D" path="res://assets/spriteterrain_47blob_${tileSize}px_normal.png" id="2_normal"]

[sub_resource type="CanvasTexture" id="CanvasTexture_hd2d"]
diffuse_texture = ExtResource("1_diffuse")
normal_texture = ExtResource("2_normal")
texture_filter = 1

[sub_resource type="TileSetAtlasSource" id="TileSetAtlasSource_blob47"]
resource_name = "SpriteTerrain_Living47"
texture = SubResource("CanvasTexture_hd2d")
texture_region_size = Vector2i(${tileSize}, ${tileSize})
${tiles}
11:3/0 = 0

[resource]
${shapeBlock}
physics_layer_0/collision_layer = 1
terrain_set_0/mode = 0
terrain_set_0/terrain_0/name = "MeadowGrass"
terrain_set_0/terrain_0/color = Color(0.24, 0.72, 0.44, 1)
terrain_set_0/terrain_1/name = "DirtPath"
terrain_set_0/terrain_1/color = Color(0.68, 0.46, 0.28, 1)
terrain_set_0/terrain_2/name = "HighlandCliff"
terrain_set_0/terrain_2/color = Color(0.45, 0.56, 0.36, 1)
sources/0 = SubResource("TileSetAtlasSource_blob47")`;
}

export function genGodotWaterShader({ waterSpeed = 1.0 } = {}) {
  return `// SpriteTerrain v9.0 — Godot 4 Living Water Shader (canvas_item)
shader_type canvas_item;

uniform float flow_speed : hint_range(0.0, 3.0) = ${waterSpeed.toFixed(2)};
uniform vec4 shallow_color : source_color = vec4(0.24, 0.81, 0.78, 1.0);
uniform vec4 deep_color : source_color = vec4(0.05, 0.24, 0.41, 1.0);
uniform vec4 glint_color : source_color = vec4(1.0, 0.91, 0.66, 1.0);

float wave_hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wave_noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wave_hash(i), wave_hash(i + vec2(1.0, 0.0)), f.x), mix(wave_hash(i + vec2(0.0, 1.0)), wave_hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void fragment() {
  float t = TIME * flow_speed;
  vec2 distort = vec2(sin(UV.y * 24.0 + t * 2.2), cos(UV.x * 20.0 - t * 1.7)) * 0.004;
  vec4 tex = texture(TEXTURE, fract(UV + vec2(t * 0.05, t * 0.025) + distort));
  float w1 = wave_noise(UV * vec2(18.0, 26.0) + vec2(t * 1.1, t * 0.5));
  float w2 = wave_noise(UV * vec2(15.0, 22.0) - vec2(t * 0.8, t * 0.6) + vec2(4.1, 1.9));
  float caustic = max(0.0, 1.0 - abs(w1 - w2) * 3.6 - 0.54);
  float glint = smoothstep(0.56, 0.66, w1 * w2);
  vec3 col = mix(deep_color.rgb, shallow_color.rgb, tex.g * 0.65 + 0.25) + vec3(0.58, 0.96, 0.88) * caustic * 0.55;
  COLOR = vec4(mix(col, glint_color.rgb, glint * 0.48), tex.a);
}`;
}

export function genGodot4Tscn({ grid, mapW = 28, mapH = 17, tileSize = 32, seed = 73104, waterSpeed = 1.0 } = {}) {
  const g = grid || generateWorldGrid(mapW, mapH, seed);
  const bytes = encodeGodot43TileMapData(g, mapW, mapH);
  return `[gd_scene load_steps=5 format=3]

[ext_resource type="TileSet" path="res://godot/godot4_hd2d_terrainset_${tileSize}px.tres" id="1_tileset"]
[ext_resource type="Shader" path="res://godot/godot4_living_water.gdshader" id="2_water_shader"]
[ext_resource type="Texture2D" path="res://assets/spriteterrain_47blob_${tileSize}px.png" id="3_water_tex"]

[sub_resource type="ShaderMaterial" id="ShaderMaterial_water"]
shader = ExtResource("2_water_shader")
shader_parameter/flow_speed = ${waterSpeed.toFixed(2)}

[node name="SpriteTerrainWorld_${seed}" type="Node2D"]

[node name="WaterBackdrop" type="TextureRect" parent="."]
material = SubResource("ShaderMaterial_water")
offset_right = ${mapW * tileSize}.0
offset_bottom = ${mapH * tileSize}.0
texture = ExtResource("3_water_tex")
stretch_mode = 1

[node name="TerrainLayer" type="TileMapLayer" parent="."]
tile_map_data = PackedByteArray(${bytes.join(', ')})
tile_set = ExtResource("1_tileset")
y_sort_enabled = true

[node name="SunLight2D" type="DirectionalLight2D" parent="."]
rotation = 0.611
color = Color(1, 0.84, 0.56, 1)
energy = 0.85
shadow_enabled = true
`;
}

export function genTiledTsx({ tileSize = 32, borderRatio = 0.20 } = {}) {
  const collTiles = BLOB_47_MASKS.map((m, i) => {
    const poly = getTileCollisionPoly(m, tileSize, borderRatio);
    if (!poly) return '';
    return ` <tile id="${i}"><objectgroup draworder="index"><object id="1" x="0" y="0"><polygon points="${poly.map(([x,y])=>`${x},${y}`).join(' ')}"/></object></objectgroup></tile>`;
  }).filter(Boolean).join('\n');
  const wang = BLOB_47_MASKS.map((m, i) => `   <wangtile tileid="${i}" wangid="${[(m&1)?1:0,(m&2)?1:0,(m&4)?1:0,(m&8)?1:0,(m&16)?1:0,(m&32)?1:0,(m&64)?1:0,(m&128)?1:0].join(',')}"/>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<tileset version="1.10" name="spriteterrain_47blob" tilewidth="${tileSize}" tileheight="${tileSize}" tilecount="48" columns="12">\n <image source="spriteterrain_47blob_${tileSize}px.png" width="${12*tileSize}" height="${4*tileSize}"/>\n${collTiles}\n <wangsets>\n  <wangset name="TopTerrain_Blob47" type="mixed" tile="46">\n   <wangcolor name="TopTerrain" color="#10b981" tile="46" probability="1"/>\n${wang}\n  </wangset>\n </wangsets>\n</tileset>`;
}

export function genTiledTmj({ grid, mapW = 28, mapH = 17, tileSize = 32, seed = 73104, projection = 'topdown' } = {}) {
  const g = grid || generateWorldGrid(mapW, mapH, seed);
  const data = [];
  for (let y = 0; y < mapH; y++) for (let x = 0; x < mapW; x++) {
    data.push((g[y * mapW + x] === 1 ? (MASK_TO_IDX.get(getCellMask(g, mapW, mapH, x, y)) ?? 46) : 47) + 1);
  }
  return JSON.stringify({
    compressionlevel: -1, height: mapH, infinite: false,
    orientation: projection === 'iso' ? 'isometric' : 'orthogonal',
    renderorder: 'right-down', tiledversion: '1.10.2', tileheight: tileSize, tilewidth: tileSize,
    type: 'map', version: '1.10', width: mapW,
    tilesets: [{ firstgid: 1, source: `spriteterrain_47blob_${tileSize}px.tsx` }],
    layers: [{ id: 1, name: 'Terrain', type: 'tilelayer', visible: true, opacity: 1, x: 0, y: 0, width: mapW, height: mapH, data }]
  }, null, 2);
}

export function genUnityRuleTile({ tileSize = 32 } = {}) {
  return JSON.stringify({
    generator: 'SpriteTerrain v9.0',
    format: 'Unity_2D_RuleTile_47Blob',
    tileSizePx: tileSize,
    spriteSheet: `spriteterrain_47blob_${tileSize}px.png`,
    columns: 12, rows: 4,
    ruleCount: BLOB_47_MASKS.length,
    m_TilingRules: BLOB_47_MASKS.map((m, idx) => ({
      tileIndex: idx,
      atlasCoord: [idx % 12, Math.floor(idx / 12)],
      neighbors_8way: { NW:(m&128)?1:2, N:(m&1)?1:2, NE:(m&2)?1:2, W:(m&64)?1:2, E:(m&4)?1:2, SW:(m&32)?1:2, S:(m&16)?1:2, SE:(m&8)?1:2 },
      colliderType: m === 255 ? 'None' : 'Grid'
    }))
  }, null, 2);
}

export function genLdtkJson({ grid, mapW = 28, mapH = 17, tileSize = 32, seed = 73104 } = {}) {
  const g = grid || generateWorldGrid(mapW, mapH, seed);
  const intGridCsv = [], autoLayerTiles = [];
  for (let y = 0; y < mapH; y++) for (let x = 0; x < mapW; x++) {
    const isLand = g[y * mapW + x] === 1;
    intGridCsv.push(isLand ? 1 : 2);
    const tid = isLand ? (MASK_TO_IDX.get(getCellMask(g, mapW, mapH, x, y)) ?? 46) : 47;
    autoLayerTiles.push({ px: [x * tileSize, y * tileSize], src: [(tid % 12) * tileSize, Math.floor(tid / 12) * tileSize], f: 0, t: tid, d: [y * mapW + x] });
  }
  return JSON.stringify({
    jsonVersion: '1.5.3', defaultGridSize: tileSize,
    defs: { tilesets: [{ uid: 1, identifier: 'SpriteTerrain_Blob47', relPath: `../assets/spriteterrain_47blob_${tileSize}px.png`, pxWid: 12 * tileSize, pxHei: 4 * tileSize, tileGridSize: tileSize }] },
    levels: [{ uid: 100, identifier: `World_${seed}`, pxWid: mapW * tileSize, pxHei: mapH * tileSize, layerInstances: [{ __identifier: 'Terrain', __type: 'IntGrid', __cWid: mapW, __cHei: mapH, __gridSize: tileSize, intGridCsv, autoLayerTiles }] }]
  }, null, 2);
}
