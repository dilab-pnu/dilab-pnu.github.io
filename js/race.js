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

  const raceState = {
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

  function disposeRace3D() {
    if (!scene3d) return;
    if (scene3d.idleRafId) {
      cancelAnimationFrame(scene3d.idleRafId);
    }
    if (scene3d.resizeObs) {
      try {
        scene3d.resizeObs.disconnect();
      } catch (_) {}
    }
    if (scene3d.onWinResize) {
      window.removeEventListener("resize", scene3d.onWinResize);
    }
    if (Array.isArray(scene3d.disposables)) {
      scene3d.disposables.forEach((item) => {
        try {
          if (item && typeof item.dispose === "function") item.dispose();
        } catch (_) {}
      });
    }
    if (scene3d.renderer) {
      try {
        scene3d.renderer.dispose();
      } catch (_) {}
    }
    scene3d = null;
  }

  function initRace3DScene() {
    disposeRace3D();
    const canvas = document.getElementById("race-canvas");
    if (!canvas) return;
    if (typeof THREE === "undefined" || !window.DILabMetaLabObjects || typeof window.DILabMetaLabObjects.createAvatarFactory !== "function") {
      return;
    }

    const { makeCanvasTex, srgbColor, createRoundedBoxGeo, createAvatarFactory } = window.DILabMetaLabObjects;
    const runners = raceState.runners;
    const laneCount = Math.max(2, runners.length);
    const laneW = laneCount > 9 ? 1.85 : 2.15;
    const trackW = laneCount * laneW;
    const halfTrackW = trackW * 0.5;
    const disposables = [];
    const trackRes = (obj) => {
      if (obj) disposables.push(obj);
      return obj;
    };

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance"
      });
    } catch (_) {
      return;
    }

    const isTouch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.4 : 2));
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
    if (THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.02;
    }
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0xdce8f4, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdce8f4);
    scene.fog = new THREE.Fog(0xdce8f4, 58, 155);

    // Soft sky PMREM for MetaLab physical materials
    if (THREE.PMREMGenerator && THREE.EquirectangularReflectionMapping) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader?.();
        const envCv = document.createElement("canvas");
        envCv.width = 256;
        envCv.height = 128;
        const ectx = envCv.getContext("2d");
        const grad = ectx.createLinearGradient(0, 0, 0, 128);
        grad.addColorStop(0.0, "#f8fafc");
        grad.addColorStop(0.45, "#e0f2fe");
        grad.addColorStop(0.60, "#d1fae5");
        grad.addColorStop(1.0, "#475569");
        ectx.fillStyle = grad;
        ectx.fillRect(0, 0, 256, 128);
        const eqTex = new THREE.CanvasTexture(envCv);
        eqTex.mapping = THREE.EquirectangularReflectionMapping;
        if (THREE.sRGBEncoding) eqTex.encoding = THREE.sRGBEncoding;
        const envRT = pmrem.fromEquirectangular(eqTex);
        scene.environment = envRT.texture;
        trackRes(envRT);
        eqTex.dispose();
        pmrem.dispose();
      } catch (_) {}
    }

    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x334155, 0.85);
    hemiLight.position.set(0, 25, 0);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.18);
    sunLight.position.set(22, 34, 24);
    sunLight.castShadow = true;
    const shadowRes = isTouch ? 1024 : 2048;
    sunLight.shadow.mapSize.width = shadowRes;
    sunLight.shadow.mapSize.height = shadowRes;
    sunLight.shadow.camera.near = 4;
    sunLight.shadow.camera.far = 110;
    const shHalf = Math.max(22, halfTrackW + 18);
    sunLight.shadow.camera.left = -shHalf;
    sunLight.shadow.camera.right = shHalf;
    sunLight.shadow.camera.top = 34;
    sunLight.shadow.camera.bottom = -34;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.42);
    fillLight.position.set(-18, 16, -15);
    scene.add(fillLight);

    const camera = new THREE.PerspectiveCamera(44, 1.6, 0.25, 240);

    function syncSize() {
      const wrap = canvas.parentElement || canvas;
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.4 : 2));
      renderer.setSize(rect.width, rect.height, false);
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
    }
    syncSize();
    const onWinResize = () => syncSize();
    window.addEventListener("resize", onWinResize);
    let resizeObs = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObs = new ResizeObserver(() => syncSize());
      resizeObs.observe(canvas.parentElement || canvas);
    }

    // 1) Emerald Stadium Field (mowed stripes)
    const grassTex = trackRes(
      makeCanvasTex(
        512,
        512,
        (gctx, w, h) => {
          gctx.fillStyle = "#166534";
          gctx.fillRect(0, 0, w, h);
          gctx.fillStyle = "#15803d";
          for (let i = 0; i < 8; i++) {
            if (i % 2 === 0) gctx.fillRect(0, i * (h / 8), w, h / 8);
          }
        },
        4,
        14
      )
    );
    const grassMesh = new THREE.Mesh(
      trackRes(new THREE.PlaneGeometry(160, TRACK_WORLD_LEN + 90)),
      trackRes(new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92, metalness: 0.0 }))
    );
    grassMesh.rotation.x = -Math.PI / 2;
    grassMesh.position.set(0, -0.04, TRACK_WORLD_LEN * 0.5);
    grassMesh.receiveShadow = true;
    scene.add(grassMesh);

    // 2) Athletic Tartan Track (terracotta-burgundy surface + crisp white lanes)
    const trackTex = trackRes(
      makeCanvasTex(1024, 1024, (tctx, w, h) => {
        tctx.fillStyle = "#8c3b3b";
        tctx.fillRect(0, 0, w, h);
        // Subtle tartan grain & alternating lane shade
        const colW = w / laneCount;
        for (let i = 0; i < laneCount; i++) {
          if (i % 2 === 1) {
            tctx.fillStyle = "rgba(0,0,0,0.06)";
            tctx.fillRect(i * colW, 0, colW, h);
          }
          if (i > 0) {
            tctx.fillStyle = "#f8fafc";
            tctx.fillRect(i * colW - 3, 0, 6, h);
          }
        }
        // Outer white track boundary lines
        tctx.fillStyle = "#f8fafc";
        tctx.fillRect(0, 0, 10, h);
        tctx.fillRect(w - 10, 0, 10, h);
      })
    );
    const trackSurf = new THREE.Mesh(
      trackRes(new THREE.PlaneGeometry(trackW, TRACK_WORLD_LEN + 18)),
      trackRes(new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.85, metalness: 0.02 }))
    );
    trackSurf.rotation.x = -Math.PI / 2;
    trackSurf.position.set(0, 0.002, TRACK_WORLD_LEN * 0.5 + 3);
    trackSurf.receiveShadow = true;
    scene.add(trackSurf);

    // Curbs alongside the track
    const curbGeo = trackRes(new THREE.BoxGeometry(0.38, 0.14, TRACK_WORLD_LEN + 18));
    const curbMat = trackRes(new THREE.MeshStandardMaterial({ color: srgbColor(0xf1f5f9), roughness: 0.55 }));
    [-1, 1].forEach((side) => {
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(side * (halfTrackW + 0.19), 0.05, TRACK_WORLD_LEN * 0.5 + 3);
      curb.receiveShadow = true;
      scene.add(curb);
    });

    // Start line, distance markers (50m..250m), and Finish line checkered strip
    const stripeMat = trackRes(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
    const startLine = new THREE.Mesh(trackRes(new THREE.PlaneGeometry(trackW, 0.42)), stripeMat);
    startLine.rotation.x = -Math.PI / 2;
    startLine.position.set(0, 0.008, 0);
    scene.add(startLine);

    const markerTex = (txt) =>
      trackRes(
        makeCanvasTex(256, 96, (mctx, w, h) => {
          mctx.fillStyle = "#0f2537";
          mctx.beginPath();
          mctx.roundRect(12, 12, w - 24, h - 24, 18);
          mctx.fill();
          mctx.strokeStyle = "#2dd4bf";
          mctx.lineWidth = 4;
          mctx.stroke();
          mctx.fillStyle = "#f8fafc";
          mctx.font = "800 38px 'JetBrains Mono', monospace";
          mctx.textAlign = "center";
          mctx.textBaseline = "middle";
          mctx.fillText(txt, w / 2, h / 2 + 2);
        })
      );

    [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6].forEach((ratio, idx) => {
      const zPos = ratio * TRACK_WORLD_LEN;
      const lineM = new THREE.Mesh(trackRes(new THREE.PlaneGeometry(trackW, 0.18)), stripeMat);
      lineM.rotation.x = -Math.PI / 2;
      lineM.position.set(0, 0.007, zPos);
      scene.add(lineM);

      const boardMat = trackRes(new THREE.SpriteMaterial({ map: markerTex(`${(idx + 1) * 50}m`), transparent: true }));
      [-1, 1].forEach((side) => {
        const sp = new THREE.Sprite(boardMat);
        sp.position.set(side * (halfTrackW + 1.45), 1.05, zPos);
        sp.scale.set(2.2, 0.85, 1);
        scene.add(sp);
      });
    });

    // Checkered Finish Mat at z = TRACK_WORLD_LEN
    const finishMatTex = trackRes(
      makeCanvasTex(512, 64, (fctx, w, h) => {
        const sq = 32;
        for (let x = 0; x < w; x += sq) {
          for (let y = 0; y < h; y += sq) {
            fctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? "#f8fafc" : "#0f172a";
            fctx.fillRect(x, y, sq, sq);
          }
        }
      })
    );
    const finishMatMesh = new THREE.Mesh(
      trackRes(new THREE.PlaneGeometry(trackW, 1.35)),
      trackRes(new THREE.MeshBasicMaterial({ map: finishMatTex }))
    );
    finishMatMesh.rotation.x = -Math.PI / 2;
    finishMatMesh.position.set(0, 0.01, TRACK_WORLD_LEN);
    scene.add(finishMatMesh);

    // Finish Line Gantry Arch + Taut Tape
    const gantryPillarMat = trackRes(
      new THREE.MeshStandardMaterial({ color: srgbColor(0x0f2942), roughness: 0.35, metalness: 0.55 })
    );
    const gantryTealMat = trackRes(
      new THREE.MeshStandardMaterial({ color: srgbColor(0x0d9488), roughness: 0.35, metalness: 0.35 })
    );
    const pillarGeo = trackRes(new THREE.CylinderGeometry(0.24, 0.28, 4.6, 16));
    [-1, 1].forEach((side) => {
      const pil = new THREE.Mesh(pillarGeo, gantryPillarMat);
      pil.position.set(side * (halfTrackW + 0.9), 2.3, TRACK_WORLD_LEN);
      pil.castShadow = true;
      scene.add(pil);
    });
    const finishBannerTex = trackRes(
      makeCanvasTex(1024, 160, (bctx, w, h) => {
        bctx.fillStyle = "#0f2537";
        bctx.fillRect(0, 0, w, h);
        bctx.fillStyle = "#0d9488";
        bctx.fillRect(0, 0, w, 16);
        bctx.fillRect(0, h - 16, w, 16);
        bctx.fillStyle = "#f8fafc";
        bctx.font = "800 58px 'JetBrains Mono', 'Noto Sans KR', sans-serif";
        bctx.textAlign = "center";
        bctx.textBaseline = "middle";
        bctx.fillText("🏁  DI LAB PROCTOR SPRINT · FINISH  🏁", w / 2, h / 2 + 2);
      })
    );
    const bannerBox = new THREE.Mesh(
      trackRes(createRoundedBoxGeo(trackW + 2.4, 1.05, 0.45, 0.08)),
      trackRes(new THREE.MeshStandardMaterial({ map: finishBannerTex, roughness: 0.4 }))
    );
    bannerBox.position.set(0, 4.35, TRACK_WORLD_LEN);
    bannerBox.castShadow = true;
    scene.add(bannerBox);

    const finishTape = new THREE.Mesh(
      trackRes(new THREE.BoxGeometry(trackW + 0.8, 0.12, 0.05)),
      trackRes(new THREE.MeshStandardMaterial({ color: srgbColor(0xf8fafc), emissive: srgbColor(0x38bdf8), emissiveIntensity: 0.25 }))
    );
    finishTape.position.set(0, 0.82, TRACK_WORLD_LEN);
    scene.add(finishTape);

    // 3) Tiered Stadium Bleachers & Light Towers on Left and Right Sides
    const bleacherBaseMat = trackRes(new THREE.MeshStandardMaterial({ color: srgbColor(0x334155), roughness: 0.78 }));
    const bleacherSeatMat = trackRes(new THREE.MeshStandardMaterial({ color: srgbColor(0x1e3a52), roughness: 0.65 }));
    const crowdColors = [0x38bdf8, 0x2dd4bf, 0xfbbf24, 0xf8fafc, 0xf43f5e, 0x94a3b8];
    const crowdGeo = trackRes(new THREE.SphereGeometry(0.24, 8, 8));
    const crowdMats = crowdColors.map((hex) =>
      trackRes(new THREE.MeshStandardMaterial({ color: srgbColor(hex), roughness: 0.7 }))
    );

    [-1, 1].forEach((side) => {
      const standX = side * (halfTrackW + 5.2);
      for (let tier = 0; tier < 3; tier++) {
        const tierMesh = new THREE.Mesh(
          trackRes(new THREE.BoxGeometry(2.6, 1.15 + tier * 1.15, TRACK_WORLD_LEN + 12)),
          tier % 2 === 0 ? bleacherBaseMat : bleacherSeatMat
        );
        tierMesh.position.set(standX + side * tier * 2.5, (1.15 + tier * 1.15) * 0.5, TRACK_WORLD_LEN * 0.5 + 2);
        tierMesh.receiveShadow = true;
        scene.add(tierMesh);

        for (let zc = 4; zc < TRACK_WORLD_LEN + 4; zc += 5.5) {
          const dot = new THREE.Mesh(crowdGeo, crowdMats[Math.abs(Math.floor(zc * 3 + tier)) % crowdMats.length]);
          dot.position.set(
            standX + side * (tier * 2.5 - 0.3),
            1.35 + tier * 1.15,
            zc + ((tier * 1.7) % 2.4)
          );
          scene.add(dot);
        }
      }
      // Trackside low advertising rail
      const rail = new THREE.Mesh(
        trackRes(new THREE.BoxGeometry(0.28, 0.75, TRACK_WORLD_LEN + 14)),
        gantryTealMat
      );
      rail.position.set(side * (halfTrackW + 2.3), 0.38, TRACK_WORLD_LEN * 0.5 + 2);
      scene.add(rail);
    });

    // 4) Spawn Real MetaLab 3D Characters for Each Selected Runner
    const avatarFactory = createAvatarFactory({ scene, track: trackRes });
    const ringGeo = trackRes(new THREE.RingGeometry(0.62, 0.84, 28));
    const streakGeo = trackRes(new THREE.BoxGeometry(0.08, 0.08, 1.05));
    const starGeo = trackRes(new THREE.SphereGeometry(0.11, 10, 8));
    const starMat = trackRes(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
    const boostMat = trackRes(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
    );

    const avatarMap = new Map();
    runners.forEach((r) => {
      const av = avatarFactory.createAvatar3D({
        shirtHex: r.color,
        hairHex: "#1e293b",
        label: r.nameKo,
        isPI: Boolean(r.isPI),
        isPlayer: false,
        scaleX: 1.42,
        scaleY: 1.42,
        scaleZ: 1.42,
        faceUrl: r.faceUrl || "",
        memberPhoto: r.photo || ""
      });

      const laneX = (r.lane - (laneCount - 1) * 0.5) * laneW;
      av.root.position.set(laneX, 0, 0);

      // Boost FX group (cyan ground aura + speed streaks)
      const boostFx = new THREE.Group();
      const aura = new THREE.Mesh(ringGeo, boostMat);
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.04;
      boostFx.add(aura);
      [-0.36, 0, 0.36].forEach((sx, k) => {
        const st = new THREE.Mesh(streakGeo, boostMat);
        st.position.set(sx, 0.45 + (k === 1 ? 0.28 : 0), -0.85);
        boostFx.add(st);
      });
      boostFx.visible = false;
      av.root.add(boostFx);

      // Trip FX group (orbiting dizzy stars)
      const tripFx = new THREE.Group();
      tripFx.position.set(0, 1.35, 0.45);
      for (let k = 0; k < 3; k++) {
        const star = new THREE.Mesh(starGeo, starMat);
        const a = (k / 3) * Math.PI * 2;
        star.position.set(Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38);
        tripFx.add(star);
      }
      tripFx.visible = false;
      av.root.add(tripFx);

      avatarMap.set(r.id, {
        laneX,
        av,
        boostFx,
        tripFx,
        baseNameText: r.nameKo
      });
    });

    const camTarget = new THREE.Vector3(0, 1.0, 2);
    const camPosDesired = new THREE.Vector3();
    const camLookDesired = new THREE.Vector3();

    scene3d = {
      renderer,
      scene,
      camera,
      sunLight,
      finishTape,
      avatarMap,
      laneW,
      halfTrackW,
      camTarget,
      camPosDesired,
      camLookDesired,
      camInitialized: false,
      disposables,
      resizeObs,
      onWinResize,
      idleRafId: null
    };

    updateRace3D(0.016);

    // Gentle idle animation loop when in countdown or finished ceremony pose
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
    const { renderer, scene, camera, sunLight, finishTape, avatarMap, halfTrackW, camTarget, camPosDesired, camLookDesired } = scene3d;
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

      const { av, boostFx, tripFx, laneX } = entry;
      const zDisplay = r.state === "finished" ? TRACK_WORLD_LEN + 1.8 + (r.rank % 3) * 0.55 : worldZ;
      av.root.position.set(laneX, 0, zDisplay);

      if (raceState.phase === "countdown") {
        av.bodyPivot.position.y = 0;
        av.bodyPivot.rotation.x = 0.16;
        av.bodyPivot.rotation.z = 0;
        av.legL.rotation.x = 0.25;
        av.legR.rotation.x = -0.25;
        av.armL.rotation.x = -0.5;
        av.armR.rotation.x = 0.35;
        boostFx.visible = false;
        tripFx.visible = false;
      } else if (r.state === "finished") {
        const hop = Math.abs(Math.sin(nowSec * 6.5 + r.lane)) * 0.22;
        av.bodyPivot.position.y = hop;
        av.bodyPivot.rotation.x = 0;
        av.bodyPivot.rotation.z = Math.sin(nowSec * 4 + r.lane) * 0.06;
        av.legL.rotation.x = 0;
        av.legR.rotation.x = 0;
        av.armL.rotation.x = -2.65;
        av.armR.rotation.x = -2.65;
        boostFx.visible = false;
        tripFx.visible = false;
      } else if (r.state === "trip") {
        av.bodyPivot.rotation.x += (1.18 - av.bodyPivot.rotation.x) * Math.min(1, dt * 14);
        av.bodyPivot.position.y += (0.28 - av.bodyPivot.position.y) * Math.min(1, dt * 14);
        av.bodyPivot.rotation.z = Math.sin(nowSec * 16) * 0.14;
        av.legL.rotation.x = -0.55;
        av.legR.rotation.x = -0.25;
        av.armL.rotation.x = -1.25;
        av.armR.rotation.x = -1.25;
        boostFx.visible = false;
        tripFx.visible = true;
        tripFx.rotation.y += dt * 9;
      } else {
        const isBoost = r.state === "boost";
        const amp = isBoost ? 0.92 : 0.68;
        const sw = Math.sin(r.stridePhase) * amp;
        av.legL.rotation.x = sw;
        av.legR.rotation.x = -sw;
        av.armL.rotation.x = -sw * 0.85;
        av.armR.rotation.x = sw * 0.85;
        av.bodyPivot.position.y = Math.abs(Math.cos(r.stridePhase)) * (isBoost ? 0.14 : 0.08);
        av.bodyPivot.rotation.x += ((isBoost ? 0.28 : 0.14) - av.bodyPivot.rotation.x) * Math.min(1, dt * 12);
        av.bodyPivot.rotation.z = 0;
        boostFx.visible = isBoost;
        if (isBoost) boostFx.rotation.y += dt * 6;
        tripFx.visible = false;
      }
    });

    avgZ /= Math.max(1, runners.length);
    if (finishTape) {
      finishTape.visible = raceState.finishOrder.length === 0;
    }

    // Dynamic Camera Modes (broadcast shows characters' real MetaLab front faces!)
    const packFocusZ = raceState.phase === "finished" ? TRACK_WORLD_LEN + 0.5 : leadZ * 0.68 + avgZ * 0.32;
    if (raceState.camMode === "chase") {
      camPosDesired.set(0, 6.2 + Math.min(4, runners.length * 0.25), packFocusZ - 12.5);
      camLookDesired.set(0, 1.1, Math.min(TRACK_WORLD_LEN + 6, packFocusZ + 9.5));
    } else if (raceState.camMode === "overview") {
      const spanMid = Math.max(12, Math.min(TRACK_WORLD_LEN - 8, (leadZ + minZ) * 0.5));
      camPosDesired.set(halfTrackW + 18.5, 14.5 + Math.min(6, runners.length * 0.4), spanMid - 8);
      camLookDesired.set(0, 0.8, spanMid + 6);
    } else {
      // Broadcast front-quarter view: clearly displays MetaLab 3D faces + full lanes
      camPosDesired.set(halfTrackW + 7.2, 5.4 + Math.min(2.6, runners.length * 0.18), packFocusZ + 11.2);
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

    // Move directional shadow frustum along the pack
    sunLight.position.set(22, 34, packFocusZ + 16);
    sunLight.target.position.set(0, 0, packFocusZ);
    sunLight.target.updateMatrixWorld();

    renderer.render(scene, camera);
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

    activeRoot.innerHTML = `
      <div class="race-top-bar">
        <div>
          <div class="page-eyebrow">DI Lab Playground · Mini-Game #02 · MetaLab 3D Stadium</div>
          <h1 class="page-title" style="margin-bottom:4px;">Run for Free!</h1>
          <p class="page-desc" style="margin-bottom:0;">시험감독 달리기 대결 · 메타랩 3D 캐릭터들이 3D 경기장을 달립니다. 참가자와 당첨 기준을 고르고 START를 누르면 3, 2, 1 카운트다운 후 약 30초 자동 레이스로 순위를 정합니다.</p>
        </div>
        <div class="race-top-actions">
          <button type="button" class="filter-btn" id="race-sfx-btn">${raceState.muted ? "SFX Off" : "SFX On"}</button>
          <button type="button" class="filter-btn" id="pg-back-to-hub">&larr; 플레이그라운드 허브</button>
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
        raceState.phase === "finished"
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
    raceState.phase = "setup";
    renderAll();
    loadHistoryFromRemote();
  };
})();
