// DI Lab @ PNU — 3D MetaLab Proctor Sprint Mini-Game (#playground -> proctor_race)
// Features:
//  - Multi-select lab members (excluding 화영식, 김민경), 3-2-1 countdown, ~30s autonomous 3D sprint
//  - Real MetaLab 3D SD Avatars (createAvatarFactory) racing down a 3D athletic stadium track
//  - Dramatic stumbles (넘어짐) & boosts (부스트), broadcast/chase/overview cameras
//  - Pick mode & count, Photo Finish (<0.30s) & +gap, Ceremony PNG download, Cloudflare D1 auto-save

(function () {
  const LOCAL_HISTORY_KEY = "dilab_proctor_race_history_v1";
  const TRACK_LEN = 1000;
  const TRACK_WORLD_LEN = 120;
  const EXCLUDED_RACE_KEYS = new Set(["화영식", "yeongsikhwa", "김민경", "minkyungkim", "minkyung"]);
  const LANE_COLORS = [
    "#0284c7",
    "#0d9488",
    "#059669",
    "#9f1239",
    "#475569",
    "#2563eb",
    "#0f766e",
    "#15803d",
    "#be123c",
    "#334155",
    "#0369a1",
    "#047857"
  ];

  function normMemberKey(s) {
    return String(s || "")
      .replace(/\s*\(.*?\)/g, "")
      .replace(/\s+/g, "")
      .toLowerCase();
  }

  function isExcludedRaceMember(cleanKo, cleanEn) {
    const nk = normMemberKey(cleanKo);
    const ne = normMemberKey(cleanEn);
    return EXCLUDED_RACE_KEYS.has(nk) || EXCLUDED_RACE_KEYS.has(ne);
  }

  function getRaceEndpoint() {
    const relay =
      (window.DILabUtil && typeof window.DILabUtil.getOAuthRelayUrl === "function" && window.DILabUtil.getOAuthRelayUrl()) ||
      (window.DILAB_CONFIG && window.DILAB_CONFIG.oauthApiOrigin) ||
      "";
    return relay ? `${String(relay).replace(/\/+$/, "")}/race` : "";
  }

  function readStoredToken() {
    if (window.DILabAuth && typeof window.DILabAuth.getHubToken === "function") {
      return window.DILabAuth.getHubToken();
    }
    try {
      return window.localStorage.getItem("dilab_gh_token") || window.sessionStorage.getItem("dilab_gh_token") || "";
    } catch (_) {
      return "";
    }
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

  function formatTimestamp(raw) {
    if (!raw) return "";
    const str = String(raw).trim();
    const isoLike = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str) ? str.replace(" ", "T") + "Z" : str;
    const d = new Date(isoLike);
    if (Number.isNaN(d.getTime())) return str.slice(0, 16);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${yyyy}.${mm}.${dd} ${hh}:${mi}`;
  }

  function readLocalHistory() {
    try {
      const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeLocalHistory(list) {
    try {
      localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify((list || []).slice(0, 30)));
    } catch (_) {}
  }

  function buildLabRoster(npcsList) {
    const groups = (window.LAB_DATA && window.LAB_DATA.memberGroups) || [];
    const npcLookup = new Map();
    if (Array.isArray(npcsList)) {
      npcsList.forEach((n) => {
        if (n && n.nameKo) npcLookup.set(normMemberKey(n.nameKo), n);
        if (n && n.name) npcLookup.set(normMemberKey(n.name), n);
      });
    }

    const roster = [];
    let idx = 0;
    groups.forEach((grp) => {
      const titleEn = String(grp.titleEn || "");
      const isGrad = !/undergraduate/i.test(titleEn);
      (grp.members || []).forEach((m) => {
        const cleanKo = String(m.nameKo || m.name || "")
          .replace(/\s*\(Lab Head\)/i, "")
          .trim();
        const cleanEn = String(m.name || "")
          .replace(/\s*\(Lab Head\)/i, "")
          .trim();
        if (isExcludedRaceMember(cleanKo, cleanEn)) return;

        const npc = npcLookup.get(normMemberKey(cleanKo)) || npcLookup.get(normMemberKey(cleanEn)) || null;
        const faceUrl = (npc && npc.face) || m.faceUv || "";
        const shirtHex = (npc && npc.color) || LANE_COLORS[idx % LANE_COLORS.length];
        const isPI = Boolean((npc && npc.role === "PI") || /강준희|junhee kang/i.test(`${cleanKo} ${cleanEn}`));

        roster.push({
          id: `mem_${idx}`,
          nameKo: cleanKo || cleanEn,
          nameEn: cleanEn || cleanKo,
          groupKo: String(grp.titleKo || grp.titleEn || ""),
          isGrad,
          isPI,
          photo: String((npc && npc.memberPhoto) || m.photo || ""),
          faceUrl: String(faceUrl),
          color: shirtHex
        });
        idx++;
      });
    });
    return roster;
  }

  let audioCtx = null;
  function playTone(freq, dur, type, vol) {
    if (raceState.muted) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(vol || 0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch (_) {}
  }

  // High-energy Arcade Racing BGM — Juhani Junkala (SubspaceAudio), "5 Chiptunes (Action) · Level 1"
  // License: CC0 1.0 Universal (Public Domain), https://opengameart.org/content/5-chiptunes-action
  const RACE_BGM_SRC = "assets/bgm_race.mp3";
  let bgmAudio = null;
  let bgmFadeRaf = null;
  let bgmDesiredActive = false;
  let bgmTargetVol = 0.36;
  let bgmTargetRate = 1.0;

  function ensureBgmAudio() {
    if (bgmAudio) return bgmAudio;
    try {
      const a = new Audio(RACE_BGM_SRC);
      a.loop = true;
      a.preload = "none";
      a.volume = bgmTargetVol;
      a.playbackRate = 1.0;
      bgmAudio = a;
      return a;
    } catch (_) {
      return null;
    }
  }

  // iOS Safari only allows later programmatic play() (e.g. a multiplayer race_start arriving over WebSocket)
  // if the element was played once inside a user gesture. Prime it silently on READY clicks.
  let bgmPrimed = false;
  function primeRaceBgm() {
    if (bgmPrimed || bgmDesiredActive || raceState.muted) return;
    const a = ensureBgmAudio();
    if (!a || !a.paused) return;
    bgmPrimed = true;
    try {
      a.muted = true;
      const p = a.play();
      const restore = () => {
        if (!bgmDesiredActive) {
          try { a.pause(); a.currentTime = 0; } catch (_) {}
        }
        a.muted = false;
      };
      if (p && typeof p.then === "function") p.then(restore, () => { a.muted = false; bgmPrimed = false; });
      else restore();
    } catch (_) {
      a.muted = false;
      bgmPrimed = false;
    }
  }

  // Speed-line overlay helpers shared by Quick Draw (2.5x) and Kart Racing (boost / mini-turbo)
  let reducedMotionMq = null;
  function prefersReducedMotion() {
    try {
      if (!reducedMotionMq && window.matchMedia) reducedMotionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
      return Boolean(reducedMotionMq && reducedMotionMq.matches);
    } catch (_) {
      return false;
    }
  }
  function setSpeedLines(id, level) {
    const el = document.getElementById(id);
    if (!el) return;
    const lv = String(level);
    if (el.dataset.level === lv) return;
    el.dataset.level = lv;
    el.classList.toggle("is-on", level >= 1);
    el.classList.toggle("is-strong", level >= 2);
  }
  let camShakeTmp = null;

  function cancelBgmFade() {
    if (bgmFadeRaf) {
      cancelAnimationFrame(bgmFadeRaf);
      bgmFadeRaf = null;
    }
  }

  function startRaceBgm(opts) {
    const o = opts || {};
    bgmDesiredActive = true;
    bgmTargetVol = typeof o.volume === "number" ? o.volume : 0.36;
    bgmTargetRate = typeof o.rate === "number" ? o.rate : 1.0;
    cancelBgmFade();
    if (raceState.muted || document.hidden) return;
    const a = ensureBgmAudio();
    if (!a) return;
    if (o.restart) {
      try { a.currentTime = 0; } catch (_) {}
    }
    a.volume = Math.max(0, Math.min(1, bgmTargetVol));
    try { a.playbackRate = bgmTargetRate; } catch (_) {}
    const p = a.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }

  function setRaceBgmDynamic(opts) {
    const o = opts || {};
    if (typeof o.volume === "number") bgmTargetVol = o.volume;
    if (typeof o.rate === "number") bgmTargetRate = o.rate;
    if (!bgmAudio || raceState.muted) return;
    if (typeof o.volume === "number") bgmAudio.volume = Math.max(0, Math.min(1, bgmTargetVol));
    if (typeof o.rate === "number") {
      try { bgmAudio.playbackRate = bgmTargetRate; } catch (_) {}
    }
  }

  function pauseRaceBgmKeepIntent() {
    cancelBgmFade();
    if (bgmAudio) {
      try { bgmAudio.pause(); } catch (_) {}
    }
  }

  function stopRaceBgm(fadeMs) {
    bgmDesiredActive = false;
    cancelBgmFade();
    if (!bgmAudio) return;
    const a = bgmAudio;
    if (!fadeMs || fadeMs <= 0 || a.paused) {
      try { a.pause(); a.currentTime = 0; a.playbackRate = 1.0; a.volume = bgmTargetVol; } catch (_) {}
      return;
    }
    const startVol = a.volume;
    const t0 = performance.now();
    function stepFade(ts) {
      const ratio = Math.min(1, (ts - t0) / fadeMs);
      a.volume = Math.max(0, startVol * (1 - ratio));
      if (ratio < 1 && !bgmDesiredActive) {
        bgmFadeRaf = requestAnimationFrame(stepFade);
      } else {
        bgmFadeRaf = null;
        if (!bgmDesiredActive) {
          try { a.pause(); a.currentTime = 0; a.playbackRate = 1.0; a.volume = bgmTargetVol; } catch (_) {}
        }
      }
    }
    bgmFadeRaf = requestAnimationFrame(stepFade);
  }

  function onRaceVisibilityChange() {
    if (document.hidden) {
      pauseRaceBgmKeepIntent();
    } else if (bgmDesiredActive && !raceState.muted) {
      startRaceBgm({ restart: false, volume: bgmTargetVol, rate: bgmTargetRate });
    }
  }

  const MP_API_ORIGIN = String((window.DILAB_CONFIG && window.DILAB_CONFIG.yhihApiOrigin) || "").replace(/\/+$/, "");
  const RACE_WS_ORIGIN = String(
    (window.DILAB_CONFIG && window.DILAB_CONFIG.yhihWsOrigin) || MP_API_ORIGIN.replace(/^http/i, "ws")
  ).replace(/\/+$/, "");
  const ARCADE_VEH_KEY = "dilab_gp311_vehicle_v1";
  const ARCADE_NICK_KEY = "dilab_gp311_nick_v1";
  const ARCADE_GUEST_NICK_KEY = "dilab_gp311_guest_nick_v1";
  const VALID_ARCADE_VEHS = new Set(["kart", "scooter", "toilet", "rocket_chair"]);
  function isPlaceholderName(n) {
    const t = String(n || "").trim().toLowerCase();
    return !t || t === "me" || t === "racer" || t === "guest" || t === "player";
  }
  function resolveInitialArcadeName(core) {
    try {
      const customNick = window.localStorage.getItem(ARCADE_NICK_KEY) || "";
      if (!isPlaceholderName(customNick)) return customNick.trim().slice(0, 24);
    } catch (_) {}
    const stored = core && core.getStoredPlayerName ? core.getStoredPlayerName() : "";
    if (!isPlaceholderName(stored)) return stored.trim().slice(0, 24);
    try {
      let fallback = window.sessionStorage.getItem(ARCADE_GUEST_NICK_KEY) || "";
      if (!fallback) {
        fallback = `레이서${Math.floor(100 + Math.random() * 900)}`;
        window.sessionStorage.setItem(ARCADE_GUEST_NICK_KEY, fallback);
      }
      return fallback;
    } catch (_) {
      return `레이서${Math.floor(100 + Math.random() * 900)}`;
    }
  }
  function readSavedArcadeVehicle() {
    try {
      const v = window.localStorage.getItem(ARCADE_VEH_KEY) || "";
      return VALID_ARCADE_VEHS.has(v) ? v : "kart";
    } catch (_) {
      return "kart";
    }
  }
  function saveArcadeVehicle(v) {
    try {
      if (VALID_ARCADE_VEHS.has(v)) window.localStorage.setItem(ARCADE_VEH_KEY, v);
    } catch (_) {}
  }
  const raceState = {
    gameMode: "arcade", // arcade (카트라이더 복셀 카트 레이싱) | draw (30초 빠른 시험감독 뽑기)
    arcadeVehicle: readSavedArcadeVehicle(), // "kart" | "scooter" | "toilet" | "rocket_chair"
    arcadeRoomCode: "lab1",
    arcadeWsConnected: false,
    arcadeStatus: "",
    phase: "setup", // setup | countdown | running | finished
    roster: [],
    selectedIds: new Set(),
    raceTitle: "311 Grand Prix 시험감독 결정전",
    pickMode: "bottom", // bottom (꼴찌 N명) | top (상위 N명)
    pickCount: 2,
    camMode: "broadcast", // broadcast (정면·측면 중계뷰) | chase (후방 추적) | overview (전체뷰)
    fastForward: false,
    muted: false,
    countdownVal: 3,
    elapsed: 0,
    runners: [],
    finishOrder: [],
    lastFinishedRecord: null,
    logs: [],
    history: [],
    expandedHistoryIds: new Set(),
    saveStatus: "",
    historyNotice: "",
    saving: false,
    currentLeaderId: "",
    lastCalloutAt: 0,
    lastSpurtCalled: false,
    standingsAccum: 0
  };

  let activeRoot = null;
  let cachedNpcs = null;
  let rafId = null;
  let countdownTimer = null;
  let drawCalloutTimer = null;
  let lastFrameTs = 0;
  let imageCache = {};
  let scene3d = null;

  function preloadPortrait(url) {
    if (!url) return null;
    if (imageCache[url]) return imageCache[url];
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    imageCache[url] = img;
    return img;
  }

  function loadImageAsync(url) {
    if (!url) return Promise.resolve(null);
    const cached = preloadPortrait(url);
    if (cached && cached.complete && cached.naturalWidth > 0) return Promise.resolve(cached);
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        imageCache[url] = img;
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  function findPhotoByName(nameKo, nameEn) {
    const found = raceState.roster.find(
      (m) => (nameKo && m.nameKo === nameKo) || (nameEn && m.nameEn === nameEn)
    );
    return found ? found.photo : "";
  }

  function isPhotoFinishRecord(rankings) {
    if (!Array.isArray(rankings) || rankings.length < 2) return false;
    const t0 = Number(rankings[0].finishTime) || 0;
    const t1 = Number(rankings[1].finishTime) || 0;
    if (Math.abs(t1 - t0) <= 0.3) return true;
    for (let i = 0; i < rankings.length - 1; i++) {
      if (Boolean(rankings[i].isPicked) !== Boolean(rankings[i + 1].isPicked)) {
        const dt = Math.abs((Number(rankings[i + 1].finishTime) || 0) - (Number(rankings[i].finishTime) || 0));
        if (dt <= 0.3) return true;
      }
    }
    return false;
  }

  function stopTimers() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    if (drawCalloutTimer) {
      clearTimeout(drawCalloutTimer);
      drawCalloutTimer = null;
    }
  }

  async function loadHistoryFromRemote() {
    const localBefore = readLocalHistory();
    raceState.history = localBefore;
    const endpoint = getRaceEndpoint();
    if (!endpoint) return;
    const pendingLocals = localBefore.filter((x) => x && String(x.id || "").startsWith("local_"));
    try {
      const res = await fetch(endpoint, { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (json && Array.isArray(json.results)) {
        const merged = pendingLocals.length > 0
          ? [...pendingLocals, ...json.results].slice(0, 30)
          : json.results;
        raceState.history = merged;
        writeLocalHistory(merged);
        if (activeRoot && document.body.contains(activeRoot) && raceState.phase !== "running") {
          renderHistorySection();
          renderStatsSection();
        }
        // Retry uploading any offline-saved local_ records in the background
        const retryToken = readStoredToken();
        if (pendingLocals.length > 0 && retryToken) {
          for (const entry of pendingLocals) {
            try {
              const upRes = await fetch(endpoint, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${retryToken}`
                },
                body: JSON.stringify({
                  title: entry.title,
                  durationSec: entry.durationSec,
                  rankings: entry.rankings
                })
              });
              if (upRes.status === 401 || upRes.status === 403) break;
              const upJson = await upRes.json().catch(() => null);
              if (upRes.ok && upJson && Array.isArray(upJson.results)) {
                const remaining = readLocalHistory().filter(
                  (x) => x && String(x.id || "").startsWith("local_") && x.id !== entry.id
                );
                const nextMerged = [...remaining, ...upJson.results].slice(0, 30);
                raceState.history = nextMerged;
                writeLocalHistory(nextMerged);
                if (activeRoot && document.body.contains(activeRoot) && raceState.phase !== "running") {
                  renderHistorySection();
                  renderStatsSection();
                }
              }
            } catch (_) {
              break;
            }
          }
        }
      }
    } catch (_) {}
  }

  async function saveRaceResult(title, durationSec, rankings) {
    raceState.saving = true;
    raceState.saveStatus = "경기 결과를 사이트에 저장하는 중...";
    updateSaveBanner();

    const localEntry = {
      id: `local_${Date.now()}`,
      title,
      durationSec: Number(durationSec.toFixed(2)),
      rankings,
      createdAt: new Date().toISOString()
    };

    try {
      const endpoint = getRaceEndpoint();
      if (!endpoint) throw new Error("No race endpoint");
      const token = readStoredToken();
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          title,
          durationSec: Number(durationSec.toFixed(2)),
          rankings
        })
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json && Array.isArray(json.results)) {
        raceState.history = json.results;
        writeLocalHistory(json.results);
        raceState.saveStatus = "경기 결과가 사이트 DB에 자동 저장되었습니다.";
      } else if (res.status === 401 || res.status === 403) {
        const next = [localEntry, ...readLocalHistory()].slice(0, 30);
        raceState.history = next;
        writeLocalHistory(next);
        raceState.saveStatus = "현재 브라우저에 저장됨 (공유 기록 저장은 연구실 구성원 GitHub 로그인 후 가능합니다).";
      } else {
        throw new Error((json && json.error) || `HTTP ${res.status}`);
      }
    } catch (_) {
      const next = [localEntry, ...readLocalHistory()].slice(0, 30);
      raceState.history = next;
      writeLocalHistory(next);
      raceState.saveStatus = "네트워크 연결 대기 중 — 현재 브라우저에 결과를 임시 저장했습니다.";
    } finally {
      raceState.saving = false;
      updateSaveBanner();
      renderHistorySection();
      renderStatsSection();
    }
  }

  async function deleteRaceRecord(id) {
    if (!id) return;
    raceState.historyNotice = "";
    if (String(id).startsWith("local_")) {
      const next = readLocalHistory().filter((x) => x.id !== id);
      raceState.history = next;
      writeLocalHistory(next);
      renderHistorySection();
      renderStatsSection();
      return;
    }
    const token = readStoredToken();
    if (!token) {
      raceState.historyNotice = "기록 삭제는 연구실 구성원(#calendar) GitHub 로그인 후 가능합니다.";
      renderHistorySection();
      return;
    }
    const endpoint = getRaceEndpoint();
    if (!endpoint) {
      raceState.historyNotice = "기록 서버 주소가 설정되지 않았습니다.";
      renderHistorySection();
      return;
    }
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ action: "delete", id })
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json && Array.isArray(json.results)) {
        raceState.history = json.results;
        writeLocalHistory(json.results);
      } else {
        raceState.historyNotice = (json && json.error) || `삭제 실패 (HTTP ${res.status})`;
      }
    } catch (err) {
      raceState.historyNotice = `삭제 오류: ${err && err.message ? err.message : "네트워크 오류"}`;
    }
    renderHistorySection();
    renderStatsSection();
  }

  // Generate Ceremony PNG (1200 x 760):
  // - Top 1~3 standing on podium holding gold/silver/bronze trophies
  // - Last-place runner inside ribbed metal trash can with tilted lid
  // - Full roster, finish times, gaps, boost/trip counts, and picked badges
  async function generateCeremonyPng(record) {
    const rankings = Array.isArray(record && record.rankings) ? record.rankings : [];
    if (rankings.length === 0) return;

    const W = 1200;
    const H = 760;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // Preload portraits needed
    const photoPromises = rankings.map((r) => {
      const url = r.photo || findPhotoByName(r.nameKo, r.nameEn);
      return loadImageAsync(url);
    });
    const imgs = await Promise.all(photoPromises);

    // Background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#0f2537");
    bgGrad.addColorStop(1, "#16334c");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle celebration confetti dots on stage
    const confettiCols = ["#38bdf8", "#2dd4bf", "#fbbf24", "#e2e8f0", "#34d399"];
    for (let i = 0; i < 42; i++) {
      const cx = ((i * 193) % 690) + 32;
      const cy = ((i * 97) % 240) + 110;
      ctx.fillStyle = confettiCols[i % confettiCols.length];
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(cx, cy, (i % 3) + 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Header bar
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(0, 0, W, 94);
    ctx.fillStyle = "#93c5fd";
    ctx.font = "700 13px 'JetBrains Mono', monospace";
    ctx.textAlign = "left";
    ctx.fillText("DATA INTELLIGENCE LAB @ PNU · PROCTOR SPRINT CEREMONY", 36, 32);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 28px 'Noto Sans KR', sans-serif";
    ctx.fillText(String(record.title || "시험감독 정하기 달리기"), 36, 70);

    const dateStr = formatTimestamp(record.createdAt || new Date().toISOString());
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 14px 'JetBrains Mono', monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${dateStr} · ${rankings.length}명 참가`, W - 36, 66);

    if (isPhotoFinishRecord(rankings)) {
      ctx.fillStyle = "#0f5c57";
      ctx.beginPath();
      ctx.roundRect(W - 210, 18, 174, 26, 13);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 12px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText("PHOTO FINISH!", W - 123, 35);
    }

    // Left Stage Panel
    ctx.fillStyle = "rgba(15, 37, 55, 0.72)";
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(32, 118, 676, 610, 18);
    ctx.fill();
    ctx.stroke();

    // Stage floor
    ctx.fillStyle = "#0c1d2d";
    ctx.fillRect(34, 628, 672, 98);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
    ctx.beginPath();
    ctx.moveTo(34, 628);
    ctx.lineTo(706, 628);
    ctx.stroke();

    // Helper: draw circular portrait head
    function drawHead(cx, cy, rad, img, fallbackName, borderCol) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = "#1e3a52";
      ctx.fill();
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, rad - 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, cx - (rad - 2), cy - (rad - 2), (rad - 2) * 2, (rad - 2) * 2);
        ctx.restore();
      } else {
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 16px 'Noto Sans KR', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(String(fallbackName || "").slice(0, 2), cx, cy + 6);
      }
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = borderCol;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Helper: draw trophy in raised hand
    function drawTrophy(tx, ty, cupColor, shineColor) {
      ctx.save();
      ctx.translate(tx, ty);
      // Pedestal base
      ctx.fillStyle = "#334155";
      ctx.fillRect(-10, 16, 20, 6);
      ctx.fillStyle = cupColor;
      ctx.fillRect(-3, 8, 6, 9);
      // Handles
      ctx.strokeStyle = cupColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(-11, -3, 6, Math.PI * 0.4, Math.PI * 1.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(11, -3, 6, -Math.PI * 0.6, Math.PI * 0.6);
      ctx.stroke();
      // Cup body
      ctx.fillStyle = cupColor;
      ctx.beginPath();
      ctx.moveTo(-12, -12);
      ctx.lineTo(12, -12);
      ctx.lineTo(8, 6);
      ctx.lineTo(-8, 6);
      ctx.closePath();
      ctx.fill();
      // Shine
      ctx.fillStyle = shineColor;
      ctx.fillRect(-7, -9, 4, 11);
      ctx.restore();
    }

    // Draw Podium (2nd left, 1st center, 3rd right)
    const podiumConfigs = [
      { idx: 1, x: 146, w: 122, h: 120, color: "#94a3b8", cup: "#e2e8f0", shine: "#ffffff", label: "2nd" },
      { idx: 0, x: 286, w: 136, h: 175, color: "#eab308", cup: "#fbbf24", shine: "#fef08a", label: "1st" },
      { idx: 2, x: 440, w: 122, h: 90, color: "#b45309", cup: "#d97706", shine: "#fde68a", label: "3rd" }
    ];

    podiumConfigs.forEach((cfg) => {
      const r = rankings[cfg.idx];
      if (!r) return;
      // Avoid drawing the last-place runner twice (both on podium and in trash can) in 2-3 person races
      if (rankings.length >= 2 && cfg.idx === rankings.length - 1) return;
      const baseY = 628;
      const topY = baseY - cfg.h;
      const cx = cfg.x + cfg.w / 2;

      // Podium block
      ctx.fillStyle = "#1e3a52";
      ctx.strokeStyle = cfg.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(cfg.x, topY, cfg.w, cfg.h, [10, 10, 0, 0]);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = cfg.color;
      ctx.font = "800 22px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(cfg.label, cx, topY + 34);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 15px 'Noto Sans KR', sans-serif";
      ctx.fillText(r.nameKo || r.nameEn, cx, topY + 58);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 12px 'JetBrains Mono', monospace";
      ctx.fillText(`${Number(r.finishTime || 0).toFixed(2)}s`, cx, topY + 78);

      // Runner SD body standing on podium
      const feetY = topY;
      const bodyTopY = feetY - 58;
      // Legs
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx - 10, feetY - 22);
      ctx.lineTo(cx - 12, feetY);
      ctx.moveTo(cx + 10, feetY - 22);
      ctx.lineTo(cx + 12, feetY);
      ctx.stroke();

      // Torso jacket
      ctx.fillStyle = cfg.idx === 0 ? "#0284c7" : cfg.idx === 1 ? "#0d9488" : "#059669";
      ctx.beginPath();
      ctx.roundRect(cx - 22, bodyTopY, 44, 40, 12);
      ctx.fill();

      // Raised arm holding trophy
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx + 18, bodyTopY + 12);
      ctx.lineTo(cx + 36, bodyTopY - 18);
      ctx.moveTo(cx - 18, bodyTopY + 12);
      ctx.lineTo(cx - 30, bodyTopY + 28);
      ctx.stroke();

      drawTrophy(cx + 38, bodyTopY - 34, cfg.cup, cfg.shine);

      // Head
      const headY = bodyTopY - 26;
      drawHead(cx, headY, 27, imgs[cfg.idx], r.nameKo, cfg.color);

      if (cfg.idx === 0) {
        // Crown on 1st place
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.moveTo(cx - 16, headY - 28);
        ctx.lineTo(cx - 19, headY - 44);
        ctx.lineTo(cx - 7, headY - 35);
        ctx.lineTo(cx, headY - 48);
        ctx.lineTo(cx + 7, headY - 35);
        ctx.lineTo(cx + 19, headY - 44);
        ctx.lineTo(cx + 16, headY - 28);
        ctx.closePath();
        ctx.fill();
      }
    });

    // Draw Last-Place Runner inside a Trash Can (right side of stage)
    if (rankings.length >= 2) {
      const lastIdx = rankings.length - 1;
      const lastR = rankings[lastIdx];
      const tx = 626;
      const baseY = 628;
      const canW = 86;
      const canH = 96;
      const canTop = baseY - canH;

      // Runner peeking head out of trash can
      drawHead(tx, canTop - 16, 25, imgs[lastIdx], lastR.nameKo, "#9f1239");

      // Sweat drop on forehead
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.moveTo(tx + 24, canTop - 34);
      ctx.quadraticCurveTo(tx + 31, canTop - 22, tx + 24, canTop - 18);
      ctx.quadraticCurveTo(tx + 17, canTop - 22, tx + 24, canTop - 34);
      ctx.fill();

      // Tilted trash can lid on head/edge
      ctx.save();
      ctx.translate(tx - 24, canTop - 42);
      ctx.rotate(-0.32);
      ctx.fillStyle = "#64748b";
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-24, -6, 48, 10, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-8, -12, 16, 6);
      ctx.restore();

      // Metal trash can body (in front of torso)
      ctx.fillStyle = "#475569";
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(tx - canW / 2, canTop);
      ctx.lineTo(tx + canW / 2, canTop);
      ctx.lineTo(tx + canW / 2 - 8, baseY);
      ctx.lineTo(tx - canW / 2 + 8, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Trash can rim & vertical ribs
      ctx.fillStyle = "#64748b";
      ctx.beginPath();
      ctx.roundRect(tx - canW / 2 - 4, canTop - 6, canW + 8, 12, 5);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 2;
      [-20, 0, 20].forEach((dx) => {
        ctx.beginPath();
        ctx.moveTo(tx + dx, canTop + 14);
        ctx.lineTo(tx + dx * 0.85, baseY - 8);
        ctx.stroke();
      });

      // Label on trash can
      ctx.fillStyle = "#9f1239";
      ctx.beginPath();
      ctx.roundRect(tx - 34, canTop + 26, 68, 24, 6);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 12px 'Noto Sans KR', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`꼴등 (${lastIdx + 1}위)`, tx, canTop + 42);

      // Name & status below/above
      ctx.fillStyle = "#fda4af";
      ctx.font = "700 14px 'Noto Sans KR', sans-serif";
      ctx.fillText(lastR.nameKo || lastR.nameEn, tx, baseY + 26);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 12px 'JetBrains Mono', monospace";
      ctx.fillText(
        `${Number(lastR.finishTime || 0).toFixed(2)}s${lastR.isPicked ? " · 당첨!" : ""}`,
        tx,
        baseY + 46
      );
    }

    // Stage caption
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 13px 'Noto Sans KR', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("TOP 3 명예의 전당  ·  꼴등 쓰레기통 입성식", 52, 152);

    // Right Panel: Full Roster & Records
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(728, 118, 440, 610, 18);
    ctx.fill();

    ctx.fillStyle = "#0f2942";
    ctx.font = "800 18px 'Noto Sans KR', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("공식 참가자 명단 및 기록", 750, 154);

    ctx.strokeStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.moveTo(750, 168);
    ctx.lineTo(1146, 168);
    ctx.stroke();

    const maxRows = Math.min(rankings.length, 14);
    const rowH = Math.min(38, Math.floor(530 / Math.max(1, maxRows)));
    for (let i = 0; i < maxRows; i++) {
      const r = rankings[i];
      const ry = 180 + i * rowH;
      if (r.isPicked) {
        ctx.fillStyle = "#fff1f2";
        ctx.beginPath();
        ctx.roundRect(746, ry, 404, rowH - 4, 8);
        ctx.fill();
      } else if (i % 2 === 0) {
        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.roundRect(746, ry, 404, rowH - 4, 8);
        ctx.fill();
      }

      ctx.fillStyle = r.rank <= 3 ? "#005bac" : r.isPicked ? "#9f1239" : "#475569";
      ctx.font = "700 13px 'JetBrains Mono', monospace";
      ctx.textAlign = "left";
      ctx.fillText(`${r.rank}등`, 756, ry + rowH * 0.62);

      ctx.fillStyle = "#0f2537";
      ctx.font = "700 13.5px 'Noto Sans KR', sans-serif";
      ctx.fillText(String(r.nameKo || r.nameEn).slice(0, 10), 806, ry + rowH * 0.62);

      if (r.isPicked) {
        ctx.fillStyle = "#9f1239";
        ctx.beginPath();
        ctx.roundRect(898, ry + 7, 38, 20, 6);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 10.5px 'Noto Sans KR', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("당첨", 917, ry + 21);
      }

      ctx.fillStyle = "#64748b";
      ctx.font = "500 11.5px 'JetBrains Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillText(`B${r.boosts || 0} / T${r.trips || 0}`, 1066, ry + rowH * 0.62);

      ctx.fillStyle = "#0f2942";
      ctx.font = "700 12.5px 'JetBrains Mono', monospace";
      const gapTxt = r.rank === 1 ? `${Number(r.finishTime || 0).toFixed(2)}s` : `+${Number(r.gapSec || 0).toFixed(2)}s`;
      ctx.fillText(gapTxt, 1142, ry + rowH * 0.62);
    }

    // Trigger PNG download
    const dataUrl = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    const safeTitle = String(record.title || "dilab_race")
      .replace(/[^a-zA-Z0-9가-힣_-]+/g, "_")
      .slice(0, 32);
    a.href = dataUrl;
    a.download = `dilab_ceremony_${safeTitle}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function getLogKindLabel(kind) {
    if (kind === "boost") return "BOOST";
    if (kind === "trip") return "STUMBLE";
    if (kind === "finish") return "1ST";
    if (kind === "start") return "START";
    return "INFO";
  }

  function showDrawCallout(title, sub, kind) {
    const el = document.getElementById("race-draw-callout");
    if (!el) return;
    if (drawCalloutTimer) {
      clearTimeout(drawCalloutTimer);
      drawCalloutTimer = null;
    }
    raceState.lastCalloutAt = performance.now();
    el.className = `race-draw-callout show is-${kind || "info"}`;
    el.innerHTML = `<span class="race-draw-callout-title">${esc(title)}</span>${
      sub ? `<span class="race-draw-callout-sub">${esc(sub)}</span>` : ""
    }`;
    drawCalloutTimer = setTimeout(() => {
      el.classList.remove("show");
      drawCalloutTimer = null;
    }, 2200);
  }

  function clearDrawCallout() {
    if (drawCalloutTimer) {
      clearTimeout(drawCalloutTimer);
      drawCalloutTimer = null;
    }
    const el = document.getElementById("race-draw-callout");
    if (el) {
      el.className = "race-draw-callout";
      el.innerHTML = "";
    }
  }

  function pushCommentary(text, kind) {
    const timeLabel = `${raceState.elapsed.toFixed(1)}s`;
    raceState.logs.unshift({ time: timeLabel, text, kind: kind || "info" });
    if (raceState.logs.length > 14) raceState.logs.length = 14;
    const ticker = document.getElementById("race-live-ticker");
    if (ticker) {
      ticker.innerHTML = raceState.logs
        .slice(0, 3)
        .map(
          (l) =>
            `<div class="race-log-item ${esc(l.kind)}"><span class="mono race-log-t">${esc(
              l.time
            )}</span><span class="mono race-log-badge">${esc(getLogKindLabel(l.kind))}</span><span class="race-log-msg">${esc(
              l.text
            )}</span></div>`
        )
        .join("");
    }
  }

  function updateDrawStandingsUI() {
    const strip = document.getElementById("race-live-standings");
    const progFill = document.getElementById("race-progress-fill");
    const progDist = document.getElementById("race-progress-dist");
    const runners = raceState.runners || [];
    if (runners.length < 2) {
      if (strip) {
        strip.innerHTML = `<span class="race-stand-empty">참가자를 2명 이상 선택하면 실시간 순위와 당첨권이 표시됩니다.</span>`;
      }
      if (progFill) progFill.style.width = "0%";
      if (progDist) progDist.textContent = "0m / 300m";
      return;
    }

    const ordered = runners.slice().sort((a, b) => {
      const aFin = a.state === "finished";
      const bFin = b.state === "finished";
      if (aFin && bFin) return a.rank - b.rank;
      if (aFin) return -1;
      if (bFin) return 1;
      return b.x - a.x;
    });
    const leadRatio = Math.max(0, Math.min(1, (ordered[0] ? ordered[0].x : 0) / TRACK_LEN));
    if (progFill) progFill.style.width = `${(leadRatio * 100).toFixed(1)}%`;
    if (progDist) progDist.textContent = `${Math.round(leadRatio * 300)}m / 300m`;

    if (!strip) return;
    const total = ordered.length;
    const pickCnt = Math.min(total, Math.max(1, Number(raceState.pickCount) || 1));
    const chips = [];
    const topShow = Math.min(3, total);
    for (let i = 0; i < topShow; i++) {
      const r = ordered[i];
      const rank = i + 1;
      const inPickZone = raceState.pickMode === "bottom" ? rank > total - pickCnt : rank <= pickCnt;
      chips.push(
        `<span class="race-stand-chip rank-${rank}${inPickZone ? " is-danger" : ""}"><span class="mono race-stand-pos">${rank}위</span><span class="race-stand-name">${esc(
          r.nameKo
        )}</span>${inPickZone ? `<span class="race-stand-flag">당첨권</span>` : ""}</span>`
      );
    }
    if (total > 3 && raceState.pickMode === "bottom") {
      // Show every bottom pick-zone runner not already in the top-3 chips (capped at 3 to keep the strip compact)
      const tailStart = Math.max(topShow, total - Math.min(pickCnt, 3));
      if (tailStart < total) chips.push(`<span class="race-stand-sep" aria-hidden="true">·</span>`);
      for (let i = tailStart; i < total; i++) {
        chips.push(
          `<span class="race-stand-chip is-danger"><span class="mono race-stand-pos">${i + 1}위</span><span class="race-stand-name">${esc(
            ordered[i].nameKo
          )}</span><span class="race-stand-flag">당첨권</span></span>`
        );
      }
    }
    strip.innerHTML = chips.join("");
  }

  function initRunnersFromSelection() {
    const chosen = raceState.roster.filter((m) => raceState.selectedIds.has(m.id));
    raceState.runners = chosen.map((m, i) => ({
      id: m.id,
      lane: i,
      nameKo: m.nameKo,
      nameEn: m.nameEn,
      photo: m.photo,
      faceUrl: m.faceUrl || "",
      isPI: Boolean(m.isPI),
      img: preloadPortrait(m.photo),
      color: m.color,
      x: 0,
      speed: 33.0,
      baseSpeed: 31.8 + Math.random() * 2.8,
      stridePhase: Math.random() * Math.PI * 2,
      state: "normal",
      stateTimer: 0,
      cooldown: 1.5 + Math.random() * 2.0,
      trips: 0,
      boosts: 0,
      finishTime: 0,
      gapSec: 0,
      isPicked: false,
      rank: 0
    }));
    raceState.finishOrder = [];
    raceState.lastFinishedRecord = null;
    raceState.elapsed = 0;
    raceState.logs = [];
    raceState.saveStatus = "";
    raceState.currentLeaderId = "";
    raceState.lastCalloutAt = 0;
    raceState.lastSpurtCalled = false;
    raceState.standingsAccum = 0;
  }

  function syncSetupBusyUI() {
    const isBusy = raceState.phase === "countdown" || raceState.phase === "running";
    const selCount = raceState.selectedIds.size;
    ["race-title-input", "race-pick-mode", "race-pick-count", "race-sel-grad", "race-sel-all", "race-sel-none"].forEach(
      (id) => {
        const el = document.getElementById(id);
        if (el) el.disabled = isBusy;
      }
    );
    if (activeRoot) {
      activeRoot.querySelectorAll("[data-race-member]").forEach((btn) => {
        btn.disabled = isBusy;
      });
    }
    const startBtn = document.getElementById("race-start-btn");
    if (startBtn) {
      startBtn.disabled = isBusy || selCount < 2;
      startBtn.textContent =
        raceState.phase === "running"
          ? "레이스 진행 중..."
          : raceState.phase === "countdown"
          ? "카운트다운..."
          : selCount < 2
          ? "START (2명 이상 선택)"
          : raceState.phase === "finished"
          ? `다시 달리기 (${selCount}명)`
          : `START (${selCount}명 레이스 시작)`;
    }
  }

  function syncSetupSelectionUI() {
    if (raceState.phase === "countdown" || raceState.phase === "running") return;
    if (raceState.phase === "finished") {
      raceState.phase = "setup";
      const resSlot = document.getElementById("race-results-slot");
      if (resSlot) resSlot.innerHTML = "";
    }
    const selCount = raceState.selectedIds.size;
    const countEl = document.getElementById("race-sel-count");
    if (countEl) countEl.textContent = String(selCount);
    if (activeRoot) {
      activeRoot.querySelectorAll("[data-race-member]").forEach((btn) => {
        const id = btn.getAttribute("data-race-member");
        const isSel = Boolean(id && raceState.selectedIds.has(id));
        btn.classList.toggle("selected", isSel);
        btn.setAttribute("aria-pressed", isSel ? "true" : "false");
      });
    }
    const hintEl = document.getElementById("race-preview-hint");
    if (hintEl) {
      if (selCount === 0) {
        hintEl.textContent = "참가 선수를 2명 이상 고르거나 [전체 선택]을 누르면 출발선에 배치됩니다.";
        hintEl.style.display = "inline-flex";
      } else if (selCount === 1) {
        hintEl.textContent = "1명 더 선택하면 START 버튼이 활성화됩니다.";
        hintEl.style.display = "inline-flex";
      } else {
        hintEl.style.display = "none";
      }
    }
    const timerEl = document.getElementById("race-timer-val");
    if (timerEl) timerEl.textContent = "0.0s";
    const spurtPill = document.getElementById("race-spurt-pill");
    if (spurtPill) spurtPill.style.display = "none";
    clearDrawCallout();

    initRunnersFromSelection();
    syncSetupBusyUI();
    updateDrawStandingsUI();
    const ticker = document.getElementById("race-live-ticker");
    if (ticker) {
      ticker.innerHTML =
        selCount >= 2
          ? `<div class="race-log-item info"><span class="mono race-log-t">READY</span><span class="mono race-log-badge">GRID</span><span class="race-log-msg">${selCount}명의 선수가 311동 스타디움 출발선에 대기 중입니다. START를 눌러 주세요.</span></div>`
          : `<div class="race-log-item info"><span class="mono race-log-t">WAIT</span><span class="mono race-log-badge">GRID</span><span class="race-log-msg">위 명단에서 참가자를 선택하거나 [전체 선택]을 눌러 레이스를 준비하세요.</span></div>`;
    }
    if (scene3d && typeof scene3d.rebuildAvatars === "function") {
      scene3d.rebuildAvatars(raceState.runners);
    } else if (document.getElementById("race-canvas")) {
      initRace3DScene();
    }
  }

  function startCountdownAndRace() {
    if (raceState.selectedIds.size < 2) return;
    stopTimers();
    clearDrawCallout();
    const titleInp = document.getElementById("race-title-input");
    if (titleInp) {
      raceState.raceTitle = titleInp.value.trim() || "311 Grand Prix 시험감독 결정전";
    }
    initRunnersFromSelection();
    raceState.phase = "countdown";
    raceState.countdownVal = 3;

    const canvasExists = Boolean(document.getElementById("race-canvas") && scene3d && typeof scene3d.rebuildAvatars === "function");
    if (!canvasExists) {
      renderAll();
    } else {
      const resSlot = document.getElementById("race-results-slot");
      if (resSlot) resSlot.innerHTML = "";
      const hintEl = document.getElementById("race-preview-hint");
      if (hintEl) hintEl.style.display = "none";
      const spurtPill = document.getElementById("race-spurt-pill");
      if (spurtPill) spurtPill.style.display = "none";
      const timerEl = document.getElementById("race-timer-val");
      if (timerEl) timerEl.textContent = "0.0s";
      const ticker = document.getElementById("race-live-ticker");
      if (ticker) {
        ticker.innerHTML = `<div class="race-log-item start"><span class="mono race-log-t">READY</span><span class="mono race-log-badge">GRID</span><span class="race-log-msg">${raceState.runners.length}명의 선수가 출발선에 정렬했습니다. 카운트다운 시작!</span></div>`;
      }
      scene3d.rebuildAvatars(raceState.runners);
      scene3d.camInitialized = false;
      const overlay = document.getElementById("race-countdown-overlay");
      const cdEl = document.getElementById("race-countdown-num");
      const cdSub = document.getElementById("race-countdown-sub");
      if (cdEl) {
        cdEl.textContent = "3";
        cdEl.classList.remove("is-go");
      }
      if (cdSub) cdSub.textContent = "출발선 정렬 완료 · 잠시 후 출발합니다";
      if (overlay) overlay.style.display = "flex";
      syncSetupBusyUI();
      updateDrawStandingsUI();
      const arenaEl = document.querySelector(".race-arena-card");
      if (arenaEl && arenaEl.scrollIntoView) {
        arenaEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
    playTone(520, 0.12, "triangle", 0.08);
    startRaceBgm({ restart: true, volume: 0.22, rate: 1.0 });

    countdownTimer = setInterval(() => {
      raceState.countdownVal -= 1;
      const cdEl = document.getElementById("race-countdown-num");
      const cdSub = document.getElementById("race-countdown-sub");
      if (raceState.countdownVal > 0) {
        if (cdEl) cdEl.textContent = String(raceState.countdownVal);
        playTone(520, 0.12, "triangle", 0.08);
      } else if (raceState.countdownVal === 0) {
        if (cdEl) {
          cdEl.textContent = "GO!";
          cdEl.classList.add("is-go");
        }
        if (cdSub) cdSub.textContent = "전 선수 출발!";
        playTone(880, 0.24, "triangle", 0.11);
      } else {
        clearInterval(countdownTimer);
        countdownTimer = null;
        raceState.phase = "running";
        setRaceBgmDynamic({ volume: 0.36, rate: 1.0 });
        const overlay = document.getElementById("race-countdown-overlay");
        if (overlay) overlay.style.display = "none";
        syncSetupBusyUI();
        pushCommentary("출발! 311동 스타디움 300m 스프린트 시작!", "start");
        lastFrameTs = performance.now();
        rafId = requestAnimationFrame(stepRaceLoop);
      }
    }, 750);
  }

  function setFastForward(active) {
    const next = Boolean(active) && raceState.phase === "running";
    if (raceState.fastForward === next) return;
    raceState.fastForward = next;
    const btn = document.getElementById("race-ff-btn");
    if (btn) {
      btn.classList.toggle("active", next);
      btn.textContent = next ? "2.5x 가속 중" : "2.5x 가속 (Space)";
    }
    if (raceState.phase === "running") {
      setRaceBgmDynamic({ rate: next ? 1.24 : (raceState.lastSpurtCalled ? 1.12 : 1.0) });
    }
    setSpeedLines("race-speedlines", next ? 2 : 0);
  }

  let keyHandlersBound = false;
  function onRaceKeyDown(e) {
    if (raceState.gameMode !== "draw") return;
    if (e.code !== "Space" && e.key !== " ") return;
    const ae = document.activeElement;
    const tag = ae && ae.tagName ? ae.tagName.toUpperCase() : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (ae && ae.isContentEditable)) return;
    if (raceState.phase === "running" || raceState.phase === "countdown") {
      e.preventDefault();
      if (raceState.phase === "running") setFastForward(true);
    } else if (tag !== "BUTTON" && tag !== "A") {
      // Setup/finished: Space is the fast-forward key here, so don't let it scroll the page (focused buttons keep native Space activation)
      e.preventDefault();
    }
  }
  function onRaceKeyUp(e) {
    if (e.code === "Space" || e.key === " ") {
      setFastForward(false);
    }
  }
  function onRaceWindowBlur() {
    setFastForward(false);
  }
  function onRaceFullscreenChange() {
    const fsBtn = document.getElementById("race-fs-btn");
    if (fsBtn) {
      fsBtn.textContent = document.fullscreenElement ? "창모드" : "전체화면";
    }
  }
  function bindGlobalKeyListeners() {
    if (keyHandlersBound) return;
    keyHandlersBound = true;
    window.addEventListener("keydown", onRaceKeyDown);
    window.addEventListener("keyup", onRaceKeyUp);
    window.addEventListener("blur", onRaceWindowBlur);
    document.addEventListener("fullscreenchange", onRaceFullscreenChange);
    document.addEventListener("visibilitychange", onRaceVisibilityChange);
  }
  function unbindGlobalKeyListeners() {
    if (!keyHandlersBound) return;
    keyHandlersBound = false;
    window.removeEventListener("keydown", onRaceKeyDown);
    window.removeEventListener("keyup", onRaceKeyUp);
    window.removeEventListener("blur", onRaceWindowBlur);
    document.removeEventListener("fullscreenchange", onRaceFullscreenChange);
    document.removeEventListener("visibilitychange", onRaceVisibilityChange);
  }

  function stepRaceLoop(ts) {
    if (raceState.phase !== "running") return;
    const rawDt = (ts - lastFrameTs) / 1000;
    lastFrameTs = ts;
    const baseDt = Math.min(0.05, Math.max(0.004, rawDt));
    const speedMult = raceState.fastForward ? 2.5 : 1.0;
    const dt = baseDt * speedMult;
    raceState.elapsed += dt;

    const runners = raceState.runners;
    let maxPos = 0;
    let minPos = TRACK_LEN;
    runners.forEach((r) => {
      if (r.x > maxPos) maxPos = r.x;
      if (r.x < minPos) minPos = r.x;
    });

    const hasWinner = raceState.finishOrder.length > 0;
    const isLastSpurt = raceState.elapsed >= 22.5 || maxPos >= 760;
    const spurtPill = document.getElementById("race-spurt-pill");
    if (spurtPill) {
      spurtPill.style.display = isLastSpurt && !hasWinner ? "inline-flex" : "none";
    }
    if (isLastSpurt && !hasWinner && !raceState.lastSpurtCalled) {
      raceState.lastSpurtCalled = true;
      showDrawCallout("LAST SPURT!", "결승선 직전 막판 스퍼트", "spurt");
      setRaceBgmDynamic({ rate: raceState.fastForward ? 1.24 : 1.12 });
    }

    for (let i = 0; i < runners.length; i++) {
      const r = runners[i];
      if (r.state === "finished") continue;

      r.cooldown = Math.max(0, r.cooldown - dt);

      if (r.state === "boost" || r.state === "trip") {
        r.stateTimer -= dt;
        if (r.stateTimer <= 0) {
          r.state = "normal";
          r.cooldown = 2.6 + Math.random() * 1.8;
        }
      } else if (!hasWinner && raceState.elapsed > 2.0 && r.x < TRACK_LEN - 45 && r.cooldown <= 0) {
        const gapFromLeader = maxPos - r.x;
        const boostProb = (isLastSpurt ? 0.34 : 0.22) + (gapFromLeader > 85 ? 0.14 : 0);
        const tripProb = (isLastSpurt ? 0.26 : 0.19) + (gapFromLeader < 18 ? 0.08 : 0);
        const roll = Math.random();
        if (roll < boostProb * dt) {
          r.state = "boost";
          r.stateTimer = 1.25 + Math.random() * 0.55;
          r.boosts += 1;
          pushCommentary(`${r.nameKo} 부스트 발동! 폭풍 질주!`, "boost");
          playTone(760, 0.14, "sawtooth", 0.05);
        } else if (roll < (boostProb + tripProb) * dt) {
          r.state = "trip";
          r.stateTimer = 1.15 + Math.random() * 0.4;
          r.trips += 1;
          pushCommentary(`${r.nameKo} 헛디뎌 넘어졌다!`, "trip");
          playTone(170, 0.16, "square", 0.06);
        }
      }

      let spd = r.baseSpeed + Math.sin(raceState.elapsed * 3.1 + i * 1.7) * 2.4;

      if (!hasWinner && raceState.elapsed > 5 && raceState.elapsed < 23.5) {
        const gap = maxPos - r.x;
        if (gap > 75) spd += 5.5;
        else if (gap < 5 && maxPos - minPos > 95) spd -= 2.2;
      }

      if (hasWinner) {
        if (r.state === "trip") r.state = "normal";
        spd *= 1.45;
      } else if (r.state === "boost") {
        spd *= 1.88;
      } else if (r.state === "trip") {
        spd *= 0.14;
      }

      r.speed = spd;
      r.x += spd * dt;
      r.stridePhase += dt * (r.state === "boost" ? 24 : r.state === "trip" ? 3 : 13);

      if (r.x >= TRACK_LEN) {
        r.x = TRACK_LEN;
        r.state = "finished";
        r.finishTime = Number(raceState.elapsed.toFixed(2));
        raceState.finishOrder.push(r);
        r.rank = raceState.finishOrder.length;
        if (r.rank === 1) {
          pushCommentary(`1등 결승선 통과: ${r.nameKo} (${r.finishTime.toFixed(2)}s)`, "finish");
          showDrawCallout("1ST FINISH!", `${r.nameKo} · ${r.finishTime.toFixed(2)}s`, "finish");
          playTone(988, 0.25, "triangle", 0.1);
          if (scene3d && scene3d.fx && scene3d.avatarMap) {
            const winEntry = scene3d.avatarMap.get(r.id);
            const wx = winEntry ? winEntry.laneX : 0;
            const confettiColors = [0x005bac, 0xd97706, 0x0f766e, 0xf8fafc];
            for (let ci = 0; ci < 16; ci++) {
              scene3d.fx.spawnBoostSpark(
                new THREE.Vector3(wx + (Math.random() - 0.5) * 3.0, 1.4 + Math.random() * 1.4, TRACK_WORLD_LEN),
                confettiColors[ci % confettiColors.length]
              );
            }
          }
        } else {
          pushCommentary(`${r.rank}등: ${r.nameKo} (${r.finishTime.toFixed(2)}s)`, "info");
        }
      }
    }

    if (raceState.finishOrder.length === 0 && raceState.elapsed > 2.0) {
      let leadRunner = null;
      for (let i = 0; i < runners.length; i++) {
        if (!leadRunner || runners[i].x > leadRunner.x) leadRunner = runners[i];
      }
      if (leadRunner) {
        if (!raceState.currentLeaderId) {
          raceState.currentLeaderId = leadRunner.id;
        } else if (leadRunner.id !== raceState.currentLeaderId) {
          raceState.currentLeaderId = leadRunner.id;
          const nowMs = performance.now();
          if (nowMs - raceState.lastCalloutAt > 1800) {
            showDrawCallout("LEAD CHANGE", `${leadRunner.nameKo} 선두 역전!`, "lead");
          }
        }
      }
    }

    const timerEl = document.getElementById("race-timer-val");
    if (timerEl) {
      timerEl.textContent = `${raceState.elapsed.toFixed(1)}s`;
    }
    raceState.standingsAccum += baseDt;
    if (raceState.standingsAccum >= 0.12) {
      raceState.standingsAccum = 0;
      updateDrawStandingsUI();
    }

    updateRace3D(dt);

    if (raceState.finishOrder.length >= runners.length) {
      finishRace();
      return;
    }
    rafId = requestAnimationFrame(stepRaceLoop);
  }

  function finishRace() {
    stopTimers();
    setFastForward(false);
    stopRaceBgm(650);
    raceState.phase = "finished";
    const total = raceState.finishOrder.length;
    const winnerTime = raceState.finishOrder[0] ? raceState.finishOrder[0].finishTime : raceState.elapsed;
    const pickCnt = Math.min(total, Math.max(1, Number(raceState.pickCount) || 1));

    const rankings = raceState.finishOrder.map((r, idx) => {
      const rank = idx + 1;
      const gapSec = Number(Math.max(0, r.finishTime - winnerTime).toFixed(2));
      const isPicked = raceState.pickMode === "bottom" ? rank > total - pickCnt : rank <= pickCnt;
      r.gapSec = gapSec;
      r.isPicked = isPicked;
      return {
        rank,
        nameKo: r.nameKo,
        nameEn: r.nameEn,
        photo: r.photo,
        finishTime: r.finishTime,
        gapSec,
        trips: r.trips,
        boosts: r.boosts,
        isPicked
      };
    });

    raceState.lastFinishedRecord = {
      id: "latest",
      title: raceState.raceTitle,
      durationSec: winnerTime,
      rankings,
      createdAt: new Date().toISOString()
    };

    const spurtPill = document.getElementById("race-spurt-pill");
    if (spurtPill) spurtPill.style.display = "none";
    clearDrawCallout();
    if (isPhotoFinishRecord(rankings)) {
      showDrawCallout("PHOTO FINISH!", "0.30초 이내 초박빙 결승", "finish");
    } else if (raceState.finishOrder[0]) {
      showDrawCallout("RACE COMPLETE", `1등 ${raceState.finishOrder[0].nameKo} · ${winnerTime.toFixed(2)}s`, "finish");
    }
    if (document.getElementById("race-results-slot") && scene3d) {
      syncSetupBusyUI();
      updateDrawStandingsUI();
      renderDrawResultsSlot();
    } else {
      renderAll();
    }
    saveRaceResult(raceState.raceTitle, winnerTime, rankings);
  }

  let arcadeCleanup = null;
  let activeArcadeSetVehicle = null;

  function disposeArcade3D() {
    if (typeof arcadeCleanup === "function") {
      try { arcadeCleanup(); } catch (_) {}
      arcadeCleanup = null;
    }
    activeArcadeSetVehicle = null;
    raceState.arcadeWsConnected = false;
  }

  // keepBgm: rebuilding the stadium (not leaving the game) must not cut an in-progress finish fade-out
  function disposeRace3D(keepBgm) {
    if (!keepBgm) stopRaceBgm(0);
    disposeArcade3D();
    if (!scene3d) return;
    if (scene3d.idleRafId) {
      cancelAnimationFrame(scene3d.idleRafId);
    }
    if (scene3d.visObserver) {
      try { scene3d.visObserver.disconnect(); } catch (_) {}
      scene3d.visObserver = null;
    }
    if (typeof scene3d.clearAvatars === "function") {
      scene3d.clearAvatars();
    } else if (scene3d.avatarMap) {
      scene3d.avatarMap.forEach((entry) => {
        if (window.YHIHAvatar) window.YHIHAvatar.disposeAvatar(entry.av, scene3d.scene);
      });
    }
    if (Array.isArray(scene3d.updatables)) {
      scene3d.updatables.forEach((u) => {
        try { if (u && typeof u.dispose === "function") u.dispose(); } catch (_) {}
      });
    }
    if (scene3d.fx) scene3d.fx.dispose();
    if (scene3d.kit) scene3d.kit.dispose();
    scene3d = null;
  }

  // Unified YHIH Voxel Stadium builder shared by Quick Proctor Draw (30s auto)
  function initRace3DScene() {
    disposeRace3D(true);
    const canvas = document.getElementById("race-canvas");
    const core = window.YHIHCore;
    const avatarApi = window.YHIHAvatar;
    const reg = window.YHIHRegistry;
    if (!canvas || typeof THREE === "undefined" || !core || !avatarApi || !reg) return;

    const visualLanes = 10;
    const trackW = 20.4;
    const halfTrackW = trackW * 0.5;

    const kit = core.createSceneKit({
      canvas,
      mode: "outdoor",
      bgHex: 0x8bc4f9,
      fogNear: 58,
      fogFar: 210,
      fov: 46,
      shadows: false,
      celestialFaces: true
    });
    if (!kit) return;

    const { renderer, scene, camera, track } = kit;
    const fx = core.createFxSystem(scene, track);
    const vb = core.createVoxelBuilder(scene, track);

    // 1) Voxel Grass Stadium Field & Tartan Track
    vb.addFloorPlane(0, -0.05, TRACK_WORLD_LEN * 0.5 + 8, 150, TRACK_WORLD_LEN + 110, "grass", { repU: 64, repV: 96 });

    // Photorealistic EPDM rubber athletic track surface with aggregate PBR normal/roughness + crisp lane lines
    const tartanBase = core.getPbrTextureSet ? core.getPbrTextureSet("tartan_track") : null;
    const trackTex = track(
      core.makeCanvasTex(
        512,
        512,
        (tctx, w, h) => {
          if (tartanBase && tartanBase.canvas) {
            for (let gx = 0; gx < w; gx += 256) {
              for (let gy = 0; gy < h; gy += 256) {
                tctx.drawImage(tartanBase.canvas, gx, gy, 256, 256);
              }
            }
          } else {
            tctx.fillStyle = "#8c3b3b";
            tctx.fillRect(0, 0, w, h);
          }
          const colW = w / visualLanes;
          for (let i = 0; i < visualLanes; i++) {
            if (i % 2 === 1) {
              tctx.fillStyle = "rgba(0,0,0,0.06)";
              tctx.fillRect(i * colW, 0, colW, h);
            }
            if (i > 0) {
              tctx.fillStyle = "rgba(248,250,252,0.88)";
              tctx.fillRect(i * colW - 1.5, 0, 3, h);
            }
          }
          tctx.fillStyle = "rgba(248,250,252,0.96)";
          tctx.fillRect(0, 0, 8, h);
          tctx.fillRect(w - 8, 0, 8, h);
        },
        1,
        1,
        { anisotropy: 4 }
      )
    );
    let trackNormal = null;
    let trackRough = null;
    if (tartanBase) {
      trackNormal = track(tartanBase.normalMap.clone());
      trackNormal.repeat.set(Math.max(2, Math.round(trackW * 0.5)), Math.round((TRACK_WORLD_LEN + 18) * 0.5));
      trackNormal.needsUpdate = true;
      trackRough = track(tartanBase.roughnessMap.clone());
      trackRough.repeat.set(Math.max(2, Math.round(trackW * 0.5)), Math.round((TRACK_WORLD_LEN + 18) * 0.5));
      trackRough.needsUpdate = true;
    }
    const isLowGfx = core.getGraphicsQuality && core.getGraphicsQuality() === "low";
    const trackSurfMat = track(
      new THREE.MeshStandardMaterial({
        map: trackTex,
        normalMap: isLowGfx ? null : trackNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: isLowGfx ? null : trackRough,
        roughness: isLowGfx ? 0.85 : (trackRough ? 1.0 : 0.85),
        metalness: 0.04,
        envMapIntensity: isLowGfx ? 0.0 : 0.85
      })
    );
    trackSurfMat.userData.__pbrBackup = {
      normalMap: trackNormal,
      roughnessMap: trackRough,
      highRoughness: trackRough ? 1.0 : 0.85,
      fallbackRoughness: 0.85,
      envMapIntensity: 0.85
    };
    const trackSurf = new THREE.Mesh(
      track(new THREE.PlaneGeometry(trackW, TRACK_WORLD_LEN + 18)),
      trackSurfMat
    );
    trackSurf.rotation.x = -Math.PI * 0.5;
    trackSurf.position.set(0, 0.004, TRACK_WORLD_LEN * 0.5 + 3);
    scene.add(trackSurf);

    [-1, 1].forEach((side) => {
      vb.addBox(side * (halfTrackW + 0.25), 0.10, TRACK_WORLD_LEN * 0.5 + 3, 0.42, 0.20, TRACK_WORLD_LEN + 18, "marble", { repU: 40, repV: 1 });
    });

    const stripeMat = track(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
    const startLine = new THREE.Mesh(track(new THREE.PlaneGeometry(trackW, 0.44)), stripeMat);
    startLine.rotation.x = -Math.PI * 0.5;
    startLine.position.set(0, 0.01, 0);
    scene.add(startLine);

    [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6].forEach((ratio, idx) => {
      const zPos = ratio * TRACK_WORLD_LEN;
      const lineM = new THREE.Mesh(track(new THREE.PlaneGeometry(trackW, 0.16)), stripeMat);
      lineM.rotation.x = -Math.PI * 0.5;
      lineM.position.set(0, 0.009, zPos);
      scene.add(lineM);
      [-1, 1].forEach((side) => {
        const sp = core.makeBillboardSprite(`${(idx + 1) * 50}m`, { border: "#005bac", worldHeight: 0.74 });
        sp.position.set(side * (halfTrackW + 1.55), 1.08, zPos);
        scene.add(sp);
        track(sp.material);
        if (sp.userData.tex) track(sp.userData.tex);
      });
    });

    const finishTex = track(
      core.makeCanvasTex(
        256,
        32,
        (fctx, w, h) => {
          const sq = 16;
          for (let x = 0; x < w; x += sq) {
            for (let y = 0; y < h; y += sq) {
              fctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? "#f8fafc" : "#0f172a";
              fctx.fillRect(x, y, sq, sq);
            }
          }
        },
        1,
        1,
        { pixelArt: true }
      )
    );
    const finishMatMesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(trackW, 1.35)),
      track(new THREE.MeshBasicMaterial({ map: finishTex }))
    );
    finishMatMesh.rotation.x = -Math.PI * 0.5;
    finishMatMesh.position.set(0, 0.012, TRACK_WORLD_LEN);
    scene.add(finishMatMesh);

    const updatables = [];
    const gantry = reg.createObject("stadium_gantry", { trackWidth: trackW, title: "PNU 311 · PROCTOR SPRINT FINISH" });
    if (gantry) {
      gantry.group.position.set(0, 0, TRACK_WORLD_LEN);
      scene.add(gantry.group);
      updatables.push(gantry);
    }
    [-1, 1].forEach((side) => {
      const bl = reg.createObject("stadium_bleacher", { side, length: TRACK_WORLD_LEN + 10 });
      if (bl) {
        bl.group.position.set(side * (halfTrackW + 5.2), 0, TRACK_WORLD_LEN * 0.5 + 2);
        scene.add(bl.group);
        updatables.push(bl);
      }
    });

    // Building 311 Campus Horizon Landmark behind Finish Line
    const b311Group = new THREE.Group();
    const b311WallMat = track(new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }));
    const b311AccentMat = track(new THREE.MeshLambertMaterial({ color: 0x005bac }));
    const b311WinMat = track(new THREE.MeshLambertMaterial({ color: 0x334155 }));
    const b311Body = new THREE.Mesh(track(new THREE.BoxGeometry(36, 15, 11)), b311WallMat);
    b311Body.position.set(0, 7.5, 0);
    b311Group.add(b311Body);
    const b311Crown = new THREE.Mesh(track(new THREE.BoxGeometry(36.8, 1.5, 11.6)), b311AccentMat);
    b311Crown.position.set(0, 15.6, 0);
    b311Group.add(b311Crown);
    const b311WinGeo = track(new THREE.BoxGeometry(31, 1.4, 0.35));
    [4.2, 8.2, 12.0].forEach((wy) => {
      const wBand = new THREE.Mesh(b311WinGeo, b311WinMat);
      wBand.position.set(0, wy, -5.65);
      b311Group.add(wBand);
    });
    const b311Sign = core.makeBillboardSprite("PNU 311 · 공동연구기기동", { border: "#005bac", worldHeight: 2.0 });
    b311Sign.position.set(0, 18.6, -4.5);
    b311Group.add(b311Sign);
    track(b311Sign.material);
    if (b311Sign.userData.tex) track(b311Sign.userData.tex);
    b311Group.position.set(0, 0, TRACK_WORLD_LEN + 26);
    scene.add(b311Group);

    // Perimeter Voxel Trees behind bleachers (skipped in Low GFX)
    if (!isLowGfx) {
      const trunkGeo = track(new THREE.BoxGeometry(0.65, 2.8, 0.65));
      const canopyGeo = track(new THREE.BoxGeometry(2.9, 2.6, 2.9));
      const trunkMat = track(new THREE.MeshLambertMaterial({ color: 0x6b4f3a }));
      const canopyMatA = track(new THREE.MeshLambertMaterial({ color: 0x15803d }));
      const canopyMatB = track(new THREE.MeshLambertMaterial({ color: 0x0f766e }));
      [-1, 1].forEach((side) => {
        for (let ti = 0; ti < 8; ti++) {
          const tz = 6 + ti * 16.5;
          const tx = side * (halfTrackW + 12.2 + (ti % 2) * 2.1);
          const sc = 0.88 + (ti % 3) * 0.16;
          const trunk = new THREE.Mesh(trunkGeo, trunkMat);
          trunk.position.set(tx, 1.4 * sc, tz);
          trunk.scale.set(sc, sc, sc);
          scene.add(trunk);
          const canopy = new THREE.Mesh(canopyGeo, ti % 2 === 0 ? canopyMatA : canopyMatB);
          canopy.position.set(tx, 3.6 * sc, tz);
          canopy.scale.set(sc, sc, sc);
          scene.add(canopy);
        }
      });
    }

    [
      { id: "vending_machine", x: -(halfTrackW + 2.2), z: 6, rotY: Math.PI * 0.5 },
      { id: "park_bench", x: halfTrackW + 2.4, z: 18, rotY: -Math.PI * 0.5 },
      { id: "potted_plant", x: -(halfTrackW + 2.1), z: TRACK_WORLD_LEN - 2, rotY: 0 },
      { id: "nature_trophy", x: halfTrackW + 2.1, z: TRACK_WORLD_LEN + 1.2, rotY: 0 }
    ].forEach((spec) => {
      const p = reg.createProp(spec.id);
      if (p && p.group) {
        p.group.position.set(spec.x, 0, spec.z);
        p.group.rotation.y = spec.rotY;
        scene.add(p.group);
      }
    });

    // Shared starting-block geometry/materials + dynamic avatar container (zero WebGL churn on chip toggle)
    const blockRailGeo = track(new THREE.BoxGeometry(0.18, 0.08, 0.95));
    const blockPedalGeo = track(new THREE.BoxGeometry(0.38, 0.22, 0.16));
    const blockMetalMat = track(new THREE.MeshLambertMaterial({ color: 0xcbd5e1 }));
    const blockPadMat = track(new THREE.MeshLambertMaterial({ color: 0x0f2942 }));
    const startBlocksGroup = new THREE.Group();
    scene.add(startBlocksGroup);

    const avatarMap = new Map();
    const myStoredName = core.normKey(core.getStoredPlayerName());

    function clearAvatars() {
      avatarMap.forEach((entry) => {
        if (entry.tagSprite) {
          if (entry.tagSprite.parent) entry.tagSprite.parent.remove(entry.tagSprite);
          if (entry.tagSprite.userData && entry.tagSprite.userData.tex) entry.tagSprite.userData.tex.dispose();
          if (entry.tagSprite.material) entry.tagSprite.material.dispose();
        }
        avatarApi.disposeAvatar(entry.av, scene);
      });
      avatarMap.clear();
      while (startBlocksGroup.children.length > 0) {
        startBlocksGroup.remove(startBlocksGroup.children[0]);
      }
    }

    function rebuildAvatars(nextRunners) {
      clearAvatars();
      const list = Array.isArray(nextRunners) ? nextRunners : [];
      const count = list.length;
      const laneW = count > 0 ? Math.min(2.1, (trackW - 1.8) / Math.max(2, count)) : 2.0;
      if (scene3d) scene3d.laneW = laneW;
      list.forEach((r, idx) => {
        r.lane = idx;
        const isSelfMatch = Boolean(myStoredName && (core.normKey(r.nameKo) === myStoredName || core.normKey(r.nameEn) === myStoredName));
        const av = avatarApi.createAvatar({
          scene,
          shirtHex: r.color,
          label: "",
          name: r.nameKo,
          isPI: Boolean(r.isPI),
          faceUrl: r.faceUrl || "",
          memberPhoto: r.photo || "",
          preferCustomForSelf: isSelfMatch,
          withBoostFx: true,
          withTripFx: true,
          scale: 1.02
        });
        const tagSprite = core.makeBillboardSprite(r.isPI ? `★ ${r.nameKo}` : r.nameKo, {
          bg: "rgba(255, 255, 255, 0.96)",
          fg: "#0f172a",
          border: r.isPI ? "#b45309" : (r.color || "#005bac"),
          fontSize: 46,
          worldHeight: 0.92,
          alwaysOnTop: true
        });
        const tagBaseY = 2.38 + (idx % 3) * 0.44;
        tagSprite.position.set(0, tagBaseY, 0);
        av.root.add(tagSprite);
        const laneX = (idx - (count - 1) * 0.5) * laneW;
        av.root.position.set(laneX, 0, 0);
        avatarMap.set(r.id, { laneX, av, tagSprite, tagBaseY, fxAccum: 0, wasTripped: false });

        const rail = new THREE.Mesh(blockRailGeo, blockMetalMat);
        rail.position.set(laneX, 0.045, -0.55);
        startBlocksGroup.add(rail);
        const pedal = new THREE.Mesh(blockPedalGeo, blockPadMat);
        pedal.position.set(laneX, 0.12, -0.82);
        pedal.rotation.x = 0.32;
        startBlocksGroup.add(pedal);
      });
    }

    const camTarget = new THREE.Vector3(0, 1.0, 4);
    const camPosDesired = new THREE.Vector3();
    const camLookDesired = new THREE.Vector3();

    scene3d = {
      kit,
      renderer,
      scene,
      camera,
      fx,
      finishTape: gantry ? gantry.finishTape : null,
      updatables,
      avatarMap,
      clearAvatars,
      rebuildAvatars,
      laneW: 2.0,
      halfTrackW,
      camTarget,
      camPosDesired,
      camLookDesired,
      camInitialized: false,
      idleRafId: null,
      canvasVisible: true,
      visObserver: null
    };

    // Skip idle (setup/countdown/finished) rendering while the stadium is scrolled off-screen to save mobile GPU/battery
    if (typeof IntersectionObserver === "function") {
      const sceneRef = scene3d;
      sceneRef.visObserver = new IntersectionObserver((entries) => {
        const e = entries[entries.length - 1];
        if (e) sceneRef.canvasVisible = e.isIntersecting;
      });
      sceneRef.visObserver.observe(canvas);
    }

    rebuildAvatars(raceState.runners);
    updateRace3D(0.016);

    let idleLastTs = performance.now();
    function idleRenderLoop(ts) {
      if (!scene3d || !document.body.contains(canvas)) {
        disposeRace3D();
        return;
      }
      const nowTs = typeof ts === "number" ? ts : performance.now();
      // Real frame delta (clamped) so 120Hz displays don't run victory poses / confetti / camera lerp at 2x speed
      const idleDt = Math.min(0.05, Math.max(0.004, (nowTs - idleLastTs) / 1000));
      idleLastTs = nowTs;
      const isIdlePhase = raceState.phase === "setup" || raceState.phase === "countdown" || raceState.phase === "finished";
      if (isIdlePhase && (scene3d.canvasVisible || raceState.phase === "countdown")) {
        updateRace3D(idleDt);
      }
      scene3d.idleRafId = requestAnimationFrame(idleRenderLoop);
    }
    scene3d.idleRafId = requestAnimationFrame(idleRenderLoop);
  }

  function updateRace3D(dt) {
    if (!scene3d) return;
    const { renderer, scene, camera, fx, finishTape, updatables, avatarMap, halfTrackW, camTarget, camPosDesired, camLookDesired, kit } = scene3d;
    const avatarApi = window.YHIHAvatar;
    const runners = raceState.runners || [];
    const nowSec = performance.now() * 0.001;
    let leadZ = 0;
    let avgZ = 0;
    let minZ = TRACK_WORLD_LEN;

    runners.forEach((r) => {
      const entry = avatarMap.get(r.id);
      if (!entry) return;
      const worldZ = (Math.min(TRACK_LEN, r.x) / TRACK_LEN) * TRACK_WORLD_LEN;
      if (worldZ > leadZ) leadZ = worldZ;
      if (worldZ < minZ) minZ = worldZ;
      avgZ += worldZ;

      const { av, laneX } = entry;
      const zDisplay = r.state === "finished" ? TRACK_WORLD_LEN + 1.8 + (r.rank % 3) * 0.55 : worldZ;
      av.root.position.set(laneX, 0, zDisplay);

      let poseMode = "run";
      if (raceState.phase === "setup" || raceState.phase === "countdown") poseMode = "countdown";
      else if (r.state === "finished") poseMode = "victory";
      else if (r.state === "trip") poseMode = "trip";
      else if (r.state === "boost") poseMode = "boost";

      if (avatarApi) {
        avatarApi.updateAvatarPose(av, { mode: poseMode, phase: r.stridePhase, seed: r.lane }, dt, nowSec, fx);
      }

      if (poseMode === "boost") {
        entry.fxAccum += dt;
        if (entry.fxAccum >= 0.09) {
          entry.fxAccum = 0;
          fx.spawnBoostSpark(new THREE.Vector3(laneX, 0.55, zDisplay - 0.35), 0xd97706);
          fx.spawnBoostSpark(new THREE.Vector3(laneX, 0.42, zDisplay - 0.45), 0x005bac);
        }
      }
      if (poseMode === "trip" && !entry.wasTripped) {
        fx.spawnSmokePuff(new THREE.Vector3(laneX, 0.3, zDisplay), 0, 0.5, 0, 0.38, 0.7, 0.6);
      }
      entry.wasTripped = poseMode === "trip";
    });

    avgZ = runners.length > 0 ? avgZ / runners.length : 0;
    if (finishTape) finishTape.visible = raceState.finishOrder.length === 0;
    updatables.forEach((u) => {
      if (u && typeof u.update === "function") u.update(dt, nowSec);
    });
    fx.update(dt);
    if (kit && kit.cloudMesh) kit.cloudMesh.material.map.offset.x = (nowSec * 0.005) % 1;

    const canvasEl = renderer && renderer.domElement ? renderer.domElement : null;
    const canvasW = canvasEl ? (canvasEl.clientWidth || 800) : 800;
    const canvasH = canvasEl ? (canvasEl.clientHeight || 400) : 400;
    const isNarrowView = canvasW <= 560;

    if (raceState.phase === "setup") {
      // Sunlit panoramic starting-grid showcase sweep toward finish gantry & Building 311
      const sweepX = Math.sin(nowSec * 0.32) * (isNarrowView ? 5.2 : 8.5);
      camPosDesired.set(sweepX, isNarrowView ? 5.4 : 6.2 + Math.sin(nowSec * 0.24) * 0.5, isNarrowView ? -9.5 : -11.5);
      camLookDesired.set(0, 1.4, isNarrowView ? 12.0 : 18.0);
    } else if (raceState.phase === "countdown") {
      camPosDesired.set(halfTrackW + (isNarrowView ? 1.8 : 3.2), 4.2, isNarrowView ? 6.8 : 8.2);
      camLookDesired.set(0, 1.1, 0.5);
    } else {
      const packFocusZ = raceState.phase === "finished" ? TRACK_WORLD_LEN + 0.5 : leadZ * 0.68 + avgZ * 0.32;
      const isPhotoZone = raceState.phase === "running" && raceState.finishOrder.length === 0 && leadZ >= TRACK_WORLD_LEN * 0.9;
      if (raceState.camMode === "chase") {
        camPosDesired.set(0, 5.8 + Math.min(3.0, runners.length * 0.16), packFocusZ - (isNarrowView ? 10.2 : 12.2));
        camLookDesired.set(0, 1.1, Math.min(TRACK_WORLD_LEN + 6, packFocusZ + 9.5));
      } else if (raceState.camMode === "overview") {
        const spanMid = Math.max(12, Math.min(TRACK_WORLD_LEN - 8, (leadZ + minZ) * 0.5));
        camPosDesired.set(halfTrackW + (isNarrowView ? 14.5 : 17.5), 13.5 + Math.min(4.5, runners.length * 0.3), spanMid - 8);
        camLookDesired.set(0, 0.8, spanMid + 6);
      } else if (isPhotoZone) {
        camPosDesired.set(halfTrackW + (isNarrowView ? 3.8 : 5.8), 3.8, TRACK_WORLD_LEN + 5.2);
        camLookDesired.set(0, 1.1, TRACK_WORLD_LEN - 1.5);
      } else {
        camPosDesired.set(halfTrackW + (isNarrowView ? 3.4 : 6.8), isNarrowView ? 4.8 : 5.2 + Math.min(2.2, runners.length * 0.15), packFocusZ + (isNarrowView ? 8.8 : 11.0));
        camLookDesired.set(0, 1.0, packFocusZ - 1.4);
      }
    }

    if (!scene3d.camInitialized) {
      camera.position.copy(camPosDesired);
      camTarget.copy(camLookDesired);
      scene3d.camInitialized = true;
    } else {
      const camLerp = Math.min(1, dt * 4.2);
      camera.position.lerp(camPosDesired, camLerp);
      camTarget.lerp(camLookDesired, camLerp);
    }
    camera.lookAt(camTarget);

    // 2.5x fast-forward speed feel: FOV punch + light handheld shake (skipped for reduced-motion users)
    const ffActive = raceState.fastForward && raceState.phase === "running";
    const targetFov = ffActive ? 56 : 46;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 5);
      camera.updateProjectionMatrix();
    }
    const shakeAmt = ffActive && !prefersReducedMotion() ? 0.07 : 0;
    if (shakeAmt > 0) {
      if (!camShakeTmp) camShakeTmp = new THREE.Vector3();
      camShakeTmp.set((Math.random() - 0.5) * shakeAmt, (Math.random() - 0.5) * shakeAmt * 0.6, 0);
      camera.position.add(camShakeTmp);
    }
    const desiredTagPx = isNarrowView ? 27 : 22;
    const minTagH = isNarrowView ? 0.82 : 0.66;
    const maxTagH = isNarrowView ? 1.38 : 1.12;
    const tagAspect = 512 / 96;
    runners.forEach((r) => {
      const entry = avatarMap.get(r.id);
      if (!entry || !entry.tagSprite) return;
      const dist = camera.position.distanceTo(entry.av.root.position);
      const worldH = Math.min(maxTagH, Math.max(minTagH, (desiredTagPx / Math.max(220, canvasH)) * 0.849 * dist));
      entry.tagSprite.scale.set(worldH * tagAspect, worldH, 1);
      entry.tagSprite.position.y = entry.tagBaseY + (worldH - 0.78) * 0.48;
    });

    renderer.render(scene, camera);
    if (shakeAmt > 0) camera.position.sub(camShakeTmp);
  }

  // Mode 1: Pure KartRider-Style Voxel Circuit Kart Racing
  // Closed-loop 2-lap circuit, Drift + Mini-Turbo, Nitro Booster, ? Item Boxes (Nitro / Banana / Shield),
  // Lateral Curb & Kart Body-Check Bounce, AI Kart Rivals + /ws-race WebSocket Hibernation Relay
  let activeArcadeKit = null;
  function initArcadeRace3D() {
    disposeArcade3D();
    const canvas = document.getElementById("arcade-race-canvas");
    const core = window.YHIHCore;
    const avatarApi = window.YHIHAvatar;
    const reg = window.YHIHRegistry;
    if (!canvas || typeof THREE === "undefined" || !core || !avatarApi || !reg) return;

    const ROAD_W = 16.0;
    const HALF_W = ROAD_W * 0.5;
    const TOTAL_LAPS = 2;

    const kit = core.createSceneKit({
      canvas,
      mode: "outdoor",
      bgHex: 0x7cb9f8,
      fogNear: 68,
      fogFar: 250,
      fov: 62,
      shadows: false,
      celestialFaces: true
    });
    if (!kit) return;
    activeArcadeKit = kit;

    const { renderer, scene, camera, track } = kit;
    const fx = core.createFxSystem(scene, track);
    const sfx = core.createSfxEngine(() => Boolean(raceState.muted));
    const vb = core.createVoxelBuilder(scene, track);

    // 1) Closed-Loop KartRider Circuit Spline (160 pre-sampled arc-length segments)
    const SEG_COUNT = 160;
    const rawPts = [];
    for (let i = 0; i < SEG_COUNT; i++) {
      const th = (i / SEG_COUNT) * Math.PI * 2;
      const x = 54 * Math.sin(th) + 14 * Math.sin(2 * th) - 6 * Math.sin(3 * th);
      const z = 76 * (1 - Math.cos(th)) + 10 * Math.sin(2 * th);
      rawPts.push({ x, z });
    }
    const segArc = [0];
    let CIRCUIT_LEN = 0;
    for (let i = 0; i < SEG_COUNT; i++) {
      const a = rawPts[i];
      const b = rawPts[(i + 1) % SEG_COUNT];
      CIRCUIT_LEN += Math.hypot(b.x - a.x, b.z - a.z);
      segArc.push(CIRCUIT_LEN);
    }

    function sampleCircuit(sRaw) {
      let s = ((sRaw % CIRCUIT_LEN) + CIRCUIT_LEN) % CIRCUIT_LEN;
      let lo = 0;
      let hi = SEG_COUNT - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (segArc[mid] <= s) lo = mid;
        else hi = mid - 1;
      }
      const s0 = segArc[lo];
      const s1 = segArc[lo + 1];
      const t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
      const p0 = rawPts[lo];
      const p1 = rawPts[(lo + 1) % SEG_COUNT];
      const pPrev = rawPts[(lo - 1 + SEG_COUNT) % SEG_COUNT];
      const pNext = rawPts[(lo + 2) % SEG_COUNT];
      const x = p0.x + (p1.x - p0.x) * t;
      const z = p0.z + (p1.z - p0.z) * t;
      const t0x = p1.x - pPrev.x;
      const t0z = p1.z - pPrev.z;
      const t1x = pNext.x - p0.x;
      const t1z = pNext.z - p0.z;
      let tx = t0x + (t1x - t0x) * t;
      let tz = t0z + (t1z - t0z) * t;
      const tLen = Math.hypot(tx, tz) || 1;
      tx /= tLen;
      tz /= tLen;
      // Right-hand perpendicular vector on XZ plane (heading along +tangent)
      const rx = -tz;
      const rz = tx;
      return { x, z, tx, tz, rx, rz, heading: Math.atan2(tx, tz) };
    }

    // Exterior green voxel grass plane
    vb.addFloorPlane(0, -0.08, 76, 320, 320, "grass", { repU: 120, repV: 120 });

    // Build Lightweight Ribbon Meshes (Road + Red/White Curbs — only 3 draw calls total!)
    function buildCircuitRibbon(innerOff, outerOff, y, mat, uvScale) {
      const positions = [];
      const uvs = [];
      const indices = [];
      for (let i = 0; i <= SEG_COUNT; i++) {
        const s = (i / SEG_COUNT) * CIRCUIT_LEN;
        const fr = sampleCircuit(s);
        positions.push(fr.x + fr.rx * innerOff, y, fr.z + fr.rz * innerOff);
        positions.push(fr.x + fr.rx * outerOff, y, fr.z + fr.rz * outerOff);
        const v = (s * (uvScale || 0.25));
        uvs.push(0, v, 1, v);
        if (i < SEG_COUNT) {
          const base = i * 2;
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }
      const geo = track(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      scene.add(mesh);
      return mesh;
    }

    // Photorealistic PBR Asphalt Road + FIA Concrete Curbs + Galvanized W-Beam Steel Guardrails!
    const roadMat = core.createPbrMaterial
      ? core.createPbrMaterial("asphalt", { track, unique: true })
      : track(new THREE.MeshStandardMaterial({ color: 0x2b3441, roughness: 0.82 }));
    const curbMat = core.createPbrMaterial
      ? core.createPbrMaterial("curb_stripe", { track, unique: true })
      : track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 }));
    buildCircuitRibbon(-HALF_W, HALF_W, 0.01, roadMat, 0.16);
    buildCircuitRibbon(-HALF_W - 1.15, -HALF_W, 0.06, curbMat, 0.35);
    buildCircuitRibbon(HALF_W, HALF_W + 1.15, 0.06, curbMat, 0.35);

    // 3D Galvanized Corrugated Steel Guardrail Walls on BOTH sides of the circuit
    const guardrailMat = core.createPbrMaterial
      ? core.createPbrMaterial("guardrail", { side: THREE.DoubleSide, track, unique: true })
      : track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.32, metalness: 0.75, side: THREE.DoubleSide }));
    function buildGuardrailWall(latOffset) {
      const positions = [];
      const uvs = [];
      const indices = [];
      const wallH = 1.05;
      for (let i = 0; i <= SEG_COUNT; i++) {
        const s = (i / SEG_COUNT) * CIRCUIT_LEN;
        const fr = sampleCircuit(s);
        const gx = fr.x + fr.rx * latOffset;
        const gz = fr.z + fr.rz * latOffset;
        positions.push(gx, 0.06, gz);
        positions.push(gx, 0.06 + wallH, gz);
        const u = s * 0.22;
        uvs.push(u, 0, u, 1);
        if (i < SEG_COUNT) {
          const base = i * 2;
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }
      const geo = track(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, guardrailMat);
      scene.add(mesh);
      return mesh;
    }
    buildGuardrailWall(-(HALF_W + 0.55));
    buildGuardrailWall(HALF_W + 0.55);

    // Closest-point projection on the closed circuit (O(1) local window search + full fallback)
    function projectOntoCircuit(wx, wz, hintSeg) {
      let bestIdx = 0;
      let bestDistSq = Infinity;
      if (hintSeg != null) {
        for (let off = -14; off <= 14; off++) {
          const idx = (hintSeg + off + SEG_COUNT) % SEG_COUNT;
          const p = rawPts[idx];
          const dx = wx - p.x;
          const dz = wz - p.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestIdx = idx;
          }
        }
      }
      if (bestDistSq > 900 || hintSeg == null) {
        for (let idx = 0; idx < SEG_COUNT; idx++) {
          const p = rawPts[idx];
          const dx = wx - p.x;
          const dz = wz - p.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestIdx = idx;
          }
        }
      }
      // Refine continuous s along [bestIdx - 1 .. bestIdx + 1]
      const prevIdx = (bestIdx - 1 + SEG_COUNT) % SEG_COUNT;
      const nextIdx = (bestIdx + 1) % SEG_COUNT;
      const p0 = rawPts[bestIdx];
      const pPrev = rawPts[prevIdx];
      const pNext = rawPts[nextIdx];
      const segNextX = pNext.x - p0.x;
      const segNextZ = pNext.z - p0.z;
      const segNextLen = Math.hypot(segNextX, segNextZ) || 1;
      const projNext = ((wx - p0.x) * segNextX + (wz - p0.z) * segNextZ) / segNextLen;
      let sExact;
      if (projNext >= 0) {
        sExact = segArc[bestIdx] + Math.min(segNextLen, projNext);
      } else {
        const segPrevX = p0.x - pPrev.x;
        const segPrevZ = p0.z - pPrev.z;
        const segPrevLen = Math.hypot(segPrevX, segPrevZ) || 1;
        const projPrev = ((wx - pPrev.x) * segPrevX + (wz - pPrev.z) * segPrevZ) / segPrevLen;
        sExact = segArc[prevIdx] + Math.max(0, Math.min(segPrevLen, projPrev));
      }
      const fr = sampleCircuit(sExact);
      const relX = wx - fr.x;
      const relZ = wz - fr.z;
      const d = relX * fr.rx + relZ * fr.rz;
      return { segIdx: bestIdx, s: ((sExact % CIRCUIT_LEN) + CIRCUIT_LEN) % CIRCUIT_LEN, d, fr };
    }

    // Start/Finish Checkered Line & Gantry at s = 0
    const startFrame = sampleCircuit(0);
    const checkTex = track(
      core.makeCanvasTex(256, 32, (fctx, w, h) => {
        const sq = 16;
        for (let cx = 0; cx < w; cx += sq) {
          for (let cy = 0; cy < h; cy += sq) {
            fctx.fillStyle = ((cx / sq + cy / sq) % 2 === 0) ? "#f1f5f9" : "#0f172a";
            fctx.fillRect(cx, cy, sq, sq);
          }
        }
      })
    );
    const startCheckLine = new THREE.Mesh(
      track(new THREE.PlaneGeometry(ROAD_W - 0.8, 1.8)),
      track(new THREE.MeshStandardMaterial({ map: checkTex, roughness: 0.62, metalness: 0.04 }))
    );
    startCheckLine.rotation.x = -Math.PI * 0.5;
    startCheckLine.rotation.z = -startFrame.heading;
    startCheckLine.position.set(startFrame.x, 0.032, startFrame.z);
    scene.add(startCheckLine);

    const updatables = [];
    const gantry = reg.createObject("stadium_gantry", { trackWidth: ROAD_W, title: "DI LAB KART GRAND PRIX" });
    if (gantry) {
      gantry.group.position.set(startFrame.x, 0, startFrame.z);
      gantry.group.rotation.y = startFrame.heading;
      scene.add(gantry.group);
      updatables.push(gantry);
    }

    // Shared YHIH Props around Start Paddock
    [
      { id: "vending_machine", d: -(HALF_W + 3.0), s: 6 },
      { id: "park_bench", d: HALF_W + 3.2, s: 10 },
      { id: "nature_trophy", d: HALF_W + 2.8, s: 2 },
      { id: "potted_plant", d: -(HALF_W + 2.5), s: -4 }
    ].forEach((sp) => {
      const f = sampleCircuit(sp.s);
      const p = reg.createProp(sp.id);
      if (p && p.group) {
        p.group.position.set(f.x + f.rx * sp.d, 0, f.z + f.rz * sp.d);
        p.group.rotation.y = f.heading;
        scene.add(p.group);
      }
    });

    // 2) Animated Chevron Boost Pads, Corner Warning Boards, 311 Campus Landmark & Rotating '?' Item Cubes
    const boostPads = [];
    const padTex = track(
      core.makeCanvasTex(64, 128, (ctx, w, h) => {
        ctx.fillStyle = "#0f5c57";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 7;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let y = 24; y < h + 24; y += 42) {
          ctx.beginPath();
          ctx.moveTo(12, y + 14);
          ctx.lineTo(w * 0.5, y - 6);
          ctx.lineTo(w - 12, y + 14);
          ctx.stroke();
        }
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(2, 0); ctx.lineTo(2, h);
        ctx.moveTo(w - 2, 0); ctx.lineTo(w - 2, h);
        ctx.stroke();
      })
    );
    padTex.wrapS = THREE.RepeatWrapping;
    padTex.wrapT = THREE.RepeatWrapping;
    const padMat = track(new THREE.MeshStandardMaterial({ map: padTex, emissive: 0x0f5c57, emissiveIntensity: 0.35, roughness: 0.35 }));
    const padGeo = track(new THREE.BoxGeometry(2.8, 0.08, 4.4));
    [0.12, 0.30, 0.50, 0.72, 0.88].forEach((ratio, idx) => {
      const s = ratio * CIRCUIT_LEN;
      const d = ((idx % 3) - 1) * 3.2;
      const f = sampleCircuit(s);
      const mesh = new THREE.Mesh(padGeo, padMat);
      mesh.position.set(f.x + f.rx * d, 0.05, f.z + f.rz * d);
      mesh.rotation.y = f.heading + Math.PI;
      scene.add(mesh);
      boostPads.push({ s, d, hw: 1.65, hl: 2.5 });
    });

    // Corner Warning Chevron Signs (outside sharp curves so turns are readable from afar)
    const chevTex = track(
      core.makeCanvasTex(128, 64, (ctx, w, h) => {
        ctx.fillStyle = "#005bac";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#ffffff";
        for (let x = 14; x < w; x += 40) {
          ctx.beginPath();
          ctx.moveTo(x, 10);
          ctx.lineTo(x + 18, 10);
          ctx.lineTo(x + 32, h * 0.5);
          ctx.lineTo(x + 18, h - 10);
          ctx.lineTo(x, h - 10);
          ctx.lineTo(x + 14, h * 0.5);
          ctx.closePath();
          ctx.fill();
        }
      })
    );
    const chevMat = track(new THREE.MeshStandardMaterial({ map: chevTex, roughness: 0.48 }));
    const chevPostMat = track(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.4 }));
    const chevBoardGeo = track(new THREE.BoxGeometry(2.6, 1.05, 0.14));
    const chevPostGeo = track(new THREE.BoxGeometry(0.14, 1.5, 0.14));
    for (let i = 0; i < SEG_COUNT; i += 6) {
      const f0 = sampleCircuit((i / SEG_COUNT) * CIRCUIT_LEN);
      const f1 = sampleCircuit((((i + 4) % SEG_COUNT) / SEG_COUNT) * CIRCUIT_LEN);
      const dH = Math.atan2(Math.sin(f1.heading - f0.heading), Math.cos(f1.heading - f0.heading));
      if (Math.abs(dH) < 0.19) continue;
      const outSign = dH > 0 ? 1 : -1;
      const lat = outSign * (HALF_W + 2.35);
      const grp = new THREE.Group();
      const board = new THREE.Mesh(chevBoardGeo, chevMat);
      board.position.y = 1.65;
      if (outSign > 0) board.rotation.z = Math.PI;
      const postL = new THREE.Mesh(chevPostGeo, chevPostMat);
      postL.position.set(-0.85, 0.75, 0);
      const postR = new THREE.Mesh(chevPostGeo, chevPostMat);
      postR.position.set(0.85, 0.75, 0);
      grp.add(board, postL, postR);
      grp.position.set(f0.x + f0.rx * lat, 0, f0.z + f0.rz * lat);
      grp.rotation.y = f0.heading + Math.PI;
      scene.add(grp);
    }

    // Start/Finish Grandstands & 311 Building Infield Landmark
    const standBaseMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 }));
    const standRoofMat = track(new THREE.MeshStandardMaterial({ color: 0x0f2942, roughness: 0.55 }));
    const standAccentMat = track(new THREE.MeshStandardMaterial({ color: 0x005bac, roughness: 0.5 }));
    const standGeoBase = track(new THREE.BoxGeometry(4.2, 2.6, 18.0));
    const standGeoStep = track(new THREE.BoxGeometry(2.6, 1.4, 17.6));
    const standGeoRoof = track(new THREE.BoxGeometry(4.8, 0.35, 18.6));
    const standGeoBanner = track(new THREE.BoxGeometry(0.18, 0.9, 17.6));
    const grandstandCenters = [];
    [-1, 1].forEach((side) => {
      const f = sampleCircuit(10);
      const grp = new THREE.Group();
      const base = new THREE.Mesh(standGeoBase, standBaseMat);
      base.position.set(0, 1.3, 0);
      const step = new THREE.Mesh(standGeoStep, standAccentMat);
      step.position.set(side * 1.1, 0.7, 0);
      const roof = new THREE.Mesh(standGeoRoof, standRoofMat);
      roof.position.set(side * 0.2, 4.4, 0);
      const banner = new THREE.Mesh(standGeoBanner, standAccentMat);
      banner.position.set(side * 2.35, 4.1, 0);
      grp.add(base, step, roof, banner);
      const lat = side * (HALF_W + 7.2);
      const gx = f.x + f.rx * lat;
      const gz = f.z + f.rz * lat;
      grp.position.set(gx, 0, gz);
      grp.rotation.y = f.heading;
      scene.add(grp);
      grandstandCenters.push({ x: gx, z: gz });
    });

    // Stylized Building 311 Infield Campus Landmark
    const b311Tex = track(
      core.makeCanvasTex(256, 128, (ctx, w, h) => {
        ctx.fillStyle = "#e8edf3";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#1e3a5f";
        for (let row = 0; row < 4; row++) {
          for (let col = 0; col < 8; col++) {
            ctx.fillRect(12 + col * 30, 16 + row * 26, 20, 16);
          }
        }
        ctx.fillStyle = "#005bac";
        ctx.fillRect(0, 0, w, 10);
      })
    );
    const b311SignTex = track(
      core.makeCanvasTex(256, 64, (ctx, w, h) => {
        ctx.fillStyle = "#0f2942";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 28px 'Plus Jakarta Sans', 'Inter', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("311 · DI LAB", w * 0.5, h * 0.52);
      })
    );
    const b311Mat = track(new THREE.MeshStandardMaterial({ map: b311Tex, roughness: 0.65 }));
    const b311RoofMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 }));
    const b311SignMat = track(new THREE.MeshStandardMaterial({ map: b311SignTex, roughness: 0.4 }));
    const b311Group = new THREE.Group();
    const b311Body = new THREE.Mesh(track(new THREE.BoxGeometry(28, 15, 16)), b311Mat);
    b311Body.position.y = 7.5;
    const b311Cap = new THREE.Mesh(track(new THREE.BoxGeometry(29, 0.8, 17)), b311RoofMat);
    b311Cap.position.y = 15.4;
    const b311Sign = new THREE.Mesh(track(new THREE.BoxGeometry(12, 2.8, 0.6)), b311SignMat);
    b311Sign.position.set(0, 17.2, -7.8);
    const b311SignBack = new THREE.Mesh(track(new THREE.BoxGeometry(12, 2.8, 0.6)), b311SignMat);
    b311SignBack.position.set(0, 17.2, 7.8);
    b311SignBack.rotation.y = Math.PI;
    b311Group.add(b311Body, b311Cap, b311Sign, b311SignBack);
    b311Group.position.set(2, 0, 74);
    scene.add(b311Group);

    // Stylized Low-Poly Campus Trees (safely outside circuit perimeter; skipped in Low GFX mode)
    const isLowGfx = core.getGraphicsQuality && core.getGraphicsQuality() === "low";
    if (!isLowGfx) {
      const trunkGeo = track(new THREE.CylinderGeometry(0.28, 0.38, 2.4, 6));
      const foliageGeo = track(new THREE.DodecahedronGeometry(1.75, 0));
      const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.9 }));
      const foliageMatA = track(new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.85 }));
      const foliageMatB = track(new THREE.MeshStandardMaterial({ color: 0x40916c, roughness: 0.85 }));
      const minClearSq = (HALF_W + 6.5) * (HALF_W + 6.5);
      for (let t = 0; t < 36; t++) {
        const ratio = (t + 0.35) / 36;
        const f = sampleCircuit(ratio * CIRCUIT_LEN);
        const side = t % 2 === 0 ? 1 : -1;
        const distOut = HALF_W + 9.5 + (t % 3) * 4.5;
        const tx = f.x + f.rx * side * distOut;
        const tz = f.z + f.rz * side * distOut;
        let clear = true;
        for (let k = 0; k < SEG_COUNT; k += 2) {
          const dx = tx - rawPts[k].x;
          const dz = tz - rawPts[k].z;
          if (dx * dx + dz * dz < minClearSq) { clear = false; break; }
        }
        const nearStand = grandstandCenters.some((gs) => Math.hypot(tx - gs.x, tz - gs.z) < 13.5);
        if (!clear || nearStand || (Math.abs(tx - 2) < 18 && Math.abs(tz - 74) < 12)) continue;
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 1.2;
        const crown = new THREE.Mesh(foliageGeo, t % 3 === 0 ? foliageMatB : foliageMatA);
        crown.position.y = 3.2;
        const sc = 0.85 + (t % 4) * 0.14;
        tree.scale.set(sc, sc, sc);
        tree.position.set(tx, 0, tz);
        tree.add(trunk, crown);
        scene.add(tree);
      }
    }

    const qTex = track(
      core.makeCanvasTex(64, 64, (ctx, w, h) => {
        ctx.fillStyle = "#f59e0b";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, w - 6, h - 6);
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 42px 'JetBrains Mono', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("?", w * 0.5, h * 0.54);
      })
    );
    const qMat = track(new THREE.MeshStandardMaterial({ map: qTex, emissive: 0xd97706, emissiveIntensity: 0.35, roughness: 0.25 }));
    const itemBoxes = [];
    [0.20, 0.42, 0.62, 0.80].forEach((ratio) => {
      const s = ratio * CIRCUIT_LEN;
      const f = sampleCircuit(s);
      [-3.4, 0, 3.4].forEach((d) => {
        const cube = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 1.15, 1.15)), qMat);
        cube.position.set(f.x + f.rx * d, 1.05, f.z + f.rz * d);
        scene.add(cube);
        itemBoxes.push({ s, d, mesh: cube, cooldown: 0 });
      });
    });

    // Dynamic Dropped Banana Hazards (single shared geometry to prevent GPU leaks)
    const bananas = [];
    const bananaGeo = track(new THREE.ConeGeometry(0.42, 0.55, 6));
    const bananaMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.25 }));
    function dropBananaAt(sPos, dPos) {
      const normS = ((sPos % CIRCUIT_LEN) + CIRCUIT_LEN) % CIRCUIT_LEN;
      const clampedD = Math.max(-(HALF_W - 1.0), Math.min(HALF_W - 1.0, Number(dPos) || 0));
      const f = sampleCircuit(normS);
      const mesh = new THREE.Mesh(bananaGeo, bananaMat);
      mesh.position.set(f.x + f.rx * clampedD, 0.28, f.z + f.rz * clampedD);
      scene.add(mesh);
      bananas.push({ s: normS, d: clampedD, mesh, life: 16 });
      if (bananas.length > 18) {
        const old = bananas.shift();
        scene.remove(old.mesh);
      }
    }

    // 3) Player Kart + Energy Shield Dome (all vehicles share identical balanced racing stats!)
    let selectedVeh = VALID_ARCADE_VEHS.has(raceState.arcadeVehicle) ? raceState.arcadeVehicle : "kart";
    const baseTopSpeed = 28.0;

    let playerName = resolveInitialArcadeName(core);
    let userEditedName = false;
    try {
      const savedCustom = window.localStorage.getItem(ARCADE_NICK_KEY) || "";
      if (!isPlaceholderName(savedCustom)) userEditedName = true;
    } catch (_) {}
    const playerAv = avatarApi.createAvatar({
      scene,
      shirtHex: "#0284c7",
      label: playerName,
      name: playerName,
      preferCustomForSelf: true,
      vehicle: selectedVeh,
      withBoostFx: true,
      withTripFx: true,
      scale: 1.0
    });
    const shieldDome = new THREE.Mesh(
      track(new THREE.SphereGeometry(1.45, 16, 12)),
      track(new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, wireframe: true }))
    );
    shieldDome.position.y = 0.85;
    shieldDome.visible = false;
    playerAv.root.add(shieldDome);

    const pState = {
      s: 0, d: 0, segIdx: 0, lap: 1, checkpoint: 0,
      vx: 0, vz: 0, speed: 0,
      driftDir: 0, driftTime: 0, driftAngle: 0,
      boostGauge: 45, boostTimer: 0, miniTurboTimer: 0,
      shieldTimer: 0, spinTimer: 0, bumpCd: 0,
      heldItem: "", // "" | "nitro" | "banana" | "shield"
      wrongWay: false,
      finished: false, finishSec: 0, fxAccum: 0,
      wx: startFrame.x, wz: startFrame.z, heading: startFrame.heading
    };

    // 4) 5 AI Kart Rivals (fair 2-row starting grid right alongside the player!)
    const aiVehChoices = ["kart", "scooter", "toilet", "rocket_chair", "kart"];
    const aiGridSlots = [
      { sOff: 0, d: -4.2 },
      { sOff: 0, d: 4.2 },
      { sOff: -2.6, d: -4.2 },
      { sOff: -2.6, d: 0 },
      { sOff: -2.6, d: 4.2 }
    ];
    function boostArcadeNameplate(av) {
      if (!av || !av.nameSprite) return;
      const mul = window.innerWidth <= 720 ? 2.1 : 1.55;
      av.nameSprite.scale.multiplyScalar(mul);
      av.nameSprite.position.y += 0.22 * (mul - 1);
      if (av.nameSprite.material) av.nameSprite.material.depthTest = false;
      av.nameSprite.renderOrder = 10;
    }

    const aiPool = raceState.roster.slice(0, 5);
    const aiRacers = aiPool.map((m, idx) => {
      const av = avatarApi.createAvatar({
        scene,
        shirtHex: m.color,
        label: m.nameKo,
        name: m.nameKo,
        isPI: Boolean(m.isPI),
        faceUrl: m.faceUrl || "",
        memberPhoto: m.photo || "",
        vehicle: aiVehChoices[idx % aiVehChoices.length],
        withBoostFx: true,
        withTripFx: true,
        scale: 1.0
      });
      boostArcadeNameplate(av);
      const slot = aiGridSlots[idx] || { sOff: -2.6 - idx * 1.4, d: ((idx - 2) * 2.4) || 3.4 };
      const d0 = slot.d;
      const s0 = ((slot.sOff % CIRCUIT_LEN) + CIRCUIT_LEN) % CIRCUIT_LEN;
      return {
        name: m.nameKo, av, s: s0, totalDist: slot.sOff, lap: 1,
        d: d0, targetD: d0, vd: 0,
        baseSpeed: 25.8 + (idx % 3) * 0.9, speed: 0,
        boostTimer: 0, spinTimer: 0, bumpCd: 0, finished: false, finishSec: 0,
        wx: 0, wz: 0, active: true
      };
    });

    // Real-Time WebSocket Hibernation Multiplayer Waiting Room (/ws-race)
    const VEH_LABELS = {
      kart: "DI연습카트",
      scooter: "전동 킥보드",
      toilet: "똥이 들어있는 변기",
      rocket_chair: "로켓 연구실 바퀴의자"
    };
    const remoteRacers = new Map();
    let activeRaceCids = new Set();
    let raceWs = null;
    const localCid = `rc_${Math.random().toString(36).slice(2, 10)}`;
    let wsSendAccum = 0;
    let localReady = false;
    let lobbyPlayers = [];
    let manualOffline = false;
    let currentRoomCode = String(raceState.arcadeRoomCode || "lab1").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "lab1";
    let rematchTimer = null;
    let lapBannerTimer = null;
    let calloutTimer = null;
    let rocketArmed = false;
    let prevLiveRank = 0;
    let lastOvertakeSec = -10;
    const BEST_TIME_KEY = "dilab_gp311_best_sec";
    function readBestSec() {
      try {
        const v = Number(window.localStorage.getItem(BEST_TIME_KEY));
        return Number.isFinite(v) && v > 5 ? v : 0;
      } catch (_) {
        return 0;
      }
    }
    function saveBestSec(sec) {
      try {
        window.localStorage.setItem(BEST_TIME_KEY, sec.toFixed(2));
      } catch (_) {}
    }
    let personalBestSec = readBestSec();

    let running = false;
    let disposed = false;
    let physicsAccum = 0;
    let countdown = 0;
    let countdownEndPerf = 0;
    let lastCountdownBeep = 0;
    let goBannerTimer = 0;
    let elapsed = 0;
    let playerTotalDist = 0;
    let serverOffsetFromPerf = null;
    const remoteTarget = new THREE.Vector3();
    let bestPingRttMs = Infinity;
    let pingIntervalId = null;
    const pingTimeouts = [];

    const hudSpeedEl = document.getElementById("arcade-hud-speed");
    const hudBoostEl = document.getElementById("arcade-hud-boost");
    const hudRankEl = document.getElementById("arcade-hud-rank");
    const hudLapEl = document.getElementById("arcade-hud-lap");
    const hudTimerEl = document.getElementById("arcade-hud-timer");
    const hudOnlineEl = document.getElementById("arcade-hud-online");
    const hudItemBtn = document.getElementById("arcade-item-btn");
    const overlayEl = document.getElementById("arcade-overlay-msg");
    const calloutEl = document.getElementById("arcade-callout");
    const drawerRestartBtn = document.getElementById("arcade-drawer-restart-btn");
    function showRaceCallout(msg, tone) {
      if (!calloutEl || !msg) return;
      calloutEl.textContent = msg;
      calloutEl.className = `race-callout-pill show ${tone || ""}`.trim();
      if (calloutTimer) clearTimeout(calloutTimer);
      calloutTimer = setTimeout(() => {
        calloutTimer = null;
        if (calloutEl) calloutEl.classList.remove("show");
      }, 1450);
    }
    const miniCv = document.getElementById("arcade-minimap");
    const miniCtx = miniCv ? miniCv.getContext("2d") : null;
    const lobbyCardEl = document.getElementById("arcade-lobby-card");
    const lobbyTitleEl = document.getElementById("arcade-lobby-title");
    const lobbySubEl = document.getElementById("arcade-lobby-sub");
    const lobbyListEl = document.getElementById("arcade-lobby-list");
    const lobbyReadyBtn = document.getElementById("arcade-ready-btn");
    const lobbyForceStartBtn = document.getElementById("arcade-force-start-btn");
    const lobbyOfflineBtn = document.getElementById("arcade-lobby-offline-btn");
    const startBtn = document.getElementById("arcade-start-btn");
    const wsBtn = document.getElementById("arcade-ws-join-btn");
    const roomInp = document.getElementById("arcade-room-input");

    function isRoomOnline() {
      return Boolean(raceWs && raceWs.readyState === WebSocket.OPEN);
    }

    function renderLobbyUI() {
      const online = isRoomOnline();
      const connecting = Boolean(raceWs && raceWs.readyState === WebSocket.CONNECTING);
      const inActiveRace = running && !pState.finished;

      if (lobbyCardEl) {
        const shouldShow = !manualOffline && !inActiveRace && (online || connecting);
        lobbyCardEl.classList.toggle("open", shouldShow);
      }
      if (lobbyTitleEl) {
        lobbyTitleEl.textContent = `대기룸 · ${currentRoomCode}`;
      }

      const list = lobbyPlayers.length > 0
        ? lobbyPlayers
        : [{ cid: localCid, name: playerName, color: "#0284c7", vehicle: selectedVeh, ready: localReady, state: "lobby", finishMs: 0 }];
      const total = list.length;
      const readyCount = list.filter((p) => Boolean(p.ready)).length;
      const othersRacing = list.some((p) => p && p.cid !== localCid && p.state === "racing");
      const lobbyIsOpen = Boolean(lobbyCardEl && lobbyCardEl.classList.contains("open"));

      if (hudOnlineEl) {
        hudOnlineEl.classList.toggle("is-offline", !online);
        if (online) {
          hudOnlineEl.textContent = `● ${total}명`;
        } else if (connecting) {
          hudOnlineEl.textContent = "연결 중";
        } else {
          hudOnlineEl.textContent = "AI 연습";
        }
      }
      if (lobbySubEl) {
        if (!online) {
          lobbySubEl.textContent = "실시간 대기룸 연결 중...";
        } else if (othersRacing && !inActiveRace) {
          lobbySubEl.textContent = "다른 플레이어 주행 중 · 끝나면 출발하거나 혼자 연습을 누르세요.";
        } else if (total <= 1) {
          lobbySubEl.textContent = "1명 접속 중 · 준비 완료 시 AI 카트와 바로 출발합니다.";
        } else {
          lobbySubEl.textContent = `전원 준비 시 자동 출발 (${readyCount} / ${total}명 준비)`;
        }
      }

      if (lobbyListEl) {
        lobbyListEl.innerHTML = list
          .map((p) => {
            const isMe = p.cid === localCid;
            const rawDisplayName = isMe ? playerName : p.name;
            const displayName = isPlaceholderName(rawDisplayName) ? "레이서" : rawDisplayName;
            const vehTxt = VEH_LABELS[p.vehicle] || "카트";
            let badgeHtml = `<span class="race-lobby-badge wait">대기</span>`;
            if (p.ready) {
              badgeHtml = `<span class="race-lobby-badge ready">준비 완료</span>`;
            } else if (p.state === "racing") {
              badgeHtml = `<span class="race-lobby-badge racing">주행 중</span>`;
            } else if (p.state === "finished" && p.finishMs > 0) {
              badgeHtml = `<span class="race-lobby-badge done mono">${(p.finishMs / 1000).toFixed(2)}s</span>`;
            }
            return `
              <div class="race-lobby-row ${isMe ? "is-me" : ""}">
                <div class="race-lobby-player">
                  <span class="race-lobby-dot" style="background:${esc(p.color || "#38bdf8")};"></span>
                  <span class="race-lobby-name">${esc(displayName)}${isMe ? " (나)" : ""}</span>
                  <span class="race-lobby-veh">${esc(vehTxt)}</span>
                </div>
                ${badgeHtml}
              </div>
            `;
          })
          .join("");
      }

      if (lobbyReadyBtn) {
        lobbyReadyBtn.disabled = !online || othersRacing;
        lobbyReadyBtn.classList.toggle("is-ready", localReady);
        lobbyReadyBtn.textContent = !online
          ? "연결 중..."
          : othersRacing
          ? "현재 레이스 종료 대기 중"
          : localReady
          ? "준비 취소 (대기 중)"
          : "준비 완료 (READY)";
      }
      if (lobbyForceStartBtn) {
        const showForce = online && !othersRacing && total >= 2 && localReady && readyCount < total;
        lobbyForceStartBtn.style.display = showForce ? "inline-flex" : "none";
        lobbyForceStartBtn.textContent = readyCount > 1
          ? `준비된 ${readyCount}명만 바로 출발`
          : "대기 무시하고 혼자 출발 (AI)";
      }

      if (startBtn) {
        if (lobbyIsOpen || inActiveRace) {
          startBtn.style.display = "none";
        } else if (online) {
          startBtn.disabled = othersRacing;
          startBtn.style.display = "inline-flex";
          startBtn.textContent = othersRacing
            ? "레이스 진행 중..."
            : localReady ? "준비 취소" : "준비 완료 (READY)";
          startBtn.classList.toggle("is-secondary", localReady || othersRacing);
        } else if (connecting) {
          startBtn.disabled = true;
          startBtn.style.display = "inline-flex";
          startBtn.textContent = "대기룸 연결 중...";
          startBtn.classList.add("is-secondary");
        } else {
          startBtn.disabled = false;
          startBtn.style.display = "inline-flex";
          startBtn.textContent = pState.finished ? "다시 달리기 (AI)" : "혼자 바로 출발 (AI)";
          startBtn.classList.remove("is-secondary");
        }
      }
    }

    function setLocalVehicle(nextId) {
      const cleanId = VALID_ARCADE_VEHS.has(nextId) ? nextId : "kart";
      selectedVeh = cleanId;
      raceState.arcadeVehicle = cleanId;
      saveArcadeVehicle(cleanId);
      playerAv.setVehicle(cleanId);
      // Immediately reflect vehicle change in local lobby snapshot so UI never flickers
      for (let i = 0; i < lobbyPlayers.length; i++) {
        if (lobbyPlayers[i] && lobbyPlayers[i].cid === localCid) {
          lobbyPlayers[i] = Object.assign({}, lobbyPlayers[i], { vehicle: cleanId });
        }
      }
      if (isRoomOnline()) {
        try {
          raceWs.send(JSON.stringify({ action: "race_vehicle", vehicle: cleanId }));
        } catch (_) {}
      }
      renderLobbyUI();
    }
    activeArcadeSetVehicle = setLocalVehicle;

    function applyLocalPlayerName(nextRawName, saveAsCustom) {
      const clean = String(nextRawName || "").trim().slice(0, 24);
      if (isPlaceholderName(clean)) return;
      playerName = clean;
      if (saveAsCustom) {
        userEditedName = true;
        try { window.localStorage.setItem(ARCADE_NICK_KEY, clean); } catch (_) {}
      }
      try { window.localStorage.setItem("yhih_player_name_v1", clean); } catch (_) {}
      if (playerAv && typeof playerAv.setLabel === "function") {
        playerAv.setLabel(clean);
      }
      const resolvedFace = core.getCustomFaceUv() || core.lookupFaceUvByName(clean) || "";
      if (playerAv && typeof playerAv.setFaceUv === "function") {
        playerAv.setFaceUv(resolvedFace, clean);
      }
      const nameInp = document.getElementById("arcade-lobby-name-input");
      if (nameInp && document.activeElement !== nameInp) nameInp.value = clean;
      for (let i = 0; i < lobbyPlayers.length; i++) {
        if (lobbyPlayers[i] && lobbyPlayers[i].cid === localCid) {
          lobbyPlayers[i] = Object.assign({}, lobbyPlayers[i], { name: clean });
        }
      }
      if (isRoomOnline()) {
        try {
          raceWs.send(JSON.stringify({
            action: "race_profile",
            name: clean,
            faceUv: core.getCustomFaceUv() || core.lookupFaceUvByName(clean) || "",
            vehicle: selectedVeh
          }));
        } catch (_) {}
      }
      renderLobbyUI();
    }

    // Auto-resolve real name from active GitHub member login or Google visitor session
    (async function resolveAuthenticatedArcadeName() {
      if (userEditedName || !isPlaceholderName(core.getStoredPlayerName())) return;
      try {
        const cachedMember =
          window.DILabAuth && typeof window.DILabAuth.readCachedMember === "function"
            ? window.DILabAuth.readCachedMember()
            : null;
        if (cachedMember && cachedMember.login) {
          if (core.fetchMemberLinks) await core.fetchMemberLinks().catch(() => null);
          if (!disposed && !userEditedName) {
            const linked = core.resolveLinkedMember ? core.resolveLinkedMember(cachedMember.login, cachedMember.name) : null;
            const best = (linked && linked.nameKo) || cachedMember.name || cachedMember.login;
            if (!isPlaceholderName(best)) {
              applyLocalPlayerName(best, false);
              return;
            }
          }
        }
        // GitHub API only accepts real GitHub OAuth tokens (never send dls_ hub sessions to GitHub)
        const ghTok =
          window.DILabAuth && typeof window.DILabAuth.readToken === "function"
            ? window.DILabAuth.readToken()
            : window.localStorage.getItem("dilab_gh_token") || "";
        if (ghTok && !ghTok.startsWith("dls_")) {
          const [uRes] = await Promise.all([
            fetch("https://api.github.com/user", {
              headers: { Authorization: `Bearer ${ghTok}`, Accept: "application/vnd.github+json" },
              cache: "no-store"
            }),
            core.fetchMemberLinks ? core.fetchMemberLinks().catch(() => null) : Promise.resolve(null)
          ]);
          if (!disposed && !userEditedName && uRes && uRes.ok) {
            const u = await uRes.json().catch(() => null);
            if (u && (u.login || u.name)) {
              const linked = core.resolveLinkedMember ? core.resolveLinkedMember(u.login, u.name) : null;
              const best = (linked && linked.nameKo) || u.name || u.login;
              if (!isPlaceholderName(best)) {
                applyLocalPlayerName(best, false);
                return;
              }
            }
          }
        }
      } catch (_) {}
      try {
        const gTok = window.localStorage.getItem("yhih_guest_session_v1") || "";
        if (gTok && MP_API_ORIGIN && !disposed && !userEditedName) {
          const res = await fetch(`${MP_API_ORIGIN}/api/guest-session?token=${encodeURIComponent(gTok)}`, { cache: "no-store" });
          if (!disposed && !userEditedName && res && res.ok) {
            const data = await res.json().catch(() => null);
            const gName = data && data.session && data.session.name ? data.session.name : "";
            if (!isPlaceholderName(gName)) {
              applyLocalPlayerName(gName, false);
            }
          }
        }
      } catch (_) {}
    })();

    function upsertRemoteRacer(p) {
      if (!p || !p.cid || p.cid === localCid) return;
      const safeName = !isPlaceholderName(p.name) ? String(p.name).trim().slice(0, 24) : "레이서";
      const lobbySt = p.state === "lobby" || p.state === "ready" || p.state === "racing" || p.state === "finished"
        ? p.state
        : "";
      const poseVal = p.pose || (!lobbySt && p.state ? p.state : "drive");
      const finMs = Number(p.finishMs) || 0;
      let entry = remoteRacers.get(p.cid);
      const hasX = p.x != null && p.x !== "" && Number.isFinite(Number(p.x));
      const hasZ = p.z != null && p.z !== "" && Number.isFinite(Number(p.z));
      const hasYaw = p.yaw != null && p.yaw !== "" && Number.isFinite(Number(p.yaw));
      const px = hasX ? Number(p.x) : 0;
      const pz = hasZ ? Number(p.z) : 0;
      if (!entry) {
        const av = avatarApi.createAvatar({
          scene,
          shirtHex: p.color || "#0d9488",
          label: safeName,
          name: safeName,
          faceUrl: p.faceUv || "",
          vehicle: p.vehicle || "kart",
          withBoostFx: true,
          withTripFx: true,
          scale: 1.0
        });
        boostArcadeNameplate(av);
        const useStart = (!hasX || !hasZ) || (px === 0 && pz === 0);
        const initX = useStart ? startFrame.x : px;
        const initZ = useStart ? startFrame.z : pz;
        entry = {
          av,
          x: initX,
          z: initZ,
          yaw: hasYaw ? Number(p.yaw) : startFrame.heading,
          lobbyState: lobbySt || "lobby",
          pose: poseVal,
          totalDist: Number.isFinite(Number(p.y)) ? Number(p.y) : 0,
          finished: lobbySt === "finished" && finMs > 0,
          finishSec: finMs > 0 ? finMs / 1000 : 0,
          name: safeName
        };
        entry.av.root.position.set(initX, 0, initZ);
        entry.av.bodyPivot.rotation.y = entry.yaw;
        remoteRacers.set(p.cid, entry);
      } else {
        if (hasX && hasZ && (px !== 0 || pz !== 0)) {
          // Receiver-side dead reckoning: estimate velocity from consecutive snapshots (worker only relays x/z/yaw)
          const rxNow = performance.now();
          if (entry.rxAt) {
            const gapS = (rxNow - entry.rxAt) / 1000;
            if (gapS > 0.02 && gapS < 0.5) {
              const ivx = (px - entry.x) / gapS;
              const ivz = (pz - entry.z) / gapS;
              if (Math.hypot(ivx, ivz) < 60) {
                entry.vx = (entry.vx || 0) * 0.4 + ivx * 0.6;
                entry.vz = (entry.vz || 0) * 0.4 + ivz * 0.6;
              } else {
                entry.vx = 0;
                entry.vz = 0;
              }
              if (p.y !== undefined && Number.isFinite(Number(p.y))) {
                const idr = (Number(p.y) - (entry.totalDist || 0)) / gapS;
                entry.distRate = idr >= 0 && idr < 60 ? idr : 0;
              }
            } else {
              entry.vx = 0;
              entry.vz = 0;
              entry.distRate = 0;
            }
          }
          entry.rxAt = rxNow;
          entry.x = px;
          entry.z = pz;
          if (hasYaw) entry.yaw = Number(p.yaw);
        }
        if (p.y !== undefined && Number.isFinite(Number(p.y))) {
          entry.totalDist = Number(p.y);
        }
        if (lobbySt) entry.lobbyState = lobbySt;
        if (p.pose) entry.pose = p.pose;
        else if (!lobbySt && p.state) entry.pose = p.state;
        if (lobbySt === "finished" && finMs > 0) {
          entry.finished = true;
          entry.finishSec = finMs / 1000;
        }
        if (safeName && safeName !== entry.name) {
          entry.name = safeName;
          if (typeof entry.av.setLabel === "function") entry.av.setLabel(safeName);
        }
        if (typeof entry.av.setFaceUv === "function" && (p.faceUv || !isPlaceholderName(safeName))) {
          entry.av.setFaceUv(p.faceUv || "", safeName);
        }
        if (p.vehicle) entry.av.setVehicle(p.vehicle);
      }
    }

    function clearRemoteRacers() {
      remoteRacers.forEach((rm) => avatarApi.disposeAvatar(rm.av, scene));
      remoteRacers.clear();
    }

    function clearPingTimers() {
      if (pingIntervalId) { clearInterval(pingIntervalId); pingIntervalId = null; }
      while (pingTimeouts.length > 0) clearTimeout(pingTimeouts.pop());
    }

    function connectRaceRoom(roomCode) {
      clearPingTimers();
      if (raceWs) { try { raceWs.close(); } catch (_) {} raceWs = null; }
      clearRemoteRacers();
      activeRaceCids.clear();
      lobbyPlayers = [];
      localReady = false;
      manualOffline = false;
      if (running) resetArcadeRun(false);
      const chatLogEl = document.getElementById("arcade-lobby-chat-log");
      if (chatLogEl) chatLogEl.innerHTML = "";
      function appendLobbyChat(senderName, text, color, isSys) {
        const logEl = document.getElementById("arcade-lobby-chat-log");
        if (!logEl) return;
        const row = document.createElement("div");
        row.style.cssText = isSys ? "color:var(--g-ink-muted, #475569);font-size:11.5px;margin-bottom:3px;" : "margin-bottom:3px;word-break:break-word;color:var(--g-ink, #0f172a);";
        if (!isSys) {
          const sp = document.createElement("span");
          const safeColor = /^#[0-9a-f]{6}$/i.test(String(color || "")) ? color : "";
          let inkColor = "var(--g-pnu-blue, #005bac)";
          if (safeColor) {
            const r = parseInt(safeColor.slice(1, 3), 16);
            const g = parseInt(safeColor.slice(3, 5), 16);
            const b = parseInt(safeColor.slice(5, 7), 16);
            const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            if (lum < 145) inkColor = safeColor;
          }
          sp.style.cssText = `font-weight:700;margin-right:6px;color:${inkColor};`;
          sp.textContent = senderName || "Racer";
          row.appendChild(sp);
        }
        row.appendChild(document.createTextNode(String(text || "")));
        logEl.appendChild(row);
        while (logEl.children.length > 40) logEl.removeChild(logEl.firstChild);
        logEl.scrollTop = logEl.scrollHeight;
      }
      const cleanRoom = String(roomCode || "lab1").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "lab1";
      currentRoomCode = cleanRoom;
      raceState.arcadeRoomCode = cleanRoom;
      if (roomInp) roomInp.value = cleanRoom;
      const wsStatusEl = document.getElementById("arcade-ws-status");
      if (wsStatusEl) wsStatusEl.textContent = `방 '${cleanRoom}' 연결 중...`;
      renderLobbyUI();
      if (!RACE_WS_ORIGIN) {
        if (wsStatusEl) wsStatusEl.textContent = "멀티플레이 서버 주소가 설정되지 않았습니다.";
        return;
      }
      try {
        const ws = new WebSocket(`${RACE_WS_ORIGIN}/ws-race?room=${encodeURIComponent(cleanRoom)}&cid=${encodeURIComponent(localCid)}`);
        raceWs = ws;
        ws.onopen = () => {
          if (raceWs !== ws) return;
          raceState.arcadeWsConnected = true;
          serverOffsetFromPerf = null;
          bestPingRttMs = Infinity;
          if (wsStatusEl) wsStatusEl.textContent = `대기룸 '${cleanRoom}' 접속됨`;
          ws.send(JSON.stringify({
            action: "race_join",
            name: playerName,
            faceUv: core.getCustomFaceUv() || core.lookupFaceUvByName(playerName) || "",
            vehicle: selectedVeh
          }));
          const sendSyncPing = () => {
            if (raceWs === ws && ws.readyState === WebSocket.OPEN) {
              try { ws.send(JSON.stringify({ action: "race_ping", t0: performance.now() })); } catch (_) {}
            }
          };
          sendSyncPing();
          pingTimeouts.push(setTimeout(sendSyncPing, 350));
          pingTimeouts.push(setTimeout(sendSyncPing, 900));
          if (pingIntervalId) clearInterval(pingIntervalId);
          pingIntervalId = setInterval(sendSyncPing, 12000);
          renderLobbyUI();
        };
        ws.onmessage = (ev) => {
          if (raceWs !== ws) return;
          let msg = null;
          try { msg = JSON.parse(ev.data); } catch (_) { return; }
          if (!msg) return;
          if (msg.type === "race_pong") {
            const t1 = performance.now();
            const rtt = Math.max(0, t1 - (Number(msg.t0) || t1));
            if (Number.isFinite(Number(msg.serverMs)) && rtt <= bestPingRttMs + 30) {
              bestPingRttMs = Math.min(bestPingRttMs, rtt);
              serverOffsetFromPerf = (Number(msg.serverMs) + rtt * 0.5) - t1;
            }
            return;
          }
          if (msg.type === "race_init" && Array.isArray(msg.players)) {
            msg.players.forEach(upsertRemoteRacer);
            lobbyPlayers = msg.players.map((p) =>
              p && p.cid === localCid ? Object.assign({}, p, { name: playerName, vehicle: selectedVeh }) : p
            );
            const me = lobbyPlayers.find((p) => p.cid === localCid);
            if (me) localReady = Boolean(me.ready);
            if (Array.isArray(msg.chat) && msg.chat.length > 0) {
              msg.chat.forEach((c) => appendLobbyChat(c.name, c.text, c.color, false));
            } else {
              appendLobbyChat("", `방 '${cleanRoom}' 대기방 채팅에 연결되었습니다.`, "", true);
            }
            renderLobbyUI();
          } else if (msg.type === "race_chat" && msg.msg) {
            appendLobbyChat(msg.msg.name, msg.msg.text, msg.msg.color, false);
          } else if (msg.type === "race_lobby" && Array.isArray(msg.players)) {
            lobbyPlayers = msg.players;
            lobbyPlayers.forEach(upsertRemoteRacer);
            const me = lobbyPlayers.find((p) => p.cid === localCid);
            if (me) localReady = Boolean(me.ready);
            renderLobbyUI();
          } else if (msg.type === "race_join" || msg.type === "race_state") {
            upsertRemoteRacer(msg.player);
          } else if (msg.type === "race_item") {
            if (msg.kind === "banana" && Number.isFinite(Number(msg.s))) {
              dropBananaAt(Number(msg.s), Number(msg.d) || 0);
            }
          } else if (msg.type === "race_finish" && msg.cid) {
            const rm = remoteRacers.get(msg.cid);
            if (rm) {
              rm.finished = true;
              rm.lobbyState = "finished";
              if (Number(msg.finishMs) > 0) rm.finishSec = Number(msg.finishMs) / 1000;
            }
          } else if (msg.type === "race_leave" && msg.cid) {
            const old = remoteRacers.get(msg.cid);
            if (old) { avatarApi.disposeAvatar(old.av, scene); remoteRacers.delete(msg.cid); }
            activeRaceCids.delete(msg.cid);
          } else if (msg.type === "race_start") {
            const gridArr = Array.isArray(msg.grid) ? msg.grid : [];
            const gridCids = new Set(gridArr.map((g) => g && g.cid).filter(Boolean));
            // If a subset race started without us (e.g. onlyReady start), stay in lobby
            if (gridCids.size > 0 && !gridCids.has(localCid)) {
              renderLobbyUI();
              return;
            }
            activeRaceCids = gridCids;
            localReady = false;
            let assignedD = 0;
            const humanCount = gridArr.length > 0 ? gridArr.length : (1 + remoteRacers.size);
            if (gridArr.length > 1) {
              const totalG = gridArr.length;
              const spacing = Math.min(2.6, (HALF_W * 1.55) / Math.max(1, totalG - 1));
              gridArr.forEach((g) => {
                const gD = (g.gridIdx - (totalG - 1) * 0.5) * spacing;
                if (g.cid === localCid) {
                  assignedD = gD;
                } else {
                  const rm = remoteRacers.get(g.cid);
                  if (rm) {
                    rm.vx = 0;
                    rm.vz = 0;
                    rm.distRate = 0;
                    rm.rxAt = 0;
                    rm.x = startFrame.x + startFrame.rx * gD;
                    rm.z = startFrame.z + startFrame.rz * gD;
                    rm.yaw = startFrame.heading;
                    rm.totalDist = 0;
                    rm.finished = false;
                    rm.finishSec = 0;
                    rm.lobbyState = "racing";
                    rm.pose = "drive";
                    if (g.vehicle) rm.av.setVehicle(g.vehicle);
                    rm.av.root.position.set(rm.x, 0, rm.z);
                    rm.av.bodyPivot.rotation.y = rm.yaw;
                  }
                }
              });
            }
            const drawer = document.getElementById("arcade-settings-drawer");
            if (drawer) drawer.classList.remove("open");
            // NTP-synced startAtMs mapped onto local performance.now() so all devices cross GO! at the exact same millisecond.
            const fallbackMs = Number.isFinite(Number(msg.countdownMs))
              ? Math.max(2000, Math.min(5000, Number(msg.countdownMs)))
              : 3000;
            const nowP = performance.now();
            let targetEndPerf = nowP + fallbackMs;
            if (serverOffsetFromPerf !== null && Number.isFinite(Number(msg.startAtMs))) {
              const syncedPerf = Number(msg.startAtMs) - serverOffsetFromPerf;
              if (syncedPerf >= nowP + 1000 && syncedPerf <= nowP + 5500) {
                targetEndPerf = syncedPerf;
              }
            }
            resetArcadeRun(true, assignedD, (targetEndPerf - nowP) * 0.001, targetEndPerf, humanCount <= 1);
          }
        };
        ws.onclose = () => {
          if (raceWs !== ws) return;
          clearPingTimers();
          raceWs = null;
          raceState.arcadeWsConnected = false;
          localReady = false;
          lobbyPlayers = [];
          clearRemoteRacers();
          activeRaceCids.clear();
          if (wsStatusEl) wsStatusEl.textContent = "오프라인 (AI 대전)";
          renderLobbyUI();
        };
      } catch (_) {
        clearPingTimers();
        raceWs = null;
        clearRemoteRacers();
        activeRaceCids.clear();
        if (wsStatusEl) wsStatusEl.textContent = "연결 실패 — AI 대전";
        renderLobbyUI();
      }
    }

    function updateItemButtonUI() {
      if (!hudItemBtn) return;
      const boostReady = !pState.heldItem && pState.boostGauge >= 100;
      hudItemBtn.classList.toggle("is-ready", boostReady);
      if (pState.heldItem === "nitro") {
        hudItemBtn.textContent = "니트로 사용";
      } else if (pState.heldItem === "banana") {
        hudItemBtn.textContent = "바나나 투척";
      } else if (pState.heldItem === "shield") {
        hudItemBtn.textContent = "쉴드 발동";
      } else if (boostReady) {
        hudItemBtn.textContent = "N2O READY";
      } else {
        hudItemBtn.textContent = `부스터 ${Math.round(pState.boostGauge)}%`;
      }
    }

    function useBoosterOrItem() {
      if (running && countdown > 0 && countdown <= 0.85 && !pState.finished) {
        rocketArmed = true;
        return;
      }
      if (!running || countdown > 0 || pState.finished) return;
      if (pState.heldItem === "nitro") {
        pState.heldItem = "";
        pState.boostTimer = 2.3;
        sfx.boost();
      } else if (pState.heldItem === "banana") {
        pState.heldItem = "";
        const dropS = (((pState.s - 2.6) % CIRCUIT_LEN) + CIRCUIT_LEN) % CIRCUIT_LEN;
        dropBananaAt(dropS, pState.d);
        if (isRoomOnline()) {
          try {
            raceWs.send(JSON.stringify({
              action: "race_item",
              kind: "banana",
              s: Number(dropS.toFixed(2)),
              d: Number(pState.d.toFixed(2))
            }));
          } catch (_) {}
        }
        sfx.throwWhoosh();
      } else if (pState.heldItem === "shield") {
        pState.heldItem = "";
        pState.shieldTimer = 4.0;
        sfx.discover();
      } else if (pState.boostGauge >= 100) {
        pState.boostGauge = 0;
        pState.boostTimer = 2.2;
        sfx.boost();
      }
      updateItemButtonUI();
    }

    function resetArcadeRun(startImmediately, assignedGridD, customCountdown, explicitEndPerf, forceAiOpt) {
      if (rematchTimer) { clearTimeout(rematchTimer); rematchTimer = null; }
      if (lapBannerTimer) { clearTimeout(lapBannerTimer); lapBannerTimer = null; }
      if (calloutTimer) { clearTimeout(calloutTimer); calloutTimer = null; }
      if (calloutEl) calloutEl.classList.remove("show");
      if (startImmediately) {
        startRaceBgm({ restart: true, volume: 0.22, rate: 1.0 });
      } else {
        stopRaceBgm(300);
      }
      rocketArmed = false;
      prevLiveRank = 0;
      lastOvertakeSec = -10;
      const startD = Number.isFinite(assignedGridD) ? assignedGridD : 0;
      pState.s = 0; pState.d = startD; pState.segIdx = 0; pState.lap = 1; pState.checkpoint = 0;
      pState.wx = startFrame.x + startFrame.rx * startD;
      pState.wz = startFrame.z + startFrame.rz * startD;
      pState.heading = startFrame.heading;
      pState.vx = 0; pState.vz = 0; pState.speed = 0;
      pState.driftDir = 0; pState.driftTime = 0; pState.driftAngle = 0;
      pState.boostGauge = 50; pState.boostTimer = 0; pState.miniTurboTimer = 0;
      pState.shieldTimer = 0; pState.spinTimer = 0; pState.bumpCd = 0;
      pState.heldItem = ""; pState.wrongWay = false; pState.finished = false; pState.finishSec = 0;
      playerTotalDist = 0;
      physicsAccum = 0;
      camInited = false;
      const useAiRivals = typeof forceAiOpt === "boolean" ? forceAiOpt : remoteRacers.size === 0;
      aiRacers.forEach((ai, idx) => {
        ai.active = useAiRivals;
        ai.av.root.visible = useAiRivals;
        const slot = aiGridSlots[idx] || { sOff: -2.6 - idx * 1.4, d: ((idx - 2) * 2.4) || 3.4 };
        ai.s = ((slot.sOff % CIRCUIT_LEN) + CIRCUIT_LEN) % CIRCUIT_LEN;
        ai.totalDist = slot.sOff;
        ai.lap = 1; ai.d = slot.d; ai.targetD = slot.d; ai.vd = 0; ai.speed = 0;
        ai.boostTimer = 0; ai.spinTimer = 0; ai.bumpCd = 0; ai.finished = false; ai.finishSec = 0;
      });
      bananas.forEach((b) => { scene.remove(b.mesh); });
      bananas.length = 0;
      elapsed = 0;
      countdown = startImmediately ? (Number.isFinite(customCountdown) ? customCountdown : 3.0) : 0;
      countdownEndPerf = startImmediately
        ? (Number.isFinite(explicitEndPerf) ? explicitEndPerf : performance.now() + countdown * 1000)
        : 0;
      lastCountdownBeep = startImmediately ? Math.ceil(countdown) + 1 : 0;
      goBannerTimer = 0;
      running = Boolean(startImmediately);
      if (startImmediately) localReady = false;
      if (overlayEl) {
        overlayEl.style.display = startImmediately ? "flex" : "none";
        overlayEl.textContent = startImmediately ? String(Math.min(3, Math.max(1, Math.ceil(countdown)))) : "";
      }
      updateItemButtonUI();
      renderLobbyUI();
    }

    // Circuit Minimap Renderer
    function drawCircuitMinimap() {
      if (!miniCtx || !miniCv) return;
      const w = miniCv.width;
      const h = miniCv.height;
      miniCtx.clearRect(0, 0, w, h);
      miniCtx.fillStyle = "rgba(17, 24, 39, 0.86)";
      miniCtx.beginPath();
      core.drawRoundRect(miniCtx, 0, 0, w, h, 12);
      miniCtx.fill();

      const mapX = (wx) => w * 0.5 + wx * 0.62;
      const mapY = (wz) => 14 + wz * 0.62;
      miniCtx.strokeStyle = "rgba(226, 232, 240, 0.6)";
      miniCtx.lineWidth = 4;
      miniCtx.beginPath();
      rawPts.forEach((pt, idx) => {
        if (idx === 0) miniCtx.moveTo(mapX(pt.x), mapY(pt.z));
        else miniCtx.lineTo(mapX(pt.x), mapY(pt.z));
      });
      miniCtx.closePath();
      miniCtx.stroke();

      aiRacers.forEach((ai) => {
        if (!ai.active) return;
        miniCtx.fillStyle = "#93c5fd";
        miniCtx.beginPath();
        miniCtx.arc(mapX(ai.wx), mapY(ai.wz), 3, 0, Math.PI * 2);
        miniCtx.fill();
      });
      remoteRacers.forEach((rm) => {
        miniCtx.fillStyle = "#34d399";
        miniCtx.beginPath();
        miniCtx.arc(mapX(rm.x), mapY(rm.z), 3.5, 0, Math.PI * 2);
        miniCtx.fill();
      });
      miniCtx.fillStyle = "#facc15";
      miniCtx.beginPath();
      miniCtx.arc(mapX(pState.wx), mapY(pState.wz), 4.5, 0, Math.PI * 2);
      miniCtx.fill();
    }

    // Keyboard & Touch Controls
    const keys = Object.create(null);
    const clearArcadeInputs = () => {
      Object.keys(keys).forEach((k) => { keys[k] = false; });
      dragSteer = 0;
      steerPointerId = null;
    };
    const onArcadeVisibility = () => {
      if (document.hidden) clearArcadeInputs();
    };
    const onKeyDown = (e) => {
      const ae = document.activeElement;
      if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT")) return;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      keys[e.code] = true;
      if (!e.repeat && (e.code === "Space" || e.code === "KeyE")) useBoosterOrItem();
    };
    const onKeyUp = (e) => { keys[e.code] = false; };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearArcadeInputs);
    document.addEventListener("visibilitychange", onArcadeVisibility);

    const toggleLocalReady = () => {
      primeRaceBgm();
      if (isRoomOnline()) {
        localReady = !localReady;
        raceWs.send(JSON.stringify({ action: "race_ready", ready: localReady, vehicle: selectedVeh }));
        sfx.tone(localReady ? 660 : 380, localReady ? 880 : 280, 0.09, "triangle", 0.05);
        renderLobbyUI();
      } else if (raceWs && raceWs.readyState === WebSocket.CONNECTING) {
        // Wait for room handshake instead of launching solo prematurely
        return;
      } else {
        resetArcadeRun(true);
      }
    };
    const onForceStartReady = () => {
      if (!isRoomOnline() || !localReady) return;
      try {
        raceWs.send(JSON.stringify({ action: "race_start", onlyReady: true }));
      } catch (_) {}
    };
    const onOfflinePractice = () => {
      manualOffline = true;
      clearPingTimers();
      if (raceWs) { try { raceWs.close(); } catch (_) {} raceWs = null; }
      clearRemoteRacers();
      activeRaceCids.clear();
      lobbyPlayers = [];
      localReady = false;
      raceState.arcadeWsConnected = false;
      const wsStatusEl = document.getElementById("arcade-ws-status");
      if (wsStatusEl) wsStatusEl.textContent = "오프라인 (AI 대전)";
      renderLobbyUI();
    };
    const onWsJoin = () => {
      const drawer = document.getElementById("arcade-settings-drawer");
      if (drawer) drawer.classList.remove("open");
      raceState.arcadeRoomCode = roomInp ? roomInp.value : "lab1";
      connectRaceRoom(raceState.arcadeRoomCode);
    };
    const lobbyChatForm = document.getElementById("arcade-lobby-chat-form");
    const lobbyChatInput = document.getElementById("arcade-lobby-chat-input");
    const lobbyNameForm = document.getElementById("arcade-lobby-name-form");
    const lobbyNameInput = document.getElementById("arcade-lobby-name-input");
    if (lobbyNameInput) lobbyNameInput.value = playerName;
    const onLobbyNameSubmit = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!lobbyNameInput) return;
      const nextN = String(lobbyNameInput.value || "").trim().slice(0, 24);
      if (!isPlaceholderName(nextN)) {
        applyLocalPlayerName(nextN, true);
        sfx.tone(620, 820, 0.07, "triangle", 0.04);
      }
    };
    if (lobbyNameForm) lobbyNameForm.addEventListener("submit", onLobbyNameSubmit);
    const onLobbyChatSubmit = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!lobbyChatInput) return;
      const txt = String(lobbyChatInput.value || "").trim().slice(0, 140);
      if (!txt) return;
      if (!isRoomOnline()) return;
      raceWs.send(JSON.stringify({ action: "race_chat", text: txt }));
      lobbyChatInput.value = "";
    };
    if (lobbyChatForm) lobbyChatForm.addEventListener("submit", onLobbyChatSubmit);

    if (startBtn) startBtn.addEventListener("click", toggleLocalReady);
    if (lobbyReadyBtn) lobbyReadyBtn.addEventListener("click", toggleLocalReady);
    if (lobbyForceStartBtn) lobbyForceStartBtn.addEventListener("click", onForceStartReady);
    if (lobbyOfflineBtn) lobbyOfflineBtn.addEventListener("click", onOfflinePractice);
    if (wsBtn) wsBtn.addEventListener("click", onWsJoin);
    if (hudItemBtn) hudItemBtn.addEventListener("click", useBoosterOrItem);

    const touchBtns = Array.from(document.querySelectorAll("[data-arcade-key]"));
    const touchHandlers = [];
    touchBtns.forEach((btn) => {
      const code = btn.getAttribute("data-arcade-key");
      const down = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        keys[code] = true;
        btn.classList.add("is-pressed");
        if (code === "Space") useBoosterOrItem();
      };
      const up = () => {
        keys[code] = false;
        btn.classList.remove("is-pressed");
      };
      btn.addEventListener("pointerdown", down);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointercancel", up);
      btn.addEventListener("pointerleave", up);
      touchHandlers.push({ btn, down, up });
    });

    // Horizontal Drag-to-Steer on Canvas (works simultaneously with Accel / Drift / Boost buttons!)
    let steerPointerId = null;
    let steerStartX = 0;
    let dragSteer = 0;
    const onSteerDown = (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (steerPointerId !== null) return;
      steerPointerId = e.pointerId;
      steerStartX = e.clientX;
      dragSteer = 0;
      if (typeof canvas.setPointerCapture === "function") {
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
    };
    const onSteerMove = (e) => {
      if (e.pointerId !== steerPointerId) return;
      const dx = e.clientX - steerStartX;
      if (Math.abs(dx) < 8) {
        dragSteer = 0;
      } else {
        dragSteer = Math.max(-1, Math.min(1, dx / 72));
      }
    };
    const onSteerUp = (e) => {
      if (e.pointerId !== steerPointerId) return;
      steerPointerId = null;
      dragSteer = 0;
      if (typeof canvas.releasePointerCapture === "function") {
        try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      }
    };
    canvas.addEventListener("pointerdown", onSteerDown);
    window.addEventListener("pointermove", onSteerMove);
    window.addEventListener("pointerup", onSteerUp);
    window.addEventListener("pointercancel", onSteerUp);

    const camPosCur = new THREE.Vector3();
    const camLookCur = new THREE.Vector3();
    let camInited = false;
    let rafId = null;
    const FIXED_DT = 1 / 60;
    let lastPerf = performance.now();
    let miniAccum = 0;

    function remoteLeadSec(rm, nowP) {
      // How far ahead to project a remote kart: time since its last snapshot + approx. network delay (~my RTT)
      if (!rm.rxAt || rm.finished || rm.lobbyState !== "racing" || !running || countdown > 0) return 0;
      const netLead = Number.isFinite(bestPingRttMs) ? Math.min(0.15, bestPingRttMs / 1000) : 0.06;
      return Math.min(0.25, Math.max(0, (nowP - rm.rxAt) / 1000) + netLead);
    }

    function computeArcadeRank() {
      const participants = [
        { id: "self", finished: pState.finished, finishSec: pState.finishSec, dist: playerTotalDist }
      ];
      aiRacers.forEach((ai, idx) => {
        if (!ai.active) return;
        participants.push({
          id: `ai_${idx}`,
          finished: Boolean(ai.finished),
          finishSec: ai.finishSec || Infinity,
          dist: Math.max(0, ai.totalDist)
        });
      });
      const rankNowP = performance.now();
      remoteRacers.forEach((rm, cid) => {
        if (running && activeRaceCids.size > 0 && !activeRaceCids.has(cid)) return;
        if (rm.lobbyState === "lobby" || rm.lobbyState === "ready") return;
        participants.push({
          id: cid,
          finished: Boolean(rm.finished),
          finishSec: rm.finishSec > 0 ? rm.finishSec : Infinity,
          dist: Math.max(0, (Number(rm.totalDist) || 0) + (rm.distRate || 0) * remoteLeadSec(rm, rankNowP))
        });
      });
      participants.sort((a, b) => {
        if (a.finished && b.finished) return a.finishSec - b.finishSec;
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        return b.dist - a.dist;
      });
      const idx = participants.findIndex((p) => p.id === "self");
      return { rank: idx >= 0 ? idx + 1 : 1, total: participants.length };
    }

    function stepRacePhysics(sdt, nowSec) {
      if (!pState.finished) {
        elapsed += sdt;
        if (pState.spinTimer > 0) pState.spinTimer = Math.max(0, pState.spinTimer - sdt);
        if (pState.bumpCd > 0) pState.bumpCd = Math.max(0, pState.bumpCd - sdt);
        if (pState.shieldTimer > 0) pState.shieldTimer = Math.max(0, pState.shieldTimer - sdt);
        if (pState.boostTimer > 0) pState.boostTimer = Math.max(0, pState.boostTimer - sdt);
        if (pState.miniTurboTimer > 0) pState.miniTurboTimer = Math.max(0, pState.miniTurboTimer - sdt);

        // TRUE Free-Heading 2D Kart Physics:
        // Left/Right Drag or A/D rotates kart heading (좌회전/우회전) freely — NO auto rail following!
        const braking = Boolean(keys.KeyS || keys.ArrowDown);
        const keySteer = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
        const steer = Math.max(-1, Math.min(1, keySteer + dragSteer));
        const curSpd = Math.hypot(pState.vx, pState.vz);
        const wantDrift = Boolean(keys.ShiftLeft || keys.ShiftRight) && curSpd > 8.5 && pState.spinTimer <= 0;

        if (wantDrift && (Math.abs(steer) > 0.12 || pState.driftDir !== 0)) {
          if (pState.driftDir === 0) pState.driftDir = steer >= 0 ? 1 : -1;
          pState.driftTime += sdt;
          pState.driftAngle += (pState.driftDir * 0.42 - pState.driftAngle) * Math.min(1, sdt * 10);
          pState.boostGauge = Math.min(100, pState.boostGauge + sdt * 36);
          pState.fxAccum += sdt;
          if (pState.fxAccum >= 0.055) {
            pState.fxAccum = 0;
            const spCol = pState.driftTime >= 1.15 ? 0xf59e0b : (pState.driftTime >= 0.42 ? 0x38bdf8 : 0xe2e8f0);
            fx.spawnBoostSpark(new THREE.Vector3(pState.wx, 0.25, pState.wz), spCol);
          }
        } else {
          if (pState.driftTime >= 1.15) {
            pState.miniTurboTimer = 1.45;
            sfx.boost();
            sfx.tone(880, 1180, 0.12, "triangle", 0.05);
            showRaceCallout("SUPER MINI-TURBO!", "gold");
          } else if (pState.driftTime >= 0.42) {
            pState.miniTurboTimer = 0.85;
            sfx.boost();
          }
          pState.driftDir = 0;
          pState.driftTime = 0;
          pState.driftAngle *= Math.max(0, 1 - sdt * 10);
          pState.boostGauge = Math.min(100, pState.boostGauge + sdt * 5);
        }

        // Rotate actual kart heading (좌회전 = +heading, 우회전 = -heading in Three.js Y-up)
        const speedFactor = Math.min(1, Math.max(0.28, curSpd / 12));
        const turnRate = pState.driftDir !== 0 ? 2.45 : 1.75;
        if (pState.spinTimer <= 0) {
          const effSteer = pState.driftDir !== 0 ? (steer * 0.72 + pState.driftDir * 0.38) : steer;
          pState.heading -= effSteer * turnRate * speedFactor * sdt;
        }

        const fwdX = Math.sin(pState.heading);
        const fwdZ = Math.cos(pState.heading);
        const rightX = -fwdZ;
        const rightZ = fwdX;

        // Decompose velocity into forward + lateral slip for realistic grip & drift sliding
        let vFwd = pState.vx * fwdX + pState.vz * fwdZ;
        let vLat = pState.vx * rightX + pState.vz * rightZ;

        const boostMult = pState.boostTimer > 0 ? 1.48 : (pState.miniTurboTimer > 0 ? 1.24 : 1.0);
        const driftSlow = pState.driftDir !== 0 ? 0.92 : 1.0;
        const maxSpd = pState.spinTimer > 0 ? 4.5 : baseTopSpeed * boostMult * driftSlow;

        if (pState.spinTimer > 0) {
          vFwd += (4.5 - vFwd) * Math.min(1, sdt * 4.0);
        } else if (braking) {
          vFwd += (0 - vFwd) * Math.min(1, sdt * 6.5);
          if (Math.abs(vFwd) < 0.15) vFwd = 0;
        } else {
          // Smooth linear-clamped acceleration (prevents instant 7G launch snap while keeping responsive top speed)
          const maxAccel = pState.boostTimer > 0 ? 28.0 : 15.0;
          const deltaV = maxSpd - vFwd;
          if (deltaV > 0) {
            vFwd += Math.min(deltaV, maxAccel * sdt);
          } else {
            vFwd += deltaV * Math.min(1, sdt * 4.5);
          }
        }

        // Tire lateral grip (high grip normally, smooth slide when drifting!)
        const lateralGrip = pState.driftDir !== 0 ? 2.8 : 9.5;
        vLat *= Math.max(0, 1 - sdt * lateralGrip);

        pState.vx = fwdX * vFwd + rightX * vLat;
        pState.vz = fwdZ * vFwd + rightZ * vLat;
        pState.wx += pState.vx * sdt;
        pState.wz += pState.vz * sdt;
        pState.speed = Math.max(0, vFwd);

        // Project onto circuit & enforce PHYSICAL 3D GUARDRAILS on both edges!
        const prevS = pState.s;
        const proj = projectOntoCircuit(pState.wx, pState.wz, pState.segIdx);
        pState.segIdx = proj.segIdx;
        pState.s = proj.s;
        pState.d = proj.d;
        const fr = proj.fr;

        const wallLim = HALF_W - 0.82;
        if (Math.abs(pState.d) > wallLim) {
          const signD = Math.sign(pState.d);
          pState.d = signD * wallLim;
          pState.wx = fr.x + fr.rx * pState.d;
          pState.wz = fr.z + fr.rz * pState.d;

          const vOut = pState.vx * fr.rx + pState.vz * fr.rz;
          if (vOut * signD > 0) {
            const vTan = pState.vx * fr.tx + pState.vz * fr.tz;
            const bounceIn = -signD * Math.max(4.8, Math.abs(vOut) * 0.65);
            pState.vx = fr.tx * (vTan * 0.88) + fr.rx * bounceIn;
            pState.vz = fr.tz * (vTan * 0.88) + fr.rz * bounceIn;
            const wallHeadingDiff = Math.atan2(
              Math.sin(fr.heading - pState.heading),
              Math.cos(fr.heading - pState.heading)
            );
            pState.heading += wallHeadingDiff * 0.28;
            if (pState.bumpCd <= 0) {
              pState.bumpCd = 0.22;
              sfx.tone(185, 110, 0.09, "triangle", 0.055);
              fx.spawnSmokePuff(new THREE.Vector3(pState.wx, 0.45, pState.wz), 0, 0.5, 0, 0.36, 0.45, 0.65);
            }
          }
        }

        // Wrong-way check + Checkpoint-verified Lap progression
        const headingDot = fwdX * fr.tx + fwdZ * fr.tz;
        pState.wrongWay = headingDot < -0.35 && pState.speed > 2.5;
        if (overlayEl && !pState.finished && countdown <= 0) {
          if (pState.wrongWay) {
            overlayEl.style.display = "flex";
            overlayEl.textContent = "↩ 역주행! 반대 방향입니다";
          } else if (overlayEl.textContent.includes("역주행")) {
            overlayEl.style.display = "none";
          }
        }

        const quarter = Math.floor((pState.s / CIRCUIT_LEN) * 4);
        if (quarter === pState.checkpoint + 1) pState.checkpoint = quarter;
        if (prevS > CIRCUIT_LEN * 0.78 && pState.s < CIRCUIT_LEN * 0.22 && pState.checkpoint >= 2) {
          pState.checkpoint = 0;
          pState.lap += 1;
          if (pState.lap > TOTAL_LAPS) {
            pState.finished = true;
            pState.finishSec = elapsed;
            pState.driftDir = 0;
            pState.driftTime = 0;
            pState.driftAngle = 0;
            pState.boostTimer = 0;
            pState.miniTurboTimer = 0;
            playerTotalDist = TOTAL_LAPS * CIRCUIT_LEN;
            sfx.finish();
            stopRaceBgm(700);
            if (raceWs && raceWs.readyState === WebSocket.OPEN) {
              raceWs.send(JSON.stringify({ action: "race_finish", finishMs: Math.round(elapsed * 1000) }));
            }
            const finRk = computeArcadeRank();
            const isNewBest = !personalBestSec || elapsed < personalBestSec;
            if (isNewBest) {
              personalBestSec = elapsed;
              saveBestSec(elapsed);
              showRaceCallout(`NEW BEST! ${elapsed.toFixed(2)}s`, "gold");
            }
            if (overlayEl) {
              overlayEl.style.display = "flex";
              overlayEl.textContent = `${finRk.rank}위 FINISH! ${elapsed.toFixed(2)}s${isNewBest ? " · NEW BEST" : ""}`;
            }
            if (isRoomOnline()) {
              if (rematchTimer) clearTimeout(rematchTimer);
              rematchTimer = setTimeout(() => {
                if (!disposed && pState.finished) {
                  if (overlayEl) overlayEl.style.display = "none";
                  renderLobbyUI();
                }
              }, 1800);
            } else {
              renderLobbyUI();
            }
          } else {
            sfx.discover();
            setRaceBgmDynamic({ rate: 1.10 });
            if (overlayEl) {
              overlayEl.style.display = "flex";
              overlayEl.textContent = `FINAL LAP! (${pState.lap}/${TOTAL_LAPS})`;
              if (lapBannerTimer) clearTimeout(lapBannerTimer);
              lapBannerTimer = setTimeout(() => {
                lapBannerTimer = null;
                if (!disposed && overlayEl && !pState.finished && !pState.wrongWay && overlayEl.textContent.includes("FINAL LAP")) {
                  overlayEl.style.display = "none";
                }
              }, 1100);
            }
          }
        }
        if (!pState.finished) {
          const effS = (pState.lap === 1 && pState.checkpoint === 0 && pState.s > CIRCUIT_LEN * 0.75)
            ? (pState.s - CIRCUIT_LEN)
            : pState.s;
          playerTotalDist = Math.max(0, (pState.lap - 1) * CIRCUIT_LEN + effS);
        }

        // Boost Pads check
        for (let i = 0; i < boostPads.length; i++) {
          const bp = boostPads[i];
          const dsPad = Math.abs(pState.s - bp.s);
          if ((dsPad < bp.hl || CIRCUIT_LEN - dsPad < bp.hl) && Math.abs(pState.d - bp.d) < bp.hw) {
            if (pState.boostTimer < 0.7) sfx.boost();
            pState.boostTimer = Math.max(pState.boostTimer, 1.45);
          }
        }

        // '?' Item Box pickups
        for (let i = 0; i < itemBoxes.length; i++) {
          const ib = itemBoxes[i];
          if (ib.cooldown > 0) continue;
          const dsBox = Math.abs(pState.s - ib.s);
          if ((dsBox < 1.5 || CIRCUIT_LEN - dsBox < 1.5) && Math.abs(pState.d - ib.d) < 1.5) {
            ib.cooldown = 5.0;
            ib.mesh.visible = false;
            if (!pState.heldItem) {
              const roll = Math.random();
              pState.heldItem = roll < 0.45 ? "nitro" : roll < 0.75 ? "banana" : "shield";
              sfx.pickUp();
            }
          }
        }

        // Banana hazard collision
        for (let i = bananas.length - 1; i >= 0; i--) {
          const b = bananas[i];
          const dsB = Math.abs(pState.s - b.s);
          if ((dsB < 1.2 || CIRCUIT_LEN - dsB < 1.2) && Math.abs(pState.d - b.d) < 1.2) {
            scene.remove(b.mesh);
            bananas.splice(i, 1);
            if (pState.shieldTimer > 0) {
              pState.shieldTimer = 0;
              sfx.discover();
            } else {
              pState.spinTimer = 1.0;
              pState.vx *= 0.35;
              pState.vz *= 0.35;
              pState.speed *= 0.35;
              sfx.trip();
              fx.spawnSmokePuff(new THREE.Vector3(pState.wx, 0.4, pState.wz), 0, 0.5, 0, 0.45, 0.65, 0.65);
            }
          }
        }
      }

      // AI physics stepped in the exact same fixed-timestep loop
      aiRacers.forEach((ai, idx) => {
        if (!ai.active || ai.finished) return;
        if (ai.spinTimer > 0) ai.spinTimer = Math.max(0, ai.spinTimer - sdt);
        if (ai.bumpCd > 0) ai.bumpCd = Math.max(0, ai.bumpCd - sdt);
        if (ai.boostTimer > 0) ai.boostTimer = Math.max(0, ai.boostTimer - sdt);
        const aiSpd = ai.spinTimer > 0 ? 5.0 : (ai.boostTimer > 0 ? ai.baseSpeed * 1.32 : ai.baseSpeed + Math.sin(nowSec * 1.1 + idx) * 1.6);
        const aiDiff = aiSpd - ai.speed;
        if (aiDiff > 0) ai.speed += Math.min(aiDiff, (ai.boostTimer > 0 ? 26.0 : 15.0) * sdt);
        else ai.speed += aiDiff * Math.min(1, sdt * 4.5);
        const dsAi = ai.speed * sdt;
        ai.s = (ai.s + dsAi) % CIRCUIT_LEN;
        ai.totalDist += dsAi;
        const nextAiLap = Math.floor(Math.max(0, ai.totalDist) / CIRCUIT_LEN) + 1;
        if (nextAiLap > ai.lap) {
          ai.lap = nextAiLap;
          if (ai.lap > TOTAL_LAPS) { ai.finished = true; ai.finishSec = elapsed; }
        }
        ai.vd *= Math.max(0, 1 - sdt * 6.5);
        ai.d += (ai.vd + (ai.targetD - ai.d) * 1.1) * sdt;
        const lim = HALF_W - 0.85;
        if (ai.d < -lim) { ai.d = -lim; ai.vd = Math.abs(ai.vd) * 0.6 + 3.0; }
        if (ai.d > lim) { ai.d = lim; ai.vd = -Math.abs(ai.vd) * 0.6 - 3.0; }
        if (Math.random() < sdt * 0.22 && ai.boostTimer <= 0) ai.boostTimer = 1.25;

        const af = sampleCircuit(ai.s);
        ai.wx = af.x + af.rx * ai.d;
        ai.wz = af.z + af.rz * ai.d;
        // AI banana hazard collision
        for (let bi = bananas.length - 1; bi >= 0; bi--) {
          const b = bananas[bi];
          const dsB = Math.abs(ai.s - b.s);
          if ((dsB < 1.2 || CIRCUIT_LEN - dsB < 1.2) && Math.abs(ai.d - b.d) < 1.25) {
            scene.remove(b.mesh);
            bananas.splice(bi, 1);
            ai.spinTimer = 1.0;
            ai.speed *= 0.35;
            fx.spawnSmokePuff(new THREE.Vector3(ai.wx, 0.4, ai.wz), 0, 0.5, 0, 0.4, 0.6, 0.6);
            break;
          }
        }
        if (!pState.finished) {
          const dx = pState.wx - ai.wx;
          const dz = pState.wz - ai.wz;
          const dist = Math.hypot(dx, dz);
          if (dist < 1.55) {
            const nx = dist > 0.001 ? dx / dist : af.rx;
            const nz = dist > 0.001 ? dz / dist : af.rz;
            const overlap = 1.55 - dist;
            pState.wx += nx * overlap * 0.6;
            pState.wz += nz * overlap * 0.6;
            if (pState.bumpCd <= 0) {
              const pPush = pState.shieldTimer > 0 ? 3.5 : 8.8;
              pState.vx += nx * pPush;
              pState.vz += nz * pPush;
              ai.vd -= (nx * af.rx + nz * af.rz) * 8.5;
              pState.bumpCd = 0.22;
              ai.bumpCd = 0.22;
              sfx.tone(240, 125, 0.10, "triangle", 0.06);
              fx.spawnBoostSpark(new THREE.Vector3((pState.wx + ai.wx) * 0.5, 0.6, (pState.wz + ai.wz) * 0.5), 0xfbbf24);
            }
          }
        }
      });
    }

    function stepArcade() {
      if (disposed || !document.body.contains(canvas)) {
        disposeArcade3D();
        return;
      }
      rafId = requestAnimationFrame(stepArcade);
      const perfNow = performance.now();
      const rawDt = Math.min(0.25, Math.max(0.001, (perfNow - lastPerf) * 0.001));
      lastPerf = perfNow;
      const dt = Math.min(0.05, rawDt);
      const nowSec = perfNow * 0.001;

      if (running && countdown > 0) {
        // Real monotonic wall-clock countdown (100% immune to FPS drops, rAF timebase quirks, and OS clock skew)
        countdown = Math.max(0, (countdownEndPerf - perfNow) * 0.001);
        physicsAccum = 0;
        pState.vx = 0;
        pState.vz = 0;
        pState.speed = 0;
        if (countdown > 0) {
          if (countdown <= 0.85 && (keys.Space || keys.KeyW || keys.ArrowUp)) {
            rocketArmed = true;
          }
          const tickNum = Math.min(3, Math.max(1, Math.ceil(countdown)));
          if (tickNum < lastCountdownBeep) {
            lastCountdownBeep = tickNum;
            sfx.tone(520, 520, 0.10, "triangle", 0.055);
          }
          if (overlayEl) {
            overlayEl.style.display = "flex";
            overlayEl.textContent = String(tickNum);
          }
        } else {
          goBannerTimer = 0.7;
          if (rocketArmed) {
            rocketArmed = false;
            pState.boostTimer = 1.1;
            sfx.boost();
            showRaceCallout("PERFECT START!", "gold");
          }
          if (overlayEl) {
            overlayEl.style.display = "flex";
            overlayEl.textContent = "GO!";
          }
          sfx.finish();
          setRaceBgmDynamic({ volume: 0.36, rate: 1.0 });
        }
      } else if (running) {
        if (goBannerTimer > 0) {
          goBannerTimer = Math.max(0, goBannerTimer - rawDt);
          if (goBannerTimer <= 0 && overlayEl && overlayEl.textContent === "GO!") {
            overlayEl.style.display = "none";
          }
        }
        // Frame-rate independent fixed-timestep accumulator so 10fps phones and 144fps PCs run at identical real-world speed!
        physicsAccum = Math.min(0.25, physicsAccum + rawDt);
        let steps = 0;
        while (physicsAccum >= FIXED_DT && steps < 15) {
          stepRacePhysics(FIXED_DT, nowSec);
          physicsAccum -= FIXED_DT;
          steps++;
        }
        if (!pState.finished) updateItemButtonUI();
      }

      // Spin item boxes & tick cooldowns / banana life
      for (let i = 0; i < itemBoxes.length; i++) {
        const ib = itemBoxes[i];
        if (ib.cooldown > 0) {
          ib.cooldown -= rawDt;
          if (ib.cooldown <= 0) ib.mesh.visible = true;
        } else {
          ib.mesh.rotation.y += rawDt * 2.2;
          ib.mesh.position.y = 1.05 + Math.sin(nowSec * 3 + i) * 0.14;
        }
      }
      for (let i = bananas.length - 1; i >= 0; i--) {
        bananas[i].life -= rawDt;
        if (bananas[i].life <= 0) {
          scene.remove(bananas[i].mesh);
          bananas.splice(i, 1);
        }
      }

      // Position Player Kart using TRUE free world (wx, wz, heading)
      const pFwdX = Math.sin(pState.heading);
      const pFwdZ = Math.cos(pState.heading);
      const pRightX = -pFwdZ;
      const pRightZ = pFwdX;
      playerAv.root.position.set(pState.wx, 0, pState.wz);
      const spinExtra = pState.spinTimer > 0 ? pState.spinTimer * 12.0 : 0;
      playerAv.bodyPivot.rotation.y = pState.heading - pState.driftAngle + spinExtra;
      shieldDome.visible = pState.shieldTimer > 0;
      if (shieldDome.visible) shieldDome.rotation.y += rawDt * 3;

      const isBoosting = pState.boostTimer > 0 || pState.miniTurboTimer > 0;
      const pMode = pState.spinTimer > 0 ? "spinout" : isBoosting ? "kart_boost" : (pState.driftDir !== 0 ? "drift" : "drive");
      avatarApi.updateAvatarPose(playerAv, { mode: pMode, lean: pState.driftAngle * 2.2 }, dt, nowSec, fx);
      if (isBoosting) {
        pState.fxAccum += rawDt;
        if (pState.fxAccum >= 0.05) {
          pState.fxAccum = 0;
          fx.spawnBoostSpark(new THREE.Vector3(pState.wx - pFwdX * 0.9, 0.4, pState.wz - pFwdZ * 0.9), 0x38bdf8);
        }
      }

      // Sync AI visuals (positions already stepped at fixed timestep above; when idle/countdown sample grid spot)
      aiRacers.forEach((ai) => {
        if (!ai.active) return;
        const af = sampleCircuit(ai.s);
        ai.wx = af.x + af.rx * ai.d;
        ai.wz = af.z + af.rz * ai.d;
        ai.av.root.position.set(ai.wx, 0, ai.wz);
        ai.av.bodyPivot.rotation.y = af.heading + Math.max(-0.4, Math.min(0.4, -ai.vd * 0.04));
        const aiMode = ai.spinTimer > 0 ? "spinout" : ai.boostTimer > 0 ? "kart_boost" : "drive";
        avatarApi.updateAvatarPose(ai.av, { mode: aiMode, lean: ai.vd * 0.05 }, dt, nowSec, fx);
      });

      // WebSocket 15Hz State Relay (stop sending once finished so Worker keeps state="finished")
      if (raceWs && raceWs.readyState === WebSocket.OPEN && running && !pState.finished) {
        wsSendAccum += rawDt;
        if (wsSendAccum >= 0.066) {
          wsSendAccum = 0;
          raceWs.send(JSON.stringify({
            action: "race_state",
            x: Number(pState.wx.toFixed(2)),
            y: Number(playerTotalDist.toFixed(1)),
            z: Number(pState.wz.toFixed(2)),
            yaw: Number(playerAv.bodyPivot.rotation.y.toFixed(2)),
            speed: Number(pState.speed.toFixed(1)),
            pose: pMode,
            vehicle: selectedVeh
          }));
        }
      }
      remoteRacers.forEach((rm, cid) => {
        const isActiveInRace = !running || pState.finished || activeRaceCids.size === 0 || activeRaceCids.has(cid);
        rm.av.root.visible = isActiveInRace;
        if (!isActiveInRace) return;
        const leadS = remoteLeadSec(rm, perfNow);
        remoteTarget.set(rm.x + (rm.vx || 0) * leadS, 0, rm.z + (rm.vz || 0) * leadS);
        if (rm.av.root.position.distanceToSquared(remoteTarget) > 100) {
          rm.av.root.position.copy(remoteTarget);
        } else {
          rm.av.root.position.lerp(remoteTarget, Math.min(1, rawDt * 14));
        }
        const yawDiff = Math.atan2(Math.sin(rm.yaw - rm.av.bodyPivot.rotation.y), Math.cos(rm.yaw - rm.av.bodyPivot.rotation.y));
        rm.av.bodyPivot.rotation.y += yawDiff * Math.min(1, rawDt * 14);
        avatarApi.updateAvatarPose(rm.av, { mode: rm.pose === "kart_boost" ? "kart_boost" : rm.pose === "spinout" ? "spinout" : "drive" }, dt, nowSec, fx);

        // Real 2D kart-to-kart side bounce against actively racing multiplayer opponents only
        if (running && countdown <= 0 && !pState.finished && rm.lobbyState !== "lobby" && rm.lobbyState !== "ready") {
          const rx = rm.av.root.position.x;
          const rz = rm.av.root.position.z;
          const dx = pState.wx - rx;
          const dz = pState.wz - rz;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.001 && dist < 1.55) {
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = 1.55 - dist;
            pState.wx += nx * overlap * 0.65;
            pState.wz += nz * overlap * 0.65;
            if (pState.bumpCd <= 0) {
              const pPush = pState.shieldTimer > 0 ? 3.5 : 9.2;
              pState.vx += nx * pPush;
              pState.vz += nz * pPush;
              pState.bumpCd = 0.22;
              sfx.tone(240, 125, 0.10, "triangle", 0.06);
              fx.spawnBoostSpark(new THREE.Vector3((pState.wx + rx) * 0.5, 0.6, (pState.wz + rz) * 0.5), 0x2dd4bf);
            }
          }
        }
      });

      // Live Rank & Telemetry HUD (finished racers ranked by finish time first, then by distance)
      const rkInfo = computeArcadeRank();
      const boostPct = Math.max(0, Math.min(100, Math.round(pState.boostGauge)));
      if (hudSpeedEl) hudSpeedEl.textContent = `${Math.round(pState.speed * 5.2)} km/h`;
      if (hudBoostEl) hudBoostEl.textContent = `N2O ${boostPct}%`;
      const boostFillEl = document.getElementById("arcade-boost-fill");
      if (boostFillEl) boostFillEl.style.width = `${boostPct}%`;
      if (hudRankEl) {
        hudRankEl.textContent = `${rkInfo.rank}/${rkInfo.total}위`;
        hudRankEl.classList.toggle("rank-1", rkInfo.rank === 1);
      }
      if (running && countdown <= 0 && !pState.finished && elapsed > 1.5) {
        if (prevLiveRank > 0 && rkInfo.rank < prevLiveRank && nowSec - lastOvertakeSec >= 1.8) {
          lastOvertakeSec = nowSec;
          showRaceCallout(`▲ ${rkInfo.rank}위 추월!`, "primary");
          sfx.tone(660, 880, 0.08, "triangle", 0.04);
        }
        prevLiveRank = rkInfo.rank;
      }
      if (hudLapEl) hudLapEl.textContent = `LAP ${Math.min(TOTAL_LAPS, pState.lap)}/${TOTAL_LAPS}`;
      if (hudTimerEl) hudTimerEl.textContent = `${elapsed.toFixed(2)}s`;

      // Animate Boost Pad Chevrons
      padTex.offset.y = -(nowSec * 1.8) % 1;

      // Lobby 3D Kart Showcase Orbit vs Dynamic Chase Camera + Drift Banking
      const postRaceLobbyOpen = Boolean(pState.finished && lobbyCardEl && lobbyCardEl.classList.contains("open"));
      if (!running || postRaceLobbyOpen) {
        const orbitAng = pState.heading + Math.PI + Math.sin(nowSec * 0.45) * 0.65;
        const camDesired = new THREE.Vector3(
          pState.wx + Math.sin(orbitAng) * 5.6,
          2.35,
          pState.wz + Math.cos(orbitAng) * 5.6
        );
        const lookDesired = new THREE.Vector3(pState.wx, 1.05, pState.wz);
        camera.up.set(0, 1, 0);
        setSpeedLines("arcade-speedlines", 0);
        if (Math.abs(camera.fov - 56) > 0.1) {
          camera.fov += (56 - camera.fov) * Math.min(1, dt * 5);
          camera.updateProjectionMatrix();
        }
        if (!camInited) {
          camPosCur.copy(camDesired);
          camLookCur.copy(lookDesired);
          camInited = true;
        } else {
          camPosCur.lerp(camDesired, Math.min(1, dt * 4.5));
          camLookCur.lerp(lookDesired, Math.min(1, dt * 5.5));
        }
        camera.position.copy(camPosCur);
        camera.lookAt(camLookCur);
      } else {
        const targetFov = pState.boostTimer > 0 ? 74 : (pState.miniTurboTimer > 0 ? 68 : 62);
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
          camera.updateProjectionMatrix();
        }
        const camDesired = new THREE.Vector3(
          pState.wx - pFwdX * 7.8 + pRightX * (pState.driftAngle * 1.8),
          3.65,
          pState.wz - pFwdZ * 7.8 + pRightZ * (pState.driftAngle * 1.8)
        );
        const lookDesired = new THREE.Vector3(
          pState.wx + pFwdX * 11.5,
          1.15,
          pState.wz + pFwdZ * 11.5
        );
        if (!camInited) {
          camPosCur.copy(camDesired);
          camLookCur.copy(lookDesired);
          camInited = true;
        } else {
          camPosCur.lerp(camDesired, Math.min(1, dt * 9.5));
          camLookCur.lerp(lookDesired, Math.min(1, dt * 11.0));
        }
        const bankTilt = Math.max(-0.04, Math.min(0.04, -pState.driftAngle * 0.085));
        camera.up.set(pRightX * bankTilt, 1, pRightZ * bankTilt).normalize();
        camera.position.copy(camPosCur);
        camera.lookAt(camLookCur);
        // Speed feel: streak overlay + light shake while N2O boost / mini-turbo is active
        const speedLv = pState.finished ? 0 : (pState.boostTimer > 0 ? 2 : (pState.miniTurboTimer > 0 ? 1 : 0));
        setSpeedLines("arcade-speedlines", speedLv);
        if (speedLv > 0 && !prefersReducedMotion()) {
          const sh = speedLv === 2 ? 0.08 : 0.04;
          camera.position.x += (Math.random() - 0.5) * sh;
          camera.position.y += (Math.random() - 0.5) * sh * 0.6;
        }
      }

      updatables.forEach((u) => { if (u && typeof u.update === "function") u.update(dt, nowSec); });
      fx.update(dt);
      if (kit.cloudMesh) kit.cloudMesh.material.map.offset.x = (nowSec * 0.006) % 1;

      miniAccum += dt;
      if (miniAccum >= 0.08) {
        miniAccum = 0;
        drawCircuitMinimap();
      }

      renderer.render(scene, camera);
    }

    const onDrawerRestart = () => {
      const dr = document.getElementById("arcade-settings-drawer");
      if (dr) dr.classList.remove("open");
      onOfflinePractice();
      resetArcadeRun(true, 0, 3.0, undefined, true);
    };
    if (drawerRestartBtn) drawerRestartBtn.addEventListener("click", onDrawerRestart);

    // Auto-join default Waiting Room on launch so players can click READY together immediately
    connectRaceRoom(currentRoomCode);
    rafId = requestAnimationFrame(stepArcade);

    arcadeCleanup = () => {
      disposed = true;
      if (rematchTimer) { clearTimeout(rematchTimer); rematchTimer = null; }
      if (lapBannerTimer) { clearTimeout(lapBannerTimer); lapBannerTimer = null; }
      if (calloutTimer) { clearTimeout(calloutTimer); calloutTimer = null; }
      clearPingTimers();
      if (rafId) cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointerdown", onSteerDown);
      window.removeEventListener("pointermove", onSteerMove);
      window.removeEventListener("pointerup", onSteerUp);
      window.removeEventListener("pointercancel", onSteerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearArcadeInputs);
      document.removeEventListener("visibilitychange", onArcadeVisibility);
      if (lobbyNameForm) lobbyNameForm.removeEventListener("submit", onLobbyNameSubmit);
      if (lobbyChatForm) lobbyChatForm.removeEventListener("submit", onLobbyChatSubmit);
      if (startBtn) startBtn.removeEventListener("click", toggleLocalReady);
      if (lobbyReadyBtn) lobbyReadyBtn.removeEventListener("click", toggleLocalReady);
      if (lobbyForceStartBtn) lobbyForceStartBtn.removeEventListener("click", onForceStartReady);
      if (lobbyOfflineBtn) lobbyOfflineBtn.removeEventListener("click", onOfflinePractice);
      if (drawerRestartBtn) drawerRestartBtn.removeEventListener("click", onDrawerRestart);
      if (wsBtn) wsBtn.removeEventListener("click", onWsJoin);
      if (hudItemBtn) hudItemBtn.removeEventListener("click", useBoosterOrItem);
      if (activeArcadeSetVehicle === setLocalVehicle) activeArcadeSetVehicle = null;
      touchHandlers.forEach(({ btn, down, up }) => {
        btn.removeEventListener("pointerdown", down);
        btn.removeEventListener("pointerup", up);
        btn.removeEventListener("pointercancel", up);
        btn.removeEventListener("pointerleave", up);
      });
      if (raceWs) { try { raceWs.close(); } catch (_) {} raceWs = null; }
      bananas.forEach((b) => { scene.remove(b.mesh); });
      bananas.length = 0;
      avatarApi.disposeAvatar(playerAv, scene);
      aiRacers.forEach((ai) => avatarApi.disposeAvatar(ai.av, scene));
      remoteRacers.forEach((rm) => avatarApi.disposeAvatar(rm.av, scene));
      updatables.forEach((u) => { if (u && typeof u.dispose === "function") u.dispose(); });
      fx.dispose();
      sfx.dispose();
      if (activeArcadeKit === kit) activeArcadeKit = null;
      kit.dispose();
    };
  }

  function updateSaveBanner() {
    const el = document.getElementById("race-save-banner");
    if (!el) return;
    el.textContent = raceState.saveStatus;
    el.style.display = raceState.saveStatus ? "block" : "none";
  }

  function renderHistorySection() {
    const wrap = document.getElementById("race-history-list");
    if (!wrap) return;

    const noticeHtml = raceState.historyNotice
      ? `<div class="admin-banner err" style="margin-bottom:12px;">${esc(raceState.historyNotice)}</div>`
      : "";

    if (!raceState.history || raceState.history.length === 0) {
      wrap.innerHTML = `${noticeHtml}<div class="race-empty-history">아직 저장된 경기 기록이 없습니다. START 버튼을 눌러 첫 레이스를 시작해 보세요!</div>`;
      return;
    }

    wrap.innerHTML =
      noticeHtml +
      raceState.history
        .map((rec) => {
          const ranks = Array.isArray(rec.rankings) ? rec.rankings : [];
          const pickedList = ranks.filter((r) => r.isPicked);
          const previewList = pickedList.length > 0 ? pickedList : ranks.slice(0, 3);
          const expanded = raceState.expandedHistoryIds.has(rec.id);
          const pf = isPhotoFinishRecord(ranks);
          return `
            <div class="race-history-card">
              <div class="race-history-head">
                <div>
                  <div class="race-history-title">
                    ${esc(rec.title)}
                    ${pf ? `<span class="race-pf-badge">PHOTO FINISH</span>` : ""}
                  </div>
                  <div class="race-history-meta mono">${esc(formatTimestamp(rec.createdAt))} · ${ranks.length}명 참가</div>
                </div>
                <div class="race-history-actions">
                  <button type="button" class="filter-btn" data-race-png-hist="${esc(rec.id)}">시상식 PNG</button>
                  <button type="button" class="filter-btn" data-race-toggle-hist="${esc(rec.id)}">${
                    expanded ? "접기" : "전체 순위"
                  }</button>
                  <button type="button" class="filter-btn danger" data-race-del-hist="${esc(rec.id)}">삭제</button>
                </div>
              </div>
              <div class="race-podium-pills">
                ${previewList
                  .map(
                    (r) =>
                      `<span class="race-podium-pill ${r.isPicked ? "picked" : `rank-${r.rank}`}">${
                        r.isPicked ? "당첨 · " : ""
                      }${r.rank}등 <strong>${esc(r.nameKo || r.nameEn)}</strong> <span class="mono">${Number(
                        r.finishTime || 0
                      ).toFixed(2)}s</span></span>`
                  )
                  .join("")}
              </div>
              ${
                expanded
                  ? `<div class="race-full-rank-list">
                      ${ranks
                        .map(
                          (r) => `
                          <div class="race-full-rank-row ${r.isPicked ? "picked" : ""}">
                            <span class="mono race-rk-num">${r.rank}등</span>
                            <span class="race-rk-name">${esc(r.nameKo || r.nameEn)} ${
                              r.isPicked ? `<span class="race-picked-tag">당첨</span>` : ""
                            }</span>
                            <span class="mono race-rk-stats">부스트 ${r.boosts || 0} · 넘어짐 ${r.trips || 0}</span>
                            <span class="mono race-rk-time">${Number(r.finishTime || 0).toFixed(2)}s${
                              r.rank > 1 && r.gapSec != null ? ` (+${Number(r.gapSec).toFixed(2)}s)` : ""
                            }</span>
                          </div>
                        `
                        )
                        .join("")}
                    </div>`
                  : ""
              }
            </div>
          `;
        })
        .join("");

    wrap.querySelectorAll("[data-race-png-hist]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-race-png-hist");
        const rec = raceState.history.find((x) => x.id === id);
        if (rec) generateCeremonyPng(rec);
      });
    });

    wrap.querySelectorAll("[data-race-toggle-hist]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-race-toggle-hist");
        if (!id) return;
        if (raceState.expandedHistoryIds.has(id)) raceState.expandedHistoryIds.delete(id);
        else raceState.expandedHistoryIds.add(id);
        renderHistorySection();
      });
    });

    wrap.querySelectorAll("[data-race-del-hist]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-race-del-hist");
        if (id) deleteRaceRecord(id);
      });
    });
  }

  function renderStatsSection() {
    const wrap = document.getElementById("race-stats-box");
    if (!wrap) return;
    const history = Array.isArray(raceState.history) ? raceState.history : [];
    if (history.length === 0) {
      wrap.innerHTML = `<div class="race-empty-history">누적 통계는 1회 이상 레이스를 완료하면 집계됩니다.</div>`;
      return;
    }

    const byName = {};
    history.forEach((rec) => {
      const ranks = Array.isArray(rec.rankings) ? rec.rankings : [];
      const total = ranks.length;
      ranks.forEach((r) => {
        const key = String(r.nameKo || r.nameEn || "").trim();
        if (!key) return;
        if (!byName[key]) {
          byName[key] = { name: key, races: 0, wins: 0, lasts: 0, picked: 0, boosts: 0, trips: 0 };
        }
        const s = byName[key];
        s.races += 1;
        if (r.rank === 1) s.wins += 1;
        if (r.rank === total) s.lasts += 1;
        if (r.isPicked) s.picked += 1;
        s.boosts += Number(r.boosts) || 0;
        s.trips += Number(r.trips) || 0;
      });
    });

    const rows = Object.values(byName).sort((a, b) => b.picked - a.picked || b.wins - a.wins || b.races - a.races);
    const topWinner = rows.slice().sort((a, b) => b.wins - a.wins)[0];
    const topPicked = rows.slice().sort((a, b) => b.picked - a.picked)[0];
    const topTrip = rows.slice().sort((a, b) => b.trips - a.trips)[0];
    const topBoost = rows.slice().sort((a, b) => b.boosts - a.boosts)[0];

    wrap.innerHTML = `
      <div class="race-stat-highlights">
        ${topWinner && topWinner.wins > 0 ? `<span class="race-stat-pill is-winner">최다 1등: <strong>${esc(topWinner.name)}</strong> (${topWinner.wins}회)</span>` : ""}
        ${topPicked && topPicked.picked > 0 ? `<span class="race-stat-pill picked">최다 당첨: <strong>${esc(topPicked.name)}</strong> (${topPicked.picked}회)</span>` : ""}
        ${topTrip && topTrip.trips > 0 ? `<span class="race-stat-pill">최다 넘어짐: <strong>${esc(topTrip.name)}</strong> (${topTrip.trips}회)</span>` : ""}
        ${topBoost && topBoost.boosts > 0 ? `<span class="race-stat-pill">최다 부스트: <strong>${esc(topBoost.name)}</strong> (${topBoost.boosts}회)</span>` : ""}
      </div>
      <div class="race-stats-grid">
        ${rows
          .map(
            (s) => `
          <div class="race-stat-row">
            <span class="race-stat-name">${esc(s.name)}</span>
            <span class="mono race-stat-vals">출전 ${s.races} · 1등 ${s.wins} · 당첨 ${s.picked} · B${s.boosts} · T${s.trips}</span>
          </div>
        `
          )
          .join("")}
      </div>
    `;
  }

  function renderDrawResultsSlot() {
    const slot = document.getElementById("race-results-slot");
    if (!slot) return;
    if (raceState.gameMode !== "draw" || raceState.phase !== "finished" || !raceState.finishOrder.length) {
      slot.innerHTML = "";
      return;
    }
    const finishedPf =
      raceState.lastFinishedRecord && isPhotoFinishRecord(raceState.lastFinishedRecord.rankings);
    const pickedRunners = raceState.finishOrder.filter((r) => r.isPicked);
    const topThree = raceState.finishOrder.slice(0, 3);

    slot.innerHTML = `
      <div class="admin-card race-results-card">
        <div class="race-results-head">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
            <h2 class="admin-sec-title" style="margin:0;">경기 최종 순위 · ${esc(raceState.raceTitle)}</h2>
            ${finishedPf ? `<span class="race-pf-badge">PHOTO FINISH!</span>` : ""}
          </div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
            <button type="button" class="sim-btn race-btn-primary" id="race-download-png-btn">시상식 사진 저장 (PNG)</button>
          </div>
        </div>
        <div class="race-save-banner" id="race-save-banner" style="${
          raceState.saveStatus ? "" : "display:none;"
        }">${esc(raceState.saveStatus)}</div>

        <div class="race-result-summary-grid">
          <div class="race-result-highlight is-picked">
            <div class="race-rh-kicker mono">${raceState.pickMode === "bottom" ? "SELECTED · 당첨 확정 (하위)" : "SELECTED · 당첨 확정 (상위)"}</div>
            <div class="race-rh-chips">
              ${pickedRunners
                .map(
                  (r) => `
                  <span class="race-rh-person is-picked">
                    <img src="${esc(r.photo)}" alt="${esc(r.nameKo)}">
                    <span><strong>${esc(r.nameKo)}</strong> <span class="mono">${r.rank}등</span></span>
                  </span>`
                )
                .join("")}
            </div>
          </div>
          <div class="race-result-highlight is-podium">
            <div class="race-rh-kicker mono">PODIUM · TOP ${topThree.length}</div>
            <div class="race-rh-chips">
              ${topThree
                .map(
                  (r) => `
                  <span class="race-rh-person rank-${r.rank}">
                    <span class="mono race-rh-rank">${r.rank}위</span>
                    <span><strong>${esc(r.nameKo)}</strong> <span class="mono">${r.finishTime.toFixed(2)}s</span></span>
                  </span>`
                )
                .join("")}
            </div>
          </div>
        </div>

        <div class="race-rank-table">
          ${raceState.finishOrder
            .map(
              (r) => `
              <div class="race-rank-row rank-${r.rank} ${r.isPicked ? "picked" : ""}">
                <div class="race-rank-pos mono">${r.rank}등</div>
                <div class="race-rank-runner">
                  <img src="${esc(r.photo)}" alt="${esc(r.nameKo)}">
                  <div>
                    <div class="race-rank-name">${esc(r.nameKo)} ${
                      r.isPicked ? `<span class="race-picked-tag">당첨</span>` : ""
                    }</div>
                    <div class="race-rank-en">${esc(r.nameEn)}</div>
                  </div>
                </div>
                <div class="race-rank-events mono">부스트 ${r.boosts} · 넘어짐 ${r.trips}</div>
                <div class="race-rank-time mono">
                  ${r.finishTime.toFixed(2)}s
                  ${r.rank > 1 ? `<span class="race-gap-sub">(+${Number(r.gapSec || 0).toFixed(2)}s)</span>` : ""}
                </div>
              </div>
            `
            )
            .join("")}
        </div>
      </div>
    `;

    const dlBtn = document.getElementById("race-download-png-btn");
    if (dlBtn && raceState.lastFinishedRecord) {
      dlBtn.addEventListener("click", () => {
        generateCeremonyPng(raceState.lastFinishedRecord);
      });
    }
  }

  function renderAll() {
    if (!activeRoot) return;
    disposeRace3D(raceState.phase === "finished");
    const isBusy = raceState.phase === "countdown" || raceState.phase === "running";
    const selCount = raceState.selectedIds.size;

    const isArcade = raceState.gameMode === "arcade";
    const fsLabel = document.fullscreenElement ? "창모드" : "전체화면";
    const gfxLabel =
      window.YHIHCore && window.YHIHCore.getGraphicsQuality && window.YHIHCore.getGraphicsQuality() === "low"
        ? "그래픽: 가벼움"
        : "그래픽: PBR";

    if (isArcade) {
      activeRoot.className = "race-immersive-root";
      document.body.classList.add("pg-immersive-active");
      const vp = document.querySelector('meta[name="viewport"]');
      if (vp) vp.setAttribute("content", "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover");
      const kartList = [
        { id: "kart", name: "DI연습카트" },
        { id: "scooter", name: "전동 킥보드" },
        { id: "toilet", name: "똥이 들어있는 변기" },
        { id: "rocket_chair", name: "로켓 연구실 바퀴의자" }
      ];
      if (!kartList.some((k) => k.id === raceState.arcadeVehicle)) {
        raceState.arcadeVehicle = "kart";
      }
      activeRoot.innerHTML = `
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
                <span class="race-tel-lap" id="arcade-hud-lap">LAP 1/2</span>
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
            <select id="arcade-vehicle-sel">
              ${kartList
                .map(
                  (v) =>
                    `<option value="${esc(v.id)}" ${(raceState.arcadeVehicle || "kart") === v.id ? "selected" : ""}>${esc(v.name)}</option>`
                )
                .join("")}
            </select>
            <label for="arcade-room-input">실시간 멀티 방 코드</label>
            <div class="race-drawer-room-row">
              <input type="text" id="arcade-room-input" maxlength="24" value="${esc(raceState.arcadeRoomCode)}" placeholder="lab1" spellcheck="false">
              <button type="button" class="pg-hud-btn race-btn-primary" id="arcade-ws-join-btn">접속</button>
            </div>
            <div class="mono race-drawer-status" id="arcade-ws-status">오프라인 (AI 대전)</div>
            <button type="button" class="pg-hud-btn race-btn-subtle" id="arcade-drawer-restart-btn" style="width:100%;margin-bottom:10px;border-radius:10px;">혼자 다시 출발 (AI 연습)</button>
            <div class="race-drawer-utils">
              <button type="button" class="pg-hud-btn" id="race-gfx-btn">${gfxLabel}</button>
              <button type="button" class="pg-hud-btn" id="race-fs-btn">${fsLabel}</button>
              <button type="button" class="pg-hud-btn" id="race-sfx-btn">${raceState.muted ? "BGM·SFX Off" : "BGM·SFX On"}</button>
            </div>
          </div>

          <div class="race-lobby-card" id="arcade-lobby-card" role="dialog" aria-label="레이스 대기룸">
            <div class="race-lobby-head">
              <div class="race-lobby-head-text">
                <div class="race-lobby-title" id="arcade-lobby-title">대기룸 · ${esc(raceState.arcadeRoomCode || "lab1")}</div>
                <div class="race-lobby-sub" id="arcade-lobby-sub">실시간 대기룸 연결 중...</div>
              </div>
              <button type="button" class="pg-hud-btn race-lobby-solo-btn" id="arcade-lobby-offline-btn">혼자 연습</button>
            </div>
            <div class="race-lobby-list" id="arcade-lobby-list"></div>
            <form id="arcade-lobby-name-form" class="race-lobby-inline-form" autocomplete="off">
              <label for="arcade-lobby-name-input" class="race-lobby-field-lbl">이름</label>
              <input type="text" id="arcade-lobby-name-input" maxlength="24" placeholder="닉네임 입력" autocomplete="off" spellcheck="false">
              <button type="submit" class="pg-hud-btn race-btn-subtle">변경</button>
            </form>
            <div class="race-lobby-kart-picker" id="arcade-lobby-kart-picker" role="group" aria-label="카트 선택">
              ${kartList
                .map(
                  (v) =>
                    `<button type="button" class="pg-hud-btn arcade-lobby-kart-btn ${(raceState.arcadeVehicle || "kart") === v.id ? "is-selected" : ""}" data-kart-id="${esc(v.id)}">${esc(v.name)}</button>`
                )
                .join("")}
            </div>
            <div id="arcade-lobby-chat-wrap" class="race-lobby-chat">
              <div id="arcade-lobby-chat-log" class="race-lobby-chat-log" aria-live="polite"></div>
              <form id="arcade-lobby-chat-form" class="race-lobby-inline-form" autocomplete="off">
                <input type="text" id="arcade-lobby-chat-input" maxlength="140" placeholder="대기방 채팅..." autocomplete="off">
                <button type="submit" class="pg-hud-btn race-btn-primary" id="arcade-lobby-chat-send">전송</button>
              </form>
            </div>
            <div class="race-lobby-actions">
              <button type="button" class="pg-hud-btn race-lobby-ready-btn" id="arcade-ready-btn">준비 완료 (READY)</button>
              <button type="button" class="pg-hud-btn race-lobby-force-btn" id="arcade-force-start-btn" style="display:none;">준비된 인원만 바로 출발</button>
            </div>
          </div>

          <canvas id="arcade-minimap" class="race-arcade-minimap" width="120" height="120" aria-hidden="true"></canvas>

          <div id="arcade-callout" class="race-callout-pill" aria-live="polite"></div>
          <div id="arcade-overlay-msg" class="race-overlay-banner" aria-live="assertive"></div>

          <div class="race-fs-bottom">
            <div class="race-fs-start-row">
              <button type="button" class="pg-hud-btn race-btn-primary race-start-pill" id="arcade-start-btn">혼자 바로 출발 (AI)</button>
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

      bindEvents();
      initArcadeRace3D();
      return;
    }

    activeRoot.className = "container race-shell";
    document.body.classList.remove("pg-immersive-active");
    const vpRestore = document.querySelector('meta[name="viewport"]');
    if (vpRestore) vpRestore.setAttribute("content", "width=device-width, initial-scale=1.0, viewport-fit=cover");
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }

    if (raceState.phase === "setup") {
      initRunnersFromSelection();
    }

    activeRoot.innerHTML = `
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
          <button type="button" class="filter-btn" id="race-gfx-btn">${gfxLabel}</button>
          <button type="button" class="filter-btn" id="race-sfx-btn">${raceState.muted ? "BGM·SFX Off" : "BGM·SFX On"}</button>
          <button type="button" class="filter-btn" id="pg-back-to-hub">&larr; 나가기</button>
        </div>
      </div>

      <div class="admin-card race-setup-card">
        <div class="race-setup-row">
          <div class="admin-field" style="flex:1; min-width:210px;">
            <label for="race-title-input">경기 이름 (기록·시상식 PNG용)</label>
            <input type="text" id="race-title-input" maxlength="120" value="${esc(raceState.raceTitle)}" ${
              isBusy ? "disabled" : ""
            }>
          </div>
          <div class="admin-field" style="min-width:175px;">
            <label for="race-pick-mode">당첨 기준</label>
            <select id="race-pick-mode" ${isBusy ? "disabled" : ""}>
              <option value="bottom" ${raceState.pickMode === "bottom" ? "selected" : ""}>꼴찌부터 당첨 (시험감독)</option>
              <option value="top" ${raceState.pickMode === "top" ? "selected" : ""}>1등부터 당첨 (우선권)</option>
            </select>
          </div>
          <div class="admin-field" style="min-width:110px;">
            <label for="race-pick-count">선발 인원</label>
            <select id="race-pick-count" ${isBusy ? "disabled" : ""}>
              ${[1, 2, 3, 4, 5]
                .map((n) => `<option value="${n}" ${Number(raceState.pickCount) === n ? "selected" : ""}>${n}명</option>`)
                .join("")}
            </select>
          </div>
        </div>

        <div class="race-quick-row">
          <div class="race-roster-head" style="margin:0;">
            <span>참가 선수 선택 (<strong id="race-sel-count">${selCount}</strong> / ${raceState.roster.length}명)</span>
            <span class="race-roster-hint">· 랜덤 부스트·넘어짐 이벤트 자동 발생</span>
          </div>
          <div class="race-quick-btns">
            <button type="button" class="filter-btn race-sel-all-btn" id="race-sel-all" ${isBusy ? "disabled" : ""}>전체 선택</button>
            <button type="button" class="filter-btn" id="race-sel-grad" ${isBusy ? "disabled" : ""}>대학원생만</button>
            <button type="button" class="filter-btn" id="race-sel-none" ${isBusy ? "disabled" : ""}>전체 해제</button>
            <button type="button" class="sim-btn race-start-cta" id="race-start-btn" ${
              isBusy || selCount < 2 ? "disabled" : ""
            }>${
              raceState.phase === "running"
                ? "레이스 진행 중..."
                : raceState.phase === "countdown"
                ? "카운트다운..."
                : selCount < 2
                ? "START (2명 이상 선택)"
                : raceState.phase === "finished"
                ? `다시 달리기 (${selCount}명)`
                : `START (${selCount}명 레이스 시작)`
            }</button>
          </div>
        </div>

        <div class="race-roster-grid" role="group" aria-label="참가 선수 명단">
          ${raceState.roster
            .map((m) => {
              const checked = raceState.selectedIds.has(m.id);
              return `
                <button
                  type="button"
                  class="race-member-chip ${checked ? "selected" : ""}"
                  data-race-member="${esc(m.id)}"
                  aria-pressed="${checked ? "true" : "false"}"
                  ${isBusy ? "disabled" : ""}
                >
                  <img src="${esc(m.photo)}" alt="${esc(m.nameKo)}" loading="lazy">
                  <span class="race-chip-name">${esc(m.nameKo)}</span>
                  <span class="race-chip-check" aria-hidden="true"></span>
                </button>
              `;
            })
            .join("")}
        </div>
      </div>

      <div class="admin-card race-arena-card">
        <div class="race-arena-hud">
          <div class="race-hud-left">
            <span class="race-timer-badge mono" id="race-timer-val">${raceState.elapsed.toFixed(1)}s</span>
            <button type="button" class="race-ff-btn ${raceState.fastForward ? "active" : ""}" id="race-ff-btn">${
              raceState.fastForward ? "2.5x 가속 중" : "2.5x 가속 (Space)"
            }</button>
            <span class="race-spurt-pill" id="race-spurt-pill" style="display:none;">LAST SPURT</span>
          </div>
          <div class="race-hud-legend">
            <div class="race-cam-group" role="group" aria-label="카메라 시점">
              <button type="button" class="race-cam-btn ${raceState.camMode === "broadcast" ? "active" : ""}" data-race-cam="broadcast">중계뷰</button>
              <button type="button" class="race-cam-btn ${raceState.camMode === "chase" ? "active" : ""}" data-race-cam="chase">추적뷰</button>
              <button type="button" class="race-cam-btn ${raceState.camMode === "overview" ? "active" : ""}" data-race-cam="overview">전체뷰</button>
            </div>
            <span class="race-legend-item"><span class="race-legend-dot is-boost" aria-hidden="true"></span>부스트</span>
            <span class="race-legend-item"><span class="race-legend-dot is-trip" aria-hidden="true"></span>넘어짐</span>
          </div>
        </div>

        <div class="race-broadcast-strip">
          <div class="race-live-standings" id="race-live-standings" aria-live="polite"></div>
          <div class="race-progress-wrap">
            <div class="race-progress-track" aria-hidden="true"><div class="race-progress-fill" id="race-progress-fill" style="width:0%;"></div></div>
            <span class="mono race-progress-dist" id="race-progress-dist">0m / 300m</span>
          </div>
        </div>

        <div class="race-canvas-wrap">
          <canvas id="race-canvas"></canvas>
          <div class="race-speedlines" id="race-speedlines" aria-hidden="true"></div>
          <div class="race-draw-callout" id="race-draw-callout" aria-live="polite"></div>
          <div class="race-preview-hint" id="race-preview-hint" style="${
            raceState.phase === "setup" && selCount < 2 ? "display:inline-flex;" : "display:none;"
          }">${
            selCount === 1
              ? "1명 더 선택하면 START 버튼이 활성화됩니다."
              : "참가 선수를 2명 이상 고르거나 [전체 선택]을 누르면 출발선에 배치됩니다."
          }</div>
          <div class="race-countdown-overlay" id="race-countdown-overlay" style="${
            raceState.phase === "countdown" ? "display:flex;" : "display:none;"
          }">
            <div class="race-countdown-card">
              <div class="race-countdown-num" id="race-countdown-num">${raceState.countdownVal}</div>
              <div class="race-countdown-sub" id="race-countdown-sub">출발선 정렬 완료 · 잠시 후 출발합니다</div>
            </div>
          </div>
        </div>

        <div class="race-live-ticker" id="race-live-ticker">
          ${
            raceState.logs.length > 0
              ? raceState.logs
                  .slice(0, 3)
                  .map(
                    (l) =>
                      `<div class="race-log-item ${esc(l.kind)}"><span class="mono race-log-t">${esc(
                        l.time
                      )}</span><span class="mono race-log-badge">${esc(getLogKindLabel(l.kind))}</span><span class="race-log-msg">${esc(
                        l.text
                      )}</span></div>`
                  )
                  .join("")
              : selCount >= 2
              ? `<div class="race-log-item info"><span class="mono race-log-t">READY</span><span class="mono race-log-badge">GRID</span><span class="race-log-msg">${selCount}명의 선수가 311동 스타디움 출발선에 대기 중입니다. START를 눌러 주세요.</span></div>`
              : `<div class="race-log-item info"><span class="mono race-log-t">WAIT</span><span class="mono race-log-badge">GRID</span><span class="race-log-msg">위 명단에서 참가자를 선택하거나 [전체 선택]을 눌러 레이스를 준비하세요.</span></div>`
          }
        </div>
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

    bindEvents();
    updateDrawStandingsUI();
    renderDrawResultsSlot();
    renderStatsSection();
    renderHistorySection();
    initRace3DScene();
  }

  function bindEvents() {
    if (!activeRoot) return;

    activeRoot.querySelectorAll("[data-race-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMode = btn.getAttribute("data-race-mode");
        if (!nextMode || nextMode === raceState.gameMode) return;
        stopTimers();
        setFastForward(false);
        disposeRace3D();
        raceState.gameMode = nextMode;
        raceState.phase = "setup";
        if (nextMode === "arcade" && document.documentElement.requestFullscreen && !document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
        renderAll();
      });
    });

    const vehSel = document.getElementById("arcade-vehicle-sel");
    function applySelectedKart(nextKartId) {
      const nextId = VALID_ARCADE_VEHS.has(nextKartId) ? nextKartId : "kart";
      raceState.arcadeVehicle = nextId;
      saveArcadeVehicle(nextId);
      if (vehSel) vehSel.value = nextId;
      document.querySelectorAll(".arcade-lobby-kart-btn").forEach((b) => {
        const active = b.getAttribute("data-kart-id") === nextId;
        b.classList.toggle("is-selected", active);
      });
      if (typeof activeArcadeSetVehicle === "function") {
        activeArcadeSetVehicle(nextId);
      } else {
        initArcadeRace3D();
      }
    }
    if (vehSel) {
      vehSel.addEventListener("change", () => applySelectedKart(vehSel.value));
    }
    document.querySelectorAll(".arcade-lobby-kart-btn").forEach((btn) => {
      btn.addEventListener("click", () => applySelectedKart(btn.getAttribute("data-kart-id")));
    });

    const settingsBtn = document.getElementById("arcade-settings-btn");
    const settingsDrawer = document.getElementById("arcade-settings-drawer");
    const settingsClose = document.getElementById("arcade-settings-close");
    if (settingsBtn && settingsDrawer) {
      settingsBtn.addEventListener("click", () => settingsDrawer.classList.toggle("open"));
    }
    if (settingsClose && settingsDrawer) {
      settingsClose.addEventListener("click", () => settingsDrawer.classList.remove("open"));
    }

    const fsBtn = document.getElementById("race-fs-btn");
    if (fsBtn) {
      fsBtn.addEventListener("click", () => {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else {
          document.documentElement.requestFullscreen?.().catch(() => {});
        }
      });
    }

    const backBtn = document.getElementById("pg-back-to-hub");
    if (backBtn) {
      backBtn.dataset.raceBound = "1";
      backBtn.addEventListener("click", () => {
        stopTimers();
        disposeRace3D();
        if (typeof window.__dilabExitPlaygroundGame === "function") {
          window.__dilabExitPlaygroundGame();
        }
      });
    }

    const gfxBtn = document.getElementById("race-gfx-btn");
    if (gfxBtn) {
      gfxBtn.addEventListener("click", () => {
        const core = window.YHIHCore;
        if (!core || !core.getGraphicsQuality || !core.setGraphicsQuality) return;
        const next = core.getGraphicsQuality() === "low" ? "high" : "low";
        core.setGraphicsQuality(next);
        if (activeArcadeKit && activeArcadeKit.applyQuality) activeArcadeKit.applyQuality(next);
        if (scene3d && scene3d.kit && scene3d.kit.applyQuality) scene3d.kit.applyQuality(next);
        gfxBtn.textContent = next === "low" ? "그래픽: 가벼움" : "그래픽: PBR";
      });
    }

    const sfxBtn = document.getElementById("race-sfx-btn");
    if (sfxBtn) {
      sfxBtn.addEventListener("click", () => {
        raceState.muted = !raceState.muted;
        sfxBtn.textContent = raceState.muted ? "BGM·SFX Off" : "BGM·SFX On";
        if (raceState.muted) {
          pauseRaceBgmKeepIntent();
        } else if (bgmDesiredActive) {
          startRaceBgm({ restart: false, volume: bgmTargetVol, rate: bgmTargetRate });
        }
      });
    }

    const ffBtn = document.getElementById("race-ff-btn");
    if (ffBtn) {
      ffBtn.addEventListener("pointerdown", () => {
        if (raceState.phase === "running") setFastForward(true);
      });
      ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => {
        ffBtn.addEventListener(ev, () => setFastForward(false));
      });
    }

    activeRoot.querySelectorAll("[data-race-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-race-cam");
        if (!mode) return;
        raceState.camMode = mode;
        activeRoot.querySelectorAll("[data-race-cam]").forEach((b) => {
          b.classList.toggle("active", b.getAttribute("data-race-cam") === mode);
        });
      });
    });

    const titleInp = document.getElementById("race-title-input");
    if (titleInp) {
      titleInp.addEventListener("input", () => {
        raceState.raceTitle = titleInp.value;
      });
    }

    const pickModeSel = document.getElementById("race-pick-mode");
    if (pickModeSel) {
      pickModeSel.addEventListener("change", () => {
        raceState.pickMode = pickModeSel.value === "top" ? "top" : "bottom";
        updateDrawStandingsUI();
      });
    }

    const pickCntSel = document.getElementById("race-pick-count");
    if (pickCntSel) {
      pickCntSel.addEventListener("change", () => {
        raceState.pickCount = Math.max(1, Math.min(5, parseInt(pickCntSel.value, 10) || 2));
        updateDrawStandingsUI();
      });
    }

    const selGrad = document.getElementById("race-sel-grad");
    if (selGrad) {
      selGrad.addEventListener("click", () => {
        raceState.selectedIds = new Set(raceState.roster.filter((m) => m.isGrad).map((m) => m.id));
        syncSetupSelectionUI();
      });
    }

    const selAll = document.getElementById("race-sel-all");
    if (selAll) {
      selAll.addEventListener("click", () => {
        raceState.selectedIds = new Set(raceState.roster.map((m) => m.id));
        syncSetupSelectionUI();
      });
    }

    const selNone = document.getElementById("race-sel-none");
    if (selNone) {
      selNone.addEventListener("click", () => {
        raceState.selectedIds = new Set();
        syncSetupSelectionUI();
      });
    }

    activeRoot.querySelectorAll("[data-race-member]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-race-member");
        if (!id) return;
        if (raceState.selectedIds.has(id)) raceState.selectedIds.delete(id);
        else raceState.selectedIds.add(id);
        syncSetupSelectionUI();
      });
    });

    const startBtn = document.getElementById("race-start-btn");
    if (startBtn) {
      startBtn.addEventListener("click", startCountdownAndRace);
    }
  }

  window.disposeDILabProctorRace = function disposeDILabProctorRace() {
    stopTimers();
    setFastForward(false);
    stopRaceBgm(0);
    unbindGlobalKeyListeners();
    disposeRace3D();
    activeRoot = null;
  };

  window.initDILabProctorRace = function initDILabProctorRace(rootEl, opts) {
    stopTimers();
    setFastForward(false);
    disposeRace3D();
    activeRoot = rootEl;
    bindGlobalKeyListeners();
    if (opts && Array.isArray(opts.npcs)) {
      cachedNpcs = opts.npcs;
    }
    const freshRoster = buildLabRoster(cachedNpcs);
    raceState.roster = freshRoster;
    raceState.selectedIds = new Set();
    raceState.runners = [];
    raceState.gameMode = "arcade";
    raceState.phase = "setup";
    renderAll();
    loadHistoryFromRemote();
  };
})();
