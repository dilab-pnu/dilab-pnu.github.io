// MetaLab static world: Room 101 architecture, booth frames, zone centerpieces, and GPU resource bookkeeping.
// Engine globals (THREE, YHIHCore, YHIHRegistry) are injected so this module has no load-order dependency.

import { BOOTH_IDS, BOOTH_PANEL, PARTITION_Z, ROOM, getBoothCenter, resolveBoothAccent } from "./data.js";

/**
 * Remembers GPU-backed objects the shared engine caches across sessions (avatar bodies, prop templates, PBR palette).
 * Their "dispose" listeners keep the old WebGLRenderer alive, so release() must run right before kit.dispose().
 * A released object stays usable: the next renderer uploads it again.
 */
export function createGpuResourceLedger() {
  const resources = new Set();

  const addTexture = (tex) => {
    if (tex && tex.isTexture) resources.add(tex);
  };
  const addMaterial = (mat) => {
    if (!mat) return;
    resources.add(mat);
    Object.values(mat).forEach(addTexture);
    // Light quality detaches these maps from the material, but they may already be on the GPU.
    const backup = mat.userData && mat.userData.__pbrBackup;
    if (backup) {
      addTexture(backup.normalMap);
      addTexture(backup.roughnessMap);
    }
  };
  const isSharedGeometry = (obj) =>
    Boolean(
      (obj.userData && (obj.userData.sharedGeo || obj.userData.sharedPropGeo)) ||
        (obj.geometry.userData && obj.geometry.userData.sharedPropGeo)
    );
  const isSharedMaterial = (mat) => Boolean(mat && mat.userData && (mat.userData.sharedPropMat || mat.userData.sharedMat));

  return {
    /** sharedOnly: for objects that may leave the scene before the session ends (booth props). */
    collect(root, { sharedOnly = false } = {}) {
      root.traverse((obj) => {
        if (obj.isInstancedMesh && !sharedOnly) resources.add(obj);
        if (obj.geometry && (!sharedOnly || isSharedGeometry(obj))) resources.add(obj.geometry);
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((mat) => {
          if (!sharedOnly || isSharedMaterial(mat)) addMaterial(mat);
        });
      });
    },
    release() {
      resources.forEach((res) => {
        if (typeof res.dispose === "function") res.dispose();
      });
      resources.clear();
    }
  };
}

/** Collects static boxes and draws each material + texture repeat combination as one InstancedMesh. */
function createStaticBoxBatch({ THREE, engine, track }) {
  const buckets = new Map();
  const materials = new Map();

  // Instanced and regular meshes must not share a material: three.js would switch programs every frame.
  function getMaterial(matKey, repU, repV) {
    const key = `${matKey}_${repU}_${repV}`;
    if (!materials.has(key)) materials.set(key, engine.createPbrMaterial(matKey, { repU, repV, unique: true, track }));
    return materials.get(key);
  }

  return {
    add(parent, x, y, z, w, h, d, matKey, rawRepU, rawRepV) {
      const repU = Math.max(1, Math.round(rawRepU));
      const repV = Math.max(1, Math.round(rawRepV));
      const key = `${parent.uuid}:${matKey}_${repU}_${repV}`;
      if (!buckets.has(key)) buckets.set(key, { parent, matKey, repU, repV, boxes: [] });
      buckets.get(key).boxes.push([x, y, z, w, h, d]);
    },
    build() {
      const unitBox = track(new THREE.BoxGeometry(1, 1, 1));
      const matrix = new THREE.Matrix4();
      buckets.forEach(({ parent, matKey, repU, repV, boxes }) => {
        const mat = getMaterial(matKey, repU, repV);
        const mesh = track(new THREE.InstancedMesh(unitBox, mat, boxes.length));
        boxes.forEach(([x, y, z, w, h, d], i) => {
          mesh.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z));
        });
        // three r149 culls instances by the unit box at the origin, which would hide the whole batch.
        mesh.frustumCulled = false;
        // The batch sorts as one object at the origin. Drawing glass first keeps name tags from popping behind it.
        if (mat.transparent) mesh.renderOrder = -1;
        parent.add(mesh);
      });
      buckets.clear();
    }
  };
}

export function createMetalabScene({ THREE, engine, reg, kit, getState, stations, defer }) {
  const { scene, track } = kit;
  const vb = engine.createVoxelBuilder(scene, track);
  const batch = createStaticBoxBatch({ THREE, engine, track });

  const staticBoothHitMeshes = [];
  const updatables = [];
  const staticDisposables = [];
  // Registered before anything is built so a failure halfway through still releases the finished part.
  defer(() => {
    staticDisposables.forEach((d) => {
      d.dispose();
      if (d.group && d.group.parent) d.group.parent.remove(d.group);
    });
    staticDisposables.length = 0;
  });

  const ceilingGroup = new THREE.Group(); // hidden in the overhead view
  scene.add(ceilingGroup);

  const room = (...box) => batch.add(scene, ...box);
  const ceiling = (...box) => batch.add(ceilingGroup, ...box);
  const isKo = () => getState().lang === "ko";
  const doorPrompt = () => (isKo() ? "클릭 / E · DI Lab 입장" : "Click / E · Enter DI Lab");

  // Booth divider panels are drawn by the batch; these invisible meshes keep them clickable.
  const hitGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const hitMat = track(new THREE.MeshBasicMaterial());
  function addBoothHitBox(boothId, x, y, z, w, h, d) {
    const mesh = new THREE.Mesh(hitGeo, hitMat);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.visible = false;
    mesh.userData.boothId = boothId;
    scene.add(mesh);
    staticBoothHitMeshes.push(mesh);
  }

  function addBoothPad(boothId, y, w, d, rep) {
    const bc = getBoothCenter(boothId);
    const pad = vb.addFloorPlane(bc.x, y, bc.z, w, d, "marble", rep);
    pad.userData.boothId = boothId;
    staticBoothHitMeshes.push(pad);
  }

  function addObjectHits(obj, boothId) {
    obj.group.traverse((m) => {
      if (!m.isMesh) return;
      m.userData.boothId = boothId;
      staticBoothHitMeshes.push(m);
    });
  }

  // -------------------------------------------------------------------------
  // Room shell
  // -------------------------------------------------------------------------
  const { WIDTH: ROOM_W, HALF_W, WALL_H, Z_SOUTH, Z_NORTH } = ROOM;
  const wallLen = Z_SOUTH - Z_NORTH;
  const wallMidZ = (Z_SOUTH + Z_NORTH) * 0.5;

  // Lawn outside the windows, marble foyer, slate corridor, PI office carpet, corridor runner.
  vb.addFloorPlane(0, -0.06, 0, 96, 110, "grass", { repU: 48, repV: 55 });
  vb.addFloorPlane(0, 0, (PARTITION_Z + Z_SOUTH) * 0.5, ROOM_W, Z_SOUTH - PARTITION_Z, "marble", { repU: 7, repV: 5 });
  vb.addFloorPlane(0, 0, (Z_NORTH + PARTITION_Z) * 0.5, ROOM_W, PARTITION_Z - Z_NORTH, "slate_tile", { repU: 7, repV: 18 });
  vb.addFloorPlane(0, 0.015, -18.5, 7.6, 5.2, "carpet_cream", { repU: 4, repV: 3 });
  vb.addFloorPlane(0, 0.012, -2.0, 2.6, 29.0, "carpet_teal", { repU: 2, repV: 14 });

  // East and west walls: wainscot, window band, header, pillars.
  [-1, 1].forEach((side) => {
    const wx = side * (HALF_W + 0.25);
    room(wx, 0.55, wallMidZ, 0.5, 1.1, wallLen, "plaster", wallLen, 1);
    room(wx, 2.35, wallMidZ, 0.22, 2.5, wallLen, "glass", wallLen * 0.5, 2);
    room(wx, 4.1, wallMidZ, 0.5, 1.0, wallLen, "plaster", wallLen, 1);
    for (let z = Z_NORTH; z <= Z_SOUTH; z += 5.5) {
      room(wx, WALL_H * 0.5, z, 0.56, WALL_H, 0.56, "concrete_gray", 1, 4);
    }
  });

  // North and south end walls with steel trim.
  room(0, WALL_H * 0.5, Z_SOUTH + 0.25, ROOM_W + 1.0, WALL_H, 0.5, "plaster", 14, 4);
  room(0, WALL_H * 0.5, Z_NORTH - 0.25, ROOM_W + 1.0, WALL_H, 0.5, "concrete_gray", 14, 4);
  room(0, 1.05, Z_NORTH + 0.04, ROOM_W, 0.08, 0.08, "brushed_steel", 14, 1);
  room(0, 3.65, Z_NORTH + 0.04, ROOM_W, 0.08, 0.08, "brushed_steel", 14, 1);

  ceiling(0, WALL_H + 0.2, wallMidZ, ROOM_W + 1.0, 0.4, wallLen + 1.0, "plaster", 14, 44);
  for (let z = Z_NORTH + 4; z <= Z_SOUTH - 3; z += 6) {
    ceiling(0, WALL_H - 0.08, z, 1.2, 0.16, 0.6, "lantern", 1, 1);
  }

  // Glass vestibule partition around the sliding door.
  [-4.8, 4.8].forEach((px) => {
    room(px, 0.55, PARTITION_Z, 4.8, 1.1, 0.32, "plaster", 5, 1);
    room(px, 2.45, PARTITION_Z, 4.65, 2.7, 0.14, "glass", 3, 2);
    room(px, 4.2, PARTITION_Z, 4.8, 0.8, 0.32, "plaster", 5, 1);
  });
  room(-2.45, WALL_H * 0.5, PARTITION_Z, 0.2, WALL_H, 0.36, "brushed_steel", 1, 4);
  room(2.45, WALL_H * 0.5, PARTITION_Z, 0.2, WALL_H, 0.36, "brushed_steel", 1, 4);
  room(0, 4.2, PARTITION_Z, 4.8, 0.8, 0.32, "plaster", 5, 1);

  const hangarDoor = reg.createObject("hangar_door", {
    doorWidth: 4.8,
    doorHeight: 3.8,
    glassStyle: true,
    promptText: doorPrompt()
  });
  if (hangarDoor) {
    staticDisposables.push(hangarDoor);
    updatables.push(hangarDoor);
    hangarDoor.group.position.set(0, 0, PARTITION_Z);
    scene.add(hangarDoor.group);
  }

  // -------------------------------------------------------------------------
  // Booths
  // -------------------------------------------------------------------------
  function buildBoothFrame(bid, bc, accent, label) {
    addBoothPad(bid, 0.018, 5.2, 3.6, { repU: 4, repV: 3 });

    // Accent LED strip on the corridor side.
    const accentColor = new THREE.Color(accent);
    const ledMat = track(
      new THREE.MeshStandardMaterial({
        color: accentColor,
        emissive: accentColor,
        emissiveIntensity: 0.72,
        roughness: 0.25,
        metalness: 0.1
      })
    );
    const ledStrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.03, 3.64)), ledMat);
    ledStrip.position.set(bc.x - bc.side * 2.58, 0.024, bc.z);
    scene.add(ledStrip);

    // Divider panels. core.js collides with the same BOOTH_PANEL footprint.
    [-BOOTH_PANEL.OFFSET_Z, BOOTH_PANEL.OFFSET_Z].forEach((dz) => {
      const pz = bc.z + dz;
      room(bc.x, 0.45, pz, 5.18, 0.9, 0.1, "plaster", 5, 1);
      addBoothHitBox(bid, bc.x, 0.45, pz, 5.18, 0.9, 0.1);
      room(bc.x, 0.93, pz, BOOTH_PANEL.WIDTH, 0.06, BOOTH_PANEL.DEPTH, "brushed_steel", 5, 1);
      room(bc.x, 1.48, pz, 5.14, 1.04, 0.05, "glass", 4, 1);
      room(bc.x, 2.02, pz, 5.22, 0.06, 0.12, "brushed_steel", 5, 1);
      [-2.58, 0, 2.58].forEach((dx) => room(bc.x + dx, 1.02, pz, 0.09, 2.04, 0.11, "brushed_steel", 1, 2));
    });

    ceiling(bc.x, 3.62, bc.z, 2.6, 0.07, 0.28, "brushed_steel", 2, 1);
    ceiling(bc.x, 3.56, bc.z, 2.4, 0.05, 0.18, "lantern", 2, 1);

    const sign = engine.makeBillboardSprite(label, { border: accent, worldHeight: 0.34 });
    sign.position.set(bc.x, 2.85, bc.z);
    scene.add(sign);
    track(sign.material);
    track(sign.userData.tex);
  }

  BOOTH_IDS.forEach((bid) => {
    const bc = getBoothCenter(bid);
    const accent = resolveBoothAccent(bid, stations);
    const station = stations.find((s) => s.id === bid);
    const label = station ? (isKo() ? station.shortKo : station.shortEn) : bid.toUpperCase();

    if (bid === "pi") {
      addBoothPad("pi", 0.02, 7.6, 5.2, { repU: 5, repV: 4 });
      room(bc.x, 0.03, bc.z + 2.62, 7.64, 0.04, 0.1, "brushed_steel", 7, 1);
      return;
    }
    buildBoothFrame(bid, bc, accent, label);

    if (bc.objId && bc.objId !== "hpc_rack") {
      const zoneObj = reg.createObject(bc.objId, { accent, label });
      if (zoneObj && zoneObj.group) {
        staticDisposables.push(zoneObj);
        // Face the corridor and sit beside the companion so the centerpiece is visible after a teleport.
        zoneObj.group.position.set(bc.x + bc.side * 1.25, 0.02, bc.z + 0.7);
        zoneObj.group.rotation.y = bc.side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
        if (bid === "robot") {
          // Cobot Turbo (2x) and Coffee Boost (1.5x) scale the sweep. The arm reads its clock as a phase,
          // so an accumulated phase avoids a jump when a toggle changes.
          const rawArmUpdate = zoneObj.update;
          let armPhase = 0;
          zoneObj.update = (dt) => {
            const s = getState();
            const mult = (s.pgRobotTurbo ? 2 : 1) * (s.pgCoffeeBoost ? 1.5 : 1);
            armPhase += dt * mult;
            rawArmUpdate.call(zoneObj, dt * mult, armPhase);
          };
        }
        scene.add(zoneObj.group);
        updatables.push(zoneObj);
        addObjectHits(zoneObj, bid);
      }
    }

    if (bid === "hpc") {
      [-0.65, 0.65].forEach((dz) => {
        const rack = reg.createObject("hpc_rack");
        if (!rack || !rack.group) return;
        staticDisposables.push(rack);
        rack.group.position.set(bc.x + 1.85, 0.02, bc.z + dz);
        rack.group.rotation.y = -Math.PI * 0.5;
        scene.add(rack.group);
        updatables.push(rack);
        addObjectHits(rack, "hpc");
      });
    }
  });

  batch.build();

  return {
    staticBoothHitMeshes,
    doorHitMeshes: hangarDoor ? hangarDoor.hitMeshes : [],
    openDoor() {
      if (hangarDoor) hangarDoor.setOpen(true);
    },
    setCeilingVisible(visible) {
      ceilingGroup.visible = visible;
    },
    syncLanguage() {
      const sprite = hangarDoor && hangarDoor.promptSprite;
      if (sprite) sprite.userData.setLabel(doorPrompt());
    },
    update(dt, nowSec) {
      updatables.forEach((u) => u.update(dt, nowSec));
    }
  };
}
