// Your Home Is Here — keeps the core state in step with the server and with this browser's storage:
// server messages in, player pose and edits out, local saves, prop images and the lab schedule.

import { PROPS_STORAGE_KEY, STORAGE_KEY, VEHICLE_MAP, VEHICLE_STORAGE_KEY } from "../data/constants.js";
import { serializeDiff } from "../core/world-data.js";
import { getPropById, serializeProps } from "../core/state.js";
import { isMyOwnerKey, normKey } from "../core/permissions.js";
import { isBuffActive } from "../core/physics.js";

const SAVE_DELAY_MS = 1000;
const MOVE_INTERVAL_MS = 100;
const MOVE_KEEPALIVE_MS = 4000;
const SCHEDULE_DAYS = 14;
const SCHEDULE_MAX_EVENTS = 12;
// The game has one mode; the value is still sent for older clients.
const gameMode = "creative";

const REMOTE_EFFECT_TYPES = new Set(["pebble", "gun_shot", "smoke_puff", "smoke_fx"]);
// Older clients may still post tagged control lines (coin transfers etc.); they are never shown.
const CONTROL_CHAT_RE = /^\[(COIN_SEND|UNIQUE_BOUGHT|PEBBLE|VEH):/;

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch (_) {
    return null; // blocked storage or a damaged save: start from the untouched world
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (_) {
    return false; // blocked or full storage
  }
}

function loadSavedVehicleId() {
  const saved = readJson(VEHICLE_STORAGE_KEY);
  return saved && VEHICLE_MAP.has(saved.activeVehicle) ? saved.activeVehicle : "";
}

// deps:
//   clientId, timers { after, cancel }, getState, dispatch
//   net               createNetClient() result
//   getStoredToken()  saved GitHub token or ""
//   getKstDateString(offsetDays)
//   getSmokeSession() { lit, style } of the local player
//   isPlaying()
//   remote            { players: Map, upsert, remove, clear, showHit, showSpeechBubble, handleEffect,
//                       cacheImage, applyImage }
//   ui                { showToast, appendChatLine(name, text, color, isSys), clearChat, playSfx }
//   guestbook         { setEntries, upsertEntry, removeEntry }
//   onServerWorld(msg)  after the server's snapshot was applied, before joining
//   onRoomsChanged(), onWorldMetaChanged(), onIdentityChange()
//   onAshtray(ashtray), onSchedule({ status, events })
function createSync(deps) {
  const { clientId, timers, getState, dispatch, net, remote, ui, guestbook, getKstDateString } = deps;
  const { OFFLINE_DEV_PREVIEW, MP_WORKER_ORIGIN, GITHUB_OAUTH_RELAY, postAction } = net;

  // -- Browser saves ------------------------------------------------------------------------------
  // Writes happen at most once per second. The world and props are read when the timer fires, so
  // flushSaves() has to run before the core switches to another world.

  const pendingScopes = new Set(); // "diff" | "props"
  let saveTimer = null;
  let hasWarnedSaveFailure = false;

  function scheduleSave(scope) {
    if (scope === "vehicle") {
      writeJson(VEHICLE_STORAGE_KEY, { activeVehicle: getState().vehicleId });
      return;
    }
    pendingScopes.add(scope);
    if (saveTimer !== null) return;
    saveTimer = timers.after(SAVE_DELAY_MS, () => {
      saveTimer = null;
      flushSaves();
    });
  }

  function flushSaves() {
    if (saveTimer !== null) timers.cancel(saveTimer);
    saveTimer = null;
    const state = getState();
    const { currentWorldId } = state;
    let isSaved = true;
    if (pendingScopes.has("diff")) {
      isSaved = writeJson(`${STORAGE_KEY}_${currentWorldId}`, serializeDiff(state.world));
    }
    if (pendingScopes.has("props")) {
      isSaved = writeJson(`${PROPS_STORAGE_KEY}_${currentWorldId}`, serializeProps(state)) && isSaved;
    }
    pendingScopes.clear();
    if (!isSaved && !hasWarnedSaveFailure) {
      hasWarnedSaveFailure = true;
      ui.showToast("브라우저 저장 공간이 부족하거나 차단되어 이 기기에 월드를 저장하지 못했습니다.");
    }
  }

  // Shows this browser's copy of the current world until the server answers, or for good offline.
  function loadLocalWorld() {
    const { currentWorldId } = getState();
    dispatch({
      type: "world/loadLocal",
      diff: readJson(`${STORAGE_KEY}_${currentWorldId}`),
      props: readJson(`${PROPS_STORAGE_KEY}_${currentWorldId}`)
    });
  }

  function clearLocalSave(currentWorldId) {
    pendingScopes.clear();
    try {
      localStorage.removeItem(`${STORAGE_KEY}_${currentWorldId}`);
      localStorage.removeItem(`${PROPS_STORAGE_KEY}_${currentWorldId}`);
    } catch (_) {
      // Blocked storage holds no save to clear.
    }
  }

  // -- Edits --------------------------------------------------------------------------------------

  // Runs a core "net" effect. A 4xx answer takes the edit back; anything else leaves it, because the
  // server's next snapshot settles what really happened.
  async function sendEdit({ payload, onRefused, refusedText, savedText }) {
    const { currentWorldId } = getState();
    const reqWorldId = currentWorldId;
    const res = await postAction(payload);
    if (!res) {
      if (savedText && OFFLINE_DEV_PREVIEW) ui.showToast(savedText);
      return;
    }
    if (getState().currentWorldId !== reqWorldId) return;
    const json = await res.json().catch(() => null);
    if (getState().currentWorldId !== reqWorldId) return;
    if (res.ok) {
      if (payload.action === "prop_upsert") rememberSavedImage(payload.prop.id, json && json.prop && json.prop.meta);
      if (savedText) ui.showToast(savedText);
      return;
    }
    if (res.status < 400 || res.status >= 500) return;
    if (onRefused) dispatch(onRefused);
    const reason = (json && json.error) || refusedText;
    if (reason) ui.showToast(reason);
  }

  // The server stores an uploaded screen image under a hash; keep the hash so saves stay small.
  function rememberSavedImage(propId, savedMeta) {
    if (!savedMeta || !savedMeta.screenImageHash) return;
    if (savedMeta.screenImage) remote.cacheImage(savedMeta.screenImageHash, savedMeta.screenImage);
    const live = getPropById(getState(), propId);
    if (!live || !live.meta) return;
    live.meta.screenImageHash = savedMeta.screenImageHash;
    scheduleSave("props");
  }

  const imageRequests = new Set(); // hashes being fetched
  async function fetchPropImage(hash) {
    if (OFFLINE_DEV_PREVIEW || !MP_WORKER_ORIGIN || imageRequests.has(hash)) return;
    imageRequests.add(hash);
    const { currentWorldId } = getState();
    try {
      const res = await fetch(
        `${MP_WORKER_ORIGIN}/api/prop-image?world=${encodeURIComponent(currentWorldId)}&hash=${encodeURIComponent(hash)}`
      );
      const body = res.ok ? await res.json() : null;
      if (body && body.ok && typeof body.data === "string" && body.data) remote.applyImage(hash, body.data);
    } catch (_) {
      // The screen keeps its text; the next time the prop is built the image is requested again.
    } finally {
      imageRequests.delete(hash);
    }
  }

  // -- Pose ---------------------------------------------------------------------------------------

  let lastMoveSentTs = -Infinity;
  let lastSent = { x: NaN, y: NaN, z: NaN, yaw: NaN, modeSig: "" };

  function sendMove(force) {
    if (!net.isConnected()) return;
    const now = performance.now();
    if (!force && now - lastMoveSentTs < MOVE_INTERVAL_MS) return;
    const { player, sitting, vehicleId, buffs } = getState();
    const smokeSession = deps.getSmokeSession();
    const isSmoking = smokeSession.lit;
    const activeSmokeStyle = smokeSession.style;
    const vitaTier = isBuffActive(buffs) ? buffs.tier : 0;
    const modeSig = [player.isFlying, Boolean(sitting), isSmoking, activeSmokeStyle, vehicleId, vitaTier].join("_");
    const hasMoved =
      !(Math.hypot(player.x - lastSent.x, player.y - lastSent.y, player.z - lastSent.z) < 0.03) ||
      !(Math.abs(player.yaw - lastSent.yaw) < 0.04) ||
      modeSig !== lastSent.modeSig;
    if (!force && !hasMoved && now - lastMoveSentTs < MOVE_KEEPALIVE_MS) return;
    lastMoveSentTs = now;
    lastSent = { x: player.x, y: player.y, z: player.z, yaw: player.yaw, modeSig };
    postAction({
      action: "move",
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      pitch: player.pitch,
      mode: gameMode,
      flying: player.isFlying,
      sitting: Boolean(sitting),
      smoking: isSmoking,
      smokeStyle: activeSmokeStyle,
      vehicle: vehicleId,
      vitaTier
    });
  }

  function joinRoom() {
    if (!net.isConnected()) return;
    const { player, authState, sitting, vehicleId, buffs } = getState();
    const smokeSession = deps.getSmokeSession();
    const activeSmokeStyle = smokeSession.style;
    postAction({
      action: "join",
      name: authState.name,
      ghLogin: authState.ghLogin,
      avatarUrl: authState.avatarUrl,
      faceUv: authState.faceUv,
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      pitch: player.pitch,
      mode: gameMode,
      flying: player.isFlying,
      sitting: Boolean(sitting),
      smoking: smokeSession.lit,
      smokeStyle: activeSmokeStyle,
      vehicle: vehicleId,
      vitaTier: isBuffActive(buffs) ? buffs.tier : 0
    });
  }

  // -- Server messages ----------------------------------------------------------------------------

  function handleInit(msg) {
    dispatch({
      type: "world/init",
      diff: msg.diff,
      worldMeta: msg.worldMeta,
      rooms: msg.rooms,
      props: msg.props,
      doors: msg.doors,
      yourIsAdmin: msg.yourIsAdmin
    });
    deps.onIdentityChange();
    deps.onRoomsChanged();
    deps.onWorldMetaChanged();

    remote.clear();
    if (Array.isArray(msg.players)) msg.players.forEach((p) => remote.upsert(p));

    ui.clearChat();
    if (Array.isArray(msg.chat)) msg.chat.forEach(showChatMessage);
    if (msg.ashtray) setAshtray(msg.ashtray);
    guestbook.setEntries(Array.isArray(msg.guestbook) ? msg.guestbook : []);
    deps.onServerWorld(msg);
    if (msg.notice) ui.showToast(msg.notice);
    joinRoom();
  }

  function showChatMessage(message) {
    if (typeof message.text === "string" && CONTROL_CHAT_RE.test(message.text)) return false;
    ui.appendChatLine(message.name, message.text, message.color, false);
    return true;
  }

  function handleHit(msg) {
    if (msg.targetCid === clientId) {
      if (deps.isPlaying()) {
        dispatch({ type: "player/damage", amount: msg.damage || 1, fromX: msg.fromX, fromZ: msg.fromZ });
      }
    } else if (msg.targetCid && msg.fromCid !== clientId) {
      const victim = remote.players.get(msg.targetCid);
      const { player } = getState();
      if (victim && Math.hypot(victim.data.x - player.x, victim.data.z - player.z) < 14) ui.playSfx("punch");
    }
    remote.showHit(msg.targetCid, msg.fromCid);
  }

  function handleMessage(msg) {
    if (msg.type === "init") {
      handleInit(msg);
    } else if (msg.type === "rooms_update" && msg.rooms) {
      dispatch({ type: "rooms/set", rooms: msg.rooms });
      deps.onRoomsChanged();
    } else if (msg.type === "player_join" && msg.player) {
      const isNew = !remote.players.has(msg.player.cid);
      remote.upsert(msg.player);
      if (isNew && remote.players.has(msg.player.cid)) {
        ui.appendChatLine("", `${msg.player.name} 님이 입장했습니다.`, "", true);
      }
    } else if (msg.type === "player_move") {
      remote.upsert(msg.player);
    } else if (msg.type === "player_leave") {
      const old = remote.players.get(msg.cid);
      if (!old) return;
      ui.appendChatLine("", `${old.data.name} 님이 퇴장했습니다.`, "", true);
      remote.remove(msg.cid);
    } else if (REMOTE_EFFECT_TYPES.has(msg.type)) {
      remote.handleEffect(msg);
    } else if (msg.type === "block_update") {
      dispatch({
        type: "block/remote",
        op: msg.op,
        x: msg.x,
        y: msg.y,
        z: msg.z,
        blockId: msg.blockId,
        restoreBase: msg.restoreBase,
        cid: msg.cid
      });
    } else if (msg.type === "prop_upsert" && msg.prop) {
      dispatch({ type: "prop/remoteUpsert", prop: msg.prop, cid: msg.cid });
    } else if (msg.type === "prop_del" && msg.id) {
      dispatch({ type: "prop/remoteRemove", id: msg.id, cid: msg.cid });
    } else if (msg.type === "door_toggle" && msg.roomId) {
      dispatch({ type: "door/remote", roomId: msg.roomId, isOpen: msg.isOpen, cid: msg.cid });
    } else if (msg.type === "player_hit") {
      handleHit(msg);
    } else if (msg.type === "smoke_end" && msg.ashtray) {
      setAshtray(msg.ashtray);
    } else if (msg.type === "guestbook_update" && msg.entry) {
      guestbook.upsertEntry(msg.entry);
    } else if (msg.type === "guestbook_delete" && msg.id) {
      guestbook.removeEntry(msg.id);
    } else if (msg.type === "chat" && msg.message) {
      const { cid, text } = msg.message;
      if (showChatMessage(msg.message) && cid && cid !== clientId) remote.showSpeechBubble(cid, text);
    } else if (msg.type === "world_meta" && msg.worldMeta) {
      dispatch({ type: "world/meta", meta: msg.worldMeta });
      deps.onWorldMetaChanged();
    } else if (msg.type === "world_reset") {
      dispatch({ type: "world/reset", by: msg.by, rooms: msg.rooms });
      deps.onRoomsChanged();
    }
  }

  // -- Rooms --------------------------------------------------------------------------------------

  async function claimOrReleaseRoom(room) {
    const { authState, roomAssignments, currentWorldId } = getState();
    if (authState.isGuest || !authState.ghLogin) {
      ui.showToast("방 배정은 메뉴(ESC)에서 GitHub 로그인 후 이용할 수 있습니다.");
      return;
    }
    if (!room) {
      ui.showToast("12×8×4 방 안으로 들어가거나 문을 조준한 상태에서 C 키를 눌러주세요.");
      return;
    }
    const info = roomAssignments[room.id] || { owner: "", ownerKey: "" };
    const isMineOrAdmin = Boolean(info.ownerKey) && (isMyOwnerKey(getState(), info.ownerKey) || authState.isHuiyeol);
    const claimedText = `ROOM ${room.id} (12×8×4) 배정 완료!`;
    const releasedText = `ROOM ${room.id} 배정을 반납했습니다.`;

    if (OFFLINE_DEV_PREVIEW) {
      if (info.ownerKey && !isMineOrAdmin) {
        ui.showToast(`ROOM ${room.id}은(는) ${info.owner}님의 개인 방입니다.`);
        return;
      }
      const next = info.ownerKey ? { owner: "", ownerKey: "" } : { owner: authState.name, ownerKey: normKey(authState.ghLogin) };
      dispatch({ type: "rooms/set", rooms: { ...roomAssignments, [room.id]: next } });
      deps.onRoomsChanged();
      ui.showToast(info.ownerKey ? releasedText : claimedText);
      return;
    }

    const action = isMineOrAdmin ? "unclaim_room" : "claim_room";
    const res = await postAction({ action, roomId: room.id, name: authState.name, ghLogin: authState.ghLogin });
    const json = res ? await res.json().catch(() => null) : null;
    if (getState().currentWorldId !== currentWorldId) return;
    if (res && res.ok && json && json.rooms) {
      dispatch({ type: "rooms/set", rooms: json.rooms });
      deps.onRoomsChanged();
      ui.showToast(action === "claim_room" ? claimedText : releasedText);
    } else {
      ui.showToast((json && json.error) || "서버에 연결되지 않아 방 배정을 바꾸지 못했습니다.");
    }
  }

  // -- Ashtray and schedule boards ----------------------------------------------------------------

  let ashtrayDate = "";
  function setAshtray(ashtray) {
    ashtrayDate = String((ashtray && ashtray.date) || "");
    deps.onAshtray(ashtray);
  }

  // Call about once a minute: the ashtray and the board header belong to the current KST day.
  function checkDayRollover() {
    const today = getKstDateString(0);
    if (!ashtrayDate || ashtrayDate === today) return;
    setAshtray({ date: today, count: 0 });
    fetchLabScheduleIfMember(true);
  }

  const lockedSchedule = { status: "locked", events: [] };
  let scheduleFetchedFor = ""; // login whose schedule is shown or being fetched

  async function fetchLabScheduleIfMember(force) {
    let { authState } = getState();
    const ghLogin = !authState.isGuest ? String(authState.ghLogin || "").trim() : "";
    if (!ghLogin || OFFLINE_DEV_PREVIEW) {
      scheduleFetchedFor = "";
      deps.onSchedule(lockedSchedule);
      return;
    }
    if (!force && scheduleFetchedFor === ghLogin) return;
    const ghToken = deps.getStoredToken();
    if (!ghToken || !GITHUB_OAUTH_RELAY) {
      scheduleFetchedFor = "";
      deps.onSchedule(lockedSchedule);
      return;
    }
    scheduleFetchedFor = ghLogin;
    deps.onSchedule({ status: "loading", events: [] });
    let events = null; // stays null, and the boards locked, when the relay refuses or is unreachable
    try {
      // The relay authenticates by the Authorization header and does not allow cookies.
      const res = await fetch(`${GITHUB_OAUTH_RELAY}/calendar`, { headers: { Authorization: `Bearer ${ghToken}` } });
      const data = res.ok ? await res.json() : null;
      if (data) events = pickUpcomingEvents(data.events);
    } catch (_) {
      events = null;
    }
    ({ authState } = getState());
    if (authState.isGuest || authState.ghLogin !== ghLogin) return;
    if (!events) scheduleFetchedFor = "";
    deps.onSchedule(events ? { status: "ready", events } : lockedSchedule);
  }

  // Keep strictly calendar fields; never suggestion board posts.
  function pickUpcomingEvents(rawEvents) {
    const today = getKstDateString(0);
    const limitDate = getKstDateString(SCHEDULE_DAYS);
    return (Array.isArray(rawEvents) ? rawEvents : [])
      .filter((ev) => ev && typeof ev.date === "string" && (ev.endDate || ev.date) >= today && ev.date <= limitDate)
      .slice(0, SCHEDULE_MAX_EVENTS)
      .map((ev) => ({
        id: String(ev.id || ""),
        date: ev.date,
        endDate: String(ev.endDate || ""),
        time: String(ev.time || ""),
        title: String(ev.title || "").slice(0, 120),
        category: String(ev.category || "general"),
        location: String(ev.location || "").slice(0, 80),
        presenters: Array.isArray(ev.presenters) ? ev.presenters.map((p) => String(p)).slice(0, 8) : []
      }));
  }

  return {
    scheduleSave,
    flushSaves,
    loadLocalWorld,
    clearLocalSave,
    sendEdit,
    fetchPropImage,
    sendMove,
    joinRoom,
    handleMessage,
    claimOrReleaseRoom,
    setAshtray,
    checkDayRollover,
    fetchLabScheduleIfMember
  };
}

export { loadSavedVehicleId, createSync };
