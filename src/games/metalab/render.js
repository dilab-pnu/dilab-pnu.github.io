// MetaLab view: draws interpolated snapshots (camera, avatars, booth props, effects) and answers raycasts.
// Reads snapshots only; game rules live in core.js.

import { BOOTH_IDS, PHYSICS, getBoothCenter } from "./data.js";
import { createMetalabScene } from "./scene.js";

const REACH = Object.freeze({ DOOR: 6.5, NPC: 5.5, BOOTH: 7.5 });
const FAR_NPC_DIST = 9;
const FAR_POSE_INTERVAL = 1 / 15;
const OVERVIEW_TARGET = Object.freeze({ x: 0, y: 1.0, z: -2.0 });

/** Returns shouldRender(now). Keeps the average at maxFps on 90/120 Hz panels without halving 60 Hz ones. */
export function createFrameLimiter(maxFps) {
  const interval = 1000 / maxFps;
  const jitter = 2; // ms
  let due = -Infinity;
  return (now) => {
    if (now < due - jitter) return false;
    // On time: lock to this vsync, so a 60.05 Hz panel never drops a frame. Late: keep the average rate.
    const isOnTime = now - due < jitter;
    const isStale = now > due + interval;
    due = isOnTime || isStale ? now + interval : due + interval;
    return true;
  };
}

export function createMetalabView({
  THREE,
  engine,
  avatarApi,
  reg,
  kit,
  ledger,
  getState,
  stations,
  npcs,
  npcStates,
  defer
}) {
  const { renderer, scene, camera, track } = kit;
  camera.rotation.order = "YXZ";

  const world = createMetalabScene({ THREE, engine, reg, kit, getState, stations, defer });
  const { staticBoothHitMeshes } = world;
  const fx = engine.createFxSystem(scene, track);
  defer(() => fx.dispose());

  // -------------------------------------------------------------------------
  // Avatars
  // -------------------------------------------------------------------------
  const npcViews = [];
  const npcViewById = new Map();
  const npcHitMeshes = [];
  defer(() => npcViews.forEach((n) => avatarApi.disposeAvatar(n.avatar, scene)));

  npcStates.forEach((npcState, idx) => {
    const member = npcs[idx];
    const avatar = avatarApi.createAvatar({
      scene,
      shirtHex: member.color || "#0d9488",
      label: getState().lang === "ko" ? member.nameKo || member.name : member.name || member.nameKo,
      name: member.nameKo || member.name,
      isPI: npcState.isPI,
      faceUrl: member.face || "",
      memberPhoto: member.memberPhoto || "",
      withPikminSprout: !npcState.isPI,
      scale: 0.92
    });
    const npcView = { avatar, bubbleTimer: 0, poseTimer: (idx / npcStates.length) * FAR_POSE_INTERVAL };
    npcViews.push(npcView);
    npcViewById.set(npcState.id, npcView);
    avatar.hitMeshes.forEach((m) => {
      m.userData.npcId = npcState.id;
      m.userData.isPI = npcState.isPI;
      npcHitMeshes.push(m);
    });
  });

  // Shown only in the overhead view.
  const storedName = engine.getStoredPlayerName();
  const playerAvatar = avatarApi.createAvatar({
    scene,
    shirtHex: "#0284c7",
    label: storedName || "ME",
    name: storedName,
    preferCustomForSelf: true,
    scale: 0.94
  });
  defer(() => avatarApi.disposeAvatar(playerAvatar, scene));
  playerAvatar.root.visible = false;

  function setBubble(npcId, text, color, seconds) {
    const npcView = npcViewById.get(npcId);
    if (!npcView) return;
    npcView.avatar.setBubble(text, color);
    npcView.bubbleTimer = seconds;
  }

  function updateNpc(npcView, npc, player, dt, nowSec) {
    const { avatar } = npcView;
    if (npcView.bubbleTimer > 0) {
      npcView.bubbleTimer -= dt;
      if (npcView.bubbleTimer <= 0) avatar.setBubble("");
    }

    if (npc.squadState === "carried") {
      // Follow the live view direction; the simulated position lags mouse look by up to one tick.
      avatar.root.position.set(
        player.x - Math.sin(player.yaw) * PHYSICS.CARRY_DIST,
        player.y + PHYSICS.CARRY_HEIGHT,
        player.z - Math.cos(player.yaw) * PHYSICS.CARRY_DIST
      );
    } else {
      avatar.root.position.set(npc.x, npc.y, npc.z);
    }
    avatar.bodyPivot.rotation.y = npc.yaw;

    let poseDt = dt;
    const isFar = Math.hypot(npc.x - camera.position.x, npc.z - camera.position.z) > FAR_NPC_DIST;
    if (npc.squadState === "idle" && isFar) {
      npcView.poseTimer += dt;
      if (npcView.poseTimer < FAR_POSE_INTERVAL) return;
      poseDt = npcView.poseTimer;
    }
    npcView.poseTimer = 0;
    avatarApi.updateAvatarPose(avatar, { mode: npc.moving ? "walk" : "idle", phase: npc.phase }, poseDt, nowSec);
  }

  // -------------------------------------------------------------------------
  // Booth props
  // -------------------------------------------------------------------------
  const stationHitMeshes = [];
  const boothRuntimes = new Map(); // boothId -> { group, props[] }
  defer(() => BOOTH_IDS.forEach(clearBoothRuntime));
  BOOTH_IDS.forEach((boothId) => {
    const bc = getBoothCenter(boothId);
    const group = new THREE.Group();
    group.position.set(bc.x, 0, bc.z);
    scene.add(group);
    boothRuntimes.set(boothId, { group, props: [] });
  });

  /** For registry props that ship without their own dispose(). */
  function disposePropGroup(group) {
    const materials = new Set();
    group.traverse((obj) => {
      const isSharedGeo = obj.userData.sharedPropGeo || (obj.geometry && obj.geometry.userData.sharedPropGeo);
      if (obj.geometry && !isSharedGeo) obj.geometry.dispose();
      if (obj.material) [].concat(obj.material).forEach((m) => materials.add(m));
    });
    materials.forEach((m) => {
      if (m.userData.sharedPropMat || m.userData.sharedMat) return;
      if (m.map && !(m.map.userData && m.map.userData.sharedPbrTex)) m.map.dispose();
      m.dispose();
    });
  }

  function clearBoothRuntime(boothId) {
    const runtime = boothRuntimes.get(boothId);
    if (!runtime) return;
    runtime.props.forEach((prop) => {
      if (typeof prop.dispose === "function") prop.dispose();
      else disposePropGroup(prop.group);
      runtime.group.remove(prop.group);
    });
    runtime.props.length = 0;
    for (let i = stationHitMeshes.length - 1; i >= 0; i -= 1) {
      if (stationHitMeshes[i].userData.boothId === boothId) stationHitMeshes.splice(i, 1);
    }
  }

  function rebuildBoothVisuals(boothId, items) {
    clearBoothRuntime(boothId);
    const runtime = boothRuntimes.get(boothId);
    items.forEach((item) => {
      const prop = reg.createProp(item.id, item.meta || item);
      if (!prop || !prop.group) return; // the server may hold ids this client version does not know
      prop.group.position.set(item.x || 0, item.y || 0, item.z || 0);
      prop.group.rotation.y = item.rotY || 0;
      prop.group.traverse((m) => {
        if (!m.isMesh) return;
        m.userData.boothId = boothId;
        if (item.id === "samtanbyme") m.userData.samtanbymeItem = item;
        stationHitMeshes.push(m);
      });
      runtime.group.add(prop.group);
      runtime.props.push(prop);
      ledger.collect(prop.group, { sharedOnly: true });
    });
  }

  // -------------------------------------------------------------------------
  // Raycasts (on demand only, never per frame)
  // -------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const pickNdc = new THREE.Vector2();

  function aim(ndcX, ndcY) {
    camera.updateMatrixWorld();
    pickNdc.set(ndcX, ndcY);
    raycaster.setFromCamera(pickNdc, camera);
  }
  function nearestHit(meshes, maxDistance) {
    const hit = raycaster.intersectObjects(meshes, false)[0];
    return hit && hit.distance <= maxDistance ? hit.object : null;
  }

  /** What the crosshair points at: { type: "door" | "npc" | "screen" | "booth", ... } or null. */
  function pickCenter({ doorOpen, carriedId }) {
    aim(0, 0);
    if (!doorOpen && nearestHit(world.doorHitMeshes, REACH.DOOR)) return { type: "door" };

    // The carried companion fills the view center, so it must not block what is behind it.
    const candidates = carriedId ? npcHitMeshes.filter((m) => m.userData.npcId !== carriedId) : npcHitMeshes;
    const npcMesh = nearestHit(candidates, REACH.NPC);
    if (npcMesh && (npcMesh.userData.isPI || !carriedId)) {
      return { type: "npc", npcId: npcMesh.userData.npcId, isPI: npcMesh.userData.isPI };
    }

    const boothMesh = nearestHit(stationHitMeshes.concat(staticBoothHitMeshes), REACH.BOOTH);
    if (!boothMesh) return null;
    if (boothMesh.userData.samtanbymeItem) return { type: "screen", item: boothMesh.userData.samtanbymeItem };
    return { type: "booth", boothId: boothMesh.userData.boothId };
  }

  /** Booth id under a tap in the overhead view, or "". */
  function triggerOverviewPick(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return "";
    aim(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const hits = raycaster.intersectObjects(stationHitMeshes.concat(staticBoothHitMeshes), false);
    return hits.length > 0 ? hits[0].object.userData.boothId || "" : "";
  }

  // -------------------------------------------------------------------------
  // Camera and frame
  // -------------------------------------------------------------------------
  const orbit = { yaw: 0.35, pitch: 0.85, dist: 36 };

  function updateCamera(shown, dt, nowSec) {
    const { player } = shown;
    if (shown.mode !== "overview") {
      camera.position.set(player.x, player.y + PHYSICS.EYE_HEIGHT, player.z);
      camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
      return;
    }
    playerAvatar.root.position.set(player.x, 0, player.z);
    playerAvatar.bodyPivot.rotation.y = player.yaw + Math.PI;
    avatarApi.updateAvatarPose(playerAvatar, { mode: "idle" }, dt, nowSec);
    const flat = Math.cos(orbit.pitch) * orbit.dist;
    camera.position.set(Math.sin(orbit.yaw) * flat, Math.sin(orbit.pitch) * orbit.dist, Math.cos(orbit.yaw) * flat);
    camera.lookAt(OVERVIEW_TARGET.x, OVERVIEW_TARGET.y, OVERVIEW_TARGET.z);
  }

  function renderFrame(shown, dt, nowSec) {
    updateCamera(shown, dt, nowSec);
    world.update(dt, nowSec);
    boothRuntimes.forEach(({ props }) => {
      props.forEach((prop) => {
        if (typeof prop.update === "function") prop.update(dt, nowSec);
      });
    });
    shown.npcs.forEach((npc, i) => updateNpc(npcViews[i], npc, shown.player, dt, nowSec));
    fx.update(dt);
    if (kit.cloudMesh) kit.cloudMesh.material.map.offset.x = (nowSec * 0.004) % 1;
    renderer.render(scene, camera);
  }

  return {
    renderFrame,
    rebuildBoothVisuals,
    pickCenter,
    triggerOverviewPick,
    setBubble,
    openDoor: world.openDoor,
    syncLanguage: world.syncLanguage,
    setMode(mode) {
      world.setCeilingVisible(mode !== "overview");
      playerAvatar.root.visible = mode === "overview";
    },
    orbitBy(dx, dy) {
      orbit.yaw -= dx * 0.006;
      orbit.pitch = Math.max(0.35, Math.min(1.42, orbit.pitch + dy * 0.005));
    },
    zoomBy(deltaY) {
      orbit.dist = Math.max(16, Math.min(56, orbit.dist + deltaY * 0.03));
    },
    spawnLandingPuff(x, z) {
      fx.spawnSmokePuff(new THREE.Vector3(x, 0.25, z), 0, 0.4, 0, 0.3, 0.6, 0.5);
    },
    setPlayerIdentity(label, faceUrl) {
      playerAvatar.setLabel(label);
      playerAvatar.setFaceUv(faceUrl, label);
    },
    /** The reflection map is a render target, so its pixels do not survive a lost WebGL context. */
    restoreAfterContextLoss() {
      engine.attachPbrEnvironment(renderer, scene, "outdoor", track);
      kit.syncSize();
    }
  };
}
