// Your Home Is Here — entry point. Builds every module, hands each one the callbacks it needs, and
// runs the frame loop. No other module imports from input/, net/, ui/ and render/ at the same time.

import { CREATIVE_REACH, GUEST_HOME_SLUG_KEY, VEHICLES } from "./data/constants.js";
import { findRoomEditAt, findRoomForPlayer, isPersonalWorldId, sanitizeWorldId } from "./data/world-layout.js";
import { createFixedStepper, interpolatePlayer, snapshotPlayer } from "./core/physics.js";
import { createYhihState, dispatch as reduce } from "./core/state.js";
import { getPersonalWorldId } from "./core/permissions.js";
import { getWorldQuery, raycastVoxel } from "./core/world-data.js";
import { getEngine, getMissingEngineParts } from "./engine.js";
import { createMaterials } from "./render/materials.js";
import { createSceneRenderer } from "./render/scene.js";
import { createCampus, getKstDateString } from "./render/campus.js";
import { createChunkRenderer } from "./render/chunks.js";
import { createEnvironment } from "./render/environment.js";
import { createEntities } from "./render/entities.js";
import { createEffects } from "./render/effects.js";
import { createControls } from "./input/controls.js";
import { createInteractions } from "./input/interactions.js";
import { createNetClient, fetchGuestLogs, postGuestLogAction, readStoredGhToken } from "./net/client.js";
import { createSync, loadSavedVehicleId } from "./net/sync.js";
import { createAuthUi } from "./ui/auth-ui.js";
import { createHud } from "./ui/hud.js";
import { createModals } from "./ui/modals.js";

const MAX_FRAME_SEC = 0.05; // longest step for animations after a stall
const IDLE_KICK_MS = 10 * 60 * 1000;
const IDLE_CHECK_MS = 10000;
const VERSION_CHECK_MS = 60000;
const PRESENCE_MS = 15000;
const GUEST_BLOCK_CHECK_MS = 5000;
const PORTAL_RADIUS = 1.15;
const PORTAL_HEIGHT = 2.2;
const PORTAL_ARRIVAL_PAUSE_MS = 3000;

// The game has one mode. Creative players may fly.
const gameMode = "creative";
function canFly() { return gameMode === "creative"; }

// Every timer of the page goes through one of these, so none can fire after dispose(). With
// getScope the callback also runs only while the scope is still the one it was set in.
function createTimers(getScope = () => "") {
  const timers = new Set();
  const cancel = (id) => {
    clearTimeout(id); // timeouts and intervals share one id pool
    timers.delete(id);
  };
  return {
    after(ms, fn) {
      const scope = getScope();
      const id = setTimeout(() => {
        timers.delete(id);
        if (getScope() === scope) fn();
      }, ms);
      timers.add(id);
      return id;
    },
    every(ms, fn) {
      const id = setInterval(fn, ms);
      timers.add(id);
      return id;
    },
    cancel,
    clear: () => timers.forEach(cancel)
  };
}

// [wave, start Hz, end Hz, seconds, volume, delay]
const SFX = {
  break: [["triangle", 190, 90, 0.08, 0.08, 0]],
  place: [["sine", 280, 420, 0.06, 0.07, 0]],
  puff: [["sine", 160, 110, 0.22, 0.035, 0]],
  chime: [["sine", 659, 659, 0.14, 0.07, 0], ["sine", 880, 880, 0.24, 0.08, 0.12]],
  smoke_ring: [["sine", 523, 784, 0.16, 0.04, 0], ["sine", 1047, 1047, 0.22, 0.035, 0.1]],
  hurt: [["sawtooth", 165, 48, 0.24, 0.14, 0], ["square", 105, 38, 0.20, 0.10, 0.03]],
  punch: [["triangle", 220, 62, 0.11, 0.14, 0], ["sawtooth", 140, 48, 0.09, 0.09, 0.015]],
  throw: [["sine", 340, 170, 0.09, 0.07, 0]],
  gunshot: [["sawtooth", 560, 75, 0.14, 0.16, 0], ["square", 240, 48, 0.16, 0.12, 0.01]]
};

function createAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  let audioCtx = null; // browsers allow sound only after the first input, so it is created on use
  let isClosed = false;

  function playTone([wave, fromHz, toHz, seconds, volume, delay]) {
    const start = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(fromHz, start);
    osc.frequency.exponentialRampToValueAtTime(toHz, start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.01);
  }

  return {
    play(kind) {
      if (!Ctx || isClosed || !SFX[kind]) return;
      if (!audioCtx) audioCtx = new Ctx();
      // Stays suspended, and silent, when the browser still waits for the first input.
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      SFX[kind].forEach(playTone);
    },
    dispose() {
      isClosed = true;
      if (audioCtx) audioCtx.close().catch(() => {}); // already closed by the browser
    }
  };
}

// The visitor's own world name, kept in this browser. Without storage it lasts as long as the page.
function loadGuestHomeSlug(clientId) {
  try {
    let slug = localStorage.getItem(GUEST_HOME_SLUG_KEY) || "";
    if (!slug) {
      slug = `g${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(GUEST_HOME_SLUG_KEY, slug);
    }
    return slug;
  } catch (_) {
    return `g${clientId.slice(-6).toLowerCase()}`;
  }
}

function startGame() {
  const { THREE, props } = getEngine();
  const canvas = document.getElementById("game-canvas");
  const clientId = `c_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
  const startWorldId = sanitizeWorldId(new URLSearchParams(window.location.search).get("world"));

  const abort = new AbortController();
  const { signal } = abort;
  const audio = createAudio();
  let state = null;
  const getState = () => state;
  const isPersonalWorld = () => isPersonalWorldId(state ? state.currentWorldId : startWorldId);
  const timers = createTimers();
  const worldTimers = createTimers(() => state.currentWorldId); // dropped when the player travels

  let disposed = false;
  let hasStartedOnce = false;
  let idleKicked = false;
  let clientOutdated = false;
  let lastActivityAt = Date.now();

  // Modules built further down. The callbacks below look them up when they run.
  const ctx = { entities: null, net: null, sync: null, hud: null, modals: null, authUi: null, controls: null, interactions: null };
  const showToast = (text) => ctx.hud.showToast(text);

  // -- World and rendering ------------------------------------------------------------------------

  // Render pose: the player between two physics ticks. Render modules keep this object.
  const player = { x: 0, y: 3, z: 0, yaw: 0, pitch: 0, stepOffset: 0 };
  player.z = isPersonalWorld() ? 7.0 : 16.5; // the campus is built around the spawn point

  const materials = createMaterials();
  const sceneKit = createSceneRenderer({
    canvas,
    materials,
    worldId: startWorldId,
    getOnlineCount: () => (ctx.entities ? ctx.entities.remotePlayers.size + 1 : 1),
    onContextLost: () => showToast("그래픽 장치 연결이 끊겨 화면을 복구하는 중입니다."),
    onContextRestored: () => showToast("화면을 복구했습니다.")
  });
  const campus = createCampus({ sceneKit, player, getState, dispatch });
  state = createYhihState({
    worldId: startWorldId,
    clientId,
    vehicleId: loadSavedVehicleId(),
    auth: { name: "Guest", isGuest: true, guestHomeSlug: loadGuestHomeSlug(clientId) },
    propDefs: props.PROP_DEF_BY_ID,
    staticColliders: campus.staticPropColliders
  });
  let shownWorld = state.world;
  const chunks = createChunkRenderer({ sceneKit, materials, player, world: shownWorld });
  const environment = createEnvironment({
    sceneKit,
    player,
    lanternPositions: chunks.lanternPositions,
    onPhaseChange: (label) => {
      if (ctx.hud) ctx.hud.setTimePhase(label);
    }
  });
  const entities = createEntities({
    sceneKit,
    environment,
    player,
    staticSeats: campus.staticSeats,
    getState,
    dispatch,
    onOnlineCountChange: () => ctx.hud.updateOnlineCountUI(),
    onPropImageNeeded: (hash) => ctx.sync.fetchPropImage(hash)
  });
  ctx.entities = entities;
  const effects = createEffects({
    sceneKit,
    environment,
    entities,
    player,
    getState,
    postAction: (payload) => ctx.net.postAction(payload),
    sendMove: (force) => ctx.sync.sendMove(force),
    playVoxelSfx: audio.play,
    showToast,
    renderPropActionBar: () => ctx.hud.renderPropActionBar(),
    onAshtrayState: (ashtray) => ctx.sync.setAshtray(ashtray)
  });
  campus.propLights.forEach((light) => environment.addPropLight(light));
  campus.refreshRoomSigns();
  environment.applyTimeOfDay();

  // -- Core actions and their effects -------------------------------------------------------------

  function dispatch(action) {
    reduce(state, action).effects.forEach(applyEffect);
  }

  const EFFECT_HANDLERS = {
    toast: ({ text }) => showToast(text),
    sfx: ({ kind }) => {
      audio.play(kind);
      if (kind === "hurt") ctx.hud.flashDamage();
    },
    pose: () => ctx.sync.sendMove(true),
    chunkDirty: (effect) => {
      // Travelling and resetting replace the world object; edits change it in place.
      if (shownWorld === state.world) {
        chunks.markDirty(effect);
        return;
      }
      shownWorld = state.world;
      snapRenderPose();
      chunks.setWorld(shownWorld);
    },
    save: ({ scope }) => ctx.sync.scheduleSave(scope),
    clearSave: ({ worldId }) => ctx.sync.clearLocalSave(worldId),
    net: (effect) => { ctx.sync.sendEdit(effect); },
    worldChanged: ({ worldId }) => {
      sceneKit.showWorld(worldId);
      campus.syncPortalGatePosition(worldId);
      effects.clearTransientEffects();
      entities.clearRemotePlayers();
    },
    playerEvent: ({ event }) => {
      if (event.type !== "respawn" || event.reason !== "knockout") return;
      effects.extinguishCigarette();
      ctx.controls.releaseInput();
      ctx.hud.closeMenus();
    }
  };
  function applyEffect(effect) {
    EFFECT_HANDLERS[effect.type](effect);
  }

  // -- Aim ----------------------------------------------------------------------------------------

  const raycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDir = new THREE.Vector3();
  const rayEuler = new THREE.Euler();
  let currentAim = { hit: null, prop: null, seat: null };

  // The crosshair ray as of now. In first person it follows the latest look angles, which the
  // camera only picks up with the next frame.
  function updateCrosshairRay() {
    sceneKit.camera.getWorldPosition(rayOrigin);
    if (entities.getCameraViewMode() === 0) {
      rayDir.set(0, 0, -1).applyEuler(rayEuler.set(state.player.pitch, state.player.yaw, 0, "YXZ"));
    } else {
      sceneKit.camera.getWorldDirection(rayDir);
    }
  }
  const aim = {
    getAim: () => currentAim,
    castRay: () => {
      updateCrosshairRay();
      return raycastVoxel(getWorldQuery(state.world).getBlockAt, rayOrigin, rayDir, CREATIVE_REACH);
    },
    pickElevatorButton: (maxDist) => {
      updateCrosshairRay();
      raycaster.set(rayOrigin, rayDir);
      raycaster.far = maxDist;
      const [hit] = raycaster.intersectObjects(campus.elevatorClickables, false);
      return hit && hit.object.userData.elevAction ? { action: hit.object.userData.elevAction, dist: hit.distance } : null;
    }
  };

  function getContextRoom() {
    if (isPersonalWorld()) return null;
    const { x, y, z } = state.player;
    const { hit } = currentAim;
    return findRoomForPlayer(x, y, z) || (hit ? findRoomEditAt(hit.bx, hit.by, hit.bz) : null);
  }

  // -- Network, UI and input ----------------------------------------------------------------------

  function handleIdentityChange() {
    ctx.authUi.refresh();
    campus.refreshRoomSigns();
    ctx.hud.updateStatusButtons();
    ctx.hud.updateRoomHud();
    ctx.sync.fetchLabScheduleIfMember(false);
  }

  const googleStatusEl = document.getElementById("google-login-status");
  const net = createNetClient({
    clientId,
    signal,
    timers,
    getState,
    dispatch,
    onMessage: (msg) => ctx.sync.handleMessage(msg),
    onStatusChange: (connected) => {
      effects.setConnected(connected);
      ctx.hud.setConnected(connected);
    },
    onIdentityChange: handleIdentityChange,
    onLoggedIn: () => ctx.controls.startOrResumeGame(),
    onSessionLost: () => ctx.controls.setMenuOpen(true),
    showToast,
    googleSigninBtn: document.getElementById("google-signin-btn"),
    setGoogleStatus: (text) => { googleStatusEl.textContent = text; }
  });
  ctx.net = net;

  const actions = {
    getNearbySpecialInteract: () => ctx.interactions.getNearbySpecialInteract(),
    getNearbyVendingInteract: () => ctx.interactions.getNearbyVendingInteract(),
    getAimedDoor: () => ctx.interactions.getAimedDoor(),
    getAimedSeat: () => ctx.interactions.getAimedSeat(),
    toggleAimedDoor: () => ctx.interactions.toggleAimedDoor(),
    grabOrPlaceProp: () => ctx.interactions.grabOrPlaceProp(),
    rotateActiveProp: () => ctx.interactions.rotateActiveProp(),
    toggleSit: () => ctx.interactions.toggleSit(),
    startHoldDelete: (propId) => ctx.interactions.startHoldDelete(propId),
    cancelHoldDelete: () => ctx.interactions.cancelHoldDelete(),
    triggerSmokePuff: () => ctx.interactions.puff(),
    extinguishCigarette: () => ctx.interactions.extinguishCigarette(),
    isSmokeLit: effects.isSmokeLit,
    openDisplay: (propId) => ctx.modals.openSamtanModal(propId),
    claimRoom: () => { ctx.sync.claimOrReleaseRoom(getContextRoom()); },
    advanceTimePhase: environment.advanceTimePhase,
    cycleCamera: () => ctx.hud.setCameraMode(entities.cycleCameraViewMode(), true),
    toggleGraphics: () => {
      const level = sceneKit.setGraphicsQuality(sceneKit.getGraphicsQuality() === "low" ? "high" : "low");
      ctx.hud.setGraphicsLabel(level);
      showToast(level === "low" ? "그래픽 프리셋: Clean (가벼움 · DPR 1.5)" : "그래픽 프리셋: Shader (픽셀 정렬 PBR)");
    },
    leaveForTour: ({ x, y, z }) => {
      if (effects.isInside311Building(x, y, z)) effects.extinguishCigarette();
    }
  };

  const hud = createHud({
    signal,
    timers,
    getState,
    dispatch,
    previewTexById: materials.previewTexById,
    remotePlayers: entities.remotePlayers,
    renderer: sceneKit.renderer,
    loadedChunks: { get size() { return chunks.getLoadedCount(); } },
    fxSystem: effects,
    campus,
    actions,
    isPlaying: () => ctx.controls.isPlaying(),
    isMenuOpen: () => ctx.controls.isMenuOpen(),
    isChatTyping: () => ctx.controls.isChatTyping(),
    releasePointer: () => ctx.controls.releasePointer(),
    relockPointerIfPlaying: () => ctx.controls.relockPointerIfPlaying(),
    refreshLobbyDirectoryBoard: campus.setOnlineStatus,
    getContextRoom
  });
  ctx.hud = hud;
  const { perfHud } = hud;

  const modals = createModals({
    signal,
    timers: worldTimers,
    getState,
    dispatch,
    postAction: net.postAction,
    showToast,
    isPlaying: () => ctx.controls.isPlaying(),
    isConnected: net.isConnected,
    OFFLINE_DEV_PREVIEW: net.OFFLINE_DEV_PREVIEW,
    MP_WORKER_ORIGIN: net.MP_WORKER_ORIGIN,
    getTicket: net.getTicket,
    releasePointer: () => ctx.controls.releasePointer(),
    relockPointerIfPlaying: () => ctx.controls.relockPointerIfPlaying(),
    closeMenus: hud.closeMenus,
    getDisplayImage: (propId) => {
      const view = entities.placedProps.get(propId);
      return (view && view.meta && view.meta.screenImage) || "";
    },
    switchWorld,
    getMyPersonalWorldId
  });
  ctx.modals = modals;

  ctx.authUi = createAuthUi({
    signal,
    getState,
    dispatch,
    showToast,
    getTicket: net.getTicket,
    hasVerifiedAccess: net.hasVerifiedAccess,
    hasStartedOnce: () => hasStartedOnce,
    readToken: readStoredGhToken,
    fetchLogs: (token) => fetchGuestLogs(net.MP_WORKER_ORIGIN, token),
    postLogAction: (token, body) => postGuestLogAction(net.MP_WORKER_ORIGIN, token, body),
    setIdentity: net.setIdentity,
    resolveFaceUv: net.resolveMemberFaceUv,
    onLogin: net.startGitHubOAuthLogin,
    onLogout: net.logout,
    onIdentityChange: handleIdentityChange,
    onProfileChange: () => ctx.sync.joinRoom()
  });

  const sync = createSync({
    clientId,
    timers,
    getState,
    dispatch,
    net,
    getStoredToken: readStoredGhToken,
    getKstDateString,
    getSmokeSession: () => ({ lit: effects.isSmokeLit(), style: effects.getSmokeStyle() }),
    isPlaying: () => ctx.controls.isPlaying(),
    remote: {
      players: entities.remotePlayers,
      upsert: entities.upsertRemoteAvatar,
      remove: entities.removeRemoteAvatar,
      clear: entities.clearRemotePlayers,
      showHit: entities.showRemoteHit,
      showSpeechBubble: entities.showRemoteSpeechBubble,
      handleEffect: effects.handleRemoteEffect,
      cacheImage: entities.cachePropImage,
      applyImage: (hash, dataUrl) => {
        entities.applyResolvedPropImage(hash, dataUrl);
        modals.handleDisplayImage(hash, dataUrl);
      }
    },
    ui: { showToast, appendChatLine: hud.appendChatLine, clearChat: hud.clearChat, playSfx: audio.play },
    guestbook: modals.guestbook,
    onServerWorld: (msg) => {
      effects.extinguishCigarette();
      modals.handleServerWorld(msg);
    },
    onRoomsChanged: () => {
      campus.refreshRoomSigns();
      campus.refreshLobbyDirectoryBoard();
      hud.updateRoomHud();
    },
    onWorldMetaChanged: () => {
      modals.syncPortalModalUI();
      hud.updateRoomHud();
    },
    onIdentityChange: handleIdentityChange,
    onAshtray: (ashtray) => {
      campus.applyAshtrayState(ashtray);
      modals.setAshtray(ashtray);
    },
    onSchedule: (schedule) => {
      campus.setLabSchedule(schedule);
      modals.setSchedule(schedule);
    }
  });
  ctx.sync = sync;

  const interactions = createInteractions({
    getState,
    dispatch,
    showToast,
    playSfx: audio.play,
    isActive: () => ctx.controls.isActive(),
    aim,
    entities,
    effects,
    campus,
    dialogs: modals,
    setBreakProgress: sceneKit.setBreakProgress,
    setHoldProgress: hud.setHoldProgress,
    renderPropActionBar: hud.renderPropActionBar,
    selectInventoryBlock: hud.selectInventoryBlock
  });
  ctx.interactions = interactions;

  const controls = createControls({
    signal,
    canvas,
    startsWithTouch: sceneKit.isTouchDevice,
    getState,
    dispatch,
    postAction: net.postAction,
    showToast,
    sensitivity: hud.sensitivity,
    canFly,
    interactions,
    hud,
    modals,
    selectPropAtScreenPoint: entities.selectPropAtScreenPoint,
    isBlocked: () => idleKicked || clientOutdated,
    hasVerifiedAccess: net.hasVerifiedAccess,
    onStart: () => {
      hasStartedOnce = true;
      lastActivityAt = Date.now();
      net.ensureConnected();
      modals.showSinceLastVisitCard();
      sync.joinRoom();
    },
    onMenuChange: () => ctx.authUi.refresh(),
    onActivity: () => { lastActivityAt = Date.now(); },
    claimRoom: actions.claimRoom,
    cycleCamera: actions.cycleCamera,
    advanceTimePhase: environment.advanceTimePhase
  });
  ctx.controls = controls;

  // -- Travelling between worlds ------------------------------------------------------------------

  let portalPauseUntil = 0;
  let wasInPortal = false;

  function getMyPersonalWorldId() {
    return getPersonalWorldId(state.authState);
  }

  function switchWorld(nextWorldId, meta) {
    const targetId = sanitizeWorldId(nextWorldId);
    modals.closePortalModal(false);
    portalPauseUntil = performance.now() + PORTAL_ARRIVAL_PAUSE_MS;
    effects.extinguishCigarette();
    controls.releaseInput();
    sync.flushSaves(); // the pending save reads the world that is about to be replaced
    worldTimers.clear();

    dispatch({ type: "world/switch", worldId: targetId, meta });
    sync.loadLocalWorld();
    modals.resetForWorld();
    sync.setAshtray({ date: getKstDateString(0), count: 0 });
    campus.refreshRoomSigns();
    hud.updateRoomHud();

    // Keep the address shareable.
    const url = new URL(window.location.href);
    if (targetId === "main") url.searchParams.delete("world");
    else url.searchParams.set("world", targetId);
    window.history.replaceState(null, "", url);

    if (targetId === getMyPersonalWorldId()) modals.registerMyPersonalWorld(targetId);
    net.reconnectForWorld();
    controls.relockPointerIfPlaying();
  }

  // Walking into the gate opens the portal once; it opens again only after stepping out.
  function checkPortalWalkIn(nowMs) {
    const gate = campus.getActivePortalPos();
    const { x, y, z } = state.player;
    const isInside = Math.hypot(x - gate.x, z - gate.z) < PORTAL_RADIUS && Math.abs(y - gate.y) < PORTAL_HEIGHT;
    if (!isInside) {
      wasInPortal = false;
      return;
    }
    if (wasInPortal || nowMs < portalPauseUntil || !controls.isActive()) return;
    wasInPortal = true;
    modals.openPortalModal();
  }

  // -- Frame loop ---------------------------------------------------------------------------------

  const stepper = createFixedStepper();
  let prevPose = snapshotPlayer(state.player);
  let lastTs = 0;
  let rafId = 0;

  // Shows the player exactly where the core has them, without blending from an older pose.
  function snapRenderPose() {
    prevPose = snapshotPlayer(state.player);
    Object.assign(player, interpolatePlayer(prevPose, state.player, 1));
  }

  function stepFrame(ts) {
    rafId = requestAnimationFrame(stepFrame);
    if (perfHud) perfHud.sample(ts - lastTs);
    const frameMs = Math.max(0, ts - lastTs);
    lastTs = ts;
    const dt = Math.min(MAX_FRAME_SEC, frameMs / 1000);
    const nowMs = performance.now();

    const { isFlying } = state.player;
    const flyingActive = isFlying && canFly();
    const input = controls.readInput(flyingActive);
    stepper.step(frameMs / 1000, (fixedDt) => {
      prevPose = snapshotPlayer(state.player);
      dispatch({ type: "tick", input, dt: fixedDt });
    });
    Object.assign(player, interpolatePlayer(prevPose, state.player, stepper.getAlpha()));

    campus.update(nowMs);
    if (chunks.update() > 0) environment.updatePooledLanternLights(true);
    environment.update(dt);
    const isPlaying = controls.isPlaying();
    const isWalking = (input.forward !== 0 || input.strafe !== 0) && state.player.onGround && !state.sitting;
    entities.update({
      dt,
      nowMs,
      isPlaying,
      isTitle: !hasStartedOnce,
      forward: input.forward,
      isMoving: isWalking,
      isSprinting: input.sprint
    });
    currentAim = entities.updateAim(nowMs, controls.isActive());
    interactions.update(nowMs);
    effects.update({ dt, isPlaying });
    if (isPlaying) {
      sync.sendMove(false);
      checkPortalWalkIn(nowMs);
    }
    modals.syncDisplayModal();
    hud.setTarget(currentAim.hit);
    hud.update({ dt, nowMs });
    sceneKit.render(frameMs);
    if (perfHud) perfHud.refresh(ts);
  }

  function startLoop() {
    if (rafId || disposed || idleKicked || document.hidden) return;
    stepper.reset();
    snapRenderPose();
    lastTs = performance.now();
    rafId = requestAnimationFrame(stepFrame);
  }

  function stopLoop() {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }

  // The WebSocket heartbeat and the presence timer keep running, so the player stays in the world.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      startLoop();
      return;
    }
    stopLoop();
    controls.releaseInput();
    sync.flushSaves(); // phones may end a hidden page without another event
  }, { signal });

  // -- Background checks --------------------------------------------------------------------------

  const backgroundChecks = [
    timers.every(VERSION_CHECK_MS, () => {
      checkVersion();
      sync.checkDayRollover();
    }),
    timers.every(PRESENCE_MS, () => sync.sendMove(true)),
    timers.every(GUEST_BLOCK_CHECK_MS, () => dispatch({ type: "block/expireGuest", nowMs: Date.now() })),
    timers.every(IDLE_CHECK_MS, () => {
      if (hasStartedOnce && Date.now() - lastActivityAt >= IDLE_KICK_MS) kickIdlePlayer();
    })
  ];

  async function checkVersion() {
    if (clientOutdated || !(await modals.checkClientVersion())) return;
    clientOutdated = true;
    controls.setMenuOpen(true);
  }

  // The notice offers a reload, so nothing has to be able to resume from here.
  function kickIdlePlayer() {
    idleKicked = true;
    backgroundChecks.forEach(timers.cancel);
    controls.setMenuOpen(true);
    sync.flushSaves();
    net.setIdleKicked(true);
    entities.clearRemotePlayers();
    modals.showIdleKick();
    stopLoop();
  }

  // -- Teardown -----------------------------------------------------------------------------------

  function dispose() {
    if (disposed) return;
    disposed = true;
    sync.flushSaves();
    stopLoop();
    timers.clear();
    worldTimers.clear();
    abort.abort();
    controls.releasePointer();
    net.dispose();
    hud.dispose();
    sceneKit.dispose();
    audio.dispose();
  }
  window.addEventListener("pagehide", dispose, { signal });
  window.addEventListener("beforeunload", () => sync.flushSaves(), { signal });

  // -- Boot ---------------------------------------------------------------------------------------

  if (window.YHIHRegistry) VEHICLES.forEach((v) => window.YHIHRegistry.registerVehicle(v));
  hud.setTimePhase(environment.getPhaseLabel());
  hud.setGraphicsLabel(sceneKit.getGraphicsQuality());
  hud.setCameraMode(entities.getCameraViewMode(), false);
  hud.updateOnlineCountUI();
  sync.loadLocalWorld();
  controls.setMenuOpen(true);
  modals.maybeShowPatchNotes();
  checkVersion();
  net.detectSavedIdentity();
  startLoop();

  return { getState, dispatch, dispose };
}

function showBootError(text) {
  const banner = document.getElementById("toast-banner");
  banner.textContent = text;
  banner.classList.add("show");
}

function boot() {
  const missing = getMissingEngineParts();
  if (missing.length > 0) {
    showBootError(`게임 파일을 불러오지 못했습니다 (${missing.join(", ")}). 새로고침해 주세요.`);
    return;
  }
  try {
    const game = startGame();
    window.disposeYHIH = game.dispose;
  } catch (err) {
    showBootError("게임을 시작하지 못했습니다. 이 브라우저에서 WebGL이 켜져 있는지 확인해 주세요.");
    throw err;
  }
}

// The back button can bring back a page that was already torn down.
window.addEventListener("pageshow", (e) => {
  if (e.persisted) window.location.reload();
});

boot();

export { createTimers };
