// Unified YHIH Engine — Lightweight Core (Renderer, Sky, Voxel Materials, Builder, FX, SFX, Auth/FaceUV)
// Shared across Your Home Is Here, Superliminal Meta Laboratory, and Run for Free!

(function () {
  if (typeof window === "undefined") return;
  if (window.YHIHCore) return;

  const config = {
    assetBase: "../assets/"
  };

  const CUSTOM_FACE_UV_KEY = "yhih_custom_face_uv_v1";
  const PLAYER_NAME_KEY = "yhih_player_name_v1";
  const GH_TOKEN_KEY = "dilab_gh_token";
  const GFX_QUALITY_KEY = "yhih_gfx_quality_v1";
  const YHIH_API_ORIGIN = String((window.DILAB_CONFIG && window.DILAB_CONFIG.yhihApiOrigin) || "").replace(/\/+$/, "");
  const MEMBER_LINKS_API = YHIH_API_ORIGIN ? `${YHIH_API_ORIGIN}/api/member-links` : "";

  const SEED_LAB_ROSTER = [
    { id: "joonhee-kang", nameKo: "강준희", nameEn: "Joonhee Kang", faceUv: "assets/face_uv_01.jpg", faceFile: "face_uv_01.jpg", boothIds: ["pi"], boothId: "pi", active: true },
    { id: "gaheun-shin", nameKo: "신가흔", nameEn: "Gaheun Shin", faceUv: "assets/face_uv_06.jpg", faceFile: "face_uv_06.jpg", boothIds: ["kg"], boothId: "kg", active: true },
    { id: "mugeun-son", nameKo: "손무근", nameEn: "Mu Geun Son", faceUv: "assets/face_uv_04.jpg", faceFile: "face_uv_04.jpg", boothIds: ["lmo"], boothId: "lmo", active: true },
    { id: "hyeonji-shin", nameKo: "신현지", nameEn: "Hyeonji Shin", faceUv: "assets/face_uv_05.jpg", faceFile: "face_uv_05.jpg", boothIds: ["kg"], boothId: "kg", active: true },
    { id: "unhwan-lee", nameKo: "이운환", nameEn: "Un Hwan Lee", faceUv: "assets/face_uv_07.jpg", faceFile: "face_uv_07.jpg", boothIds: ["lime"], boothId: "lime", active: true },
    { id: "soyun-lee", nameKo: "이소윤", nameEn: "Soyun Lee", faceUv: "assets/face_uv_08.jpg", faceFile: "face_uv_08.jpg", boothIds: ["sac"], boothId: "sac", active: true },
    { id: "seongho-lee", nameKo: "이성호", nameEn: "Seongho Lee", faceUv: "assets/face_uv_09.jpg", faceFile: "face_uv_09.jpg", boothIds: ["aibat"], boothId: "aibat", active: true },
    { id: "bokyeong-kim", nameKo: "김보경", nameEn: "Bokyeong Kim", faceUv: "assets/face_uv_10.jpg", faceFile: "face_uv_10.jpg", boothIds: ["kg"], boothId: "kg", active: true },
    { id: "huiyeol-lee", nameKo: "이희열", nameEn: "Huiyeol Lee", faceUv: "assets/face_uv_11.jpg", faceFile: "face_uv_11.jpg", boothIds: ["sac", "hpc"], boothId: "sac", active: true },
    { id: "sohyun-suk", nameKo: "석소현", nameEn: "Sohyun Suk", faceUv: "assets/face_uv_12.jpg", faceFile: "face_uv_12.jpg", boothIds: ["kg"], boothId: "kg", active: true },
    { id: "hyeokjin-seo", nameKo: "서혁진", nameEn: "Hyeok Jin Seo", faceUv: "assets/face_uv_13.jpg", faceFile: "face_uv_13.jpg", boothIds: ["kg"], boothId: "kg", active: true },
    { id: "chaeyun-jin", nameKo: "진채윤", nameEn: "Chaeyun Jin", faceUv: "assets/face_uv_14.jpg", faceFile: "face_uv_14.jpg", boothIds: ["robot"], boothId: "robot", active: true }
  ];

  // Live unified roster (mutated in-place from content/people.json and /api/member-links).
  const OFFICIAL_LAB_ROSTER = SEED_LAB_ROSTER.map((m) => Object.assign({}, m, { boothIds: m.boothIds.slice() }));
  const LAB_FACE_UV_FILES = {};
  const aliasesByMember = new Map();
  const rosterListeners = [];
  let rosterFromWorker = false;

  function normalizeLoginKey(login) {
    return String(login || "").trim().toLowerCase();
  }

  function getLinkedMemberName(ghLogin) {
    const exact = normalizeLoginKey(ghLogin);
    if (!exact) return "";
    if (Object.prototype.hasOwnProperty.call(memberLinkCache.byLogin, exact)) {
      return memberLinkCache.byLogin[exact] || "";
    }
    return "";
  }

  function normalizeRosterEntry(raw) {
    if (!raw || typeof raw !== "object" || raw.active === false) return null;
    const nameKo = String(raw.nameKo || "").replace(/\s*\([^)]*\)\s*/g, "").trim();
    const nameEn = String(raw.nameEn || raw.name || "").replace(/\s*\([^)]*\)\s*/g, "").trim();
    if (!nameKo) return null;
    const faceRaw = String(raw.faceUv || raw.faceFile || "").trim();
    const faceFile = faceRaw ? faceRaw.replace(/^\.\.\/assets\//i, "").replace(/^assets\//i, "") : "";
    const faceUv = faceFile ? `assets/${faceFile}` : "";
    const boothIds = Array.isArray(raw.boothIds)
      ? raw.boothIds.map((b) => String(b || "").trim().toLowerCase()).filter(Boolean)
      : raw.boothId
      ? [String(raw.boothId).trim().toLowerCase()]
      : [];
    const aliases = Array.isArray(raw.aliases) ? raw.aliases.slice() : null;
    return {
      id: String(raw.id || normKey(nameEn || nameKo)),
      nameKo,
      nameEn: nameEn || nameKo,
      faceUv,
      faceFile,
      boothIds,
      boothId: boothIds[0] || "",
      active: true,
      aliases
    };
  }

  function mergeAliasesForEntry(entry) {
    const keys = [normKey(entry.nameKo), entry.id ? String(entry.id).toLowerCase() : ""].filter(Boolean);
    if (Array.isArray(entry.aliases) && entry.aliases.length > 0) {
      for (const k of keys) {
        const set = aliasesByMember.get(k) || new Set();
        for (const al of entry.aliases) {
          const clean = String(al || "").trim();
          if (clean) set.add(clean);
        }
        aliasesByMember.set(k, set);
      }
    }
    const merged = new Set();
    for (const k of keys) {
      const set = aliasesByMember.get(k);
      if (set) set.forEach((al) => merged.add(al));
    }
    return Array.from(merged);
  }

  function rebuildFaceUvIndex() {
    for (const k of Object.keys(LAB_FACE_UV_FILES)) delete LAB_FACE_UV_FILES[k];
    // Pre-count given-name tokens across roster so colliding first names are never blindly indexed.
    const givenCounts = new Map();
    const parsedNames = OFFICIAL_LAB_ROSTER.map((m) => {
      const parts = String(m.nameEn || "").trim().split(/\s+/).filter(Boolean);
      const last = parts.length >= 2 ? parts[parts.length - 1] : "";
      const given = parts.length >= 2 ? parts.slice(0, -1).join("") : "";
      const givenKey = normKey(given);
      if (givenKey.length >= 3) {
        givenCounts.set(givenKey, (givenCounts.get(givenKey) || 0) + 1);
      }
      return { m, last, given, givenKey };
    });

    for (const { m, last, given, givenKey } of parsedNames) {
      const f = m.faceFile || m.faceUv;
      if (!f) continue;
      const keys = new Set();
      if (m.nameKo) keys.add(normKey(m.nameKo));
      if (m.nameEn) {
        keys.add(normKey(m.nameEn));
        if (last && given) {
          keys.add(normKey(`${last}${given}`));
        }
        if (givenKey.length >= 3 && givenCounts.get(givenKey) === 1) {
          keys.add(givenKey);
        }
      }
      if (m.id) keys.add(normKey(m.id));
      for (const al of mergeAliasesForEntry(m)) keys.add(normKey(al));
      keys.forEach((k) => {
        if (k) LAB_FACE_UV_FILES[k] = f;
      });
    }
  }

  function applyUnifiedRoster(entries, opts) {
    const fromWorker = Boolean(opts && opts.fromWorker);
    const clean = [];
    const seen = new Set();
    for (const raw of Array.isArray(entries) ? entries : []) {
      const item = normalizeRosterEntry(raw);
      if (!item || seen.has(item.nameKo)) continue;
      seen.add(item.nameKo);
      item.aliases = mergeAliasesForEntry(item);
      clean.push(item);
    }
    if (!clean.length) return OFFICIAL_LAB_ROSTER;
    if (fromWorker) {
      rosterFromWorker = true;
    } else if (rosterFromWorker) {
      // Worker roster is fresher than cached people.json; preserve merged aliases and rebuild index only.
      rebuildFaceUvIndex();
      return OFFICIAL_LAB_ROSTER;
    }
    OFFICIAL_LAB_ROSTER.splice(0, OFFICIAL_LAB_ROSTER.length, ...clean);
    rebuildFaceUvIndex();
    for (const cb of rosterListeners) {
      try { cb(OFFICIAL_LAB_ROSTER); } catch (_) {}
    }
    return OFFICIAL_LAB_ROSTER;
  }

  function syncRosterFromLabData(labData) {
    const d = labData || (typeof window !== "undefined" ? window.LAB_DATA : null);
    if (!d || typeof d !== "object") return OFFICIAL_LAB_ROSTER;
    const raw = [];
    if (d.pi && typeof d.pi === "object" && d.pi.nameKo) raw.push(d.pi);
    for (const grp of Array.isArray(d.memberGroups) ? d.memberGroups : []) {
      for (const m of grp && Array.isArray(grp.members) ? grp.members : []) {
        if (m && typeof m === "object") raw.push(m);
      }
    }
    if (raw.length > 0) applyUnifiedRoster(raw, { fromWorker: false });
    return OFFICIAL_LAB_ROSTER;
  }

  function onRosterUpdated(cb) {
    if (typeof cb === "function" && !rosterListeners.includes(cb)) {
      rosterListeners.push(cb);
    }
  }

  rebuildFaceUvIndex();
  syncRosterFromLabData();
  if (window.DILabContent && window.DILabContent.ready && typeof window.DILabContent.ready.then === "function") {
    window.DILabContent.ready.then(() => syncRosterFromLabData()).catch(() => {});
  }

  const memberLinkCache = {
    loaded: false,
    byLogin: {},
    byMember: {}
  };

  async function fetchMemberLinks(force) {
    if (!MEMBER_LINKS_API || (memberLinkCache.loaded && !force)) return memberLinkCache;
    try {
      const res = await fetch(MEMBER_LINKS_API, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json && json.byLogin && typeof json.byLogin === "object") {
          memberLinkCache.byLogin = json.byLogin;
          memberLinkCache.byMember = json.byMember || {};
          memberLinkCache.loaded = true;
        }
        if (json && Array.isArray(json.roster) && json.roster.length > 0) {
          applyUnifiedRoster(json.roster, { fromWorker: true });
        }
      }
    } catch (_) {}
    return memberLinkCache;
  }

  async function submitMemberLink(memberName, tokenOpt, actionOpt) {
    if (!MEMBER_LINKS_API) return { ok: false, error: "멤버 연동 API 주소가 설정되지 않았습니다." };
    const tok = tokenOpt || getStoredAuthToken();
    if (!tok) return { ok: false, error: "GitHub 로그인이 필요합니다." };
    try {
      const res = await fetch(MEMBER_LINKS_API, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tok}`
        },
        body: JSON.stringify({ action: actionOpt || "link", memberName })
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json && json.ok) {
        if (json.byLogin) memberLinkCache.byLogin = json.byLogin;
        if (json.byMember) memberLinkCache.byMember = json.byMember;
        memberLinkCache.loaded = true;
        if (Array.isArray(json.roster) && json.roster.length > 0) {
          applyUnifiedRoster(json.roster, { fromWorker: true });
        }
        return { ok: true, data: json };
      }
      return { ok: false, error: (json && json.error) || `HTTP ${res.status}` };
    } catch (_) {
      return { ok: false, error: "네트워크 오류로 연동에 실패했습니다." };
    }
  }

  function resolveLinkedMember(ghLogin, ghName) {
    const linkedKo = getLinkedMemberName(ghLogin);
    if (linkedKo) {
      return OFFICIAL_LAB_ROSTER.find((m) => m.nameKo === linkedKo) || null;
    }
    const nk = normKey(ghName || "");
    if (nk) {
      const matched = OFFICIAL_LAB_ROSTER.find(
        (m) => normKey(m.nameKo) === nk || normKey(m.nameEn) === nk
      );
      if (matched) return matched;
    }
    return null;
  }

  const isTouchOnlyDevice =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches &&
    !window.matchMedia("(any-pointer: fine)").matches;

  function getGraphicsQuality() {
    try {
      const saved = window.localStorage.getItem(GFX_QUALITY_KEY);
      if (saved === "low" || saved === "high") return saved;
    } catch (_) {}
    return isTouchOnlyDevice ? "low" : "high";
  }

  function setGraphicsQuality(level) {
    const next = level === "low" ? "low" : "high";
    try {
      window.localStorage.setItem(GFX_QUALITY_KEY, next);
    } catch (_) {}
    return next;
  }

  function applyQualityToMaterial(mat, level) {
    if (!mat || !mat.userData || !mat.userData.__pbrBackup) return;
    const bk = mat.userData.__pbrBackup;
    const isLow = level === "low";
    const wantNormal = isLow ? null : bk.normalMap;
    const wantRoughMap = isLow ? null : bk.roughnessMap;
    const wantRough = isLow ? bk.fallbackRoughness : bk.highRoughness;
    const wantEnv = isLow ? 0.0 : bk.envMapIntensity;
    if (
      mat.normalMap !== wantNormal ||
      mat.roughnessMap !== wantRoughMap ||
      mat.roughness !== wantRough ||
      mat.envMapIntensity !== wantEnv
    ) {
      mat.normalMap = wantNormal;
      mat.roughnessMap = wantRoughMap;
      mat.roughness = wantRough;
      mat.envMapIntensity = wantEnv;
      mat.needsUpdate = true;
    }
  }

  function applyGraphicsQualityToScene(scene, renderer, opts) {
    const o = opts || {};
    const level = o.level || getGraphicsQuality();
    const isLow = level === "low";
    if (scene) {
      if (isLow) {
        if (scene.environment && !scene.userData.__pbrEnvBackup) {
          scene.userData.__pbrEnvBackup = scene.environment;
        }
        scene.environment = null;
      } else {
        const restoreEnv = o.envTexture || (scene.userData && scene.userData.__pbrEnvBackup) || null;
        if (restoreEnv) scene.environment = restoreEnv;
      }
      const seen = new Set();
      scene.traverse((obj) => {
        if (!obj || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m && !seen.has(m)) {
            seen.add(m);
            applyQualityToMaterial(m, level);
          }
        });
      });
    }
    if (cachedVoxelPalette && cachedVoxelPalette._rawMaterials) {
      Object.keys(cachedVoxelPalette._rawMaterials).forEach((k) => {
        applyQualityToMaterial(cachedVoxelPalette._rawMaterials[k], level);
      });
    }
    if (renderer && typeof o.syncSize === "function") {
      o.syncSize();
    }
    return level;
  }

  function normKey(s) {
    return String(s || "")
      .replace(/\s*\(.*?\)/g, "")
      .replace(/[\s_-]+/g, "")
      .toLowerCase();
  }

  function configure(opts) {
    if (!opts) return;
    if (typeof opts.assetBase === "string") {
      config.assetBase = opts.assetBase.endsWith("/") || opts.assetBase === ""
        ? opts.assetBase
        : `${opts.assetBase}/`;
    }
  }

  function resolveAsset(rawPath) {
    if (!rawPath) return "";
    const s = String(rawPath).trim();
    if (!s) return "";
    if (/^(https?:|data:|blob:|\/)/i.test(s)) return s;
    // Normalize paths that already start with ../assets/ or assets/
    const stripped = s.replace(/^\.\.\/assets\//i, "").replace(/^assets\//i, "");
    if (stripped !== s) return `${config.assetBase}${stripped}`;
    return `${config.assetBase}${s}`;
  }

  function getStoredAuthToken() {
    try {
      return window.localStorage.getItem(GH_TOKEN_KEY) || window.sessionStorage.getItem(GH_TOKEN_KEY) || "";
    } catch (_) {
      return "";
    }
  }

  function getStoredPlayerName() {
    try {
      return window.localStorage.getItem(PLAYER_NAME_KEY) || "";
    } catch (_) {
      return "";
    }
  }

  function getCustomFaceUv() {
    try {
      const raw = window.localStorage.getItem(CUSTOM_FACE_UV_KEY) || "";
      return raw ? resolveAsset(raw) : "";
    } catch (_) {
      return "";
    }
  }

  function setCustomFaceUv(val) {
    try {
      if (val) window.localStorage.setItem(CUSTOM_FACE_UV_KEY, val);
      else window.localStorage.removeItem(CUSTOM_FACE_UV_KEY);
    } catch (_) {}
  }

  function lookupFaceUvByName(nameOrLogin) {
    const linkedKo = getLinkedMemberName(nameOrLogin);
    if (linkedKo) {
      const m = OFFICIAL_LAB_ROSTER.find((x) => x.nameKo === linkedKo);
      const f = m && (m.faceUv || m.faceFile);
      if (f) return resolveAsset(f);
    }
    const k = normKey(nameOrLogin);
    if (!k) return "";
    const f = LAB_FACE_UV_FILES[k];
    return f ? resolveAsset(f) : "";
  }

  function resolveFaceUv(opts) {
    const o = opts || {};
    if (o.preferCustomForSelf) {
      const custom = getCustomFaceUv();
      if (custom) return custom;
    }
    if (o.faceUv) return resolveAsset(o.faceUv);
    if (o.ghLogin) {
      const byGh = lookupFaceUvByName(o.ghLogin);
      if (byGh) return byGh;
    }
    if (o.name) {
      const byName = lookupFaceUvByName(o.name);
      if (byName) return byName;
    }
    return "";
  }

  function drawRoundRect(ctx, x, y, w, h, r) {
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rad = Math.min(r || 0, w * 0.5, h * 0.5);
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function makeCanvasTex(w, h, drawFn, repX, repY, opts) {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    if (opts && opts.pixelArt) {
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
    }
    if (repX || repY) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repX || 1, repY || 1);
    }
    tex.anisotropy = (opts && opts.anisotropy) || 2;
    return tex;
  }

  function makeBillboardSprite(text, opts) {
    const o = opts || {};
    const bgHex = o.bg || "rgba(15, 29, 36, 0.88)";
    const borderHex = o.border || "#2dd4bf";
    const fgHex = o.fg || "#f8fafc";
    const fontSize = o.fontSize || 30;
    const worldH = o.worldHeight || 0.34;
    const alwaysOnTop = Boolean(o.alwaysOnTop);

    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 96;
    const ctx = cv.getContext("2d");
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      depthTest: !alwaysOnTop,
      fog: false
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.set((cv.width / cv.height) * worldH, worldH, 1);
    if (alwaysOnTop) sp.renderOrder = 10;

    function setLabel(nextText, overrideBorder) {
      const label = String(nextText || "");
      ctx.clearRect(0, 0, cv.width, cv.height);
      if (!label) {
        tex.needsUpdate = true;
        return;
      }
      let fs = fontSize;
      ctx.font = `700 ${fs}px 'Noto Sans KR', 'Inter', sans-serif`;
      let tw = ctx.measureText(label).width;
      if (tw > cv.width - 56) {
        fs = Math.max(18, Math.floor(fs * ((cv.width - 56) / Math.max(1, tw))));
        ctx.font = `700 ${fs}px 'Noto Sans KR', 'Inter', sans-serif`;
        tw = ctx.measureText(label).width;
      }
      const pw = Math.min(cv.width - 12, Math.max(112, tw + 44));
      const ph = Math.min(cv.height - 12, fs + 30);
      const x0 = (cv.width - pw) * 0.5;
      const y0 = (cv.height - ph) * 0.5;
      ctx.fillStyle = bgHex;
      ctx.beginPath();
      drawRoundRect(ctx, x0, y0, pw, ph, 16);
      ctx.fill();
      ctx.strokeStyle = overrideBorder || borderHex;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = fgHex;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, cv.width * 0.5, cv.height * 0.5 + 1);
      tex.needsUpdate = true;
    }

    setLabel(text);
    sp.userData.setLabel = setLabel;
    sp.userData.tex = tex;
    return sp;
  }

  // ── Procedural Photorealistic PBR Material Engine (Albedo + NormalMap + RoughnessMap + PMREM) ──
  // Characters (yhih_avatar.js) intentionally stay goofy & blocky; terrain, architecture, and real objects use PBR!
  let cachedVoxelPalette = null;
  const cachedPbrSets = Object.create(null);

  function hash2D(ix, iy, seed) {
    let n = (ix * 374761393 + iy * 668265263 + (seed || 0) * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967295;
  }

  function tileNoise2D(u, v, period, seed) {
    const x = u * period;
    const y = v * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const px0 = ((x0 % period) + period) % period;
    const py0 = ((y0 % period) + period) % period;
    const px1 = (px0 + 1) % period;
    const py1 = (py0 + 1) % period;
    const v00 = hash2D(px0, py0, seed);
    const v10 = hash2D(px1, py0, seed);
    const v01 = hash2D(px0, py1, seed);
    const v11 = hash2D(px1, py1, seed);
    const a = v00 + (v10 - v00) * sx;
    const b = v01 + (v11 - v01) * sx;
    return a + (b - a) * sy;
  }

  function tileFbm(u, v, basePeriod, octaves, seed) {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    let p = basePeriod;
    for (let o = 0; o < octaves; o++) {
      sum += tileNoise2D(u, v, p, (seed || 1) + o * 97) * amp;
      norm += amp;
      amp *= 0.5;
      p *= 2;
    }
    return sum / (norm || 1);
  }

  function clamp255(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v | 0;
  }

  function hexToRgbArr(hex) {
    const n = parseInt(String(hex || "#808080").replace("#", ""), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  const ALBEDO_ONLY_PRESETS = new Set([
    "grass", "grassTop", "grassSide", "dirt", "sand", "leaves",
    "carpet_teal", "carpet_cream", "fabric_woven",
    "plaster", "beige", "wall_slate_blue", "wall_teal",
    "acoustic_ceiling", "led_panel"
  ]);
  const NO_NORMAL_PRESETS = new Set([
    "marble", "polished_concrete", "lab_epoxy", "glass", "frosted_glass",
    "brushed_steel", "dark_steel", "aluminum_panel", "gold_block",
    "copper_block", "server_rack", "steel_grating"
  ]);
  const HIGH_RES_TRACK_PRESETS = new Set([
    "asphalt", "tartan_track", "curb_stripe", "guardrail"
  ]);
  const MAX_PIXEL_NORMAL_TILT_DEG = 35;

  function quantizeHeight4(hBuf) {
    const out = new Float32Array(hBuf.length);
    for (let i = 0; i < hBuf.length; i++) {
      const clamped = hBuf[i] < 0 ? 0 : hBuf[i] > 1 ? 1 : hBuf[i];
      out[i] = Math.round(clamped * 3) / 3;
    }
    return out;
  }

  function downsamplePbrToPixelGrid(srcCanvas, srcHeight, srcRough, srcSize, targetSize, opts) {
    const step = Math.max(1, Math.floor(srcSize / targetSize));
    const cutoutAlpha = Boolean(opts && opts.cutoutAlpha);
    const sCtx = srcCanvas.getContext("2d");
    const sPx = sCtx.getImageData(0, 0, srcSize, srcSize).data;

    const dstCv = document.createElement("canvas");
    dstCv.width = targetSize;
    dstCv.height = targetSize;
    const dCtx = dstCv.getContext("2d");
    const dImg = dCtx.createImageData(targetSize, targetSize);
    const dPx = dImg.data;
    const dstH = new Float32Array(targetSize * targetSize);
    const dstR = new Float32Array(targetSize * targetSize);
    const area = step * step;

    for (let ty = 0; ty < targetSize; ty++) {
      for (let tx = 0; tx < targetSize; tx++) {
        let sumR = 0, sumG = 0, sumB = 0, sumA = 0;
        let opqR = 0, opqG = 0, opqB = 0, opqCount = 0;
        let sumH = 0, sumRg = 0;
        const sy0 = ty * step;
        const sx0 = tx * step;
        for (let dy = 0; dy < step; dy++) {
          const rowOff = (sy0 + dy) * srcSize + sx0;
          for (let dx = 0; dx < step; dx++) {
            const si = rowOff + dx;
            const sp = si * 4;
            const a = sPx[sp + 3];
            sumR += sPx[sp];
            sumG += sPx[sp + 1];
            sumB += sPx[sp + 2];
            sumA += a;
            if (a >= 128) {
              opqR += sPx[sp];
              opqG += sPx[sp + 1];
              opqB += sPx[sp + 2];
              opqCount++;
            }
            sumH += srcHeight[si];
            sumRg += srcRough[si];
          }
        }
        const di = ty * targetSize + tx;
        const dp = di * 4;
        if (cutoutAlpha) {
          if (opqCount >= Math.ceil(area * 0.5)) {
            dPx[dp] = clamp255(Math.round(opqR / opqCount));
            dPx[dp + 1] = clamp255(Math.round(opqG / opqCount));
            dPx[dp + 2] = clamp255(Math.round(opqB / opqCount));
            dPx[dp + 3] = 255;
          } else {
            dPx[dp] = clamp255(Math.round(sumR / area));
            dPx[dp + 1] = clamp255(Math.round(sumG / area));
            dPx[dp + 2] = clamp255(Math.round(sumB / area));
            dPx[dp + 3] = 0;
          }
        } else {
          dPx[dp] = clamp255(Math.round(sumR / area));
          dPx[dp + 1] = clamp255(Math.round(sumG / area));
          dPx[dp + 2] = clamp255(Math.round(sumB / area));
          dPx[dp + 3] = clamp255(Math.round(sumA / area));
        }
        dstH[di] = sumH / area;
        dstR[di] = sumRg / area;
      }
    }
    dCtx.putImageData(dImg, 0, 0);
    return { canvas: dstCv, heightBuf: quantizeHeight4(dstH), roughBuf: dstR };
  }

  function heightBufToNormalTex(heightBuf, size, strength, opts) {
    const cv = document.createElement("canvas");
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext("2d");
    const img = ctx.createImageData(size, size);
    const out = img.data;
    const str = strength != null ? strength : 1.2;
    const maxTiltDeg = opts && opts.maxTiltDeg > 0 ? opts.maxTiltDeg : 0;
    const maxSlope = maxTiltDeg > 0 ? Math.tan((maxTiltDeg * Math.PI) / 180) : 0;
    const mask = size - 1;
    const isPow2 = (size & mask) === 0;
    const at = (x, y) => {
      const wx = isPow2 ? (x & mask) : (((x % size) + size) % size);
      const wy = isPow2 ? (y & mask) : (((y % size) + size) % size);
      return heightBuf[wy * size + wx];
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const tl = at(x - 1, y - 1);
        const t = at(x, y - 1);
        const tr = at(x + 1, y - 1);
        const l = at(x - 1, y);
        const r = at(x + 1, y);
        const bl = at(x - 1, y + 1);
        const b = at(x, y + 1);
        const br = at(x + 1, y + 1);
        const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
        const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
        let nx = -dx * str;
        // Canvas rows run downward while texture V runs upward, so the row gradient keeps its sign.
        let ny = dy * str;
        if (maxSlope > 0) {
          const slope = Math.hypot(nx, ny);
          if (slope > maxSlope) {
            const scale = maxSlope / slope;
            nx *= scale;
            ny *= scale;
          }
        }
        let nz = 1.0;
        const invLen = 1 / Math.hypot(nx, ny, nz);
        nx *= invLen;
        ny *= invLen;
        nz *= invLen;
        const idx = (y * size + x) * 4;
        out[idx] = clamp255((nx * 0.5 + 0.5) * 255);
        out[idx + 1] = clamp255((ny * 0.5 + 0.5) * 255);
        out[idx + 2] = clamp255((nz * 0.5 + 0.5) * 255);
        out[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (opts && opts.pixelAligned) {
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = isTouchOnlyDevice ? 4 : 8;
    } else {
      tex.anisotropy = 4;
    }
    return tex;
  }

  function roughBufToTex(roughBuf, size, opts) {
    const cv = document.createElement("canvas");
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext("2d");
    const img = ctx.createImageData(size, size);
    const out = img.data;
    for (let i = 0; i < size * size; i++) {
      const g = clamp255(roughBuf[i] * 255);
      const p = i * 4;
      out[p] = g;
      out[p + 1] = g;
      out[p + 2] = g;
      out[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (opts && opts.pixelAligned) {
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = isTouchOnlyDevice ? 4 : 8;
    } else {
      tex.anisotropy = 4;
    }
    return tex;
  }

  function finalizeAlbedoTex(cv, opts) {
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = opts && opts.pixelAligned ? THREE.NearestFilter : THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = isTouchOnlyDevice ? 4 : 8;
    return tex;
  }

  function getPbrTextureSet(presetId) {
    const id = String(presetId || "stone");
    if (cachedPbrSets[id]) return cachedPbrSets[id];

    const size = id === "asphalt" || id === "tartan_track" ? 256 : 128;
    const cv = document.createElement("canvas");
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext("2d");
    const img = ctx.createImageData(size, size);
    const px = img.data;
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);

    const isMetallic = id === "brushed_steel" || id === "dark_steel" || id === "server_rack" || id === "gold_block" || id === "copper_block" || id === "guardrail" || id === "aluminum_panel" || id === "steel_grating";
    const isPolishedStone = id === "marble" || id === "slate_tile" || id === "polished_concrete" || id === "terrazzo" || id === "tile_white" || id === "tile_gray" || id === "tile_black" || id === "lab_epoxy";
    const isStructural = id === "brick" || id === "slate_tile" || id === "corrugated_roof" || id === "guardrail" || id === "curb_stripe";
    const roughFloor = isMetallic ? 0.35 : isPolishedStone ? 0.38 : 0.60;

    let metalness = 0.03;
    let envMapIntensity = isMetallic ? 1.0 : isPolishedStone ? 0.70 : 0.35;
    const normalStrength = isStructural ? 1.6 : isMetallic ? 0.8 : 1.2;
    const normalScaleVal = isStructural ? 0.35 : isMetallic ? 0.20 : 0.30;
    let transparent = false;
    let opacity = 1.0;
    let emissive = 0x000000;
    let emissiveIntensity = 0;
    let usePostCanvas = null;

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const p = i * 4;
        let r = 128, g = 128, b = 128, a = 255;
        let h = 0.5;
        let rough = 0.82;

        if (id === "grass" || id === "grassTop") {
          const macro = tileFbm(u, v, 4, 3, 11);
          const blade = tileNoise2D(u * 2.4, v * 0.9, 24, 17);
          const fine = hash2D(x, y, 23);
          const stripe = 0.5 + 0.5 * Math.sin(u * Math.PI * 2);
          const lush = macro * 0.55 + blade * 0.30 + 0.0375 + fine * 0.075;
          r = 56 + lush * 48 + stripe * 7;
          g = 104 + lush * 70 + stripe * 10;
          b = 42 + lush * 32;
          h = blade * 0.65;
          rough = 0.86 + (1 - lush) * 0.12;
        } else if (id === "grassSide") {
          const lip = 0.24 + tileNoise2D(u, 0.2, 8, 31) * 0.09;
          const dirtN = tileFbm(u, v, 8, 3, 41);
          const fine = hash2D(x, y, 43);
          if (v < lip) {
            const blade = tileNoise2D(u * 2.2, v, 24, 19);
            r = 58 + blade * 44;
            g = 110 + blade * 62;
            b = 44 + blade * 28;
            h = 0.72 + blade * 0.24;
            rough = 0.90;
          } else {
            const pebble = fine > 0.965 ? 12 : 0;
            r = 98 + dirtN * 42 + pebble;
            g = 72 + dirtN * 30 + pebble * 0.8;
            b = 50 + dirtN * 24 + pebble * 0.6;
            h = dirtN * 0.55;
            rough = 0.93;
          }
        } else if (id === "dirt") {
          const macro = tileFbm(u, v, 6, 4, 51);
          const fine = hash2D(x, y, 57);
          const pebble = fine > 0.96 ? 1 : 0;
          r = 96 + macro * 46 + pebble * 14;
          g = 69 + macro * 34 + pebble * 12;
          b = 48 + macro * 24 + pebble * 10;
          h = macro * 0.68;
          rough = 0.90 + (1 - macro) * 0.08;
        } else if (id === "stone" || id === "moss_stone" || id === "ore_iron" || id === "ore_lithium" || id === "ore_gold") {
          const macro = tileFbm(u, v, 6, 4, 61);
          const crack = Math.abs(tileFbm(u + 0.15, v - 0.1, 8, 3, 67) - 0.5);
          const micro = hash2D(x, y, 71);
          const crevice = crack < 0.045 ? (crack / 0.045) : 1.0;
          const base = (110 + macro * 52 + micro * 8) * (0.76 + 0.24 * crevice);
          r = base * 0.98;
          g = base * 1.01;
          b = base * 1.06;
          h = macro * 0.62 * (0.5 + 0.5 * crevice);
          rough = 0.78 + (1 - crevice) * 0.18 + micro * 0.06;
          if (id === "moss_stone") {
            const mossN = tileFbm(u, v, 5, 3, 79);
            if (mossN > 0.56) {
              const t = Math.min(1, (mossN - 0.56) * 4.5);
              r = r * (1 - t) + (59.5 + micro * 11) * t;
              g = g * (1 - t) + (117 + micro * 18) * t;
              b = b * (1 - t) + (52.5 + micro * 9) * t;
              h += t * 0.22;
              rough = rough * (1 - t) + 0.96 * t;
            }
          } else if (id !== "stone") {
            const vein = tileFbm(u * 1.4, v * 1.4, 8, 3, id === "ore_iron" ? 83 : id === "ore_lithium" ? 89 : 97);
            if (vein > 0.69) {
              const t = Math.min(1, (vein - 0.69) * 6.0);
              const oc = id === "ore_iron" ? [216, 174, 140] : id === "ore_lithium" ? [56, 189, 248] : [250, 204, 21];
              r = r * (1 - t) + oc[0] * t;
              g = g * (1 - t) + oc[1] * t;
              b = b * (1 - t) + oc[2] * t;
              h += t * 0.30;
              rough = rough * (1 - t) + 0.24 * t;
            }
          }
        } else if (id === "sand") {
          const ripple = 0.5 + 0.5 * Math.sin((v * 5 + tileFbm(u, v, 4, 2, 101) * 0.9) * Math.PI * 2);
          const grain = hash2D(x, y, 103);
          r = 212 + ripple * 20 + (grain - 0.5) * 9;
          g = 194 + ripple * 18 + (grain - 0.5) * 8;
          b = 152 + ripple * 14 + (grain - 0.5) * 7;
          h = ripple * 0.65;
          rough = grain > 0.93 ? 0.38 : 0.90;
        } else if (id === "concrete_gray" || id === "concrete") {
          const n = tileFbm(u, v, 6, 4, 113);
          const pit = hash2D(x, y, 127);
          const seam = x < 2 || y < 2 ? 0.84 : 1.0;
          const vBase = (118 + n * 32 - (pit < 0.04 ? 11 : 0)) * seam;
          r = vBase * 0.97;
          g = vBase * 1.0;
          b = vBase * 1.05;
          h = (n * 0.55 + 0.35) * seam;
          rough = 0.80 + (1 - n) * 0.14;
        } else if (id === "plaster" || id === "beige") {
          const baseRgb = id === "beige" ? [222, 211, 192] : [229, 234, 240];
          const stucco = tileFbm(u, v, 10, 3, 131);
          const micro = hash2D(x, y, 137);
          const d = (stucco - 0.5) * 18 + (micro - 0.5) * 4;
          r = baseRgb[0] + d;
          g = baseRgb[1] + d;
          b = baseRgb[2] + d;
          h = stucco * 0.7;
          rough = 0.82 + (1 - stucco) * 0.10;
        } else if (id === "marble") {
          const warp = tileFbm(u, v, 4, 4, 149);
          const veinRaw = Math.abs(Math.sin((u * 2.0 + v * 1.0 + warp * 2.2) * Math.PI));
          const vein = Math.pow(1 - Math.min(1, veinRaw * 2.6), 3.0);
          const micro = tileNoise2D(u, v, 16, 151);
          r = 240 - vein * 66 + (micro - 0.5) * 8;
          g = 243 - vein * 62 + (micro - 0.5) * 8;
          b = 248 - vein * 52 + (micro - 0.5) * 8;
          h = 0.65 - vein * 0.16 + micro * 0.08;
          rough = 0.14 + vein * 0.22 + micro * 0.06;
        } else if (id === "slate_tile") {
          const gx = (u * 2) % 1;
          const gy = (v * 2) % 1;
          const isGrout = gx < 0.032 || gx > 0.968 || gy < 0.032 || gy > 0.968;
          const tileSeed = Math.floor(u * 2) * 3 + Math.floor(v * 2) * 7;
          const n = tileFbm(u, v, 8, 3, 163 + tileSeed);
          const fine = hash2D(x, y, 167);
          if (isGrout) {
            r = 34; g = 42; b = 54;
            h = 0.12;
            rough = 0.95;
          } else {
            const shade = 64 + n * 34 + (tileSeed % 3) * 4 + (fine - 0.5) * 4;
            r = shade * 0.88;
            g = shade * 0.98;
            b = shade * 1.12;
            h = 0.62 + n * 0.24;
            rough = 0.28 + (1 - n) * 0.20;
          }
        } else if (id === "planks" || id === "dark_oak" || id === "wood_oak" || id === "wood_panel") {
          const isVert = id === "wood_panel";
          const au = isVert ? v : u;
          const av = isVert ? u : v;
          const strips = isVert ? 6 : 4;
          const stripIdx = Math.floor(av * strips);
          const localV = (av * strips) % 1;
          const seam = localV < 0.045 || localV > 0.955;
          const endJoint = !isVert && Math.abs(((au + stripIdx * 0.37) % 1) - 0.5) < 0.008;
          const warp = tileFbm(au, av, 4, 3, 173 + stripIdx * 11);
          const ring = 0.5 + 0.5 * Math.sin((av * 22 + warp * 5.2 + stripIdx * 1.7) * Math.PI * 2);
          const fiber = tileNoise2D(au * 0.5, av * 6.0, 24, 179);
          const palette = id === "dark_oak"
            ? [76, 52, 36]
            : id === "wood_panel"
            ? [126, 84, 54]
            : [168, 122, 76];
          const tone = 0.84 + ring * 0.20 + (fiber - 0.5) * 0.12 + ((stripIdx % 3) - 1) * 0.04;
          if (seam || endJoint) {
            r = palette[0] * 0.36;
            g = palette[1] * 0.34;
            b = palette[2] * 0.32;
            h = 0.12;
            rough = 0.92;
          } else {
            r = palette[0] * tone;
            g = palette[1] * tone;
            b = palette[2] * tone;
            h = 0.55 + ring * 0.22 + fiber * 0.14;
            rough = (id === "wood_panel" ? 0.42 : 0.48) + (1 - ring) * 0.18;
          }
        } else if (id === "wood" || id === "woodSide") {
          const ridge = tileFbm(u * 2.5, v * 0.6, 8, 4, 191);
          const fissure = Math.abs(Math.sin((u * 8 + ridge * 2.1) * Math.PI));
          const fine = hash2D(x, y, 193);
          const shade = 0.45 + fissure * 0.45 + ridge * 0.20;
          r = 102 * shade + 2.5 + fine * 5;
          g = 72 * shade + 2 + fine * 4;
          b = 48 * shade + 1.5 + fine * 3;
          h = fissure * 0.68 + ridge * 0.32;
          rough = 0.88 + (1 - fissure) * 0.10;
        } else if (id === "woodTop") {
          const dx = u - 0.5;
          const dy = v - 0.5;
          const rad = Math.hypot(dx, dy);
          const warp = tileFbm(u, v, 4, 2, 197) * 0.04;
          const ring = 0.5 + 0.5 * Math.sin((rad + warp) * 58);
          if (rad > 0.45) {
            r = 86; g = 60; b = 40; h = 0.35; rough = 0.92;
          } else {
            r = 166 + ring * 34;
            g = 126 + ring * 26;
            b = 82 + ring * 18;
            h = 0.5 + ring * 0.28;
            rough = 0.72 + (1 - ring) * 0.16;
          }
        } else if (id === "brick") {
          const rows = 4;
          const cols = 2;
          const row = Math.floor(v * rows);
          const rv = (v * rows) % 1;
          const off = (row % 2) * 0.5;
          const cu = ((u * cols + off) % 1 + 1) % 1;
          const mortar = rv < 0.11 || cu < 0.055;
          const n = tileFbm(u, v, 8, 3, 211 + row * 13);
          const micro = hash2D(x, y, 223);
          if (mortar) {
            const mg = 192 + (micro - 0.5) * 10;
            r = mg * 0.98; g = mg * 0.96; b = mg * 0.92;
            h = 0.22;
            rough = 0.95;
          } else {
            const bVar = hash2D(Math.floor(u * cols + off), row, 227) * 24 - 12;
            r = 148 + n * 30 + bVar + (micro - 0.5) * 7;
            g = 64 + n * 18 + bVar * 0.5 + (micro - 0.5) * 5;
            b = 52 + n * 14 + bVar * 0.4 + (micro - 0.5) * 4;
            h = 0.72 + n * 0.22;
            rough = 0.76 + (1 - n) * 0.16;
          }
        } else if (id === "terracotta") {
          const n = tileFbm(u, v, 6, 4, 229);
          const micro = hash2D(x, y, 233);
          r = 164 + n * 28 + (micro - 0.5) * 6;
          g = 88 + n * 18 + (micro - 0.5) * 5;
          b = 68 + n * 14 + (micro - 0.5) * 4;
          h = n * 0.65;
          rough = 0.80 + (1 - n) * 0.12;
        } else if (id === "carpet_teal" || id === "carpet_cream" || id === "fabric_woven") {
          const baseRgb = id === "carpet_teal" ? [15, 114, 108] : id === "carpet_cream" ? [218, 210, 194] : [48, 86, 102];
          const wx = Math.sin(u * Math.PI * 32);
          const wy = Math.sin(v * Math.PI * 32);
          const weave = (((x >> 1) + (y >> 1)) & 1) ? wx : wy;
          const n = tileFbm(u, v, 8, 2, 239);
          const d = weave * 11 + (n - 0.5) * 16;
          r = baseRgb[0] + d;
          g = baseRgb[1] + d;
          b = baseRgb[2] + d;
          h = 0.5 + weave * 0.34 + (n - 0.5) * 0.16;
          rough = 0.92 + (1 - (weave * 0.5 + 0.5)) * 0.07;
        } else if (id === "leaves") {
          const n1 = tileFbm(u, v, 8, 4, 241);
          const n2 = tileNoise2D(u * 2, v * 2, 16, 251);
          const leaf = n1 * 0.6 + n2 * 0.4;
          const depth = leaf < 0.34 ? 0.55 : 1.0;
          r = (32 + leaf * 44) * depth;
          g = (78 + leaf * 84) * depth;
          b = (36 + leaf * 34) * depth;
          h = leaf;
          rough = 0.72 + (1 - leaf) * 0.22;
        } else if (id === "brushed_steel" || id === "dark_steel" || id === "gold_block" || id === "copper_block") {
          const streak = tileNoise2D(u * 0.35, v * 8.0, 32, 257);
          const fine = hash2D(x >> 2, y, 263);
          const bevel = (id === "gold_block" || id === "copper_block") && (u < 0.05 || u > 0.95 || v < 0.05 || v > 0.95);
          const baseRgb = id === "dark_steel"
            ? [48, 58, 74]
            : id === "gold_block"
            ? [230, 182, 42]
            : id === "copper_block"
            ? [196, 112, 72]
            : [176, 186, 198];
          const k = (bevel ? 0.78 : 0.92) + streak * 0.16 + (fine - 0.5) * 0.04;
          r = baseRgb[0] * k;
          g = baseRgb[1] * k;
          b = baseRgb[2] * k;
          h = (bevel ? 0.25 : 0.62) + streak * 0.18;
          rough = (id === "dark_steel" ? 0.30 : 0.20) + (1 - streak) * 0.18;
        } else if (id === "server_rack") {
          const vent = u > 0.12 && u < 0.88 && ((y % 6) < 3) && ((x % 4) < 2);
          const rail = u < 0.09 || u > 0.91;
          const streak = tileNoise2D(u * 0.5, v * 4.0, 16, 269);
          if (vent) {
            r = 12; g = 16; b = 24; h = 0.12; rough = 0.85;
          } else if (rail) {
            r = 56 + streak * 16; g = 66 + streak * 16; b = 80 + streak * 18; h = 0.80; rough = 0.30;
          } else {
            r = 26 + streak * 12; g = 34 + streak * 14; b = 46 + streak * 16; h = 0.64; rough = 0.36;
          }
        } else if (id === "corrugated_roof") {
          const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 16);
          const grain = hash2D(x, y, 271);
          const shade = 0.72 + wave * 0.34 + (grain - 0.5) * 0.04;
          r = 64 * shade;
          g = 52 * shade;
          b = 48 * shade;
          h = wave;
          rough = 0.42 + (1 - wave) * 0.22;
        } else if (id === "stairs") {
          const groove = (v > 0.05 && v < 0.16 && ((y % 4) < 2)) || (v > 0.55 && v < 0.66 && ((y % 4) < 2));
          const stepDrop = v > 0.5 ? 0.88 : 1.0;
          const n = tileFbm(u, v, 8, 3, 277);
          const c = (168 + n * 28) * stepDrop * (groove ? 0.72 : 1.0);
          r = c * 0.97; g = c * 1.0; b = c * 1.04;
          h = (groove ? 0.22 : 0.66) + n * 0.16;
          rough = groove ? 0.92 : 0.62 + (1 - n) * 0.18;
        } else if (id === "asphalt") {
          const agg = hash2D(x, y, 281);
          const agg2 = tileNoise2D(u, v, 64, 283);
          const macro = tileFbm(u, v, 6, 3, 293);
          // Realistic twin tire-wear dark rubber lines around u = 0.27 & 0.73
          const tireL = Math.exp(-Math.pow((u - 0.27) / 0.11, 2));
          const tireR = Math.exp(-Math.pow((u - 0.73) / 0.11, 2));
          const tire = Math.max(tireL, tireR);
          const base = 45.2 + macro * 20 + agg2 * 18 + (agg > 0.92 ? 14 : agg * 5) - tire * 11;
          r = base * 0.98;
          g = base * 1.0;
          b = base * 1.06;
          h = agg2 * 0.34 + macro * 0.14;
          rough = 0.86 - tire * 0.28 - (agg > 0.92 ? 0.14 : 0);

          // Crisp painted white edge lines + weathered yellow dashed center line
          const isEdgeLine = (u > 0.025 && u < 0.056) || (u > 0.944 && u < 0.975);
          const isCenterDash = Math.abs(u - 0.5) < 0.015 && v > 0.14 && v < 0.64;
          if (isEdgeLine) {
            const wear = 0.895 + agg * 0.07;
            r = 240 * wear; g = 244 * wear; b = 248 * wear;
            rough = 0.58;
            h += 0.08;
          } else if (isCenterDash) {
            const wear = 0.91 + agg * 0.06;
            r = 246 * wear; g = 200 * wear; b = 36 * wear;
            rough = 0.54;
            h += 0.08;
          }
        } else if (id === "curb_stripe") {
          const isRed = v < 0.5;
          const rib = 0.5 + 0.5 * Math.sin(v * Math.PI * 16);
          const n = tileFbm(u, v, 8, 3, 307);
          const micro = hash2D(x, y, 311);
          // Dark tire rubber scuffs near track edge
          const scuff = u > 0.55 && tileFbm(u, v * 2, 6, 2, 313) > 0.64 ? 0.42 : 0;
          let br = isRed ? 204 : 236;
          let bg = isRed ? 38 : 240;
          let bb = isRed ? 42 : 244;
          const k = 0.88 + n * 0.18 + (micro - 0.5) * 0.04;
          r = br * k * (1 - scuff) + 34 * scuff;
          g = bg * k * (1 - scuff) + 36 * scuff;
          b = bb * k * (1 - scuff) + 40 * scuff;
          h = rib * 0.55 + n * 0.30;
          rough = 0.72 + (1 - n) * 0.16 - scuff * 0.15;
        } else if (id === "guardrail") {
          // Corrugated galvanized W-beam steel highway/circuit guardrail
          const lowerPost = v < 0.24;
          const wBeam = !lowerPost && v < 0.86;
          const wave = wBeam ? Math.sin(((v - 0.24) / 0.62) * Math.PI * 3) : 0;
          const streak = tileNoise2D(u * 2.0, v * 0.6, 16, 317);
          const fine = hash2D(x, y, 331);
          const postShadow = u < 0.08 || u > 0.92;
          if (lowerPost) {
            const c = postShadow ? 54 : 84 + streak * 24;
            r = c * 0.92; g = c * 0.98; b = c * 1.06;
            h = postShadow ? 0.25 : 0.45;
            rough = 0.62;
          } else {
            const isBlueStripe = v > 0.48 && v < 0.64;
            const k = 0.84 + wave * 0.16 + streak * 0.14 + (fine - 0.5) * 0.03;
            if (isBlueStripe) {
              r = 16 * k; g = 132 * k; b = 198 * k;
              rough = 0.24;
            } else {
              r = 196 * k; g = 206 * k; b = 216 * k;
              rough = 0.28 + (1 - streak) * 0.16;
            }
            if (postShadow) {
              r *= 0.82; g *= 0.82; b *= 0.84;
            }
            h = 0.5 + wave * 0.42 + streak * 0.08;
          }
        } else if (id === "tartan_track") {
          const gran = hash2D(x, y, 337);
          const n = tileFbm(u, v, 16, 3, 347);
          r = 138 + n * 26 + (gran - 0.5) * 14;
          g = 52 + n * 14 + (gran - 0.5) * 7;
          b = 52 + n * 14 + (gran - 0.5) * 7;
          h = n * 0.35;
          rough = 0.84 + (1 - gran) * 0.12;
        } else if (id === "exposed_concrete") {
          const n = tileFbm(u, v, 6, 4, 401);
          const micro = hash2D(x, y, 403);
          const bv = (v * 4) % 1;
          const boardSeam = bv < 0.014 || bv > 0.986 ? 0.90 : 1.0;
          const cx = (u * 2) % 1 - 0.5;
          const cy = (v * 2) % 1 - 0.5;
          const tieD = Math.hypot(cx, cy);
          const tie = tieD < 0.045 ? 0.78 : tieD < 0.07 ? 0.93 : 1.0;
          const base = (142 + (n - 0.5) * 26 + (micro - 0.5) * 4) * boardSeam * tie;
          r = base * 0.973;
          g = base;
          b = base * 1.027;
          h = (0.45 + n * 0.3) * (tie < 1 ? 0.6 : 1.0) * (boardSeam < 1 ? 0.7 : 1.0);
          rough = 0.86 + (1 - n) * 0.10;
        } else if (id === "polished_concrete") {
          const n = tileFbm(u, v, 4, 3, 411);
          const cloud = tileNoise2D(u, v, 8, 413);
          const d = (n - 0.5) * 16 + (cloud - 0.5) * 10;
          r = 180 + d;
          g = 184 + d;
          b = 186 + d;
          h = 0.5 + n * 0.12;
          rough = 0.38 + (1 - cloud) * 0.10;
        } else if (id === "aluminum_panel") {
          const streak = tileNoise2D(u * 0.35, v * 8.0, 32, 421);
          const fine = hash2D(x >> 2, y, 423);
          const seam = u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98;
          const k = (seam ? 0.70 : 0.94) + streak * 0.12 + (fine - 0.5) * 0.03;
          r = 195 * k;
          g = 200 * k;
          b = 204 * k;
          h = seam ? 0.15 : 0.55 + streak * 0.12;
          rough = seam ? 0.60 : 0.38 + (1 - streak) * 0.14;
        } else if (id === "wall_slate_blue" || id === "wall_teal") {
          const baseRgb = id === "wall_teal" ? [79, 138, 135] : [95, 122, 150];
          const n = tileFbm(u, v, 10, 3, id === "wall_teal" ? 433 : 431);
          const grain = hash2D(x, y, 437);
          const d = (n - 0.5) * 6 + (grain - 0.5) * 3;
          r = baseRgb[0] + d;
          g = baseRgb[1] + d;
          b = baseRgb[2] + d;
          h = 0.5 + n * 0.12;
          rough = 0.88 + (1 - n) * 0.08;
        } else if (id === "tile_white" || id === "tile_gray" || id === "tile_black") {
          const tileRgb = id === "tile_white" ? [232, 233, 230] : id === "tile_gray" ? [143, 148, 151] : [47, 50, 54];
          const groutRgb = id === "tile_white" ? [176, 178, 176] : id === "tile_gray" ? [96, 100, 102] : [66, 69, 73];
          const gx = (u * 2) % 1;
          const gy = (v * 2) % 1;
          const isGrout = gx < 0.016 || gx > 0.984 || gy < 0.016 || gy > 0.984;
          const tileSeed = Math.floor(u * 2) * 3 + Math.floor(v * 2) * 5;
          const n = tileFbm(u, v, 6, 3, 443 + tileSeed);
          if (isGrout) {
            const gn = hash2D(x, y, 447);
            r = groutRgb[0] + (gn - 0.5) * 6;
            g = groutRgb[1] + (gn - 0.5) * 6;
            b = groutRgb[2] + (gn - 0.5) * 6;
            h = 0.12;
            rough = 0.92;
          } else {
            const d = (n - 0.5) * 7 + ((tileSeed % 3) - 1) * 2;
            r = tileRgb[0] + d;
            g = tileRgb[1] + d;
            b = tileRgb[2] + d;
            h = 0.7 + n * 0.06;
            rough = 0.38 + (1 - n) * 0.08;
          }
        } else if (id === "terrazzo") {
          const n = tileFbm(u, v, 6, 3, 451);
          const grid = 12;
          const pu = u * grid;
          const pv = v * grid;
          const cu0 = Math.floor(pu);
          const cv0 = Math.floor(pv);
          const chipPal = [[95, 122, 150], [74, 112, 88], [138, 144, 150], [128, 56, 66], [190, 186, 176]];
          let chipIdx = -1;
          let chipShade = 1;
          for (let dj = -1; dj <= 1 && chipIdx < 0; dj++) {
            for (let di = -1; di <= 1; di++) {
              const ci = cu0 + di;
              const cj = cv0 + dj;
              const wi = ((ci % grid) + grid) % grid;
              const wj = ((cj % grid) + grid) % grid;
              if (hash2D(wi, wj, 453) < 0.45) continue;
              const ccx = ci + 0.25 + 0.5 * hash2D(wi, wj, 455);
              const ccy = cj + 0.25 + 0.5 * hash2D(wi, wj, 457);
              const rad = 0.14 + 0.18 * hash2D(wi, wj, 459);
              const dd = Math.hypot(pu - ccx, pv - ccy);
              if (dd < rad) {
                chipIdx = Math.floor(hash2D(wi, wj, 461) * chipPal.length) % chipPal.length;
                chipShade = 0.92 + 0.12 * hash2D(wi, wj, 463);
                break;
              }
            }
          }
          if (chipIdx >= 0) {
            r = chipPal[chipIdx][0] * chipShade;
            g = chipPal[chipIdx][1] * chipShade;
            b = chipPal[chipIdx][2] * chipShade;
            h = 0.58;
            rough = 0.38;
          } else {
            const d = (n - 0.5) * 8;
            r = 214 + d;
            g = 211 + d;
            b = 204 + d;
            h = 0.5 + n * 0.08;
            rough = 0.44 + (1 - n) * 0.06;
          }
        } else if (id === "lab_epoxy") {
          const n = tileFbm(u, v, 4, 3, 467);
          const sp = hash2D(x, y, 469);
          const speck = sp > 0.97 ? 9 : 0;
          const d = (n - 0.5) * 8 + speck;
          r = 111 + d;
          g = 138 + d;
          b = 120 + d;
          h = 0.5 + n * 0.06;
          rough = 0.38 + (1 - n) * 0.06;
        } else if (id === "oak_floor") {
          const strips = 4;
          const stripIdx = Math.floor(v * strips);
          const localV = (v * strips) % 1;
          const seam = localV < 0.03 || localV > 0.97;
          const endJoint = Math.abs((((u + stripIdx * 0.37) % 1) + 1) % 1 - 0.5) < 0.008;
          const warp = tileFbm(u, v, 4, 3, 471 + stripIdx * 11);
          const ring = 0.5 + 0.5 * Math.sin((v * 20 + warp * 4.8 + stripIdx * 1.9) * Math.PI * 2);
          const fiber = tileNoise2D(u * 0.5, v * 6.0, 24, 473);
          const tone = 0.90 + ring * 0.12 + (fiber - 0.5) * 0.10 + ((stripIdx % 3) - 1) * 0.03;
          if (seam || endJoint) {
            r = 184 * 0.45;
            g = 148 * 0.42;
            b = 104 * 0.40;
            h = 0.12;
            rough = 0.90;
          } else {
            r = 184 * tone;
            g = 148 * tone;
            b = 104 * tone;
            h = 0.55 + ring * 0.18 + fiber * 0.12;
            rough = 0.60 + (1 - ring) * 0.14;
          }
        } else if (id === "frosted_glass") {
          const n = tileFbm(u, v, 8, 3, 481);
          const micro = hash2D(x, y, 483);
          const frame = u < 0.04 || u > 0.96 || v < 0.04 || v > 0.96;
          const d = (n - 0.5) * 14 + (micro - 0.5) * 3;
          if (frame) {
            r = 196 + d * 0.4;
            g = 206 + d * 0.4;
            b = 212 + d * 0.4;
            a = 225;
            h = 0.6;
            rough = 0.55;
          } else {
            r = 223 + d;
            g = 232 + d;
            b = 236 + d;
            a = 150 + (n - 0.5) * 16;
            h = 0.45 + n * 0.2;
            rough = 0.62 + (1 - n) * 0.12;
          }
        } else if (id === "steel_grating") {
          const gy8 = (v * 8) % 1;
          const gx4 = (u * 4) % 1;
          const mainBar = gy8 < 0.10 || gy8 > 0.90;
          const crossBar = gx4 < 0.06 || gx4 > 0.94;
          const streak = tileNoise2D(u * 0.35, v * 8.0, 32, 487);
          const fine = hash2D(x, y, 489);
          if (mainBar || crossBar) {
            const k = 0.92 + streak * 0.14 + (fine - 0.5) * 0.03;
            r = 124 * k;
            g = 131 * k;
            b = 137 * k;
            a = 255;
            h = mainBar ? 0.78 : 0.68;
            rough = 0.45 + (1 - streak) * 0.12;
          } else {
            r = 70; g = 75; b = 80;
            a = 0;
            h = 0.0;
            rough = 0.6;
          }
        } else if (id === "led_panel") {
          const n = hash2D(x, y, 491);
          const edge = Math.min(u, 1 - u, v, 1 - v);
          if (edge < 0.04) {
            const k = 0.97 + (n - 0.5) * 0.02;
            r = 160 * k; g = 166 * k; b = 170 * k;
            h = 0.7;
            rough = 0.62;
          } else if (edge < 0.06) {
            r = 226; g = 229; b = 230;
            h = 0.3;
            rough = 0.65;
          } else {
            const d = (n - 0.5) * 3;
            r = 244 + d; g = 246 + d; b = 247 + d;
            h = 0.5;
            rough = 0.7;
          }
        } else if (id === "acoustic_ceiling") {
          const n = tileFbm(u, v, 8, 3, 493);
          const pin = hash2D(x, y, 495);
          const fis = Math.abs(tileFbm(u, v, 10, 3, 497) - 0.5) < 0.03 ? 0.90 : 1.0;
          const edge = u < 0.025 || u > 0.975 || v < 0.025 || v > 0.975;
          if (edge) {
            r = 176; g = 178; b = 180;
            h = 0.75;
            rough = 0.55;
          } else {
            const hole = pin > 0.955 ? 0.80 : 1.0;
            const k = (1 + (n - 0.5) * 0.05) * hole * fis;
            r = 228 * k; g = 226 * k; b = 220 * k;
            h = (0.55 + n * 0.1) * (fis < 1 ? 0.7 : 1.0);
            rough = 0.92;
          }
        } else if (id === "asphalt_plain" || id === "road_line_h" || id === "road_line_v") {
          const agg = hash2D(x, y, 501);
          const agg2 = tileNoise2D(u, v, 64, 503);
          const macro = tileFbm(u, v, 6, 3, 505);
          const base = 46 + macro * 12 + agg2 * 10 + (agg > 0.94 ? 8 : agg * 4);
          r = base * 0.95;
          g = base * 0.99;
          b = base * 1.03;
          h = agg2 * 0.34 + macro * 0.14;
          rough = 0.86 - (agg > 0.94 ? 0.10 : 0);
          if (id !== "asphalt_plain") {
            const dist = id === "road_line_h" ? Math.abs(v - 0.5) : Math.abs(u - 0.5);
            const wear = tileNoise2D(u, v, 32, 507);
            const halfW = 0.085 + (wear - 0.5) * 0.012;
            if (dist < halfW) {
              const w = 0.90 + agg * 0.06 - (wear < 0.3 ? 0.08 : 0);
              const t = agg2 < 0.25 ? 0.75 : 1.0;
              r = r * (1 - t) + 230 * w * t;
              g = g * (1 - t) + 230 * w * t;
              b = b * (1 - t) + 224 * w * t;
              h += 0.05;
              rough = 0.62;
            }
          }
        } else {
          // glass, lantern, bookshelf, door_block handled cleanly via canvas overlay below
          const n = tileFbm(u, v, 6, 3, 353);
          r = 160 + n * 40;
          g = 165 + n * 40;
          b = 175 + n * 40;
          h = 0.5 + n * 0.2;
          rough = 0.6;
        }

        px[p] = clamp255(r);
        px[p + 1] = clamp255(g);
        px[p + 2] = clamp255(b);
        px[p + 3] = clamp255(a);
        hBuf[i] = Math.max(0, Math.min(1, h));
        rBuf[i] = Math.max(roughFloor, Math.min(1, rough));
      }
    }

    ctx.putImageData(img, 0, 0);

    // Architectural composite textures drawn cleanly with 2D vector detail + PBR bump/roughness
    if (id === "glass") {
      transparent = true;
      opacity = 0.42;
      metalness = 0.18;
      envMapIntensity = 0.90;
      ctx.clearRect(0, 0, size, size);
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, "rgba(204, 238, 255, 0.48)");
      grad.addColorStop(0.5, "rgba(180, 224, 248, 0.28)");
      grad.addColorStop(1, "rgba(224, 244, 255, 0.44)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      // Anodized aluminum architectural mullion frame
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, size - 8, size - 8);
      ctx.fillStyle = "#475569";
      ctx.fillRect(4, size * 0.5 - 2, size - 8, 4);
      // Subtle diagonal glazing reflection
      ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
      ctx.beginPath();
      ctx.moveTo(14, 14);
      ctx.lineTo(44, 14);
      ctx.lineTo(14, 44);
      ctx.closePath();
      ctx.fill();
      hBuf.fill(0.5);
      rBuf.fill(0.15);
    } else if (id === "lantern") {
      emissive = 0xfde047;
      emissiveIntensity = 0.95;
      metalness = 0.25;
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(0, 0, size, size);
      const lg = ctx.createRadialGradient(size * 0.5, size * 0.5, 6, size * 0.5, size * 0.5, size * 0.45);
      lg.addColorStop(0, "#ffffff");
      lg.addColorStop(0.55, "#fef08a");
      lg.addColorStop(1, "#f59e0b");
      ctx.fillStyle = lg;
      ctx.fillRect(14, 14, size - 28, size - 28);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 6;
      ctx.strokeRect(14, 14, size - 28, size - 28);
      rBuf.fill(roughFloor);
    } else if (id === "bookshelf") {
      metalness = 0.04;
      ctx.fillStyle = "#5c3a21";
      ctx.fillRect(0, 0, size, size);
      const bookCols = ["#1d4ed8", "#0f766e", "#9f1239", "#b45309", "#334155", "#047857", "#475569", "#7c2d12"];
      for (let row = 0; row < 2; row++) {
        const y0 = row === 0 ? 12 : 70;
        ctx.fillStyle = "#26160b";
        ctx.fillRect(8, y0, size - 16, 46);
        let bx = 10;
        let bi = row * 7;
        while (bx < size - 14) {
          const bw = 9 + ((bi * 5) % 6);
          const bh = 36 + ((bi * 7) % 8);
          ctx.fillStyle = bookCols[bi % bookCols.length];
          ctx.fillRect(bx, y0 + (46 - bh), Math.min(bw, size - 12 - bx), bh);
          ctx.fillStyle = "rgba(255,255,255,0.22)";
          ctx.fillRect(bx + 2, y0 + (46 - bh) + 6, Math.max(2, bw - 5), 3);
          bx += bw + 2;
          bi++;
        }
      }
      rBuf.fill(0.68);
    } else if (id === "door_block") {
      metalness = 0.08;
      ctx.fillStyle = "#6c3f24";
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = "#3e2212";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, size - 8, size - 8);
      ctx.fillStyle = "#522e19";
      ctx.fillRect(18, 16, size - 36, 40);
      ctx.fillRect(18, 68, size - 36, 44);
      ctx.strokeStyle = "#8a5634";
      ctx.lineWidth = 3;
      ctx.strokeRect(18, 16, size - 36, 40);
      ctx.strokeRect(18, 68, size - 36, 44);
      ctx.fillStyle = "#eab308";
      ctx.beginPath();
      ctx.arc(size - 22, size * 0.54, 6, 0, Math.PI * 2);
      ctx.fill();
      rBuf.fill(roughFloor);
    } else if (id === "frosted_glass") {
      transparent = true;
      metalness = 0.05;
      envMapIntensity = 0.80;
    }

    // Per-preset metalness and glow
    if (id === "brushed_steel") metalness = 0.85;
    else if (id === "aluminum_panel") metalness = 0.78;
    else if (id === "steel_grating") metalness = 0.80;
    else if (id === "dark_steel" || id === "server_rack") metalness = 0.72;
    else if (id === "gold_block") metalness = 0.88;
    else if (id === "copper_block") metalness = 0.82;
    else if (id === "guardrail") metalness = 0.78;
    else if (id === "marble") metalness = 0.06;
    else if (id === "slate_tile") metalness = 0.14;
    else if (id === "asphalt") metalness = 0.04;
    else if (id === "curb_stripe") metalness = 0.05;
    else if (id === "corrugated_roof") metalness = 0.42;
    else if (id === "ore_iron") metalness = 0.34;
    else if (id === "ore_lithium") { metalness = 0.28; emissive = 0x0284c7; emissiveIntensity = 0.32; }
    else if (id === "ore_gold") { metalness = 0.58; emissive = 0xca8a04; emissiveIntensity = 0.28; }
    else if (id === "grass" || id === "grassTop" || id === "carpet_teal" || id === "carpet_cream" || id === "fabric_woven") metalness = 0.0;

    const pixelAligned = !HIGH_RES_TRACK_PRESETS.has(id) && size === 128;
    let outCv = cv;
    let outH = hBuf;
    let outR = rBuf;
    let outSize = size;
    if (pixelAligned) {
      const ds = downsamplePbrToPixelGrid(cv, hBuf, rBuf, size, 32, { cutoutAlpha: id === "steel_grating" });
      outCv = ds.canvas;
      outH = ds.heightBuf;
      outR = ds.roughBuf;
      outSize = 32;
    }

    const albedoOnly = ALBEDO_ONLY_PRESETS.has(id);
    const noNormal = albedoOnly || NO_NORMAL_PRESETS.has(id);
    const map = finalizeAlbedoTex(outCv, { pixelAligned });
    const normalMap = noNormal
      ? null
      : heightBufToNormalTex(outH, outSize, normalStrength, {
          pixelAligned,
          maxTiltDeg: pixelAligned ? MAX_PIXEL_NORMAL_TILT_DEG : 0
        });
    const roughnessMap = albedoOnly
      ? null
      : roughBufToTex(outR, outSize, { pixelAligned });
    map.userData.sharedPbrTex = true;
    if (normalMap) normalMap.userData.sharedPbrTex = true;
    if (roughnessMap) roughnessMap.userData.sharedPbrTex = true;

    const set = {
      id,
      canvas: outCv,
      texSize: outSize,
      pixelAligned,
      map,
      normalMap,
      roughnessMap,
      metalness,
      envMapIntensity,
      normalScale: normalScaleVal,
      transparent,
      opacity,
      emissive,
      emissiveIntensity
    };
    cachedPbrSets[id] = set;
    return set;
  }

  function createPbrMaterial(presetId, opts) {
    const o = opts || {};
    const set = getPbrTextureSet(presetId);
    const repU = o.repU != null ? o.repU : 1;
    const repV = o.repV != null ? o.repV : 1;
    const needClone = repU !== 1 || repV !== 1;
    const tr = typeof o.track === "function" ? o.track : (x) => x;

    let map = set.map;
    let normalMap = set.normalMap;
    let roughnessMap = set.roughnessMap;
    if (needClone) {
      map = set.map.clone();
      map.userData = Object.assign({}, map.userData, { sharedPbrTex: false });
      map.repeat.set(repU, repV);
      map.needsUpdate = true;
      tr(map);
      if (normalMap) {
        normalMap = set.normalMap.clone();
        normalMap.userData = Object.assign({}, normalMap.userData, { sharedPbrTex: false });
        normalMap.repeat.set(repU, repV);
        normalMap.needsUpdate = true;
        tr(normalMap);
      }
      if (roughnessMap) {
        roughnessMap = set.roughnessMap.clone();
        roughnessMap.userData = Object.assign({}, roughnessMap.userData, { sharedPbrTex: false });
        roughnessMap.repeat.set(repU, repV);
        roughnessMap.needsUpdate = true;
        tr(roughnessMap);
      }
    }

    const fallbackRoughness =
      presetId === "glass" ? 0.12
      : presetId === "marble" || presetId === "polished_concrete" || presetId === "lab_epoxy" ? 0.38
      : presetId === "brushed_steel" || presetId === "gold_block" || presetId === "aluminum_panel" ? 0.35
      : presetId === "dark_steel" || presetId === "server_rack" || presetId === "guardrail" || presetId === "copper_block" || presetId === "steel_grating" ? 0.38
      : presetId === "slate_tile" || presetId === "tile_white" || presetId === "tile_gray" || presetId === "tile_black" || presetId === "terrazzo" ? 0.42
      : presetId === "planks" || presetId === "wood_panel" || presetId === "dark_oak" || presetId === "oak_floor" ? 0.62
      : presetId === "frosted_glass" ? 0.60
      : presetId === "carpet_teal" || presetId === "carpet_cream" || presetId === "fabric_woven" || presetId === "acoustic_ceiling" ? 0.92
      : 0.85;
    const highRoughness = o.roughness != null ? o.roughness : (roughnessMap ? 1.0 : fallbackRoughness);
    const envInt = o.envMapIntensity != null ? o.envMapIntensity : set.envMapIntensity;
    const isLow = getGraphicsQuality() === "low";

    const mat = new THREE.MeshStandardMaterial({
      map,
      normalMap: isLow ? null : normalMap,
      normalScale: new THREE.Vector2(
        o.normalScale != null ? o.normalScale : set.normalScale,
        o.normalScale != null ? o.normalScale : set.normalScale
      ),
      roughnessMap: isLow ? null : roughnessMap,
      roughness: isLow ? fallbackRoughness : highRoughness,
      metalness: o.metalness != null ? o.metalness : set.metalness,
      envMapIntensity: isLow ? 0.0 : envInt,
      transparent: o.transparent != null ? Boolean(o.transparent) : set.transparent,
      opacity: o.opacity != null ? o.opacity : set.opacity,
      emissive: o.emissive != null ? o.emissive : set.emissive,
      emissiveIntensity: o.emissiveIntensity != null ? o.emissiveIntensity : set.emissiveIntensity,
      side: o.side != null ? o.side : THREE.FrontSide
    });
    if (o.color != null) mat.color.set(o.color);
    if (mat.transparent) mat.depthWrite = false;
    mat.userData.sharedMat = !needClone && !o.unique;
    mat.userData.__pbrBackup = {
      normalMap,
      roughnessMap,
      highRoughness,
      fallbackRoughness,
      envMapIntensity: envInt
    };
    return tr(mat);
  }

  function attachPbrEnvironment(renderer, scene, mode, track) {
    if (!renderer || !scene || typeof THREE.PMREMGenerator !== "function") return null;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      if (pmrem.compileEquirectangularShader) pmrem.compileEquirectangularShader();
      const cv = document.createElement("canvas");
      cv.width = 64;
      cv.height = 32;
      const ctx = cv.getContext("2d");
      const grad = ctx.createLinearGradient(0, 0, 0, cv.height);
      if (mode === "indoor") {
        grad.addColorStop(0.0, "#e2e8f0");
        grad.addColorStop(0.45, "#f8fafc");
        grad.addColorStop(0.55, "#64748b");
        grad.addColorStop(1.0, "#334155");
      } else {
        grad.addColorStop(0.0, "#3b82f6");
        grad.addColorStop(0.42, "#bfdbfe");
        grad.addColorStop(0.52, "#e2e8f0");
        grad.addColorStop(0.58, "#475569");
        grad.addColorStop(1.0, "#243447");
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cv.width, cv.height);

      const skyTex = new THREE.CanvasTexture(cv);
      if (THREE.sRGBEncoding) skyTex.encoding = THREE.sRGBEncoding;

      const envScene = new THREE.Scene();
      const domeGeo = new THREE.SphereGeometry(12, 24, 14);
      const domeMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide });
      envScene.add(new THREE.Mesh(domeGeo, domeMat));

      const sunGeo = new THREE.SphereGeometry(1.7, 12, 8);
      const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
      const sunDisc = new THREE.Mesh(sunGeo, sunMat);
      sunDisc.position.set(7.5, 6.8, 5.5);
      envScene.add(sunDisc);

      const rt = pmrem.fromScene(envScene, 0.04);
      scene.userData.__pbrEnvBackup = rt.texture;
      scene.environment = getGraphicsQuality() === "low" ? null : rt.texture;
      if (typeof track === "function") track(rt);

      domeGeo.dispose();
      domeMat.dispose();
      skyTex.dispose();
      sunGeo.dispose();
      sunMat.dispose();
      pmrem.dispose();
      return rt;
    } catch (_) {
      return null;
    }
  }

  function getVoxelMaterials() {
    if (cachedVoxelPalette) return cachedVoxelPalette;

    const specs = [
      { id: "grass", name: "잔디" },
      { id: "dirt", name: "흙" },
      { id: "stone", name: "돌" },
      { id: "planks", name: "판자" },
      { id: "brick", name: "벽돌" },
      { id: "glass", name: "유리" },
      { id: "lantern", name: "등불" },
      { id: "plaster", name: "석고" },
      { id: "wood_panel", name: "우드패널" },
      { id: "beige", name: "베이지벽" },
      { id: "dark_oak", name: "다크우드" },
      { id: "marble", name: "대리석" },
      { id: "slate_tile", name: "슬레이트" },
      { id: "carpet_teal", name: "티얼카펫" },
      { id: "carpet_cream", name: "크림카펫" },
      { id: "bookshelf", name: "책장" },
      { id: "concrete_gray", name: "콘크리트" },
      { id: "terracotta", name: "테라코타" },
      { id: "gold_block", name: "골드" },
      { id: "copper_block", name: "코퍼" },
      { id: "moss_stone", name: "이끼돌" },
      { id: "sand", name: "모래" },
      { id: "brushed_steel", name: "브러시드스틸" },
      { id: "dark_steel", name: "다크스틸" },
      { id: "server_rack", name: "서버랙" }
    ];

    const materials = {};
    const textures = {};
    const pbrSets = {};

    function ensureMat(id) {
      if (!materials[id]) {
        const set = getPbrTextureSet(id);
        pbrSets[id] = set;
        textures[id] = set.map;
        const mat = createPbrMaterial(id);
        mat.userData.sharedMat = true;
        materials[id] = mat;
      }
      return materials[id];
    }

    // Lazy property getters: each game only generates the exact PBR presets it actually uses!
    const matProxy = {};
    const texProxy = {};
    specs.forEach((s) => {
      Object.defineProperty(matProxy, s.id, {
        enumerable: true,
        get() { return ensureMat(s.id); }
      });
      Object.defineProperty(texProxy, s.id, {
        enumerable: true,
        get() { ensureMat(s.id); return textures[s.id]; }
      });
      if (window.YHIHRegistry) {
        window.YHIHRegistry.registerBlock({ id: s.id, name: s.name, tags: ["pbr", "architecture"] });
      }
    });

    cachedVoxelPalette = { materials: matProxy, textures: texProxy, pbrSets, _rawMaterials: materials };
    return cachedVoxelPalette;
  }

  // PBR structure builder (tiling Albedo + NormalMap + RoughnessMap cleanly across stretched geometry)
  function createVoxelBuilder(scene, track) {
    const palette = getVoxelMaterials();
    const tr = typeof track === "function" ? track : (o) => o;
    const matVariantCache = new Map();

    function getTiledMat(matKey, repU, repV) {
      const baseMat = palette.materials[matKey];
      if (!baseMat) return palette.materials.stone;
      const ru = Math.max(1, Math.round(repU || 1));
      const rv = Math.max(1, Math.round(repV || 1));
      if (ru === 1 && rv === 1) return baseMat;
      const key = `${matKey}_${ru}_${rv}`;
      if (matVariantCache.has(key)) return matVariantCache.get(key);
      const clonedMat = createPbrMaterial(matKey, { repU: ru, repV: rv, track: tr, unique: true });
      matVariantCache.set(key, clonedMat);
      return clonedMat;
    }

    return {
      addBox(x, y, z, w, h, d, matKey, opts) {
        const o = opts || {};
        const repU = o.repU != null ? o.repU : Math.max(w, d);
        const repV = o.repV != null ? o.repV : (h >= 0.9 ? h : Math.min(w, d));
        const mat = getTiledMat(matKey, repU, repV);
        const geo = tr(new THREE.BoxGeometry(w, h, d));
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y, z);
        if (o.rotY) mesh.rotation.y = o.rotY;
        if (o.castShadow) mesh.castShadow = true;
        if (o.receiveShadow) mesh.receiveShadow = true;
        const parent = o.parent || scene;
        if (parent) parent.add(mesh);
        return mesh;
      },
      addFloorPlane(x, y, z, w, d, matKey, opts) {
        const o = opts || {};
        const mat = getTiledMat(matKey, o.repU || w * 0.5, o.repV || d * 0.5);
        const geo = tr(new THREE.PlaneGeometry(w, d));
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = -Math.PI * 0.5;
        mesh.position.set(x, y, z);
        if (o.receiveShadow) mesh.receiveShadow = true;
        const parent = o.parent || scene;
        if (parent) parent.add(mesh);
        return mesh;
      },
      getMaterial(matKey) {
        return palette.materials[matKey] || palette.materials.stone;
      }
    };
  }

  // Optional YHIH Prof. Kang sun sprite for outdoor scenes
  function createCelestialSunSprite(scene, track) {
    const tr = typeof track === "function" ? track : (o) => o;
    const cv = document.createElement("canvas");
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext("2d");

    function renderFace(img, isUvSheet) {
      ctx.clearRect(0, 0, 256, 256);
      const cx = 128;
      const cy = 128;
      const halo = ctx.createRadialGradient(cx, cy, 42, cx, cy, 124);
      halo.addColorStop(0.0, "rgba(254, 240, 138, 0.98)");
      halo.addColorStop(0.56, "rgba(250, 204, 21, 0.72)");
      halo.addColorStop(1.0, "rgba(245, 158, 11, 0.0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, 124, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(253, 224, 71, 0.92)";
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(-10, -70);
        ctx.lineTo(0, -118);
        ctx.lineTo(10, -70);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const r = 64;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      if (img && img.naturalWidth > 0) {
        const nw = img.naturalWidth;
        const nh = img.naturalHeight;
        let sx, sy, sw, sh;
        if (isUvSheet) {
          sw = nw * 0.30;
          sh = nh * 0.56;
          sx = nw * 0.35;
          sy = nh * 0.22;
        } else {
          sw = Math.min(nw, nh) * 0.66;
          sh = sw;
          sx = (nw - sw) * 0.5;
          sy = nh * 0.05;
        }
        ctx.drawImage(img, sx, sy, sw, sh, cx - r, cy - r, r * 2, r * 2);
        ctx.fillStyle = "rgba(254, 215, 102, 0.22)";
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      ctx.restore();
      ctx.strokeStyle = "rgba(253, 224, 71, 0.95)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    renderFace(null, false);
    const tex = tr(new THREE.CanvasTexture(cv));
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;

    const loadImg = (url, isUv, onErr) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => {
        renderFace(im, isUv);
        tex.needsUpdate = true;
      };
      im.onerror = () => {
        if (onErr) onErr();
      };
      im.src = url;
    };
    loadImg(resolveAsset("members_01.webp"), false, () => {
      loadImg(resolveAsset("face_uv_01.jpg"), true, null);
    });

    const mat = tr(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
    const sp = new THREE.Sprite(mat);
    sp.scale.set(18, 18, 1);
    sp.position.set(34, 48, 145);
    scene.add(sp);
    return sp;
  }

  // Lightweight Scene Kit (Renderer + Scene + Camera + 3-Point Light + Optional Sky/Clouds + Resize + Dispose)
  function createSceneKit(opts) {
    const o = opts || {};
    const canvas = o.canvas;
    if (!canvas || typeof THREE === "undefined") return null;

    const disposables = [];
    const track = (obj) => {
      if (obj) disposables.push(obj);
      return obj;
    };

    const isTouch =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 900px), (pointer: coarse)").matches;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    const maxDpr = o.maxDpr || (isTouch ? 1.35 : 1.75);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
    if (THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = o.exposure || 0.94;
    }
    if (o.shadows) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    const bgHex = o.bgHex != null ? o.bgHex : (o.mode === "outdoor" ? 0x7cb9f8 : 0xdce6f0);
    renderer.setClearColor(bgHex, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, o.fogNear || 42, o.fogFar || 140);

    // Real PMREM HDR-like environment reflections for metallic, marble, glass, and road PBR
    attachPbrEnvironment(renderer, scene, o.mode || "outdoor", track);

    const hemiLight = new THREE.HemisphereLight(
      o.mode === "outdoor" ? 0xf8fafc : 0xf1f5f9,
      0x475569,
      o.mode === "outdoor" ? 0.72 : 0.68
    );
    hemiLight.position.set(0, 24, 0);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff7e6, o.mode === "outdoor" ? 0.95 : 0.78);
    sunLight.position.set(18, 28, 16);
    if (o.shadows) {
      sunLight.castShadow = true;
      const shRes = isTouch ? 512 : 1024;
      sunLight.shadow.mapSize.width = shRes;
      sunLight.shadow.mapSize.height = shRes;
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 90;
      const shSpan = o.shadowSpan || 22;
      sunLight.shadow.camera.left = -shSpan;
      sunLight.shadow.camera.right = shSpan;
      sunLight.shadow.camera.top = shSpan;
      sunLight.shadow.camera.bottom = -shSpan;
      sunLight.shadow.bias = -0.0005;
    }
    scene.add(sunLight);
    scene.add(sunLight.target);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.34);
    fillLight.position.set(-14, 14, -12);
    scene.add(fillLight);

    let cloudMesh = null;
    let sunSprite = null;
    if (o.mode === "outdoor") {
      const cloudTex = track(
        makeCanvasTex(
          256,
          256,
          (ctx, w, h) => {
            ctx.clearRect(0, 0, w, h);
            const puffs = [
              [48, 42, 34], [74, 38, 28], [62, 52, 26],
              [154, 62, 38], [186, 56, 30], [170, 72, 28],
              [78, 162, 42], [110, 158, 32], [94, 174, 30],
              [194, 184, 34], [218, 178, 26]
            ];
            puffs.forEach(([cx, cy, rad]) => {
              const g = ctx.createRadialGradient(cx, cy, rad * 0.15, cx, cy, rad);
              g.addColorStop(0.0, "rgba(255,255,255,0.72)");
              g.addColorStop(0.55, "rgba(248,250,252,0.42)");
              g.addColorStop(1.0, "rgba(255,255,255,0.0)");
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(cx, cy, rad, 0, Math.PI * 2);
              ctx.fill();
            });
          },
          3,
          3
        )
      );
      cloudMesh = new THREE.Mesh(
        track(new THREE.PlaneGeometry(280, 280)),
        track(new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, opacity: 0.72, depthWrite: false }))
      );
      cloudMesh.rotation.x = Math.PI * 0.5;
      cloudMesh.position.set(0, 44, 60);
      scene.add(cloudMesh);

      if (o.celestialFaces !== false) {
        sunSprite = createCelestialSunSprite(scene, track);
      }
    }

    const camera = new THREE.PerspectiveCamera(o.fov || 52, 1.6, 0.15, o.camFar || 220);

    function syncSize() {
      const targetEl = o.sizeElement || canvas.parentElement || canvas;
      const rect = targetEl.getBoundingClientRect();
      if (rect.width < 16 || rect.height < 16) return;
      const effMaxDpr = getGraphicsQuality() === "low" ? 1.0 : maxDpr;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, effMaxDpr));
      renderer.setSize(rect.width, rect.height, false);
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
    }
    syncSize();

    function applyQuality(nextLevel) {
      const lv = nextLevel ? setGraphicsQuality(nextLevel) : getGraphicsQuality();
      return applyGraphicsQualityToScene(scene, renderer, { level: lv, syncSize });
    }

    const onWinResize = () => syncSize();
    window.addEventListener("resize", onWinResize);
    let resizeObs = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObs = new ResizeObserver(() => syncSize());
      resizeObs.observe(o.sizeElement || canvas.parentElement || canvas);
    }

    function dispose() {
      window.removeEventListener("resize", onWinResize);
      if (resizeObs) {
        try {
          resizeObs.disconnect();
        } catch (_) {}
        resizeObs = null;
      }
      disposables.forEach((d) => {
        try {
          if (d && typeof d.dispose === "function") d.dispose();
        } catch (_) {}
      });
      disposables.length = 0;
      try {
        renderer.dispose();
        if (typeof renderer.forceContextLoss === "function") renderer.forceContextLoss();
      } catch (_) {}
    }

    return {
      renderer,
      scene,
      camera,
      hemiLight,
      sunLight,
      fillLight,
      cloudMesh,
      sunSprite,
      isTouch,
      track,
      syncSize,
      applyQuality,
      dispose
    };
  }

  // Shared Lightweight Particle & VitaPower Aura System
  // opts.maxParticles caps the sprite pool (default 36). Sprites are created on demand and reused until dispose().
  function createFxSystem(scene, track, opts) {
    const isTracked = typeof track === "function";
    const tr = isTracked ? track : (o) => o;
    const requestedCap = Math.floor(Number(opts && opts.maxParticles));
    const maxParticles = requestedCap > 0 ? requestedCap : 36;
    const smokeTex = tr(
      makeCanvasTex(64, 64, (ctx) => {
        const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
        g.addColorStop(0, "rgba(241, 245, 249, 0.90)");
        g.addColorStop(0.5, "rgba(226, 232, 240, 0.45)");
        g.addColorStop(1, "rgba(226, 232, 240, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 64, 64);
      })
    );

    const active = []; // visible particles, oldest first
    const idle = []; // hidden particles ready for reuse
    const _vitaColor = new THREE.Color();
    let spawnSeq = 0;

    function createParticle() {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: smokeTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
      );
      sprite.visible = false;
      scene.add(sprite);
      return {
        sprite,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxLife: 0,
        startScale: 0,
        endScale: 0,
        startOpacity: 0,
        opacityPower: 1,
        sway: 0,
        swayPhase: 0
      };
    }

    function acquireParticle() {
      if (idle.length > 0) return idle.pop();
      if (active.length < maxParticles) return createParticle();
      return active.shift();
    }

    function spawnParticle(pos, vx, vy, vz, opts) {
      const o = opts || {};
      const p = acquireParticle();
      const sc = o.scale || 0.25;
      p.vx = vx || 0;
      p.vy = vy || 0.4;
      p.vz = vz || 0;
      p.age = 0;
      p.maxLife = o.life || 0.9;
      p.startScale = sc;
      p.endScale = (o.endScale != null ? o.endScale : sc * 2.4) + (o.endScaleAdd || 0);
      p.startOpacity = o.opacity != null ? o.opacity : 0.55;
      p.opacityPower = o.opacityPower || 1;
      p.sway = o.sway || 0;
      p.swayPhase = spawnSeq;
      spawnSeq = (spawnSeq + 1) % 64;

      const sp = p.sprite;
      sp.material.color.setHex(o.color != null ? o.color : 0xffffff);
      sp.material.opacity = p.startOpacity;
      sp.position.copy(pos);
      sp.scale.set(sc, sc, 1);
      sp.visible = true;
      active.push(p);
    }

    // look (optional): { sway, opacityPower, endScaleAdd, color } for drifting, tinted smoke
    function spawnSmokePuff(pos, vx, vy, vz, scale, life, opacity, look) {
      spawnParticle(pos, vx, vy, vz, {
        scale: scale || 0.24,
        life: life || 0.9,
        opacity: opacity || 0.5,
        sway: look && look.sway,
        opacityPower: look && look.opacityPower,
        endScaleAdd: look && look.endScaleAdd,
        color: look && look.color
      });
    }

    function spawnBoostSpark(pos, hueHex) {
      const rx = (Math.random() - 0.5) * 1.4;
      const rz = -1.2 - Math.random() * 1.2;
      spawnParticle(pos, rx, 0.5 + Math.random() * 0.7, rz, {
        color: hueHex != null ? hueHex : 0x38bdf8,
        scale: 0.28,
        endScale: 0.05,
        life: 0.45,
        opacity: 0.85
      });
    }

    function update(dt) {
      for (let i = active.length - 1; i >= 0; i--) {
        const p = active[i];
        p.age += dt;
        if (p.age >= p.maxLife) {
          p.sprite.visible = false;
          active.splice(i, 1);
          idle.push(p);
          continue;
        }
        const t = p.age / p.maxLife;
        let vx = p.vx;
        let vz = p.vz;
        if (p.sway) {
          vx += Math.sin(p.age * 3.1 + p.swayPhase) * p.sway;
          vz += Math.cos(p.age * 2.7 + p.swayPhase) * p.sway;
        }
        p.sprite.position.x += vx * dt;
        p.sprite.position.y += p.vy * dt;
        p.sprite.position.z += vz * dt;
        const sc = p.startScale + (p.endScale - p.startScale) * t;
        p.sprite.scale.set(sc, sc, 1);
        const fade = p.opacityPower === 1 ? 1 - t : Math.pow(1 - t, p.opacityPower);
        p.sprite.material.opacity = p.startOpacity * fade;
      }
    }

    function getActiveCount() {
      return active.length;
    }

    function applyVitaAura(mats, tier, nowSec) {
      if (!Array.isArray(mats) || mats.length === 0) return;
      if (tier >= 3) {
        const hue = (nowSec * 0.85) % 1;
        _vitaColor.setHSL(hue, 0.95, 0.52);
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (m && m.emissive) {
            m.emissive.copy(_vitaColor);
            m.emissiveIntensity = 0.48;
          }
        }
      } else if (tier >= 2) {
        _vitaColor.setHex(0x38bdf8);
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (m && m.emissive) {
            m.emissive.copy(_vitaColor);
            m.emissiveIntensity = 0.28;
          }
        }
      } else {
        clearVitaAura(mats);
      }
    }

    function clearVitaAura(mats) {
      if (!Array.isArray(mats)) return;
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (m && m.emissive) {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      }
    }

    function dispose() {
      [active, idle].forEach((list) => {
        list.forEach((p) => {
          scene.remove(p.sprite);
          p.sprite.material.dispose();
        });
        list.length = 0;
      });
      // A tracked texture is released by the caller's own tracker.
      if (!isTracked) smokeTex.dispose();
    }

    return {
      spawnSmokePuff,
      spawnBoostSpark,
      applyVitaAura,
      clearVitaAura,
      update,
      getActiveCount,
      dispose
    };
  }

  // Shared Procedural WebAudio SFX Engine
  function createSfxEngine(isMutedFn) {
    let ctx = null;
    let disposed = false;
    const timers = new Set();

    function getCtx() {
      if (disposed || (typeof isMutedFn === "function" && isMutedFn())) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
          ctx = new AC();
        } catch (_) {
          return null;
        }
      }
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    }

    function later(fn, ms) {
      if (disposed) return;
      const id = setTimeout(() => {
        timers.delete(id);
        if (!disposed) fn();
      }, ms);
      timers.add(id);
    }

    function tone(freq0, freq1, dur, type, vol) {
      const c = getCtx();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq0, now);
      if (freq1 && freq1 !== freq0) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq1), now + dur);
      }
      gain.gain.setValueAtTime(vol || 0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    return {
      tone,
      doorOpen: () => {
        tone(150, 260, 0.22, "triangle", 0.075);
        later(() => tone(392, 523, 0.15, "sine", 0.05), 100);
      },
      pickUp: () => tone(360, 660, 0.10, "sine", 0.055),
      throwWhoosh: () => tone(520, 210, 0.15, "triangle", 0.055),
      whistle: () => {
        tone(780, 1040, 0.10, "sine", 0.055);
        later(() => tone(980, 1320, 0.13, "sine", 0.05), 90);
      },
      discover: () => {
        tone(523, 659, 0.10, "sine", 0.05);
        later(() => tone(659, 784, 0.15, "sine", 0.05), 85);
      },
      wakePrompt: () => tone(330, 440, 0.16, "triangle", 0.05),
      wakeSuccess: () => {
        tone(392, 523, 0.16, "sine", 0.055);
        later(() => tone(523, 784, 0.24, "sine", 0.055), 110);
      },
      boost: () => tone(620, 980, 0.18, "triangle", 0.065),
      trip: () => tone(210, 110, 0.18, "sawtooth", 0.055),
      finish: () => {
        tone(523, 659, 0.12, "sine", 0.06);
        later(() => tone(784, 1046, 0.22, "sine", 0.065), 110);
      },
      dispose: () => {
        disposed = true;
        timers.forEach(clearTimeout);
        timers.clear();
        if (ctx) {
          try {
            ctx.close().catch(() => {});
          } catch (_) {}
          ctx = null;
        }
      }
    };
  }

  window.YHIHCore = {
    version: "1.0.0",
    CUSTOM_FACE_UV_KEY,
    PLAYER_NAME_KEY,
    GH_TOKEN_KEY,
    LAB_FACE_UV_FILES,
    configure,
    resolveAsset,
    normKey,
    getStoredAuthToken,
    getStoredPlayerName,
    getCustomFaceUv,
    setCustomFaceUv,
    lookupFaceUvByName,
    resolveFaceUv,
    drawRoundRect,
    makeCanvasTex,
    makeBillboardSprite,
    GFX_QUALITY_KEY,
    OFFICIAL_LAB_ROSTER,
    getRoster: () => OFFICIAL_LAB_ROSTER,
    getLinkedMemberName,
    syncRosterFromLabData,
    onRosterUpdated,
    memberLinkCache,
    fetchMemberLinks,
    submitMemberLink,
    resolveLinkedMember,
    getGraphicsQuality,
    setGraphicsQuality,
    applyGraphicsQualityToScene,
    getPbrTextureSet,
    createPbrMaterial,
    attachPbrEnvironment,
    getVoxelMaterials,
    createVoxelBuilder,
    createCelestialSunSprite,
    createSceneKit,
    createFxSystem,
    createSfxEngine
  };
})();
