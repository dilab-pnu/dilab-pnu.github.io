// Your Home Is Here — renderer, camera, base lights, environment maps, quality and teardown.

import { getEngine, disposeObject3D } from "../engine.js";
import { isPersonalWorldId } from "../data/world-layout.js";

const VIEWPORT_DEBOUNCE_MS = 120;

// Adaptive resolution: start low, climb while frames are on time, step down when they are not.
const DPR_START_TOUCH = 1.25;
const DPR_START_DESKTOP = 1.5;
const DPR_MIN = 1.0;
const DPR_MAX = 1.75;
const DPR_STEP = 0.125;
const DPR_WINDOW_FRAMES = 90;
const DPR_SLOW_MS = 24;
const DPR_ON_TIME_MS = 18;
const DPR_ON_TIME_WINDOWS = 3;

const HIGHLIGHT_COLOR = 0xf8fafc;
const HELD_SCALE = 0.28;

// A touchscreen PC used with a mouse is not a touch device.
function detectTouchDevice() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches &&
    !window.matchMedia("(any-pointer: fine)").matches
  );
}

// deps:
//   canvas          target <canvas>
//   materials       createMaterials() result; disposed together with the scene
//   worldId         world shown first
//   getOnlineCount  optional () => players online, lowers resolution in crowded worlds
//   onContextLost / onContextRestored  optional callbacks for the UI
function createSceneRenderer({ canvas, materials, worldId, getOnlineCount, onContextLost, onContextRestored }) {
  const { THREE, core } = getEngine();
  const isTouchDevice = detectTouchDevice();
  let gfxQuality = materials.getGraphicsQuality();
  let contextLost = false;
  let disposed = false;
  let isNight = false;

  // Filled in by attachEntities() once those modules exist.
  let placedProps = new Map();
  let remotePlayers = new Map();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
  if (THREE.ACESFilmicToneMapping) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.80;
  }

  // -- Resolution ---------------------------------------------------------------------------------
  let currentAppliedDpr = 0;
  let adaptiveDprCap = isTouchDevice ? DPR_START_TOUCH : DPR_START_DESKTOP;
  let adaptiveDprCeiling = DPR_MAX;
  let frameSum = 0;
  let frameCount = 0;
  let onTimeWindows = 0;

  function updateAdaptiveQuality(forceResize) {
    const baseCap = gfxQuality === "low" ? 1.5 : 1.75;
    const onlinePlayerCount = getOnlineCount ? getOnlineCount() : 1;
    const dprCap = onlinePlayerCount <= 10 ? baseCap : onlinePlayerCount <= 20 ? Math.min(baseCap, 1.35) : 1.15;
    const targetDpr = Math.min(window.devicePixelRatio || 1, dprCap, adaptiveDprCap);
    if (targetDpr !== currentAppliedDpr || forceResize) {
      currentAppliedDpr = targetDpr;
      renderer.setPixelRatio(targetDpr);
      renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
  }

  function trackFrameTime(frameMs) {
    // A long gap means the tab was hidden, not that a frame was slow.
    if (!(frameMs > 0) || frameMs > 250) return;
    frameSum += frameMs;
    if (++frameCount < DPR_WINDOW_FRAMES) return;
    const avg = frameSum / frameCount;
    frameSum = 0;
    frameCount = 0;
    if (avg > DPR_SLOW_MS) {
      onTimeWindows = 0;
      if (adaptiveDprCap <= DPR_MIN) return;
      adaptiveDprCap = Math.max(DPR_MIN, adaptiveDprCap - DPR_STEP);
      // Never climb back to a resolution that was already too slow, or it would oscillate.
      adaptiveDprCeiling = adaptiveDprCap;
      updateAdaptiveQuality(false);
    } else if (avg > DPR_ON_TIME_MS) {
      onTimeWindows = 0;
    } else if (++onTimeWindows >= DPR_ON_TIME_WINDOWS) {
      onTimeWindows = 0;
      if (adaptiveDprCap >= adaptiveDprCeiling) return;
      adaptiveDprCap = Math.min(adaptiveDprCeiling, adaptiveDprCap + DPR_STEP);
      updateAdaptiveQuality(false);
    }
  }
  updateAdaptiveQuality(true);

  // -- Scene, camera and base lights --------------------------------------------------------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x7cb9f8);
  scene.fog = new THREE.Fog(0x7cb9f8, 34, 86);

  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 150);
  camera.rotation.order = "YXZ";
  scene.add(camera);

  const hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x334155, 0.48);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5db, 0.62);
  sunLight.position.set(22, 36, 20);
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 110;
  sunLight.shadow.camera.left = -28;
  sunLight.shadow.camera.right = 28;
  sunLight.shadow.camera.top = 28;
  sunLight.shadow.camera.bottom = -28;
  sunLight.shadow.bias = -0.0008;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight, sunLight.target);

  const mainWorldOnlyGroup = new THREE.Group();
  const personalWorldOnlyGroup = new THREE.Group();
  scene.add(mainWorldOnlyGroup, personalWorldOnlyGroup);
  function showWorld(nextWorldId) {
    const isPersonal = isPersonalWorldId(nextWorldId);
    mainWorldOnlyGroup.visible = !isPersonal;
    personalWorldOnlyGroup.visible = isPersonal;
  }
  showWorld(worldId);

  // -- Shadows ------------------------------------------------------------------------------------
  function isDesktopShadowEnabled() {
    return gfxQuality !== "low" && !isTouchDevice;
  }

  // Real shadows and the flat blob discs under props replace each other.
  function syncShadowSettings(skipSceneBlobs) {
    const enabled = isDesktopShadowEnabled();
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = enabled;
      if (THREE.PCFSoftShadowMap != null) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.shadowMap.needsUpdate = true;
    }
    sunLight.castShadow = enabled;
    if (skipSceneBlobs) return;
    const syncBlobs = (root) => {
      if (!root) return;
      root.traverse((obj) => {
        if (obj && obj.isMesh && obj.userData && obj.userData.isBlobShadow) {
          obj.visible = !enabled;
        }
      });
    };
    syncBlobs(mainWorldOnlyGroup);
    placedProps.forEach((p) => syncBlobs(p.group));
    remotePlayers.forEach((entry) => syncBlobs(entry && entry.grp));
  }

  function applyPropShadowFlags(group) {
    if (!group) return;
    const realShadows = isDesktopShadowEnabled();
    group.traverse((obj) => {
      if (!obj || !obj.isMesh) return;
      if (obj.userData && obj.userData.isBlobShadow) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.visible = !realShadows;
        return;
      }
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const isTrans = Boolean(mat && mat.transparent);
      obj.castShadow = !isTrans && !(obj.userData && obj.userData.noCastShadow);
      obj.receiveShadow = true;
    });
  }
  syncShadowSettings(true);

  // -- Reflection environment (PMREM) -------------------------------------------------------------
  let pbrEnvs = { day: null, night: null }; // render targets

  function renderEnvTarget(pmrem, [topCol, midCol, botCol], sunCol) {
    const cv = document.createElement("canvas");
    cv.width = 64;
    cv.height = 32;
    const ctx = cv.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 0, cv.height);
    grad.addColorStop(0.0, topCol);
    grad.addColorStop(0.5, midCol);
    grad.addColorStop(0.55, "#475569");
    grad.addColorStop(1.0, botCol);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cv.width, cv.height);
    const skyTex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) skyTex.encoding = THREE.sRGBEncoding;

    const envScene = new THREE.Scene();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(12, 24, 14),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide })
    );
    const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8), new THREE.MeshBasicMaterial({ color: sunCol }));
    sunDisc.position.set(7.5, 6.8, 5.5);
    envScene.add(dome, sunDisc);
    const target = pmrem.fromScene(envScene, 0.04);
    [dome, sunDisc].forEach(disposeObject3D);
    return target;
  }

  function disposePbrEnvTextures() {
    scene.environment = null;
    scene.userData.__pbrEnvBackup = null;
    if (pbrEnvs.day) pbrEnvs.day.dispose();
    if (pbrEnvs.night) pbrEnvs.night.dispose();
    pbrEnvs = { day: null, night: null };
  }

  function buildPbrEnvTextures() {
    disposePbrEnvTextures();
    if (typeof THREE.PMREMGenerator !== "function") return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pbrEnvs = {
      day: renderEnvTarget(pmrem, ["#60a5fa", "#cbd5e1", "#334155"], 0xfff3d6),
      night: renderEnvTarget(pmrem, ["#0b1626", "#1e3a5f", "#0f172a"], 0xbae6fd)
    };
    pmrem.dispose();
  }

  function getEnvTexture() {
    const target = isNight ? pbrEnvs.night : pbrEnvs.day;
    return target ? target.texture : null;
  }

  function applyEnvironment() {
    const envTexture = getEnvTexture();
    scene.userData.__pbrEnvBackup = envTexture;
    scene.environment = gfxQuality === "low" ? null : envTexture;
  }

  function setNight(nextIsNight) {
    isNight = Boolean(nextIsNight);
    if (THREE.ACESFilmicToneMapping) renderer.toneMappingExposure = isNight ? 0.96 : 0.80;
    applyEnvironment();
  }
  buildPbrEnvTextures();
  applyEnvironment();

  function setGraphicsQuality(nextLevel) {
    gfxQuality = core.setGraphicsQuality(nextLevel);
    core.applyGraphicsQualityToScene(scene, renderer, { level: gfxQuality, envTexture: getEnvTexture() });
    materials.applyQuality(gfxQuality);
    applyEnvironment();
    syncShadowSettings();
    updateAdaptiveQuality(true);
    return gfxQuality;
  }

  // -- Aim highlight, break overlay and the item held in first person -----------------------------
  const highlightBox = new THREE.BoxGeometry(1.006, 1.006, 1.006);
  const highlightMesh = new THREE.LineSegments(
    new THREE.EdgesGeometry(highlightBox),
    new THREE.LineBasicMaterial({ color: HIGHLIGHT_COLOR })
  );
  highlightBox.dispose();
  highlightMesh.visible = false;

  const breakOverlayMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.012, 1.012, 1.012),
    new THREE.MeshBasicMaterial({ color: HIGHLIGHT_COLOR, transparent: true, opacity: 0, depthWrite: false })
  );
  breakOverlayMesh.visible = false;
  scene.add(highlightMesh, breakOverlayMesh);

  // hit: { bx, by, bz } or null to hide the outline
  function setBlockHighlight(hit) {
    highlightMesh.visible = Boolean(hit);
    if (hit) highlightMesh.position.set(hit.bx + 0.5, hit.by + 0.5, hit.bz + 0.5);
  }

  // progress 0..1 over the block being removed, or a null hit to clear it
  function setBreakProgress(hit, progress) {
    breakOverlayMesh.visible = Boolean(hit);
    if (!hit) {
      breakOverlayMesh.material.opacity = 0;
      highlightMesh.material.color.setHex(HIGHLIGHT_COLOR);
      return;
    }
    breakOverlayMesh.position.set(hit.bx + 0.5, hit.by + 0.5, hit.bz + 0.5);
    breakOverlayMesh.material.opacity = progress * 0.72;
    highlightMesh.material.color.setRGB(1, 1 - progress * 0.75, 1 - progress * 0.75);
  }

  const heldMesh = new THREE.Mesh(materials.boxGeo, materials.blockMaterials.grass);
  heldMesh.scale.setScalar(HELD_SCALE);
  heldMesh.position.set(0.42, -0.34, -0.56);
  heldMesh.rotation.set(0.25, -0.55, 0.1);
  heldMesh.visible = false;
  camera.add(heldMesh);

  // Shape only. Whether it shows depends on camera mode and smoking, which entities.js decides.
  function setHeldItem(item) {
    if (item.isHand) return;
    if (item.id === "pebble") {
      heldMesh.geometry = materials.pebbleGeo;
      heldMesh.scale.set(1, 0.86, 1);
      heldMesh.material = materials.blockMaterials.stone;
    } else if (item.id === "gun") {
      heldMesh.geometry = materials.boxGeo;
      heldMesh.scale.set(0.11, 0.14, 0.38);
      heldMesh.material = materials.gunMat;
    } else {
      heldMesh.geometry = item.stair ? materials.stairGeo : materials.boxGeo;
      heldMesh.scale.setScalar(HELD_SCALE);
      heldMesh.material = materials.blockMaterials[item.id];
    }
  }

  // -- Browser events -----------------------------------------------------------------------------
  let viewportTimer = 0;
  function syncViewportSize() {
    updateAdaptiveQuality(true);
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.updateProjectionMatrix();
  }
  // Mobile toolbars and keyboards fire bursts of resize events; one resize after they settle is enough.
  function scheduleViewportSync() {
    clearTimeout(viewportTimer);
    viewportTimer = setTimeout(syncViewportSize, VIEWPORT_DEBOUNCE_MS);
  }

  function handleContextLost(e) {
    e.preventDefault();
    contextLost = true;
    if (onContextLost) onContextLost();
  }
  // three.js re-uploads geometry and image textures by itself, but the PMREM targets were drawn on
  // the GPU and come back empty.
  function handleContextRestored() {
    contextLost = false;
    buildPbrEnvTextures();
    applyEnvironment();
    syncShadowSettings(true);
    updateAdaptiveQuality(true);
    if (onContextRestored) onContextRestored();
  }

  const listeners = [
    [window, "resize", scheduleViewportSync],
    [window, "orientationchange", scheduleViewportSync],
    [window.visualViewport, "resize", scheduleViewportSync],
    [canvas, "webglcontextlost", handleContextLost],
    [canvas, "webglcontextrestored", handleContextRestored]
  ].filter(([target]) => target);
  listeners.forEach(([target, type, fn]) => target.addEventListener(type, fn));

  // Lets syncShadowSettings() reach prop and avatar blobs. Both are Maps owned by entities.js.
  function attachEntities(entities) {
    placedProps = entities.placedProps;
    remotePlayers = entities.remotePlayers;
  }

  // Draws one frame. frameMs is the raw time since the last frame. Returns false when nothing was drawn.
  function render(frameMs) {
    if (disposed || contextLost || document.hidden) return false;
    trackFrameTime(frameMs);
    renderer.render(scene, camera);
    return true;
  }

  // Every render module registers its own cleanup here, so dispose() is the only call needed.
  const disposers = [];
  function onDispose(fn) {
    disposers.push(fn);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(viewportTimer);
    listeners.forEach(([target, type, fn]) => target.removeEventListener(type, fn));
    while (disposers.length > 0) disposers.pop()();
    disposePbrEnvTextures();
    scene.children.slice().forEach(disposeObject3D);
    hemiLight.dispose();
    sunLight.dispose();
    materials.dispose();
    renderer.dispose();
  }

  return {
    renderer,
    scene,
    camera,
    hemiLight,
    sunLight,
    heldMesh,
    mainWorldOnlyGroup,
    personalWorldOnlyGroup,
    isTouchDevice,
    getGraphicsQuality: () => gfxQuality,
    setGraphicsQuality,
    updateAdaptiveQuality,
    isDesktopShadowEnabled,
    syncShadowSettings,
    applyPropShadowFlags,
    setNight,
    showWorld,
    setBlockHighlight,
    setBreakProgress,
    setHeldItem,
    attachEntities,
    render,
    onDispose,
    dispose
  };
}

export { createSceneRenderer };
