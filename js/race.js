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
      window.LAB_DATA && window.LAB_DATA.adminConfig && window.LAB_DATA.adminConfig.oauthRelayUrl
        ? window.LAB_DATA.adminConfig.oauthRelayUrl
        : "https://dilab-oauth.pages.dev";
    return `${relay.replace(/\/+$/, "")}/race`;
  }

  function readStoredToken() {
    try {
      return window.localStorage.getItem("dilab_gh_token") || window.sessionStorage.getItem("dilab_gh_token") || "";
    } catch (_) {
      return "";
    }
  }

  function esc(str) {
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

  const RACE_WS_ORIGIN = "wss://yhih-multiplayer.core-deck.workers.dev";
  const raceState = {
    gameMode: "arcade", // arcade (카트·테일즈런너 직접 조작) | draw (30초 빠른 시험감독 뽑기)
    arcadeVehicle: "", // "" (도보) | "bike" | "scooter" | "rocket_chair"
    arcadeRoomCode: "lab1",
    arcadeWsConnected: false,
    arcadeStatus: "",
    phase: "setup", // setup | countdown | running | finished
    roster: [],
    selectedIds: new Set(),
    raceTitle: "Run for Free! 시험감독 결정전",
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
    saving: false
  };

  let activeRoot = null;
  let cachedNpcs = null;
  let rafId = null;
  let countdownTimer = null;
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
  }

  async function loadHistoryFromRemote() {
    raceState.history = readLocalHistory();
    try {
      const res = await fetch(getRaceEndpoint(), { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (json && Array.isArray(json.results)) {
        raceState.history = json.results;
        writeLocalHistory(json.results);
        if (activeRoot && document.body.contains(activeRoot) && raceState.phase !== "running") {
          renderHistorySection();
          renderStatsSection();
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
      const res = await fetch(getRaceEndpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
    try {
      const res = await fetch(getRaceEndpoint(), {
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
    ctx.fillStyle = "#38bdf8";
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
      ctx.fillStyle = "#0d9488";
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
    ctx.fillText("🏆 TOP 3 명예의 전당  &  🗑 꼴등 쓰레기통 입성식", 52, 152);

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

      ctx.fillStyle = r.rank <= 3 ? "#0284c7" : r.isPicked ? "#be123c" : "#475569";
      ctx.font = "700 13px 'JetBrains Mono', monospace";
      ctx.textAlign = "left";
      ctx.fillText(`${r.rank}등`, 756, ry + rowH * 0.62);

      ctx.fillStyle = "#0f2537";
      ctx.font = "700 13.5px 'Noto Sans KR', sans-serif";
      ctx.fillText(String(r.nameKo || r.nameEn).slice(0, 10), 806, ry + rowH * 0.62);

      if (r.isPicked) {
        ctx.fillStyle = "#be123c";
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
      ctx.fillText(`⚡${r.boosts || 0} 💥${r.trips || 0}`, 1066, ry + rowH * 0.62);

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

  function pushCommentary(text, kind) {
    const timeLabel = `${raceState.elapsed.toFixed(1)}s`;
    raceState.logs.unshift({ time: timeLabel, text, kind: kind || "info" });
    if (raceState.logs.length > 14) raceState.logs.length = 14;
    const ticker = document.getElementById("race-live-ticker");
    if (ticker) {
      ticker.innerHTML = raceState.logs
        .slice(0, 4)
        .map(
          (l) =>
            `<div class="race-log-item ${esc(l.kind)}"><span class="mono race-log-t">${esc(
              l.time
            )}</span><span>${esc(l.text)}</span></div>`
        )
        .join("");
    }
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
  }

  function startCountdownAndRace() {
    if (raceState.selectedIds.size < 2) return;
    stopTimers();
    const titleInp = document.getElementById("race-title-input");
    if (titleInp) {
      raceState.raceTitle = titleInp.value.trim() || "Run for Free! 시험감독 결정전";
    }
    initRunnersFromSelection();
    raceState.phase = "countdown";
    raceState.countdownVal = 3;
    renderAll();
    playTone(520, 0.12, "triangle", 0.08);

    countdownTimer = setInterval(() => {
      raceState.countdownVal -= 1;
      const cdEl = document.getElementById("race-countdown-num");
      if (raceState.countdownVal > 0) {
        if (cdEl) cdEl.textContent = String(raceState.countdownVal);
        playTone(520, 0.12, "triangle", 0.08);
      } else if (raceState.countdownVal === 0) {
        if (cdEl) cdEl.textContent = "GO!";
        playTone(880, 0.24, "triangle", 0.11);
      } else {
        clearInterval(countdownTimer);
        countdownTimer = null;
        raceState.phase = "running";
        const overlay = document.getElementById("race-countdown-overlay");
        if (overlay) overlay.style.display = "none";
        const startBtn = document.getElementById("race-start-btn");
        if (startBtn) startBtn.textContent = "레이스 진행 중...";
        pushCommentary("🏁 출발! 30초 3D 스타디움 레이스 시작!", "start");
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
      btn.textContent = next ? "⏩ 2.5x 가속 중" : "Space 꾹: 2.5x 가속";
    }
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
  function bindGlobalKeyListeners() {
    if (keyHandlersBound) return;
    keyHandlersBound = true;
    window.addEventListener("keydown", onRaceKeyDown);
    window.addEventListener("keyup", onRaceKeyUp);
    window.addEventListener("blur", onRaceWindowBlur);
  }
  function unbindGlobalKeyListeners() {
    if (!keyHandlersBound) return;
    keyHandlersBound = false;
    window.removeEventListener("keydown", onRaceKeyDown);
    window.removeEventListener("keyup", onRaceKeyUp);
    window.removeEventListener("blur", onRaceWindowBlur);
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
          pushCommentary(`⚡ ${r.nameKo} 부스트 발동! 폭풍 질주!`, "boost");
          playTone(760, 0.14, "sawtooth", 0.05);
        } else if (roll < (boostProb + tripProb) * dt) {
          r.state = "trip";
          r.stateTimer = 1.15 + Math.random() * 0.4;
          r.trips += 1;
          pushCommentary(`💥 ${r.nameKo} 헛디뎌 넘어졌다!`, "trip");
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
          pushCommentary(`🏆 1등 결승선 통과: ${r.nameKo} (${r.finishTime.toFixed(2)}s)!`, "finish");
          playTone(988, 0.25, "triangle", 0.1);
        } else {
          pushCommentary(`🎯 ${r.rank}등: ${r.nameKo} (${r.finishTime.toFixed(2)}s)`, "info");
        }
      }
    }

    const timerEl = document.getElementById("race-timer-val");
    if (timerEl) {
      timerEl.textContent = `${raceState.elapsed.toFixed(1)}s`;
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

    renderAll();
    saveRaceResult(raceState.raceTitle, winnerTime, rankings);
  }

  let arcadeCleanup = null;

  function disposeArcade3D() {
    if (typeof arcadeCleanup === "function") {
      try { arcadeCleanup(); } catch (_) {}
      arcadeCleanup = null;
    }
    raceState.arcadeWsConnected = false;
  }

  function disposeRace3D() {
    disposeArcade3D();
    if (!scene3d) return;
    if (scene3d.idleRafId) {
      cancelAnimationFrame(scene3d.idleRafId);
    }
    if (scene3d.avatarMap) {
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
    disposeRace3D();
    const canvas = document.getElementById("race-canvas");
    const core = window.YHIHCore;
    const avatarApi = window.YHIHAvatar;
    const reg = window.YHIHRegistry;
    if (!canvas || typeof THREE === "undefined" || !core || !avatarApi || !reg) return;

    const runners = raceState.runners;
    const laneCount = Math.max(2, runners.length);
    const laneW = laneCount > 9 ? 1.85 : 2.15;
    const trackW = laneCount * laneW;
    const halfTrackW = trackW * 0.5;

    const kit = core.createSceneKit({
      canvas,
      mode: "outdoor",
      bgHex: 0x8bc4f9,
      fogNear: 52,
      fogFar: 175,
      fov: 46,
      shadows: false,
      celestialFaces: true
    });
    if (!kit) return;

    const { renderer, scene, camera, track } = kit;
    const fx = core.createFxSystem(scene, track);
    const vb = core.createVoxelBuilder(scene, track);

    // 1) Voxel Grass Stadium Field & Tartan Track
    vb.addFloorPlane(0, -0.05, TRACK_WORLD_LEN * 0.5, 140, TRACK_WORLD_LEN + 80, "grass", { repU: 60, repV: 90 });

    const trackTex = track(
      core.makeCanvasTex(
        512,
        512,
        (tctx, w, h) => {
          tctx.fillStyle = "#8c3b3b";
          tctx.fillRect(0, 0, w, h);
          const colW = w / laneCount;
          for (let i = 0; i < laneCount; i++) {
            if (i % 2 === 1) {
              tctx.fillStyle = "rgba(0,0,0,0.08)";
              tctx.fillRect(i * colW, 0, colW, h);
            }
            if (i > 0) {
              tctx.fillStyle = "#f8fafc";
              tctx.fillRect(i * colW - 2, 0, 4, h);
            }
          }
          tctx.fillStyle = "#f8fafc";
          tctx.fillRect(0, 0, 8, h);
          tctx.fillRect(w - 8, 0, 8, h);
        },
        1,
        1,
        { pixelArt: true }
      )
    );
    const trackSurf = new THREE.Mesh(
      track(new THREE.PlaneGeometry(trackW, TRACK_WORLD_LEN + 18)),
      track(new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.85 }))
    );
    trackSurf.rotation.x = -Math.PI * 0.5;
    trackSurf.position.set(0, 0.004, TRACK_WORLD_LEN * 0.5 + 3);
    scene.add(trackSurf);

    [-1, 1].forEach((side) => {
      vb.addBox(side * (halfTrackW + 0.25), 0.10, TRACK_WORLD_LEN * 0.5 + 3, 0.42, 0.20, TRACK_WORLD_LEN + 18, "marble", { repU: 40, repV: 1 });
    });

    const stripeMat = track(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
    const startLine = new THREE.Mesh(track(new THREE.PlaneGeometry(trackW, 0.4)), stripeMat);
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
        const sp = core.makeBillboardSprite(`${(idx + 1) * 50}m`, { border: "#2dd4bf", worldHeight: 0.72 });
        sp.position.set(side * (halfTrackW + 1.5), 1.05, zPos);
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
    const gantry = reg.createObject("stadium_gantry", { trackWidth: trackW, title: "DI LAB PROCTOR SPRINT · FINISH" });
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

    const avatarMap = new Map();
    const myStoredName = core.normKey(core.getStoredPlayerName());
    runners.forEach((r) => {
      const isSelfMatch = Boolean(myStoredName && (core.normKey(r.nameKo) === myStoredName || core.normKey(r.nameEn) === myStoredName));
      const av = avatarApi.createAvatar({
        scene,
        shirtHex: r.color,
        label: r.nameKo,
        name: r.nameKo,
        isPI: Boolean(r.isPI),
        faceUrl: r.faceUrl || "",
        memberPhoto: r.photo || "",
        preferCustomForSelf: isSelfMatch,
        withBoostFx: true,
        withTripFx: true,
        scale: 1.02
      });
      const laneX = (r.lane - (laneCount - 1) * 0.5) * laneW;
      av.root.position.set(laneX, 0, 0);
      avatarMap.set(r.id, { laneX, av, fxAccum: 0, wasTripped: false });
    });

    const camTarget = new THREE.Vector3(0, 1.0, 2);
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
      laneW,
      halfTrackW,
      camTarget,
      camPosDesired,
      camLookDesired,
      camInitialized: false,
      idleRafId: null
    };

    updateRace3D(0.016);

    function idleRenderLoop() {
      if (!scene3d || !document.body.contains(canvas)) {
        disposeRace3D();
        return;
      }
      if (raceState.phase === "countdown" || raceState.phase === "finished") {
        updateRace3D(0.016);
      }
      scene3d.idleRafId = requestAnimationFrame(idleRenderLoop);
    }
    scene3d.idleRafId = requestAnimationFrame(idleRenderLoop);
  }

  function updateRace3D(dt) {
    if (!scene3d) return;
    const { renderer, scene, camera, fx, finishTape, updatables, avatarMap, halfTrackW, camTarget, camPosDesired, camLookDesired, kit } = scene3d;
    const avatarApi = window.YHIHAvatar;
    const runners = raceState.runners;
    if (!runners || runners.length === 0) {
      renderer.render(scene, camera);
      return;
    }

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
      if (raceState.phase === "countdown") poseMode = "countdown";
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
          fx.spawnBoostSpark(new THREE.Vector3(laneX, 0.55, zDisplay - 0.35), 0x38bdf8);
        }
      }
      if (poseMode === "trip" && !entry.wasTripped) {
        fx.spawnSmokePuff(new THREE.Vector3(laneX, 0.3, zDisplay), 0, 0.5, 0, 0.38, 0.7, 0.6);
      }
      entry.wasTripped = poseMode === "trip";
    });

    avgZ /= Math.max(1, runners.length);
    if (finishTape) finishTape.visible = raceState.finishOrder.length === 0;
    updatables.forEach((u) => {
      if (u && typeof u.update === "function") u.update(dt, nowSec);
    });
    fx.update(dt);
    if (kit && kit.cloudMesh) kit.cloudMesh.material.map.offset.x = (nowSec * 0.005) % 1;

    const packFocusZ = raceState.phase === "finished" ? TRACK_WORLD_LEN + 0.5 : leadZ * 0.68 + avgZ * 0.32;
    if (raceState.camMode === "chase") {
      camPosDesired.set(0, 6.0 + Math.min(3.5, runners.length * 0.2), packFocusZ - 12.2);
      camLookDesired.set(0, 1.1, Math.min(TRACK_WORLD_LEN + 6, packFocusZ + 9.5));
    } else if (raceState.camMode === "overview") {
      const spanMid = Math.max(12, Math.min(TRACK_WORLD_LEN - 8, (leadZ + minZ) * 0.5));
      camPosDesired.set(halfTrackW + 18.0, 14.0 + Math.min(5, runners.length * 0.35), spanMid - 8);
      camLookDesired.set(0, 0.8, spanMid + 6);
    } else {
      camPosDesired.set(halfTrackW + 7.0, 5.2 + Math.min(2.4, runners.length * 0.16), packFocusZ + 11.0);
      camLookDesired.set(0, 1.0, packFocusZ - 1.8);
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
    renderer.render(scene, camera);
  }

  // Mode 1: Playable KartRider / TalesRunner Voxel Racing Skeleton
  function initArcadeRace3D() {
    disposeArcade3D();
    const canvas = document.getElementById("arcade-race-canvas");
    const core = window.YHIHCore;
    const avatarApi = window.YHIHAvatar;
    const reg = window.YHIHRegistry;
    if (!canvas || typeof THREE === "undefined" || !core || !avatarApi || !reg) return;

    const COURSE_LEN = 180;
    const COURSE_W = 14.0;
    const HALF_W = COURSE_W * 0.5;

    const kit = core.createSceneKit({
      canvas,
      mode: "outdoor",
      bgHex: 0x7cb9f8,
      fogNear: 50,
      fogFar: 195,
      fov: 62,
      shadows: false,
      celestialFaces: true
    });
    if (!kit) return;

    const { renderer, scene, camera, track } = kit;
    const fx = core.createFxSystem(scene, track);
    const sfx = core.createSfxEngine(() => Boolean(raceState.muted));
    const vb = core.createVoxelBuilder(scene, track);

    vb.addFloorPlane(0, -0.05, COURSE_LEN * 0.5, 130, COURSE_LEN + 80, "grass", { repU: 55, repV: 95 });
    vb.addFloorPlane(0, 0.004, COURSE_LEN * 0.5, COURSE_W, COURSE_LEN + 14, "slate_tile", { repU: 7, repV: 90 });
    [-1, 1].forEach((side) => {
      vb.addBox(side * (HALF_W + 0.35), 0.25, COURSE_LEN * 0.5, 0.7, 0.5, COURSE_LEN + 14, "terracotta", { repU: 45, repV: 1 });
    });

    const updatables = [];
    const gantry = reg.createObject("stadium_gantry", { trackWidth: COURSE_W, title: "RUN FOR FREE · VOXEL GRAND PRIX" });
    if (gantry) {
      gantry.group.position.set(0, 0, COURSE_LEN);
      scene.add(gantry.group);
      updatables.push(gantry);
    }
    [-1, 1].forEach((side) => {
      const bl = reg.createObject("stadium_bleacher", { side, length: COURSE_LEN + 8 });
      if (bl) {
        bl.group.position.set(side * (HALF_W + 5.2), 0, COURSE_LEN * 0.5);
        scene.add(bl.group);
        updatables.push(bl);
      }
    });
    [
      { id: "vending_machine", x: -(HALF_W + 2.0), z: 12, rotY: Math.PI * 0.5 },
      { id: "nature_trophy", x: HALF_W + 2.0, z: COURSE_LEN, rotY: 0 }
    ].forEach((s) => {
      const p = reg.createProp(s.id);
      if (p && p.group) {
        p.group.position.set(s.x, 0, s.z);
        p.group.rotation.y = s.rotY;
        scene.add(p.group);
      }
    });

    const boostPads = [];
    const hurdles = [];
    const padMat = track(new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x22d3ee, emissiveIntensity: 0.75 }));
    const hurdleMat = track(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.55 }));

    for (let z = 18; z < COURSE_LEN - 14; z += 18) {
      const bx = (((z / 18) % 3) - 1) * 3.8;
      const pad = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 0.08, 3.2)), padMat);
      pad.position.set(bx, 0.04, z);
      scene.add(pad);
      boostPads.push({ x: bx, z, hw: 1.35, hl: 1.75 });

      const hx = ((((z / 18) + 1) % 3) - 1) * 3.4;
      const hz = z + 9;
      const hMesh = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.78, 0.45)), hurdleMat);
      hMesh.position.set(hx, 0.39, hz);
      scene.add(hMesh);
      hurdles.push({ x: hx, z: hz, hw: 1.65, h: 0.78 });
    }

    const vehDef = raceState.arcadeVehicle ? reg.getVehicle(raceState.arcadeVehicle) : null;
    const baseTopSpeed = vehDef ? (12.5 + (vehDef.speedMult || 1.5) * 3.2) : 14.8;

    const playerName = core.getStoredPlayerName() || "ME";
    const playerAv = avatarApi.createAvatar({
      scene,
      shirtHex: "#0284c7",
      label: playerName,
      name: playerName,
      preferCustomForSelf: true,
      vehicle: raceState.arcadeVehicle,
      withBoostFx: true,
      withTripFx: true,
      scale: 1.0
    });

    const pState = {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, speed: 0, yaw: 0, phase: 0,
      boostGauge: 100, boostTimer: 0, stunTimer: 0, bumpCd: 0, finished: false, finishSec: 0, fxAccum: 0
    };

    const aiPool = raceState.roster.slice(0, 5);
    const aiRacers = aiPool.map((m, idx) => {
      const laneX = (idx - 2) * 2.3;
      const av = avatarApi.createAvatar({
        scene,
        shirtHex: m.color,
        label: m.nameKo,
        name: m.nameKo,
        isPI: Boolean(m.isPI),
        faceUrl: m.faceUrl || "",
        memberPhoto: m.photo || "",
        withBoostFx: true,
        withTripFx: true,
        scale: 1.0
      });
      const x0 = laneX === 0 ? 3.5 : laneX;
      av.root.position.set(x0, 0, 0);
      return {
        name: m.nameKo, av, x: x0, homeX: x0, y: 0, z: 0, vx: 0, vy: 0,
        speed: 11.8 + (idx % 3) * 1.15, phase: idx * 0.8,
        boostTimer: 0, stunTimer: 0, bumpCd: 0, finished: false, finishSec: 0
      };
    });

    const remoteRacers = new Map();
    let raceWs = null;
    const localCid = `rc_${Math.random().toString(36).slice(2, 10)}`;
    let wsSendAccum = 0;

    function upsertRemoteRacer(p) {
      if (!p || !p.cid || p.cid === localCid) return;
      let entry = remoteRacers.get(p.cid);
      if (!entry) {
        const av = avatarApi.createAvatar({
          scene,
          shirtHex: p.color || "#0d9488",
          label: p.name || "Racer",
          name: p.name || "Racer",
          faceUrl: p.faceUv || "",
          vehicle: p.vehicle || "",
          withBoostFx: true,
          withTripFx: true,
          scale: 1.0
        });
        entry = { av, x: p.x || 0, y: p.y || 0, z: p.z || 0, yaw: p.yaw || 0, state: p.state || "ready", phase: 0, name: p.name || "Racer", finishMs: p.finishMs || 0 };
        remoteRacers.set(p.cid, entry);
      } else {
        entry.x = Number(p.x) || 0;
        entry.y = Number(p.y) || 0;
        entry.z = Number(p.z) || 0;
        entry.yaw = Number(p.yaw) || 0;
        entry.state = p.state || "racing";
        if (p.vehicle !== undefined) entry.av.setVehicle(p.vehicle);
        if (p.finishMs) entry.finishMs = p.finishMs;
      }
    }

    function connectRaceRoom(roomCode) {
      if (raceWs) {
        try { raceWs.close(); } catch (_) {}
        raceWs = null;
      }
      const cleanRoom = String(roomCode || "lab1").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "lab1";
      const wsStatusEl = document.getElementById("arcade-ws-status");
      if (wsStatusEl) wsStatusEl.textContent = `방 '${cleanRoom}' 연결 중...`;
      try {
        const ws = new WebSocket(`${RACE_WS_ORIGIN}/ws-race?room=${encodeURIComponent(cleanRoom)}&cid=${encodeURIComponent(localCid)}`);
        raceWs = ws;
        ws.onopen = () => {
          raceState.arcadeWsConnected = true;
          if (wsStatusEl) wsStatusEl.textContent = `실시간 방 '${cleanRoom}' 접속됨 (WebSocket)`;
          ws.send(JSON.stringify({
            action: "race_join",
            name: playerName,
            faceUv: core.getCustomFaceUv() || core.lookupFaceUvByName(playerName) || "",
            vehicle: raceState.arcadeVehicle
          }));
        };
        ws.onmessage = (ev) => {
          let msg = null;
          try { msg = JSON.parse(ev.data); } catch (_) { return; }
          if (!msg) return;
          if (msg.type === "race_init" && Array.isArray(msg.players)) {
            msg.players.forEach(upsertRemoteRacer);
          } else if (msg.type === "race_join" || msg.type === "race_state") {
            upsertRemoteRacer(msg.player);
          } else if (msg.type === "race_leave" && msg.cid) {
            const old = remoteRacers.get(msg.cid);
            if (old) {
              avatarApi.disposeAvatar(old.av, scene);
              remoteRacers.delete(msg.cid);
            }
          } else if (msg.type === "race_start") {
            resetArcadeRun(true);
          }
        };
        ws.onclose = () => {
          raceState.arcadeWsConnected = false;
          if (wsStatusEl) wsStatusEl.textContent = "오프라인 (AI 대전)";
        };
      } catch (_) {
        if (wsStatusEl) wsStatusEl.textContent = "연결 실패 — AI 대전으로 진행";
      }
    }

    let running = false;
    let countdown = 0;
    let elapsed = 0;
    const hudSpeedEl = document.getElementById("arcade-hud-speed");
    const hudBoostEl = document.getElementById("arcade-hud-boost");
    const hudRankEl = document.getElementById("arcade-hud-rank");
    const hudTimerEl = document.getElementById("arcade-hud-timer");
    const overlayEl = document.getElementById("arcade-overlay-msg");

    function resetArcadeRun(startImmediately) {
      pState.x = 0; pState.y = 0; pState.z = 0; pState.vx = 0; pState.vy = 0;
      pState.speed = 0; pState.yaw = 0; pState.boostGauge = 100;
      pState.boostTimer = 0; pState.stunTimer = 0; pState.bumpCd = 0; pState.finished = false; pState.finishSec = 0;
      aiRacers.forEach((ai, idx) => {
        const lx = (idx - 2) * 2.3;
        ai.x = lx === 0 ? 3.5 : lx;
        ai.homeX = ai.x;
        ai.y = 0; ai.z = 0; ai.vx = 0; ai.vy = 0; ai.boostTimer = 0; ai.stunTimer = 0; ai.bumpCd = 0; ai.finished = false; ai.finishSec = 0;
      });
      elapsed = 0;
      countdown = startImmediately ? 2.4 : 0;
      running = Boolean(startImmediately);
      if (overlayEl) {
        overlayEl.style.display = startImmediately ? "flex" : "none";
        overlayEl.textContent = "READY...";
      }
    }

    const keys = Object.create(null);
    const onKeyDown = (e) => {
      const ae = document.activeElement;
      if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT")) return;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      keys[e.code] = true;
      if (e.code === "Space" && running && countdown <= 0 && pState.y <= 0.01 && pState.stunTimer <= 0) {
        pState.vy = 8.4;
        sfx.pickUp();
      }
      if ((e.code === "ShiftLeft" || e.code === "ShiftRight") && running && countdown <= 0 && pState.boostGauge >= 35 && pState.boostTimer <= 0) {
        pState.boostGauge = Math.max(0, pState.boostGauge - 45);
        pState.boostTimer = 1.65;
        sfx.boost();
        if (raceWs && raceWs.readyState === WebSocket.OPEN) {
          raceWs.send(JSON.stringify({ action: "race_item", kind: "vitapower_boost" }));
        }
      }
    };
    const onKeyUp = (e) => { keys[e.code] = false; };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    const startBtn = document.getElementById("arcade-start-btn");
    const wsBtn = document.getElementById("arcade-ws-join-btn");
    const roomInp = document.getElementById("arcade-room-input");
    const onStartClick = () => {
      if (raceWs && raceWs.readyState === WebSocket.OPEN) {
        raceWs.send(JSON.stringify({ action: "race_start" }));
      }
      resetArcadeRun(true);
    };
    const onWsJoin = () => {
      raceState.arcadeRoomCode = roomInp ? roomInp.value : "lab1";
      connectRaceRoom(raceState.arcadeRoomCode);
    };
    if (startBtn) startBtn.addEventListener("click", onStartClick);
    if (wsBtn) wsBtn.addEventListener("click", onWsJoin);

    const touchBtns = Array.from(document.querySelectorAll("[data-arcade-key]"));
    const touchHandlers = [];
    touchBtns.forEach((btn) => {
      const code = btn.getAttribute("data-arcade-key");
      const down = (ev) => {
        ev.preventDefault();
        keys[code] = true;
        if (code === "Space" && running && countdown <= 0 && pState.y <= 0.01) pState.vy = 8.4;
        if (code === "ShiftLeft" && running && countdown <= 0 && pState.boostGauge >= 35 && pState.boostTimer <= 0) {
          pState.boostGauge -= 45;
          pState.boostTimer = 1.65;
          sfx.boost();
        }
      };
      const up = () => { keys[code] = false; };
      btn.addEventListener("pointerdown", down);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointerleave", up);
      touchHandlers.push({ btn, down, up });
    });

    let disposed = false;
    let rafId = null;
    let lastTs = performance.now();

    function stepArcade(now) {
      if (disposed || !document.body.contains(canvas)) {
        disposeArcade3D();
        return;
      }
      rafId = requestAnimationFrame(stepArcade);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
      lastTs = now;
      const nowSec = now * 0.001;

      if (running && countdown > 0) {
        countdown -= dt;
        if (overlayEl) {
          overlayEl.style.display = "flex";
          overlayEl.textContent = countdown > 0.3 ? String(Math.ceil(countdown)) : "GO!";
        }
        if (countdown <= 0 && overlayEl) {
          overlayEl.style.display = "none";
          sfx.finish();
        }
      } else if (running && !pState.finished) {
        elapsed += dt;
        if (pState.stunTimer > 0) pState.stunTimer = Math.max(0, pState.stunTimer - dt);
        if (pState.bumpCd > 0) pState.bumpCd = Math.max(0, pState.bumpCd - dt);
        if (pState.boostTimer > 0) pState.boostTimer = Math.max(0, pState.boostTimer - dt);
        else pState.boostGauge = Math.min(100, pState.boostGauge + dt * 16);

        const accel = (keys.KeyW || keys.ArrowUp) ? 1 : (keys.KeyS || keys.ArrowDown ? -0.6 : 0.28);
        const steer = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
        const topSpd = pState.stunTimer > 0 ? 3.5 : (pState.boostTimer > 0 ? baseTopSpeed * 1.52 : baseTopSpeed);
        const targetSpd = Math.max(0, accel * topSpd);
        pState.speed += (targetSpd - pState.speed) * Math.min(1, dt * (pState.boostTimer > 0 ? 7.5 : 4.2));
        pState.vx *= Math.max(0, 1 - dt * 7.2);
        const wallLimit = HALF_W - 0.72;
        const nextX = pState.x + (steer * 8.2 + pState.vx) * dt;
        if (nextX <= -wallLimit) {
          pState.x = -wallLimit;
          if (pState.bumpCd <= 0 && (steer < 0 || pState.vx < -0.5)) {
            pState.vx = 8.4;
            pState.speed *= 0.88;
            pState.bumpCd = 0.20;
            sfx.tone(190, 115, 0.09, "triangle", 0.055);
            fx.spawnSmokePuff(new THREE.Vector3(-wallLimit - 0.2, 0.45, pState.z), 1.2, 0.4, 0, 0.32, 0.45, 0.6);
          }
        } else if (nextX >= wallLimit) {
          pState.x = wallLimit;
          if (pState.bumpCd <= 0 && (steer > 0 || pState.vx > 0.5)) {
            pState.vx = -8.4;
            pState.speed *= 0.88;
            pState.bumpCd = 0.20;
            sfx.tone(190, 115, 0.09, "triangle", 0.055);
            fx.spawnSmokePuff(new THREE.Vector3(wallLimit + 0.2, 0.45, pState.z), -1.2, 0.4, 0, 0.32, 0.45, 0.6);
          }
        } else {
          pState.x = nextX;
        }
        pState.z += pState.speed * dt;
        pState.yaw = Math.max(-0.48, Math.min(0.48, steer * 0.22 + pState.vx * 0.035));

        if (pState.y > 0 || pState.vy > 0) {
          pState.vy -= 22.0 * dt;
          pState.y += pState.vy * dt;
          if (pState.y <= 0) { pState.y = 0; pState.vy = 0; }
        }

        for (let i = 0; i < boostPads.length; i++) {
          const bp = boostPads[i];
          if (Math.abs(pState.x - bp.x) < bp.hw && Math.abs(pState.z - bp.z) < bp.hl && pState.y < 0.4) {
            if (pState.boostTimer < 0.6) sfx.boost();
            pState.boostTimer = Math.max(pState.boostTimer, 1.35);
            pState.boostGauge = Math.min(100, pState.boostGauge + 20 * dt);
          }
        }
        if (pState.stunTimer <= 0) {
          for (let i = 0; i < hurdles.length; i++) {
            const hd = hurdles[i];
            if (Math.abs(pState.x - hd.x) < hd.hw && Math.abs(pState.z - hd.z) < 0.45 && pState.y < hd.h - 0.1) {
              pState.stunTimer = 0.85;
              pState.speed *= 0.25;
              sfx.trip();
              fx.spawnSmokePuff(new THREE.Vector3(pState.x, 0.35, pState.z), 0, 0.5, 0, 0.4, 0.65, 0.6);
            }
          }
        }

        if (pState.z >= COURSE_LEN) {
          pState.finished = true;
          pState.finishSec = elapsed;
          sfx.finish();
          if (raceWs && raceWs.readyState === WebSocket.OPEN) {
            raceWs.send(JSON.stringify({ action: "race_finish", finishMs: Math.round(elapsed * 1000) }));
          }
          if (overlayEl) {
            overlayEl.style.display = "flex";
            overlayEl.textContent = `FINISH! ${elapsed.toFixed(2)}s`;
          }
        }
      }

      pState.phase += dt * Math.max(4, pState.speed * 0.9);
      playerAv.root.position.set(pState.x, pState.y, pState.z);
      playerAv.bodyPivot.rotation.y = pState.yaw;
      const pMode = !running ? "idle" : countdown > 0 ? "countdown" : pState.finished ? "victory" : pState.stunTimer > 0 ? "trip" : pState.boostTimer > 0 ? "boost" : "run";
      avatarApi.updateAvatarPose(playerAv, { mode: pMode, phase: pState.phase, seed: 0 }, dt, nowSec, fx);
      if (pMode === "boost") {
        pState.fxAccum += dt;
        if (pState.fxAccum >= 0.06) {
          pState.fxAccum = 0;
          fx.spawnBoostSpark(new THREE.Vector3(pState.x, pState.y + 0.5, pState.z - 0.5), 0x38bdf8);
        }
      }

      aiRacers.forEach((ai, idx) => {
        if (running && countdown <= 0 && !ai.finished) {
          if (ai.stunTimer > 0) ai.stunTimer = Math.max(0, ai.stunTimer - dt);
          if (ai.bumpCd > 0) ai.bumpCd = Math.max(0, ai.bumpCd - dt);
          if (ai.boostTimer > 0) ai.boostTimer = Math.max(0, ai.boostTimer - dt);
          const spd = ai.stunTimer > 0 ? 4.0 : (ai.boostTimer > 0 ? ai.speed * 1.45 : ai.speed + Math.sin(nowSec * 1.3 + idx) * 1.4);
          ai.z += spd * dt;
          ai.vx *= Math.max(0, 1 - dt * 6.5);
          ai.x += (ai.vx + (ai.homeX - ai.x) * 0.9) * dt;
          const aiLimit = HALF_W - 0.72;
          if (ai.x < -aiLimit) { ai.x = -aiLimit; ai.vx = Math.abs(ai.vx) * 0.65 + 2.5; }
          if (ai.x > aiLimit) { ai.x = aiLimit; ai.vx = -Math.abs(ai.vx) * 0.65 - 2.5; }

          // Side-to-side body-check bounce between Player and AI racer
          if (!pState.finished) {
            const dx = pState.x - ai.x;
            const dz = pState.z - ai.z;
            const dy = pState.y - ai.y;
            if (Math.abs(dz) < 1.15 && Math.abs(dy) < 0.85 && Math.abs(dx) < 1.02) {
              const pushDir = dx === 0 ? (idx % 2 === 0 ? 1 : -1) : Math.sign(dx);
              const overlap = 1.02 - Math.abs(dx);
              pState.x = Math.max(-aiLimit, Math.min(aiLimit, pState.x + pushDir * overlap * 0.55));
              ai.x = Math.max(-aiLimit, Math.min(aiLimit, ai.x - pushDir * overlap * 0.55));
              if (pState.bumpCd <= 0) {
                pState.vx = pushDir * 7.6;
                ai.vx = -pushDir * 7.6;
                pState.bumpCd = 0.22;
                ai.bumpCd = 0.22;
                sfx.tone(240, 130, 0.10, "triangle", 0.06);
                fx.spawnBoostSpark(new THREE.Vector3((pState.x + ai.x) * 0.5, pState.y + 0.75, (pState.z + ai.z) * 0.5), 0xfbbf24);
              }
            }
          }

          for (let h = 0; h < hurdles.length; h++) {
            const hd = hurdles[h];
            if (Math.abs(ai.x - hd.x) < hd.hw && hd.z - ai.z > 0 && hd.z - ai.z < 2.2 && ai.y <= 0.01) {
              ai.vy = 8.0;
            }
          }
          if (ai.y > 0 || ai.vy > 0) {
            ai.vy -= 22 * dt;
            ai.y += ai.vy * dt;
            if (ai.y <= 0) { ai.y = 0; ai.vy = 0; }
          }
          if (Math.random() < dt * 0.22 && ai.boostTimer <= 0) ai.boostTimer = 1.1;
          if (ai.z >= COURSE_LEN) { ai.finished = true; ai.finishSec = elapsed; }
        }
        ai.phase += dt * 11;
        ai.av.root.position.set(ai.x, ai.y, ai.z);
        ai.av.bodyPivot.rotation.y = Math.max(-0.45, Math.min(0.45, ai.vx * 0.04));
        const aiMode = !running ? "idle" : countdown > 0 ? "countdown" : ai.finished ? "victory" : ai.boostTimer > 0 ? "boost" : "run";
        avatarApi.updateAvatarPose(ai.av, { mode: aiMode, phase: ai.phase, seed: idx + 1 }, dt, nowSec, fx);
      });

      // Side-to-side bounce against remote WebSocket racers too
      if (running && countdown <= 0 && !pState.finished) {
        const rmLimit = HALF_W - 0.72;
        remoteRacers.forEach((rm) => {
          const dx = pState.x - rm.x;
          const dz = pState.z - rm.z;
          const dy = pState.y - rm.y;
          if (Math.abs(dz) < 1.15 && Math.abs(dy) < 0.85 && Math.abs(dx) < 1.02 && pState.bumpCd <= 0) {
            const pushDir = dx === 0 ? 1 : Math.sign(dx);
            pState.x = Math.max(-rmLimit, Math.min(rmLimit, pState.x + pushDir * (1.02 - Math.abs(dx))));
            pState.vx = pushDir * 7.8;
            pState.bumpCd = 0.22;
            sfx.tone(240, 130, 0.10, "triangle", 0.06);
            fx.spawnBoostSpark(new THREE.Vector3((pState.x + rm.x) * 0.5, pState.y + 0.75, (pState.z + rm.z) * 0.5), 0xfbbf24);
          }
        });
      }

      if (raceWs && raceWs.readyState === WebSocket.OPEN && running) {
        wsSendAccum += dt;
        if (wsSendAccum >= 0.066) {
          wsSendAccum = 0;
          raceWs.send(JSON.stringify({
            action: "race_state",
            x: Number(pState.x.toFixed(2)),
            y: Number(pState.y.toFixed(2)),
            z: Number(pState.z.toFixed(2)),
            yaw: Number(pState.yaw.toFixed(2)),
            speed: Number(pState.speed.toFixed(1)),
            state: pMode,
            vehicle: raceState.arcadeVehicle
          }));
        }
      }
      remoteRacers.forEach((rm) => {
        rm.av.root.position.lerp(new THREE.Vector3(rm.x, rm.y, rm.z), Math.min(1, dt * 12));
        rm.av.bodyPivot.rotation.y = rm.yaw;
        rm.phase += dt * 11;
        avatarApi.updateAvatarPose(rm.av, { mode: rm.state === "boost" ? "boost" : rm.state === "trip" ? "trip" : "run", phase: rm.phase }, dt, nowSec, fx);
      });

      let rank = 1;
      aiRacers.forEach((ai) => { if (ai.z > pState.z) rank++; });
      remoteRacers.forEach((rm) => { if (rm.z > pState.z) rank++; });
      const totalRacers = 1 + aiRacers.length + remoteRacers.size;
      if (hudSpeedEl) hudSpeedEl.textContent = `${Math.round(pState.speed * 3.6)} km/h`;
      if (hudBoostEl) hudBoostEl.textContent = `BOOST ${Math.round(pState.boostGauge)}%`;
      if (hudRankEl) hudRankEl.textContent = `${rank} / ${totalRacers}위`;
      if (hudTimerEl) hudTimerEl.textContent = `${elapsed.toFixed(2)}s`;

      camera.position.set(pState.x * 0.72, 3.6 + pState.y * 0.35, pState.z - 6.8);
      camera.lookAt(pState.x * 0.5, 1.3 + pState.y * 0.25, pState.z + 14.0);

      updatables.forEach((u) => { if (u && typeof u.update === "function") u.update(dt, nowSec); });
      fx.update(dt);
      if (kit.cloudMesh) kit.cloudMesh.material.map.offset.x = (nowSec * 0.006) % 1;

      renderer.render(scene, camera);
    }

    rafId = requestAnimationFrame(stepArcade);

    arcadeCleanup = () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      if (startBtn) startBtn.removeEventListener("click", onStartClick);
      if (wsBtn) wsBtn.removeEventListener("click", onWsJoin);
      touchHandlers.forEach(({ btn, down, up }) => {
        btn.removeEventListener("pointerdown", down);
        btn.removeEventListener("pointerup", up);
        btn.removeEventListener("pointerleave", up);
      });
      if (raceWs) {
        try { raceWs.close(); } catch (_) {}
        raceWs = null;
      }
      avatarApi.disposeAvatar(playerAv, scene);
      aiRacers.forEach((ai) => avatarApi.disposeAvatar(ai.av, scene));
      remoteRacers.forEach((rm) => avatarApi.disposeAvatar(rm.av, scene));
      updatables.forEach((u) => { if (u && typeof u.dispose === "function") u.dispose(); });
      fx.dispose();
      sfx.dispose();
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
                  <button type="button" class="filter-btn" data-race-png-hist="${esc(rec.id)}">&#128248; 시상식 사진</button>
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
                            <span class="mono race-rk-stats">⚡${r.boosts || 0} · 💥${r.trips || 0}</span>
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
        ${topWinner && topWinner.wins > 0 ? `<span class="race-stat-pill">🏆 최다 1등: <strong>${esc(topWinner.name)}</strong> (${topWinner.wins}회)</span>` : ""}
        ${topPicked && topPicked.picked > 0 ? `<span class="race-stat-pill picked">🎯 최다 당첨: <strong>${esc(topPicked.name)}</strong> (${topPicked.picked}회)</span>` : ""}
        ${topTrip && topTrip.trips > 0 ? `<span class="race-stat-pill">💥 넘어짐 왕: <strong>${esc(topTrip.name)}</strong> (${topTrip.trips}회)</span>` : ""}
        ${topBoost && topBoost.boosts > 0 ? `<span class="race-stat-pill">⚡ 부스트 왕: <strong>${esc(topBoost.name)}</strong> (${topBoost.boosts}회)</span>` : ""}
      </div>
      <div class="race-stats-grid">
        ${rows
          .map(
            (s) => `
          <div class="race-stat-row">
            <span class="race-stat-name">${esc(s.name)}</span>
            <span class="mono race-stat-vals">출전 ${s.races} · 1등 ${s.wins} · 당첨 ${s.picked} · ⚡${s.boosts} · 💥${s.trips}</span>
          </div>
        `
          )
          .join("")}
      </div>
    `;
  }

  function renderAll() {
    if (!activeRoot) return;
    disposeRace3D();
    const isBusy = raceState.phase === "countdown" || raceState.phase === "running";
    const selCount = raceState.selectedIds.size;
    const finishedPf =
      raceState.phase === "finished" &&
      raceState.lastFinishedRecord &&
      isPhotoFinishRecord(raceState.lastFinishedRecord.rankings);

    const isArcade = raceState.gameMode === "arcade";
    const vehiclesList = window.YHIHRegistry ? window.YHIHRegistry.listVehicles() : [];
    const fsLabel = document.fullscreenElement ? "창모드" : "전체화면";

    if (isArcade) {
      activeRoot.className = "race-immersive-root";
      document.body.classList.add("pg-immersive-active");
      activeRoot.innerHTML = `
        <div class="race-arcade-fullscreen">
          <canvas id="arcade-race-canvas"></canvas>

          <div class="race-fs-hud-top">
            <div class="race-fs-hud-group">
              <button type="button" class="pg-hud-btn pg-exit-btn" id="pg-back-to-hub">&larr; 나가기</button>
              <button type="button" class="pg-hud-btn" style="border-color:#2dd4bf;color:#99f6e4;" data-race-mode="arcade">복셀 레이싱</button>
              <button type="button" class="pg-hud-btn" data-race-mode="draw">빠른 뽑기 (30초)</button>
              <button type="button" class="pg-hud-btn" id="arcade-settings-btn">탈것·멀티방</button>
              <button type="button" class="pg-hud-btn" id="race-fs-btn">${fsLabel}</button>
              <button type="button" class="pg-hud-btn" id="race-sfx-btn">${raceState.muted ? "SFX Off" : "SFX On"}</button>
            </div>
            <div class="race-fs-hud-group">
              <div class="race-fs-telemetry mono">
                <span id="arcade-hud-timer">0.00s</span>
                <span style="opacity:0.35;">|</span>
                <span id="arcade-hud-rank" style="color:#fde047;font-weight:700;">1 / 6위</span>
                <span style="opacity:0.35;">|</span>
                <span id="arcade-hud-speed">0 km/h</span>
                <span style="opacity:0.35;">|</span>
                <span id="arcade-hud-boost" style="color:#38bdf8;font-weight:700;">BOOST 100%</span>
              </div>
            </div>
          </div>

          <div class="race-fs-drawer" id="arcade-settings-drawer">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
              <strong style="color:#2dd4bf;font-size:13px;">탈것 & 실시간 멀티 방</strong>
              <button type="button" id="arcade-settings-close" style="background:none;border:0;color:#cbd5e1;cursor:pointer;font-size:15px;">✕</button>
            </div>
            <label for="arcade-vehicle-sel">탈것 / 주행 방식 (YHIH 공유)</label>
            <select id="arcade-vehicle-sel">
              <option value="" ${!raceState.arcadeVehicle ? "selected" : ""}>도보 달리기 (테일즈런너)</option>
              ${vehiclesList
                .map(
                  (v) =>
                    `<option value="${esc(v.id)}" ${raceState.arcadeVehicle === v.id ? "selected" : ""}>${esc(v.name)} (${v.speedMult || 1.5}x)</option>`
                )
                .join("")}
            </select>
            <label for="arcade-room-input">실시간 멀티 방 코드 (WebSocket)</label>
            <input type="text" id="arcade-room-input" maxlength="24" value="${esc(raceState.arcadeRoomCode)}" placeholder="lab1">
            <div style="display:flex;align-items:center;gap:8px;">
              <button type="button" class="pg-hud-btn" id="arcade-ws-join-btn" style="background:#0f766e;border-color:#2dd4bf;">방 접속</button>
              <span class="mono" id="arcade-ws-status" style="font-size:11px;color:#cbd5e1;">오프라인 (AI 대전)</span>
            </div>
          </div>

          <div id="arcade-overlay-msg" style="display:none;position:absolute;inset:0;z-index:16;align-items:center;justify-content:center;font-size:clamp(36px,7vw,64px);font-weight:800;color:#fff;text-shadow:0 4px 20px rgba(0,0,0,0.75);pointer-events:none;"></div>

          <div class="race-fs-bottom">
            <div class="race-fs-controls">
              <button type="button" class="pg-hud-btn" style="background:#0f766e;border-color:#2dd4bf;font-weight:700;padding:9px 18px;" id="arcade-start-btn">▶ 레이스 출발 (START)</button>
            </div>
            <div class="race-fs-controls">
              <button type="button" class="pg-hud-btn" data-arcade-key="ArrowLeft">◀ 좌</button>
              <button type="button" class="pg-hud-btn" data-arcade-key="ArrowUp">▲ 가속</button>
              <button type="button" class="pg-hud-btn" data-arcade-key="ArrowRight">우 ▶</button>
              <button type="button" class="pg-hud-btn" data-arcade-key="Space">점프</button>
              <button type="button" class="pg-hud-btn" style="border-color:#38bdf8;color:#7dd3fc;" data-arcade-key="ShiftLeft">⚡ 부스트</button>
            </div>
            <div class="pg-key-hints">
              <kbd>WASD</kbd>/<kbd>화살표</kbd> 주행 · <kbd>Space</kbd> 점프 · <kbd>Shift</kbd> 비타파워 부스트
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
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }

    activeRoot.innerHTML = `
      <div class="race-top-bar">
        <div>
          <div class="page-eyebrow">DI Lab Playground · Mini-Game #02 · YHIH Voxel Racing</div>
          <h1 class="page-title" style="margin-bottom:4px;">Run for Free!</h1>
          <p class="page-desc" style="margin-bottom:0;">빠른 시험감독 뽑기 미니게임 · 참가자와 당첨 기준을 고르고 START를 누르면 30초 자동 복셀 레이스로 순위를 정합니다.</p>
        </div>
        <div class="race-top-actions">
          <button type="button" class="filter-btn" data-race-mode="arcade">복셀 레이싱 (전체화면)</button>
          <button type="button" class="filter-btn active" data-race-mode="draw">빠른 뽑기 (30초)</button>
          <button type="button" class="filter-btn" id="race-sfx-btn">${raceState.muted ? "SFX Off" : "SFX On"}</button>
          <button type="button" class="filter-btn" id="pg-back-to-hub">&larr; 나가기</button>
        </div>
      </div>

      <div class="admin-card race-setup-card">
        <div class="race-setup-row">
          <div class="admin-field" style="flex:1; min-width:200px;">
            <label for="race-title-input">경기 이름 (저장·시상식 사진용)</label>
            <input type="text" id="race-title-input" maxlength="120" value="${esc(raceState.raceTitle)}" ${
              isBusy ? "disabled" : ""
            }>
          </div>
          <div class="admin-field" style="min-width:170px;">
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
            <span>참가 선수 선택 (<strong>${selCount}</strong> / ${raceState.roster.length}명)</span>
            <span class="race-roster-hint">· 자동 넘어짐(💥) &amp; 부스트(⚡) 적용</span>
          </div>
          <div class="race-quick-btns">
            <button type="button" class="filter-btn" id="race-sel-grad" ${isBusy ? "disabled" : ""}>대학원생만</button>
            <button type="button" class="filter-btn" id="race-sel-all" ${isBusy ? "disabled" : ""}>전체 선택</button>
            <button type="button" class="filter-btn" id="race-sel-none" ${isBusy ? "disabled" : ""}>전체 해제</button>
            <button type="button" class="sim-btn race-start-cta" id="race-start-btn" ${
              isBusy || selCount < 2 ? "disabled" : ""
            }>${
              raceState.phase === "running"
                ? "레이스 진행 중..."
                : raceState.phase === "countdown"
                ? "카운트다운..."
                : raceState.phase === "finished"
                ? "다시 달리기 (START)"
                : "START (레이스 시작)"
            }</button>
          </div>
        </div>

        <div class="race-roster-grid">
          ${raceState.roster
            .map((m) => {
              const checked = raceState.selectedIds.has(m.id);
              return `
                <button
                  type="button"
                  class="race-member-chip ${checked ? "selected" : ""}"
                  data-race-member="${esc(m.id)}"
                  ${isBusy ? "disabled" : ""}
                >
                  <img src="${esc(m.photo)}" alt="${esc(m.nameKo)}" loading="lazy">
                  <span class="race-chip-name">${esc(m.nameKo)}</span>
                </button>
              `;
            })
            .join("")}
        </div>
      </div>

      ${
        raceState.phase !== "setup"
          ? `<div class="admin-card race-arena-card">
              <div class="race-arena-hud">
                <div class="race-hud-left">
                  <span class="race-timer-badge mono" id="race-timer-val">${raceState.elapsed.toFixed(1)}s</span>
                  <button type="button" class="race-ff-btn ${raceState.fastForward ? "active" : ""}" id="race-ff-btn">${
                    raceState.fastForward ? "⏩ 2.5x 가속 중" : "Space 꾹: 2.5x 가속"
                  }</button>
                  <span class="race-spurt-pill" id="race-spurt-pill" style="display:none;">LAST SPURT!</span>
                </div>
                <div class="race-hud-legend">
                  <div class="race-cam-group" role="group" aria-label="카메라 시점">
                    <button type="button" class="race-cam-btn ${raceState.camMode === "broadcast" ? "active" : ""}" data-race-cam="broadcast">중계뷰</button>
                    <button type="button" class="race-cam-btn ${raceState.camMode === "chase" ? "active" : ""}" data-race-cam="chase">추적뷰</button>
                    <button type="button" class="race-cam-btn ${raceState.camMode === "overview" ? "active" : ""}" data-race-cam="overview">전체뷰</button>
                  </div>
                  <span>⚡ 부스트</span>
                  <span>💥 넘어짐</span>
                </div>
              </div>

              <div class="race-canvas-wrap">
                <canvas id="race-canvas"></canvas>
                ${
                  raceState.phase === "countdown"
                    ? `<div class="race-countdown-overlay" id="race-countdown-overlay">
                        <div class="race-countdown-num" id="race-countdown-num">${raceState.countdownVal}</div>
                        <div class="race-countdown-sub">잠시 후 출발합니다!</div>
                      </div>`
                    : ""
                }
              </div>

              <div class="race-live-ticker" id="race-live-ticker">
                ${raceState.logs
                  .slice(0, 4)
                  .map(
                    (l) =>
                      `<div class="race-log-item ${esc(l.kind)}"><span class="mono race-log-t">${esc(
                        l.time
                      )}</span><span>${esc(l.text)}</span></div>`
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }

      ${
        !isArcade && raceState.phase === "finished"
          ? `<div class="admin-card race-results-card">
              <div class="race-results-head">
                <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
                  <h2 class="admin-sec-title" style="margin:0;">경기 최종 순위 · ${esc(raceState.raceTitle)}</h2>
                  ${finishedPf ? `<span class="race-pf-badge">PHOTO FINISH!</span>` : ""}
                </div>
                <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
                  <button type="button" class="sim-btn" id="race-download-png-btn">&#128248; 시상식 사진 저장 (PNG)</button>
                </div>
              </div>
              <div class="race-save-banner" id="race-save-banner" style="${
                raceState.saveStatus ? "" : "display:none;"
              }">${esc(raceState.saveStatus)}</div>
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
                      <div class="race-rank-events mono">⚡ 부스트 ${r.boosts} · 💥 넘어짐 ${r.trips}</div>
                      <div class="race-rank-time mono">
                        ${r.finishTime.toFixed(2)}s
                        ${r.rank > 1 ? `<span class="race-gap-sub">(+${Number(r.gapSec || 0).toFixed(2)}s)</span>` : ""}
                      </div>
                    </div>
                  `
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }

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
    renderStatsSection();
    renderHistorySection();
    if (raceState.phase !== "setup") {
      initRace3DScene();
    }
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
    if (vehSel) {
      vehSel.addEventListener("change", () => {
        raceState.arcadeVehicle = vehSel.value || "";
        initArcadeRace3D();
      });
    }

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
          fsBtn.textContent = "전체화면";
        } else {
          document.documentElement.requestFullscreen?.().catch(() => {});
          fsBtn.textContent = "창모드";
        }
      });
    }

    const backBtn = document.getElementById("pg-back-to-hub");
    if (backBtn) {
      backBtn.addEventListener("click", () => {
        stopTimers();
        disposeRace3D();
        if (typeof window.__dilabExitPlaygroundGame === "function") {
          window.__dilabExitPlaygroundGame();
        }
      });
    }

    const sfxBtn = document.getElementById("race-sfx-btn");
    if (sfxBtn) {
      sfxBtn.addEventListener("click", () => {
        raceState.muted = !raceState.muted;
        sfxBtn.textContent = raceState.muted ? "SFX Off" : "SFX On";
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
      });
    }

    const pickCntSel = document.getElementById("race-pick-count");
    if (pickCntSel) {
      pickCntSel.addEventListener("change", () => {
        raceState.pickCount = Math.max(1, Math.min(5, parseInt(pickCntSel.value, 10) || 2));
      });
    }

    const selGrad = document.getElementById("race-sel-grad");
    if (selGrad) {
      selGrad.addEventListener("click", () => {
        raceState.selectedIds = new Set(raceState.roster.filter((m) => m.isGrad).map((m) => m.id));
        renderAll();
      });
    }

    const selAll = document.getElementById("race-sel-all");
    if (selAll) {
      selAll.addEventListener("click", () => {
        raceState.selectedIds = new Set(raceState.roster.map((m) => m.id));
        renderAll();
      });
    }

    const selNone = document.getElementById("race-sel-none");
    if (selNone) {
      selNone.addEventListener("click", () => {
        raceState.selectedIds = new Set();
        renderAll();
      });
    }

    activeRoot.querySelectorAll("[data-race-member]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-race-member");
        if (!id) return;
        if (raceState.selectedIds.has(id)) raceState.selectedIds.delete(id);
        else raceState.selectedIds.add(id);
        renderAll();
      });
    });

    const startBtn = document.getElementById("race-start-btn");
    if (startBtn) {
      startBtn.addEventListener("click", startCountdownAndRace);
    }

    const dlBtn = document.getElementById("race-download-png-btn");
    if (dlBtn && raceState.lastFinishedRecord) {
      dlBtn.addEventListener("click", () => {
        generateCeremonyPng(raceState.lastFinishedRecord);
      });
    }
  }

  window.disposeDILabProctorRace = function disposeDILabProctorRace() {
    stopTimers();
    setFastForward(false);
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
    const validIds = new Set(freshRoster.map((m) => m.id));
    raceState.roster = freshRoster;
    const kept = new Set(Array.from(raceState.selectedIds).filter((id) => validIds.has(id)));
    raceState.selectedIds =
      kept.size > 0 ? kept : new Set(raceState.roster.filter((m) => m.isGrad).map((m) => m.id));
    raceState.gameMode = "arcade";
    raceState.phase = "setup";
    renderAll();
    loadHistoryFromRemote();
  };
})();
