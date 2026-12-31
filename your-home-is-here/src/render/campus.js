// Your Home Is Here — Building 311 fixtures: elevator, room doors and signs, boards, lounge, smoking
// pavilion, parked cars, posters, guestbooks and the portal gate.
//
// Meshes are built once. Door and elevator motion is read from the core state every frame, so this
// module holds no game rules. Colliders and seats are plain data for the core and entities.js.

import { getEngine, disposeObject3D } from "../engine.js";
import { FLOOR_YS, ROOMS_META, isPersonalWorldId } from "../data/world-layout.js";
import { getRoomOccupantNames, isMyOwnerKey as isOwnerKeyMine } from "../core/permissions.js";

const MAIN_GUESTBOOK_SPOT = { x: 1.45, y: 3.0, z: 8.4 };
const PERSONAL_GUESTBOOK_SPOT = { x: 4.4, y: 3.0, z: 9.0 };
const MAIN_PORTAL_POS = { x: 8.5, y: 3.0, z: 17.5 };
const HOME_PORTAL_POS = { x: 0.0, y: 3.0, z: 11.5 };
const ELEVATOR_CENTER_X = -21.0;
const ROOM_DOOR_SWING = Math.PI * 0.52;

function getKstDateString(offsetDays) {
  const ms = Date.now() + 9 * 3600 * 1000 + (offsetDays || 0) * 86400 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

function wrapCanvasLines(ctx, text, maxWidth, maxLines) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= maxWidth) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = words[i];
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
  }
  return lines;
}

// deps:
//   sceneKit  createSceneRenderer() result
//   player    render pose { x, y, z, yaw }
//   getState  () => core state. Not called while building, only from the functions below
//   dispatch  (action) => void, sends an action to the core
//
// Call refreshRoomSigns() once the core state exists; the signs stay blank until then.
function createCampus({ sceneKit, player, getState, dispatch }) {
  const { THREE, core, props } = getEngine();
  const { drawRoundRect } = core;
  const { scene, mainWorldOnlyGroup, personalWorldOnlyGroup, applyPropShadowFlags } = sceneKit;

  let disposed = false;
  let multiplayerConnected = false;
  let onlinePlayerCount = 1;

  const staticPropColliders = [];
  const staticSeats = [];
  const propLights = [];
  const labLoungeSpots = []; // { x, y, z, kind, label }
  const scheduleBoardSpots = [];
  const posterSpots = [];
  let pavilionVendingSpot = null;

  const isPersonalWorld = () => isPersonalWorldId(getState().currentWorldId);
  const isMyOwnerKey = (ownerKey) => isOwnerKeyMine(getState(), ownerKey);

  function makeCanvasTexture(width, height, draw) {
    const cv = document.createElement("canvas");
    cv.width = width;
    cv.height = height;
    if (draw) draw(cv);
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return { cv, tex };
  }

  function standardMat(color, roughness, metalness, extra) {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  }

  function addAmenityBox(parent, w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function addCollider(minX, maxX, minY, maxY, minZ, maxZ) {
    staticPropColliders.push({ minX, maxX, minY, maxY, minZ, maxZ });
  }

  // -- Elevator -----------------------------------------------------------------------------------
  const elevatorDoorsByFloor = {}; // floor -> { left, right, displayCv, displayTex }
  const elevatorClickables = []; // button meshes with userData.elevAction, for the click raycast
  let elevatorDisplayFloor = 0; // 0 = every panel shows its own floor, as before the first ride
  let elevatorDisplayMoving = false;

  function drawElevatorPanelDisplay(cv, floorNum, isMoving) {
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#09131c";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = "#2dd4bf";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, cv.width - 4, cv.height - 4);
    ctx.fillStyle = isMoving ? "#fde68a" : "#5eead4";
    ctx.font = "800 32px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(isMoving ? `${floorNum}F ..` : `${floorNum}F`, cv.width * 0.5, cv.height * 0.5);
  }

  function makeElevatorButtonTex(label, bgHex, fgHex) {
    return makeCanvasTexture(64, 64, (cv) => {
      const ctx = cv.getContext("2d");
      ctx.fillStyle = bgHex;
      ctx.beginPath();
      drawRoundRect(ctx, 4, 4, 56, 56, 12);
      ctx.fill();
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = fgHex;
      ctx.font = "800 24px 'JetBrains Mono', 'Noto Sans KR', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 32, 34);
    }).tex;
  }

  function createElevatorWallPanel(floorNum, displayTex) {
    const panel = new THREE.Group();
    addAmenityBox(panel, 0.40, 0.88, 0.05, standardMat(0x334155, 0.35, 0.72), 0, 0, 0);
    const dispMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.14), new THREE.MeshBasicMaterial({ map: displayTex }));
    dispMesh.position.set(0, 0.31, 0.028);
    panel.add(dispMesh);

    const addButton = (w, x, y, tex, elevAction) => {
      const btn = addAmenityBox(panel, w, 0.11, 0.025, new THREE.MeshBasicMaterial({ map: tex }), x, y, 0.032);
      btn.userData.elevAction = elevAction;
      elevatorClickables.push(btn);
    };
    [[2, 0.08], [1, -0.08]].forEach(([floor, y]) => {
      const active = floor === floorNum;
      const tex = makeElevatorButtonTex(`${floor}F`, active ? "#0d9488" : "#1e293b", active ? "#ffffff" : "#e2e8f0");
      addButton(0.24, 0, y, tex, { type: "floor", floor });
    });
    [["◀▶", "open", -0.095], ["▶◀", "close", 0.095]].forEach(([label, doorOp, x]) => {
      addButton(0.16, x, -0.31, makeElevatorButtonTex(label, "#0f172a", "#5eead4"), { type: "door", doorOp, floor: floorNum });
    });
    return panel;
  }

  function buildElevatorDoors() {
    const doorMat = standardMat(0x475569, 0.34, 0.72);
    const trimMat = standardMat(0x0d9488, 0.42, 0.35);
    const doorZ = 2.12; // the front face at z = 2.05 keeps open doors behind the shaft wall at z = 2.0

    FLOOR_YS.forEach(([floor, y0]) => {
      const grp = new THREE.Group();
      const left = addAmenityBox(grp, 0.96, 2.0, 0.14, doorMat, ELEVATOR_CENTER_X - 1.42, y0 + 1.0, doorZ);
      const right = addAmenityBox(grp, 0.96, 2.0, 0.14, doorMat, ELEVATOR_CENTER_X + 1.42, y0 + 1.0, doorZ);
      addAmenityBox(grp, 2.2, 0.25, 0.22, trimMat, ELEVATOR_CENTER_X, y0 + 2.12, doorZ);

      const display = makeCanvasTexture(128, 64, (cv) => drawElevatorPanelDisplay(cv, floor, false));
      const extPanel = createElevatorWallPanel(floor, display.tex);
      extPanel.position.set(-19.65, y0 + 1.26, 1.94);
      extPanel.rotation.y = Math.PI;
      const intPanel = createElevatorWallPanel(floor, display.tex);
      intPanel.position.set(-20.06, y0 + 1.26, 2.95);
      intPanel.rotation.y = -Math.PI * 0.5;
      grp.add(extPanel, intPanel);

      mainWorldOnlyGroup.add(grp);
      elevatorDoorsByFloor[floor] = { left, right, displayCv: display.cv, displayTex: display.tex };
    });
  }

  function getPlayerFloorNum() {
    if (player.y >= 14.5) return 3; // RF
    if (player.y >= 8.5) return 2;
    return 1;
  }

  function isPlayerNearElevator() {
    if (isPersonalWorld()) return false;
    if (player.z < 0.0 || player.z > 4.6) return false;
    if (player.y >= 2.0 && player.y <= 12.5) return player.x >= -24.0 && player.x <= -18.2;
    return player.y >= 14.5 && player.x >= -19.0 && player.x <= -12.0;
  }

  function setElevatorDoorState(isOpen, floorOpt) {
    const fl = floorOpt || getPlayerFloorNum();
    // The rooftop landing (RF) has no elevator door to open or close.
    if (!elevatorDoorsByFloor[fl]) return;
    dispatch({ type: "elevator/door", floor: fl, isOpen: Boolean(isOpen) });
  }

  function updateElevatorDoors(elevator) {
    if (elevator.busy !== elevatorDisplayMoving) {
      elevatorDisplayMoving = elevator.busy;
      // The panels have no RF label, so a ride to the roof shows the top floor.
      if (elevator.busy) elevatorDisplayFloor = Math.min(2, elevator.targetFloor);
      FLOOR_YS.forEach(([floor]) => {
        const rec = elevatorDoorsByFloor[floor];
        drawElevatorPanelDisplay(rec.displayCv, elevatorDisplayFloor || floor, elevatorDisplayMoving);
        rec.displayTex.needsUpdate = true;
      });
    }
    FLOOR_YS.forEach(([floor]) => {
      const rec = elevatorDoorsByFloor[floor];
      const slide = 0.48 + elevator.openAmt[floor] * 0.94;
      rec.left.position.x = ELEVATOR_CENTER_X - slide;
      rec.right.position.x = ELEVATOR_CENTER_X + slide;
    });
  }

  // -- Exterior sign ------------------------------------------------------------------------------
  function buildBuildingExteriorSign() {
    const { tex } = makeCanvasTexture(768, 128, (cv) => {
      const ctx = cv.getContext("2d");
      const label = "311 공동연구기기동";
      ctx.font = "800 54px 'Noto Sans KR', 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(15, 23, 42, 0.55)";
      ctx.shadowBlur = 6;
      ctx.shadowOffsetX = 2;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = "#475569";
      ctx.fillText(label, cv.width * 0.5 + 2, cv.height * 0.5 + 3);
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(label, cv.width * 0.5, cv.height * 0.5);
    });
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.2),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    mesh.position.set(-11.0, 13.8, 14.06);
    mainWorldOnlyGroup.add(mesh);

    // Rainwater pipes along the seams between stone and wood.
    const pipeGeo = new THREE.CylinderGeometry(0.11, 0.11, 12.2, 8);
    const pipeMat = standardMat(0xf1f5f9, 0.45, 0.15);
    [-17.4, 16.4].forEach((px) => {
      const pipe = new THREE.Mesh(pipeGeo, pipeMat);
      pipe.position.set(px, 8.9, 14.12);
      mainWorldOnlyGroup.add(pipe);
    });
  }

  // -- Room doors, nameplates and signs -----------------------------------------------------------
  const roomDoorPivots = new Map(); // roomId -> { pivot, swing }
  const roomNameplates = new Map(); // roomId -> { cv, tex, sig }
  const roomSignSprites = new Map(); // roomId -> { cv, tex, sig }

  function drawRoomNameplate(cv, roomId, names) {
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    drawRoundRect(ctx, 4, 4, cv.width - 8, cv.height - 8, 10);
    ctx.fill();
    ctx.strokeStyle = names.length ? "#2dd4bf" : "#94a3b8";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "800 30px 'Noto Sans KR', 'JetBrains Mono', sans-serif";
    ctx.fillText(`${roomId}호`, cv.width * 0.5, 30);
    let line = "비어 있음 · C로 배정";
    if (names.length === 1) line = names[0];
    else if (names.length === 2) line = `${names[0]} · ${names[1]}`;
    else if (names.length > 2) line = `${names[0]} 외 ${names.length - 1}명`;
    ctx.fillStyle = names.length ? "#99f6e4" : "#cbd5e1";
    ctx.font = "600 24px 'Noto Sans KR', sans-serif";
    ctx.fillText(line, cv.width * 0.5, 68, cv.width - 24);
  }

  function refreshRoomDoorNameplates() {
    const { roomAssignments } = getState();
    roomNameplates.forEach((rec, roomId) => {
      const names = getRoomOccupantNames(roomAssignments[roomId]);
      const sig = names.join("|");
      if (sig === rec.sig) return;
      rec.sig = sig;
      drawRoomNameplate(rec.cv, roomId, names);
      rec.tex.needsUpdate = true;
    });
  }

  function buildRoomDoors() {
    const doorWoodMat = standardMat(0x8a5a36, 0.65, 0.04);
    const frameMat = standardMat(0x475569, 0.38, 0.58, { envMapIntensity: 1.1 });
    const glassMat = standardMat(0xbfe7fb, 0.1, 0.15, { transparent: true, opacity: 0.58, envMapIntensity: 1.35 });
    const handleMat = standardMat(0xfbbf24, 0.22, 0.88, { envMapIntensity: 1.3 });
    const nameplateGeo = new THREE.PlaneGeometry(0.60, 0.225);

    ROOMS_META.forEach((r) => {
      const isNorth = r.z0 < 0;
      const pivot = new THREE.Group();
      pivot.position.set(r.x0 + 5.0, r.y0, isNorth ? -1.06 : 2.06);
      addAmenityBox(pivot, 0.96, 1.98, 0.08, doorWoodMat, 0.48, 0.99, 0);
      addAmenityBox(pivot, 0.98, 0.06, 0.10, frameMat, 0.48, 1.96, 0);
      addAmenityBox(pivot, 0.40, 0.44, 0.10, glassMat, 0.48, 1.46, 0);
      addAmenityBox(pivot, 0.14, 0.05, 0.16, handleMat, 0.82, 0.96, 0);

      // The nameplate faces the corridor and swings with the door.
      const { cv, tex } = makeCanvasTexture(256, 96);
      const plate = new THREE.Mesh(nameplateGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      plate.position.set(0.44, 1.10, isNorth ? 0.045 : -0.045);
      if (!isNorth) plate.rotation.y = Math.PI;
      pivot.add(plate);
      roomNameplates.set(r.id, { cv, tex, sig: null });

      mainWorldOnlyGroup.add(pivot);
      roomDoorPivots.set(r.id, { pivot, swing: isNorth ? ROOM_DOOR_SWING : -ROOM_DOOR_SWING });
    });
  }

  function updateRoomDoors(roomDoors) {
    for (let i = 0; i < roomDoors.length; i++) {
      const rec = roomDoorPivots.get(roomDoors[i].roomId);
      if (rec) rec.pivot.rotation.y = rec.swing * roomDoors[i].openAmt;
    }
  }

  // The door the player most likely means: close by, with those in front preferred.
  function findNearestDoor() {
    if (isPersonalWorld()) return null;
    const { roomDoors } = getState();
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < roomDoors.length; i++) {
      const d = roomDoors[i];
      const dx = d.cx - player.x;
      const dy = d.minY - player.y;
      const dz = d.cz - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.6 || Math.abs(dy) > 2.0) continue;
      const dot = dist > 0.05 ? (dx * fx + dz * fz) / dist : 1;
      const score = dist - dot * 0.7;
      if (score < bestScore) {
        bestScore = score;
        best = d;
      }
    }
    return best;
  }

  function drawRoomSignCanvas(cv, text, status) {
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "rgba(15, 29, 36, 0.90)";
    ctx.beginPath();
    drawRoundRect(ctx, 12, 8, cv.width - 24, cv.height - 16, 16);
    ctx.fill();
    ctx.strokeStyle = status === "mine" ? "#2dd4bf" : status === "taken" ? "#f43f5e" : "#94a3b8";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = status === "mine" ? "#99f6e4" : status === "taken" ? "#fecdd3" : "#f8fafc";
    ctx.font = "700 32px 'Noto Sans KR', 'JetBrains Mono', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cv.width * 0.5, cv.height * 0.5 + 1);
  }

  function buildRoomSigns() {
    const signGeo = new THREE.PlaneGeometry(2.35, 0.39);
    ROOMS_META.forEach((r) => {
      const { cv, tex } = makeCanvasTexture(512, 84);
      const sign = new THREE.Mesh(signGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      sign.position.set(r.x0 + 5.5, r.y0 + 2.48, r.doorZ);
      sign.rotation.y = r.z0 < 0 ? 0 : Math.PI;
      mainWorldOnlyGroup.add(sign);
      roomSignSprites.set(r.id, { cv, tex, sig: null });
    });
  }

  // Call after every change of room assignments or of the signed-in account.
  function refreshRoomSigns() {
    const { roomAssignments } = getState();
    ROOMS_META.forEach((r) => {
      const rec = roomSignSprites.get(r.id);
      const info = roomAssignments[r.id] || { owner: "", ownerKey: "" };
      const status = !info.ownerKey ? "empty" : isMyOwnerKey(info.ownerKey) ? "mine" : "taken";
      const label = info.owner ? `${r.label} · ${info.owner}` : `${r.label} · 빈 방`;
      const sig = `${status}|${label}`;
      if (sig === rec.sig) return;
      rec.sig = sig;
      drawRoomSignCanvas(rec.cv, label, status);
      rec.tex.needsUpdate = true;
    });
    refreshRoomDoorNameplates();
    refreshLobbyDirectoryBoard();
  }

  // -- Lobby directory board ----------------------------------------------------------------------
  let lobbyBoard = null;

  function drawLobbyDirectoryBoard(cv) {
    const { roomAssignments } = getState();
    const ctx = cv.getContext("2d");
    const W = cv.width;
    const H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    drawRoundRect(ctx, 6, 6, W - 12, H - 12, 22);
    ctx.fill();
    ctx.strokeStyle = "#5eead4";
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "800 46px 'Noto Sans KR', sans-serif";
    ctx.fillText("311 공동연구기기동 · 층별 안내", 44, 62);
    ctx.textAlign = "right";
    ctx.fillStyle = "#86efac";
    ctx.font = "700 30px 'Noto Sans KR', sans-serif";
    ctx.fillText(multiplayerConnected ? `현재 접속 ${onlinePlayerCount}명` : "접속 정보 연결 중", W - 44, 62);

    const floors = [
      ["RF", "RF 옥상 테라스"],
      ["2F", "2F 라운지 · 서버코너 · 연구실 201-204"],
      ["1F", "1F 로비 · 연구실 101-104"]
    ];
    floors.forEach(([tag, text], i) => {
      const y = 140 + i * 54;
      ctx.fillStyle = "#0f766e";
      ctx.beginPath();
      drawRoundRect(ctx, 44, y - 21, 70, 42, 10);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 26px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(tag, 79, y + 1);
      ctx.textAlign = "left";
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 30px 'Noto Sans KR', sans-serif";
      ctx.fillText(text, 132, y + 1);
    });

    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 26px 'Noto Sans KR', sans-serif";
    ctx.fillText("연구실 배정 현황", 44, 324);
    ROOMS_META.forEach((r, i) => {
      const x = 44 + (r.floor === 1 ? 0 : 1) * ((W - 88) / 2);
      const y = 370 + (i % 4) * 44;
      const names = getRoomOccupantNames(roomAssignments[r.id]);
      let who = "비어 있음";
      if (names.length === 1) who = names[0];
      else if (names.length > 1) who = `${names[0]} 외 ${names.length - 1}명`;
      ctx.fillStyle = names.length ? "#5eead4" : "#64748b";
      ctx.font = "800 26px 'JetBrains Mono', monospace";
      ctx.fillText(r.id, x, y);
      ctx.fillStyle = names.length ? "#f1f5f9" : "#94a3b8";
      ctx.font = "600 26px 'Noto Sans KR', sans-serif";
      ctx.fillText(who, x + 76, y, (W - 88) / 2 - 96);
    });

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 24px 'Noto Sans KR', sans-serif";
    ctx.fillText("실제 연구실: 311동 410B · PI 교수실: 508동 101호", 44, H - 40);
  }

  function getLobbyDirectorySig() {
    const { roomAssignments } = getState();
    const rooms = ROOMS_META.map((r) => getRoomOccupantNames(roomAssignments[r.id]).join(",")).join("|");
    return `${multiplayerConnected ? onlinePlayerCount : -1}#${rooms}`;
  }

  function refreshLobbyDirectoryBoard() {
    if (!lobbyBoard) return;
    const sig = getLobbyDirectorySig();
    if (sig === lobbyBoard.sig) return;
    lobbyBoard.sig = sig;
    drawLobbyDirectoryBoard(lobbyBoard.cv);
    lobbyBoard.tex.needsUpdate = true;
  }

  function setOnlineStatus({ connected, count }) {
    multiplayerConnected = Boolean(connected);
    onlinePlayerCount = count;
    refreshLobbyDirectoryBoard();
  }

  function buildLobbyDirectoryBoard() {
    // West wall of the 1F lobby (inner face x = -2), between the corridor and the south doors.
    const { cv, tex } = makeCanvasTexture(1024, 640);
    addAmenityBox(mainWorldOnlyGroup, 0.06, 1.62, 2.54, standardMat(0x334155, 0.5, 0.4), -1.97, 4.75, 7.6);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.set(-1.935, 4.75, 7.6);
    face.rotation.y = Math.PI * 0.5;
    mainWorldOnlyGroup.add(face);
    lobbyBoard = { cv, tex, sig: "" };
  }

  // -- Smoking pavilion, parked cars and park benches ---------------------------------------------
  let pavilionAshtrayButts = [];

  function createCampusParkedCar(colorHex) {
    const grp = new THREE.Group();
    const paintMat = standardMat(colorHex, 0.28, 0.62);
    const glassMat = standardMat(0x0f172a, 0.14, 0.45);
    const tireMat = standardMat(0x111827, 0.85, 0.1);
    const rimMat = standardMat(0xcbd5e1, 0.3, 0.8);
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

    addAmenityBox(grp, 3.9, 0.68, 1.82, paintMat, 0, 0.62, 0);
    addAmenityBox(grp, 2.05, 0.58, 1.62, paintMat, 0.15, 1.22, 0);
    addAmenityBox(grp, 2.10, 0.44, 1.54, glassMat, 0.15, 1.22, 0);
    addAmenityBox(grp, 1.78, 0.42, 1.65, glassMat, 0.15, 1.22, 0);
    [-0.58, 0.58].forEach((z) => {
      addAmenityBox(grp, 0.06, 0.16, 0.34, headMat, -1.95, 0.68, z);
      addAmenityBox(grp, 0.06, 0.16, 0.38, tailMat, 1.95, 0.70, z);
    });

    const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12);
    tireGeo.rotateX(Math.PI * 0.5);
    const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.26, 10);
    rimGeo.rotateX(Math.PI * 0.5);
    [[-1.22, -0.86], [-1.22, 0.86], [1.22, -0.86], [1.22, 0.86]].forEach(([wx, wz]) => {
      const tire = new THREE.Mesh(tireGeo, tireMat);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      tire.position.set(wx, 0.34, wz);
      rim.position.copy(tire.position);
      grp.add(tire, rim);
    });
    return grp;
  }

  function buildWorldProps() {
    const pav = props.createSmokingPavilion(-23.6, 3.0, 12.6);
    mainWorldOnlyGroup.add(pav.group);
    pavilionVendingSpot = pav.vendingSpot;
    pavilionAshtrayButts = pav.ashtrayButts;
    staticPropColliders.push(...pav.colliders);
    staticSeats.push(...pav.seats);
    propLights.push(...pav.lights);

    // Four of the six stalls east of the building are taken.
    [
      { z: -10.0, color: 0x334155 },
      { z: -6.0, color: 0xe2e8f0 },
      { z: 2.0, color: 0x0f766e },
      { z: 10.0, color: 0x7f1d1d }
    ].forEach(({ z, color }) => {
      const x = 35.8;
      const car = createCampusParkedCar(color);
      car.position.set(x, 3.0, z);
      mainWorldOnlyGroup.add(car);
      addCollider(x - 2.0, x + 2.0, 3.0, 4.6, z - 0.96, z + 0.96);
    });

    [
      { x: -36.5, z: -7.5, rotY: 0, label: "서쪽 분수공원 벤치" },
      { x: -36.5, z: 7.5, rotY: Math.PI, label: "서쪽 분수공원 벤치" },
      { x: -41.5, z: 0.0, rotY: Math.PI * 0.5, label: "서쪽 분수공원 벤치" },
      { x: -31.5, z: 0.0, rotY: -Math.PI * 0.5, label: "서쪽 분수공원 벤치" },
      { x: -4.2, z: 33.0, rotY: Math.PI * 0.5, label: "남쪽 정원 벤치" },
      { x: 3.2, z: 33.0, rotY: -Math.PI * 0.5, label: "남쪽 정원 벤치" },
      { x: -5.5, z: -28.0, rotY: Math.PI * 0.5, label: "북쪽 쉼터 벤치" },
      { x: 4.5, z: -28.0, rotY: -Math.PI * 0.5, label: "북쪽 쉼터 벤치" }
    ].forEach((b) => {
      placeCatalogProp("park_bench", b.x, 3.0, b.z, b.rotY);
      const c = Math.abs(Math.cos(b.rotY));
      const s = Math.abs(Math.sin(b.rotY));
      const hx = 0.84 * c + 0.28 * s;
      const hz = 0.84 * s + 0.28 * c;
      addCollider(b.x - hx, b.x + hx, 3.0, 3.55, b.z - hz, b.z + hz);
      staticSeats.push({ x: b.x, y: 3.48, z: b.z, yaw: b.rotY, label: b.label, isStatic: true, isSmokingSeat: false });
    });
  }

  function placeCatalogProp(typeId, x, y, z, rotY) {
    const { group } = props.createCatalogProp(typeId);
    group.position.set(x, y, z);
    group.rotation.y = rotY;
    mainWorldOnlyGroup.add(group);
  }

  // -- Walkway, lounge and server corner ----------------------------------------------------------
  function buildCoveredWalkway() {
    // From the west entrance canopy south along the strip between the stairwell wall (x >= -26)
    // and the park edge, ending at the pavilion's north eave. 3 m of headroom above y = 3.
    const pillarMat = standardMat(0x94a3b8, 0.55, 0.35);
    const roofMat = standardMat(0x475569, 0.6, 0.25);
    const trimMat = standardMat(0x0f766e, 0.5, 0.2);
    const grp = new THREE.Group();
    const z0 = 1.0;
    const z1 = 8.4;
    const xW = -28.9;
    const xE = -26.25;
    const roofW = xW - 0.25;
    const roofE = xE + 0.17;
    addAmenityBox(grp, roofE - roofW, 0.14, z1 - z0, roofMat, (roofW + roofE) * 0.5, 6.07, (z0 + z1) * 0.5);
    addAmenityBox(grp, 0.08, 0.2, z1 - z0, trimMat, roofW, 6.0, (z0 + z1) * 0.5);
    addAmenityBox(grp, 0.08, 0.2, z1 - z0, trimMat, roofE - 0.04, 6.0, (z0 + z1) * 0.5);
    [2.4, 5.0, 7.6].forEach((pz) => {
      [xW, xE].forEach((px) => {
        addAmenityBox(grp, 0.16, 3.0, 0.16, pillarMat, px, 4.5, pz);
        addCollider(px - 0.1, px + 0.1, 3.0, 6.0, pz - 0.1, pz + 0.1);
      });
    });
    mainWorldOnlyGroup.add(grp);
  }

  function buildLoungeTwoF() {
    // 2F south hall (x -2..2, z 4..12, floor y = 9). The corridor opening at z 2..3 stays clear.
    const y0 = 9.0;
    placeCatalogProp("sofa", -1.56, y0, 7.0, Math.PI * 0.5);
    addCollider(-1.96, -1.16, y0, y0 + 0.46, 6.16, 7.84);
    [6.64, 7.36].forEach((sz) => {
      staticSeats.push({ x: -1.52, y: y0 + 0.46, z: sz, yaw: -Math.PI * 0.5, label: "2F 라운지 소파", isStatic: true, isSmokingSeat: false });
    });
    placeCatalogProp("glow_aquarium", 1.68, y0, 6.4, -Math.PI * 0.5);
    addCollider(1.38, 1.98, y0, y0 + 1.5, 5.64, 7.16);
    labLoungeSpots.push({ x: 1.0, y: y0, z: 6.4, kind: "aquarium", label: "어항 물멍 힐링 (F)" });
    placeCatalogProp("espresso_machine", 1.68, y0, 9.6, -Math.PI * 0.5);
    addCollider(1.38, 1.98, y0, y0 + 1.28, 9.2, 10.0);
    labLoungeSpots.push({ x: 1.0, y: y0, z: 9.6, kind: "espresso", label: "에스프레소 추출 (F)" });

    const topMat = standardMat(0x6b4f3a, 0.55, 0.05);
    const legMat = standardMat(0x334155, 0.5, 0.5);
    const table = new THREE.Group();
    addAmenityBox(table, 0.56, 0.05, 1.0, topMat, 0, 0.40, 0);
    [[-0.22, -0.42], [-0.22, 0.42], [0.22, -0.42], [0.22, 0.42]].forEach(([lx, lz]) => {
      addAmenityBox(table, 0.05, 0.38, 0.05, legMat, lx, 0.19, lz);
    });
    table.position.set(-0.45, y0, 7.0);
    mainWorldOnlyGroup.add(table);
    addCollider(-0.73, -0.17, y0, y0 + 0.43, 6.5, 7.5);
  }

  const serverRackLedMats = [];
  function buildServerCornerTwoF() {
    // 2F north hall (x -2..2, z -11..-4, floor y = 9), racks against the west wall.
    const y0 = 9.0;
    const rackMat = standardMat(0x1e293b, 0.45, 0.6);
    const faceMat = standardMat(0x0f172a, 0.35, 0.5);
    const tealLed = new THREE.MeshStandardMaterial({ color: 0x14b8a6, emissive: 0x2dd4bf, emissiveIntensity: 1.0 });
    const greenLed = new THREE.MeshStandardMaterial({ color: 0x15803d, emissive: 0x22c55e, emissiveIntensity: 1.0 });
    serverRackLedMats.push(tealLed, greenLed);
    [-9.45, -8.7].forEach((rz, ri) => {
      const rack = new THREE.Group();
      addAmenityBox(rack, 0.9, 2.0, 0.7, rackMat, 0, 1.0, 0);
      addAmenityBox(rack, 0.02, 1.84, 0.62, faceMat, 0.46, 1.0, 0);
      for (let u = 0; u < 7; u++) {
        const ly = 0.32 + u * 0.24;
        addAmenityBox(rack, 0.02, 0.035, 0.06, (u + ri) % 2 === 0 ? tealLed : greenLed, 0.475, ly, -0.22);
        addAmenityBox(rack, 0.02, 0.035, 0.06, (u + ri) % 3 === 0 ? greenLed : tealLed, 0.475, ly, -0.12);
      }
      rack.position.set(-1.53, y0, rz);
      mainWorldOnlyGroup.add(rack);
      addCollider(-1.98, -1.08, y0, y0 + 2.0, rz - 0.35, rz + 0.35);
    });

    const { tex } = makeCanvasTexture(512, 112, (cv) => {
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      drawRoundRect(ctx, 4, 4, cv.width - 8, cv.height - 8, 14);
      ctx.fill();
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#99f6e4";
      ctx.font = "800 54px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("DI-LAB HPC", cv.width * 0.5, cv.height * 0.5 + 2);
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.31), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    plate.position.set(-1.94, y0 + 2.45, -9.07);
    plate.rotation.y = Math.PI * 0.5;
    mainWorldOnlyGroup.add(plate);
  }

  function updateServerRackLeds(nowMs) {
    serverRackLedMats[0].emissiveIntensity = 0.45 + (Math.sin(nowMs * 0.011) > 0.2 ? 1.1 : 0);
    serverRackLedMats[1].emissiveIntensity = 0.45 + (Math.sin(nowMs * 0.007 + 1.7) > -0.1 ? 1.1 : 0);
  }

  // -- Schedule boards and the shared ashtray -----------------------------------------------------
  const scheduleBoards = [];
  let labSchedule = { status: "locked", events: [] }; // status: locked | loading | ready
  let ashtrayCount = 0;

  function drawScheduleBoardCanvas(board) {
    const { cv } = board;
    const ctx = cv.getContext("2d");
    const W = cv.width;
    const H = cv.height;
    const isSeminar = board.variant === "seminar";
    const write = (text, x, y, color, font, maxWidth) => {
      ctx.fillStyle = color;
      ctx.font = font;
      ctx.fillText(text, x, y, maxWidth);
    };
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = isSeminar ? "#0f172a" : "#1e293b";
    ctx.beginPath();
    drawRoundRect(ctx, 6, 6, W - 12, H - 12, 22);
    ctx.fill();
    ctx.strokeStyle = isSeminar ? "#38bdf8" : "#2dd4bf";
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    write(board.title, 44, 62, "#f1f5f9", "800 42px 'Noto Sans KR', sans-serif");
    ctx.textAlign = "right";
    write(`DI-LAB · ${getKstDateString(0)}`, W - 44, 62, "#5eead4", "700 24px 'JetBrains Mono', monospace");
    ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(44, 102);
    ctx.lineTo(W - 44, 102);
    ctx.stroke();

    ctx.textAlign = "left";
    if (labSchedule.status === "locked") {
      write("연구실 멤버 전용 일정 게시판", 44, 210, "#cbd5e1", "700 32px 'Noto Sans KR', sans-serif");
      write("연구실 GitHub 계정으로 로그인하면 이번 주 랩미팅과", 44, 270, "#94a3b8", "500 26px 'Noto Sans KR', sans-serif");
      write("발표자 일정을 확인할 수 있습니다.", 44, 312, "#94a3b8", "500 26px 'Noto Sans KR', sans-serif");
    } else if (labSchedule.status === "loading") {
      write("연구실 일정을 불러오는 중...", 44, 240, "#94a3b8", "600 30px 'Noto Sans KR', sans-serif");
    } else if (labSchedule.events.length === 0) {
      write("향후 2주간 예정된 연구실 일정이 없습니다.", 44, 240, "#cbd5e1", "600 30px 'Noto Sans KR', sans-serif");
    } else {
      labSchedule.events.slice(0, 5).forEach((ev, idx) => {
        const y = 152 + idx * 84;
        ctx.fillStyle = ev.category === "meeting" ? "#0f766e" : "#334155";
        ctx.beginPath();
        drawRoundRect(ctx, 44, y - 24, 176, 48, 10);
        ctx.fill();
        const dateLabel = ev.date.slice(5);
        ctx.textAlign = "center";
        write(ev.time ? `${dateLabel} ${ev.time.slice(0, 5)}` : dateLabel, 132, y + 1, "#f8fafc", "700 24px 'JetBrains Mono', monospace");
        ctx.textAlign = "left";
        write(ev.title, 238, y - 8, "#f8fafc", "700 28px 'Noto Sans KR', sans-serif", W - 284);
        if (Array.isArray(ev.presenters) && ev.presenters.length > 0) {
          write(`발표: ${ev.presenters.join(", ")}`, 238, y + 24, "#5eead4", "600 22px 'Noto Sans KR', sans-serif", W - 284);
        } else if (ev.location) {
          write(ev.location, 238, y + 24, "#94a3b8", "500 21px 'Noto Sans KR', sans-serif", W - 284);
        }
      });
    }

    const footer = isSeminar
      ? "2F 세미나 홀 · 연구실 캘린더 자동 연동 · F키로 전체 일정 보기"
      : `오늘 흡연장 공용 재떨이: ${ashtrayCount}개비 (자정 KST 초기화) · F키로 자세히 보기`;
    write(footer, 44, H - 36, "#94a3b8", "600 22px 'Noto Sans KR', sans-serif", W - 88);
    board.tex.needsUpdate = true;
  }

  function refreshScheduleBoards() {
    scheduleBoards.forEach(drawScheduleBoardCanvas);
  }

  // Calendar events come from the net layer; without a member login the boards stay locked.
  function setLabSchedule(next) {
    labSchedule = { status: next.status, events: next.events || [] };
    refreshScheduleBoards();
  }

  // Shows one butt in the pavilion ashtray per cigarette finished today (KST).
  function applyAshtrayState(next) {
    if (!next || typeof next !== "object") return;
    const isToday = !next.date || String(next.date) === getKstDateString(0);
    ashtrayCount = isToday ? Math.max(0, Number.parseInt(next.count, 10) || 0) : 0;
    pavilionAshtrayButts.forEach((butt, i) => {
      butt.visible = i < ashtrayCount;
    });
    refreshScheduleBoards();
  }

  function addScheduleBoard(title, variant, spot) {
    const { cv, tex } = makeCanvasTexture(1024, 640);
    const board = { cv, tex, title, variant };
    scheduleBoards.push(board);
    scheduleBoardSpots.push({ ...spot, title, variant });
    drawScheduleBoardCanvas(board);
    return tex;
  }

  function buildSmokingScheduleBoard() {
    // Hangs above the vending machine (y 5.12..6.18), clear of the walkway and visible from all seats.
    const tex = addScheduleBoard("흡연장 랩 일정 게시판", "pavilion", { x: -23.6, y: 3.0, z: 11.4 });
    const grp = new THREE.Group();
    const strutMat = standardMat(0x475569, 0.55, 0.45);
    addAmenityBox(grp, 0.05, 0.72, 0.05, strutMat, -0.78, 0.88, 0);
    addAmenityBox(grp, 0.05, 0.72, 0.05, strutMat, 0.78, 0.88, 0);
    addAmenityBox(grp, 1.88, 1.18, 0.07, standardMat(0x334155, 0.52, 0.35), 0, 0, 0);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 1.06), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.set(0, 0, 0.04);
    grp.add(face);
    grp.position.set(-23.6, 5.65, 10.12);
    mainWorldOnlyGroup.add(grp);
  }

  function buildSeminarScreenTwoF() {
    // East wall of the 2F north hall (inner face x = 2), opposite the server racks.
    const tex = addScheduleBoard("2F 세미나실 · 주간 일정", "seminar", { x: 1.2, y: 9.0, z: -7.8 });
    addAmenityBox(mainWorldOnlyGroup, 0.06, 1.54, 2.54, standardMat(0x1e293b, 0.45, 0.45), 1.97, 10.8, -7.8);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 1.42), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.set(1.935, 10.8, -7.8);
    face.rotation.y = -Math.PI * 0.5;
    mainWorldOnlyGroup.add(face);
  }

  // -- Guestbook podiums --------------------------------------------------------------------------
  function createGuestbookPodiumMesh() {
    const grp = new THREE.Group();
    const baseMat = standardMat(0x334155, 0.5, 0.35);
    addAmenityBox(grp, 0.54, 0.06, 0.46, baseMat, 0, 0.03, 0);
    addAmenityBox(grp, 0.14, 0.96, 0.14, baseMat, 0, 0.51, 0);
    [
      addAmenityBox(grp, 0.58, 0.05, 0.44, standardMat(0x6b4f3a, 0.62, 0.05), 0, 1.02, 0.02),
      addAmenityBox(grp, 0.42, 0.04, 0.30, standardMat(0xf8fafc, 0.85, 0.0), 0, 1.06, 0.03),
      addAmenityBox(grp, 0.03, 0.045, 0.30, standardMat(0x0f766e, 0.5, 0.2), 0, 1.065, 0.03)
    ].forEach((part) => {
      part.rotation.x = 0.22;
    });
    const tag = core.makeBillboardSprite("방명록 (F)", { worldHeight: 0.26, border: "#2dd4bf" });
    tag.position.set(0, 1.48, 0);
    grp.add(tag);
    return grp;
  }

  function buildGuestbookPodiums() {
    const main = MAIN_GUESTBOOK_SPOT;
    const mainPodium = createGuestbookPodiumMesh();
    mainPodium.position.set(main.x, main.y, main.z);
    mainPodium.rotation.y = -Math.PI * 0.5;
    mainWorldOnlyGroup.add(mainPodium);
    addCollider(main.x - 0.32, main.x + 0.32, 3.0, 4.15, main.z - 0.32, main.z + 0.32);

    const personal = PERSONAL_GUESTBOOK_SPOT;
    const personalPodium = createGuestbookPodiumMesh();
    personalPodium.position.set(personal.x, personal.y, personal.z);
    personalPodium.rotation.y = -Math.PI * 0.25;
    personalWorldOnlyGroup.add(personalPodium);
  }

  // -- Paper posters ------------------------------------------------------------------------------
  function getRecentLabPublications(limit) {
    const pubs = window.LAB_DATA && Array.isArray(window.LAB_DATA.publications) ? window.LAB_DATA.publications : [];
    return pubs.slice(0, limit || 6);
  }

  function drawResearchPosterCanvas(cv, pub, isLatest) {
    const ctx = cv.getContext("2d");
    ctx.fillStyle = isLatest ? "#0f2429" : "#1e293b";
    ctx.beginPath();
    drawRoundRect(ctx, 6, 6, cv.width - 12, cv.height - 12, 20);
    ctx.fill();
    ctx.strokeStyle = isLatest ? "#2dd4bf" : "#475569";
    ctx.lineWidth = isLatest ? 8 : 5;
    ctx.stroke();

    ctx.fillStyle = isLatest ? "#0f766e" : "#334155";
    ctx.beginPath();
    drawRoundRect(ctx, 24, 24, cv.width - 48, 74, 12);
    ctx.fill();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 24px 'JetBrains Mono', monospace";
    ctx.fillText(isLatest ? `NEW PAPER #${pub.num || ""}` : `DI-LAB PAPER #${pub.num || ""}`, 42, 61);
    ctx.textAlign = "right";
    ctx.fillStyle = "#99f6e4";
    ctx.font = "700 22px 'JetBrains Mono', monospace";
    ctx.fillText(String(pub.year || ""), cv.width - 42, 61);

    ctx.textAlign = "left";
    const writeLines = (text, color, font, y, lineHeight, maxLines) => {
      ctx.fillStyle = color;
      ctx.font = font;
      wrapCanvasLines(ctx, text, cv.width - 64, maxLines).forEach((ln, i) => ctx.fillText(ln, 32, y + i * lineHeight));
    };
    const journal = `${pub.journal || "Journal"}${pub.status ? ` · ${pub.status}` : ""}`;
    writeLines(journal, isLatest ? "#5eead4" : "#93c5fd", "700 23px 'Inter', 'Noto Sans KR', sans-serif", 134, 30, 2);
    writeLines(pub.title, "#f8fafc", "700 28px 'Inter', 'Noto Sans KR', sans-serif", 224, 40, 6);
    writeLines(pub.authors, "#cbd5e1", "500 20px 'Inter', 'Noto Sans KR', sans-serif", 496, 28, 4);

    ctx.fillStyle = isLatest ? "#86efac" : "#94a3b8";
    ctx.font = "600 18px 'Noto Sans KR', sans-serif";
    ctx.fillText(isLatest ? "최신 연구 성과 축하! · F키로 전문 보기" : "1F 논문 포스터 복도 · F키로 자세히 보기", 32, cv.height - 34);
  }

  let posterHallBuilt = false;
  let posterHallHooked = false;
  function buildPosterHallOneF() {
    if (posterHallBuilt || disposed) return;
    const pubs = getRecentLabPublications(6);
    if (pubs.length === 0) {
      // The site content may still be loading; try once more when it is ready.
      const content = window.DILabContent;
      if (!posterHallHooked && content && content.ready) {
        posterHallHooked = true;
        content.ready.then(buildPosterHallOneF).catch((err) => {
          console.warn("[YHIH] No publications for the poster hall", err);
        });
      }
      return;
    }
    posterHallBuilt = true;
    // The newest paper hangs in the 1F lobby (east wall, x = 2.0), the others along the 1F corridor.
    const slots = [
      { x: 1.96, y: 4.75, z: 5.6, rotY: -Math.PI * 0.5, spotX: 1.15, spotZ: 5.6, latest: true },
      { x: -5.0, y: 4.65, z: -0.96, rotY: 0, spotX: -5.0, spotZ: -0.1, latest: false },
      { x: 4.5, y: 4.65, z: -0.96, rotY: 0, spotX: 4.5, spotZ: -0.1, latest: false },
      { x: -5.0, y: 4.65, z: 1.96, rotY: Math.PI, spotX: -5.0, spotZ: 1.1, latest: false },
      { x: 4.5, y: 4.65, z: 1.96, rotY: Math.PI, spotX: 4.5, spotZ: 1.1, latest: false },
      { x: 15.0, y: 4.65, z: -0.96, rotY: 0, spotX: 15.0, spotZ: -0.1, latest: false }
    ];
    const frameMat = standardMat(0x334155, 0.48, 0.35);
    const latestFrameMat = standardMat(0x0f766e, 0.42, 0.3);
    pubs.forEach((pub, idx) => {
      const slot = slots[idx];
      const { tex } = makeCanvasTexture(512, 680, (cv) => drawResearchPosterCanvas(cv, pub, slot.latest));
      const grp = new THREE.Group();
      addAmenityBox(grp, 1.18, 1.54, 0.04, slot.latest ? latestFrameMat : frameMat, 0, 0, -0.02);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.10, 1.46), new THREE.MeshBasicMaterial({ map: tex }));
      face.position.z = 0.005;
      grp.add(face);
      grp.position.set(slot.x, slot.y, slot.z);
      grp.rotation.y = slot.rotY;
      applyPropShadowFlags(grp);
      mainWorldOnlyGroup.add(grp);
      // The reader stands at spotX/spotZ in front of the wall but has to face the poster itself.
      posterSpots.push({ x: slot.spotX, y: 3.0, z: slot.spotZ, faceX: slot.x, faceZ: slot.z, pub, isLatest: slot.latest });
    });
  }

  function buildLabAmenities() {
    buildLobbyDirectoryBoard();
    buildCoveredWalkway();
    buildLoungeTwoF();
    buildServerCornerTwoF();
    buildSmokingScheduleBoard();
    buildSeminarScreenTwoF();
    buildGuestbookPodiums();
    buildPosterHallOneF();
  }

  // -- Portal gate --------------------------------------------------------------------------------
  let portalGateGroup = null;
  let portalEnergyMat = null;
  let portalLabelSprite = null;

  function buildPortalGateMesh() {
    const grp = new THREE.Group();
    const frameMat = core.createPbrMaterial("dark_steel", { color: 0x1e293b, unique: true });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x14b8a6, emissiveIntensity: 0.9, roughness: 0.2 });
    addAmenityBox(grp, 0.45, 3.6, 0.55, frameMat, -1.35, 1.8, 0);
    addAmenityBox(grp, 0.45, 3.6, 0.55, frameMat, 1.35, 1.8, 0);
    addAmenityBox(grp, 3.25, 0.45, 0.62, frameMat, 0, 3.65, 0);
    addAmenityBox(grp, 3.35, 0.16, 0.85, trimMat, 0, 0.08, 0);

    const { tex } = makeCanvasTexture(128, 128, (cv) => {
      const ctx = cv.getContext("2d");
      const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
      g.addColorStop(0.0, "rgba(224, 242, 254, 0.95)");
      g.addColorStop(0.35, "rgba(45, 212, 191, 0.78)");
      g.addColorStop(0.75, "rgba(79, 70, 229, 0.52)");
      g.addColorStop(1.0, "rgba(15, 23, 42, 0.12)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    });
    portalEnergyMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const energySheet = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.25), portalEnergyMat);
    energySheet.position.set(0, 1.82, 0);
    portalLabelSprite = core.makeBillboardSprite("", { border: "#2dd4bf", worldHeight: 0.44 });
    portalLabelSprite.position.set(0, 4.35, 0);
    grp.add(energySheet, portalLabelSprite);
    portalGateGroup = grp;
    scene.add(grp);
  }

  function getActivePortalPos() {
    return isPersonalWorld() ? HOME_PORTAL_POS : MAIN_PORTAL_POS;
  }

  function getActiveGuestbookSpot() {
    return isPersonalWorld() ? PERSONAL_GUESTBOOK_SPOT : MAIN_GUESTBOOK_SPOT;
  }

  // Moves the shared portal gate to its place in the given world.
  function syncPortalGatePosition(worldId) {
    const isPersonal = isPersonalWorldId(worldId);
    const pos = isPersonal ? HOME_PORTAL_POS : MAIN_PORTAL_POS;
    portalGateGroup.position.set(pos.x, pos.y, pos.z);
    portalLabelSprite.userData.setLabel(isPersonal ? "🌀 311 메인 · 다른 월드 포탈 (F)" : "🌀 개인 월드 포탈 (F)");
  }

  // Call once per frame.
  function update(nowMs) {
    portalEnergyMat.opacity = 0.72 + Math.sin(nowMs * 0.004) * 0.14;
    if (!mainWorldOnlyGroup.visible) return;
    const { elevator, roomDoors } = getState();
    updateElevatorDoors(elevator);
    updateRoomDoors(roomDoors);
    updateServerRackLeds(nowMs);
  }

  buildRoomSigns();
  buildRoomDoors();
  buildElevatorDoors();
  buildBuildingExteriorSign();
  buildWorldProps();
  buildLabAmenities();
  applyPropShadowFlags(mainWorldOnlyGroup);
  buildPortalGateMesh();
  syncPortalGatePosition(mainWorldOnlyGroup.visible ? "main" : "home-");

  sceneKit.onDispose(() => {
    disposed = true;
    [mainWorldOnlyGroup, personalWorldOnlyGroup, portalGateGroup].forEach(disposeObject3D);
  });

  return {
    staticPropColliders,
    staticSeats,
    propLights,
    elevatorClickables,
    labLoungeSpots,
    scheduleBoardSpots,
    posterSpots,
    getPavilionVendingSpot: () => pavilionVendingSpot,
    getActivePortalPos,
    getActiveGuestbookSpot,
    syncPortalGatePosition,
    getPlayerFloorNum,
    isPlayerNearElevator,
    setElevatorDoorState,
    findNearestDoor,
    refreshRoomSigns,
    refreshLobbyDirectoryBoard,
    setOnlineStatus,
    setLabSchedule,
    applyAshtrayState,
    update
  };
}

export { createCampus, getKstDateString };
