// Your Home Is Here — voxel chunk meshing and streaming.
//
// Chunks are built from a queue, at most two per frame and nearest first. Crossing a chunk border
// (7-13 new chunks) or loading a world (49) therefore never blocks a frame. An edited chunk keeps
// its old mesh until the new one is ready.

import { getEngine } from "../engine.js";
import { getBlockFaceMaterial } from "./materials.js";
import {
  BLOCK_MAP,
  CHUNK_SIZE,
  VIEW_CHUNK_RADIUS,
  isLightBlock,
  isTransparentBlock
} from "../data/constants.js";
import { chunkCoord, chunkKey, getChunkScanRange, getWorldQuery, kOf } from "../core/world-data.js";

const MAX_BUILDS_PER_FRAME = 2;
const BUILD_BUDGET_MS = 5; // skip the second build when the first one already took this long

const BLOCK_BY_ID = Object.fromEntries(BLOCK_MAP);

// deps:
//   sceneKit   createSceneRenderer() result
//   materials  createMaterials() result
//   player     render pose { x, y, z }
//   world      core world (state.world)
function createChunkRenderer({ sceneKit, materials, player, world: initialWorld }) {
  const { THREE } = getEngine();
  const { scene } = sceneKit;
  const { blockMaterials, glassConnectedMat, stairGeo } = materials;

  const loadedChunks = new Map(); // "cx,cz" -> { meshes }
  const lanternPositions = new Map(); // "x,y,z" -> { x, y, z, color }
  const tempMatrix = new THREE.Matrix4();
  const missingChunks = new Set(); // in view, not built yet
  const dirtyChunks = new Set(); // built, but the blocks changed since
  let lastPlayerChunkX = null;
  let lastPlayerChunkZ = null;

  let world = initialWorld;
  let query = getWorldQuery(world);
  let diffMap = world.diffMap;
  const getBlockAt = (x, y, z) => query.getBlockAt(x, y, z);
  const isOpaqueAt = (x, y, z) => query.isOpaqueAt(x, y, z);

  function isExposed(x, y, z) {
    return (
      !isOpaqueAt(x + 1, y, z) ||
      !isOpaqueAt(x - 1, y, z) ||
      !isOpaqueAt(x, y + 1, z) ||
      !isOpaqueAt(x, y - 1, z) ||
      !isOpaqueAt(x, y, z + 1) ||
      !isOpaqueAt(x, y, z - 1)
    );
  }

  // Outward normal n, texture-right r and texture-up u of each cube face, in material order.
  const FACE_AXES = [
    { n: [1, 0, 0],  r: [0, 0, -1], u: [0, 1, 0] },
    { n: [-1, 0, 0], r: [0, 0, 1],  u: [0, 1, 0] },
    { n: [0, 1, 0],  r: [1, 0, 0],  u: [0, 0, -1] },
    { n: [0, -1, 0], r: [1, 0, 0],  u: [0, 0, 1] },
    { n: [0, 0, 1],  r: [1, 0, 0],  u: [0, 1, 0] },
    { n: [0, 0, -1], r: [-1, 0, 0], u: [0, 1, 0] }
  ];

  // Clear glass draws only the outer faces of a pane, with mullions along its outline.
  function buildConnectedGlassMesh(list) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const eps = 0.002;
    let vCount = 0;

    for (let i = 0; i < list.length; i++) {
      const [x, y, z] = list[i];
      for (let f = 0; f < 6; f++) {
        const face = FACE_AXES[f];
        const [nx, ny, nz] = face.n;
        const nId = getBlockAt(x + nx, y + ny, z + nz);
        if (nId === "glass" || isOpaqueAt(x + nx, y + ny, z + nz)) continue;

        const [rx, ry, rz] = face.r;
        const [ux, uy, uz] = face.u;
        let mask = 0;
        if (getBlockAt(x + ux, y + uy, z + uz) !== "glass") mask |= 1;
        if (getBlockAt(x + rx, y + ry, z + rz) !== "glass") mask |= 2;
        if (getBlockAt(x - ux, y - uy, z - uz) !== "glass") mask |= 4;
        if (getBlockAt(x - rx, y - ry, z - rz) !== "glass") mask |= 8;

        const fcX = x + 0.5 + nx * 0.5;
        const fcY = y + 0.5 + ny * 0.5;
        const fcZ = z + 0.5 + nz * 0.5;
        const hxR = rx * 0.5;
        const hyR = ry * 0.5;
        const hzR = rz * 0.5;
        const hxU = ux * 0.5;
        const hyU = uy * 0.5;
        const hzU = uz * 0.5;

        // bottom-left, bottom-right, top-right, top-left
        positions.push(
          fcX - hxR - hxU, fcY - hyR - hyU, fcZ - hzR - hzU,
          fcX + hxR - hxU, fcY + hyR - hyU, fcZ + hzR - hzU,
          fcX + hxR + hxU, fcY + hyR + hyU, fcZ + hzR + hzU,
          fcX - hxR + hxU, fcY - hyR + hyU, fcZ - hzR + hzU
        );
        for (let k = 0; k < 4; k++) normals.push(nx, ny, nz);

        const col = mask & 3;
        const row = mask >> 2;
        const u0 = col * 0.25 + eps;
        const u1 = (col + 1) * 0.25 - eps;
        const v0 = 1 - (row + 1) * 0.25 + eps;
        const v1 = 1 - row * 0.25 - eps;
        uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);

        indices.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
        vCount += 4;
      }
    }

    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(geo, glassConnectedMat);
    mesh.renderOrder = 2;
    mesh.userData.ownGeo = true;
    mesh.userData.blockId = "glass";
    return mesh;
  }

  function unloadChunk(ck) {
    const rec = loadedChunks.get(ck);
    if (!rec) return;
    rec.meshes.forEach((m) => {
      scene.remove(m);
      if (m.userData && m.userData.ownGeo && m.geometry && typeof m.geometry.dispose === "function") {
        m.geometry.dispose();
      }
      if (typeof m.dispose === "function") m.dispose();
    });
    const [ucx, ucz] = ck.split(",").map(Number);
    const minX = ucx * CHUNK_SIZE;
    const minZ = ucz * CHUNK_SIZE;
    lanternPositions.forEach((pos, lk) => {
      const bx = Math.floor(pos.x);
      const bz = Math.floor(pos.z);
      if (bx >= minX && bx < minX + CHUNK_SIZE && bz >= minZ && bz < minZ + CHUNK_SIZE) {
        lanternPositions.delete(lk);
      }
    });
    loadedChunks.delete(ck);
  }

  // Corner brightness by number of opaque neighbours (0-3).
  const AO_CURVE = [1.0, 0.86, 0.72, 0.56];

  // Returns false when the chunk lies outside the world.
  function buildChunk(cx, cz) {
    const ck = chunkKey(cx, cz);
    unloadChunk(ck);

    // The range ends just above the highest block, so open ground does not scan the empty sky.
    const range = getChunkScanRange(world, cx, cz);
    if (!range) return false;
    const { x0: minX, x1, z0: minZ, z1, baseMaxY, minY: scanMinY, maxY: maxScan } = range;

    const lenX = x1 - minX + 1;
    const lenY = maxScan - scanMinY + 1;
    const lenZ = z1 - minZ + 1;
    const grid = new Array(lenX * lenY * lenZ);
    const strideY = lenZ;
    const strideX = lenY * lenZ;

    // Opacity with a one-block halo, so culling and corner AO need no string-key lookups.
    const padX = lenX + 2;
    const padY = lenY + 2;
    const padZ = lenZ + 2;
    const padStrideY = padZ;
    const padStrideX = padY * padZ;
    const opaquePad = new Uint8Array(padX * padY * padZ);
    const padAt = (bx, by, bz) => opaquePad[(bx - minX + 1) * padStrideX + (by - scanMinY + 1) * padStrideY + (bz - minZ + 1)];

    const glassList = [];
    const stairList = [];

    for (let x = minX - 1; x <= x1 + 1; x++) {
      const inX = x >= minX && x <= x1;
      const ixOff = (x - minX) * strideX;
      const pxOff = (x - minX + 1) * padStrideX;
      for (let z = minZ - 1; z <= z1 + 1; z++) {
        const inZ = z >= minZ && z <= z1;
        const iz = z - minZ;
        const pz = z - minZ + 1;
        for (let y = scanMinY - 1; y <= maxScan + 1; y++) {
          const inY = y >= scanMinY && y <= maxScan;
          const id = (y > baseMaxY && !diffMap.has(kOf(x, y, z))) ? null : getBlockAt(x, y, z);
          const def = id ? BLOCK_BY_ID[id] : null;
          if (!def) continue;
          if (!isTransparentBlock(id) && !def.stair) {
            opaquePad[pxOff + (y - scanMinY + 1) * padStrideY + pz] = 1;
          }
          if (!inX || !inY || !inZ) continue;
          if (isLightBlock(id)) {
            // LED panels give a neutral white; legacy lanterns keep their warm tone.
            const color = id === "led_panel" ? 0xf1f4f6 : 0xfde68a;
            lanternPositions.set(kOf(x, y, z), { x: x + 0.5, y: y + 0.5, z: z + 0.5, color });
          }
          if (id === "glass") {
            if (isExposed(x, y, z)) glassList.push([x, y, z]);
          } else if (def.stair) {
            if (isExposed(x, y, z)) stairList.push([x, y, z]);
          } else {
            grid[ixOff + (y - scanMinY) * strideY + iz] = id;
          }
        }
      }
    }

    const calcPadCornerAo = (bx, by, bz, face, sr, su) => {
      const [nx, ny, nz] = face.n;
      const [rx, ry, rz] = face.r;
      const [ux, uy, uz] = face.u;
      const px = bx + nx;
      const py = by + ny;
      const pz = bz + nz;
      const s1 = padAt(px + sr * rx, py + sr * ry, pz + sr * rz);
      const s2 = padAt(px + su * ux, py + su * uy, pz + su * uz);
      if (s1 && s2) return AO_CURVE[3];
      const corner = padAt(px + sr * rx + su * ux, py + sr * ry + su * uy, pz + sr * rz + su * uz);
      return AO_CURVE[s1 + s2 + corner];
    };

    // One buffer per material: culled faces, merged greedily where the AO is uniform.
    const matBuckets = new Map();
    const getMatBucket = (mat, transparent) => {
      let b = matBuckets.get(mat.uuid);
      if (!b) {
        b = { mat, transparent, positions: [], normals: [], uvs: [], colors: [], indices: [], vCount: 0 };
        matBuckets.set(mat.uuid, b);
      }
      return b;
    };

    const emitQuad = (bucket, bx, by, bz, face, w, h, ao0, ao1, ao2, ao3) => {
      const [nx, ny, nz] = face.n;
      const [rx, ry, rz] = face.r;
      const [ux, uy, uz] = face.u;
      const fcX = bx + 0.5 + nx * 0.5;
      const fcY = by + 0.5 + ny * 0.5;
      const fcZ = bz + 0.5 + nz * 0.5;
      const wr0 = -0.5;
      const wr1 = w - 0.5;
      const hu0 = -0.5;
      const hu1 = h - 0.5;
      const v0 = bucket.vCount;

      bucket.positions.push(
        fcX + wr0 * rx + hu0 * ux, fcY + wr0 * ry + hu0 * uy, fcZ + wr0 * rz + hu0 * uz,
        fcX + wr1 * rx + hu0 * ux, fcY + wr1 * ry + hu0 * uy, fcZ + wr1 * rz + hu0 * uz,
        fcX + wr1 * rx + hu1 * ux, fcY + wr1 * ry + hu1 * uy, fcZ + wr1 * rz + hu1 * uz,
        fcX + wr0 * rx + hu1 * ux, fcY + wr0 * ry + hu1 * uy, fcZ + wr0 * rz + hu1 * uz
      );
      bucket.normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
      bucket.uvs.push(0, 0, w, 0, w, h, 0, h);
      bucket.colors.push(ao0, ao0, ao0, ao1, ao1, ao1, ao2, ao2, ao2, ao3, ao3, ao3);
      // Split along the brighter diagonal, otherwise the AO shows a visible crease.
      if (ao0 + ao2 < ao1 + ao3) {
        bucket.indices.push(v0 + 1, v0 + 2, v0 + 3, v0 + 1, v0 + 3, v0);
      } else {
        bucket.indices.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
      }
      bucket.vCount = v0 + 4;
    };

    // Each face direction is swept slice by slice; u and v span the slice.
    const faceSliceSpecs = [
      { sLen: lenX, uLen: lenZ, vLen: lenY },
      { sLen: lenX, uLen: lenZ, vLen: lenY },
      { sLen: lenY, uLen: lenX, vLen: lenZ },
      { sLen: lenY, uLen: lenX, vLen: lenZ },
      { sLen: lenZ, uLen: lenX, vLen: lenY },
      { sLen: lenZ, uLen: lenX, vLen: lenY }
    ];

    for (let fi = 0; fi < 6; fi++) {
      const cfg = faceSliceSpecs[fi];
      const face = FACE_AXES[fi];
      const [nx, ny, nz] = face.n;
      const mask = new Array(cfg.uLen * cfg.vLen);

      for (let s = 0; s < cfg.sLen; s++) {
        let anyCell = false;
        for (let iv = 0; iv < cfg.vLen; iv++) {
          const rowOff = iv * cfg.uLen;
          for (let iu = 0; iu < cfg.uLen; iu++) {
            let bx, by, bz;
            if (fi === 0) { bx = minX + s; by = scanMinY + iv; bz = z1 - iu; }
            else if (fi === 1) { bx = minX + s; by = scanMinY + iv; bz = minZ + iu; }
            else if (fi === 2) { bx = minX + iu; by = scanMinY + s; bz = z1 - iv; }
            else if (fi === 3) { bx = minX + iu; by = scanMinY + s; bz = minZ + iv; }
            else if (fi === 4) { bx = minX + iu; by = scanMinY + iv; bz = minZ + s; }
            else { bx = x1 - iu; by = scanMinY + iv; bz = minZ + s; }

            mask[rowOff + iu] = null;
            const id = grid[(bx - minX) * strideX + (by - scanMinY) * strideY + (bz - minZ)];
            if (!id) continue;
            if (padAt(bx + nx, by + ny, bz + nz) === 1) continue;
            const transparent = isTransparentBlock(id);
            if (transparent && getBlockAt(bx + nx, by + ny, bz + nz) === id) continue;
            const mat = getBlockFaceMaterial(id, fi);
            if (!mat) continue;
            let ao0 = 1, ao1 = 1, ao2 = 1, ao3 = 1;
            if (!transparent && !isLightBlock(id)) {
              ao0 = calcPadCornerAo(bx, by, bz, face, -1, -1);
              ao1 = calcPadCornerAo(bx, by, bz, face, 1, -1);
              ao2 = calcPadCornerAo(bx, by, bz, face, 1, 1);
              ao3 = calcPadCornerAo(bx, by, bz, face, -1, 1);
            }
            const uniformAo = ao0 === ao1 && ao1 === ao2 && ao2 === ao3;
            mask[rowOff + iu] = { bx, by, bz, mat, transparent, ao0, ao1, ao2, ao3, uniformAo };
            anyCell = true;
          }
        }
        if (!anyCell) continue;

        const canMerge = (cell, next) => Boolean(next) && next.uniformAo && next.mat === cell.mat && next.ao0 === cell.ao0;
        for (let iv = 0; iv < cfg.vLen; iv++) {
          const rowOff = iv * cfg.uLen;
          for (let iu = 0; iu < cfg.uLen; iu++) {
            const cell = mask[rowOff + iu];
            if (!cell) continue;
            let w = 1;
            let h = 1;
            if (cell.uniformAo) {
              while (iu + w < cfg.uLen && canMerge(cell, mask[rowOff + iu + w])) w++;
              outerH: while (iv + h < cfg.vLen) {
                const nRow = (iv + h) * cfg.uLen;
                for (let k = 0; k < w; k++) {
                  if (!canMerge(cell, mask[nRow + iu + k])) break outerH;
                }
                h++;
              }
              for (let dv = 0; dv < h; dv++) {
                const cRow = (iv + dv) * cfg.uLen;
                for (let du = 0; du < w; du++) mask[cRow + iu + du] = null;
              }
            } else {
              mask[rowOff + iu] = null;
            }
            const bucket = getMatBucket(cell.mat, cell.transparent);
            emitQuad(bucket, cell.bx, cell.by, cell.bz, face, w, h, cell.ao0, cell.ao1, cell.ao2, cell.ao3);
          }
        }
      }
    }

    const meshes = [];
    matBuckets.forEach((b) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(b.positions, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.normals, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uvs, 2));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(b.colors, 3));
      geo.setIndex(b.indices);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, b.mat);
      mesh.userData.ownGeo = true;
      if (b.transparent) mesh.renderOrder = 2;
      mesh.castShadow = !b.transparent;
      mesh.receiveShadow = !b.transparent;
      scene.add(mesh);
      meshes.push(mesh);
    });

    if (glassList.length > 0) {
      const gm = buildConnectedGlassMesh(glassList);
      if (gm) {
        scene.add(gm);
        meshes.push(gm);
      }
    }

    if (stairList.length > 0) {
      const im = new THREE.InstancedMesh(stairGeo, blockMaterials.stairs, stairList.length);
      im.userData.blockId = "stairs";
      im.castShadow = true;
      im.receiveShadow = true;
      for (let i = 0; i < stairList.length; i++) {
        const [bx, by, bz] = stairList[i];
        tempMatrix.makeTranslation(bx + 0.5, by + 0.5, bz + 0.5);
        im.setMatrixAt(i, tempMatrix);
      }
      im.instanceMatrix.needsUpdate = true;
      scene.add(im);
      meshes.push(im);
    }

    loadedChunks.set(ck, { meshes });
    return true;
  }

  // Unloads what left the view and queues what entered it.
  function updateVisibleChunks(force) {
    const pcx = chunkCoord(Math.floor(player.x));
    const pcz = chunkCoord(Math.floor(player.z));
    if (!force && pcx === lastPlayerChunkX && pcz === lastPlayerChunkZ) return;
    lastPlayerChunkX = pcx;
    lastPlayerChunkZ = pcz;

    const wanted = new Set();
    missingChunks.clear();
    for (let dx = -VIEW_CHUNK_RADIUS; dx <= VIEW_CHUNK_RADIUS; dx++) {
      for (let dz = -VIEW_CHUNK_RADIUS; dz <= VIEW_CHUNK_RADIUS; dz++) {
        const ck = chunkKey(pcx + dx, pcz + dz);
        wanted.add(ck);
        if (!loadedChunks.has(ck)) missingChunks.add(ck);
      }
    }
    Array.from(loadedChunks.keys()).forEach((ck) => {
      if (wanted.has(ck)) return;
      dirtyChunks.delete(ck);
      unloadChunk(ck);
    });
  }

  function takeNearest(queue) {
    let best = null;
    let bestDist = Infinity;
    queue.forEach((ck) => {
      const [cx, cz] = ck.split(",").map(Number);
      const d = (cx - lastPlayerChunkX) ** 2 + (cz - lastPlayerChunkZ) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = { ck, cx, cz };
      }
    });
    if (best) queue.delete(best.ck);
    return best;
  }

  // Call once per frame. Returns the number of chunks built, so the caller can refresh lamp lights.
  function update() {
    updateVisibleChunks(false);
    if (dirtyChunks.size === 0 && missingChunks.size === 0) return 0;
    const startedAt = performance.now();
    let built = 0;
    while (built < MAX_BUILDS_PER_FRAME) {
      // Edits first: the player is looking at them.
      const next = takeNearest(dirtyChunks) || takeNearest(missingChunks);
      if (!next) break;
      if (!buildChunk(next.cx, next.cz)) continue; // outside the world, cost nothing
      built++;
      if (performance.now() - startedAt >= BUILD_BUDGET_MS) break;
    }
    return built;
  }

  // Takes the core's chunkDirty effect: { keys: ["cx,cz"] } or { all: true }.
  function markDirty({ keys, all }) {
    const targets = all ? loadedChunks.keys() : keys || [];
    for (const ck of targets) {
      if (loadedChunks.has(ck)) dirtyChunks.add(ck);
    }
  }

  // Switches to another world and drops every mesh of the old one at once.
  function setWorld(nextWorld) {
    world = nextWorld;
    query = getWorldQuery(world);
    diffMap = world.diffMap;
    dirtyChunks.clear();
    Array.from(loadedChunks.keys()).forEach(unloadChunk);
    lanternPositions.clear();
    updateVisibleChunks(true);
  }

  updateVisibleChunks(true);

  sceneKit.onDispose(() => {
    missingChunks.clear();
    dirtyChunks.clear();
    Array.from(loadedChunks.keys()).forEach(unloadChunk);
    lanternPositions.clear();
  });

  return {
    lanternPositions,
    update,
    buildChunk,
    unloadChunk,
    updateVisibleChunks,
    markDirty,
    setWorld,
    getLoadedCount: () => loadedChunks.size,
    getPendingCount: () => missingChunks.size + dirtyChunks.size
  };
}

export { createChunkRenderer };
