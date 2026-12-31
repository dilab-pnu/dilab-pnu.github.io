// Your Home Is Here — smoke particles, the cigarette of the local player, pebbles and gun tracers.

import { getEngine, disposeObject3D } from "../engine.js";
import { MAX_PLAYER_HP, PLAYER_EYE_HEIGHT, SMOKE_STYLE_STORAGE_KEY } from "../data/constants.js";
import { isPersonalWorldId } from "../data/world-layout.js";
import { isBuffActive } from "../core/physics.js";
import { getWorldQuery, raycastVoxel } from "../core/world-data.js";
import { blockMaterials, ensureWhiteVertexColors } from "./materials.js";

// Three free smoking styles; the choice is kept on this device only.
const SMOKE_STYLES = ["classic", "slim", "vape"];
const SMOKE_STYLE_LABELS = { classic: "클래식", slim: "슬림", vape: "전자담배" };

const SMOKE_BURN_SEC = 180;
const SMOKE_BURN_PER_PUFF = 0.07;
const CIGARETTE_BARREL_LEN = 0.12;

// Smoke ring timing: one extra press per puff during the inhale (t < 1.10 s) is an attempt,
// and it lands while the ember glows brightest.
const SMOKE_RING_SWEET_START = 0.60;
const SMOKE_RING_SWEET_END = 1.05;
const SMOKE_RING_WINDOW_END = 1.10;
const SMOKE_RING_PUFFS = 10;
// Lighting up next to a smoker borrows their ember.
const SHARE_LIGHT_RANGE = 2.0;
const REMOTE_SMOKE_CULL_SQ = 16 * 16;

const PEBBLE_COOLDOWN_MS = 380;
const PEBBLE_GRAVITY = 18;
const PEBBLE_MAX_AGE_SEC = 3.5;
const GUN_COOLDOWN_MS = 260;
const GUN_RANGE = 65;
const TRACER_SEC = 0.14;
const MELEE_COOLDOWN_MS = 550;
const MELEE_RANGE = 3.6;
const CHEST_HEIGHT = 1.15;

function loadSmokeStyle() {
  try {
    const saved = localStorage.getItem(SMOKE_STYLE_STORAGE_KEY);
    if (SMOKE_STYLES.includes(saved)) return saved;
  } catch (_) {
    // Storage is blocked in some private or embedded windows; the default style still works.
  }
  return "classic";
}

// Arm height (0 rest, 1 at the mouth) and ember glow at t seconds into a puff.
function getPuffPose(t) {
  if (t < 0 || t >= 1.60) return { raiseAmt: 0, flare: 0 };
  if (t < 0.55) return { raiseAmt: Math.sin((t / 0.55) * Math.PI * 0.5), flare: 0 };
  if (t < 1.10) return { raiseAmt: 1, flare: Math.sin(((t - 0.55) / 0.55) * Math.PI) };
  return { raiseAmt: 1 - Math.sin(((t - 1.10) / 0.50) * Math.PI * 0.5), flare: 0 };
}

function poseSmokingArm(entry, { raiseAmt, flare }) {
  entry.armR.rotation.x = 0.62 + (1.65 - 0.62) * raiseAmt;
  entry.armR.rotation.z = -0.34 * raiseAmt;
  entry.cigEmberMat.emissiveIntensity = 0.75 + flare * 2.1;
}

const jitter = (width) => (Math.random() - 0.5) * width;

// deps:
//   sceneKit, environment, entities   the other render modules
//   player                            render pose { x, y, z, yaw }
//   getState                          () => core state
//   hooks from the net, audio and ui layers:
//     postAction(payload)       sends to the server; resolves to a Response, or null when not sent
//     sendMove(force)           sends the own pose
//     playVoxelSfx(kind), showToast(text), renderPropActionBar()
//     onAshtrayState(ashtray)   new shared ashtray count from the server
function createEffects({
  sceneKit,
  environment,
  entities,
  player,
  getState,
  postAction,
  sendMove,
  playVoxelSfx,
  showToast,
  renderPropActionBar,
  onAshtrayState
}) {
  const { THREE, core } = getEngine();
  const { scene, camera, heldMesh, isTouchDevice } = sceneKit;
  const { remotePlayers } = entities;

  let multiplayerConnected = false;
  let isPlaying = false;
  let isNight = false;
  let lastTimePhaseLabel = "";
  let activeSmokeStyle = loadSmokeStyle();
  // Smoking is free: the session only tracks one lit cigarette and is never saved.
  const smokeSession = { lit: false, burn: 0 };
  const smokeAnim = {
    idleClock: 0,
    puffPhase: -1,
    exhaledCount: 0,
    wispAccum: 0,
    ringAttempted: false,
    ringPending: false
  };

  const isPersonalWorld = () => isPersonalWorldId(getState().currentWorldId);
  const getBlockAt = (x, y, z) => getWorldQuery(getState().world).getBlockAt(x, y, z);

  function setConnected(connected) {
    multiplayerConnected = Boolean(connected);
  }

  const fxSystem = core.createFxSystem(scene, null, { maxParticles: isTouchDevice ? 48 : 96 });

  // -- First-person cigarette ---------------------------------------------------------------------
  const cigaretteRig = new THREE.Group();
  cigaretteRig.visible = false;
  camera.add(cigaretteRig);
  const emberMat = new THREE.MeshLambertMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.55 });
  const vapeLedMat = new THREE.MeshLambertMaterial({ color: 0x0f766e, emissive: 0x2dd4bf, emissiveIntensity: 0.55 });
  const emberTipObj = new THREE.Object3D();

  const cigaretteParts = (function buildCigaretteRig() {
    const lambert = (color) => new THREE.MeshLambertMaterial({ color });
    const add = (parent, geo, mat, x, y, z) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    const cylinder = (top, bottom, length, segments) => new THREE.CylinderGeometry(top, bottom, length, segments);

    const skinMat = lambert(0xf1c7b0);
    add(cigaretteRig, new THREE.BoxGeometry(0.085, 0.055, 0.10), skinMat, 0.025, -0.045, 0.105);
    add(cigaretteRig, new THREE.BoxGeometry(0.032, 0.032, 0.11), skinMat, -0.018, -0.008, 0.055);
    add(cigaretteRig, new THREE.BoxGeometry(0.032, 0.032, 0.11), skinMat, 0.018, -0.008, 0.055);

    const cigGroup = new THREE.Group();
    cigGroup.rotation.x = Math.PI * 0.5; // the cylinders run along Y; turn them to point ahead
    cigaretteRig.add(cigGroup);
    const filter = add(cigGroup, cylinder(0.009, 0.009, 0.052, 8), lambert(0xd97736), 0, 0.015, 0);
    const barrel = add(cigGroup, cylinder(0.009, 0.009, CIGARETTE_BARREL_LEN, 8), lambert(0xf8fafc), 0, -0.071, 0);
    const ash = add(cigGroup, cylinder(0.0088, 0.009, 0.014, 8), lambert(0x64748b), 0, -0.138, 0);
    const ember = add(cigGroup, cylinder(0.0085, 0.0088, 0.012, 8), emberMat, 0, -0.151, 0);
    // Slim: a teal band where the filter meets the paper.
    const slimRing = add(cigGroup, cylinder(0.0096, 0.0096, 0.006, 8), lambert(0x0f766e), 0, -0.008, 0);
    // Vape: a dark pod with a glowing LED tip. It never burns down.
    const vapePod = new THREE.Group();
    add(vapePod, cylinder(0.0115, 0.0115, 0.15, 10), lambert(0x334155), 0, -0.06, 0);
    add(vapePod, cylinder(0.0065, 0.009, 0.028, 10), lambert(0x1e293b), 0, 0.029, 0);
    add(vapePod, cylinder(0.0108, 0.0108, 0.01, 10), vapeLedMat, 0, -0.14, 0);
    cigGroup.add(vapePod, emberTipObj);
    return { cigGroup, filter, barrel, ash, ember, slimRing, vapePod };
  })();

  // Shortens the paper barrel as it burns; the filter end stays fixed and the ember follows.
  function setCigaretteLength(burn) {
    const shownBurn = activeSmokeStyle === "vape" ? 0 : burn;
    const remain = 1 - 0.85 * Math.max(0, Math.min(1, shownBurn));
    const shift = CIGARETTE_BARREL_LEN * (1 - remain);
    cigaretteParts.barrel.scale.y = remain;
    cigaretteParts.barrel.position.y = -0.011 - CIGARETTE_BARREL_LEN * 0.5 * remain;
    cigaretteParts.ash.position.y = -0.138 + shift;
    cigaretteParts.ember.position.y = -0.151 + shift;
    emberTipObj.position.y = -0.16 + shift;
  }

  function applySmokeStyleToRig() {
    const isVape = activeSmokeStyle === "vape";
    const isSlim = activeSmokeStyle === "slim";
    cigaretteParts.filter.visible = !isVape;
    cigaretteParts.barrel.visible = !isVape;
    cigaretteParts.ash.visible = !isVape;
    cigaretteParts.ember.visible = !isVape;
    cigaretteParts.slimRing.visible = isSlim;
    cigaretteParts.vapePod.visible = isVape;
    const girth = isSlim ? 0.7 : 1;
    cigaretteParts.cigGroup.scale.set(girth, 1, girth);
    setCigaretteLength(smokeSession.burn);
  }
  applySmokeStyleToRig();

  function cycleSmokeStyle() {
    const idx = SMOKE_STYLES.indexOf(activeSmokeStyle);
    activeSmokeStyle = SMOKE_STYLES[(idx + 1) % SMOKE_STYLES.length];
    try {
      localStorage.setItem(SMOKE_STYLE_STORAGE_KEY, activeSmokeStyle);
    } catch (_) {
      // Storage is blocked or full; the style still applies until the page closes.
    }
    applySmokeStyleToRig();
    playVoxelSfx("place");
    showToast(`스타일 변경: ${SMOKE_STYLE_LABELS[activeSmokeStyle]} (무료)`);
    renderPropActionBar();
    sendMove(true);
  }

  // -- Smoke puffs and rings ----------------------------------------------------------------------
  function getSmokeTint(worldPos) {
    const inPav =
      !isPersonalWorld() &&
      worldPos.x >= -30 &&
      worldPos.x <= -17 &&
      worldPos.z >= 6 &&
      worldPos.z <= 17 &&
      worldPos.y <= 9;
    const isTwilight = lastTimePhaseLabel === "SUNSET" || lastTimePhaseLabel === "DAWN";
    if (inPav) {
      if (isNight) return 0xffe7b8; // warm glow of the pavilion lamps
      if (isTwilight) return 0xffd8be;
      return 0xf3f1ec;
    }
    if (isNight) return 0xb8cde0; // moonlit
    if (isTwilight) return 0xf8d7c0;
    return 0xf1f5f9;
  }

  const smokeLook = { sway: 0.08, opacityPower: 1.35, endScaleAdd: 0, color: 0xf1f5f9 };
  function spawnSmokePuff(worldPos, vx, vy, vz, startScale, maxLife, startOpacity) {
    // Puffs grow to 3.4x their start scale plus 0.35; the FX default is 2.4x.
    smokeLook.endScaleAdd = startScale + 0.35;
    smokeLook.color = getSmokeTint(worldPos);
    fxSystem.spawnSmokePuff(worldPos, vx, vy, vz, startScale, maxLife, startOpacity, smokeLook);
  }

  // A ring of small puffs around `origin`, perpendicular to `dir`, drifting forward and widening.
  const ringRight = new THREE.Vector3();
  const ringUp = new THREE.Vector3();
  const ringPuffPos = new THREE.Vector3();
  const ringWorldUp = new THREE.Vector3(0, 1, 0);
  const ringLook = { sway: 0, opacityPower: 1.6, endScaleAdd: 0.08, color: 0xf1f5f9 };
  function spawnSmokeRing(origin, dir) {
    ringRight.crossVectors(dir, ringWorldUp);
    if (ringRight.lengthSq() < 1e-4) ringRight.set(1, 0, 0);
    ringRight.normalize();
    ringUp.crossVectors(ringRight, dir).normalize();
    ringLook.color = getSmokeTint(origin);
    for (let i = 0; i < SMOKE_RING_PUFFS; i++) {
      const a = (i / SMOKE_RING_PUFFS) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const rx = ringRight.x * c + ringUp.x * s;
      const ry = ringRight.y * c + ringUp.y * s;
      const rz = ringRight.z * c + ringUp.z * s;
      ringPuffPos.set(origin.x + rx * 0.11, origin.y + ry * 0.11, origin.z + rz * 0.11);
      fxSystem.spawnSmokePuff(
        ringPuffPos,
        dir.x * 0.85 + rx * 0.22,
        dir.y * 0.85 + ry * 0.22 + 0.05,
        dir.z * 0.85 + rz * 0.22,
        0.07,
        2.3,
        0.5,
        ringLook
      );
    }
  }

  const remoteDir = new THREE.Vector3();
  const remotePos = new THREE.Vector3();
  // A point `ahead` metres in front of a remote player, `up` metres above their feet.
  function setRemoteMouth(entry, ahead, up) {
    remoteDir.set(-Math.sin(entry.targetYaw), 0, -Math.cos(entry.targetYaw));
    remotePos.copy(entry.grp.position).addScaledVector(remoteDir, ahead);
    remotePos.y += up;
  }

  function spawnRemoteSmokeRing(entry) {
    setRemoteMouth(entry, 0.45, 1.55);
    spawnSmokeRing(remotePos, remoteDir);
  }

  function isRemoteSmokeNear(pos) {
    const dx = pos.x - player.x;
    const dy = pos.y - player.y;
    const dz = pos.z - player.z;
    return dx * dx + dy * dy + dz * dz <= REMOTE_SMOKE_CULL_SQ;
  }

  // -- Smoking session ----------------------------------------------------------------------------
  // Inside the 311 main block or west stairwell, below the rooftop surface (y = 15).
  function isInside311Building(x, y, z) {
    if (isPersonalWorld() || y >= 14.9) return false;
    const inMainBlock = x >= -18 && x < 18 && z >= -13 && z < 14;
    const inWestStairwell = x >= -26 && x < -18 && z >= -5 && z < 6;
    return inMainBlock || inWestStairwell;
  }

  // Returns true when the press landed in the sweet spot and a ring will follow the exhale.
  function tryStartSmokeRing() {
    const t = smokeAnim.puffPhase;
    if (!smokeSession.lit || t < 0 || t > SMOKE_RING_WINDOW_END || smokeAnim.ringAttempted) return false;
    smokeAnim.ringAttempted = true;
    if (t < SMOKE_RING_SWEET_START || t > SMOKE_RING_SWEET_END) return false;
    smokeAnim.ringPending = true;
    playVoxelSfx("smoke_ring");
    showToast("연기 고리 준비!");
    return true;
  }

  // Nearest remote smoker within SHARE_LIGHT_RANGE metres (3D), or null.
  function findShareLightPartner() {
    let best = null;
    let bestDist = SHARE_LIGHT_RANGE;
    remotePlayers.forEach((entry, cid) => {
      if (!entry.data.smoking) return;
      const pos = entry.grp.position;
      const d = Math.hypot(pos.x - player.x, pos.y - player.y, pos.z - player.z);
      if (d <= bestDist) {
        bestDist = d;
        best = { cid, entry, name: entry.data.name || "Guest" };
      }
    });
    return best;
  }

  // A small spark and wisp halfway between this player and another avatar, at hand height.
  function spawnShareLightSpark(otherPos) {
    const mid = new THREE.Vector3(
      (otherPos.x + player.x) * 0.5,
      (otherPos.y + player.y) * 0.5 + 1.35,
      (otherPos.z + player.z) * 0.5
    );
    fxSystem.spawnBoostSpark(mid, 0xfbbf24);
    spawnSmokePuff(mid, 0, 0.28, 0, 0.07, 1.3, 0.32);
  }

  function shareLightWith(partner) {
    showToast(`${partner.name}님에게 불을 빌렸습니다.`);
    spawnShareLightSpark(partner.entry.grp.position);
    if (multiplayerConnected) {
      postAction({ action: "smoke_fx", kind: "share_light", targetCid: partner.cid });
    }
  }

  function resetSmokingPose() {
    cigaretteRig.visible = false;
    heldMesh.visible = entities.shouldShowHeldMesh();
    smokeAnim.puffPhase = -1;
    smokeAnim.exhaledCount = 0;
    smokeAnim.ringAttempted = false;
    smokeAnim.ringPending = false;
    emberMat.emissiveIntensity = 0.55;
    vapeLedMat.emissiveIntensity = 0.55;
  }

  function lightCigarette() {
    const partner = findShareLightPartner();
    smokeSession.lit = true;
    smokeSession.burn = 0;
    smokeAnim.idleClock = 0;
    smokeAnim.wispAccum = 0;
    setCigaretteLength(0);
    renderPropActionBar();
    sendMove(true);
    if (partner) shareLightWith(partner);
  }

  async function reportAshtray() {
    const { currentWorldId } = getState();
    const res = await postAction({ action: "smoke_end" });
    if (!res || !res.ok) return;
    const body = await res.json().catch(() => null);
    if (body && body.ashtray && getState().currentWorldId === currentWorldId) onAshtrayState(body.ashtray);
  }

  // recordAshtray: the cigarette was finished, so it counts in the shared ashtray.
  function extinguishCigarette(toastText, opts) {
    if (!smokeSession.lit) return;
    const recordAshtray = Boolean(
      opts &&
      opts.recordAshtray &&
      !isPersonalWorld() &&
      activeSmokeStyle !== "vape" &&
      smokeSession.burn >= 0.5
    );
    smokeSession.lit = false;
    smokeSession.burn = 0;
    setCigaretteLength(0);
    resetSmokingPose();
    renderPropActionBar();
    sendMove(true);
    if (recordAshtray && multiplayerConnected) reportAshtray();
    if (toastText) showToast(toastText);
  }

  // Lights a cigarette when none is lit, then takes a puff. Every smoking input goes through here;
  // a press during a running puff is the smoke ring attempt instead.
  function triggerSmokePuff() {
    if (smokeAnim.puffPhase >= 0) {
      tryStartSmokeRing();
      return;
    }
    if (isInside311Building(player.x, player.y, player.z)) {
      showToast("311동 안은 금연입니다. 건물 서쪽 흡연장을 이용해 주세요.");
      return;
    }
    if (!smokeSession.lit) lightCigarette();
    smokeSession.burn = Math.min(1, smokeSession.burn + SMOKE_BURN_PER_PUFF);
    smokeAnim.puffPhase = 0;
    smokeAnim.exhaledCount = 0;
    smokeAnim.ringAttempted = false;
    smokeAnim.ringPending = false;
    playVoxelSfx("puff");
    if (multiplayerConnected) {
      postAction({ action: "smoke_puff" });
    }
  }

  const tempEmberPos = new THREE.Vector3();
  const tempLookDir = new THREE.Vector3();
  // Exhale origin and direction, from the camera in first person or the avatar's mouth otherwise.
  function setExhaleOrigin(isFirstPerson) {
    if (isFirstPerson) {
      camera.getWorldDirection(tempLookDir);
      tempEmberPos.copy(camera.position);
    } else {
      tempLookDir.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
      tempEmberPos.set(player.x, player.y + PLAYER_EYE_HEIGHT, player.z);
    }
    tempEmberPos.addScaledVector(tempLookDir, 0.34);
    tempEmberPos.y -= 0.06;
  }

  function exhale(t, isFirstPerson) {
    // A landed ring replaces the billowing exhale for this puff.
    if (smokeAnim.ringPending) {
      smokeAnim.ringPending = false;
      smokeAnim.exhaledCount = 10;
      setExhaleOrigin(isFirstPerson);
      spawnSmokeRing(tempEmberPos, tempLookDir);
      if (multiplayerConnected) postAction({ action: "smoke_fx", kind: "ring" });
    }
    const expected = Math.min(10, Math.floor(((t - 1.35) / 0.90) * 10));
    while (smokeAnim.exhaledCount < expected) {
      smokeAnim.exhaledCount++;
      setExhaleOrigin(isFirstPerson);
      spawnSmokePuff(
        tempEmberPos,
        tempLookDir.x * (0.72 + Math.random() * 0.25) + jitter(0.14),
        0.34 + Math.random() * 0.18 + tempLookDir.y * 0.35,
        tempLookDir.z * (0.72 + Math.random() * 0.25) + jitter(0.14),
        0.16 + Math.random() * 0.06,
        2.45,
        0.52
      );
    }
  }

  function updateSmokingAnimation(dt) {
    if (!smokeSession.lit) return;
    if (!isPlaying) {
      cigaretteRig.visible = false;
      return;
    }
    if (isInside311Building(player.x, player.y, player.z)) {
      extinguishCigarette("건물 안으로 들어와 담배를 껐습니다.");
      return;
    }
    smokeSession.burn = Math.min(1, smokeSession.burn + dt / SMOKE_BURN_SEC);
    // Let a running puff finish its exhale before the cigarette goes out.
    if (smokeSession.burn >= 1 && smokeAnim.puffPhase < 0) {
      extinguishCigarette("담배를 다 피웠습니다.", { recordAshtray: true });
      return;
    }
    setCigaretteLength(smokeSession.burn);

    const isFirstPerson = entities.getCameraViewMode() === 0;
    const avatar = isFirstPerson ? null : entities.getLocalAvatar();
    cigaretteRig.visible = isFirstPerson;
    smokeAnim.idleClock += dt;
    smokeAnim.wispAccum += dt;

    if (smokeAnim.puffPhase >= 0) smokeAnim.puffPhase += dt;
    const t = smokeAnim.puffPhase;
    const pose = getPuffPose(t);
    if (t >= 1.35 && t <= 2.25) exhale(t, isFirstPerson);
    if (t >= 2.35) smokeAnim.puffPhase = -1;
    if (avatar) poseSmokingArm(avatar, pose);

    const { raiseAmt, flare } = pose;
    const mix = (rest, mouth) => rest + (mouth - rest) * raiseAmt;
    const swayX = Math.sin(smokeAnim.idleClock * 1.4) * 0.012 * (1 - raiseAmt);
    const swayY = Math.cos(smokeAnim.idleClock * 1.1) * 0.010 * (1 - raiseAmt);
    cigaretteRig.position.set(mix(0.30, 0.04) + swayX, mix(-0.25, -0.10) + swayY, mix(-0.44, -0.24));
    cigaretteRig.rotation.set(mix(0.32, 0.08), mix(0.35, 0.68), mix(-0.18, -0.06));
    emberMat.emissiveIntensity = 0.55 + flare * 1.95;
    vapeLedMat.emissiveIntensity = 0.55 + flare * 1.6;

    // A thin wisp from the tip, read after this frame's pose was applied.
    if (smokeAnim.wispAccum >= 0.22) {
      smokeAnim.wispAccum = 0;
      (avatar ? avatar.cigEmberTip : emberTipObj).getWorldPosition(tempEmberPos);
      spawnSmokePuff(tempEmberPos, jitter(0.08), 0.38 + Math.random() * 0.14, jitter(0.08), 0.09, 1.65, 0.34);
    }
  }

  // -- Smoke and flames of other players ----------------------------------------------------------
  function updateRemoteSmoke(entry, dt) {
    if (!entry.data.smoking) {
      entry.smokePuffPhase = -1;
      entry.smokeExhaledCount = 0;
      return;
    }
    const smokeNear = isRemoteSmokeNear(entry.grp.position);
    if (entry.smokePuffPhase >= 0) entry.smokePuffPhase += dt;
    const t = entry.smokePuffPhase;
    poseSmokingArm(entry, getPuffPose(t));

    entry.smokeWispAccum += dt;
    if (entry.smokeWispAccum >= 0.28) {
      entry.smokeWispAccum = 0;
      if (smokeNear) {
        entry.cigEmberTip.getWorldPosition(remotePos);
        spawnSmokePuff(remotePos, jitter(0.08), 0.34 + Math.random() * 0.14, jitter(0.08), 0.09, 1.5, 0.32);
      }
    }
    if (t >= 1.45 && t <= 2.20) {
      const expected = Math.min(8, Math.floor(((t - 1.45) / 0.75) * 8));
      while (entry.smokeExhaledCount < expected) {
        entry.smokeExhaledCount++;
        if (!smokeNear) continue;
        setRemoteMouth(entry, 0.28, 1.56);
        const push = 0.65 + Math.random() * 0.25;
        spawnSmokePuff(
          remotePos,
          remoteDir.x * push + jitter(0.12),
          0.32 + Math.random() * 0.16,
          remoteDir.z * push + jitter(0.12),
          0.15 + Math.random() * 0.05,
          2.25,
          0.48
        );
      }
    }
    if (t >= 2.25) {
      entry.smokePuffPhase = -1;
      entry.smokeExhaledCount = 0;
    }
  }

  function updateRemoteRocketFlame(entry, dt) {
    if (entry.vehicleId !== "rocket_chair" || entry.speed < 0.25) return;
    entry.vehFlameAccum += dt;
    if (entry.vehFlameAccum < 0.07) return;
    entry.vehFlameAccum = 0;
    if (!isRemoteSmokeNear(entry.grp.position)) return;
    setRemoteMouth(entry, -0.72, 0.65);
    spawnSmokePuff(remotePos, 0, 0.38, 0, 0.24, 0.45, 0.55);
  }

  let rocketFlameAccum = 0;
  function updateRocketFlame(dt) {
    const { vehicleId, player: body } = getState();
    if (vehicleId !== "rocket_chair" || !isPlaying || Math.hypot(body.vx, body.vz) <= 0.25) return;
    rocketFlameAccum += dt;
    if (rocketFlameAccum < 0.06) return;
    rocketFlameAccum = 0;
    tempEmberPos.set(player.x + Math.sin(player.yaw) * 0.55, player.y + 0.45, player.z + Math.cos(player.yaw) * 0.55);
    spawnSmokePuff(tempEmberPos, 0, 0.4, 0, 0.22, 0.45, 0.55);
  }

  // -- Pebbles, gun and punches -------------------------------------------------------------------
  const thrownPebbles = [];
  const gunTracers = [];
  const pebbleProjGeo = ensureWhiteVertexColors(new THREE.SphereGeometry(0.085, 8, 6));
  const tempPvpDir = new THREE.Vector3();
  let lastPebbleThrowTs = -Infinity;
  let lastGunFireTs = -Infinity;
  let lastPvpAttackTs = -Infinity;

  function spawnPebble(px, py, pz, vx, vy, vz, isRemote) {
    const mesh = new THREE.Mesh(pebbleProjGeo, blockMaterials.stone);
    mesh.position.set(px, py, pz);
    scene.add(mesh);
    thrownPebbles.push({ mesh, vx, vy, vz, age: 0, isRemote });
  }

  function spawnGunTracer(from, to) {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const mat = new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 });
    const line = new THREE.Line(geo, mat);
    scene.add(line);
    gunTracers.push({ line, mat, age: 0 });
  }

  // Returns true when the press was used up, also during the cooldown.
  function throwPebble() {
    const now = performance.now();
    if (now - lastPebbleThrowTs < PEBBLE_COOLDOWN_MS) return true;
    lastPebbleThrowTs = now;
    camera.getWorldDirection(tempPvpDir);
    const { x, y, z } = camera.position;
    const px = x + tempPvpDir.x * 0.48;
    const py = y + tempPvpDir.y * 0.48 - 0.06;
    const pz = z + tempPvpDir.z * 0.48;
    const vx = tempPvpDir.x * 22;
    const vy = tempPvpDir.y * 22 + 2.2;
    const vz = tempPvpDir.z * 22;
    spawnPebble(px, py, pz, vx, vy, vz, false);
    playVoxelSfx("throw");
    const round2 = (v) => Number(v.toFixed(2));
    postAction({
      action: "pebble",
      px: round2(px),
      py: round2(py),
      pz: round2(pz),
      vx: round2(vx),
      vy: round2(vy),
      vz: round2(vz)
    });
    return true;
  }

  function fireCreativeGun() {
    const now = performance.now();
    if (now - lastGunFireTs < GUN_COOLDOWN_MS) return true;
    lastGunFireTs = now;
    const { pvpEnabled, authState } = getState();
    const origin = camera.position;
    camera.getWorldDirection(tempPvpDir);
    playVoxelSfx("gunshot");

    const wall = raycastVoxel(getBlockAt, origin, tempPvpDir, GUN_RANGE);
    let hitDist = wall ? wall.dist : GUN_RANGE;
    let hitCid = null;
    remotePlayers.forEach((entry, cid) => {
      const { x, y, z } = entry.grp.position;
      const chestY = y + CHEST_HEIGHT;
      const along =
        (x - origin.x) * tempPvpDir.x + (chestY - origin.y) * tempPvpDir.y + (z - origin.z) * tempPvpDir.z;
      if (along < 0.3 || along >= hitDist) return;
      const missX = origin.x + tempPvpDir.x * along - x;
      const missY = origin.y + tempPvpDir.y * along - chestY;
      const missZ = origin.z + tempPvpDir.z * along - z;
      if (Math.hypot(missX, missZ) <= 0.42 && Math.abs(missY) <= 0.95) {
        hitDist = along;
        hitCid = cid;
      }
    });

    const from = origin.clone().addScaledVector(tempPvpDir, 0.45);
    from.y -= 0.08;
    const to = origin.clone().addScaledVector(tempPvpDir, hitDist);
    spawnGunTracer(from, to);
    postAction({ action: "gun_shot", x1: from.x, y1: from.y, z1: from.z, x2: to.x, y2: to.y, z2: to.z });

    if (hitCid !== null) {
      entities.showRemoteHit(hitCid);
      playVoxelSfx("punch");
      if (pvpEnabled) {
        postAction({
          action: "player_attack",
          targetCid: hitCid,
          damage: MAX_PLAYER_HP,
          name: authState.name,
          fromX: player.x,
          fromZ: player.z
        });
      }
    }
    return true;
  }

  function tryUseHeldTool() {
    const { hotbar } = getState();
    const heldId = hotbar.slots[hotbar.activeIdx];
    if (heldId === "pebble") return throwPebble();
    if (heldId === "gun") return fireCreativeGun();
    return false;
  }

  // Melee punch; with PvP off the click falls through to normal block editing.
  function tryAttackRemotePlayer() {
    const { pvpEnabled, authState, buffs } = getState();
    if (!pvpEnabled || !multiplayerConnected || remotePlayers.size === 0) return false;
    const now = performance.now();
    if (now - lastPvpAttackTs < MELEE_COOLDOWN_MS) return false;
    camera.getWorldDirection(tempPvpDir);
    const eye = { x: player.x, y: player.y + PLAYER_EYE_HEIGHT, z: player.z };
    let bestCid = null;
    let bestDist = MELEE_RANGE;
    remotePlayers.forEach((entry, cid) => {
      const dx = entry.grp.position.x - eye.x;
      const dy = entry.grp.position.y + CHEST_HEIGHT - eye.y;
      const dz = entry.grp.position.z - eye.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > bestDist || d < 0.1) return;
      if ((dx * tempPvpDir.x + dy * tempPvpDir.y + dz * tempPvpDir.z) / d > 0.86) {
        bestDist = d;
        bestCid = cid;
      }
    });
    // Punches do not reach through walls.
    if (bestCid === null || raycastVoxel(getBlockAt, eye, tempPvpDir, bestDist - 0.35)) return false;
    lastPvpAttackTs = now;
    playVoxelSfx("punch");
    entities.showRemoteHit(bestCid);
    postAction({
      action: "player_attack",
      targetCid: bestCid,
      damage: isBuffActive(buffs) && buffs.tier >= 3 ? 2 : 1,
      name: authState.name,
      fromX: player.x,
      fromZ: player.z
    });
    return true;
  }

  function findPebbleVictim({ x, y, z }) {
    for (const [cid, entry] of remotePlayers) {
      const pos = entry.grp.position;
      if (Math.hypot(x - pos.x, z - pos.z) <= 0.55 && Math.abs(y - (pos.y + CHEST_HEIGHT)) <= 0.92) return cid;
    }
    return null;
  }

  function updateCombatProjectiles(dt) {
    const { pvpEnabled, authState } = getState();
    for (let i = thrownPebbles.length - 1; i >= 0; i--) {
      const p = thrownPebbles[i];
      const pos = p.mesh.position;
      p.age += dt;
      p.vy -= PEBBLE_GRAVITY * dt;
      pos.x += p.vx * dt;
      pos.y += p.vy * dt;
      pos.z += p.vz * dt;

      let remove = p.age > PEBBLE_MAX_AGE_SEC;
      if (!remove && getBlockAt(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)) !== null) {
        playVoxelSfx("break");
        remove = true;
      }
      // Only the thrower's client decides hits, so one pebble never counts twice.
      const victimCid = remove || p.isRemote ? null : findPebbleVictim(pos);
      if (victimCid !== null) {
        entities.showRemoteHit(victimCid);
        playVoxelSfx("punch");
        if (pvpEnabled) {
          postAction({
            action: "player_attack",
            targetCid: victimCid,
            damage: 1,
            name: authState.name,
            fromX: pos.x,
            fromZ: pos.z
          });
        }
        remove = true;
      }
      if (remove) {
        scene.remove(p.mesh);
        thrownPebbles.splice(i, 1);
      }
    }

    for (let i = gunTracers.length - 1; i >= 0; i--) {
      const tr = gunTracers[i];
      tr.age += dt;
      tr.mat.opacity = Math.max(0, 1 - tr.age / TRACER_SEC);
      if (tr.age >= TRACER_SEC) {
        disposeObject3D(tr.line);
        gunTracers.splice(i, 1);
      }
    }
  }

  // Removes everything in flight. Call on every world switch.
  function clearTransientEffects() {
    thrownPebbles.forEach((p) => scene.remove(p.mesh));
    thrownPebbles.length = 0;
    gunTracers.forEach((tr) => disposeObject3D(tr.line));
    gunTracers.length = 0;
  }

  // Shows what another player did: pebble, gun_shot, smoke_puff and smoke_fx messages.
  function handleRemoteEffect(msg) {
    const { clientId } = getState();
    if (msg.cid === clientId) return;
    const smoker = remotePlayers.get(msg.cid);
    if (msg.type === "pebble") {
      const nums = [msg.px, msg.py, msg.pz, msg.vx, msg.vy, msg.vz].map(Number);
      if (!nums.every(Number.isFinite)) return;
      spawnPebble(...nums, true);
      if (Math.hypot(nums[0] - player.x, nums[2] - player.z) < 16) playVoxelSfx("throw");
    } else if (msg.type === "gun_shot") {
      const nums = [msg.x1, msg.y1, msg.z1, msg.x2, msg.y2, msg.z2].map(Number);
      if (!nums.every(Number.isFinite)) return;
      spawnGunTracer(new THREE.Vector3(...nums.slice(0, 3)), new THREE.Vector3(...nums.slice(3)));
      if (Math.hypot(nums[0] - player.x, nums[2] - player.z) < 42) playVoxelSfx("gunshot");
    } else if (msg.type === "smoke_puff" && smoker) {
      smoker.smokePuffPhase = 0;
      smoker.smokeExhaledCount = 0;
      // The puff can arrive before the pose that says the player is smoking.
      if (!smoker.data.smoking && isRemoteSmokeNear(smoker.grp.position)) {
        setRemoteMouth(smoker, 0.4, 1.55);
        spawnSmokePuff(remotePos, remoteDir.x * 0.35, 0.42, remoteDir.z * 0.35, 0.22, 1.9, 0.5);
      }
    } else if (msg.type === "smoke_fx") {
      if (msg.kind === "ring" && smoker) {
        smoker.smokeExhaledCount = 8;
        if (isRemoteSmokeNear(smoker.grp.position)) spawnRemoteSmokeRing(smoker);
      } else if (msg.kind === "share_light" && msg.targetCid === clientId) {
        const fromName = typeof msg.fromName === "string" && msg.fromName ? msg.fromName : "누군가";
        showToast(`${fromName}님이 불을 빌려갔습니다.`);
        if (smoker) spawnShareLightSpark(smoker.grp.position);
      }
    }
  }

  // Call once per frame after entities.update(), which sets the poses this reads.
  function update({ dt, isPlaying: playing }) {
    isPlaying = playing;
    isNight = environment.isNight();
    lastTimePhaseLabel = environment.getPhaseLabel();
    fxSystem.update(dt);
    updateSmokingAnimation(dt);
    updateCombatProjectiles(dt);
    updateRocketFlame(dt);
    remotePlayers.forEach((entry) => {
      updateRemoteSmoke(entry, dt);
      updateRemoteRocketFlame(entry, dt);
    });
  }

  entities.attachSmoking({ isLit: () => smokeSession.lit, getStyle: () => activeSmokeStyle });

  sceneKit.onDispose(() => {
    clearTransientEffects();
    fxSystem.dispose();
    pebbleProjGeo.dispose();
    disposeObject3D(cigaretteRig);
  });

  return {
    update,
    setConnected,
    handleRemoteEffect,
    clearTransientEffects,
    triggerSmokePuff,
    extinguishCigarette,
    cycleSmokeStyle,
    isSmokeLit: () => smokeSession.lit,
    getSmokeStyle: () => activeSmokeStyle,
    isInside311Building,
    tryUseHeldTool,
    tryAttackRemotePlayer,
    spawnSmokePuff,
    getActiveCount: () => fxSystem.getActiveCount()
  };
}

export { createEffects, loadSmokeStyle, SMOKE_STYLES, SMOKE_STYLE_LABELS };
