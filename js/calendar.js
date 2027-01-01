// DI Lab @ PNU — Lab-Members-Only Schedule Calendar (#calendar)
// Access Gate: GitHub Organization 'dilab-pnu' members (reuses 1-click OAuth relay & sessionStorage token).
// Storage: Shared remote Cloudflare D1 database via Worker '/calendar' endpoint (+ localhost preview localStorage fallback).

(function () {
  const ORG_NAME = (window.DILAB_CONFIG && window.DILAB_CONFIG.org) || "dilab-pnu";
  const LOCAL_PREVIEW_KEY = "dilab_cal_skeleton_v1";
  const REMOTE_CACHE_KEY = "dilab_cal_remote_cache_v1";
  const MEMBER_PROFILE_KEY = "dilab_member_profile_v1";
  const NOTIF_CACHE_KEY = "dilab_board_notifications_v1";
  const PWA_START_KEY = "dilab_pwa_start_calendar";
  const CALENDAR_QR_SVG = '<svg class="cal-pwa-qr-svg" viewBox="-4 -4 37 37" shape-rendering="crispEdges" role="img" aria-label="DI Lab 캘린더 접속 QR 코드"><rect x="-4" y="-4" width="37" height="37" fill="#ffffff"/><path d="M0 0h7v1h-7zM10 0h1v1h-1zM15 0h1v1h-1zM19 0h1v1h-1zM22 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM8 1h2v1h-2zM11 1h2v1h-2zM15 1h5v1h-5zM22 1h1v1h-1zM28 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM10 2h1v1h-1zM14 2h1v1h-1zM16 2h1v1h-1zM20 2h1v1h-1zM22 2h1v1h-1zM24 2h3v1h-3zM28 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM9 3h1v1h-1zM11 3h1v1h-1zM13 3h1v1h-1zM15 3h1v1h-1zM18 3h1v1h-1zM22 3h1v1h-1zM24 3h3v1h-3zM28 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h3v1h-3zM12 4h4v1h-4zM18 4h2v1h-2zM22 4h1v1h-1zM24 4h3v1h-3zM28 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM11 5h2v1h-2zM14 5h2v1h-2zM19 5h1v1h-1zM22 5h1v1h-1zM28 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h7v1h-7zM9 7h1v1h-1zM11 7h1v1h-1zM15 7h3v1h-3zM19 7h2v1h-2zM0 8h1v1h-1zM2 8h1v1h-1zM4 8h1v1h-1zM6 8h1v1h-1zM9 8h1v1h-1zM12 8h1v1h-1zM16 8h3v1h-3zM24 8h1v1h-1zM27 8h1v1h-1zM0 9h1v1h-1zM7 9h5v1h-5zM13 9h1v1h-1zM16 9h1v1h-1zM20 9h3v1h-3zM25 9h1v1h-1zM28 9h1v1h-1zM1 10h8v1h-8zM12 10h1v1h-1zM14 10h1v1h-1zM16 10h2v1h-2zM22 10h3v1h-3zM26 10h3v1h-3zM0 11h1v1h-1zM3 11h3v1h-3zM7 11h4v1h-4zM13 11h2v1h-2zM16 11h2v1h-2zM19 11h1v1h-1zM21 11h3v1h-3zM27 11h1v1h-1zM2 12h1v1h-1zM4 12h7v1h-7zM14 12h4v1h-4zM19 12h2v1h-2zM22 12h1v1h-1zM25 12h1v1h-1zM27 12h2v1h-2zM3 13h3v1h-3zM8 13h3v1h-3zM12 13h1v1h-1zM14 13h1v1h-1zM16 13h1v1h-1zM20 13h3v1h-3zM25 13h1v1h-1zM28 13h1v1h-1zM0 14h3v1h-3zM6 14h3v1h-3zM10 14h2v1h-2zM13 14h1v1h-1zM18 14h1v1h-1zM21 14h1v1h-1zM24 14h2v1h-2zM27 14h2v1h-2zM1 15h1v1h-1zM3 15h3v1h-3zM7 15h1v1h-1zM9 15h1v1h-1zM11 15h2v1h-2zM15 15h4v1h-4zM20 15h1v1h-1zM24 15h2v1h-2zM27 15h1v1h-1zM3 16h1v1h-1zM6 16h1v1h-1zM8 16h1v1h-1zM12 16h1v1h-1zM16 16h2v1h-2zM20 16h3v1h-3zM25 16h1v1h-1zM27 16h2v1h-2zM1 17h2v1h-2zM4 17h2v1h-2zM8 17h1v1h-1zM10 17h1v1h-1zM13 17h1v1h-1zM16 17h1v1h-1zM20 17h1v1h-1zM22 17h1v1h-1zM25 17h2v1h-2zM28 17h1v1h-1zM0 18h1v1h-1zM2 18h2v1h-2zM6 18h2v1h-2zM9 18h1v1h-1zM11 18h2v1h-2zM14 18h1v1h-1zM16 18h2v1h-2zM20 18h1v1h-1zM22 18h3v1h-3zM27 18h2v1h-2zM1 19h5v1h-5zM7 19h2v1h-2zM12 19h7v1h-7zM20 19h2v1h-2zM23 19h3v1h-3zM27 19h1v1h-1zM0 20h1v1h-1zM2 20h1v1h-1zM4 20h1v1h-1zM6 20h1v1h-1zM8 20h2v1h-2zM11 20h2v1h-2zM14 20h11v1h-11zM8 21h1v1h-1zM11 21h1v1h-1zM14 21h1v1h-1zM16 21h1v1h-1zM19 21h2v1h-2zM24 21h1v1h-1zM26 21h3v1h-3zM0 22h7v1h-7zM11 22h1v1h-1zM13 22h1v1h-1zM17 22h1v1h-1zM19 22h2v1h-2zM22 22h1v1h-1zM24 22h2v1h-2zM27 22h2v1h-2zM0 23h1v1h-1zM6 23h1v1h-1zM9 23h1v1h-1zM15 23h1v1h-1zM17 23h4v1h-4zM24 23h2v1h-2zM0 24h1v1h-1zM2 24h3v1h-3zM6 24h1v1h-1zM8 24h2v1h-2zM16 24h3v1h-3zM20 24h5v1h-5zM27 24h2v1h-2zM0 25h1v1h-1zM2 25h3v1h-3zM6 25h1v1h-1zM10 25h3v1h-3zM16 25h2v1h-2zM23 25h2v1h-2zM26 25h3v1h-3zM0 26h1v1h-1zM2 26h3v1h-3zM6 26h1v1h-1zM8 26h1v1h-1zM10 26h4v1h-4zM17 26h4v1h-4zM23 26h3v1h-3zM28 26h1v1h-1zM0 27h1v1h-1zM6 27h1v1h-1zM12 27h2v1h-2zM17 27h2v1h-2zM20 27h1v1h-1zM22 27h2v1h-2zM27 27h1v1h-1zM0 28h7v1h-7zM8 28h2v1h-2zM11 28h4v1h-4zM16 28h2v1h-2zM19 28h2v1h-2zM23 28h2v1h-2zM27 28h2v1h-2z" fill="#0f2942"/></svg>';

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

  function isPwaStartCalendarEnabled() {
    try {
      return window.localStorage.getItem(PWA_START_KEY) !== "0";
    } catch (_) {
      return true;
    }
  }

  function setPwaStartCalendarEnabled(enabled) {
    try {
      window.localStorage.setItem(PWA_START_KEY, enabled ? "1" : "0");
    } catch (_) {}
  }

  function renderPwaGuideInnerHtml() {
    const startCal = isPwaStartCalendarEnabled();
    const canInstallDirectly = Boolean(window.__dilabDeferredInstallPrompt);
    return `
      <div class="cal-pwa-hero">
        <div class="cal-pwa-hero-text">
          <p class="cal-pwa-lead">
            스마트폰 홈 화면에 <strong>DI Lab 웹앱</strong>을 추가해 두면 브라우저 주소 입력 없이 앱 아이콘으로 바로 캘린더를 열 수 있습니다.<br>
            <span class="cal-pwa-muted">* 오른쪽 QR 코드를 스마트폰 카메라로 찍거나, 카카오톡·인앱 브라우저에서는 아래 <strong>캘린더 주소 복사</strong> 후 <strong>Safari</strong>(아이폰) 또는 <strong>Chrome / 삼성 인터넷</strong>(갤럭시)에서 열어 진행하세요.</span>
          </p>
          <div class="cal-pwa-actions">
            <button type="button" class="filter-btn" id="cal-copy-url-btn">캘린더 주소 복사</button>
            ${canInstallDirectly ? '<button type="button" class="sim-btn" id="cal-pwa-install-btn">홈 화면에 바로 설치</button>' : ""}
          </div>
        </div>
        <div class="cal-pwa-qr-card">
          ${CALENDAR_QR_SVG}
          <div class="cal-pwa-qr-cap">스마트폰 카메라 스캔 · 바로 열기</div>
          <code class="cal-pwa-qr-url">dilab-pnu.github.io/#calendar</code>
        </div>
      </div>
      <div class="cal-pwa-grid">
        <div class="cal-pwa-box">
          <div class="cal-pwa-os">아이폰 (iPhone · Safari)</div>
          <ol class="cal-pwa-steps">
            <li><strong>Safari</strong>로 이 캘린더 페이지(<code>#calendar</code>)를 엽니다.</li>
            <li>화면 하단의 <strong>공유(↑)</strong> 아이콘(또는 <strong>···</strong> 더보기)을 누릅니다.</li>
            <li>메뉴를 아래로 내려 <strong>「홈 화면에 추가」</strong> → 오른쪽 위 <strong>「추가」</strong>를 누릅니다.</li>
            <li>홈 화면의 <strong>DI Lab</strong> 아이콘을 누르면 전체 화면 웹앱으로 실행됩니다.</li>
          </ol>
        </div>
        <div class="cal-pwa-box">
          <div class="cal-pwa-os">갤럭시 (Galaxy · Chrome / 삼성 인터넷)</div>
          <ol class="cal-pwa-steps">
            <li><strong>Chrome</strong> 또는 <strong>삼성 인터넷</strong>으로 이 캘린더 페이지를 엽니다.</li>
            <li><strong>Chrome</strong>: 오른쪽 위 <strong>⋮</strong> 메뉴 → <strong>「홈 화면에 추가」</strong> → <strong>「설치」</strong></li>
            <li><strong>삼성 인터넷</strong>: 오른쪽 아래 <strong>≡</strong> 메뉴 → <strong>「현재 페이지 추가」</strong> → <strong>「홈 화면」</strong></li>
            <li>브라우저가 지원하면 위의 <strong>「홈 화면에 바로 설치」</strong> 버튼으로도 설치됩니다.</li>
          </ol>
        </div>
      </div>
      <div class="cal-pwa-opt">
        <label class="cal-pwa-opt-label">
          <input type="checkbox" id="cal-pwa-start-chk" ${startCal ? "checked" : ""}>
          <span>홈 화면 웹앱(PWA) 실행 시 <strong>바로 구성원 허브(캘린더·게시판)</strong>로 열기 (기본 켜짐)</span>
        </label>
        <p class="cal-pwa-note" id="cal-pwa-feedback">${
          startCal
            ? "설정됨: 홈 화면 웹앱 실행 시 자동으로 캘린더·게시판 화면으로 이동합니다."
            : "해제됨: 홈 화면 웹앱 실행 시 기본 연구실 홈 화면으로 열립니다."
        }</p>
      </div>
    `;
  }

  // 1. Extensible Event Categories (add/edit categories here)
  const CALENDAR_CATEGORIES = {
    meeting: { label: "랩미팅", en: "Lab Meeting", color: "#005bac" },
    conference: { label: "학회·세미나", en: "Conference", color: "#0d9488" },
    deadline: { label: "시험", en: "Exam", color: "#9f1239" },
    class: { label: "수업", en: "Class", color: "#059669" },
    general: { label: "기타", en: "Other", color: "#475569" }
  };

  // 2. Pluggable Storage Adapter (Shared Cloudflare D1 remote DB + local cache / localhost preview fallback)
  function sortEvents(list) {
    return (Array.isArray(list) ? list : [])
      .slice()
      .sort((a, b) => (String(a.date || "") + " " + String(a.time || "")).localeCompare(String(b.date || "") + " " + String(b.time || "")));
  }

  function readStorageJson(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function writeStorageJson(key, events) {
    try {
      localStorage.setItem(key, JSON.stringify(sortEvents(events)));
    } catch (_) {}
  }

  function getCalendarEndpoint() {
    const relay = getOAuthRelayUrl();
    return relay ? `${relay.replace(/\/+$/, "")}/calendar` : "";
  }

  async function remoteRequest(token, method, bodyObj) {
    const endpoint = getCalendarEndpoint();
    if (!endpoint) throw new Error("원격 캘린더 서버 주소가 설정되지 않았습니다.");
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
      events: Array.isArray(json && json.events) ? sortEvents(json.events) : [],
      notifications: Array.isArray(json && json.notifications) ? json.notifications : []
    };
  }

  async function markNotificationsReadRemote(token, notificationId) {
    const relay = getOAuthRelayUrl();
    if (!relay || !token) return [];
    const endpoint = `${relay.replace(/\/+$/, "")}/board`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      cache: "no-store",
      body: JSON.stringify({ action: "mark_notifications_read", notificationId: notificationId || "" })
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error((json && json.error) || `HTTP ${res.status}`);
    return Array.isArray(json && json.notifications) ? json.notifications : [];
  }

  const CalendarStore = {
    loadLocal() {
      return sortEvents(readStorageJson(LOCAL_PREVIEW_KEY));
    },
    saveLocal(events) {
      writeStorageJson(LOCAL_PREVIEW_KEY, events);
    },
    upsertLocal(evItem) {
      const list = this.loadLocal();
      const idx = list.findIndex((ev) => ev.id === evItem.id);
      if (idx >= 0) {
        list[idx] = Object.assign({}, list[idx], evItem);
      } else {
        list.push(evItem);
      }
      const sorted = sortEvents(list);
      this.saveLocal(sorted);
      return sorted;
    },
    deleteLocal(id) {
      const next = this.loadLocal().filter((ev) => ev.id !== id);
      this.saveLocal(next);
      return next;
    },
    loadRemoteCache() {
      return sortEvents(readStorageJson(REMOTE_CACHE_KEY));
    },
    saveRemoteCache(events) {
      writeStorageJson(REMOTE_CACHE_KEY, events);
    },
    async fetchRemoteFull(token) {
      const res = await remoteRequest(token, "GET");
      this.saveRemoteCache(res.events);
      return res;
    },
    async saveRemoteEvent(token, evItem) {
      const res = await remoteRequest(token, "POST", { event: evItem });
      this.saveRemoteCache(res.events);
      return res.events;
    },
    async migrateRemoteBatch(token, evList) {
      const res = await remoteRequest(token, "POST", { events: evList });
      this.saveRemoteCache(res.events);
      try {
        localStorage.removeItem(LOCAL_PREVIEW_KEY);
      } catch (_) {}
      return res.events;
    },
    async deleteRemoteEvent(token, id) {
      const res = await remoteRequest(token, "POST", { action: "delete", id });
      this.saveRemoteCache(res.events);
      return res.events;
    }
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

  function normalizePresenters(rawVal) {
    let list = [];
    if (Array.isArray(rawVal)) {
      list = rawVal;
    } else if (typeof rawVal === "string") {
      const trimmed = rawVal.trim();
      if (trimmed.startsWith("[")) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) list = parsed;
        } catch (_) {
          list = trimmed.split(/[,/\n]+/);
        }
      } else if (trimmed) {
        list = trimmed.split(/[,/\n]+/);
      }
    }
    const seen = new Set();
    const out = [];
    for (const item of list) {
      const clean = String(item == null ? "" : item).trim().slice(0, 40);
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
      if (out.length >= 20) break;
    }
    return out;
  }

  const PRESENTER_QUICK_EXCLUDE = new Set(["김민경", "화영식", "이소윤"]);
  const DEFAULT_MEETING_TITLE = "주간 랩미팅";

  function getLabMemberQuickNames() {
    const names = [];
    const seen = new Set();
    const groups = window.LAB_DATA && Array.isArray(window.LAB_DATA.memberGroups) ? window.LAB_DATA.memberGroups : [];
    for (const g of groups) {
      for (const m of (g && Array.isArray(g.members) ? g.members : [])) {
        const raw = String((m && (m.nameKo || m.name)) || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
        if (!raw || PRESENTER_QUICK_EXCLUDE.has(raw) || seen.has(raw)) continue;
        seen.add(raw);
        names.push(raw);
      }
    }
    return names;
  }

  function renderPresentersRowHtml(ev) {
    if (!ev || ev.category !== "meeting") return "";
    const presenters = normalizePresenters(ev.presenters);
    const addBtn = `<button type="button" class="cal-pres-add-btn" data-cal-presenter-edit="${esc(ev.id)}" title="발표자 추가 / 편집" aria-label="발표자 추가">+</button>`;
    if (presenters.length === 0) {
      return `<div class="cal-agenda-presenters empty"><span class="cal-pres-lbl">발표</span><span class="cal-pres-empty">발표자 미정</span>${addBtn}</div>`;
    }
    return `
      <div class="cal-agenda-presenters">
        <span class="cal-pres-lbl">발표</span>
        ${presenters.map((p) => `<span class="cal-pres-chip">${esc(p)}</span>`).join("")}
        ${addBtn}
      </div>
    `;
  }

  function renderAuthorMetaHtml(ev) {
    if (!ev || (!ev.author && !ev.updatedBy)) return "";
    const author = String(ev.author || "").trim();
    const updatedBy = String(ev.updatedBy || "").trim();
    const parts = [];
    if (author) parts.push(`작성: @${esc(author)}`);
    if (updatedBy && updatedBy.toLowerCase() !== author.toLowerCase()) {
      parts.push(`수정: @${esc(updatedBy)}`);
    }
    return parts.length ? `<div class="cal-agenda-author">${parts.join(" · ")}</div>` : "";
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

  function formatDateISO(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function isLocalhostEnv() {
    return window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  }

  const nowDate = new Date();
  const calState = {
    stage: "logged_out", // logged_out | checking | authorized | local_preview
    token: "",
    user: null,
    statusMsg: "",
    statusType: "info",
    viewYear: nowDate.getFullYear(),
    viewMonth: nowDate.getMonth(), // 0..11
    selectedDate: formatDateISO(nowDate),
    viewMode: "month", // month | list
    catFilter: "all",
    syncing: false,
    busy: false,
    lastSyncedAt: "",
    editingId: "",
    draft: null,
    formPresenters: [],
    mobilePanel: "", // phone only: "" | form | menu
    panelBase: "",
    statusAt: 0,
    notifications: readCachedNotifications(),
    events: [],
    push: {
      checked: false,
      busy: false,
      subscribed: false,
      endpoint: "",
      notifyEve: true,
      notifyMorning: true,
      deviceCount: 0,
      error: ""
    }
  };

  function getPushApiBase() {
    const relay = getOAuthRelayUrl();
    return relay ? `${relay.replace(/\/+$/, "")}/push` : "";
  }

  function urlBase64ToUint8Array(base64String) {
    const clean = String(base64String || "").trim().replace(/-/g, "+").replace(/_/g, "/");
    const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
    const bin = window.atob(clean + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function isIosDevice() {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
  }

  function isStandalonePwa() {
    return Boolean(
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
        window.navigator.standalone === true
    );
  }

  function isWebPushSupported() {
    return Boolean(
      typeof window !== "undefined" &&
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window
    );
  }

  function escapeIcsText(val) {
    return String(val == null ? "" : val)
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  function nextIsoDate(iso) {
    const dt = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(dt.getTime())) return iso;
    dt.setDate(dt.getDate() + 1);
    return formatDateISO(dt);
  }

  function buildVeventLines(ev) {
    const startIso = String(ev.date || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso)) return [];
    const endIsoRaw = String(ev.endDate || "").trim();
    const endIso = /^\d{4}-\d{2}-\d{2}$/.test(endIsoRaw) && endIsoRaw > startIso ? endIsoRaw : "";
    const cat = CALENDAR_CATEGORIES[ev.category] || CALENDAR_CATEGORIES.general;
    const pres = ev.category === "meeting" ? normalizePresenters(ev.presenters) : [];
    const descParts = [`분류: ${cat.label}`];
    if (pres.length > 0) descParts.push(`발표자: ${pres.join(", ")}`);
    if (ev.author) descParts.push(`작성: @${ev.author}`);
    const nowStamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const uid = `${String(ev.id || "cal").replace(/[^a-zA-Z0-9_-]/g, "")}@dilab-pnu.github.io`;

    const parseTimePart = (rawTime) => {
      const s = String(rawTime || "").trim();
      const re = /(오전|오후|am|pm)?\s*(\d{1,2}):(\d{2})\s*(am|pm)?/i;
      const m = s.match(re);
      if (!m) return null;
      let hh = Number(m[2]);
      const mm = Math.min(59, Number(m[3]));
      const mer = String(m[1] || m[4] || "").toLowerCase();
      if (hh === 24 && mm === 0) return { mins: 24 * 60, mer: "" };
      if ((mer === "오후" || mer === "pm") && hh < 12) hh += 12;
      else if ((mer === "오전" || mer === "am") && hh === 12) hh = 0;
      if (hh > 23) hh = 23;
      return { mins: hh * 60 + mm, mer };
    };
    const rawTimeStr = !endIso ? String(ev.time || "").trim() : "";
    const parts = rawTimeStr ? rawTimeStr.split(/\s*[~–-]\s*/) : [];
    const startPart = parts[0] ? parseTimePart(parts[0]) : null;
    const endPartRaw = parts.length >= 2 && parts[1] ? parseTimePart(parts[1]) : null;
    const timeMatch = Boolean(startPart);

    const lines = ["BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${nowStamp}`];
    const ymdStart = startIso.replace(/-/g, "");
    if (startPart) {
      const fmtHm = (totalMins) => {
        const clamped = ((totalMins % 1440) + 1440) % 1440;
        return `${String(Math.floor(clamped / 60)).padStart(2, "0")}${String(clamped % 60).padStart(2, "0")}00`;
      };
      const startMins = startPart.mins;
      let endMins = endPartRaw ? endPartRaw.mins : startMins + 60;
      if (endPartRaw && !endPartRaw.mer) {
        if (startMins >= 12 * 60 && Math.floor(endPartRaw.mins / 60) === 12 && endPartRaw.mins < startMins) {
          endMins = 24 * 60 + (endPartRaw.mins % 60);
        } else if (startPart.mer && (startPart.mer === "오후" || startPart.mer === "pm") && endMins < startMins && endMins + 720 > startMins && endMins + 720 <= 1440) {
          endMins += 720;
        }
      }
      const startDateOut = startMins >= 1440 ? nextIsoDate(startIso).replace(/-/g, "") : ymdStart;
      let endDateOut = ymdStart;
      if (endMins >= 1440) {
        endDateOut = nextIsoDate(startIso).replace(/-/g, "");
      } else if (endPartRaw && endMins < startMins) {
        endDateOut = nextIsoDate(startIso).replace(/-/g, "");
      } else if (!endPartRaw && endMins <= startMins) {
        endDateOut = nextIsoDate(startIso).replace(/-/g, "");
      } else if (endMins === startMins) {
        endMins = startMins + 60;
        if (endMins >= 1440) endDateOut = nextIsoDate(startIso).replace(/-/g, "");
      }
      lines.push(`DTSTART;TZID=Asia/Seoul:${startDateOut}T${fmtHm(startMins)}`);
      lines.push(`DTEND;TZID=Asia/Seoul:${endDateOut}T${fmtHm(endMins)}`);
    } else {
      const exclEnd = nextIsoDate(endIso || startIso).replace(/-/g, "");
      lines.push(`DTSTART;VALUE=DATE:${ymdStart}`);
      lines.push(`DTEND;VALUE=DATE:${exclEnd}`);
    }

    lines.push(`SUMMARY:${escapeIcsText(ev.title || "DI Lab 일정")}`);
    if (ev.location) lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`);
    lines.push("BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", `DESCRIPTION:${escapeIcsText(ev.title || "DI Lab 일정")} (내일)`, "END:VALARM");
    if (timeMatch) {
      lines.push("BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", `DESCRIPTION:${escapeIcsText(ev.title || "DI Lab 일정")} (1시간 전)`, "END:VALARM");
    }
    lines.push("END:VEVENT");
    return lines;
  }

  function buildCalendarIcs(eventsList) {
    const header = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//DI Lab PNU//Lab Calendar//KO",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:DI Lab 연구실 일정",
      "X-WR-TIMEZONE:Asia/Seoul",
      "BEGIN:VTIMEZONE",
      "TZID:Asia/Seoul",
      "BEGIN:STANDARD",
      "TZOFFSETFROM:+0900",
      "TZOFFSETTO:+0900",
      "TZNAME:KST",
      "DTSTART:19700101T000000",
      "END:STANDARD",
      "END:VTIMEZONE"
    ];
    const body = [];
    (Array.isArray(eventsList) ? eventsList : []).forEach((ev) => {
      body.push(...buildVeventLines(ev));
    });
    return header.concat(body, ["END:VCALENDAR", ""]).join("\r\n");
  }

  function downloadIcsFile(eventsList, filename) {
    const ics = buildCalendarIcs(eventsList);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "dilab_calendar.ics";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (_) {}
    }, 200);
  }

  async function ensureServiceWorkerRegistration() {
    if (!("serviceWorker" in navigator)) return null;
    try {
      const reg = await navigator.serviceWorker.register("sw.js", { scope: "./" });
      await navigator.serviceWorker.ready;
      return reg;
    } catch (_) {
      return null;
    }
  }

  async function refreshPushStatus() {
    if (calState.push.busy) return;
    calState.push.checked = true;
    calState.push.error = "";
    if (!isWebPushSupported()) {
      calState.push.subscribed = false;
      calState.push.endpoint = "";
      return;
    }
    try {
      const reg = await ensureServiceWorkerRegistration();
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      const curEndpoint = sub ? sub.endpoint : "";
      calState.push.endpoint = curEndpoint;
      if (calState.stage === "authorized" && calState.token) {
        const base = getPushApiBase();
        if (base) {
          const res = await fetch(`${base}/status`, {
            headers: { Authorization: `Bearer ${calState.token}` },
            cache: "no-store"
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.ok) {
            calState.push.deviceCount = Number(data.count || 0);
            const match = (data.subscriptions || []).find((s) => s.endpoint === curEndpoint);
            if (match) {
              calState.push.subscribed = true;
              calState.push.notifyEve = Boolean(match.notifyEve);
              calState.push.notifyMorning = Boolean(match.notifyMorning);
            } else {
              calState.push.subscribed = false;
            }
          }
        }
      } else {
        calState.push.subscribed = Boolean(curEndpoint);
      }
    } catch (_) {}
    renderCalendar();
  }

  async function enablePushNotifications() {
    if (calState.push.busy) return;
    if (calState.stage !== "authorized" || !calState.token) {
      setStatus("GitHub 조직원 로그인 후 실제 배포 사이트에서 푸시 알림을 켤 수 있습니다.", "info");
      renderCalendar();
      return;
    }
    if (!isWebPushSupported()) {
      setStatus("현재 브라우저는 웹 푸시 알림을 지원하지 않습니다. 아래 '.ics' 일정 추가를 이용하세요.", "err");
      renderCalendar();
      return;
    }
    calState.push.busy = true;
    calState.push.error = "";
    renderCalendar();
    try {
      const perm = await window.Notification.requestPermission();
      if (perm !== "granted") {
        throw new Error("브라우저 알림 권한이 거부되었습니다. 기기 설정에서 DI Lab 알림을 허용해 주세요.");
      }
      const base = getPushApiBase();
      if (!base) throw new Error("알림 서버 주소가 설정되지 않았습니다.");
      const keyRes = await fetch(`${base}/vapid-key`, { cache: "no-store" });
      const keyData = await keyRes.json().catch(() => ({}));
      if (!keyRes.ok || !keyData.publicKey) {
        throw new Error(keyData.error || "VAPID 공개키를 불러오지 못했습니다.");
      }
      const reg = await ensureServiceWorkerRegistration();
      if (!reg || !reg.pushManager) throw new Error("Service Worker 등록에 실패했습니다.");
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.publicKey)
        });
      }
      const subJson = sub.toJSON();
      const saveRes = await fetch(`${base}/subscribe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${calState.token}`
        },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: subJson.keys || {},
          notifyEve: calState.push.notifyEve,
          notifyMorning: calState.push.notifyMorning
        })
      });
      const saveData = await saveRes.json().catch(() => ({}));
      if (!saveRes.ok || !saveData.ok) {
        throw new Error(saveData.error || `구독 저장 실패 (HTTP ${saveRes.status})`);
      }
      calState.push.subscribed = true;
      calState.push.endpoint = sub.endpoint;
      calState.push.deviceCount = Math.max(1, calState.push.deviceCount);
      setStatus("일정 푸시 알림이 켜졌습니다. '테스트 알림 보내기'로 수신을 확인해 보세요.", "ok");
    } catch (err) {
      calState.push.error = err.message || String(err);
      setStatus(`일정 알림 설정 실패: ${calState.push.error}`, "err");
    } finally {
      calState.push.busy = false;
      renderCalendar();
    }
  }

  async function syncPushPreferences(prevPrefs) {
    if (!calState.push.subscribed || !calState.push.endpoint || calState.stage !== "authorized" || !calState.token) return;
    const revertPrefs = () => {
      if (prevPrefs) {
        calState.push.notifyEve = Boolean(prevPrefs.notifyEve);
        calState.push.notifyMorning = Boolean(prevPrefs.notifyMorning);
      }
    };
    try {
      const reg = await ensureServiceWorkerRegistration();
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      if (!sub) return;
      const base = getPushApiBase();
      const res = await fetch(`${base}/subscribe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${calState.token}`
        },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: sub.toJSON().keys || {},
          notifyEve: calState.push.notifyEve,
          notifyMorning: calState.push.notifyMorning
        })
      });
      if (res.ok) {
        setStatus("일정 알림 시간 설정이 저장되었습니다.", "ok");
      } else {
        revertPrefs();
        setStatus(`알림 설정 저장 실패 (HTTP ${res.status}). 다시 시도해 주세요.`, "err");
      }
    } catch (err) {
      revertPrefs();
      setStatus(`알림 설정 저장 실패: ${(err && err.message) || "네트워크 오류"}`, "err");
    }
    renderCalendar();
  }

  async function disablePushNotifications() {
    if (calState.push.busy) return;
    calState.push.busy = true;
    renderCalendar();
    try {
      const reg = await ensureServiceWorkerRegistration();
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      const ep = (sub && sub.endpoint) || calState.push.endpoint;
      if (ep && calState.stage === "authorized" && calState.token) {
        const base = getPushApiBase();
        await fetch(`${base}/unsubscribe`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${calState.token}`
          },
          body: JSON.stringify({ endpoint: ep })
        }).catch(() => {});
      }
      if (sub) {
        await sub.unsubscribe().catch(() => {});
      }
      calState.push.subscribed = false;
      calState.push.endpoint = "";
      calState.push.deviceCount = Math.max(0, calState.push.deviceCount - 1);
      setStatus("이 기기의 일정 푸시 알림을 껐습니다.", "info");
    } catch (err) {
      setStatus(`알림 해제 실패: ${err.message || err}`, "err");
    } finally {
      calState.push.busy = false;
      renderCalendar();
    }
  }

  async function sendTestPushNotification() {
    if (calState.push.busy) return;
    if (calState.stage !== "authorized" || !calState.token) return;
    calState.push.busy = true;
    renderCalendar();
    try {
      const base = getPushApiBase();
      const res = await fetch(`${base}/test`, {
        method: "POST",
        headers: { Authorization: `Bearer ${calState.token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `발송 실패 (HTTP ${res.status})`);
      }
      setStatus(`테스트 알림을 ${data.sent}대 기기로 발송했습니다. 잠시 후 잠금화면·상단바를 확인하세요.`, "ok");
    } catch (err) {
      setStatus(`테스트 알림 실패: ${err.message || err}`, "err");
    } finally {
      calState.push.busy = false;
      renderCalendar();
    }
  }

  function renderPushCardHtml() {
    const iosNeedInstall = isIosDevice() && !isStandalonePwa();
    const supported = isWebPushSupported();
    const isAuth = calState.stage === "authorized";
    const p = calState.push;
    return `
      <div class="admin-card cal-push-card" id="cal-push-card">
        <div class="cal-push-head">
          <h2 class="admin-sec-title" style="margin:0;">일정 푸시 알림 · 캘린더 추가</h2>
          <span class="cal-push-pill ${p.subscribed ? "on" : ""}">${p.subscribed ? "알림 켜짐" : "꺼짐"}</span>
        </div>
        <p class="cal-push-desc">
          앱이 꺼져 있어도 등록된 연구실 일정을 <strong>전날 저녁 21:00</strong>과 <strong>당일 아침 08:30</strong>에 푸시 알림으로 받아볼 수 있습니다.
        </p>
        ${
          iosNeedInstall
            ? `<div class="cal-push-ios-note">
                아이폰은 먼저 Safari 하단 <strong>공유(↑) → 「홈 화면에 추가」</strong>로 웹앱을 설치한 뒤, 홈 화면의 <strong>DI Lab</strong> 아이콘으로 열어야 잠금화면 알림을 켤 수 있습니다.
                <div style="margin-top:8px;">
                  <button type="button" class="filter-btn" id="cal-push-open-pwa-btn">홈 화면 추가 방법 보기</button>
                </div>
              </div>`
            : !supported
              ? `<div class="cal-push-ios-note">현재 브라우저에서는 백그라운드 웹 푸시를 지원하지 않습니다. 아래 <strong>.ics 내보내기</strong>로 기본 캘린더 알림을 이용해 주세요.</div>`
              : `
                <div class="cal-push-prefs">
                  <label class="cal-push-chk-label">
                    <input type="checkbox" id="cal-push-eve-chk" ${p.notifyEve ? "checked" : ""} ${p.busy ? "disabled" : ""}>
                    <span>전날 저녁 21:00 (내일 일정 요약)</span>
                  </label>
                  <label class="cal-push-chk-label">
                    <input type="checkbox" id="cal-push-morning-chk" ${p.notifyMorning ? "checked" : ""} ${p.busy ? "disabled" : ""}>
                    <span>당일 아침 08:30 (오늘 일정 요약)</span>
                  </label>
                </div>
                <div class="cal-push-actions">
                  ${
                    p.subscribed
                      ? `<button type="button" class="sim-btn" id="cal-push-test-btn" ${p.busy || !isAuth ? "disabled" : ""}>${
                          p.busy ? "처리 중..." : "테스트 알림 보내기"
                        }</button>
                         <button type="button" class="filter-btn danger" id="cal-push-disable-btn" ${p.busy ? "disabled" : ""}>알림 끄기</button>`
                      : `<button type="button" class="sim-btn" id="cal-push-enable-btn" ${p.busy ? "disabled" : ""}>${
                          p.busy ? "설정 중..." : "이 기기에서 일정 알림 켜기"
                        }</button>`
                  }
                </div>
                ${
                  !isAuth
                    ? `<p class="cal-push-sub-note">* 로컬 미리보기에서는 UI만 표시됩니다. 배포 사이트에서 GitHub 로그인 시 실제 푸시가 연결됩니다.</p>`
                    : p.deviceCount > 0
                      ? `<p class="cal-push-sub-note">현재 내 계정에 등록된 알림 기기: <strong>${p.deviceCount}대</strong></p>`
                      : ""
                }
              `
        }
        <div class="cal-ics-bar">
          <button type="button" class="filter-btn" id="cal-export-ics-btn">이번 달 일정 .ics 내보내기</button>
          <span class="cal-ics-hint">아이폰·갤럭시·Google 캘린더에 바로 추가 (전날·1시간 전 알림 포함)</span>
        </div>
      </div>
    `;
  }

  let activeRoot = null;
  let activePopupWin = null;
  let listenerBound = false;

  function setStatus(msg, type) {
    calState.statusMsg = msg || "";
    calState.statusType = type || "info";
    calState.statusAt = Date.now();
  }

  const MORE_ICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"></circle><circle cx="12" cy="12" r="1.9"></circle><circle cx="19" cy="12" r="1.9"></circle></svg>`;

  function isPhoneView() {
    return window.DILabUtil.isPhoneHub();
  }

  function readFormSnapshot() {
    const ids = ["cal-in-date", "cal-in-end-date", "cal-in-cat", "cal-in-time", "cal-in-title", "cal-in-loc", "cal-in-presenter"];
    const vals = ids.map((id) => {
      const el = document.getElementById(id);
      return el ? el.value.trim() : "";
    });
    return JSON.stringify(vals.concat(normalizePresenters(calState.formPresenters)));
  }

  function openMobileForm() {
    calState.mobilePanel = "form";
    renderCalendar(true);
    calState.panelBase = readFormSnapshot();
  }

  // Entering the phone layout with an unfinished edit/draft shows its form; closing it then always asks first.
  function resumeMobileForm(isPhone) {
    calState.mobilePanel = isPhone && (calState.editingId || hasUnsavedFormInput()) ? "form" : "";
    calState.panelBase = "";
  }

  // Returns false when the user chooses to keep writing.
  function requestCloseMobilePanel() {
    if (calState.mobilePanel === "form") {
      if (calState.busy) return false;
      if (readFormSnapshot() !== calState.panelBase && !window.confirm("작성 중인 내용을 지우고 닫을까요?")) return false;
      // Blur first: removing a focused, edited input fires "change", which would re-capture the discarded draft.
      if (document.activeElement) document.activeElement.blur();
      calState.editingId = "";
      calState.draft = null;
      calState.formPresenters = [];
      setStatus("", "info");
    }
    calState.mobilePanel = "";
    renderCalendar(true);
    return true;
  }

  function formatDayLabel(iso, short) {
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    const wd = "일월화수목금토"[d.getDay()];
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${short ? `(${wd})` : `${wd}요일`}`;
  }

  function renderAgendaRowHtml(ev, dateHtml) {
    const cat = CALENDAR_CATEGORIES[ev.category] || CALENDAR_CATEGORIES.general;
    return `
      <div class="cal-agenda-row compact" style="--cat-col:${cat.color}">
        <button type="button" class="hub-phone-only cal-row-open" data-cal-edit="${esc(ev.id)}" aria-label="${esc(ev.title)} 열기"></button>
        <div class="cal-agenda-top">
          <div class="cal-agenda-meta">
            <span class="cal-cat-dot" style="background:${cat.color}"></span>
            <span class="cal-cat-tag" style="color:${cat.color}">${esc(cat.label)}</span>
            ${dateHtml}
            ${ev.time ? `<span class="mono">· ${esc(ev.time)}</span>` : ""}
          </div>
          <div class="cal-row-actions">
            <button type="button" class="filter-btn" data-cal-ics="${esc(ev.id)}" title="아이폰·구글 캘린더(.ics)에 추가">ICS</button>
            <button type="button" class="filter-btn" data-cal-edit="${esc(ev.id)}">수정</button>
            <button type="button" class="filter-btn danger" data-cal-del="${esc(ev.id)}">삭제</button>
          </div>
        </div>
        <div class="cal-agenda-main">
          <div class="cal-agenda-title">${esc(ev.title)}</div>
          ${renderPresentersRowHtml(ev)}
          ${ev.location ? `<div class="cal-agenda-sub">${esc(ev.location)}</div>` : ""}
          ${renderAuthorMetaHtml(ev)}
        </div>
      </div>
    `;
  }

  async function ghFetch(path) {
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };
    if (calState.token) {
      headers.Authorization = `Bearer ${calState.token}`;
    }
    const res = await fetch(`https://api.github.com${path}`, { headers });
    const txt = await res.text();
    let json = null;
    try {
      json = txt ? JSON.parse(txt) : null;
    } catch (_) {
      json = { message: txt };
    }
    if (!res.ok) {
      const err = new Error((json && json.message) || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  async function verifyLabMemberToken(rawToken, opts) {
    const cleanTok = String(rawToken || "").trim();
    const silent = Boolean(opts && opts.silent);
    const isFallbackRetry = Boolean(opts && opts.isFallbackRetry);
    const startGen = window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function" ? window.DILabAuth.getAuthGen() : 0;
    const isStale = () => window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function" && window.DILabAuth.getAuthGen() !== startGen;
    if (!cleanTok) {
      setStatus("인증 토큰이 비어 있습니다.", "err");
      renderCalendar();
      return;
    }

    calState.token = cleanTok;
    if (silent) {
      calState.syncing = true;
    } else {
      calState.stage = "checking";
      setStatus("GitHub dilab-pnu 연구실 구성원 소속 여부를 확인하고 있습니다...", "info");
    }
    renderCalendar(silent);

    try {
      const legacyItems = CalendarStore.loadLocal();
      let res = await CalendarStore.fetchRemoteFull(cleanTok);
      if (isStale()) return;
      let member = res.member;
      if ((!member || !member.login) && !(window.DILabAuth && window.DILabAuth.isSessionToken(cleanTok))) {
        const user = await ghFetch("/user");
        if (isStale()) return;
        member = { login: user.login, name: user.name || user.login, avatarUrl: user.avatar_url || "" };
      }
      saveStoredToken(cleanTok);
      saveCachedMember(member);

      let events = res.events;
      let migratedCount = 0;
      if (legacyItems.length > 0) {
        events = await CalendarStore.migrateRemoteBatch(cleanTok, legacyItems);
        if (isStale()) return;
        migratedCount = legacyItems.length;
      }

      calState.user = member;
      calState.stage = "authorized";
      calState.syncing = false;
      if (!silent) {
        calState.editingId = "";
        calState.draft = null;
        calState.formPresenters = [];
      }
      calState.events = events;
      calState.notifications = Array.isArray(res.notifications) ? res.notifications : [];
      saveCachedNotifications(calState.notifications);
      calState.lastSyncedAt = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
      setStatus(
        migratedCount > 0
          ? `브라우저에 있던 기존 일정 ${migratedCount}건을 연구실 공유 DB로 자동 이관했습니다.`
          : "",
        migratedCount > 0 ? "ok" : "info"
      );
      renderCalendar(!silent);

      // Silently upgrade legacy GitHub OAuth token to a 180-day rolling DI Lab session
      if (window.DILabAuth && !window.DILabAuth.isSessionToken(cleanTok)) {
        window.DILabAuth.exchangeHubSession(cleanTok).then((sessionTok) => {
          if (!isStale() && sessionTok && calState.stage === "authorized" && calState.token === cleanTok) {
            calState.token = sessionTok;
          }
        });
      } else if (
        window.DILabAuth &&
        window.DILabAuth.isSessionToken(cleanTok) &&
        !calState._roleRefreshAttempted &&
        res.member &&
        res.member.roleStale === true
      ) {
        const ghTok = window.DILabAuth.readToken();
        if (ghTok && !window.DILabAuth.isSessionToken(ghTok)) {
          calState._roleRefreshAttempted = true;
          window.DILabAuth.exchangeHubSession(ghTok, { force: true }).then((freshTok) => {
            if (isStale() || !freshTok || calState.stage !== "authorized") return;
            const freshMember = window.DILabAuth.readCachedMember();
            calState.token = freshTok;
            if (freshMember && freshMember.login && calState.user && (freshMember.isMaintainer !== calState.user.isMaintainer || freshMember.isOwner !== calState.user.isOwner)) {
              calState.user = freshMember;
              renderCalendar(false);
            }
          });
        }
      }
    } catch (err) {
      if (isStale()) return;
      calState.syncing = false;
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
        calState.token = "";
        calState.user = null;
        calState.stage = "logged_out";
        setStatus(
          err.status === 403
            ? `접근 제한: ${err.message} (연구실 GitHub Organization 구성원만 이용할 수 있습니다.)`
            : `로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.`,
          "err"
        );
        renderCalendar();
        return;
      }
      const cachedMember = calState.user || readCachedMember();
      if (cachedMember) {
        saveStoredToken(cleanTok);
        calState.user = cachedMember;
        calState.stage = "authorized";
        if (!calState.events || calState.events.length === 0) {
          calState.events = CalendarStore.loadRemoteCache();
        }
        setStatus("일시적 연결 지연 — 자동 로그인 유지 중 (저장된 일정을 표시합니다).", "info");
        renderCalendar(true);
        return;
      }
      calState.token = "";
      calState.user = null;
      calState.stage = "logged_out";
      setStatus(`로그인 확인 실패: ${err && err.message ? err.message : "오류가 발생했습니다."}`, "err");
      renderCalendar();
    }
  }

  async function syncFromRemote(allowMigrate, isRetry) {
    if (calState.stage !== "authorized" || !calState.token) return;
    calState.syncing = true;
    renderCalendar();
    try {
      const legacyItems = allowMigrate ? CalendarStore.loadLocal() : [];
      const res = await CalendarStore.fetchRemoteFull(calState.token);
      let events = res.events;
      let migratedCount = 0;
      if (legacyItems.length > 0) {
        events = await CalendarStore.migrateRemoteBatch(calState.token, legacyItems);
        migratedCount = legacyItems.length;
      }
      calState.events = events;
      calState.notifications = Array.isArray(res.notifications) ? res.notifications : [];
      saveCachedNotifications(calState.notifications);
      calState.lastSyncedAt = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
      setStatus(
        migratedCount > 0
          ? `브라우저에 있던 기존 일정 ${migratedCount}건을 연구실 공유 DB로 자동 이관했습니다.`
          : "",
        migratedCount > 0 ? "ok" : "info"
      );
    } catch (err) {
      if (!isRetry && err && err.status === 401 && window.DILabAuth && window.DILabAuth.isSessionToken(calState.token)) {
        const ghTok = window.DILabAuth.readToken();
        if (ghTok) {
          window.DILabAuth.clearHubSessionOnly();
          const refreshed = await window.DILabAuth.exchangeHubSession(ghTok);
          calState.token = refreshed || ghTok;
          calState.syncing = false;
          return syncFromRemote(allowMigrate, true);
        }
      }
      if (err && (err.status === 401 || err.status === 403)) {
        clearStoredToken();
        calState.token = "";
        calState.user = null;
        calState.stage = "logged_out";
        setStatus(
          err.status === 403
            ? `접근 제한: ${err.message} (연구실 GitHub Organization 구성원만 이용할 수 있습니다.)`
            : "로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.",
          "err"
        );
        return;
      }
      setStatus(`일시적 동기화 지연: ${err.message} (로그인은 유지됩니다 · ↻ 동기화로 재시도)`, "info");
    } finally {
      calState.syncing = false;
      renderCalendar();
    }
  }

  function startOrgLogin() {
    if (window.DILabAuth) {
      activePopupWin = window.DILabAuth.openOAuth("calendar", () => {
        setStatus("OAuth Relay 주소가 설정되지 않았습니다. #admin에서 먼저 연동해 주세요.", "err");
        renderCalendar();
      });
      return;
    }
    const relay = getOAuthRelayUrl();
    if (!relay) {
      setStatus("OAuth Relay 주소가 설정되지 않았습니다. #admin에서 먼저 연동해 주세요.", "err");
      renderCalendar();
      return;
    }
    window.location.assign(`${relay.replace(/\/+$/, "")}/auth?origin=${encodeURIComponent(window.location.origin)}&next=calendar`);
  }

  function bindGlobalOAuthMessageOnce() {
    if (listenerBound || !window.DILabAuth) return;
    listenerBound = true;
    window.DILabAuth.bindOAuthListener({
      getPopup: () => activePopupWin,
      clearPopup: () => { activePopupWin = null; },
      isActive: () => Boolean(activeRoot && document.body.contains(activeRoot)),
      isLoggedOut: () => calState.stage === "logged_out",
      preferHub: true,
      onToken: (tok) => verifyLabMemberToken(tok),
      onError: (errMsg) => {
        setStatus(`GitHub 로그인 실패: ${errMsg}`, "err");
        renderCalendar();
      }
    });
  }

  function renderHubTabsHtml(activeTab, unreadCount, isWorkspace) {
    if (window.DILabUtil && typeof window.DILabUtil.renderHubTabsHtml === "function") {
      return window.DILabUtil.renderHubTabsHtml(activeTab, unreadCount, isWorkspace);
    }
    return "";
  }

  function renderGateHtml() {
    const devPreviewBtn = isLocalhostEnv()
      ? `<button type="button" class="filter-btn" id="cal-local-preview-btn">로컬 개발 미리보기 열기 (localhost 전용)</button>`
      : "";

    return `
      <div class="page-header">
        <h1 class="page-title">Lab Members Hub</h1>
        <p class="page-desc">랩미팅·학회 일정 공유 캘린더와 연구실 건의사항 실명 게시판을 연구실 구성원만 이용할 수 있는 비공개 공간입니다.</p>
      </div>
      ${renderHubTabsHtml("calendar", 0)}
      ${
        calState.statusMsg
          ? `<div class="admin-banner ${esc(calState.statusType)}" role="status" aria-live="polite">${esc(calState.statusMsg)}</div>`
          : ""
      }
      <div class="admin-card cal-gate-card">
        <h2 class="admin-sec-title">DI Lab Members Only · 연구실 구성원 인증</h2>
        <p class="cal-gate-desc">
          <strong>${ORG_NAME}</strong> GitHub Organization에 소속된 구성원 계정으로 한 번 로그인하면 <strong>180일 자동 로그인</strong>이 유지되며 캘린더와 건의 게시판이 모두 열립니다.
          (${calState.stage === "checking" ? "소속 확인 중..." : "외부 방문자에게는 일정과 게시글이 공개되지 않습니다."})
        </p>
        <div class="cal-gate-actions">
          <button type="button" class="sim-btn" id="cal-login-btn" ${calState.stage === "checking" ? "disabled" : ""}>
            GitHub 조직원 로그인 (${ORG_NAME})
          </button>
          ${devPreviewBtn}
        </div>
      </div>
      <div class="admin-card cal-gate-card cal-pwa-gate-card">
        <h2 class="admin-sec-title">아이폰 · 갤럭시 홈 화면(웹앱) 추가 방법</h2>
        ${renderPwaGuideInnerHtml()}
      </div>
    `;
  }

  function buildMonthMatrix(year, month) {
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay(); // 0 (Sun) .. 6 (Sat)
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mStr = String(month + 1).padStart(2, "0");
      const dStr = String(d).padStart(2, "0");
      cells.push({ day: d, iso: `${year}-${mStr}-${dStr}` });
    }
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }
    return cells;
  }

  function renderMobileBottomNavHtml(unreadCount) {
    const badgeHtml = unreadCount > 0 ? `<span class="mbn-badge">${unreadCount > 9 ? "9+" : unreadCount}</span>` : "";
    return `
      <nav class="members-bottom-nav" aria-label="모바일 빠른 메뉴">
        <a href="#calendar" class="mbn-item active" aria-current="page">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          <span>캘린더</span>
        </a>
        <a href="#board" class="mbn-item">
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
        <button type="button" class="mbn-item mbn-primary" id="cal-mobile-add-btn">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>일정 추가</span>
        </button>
      </nav>
    `;
  }

  function renderCalendarNotifStripHtml() {
    const list = Array.isArray(calState.notifications) ? calState.notifications : [];
    if (list.length === 0) return "";
    const itemsHtml = list
      .slice(0, 3)
      .map(
        (n) => `
          <div class="board-notif-item">
            <span class="board-notif-dot" aria-hidden="true"></span>
            <span class="board-notif-text">${esc(n.message || `"${n.postTitle}" 건의사항이 반영완료 되었습니다.`)}</span>
          </div>`
      )
      .join("");
    return `
      <div class="board-notif-banner" role="status">
        <div class="board-notif-head">
          <strong class="board-notif-title">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
            </svg>
            <span>건의사항 반영완료 알림 (${list.length}건)</span>
          </strong>
          <div class="board-notif-actions">
            <a href="#board" class="filter-btn">건의 게시판에서 확인</a>
            <button type="button" class="filter-btn" id="cal-mark-notifs-btn">모두 읽음</button>
          </div>
        </div>
        <div class="board-notif-list">${itemsHtml}</div>
      </div>
    `;
  }

  function renderWorkspaceHtml() {
    const todayIso = formatDateISO(new Date());
    const cells = buildMonthMatrix(calState.viewYear, calState.viewMonth);
    const visibleEvents = calState.events.filter(
      (ev) => calState.catFilter === "all" || ev.category === calState.catFilter
    );

    const monthStart = `${calState.viewYear}-${String(calState.viewMonth + 1).padStart(2, "0")}-01`;
    const monthEndDate = new Date(calState.viewYear, calState.viewMonth + 1, 0);
    const monthEnd = formatDateISO(monthEndDate);
    const byDate = {};
    const addDateSlot = (iso, ev) => {
      if (!iso) return;
      if (!byDate[iso]) byDate[iso] = [];
      byDate[iso].push(ev);
    };
    visibleEvents.forEach((ev) => {
      const startIso = String(ev.date || "").trim();
      const endIso = String(ev.endDate || "").trim();
      if (!startIso) return;
      if (endIso && endIso > startIso) {
        if (endIso < monthStart || startIso > monthEnd) return;
        const clampedStart = startIso > monthStart ? startIso : monthStart;
        const clampedEnd = endIso < monthEnd ? endIso : monthEnd;
        const cur = new Date(`${clampedStart}T00:00:00`);
        const end = new Date(`${clampedEnd}T00:00:00`);
        if (!Number.isNaN(cur.getTime()) && !Number.isNaN(end.getTime())) {
          let guard = 0;
          while (cur <= end && guard < 32) {
            addDateSlot(formatDateISO(cur), ev);
            cur.setDate(cur.getDate() + 1);
            guard += 1;
          }
          return;
        }
      }
      addDateSlot(startIso, ev);
    });

    const selectedEvents = visibleEvents.filter((ev) => {
      const s = String(ev.date || "").trim();
      const e = String(ev.endDate || ev.date || "").trim();
      return Boolean(s) && s <= calState.selectedDate && calState.selectedDate <= (e || s);
    });
    const upcomingMonthEvents = visibleEvents.filter((ev) => {
      const s = String(ev.date || "");
      const e = String(ev.endDate || ev.date || "");
      return s <= monthEnd && e >= monthStart && e >= todayIso;
    });

    const comingEvents = visibleEvents
      .filter((ev) => String(ev.endDate || ev.date || "") >= todayIso && !selectedEvents.includes(ev))
      .slice(0, 5);

    const weekdays = ["일", "월", "화", "수", "목", "금", "토"];

    const calendarMainHtml =
      calState.viewMode === "month"
        ? `
          <div class="cal-grid-wrap">
            <div class="cal-weekdays">
              ${weekdays.map((wd, i) => `<div class="cal-wd ${i === 0 ? "sun" : i === 6 ? "sat" : ""}">${wd}</div>`).join("")}
            </div>
            <div class="cal-grid">
              ${cells
                .map((cell) => {
                  if (!cell) return `<div class="cal-day-cell empty"></div>`;
                  const dayEvs = byDate[cell.iso] || [];
                  const isToday = cell.iso === todayIso;
                  const isSel = cell.iso === calState.selectedDate;
                  const dow = new Date(cell.iso + "T00:00:00").getDay();
                  return `
                    <button
                      type="button"
                      class="cal-day-cell ${isToday ? "today" : ""} ${isSel ? "selected" : ""} ${dayEvs.length > 0 ? "has-events" : ""} ${dow === 0 ? "sun" : dow === 6 ? "sat" : ""}"
                      data-cal-day="${cell.iso}"
                      aria-label="${cell.iso}${dayEvs.length ? ` (${dayEvs.length}건)` : ""}"
                    >
                      <span class="cal-day-num">${cell.day}</span>
                      <div class="cal-day-pills">
                        ${dayEvs
                          .slice(0, 3)
                          .map((ev) => {
                            const cat = CALENDAR_CATEGORIES[ev.category] || CALENDAR_CATEGORIES.general;
                            const pres = ev.category === "meeting" ? normalizePresenters(ev.presenters) : [];
                            const pillLabel = pres.length > 0 ? `${ev.title} (${pres.join("·")})` : ev.title;
                            const pillTitle = pres.length > 0 ? `${ev.title} · 발표: ${pres.join(", ")}` : ev.title;
                            return `<span class="cal-event-pill" style="--cat-col:${cat.color}" title="${esc(pillTitle)}">${esc(pillLabel)}</span>`;
                          })
                          .join("")}
                        ${dayEvs.length > 3 ? `<span class="cal-day-more">+${dayEvs.length - 3}</span>` : ""}
                      </div>
                      ${
                        dayEvs.length > 0
                          ? `<div class="cal-day-dots" aria-hidden="true">
                              ${dayEvs
                                .slice(0, 4)
                                .map((ev) => {
                                  const cat = CALENDAR_CATEGORIES[ev.category] || CALENDAR_CATEGORIES.general;
                                  return `<span class="cal-day-dot" style="background:${cat.color}"></span>`;
                                })
                                .join("")}
                              ${dayEvs.length > 4 ? `<span class="cal-day-dot-more">+</span>` : ""}
                            </div>`
                          : ""
                      }
                    </button>
                  `;
                })
                .join("")}
            </div>
          </div>
        `
        : `
          <div class="admin-card cal-list-card">
            <h2 class="admin-sec-title">${calState.viewYear}년 ${calState.viewMonth + 1}월 남은 일정 (${upcomingMonthEvents.length}건)</h2>
            ${
              upcomingMonthEvents.length === 0
                ? `<div class="cal-empty-msg">이번 달에 남은 일정이 없습니다.</div>`
                : `<div class="cal-agenda-list">
                    ${upcomingMonthEvents
                      .map((ev) =>
                        renderAgendaRowHtml(
                          ev,
                          `<span class="mono">${esc(ev.endDate && ev.endDate > ev.date ? `${ev.date} ~ ${ev.endDate}` : ev.date)}</span>`
                        )
                      )
                      .join("")}
                  </div>`
            }
          </div>
        `;

    const editingEv = calState.editingId
      ? calState.events.find((ev) => ev.id === calState.editingId) || null
      : null;
    const formCat = (calState.draft && calState.draft.category) || (editingEv ? editingEv.category : "meeting");
    const activePresenters = normalizePresenters(
      calState.draft && Array.isArray(calState.draft.presenters)
        ? calState.draft.presenters
        : calState.formPresenters
    );
    const quickMembers = getLabMemberQuickNames();
    const editingOtherAuthor =
      editingEv &&
      editingEv.author &&
      calState.user &&
      calState.user.login &&
      String(editingEv.author).toLowerCase() !== String(calState.user.login).toLowerCase()
        ? editingEv.author
        : "";

    const statusStale = calState.statusType !== "err" && Date.now() - calState.statusAt > 4000;
    const filterCat = CALENDAR_CATEGORIES[calState.catFilter];

    return `
      <div class="hub-phone-only hub-panel-head hub-menu-head">
        <span></span>
        <strong>메뉴</strong>
        <button type="button" class="hub-head-btn" data-hub-close>닫기</button>
      </div>
      <div class="cal-top-bar">
        <div class="cal-top-heading">
          <h1 class="page-title" style="margin-bottom:4px;">Lab Members Hub</h1>
          <div class="cal-auth-sub">
            <span class="cal-sync-indicator ${calState.stage === "authorized" ? "live" : ""}" aria-hidden="true"></span>
            ${
              calState.stage === "local_preview"
                ? "로컬 미리보기 · Lab Member (@local-preview)"
                : `${esc((calState.user && calState.user.name) || (calState.user && calState.user.login))} (@${esc(
                    calState.user && calState.user.login
                  )}) · 자동 로그인 유지${
                    calState.lastSyncedAt ? ` · ${esc(calState.lastSyncedAt)} 동기화` : ""
                  }`
            }
          </div>
        </div>
        <div class="cal-top-actions">
          <button type="button" class="sim-btn cal-desktop-add-btn" id="cal-quick-add-btn">+ 일정 추가</button>
          ${
            calState.stage === "authorized"
              ? `<button type="button" class="filter-btn" id="cal-sync-btn" ${calState.syncing ? "disabled" : ""}>${
                  calState.syncing ? "동기화 중..." : "동기화"
                }</button>`
              : ""
          }
          <button type="button" class="filter-btn" id="cal-open-pwa-guide-btn">웹앱 추가</button>
          ${
            calState.user && calState.user.isOwner
              ? `<button type="button" class="filter-btn cal-visitor-btn" id="cal-visitor-logs-btn">방문자 기록</button>`
              : ""
          }
          <a href="#home" class="filter-btn hub-phone-only">연구실 홈페이지</a>
          <a href="#admin" class="filter-btn">웹 관리자</a>
          <button type="button" class="filter-btn" id="cal-logout-btn">${calState.stage === "local_preview" ? "미리보기 종료" : "로그아웃"}</button>
        </div>
      </div>

      ${renderHubTabsHtml("calendar", calState.notifications.length, true)}

      ${renderCalendarNotifStripHtml()}

      ${
        calState.statusMsg
          ? `<div class="admin-banner hub-toast ${statusStale ? "stale" : ""} ${esc(calState.statusType)}" role="status" aria-live="polite">${esc(calState.statusMsg)}</div>`
          : ""
      }

      <div class="cal-toolbar">
        <div class="cal-month-nav">
          <button type="button" class="filter-btn" id="cal-prev-month" aria-label="이전 달">&lsaquo;</button>
          <strong class="cal-month-label">${calState.viewYear}년 ${calState.viewMonth + 1}월</strong>
          <button type="button" class="filter-btn" id="cal-next-month" aria-label="다음 달">&rsaquo;</button>
          <button type="button" class="filter-btn" id="cal-today-btn">오늘</button>
          <button type="button" class="hub-phone-only hub-icon-btn" id="cal-menu-btn" aria-label="메뉴">${MORE_ICON}</button>
        </div>

        <div class="cal-cat-chips seg-track">
          <button type="button" class="seg-btn ${calState.catFilter === "all" ? "active" : ""}" data-cal-cat="all">전체</button>
          ${Object.entries(CALENDAR_CATEGORIES)
            .map(
              ([k, c]) => `
            <button type="button" class="seg-btn ${calState.catFilter === k ? "active" : ""}" data-cal-cat="${k}">
              <span class="cal-cat-dot" style="background:${c.color}"></span>${esc(c.label)}
            </button>
          `
            )
            .join("")}
        </div>

        <div class="cal-view-switch seg-track">
          <button type="button" class="seg-btn ${calState.viewMode === "month" ? "active" : ""}" data-cal-view="month">월간</button>
          <button type="button" class="seg-btn ${calState.viewMode === "list" ? "active" : ""}" data-cal-view="list">목록</button>
        </div>
      </div>

      <div class="cal-layout" data-view="${calState.viewMode}">
        <div class="cal-primary">
          ${
            filterCat || calState.viewMode === "list"
              ? `<div class="hub-phone-only cal-view-note">
                  ${filterCat ? `<button type="button" class="hub-head-btn" data-cal-cat="all">${esc(filterCat.label)}만 표시 중 · 전체 보기</button>` : ""}
                  ${calState.viewMode === "list" ? `<button type="button" class="hub-head-btn" data-cal-view="month">달력으로 보기</button>` : ""}
                </div>`
              : ""
          }
          ${calendarMainHtml}
        </div>

        <aside class="cal-side-panel">
          <div class="admin-card" id="cal-selected-card">
            <h2 class="admin-sec-title"><span class="hub-desk-only">선택일 일정 · <span class="mono">${esc(calState.selectedDate)}</span></span><span class="hub-phone-only">${esc(formatDayLabel(calState.selectedDate))}</span></h2>
            ${
              selectedEvents.length === 0
                ? `<p class="cal-empty-msg">선택한 날짜에 등록된 일정이 없습니다.</p>`
                : `<div class="cal-agenda-list">
                    ${selectedEvents
                      .map((ev) =>
                        renderAgendaRowHtml(
                          ev,
                          ev.endDate && ev.endDate > ev.date
                            ? `<span class="mono">· ${esc(ev.date)} ~ ${esc(ev.endDate)}</span>`
                            : ""
                        )
                      )
                      .join("")}
                  </div>`
            }
          </div>

          <div class="admin-card hub-phone-only" id="cal-coming-card">
            <h2 class="admin-sec-title">다가오는 일정</h2>
            ${
              comingEvents.length === 0
                ? `<p class="cal-empty-msg">예정된 일정이 없습니다.</p>`
                : `<div class="cal-agenda-list">
                    ${comingEvents
                      .map((ev) =>
                        renderAgendaRowHtml(
                          ev,
                          `<span class="mono">${esc(formatDayLabel(ev.date, true))}${
                            ev.endDate && ev.endDate > ev.date ? ` ~ ${esc(formatDayLabel(ev.endDate, true))}` : ""
                          }</span>`
                        )
                      )
                      .join("")}
                  </div>`
            }
          </div>

          <div class="admin-card" id="cal-add-card">
            <div class="hub-phone-only hub-panel-head">
              <button type="button" class="hub-head-btn" data-hub-close>취소</button>
              <strong>${editingEv ? "일정 수정" : "새 일정"}</strong>
              <button type="submit" form="cal-add-form" class="hub-head-btn primary" ${calState.busy ? "disabled" : ""}>저장</button>
            </div>
            <h2 class="admin-sec-title">${editingEv ? "일정 수정" : "새 일정 등록"}</h2>
            ${
              editingOtherAuthor
                ? `<div class="cal-edit-collab-note">@${esc(editingOtherAuthor)}님이 등록한 일정을 수정 중입니다. (구성원 누구나 공동 수정 가능)</div>`
                : ""
            }
            <form id="cal-add-form" class="cal-add-form">
              <div class="cal-form-row2">
                <label class="admin-field">
                  <span>시작 날짜 *</span>
                  <input type="date" id="cal-in-date" value="${esc(
                    (calState.draft && calState.draft.date) || (editingEv ? editingEv.date : calState.selectedDate)
                  )}" required>
                </label>
                <label class="admin-field">
                  <span>종료 날짜 (선택)</span>
                  <input type="date" id="cal-in-end-date" value="${esc(
                    calState.draft ? calState.draft.endDate || "" : editingEv ? editingEv.endDate || "" : ""
                  )}">
                </label>
              </div>
              <div class="cal-form-row2">
                <label class="admin-field">
                  <span>일정 분류</span>
                  <select id="cal-in-cat">
                    ${Object.entries(CALENDAR_CATEGORIES)
                      .map(([k, c]) => {
                        return `<option value="${k}" ${formCat === k ? "selected" : ""}>${esc(c.label)}</option>`;
                      })
                      .join("")}
                  </select>
                </label>
                <label class="admin-field">
                  <span>시간 (선택)</span>
                  <input type="text" id="cal-in-time" value="${esc(
                    calState.draft ? calState.draft.time || "" : editingEv ? editingEv.time || "" : ""
                  )}" placeholder="예: 14:00 ~ 15:30">
                </label>
              </div>
              <label class="admin-field">
                <span>일정 제목 *</span>
                <input type="text" id="cal-in-title" value="${esc(
                  calState.draft
                    ? calState.draft.title || ""
                    : editingEv
                      ? editingEv.title || ""
                      : formCat === "meeting"
                        ? DEFAULT_MEETING_TITLE
                        : ""
                )}" placeholder="예: 주간 랩미팅 / 대한금속재료학회 발표 / 수업" required>
              </label>
              ${
                formCat === "meeting"
                  ? `
                <div class="cal-presenter-box" id="cal-presenter-section">
                  <div class="cal-presenter-head">
                    <span class="cal-presenter-title">발표자 (랩미팅)</span>
                    <span class="cal-presenter-count">${activePresenters.length > 0 ? `${activePresenters.length}명 선택` : "선택 없음"}</span>
                  </div>
                  ${
                    activePresenters.length > 0
                      ? `<div class="cal-presenter-selected">
                          ${activePresenters
                            .map(
                              (name, idx) => `
                            <span class="cal-presenter-chip">
                              <span class="cal-pres-order">${idx + 1}.</span>
                              <span>${esc(name)}</span>
                              <button type="button" class="cal-pres-remove" data-cal-pres-remove="${esc(name)}" aria-label="${esc(name)} 제거">&times;</button>
                            </span>`
                            )
                            .join("")}
                        </div>`
                      : `<div class="cal-presenter-empty-hint">아래 연구실 멤버를 누르거나 이름을 입력해 발표자를 추가하세요.</div>`
                  }
                  ${
                    quickMembers.length > 0
                      ? `<div class="cal-presenter-quick" aria-label="연구실 멤버 빠른 추가">
                          ${quickMembers
                            .map((name) => {
                              const picked = activePresenters.includes(name);
                              return `<button type="button" class="cal-member-chip ${picked ? "active" : ""}" data-cal-pres-toggle="${esc(name)}">${picked ? "✓ " : "+ "}${esc(name)}</button>`;
                            })
                            .join("")}
                        </div>`
                      : ""
                  }
                  <div class="cal-presenter-input-row">
                    <input type="text" id="cal-in-presenter" placeholder="직접 입력 (예: 강준희, 외부 연사 · 쉼표 구분)">
                    <button type="button" class="filter-btn" id="cal-add-presenter-btn">+ 추가</button>
                  </div>
                </div>
              `
                  : ""
              }
              <label class="admin-field">
                <span>장소 / 메모 (선택)</span>
                <input type="text" id="cal-in-loc" value="${esc(
                  calState.draft ? calState.draft.location || "" : editingEv ? editingEv.location || "" : ""
                )}" placeholder="예: 공동연구기기동 410B호 / 삼성산학협력관 101호 / Zoom">
              </label>
              <div style="display:flex;gap:8px;">
                <button type="submit" class="sim-btn" id="cal-submit-btn" style="flex:1 1 auto;" ${
                  calState.busy ? "disabled" : ""
                }>${calState.busy ? "저장 중..." : editingEv ? "수정 저장" : "+ 일정 추가"}</button>
                ${
                  editingEv
                    ? `<button type="button" class="filter-btn" id="cal-cancel-edit-btn">취소</button>`
                    : ""
                }
              </div>
            </form>
            ${
              editingEv
                ? `<div class="hub-phone-only cal-form-extra">
                    <button type="button" class="filter-btn" data-cal-ics="${esc(editingEv.id)}">내 휴대폰 캘린더에 추가</button>
                    <button type="button" class="filter-btn danger" data-cal-del="${esc(editingEv.id)}">일정 삭제</button>
                  </div>`
                : ""
            }
            <p class="cal-store-note ${calState.stage === "authorized" ? "synced" : ""}">
              ${
                calState.stage === "authorized"
                  ? "&#10003; 연구실 전용 원격 공유 DB(Cloudflare D1)에 연결되어 등록·수정·삭제한 일정이 모든 dilab-pnu 구성원의 PC·아이폰·갤럭시에서 즉시 동기화됩니다."
                  : "* 현재 로컬 미리보기 모드(브라우저 임시 저장)입니다. 실제 배포 사이트에서 GitHub 조직원 로그인 시 연구실 공유 DB(Cloudflare D1)와 실시간 동기화됩니다."
              }
            </p>
          </div>

          ${renderPushCardHtml()}

          <details class="admin-card cal-pwa-details" id="cal-pwa-details">
            <summary class="cal-pwa-summary">아이폰 · 갤럭시 홈 화면(웹앱) 추가 방법</summary>
            <div class="cal-pwa-details-body">
              ${renderPwaGuideInnerHtml()}
            </div>
          </details>
        </aside>
      </div>
      ${renderMobileBottomNavHtml(calState.notifications.length)}
    `;
  }

  let pwaGlobalHooked = false;
  function bindPwaEvents() {
    if (!activeRoot) return;
    if (!pwaGlobalHooked) {
      pwaGlobalHooked = true;
      const syncPromptUi = () => {
        // activeRoot mounts straight under #app-main; it is detached once the user leaves #calendar.
        if (activeRoot && activeRoot.isConnected) {
          const detailsEl = activeRoot.querySelector("#cal-pwa-details");
          const wasOpen = Boolean(detailsEl && detailsEl.open);
          renderCalendar();
          if (wasOpen) {
            const reopened = activeRoot.querySelector("#cal-pwa-details");
            if (reopened) reopened.open = true;
          }
        }
      };
      window.addEventListener("dilab:pwa-prompt-ready", syncPromptUi);
      window.addEventListener("dilab:pwa-installed", syncPromptUi);
    }

    const copyBtn = activeRoot.querySelector("#cal-copy-url-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        const targetUrl = `${window.location.origin}${window.location.pathname}#calendar`;
        let copied = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(targetUrl);
            copied = true;
          }
        } catch (_) {}
        if (!copied) {
          try {
            const ta = document.createElement("textarea");
            ta.value = targetUrl;
            ta.setAttribute("readonly", "");
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            copied = document.execCommand("copy");
            document.body.removeChild(ta);
          } catch (_) {}
        }
        const feedback = activeRoot.querySelector("#cal-pwa-feedback");
        if (copied) {
          copyBtn.textContent = "주소 복사됨";
          if (feedback) feedback.textContent = `복사 완료: ${targetUrl}`;
          setTimeout(() => {
            if (copyBtn.isConnected) copyBtn.textContent = "캘린더 주소 복사";
          }, 2200);
        } else if (feedback) {
          feedback.textContent = `직접 복사해 주세요: ${targetUrl}`;
        }
      });
    }

    const installBtn = activeRoot.querySelector("#cal-pwa-install-btn");
    if (installBtn) {
      installBtn.addEventListener("click", async () => {
        const promptEvt = window.__dilabDeferredInstallPrompt;
        if (!promptEvt) return;
        try {
          await promptEvt.prompt();
          await promptEvt.userChoice;
        } catch (_) {}
        window.__dilabDeferredInstallPrompt = null;
        renderCalendar();
      });
    }

    const startChk = activeRoot.querySelector("#cal-pwa-start-chk");
    if (startChk) {
      startChk.addEventListener("change", () => {
        setPwaStartCalendarEnabled(startChk.checked);
        const feedback = activeRoot.querySelector("#cal-pwa-feedback");
        if (feedback) {
          feedback.textContent = startChk.checked
            ? "설정됨: 홈 화면 웹앱 실행 시 자동으로 캘린더·게시판 화면으로 이동합니다."
            : "해제됨: 홈 화면 웹앱 실행 시 기본 연구실 홈 화면으로 열립니다.";
        }
      });
    }

    const openGuideBtn = activeRoot.querySelector("#cal-open-pwa-guide-btn");
    if (openGuideBtn) {
      openGuideBtn.addEventListener("click", () => {
        const detailsEl = activeRoot.querySelector("#cal-pwa-details");
        if (detailsEl) {
          detailsEl.open = true;
          detailsEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });
    }
  }

  function bindEvents() {
    if (!activeRoot) return;
    bindPwaEvents();

    const loginBtn = document.getElementById("cal-login-btn");
    if (loginBtn) loginBtn.addEventListener("click", startOrgLogin);

    const previewBtn = document.getElementById("cal-local-preview-btn");
    if (previewBtn && isLocalhostEnv()) {
      previewBtn.addEventListener("click", () => {
        calState.stage = "local_preview";
        calState.editingId = "";
        calState.events = CalendarStore.loadLocal();
        try {
          sessionStorage.setItem("dilab_hub_local_preview", "1");
        } catch (_) {}
        setStatus("로컬 개발 미리보기 모드로 열렸습니다.", "info");
        renderCalendar();
      });
    }

    const syncBtn = document.getElementById("cal-sync-btn");
    if (syncBtn) {
      syncBtn.addEventListener("click", () => {
        syncFromRemote(false);
      });
    }

    const cancelEditBtn = document.getElementById("cal-cancel-edit-btn");
    if (cancelEditBtn) {
      cancelEditBtn.addEventListener("click", () => {
        calState.mobilePanel = "";
        calState.editingId = "";
        calState.draft = null;
        calState.formPresenters = [];
        setStatus("", "info");
        renderCalendar(true);
      });
    }

    const markNotifsBtn = document.getElementById("cal-mark-notifs-btn");
    if (markNotifsBtn && calState.stage === "authorized" && calState.token) {
      markNotifsBtn.addEventListener("click", async () => {
        markNotifsBtn.disabled = true;
        try {
          calState.notifications = await markNotificationsReadRemote(calState.token, "");
          saveCachedNotifications(calState.notifications);
        } catch (err) {
          setStatus(`알림 확인 처리 실패: ${err.message}`, "err");
        }
        renderCalendar();
      });
    }

    const visitorLogsBtn = document.getElementById("cal-visitor-logs-btn");
    if (visitorLogsBtn) {
      visitorLogsBtn.addEventListener("click", () => {
        if (typeof window.openDILabVisitorLogsModal === "function") {
          const ghTok = (window.DILabAuth && window.DILabAuth.readToken()) || calState.token;
          window.openDILabVisitorLogsModal(ghTok);
        }
      });
    }

    const logoutBtn = document.getElementById("cal-logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        if (typeof window.__resetDILabCalendarAuth === "function") {
          window.__resetDILabCalendarAuth();
        }
        if (typeof window.__resetDILabBoardAuth === "function") {
          window.__resetDILabBoardAuth();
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
        renderCalendar();
      });
    }

    activeRoot.querySelectorAll("[data-hub-close]").forEach((btn) => btn.addEventListener("click", requestCloseMobilePanel));
    const menuBtn = document.getElementById("cal-menu-btn");
    if (menuBtn) {
      menuBtn.addEventListener("click", () => {
        calState.mobilePanel = "menu";
        renderCalendar();
      });
    }

    const focusAddForm = () => {
      if (isPhoneView()) {
        // "Add" always starts a new event, never a forgotten edit.
        if (calState.editingId) {
          calState.editingId = "";
          calState.draft = null;
          calState.formPresenters = [];
        }
        openMobileForm();
        return;
      }
      const addCard = document.getElementById("cal-add-card");
      if (addCard) addCard.scrollIntoView({ behavior: "smooth", block: "start" });
      const titleInput = document.getElementById("cal-in-title");
      if (titleInput) {
        setTimeout(() => titleInput.focus(), 220);
      }
    };
    const quickAddBtn = document.getElementById("cal-quick-add-btn");
    if (quickAddBtn) quickAddBtn.addEventListener("click", focusAddForm);
    const mobileAddBtn = document.getElementById("cal-mobile-add-btn");
    if (mobileAddBtn) mobileAddBtn.addEventListener("click", focusAddForm);

    const shiftMonth = (delta) => {
      const target = new Date(calState.viewYear, calState.viewMonth + delta, 1);
      calState.viewYear = target.getFullYear();
      calState.viewMonth = target.getMonth();
      if (!isPhoneView()) {
        renderCalendar();
        return;
      }
      // On phones the day list sits right under the grid, so the selected day follows the visible month.
      const now = new Date();
      const isThisMonth = now.getFullYear() === calState.viewYear && now.getMonth() === calState.viewMonth;
      calState.selectedDate = formatDateISO(isThisMonth ? now : target);
      if (!calState.editingId && calState.draft) calState.draft.date = calState.selectedDate;
      renderCalendar(true);
    };
    const prevBtn = document.getElementById("cal-prev-month");
    if (prevBtn) prevBtn.addEventListener("click", () => shiftMonth(-1));
    const nextBtn = document.getElementById("cal-next-month");
    if (nextBtn) nextBtn.addEventListener("click", () => shiftMonth(1));

    const gridWrap = activeRoot.querySelector(".cal-grid-wrap");
    if (gridWrap) {
      let start = null;
      gridWrap.addEventListener(
        "touchstart",
        (e) => {
          const t = e.touches[0];
          // Leave the screen edges to the system back gesture.
          start = e.touches.length === 1 && t.clientX > 24 && t.clientX < window.innerWidth - 24 ? { x: t.clientX, y: t.clientY } : null;
        },
        { passive: true }
      );
      gridWrap.addEventListener("touchend", (e) => {
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        start = null;
        if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) / 2) return;
        e.preventDefault();
        shiftMonth(dx < 0 ? 1 : -1);
      });
    }

    const todayBtn = document.getElementById("cal-today-btn");
    if (todayBtn) {
      todayBtn.addEventListener("click", () => {
        captureFormDraft();
        const d = new Date();
        calState.viewYear = d.getFullYear();
        calState.viewMonth = d.getMonth();
        calState.selectedDate = formatDateISO(d);
        if (!calState.editingId && calState.draft) {
          calState.draft.date = calState.selectedDate;
        }
        renderCalendar(true);
      });
    }

    activeRoot.querySelectorAll("[data-cal-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        calState.catFilter = btn.getAttribute("data-cal-cat") || "all";
        calState.mobilePanel = "";
        renderCalendar();
      });
    });

    activeRoot.querySelectorAll("[data-cal-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        calState.viewMode = btn.getAttribute("data-cal-view") === "list" ? "list" : "month";
        calState.mobilePanel = "";
        renderCalendar();
      });
    });

    activeRoot.querySelectorAll("[data-cal-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        captureFormDraft();
        calState.selectedDate = btn.getAttribute("data-cal-day");
        if (!calState.editingId && calState.draft) {
          calState.draft.date = calState.selectedDate;
        }
        renderCalendar(true);
      });
    });

    const openEventForEdit = (id, focusPresenter) => {
      const targetEv = calState.events.find((ev) => ev.id === id);
      if (!targetEv) return;
      calState.editingId = id;
      calState.draft = null;
      calState.formPresenters = normalizePresenters(targetEv.presenters);
      calState.selectedDate = targetEv.date;
      const parts = String(targetEv.date || "").split("-");
      if (parts.length === 3) {
        calState.viewYear = Number(parts[0]) || calState.viewYear;
        calState.viewMonth = (Number(parts[1]) || 1) - 1;
      }
      if (isPhoneView()) {
        openMobileForm();
        return;
      }
      renderCalendar(true);
      const targetEl = focusPresenter
        ? document.getElementById("cal-presenter-section") || document.getElementById("cal-add-card")
        : document.getElementById("cal-add-card");
      if (targetEl) targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
      if (focusPresenter) {
        const presInput = document.getElementById("cal-in-presenter");
        if (presInput) setTimeout(() => presInput.focus(), 220);
      }
    };

    activeRoot.querySelectorAll("[data-cal-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openEventForEdit(btn.getAttribute("data-cal-edit") || "", false);
      });
    });

    activeRoot.querySelectorAll("[data-cal-presenter-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openEventForEdit(btn.getAttribute("data-cal-presenter-edit") || "", true);
      });
    });

    activeRoot.querySelectorAll("[data-cal-ics]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-cal-ics") || "";
        const targetEv = calState.events.find((ev) => ev.id === id);
        if (!targetEv) return;
        const safeTitle = String(targetEv.title || "event").replace(/[^a-zA-Z0-9가-힣_-]+/g, "_").slice(0, 32);
        downloadIcsFile([targetEv], `dilab_${targetEv.date}_${safeTitle}.ics`);
        setStatus(`'${targetEv.title}' 일정의 .ics 파일을 다운로드했습니다. 파일을 열면 기본 캘린더에 추가됩니다.`, "ok");
        renderCalendar();
      });
    });

    const exportIcsBtn = document.getElementById("cal-export-ics-btn");
    if (exportIcsBtn) {
      exportIcsBtn.addEventListener("click", () => {
        const monthPrefix = `${calState.viewYear}-${String(calState.viewMonth + 1).padStart(2, "0")}`;
        const monthEnd = formatDateISO(new Date(calState.viewYear, calState.viewMonth + 1, 0));
        const monthStart = `${monthPrefix}-01`;
        const list = calState.events.filter((ev) => {
          const s = String(ev.date || "");
          const e = String(ev.endDate || ev.date || "");
          return (calState.catFilter === "all" || ev.category === calState.catFilter) && s <= monthEnd && e >= monthStart;
        });
        if (list.length === 0) {
          setStatus(`${calState.viewYear}년 ${calState.viewMonth + 1}월에 내보낼 일정이 없습니다.`, "info");
          renderCalendar();
          return;
        }
        downloadIcsFile(list, `dilab_calendar_${monthPrefix}.ics`);
        setStatus(`${calState.viewYear}년 ${calState.viewMonth + 1}월 일정 ${list.length}건을 .ics 파일로 내보냈습니다.`, "ok");
        renderCalendar();
      });
    }

    const pushOpenPwaBtn = document.getElementById("cal-push-open-pwa-btn");
    if (pushOpenPwaBtn) {
      pushOpenPwaBtn.addEventListener("click", () => {
        const det = document.getElementById("cal-pwa-details");
        if (det) {
          det.open = true;
          det.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }
    const pushEnableBtn = document.getElementById("cal-push-enable-btn");
    if (pushEnableBtn) pushEnableBtn.addEventListener("click", enablePushNotifications);
    const pushDisableBtn = document.getElementById("cal-push-disable-btn");
    if (pushDisableBtn) pushDisableBtn.addEventListener("click", disablePushNotifications);
    const pushTestBtn = document.getElementById("cal-push-test-btn");
    if (pushTestBtn) pushTestBtn.addEventListener("click", sendTestPushNotification);

    const pushEveChk = document.getElementById("cal-push-eve-chk");
    if (pushEveChk) {
      pushEveChk.addEventListener("change", () => {
        const prev = { notifyEve: calState.push.notifyEve, notifyMorning: calState.push.notifyMorning };
        calState.push.notifyEve = Boolean(pushEveChk.checked);
        syncPushPreferences(prev);
      });
    }
    const pushMorningChk = document.getElementById("cal-push-morning-chk");
    if (pushMorningChk) {
      pushMorningChk.addEventListener("change", () => {
        const prev = { notifyEve: calState.push.notifyEve, notifyMorning: calState.push.notifyMorning };
        calState.push.notifyMorning = Boolean(pushMorningChk.checked);
        syncPushPreferences(prev);
      });
    }

    if (calState.stage === "authorized" && !calState.push.checked && !calState.push.busy) {
      refreshPushStatus();
    }

    const updateFormPresenters = (nextList) => {
      captureFormDraft();
      const cleaned = normalizePresenters(nextList);
      calState.formPresenters = cleaned;
      if (calState.draft) {
        calState.draft.presenters = cleaned;
      }
      renderCalendar(true);
    };

    activeRoot.querySelectorAll("[data-cal-pres-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const name = btn.getAttribute("data-cal-pres-toggle") || "";
        if (!name) return;
        const cur = normalizePresenters(
          calState.draft && Array.isArray(calState.draft.presenters)
            ? calState.draft.presenters
            : calState.formPresenters
        );
        const next = cur.includes(name) ? cur.filter((x) => x !== name) : cur.concat(name);
        updateFormPresenters(next);
      });
    });

    activeRoot.querySelectorAll("[data-cal-pres-remove]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const name = btn.getAttribute("data-cal-pres-remove") || "";
        const cur = normalizePresenters(
          calState.draft && Array.isArray(calState.draft.presenters)
            ? calState.draft.presenters
            : calState.formPresenters
        );
        updateFormPresenters(cur.filter((x) => x !== name));
      });
    });

    const addCustomPresenters = () => {
      const presInput = document.getElementById("cal-in-presenter");
      if (!presInput) return;
      const raw = presInput.value.trim();
      if (!raw) return;
      const added = normalizePresenters(raw);
      if (added.length === 0) return;
      const cur = normalizePresenters(
        calState.draft && Array.isArray(calState.draft.presenters)
          ? calState.draft.presenters
          : calState.formPresenters
      );
      presInput.value = "";
      updateFormPresenters(cur.concat(added));
      const newInput = document.getElementById("cal-in-presenter");
      if (newInput) newInput.focus();
    };

    const addPresBtn = document.getElementById("cal-add-presenter-btn");
    if (addPresBtn) addPresBtn.addEventListener("click", addCustomPresenters);

    const presInputEl = document.getElementById("cal-in-presenter");
    if (presInputEl) {
      presInputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addCustomPresenters();
        }
      });
    }

    const catSelectEl = document.getElementById("cal-in-cat");
    if (catSelectEl) {
      catSelectEl.addEventListener("change", () => {
        captureFormDraft();
        const nextCat = catSelectEl.value || "general";
        if (!calState.editingId) {
          const curTitle = ((calState.draft && calState.draft.title) || "").trim();
          if (nextCat === "meeting" && !curTitle) {
            if (!calState.draft) {
              calState.draft = {
                editingId: "",
                date: calState.selectedDate,
                category: "meeting",
                time: "",
                title: DEFAULT_MEETING_TITLE,
                location: "",
                presenters: normalizePresenters(calState.formPresenters)
              };
            } else {
              calState.draft.title = DEFAULT_MEETING_TITLE;
            }
          } else if (nextCat !== "meeting" && curTitle === DEFAULT_MEETING_TITLE) {
            if (calState.draft) calState.draft.title = "";
          }
        }
        renderCalendar(true);
      });
    }

    activeRoot.querySelectorAll("[data-cal-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-cal-del");
        if (!id) return;
        const targetEv = calState.events.find((ev) => ev.id === id);
        const label = targetEv && targetEv.title ? `'${targetEv.title}' (${targetEv.date}) 일정` : "이 일정";
        if (!window.confirm(`${label}을(를) 삭제하시겠습니까?`)) return;
        const wasEditingDeleted = calState.editingId === id;
        if (wasEditingDeleted) {
          calState.mobilePanel = "";
          calState.editingId = "";
          calState.draft = null;
          calState.formPresenters = [];
        }
        if (calState.stage === "authorized" && calState.token) {
          btn.disabled = true;
          try {
            calState.events = await CalendarStore.deleteRemoteEvent(calState.token, id);
            calState.lastSyncedAt = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
            setStatus("일정이 삭제되어 공유 DB에 반영되었습니다.", "ok");
          } catch (err) {
            setStatus(`일정 삭제 실패: ${err.message}`, "err");
          }
          renderCalendar(wasEditingDeleted);
          return;
        }
        calState.events = CalendarStore.deleteLocal(id);
        setStatus("일정이 삭제되었습니다.", "ok");
        renderCalendar(wasEditingDeleted);
      });
    });

    const addForm = document.getElementById("cal-add-form");
    if (addForm) {
      addForm.addEventListener("input", captureFormDraft);
      addForm.addEventListener("change", captureFormDraft);
      addForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (calState.busy) return;
        const dateVal = (document.getElementById("cal-in-date").value || "").trim();
        const endDateInput = document.getElementById("cal-in-end-date");
        const endDateVal = endDateInput ? (endDateInput.value || "").trim() : "";
        const catVal = (document.getElementById("cal-in-cat").value || "general").trim();
        const timeVal = (document.getElementById("cal-in-time").value || "").trim();
        const titleVal = (document.getElementById("cal-in-title").value || "").trim();
        const locVal = (document.getElementById("cal-in-loc").value || "").trim();
        const pendingPresInput = document.getElementById("cal-in-presenter");
        if (!dateVal || !titleVal) return;
        if (endDateVal && endDateVal < dateVal) {
          captureFormDraft();
          setStatus("종료 날짜는 시작 날짜와 같거나 이후여야 합니다.", "err");
          renderCalendar(true);
          return;
        }

        let presentersVal = [];
        if (catVal === "meeting") {
          const basePres = normalizePresenters(
            calState.draft && Array.isArray(calState.draft.presenters)
              ? calState.draft.presenters
              : calState.formPresenters
          );
          const typedPres = pendingPresInput ? normalizePresenters(pendingPresInput.value) : [];
          presentersVal = normalizePresenters(basePres.concat(typedPres));
        }

        const isEdit = Boolean(calState.editingId);
        const existing = isEdit ? calState.events.find((ev) => ev.id === calState.editingId) : null;
        const currentLogin = (calState.user && calState.user.login) || "localhost";
        const normalizedEndDate = endDateVal && endDateVal > dateVal ? endDateVal : "";
        const item = {
          id: existing ? existing.id : `cal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          date: dateVal,
          endDate: normalizedEndDate,
          category: CALENDAR_CATEGORIES[catVal] ? catVal : "general",
          time: timeVal,
          title: titleVal,
          location: locVal,
          presenters: presentersVal,
          author: (existing && existing.author) || currentLogin,
          updatedBy: currentLogin
        };

        if (calState.stage === "authorized" && calState.token) {
          calState.busy = true;
          const submitBtn = document.getElementById("cal-submit-btn");
          if (submitBtn) submitBtn.disabled = true;
          let savedOk = false;
          try {
            calState.events = await CalendarStore.saveRemoteEvent(calState.token, item);
            calState.editingId = "";
            calState.draft = null;
            calState.formPresenters = [];
            calState.lastSyncedAt = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
            const parts = dateVal.split("-");
            if (parts.length === 3) {
              calState.viewYear = Number(parts[0]) || calState.viewYear;
              calState.viewMonth = (Number(parts[1]) || 1) - 1;
              calState.selectedDate = dateVal;
            }
            savedOk = true;
            calState.mobilePanel = "";
            setStatus(
              isEdit ? `'${titleVal}' 일정이 수정되었습니다.` : `'${titleVal}' 일정이 공유 DB에 저장되었습니다.`,
              "ok"
            );
          } catch (err) {
            calState.formPresenters = presentersVal;
            calState.draft = {
              editingId: calState.editingId || "",
              date: dateVal,
              endDate: normalizedEndDate,
              category: item.category,
              time: timeVal,
              title: titleVal,
              location: locVal,
              presenters: presentersVal
            };
            setStatus(`일정 저장 실패: ${err.message}`, "err");
          } finally {
            calState.busy = false;
          }
          renderCalendar(savedOk);
          return;
        }

        calState.events = CalendarStore.upsertLocal(item);
        calState.mobilePanel = "";
        calState.editingId = "";
        calState.draft = null;
        calState.formPresenters = [];
        const parts = dateVal.split("-");
        if (parts.length === 3) {
          calState.viewYear = Number(parts[0]) || calState.viewYear;
          calState.viewMonth = (Number(parts[1]) || 1) - 1;
          calState.selectedDate = dateVal;
        }
        setStatus(isEdit ? `'${titleVal}' 일정이 수정되었습니다.` : `'${titleVal}' 일정이 추가되었습니다.`, "ok");
        renderCalendar(true);
      });
    }
  }

  function captureFormDraft() {
    if (!activeRoot) return;
    const form = activeRoot.querySelector("#cal-add-form");
    if (!form) return;
    const dateEl = form.querySelector("#cal-in-date");
    const endDateEl = form.querySelector("#cal-in-end-date");
    const catEl = form.querySelector("#cal-in-cat");
    const timeEl = form.querySelector("#cal-in-time");
    const titleEl = form.querySelector("#cal-in-title");
    const locEl = form.querySelector("#cal-in-loc");
    const date = dateEl ? dateEl.value : calState.selectedDate;
    const endDate = endDateEl ? endDateEl.value : "";
    const category = catEl ? catEl.value : "meeting";
    const time = timeEl ? timeEl.value : "";
    const title = titleEl ? titleEl.value : "";
    const location = locEl ? locEl.value : "";
    const presenters = normalizePresenters(calState.formPresenters);
    const isDefaultMeetingTitle = category === "meeting" && title.trim() === DEFAULT_MEETING_TITLE;
    const hasCustomTitle = Boolean(title.trim()) && !isDefaultMeetingTitle;
    const hasTyped = Boolean(
      calState.editingId ||
        endDate.trim() ||
        time.trim() ||
        hasCustomTitle ||
        location.trim() ||
        presenters.length > 0 ||
        date !== calState.selectedDate ||
        category !== "meeting" ||
        (document.activeElement && form.contains(document.activeElement))
    );
    if (hasTyped) {
      calState.draft = { editingId: calState.editingId || "", date, endDate, category, time, title, location, presenters };
    } else {
      calState.draft = null;
    }
  }

  function hasUnsavedFormInput() {
    if (calState.editingId) return true;
    if (activeRoot) {
      const form = activeRoot.querySelector("#cal-add-form");
      if (form) {
        if (document.activeElement && form.contains(document.activeElement)) return true;
        const catEl = form.querySelector("#cal-in-cat");
        const timeEl = form.querySelector("#cal-in-time");
        const titleEl = form.querySelector("#cal-in-title");
        const locEl = form.querySelector("#cal-in-loc");
        const catVal = catEl ? catEl.value : "meeting";
        const titleVal = titleEl ? titleEl.value.trim() : "";
        const hasCustomTitle = Boolean(titleVal) && !(catVal === "meeting" && titleVal === DEFAULT_MEETING_TITLE);
        if (
          (timeEl && timeEl.value.trim()) ||
          hasCustomTitle ||
          (locEl && locEl.value.trim())
        ) {
          return true;
        }
      }
    }
    const draftHasCustomTitle = Boolean(
      calState.draft &&
        calState.draft.title &&
        calState.draft.title.trim() &&
        !(calState.draft.category === "meeting" && calState.draft.title.trim() === DEFAULT_MEETING_TITLE)
    );
    return Boolean(
      (calState.formPresenters && calState.formPresenters.length > 0) ||
        (calState.draft &&
          (calState.draft.time.trim() ||
            draftHasCustomTitle ||
            calState.draft.location.trim() ||
            (Array.isArray(calState.draft.presenters) && calState.draft.presenters.length > 0)))
    );
  }

  function renderCalendar(skipDraftCapture) {
    if (!activeRoot) return;
    const pwaWasOpen = Boolean(activeRoot.querySelector("#cal-pwa-details[open]"));
    if (!skipDraftCapture) {
      captureFormDraft();
    }
    const inWorkspace = calState.stage === "authorized" || calState.stage === "local_preview";
    if (!inWorkspace) calState.mobilePanel = "";
    const settlePanel = window.DILabUtil.syncHubPanel(activeRoot, calState.mobilePanel, requestCloseMobilePanel);
    if (inWorkspace) {
      activeRoot.innerHTML = renderWorkspaceHtml();
    } else {
      activeRoot.innerHTML = renderGateHtml();
    }
    if (pwaWasOpen) {
      const detailsEl = activeRoot.querySelector("#cal-pwa-details");
      if (detailsEl) detailsEl.open = true;
    }
    bindEvents();
    settlePanel();
  }

  window.__resetDILabCalendarAuth = function resetDILabCalendarAuth() {
    calState.stage = "logged_out";
    calState.token = "";
    calState.user = null;
    calState.editingId = "";
    calState.draft = null;
    calState.formPresenters = [];
    calState.lastSyncedAt = "";
    calState.notifications = [];
    saveCachedNotifications([]);
    calState.events = [];
    try {
      localStorage.removeItem(REMOTE_CACHE_KEY);
      sessionStorage.removeItem(REMOTE_CACHE_KEY);
    } catch (_) {}
    calState.push = {
      checked: false,
      busy: false,
      subscribed: false,
      endpoint: "",
      notifyEve: true,
      notifyMorning: true,
      deviceCount: 0,
      error: ""
    };
    setStatus("", "info");
  };

  let visibilityHooked = false;
  window.initDILabCalendar = function initDILabCalendar(rootEl) {
    activeRoot = rootEl;
    resumeMobileForm(isPhoneView());
    bindGlobalOAuthMessageOnce();
    if (!visibilityHooked) {
      visibilityHooked = true;
      window.DILabUtil.onPhoneHubChange((isPhone) => {
        if (!activeRoot || !activeRoot.isConnected) return;
        captureFormDraft();
        resumeMobileForm(isPhone);
        renderCalendar(true);
      });
      document.addEventListener("visibilitychange", () => {
        if (
          document.visibilityState === "visible" &&
          calState.stage === "authorized" &&
          activeRoot &&
          document.body.contains(activeRoot) &&
          !calState.syncing &&
          !hasUnsavedFormInput()
        ) {
          syncFromRemote(false);
        }
      });
    }

    if (calState.stage === "logged_out") {
      const startAutoLogin = (tok, cachedMember) => {
        if (!tok) return false;
        if (cachedMember && cachedMember.login) {
          calState.token = tok;
          calState.user = cachedMember;
          calState.stage = "authorized";
          calState.events = CalendarStore.loadRemoteCache();
          calState.notifications = readCachedNotifications();
          renderCalendar(true);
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
        calState.stage = "local_preview";
        calState.editingId = "";
        calState.events = CalendarStore.loadLocal();
        renderCalendar();
        return;
      }
      if (window.DILabAuth && typeof window.DILabAuth.restoreSessionAsync === "function") {
        window.DILabAuth.restoreSessionAsync().then((restored) => {
          if (
            restored &&
            restored.hubToken &&
            calState.stage === "logged_out" &&
            activeRoot &&
            document.body.contains(activeRoot)
          ) {
            startAutoLogin(restored.hubToken, restored.member || readCachedMember());
          }
        });
      }
    }
    renderCalendar();
  };

  window.DILabCalendarConfig = {
    CATEGORIES: CALENDAR_CATEGORIES,
    Store: CalendarStore
  };
})();
