// DI Lab @ PNU — Lab-Members-Only Real-Name Suggestion Board (#board)
// Access Gate: GitHub Organization 'dilab-pnu' members (reuses 1-click OAuth relay & sessionStorage token).
// Author Policy: Real-name only (verified GitHub name & @login enforced server-side).
// Storage: Shared remote Cloudflare D1 database via Worker '/board' endpoint (+ localhost preview localStorage fallback).

(function () {
  const ORG_NAME = (window.DILAB_CONFIG && window.DILAB_CONFIG.org) || "dilab-pnu";
  const LOCAL_PREVIEW_KEY = "dilab_board_local_preview_v1";
  const REMOTE_CACHE_KEY = "dilab_board_remote_cache_v1";
  const MEMBER_PROFILE_KEY = "dilab_member_profile_v1";
  const NOTIF_CACHE_KEY = "dilab_board_notifications_v1";

  function readCachedNotifications() {
    if (window.DILabUtil && typeof window.DILabUtil.readCachedNotifications === "function") {
      return window.DILabUtil.readCachedNotifications();
    }
    try {
      const raw = window.localStorage.getItem(NOTIF_CACHE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveCachedNotifications(list) {
    if (window.DILabUtil && typeof window.DILabUtil.saveCachedNotifications === "function") {
      window.DILabUtil.saveCachedNotifications(list);
      return;
    }
    try {
      window.localStorage.setItem(NOTIF_CACHE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
    } catch (_) {}
  }

  function readStoredToken() {
    if (window.DILabAuth && typeof window.DILabAuth.getHubToken === "function") {
      return window.DILabAuth.getHubToken();
    }
    try {
      const tok = window.localStorage.getItem("dilab_gh_token") || window.sessionStorage.getItem("dilab_gh_token") || "";
      if (tok) {
        window.localStorage.setItem("dilab_gh_token", tok);
        window.sessionStorage.setItem("dilab_gh_token", tok);
      }
      return tok;
    } catch (_) {
      return "";
    }
  }

  function saveStoredToken(tok) {
    const clean = String(tok || "").trim();
    if (!clean) return;
    if (window.DILabAuth) {
      if (window.DILabAuth.isSessionToken(clean)) {
        window.DILabAuth.saveHubSession(clean);
      } else {
        window.DILabAuth.saveToken(clean);
      }
      return;
    }
    try {
      window.localStorage.setItem("dilab_gh_token", clean);
      window.sessionStorage.setItem("dilab_gh_token", clean);
    } catch (_) {}
  }

  function clearStoredToken() {
    if (window.DILabAuth && typeof window.DILabAuth.clearToken === "function") {
      window.DILabAuth.clearToken([MEMBER_PROFILE_KEY]);
      return;
    }
    try {
      window.localStorage.removeItem("dilab_gh_token");
      window.sessionStorage.removeItem("dilab_gh_token");
      window.localStorage.removeItem(MEMBER_PROFILE_KEY);
    } catch (_) {}
  }

  function saveCachedMember(member) {
    if (window.DILabAuth && typeof window.DILabAuth.saveCachedMember === "function") {
      window.DILabAuth.saveCachedMember(member);
      return;
    }
    try {
      if (member && member.login) {
        window.localStorage.setItem(MEMBER_PROFILE_KEY, JSON.stringify(member));
      }
    } catch (_) {}
  }

  function readCachedMember() {
    if (window.DILabAuth && typeof window.DILabAuth.readCachedMember === "function") {
      return window.DILabAuth.readCachedMember();
    }
    try {
      const raw = window.localStorage.getItem(MEMBER_PROFILE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && parsed.login ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  const BOARD_CATEGORIES = {
    suggestion: { label: "건의사항", color: "#005bac" },
    equipment: { label: "장비·서버(HPC)", color: "#0d9488" },
    environment: { label: "연구실 환경·비품", color: "#059669" },
    seminar: { label: "랩미팅·세미나", color: "#9f1239" },
    free: { label: "자유·공유", color: "#475569" }
  };

  const BOARD_STATUSES = {
    open: { label: "접수됨", cls: "open" },
    reviewing: { label: "검토중", cls: "reviewing" },
    resolved: { label: "반영완료", cls: "resolved" }
  };

  const LOCAL_MOCK_USER = {
    login: "local-preview",
    name: "Lab Member",
    avatarUrl: "",
    isMaintainer: true,
    isOwner: true
  };

  function getOAuthRelayUrl() {
    if (window.DILabUtil && typeof window.DILabUtil.getOAuthRelayUrl === "function") {
      return window.DILabUtil.getOAuthRelayUrl();
    }
    if (window.DILAB_CONFIG && window.DILAB_CONFIG.oauthApiOrigin) {
      return String(window.DILAB_CONFIG.oauthApiOrigin).replace(/\/+$/, "");
    }
    return "";
  }

  function getBoardEndpoint() {
    const relay = getOAuthRelayUrl();
    return relay ? `${relay.replace(/\/+$/, "")}/board` : "";
  }

  function esc(str) {
    if (window.DILabUtil && typeof window.DILabUtil.esc === "function") return window.DILabUtil.esc(str);
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isLocalhostEnv() {
    return window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  }

  function formatTimestamp(raw) {
    if (!raw) return "";
    const str = String(raw).trim();
    const isoLike = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)
      ? str.replace(" ", "T") + "Z"
      : str;
    const d = new Date(isoLike);
    if (Number.isNaN(d.getTime())) return str.slice(0, 16);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${yyyy}.${mm}.${dd} ${hh}:${mi}`;
  }

  function sortPosts(posts) {
    return (Array.isArray(posts) ? posts : [])
      .slice()
      .sort((a, b) => {
        const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
        if (pinDiff !== 0) return pinDiff;
        return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
      });
  }

  function readStorageList(storage, key) {
    try {
      const raw = storage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeStorageList(storage, key, posts) {
    try {
      storage.setItem(key, JSON.stringify(sortPosts(posts)));
    } catch (_) {}
  }

  async function remoteBoardRequest(token, method, bodyObj) {
    const endpoint = getBoardEndpoint();
    if (!endpoint) throw new Error("원격 게시판 서버 주소가 설정되지 않았습니다.");
    const headers = {
      Accept: "application/json",
      Authorization: `Bearer ${token}`
    };
    const opts = { method, headers, cache: "no-store" };
    if (bodyObj !== undefined) {
      headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(bodyObj);
    }
    const res = await fetch(endpoint, opts);
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error((json && json.error) || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return {
      member: (json && json.member) || null,
      posts: sortPosts((json && json.posts) || []),
      notifications: Array.isArray(json && json.notifications) ? json.notifications : []
    };
  }

  const BoardStore = {
    loadRemoteCache() {
      return sortPosts(readStorageList(window.localStorage, REMOTE_CACHE_KEY));
    },
    saveRemoteCache(posts) {
      // Strip inline base64 images before caching in localStorage so quota (~5 MB) is not exhausted.
      const imgRe = /\[IMG:data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+\]/g;
      const compact = (Array.isArray(posts) ? posts : []).map((p) =>
        p && typeof p.body === "string" && p.body.includes("[IMG:data:")
          ? Object.assign({}, p, { body: p.body.replace(imgRe, "").trim() })
          : p
      );
      writeStorageList(window.localStorage, REMOTE_CACHE_KEY, compact);
    },
    async fetchRemote(token) {
      const data = await remoteBoardRequest(token, "GET");
      this.saveRemoteCache(data.posts);
      return data;
    },
    async postRemote(token, payload) {
      const data = await remoteBoardRequest(token, "POST", payload);
      this.saveRemoteCache(data.posts);
      return data;
    },
    loadLocal() {
      return sortPosts(readStorageList(window.localStorage, LOCAL_PREVIEW_KEY));
    },
    saveLocal(posts) {
      const sorted = sortPosts(posts);
      writeStorageList(window.localStorage, LOCAL_PREVIEW_KEY, sorted);
      return sorted;
    },
    mutateLocal(payload, user) {
      const sanitizeLocalBody = (raw) => {
        const imgRe = /\[IMG:(data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+)\]/g;
        let keptImg = "";
        const textOnly = String(raw || "")
          .trim()
          .replace(imgRe, (_, dataUrl) => {
            if (!keptImg && dataUrl.length <= 65000) keptImg = dataUrl;
            return "";
          })
          .trim()
          .slice(0, 4000);
        return keptImg ? (textOnly ? `${textOnly}\n[IMG:${keptImg}]` : `[IMG:${keptImg}]`) : textOnly;
      };
      const list = this.loadLocal();
      const nowIso = new Date().toISOString();
      const action = payload.action;
      if (action === "create_post") {
        list.unshift({
          id: `brd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          category: BOARD_CATEGORIES[payload.category] ? payload.category : "suggestion",
          status: "open",
          pinned: false,
          title: String(payload.title || "").trim().slice(0, 160),
          body: sanitizeLocalBody(payload.body),
          authorLogin: user.login,
          authorName: user.name,
          authorAvatar: user.avatarUrl || "",
          upvotes: [],
          upvoteCount: 0,
          upvotedByMe: false,
          comments: [],
          createdAt: nowIso,
          updatedAt: nowIso
        });
      } else if (action === "update_post") {
        const target = list.find((p) => p.id === payload.id);
        if (target) {
          target.category = BOARD_CATEGORIES[payload.category] ? payload.category : "suggestion";
          target.title = String(payload.title || "").trim().slice(0, 160);
          target.body = sanitizeLocalBody(payload.body);
          target.updatedAt = nowIso;
        }
      } else if (action === "delete_post") {
        return this.saveLocal(list.filter((p) => p.id !== payload.id));
      } else if (action === "set_status") {
        const target = list.find((p) => p.id === payload.id);
        if (target) {
          if (payload.status !== undefined && BOARD_STATUSES[payload.status]) {
            target.status = payload.status;
          }
          if (payload.pinned !== undefined) {
            target.pinned = Boolean(payload.pinned);
          }
          target.updatedAt = nowIso;
        }
      } else if (action === "toggle_upvote") {
        const target = list.find((p) => p.id === payload.id);
        if (target) {
          const ups = Array.isArray(target.upvotes) ? target.upvotes.slice() : [];
          const idx = ups.indexOf(user.login);
          if (idx >= 0) ups.splice(idx, 1);
          else ups.push(user.login);
          target.upvotes = ups;
          target.upvoteCount = ups.length;
          target.upvotedByMe = ups.includes(user.login);
        }
      } else if (action === "add_comment") {
        const target = list.find((p) => p.id === payload.postId);
        if (target) {
          if (!Array.isArray(target.comments)) target.comments = [];
          target.comments.push({
            id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            postId: target.id,
            body: String(payload.body || "").trim().slice(0, 1500),
            authorLogin: user.login,
            authorName: user.name,
            authorAvatar: user.avatarUrl || "",
            createdAt: nowIso,
            updatedAt: nowIso
          });
        }
      } else if (action === "delete_comment") {
        list.forEach((p) => {
          if (Array.isArray(p.comments)) {
            p.comments = p.comments.filter((c) => c.id !== payload.commentId);
          }
        });
      }
      return this.saveLocal(list);
    }
  };

  const boardState = {
    stage: "logged_out", // logged_out | checking | authorized | local_preview
    token: "",
    user: null,
    statusMsg: "",
    statusType: "info",
    syncing: false,
    busy: false,
    lastSyncedAt: "",
    catFilter: "all",
    statusFilter: "all",
    searchQuery: "",
    composeOpen: false,
    menuOpen: false, // phone only
    filterOpen: false, // phone only
    statusAt: 0,
    editingPostId: "",
    draft: null,
    expandedComments: {},
    notifications: readCachedNotifications(),
    posts: []
  };

  function notifyBrowserIfUnread(list) {
    if (!Array.isArray(list) || list.length === 0) return;
    if (typeof window.Notification !== "function" || window.Notification.permission !== "granted") return;
    try {
      const rawSeen = window.sessionStorage.getItem("dilab_seen_notifs_v1") || "[]";
      const seen = new Set(JSON.parse(rawSeen));
      let changed = false;
      list.forEach((n) => {
        if (!n || !n.id || seen.has(n.id)) return;
        seen.add(n.id);
        changed = true;
        new window.Notification("DI Lab 건의 게시판 · 반영완료 알림", {
          body: n.message || `"${n.postTitle}" 건의사항이 반영완료 처리되었습니다.`
        });
      });
      if (changed) {
        window.sessionStorage.setItem("dilab_seen_notifs_v1", JSON.stringify(Array.from(seen)));
      }
    } catch (_) {}
  }

  let activeRoot = null;
  let activePopupWin = null;
  let listenerBound = false;
  let visibilityHooked = false;

  function setStatus(msg, type) {
    boardState.statusMsg = msg || "";
    boardState.statusType = type || "info";
    boardState.statusAt = Date.now();
  }

  // Returns false when the user chooses to keep writing.
  function requestCloseBoardPanel() {
    if (boardState.menuOpen) {
      boardState.menuOpen = false;
      renderBoard();
      return true;
    }
    if (boardState.busy) return false;
    captureBoardDraft();
    const post = boardState.posts.find((p) => p.id === boardState.editingPostId) || null;
    const d = boardState.draft || { title: "", body: "" };
    const dirty = post
      ? d.title !== post.title ||
        d.body.trim() !== stripBoardImages(post.body).trim() ||
        d.category !== post.category ||
        boardState.pendingImageData !== extractBoardImage(post.body)
      : Boolean(d.title.trim() || d.body.trim() || boardState.pendingImageData);
    if (dirty && !window.confirm("작성 중인 내용을 지우고 닫을까요?")) return false;
    boardState.composeOpen = false;
    boardState.editingPostId = "";
    boardState.draft = null;
    boardState.pendingImageData = "";
    setStatus("", "info");
    renderBoard(true);
    return true;
  }

  async function verifyLabMemberToken(rawToken, opts) {
    const cleanTok = String(rawToken || "").trim();
    const silent = Boolean(opts && opts.silent);
    const isFallbackRetry = Boolean(opts && opts.isFallbackRetry);
    const startGen = window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function" ? window.DILabAuth.getAuthGen() : 0;
    const isStale = () => window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function" && window.DILabAuth.getAuthGen() !== startGen;
    if (!cleanTok) {
      setStatus("인증 토큰이 비어 있습니다.", "err");
      renderBoard();
      return;
    }

    boardState.token = cleanTok;
    if (silent) {
      boardState.syncing = true;
    } else {
      boardState.stage = "checking";
      setStatus("GitHub dilab-pnu 연구실 구성원 소속 여부를 확인하고 있습니다...", "info");
    }
    renderBoard();

    try {
      const res = await BoardStore.fetchRemote(cleanTok);
      if (isStale()) return;
      if (!res.member || !res.member.login) {
        throw new Error("사용자 인증 정보를 확인할 수 없습니다.");
      }
      saveStoredToken(cleanTok);
      saveCachedMember(res.member);

      boardState.user = res.member;
      boardState.posts = res.posts;
      boardState.notifications = Array.isArray(res.notifications) ? res.notifications : [];
      saveCachedNotifications(boardState.notifications);
      notifyBrowserIfUnread(boardState.notifications);
      boardState.stage = "authorized";
      boardState.syncing = false;
      boardState.lastSyncedAt = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
      setStatus("", "info");
      renderBoard();

      if (window.DILabAuth && !window.DILabAuth.isSessionToken(cleanTok)) {
        window.DILabAuth.exchangeHubSession(cleanTok).then((sessionTok) => {
          if (!isStale() && sessionTok && boardState.stage === "authorized" && boardState.token === cleanTok) {
            boardState.token = sessionTok;
          }
        });
      } else if (
        window.DILabAuth &&
        window.DILabAuth.isSessionToken(cleanTok) &&
        !boardState._roleRefreshAttempted &&
        res.member.roleStale === true
      ) {
        const ghTok = window.DILabAuth.readToken();
        if (ghTok && !window.DILabAuth.isSessionToken(ghTok)) {
          boardState._roleRefreshAttempted = true;
          window.DILabAuth.exchangeHubSession(ghTok, { force: true }).then((freshTok) => {
            if (isStale() || !freshTok || boardState.stage !== "authorized") return;
            const freshMember = window.DILabAuth.readCachedMember();
            boardState.token = freshTok;
            if (freshMember && freshMember.login && (freshMember.isMaintainer !== boardState.user.isMaintainer || freshMember.isOwner !== boardState.user.isOwner)) {
              boardState.user = freshMember;
              renderBoard();
            }
          });
        }
      }
    } catch (err) {
      if (isStale()) return;
      boardState.syncing = false;
      if (
        err &&
        err.status === 401 &&
        !isFallbackRetry &&
        window.DILabAuth &&
        window.DILabAuth.isSessionToken(cleanTok)
      ) {
        window.DILabAuth.clearHubSessionOnly();
        const fallbackGh = window.DILabAuth.readToken();
        if (fallbackGh && fallbackGh !== cleanTok) {
          return verifyLabMemberToken(fallbackGh, { silent, isFallbackRetry: true });
        }
      }
      if (err && (err.status === 401 || err.status === 403)) {
        clearStoredToken();
        boardState.token = "";
        boardState.user = null;
        boardState.stage = "logged_out";
        setStatus(
          err.status === 403
            ? `접근 제한: ${err.message} (연구실 GitHub Organization 구성원만 이용할 수 있습니다.)`
            : `로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.`,
          "err"
        );
        renderBoard();
        return;
      }
      const cachedMember = boardState.user || readCachedMember();
      if (cachedMember) {
        saveStoredToken(cleanTok);
        boardState.user = cachedMember;
        if (!boardState.posts || boardState.posts.length === 0) {
          boardState.posts = BoardStore.loadRemoteCache();
        }
        boardState.stage = "authorized";
        setStatus("일시적 연결 지연 — 자동 로그인 유지 중 (저장된 게시글을 표시합니다).", "info");
        renderBoard();
        return;
      }
      boardState.token = "";
      boardState.user = null;
      boardState.stage = "logged_out";
      setStatus(`로그인 확인 실패: ${err && err.message ? err.message : "오류가 발생했습니다."}`, "err");
      renderBoard();
    }
  }

  async function syncFromRemote(isRetry) {
    if (boardState.stage !== "authorized" || !boardState.token) return;
    boardState.syncing = true;
    renderBoard();
    try {
      const res = await BoardStore.fetchRemote(boardState.token);
      if (res.member) {
        boardState.user = res.member;
        saveCachedMember(res.member);
      }
      boardState.posts = res.posts;
      boardState.notifications = Array.isArray(res.notifications) ? res.notifications : [];
      saveCachedNotifications(boardState.notifications);
      notifyBrowserIfUnread(boardState.notifications);
      boardState.lastSyncedAt = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
      setStatus("", "info");
    } catch (err) {
      if (!isRetry && err && err.status === 401 && window.DILabAuth && window.DILabAuth.isSessionToken(boardState.token)) {
        const ghTok = window.DILabAuth.readToken();
        if (ghTok) {
          window.DILabAuth.clearHubSessionOnly();
          const refreshed = await window.DILabAuth.exchangeHubSession(ghTok);
          boardState.token = refreshed || ghTok;
          boardState.syncing = false;
          return syncFromRemote(true);
        }
      }
      if (err && (err.status === 401 || err.status === 403)) {
        clearStoredToken();
        boardState.token = "";
        boardState.user = null;
        boardState.stage = "logged_out";
        setStatus(
          err.status === 403
            ? `접근 제한: ${err.message} (연구실 GitHub Organization 구성원만 이용할 수 있습니다.)`
            : "로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.",
          "err"
        );
        return;
      }
      setStatus(`일시적 동기화 지연: ${err.message} (로그인은 유지됩니다)`, "info");
    } finally {
      boardState.syncing = false;
      renderBoard();
    }
  }

  function startOrgLogin() {
    if (window.DILabAuth) {
      activePopupWin = window.DILabAuth.openOAuth("board", () => {
        setStatus("OAuth Relay 주소가 설정되지 않았습니다. #admin에서 먼저 연동해 주세요.", "err");
        renderBoard();
      });
      return;
    }
    const relay = getOAuthRelayUrl();
    if (!relay) {
      setStatus("OAuth Relay 주소가 설정되지 않았습니다. #admin에서 먼저 연동해 주세요.", "err");
      renderBoard();
      return;
    }
    window.location.assign(`${relay.replace(/\/+$/, "")}/auth?origin=${encodeURIComponent(window.location.origin)}&next=board`);
  }

  function bindGlobalOAuthMessageOnce() {
    if (listenerBound || !window.DILabAuth) return;
    listenerBound = true;
    window.DILabAuth.bindOAuthListener({
      getPopup: () => activePopupWin,
      clearPopup: () => { activePopupWin = null; },
      isActive: () => Boolean(activeRoot && document.body.contains(activeRoot)),
      isLoggedOut: () => boardState.stage === "logged_out",
      preferHub: true,
      onToken: (tok) => verifyLabMemberToken(tok),
      onError: (errMsg) => {
        setStatus(`GitHub 로그인 실패: ${errMsg}`, "err");
        renderBoard();
      }
    });
  }

  function renderAvatarHtml(name, login, avatarUrl, small) {
    const cls = small ? "board-avatar sm" : "board-avatar";
    const rawUrl = String(avatarUrl || "").trim();
    const safeCandidate =
      window.DILabUtil && typeof window.DILabUtil.safeUrl === "function"
        ? window.DILabUtil.safeUrl(rawUrl)
        : rawUrl;
    const isValidImg =
      Boolean(safeCandidate) &&
      safeCandidate !== "#" &&
      (/^https?:\/\//i.test(safeCandidate) ||
        /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(safeCandidate) ||
        /^(assets\/|\.?\/)/i.test(safeCandidate));
    if (isValidImg) {
      return `<img class="${cls}" src="${esc(safeCandidate)}" alt="${esc(name || login)}" loading="lazy" referrerpolicy="no-referrer">`;
    }
    const base = String(name || login || "DL").trim();
    const initials = base.slice(0, 2).toUpperCase();
    return `<span class="${cls} fallback" aria-hidden="true">${esc(initials)}</span>`;
  }

  function renderHubTabsHtml(activeTab, unreadCount, isWorkspace) {
    if (window.DILabUtil && typeof window.DILabUtil.renderHubTabsHtml === "function") {
      return window.DILabUtil.renderHubTabsHtml(activeTab, unreadCount, isWorkspace);
    }
    return "";
  }

  function renderGateHtml() {
    const devPreviewBtn = isLocalhostEnv()
      ? `<button type="button" class="filter-btn" id="board-local-preview-btn">로컬 개발 미리보기 열기 (localhost 전용)</button>`
      : "";

    return `
      <div class="page-header">
        <h1 class="page-title">Lab Members Hub</h1>
        <p class="page-desc">랩미팅·학회 일정 공유 캘린더와 연구실 건의사항 실명 게시판을 연구실 구성원만 이용할 수 있는 비공개 공간입니다.</p>
      </div>
      ${renderHubTabsHtml("board", 0)}
      ${
        boardState.statusMsg
          ? `<div class="admin-banner ${esc(boardState.statusType)}" role="status" aria-live="polite">${esc(boardState.statusMsg)}</div>`
          : ""
      }
      <div class="admin-card cal-gate-card">
        <h2 class="admin-sec-title">DI Lab Members Only · 연구실 구성원 인증</h2>
        <p class="cal-gate-desc">
          <strong>${ORG_NAME}</strong> GitHub Organization에 소속된 구성원 계정으로 한 번 로그인하면 <strong>180일 자동 로그인</strong>이 유지되며 캘린더와 건의 게시판이 모두 열립니다.
          (${boardState.stage === "checking" ? "소속 확인 중..." : "모든 글과 댓글은 GitHub 실명(@아이디)으로만 등록되며, 외부 방문자에게는 공개되지 않습니다."})
        </p>
        <div class="cal-gate-actions">
          <button type="button" class="sim-btn" id="board-login-btn" ${boardState.stage === "checking" ? "disabled" : ""}>
            GitHub 조직원 로그인 (${ORG_NAME})
          </button>
          ${devPreviewBtn}
        </div>
      </div>
    `;
  }

  function getFilteredPosts() {
    const q = String(boardState.searchQuery || "").trim().toLowerCase();
    return boardState.posts.filter((p) => {
      if (boardState.catFilter !== "all" && p.category !== boardState.catFilter) return false;
      if (boardState.statusFilter !== "all" && p.status !== boardState.statusFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.body} ${p.authorName} ${p.authorLogin}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function stripBoardImages(raw) {
    return String(raw || "").replace(/\n?\[IMG:data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+\]/g, "").trim();
  }

  function extractBoardImage(raw) {
    const m = String(raw || "").match(/\[IMG:(data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+)\]/);
    return m ? m[1] : "";
  }

  // Browsers block top-level navigation to data: URLs, so open attached photos as a Blob URL.
  function openBoardImage(src) {
    const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(src || ""));
    if (!m) return;
    try {
      const bin = atob(m[2]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: m[1] }));
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (_) {}
  }
  if (!window.__dilabBoardImgClickBound) {
    window.__dilabBoardImgClickBound = true;
    document.addEventListener("click", (e) => {
      const img = e.target && e.target.closest ? e.target.closest("img.board-attach-img") : null;
      if (img) openBoardImage(img.getAttribute("src"));
    });
  }

  function renderBoardBodyWithImages(raw) {
    const str = String(raw || "");
    const imgRe = /\[IMG:(data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+)\]/g;
    let html = "";
    let lastIdx = 0;
    let m;
    while ((m = imgRe.exec(str)) !== null) {
      if (m.index > lastIdx) {
        html += esc(str.slice(lastIdx, m.index));
      }
      html += `<img class="board-attach-img" src="${m[1]}" alt="첨부 사진" style="max-width:100%;max-height:420px;border-radius:10px;margin-top:10px;display:block;border:1px solid rgba(148,163,184,0.28);cursor:zoom-in;">`;
      lastIdx = imgRe.lastIndex;
    }
    if (lastIdx < str.length) {
      html += esc(str.slice(lastIdx));
    }
    return html;
  }

  function renderFeedHtml() {
    const user = boardState.user || LOCAL_MOCK_USER;
    const filtered = getFilteredPosts();
    if (filtered.length === 0) {
      return `
        <div class="admin-card board-empty-card">
          <p class="board-empty-msg">
            ${
              boardState.posts.length === 0
                ? "등록된 건의사항이 아직 없습니다. 첫 의견을 남겨보세요."
                : "선택한 필터 또는 검색어에 해당하는 건의사항이 없습니다."
            }
          </p>
        </div>
      `;
    }

    return filtered
      .map((post) => {
        const cat = BOARD_CATEGORIES[post.category] || BOARD_CATEGORIES.suggestion;
        const st = BOARD_STATUSES[post.status] || BOARD_STATUSES.open;
        const myLoginLower = String(user.login || "").toLowerCase();
        const canModify = Boolean(
          user.isMaintainer || (myLoginLower && myLoginLower === String(post.authorLogin || "").toLowerCase())
        );
        const canPin = Boolean(user.isMaintainer);
        const comments = Array.isArray(post.comments) ? post.comments : [];
        const isExpanded =
          boardState.expandedComments[post.id] !== undefined
            ? boardState.expandedComments[post.id]
            : comments.length > 0;
        const upvoterTip =
          Array.isArray(post.upvotes) && post.upvotes.length > 0
            ? `공감한 구성원: ${post.upvotes.map((u) => "@" + u).join(", ")}`
            : "공감하기";

        return `
          <article class="admin-card board-post-card ${post.pinned ? "pinned" : ""}" data-post-id="${esc(post.id)}">
            <div class="board-post-head">
              <div class="board-badges">
                ${
                  post.pinned
                    ? `<span class="board-pin-badge">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 17v5"></path>
                          <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"></path>
                        </svg>
                        <span>상단 고정</span>
                      </span>`
                    : ""
                }
                <span class="board-cat-pill" style="--cat-col:${cat.color}">
                  <span class="cal-cat-dot" style="background:${cat.color}"></span>${esc(cat.label)}
                </span>
                <span class="board-status-badge ${esc(st.cls)}">${esc(st.label)}</span>
              </div>
              ${
                canModify || canPin
                  ? `<button type="button" class="hub-phone-only hub-icon-btn board-manage-btn" data-board-manage aria-label="글 관리" aria-expanded="false">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"></circle><circle cx="12" cy="12" r="1.9"></circle><circle cx="19" cy="12" r="1.9"></circle></svg>
                    </button>
                    <div class="board-head-controls">
                      ${
                        canModify
                          ? `<select class="board-status-select" data-board-status="${esc(post.id)}" aria-label="처리 상태 변경">
                              ${Object.entries(BOARD_STATUSES)
                                .map(([k, v]) => `<option value="${k}" ${post.status === k ? "selected" : ""}>${esc(v.label)}</option>`)
                                .join("")}
                            </select>`
                          : ""
                      }
                      ${
                        canPin
                          ? `<button type="button" class="filter-btn" data-board-pin="${esc(post.id)}" data-pinned="${post.pinned ? "1" : "0"}">${
                              post.pinned ? "고정해제" : "고정"
                            }</button>`
                          : ""
                      }
                      ${
                        canModify
                          ? `<button type="button" class="filter-btn" data-board-edit="${esc(post.id)}">수정</button>
                             <button type="button" class="filter-btn danger" data-board-del="${esc(post.id)}">삭제</button>`
                          : ""
                      }
                    </div>`
                  : ""
              }
            </div>

            <h2 class="board-post-title">${esc(post.title)}</h2>
            <div class="board-post-body">${renderBoardBodyWithImages(post.body)}</div>

            <div class="board-author-row">
              <div class="board-author-info">
                ${renderAvatarHtml(post.authorName, post.authorLogin, post.authorAvatar, false)}
                <span class="board-author-name">${esc(post.authorName)}</span>
                <span class="board-author-login mono">@${esc(post.authorLogin)}</span>
              </div>
              <span class="board-post-time mono">${esc(formatTimestamp(post.createdAt))}</span>
            </div>

            <div class="board-actions-bar">
              <button
                type="button"
                class="board-act-btn ${post.upvotedByMe ? "active" : ""}"
                data-board-upvote="${esc(post.id)}"
                title="${esc(upvoterTip)}"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path>
                </svg>
                <span>공감 ${Number(post.upvoteCount || 0)}</span>
              </button>
              <button
                type="button"
                class="board-act-btn ${isExpanded ? "open" : ""}"
                data-board-toggle-cmts="${esc(post.id)}"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
                <span>댓글 ${comments.length}</span>
              </button>
            </div>

            ${
              isExpanded
                ? `<div class="board-comments-wrap">
                    ${
                      comments.length > 0
                        ? `<div class="board-comment-list">
                            ${comments
                              .map((c) => {
                                const canDelCmt = Boolean(
                                  user.isMaintainer ||
                                    (myLoginLower && myLoginLower === String(c.authorLogin || "").toLowerCase())
                                );
                                return `
                                  <div class="board-comment-item">
                                    <div class="board-comment-head">
                                      <div class="board-author-info">
                                        ${renderAvatarHtml(c.authorName, c.authorLogin, c.authorAvatar, true)}
                                        <span class="board-author-name">${esc(c.authorName)}</span>
                                        <span class="board-author-login mono">@${esc(c.authorLogin)}</span>
                                      </div>
                                      <div class="board-comment-meta">
                                        <span class="board-post-time mono">${esc(formatTimestamp(c.createdAt))}</span>
                                        ${
                                          canDelCmt
                                            ? `<button type="button" class="board-cmt-del" data-board-del-cmt="${esc(c.id)}">삭제</button>`
                                            : ""
                                        }
                                      </div>
                                    </div>
                                    <div class="board-comment-body">${esc(c.body)}</div>
                                  </div>
                                `;
                              })
                              .join("")}
                          </div>`
                        : ""
                    }
                    <form class="board-comment-form" data-board-cmt-form="${esc(post.id)}">
                      <input
                        type="text"
                        class="board-cmt-input"
                        maxlength="1500"
                        placeholder="실명으로 댓글 남기기..."
                        aria-label="${esc(user.name)} (@${esc(user.login)}) 실명으로 댓글 남기기"
                        required
                      >
                      <button type="submit" class="sim-btn" ${boardState.busy ? "disabled" : ""}>등록</button>
                    </form>
                  </div>`
                : ""
            }
          </article>
        `;
      })
      .join("");
  }

  function renderMobileBottomNavHtml(unreadCount, composeOpen) {
    const badgeHtml = unreadCount > 0 ? `<span class="mbn-badge">${unreadCount > 9 ? "9+" : unreadCount}</span>` : "";
    return `
      <nav class="members-bottom-nav" aria-label="모바일 빠른 메뉴">
        <a href="#calendar" class="mbn-item">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          <span>캘린더</span>
        </a>
        <a href="#board" class="mbn-item active" aria-current="page">
          <span class="mbn-icon-wrap">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
            </svg>
            ${badgeHtml}
          </span>
          <span>게시판</span>
        </a>
        <a href="#playground" class="mbn-item">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="6" y1="11" x2="10" y2="11"></line>
            <line x1="8" y1="9" x2="8" y2="13"></line>
            <line x1="15" y1="12" x2="15.01" y2="12"></line>
            <line x1="18" y1="10" x2="18.01" y2="10"></line>
            <path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"></path>
          </svg>
          <span>게임</span>
        </a>
        <button type="button" class="mbn-item mbn-primary" id="board-mobile-compose-btn">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 20h9"></path>
            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
          </svg>
          <span>${composeOpen ? "작성 닫기" : "글쓰기"}</span>
        </button>
      </nav>
    `;
  }

  function renderBoardNotifBannerHtml() {
    const list = Array.isArray(boardState.notifications) ? boardState.notifications : [];
    const canAskDesktopNotif =
      typeof window.Notification === "function" && window.Notification.permission === "default";
    if (list.length === 0) return "";
    return `
      <div class="board-notif-banner" role="status">
        <div class="board-notif-head">
          <strong class="board-notif-title">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
            </svg>
            <span>반영완료 알림 (${list.length}건)</span>
          </strong>
          <div class="board-notif-actions">
            ${
              canAskDesktopNotif
                ? `<button type="button" class="filter-btn" id="board-enable-desktop-notif-btn">브라우저 알림 켜기</button>`
                : ""
            }
            <button type="button" class="filter-btn" id="board-mark-all-notifs-btn">모두 읽음</button>
          </div>
        </div>
        <div class="board-notif-list">
          ${list
            .map(
              (n) => `
                <div class="board-notif-item">
                  <span class="board-notif-dot" aria-hidden="true"></span>
                  <span class="board-notif-text">${esc(n.message || `"${n.postTitle}" 건의사항이 반영완료 되었습니다.`)}</span>
                  <span class="board-notif-time mono">${esc(formatTimestamp(n.createdAt))}</span>
                  <button type="button" class="filter-btn" data-board-notif-goto="${esc(n.postId)}">글 보기</button>
                  <button type="button" class="filter-btn" data-board-notif-read="${esc(n.id)}">확인</button>
                </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function renderWorkspaceHtml() {
    const user = boardState.user || LOCAL_MOCK_USER;
    const editingPost = boardState.editingPostId
      ? boardState.posts.find((p) => p.id === boardState.editingPostId) || null
      : null;
    const showCompose = boardState.composeOpen || Boolean(editingPost);

    const statusStale = boardState.statusType !== "err" && Date.now() - boardState.statusAt > 4000;
    const filtersOn =
      boardState.filterOpen ||
      boardState.catFilter !== "all" ||
      boardState.statusFilter !== "all" ||
      Boolean(boardState.searchQuery);

    return `
      <div class="hub-phone-only hub-appbar">
        <h1>건의 게시판</h1>
        <button type="button" class="hub-icon-btn ${filtersOn ? "active" : ""}" id="board-filter-btn" aria-label="검색 및 필터" aria-expanded="${filtersOn}">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>
        </button>
        <button type="button" class="hub-icon-btn" id="board-menu-btn" aria-label="메뉴">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"></circle><circle cx="12" cy="12" r="1.9"></circle><circle cx="19" cy="12" r="1.9"></circle></svg>
        </button>
      </div>
      <div class="hub-phone-only hub-panel-head hub-menu-head">
        <span></span>
        <strong>메뉴</strong>
        <button type="button" class="hub-head-btn" data-hub-close>닫기</button>
      </div>
      <div class="cal-top-bar">
        <div class="cal-top-heading">
          <h1 class="page-title" style="margin-bottom:4px;">Lab Members Hub</h1>
          <div class="cal-auth-sub">
            <span class="cal-sync-indicator ${boardState.stage === "authorized" ? "live" : ""}" aria-hidden="true"></span>
            ${
              boardState.stage === "local_preview"
                ? `로컬 미리보기 · ${esc(user.name)} (@${esc(user.login)})`
                : `${esc(user.name)} (@${esc(user.login)}) · 자동 로그인 유지${
                    boardState.lastSyncedAt ? ` · ${esc(boardState.lastSyncedAt)} 동기화` : ""
                  }`
            }
          </div>
        </div>
        <div class="cal-top-actions">
          <button type="button" class="sim-btn cal-desktop-add-btn" id="board-new-post-btn">
            ${showCompose && !editingPost ? "작성창 닫기" : "+ 건의사항 작성"}
          </button>
          ${
            boardState.stage === "authorized"
              ? `<button type="button" class="filter-btn" id="board-sync-btn" ${boardState.syncing ? "disabled" : ""}>${
                  boardState.syncing ? "동기화 중..." : "새로고침"
                }</button>`
              : ""
          }
          ${
            boardState.user && boardState.user.isOwner
              ? `<button type="button" class="filter-btn cal-visitor-btn" id="board-visitor-logs-btn">방문자 기록</button>`
              : ""
          }
          <a href="#home" class="filter-btn hub-phone-only">연구실 홈페이지</a>
          <a href="#admin" class="filter-btn">웹 관리자</a>
          <button type="button" class="filter-btn" id="board-logout-btn">${
            boardState.stage === "local_preview" ? "미리보기 종료" : "로그아웃"
          }</button>
        </div>
      </div>

      ${renderHubTabsHtml("board", boardState.notifications.length, true)}

      ${renderBoardNotifBannerHtml()}

      ${
        boardState.statusMsg
          ? `<div class="admin-banner hub-toast ${statusStale ? "stale" : ""} ${esc(boardState.statusType)}" role="status" aria-live="polite">${esc(boardState.statusMsg)}</div>`
          : ""
      }

      ${
        showCompose
          ? `<div class="admin-card board-compose-card" id="board-compose-card">
              <div class="hub-phone-only hub-panel-head">
                <button type="button" class="hub-head-btn" data-hub-close>취소</button>
                <strong>${editingPost ? "글 수정" : "새 글"}</strong>
                <button type="submit" form="board-post-form" class="hub-head-btn primary" ${boardState.busy ? "disabled" : ""}>${editingPost ? "저장" : "등록"}</button>
              </div>
              <div class="board-compose-head">
                <h2 class="admin-sec-title" style="margin:0;">${editingPost ? "건의사항 수정" : "새 건의사항 작성"}</h2>
                <span class="board-realname-pill">실명 등록: <strong>${esc(user.name)}</strong> (@${esc(user.login)})</span>
              </div>
              <form id="board-post-form" class="board-post-form">
                <div class="board-form-row">
                  <div class="admin-field" style="max-width:240px;">
                    <label for="board-in-cat">분류</label>
                    <select id="board-in-cat">
                      ${Object.entries(BOARD_CATEGORIES)
                        .map(
                          ([k, c]) => {
                            const selCat =
                              (boardState.draft && boardState.draft.category) ||
                              (editingPost ? editingPost.category : "suggestion");
                            return `<option value="${k}" ${selCat === k ? "selected" : ""}>${esc(c.label)}</option>`;
                          }
                        )
                        .join("")}
                    </select>
                  </div>
                  <div class="admin-field" style="flex:1;">
                    <label for="board-in-title">제목</label>
                    <input
                      type="text"
                      id="board-in-title"
                      maxlength="160"
                      placeholder="예: 공용 GPU 서버 디스크 정리 및 할당량 안내 요청"
                      value="${esc(
                        boardState.draft ? boardState.draft.title || "" : editingPost ? editingPost.title : ""
                      )}"
                      required
                    >
                  </div>
                </div>
                <div class="admin-field">
                  <label for="board-in-body">내용</label>
                  <textarea
                    id="board-in-body"
                    rows="5"
                    maxlength="4000"
                    placeholder="연구실 발전을 위한 건의사항, 불편한 점, 필요한 장비·비품, 세미나 제안 등을 자유롭게 적어주세요."
                    required
                  >${esc(
                    boardState.draft ? boardState.draft.body || "" : editingPost ? stripBoardImages(editingPost.body) : ""
                  )}</textarea>
                </div>
                <div class="admin-field">
                  <label for="board-in-image">사진 첨부 (선택)</label>
                  <input type="file" id="board-in-image" accept="image/*">
                  <div id="board-img-preview-wrap" style="margin-top:8px;${boardState.pendingImageData ? "" : "display:none;"}">
                    <img id="board-img-preview" src="${boardState.pendingImageData || ""}" alt="첨부 사진 미리보기" style="max-width:240px;max-height:180px;border-radius:8px;border:1px solid rgba(148,163,184,0.35);display:block;">
                    <button type="button" class="filter-btn danger" id="board-img-remove-btn" style="margin-top:6px;">사진 삭제</button>
                  </div>
                </div>
                <div class="board-form-actions">
                  <button type="submit" class="sim-btn" id="board-submit-btn" ${boardState.busy ? "disabled" : ""}>
                    ${editingPost ? "수정 저장" : "건의사항 등록"}
                  </button>
                  <button type="button" class="filter-btn" id="board-cancel-btn">취소</button>
                </div>
              </form>
            </div>`
          : ""
      }

      <div class="board-toolbar ${filtersOn ? "phone-open" : ""}">
        <div class="cal-cat-chips seg-track">
          <button type="button" class="seg-btn ${boardState.catFilter === "all" ? "active" : ""}" data-board-cat="all">전체</button>
          ${Object.entries(BOARD_CATEGORIES)
            .map(
              ([k, c]) => `
            <button type="button" class="seg-btn ${boardState.catFilter === k ? "active" : ""}" data-board-cat="${k}">
              <span class="cal-cat-dot" style="background:${c.color}"></span>${esc(c.label)}
            </button>
          `
            )
            .join("")}
        </div>
        <div class="board-search-wrap">
          <select id="board-status-filter" aria-label="상태 필터">
            <option value="all" ${boardState.statusFilter === "all" ? "selected" : ""}>전체 상태</option>
            ${Object.entries(BOARD_STATUSES)
              .map(
                ([k, v]) =>
                  `<option value="${k}" ${boardState.statusFilter === k ? "selected" : ""}>${esc(v.label)}</option>`
              )
              .join("")}
          </select>
          <input
            type="search"
            id="board-search-input"
            value="${esc(boardState.searchQuery)}"
            placeholder="제목·내용·작성자 검색"
            aria-label="건의사항 검색"
          >
        </div>
      </div>

      <div class="board-feed" id="board-feed-container">
        ${renderFeedHtml()}
      </div>

      <p class="cal-footnote">
        ${
          boardState.stage === "local_preview"
            ? "* 현재 로컬 미리보기 모드(브라우저 임시 저장)입니다. 실제 배포 사이트에서 GitHub 조직원 로그인 시 연구실 공유 DB(Cloudflare D1)에 실명으로 저장됩니다."
            : "* dilab-pnu GitHub Organization 구성원만 접근 가능하며, 모든 게시글·댓글은 실명(@GitHub ID)으로 연구실 공유 DB(Cloudflare D1)에 저장됩니다."
        }
      </p>
      ${renderMobileBottomNavHtml(boardState.notifications.length, showCompose && !editingPost)}
    `;
  }

  async function runBoardMutation(payload, okMsg) {
    if (boardState.busy) return;
    if (boardState.stage === "local_preview") {
      boardState.posts = BoardStore.mutateLocal(payload, boardState.user || LOCAL_MOCK_USER);
      if (payload.action === "create_post" || payload.action === "update_post") {
        boardState.composeOpen = false;
        boardState.editingPostId = "";
        boardState.draft = null;
        boardState.pendingImageData = "";
      }
      if (payload.action === "add_comment" && payload.postId) {
        boardState.expandedComments[payload.postId] = true;
      }
      if (okMsg) setStatus(okMsg, "ok");
      renderBoard(true);
      return;
    }

    if (boardState.stage !== "authorized" || !boardState.token) return;
    boardState.busy = true;
    renderBoard();
    let skipDraftAfter = false;
    try {
      const res = await BoardStore.postRemote(boardState.token, payload);
      if (res.member) boardState.user = res.member;
      boardState.posts = res.posts;
      boardState.notifications = Array.isArray(res.notifications) ? res.notifications : [];
      saveCachedNotifications(boardState.notifications);
      notifyBrowserIfUnread(boardState.notifications);
      boardState.lastSyncedAt = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
      if (payload.action === "create_post" || payload.action === "update_post") {
        boardState.composeOpen = false;
        boardState.editingPostId = "";
        boardState.draft = null;
        boardState.pendingImageData = "";
        skipDraftAfter = true;
      }
      if (payload.action === "add_comment" && payload.postId) {
        boardState.expandedComments[payload.postId] = true;
      }
      setStatus(okMsg || "", okMsg ? "ok" : "info");
    } catch (err) {
      if (err && err.status === 401 && window.DILabAuth && window.DILabAuth.isSessionToken(boardState.token)) {
        const ghTok = window.DILabAuth.readToken();
        if (ghTok) {
          window.DILabAuth.clearHubSessionOnly();
          const refreshed = await window.DILabAuth.exchangeHubSession(ghTok);
          if (refreshed || ghTok) {
            boardState.token = refreshed || ghTok;
            try {
              const retryRes = await BoardStore.postRemote(boardState.token, payload);
              if (retryRes.member) boardState.user = retryRes.member;
              boardState.posts = retryRes.posts;
              boardState.notifications = Array.isArray(retryRes.notifications) ? retryRes.notifications : [];
              saveCachedNotifications(boardState.notifications);
              notifyBrowserIfUnread(boardState.notifications);
              boardState.lastSyncedAt = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
              if (payload.action === "create_post" || payload.action === "update_post") {
                boardState.composeOpen = false;
                boardState.editingPostId = "";
                boardState.draft = null;
                boardState.pendingImageData = "";
                skipDraftAfter = true;
              }
              if (payload.action === "add_comment" && payload.postId) {
                boardState.expandedComments[payload.postId] = true;
              }
              setStatus(okMsg || "", okMsg ? "ok" : "info");
              return;
            } catch (retryErr) {
              err = retryErr;
            }
          }
        }
      }
      if (err && (err.status === 401 || err.status === 403)) {
        clearStoredToken();
        boardState.token = "";
        boardState.user = null;
        boardState.stage = "logged_out";
        setStatus(
          err.status === 403
            ? `접근 제한: ${err.message} (연구실 GitHub Organization 구성원만 이용할 수 있습니다.)`
            : "로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.",
          "err"
        );
        return;
      }
      setStatus(`요청 처리 실패: ${err.message}`, "err");
    } finally {
      boardState.busy = false;
      renderBoard(skipDraftAfter);
    }
  }

  function bindFeedEvents() {
    if (!activeRoot) return;
    const feedEl = document.getElementById("board-feed-container");
    if (!feedEl) return;

    feedEl.querySelectorAll("[data-board-upvote]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-board-upvote");
        if (!id) return;
        runBoardMutation({ action: "toggle_upvote", id }, "");
      });
    });

    feedEl.querySelectorAll("[data-board-toggle-cmts]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-board-toggle-cmts");
        if (!id) return;
        const post = boardState.posts.find((p) => p.id === id);
        const curExpanded =
          boardState.expandedComments[id] !== undefined
            ? boardState.expandedComments[id]
            : Boolean(post && post.comments && post.comments.length > 0);
        boardState.expandedComments[id] = !curExpanded;
        feedEl.innerHTML = renderFeedHtml();
        bindFeedEvents();
      });
    });

    feedEl.querySelectorAll("[data-board-status]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const id = sel.getAttribute("data-board-status");
        const status = sel.value;
        if (!id || !status) return;
        const msg =
          status === "resolved"
            ? "반영완료 처리되었습니다. 작성자에게 알림이 전송됩니다."
            : "건의사항 상태가 변경되었습니다.";
        runBoardMutation({ action: "set_status", id, status }, msg);
      });
    });

    feedEl.querySelectorAll("[data-board-pin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-board-pin");
        const wasPinned = btn.getAttribute("data-pinned") === "1";
        if (!id) return;
        runBoardMutation(
          { action: "set_status", id, pinned: !wasPinned },
          wasPinned ? "상단 고정을 해제했습니다." : "상단에 고정했습니다."
        );
      });
    });

    feedEl.querySelectorAll("[data-board-manage]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const open = btn.parentElement.classList.toggle("manage-open");
        btn.setAttribute("aria-expanded", String(open));
      });
    });

    feedEl.querySelectorAll("[data-board-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-board-edit") || "";
        if (!id) return;
        const targetPost = boardState.posts.find((p) => p.id === id) || null;
        boardState.editingPostId = id;
        boardState.draft = null;
        boardState.pendingImageData = targetPost ? extractBoardImage(targetPost.body) : "";
        boardState.composeOpen = true;
        renderBoard(true);
        const card = document.getElementById("board-compose-card");
        if (card && !window.DILabUtil.isPhoneHub()) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });

    feedEl.querySelectorAll("[data-board-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-board-del");
        if (!id) return;
        const targetPost = boardState.posts.find((p) => p.id === id);
        const label = targetPost && targetPost.title ? `'${targetPost.title}' 게시글` : "이 게시글";
        if (!window.confirm(`${label}과 댓글을 모두 삭제하시겠습니까?`)) return;
        runBoardMutation({ action: "delete_post", id }, "게시글이 삭제되었습니다.");
      });
    });

    feedEl.querySelectorAll("[data-board-del-cmt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const commentId = btn.getAttribute("data-board-del-cmt");
        if (!commentId) return;
        if (!window.confirm("이 댓글을 삭제하시겠습니까?")) return;
        runBoardMutation({ action: "delete_comment", commentId }, "댓글이 삭제되었습니다.");
      });
    });

    feedEl.querySelectorAll("[data-board-cmt-form]").forEach((form) => {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const postId = form.getAttribute("data-board-cmt-form");
        const inp = form.querySelector(".board-cmt-input");
        const body = inp ? inp.value.trim() : "";
        if (!postId || !body) return;
        runBoardMutation({ action: "add_comment", postId, body }, "댓글이 등록되었습니다.");
      });
    });
  }

  function bindEvents() {
    if (!activeRoot) return;

    const loginBtn = document.getElementById("board-login-btn");
    if (loginBtn) loginBtn.addEventListener("click", startOrgLogin);

    const previewBtn = document.getElementById("board-local-preview-btn");
    if (previewBtn && isLocalhostEnv()) {
      previewBtn.addEventListener("click", () => {
        boardState.stage = "local_preview";
        boardState.user = Object.assign({}, LOCAL_MOCK_USER);
        boardState.editingPostId = "";
        boardState.composeOpen = false;
        boardState.posts = BoardStore.loadLocal();
        try {
          sessionStorage.setItem("dilab_hub_local_preview", "1");
        } catch (_) {}
        setStatus("로컬 개발 미리보기 모드로 열렸습니다.", "info");
        renderBoard();
      });
    }

    const syncBtn = document.getElementById("board-sync-btn");
    if (syncBtn) {
      syncBtn.addEventListener("click", () => {
        syncFromRemote(false);
      });
    }

    const desktopNotifBtn = document.getElementById("board-enable-desktop-notif-btn");
    if (desktopNotifBtn && typeof window.Notification === "function") {
      desktopNotifBtn.addEventListener("click", async () => {
        try {
          await window.Notification.requestPermission();
        } catch (_) {}
        renderBoard();
      });
    }

    const markAllNotifsBtn = document.getElementById("board-mark-all-notifs-btn");
    if (markAllNotifsBtn) {
      markAllNotifsBtn.addEventListener("click", () => {
        runBoardMutation({ action: "mark_notifications_read" }, "모든 알림을 읽음 처리했습니다.");
      });
    }

    activeRoot.querySelectorAll("[data-board-notif-read]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const notificationId = btn.getAttribute("data-board-notif-read") || "";
        if (!notificationId) return;
        runBoardMutation({ action: "mark_notifications_read", notificationId }, "");
      });
    });

    activeRoot.querySelectorAll("[data-board-notif-goto]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const postId = btn.getAttribute("data-board-notif-goto") || "";
        if (!postId) return;
        if (boardState.catFilter !== "all" || boardState.statusFilter !== "all" || boardState.searchQuery) {
          boardState.catFilter = "all";
          boardState.statusFilter = "all";
          boardState.searchQuery = "";
          renderBoard();
        }
        const card = activeRoot.querySelector(`[data-post-id="${CSS.escape ? CSS.escape(postId) : postId}"]`);
        if (card) {
          card.scrollIntoView({ behavior: "smooth", block: "center" });
          card.classList.add("notif-highlight");
          setTimeout(() => card.classList.remove("notif-highlight"), 2200);
        }
      });
    });

    activeRoot.querySelectorAll("[data-hub-close]").forEach((btn) => btn.addEventListener("click", requestCloseBoardPanel));
    const menuBtn = document.getElementById("board-menu-btn");
    if (menuBtn) {
      menuBtn.addEventListener("click", () => {
        boardState.menuOpen = true;
        renderBoard();
      });
    }
    const filterBtn = document.getElementById("board-filter-btn");
    if (filterBtn) {
      filterBtn.addEventListener("click", () => {
        boardState.filterOpen = filterBtn.getAttribute("aria-expanded") !== "true";
        if (!boardState.filterOpen) {
          boardState.catFilter = "all";
          boardState.statusFilter = "all";
          boardState.searchQuery = "";
        }
        renderBoard();
      });
    }

    const toggleCompose = (focusAfter) => {
      let skipDraft = false;
      if (boardState.editingPostId) {
        boardState.editingPostId = "";
        boardState.draft = null;
        boardState.pendingImageData = "";
        boardState.composeOpen = true;
        skipDraft = true;
      } else {
        boardState.composeOpen = !boardState.composeOpen;
        if (!boardState.composeOpen) {
          boardState.draft = null;
          boardState.pendingImageData = "";
          skipDraft = true;
        }
      }
      renderBoard(skipDraft);
      if (focusAfter && boardState.composeOpen && !window.DILabUtil.isPhoneHub()) {
        const composeCard = document.getElementById("board-compose-card");
        if (composeCard) composeCard.scrollIntoView({ behavior: "smooth", block: "start" });
        const titleInput = document.getElementById("board-in-title");
        if (titleInput) setTimeout(() => titleInput.focus(), 200);
      }
    };

    const newPostBtn = document.getElementById("board-new-post-btn");
    if (newPostBtn) {
      newPostBtn.addEventListener("click", () => toggleCompose(false));
    }
    const mobileComposeBtn = document.getElementById("board-mobile-compose-btn");
    if (mobileComposeBtn) {
      mobileComposeBtn.addEventListener("click", () => toggleCompose(true));
    }

    const cancelBtn = document.getElementById("board-cancel-btn");
    if (cancelBtn) {
      cancelBtn.addEventListener("click", () => {
        boardState.composeOpen = false;
        boardState.editingPostId = "";
        boardState.draft = null;
        boardState.pendingImageData = "";
        renderBoard(true);
      });
    }

    const visitorLogsBtn = document.getElementById("board-visitor-logs-btn");
    if (visitorLogsBtn) {
      visitorLogsBtn.addEventListener("click", () => {
        if (typeof window.openDILabVisitorLogsModal === "function") {
          const ghTok = (window.DILabAuth && window.DILabAuth.readToken()) || boardState.token;
          window.openDILabVisitorLogsModal(ghTok);
        }
      });
    }

    const logoutBtn = document.getElementById("board-logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        if (typeof window.__resetDILabBoardAuth === "function") {
          window.__resetDILabBoardAuth();
        }
        if (typeof window.__resetDILabCalendarAuth === "function") {
          window.__resetDILabCalendarAuth();
        }
        if (typeof window.__resetDILabAdminAuth === "function") {
          window.__resetDILabAdminAuth();
        }
        if (window.DILabAuth && typeof window.DILabAuth.revokeHubSession === "function") {
          window.DILabAuth.revokeHubSession([MEMBER_PROFILE_KEY]);
        } else {
          clearStoredToken();
        }
        try {
          sessionStorage.removeItem("dilab_hub_local_preview");
        } catch (_) {}
        setStatus("로그아웃되었습니다.", "info");
        renderBoard();
      });
    }

    function compressBoardImageFile(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("파일을 읽을 수 없습니다."));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error("이미지를 불러올 수 없습니다."));
          img.onload = () => {
            const maxDim = 560;
            const maxSide = Math.max(img.width, img.height) || 1;
            let scale = maxSide > maxDim ? maxDim / maxSide : 1;
            const qualities = [0.68, 0.5, 0.36];
            let dataUrl = "";
            for (let pass = 0; pass < 4; pass++) {
              const w = Math.max(1, Math.round(img.width * scale));
              const h = Math.max(1, Math.round(img.height * scale));
              const cv = document.createElement("canvas");
              cv.width = w;
              cv.height = h;
              const ctx = cv.getContext("2d");
              ctx.drawImage(img, 0, 0, w, h);
              for (const q of qualities) {
                dataUrl = cv.toDataURL("image/jpeg", q);
                if (dataUrl.length <= 60000) {
                  resolve(dataUrl);
                  return;
                }
              }
              scale *= 0.75;
            }
            reject(new Error("이미지 용량이 너무 큽니다(최대 60KB). 더 작은 이미지를 선택해 주세요."));
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    }

    const imgInput = document.getElementById("board-in-image");
    const imgPreviewWrap = document.getElementById("board-img-preview-wrap");
    const imgPreview = document.getElementById("board-img-preview");
    const imgRemoveBtn = document.getElementById("board-img-remove-btn");
    if (imgInput) {
      imgInput.addEventListener("change", async () => {
        const file = imgInput.files && imgInput.files[0];
        if (!file) return;
        try {
          const dataUrl = await compressBoardImageFile(file);
          boardState.pendingImageData = dataUrl;
          if (imgPreview) imgPreview.src = dataUrl;
          if (imgPreviewWrap) imgPreviewWrap.style.display = "";
        } catch (err) {
          setStatus(`사진 처리 실패: ${err.message}`, "err");
          renderBoard();
        }
      });
    }
    if (imgRemoveBtn) {
      imgRemoveBtn.addEventListener("click", () => {
        boardState.pendingImageData = "";
        if (imgInput) imgInput.value = "";
        if (imgPreview) imgPreview.src = "";
        if (imgPreviewWrap) imgPreviewWrap.style.display = "none";
      });
    }

    const postForm = document.getElementById("board-post-form");
    if (postForm) {
      postForm.addEventListener("input", captureBoardDraft);
      postForm.addEventListener("change", captureBoardDraft);
      postForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const cat = (document.getElementById("board-in-cat").value || "suggestion").trim();
        const title = (document.getElementById("board-in-title").value || "").trim();
        let body = (document.getElementById("board-in-body").value || "").trim();
        if (!title || !body) return;
        if (boardState.pendingImageData) {
          body = `${body}\n[IMG:${boardState.pendingImageData}]`;
        }
        if (boardState.editingPostId) {
          runBoardMutation(
            { action: "update_post", id: boardState.editingPostId, category: cat, title, body },
            "건의사항이 수정되었습니다."
          );
        } else {
          runBoardMutation(
            { action: "create_post", category: cat, title, body },
            "건의사항이 등록되었습니다."
          );
        }
      });
    }

    activeRoot.querySelectorAll("[data-board-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        boardState.catFilter = btn.getAttribute("data-board-cat") || "all";
        renderBoard();
      });
    });

    const statusSel = document.getElementById("board-status-filter");
    if (statusSel) {
      statusSel.addEventListener("change", () => {
        boardState.statusFilter = statusSel.value || "all";
        renderBoard();
      });
    }

    const searchInp = document.getElementById("board-search-input");
    if (searchInp) {
      searchInp.addEventListener("input", () => {
        boardState.searchQuery = searchInp.value || "";
        const feedEl = document.getElementById("board-feed-container");
        if (feedEl) {
          feedEl.innerHTML = renderFeedHtml();
          bindFeedEvents();
        }
      });
    }

    bindFeedEvents();
  }

  function captureBoardDraft() {
    if (!activeRoot) return;
    const form = activeRoot.querySelector("#board-post-form");
    if (!form) return;
    const catEl = form.querySelector("#board-in-cat");
    const titleEl = form.querySelector("#board-in-title");
    const bodyEl = form.querySelector("#board-in-body");
    const category = catEl ? catEl.value : "suggestion";
    const title = titleEl ? titleEl.value : "";
    const body = bodyEl ? bodyEl.value : "";
    if (boardState.editingPostId || title.trim() || body.trim() || (document.activeElement && form.contains(document.activeElement))) {
      boardState.draft = { category, title, body };
    } else {
      boardState.draft = null;
    }
  }

  function hasUnsavedBoardInput() {
    if (boardState.composeOpen || boardState.editingPostId) return true;
    if (activeRoot) {
      const active = document.activeElement;
      if (active && activeRoot.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/i.test(active.tagName)) {
        return true;
      }
      const cmtInputs = activeRoot.querySelectorAll(".board-cmt-input");
      for (let i = 0; i < cmtInputs.length; i++) {
        if (cmtInputs[i].value && cmtInputs[i].value.trim()) return true;
      }
    }
    return Boolean(boardState.draft && (boardState.draft.title.trim() || boardState.draft.body.trim()));
  }

  function renderBoard(skipDraftCapture) {
    if (!activeRoot) return;
    if (!skipDraftCapture) {
      captureBoardDraft();
    }
    const inWorkspace = boardState.stage === "authorized" || boardState.stage === "local_preview";
    if (!inWorkspace) boardState.menuOpen = false;
    const panel = !inWorkspace
      ? ""
      : boardState.menuOpen
        ? "menu"
        : boardState.composeOpen || boardState.editingPostId
          ? "form"
          : "";
    const settlePanel = window.DILabUtil.syncHubPanel(activeRoot, panel, requestCloseBoardPanel);
    if (inWorkspace) {
      activeRoot.innerHTML = renderWorkspaceHtml();
    } else {
      activeRoot.innerHTML = renderGateHtml();
    }
    bindEvents();
    settlePanel();
  }

  window.__resetDILabBoardAuth = function resetDILabBoardAuth() {
    boardState.stage = "logged_out";
    boardState.token = "";
    boardState.user = null;
    boardState.posts = [];
    boardState.notifications = [];
    saveCachedNotifications([]);
    boardState.composeOpen = false;
    boardState.editingPostId = "";
    boardState.draft = null;
    boardState.pendingImageData = "";
    boardState.lastSyncedAt = "";
    try {
      localStorage.removeItem(REMOTE_CACHE_KEY);
      sessionStorage.removeItem(REMOTE_CACHE_KEY);
    } catch (_) {}
    setStatus("", "info");
  };

  window.initDILabBoard = function initDILabBoard(rootEl) {
    activeRoot = rootEl;
    boardState.menuOpen = false;
    bindGlobalOAuthMessageOnce();
    if (!visibilityHooked) {
      visibilityHooked = true;
      window.DILabUtil.onPhoneHubChange(() => {
        if (activeRoot && activeRoot.isConnected) renderBoard();
      });
      document.addEventListener("visibilitychange", () => {
        if (
          document.visibilityState === "visible" &&
          boardState.stage === "authorized" &&
          activeRoot &&
          document.body.contains(activeRoot) &&
          !boardState.syncing &&
          !hasUnsavedBoardInput()
        ) {
          syncFromRemote();
        }
      });
    }

    let openComposeOnEnter = false;
    try {
      if (sessionStorage.getItem("dilab_board_open_compose") === "1") {
        sessionStorage.removeItem("dilab_board_open_compose");
        openComposeOnEnter = true;
      }
    } catch (_) {}
    if (openComposeOnEnter) {
      boardState.composeOpen = true;
      boardState.editingPostId = "";
    }

    if (boardState.stage === "logged_out") {
      const startAutoLogin = (tok, cachedMember) => {
        if (!tok) return false;
        if (cachedMember && cachedMember.login) {
          boardState.token = tok;
          boardState.user = cachedMember;
          boardState.stage = "authorized";
          boardState.posts = BoardStore.loadRemoteCache();
          boardState.notifications = readCachedNotifications();
          renderBoard();
          verifyLabMemberToken(tok, { silent: true });
          return true;
        }
        verifyLabMemberToken(tok);
        return true;
      };

      const savedTok = readStoredToken();
      let hubPreview = false;
      try {
        hubPreview = sessionStorage.getItem("dilab_hub_local_preview") === "1";
      } catch (_) {}
      if (savedTok) {
        startAutoLogin(savedTok, readCachedMember());
        return;
      }
      if (isLocalhostEnv() && hubPreview) {
        boardState.stage = "local_preview";
        boardState.user = Object.assign({}, LOCAL_MOCK_USER);
        boardState.editingPostId = "";
        boardState.composeOpen = openComposeOnEnter;
        boardState.posts = BoardStore.loadLocal();
        renderBoard();
        return;
      }
      if (window.DILabAuth && typeof window.DILabAuth.restoreSessionAsync === "function") {
        window.DILabAuth.restoreSessionAsync().then((restored) => {
          if (
            restored &&
            restored.hubToken &&
            boardState.stage === "logged_out" &&
            activeRoot &&
            document.body.contains(activeRoot)
          ) {
            startAutoLogin(restored.hubToken, restored.member || readCachedMember());
          }
        });
      }
    }
    renderBoard();
  };

  window.DILabBoardConfig = {
    CATEGORIES: BOARD_CATEGORIES,
    STATUSES: BOARD_STATUSES,
    Store: BoardStore
  };
})();
