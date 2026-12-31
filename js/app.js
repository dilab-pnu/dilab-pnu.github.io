(function () {
  const D = window.LAB_DATA;
  const main = document.getElementById("app-main");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));
  const navEl = document.getElementById("site-nav");
  const navToggle = document.getElementById("nav-toggle");
  const langBtn = document.getElementById("lang-toggle");
  const headerBrandSlot = document.getElementById("header-brand-mark");
  const footerBrandSlot = document.getElementById("footer-brand-mark");

  const ASSET_VER = "00819084";
  const CFG = window.DILAB_CONFIG || {};
  const OAUTH_API_ORIGIN = String(CFG.oauthApiOrigin || "").replace(/\/+$/, "");
  const YHIH_API_ORIGIN = String(CFG.yhihApiOrigin || "").replace(/\/+$/, "");
  const LIKES_API = OAUTH_API_ORIGIN ? `${OAUTH_API_ORIGIN}/likes` : "";

  window.__dilabDeferredInstallPrompt = window.__dilabDeferredInstallPrompt || null;
  if (!window.__dilabInstallListenersBound) {
    window.__dilabInstallListenersBound = true;
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      window.__dilabDeferredInstallPrompt = e;
      window.dispatchEvent(new CustomEvent("dilab:pwa-prompt-ready"));
    });
    window.addEventListener("appinstalled", function () {
      window.__dilabDeferredInstallPrompt = null;
      window.dispatchEvent(new CustomEvent("dilab:pwa-installed"));
    });
  }
  const OPENALEX_CACHE_KEY = "dilab_openalex_metrics_v1";
  const OPENALEX_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
  const headerCalLink = document.getElementById("header-cal-link");
  const OFFICIAL_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <path d="M22 24 H44 C64 24 78 39 78 60 C78 81 64 96 44 96 H22 V24 Z" fill="#0f2537"/>
    <rect x="86" y="24" width="14" height="72" rx="7" fill="#005bac"/>
  </svg>`;
  const OFFICIAL_LOGO_DARK_BG_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <path d="M22 24 H44 C64 24 78 39 78 60 C78 81 64 96 44 96 H22 V24 Z" fill="#f8fafc"/>
    <rect x="86" y="24" width="14" height="72" rx="7" fill="#5b9bd5"/>
  </svg>`;

  const scriptPromiseCache = {};
  function loadScriptOnce(src) {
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
  function loadStyleOnce(href) {
    if (stylePromiseCache[href]) return stylePromiseCache[href];
    stylePromiseCache[href] = new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.onload = () => resolve();
      link.onerror = () => {
        delete stylePromiseCache[href];
        reject(new Error("Failed to load stylesheet: " + href));
      };
      document.head.appendChild(link);
    });
    return stylePromiseCache[href];
  }

  let pgCleanupFn = null;
  let orbCleanupFn = null;
  let heroCleanupFn = null;
  let locMapCleanupFn = null;
  let revealObserver = null;
  let activeDossierMemberId = null;
  let lastFocusedBeforeModal = null;
  let asyncMountToken = 0;

  let state = {
    route: "home",
    lang: "en",
    pubYear: "all",
    pubQuery: "",
    newsFilter: "all",
    photoYear: "all",
    heroSpecimen: 0,
    orbSelected: "e9",
    orbFilterShell: "all",
    orbMode: "3d",
    orbPaused: false,
    swTool: "atmos",
    swTab: "gui",
    kdTab: "python",
    pgActiveGame: null,
    pgDrawerOpen: false,
    pgLikes: {},
    scholarMetrics: {
      works: Array.isArray(D.publications) ? D.publications.length : 94,
      citations: 2851,
      hIndex: 30
    },
    pgStation: "kg",
    pgVisitedZones: [],
    pgMuted: false,
    pgCoffeeBoost: false,
    pgKgTopic: "argyrodite",
    pgRobotMode: "vial",
    pgRobotTurbo: false,
    pgAiCell: "ncm811",
    pgLimeSystem: "lhce",
    pgLmoStrain: "0",
    pgDiffusion: true,
    pgSacSite: "con4_strain",
    pgSacSpinAnim: true,
    pgHpcPreset: "vasp_lmo",
    pgSlurmJobs: [
      { id: "84192", name: "dft_lmo_strain", nodes: "cpu-epyc64", state: "RUNNING" },
      { id: "84195", name: "lhce_li_sei_md", nodes: "cpu-epyc64", state: "RUNNING" },
      { id: "84201", name: "dft_con4_spin", nodes: "gpu-v100x2", state: "RUNNING" }
    ]
  };

  let stampToastTimer = null;
  function showStampToast(msg, isComplete) {
    const el = document.getElementById("pg-stamp-toast");
    if (!el || !msg) return;
    el.textContent = msg;
    el.className = `pg-stamp-toast show${isComplete ? " complete" : ""}`;
    if (stampToastTimer) clearTimeout(stampToastTimer);
    stampToastTimer = setTimeout(() => {
      stampToastTimer = null;
      if (el) el.classList.remove("show");
    }, isComplete ? 3600 : 2400);
  }

  function markZoneVisited(id, silent) {
    const RESEARCH_ZONES = ["kg", "robot", "aibat", "lime", "lmo", "sac", "hpc"];
    if (!RESEARCH_ZONES.includes(id)) return false;
    if (!state.pgVisitedZones.includes(id)) {
      state.pgVisitedZones = state.pgVisitedZones.concat(id);
      const ko = state.lang === "ko";
      const n = state.pgVisitedZones.length;
      const pill = document.getElementById("pg-explore-pill");
      if (pill) {
        pill.textContent = ko ? `스탬프 ${n}/7` : `Stamps ${n}/7`;
        pill.classList.toggle("complete", n >= 7);
      }
      const chip = document.querySelector(`[data-pg-tp="${id}"]`);
      if (chip) chip.classList.add("visited");
      if (!silent) {
        const st = PG_STATIONS.find((s) => s.id === id);
        const zoneName = st ? (ko ? st.shortKo : st.shortEn) : id.toUpperCase();
        if (n >= 7) {
          showStampToast(
            ko ? "DI Lab 7/7 스탬프 완주! 설정에서 상공 디오라마 뷰를 즐겨보세요." : "7/7 Lab Stamps Complete! Try Diorama Overview in Settings.",
            true
          );
        } else {
          showStampToast(
            ko ? `스탬프 획득 · ${zoneName} (${n}/7)` : `Stamp Collected · ${zoneName} (${n}/7)`,
            false
          );
        }
      }
      return true;
    }
    return false;
  }

  function isGameLiked(id) {
    try {
      return window.localStorage.getItem(`dilab_liked_${id}`) === "1";
    } catch (_) {
      return false;
    }
  }

  function setGameLiked(id, liked) {
    try {
      if (liked) window.localStorage.setItem(`dilab_liked_${id}`, "1");
      else window.localStorage.removeItem(`dilab_liked_${id}`);
    } catch (_) {}
  }

  function renderLikeButtonHtml(gameId) {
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
  async function refreshRaceLiveOnlineCount() {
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
      if (!YHIH_API_ORIGIN) throw new Error("No YHIH origin");
      const res = await fetch(`${YHIH_API_ORIGIN}/api/race-status?room=lab1`, { cache: "no-store" });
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
  async function refreshYhihLiveOnlineCount() {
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
      if (!YHIH_API_ORIGIN) throw new Error("No YHIH origin");
      const res = await fetch(`${YHIH_API_ORIGIN}/api/state`, { cache: "no-store" });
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
  function likeLabelText(liked) {
    if (state.lang === "ko") return "좋아요";
    return liked ? "Liked" : "Like";
  }

  function syncGameLikeButtons(gameId) {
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

  async function fetchGameLikes(gameId) {
    if (!LIKES_API) return;
    const seqAtReq = likeSeqByGame[gameId] || 0;
    try {
      const res = await fetch(`${LIKES_API}?id=${encodeURIComponent(gameId)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if ((likeSeqByGame[gameId] || 0) !== seqAtReq) return;
      if (typeof data.count === "number") {
        state.pgLikes[gameId] = Math.max(0, data.count);
        syncGameLikeButtons(gameId);
      }
    } catch (_) {}
  }

  async function toggleGameLike(gameId) {
    if (!LIKES_API || likeInFlightByGame[gameId]) return;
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
      const res = await fetch(LIKES_API, {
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

  function applyOpenAlexMetricsDom() {
    document.querySelectorAll('[data-metric="citations"]').forEach((el) => {
      el.textContent = `${state.scholarMetrics.citations.toLocaleString()}+`;
    });
    document.querySelectorAll('[data-metric="hindex"]').forEach((el) => {
      el.textContent = String(state.scholarMetrics.hIndex);
    });
  }

  async function fetchOpenAlexMetrics() {
    try {
      const raw = window.localStorage.getItem(OPENALEX_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached && Date.now() - (cached.ts || 0) < OPENALEX_CACHE_TTL_MS) {
          if (typeof cached.citations === "number" && cached.citations > 0) {
            state.scholarMetrics.citations = cached.citations;
          }
          if (typeof cached.hIndex === "number" && cached.hIndex > 0) {
            state.scholarMetrics.hIndex = cached.hIndex;
          }
          applyOpenAlexMetricsDom();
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
      if (typeof data.cited_by_count === "number" && data.cited_by_count > 0) {
        state.scholarMetrics.citations = data.cited_by_count;
      }
      if (data.summary_stats && typeof data.summary_stats.h_index === "number" && data.summary_stats.h_index > 0) {
        state.scholarMetrics.hIndex = data.summary_stats.h_index;
      }
      try {
        window.localStorage.setItem(
          OPENALEX_CACHE_KEY,
          JSON.stringify({
            ts: Date.now(),
            citations: state.scholarMetrics.citations,
            hIndex: state.scholarMetrics.hIndex
          })
        );
      } catch (_) {}
      applyOpenAlexMetricsDom();
    } catch (_) {}
  }

  function getLabAuthorHighlightRegex() {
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
    const groups = (D && Array.isArray(D.memberGroups)) ? D.memberGroups : [];
    for (const g of groups) {
      for (const m of (g && Array.isArray(g.members) ? g.members : [])) {
        addName(m && m.name);
        if (m && Array.isArray(m.aliases)) m.aliases.forEach(addName);
      }
    }
    const alumni = (D && Array.isArray(D.alumni)) ? D.alumni : [];
    for (const a of alumni) {
      addName(a && a.name);
      if (a && Array.isArray(a.aliases)) a.aliases.forEach(addName);
    }
    const escaped = Array.from(names)
      .sort((a, b) => b.length - a.length)
      .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return new RegExp(`\\b(${escaped.join("|")})(?:[*†]*)`, "g");
  }

  function formatAuthorsHtml(authorsStr) {
    let html = escapeHtml(authorsStr);
    html = html.replace(/\bJoonhee Kang[*†]*/g, (m) => `<span class="pub-author-pi">${m}</span>`);
    html = html.replace(getLabAuthorHighlightRegex(), (m) => `<span class="pub-author-member">${m}</span>`);
    return html;
  }

  function initScrollReveals() {
    if (revealObserver) {
      revealObserver.disconnect();
      revealObserver = null;
    }
    const els = Array.from(document.querySelectorAll(".reveal-on-scroll"));
    if (els.length === 0) return;
    if (typeof IntersectionObserver !== "function") {
      els.forEach((el) => el.classList.add("revealed"));
      return;
    }
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && revealObserver) {
            entry.target.classList.add("revealed");
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
    );
    els.forEach((el) => revealObserver.observe(el));
  }

  const JOURNAL_IMPACT_MAP = [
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

  function getJournalImpactBadge(journalStr) {
    const low = String(journalStr || "").toLowerCase();
    for (let i = 0; i < JOURNAL_IMPACT_MAP.length; i++) {
      if (low.includes(JOURNAL_IMPACT_MAP[i][0])) {
        return `<span class="pub-if-badge">${JOURNAL_IMPACT_MAP[i][1]}</span>`;
      }
    }
    return "";
  }

  function escapeRegExp(str) {
    return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function getMemberNamesList(memberObj) {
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

  function getMemberPublications(memberObj) {
    const names = getMemberNamesList(memberObj);
    if (!names.length) return [];
    const re = new RegExp(`\\b(${names.map(escapeRegExp).join("|")})(?:[*†]*)`, "i");
    return (D.publications || []).filter((p) => re.test(p.authors || ""));
  }

  function detectAuthorRole(authorsStr, memberObj, ko) {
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

  function getMemberAwards(memberObj) {
    if (!memberObj) return [];
    const koKey = String(memberObj.nameKo || "").replace(/\s*\(.*?\)/g, "").trim();
    const enNames = getMemberNamesList(memberObj).map((n) => n.toLowerCase());
    const matched = [];
    (D.news || []).forEach((n) => {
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

  function closeMemberDossier() {
    const modal = document.getElementById("member-dossier-modal");
    if (!modal || !modal.classList.contains("open")) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    activeDossierMemberId = null;
    if (!document.getElementById("lightbox")?.classList.contains("open")) {
      document.body.style.overflow = "";
    }
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus();
      lastFocusedBeforeModal = null;
    }
  }

  function openMemberDossier(memberId) {
    const modal = document.getElementById("member-dossier-modal");
    const body = document.getElementById("member-dossier-body");
    if (!modal || !body) return;
    if (!modal.classList.contains("open")) {
      lastFocusedBeforeModal = document.activeElement;
    }
    activeDossierMemberId = memberId;

    const ko = state.lang === "ko";
    const isPi = memberId === "pi";
    let member = null;
    let groupTitle = "";

    if (isPi) {
      member = D.pi;
      groupTitle = ko ? D.pi.roleKo : D.pi.roleEn;
    } else {
      const mMatch = String(memberId || "").match(/^g(\d+)-m(\d+)$/);
      if (mMatch) {
        const g = D.memberGroups[Number(mMatch[1])];
        if (g && g.members[Number(mMatch[2])]) {
          member = g.members[Number(mMatch[2])];
          groupTitle = ko ? g.titleKo : g.titleEn;
        }
      }
    }
    if (!member) return;

    const dispName = isPi
      ? ko ? member.nameKo : member.nameEn
      : ko ? member.nameKo || member.name : member.name;
    const altName = isPi
      ? ko ? member.nameEn : member.nameKo
      : ko ? member.name : member.nameKo || "";
    const roleText = isPi ? (ko ? member.deptKo : member.deptEn) : (ko ? member.roleKo || member.role : member.role);
    const keywords = ko ? member.keywordsKo || member.keywordsEn || [] : member.keywordsEn || [];
    const career = ko ? member.careerKo || member.careerEn || [] : member.careerEn || [];
    const education = ko ? member.educationKo || member.educationEn || [] : member.educationEn || [];
    const pubs = getMemberPublications(member);
    const awards = getMemberAwards(member);
    const initials = (member.name || member.nameEn || "DI")
      .split(" ")
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

    const avatarHtml = member.photo
      ? `<img class="dossier-photo ${isPi ? "is-pi" : ""}" src="${escapeHtml(resolveAsset(member.photo))}" alt="${escapeHtml(dispName)}">`
      : `<div class="dossier-placeholder">${escapeHtml(initials)}</div>`;

    const pubsToShow = isPi ? pubs.slice(0, 8) : pubs;
    const totalPubDisplay = isPi ? `${state.scholarMetrics.works}+` : String(pubs.length);

    body.innerHTML = `
      <div class="dossier-head">
        <div class="dossier-head-main">
          ${avatarHtml}
          <div class="dossier-head-info">
            <div class="dossier-eyebrow">${escapeHtml(groupTitle)}</div>
            <h2 class="dossier-name">${escapeHtml(dispName)}${altName ? ` <span class="dossier-alt-name">${escapeHtml(altName)}</span>` : ""}</h2>
            <p class="dossier-role">${escapeHtml(roleText)}</p>
            ${
              keywords.length
                ? `<div class="dossier-tags">${keywords.map((k) => `<span class="dossier-tag">${escapeHtml(k)}</span>`).join("")}</div>`
                : ""
            }
            <div class="dossier-stats-bar">
              <span><strong>${totalPubDisplay}</strong> ${ko ? "편의 논문" : "Publications"}</span>
              <span><strong>${awards.length}</strong> ${ko ? "건의 수상 · 장학" : "Honors & Awards"}</span>
              ${isPi ? `<span><strong>${state.scholarMetrics.citations.toLocaleString()}+</strong> ${ko ? "피인용" : "Citations"}</span>` : ""}
              ${isPi ? `<span><strong>h-${state.scholarMetrics.hIndex}</strong></span>` : ""}
            </div>
            ${
              member.email || (member.links && member.links.length)
                ? `<div class="dossier-pi-links">
                    ${member.email ? `<span class="mono">${escapeHtml(member.email)}</span>` : ""}
                    ${(member.links || []).map((l) => `<a href="${escapeHtml(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} &nearr;</a>`).join("")}
                   </div>`
                : ""
            }
          </div>
        </div>
        <button type="button" class="dossier-close" id="dossier-close-btn" aria-label="Close">&times;</button>
      </div>

      <div class="dossier-scroll">
        ${
          career.length || education.length
            ? `<section class="dossier-sec">
                <h3 class="dossier-sec-title">${ko ? "소속 및 학력 · 주요 이력" : "Profile, Affiliation & Education"}</h3>
                <ul class="dossier-bio-list">
                  ${career.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}
                  ${education.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}
                </ul>
              </section>`
            : ""
        }

        <section class="dossier-sec">
          <div class="dossier-sec-head">
            <h3 class="dossier-sec-title">${ko ? "수상 및 선정 실적" : "Honors, Awards & Fellowships"} (${awards.length})</h3>
          </div>
          ${
            awards.length
              ? `<div class="dossier-awards-list">
                  ${awards
                    .map(
                      (a) => `
                    <div class="dossier-award-row">
                      <div class="dossier-award-body">
                        <div class="dossier-award-meta">${escapeHtml(a.date)} · ${escapeHtml(ko ? a.agency : a.agencyEn || a.agency)}</div>
                        <div class="dossier-award-title">${escapeHtml(ko ? a.title : a.titleEn || a.title)}</div>
                        <div class="dossier-award-desc">${escapeHtml(ko ? a.desc : a.descEn || a.desc)}</div>
                        ${
                          a.links && a.links.length
                            ? `<div class="dossier-award-links">${a.links.map((l) => `<a href="${escapeHtml(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} &nearr;</a>`).join("")}</div>`
                            : ""
                        }
                      </div>
                      ${
                        a.images && a.images.length
                          ? `<img class="dossier-award-thumb" src="${escapeHtml(resolveAsset(a.images[0]))}" alt="${escapeHtml(a.title)}" data-dossier-lb="${escapeHtml(resolveAsset(a.images[0]))}" data-dossier-lb-title="${escapeHtml(ko ? a.title : a.titleEn || a.title)}" data-dossier-lb-date="${escapeHtml(a.date)}">`
                          : ""
                      }
                    </div>
                  `
                    )
                    .join("")}
                </div>`
              : `<p class="dossier-empty">${ko ? "등록된 수상 및 선정 이력이 업데이트될 예정입니다." : "Awards and fellowship records will be updated soon."}</p>`
          }
        </section>

        <section class="dossier-sec">
          <div class="dossier-sec-head">
            <h3 class="dossier-sec-title">${isPi ? (ko ? "최근 대표 논문" : "Recent Representative Papers") : (ko ? "참여 학술 논문" : "Publications")} (${pubs.length}${isPi ? ` / ${state.scholarMetrics.works}+` : ""})</h3>
            ${isPi ? `<button type="button" class="dossier-view-all-btn" id="dossier-all-pubs-btn">${ko ? "전체 논문 목록 보기" : "View All Publications"} &rarr;</button>` : ""}
          </div>
          ${
            pubsToShow.length
              ? `<ol class="dossier-pub-list">
                  ${pubsToShow
                    .map((p) => {
                      const roleBadge = !isPi ? `<span class="dossier-role-pill">${escapeHtml(detectAuthorRole(p.authors, member, ko))}</span>` : "";
                      const pubHref = safeUrl(p.link);
                      return `
                        <li class="dossier-pub-item">
                          <div class="dossier-pub-num">#${escapeHtml(p.num)}</div>
                          <div>
                            <div class="dossier-pub-title">${escapeHtml(p.title)}</div>
                            <div class="dossier-pub-authors">${formatAuthorsHtml(p.authors)}</div>
                            <div class="dossier-pub-meta">
                              <em>${escapeHtml(p.journal)}</em> (${escapeHtml(p.year)})
                              ${getJournalImpactBadge(p.journal)}
                              ${roleBadge}
                              ${p.link && pubHref !== "#" ? `<a class="pub-link" href="${escapeHtml(pubHref)}" target="_blank" rel="noopener noreferrer">DOI &nearr;</a>` : ""}
                            </div>
                          </div>
                        </li>
                      `;
                    })
                    .join("")}
                </ol>`
              : `<p class="dossier-empty">${ko ? "등록된 논문 목록에 해당 연구원의 논문이 아직 없습니다 (진행 중 연구 포함)." : "No indexed publications listed yet (including ongoing manuscripts)."}</p>`
          }
        </section>
      </div>
    `;

    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";

    const closeBtn = document.getElementById("dossier-close-btn");
    if (closeBtn) {
      closeBtn.addEventListener("click", closeMemberDossier);
      closeBtn.focus();
    }

    const allPubsBtn = document.getElementById("dossier-all-pubs-btn");
    if (allPubsBtn) {
      allPubsBtn.addEventListener("click", () => {
        closeMemberDossier();
        window.location.hash = "#publications";
      });
    }

    body.querySelectorAll("[data-dossier-lb]").forEach((imgEl) => {
      imgEl.addEventListener("click", () => {
        openLightbox(
          imgEl.getAttribute("data-dossier-lb"),
          imgEl.getAttribute("data-dossier-lb-title"),
          imgEl.getAttribute("data-dossier-lb-date")
        );
      });
    });
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(u) {
    const s = String(u || "").trim();
    if (!s) return "#";
    if (/^(https?:\/\/|mailto:|#)/i.test(s)) return s;
    if (/^(assets\/|\.?\/)/i.test(s) && !s.startsWith("//")) return s;
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s)) return s;
    return "#";
  }

  window.DILabUtil = {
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

  function resolveAsset(src) {
    const raw = window.__dilabResolveAsset ? window.__dilabResolveAsset(src) : src;
    return safeUrl(raw);
  }

  let lbGallery = [];
  let lbIndex = 0;

  function activateInlineVideos(root = document) {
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

  function renderLightboxItem() {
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

  function openLightbox(src, title, date, gallery, startIdx) {
    const lb = document.getElementById("lightbox");
    if (!lb.classList.contains("open")) {
      lastFocusedBeforeModal = document.activeElement;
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

  function stepLightbox(delta) {
    if (lbGallery.length <= 1) return;
    lbIndex = (lbIndex + delta + lbGallery.length) % lbGallery.length;
    renderLightboxItem();
  }

  function closeLightbox() {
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
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus();
      lastFocusedBeforeModal = null;
    }
  }

  document.getElementById("lightbox-close").addEventListener("click", closeLightbox);
  const lbPrevBtn = document.getElementById("lightbox-prev");
  const lbNextBtn = document.getElementById("lightbox-next");
  if (lbPrevBtn) lbPrevBtn.addEventListener("click", () => stepLightbox(-1));
  if (lbNextBtn) lbNextBtn.addEventListener("click", () => stepLightbox(1));
  document.getElementById("lightbox").addEventListener("click", (e) => {
    if (e.target.id === "lightbox") closeLightbox();
  });
  const dossierModalEl = document.getElementById("member-dossier-modal");
  if (dossierModalEl) {
    dossierModalEl.addEventListener("click", (e) => {
      if (e.target.id === "member-dossier-modal") closeMemberDossier();
    });
  }
  window.addEventListener("keydown", (e) => {
    const lb = document.getElementById("lightbox");
    if (lb && lb.classList.contains("open")) {
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") stepLightbox(-1);
      else if (e.key === "ArrowRight") stepLightbox(1);
      return;
    }
    const dm = document.getElementById("member-dossier-modal");
    if (dm && dm.classList.contains("open") && e.key === "Escape") {
      closeMemberDossier();
    }
  });

  navToggle.addEventListener("click", () => {
    const open = navEl.classList.toggle("open");
    navToggle.setAttribute("aria-expanded", String(open));
  });

  function syncShellTranslations() {
    document.documentElement.lang = state.lang;
    langBtn.textContent = state.lang === "en" ? "KO" : "EN";
    const ko = state.lang === "ko";
    const LABELS = {
      home: ko ? "홈" : "Home",
      members: ko ? "멤버" : "Members",
      research: ko ? "연구" : "Research",
      publications: ko ? "논문" : "Publications",
      software: ko ? "소프트웨어" : "Software",
      news: ko ? "소식" : "News",
      photo: ko ? "사진" : "Photo",
      location: ko ? "위치" : "Location"
    };
    navLinks.forEach((link) => {
      const r = link.getAttribute("data-route");
      if (LABELS[r]) link.textContent = LABELS[r];
    });
  }

  function syncPlaygroundHudTranslations() {
    const ko = state.lang === "ko";
    const setTxt = (id, t) => {
      const el = document.getElementById(id);
      if (el) el.textContent = t;
    };
    const exitBtn = document.getElementById("pg-back-to-hub");
    if (exitBtn) exitBtn.innerHTML = `&larr; ${ko ? "나가기" : "Exit"}`;
    const pill = document.getElementById("pg-explore-pill");
    if (pill) pill.textContent = ko ? `스탬프 ${state.pgVisitedZones.length}/7` : `Stamps ${state.pgVisitedZones.length}/7`;
    setTxt("pg-fp-toggle", ko ? "1인칭으로 복귀" : "Return to 1st-Person");
    setTxt("pg-meta-settings-btn", ko ? "설정 ▾" : "Settings ▾");
    setTxt("pg-booth-edit-btn", ko ? "부스 꾸미기(B)" : "Decorate(B)");
    setTxt("pg-interact-btn", ko ? "상호작용(E)" : "Interact(E)");
    setTxt(
      "pg-fs-btn",
      document.fullscreenElement ? (ko ? "창모드" : "Windowed") : (ko ? "전체화면" : "Fullscreen")
    );
    if (typeof window.__pgSyncLang === "function") {
      try { window.__pgSyncLang(); } catch (_) {}
    }
    document.querySelectorAll("[data-pg-tp]").forEach((btn) => {
      const s = PG_STATIONS.find((st) => st.id === btn.getAttribute("data-pg-tp"));
      if (s) btn.textContent = ko ? s.shortKo : s.shortEn;
    });
    const drawerBtn = document.getElementById("pg-drawer-toggle");
    if (drawerBtn) drawerBtn.innerHTML = `<span>[Tab]</span> ${ko ? "연구실 HUD" : "Lab HUD"}`;
    setTxt("pg-whistle-btn", ko ? "호루라기(R)" : "Whistle(R)");
    setTxt("pg-throw-btn", ko ? "던지기(F)" : "Throw(F)");
    setTxt("pg-drop-btn", ko ? "내려놓기(Q)" : "Drop(Q)");
    const hints = document.querySelector(".pg-key-hints");
    if (hints) {
      hints.innerHTML = ko
        ? "<kbd>WASD</kbd> 이동 · <kbd>Shift</kbd> 질주 · <kbd>Space</kbd> 점프 · <kbd>E</kbd>/<kbd>Click</kbd> 상호작용 · <kbd>B</kbd> 부스 꾸미기 · <kbd>Tab</kbd> HUD"
        : "<kbd>WASD</kbd> Move · <kbd>Shift</kbd> Sprint · <kbd>Space</kbd> Jump · <kbd>E</kbd>/<kbd>Click</kbd> Interact · <kbd>B</kbd> Decorate · <kbd>Tab</kbd> HUD";
    }
    setTxt("pg-dream-speaker", ko ? "강준희 교수님" : "Prof. Joonhee Kang");
    setTxt("pg-dream-question", ko ? "“정말 꿈에서 깨고 싶어?”" : "“Do you really want to wake up from the dream?”");
    setTxt(
      "pg-dream-sub",
      ko
        ? "‘네’를 선택하면 현재 시점을 종료하고 3인칭 상공 전체뷰로 전환합니다."
        : "Choose ‘Yes’ to switch into the 3rd-person overhead whole-lab view."
    );
    setTxt("pg-dream-yes", ko ? "네" : "Yes");
    setTxt("pg-dream-no", ko ? "아니오" : "No");
    refreshPlaygroundPanelOnly();
  }

  langBtn.addEventListener("click", () => {
    state.lang = state.lang === "en" ? "ko" : "en";
    try {
      window.localStorage.setItem("dilab_lang", state.lang);
    } catch (_) {}
    syncShellTranslations();

    const dm = document.getElementById("member-dossier-modal");
    if (dm && dm.classList.contains("open") && activeDossierMemberId) {
      openMemberDossier(activeDossierMemberId);
    }

    if (state.route === "playground" && state.pgActiveGame && document.getElementById("metaverse-canvas")) {
      syncPlaygroundHudTranslations();
      return;
    }
    if (state.route === "playground" && state.pgActiveGame === "proctor_race") {
      // Do not abort an active Quick Draw or Kart Racing session when toggling header language.
      return;
    }
    if (state.route === "admin" || state.route === "calendar" || state.route === "board") {
      // Do not wipe active Admin / Calendar / Board forms on header language toggle
      return;
    }
    render();
  });

  const SCIENTIST_QUOTES = [
    // Richard P. Feynman
    {
      en: "Nature isn’t classical, dammit, and if you want to make a simulation of nature, you’d better make it quantum mechanical.",
      ko: "자연은 고전역학적이지 않다. 자연을 시뮬레이션하고 싶다면, 양자역학적으로 만들어야 한다.",
      author: "Richard P. Feynman"
    },
    {
      en: "What I cannot create, I do not understand.",
      ko: "스스로 만들어낼 수 없다면, 그것을 진정으로 이해한 것이 아니다.",
      author: "Richard P. Feynman"
    },
    {
      en: "There’s plenty of room at the bottom.",
      ko: "바닥(원자의 세계)에는 아직도 무궁무진한 공간이 남아 있다.",
      author: "Richard P. Feynman"
    },
    // Arthur C. Clarke
    {
      en: "Any sufficiently advanced technology is indistinguishable from magic.",
      ko: "충분히 발달한 기술은 마법과 구별할 수 없다.",
      author: "Arthur C. Clarke"
    },
    {
      en: "The only way of discovering the limits of the possible is to venture a little way past them into the impossible.",
      ko: "가능성의 한계를 발견하는 유일한 방법은, 그것을 살짝 넘어 불가능의 영역으로 발을 디뎌보는 것이다.",
      author: "Arthur C. Clarke"
    },
    {
      en: "When a distinguished but elderly scientist states that something is possible, he is almost certainly right. When he states that something is impossible, he is very probably wrong.",
      ko: "저명하지만 연륜 있는 과학자가 어떤 일이 가능하다고 말한다면 거의 틀림없이 옳다. 반대로 불가능하다고 말한다면 십중팔구 틀렸을 것이다.",
      author: "Arthur C. Clarke"
    },
    {
      en: "I don’t pretend we have all the answers. But the questions are certainly worth thinking about.",
      ko: "우리가 모든 해답을 가지고 있다고는 생각하지 않는다. 하지만 그 질문들은 분명히 깊이 사유할 가치가 있다.",
      author: "Arthur C. Clarke"
    }
  ];

  let activeQuoteIdx = -1;
  function getActiveQuote() {
    const list = Array.isArray(D.quotes) && D.quotes.length ? D.quotes : SCIENTIST_QUOTES;
    if (activeQuoteIdx >= 0 && activeQuoteIdx < list.length) {
      return list[activeQuoteIdx];
    }
    let prev = -1;
    try {
      const saved = window.sessionStorage.getItem("dilab_quote_idx");
      if (saved !== null) prev = Number(saved);
    } catch (_) {}
    let idx = Math.floor(Math.random() * list.length);
    if (list.length > 1 && idx === prev) {
      idx = (idx + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
    }
    activeQuoteIdx = idx;
    try {
      window.sessionStorage.setItem("dilab_quote_idx", String(idx));
    } catch (_) {}
    return list[idx] || SCIENTIST_QUOTES[0];
  }

  function getSiteCopy() {
    return (D && D.siteCopy) || {};
  }

  function getPageDesc(pageKey, ko, fallbackKo, fallbackEn, replacements) {
    const sc = getSiteCopy();
    const entry = sc.pages && sc.pages[pageKey];
    let txt = entry ? (ko ? entry.ko : entry.en) : "";
    if (!txt) txt = ko ? fallbackKo : fallbackEn;
    if (replacements && typeof replacements === "object") {
      Object.keys(replacements).forEach((k) => {
        txt = String(txt).split(`{${k}}`).join(String(replacements[k]));
      });
    }
    return txt;
  }

  function syncSiteChromeFromData() {
    const sc = getSiteCopy();
    const setText = (id, val) => {
      if (!val) return;
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setText("header-brand-name", sc.brandName);
    setText("header-brand-sub", sc.brandSubHeader);
    setText("footer-brand-title", sc.brandName);
    setText("footer-brand-sub", sc.brandSubFooter);
    setText("footer-meta-dept", sc.footerDept);
    setText("footer-meta-rooms", sc.footerRooms);
    setText("footer-meta-addr", sc.footerAddress);
    setText("footer-copy-text", sc.footerCopyright);
    const email = (D.location && D.location.email) || (D.pi && D.pi.email);
    const emailEl = document.getElementById("footer-contact-email");
    if (email && emailEl) {
      emailEl.textContent = email;
      emailEl.setAttribute("href", `mailto:${email}`);
    }
  }

  const ORBITAL_SHELLS = [
    {
      id: "all",
      labelEn: "All (2014–2026)",
      labelKo: "전체 (2014–2026)"
    },
    {
      id: "0",
      n: 0,
      era: "2014–Present",
      color: "#0f2942",
      labelEn: "Core · DFT (2014+)",
      labelKo: "기반 · 제1원리 DFT (2014+)",
      ringLabelEn: "First-Principles DFT",
      ringLabelKo: "제1원리 DFT"
    },
    {
      id: "1",
      n: 1,
      era: "2018–2023",
      color: "#1d4ed8",
      labelEn: "2018–2023 · Catalysis & Interfaces",
      labelKo: "2018–2023 · 촉매·계면",
      ringLabelEn: "2018–2023 · Catalysis & Li-Ion",
      ringLabelKo: "2018–2023 · 촉매·이차전지 계면"
    },
    {
      id: "2",
      n: 2,
      era: "2024–2025",
      color: "#6d28d9",
      labelEn: "2024–2025 · Atomic Sites & Devices",
      labelKo: "2024–2025 · 단원자·센서·시냅스",
      ringLabelEn: "2024–2025 · SAC · Cathode · Sensor · Synapse",
      ringLabelKo: "2024–2025 · 단일원자·양극·센서·시냅스"
    },
    {
      id: "3",
      n: 3,
      era: "2025–2026",
      color: "#0284c7",
      labelEn: "2025–2026 · AI & Multiscale MLIP",
      labelKo: "2025–2026 · AI·범용 MLIP",
      ringLabelEn: "2025–2026 · MLIP · Ontology · Solid-State AI",
      ringLabelKo: "2025–2026 · 범용 MLIP·온톨로지·전고체 역설계"
    }
  ];

  const ORBITAL_NODES = [
    {
      id: "core",
      shell: 0,
      era: "2014–Present · Foundation",
      color: "#0f2942",
      shortEn: "First-Principles DFT",
      shortKo: "제1원리 DFT 기반",
      titleEn: "First-Principles Quantum Mechanics & DFT Modeling",
      titleKo: "제1원리 양자역학 · DFT 전산모사 기반",
      descEn:
        "Starting from molten-salt liquid structures and defect thermodynamics (2014–2017), first-principles DFT provides ground-truth electronic structures, reaction barriers, and ionic migration landscapes across the group’s research.",
      descKo:
        "용융염 액체 구조와 결함 열역학 연구(2014–2017)에서 출발한 제1원리 양자역학(DFT) 전산모사는 전자구조, 반응 장벽, 이온 확산 경로 등 연구실 전반의 물리화학적 기준점(Ground Truth)을 제공합니다.",
      papers: [
        "J. Korean Phys. Soc. 2014 — Liquid Structure of Actinides in Molten Salt via FPMD",
        "94 SCI Publications Grounded in Quantum-Mechanical Precision (2014–2026)"
      ]
    },
    {
      id: "e1",
      shell: 1,
      era: "2018–2022",
      color: "#1d4ed8",
      angle0: 0.35,
      speed: 0.46,
      incX: 0.34,
      incZ: -0.22,
      shortEn: "Graphene & Nanocatalysts",
      shortKo: "그래핀·합금 나노촉매",
      titleEn: "Structure-Controlled Graphene & Alloy Electrocatalysts",
      titleKo: "구조 제어 그래핀 및 다원계 합금 전기화학 촉매",
      descEn:
        "Elucidated active-site energetics on ternary Pt-transition-metal nanoclusters and defect/functional-group-engineered graphene for selective H2O2 electrosynthesis and oxygen reduction.",
      descKo:
        "다원계 백금 나노클러스터와 결함·작용기가 정밀 제어된 그래핀 촉매의 활성점 전자구조를 규명하여 고선택성 과산화수소(H2O2) 생산 및 산소환원반응 설계 원리를 확립했습니다.",
      papers: [
        "Energy Environ. Sci. 2022 (Cover) — Structure-Controlled Graphene for H2O2 Production",
        "Phys. Chem. Chem. Phys. 2018 (Cover) — Ternary Pt Nanocatalyst Active-Site Design"
      ]
    },
    {
      id: "e2",
      shell: 1,
      era: "2021–2023",
      color: "#2563eb",
      angle0: 2.45,
      speed: 0.44,
      incX: -0.31,
      incZ: 0.28,
      shortEn: "High-V Cathodes & SEI",
      shortKo: "고전압 양극·계면 제어",
      titleEn: "5 V Spinel Cathodes, Binders & Inorganic-Rich SEI Design",
      titleKo: "5 V급 고전압 양극 바인더 및 무기물 기반 계면(SEI) 설계",
      descEn:
        "Expanded from catalyst surfaces into electrochemical battery interfaces—stabilizing 5 V LiNi0.5Mn1.5O4 cathodes via sacrificial functional binders and tailoring solvation-driven SEI chemistry.",
      descKo:
        "촉매 표면 연구를 이차전지 전극·전해질 계면으로 확장하여, 5 V급 고전압 스피넬 양극용 희생형 바인더 메커니즘과 무기물 풍부 SEI 형성 원리를 규명했습니다.",
      papers: [
        "Adv. Mater. 2023 — Multifunctional Sacrificial Binder for 5 V LiNi0.5Mn1.5O4",
        "Ultrason. Sonochem. 2023 — Solvation-Controlled Inorganic-Rich SEI Engineering"
      ]
    },
    {
      id: "e3",
      shell: 1,
      era: "2018–2022",
      color: "#1e40af",
      angle0: 4.55,
      speed: 0.48,
      incX: 0.22,
      incZ: 0.35,
      shortEn: "Neural Catalyst Screening",
      shortKo: "초기 신경망 스크리닝",
      titleEn: "Early Neural-Network High-Throughput Catalyst Screening",
      titleKo: "초기 인공신경망 기반 고속 촉매 스크리닝",
      descEn:
        "Pioneered machine-learning adsorption predictors coupled with DFT descriptor databases to screen multimetallic alloy compositions orders of magnitude faster than brute-force calculations.",
      descKo:
        "DFT 흡착 에너지 데이터베이스와 인공신경망 예측 모델을 결합하여 다성분 합금 촉매 조성을 고속 탐색하는 데이터 기반 소재 연구의 초석을 마련했습니다.",
      papers: [
        "Phys. Chem. Chem. Phys. 2018 — Neural-Network Screening of Ternary ORR Catalysts",
        "J. Phys. Chem. Lett. 2021 (Cover) — Descriptor-Guided Electrocatalyst Optimization"
      ]
    },
    {
      id: "e4",
      shell: 2,
      era: "2024",
      color: "#9b148e",
      angle0: 0.85,
      speed: 0.31,
      incX: 0.38,
      incZ: 0.18,
      shortEn: "Li2MnO3 Lattice Strain",
      shortKo: "Li2MnO3 격자변형·양극",
      titleEn: "Li-Excess Layered Cathode Strain & Oxygen-Redox Kinetics",
      titleKo: "리튬 과잉 층상계 양극(Li2MnO3) 국소 변형 및 산소 레독스 규명",
      descEn:
        "Resolved monoclinic C2/m Li2MnO3 honeycomb ordering, MnO6 octahedral distortion, and strain-coupled Li-ion hopping barriers governing initial activation in Li-rich layered oxides.",
      descKo:
        "단사정계(C2/m) Li2MnO3 층상 양극의 MnO6 팔면체 국소 변형과 리튬 확산 장벽 간의 상관관계를 원자 단위로 규명하여 고용량 양극 활성화 전략을 제시했습니다.",
      thumb: `assets/home_q3.webp?v=${ASSET_VER}`,
      papers: [
        "Chem. Mater. 2024, 36, 11065 — Local Strain & Li+ Transport in Monoclinic Li2MnO3",
        "J. Mater. Chem. A 2024 — Cation-Disorder & Oxygen Redox Stabilization"
      ]
    },
    {
      id: "e5",
      shell: 2,
      era: "2024–2025",
      color: "#6d28d9",
      angle0: 2.35,
      speed: 0.33,
      incX: -0.35,
      incZ: -0.24,
      shortEn: "Single-Atom Spin (M–N4)",
      shortKo: "단일원자 스핀·배위 촉매",
      titleEn: "Single-Atom Spin-State & M–N4 Coordination Control",
      titleKo: "단일원자 촉매(Mn/Co–N4) 스핀 상태 및 배위 구조 정밀 제어",
      descEn:
        "Demonstrated d-orbital spin-state switching and strain/ligand tuning of Co–N4 and Mn–N4 active centers on graphene to break conventional scaling relations in OER/ORR.",
      descKo:
        "그래핀 위 Co–N4·Mn–N4 단일원자 활성점의 국소 변형·배위 구조와 3d 스핀 상태를 제어하여 산소 발생·환원 반응의 스케일링 한계를 돌파했습니다.",
      thumb: `assets/home_sac.webp?v=${ASSET_VER}`,
      papers: [
        "J. Am. Chem. Soc. 2024 (Cover) — Spin-State Regulation in Mn–N4 Single-Atom Catalysts",
        "Adv. Sci. 2025 & Nanoscale 2026 — Ligand & Strain Engineering of Co–N4 Catalysts"
      ]
    },
    {
      id: "e6",
      shell: 2,
      era: "2024–2025",
      color: "#8b5cf6",
      angle0: 3.92,
      speed: 0.29,
      incX: 0.26,
      incZ: -0.36,
      shortEn: "2D & Nanowire Sensors",
      shortKo: "나노와이어·2D 가스센서",
      titleEn: "Ultrafast Pd Nanowire & 2D Chalcogenide Chemiresistive Sensors",
      titleKo: "초고속 나노와이어 수소 센서 및 2차원 칼코제나이드 가스 센서",
      descEn:
        "Bridged surface charge-transfer theory with wireless low-power sensor hardware for sub-second H2 leak detection and selective room-temperature NO2 sensing on SnSex heterostructures.",
      descKo:
        "표면 전하이동 및 흡착 열역학 계산을 실제 무선 센서 소자와 결합하여 초고속 팔라듐 수소 센서 및 고선택성 SnSex 이산화질소 가스 센서를 구현했습니다.",
      papers: [
        "Nature Commun. 2024 — Ultrafast Wireless Pd Nanowire H2 Sensor",
        "ACS Sensors 2025 (Cover) — Selective NO2 Chemiresistor via Stoichiometric SnSex"
      ]
    },
    {
      id: "e7",
      shell: 2,
      era: "2024–2025",
      color: "#5b21b6",
      angle0: 5.48,
      speed: 0.32,
      incX: -0.28,
      incZ: 0.33,
      shortEn: "Neuromorphic Synapses",
      shortKo: "뉴로모픽 인공시냅스",
      titleEn: "Ion-Dynamics Engineering in Organic Neuromorphic Transistors",
      titleKo: "이온 동역학 제어 기반 유기 뉴로모픽 인공시냅스 소자",
      descEn:
        "Revealed polymer-ion binding energetics and dopant retention mechanisms enabling linear, symmetric weight updates in electrolyte-gated organic synaptic transistors for neuromorphic computing.",
      descKo:
        "유기 반도체 내 이온 침투·포획 에너지를 정밀 제어하여 뇌 신경망을 모사하는 고선형성·저전력 전해질 게이트 인공시냅스 트랜지스터 설계 원리를 규명했습니다.",
      papers: [
        "Adv. Sci. 2024 (Cover) — Ion-Trapping Control in Organic Synaptic Transistors",
        "Adv. Funct. Mater. 2025 (Cover) — High-Linearity Neuromorphic Electrolyte-Gated Devices"
      ]
    },
    {
      id: "e8",
      shell: 3,
      era: "2025–2026",
      color: "#0284c7",
      angle0: 0.42,
      speed: 0.21,
      incX: 0.32,
      incZ: -0.26,
      shortEn: "Universal MLIP Dynamics",
      shortKo: "범용 MLIP·합성 동역학",
      titleEn: "Fine-Tuned Universal MLIPs (MACE / GRACE / CHGNet) for Synthesis",
      titleKo: "범용 머신러닝 포텐셜(MLIP) 미세조정 기반 다중스케일 합성 동역학",
      descEn:
        "Scaled quantum accuracy to tens of thousands of atoms and nanosecond reactive trajectories, capturing crystallization and phase competition during lithium thiophosphate / argyrodite solid-electrolyte synthesis.",
      descKo:
        "MACE·GRACE·CHGNet 등 범용 머신러닝 원자간 포텐셜을 도메인 미세조정하여 황화물계·아지로다이트 고체전해질의 실제 합성·결정화 동역학(MD)을 수만 원자 스케일에서 모사합니다.",
      thumb: `assets/home_argyrodite.webp?v=${ASSET_VER}`,
      papers: [
        "Chem. Eng. J. 2026 — Atomic-Scale Synthesis Dynamics of Lithium Thiophosphate Electrolytes via MLIPs",
        "J. Appl. Phys. 2025 — Atomistic Ion Conduction Mechanisms in Li10GeP2S12 via MLIPs"
      ]
    },
    {
      id: "e9",
      shell: 3,
      era: "2025–2026",
      color: "#d97706",
      angle0: 1.98,
      speed: 0.22,
      incX: -0.34,
      incZ: 0.24,
      shortEn: "LLM Mining & Ontologies",
      shortKo: "LLM 문헌마이닝·온톨로지",
      titleEn: "LLM Literature Mining, RAG Ontologies & AI Co-Scientist",
      titleKo: "LLM 문헌 마이닝·소재 온톨로지 및 자율형 AI 연구원 파이프라인",
      descEn:
        "Constructs domain-specific materials ontologies and LLM-RAG pipelines from tens of thousands of papers (PCEC ceramics & sulfide electrolytes), winning the 2026 AI Co-Scientist Challenge Korea Grand Prize.",
      descKo:
        "수만 편의 논문에서 합성 조건-구조-물성 관계를 추출하는 LLM 문헌 마이닝 및 온톨로지 파이프라인을 구축했으며, 2026 AI Co-Scientist Challenge Korea 대상(과기정통부 장관상)을 수상했습니다.",
      papers: [
        "Adv. Intell. Discov. 2026 — LLM Literature Mining for Protonic Ceramic Cells (PCEC)",
        "2026 AI Co-Scientist Challenge Korea — Grand Prize (MSIT / NRF)"
      ]
    },
    {
      id: "e10",
      shell: 3,
      era: "2025–2026",
      color: "#005a9c",
      angle0: 3.56,
      speed: 0.20,
      incX: 0.25,
      incZ: 0.34,
      shortEn: "Solid-State Inverse Design",
      shortKo: "전고체 전해질 역설계",
      titleEn: "AI-Guided Discovery of Superionic Argyrodite Solid Electrolytes",
      titleKo: "데이터 지능 기반 초이온전도성 아지로다이트 고체전해질 역설계",
      descEn:
        "Coupled structured domain knowledge with DFT/BVSE screening to identify Ge/Si co-substituted Li6.5P0.5Ge0.5S5Cl argyrodite (14.0 mS/cm, Ea = 0.22 eV) and 3D cage-to-cage percolation networks.",
      descKo:
        "구조화된 도메인 데이터와 제1원리·BVSE 이온 채널 분석을 결합해 상온 14.0 mS/cm급 초이온전도성 아지로다이트(Li6.5P0.5Ge0.5S5Cl) 조성과 3차원 케이지 확산 경로를 도출했습니다.",
      papers: [
        "J. Korean Assoc. Artif. Intell. 2026 — Discovery of Li6.5P0.5Ge0.5S5Cl & Li11Si2PS12",
        "Adv. Energy Mater. 2026 (Cover) — Interfacial Design in Sulfide All-Solid-State Cells"
      ]
    },
    {
      id: "e11",
      shell: 3,
      era: "2025–2026",
      color: "#0369a1",
      angle0: 5.12,
      speed: 0.23,
      incX: -0.27,
      incZ: -0.31,
      shortEn: "Anode-Less & Fast-Charge",
      shortKo: "무음극·급속충전 차세대전지",
      titleEn: "Fast-Charging Si Anodes, Dry Electrodes & Anode-Less Batteries",
      titleKo: "급속충전 실리콘 음극·건식 후막전극 및 무음극 전고체전지",
      descEn:
        "Integrates solvation-sheath design (LHCE), dry-processed thick-electrode tortuosity modeling, and lithiophilic seed engineering for high-energy-density anode-less and fast-charging cells.",
      descKo:
        "국소 고농도 전해질(LHCE) 용매화 제어, 건식 후막전극 이온 전달 모델링, 무음극 리튬 핵생성 제어를 결합해 초고에너지밀도·급속충전 차세대 이차전지를 구현합니다.",
      papers: [
        "Nature Commun. 2025 — Dry-Processed Thick Electrodes for High-Energy Li-Ion Batteries",
        "Adv. Energy Mater. 2025 & 2026 (3 Covers) — Fast-Charging Si/SiC & Anode-Less Batteries"
      ]
    }
  ];

  function getOrbitalNode(id) {
    return ORBITAL_NODES.find((n) => n.id === id) || ORBITAL_NODES[0];
  }

  function renderOrbitalDetailCard() {
    const ko = state.lang === "ko";
    const node = getOrbitalNode(state.orbSelected);
    return `
      <div>
        <span class="orbital-era-badge" style="background:${node.color}14;color:${node.color};border:1px solid ${node.color}30;">
          ${escapeHtml(node.era)}
        </span>
        <h3 class="orbital-detail-title">${escapeHtml(ko ? node.titleKo : node.titleEn)}</h3>
        <p class="orbital-detail-desc">${escapeHtml(ko ? node.descKo : node.descEn)}</p>
        ${
          node.thumb
            ? `<img class="orbital-thumb" src="${node.thumb}" alt="${escapeHtml(node.shortEn)}" data-cover-img="${node.thumb}" data-cover-title="${escapeHtml(ko ? node.titleKo : node.titleEn)}">`
            : ""
        }
        <div class="orbital-papers" style="margin-bottom:0;">
          <div class="orbital-papers-head">${ko ? "대표 연구 성과 · 논문" : "Representative Milestones"}</div>
          ${node.papers
            .map((p) => `<div class="orbital-paper-item">&bull; ${escapeHtml(p)}</div>`)
            .join("")}
        </div>
      </div>
    `;
  }

  function renderOrbitalChronicleSection() {
    const ko = state.lang === "ko";
    return `
      <section class="orbital-section" id="orbital-chronicle">
        <div class="container">
          <div class="section-head" style="margin-bottom:16px;">
            <div>
              <div class="hero-eyebrow" style="margin-bottom:4px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:0.08em;">
                2014 – 2026 · DATA INTELLIGENCE LAB
              </div>
              <h2 class="section-title">Research Chronicle Orbit</h2>
            </div>
            <p style="margin:0;max-width:480px;font-size:13.5px;color:var(--ink-muted);line-height:1.58;">
              ${
                ko
                  ? "제1원리 DFT 전산모사(2014+)를 기반으로 촉매·전극 계면(2018–2023), 단일원자·센서·시냅스 소자(2024–2025), 문헌 마이닝·범용 MLIP·전고체 역설계(2025–2026)로 확장되어 온 연구 흐름입니다."
                  : "Tracing how our research expanded from first-principles DFT modeling (2014+) to catalysis & battery interfaces (2018–2023), atomic-site devices (2024–2025), and AI-driven discovery & universal MLIPs (2025–2026)."
              }
            </p>
          </div>

          <div class="orbital-toolbar">
            <div class="orbital-shell-tabs">
              ${ORBITAL_SHELLS.map(
                (s) => `
                <button type="button" class="orbital-tab ${state.orbFilterShell === s.id ? "active" : ""}" data-orb-shell="${s.id}">
                  ${escapeHtml(ko ? s.labelKo : s.labelEn)}
                </button>
              `
              ).join("")}
            </div>
            <div class="orbital-view-controls">
              <button type="button" class="filter-btn ${state.orbMode === "3d" ? "active" : ""}" data-orb-mode="3d">
                ${ko ? "3D 뷰" : "3D View"}
              </button>
              <button type="button" class="filter-btn ${state.orbMode === "shells" ? "active" : ""}" data-orb-mode="shells">
                ${ko ? "연도별 링 뷰" : "Timeline Rings"}
              </button>
              <button type="button" class="filter-btn" id="orb-pause-btn">
                ${state.orbPaused ? (ko ? "재생" : "Resume") : ko ? "일시정지" : "Pause"}
              </button>
            </div>
          </div>

          <div class="orbital-grid">
            <div class="orbital-stage-card">
              <div class="orbital-canvas-wrap">
                <canvas id="orbital-canvas" aria-label="Research Chronicle Orbit 3D Hologram Canvas"></canvas>
                <canvas id="orbital-labels-canvas" class="orbital-labels-canvas" aria-hidden="true"></canvas>
              </div>
              <div class="orbital-stage-foot">
                <div class="orbital-legend">
                  <span><i class="orbital-dot" style="background:#38bdf8;"></i>2014+ DFT Core</span>
                  <span><i class="orbital-dot" style="background:#60a5fa;"></i>2018–2023</span>
                  <span><i class="orbital-dot" style="background:#a78bfa;"></i>2024–2025</span>
                  <span><i class="orbital-dot" style="background:#0ea5e9;"></i>2025–2026</span>
                </div>
                <span>${ko ? "드래그 3D 회전 · 노드 클릭" : "Drag 3D orbit · Click node"}</span>
              </div>
            </div>

            <div class="orbital-detail-card" id="orbital-detail-panel">
              ${renderOrbitalDetailCard()}
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function refreshOrbitalDetailOnly() {
    const panel = document.getElementById("orbital-detail-panel");
    if (!panel) return;
    panel.innerHTML = renderOrbitalDetailCard();
    panel.querySelectorAll("[data-cover-img]").forEach((el) => {
      el.addEventListener("click", () => {
        openLightbox(el.getAttribute("data-cover-img"), el.getAttribute("data-cover-title"), "");
      });
    });
  }

  async function initOrbitalChronicleCanvas() {
    if (orbCleanupFn) {
      orbCleanupFn();
      orbCleanupFn = null;
    }
    const webglCanvas = document.getElementById("orbital-canvas");
    const labelCanvas = document.getElementById("orbital-labels-canvas");
    if (!webglCanvas || !labelCanvas) return;

    document.querySelectorAll("[data-orb-shell]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sh = btn.getAttribute("data-orb-shell");
        state.orbFilterShell = sh;
        document.querySelectorAll("[data-orb-shell]").forEach((b) => {
          b.classList.toggle("active", b.getAttribute("data-orb-shell") === sh);
        });
        if (sh !== "all") {
          const match = ORBITAL_NODES.find((n) => String(n.shell) === sh);
          if (match && String(getOrbitalNode(state.orbSelected).shell) !== sh) {
            state.orbSelected = match.id;
            refreshOrbitalDetailOnly();
          }
        }
      });
    });

    document.querySelectorAll("[data-orb-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.orbMode = btn.getAttribute("data-orb-mode");
        document.querySelectorAll("[data-orb-mode]").forEach((b) => {
          b.classList.toggle("active", b.getAttribute("data-orb-mode") === state.orbMode);
        });
      });
    });

    const pauseBtn = document.getElementById("orb-pause-btn");
    if (pauseBtn) {
      pauseBtn.addEventListener("click", () => {
        state.orbPaused = !state.orbPaused;
        const ko = state.lang === "ko";
        pauseBtn.textContent = state.orbPaused
          ? ko
            ? "재생"
            : "Resume"
          : ko
          ? "일시정지"
          : "Pause";
      });
    }

    refreshOrbitalDetailOnly();

    const tokenAtStart = asyncMountToken;
    try {
      if (typeof THREE === "undefined") {
        await loadScriptOnce(`js/three.min.js?v=${ASSET_VER}`);
      }
      if (typeof window.initDILabOrbit3D !== "function") {
        await loadScriptOnce(`js/orbit3d.js?v=${ASSET_VER}`);
      }
    } catch (err) {
      console.error("Failed to load 3D Orbit engine:", err);
      return;
    }

    if (
      tokenAtStart !== asyncMountToken ||
      !document.getElementById("orbital-canvas") ||
      typeof window.initDILabOrbit3D !== "function"
    ) {
      return;
    }

    orbCleanupFn = window.initDILabOrbit3D({
      webglCanvas,
      labelCanvas,
      getState: () => state,
      shells: ORBITAL_SHELLS,
      nodes: ORBITAL_NODES,
      onSelectNode: (id) => {
        state.orbSelected = id;
        refreshOrbitalDetailOnly();
      }
    });
  }
  function renderCoverCarouselHtml(isDark) {
    const ko = state.lang === "ko";
    const total = D.covers.length;
    const totalStr = String(total).padStart(2, "0");
    const tripled = [];
    for (let copy = 0; copy < 3; copy++) {
      for (let i = 0; i < total; i++) {
        tripled.push({ cover: D.covers[i], realIdx: i, domIdx: copy * total + i, isMiddle: copy === 1 });
      }
    }
    return `
      <div class="cover-carousel ${isDark ? "cover-carousel-dark" : "cover-carousel-light"}" data-cover-count="${total}" tabindex="0" aria-label="${
        ko ? "선정 저널 표지 무한 가로 카드 캐러셀" : "Selected Journal Covers Infinite Carousel"
      }">
        <div class="cover-carousel-viewport">
          <button type="button" class="cover-edge-btn prev" data-cover-nav="-1" aria-label="${ko ? "이전 표지" : "Previous cover"}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>
          <div class="cover-carousel-track">
            ${tripled
              .map(
                ({ cover: c, realIdx, domIdx, isMiddle }) => `
              <article class="cover-slide ${isMiddle && realIdx === 0 ? "is-active" : ""}" data-dom-idx="${domIdx}" data-real-idx="${realIdx}" role="button" tabindex="${isMiddle ? "0" : "-1"}">
                <div class="cover-slide-top">
                  <span class="cover-slide-idx">${String(realIdx + 1).padStart(2, "0")}</span>
                  <span class="cover-slide-year">${escapeHtml(c.year)}</span>
                </div>
                <div class="cover-slide-media">
                  <img src="${escapeHtml(resolveAsset(c.image))}" alt="${escapeHtml(c.journal)}" referrerpolicy="no-referrer" draggable="false" loading="eager" decoding="async">
                </div>
                <div class="cover-slide-meta">
                  <div class="cover-slide-journal">${escapeHtml(c.journal)}</div>
                </div>
              </article>
            `
              )
              .join("")}
          </div>
          <button type="button" class="cover-edge-btn next" data-cover-nav="1" aria-label="${ko ? "다음 표지" : "Next cover"}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>
        </div>
        <div class="cover-carousel-foot">
          <div class="cover-dots" role="tablist" aria-label="${ko ? "표지 선택" : "Select cover"}">
            ${D.covers
              .map(
                (c, i) => `
              <button type="button" class="cover-dot ${i === 0 ? "active" : ""}" data-cover-dot="${i}" aria-label="${escapeHtml(c.journal)} (${escapeHtml(c.year)})" aria-selected="${i === 0}"></button>
            `
              )
              .join("")}
          </div>
          <div class="cover-foot-controls">
            <span class="cover-counter" data-cover-counter>01 / ${totalStr}</span>
            <div class="cover-mini-nav">
              <button type="button" class="cover-mini-btn" data-cover-nav="-1" aria-label="${ko ? "이전 표지" : "Previous cover"}">&larr;</button>
              <button type="button" class="cover-mini-btn" data-cover-nav="1" aria-label="${ko ? "다음 표지" : "Next cover"}">&rarr;</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderHome() {
    const ko = state.lang === "ko";
    const latestNews = D.news.slice(0, 4);
    const flagshipNums = [91, 93, 89, 90, 84];
    const flagshipPubs = flagshipNums
      .map((num) => D.publications.find((p) => p.num === num))
      .filter(Boolean);
    const pillarThumbs = {
      "01": `assets/research_p1.webp?v=${ASSET_VER}`,
      "02": `assets/research_p2.webp?v=${ASSET_VER}`,
      "03": `assets/research_p3.webp?v=${ASSET_VER}`,
      "04": `assets/research_p4.webp?v=${ASSET_VER}`
    };
    const pillarVideos = {
      "02": `assets/research_p2_sdl.mp4?v=${ASSET_VER}`
    };

    const heroSpecimens = [
      {
        idx: "01",
        tabLabel: "Li₂MnO₃",
        code: "Li₂MnO₃ · C2/m",
        title: ko ? "단사정계 Li₂MnO₃ 층상 양극재" : "Monoclinic Li₂MnO₃ Layered Cathode",
        journal: "Chem. Mater. 2024",
        tag: "First-Principles DFT",
        metric: "Space Group C2/m · 4.5 V",
        img: `assets/home_q3.webp?v=${ASSET_VER}`,
        alt: "Monoclinic Li2MnO3 layered cathode crystal structure",
        coverTitle: "Monoclinic Li2MnO3 Layered Cathode (C2/m) — Chem. Mater. 2024 (Fig. 1a)"
      },
      {
        idx: "02",
        tabLabel: "Li₆PS₅Cl",
        code: "Li₆PS₅Cl · Argyrodite",
        title: ko ? "아지로다이트 고체전해질 MLIP 동역학" : "Argyrodite Solid Electrolyte MLIP MD",
        journal: "Chem. Eng. J. 2026",
        tag: "Synthesis MD",
        metric: "10,000+ Atoms · Nanosecond Scale",
        img: `assets/home_argyrodite.webp?v=${ASSET_VER}`,
        alt: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Electrolyte (Chem. Eng. J. 2026)",
        coverTitle: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Solid Electrolyte — Chem. Eng. J. 2026"
      },
      {
        idx: "03",
        tabLabel: "Co–N₄",
        code: "Co–N₄ · Graphene",
        title: ko ? "평면형 Co–N₄ 단일원자 촉매" : "Planar Co–N₄ Single-Atom Catalyst",
        journal: "Nanoscale 2026 · Adv. Sci. 2025",
        tag: "Spin & d-Band",
        metric: "Spin-Polarized Charge Transfer",
        img: `assets/home_sac.webp?v=${ASSET_VER}`,
        alt: "Planar Co-N4 Single-Atom Catalyst on Graphene (Nanoscale 2026)",
        coverTitle: "Planar Co–N₄ Single-Atom Catalyst — Nanoscale 2026 · Adv. Sci. 2025"
      }
    ];
    const activeSpec = heroSpecimens[state.heroSpecimen] || heroSpecimens[0];
    const sc = getSiteCopy();
    const heroEyebrow = ko
      ? (D.home && D.home.eyebrowKo) || "부산대학교 나노에너지공학과 · DATA INTELLIGENCE LAB"
      : (D.home && D.home.eyebrowEn) || "PUSAN NATIONAL UNIVERSITY · NANOENERGY ENGINEERING";
    const heroTitleRaw = ko
      ? sc.heroTitleKo || "양자역학적 정밀도와\n데이터 지능의 결합"
      : sc.heroTitleEn || "Atomistic Physics Meets\nData Intelligence.";
    const heroTitleHtml = escapeHtml(heroTitleRaw).replace(/\r?\n/g, "<br>");
    const heroSubline = sc.heroSubline || "Data Intelligence Lab · Prof. Joonhee Kang";
    const awardVal = sc.awardVal || "Grand Prize";
    const awardLabel = sc.awardLabel || "2026 AI Co-Scientist Korea";
    const awardSub = ko ? sc.awardSubKo || "과기정통부 장관상 · 1위" : sc.awardSubEn || "MSIT Minister's Award · 1st";
    const curQuote = getActiveQuote();

    return `
      <!-- Band 1: Swiss Editorial Matte-Light Hero + Graphite Interactive Lattice -->
      <section class="hero-obsidian hero-editorial">
        <canvas id="hero-lattice-canvas" class="hero-lattice-canvas" aria-hidden="true"></canvas>
        <div class="container hero-obsidian-inner">
          <div class="hero-obsidian-copy">
            <div class="hero-eyebrow hero-eyebrow-dark">${escapeHtml(heroEyebrow)}</div>
            <h1 class="hero-display-title hero-display-dark">${heroTitleHtml}</h1>
            <div class="hero-subline hero-subline-dark">${escapeHtml(heroSubline)}</div>
            <p class="hero-lead hero-lead-dark">${escapeHtml(
              ko
                ? (D.home && D.home.introKo) ||
                  "제1원리 양자 계산(DFT), 범용 머신러닝 포텐셜(MLIP), 문헌 온톨로지·가상 자율실험실(Virtual SDL)을 결합해 차세대 이차전지와 촉매·센서 소재를 발굴합니다."
                : (D.home && D.home.introEn) ||
                  "Integrating first-principles DFT, universal machine-learning potentials (MLIP), and ontology-driven virtual self-driving laboratory workflows to discover next-generation batteries and catalysts."
            )}</p>
            <div class="hero-actions hero-actions-dark">
              <a href="#research" class="btn-primary">${ko ? "연구 분야 탐색" : "Explore Research"} &rarr;</a>
              <a href="#publications" class="btn-secondary">${ko ? "대표 논문" : "Publications"}</a>
            </div>
          </div>

          <div class="hero-showcase-deck" id="hero-showcase-deck">
            <div class="hero-deck-header">
              <div class="hero-deck-brand">
                <span id="hero-spec-idx">SPECIMEN ${escapeHtml(activeSpec.idx)} / 03</span>
              </div>
              <span class="hero-deck-tag" id="hero-spec-tag">${escapeHtml(activeSpec.tag)}</span>
            </div>

            <div class="hero-specimen-stage" id="hero-specimen-stage" data-cover-img="${escapeHtml(activeSpec.img)}" data-cover-title="${escapeHtml(activeSpec.coverTitle)}" tabindex="0" role="button" title="${ko ? "클릭해 고해상도 보기" : "Click to enlarge figure"}">
              <img id="hero-spec-img" src="${escapeHtml(activeSpec.img)}" alt="${escapeHtml(activeSpec.alt)}" decoding="async">
            </div>

            <div class="hero-spec-hud">
              <span class="hero-spec-formula" id="hero-spec-code">${escapeHtml(activeSpec.code)}</span>
              <span class="hero-spec-journal" id="hero-spec-journal">${escapeHtml(activeSpec.journal)}</span>
            </div>

            <div class="hero-spec-meta">
              <div class="hero-spec-title" id="hero-spec-title">${escapeHtml(activeSpec.title)}</div>
              <div class="hero-spec-metric" id="hero-spec-metric">${escapeHtml(activeSpec.metric)}</div>
            </div>

            <div class="hero-spec-tabs" role="tablist" aria-label="Featured atomic specimens">
              ${heroSpecimens
                .map(
                  (sp, idx) => `
                <button type="button" class="hero-spec-tab ${idx === (state.heroSpecimen || 0) ? "active" : ""}" data-hero-tab="${idx}" role="tab" aria-selected="${idx === (state.heroSpecimen || 0)}">
                  <span class="hero-tab-idx">${sp.idx}</span>
                  <span class="hero-tab-name">${escapeHtml(sp.tabLabel || sp.code)}</span>
                </button>`
                )
                .join("")}
            </div>

            <a href="#software" class="hero-software-link">
              <span class="hero-sw-left">
                <img src="assets/atmos_logo.webp?v=${ASSET_VER}" alt="ATMOS" class="hero-sw-mini-icon">
                <span>${ko ? "ATMOS 렌더링 · 오픈소스 원자구조 스튜디오" : "Rendered with ATMOS · Atomic Modeling Studio"}</span>
              </span>
              <span class="hero-sw-cta">${ko ? "소프트웨어 보기" : "Open ATMOS"} &rarr;</span>
            </a>
          </div>
        </div>

        <!-- Integrated 4-Column Hairline Scholarly Metrics Dock -->
        <div class="hero-metrics-dock">
          <div class="container">
            <div class="metrics-grid metrics-grid-dark">
              <div class="metric-cell">
                <div class="metric-val">${state.scholarMetrics.works}+</div>
                <div class="metric-label">${ko ? "SCI 학술 논문" : "SCI Publications"}</div>
                <div class="metric-sub">${ko ? "2014–2026 심사 논문" : "Peer-reviewed articles"}</div>
              </div>
              <div class="metric-cell">
                <div class="metric-val" data-metric="citations">${state.scholarMetrics.citations.toLocaleString()}+</div>
                <div class="metric-label">${ko ? "누적 피인용 수" : "Total Citations"}</div>
                <div class="metric-sub">OpenAlex Live · A5019907897</div>
              </div>
              <div class="metric-cell">
                <div class="metric-val" data-metric="hindex">${state.scholarMetrics.hIndex}</div>
                <div class="metric-label">h-index</div>
                <div class="metric-sub">OpenAlex Scholarly Impact</div>
              </div>
              <div class="metric-cell metric-cell-award">
                <div class="metric-val">${escapeHtml(awardVal)}</div>
                <div class="metric-label">${escapeHtml(awardLabel)}</div>
                <div class="metric-sub">${escapeHtml(awardSub)}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Band 3: Four Core Research Pillars (01-04) -->
      <section class="home-pillars-section reveal-on-scroll">
        <div class="container">
          <div class="band-header">
            <div>
              <div class="band-eyebrow">${ko ? "연구 아키텍처 · 01–04" : "RESEARCH ARCHITECTURE · 01–04"}</div>
              <h2 class="band-title">${ko ? "네 가지 핵심 연구 축" : "Four Core Research Pillars"}</h2>
            </div>
            <a href="#research" class="band-link">${ko ? "전체 연구 및 궤적 보기" : "Full Research & Orbit"} &rarr;</a>
          </div>
          <div class="pillars-grid">
            ${D.researchAreas
              .map(
                (r) => {
                  const pTitle = ko ? r.titleKo || r.title : r.title;
                  const pThumb = resolveAsset(r.image || pillarThumbs[r.num] || `assets/research_p1.webp?v=${ASSET_VER}`);
                  const pVideo = r.video ? resolveAsset(r.video) : pillarVideos[r.num] ? resolveAsset(pillarVideos[r.num]) : "";
                  return `
              <a href="#research" class="pillar-card">
                <div>
                  <div class="pillar-idx">0${Number(r.num)}</div>
                  <div class="pillar-title">${escapeHtml(pTitle)}</div>
                  <p class="pillar-desc">${escapeHtml(ko ? r.shortDescKo || r.shortDesc : r.shortDesc)}</p>
                </div>
                ${
                  pVideo
                    ? `<video class="pillar-fig" src="${escapeHtml(pVideo)}" poster="${escapeHtml(pThumb)}" autoplay loop muted playsinline preload="auto" aria-label="${escapeHtml(pTitle)}"></video>`
                    : `<img class="pillar-fig" src="${escapeHtml(pThumb)}" alt="${escapeHtml(pTitle)}" loading="lazy" decoding="async">`
                }
              </a>
            `;
                }
              )
              .join("")}
          </div>
        </div>
      </section>

      <!-- Band 4: Single Matte Deep-Charcoal Anchor — Journal Covers Gallery -->
      <section class="obsidian-band covers-gallery-band reveal-on-scroll">
        <div class="container">
          <div class="band-header">
            <div>
              <div class="obsidian-eyebrow">SELECTED JOURNAL COVERS · ${D.covers.length} ISSUES</div>
              <h2 class="obsidian-title">${ko ? "선정 저널 표지" : "Selected Journal Covers"}</h2>
            </div>
            <a href="#publications" class="obsidian-more">${ko ? `전체 ${state.scholarMetrics.works}편 논문 보기` : "All Publications"} &rarr;</a>
          </div>

          ${renderCoverCarouselHtml(true)}
        </div>
      </section>

      <!-- Band 4b: Recent Highlighted Works (Matte-Light Swiss Editorial Index) -->
      <section class="flagship-pubs-section reveal-on-scroll">
        <div class="container">
          <div class="band-header">
            <div>
              <div class="band-eyebrow">RECENT HIGHLIGHTS · 2026</div>
              <h2 class="band-title">${ko ? "주요 최신 논문" : "Recent Highlighted Works"}</h2>
            </div>
            <a href="#publications" class="band-link">${ko ? "전체 목록" : "View All"} &rarr;</a>
          </div>
          <div class="flagship-pubs-list">
            ${flagshipPubs
              .map(
                (p) => `
              <div class="flagship-pub-row">
                <div class="flagship-pub-num">#${p.num}</div>
                <div>
                  <div class="flagship-pub-title">${escapeHtml(p.title)}</div>
                  <div class="flagship-pub-authors">${formatAuthorsHtml(p.authors)}</div>
                  <div class="flagship-pub-journal">
                    <em>${escapeHtml(p.journal)}</em> (${p.year})
                    ${getJournalImpactBadge(p.journal)}
                    ${p.status && p.link && safeUrl(p.link) !== "#" ? `<span class="flagship-pub-badge">${escapeHtml(p.status)}</span>` : ""}
                  </div>
                </div>
                ${
                  p.link && safeUrl(p.link) !== "#"
                    ? `<a class="flagship-pub-link" href="${escapeHtml(safeUrl(p.link))}" target="_blank" rel="noopener noreferrer">DOI &nearr;</a>`
                    : `<span class="flagship-pub-link" style="opacity:0.65;cursor:default;">${escapeHtml(p.status || "Accepted")}</span>`
                }
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      </section>

      <!-- Band 5: Interactive Lab Platforms + Quote Manifesto + News & Open Positions -->
      <section class="interactive-band reveal-on-scroll">
        <div class="container">
          <div class="interactive-callout-grid">
            <a href="#research" class="callout-card light">
              <div>
                <div class="callout-eyebrow">INTERACTIVE VISUALIZATION · 2014–2026</div>
                <div class="callout-title">Research Chronicle Orbit</div>
                <p class="callout-desc">${
                  ko
                    ? "제1원리 DFT에서 촉매·배터리 계면, 단일원자 촉매, LLM 온톨로지와 범용 MLIP까지 연구실 12년의 진화를 3D 양자 오비탈로 탐색하세요."
                    : "Explore how DI Lab evolved from first-principles DFT to catalysis, batteries, RAG ontologies, and universal MLIPs in a real-time 3D quantum orbit."
                }</p>
              </div>
              <div class="callout-cta">${ko ? "오비탈 탐색하기" : "Open Research Orbit"} &rarr;</div>
            </a>

            <a href="#playground" class="callout-card light">
              <div>
                <div class="callout-eyebrow">3D DIGITAL TWIN · ROOM 101</div>
                <div class="callout-title">Superliminal Meta Laboratory</div>
                <p class="callout-desc">${
                  ko
                    ? "부산대 삼성산학협력관 101호 연구실과 지식그래프·자율합성 로봇팔·AI 배터리 체험존을 1인칭·3인칭 3D 공간에서 직접 체험하세요."
                    : "Step inside our Room 101 digital-twin corridor featuring Knowledge Graph, Cobot Synth, LMO, SAC, and AI Battery interactive stations."
                }</p>
              </div>
              <div class="callout-cta">${ko ? "3D 연구실 입장" : "Enter Virtual Lab"} &rarr;</div>
            </a>
          </div>
        </div>
      </section>

      <div class="quote-strip">
        <div class="container quote-strip-inner">
          <span class="quote-text">&ldquo;${escapeHtml(ko ? curQuote.ko : curQuote.en)}&rdquo;</span>
          <span class="quote-author">&mdash; ${escapeHtml(curQuote.author)}</span>
        </div>
      </div>

      <section class="section reveal-on-scroll" style="padding-top:20px;">
        <div class="container two-col">
          <div class="home-news-panel">
            <div class="band-header" style="margin-bottom:20px;">
              <div>
                <div class="band-eyebrow">${ko ? "연구실 소식 · 수상 및 과제" : "UPDATES · AWARDS & GRANTS"}</div>
                <h2 class="band-title" style="font-size:26px;">${ko ? "최근 소식" : "Recent News"}</h2>
              </div>
              <a href="#news" class="band-link">${ko ? "전체 소식" : "All news"} &rarr;</a>
            </div>
            <ul class="news-mini-list">
              ${latestNews
                .map(
                  (n) => `
                <li class="news-mini-item">
                  <div class="news-mini-meta">${escapeHtml(n.date)} · ${escapeHtml(ko ? n.agency : n.agencyEn || n.agency)}</div>
                  <div class="news-mini-title">${escapeHtml(ko ? n.title : n.titleEn || n.title)}</div>
                </li>
              `
                )
                .join("")}
            </ul>
          </div>

          <div class="open-box">
            <div class="band-eyebrow" style="margin-bottom:8px;">JOIN OUR GROUP</div>
            <h3>Open Positions</h3>
            <p>${escapeHtml(ko ? D.home.openPositionsKo : D.home.openPositionsEn)}</p>
            <div class="open-contact">
              <div><strong>Contact:</strong> <span class="mono">${escapeHtml(D.pi.email)}</span></div>
              <div style="margin-top:8px;"><a href="#location">${ko ? "오시는 길 및 지원 안내" : "Location & How to Contact"} &rarr;</a></div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderMembers() {
    const ko = state.lang === "ko";
    const piDisplayName = ko ? D.pi.nameKo : D.pi.nameEn;
    const piOffice = ko ? D.pi.officeKo || D.pi.office : D.pi.officeEn || D.pi.office;
    const piKeywords = ko ? D.pi.keywordsKo || D.pi.keywordsEn || [] : D.pi.keywordsEn || [];
    const piAwards = getMemberAwards(D.pi);

    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "연구진 소개 · 클릭 시 상세 이력·논문·수상 보기" : "PEOPLE · CLICK ANY PROFILE FOR PUBLICATIONS & HONORS"}</div>
          <h1 class="page-title">${ko ? "멤버" : "Members"}</h1>
          <p class="page-desc">${escapeHtml(
            getPageDesc(
              "members",
              ko,
              "부산대학교 나노에너지공학과 Data Intelligence Lab 연구진입니다. 각 연구원의 사진이나 카드를 클릭하면 학력·이력, 참여 논문, 수상 실적을 확인하실 수 있습니다.",
              "Principal Investigator, graduate and undergraduate researchers, and alumni of Data Intelligence Lab. Select any profile to view full career, publications, and awards."
            )
          )}</p>
          ${
            window.DILabAuth && window.DILabAuth.getHubToken()
              ? `<div class="members-edit-shortcut-row">
                  <button type="button" class="filter-btn" id="members-edit-shortcut-btn">${
                    ko ? "멤버 정보 편집 (조직원)" : "Edit Member Profiles (Org)"
                  } &rarr;</button>
                 </div>`
              : ""
          }
        </div>

        <section class="pi-section" data-member-id="pi" role="button" tabindex="0">
          <div class="pi-photo-wrap">
            <img class="pi-photo" src="${escapeHtml(resolveAsset(D.pi.photo))}" alt="${escapeHtml(piDisplayName)}" referrerpolicy="no-referrer" decoding="async">
          </div>
          <div>
            <div class="pi-role">${escapeHtml(ko ? D.pi.roleKo : D.pi.roleEn)}</div>
            <h2 class="pi-name">${escapeHtml(piDisplayName)} <span class="member-alt-name">${escapeHtml(ko ? D.pi.nameEn : D.pi.nameKo)}</span></h2>
            <div class="pi-affil">${escapeHtml(ko ? D.pi.deptKo : D.pi.deptEn)}</div>
            ${
              piKeywords.length
                ? `<div class="member-tags" style="margin-bottom:14px;">${piKeywords.map((k) => `<span class="member-tag">${escapeHtml(k)}</span>`).join("")}</div>`
                : ""
            }
            <ul class="pi-meta-list">
              <li><strong>${ko ? "이메일" : "Email"}</strong> <span class="mono">${escapeHtml(D.pi.email)}</span></li>
              <li><strong>${ko ? "연구실" : "Office"}</strong> ${escapeHtml(piOffice)}</li>
              <li><strong>${ko ? "성과" : "Metrics"}</strong> ${state.scholarMetrics.works}+ ${ko ? "편 SCI 논문" : "SCI Papers"} &middot; ${state.scholarMetrics.citations.toLocaleString()}+ ${ko ? "피인용" : "Citations"} &middot; h-index ${state.scholarMetrics.hIndex} &middot; ${piAwards.length} ${ko ? "건 수상" : "Honors"}</li>
            </ul>
            <div class="pi-profile-cta">${ko ? "이력 · 대표 논문 · 수상 실적 전체 보기" : "View Full CV, Publications & Honors"} &rarr;</div>
          </div>
        </section>

        ${D.memberGroups
          .map(
            (g, gi) => `
          <section class="member-group">
            <h2 class="group-heading">${escapeHtml(ko ? g.titleKo : g.titleEn)} <span class="group-count">${g.members.length}</span></h2>
            <div class="member-grid">
              ${g.members
                .map((m, mi) => {
                  const dispName = ko ? m.nameKo || m.name : m.name;
                  const altName = ko ? m.name : m.nameKo || "";
                  const dispRole = ko ? m.roleKo || m.role : m.role;
                  const keywords = (ko ? m.keywordsKo || m.keywordsEn || [] : m.keywordsEn || []).slice(0, 3);
                  const pubCnt = getMemberPublications(m).length;
                  const awdCnt = getMemberAwards(m).length;
                  const initials = m.name
                    .split(" ")
                    .map((w) => w[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();
                  return `
                  <article class="member-card" data-member-id="g${gi}-m${mi}" role="button" tabindex="0">
                    ${
                      m.photo
                        ? `<img class="member-photo" src="${escapeHtml(resolveAsset(m.photo))}" alt="${escapeHtml(dispName)}" referrerpolicy="no-referrer" loading="lazy" decoding="async">`
                        : `<div class="member-placeholder">${escapeHtml(initials)}</div>`
                    }
                    <div class="member-body">
                      <div>
                        <div class="member-name">${escapeHtml(dispName)}</div>
                        ${altName ? `<div class="member-subname">${escapeHtml(altName)}</div>` : ""}
                        <div class="member-role">${escapeHtml(dispRole)}</div>
                        ${
                          keywords.length
                            ? `<div class="member-tags">${keywords.map((k) => `<span class="member-tag">${escapeHtml(k)}</span>`).join("")}</div>`
                            : ""
                        }
                      </div>
                      <div class="member-stats-row">
                        <span>${pubCnt} ${ko ? "논문" : "Papers"} &middot; ${awdCnt} ${ko ? "수상" : "Honors"}</span>
                        <span class="member-more-cta">${ko ? "상세 보기" : "Profile"} &rarr;</span>
                      </div>
                    </div>
                  </article>
                `;
                })
                .join("")}
            </div>
          </section>
        `
          )
          .join("")}

        <section class="member-group">
          <h2 class="group-heading">${ko ? "졸업생" : "Alumni"}</h2>
          <div class="alumni-table-wrap">
          <table class="alumni-table">
            <thead>
              <tr>
                <th>${ko ? "이름" : "Name"}</th>
                <th>${ko ? "학위" : "Degree"}</th>
                <th>${ko ? "현 소속" : "Current Affiliation"}</th>
              </tr>
            </thead>
            <tbody>
              ${D.alumni
                .map(
                  (a) => `
                <tr>
                  <td><strong>${escapeHtml(ko ? a.nameKo || a.name : a.name)}</strong></td>
                  <td>${escapeHtml(ko ? a.degreeKo || a.degree : a.degree)}</td>
                  <td>${escapeHtml(ko ? a.positionKo || a.position : a.position)}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
          </div>
        </section>
      </div>
    `;
  }

  function renderResearch() {
    const ko = state.lang === "ko";
    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "연구 분야" : "Research Overview"}</div>
          <h1 class="page-title">Research Areas</h1>
          <p class="page-desc">${escapeHtml(
            getPageDesc(
              "research",
              ko,
              "문헌 데이터 구조화, 로봇 자동화·디지털 트윈 기반 가상 자율실험실, 범용 머신러닝 포텐셜(MLIP) 다중스케일 시뮬레이션, 제1원리 DFT 메커니즘 규명을 통합 수행합니다.",
              "Integrating LLM-enabled data structuring, virtual self-driving laboratory automation, machine learning interatomic potentials, and first-principles DFT analysis."
            )
          )}</p>
        </div>
      </div>

      ${renderOrbitalChronicleSection()}

      <div class="container" style="margin-top:36px;">
        <div class="research-list">
          ${D.researchAreas
            .map((r) => {
              const rTitle = ko ? r.titleKo || r.title : r.title;
              const rDesc = ko ? r.descriptionKo || r.description : r.description;
              const hasMedia = Boolean(r.image || r.video);
              const posterSrc = r.image ? resolveAsset(r.image) : "";
              const videoSrc = r.video ? resolveAsset(r.video) : "";
              return `
              <section>
                <div class="research-block ${hasMedia ? "" : "single-col"}">
                  <div>
                    <div class="research-num">Research Area ${r.num}</div>
                    <h2>${escapeHtml(rTitle)}</h2>
                    <p>${escapeHtml(rDesc)}</p>
                  </div>
                  ${
                    hasMedia
                      ? videoSrc
                        ? `<div class="research-fig" data-cover-img="${escapeHtml(posterSrc)}" data-cover-video="${escapeHtml(videoSrc)}" data-cover-title="Research Area ${escapeHtml(r.num)} · ${escapeHtml(rTitle)}" role="button" tabindex="0"><video src="${escapeHtml(videoSrc)}" poster="${escapeHtml(posterSrc)}" autoplay loop muted playsinline preload="auto" aria-label="${escapeHtml(rTitle)}"></video></div>`
                        : `<div class="research-fig" data-cover-img="${escapeHtml(posterSrc)}" data-cover-title="Research Area ${escapeHtml(r.num)} · ${escapeHtml(rTitle)}" role="button" tabindex="0"><img src="${escapeHtml(posterSrc)}" alt="${escapeHtml(rTitle)}" referrerpolicy="no-referrer" loading="lazy" decoding="async"></div>`
                      : ""
                  }
                </div>
                ${
                  r.subFigures && r.subFigures.length
                    ? `
                  <div class="subfig-grid">
                    ${r.subFigures
                      .map(
                        (sf) => {
                          const sfCap = ko ? sf.captionKo || sf.caption : sf.caption;
                          return `
                      <div class="subfig-card" data-cover-img="${escapeHtml(resolveAsset(sf.image))}" data-cover-title="${escapeHtml(sfCap)}" role="button" tabindex="0">
                        <img src="${escapeHtml(resolveAsset(sf.image))}" alt="${escapeHtml(sfCap)}" referrerpolicy="no-referrer" loading="lazy" decoding="async">
                        <div class="subfig-caption">${escapeHtml(sfCap)}</div>
                      </div>
                    `;
                        }
                      )
                      .join("")}
                  </div>
                `
                    : ""
                }
              </section>
            `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function buildPubResultsHtml() {
    const q = state.pubQuery.trim().toLowerCase();

    const filtered = D.publications.filter((p) => {
      const yearMatch =
        state.pubYear === "all" ||
        (state.pubYear === "earlier" ? p.year <= 2021 : String(p.year) === state.pubYear);
      if (!yearMatch) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.authors.toLowerCase().includes(q) ||
        p.journal.toLowerCase().includes(q)
      );
    });

    const grouped = {};
    filtered.forEach((p) => {
      const key = p.year <= 2021 ? "2021 & Earlier" : String(p.year);
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(p);
    });
    const groupKeys = Object.keys(grouped).sort((a, b) => {
      if (a === "2021 & Earlier") return 1;
      if (b === "2021 & Earlier") return -1;
      return Number(b) - Number(a);
    });

    if (groupKeys.length === 0) {
      return `<p style="color:var(--ink-muted);padding:24px 0;">${
        state.lang === "ko" ? "조건에 맞는 논문이 없습니다." : "No publications matched your filter."
      }</p>`;
    }

    return groupKeys
      .map(
        (gk) => `
        <h2 class="pub-year-heading">${gk === "2021 & Earlier" && state.lang === "ko" ? "2021년 이전" : gk}</h2>
        <ol class="pub-list">
          ${grouped[gk]
            .map(
              (p) => `
            <li class="pub-item">
              <div class="pub-num">${escapeHtml(p.num)}.</div>
              <div>
                <div class="pub-title">${escapeHtml(p.title)}</div>
                <div class="pub-authors">${formatAuthorsHtml(p.authors)}</div>
                <div class="pub-journal">
                  <em>${escapeHtml(p.journal)}</em> (${escapeHtml(p.year)})
                  ${getJournalImpactBadge(p.journal)}
                  ${p.status ? `<span class="pub-badge">${escapeHtml(p.status)}</span>` : ""}
                  ${
                    p.link && safeUrl(p.link) !== "#"
                      ? `<a class="pub-link" href="${escapeHtml(safeUrl(p.link))}" target="_blank" rel="noopener noreferrer">DOI &nearr;</a>`
                      : ""
                  }
                </div>
              </div>
            </li>
          `
            )
            .join("")}
        </ol>
      `
      )
      .join("");
  }

  function renderPublications() {
    const ko = state.lang === "ko";
    const years = ["all", "2026", "2025", "2024", "2023", "2022", "earlier"];

    const totalWorks = D.publications.length;
    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "연구 성과" : "Academic Output"}</div>
          <h1 class="page-title">Publications</h1>
          <p class="page-desc">${escapeHtml(
            getPageDesc(
              "publications",
              ko,
              "2014년부터 현재까지 발표된 전체 {count}편의 SCI 학술 논문(#1–#{count}) 및 선정 저널 표지 목록입니다. 연도 필터와 검색으로 빠르게 찾아보실 수 있습니다.",
              "Complete list of all {count} peer-reviewed journal articles (#1–#{count}, 2014–2026) and selected journal cover artworks.",
              { count: totalWorks }
            )
          )}</p>
        </div>

        <div class="pub-metrics-bar">
          <div class="pub-metric-cell">
            <div class="pub-metric-val">${totalWorks}+</div>
            <div class="pub-metric-lbl">${ko ? "SCI 학술 논문" : "Journal Articles"}</div>
          </div>
          <div class="pub-metric-cell">
            <div class="pub-metric-val" data-metric="citations">${state.scholarMetrics.citations.toLocaleString()}+</div>
            <div class="pub-metric-lbl">${ko ? "누적 피인용 (OpenAlex)" : "Citations (OpenAlex)"}</div>
          </div>
          <div class="pub-metric-cell">
            <div class="pub-metric-val" data-metric="hindex">${state.scholarMetrics.hIndex}</div>
            <div class="pub-metric-lbl">h-index</div>
          </div>
          <div class="pub-metric-cell">
            <div class="pub-metric-val">${D.covers.length}</div>
            <div class="pub-metric-lbl">${ko ? "선정 저널 표지" : "Journal Covers"}</div>
          </div>
        </div>

        <h2 class="group-heading">${ko ? "표지 선정 논문 (Journal Covers)" : "Selected Journal Covers"}</h2>
        ${renderCoverCarouselHtml(false)}

        <div class="filter-bar">
          <div class="year-tabs">
            ${years
              .map(
                (y) => `
              <button type="button" class="filter-btn ${state.pubYear === y ? "active" : ""}" data-pub-year="${y}">
                ${y === "all" ? (ko ? "전체" : "All") : y === "earlier" ? (ko ? "2021년 이전" : "2021 & Earlier") : y}
              </button>
            `
              )
              .join("")}
          </div>
          <input type="search" id="pub-search" class="search-input" placeholder="${
            ko ? "논문 제목, 저자, 저널명 검색..." : "Search title, author, journal..."
          }" value="${escapeHtml(state.pubQuery)}">
        </div>

        <div id="pub-results">${buildPubResultsHtml()}</div>
      </div>
    `;
  }

  function renderSoftware() {
    const ko = state.lang === "ko";
    const activeTool = state.swTool === "kangd3" ? "kangd3" : "atmos";
    const swAtmos = (D.software && D.software.atmos) || {};
    const swKd = (D.software && D.software.kangd3) || {};

    // --- ATMOS data (editable via #admin -> D.software.atmos) ---
    const orgRepoUrl = swAtmos.repoUrl || "https://github.com/dilab-pnu/atmos";
    const authorRepoUrl = swAtmos.secondaryUrl || "https://github.com/polar2251/atmos-studio";
    const pipCmd = swAtmos.pipCmd || `pip install git+${orgRepoUrl}.git`;
    const citeSentence =
      swAtmos.citeSentence ||
      "H. Lee and J. Kang, ATMOS: Atomic Modeling Studio for Scriptable Crystal and Atomistic Visualization, Data Intelligence Lab, Pusan National University (2026), https://github.com/polar2251/atmos-studio";
    const citeBibtex =
      swAtmos.citeBibtex ||
      `@software{lee2026atmos,
  author       = {Lee, Huiyeol and Kang, Joonhee},
  title        = {{ATMOS}: Atomic Modeling Studio for Scriptable Crystal and Atomistic Visualization},
  year         = {2026},
  organization = {Data Intelligence Lab, Pusan National University},
  url          = {https://github.com/polar2251/atmos-studio},
  note         = {Organization mirror: https://github.com/dilab-pnu/atmos}
}`;

    const tabData = {
      gui: {
        labelKo: "데스크탑 GUI",
        labelEn: "Desktop GUI",
        code: `pip install "atmos-studio[gui] @ git+${authorRepoUrl}.git"\natmos gui\n# Windows standalone executable & desktop shortcut:\natmos install-desktop --build-exe`,
        noteKo:
          "CIF · POSCAR · XYZ/extxyz · LAMMPS · .cube/CHGCAR 파일을 끌어다 놓으면 60 Hz OpenGL 3.3 뷰포트와 자동 Blender Cycles 프리뷰로 편집하고, 투명 배경 고해상도 PNG나 Top+Side 2면 그림으로 저장합니다.",
        noteEn:
          "Drag and drop CIF, POSCAR, XYZ/extxyz, LAMMPS, or .cube/CHGCAR files to edit with a 60 Hz OpenGL 3.3 viewport and automatic Blender Cycles preview, then export transparent PNGs or Top+Side panels."
      },
      agent: {
        labelKo: "AI 에이전트 & MCP",
        labelEn: "AI Agent & MCP",
        code: `# Zero-Blender headless 2x2 physics inspection sheet (~100 ms)\natmos look structure.vasp --auto --check\n\n# Start zero-dependency MCP server (Antigravity · Claude Code · Codex · Cursor)\natmos mcp\n\n# Install Agent Skill for external AI tools\natmos install-skill`,
        noteKo:
          "GUI 내 Agent 탭의 자동 구조 진단(FINDINGS), Guide Me 제안 카드, 참고 그림(Ctrl+V) 스타일 복제, 연구 프로필 기억으로 그림을 완성하며, 외부 AI 도구는 atmos look과 atmos mcp로 직접 연동됩니다.",
        noteEn:
          "Use automatic Structure Findings, interactive Guide Me cards, Ctrl+V reference style cloning, and Research Profile memory inside the GUI Agent tab, or connect external AI tools via atmos look and atmos mcp."
      },
      cli: {
        labelKo: "CLI 일괄 · 패널 조합",
        labelEn: "Batch CLI & Compose",
        code: `# Validate strict v1.0 style/view schemas & render with Cycles\natmos validate --strict style.json view.json\natmos render structure.extxyz --style style.json --view view.json -o fig.png\n\n# Stitch multi-panel (a)-(d) figures with locked camera & scale (no Blender)\natmos compose ./traj_frames/ --layout 2x2 -o panel_300dpi.png`,
        noteKo:
          "v1.0 스키마로 검증된 .style.json · .view.json을 여러 구조와 궤적에 일괄 적용하거나, atmos patch 1줄 편집과 atmos compose 멀티패널 조합으로 논문 그림을 자동 생성합니다.",
        noteEn:
          "Reuse schema-validated .style.json and .view.json files across structures and trajectories, apply 1-line atmos patch edits, or stitch aligned (a)–(d) multi-panel figures headlessly with atmos compose."
      },
      addon: {
        labelKo: "Blender 애드온",
        labelEn: "Blender Add-on",
        code: `# Install 'Atomic Studio' sidebar panel into Blender 4.x / 5.x\natmos install-addon\n\n# Or export a ZIP archive for manual installation\natmos install-addon --zip atmos_studio.zip`,
        noteKo:
          "Blender 사이드바(N)에 'Atomic Studio' 패널을 추가해, 기존 Blender 작업 환경 안에서 원자구조를 바로 불러오고 편집할 수 있습니다.",
        noteEn:
          "Adds an 'Atomic Studio' panel to Blender's Sidebar (N) so you can import and style atomic structures directly inside your Blender scenes."
      }
    };
    const activeTab = tabData[state.swTab] || tabData.gui;

    const features =
      Array.isArray(swAtmos.features) && swAtmos.features.length
        ? swAtmos.features
        : [
            {
              kicker: "REAL-TIME 3D & CYCLES PARITY",
              titleKo: "OpenGL 3.3 실시간 뷰포트 ↔ Blender Cycles 자동 프리뷰",
              titleEn: "Live OpenGL 3.3 Viewport ↔ Blender Cycles Parity",
              descKo:
                "POSCAR, CIF, XYZ/extxyz, LAMMPS, .cube 파일을 창에 끌어다 놓으면 60 Hz로 부드럽게 회전·측정하고, 화면을 멈추면 논문용 Blender Cycles 프리뷰가 자동 업데이트됩니다(IoU ≥ 0.97 정합).",
              descEn:
                "Drop POSCAR, CIF, XYZ/extxyz, LAMMPS, or .cube files to orbit and measure at 60 Hz, with automatic Blender Cycles raytraced previews matched to sub-pixel parity (IoU ≥ 0.97)."
            },
            {
              kicker: "VOLUMETRICS, VECTORS & POLYHEDRA",
              titleKo: "전하밀도 등치면(Δρ) · 3D 힘 벡터 · 배위 다면체",
              titleEn: "Charge-Density Isosurfaces, 3D Forces & Polyhedra",
              descKo:
                "Gaussian .cube와 VASP CHGCAR에서 양/음 전하밀도 등치면을 순수 NumPy Marching Cubes로 추출하고, MLIP 힘·자기모멘트 3D 화살표, 베벨 배위 다면체, 원자별 재질·발광·심도(Bokeh)를 정밀 제어합니다.",
              descEn:
                "Extract dual ± charge-density isosurfaces from .cube and CHGCAR via pure-NumPy Marching Cubes, render 3D MLIP force/magmom vector arrows, beveled polyhedra, per-atom finishes, atom glow, and Bokeh DoF."
            },
            {
              kicker: "AI-LED STUDIO AGENT & GUIDE ME",
              titleKo: "AI 주도 스튜디오 에이전트 (FINDINGS · Guide Me · Ref)",
              titleEn: "AI-Led Studio Agent, Guide Me & Style Cloning",
              descKo:
                "흡착물·표면층·단일원자 활성점(CoN₄)·고힘 원자를 50 ms 이내 자동 진단하고, 맞춤형 Guide Me 제안 카드, 참고 그림(Ctrl+V) 스타일 복제, 연구 프로필 기억, 1단계 Ctrl+Z 되돌리기를 제공합니다.",
              descEn:
                "Auto-detects adsorbates, surface layers, SAC metal centers (CoN₄), and high-force atoms in < 50 ms, then drives tailored Guide Me proposal cards, Ctrl+V reference style cloning, and Research Profile memory with 1-step Ctrl+Z undo."
            },
            {
              kicker: "HEADLESS LOOK, MCP & MULTI-PANEL",
              titleKo: "헤드리스 atmos look · MCP 서버 · 멀티패널 조합",
              titleEn: "Zero-Blender atmos look, MCP & Multi-Panel Export",
              descKo:
                "Blender 없는 Linux/HPC 환경에서도 atmos look --auto --check로 2×2 물리 진단 시트를 생성하고, atmos mcp로 외부 AI 도구와 연동하며, 300–600 DPI PNG·Top+Side·atmos compose 멀티패널을 일괄 출력합니다.",
              descEn:
                "Generate 2×2 physics-annotated inspection sheets headlessly via atmos look --auto --check without Blender, connect Antigravity/Claude/Codex/Cursor via atmos mcp, and export 300–600 DPI PNGs, Top+Side views, or multi-panel figures."
            }
          ];

    const gallery = [
      {
        src: `assets/atmos_chgdiff.webp?v=${ASSET_VER}`,
        title: "CO / Pt(111) Δρ Charge-Density Isosurface",
        subKo: "Gaussian .cube · 양/음 등치면 ±0.015 e/Bohr³ · Cycles 투명 그림자",
        subEn: "Volumetric .cube · Dual ±0.015 e/Bohr³ lobes · Transparent Shadow",
        dark: false
      },
      {
        src: `assets/atmos_forces.webp?v=${ASSET_VER}`,
        title: "CO / Pt(111) MLIP 3D Force Vectors",
        subKo: "3D 힘 벡터 화살표 (teal_burgundy) · 하이브리드 VdW + Ball & Stick",
        subEn: "Synchronized 3D force arrows · Hybrid VdW slab + Ball & Stick CO",
        dark: false
      },
      {
        src: `assets/atmos_look.webp?v=${ASSET_VER}`,
        title: "Headless atmos look (2×2 Physics Sheet)",
        subKo: "Blender 없이 Top/Side/Iso/Focus 2×2 시트 + PBC 물리 오류 진단",
        subEn: "Zero-Blender 2×2 Top/Side/Iso/Focus sheet + PBC diagnostics",
        dark: true
      },
      {
        src: `assets/atmos_agent_gui.webp?v=${ASSET_VER}`,
        title: "AI-Led Studio Agent (FINDINGS + Guide Me)",
        subKo: "CoN₄ 활성점 자동 감지 · Guide Me 제안 카드 · 참고 그림 스타일 복제",
        subEn: "Auto-detected CoN₄ active site · Guide Me cards · Ref style cloning",
        dark: true
      }
    ];

    const specimenPacks = [
      {
        id: "01_li2mno3_c2m",
        badge: "01 · Chem. Mater. 2024",
        titleKo: "단사정계 Li₂MnO₃ (C2/m) 다면체 슬랩",
        titleEn: "Monoclinic Li₂MnO₃ (C2/m) Slab",
        img: `assets/home_q3.webp?v=${ASSET_VER}`,
        coverTitle: "01 — Monoclinic Li2MnO3 (C2/m) rendered by ATMOS",
        descKo: "Wyckoff 사이트별 Li(4h/2c/2b) 색상 분리, 베벨 처리된 유리 질감 MnO₆ 배위 다면체, 엣지 실린더·내부 결합선을 그대로 재현합니다.",
        descEn: "Reproduces Wyckoff Li(4h/2c/2b) site colors, beveled glossy MnO₆ polyhedra with edge cylinders, and PERSP f/3.2 depth-of-field.",
        cli: "atmos render 01_li2mno3_c2m.extxyz --style 01_li2mno3_c2m.style.json --view 01_li2mno3_c2m.view.json --no-cell -o li2mno3.png",
        zipUrl: "examples/atmos/01_li2mno3_c2m.zip",
        files: [
          { label: ".extxyz", href: "examples/atmos/01_li2mno3_c2m/01_li2mno3_c2m.extxyz" },
          { label: ".cif", href: "examples/atmos/01_li2mno3_c2m/01_li2mno3_unitcell.cif" },
          { label: "style.json", href: "examples/atmos/01_li2mno3_c2m/01_li2mno3_c2m.style.json" },
          { label: "view.json", href: "examples/atmos/01_li2mno3_c2m/01_li2mno3_c2m.view.json" }
        ]
      },
      {
        id: "02_lips_synthesis_md",
        badge: "02 · Chem. Eng. J. 2026",
        titleKo: "Li₂S + PₓSᵧ 반응성 용융 합성 MD",
        titleEn: "Li₂S + PₓSᵧ Synthesis MD",
        img: `assets/home_argyrodite.webp?v=${ASSET_VER}`,
        coverTitle: "02 — Li2S + PxSy Synthesis MD rendered by ATMOS",
        descKo: "결정질 Li₂S 나노결정과 용융 PₓSᵧ 클러스터의 사이트별 색상·크기 구분, 선택적 P–S 결합 컷오프, 원근 DoF 보케를 구현합니다.",
        descEn: "Site-differentiated crystalline Li₂S + melted PₓSᵧ oligomers, selective P–S bond cutoffs, and soft 3-point PERSP bokeh lighting.",
        cli: "atmos render 02_lips_synthesis_md.extxyz --style 02_lips_synthesis_md.style.json --view 02_lips_synthesis_md.view.json --no-cell -o lips_md.png",
        zipUrl: "examples/atmos/02_lips_synthesis_md.zip",
        files: [
          { label: ".extxyz", href: "examples/atmos/02_lips_synthesis_md/02_lips_synthesis_md.extxyz" },
          { label: "style.json", href: "examples/atmos/02_lips_synthesis_md/02_lips_synthesis_md.style.json" },
          { label: "view.json", href: "examples/atmos/02_lips_synthesis_md/02_lips_synthesis_md.view.json" }
        ]
      },
      {
        id: "03_con4_graphene_sac",
        badge: "03 · Nanoscale 2026",
        titleKo: "평면형 Co–N₄ / 그래핀 단일원자 촉매",
        titleEn: "Planar Co–N₄ / Graphene SAC",
        img: `assets/home_sac.webp?v=${ASSET_VER}`,
        coverTitle: "03 — Planar Co-N4 Single-Atom Catalyst rendered by ATMOS",
        descKo: "중심 Co 원자의 방사형 발광 헤일로·핀 스팟라이트, 구 표면 기준 이색 결합 분할(bicolor_split: surface), 쌍별 결합 두께를 포함합니다.",
        descEn: "Radial Co emitter halo + pin spotlight, surface-balanced bicolor bonds (bicolor_split: surface), and pair-specific C–H/Co–N bond radii.",
        cli: "atmos render 03_con4_graphene_sac.extxyz --style 03_con4_graphene_sac.style.json --view 03_con4_graphene_sac.view.json --no-cell -o con4_sac.png",
        zipUrl: "examples/atmos/03_con4_graphene_sac.zip",
        files: [
          { label: ".extxyz", href: "examples/atmos/03_con4_graphene_sac/03_con4_graphene_sac.extxyz" },
          { label: "style.json", href: "examples/atmos/03_con4_graphene_sac/03_con4_graphene_sac.style.json" },
          { label: "view.json", href: "examples/atmos/03_con4_graphene_sac/03_con4_graphene_sac.view.json" }
        ]
      }
    ];

    // --- KANG-D3 data (editable via #admin -> D.software.kangd3) ---
    const kdRepoUrl = swKd.repoUrl || "https://github.com/dilab-pnu/KANG-D3";
    const kdZenodoUrl = swKd.secondaryUrl || "https://doi.org/10.5281/zenodo.24855088";
    const kdPipCmd = swKd.pipCmd || `pip install "git+${kdRepoUrl}.git"`;
    const kdCiteSentence =
      swKd.citeSentence ||
      "H. Lee, U. H. Lee, and J. Kang, KANG-D3: Kernel-Accelerated, N-linear GPU DFT-D3 for LAMMPS and Python (v0.1.2), Zenodo (2026), https://doi.org/10.5281/zenodo.24855088";
    const kdCiteBibtex =
      swKd.citeBibtex ||
      `@software{lee2026kangd3,
  author       = {Lee, Huiyeol and Lee, Un Hwan and Kang, Joonhee},
  title        = {{KANG-D3}: Kernel-Accelerated, N-linear GPU DFT-D3 for LAMMPS and Python},
  version      = {0.1.2},
  year         = {2026},
  publisher    = {Zenodo},
  doi          = {10.5281/zenodo.24855088},
  url          = {https://github.com/dilab-pnu/KANG-D3}
}`;

    const kdTabData = {
      python: {
        labelKo: "Python & ASE (pip)",
        labelEn: "Python & ASE (pip)",
        code: `${kdPipCmd}\n\nfrom kangd3 import D3, KangD3Calculator\nd3 = D3(damping="bj", functional="pbe", device="gpu")\nr = d3.compute(numbers, positions, cell, pbc=True)      # energy, forces, stress\nf = d3.compute(numbers, positions, cell, pbc=True, energy=False)  # forces-only\n\n# ASE calculator (pass atm=True for 3-body Axilrod-Teller-Muto)\natoms.calc = KangD3Calculator(damping="bj", functional="pbe", atm=False)`,
        noteKo:
          "pip 한 줄로 libkangd3.so를 빌드하고 Python 함수나 ASE Calculator(KangD3Calculator)로 에너지·힘·응력을 계산합니다. GPU가 없는 로그인 노드에서는 CUDAARCHS=89처럼 아키텍처만 지정해 빌드하면 됩니다.",
        noteEn:
          "A single pip install builds libkangd3.so and exposes both the Python API and ASE KangD3Calculator. On GPU-less login nodes, set CUDAARCHS=<arch> (for example, 89 for Ada or 120 for Blackwell)."
      },
      lammps: {
        labelKo: "LAMMPS (pair_style d3/kang)",
        labelEn: "LAMMPS (pair_style d3/kang)",
        code: `git clone --depth 1 https://github.com/lammps/lammps.git\ngit clone ${kdRepoUrl}.git\nbash KANG-D3/install.sh lammps\n\ncd lammps && cmake -S cmake -B build -D CMAKE_BUILD_TYPE=Release -D CMAKE_CUDA_ARCHITECTURES=89 -D PKG_MOLECULE=ON -D BUILD_MPI=ON\ncmake --build build -j 8 && ./build/lmp -h | grep d3/kang`,
        noteKo:
          "install.sh로 LAMMPS 소스에 d3/kang을 패치한 뒤 입력 스크립트에 pair_style d3/kang bj pbe를 넣으면 GPU에서 바로 돌아갑니다. 기본값은 mixed 정밀도와 자동 튜닝이고 비열역학 스텝에서는 힘 전용(NOEV) 커널이 자동 선택됩니다.",
        noteEn:
          "Patch a LAMMPS source tree with install.sh and add pair_style d3/kang bj pbe to your input script. Mixed precision, live autotuning, and forces-only evaluation on non-thermo steps are active by default."
      },
      mlip: {
        labelKo: "MLIP + D3 결합",
        labelEn: "MLIP + D3 Coupling",
        code: `# Combine MACE / Symmetrix-XL / Kokkos ML-IAP / SevenNet with GPU DFT-D3\npair_style hybrid/overlay symmetrix/mace/kk ... d3/kang bj pbe\npair_coeff * * symmetrix/mace/kk model.json Cr Mn Fe Co Ni\npair_coeff * * d3/kang Cr Mn Fe Co Ni`,
        noteKo:
          "pair_style hybrid/overlay로 MACE·Symmetrix·SevenNet 같은 MLIP 위에 d3/kang 분산 보정을 그대로 얹습니다. 11만~13만 원자 MD에서도 추가 VRAM은 0–70 MiB에 그칩니다.",
        noteEn:
          "Combine d3/kang with MACE, Symmetrix, or SevenNet through LAMMPS pair_style hybrid/overlay. At 112k–131k atoms, two-body mixed D3 adds 11.9–13.9% step time and 0–70 MiB of VRAM."
      },
      clib: {
        labelKo: "C 라이브러리 (libkangd3.so)",
        labelEn: "C Library (libkangd3.so)",
        code: `cmake -S lib -B build-lib -D CMAKE_CUDA_ARCHITECTURES=89\ncmake --build build-lib -j          # builds libkangd3.so\nexport PYTHONPATH=$PWD/python\n\n# Verify accuracy against simple-dftd3:\npython3 python/tests/test_kangd3.py gpu`,
        noteKo:
          "자체 C·C++·Fortran 시뮬레이션 코드에 libkangd3.so와 lib/kangd3.h를 링크해 D3 에너지·힘·응력을 직접 호출합니다. 내장 테스트로 simple-dftd3와의 수치 정합성도 바로 검증합니다.",
        noteEn:
          "Link libkangd3.so against custom C, C++, or Fortran codes via lib/kangd3.h, then run python/tests/test_kangd3.py to verify agreement with simple-dftd3."
      }
    };
    const activeKdTab = kdTabData[state.kdTab] || kdTabData.python;

    const kdFeatures =
      Array.isArray(swKd.features) && swKd.features.length
        ? swKd.features
        : [
            {
              kicker: "MILLION-ATOM SCALE",
              titleKo: "이웃 리스트 없는 셀 순회 · 105만 원자 697 MiB",
              titleEn: "Cell-Indexed Traversal Past 1M Atoms",
              descKo:
                "쌍별 이웃 리스트를 메모리에 올리지 않아 기존 GPU D3 코드가 OOM으로 멈추는 수십만~105만 원자 시스템도 끝까지 계산합니다. RTX 4090 기준 105만 원자 1스텝이 204–432 ms(mixed)이며 피크 VRAM은 697 MiB 이하입니다.",
              descEn:
                "Skipping materialized pair lists lets a single 24 GB GPU run 1,048,576 atoms where pair-list codes hit OOM. On an RTX 4090, mixed-precision two-body steps finish in 204–432 ms with peak VRAM at 397–697 MiB (397–879 MiB in fp64)."
            },
            {
              kicker: "MLIP COUPLING",
              titleKo: "MACE · SevenNet · Symmetrix와 바로 결합",
              titleEn: "Direct Coupling with MACE, SevenNet, and Symmetrix",
              descKo:
                "LAMMPS의 pair_style hybrid/overlay에 d3/kang 한 줄만 추가하면 범용 MLIP에 반데르발스 보정이 붙습니다. 11만~13만 원자 MACE-MPA-0 MD 기준 스텝 시간 증가는 11.9–13.9%, 추가 VRAM은 0–70 MiB 수준입니다.",
              descEn:
                "Add d3/kang to LAMMPS pair_style hybrid/overlay to run dispersion alongside MACE, Symmetrix, or SevenNet. Across 112k–131k atom MACE-MPA-0 NVE runs, two-body mixed D3 adds 11.9–13.9% step time and 0–70 MiB on top of the 8.7–11.1 GiB MLIP footprint."
            },
            {
              kicker: "ACCURACY & 3-BODY ATM",
              titleKo: "표준 DFT-D3 정합 · 전 댐핑 & 3체 ATM 지원",
              titleEn: "Reference Parity, All Dampings, and Tiled ATM",
              descKo:
                "simple-dftd3 대비 fp64 오차가 1.63×10⁻⁹ eV/atom 이하(mixed vs fp64는 7.49×10⁻⁸ eV/atom 이하)로 맞습니다. BJ·Zero·BJM·ZeroM 댐핑과 주요 범함수, 비주기·삼사정계 셀, 선택적 3체 ATM(three_body yes)과 힘 전용 모드(NOEV)까지 지원합니다.",
              descEn:
                "System-scale fp64 energies agree with simple-dftd3 within 1.63e-9 eV/atom (mixed vs. fp64 within 7.49e-8 eV/atom up to 1.05M atoms). Supports BJ, Zero, BJM, and ZeroM dampings, major functionals, triclinic and non-periodic cells, forces-only evaluation, and optional tiled three-body ATM."
            },
            {
              kicker: "LIVE AUTOTUNING & APIS",
              titleKo: "실행 중 자동 튜닝 & 4가지 인터페이스",
              titleEn: "Live Cross-GPU Autotuning Across Four Interfaces",
              descKo:
                "첫 스텝들에서 실제 에너지·힘을 계산하면서 스레드 수와 셀 크기를 자동으로 찾습니다. RTX 4090·A6000·RTX PRO 6000 Blackwell에서 오라클 대비 중앙값 1.001–1.003배 속도를 냅니다. 같은 CUDA 엔진을 LAMMPS·Python·ASE·C 라이브러리에서 그대로 씁니다.",
              descEn:
                "A dual-anchor autotuner picks thread count and cell width during live MD steps, reaching 1.001–1.003x of oracle runtime (median) across RTX 4090, A6000, and RTX PRO 6000 Blackwell. Use the same CUDA engine from LAMMPS, Python, ASE, or the C API."
            }
          ];

    const kdBenchmarks = [
      {
        src: `assets/kangd3_lammps.webp?v=${ASSET_VER}`,
        title: "LAMMPS Two-Body Speed (up to 1.05M Atoms)",
        subKo: "RTX 4090 기준 105만 원자 204–432 ms/스텝 (Al-알케인·물·CrMnFeCoNi HEA, mixed)",
        subEn: "204–432 ms/step at 1,048,576 atoms on RTX 4090 across Al-alkane, water, and HEA (mixed)"
      },
      {
        src: `assets/kangd3_memory.webp?v=${ASSET_VER}`,
        title: "GPU Memory & Maximum System Reach",
        subKo: "105만 원자에서 397–697 MiB(mixed) / 397–879 MiB(fp64) 유지, 타 GPU 코드 OOM 구간 돌파",
        subEn: "397–697 MiB (mixed) and 397–879 MiB (fp64) at 1.05M atoms, past the OOM limits of pair-list codes"
      },
      {
        src: `assets/kangd3_atm.webp?v=${ASSET_VER}`,
        title: "Three-Body ATM Dispersion Scaling",
        subKo: "11만~13만 원자 3체 ATM 2.10–5.26초/스텝(LAMMPS), 437–607 MiB VRAM (LASP-D3 대비 107–253배)",
        subEn: "2.10–5.26 s/step (LAMMPS) at 112k–131k atoms in 437–607 MiB VRAM (107–253x faster than LASP-D3 ATM)"
      },
      {
        src: `assets/kangd3_mace.webp?v=${ASSET_VER}`,
        title: "Coupled MACE-MPA-0 MD Overhead",
        subKo: "11만~13만 원자 MACE-MPA-0 MD 결합 시 2B +11.9–13.9% 시간, 추가 VRAM 0–70 MiB",
        subEn: "+11.9–13.9% step time and 0–70 MiB extra VRAM on 112k–131k atom MACE-MPA-0 NVE MD"
      }
    ];

    const kdLogoMark = `<img src="assets/kangd3_logo.webp?v=${ASSET_VER}" alt="KANG-D3 Icon" class="sw-app-icon">`;

    const atmosBodyHtml = `
        <section class="sw-hero-card">
          <div>
            <div class="sw-title-row">
              <img src="assets/atmos_logo.webp?v=${ASSET_VER}" alt="ATMOS Icon" class="sw-app-icon">
              <div>
                <h2 class="sw-app-name">${escapeHtml(swAtmos.name || "ATMOS")} <span style="font-weight:500;font-size:0.62em;color:#94a3b8;">· ${escapeHtml(swAtmos.subtitle || "Atomic Modeling Studio")}</span></h2>
                <div class="sw-badge-row">
                  <span class="sw-badge">${escapeHtml(swAtmos.version || "v1.0.0")}</span>
                  <span class="sw-badge">${escapeHtml(swAtmos.license || "MIT License")}</span>
                  <span class="sw-badge muted">${escapeHtml(swAtmos.badge3 || "GUI · CLI · MCP · Blender")}</span>
                  <span class="sw-badge muted">${escapeHtml(swAtmos.badge4 || "AI-Led Studio Agent")}</span>
                </div>
              </div>
            </div>

            <p class="sw-hero-desc">${escapeHtml(
              ko
                ? swAtmos.heroDescKo ||
                    "VASP(POSCAR), CIF, XYZ, LAMMPS 파일을 끌어다 놓으면 3D 화면에서 바로 돌려보고, 재질·다면체·조명·심도(Bokeh)를 조절해 투명 배경 논문용 고해상도 PNG로 저장하는 원자구조 시각화 스튜디오입니다. 자연어 AI 제어와 CLI 일괄 렌더링도 지원합니다."
                : swAtmos.heroDescEn ||
                    "Drop VASP (POSCAR), CIF, XYZ, or LAMMPS files to inspect in 3D, tune materials, polyhedra, lighting, and depth of field, and export publication-grade transparent PNGs—via desktop GUI, natural-language AI, or batch CLI."
            )}</p>

            <div class="sw-cmd-bar">
              <code>${escapeHtml(pipCmd)}</code>
              <button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(pipCmd)}">${ko ? "복사" : "Copy"}</button>
            </div>

            <div class="sw-cta-row">
              <a href="${escapeHtml(safeUrl(orgRepoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-primary">DI Lab GitHub &nearr;</a>
              <a href="${escapeHtml(safeUrl(authorRepoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-obsidian-secondary">${escapeHtml(swAtmos.secondaryLabel || "Author Repo (polar2251/atmos-studio)")} &nearr;</a>
            </div>
          </div>

          <div class="sw-gui-frame" data-cover-img="assets/atmos_gui.webp?v=${ASSET_VER}" data-cover-title="ATMOS — Atomic Modeling Studio" role="button" tabindex="0">
            <img src="assets/atmos_gui.webp?v=${ASSET_VER}" alt="ATMOS Desktop Studio Screenshot">
            <div class="sw-gui-caption">
              <span>atmos gui · Desktop Studio</span>
              <span>${ko ? "클릭해 확대" : "Click to enlarge"}</span>
            </div>
          </div>
        </section>

        <div class="sw-req-strip">
          <div class="sw-req-cell">
            <div class="sw-req-lbl">Input Formats</div>
            <div class="sw-req-val">POSCAR · CIF · XYZ · LAMMPS · .cube</div>
          </div>
          <div class="sw-req-cell">
            <div class="sw-req-lbl">Physics &amp; Export</div>
            <div class="sw-req-val">Δρ Iso · 3D Forces · PNG · Multi-Panel</div>
          </div>
          <div class="sw-req-cell">
            <div class="sw-req-lbl">Interfaces</div>
            <div class="sw-req-val">Desktop GUI · Headless CLI · MCP · Blender</div>
          </div>
          <div class="sw-req-cell">
            <div class="sw-req-lbl">AI Studio Agent</div>
            <div class="sw-req-val">Guide Me · Ref Clone · Gemini · Codex · Claude</div>
          </div>
        </div>

        <section class="sw-workflow-card">
          <h2 class="group-heading" style="margin-top:0;">${ko ? "설치 및 실행 가이드 (4가지 워크플로우)" : "Installation & Usage Workflows"}</h2>
          <div class="sw-tabs" role="tablist" aria-label="ATMOS workflows">
            ${Object.entries(tabData)
              .map(
                ([key, item]) => `
              <button type="button" role="tab" aria-selected="${state.swTab === key}" class="filter-btn ${state.swTab === key ? "active" : ""}" data-sw-tab="${key}">
                ${escapeHtml(ko ? item.labelKo : item.labelEn)}
              </button>`
              )
              .join("")}
          </div>
          <pre class="sw-code-block"><code>${escapeHtml(activeTab.code)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(activeTab.code)}">${ko ? "복사" : "Copy"}</button></pre>
          <p style="margin:12px 0 0;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${escapeHtml(ko ? activeTab.noteKo : activeTab.noteEn)}</p>
        </section>

        <h2 class="group-heading">${ko ? "주요 기능" : "Core Capabilities"}</h2>
        <div class="sw-feature-grid">
          ${features
            .map(
              (f) => `
            <div class="sw-feature-card">
              <div class="sw-feature-kicker">${escapeHtml(f.kicker)}</div>
              <h3 class="sw-feature-title">${escapeHtml(ko ? f.titleKo : f.titleEn)}</h3>
              <p class="sw-feature-desc">${escapeHtml(ko ? f.descKo : f.descEn)}</p>
            </div>`
            )
            .join("")}
        </div>

        <section class="sw-packs-section" id="sw-specimen-packs">
          <div class="sw-packs-head">
            <div>
              <h2 class="group-heading" style="margin:0 0 6px;">${
                ko ? "홈 스페시맨 100% 재현 예제 패키지 (다운로드)" : "Reproducible Hero Specimen Packs"
              }</h2>
              <p class="sw-packs-sub">${
                ko
                  ? "메인 페이지의 3가지 원자구조 그림은 모두 아래 배포 파일(.extxyz + .style.json + .view.json)을 ATMOS로 직접 렌더링한 결과물입니다. ZIP을 받아 .extxyz 파일을 GUI 창에 끌어다 놓거나 아래 1줄 CLI 명령으로 똑같이 재현할 수 있습니다."
                  : "All three specimen figures on our homepage were rendered directly with ATMOS from these public bundles. Download any pack and drag its .extxyz file onto the Desktop GUI window (companion style/view JSON auto-loads) or run the 1-line CLI command."
              }</p>
            </div>
            <a href="examples/atmos/dilab_atmos_specimens_all.zip" download class="btn-primary sw-pack-all-btn">
              ${ko ? "전체 3종 번들 (.zip)" : "Download All 3 Packs (.zip)"} &darr;
            </a>
          </div>

          <div class="sw-pack-grid">
            ${specimenPacks
              .map(
                (p) => `
              <article class="sw-pack-card">
                <div class="sw-pack-thumb" data-cover-img="${escapeHtml(p.img)}" data-cover-title="${escapeHtml(p.coverTitle)}" role="button" tabindex="0">
                  <img src="${escapeHtml(p.img)}" alt="${escapeHtml(ko ? p.titleKo : p.titleEn)}" loading="lazy">
                  <span class="sw-pack-badge">${escapeHtml(p.badge)}</span>
                </div>
                <div class="sw-pack-body">
                  <h3 class="sw-pack-title">${escapeHtml(ko ? p.titleKo : p.titleEn)}</h3>
                  <p class="sw-pack-desc">${escapeHtml(ko ? p.descKo : p.descEn)}</p>
                  <div class="sw-pack-cli">
                    <code>${escapeHtml(p.cli)}</code>
                    <button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(p.cli)}">${ko ? "복사" : "Copy"}</button>
                  </div>
                  <div class="sw-pack-actions">
                    <a href="${escapeHtml(p.zipUrl)}" download class="sim-btn sw-pack-zip-btn">${ko ? "예제 ZIP 받기" : "Download ZIP"} &darr;</a>
                    <div class="sw-pack-files">
                      ${p.files
                        .map(
                          (f) => `<a href="${escapeHtml(f.href)}" download class="sw-file-pill">${escapeHtml(f.label)}</a>`
                        )
                        .join("")}
                    </div>
                  </div>
                </div>
              </article>`
              )
              .join("")}
          </div>
        </section>

        <h2 class="group-heading">${ko ? "기능 & 렌더링 쇼케이스" : "Feature & Render Showcase"}</h2>
        <div class="sw-gallery-grid">
          ${gallery
            .map(
              (g) => `
            <div class="sw-gallery-card${g.dark ? " sw-gallery-card-dark" : ""}" data-cover-img="${escapeHtml(g.src)}" data-cover-title="${escapeHtml(g.title)}" role="button" tabindex="0">
              <img src="${escapeHtml(g.src)}" alt="${escapeHtml(g.title)}" loading="lazy">
              <div class="sw-gallery-cap">
                <div>${escapeHtml(g.title)}</div>
                <div class="sw-gallery-sub">${escapeHtml(ko ? g.subKo : g.subEn)}</div>
              </div>
            </div>`
            )
            .join("")}
        </div>

        <section class="sw-workflow-card" style="margin-top:28px;">
          <h2 class="group-heading" style="margin-top:0;">${ko ? "논문 인용 안내 (How to Cite ATMOS)" : "Citation (How to Cite ATMOS)"}</h2>
          <p style="margin:0 0 12px;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${
            ko
              ? "연구·논문 그림 작성이나 구조 시각화에 ATMOS를 사용하신 경우, 아래와 같이 인용해 주시기 바랍니다:"
              : "If you use ATMOS in a scientific publication or figure preparation, please cite:"
          }<br><em style="color:var(--ink);">${escapeHtml(citeSentence)}</em></p>
          <pre class="sw-code-block"><code>${escapeHtml(citeBibtex)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(citeBibtex)}">${ko ? "복사" : "Copy"}</button></pre>
        </section>
    `;

    const kangd3BodyHtml = `
        <section class="sw-hero-card">
          <div>
            <div class="sw-title-row">
              ${kdLogoMark}
              <div>
                <h2 class="sw-app-name">${escapeHtml(swKd.name || "KANG-D3")} <span style="font-weight:500;font-size:0.60em;color:#94a3b8;">· ${escapeHtml(swKd.subtitle || "GPU DFT-D3 Engine")}</span></h2>
                <div class="sw-badge-row">
                  <span class="sw-badge">${escapeHtml(swKd.version || "v0.1.2")}</span>
                  <span class="sw-badge">${escapeHtml(swKd.license || "GPL-2.0")}</span>
                  <span class="sw-badge muted">${escapeHtml(swKd.badge3 || "LAMMPS · Python / ASE · C")}</span>
                  <span class="sw-badge muted">${escapeHtml(swKd.badge4 || "Zenodo DOI")}</span>
                </div>
              </div>
            </div>

            <p class="sw-hero-desc">${escapeHtml(
              ko
                ? swKd.heroDescKo ||
                    "LAMMPS와 Python/ASE에서 쓰는 단일 GPU용 DFT-D3 분산 보정 엔진입니다. 이웃 리스트를 따로 저장하지 않고 공간 셀 순회로 계산해 105만 원자 규모에서도 GPU 메모리가 697 MiB(mixed) 이하에 머뭅니다. MACE·Symmetrix·SevenNet 같은 머신러닝 포텐셜(MLIP)에 pair_style hybrid/overlay로 바로 결합됩니다. 선택적 3체 ATM 분산과 자동 커널 튜닝도 기본으로 켜져 있습니다."
                : swKd.heroDescEn ||
                    "KANG-D3 computes real-space DFT-D3 dispersion on a single NVIDIA GPU for LAMMPS, Python/ASE, and C. Spatial cell traversal replaces pair-list storage, holding two-body memory at 397–697 MiB (mixed) and 397–879 MiB (fp64) past one million atoms. It couples directly to MACE, Symmetrix, and SevenNet via hybrid/overlay, with optional three-body ATM dispersion and live GPU autotuning enabled by default."
            )}</p>

            <div class="sw-cmd-bar">
              <code>${escapeHtml(kdPipCmd)}</code>
              <button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(kdPipCmd)}">${ko ? "복사" : "Copy"}</button>
            </div>

            <div class="sw-cta-row">
              <a href="${escapeHtml(safeUrl(kdRepoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-primary">GitHub (dilab-pnu/KANG-D3) &nearr;</a>
              <a href="${escapeHtml(safeUrl(kdZenodoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-obsidian-secondary">${escapeHtml(swKd.secondaryLabel || "Zenodo Archive (v0.1.2 DOI)")} &nearr;</a>
            </div>
          </div>

          <div class="sw-gui-frame sw-gui-frame-light" data-cover-img="assets/kangd3_arch.webp?v=${ASSET_VER}" data-cover-title="KANG-D3 · Architecture, Autotuning & Cross-GPU Scaling" role="button" tabindex="0">
            <img src="assets/kangd3_arch.webp?v=${ASSET_VER}" alt="KANG-D3 Architecture, Autotuning, and Cross-GPU Scaling">
            <div class="sw-gui-caption">
              <span>Architecture · Autotuning &amp; Scaling</span>
              <span>${ko ? "클릭해 확대" : "Click to enlarge"}</span>
            </div>
          </div>
        </section>

        <div class="sw-req-strip">
          <div class="sw-req-cell">
            <div class="sw-req-lbl">Interfaces</div>
            <div class="sw-req-val">LAMMPS · Python · ASE · C</div>
          </div>
          <div class="sw-req-cell">
            <div class="sw-req-lbl">Supported D3</div>
            <div class="sw-req-val">BJ · Zero · BJM · ZeroM + ATM</div>
          </div>
          <div class="sw-req-cell">
            <div class="sw-req-lbl">Scale &amp; Memory</div>
            <div class="sw-req-val">1.05M Atoms · &le; 697 MiB</div>
          </div>
          <div class="sw-req-cell">
            <div class="sw-req-lbl">MLIP Ready</div>
            <div class="sw-req-val">MACE · SevenNet · Symmetrix</div>
          </div>
        </div>

        <section class="sw-workflow-card">
          <h2 class="group-heading" style="margin-top:0;">${ko ? "설치 및 사용 가이드 (4가지 방법)" : "Installation & Usage"}</h2>
          <div class="sw-tabs" role="tablist" aria-label="KANG-D3 workflows">
            ${Object.entries(kdTabData)
              .map(
                ([key, item]) => `
              <button type="button" role="tab" aria-selected="${state.kdTab === key}" class="filter-btn ${state.kdTab === key ? "active" : ""}" data-kd-tab="${key}">
                ${escapeHtml(ko ? item.labelKo : item.labelEn)}
              </button>`
              )
              .join("")}
          </div>
          <pre class="sw-code-block"><code>${escapeHtml(activeKdTab.code)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(activeKdTab.code)}">${ko ? "복사" : "Copy"}</button></pre>
          <p style="margin:12px 0 0;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${escapeHtml(ko ? activeKdTab.noteKo : activeKdTab.noteEn)}</p>
        </section>

        <h2 class="group-heading">${ko ? "주요 특징" : "Key Features"}</h2>
        <div class="sw-feature-grid">
          ${kdFeatures
            .map(
              (f) => `
            <div class="sw-feature-card">
              <div class="sw-feature-kicker">${escapeHtml(f.kicker)}</div>
              <h3 class="sw-feature-title">${escapeHtml(ko ? f.titleKo : f.titleEn)}</h3>
              <p class="sw-feature-desc">${escapeHtml(ko ? f.descKo : f.descEn)}</p>
            </div>`
            )
            .join("")}
        </div>

        <h2 class="group-heading">${ko ? "속도 및 메모리 벤치마크" : "Speed & Memory Benchmarks"}</h2>
        <div class="sw-bench-grid">
          ${kdBenchmarks
            .map(
              (b) => `
            <div class="sw-gallery-card sw-bench-card" data-cover-img="${escapeHtml(b.src)}" data-cover-title="${escapeHtml(b.title)}" role="button" tabindex="0">
              <img src="${escapeHtml(b.src)}" alt="${escapeHtml(b.title)}" loading="lazy">
              <div class="sw-gallery-cap">
                <div>${escapeHtml(b.title)}</div>
                <div class="sw-gallery-sub">${escapeHtml(ko ? b.subKo : b.subEn)}</div>
              </div>
            </div>`
            )
            .join("")}
        </div>

        <section class="sw-workflow-card" style="margin-top:28px;">
          <h2 class="group-heading" style="margin-top:0;">${ko ? "논문 인용 안내 (How to Cite KANG-D3)" : "Citation (How to Cite KANG-D3)"}</h2>
          <p style="margin:0 0 12px;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${
            ko
              ? "분자동역학이나 MLIP 시뮬레이션에 KANG-D3를 사용했다면 원 DFT-D3 논문(Grimme et al., J. Chem. Phys. 2010; J. Comput. Chem. 2011)과 함께 아래 소프트웨어 아카이브를 인용해 주세요."
              : "If KANG-D3 contributes to your simulations, please cite this release along with the original DFT-D3 papers (Grimme et al., J. Chem. Phys. 2010; J. Comput. Chem. 2011):"
          }<br><em style="color:var(--ink);">${escapeHtml(kdCiteSentence)}</em></p>
          <pre class="sw-code-block"><code>${escapeHtml(kdCiteBibtex)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(kdCiteBibtex)}">${ko ? "복사" : "Copy"}</button></pre>
        </section>
    `;

    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "오픈소스 연구 소프트웨어 · TOOLS" : "OPEN-SOURCE RESEARCH TOOLS"}</div>
          <h1 class="page-title">Software</h1>
          <p class="page-desc">${escapeHtml(
            getPageDesc(
              "software",
              ko,
              "Data Intelligence Lab에서 개발해 공개하는 원자구조 시각화 스튜디오 ATMOS와 GPU 기반 DFT-D3 분산 보정 엔진 KANG-D3입니다.",
              "Open-source computational materials tools from DI Lab @ PNU: ATMOS for atomistic visualization and KANG-D3 for GPU DFT-D3 dispersion."
            )
          )}</p>
        </div>

        <div class="sw-tool-switcher" role="tablist" aria-label="DI Lab Open-Source Software">
          <button type="button" role="tab" aria-selected="${activeTool === "atmos"}" class="sw-tool-card ${activeTool === "atmos" ? "active" : ""}" data-sw-tool="atmos">
            <div class="sw-tool-card-head">
              <span class="sw-tool-idx">01 · VISUALIZATION STUDIO</span>
              <span class="sw-tool-ver">${escapeHtml(swAtmos.version || "v1.0.0")} · ${escapeHtml((swAtmos.license || "MIT").replace(/\s+License$/i, ""))}</span>
            </div>
            <div class="sw-tool-title">${escapeHtml(swAtmos.name || "ATMOS")} <span class="sw-tool-sub">${escapeHtml(swAtmos.subtitle || "Atomic Modeling Studio")}</span></div>
            <p class="sw-tool-desc">${escapeHtml(
              ko
                ? swAtmos.switcherDescKo || "CIF · POSCAR · XYZ 파일을 끌어다 놓으면 논문용 3D 원자구조 그림을 바로 렌더링하는 시각화 스튜디오"
                : swAtmos.switcherDescEn || "Drag-and-drop 3D atomic & crystal visualization studio for publication-ready figures, with AI and CLI support."
            )}</p>
          </button>

          <button type="button" role="tab" aria-selected="${activeTool === "kangd3"}" class="sw-tool-card ${activeTool === "kangd3" ? "active" : ""}" data-sw-tool="kangd3">
            <div class="sw-tool-card-head">
              <span class="sw-tool-idx">02 · GPU DISPERSION ENGINE</span>
              <span class="sw-tool-ver">${escapeHtml(swKd.version || "v0.1.2")} · ${escapeHtml(swKd.license || "GPL-2.0")}</span>
            </div>
            <div class="sw-tool-title">${escapeHtml(swKd.name || "KANG-D3")} <span class="sw-tool-sub">${escapeHtml(swKd.subtitle || "GPU DFT-D3 Engine")}</span></div>
            <p class="sw-tool-desc">${escapeHtml(
              ko
                ? swKd.switcherDescKo || "100만 원자 이상 분자동역학과 MLIP 시뮬레이션에 바로 붙는 저메모리 GPU DFT-D3 엔진 (LAMMPS · Python/ASE)"
                : swKd.switcherDescEn || "Neighbor-list-free GPU DFT-D3 dispersion engine for million-atom MD and MLIP simulations (LAMMPS, Python/ASE, C)."
            )}</p>
          </button>
        </div>

        ${activeTool === "kangd3" ? kangd3BodyHtml : atmosBodyHtml}
      </div>
    `;
  }

  function renderNews() {
    const ko = state.lang === "ko";
    const awardCount = D.news.filter((n) => n.category === "award").length;
    const grantCount = D.news.filter((n) => n.category === "grant").length;
    const tabs = [
      { id: "all", label: ko ? `전체 (${D.news.length})` : `All (${D.news.length})` },
      { id: "award", label: ko ? `수상 및 선정 (${awardCount})` : `Awards & Honors (${awardCount})` },
      { id: "grant", label: ko ? `연구과제 수주 (${grantCount})` : `Research Grants (${grantCount})` }
    ];

    const list = D.news.filter((n) => state.newsFilter === "all" || n.category === state.newsFilter);

    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "연구실 소식 · 수상 및 과제" : "LAB UPDATES · AWARDS & PROJECTS"}</div>
          <h1 class="page-title">${ko ? "뉴스 & 연구과제" : "News & Grants"}</h1>
          <p class="page-desc">${escapeHtml(
            getPageDesc(
              "news",
              ko,
              "수상 실적, 국책 및 산학 연구과제 수주, 주요 언론 보도 소식을 전합니다.",
              "Recent awards, national and industry R&D grants, and media coverage (2022–2026)."
            )
          )}</p>
        </div>

        <div class="filter-bar">
          <div class="year-tabs">
            ${tabs
              .map(
                (t) => `
              <button type="button" class="filter-btn ${state.newsFilter === t.id ? "active" : ""}" data-news-filter="${t.id}">
                ${t.label}
              </button>
            `
              )
              .join("")}
          </div>
        </div>

        <div class="news-feed">
          ${list
            .map(
              (n) => {
                const nTitle = ko ? n.title : n.titleEn || n.title;
                const nAgency = ko ? n.agency : n.agencyEn || n.agency;
                const nDesc = ko ? n.desc : n.descEn || n.desc;
                const imgCnt = (n.images || []).length;
                const thumbsCols = Math.min(3, Math.max(1, imgCnt));
                return `
            <article class="news-card ${imgCnt ? (imgCnt >= 3 ? "has-3-imgs" : "") : "no-img"}">
              <div>
                <div class="news-top">
                  <span class="news-tag ${n.category === "grant" ? "grant" : ""}">${escapeHtml(nAgency)}</span>
                  <span class="news-date">${escapeHtml(n.date)}</span>
                </div>
                <h3>${escapeHtml(nTitle)}</h3>
                <p>${escapeHtml(nDesc)}</p>
                ${
                  n.links && n.links.length
                    ? `<div class="news-links">${n.links
                        .map(
                          (l) =>
                            `<a href="${escapeHtml(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} &nearr;</a>`
                        )
                        .join("")}</div>`
                    : ""
                }
              </div>
              ${
                imgCnt
                  ? `<div class="news-thumbs cols-${thumbsCols}">
                      ${n.images
                        .map(
                          (img) =>
                            `<img src="${escapeHtml(resolveAsset(img))}" alt="${escapeHtml(nTitle)}" referrerpolicy="no-referrer" loading="lazy" role="button" tabindex="0" data-lb-title="${escapeHtml(nTitle)}" data-lb-date="${escapeHtml(n.date)}">`
                        )
                        .join("")}
                    </div>`
                  : ""
              }
            </article>
          `;
              }
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function getPhotoSlides(ph) {
    if (Array.isArray(ph.images) && ph.images.length > 0) return ph.images;
    return ph.image ? [ph.image] : [];
  }

  function renderPhoto() {
    const ko = state.lang === "ko";
    const years = ["all", "2026", "2025", "2024", "earlier"];
    const filtered = D.photos
      .map((ph, origIdx) => ({ ph, origIdx }))
      .filter(({ ph }) => {
        if (state.photoYear === "all") return true;
        if (state.photoYear === "earlier") return ph.year <= 2023;
        return String(ph.year) === state.photoYear;
      });
    const totalSlidesCount = filtered.reduce((acc, { ph }) => acc + getPhotoSlides(ph).length, 0);

    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? `연구실 활동 · ${filtered.length}개 행사 · 총 ${totalSlidesCount}장` : `Gallery · ${filtered.length} Events · ${totalSlidesCount} Photos`}</div>
          <h1 class="page-title">Photo</h1>
          <p class="page-desc">${escapeHtml(
            getPageDesc(
              "photo",
              ko,
              "국내외 학술대회, 워크숍, 학위수여식 및 연구실 행사 전체 사진입니다. 카드 내 화살표(‹ ›) 또는 사진을 클릭해 행사별 모든 사진을 크게 볼 수 있습니다.",
              "Complete archive of conferences, workshops, graduation ceremonies, and lab events. Use card arrows or click any event to browse all slides in high resolution."
            )
          )}</p>
        </div>

        <div class="filter-bar">
          <div class="year-tabs">
            ${years
              .map(
                (y) => `
              <button type="button" class="filter-btn ${state.photoYear === y ? "active" : ""}" data-photo-year="${y}">
                ${y === "all" ? (ko ? "전체" : "All") : y === "earlier" ? "2022–2023" : y}
              </button>
            `
              )
              .join("")}
          </div>
          <div class="photo-total-pill">${ko ? `${filtered.length}개 행사 · 총 ${totalSlidesCount}장` : `${filtered.length} Events · ${totalSlidesCount} Photos`}</div>
        </div>

        <div class="photo-grid">
          ${filtered
            .map(({ ph, origIdx }) => {
              const slides = getPhotoSlides(ph);
              const multi = slides.length > 1;
              const coverSrc = resolveAsset(slides[0] || ph.image);
              const fullTitle = ph.caption ? `${ph.title} — ${ph.caption}` : ph.title;
              return `
            <div class="photo-card" data-photo-idx="${origIdx}" data-cur-slide="0" role="button" tabindex="0">
              <div class="photo-img-wrap">
                <img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(fullTitle)}" referrerpolicy="no-referrer" loading="lazy" decoding="async">
                ${
                  multi
                    ? `<span class="photo-count-badge" aria-label="${slides.length} photos">1 / ${slides.length}</span>
                       <button type="button" class="photo-card-nav prev" data-ph-step="-1" aria-label="${ko ? "이전 사진" : "Previous photo"}">&lsaquo;</button>
                       <button type="button" class="photo-card-nav next" data-ph-step="1" aria-label="${ko ? "다음 사진" : "Next photo"}">&rsaquo;</button>`
                    : ""
                }
              </div>
              <div class="photo-meta">
                <div class="photo-title">${escapeHtml(ph.title)}</div>
                <div class="photo-date">${escapeHtml(ph.date)}${multi ? ` · ${slides.length}${ko ? "장" : " photos"}` : ""}</div>
              </div>
            </div>
          `;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  function getLocationPlaces() {
    if (D.location && Array.isArray(D.location.places) && D.location.places.length) {
      return D.location.places;
    }
    return [
      {
        id: "lab",
        roleKo: "연구실",
        roleEn: "Research Lab",
        shortKo: "공동연구기기동 410B호",
        shortEn: "Joint Research Bldg. 410B",
        detailKo: "공동연구기기동 (311동) 410B호",
        detailEn: "Joint Research Bldg. (311) · Rm 410B",
        lat: 35.2345002,
        lng: 129.0827275,
        accent: "#38bdf8",
        naverMapUrl: D.location && D.location.naverMapUrl,
        googleMapUrl: D.location && D.location.googleMapUrl
      },
      {
        id: "office",
        roleKo: "교수님 사무실",
        roleEn: "PI Office",
        shortKo: "삼성산학협력관 101호",
        shortEn: "Samsung Coop. Bldg. 101",
        detailKo: "삼성산학협력관 (508동) 101호",
        detailEn: "Samsung Coop. Bldg. (508) · Rm 101",
        lat: 35.2328327,
        lng: 129.078178,
        accent: "#10b981",
        naverMapUrl: "https://map.naver.com/v5/search/%EB%B6%80%EC%82%B0%EB%8C%80%ED%95%99%EA%B5%90%20%EC%82%BC%EC%84%B1%EC%82%B0%ED%95%99%ED%98%91%EB%8F%99%EA%B4%80",
        googleMapUrl: "https://www.google.com/maps/search/?api=1&query=35.2328327,129.078178"
      }
    ];
  }

  async function mountLocationMap() {
    const mapEl = document.getElementById("loc-leaflet-map");
    if (!mapEl) return;
    const tokenAtStart = asyncMountToken;
    const ko = state.lang === "ko";
    const places = getLocationPlaces();
    const labPlace = places.find((p) => p.id === "lab") || places[0];

    try {
      await Promise.all([
        loadStyleOnce(`css/leaflet.min.css?v=${ASSET_VER}`),
        typeof window.L === "undefined" ? loadScriptOnce(`js/leaflet.min.js?v=${ASSET_VER}`) : Promise.resolve()
      ]);
    } catch (err) {
      console.error("Failed to load Leaflet map:", err);
      return;
    }

    const activeMapEl = document.getElementById("loc-leaflet-map");
    if (
      tokenAtStart !== asyncMountToken ||
      state.route !== "location" ||
      !activeMapEl ||
      typeof window.L === "undefined"
    ) {
      return;
    }

    const L = window.L;
    const map = L.map(activeMapEl, {
      center: [labPlace.lat, labPlace.lng],
      zoom: 16,
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false
    });

    L.control.zoom({ position: "topright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      crossOrigin: true
    }).addTo(map);

    const bounds = L.latLngBounds([]);
    const focusHandlers = [];

    function focusLocation(targetId, animate) {
      document.querySelectorAll("[data-loc-focus]").forEach((el) => {
        el.classList.toggle("active", el.getAttribute("data-loc-focus") === targetId);
      });
      if (targetId === "all") {
        if (bounds.isValid()) {
          const isNarrowMap = activeMapEl.clientWidth < 520;
          map.fitBounds(bounds, {
            paddingTopLeft: isNarrowMap ? [84, 108] : [58, 92],
            paddingBottomRight: isNarrowMap ? [88, 68] : [58, 62],
            maxZoom: 16,
            animate: Boolean(animate)
          });
        }
        return;
      }
      const p = places.find((item) => item.id === targetId);
      if (p) {
        map.flyTo([p.lat, p.lng], 17, { duration: animate ? 0.55 : 0 });
      }
    }

    places.forEach((p) => {
      const isOffice = p.id === "office";
      const accent = p.accent || (isOffice ? "#10b981" : "#38bdf8");
      const pinIcon = L.divIcon({
        className: `loc-pin-wrapper ${isOffice ? "loc-pin-office" : "loc-pin-lab"}`,
        iconSize: [40, 40],
        iconAnchor: [20, 36],
        html: `
          <span class="loc-pin-pulse ${isOffice ? "loc-pin-pulse-office" : ""}" aria-hidden="true"></span>
          <svg class="loc-pin-svg" viewBox="0 0 36 42" width="32" height="38" aria-hidden="true">
            <path d="M18 1C9.16 1 2 8.16 2 17c0 11.4 13.72 22.74 15.16 23.89a1.35 1.35 0 0 0 1.68 0C20.28 39.74 34 28.4 34 17 34 8.16 26.84 1 18 1Z" fill="#0f2942" stroke="#ffffff" stroke-width="2.4"/>
            <circle cx="18" cy="16.5" r="6.2" fill="${escapeHtml(accent)}" stroke="#ffffff" stroke-width="2"/>
          </svg>
        `
      });

      const marker = L.marker([p.lat, p.lng], { icon: pinIcon }).addTo(map);
      marker.bindTooltip(
        `<div class="loc-pin-tip-role ${isOffice ? "loc-role-office" : "loc-role-lab"}">${escapeHtml(
          ko ? p.roleKo : p.roleEn
        )}</div><div class="loc-pin-tip-title">${escapeHtml(ko ? p.shortKo : p.shortEn)}</div>`,
        {
          permanent: true,
          direction: isOffice ? "bottom" : "top",
          offset: isOffice ? [0, 6] : [0, -34],
          className: `loc-pin-tooltip ${isOffice ? "loc-pin-tooltip-office" : "loc-pin-tooltip-lab"}`
        }
      );
      marker.on("click", () => focusLocation(p.id, true));
      bounds.extend([p.lat, p.lng]);
    });

    document.querySelectorAll("[data-loc-focus]").forEach((el) => {
      const handler = (e) => {
        if (e.target && e.target.closest("a")) return;
        const targetId = el.getAttribute("data-loc-focus") || "all";
        focusLocation(targetId, true);
      };
      el.addEventListener("click", handler);
      focusHandlers.push(() => el.removeEventListener("click", handler));
    });

    map.on("click", () => map.scrollWheelZoom.enable());
    map.on("mouseout", () => map.scrollWheelZoom.disable());

    const attribEl = document.getElementById("loc-map-attrib");
    const attribBtn = document.getElementById("loc-map-attrib-btn");
    const collapseAttrib = () => {
      const el = document.getElementById("loc-map-attrib");
      if (el) el.classList.add("is-collapsed");
    };
    const collapseTimer = window.setTimeout(collapseAttrib, 4500);
    map.once("movestart", collapseAttrib);
    map.once("zoomstart", collapseAttrib);

    if (attribBtn && attribEl) {
      attribBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (attribEl.classList.contains("is-collapsed")) {
          attribEl.classList.toggle("is-pinned");
        } else {
          attribEl.classList.add("is-collapsed");
          attribEl.classList.remove("is-pinned");
        }
      });
    }

    focusLocation("all", false);
    window.requestAnimationFrame(() => {
      try {
        map.invalidateSize();
        focusLocation("all", false);
      } catch (_) {}
    });

    locMapCleanupFn = () => {
      window.clearTimeout(collapseTimer);
      focusHandlers.forEach((off) => off());
      try {
        map.remove();
      } catch (_) {}
    };
  }

  function renderLocation() {
    const ko = state.lang === "ko";
    const places = getLocationPlaces();
    const labPlace = places.find((p) => p.id === "lab") || places[0];
    const officePlace = places.find((p) => p.id === "office") || places[1] || places[0];
    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "오시는 길 및 지원" : "Contact"}</div>
          <h1 class="page-title">Location</h1>
          <p class="page-desc">${escapeHtml(
            getPageDesc(
              "location",
              ko,
              "부산대학교 나노에너지공학과 Data Intelligence Lab(공동연구기기동 410B호) 및 교수님 사무실(삼성산학협력관 101호) 위치 안내입니다.",
              "Visit Data Intelligence Lab (Joint Research Bldg. 410B) or the PI Office (Samsung Coop. Bldg. 101) at Pusan National University."
            )
          )}</p>
        </div>

        <div class="location-grid">
          <div class="loc-map-column">
            <div class="loc-map-card">
              <div id="loc-leaflet-map" class="loc-leaflet-map" role="region" aria-label="${ko ? "Data Intelligence Lab 위치 지도" : "Data Intelligence Lab Campus Map"}"></div>
              <div class="loc-map-switcher" role="group" aria-label="${ko ? "건물 선택" : "Select location"}">
                <button type="button" class="loc-switch-btn active" data-loc-focus="all">${ko ? "전체" : "All"}</button>
                <button type="button" class="loc-switch-btn" data-loc-focus="lab">
                  <span class="loc-dot loc-dot-lab" aria-hidden="true"></span>
                  <span>${ko ? "연구실 · 410B" : "Lab · 410B"}</span>
                </button>
                <button type="button" class="loc-switch-btn" data-loc-focus="office">
                  <span class="loc-dot loc-dot-office" aria-hidden="true"></span>
                  <span>${ko ? "교수님 사무실 · 101" : "PI Office · 101"}</span>
                </button>
              </div>
              <div class="loc-map-attrib" id="loc-map-attrib">
                <button type="button" class="loc-map-attrib-btn" id="loc-map-attrib-btn" aria-label="${ko ? "지도 저작권 정보" : "Map attribution"}" title="${ko ? "지도 출처 보기" : "Map attribution"}">i</button>
                <span class="loc-map-attrib-text">&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a></span>
              </div>
            </div>

            <div class="loc-place-list">
              ${places
                .map((p) => {
                  const isOffice = p.id === "office";
                  return `
                    <div class="loc-place-row" data-loc-focus="${escapeHtml(p.id)}">
                      <div class="loc-place-info">
                        <span class="loc-place-badge ${isOffice ? "loc-badge-office" : "loc-badge-lab"}">${escapeHtml(
                          ko ? p.roleKo : p.roleEn
                        )}</span>
                        <div class="loc-place-name">${escapeHtml(ko ? p.detailKo : p.detailEn)}</div>
                      </div>
                      <div class="loc-place-links">
                        <a class="loc-map-btn loc-map-btn-naver" href="${escapeHtml(safeUrl(p.naverMapUrl || D.location.naverMapUrl))}" target="_blank" rel="noopener noreferrer">
                          <span class="loc-naver-badge" aria-hidden="true">N</span>
                          <span>${ko ? "네이버 지도" : "Naver"} &nearr;</span>
                        </a>
                        <a class="loc-map-btn loc-map-btn-google" href="${escapeHtml(safeUrl(p.googleMapUrl || D.location.googleMapUrl))}" target="_blank" rel="noopener noreferrer">
                          <span class="loc-google-badge" aria-hidden="true">G</span>
                          <span>${ko ? "Google 지도" : "Google"} &nearr;</span>
                        </a>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </div>

          <div class="contact-card">
            <h2>Data Intelligence Lab @ PNU</h2>
            <div class="contact-row">
              <strong>${ko ? "연구실 · Research Lab (공동연구기기동 311동 410B호)" : "Research Lab (Joint Research Bldg. Rm 410B)"}</strong>
              <div>${escapeHtml(D.location.addressKo || (labPlace && labPlace.detailKo) || "")}</div>
              <div class="contact-addr-sub">${escapeHtml(D.location.addressEn || (labPlace && labPlace.detailEn) || "")}</div>
            </div>
            <div class="contact-row">
              <strong>${ko ? "교수님 사무실 · PI Office (삼성산학협력관 508동 101호)" : "PI Office (Samsung Coop. Bldg. Rm 101)"}</strong>
              <div>${escapeHtml(D.location.officeAddressKo || (officePlace && officePlace.detailKo) || "")}</div>
              <div class="contact-addr-sub">${escapeHtml(D.location.officeAddressEn || (officePlace && officePlace.detailEn) || "")}</div>
            </div>
            <div class="contact-row">
              <strong>Email</strong>
              <div class="mono">${escapeHtml(D.location.email)}</div>
            </div>
            <div class="contact-row">
              <strong>Open Positions</strong>
              <div style="font-size:14.5px;color:var(--ink-secondary);">${escapeHtml(
                ko ? D.home.openPositionsKo : D.home.openPositionsEn
              )}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const PG_GAMES = [
    {
      id: "superliminal",
      thumb: `assets/pg_game_room101.webp?v=${ASSET_VER}`,
      badgeEn: "Interactive 3D Lab Tour · No Sign-In",
      badgeKo: "인터랙티브 3D 연구실 투어 · 바로 입장",
      tagsEn: ["7 Research Zones", "First-Person", "Diorama View"],
      tagsKo: ["7개 연구존", "1인칭 투어", "상공 디오라마"],
      titleEn: "Superliminal Meta Laboratory",
      titleKo: "Superliminal Meta Laboratory",
      descEn: "Walk through DI Lab's 7 live research booths, interact with crystal demos, and unlock the overhead diorama.",
      descKo: "7개 연구 부스와 인터랙티브 결정 구조 데모를 1인칭으로 탐험하고, 스탬프를 모아 상공 디오라마 뷰를 즐겨보세요.",
      playable: true
    },
    {
      id: "proctor_race",
      thumb: `assets/pg_game_race.webp?v=${ASSET_VER}`,
      badgeEn: "Multiplayer Kart Racing · Instant AI Play",
      badgeKo: "실시간 카트 레이싱 · AI 즉시 플레이",
      tagsEn: ["Drift & Mini-Turbo", "Multiplayer", "Proctor Draw"],
      tagsKo: ["드리프트·미니터보", "실시간 멀티", "시험감독 뽑기"],
      titleEn: "311 Grand Prix",
      titleKo: "311 Grand Prix",
      descEn: "Drift around Building 311 with rocket starts and mini-turbos — last place proctors the exam.",
      descKo: "311동 서킷에서 로켓 스타트와 2단 드리프트로 질주하세요. 시험감독 뽑기 모드도 지원합니다.",
      playable: true
    },
    {
      id: "your_home_is_here",
      thumb: `assets/pg_game_yhih.webp?v=${ASSET_VER}`,
      badgeEn: "311 Building Digital Twin · Voxel World",
      badgeKo: "311동 디지털 트윈 · 멀티플레이 복셀",
      tagsEn: ["Building 311 Twin", "Personal World", "Google Pass"],
      tagsKo: ["311동 복셀 재현", "개인 월드", "Google 출입증"],
      titleEn: "Your Home Is Here",
      titleKo: "Your Home Is Here",
      descEn: "Explore the 128×128 voxel replica of PNU Building 311 with elevators, vehicles, and your own 64×64 lab world.",
      descKo: "부산대 311동을 128×128 복셀로 재현한 디지털 트윈에서 엘리베이터·탈것·개인 월드를 체험해 보세요.",
      playable: true
    }
  ];

  // Corridor progression from Hangar Door (+14.2) -> North Innermost Core (-20.4)
  // 6 Interactive Research Experience Zones + Innermost PI Office (Dream Exit)
  const PG_STATIONS = [
    {
      id: "kg",
      gx: 10.4,
      gy: 14.6,
      shortEn: "01 Knowledge Graph",
      shortKo: "01 지식그래프",
      eyebrowEn: "Zone 01 · Gaheun · Bokyeong · Hyeon Ji · Hyeok Jin · Sohyun",
      eyebrowKo: "체험존 01 · 신가흔 · 김보경 · 신현지 · 서혁진 · 석소현",
      titleEn: "Materials Knowledge Graph & Ontology Hub",
      titleKo: "소재 지식그래프 & 온톨로지 체험존",
      descEn: "Structures tens of thousands of materials papers into interconnected (Composition)–[Synthesis]–(Property) knowledge graphs for AI-guided discovery.",
      descKo: "수만 편의 문헌에서 추출한 조성·합성조건·결정구조·물성 관계를 3차원 지식그래프 온톨로지로 연결하고 탐색하는 구역입니다.",
      accent: "#005a9c"
    },
    {
      id: "robot",
      gx: 1.6,
      gy: 12.6,
      shortEn: "02 Robot Arm",
      shortKo: "02 로봇팔",
      eyebrowEn: "Zone 02 · Chaeyun Jin",
      eyebrowKo: "체험존 02 · 진채윤",
      titleEn: "6-Axis Autonomous Synthesis Robotic Arm",
      titleKo: "6축 자율합성 로봇팔 체험존",
      descEn: "Closed-loop 6-axis cobot station executing automated precursor weighing, vial handling, and solid-state synthesis protocols.",
      descKo: "AI가 제안한 최적 합성 레시피에 따라 전구체 바이알 피킹·혼합·분주를 자동으로 수행하는 6축 협동 로봇팔 구역입니다.",
      accent: "#ea580c"
    },
    {
      id: "aibat",
      gx: 10.4,
      gy: 11.2,
      shortEn: "03 AI Battery ML",
      shortKo: "03 AI 배터리성능예측",
      eyebrowEn: "Zone 03 · Seongho Lee",
      eyebrowKo: "체험존 03 · 이성호",
      titleEn: "AI Battery Cycle-Life & Performance Predictor",
      titleKo: "AI 배터리 수명 · 성능 예측 체험존",
      descEn: "Predicts long-term SoH degradation trajectories, rate capability, and remaining useful life across diverse electrode chemistries from early-cycle signatures.",
      descKo: "초기 충방전 전압·미분용량 특징량만으로 다양한 전극 소재의 장기 수명(SoH)과 고율 성능을 예측하는 AI 모델 체험 구역입니다.",
      accent: "#b45309"
    },
    {
      id: "lime",
      gx: 1.6,
      gy: 9.2,
      shortEn: "04 Li-Metal Electrolyte",
      shortKo: "04 리튬메탈 액체전해질",
      eyebrowEn: "Zone 04 · Un Hwan Lee",
      eyebrowKo: "체험존 04 · 이운환",
      titleEn: "Li-Metal Anode & Liquid Electrolyte Solvation Lab",
      titleKo: "리튬메탈 음극 · 액체 전해질 체험존",
      descEn: "Designs localized high-concentration electrolytes (LHCE) and dielectric-guided solvation sheaths to form inorganic LiF-rich SEI and suppress Li dendrites.",
      descKo: "리튬메탈 음극 계면에서 음이온 중심 용매화 구조(AGG/CIP)를 제어해 무기물 풍부 LiF SEI를 형성하고 수지상 성장을 억제하는 액체 전해질 설계 구역입니다.",
      accent: "#0284c7"
    },
    {
      id: "lmo",
      gx: 10.3,
      gy: 7.2,
      shortEn: "05 LMO Cathode",
      shortKo: "05 LMO 양극재",
      eyebrowEn: "Zone 05 · Mu Geun Son",
      eyebrowKo: "체험존 05 · 손무근",
      titleEn: "Monoclinic Li2MnO3 Layered Cathode Hologram",
      titleKo: "리튬 과잉 LMO 양극재 체험존",
      descEn: "Investigates monoclinic C2/m honeycomb ordering, local MnO6 octahedral strain, and Li-ion hopping barriers in high-capacity Li-rich cathodes.",
      descKo: "고용량 리튬 과잉 층상계 양극재의 국소 격자 변형에 따른 리튬 이온 확산 장벽과 산소 레독스 안정성을 3D 홀로그램으로 체험합니다.",
      accent: "#9b148e"
    },
    {
      id: "sac",
      gx: 10.3,
      gy: 4.4,
      shortEn: "06 SAC Catalyst",
      shortKo: "06 SAC 단원자촉매",
      eyebrowEn: "Zone 06 · Soyun Lee",
      eyebrowKo: "체험존 06 · 이소윤",
      titleEn: "M–N4 Single-Atom Catalyst Spin & Strain Lab",
      titleKo: "단일원자 촉매 스핀·변형 체험존",
      descEn: "Controls local graphene strain and 3d spin states on planar Co–N4 and Mn–N4 single-atom active centers to break OER/ORR scaling limits.",
      descKo: "그래핀 지지체 위 단일원자 활성점의 국소 변형과 스핀 상태를 정밀 제어해 산소 환원·발생 과전압을 낮추는 촉매 체험 구역입니다.",
      accent: "#7c3aed"
    },
    {
      id: "hpc",
      gx: 2.1,
      gy: 5.0,
      shortEn: "07 HPC Cluster",
      shortKo: "07 HPC 클러스터",
      eyebrowEn: "Zone 07 · Huiyeol Lee · Supercomputer Bay",
      eyebrowKo: "체험존 07 · 이희열 · 슈퍼컴퓨터 클러스터",
      titleEn: "SLURM Supercomputer & Job Submission Console",
      titleKo: "HPC 슈퍼컴퓨터 · SLURM 잡 제출 체험존",
      descEn: "High-performance CPU & GPU compute cluster running VASP first-principles DFT, KANG-D3 dispersion benchmarks, and MLIP molecular dynamics via SLURM sbatch.",
      descKo: "고성능 CPU·GPU 연산 노드에 SLURM sbatch 스크립트로 VASP 제일원리 계산, KANG-D3 분산 보정, 대규모 MLIP 분자동역학 잡을 직접 제출하고 모니터링하는 구역입니다.",
      accent: "#0369a1"
    },
    {
      id: "pi",
      gx: 6.0,
      gy: -0.2,
      shortEn: "08 PI Office",
      shortKo: "08 교수실",
      eyebrowEn: "Innermost Core · Prof. Joonhee Kang",
      eyebrowKo: "복도 최심부 · 강준희 교수님",
      titleEn: "Prof. Joonhee Kang's Office",
      titleKo: "강준희 교수 연구실",
      descEn: "Walk up to Prof. Kang at the end of the corridor and click directly on him to talk and wake up from the dream.",
      descKo: "복도 가장 안쪽으로 걸어가 강준희 교수님 캐릭터를 직접 클릭해 말을 걸면 꿈에서 깨어날지 선택할 수 있습니다.",
      accent: "#0f2942"
    }
  ];

  const PG_NPCS = [
    {
      name: "Prof. Kang",
      nameKo: "강준희 교수님",
      role: "PI",
      topic: "pi",
      gx: 8.1,
      gy: 0.3,
      face: `assets/face_uv_01.jpg?v=${ASSET_VER}`,
      color: "#0f2942",
      quotesKo: ["어서 와! 가까이 와서 말을 걸어 보렴", "연구실 체험존은 다 둘러봤니?", "꿈에서 깨어나고 싶다면 나에게 말을 걸어!"],
      quotes: ["Welcome! Come closer and click me to talk", "Did you explore all seven research zones?", "Talk to me whenever you want to wake up!"]
    },
    // 01 Knowledge Graph (신가흔, 김보경, 신현지, 서혁진, 석소현)
    {
      name: "Gaheun",
      nameKo: "신가흔",
      role: "Lab Head",
      topic: "kg",
      gx: 8.8,
      gy: 15.6,
      face: `assets/face_uv_06.jpg?v=${ASSET_VER}`,
      color: "#1d4ed8",
      quotesKo: ["지식그래프 온톨로지 동기화 완료!", "논문 이만 편에서 합성 경로 추출 중!"],
      quotes: ["Knowledge Graph ontology synced!", "Mining synthesis routes from 24k papers!"]
    },
    {
      name: "Bokyeong",
      nameKo: "김보경",
      role: "B.S./M.S.",
      topic: "kg",
      gx: 8.8,
      gy: 14.6,
      face: `assets/face_uv_10.jpg?v=${ASSET_VER}`,
      color: "#0284c7",
      quotesKo: ["소재 물성 지식그래프 검증 완료!", "온톨로지 스키마 정확도 구십구 퍼센트!"],
      quotes: ["Material-property KG triples verified!", "Ontology schema precision 99%!"]
    },
    {
      name: "Hyeon Ji",
      nameKo: "신현지",
      role: "M.S./Ph.D.",
      topic: "kg",
      gx: 8.8,
      gy: 13.6,
      face: `assets/face_uv_05.jpg?v=${ASSET_VER}`,
      color: "#1d4ed8",
      quotesKo: ["전고체 전해질 지식그래프 탐색 중!", "조성별 이온전도도 관계가 한눈에 보여요!"],
      quotes: ["Exploring solid-electrolyte KG nodes!", "Conductivity correlations mapped!"]
    },
    {
      name: "Hyeok Jin",
      nameKo: "서혁진",
      role: "B.S.",
      topic: "kg",
      gx: 10.6,
      gy: 16.0,
      face: `assets/face_uv_13.jpg?v=${ASSET_VER}`,
      color: "#0d9488",
      quotesKo: ["문헌 텍스트 개체 자동 태깅 중!", "지식그래프 노드 만 이천 개 돌파!"],
      quotes: ["Auto-tagging crystal entities!", "Over 12,400 KG nodes connected!"]
    },
    {
      name: "Sohyun",
      nameKo: "석소현",
      role: "B.S.",
      topic: "kg",
      gx: 10.6,
      gy: 13.2,
      face: `assets/face_uv_12.jpg?v=${ASSET_VER}`,
      color: "#0d9488",
      quotesKo: ["지식그래프 체험존에 오신 걸 환영해요!", "우측 패널에서 그래프 탐색을 해보세요!"],
      quotes: ["Welcome to the Knowledge Graph hub!", "Try exploring triples in the side panel!"]
    },
    // 02 Robot Arm (진채윤)
    {
      name: "Chaeyun",
      nameKo: "진채윤",
      role: "B.S.",
      topic: "robot",
      gx: 3.1,
      gy: 12.6,
      face: `assets/face_uv_14.jpg?v=${ASSET_VER}`,
      color: "#ea580c",
      quotesKo: ["육축 자율합성 로봇팔 가동 중!", "전구체 바이알 자동 배합 준비 완료!"],
      quotes: ["6-axis auto-synth cobot active!", "Precursor vial batch ready!"]
    },
    // 03 AI Battery Performance Prediction (이성호)
    {
      name: "Seongho",
      nameKo: "이성호",
      role: "B.S./M.S.",
      topic: "aibat",
      gx: 8.8,
      gy: 11.2,
      face: `assets/face_uv_09.jpg?v=${ASSET_VER}`,
      color: "#b45309",
      quotesKo: ["배터리 수명 예측 모델 가동 중!", "초기 사이클만으로 열화 곡선을 예측해요!"],
      quotes: ["AI battery life predictor running!", "Predicting SoH from early cycles!"]
    },
    // 04 Li-Metal Anode Liquid Electrolyte (이운환)
    {
      name: "Un Hwan",
      nameKo: "이운환",
      role: "M.S./Ph.D.",
      topic: "lime",
      gx: 3.1,
      gy: 9.2,
      face: `assets/face_uv_07.jpg?v=${ASSET_VER}`,
      color: "#0284c7",
      quotesKo: ["리튬메탈 음극 용매화 구조 제어 중!", "무기물 풍부 계면층으로 수지상 억제!"],
      quotes: ["Tuning LHCE Li+ solvation sheath!", "LiF-rich SEI suppresses dendrites!"]
    },
    // 05 LMO (손무근)
    {
      name: "Mu Geun",
      nameKo: "손무근",
      role: "M.S./Ph.D.",
      topic: "lmo",
      gx: 8.7,
      gy: 7.2,
      face: `assets/face_uv_04.jpg?v=${ASSET_VER}`,
      color: "#4f46e5",
      quotesKo: ["단사정계 양극재 격자변형 분석 중!", "리튬 이온 확산 장벽을 낮추고 있어요!"],
      quotes: ["Analyzing C2/m Li2MnO3 lattice strain!", "Lowering Li+ hopping barriers!"]
    },
    // 06 SAC (이소윤)
    {
      name: "Soyun",
      nameKo: "이소윤",
      role: "B.S./M.S.",
      topic: "sac",
      gx: 8.7,
      gy: 4.4,
      face: `assets/face_uv_08.jpg?v=${ASSET_VER}`,
      color: "#7c3aed",
      quotesKo: ["단일원자 촉매 스핀 상태 제어 성공!", "지지체 변형으로 과전압 대폭 감소!"],
      quotes: ["Co–N4 SAC spin-state tuned!", "Strain engineering cuts overpotential!"]
    },
    // West HPC Cluster Researcher (이희열)
    {
      name: "Huiyeol",
      nameKo: "이희열",
      role: "B.S./M.S.",
      topic: "hpc",
      gx: 2.9,
      gy: 4.1,
      face: `assets/face_uv_11.jpg?v=${ASSET_VER}`,
      color: "#0369a1",
      quotesKo: ["슈퍼컴퓨터 클러스터 가동 중!", "분산 보정 벤치마크 계산 완료!"],
      quotes: ["HPC GPU cluster running at 98%!", "Dispersion benchmark completed!"]
    }
  ];

  function buildActivePlaygroundNpcs() {
    const resolveAsset =
      typeof window.__dilabResolveAsset === "function" ? window.__dilabResolveAsset : (s) => s;
    const normName = (s) =>
      String(s || "")
        .replace(/\s*\(.*?\)/g, "")
        .replace(/\s+/g, "")
        .toLowerCase();

    const hiddenSet = new Set(["화영식", "김민경"]);
    const allMembers = [];
    (LAB_DATA.memberGroups || []).forEach((g) => {
      (g.members || []).forEach((m) => {
        const nk = normName(m.nameKo);
        if (!hiddenSet.has(nk)) {
          allMembers.push({ group: g, m, nk, ne: normName(m.name) });
        }
      });
    });

    const cloned = PG_NPCS.map((npc) => {
      const copy = Object.assign({}, npc, {
        quotesKo: Array.isArray(npc.quotesKo) ? npc.quotesKo.slice() : [],
        quotes: Array.isArray(npc.quotes) ? npc.quotes.slice() : []
      });
      const nk = normName(copy.nameKo);
      const ne = normName(copy.name);
      const matched = allMembers.find((item) => item.nk === nk || item.ne === ne);
      if (matched) {
        if (!copy.face && matched.m.faceUv) copy.face = resolveAsset(matched.m.faceUv);
        if (!copy.face && matched.m.photo) copy.memberPhoto = resolveAsset(matched.m.photo);
      }
      return copy;
    });

    const existingKeys = new Set();
    cloned.forEach((n) => {
      if (n.nameKo) existingKeys.add(normName(n.nameKo));
      if (n.name) existingKeys.add(normName(n.name));
    });

    const openSlots = [
      [2.9, 14.5],
      [2.9, 12.2],
      [8.8, 9.2],
      [3.1, 7.2],
      [8.7, 2.6],
      [3.1, 2.8]
    ];
    const palette = ["#0284c7", "#0d9488", "#4f46e5", "#7c3aed", "#b45309", "#0369a1"];
    let slotIdx = 0;

    allMembers.forEach(({ m, nk, ne }) => {
      if (existingKeys.has(nk) || existingKeys.has(ne)) return;
      const [gx, gy] = openSlots[slotIdx % openSlots.length];
      const offsetX = slotIdx >= openSlots.length ? 0.55 * Math.floor(slotIdx / openSlots.length) : 0;
      const color = palette[slotIdx % palette.length];
      slotIdx++;

      const cleanKo = String(m.nameKo || m.name || "").replace(/\s*\(.*?\)/g, "").trim();
      const cleanEn = String(m.name || cleanKo).replace(/\s*\(.*?\)/g, "").trim();
      const shortRole = String(m.role || "Researcher").split(",")[0].trim();

      cloned.push({
        name: cleanEn,
        nameKo: cleanKo,
        role: shortRole,
        gx: gx + offsetX,
        gy,
        face: m.faceUv ? resolveAsset(m.faceUv) : "",
        memberPhoto: m.photo ? resolveAsset(m.photo) : "",
        color,
        quotesKo: [`안녕하세요, ${cleanKo}입니다!`, "DI Lab 가상 연구실에 오신 걸 환영해요!"],
        quotes: [`Hi! I'm ${cleanEn}`, "Welcome to the DI Lab virtual lab!"]
      });
    });

    return cloned;
  }

  function renderPlaygroundPanel() {
    const ko = state.lang === "ko";
    const st = PG_STATIONS.find((s) => s.id === state.pgStation) || PG_STATIONS[0];
    let bodyHtml = "";

    if (st.id === "pi") {
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "강준희 교수 연구실 안내" : "PI Office Briefing"}</div>
          <div class="sim-output" style="margin-bottom:10px;">
            <div><strong>${ko ? "지도교수" : "PI"}:</strong> ${ko ? "강준희 교수" : "Prof. Joonhee Kang"}</div>
            <div><strong>${ko ? "안내" : "How to Wake Up"}:</strong> ${
              ko
                ? "교수실 앞으로 직접 걸어가 강준희 교수님 캐릭터를 클릭해 말을 걸어 보세요."
                : "Walk directly up to Prof. Kang in the 3D lab and click on him to talk."
            }</div>
          </div>
          <div class="sim-actions">
            <a href="#members" class="sim-btn">${ko ? "구성원 보기" : "View Members"} &rarr;</a>
            <a href="#location" class="sim-btn secondary">${ko ? "오시는 길" : "Location"}</a>
          </div>
        </div>
      `;
    } else if (st.id === "kg") {
      const kgMap = {
        argyrodite: {
          citation: "J. Korean Appl. Artif. Intell. 2026 (Solid-State Electrolyte KG)",
          triples: [
            "(Li6.5P0.5Ge0.5S5Cl) ──[spaceGroup]──▶ (F-43m Argyrodite)",
            "(Ge/Si Co-Doping) ──[lowersBarrierTo]──▶ (Ea = 0.22 eV)",
            "(3D Cage Network) ──[boostsConductivity]──▶ (14.0 mS/cm @ RT)"
          ],
          stats: ko
            ? "노드 12,480개 · 관계 38,910개 · 신뢰도 99.2%"
            : "Nodes: 12,480 · Relations: 38,910 · Confidence: 99.2%"
        },
        pcec: {
          citation: "Adv. Intell. Discov. 2026, e70151 (Protonic Ceramic KG)",
          triples: [
            "(BCZYYb7111) ──[sinteredAt]──▶ (1450 °C · Dense Perovskite)",
            "(Y/Yb B-Site Dopant) ──[hydratesVacancy]──▶ (OH• Proton Hopping)",
            "(Protonic Electrolyte) ──[delivers]──▶ (24.0 mS/cm @ 600 °C)"
          ],
          stats: ko
            ? "분석 논문 8,640편 · 추출 트리플 21,300개"
            : "Papers Mined: 8,640 · Extracted Triples: 21,300"
        },
        corpus: {
          citation: ko
            ? "2026 AI 공동과학자 챌린지 코리아 — 대상 수상 파이프라인"
            : "2026 AI Co-Scientist Challenge Korea — Grand Prize Pipeline",
          triples: [
            "(Literature PDF Corpus) ──[LLM-RAG Parser]──▶ (Ontology JSON)",
            "(Ontology Graph) ──[GNN Screening]──▶ (Candidate Composition)",
            "(MLIP + DFT Check) ──[closedLoopTo]──▶ (Auto-Synth Recipe)"
          ],
          stats: ko
            ? "연구진: 신가흔 · 김보경 · 신현지 · 서혁진 · 석소현"
            : "Team: Gaheun · Bokyeong · Hyeon Ji · Hyeok Jin · Sohyun"
        }
      };
      const cur = kgMap[state.pgKgTopic] || kgMap.argyrodite;
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "소재 지식그래프 트리플 탐색기" : "Materials Knowledge Graph Explorer"}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn secondary ${state.pgKgTopic === "argyrodite" ? "active" : ""}" data-pg-kg="argyrodite">${ko ? "아지로다이트 KG" : "Argyrodite KG"}</button>
            <button type="button" class="sim-btn secondary ${state.pgKgTopic === "pcec" ? "active" : ""}" data-pg-kg="pcec">${ko ? "프로톤 세라믹 KG" : "PCEC KG"}</button>
            <button type="button" class="sim-btn secondary ${state.pgKgTopic === "corpus" ? "active" : ""}" data-pg-kg="corpus">${ko ? "AI 연구원 파이프라인" : "AI Co-Scientist"}</button>
          </div>
          <div class="sim-output">
            <div style="font-weight:700;color:var(--navy);margin-bottom:6px;">${escapeHtml(cur.citation)}</div>
            <pre style="margin:0 0 8px;white-space:pre-wrap;font-size:11.5px;background:#f8fafc;padding:9px;border-radius:6px;border:1px solid var(--border);color:#0f2942;">${escapeHtml(cur.triples.join("\n"))}</pre>
            <div style="font-size:12px;color:var(--accent);font-weight:600;">${escapeHtml(cur.stats)}</div>
          </div>
        </div>
      `;
    } else if (st.id === "robot") {
      const modes = {
        vial: {
          titleKo: "프로토콜 A · 전구체 바이알 정밀 피킹",
          titleEn: "Protocol A · Precursor Vial Picking",
          detail: ko
            ? "Li2S : P2S5 : LiCl (몰비 5 : 1 : 2) · 그리퍼 토크 1.8 N·m"
            : "Li2S : P2S5 : LiCl (5 : 1 : 2 molar) · Gripper Torque 1.8 N·m"
        },
        mix: {
          titleKo: "프로토콜 B · 고에너지 볼밀 혼합 투입",
          titleEn: "Protocol B · Ball-Mill Batch Loading",
          detail: ko
            ? "ZrO2 볼 · 550 rpm · 불활성 Ar 글러브박스 분위기 (< 0.1 ppm)"
            : "ZrO2 Media · 550 rpm · Inert Ar Glovebox Atmosphere (< 0.1 ppm)"
        },
        dispense: {
          titleKo: "프로토콜 C · 전해질 용액 마이크로 분주",
          titleEn: "Protocol C · Electrolyte Micro-Dispensing",
          detail: ko
            ? "LHCE 60 uL 분주 · 코인/파우치 셀 조립 대기열 준비 완료"
            : "60 uL LHCE Dosing · Coin/Pouch Cell Assembly Queue Ready"
        }
      };
      const m = modes[state.pgRobotMode] || modes.vial;
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "6축 자율합성 로봇팔 제어기 (담당: 진채윤)" : "6-Axis Cobot Synth Controller (Chaeyun Jin)"}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn secondary ${state.pgRobotMode === "vial" ? "active" : ""}" data-pg-robo="vial">${ko ? "바이알 피킹" : "Vial Pick"}</button>
            <button type="button" class="sim-btn secondary ${state.pgRobotMode === "mix" ? "active" : ""}" data-pg-robo="mix">${ko ? "전구체 배합" : "Batch Mix"}</button>
            <button type="button" class="sim-btn secondary ${state.pgRobotMode === "dispense" ? "active" : ""}" data-pg-robo="dispense">${ko ? "정밀 분주" : "Dispense"}</button>
          </div>
          <div class="sim-output" style="margin-bottom:10px;">
            <div style="font-weight:700;color:var(--navy);margin-bottom:4px;">${escapeHtml(ko ? m.titleKo : m.titleEn)}</div>
            <div style="font-size:12.5px;color:var(--ink-secondary);">${escapeHtml(m.detail)}</div>
          </div>
          <div class="sim-actions" style="margin-bottom:0;">
            <button type="button" class="sim-btn" id="pg-robo-turbo">
              ${state.pgRobotTurbo ? (ko ? "로봇팔 터보 가동 중 (2x)" : "Cobot Turbo ON (2x)") : ko ? "로봇팔 고속 합성 가동 (2x)" : "Run High-Speed Cobot (2x)"}
            </button>
            <button type="button" class="sim-btn secondary" id="pg-coffee-btn">
              ${state.pgCoffeeBoost ? (ko ? "속도 부스트 ON" : "Speed 1.5x ON") : ko ? "에스프레소 부스트" : "Coffee Boost"}
            </button>
          </div>
        </div>
      `;
    } else if (st.id === "aibat") {
      const cells = {
        ncm811: {
          name: ko ? "NCM811 || 흑연-SiO 파우치 셀 (1C / 25 °C)" : "NCM811 || Graphite-SiO Pouch Cell (1C / 25 °C)",
          metrics: [
            [ko ? "AI 예측 수명 (80% SoH)" : "Predicted 80% SoH Life", ko ? "1,440 사이클" : "1,440 Cycles"],
            [ko ? "모델 예측 정확도 (R² / RMSE)" : "Test Accuracy (R² / RMSE)", ko ? "0.964 / 21 사이클" : "0.964 / 21 Cycles"],
            [ko ? "핵심 열화 인자 (SHAP #1)" : "Top Descriptor (SHAP #1)", ko ? "ΔQ(V)_100-10 분산" : "ΔQ(V)_100-10 Variance"]
          ]
        },
        lfp: {
          name: ko ? "LiFePO4 || 흑연 장수명 셀 (2C / 25 °C)" : "LiFePO4 || Graphite Long-Life Cell (2C / 25 °C)",
          metrics: [
            [ko ? "AI 예측 수명 (80% SoH)" : "Predicted 80% SoH Life", ko ? "3,280 사이클" : "3,280 Cycles"],
            [ko ? "모델 예측 정확도 (R² / RMSE)" : "Test Accuracy (R² / RMSE)", ko ? "0.971 / 34 사이클" : "0.971 / 34 Cycles"],
            [ko ? "핵심 열화 인자 (SHAP #1)" : "Top Descriptor (SHAP #1)", ko ? "dQ/dV 피크 이동 (3.42 V)" : "dQ/dV Peak Shift (3.42 V)"]
          ]
        },
        fastsi: {
          name: ko ? "급속충전 SiC-흑연 음극 셀 (4C)" : "Fast-Charge SiC-Graphite Anode Cell (4C)",
          metrics: [
            [ko ? "AI 예측 수명 (80% SoH)" : "Predicted 80% SoH Life", ko ? "920 사이클 (@ 4C)" : "920 Cycles (@ 4C)"],
            [ko ? "15분 급속충전 유지율" : "15-min Fast-Charge Ret.", ko ? "500 사이클에서 91.8%" : "91.8% @ 500 Cycles"],
            [ko ? "핵심 열화 인자 (SHAP #1)" : "Top Descriptor (SHAP #1)", ko ? "초기 CE 및 R_ct 기울기" : "CE_initial & R_ct Slope"]
          ]
        }
      };
      const c = cells[state.pgAiCell] || cells.ncm811;
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "AI 배터리 수명 · 열화 예측기 (담당: 이성호)" : "AI Battery Life Predictor (Seongho Lee)"}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn secondary ${state.pgAiCell === "ncm811" ? "active" : ""}" data-pg-aicell="ncm811">NCM811 (1C)</button>
            <button type="button" class="sim-btn secondary ${state.pgAiCell === "lfp" ? "active" : ""}" data-pg-aicell="lfp">LFP (2C)</button>
            <button type="button" class="sim-btn secondary ${state.pgAiCell === "fastsi" ? "active" : ""}" data-pg-aicell="fastsi">${ko ? "급속충전 Si (4C)" : "Fast-Si (4C)"}</button>
          </div>
          <div class="sim-output">
            <div style="font-weight:700;color:var(--navy);margin-bottom:6px;">${escapeHtml(c.name)}</div>
            ${c.metrics
              .map(
                ([k, v]) => `
              <div class="slurm-row" style="font-family:inherit;">
                <span style="color:var(--ink-secondary);">${escapeHtml(k)}</span>
                <strong style="color:var(--navy);">${escapeHtml(v)}</strong>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `;
    } else if (st.id === "lime") {
      const elMap = {
        lhce: {
          name: "Controlled-AGG LHCE (LiFSI / DME / TTE)",
          metrics: [
            [ko ? "1차 용매화 껍질 (Solvation)" : "Primary Solvation Sheath", "Controlled CIP / AGG (FSI⁻-rich)"],
            [ko ? "형성 계면층 (SEI 조성)" : "Resulting SEI Chemistry", "Inorganic LiF / Li2O-rich SEI"],
            [ko ? "리튬메탈 쿨롱 효율 (CE)" : "Li-Metal Coulombic Eff.", "99.58% (Dendrite-Free)"]
          ]
        },
        dielectric: {
          name: "Dielectric-Guided fluorinated Ether Electrolyte",
          metrics: [
            [ko ? "1차 용매화 껍질 (Solvation)" : "Primary Solvation Sheath", "Balanced Anion-Solvent Shell"],
            [ko ? "형성 계면층 (SEI 조성)" : "Resulting SEI Chemistry", "Thin Dual-Layer LiF-Li3N SEI"],
            [ko ? "리튬메탈 쿨롱 효율 (CE)" : "Li-Metal Coulombic Eff.", "99.42% (Fast Desolvation)"]
          ]
        },
        carbonate: {
          name: "Conventional 1M LiPF6 in EC/DEC (Baseline)",
          metrics: [
            [ko ? "1차 용매화 껍질 (Solvation)" : "Primary Solvation Sheath", "Solvent-Separated SSIP (EC-rich)"],
            [ko ? "형성 계면층 (SEI 조성)" : "Resulting SEI Chemistry", "Organic RCO2Li-rich Mosaic SEI"],
            [ko ? "리튬메탈 쿨롱 효율 (CE)" : "Li-Metal Coulombic Eff.", "92.4% (Whisker / Dendrite Risk)"]
          ]
        }
      };
      const el = elMap[state.pgLimeSystem] || elMap.lhce;
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "리튬메탈 액체전해질 용매화 시뮬레이터 (담당: 이운환)" : "Li-Metal Solvation & SEI Simulator (Un Hwan Lee)"}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn secondary ${state.pgLimeSystem === "lhce" ? "active" : ""}" data-pg-lime="lhce">${ko ? "국소고농도 LHCE" : "LHCE (AGG)"}</button>
            <button type="button" class="sim-btn secondary ${state.pgLimeSystem === "dielectric" ? "active" : ""}" data-pg-lime="dielectric">${ko ? "유전율 제어 전해질" : "Dielectric Salt"}</button>
            <button type="button" class="sim-btn secondary ${state.pgLimeSystem === "carbonate" ? "active" : ""}" data-pg-lime="carbonate">${ko ? "일반 카보네이트" : "EC/DEC Baseline"}</button>
          </div>
          <div class="sim-output">
            <div style="font-weight:700;color:var(--navy);margin-bottom:6px;">${escapeHtml(el.name)}</div>
            ${el.metrics
              .map(
                ([k, v]) => `
              <div class="slurm-row" style="font-family:inherit;">
                <span style="color:var(--ink-secondary);">${escapeHtml(k)}</span>
                <strong style="color:var(--navy);">${escapeHtml(v)}</strong>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `;
    } else if (st.id === "lmo") {
      const strainMap = {
        "-2": {
          label: "Compressive Strain (-2.0% · C2/m Li2MnO3)",
          ea: "0.54 eV (Sluggish Hopping)",
          redox: "O–O Dimerization Suppressed, Narrowed Channel"
        },
        "0": {
          label: "Equilibrium Monoclinic Li2MnO3 (0.0% · C2/m)",
          ea: "0.42 eV (Chem. Mater. 2024)",
          redox: "Honeycomb LiMn6 Ordering · Reversible O-Redox"
        },
        "+2": {
          label: "Tensile Strain (+2.0% · Expanded Slab)",
          ea: "0.33 eV (Fast Li+ Transport)",
          redox: "Widened d-Spacing · Lowered Activation Barrier"
        }
      };
      const sm = strainMap[state.pgLmoStrain] || strainMap["0"];
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "LMO 격자 변형 & Li+ 확산 홀로그램 (담당: 손무근)" : "LMO Lattice Strain & Li+ Hopping (Mu Geun Son)"}</div>
          <img src="assets/home_q3.webp?v=${ASSET_VER}" alt="Monoclinic Li2MnO3" class="crystal-preview-mini">
          <div style="font-weight:700;font-size:13px;color:var(--navy);margin-bottom:6px;">${escapeHtml(sm.label)}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn secondary ${state.pgLmoStrain === "-2" ? "active" : ""}" data-pg-strain="-2">${ko ? "압축 -2%" : "Strain -2%"}</button>
            <button type="button" class="sim-btn secondary ${state.pgLmoStrain === "0" ? "active" : ""}" data-pg-strain="0">${ko ? "평형 0%" : "Equil. 0%"}</button>
            <button type="button" class="sim-btn secondary ${state.pgLmoStrain === "+2" ? "active" : ""}" data-pg-strain="+2">${ko ? "인장 +2%" : "Strain +2%"}</button>
          </div>
          <div class="sim-output" style="margin-bottom:8px;">
            <div class="slurm-row" style="font-family:inherit;"><span>${ko ? "NEB Li+ 확산 장벽 (Ea)" : "NEB Li+ Barrier (Ea)"}</span><strong>${escapeHtml(sm.ea)}</strong></div>
            <div class="slurm-row" style="font-family:inherit;"><span>${ko ? "국소 메커니즘" : "Local Mechanism"}</span><strong>${escapeHtml(sm.redox)}</strong></div>
          </div>
          <button type="button" class="sim-btn" id="pg-toggle-diff">
            ${state.pgDiffusion ? (ko ? "Li+ 3D 확산 애니메이션 끄기" : "Pause Li+ Hopping") : ko ? "Li+ 3D 확산 애니메이션 켜기" : "Animate Li+ Hopping"}
          </button>
        </div>
      `;
    } else if (st.id === "sac") {
      const sacMap = {
        con4_strain: {
          name: "Tensile-Strained Co–N4 / Graphene (+3% · Nanoscale 2026)",
          spin: "Intermediate Spin (d_yz / d_z2 Tuned)",
          eta: "η_ORR = 0.29 V · η_OER = 0.34 V (Bifunctional Peak)"
        },
        con4_flat: {
          name: "Unstrained Planar Co–N4 Active Site (0% Strain)",
          spin: "Low Spin (S = 1/2)",
          eta: "η_ORR = 0.41 V · Strong *OH Binding"
        },
        mnn4_spin: {
          name: "Axial-Regulated Mn–N4 Single-Atom Center (JACS Cover)",
          spin: "High-to-Intermediate Spin Transition",
          eta: "η_ORR = 0.27 V · Scaling Relation Broken"
        }
      };
      const sc = sacMap[state.pgSacSite] || sacMap.con4_strain;
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "SAC 단일원자 스핀·변형 탐색기 (담당: 이소윤)" : "SAC Spin & Strain Explorer (Soyun Lee)"}</div>
          <img src="assets/home_sac.webp?v=${ASSET_VER}" alt="Planar Co-N4 SAC" class="crystal-preview-mini">
          <div style="font-weight:700;font-size:13px;color:var(--navy);margin-bottom:6px;">${escapeHtml(sc.name)}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn secondary ${state.pgSacSite === "con4_strain" ? "active" : ""}" data-pg-sac="con4_strain">${ko ? "변형 Co–N4" : "Strained Co–N4"}</button>
            <button type="button" class="sim-btn secondary ${state.pgSacSite === "con4_flat" ? "active" : ""}" data-pg-sac="con4_flat">${ko ? "평면 Co–N4" : "Planar Co–N4"}</button>
            <button type="button" class="sim-btn secondary ${state.pgSacSite === "mnn4_spin" ? "active" : ""}" data-pg-sac="mnn4_spin">${ko ? "스핀제어 Mn–N4" : "Spin Mn–N4"}</button>
          </div>
          <div class="sim-output" style="margin-bottom:8px;">
            <div class="slurm-row" style="font-family:inherit;"><span>${ko ? "3d 스핀 상태" : "3d Spin State"}</span><strong>${escapeHtml(sc.spin)}</strong></div>
            <div class="slurm-row" style="font-family:inherit;"><span>${ko ? "촉매 활성" : "Activity"}</span><strong>${escapeHtml(sc.eta)}</strong></div>
          </div>
          <button type="button" class="sim-btn" id="pg-toggle-sac-spin">
            ${state.pgSacSpinAnim ? (ko ? "3D 스핀 궤도 회전 끄기" : "Pause 3D Spin Orbitals") : ko ? "3D 스핀 궤도 회전 켜기" : "Animate 3D Spin Orbitals"}
          </button>
        </div>
      `;
    } else if (st.id === "hpc") {
      const hpcPresets = {
        vasp_lmo: {
          btnKo: "VASP 양극재",
          btnEn: "VASP DFT",
          jobName: "dft_lmo_c2m",
          nodes: "cpu-epyc64",
          cmd: "#SBATCH -J dft_lmo_c2m -p cpu-epyc64 -n 64\nmpirun -np 64 vasp_std # PBE+U Li2MnO3"
        },
        mlip_md: {
          btnKo: "MLIP 합성MD",
          btnEn: "MLIP MD",
          jobName: "mlip_argyrodite",
          nodes: "gpu-a100x4",
          cmd: "#SBATCH -J mlip_argyrodite -p gpu-a100x4 --gpus=4\npython run_mace_npt.py --temp 820K"
        },
        kang_d3: {
          btnKo: "KANG-D3 촉매",
          btnEn: "KANG-D3 SAC",
          jobName: "dft_kang_d3_sac",
          nodes: "gpu-v100x2",
          cmd: "#SBATCH -J dft_kang_d3_sac -p gpu-v100x2 --gpus=2\nmpirun vasp_gam # Co-N4 Spin + KANG-D3"
        }
      };
      const curPreset = hpcPresets[state.pgHpcPreset] || hpcPresets.vasp_lmo;
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "실시간 SLURM 잡 제출 콘솔 (담당: 이희열)" : "SLURM sbatch Compute Console (Huiyeol Lee)"}</div>
          <div class="sim-actions">
            ${Object.entries(hpcPresets)
              .map(
                ([key, p]) =>
                  `<button type="button" class="sim-btn secondary ${state.pgHpcPreset === key ? "active" : ""}" data-pg-hpc-preset="${key}">${escapeHtml(ko ? p.btnKo : p.btnEn)}</button>`
              )
              .join("")}
          </div>
          <pre style="margin:0 0 10px;white-space:pre-wrap;font-size:11.5px;background:#09111f;padding:9px 10px;border-radius:6px;border:1px solid #1e3a5f;color:#7dd3fc;">${escapeHtml(curPreset.cmd)}</pre>
          <div class="sim-actions">
            <button type="button" class="sim-btn" id="pg-submit-job">$ sbatch run_slurm.sh</button>
            <button type="button" class="sim-btn secondary" id="pg-reset-jobs">${ko ? "큐 초기화" : "Reset Queue"}</button>
          </div>
          <div class="sim-output">
            ${state.pgSlurmJobs
              .map(
                (j) => `
              <div class="slurm-row">
                <span>${escapeHtml(j.id)} · ${escapeHtml(j.name)} (${escapeHtml(j.nodes)})</span>
                <span class="slurm-badge ${j.state === "PENDING" ? "pending" : ""}">${escapeHtml(j.state)}</span>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `;
    }

    return `
      <div class="pg-drawer-zones" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
        ${PG_STATIONS.map((s) => {
          const visited = state.pgVisitedZones.includes(s.id);
          return `<button type="button" class="station-chip ${state.pgStation === s.id ? "active" : ""} ${visited ? "visited" : ""}" data-pg-tp="${s.id}" style="font-size:11.5px;padding:4px 9px;">${ko ? s.shortKo : s.shortEn}</button>`;
        }).join("")}
      </div>
      <div class="panel-station-eyebrow">${ko ? st.eyebrowKo : st.eyebrowEn}</div>
      <h2 class="panel-station-title">${ko ? st.titleKo : st.titleEn}</h2>
      <p class="panel-station-desc">${ko ? st.descKo : st.descEn}</p>
      ${bodyHtml}
      <div style="font-size:12px;color:var(--ink-muted);">
        ${ko ? "팁: 화면 클릭으로 1인칭 탐험 · WASD 이동 · E/클릭 상호작용 · B 부스 꾸미기" : "Tip: Click screen for 1st-person look · WASD move · E/Click interact · B decorate booth"}
      </div>
    `;
  }

  function hasMembersHubBottomNav() {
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

  function renderPlaygroundMobileBottomNavHtml() {
    if (!hasMembersHubBottomNav()) return "";
    let unreadCount = 0;
    try {
      const raw = window.localStorage.getItem("dilab_board_notifications_v1");
      const arr = raw ? JSON.parse(raw) : [];
      if (Array.isArray(arr)) unreadCount = arr.length;
    } catch (_) {}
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
        <a href="#board" class="mbn-item">
          <span class="mbn-icon-wrap">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
            </svg>
            ${badgeHtml}
          </span>
          <span>게시판</span>
        </a>
        <a href="#playground" class="mbn-item active" aria-current="page">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="6" y1="11" x2="10" y2="11"></line>
            <line x1="8" y1="9" x2="8" y2="13"></line>
            <line x1="15" y1="12" x2="15.01" y2="12"></line>
            <line x1="18" y1="10" x2="18.01" y2="10"></line>
            <path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"></path>
          </svg>
          <span>게임</span>
        </a>
        <button type="button" class="mbn-item mbn-primary" id="pg-mobile-compose-btn">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 20h9"></path>
            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
          </svg>
          <span>글쓰기</span>
        </button>
      </nav>
    `;
  }

  function renderPlayground() {
    const ko = state.lang === "ko";
    if (!state.pgActiveGame) {
      return `
        <div class="container playground-shell">
          <div class="page-header" style="margin-bottom:28px;">
            <div class="page-eyebrow">${ko ? "인터랙티브 플레이그라운드 · 아케이드" : "Interactive Playground · Lab Arcade"}</div>
            <h1 class="page-title">DI Lab Playground</h1>
            <p class="page-desc">${escapeHtml(
              getPageDesc(
                "playground",
                ko,
                "Data Intelligence Lab의 연구 세계를 직접 체험해 볼 수 있는 인터랙티브 게임 허브입니다. 플레이할 게임을 클릭해 입장하세요.",
                "Select an interactive experience below to launch into Data Intelligence Lab's virtual worlds and mini-games."
              )
            )}</p>
          </div>

          <div class="pg-hub-grid">
            ${PG_GAMES.map((g) => {
              const tags = ko ? g.tagsKo : g.tagsEn;
              if (!g.playable) {
                return `
                  <article class="pg-game-card upcoming" aria-disabled="true">
                    <div class="pg-game-thumb upcoming-thumb">
                      <div class="pg-upcoming-icon">+</div>
                      <div class="pg-upcoming-label">${ko ? "신규 게임 슬롯" : "New Game Slot"}</div>
                    </div>
                    <div class="pg-game-body">
                      <div class="pg-game-badge muted">${escapeHtml(ko ? g.badgeKo : g.badgeEn)}</div>
                      <h2 class="pg-game-title">${escapeHtml(ko ? g.titleKo : g.titleEn)}</h2>
                      <p class="pg-game-desc">${escapeHtml(ko ? g.descKo : g.descEn)}</p>
                      <div class="pg-game-footer">
                        <div class="pg-game-tags">
                          ${tags.map((t) => `<span class="pg-game-tag">${escapeHtml(t)}</span>`).join("")}
                        </div>
                        <span class="pg-play-cta disabled">${ko ? "준비 중" : "Coming Soon"}</span>
                      </div>
                    </div>
                  </article>
                `;
              }
              return `
                <article class="pg-game-card playable" data-launch-game="${g.id}" tabindex="0" role="button" aria-label="${escapeHtml(ko ? g.titleKo : g.titleEn)}">
                  <div class="pg-game-thumb">
                    <img src="${g.thumb}" alt="${escapeHtml(ko ? g.titleKo : g.titleEn)}">
                  </div>
                  <div class="pg-game-body">
                    <div class="pg-game-badge">${escapeHtml(ko ? g.badgeKo : g.badgeEn)}</div>
                    <div class="pg-title-row">
                      <h2 class="pg-game-title">${escapeHtml(ko ? g.titleKo : g.titleEn)}</h2>
                      ${renderLikeButtonHtml(g.id)}
                    </div>
                    <p class="pg-game-desc">${escapeHtml(ko ? g.descKo : g.descEn)}</p>
                    <div class="pg-game-footer">
                      <div class="pg-game-tags">
                        ${tags.map((t) => `<span class="pg-game-tag">${escapeHtml(t)}</span>`).join("")}
                      </div>
                      <span class="pg-play-cta">${ko ? "▶ 게임 시작" : "▶ Play Now"}</span>
                    </div>
                  </div>
                </article>
              `;
            }).join("")}
          </div>
        </div>
        ${renderPlaygroundMobileBottomNavHtml()}
      `;
    }

    if (state.pgActiveGame === "proctor_race") {
      return `
        <div id="race-app-root" class="race-immersive-root">
          <div class="race-loading-screen">
            <div class="admin-gate-badge">DI LAB ARCADE</div>
            <p style="margin:8px 0 0;color:#cbd5e1;">${
              ko ? "311 Grand Prix 복셀 레이싱을 불러오는 중입니다..." : "Loading 311 Grand Prix Voxel Racing..."
            }</p>
          </div>
        </div>
      `;
    }

    if (state.pgActiveGame === "your_home_is_here") {
      return `
        <div class="yhih-embed-wrap" style="position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;z-index:9999;background:#0b1626;">
          <button type="button" class="pg-hud-btn pg-exit-btn" id="yhih-exit-btn" aria-label="허브로 나가기" style="position:absolute;top:calc(env(safe-area-inset-top, 0px) + 12px);left:calc(env(safe-area-inset-left, 0px) + 12px);z-index:20;min-height:36px;">
            &larr; ${ko ? "나가기" : "Exit"}
          </button>
          <iframe src="your-home-is-here/index.html?v=${ASSET_VER}" title="Your Home Is Here" style="width:100%;height:100%;border:0;display:block;" allow="pointer-lock; fullscreen" allowfullscreen></iframe>
        </div>
      `;
    }

    return `
      <div class="pg-immersive-root">
        <div class="metaverse-viewport">
          <canvas id="metaverse-canvas" tabindex="0" aria-label="DI Lab 3D Playground Canvas"></canvas>

          <!-- Floating Top-Left Minimal Status & Controls -->
          <div class="pg-hud-topleft">
            <button type="button" class="pg-hud-btn pg-exit-btn" id="pg-back-to-hub" aria-label="허브로 나가기">
              &larr; ${ko ? "나가기" : "Exit"}
            </button>
            <span class="pg-explore-pill ${state.pgVisitedZones.length >= 7 ? "complete" : ""}" id="pg-explore-pill">
              ${ko ? `스탬프 ${state.pgVisitedZones.length}/7` : `Stamps ${state.pgVisitedZones.length}/7`}
            </span>
            <button type="button" class="pg-hud-btn" id="pg-fp-toggle" style="display:none;" title="Return to 1st-Person View">${ko ? "1인칭으로 복귀" : "Return to 1st-Person"}</button>
            <div class="pg-meta-settings-wrap">
              <button type="button" class="pg-hud-btn" id="pg-meta-settings-btn" aria-expanded="false" aria-controls="pg-meta-settings-pop" title="Display & Audio Settings">${ko ? "설정 ▾" : "Settings ▾"}</button>
              <div class="pg-meta-settings-pop" id="pg-meta-settings-pop" role="menu" aria-label="표시 및 오디오 설정">
                <button type="button" class="pg-hud-btn" id="pg-diorama-btn" title="Toggle 3rd-Person Architectural Diorama View">${ko ? "상공 디오라마 뷰" : "Diorama Overview"}</button>
                <button type="button" class="pg-hud-btn" id="pg-fs-btn" title="Toggle Browser Fullscreen">${ko ? "전체화면" : "Fullscreen"}</button>
                <button type="button" class="pg-hud-btn" id="pg-gfx-toggle" title="Toggle Graphics Quality (PBR / Light)">${
                  window.YHIHCore && window.YHIHCore.getGraphicsQuality && window.YHIHCore.getGraphicsQuality() === "low"
                    ? (ko ? "그래픽: 가벼움" : "GFX: Light")
                    : (ko ? "그래픽: PBR" : "GFX: PBR")
                }</button>
                <button type="button" class="pg-hud-btn sfx-btn" id="pg-sfx-toggle" title="Toggle Sound FX">${state.pgMuted ? "SFX Off" : "SFX On"}</button>
              </div>
            </div>
          </div>

          <div class="pg-stamp-toast" id="pg-stamp-toast" aria-live="polite"></div>

          <!-- Circular GTA-Style Rotating Radar -->
          <canvas id="pg-minimap" class="pg-minimap-radar" width="156" height="156" aria-hidden="true"></canvas>

          <div class="pg-interact-prompt" id="pg-interact-prompt" aria-live="polite"></div>
          <div class="fp-crosshair active" id="pg-fp-crosshair" aria-hidden="true"></div>

          <div class="pg-loading-overlay active" id="pg-loading-overlay">
            <div class="pg-loading-spinner"></div>
            <div class="pg-loading-text">${ko ? "3D 연구실 엔진 불러오는 중..." : "Loading 3D Laboratory Engine..."}</div>
          </div>

          <div class="pg-dream-modal" id="pg-dream-modal" aria-hidden="true" role="dialog" aria-labelledby="pg-dream-question">
            <div class="pg-dream-card">
              <div class="pg-dream-speaker" id="pg-dream-speaker">${ko ? "강준희 교수님" : "Prof. Joonhee Kang"}</div>
              <div class="pg-dream-question" id="pg-dream-question">${
                ko ? "“정말 꿈에서 깨고 싶어?”" : "“Do you really want to wake up from the dream?”"
              }</div>
              <div class="pg-dream-sub" id="pg-dream-sub">${
                ko
                  ? "‘네’를 선택하면 현재 시점을 종료하고 3인칭 상공 전체뷰로 전환합니다."
                  : "Choose ‘Yes’ to switch into the 3rd-person overhead whole-lab view."
              }</div>
              <div class="pg-dream-actions">
                <button type="button" class="pg-dream-btn yes" id="pg-dream-yes">${ko ? "네" : "Yes"}</button>
                <button type="button" class="pg-dream-btn no" id="pg-dream-no">${ko ? "아니오" : "No"}</button>
              </div>
            </div>
          </div>

          <div class="matrix-sync-overlay" id="pg-matrix-overlay" aria-hidden="true">
            <div class="matrix-terminal-box" id="pg-matrix-log"></div>
          </div>

          <!-- Right Collapsible Glass Lab HUD Drawer -->
          <div class="pg-hud-drawer-wrap${state.pgDrawerOpen ? " open" : ""}" id="pg-hud-drawer-wrap">
            <button type="button" class="pg-drawer-toggle" id="pg-drawer-toggle" aria-expanded="${state.pgDrawerOpen}" title="Toggle Lab HUD Drawer (Tab)">
              <span>[Tab]</span> ${ko ? "연구실 HUD" : "Lab HUD"}
            </button>
            <aside class="metaverse-panel" id="metaverse-panel">
              ${renderPlaygroundPanel()}
            </aside>
          </div>

          <!-- Bottom-Center Action & Control Dock -->
          <div class="pg-hud-bottom">
            <div class="pg-hud-actions">
              <span class="pikmin-hud-badge" id="pg-pikmin-badge">${ko ? "동료 0명" : "Squad: 0"}</span>
              <button type="button" class="dpad-btn action-pill pg-interact-pill" id="pg-interact-btn" title="Interact (E)">${ko ? "상호작용(E)" : "Interact(E)"}</button>
              <button type="button" class="dpad-btn pikmin-btn" id="pg-whistle-btn" title="Whistle Gather (R)">${ko ? "호루라기(R)" : "Whistle(R)"}</button>
              <button type="button" class="dpad-btn pikmin-btn" id="pg-throw-btn" title="Throw (F)">${ko ? "던지기(F)" : "Throw(F)"}</button>
              <button type="button" class="dpad-btn action-pill" id="pg-drop-btn" title="Release All (Q)">${ko ? "내려놓기(Q)" : "Drop(Q)"}</button>
            </div>
            <div class="pg-key-hints">${
              ko
                ? "<kbd>WASD</kbd> 이동 · <kbd>Shift</kbd> 질주 · <kbd>Space</kbd> 점프 · <kbd>E</kbd>/<kbd>Click</kbd> 상호작용 · <kbd>B</kbd> 부스 꾸미기 · <kbd>Tab</kbd> HUD"
                : "<kbd>WASD</kbd> Move · <kbd>Shift</kbd> Sprint · <kbd>Space</kbd> Jump · <kbd>E</kbd>/<kbd>Click</kbd> Interact · <kbd>B</kbd> Decorate · <kbd>Tab</kbd> HUD"
            }</div>
            <div class="metaverse-arrow-pad pg-touch-pad" role="group" aria-label="Directional Controls">
              <button type="button" class="dpad-btn dpad-arrow dpad-up" data-dpad="0,-1" title="Forward">&uarr;</button>
              <button type="button" class="dpad-btn dpad-arrow dpad-left" data-dpad="-1,0" title="Left">&larr;</button>
              <button type="button" class="dpad-btn dpad-arrow dpad-down" data-dpad="0,1" title="Backward">&darr;</button>
              <button type="button" class="dpad-btn dpad-arrow dpad-right" data-dpad="1,0" title="Right">&rarr;</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function refreshPlaygroundPanelOnly() {
    const panel = document.getElementById("metaverse-panel");
    if (!panel) return;
    panel.innerHTML = renderPlaygroundPanel();
    document.querySelectorAll("[data-pg-tp]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-pg-tp") === state.pgStation);
    });
    bindPlaygroundPanelControls();
  }

  function bindPlaygroundPanelControls() {
    document.querySelectorAll("[data-pg-tp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-pg-tp");
        const st = PG_STATIONS.find((s) => s.id === id);
        if (st) {
          state.pgStation = id;
          markZoneVisited(id);
          if (typeof window.__pgTeleport3D === "function") {
            window.__pgTeleport3D(id);
          }
          refreshPlaygroundPanelOnly();
        }
      });
    });
    document.querySelectorAll("[data-pg-kg]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pgKgTopic = btn.getAttribute("data-pg-kg");
        refreshPlaygroundPanelOnly();
      });
    });
    document.querySelectorAll("[data-pg-robo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pgRobotMode = btn.getAttribute("data-pg-robo");
        refreshPlaygroundPanelOnly();
      });
    });
    const roboTurbo = document.getElementById("pg-robo-turbo");
    if (roboTurbo) {
      roboTurbo.addEventListener("click", () => {
        state.pgRobotTurbo = !state.pgRobotTurbo;
        refreshPlaygroundPanelOnly();
      });
    }
    document.querySelectorAll("[data-pg-aicell]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pgAiCell = btn.getAttribute("data-pg-aicell");
        refreshPlaygroundPanelOnly();
      });
    });
    document.querySelectorAll("[data-pg-lime]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pgLimeSystem = btn.getAttribute("data-pg-lime");
        refreshPlaygroundPanelOnly();
      });
    });
    document.querySelectorAll("[data-pg-strain]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pgLmoStrain = btn.getAttribute("data-pg-strain");
        refreshPlaygroundPanelOnly();
      });
    });
    const toggleDiff = document.getElementById("pg-toggle-diff");
    if (toggleDiff) {
      toggleDiff.addEventListener("click", () => {
        state.pgDiffusion = !state.pgDiffusion;
        refreshPlaygroundPanelOnly();
      });
    }
    document.querySelectorAll("[data-pg-sac]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pgSacSite = btn.getAttribute("data-pg-sac");
        refreshPlaygroundPanelOnly();
      });
    });
    const toggleSacSpin = document.getElementById("pg-toggle-sac-spin");
    if (toggleSacSpin) {
      toggleSacSpin.addEventListener("click", () => {
        state.pgSacSpinAnim = !state.pgSacSpinAnim;
        refreshPlaygroundPanelOnly();
      });
    }
    const coffeeBtn = document.getElementById("pg-coffee-btn");
    if (coffeeBtn) {
      coffeeBtn.addEventListener("click", () => {
        state.pgCoffeeBoost = !state.pgCoffeeBoost;
        refreshPlaygroundPanelOnly();
      });
    }
    document.querySelectorAll("[data-pg-hpc-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pgHpcPreset = btn.getAttribute("data-pg-hpc-preset");
        refreshPlaygroundPanelOnly();
      });
    });
    const submitJobBtn = document.getElementById("pg-submit-job");
    if (submitJobBtn) {
      submitJobBtn.addEventListener("click", () => {
        const presetMeta = {
          vasp_lmo: { name: "dft_lmo_c2m", nodes: "cpu-epyc64" },
          mlip_md: { name: "mlip_argyrodite", nodes: "gpu-a100x4" },
          kang_d3: { name: "dft_kang_d3_sac", nodes: "gpu-v100x2" }
        };
        const chosen = presetMeta[state.pgHpcPreset] || presetMeta.vasp_lmo;
        const maxId = state.pgSlurmJobs.reduce((acc, j) => Math.max(acc, Number(j.id) || 84201), 84201);
        const nextId = String(maxId + 1);
        const promoted = state.pgSlurmJobs.map((j) =>
          j.state === "PENDING" ? Object.assign({}, j, { state: "RUNNING" }) : j
        );
        const runningCount = promoted.filter((j) => j.state === "RUNNING").length;
        const newJob = {
          id: nextId,
          name: chosen.name,
          nodes: chosen.nodes,
          state: runningCount >= 4 ? "PENDING" : "RUNNING"
        };
        state.pgSlurmJobs = [newJob].concat(promoted).slice(0, 6);
        if (typeof window.__pgNotifyJobSubmit === "function") {
          window.__pgNotifyJobSubmit(newJob);
        }
        refreshPlaygroundPanelOnly();
      });
    }
    const resetJobsBtn = document.getElementById("pg-reset-jobs");
    if (resetJobsBtn) {
      resetJobsBtn.addEventListener("click", () => {
        state.pgSlurmJobs = [
          { id: "84192", name: "dft_lmo_strain", nodes: "cpu-epyc64", state: "RUNNING" },
          { id: "84195", name: "lhce_li_sei_md", nodes: "cpu-epyc64", state: "RUNNING" },
          { id: "84201", name: "dft_con4_spin", nodes: "gpu-v100x2", state: "RUNNING" }
        ];
        refreshPlaygroundPanelOnly();
      });
    }
    document.querySelectorAll("#metaverse-panel [data-cover-img]").forEach((el) => {
      el.addEventListener("click", () => {
        openLightbox(el.getAttribute("data-cover-img"), el.getAttribute("data-cover-title"), "");
      });
    });
  }

  async function ensureYHIHEngineLoaded() {
    if (typeof window.DILabFaceCrop !== "object") {
      await loadScriptOnce(`js/face_crop.js?v=${ASSET_VER}`);
    }
    if (typeof THREE === "undefined") {
      await loadScriptOnce(`js/three.min.js?v=${ASSET_VER}`);
    }
    if (typeof window.YHIHRegistry !== "object") {
      await loadScriptOnce(`your-home-is-here/js/engine/yhih_registry.js?v=${ASSET_VER}`);
    }
    if (typeof window.YHIHCore !== "object") {
      await loadScriptOnce(`your-home-is-here/js/engine/yhih_core.js?v=${ASSET_VER}`);
    }
    if (window.YHIHCore && typeof window.YHIHCore.configure === "function") {
      window.YHIHCore.configure({ assetBase: "assets/" });
    }
    if (typeof window.YHIHAvatar !== "object") {
      await loadScriptOnce(`your-home-is-here/js/engine/yhih_avatar.js?v=${ASSET_VER}`);
    }
    if (typeof window.YHIHProps !== "object") {
      await loadScriptOnce(`your-home-is-here/js/props.js?v=${ASSET_VER}`);
    }
    if (typeof window.YHIHLabObjects !== "object") {
      await loadScriptOnce(`your-home-is-here/js/engine/yhih_lab_objects.js?v=${ASSET_VER}`);
    }
  }

  async function initPlaygroundCanvas() {
    if (pgCleanupFn) {
      pgCleanupFn();
      pgCleanupFn = null;
    }
    const canvas = document.getElementById("metaverse-canvas");
    if (!canvas) return;

    const tokenAtStart = asyncMountToken;

    const drawerWrap = document.getElementById("pg-hud-drawer-wrap");
    const drawerBtn = document.getElementById("pg-drawer-toggle");
    const toggleDrawer = (force) => {
      if (!drawerWrap) return;
      const next = typeof force === "boolean" ? force : !drawerWrap.classList.contains("open");
      state.pgDrawerOpen = next;
      drawerWrap.classList.toggle("open", next);
      if (drawerBtn) drawerBtn.setAttribute("aria-expanded", String(next));
    };
    if (drawerBtn) {
      drawerBtn.addEventListener("click", () => {
        drawerBtn.blur();
        toggleDrawer();
      });
    }

    const fsBtn = document.getElementById("pg-fs-btn");
    const updateFsLabel = () => {
      if (!fsBtn) return;
      const koNow = state.lang === "ko";
      fsBtn.textContent = document.fullscreenElement
        ? (koNow ? "창모드" : "Windowed")
        : (koNow ? "전체화면" : "Fullscreen");
    };
    if (fsBtn) {
      updateFsLabel();
      fsBtn.addEventListener("click", () => {
        fsBtn.blur();
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else {
          document.documentElement.requestFullscreen?.().catch(() => {});
        }
      });
    }
    const metaSettingsBtn = document.getElementById("pg-meta-settings-btn");
    const metaSettingsPop = document.getElementById("pg-meta-settings-pop");
    const closeMetaSettings = () => {
      if (metaSettingsPop) metaSettingsPop.classList.remove("open");
      if (metaSettingsBtn) metaSettingsBtn.setAttribute("aria-expanded", "false");
    };
    if (metaSettingsBtn && metaSettingsPop) {
      metaSettingsBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        metaSettingsBtn.blur();
        const nextOpen = !metaSettingsPop.classList.contains("open");
        metaSettingsPop.classList.toggle("open", nextOpen);
        metaSettingsBtn.setAttribute("aria-expanded", String(nextOpen));
      });
      metaSettingsPop.addEventListener("click", (ev) => ev.stopPropagation());
    }
    const onFsChange = () => updateFsLabel();
    const onTabDrawerKey = (e) => {
      if (e.key !== "Tab") return;
      const ae = document.activeElement;
      if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT" || ae.tagName === "A")) return;
      if (ae && ae.tagName === "BUTTON" && !ae.closest(".pg-immersive-root")) return;
      if (document.getElementById("pg-dream-modal")?.classList.contains("open")) return;
      if (document.getElementById("pg-samtan-viewer")?.style.display === "flex") return;
      if (document.getElementById("member-dossier-modal")?.classList.contains("open")) return;
      if (document.getElementById("lightbox")?.classList.contains("open")) return;
      e.preventDefault();
      toggleDrawer();
    };
    const onMetaSettingsEsc = (e) => {
      if (e.key === "Escape" && metaSettingsPop && metaSettingsPop.classList.contains("open")) closeMetaSettings();
    };
    const cleanupEarlyHandlers = () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("click", closeMetaSettings);
      window.removeEventListener("keydown", onTabDrawerKey);
      window.removeEventListener("keydown", onMetaSettingsEsc);
      if (stampToastTimer) {
        clearTimeout(stampToastTimer);
        stampToastTimer = null;
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("click", closeMetaSettings);
    window.addEventListener("keydown", onTabDrawerKey);
    window.addEventListener("keydown", onMetaSettingsEsc);
    pgCleanupFn = cleanupEarlyHandlers;

    const sfxBtn = document.getElementById("pg-sfx-toggle");
    if (sfxBtn) {
      sfxBtn.addEventListener("click", () => {
        sfxBtn.blur();
        state.pgMuted = !state.pgMuted;
        sfxBtn.textContent = state.pgMuted ? "SFX Off" : "SFX On";
      });
    }

    bindPlaygroundPanelControls();

    const loadingEl = document.getElementById("pg-loading-overlay");
    try {
      await ensureYHIHEngineLoaded();
      if (typeof window.initDILabPlayground3D !== "function") {
        await loadScriptOnce(`js/playground3d.js?v=${ASSET_VER}`);
      }
    } catch (err) {
      if (loadingEl) {
        loadingEl.innerHTML = `<div class="pg-loading-text">${escapeHtml(err.message)}</div>`;
      }
      if (pgCleanupFn) {
        pgCleanupFn();
        pgCleanupFn = null;
      }
      return;
    }
    if (tokenAtStart !== asyncMountToken || !document.getElementById("metaverse-canvas")) {
      if (pgCleanupFn) {
        pgCleanupFn();
        pgCleanupFn = null;
      }
      return;
    }

    if (typeof window.initDILabPlayground3D === "function") {
      // Zone 02 speed toggles drive the 3D arm; each new lab session starts at 1x.
      state.pgRobotTurbo = false;
      state.pgCoffeeBoost = false;
      try {
        const rawCleanup = window.initDILabPlayground3D({
          canvas,
          getState: () => state,
          stations: PG_STATIONS,
          npcs: buildActivePlaygroundNpcs(),
          onExploreZone: (zoneId) => markZoneVisited(zoneId),
          onSelectStation: (stationId, fromClick) => {
            markZoneVisited(stationId);
            const changed = state.pgStation !== stationId;
            state.pgStation = stationId;
            if (fromClick && stationId !== "pi") {
              toggleDrawer(true);
            }
            if (changed || fromClick) {
              refreshPlaygroundPanelOnly();
            }
          }
        });
        if (loadingEl) loadingEl.classList.remove("active");
        pgCleanupFn = () => {
          cleanupEarlyHandlers();
          if (typeof rawCleanup === "function") rawCleanup();
        };
      } catch (err) {
        if (loadingEl) {
          loadingEl.classList.add("active");
          loadingEl.innerHTML = `<div class="pg-loading-text">${escapeHtml(err && err.message ? err.message : "Failed to initialize WebGL 3D Lab.")}</div>`;
        }
        if (pgCleanupFn) {
          pgCleanupFn();
          pgCleanupFn = null;
        }
      }
    } else {
      if (pgCleanupFn) {
        pgCleanupFn();
        pgCleanupFn = null;
      }
    }
  }

  function initHeroInteractiveShowcase() {
    if (heroCleanupFn) {
      heroCleanupFn();
      heroCleanupFn = null;
    }
    const heroCanvas = document.getElementById("hero-lattice-canvas");

    const tabBtns = Array.from(document.querySelectorAll("[data-hero-tab]"));
    const stageEl = document.getElementById("hero-specimen-stage");
    if (tabBtns.length && stageEl) {
      const ko = state.lang === "ko";
      const specs = [
        {
          code: "Li₂MnO₃ · C2/m",
          title: ko ? "단사정계 Li₂MnO₃ 층상 양극재" : "Monoclinic Li₂MnO₃ Layered Cathode",
          journal: "Chem. Mater. 2024",
          tag: "First-Principles DFT",
          metric: "Space Group C2/m · 4.5 V",
          img: `assets/home_q3.webp?v=${ASSET_VER}`,
          alt: "Monoclinic Li2MnO3 layered cathode crystal structure",
          coverTitle: "Monoclinic Li2MnO3 Layered Cathode (C2/m) — Chem. Mater. 2024 (Fig. 1a)"
        },
        {
          code: "Li₆PS₅Cl · Argyrodite",
          title: ko ? "아지로다이트 고체전해질 MLIP 동역학" : "Argyrodite Solid Electrolyte MLIP MD",
          journal: "Chem. Eng. J. 2026",
          tag: "Synthesis MD",
          metric: "10,000+ Atoms · Nanosecond Scale",
          img: `assets/home_argyrodite.webp?v=${ASSET_VER}`,
          alt: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Electrolyte (Chem. Eng. J. 2026)",
          coverTitle: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Solid Electrolyte — Chem. Eng. J. 2026"
        },
        {
          code: "Co–N₄ · Graphene",
          title: ko ? "평면형 Co–N₄ 단일원자 촉매" : "Planar Co–N₄ Single-Atom Catalyst",
          journal: "Nanoscale 2026 · Adv. Sci. 2025",
          tag: "Spin & d-Band",
          metric: "Spin-Polarized Charge Transfer",
          img: `assets/home_sac.webp?v=${ASSET_VER}`,
          alt: "Planar Co-N4 Single-Atom Catalyst on Graphene (Nanoscale 2026)",
          coverTitle: "Planar Co–N₄ Single-Atom Catalyst — Nanoscale 2026 · Adv. Sci. 2025"
        }
      ];
      tabBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.getAttribute("data-hero-tab")) || 0;
          const sp = specs[idx] || specs[0];
          state.heroSpecimen = idx;
          tabBtns.forEach((b, i) => {
            b.classList.toggle("active", i === idx);
            b.setAttribute("aria-selected", String(i === idx));
          });
          const imgEl = document.getElementById("hero-spec-img");
          const codeEl = document.getElementById("hero-spec-code");
          const jEl = document.getElementById("hero-spec-journal");
          const tEl = document.getElementById("hero-spec-title");
          const mEl = document.getElementById("hero-spec-metric");
          const tagEl = document.getElementById("hero-spec-tag");
          const idxEl = document.getElementById("hero-spec-idx");
          if (idxEl) idxEl.textContent = `SPECIMEN 0${idx + 1} / 03`;
          if (imgEl) {
            imgEl.src = sp.img;
            imgEl.alt = sp.alt;
          }
          if (codeEl) codeEl.textContent = sp.code;
          if (jEl) jEl.textContent = sp.journal;
          if (tEl) tEl.textContent = sp.title;
          if (mEl) mEl.textContent = sp.metric;
          if (tagEl) tagEl.textContent = sp.tag;
          stageEl.setAttribute("data-cover-img", sp.img);
          stageEl.setAttribute("data-cover-title", sp.coverTitle);
        });
      });
    }

    const prefetchSlides = () => {
      [`assets/home_argyrodite.webp?v=${ASSET_VER}`, `assets/home_sac.webp?v=${ASSET_VER}`].forEach((src) => {
        const pre = new Image();
        pre.src = src;
      });
    };
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(prefetchSlides, { timeout: 2500 });
    } else {
      setTimeout(prefetchSlides, 1200);
    }

    if (!heroCanvas) return;
    const ctx = heroCanvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let isHeroVisible = true;
    const pointer = { x: -9999, y: -9999, active: false };

    const nodes = [];
    const buildNodes = () => {
      nodes.length = 0;
      const count = width < 700 ? 28 : 48;
      for (let i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.24,
          vy: (Math.random() - 0.5) * 0.24,
          r: 1.3 + Math.random() * 1.5,
          tone: i % 5 === 0 ? "#5b9bd5" : i % 3 === 0 ? "#8da9c4" : "#4b6482"
        });
      }
    };

    const drawFrame = (advance) => {
      ctx.clearRect(0, 0, width, height);
      if (advance) {
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < 0 || n.x > width) n.vx *= -1;
          if (n.y < 0 || n.y > height) n.vy *= -1;
          n.x = Math.max(0, Math.min(width, n.x));
          n.y = Math.max(0, Math.min(height, n.y));
        }
      }

      const maxDist = 152;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < maxDist * maxDist) {
            const alpha = (1 - Math.sqrt(d2) / maxDist) * 0.16;
            ctx.strokeStyle = `rgba(148, 178, 212, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
        if (pointer.active) {
          const dx = a.x - pointer.x;
          const dy = a.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 190) {
            const ratio = 1 - dist / 190;
            const alpha = ratio * 0.36;
            ctx.strokeStyle = `rgba(91, 155, 213, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.05;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const nearCursor = pointer.active && Math.hypot(n.x - pointer.x, n.y - pointer.y) < 190;
        ctx.fillStyle = nearCursor ? "#7eb3e0" : n.tone;
        ctx.globalAlpha = nearCursor ? 0.82 : 0.48;
        ctx.beginPath();
        ctx.arc(n.x, n.y, nearCursor ? n.r + 0.55 : n.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const resize = () => {
      const rect = heroCanvas.parentElement ? heroCanvas.parentElement.getBoundingClientRect() : heroCanvas.getBoundingClientRect();
      width = Math.max(320, Math.round(rect.width));
      height = Math.max(260, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      heroCanvas.width = width * dpr;
      heroCanvas.height = height * dpr;
      heroCanvas.style.width = `${width}px`;
      heroCanvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!nodes.length) buildNodes();
      if (prefersReducedMotion) drawFrame(false);
    };
    resize();

    const onMove = (e) => {
      const rect = heroCanvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    };
    const onLeave = () => {
      pointer.active = false;
    };
    const heroSection = heroCanvas.closest(".hero-obsidian");
    if (heroSection) {
      heroSection.addEventListener("pointermove", onMove);
      heroSection.addEventListener("pointerleave", onLeave);
    }
    window.addEventListener("resize", resize);

    const tick = () => {
      rafId = 0;
      if (prefersReducedMotion || document.hidden || !isHeroVisible) return;
      drawFrame(true);
      rafId = window.requestAnimationFrame(tick);
    };

    const resumeHeroLoop = () => {
      if (!prefersReducedMotion && !document.hidden && isHeroVisible && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    let heroIo = null;
    if (typeof IntersectionObserver === "function" && heroSection) {
      heroIo = new IntersectionObserver(
        (entries) => {
          isHeroVisible = Boolean(entries[0] && entries[0].isIntersecting);
          if (isHeroVisible) resumeHeroLoop();
          else if (rafId) {
            window.cancelAnimationFrame(rafId);
            rafId = 0;
          }
        },
        { threshold: 0.02 }
      );
      heroIo.observe(heroSection);
    }

    const onHeroVisibility = () => {
      if (!document.hidden && isHeroVisible) resumeHeroLoop();
      else if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    document.addEventListener("visibilitychange", onHeroVisibility);

    if (prefersReducedMotion) drawFrame(false);
    else resumeHeroLoop();

    heroCleanupFn = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      if (heroIo) heroIo.disconnect();
      document.removeEventListener("visibilitychange", onHeroVisibility);
      window.removeEventListener("resize", resize);
      if (heroSection) {
        heroSection.removeEventListener("pointermove", onMove);
        heroSection.removeEventListener("pointerleave", onLeave);
      }
    };
  }

  function bindDynamicEvents() {
    // Member dossier clicks (PI card + Student cards)
    const membersEditShortcutBtn = document.getElementById("members-edit-shortcut-btn");
    if (membersEditShortcutBtn) {
      membersEditShortcutBtn.addEventListener("click", () => {
        window.__dilabAdminInitialTab = "members";
        window.location.hash = "#admin";
      });
    }
    document.querySelectorAll("[data-member-id]").forEach((card) => {
      const mId = card.getAttribute("data-member-id");
      card.addEventListener("click", () => openMemberDossier(mId));
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openMemberDossier(mId);
        }
      });
    });

    // Cover cards, Hero quad tiles, and Research figures (multi-image/video gallery enabled)
    const coverEls = Array.from(document.querySelectorAll("[data-cover-img]"));
    const coverGallery = coverEls.map((el) => ({
      src: el.getAttribute("data-cover-img"),
      video: el.getAttribute("data-cover-video") || "",
      title: el.getAttribute("data-cover-title") || "",
      date: ""
    }));
    coverEls.forEach((el, idx) => {
      const openItem = () => {
        const curSrc = el.getAttribute("data-cover-img");
        const curVideo = el.getAttribute("data-cover-video") || "";
        const curTitle = el.getAttribute("data-cover-title") || "";
        coverGallery[idx] = { src: curSrc, video: curVideo, title: curTitle, date: "" };
        openLightbox(curSrc, curTitle, "", coverGallery, idx);
      };
      el.addEventListener("click", openItem);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openItem();
        }
      });
    });

    // News thumbnails (multi-image gallery enabled)
    const newsImgEls = Array.from(document.querySelectorAll(".news-thumbs img"));
    const newsGallery = newsImgEls.map((img) => ({
      src: img.src,
      title: img.getAttribute("data-lb-title") || "",
      date: img.getAttribute("data-lb-date") || ""
    }));
    newsImgEls.forEach((img, idx) => {
      const openNewsImg = () => {
        openLightbox(
          img.src,
          img.getAttribute("data-lb-title"),
          img.getAttribute("data-lb-date"),
          newsGallery,
          idx
        );
      };
      img.addEventListener("click", openNewsImg);
      img.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openNewsImg();
        }
      });
    });

    // Photo gallery cards (in-card slide navigation + full-event Lightbox gallery)
    document.querySelectorAll(".photo-card[data-photo-idx]").forEach((card) => {
      const phIdx = Number(card.getAttribute("data-photo-idx"));
      const ph = D.photos[phIdx];
      if (!ph) return;
      const slides = getPhotoSlides(ph);
      const badgeEl = card.querySelector(".photo-count-badge");
      const imgEl = card.querySelector(".photo-img-wrap img");

      card.querySelectorAll("[data-ph-step]").forEach((navBtn) => {
        navBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (slides.length <= 1) return;
          const delta = Number(navBtn.getAttribute("data-ph-step")) || 1;
          const cur = Number(card.getAttribute("data-cur-slide")) || 0;
          const next = (cur + delta + slides.length) % slides.length;
          card.setAttribute("data-cur-slide", String(next));
          if (imgEl) imgEl.src = resolveAsset(slides[next]);
          if (badgeEl) badgeEl.textContent = `${next + 1} / ${slides.length}`;
        });
      });

      const openEventLightbox = () => {
        const cur = Number(card.getAttribute("data-cur-slide")) || 0;
        const baseTitle = ph.caption ? `${ph.title} — ${ph.caption}` : ph.title;
        const eventGallery = slides.map((s) => ({
          src: resolveAsset(s),
          title: baseTitle,
          date: ph.date || ""
        }));
        openLightbox(resolveAsset(slides[cur] || ph.image), baseTitle, ph.date || "", eventGallery, cur);
      };

      card.addEventListener("click", openEventLightbox);
      card.addEventListener("keydown", (e) => {
        // Enter/Space on the prev/next arrows is their own click; only the card itself opens the lightbox.
        if (e.target && e.target.closest && e.target.closest("[data-ph-step]")) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openEventLightbox();
        }
      });
    });

    // Publications filters
    document.querySelectorAll("[data-pub-year]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pubYear = btn.getAttribute("data-pub-year");
        render();
      });
    });

    const pubSearch = document.getElementById("pub-search");
    if (pubSearch) {
      pubSearch.addEventListener("input", (e) => {
        state.pubQuery = e.target.value;
        const resultsEl = document.getElementById("pub-results");
        if (resultsEl) resultsEl.innerHTML = buildPubResultsHtml();
      });
    }

    // News filters
    document.querySelectorAll("[data-news-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.newsFilter = btn.getAttribute("data-news-filter");
        render();
      });
    });

    // Photo filters
    document.querySelectorAll("[data-photo-year]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.photoYear = btn.getAttribute("data-photo-year");
        render();
      });
    });

    // Software page tool switcher, workflow tabs & one-click copy buttons
    document.querySelectorAll("[data-sw-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.swTool = btn.getAttribute("data-sw-tool") || "atmos";
        const keepY = window.scrollY;
        render();
        window.scrollTo(0, keepY);
      });
    });
    document.querySelectorAll("[data-sw-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.swTab = btn.getAttribute("data-sw-tab");
        const keepY = window.scrollY;
        render();
        window.scrollTo(0, keepY);
      });
    });
    document.querySelectorAll("[data-kd-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.kdTab = btn.getAttribute("data-kd-tab");
        const keepY = window.scrollY;
        render();
        window.scrollTo(0, keepY);
      });
    });
    document.querySelectorAll("[data-copy-text]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const txt = btn.getAttribute("data-copy-text") || "";
        const koNow = state.lang === "ko";
        let copied = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(txt);
            copied = true;
          }
        } catch (_) {}
        if (!copied) {
          const ta = document.createElement("textarea");
          ta.value = txt;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          try {
            copied = document.execCommand("copy");
          } catch (_) {}
          document.body.removeChild(ta);
        }
        btn.classList.add("copied");
        btn.textContent = koNow ? "복사됨!" : "Copied!";
        setTimeout(() => {
          btn.classList.remove("copied");
          btn.textContent = state.lang === "ko" ? "복사" : "Copy";
        }, 1600);
      });
    });

    // Journal cover infinite horizontal card carousels (3x seamless loop, center focus, swipe/drag/arrows)
    const journalCoverLightboxList = D.covers.map((c) => ({
      src: resolveAsset(c.image),
      video: "",
      title: `${c.journal} (${c.year})`,
      date: ""
    }));
    document.querySelectorAll(".cover-carousel").forEach((carousel) => {
      const track = carousel.querySelector(".cover-carousel-track");
      const slides = Array.from(carousel.querySelectorAll(".cover-slide"));
      const dots = Array.from(carousel.querySelectorAll("[data-cover-dot]"));
      const counterEl = carousel.querySelector("[data-cover-counter]");
      const N = Number(carousel.getAttribute("data-cover-count")) || D.covers.length;
      if (!track || !slides.length || !N) return;

      let activeDomIdx = N;
      const totalStr = String(N).padStart(2, "0");
      let isTeleporting = false;
      let settleTimer = 0;

      const getLoopPitch = () => {
        if (slides.length > N) {
          const pitch = slides[N].offsetLeft - slides[0].offsetLeft;
          if (pitch > 0) return pitch;
        }
        return 0;
      };

      const setActiveUI = (domIdx) => {
        activeDomIdx = Math.max(0, Math.min(slides.length - 1, domIdx));
        const realIdx = ((activeDomIdx % N) + N) % N;
        slides.forEach((s, i) => s.classList.toggle("is-active", i === activeDomIdx));
        dots.forEach((d, i) => {
          d.classList.toggle("active", i === realIdx);
          d.setAttribute("aria-selected", String(i === realIdx));
        });
        if (counterEl) {
          counterEl.textContent = `${String(realIdx + 1).padStart(2, "0")} / ${totalStr}`;
        }
      };

      const scrollToDomSlide = (domIdx, instant) => {
        const clamped = Math.max(0, Math.min(slides.length - 1, domIdx));
        const target = slides[clamped];
        if (!target) return;
        const left = target.offsetLeft - (track.clientWidth - target.offsetWidth) / 2;
        if (instant) {
          isTeleporting = true;
          track.classList.add("is-teleporting");
          track.scrollLeft = Math.max(0, left);
          setActiveUI(clamped);
          // Force style commit before re-enabling transitions & snap
          void track.offsetWidth;
          track.classList.remove("is-teleporting");
          isTeleporting = false;
        } else {
          track.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
          setActiveUI(clamped);
        }
      };

      const recenterIntoMiddleCopy = () => {
        if (activeDomIdx >= N && activeDomIdx < 2 * N) return;
        const pitch = getLoopPitch();
        if (!pitch) return;
        const realIdx = ((activeDomIdx % N) + N) % N;
        const deltaSets = activeDomIdx < N ? 1 : -1;
        isTeleporting = true;
        track.classList.add("is-teleporting");
        track.scrollLeft += deltaSets * pitch;
        setActiveUI(N + realIdx);
        void track.offsetWidth;
        track.classList.remove("is-teleporting");
        isTeleporting = false;
      };

      // Slide clicks: side slide centers smoothly; active centered slide opens Lightbox (1..N)
      slides.forEach((slide) => {
        const handleSelect = () => {
          if (carousel.dataset.justDragged === "1") return;
          const domIdx = Number(slide.getAttribute("data-dom-idx")) || 0;
          const realIdx = Number(slide.getAttribute("data-real-idx")) || 0;
          if (!slide.classList.contains("is-active")) {
            scrollToDomSlide(domIdx, false);
          } else {
            const item = journalCoverLightboxList[realIdx];
            if (item) openLightbox(item.src, item.title, "", journalCoverLightboxList, realIdx);
          }
        };
        slide.addEventListener("click", handleSelect);
        slide.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleSelect();
          }
        });
      });

      carousel.querySelectorAll("[data-cover-nav]").forEach((btn) => {
        btn.addEventListener("click", () => {
          recenterIntoMiddleCopy();
          const delta = Number(btn.getAttribute("data-cover-nav")) || 0;
          scrollToDomSlide(activeDomIdx + delta, false);
        });
      });

      dots.forEach((dot) => {
        dot.addEventListener("click", () => {
          recenterIntoMiddleCopy();
          const targetReal = Number(dot.getAttribute("data-cover-dot")) || 0;
          const candidates = [targetReal, N + targetReal, 2 * N + targetReal];
          let bestDom = N + targetReal;
          let bestDist = Infinity;
          candidates.forEach((cIdx) => {
            const d = Math.abs(cIdx - activeDomIdx);
            if (d < bestDist) {
              bestDist = d;
              bestDom = cIdx;
            }
          });
          scrollToDomSlide(bestDom, false);
        });
      });

      carousel.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          recenterIntoMiddleCopy();
          scrollToDomSlide(activeDomIdx + 1, false);
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          recenterIntoMiddleCopy();
          scrollToDomSlide(activeDomIdx - 1, false);
        }
      });

      let rafTick = 0;
      const syncFromScroll = () => {
        rafTick = 0;
        if (isTeleporting) return;
        const refX = track.scrollLeft + track.clientWidth * 0.5;
        let bestIdx = activeDomIdx;
        let bestDist = Infinity;
        for (let i = 0; i < slides.length; i++) {
          const s = slides[i];
          const pos = s.offsetLeft + s.offsetWidth * 0.5;
          const dist = Math.abs(pos - refX);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
          }
        }
        setActiveUI(bestIdx);

        // Immediately wrap if approaching far edges during fast swipe
        if (bestIdx <= 1 || bestIdx >= slides.length - 2) {
          recenterIntoMiddleCopy();
          return;
        }
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
          if (!dragging) recenterIntoMiddleCopy();
        }, 140);
      };

      track.addEventListener(
        "scroll",
        () => {
          if (!rafTick) rafTick = window.requestAnimationFrame(syncFromScroll);
        },
        { passive: true }
      );

      // Desktop mouse drag-to-flip scoped to track (zero global listener leaks)
      let dragging = false;
      let startX = 0;
      let startScroll = 0;
      let moved = false;
      let capturedId = null;
      let dragClearTimer = 0;

      track.addEventListener("pointerdown", (e) => {
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        dragging = true;
        moved = false;
        capturedId = null;
        startX = e.clientX;
        startScroll = track.scrollLeft;
        track.classList.add("is-dragging");
      });

      track.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        if (!moved && Math.abs(dx) > 6) {
          moved = true;
          try {
            track.setPointerCapture(e.pointerId);
            capturedId = e.pointerId;
          } catch (_) {}
        }
        if (moved) track.scrollLeft = startScroll - dx;
      });

      const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        track.classList.remove("is-dragging");
        if (capturedId !== null) {
          try {
            if (track.hasPointerCapture(capturedId)) track.releasePointerCapture(capturedId);
          } catch (_) {}
          capturedId = null;
        }
        if (moved) {
          carousel.dataset.justDragged = "1";
          if (dragClearTimer) clearTimeout(dragClearTimer);
          dragClearTimer = setTimeout(() => {
            delete carousel.dataset.justDragged;
          }, 220);
          recenterIntoMiddleCopy();
        }
      };
      track.addEventListener("pointerup", endDrag);
      track.addEventListener("pointercancel", endDrag);
      track.addEventListener("pointerleave", (e) => {
        if (dragging && capturedId === null) endDrag();
      });

      window.requestAnimationFrame(() => scrollToDomSlide(N, true));
    });

    initScrollReveals();
    if (state.route === "home") {
      initHeroInteractiveShowcase();
    } else if (state.route === "research") {
      initOrbitalChronicleCanvas();
    } else if (state.route === "playground" && state.pgActiveGame === "proctor_race") {
      pgCleanupFn = () => {
        if (typeof window.disposeDILabProctorRace === "function") {
          window.disposeDILabProctorRace();
        }
      };
      window.__dilabExitPlaygroundGame = () => {
        if (typeof window.disposeDILabProctorRace === "function") {
          window.disposeDILabProctorRace();
        }
        leavePlaygroundGame();
      };
      const raceRoot = document.getElementById("race-app-root");
      if (raceRoot) {
        const launchRace = () => {
          const curRoot = document.getElementById("race-app-root");
          if (
            state.route === "playground" &&
            state.pgActiveGame === "proctor_race" &&
            curRoot &&
            typeof window.initDILabProctorRace === "function"
          ) {
            window.initDILabProctorRace(curRoot, { npcs: buildActivePlaygroundNpcs() });
          }
        };
        const depsReady =
          typeof THREE !== "undefined" &&
          typeof window.YHIHRegistry === "object" &&
          typeof window.YHIHCore === "object" &&
          typeof window.YHIHAvatar === "object" &&
          typeof window.YHIHLabObjects === "object" &&
          typeof window.initDILabProctorRace === "function";

        if (depsReady) {
          if (window.YHIHCore) window.YHIHCore.configure({ assetBase: "assets/" });
          launchRace();
        } else {
          const tokenAtStart = asyncMountToken;
          (async () => {
            await ensureYHIHEngineLoaded();
            if (typeof window.initDILabProctorRace !== "function") {
              await loadScriptOnce(`js/race.js?v=${ASSET_VER}`);
            }
          })()
            .then(() => {
              if (tokenAtStart !== asyncMountToken) return;
              launchRace();
            })
            .catch((err) => {
              if (tokenAtStart !== asyncMountToken || state.route !== "playground") return;
              main.innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">ERROR</div><p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(err && err.message ? err.message : "Failed to load Proctor Sprint.")}</p><button type="button" class="sim-btn" id="race-retry-load">Retry</button></div></div>`;
              const retry = document.getElementById("race-retry-load");
              if (retry) retry.addEventListener("click", render);
            });
        }
      }
    } else if (state.route === "playground" && state.pgActiveGame === "your_home_is_here") {
      document.body.style.overflow = "hidden";
      pgCleanupFn = () => {
        document.body.style.overflow = "";
      };
      const exitBtn = document.getElementById("yhih-exit-btn");
      if (exitBtn) {
        exitBtn.addEventListener("click", () => {
          document.body.style.overflow = "";
          leavePlaygroundGame();
        });
      }
    } else if (state.route === "playground" && state.pgActiveGame) {
      initPlaygroundCanvas();
    } else if (state.route === "admin") {
      if (typeof window.bindDILabAdminEvents === "function") {
        window.bindDILabAdminEvents(render);
      } else {
        const tokenAtStart = asyncMountToken;
        Promise.all([
          loadScriptOnce(`js/face_crop.js?v=${ASSET_VER}`),
          loadScriptOnce(`js/admin.js?v=${ASSET_VER}`)
        ])
          .then(() => {
            if (tokenAtStart === asyncMountToken && state.route === "admin") render();
          })
          .catch((err) => {
            if (tokenAtStart !== asyncMountToken || state.route !== "admin") return;
            main.innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">ERROR</div><p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(err && err.message ? err.message : "Failed to load Admin Studio.")}</p><button type="button" class="sim-btn" id="adm-retry-load">Retry</button></div></div>`;
            const retry = document.getElementById("adm-retry-load");
            if (retry) retry.addEventListener("click", render);
          });
      }
    } else if (state.route === "calendar") {
      const calRoot = document.getElementById("calendar-app-root");
      if (calRoot) {
        if (typeof window.initDILabCalendar === "function") {
          window.initDILabCalendar(calRoot);
        } else {
          const tokenAtStart = asyncMountToken;
          loadScriptOnce(`js/calendar.js?v=${ASSET_VER}`)
            .then(() => {
              const curRoot = document.getElementById("calendar-app-root");
              if (tokenAtStart === asyncMountToken && state.route === "calendar" && curRoot && typeof window.initDILabCalendar === "function") {
                window.initDILabCalendar(curRoot);
              }
            })
            .catch((err) => {
              if (tokenAtStart !== asyncMountToken || state.route !== "calendar") return;
              main.innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">ERROR</div><p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(err && err.message ? err.message : "Failed to load Lab Calendar.")}</p><button type="button" class="sim-btn" id="cal-retry-load">Retry</button></div></div>`;
              const retry = document.getElementById("cal-retry-load");
              if (retry) retry.addEventListener("click", render);
            });
        }
      }
    } else if (state.route === "board") {
      const boardRoot = document.getElementById("board-app-root");
      if (boardRoot) {
        if (typeof window.initDILabBoard === "function") {
          window.initDILabBoard(boardRoot);
        } else {
          const tokenAtStart = asyncMountToken;
          loadScriptOnce(`js/board.js?v=${ASSET_VER}`)
            .then(() => {
              const curRoot = document.getElementById("board-app-root");
              if (tokenAtStart === asyncMountToken && state.route === "board" && curRoot && typeof window.initDILabBoard === "function") {
                window.initDILabBoard(curRoot);
              }
            })
            .catch((err) => {
              if (tokenAtStart !== asyncMountToken || state.route !== "board") return;
              main.innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">ERROR</div><p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(err && err.message ? err.message : "Failed to load Lab Board.")}</p><button type="button" class="sim-btn" id="board-retry-load">Retry</button></div></div>`;
              const retry = document.getElementById("board-retry-load");
              if (retry) retry.addEventListener("click", render);
            });
        }
      }
    } else if (state.route === "location") {
      mountLocationMap();
    }

    // Game heart reaction buttons & Playground Hub cards
    document.querySelectorAll("[data-like-game]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleGameLike(btn.getAttribute("data-like-game"));
      });
    });
    if (state.route === "playground") {
      PG_GAMES.filter((g) => g.playable).forEach((g) => fetchGameLikes(g.id));
    }

    // Playground Game Hub launcher cards & Back-to-Hub button
    document.querySelectorAll("[data-launch-game]").forEach((card) => {
      const launch = (e) => {
        if (e && e.target && e.target.closest("[data-like-game]")) return;
        const nextGame = card.getAttribute("data-launch-game");
        state.pgActiveGame = nextGame;
        state.pgStation = "kg";
        // Own history entry so Back returns to the hub instead of leaving #playground.
        try {
          window.history.pushState({ pgGame: nextGame, pgPushed: true }, "", "#playground");
        } catch (_) {}
        if (nextGame === "proctor_race" && document.documentElement.requestFullscreen && !document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
        render();
        window.scrollTo({ top: 0, behavior: "instant" });
      };
      card.addEventListener("click", launch);
      card.addEventListener("keydown", (e) => {
        if (e.target && e.target.closest("[data-like-game]")) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          launch(e);
        }
      });
    });

    const pgMobileComposeBtn = document.getElementById("pg-mobile-compose-btn");
    if (pgMobileComposeBtn) {
      pgMobileComposeBtn.addEventListener("click", () => {
        try {
          window.sessionStorage.setItem("dilab_board_open_compose", "1");
        } catch (_) {}
        window.location.hash = "#board";
      });
    }

    const backToHubBtn = document.getElementById("pg-back-to-hub");
    if (backToHubBtn) {
      backToHubBtn.addEventListener("click", () => {
        // Defer to Proctor Race's cleanup handler once mounted so history.back() runs only once.
        if (state.pgActiveGame === "proctor_race" && backToHubBtn.dataset.raceBound === "1") return;
        const leaveNow = () => leavePlaygroundGame();
        if (state.pgActiveGame === "superliminal" && typeof window.__pgRunExitTerminal === "function") {
          window.__pgRunExitTerminal(leaveNow);
        } else {
          leaveNow();
        }
      });
    }
  }

  // Returns from a game to the hub. A game opened from the hub has its own history entry, so
  // step back onto the hub entry (popstate re-renders); otherwise just clear the game state.
  function leavePlaygroundGame() {
    if (leavePlaygroundGame._busy) return;
    leavePlaygroundGame._busy = true;
    if (typeof setTimeout === "function") setTimeout(() => { leavePlaygroundGame._busy = false; }, 120);
    else leavePlaygroundGame._busy = false;
    if (window.history.state && window.history.state.pgPushed) {
      window.history.back();
      return;
    }
    try {
      window.history.replaceState(null, "", "#playground");
    } catch (_) {}
    state.pgActiveGame = null;
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  const VIEWPORT_DEFAULT = "width=device-width, initial-scale=1.0, viewport-fit=cover";
  const VIEWPORT_IMMERSIVE = "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover";

  function setImmersiveViewportLock(locked) {
    const vp = document.querySelector('meta[name="viewport"]');
    if (vp) vp.setAttribute("content", locked ? VIEWPORT_IMMERSIVE : VIEWPORT_DEFAULT);
  }

  if (!window.__dilabZoomGuardBound) {
    window.__dilabZoomGuardBound = true;
    const blockPinch = (e) => {
      if (document.body.classList.contains("pg-immersive-active")) {
        e.preventDefault();
      }
    };
    document.addEventListener("gesturestart", blockPinch, { passive: false });
    document.addEventListener("gesturechange", blockPinch, { passive: false });
    document.addEventListener("gestureend", blockPinch, { passive: false });
  }

  function render() {
    asyncMountToken++;
    document.documentElement.lang = state.lang;
    syncSiteChromeFromData();
    const isImmersivePg =
      state.route === "playground" &&
      (state.pgActiveGame === "superliminal" || state.pgActiveGame === "proctor_race" || state.pgActiveGame === "your_home_is_here");
    const isMembersApp =
      state.route === "calendar" ||
      state.route === "board" ||
      (state.route === "playground" && !isImmersivePg && hasMembersHubBottomNav());
    document.body.classList.toggle("pg-immersive-active", isImmersivePg);
    document.body.classList.toggle("members-app-mode", isMembersApp);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", isMembersApp ? "#ffffff" : "#0b111a");
    }
    setImmersiveViewportLock(isImmersivePg);
    if (!isImmersivePg && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    if (heroCleanupFn) {
      heroCleanupFn();
      heroCleanupFn = null;
    }
    if (pgCleanupFn) {
      pgCleanupFn();
      pgCleanupFn = null;
    }
    if (orbCleanupFn) {
      orbCleanupFn();
      orbCleanupFn = null;
    }
    if (locMapCleanupFn) {
      locMapCleanupFn();
      locMapCleanupFn = null;
    }
    if (headerBrandSlot) {
      headerBrandSlot.innerHTML = OFFICIAL_LOGO_SVG;
    }
    if (footerBrandSlot) {
      footerBrandSlot.innerHTML = OFFICIAL_LOGO_DARK_BG_SVG;
    }
    navLinks.forEach((link) => {
      link.classList.toggle("active", link.getAttribute("data-route") === state.route);
    });
    if (headerCalLink) {
      headerCalLink.classList.toggle("active", state.route === "calendar" || state.route === "board");
      headerCalLink.setAttribute("href", "#calendar");
    }

    let html = "";
    switch (state.route) {
      case "members":
        html = renderMembers();
        break;
      case "research":
        html = renderResearch();
        break;
      case "publications":
        html = renderPublications();
        break;
      case "software":
        html = renderSoftware();
        break;
      case "news":
        html = renderNews();
        break;
      case "photo":
        html = renderPhoto();
        break;
      case "location":
        html = renderLocation();
        break;
      case "playground":
        html = renderPlayground();
        break;
      case "calendar":
        html = `<div id="calendar-app-root" class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">DI LAB CALENDAR</div><p style="margin:0;color:var(--ink-secondary);">${
          state.lang === "ko" ? "연구실 캘린더를 불러오는 중입니다..." : "Loading Lab Calendar..."
        }</p></div></div>`;
        break;
      case "board":
        html = `<div id="board-app-root" class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">DI LAB BOARD</div><p style="margin:0;color:var(--ink-secondary);">${
          state.lang === "ko" ? "연구실 건의 게시판을 불러오는 중입니다..." : "Loading Lab Suggestion Board..."
        }</p></div></div>`;
        break;
      case "admin":
        html =
          typeof window.renderDILabAdmin === "function"
            ? window.renderDILabAdmin()
            : `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">DI LAB STUDIO</div><p style="margin:0;color:var(--ink-secondary);">${
                state.lang === "ko" ? "관리자 모듈을 불러오는 중입니다..." : "Loading Admin Studio..."
              }</p></div></div>`;
        break;
      default:
        html = renderHome();
        break;
    }

    main.innerHTML = html;
    bindDynamicEvents();
    activateInlineVideos(main);
  }

  function syncRouteFromHash() {
    const hash = (window.location.hash || "#home").replace("#", "").toLowerCase();
    const valid = ["home", "members", "research", "publications", "software", "news", "photo", "location", "playground", "calendar", "board", "admin"];
    const nextRoute = valid.includes(hash) ? hash : "home";
    if (
      state.route === "admin" &&
      nextRoute !== "admin" &&
      typeof window.__dilabAdminHasUnsavedChanges === "function" &&
      window.__dilabAdminHasUnsavedChanges()
    ) {
      const okLeave = window.confirm(
        state.lang === "ko"
          ? "관리자 스튜디오에 배포하지 않은 변경사항이 있습니다. 저장하지 않고 이동할까요?"
          : "You have unpublished changes in Admin Studio. Leave without publishing?"
      );
      if (!okLeave) {
        try {
          window.history.replaceState(null, "", "#admin");
        } catch (_) {
          window.location.hash = "#admin";
        }
        return;
      }
    }
    closeLightbox();
    closeMemberDossier();
    if (nextRoute === "playground" && state.route !== "playground") {
      // Entering #playground shows the hub unless this history entry belongs to a launched game.
      state.pgActiveGame = (window.history.state && window.history.state.pgGame) || null;
    }
    state.route = nextRoute;
    navEl.classList.remove("open");
    navToggle.setAttribute("aria-expanded", "false");
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // Skip link focuses <main> instead of routing to the unknown "#app-main" hash (which fell back to Home).
  const skipLink = document.querySelector('a.skip-link[href="#app-main"]');
  if (skipLink) {
    skipLink.addEventListener("click", (e) => {
      e.preventDefault();
      main.setAttribute("tabindex", "-1");
      main.focus();
    });
  }
  // "Open ATMOS" on Home always opens ATMOS, even if KANG-D3 was the last tool viewed.
  document.addEventListener("click", (e) => {
    if (e.target && e.target.closest && e.target.closest("a.hero-software-link")) state.swTool = "atmos";
  });

  const pgNavLink = document.querySelector('.nav-link[data-route="playground"]');
  if (pgNavLink) {
    pgNavLink.addEventListener("click", () => {
      if (state.route === "playground" && state.pgActiveGame) {
        try {
          window.history.replaceState(null, "", "#playground");
        } catch (_) {}
        state.pgActiveGame = null;
        render();
      }
    });
  }

  // Back/Forward between the hub entry and a launched game's entry (same #playground hash).
  window.addEventListener("popstate", () => {
    if (state.route !== "playground" || (window.location.hash || "").toLowerCase() !== "#playground") return;
    const histGame = (window.history.state && window.history.state.pgGame) || null;
    if (state.pgActiveGame === histGame) return;
    state.pgActiveGame = histGame;
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  });

  // Shared Admin-Only Google Visitor Logs Modal (accessible from Lab Members Hub & Content Studio)
  window.openDILabVisitorLogsModal = function openDILabVisitorLogsModal(tokenOpt) {
    const MP_WORKER_ORIGIN = YHIH_API_ORIGIN;
    let tok = String(tokenOpt || "").trim();
    if (!tok) {
      try {
        tok =
          (window.DILabAuth && window.DILabAuth.readToken()) ||
          localStorage.getItem("dilab_gh_token") ||
          sessionStorage.getItem("dilab_gh_token") ||
          "";
      } catch (_) {}
    }

    const existing = document.getElementById("dilab-visitor-logs-modal");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "dilab-visitor-logs-modal";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Google 방문자 접속 기록");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,0.58);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;";

    const dialog = document.createElement("div");
    dialog.style.cssText =
      "width:min(680px,100%);max-height:86vh;display:flex;flex-direction:column;background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;border-radius:16px;box-shadow:0 24px 60px rgba(15,23,42,0.28);overflow:hidden;";

    const header = document.createElement("div");
    header.style.cssText =
      "display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 20px;border-bottom:1px solid #e2e8f0;background:#f8fafc;";

    const titleWrap = document.createElement("div");
    const eyebrow = document.createElement("div");
    eyebrow.className = "mono";
    eyebrow.style.cssText = "font-size:11px;font-weight:700;letter-spacing:0.06em;color:#0f766e;";
    eyebrow.textContent = "ADMIN ONLY · GOOGLE OAUTH VISITORS";
    const h2 = document.createElement("h2");
    h2.style.cssText = "margin:3px 0 0;font-size:18px;font-weight:700;color:#0f172a;";
    h2.textContent = "Google 방문자 접속 기록";
    const summaryEl = document.createElement("div");
    summaryEl.className = "mono";
    summaryEl.style.cssText = "margin-top:4px;font-size:12px;color:#475569;";
    summaryEl.textContent = "불러오는 중...";
    titleWrap.appendChild(eyebrow);
    titleWrap.appendChild(h2);
    titleWrap.appendChild(summaryEl);

    const headBtns = document.createElement("div");
    headBtns.style.cssText = "display:flex;align-items:center;gap:6px;flex-shrink:0;";
    const btnRefresh = document.createElement("button");
    btnRefresh.type = "button";
    btnRefresh.className = "filter-btn";
    btnRefresh.style.cssText = "font-size:12px;padding:6px 10px;";
    btnRefresh.textContent = "새로고침";
    const btnClose = document.createElement("button");
    btnClose.type = "button";
    btnClose.className = "filter-btn";
    btnClose.style.cssText = "font-size:12px;padding:6px 10px;";
    btnClose.textContent = "닫기";
    headBtns.appendChild(btnRefresh);
    headBtns.appendChild(btnClose);
    header.appendChild(titleWrap);
    header.appendChild(headBtns);

    const toolbar = document.createElement("div");
    toolbar.style.cssText =
      "display:flex;align-items:center;gap:8px;padding:10px 20px;border-bottom:1px solid #e2e8f0;background:#ffffff;";
    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.placeholder = "이름, 소속, 이메일, 월드 검색...";
    searchInput.style.cssText =
      "flex:1;min-width:0;padding:8px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;color:#0f172a;background:#f8fafc;";
    toolbar.appendChild(searchInput);

    const bodyEl = document.createElement("div");
    bodyEl.style.cssText =
      "flex:1;overflow-y:auto;padding:14px 20px 18px;display:flex;flex-direction:column;gap:8px;background:#ffffff;";

    dialog.appendChild(header);
    dialog.appendChild(toolbar);
    dialog.appendChild(bodyEl);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    let cachedLogs = [];

    function formatKoTime(ms) {
      if (!ms) return "-";
      try {
        const d = new Date(Number(ms));
        if (Number.isNaN(d.getTime())) return "-";
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        const hh = String(d.getHours()).padStart(2, "0");
        const mm = String(d.getMinutes()).padStart(2, "0");
        return `${y}-${m}-${day} ${hh}:${mm}`;
      } catch (_) {
        return "-";
      }
    }

    function renderLogs() {
      bodyEl.innerHTML = "";
      const q = (searchInput.value || "").trim().toLowerCase();
      const filtered = q
        ? cachedLogs.filter((item) => {
            const hay = `${item.name || ""} ${item.affiliation || ""} ${item.email || ""} ${item.worldId || ""} ${item.device || ""}`.toLowerCase();
            return hay.includes(q);
          })
        : cachedLogs;

      if (filtered.length === 0) {
        const empty = document.createElement("div");
        empty.className = "mono";
        empty.style.cssText = "font-size:12.5px;color:#64748b;padding:24px 12px;text-align:center;";
        empty.textContent = cachedLogs.length === 0
          ? "아직 Google 로그인 방문자 기록이 없습니다."
          : "검색 조건에 맞는 방문자 기록이 없습니다.";
        bodyEl.appendChild(empty);
        return;
      }

      filtered.forEach((item) => {
        const card = document.createElement("div");
        card.style.cssText =
          "display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;flex-wrap:wrap;";

        const info = document.createElement("div");
        info.style.cssText = "min-width:220px;flex:1;";

        const nameRow = document.createElement("div");
        nameRow.style.cssText = "display:flex;align-items:center;gap:6px;flex-wrap:wrap;";
        const title = document.createElement("span");
        title.style.cssText = "font-weight:700;font-size:14px;color:#0f172a;";
        title.textContent = item.affiliation ? `${item.name} (${item.affiliation})` : (item.name || "이름 없음");
        nameRow.appendChild(title);
        if (item.activeSessions > 0) {
          const badge = document.createElement("span");
          badge.className = "mono";
          badge.style.cssText =
            "font-size:10.5px;font-weight:700;padding:2px 6px;border-radius:999px;background:#ccfbf1;color:#0f766e;";
          badge.textContent = `활성 세션 ${item.activeSessions}`;
          nameRow.appendChild(badge);
        }
        info.appendChild(nameRow);

        const emailEl = document.createElement("div");
        emailEl.className = "mono";
        emailEl.style.cssText = "font-size:12px;color:#0f766e;margin-top:2px;word-break:break-all;";
        emailEl.textContent = item.email || "-";
        info.appendChild(emailEl);

        const meta = document.createElement("div");
        meta.className = "mono";
        meta.style.cssText = "font-size:11px;color:#64748b;margin-top:4px;";
        meta.textContent = `최근 ${formatKoTime(item.lastSeenAt)} · 최초 ${formatKoTime(item.firstSeenAt)} · ${item.visitCount || 1}회 · ${item.device || "-"} · 월드 ${item.worldId || "main"}`;
        info.appendChild(meta);

        const actions = document.createElement("div");
        actions.style.cssText = "display:flex;align-items:center;gap:6px;flex-shrink:0;";

        const btnRevoke = document.createElement("button");
        btnRevoke.type = "button";
        btnRevoke.className = "filter-btn";
        btnRevoke.style.cssText = "font-size:11.5px;padding:5px 9px;border-color:#be123c;color:#be123c;";
        btnRevoke.textContent = "세션 차단";
        btnRevoke.addEventListener("click", async () => {
          if (!MP_WORKER_ORIGIN) {
            summaryEl.textContent = "YHIH API 주소가 설정되지 않았습니다 (js/config.js 확인).";
            return;
          }
          if (!window.confirm(`${item.name} (${item.email})의 활성 세션을 즉시 차단할까요?`)) return;
          btnRevoke.disabled = true;
          try {
            const res = await fetch(`${MP_WORKER_ORIGIN}/api/guest-logs`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
              body: JSON.stringify({ action: "revoke", email: item.email })
            });
            const j = await res.json().catch(() => null);
            if (!res.ok || (j && j.ok === false)) {
              throw new Error((j && j.error) || `HTTP ${res.status}`);
            }
            await loadLogs();
          } catch (err) {
            summaryEl.textContent = `세션 차단 실패: ${err && err.message ? err.message : "네트워크 오류"}`;
            btnRevoke.disabled = false;
          }
        });

        const btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.className = "filter-btn";
        btnDel.style.cssText = "font-size:11.5px;padding:5px 9px;";
        btnDel.textContent = "기록 삭제";
        btnDel.addEventListener("click", async () => {
          if (!MP_WORKER_ORIGIN) {
            summaryEl.textContent = "YHIH API 주소가 설정되지 않았습니다 (js/config.js 확인).";
            return;
          }
          if (!window.confirm(`${item.name} (${item.email})의 방문 기록을 삭제할까요?`)) return;
          btnDel.disabled = true;
          try {
            const res = await fetch(`${MP_WORKER_ORIGIN}/api/guest-logs`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
              body: JSON.stringify({ action: "delete", id: item.id })
            });
            const j = await res.json().catch(() => null);
            if (!res.ok || (j && j.ok === false)) {
              throw new Error((j && j.error) || `HTTP ${res.status}`);
            }
            await loadLogs();
          } catch (err) {
            summaryEl.textContent = `기록 삭제 실패: ${err && err.message ? err.message : "네트워크 오류"}`;
            btnDel.disabled = false;
          }
        });

        actions.appendChild(btnRevoke);
        actions.appendChild(btnDel);

        card.appendChild(info);
        card.appendChild(actions);
        bodyEl.appendChild(card);
      });
    }

    async function loadLogs() {
      if (!MP_WORKER_ORIGIN) {
        summaryEl.textContent = "YHIH API 주소가 설정되지 않았습니다 (js/config.js 확인).";
        bodyEl.innerHTML = "";
        return;
      }
      if (!tok) {
        summaryEl.textContent = "관리자 GitHub 인증 토큰이 없습니다. GitHub 로그인 후 다시 시도하세요.";
        bodyEl.innerHTML = "";
        return;
      }
      summaryEl.textContent = "불러오는 중...";
      btnRefresh.disabled = true;
      try {
        const res = await fetch(`${MP_WORKER_ORIGIN}/api/guest-logs`, {
          headers: { Authorization: `Bearer ${tok}` },
          cache: "no-store"
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json || !json.ok) {
          summaryEl.textContent = (json && json.error) || `불러오기 실패 (HTTP ${res.status})`;
          cachedLogs = [];
          renderLogs();
          return;
        }
        summaryEl.textContent = `총 방문자 ${json.totalVisitors || 0}명 · 누적 접속 ${json.totalVisits || 0}회`;
        cachedLogs = Array.isArray(json.logs) ? json.logs : [];
        renderLogs();
      } catch (_) {
        summaryEl.textContent = "네트워크 오류로 방문자 기록을 불러오지 못했습니다.";
      } finally {
        btnRefresh.disabled = false;
      }
    }

    function closeModal() {
      document.removeEventListener("keydown", onEsc);
      overlay.remove();
    }
    function onEsc(e) {
      if (e.key === "Escape") closeModal();
    }

    btnRefresh.addEventListener("click", loadLogs);
    btnClose.addEventListener("click", closeModal);
    searchInput.addEventListener("input", renderLogs);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeModal();
    });
    document.addEventListener("keydown", onEsc);

    loadLogs();
  };

  // Shared GitHub OAuth & persistent auto-login helper (used by calendar.js, board.js, admin.js, race.js)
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

  // One-time migration: move any legacy GitHub token cookie into storage, then delete the cookie
  (function migrateLegacyGhTokenCookie() {
    const legacy = readCookieValue(AUTH_GH_KEY);
    if (!legacy) return;
    try {
      if (!window.localStorage.getItem(AUTH_GH_KEY)) {
        window.localStorage.setItem(AUTH_GH_KEY, legacy);
        idbSet(AUTH_GH_KEY, legacy).catch(() => {});
      }
    } catch (_) {}
    writeCookieValue(AUTH_GH_KEY, "", 0);
  })();

  let authGen = 0;

  window.DILabAuth = {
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

  window.addEventListener("hashchange", syncRouteFromHash);
  fetchOpenAlexMetrics();
  const initialSearchForBeacon = window.location.search || "";
  let skipVisitBeacon = false;
  try {
    const rawHash = (window.location.hash || "").replace(/^#/, "");
    const hashParams =
      rawHash.includes("oauth_token=") || rawHash.includes("oauth_session=") ? new URLSearchParams(rawHash) : null;
    const urlParams = new URLSearchParams(initialSearchForBeacon);
    const oauthTok = (hashParams && hashParams.get("oauth_token")) || urlParams.get("oauth_token");
    const oauthSession = (hashParams && hashParams.get("oauth_session")) || urlParams.get("oauth_session");
    const oauthNext = (hashParams && hashParams.get("oauth_next")) || urlParams.get("oauth_next");
    const oauthPopup = ((hashParams && hashParams.get("oauth_popup")) || urlParams.get("oauth_popup")) === "1";
    if (oauthTok || oauthSession) {
      skipVisitBeacon = true;
      if (oauthSession) window.DILabAuth.saveHubSession(oauthSession);
      if (oauthTok) window.DILabAuth.saveToken(oauthTok);
      if (typeof BroadcastChannel === "function") {
        try {
          const bc = new BroadcastChannel("dilab_auth");
          bc.postMessage({ type: "dilab_github_oauth", token: oauthTok || "", hubSession: oauthSession || "" });
          bc.close();
        } catch (_) {}
      }
      let returnToYhih = "";
      try {
        const rawRet = localStorage.getItem("dilab_oauth_return_yhih");
        if (rawRet) {
          localStorage.removeItem("dilab_oauth_return_yhih");
          const parsedRet = JSON.parse(rawRet);
          if (parsedRet && Date.now() - Number(parsedRet.ts || 0) < 10 * 60 * 1000) {
            returnToYhih = parsedRet.mode || "playground";
          }
        }
      } catch (_) {}
      if (!oauthPopup && returnToYhih === "standalone") {
        window.location.replace("your-home-is-here/");
        return;
      }
      const curHash = hashParams ? "" : (window.location.hash || "").toLowerCase();
      const validNext = oauthNext === "calendar" || oauthNext === "board" || oauthNext === "admin";
      let resolvedHash =
        curHash === "#calendar" || curHash === "#board" || curHash === "#admin"
          ? curHash
          : validNext
          ? `#${oauthNext}`
          : "#calendar";
      if (!oauthPopup && returnToYhih === "playground") {
        resolvedHash = "#playground";
        state.pgActiveGame = "your_home_is_here";
      }
      window.history.replaceState(
        state.pgActiveGame === "your_home_is_here" ? { pgGame: "your_home_is_here" } : null,
        "",
        window.location.pathname + resolvedHash
      );
      if (oauthPopup) {
        setTimeout(() => {
          try {
            window.close();
          } catch (_) {}
        }, 120);
      }
    }
    const isStandalonePwa =
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
    if (isStandalonePwa && !window.location.hash && localStorage.getItem("dilab_pwa_start_calendar") !== "0") {
      window.history.replaceState(null, "", "#calendar");
    }
  } catch (_) {}
  function sendSiteVisitBeacon(searchOverride) {
    if (skipVisitBeacon) return;
    try {
      const host = String(window.location.hostname || "").toLowerCase();
      if (!host || host === "localhost" || host === "127.0.0.1" || window.location.protocol === "file:") return;
      const params = new URLSearchParams(searchOverride != null ? searchOverride : (window.location.search || ""));
      const rawRef = String(params.get("ref") || "").trim();
      const ref = /^[a-zA-Z0-9._-]{1,48}$/.test(rawRef) ? rawRef : "";
      const key = "dilab_visit_pinged_v1";
      const prev = sessionStorage.getItem(key) || "";
      const marker = ref ? `ref:${ref}` : "base";
      if (prev === marker || (!ref && prev)) return;
      sessionStorage.setItem(key, marker);
      const rawHash = String(window.location.hash || "#home").split("?")[0];
      const route = /^#[a-z0-9_-]{1,32}$/i.test(rawHash) ? rawHash.toLowerCase() : "#home";
      const relayBase = OAUTH_API_ORIGIN;
      if (!relayBase) return;
      const endpoint = `${String(relayBase).replace(/\/+$/, "")}/visits`;
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ route, ref, referrer: document.referrer || "" }),
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  }

  syncRouteFromHash();
  sendSiteVisitBeacon(initialSearchForBeacon);
})();
