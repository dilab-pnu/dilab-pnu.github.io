// Your Home Is Here — voxel world data: base terrain, Building 311 structure, edit diff with its
// per-chunk index, voxel raycast, and door / prop bounding boxes.
//
// A `world` is a plain cloneable record { worldId, diffMap, diffChunkIndex }. Its worldId never
// changes: switching worlds creates a new record, so a cached query can never read stale bounds.

import {
  BLOCK_ID_SET,
  BLOCK_MAP,
  CHUNK_SIZE,
  CREATIVE_REACH,
  isTransparentBlock
} from "../data/constants.js";
import {
  FLOOR_YS,
  ROOMS_META,
  WORLD_MIN_Y,
  WORLD_MAX_Y,
  findRoomEditAt,
  getWorldBounds,
  isLabBuildingZone,
  isPersonalWorldId
} from "../data/world-layout.js";

const AIR = "__AIR__";
const DELETED = "__DEL__";

// Highest y the generated world can fill, plus one empty layer for face culling.
const BUILDING_SCAN_TOP = 16;
const OUTDOOR_SCAN_TOP = 8;
const PERSONAL_SCAN_TOP = 4;

function kOf(x, y, z) {
  return `${x},${y},${z}`;
}

function parseKey(k) {
  const p = k.split(",");
  return [parseInt(p[0], 10), parseInt(p[1], 10), parseInt(p[2], 10)];
}

function chunkCoord(v) {
  return Math.floor(v / CHUNK_SIZE);
}

function chunkKey(cx, cz) {
  return `${cx},${cz}`;
}

// Chunks whose mesh can change when the block at (bx, bz) changes: its own chunk, the edge
// neighbours for face culling and the diagonal neighbour for corner ambient occlusion.
function getChunksTouchedBy(bx, bz) {
  const keys = new Set();
  for (const nx of [bx - 1, bx, bx + 1]) {
    for (const nz of [bz - 1, bz, bz + 1]) keys.add(chunkKey(chunkCoord(nx), chunkCoord(nz)));
  }
  return [...keys];
}

function hash2D(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function terrainHeightAt(x, z) {
  const dist = Math.hypot(x, z);
  if (dist < 70) return 2;
  const blend = Math.min(1, (dist - 70) / 18);
  const ridge = smoothNoise2D(x * 0.042 + 11.3, z * 0.042 - 7.1) * 9.5;
  const detail = smoothNoise2D(x * 0.115 - 3.7, z * 0.115 + 5.9) * 3.8;
  const targetH = 1 + ridge + detail;
  return Math.max(1, Math.min(7, Math.round(2 + blend * (targetH - 2))));
}

// Returns the pre-built structure of a world as key -> blockId (AIR carves terrain or walls away).
// Later writes win, so the section order below is significant.
function build311Building(worldId) {
  const map = new Map();
  const setBuild = (x, y, z, id) => map.set(kOf(x, y, z), id);

  if (isPersonalWorldId(worldId)) {
    // Return portal plaza of the 64x64 personal world
    for (let x = -3; x <= 3; x++) {
      for (let z = 8; z <= 13; z++) {
        const isBorder = Math.abs(x) === 3 || z === 8 || z === 13;
        setBuild(x, 2, z, isBorder ? "slate_tile" : "marble");
      }
    }
    setBuild(-3, 3, 13, "lantern");
    setBuild(3, 3, 13, "lantern");
    return map;
  }

  const bX0 = -18;
  const bX1 = 17;
  const bZ0 = -13;
  const bZ1 = 13;

  // 1) Floors and ceilings (1F y=3..6, 2F y=9..12, roof y=15)
  for (let x = bX0; x <= bX1; x++) {
    for (let z = bZ0; z <= bZ1; z++) {
      for (const sy of [1, 2, 7, 8, 13, 14]) setBuild(x, sy, z, "plaster");
      if (x === bX0 || x === bX1 || z === bZ0 || z === bZ1) setBuild(x, 15, z, "slate_tile");
    }
  }

  // 2) Double-thick walls across both floors
  for (const y of [3, 4, 5, 6, 9, 10, 11, 12]) {
    for (const wx of [-18, -17, -4, -3, 2, 3, 16, 17]) {
      const isOuterX = wx === bX0 || wx === bX1;
      for (let z = bZ0; z <= bZ1; z++) {
        if (z >= -1 && z <= 1) {
          if (wx === 16 || wx === 17) setBuild(wx, y, z, y <= 5 ? AIR : "glass");
          if ((wx === -18 || wx === -17) && (y === 6 || y === 12)) {
            setBuild(wx, y, z, wx === -18 ? "plaster" : "beige");
          }
          continue;
        }
        setBuild(wx, y, z, isOuterX ? "plaster" : "beige");
      }
    }
    for (let x = bX0; x <= bX1; x++) {
      const isCenterCore = x >= -10 && x <= 7;
      for (const wz of [-13, -12, -3, -2, 2, 3, 12, 13]) {
        const isOuterShell = wz === bZ0 || wz === bZ1;
        setBuild(x, y, wz, isOuterShell ? (isCenterCore ? "wood_panel" : "plaster") : "beige");
      }
    }
  }

  // 3) Central glass curtain wall and the south main entrance
  for (let x = -2; x <= 1; x++) {
    for (let y = 4; y <= 12; y++) {
      const isSlab = y === 7 || y === 8;
      setBuild(x, y, -12, isSlab ? "plaster" : "glass");
      setBuild(x, y, -13, "glass");
    }
    for (let y = 3; y <= 12; y++) {
      const isSlab = y === 7 || y === 8;
      setBuild(x, y, 12, y <= 5 ? AIR : isSlab ? "plaster" : "glass");
      setBuild(x, y, 13, y <= 5 ? AIR : "glass");
    }
    for (const py of [3, 4, 5, 9, 10, 11]) {
      setBuild(x, py, 2, AIR);
      setBuild(x, py, 3, AIR);
    }
  }

  // South entrance canopy and pillars
  for (let x = -3; x <= 2; x++) {
    setBuild(x, 6, 14, "slate_tile");
    setBuild(x, 6, 15, "slate_tile");
  }
  for (const py of [3, 4, 5]) {
    setBuild(-3, py, 15, "slate_tile");
    setBuild(2, py, 15, "slate_tile");
  }

  // 4) Doorways, corridor glazing, exterior glazing and ceiling lanterns of the eight rooms
  for (const r of ROOMS_META) {
    const isNorth = r.z0 < 0;
    const corrZIn = isNorth ? -3 : 3;
    const corrZOut = isNorth ? -2 : 2;
    const extZIn = isNorth ? -12 : 12;
    const extZOut = isNorth ? -13 : 13;
    const doorX = r.x0 + 5;

    for (const dy of [r.y0, r.y0 + 1]) {
      setBuild(doorX, dy, corrZIn, AIR);
      setBuild(doorX, dy, corrZOut, AIR);
    }
    for (const gx of [r.x0 + 2, r.x0 + 3, r.x0 + 8, r.x0 + 9]) {
      setBuild(gx, r.y0 + 1, corrZIn, "glass");
      setBuild(gx, r.y0 + 1, corrZOut, "glass");
    }
    for (const gx of [r.x0 + 2, r.x0 + 4, r.x0 + 7, r.x0 + 9]) {
      for (const gy of [r.y0 + 1, r.y0 + 2]) {
        setBuild(gx, gy, extZIn, "glass");
        setBuild(gx, gy, extZOut, "glass");
      }
    }
    setBuild(r.x0 + 3, r.y1 + 1, r.z0 + 4, "lantern");
    setBuild(r.x0 + 8, r.y1 + 1, r.z0 + 4, "lantern");
  }

  // Corridor and lobby ceiling lanterns
  for (const lx of [-11, 0, 10]) {
    setBuild(lx, 7, 0, "lantern");
    setBuild(lx, 13, 0, "lantern");
  }
  setBuild(0, 7, 7, "lantern");
  setBuild(0, 13, 7, "lantern");

  // 5) West stairwell (x -26..-19, z -5..5)
  for (let x = -26; x <= -19; x++) {
    for (let z = -5; z <= 5; z++) {
      setBuild(x, 1, z, "plaster");
      setBuild(x, 2, z, "plaster");
      setBuild(x, 14, z, Math.abs(z) <= 2 && x >= -24 ? "glass" : "plaster");
      if (x === -26 || Math.abs(z) >= 4) {
        const isOuterWall = x === -26 || Math.abs(z) === 5;
        for (let y = 3; y <= 13; y++) {
          const isGlazed = x === -26 && Math.abs(z) <= 2 && y >= 5 && y <= 11;
          setBuild(x, y, z, isGlazed ? "glass" : isOuterWall ? "plaster" : "beige");
        }
      }
    }
  }
  setBuild(-22, 7, 0, "lantern");
  setBuild(-22, 13, 0, "lantern");

  // 2F bridge platform
  for (let x = -25; x <= -19; x++) {
    for (let z = -1; z <= 1; z++) setBuild(x, 8, z, "plaster");
  }

  // Stair flight from 1F (y=3) to 2F (y=9), rising toward -X
  for (let i = 0; i < 6; i++) {
    const sx = -19 - i;
    const sy = 3 + i;
    setBuild(sx, sy, -3, "stairs");
    setBuild(sx, sy, -2, "stairs");
    for (let fy = 3; fy < sy; fy++) setBuild(sx, fy, -3, "beige");
  }
  for (let z = -3; z <= -1; z++) setBuild(-25, 8, z, "plaster");

  // 6) Clear the entrance hall, then the elevator shaft (x -23..-20, z 2..4)
  for (let x = -2; x <= 1; x++) {
    for (const cy of [3, 4, 5, 9, 10, 11]) {
      setBuild(x, cy, -3, AIR);
      setBuild(x, cy, -2, AIR);
    }
  }
  setBuild(0, 7, -3, "lantern");
  setBuild(0, 13, -3, "lantern");

  for (let y = 3; y <= 13; y++) {
    for (let x = -23; x <= -20; x++) setBuild(x, y, 4, "stone");
    for (const z of [2, 3]) {
      setBuild(-23, y, z, "stone");
      setBuild(-20, y, z, "stone");
    }
    const isDoorHeight = (y >= 3 && y <= 4) || (y >= 9 && y <= 10);
    setBuild(-22, y, 2, isDoorHeight ? AIR : "stone");
    setBuild(-21, y, 2, isDoorHeight ? AIR : "stone");
  }
  for (const cx of [-22, -21]) {
    for (const cy of [2, 8]) {
      setBuild(cx, cy, 2, "plaster");
      setBuild(cx, cy, 3, "plaster");
    }
  }
  setBuild(-21, 6, 3, "lantern");
  setBuild(-21, 12, 3, "lantern");

  // 7) East, west and north entrances
  for (let z = -1; z <= 1; z++) {
    setBuild(18, 6, z, "slate_tile");
    setBuild(18, 2, z, "stone");
  }
  for (let z = -1; z <= 0; z++) {
    for (let y = 3; y <= 5; y++) setBuild(-26, y, z, AIR);
    setBuild(-27, 6, z, "slate_tile");
    setBuild(-27, 2, z, "stone");
  }
  for (let x = -1; x <= 0; x++) {
    for (let y = 3; y <= 5; y++) {
      setBuild(x, y, -13, AIR);
      setBuild(x, y, -12, AIR);
    }
    setBuild(x, 6, -14, "slate_tile");
    setBuild(x, 2, -14, "stone");
  }
  setBuild(0, 7, -8, "lantern");

  // 8) Campus roads, parking lot, west park, south garden and street lamps
  const addStreetLamp = (lx, lz) => {
    setBuild(lx, 3, lz, "concrete_gray");
    for (let ly = 4; ly <= 6; ly++) setBuild(lx, ly, lz, "dark_oak");
    setBuild(lx, 7, lz, "lantern");
  };

  const paveNorthSouth = (z0, z1) => {
    for (let wz = z0; wz <= z1; wz++) {
      for (let wx = -2; wx <= 1; wx++) setBuild(wx, 2, wz, wx === -2 || wx === 1 ? "stone" : "slate_tile");
    }
  };
  const paveEastWest = (x0, x1) => {
    for (let wx = x0; wx <= x1; wx++) {
      for (let wz = -1; wz <= 1; wz++) setBuild(wx, 2, wz, wz === 0 ? "slate_tile" : "stone");
    }
  };
  paveNorthSouth(16, 40);
  paveNorthSouth(-36, -15);
  paveEastWest(19, 24);
  paveEastWest(-44, -28);

  // South campus avenue with a crosswalk at x -2..1
  for (let rx = -36; rx <= 41; rx++) {
    for (let rz = 20; rz <= 24; rz++) {
      const isEdge = rz === 20 || rz === 24;
      const isCrosswalk = rx >= -2 && rx <= 1 && rz >= 21 && rz <= 23 && rx % 2 === 0;
      const isCenterLine = rz === 22 && !isCrosswalk && Math.abs(rx) % 5 < 3;
      setBuild(rx, 2, rz, isEdge ? "concrete_gray" : isCrosswalk || isCenterLine ? "marble" : "slate_tile");
    }
  }

  // East access lane
  for (let rz = -18; rz <= 20; rz++) {
    for (let rx = 21; rx <= 24; rx++) setBuild(rx, 2, rz, rx === 21 ? "concrete_gray" : "slate_tile");
  }

  // East parking lot: six marked stalls, curb and corner lamps
  for (let px = 25; px <= 41; px++) {
    for (let pz = -13; pz <= 13; pz++) {
      const isBorder = px === 41 || pz === -13 || pz === 13;
      const isStallLine = px >= 31 && px <= 40 && pz % 4 === 0;
      setBuild(px, 2, pz, isBorder ? "concrete_gray" : isStallLine ? "marble" : px === 40 ? "stone" : "slate_tile");
      if (isBorder && (px % 4 === 0 || pz % 4 === 0)) setBuild(px, 3, pz, "concrete_gray");
    }
  }
  [[25, -13], [41, -13], [25, 13], [41, 13], [41, 0]].forEach(([lx, lz]) => addStreetLamp(lx, lz));

  // West reflection park: walkways, marble pond and low hedges
  for (let px = -44; px <= -29; px++) {
    for (let pz = -14; pz <= 14; pz++) {
      const onPerim = px === -44 || px === -29 || pz === -14 || pz === 14;
      const onWalk = px === -43 || px === -30 || pz === -13 || pz === 13 || Math.abs(px + 36.5) <= 1.2 || Math.abs(pz) <= 1;
      const inPondRim = px >= -40 && px <= -33 && pz >= -4 && pz <= 4;
      const inPondWater = px >= -39 && px <= -34 && pz >= -3 && pz <= 3;
      if (inPondWater) {
        setBuild(px, 1, pz, "slate_tile");
        setBuild(px, 2, pz, "glass");
      } else if (inPondRim) {
        setBuild(px, 2, pz, "marble");
        setBuild(px, 3, pz, "marble");
      } else if (onWalk) {
        setBuild(px, 2, pz, onPerim ? "stone" : "marble");
      } else {
        setBuild(px, 2, pz, "grass");
      }
      if ((pz === -14 || pz === 14) && px >= -42 && px <= -31 && Math.abs(px + 36.5) > 2.2) {
        setBuild(px, 2, pz, "terracotta");
        setBuild(px, 3, pz, "leaves");
      }
    }
  }
  // Fountain pillar inside the pond
  for (let fx = -37; fx <= -36; fx++) {
    for (let fz = -1; fz <= 1; fz++) setBuild(fx, 3, fz, "marble");
    setBuild(fx, 4, 0, "stone");
    setBuild(fx, 5, 0, "lantern");
  }
  [[-44, -14], [-29, -14], [-44, 14], [-31, 14]].forEach(([lx, lz]) => addStreetLamp(lx, lz));

  // South garden plaza
  for (let gx = -16; gx <= 16; gx++) {
    for (let gz = 26; gz <= 40; gz++) {
      const inCenterPlaza = gx >= -6 && gx <= 5 && gz >= 30 && gz <= 36;
      const onCross = (gz >= 32 && gz <= 34) || (gx >= -2 && gx <= 1);
      if (inCenterPlaza) {
        const isRim = gx === -6 || gx === 5 || gz === 30 || gz === 36;
        setBuild(gx, 2, gz, isRim ? "slate_tile" : "marble");
      } else {
        setBuild(gx, 2, gz, onCross ? "stone" : "grass");
      }
      if ((gz === 26 || gz === 40) && Math.abs(gx) >= 8 && Math.abs(gx) <= 15) {
        setBuild(gx, 2, gz, "terracotta");
        setBuild(gx, 3, gz, "leaves");
      }
    }
  }
  [[-6, 30], [5, 30], [-6, 36], [5, 36], [-18, 25], [18, 25], [-3, 18], [2, 18]].forEach(([lx, lz]) => addStreetLamp(lx, lz));

  // North rest plaza
  for (let nx = -8; nx <= 7; nx++) {
    for (let nz = -32; nz <= -24; nz++) {
      const isRim = nx === -8 || nx === 7 || nz === -32 || nz === -24;
      setBuild(nx, 2, nz, isRim ? "stone" : "marble");
    }
  }
  [[-8, -32], [7, -32], [-8, -24], [7, -24]].forEach(([lx, lz]) => addStreetLamp(lx, lz));

  return map;
}

// The structure depends only on the kind of world and is never mutated, so both are built once.
const structureCache = new Map();
function getBaseStructure(worldId) {
  const kind = isPersonalWorldId(worldId) ? "personal" : "main";
  let map = structureCache.get(kind);
  if (!map) {
    map = build311Building(worldId);
    structureCache.set(kind, map);
  }
  return map;
}

function createWorld(worldId) {
  return { worldId, diffMap: new Map(), diffChunkIndex: new Map() };
}

function createWorldQuery(world) {
  const { worldId, diffMap, diffChunkIndex } = world;
  const isPersonal = isPersonalWorldId(worldId);
  const bounds = getWorldBounds(worldId);
  const buildingMap = getBaseStructure(worldId);

  function setDiffEntry(k, val) {
    diffMap.set(k, val);
    const [dx, dy, dz] = parseKey(k);
    const ck = `${Math.floor(dx / CHUNK_SIZE)},${Math.floor(dz / CHUNK_SIZE)}`;
    let rec = diffChunkIndex.get(ck);
    if (!rec) {
      rec = { keys: new Set(), minY: dy, maxY: dy };
      diffChunkIndex.set(ck, rec);
    } else {
      if (dy < rec.minY) rec.minY = dy;
      if (dy > rec.maxY) rec.maxY = dy;
    }
    rec.keys.add(k);
  }

  function deleteDiffEntry(k) {
    if (!diffMap.delete(k)) return;
    const [dx, dy, dz] = parseKey(k);
    const ck = `${Math.floor(dx / CHUNK_SIZE)},${Math.floor(dz / CHUNK_SIZE)}`;
    const rec = diffChunkIndex.get(ck);
    if (!rec) return;
    rec.keys.delete(k);
    if (rec.keys.size === 0) {
      diffChunkIndex.delete(ck);
      return;
    }
    if (dy === rec.minY || dy === rec.maxY) {
      let mn = Infinity;
      let mx = -Infinity;
      rec.keys.forEach((rk) => {
        const ry = parseKey(rk)[1];
        if (ry < mn) mn = ry;
        if (ry > mx) mx = ry;
      });
      rec.minY = mn;
      rec.maxY = mx;
    }
  }

  function clearDiffEntries() {
    diffMap.clear();
    diffChunkIndex.clear();
  }

  // Edited y range over the 3x3 chunk neighbourhood (meshing also reads the neighbours' edges).
  function getChunkDiffBounds(cx, cz) {
    let hasAny = false;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const rec = diffChunkIndex.get(`${cx + dx},${cz + dz}`);
        if (!rec || rec.keys.size === 0) continue;
        hasAny = true;
        if (rec.minY < minY) minY = rec.minY;
        if (rec.maxY > maxY) maxY = rec.maxY;
      }
    }
    return { hasAny, minY, maxY };
  }

  function inBounds(x, y, z) {
    return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ && y >= WORLD_MIN_Y && y <= WORLD_MAX_Y;
  }

  function getBaseBlockAt(x, y, z) {
    if (!inBounds(x, y, z)) return null;
    if (y <= -4) return "stone";
    if (y < 0) return "dirt";
    const b = buildingMap.get(kOf(x, y, z));
    if (b !== undefined) return b === AIR ? null : b;
    if (isPersonal) {
      if (y <= 1) return "dirt";
      return y === 2 ? "grass" : null;
    }
    if (Math.hypot(x, z) < 44) {
      if (y <= 1) return "dirt";
      if (y > 2) return null;
      return x >= -28 && x <= 20 && z >= -16 && z <= 18 ? "stone" : "grass";
    }
    const h = terrainHeightAt(x, z);
    if (y === 0 || y < h - 1) return "stone";
    if (y === h - 1) return "dirt";
    return y === h ? "grass" : null;
  }

  function getBlockAt(x, y, z) {
    if (!inBounds(x, y, z)) return null;
    const d = diffMap.get(kOf(x, y, z));
    if (d !== undefined) return d === DELETED ? null : d;
    return getBaseBlockAt(x, y, z);
  }

  function isOpaqueAt(x, y, z) {
    const id = getBlockAt(x, y, z);
    return Boolean(id) && !isTransparentBlock(id) && !BLOCK_MAP.get(id)?.stair;
  }

  // Makes the cell hold `blockId` (null = empty) with the smallest diff that does so.
  function writeBlock(x, y, z, blockId) {
    const k = kOf(x, y, z);
    if (getBaseBlockAt(x, y, z) === blockId) deleteDiffEntry(k);
    else setDiffEntry(k, blockId === null ? DELETED : blockId);
  }

  return Object.freeze({
    worldId,
    isPersonal,
    bounds,
    setDiffEntry,
    deleteDiffEntry,
    clearDiffEntries,
    getChunkDiffBounds,
    inBounds,
    getBaseBlockAt,
    getBlockAt,
    isOpaqueAt,
    writeBlock
  });
}

const queryCache = new WeakMap();
function getWorldQuery(world) {
  let query = queryCache.get(world);
  if (!query) {
    query = createWorldQuery(world);
    queryCache.set(world, query);
  }
  return query;
}

const setDiffEntry = (world, k, val) => getWorldQuery(world).setDiffEntry(k, val);
const deleteDiffEntry = (world, k) => getWorldQuery(world).deleteDiffEntry(k);
const clearDiffEntries = (world) => getWorldQuery(world).clearDiffEntries();
const getChunkDiffBounds = (world, cx, cz) => getWorldQuery(world).getChunkDiffBounds(cx, cz);
const getBaseBlockAt = (world, x, y, z) => getWorldQuery(world).getBaseBlockAt(x, y, z);
const getBlockAt = (world, x, y, z) => getWorldQuery(world).getBlockAt(x, y, z);

// Replaces the diff with a saved or server-sent { add: [[key, blockId]], del: [key] }.
// healStructure drops deletions of shared Building 311 structure left over in old local saves.
function loadDiff(world, diff, { healStructure = false } = {}) {
  const query = getWorldQuery(world);
  query.clearDiffEntries();
  const isValidKey = (k) => typeof k === "string" && parseKey(k).every(Number.isInteger);
  if (Array.isArray(diff?.del)) {
    for (const k of diff.del) {
      if (!isValidKey(k)) continue;
      const [x, y, z] = parseKey(k);
      const isSharedStructure = !query.isPersonal && isLabBuildingZone(x, y, z) && !findRoomEditAt(x, y, z);
      if (healStructure && isSharedStructure && query.getBaseBlockAt(x, y, z) !== null) continue;
      query.setDiffEntry(k, DELETED);
    }
  }
  if (Array.isArray(diff?.add)) {
    for (const entry of diff.add) {
      if (Array.isArray(entry) && isValidKey(entry[0]) && BLOCK_ID_SET.has(entry[1])) query.setDiffEntry(entry[0], entry[1]);
    }
  }
}

function serializeDiff(world) {
  const del = [];
  const add = [];
  world.diffMap.forEach((v, k) => {
    if (v === DELETED) del.push(k);
    else add.push([k, v]);
  });
  return { del, add };
}

// True when a block range can contain Building 311, whose roof is far above the open campus.
function hasBuilding(worldId, x0, x1, z0, z1) {
  if (isPersonalWorldId(worldId)) return false;
  return x1 >= -43 && x0 <= 20 && z1 >= -16 && z0 <= 18;
}

// Block range the mesher has to scan for a chunk, or null when the chunk is outside the world.
function getChunkScanRange(world, cx, cz) {
  const { worldId, bounds, isPersonal } = getWorldQuery(world);
  const x0 = Math.max(bounds.minX, cx * CHUNK_SIZE);
  const x1 = Math.min(bounds.maxX, cx * CHUNK_SIZE + CHUNK_SIZE - 1);
  const z0 = Math.max(bounds.minZ, cz * CHUNK_SIZE);
  const z1 = Math.min(bounds.maxZ, cz * CHUNK_SIZE + CHUNK_SIZE - 1);
  if (x0 > x1 || z0 > z1) return null;
  const baseMaxY = hasBuilding(worldId, x0, x1, z0, z1)
    ? BUILDING_SCAN_TOP
    : isPersonal ? PERSONAL_SCAN_TOP : OUTDOOR_SCAN_TOP;
  const diff = getChunkDiffBounds(world, cx, cz);
  return {
    x0,
    x1,
    z0,
    z1,
    baseMaxY,
    minY: diff.hasAny && diff.minY <= 0 ? Math.max(WORLD_MIN_Y, diff.minY - 1) : 0,
    maxY: Math.min(WORLD_MAX_Y, diff.hasAny ? Math.max(baseMaxY, diff.maxY + 1) : baseMaxY)
  };
}

// Voxel DDA. `sample(x, y, z)` returns a truthy value for a hit; the origin cell is skipped.
function raycastVoxel(sample, origin, dir, maxDist = CREATIVE_REACH) {
  let vx = Math.floor(origin.x);
  let vy = Math.floor(origin.y);
  let vz = Math.floor(origin.z);
  const stepX = dir.x > 0 ? 1 : -1;
  const stepY = dir.y > 0 ? 1 : -1;
  const stepZ = dir.z > 0 ? 1 : -1;
  const tDeltaX = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
  const tDeltaY = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
  const tDeltaZ = dir.z === 0 ? Infinity : Math.abs(1 / dir.z);
  let tMaxX = dir.x === 0 ? Infinity : (dir.x > 0 ? vx + 1 - origin.x : origin.x - vx) * tDeltaX;
  let tMaxY = dir.y === 0 ? Infinity : (dir.y > 0 ? vy + 1 - origin.y : origin.y - vy) * tDeltaY;
  let tMaxZ = dir.z === 0 ? Infinity : (dir.z > 0 ? vz + 1 - origin.z : origin.z - vz) * tDeltaZ;

  for (;;) {
    let t;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      t = tMaxX;
      tMaxX += tDeltaX;
      vx += stepX;
      nx = -stepX;
    } else if (tMaxY < tMaxZ) {
      t = tMaxY;
      tMaxY += tDeltaY;
      vy += stepY;
      ny = -stepY;
    } else {
      t = tMaxZ;
      tMaxZ += tDeltaZ;
      vz += stepZ;
      nz = -stepZ;
    }
    // Written as a negation so a NaN direction ends the walk too.
    if (!(t <= maxDist)) return null;
    const value = sample(vx, vy, vz);
    if (value) {
      return {
        bx: vx,
        by: vy,
        bz: vz,
        nx,
        ny,
        nz,
        dist: t,
        px: origin.x + dir.x * t,
        py: origin.y + dir.y * t,
        pz: origin.z + dir.z * t,
        blockId: value
      };
    }
  }
}

function getPropAabb(entry) {
  const c = Math.abs(Math.cos(entry.rotY || 0));
  const s = Math.abs(Math.sin(entry.rotY || 0));
  const hx = entry.def.halfX * c + entry.def.halfZ * s;
  const hz = entry.def.halfX * s + entry.def.halfZ * c;
  return {
    minX: entry.x - hx,
    maxX: entry.x + hx,
    minY: entry.y,
    maxY: entry.y + entry.def.height,
    minZ: entry.z - hz,
    maxZ: entry.z + hz
  };
}

// Physics asks for every prop box each tick; recompute one only after that prop moved or turned.
const propAabbCache = new WeakMap();
function getCachedPropAabb(entry) {
  const hit = propAabbCache.get(entry);
  if (hit && hit.x === entry.x && hit.y === entry.y && hit.z === entry.z && hit.rotY === entry.rotY) return hit.box;
  const box = getPropAabb(entry);
  propAabbCache.set(entry, { x: entry.x, y: entry.y, z: entry.z, rotY: entry.rotY, box });
  return box;
}

function createRoomDoors() {
  return ROOMS_META.map((r) => {
    const isNorth = r.z0 < 0;
    const hingeZ = isNorth ? -1.06 : 2.06;
    return {
      roomId: r.id,
      isNorth,
      isOpen: false,
      openAmt: 0,
      cx: r.x0 + 5.5,
      cy: r.y0 + 1.0,
      cz: hingeZ,
      minX: r.x0 + 5.0,
      maxX: r.x0 + 6.0,
      minY: r.y0,
      maxY: r.y0 + 2.0,
      minZ: hingeZ - 0.10,
      maxZ: hingeZ + 0.10
    };
  });
}

// Elevator doorways, one per floor. The rooftop landing has no door.
const ELEVATOR_DOORWAYS = FLOOR_YS.map(([floor, y0]) => ({
  floor,
  minX: -22.0,
  maxX: -20.0,
  minY: y0,
  maxY: y0 + 2.0,
  minZ: 2.05,
  maxZ: 2.19
}));

function createElevator() {
  const openAmt = {};
  const doorOpen = {};
  for (const [floor] of FLOOR_YS) {
    openAmt[floor] = 1;
    doorOpen[floor] = true;
  }
  return { busy: false, phase: "", targetFloor: 0, timer: 0, openAmt, doorOpen };
}

export {
  AIR,
  DELETED,
  ELEVATOR_DOORWAYS,
  kOf,
  parseKey,
  chunkCoord,
  chunkKey,
  getChunksTouchedBy,
  terrainHeightAt,
  build311Building,
  createWorld,
  getWorldQuery,
  setDiffEntry,
  deleteDiffEntry,
  clearDiffEntries,
  getChunkDiffBounds,
  getBaseBlockAt,
  getBlockAt,
  loadDiff,
  serializeDiff,
  hasBuilding,
  getChunkScanRange,
  raycastVoxel,
  getPropAabb,
  getCachedPropAabb,
  createRoomDoors,
  createElevator
};
