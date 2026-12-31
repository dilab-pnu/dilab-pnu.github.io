// Network boundary: race-history HTTP API, player-name lookup and the /ws-race room relay.
// Reads are aborted by dispose(); uploads and deletions are always allowed to finish.
import { VEHICLES } from "./data.js";
import { isPlaceholderName } from "./remote.js";

const LOCAL_HISTORY_KEY = "dilab_proctor_race_history_v1";
const HISTORY_LIMIT = 30;
const NICK_KEY = "dilab_gp311_nick_v1";
const GUEST_NICK_KEY = "dilab_gp311_guest_nick_v1";
const SHARED_NAME_KEY = "yhih_player_name_v1";
const VEHICLE_KEY = "dilab_gp311_vehicle_v1";
const BEST_TIME_KEY = "dilab_gp311_best_sec";
const VEHICLE_IDS = new Set(VEHICLES.map((v) => v.id));

export const DEFAULT_ROOM = "lab1";
const STATE_INTERVAL_SEC = 1 / 15;
const PING_BURST_MS = [350, 900];
const PING_INTERVAL_MS = 12000;
const RECONNECT_DELAYS_MS = [1000, 2000, 4000];
// Only a connection that lasted this long earns a fresh set of retries, so a flapping relay is not retried forever
const STABLE_CONNECTION_MS = 10000;

// --- Browser storage (blocked storage must not break the game) ---

function readKey(storageName, key) {
  try {
    return window[storageName].getItem(key) || "";
  } catch (_) {
    return "";
  }
}

function writeKey(storageName, key, value) {
  try {
    window[storageName].setItem(key, value);
  } catch (_) {}
}

export function readSavedVehicle() {
  const id = readKey("localStorage", VEHICLE_KEY);
  return VEHICLE_IDS.has(id) ? id : "kart";
}

export function saveVehicle(id) {
  writeKey("localStorage", VEHICLE_KEY, id);
}

export function readBestSec() {
  const sec = Number(readKey("localStorage", BEST_TIME_KEY));
  return Number.isFinite(sec) && sec > 5 ? sec : 0;
}

export function saveBestSec(sec) {
  writeKey("localStorage", BEST_TIME_KEY, sec.toFixed(2));
}

/** True until the player has chosen a name here or in another game, so a login name may be suggested. */
export function needsAccountName() {
  return [NICK_KEY, SHARED_NAME_KEY].every((key) => isPlaceholderName(readKey("localStorage", key)));
}

/** Custom nickname, then the name shared with the other games, then a per-tab guest name. */
export function resolveInitialName() {
  const candidates = [readKey("localStorage", NICK_KEY), readKey("localStorage", SHARED_NAME_KEY)];
  const known = candidates.find((name) => !isPlaceholderName(name));
  if (known) return known.trim().slice(0, 24);
  let guest = readKey("sessionStorage", GUEST_NICK_KEY);
  if (!guest) {
    guest = `레이서${Math.floor(100 + Math.random() * 900)}`;
    writeKey("sessionStorage", GUEST_NICK_KEY, guest);
  }
  return guest;
}

export function saveName(name, isCustom) {
  if (isCustom) writeKey("localStorage", NICK_KEY, name);
  writeKey("localStorage", SHARED_NAME_KEY, name);
}

// --- Race history ---

function getRaceEndpoint() {
  const util = window.DILabUtil;
  const relay =
    (util && typeof util.getOAuthRelayUrl === "function" && util.getOAuthRelayUrl()) ||
    (window.DILAB_CONFIG && window.DILAB_CONFIG.oauthApiOrigin) ||
    "";
  return relay ? `${String(relay).replace(/\/+$/, "")}/race` : "";
}

function readStoredToken() {
  if (window.DILabAuth && typeof window.DILabAuth.getHubToken === "function") {
    return window.DILabAuth.getHubToken();
  }
  return readKey("localStorage", "dilab_gh_token") || readKey("sessionStorage", "dilab_gh_token");
}

const isUnsynced = (record) => Boolean(record) && String(record.id || "").startsWith("local_");

export function readLocalHistory() {
  try {
    const parsed = JSON.parse(readKey("localStorage", LOCAL_HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function writeLocalHistory(list) {
  const kept = list.slice(0, HISTORY_LIMIT);
  writeKey("localStorage", LOCAL_HISTORY_KEY, JSON.stringify(kept));
  return kept;
}

// Records still waiting for upload always survive a refresh from the server.
// Storage is re-read here because records may have been added while a request was in flight.
function storeServerResults(results, uploadedId = "") {
  const unsynced = readLocalHistory().filter((record) => isUnsynced(record) && record.id !== uploadedId);
  return writeLocalHistory([...unsynced, ...results]);
}

function postRace(endpoint, token, body) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(endpoint, { method: "POST", headers, body: JSON.stringify(body) });
}

// Module-level on purpose: an upload loop outlives dispose(), and a remount must join it instead of posting again
let retryInFlight = null;

/** Uploads records saved while offline. Concurrent callers share one run, so nothing is posted twice. */
export function retryUnsynced() {
  if (!retryInFlight) {
    retryInFlight = uploadUnsynced().finally(() => {
      retryInFlight = null;
    });
  }
  return retryInFlight;
}

async function uploadUnsynced() {
  const endpoint = getRaceEndpoint();
  const retryToken = readStoredToken();
  if (!endpoint || !retryToken) return;
  for (const entry of readLocalHistory().filter(isUnsynced)) {
    // Deleted here or uploaded by another tab since the loop began
    if (!readLocalHistory().some((record) => record.id === entry.id)) continue;
    try {
      const upRes = await postRace(endpoint, retryToken, {
        title: entry.title,
        durationSec: entry.durationSec,
        rankings: entry.rankings
      });
      if (upRes.status === 401 || upRes.status === 403) break;
      if (upRes.status === 429 || upRes.status >= 500) break;
      const upJson = await upRes.json().catch(() => null);
      if (upRes.ok && upJson && Array.isArray(upJson.results)) storeServerResults(upJson.results, entry.id);
    } catch (_) {
      break; // offline: the records stay queued for the next visit
    }
  }
}

/**
 * onChange(patch) receives any of { history, saveStatus, notice }; it is never called after dispose().
 */
export function createHistoryClient({ onChange }) {
  const reads = new AbortController();
  let disposed = false;

  function publish(patch) {
    if (!disposed) onChange(patch);
  }

  function keepLocally(record, saveStatus) {
    publish({ history: writeLocalHistory([record, ...readLocalHistory()]), saveStatus });
  }

  async function load() {
    publish({ history: readLocalHistory() });
    const endpoint = getRaceEndpoint();
    if (!endpoint) return;
    try {
      const res = await fetch(endpoint, { cache: "no-store", signal: reads.signal });
      if (!res.ok) return;
      const json = await res.json();
      if (disposed || !json || !Array.isArray(json.results)) return;
      publish({ history: storeServerResults(json.results) });
    } catch (_) {
      return; // offline or aborted: the local copy is already on screen
    }
    if (!readLocalHistory().some(isUnsynced)) return;
    await retryUnsynced();
    publish({ history: readLocalHistory() });
  }

  async function save({ title, durationSec, rankings }) {
    const body = { title, durationSec: Number(durationSec.toFixed(2)), rankings };
    const record = { id: `local_${Date.now()}`, ...body, createdAt: new Date().toISOString() };
    publish({ saveStatus: "경기 결과를 사이트에 저장하는 중..." });
    try {
      const endpoint = getRaceEndpoint();
      if (!endpoint) throw new Error("race endpoint is not configured");
      const res = await postRace(endpoint, readStoredToken(), body);
      const json = await res.json().catch(() => null);
      if (res.ok && json && Array.isArray(json.results)) {
        publish({ history: storeServerResults(json.results), saveStatus: "경기 결과가 사이트 DB에 자동 저장되었습니다." });
      } else if (res.status === 401 || res.status === 403) {
        keepLocally(record, "현재 브라우저에 저장됨 (공유 기록 저장은 연구실 구성원 GitHub 로그인 후 가능합니다).");
      } else {
        throw new Error((json && json.error) || `HTTP ${res.status}`);
      }
    } catch (_) {
      keepLocally(record, "네트워크 연결 대기 중 — 현재 브라우저에 결과를 임시 저장했습니다.");
    }
  }

  async function remove(id) {
    if (isUnsynced({ id })) {
      publish({ history: writeLocalHistory(readLocalHistory().filter((record) => record.id !== id)), notice: "" });
      return;
    }
    const token = readStoredToken();
    if (!token) {
      publish({ notice: "기록 삭제는 연구실 구성원(#calendar) GitHub 로그인 후 가능합니다." });
      return;
    }
    const endpoint = getRaceEndpoint();
    if (!endpoint) {
      publish({ notice: "기록 서버 주소가 설정되지 않았습니다." });
      return;
    }
    try {
      const res = await postRace(endpoint, token, { action: "delete", id });
      const json = await res.json().catch(() => null);
      if (res.ok && json && Array.isArray(json.results)) {
        publish({ history: storeServerResults(json.results), notice: "" });
      } else {
        publish({ notice: (json && json.error) || `삭제 실패 (HTTP ${res.status})` });
      }
    } catch (err) {
      publish({ notice: `삭제 오류: ${(err && err.message) || "네트워크 오류"}` });
    }
  }

  return {
    load,
    save,
    remove,
    dispose() {
      disposed = true;
      reads.abort();
    }
  };
}

// --- Player name from an existing login ---

async function nameFromMember(login, name) {
  const core = window.YHIHCore;
  if (core.fetchMemberLinks) await core.fetchMemberLinks().catch(() => null);
  const linked = core.resolveLinkedMember ? core.resolveLinkedMember(login, name) : null;
  return (linked && linked.nameKo) || name || login || "";
}

/** Best real name for a signed-in member or Google visitor, or "" when there is none. */
export async function resolveAccountName(signal) {
  const auth = window.DILabAuth;
  try {
    const cachedMember = auth && typeof auth.readCachedMember === "function" ? auth.readCachedMember() : null;
    if (cachedMember && cachedMember.login) {
      const name = await nameFromMember(cachedMember.login, cachedMember.name);
      if (!isPlaceholderName(name)) return name;
    }
    // The GitHub API only accepts real GitHub tokens: hub sessions (dls_) must never be sent there
    const ghTok =
      auth && typeof auth.readToken === "function" ? auth.readToken() : readKey("localStorage", "dilab_gh_token");
    if (ghTok && !ghTok.startsWith("dls_")) {
      const res = await fetch("https://api.github.com/user", {
        headers: { Authorization: `Bearer ${ghTok}`, Accept: "application/vnd.github+json" },
        cache: "no-store",
        signal
      });
      const user = res.ok ? await res.json() : null;
      const name = user ? await nameFromMember(user.login, user.name) : "";
      if (!isPlaceholderName(name)) return name;
    }
  } catch (_) {
    if (signal.aborted) return "";
  }
  try {
    const guestToken = readKey("localStorage", "yhih_guest_session_v1");
    const origin = getRelayOrigins().http;
    if (!guestToken || !origin) return "";
    const res = await fetch(`${origin}/api/guest-session`, {
      headers: { Authorization: `Bearer ${guestToken}` },
      cache: "no-store",
      signal
    });
    const data = res.ok ? await res.json() : null;
    const name = (data && data.guest && (data.guest.name || data.guest.displayName)) || "";
    return isPlaceholderName(name) ? "" : name;
  } catch (_) {
    return "";
  }
}

// --- Multiplayer room ---

function getRelayOrigins() {
  const config = window.DILAB_CONFIG || {};
  const http = String(config.yhihApiOrigin || "").replace(/\/+$/, "");
  const ws = String(config.yhihWsOrigin || http.replace(/^http/i, "ws")).replace(/\/+$/, "");
  return { http, ws };
}

export function cleanRoomCode(raw) {
  return String(raw || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || DEFAULT_ROOM;
}

/** Maps the server's start time onto the local monotonic clock, so every device reaches GO together. */
export function raceStartEndMs(msg, nowMs, serverOffsetMs) {
  const requested = Number(msg.countdownMs);
  const fallback = Number.isFinite(requested) ? Math.max(2000, Math.min(5000, requested)) : 3000;
  const synced = Number(msg.startAtMs) - serverOffsetMs;
  const plausible = serverOffsetMs !== null && synced >= nowMs + 1000 && synced <= nowMs + 5500;
  return plausible ? synced : nowMs + fallback;
}

/**
 * One room connection. Handlers:
 *   onStatus(status)              connecting | online | reconnecting | offline | failed | unconfigured
 *   shouldReconnect()             asked when an established connection drops; false goes straight to offline
 *   onPlayers(players, source)    records for applyRemoteSnapshot(); source is "lobby" or "state"
 *   onLobby(players)              full member list
 *   onFinish(cid, finishMs) · onLeave(cid) · onItem({ kind, s, d }) · onChat(message) · onChatHistory(messages)
 *   onStart({ grid, endMs })
 */
export function createRoomClient(handlers) {
  const localCid = `rc_${Math.random().toString(36).slice(2, 10)}`;
  let ws = null;
  let bestRttMs = Infinity;
  let serverOffsetMs = null;
  let pingInterval = null;
  let pingTimeouts = [];
  let stableTimer = null;
  let retryTimer = null;
  let retries = 0;
  let sendAcc = 0;

  const isOnline = () => Boolean(ws) && ws.readyState === WebSocket.OPEN;
  const isConnecting = () => retryTimer !== null || (Boolean(ws) && ws.readyState === WebSocket.CONNECTING);

  function send(action, fields) {
    if (!isOnline()) return false;
    ws.send(JSON.stringify({ action, ...fields }));
    return true;
  }

  function stopTimers() {
    clearTimeout(stableTimer);
    clearTimeout(retryTimer);
    retryTimer = null;
    clearInterval(pingInterval);
    pingInterval = null;
    pingTimeouts.forEach(clearTimeout);
    pingTimeouts = [];
  }

  function startPings() {
    const ping = () => send("race_ping", { t0: performance.now() });
    ping();
    pingTimeouts = PING_BURST_MS.map((ms) => setTimeout(ping, ms));
    pingInterval = setInterval(ping, PING_INTERVAL_MS);
  }

  function onPong(msg) {
    const now = performance.now();
    const rtt = Math.max(0, now - (Number(msg.t0) || now));
    const serverMs = Number(msg.serverMs);
    // Slow round trips say little about the clock offset, so only near-best samples are used
    if (!Number.isFinite(serverMs) || rtt > bestRttMs + 30) return;
    bestRttMs = Math.min(bestRttMs, rtt);
    serverOffsetMs = serverMs + rtt / 2 - now;
  }

  function onMessage(msg) {
    switch (msg.type) {
      case "race_pong":
        onPong(msg);
        break;
      case "race_init":
      case "race_lobby":
        if (!Array.isArray(msg.players)) break;
        // Membership messages repeat the last stored coordinates, hence source "lobby"
        handlers.onPlayers(msg.players, "lobby");
        handlers.onLobby(msg.players);
        if (msg.type === "race_init") handlers.onChatHistory(Array.isArray(msg.chat) ? msg.chat : []);
        break;
      case "race_join":
        if (msg.player) handlers.onPlayers([msg.player], "lobby");
        break;
      case "race_state":
        if (msg.player) handlers.onPlayers([msg.player], "state");
        break;
      case "race_item":
        handlers.onItem({ kind: msg.kind, s: Number(msg.s), d: Number(msg.d) });
        break;
      case "race_finish":
        if (msg.cid) handlers.onFinish(msg.cid, Number(msg.finishMs) || 0);
        break;
      case "race_leave":
        if (msg.cid) handlers.onLeave(msg.cid);
        break;
      case "race_chat":
        if (msg.msg) handlers.onChat(msg.msg);
        break;
      case "race_start":
        handlers.onStart({
          grid: Array.isArray(msg.grid) ? msg.grid : [],
          endMs: raceStartEndMs(msg, performance.now(), serverOffsetMs)
        });
        break;
      default:
        break;
    }
  }

  // Detaches first so the old socket can no longer reach the handlers. Also cancels a pending reconnect.
  function close() {
    stopTimers();
    const old = ws;
    ws = null;
    if (old) old.close();
  }

  function connect(roomCode, profile) {
    retries = 0;
    openSocket(roomCode, profile, "connecting");
  }

  function openSocket(roomCode, profile, status) {
    close();
    const { ws: origin } = getRelayOrigins();
    if (!origin) {
      handlers.onStatus("unconfigured");
      return;
    }
    bestRttMs = Infinity;
    serverOffsetMs = null;
    sendAcc = 0;
    let socket;
    try {
      socket = new WebSocket(`${origin}/ws-race?room=${encodeURIComponent(roomCode)}&cid=${encodeURIComponent(localCid)}`);
    } catch (_) {
      handlers.onStatus("failed");
      return;
    }
    ws = socket;
    let wasOpen = false;
    handlers.onStatus(status);
    socket.onopen = () => {
      if (ws !== socket) return;
      wasOpen = true;
      send("race_join", profile());
      startPings();
      stableTimer = setTimeout(() => {
        retries = 0;
      }, STABLE_CONNECTION_MS);
      handlers.onStatus("online");
    };
    socket.onmessage = (event) => {
      if (ws !== socket) return;
      let msg = null;
      try {
        msg = JSON.parse(event.data);
      } catch (_) {
        return;
      }
      if (msg) onMessage(msg);
    };
    socket.onclose = () => {
      if (ws !== socket) return;
      stopTimers();
      ws = null;
      // A first attempt that never opened is a refusal or an outage: solo play should be offered at once
      const isRetryable = wasOpen || status === "reconnecting";
      if (!isRetryable || retries >= RECONNECT_DELAYS_MS.length || !handlers.shouldReconnect()) {
        handlers.onStatus("offline");
        return;
      }
      retryTimer = setTimeout(() => openSocket(roomCode, profile, "reconnecting"), RECONNECT_DELAYS_MS[retries]);
      retries += 1;
      handlers.onStatus("reconnecting");
    };
  }

  /** Call once per frame while driving; must stop at the finish line so the relay keeps state "finished". */
  function sendState(frameDt, player, yaw, pose, vehicle) {
    if (!isOnline()) return;
    sendAcc += frameDt;
    if (sendAcc < STATE_INTERVAL_SEC) return;
    // Carrying the remainder keeps the average at 15 Hz; the modulo drops intervals missed in a stall
    sendAcc = (sendAcc - STATE_INTERVAL_SEC) % STATE_INTERVAL_SEC;
    send("race_state", {
      x: Number(player.x.toFixed(2)),
      y: Number(player.dist.toFixed(1)),
      z: Number(player.z.toFixed(2)),
      yaw: Number(yaw.toFixed(2)),
      speed: Number(player.speed.toFixed(1)),
      pose,
      vehicle
    });
  }

  return {
    localCid,
    isOnline,
    isConnecting,
    getRttMs: () => bestRttMs,
    connect,
    close,
    sendState,
    sendReady: (ready, vehicle) => send("race_ready", { ready, vehicle }),
    sendForceStart: () => send("race_start", { onlyReady: true }),
    sendVehicle: (vehicle) => send("race_vehicle", { vehicle }),
    sendProfile: (profile) => send("race_profile", profile),
    sendChat: (text) => send("race_chat", { text }),
    sendFinish: (finishSec) => send("race_finish", { finishMs: Math.round(finishSec * 1000) }),
    // kind: "banana" (dropped) or "banana_hit" (consumed)
    sendItem: (kind, s, d) => send("race_item", { kind, s: Number(s.toFixed(2)), d: Number(d.toFixed(2)) })
  };
}
