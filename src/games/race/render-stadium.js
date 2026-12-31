// Quick-draw stadium scene. Reads draw state, owns every mesh, never changes the rules state.
import { DRAW } from "./data.js";
import { addInstances, addProps, checkerTexture, damp, easeFov, matrixAt, prefersReducedMotion, releaseSceneGpu } from "./render.js";

const LANES = 10;
const TRACK_WIDTH = 20.4;
const HALF_WIDTH = TRACK_WIDTH / 2;
const LENGTH = DRAW.worldLen;
const SURFACE_LENGTH = LENGTH + 18;
const TAG_ASPECT = 512 / 96;
const BOOST_SPARK_SEC = 0.09;
const CONFETTI = [0x005bac, 0xd97706, 0x0f766e, 0xf8fafc];

function flat(scene, width, length, material, y, z) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, y, z);
  scene.add(mesh);
}

function trackMaterial() {
  const core = window.YHIHCore;
  const tartan = core.getPbrTextureSet("tartan_track");
  const map = core.makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      for (let x = 0; x < w; x += 256) {
        for (let y = 0; y < h; y += 256) ctx.drawImage(tartan.canvas, x, y, 256, 256);
      }
      const lane = w / LANES;
      for (let i = 1; i < LANES; i++) {
        if (i % 2 === 1) {
          ctx.fillStyle = "rgba(0,0,0,0.06)";
          ctx.fillRect(i * lane, 0, lane, h);
        }
        ctx.fillStyle = "rgba(248,250,252,0.88)";
        ctx.fillRect(i * lane - 1.5, 0, 3, h);
      }
      ctx.fillStyle = "rgba(248,250,252,0.96)";
      ctx.fillRect(0, 0, 8, h);
      ctx.fillRect(w - 8, 0, 8, h);
    },
    1,
    1,
    { anisotropy: 4 }
  );
  const tiled = (source) => {
    const texture = source.clone();
    texture.repeat.set(Math.round(TRACK_WIDTH / 2), Math.round(SURFACE_LENGTH / 2));
    texture.needsUpdate = true;
    return texture;
  };
  const normalMap = tiled(tartan.normalMap);
  const roughnessMap = tiled(tartan.roughnessMap);
  const low = core.getGraphicsQuality() === "low";
  const material = new THREE.MeshStandardMaterial({
    map,
    normalMap: low ? null : normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: low ? null : roughnessMap,
    roughness: low ? 0.85 : 1,
    metalness: 0.04,
    envMapIntensity: low ? 0 : 0.85
  });
  // Read by the engine's applyQuality() when the graphics quality is toggled
  material.userData.__pbrBackup = { normalMap, roughnessMap, highRoughness: 1, fallbackRoughness: 0.85, envMapIntensity: 0.85 };
  return material;
}

function addTrack(scene) {
  const core = window.YHIHCore;
  const builder = core.createVoxelBuilder(scene);
  const middle = LENGTH / 2 + 3;
  builder.addFloorPlane(0, -0.05, LENGTH / 2 + 8, 150, LENGTH + 110, "grass", { repU: 64, repV: 96 });
  flat(scene, TRACK_WIDTH, SURFACE_LENGTH, trackMaterial(), 0.004, middle);
  [-1, 1].forEach((side) => {
    builder.addBox(side * (HALF_WIDTH + 0.25), 0.1, middle, 0.42, 0.2, SURFACE_LENGTH, "marble", { repU: 40, repV: 1 });
  });

  const stripe = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  flat(scene, TRACK_WIDTH, 0.44, stripe, 0.01, 0);
  for (let i = 1; i < 6; i++) {
    const z = (i / 6) * LENGTH;
    flat(scene, TRACK_WIDTH, 0.16, stripe, 0.009, z);
    [-1, 1].forEach((side) => {
      const label = core.makeBillboardSprite(`${(i * DRAW.displayMeters) / 6}m`, { border: "#005bac", worldHeight: 0.74 });
      label.position.set(side * (HALF_WIDTH + 1.55), 1.08, z);
      scene.add(label);
    });
  }
  flat(scene, TRACK_WIDTH, 1.35, new THREE.MeshBasicMaterial({ map: checkerTexture({ pixelArt: true }) }), 0.012, LENGTH);
}

function addBuilding311(scene) {
  const building = new THREE.Group();
  const add = (geometry, color, y, z) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(0, y, z);
    building.add(mesh);
  };
  add(new THREE.BoxGeometry(36, 15, 11), 0xe2e8f0, 7.5, 0);
  add(new THREE.BoxGeometry(36.8, 1.5, 11.6), 0x005bac, 15.6, 0);
  const windows = new THREE.BoxGeometry(31, 1.4, 0.35);
  [4.2, 8.2, 12].forEach((y) => add(windows, 0x334155, y, -5.65));
  const sign = window.YHIHCore.makeBillboardSprite("PNU 311 · 공동연구기기동", { border: "#005bac", worldHeight: 2 });
  sign.position.set(0, 18.6, -4.5);
  building.add(sign);
  building.position.z = LENGTH + 26;
  scene.add(building);
}

function addTrees(scene) {
  const trunks = [];
  const crowns = [];
  const crownColors = [];
  [-1, 1].forEach((side) => {
    for (let i = 0; i < 8; i++) {
      const x = side * (HALF_WIDTH + 12.2 + (i % 2) * 2.1);
      const z = 6 + i * 16.5;
      const scale = 0.88 + (i % 3) * 0.16;
      trunks.push(matrixAt(x, 1.4 * scale, z, { scale }));
      crowns.push(matrixAt(x, 3.6 * scale, z, { scale }));
      crownColors.push(i % 2 === 0 ? 0x15803d : 0x0f766e);
    }
  });
  addInstances(scene, new THREE.BoxGeometry(0.65, 2.8, 0.65), new THREE.MeshLambertMaterial({ color: 0x6b4f3a }), trunks);
  addInstances(scene, new THREE.BoxGeometry(2.9, 2.6, 2.9), new THREE.MeshLambertMaterial(), crowns, crownColors);
}

function addLandmarks(scene) {
  const registry = window.YHIHRegistry;
  const gantry = registry.createObject("stadium_gantry", { trackWidth: TRACK_WIDTH, title: "PNU 311 · PROCTOR SPRINT FINISH" });
  gantry.group.position.set(0, 0, LENGTH);
  const bleachers = [-1, 1].map((side) => {
    const bleacher = registry.createObject("stadium_bleacher", { side, length: LENGTH + 10 });
    bleacher.group.position.set(side * (HALF_WIDTH + 5.2), 0, LENGTH / 2 + 2);
    return bleacher;
  });
  const objects = [gantry, ...bleachers];
  objects.forEach((object) => scene.add(object.group));
  return { objects, finishTape: gantry.finishTape };
}

function runnerPose(phase, runner) {
  if (phase === "setup" || phase === "countdown") return "countdown";
  if (runner.state === "finished") return "victory";
  return runner.state === "normal" ? "run" : runner.state; // "boost" and "trip" are pose names too
}

/** Runners shown are draw-core runners; call setRunners() whenever the line-up changes. */
export function createStadiumView({ canvas }) {
  const core = window.YHIHCore;
  const avatarApi = window.YHIHAvatar;
  const kit = core.createSceneKit({
    canvas,
    mode: "outdoor",
    bgHex: 0x8bc4f9,
    fogNear: 58,
    fogFar: 210,
    fov: 46,
    shadows: false,
    celestialFaces: true
  });
  const { scene, camera, renderer, track } = kit;
  const fx = core.createFxSystem(scene);

  addTrack(scene);
  addBuilding311(scene);
  if (core.getGraphicsQuality() !== "low") addTrees(scene);
  const { objects, finishTape } = addLandmarks(scene);
  const props = addProps(scene, [
    { id: "vending_machine", x: -(HALF_WIDTH + 2.2), z: 6, rotY: Math.PI / 2 },
    { id: "park_bench", x: HALF_WIDTH + 2.4, z: 18, rotY: -Math.PI / 2 },
    { id: "potted_plant", x: -(HALF_WIDTH + 2.1), z: LENGTH - 2, rotY: 0 },
    { id: "nature_trophy", x: HALF_WIDTH + 2.1, z: LENGTH + 1.2, rotY: 0 }
  ]);

  const railGeometry = track(new THREE.BoxGeometry(0.18, 0.08, 0.95));
  const pedalGeometry = track(new THREE.BoxGeometry(0.38, 0.22, 0.16));
  const railMaterial = track(new THREE.MeshLambertMaterial({ color: 0xcbd5e1 }));
  const pedalMaterial = track(new THREE.MeshLambertMaterial({ color: 0x0f2942 }));
  const startBlocks = new THREE.Group();
  scene.add(startBlocks);

  const figures = new Map(); // runner id -> { avatar, tag, tagBaseY, laneX, sparkAcc, tripped }

  const fxPos = new THREE.Vector3();
  const cameraGoal = new THREE.Vector3();
  const lookGoal = new THREE.Vector3();
  const cameraPos = new THREE.Vector3();
  const lookPos = new THREE.Vector3();
  const poseOptions = { mode: "countdown", phase: 0, seed: 0 };
  let cameraReady = false;

  // The countdown and setup scenes need no drawing while scrolled away
  let onScreen = true;
  const observer = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
  });
  observer.observe(canvas);

  function clearRunners() {
    figures.forEach(({ avatar, tag }) => {
      tag.removeFromParent();
      tag.material.map.dispose();
      tag.material.dispose();
      avatarApi.disposeAvatar(avatar, scene);
    });
    figures.clear();
    startBlocks.clear();
  }

  function addRunner(runner, laneX, isSelf) {
    const avatar = avatarApi.createAvatar({
      scene,
      shirtHex: runner.color,
      label: "",
      name: runner.nameKo,
      isPI: runner.isPI,
      faceUrl: runner.faceUrl,
      memberPhoto: runner.photo,
      preferCustomForSelf: isSelf,
      withBoostFx: true,
      withTripFx: true,
      scale: 1.02
    });
    const tag = core.makeBillboardSprite(runner.isPI ? `★ ${runner.nameKo}` : runner.nameKo, {
      bg: "rgba(255, 255, 255, 0.96)",
      fg: "#0f172a",
      border: runner.isPI ? "#b45309" : runner.color,
      fontSize: 46,
      worldHeight: 0.92,
      alwaysOnTop: true
    });
    avatar.root.add(tag);
    avatar.root.position.set(laneX, 0, 0);
    const tagBaseY = 2.38 + (runner.lane % 3) * 0.44;
    figures.set(runner.id, { avatar, tag, tagBaseY, laneX, sparkAcc: 0, tripped: false });

    const rail = new THREE.Mesh(railGeometry, railMaterial);
    rail.position.set(laneX, 0.045, -0.55);
    const pedal = new THREE.Mesh(pedalGeometry, pedalMaterial);
    pedal.position.set(laneX, 0.12, -0.82);
    pedal.rotation.x = 0.32;
    startBlocks.add(rail, pedal);
  }

  function updateRunner(runner, z, phase, dt, nowSec) {
    const figure = figures.get(runner.id);
    const { avatar, laneX } = figure;
    const mode = runnerPose(phase, runner);
    const shownZ = runner.state === "finished" ? LENGTH + 1.8 + (runner.rank % 3) * 0.55 : z;
    avatar.root.position.set(laneX, 0, shownZ);
    poseOptions.mode = mode;
    poseOptions.phase = runner.stridePhase;
    poseOptions.seed = runner.lane;
    avatarApi.updateAvatarPose(avatar, poseOptions, dt, nowSec, fx);

    figure.sparkAcc = mode === "boost" ? figure.sparkAcc + dt : 0;
    if (figure.sparkAcc >= BOOST_SPARK_SEC) {
      figure.sparkAcc = 0;
      fx.spawnBoostSpark(fxPos.set(laneX, 0.55, shownZ - 0.35), 0xd97706);
      fx.spawnBoostSpark(fxPos.set(laneX, 0.42, shownZ - 0.45), 0x005bac);
    }
    if (mode === "trip" && !figure.tripped) {
      fx.spawnSmokePuff(fxPos.set(laneX, 0.3, shownZ), 0, 0.5, 0, 0.38, 0.7, 0.6);
    }
    figure.tripped = mode === "trip";
  }

  // pack: { lead, mean, last } in world metres
  function aimCamera({ phase, camMode, winnerIn, count, pack, narrow, nowSec }) {
    if (phase === "setup") {
      const height = narrow ? 5.4 : 6.2 + Math.sin(nowSec * 0.24) * 0.5;
      cameraGoal.set(Math.sin(nowSec * 0.32) * (narrow ? 5.2 : 8.5), height, narrow ? -9.5 : -11.5);
      lookGoal.set(0, 1.4, narrow ? 12 : 18);
      return;
    }
    if (phase === "countdown") {
      cameraGoal.set(HALF_WIDTH + (narrow ? 1.8 : 3.2), 4.2, narrow ? 6.8 : 8.2);
      lookGoal.set(0, 1.1, 0.5);
      return;
    }
    const focus = phase === "finished" ? LENGTH + 0.5 : pack.lead * 0.68 + pack.mean * 0.32;
    if (camMode === "chase") {
      cameraGoal.set(0, 5.8 + Math.min(3, count * 0.16), focus - (narrow ? 10.2 : 12.2));
      lookGoal.set(0, 1.1, Math.min(LENGTH + 6, focus + 9.5));
    } else if (camMode === "overview") {
      const middle = Math.max(12, Math.min(LENGTH - 8, (pack.lead + pack.last) / 2));
      cameraGoal.set(HALF_WIDTH + (narrow ? 14.5 : 17.5), 13.5 + Math.min(4.5, count * 0.3), middle - 8);
      lookGoal.set(0, 0.8, middle + 6);
    } else if (phase === "running" && !winnerIn && pack.lead >= LENGTH * 0.9) {
      cameraGoal.set(HALF_WIDTH + (narrow ? 3.8 : 5.8), 3.8, LENGTH + 5.2);
      lookGoal.set(0, 1.1, LENGTH - 1.5);
    } else {
      const height = narrow ? 4.8 : 5.2 + Math.min(2.2, count * 0.15);
      cameraGoal.set(HALF_WIDTH + (narrow ? 3.4 : 6.8), height, focus + (narrow ? 8.8 : 11));
      lookGoal.set(0, 1, focus - 1.4);
    }
  }

  function moveCamera(dt, fast) {
    if (cameraReady) {
      const follow = damp(4.2, dt);
      cameraPos.lerp(cameraGoal, follow);
      lookPos.lerp(lookGoal, follow);
    } else {
      cameraPos.copy(cameraGoal);
      lookPos.copy(lookGoal);
      cameraReady = true;
    }
    camera.position.copy(cameraPos);
    camera.lookAt(lookPos);
    easeFov(camera, fast ? 56 : 46, 5, dt);
    if (fast && !prefersReducedMotion()) {
      camera.position.x += (Math.random() - 0.5) * 0.07;
      camera.position.y += (Math.random() - 0.5) * 0.042;
    }
  }

  // Name tags keep a readable size on screen at any distance
  function resizeTags(narrow, canvasHeight) {
    const pixels = narrow ? 27 : 22;
    const min = narrow ? 0.82 : 0.66;
    const max = narrow ? 1.38 : 1.12;
    figures.forEach(({ avatar, tag, tagBaseY }) => {
      const dist = camera.position.distanceTo(avatar.root.position);
      const height = Math.min(max, Math.max(min, (pixels / Math.max(220, canvasHeight)) * 0.849 * dist));
      tag.scale.set(height * TAG_ASPECT, height, 1);
      tag.position.y = tagBaseY + (height - 0.78) * 0.48;
    });
  }

  return {
    isTouch: kit.isTouch,
    isOnScreen: () => onScreen,

    setRunners(runners) {
      clearRunners();
      const laneWidth = Math.min(2.1, (TRACK_WIDTH - 1.8) / Math.max(2, runners.length));
      const self = core.normKey(core.getStoredPlayerName());
      runners.forEach((runner) => {
        const isSelf = Boolean(self) && [runner.nameKo, runner.nameEn].some((name) => core.normKey(name) === self);
        addRunner(runner, (runner.lane - (runners.length - 1) / 2) * laneWidth, isSelf);
      });
    },

    /** frame: { phase "setup"|"countdown"|"running"|"finished", draw, alpha, camMode, fastForward, dt, nowSec } */
    render({ phase, draw, alpha, camMode, fastForward, dt, nowSec }) {
      const { runners } = draw;
      const winnerIn = draw.finishOrder.length > 0;
      const pack = { lead: 0, mean: 0, last: LENGTH };
      runners.forEach((runner) => {
        const z = ((runner.prevX + (runner.x - runner.prevX) * alpha) / DRAW.trackLen) * LENGTH;
        pack.lead = Math.max(pack.lead, z);
        pack.last = Math.min(pack.last, z);
        pack.mean += z / runners.length;
        updateRunner(runner, z, phase, dt, nowSec);
      });
      finishTape.visible = !winnerIn;
      objects.forEach((object) => object.update && object.update(dt, nowSec));
      fx.update(dt);
      kit.cloudMesh.material.map.offset.x = (nowSec * 0.005) % 1;

      const narrow = canvas.clientWidth <= 560;
      aimCamera({ phase, camMode, winnerIn, count: runners.length, pack, narrow, nowSec });
      moveCamera(dt, fastForward && phase === "running");
      resizeTags(narrow, canvas.clientHeight);
      renderer.render(scene, camera);
    },

    /** Confetti over the finish line in the winner's lane. */
    celebrate(runnerId) {
      const { laneX } = figures.get(runnerId);
      for (let i = 0; i < 16; i++) {
        fxPos.set(laneX + (Math.random() - 0.5) * 3, 1.4 + Math.random() * 1.4, LENGTH);
        fx.spawnBoostSpark(fxPos, CONFETTI[i % CONFETTI.length]);
      }
    },

    snapCamera() {
      cameraReady = false;
    },
    applyQuality: kit.applyQuality,

    dispose() {
      observer.disconnect();
      // First, while avatars and props are still attached and their shared resources reachable
      releaseSceneGpu(scene);
      clearRunners();
      props.forEach((prop) => prop.dispose && prop.dispose());
      objects.forEach((object) => object.dispose());
      fx.dispose();
      kit.dispose();
    }
  };
}
