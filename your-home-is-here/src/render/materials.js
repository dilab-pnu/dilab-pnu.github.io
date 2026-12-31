// Your Home Is Here — block textures, block materials and the geometries every block-like mesh shares.
//
// createMaterials() runs once per game. It fills the live bindings below, so the exported helpers
// and `blockMaterials` are ready for the other render modules after that call.

import { getEngine, markShared } from "../engine.js";

let THREE = null;
let blockMaterials = {};

// Block materials use vertexColors for baked AO, so any other geometry drawn with them needs white.
function ensureWhiteVertexColors(geo) {
  if (!geo || !geo.attributes || !geo.attributes.position) return geo;
  const count = geo.attributes.position.count;
  const col = new Float32Array(count * 3);
  col.fill(1);
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

function getBlockFaceMaterial(blockId, faceIdx) {
  const bm = blockMaterials[blockId];
  if (!bm) return null;
  return Array.isArray(bm) ? bm[faceIdx] : bm;
}

// Plain 16x16 noise tile, drawn only when the engine has no PBR preset generator.
function makePixelTex(baseHex) {
  const cv = document.createElement("canvas");
  cv.width = 16;
  cv.height = 16;
  const ctx = cv.getContext("2d");
  const num = parseInt(baseHex.replace("#", ""), 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = Math.sin((x * 31 + y * 17 + 3) * 12.9898) * 43758.5453;
      const d = (n - Math.floor(n) - 0.5) * 24;
      const channel = (shift) => Math.max(0, Math.min(255, Math.round(((num >> shift) & 255) + d)));
      ctx.fillStyle = `rgb(${channel(16)},${channel(8)},${channel(0)})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
  return { tex, cv };
}

// L-shaped two-step stair that climbs toward -X, like the west stairwell.
function createStairGeo() {
  const bottom = new THREE.BoxGeometry(1, 0.5, 1);
  bottom.translate(0, -0.25, 0);
  const upper = new THREE.BoxGeometry(0.5, 0.5, 1);
  upper.translate(-0.25, 0.25, 0);
  const parts = [bottom.toNonIndexed(), upper.toNonIndexed()];

  const merged = new THREE.BufferGeometry();
  [["position", 3], ["normal", 3], ["uv", 2]].forEach(([name, size]) => {
    const a = parts[0].attributes[name].array;
    const b = parts[1].attributes[name].array;
    const joined = new Float32Array(a.length + b.length);
    joined.set(a, 0);
    joined.set(b, a.length);
    merged.setAttribute(name, new THREE.BufferAttribute(joined, size));
  });
  [bottom, upper, ...parts].forEach((geo) => geo.dispose());
  return merged;
}

// 4x4 atlas of window panes. The tile index is a mask of the edges that need a mullion.
function createConnectedGlassMaterial() {
  const tile = 64;
  const cv = document.createElement("canvas");
  cv.width = tile * 4;
  cv.height = tile * 4;
  const ctx = cv.getContext("2d");
  for (let mask = 0; mask < 16; mask++) {
    const ox = (mask & 3) * tile;
    const oy = (mask >> 2) * tile;
    const g = ctx.createLinearGradient(ox, oy, ox + tile, oy + tile);
    g.addColorStop(0, "rgba(204, 238, 255, 0.44)");
    g.addColorStop(0.5, "rgba(180, 224, 248, 0.28)");
    g.addColorStop(1, "rgba(224, 244, 255, 0.42)");
    ctx.fillStyle = g;
    ctx.fillRect(ox, oy, tile, tile);
    ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
    ctx.beginPath();
    ctx.moveTo(ox + 8, oy + 8);
    ctx.lineTo(ox + 26, oy + 8);
    ctx.lineTo(ox + 8, oy + 26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#334155";
    if (mask & 1) ctx.fillRect(ox, oy, tile, 5); // top
    if (mask & 2) ctx.fillRect(ox + tile - 5, oy, 5, tile); // right
    if (mask & 4) ctx.fillRect(ox, oy + tile - 5, tile, 5); // bottom
    if (mask & 8) ctx.fillRect(ox, oy, 5, tile); // left
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
  return new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    opacity: 0.46,
    roughness: 0.15,
    metalness: 0.20,
    envMapIntensity: 0.90,
    depthWrite: false
  });
}

// Hotbar icons of the three tools that are not blocks: [colour, x, y, w, h] on a 16x16 canvas.
const TOOL_ICONS = {
  hand: [
    ["#f2c9a8", 5, 6, 6, 7], ["#f2c9a8", 4, 3, 2, 5], ["#f2c9a8", 6, 2, 2, 5], ["#f2c9a8", 8, 2, 2, 5],
    ["#f2c9a8", 10, 3, 2, 5], ["#f2c9a8", 3, 8, 2, 4], ["#d9a079", 5, 11, 6, 2]
  ],
  pebble: [["#64748b", 4, 5, 8, 6], ["#64748b", 5, 4, 6, 8], ["#94a3b8", 5, 5, 4, 3], ["#475569", 7, 9, 4, 2]],
  gun: [
    ["#1e293b", 2, 5, 11, 3], ["#1e293b", 11, 6, 3, 2], ["#1e293b", 3, 8, 3, 5], ["#475569", 3, 5, 9, 1],
    ["#f59e0b", 13, 6, 1, 1]
  ]
};

function drawToolIcon(rects) {
  const cv = document.createElement("canvas");
  cv.width = 16;
  cv.height = 16;
  const ctx = cv.getContext("2d");
  rects.forEach(([color, x, y, w, h]) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  });
  return cv;
}

function createMaterials() {
  THREE = getEngine().THREE;
  const core = getEngine().core;
  const hasPbr = Boolean(core && typeof core.getPbrTextureSet === "function");
  let gfxQuality = core && core.getGraphicsQuality ? core.getGraphicsQuality() : "high";

  const textures = {};
  function makePbrOrFallback(presetId, fallbackHex) {
    if (!hasPbr) return makePixelTex(fallbackHex);
    const set = core.getPbrTextureSet(presetId);
    return { tex: set.map, cv: set.canvas, pbr: set };
  }

  textures.dirt = makePbrOrFallback("dirt", "#78533a");
  textures.grassTop = makePbrOrFallback("grassTop", "#43943c");
  textures.grassSide = makePbrOrFallback("grassSide", "#78533a");
  textures.stone = makePbrOrFallback("stone", "#7c8591");
  textures.woodSide = makePbrOrFallback("woodSide", "#694a2e");
  textures.woodTop = makePbrOrFallback("woodTop", "#b8905c");
  textures.planks = makePbrOrFallback("planks", "#b58954");
  textures.brick = makePbrOrFallback("brick", "#9f3636");
  textures.glass = makePbrOrFallback("glass", "#bae6fd");
  textures.lantern = makePbrOrFallback("lantern", "#fef08a");
  textures.plaster = makePbrOrFallback("plaster", "#e5eaef");
  textures.wood_panel = makePbrOrFallback("wood_panel", "#6f4931");
  textures.stairs = makePbrOrFallback("stairs", "#cbd5e1");
  textures.beige = makePbrOrFallback("beige", "#e6dcc8");
  textures.leaves = makePbrOrFallback("leaves", "#2d6a34");
  textures.dark_oak = makePbrOrFallback("dark_oak", "#4b3222");
  textures.marble = makePbrOrFallback("marble", "#f1f5f9");
  textures.slate_tile = makePbrOrFallback("slate_tile", "#334155");
  textures.carpet_teal = makePbrOrFallback("carpet_teal", "#0f766e");
  textures.carpet_cream = makePbrOrFallback("carpet_cream", "#efe5d1");
  textures.bookshelf = makePbrOrFallback("bookshelf", "#8b5a2b");
  textures.concrete_gray = makePbrOrFallback("concrete_gray", "#64748b");
  textures.terracotta = makePbrOrFallback("terracotta", "#b86b52");
  textures.gold_block = makePbrOrFallback("gold_block", "#eab308");
  textures.copper_block = makePbrOrFallback("copper_block", "#c26d48");
  textures.moss_stone = makePbrOrFallback("moss_stone", "#737b85");
  textures.sand = makePbrOrFallback("sand", "#e7d4a5");
  textures.door_block = makePbrOrFallback("door_block", "#7c4a2d");
  textures.ore_iron = makePbrOrFallback("ore_iron", "#64748b");
  textures.ore_lithium = makePbrOrFallback("ore_lithium", "#38bdf8");
  textures.ore_gold = makePbrOrFallback("ore_gold", "#facc15");
  textures.exposed_concrete = makePbrOrFallback("exposed_concrete", "#8e9296");
  textures.polished_concrete = makePbrOrFallback("polished_concrete", "#b4b8ba");
  textures.aluminum_panel = makePbrOrFallback("aluminum_panel", "#c3c8cc");
  textures.wall_slate_blue = makePbrOrFallback("wall_slate_blue", "#5f7a96");
  textures.wall_teal = makePbrOrFallback("wall_teal", "#4f8a87");
  textures.tile_white = makePbrOrFallback("tile_white", "#e8e9e6");
  textures.tile_gray = makePbrOrFallback("tile_gray", "#8f9497");
  textures.tile_black = makePbrOrFallback("tile_black", "#2f3236");
  textures.terrazzo = makePbrOrFallback("terrazzo", "#d6d3cc");
  textures.lab_epoxy = makePbrOrFallback("lab_epoxy", "#6f8a78");
  textures.oak_floor = makePbrOrFallback("oak_floor", "#b89468");
  textures.frosted_glass = makePbrOrFallback("frosted_glass", "#dfe8ec");
  textures.steel_grating = makePbrOrFallback("steel_grating", "#7c8389");
  textures.led_panel = makePbrOrFallback("led_panel", "#f4f6f7");
  textures.acoustic_ceiling = makePbrOrFallback("acoustic_ceiling", "#e4e2dc");
  textures.asphalt = makePbrOrFallback("asphalt_plain", "#3a3d40");
  textures.road_line_h = makePbrOrFallback("road_line_h", "#3a3d40");
  textures.road_line_v = makePbrOrFallback("road_line_v", "#3a3d40");

  function makeMat(texObj, opts) {
    const cfg = opts || {};
    const pbr = texObj && texObj.pbr ? texObj.pbr : null;
    const isLow = gfxQuality === "low";
    const fallbackRoughness = cfg.roughness != null ? cfg.roughness : 0.86;
    const highRoughness = (pbr && pbr.roughnessMap) ? 1.0 : fallbackRoughness;
    const envInt = pbr ? pbr.envMapIntensity : (cfg.envMapIntensity != null ? cfg.envMapIntensity : 0.42);
    const matOpts = {
      map: texObj.tex,
      roughness: isLow ? fallbackRoughness : highRoughness,
      metalness: cfg.metalness != null ? cfg.metalness : (pbr ? pbr.metalness : 0.02),
      envMapIntensity: isLow ? 0.0 : envInt,
      transparent: Boolean(cfg.transparent),
      opacity: cfg.opacity != null ? cfg.opacity : cfg.transparent ? 0.58 : 1,
      emissive: cfg.emissive ? new THREE.Color(cfg.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: cfg.emissiveIntensity || 0,
      vertexColors: true
    };
    if (pbr && pbr.normalMap) {
      matOpts.normalMap = isLow ? null : pbr.normalMap;
      matOpts.normalScale = new THREE.Vector2(pbr.normalScale, pbr.normalScale);
    }
    if (pbr && pbr.roughnessMap) {
      matOpts.roughnessMap = isLow ? null : pbr.roughnessMap;
    }
    const mat = markShared(new THREE.MeshStandardMaterial(matOpts));
    if (pbr) {
      mat.userData.__pbrBackup = {
        normalMap: pbr.normalMap || null,
        roughnessMap: pbr.roughnessMap || null,
        highRoughness,
        fallbackRoughness,
        envMapIntensity: envInt
      };
    }
    return mat;
  }

  const grassSideMat = makeMat(textures.grassSide, { roughness: 0.94, metalness: 0.0, envMapIntensity: 0.65 });
  const grassTopMat = makeMat(textures.grassTop, { roughness: 0.95, metalness: 0.0, envMapIntensity: 0.6 });
  const dirtMat = makeMat(textures.dirt, { roughness: 0.95, metalness: 0.0, envMapIntensity: 0.6 });
  const woodSideMat = makeMat(textures.woodSide, { roughness: 0.84, metalness: 0.02 });
  const woodTopMat = makeMat(textures.woodTop, { roughness: 0.84, metalness: 0.02 });

  blockMaterials = {
    grass: [grassSideMat, grassSideMat, grassTopMat, dirtMat, grassSideMat, grassSideMat],
    dirt: dirtMat,
    stone: makeMat(textures.stone, { roughness: 0.88, metalness: 0.04, envMapIntensity: 0.78 }),
    wood: [woodSideMat, woodSideMat, woodTopMat, woodTopMat, woodSideMat, woodSideMat],
    planks: makeMat(textures.planks, { roughness: 0.72, metalness: 0.03 }),
    brick: makeMat(textures.brick, { roughness: 0.86, metalness: 0.03 }),
    glass: makeMat(textures.glass, { transparent: true, opacity: 0.54, roughness: 0.08, metalness: 0.16, envMapIntensity: 1.45 }),
    lantern: makeMat(textures.lantern, { emissive: 0xfde047, emissiveIntensity: 1.15, roughness: 0.25, metalness: 0.12, envMapIntensity: 1.1 }),
    plaster: makeMat(textures.plaster, { roughness: 0.82, metalness: 0.02 }),
    wood_panel: makeMat(textures.wood_panel, { roughness: 0.58, metalness: 0.04, envMapIntensity: 0.95 }),
    stairs: makeMat(textures.stairs, { roughness: 0.78, metalness: 0.06 }),
    beige: makeMat(textures.beige, { roughness: 0.80, metalness: 0.02 }),
    leaves: makeMat(textures.leaves, { roughness: 0.92, metalness: 0.0, envMapIntensity: 0.6 }),
    dark_oak: makeMat(textures.dark_oak, { roughness: 0.62, metalness: 0.04, envMapIntensity: 0.9 }),
    marble: makeMat(textures.marble, { roughness: 0.18, metalness: 0.06, envMapIntensity: 1.15 }),
    slate_tile: makeMat(textures.slate_tile, { roughness: 0.42, metalness: 0.14, envMapIntensity: 1.05 }),
    carpet_teal: makeMat(textures.carpet_teal, { roughness: 0.96, metalness: 0.0, envMapIntensity: 0.5 }),
    carpet_cream: makeMat(textures.carpet_cream, { roughness: 0.96, metalness: 0.0, envMapIntensity: 0.5 }),
    bookshelf: makeMat(textures.bookshelf, { roughness: 0.72, metalness: 0.03 }),
    concrete_gray: makeMat(textures.concrete_gray, { roughness: 0.90, metalness: 0.04, envMapIntensity: 0.75 }),
    terracotta: makeMat(textures.terracotta, { roughness: 0.78, metalness: 0.02 }),
    gold_block: makeMat(textures.gold_block, { roughness: 0.22, metalness: 0.88, envMapIntensity: 1.4 }),
    copper_block: makeMat(textures.copper_block, { roughness: 0.30, metalness: 0.82, envMapIntensity: 1.3 }),
    moss_stone: makeMat(textures.moss_stone, { roughness: 0.90, metalness: 0.02 }),
    sand: makeMat(textures.sand, { roughness: 0.95, metalness: 0.0, envMapIntensity: 0.6 }),
    door_block: makeMat(textures.door_block, { roughness: 0.72, metalness: 0.06 }),
    ore_iron: makeMat(textures.ore_iron, { roughness: 0.72, metalness: 0.35 }),
    ore_lithium: makeMat(textures.ore_lithium, { emissive: 0x0284c7, emissiveIntensity: 0.38, roughness: 0.55, metalness: 0.25 }),
    ore_gold: makeMat(textures.ore_gold, { emissive: 0xca8a04, emissiveIntensity: 0.38, roughness: 0.42, metalness: 0.65 }),
    exposed_concrete: makeMat(textures.exposed_concrete, { roughness: 0.90, metalness: 0.02, envMapIntensity: 0.7 }),
    polished_concrete: makeMat(textures.polished_concrete, { roughness: 0.40, metalness: 0.04, envMapIntensity: 0.95 }),
    aluminum_panel: makeMat(textures.aluminum_panel, { roughness: 0.40, envMapIntensity: 1.1 }),
    wall_slate_blue: makeMat(textures.wall_slate_blue, { roughness: 0.84, metalness: 0.0 }),
    wall_teal: makeMat(textures.wall_teal, { roughness: 0.84, metalness: 0.0 }),
    tile_white: makeMat(textures.tile_white, { roughness: 0.40, metalness: 0.02, envMapIntensity: 1.0 }),
    tile_gray: makeMat(textures.tile_gray, { roughness: 0.40, metalness: 0.02, envMapIntensity: 1.0 }),
    tile_black: makeMat(textures.tile_black, { roughness: 0.40, metalness: 0.02, envMapIntensity: 1.0 }),
    terrazzo: makeMat(textures.terrazzo, { roughness: 0.40, metalness: 0.02, envMapIntensity: 1.0 }),
    lab_epoxy: makeMat(textures.lab_epoxy, { roughness: 0.42, metalness: 0.02, envMapIntensity: 0.95 }),
    oak_floor: makeMat(textures.oak_floor, { roughness: 0.64, metalness: 0.03, envMapIntensity: 0.9 }),
    frosted_glass: makeMat(textures.frosted_glass, { transparent: true, opacity: 0.82, roughness: 0.60, metalness: 0.04, envMapIntensity: 0.8 }),
    steel_grating: makeMat(textures.steel_grating, { roughness: 0.45, envMapIntensity: 1.0 }),
    led_panel: makeMat(textures.led_panel, { emissive: 0xf2f5f7, emissiveIntensity: 0.95, roughness: 0.60, metalness: 0.02 }),
    acoustic_ceiling: makeMat(textures.acoustic_ceiling, { roughness: 0.95, metalness: 0.0, envMapIntensity: 0.5 }),
    asphalt: makeMat(textures.asphalt, { roughness: 0.94, metalness: 0.0, envMapIntensity: 0.5 }),
    road_line_h: makeMat(textures.road_line_h, { roughness: 0.90, metalness: 0.0, envMapIntensity: 0.5 }),
    road_line_v: makeMat(textures.road_line_v, { roughness: 0.90, metalness: 0.0, envMapIntensity: 0.5 })
  };
  // Translucent and cutout blocks: frosted glass blends without writing depth, grating uses an alpha cutout.
  blockMaterials.frosted_glass.depthWrite = false;
  blockMaterials.steel_grating.transparent = false;
  blockMaterials.steel_grating.alphaTest = 0.5;
  blockMaterials.steel_grating.side = THREE.DoubleSide;
  // Only the diffuser glows; the aluminum frame stays dark.
  blockMaterials.led_panel.emissiveMap = textures.led_panel.tex;

  const glassConnectedMat = markShared(createConnectedGlassMaterial());
  const gunMat = markShared(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.72 }));

  const boxGeo = ensureWhiteVertexColors(new THREE.BoxGeometry(1, 1, 1));
  const stairGeo = ensureWhiteVertexColors(createStairGeo());
  const pebbleGeo = ensureWhiteVertexColors(new THREE.SphereGeometry(0.11, 10, 8));
  [boxGeo, stairGeo, pebbleGeo].forEach(markShared);

  // Canvas per block or tool id, copied into the hotbar and the block menu.
  const previewTexById = {};
  Object.keys(TOOL_ICONS).forEach((id) => {
    previewTexById[id] = drawToolIcon(TOOL_ICONS[id]);
  });
  Object.keys(blockMaterials).forEach((id) => {
    const source = id === "grass" ? textures.grassSide : id === "wood" ? textures.woodSide : textures[id];
    previewTexById[id] = source.cv;
  });

  const uniqueMaterials = new Set();
  Object.values(blockMaterials).forEach((bm) => {
    (Array.isArray(bm) ? bm : [bm]).forEach((mat) => uniqueMaterials.add(mat));
  });

  // Swaps the PBR maps in or out in place, so built chunks keep their material references.
  function applyQuality(level) {
    gfxQuality = level === "low" ? "low" : "high";
    const isLow = gfxQuality === "low";
    uniqueMaterials.forEach((mat) => {
      const bk = mat.userData.__pbrBackup;
      if (!bk) return;
      const wantNormal = isLow ? null : bk.normalMap;
      const wantRoughMap = isLow ? null : bk.roughnessMap;
      const wantRough = isLow ? bk.fallbackRoughness : bk.highRoughness;
      const wantEnv = isLow ? 0.0 : bk.envMapIntensity;
      if (
        mat.normalMap === wantNormal &&
        mat.roughnessMap === wantRoughMap &&
        mat.roughness === wantRough &&
        mat.envMapIntensity === wantEnv
      ) return;
      mat.normalMap = wantNormal;
      mat.roughnessMap = wantRoughMap;
      mat.roughness = wantRough;
      mat.envMapIntensity = wantEnv;
      mat.needsUpdate = true;
    });
  }

  function dispose() {
    uniqueMaterials.forEach((mat) => mat.dispose());
    uniqueMaterials.clear();
    // PBR preset textures belong to the engine's own cache; only the plain fallback tiles are ours.
    if (!hasPbr) Object.values(textures).forEach((entry) => entry.tex.dispose());
    glassConnectedMat.map.dispose();
    glassConnectedMat.dispose();
    gunMat.dispose();
    [boxGeo, stairGeo, pebbleGeo].forEach((geo) => geo.dispose());
    blockMaterials = {};
  }

  return {
    blockMaterials,
    glassConnectedMat,
    gunMat,
    boxGeo,
    stairGeo,
    pebbleGeo,
    previewTexById,
    getGraphicsQuality: () => gfxQuality,
    applyQuality,
    dispose
  };
}

export { createMaterials, getBlockFaceMaterial, ensureWhiteVertexColors, blockMaterials };
