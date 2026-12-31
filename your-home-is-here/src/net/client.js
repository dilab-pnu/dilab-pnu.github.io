// Your Home Is Here — server connection: service origins, WebSocket / SSE link with reconnects, the
// action transport, and the GitHub / Google sign-in that yields the WebSocket ticket.
//
// Game rules and message contents live elsewhere: incoming messages go to deps.onMessage (sync.js).

import {
  CUSTOM_FACE_UV_KEY,
  GUEST_SESSION_KEY,
  PLAYER_NAME_KEY
} from "../data/constants.js";
import { isAdminIdentity, normKey } from "../core/permissions.js";

const FIRE_AND_FORGET_ACTIONS = new Set(["move", "door_toggle", "pebble", "gun_shot", "leave"]);
const ACK_TIMEOUT_MS = 5000;
const HEARTBEAT_MS = 25000;
const RECONNECT_MIN_MS = 1500;
const GH_TOKEN_KEY = "dilab_gh_token";
const CLOSE_SESSION_REVOKED = 4003;

function resolveOrigins(config, loc) {
  const cfg = config || {};
  const l = loc || (typeof window !== "undefined" ? window.location : { hostname: "", search: "" });
  const mpWorkerOrigin = String(cfg.yhihApiOrigin || "").replace(/\/+$/, "");
  const mpWsOrigin = String(cfg.yhihWsOrigin || mpWorkerOrigin.replace(/^http/i, "ws")).replace(/\/+$/, "");
  const githubOAuthRelay = String(cfg.oauthApiOrigin || "").replace(/\/+$/, "");
  const mpOverride = new URLSearchParams(l.search || "").get("mp") || "";
  const host = String(l.hostname || "");
  const isLocalServerHost =
    host === "127.0.0.1" ||
    host === "localhost" ||
    /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
  const useWsMultiplayer = mpOverride === "ws" || (!isLocalServerHost && mpOverride !== "local");
  return {
    mpWorkerOrigin,
    mpWsOrigin,
    githubOAuthRelay,
    mpOverride,
    isLocalServerHost,
    useWsMultiplayer
  };
}

function buildWsUrl(opts) {
  const wsOrigin = String((opts && opts.wsOrigin) || "").replace(/\/+$/, "");
  if (!wsOrigin || !opts || !opts.ticket) return "";
  return `${wsOrigin}/ws?cid=${encodeURIComponent(opts.clientId || "")}&world=${encodeURIComponent(opts.worldId || "main")}&gt=${encodeURIComponent(opts.ticket)}&imgRef=1`;
}

// Sends player actions. Over the WebSocket most actions wait for an ack carrying the same reqId;
// without an open socket they fall back to one HTTP POST.
function createActionTransport(deps) {
  let reqSeq = 0;
  const pendingReqs = new Map();

  function clearPending(reason) {
    pendingReqs.forEach((p) => {
      clearTimeout(p.timer);
      p.resolve({
        ok: false,
        status: 503,
        json: async () => ({ error: reason || "연결이 끊겼습니다." })
      });
    });
    pendingReqs.clear();
  }

  function handleAckMessage(msg) {
    if (!msg || msg.type !== "ack" || !msg.reqId) return false;
    const pending = pendingReqs.get(msg.reqId);
    if (pending) {
      clearTimeout(pending.timer);
      pendingReqs.delete(msg.reqId);
      pending.resolve({
        ok: Boolean(msg.ok),
        status: msg.status || 200,
        json: async () => msg.data || {}
      });
    }
    return true;
  }

  function sendWithAck(ws, bodyObj) {
    return new Promise((resolve) => {
      const reqId = `r_${++reqSeq}`;
      const timer = setTimeout(() => {
        pendingReqs.delete(reqId);
        resolve({ ok: false, status: 504, json: async () => ({ error: "요청 시간 초과" }) });
      }, ACK_TIMEOUT_MS);
      pendingReqs.set(reqId, { resolve, timer });
      try {
        ws.send(JSON.stringify(Object.assign({ reqId }, bodyObj)));
      } catch (_) {
        clearTimeout(timer);
        pendingReqs.delete(reqId);
        resolve(null);
      }
    });
  }

  // Resolves to a Response-like { ok, status, json() }, or null when nothing could be sent.
  async function postAction(payload) {
    if (deps.isDisabled && deps.isDisabled()) return null;
    const bodyObj = Object.assign({ cid: deps.getClientId() }, payload);
    if (!deps.useWsMultiplayer) {
      return fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyObj)
      }).catch(() => null);
    }

    const ws = deps.getWs ? deps.getWs() : null;
    const openState = typeof WebSocket !== "undefined" ? WebSocket.OPEN : 1;
    if (ws && ws.readyState === openState) {
      if (!FIRE_AND_FORGET_ACTIONS.has(bodyObj.action)) return sendWithAck(ws, bodyObj);
      try {
        ws.send(JSON.stringify(bodyObj));
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      } catch (_) {
        // The socket closed between the check and the send; use the HTTP path below.
      }
    }
    const ticket = deps.getWsAuthTicket ? deps.getWsAuthTicket() : "";
    const workerOrigin = deps.mpWorkerOrigin || "";
    // Never POST high-frequency move packets or unauthenticated actions.
    if (bodyObj.action === "move" || !ticket || !workerOrigin) return null;
    const worldId = deps.getWorldId ? deps.getWorldId() : "main";
    return fetch(`${workerOrigin}/api/action?world=${encodeURIComponent(worldId)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-YHIH-Ticket": ticket
      },
      body: JSON.stringify(bodyObj)
    }).catch(() => null);
  }

  return {
    postAction,
    handleAckMessage,
    clearPending,
    getPendingCount: () => pendingReqs.size
  };
}

async function requestWsTicket(mpWorkerOrigin, ghToken) {
  if (!mpWorkerOrigin || !ghToken) return null;
  return fetch(`${mpWorkerOrigin}/api/ws-ticket`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ghToken}` }
  });
}

async function fetchGuestSession(mpWorkerOrigin, ticket) {
  if (!mpWorkerOrigin || !ticket) return null;
  return fetch(`${mpWorkerOrigin}/api/guest-session`, {
    headers: { Authorization: `Bearer ${ticket}` },
    cache: "no-store"
  });
}

async function fetchGuestLogs(mpWorkerOrigin, ghToken) {
  if (!mpWorkerOrigin || !ghToken) return null;
  return fetch(`${mpWorkerOrigin}/api/guest-logs`, {
    headers: { Authorization: `Bearer ${ghToken}` },
    cache: "no-store"
  });
}

async function postGuestLogAction(mpWorkerOrigin, ghToken, body) {
  if (!mpWorkerOrigin || !ghToken) return null;
  return fetch(`${mpWorkerOrigin}/api/guest-logs`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${ghToken}` },
    body: JSON.stringify(body || {})
  });
}

// Storage can throw when the browser blocks it for the page.
function readStorage(storageName, key) {
  try {
    return window[storageName].getItem(key) || "";
  } catch (_) {
    return "";
  }
}

function writeStorage(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch (_) {
    // Blocked or full storage only means the value is not remembered next time.
  }
}

function readStoredGhToken() {
  return readStorage("localStorage", GH_TOKEN_KEY) || readStorage("sessionStorage", GH_TOKEN_KEY);
}

// deps:
//   clientId            this tab's id
//   signal              AbortSignal; aborting removes every window listener
//   timers              { after(ms, fn), every(ms, fn), cancel(id) }
//   getState, dispatch  core state access
//   onMessage(msg)      every server message except acks and pongs
//   onStatusChange(connected)
//   onIdentityChange()  after any change of authState or the ticket
//   onLoggedIn()        a Google visitor finished an interactive login and wants to enter
//   onSessionLost()     the player has to sign in again (open the menu)
//   showToast(text)
//   googleSigninBtn, setGoogleStatus(text)
function createNetClient(deps) {
  const { clientId, signal, timers, getState, dispatch, showToast, setGoogleStatus } = deps;

  // Local QA preview: only on localhost/127.0.0.1 with ?offline=1. Enters the world without the
  // multiplayer Worker; edits stay in this browser and no request leaves the page.
  const OFFLINE_DEV_PREVIEW = (() => {
    const host = window.location.hostname;
    return (host === "127.0.0.1" || host === "localhost") &&
      new URLSearchParams(window.location.search).get("offline") === "1";
  })();

  const origins = resolveOrigins(window.DILAB_CONFIG, window.location);
  const MP_WORKER_ORIGIN = origins.mpWorkerOrigin;
  const MP_WS_ORIGIN = origins.mpWsOrigin;
  const GITHUB_OAUTH_RELAY = origins.githubOAuthRelay;
  const USE_WS_MULTIPLAYER = origins.useWsMultiplayer;

  let wsAuthTicket = "";
  let idleKicked = false;
  let disposed = false;
  let multiplayerConnected = false;
  let mpWs = null;
  let mpEventSource = null;
  let mpHeartbeatTimer = null;
  let mpReconnectTimer = null;
  let mpReconnectMs = RECONNECT_MIN_MS;
  let mpConsecutiveHandshakeFails = 0;
  let ticketRefresh = null; // in-flight tryRefreshExpiredWsSession()

  const getAuth = () => getState().authState;
  const setAuth = (auth) => dispatch({ type: "auth/set", auth });

  function hasVerifiedAccess() {
    if (OFFLINE_DEV_PREVIEW) return true;
    const authState = getAuth();
    return Boolean(wsAuthTicket && (!authState.isGuest || authState.isGoogleVisitor));
  }

  const mpTransport = createActionTransport({
    isDisabled: () => idleKicked || OFFLINE_DEV_PREVIEW,
    getClientId: () => clientId,
    useWsMultiplayer: USE_WS_MULTIPLAYER,
    getWs: () => mpWs,
    getWsAuthTicket: () => wsAuthTicket,
    mpWorkerOrigin: MP_WORKER_ORIGIN,
    getWorldId: () => getState().currentWorldId
  });
  const _clearMpPending = mpTransport.clearPending;
  const postAction = mpTransport.postAction;

  // -- Connection ---------------------------------------------------------------------------------

  function setConnected(connected) {
    multiplayerConnected = connected;
    deps.onStatusChange(connected);
  }

  function cancelTimer(id) {
    if (id !== null) timers.cancel(id);
    return null;
  }

  function disconnectMultiplayer(reason) {
    mpReconnectTimer = cancelTimer(mpReconnectTimer);
    mpHeartbeatTimer = cancelTimer(mpHeartbeatTimer);
    if (mpWs) {
      const old = mpWs;
      mpWs = null;
      old.close(1000, reason || "logout");
    }
    if (mpEventSource) {
      mpEventSource.close();
      mpEventSource = null;
    }
    _clearMpPending();
    setConnected(false);
  }

  // Signs a Google visitor out because the server no longer accepts the session.
  function dropGuestSession(message) {
    authEpoch++;
    writeStorage(GUEST_SESSION_KEY, "");
    wsAuthTicket = "";
    disconnectMultiplayer();
    clearVisitorIdentity();
    deps.onSessionLost();
    initGoogleSignIn();
    showToast(message);
  }

  // Runs after repeated failed handshakes, which is how an expired ticket shows up. Resolves to
  // false when the player has to sign in again.
  function tryRefreshExpiredWsSession() {
    if (!ticketRefresh) {
      ticketRefresh = refreshWsTicket()
        .catch(() => true) // offline: keep retrying with the ticket we have
        .finally(() => { ticketRefresh = null; });
    }
    return ticketRefresh;
  }

  async function refreshWsTicket() {
    const epoch = authEpoch;
    const authState = getAuth();
    if (!authState.isGuest && authState.ghLogin) {
      const tRes = await requestWsTicket(MP_WORKER_ORIGIN, readStoredGhToken());
      if (epoch !== authEpoch) return false;
      if (!tRes) return true;
      if (tRes.status === 401) {
        authEpoch++;
        wsAuthTicket = "";
        disconnectMultiplayer();
        deps.onIdentityChange();
        deps.onSessionLost();
        showToast("GitHub 로그인 세션이 만료되었습니다. 다시 로그인해 주세요.");
        return false;
      }
      if (!tRes.ok) return true;
      const tj = await tRes.json();
      if (epoch !== authEpoch) return false;
      if (tj && tj.ok && tj.ticket) {
        wsAuthTicket = tj.ticket;
        mpConsecutiveHandshakeFails = 0;
        if (typeof tj.isAdmin === "boolean" || typeof tj.isHuiyeol === "boolean") {
          setAuth({ isHuiyeol: Boolean(tj.isAdmin || tj.isHuiyeol) });
          deps.onIdentityChange();
        }
      }
      return true;
    }
    if (authState.isGoogleVisitor && wsAuthTicket) {
      const gRes = await fetchGuestSession(MP_WORKER_ORIGIN, wsAuthTicket);
      if (epoch !== authEpoch) return false;
      if (gRes && gRes.status === 401) {
        dropGuestSession("방문자 임시 세션(24시간)이 만료되었습니다. 다시 로그인해 주세요.");
        return false;
      }
    }
    return true;
  }

  function scheduleReconnect(maxMs) {
    if (mpReconnectTimer !== null) return;
    const delay = mpReconnectMs;
    mpReconnectMs = Math.min(maxMs, Math.round(mpReconnectMs * 1.5));
    mpReconnectTimer = timers.after(delay, () => {
      mpReconnectTimer = null;
      connectWebSocketMultiplayer();
    });
  }

  function handleSocketLoss(ws, openedOnce) {
    if (mpWs !== ws) return;
    mpWs = null;
    mpHeartbeatTimer = cancelTimer(mpHeartbeatTimer);
    setConnected(false);
    _clearMpPending("연결 재시도 중");
    if (disposed || idleKicked || !wsAuthTicket) return;
    mpConsecutiveHandshakeFails = openedOnce ? 0 : mpConsecutiveHandshakeFails + 1;
    if (mpConsecutiveHandshakeFails < 2) {
      scheduleReconnect(5000);
      return;
    }
    tryRefreshExpiredWsSession().then((shouldContinue) => {
      if (!shouldContinue || disposed || idleKicked || !wsAuthTicket || mpWs) return;
      scheduleReconnect(8000);
    });
  }

  function connectWebSocketMultiplayer() {
    if (disposed || idleKicked || mpWs || typeof WebSocket === "undefined") return;
    if (!wsAuthTicket || !MP_WS_ORIGIN) return;
    mpReconnectTimer = cancelTimer(mpReconnectTimer);
    const ws = new WebSocket(
      buildWsUrl({ wsOrigin: MP_WS_ORIGIN, clientId, worldId: getState().currentWorldId, ticket: wsAuthTicket })
    );
    mpWs = ws;
    let openedOnce = false;

    ws.onopen = () => {
      if (mpWs !== ws) return;
      openedOnce = true;
      mpConsecutiveHandshakeFails = 0;
      mpReconnectMs = RECONNECT_MIN_MS;
      cancelTimer(mpHeartbeatTimer);
      mpHeartbeatTimer = timers.every(HEARTBEAT_MS, () => {
        if (ws.readyState === WebSocket.OPEN) ws.send("ping");
      });
    };

    ws.onmessage = (ev) => {
      // A socket replaced by a world switch can still deliver messages of the previous world.
      if (mpWs !== ws || ev.data === "pong") return;
      const msg = parseMessage(ev.data);
      if (!msg || mpTransport.handleAckMessage(msg)) return;
      receiveMessage(msg);
    };

    ws.onclose = (ev) => {
      if (mpWs === ws && ev && ev.code === CLOSE_SESSION_REVOKED) {
        dropGuestSession("세션이 관리자에 의해 종료되었습니다.");
        return;
      }
      handleSocketLoss(ws, openedOnce);
    };
    ws.onerror = () => ws.close();
  }

  function parseMessage(data) {
    try {
      const msg = JSON.parse(data);
      return msg && msg.type ? msg : null;
    } catch (_) {
      return null;
    }
  }

  function receiveMessage(msg) {
    if (msg.type === "init") setConnected(true);
    deps.onMessage(msg);
  }

  function connectMultiplayer() {
    deps.onStatusChange(multiplayerConnected);
    if (OFFLINE_DEV_PREVIEW) return;
    if (USE_WS_MULTIPLAYER) {
      connectWebSocketMultiplayer();
      return;
    }
    if (disposed || idleKicked || mpEventSource || typeof EventSource === "undefined") return;
    const es = new EventSource(`/api/events?cid=${encodeURIComponent(clientId)}`);
    mpEventSource = es;
    es.onmessage = (ev) => {
      if (mpEventSource !== es) return;
      const msg = parseMessage(ev.data);
      if (msg) receiveMessage(msg);
    };
    es.onerror = () => {
      if (mpEventSource === es) setConnected(false);
    };
  }

  function ensureConnected() {
    if (!mpWs && !mpEventSource) connectMultiplayer();
  }

  // Call right after the core switched worlds: the socket belongs to one world.
  function reconnectForWorld() {
    _clearMpPending("월드 전환");
    disconnectMultiplayer("switch_world");
    mpReconnectMs = RECONNECT_MIN_MS;
    connectMultiplayer();
  }

  function setIdleKicked(value) {
    idleKicked = value;
    if (idleKicked) disconnectMultiplayer("idle");
  }

  // -- Identity -----------------------------------------------------------------------------------

  // Goes up on every login, logout and lost session, so a slower earlier login cannot win later.
  let authEpoch = 0;
  let signedInToken = "";

  function resolveMemberFaceUv(name, ghLogin) {
    const custom = readStorage("localStorage", CUSTOM_FACE_UV_KEY);
    if (custom) return custom;
    const lookup = window.YHIHCore && window.YHIHCore.lookupFaceUvByName;
    return lookup ? lookup(ghLogin) || lookup(name) || "" : "";
  }

  // serverIsAdmin undefined keeps the verified admin flag as long as the login stays the same.
  function setIdentity(nextName, nextGhLogin, nextAvatarUrl, serverIsAdmin) {
    const prev = getAuth();
    const ghLogin = String(nextGhLogin || "").trim();
    if (!ghLogin) {
      clearVisitorIdentity();
      return;
    }
    const name = String(nextName || ghLogin).trim().slice(0, 24);
    const keepPriorAdmin = serverIsAdmin === undefined && normKey(prev.ghLogin) === normKey(ghLogin);
    setAuth({
      ghLogin,
      name,
      isGuest: false,
      isGoogleVisitor: false,
      guestEmailMasked: "",
      guestAffiliation: "",
      guestOwnerKey: "",
      avatarUrl: String(nextAvatarUrl || "").trim(),
      faceUv: resolveMemberFaceUv(name, ghLogin),
      isHuiyeol: keepPriorAdmin ? prev.isHuiyeol : isAdminIdentity(name, ghLogin, serverIsAdmin)
    });
    writeStorage(PLAYER_NAME_KEY, name);
    deps.onIdentityChange();
  }

  function clearVisitorIdentity() {
    signedInToken = "";
    setAuth({
      ghLogin: "",
      name: "Guest",
      isGuest: true,
      isGoogleVisitor: false,
      guestEmailMasked: "",
      guestAffiliation: "",
      guestOwnerKey: "",
      avatarUrl: "",
      faceUv: "",
      isHuiyeol: false
    });
    writeStorage(PLAYER_NAME_KEY, "");
    deps.onIdentityChange();
  }

  // The popup message, the storage event, the BroadcastChannel and the poll all report the same
  // login. They share one request per token, so the socket is opened once.
  const authInFlight = new Map(); // token -> Promise<boolean>
  function authenticateGitHubToken(token) {
    if (!token) return Promise.resolve(false);
    if (token === signedInToken && wsAuthTicket) return Promise.resolve(true);
    let pending = authInFlight.get(token);
    if (!pending) {
      pending = signInWithGitHub(token)
        .catch(() => false)
        .finally(() => authInFlight.delete(token));
      authInFlight.set(token, pending);
    }
    return pending;
  }

  async function signInWithGitHub(token) {
    const epoch = ++authEpoch;
    const isStale = () => disposed || epoch !== authEpoch;
    const r = await fetch("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }
    });
    if (!r.ok) return false;
    const u = await r.json();
    if (isStale() || !u || !u.login) return false;
    writeStorage(GH_TOKEN_KEY, token);

    const core = window.YHIHCore;
    if (core) await core.fetchMemberLinks(true);
    if (isStale()) return false;

    let ticket = "";
    let serverIsAdmin = false;
    const tRes = await requestWsTicket(MP_WORKER_ORIGIN, token).catch(() => null);
    if (tRes && tRes.ok) {
      const tj = await tRes.json().catch(() => null);
      if (tj && tj.ok && tj.ticket) ticket = tj.ticket;
      serverIsAdmin = Boolean(tj && (tj.isAdmin || tj.isHuiyeol));
    }
    if (isStale()) return false;

    wsAuthTicket = ticket;
    const linkedKo = core ? core.getLinkedMemberName(u.login) : "";
    const displayName = linkedKo || u.name || u.login;
    setIdentity(displayName, u.login, u.avatar_url || "", serverIsAdmin);
    signedInToken = token;
    disconnectMultiplayer("relogin");
    connectMultiplayer();
    if (!ticket) {
      showToast("GitHub 로그인은 확인했지만 게임 서버 인증에 실패했습니다. 잠시 후 새로고침해 주세요.");
    } else {
      showToast(linkedKo ? `GitHub 로그인: ${displayName} (@${u.login})` : `GitHub 로그인: @${u.login} (메뉴에서 본인 이름을 연동하세요)`);
    }
    return true;
  }

  function applyGoogleVisitorSession(token, guest) {
    wsAuthTicket = token;
    signedInToken = "";
    const name = String(guest.displayName || guest.name || "Visitor").slice(0, 24);
    setAuth({
      ghLogin: "",
      name,
      isGuest: true,
      isGoogleVisitor: true,
      isHuiyeol: false,
      avatarUrl: String(guest.picture || ""),
      faceUv: "",
      guestEmailMasked: String(guest.emailMasked || ""),
      guestAffiliation: String(guest.affiliation || ""),
      guestOwnerKey: String(guest.ownerKey || "")
    });
    writeStorage(GUEST_SESSION_KEY, token);
    writeStorage(PLAYER_NAME_KEY, name);
    deps.onIdentityChange();
  }

  async function handleGoogleCredentialResponse(resp) {
    const cred = resp && resp.credential;
    if (!cred || disposed) return;
    const epoch = ++authEpoch;
    setGoogleStatus("Google 본인 확인 중...");
    let r = null;
    let json = null;
    try {
      r = await fetch(`${MP_WORKER_ORIGIN}/api/google-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: cred })
      });
      json = await r.json().catch(() => null);
    } catch (_) {
      setGoogleStatus("네트워크 오류로 로그인하지 못했습니다.");
      showToast("네트워크 오류로 Google 로그인에 실패했습니다.");
      return;
    }
    if (disposed || epoch !== authEpoch) return;
    if (!r.ok || !json || !json.ok || !json.token) {
      const errMsg = (json && json.error) || `로그인 실패 (HTTP ${r.status})`;
      setGoogleStatus(errMsg);
      showToast(errMsg);
      return;
    }
    setGoogleStatus("");
    applyGoogleVisitorSession(json.token, json.guest || {});
    disconnectMultiplayer("relogin");
    connectMultiplayer();
    showToast(`${getAuth().name}님 환영합니다! (Google 방문자 확인 완료)`);
    deps.onLoggedIn();
  }

  async function restoreSavedGuestSession() {
    const tok = readStorage("localStorage", GUEST_SESSION_KEY);
    if (!tok.startsWith("gst_") || !MP_WORKER_ORIGIN) return false;
    const epoch = authEpoch;
    try {
      const r = await fetchGuestSession(MP_WORKER_ORIGIN, tok);
      if (r.status === 401) writeStorage(GUEST_SESSION_KEY, "");
      if (!r.ok) return false;
      const json = await r.json();
      if (!json || !json.ok || !json.guest) return false;
      if (disposed || epoch !== authEpoch) return true; // another login finished first
      applyGoogleVisitorSession(tok, json.guest);
      connectMultiplayer();
      return true;
    } catch (_) {
      return false;
    }
  }

  let googleSignInState = "idle"; // idle | loading | ready
  async function initGoogleSignIn() {
    const { googleSigninBtn } = deps;
    if (googleSignInState !== "idle" || !googleSigninBtn || !MP_WORKER_ORIGIN || OFFLINE_DEV_PREVIEW) return;
    googleSignInState = "loading";
    let googleClientId = "";
    try {
      const r = await fetch(`${MP_WORKER_ORIGIN}/api/auth-config`, { cache: "no-store" });
      if (r.ok) {
        const j = await r.json();
        googleClientId = String((j && j.googleClientId) || "").trim();
      }
    } catch (_) {
      googleClientId = "";
    }
    if (disposed) return;
    if (!googleClientId) {
      googleSignInState = "idle";
      setGoogleStatus("Google 로그인 준비 중입니다.");
      return;
    }
    let tries = 0;
    const mountBtn = () => {
      const gsi = window.google && window.google.accounts && window.google.accounts.id;
      if (!gsi) {
        // Google's script loads on its own schedule.
        if (++tries < 25) timers.after(300, mountBtn);
        else googleSignInState = "idle";
        return;
      }
      gsi.initialize({ client_id: googleClientId, callback: handleGoogleCredentialResponse, auto_select: false });
      googleSigninBtn.innerHTML = "";
      const available = (googleSigninBtn.clientWidth || window.innerWidth - 76) - 4;
      gsi.renderButton(googleSigninBtn, {
        theme: "outline",
        size: "large",
        width: Math.max(196, Math.min(280, Math.floor(available))),
        text: "signin_with",
        locale: "ko"
      });
      googleSignInState = "ready";
      setGoogleStatus("");
    };
    mountBtn();
  }

  // -- GitHub OAuth window ------------------------------------------------------------------------

  let activeGhPopup = null;
  let activeGhPollId = null;

  function startGitHubOAuthLogin() {
    if (!GITHUB_OAUTH_RELAY) {
      showToast("OAuth 서버 주소가 설정되지 않았습니다 (js/config.js 확인).");
      return;
    }
    const baseAuthUrl = `${GITHUB_OAUTH_RELAY}/auth?origin=${encodeURIComponent(window.location.origin)}&next=yhih`;
    const inIframe = window.self !== window.top;
    const redirectToAuth = () => {
      writeStorage(
        "dilab_oauth_return_yhih",
        JSON.stringify({ ts: Date.now(), mode: inIframe ? "playground" : "standalone" })
      );
      // GitHub sends X-Frame-Options: DENY, so an embedded iframe must navigate the top window.
      if (inIframe) {
        try {
          window.top.location.assign(baseAuthUrl);
          return;
        } catch (_) {
          // A cross-origin parent may refuse; a named target is the next best way out of the frame.
          if (window.open(baseAuthUrl, "_top")) return;
        }
      }
      window.location.assign(baseAuthUrl);
    };
    const isStandaloneOrMobile =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || "");
    if (isStandaloneOrMobile) {
      redirectToAuth();
      return;
    }
    const w = 520;
    const h = 640;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) * 0.5));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) * 0.5));
    activeGhPopup = window.open(`${baseAuthUrl}&popup=1`, "dilab_gh_oauth", `width=${w},height=${h},left=${left},top=${top}`);
    if (!activeGhPopup) {
      redirectToAuth();
      return;
    }
    // The relay may send the popup to the main site instead of posting a message; the token then
    // shows up in this origin's storage.
    let polls = 0;
    cancelTimer(activeGhPollId);
    activeGhPollId = timers.every(800, () => {
      polls++;
      const tok = getAuth().isGuest ? readStoredGhToken() : "";
      if (tok) {
        authenticateGitHubToken(tok);
        if (activeGhPopup && !activeGhPopup.closed) activeGhPopup.close();
        activeGhPopup = null;
      }
      if (tok || polls >= 75 || !activeGhPopup || activeGhPopup.closed) activeGhPollId = cancelTimer(activeGhPollId);
    });
  }

  window.addEventListener("message", (ev) => {
    if (!ev.data || ev.data.type !== "dilab_github_oauth") return;
    if (!GITHUB_OAUTH_RELAY || ev.origin !== new URL(GITHUB_OAUTH_RELAY).origin) return;
    if (!activeGhPopup || ev.source !== activeGhPopup) return;
    activeGhPopup = null;
    if (ev.data.token) authenticateGitHubToken(ev.data.token);
    else if (ev.data.error) showToast(`GitHub 로그인 실패: ${ev.data.error}`);
  }, { signal });

  window.addEventListener("storage", (ev) => {
    if (ev.key === GH_TOKEN_KEY && ev.newValue && getAuth().isGuest) authenticateGitHubToken(ev.newValue);
  }, { signal });

  const authChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("dilab_auth") : null;
  if (authChannel) {
    authChannel.onmessage = (ev) => {
      const data = ev.data;
      if (data && data.type === "dilab_github_oauth" && data.token && getAuth().isGuest) authenticateGitHubToken(data.token);
    };
  }

  function logout() {
    authEpoch++;
    writeStorage(GH_TOKEN_KEY, "");
    writeStorage(GUEST_SESSION_KEY, "");
    try {
      sessionStorage.removeItem(GH_TOKEN_KEY);
    } catch (_) {
      // Blocked storage never held the token.
    }
    wsAuthTicket = "";
    disconnectMultiplayer();
    setIdentity("Guest", "", "");
    initGoogleSignIn();
    showToast("로그아웃했습니다. 다시 입장하려면 로그인해 주세요.");
  }

  // Signs in with whatever an earlier visit left in this browser.
  async function detectSavedIdentity() {
    if (OFFLINE_DEV_PREVIEW) {
      // Member-level local identity (never admin) so QA can walk, build and place furniture offline.
      setIdentity("Offline QA", "offline-qa", "");
      showToast("OFFLINE DEV PREVIEW · 서버 연결 없이 이 브라우저에서만 동작합니다.");
      return;
    }
    setIdentity("Guest", "", "");
    if (await authenticateGitHubToken(readStoredGhToken())) return;
    if (disposed || !getAuth().isGuest) return;
    if (!(await restoreSavedGuestSession())) initGoogleSignIn();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (USE_WS_MULTIPLAYER) {
      if (mpWs && mpWs.readyState === WebSocket.OPEN) mpWs.send(JSON.stringify({ cid: clientId, action: "leave" }));
    } else if (!OFFLINE_DEV_PREVIEW && mpEventSource && navigator.sendBeacon) {
      navigator.sendBeacon(
        "/api/action",
        new Blob([JSON.stringify({ cid: clientId, action: "leave" })], { type: "application/json" })
      );
    }
    cancelTimer(activeGhPollId);
    if (authChannel) authChannel.close();
    disconnectMultiplayer("leave");
  }

  return {
    OFFLINE_DEV_PREVIEW,
    MP_WORKER_ORIGIN,
    GITHUB_OAUTH_RELAY,
    postAction,
    connectMultiplayer,
    disconnectMultiplayer,
    ensureConnected,
    reconnectForWorld,
    setIdleKicked,
    isConnected: () => multiplayerConnected,
    getTicket: () => wsAuthTicket,
    hasVerifiedAccess,
    setIdentity,
    resolveMemberFaceUv,
    authenticateGitHubToken,
    startGitHubOAuthLogin,
    logout,
    detectSavedIdentity,
    dispose
  };
}

export {
  FIRE_AND_FORGET_ACTIONS,
  resolveOrigins,
  buildWsUrl,
  createActionTransport,
  requestWsTicket,
  fetchGuestSession,
  fetchGuestLogs,
  postGuestLogAction,
  readStoredGhToken,
  createNetClient
};
