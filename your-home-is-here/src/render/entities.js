// Your Home Is Here — avatars, placed furniture, seats, aiming and the player camera.
//
// The core state holds plain records only. This module owns the matching meshes: one view per placed
// prop in `placedProps` (prop id -> view) and one entry per remote player in `remotePlayers`.

import { getEngine, dampFactor, shortestAngle, markShared, disposeObject3D } from "../engine.js";
import {
  BLOCK_MAP,
  CREATIVE_REACH,
  GUN_SLOT,
  HAND_SLOT,
  PEBBLE_SLOT,
  PLAYER_EYE_HEIGHT,
  PROP_CULL_DIST_SQ,
  PROP_CULL_INTERVAL_MS,
  SEAT_TAKEN_HEIGHT,
  SEAT_TAKEN_RADIUS,
  TAP_SELECT_MAX_DIST,
  VEHICLE_MAP
} from "../data/constants.js";
import { isPersonalWorldId } from "../data/world-layout.js";
import { normKey, canEditPropAt as canEditPropInState } from "../core/permissions.js";
import { getCachedPropAabb, getWorldQuery, raycastVoxel } from "../core/world-data.js";

// Remote players are drawn this far in the past, so there are usually two poses to blend between.
const SNAPSHOT_DELAY_MS = 100;
const SNAPSHOT_LIMIT = 30;
const REMOTE_TELEPORT_DIST = 4;
const REMOTE_TIMEOUT_MS = 35000;
const WALK_MIN_SPEED = 0.2; // m/s
const POSE_RATE = 14;
const SETTLE_RATE = 10;

const SPEECH_BUBBLE_MS = 5500;
const HIT_FLASH_SEC = 0.36;
const PUNCH_SEC = 0.28;

const PROP_IMAGE_CACHE_LIMIT = 64;
const AIM_INTERVAL_MS = 48;
const PROP_AIM_DIST = 5.5;
const BASE_FOV = 72;

const TOOL_SLOTS = new Map([HAND_SLOT, PEBBLE_SLOT, GUN_SLOT].map((slot) => [slot.id, slot]));

// Held-piece look per smoking style. Players from older clients send no style and stay classic.
const REMOTE_SMOKE_LOOKS = {
  classic: { paper: 0xf8fafc, filter: 0xd97706, ember: 0xf97316, glow: 0xff5a1f, girth: 1 },
  slim: { paper: 0xf8fafc, filter: 0x0f766e, ember: 0xf97316, glow: 0xff5a1f, girth: 0.7 },
  vape: { paper: 0x334155, filter: 0x1e293b, ember: 0x0f766e, glow: 0x2dd4bf, girth: 1.15 }
};

function snapHalf(v) {
  return Math.round(v * 2) / 2;
}

// deps:
//   sceneKit             createSceneRenderer() result
//   environment          createEnvironment() result, told about props that carry a light
//   player               render pose { x, y, z, yaw, pitch, stepOffset }
//   staticSeats          seats of the campus furniture, from createCampus()
//   getState, dispatch   the core state and its reducer
//   onOnlineCountChange  (count) => void, after a remote player appeared or left
//   onPropImageNeeded    (hash) => void; answer later with applyResolvedPropImage(hash, dataUrl)
function createEntities({
  sceneKit,
  environment,
  player,
  staticSeats,
  getState,
  dispatch,
  onOnlineCountChange,
  onPropImageNeeded
}) {
  const { THREE, core, avatar, props } = getEngine();
  const { drawRoundRect } = core;
  const { scene, camera, heldMesh, applyPropShadowFlags } = sceneKit;

  const placedProps = new Map();
  const remotePlayers = new Map();
  sceneKit.attachEntities({ placedProps, remotePlayers });

  // Replaced by effects.js, which owns the cigarette of the local player.
  let smoking = { isLit: () => false, getStyle: () => "classic" };
  function attachSmoking(source) {
    smoking = source;
  }

  const isPersonalWorld = () => isPersonalWorldId(getState().currentWorldId);
  const getBlockAt = (x, y, z) => getWorldQuery(getState().world).getBlockAt(x, y, z);
  const canEditPropAt = (x, y, z) => canEditPropInState(getState(), x, y, z);

  // -- Avatar parts -------------------------------------------------------------------------------
  function makeCanvasSprite(cv, matOptions) {
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, ...matOptions }));
  }

  function makeSpeechBubbleSprite(text) {
    const clean = String(text || "").trim().slice(0, 84);
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 148;
    const ctx = cv.getContext("2d");
    ctx.font = "600 26px 'Noto Sans KR', 'Inter', sans-serif";
    const maxLineW = 430;
    const lines = [];
    let cur = "";
    for (const ch of clean) {
      if (cur && ctx.measureText(cur + ch).width > maxLineW) {
        lines.push(cur);
        cur = ch;
        if (lines.length === 2) break;
      } else {
        cur += ch;
      }
    }
    if (lines.length < 2 && cur) lines.push(cur);
    if (lines.length === 2 && clean.length > lines.join("").length) {
      lines[1] = `${lines[1].slice(0, -1)}…`;
    }

    const textW = lines.reduce((mx, ln) => Math.max(mx, ctx.measureText(ln).width), 0);
    const boxW = Math.max(116, Math.min(480, Math.ceil(textW + 44)));
    const boxH = lines.length > 1 ? 88 : 56;
    const x0 = Math.round((cv.width - boxW) * 0.5);
    const y0 = 10;
    ctx.fillStyle = "rgba(248, 250, 252, 0.96)";
    ctx.strokeStyle = "rgba(15, 23, 42, 0.78)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    drawRoundRect(ctx, x0, y0, boxW, boxH, 16);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cv.width * 0.5 - 10, y0 + boxH - 1);
    ctx.lineTo(cv.width * 0.5, y0 + boxH + 14);
    ctx.lineTo(cv.width * 0.5 + 10, y0 + boxH - 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (lines.length === 1) {
      ctx.fillText(lines[0], cv.width * 0.5, y0 + boxH * 0.5 + 1);
    } else {
      lines.forEach((ln, i) => ctx.fillText(ln, cv.width * 0.5, y0 + 27 + i * 33));
    }

    const sp = makeCanvasSprite(cv, { depthTest: false, fog: false });
    sp.scale.set(2.35, 0.68, 1);
    sp.renderOrder = 10;
    return sp;
  }

  function makeNameTagSprite(name, colorHex, isAdmin) {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 80;
    const ctx = cv.getContext("2d");
    ctx.font = "700 32px 'Noto Sans KR', 'Inter', sans-serif";
    const text = isAdmin ? `★ ${name}` : name;
    const pw = Math.max(120, Math.min(440, Math.ceil(ctx.measureText(text).width)) + 44);
    ctx.fillStyle = "rgba(15, 29, 36, 0.86)";
    ctx.beginPath();
    drawRoundRect(ctx, (cv.width - pw) * 0.5, 10, pw, 60, 16);
    ctx.fill();
    ctx.strokeStyle = colorHex || "#2dd4bf";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = isAdmin ? "#fde68a" : "#f8fafc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cv.width * 0.5, 42);
    const sp = makeCanvasSprite(cv);
    sp.scale.set(1.85, 0.29, 1);
    sp.position.set(0, 2.26, 0);
    return sp;
  }

  const avatarHeadTexLoader = new THREE.TextureLoader();
  avatarHeadTexLoader.setCrossOrigin("anonymous");

  function buildAvatarHeadMaterial(p) {
    const faceUv =
      p.faceUv ||
      (p.ghLogin && core.lookupFaceUvByName(p.ghLogin)) ||
      (p.name && core.lookupFaceUvByName(p.name)) ||
      "";
    if (faceUv) {
      const tex = avatarHeadTexLoader.load(faceUv);
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.02, envMapIntensity: 0.35 });
    }

    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 256;
    const ctx = cv.getContext("2d");
    const paintBase = () => {
      ctx.fillStyle = "#f2d2c0";
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(0, 0, cv.width, 64);
      ctx.fillRect(0, 0, 146, cv.height);
      ctx.fillRect(cv.width - 146, 0, 146, cv.height);
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(224, 134, 11, 0, Math.PI * 2);
      ctx.arc(288, 134, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7c3b2f";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(256, 152, 16, 0.2, Math.PI - 0.2);
      ctx.stroke();
    };
    paintBase();
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    if (p.avatarUrl) {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => {
        paintBase();
        ctx.save();
        ctx.beginPath();
        ctx.arc(256, 142, 74, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(im, 256 - 74, 142 - 74, 148, 148);
        ctx.restore();
        tex.needsUpdate = true;
      };
      im.src = p.avatarUrl;
    }
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.68, metalness: 0.02, envMapIntensity: 0.35 });
  }

  const avatarShadowGeo = markShared(new THREE.PlaneGeometry(0.86, 0.86));
  const avatarShadowMat = (function createAvatarShadowMat() {
    const cv = document.createElement("canvas");
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0.0, "rgba(15, 23, 42, 0.50)");
    g.addColorStop(0.6, "rgba(15, 23, 42, 0.20)");
    g.addColorStop(1.0, "rgba(15, 23, 42, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return markShared(
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false })
    );
  })();

  function addMesh(parent, geo, mat, x, y, z) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const addBox = (parent, [w, h, d], mat, x, y, z) => addMesh(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z);

  // Used for remote players and for the local player in third person.
  function createRemoteAvatar(p) {
    const grp = new THREE.Group();
    const shadowQuad = addMesh(grp, avatarShadowGeo, avatarShadowMat, 0, 0.02, 0);
    shadowQuad.rotation.x = -Math.PI * 0.5;
    shadowQuad.userData.isBlobShadow = true;

    const shirtMat = new THREE.MeshStandardMaterial({ color: p.color || "#0d9488", roughness: 0.8 });
    const coatMat = new THREE.MeshStandardMaterial({ color: "#f1f5f9", roughness: 0.78 });
    const pantMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.88 });
    const skinMat = new THREE.MeshStandardMaterial({ color: "#f2d2c0", roughness: 0.75 });

    const bodyPivot = new THREE.Group();
    bodyPivot.rotation.order = "YXZ";
    grp.add(bodyPivot);

    const makeLimb = (x, y) => {
      const limb = new THREE.Group();
      limb.position.set(x, y, 0);
      bodyPivot.add(limb);
      return limb;
    };
    const makeLeg = (x) => {
      const leg = makeLimb(x, 0.7);
      addBox(leg, [0.22, 0.7, 0.24], pantMat, 0, -0.35, 0);
      return leg;
    };
    const makeArm = (x) => {
      const arm = makeLimb(x, 1.34);
      addBox(arm, [0.18, 0.56, 0.20], coatMat, 0, -0.26, 0);
      addBox(arm, [0.16, 0.14, 0.18], skinMat, 0, -0.58, 0);
      return arm;
    };
    const legL = makeLeg(-0.13);
    const legR = makeLeg(0.13);
    addBox(bodyPivot, [0.50, 0.68, 0.28], shirtMat, 0, 1.04, 0);
    addBox(bodyPivot, [0.52, 0.66, 0.08], coatMat, 0, 1.04, 0.12);
    const armL = makeArm(-0.35);
    const armR = makeArm(0.35);

    const cigGroup = new THREE.Group();
    cigGroup.position.set(0, -0.58, -0.10);
    cigGroup.rotation.set(0.15, 0, 0);
    const addCigPart = (radius, length, mat, z) => {
      const part = addMesh(cigGroup, new THREE.CylinderGeometry(radius, radius, length, 8), mat, 0, 0, z);
      part.rotation.x = Math.PI * 0.5;
      return part;
    };
    const cigPaper = addCigPart(0.015, 0.14, new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 }), -0.04);
    const cigFilter = addCigPart(0.0155, 0.045, new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.82 }), 0.045);
    const cigEmberMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xff5a1f,
      emissiveIntensity: 0.75,
      roughness: 0.5
    });
    addCigPart(0.0155, 0.018, cigEmberMat, -0.115);
    const cigEmberTip = new THREE.Object3D();
    cigEmberTip.position.set(0, 0, -0.13);
    cigGroup.add(cigEmberTip);
    cigGroup.visible = Boolean(p.smoking);
    armR.add(cigGroup);

    const headMat = buildAvatarHeadMaterial(p);
    const head = addMesh(bodyPivot, new THREE.SphereGeometry(0.285, 24, 18), headMat, 0, 1.66, 0);
    head.rotation.y = Math.PI * 0.5;
    head.scale.set(0.86, 0.94, 0.86);

    const tag = makeNameTagSprite(p.name || "Guest", p.color, Boolean(p.isHuiyeol));
    grp.add(tag);

    const vehicleMount = new THREE.Group();
    bodyPivot.add(vehicleMount);

    grp.position.set(p.x, p.y, p.z);
    bodyPivot.rotation.y = p.yaw || 0;
    applyPropShadowFlags(grp);
    scene.add(grp);
    const createdEntry = {
      data: p,
      grp,
      bodyPivot,
      vehicleMount,
      vehicleId: "",
      vehFlameAccum: 0,
      head,
      legL,
      legR,
      armL,
      armR,
      cigGroup,
      cigPaper,
      cigFilter,
      cigEmberMat,
      cigEmberTip,
      smokeStyle: "",
      smokeWispAccum: 0,
      smokePuffPhase: -1,
      smokeExhaledCount: 0,
      bodyMats: [shirtMat, coatMat, pantMat, skinMat],
      isGlowing: false,
      hitTimer: 0,
      punchTimer: 0,
      speechSprite: null,
      speechExpiresAt: 0,
      tag,
      walkPhase: 0,
      speed: 0,
      snapshots: [],
      targetYaw: p.yaw || 0,
      lastSeenAt: performance.now()
    };
    setRemoteAvatarVehicle(createdEntry, p.vehicle);
    applyRemoteSmokeStyle(createdEntry, p.smokeStyle);
    return createdEntry;
  }

  function applyRemoteSmokeStyle(entry, style) {
    const key = Object.hasOwn(REMOTE_SMOKE_LOOKS, style || "") ? style : "classic";
    if (entry.smokeStyle === key) return;
    entry.smokeStyle = key;
    const look = REMOTE_SMOKE_LOOKS[key];
    entry.cigPaper.material.color.setHex(look.paper);
    entry.cigFilter.material.color.setHex(look.filter);
    entry.cigEmberMat.color.setHex(look.ember);
    entry.cigEmberMat.emissive.setHex(look.glow);
    entry.cigGroup.scale.set(look.girth, look.girth, 1);
  }

  function addWheels(g, radius, width, mat, zFront, zBack) {
    const geo = new THREE.CylinderGeometry(radius, radius, width, 14);
    [zFront, zBack].forEach((z) => {
      addMesh(g, geo, mat, 0, radius, z).rotation.z = Math.PI * 0.5;
    });
  }

  function buildRemoteVehicleGroup(vehId) {
    const g = new THREE.Group();
    const mat = (color, roughness, metalness, extra) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
    const darkMat = mat(0x1e293b, 0.72, 0.25);
    const metalMat = mat(0x94a3b8, 0.35, 0.7);
    if (vehId === "bike") {
      const frameMat = mat(0x0ea5e9, 0.42, 0.45);
      addWheels(g, 0.28, 0.08, darkMat, -0.58, 0.52);
      addBox(g, [0.07, 0.07, 0.85], frameMat, 0, 0.62, -0.04);
      addBox(g, [0.08, 0.56, 0.08], frameMat, 0, 0.55, -0.46).rotation.x = 0.26;
      addBox(g, [0.07, 0.46, 0.07], frameMat, 0, 0.52, 0.24);
      addBox(g, [0.22, 0.07, 0.28], darkMat, 0, 0.76, 0.24);
      addBox(g, [0.66, 0.06, 0.06], metalMat, 0, 0.86, -0.54);
    } else if (vehId === "scooter") {
      const lightMat = mat(0x22d3ee, 0.25, 0, { emissive: 0x06b6d4, emissiveIntensity: 0.85 });
      addWheels(g, 0.14, 0.09, darkMat, -0.52, 0.44);
      addBox(g, [0.28, 0.07, 0.96], mat(0x334155, 0.55, 0.35), 0, 0.18, -0.04);
      addMesh(g, new THREE.CylinderGeometry(0.035, 0.04, 0.98, 10), metalMat, 0, 0.65, -0.46).rotation.x = 0.14;
      addBox(g, [0.56, 0.055, 0.055], darkMat, 0, 1.12, -0.52);
      addBox(g, [0.14, 0.08, 0.06], lightMat, 0, 1.04, -0.56);
    } else if (vehId === "rocket_chair") {
      const seatMat = mat(0x111827, 0.55, 0);
      const accentMat = mat(0xdc2626, 0.42, 0.35);
      const glowMat = mat(0xf97316, 0.25, 0, { emissive: 0xff5a1f, emissiveIntensity: 1.15 });
      addMesh(g, new THREE.CylinderGeometry(0.06, 0.08, 0.38, 10), metalMat, 0, 0.24, 0);
      addBox(g, [0.62, 0.05, 0.08], darkMat, 0, 0.09, 0);
      addBox(g, [0.08, 0.05, 0.62], darkMat, 0, 0.09, 0);
      addBox(g, [0.56, 0.1, 0.54], seatMat, 0, 0.46, 0.02);
      addBox(g, [0.52, 0.72, 0.1], seatMat, 0, 0.84, 0.28);
      addBox(g, [0.16, 0.64, 0.115], accentMat, 0, 0.84, 0.285);
      addBox(g, [0.07, 0.07, 0.44], darkMat, -0.31, 0.68, 0.02);
      addBox(g, [0.07, 0.07, 0.44], darkMat, 0.31, 0.68, 0.02);
      const tankGeo = new THREE.CylinderGeometry(0.1, 0.11, 0.54, 12);
      const nozzleGeo = new THREE.CylinderGeometry(0.07, 0.11, 0.14, 10);
      [-0.17, 0.17].forEach((x) => {
        addMesh(g, tankGeo, metalMat, x, 0.76, 0.54).rotation.x = Math.PI * 0.5;
        addBox(g, [0.22, 0.08, 0.12], accentMat, x, 0.76, 0.36);
        addMesh(g, nozzleGeo, glowMat, x, 0.76, 0.84).rotation.x = Math.PI * 0.5;
      });
    }
    return g;
  }

  function setRemoteAvatarVehicle(entry, vehId) {
    const nextId = VEHICLE_MAP.has(vehId) ? vehId : "";
    if (entry.vehicleId === nextId) return;
    entry.vehicleId = nextId;
    entry.vehicleMount.children.slice().forEach(disposeObject3D);
    if (!nextId) return;
    let mesh;
    if (nextId === "kart") {
      mesh = avatar.buildVehicleMesh("kart");
      mesh.rotation.y = Math.PI;
    } else {
      mesh = buildRemoteVehicleGroup(nextId);
    }
    applyPropShadowFlags(mesh);
    entry.vehicleMount.add(mesh);
  }

  // Frees the body, head texture, name tag, speech bubble and vehicle. The blob shadow is shared.
  function disposeAvatarGroup(entry) {
    disposeObject3D(entry.grp);
  }

  // Limb angles and body height for one frame. The right arm is left alone while smoking, because
  // effects.js poses it.
  function poseAvatar(entry, { isSitting, isFlying, isWalking, isSmoking, stride, nowMs }, dt) {
    const { bodyPivot, legL, legR, armL, armR } = entry;
    const rVeh = entry.vehicleId;
    const ease = (limb, angle, rate) => {
      limb.rotation.x += (angle - limb.rotation.x) * dampFactor(rate, dt);
    };
    const easeLimbs = (legLeft, legRight, arms, rate) => {
      ease(legL, legLeft, rate);
      ease(legR, legRight, rate);
      ease(armL, arms, rate);
      if (!isSmoking) ease(armR, arms, rate);
    };
    let lift = 0;

    if (rVeh === "rocket_chair") {
      lift = 0.22;
      easeLimbs(-1.25, -1.25, -0.55, POSE_RATE);
    } else if (rVeh === "kart") {
      lift = 0.10;
      easeLimbs(-1.25, -1.25, -0.55, POSE_RATE);
    } else if (rVeh === "scooter") {
      lift = 0.14;
      easeLimbs(0, 0, -0.85, POSE_RATE);
    } else if (rVeh === "bike") {
      lift = 0.24;
      easeLimbs(-0.85, -0.85, -0.75, POSE_RATE);
      if (isWalking) {
        entry.walkPhase += dt * 14;
        const sw = Math.sin(entry.walkPhase) * 0.45;
        legL.rotation.x = -0.85 + sw;
        legR.rotation.x = -0.85 - sw;
      }
    } else if (isSitting) {
      easeLimbs(-1.25, -1.25, 0, POSE_RATE);
    } else if (isFlying) {
      lift = 0.08 + Math.sin(nowMs * 0.005 + entry.walkPhase) * 0.06;
      easeLimbs(0.22, -0.12, -0.28, SETTLE_RATE);
    } else if (isWalking) {
      entry.walkPhase += dt * stride;
      const sw = Math.sin(entry.walkPhase) * 0.6;
      legL.rotation.x = sw;
      legR.rotation.x = -sw;
      armL.rotation.x = -sw * 0.7;
      if (!isSmoking) armR.rotation.x = sw * 0.7;
    } else {
      easeLimbs(0, 0, 0, SETTLE_RATE);
    }
    bodyPivot.position.y = lift;
    if (!isSmoking) armR.rotation.z -= armR.rotation.z * dampFactor(SETTLE_RATE, dt);
  }

  // -- Remote players -----------------------------------------------------------------------------
  function notifyOnlineCount() {
    onOnlineCountChange(remotePlayers.size + 1);
    sceneKit.updateAdaptiveQuality(false);
  }

  function removeRemoteAvatar(cid) {
    const entry = remotePlayers.get(cid);
    if (!entry) return;
    disposeAvatarGroup(entry);
    remotePlayers.delete(cid);
    notifyOnlineCount();
  }

  function clearRemotePlayers() {
    if (remotePlayers.size === 0) return;
    remotePlayers.forEach(disposeAvatarGroup);
    remotePlayers.clear();
    notifyOnlineCount();
  }

  function pushSnapshot(entry, p) {
    const now = performance.now();
    const buf = entry.snapshots;
    const last = buf[buf.length - 1];
    const next = { t: now, x: p.x, y: p.y, z: p.z, yaw: p.yaw || 0 };
    if (!last || Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) >= REMOTE_TELEPORT_DIST) {
      buf.length = 0;
      entry.grp.position.set(p.x, p.y, p.z);
      entry.bodyPivot.rotation.y = next.yaw;
      entry.targetYaw = next.yaw;
    } else if (now - last.t > SNAPSHOT_DELAY_MS * 2) {
      // Players who stand still send nothing. Hold the old pose until just before the new one, or
      // the first step after a pause would already be over when it is drawn.
      buf.push({ ...last, t: now - SNAPSHOT_DELAY_MS });
    }
    buf.push(next);
    if (buf.length > SNAPSHOT_LIMIT) buf.shift();
  }

  // p: a player record from the server. x, y and z must be numbers.
  function upsertRemoteAvatar(p) {
    const { clientId, authState } = getState();
    if (!p || !p.cid || p.cid === clientId || ![p.x, p.y, p.z].every(Number.isFinite)) return;
    if (p.ghLogin) {
      // One avatar per account: neither the player's own other tab nor a stale connection shows.
      const login = normKey(p.ghLogin);
      if (!authState.isGuest && authState.ghLogin && normKey(authState.ghLogin) === login) return;
      remotePlayers.forEach((other, cid) => {
        if (cid !== p.cid && other.data.ghLogin && normKey(other.data.ghLogin) === login) removeRemoteAvatar(cid);
      });
    }
    const entry = remotePlayers.get(p.cid);
    if (!entry) {
      const created = createRemoteAvatar(p);
      pushSnapshot(created, p);
      remotePlayers.set(p.cid, created);
      notifyOnlineCount();
      return;
    }
    const prev = entry.data;
    if (prev.name !== p.name || prev.isHuiyeol !== p.isHuiyeol) {
      disposeObject3D(entry.tag);
      entry.tag = makeNameTagSprite(p.name || "Guest", p.color, Boolean(p.isHuiyeol));
      entry.grp.add(entry.tag);
    }
    if (prev.faceUv !== p.faceUv || prev.avatarUrl !== p.avatarUrl) {
      entry.head.material.map.dispose();
      entry.head.material.dispose();
      entry.head.material = buildAvatarHeadMaterial(p);
    }
    entry.data = p;
    entry.lastSeenAt = performance.now();
    pushSnapshot(entry, p);
    applyRemoteSmokeStyle(entry, p.smokeStyle);
    if (typeof p.vehicle === "string") setRemoteAvatarVehicle(entry, p.vehicle);
  }

  function clearSpeechBubble(entry) {
    disposeObject3D(entry.speechSprite);
    entry.speechSprite = null;
  }

  function showRemoteSpeechBubble(cid, text) {
    const entry = remotePlayers.get(cid);
    if (!entry || !text) return;
    clearSpeechBubble(entry);
    entry.speechSprite = makeSpeechBubbleSprite(text);
    entry.speechSprite.position.set(0, 2.74, 0);
    entry.grp.add(entry.speechSprite);
    entry.speechExpiresAt = performance.now() + SPEECH_BUBBLE_MS;
  }

  // Red flash and recoil on the player who was hit, a swing on the one who hit.
  function showRemoteHit(targetCid, fromCid) {
    const victim = remotePlayers.get(targetCid);
    if (victim) victim.hitTimer = HIT_FLASH_SEC;
    const attacker = remotePlayers.get(fromCid);
    if (attacker) attacker.punchTimer = PUNCH_SEC;
  }

  const sampledPose = { x: 0, y: 0, z: 0, yaw: 0 };
  function sampleSnapshots(buf, renderTime) {
    while (buf.length > 1 && buf[1].t <= renderTime) buf.shift();
    const [from, to] = buf;
    const alpha = to && renderTime > from.t ? (renderTime - from.t) / (to.t - from.t) : 0;
    const end = to || from;
    sampledPose.x = from.x + (end.x - from.x) * alpha;
    sampledPose.y = from.y + (end.y - from.y) * alpha;
    sampledPose.z = from.z + (end.z - from.z) * alpha;
    sampledPose.yaw = from.yaw + shortestAngle(from.yaw, end.yaw) * alpha;
    return sampledPose;
  }

  const glowColor = new THREE.Color();
  function setBodyGlow(entry, color, intensity) {
    entry.isGlowing = intensity > 0;
    [...entry.bodyMats, entry.head.material].forEach((mat) => {
      mat.emissive.copy(color);
      mat.emissiveIntensity = intensity;
    });
  }

  function updateBodyGlow(entry, dt, nowMs) {
    entry.hitTimer = Math.max(0, entry.hitTimer - dt);
    const hit = entry.hitTimer / HIT_FLASH_SEC;
    entry.bodyPivot.rotation.x = 0.24 * hit;
    if (hit > 0) {
      setBodyGlow(entry, glowColor.setHex(0xef4444), 0.85 * hit);
    } else if (Number(entry.data.vitaTier) >= 3) {
      setBodyGlow(entry, glowColor.setHSL((nowMs * 0.00045) % 1, 0.9, 0.5), 0.55);
    } else if (entry.isGlowing) {
      setBodyGlow(entry, glowColor.setHex(0x000000), 0);
    }
  }

  function updateRemotePlayers(dt, nowMs) {
    remotePlayers.forEach((entry, cid) => {
      if (nowMs - entry.lastSeenAt > REMOTE_TIMEOUT_MS) {
        removeRemoteAvatar(cid);
        return;
      }
      const { position } = entry.grp;
      const prevX = position.x;
      const prevZ = position.z;
      const pose = sampleSnapshots(entry.snapshots, nowMs - SNAPSHOT_DELAY_MS);
      // The extra damping hides the stop when the next snapshot arrives late.
      const follow = dampFactor(25, dt);
      position.x += (pose.x - position.x) * follow;
      position.y += (pose.y - position.y) * follow;
      position.z += (pose.z - position.z) * follow;
      const turn = entry.bodyPivot.rotation;
      turn.y += shortestAngle(turn.y, pose.yaw) * follow;
      entry.targetYaw = pose.yaw;
      entry.speed = dt > 0 ? Math.hypot(position.x - prevX, position.z - prevZ) / dt : 0;

      const isSmoking = Boolean(entry.data.smoking);
      entry.cigGroup.visible = isSmoking;
      poseAvatar(
        entry,
        {
          isSitting: Boolean(entry.data.sitting),
          isFlying: Boolean(entry.data.flying),
          isWalking: entry.speed > WALK_MIN_SPEED,
          isSmoking,
          stride: 12,
          nowMs
        },
        dt
      );
      updateBodyGlow(entry, dt, nowMs);
      if (entry.punchTimer > 0) {
        entry.punchTimer = Math.max(0, entry.punchTimer - dt);
        if (!isSmoking) entry.armR.rotation.x = 1.55 * Math.sin((entry.punchTimer / PUNCH_SEC) * Math.PI);
      }
      if (entry.speechSprite && nowMs >= entry.speechExpiresAt) clearSpeechBubble(entry);
    });
  }

  // -- Placed props -------------------------------------------------------------------------------
  let grabbedProp = null; // view of the carried prop; its id is null while it is newly spawned
  let grabbedDraft = null; // core grabDraft that grabbedProp belongs to
  let selectedProp = null;
  let sittingSeat = null;
  let currentHit = null; // block under the crosshair

  // Screen images as data URLs, least recently used first. Dropping one frees only the cached copy;
  // the texture on a visible screen belongs to its prop and goes away with it.
  const propImageCache = new Map();
  function cachePropImage(hash, dataUrl) {
    propImageCache.delete(hash);
    propImageCache.set(hash, dataUrl);
    if (propImageCache.size > PROP_IMAGE_CACHE_LIMIT) propImageCache.delete(propImageCache.keys().next().value);
  }

  // Copy of a core meta record with its screen image filled in when it is known.
  function resolvePropMeta(meta) {
    if (!meta) return undefined;
    const hash = meta.screenImageHash;
    if (!hash) return { ...meta };
    const image = meta.screenImage || propImageCache.get(hash);
    if (!image) {
      onPropImageNeeded(hash);
      return { ...meta };
    }
    cachePropImage(hash, image);
    return { ...meta, screenImage: image };
  }

  function applyResolvedPropImage(hash, dataUrl) {
    if (!hash || !dataUrl) return;
    cachePropImage(hash, dataUrl);
    placedProps.forEach((p) => {
      if (!p.meta || p.meta.screenImageHash !== hash || p.meta.screenImage === dataUrl) return;
      p.meta.screenImage = dataUrl;
      props.updateSamtanbymeScreen(p.group, p.meta);
    });
  }

  function createPropView({ id, typeId, x, y, z, rotY, meta: metaSource }) {
    const meta = resolvePropMeta(metaSource);
    const { group, def, light } = props.createCatalogProp(typeId, meta);
    group.position.set(x, y, z);
    group.rotation.y = rotY;
    applyPropShadowFlags(group);
    scene.add(group);
    return { id, typeId, x, y, z, rotY, metaSource, meta, group, def, light };
  }

  // Geometry and materials flagged sharedPropGeo / sharedPropMat belong to the catalog and stay.
  function disposePropGroup(group) {
    const { screenTex } = group.userData;
    disposeObject3D(group);
    if (screenTex) screenTex.dispose();
  }

  function removePropView(targetProp) {
    if (holdDelete && holdDelete.prop.id === targetProp.id) {
      cancelHoldDelete();
    }
    environment.removePropLight(targetProp.light);
    disposePropGroup(targetProp.group);
    placedProps.delete(targetProp.id);
  }

  function releaseGrabbedProp() {
    // A spawned prop that was placed gets a normal view from the core record instead.
    if (grabbedProp && grabbedProp.id === null) disposePropGroup(grabbedProp.group);
    grabbedProp = null;
    grabbedDraft = null;
    propPreviewOutline.visible = false;
  }

  // Makes the views match the core records: creates, moves, redraws and removes.
  function syncPlacedProps(state) {
    if (state.grabDraft !== grabbedDraft) releaseGrabbedProp();

    const stale = new Set(placedProps.keys());
    state.placedProps.forEach((rec) => {
      stale.delete(rec.id);
      const view = placedProps.get(rec.id);
      if (!view) {
        const created = createPropView(rec);
        placedProps.set(rec.id, created);
        environment.addPropLight(created.light);
        return;
      }
      if (view.metaSource !== rec.meta) {
        view.metaSource = rec.meta;
        view.meta = resolvePropMeta(rec.meta);
        props.updateSamtanbymeScreen(view.group, view.meta);
      }
      if (view === grabbedProp) return; // follows the crosshair instead
      if (view.x !== rec.x || view.y !== rec.y || view.z !== rec.z || view.rotY !== rec.rotY) {
        view.x = rec.x;
        view.y = rec.y;
        view.z = rec.z;
        view.rotY = rec.rotY;
        view.group.position.set(rec.x, rec.y, rec.z);
        view.group.rotation.y = rec.rotY;
      }
    });
    stale.forEach((id) => removePropView(placedProps.get(id)));

    const draft = state.grabDraft;
    if (draft && !grabbedProp) {
      grabbedDraft = draft;
      grabbedProp = draft.id === null ? createPropView(draft) : placedProps.get(draft.id);
    }
    if (grabbedProp) {
      grabbedProp.rotY = draft.rotY;
      grabbedProp.group.rotation.y = draft.rotY;
    }
    selectedProp = placedProps.get(state.selectedPropId) || null;
    sittingSeat = state.sitting;
  }

  // Props farther than 56 m are hidden. The carried, selected and sat-on props always stay visible,
  // and so do props with a light: hiding one changes the light count and forces shader rebuilds.
  let lastPropCullTs = 0;
  function cullDistantProps() {
    const grabbedId = grabbedProp ? grabbedProp.id : "";
    const selectedId = selectedProp ? selectedProp.id : "";
    const seatPropId = sittingSeat ? sittingSeat.propId : "";
    placedProps.forEach((p) => {
      let show = true;
      if (!p.light && p.id !== grabbedId && p.id !== selectedId && p.id !== seatPropId) {
        const dx = p.x - player.x;
        const dy = p.y - player.y;
        const dz = p.z - player.z;
        show = dx * dx + dy * dy + dz * dz <= PROP_CULL_DIST_SQ;
      }
      if (p.group.visible !== show) p.group.visible = show;
    });
  }

  function clearAllPlacedProps() {
    cancelHoldDelete();
    releaseGrabbedProp();
    placedProps.forEach(removePropView);
    selectedProp = null;
    selectedPropOutline.visible = false;
  }

  // Fade-out while the delete button is held. Clones keep shared catalog materials untouched.
  let holdDelete = null; // { prop, savedMats: [{ mesh, orig, clones }] }
  function startHoldDelete(propId) {
    cancelHoldDelete();
    const prop = placedProps.get(propId);
    if (!prop) return;
    const savedMats = [];
    prop.group.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const orig = obj.material;
      const clones = (Array.isArray(orig) ? orig : [orig]).map((mat) => {
        const clone = mat.clone();
        clone.transparent = true;
        clone.userData.fullOpacity = mat.opacity;
        return clone;
      });
      obj.material = Array.isArray(orig) ? clones : clones[0];
      savedMats.push({ mesh: obj, orig, clones });
    });
    holdDelete = { prop, savedMats };
  }

  function setHoldDeleteProgress(progress) {
    if (!holdDelete) return;
    const fade = Math.max(0.12, 1 - progress * 0.88);
    holdDelete.savedMats.forEach(({ clones }) => {
      clones.forEach((clone) => {
        clone.opacity = clone.userData.fullOpacity * fade;
      });
    });
  }

  function cancelHoldDelete() {
    if (!holdDelete) return;
    holdDelete.savedMats.forEach(({ mesh, orig, clones }) => {
      mesh.material = orig;
      clones.forEach((clone) => clone.dispose());
    });
    holdDelete = null;
  }

  // -- Prop outlines, aiming and placement preview ------------------------------------------------
  const outlineBox = new THREE.BoxGeometry(1, 1, 1);
  const propBoxEdges = new THREE.EdgesGeometry(outlineBox);
  outlineBox.dispose();
  function createPropOutline(color, opacity) {
    const outline = new THREE.LineSegments(propBoxEdges, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
    outline.visible = false;
    scene.add(outline);
    return outline;
  }
  const propPreviewOutline = createPropOutline(0x2dd4bf, 0.92);
  const selectedPropOutline = createPropOutline(0x5eead4, 0.95);

  function syncOutlineBox(lineSeg, entry, colorHex) {
    lineSeg.visible = Boolean(entry);
    if (!entry) return;
    const b = getCachedPropAabb(entry);
    lineSeg.position.set((b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5);
    lineSeg.scale.set(
      Math.max(0.2, b.maxX - b.minX + 0.04),
      Math.max(0.2, b.maxY - b.minY + 0.04),
      Math.max(0.2, b.maxZ - b.minZ + 0.04)
    );
    lineSeg.material.color.setHex(colorHex);
  }

  const raycaster = new THREE.Raycaster();
  const centerVec = new THREE.Vector2(0, 0);
  const tapNdc = new THREE.Vector2();
  const propBox = new THREE.Box3();

  // Nearest prop along the current raycaster ray. Meshes are tested only when the ray meets the
  // prop's box, so the cost does not grow with every piece of furniture in the world.
  function pickPlacedProp(maxDist) {
    raycaster.far = maxDist;
    let best = null;
    placedProps.forEach((p) => {
      if (!p.group.visible || p === grabbedProp) return;
      const b = getCachedPropAabb(p);
      propBox.min.set(b.minX, b.minY, b.minZ);
      propBox.max.set(b.maxX, b.maxY, b.maxZ);
      // Some models reach slightly past their catalog bounds.
      if (!raycaster.ray.intersectsBox(propBox.expandByScalar(0.25))) return;
      const [hit] = raycaster.intersectObject(p.group, true);
      if (hit && (!best || hit.distance < best.distance)) best = { prop: p, distance: hit.distance, point: hit.point };
    });
    return best;
  }

  function isNearerThanBlock(picked) {
    return picked.distance <= (currentHit ? currentHit.dist : Infinity) + 0.05;
  }

  // Moves the carried prop to where it would be placed: under a ceiling, on a wall, on another prop
  // or on the ground.
  function updateGrabbedPropPreview() {
    if (!grabbedProp) {
      propPreviewOutline.visible = false;
      return;
    }
    const { def, group } = grabbedProp;
    const footY = Math.floor(player.y + 0.05);
    const round3 = (v) => Number(v.toFixed(3));
    const hitX = () => (currentHit.px != null ? currentHit.px : currentHit.bx + 0.5);
    const hitZ = () => (currentHit.pz != null ? currentHit.pz : currentHit.bz + 0.5);
    let tx = snapHalf(player.x - Math.sin(player.yaw) * 2.3);
    let tz = snapHalf(player.z - Math.cos(player.yaw) * 2.3);
    let ty = footY;
    let mountOk = !def.mount;
    let mountFailReason = "";

    if (def.mount === "ceiling") {
      if (currentHit && currentHit.ny < 0) {
        tx = snapHalf(hitX());
        tz = snapHalf(hitZ());
        ty = round3(currentHit.by - def.height);
        mountOk = true;
      } else {
        ty = round3(footY + 3.4 - def.height);
        mountFailReason = "천장 블록을 조준해야 배치할 수 있습니다.";
      }
    } else if (def.mount === "wall") {
      if (currentHit && currentHit.ny === 0 && (currentHit.nx !== 0 || currentHit.nz !== 0)) {
        const { bx, by, bz, nx, nz } = currentHit;
        grabbedProp.rotY = Math.atan2(nx, nz);
        const againstFace = (cell, normal) => round3(normal > 0 ? cell + 1 + def.halfZ : cell - def.halfZ);
        tx = nx !== 0 ? againstFace(bx, nx) : snapHalf(hitX());
        tz = nz !== 0 ? againstFace(bz, nz) : snapHalf(hitZ());
        ty = round3(Math.min(by + 0.5, Math.max(footY + 0.35, by)));
        // Both ends must stay clear of a side wall in the corner.
        const span = Math.max(0, def.halfX - 0.05);
        const spanX = nx !== 0 ? 0 : span;
        const spanZ = nx !== 0 ? span : 0;
        const isCornerBlocked = [ty + 0.05, ty + def.height - 0.05].some((y) =>
          [-1, 1].some((side) =>
            getBlockAt(Math.floor(tx + side * spanX), Math.floor(y), Math.floor(tz + side * spanZ))
          )
        );
        mountOk = !isCornerBlocked;
        if (isCornerBlocked) mountFailReason = "모서리 벽과 겹쳐 부착할 수 없습니다.";
      } else {
        ty = round3(footY + 1.1);
        mountFailReason = "벽면 블록을 조준해야 부착할 수 있습니다.";
      }
    } else {
      raycaster.setFromCamera(centerVec, camera);
      const below = pickPlacedProp(CREATIVE_REACH);
      if (below && !below.prop.def.mount && isNearerThanBlock(below)) {
        tx = snapHalf(below.point.x);
        tz = snapHalf(below.point.z);
        ty = round3(below.prop.y + below.prop.def.height);
      } else if (currentHit && currentHit.ny > 0) {
        tx = snapHalf(hitX());
        tz = snapHalf(hitZ());
        ty = currentHit.by + 1;
      } else if (currentHit && currentHit.ny === 0) {
        tx = snapHalf(hitX() + currentHit.nx * 0.25);
        tz = snapHalf(hitZ() + currentHit.nz * 0.25);
      }
    }

    grabbedProp.x = tx;
    grabbedProp.y = ty;
    grabbedProp.z = tz;
    grabbedProp.mountOk = mountOk;
    grabbedProp.mountFailReason = mountFailReason;
    group.position.set(tx, ty, tz);
    group.rotation.y = grabbedProp.rotY;
    const valid = mountOk && canEditPropAt(tx, ty, tz).ok;
    syncOutlineBox(propPreviewOutline, grabbedProp, valid ? 0x2dd4bf : 0xf43f5e);
  }

  // What the crosshair points at. `prop` is a view from placedProps; `seat` fits player/sit.
  const aim = { hit: null, prop: null, seat: null };
  const aimOrigin = new THREE.Vector3();
  const aimDir = new THREE.Vector3();
  let lastAimTs = 0;

  function setAim(hit, prop, seat) {
    currentHit = hit;
    aim.hit = hit;
    aim.prop = prop;
    aim.seat = seat;
    sceneKit.setBlockHighlight(hit);
    return aim;
  }

  // Call every frame after update(). It refreshes about 20 times a second, or every frame while a
  // prop is carried. Pass isActive = false while a menu, chat or dialog is open.
  function updateAim(nowMs, isActive) {
    if (!isActive) return setAim(null, null, null);
    if (!grabbedProp && nowMs - lastAimTs < AIM_INTERVAL_MS) return aim;
    lastAimTs = nowMs;
    camera.getWorldPosition(aimOrigin);
    camera.getWorldDirection(aimDir);
    const hit = raycastVoxel(getBlockAt, aimOrigin, aimDir, CREATIVE_REACH);
    if (grabbedProp) {
      setAim(hit, null, null);
      updateGrabbedPropPreview();
      const { x, y, z, rotY, mountOk, mountFailReason } = grabbedProp;
      dispatch({ type: "prop/preview", x, y, z, rotY, mountOk, mountFailReason });
      return aim;
    }
    if (selectedProp) {
      const { x, y, z } = selectedProp;
      const dist = Math.hypot(x - player.x, y - player.y, z - player.z);
      if (dist > TAP_SELECT_MAX_DIST + 1) dispatch({ type: "prop/select", id: null });
    }
    setAim(hit, null, findNearestSeat());
    raycaster.setFromCamera(centerVec, camera);
    const picked = pickPlacedProp(PROP_AIM_DIST);
    if (picked && isNearerThanBlock(picked)) aim.prop = picked.prop;
    return aim;
  }

  // Selects the prop under a tap; tapping empty space clears the selection. Returns its id or null.
  function selectPropAtScreenPoint(clientX, clientY) {
    if (grabbedProp) return null;
    const rect = sceneKit.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    tapNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(tapNdc, camera);
    const picked = pickPlacedProp(TAP_SELECT_MAX_DIST);
    const { origin, direction } = raycaster.ray;
    const { isOpaqueAt } = getWorldQuery(getState().world);
    const isVisible = picked && !raycastVoxel(isOpaqueAt, origin, direction, picked.distance - 0.1);
    const id = isVisible ? picked.prop.id : null;
    dispatch({ type: "prop/select", id });
    return id;
  }

  // -- Seats --------------------------------------------------------------------------------------
  let seatSearchHitTaken = false;
  // True when a search since the last call skipped a seat that someone else is using.
  function consumeSeatTaken() {
    const wasTaken = seatSearchHitTaken;
    seatSearchHitTaken = false;
    return wasTaken;
  }

  // Seated avatars stand 0.42 m below their seat (SEAT_BODY_DROP).
  function isSeatOccupiedByRemote(seat) {
    if (!seat) return false;
    for (const entry of remotePlayers.values()) {
      const d = entry.data;
      if (!d.sitting) continue;
      if (Math.hypot(d.x - seat.x, d.z - seat.z) > SEAT_TAKEN_RADIUS) continue;
      if (Math.abs(d.y - (seat.y - 0.42)) > SEAT_TAKEN_HEIGHT) continue;
      return true;
    }
    return false;
  }

  function getPropSeatCandidates(propEntry) {
    if (!propEntry || !propEntry.def || !propEntry.def.sittable) return [];
    const { def, rotY } = propEntry;
    const offsets = def.seatOffsets && def.seatOffsets.length > 0 ? def.seatOffsets : [{ x: 0, z: 0 }];
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    return offsets.map(({ x = 0, z = 0 }) => ({
      x: propEntry.x + x * c + z * s,
      y: propEntry.y + (def.seatHeight || 0.48),
      z: propEntry.z - x * s + z * c,
      yaw: rotY + Math.PI,
      isSmokingSeat: false,
      label: def.name,
      propId: propEntry.id
    }));
  }

  // The seat the player most likely means: close by, with those in front preferred.
  function findNearestSeat() {
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    let best = null;
    let bestScore = Infinity;
    const consider = (s) => {
      const dx = s.x - player.x;
      const dz = s.z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.6 || Math.abs(s.y - player.y) > 1.8) return;
      if (isSeatOccupiedByRemote(s)) {
        seatSearchHitTaken = true;
        return;
      }
      const dot = dist > 0.05 ? (dx * fx + dz * fz) / dist : 1;
      const score = dist - dot * 0.8;
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    };
    // Static seats belong to main-world furniture, which personal worlds do not show.
    if (!isPersonalWorld()) staticSeats.forEach(consider);
    placedProps.forEach((p) => {
      if (p !== grabbedProp) getPropSeatCandidates(p).forEach(consider);
    });
    return best;
  }

  function findPropSeat(propEntry) {
    let best = null;
    let bestDist = Infinity;
    getPropSeatCandidates(propEntry).forEach((seat) => {
      if (isSeatOccupiedByRemote(seat)) {
        seatSearchHitTaken = true;
        return;
      }
      const d = Math.hypot(seat.x - player.x, seat.z - player.z);
      if (d < bestDist) {
        bestDist = d;
        best = seat;
      }
    });
    return best;
  }

  // -- Local player: camera, held item and third-person avatar ------------------------------------
  let cameraViewMode = 0; // 0 first person, 1 third person from behind, 2 third person from the front
  let localPlayerAvatar = null;
  let localAvatarSig = "";
  let isTitleView = false;
  let bobClock = 0;
  let heldSlotId = "";

  function disposeLocalPlayerAvatar() {
    if (!localPlayerAvatar) return;
    disposeAvatarGroup(localPlayerAvatar);
    localPlayerAvatar = null;
    localAvatarSig = "";
  }

  function ensureLocalPlayerAvatar() {
    const { authState, clientId } = getState();
    const { name, ghLogin, avatarUrl, faceUv, isHuiyeol } = authState;
    const sig = [name, ghLogin, avatarUrl, faceUv, isHuiyeol].join("|");
    if (localPlayerAvatar && localAvatarSig === sig) return localPlayerAvatar;
    disposeLocalPlayerAvatar();
    const { x, y, z, yaw } = player;
    localPlayerAvatar = createRemoteAvatar({
      cid: clientId, name, ghLogin, avatarUrl, faceUv, isHuiyeol, color: "#0d9488", x, y, z, yaw
    });
    localAvatarSig = sig;
    return localPlayerAvatar;
  }

  function cycleCameraViewMode() {
    cameraViewMode = (cameraViewMode + 1) % 3;
    return cameraViewMode;
  }

  function shouldShowHeldMesh() {
    return cameraViewMode === 0 && !isTitleView && !smoking.isLit() && heldSlotId !== HAND_SLOT.id;
  }

  function syncHeldItem({ hotbar }) {
    const slotId = hotbar.slots[hotbar.activeIdx];
    if (slotId !== heldSlotId) {
      heldSlotId = slotId;
      sceneKit.setHeldItem(TOOL_SLOTS.get(slotId) || BLOCK_MAP.get(slotId));
    }
    heldMesh.visible = shouldShowHeldMesh();
  }

  function updateCameraFov(dt, fwd, sprint) {
    const actVeh = getState().vehicleId;
    let targetFov = sprint && fwd > 0 ? 78 : BASE_FOV;
    if (fwd > 0 && actVeh === "rocket_chair") targetFov = 86;
    else if (fwd > 0 && actVeh === "scooter") targetFov = 81;
    else if (fwd > 0 && actVeh === "kart") targetFov = 80;
    else if (fwd > 0 && actVeh === "bike") targetFov = 77;
    if (Math.abs(camera.fov - targetFov) <= 0.05) return;
    camera.fov += (targetFov - camera.fov) * dampFactor(12, dt);
    camera.updateProjectionMatrix();
  }

  // Slow orbit over the campus behind the title menu.
  function applyTitleCamera(nowMs) {
    const ang = nowMs * 0.00014 + 0.55;
    if (isPersonalWorld()) {
      camera.position.set(Math.sin(ang) * 16.5, 8.8, 6.0 + Math.cos(ang) * 16.5);
      camera.lookAt(0, 3.2, 6.0);
    } else {
      camera.position.set(Math.sin(ang) * 34.0, 16.5 + Math.sin(ang * 0.7) * 2.0, Math.cos(ang) * 34.0);
      camera.lookAt(0, 7.5, 0);
    }
  }

  const camPivot = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  function applyThirdPersonCamera(footY) {
    const isFront = cameraViewMode === 2;
    const maxDist = isFront ? 3.1 : 3.5;
    const sinP = Math.sin(player.pitch);
    const flat = Math.cos(player.pitch) * (isFront ? -1 : 1);
    const rise = isFront
      ? Math.max(-0.45, Math.min(0.65, sinP * 0.65 + 0.08))
      : Math.max(-0.35, Math.min(0.85, -sinP + 0.14));
    camPivot.set(player.x, footY + 1.50, player.z);
    camDir.set(Math.sin(player.yaw) * flat, rise, Math.cos(player.yaw) * flat).normalize();
    // Pull the camera in front of any wall between it and the player.
    const wall = raycastVoxel(getBlockAt, camPivot, camDir, maxDist);
    const dist = wall ? Math.max(0.55, wall.dist - 0.3) : maxDist;
    camera.position.copy(camPivot).addScaledVector(camDir, dist);
    camera.lookAt(player.x, footY + 1.44, player.z);
  }

  function applyLocalCameraAndAvatar(bobY, dt, { nowMs, isMoving, isSprinting }) {
    if (localPlayerAvatar) localPlayerAvatar.grp.visible = cameraViewMode !== 0 && !isTitleView;
    if (isTitleView) {
      applyTitleCamera(nowMs);
      return;
    }
    // stepOffset lets the view glide up a stair that the body has already climbed.
    const footY = player.y + player.stepOffset;
    if (cameraViewMode === 0) {
      camera.position.set(player.x, footY + PLAYER_EYE_HEIGHT + bobY, player.z);
      camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
      return;
    }
    const av = ensureLocalPlayerAvatar();
    const isSmoking = smoking.isLit();
    av.grp.position.set(player.x, footY, player.z);
    av.bodyPivot.rotation.y = player.yaw;
    av.cigGroup.visible = isSmoking;
    applyRemoteSmokeStyle(av, smoking.getStyle());
    setRemoteAvatarVehicle(av, getState().vehicleId);
    poseAvatar(
      av,
      { isSitting: Boolean(sittingSeat), isFlying: false, isWalking: isMoving, isSmoking, stride: isSprinting ? 14 : 11, nowMs },
      dt
    );
    applyThirdPersonCamera(footY);
  }

  // Call once per frame, after the render pose was updated and before updateAim() and effects.
  //   nowMs        performance.now() clock
  //   isPlaying    false while the pause menu is open
  //   isTitle      true until the player starts for the first time
  //   forward      forward input, > 0 when moving ahead
  //   isMoving     walking on the ground; drives head bob and stride
  function update({ dt, nowMs, isPlaying, isTitle = false, forward = 0, isMoving = false, isSprinting = false }) {
    const state = getState();
    const ts = nowMs;
    isTitleView = isTitle;
    syncPlacedProps(state);
    if (ts - lastPropCullTs >= PROP_CULL_INTERVAL_MS) {
      lastPropCullTs = ts;
      cullDistantProps();
    }
    syncOutlineBox(selectedPropOutline, !grabbedProp && isPlaying ? selectedProp : null, 0x5eead4);

    if (isMoving) bobClock += dt * (isSprinting ? 12 : 9);
    heldMesh.position.y = -0.34 + (isMoving ? Math.abs(Math.cos(bobClock)) * 0.025 : 0);
    syncHeldItem(state);
    updateCameraFov(dt, forward, isSprinting);
    applyLocalCameraAndAvatar(isMoving ? Math.sin(bobClock) * 0.032 : 0, dt, { nowMs, isMoving, isSprinting });
    updateRemotePlayers(dt, nowMs);
  }

  sceneKit.onDispose(() => {
    clearAllPlacedProps();
    disposeLocalPlayerAvatar();
    remotePlayers.forEach(disposeAvatarGroup);
    remotePlayers.clear();
    propImageCache.clear();
    [propPreviewOutline, selectedPropOutline].forEach(disposeObject3D);
    avatarShadowGeo.dispose();
    avatarShadowMat.map.dispose();
    avatarShadowMat.dispose();
  });

  return {
    placedProps,
    remotePlayers,
    update,
    updateAim,
    attachSmoking,
    upsertRemoteAvatar,
    removeRemoteAvatar,
    clearRemotePlayers,
    showRemoteSpeechBubble,
    showRemoteHit,
    clearAllPlacedProps,
    cachePropImage,
    applyResolvedPropImage,
    startHoldDelete,
    setHoldDeleteProgress,
    cancelHoldDelete,
    selectPropAtScreenPoint,
    findNearestSeat,
    findPropSeat,
    isSeatOccupiedByRemote,
    consumeSeatTaken,
    cycleCameraViewMode,
    getCameraViewMode: () => cameraViewMode,
    getLocalAvatar: () => localPlayerAvatar,
    shouldShowHeldMesh
  };
}

export { createEntities };
