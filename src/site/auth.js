// Shared GitHub OAuth & persistent multi-layer auto-login helper (used by calendar.js, board.js, src/admin/, race.js).

const AUTH_GH_KEY = "dilab_gh_token";
const AUTH_HUB_KEY = "dilab_hub_session";
const AUTH_MEMBER_KEY = "dilab_member_profile_v1";
const AUTH_COOKIE_MAX_AGE = 180 * 24 * 60 * 60;
const AUTH_IDB_NAME = "dilab_auth_store_v1";
const AUTH_IDB_STORE = "kv";
let authPersistRequested = false;
let authExchangeInFlight = null;

function requestPersistentStorageOnce() {
  if (authPersistRequested) return;
  authPersistRequested = true;
  try {
    if (navigator.storage && typeof navigator.storage.persist === "function") {
      navigator.storage.persist().catch(() => {});
    }
  } catch (_) {}
}

function readCookieValue(name) {
  try {
    const prefix = `${name}=`;
    const parts = String(document.cookie || "").split(";");
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i].trim();
      if (part.startsWith(prefix)) {
        return decodeURIComponent(part.slice(prefix.length));
      }
    }
  } catch (_) {}
  return "";
}

function writeCookieValue(name, value, maxAgeSec) {
  try {
    const secureFlag = window.location.protocol === "https:" ? "; Secure" : "";
    const encoded = value ? encodeURIComponent(value) : "";
    document.cookie = `${name}=${encoded}; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax${secureFlag}`;
  } catch (_) {}
}

function openAuthIdb() {
  return new Promise((resolve) => {
    try {
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      const req = window.indexedDB.open(AUTH_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(AUTH_IDB_STORE)) {
            db.createObjectStore(AUTH_IDB_STORE);
          }
        } catch (_) {}
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

async function idbGet(key) {
  const db = await openAuthIdb();
  if (!db) return "";
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTH_IDB_STORE, "readonly");
      const req = tx.objectStore(AUTH_IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result || "");
      req.onerror = () => resolve("");
      tx.oncomplete = () => {
        try { db.close(); } catch (_) {}
      };
    } catch (_) {
      try { db.close(); } catch (_) {}
      resolve("");
    }
  });
}

async function idbSet(key, value) {
  const db = await openAuthIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTH_IDB_STORE, "readwrite");
      tx.objectStore(AUTH_IDB_STORE).put(value, key);
      tx.oncomplete = () => {
        try { db.close(); } catch (_) {}
        resolve();
      };
      tx.onerror = () => {
        try { db.close(); } catch (_) {}
        resolve();
      };
    } catch (_) {
      try { db.close(); } catch (_) {}
      resolve();
    }
  });
}

async function idbDel(key) {
  const db = await openAuthIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUTH_IDB_STORE, "readwrite");
      tx.objectStore(AUTH_IDB_STORE).delete(key);
      tx.oncomplete = () => {
        try { db.close(); } catch (_) {}
        resolve();
      };
      tx.onerror = () => {
        try { db.close(); } catch (_) {}
        resolve();
      };
    } catch (_) {
      try { db.close(); } catch (_) {}
      resolve();
    }
  });
}

// Only the low-privilege hub session is mirrored into a cookie. GitHub OAuth tokens (admin: repo/admin:org)
// must never ride along in Cookie headers on every github.io request.
function isCookieMirrored(key) {
  return key === AUTH_HUB_KEY;
}

function readSyncedSecret(key) {
  let val = "";
  try {
    val = window.localStorage.getItem(key) || "";
  } catch (_) {}
  if (!val) {
    try {
      val = window.sessionStorage.getItem(key) || "";
    } catch (_) {}
  }
  if (!val && isCookieMirrored(key)) {
    val = readCookieValue(key);
  }
  if (val) {
    try {
      window.localStorage.setItem(key, val);
    } catch (_) {}
    try {
      window.sessionStorage.setItem(key, val);
    } catch (_) {}
    if (isCookieMirrored(key) && !readCookieValue(key)) {
      writeCookieValue(key, val, AUTH_COOKIE_MAX_AGE);
    }
  }
  return val;
}

function saveSyncedSecret(key, rawVal) {
  const val = String(rawVal || "").trim();
  if (!val) return;
  try {
    window.localStorage.setItem(key, val);
  } catch (_) {}
  try {
    window.sessionStorage.setItem(key, val);
  } catch (_) {}
  if (isCookieMirrored(key)) {
    writeCookieValue(key, val, AUTH_COOKIE_MAX_AGE);
  }
  idbSet(key, val).catch(() => {});
  requestPersistentStorageOnce();
}

function removeSyncedSecret(key) {
  try {
    window.localStorage.removeItem(key);
  } catch (_) {}
  try {
    window.sessionStorage.removeItem(key);
  } catch (_) {}
  writeCookieValue(key, "", 0);
  idbDel(key).catch(() => {});
}

export function migrateLegacyGhTokenCookie() {
  const legacy = readCookieValue(AUTH_GH_KEY);
  if (!legacy) return;
  try {
    if (!window.localStorage.getItem(AUTH_GH_KEY)) {
      window.localStorage.setItem(AUTH_GH_KEY, legacy);
      idbSet(AUTH_GH_KEY, legacy).catch(() => {});
    }
  } catch (_) {}
  writeCookieValue(AUTH_GH_KEY, "", 0);
}

let authGen = 0;

export const DILabAuth = {
  getAuthGen() {
    return authGen;
  },
  getRelayUrl() {
    return window.DILabUtil ? window.DILabUtil.getOAuthRelayUrl() : "";
  },
  isSessionToken(tok) {
    return typeof tok === "string" && tok.startsWith("dls_");
  },
  readToken() {
    return readSyncedSecret(AUTH_GH_KEY);
  },
  saveToken(tok) {
    saveSyncedSecret(AUTH_GH_KEY, tok);
  },
  readHubSession() {
    return readSyncedSecret(AUTH_HUB_KEY);
  },
  saveHubSession(tok) {
    if (this.isSessionToken(String(tok || "").trim())) {
      saveSyncedSecret(AUTH_HUB_KEY, tok);
    }
  },
  getHubToken() {
    return this.readHubSession() || this.readToken();
  },
  saveCachedMember(member) {
    if (!member || !member.login) return;
    try {
      const json = JSON.stringify(member);
      window.localStorage.setItem(AUTH_MEMBER_KEY, json);
      idbSet(AUTH_MEMBER_KEY, json).catch(() => {});
    } catch (_) {}
  },
  readCachedMember() {
    try {
      const raw = window.localStorage.getItem(AUTH_MEMBER_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && parsed.login ? parsed : null;
    } catch (_) {
      return null;
    }
  },
  async restoreSessionAsync() {
    const startGen = authGen;
    let hubSession = this.readHubSession();
    let ghToken = this.readToken();
    let member = this.readCachedMember();

    if (!hubSession) {
      const fromIdb = String((await idbGet(AUTH_HUB_KEY)) || "").trim();
      if (authGen !== startGen) return { hubSession: "", ghToken: "", hubToken: "", member: null };
      if (this.isSessionToken(fromIdb)) {
        hubSession = fromIdb;
        this.saveHubSession(hubSession);
      }
    }
    if (!ghToken) {
      const fromIdb = String((await idbGet(AUTH_GH_KEY)) || "").trim();
      if (authGen !== startGen) return { hubSession: "", ghToken: "", hubToken: "", member: null };
      if (fromIdb) {
        ghToken = fromIdb;
        this.saveToken(ghToken);
      }
    }
    if (!member) {
      const rawMember = await idbGet(AUTH_MEMBER_KEY);
      if (authGen !== startGen) return { hubSession: "", ghToken: "", hubToken: "", member: null };
      if (rawMember) {
        try {
          const parsed = typeof rawMember === "string" ? JSON.parse(rawMember) : rawMember;
          if (parsed && parsed.login) {
            member = parsed;
            window.localStorage.setItem(AUTH_MEMBER_KEY, JSON.stringify(member));
          }
        } catch (_) {}
      }
    }
    return {
      hubSession,
      ghToken,
      hubToken: hubSession || ghToken,
      member
    };
  },
  async exchangeHubSession(ghToken, opts) {
    const cleanTok = String(ghToken || "").trim();
    const force = Boolean(opts && opts.force);
    if (!cleanTok || this.isSessionToken(cleanTok)) return cleanTok;
    const existing = this.readHubSession();
    if (existing && !force) return existing;
    const relay = this.getRelayUrl();
    if (!relay) return "";
    if (authExchangeInFlight && !force) return authExchangeInFlight;
    const startGen = authGen;
    const p = (async () => {
      try {
        const res = await fetch(`${relay.replace(/\/+$/, "")}/session/exchange`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cleanTok}`
          }
        });
        if (authGen !== startGen || !res.ok) return "";
        const data = await res.json().catch(() => null);
        if (authGen !== startGen) return "";
        if (data && data.sessionToken && this.isSessionToken(data.sessionToken)) {
          this.saveHubSession(data.sessionToken);
          if (data.member && data.member.login) {
            this.saveCachedMember(data.member);
          }
          return data.sessionToken;
        }
        return "";
      } catch (_) {
        return "";
      } finally {
        if (authExchangeInFlight === p) authExchangeInFlight = null;
      }
    })();
    authExchangeInFlight = p;
    return p;
  },
  clearHubSessionOnly() {
    removeSyncedSecret(AUTH_HUB_KEY);
  },
  clearGhTokenOnly() {
    removeSyncedSecret(AUTH_GH_KEY);
  },
  clearToken(extraKeys) {
    authGen += 1;
    authExchangeInFlight = null;
    removeSyncedSecret(AUTH_GH_KEY);
    removeSyncedSecret(AUTH_HUB_KEY);
    try {
      window.localStorage.removeItem(AUTH_MEMBER_KEY);
      idbDel(AUTH_MEMBER_KEY).catch(() => {});
      if (Array.isArray(extraKeys)) {
        extraKeys.forEach((k) => window.localStorage.removeItem(k));
      }
    } catch (_) {}
  },
  async revokeHubSession(extraKeys) {
    const sessionTok = this.readHubSession();
    const relay = this.getRelayUrl();
    this.clearToken(extraKeys);
    if (sessionTok && relay) {
      try {
        await fetch(`${relay.replace(/\/+$/, "")}/session/logout`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${sessionTok}`
          },
          keepalive: true
        });
      } catch (_) {}
    }
  },
  openOAuth(nextRoute, onMissingRelay) {
    const relay = this.getRelayUrl();
    if (!relay) {
      if (typeof onMissingRelay === "function") onMissingRelay();
      return null;
    }
    const cleanRelay = relay.replace(/\/+$/, "");
    const baseAuthUrl = `${cleanRelay}/auth?origin=${encodeURIComponent(window.location.origin)}&next=${encodeURIComponent(nextRoute || "calendar")}`;
    const isStandaloneOrMobile =
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || "");
    if (isStandaloneOrMobile) {
      window.location.assign(baseAuthUrl);
      return null;
    }
    const popupUrl = `${baseAuthUrl}&popup=1`;
    const w = 540;
    const h = 680;
    const left = Math.round(window.screenX + (window.outerWidth - w) / 2);
    const top = Math.round(window.screenY + (window.outerHeight - h) / 2);
    const win = window.open(popupUrl, "dilab_github_oauth", `width=${w},height=${h},left=${left},top=${top}`);
    if (!win || win.closed || typeof win.closed === "undefined") {
      window.location.assign(baseAuthUrl);
      return null;
    }
    return win;
  },
  bindOAuthListener(opts) {
    const { getPopup, clearPopup, isActive, isLoggedOut, preferHub, onToken, onError } = opts || {};
    const dispatchAuth = (token, hubSession) => {
      if (hubSession && this.isSessionToken(hubSession)) {
        this.saveHubSession(hubSession);
      }
      if (token) {
        this.saveToken(token);
      }
      const chosen = preferHub ? hubSession || token : token;
      if (chosen && typeof onToken === "function") {
        onToken(chosen);
      }
    };
    window.addEventListener("message", (ev) => {
      if (typeof isActive === "function" && !isActive()) return;
      if (!ev.data || ev.data.type !== "dilab_github_oauth") return;
      const relay = this.getRelayUrl();
      if (!relay) return;
      try {
        if (ev.origin !== new URL(relay).origin) return;
      } catch (_) {
        return;
      }
      if (typeof getPopup === "function") {
        const popup = getPopup();
        if (!popup || ev.source !== popup) return;
      }
      if (typeof clearPopup === "function") clearPopup();
      if (ev.data.token || ev.data.hubSession) {
        dispatchAuth(ev.data.token || "", ev.data.hubSession || "");
      } else if (ev.data.error && typeof onError === "function") {
        onError(ev.data.error);
      }
    });
    window.addEventListener("storage", (ev) => {
      const keyMatched = preferHub
        ? ev.key === AUTH_HUB_KEY || ev.key === AUTH_GH_KEY
        : ev.key === AUTH_GH_KEY;
      if (
        keyMatched &&
        ev.newValue &&
        (typeof isLoggedOut !== "function" || isLoggedOut()) &&
        (typeof isActive !== "function" || isActive()) &&
        typeof onToken === "function"
      ) {
        onToken(ev.newValue);
      }
    });
    if (typeof BroadcastChannel === "function") {
      try {
        const bc = new BroadcastChannel("dilab_auth");
        bc.addEventListener("message", (ev) => {
          if (
            ev.data &&
            ev.data.type === "dilab_github_oauth" &&
            (ev.data.token || ev.data.hubSession) &&
            (typeof isLoggedOut !== "function" || isLoggedOut()) &&
            (typeof isActive !== "function" || isActive())
          ) {
            dispatchAuth(ev.data.token || "", ev.data.hubSession || "");
          }
        });
      } catch (_) {}
    }
  }
};

export function mountDILabAuth() {
  if (typeof window === "undefined") return;
  migrateLegacyGhTokenCookie();
  window.DILabAuth = DILabAuth;
}
