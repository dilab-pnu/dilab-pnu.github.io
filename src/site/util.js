// Shared DOM, loader, sanitization, likes, scholar metrics, citation-matching, and lightbox utilities.

import {
  ASSET_VER,
  SCHOLAR_METRICS_CACHE_KEY,
  SCHOLAR_METRICS_CACHE_TTL_MS,
  getSiteConfig,
  getLabData,
  state,
  runtime
} from "./state.js";

const scriptPromiseCache = {};
export function loadScriptOnce(src) {
  if (scriptPromiseCache[src]) return scriptPromiseCache[src];
  scriptPromiseCache[src] = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      delete scriptPromiseCache[src];
      reject(new Error("Failed to load script: " + src));
    };
    document.head.appendChild(s);
  });
  return scriptPromiseCache[src];
}

const stylePromiseCache = {};
export const loadedStyles = new Set();
export function loadStyleOnce(href) {
  if (loadedStyles.has(href)) return Promise.resolve();
  if (stylePromiseCache[href]) return stylePromiseCache[href];
  stylePromiseCache[href] = new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = () => {
      loadedStyles.add(href);
      resolve();
    };
    link.onerror = () => {
      delete stylePromiseCache[href];
      link.remove();
      reject(new Error("Failed to load stylesheet: " + href));
    };
    document.head.appendChild(link);
  });
  return stylePromiseCache[href];
}

export function hasMembersHubBottomNav() {
  try {
    if (window.DILabAuth && typeof window.DILabAuth.getHubToken === "function" && window.DILabAuth.getHubToken()) {
      return true;
    }
    if (window.sessionStorage.getItem("dilab_hub_local_preview") === "1") return true;
    const isStandalone =
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
    if (isStandalone) return true;
  } catch (_) {}
  return false;
}

export function getRouteStyles(route) {
  if (route === "calendar" || route === "board") {
    return [`css/hub.css?v=${ASSET_VER}`];
  }
  if (route === "admin") {
    return [`css/admin.css?v=${ASSET_VER}`];
  }
  if (route === "playground") {
    return hasMembersHubBottomNav()
      ? [`css/playground.css?v=${ASSET_VER}`, `css/hub.css?v=${ASSET_VER}`]
      : [`css/playground.css?v=${ASSET_VER}`];
  }
  return [];
}

export function isGameLiked(id) {
  try {
    return window.localStorage.getItem(`dilab_liked_${id}`) === "1";
  } catch (_) {
    return false;
  }
}

export function setGameLiked(id, liked) {
  try {
    if (liked) window.localStorage.setItem(`dilab_liked_${id}`, "1");
    else window.localStorage.removeItem(`dilab_liked_${id}`);
  } catch (_) {}
}

export function renderLikeButtonHtml(gameId) {
  const liked = isGameLiked(gameId);
  const count = typeof state.pgLikes[gameId] === "number" ? state.pgLikes[gameId] : 0;
  const label = state.lang === "ko" ? "좋아요" : "Like";
  const likeHtml = `<button type="button" class="pg-like-btn ${liked ? "liked" : ""}" data-like-game="${escapeHtml(gameId)}" aria-pressed="${liked}" aria-label="${label}" title="${label}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7-4.55-9.2-8.45C1.2 9.2 2.4 5.5 6 4.7c2.2-.48 4.45.45 6 2.3 1.55-1.85 3.8-2.78 6-2.3 3.6.8 4.8 4.5 3.2 7.35C19 15.95 12 20.5 12 20.5z" stroke-linejoin="round"/></svg>
    <span class="pg-like-label">${likeLabelText(liked)}</span>
    <span class="pg-like-count">${count}</span>
  </button>`;
  if (gameId === "proctor_race") {
    setTimeout(refreshRaceLiveOnlineCount, 60);
    const raceLiveLabel = typeof raceOnlineCount === "number"
      ? (state.lang === "ko" ? `${raceOnlineCount}명 온라인` : `${raceOnlineCount} Online`)
      : (state.lang === "ko" ? "접속 확인 중..." : "Checking...");
    return `<span class="pg-title-meta-actions" style="display:inline-flex;align-items:center;gap:8px;flex-shrink:0;margin-left:auto;"><span class="yhih-live-online-pill" style="display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.35);color:#047857;"><span style="width:7px;height:7px;border-radius:50%;background:#10b981;display:inline-block;"></span><span class="race-live-online-text">${raceLiveLabel}</span></span>${likeHtml}</span>`;
  }
  if (gameId !== "your_home_is_here") return likeHtml;
  setTimeout(refreshYhihLiveOnlineCount, 60);
  const liveLabel = typeof yhihOnlineCount === "number"
    ? (state.lang === "ko" ? `${yhihOnlineCount}명 온라인` : `${yhihOnlineCount} Online`)
    : (state.lang === "ko" ? "접속 확인 중..." : "Checking...");
  return `<span class="pg-title-meta-actions" style="display:inline-flex;align-items:center;gap:8px;flex-shrink:0;margin-left:auto;"><span class="yhih-live-online-pill" style="display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.35);color:#047857;"><span style="width:7px;height:7px;border-radius:50%;background:#10b981;display:inline-block;"></span><span class="yhih-live-online-text">${liveLabel}</span></span>${likeHtml}</span>`;
}

let raceOnlineCount = null;
let raceOnlineLastFetch = 0;
export async function refreshRaceLiveOnlineCount() {
  if (typeof document === "undefined") return;
  const els = document.querySelectorAll(".race-live-online-text");
  if (!els.length) return;
  const now = Date.now();
  if (raceOnlineCount !== null && now - raceOnlineLastFetch < 12000) {
    els.forEach((el) => {
      el.textContent = state.lang === "ko" ? `${raceOnlineCount}명 온라인` : `${raceOnlineCount} Online`;
    });
    return;
  }
  raceOnlineLastFetch = now;
  try {
    if (!getSiteConfig().YHIH_API_ORIGIN) throw new Error("No YHIH origin");
    const res = await fetch(`${getSiteConfig().YHIH_API_ORIGIN}/api/race-status?room=lab1`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const n = data && typeof data.online === "number" ? data.online : 0;
    raceOnlineCount = n;
    document.querySelectorAll(".race-live-online-text").forEach((el) => {
      el.textContent = state.lang === "ko" ? `${n}명 온라인` : `${n} Online`;
    });
  } catch (_) {
    if (raceOnlineCount === null) raceOnlineCount = 0;
    document.querySelectorAll(".race-live-online-text").forEach((el) => {
      el.textContent = state.lang === "ko" ? `${raceOnlineCount}명 온라인` : `${raceOnlineCount} Online`;
    });
  }
}

let yhihOnlineCount = null;
let yhihOnlineLastFetch = 0;
export async function refreshYhihLiveOnlineCount() {
  if (typeof document === "undefined") return;
  const els = document.querySelectorAll(".yhih-live-online-text");
  if (!els.length) return;
  const now = Date.now();
  if (yhihOnlineCount !== null && now - yhihOnlineLastFetch < 12000) {
    els.forEach((el) => {
      el.textContent = state.lang === "ko" ? `${yhihOnlineCount}명 온라인` : `${yhihOnlineCount} Online`;
    });
    return;
  }
  yhihOnlineLastFetch = now;
  try {
    if (!getSiteConfig().YHIH_API_ORIGIN) throw new Error("No YHIH origin");
    const res = await fetch(`${getSiteConfig().YHIH_API_ORIGIN}/api/state`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const n = data && data.players && typeof data.players === "object" ? Object.keys(data.players).length : 0;
    yhihOnlineCount = n;
    document.querySelectorAll(".yhih-live-online-text").forEach((el) => {
      el.textContent = state.lang === "ko" ? `${n}명 온라인` : `${n} Online`;
    });
  } catch (_) {
    if (yhihOnlineCount === null) yhihOnlineCount = 0;
    document.querySelectorAll(".yhih-live-online-text").forEach((el) => {
      el.textContent = state.lang === "ko" ? `${yhihOnlineCount}명 온라인` : `${yhihOnlineCount} Online`;
    });
  }
}

// Visible pill text: "Like" until pressed, "Liked" after; Korean always reads "좋아요".
export function likeLabelText(liked) {
  if (state.lang === "ko") return "좋아요";
  return liked ? "Liked" : "Like";
}

export function syncGameLikeButtons(gameId) {
  const liked = isGameLiked(gameId);
  const count = typeof state.pgLikes[gameId] === "number" ? state.pgLikes[gameId] : 0;
  document.querySelectorAll(`[data-like-game="${gameId}"]`).forEach((btn) => {
    btn.classList.toggle("liked", liked);
    btn.setAttribute("aria-pressed", String(liked));
    const labelEl = btn.querySelector(".pg-like-label");
    if (labelEl) labelEl.textContent = likeLabelText(liked);
    const cntEl = btn.querySelector(".pg-like-count");
    if (cntEl) cntEl.textContent = String(count);
  });
}

const likeSeqByGame = {};
const likeInFlightByGame = {};

export async function fetchGameLikes(gameId) {
  if (!getSiteConfig().LIKES_API) return;
  const seqAtReq = likeSeqByGame[gameId] || 0;
  try {
    const res = await fetch(`${getSiteConfig().LIKES_API}?id=${encodeURIComponent(gameId)}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if ((likeSeqByGame[gameId] || 0) !== seqAtReq) return;
    if (typeof data.count === "number") {
      state.pgLikes[gameId] = Math.max(0, data.count);
      syncGameLikeButtons(gameId);
    }
  } catch (_) {}
}

export async function toggleGameLike(gameId) {
  if (!getSiteConfig().LIKES_API || likeInFlightByGame[gameId]) return;
  likeInFlightByGame[gameId] = true;
  const seq = (likeSeqByGame[gameId] || 0) + 1;
  likeSeqByGame[gameId] = seq;

  const wasLiked = isGameLiked(gameId);
  const nextLiked = !wasLiked;
  const prevCount = typeof state.pgLikes[gameId] === "number" ? state.pgLikes[gameId] : 0;
  setGameLiked(gameId, nextLiked);
  state.pgLikes[gameId] = Math.max(0, prevCount + (nextLiked ? 1 : -1));
  syncGameLikeButtons(gameId);

  try {
    const res = await fetch(getSiteConfig().LIKES_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: gameId, delta: nextLiked ? 1 : -1 })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if ((likeSeqByGame[gameId] || 0) === seq && typeof data.count === "number") {
      state.pgLikes[gameId] = Math.max(0, data.count);
      syncGameLikeButtons(gameId);
    }
  } catch (_) {
    // Revert optimistic state when network request fails
    setGameLiked(gameId, wasLiked);
    state.pgLikes[gameId] = prevCount;
    syncGameLikeButtons(gameId);
  } finally {
    likeInFlightByGame[gameId] = false;
  }
}

export function applyScholarMetricsDom() {
  document.querySelectorAll('[data-metric="citations"]').forEach((el) => {
    el.textContent = `${state.scholarMetrics.citations.toLocaleString()}+`;
  });
  document.querySelectorAll('[data-metric="hindex"]').forEach((el) => {
    el.textContent = String(state.scholarMetrics.hIndex);
  });
}

export async function fetchScholarMetrics() {
  try {
    const raw = window.localStorage.getItem(SCHOLAR_METRICS_CACHE_KEY);
    if (raw) {
      const cached = JSON.parse(raw);
      if (cached && Date.now() - (cached.ts || 0) < SCHOLAR_METRICS_CACHE_TTL_MS) {
        if (typeof cached.citations === "number" && Number.isFinite(cached.citations) && cached.citations > 0) {
          state.scholarMetrics.citations = Math.max(state.scholarMetrics.citations, cached.citations);
        }
        if (typeof cached.hIndex === "number" && Number.isFinite(cached.hIndex) && cached.hIndex > 0) {
          state.scholarMetrics.hIndex = Math.max(state.scholarMetrics.hIndex, cached.hIndex);
        }
        applyScholarMetricsDom();
        return;
      }
    }
  } catch (_) {}

  try {
    const res = await fetch(
      "https://api.openalex.org/authors/A5019907897?select=cited_by_count,summary_stats&mailto=j.kang@pusan.ac.kr",
      { cache: "default" }
    );
    if (!res.ok) return;
    const data = await res.json();
    if (typeof data.cited_by_count === "number" && Number.isFinite(data.cited_by_count) && data.cited_by_count > 0) {
      state.scholarMetrics.citations = Math.max(state.scholarMetrics.citations, data.cited_by_count);
    }
    if (data.summary_stats && typeof data.summary_stats.h_index === "number" && Number.isFinite(data.summary_stats.h_index) && data.summary_stats.h_index > 0) {
      state.scholarMetrics.hIndex = Math.max(state.scholarMetrics.hIndex, data.summary_stats.h_index);
    }
    try {
      window.localStorage.setItem(
        SCHOLAR_METRICS_CACHE_KEY,
        JSON.stringify({
          ts: Date.now(),
          citations: state.scholarMetrics.citations,
          hIndex: state.scholarMetrics.hIndex
        })
      );
    } catch (_) {}
    applyScholarMetricsDom();
  } catch (_) {}
}

export function getLabAuthorHighlightRegex() {
  const names = new Set([
    "Un Hwan Lee",
    "Gaheun Shin",
    "Hyeonji Shin",
    "Hyeon Ji Shin",
    "Mu Geun Son",
    "Soyun Lee",
    "Seongho Lee",
    "Bokyeong Kim",
    "Huiyeol Lee",
    "Sohyun Suk",
    "Sohyun Seok",
    "Hyeok Jin Seo",
    "Chaeyun Jin",
    "Min Kyung Kim",
    "Yeongsik Hwa",
    "Seonhye Park",
    "Yewon Yang"
  ]);
  const addName = (raw) => {
    const clean = String(raw || "").replace(/\s*\([^)]*\)/g, "").trim();
    if (clean && !/^Joonhee Kang$/i.test(clean)) names.add(clean);
  };
  const d = getLabData();
  const groups = Array.isArray(d.memberGroups) ? d.memberGroups : [];
  for (const g of groups) {
    for (const m of (g && Array.isArray(g.members) ? g.members : [])) {
      addName(m && m.name);
      if (m && Array.isArray(m.aliases)) m.aliases.forEach(addName);
    }
  }
  const alumni = Array.isArray(d.alumni) ? d.alumni : [];
  for (const a of alumni) {
    addName(a && a.name);
    if (a && Array.isArray(a.aliases)) a.aliases.forEach(addName);
  }
  const escaped = Array.from(names)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`\\b(${escaped.join("|")})(?:[*†]*)`, "g");
}

export function formatAuthorsHtml(authorsStr) {
  let html = escapeHtml(authorsStr);
  html = html.replace(/\bJoonhee Kang[*†]*/g, (m) => `<span class="pub-author-pi">${m}</span>`);
  html = html.replace(getLabAuthorHighlightRegex(), (m) => `<span class="pub-author-member">${m}</span>`);
  return html;
}

export function initScrollReveals() {
  if (runtime.revealObserver) {
    runtime.revealObserver.disconnect();
    runtime.revealObserver = null;
  }
  const els = Array.from(document.querySelectorAll(".reveal-on-scroll"));
  if (els.length === 0) return;
  if (typeof IntersectionObserver !== "function") {
    els.forEach((el) => el.classList.add("revealed"));
    return;
  }
  runtime.revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && runtime.revealObserver) {
          entry.target.classList.add("revealed");
          runtime.revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
  );
  els.forEach((el) => runtime.revealObserver.observe(el));
}

export const JOURNAL_IMPACT_MAP = [
  ["energy & environmental science", "IF 31.4 · Q1"],
  ["advanced materials", "IF 26.8 · Q1"],
  ["advanced energy materials", "IF 26.0 · Q1"],
  ["applied catalysis b", "IF 21.1 · Q1"],
  ["advanced functional materials", "IF 19.0 · Q1"],
  ["acs energy letters", "IF 18.2 · Q1"],
  ["nature communications", "IF 15.7 · Q1"],
  ["journal of the american chemical society", "IF 15.7 · Q1"],
  ["advanced science", "IF 14.1 · Q1"],
  ["small structures", "IF 13.9 · Q1"],
  ["chemical engineering journal", "IF 13.2 · Q1"],
  ["small", "IF 12.1 · Q1"],
  ["acs materials letters", "IF 8.7 · Q1"],
  ["biosensors and bioelectronics", "IF 10.5 · Q1"],
  ["journal of materials chemistry a", "IF 9.5 · Q1"],
  ["journal of energy chemistry", "IF 14.9 · Q1"],
  ["acs sensors", "IF 8.3 · Q1"],
  ["chemistry of materials", "IF 7.0 · Q1"]
];

export function getJournalImpactBadge(journalStr) {
  const low = String(journalStr || "").toLowerCase();
  for (let i = 0; i < JOURNAL_IMPACT_MAP.length; i++) {
    if (low.includes(JOURNAL_IMPACT_MAP[i][0])) {
      return `<span class="pub-if-badge">${JOURNAL_IMPACT_MAP[i][1]}</span>`;
    }
  }
  return "";
}

export function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function getMemberNamesList(memberObj) {
  if (!memberObj) return [];
  const base = [memberObj.nameEn || memberObj.name || ""];
  if (Array.isArray(memberObj.aliases)) base.push(...memberObj.aliases);
  return Array.from(
    new Set(
      base
        .map((s) => String(s).replace(/\s*\(.*?\)/g, "").trim())
        .filter(Boolean)
    )
  );
}

export function getMemberPublications(memberObj) {
  const names = getMemberNamesList(memberObj);
  if (!names.length) return [];
  const re = new RegExp(`\\b(${names.map(escapeRegExp).join("|")})(?:[*†]*)`, "i");
  return (getLabData().publications || []).filter((p) => re.test(p.authors || ""));
}

export function detectAuthorRole(authorsStr, memberObj, ko) {
  const names = getMemberNamesList(memberObj);
  const parts = String(authorsStr || "").split(",").map((s) => s.trim());
  const re = new RegExp(`\\b(${names.map(escapeRegExp).join("|")})([*†]*)`, "i");
  for (let i = 0; i < parts.length; i++) {
    const m = parts[i].match(re);
    if (m) {
      const marks = m[2] || "";
      if (marks.includes("*")) return ko ? "교신저자" : "Corresponding";
      if (i === 0 || marks.includes("†")) return ko ? "제1저자 / 공동1저자" : "First / Co-First";
      return ko ? "공저자" : "Co-Author";
    }
  }
  return ko ? "공저자" : "Co-Author";
}

export function getMemberAwards(memberObj) {
  if (!memberObj) return [];
  const koKey = String(memberObj.nameKo || "").replace(/\s*\(.*?\)/g, "").trim();
  const enNames = getMemberNamesList(memberObj).map((n) => n.toLowerCase());
  const matched = [];
  (getLabData().news || []).forEach((n) => {
    const recs = Array.isArray(n.recipients) ? n.recipients : [];
    const recMatch = koKey && recs.some((r) => String(r).trim() === koKey);
    const text = `${n.title || ""} ${n.desc || ""}`.toLowerCase();
    const textMatch =
      (koKey && text.includes(koKey.toLowerCase()) && (n.category === "award" || text.includes("장학") || text.includes("장려금"))) ||
      enNames.some((en) => en.length > 4 && text.includes(en) && n.category === "award");
    if (recMatch || textMatch) {
      matched.push({
        title: n.title,
        titleEn: n.titleEn || n.title,
        agency: n.agency,
        agencyEn: n.agencyEn || n.agency,
        date: n.date,
        category: n.category,
        desc: n.desc,
        descEn: n.descEn || n.desc,
        images: n.images || [],
        links: n.links || []
      });
    }
  });
  if (Array.isArray(memberObj.awards)) {
    memberObj.awards.forEach((a) => matched.push(a));
  }
  return matched;
}

export function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeUrl(u) {
  const s = String(u || "").trim();
  if (!s) return "#";
  if (/^(https?:\/\/|mailto:|#)/i.test(s)) return s;
  if (/^(assets\/|\.?\/)/i.test(s) && !s.startsWith("//")) return s;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s)) return s;
  return "#";
}

// Full-screen phone panels of the Members Hub (event form, menu, board compose). Each open panel owns one
// history entry, so the phone's Back button/gesture closes the panel instead of leaving the app.
let hubPanelOnBack = null;
let hubPanelId = ""; // unique per entry: a leftover entry (reload, link out of a panel) must not pass for the open one
let hubPanelHash = "";
let hubPanelScroll = 0;
let hubPanelRestore = false;

function isPhoneHub() {
  return Boolean(window.matchMedia && window.matchMedia("(max-width: 768px)").matches);
}

function onHubPanelEntry() {
  return Boolean(window.history.state && window.history.state.hubPanel === hubPanelId);
}

function pushHubPanelEntry() {
  hubPanelId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  window.history.pushState({ hubPanel: hubPanelId }, "");
}

// Call before re-rendering rootEl; run the returned function right after the new markup is in place.
function syncHubPanel(rootEl, panel, onBack) {
  rootEl.dataset.panel = panel || "";
  const open = Boolean(panel) && isPhoneHub();
  let scrollTo = -1;
  if (open && !hubPanelOnBack) {
    hubPanelScroll = window.scrollY;
    hubPanelHash = window.location.hash;
    pushHubPanelEntry();
    scrollTo = 0;
  } else if (!open && (hubPanelOnBack || hubPanelRestore)) {
    scrollTo = hubPanelScroll;
    if (hubPanelOnBack && onHubPanelEntry()) window.history.back();
  }
  hubPanelRestore = false;
  hubPanelOnBack = open ? onBack : null;
  return () => {
    if (scrollTo >= 0) window.scrollTo({ top: scrollTo, behavior: "instant" });
  };
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("popstate", () => {
    const onBack = hubPanelOnBack;
    if (!onBack || onHubPanelEntry()) return;
    hubPanelOnBack = null;
    if (window.location.hash !== hubPanelHash) return;
    hubPanelRestore = true;
    if (onBack() === false) {
      hubPanelRestore = false;
      pushHubPanelEntry();
      hubPanelOnBack = onBack;
    }
  });
}

// Panels are full-screen only on phones, so crossing the breakpoint (rotation, resize) needs a re-render.
function onPhoneHubChange(fn) {
  const mq = window.matchMedia && window.matchMedia("(max-width: 768px)");
  if (mq && mq.addEventListener) mq.addEventListener("change", (e) => fn(e.matches));
}

export const DILabUtil = {
  onPhoneHubChange,
  isPhoneHub,
  syncHubPanel,
  esc: escapeHtml,
  escapeHtml,
  safeUrl,
  getOAuthRelayUrl() {
    if (window.DILAB_CONFIG && window.DILAB_CONFIG.oauthApiOrigin) {
      return String(window.DILAB_CONFIG.oauthApiOrigin).replace(/\/+$/, "");
    }
    return "";
  },
  readCachedNotifications() {
    try {
      const raw = window.localStorage.getItem("dilab_board_notifications_v1");
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  },
  saveCachedNotifications(list) {
    try {
      window.localStorage.setItem("dilab_board_notifications_v1", JSON.stringify(Array.isArray(list) ? list : []));
    } catch (_) {}
  },
  renderHubTabsHtml(activeTab, unreadCount, isWorkspace) {
    const badgeHtml =
      unreadCount > 0
        ? `<span class="members-hub-badge" title="읽지 않은 건의사항 알림 ${unreadCount}건">${unreadCount}</span>`
        : "";
    return `
      <div class="members-hub-tabs ${isWorkspace ? "in-workspace" : ""}" role="tablist" aria-label="DI Lab Members Workspace">
        <a href="#calendar" class="members-hub-tab ${activeTab === "calendar" ? "active" : ""}" role="tab" aria-selected="${activeTab === "calendar" ? "true" : "false"}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          <span>연구실 캘린더</span>
          <span class="members-hub-tab-en">Schedule</span>
        </a>
        <a href="#board" class="members-hub-tab ${activeTab === "board" ? "active" : ""}" role="tab" aria-selected="${activeTab === "board" ? "true" : "false"}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
            <line x1="8" y1="9" x2="16" y2="9"></line>
            <line x1="8" y1="13" x2="13" y2="13"></line>
          </svg>
          <span>건의 게시판</span>
          <span class="members-hub-tab-en">Suggestions</span>
          ${badgeHtml}
        </a>
      </div>
    `;
  }
};

export function resolveAsset(src) {
  const raw = window.__dilabResolveAsset ? window.__dilabResolveAsset(src) : src;
  return safeUrl(raw);
}

let lbGallery = [];
let lbIndex = 0;

export function activateInlineVideos(root = document) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  root.querySelectorAll("video[autoplay]").forEach((v) => {
    v.muted = true;
    v.defaultMuted = true;
    v.loop = true;
    v.playsInline = true;
    const p = v.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  });
}

export function renderLightboxItem() {
  const item = lbGallery[lbIndex];
  if (!item) return;
  const lbImg = document.getElementById("lightbox-img");
  const lbVideo = document.getElementById("lightbox-video");
  if (item.video && lbVideo) {
    if (lbImg) {
      lbImg.style.display = "none";
      lbImg.removeAttribute("src");
    }
    lbVideo.style.display = "block";
    lbVideo.src = resolveAsset(item.video);
    if (item.src) lbVideo.poster = resolveAsset(item.src);
    lbVideo.muted = true;
    lbVideo.defaultMuted = true;
    lbVideo.loop = true;
    lbVideo.playsInline = true;
    const p = lbVideo.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  } else {
    if (lbVideo) {
      lbVideo.pause();
      lbVideo.removeAttribute("src");
      lbVideo.removeAttribute("poster");
      lbVideo.style.display = "none";
    }
    if (lbImg) {
      lbImg.style.display = "block";
      lbImg.src = resolveAsset(item.src);
    }
  }
  document.getElementById("lightbox-title").textContent = item.title || "";
  document.getElementById("lightbox-date").textContent = item.date || "";
  const prevBtn = document.getElementById("lightbox-prev");
  const nextBtn = document.getElementById("lightbox-next");
  const counter = document.getElementById("lightbox-counter");
  const multi = lbGallery.length > 1;
  if (prevBtn) prevBtn.style.display = multi ? "" : "none";
  if (nextBtn) nextBtn.style.display = multi ? "" : "none";
  if (counter) counter.textContent = multi ? `${lbIndex + 1} / ${lbGallery.length}` : "";
}

export function openLightbox(src, title, date, gallery, startIdx) {
  const lb = document.getElementById("lightbox");
  if (!lb.classList.contains("open")) {
    runtime.lastFocusedBeforeModal = document.activeElement;
  }
  lbGallery = Array.isArray(gallery) && gallery.length > 0 ? gallery : [{ src, title, date }];
  lbIndex = Math.max(0, Math.min(lbGallery.length - 1, startIdx || 0));
  renderLightboxItem();
  lb.classList.add("open");
  lb.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  const closeBtn = document.getElementById("lightbox-close");
  if (closeBtn) closeBtn.focus();
}

export function stepLightbox(delta) {
  if (lbGallery.length <= 1) return;
  lbIndex = (lbIndex + delta + lbGallery.length) % lbGallery.length;
  renderLightboxItem();
}

export function closeLightbox() {
  const lb = document.getElementById("lightbox");
  if (!lb || !lb.classList.contains("open")) return;
  lb.classList.remove("open");
  lb.setAttribute("aria-hidden", "true");
  const lbImg = document.getElementById("lightbox-img");
  if (lbImg) {
    lbImg.removeAttribute("src");
    lbImg.style.display = "block";
  }
  const lbVideo = document.getElementById("lightbox-video");
  if (lbVideo) {
    lbVideo.pause();
    lbVideo.removeAttribute("src");
    lbVideo.removeAttribute("poster");
    lbVideo.style.display = "none";
  }
  lbGallery = [];
  if (!document.getElementById("member-dossier-modal")?.classList.contains("open")) {
    document.body.style.overflow = "";
  }
  if (runtime.lastFocusedBeforeModal && typeof runtime.lastFocusedBeforeModal.focus === "function") {
    runtime.lastFocusedBeforeModal.focus();
    runtime.lastFocusedBeforeModal = null;
  }
}

export function mountDILabUtil() {
  if (typeof window !== "undefined") {
    window.DILabUtil = DILabUtil;
  }
}
