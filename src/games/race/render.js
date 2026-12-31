// Kart-mode scene. Reads simulation state and interpolated poses, owns every mesh, never changes the rules state.
import { AI_GRID, ARCADE, TRACK_SPEC } from "./data.js";

const HALF_ROAD = TRACK_SPEC.roadWidth / 2;
const LANDMARK = { x: 2, z: 74, halfX: 18, halfZ: 12 }; // Building 311 and the area kept free of trees
const REMOTE_FOLLOW_RATE = 14;
const REMOTE_SNAP_DIST_SQ = 100;
const DRIFT_SPARK_SEC = 0.055;
const BOOST_SPARK_SEC = 0.05;

// --- Helpers shared with the stadium scene ---

/** Fraction of the remaining distance to cover this frame; identical motion at any frame rate. */
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function easeFov(camera, target, rate, dt) {
  if (Math.abs(camera.fov - target) <= 0.1) return;
  camera.fov += (target - camera.fov) * damp(rate, dt);
  camera.updateProjectionMatrix();
}

/** One draw call for many copies. `matrices` are world matrices; `colors` optionally tints each copy. */
export function addInstances(scene, geometry, material, matrices, colors = null) {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((matrix, i) => {
    mesh.setMatrixAt(i, matrix);
    if (colors) mesh.setColorAt(i, new THREE.Color(colors[i]));
  });
  // r149 culls by the bounds of a single copy, which would hide the whole set
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

export function matrixAt(x, y, z, { rotY = 0, scale = 1 } = {}) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
    new THREE.Vector3(scale, scale, scale)
  );
}

/** specs: [{ id, x, z, rotY }]. Returns the prop handles so the caller can dispose them. */
export function addProps(scene, specs) {
  return specs.flatMap(({ id, x, z, rotY }) => {
    const prop = window.YHIHRegistry.createProp(id);
    if (!prop) return [];
    prop.group.position.set(x, 0, z);
    prop.group.rotation.y = rotY;
    scene.add(prop.group);
    return [prop];
  });
}

export function checkerTexture(options) {
  return window.YHIHCore.makeCanvasTex(
    256,
    32,
    (ctx, w, h) => {
      const square = 16;
      for (let x = 0; x < w; x += square) {
        for (let y = 0; y < h; y += square) {
          ctx.fillStyle = (x / square + y / square) % 2 === 0 ? "#f8fafc" : "#0f172a";
          ctx.fillRect(x, y, square, square);
        }
      }
    },
    1,
    1,
    options
  );
}

/**
 * Frees everything reachable from the scene, including resources the engine caches across games.
 * Those caches outlive this renderer: skipping them would leave its dispose listeners attached to them.
 * Disposed resources stay usable; the next renderer simply uploads them again.
 */
export function releaseSceneGpu(scene) {
  const resources = new Set();
  const addMaterial = (material) => {
    resources.add(material);
    Object.values(material).forEach((value) => {
      if (value && value.isTexture) resources.add(value);
    });
    // Low graphics quality detaches these maps from the material but keeps them here
    const { normalMap, roughnessMap } = material.userData.__pbrBackup || {};
    [normalMap, roughnessMap].forEach((texture) => texture && resources.add(texture));
  };
  scene.traverse((obj) => {
    if (obj.geometry) resources.add(obj.geometry);
    if (obj.isInstancedMesh) resources.add(obj);
    if (obj.material) [].concat(obj.material).forEach(addMaterial);
  });
  resources.forEach((resource) => resource.dispose());
}

// --- Static circuit ---

// A strip along the whole loop between two edges, each { d: lateral offset, y: height }
function addStrip(scene, circuit, edgeA, edgeB, material, uvAt) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const count = TRACK_SPEC.segments;
  for (let i = 0; i <= count; i++) {
    const s = (i / count) * circuit.length;
    const f = circuit.sample(s);
    [edgeA, edgeB].forEach(({ d, y }) => positions.push(f.x + f.rx * d, y, f.z + f.rz * d));
    uvs.push(...uvAt(s));
    if (i < count) {
      const v = i * 2;
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  scene.add(new THREE.Mesh(geometry, material));
}

function addCircuit(scene, circuit) {
  const core = window.YHIHCore;
  core.createVoxelBuilder(scene).addFloorPlane(0, -0.08, 76, 320, 320, "grass", { repU: 120, repV: 120 });

  const road = core.createPbrMaterial("asphalt", { unique: true });
  const curb = core.createPbrMaterial("curb_stripe", { unique: true });
  const rail = core.createPbrMaterial("guardrail", { side: THREE.DoubleSide, unique: true });
  const across = (scale) => (s) => [0, s * scale, 1, s * scale];
  const along = (scale) => (s) => [s * scale, 0, s * scale, 1];
  addStrip(scene, circuit, { d: -HALF_ROAD, y: 0.01 }, { d: HALF_ROAD, y: 0.01 }, road, across(0.16));
  addStrip(scene, circuit, { d: -HALF_ROAD - 1.15, y: 0.06 }, { d: -HALF_ROAD, y: 0.06 }, curb, across(0.35));
  addStrip(scene, circuit, { d: HALF_ROAD, y: 0.06 }, { d: HALF_ROAD + 1.15, y: 0.06 }, curb, across(0.35));
  [-1, 1].forEach((side) => {
    const d = side * (HALF_ROAD + 0.55);
    addStrip(scene, circuit, { d, y: 0.06 }, { d, y: 1.11 }, rail, along(0.22));
  });

  const start = circuit.sample(0);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_SPEC.roadWidth - 0.8, 1.8),
    new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.62, metalness: 0.04 })
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = -start.heading;
  line.position.set(start.x, 0.032, start.z);
  scene.add(line);
}

function addBoostPads(scene, pads) {
  const texture = window.YHIHCore.makeCanvasTex(
    64,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = "#0f5c57";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let y = 24; y < h + 24; y += 42) {
        ctx.beginPath();
        ctx.moveTo(12, y + 14);
        ctx.lineTo(w / 2, y - 6);
        ctx.lineTo(w - 12, y + 14);
        ctx.stroke();
      }
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 4;
      ctx.beginPath();
      [2, w - 2].forEach((x) => {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      });
      ctx.stroke();
    },
    1,
    1
  );
  addInstances(
    scene,
    new THREE.BoxGeometry(2.8, 0.08, 4.4),
    new THREE.MeshStandardMaterial({ map: texture, emissive: 0x0f5c57, emissiveIntensity: 0.35, roughness: 0.35 }),
    pads.map((pad) => matrixAt(pad.x, 0.05, pad.z, { rotY: pad.heading + Math.PI }))
  );
  return texture;
}

// Chevron boards on the outside of sharp curves, so turns can be read from afar
function addCornerSigns(scene, circuit) {
  const texture = window.YHIHCore.makeCanvasTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = "#005bac";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    for (let x = 14; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 10);
      ctx.lineTo(x + 18, 10);
      ctx.lineTo(x + 32, h / 2);
      ctx.lineTo(x + 18, h - 10);
      ctx.lineTo(x, h - 10);
      ctx.lineTo(x + 14, h / 2);
      ctx.closePath();
      ctx.fill();
    }
  });
  const boards = [];
  const posts = [];
  const sign = new THREE.Object3D();
  const part = new THREE.Object3D();
  sign.add(part);
  const place = (list, x, y, rotZ) => {
    part.position.set(x, y, 0);
    part.rotation.z = rotZ;
    sign.updateMatrixWorld(true);
    list.push(part.matrixWorld.clone());
  };
  const step = circuit.length / TRACK_SPEC.segments;
  for (let i = 0; i < TRACK_SPEC.segments; i += 6) {
    const f = circuit.sample(i * step);
    const ahead = circuit.sample((i + 4) * step).heading - f.heading;
    const turn = Math.atan2(Math.sin(ahead), Math.cos(ahead));
    if (Math.abs(turn) < 0.19) continue;
    const outside = Math.sign(turn);
    const d = outside * (HALF_ROAD + 2.35);
    sign.position.set(f.x + f.rx * d, 0, f.z + f.rz * d);
    sign.rotation.y = f.heading + Math.PI;
    place(boards, 0, 1.65, outside > 0 ? Math.PI : 0);
    place(posts, -0.85, 0.75, 0);
    place(posts, 0.85, 0.75, 0);
  }
  addInstances(scene, new THREE.BoxGeometry(2.6, 1.05, 0.14), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.48 }), boards);
  addInstances(
    scene,
    new THREE.BoxGeometry(0.14, 1.5, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.4 }),
    posts
  );
}

function addGrandstands(scene, circuit) {
  const plain = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x0f2942, roughness: 0.55 });
  const accent = new THREE.MeshStandardMaterial({ color: 0x005bac, roughness: 0.5 });
  const f = circuit.sample(10);
  return [-1, 1].map((side) => {
    const stand = new THREE.Group();
    [
      { size: [4.2, 2.6, 18], at: [0, 1.3], material: plain },
      { size: [2.6, 1.4, 17.6], at: [side * 1.1, 0.7], material: accent },
      { size: [4.8, 0.35, 18.6], at: [side * 0.2, 4.4], material: roof },
      { size: [0.18, 0.9, 17.6], at: [side * 2.35, 4.1], material: accent }
    ].forEach(({ size, at, material }) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(at[0], at[1], 0);
      stand.add(mesh);
    });
    const d = side * (HALF_ROAD + 7.2);
    stand.position.set(f.x + f.rx * d, 0, f.z + f.rz * d);
    stand.rotation.y = f.heading;
    scene.add(stand);
    return stand.position;
  });
}

function addBuilding311(scene) {
  const core = window.YHIHCore;
  const facade = core.makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#e8edf3";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1e3a5f";
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) ctx.fillRect(12 + col * 30, 16 + row * 26, 20, 16);
    }
    ctx.fillStyle = "#005bac";
    ctx.fillRect(0, 0, w, 10);
  });
  const signTexture = core.makeCanvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = "#0f2942";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 28px 'Plus Jakarta Sans', 'Inter', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("311 · DI LAB", w / 2, h * 0.52);
  });
  const building = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(28, 15, 16), new THREE.MeshStandardMaterial({ map: facade, roughness: 0.65 }));
  body.position.y = 7.5;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(29, 0.8, 17), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 }));
  cap.position.y = 15.4;
  const signGeometry = new THREE.BoxGeometry(12, 2.8, 0.6);
  const signMaterial = new THREE.MeshStandardMaterial({ map: signTexture, roughness: 0.4 });
  const front = new THREE.Mesh(signGeometry, signMaterial);
  front.position.set(0, 17.2, -7.8);
  const back = new THREE.Mesh(signGeometry, signMaterial);
  back.position.set(0, 17.2, 7.8);
  back.rotation.y = Math.PI;
  building.add(body, cap, front, back);
  building.position.set(LANDMARK.x, 0, LANDMARK.z);
  scene.add(building);
}

function addTrees(scene, circuit, stands) {
  const clearance = HALF_ROAD + 6.5;
  const trunks = [];
  const crowns = [];
  const crownColors = [];
  for (let t = 0; t < 36; t++) {
    const f = circuit.sample(((t + 0.35) / 36) * circuit.length);
    const d = (t % 2 === 0 ? 1 : -1) * (HALF_ROAD + 9.5 + (t % 3) * 4.5);
    const x = f.x + f.rx * d;
    const z = f.z + f.rz * d;
    const onRoad = circuit.points.some((p, i) => i % 2 === 0 && Math.hypot(x - p.x, z - p.z) < clearance);
    const atStand = stands.some((stand) => Math.hypot(x - stand.x, z - stand.z) < 13.5);
    const atLandmark = Math.abs(x - LANDMARK.x) < LANDMARK.halfX && Math.abs(z - LANDMARK.z) < LANDMARK.halfZ;
    if (onRoad || atStand || atLandmark) continue;
    const scale = 0.85 + (t % 4) * 0.14;
    trunks.push(matrixAt(x, 1.2 * scale, z, { scale }));
    crowns.push(matrixAt(x, 3.2 * scale, z, { scale }));
    crownColors.push(t % 3 === 0 ? 0x40916c : 0x2d6a4f);
  }
  addInstances(
    scene,
    new THREE.CylinderGeometry(0.28, 0.38, 2.4, 6),
    new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.9 }),
    trunks
  );
  addInstances(scene, new THREE.DodecahedronGeometry(1.75, 0), new THREE.MeshStandardMaterial({ roughness: 0.85 }), crowns, crownColors);
}

// --- Moving parts ---

function addItemBoxes(scene, boxes) {
  const texture = window.YHIHCore.makeCanvasTex(64, 64, (ctx, w, h) => {
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 42px 'JetBrains Mono', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", w / 2, h * 0.54);
  });
  const mesh = addInstances(
    scene,
    new THREE.BoxGeometry(1.15, 1.15, 1.15),
    new THREE.MeshStandardMaterial({ map: texture, emissive: 0xd97706, emissiveIntensity: 0.35, roughness: 0.25 }),
    boxes.map((box) => matrixAt(box.x, 1.05, box.z))
  );
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pose = new THREE.Object3D();
  return (nowSec) => {
    boxes.forEach((box, i) => {
      pose.position.set(box.x, 1.05 + Math.sin(nowSec * 3 + i) * 0.14, box.z);
      pose.rotation.y = nowSec * 2.2;
      pose.scale.setScalar(box.cooldown > 0 ? 0 : 1);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
}

function createBananaMeshes(scene, track) {
  const geometry = track(new THREE.ConeGeometry(0.42, 0.55, 6));
  const material = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.25 }));
  const meshes = new Map(); // banana id -> mesh
  return (bananas) => {
    bananas.forEach((banana) => {
      if (meshes.has(banana.id)) return;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(banana.x, 0.28, banana.z);
      scene.add(mesh);
      meshes.set(banana.id, mesh);
    });
    if (meshes.size === bananas.length) return;
    meshes.forEach((mesh, id) => {
      if (bananas.some((banana) => banana.id === id)) return;
      scene.remove(mesh);
      meshes.delete(id);
    });
  };
}

// About 40 small meshes per kart become one per material
function mountVehicle(avatar, vehicleId) {
  if (avatar.vehicleId === vehicleId) return;
  avatar.setVehicle(vehicleId);
  window.YHIHProps.mergeGroupByMaterial(avatar.vehicleMount);
}

function enlargeNameplate(avatar) {
  const { nameSprite } = avatar;
  if (!nameSprite) return;
  const scale = window.innerWidth <= 720 ? 2.1 : 1.55;
  nameSprite.scale.multiplyScalar(scale);
  nameSprite.position.y += 0.22 * (scale - 1);
  nameSprite.material.depthTest = false;
  nameSprite.renderOrder = 10;
}

function createKartAvatar(scene, { vehicle, ...options }) {
  const avatar = window.YHIHAvatar.createAvatar({ scene, withBoostFx: true, withTripFx: true, scale: 1, ...options });
  mountVehicle(avatar, vehicle);
  return avatar;
}

/** Pose name used both for the local avatar and for the relay. */
export function kartPose(player) {
  if (player.spinTimer > 0) return "spinout";
  if (player.boostTimer > 0 || player.miniTurboTimer > 0) return "kart_boost";
  return player.driftDir !== 0 ? "drift" : "drive";
}

/**
 * state: arcade state (its box and pad layout is fixed for the lifetime of the view).
 * player: { name, vehicle }; rivals: roster entries, one per AI kart.
 */
export function createKartView({ canvas, circuit, state, player, rivals }) {
  const core = window.YHIHCore;
  const avatarApi = window.YHIHAvatar;
  const kit = core.createSceneKit({
    canvas,
    mode: "outdoor",
    bgHex: 0x7cb9f8,
    fogNear: 68,
    fogFar: 250,
    fov: 62,
    shadows: false,
    celestialFaces: true
  });
  const { scene, camera, renderer } = kit;
  const fx = core.createFxSystem(scene);

  addCircuit(scene, circuit);
  const padTexture = addBoostPads(scene, state.boostPads);
  addCornerSigns(scene, circuit);
  const stands = addGrandstands(scene, circuit);
  addBuilding311(scene);
  if (core.getGraphicsQuality() !== "low") addTrees(scene, circuit, stands);

  const start = circuit.sample(0);
  const gantry = window.YHIHRegistry.createObject("stadium_gantry", {
    trackWidth: TRACK_SPEC.roadWidth,
    title: "DI LAB KART GRAND PRIX"
  });
  gantry.group.position.set(start.x, 0, start.z);
  gantry.group.rotation.y = start.heading;
  scene.add(gantry.group);
  const props = addProps(
    scene,
    [
      { id: "vending_machine", d: -(HALF_ROAD + 3), s: 6 },
      { id: "park_bench", d: HALF_ROAD + 3.2, s: 10 },
      { id: "nature_trophy", d: HALF_ROAD + 2.8, s: 2 },
      { id: "potted_plant", d: -(HALF_ROAD + 2.5), s: -4 }
    ].map(({ id, d, s }) => {
      const f = circuit.sample(s);
      return { id, x: f.x + f.rx * d, z: f.z + f.rz * d, rotY: f.heading };
    })
  );

  const updateItemBoxes = addItemBoxes(scene, state.itemBoxes);
  const updateBananas = createBananaMeshes(scene, kit.track);

  const playerAvatar = createKartAvatar(scene, {
    shirtHex: "#0284c7",
    label: player.name,
    name: player.name,
    preferCustomForSelf: true,
    vehicle: player.vehicle
  });
  const shieldDome = new THREE.Mesh(
    new THREE.SphereGeometry(1.45, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, wireframe: true })
  );
  shieldDome.position.y = 0.85;
  playerAvatar.root.add(shieldDome);

  const rivalAvatars = rivals.map((member, i) => {
    const avatar = createKartAvatar(scene, {
      shirtHex: member.color,
      label: member.nameKo,
      name: member.nameKo,
      isPI: member.isPI,
      faceUrl: member.faceUrl,
      memberPhoto: member.photo,
      vehicle: AI_GRID[i].vehicle
    });
    enlargeNameplate(avatar);
    return avatar;
  });
  const remoteAvatars = new Map(); // cid -> { avatar, name, faceUv }

  // Scratch objects: the frame path allocates nothing
  const fxPos = new THREE.Vector3();
  const cameraGoal = new THREE.Vector3();
  const lookGoal = new THREE.Vector3();
  const cameraPos = new THREE.Vector3();
  const lookPos = new THREE.Vector3();
  const remoteGoal = new THREE.Vector3();
  const poseOptions = { mode: "drive", lean: 0 };
  let cameraReady = false;
  let driftFxAcc = 0;
  let boostFxAcc = 0;

  function applyPose(avatar, mode, lean, dt, nowSec) {
    poseOptions.mode = mode;
    poseOptions.lean = lean;
    avatarApi.updateAvatarPose(avatar, poseOptions, dt, nowSec, fx);
  }

  function updatePlayer(pose, dt, nowSec) {
    const p = state.player;
    const mode = kartPose(p);
    playerAvatar.root.position.set(pose.x, 0, pose.z);
    playerAvatar.bodyPivot.rotation.y = pose.yaw;
    applyPose(playerAvatar, mode, pose.driftAngle * 2.2, dt, nowSec);
    shieldDome.visible = p.shieldTimer > 0;
    shieldDome.rotation.y = nowSec * 3;

    // Separate timers: drifting while boosting must not thin out either effect
    driftFxAcc = p.driftDir !== 0 ? driftFxAcc + dt : 0;
    if (driftFxAcc >= DRIFT_SPARK_SEC) {
      driftFxAcc = 0;
      const [large, small] = ARCADE.miniTurbo;
      const color = p.driftTime >= large.chargeSec ? 0xf59e0b : p.driftTime >= small.chargeSec ? 0x38bdf8 : 0xe2e8f0;
      fx.spawnBoostSpark(fxPos.set(pose.x, 0.25, pose.z), color);
    }
    boostFxAcc = mode === "kart_boost" ? boostFxAcc + dt : 0;
    if (boostFxAcc >= BOOST_SPARK_SEC) {
      boostFxAcc = 0;
      fxPos.set(pose.x - Math.sin(pose.heading) * 0.9, 0.4, pose.z - Math.cos(pose.heading) * 0.9);
      fx.spawnBoostSpark(fxPos, 0x38bdf8);
    }
  }

  function updateRivals(poses, dt, nowSec) {
    rivalAvatars.forEach((avatar, i) => {
      const ai = state.ai[i];
      avatar.root.visible = ai.active;
      if (!ai.active) return;
      avatar.root.position.set(poses[i].x, 0, poses[i].z);
      avatar.bodyPivot.rotation.y = poses[i].yaw;
      applyPose(avatar, ai.spinTimer > 0 ? "spinout" : ai.boostTimer > 0 ? "kart_boost" : "drive", ai.vd * 0.05, dt, nowSec);
    });
  }

  function remoteAvatarFor(entry, kart) {
    let remote = remoteAvatars.get(entry.cid);
    if (!remote) {
      const avatar = createKartAvatar(scene, {
        shirtHex: entry.color || "#0d9488",
        label: entry.name,
        name: entry.name,
        faceUrl: entry.faceUv,
        vehicle: entry.vehicle
      });
      enlargeNameplate(avatar);
      avatar.root.position.set(kart.x, 0, kart.z);
      avatar.bodyPivot.rotation.y = kart.yaw;
      remote = { avatar, name: entry.name, faceUv: entry.faceUv };
      remoteAvatars.set(entry.cid, remote);
      return remote;
    }
    if (remote.name !== entry.name || remote.faceUv !== entry.faceUv) {
      if (remote.name !== entry.name) remote.avatar.setLabel(entry.name);
      remote.avatar.setFaceUv(entry.faceUv, entry.name);
      remote.name = entry.name;
      remote.faceUv = entry.faceUv;
    }
    mountVehicle(remote.avatar, entry.vehicle);
    return remote;
  }

  // karts: predictRemote() output, one per entry; outsiders are hidden while a race is on
  function updateRemotes(entries, karts, racingOnly, dt, nowSec) {
    karts.forEach((kart) => {
      const entry = entries.get(kart.id);
      const { avatar } = remoteAvatarFor(entry, kart);
      avatar.root.visible = !racingOnly || entry.inGrid;
      if (!avatar.root.visible) return;
      const follow = damp(REMOTE_FOLLOW_RATE, dt);
      const { position } = avatar.root;
      const { rotation } = avatar.bodyPivot;
      remoteGoal.set(kart.x, 0, kart.z);
      if (position.distanceToSquared(remoteGoal) > REMOTE_SNAP_DIST_SQ) position.copy(remoteGoal);
      else position.lerp(remoteGoal, follow);
      const turn = kart.yaw - rotation.y;
      rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * follow;
      applyPose(avatar, entry.pose === "kart_boost" || entry.pose === "spinout" ? entry.pose : "drive", 0, dt, nowSec);
    });
    if (remoteAvatars.size === entries.size) return;
    remoteAvatars.forEach(({ avatar }, cid) => {
      if (entries.has(cid)) return;
      avatarApi.disposeAvatar(avatar, scene);
      remoteAvatars.delete(cid);
    });
  }

  function moveCamera(positionRate, lookRate, dt) {
    if (cameraReady) {
      cameraPos.lerp(cameraGoal, damp(positionRate, dt));
      lookPos.lerp(lookGoal, damp(lookRate, dt));
    } else {
      cameraPos.copy(cameraGoal);
      lookPos.copy(lookGoal);
      cameraReady = true;
    }
    camera.position.copy(cameraPos);
    camera.lookAt(lookPos);
  }

  function orbitCamera(pose, dt, nowSec) {
    const angle = pose.heading + Math.PI + Math.sin(nowSec * 0.45) * 0.65;
    cameraGoal.set(pose.x + Math.sin(angle) * 5.6, 2.35, pose.z + Math.cos(angle) * 5.6);
    lookGoal.set(pose.x, 1.05, pose.z);
    camera.up.set(0, 1, 0);
    easeFov(camera, 56, 5, dt);
    moveCamera(4.5, 5.5, dt);
  }

  function chaseCamera(pose, speedLevel, dt) {
    const fx0 = Math.sin(pose.heading);
    const fz0 = Math.cos(pose.heading);
    const slide = pose.driftAngle * 1.8;
    cameraGoal.set(pose.x - fx0 * 7.8 - fz0 * slide, 3.65, pose.z - fz0 * 7.8 + fx0 * slide);
    lookGoal.set(pose.x + fx0 * 11.5, 1.15, pose.z + fz0 * 11.5);
    const bank = Math.max(-0.04, Math.min(0.04, -pose.driftAngle * 0.085));
    camera.up.set(-fz0 * bank, 1, fx0 * bank).normalize();
    easeFov(camera, [62, 68, 74][speedLevel], 6, dt);
    moveCamera(9.5, 11, dt);
    if (speedLevel > 0 && !prefersReducedMotion()) {
      const shake = speedLevel * 0.04;
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake * 0.6;
    }
  }

  return {
    isTouch: kit.isTouch,

    /**
     * frame: { pose, entries, karts, orbit, racingOnly, speedLevel, dt, nowSec }
     * pose is interpolateArcade() output; speedLevel is 0 normal, 1 mini-turbo, 2 boost.
     */
    render({ pose, entries, karts, orbit, racingOnly, speedLevel, dt, nowSec }) {
      updatePlayer(pose.player, dt, nowSec);
      updateRivals(pose.ai, dt, nowSec);
      updateRemotes(entries, karts, racingOnly, dt, nowSec);
      updateItemBoxes(nowSec);
      updateBananas(state.bananas);
      padTexture.offset.y = -(nowSec * 1.8) % 1;
      kit.cloudMesh.material.map.offset.x = (nowSec * 0.006) % 1;
      fx.update(dt);
      if (orbit) orbitCamera(pose.player, dt, nowSec);
      else chaseCamera(pose.player, speedLevel, dt);
      renderer.render(scene, camera);
    },

    /** Smoke and sparks for simulation events that happen at a place. */
    showEvent(event) {
      if (event.type === "wall_bump") {
        fx.spawnSmokePuff(fxPos.set(event.x, 0.45, event.z), 0, 0.5, 0, 0.36, 0.45, 0.65);
      } else if (event.type === "banana_hit" && !event.blocked) {
        fx.spawnSmokePuff(fxPos.set(event.x, 0.4, event.z), 0, 0.5, 0, 0.45, 0.65, 0.65);
      } else if (event.type === "kart_bump") {
        fx.spawnBoostSpark(fxPos.set(event.x, 0.6, event.z), event.kind === "ai" ? 0xfbbf24 : 0x2dd4bf);
      }
    },

    setVehicle: (vehicleId) => mountVehicle(playerAvatar, vehicleId),
    setName(name, faceUv) {
      playerAvatar.setLabel(name);
      playerAvatar.setFaceUv(faceUv, name);
    },
    snapCamera() {
      cameraReady = false;
    },
    applyQuality: kit.applyQuality,

    dispose() {
      // First, while avatars and props are still attached and their shared resources reachable
      releaseSceneGpu(scene);
      props.forEach((prop) => prop.dispose && prop.dispose());
      gantry.dispose();
      [playerAvatar, ...rivalAvatars, ...[...remoteAvatars.values()].map((remote) => remote.avatar)].forEach((avatar) =>
        avatarApi.disposeAvatar(avatar, scene)
      );
      remoteAvatars.clear();
      fx.dispose();
      kit.dispose();
    }
  };
}
