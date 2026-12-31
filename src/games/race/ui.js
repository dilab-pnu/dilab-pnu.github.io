// DOM layer: templates, HUD, lobby, quick-draw panels, history. Reports clicks through `actions`, holds no game rules.
import { ARCADE, DRAW, VEHICLES } from "./data.js";
import { isPhotoFinishRecord } from "./draw-core.js";
import { isPlaceholderName } from "./remote.js";
import { formatTimestamp } from "./ceremony.js";
import { createListeners } from "./input.js";

const ARCADE_VIEWPORT =
  "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover";
const DRAW_VIEWPORT = "width=device-width, initial-scale=1.0, viewport-fit=cover";
const SPEED_TO_KMH = 5.2; // arcade speedometer, not a unit conversion
const KART_CALLOUT_MS = 1450;
const DRAW_CALLOUT_MS = 2200;
const CHAT_LIMIT = 40;
const VEHICLE_NAMES = new Map(VEHICLES.map((v) => [v.id, v.name]));
const ITEM_LABELS = { nitro: "니트로 사용", banana: "바나나 투척", shield: "쉴드 발동" };
const LOG_LABELS = { boost: "BOOST", trip: "STUMBLE", finish: "1ST", start: "START", info: "INFO", grid: "GRID" };

// --- DOM helpers ---

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);
const sec2 = (value) => Number(value || 0).toFixed(2);
const when = (condition, html) => (condition ? html : "");

// HUD values are written several times a second, so unchanged ones must not touch the DOM
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function setDisplay(el, display) {
  if (el.style.display !== display) el.style.display = display;
}

const renderedHtml = new WeakMap();
function setHtml(el, html) {
  if (renderedHtml.get(el) === html) return;
  renderedHtml.set(el, html);
  el.innerHTML = html;
}

function setSpeedLines(el, level) {
  el.classList.toggle("is-on", level >= 1);
  el.classList.toggle("is-strong", level >= 2);
}

const graphicsLabel = () => (window.YHIHCore.getGraphicsQuality() === "low" ? "그래픽: 가벼움" : "그래픽: PBR");
const soundLabel = (muted) => (muted ? "BGM·SFX Off" : "BGM·SFX On");
const fullscreenLabel = () => (document.fullscreenElement ? "창모드" : "전체화면");

function setPageMode(immersive) {
  document.body.classList.toggle("pg-immersive-active", immersive);
  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport) viewport.setAttribute("content", immersive ? ARCADE_VIEWPORT : DRAW_VIEWPORT);
}

function toggleFullscreen() {
  const request = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
  if (request) request.catch(() => {});
}

/** Lookup by id inside the mounted root. */
const finder = (root) => (id) => root.querySelector(`#${id}`);

// Mode switch, exit, graphics and sound buttons exist in both templates
function bindCommonControls(root, listeners, actions) {
  const find = finder(root);
  root.querySelectorAll("[data-race-mode]").forEach((btn) => {
    listeners.on(btn, "click", () => actions.onMode(btn.getAttribute("data-race-mode")));
  });
  const exit = find("pg-back-to-hub");
  exit.dataset.raceBound = "1"; // tells the site shell not to handle this button as well
  listeners.on(exit, "click", actions.onExit);
  const graphics = find("race-gfx-btn");
  listeners.on(graphics, "click", () => {
    actions.onToggleGraphics();
    graphics.textContent = graphicsLabel();
  });
  const sound = find("race-sfx-btn");
  listeners.on(sound, "click", () => {
    sound.textContent = soundLabel(actions.onToggleSound());
  });
}

// --- Kart mode ---

function kartTemplate({ vehicle, roomCode, muted }) {
  const options = VEHICLES.map(
    (v) => `<option value="${v.id}" ${when(v.id === vehicle, "selected")}>${esc(v.name)}</option>`
  );
  const kartButtons = VEHICLES.map(
    (v) =>
      `<button type="button" class="pg-hud-btn arcade-lobby-kart-btn ${when(v.id === vehicle, "is-selected")}" data-kart-id="${v.id}">${esc(v.name)}</button>`
  );
  return `
    <div class="race-arcade-fullscreen">
      <canvas id="arcade-race-canvas"></canvas>
      <div class="race-speedlines" id="arcade-speedlines" aria-hidden="true"></div>

      <div class="race-fs-hud-top">
        <div class="race-fs-hud-group">
          <button type="button" class="pg-hud-btn pg-exit-btn" id="pg-back-to-hub" aria-label="허브로 나가기">&larr; 나가기</button>
          <div class="race-mode-seg" role="group" aria-label="게임 모드 선택">
            <button type="button" class="race-seg-btn active" data-race-mode="arcade">카트 레이싱</button>
            <button type="button" class="race-seg-btn" data-race-mode="draw">빠른 뽑기</button>
          </div>
          <button type="button" class="pg-hud-btn" id="arcade-settings-btn" aria-haspopup="dialog">설정 · 방</button>
        </div>
        <div class="race-fs-hud-group race-fs-telemetry-group">
          <div class="race-fs-telemetry mono">
            <span class="race-tel-rank" id="arcade-hud-rank">1/6위</span>
            <span class="race-tel-lap" id="arcade-hud-lap">LAP 1/${ARCADE.laps}</span>
            <span class="race-tel-speed" id="arcade-hud-speed">0 km/h</span>
            <span class="race-tel-n2o">
              <span id="arcade-hud-boost">N2O 50%</span>
              <span class="race-n2o-track" aria-hidden="true"><span class="race-n2o-fill" id="arcade-boost-fill" style="width:50%;"></span></span>
            </span>
            <span class="race-tel-timer" id="arcade-hud-timer">0.00s</span>
            <span class="race-tel-online" id="arcade-hud-online">연결 중</span>
          </div>
        </div>
      </div>

      <div class="race-fs-drawer" id="arcade-settings-drawer" role="dialog" aria-label="카트 및 멀티방 설정">
        <div class="race-drawer-hdr">
          <strong>설정 · 멀티 방</strong>
          <button type="button" id="arcade-settings-close" class="race-drawer-close" aria-label="설정 닫기">✕</button>
        </div>
        <label for="arcade-vehicle-sel">카트 / 탈것 (성능 동일 · 외형 선택)</label>
        <select id="arcade-vehicle-sel">${options.join("")}</select>
        <label for="arcade-room-input">실시간 멀티 방 코드</label>
        <div class="race-drawer-room-row">
          <input type="text" id="arcade-room-input" maxlength="24" value="${esc(roomCode)}" placeholder="lab1" spellcheck="false">
          <button type="button" class="pg-hud-btn race-btn-primary" id="arcade-ws-join-btn">접속</button>
        </div>
        <div class="mono race-drawer-status" id="arcade-ws-status">오프라인 (AI 대전)</div>
        <button type="button" class="pg-hud-btn race-btn-subtle" id="arcade-drawer-restart-btn" style="width:100%;margin-bottom:10px;border-radius:10px;">혼자 다시 출발 (AI 연습)</button>
        <div class="race-drawer-utils">
          <button type="button" class="pg-hud-btn" id="race-gfx-btn">${graphicsLabel()}</button>
          <button type="button" class="pg-hud-btn" id="race-fs-btn">${fullscreenLabel()}</button>
          <button type="button" class="pg-hud-btn" id="race-sfx-btn">${soundLabel(muted)}</button>
        </div>
      </div>

      <div class="race-lobby-card" id="arcade-lobby-card" role="dialog" aria-label="레이스 대기룸">
        <div class="race-lobby-head">
          <div class="race-lobby-head-text">
            <div class="race-lobby-title" id="arcade-lobby-title"></div>
            <div class="race-lobby-sub" id="arcade-lobby-sub"></div>
          </div>
          <button type="button" class="pg-hud-btn race-lobby-solo-btn" id="arcade-lobby-offline-btn">혼자 연습</button>
        </div>
        <div class="race-lobby-list" id="arcade-lobby-list"></div>
        <form id="arcade-lobby-name-form" class="race-lobby-inline-form" autocomplete="off">
          <label for="arcade-lobby-name-input" class="race-lobby-field-lbl">이름</label>
          <input type="text" id="arcade-lobby-name-input" maxlength="24" placeholder="닉네임 입력" autocomplete="off" spellcheck="false">
          <button type="submit" class="pg-hud-btn race-btn-subtle">변경</button>
        </form>
        <div class="race-lobby-kart-picker" id="arcade-lobby-kart-picker" role="group" aria-label="카트 선택">${kartButtons.join("")}</div>
        <div id="arcade-lobby-chat-wrap" class="race-lobby-chat">
          <div id="arcade-lobby-chat-log" class="race-lobby-chat-log" aria-live="polite"></div>
          <form id="arcade-lobby-chat-form" class="race-lobby-inline-form" autocomplete="off">
            <input type="text" id="arcade-lobby-chat-input" maxlength="140" placeholder="대기방 채팅..." autocomplete="off">
            <button type="submit" class="pg-hud-btn race-btn-primary" id="arcade-lobby-chat-send">전송</button>
          </form>
        </div>
        <div class="race-lobby-actions">
          <button type="button" class="pg-hud-btn race-lobby-ready-btn" id="arcade-ready-btn"></button>
          <button type="button" class="pg-hud-btn race-lobby-force-btn" id="arcade-force-start-btn" style="display:none;"></button>
        </div>
      </div>

      <canvas id="arcade-minimap" class="race-arcade-minimap" width="120" height="120" aria-hidden="true"></canvas>
      <div id="arcade-callout" class="race-callout-pill" aria-live="polite"></div>
      <div id="arcade-overlay-msg" class="race-overlay-banner" aria-live="assertive"></div>

      <div class="race-fs-bottom">
        <div class="race-fs-start-row">
          <button type="button" class="pg-hud-btn race-btn-primary race-start-pill" id="arcade-start-btn"></button>
        </div>
        <div class="race-fs-drive-deck">
          <div class="race-steer-pad" role="group" aria-label="좌우 조향">
            <button type="button" class="pg-hud-btn race-pad-btn race-steer-btn" data-arcade-key="ArrowLeft" aria-label="좌회전">&larr;</button>
            <button type="button" class="pg-hud-btn race-pad-btn race-steer-btn" data-arcade-key="ArrowRight" aria-label="우회전">&rarr;</button>
          </div>
          <div class="race-pedal-pad" role="group" aria-label="주행 제어">
            <button type="button" class="pg-hud-btn race-pad-btn race-brake-btn" data-arcade-key="ArrowDown">브레이크</button>
            <button type="button" class="pg-hud-btn race-pad-btn race-drift-btn" data-arcade-key="ShiftLeft">드리프트</button>
            <button type="button" class="pg-hud-btn race-pad-btn race-boost-btn" id="arcade-item-btn">부스터 50%</button>
          </div>
        </div>
        <div class="pg-key-hints">
          자동 가속 · <kbd>A</kbd><kbd>D</kbd> / 드래그 조향 · <kbd>S</kbd> 브레이크 · <kbd>Shift</kbd> 드리프트 · <kbd>Space</kbd> 부스터/아이템
        </div>
      </div>
    </div>
  `;
}

function lobbyBadge(player) {
  if (player.ready) return `<span class="race-lobby-badge ready">준비 완료</span>`;
  if (player.state === "racing") return `<span class="race-lobby-badge racing">주행 중</span>`;
  if (player.state === "finished" && player.finishMs > 0) {
    return `<span class="race-lobby-badge done mono">${sec2(player.finishMs / 1000)}s</span>`;
  }
  return `<span class="race-lobby-badge wait">대기</span>`;
}

function lobbyRow(player, isMe) {
  const name = isPlaceholderName(player.name) ? "레이서" : player.name;
  return `
    <div class="race-lobby-row ${when(isMe, "is-me")}">
      <div class="race-lobby-player">
        <span class="race-lobby-dot" style="background:${esc(player.color || "#38bdf8")};"></span>
        <span class="race-lobby-name">${esc(name)}${when(isMe, " (나)")}</span>
        <span class="race-lobby-veh">${esc(VEHICLE_NAMES.get(player.vehicle) || "카트")}</span>
      </div>
      ${lobbyBadge(player)}
    </div>`;
}

const ROOM_STATUS = {
  connecting: (room) => `방 '${room}' 연결 중...`,
  reconnecting: (room) => `방 '${room}' 연결이 끊겨 다시 접속하는 중...`,
  online: (room) => `대기룸 '${room}' 접속됨`,
  offline: () => "오프라인 (AI 대전)",
  failed: () => "연결 실패 — AI 대전",
  unconfigured: () => "멀티플레이 서버 주소가 설정되지 않았습니다.",
  away: () => "화면을 오래 벗어나 방에서 나왔습니다. [접속]을 눌러 다시 들어가세요."
};

const isConnecting = (status) => status === "connecting" || status === "reconnecting";

// Pale nickname colours are unreadable on the light chat panel and fall back to the site blue
function chatInk(color) {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(color || ""));
  if (!hex) return "var(--g-pnu-blue, #005bac)";
  const [r, g, b] = hex.slice(1).map((part) => parseInt(part, 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 145 ? color : "var(--g-pnu-blue, #005bac)";
}

/**
 * options: { vehicle, roomCode, muted, playerName, circuit }
 * actions: onMode(mode), onExit(), onToggleGraphics(), onToggleSound() -> muted, onVehicle(id), onJoinRoom(code),
 *          onRestartSolo(), onReady(), onForceStart(), onPractice(), onUseItem(), onName(name), onChat(text) -> sent
 */
export function createKartUi(root, options, actions) {
  setPageMode(true);
  root.className = "race-immersive-root";
  root.innerHTML = kartTemplate(options);

  const find = finder(root);
  const listeners = createListeners();
  const hud = {
    rank: find("arcade-hud-rank"),
    lap: find("arcade-hud-lap"),
    speed: find("arcade-hud-speed"),
    boost: find("arcade-hud-boost"),
    boostFill: find("arcade-boost-fill"),
    timer: find("arcade-hud-timer"),
    online: find("arcade-hud-online"),
    item: find("arcade-item-btn")
  };
  const lobby = {
    card: find("arcade-lobby-card"),
    title: find("arcade-lobby-title"),
    sub: find("arcade-lobby-sub"),
    list: find("arcade-lobby-list"),
    ready: find("arcade-ready-btn"),
    force: find("arcade-force-start-btn")
  };
  const startButton = find("arcade-start-btn");
  const banner = find("arcade-overlay-msg");
  const callout = find("arcade-callout");
  const drawer = find("arcade-settings-drawer");
  const speedLines = find("arcade-speedlines");
  const vehicleSelect = find("arcade-vehicle-sel");
  const roomInput = find("arcade-room-input");
  const nameInput = find("arcade-lobby-name-input");
  const chatInput = find("arcade-lobby-chat-input");
  const chatLog = find("arcade-lobby-chat-log");
  const minimap = find("arcade-minimap");
  const mapCtx = minimap.getContext("2d");
  const mapX = (x) => minimap.width / 2 + x * 0.62;
  const mapY = (z) => 14 + z * 0.62;
  const roadPath = new Path2D();
  options.circuit.points.forEach((p) => roadPath.lineTo(mapX(p.x), mapY(p.z)));
  roadPath.closePath();
  let calloutTimer = null;

  nameInput.value = options.playerName;
  bindCommonControls(root, listeners, actions);
  const closeDrawer = () => drawer.classList.remove("open");
  listeners.on(find("arcade-settings-btn"), "click", () => drawer.classList.toggle("open"));
  listeners.on(find("arcade-settings-close"), "click", closeDrawer);
  const fullscreen = find("race-fs-btn");
  listeners.on(fullscreen, "click", toggleFullscreen);
  listeners.on(document, "fullscreenchange", () => setText(fullscreen, fullscreenLabel()));
  listeners.on(vehicleSelect, "change", () => actions.onVehicle(vehicleSelect.value));
  root.querySelectorAll("[data-kart-id]").forEach((btn) => {
    listeners.on(btn, "click", () => actions.onVehicle(btn.getAttribute("data-kart-id")));
  });
  listeners.on(find("arcade-ws-join-btn"), "click", () => {
    closeDrawer();
    actions.onJoinRoom(roomInput.value);
  });
  listeners.on(find("arcade-drawer-restart-btn"), "click", () => {
    closeDrawer();
    actions.onRestartSolo();
  });
  listeners.on(startButton, "click", actions.onReady);
  listeners.on(lobby.ready, "click", actions.onReady);
  listeners.on(lobby.force, "click", actions.onForceStart);
  listeners.on(find("arcade-lobby-offline-btn"), "click", actions.onPractice);
  // A second finger produces no click while the first one steers, so react to the press itself
  listeners.on(hud.item, "pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    actions.onUseItem();
  });
  // detail 0 = activated by keyboard or assistive technology, which sends no pointerdown
  listeners.on(hud.item, "click", (e) => {
    if (e.detail === 0) actions.onUseItem();
  });
  listeners.on(find("arcade-lobby-name-form"), "submit", (e) => {
    e.preventDefault();
    e.stopPropagation();
    actions.onName(nameInput.value);
  });
  listeners.on(find("arcade-lobby-chat-form"), "submit", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const message = chatInput.value.trim().slice(0, 140);
    if (message && actions.onChat(message)) chatInput.value = "";
  });

  function addChatRow(row) {
    chatLog.appendChild(row);
    while (chatLog.children.length > CHAT_LIMIT) chatLog.firstChild.remove();
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  function dot(x, z, radius, color) {
    mapCtx.fillStyle = color;
    mapCtx.beginPath();
    mapCtx.arc(mapX(x), mapY(z), radius, 0, Math.PI * 2);
    mapCtx.fill();
  }

  // The start button stands in for the lobby card whenever the card is closed
  function renderStartButton({ status, ready, inRace, finished }, othersRacing) {
    setDisplay(startButton, inRace || lobby.card.classList.contains("open") ? "none" : "inline-flex");
    const online = status === "online";
    const connecting = isConnecting(status);
    startButton.disabled = connecting || (online && othersRacing);
    startButton.classList.toggle("is-secondary", connecting || (online && (ready || othersRacing)));
    let label = finished ? "다시 달리기 (AI)" : "혼자 바로 출발 (AI)";
    if (connecting) label = "대기룸 연결 중...";
    else if (online) label = othersRacing ? "레이스 진행 중..." : ready ? "준비 취소" : "준비 완료 (READY)";
    setText(startButton, label);
  }

  return {
    canvas: find("arcade-race-canvas"),
    isLobbyOpen: () => lobby.card.classList.contains("open"),
    closeDrawer,

    /**
     * view: { roomCode, status, players, self: { cid, name, color, vehicle, ready }, inRace, finished }
     * The local row always shows local values, so a late server list cannot flicker over them.
     */
    renderLobby(view) {
      const { status, self, players, inRace } = view;
      const online = status === "online";
      const connecting = isConnecting(status);
      const known = players.some((p) => p.cid === self.cid);
      const list = (known ? players : [{ state: "lobby", ...self }, ...players]).map((p) =>
        p.cid === self.cid ? { ...p, ...self, color: p.color || self.color } : p
      );
      const total = list.length;
      const readyCount = list.filter((p) => p.ready).length;
      const othersRacing = list.some((p) => p.cid !== self.cid && p.state === "racing");

      lobby.card.classList.toggle("open", !inRace && (online || connecting));
      setText(lobby.title, `대기룸 · ${view.roomCode}`);
      let sub = `전원 준비 시 자동 출발 (${readyCount} / ${total}명 준비)`;
      if (status === "reconnecting") sub = "연결이 끊겨 다시 접속하는 중...";
      else if (!online) sub = "실시간 대기룸 연결 중...";
      else if (othersRacing) sub = "다른 플레이어 주행 중 · 끝나면 출발하거나 혼자 연습을 누르세요.";
      else if (total <= 1) sub = "1명 접속 중 · 준비 완료 시 AI 카트와 바로 출발합니다.";
      setText(lobby.sub, sub);
      setHtml(lobby.list, list.map((p) => lobbyRow(p, p.cid === self.cid)).join(""));

      lobby.ready.disabled = !online || othersRacing;
      lobby.ready.classList.toggle("is-ready", self.ready);
      let readyLabel = self.ready ? "준비 취소 (대기 중)" : "준비 완료 (READY)";
      if (!online) readyLabel = "연결 중...";
      else if (othersRacing) readyLabel = "현재 레이스 종료 대기 중";
      setText(lobby.ready, readyLabel);

      const canForce = online && !othersRacing && total >= 2 && self.ready && readyCount < total;
      setDisplay(lobby.force, canForce ? "inline-flex" : "none");
      setText(lobby.force, readyCount > 1 ? `준비된 ${readyCount}명만 바로 출발` : "대기 무시하고 혼자 출발 (AI)");

      hud.online.classList.toggle("is-offline", !online);
      setText(hud.online, online ? `● ${total}명` : connecting ? "연결 중" : "AI 연습");
      setText(find("arcade-ws-status"), ROOM_STATUS[status](view.roomCode));
      renderStartButton({ ...view, ready: self.ready }, othersRacing);
    },

    /** Called at 10 Hz. */
    updateHud({ player, rank, total, timeSec }) {
      const gauge = Math.round(player.boostGauge);
      setText(hud.speed, `${Math.round(player.speed * SPEED_TO_KMH)} km/h`);
      setText(hud.boost, `N2O ${gauge}%`);
      const width = `${gauge}%`;
      if (hud.boostFill.style.width !== width) hud.boostFill.style.width = width;
      setText(hud.rank, `${rank}/${total}위`);
      hud.rank.classList.toggle("rank-1", rank === 1);
      setText(hud.lap, `LAP ${Math.min(ARCADE.laps, player.lap)}/${ARCADE.laps}`);
      setText(hud.timer, `${sec2(timeSec)}s`);
      const charged = !player.heldItem && player.boostGauge >= ARCADE.gauge.max;
      hud.item.classList.toggle("is-ready", charged);
      setText(hud.item, ITEM_LABELS[player.heldItem] || (charged ? "N2O READY" : `부스터 ${gauge}%`));
    },

    /** player: { x, z }; rivals: AI karts; remotes: predictRemote() output. */
    drawMinimap(player, rivals, remotes) {
      const { width, height } = minimap;
      mapCtx.clearRect(0, 0, width, height);
      mapCtx.fillStyle = "rgba(17, 24, 39, 0.86)";
      mapCtx.beginPath();
      window.YHIHCore.drawRoundRect(mapCtx, 0, 0, width, height, 12);
      mapCtx.fill();
      mapCtx.strokeStyle = "rgba(226, 232, 240, 0.6)";
      mapCtx.lineWidth = 4;
      mapCtx.stroke(roadPath);
      rivals.forEach((ai) => ai.active && dot(ai.x, ai.z, 3, "#93c5fd"));
      remotes.forEach((kart) => dot(kart.x, kart.z, 3.5, "#34d399"));
      dot(player.x, player.z, 4.5, "#facc15");
    },

    /** Large centre message; "" hides it. Safe to call every frame. */
    setBanner(message) {
      setText(banner, message);
      setDisplay(banner, message ? "flex" : "none");
    },

    /** tone: "gold" | "primary" */
    showCallout(message, tone) {
      clearTimeout(calloutTimer);
      callout.textContent = message;
      callout.className = `race-callout-pill show ${tone}`;
      calloutTimer = setTimeout(() => callout.classList.remove("show"), KART_CALLOUT_MS);
    },

    hideCallout() {
      clearTimeout(calloutTimer);
      callout.classList.remove("show");
    },

    setSpeedLines: (level) => setSpeedLines(speedLines, level),

    setVehicle(id) {
      vehicleSelect.value = id;
      root.querySelectorAll("[data-kart-id]").forEach((btn) => {
        btn.classList.toggle("is-selected", btn.getAttribute("data-kart-id") === id);
      });
    },

    setRoomCode(code) {
      roomInput.value = code;
    },

    setName(name) {
      if (document.activeElement !== nameInput) nameInput.value = name;
    },

    clearChat() {
      chatLog.replaceChildren();
    },

    addChat({ name, text, color }) {
      const row = document.createElement("div");
      row.style.cssText = "margin-bottom:3px;word-break:break-word;color:var(--g-ink, #0f172a);";
      const sender = document.createElement("span");
      sender.style.cssText = `font-weight:700;margin-right:6px;color:${chatInk(color)};`;
      sender.textContent = name || "Racer";
      row.append(sender, String(text ?? ""));
      addChatRow(row);
    },

    addChatNotice(message) {
      const row = document.createElement("div");
      row.style.cssText = "color:var(--g-ink-muted, #475569);font-size:11.5px;margin-bottom:3px;";
      row.textContent = message;
      addChatRow(row);
    },

    dispose() {
      clearTimeout(calloutTimer);
      listeners.dispose();
    }
  };
}

// --- Quick draw ---

const CAMERAS = [
  ["broadcast", "중계뷰"],
  ["chase", "추적뷰"],
  ["overview", "전체뷰"]
];

function drawTemplate({ roster, title, pickMode, pickCount, camMode, muted }) {
  const counts = [1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${when(n === pickCount, "selected")}>${n}명</option>`);
  const cameras = CAMERAS.map(
    ([id, label]) =>
      `<button type="button" class="race-cam-btn ${when(id === camMode, "active")}" data-race-cam="${id}">${label}</button>`
  );
  const members = roster.map(
    (m) => `
      <button type="button" class="race-member-chip" data-race-member="${esc(m.id)}" aria-pressed="false">
        <img src="${esc(m.photo)}" alt="${esc(m.nameKo)}" loading="lazy">
        <span class="race-chip-name">${esc(m.nameKo)}</span>
        <span class="race-chip-check" aria-hidden="true"></span>
      </button>`
  );
  return `
    <div class="race-top-bar">
      <div class="race-top-copy">
        <div class="page-eyebrow">PNU 311 · DI LAB PLAYGROUND · QUICK PROCTOR DRAW</div>
        <h1 class="page-title" style="margin-bottom:4px;">311 Grand Prix · 빠른 뽑기</h1>
        <p class="page-desc" style="margin-bottom:0;">참가 선수와 당첨 기준을 선택한 뒤 START를 누르면 311동 3D 스타디움에서 30초 자동 스프린트로 순위를 결정합니다.</p>
      </div>
      <div class="race-top-actions">
        <div class="race-mode-seg race-draw-mode-seg" role="group" aria-label="게임 모드 선택">
          <button type="button" class="race-seg-btn" data-race-mode="arcade">카트 레이싱</button>
          <button type="button" class="race-seg-btn active" data-race-mode="draw">빠른 뽑기 (30초)</button>
        </div>
        <button type="button" class="filter-btn" id="race-gfx-btn">${graphicsLabel()}</button>
        <button type="button" class="filter-btn" id="race-sfx-btn">${soundLabel(muted)}</button>
        <button type="button" class="filter-btn" id="pg-back-to-hub">&larr; 나가기</button>
      </div>
    </div>

    <div class="admin-card race-setup-card">
      <div class="race-setup-row">
        <div class="admin-field" style="flex:1; min-width:210px;">
          <label for="race-title-input">경기 이름 (기록·시상식 PNG용)</label>
          <input type="text" id="race-title-input" maxlength="120" value="${esc(title)}">
        </div>
        <div class="admin-field" style="min-width:175px;">
          <label for="race-pick-mode">당첨 기준</label>
          <select id="race-pick-mode">
            <option value="bottom" ${when(pickMode === "bottom", "selected")}>꼴찌부터 당첨 (시험감독)</option>
            <option value="top" ${when(pickMode === "top", "selected")}>1등부터 당첨 (우선권)</option>
          </select>
        </div>
        <div class="admin-field" style="min-width:110px;">
          <label for="race-pick-count">선발 인원</label>
          <select id="race-pick-count">${counts.join("")}</select>
        </div>
      </div>

      <div class="race-quick-row">
        <div class="race-roster-head" style="margin:0;">
          <span>참가 선수 선택 (<strong id="race-sel-count">0</strong> / ${roster.length}명)</span>
          <span class="race-roster-hint">· 랜덤 부스트·넘어짐 이벤트 자동 발생</span>
        </div>
        <div class="race-quick-btns">
          <button type="button" class="filter-btn race-sel-all-btn" id="race-sel-all" data-race-select="all">전체 선택</button>
          <button type="button" class="filter-btn" id="race-sel-grad" data-race-select="grad">대학원생만</button>
          <button type="button" class="filter-btn" id="race-sel-none" data-race-select="none">전체 해제</button>
          <button type="button" class="sim-btn race-start-cta" id="race-start-btn"></button>
        </div>
      </div>

      <div class="race-roster-grid" role="group" aria-label="참가 선수 명단">${members.join("")}</div>
    </div>

    <div class="admin-card race-arena-card">
      <div class="race-arena-hud">
        <div class="race-hud-left">
          <span class="race-timer-badge mono" id="race-timer-val">0.0s</span>
          <button type="button" class="race-ff-btn" id="race-ff-btn">${fastForwardLabel(false)}</button>
          <span class="race-spurt-pill" id="race-spurt-pill" style="display:none;">LAST SPURT</span>
        </div>
        <div class="race-hud-legend">
          <div class="race-cam-group" role="group" aria-label="카메라 시점">${cameras.join("")}</div>
          <span class="race-legend-item"><span class="race-legend-dot is-boost" aria-hidden="true"></span>부스트</span>
          <span class="race-legend-item"><span class="race-legend-dot is-trip" aria-hidden="true"></span>넘어짐</span>
        </div>
      </div>

      <div class="race-broadcast-strip">
        <div class="race-live-standings" id="race-live-standings" aria-live="polite"></div>
        <div class="race-progress-wrap">
          <div class="race-progress-track" aria-hidden="true"><div class="race-progress-fill" id="race-progress-fill" style="width:0%;"></div></div>
          <span class="mono race-progress-dist" id="race-progress-dist"></span>
        </div>
      </div>

      <div class="race-canvas-wrap">
        <canvas id="race-canvas"></canvas>
        <div class="race-speedlines" id="race-speedlines" aria-hidden="true"></div>
        <div class="race-draw-callout" id="race-draw-callout" aria-live="polite"></div>
        <div class="race-preview-hint" id="race-preview-hint"></div>
        <div class="race-countdown-overlay" id="race-countdown-overlay" style="display:none;">
          <div class="race-countdown-card">
            <div class="race-countdown-num" id="race-countdown-num"></div>
            <div class="race-countdown-sub" id="race-countdown-sub"></div>
          </div>
        </div>
      </div>

      <div class="race-live-ticker" id="race-live-ticker"></div>
    </div>

    <div id="race-results-slot"></div>

    <div class="admin-card race-history-wrap">
      <h2 class="admin-sec-title">역대 누적 통계</h2>
      <div id="race-stats-box"></div>
    </div>

    <div class="admin-card race-history-wrap">
      <h2 class="admin-sec-title">저장된 경기 기록 (최근 30건 · 삭제는 구성원 로그인 필요)</h2>
      <div id="race-history-list"></div>
    </div>
  `;
}

function fastForwardLabel(active) {
  return active ? `${DRAW.fastForwardRate}x 가속 중` : `${DRAW.fastForwardRate}x 가속 (Space)`;
}

function startLabel(phase, count) {
  if (phase === "running") return "레이스 진행 중...";
  if (phase === "countdown") return "카운트다운...";
  if (count < 2) return "START (2명 이상 선택)";
  return phase === "finished" ? `다시 달리기 (${count}명)` : `START (${count}명 레이스 시작)`;
}

function logRow({ time, kind, text }) {
  return `<div class="race-log-item ${kind}"><span class="mono race-log-t">${esc(time)}</span><span class="mono race-log-badge">${LOG_LABELS[kind]}</span><span class="race-log-msg">${esc(text)}</span></div>`;
}

function standingChip(runner, rank, inPickZone, rankClass) {
  return `<span class="race-stand-chip ${rankClass} ${when(inPickZone, "is-danger")}"><span class="mono race-stand-pos">${rank}위</span><span class="race-stand-name">${esc(runner.nameKo)}</span>${when(inPickZone, `<span class="race-stand-flag">당첨권</span>`)}</span>`;
}

// Leaders first, then the last few places when those are the ones being picked
function standingsHtml(ordered, { pickMode, pickCount }) {
  const total = ordered.length;
  const topShown = Math.min(3, total);
  const inPickZone = (rank) => (pickMode === "bottom" ? rank > total - pickCount : rank <= pickCount);
  const chips = ordered.slice(0, topShown).map((r, i) => standingChip(r, i + 1, inPickZone(i + 1), `rank-${i + 1}`));
  if (total > 3 && pickMode === "bottom") {
    chips.push(`<span class="race-stand-sep" aria-hidden="true">·</span>`);
    const tail = Math.max(topShown, total - Math.min(pickCount, 3));
    ordered.slice(tail).forEach((r, i) => chips.push(standingChip(r, tail + i + 1, true, "")));
  }
  return chips.join("");
}

const pickedTag = (r) => when(r.isPicked, `<span class="race-picked-tag">당첨</span>`);

function resultsHtml(record, pickMode) {
  const { rankings } = record;
  const topThree = rankings.slice(0, 3);
  const pickedPeople = rankings
    .filter((r) => r.isPicked)
    .map(
      (r) => `
      <span class="race-rh-person is-picked">
        <img src="${esc(r.photo)}" alt="${esc(r.nameKo)}">
        <span><strong>${esc(r.nameKo)}</strong> <span class="mono">${r.rank}등</span></span>
      </span>`
    );
  const podium = topThree.map(
    (r) => `
      <span class="race-rh-person rank-${r.rank}">
        <span class="mono race-rh-rank">${r.rank}위</span>
        <span><strong>${esc(r.nameKo)}</strong> <span class="mono">${sec2(r.finishTime)}s</span></span>
      </span>`
  );
  const rows = rankings.map(
    (r) => `
      <div class="race-rank-row rank-${r.rank} ${when(r.isPicked, "picked")}">
        <div class="race-rank-pos mono">${r.rank}등</div>
        <div class="race-rank-runner">
          <img src="${esc(r.photo)}" alt="${esc(r.nameKo)}">
          <div>
            <div class="race-rank-name">${esc(r.nameKo)} ${pickedTag(r)}</div>
            <div class="race-rank-en">${esc(r.nameEn)}</div>
          </div>
        </div>
        <div class="race-rank-events mono">부스트 ${r.boosts} · 넘어짐 ${r.trips}</div>
        <div class="race-rank-time mono">${sec2(r.finishTime)}s ${when(r.rank > 1, `<span class="race-gap-sub">(+${sec2(r.gapSec)}s)</span>`)}</div>
      </div>`
  );
  return `
    <div class="admin-card race-results-card">
      <div class="race-results-head">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
          <h2 class="admin-sec-title" style="margin:0;">경기 최종 순위 · ${esc(record.title)}</h2>
          ${when(record.photoFinish, `<span class="race-pf-badge">PHOTO FINISH!</span>`)}
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
          <button type="button" class="sim-btn race-btn-primary" id="race-download-png-btn">시상식 사진 저장 (PNG)</button>
        </div>
      </div>
      <div class="race-save-banner" id="race-save-banner" style="display:none;"></div>
      <div class="race-result-summary-grid">
        <div class="race-result-highlight is-picked">
          <div class="race-rh-kicker mono">SELECTED · 당첨 확정 (${pickMode === "bottom" ? "하위" : "상위"})</div>
          <div class="race-rh-chips">${pickedPeople.join("")}</div>
        </div>
        <div class="race-result-highlight is-podium">
          <div class="race-rh-kicker mono">PODIUM · TOP ${topThree.length}</div>
          <div class="race-rh-chips">${podium.join("")}</div>
        </div>
      </div>
      <div class="race-rank-table">${rows.join("")}</div>
    </div>`;
}

// Stored records come from the server or old local saves, so their fields may be missing
const rankingsOf = (record) => (Array.isArray(record.rankings) ? record.rankings : []);
const personName = (r) => r.nameKo || r.nameEn;

function historyCard(record, expanded) {
  const ranks = rankingsOf(record);
  const picked = ranks.filter((r) => r.isPicked);
  const pills = (picked.length > 0 ? picked : ranks.slice(0, 3)).map(
    (r) =>
      `<span class="race-podium-pill ${r.isPicked ? "picked" : `rank-${Number(r.rank)}`}">${when(r.isPicked, "당첨 · ")}${Number(r.rank)}등 <strong>${esc(personName(r))}</strong> <span class="mono">${sec2(r.finishTime)}s</span></span>`
  );
  const rows = ranks.map(
    (r) => `
      <div class="race-full-rank-row ${when(r.isPicked, "picked")}">
        <span class="mono race-rk-num">${Number(r.rank)}등</span>
        <span class="race-rk-name">${esc(personName(r))} ${pickedTag(r)}</span>
        <span class="mono race-rk-stats">부스트 ${Number(r.boosts) || 0} · 넘어짐 ${Number(r.trips) || 0}</span>
        <span class="mono race-rk-time">${sec2(r.finishTime)}s${when(r.rank > 1 && r.gapSec != null, ` (+${sec2(r.gapSec)}s)`)}</span>
      </div>`
  );
  const id = esc(record.id);
  return `
    <div class="race-history-card">
      <div class="race-history-head">
        <div>
          <div class="race-history-title">
            ${esc(record.title)}
            ${when(isPhotoFinishRecord(ranks), `<span class="race-pf-badge">PHOTO FINISH</span>`)}
          </div>
          <div class="race-history-meta mono">${esc(formatTimestamp(record.createdAt))} · ${ranks.length}명 참가</div>
        </div>
        <div class="race-history-actions">
          <button type="button" class="filter-btn" data-history-action="png" data-record-id="${id}">시상식 PNG</button>
          <button type="button" class="filter-btn" data-history-action="toggle" data-record-id="${id}">${expanded ? "접기" : "전체 순위"}</button>
          <button type="button" class="filter-btn danger" data-history-action="delete" data-record-id="${id}">삭제</button>
        </div>
      </div>
      <div class="race-podium-pills">${pills.join("")}</div>
      ${when(expanded, `<div class="race-full-rank-list">${rows.join("")}</div>`)}
    </div>`;
}

function collectStats(history) {
  const byName = new Map();
  history.forEach((record) => {
    const ranks = rankingsOf(record);
    ranks.forEach((r) => {
      const name = String(personName(r) || "").trim();
      if (!name) return;
      const s = byName.get(name) || { name, races: 0, wins: 0, picked: 0, boosts: 0, trips: 0 };
      byName.set(name, s);
      s.races += 1;
      s.wins += r.rank === 1 ? 1 : 0;
      s.picked += r.isPicked ? 1 : 0;
      s.boosts += Number(r.boosts) || 0;
      s.trips += Number(r.trips) || 0;
    });
  });
  return [...byName.values()].sort((a, b) => b.picked - a.picked || b.wins - a.wins || b.races - a.races);
}

function statsHtml(history) {
  const rows = collectStats(history);
  if (rows.length === 0) return `<div class="race-empty-history">누적 통계는 1회 이상 레이스를 완료하면 집계됩니다.</div>`;
  const highlight = (key, label, className) => {
    const top = rows.reduce((best, s) => (s[key] > best[key] ? s : best));
    return when(
      top[key] > 0,
      `<span class="race-stat-pill ${className}">최다 ${label}: <strong>${esc(top.name)}</strong> (${top[key]}회)</span>`
    );
  };
  const list = rows.map(
    (s) => `
      <div class="race-stat-row">
        <span class="race-stat-name">${esc(s.name)}</span>
        <span class="mono race-stat-vals">출전 ${s.races} · 1등 ${s.wins} · 당첨 ${s.picked} · B${s.boosts} · T${s.trips}</span>
      </div>`
  );
  return `
    <div class="race-stat-highlights">
      ${highlight("wins", "1등", "is-winner")}
      ${highlight("picked", "당첨", "picked")}
      ${highlight("trips", "넘어짐", "")}
      ${highlight("boosts", "부스트", "")}
    </div>
    <div class="race-stats-grid">${list.join("")}</div>`;
}

/**
 * options: { roster, title, pickMode, pickCount, camMode, muted }
 * actions: onMode(mode), onExit(), onToggleGraphics(), onToggleSound() -> muted, onStart(), onSelect("all"|"grad"|"none"),
 *          onToggleMember(id), onTitle(title), onPickMode(mode), onPickCount(n), onCamera(mode),
 *          onDownloadLatest(), onDownloadRecord(id), onDeleteRecord(id)
 */
export function createDrawUi(root, options, actions) {
  setPageMode(false);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  root.className = "container race-shell";
  root.innerHTML = drawTemplate(options);

  const find = finder(root);
  const listeners = createListeners();
  const timer = find("race-timer-val");
  const fastForward = find("race-ff-btn");
  const spurt = find("race-spurt-pill");
  const standings = find("race-live-standings");
  const progressFill = find("race-progress-fill");
  const progressText = find("race-progress-dist");
  const callout = find("race-draw-callout");
  const hint = find("race-preview-hint");
  const countdown = find("race-countdown-overlay");
  const countdownNumber = find("race-countdown-num");
  const ticker = find("race-live-ticker");
  const results = find("race-results-slot");
  const historyList = find("race-history-list");
  const startButton = find("race-start-btn");
  const members = [...root.querySelectorAll("[data-race-member]")];
  const setupControls = [
    find("race-title-input"),
    find("race-pick-mode"),
    find("race-pick-count"),
    ...root.querySelectorAll("[data-race-select]"),
    ...members
  ];
  const expandedIds = new Set();
  let shownHistory = { history: [], notice: "" };
  let calloutTimer = null;

  bindCommonControls(root, listeners, actions);
  listeners.on(startButton, "click", actions.onStart);
  members.forEach((btn) => {
    listeners.on(btn, "click", () => actions.onToggleMember(btn.getAttribute("data-race-member")));
  });
  root.querySelectorAll("[data-race-select]").forEach((btn) => {
    listeners.on(btn, "click", () => actions.onSelect(btn.getAttribute("data-race-select")));
  });
  const cameras = [...root.querySelectorAll("[data-race-cam]")];
  cameras.forEach((btn) => {
    listeners.on(btn, "click", () => {
      cameras.forEach((other) => other.classList.toggle("active", other === btn));
      actions.onCamera(btn.getAttribute("data-race-cam"));
    });
  });
  listeners.on(find("race-title-input"), "input", (e) => actions.onTitle(e.target.value));
  listeners.on(find("race-pick-mode"), "change", (e) => actions.onPickMode(e.target.value));
  listeners.on(find("race-pick-count"), "change", (e) => actions.onPickCount(Number(e.target.value)));
  listeners.on(results, "click", (e) => {
    if (e.target.closest("#race-download-png-btn")) actions.onDownloadLatest();
  });
  listeners.on(historyList, "click", (e) => {
    const btn = e.target.closest("[data-history-action]");
    if (!btn) return;
    const id = btn.getAttribute("data-record-id");
    const action = btn.getAttribute("data-history-action");
    if (action === "png") {
      actions.onDownloadRecord(id);
    } else if (action === "delete") {
      const { title } = shownHistory.history.find((record) => String(record.id) === id);
      if (window.confirm(`'${title}' 기록을 삭제할까요?\n삭제한 기록은 되돌릴 수 없습니다.`)) actions.onDeleteRecord(id);
    } else {
      if (!expandedIds.delete(id)) expandedIds.add(id);
      renderHistory(shownHistory);
    }
  });

  function renderHistory({ history, notice }) {
    shownHistory = { history, notice };
    const banner = when(notice, `<div class="admin-banner err" style="margin-bottom:12px;">${esc(notice)}</div>`);
    const cards = history.map((record) => historyCard(record, expandedIds.has(String(record.id))));
    const empty = `<div class="race-empty-history">아직 저장된 경기 기록이 없습니다. START 버튼을 눌러 첫 레이스를 시작해 보세요!</div>`;
    setHtml(historyList, banner + (cards.join("") || empty));
    setHtml(find("race-stats-box"), statsHtml(history));
  }

  return {
    canvas: find("race-canvas"),
    fastForwardButton: fastForward,
    renderHistory,

    /** Everything that depends on the phase or on who is selected. */
    renderSetup(phase, selectedIds) {
      const busy = phase === "countdown" || phase === "running";
      const count = selectedIds.size;
      setupControls.forEach((el) => {
        el.disabled = busy;
      });
      members.forEach((btn) => {
        const selected = selectedIds.has(btn.getAttribute("data-race-member"));
        btn.classList.toggle("selected", selected);
        btn.setAttribute("aria-pressed", String(selected));
      });
      setText(find("race-sel-count"), String(count));
      startButton.disabled = busy || count < 2;
      setText(startButton, startLabel(phase, count));
      setText(
        hint,
        count === 1
          ? "1명 더 선택하면 START 버튼이 활성화됩니다."
          : "참가 선수를 2명 이상 고르거나 [전체 선택]을 누르면 출발선에 배치됩니다."
      );
      setDisplay(hint, phase === "setup" && count < 2 ? "inline-flex" : "none");
    },

    /** Called at 10 Hz while running, and once whenever the line-up changes. */
    renderRace(draw) {
      const { runners } = draw;
      setText(timer, `${draw.elapsed.toFixed(1)}s`);
      setDisplay(spurt, draw.spurtCalled && draw.finishOrder.length === 0 ? "inline-flex" : "none");
      const ordered = [...runners].sort((a, b) => {
        if (a.rank && b.rank) return a.rank - b.rank;
        if (a.rank || b.rank) return a.rank ? -1 : 1;
        return b.x - a.x;
      });
      const ratio = runners.length < 2 ? 0 : ordered[0].x / DRAW.trackLen;
      const width = `${(ratio * 100).toFixed(1)}%`;
      if (progressFill.style.width !== width) progressFill.style.width = width;
      setText(progressText, `${Math.round(ratio * DRAW.displayMeters)}m / ${DRAW.displayMeters}m`);
      setHtml(
        standings,
        runners.length < 2
          ? `<span class="race-stand-empty">참가자를 2명 이상 선택하면 실시간 순위와 당첨권이 표시됩니다.</span>`
          : standingsHtml(ordered, draw)
      );
    },

    /** rows: [{ time, kind, text }], newest first; three are shown. */
    renderTicker(rows) {
      setHtml(ticker, rows.slice(0, 3).map(logRow).join(""));
    },

    /** label "3" | "2" | "1" | "GO!"; "" hides the overlay. */
    setCountdown(label) {
      setDisplay(countdown, label ? "flex" : "none");
      setText(countdownNumber, label);
      const go = label === "GO!";
      countdownNumber.classList.toggle("is-go", go);
      setText(find("race-countdown-sub"), go ? "전 선수 출발!" : "출발선 정렬 완료 · 잠시 후 출발합니다");
    },

    scrollToArena() {
      root.querySelector(".race-arena-card").scrollIntoView({ behavior: "smooth", block: "nearest" });
    },

    setFastForward(active) {
      fastForward.classList.toggle("active", active);
      setText(fastForward, fastForwardLabel(active));
      setSpeedLines(find("race-speedlines"), active ? 2 : 0);
    },

    /** kind: "spurt" | "lead" | "finish" */
    showCallout(title, sub, kind) {
      clearTimeout(calloutTimer);
      callout.className = `race-draw-callout show is-${kind}`;
      callout.innerHTML = `<span class="race-draw-callout-title">${esc(title)}</span><span class="race-draw-callout-sub">${esc(sub)}</span>`;
      calloutTimer = setTimeout(() => callout.classList.remove("show"), DRAW_CALLOUT_MS);
    },

    clearCallout() {
      clearTimeout(calloutTimer);
      callout.className = "race-draw-callout";
      callout.replaceChildren();
    },

    showResults(record, pickMode) {
      results.innerHTML = resultsHtml(record, pickMode);
    },

    clearResults() {
      results.replaceChildren();
    },

    setSaveStatus(text) {
      const banner = find("race-save-banner");
      if (!banner) return; // the results card was cleared while the upload was running
      setText(banner, text);
      setDisplay(banner, text ? "block" : "none");
    },

    dispose() {
      clearTimeout(calloutTimer);
      listeners.dispose();
    }
  };
}
