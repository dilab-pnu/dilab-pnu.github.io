// Your Home Is Here — Multiplayer Network & HTTP/WebSocket Transport Helpers (Classic Script)
(function () {
  const FIRE_AND_FORGET_ACTIONS = new Set(["move", "door_toggle", "pebble", "gun_shot", "leave"]);

  function resolveOrigins(config, loc) {
    const cfg = config || {};
    const l = loc || (typeof window !== "undefined" ? window.location : { hostname: "", search: "" });
    const mpWorkerOrigin = String(cfg.yhihApiOrigin || "").replace(/\/+$/, "");
    const mpWsOrigin = String(cfg.yhihWsOrigin || mpWorkerOrigin.replace(/^http/i, "ws")).replace(/\/+$/, "");
    const githubOAuthRelay = String(cfg.oauthApiOrigin || "").replace(/\/+$/, "");
    let mpOverride = "";
    try {
      mpOverride = new URLSearchParams(l.search || "").get("mp") || "";
    } catch (_) {
      mpOverride = "";
    }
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

    async function postAction(payload) {
      if (deps.isDisabled && deps.isDisabled()) return null;
      const bodyObj = Object.assign({ cid: deps.getClientId() }, payload);
      const useWs = Boolean(deps.useWsMultiplayer);
      if (useWs) {
        const ws = deps.getWs ? deps.getWs() : null;
        const openState = typeof WebSocket !== "undefined" ? WebSocket.OPEN : 1;
        if (ws && ws.readyState === openState) {
          if (FIRE_AND_FORGET_ACTIONS.has(bodyObj.action)) {
            try {
              ws.send(JSON.stringify(bodyObj));
              return { ok: true, status: 200, json: async () => ({ ok: true }) };
            } catch (_) {}
          } else {
            return new Promise((resolve) => {
              const reqId = `r_${++reqSeq}`;
              const timer = setTimeout(() => {
                pendingReqs.delete(reqId);
                resolve({ ok: false, status: 504, json: async () => ({ error: "요청 시간 초과" }) });
              }, 5000);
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
        }
        const ticket = deps.getWsAuthTicket ? deps.getWsAuthTicket() : "";
        const workerOrigin = deps.mpWorkerOrigin || "";
        if (bodyObj.action === "move" || !ticket || !workerOrigin) {
          // Never fall back to HTTP POST for high-frequency move packets or unauthenticated sessions
          return null;
        }
        try {
          const worldId = deps.getWorldId ? deps.getWorldId() : "main";
          const res = await fetch(`${workerOrigin}/api/action?world=${encodeURIComponent(worldId)}`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-YHIH-Ticket": ticket
            },
            body: JSON.stringify(bodyObj)
          });
          return res;
        } catch (_) {
          return null;
        }
      }

      try {
        const res = await fetch("/api/action", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyObj)
        });
        return res;
      } catch (_) {
        return null;
      }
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

  window.YHIHNet = Object.freeze({
    FIRE_AND_FORGET_ACTIONS,
    resolveOrigins,
    buildWsUrl,
    createActionTransport,
    requestWsTicket,
    fetchGuestSession,
    fetchGuestLogs,
    postGuestLogAction
  });
})();
