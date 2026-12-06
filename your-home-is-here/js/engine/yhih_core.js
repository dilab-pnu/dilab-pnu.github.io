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

  function normKey(s) {
    return String(s || "")
      .replace(/\s*\(.*?\)/g, "")
      .replace(/[\s_-]+/g, "")
      .toLowerCase();
  }

  // Canonical DI Lab member face_uv filenames (resolved dynamically via config.assetBase)
  const LAB_FACE_UV_FILES = {
    "강준희": "face_uv_01.jpg",
    "profkang": "face_uv_01.jpg",
    "kangjunhee": "face_uv_01.jpg",
    "kangjoonhee": "face_uv_01.jpg",
    "joonheekang": "face_uv_01.jpg",
    "김민경": "face_uv_02.jpg",
    "minkyung": "face_uv_02.jpg",
    "minkyungkim": "face_uv_02.jpg",
    "kimminkyung": "face_uv_02.jpg",
    "화영식": "face_uv_03.jpg",
    "yeongsik": "face_uv_03.jpg",
    "yeongsikhwa": "face_uv_03.jpg",
    "hwayeongsik": "face_uv_03.jpg",
    "손무근": "face_uv_04.jpg",
    "mugeun": "face_uv_04.jpg",
    "mugeunson": "face_uv_04.jpg",
    "sonmugeun": "face_uv_04.jpg",
    "mugy": "face_uv_04.jpg",
    "신현지": "face_uv_05.jpg",
    "hyeonji": "face_uv_05.jpg",
    "shinhyunji": "face_uv_05.jpg",
    "shinhyeonji": "face_uv_05.jpg",
    "hyeonjishin": "face_uv_05.jpg",
    "신가흔": "face_uv_06.jpg",
    "gaheun": "face_uv_06.jpg",
    "shingaheun": "face_uv_06.jpg",
    "gaheunshin": "face_uv_06.jpg",
    "이운환": "face_uv_07.jpg",
    "unhwan": "face_uv_07.jpg",
    "leeunhwan": "face_uv_07.jpg",
    "unhwanlee": "face_uv_07.jpg",
    "이소윤": "face_uv_08.jpg",
    "soyun": "face_uv_08.jpg",
    "leesoyun": "face_uv_08.jpg",
    "soyunlee": "face_uv_08.jpg",
    "이성호": "face_uv_09.jpg",
    "seongho": "face_uv_09.jpg",
    "leeseongho": "face_uv_09.jpg",
    "seongholee": "face_uv_09.jpg",
    "김보경": "face_uv_10.jpg",
    "bokyeong": "face_uv_10.jpg",
    "kimbokyeong": "face_uv_10.jpg",
    "bokyeongkim": "face_uv_10.jpg",
    "bbok": "face_uv_10.jpg",
    "이희열": "face_uv_11.jpg",
    "huiyeol": "face_uv_11.jpg",
    "huiyeollee": "face_uv_11.jpg",
    "leehuiyeol": "face_uv_11.jpg",
    "polar2251": "face_uv_11.jpg",
    "석소현": "face_uv_12.jpg",
    "sohyun": "face_uv_12.jpg",
    "seoksohyun": "face_uv_12.jpg",
    "sohyunsuk": "face_uv_12.jpg",
    "sohyunseok": "face_uv_12.jpg",
    "suksohyun": "face_uv_12.jpg",
    "서혁진": "face_uv_13.jpg",
    "hyeokjin": "face_uv_13.jpg",
    "seohyeokjin": "face_uv_13.jpg",
    "hyeokjinseo": "face_uv_13.jpg",
    "진채윤": "face_uv_14.jpg",
    "chaeyun": "face_uv_14.jpg",
    "jinchaeyun": "face_uv_14.jpg",
    "chaeyunjin": "face_uv_14.jpg"
  };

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

  // Procedural 16x16 pixel-art voxel texture & shared material palette (cached once)
  let cachedVoxelPalette = null;

  function jitterHex(baseHex, seed, amp) {
    const n = parseInt(baseHex.replace("#", ""), 16);
    const s = Math.sin(seed * 12.9898) * 43758.5453;
    const d = ((s - Math.floor(s)) - 0.5) * 2 * (amp || 14);
    const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) + d)));
    const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) + d)));
    const b = Math.max(0, Math.min(255, Math.round((n & 255) + d)));
    return `rgb(${r},${g},${b})`;
  }

  function makePixelBlockTex(baseHex, amp, drawExtra) {
    return makeCanvasTex(
      16,
      16,
      (ctx, w, h) => {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            ctx.fillStyle = jitterHex(baseHex, x * 31 + y * 17 + 5, amp);
            ctx.fillRect(x, y, 1, 1);
          }
        }
        if (typeof drawExtra === "function") drawExtra(ctx, w, h);
      },
      1,
      1,
      { pixelArt: true, anisotropy: 4 }
    );
  }

  function getVoxelMaterials() {
    if (cachedVoxelPalette) return cachedVoxelPalette;

    const specs = [
      { id: "grass", name: "잔디", base: "#3d8b40", amp: 18, roughness: 0.92, metalness: 0.0 },
      { id: "dirt", name: "흙", base: "#7c5438", amp: 16, roughness: 0.94, metalness: 0.0 },
      { id: "stone", name: "돌", base: "#7d8590", amp: 18, roughness: 0.88, metalness: 0.04 },
      {
        id: "planks",
        name: "판자",
        base: "#a6794f",
        amp: 12,
        roughness: 0.74,
        extra: (ctx) => {
          ctx.fillStyle = "rgba(45,25,10,0.34)";
          ctx.fillRect(0, 3, 16, 1);
          ctx.fillRect(0, 8, 16, 1);
          ctx.fillRect(0, 13, 16, 1);
        }
      },
      {
        id: "brick",
        name: "벽돌",
        base: "#9e4b3c",
        amp: 14,
        roughness: 0.86,
        extra: (ctx) => {
          ctx.fillStyle = "#d5cfc6";
          ctx.fillRect(0, 3, 16, 1);
          ctx.fillRect(0, 7, 16, 1);
          ctx.fillRect(0, 11, 16, 1);
          ctx.fillRect(0, 15, 16, 1);
          ctx.fillRect(4, 0, 1, 3);
          ctx.fillRect(12, 0, 1, 3);
          ctx.fillRect(8, 4, 1, 3);
          ctx.fillRect(2, 8, 1, 3);
          ctx.fillRect(10, 8, 1, 3);
        }
      },
      {
        id: "glass",
        name: "유리",
        base: "#bae6fd",
        amp: 6,
        roughness: 0.12,
        metalness: 0.14,
        transparent: true,
        opacity: 0.44,
        extra: (ctx) => {
          ctx.strokeStyle = "#475569";
          ctx.lineWidth = 1;
          ctx.strokeRect(0.5, 0.5, 15, 15);
          ctx.fillStyle = "rgba(255,255,255,0.48)";
          ctx.fillRect(2, 2, 3, 2);
          ctx.fillRect(5, 4, 2, 1);
        }
      },
      {
        id: "lantern",
        name: "등불",
        base: "#fef08a",
        amp: 10,
        roughness: 0.25,
        emissive: 0xfde047,
        emissiveIntensity: 0.9,
        extra: (ctx) => {
          ctx.strokeStyle = "#334155";
          ctx.strokeRect(0.5, 0.5, 15, 15);
        }
      },
      { id: "plaster", name: "석고", base: "#e6eaef", amp: 7, roughness: 0.82 },
      {
        id: "wood_panel",
        name: "우드패널",
        base: "#8a5a3c",
        amp: 10,
        roughness: 0.62,
        extra: (ctx) => {
          ctx.fillStyle = "rgba(38,20,10,0.28)";
          for (let x = 0; x < 16; x += 4) ctx.fillRect(x, 0, 1, 16);
        }
      },
      { id: "beige", name: "베이지벽", base: "#d6cab8", amp: 9, roughness: 0.82 },
      { id: "dark_oak", name: "다크우드", base: "#4d3525", amp: 10, roughness: 0.68 },
      {
        id: "marble",
        name: "대리석",
        base: "#eef2f6",
        amp: 7,
        roughness: 0.26,
        metalness: 0.06,
        extra: (ctx) => {
          ctx.fillStyle = "rgba(148,163,184,0.26)";
          ctx.fillRect(2, 4, 5, 1);
          ctx.fillRect(7, 5, 4, 1);
          ctx.fillRect(9, 11, 5, 1);
        }
      },
      {
        id: "slate_tile",
        name: "슬레이트",
        base: "#4b5a6b",
        amp: 9,
        roughness: 0.48,
        metalness: 0.12,
        extra: (ctx) => {
          ctx.fillStyle = "rgba(15,23,42,0.34)";
          ctx.fillRect(0, 7, 16, 1);
          ctx.fillRect(7, 0, 1, 16);
        }
      },
      { id: "carpet_teal", name: "티얼카펫", base: "#0f766e", amp: 11, roughness: 0.96 },
      { id: "carpet_cream", name: "크림카펫", base: "#d8d1c2", amp: 9, roughness: 0.96 },
      {
        id: "bookshelf",
        name: "책장",
        base: "#6b442a",
        amp: 8,
        roughness: 0.74,
        extra: (ctx) => {
          const cols = ["#1d4ed8", "#0f766e", "#b91c1c", "#b45309", "#334155", "#047857"];
          for (let row = 0; row < 2; row++) {
            const y0 = row === 0 ? 2 : 9;
            for (let x = 1; x < 15; x += 2) {
              ctx.fillStyle = cols[(x + row * 3) % cols.length];
              ctx.fillRect(x, y0, 2, 5);
            }
          }
        }
      },
      { id: "concrete_gray", name: "콘크리트", base: "#64748b", amp: 12, roughness: 0.90 },
      { id: "terracotta", name: "테라코타", base: "#9a473d", amp: 12, roughness: 0.82 },
      { id: "gold_block", name: "골드", base: "#eab308", amp: 14, roughness: 0.28, metalness: 0.72 },
      { id: "copper_block", name: "코퍼", base: "#c26d43", amp: 12, roughness: 0.34, metalness: 0.65 },
      { id: "moss_stone", name: "이끼돌", base: "#62735f", amp: 16, roughness: 0.90 },
      { id: "sand", name: "모래", base: "#d8c79b", amp: 10, roughness: 0.95 }
    ];

    const materials = {};
    const textures = {};
    specs.forEach((s) => {
      const tex = makePixelBlockTex(s.base, s.amp, s.extra);
      textures[s.id] = tex;
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: s.roughness != null ? s.roughness : 0.82,
        metalness: s.metalness != null ? s.metalness : 0.03,
        transparent: Boolean(s.transparent),
        opacity: s.opacity != null ? s.opacity : 1.0,
        emissive: s.emissive || 0x000000,
        emissiveIntensity: s.emissiveIntensity || 0
      });
      if (s.transparent) mat.depthWrite = false;
      mat.userData.sharedMat = true;
      materials[s.id] = mat;

      if (window.YHIHRegistry) {
        window.YHIHRegistry.registerBlock({ id: s.id, name: s.name, tags: ["voxel"] });
      }
    });

    cachedVoxelPalette = { materials, textures };
    return cachedVoxelPalette;
  }

  // Lightweight voxel structure builder (tiling UV cleanly so stretched boxes stay crisp voxel-grid)
  function createVoxelBuilder(scene, track) {
    const palette = getVoxelMaterials();
    const tr = typeof track === "function" ? track : (o) => o;
    const matVariantCache = new Map();

    function getTiledMat(matKey, repU, repV) {
      const baseTex = palette.textures[matKey];
      const baseMat = palette.materials[matKey];
      if (!baseTex || !baseMat) return palette.materials.stone;
      const ru = Math.max(1, Math.round(repU || 1));
      const rv = Math.max(1, Math.round(repV || 1));
      if (ru === 1 && rv === 1) return baseMat;
      const key = `${matKey}_${ru}_${rv}`;
      if (matVariantCache.has(key)) return matVariantCache.get(key);
      const clonedTex = baseTex.clone();
      clonedTex.needsUpdate = true;
      clonedTex.wrapS = THREE.RepeatWrapping;
      clonedTex.wrapT = THREE.RepeatWrapping;
      clonedTex.repeat.set(ru, rv);
      tr(clonedTex);
      const clonedMat = baseMat.clone();
      clonedMat.map = clonedTex;
      clonedMat.userData.sharedMat = false;
      tr(clonedMat);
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
            ctx.fillStyle = "rgba(255,255,255,0.72)";
            const rects = [
              [18, 22, 54, 24],
              [34, 14, 36, 18],
              [124, 48, 66, 26],
              [142, 38, 38, 18],
              [48, 146, 72, 28],
              [172, 168, 56, 22]
            ];
            rects.forEach(([x, y, rw, rh]) => ctx.fillRect(x, y, rw, rh));
          },
          3,
          3,
          { pixelArt: true }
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
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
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
      dispose
    };
  }

  // Shared Lightweight Particle & VitaPower Aura System
  function createFxSystem(scene, track) {
    const tr = typeof track === "function" ? track : (o) => o;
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

    const particles = [];
    const MAX_PARTICLES = 36;
    const _vitaColor = new THREE.Color();

    function spawnParticle(pos, vx, vy, vz, opts) {
      const o = opts || {};
      if (particles.length >= MAX_PARTICLES) {
        const old = particles.shift();
        scene.remove(old.sprite);
        old.sprite.material.dispose();
      }
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        color: o.color != null ? o.color : 0xffffff,
        transparent: true,
        opacity: o.opacity != null ? o.opacity : 0.55,
        depthWrite: false
      });
      const sp = new THREE.Sprite(mat);
      const sc = o.scale || 0.25;
      sp.position.copy(pos);
      sp.scale.set(sc, sc, 1);
      scene.add(sp);
      particles.push({
        sprite: sp,
        vx: vx || 0,
        vy: vy || 0.4,
        vz: vz || 0,
        age: 0,
        maxLife: o.life || 0.9,
        startScale: sc,
        endScale: o.endScale != null ? o.endScale : sc * 2.4,
        startOpacity: mat.opacity
      });
    }

    function spawnSmokePuff(pos, vx, vy, vz, scale, life, opacity) {
      spawnParticle(pos, vx, vy, vz, { scale: scale || 0.24, life: life || 0.9, opacity: opacity || 0.5 });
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
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.maxLife) {
          scene.remove(p.sprite);
          p.sprite.material.dispose();
          particles.splice(i, 1);
          continue;
        }
        const t = p.age / p.maxLife;
        p.sprite.position.x += p.vx * dt;
        p.sprite.position.y += p.vy * dt;
        p.sprite.position.z += p.vz * dt;
        const sc = p.startScale + (p.endScale - p.startScale) * t;
        p.sprite.scale.set(sc, sc, 1);
        p.sprite.material.opacity = p.startOpacity * (1 - t);
      }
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
      for (let i = 0; i < particles.length; i++) {
        scene.remove(particles[i].sprite);
        particles[i].sprite.material.dispose();
      }
      particles.length = 0;
    }

    return {
      spawnSmokePuff,
      spawnBoostSpark,
      applyVitaAura,
      clearVitaAura,
      update,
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
    getVoxelMaterials,
    createVoxelBuilder,
    createCelestialSunSprite,
    createSceneKit,
    createFxSystem,
    createSfxEngine
  };
})();
