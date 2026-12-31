// Your Home Is Here — the game state and every rule that changes it.
//
// createYhihState returns one plain, structuredClone-able record. dispatch(state, action) updates
// that record in place and returns { state, effects }. Effects describe work for other layers:
//   toast { text }              sfx { kind }                pose {}  (send the player's pose now)
//   chunkDirty { keys | all }   save { scope }              playerEvent { event }
//   net { payload, onRefused?, refusedText?, savedText? }
//   worldChanged { worldId }    clearSave { worldId }
// When the server refuses a net effect with a 4xx, the net layer dispatches its `onRefused` action
// and shows the server's reason, or refusedText without one. savedText is shown on success.
//
// Nothing here reads a clock or a random source: actions carry `nowMs` and new prop ids.

import {
  BLOCK_ID_SET,
  BLOCK_MAP,
  ELEVATOR_CLOSE_SEC,
  ELEVATOR_OPEN_SEC,
  FIRST_BLOCK_SLOT,
  FIXED_DT,
  GUEST_BLOCK_TTL_MS,
  HOTBAR_BLOCKS,
  HP_REGEN_SEC,
  MAX_PLAYER_HP,
  SEAT_BODY_DROP,
  UNDO_LIMIT,
  VEHICLES,
  VEHICLE_MAP
} from "../data/constants.js";
import {
  ROOMS_META,
  getWorldBounds,
  isPersonalWorldId,
  mergeWorldMeta,
  normalizeVisitorAccess,
  sanitizeWorldId
} from "../data/world-layout.js";
import {
  createElevator,
  createRoomDoors,
  createWorld,
  getChunksTouchedBy,
  getWorldQuery,
  kOf,
  loadDiff,
  parseKey
} from "./world-data.js";
import {
  canEditAt,
  canEditPropAt,
  canMutateProp,
  canSyncPropEdits,
  getOwnerKey,
  isAdminIdentity,
  isPersonalWorld
} from "./permissions.js";
import {
  applyKnockback,
  blockOverlapsPlayer,
  createPlayer,
  isBuffActive,
  isJumpPressed,
  propOverlapsPlayer,
  respawnPlayer,
  stepDoors,
  stepPlayerPhysics,
  teleportPlayer
} from "./physics.js";

const DEFAULT_BUFF_MS = 60000;
const QUARTER_TURN = Math.PI / 4;
const PROP_PREVIEW_DIST = 2.3;

const SLOT_BY_ID = new Map([...HOTBAR_BLOCKS.map((slot) => [slot.id, slot]), ...BLOCK_MAP]);

const ELEVATOR_STOPS = new Map([
  [1, { x: -21, y: 3, z: 3.1, label: "1층", sign: "1F" }],
  [2, { x: -21, y: 9, z: 3.1, label: "2층", sign: "2F" }],
  [3, { x: -16, y: 15, z: 2, label: "옥상(RF)", sign: "RF" }]
]);

const DISPLAY_SAVED_TEXT = new Map([
  ["whiteboard", "화이트보드가 저장되었습니다!"],
  ["wall_tv", "벽걸이 TV 화면이 저장되었습니다!"]
]);

// ---------------------------------------------------------------------------
// State construction
// ---------------------------------------------------------------------------

// Fields the rules do not use (avatar, face, ...) pass through for the other layers.
function normalizeAuth(raw = {}) {
  const ghLogin = String(raw.ghLogin || "").trim();
  const name = String(raw.name || ghLogin || "Guest");
  const isGuest = !ghLogin;
  return {
    ...structuredClone(raw),
    name,
    ghLogin,
    isGuest,
    // Server-verified admin flag.
    isHuiyeol: !isGuest && isAdminIdentity(name, ghLogin, raw.isHuiyeol === true),
    guestOwnerKey: String(raw.guestOwnerKey || ""),
    guestHomeSlug: String(raw.guestHomeSlug || "")
  };
}

// Keeps only the plain fields the rules need from a catalog entry.
function normalizePropDef(typeId, raw) {
  return {
    id: typeId,
    name: String(raw.name || typeId),
    halfX: raw.halfX,
    halfZ: raw.halfZ,
    height: raw.height,
    mount: raw.mount || "",
    walkable: Boolean(raw.walkable),
    isDisplay: Boolean(raw.isDisplay),
    sittable: Boolean(raw.sittable),
    seatHeight: raw.seatHeight || 0.48,
    seatOffsets: (raw.seatOffsets || [{ x: 0, z: 0 }]).map(({ x = 0, z = 0 }) => ({ x, z }))
  };
}

function normalizeRooms(rooms) {
  const out = {};
  for (const { id } of ROOMS_META) {
    const info = rooms && Object.hasOwn(rooms, id) ? rooms[id] : null;
    out[id] = info ? structuredClone(info) : { owner: "", ownerKey: "" };
  }
  return out;
}

function createWorldMeta(worldId, meta) {
  if (!isPersonalWorldId(worldId)) {
    return { worldId, ownerKey: "", ownerName: "311 메인 월드", allowVisitors: false, visitorAccess: "view" };
  }
  const slug = worldId.replace(/^home-/, "");
  const visitorAccess = normalizeVisitorAccess(meta?.visitorAccess, Boolean(meta?.allowVisitors));
  return {
    worldId,
    ownerKey: meta?.ownerKey || slug,
    ownerName: meta?.ownerName || slug,
    allowVisitors: visitorAccess !== "view",
    visitorAccess
  };
}

// Everything that belongs to one world. Creating, switching and resetting a world all start from
// this record, so nothing of the previous world can be forgotten.
function createWorldScopedState(worldId, meta) {
  return {
    currentWorldId: worldId,
    currentWorldMeta: createWorldMeta(worldId, meta),
    worldBounds: getWorldBounds(worldId),
    world: createWorld(worldId),
    roomAssignments: normalizeRooms(null),
    roomDoors: isPersonalWorldId(worldId) ? [] : createRoomDoors(),
    elevator: createElevator(),
    placedProps: [],
    grabbedPropId: null,
    grabDraft: null,
    selectedPropId: null,
    activeSamtanPropId: null,
    undoStack: [],
    guestPlacedBlocks: new Map(),
    sitting: null
  };
}

// propDefs: the prop catalog as { typeId: def }. staticColliders: boxes of main-world furniture.
function createYhihState({
  worldId = "main",
  worldMeta,
  auth,
  clientId = "",
  vehicleId = "",
  propDefs = {},
  staticColliders = [],
  fallDeath = false
} = {}) {
  const id = sanitizeWorldId(worldId);
  return {
    ...createWorldScopedState(id, worldMeta),
    clientId,
    authState: normalizeAuth(auth),
    adminDestroyMode: false,
    propDefs: new Map(Object.entries(propDefs).map(([typeId, def]) => [typeId, normalizePropDef(typeId, def)])),
    staticColliders: staticColliders.map(({ minX, maxX, minY, maxY, minZ, maxZ }) => ({ minX, maxX, minY, maxY, minZ, maxZ })),
    player: createPlayer(id),
    hp: MAX_PLAYER_HP,
    hpRegenSec: 0,
    hotbar: { slots: HOTBAR_BLOCKS.map((slot) => slot.id), activeIdx: 0 },
    vehicleId: VEHICLE_MAP.has(vehicleId) ? vehicleId : "",
    buffs: { tier: 0, remainingMs: 0 },
    pvpEnabled: false,
    fallDeath: Boolean(fallDeath),
    editSeq: 0
  };
}

function getActiveSlot(state) {
  return SLOT_BY_ID.get(state.hotbar.slots[state.hotbar.activeIdx]);
}

function getPropById(state, id) {
  return state.placedProps.find((p) => p.id === id) || null;
}

function toPropRecord({ id, typeId, x, y, z, rotY, ownerKey, meta }) {
  return { id, typeId, x, y, z, rotY, ownerKey, meta };
}

// Placed props as saved in the browser. Uploaded screen images are saved by hash only.
function serializeProps(state) {
  return state.placedProps.map((p) => {
    const rec = toPropRecord(p);
    if (rec.meta?.screenImageHash && rec.meta.screenImage) {
      const { screenImage: _omitted, ...meta } = rec.meta;
      rec.meta = meta;
    }
    return rec;
  });
}

// ---------------------------------------------------------------------------
// Shared steps
// ---------------------------------------------------------------------------

const toast = (fx, text) => fx.push({ type: "toast", text });
const sfx = (fx, kind) => fx.push({ type: "sfx", kind });
const syncPose = (fx) => fx.push({ type: "pose" });
const save = (fx, scope) => fx.push({ type: "save", scope });

// Shows the reason of a refused permission; returns whether the action may go on.
function isAllowed(fx, perm) {
  if (!perm.ok && perm.reason) toast(fx, perm.reason);
  return perm.ok;
}

function isOwnEcho(state, action) {
  return Boolean(action.cid) && action.cid === state.clientId;
}

function identityOf({ authState }) {
  return { name: authState.name, ghLogin: authState.ghLogin };
}

function standUp(state, fx) {
  if (!state.sitting) return;
  const { prevX, prevY, prevZ } = state.sitting;
  state.sitting = null;
  teleportPlayer(state, { x: prevX, y: prevY, z: prevZ });
  toast(fx, "자리에서 일어났습니다.");
  syncPose(fx);
}

function cancelGrab(state) {
  state.grabbedPropId = null;
  state.grabDraft = null;
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

// Guests may build in the main world, but only for a while. Personal worlds keep their blocks.
function isTemporaryEdit(state) {
  return state.authState.isGuest && !isPersonalWorld(state);
}

function pushUndo(state, entry) {
  state.undoStack.push(entry);
  if (state.undoStack.length > UNDO_LIMIT) state.undoStack.shift();
}

function markBlockChanged(fx, x, z) {
  fx.push({ type: "chunkDirty", keys: getChunksTouchedBy(x, z) });
}

// Applies a permitted edit (nextId null = remove) and queues it for the server. `undone` is the
// undo entry this edit takes back; a normal edit records a new one instead.
function applyBlockEdit(state, fx, { x, y, z, nextId, nowMs, undone = null }) {
  const isTemporary = nextId !== null && isTemporaryEdit(state);
  if (isTemporary && !Number.isFinite(nowMs)) throw new TypeError("A guest block edit needs nowMs");
  const query = getWorldQuery(state.world);
  const key = kOf(x, y, z);
  const onRefused = {
    type: "block/rollback",
    worldId: state.currentWorldId,
    editId: ++state.editSeq,
    x,
    y,
    z,
    nextId,
    prevDiff: state.world.diffMap.get(key) ?? null,
    prevGuest: state.guestPlacedBlocks.get(key) ?? null,
    undone
  };
  if (!undone) {
    pushUndo(state, { editId: onRefused.editId, bx: x, by: y, bz: z, prevId: query.getBlockAt(x, y, z), nextId });
  }
  query.writeBlock(x, y, z, nextId);
  if (isTemporary) {
    state.guestPlacedBlocks.set(key, { ownerCid: state.clientId, expiresAt: nowMs + GUEST_BLOCK_TTL_MS });
  } else {
    state.guestPlacedBlocks.delete(key);
  }
  markBlockChanged(fx, x, z);
  save(fx, "diff");
  const { isHuiyeol } = state.authState;
  fx.push({
    type: "net",
    payload: {
      action: "block",
      ...identityOf(state),
      adminOverride: Boolean(isHuiyeol && state.adminDestroyMode),
      x,
      y,
      z,
      ...(nextId === null ? { op: "del" } : { op: "set", blockId: nextId })
    },
    onRefused
  });
}

function placeBlock(state, { hit, nowMs }, fx) {
  const slot = getActiveSlot(state);
  if (!hit || slot.isHand || slot.isTool) return;
  const x = hit.bx + hit.nx;
  const y = hit.by + hit.ny;
  const z = hit.bz + hit.nz;
  const query = getWorldQuery(state.world);
  if (!query.inBounds(x, y, z) || query.getBlockAt(x, y, z) !== null) return;
  if (blockOverlapsPlayer(state, x, y, z)) return;
  if (!isAllowed(fx, canEditAt(state, x, y, z, "set"))) return;
  applyBlockEdit(state, fx, { x, y, z, nextId: slot.id, nowMs });
  sfx(fx, "place");
}

function mineBlock(state, { hit }, fx) {
  if (!hit) return;
  const { bx: x, by: y, bz: z } = hit;
  if (getWorldQuery(state.world).getBlockAt(x, y, z) === null) return;
  if (!isAllowed(fx, canEditAt(state, x, y, z, "del"))) return;
  applyBlockEdit(state, fx, { x, y, z, nextId: null });
  sfx(fx, "break");
}

// Takes back the latest own edit, but only while the cell still holds what that edit left there.
// The entry leaves the stack when the undo succeeds, or when someone else has changed the cell
// since and it can never succeed. A refused undo (permission, standing in the way) keeps it.
function undoBlock(state, { nowMs }, fx) {
  const item = state.undoStack.at(-1);
  if (!item) {
    toast(fx, "되돌릴 최근 블록 작업이 없습니다.");
    return;
  }
  const { bx: x, by: y, bz: z, prevId, nextId } = item;
  if (getWorldQuery(state.world).getBlockAt(x, y, z) !== nextId) {
    state.undoStack.pop();
    toast(fx, "그 자리의 블록이 이미 바뀌어 되돌릴 수 없습니다.");
    return;
  }
  if (!isAllowed(fx, canEditAt(state, x, y, z, prevId === null ? "del" : "set"))) return;
  if (prevId !== null && blockOverlapsPlayer(state, x, y, z)) {
    toast(fx, "플레이어가 서 있는 자리라 되돌릴 수 없습니다.");
    return;
  }
  applyBlockEdit(state, fx, { x, y, z, nextId: prevId, nowMs, undone: item });
  state.undoStack.pop();
  sfx(fx, "place");
  toast(fx, "이전 블록 편집을 되돌렸습니다 (Ctrl+Z)");
}

function rollbackBlock(state, { worldId, editId, x, y, z, nextId, prevDiff, prevGuest, undone }, fx) {
  if (worldId !== state.currentWorldId) return;
  state.undoStack = state.undoStack.filter((item) => item.editId !== editId);
  const query = getWorldQuery(state.world);
  // Someone else has edited the cell since; their block is the current truth.
  if (query.getBlockAt(x, y, z) !== nextId) return;
  const key = kOf(x, y, z);
  if (prevDiff === null) query.deleteDiffEntry(key);
  else query.setDiffEntry(key, prevDiff);
  if (prevGuest === null) state.guestPlacedBlocks.delete(key);
  else state.guestPlacedBlocks.set(key, prevGuest);
  if (undone) pushUndo(state, undone);
  markBlockChanged(fx, x, z);
  save(fx, "diff");
}

function applyRemoteBlock(state, action, fx) {
  const { op, x, y, z, blockId, restoreBase } = action;
  const query = getWorldQuery(state.world);
  if (isOwnEcho(state, action) || ![x, y, z].every(Number.isInteger) || !query.inBounds(x, y, z)) return;
  if (op === "del") {
    if (restoreBase) query.deleteDiffEntry(kOf(x, y, z));
    else query.writeBlock(x, y, z, null);
  } else if (op === "set" && BLOCK_ID_SET.has(blockId)) {
    query.writeBlock(x, y, z, blockId);
  } else {
    return;
  }
  state.guestPlacedBlocks.delete(kOf(x, y, z));
  markBlockChanged(fx, x, z);
}

function expireGuestBlocks(state, { nowMs }, fx) {
  if (!Number.isFinite(nowMs)) throw new TypeError("block/expireGuest needs nowMs");
  const query = getWorldQuery(state.world);
  const dirty = new Set();
  let count = 0;
  for (const [key, rec] of state.guestPlacedBlocks) {
    if (rec.expiresAt > nowMs) continue;
    state.guestPlacedBlocks.delete(key);
    query.deleteDiffEntry(key);
    const [x, , z] = parseKey(key);
    getChunksTouchedBy(x, z).forEach((ck) => dirty.add(ck));
    count++;
  }
  if (count === 0) return;
  fx.push({ type: "chunkDirty", keys: [...dirty] });
  save(fx, "diff");
  toast(fx, `게스트 설치 블록 ${count}개가 10분 경과로 자동 철거되었습니다.`);
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

function addProp(state, rec) {
  const def = state.propDefs.get(rec?.typeId);
  const isValid = def && typeof rec.id === "string" && rec.id !== "" && [rec.x, rec.y, rec.z].every(Number.isFinite);
  if (!isValid || getPropById(state, rec.id)) return null;
  const entry = {
    id: rec.id,
    typeId: rec.typeId,
    x: rec.x,
    y: rec.y,
    z: rec.z,
    rotY: Number.isFinite(rec.rotY) ? rec.rotY : 0,
    ownerKey: String(rec.ownerKey || ""),
    meta: rec.meta ? structuredClone(rec.meta) : undefined,
    def
  };
  state.placedProps.push(entry);
  return entry;
}

// The only way a prop leaves the world. Clears every reference to it, so none can dangle.
function detachProp(state, id, fx) {
  const idx = state.placedProps.findIndex((p) => p.id === id);
  if (idx < 0) return null;
  const [entry] = state.placedProps.splice(idx, 1);
  if (state.grabbedPropId === id) cancelGrab(state);
  if (state.selectedPropId === id) state.selectedPropId = null;
  if (state.activeSamtanPropId === id) state.activeSamtanPropId = null;
  if (state.sitting?.propId === id) standUp(state, fx);
  return entry;
}

function replaceProps(state, records, fx) {
  for (const { id } of [...state.placedProps]) detachProp(state, id, fx);
  for (const rec of records) addProp(state, rec);
}

function queuePropUpsert(state, fx, entry, prev, savedText) {
  if (!canSyncPropEdits(state)) return;
  fx.push({
    type: "net",
    payload: { action: "prop_upsert", ...identityOf(state), prop: structuredClone(toPropRecord(entry)) },
    onRefused: { type: "prop/rollback", worldId: state.currentWorldId, id: entry.id, prev },
    ...(savedText ? { savedText } : {})
  });
}

function startGrab(state, { id, typeId, def, rotY }) {
  const { player } = state;
  state.selectedPropId = null;
  state.grabbedPropId = id;
  // Until the input layer aims it (prop/preview), the prop floats in front of the player.
  const snapHalf = (v) => Math.round(v * 2) / 2;
  state.grabDraft = {
    id,
    typeId,
    def,
    x: snapHalf(player.x - Math.sin(player.yaw) * PROP_PREVIEW_DIST),
    y: Math.floor(player.y + 0.05),
    z: snapHalf(player.z - Math.cos(player.yaw) * PROP_PREVIEW_DIST),
    rotY,
    mountOk: !def.mount,
    mountFailReason: ""
  };
}

function spawnProp(state, { typeId }, fx) {
  const def = state.propDefs.get(typeId);
  if (!def) return;
  standUp(state, fx);
  const facing = Math.round(state.player.yaw / QUARTER_TURN) * QUARTER_TURN;
  startGrab(state, { id: null, typeId, def, rotY: facing + Math.PI });
  toast(fx, `${def.name} 소환 — R: 회전 · V/클릭: 배치 · X: 취소`);
}

function grabProp(state, { id }, fx) {
  const target = getPropById(state, id);
  if (!target || state.grabDraft) return;
  if (!isAllowed(fx, canMutateProp(state, target, "이동"))) return;
  if (state.sitting?.propId === id) standUp(state, fx);
  startGrab(state, target);
  toast(
    fx,
    target.def.mount === "wall"
      ? `${target.def.name} 들기 — 벽 조준 후 V/클릭: 부착`
      : `${target.def.name} 들기 — R: 회전 · V/클릭: 놓기`
  );
}

function previewProp(state, { x, y, z, rotY, mountOk = true, mountFailReason = "" }) {
  const draft = state.grabDraft;
  if (!draft || ![x, y, z].every(Number.isFinite)) return;
  Object.assign(draft, { x, y, z, mountOk: Boolean(mountOk), mountFailReason });
  if (Number.isFinite(rotY)) draft.rotY = rotY;
}

// `id` names a newly spawned prop; a prop that was picked up keeps its own.
function placeGrabbedProp(state, { id }, fx) {
  const draft = state.grabDraft;
  if (!draft) return;
  if (!draft.mountOk) {
    toast(fx, draft.mountFailReason || "벽 또는 천장 블록을 조준하세요.");
    return;
  }
  const { x, y, z, rotY, typeId } = draft;
  if (!isAllowed(fx, canEditPropAt(state, x, y, z))) return;
  if (propOverlapsPlayer(state, draft)) {
    toast(fx, "플레이어와 겹치는 자리에는 놓을 수 없습니다.");
    return;
  }
  let entry;
  let prev = null;
  if (draft.id === null) {
    entry = addProp(state, { id, typeId, x, y, z, rotY, ownerKey: getOwnerKey(state.authState) });
    if (!entry) throw new TypeError("prop/placeGrabbed needs a new unique id");
  } else {
    entry = getPropById(state, draft.id);
    prev = { x: entry.x, y: entry.y, z: entry.z, rotY: entry.rotY };
    Object.assign(entry, { x, y, z, rotY });
  }
  cancelGrab(state);
  save(fx, "props");
  queuePropUpsert(state, fx, entry, prev);
  sfx(fx, "place");
}

function rotateProp(state, _action, fx) {
  const draft = state.grabDraft;
  const target = draft || getPropById(state, state.selectedPropId);
  if (!target || target.def.mount === "wall") return;
  if (!draft && !isAllowed(fx, canMutateProp(state, target, "회전"))) return;
  const prev = { rotY: target.rotY };
  target.rotY += QUARTER_TURN;
  sfx(fx, "place");
  if (draft) return;
  save(fx, "props");
  queuePropUpsert(state, fx, target, prev);
}

function selectProp(state, { id }) {
  state.selectedPropId = !state.grabDraft && getPropById(state, id) ? id : null;
}

function removeProp(state, { id }, fx) {
  const target = getPropById(state, id);
  if (!target || !isAllowed(fx, canMutateProp(state, target, "삭제"))) return;
  detachProp(state, id, fx);
  save(fx, "props");
  sfx(fx, "break");
  if (!canSyncPropEdits(state)) return;
  fx.push({
    type: "net",
    payload: { action: "prop_del", id, ...identityOf(state) },
    onRefused: { type: "prop/restore", worldId: state.currentWorldId, record: structuredClone(toPropRecord(target)) },
    refusedText: "가구를 삭제할 수 없습니다."
  });
}

function restoreProp(state, { worldId, record }, fx) {
  if (worldId === state.currentWorldId && addProp(state, record)) save(fx, "props");
}

// prev null means the refused edit had created the prop.
function rollbackProp(state, { worldId, id, prev }, fx) {
  const entry = getPropById(state, id);
  if (worldId !== state.currentWorldId || !entry) return;
  if (prev) Object.assign(entry, prev);
  else detachProp(state, id, fx);
  save(fx, "props");
}

function setPropMeta(state, { id, meta }, fx) {
  const target = getPropById(state, id);
  if (!target || !isAllowed(fx, canMutateProp(state, target, "편집"))) return;
  const prev = { meta: target.meta };
  target.meta = meta ? structuredClone(meta) : undefined;
  save(fx, "props");
  const savedText = DISPLAY_SAVED_TEXT.get(target.typeId) || "삼탠바이미 화면이 저장되었습니다!";
  if (canSyncPropEdits(state)) queuePropUpsert(state, fx, target, prev, savedText);
  else toast(fx, savedText);
}

function openDisplay(state, { id }) {
  if (getPropById(state, id)?.def.isDisplay) state.activeSamtanPropId = id;
}

function applyRemoteUpsert(state, action, fx) {
  const { prop } = action;
  if (isOwnEcho(state, action) || !prop) return;
  const existing = getPropById(state, prop.id);
  if (!existing) {
    if (addProp(state, prop)) save(fx, "props");
    return;
  }
  if (![prop.x, prop.y, prop.z].every(Number.isFinite)) return;
  Object.assign(existing, {
    x: prop.x,
    y: prop.y,
    z: prop.z,
    rotY: Number.isFinite(prop.rotY) ? prop.rotY : 0,
    meta: prop.meta ? structuredClone(prop.meta) : undefined
  });
  save(fx, "props");
}

function applyRemoteRemove(state, action, fx) {
  if (isOwnEcho(state, action) || !detachProp(state, action.id, fx)) return;
  save(fx, "props");
  sfx(fx, "break");
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

// seat: { x, y, z, yaw?, label?, propId?, isSmokingSeat? }
function sit(state, { seat, smokeLit = false }, fx) {
  if (state.sitting || state.elevator.busy) return;
  if (seat.propId && !getPropById(state, seat.propId)) return;
  const { player } = state;
  const label = seat.label || "의자";
  const isSmokingSeat = Boolean(seat.isSmokingSeat);
  cancelGrab(state);
  state.selectedPropId = null;
  state.sitting = {
    x: seat.x,
    y: seat.y,
    z: seat.z,
    prevX: player.x,
    prevY: player.y,
    prevZ: player.z,
    isSmokingSeat,
    label,
    propId: seat.propId || ""
  };
  teleportPlayer(state, {
    x: seat.x,
    y: seat.y - SEAT_BODY_DROP,
    z: seat.z,
    ...(seat.propId && Number.isFinite(seat.yaw) ? { yaw: seat.yaw } : {})
  });
  toast(
    fx,
    isSmokingSeat
      ? `${label}에 앉았습니다 (E: ${smokeLit ? "한 모금" : "불 붙이기"} · F/Space: 일어서기)`
      : `${label}에 앉았습니다 (F 또는 Space로 일어서기)`
  );
  syncPose(fx);
}

function toggleFly(state, _action, fx) {
  if (state.sitting || state.elevator.busy) return;
  const { player } = state;
  player.isFlying = !player.isFlying;
  player.vy = 0;
  player.fallPeakY = player.y;
  syncPose(fx);
}

function teleport(state, { x, y, z, yaw, pitch }, fx) {
  if (state.elevator.busy || ![x, y, z].every(Number.isFinite)) return;
  state.sitting = null;
  teleportPlayer(state, { x, y, z, yaw, pitch });
  syncPose(fx);
}

function damagePlayer(state, { amount, fromX, fromZ }, fx) {
  if (!state.pvpEnabled) return;
  state.hp = Math.max(0, state.hp - Math.max(1, Math.round(amount || 1)));
  sfx(fx, "hurt");
  standUp(state, fx);
  applyKnockback(state, Number(fromX) || 0, Number(fromZ) || 0);
  if (state.hp > 0) return;
  state.hp = MAX_PLAYER_HP;
  state.hpRegenSec = 0;
  respawnPlayer(state);
  cancelGrab(state);
  if (state.vehicleId) {
    state.vehicleId = "";
    save(fx, "vehicle");
  }
  fx.push({ type: "playerEvent", event: { type: "respawn", reason: "knockout" } });
  toast(fx, "쓰러졌습니다. 정문 앞에서 다시 시작합니다.");
  syncPose(fx);
}

function togglePvp(state, _action, fx) {
  state.pvpEnabled = !state.pvpEnabled;
  if (!state.pvpEnabled) {
    state.hp = MAX_PLAYER_HP;
    state.hpRegenSec = 0;
  }
  toast(
    fx,
    state.pvpEnabled
      ? "PvP 켜짐: 짱돌·총이 PvP를 켠 다른 플레이어에게 피해를 줍니다."
      : "PvP 꺼짐: 짱돌·총은 효과만 보이고 피해를 주거나 받지 않습니다."
  );
}

// Walking -> each vehicle in turn -> walking.
function cycleVehicle(state, _action, fx) {
  const idx = VEHICLES.findIndex((v) => v.id === state.vehicleId) + 1;
  const next = VEHICLES[idx];
  state.vehicleId = next ? next.id : "";
  save(fx, "vehicle");
  syncPose(fx);
  toast(fx, next ? `${next.name} 탑승! (${idx + 1}/${VEHICLES.length})` : "탈것에서 내렸습니다.");
}

function activateBuff(state, { tier, label, durationMs = DEFAULT_BUFF_MS }, fx) {
  const { buffs } = state;
  const wasActive = isBuffActive(buffs);
  sfx(fx, "chime");
  if (wasActive && tier < buffs.tier) {
    toast(fx, "더 강력한 비타파워 효과가 유지 중입니다!");
    return;
  }
  buffs.tier = tier;
  buffs.remainingMs = Math.max(wasActive ? buffs.remainingMs : 0, durationMs);
  if (label) toast(fx, label);
  syncPose(fx);
}

function selectHotbar(state, { idx }) {
  const count = state.hotbar.slots.length;
  state.hotbar.activeIdx = ((idx % count) + count) % count;
}

// Puts a block picked in the inventory into the hotbar, or jumps to the slot that already has it.
function assignHotbar(state, { blockId }, fx) {
  const block = BLOCK_MAP.get(blockId);
  if (!block) return;
  const { hotbar } = state;
  const existing = hotbar.slots.indexOf(blockId);
  const idx = existing >= 0 ? existing : Math.max(FIRST_BLOCK_SLOT, hotbar.activeIdx);
  hotbar.slots[idx] = blockId;
  hotbar.activeIdx = idx;
  toast(fx, `${idx + 1}번 슬롯 ← ${block.name}`);
}

// ---------------------------------------------------------------------------
// Doors, elevator and the fixed tick
// ---------------------------------------------------------------------------

function toggleDoor(state, { roomId }, fx) {
  const door = state.roomDoors.find((d) => d.roomId === String(roomId));
  if (!door) return;
  door.isOpen = !door.isOpen;
  sfx(fx, "place");
  fx.push({ type: "net", payload: { action: "door_toggle", roomId: door.roomId, isOpen: door.isOpen } });
}

function applyRemoteDoor(state, action) {
  if (isOwnEcho(state, action)) return;
  const door = state.roomDoors.find((d) => d.roomId === String(action.roomId));
  if (door) door.isOpen = Boolean(action.isOpen);
}

function setElevatorDoor(state, { floor, isOpen }, fx) {
  const { doorOpen } = state.elevator;
  // The rooftop landing has no elevator door.
  if (isPersonalWorld(state) || !Object.hasOwn(doorOpen, floor)) return;
  doorOpen[floor] = Boolean(isOpen);
  sfx(fx, isOpen ? "chime" : "place");
  toast(fx, isOpen ? `${floor}층 엘리베이터 문이 열립니다.` : `${floor}층 엘리베이터 문이 닫힙니다.`);
}

function callElevator(state, { floor }, fx) {
  const { elevator, player } = state;
  const stop = ELEVATOR_STOPS.get(floor);
  if (!stop || elevator.busy || state.sitting || isPersonalWorld(state)) return;
  if (Math.abs(player.y - stop.y) < 1.2) {
    toast(fx, `이미 ${stop.label}입니다.`);
    return;
  }
  Object.assign(elevator, { busy: true, phase: "closing", targetFloor: floor, timer: ELEVATOR_CLOSE_SEC });
  sfx(fx, "place");
  toast(fx, `엘리베이터 문이 닫힙니다 → ${stop.sign}`);
}

function stepElevator(state, fx, dt) {
  const { elevator } = state;
  if (!elevator.busy) return;
  elevator.timer -= dt;
  if (elevator.timer > 1e-9) return;
  const stop = ELEVATOR_STOPS.get(elevator.targetFloor);
  if (elevator.phase === "closing") {
    teleportPlayer(state, stop);
    Object.assign(elevator, { phase: "opening", timer: ELEVATOR_OPEN_SEC });
    sfx(fx, "chime");
    syncPose(fx);
    return;
  }
  if (Object.hasOwn(elevator.doorOpen, elevator.targetFloor)) elevator.doorOpen[elevator.targetFloor] = true;
  Object.assign(elevator, { busy: false, phase: "", targetFloor: 0, timer: 0 });
  toast(fx, `${stop.label} 도착! 문이 열렸습니다.`);
}

function stepVitals(state, dt) {
  const { buffs } = state;
  if (buffs.tier > 0) {
    buffs.remainingMs = Math.max(0, buffs.remainingMs - dt * 1000);
    if (buffs.remainingMs === 0) buffs.tier = 0;
  }
  if (state.hp >= MAX_PLAYER_HP) {
    state.hpRegenSec = 0;
    return;
  }
  state.hpRegenSec += dt;
  if (state.hpRegenSec >= HP_REGEN_SEC) {
    state.hpRegenSec -= HP_REGEN_SEC;
    state.hp++;
  }
}

function tick(state, { input = {}, dt = FIXED_DT }, fx) {
  stepDoors(state, dt);
  stepElevator(state, fx, dt);
  stepVitals(state, dt);
  if (state.sitting && isJumpPressed(state.player, input)) {
    standUp(state, fx);
    state.player.jumpHeld = Boolean(input.jump);
    return;
  }
  for (const event of stepPlayerPhysics(state, input, getWorldQuery(state.world), dt)) {
    fx.push({ type: "playerEvent", event });
    if (event.type === "respawn" || event.type === "flyEnd") syncPose(fx);
    if (event.reason === "fall") toast(fx, "높은 곳에서 떨어져 시작 지점으로 돌아왔습니다.");
  }
}

// ---------------------------------------------------------------------------
// Identity and worlds
// ---------------------------------------------------------------------------

// Merges into the current identity. The admin flag was verified for one login, so it does not
// carry over to another.
function setAuth(state, { auth }) {
  const prev = state.authState;
  const isSameLogin = auth.ghLogin === undefined || auth.ghLogin === prev.ghLogin;
  state.authState = normalizeAuth({ ...prev, isHuiyeol: isSameLogin && prev.isHuiyeol, ...auth });
  if (!state.authState.isHuiyeol) state.adminDestroyMode = false;
}

function toggleAdminDestroy(state, _action, fx) {
  if (!state.authState.isHuiyeol) return;
  state.adminDestroyMode = !state.adminDestroyMode;
  toast(
    fx,
    state.adminDestroyMode
      ? "관리자 파괴모드 ON — 이제 311동·공원·주차장·가로등 기본 구조물 편집이 가능합니다."
      : "관리자 파괴모드 OFF — 기본 구조물·가로등 안전 잠금이 활성화되었습니다."
  );
}

function enterWorld(state, worldId, meta) {
  Object.assign(state, createWorldScopedState(worldId, meta));
  respawnPlayer(state);
}

function switchWorld(state, { worldId, meta }, fx) {
  const id = sanitizeWorldId(worldId);
  enterWorld(state, id, meta);
  fx.push({ type: "worldChanged", worldId: id });
  fx.push({ type: "chunkDirty", all: true });
  sfx(fx, "chime");
  toast(
    fx,
    id === "main"
      ? "311 메인 월드 (128×128)로 이동했습니다!"
      : `${state.currentWorldMeta.ownerName}의 개인 월드 (64×64)에 도착했습니다!`
  );
}

function mergeMeta(state, meta) {
  if (!meta || typeof meta !== "object") return;
  state.currentWorldMeta = mergeWorldMeta(state.currentWorldMeta, structuredClone(meta));
}

// Server snapshot after (re)connecting. It replaces local blocks, props, rooms and doors.
// `worldId` is the world the connection was opened for; a late reply for another one is ignored.
function initWorld(state, action, fx) {
  const { worldId, diff, worldMeta, rooms, props, doors, yourIsAdmin } = action;
  if (worldId !== undefined && sanitizeWorldId(worldId) !== state.currentWorldId) return;
  if (typeof yourIsAdmin === "boolean" && !state.authState.isGuest) {
    setAuth(state, { auth: { isHuiyeol: yourIsAdmin } });
  }
  cancelGrab(state);
  if (state.sitting?.propId) standUp(state, fx);
  state.undoStack = [];
  state.guestPlacedBlocks.clear();
  loadDiff(state.world, diff);
  mergeMeta(state, worldMeta);
  if (rooms) state.roomAssignments = normalizeRooms(rooms);
  if (Array.isArray(props)) {
    replaceProps(state, props, fx);
    save(fx, "props");
  }
  for (const door of state.roomDoors) {
    if (doors && Object.hasOwn(doors, door.roomId)) door.isOpen = Boolean(doors[door.roomId]);
  }
  fx.push({ type: "chunkDirty", all: true });
}

// Browser-saved copy, shown until the server answers or when playing offline.
function loadLocalWorld(state, { diff, props }, fx) {
  loadDiff(state.world, diff, { healStructure: true });
  state.undoStack = [];
  state.guestPlacedBlocks.clear();
  replaceProps(state, Array.isArray(props) ? props : [], fx);
  fx.push({ type: "chunkDirty", all: true });
}

function resetWorld(state, { by, rooms }, fx) {
  enterWorld(state, state.currentWorldId, state.currentWorldMeta);
  if (rooms) state.roomAssignments = normalizeRooms(rooms);
  fx.push({ type: "clearSave", worldId: state.currentWorldId });
  fx.push({ type: "chunkDirty", all: true });
  toast(fx, `${by || "관리자"}님이 월드를 초기화했습니다.`);
  syncPose(fx);
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

const HANDLERS = new Map(Object.entries({
  "tick": tick,

  "block/place": placeBlock,
  "block/mine": mineBlock,
  "block/undo": undoBlock,
  "block/rollback": rollbackBlock,
  "block/remote": applyRemoteBlock,
  "block/expireGuest": expireGuestBlocks,

  "prop/spawn": spawnProp,
  "prop/grab": grabProp,
  "prop/preview": previewProp,
  "prop/placeGrabbed": placeGrabbedProp,
  "prop/cancelGrab": cancelGrab,
  "prop/rotate": rotateProp,
  "prop/select": selectProp,
  "prop/remove": removeProp,
  "prop/restore": restoreProp,
  "prop/rollback": rollbackProp,
  "prop/setMeta": setPropMeta,
  "prop/openDisplay": openDisplay,
  "prop/closeDisplay": (state) => { state.activeSamtanPropId = null; },
  "prop/remoteUpsert": applyRemoteUpsert,
  "prop/remoteRemove": applyRemoteRemove,

  "player/sit": sit,
  "player/stand": (state, _action, fx) => standUp(state, fx),
  "player/toggleFly": toggleFly,
  "player/teleport": teleport,
  "player/damage": damagePlayer,
  "player/togglePvp": togglePvp,
  "vehicle/cycle": cycleVehicle,
  "buff/activate": activateBuff,
  "hotbar/select": selectHotbar,
  "hotbar/assign": assignHotbar,

  "door/toggle": toggleDoor,
  "door/remote": applyRemoteDoor,
  "elevator/call": callElevator,
  "elevator/door": setElevatorDoor,

  "auth/set": setAuth,
  "admin/toggleDestroy": toggleAdminDestroy,
  "rooms/set": (state, { rooms }) => { state.roomAssignments = normalizeRooms(rooms); },
  "world/switch": switchWorld,
  "world/init": initWorld,
  "world/loadLocal": loadLocalWorld,
  "world/meta": (state, { meta }) => mergeMeta(state, meta),
  "world/reset": resetWorld
}));

function dispatch(state, action) {
  const handler = HANDLERS.get(action.type);
  if (!handler) throw new Error(`Unknown action type: ${action.type}`);
  const effects = [];
  handler(state, action, effects);
  return { state, effects };
}

export { createYhihState, dispatch, getActiveSlot, getPropById, serializeProps };
