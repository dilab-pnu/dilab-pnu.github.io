// 311 Grand Prix entry point: mount/dispose, frame loops, tab visibility, and routing of rule events to sound, UI and net.
import { AI_GRID, ARCADE, DRAW, EXCLUDED_RACE_KEYS } from "./data.js";
import { createCircuit } from "./track.js";
import {
  advance,
  computeRank,
  createArcadeState,
  createClock,
  dispatch,
  drainEvents,
  interpolateArcade,
  raceTime,
  tickArcade
} from "./core.js";
import { createDrawState, finalizeDraw, tickDraw } from "./draw-core.js";
import { applyRaceGrid, applyRemoteSnapshot, isPlaceholderName, predictRemote } from "./remote.js";
import { createAudio } from "./audio.js";
import { clearPortraits, downloadCeremonyPng, loadPortrait } from "./ceremony.js";
import { createDrawInput, createKartInput } from "./input.js";
import * as net from "./net.js";
import { createKartView, kartPose } from "./render.js";
import { createStadiumView } from "./render-stadium.js";
import { createDrawUi, createKartUi } from "./ui.js";

const DEFAULT_TITLE = "311 Grand Prix 시험감독 결정전";
const LANE_COLORS = [
  "#0284c7", "#0d9488", "#059669", "#9f1239", "#475569", "#2563eb",
  "#0f766e", "#15803d", "#be123c", "#334155", "#0369a1", "#047857"
];
const TOUCH_FPS = 60;
const LOBBY_FPS = 30;
const HUD_INTERVAL_SEC = 0.1;
const BGM_COUNTDOWN_VOLUME = 0.22;
const BGM_RACE_VOLUME = 0.36;
const ONLINE_RESULT_MS = 1800;
const OVERTAKE_CALLOUT_GAP_MS = 1800;
const AWAY_LIMIT_MS = 30000;
const DRAW_COUNT_STEP_SEC = 0.75;
const DRAW_COUNT_LABELS = ["3", "2", "1", "GO!"];

// Choices that survive leaving and re-entering the game within one page visit
const prefs = {
  muted: false,
  roomCode: net.DEFAULT_ROOM,
  vehicle: "",
  camMode: "broadcast",
  title: DEFAULT_TITLE,
  pickMode: "bottom",
  pickCount: 2
};
let knownNpcs = null;
let activeApp = null;

const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

// --- Roster ---

const nameKey = (name) => String(name || "").replace(/\s*\(.*?\)/g, "").replace(/\s+/g, "").toLowerCase();
const withoutTitle = (name) => String(name || "").replace(/\s*\(Lab Head\)/i, "").trim();

/** Site member list joined with the 3D characters (`npcs`: face, colour, role) the host already prepared. */
function buildRoster(npcs) {
  const groups = (window.LAB_DATA && window.LAB_DATA.memberGroups) || [];
  const npcByName = new Map();
  (npcs || []).forEach((npc) => {
    [npc.nameKo, npc.name].filter(Boolean).forEach((name) => npcByName.set(nameKey(name), npc));
  });
  return groups
    .flatMap((group) => (group.members || []).map((member) => ({ group, member })))
    .map(({ group, member }) => ({
      group,
      member,
      ko: withoutTitle(member.nameKo || member.name),
      en: withoutTitle(member.name)
    }))
    .filter(({ ko, en }) => !EXCLUDED_RACE_KEYS.has(nameKey(ko)) && !EXCLUDED_RACE_KEYS.has(nameKey(en)))
    .map(({ group, member, ko, en }, i) => {
      const npc = npcByName.get(nameKey(ko)) || npcByName.get(nameKey(en)) || {};
      return {
        id: `mem_${i}`,
        nameKo: ko || en,
        nameEn: en || ko,
        isGrad: !/undergraduate/i.test(group.titleEn || ""),
        isPI: npc.role === "PI" || /강준희|junhee kang/i.test(`${ko} ${en}`),
        photo: npc.memberPhoto || member.photo || "",
        faceUrl: npc.face || member.faceUv || "",
        color: npc.color || LANE_COLORS[i % LANE_COLORS.length]
      };
    });
}

// --- Shared by both modes ---

/** rAF loop with a frame-rate cap. start() after a stop begins with dt = 0, so hidden time is never replayed. */
function createFrameLoop(getMaxFps, onFrame) {
  let raf = null;
  let last = null;
  let dueMs = 0;

  function step(ts) {
    raf = requestAnimationFrame(step);
    // 1 ms of slack: display timestamps jitter around the exact interval
    if (ts < dueMs - 1) return;
    dueMs = Math.max(dueMs + 1000 / getMaxFps(), ts);
    const dt = last === null ? 0 : (ts - last) / 1000;
    last = ts;
    onFrame(dt, performance.now());
  }

  return {
    start() {
      if (raf === null && !document.hidden) raf = requestAnimationFrame(step);
    },
    stop() {
      if (raf !== null) cancelAnimationFrame(raf);
      raf = null;
      last = null;
      dueMs = 0;
    }
  };
}

// WebGL can be unavailable or out of contexts, which is a property of the device rather than a bug here
function tryCreateView(create) {
  try {
    return create();
  } catch (err) {
    console.error("311 Grand Prix: 3D scene unavailable", err);
    return null;
  }
}

function customFaceFor(name) {
  const core = window.YHIHCore;
  return core.getCustomFaceUv() || core.lookupFaceUvByName(name) || "";
}

// --- Kart mode ---

/** Returns null when the 3D scene cannot be created. */
function createKartGame({ root, roster, audio, hostActions }) {
  const circuit = createCircuit();
  const startFrame = circuit.sample(0);
  const rivals = roster.slice(0, AI_GRID.length);
  const state = createArcadeState({ circuit, seed: randomSeed(), aiCount: rivals.length });
  const clock = createClock();
  const pose = interpolateArcade(state.prev, state.curr, 0);

  const entries = new Map(); // cid -> remote kart (remote.js)
  const kartScratch = new Map(); // cid -> reused predictRemote() output
  const karts = [];
  const lobby = { status: "offline", players: [], ready: false };
  const reads = new AbortController();
  const banner = { text: "", untilMs: 0 };

  let playerName = net.resolveInitialName();
  let nameEdited = false;
  let bestSec = net.readBestSec();
  let countdownEndMs = 0;
  let resultUntilMs = 0; // online: the finish banner stays this long before the lobby reopens
  let hudAcc = 0;
  let lastRank = 0;
  let lastOvertakeMs = -Infinity;
  let hiddenAtMs = 0;
  let awayTimer = null;
  let leftWhileAway = false;

  const ui = createKartUi(
    root,
    { vehicle: prefs.vehicle, roomCode: prefs.roomCode, muted: prefs.muted, playerName, circuit },
    {
      ...hostActions,
      onVehicle: chooseVehicle,
      onJoinRoom: joinRoom,
      onRestartSolo() {
        leaveRoom("offline");
        startSolo();
      },
      onReady: toggleReady,
      onForceStart() {
        if (lobby.ready) room.sendForceStart();
      },
      onPractice: () => leaveRoom("offline"),
      onUseItem: useItem,
      onName(raw) {
        if (!applyName(raw, true)) return;
        nameEdited = true;
        audio.play("nameSaved");
      },
      onChat: (text) => room.sendChat(text)
    }
  );
  const view = tryCreateView(() =>
    createKartView({
      canvas: ui.canvas,
      circuit,
      state,
      player: { name: playerName, vehicle: prefs.vehicle },
      rivals
    })
  );
  if (!view) {
    ui.dispose();
    return null;
  }
  const isDriving = () => state.phase !== "idle" && !state.player.finished;
  const input = createKartInput({ canvas: ui.canvas, root, isDriving, onUseItem: useItem });
  const room = net.createRoomClient({
    onStatus(status) {
      lobby.status = status;
      // Peers may leave while this client is away, so a reconnect also starts from an empty list
      if (status !== "connecting" && status !== "online") forgetPeers();
      renderLobby();
    },
    // Mid-race the run simply continues alone: rejoining would put this kart back in the lobby
    shouldReconnect: () => !isDriving(),
    onPlayers(players, source) {
      const ctx = { localCid: room.localCid, startFrame, source };
      players.forEach((p) => applyRemoteSnapshot(entries, p, performance.now(), ctx));
    },
    onLobby(players) {
      lobby.players = players;
      const me = players.find((p) => p.cid === room.localCid);
      if (me) lobby.ready = Boolean(me.ready);
      renderLobby();
    },
    onFinish(cid, finishMs) {
      if (!entries.has(cid)) return;
      const ctx = { localCid: room.localCid, startFrame, source: "lobby" };
      applyRemoteSnapshot(entries, { cid, state: "finished", finishMs }, performance.now(), ctx);
    },
    onLeave(cid) {
      entries.delete(cid);
      kartScratch.delete(cid);
    },
    onItem: (item) => dispatch(state, { type: "race_item", ...item }),
    onChat: ui.addChat,
    onChatHistory(messages) {
      ui.clearChat(); // after a reconnect the history repeats what is already shown
      messages.forEach(ui.addChat);
      if (messages.length === 0) ui.addChatNotice(`방 '${prefs.roomCode}' 대기방 채팅에 연결되었습니다.`);
    },
    onStart({ grid, endMs }) {
      const { joined, localD, humanCount } = applyRaceGrid(entries, grid, { localCid: room.localCid, startFrame });
      if (!joined) {
        renderLobby();
        return;
      }
      ui.closeDrawer();
      startRace({ gridD: localD, endMs, useAi: humanCount <= 1, online: true });
    }
  });
  const loop = createFrameLoop(
    () => (ui.isLobbyOpen() ? LOBBY_FPS : view.isTouch ? TOUCH_FPS : Infinity),
    frame
  );

  // --- Room and lobby ---

  function renderLobby() {
    ui.renderLobby({
      roomCode: prefs.roomCode,
      status: lobby.status,
      players: lobby.players,
      self: { cid: room.localCid, name: playerName, color: "#0284c7", vehicle: prefs.vehicle, ready: lobby.ready },
      inRace: isDriving() || resultUntilMs > 0,
      finished: state.player.finished
    });
  }

  function forgetPeers() {
    entries.clear();
    kartScratch.clear();
    lobby.players = [];
    lobby.ready = false;
  }

  const profile = () => ({ name: playerName, faceUv: customFaceFor(playerName), vehicle: prefs.vehicle });

  function joinRoom(rawCode) {
    prefs.roomCode = net.cleanRoomCode(rawCode);
    ui.setRoomCode(prefs.roomCode);
    ui.clearChat();
    forgetPeers();
    if (state.phase !== "idle") returnToGrid();
    room.connect(prefs.roomCode, profile);
  }

  function leaveRoom(status) {
    room.close();
    lobby.status = status;
    forgetPeers();
    renderLobby();
  }

  function toggleReady() {
    audio.primeBgm();
    if (room.isConnecting()) return;
    if (!room.isOnline()) {
      startSolo();
      return;
    }
    lobby.ready = !lobby.ready;
    room.sendReady(lobby.ready, prefs.vehicle);
    audio.play(lobby.ready ? "ready" : "unready");
    renderLobby();
  }

  function chooseVehicle(id) {
    prefs.vehicle = id;
    net.saveVehicle(id);
    view.setVehicle(id);
    ui.setVehicle(id);
    room.sendVehicle(id);
    renderLobby();
  }

  function applyName(raw, isCustom) {
    const name = String(raw).trim().slice(0, 24);
    if (isPlaceholderName(name)) return false;
    playerName = name;
    net.saveName(name, isCustom);
    view.setName(name, customFaceFor(name));
    ui.setName(name);
    room.sendProfile(profile());
    renderLobby();
    return true;
  }

  async function suggestAccountName() {
    if (!net.needsAccountName()) return;
    const name = await net.resolveAccountName(reads.signal);
    if (name && !nameEdited && !reads.signal.aborted) applyName(name, false);
  }

  // --- Race flow ---

  function clearRaceMessages() {
    banner.text = "";
    resultUntilMs = 0;
    lastRank = 0;
    lastOvertakeMs = -Infinity;
    hudAcc = HUD_INTERVAL_SEC;
    clock.acc = 0;
    view.snapCamera();
    ui.hideCallout();
  }

  function returnToGrid() {
    audio.stopBgm(300);
    dispatch(state, { type: "reset" });
    clearRaceMessages();
    renderLobby();
  }

  function startRace({ gridD, endMs, useAi, online }) {
    lobby.ready = false;
    countdownEndMs = endMs;
    const countdown = (endMs - performance.now()) / 1000;
    dispatch(state, { type: "start", gridD, countdown, useAi, online, accelHeld: input.isAccelHeld() });
    clearRaceMessages();
    audio.startBgm(BGM_COUNTDOWN_VOLUME);
    renderLobby();
  }

  function startSolo() {
    startRace({ gridD: 0, endMs: performance.now() + ARCADE.countdownSec * 1000, useAi: true, online: false });
  }

  function useItem() {
    dispatch(state, { type: "use_item" });
  }

  function showBanner(text, durationMs) {
    banner.text = text;
    banner.untilMs = performance.now() + durationMs;
  }

  function finishRace({ finishSec, rank }) {
    audio.play("fanfare");
    audio.stopBgm(700);
    room.sendFinish(finishSec);
    const isBest = !bestSec || finishSec < bestSec;
    if (isBest) {
      bestSec = finishSec;
      net.saveBestSec(finishSec);
      ui.showCallout(`NEW BEST! ${finishSec.toFixed(2)}s`, "gold");
    }
    const online = room.isOnline();
    if (online) resultUntilMs = performance.now() + ONLINE_RESULT_MS;
    showBanner(`${rank}위 FINISH! ${finishSec.toFixed(2)}s${isBest ? " · NEW BEST" : ""}`, online ? ONLINE_RESULT_MS : Infinity);
    renderLobby();
  }

  const eventHandlers = {
    countdown_tick: () => audio.play("countdown"),
    go({ rocket }) {
      audio.play("fanfare");
      audio.tuneBgm({ volume: BGM_RACE_VOLUME });
      showBanner("GO!", 700);
      if (!rocket) return;
      audio.play("boost");
      ui.showCallout("PERFECT START!", "gold");
    },
    boost: () => audio.play("boost"),
    mini_turbo({ tier }) {
      audio.play(tier === 2 ? "superTurbo" : "boost");
      if (tier === 2) ui.showCallout("SUPER MINI-TURBO!", "gold");
    },
    item_pickup: () => audio.play("pickUp"),
    shield_on: () => audio.play("chime"),
    banana_drop({ s, d }) {
      audio.play("throwItem");
      room.sendItem("banana", s, d);
    },
    banana_hit({ target, blocked, s, d }) {
      if (target !== "player") return;
      audio.play(blocked ? "chime" : "spin");
      // Peers still show this banana until they are told it is gone
      room.sendItem("banana_hit", s, d);
    },
    kart_bump: () => audio.play("kartBump"),
    wall_bump: () => audio.play("wallBump"),
    lap({ lap }) {
      audio.play("chime");
      audio.tuneBgm({ rate: 1.1 });
      showBanner(`FINAL LAP! (${lap}/${ARCADE.laps})`, 1100);
    },
    finish: finishRace,
    ai_finish() {}
  };

  // --- Frame ---

  function predictKarts(nowMs) {
    karts.length = 0;
    entries.forEach((entry, cid) => {
      const kart = predictRemote(entry, nowMs, room.getRttMs(), kartScratch.get(cid));
      kartScratch.set(cid, kart);
      karts.push(kart);
    });
  }

  const tick = () => tickArcade(state, input.read(), karts);

  /** Advances the rules for this frame and returns the interpolation factor. */
  function simulate(dt, nowMs) {
    if (state.phase === "countdown") {
      const remaining = (countdownEndMs - nowMs) / 1000;
      dispatch(state, { type: "countdown", remaining, accelHeld: input.isAccelHeld() });
      if (state.phase !== "racing") return 0;
      // The part of this frame after GO belongs to the race
      clock.acc = 0;
      return advance(clock, -remaining, tick).alpha;
    }
    if (state.phase !== "racing") return 0;
    if (state.online) dispatch(state, { type: "wall_clock", elapsed: (nowMs - countdownEndMs) / 1000 });
    return advance(clock, dt, tick).alpha;
  }

  function bannerText(nowMs) {
    if (state.phase === "countdown") return String(Math.min(3, Math.max(1, Math.ceil(state.countdown))));
    if (state.player.wrongWay && isDriving()) return "↩ 역주행! 반대 방향입니다";
    return nowMs < banner.untilMs ? banner.text : "";
  }

  function updateHud(nowMs) {
    const { player } = state;
    const { rank, total } = computeRank(state);
    ui.updateHud({ player, rank, total, timeSec: player.finished ? player.finishSec : raceTime(state) });
    ui.drawMinimap(player, state.ai, karts);
    if (state.phase !== "racing" || player.finished || state.simTime <= 1.5) return;
    if (rank < lastRank && nowMs - lastOvertakeMs >= OVERTAKE_CALLOUT_GAP_MS) {
      lastOvertakeMs = nowMs;
      ui.showCallout(`▲ ${rank}위 추월!`, "primary");
      audio.play("overtake");
    }
    lastRank = rank;
  }

  function frame(dt, nowMs) {
    if (!root.isConnected) {
      disposeDILabProctorRace();
      return;
    }
    const { player } = state;
    predictKarts(nowMs);
    const alpha = simulate(dt, nowMs);
    drainEvents(state).forEach((event) => {
      view.showEvent(event);
      eventHandlers[event.type](event);
    });
    // Nothing is sent after the finish line, so the relay keeps this kart "finished"
    if (isDriving()) room.sendState(dt, state.player, state.curr.player.yaw, kartPose(state.player), prefs.vehicle);
    if (resultUntilMs > 0 && nowMs >= resultUntilMs) {
      resultUntilMs = 0;
      renderLobby();
    }

    ui.setBanner(bannerText(nowMs));
    hudAcc += dt;
    if (hudAcc >= HUD_INTERVAL_SEC) {
      hudAcc %= HUD_INTERVAL_SEC;
      updateHud(nowMs);
    }

    const orbit = state.phase === "idle" || (player.finished && ui.isLobbyOpen());
    const speedLevel = player.finished ? 0 : player.boostTimer > 0 ? 2 : player.miniTurboTimer > 0 ? 1 : 0;
    ui.setSpeedLines(orbit ? 0 : speedLevel);
    view.render({
      pose: interpolateArcade(state.prev, state.curr, alpha, pose),
      entries,
      karts,
      orbit,
      racingOnly: isDriving(),
      speedLevel,
      dt,
      nowSec: nowMs / 1000
    });
  }

  function pause() {
    loop.stop();
    input.clear();
    hiddenAtMs = performance.now();
    if (!room.isOnline() && !room.isConnecting()) return;
    // A kart parked in a background tab would keep the whole room waiting
    awayTimer = setTimeout(() => {
      leftWhileAway = true;
      leaveRoom("away");
      if (state.phase !== "idle") returnToGrid();
    }, AWAY_LIMIT_MS);
  }

  function resume() {
    clearTimeout(awayTimer);
    // Online the start time is shared with everyone; alone, the countdown simply waits
    if (!state.online) countdownEndMs += performance.now() - hiddenAtMs;
    if (leftWhileAway) showBanner("오래 자리를 비워 방에서 나왔습니다", 3500);
    leftWhileAway = false;
    clock.acc = 0;
    dispatch(state, { type: "snap" });
    loop.start();
  }

  hudAcc = HUD_INTERVAL_SEC;
  joinRoom(prefs.roomCode);
  suggestAccountName();
  loop.start();

  return {
    pause,
    resume,
    applyQuality: view.applyQuality,
    dispose() {
      loop.stop();
      clearTimeout(awayTimer);
      reads.abort();
      room.close();
      input.dispose();
      ui.dispose();
      view.dispose();
    }
  };
}

// --- Quick draw ---

function createDrawGame({ root, roster, audio, selectedIds, hostActions }) {
  const clock = createClock();
  const store = { history: net.readLocalHistory(), notice: "" };
  let phase = "setup"; // setup | countdown | running | finished
  let draw = null;
  let view = null;
  let logs = [];
  let record = null;
  let fastForward = false;
  let countdownSec = 0;
  let countdownStep = -1;
  let lastCalloutMs = -Infinity;
  let hudAcc = 0;

  const isBusy = () => phase === "countdown" || phase === "running";
  const findRecord = (id) => store.history.find((item) => String(item.id) === id);
  const download = (item) => downloadCeremonyPng(item, findPhoto);

  const ui = createDrawUi(
    root,
    { roster, title: prefs.title, pickMode: prefs.pickMode, pickCount: prefs.pickCount, camMode: prefs.camMode, muted: prefs.muted },
    {
      ...hostActions,
      onStart: startCountdown,
      onSelect(which) {
        selectedIds.clear();
        const chosen = which === "none" ? [] : which === "grad" ? roster.filter((m) => m.isGrad) : roster;
        chosen.forEach((m) => selectedIds.add(m.id));
        onLineupChange();
      },
      onToggleMember(id) {
        if (!selectedIds.delete(id)) selectedIds.add(id);
        onLineupChange();
      },
      onTitle(title) {
        prefs.title = title;
      },
      onPickMode(mode) {
        prefs.pickMode = mode;
        onRulesChange();
      },
      onPickCount(count) {
        prefs.pickCount = count;
        onRulesChange();
      },
      onCamera(mode) {
        prefs.camMode = mode;
      },
      onDownloadLatest: () => download(record),
      onDownloadRecord: (id) => download(findRecord(id)),
      onDeleteRecord: (id) => history.remove(id)
    }
  );
  view = tryCreateView(() => createStadiumView({ canvas: ui.canvas }));
  const history = net.createHistoryClient({
    onChange(patch) {
      if ("saveStatus" in patch) ui.setSaveStatus(patch.saveStatus);
      if (!("history" in patch) && !("notice" in patch)) return;
      Object.assign(store, { history: patch.history ?? store.history, notice: patch.notice ?? store.notice });
      ui.renderHistory(store);
    }
  });
  const input = createDrawInput({ button: ui.fastForwardButton, isBusy, onFastForward: setFastForward });
  const loop = createFrameLoop(() => (view && view.isTouch ? TOUCH_FPS : Infinity), frame);

  // Old records may lack a photo; the current roster usually still has the person
  function findPhoto(nameKo, nameEn) {
    const keys = [nameKo, nameEn].filter(Boolean).map(nameKey);
    const person = roster.find((m) => keys.includes(nameKey(m.nameKo)) || keys.includes(nameKey(m.nameEn)));
    return person ? person.photo : "";
  }

  // --- Setup ---

  function createLineup() {
    const title = prefs.title.trim() || DEFAULT_TITLE;
    const chosen = roster.filter((m) => selectedIds.has(m.id));
    draw = createDrawState(chosen, { title, pickMode: prefs.pickMode, pickCount: prefs.pickCount }, randomSeed());
  }

  function showLineup(ticker) {
    createLineup();
    record = null;
    logs = [];
    ui.clearResults();
    ui.clearCallout();
    ui.renderSetup(phase, selectedIds);
    ui.renderRace(draw);
    ui.renderTicker([ticker]);
    if (view) view.setRunners(draw.runners);
  }

  function onLineupChange() {
    phase = "setup";
    const count = selectedIds.size;
    showLineup(
      count >= 2
        ? { time: "READY", kind: "grid", text: `${count}명의 선수가 311동 스타디움 출발선에 대기 중입니다. START를 눌러 주세요.` }
        : { time: "WAIT", kind: "grid", text: "위 명단에서 참가자를 선택하거나 [전체 선택]을 눌러 레이스를 준비하세요." }
    );
  }

  // After a race the shown result keeps the rules it was run with
  function onRulesChange() {
    if (phase !== "setup") return;
    createLineup();
    ui.renderRace(draw);
  }

  // --- Race ---

  function startCountdown() {
    if (isBusy() || selectedIds.size < 2) return;
    phase = "countdown";
    countdownSec = 0;
    countdownStep = -1;
    showLineup({ time: "READY", kind: "grid", text: `${selectedIds.size}명의 선수가 출발선에 정렬했습니다. 카운트다운 시작!` });
    draw.runners.forEach((runner) => loadPortrait(runner.photo));
    if (view) view.snapCamera();
    ui.scrollToArena();
    audio.startBgm(BGM_COUNTDOWN_VOLUME);
  }

  function stepCountdown(dt) {
    countdownSec += dt;
    const step = Math.floor(countdownSec / DRAW_COUNT_STEP_SEC);
    if (step === countdownStep) return;
    countdownStep = step;
    if (step < DRAW_COUNT_LABELS.length) {
      const label = DRAW_COUNT_LABELS[step];
      ui.setCountdown(label);
      audio.play(label === "GO!" ? "drawGo" : "drawCount");
      return;
    }
    phase = "running";
    clock.acc = 0;
    hudAcc = 0;
    lastCalloutMs = -Infinity;
    ui.setCountdown("");
    ui.renderSetup(phase, selectedIds);
    audio.tuneBgm({ volume: BGM_RACE_VOLUME });
    log("출발! 311동 스타디움 300m 스프린트 시작!", "start");
  }

  const bgmRate = () => (fastForward ? 1.24 : draw.spurtCalled ? 1.12 : 1);

  function setFastForward(active) {
    const next = active && phase === "running";
    if (fastForward === next) return;
    fastForward = next;
    ui.setFastForward(next);
    audio.tuneBgm({ rate: bgmRate() });
  }

  function log(text, kind) {
    logs = [{ time: `${draw.elapsed.toFixed(1)}s`, kind, text }, ...logs].slice(0, 3);
    ui.renderTicker(logs);
  }

  function callout(title, sub, kind) {
    lastCalloutMs = performance.now();
    ui.showCallout(title, sub, kind);
  }

  const eventHandlers = {
    spurt() {
      callout("LAST SPURT!", "결승선 직전 막판 스퍼트", "spurt");
      audio.tuneBgm({ rate: bgmRate() });
    },
    runner_boost(_, { nameKo }) {
      log(`${nameKo} 부스트 발동! 폭풍 질주!`, "boost");
      audio.play("drawBoost");
    },
    runner_trip(_, { nameKo }) {
      log(`${nameKo} 헛디뎌 넘어졌다!`, "trip");
      audio.play("drawTrip");
    },
    lead_change(_, { nameKo }) {
      if (performance.now() - lastCalloutMs > 1800) callout("LEAD CHANGE", `${nameKo} 선두 역전!`, "lead");
    },
    runner_finish({ id, rank, finishTime }, { nameKo }) {
      const time = `${finishTime.toFixed(2)}s`;
      if (rank > 1) {
        log(`${rank}등: ${nameKo} (${time})`, "info");
        return;
      }
      log(`1등 결승선 통과: ${nameKo} (${time})`, "finish");
      callout("1ST FINISH!", `${nameKo} · ${time}`, "finish");
      audio.play("drawFinish");
      if (view) view.celebrate(id);
    }
  };

  function finishRace() {
    setFastForward(false);
    audio.stopBgm(650);
    phase = "finished";
    record = { ...finalizeDraw(draw), createdAt: new Date().toISOString() };
    if (record.photoFinish) {
      callout("PHOTO FINISH!", `${DRAW.photoFinishSec.toFixed(2)}초 이내 초박빙 결승`, "finish");
    } else {
      callout("RACE COMPLETE", `1등 ${record.rankings[0].nameKo} · ${record.durationSec.toFixed(2)}s`, "finish");
    }
    ui.renderSetup(phase, selectedIds);
    ui.renderRace(draw);
    ui.showResults(record, draw.pickMode);
    history.save(record);
  }

  /** Advances the rules for this frame and returns the interpolation factor. */
  function simulate(dt) {
    if (phase === "countdown") stepCountdown(dt);
    if (phase !== "running") return 1;
    const { alpha } = advance(clock, dt, () => tickDraw(draw), fastForward ? DRAW.fastForwardRate : 1);
    drainEvents(draw).forEach((event) => {
      eventHandlers[event.type](event, draw.runners.find((r) => r.id === event.id));
    });
    hudAcc += dt;
    if (hudAcc >= HUD_INTERVAL_SEC) {
      hudAcc %= HUD_INTERVAL_SEC;
      ui.renderRace(draw);
    }
    if (draw.done) finishRace();
    return alpha;
  }

  function frame(dt, nowMs) {
    if (!root.isConnected) {
      disposeDILabProctorRace();
      return;
    }
    const alpha = simulate(dt);
    if (!view || (!isBusy() && !view.isOnScreen())) return;
    view.render({
      phase,
      draw,
      alpha,
      camMode: prefs.camMode,
      fastForward,
      // Particles and camera follow the action, so they speed up with it
      dt: fastForward ? dt * DRAW.fastForwardRate : dt,
      nowSec: nowMs / 1000
    });
  }

  onLineupChange();
  ui.renderHistory(store);
  history.load();
  loop.start();

  return {
    showCallout: ui.showCallout,
    pause() {
      loop.stop();
      input.clear();
    },
    resume() {
      clock.acc = 0;
      loop.start();
    },
    applyQuality(level) {
      if (view) view.applyQuality(level);
    },
    dispose() {
      loop.stop();
      history.dispose();
      input.dispose();
      ui.dispose();
      if (view) view.dispose();
    }
  };
}

// --- Mount / dispose ---

function mountApp(root) {
  const audio = createAudio(() => prefs.muted);
  const context = {
    root,
    audio,
    roster: buildRoster(knownNpcs),
    selectedIds: new Set(),
    hostActions: {
      onMode: switchMode,
      onExit() {
        disposeDILabProctorRace();
        if (typeof window.__dilabExitPlaygroundGame === "function") window.__dilabExitPlaygroundGame();
      },
      onToggleGraphics() {
        const core = window.YHIHCore;
        const level = core.getGraphicsQuality() === "low" ? "high" : "low";
        core.setGraphicsQuality(level);
        game.applyQuality(level);
      },
      onToggleSound() {
        prefs.muted = !prefs.muted;
        if (prefs.muted) audio.pauseAll();
        else audio.resumeAll();
        return prefs.muted;
      }
    }
  };
  let mode = "";
  let game = null;

  function showMode(next) {
    if (game) game.dispose();
    audio.stopBgm();
    mode = next;
    game = next === "arcade" ? createKartGame(context) : createDrawGame(context);
    if (game) return;
    showMode("draw");
    game.showCallout("3D 화면을 열 수 없습니다", "이 기기에서는 빠른 뽑기만 이용할 수 있습니다.", "lead");
  }

  function switchMode(next) {
    if (next === mode) return;
    // Must run inside the click that asked for it
    if (next === "arcade" && !document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    showMode(next);
  }

  function onVisibilityChange() {
    if (document.hidden) {
      game.pause();
      audio.pauseAll();
    } else {
      audio.resumeAll();
      game.resume();
    }
  }

  showMode("arcade");
  document.addEventListener("visibilitychange", onVisibilityChange);

  return {
    dispose() {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      game.dispose();
      audio.dispose();
      clearPortraits();
    }
  };
}

/** opts.npcs: 3D characters prepared by the host; remembered for later mounts that omit them. */
export function initDILabProctorRace(rootEl, opts) {
  disposeDILabProctorRace();
  if (opts && Array.isArray(opts.npcs)) knownNpcs = opts.npcs;
  if (!prefs.vehicle) prefs.vehicle = net.readSavedVehicle();
  activeApp = mountApp(rootEl);
}

export function disposeDILabProctorRace() {
  if (!activeApp) return;
  const app = activeApp;
  activeApp = null;
  app.dispose();
}

// The site shell still looks these up on window
if (typeof window !== "undefined") {
  window.initDILabProctorRace = initDILabProctorRace;
  window.disposeDILabProctorRace = disposeDILabProctorRace;
}
