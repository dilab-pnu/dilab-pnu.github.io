// Your Home Is Here — 256x256 Chunked Multiplayer Voxel Engine (311 공동연구기기동)
// Controls: Pointer Lock Mouse Look, WASD / Arrow Keys, Double-Tap W / Shift Sprint,
// Space Jump (Double-Tap Space Flight in Creative Mode),
// Left Click Mine, Right Click / E Place, 1-9/0 / Scroll Hotbar, C Claim Room, G GameMode, Enter Chat

(function () {
  let WORLD_MIN_X = -64;
  let WORLD_MAX_X = 63;
  let WORLD_MIN_Z = -64;
  let WORLD_MAX_Z = 63;
  const WORLD_MIN_Y = -8;
  const WORLD_MAX_Y = 31;

  function sanitizeWorldId(raw) {
    const s = String(raw || "main").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 42);
    if (!s || s === "main" || s === "main-311") return "main";
    if (s.startsWith("home-") && s.length > 5) return s;
    return "main";
  }

  let currentWorldId = sanitizeWorldId(
    (typeof URLSearchParams !== "undefined" ? new URLSearchParams(window.location.search).get("world") : "") || "main"
  );
  let currentWorldMeta = {
    worldId: currentWorldId,
    ownerKey: currentWorldId.startsWith("home-") ? currentWorldId.slice(5) : "",
    ownerName: currentWorldId.startsWith("home-") ? currentWorldId.slice(5) : "311 메인 월드",
    allowVisitors: false,
    visitorAccess: "view"
  };
  // Personal-world visitor tiers: "view" (look only), "members" (lab GitHub members build), "all".
  // Older servers only send the allowVisitors boolean: true maps to "all", false to "view".
  const VISITOR_ACCESS_LEVELS = ["view", "members", "all"];
  const VISITOR_ACCESS_LABELS = { view: "구경만", members: "멤버 건축", all: "모두 건축" };
  function normalizeVisitorAccess(access, allowVisitors) {
    if (VISITOR_ACCESS_LEVELS.includes(access)) return access;
    return allowVisitors ? "all" : "view";
  }
  // Merges a server meta record, keeping visitorAccess and the legacy allowVisitors flag in step.
  function mergeWorldMeta(base, incoming) {
    const next = Object.assign({}, base, incoming);
    const hasAccess = incoming && VISITOR_ACCESS_LEVELS.includes(incoming.visitorAccess);
    const hasAllow = incoming && typeof incoming.allowVisitors === "boolean";
    if (hasAccess || hasAllow) {
      next.visitorAccess = normalizeVisitorAccess(hasAccess ? incoming.visitorAccess : "", incoming.allowVisitors);
    } else {
      next.visitorAccess = normalizeVisitorAccess(next.visitorAccess, next.allowVisitors);
    }
    next.allowVisitors = next.visitorAccess !== "view";
    return next;
  }
  function isPersonalWorld() {
    return currentWorldId !== "main" && currentWorldId.startsWith("home-");
  }
  // Local QA preview: only on localhost/127.0.0.1 with ?offline=1. Enters the world without the
  // multiplayer Worker; edits stay in this browser and no request leaves the page.
  const OFFLINE_DEV_PREVIEW = (() => {
    try {
      const host = window.location.hostname;
      return (host === "127.0.0.1" || host === "localhost") &&
        new URLSearchParams(window.location.search).get("offline") === "1";
    } catch (_) {
      return false;
    }
  })();
  // Personal worlds span 64x64 blocks; diffs saved under the older 32x32 bounds stay centred.
  const PERSONAL_MIN_XZ = -32;
  const PERSONAL_MAX_XZ = 31;
  function syncWorldBounds() {
    if (isPersonalWorld()) {
      WORLD_MIN_X = PERSONAL_MIN_XZ; WORLD_MAX_X = PERSONAL_MAX_XZ;
      WORLD_MIN_Z = PERSONAL_MIN_XZ; WORLD_MAX_Z = PERSONAL_MAX_XZ;
    } else {
      WORLD_MIN_X = -64; WORLD_MAX_X = 63;
      WORLD_MIN_Z = -64; WORLD_MAX_Z = 63;
    }
  }
  syncWorldBounds();
  const CLIENT_VERSION = "0.5.9";
  const IDLE_KICK_MS = 10 * 60 * 1000;
  let lastActivityAt = Date.now();
  let idleKicked = false;
  const PATCH_SEEN_KEY = "yhih_patch_notes_seen_ver";
  const VEHICLE_STORAGE_KEY = "yhih_vehicle_v1";
  function drawRoundRect(ctx, x, y, w, h, r) {
    if (window.YHIHCore && typeof window.YHIHCore.drawRoundRect === "function") {
      return window.YHIHCore.drawRoundRect(ctx, x, y, w, h, r);
    }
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
  const CHUNK_SIZE = 16;
  const VIEW_CHUNK_RADIUS = 3; // 7x7 chunks (112x112 blocks visible around player)

  const CREATIVE_REACH = 7.5;
  const STORAGE_KEY = "yhih_world_diff_v2";
  const PLAYER_NAME_KEY = "yhih_player_name_v1";
  const GITHUB_OAUTH_RELAY = String((window.DILAB_CONFIG && window.DILAB_CONFIG.oauthApiOrigin) || "").replace(/\/+$/, "");
  const GUEST_BLOCK_TTL_MS = 10 * 60 * 1000;
  const LAB_FACE_UV_BY_KEY = {
    "강준희": "../assets/face_uv_01.jpg",
    "profkang": "../assets/face_uv_01.jpg",
    "kangjunhee": "../assets/face_uv_01.jpg",
    "kangjoonhee": "../assets/face_uv_01.jpg",
    "joonheekang": "../assets/face_uv_01.jpg",
    "손무근": "../assets/face_uv_04.jpg",
    "mugeun": "../assets/face_uv_04.jpg",
    "mugeunson": "../assets/face_uv_04.jpg",
    "sonmugeun": "../assets/face_uv_04.jpg",
    "mugy": "../assets/face_uv_04.jpg",
    "신현지": "../assets/face_uv_05.jpg",
    "hyeonji": "../assets/face_uv_05.jpg",
    "shinhyunji": "../assets/face_uv_05.jpg",
    "shinhyeonji": "../assets/face_uv_05.jpg",
    "hyeonjishin": "../assets/face_uv_05.jpg",
    "신가흔": "../assets/face_uv_06.jpg",
    "gaheun": "../assets/face_uv_06.jpg",
    "shingaheun": "../assets/face_uv_06.jpg",
    "gaheunshin": "../assets/face_uv_06.jpg",
    "이운환": "../assets/face_uv_07.jpg",
    "unhwan": "../assets/face_uv_07.jpg",
    "leeunhwan": "../assets/face_uv_07.jpg",
    "unhwanlee": "../assets/face_uv_07.jpg",
    "이소윤": "../assets/face_uv_08.jpg",
    "soyun": "../assets/face_uv_08.jpg",
    "leesoyun": "../assets/face_uv_08.jpg",
    "soyunlee": "../assets/face_uv_08.jpg",
    "이성호": "../assets/face_uv_09.jpg",
    "seongho": "../assets/face_uv_09.jpg",
    "leeseongho": "../assets/face_uv_09.jpg",
    "seongholee": "../assets/face_uv_09.jpg",
    "김보경": "../assets/face_uv_10.jpg",
    "bokyeong": "../assets/face_uv_10.jpg",
    "kimbokyeong": "../assets/face_uv_10.jpg",
    "bokyeongkim": "../assets/face_uv_10.jpg",
    "bbok": "../assets/face_uv_10.jpg",
    "이희열": "../assets/face_uv_11.jpg",
    "huiyeol": "../assets/face_uv_11.jpg",
    "huiyeollee": "../assets/face_uv_11.jpg",
    "leehuiyeol": "../assets/face_uv_11.jpg",
    "polar2251": "../assets/face_uv_11.jpg",
    "석소현": "../assets/face_uv_12.jpg",
    "sohyun": "../assets/face_uv_12.jpg",
    "seoksohyun": "../assets/face_uv_12.jpg",
    "sohyunsuk": "../assets/face_uv_12.jpg",
    "sohyunseok": "../assets/face_uv_12.jpg",
    "suksohyun": "../assets/face_uv_12.jpg",
    "서혁진": "../assets/face_uv_13.jpg",
    "hyeokjin": "../assets/face_uv_13.jpg",
    "seohyeokjin": "../assets/face_uv_13.jpg",
    "hyeokjinseo": "../assets/face_uv_13.jpg",
    "진채윤": "../assets/face_uv_14.jpg",
    "chaeyun": "../assets/face_uv_14.jpg",
    "jinchaeyun": "../assets/face_uv_14.jpg",
    "chaeyunjin": "../assets/face_uv_14.jpg"
  };

  const BLOCKS = [
    // Walls and cladding
    { id: "exposed_concrete", name: "노출 콘크리트", label: "ExposedConcrete", cat: "wall" },
    { id: "polished_concrete", name: "폴리싱 콘크리트", label: "PolishedConcrete", cat: "wall" },
    { id: "aluminum_panel", name: "알루미늄 패널", label: "AluminumPanel", cat: "wall" },
    { id: "wall_slate_blue", name: "도장벽 (슬레이트 블루)", label: "SlateBlueWall", cat: "wall" },
    { id: "wall_teal", name: "도장벽 (티얼)", label: "TealWall", cat: "wall" },
    { id: "plaster", name: "백색 석고벽", label: "Plaster", cat: "wall" },
    { id: "beige", name: "베이지 도장벽", label: "Beige", cat: "wall" },
    { id: "concrete_gray", name: "회색 콘크리트", label: "Concrete", cat: "wall" },
    { id: "wood_panel", name: "우드 월패널", label: "WoodPanel", cat: "wall" },
    { id: "brick", name: "적벽돌", label: "Brick", cat: "wall" },
    { id: "stone", name: "자연석", label: "Stone", cat: "wall" },
    // Floors and finishes
    { id: "tile_white", name: "타일 (화이트)", label: "WhiteTile", cat: "floor" },
    { id: "tile_gray", name: "타일 (그레이)", label: "GrayTile", cat: "floor" },
    { id: "tile_black", name: "타일 (블랙)", label: "BlackTile", cat: "floor" },
    { id: "terrazzo", name: "테라조", label: "Terrazzo", cat: "floor" },
    { id: "lab_epoxy", name: "실험실 에폭시 바닥", label: "LabEpoxy", cat: "floor" },
    { id: "oak_floor", name: "오크 마루", label: "OakFloor", cat: "floor" },
    { id: "dark_oak", name: "월넛 마루", label: "DarkOak", cat: "floor" },
    { id: "marble", name: "대리석", label: "Marble", cat: "floor" },
    { id: "slate_tile", name: "슬레이트 타일", label: "SlateTile", cat: "floor" },
    { id: "carpet_teal", name: "카펫 (티얼)", label: "TealCarpet", cat: "floor" },
    { id: "carpet_cream", name: "카펫 (크림)", label: "CreamCarpet", cat: "floor" },
    { id: "stairs", name: "계단", label: "Stairs", cat: "floor", stair: true },
    // Glazing and screens
    { id: "glass", name: "투명 유리", label: "Glass", cat: "glazing", transparent: true },
    { id: "frosted_glass", name: "반투명 유리", label: "FrostedGlass", cat: "glazing", transparent: true },
    { id: "steel_grating", name: "스틸 그레이팅", label: "SteelGrating", cat: "glazing", transparent: true },
    // Lighting and ceiling
    { id: "led_panel", name: "LED 평판 조명", label: "LedPanel", cat: "ceiling", light: true },
    { id: "acoustic_ceiling", name: "흡음 천장재", label: "AcousticCeiling", cat: "ceiling" },
    // Outdoor and roads
    { id: "grass", name: "잔디", label: "Grass", cat: "outdoor" },
    { id: "leaves", name: "조경 수목", label: "Leaves", cat: "outdoor" },
    { id: "asphalt", name: "아스팔트", label: "Asphalt", cat: "outdoor" },
    { id: "road_line_h", name: "차선 (가로)", label: "RoadLineH", cat: "outdoor" },
    { id: "road_line_v", name: "차선 (세로)", label: "RoadLineV", cat: "outdoor" },
    // Legacy blocks: still rendered in saved worlds, hidden from the palette
    { id: "dirt", name: "흙", label: "Dirt", hiddenInInventory: true },
    { id: "sand", name: "모래", label: "Sand", hiddenInInventory: true },
    { id: "moss_stone", name: "이끼돌", label: "MossStone", hiddenInInventory: true },
    { id: "wood", name: "원목", label: "Oak Log", hiddenInInventory: true },
    { id: "planks", name: "판자", label: "Planks", hiddenInInventory: true },
    { id: "terracotta", name: "테라코타", label: "Terracotta", hiddenInInventory: true },
    { id: "gold_block", name: "골드", label: "Gold", hiddenInInventory: true },
    { id: "copper_block", name: "코퍼", label: "Copper", hiddenInInventory: true },
    { id: "lantern", name: "등불", label: "Lantern", light: true, hiddenInInventory: true },
    { id: "door_block", name: "문", label: "Door", hiddenInInventory: true },
    { id: "bookshelf", name: "책장", label: "Bookshelf", hiddenInInventory: true },
    { id: "ore_iron", name: "철광석", label: "IronOre", isOre: true, hiddenInInventory: true },
    { id: "ore_lithium", name: "리튬광석", label: "LithiumOre", isOre: true, hiddenInInventory: true },
    { id: "ore_gold", name: "금광석", label: "GoldOre", isOre: true, hiddenInInventory: true }
  ];
  const BLOCK_CATEGORIES = [
    { id: "wall", name: "벽체·외장" },
    { id: "floor", name: "바닥·마감" },
    { id: "glazing", name: "유리·스크린" },
    { id: "ceiling", name: "조명·천장" },
    { id: "outdoor", name: "외부·도로" }
  ];

  const BLOCK_BY_ID = {};
  BLOCKS.forEach((b) => {
    BLOCK_BY_ID[b.id] = b;
  });
  const HAND_SLOT = { id: "hand", name: "맨손", label: "Hand", isHand: true };
  const PEBBLE_SLOT = { id: "pebble", name: "짱돌", label: "Pebble", isTool: true };
  const GUN_SLOT = { id: "gun", name: "총", label: "Gun", isTool: true };
  const HOTBAR_BLOCKS = [
    HAND_SLOT,
    PEBBLE_SLOT,
    GUN_SLOT,
    BLOCK_BY_ID.exposed_concrete,
    BLOCK_BY_ID.plaster,
    BLOCK_BY_ID.glass,
    BLOCK_BY_ID.aluminum_panel,
    BLOCK_BY_ID.oak_floor,
    BLOCK_BY_ID.tile_gray,
    BLOCK_BY_ID.led_panel,
    BLOCK_BY_ID.stairs
  ];
  function isLightBlock(id) {
    return Boolean(BLOCK_BY_ID[id] && BLOCK_BY_ID[id].light);
  }
  function isTransparentBlock(id) {
    return Boolean(BLOCK_BY_ID[id] && BLOCK_BY_ID[id].transparent);
  }
  const CUSTOM_FACE_UV_KEY = "yhih_custom_face_uv_v1";
  const faceSelectEl = document.getElementById("face-select");
  const chatSendBtn = document.getElementById("chat-send-btn");

  // DOM refs
  const gameShell = document.getElementById("game-shell");
  const canvas = document.getElementById("game-canvas");
  const crosshair = document.getElementById("crosshair");
  const hudCoords = document.getElementById("hud-coords");
  const hudRoomLabel = document.getElementById("hud-room-label");
  const hudModeLabel = document.getElementById("hud-mode-label");
  const hudTimeLabel = document.getElementById("hud-time-label");
  const hudOnline = document.getElementById("hud-online");
  const hudBlockCount = document.getElementById("hud-block-count");
  const btnClaimRoom = document.getElementById("btn-claim-room");
  const btnHudInv = document.getElementById("btn-hud-inv");
  const btnHudProps = document.getElementById("btn-hud-props");
  const invMenu = document.getElementById("inv-menu");
  const invMenuGrid = document.getElementById("inv-menu-grid");
  const btnInvMenuClose = document.getElementById("btn-inv-menu-close");
  const btnHudPvp = document.getElementById("btn-hud-pvp");
  const btnAdminDestroy = document.getElementById("btn-admin-destroy");
  const btnMenuAdminDestroy = document.getElementById("btn-menu-admin-destroy");
  const btnHudTime = document.getElementById("btn-hud-time");
  const btnHudCam = document.getElementById("btn-hud-cam");
  const btnHudGfx = document.getElementById("btn-hud-gfx");
  const btnHudMap = document.getElementById("btn-hud-map");
  const btnHudFullscreen = document.getElementById("btn-hud-fullscreen");
  const btnHudMenu = document.getElementById("btn-hud-menu");
  const elevatorPanel = document.getElementById("elevator-panel");
  const elevFloorDisplay = document.getElementById("elev-floor-display");
  const btnElevOpen = document.getElementById("btn-elev-open");
  const btnElevClose = document.getElementById("btn-elev-close");
  const tabOverlay = document.getElementById("tab-overlay");
  const minimapCanvas = document.getElementById("minimap-canvas");
  const tabPlayerCount = document.getElementById("tab-player-count");
  const tabPlayerList = document.getElementById("tab-player-list");
  const chatLogEl = document.getElementById("chat-log");
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");
  const targetBadge = document.getElementById("target-badge");
  const holdDeleteWrap = document.getElementById("hold-delete-wrap");
  const holdDeleteFill = document.getElementById("hold-delete-fill");
  const holdDeleteLabel = document.getElementById("hold-delete-label");
  const propActionBar = document.getElementById("prop-action-bar");
  const propMenu = document.getElementById("prop-menu");
  const propMenuGrid = document.getElementById("prop-menu-grid");
  const btnPropMenuClose = document.getElementById("btn-prop-menu-close");
  const toastBanner = document.getElementById("toast-banner");
  const hotbarEl = document.getElementById("hotbar");
  const touchControls = document.getElementById("touch-controls");
  const touchJoyZone = document.getElementById("touch-joy-zone");
  const touchJoyKnob = document.getElementById("touch-joy-knob");
  const btnTouchChat = document.getElementById("btn-touch-chat");
  const btnTouchMine = document.getElementById("btn-touch-mine");
  const btnTouchPlace = document.getElementById("btn-touch-place");
  const btnTouchJump = document.getElementById("btn-touch-jump");
  const btnFlyDown = document.getElementById("btn-fly-down");
  const menuOverlay = document.getElementById("menu-overlay");
  const ghAvatarImg = document.getElementById("gh-avatar-img");
  const ghUserName = document.getElementById("gh-user-name");
  const ghUserSub = document.getElementById("gh-user-sub");
  const btnGithubLogin = document.getElementById("btn-github-login");
  const btnGithubLogout = document.getElementById("btn-github-logout");
  const authRoleBadge = document.getElementById("auth-role-badge");
  const memberLinkBox = document.getElementById("member-link-box");
  const memberLinkStatus = document.getElementById("member-link-status");
  const memberLinkForm = document.getElementById("member-link-form");
  const memberLinkSelect = document.getElementById("member-link-select");
  const btnMemberLink = document.getElementById("btn-member-link");
  const memberAdminUnlinkRow = document.getElementById("member-admin-unlink-row");
  const memberUnlinkSelect = document.getElementById("member-unlink-select");
  const btnMemberUnlink = document.getElementById("btn-member-unlink");
  const memberAdminLogsRow = document.getElementById("member-admin-logs-row");
  const btnVisitorLogs = document.getElementById("btn-visitor-logs");
  const googleLoginWrap = document.getElementById("google-login-wrap");
  const googleSigninBtn = document.getElementById("google-signin-btn");
  const googleLoginStatus = document.getElementById("google-login-status");
  const visitorLogsModal = document.getElementById("visitor-logs-modal");
  const visitorLogsSummary = document.getElementById("visitor-logs-summary");
  const visitorLogsBody = document.getElementById("visitor-logs-body");
  const btnVisitorLogsRefresh = document.getElementById("btn-visitor-logs-refresh");
  const btnVisitorLogsClose = document.getElementById("btn-visitor-logs-close");
  const btnPlay = document.getElementById("btn-play");
  const btnToggleTime = document.getElementById("btn-toggle-time");
  const btnToggleGfx = document.getElementById("btn-toggle-gfx");
  const btnResetWorld = document.getElementById("btn-reset-world");

  // Audio SFX
  let audioCtx = null;
  function playVoxelSfx(kind) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const playBeep = (type, f0, f1, dur, vol, delay) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, now + delay);
        osc.frequency.exponentialRampToValueAtTime(f1, now + delay + dur);
        gain.gain.setValueAtTime(vol, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.01);
      };
      if (kind === "break") playBeep("triangle", 190, 90, 0.08, 0.08, 0);
      else if (kind === "place") playBeep("sine", 280, 420, 0.06, 0.07, 0);
      else if (kind === "puff") playBeep("sine", 160, 110, 0.22, 0.035, 0);
      else if (kind === "chime") {
        playBeep("sine", 659, 659, 0.14, 0.07, 0);
        playBeep("sine", 880, 880, 0.24, 0.08, 0.12);
      } else if (kind === "smoke_ring") {
        playBeep("sine", 523, 784, 0.16, 0.04, 0);
        playBeep("sine", 1047, 1047, 0.22, 0.035, 0.1);
      } else if (kind === "hurt") {
        playBeep("sawtooth", 165, 48, 0.24, 0.14, 0);
        playBeep("square", 105, 38, 0.20, 0.10, 0.03);
      } else if (kind === "punch") {
        playBeep("triangle", 220, 62, 0.11, 0.14, 0);
        playBeep("sawtooth", 140, 48, 0.09, 0.09, 0.015);
      } else if (kind === "throw") {
        playBeep("sine", 340, 170, 0.09, 0.07, 0);
      } else if (kind === "gunshot") {
        playBeep("sawtooth", 560, 75, 0.14, 0.16, 0);
        playBeep("square", 240, 48, 0.16, 0.12, 0.01);
      } else if (kind === "creature_attack") {
        playBeep("sawtooth", 420, 120, 0.32, 0.10, 0);
        playBeep("sawtooth", 290, 75, 0.36, 0.09, 0.06);
      }
    } catch (_) {}
  }

  let toastTimer = null;
  function showToast(msg) {
    if (!toastBanner) return;
    toastBanner.textContent = msg;
    toastBanner.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastBanner.classList.remove("show");
    }, 2000);
  }

  // Procedural 16x16 Pixel-Art Textures
  function makePixelTex(drawFn) {
    const cv = document.createElement("canvas");
    cv.width = 16;
    cv.height = 16;
    const ctx = cv.getContext("2d");
    drawFn(ctx, 16, 16);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return { tex, cv };
  }

  function jitterHex(baseHex, seed, amp) {
    const num = parseInt(baseHex.replace("#", ""), 16);
    let r = (num >> 16) & 255;
    let g = (num >> 8) & 255;
    let b = num & 255;
    const n = Math.sin(seed * 12.9898) * 43758.5453;
    const d = ((n - Math.floor(n)) - 0.5) * 2 * (amp || 18);
    r = Math.max(0, Math.min(255, Math.round(r + d)));
    g = Math.max(0, Math.min(255, Math.round(g + d)));
    b = Math.max(0, Math.min(255, Math.round(b + d)));
    return `rgb(${r},${g},${b})`;
  }

  function fillNoise(ctx, baseHex, seedOff, amp) {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = jitterHex(baseHex, x * 31 + y * 17 + seedOff, amp);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  const textures = {};
  const _pbrCore = window.YHIHCore && typeof window.YHIHCore.getPbrTextureSet === "function" ? window.YHIHCore : null;
  function makePbrOrFallback(presetId, fallbackDrawFn) {
    if (_pbrCore) {
      const set = _pbrCore.getPbrTextureSet(presetId);
      return { tex: set.map, cv: set.canvas, pbr: set };
    }
    return makePixelTex(fallbackDrawFn);
  }

  textures.dirt = makePbrOrFallback("dirt", (ctx) => fillNoise(ctx, "#78533a", 3, 18));
  textures.grassTop = makePbrOrFallback("grassTop", (ctx) => fillNoise(ctx, "#43943c", 11, 20));
  textures.grassSide = makePbrOrFallback("grassSide", (ctx) => {
    fillNoise(ctx, "#78533a", 19, 18);
    for (let x = 0; x < 16; x++) {
      const drop = 3 + ((x * 7) % 3);
      for (let y = 0; y < drop; y++) {
        ctx.fillStyle = jitterHex("#43943c", x * 13 + y * 29, 16);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  textures.stone = makePbrOrFallback("stone", (ctx) => {
    fillNoise(ctx, "#7c8591", 23, 18);
    ctx.fillStyle = "#646d78";
    ctx.fillRect(2, 4, 4, 2);
    ctx.fillRect(9, 10, 5, 2);
  });
  textures.woodSide = makePbrOrFallback("woodSide", (ctx) => {
    for (let x = 0; x < 16; x++) {
      const col = x % 4 === 0 ? "#543b24" : x % 2 === 0 ? "#694a2e" : "#755436";
      for (let y = 0; y < 16; y++) {
        ctx.fillStyle = jitterHex(col, x * 19 + y * 7, 10);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  textures.woodTop = makePbrOrFallback("woodTop", (ctx) => {
    fillNoise(ctx, "#b8905c", 31, 10);
    ctx.strokeStyle = "#8a663b";
    ctx.lineWidth = 1;
    ctx.strokeRect(1.5, 1.5, 13, 13);
    ctx.strokeRect(4.5, 4.5, 7, 7);
  });
  textures.planks = makePbrOrFallback("planks", (ctx) => {
    for (let y = 0; y < 16; y++) {
      const seam = y % 4 === 0;
      for (let x = 0; x < 16; x++) {
        const vertSeam = (x === 7 && y < 8) || (x === 12 && y >= 8);
        ctx.fillStyle = seam || vertSeam ? "#85623b" : jitterHex("#b58954", x * 11 + y * 23, 12);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  textures.brick = makePbrOrFallback("brick", (ctx) => {
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(0, 0, 16, 16);
    for (let row = 0; row < 4; row++) {
      const y0 = row * 4;
      const off = (row % 2) * 4;
      for (let bx = -4 + off; bx < 16; bx += 8) {
        for (let px = Math.max(0, bx); px < Math.min(16, bx + 7); px++) {
          for (let py = y0; py < y0 + 3; py++) {
            ctx.fillStyle = jitterHex("#9f3636", px * 17 + py * 41, 14);
            ctx.fillRect(px, py, 1, 1);
          }
        }
      }
    }
  });
  textures.glass = makePbrOrFallback("glass", (ctx) => {
    ctx.clearRect(0, 0, 16, 16);
    ctx.fillStyle = "rgba(186, 230, 253, 0.36)";
    ctx.fillRect(1, 1, 14, 14);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, 14.5, 14.5);
    ctx.fillStyle = "#475569";
    ctx.fillRect(1, 7, 14, 1);
    ctx.fillStyle = "rgba(255, 255, 255, 0.70)";
    ctx.fillRect(3, 2, 2, 3);
    ctx.fillRect(4, 9, 2, 3);
  });
  textures.lantern = makePbrOrFallback("lantern", (ctx) => {
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "#475569";
    ctx.fillRect(2, 2, 12, 12);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(6, 5, 4, 5);
  });
  // Light gray-white plaster / architectural stone panel (matching 311 side wings)
  textures.plaster = makePbrOrFallback("plaster", (ctx) => {
    fillNoise(ctx, "#e5eaef", 71, 5);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, 15, 15);
  });
  // Vertical warm-brown wood architectural cladding (matching 311 center facade!)
  textures.wood_panel = makePbrOrFallback("wood_panel", (ctx) => {
    for (let x = 0; x < 16; x++) {
      const groove = x % 4 === 0;
      const base = groove ? "#4a3020" : x % 2 === 0 ? "#6f4931" : "#7c5339";
      for (let y = 0; y < 16; y++) {
        ctx.fillStyle = jitterHex(base, x * 23 + y * 11, 8);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  textures.stairs = makePbrOrFallback("stairs", (ctx) => {
    fillNoise(ctx, "#cbd5e1", 91, 8);
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(0, 8, 16, 8);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, 0, 16, 2);
    ctx.fillRect(0, 8, 16, 2);
  });
  // Warm beige interior wall block
  textures.beige = makePbrOrFallback("beige", (ctx) => {
    fillNoise(ctx, "#e6dcc8", 107, 6);
    ctx.strokeStyle = "#d5c7ad";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, 15, 15);
  });
  textures.leaves = makePbrOrFallback("leaves", (ctx) => fillNoise(ctx, "#2d6a34", 53, 22));
  textures.dark_oak = makePbrOrFallback("dark_oak", (ctx) => fillNoise(ctx, "#4b3222", 121, 10));
  textures.marble = makePbrOrFallback("marble", (ctx) => {
    fillNoise(ctx, "#f1f5f9", 131, 4);
    ctx.fillStyle = "rgba(148, 163, 184, 0.35)";
    ctx.fillRect(2, 4, 8, 1);
    ctx.fillRect(6, 11, 7, 1);
  });
  textures.slate_tile = makePbrOrFallback("slate_tile", (ctx) => {
    fillNoise(ctx, "#334155", 139, 8);
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, 7, 7);
    ctx.strokeRect(8.5, 8.5, 7, 7);
  });
  textures.carpet_teal = makePbrOrFallback("carpet_teal", (ctx) => fillNoise(ctx, "#0f766e", 149, 10));
  textures.carpet_cream = makePbrOrFallback("carpet_cream", (ctx) => fillNoise(ctx, "#efe5d1", 157, 7));
  textures.bookshelf = makePbrOrFallback("bookshelf", (ctx) => {
    fillNoise(ctx, "#8b5a2b", 163, 8);
    ctx.fillStyle = "#472c14";
    ctx.fillRect(1, 2, 14, 5);
    ctx.fillRect(1, 9, 14, 5);
    const cols = ["#dc2626", "#2563eb", "#16a34a", "#eab308", "#0d9488"];
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(2 + i * 2, 3, 2, 4);
      ctx.fillStyle = cols[(i + 2) % cols.length];
      ctx.fillRect(2 + i * 2, 10, 2, 4);
    }
  });
  textures.concrete_gray = makePbrOrFallback("concrete_gray", (ctx) => fillNoise(ctx, "#64748b", 173, 7));
  textures.terracotta = makePbrOrFallback("terracotta", (ctx) => fillNoise(ctx, "#b86b52", 181, 10));
  textures.gold_block = makePbrOrFallback("gold_block", (ctx) => {
    fillNoise(ctx, "#eab308", 191, 14);
    ctx.strokeStyle = "#ca8a04";
    ctx.lineWidth = 1;
    ctx.strokeRect(1.5, 1.5, 13, 13);
  });
  textures.copper_block = makePbrOrFallback("copper_block", (ctx) => {
    fillNoise(ctx, "#c26d48", 197, 12);
    ctx.strokeStyle = "#7c3f26";
    ctx.lineWidth = 1;
    ctx.strokeRect(1.5, 1.5, 13, 13);
  });
  textures.moss_stone = makePbrOrFallback("moss_stone", (ctx) => {
    fillNoise(ctx, "#737b85", 211, 14);
    ctx.fillStyle = "#3f7d3a";
    ctx.fillRect(2, 2, 5, 4);
    ctx.fillRect(9, 8, 5, 4);
  });
  textures.sand = makePbrOrFallback("sand", (ctx) => fillNoise(ctx, "#e7d4a5", 223, 10));
  textures.door_block = makePbrOrFallback("door_block", (ctx) => {
    fillNoise(ctx, "#7c4a2d", 84, 10);
    ctx.strokeStyle = "#4b2a16";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, 14, 14);
    ctx.fillStyle = "#5c341d";
    ctx.fillRect(3, 3, 10, 4);
    ctx.fillRect(3, 9, 10, 4);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(11, 8, 2, 2);
  });
  textures.ore_iron = makePbrOrFallback("ore_iron", (ctx) => {
    fillNoise(ctx, "#64748b", 71, 14);
    ctx.fillStyle = "#e2b594";
    ctx.fillRect(3, 4, 3, 2);
    ctx.fillRect(10, 3, 3, 3);
    ctx.fillRect(5, 10, 4, 2);
    ctx.fillRect(11, 11, 2, 2);
  });
  textures.ore_lithium = makePbrOrFallback("ore_lithium", (ctx) => {
    fillNoise(ctx, "#64748b", 72, 14);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(4, 3, 3, 3);
    ctx.fillRect(10, 6, 3, 2);
    ctx.fillRect(3, 11, 3, 2);
    ctx.fillStyle = "#bae6fd";
    ctx.fillRect(5, 4, 1, 1);
    ctx.fillRect(11, 6, 1, 1);
  });
  textures.ore_gold = makePbrOrFallback("ore_gold", (ctx) => {
    fillNoise(ctx, "#64748b", 73, 14);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(3, 5, 3, 2);
    ctx.fillRect(9, 3, 4, 3);
    ctx.fillRect(6, 10, 3, 3);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(10, 4, 2, 1);
  });

  // Architectural palette blocks (procedural PBR presets live in YHIHCore)
  function drawTileGrid(ctx, baseHex, groutHex, seedOff) {
    fillNoise(ctx, baseHex, seedOff, 6);
    ctx.fillStyle = groutHex;
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 8, 16, 1);
    ctx.fillRect(0, 0, 1, 16);
    ctx.fillRect(8, 0, 1, 16);
  }
  function drawRoadLine(ctx, vertical, seedOff) {
    fillNoise(ctx, "#3a3d40", seedOff, 8);
    ctx.fillStyle = "#e6e6e0";
    if (vertical) ctx.fillRect(7, 0, 2, 16);
    else ctx.fillRect(0, 7, 16, 2);
  }
  textures.exposed_concrete = makePbrOrFallback("exposed_concrete", (ctx) => {
    fillNoise(ctx, "#8e9296", 81, 10);
    ctx.fillStyle = "#6f7377";
    [[3, 3], [12, 3], [3, 12], [12, 12]].forEach(([x, y]) => ctx.fillRect(x, y, 1, 1));
  });
  textures.polished_concrete = makePbrOrFallback("polished_concrete", (ctx) => fillNoise(ctx, "#b4b8ba", 82, 6));
  textures.aluminum_panel = makePbrOrFallback("aluminum_panel", (ctx) => {
    fillNoise(ctx, "#c3c8cc", 83, 5);
    ctx.fillStyle = "#8f969c";
    ctx.fillRect(0, 15, 16, 1);
    ctx.fillRect(15, 0, 1, 16);
  });
  textures.wall_slate_blue = makePbrOrFallback("wall_slate_blue", (ctx) => fillNoise(ctx, "#5f7a96", 84, 5));
  textures.wall_teal = makePbrOrFallback("wall_teal", (ctx) => fillNoise(ctx, "#4f8a87", 85, 5));
  textures.tile_white = makePbrOrFallback("tile_white", (ctx) => drawTileGrid(ctx, "#e8e9e6", "#b9bcbd", 86));
  textures.tile_gray = makePbrOrFallback("tile_gray", (ctx) => drawTileGrid(ctx, "#8f9497", "#6b7073", 87));
  textures.tile_black = makePbrOrFallback("tile_black", (ctx) => drawTileGrid(ctx, "#2f3236", "#4a4e53", 88));
  textures.terrazzo = makePbrOrFallback("terrazzo", (ctx) => {
    fillNoise(ctx, "#d6d3cc", 89, 6);
    const chips = ["#5f7a96", "#4f7a5c", "#8a8f94", "#7d3c46"];
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = chips[i % chips.length];
      ctx.fillRect((i * 7 + 3) % 16, (i * 11 + 5) % 16, 1, 1);
    }
  });
  textures.lab_epoxy = makePbrOrFallback("lab_epoxy", (ctx) => fillNoise(ctx, "#6f8a78", 90, 4));
  textures.oak_floor = makePbrOrFallback("oak_floor", (ctx) => {
    fillNoise(ctx, "#b89468", 91, 10);
    ctx.fillStyle = "#8c6c48";
    ctx.fillRect(0, 4, 16, 1);
    ctx.fillRect(0, 9, 16, 1);
    ctx.fillRect(0, 14, 16, 1);
    ctx.fillRect(6, 0, 1, 4);
    ctx.fillRect(11, 5, 1, 4);
    ctx.fillRect(3, 10, 1, 4);
  });
  textures.frosted_glass = makePbrOrFallback("frosted_glass", (ctx) => {
    ctx.fillStyle = "rgba(223, 232, 236, 0.62)";
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "rgba(150, 160, 166, 0.9)";
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 15, 16, 1);
    ctx.fillRect(0, 0, 1, 16);
    ctx.fillRect(15, 0, 1, 16);
  });
  textures.steel_grating = makePbrOrFallback("steel_grating", (ctx) => {
    ctx.clearRect(0, 0, 16, 16);
    ctx.fillStyle = "#7c8389";
    for (let i = 0; i < 16; i += 4) {
      ctx.fillRect(i, 0, 1, 16);
      ctx.fillRect(0, i, 16, 1);
    }
  });
  textures.led_panel = makePbrOrFallback("led_panel", (ctx) => {
    ctx.fillStyle = "#a9afb4";
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = "#f4f6f7";
    ctx.fillRect(1, 1, 14, 14);
  });
  textures.acoustic_ceiling = makePbrOrFallback("acoustic_ceiling", (ctx) => {
    fillNoise(ctx, "#e4e2dc", 92, 6);
    ctx.fillStyle = "#9ea2a5";
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 0, 1, 16);
  });
  textures.asphalt = makePbrOrFallback("asphalt_plain", (ctx) => fillNoise(ctx, "#3a3d40", 93, 8));
  textures.road_line_h = makePbrOrFallback("road_line_h", (ctx) => drawRoadLine(ctx, false, 94));
  textures.road_line_v = makePbrOrFallback("road_line_v", (ctx) => drawRoadLine(ctx, true, 95));

  let gfxQuality = _pbrCore && _pbrCore.getGraphicsQuality ? _pbrCore.getGraphicsQuality() : "high";

  function makeMat(texObj, opts) {
    const cfg = opts || {};
    const pbr = texObj && texObj.pbr ? texObj.pbr : null;
    const isLow = gfxQuality === "low";
    const fallbackRoughness = cfg.roughness != null ? cfg.roughness : 0.86;
    const highRoughness = (pbr && pbr.roughnessMap) ? 1.0 : fallbackRoughness;
    const envInt = pbr ? pbr.envMapIntensity : (cfg.envMapIntensity != null ? cfg.envMapIntensity : 0.42);
    const matOpts = {
      map: texObj.tex,
      roughness: isLow ? fallbackRoughness : highRoughness,
      metalness: cfg.metalness != null ? cfg.metalness : (pbr ? pbr.metalness : 0.02),
      envMapIntensity: isLow ? 0.0 : envInt,
      transparent: Boolean(cfg.transparent),
      opacity: cfg.opacity != null ? cfg.opacity : cfg.transparent ? 0.58 : 1,
      emissive: cfg.emissive ? new THREE.Color(cfg.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: cfg.emissiveIntensity || 0,
      vertexColors: true
    };
    if (pbr && pbr.normalMap) {
      matOpts.normalMap = isLow ? null : pbr.normalMap;
      matOpts.normalScale = new THREE.Vector2(pbr.normalScale, pbr.normalScale);
    }
    if (pbr && pbr.roughnessMap) {
      matOpts.roughnessMap = isLow ? null : pbr.roughnessMap;
    }
    const mat = new THREE.MeshStandardMaterial(matOpts);
    if (pbr) {
      mat.userData.__pbrBackup = {
        normalMap: pbr.normalMap || null,
        roughnessMap: pbr.roughnessMap || null,
        highRoughness,
        fallbackRoughness,
        envMapIntensity: envInt
      };
    }
    return mat;
  }

  const grassSideMat = makeMat(textures.grassSide, { roughness: 0.94, metalness: 0.0, envMapIntensity: 0.65 });
  const grassTopMat = makeMat(textures.grassTop, { roughness: 0.95, metalness: 0.0, envMapIntensity: 0.6 });
  const dirtMat = makeMat(textures.dirt, { roughness: 0.95, metalness: 0.0, envMapIntensity: 0.6 });
  const woodSideMat = makeMat(textures.woodSide, { roughness: 0.84, metalness: 0.02 });
  const woodTopMat = makeMat(textures.woodTop, { roughness: 0.84, metalness: 0.02 });

  const blockMaterials = {
    grass: [grassSideMat, grassSideMat, grassTopMat, dirtMat, grassSideMat, grassSideMat],
    dirt: dirtMat,
    stone: makeMat(textures.stone, { roughness: 0.88, metalness: 0.04, envMapIntensity: 0.78 }),
    wood: [woodSideMat, woodSideMat, woodTopMat, woodTopMat, woodSideMat, woodSideMat],
    planks: makeMat(textures.planks, { roughness: 0.72, metalness: 0.03 }),
    brick: makeMat(textures.brick, { roughness: 0.86, metalness: 0.03 }),
    glass: makeMat(textures.glass, { transparent: true, opacity: 0.54, roughness: 0.08, metalness: 0.16, envMapIntensity: 1.45 }),
    lantern: makeMat(textures.lantern, { emissive: 0xfde047, emissiveIntensity: 1.15, roughness: 0.25, metalness: 0.12, envMapIntensity: 1.1 }),
    plaster: makeMat(textures.plaster, { roughness: 0.82, metalness: 0.02 }),
    wood_panel: makeMat(textures.wood_panel, { roughness: 0.58, metalness: 0.04, envMapIntensity: 0.95 }),
    stairs: makeMat(textures.stairs, { roughness: 0.78, metalness: 0.06 }),
    beige: makeMat(textures.beige, { roughness: 0.80, metalness: 0.02 }),
    leaves: makeMat(textures.leaves, { roughness: 0.92, metalness: 0.0, envMapIntensity: 0.6 }),
    dark_oak: makeMat(textures.dark_oak, { roughness: 0.62, metalness: 0.04, envMapIntensity: 0.9 }),
    marble: makeMat(textures.marble, { roughness: 0.18, metalness: 0.06, envMapIntensity: 1.15 }),
    slate_tile: makeMat(textures.slate_tile, { roughness: 0.42, metalness: 0.14, envMapIntensity: 1.05 }),
    carpet_teal: makeMat(textures.carpet_teal, { roughness: 0.96, metalness: 0.0, envMapIntensity: 0.5 }),
    carpet_cream: makeMat(textures.carpet_cream, { roughness: 0.96, metalness: 0.0, envMapIntensity: 0.5 }),
    bookshelf: makeMat(textures.bookshelf, { roughness: 0.72, metalness: 0.03 }),
    concrete_gray: makeMat(textures.concrete_gray, { roughness: 0.90, metalness: 0.04, envMapIntensity: 0.75 }),
    terracotta: makeMat(textures.terracotta, { roughness: 0.78, metalness: 0.02 }),
    gold_block: makeMat(textures.gold_block, { roughness: 0.22, metalness: 0.88, envMapIntensity: 1.4 }),
    copper_block: makeMat(textures.copper_block, { roughness: 0.30, metalness: 0.82, envMapIntensity: 1.3 }),
    moss_stone: makeMat(textures.moss_stone, { roughness: 0.90, metalness: 0.02 }),
    sand: makeMat(textures.sand, { roughness: 0.95, metalness: 0.0, envMapIntensity: 0.6 }),
    door_block: makeMat(textures.door_block, { roughness: 0.72, metalness: 0.06 }),
    ore_iron: makeMat(textures.ore_iron, { roughness: 0.72, metalness: 0.35 }),
    ore_lithium: makeMat(textures.ore_lithium, { emissive: 0x0284c7, emissiveIntensity: 0.38, roughness: 0.55, metalness: 0.25 }),
    ore_gold: makeMat(textures.ore_gold, { emissive: 0xca8a04, emissiveIntensity: 0.38, roughness: 0.42, metalness: 0.65 }),
    exposed_concrete: makeMat(textures.exposed_concrete, { roughness: 0.90, metalness: 0.02, envMapIntensity: 0.7 }),
    polished_concrete: makeMat(textures.polished_concrete, { roughness: 0.40, metalness: 0.04, envMapIntensity: 0.95 }),
    aluminum_panel: makeMat(textures.aluminum_panel, { roughness: 0.40, envMapIntensity: 1.1 }),
    wall_slate_blue: makeMat(textures.wall_slate_blue, { roughness: 0.84, metalness: 0.0 }),
    wall_teal: makeMat(textures.wall_teal, { roughness: 0.84, metalness: 0.0 }),
    tile_white: makeMat(textures.tile_white, { roughness: 0.40, metalness: 0.02, envMapIntensity: 1.0 }),
    tile_gray: makeMat(textures.tile_gray, { roughness: 0.40, metalness: 0.02, envMapIntensity: 1.0 }),
    tile_black: makeMat(textures.tile_black, { roughness: 0.40, metalness: 0.02, envMapIntensity: 1.0 }),
    terrazzo: makeMat(textures.terrazzo, { roughness: 0.40, metalness: 0.02, envMapIntensity: 1.0 }),
    lab_epoxy: makeMat(textures.lab_epoxy, { roughness: 0.42, metalness: 0.02, envMapIntensity: 0.95 }),
    oak_floor: makeMat(textures.oak_floor, { roughness: 0.64, metalness: 0.03, envMapIntensity: 0.9 }),
    frosted_glass: makeMat(textures.frosted_glass, { transparent: true, opacity: 0.82, roughness: 0.60, metalness: 0.04, envMapIntensity: 0.8 }),
    steel_grating: makeMat(textures.steel_grating, { roughness: 0.45, envMapIntensity: 1.0 }),
    led_panel: makeMat(textures.led_panel, { emissive: 0xf2f5f7, emissiveIntensity: 0.95, roughness: 0.60, metalness: 0.02 }),
    acoustic_ceiling: makeMat(textures.acoustic_ceiling, { roughness: 0.95, metalness: 0.0, envMapIntensity: 0.5 }),
    asphalt: makeMat(textures.asphalt, { roughness: 0.94, metalness: 0.0, envMapIntensity: 0.5 }),
    road_line_h: makeMat(textures.road_line_h, { roughness: 0.90, metalness: 0.0, envMapIntensity: 0.5 }),
    road_line_v: makeMat(textures.road_line_v, { roughness: 0.90, metalness: 0.0, envMapIntensity: 0.5 })
  };
  // Translucent and cutout blocks: frosted glass blends without writing depth, grating uses an alpha cutout.
  blockMaterials.frosted_glass.depthWrite = false;
  blockMaterials.steel_grating.transparent = false;
  blockMaterials.steel_grating.alphaTest = 0.5;
  blockMaterials.steel_grating.side = THREE.DoubleSide;
  // Only the diffuser glows; the aluminum frame stays dark.
  blockMaterials.led_panel.emissiveMap = textures.led_panel.tex;

  // Connected-glass 4x4 high-res architectural glazing atlas (masks 0..15 for top/right/bottom/left mullions)
  const glassConnectedMat = (() => {
    const tile = 64;
    const cv = document.createElement("canvas");
    cv.width = tile * 4;
    cv.height = tile * 4;
    const ctx = cv.getContext("2d");
    for (let mask = 0; mask < 16; mask++) {
      const col = mask & 3;
      const row = mask >> 2;
      const ox = col * tile;
      const oy = row * tile;
      const g = ctx.createLinearGradient(ox, oy, ox + tile, oy + tile);
      g.addColorStop(0, "rgba(204, 238, 255, 0.44)");
      g.addColorStop(0.5, "rgba(180, 224, 248, 0.28)");
      g.addColorStop(1, "rgba(224, 244, 255, 0.42)");
      ctx.fillStyle = g;
      ctx.fillRect(ox, oy, tile, tile);
      ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
      ctx.beginPath();
      ctx.moveTo(ox + 8, oy + 8);
      ctx.lineTo(ox + 26, oy + 8);
      ctx.lineTo(ox + 8, oy + 26);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#334155";
      if (mask & 1) ctx.fillRect(ox, oy, tile, 5);           // top
      if (mask & 2) ctx.fillRect(ox + tile - 5, oy, 5, tile); // right
      if (mask & 4) ctx.fillRect(ox, oy + tile - 5, tile, 5); // bottom
      if (mask & 8) ctx.fillRect(ox, oy, 5, tile);           // left
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      opacity: 0.46,
      roughness: 0.15,
      metalness: 0.20,
      envMapIntensity: 0.90,
      depthWrite: false
    });
  })();

  const previewTexById = {
    hand: (() => {
      const cv = document.createElement("canvas");
      cv.width = 16;
      cv.height = 16;
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#f2c9a8";
      ctx.fillRect(5, 6, 6, 7);
      ctx.fillRect(4, 3, 2, 5);
      ctx.fillRect(6, 2, 2, 5);
      ctx.fillRect(8, 2, 2, 5);
      ctx.fillRect(10, 3, 2, 5);
      ctx.fillRect(3, 8, 2, 4);
      ctx.fillStyle = "#d9a079";
      ctx.fillRect(5, 11, 6, 2);
      return cv;
    })(),
    pebble: (() => {
      const cv = document.createElement("canvas");
      cv.width = 16;
      cv.height = 16;
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#64748b";
      ctx.fillRect(4, 5, 8, 6);
      ctx.fillRect(5, 4, 6, 8);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(5, 5, 4, 3);
      ctx.fillStyle = "#475569";
      ctx.fillRect(7, 9, 4, 2);
      return cv;
    })(),
    gun: (() => {
      const cv = document.createElement("canvas");
      cv.width = 16;
      cv.height = 16;
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(2, 5, 11, 3);
      ctx.fillRect(11, 6, 3, 2);
      ctx.fillRect(3, 8, 3, 5);
      ctx.fillStyle = "#475569";
      ctx.fillRect(3, 5, 9, 1);
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(13, 6, 1, 1);
      return cv;
    })(),
    grass: textures.grassSide.cv,
    dirt: textures.dirt.cv,
    stone: textures.stone.cv,
    planks: textures.planks.cv,
    brick: textures.brick.cv,
    glass: textures.glass.cv,
    lantern: textures.lantern.cv,
    plaster: textures.plaster.cv,
    wood_panel: textures.wood_panel.cv,
    stairs: textures.stairs.cv,
    beige: textures.beige.cv,
    wood: textures.woodSide.cv,
    leaves: textures.leaves.cv,
    dark_oak: textures.dark_oak.cv,
    marble: textures.marble.cv,
    slate_tile: textures.slate_tile.cv,
    carpet_teal: textures.carpet_teal.cv,
    carpet_cream: textures.carpet_cream.cv,
    bookshelf: textures.bookshelf.cv,
    concrete_gray: textures.concrete_gray.cv,
    terracotta: textures.terracotta.cv,
    gold_block: textures.gold_block.cv,
    copper_block: textures.copper_block.cv,
    moss_stone: textures.moss_stone.cv,
    sand: textures.sand.cv,
    door_block: textures.door_block.cv,
    ore_iron: textures.ore_iron.cv,
    ore_lithium: textures.ore_lithium.cv,
    ore_gold: textures.ore_gold.cv
  };
  [
    "exposed_concrete", "polished_concrete", "aluminum_panel", "wall_slate_blue", "wall_teal",
    "tile_white", "tile_gray", "tile_black", "terrazzo", "lab_epoxy", "oak_floor",
    "frosted_glass", "steel_grating", "led_panel", "acoustic_ceiling",
    "asphalt", "road_line_h", "road_line_v"
  ].forEach((id) => {
    previewTexById[id] = textures[id].cv;
  });

  // True 2-step L-shaped 3D Stair Geometry ascending toward -X (matching West stairwell)
  function createStairGeo() {
    const bottom = new THREE.BoxGeometry(1, 0.5, 1);
    bottom.translate(0, -0.25, 0);
    const upper = new THREE.BoxGeometry(0.5, 0.5, 1);
    upper.translate(-0.25, 0.25, 0);
    const g1 = bottom.toNonIndexed();
    const g2 = upper.toNonIndexed();
    const pos1 = g1.attributes.position.array;
    const pos2 = g2.attributes.position.array;
    const norm1 = g1.attributes.normal.array;
    const norm2 = g2.attributes.normal.array;
    const uv1 = g1.attributes.uv.array;
    const uv2 = g2.attributes.uv.array;

    const merged = new THREE.BufferGeometry();
    const pos = new Float32Array(pos1.length + pos2.length);
    pos.set(pos1, 0);
    pos.set(pos2, pos1.length);
    const norm = new Float32Array(norm1.length + norm2.length);
    norm.set(norm1, 0);
    norm.set(norm2, norm1.length);
    const uv = new Float32Array(uv1.length + uv2.length);
    uv.set(uv1, 0);
    uv.set(uv2, uv1.length);

    merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
    merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    bottom.dispose();
    upper.dispose();
    g1.dispose();
    g2.dispose();
    return merged;
  }

  // Three.js Renderer, Scene & PBR Lighting
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  let currentAppliedDpr = 0;
  let onlinePlayerCount = 1;
  function updateAdaptiveQuality(forceResize) {
    const baseCap = gfxQuality === "low" ? 1.5 : 1.75;
    const dprCap = onlinePlayerCount <= 10 ? baseCap : onlinePlayerCount <= 20 ? Math.min(baseCap, 1.35) : 1.15;
    const targetDpr = Math.min(window.devicePixelRatio || 1, dprCap);
    if (targetDpr !== currentAppliedDpr || forceResize) {
      currentAppliedDpr = targetDpr;
      renderer.setPixelRatio(targetDpr);
      renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
  }
  updateAdaptiveQuality(true);
  if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
  if (THREE.ACESFilmicToneMapping) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.80;
  }

  const scene = new THREE.Scene();
  const DAY_SKY = new THREE.Color(0x7cb9f8);
  const SUNSET_SKY = new THREE.Color(0xd97a54);
  const DAWN_SKY = new THREE.Color(0xd88c7a);
  const NIGHT_SKY = new THREE.Color(0x0b1626);
  const _skyCol = new THREE.Color();
  const _sunCol = new THREE.Color();
  const _cloudCol = new THREE.Color();
  const _daySunCol = new THREE.Color(0xfff5db);
  const _sunsetSunCol = new THREE.Color(0xff9e64);
  const _dawnSunCol = new THREE.Color(0xffbe8c);
  const _nightMoonCol = new THREE.Color(0x93c5fd);
  const _dayCloudCol = new THREE.Color(0xffffff);
  const _sunsetCloudCol = new THREE.Color(0xf5b8a0);
  const _dawnCloudCol = new THREE.Color(0xf3c2bc);
  const _nightCloudCol = new THREE.Color(0x64748b);
  scene.background = DAY_SKY.clone();
  scene.fog = new THREE.Fog(DAY_SKY.clone(), 34, 86);

  function buildPbrEnvTextures() {
    if (typeof THREE.PMREMGenerator !== "function") return { day: null, night: null };
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      if (pmrem.compileEquirectangularShader) pmrem.compileEquirectangularShader();

      const makeEnv = (topCol, midCol, botCol, sunCol) => {
        const cv = document.createElement("canvas");
        cv.width = 64;
        cv.height = 32;
        const ctx = cv.getContext("2d");
        const grad = ctx.createLinearGradient(0, 0, 0, cv.height);
        grad.addColorStop(0.0, topCol);
        grad.addColorStop(0.5, midCol);
        grad.addColorStop(0.55, "#475569");
        grad.addColorStop(1.0, botCol);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, cv.width, cv.height);

        const skyTex = new THREE.CanvasTexture(cv);
        if (THREE.sRGBEncoding) skyTex.encoding = THREE.sRGBEncoding;

        const envScene = new THREE.Scene();
        const domeGeo = new THREE.SphereGeometry(12, 24, 14);
        const domeMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide });
        const dome = new THREE.Mesh(domeGeo, domeMat);
        envScene.add(dome);

        const sunGeo = new THREE.SphereGeometry(1.6, 12, 8);
        const sunMat = new THREE.MeshBasicMaterial({ color: sunCol });
        const sunDisc = new THREE.Mesh(sunGeo, sunMat);
        sunDisc.position.set(7.5, 6.8, 5.5);
        envScene.add(sunDisc);

        const rt = pmrem.fromScene(envScene, 0.04);
        domeGeo.dispose();
        domeMat.dispose();
        skyTex.dispose();
        sunGeo.dispose();
        sunMat.dispose();
        return rt.texture;
      };

      const day = makeEnv("#60a5fa", "#cbd5e1", "#334155", 0xfff3d6);
      const night = makeEnv("#0b1626", "#1e3a5f", "#0f172a", 0xbae6fd);
      pmrem.dispose();
      return { day, night };
    } catch (_) {
      return { day: null, night: null };
    }
  }

  const pbrEnvs = buildPbrEnvTextures();
  scene.userData.__pbrEnvBackup = pbrEnvs.day;
  scene.environment = gfxQuality === "low" ? null : pbrEnvs.day;

  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 150);
  camera.rotation.order = "YXZ";
  scene.add(camera);

  const hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x334155, 0.48);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5db, 0.62);
  sunLight.position.set(22, 36, 20);
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 110;
  sunLight.shadow.camera.left = -28;
  sunLight.shadow.camera.right = 28;
  sunLight.shadow.camera.top = 28;
  sunLight.shadow.camera.bottom = -28;
  sunLight.shadow.bias = -0.0008;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const pooledLanternLights = [];
  for (let i = 0; i < 4; i++) {
    const pt = new THREE.PointLight(0xfde68a, 0, 14, 1.5);
    pt.position.set(0, -100, 0);
    scene.add(pt);
    pooledLanternLights.push(pt);
  }

  // Tileable Realistic Soft Cloud Texture Dome Plane (1 lightweight scrolling quad)
  const cloudTex = (function createRealisticCloudTexture() {
    const size = 256;
    const cv = document.createElement("canvas");
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext("2d");

    function prng(s) {
      const v = Math.sin(s * 127.1 + 311.7) * 43758.5453123;
      return v - Math.floor(v);
    }

    function drawTiledPuff(cx, cy, r, rCol, gCol, bCol, alpha) {
      for (let ox = -size; ox <= size; ox += size) {
        for (let oy = -size; oy <= size; oy += size) {
          const px = cx + ox;
          const py = cy + oy;
          if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
          const g = ctx.createRadialGradient(px, py, r * 0.08, px, py, r);
          g.addColorStop(0.0, `rgba(${rCol},${gCol},${bCol},${alpha})`);
          g.addColorStop(0.45, `rgba(${rCol},${gCol},${bCol},${(alpha * 0.62).toFixed(3)})`);
          g.addColorStop(1.0, `rgba(${rCol},${gCol},${bCol},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 14 soft cloud banks with cool shaded underside + warm bright sunlit crests
    for (let c = 0; c < 14; c++) {
      const bx = prng(c * 3.1 + 1) * size;
      const by = prng(c * 5.7 + 2) * size;
      const puffs = 8;
      for (let k = 0; k < puffs; k++) {
        const ang = prng(c * 17 + k * 2.3) * Math.PI * 2;
        const dist = prng(c * 19 + k * 3.7) * 26;
        const rad = 16 + prng(c * 23 + k * 4.1) * 22;
        const px = bx + Math.cos(ang) * dist;
        const py = by + Math.sin(ang) * dist * 0.65;
        // Cool lower cloud volume
        drawTiledPuff(px + 2, py + 4, rad * 1.05, 198, 212, 228, 0.14);
        // Bright realistic cloud puff core
        drawTiledPuff(px, py, rad * 0.86, 255, 255, 255, 0.18);
      }
    }

    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    return t;
  })();

  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide
  });
  const skyCloudMesh = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), cloudMat);
  skyCloudMesh.rotation.x = Math.PI * 0.5;
  skyCloudMesh.position.set(0, 58, 0);
  scene.add(skyCloudMesh);

  function createCelestialFaceSprite(kind, primaryUrl, fallbackUrl) {
    const cv = document.createElement("canvas");
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext("2d");

    function renderFace(img, isUvSheet) {
      ctx.clearRect(0, 0, 256, 256);
      const cx = 128;
      const cy = 128;
      if (kind === "sun") {
        // Golden outer corona & 16 Teletubbies sun rays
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
      } else {
        // Silver-blue luminous moon glow & disc
        const halo = ctx.createRadialGradient(cx, cy, 44, cx, cy, 120);
        halo.addColorStop(0.0, "rgba(226, 232, 240, 0.96)");
        halo.addColorStop(0.55, "rgba(148, 197, 253, 0.45)");
        halo.addColorStop(1.0, "rgba(15, 23, 42, 0.0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, 120, 0, Math.PI * 2);
        ctx.fill();
      }

      const r = 64;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      ctx.fillStyle = kind === "sun" ? "#fef08a" : "#e2e8f0";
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
        ctx.fillStyle = kind === "sun" ? "rgba(254, 215, 102, 0.24)" : "rgba(186, 214, 250, 0.28)";
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      ctx.restore();

      ctx.strokeStyle = kind === "sun" ? "rgba(253, 224, 71, 0.95)" : "rgba(226, 232, 240, 0.85)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    renderFace(null, false);
    const tex = new THREE.CanvasTexture(cv);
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
    loadImg(primaryUrl, false, () => {
      if (fallbackUrl) loadImg(fallbackUrl, true, null);
    });

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      fog: false
    });
    const sp = new THREE.Sprite(mat);
    const sc = kind === "sun" ? 19 : 16;
    sp.scale.set(sc, sc, 1);
    sp.position.set(34, 52, -48);
    scene.add(sp);
    return sp;
  }

  const profSunSprite = createCelestialFaceSprite("sun", "../assets/members_01.webp", "../assets/face_uv_01.jpg");
  const mugeunMoonSprite = createCelestialFaceSprite("moon", "../assets/members_04.webp", "../assets/face_uv_04.jpg");
  mugeunMoonSprite.visible = false;

  const nightStars = (function createNightStars() {
    const count = 180;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const s1 = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
      const s2 = Math.sin(i * 78.233 + 9.7) * 28461.1234;
      const s3 = Math.sin(i * 39.425 + 1.3) * 19573.8412;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const r3 = s3 - Math.floor(s3);
      pos[i * 3] = (r1 - 0.5) * 220;
      pos[i * 3 + 1] = 52 + r3 * 24;
      pos[i * 3 + 2] = (r2 - 0.5) * 220;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.78, sizeAttenuation: true, transparent: true, opacity: 0, fog: false });
    const pts = new THREE.Points(geo, mat);
    pts.visible = false;
    scene.add(pts);
    return pts;
  })();

  function ensureWhiteVertexColors(geo) {
    if (!geo || !geo.attributes || !geo.attributes.position) return geo;
    const count = geo.attributes.position.count;
    const col = new Float32Array(count * 3);
    col.fill(1);
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return geo;
  }

  // Subtle first-person held item in corner
  const boxGeo = ensureWhiteVertexColors(new THREE.BoxGeometry(1, 1, 1));
  const stairGeo = ensureWhiteVertexColors(createStairGeo());
  const heldMesh = new THREE.Mesh(boxGeo, blockMaterials.grass);
  heldMesh.scale.setScalar(0.28);
  heldMesh.position.set(0.42, -0.34, -0.56);
  heldMesh.rotation.set(0.25, -0.55, 0.1);
  camera.add(heldMesh);

  // Do not mark Windows touchscreen PCs as touch-only while using a mouse
  let isTouchDevice =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches &&
    !window.matchMedia("(any-pointer: fine)").matches;

  function isDesktopShadowEnabled() {
    return gfxQuality !== "low" && !isTouchDevice;
  }

  function syncShadowSettings(skipSceneBlobs) {
    const enabled = isDesktopShadowEnabled();
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = enabled;
      if (THREE.PCFSoftShadowMap != null) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.shadowMap.needsUpdate = true;
    }
    sunLight.castShadow = enabled;
    if (skipSceneBlobs) return;
    const hideBlobs = enabled;
    const syncBlobs = (root) => {
      if (!root) return;
      root.traverse((obj) => {
        if (obj && obj.isMesh && obj.userData && obj.userData.isBlobShadow) {
          obj.visible = !hideBlobs;
        }
      });
    };
    if (mainWorldOnlyGroup) syncBlobs(mainWorldOnlyGroup);
    if (Array.isArray(placedProps)) {
      for (let i = 0; i < placedProps.length; i++) syncBlobs(placedProps[i].group);
    }
    if (remotePlayers) {
      remotePlayers.forEach((entry) => { if (entry && entry.grp) syncBlobs(entry.grp); });
    }
  }

  function applyPropShadowFlags(group) {
    if (!group) return;
    const realShadows = isDesktopShadowEnabled();
    group.traverse((obj) => {
      if (!obj || !obj.isMesh) return;
      if (obj.userData && obj.userData.isBlobShadow) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.visible = !realShadows;
        return;
      }
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const isTrans = Boolean(mat && mat.transparent);
      obj.castShadow = !isTrans && !(obj.userData && obj.userData.noCastShadow);
      obj.receiveShadow = true;
    });
  }

  syncShadowSettings(true);

  // 1st-Person Cigarette Rig & Smoke (shown while a cigarette is lit)
  const cigaretteRig = new THREE.Group();
  cigaretteRig.visible = false;
  cigaretteRig.position.set(0.30, -0.25, -0.44);
  cigaretteRig.rotation.set(0.32, 0.35, -0.18);
  camera.add(cigaretteRig);

  const emberMat = new THREE.MeshLambertMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.55
  });
  const vapeLedMat = new THREE.MeshLambertMaterial({
    color: 0x0f766e,
    emissive: 0x2dd4bf,
    emissiveIntensity: 0.55
  });
  const emberTipObj = new THREE.Object3D();

  // Three free smoking styles; the choice is kept on this device only.
  const SMOKE_STYLES = ["classic", "slim", "vape"];
  const SMOKE_STYLE_LABELS = { classic: "클래식", slim: "슬림", vape: "전자담배" };
  const SMOKE_STYLE_STORAGE_KEY = "yhih_smoke_style_v1";
  function loadSmokeStyle() {
    try {
      const saved = localStorage.getItem(SMOKE_STYLE_STORAGE_KEY);
      if (SMOKE_STYLES.includes(saved)) return saved;
    } catch (_) {}
    return "classic";
  }
  let activeSmokeStyle = loadSmokeStyle();

  const cigaretteParts = (function buildCigaretteRig() {
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xf1c7b0 });
    const finger1 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.11), skinMat);
    finger1.position.set(-0.018, -0.008, 0.055);
    const finger2 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.11), skinMat);
    finger2.position.set(0.018, -0.008, 0.055);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.10), skinMat);
    palm.position.set(0.025, -0.045, 0.105);

    const filterMat = new THREE.MeshLambertMaterial({ color: 0xd97736 });
    const paperMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const ashMat = new THREE.MeshLambertMaterial({ color: 0x64748b });

    const cigGroup = new THREE.Group();
    cigGroup.rotation.x = Math.PI * 0.5; // align cylinder length along Z toward camera/ember

    const filter = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.052, 8), filterMat);
    filter.position.set(0, 0.015, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.12, 8), paperMat);
    barrel.position.set(0, -0.071, 0);
    const ash = new THREE.Mesh(new THREE.CylinderGeometry(0.0088, 0.009, 0.014, 8), ashMat);
    ash.position.set(0, -0.138, 0);
    const ember = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0088, 0.012, 8), emberMat);
    ember.position.set(0, -0.151, 0);
    emberTipObj.position.set(0, -0.16, 0);

    // Slim: a cool teal band where the filter meets the paper
    const slimRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0096, 0.0096, 0.006, 8),
      new THREE.MeshLambertMaterial({ color: 0x0f766e })
    );
    slimRing.position.set(0, -0.008, 0);
    slimRing.visible = false;

    // Vape: dark slate pod with a glowing teal LED tip; it never burns down
    const vapePod = new THREE.Group();
    const podBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0115, 0.0115, 0.15, 10),
      new THREE.MeshLambertMaterial({ color: 0x334155 })
    );
    podBody.position.set(0, -0.06, 0);
    const podMouth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0065, 0.009, 0.028, 10),
      new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    podMouth.position.set(0, 0.029, 0);
    const podLed = new THREE.Mesh(new THREE.CylinderGeometry(0.0108, 0.0108, 0.01, 10), vapeLedMat);
    podLed.position.set(0, -0.14, 0);
    vapePod.add(podBody, podMouth, podLed);
    vapePod.visible = false;

    cigGroup.add(filter, barrel, ash, ember, slimRing, vapePod, emberTipObj);

    cigaretteRig.add(palm, finger1, finger2, cigGroup);
    return { cigGroup, filter, barrel, ash, ember, slimRing, vapePod };
  })();

  // Shortens the paper barrel as it burns; the filter end stays fixed and the ember follows.
  // A vape pod keeps its full length.
  const CIGARETTE_BARREL_LEN = 0.12;
  function setCigaretteLength(burn) {
    const shownBurn = activeSmokeStyle === "vape" ? 0 : burn;
    const remain = 1 - 0.85 * Math.max(0, Math.min(1, shownBurn));
    const shift = CIGARETTE_BARREL_LEN * (1 - remain);
    cigaretteParts.barrel.scale.y = remain;
    cigaretteParts.barrel.position.y = -0.011 - CIGARETTE_BARREL_LEN * 0.5 * remain;
    cigaretteParts.ash.position.y = -0.138 + shift;
    cigaretteParts.ember.position.y = -0.151 + shift;
    emberTipObj.position.y = -0.16 + shift;
  }

  const fxSystem =
    window.YHIHCore && typeof window.YHIHCore.createFxSystem === "function"
      ? window.YHIHCore.createFxSystem(scene, null, { maxParticles: isTouchDevice ? 48 : 96 })
      : { spawnSmokePuff() {}, spawnBoostSpark() {}, update() {}, getActiveCount() { return 0; }, dispose() {} };

  // Smoking is free: the session only tracks one lit cigarette and is never saved.
  const SMOKE_BURN_SEC = 180;
  const SMOKE_BURN_PER_PUFF = 0.07;
  const smokeSession = { lit: false, burn: 0 };

  const tempEmberPos = new THREE.Vector3();
  const tempLookDir = new THREE.Vector3();
  const smokeAnim = {
    idleClock: 0,
    puffPhase: -1,
    exhaledCount: 0,
    wispAccum: 0,
    ringAttempted: false,
    ringPending: false
  };

  // Smoke ring timing: one extra press per puff during the inhale (t < 1.10 s) is an attempt,
  // and it lands while the ember glows brightest.
  const SMOKE_RING_SWEET_START = 0.60;
  const SMOKE_RING_SWEET_END = 1.05;
  const SMOKE_RING_WINDOW_END = 1.10;
  const SMOKE_RING_PUFFS = 10;
  // Lighting up next to a smoker borrows their ember.
  const SHARE_LIGHT_RANGE = 2.0;

  function applySmokeStyleToRig() {
    const isVape = activeSmokeStyle === "vape";
    const isSlim = activeSmokeStyle === "slim";
    cigaretteParts.filter.visible = !isVape;
    cigaretteParts.barrel.visible = !isVape;
    cigaretteParts.ash.visible = !isVape;
    cigaretteParts.ember.visible = !isVape;
    cigaretteParts.slimRing.visible = isSlim;
    cigaretteParts.vapePod.visible = isVape;
    const girth = isSlim ? 0.7 : 1;
    cigaretteParts.cigGroup.scale.set(girth, 1, girth);
    setCigaretteLength(smokeSession.burn);
  }
  applySmokeStyleToRig();

  function cycleSmokeStyle() {
    const idx = SMOKE_STYLES.indexOf(activeSmokeStyle);
    activeSmokeStyle = SMOKE_STYLES[(idx + 1) % SMOKE_STYLES.length];
    try {
      localStorage.setItem(SMOKE_STYLE_STORAGE_KEY, activeSmokeStyle);
    } catch (_) {}
    applySmokeStyleToRig();
    playVoxelSfx("place");
    showToast(`스타일 변경: ${SMOKE_STYLE_LABELS[activeSmokeStyle]} (무료)`);
    lastPropActionSig = "";
    renderPropActionBar();
    sendMove(true);
  }

  function getSmokeTint(worldPos) {
    const inPav =
      !isPersonalWorld() &&
      worldPos &&
      worldPos.x >= -30 &&
      worldPos.x <= -17 &&
      worldPos.z >= 6 &&
      worldPos.z <= 17 &&
      worldPos.y <= 9;
    const isTwilight = lastTimePhaseLabel === "SUNSET" || lastTimePhaseLabel === "DAWN";
    if (inPav) {
      if (isNight) return 0xffe7b8;      // warm pavilion pendant lamp glow
      if (isTwilight) return 0xffd8be;   // warm dusk blend under roof
      return 0xf3f1ec;                   // shaded daytime warm white
    }
    if (isNight) return 0xb8cde0;        // cool moonlit night smoke
    if (isTwilight) return 0xf8d7c0;     // golden twilight tint
    return 0xf1f5f9;                     // crisp daylight smoke
  }

  // A ring of small puffs around `origin`, perpendicular to `dir`, drifting forward and widening.
  const ringRight = new THREE.Vector3();
  const ringUp = new THREE.Vector3();
  const ringPuffPos = new THREE.Vector3();
  const ringWorldUp = new THREE.Vector3(0, 1, 0);
  const ringLook = { sway: 0, opacityPower: 1.6, endScaleAdd: 0.08, color: 0xf1f5f9 };
  function spawnSmokeRing(origin, dir) {
    ringRight.crossVectors(dir, ringWorldUp);
    if (ringRight.lengthSq() < 1e-4) ringRight.set(1, 0, 0);
    ringRight.normalize();
    ringUp.crossVectors(ringRight, dir).normalize();
    ringLook.color = getSmokeTint(origin);
    for (let i = 0; i < SMOKE_RING_PUFFS; i++) {
      const a = (i / SMOKE_RING_PUFFS) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const rx = ringRight.x * c + ringUp.x * s;
      const ry = ringRight.y * c + ringUp.y * s;
      const rz = ringRight.z * c + ringUp.z * s;
      ringPuffPos.set(origin.x + rx * 0.11, origin.y + ry * 0.11, origin.z + rz * 0.11);
      fxSystem.spawnSmokePuff(
        ringPuffPos,
        dir.x * 0.85 + rx * 0.22,
        dir.y * 0.85 + ry * 0.22 + 0.05,
        dir.z * 0.85 + rz * 0.22,
        0.07,
        2.3,
        0.5,
        ringLook
      );
    }
  }

  const remoteRingDir = new THREE.Vector3();
  const remoteRingOrigin = new THREE.Vector3();
  function spawnRemoteSmokeRing(entry) {
    const yaw = entry.targetYaw || 0;
    remoteRingDir.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    remoteRingOrigin.copy(entry.grp.position).addScaledVector(remoteRingDir, 0.45);
    remoteRingOrigin.y += 1.55;
    spawnSmokeRing(remoteRingOrigin, remoteRingDir);
  }

  // Exhale origin and direction, from the camera in first person or the avatar's mouth otherwise.
  function setExhaleOrigin(isFirstPerson) {
    if (isFirstPerson) {
      camera.getWorldDirection(tempLookDir);
      tempEmberPos.copy(camera.position);
    } else {
      tempLookDir.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
      tempEmberPos.set(player.x, player.y + player.eyeHeight, player.z);
    }
    tempEmberPos.addScaledVector(tempLookDir, 0.34);
    tempEmberPos.y -= 0.06;
  }

  // Returns true when the press landed in the sweet spot and a ring will follow the exhale.
  function tryStartSmokeRing() {
    const t = smokeAnim.puffPhase;
    if (!smokeSession.lit || t < 0 || t > SMOKE_RING_WINDOW_END || smokeAnim.ringAttempted) return false;
    smokeAnim.ringAttempted = true;
    if (t < SMOKE_RING_SWEET_START || t > SMOKE_RING_SWEET_END) return false;
    smokeAnim.ringPending = true;
    playVoxelSfx("smoke_ring");
    showToast("연기 고리 준비!");
    return true;
  }

  // Nearest remote smoker within SHARE_LIGHT_RANGE metres (3D), or null.
  function findShareLightPartner() {
    let best = null;
    let bestDist = SHARE_LIGHT_RANGE;
    remotePlayers.forEach((entry, cid) => {
      if (!entry || !entry.data || !entry.data.smoking || !entry.grp) return;
      const pos = entry.grp.position;
      const d = Math.hypot(pos.x - player.x, pos.y - player.y, pos.z - player.z);
      if (d <= bestDist) {
        bestDist = d;
        best = { cid, entry, name: entry.data.name || "Guest" };
      }
    });
    return best;
  }

  // A small spark and wisp halfway between this player and another avatar, at hand height.
  function spawnShareLightSpark(otherPos) {
    const mid = new THREE.Vector3(
      (otherPos.x + player.x) * 0.5,
      (otherPos.y + player.y) * 0.5 + 1.35,
      (otherPos.z + player.z) * 0.5
    );
    fxSystem.spawnBoostSpark(mid, 0xfbbf24);
    spawnSmokePuff(mid, 0, 0.28, 0, 0.07, 1.3, 0.32);
  }

  function shareLightWith(partner) {
    showToast(`${partner.name}님에게 불을 빌렸습니다.`);
    spawnShareLightSpark(partner.entry.grp.position);
    if (multiplayerConnected) {
      postAction({ action: "smoke_fx", kind: "share_light", targetCid: partner.cid });
    }
  }

  const smokeLook = { sway: 0.08, opacityPower: 1.35, endScaleAdd: 0, color: 0xf1f5f9 };
  function spawnSmokePuff(worldPos, vx, vy, vz, startScale, maxLife, startOpacity) {
    // Puffs grow to 3.4x their start scale plus 0.35; the FX default is 2.4x.
    smokeLook.endScaleAdd = startScale + 0.35;
    smokeLook.color = getSmokeTint(worldPos);
    fxSystem.spawnSmokePuff(worldPos, vx, vy, vz, startScale, maxLife || 2.1, startOpacity || 0.45, smokeLook);
  }

  const REMOTE_SMOKE_CULL_SQ = 16 * 16;
  function isRemoteSmokeNear(pos) {
    const dx = pos.x - player.x;
    const dy = pos.y - player.y;
    const dz = pos.z - player.z;
    return dx * dx + dy * dy + dz * dz <= REMOTE_SMOKE_CULL_SQ;
  }

  // Inside the 311 main block or west stairwell, below the rooftop surface (y = 15).
  // Bounds follow the wall blocks placed by build311Building().
  function isInside311Building(x, y, z) {
    if (isPersonalWorld() || y >= 14.9) return false;
    const inMainBlock = x >= -18 && x < 18 && z >= -13 && z < 14;
    const inWestStairwell = x >= -26 && x < -18 && z >= -5 && z < 6;
    return inMainBlock || inWestStairwell;
  }

  function shouldShowHeldMesh() {
    const curSlot = HOTBAR_BLOCKS[activeSlotIdx];
    return cameraViewMode === 0 && !smokeSession.lit && Boolean(curSlot && !curSlot.isHand);
  }

  function resetSmokingPose() {
    cigaretteRig.visible = false;
    heldMesh.visible = shouldShowHeldMesh();
    smokeAnim.puffPhase = -1;
    smokeAnim.exhaledCount = 0;
    smokeAnim.ringAttempted = false;
    smokeAnim.ringPending = false;
    emberMat.emissiveIntensity = 0.55;
    vapeLedMat.emissiveIntensity = 0.55;
  }

  function lightCigarette() {
    const partner = findShareLightPartner();
    smokeSession.lit = true;
    smokeSession.burn = 0;
    smokeAnim.idleClock = 0;
    smokeAnim.wispAccum = 0;
    setCigaretteLength(0);
    renderPropActionBar();
    sendMove(true);
    if (partner) shareLightWith(partner);
  }

  function extinguishCigarette(toastText, opts) {
    if (!smokeSession.lit) return;
    const recordAshtray = Boolean(
      opts &&
      opts.recordAshtray &&
      !isPersonalWorld() &&
      activeSmokeStyle !== "vape" &&
      smokeSession.burn >= 0.5
    );
    smokeSession.lit = false;
    smokeSession.burn = 0;
    setCigaretteLength(0);
    resetSmokingPose();
    renderPropActionBar();
    sendMove(true);
    if (recordAshtray && multiplayerConnected) {
      const reqWorldId = currentWorldId;
      postAction({ action: "smoke_end" }).then(async (res) => {
        if (!res || !res.ok || currentWorldId !== reqWorldId) return;
        const body = await res.json().catch(() => null);
        if (body && body.ashtray && typeof applyAshtrayState === "function") {
          applyAshtrayState(body.ashtray);
        }
      });
    }
    if (toastText) showToast(toastText);
  }

  // Lights a cigarette when none is lit, then takes a puff. Every smoking input goes through here;
  // a press during a running puff is the smoke ring attempt instead.
  function triggerSmokePuff() {
    if (smokeAnim.puffPhase >= 0) {
      tryStartSmokeRing();
      return;
    }
    if (isInside311Building(player.x, player.y, player.z)) {
      showToast("311동 안은 금연입니다. 건물 서쪽 흡연장을 이용해 주세요.");
      return;
    }
    if (!smokeSession.lit) lightCigarette();
    smokeSession.burn = Math.min(1, smokeSession.burn + SMOKE_BURN_PER_PUFF);
    smokeAnim.puffPhase = 0;
    smokeAnim.exhaledCount = 0;
    smokeAnim.ringAttempted = false;
    smokeAnim.ringPending = false;
    playVoxelSfx("puff");
    if (multiplayerConnected) {
      postAction({ action: "smoke_puff" });
    }
  }

  function updateSmokingAnimation(dt) {
    if (!smokeSession.lit) {
      if (cigaretteRig.visible) resetSmokingPose();
      return;
    }
    if (!isPlaying) {
      cigaretteRig.visible = false;
      return;
    }
    if (isInside311Building(player.x, player.y, player.z)) {
      extinguishCigarette("건물 안으로 들어와 담배를 껐습니다.");
      return;
    }
    smokeSession.burn = Math.min(1, smokeSession.burn + dt / SMOKE_BURN_SEC);
    // Let a running puff finish its exhale before the cigarette goes out
    if (smokeSession.burn >= 1 && smokeAnim.puffPhase < 0) {
      extinguishCigarette("담배를 다 피웠습니다.", { recordAshtray: true });
      return;
    }
    setCigaretteLength(smokeSession.burn);

    const isFirstPerson = cameraViewMode === 0;
    const avatar = isFirstPerson ? null : localPlayerAvatar;
    heldMesh.visible = false;
    cigaretteRig.visible = isFirstPerson;
    smokeAnim.idleClock += dt;
    smokeAnim.wispAccum += dt;

    // Pose interpolation: rest vs inhale at mouth (applied before reading ember tip world position)
    let raiseAmt = 0;
    let flare = 0;
    if (smokeAnim.puffPhase >= 0) {
      smokeAnim.puffPhase += dt;
      const t = smokeAnim.puffPhase;
      if (t < 0.55) {
        raiseAmt = Math.sin((t / 0.55) * Math.PI * 0.5);
      } else if (t < 1.10) {
        raiseAmt = 1;
        flare = Math.sin(((t - 0.55) / 0.55) * Math.PI);
      } else if (t < 1.60) {
        raiseAmt = 1 - Math.sin(((t - 1.10) / 0.50) * Math.PI * 0.5);
      } else {
        raiseAmt = 0;
      }

      // Exhale billowing smoke clouds forward & upward between t = 1.35s .. 2.25s
      if (t >= 1.35 && t <= 2.25) {
        // A landed ring replaces the billowing exhale for this puff.
        if (smokeAnim.ringPending) {
          smokeAnim.ringPending = false;
          smokeAnim.exhaledCount = 10;
          setExhaleOrigin(isFirstPerson);
          spawnSmokeRing(tempEmberPos, tempLookDir);
          if (multiplayerConnected) postAction({ action: "smoke_fx", kind: "ring" });
        }
        const expected = Math.floor(((t - 1.35) / 0.90) * 10);
        while (smokeAnim.exhaledCount < expected && smokeAnim.exhaledCount < 10) {
          smokeAnim.exhaledCount++;
          setExhaleOrigin(isFirstPerson);
          spawnSmokePuff(
            tempEmberPos,
            tempLookDir.x * (0.72 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.14,
            0.34 + Math.random() * 0.18 + tempLookDir.y * 0.35,
            tempLookDir.z * (0.72 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.14,
            0.16 + Math.random() * 0.06,
            2.45,
            0.52
          );
        }
      }

      if (t >= 2.35) {
        smokeAnim.puffPhase = -1;
      }
    }

    if (avatar) {
      avatar.armR.rotation.x = 0.62 + (1.65 - 0.62) * raiseAmt;
      avatar.armR.rotation.z = -0.34 * raiseAmt;
      if (avatar.cigEmberMat) avatar.cigEmberMat.emissiveIntensity = 0.75 + flare * 2.1;
    }

    const idleSwayX = Math.sin(smokeAnim.idleClock * 1.4) * 0.012;
    const idleSwayY = Math.cos(smokeAnim.idleClock * 1.1) * 0.010;
    cigaretteRig.position.set(
      0.30 + (0.04 - 0.30) * raiseAmt + idleSwayX * (1 - raiseAmt),
      -0.25 + (-0.10 - -0.25) * raiseAmt + idleSwayY * (1 - raiseAmt),
      -0.44 + (-0.24 - -0.44) * raiseAmt
    );
    cigaretteRig.rotation.set(
      0.32 + (0.08 - 0.32) * raiseAmt,
      0.35 + (0.68 - 0.35) * raiseAmt,
      -0.18 + (-0.06 - -0.18) * raiseAmt
    );
    emberMat.emissiveIntensity = 0.55 + flare * 1.95;
    vapeLedMat.emissiveIntensity = 0.55 + flare * 1.6;

    // Gentle idle ember wisp every ~0.22s from the updated cigarette tip pose
    if (smokeAnim.wispAccum >= 0.22) {
      smokeAnim.wispAccum = 0;
      (avatar && avatar.cigEmberTip ? avatar.cigEmberTip : emberTipObj).getWorldPosition(tempEmberPos);
      spawnSmokePuff(
        tempEmberPos,
        (Math.random() - 0.5) * 0.08,
        0.38 + Math.random() * 0.14,
        (Math.random() - 0.5) * 0.08,
        0.09,
        1.65,
        0.34
      );
    }
  }

  // Wireframe target highlight & hold-to-delete block fade overlay
  const highlightMesh = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
    new THREE.LineBasicMaterial({ color: 0xf8fafc })
  );
  highlightMesh.visible = false;
  scene.add(highlightMesh);

  const breakOverlayMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.012, 1.012, 1.012),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0, depthWrite: false })
  );
  breakOverlayMesh.visible = false;
  scene.add(breakOverlayMesh);

  // =========================================================================
  // Compact 311 공동연구기기동 (2 Stories, 8 Private 12x8x4 Rooms) + Personal Worlds
  // =========================================================================
  const mainWorldOnlyGroup = new THREE.Group();
  mainWorldOnlyGroup.visible = !isPersonalWorld();
  scene.add(mainWorldOnlyGroup);
  const personalWorldOnlyGroup = new THREE.Group();
  personalWorldOnlyGroup.visible = isPersonalWorld();
  scene.add(personalWorldOnlyGroup);

  const ROOM_COLS = [-16, 4];
  const ROOM_Z_WINGS = [-11, 4];
  const FLOOR_YS = [
    { floor: 1, y0: 3 },
    { floor: 2, y0: 9 }
  ];
  const ROOMS_META = [];
  FLOOR_YS.forEach(({ floor, y0 }) => {
    ROOM_Z_WINGS.forEach((z0, wIdx) => {
      ROOM_COLS.forEach((x0, cIdx) => {
        const num = floor * 100 + (wIdx * 2 + cIdx + 1);
        ROOMS_META.push({
          id: String(num),
          label: `ROOM ${num}`,
          floor,
          x0,
          x1: x0 + 11,
          z0,
          z1: z0 + 7,
          y0,
          y1: y0 + 3,
          editX0: x0 - 1,
          editX1: x0 + 12,
          editZ0: z0 - 1,
          editZ1: z0 + 8,
          editY0: y0 - 1,
          editY1: y0 + 4,
          doorZ: wIdx === 0 ? -0.96 : 1.96
        });
      });
    });
  });

  function findRoomEditAt(bx, by, bz) {
    for (let i = 0; i < ROOMS_META.length; i++) {
      const r = ROOMS_META[i];
      if (
        bx >= r.editX0 &&
        bx <= r.editX1 &&
        bz >= r.editZ0 &&
        bz <= r.editZ1 &&
        by >= r.editY0 &&
        by <= r.editY1
      ) {
        return r;
      }
    }
    return null;
  }

  function findRoomForPlayer(px, py, pz) {
    const bx = Math.floor(px);
    const by = Math.floor(py + 0.1);
    const bz = Math.floor(pz);
    for (let i = 0; i < ROOMS_META.length; i++) {
      const r = ROOMS_META[i];
      if (bx >= r.x0 && bx <= r.x1 && bz >= r.z0 && bz <= r.z1 && by >= r.y0 && by <= r.y1) {
        return r;
      }
    }
    return null;
  }

  // Separate buildingMap (for 311 Hall + Stairwell + Elevator) + procedural 256x256 terrain + diffMap
  const buildingMap = new Map(); // key -> blockId or "__AIR__"
  const diffMap = new Map();     // key -> blockId or "__DEL__"
  const diffChunkIndex = new Map(); // "cx,cz" -> { keys: Set<string>, minY: number, maxY: number }

  function setDiffEntry(k, val) {
    diffMap.set(k, val);
    const [dx, dy, dz] = parseKey(k);
    const ck = `${Math.floor(dx / CHUNK_SIZE)},${Math.floor(dz / CHUNK_SIZE)}`;
    let rec = diffChunkIndex.get(ck);
    if (!rec) {
      rec = { keys: new Set(), minY: dy, maxY: dy };
      diffChunkIndex.set(ck, rec);
    } else {
      if (dy < rec.minY) rec.minY = dy;
      if (dy > rec.maxY) rec.maxY = dy;
    }
    rec.keys.add(k);
  }

  function deleteDiffEntry(k) {
    if (!diffMap.delete(k)) return;
    const [dx, dy, dz] = parseKey(k);
    const ck = `${Math.floor(dx / CHUNK_SIZE)},${Math.floor(dz / CHUNK_SIZE)}`;
    const rec = diffChunkIndex.get(ck);
    if (!rec) return;
    rec.keys.delete(k);
    if (rec.keys.size === 0) {
      diffChunkIndex.delete(ck);
      return;
    }
    if (dy === rec.minY || dy === rec.maxY) {
      let mn = Infinity;
      let mx = -Infinity;
      rec.keys.forEach((rk) => {
        const ry = parseKey(rk)[1];
        if (ry < mn) mn = ry;
        if (ry > mx) mx = ry;
      });
      rec.minY = mn;
      rec.maxY = mx;
    }
  }

  function clearDiffEntries() {
    diffMap.clear();
    diffChunkIndex.clear();
  }

  function getChunkDiffBounds(cx, cz) {
    let hasAny = false;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const rec = diffChunkIndex.get(`${cx + dx},${cz + dz}`);
        if (!rec || rec.keys.size === 0) continue;
        hasAny = true;
        if (rec.minY < minY) minY = rec.minY;
        if (rec.maxY > maxY) maxY = rec.maxY;
      }
    }
    return { hasAny, minY, maxY };
  }
  let roomAssignments = {};
  ROOMS_META.forEach((r) => {
    roomAssignments[r.id] = { owner: "", ownerKey: "" };
  });

  function kOf(x, y, z) {
    return `${x},${y},${z}`;
  }

  function parseKey(k) {
    const p = k.split(",");
    return [parseInt(p[0], 10), parseInt(p[1], 10), parseInt(p[2], 10)];
  }

  function inBounds(x, y, z) {
    return x >= WORLD_MIN_X && x <= WORLD_MAX_X && z >= WORLD_MIN_Z && z <= WORLD_MAX_Z && y >= WORLD_MIN_Y && y <= WORLD_MAX_Y;
  }

  function setBuild(x, y, z, id) {
    if (!inBounds(x, y, z)) return;
    buildingMap.set(kOf(x, y, z), id || "__AIR__");
  }

  function hash2D(ix, iz) {
    const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function smoothNoise2D(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2D(ix, iz);
    const b = hash2D(ix + 1, iz);
    const c = hash2D(ix, iz + 1);
    const d = hash2D(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }

  function terrainHeightAt(x, z) {
    const dist = Math.hypot(x, z);
    if (dist < 70) return 2;
    const blend = Math.min(1, (dist - 70) / 18);
    const ridge = smoothNoise2D(x * 0.042 + 11.3, z * 0.042 - 7.1) * 9.5;
    const detail = smoothNoise2D(x * 0.115 - 3.7, z * 0.115 + 5.9) * 3.8;
    const targetH = 1 + ridge + detail;
    return Math.max(1, Math.min(14, Math.round(2 + blend * (targetH - 2))));
  }

  function getBaseBlockAt(x, y, z) {
    if (!inBounds(x, y, z)) return null;
    if (y <= -4) return "stone";
    if (y < 0) return "dirt";
    const b = buildingMap.get(kOf(x, y, z));
    if (b !== undefined) return b === "__AIR__" ? null : b;
    if (isPersonalWorld()) {
      if (y === 0 || y === 1) return "dirt";
      if (y === 2) return "grass";
      return null;
    }
    const dist = Math.hypot(x, z);
    if (dist < 44) {
      if (y === 0 || y === 1) return "dirt";
      if (y === 2) {
        const inPlaza = x >= -28 && x <= 20 && z >= -16 && z <= 18;
        return inPlaza ? "stone" : "grass";
      }
      return null;
    }
    const h = Math.min(7, terrainHeightAt(x, z));
    if (y === 0) return "stone";
    if (y < h - 1) return "stone";
    if (y === h - 1) return "dirt";
    if (y === h) return "grass";
    return null;
  }

  function getBlockAt(x, y, z) {
    if (!inBounds(x, y, z)) return null;
    const d = diffMap.get(kOf(x, y, z));
    if (d !== undefined) return d === "__DEL__" ? null : d;
    return getBaseBlockAt(x, y, z);
  }

  function build311Building() {
    buildingMap.clear();
    if (isPersonalWorld()) {
      // 64x64 Personal World: clean marble/slate Return Portal Plaza at (0, 2, 11)
      for (let x = -3; x <= 3; x++) {
        for (let z = 8; z <= 13; z++) {
          const isBorder = Math.abs(x) === 3 || z === 8 || z === 13;
          setBuild(x, 2, z, isBorder ? "slate_tile" : "marble");
        }
      }
      setBuild(-3, 3, 13, "lantern");
      setBuild(3, 3, 13, "lantern");
      return;
    }

    const bX0 = -18;
    const bX1 = 17;
    const bZ0 = -13;
    const bZ1 = 13;

    // 1) Floors & Ceilings (Compact 2-Story 311 Building: 1F y=3..6, 2F y=9..12, Roof y=15)
    for (let x = bX0; x <= bX1; x++) {
      for (let z = bZ0; z <= bZ1; z++) {
        [1, 2, 7, 8, 13, 14].forEach((sy) => setBuild(x, sy, z, "plaster"));
        if (x === bX0 || x === bX1 || z === bZ0 || z === bZ1) {
          setBuild(x, 15, z, "slate_tile");
        }
      }
    }

    // 2) Double-thick Walls across 1F (3..6) and 2F (9..12)
    const wallXBands = [-18, -17, -4, -3, 2, 3, 16, 17];
    const wallZBands = [-13, -12, -3, -2, 2, 3, 12, 13];
    const interiorYs = [3, 4, 5, 6, 9, 10, 11, 12];

    interiorYs.forEach((y) => {
      wallXBands.forEach((wx) => {
        const isOuterX = wx === bX0 || wx === bX1;
        for (let z = bZ0; z <= bZ1; z++) {
          if (z >= -1 && z <= 1) {
            if (wx === 16 || wx === 17) {
              setBuild(wx, y, z, y <= 5 ? "__AIR__" : "glass");
            }
            if (wx === -18 || wx === -17) {
              if (y === 6 || y === 12) setBuild(wx, y, z, wx === -18 ? "plaster" : "beige");
            }
            continue;
          }
          setBuild(wx, y, z, isOuterX ? "plaster" : "beige");
        }
      });

      for (let x = bX0; x <= bX1; x++) {
        const isCenterCore = x >= -10 && x <= 7;
        wallZBands.forEach((wz) => {
          const isOuterShell = wz === bZ0 || wz === bZ1;
          const mat = isOuterShell ? (isCenterCore ? "wood_panel" : "plaster") : "beige";
          setBuild(x, y, wz, mat);
        });
      }
    });

    // 3) 311 Center 2-Story Glass Curtain Wall + South Main Front Entrance
    for (let x = -2; x <= 1; x++) {
      for (let y = 4; y <= 12; y++) {
        [-12, -13].forEach((fz) => {
          if (y === 7 || y === 8) {
            setBuild(x, y, fz, fz === -13 ? "glass" : "plaster");
          } else {
            setBuild(x, y, fz, "glass");
          }
        });
      }
      for (let y = 3; y <= 12; y++) {
        [12, 13].forEach((fz) => {
          if (y <= 5) {
            setBuild(x, y, fz, "__AIR__");
          } else if (y === 7 || y === 8) {
            setBuild(x, y, fz, fz === 13 ? "glass" : "plaster");
          } else {
            setBuild(x, y, fz, "glass");
          }
        });
      }
      [3, 4, 5, 9, 10, 11].forEach((py) => {
        setBuild(x, py, 2, "__AIR__");
        setBuild(x, py, 3, "__AIR__");
      });
    }

    // South Front Entrance Canopy & Pillars
    for (let x = -3; x <= 2; x++) {
      setBuild(x, 6, 14, "slate_tile");
      setBuild(x, 6, 15, "slate_tile");
    }
    [3, 4, 5].forEach((py) => {
      setBuild(-3, py, 15, "slate_tile");
      setBuild(2, py, 15, "slate_tile");
    });

    // 4) Carve doorways, corridor glass windows, exterior windows & ceiling lanterns for 8 rooms
    ROOMS_META.forEach((r) => {
      const isNorth = r.z0 < 0;
      const corrZIn = isNorth ? -3 : 3;
      const corrZOut = isNorth ? -2 : 2;
      const extZIn = isNorth ? -12 : 12;
      const extZOut = isNorth ? -13 : 13;
      const doorX = r.x0 + 5;

      [r.y0, r.y0 + 1].forEach((dy) => {
        setBuild(doorX, dy, corrZIn, "__AIR__");
        setBuild(doorX, dy, corrZOut, "__AIR__");
      });

      [r.x0 + 2, r.x0 + 3, r.x0 + 8, r.x0 + 9].forEach((gx) => {
        setBuild(gx, r.y0 + 1, corrZIn, "glass");
        setBuild(gx, r.y0 + 1, corrZOut, "glass");
      });

      [r.x0 + 2, r.x0 + 4, r.x0 + 7, r.x0 + 9].forEach((gx) => {
        [r.y0 + 1, r.y0 + 2].forEach((gy) => {
          setBuild(gx, gy, extZIn, "glass");
          setBuild(gx, gy, extZOut, "glass");
        });
      });

      setBuild(r.x0 + 3, r.y1 + 1, r.z0 + 4, "lantern");
      setBuild(r.x0 + 8, r.y1 + 1, r.z0 + 4, "lantern");
    });

    // Corridor & Central Lobby ceiling lanterns
    [-11, 0, 10].forEach((lx) => {
      setBuild(lx, 7, 0, "lantern");
      setBuild(lx, 13, 0, "lantern");
    });
    setBuild(0, 7, 7, "lantern");
    setBuild(0, 13, 7, "lantern");

    // 5) Compact West Stairwell (x in [-26..-19], z in [-5..5], 2 stories)
    for (let x = -26; x <= -19; x++) {
      for (let z = -5; z <= 5; z++) {
        setBuild(x, 1, z, "plaster");
        setBuild(x, 2, z, "plaster");
        setBuild(x, 14, z, Math.abs(z) <= 2 && x >= -24 ? "glass" : "plaster");
        if (x === -26 || z === -5 || z === -4 || z === 4 || z === 5) {
          const isOuterWall = x === -26 || z === -5 || z === 5;
          for (let y = 3; y <= 13; y++) {
            const isWin = x === -26 && Math.abs(z) <= 2 && y >= 5 && y <= 11;
            setBuild(x, y, z, isWin ? "glass" : isOuterWall ? "plaster" : "beige");
          }
        }
      }
    }
    setBuild(-22, 7, 0, "lantern");
    setBuild(-22, 13, 0, "lantern");

    // 2F Stairwell Bridge Platform
    for (let x = -25; x <= -19; x++) {
      for (let z = -1; z <= 1; z++) {
        setBuild(x, 8, z, "plaster");
      }
    }

    // Flight 1 (1F y=3 -> 2F y=9) ascending West (-X)
    for (let i = 0; i < 6; i++) {
      const sx = -19 - i;
      const sy = 3 + i;
      setBuild(sx, sy, -3, "stairs");
      setBuild(sx, sy, -2, "stairs");
      for (let fy = 3; fy < sy; fy++) {
        setBuild(sx, fy, -3, "beige");
      }
    }
    for (let z = -3; z <= -1; z++) {
      setBuild(-25, 8, z, "plaster");
    }

    // 6) Clear Central Entrance Hall & Compact Elevator Shaft (x in [-23..-20], z in [2..4])
    for (let x = -2; x <= 1; x++) {
      [3, 4, 5, 9, 10, 11].forEach((cy) => {
        setBuild(x, cy, -3, "__AIR__");
        setBuild(x, cy, -2, "__AIR__");
      });
    }
    setBuild(0, 7, -3, "lantern");
    setBuild(0, 13, -3, "lantern");

    for (let y = 3; y <= 13; y++) {
      for (let x = -23; x <= -20; x++) {
        setBuild(x, y, 4, "stone");
      }
      setBuild(-23, y, 3, "stone");
      setBuild(-20, y, 3, "stone");
      setBuild(-23, y, 2, "stone");
      setBuild(-20, y, 2, "stone");
      const isDoorHeight = (y >= 3 && y <= 4) || (y >= 9 && y <= 10);
      setBuild(-22, y, 2, isDoorHeight ? "__AIR__" : "stone");
      setBuild(-21, y, 2, isDoorHeight ? "__AIR__" : "stone");
    }
    [-22, -21].forEach((cx) => {
      [2, 8].forEach((cy) => {
        setBuild(cx, cy, 2, "plaster");
        setBuild(cx, cy, 3, "plaster");
      });
    });
    setBuild(-21, 6, 3, "lantern");
    setBuild(-21, 12, 3, "lantern");

    // 7) 4-Side Entrances/Exits
    for (let z = -1; z <= 1; z++) {
      setBuild(18, 6, z, "slate_tile");
      setBuild(18, 2, z, "stone");
    }
    for (let z = -1; z <= 0; z++) {
      for (let y = 3; y <= 5; y++) {
        setBuild(-26, y, z, "__AIR__");
      }
      setBuild(-27, 6, z, "slate_tile");
      setBuild(-27, 2, z, "stone");
    }
    for (let x = -1; x <= 0; x++) {
      for (let y = 3; y <= 5; y++) {
        setBuild(x, y, -13, "__AIR__");
        setBuild(x, y, -12, "__AIR__");
      }
      setBuild(x, 6, -14, "slate_tile");
      setBuild(x, 2, -14, "stone");
    }
    setBuild(0, 7, -8, "lantern");

    // 8) Campus Roads, East Parking Lot, West Fountain Park, South Garden & Street Lamps
    const addStreetLamp = (lx, lz) => {
      buildingMap.set(kOf(lx, 3, lz), "concrete_gray");
      for (let ly = 4; ly <= 6; ly++) buildingMap.set(kOf(lx, ly, lz), "dark_oak");
      buildingMap.set(kOf(lx, 7, lz), "lantern");
    };

    // Main South & North Walkways
    for (let wz = 16; wz <= 40; wz++) {
      for (let wx = -2; wx <= 1; wx++) buildingMap.set(kOf(wx, 2, wz), wx === -2 || wx === 1 ? "stone" : "slate_tile");
    }
    for (let wz = -15; wz >= -36; wz--) {
      for (let wx = -2; wx <= 1; wx++) buildingMap.set(kOf(wx, 2, wz), wx === -2 || wx === 1 ? "stone" : "slate_tile");
    }
    for (let wx = 19; wx <= 24; wx++) {
      for (let wz = -1; wz <= 1; wz++) buildingMap.set(kOf(wx, 2, wz), wz === 0 ? "slate_tile" : "stone");
    }
    for (let wx = -28; wx >= -44; wx--) {
      for (let wz = -1; wz <= 1; wz++) buildingMap.set(kOf(wx, 2, wz), wz === 0 ? "slate_tile" : "stone");
    }

    // South Campus Avenue (x: -36..41, z: 20..24) with Crosswalk at x: -2..1
    for (let rx = -36; rx <= 41; rx++) {
      for (let rz = 20; rz <= 24; rz++) {
        const isEdge = rz === 20 || rz === 24;
        const isCrosswalk = rx >= -2 && rx <= 1 && rz >= 21 && rz <= 23 && (rx % 2 === 0);
        const isCenterLine = rz === 22 && !isCrosswalk && (Math.abs(rx) % 5 < 3);
        buildingMap.set(kOf(rx, 2, rz), isEdge ? "concrete_gray" : (isCrosswalk || isCenterLine ? "marble" : "slate_tile"));
      }
    }

    // East Access Lane (x: 21..24, z: -18..20)
    for (let rz = -18; rz <= 20; rz++) {
      for (let rx = 21; rx <= 24; rx++) {
        const isEdge = rx === 21;
        buildingMap.set(kOf(rx, 2, rz), isEdge ? "concrete_gray" : "slate_tile");
      }
    }

    // East 311 Campus Parking Lot (x: 25..41, z: -13..13 — 6 marked parking stalls + curb + corner lamps)
    for (let px = 25; px <= 41; px++) {
      for (let pz = -13; pz <= 13; pz++) {
        const isBorder = px === 41 || pz === -13 || pz === 13;
        const isAisle = px >= 25 && px <= 30;
        const isStallLine = px >= 31 && px <= 40 && (pz === -12 || pz === -8 || pz === -4 || pz === 0 || pz === 4 || pz === 8 || pz === 12);
        const isBackStop = px === 40 && !isBorder;
        buildingMap.set(
          kOf(px, 2, pz),
          isBorder ? "concrete_gray" : (isStallLine ? "marble" : (isBackStop ? "stone" : (isAisle ? "slate_tile" : "slate_tile")))
        );
        if (isBorder && (px === 41 || pz === -13 || pz === 13) && (px % 4 === 0 || pz % 4 === 0)) {
          buildingMap.set(kOf(px, 3, pz), "concrete_gray");
        }
      }
    }
    // Parking Lot Entrance & Corner Street Lamps
    [[25, -13], [41, -13], [25, 13], [41, 13], [41, 0]].forEach(([lx, lz]) => addStreetLamp(lx, lz));

    // West Campus Reflection Park (x: -44..-29, z: -14..14 — walkways, marble fountain pond, low hedges)
    for (let px = -44; px <= -29; px++) {
      for (let pz = -14; pz <= 14; pz++) {
        const onPerim = px === -44 || px === -29 || pz === -14 || pz === 14;
        const onWalk = px === -43 || px === -30 || pz === -13 || pz === 13 || Math.abs(px + 36.5) <= 1.2 || Math.abs(pz) <= 1;
        const inPondRim = px >= -40 && px <= -33 && pz >= -4 && pz <= 4;
        const inPondWater = px >= -39 && px <= -34 && pz >= -3 && pz <= 3;
        if (inPondWater) {
          buildingMap.set(kOf(px, 1, pz), "slate_tile");
          buildingMap.set(kOf(px, 2, pz), "glass");
        } else if (inPondRim) {
          buildingMap.set(kOf(px, 2, pz), "marble");
          buildingMap.set(kOf(px, 3, pz), "marble");
        } else if (onWalk) {
          buildingMap.set(kOf(px, 2, pz), onPerim ? "stone" : "marble");
        } else {
          buildingMap.set(kOf(px, 2, pz), "grass");
        }
        // Neat manicured low park hedges on outer north/south flowerbeds
        if ((pz === -14 || pz === 14) && px >= -42 && px <= -31 && Math.abs(px + 36.5) > 2.2) {
          buildingMap.set(kOf(px, 2, pz), "terracotta");
          buildingMap.set(kOf(px, 3, pz), "leaves");
        }
      }
    }
    // Central Fountain Pillar inside West Reflection Pond
    for (let fx = -37; fx <= -36; fx++) {
      for (let fz = -1; fz <= 1; fz++) {
        buildingMap.set(kOf(fx, 3, fz), "marble");
      }
    }
    buildingMap.set(kOf(-37, 4, 0), "stone");
    buildingMap.set(kOf(-36, 4, 0), "stone");
    buildingMap.set(kOf(-37, 5, 0), "lantern");
    buildingMap.set(kOf(-36, 5, 0), "lantern");
    // West Park Corner Lamps
    [[-44, -14], [-29, -14], [-44, 14], [-31, 14]].forEach(([lx, lz]) => addStreetLamp(lx, lz));

    // South Campus Garden Plaza (x: -16..16, z: 26..40)
    for (let gx = -16; gx <= 16; gx++) {
      for (let gz = 26; gz <= 40; gz++) {
        const inCenterPlaza = gx >= -6 && gx <= 5 && gz >= 30 && gz <= 36;
        const onCross = (gz >= 32 && gz <= 34) || (gx >= -2 && gx <= 1);
        if (inCenterPlaza) {
          const isRim = gx === -6 || gx === 5 || gz === 30 || gz === 36;
          buildingMap.set(kOf(gx, 2, gz), isRim ? "slate_tile" : "marble");
        } else if (onCross) {
          buildingMap.set(kOf(gx, 2, gz), "stone");
        } else {
          buildingMap.set(kOf(gx, 2, gz), "grass");
        }
        // Low manicured border planters at South Garden corners
        if ((gz === 26 || gz === 40) && Math.abs(gx) >= 8 && Math.abs(gx) <= 15) {
          buildingMap.set(kOf(gx, 2, gz), "terracotta");
          buildingMap.set(kOf(gx, 3, gz), "leaves");
        }
      }
    }
    // South Garden & Avenue Lamps
    [[-6, 30], [5, 30], [-6, 36], [5, 36], [-18, 25], [18, 25], [-3, 18], [2, 18]].forEach(([lx, lz]) => addStreetLamp(lx, lz));

    // North Quiet Rest Plaza (x: -8..7, z: -32..-24)
    for (let nx = -8; nx <= 7; nx++) {
      for (let nz = -32; nz <= -24; nz++) {
        const isRim = nx === -8 || nx === 7 || nz === -32 || nz === -24;
        buildingMap.set(kOf(nx, 2, nz), isRim ? "stone" : "marble");
      }
    }
    [[-8, -32], [7, -32], [-8, -24], [7, -24]].forEach(([lx, lz]) => addStreetLamp(lx, lz));
  }

  // Animated 3D Sliding Elevator Doors & 3D Floor/Door Button Panels (at x = -35.0, z = 2.06)
  const elevatorDoorsByFloor = {}; // floor -> { left, right, y0, panelDisplays }
  const elevatorClickables = [];
  let elevatorBusy = false;
  let elevatorOpenState = { 1: 1, 2: 1, 3: 1 }; // 1 = open, 0 = closed
  const elevatorDoorManual = { 1: true, 2: true, 3: true };

  function drawElevatorPanelDisplay(cv, floorNum, isMoving) {
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#09131c";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = "#2dd4bf";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, cv.width - 4, cv.height - 4);
    ctx.fillStyle = isMoving ? "#fde68a" : "#5eead4";
    ctx.font = "800 32px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(isMoving ? `${floorNum}F ..` : `${floorNum}F`, cv.width * 0.5, cv.height * 0.5);
  }

  function makeElevatorButtonTex(label, bgHex, fgHex) {
    const cv = document.createElement("canvas");
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = bgHex;
    ctx.beginPath();
    drawRoundRect(ctx, 4, 4, 56, 56, 12);
    ctx.fill();
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = fgHex;
    ctx.font = "800 24px 'JetBrains Mono', 'Noto Sans KR', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 32, 34);
    const t = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function createElevatorWallPanel(floorNum, displayCv, displayTex) {
    const panel = new THREE.Group();
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.35,
      metalness: 0.72
    });
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.88, 0.05), housingMat);
    panel.add(housing);

    const dispMat = new THREE.MeshBasicMaterial({ map: displayTex });
    const dispMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.14), dispMat);
    dispMesh.position.set(0, 0.31, 0.028);
    panel.add(dispMesh);

    const floorDefs = [
      { label: "2F", floor: 2, x: 0, y: 0.08 },
      { label: "1F", floor: 1, x: 0, y: -0.08 }
    ];
    floorDefs.forEach((fd) => {
      const active = fd.floor === floorNum;
      const bMat = new THREE.MeshBasicMaterial({
        map: makeElevatorButtonTex(fd.label, active ? "#0d9488" : "#1e293b", active ? "#ffffff" : "#e2e8f0")
      });
      const bMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.025), bMat);
      bMesh.position.set(fd.x, fd.y, 0.032);
      bMesh.userData.elevAction = { type: "floor", floor: fd.floor };
      panel.add(bMesh);
      elevatorClickables.push(bMesh);
    });

    const doorDefs = [
      { label: "◀▶", doorOp: "open", x: -0.095, y: -0.31 },
      { label: "▶◀", doorOp: "close", x: 0.095, y: -0.31 }
    ];
    doorDefs.forEach((dd) => {
      const dMat = new THREE.MeshBasicMaterial({
        map: makeElevatorButtonTex(dd.label, "#0f172a", "#5eead4")
      });
      const dMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.025), dMat);
      dMesh.position.set(dd.x, dd.y, 0.032);
      dMesh.userData.elevAction = { type: "door", doorOp: dd.doorOp, floor: floorNum };
      panel.add(dMesh);
      elevatorClickables.push(dMesh);
    });

    return panel;
  }

  function buildElevatorDoors() {
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.34, metalness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.42, metalness: 0.35 });
    const centerX = -21.0;
    const doorZ = 2.12; // front face at z=2.05 keeps open doors pocketed behind the z=2.0 shaft wall face

    FLOOR_YS.forEach(({ floor, y0 }) => {
      const grp = new THREE.Group();
      const left = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.0, 0.14), doorMat);
      const right = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.0, 0.14), doorMat);
      const header = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 0.22), trimMat);
      header.position.set(centerX, y0 + 2.12, doorZ);
      left.position.set(centerX - 1.42, y0 + 1.0, doorZ);
      right.position.set(centerX + 1.42, y0 + 1.0, doorZ);
      grp.add(left, right, header);

      const displayCv = document.createElement("canvas");
      displayCv.width = 128;
      displayCv.height = 64;
      drawElevatorPanelDisplay(displayCv, floor, false);
      const displayTex = new THREE.CanvasTexture(displayCv);
      if (THREE.sRGBEncoding) displayTex.encoding = THREE.sRGBEncoding;

      const extPanel = createElevatorWallPanel(floor, displayCv, displayTex);
      extPanel.position.set(-19.65, y0 + 1.26, 1.94);
      extPanel.rotation.y = Math.PI;
      grp.add(extPanel);

      const intPanel = createElevatorWallPanel(floor, displayCv, displayTex);
      intPanel.position.set(-20.06, y0 + 1.26, 2.95);
      intPanel.rotation.y = -Math.PI * 0.5;
      grp.add(intPanel);

      mainWorldOnlyGroup.add(grp);
      elevatorDoorsByFloor[floor] = { left, right, y0, centerX, displayCv, displayTex };
    });
  }

  function setElevatorDoorState(isOpen, floorOpt) {
    const fl = floorOpt || getPlayerFloorNum();
    // The rooftop landing (RF) has no elevator door to open or close.
    if (!elevatorDoorsByFloor[fl]) return;
    elevatorDoorManual[fl] = Boolean(isOpen);
    playVoxelSfx(isOpen ? "chime" : "place");
    showToast(isOpen ? `${fl}층 엘리베이터 문이 열립니다.` : `${fl}층 엘리베이터 문이 닫힙니다.`);
    updateElevatorUI();
  }

  function updateElevatorDoors(dt) {
    FLOOR_YS.forEach(({ floor }) => {
      const rec = elevatorDoorsByFloor[floor];
      if (!rec) return;
      const targetOpen = elevatorBusy ? 0 : elevatorDoorManual[floor] ? 1 : 0;
      elevatorOpenState[floor] += (targetOpen - elevatorOpenState[floor]) * Math.min(1, dt * 10);
      const t = elevatorOpenState[floor]; // 0=closed, 1=open
      rec.left.position.x = rec.centerX - 0.48 - t * 0.94;
      rec.right.position.x = rec.centerX + 0.48 + t * 0.94;
    });
  }

  function buildBuildingExteriorSign() {
    // Transparent brushed-silver embossed lettering on upper left stone wing (matching real 311 photo)
    const cv = document.createElement("canvas");
    cv.width = 768;
    cv.height = 128;
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.font = "800 54px 'Noto Sans KR', 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(15, 23, 42, 0.55)";
    ctx.shadowBlur = 6;
    ctx.shadowOffsetX = 2;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = "#475569";
    ctx.fillText("311 공동연구기기동", cv.width * 0.5 + 2, cv.height * 0.5 + 3);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText("311 공동연구기기동", cv.width * 0.5, cv.height * 0.5);
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.2), mat);
    mesh.position.set(-11.0, 13.8, 14.06);
    mainWorldOnlyGroup.add(mesh);

    // Slim white rainwater downspouts along the stone-wood facade seams
    const pipeGeo = new THREE.CylinderGeometry(0.11, 0.11, 12.2, 8);
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.15 });
    [-17.4, 16.4].forEach((px) => {
      const pipe = new THREE.Mesh(pipeGeo, pipeMat);
      pipe.position.set(px, 8.9, 14.12);
      mainWorldOnlyGroup.add(pipe);
    });
  }

  function isRooftopTerrace(bx, by, bz) {
    if (isPersonalWorld()) return false;
    return bx >= -18 && bx <= 17 && bz >= -13 && bz <= 13 && by >= 15 && by <= WORLD_MAX_Y;
  }

  function isLabBuildingZone(bx, by, bz) {
    if (isPersonalWorld()) return false;
    const inMain = bx >= -18 && bx <= 17 && bz >= -13 && bz <= 13 && by >= 0 && by <= 14;
    const inStair = bx >= -26 && bx <= -19 && bz >= -5 && bz <= 5 && by >= 0 && by <= 16;
    const inCanopy = bx >= -3 && bx <= 2 && bz >= 14 && bz <= 15 && by >= 2 && by <= 7;
    const inEastEnt = bx === 18 && bz >= -1 && bz <= 1 && by >= 2 && by <= 6;
    const inWestEnt = bx === -27 && bz >= -1 && bz <= 0 && by >= 2 && by <= 6;
    const inNorthEnt = bx >= -1 && bx <= 0 && bz === -14 && by >= 2 && by <= 6;
    const inPavilion = bx >= -29 && bx <= -19 && bz >= 7 && bz <= 16 && by >= 0 && by <= 8;
    return inMain || inStair || inCanopy || inEastEnt || inWestEnt || inNorthEnt || inPavilion;
  }

  function healSavedBuildingDiff() {
    let changed = false;
    Array.from(diffMap.entries()).forEach(([k, v]) => {
      if (v !== "__DEL__") return;
      const [bx, by, bz] = parseKey(k);
      if (isLabBuildingZone(bx, by, bz) && !findRoomEditAt(bx, by, bz) && getBaseBlockAt(bx, by, bz) !== null) {
        deleteDiffEntry(k);
        changed = true;
      }
    });
    if (changed) saveWorldDiff(true);
    return changed;
  }

  function applySavedDiff() {
    clearDiffEntries();
    try {
      const raw = localStorage.getItem(`${STORAGE_KEY}_${currentWorldId}`);
      if (!raw) return;
      const diff = JSON.parse(raw);
      if (diff && Array.isArray(diff.del)) {
        diff.del.forEach((k) => setDiffEntry(k, "__DEL__"));
      }
      if (diff && Array.isArray(diff.add)) {
        diff.add.forEach(([k, id]) => {
          if (BLOCK_BY_ID[id]) setDiffEntry(k, id);
        });
      }
      healSavedBuildingDiff();
    } catch (_) {}
  }

  function saveWorldDiff(silent) {
    const del = [];
    const add = [];
    diffMap.forEach((v, k) => {
      if (v === "__DEL__") del.push(k);
      else add.push([k, v]);
    });
    try {
      localStorage.setItem(`${STORAGE_KEY}_${currentWorldId}`, JSON.stringify({ del, add }));
      if (!silent) showToast(`월드 저장 완료 (변경 ${del.length + add.length}개)`);
    } catch (_) {}
  }

  // =========================================================================
  // 16x16 Chunk Streaming & Exposure Culling (256x256 = 16x16 Chunks)
  // =========================================================================
  const loadedChunks = new Map(); // "cx,cz" -> { meshes: [] }
  const lanternPositions = new Map(); // "x,y,z" -> { x, y, z }
  const tempMatrix = new THREE.Matrix4();
  let lastPlayerChunkX = null;
  let lastPlayerChunkZ = null;
  let lastLightPoolX = -9999;
  let lastLightPoolY = -9999;
  let lastLightPoolZ = -9999;

  function updatePooledLanternLights(force) {
    const dxp = player.x - lastLightPoolX;
    const dyp = player.y - lastLightPoolY;
    const dzp = player.z - lastLightPoolZ;
    if (!force && dxp * dxp + dyp * dyp + dzp * dzp < 0.36) return;
    lastLightPoolX = player.x;
    lastLightPoolY = player.y;
    lastLightPoolZ = player.z;

    const topD = [Infinity, Infinity, Infinity, Infinity];
    const topP = [null, null, null, null];
    const maxR2 = 28 * 28;
    lanternPositions.forEach((pos) => {
      const dx = pos.x - player.x;
      const dy = pos.y - player.y;
      const dz = pos.z - player.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > maxR2 || d2 >= topD[3]) return;
      let ins = 3;
      while (ins > 0 && d2 < topD[ins - 1]) {
        topD[ins] = topD[ins - 1];
        topP[ins] = topP[ins - 1];
        ins--;
      }
      topD[ins] = d2;
      topP[ins] = pos;
    });

    const targetIntensity = isNight ? 1.85 : 0.38;
    for (let i = 0; i < pooledLanternLights.length; i++) {
      const pt = pooledLanternLights[i];
      const pos = topP[i];
      if (pos) {
        pt.position.set(pos.x, pos.y, pos.z);
        pt.color.setHex(pos.color || 0xfde68a);
        pt.intensity = targetIntensity;
      } else {
        pt.intensity = 0;
      }
    }
  }

  function chunkCoord(v) {
    return Math.floor(v / CHUNK_SIZE);
  }

  function chunkKey(cx, cz) {
    return `${cx},${cz}`;
  }

  function isOpaqueAt(x, y, z) {
    const id = getBlockAt(x, y, z);
    if (!id) return false;
    const def = BLOCK_BY_ID[id];
    return !(isTransparentBlock(id) || (def && def.stair));
  }

  function isExposed(x, y, z) {
    return (
      !isOpaqueAt(x + 1, y, z) ||
      !isOpaqueAt(x - 1, y, z) ||
      !isOpaqueAt(x, y + 1, z) ||
      !isOpaqueAt(x, y - 1, z) ||
      !isOpaqueAt(x, y, z + 1) ||
      !isOpaqueAt(x, y, z - 1)
    );
  }

  const FACE_AXES = [
    { n: [1, 0, 0],  r: [0, 0, -1], u: [0, 1, 0] },
    { n: [-1, 0, 0], r: [0, 0, 1],  u: [0, 1, 0] },
    { n: [0, 1, 0],  r: [1, 0, 0],  u: [0, 0, -1] },
    { n: [0, -1, 0], r: [1, 0, 0],  u: [0, 0, 1] },
    { n: [0, 0, 1],  r: [1, 0, 0],  u: [0, 1, 0] },
    { n: [0, 0, -1], r: [-1, 0, 0], u: [0, 1, 0] }
  ];

  function buildConnectedGlassMesh(list) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const eps = 0.002;
    let vCount = 0;

    for (let i = 0; i < list.length; i++) {
      const [x, y, z] = list[i];
      const cx0 = x + 0.5;
      const cy0 = y + 0.5;
      const cz0 = z + 0.5;
      for (let f = 0; f < 6; f++) {
        const face = FACE_AXES[f];
        const [nx, ny, nz] = face.n;
        const nId = getBlockAt(x + nx, y + ny, z + nz);
        if (nId === "glass" || isOpaqueAt(x + nx, y + ny, z + nz)) continue;

        const [rx, ry, rz] = face.r;
        const [ux, uy, uz] = face.u;
        let mask = 0;
        if (getBlockAt(x + ux, y + uy, z + uz) !== "glass") mask |= 1;
        if (getBlockAt(x + rx, y + ry, z + rz) !== "glass") mask |= 2;
        if (getBlockAt(x - ux, y - uy, z - uz) !== "glass") mask |= 4;
        if (getBlockAt(x - rx, y - ry, z - rz) !== "glass") mask |= 8;

        const fcX = cx0 + nx * 0.5;
        const fcY = cy0 + ny * 0.5;
        const fcZ = cz0 + nz * 0.5;
        const hxR = rx * 0.5;
        const hyR = ry * 0.5;
        const hzR = rz * 0.5;
        const hxU = ux * 0.5;
        const hyU = uy * 0.5;
        const hzU = uz * 0.5;

        // bl, br, tr, tl
        positions.push(
          fcX - hxR - hxU, fcY - hyR - hyU, fcZ - hzR - hzU,
          fcX + hxR - hxU, fcY + hyR - hyU, fcZ + hzR - hzU,
          fcX + hxR + hxU, fcY + hyR + hyU, fcZ + hzR + hzU,
          fcX - hxR + hxU, fcY - hyR + hyU, fcZ - hzR + hzU
        );
        for (let k = 0; k < 4; k++) normals.push(nx, ny, nz);

        const col = mask & 3;
        const row = mask >> 2;
        const u0 = col * 0.25 + eps;
        const u1 = (col + 1) * 0.25 - eps;
        const v0 = 1 - (row + 1) * 0.25 + eps;
        const v1 = 1 - row * 0.25 - eps;
        uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);

        indices.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
        vCount += 4;
      }
    }

    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(geo, glassConnectedMat);
    mesh.renderOrder = 2;
    mesh.userData.ownGeo = true;
    mesh.userData.blockId = "glass";
    return mesh;
  }

  function unloadChunk(ck) {
    const rec = loadedChunks.get(ck);
    if (!rec) return;
    rec.meshes.forEach((m) => {
      scene.remove(m);
      if (m.userData && m.userData.ownGeo && m.geometry && typeof m.geometry.dispose === "function") {
        m.geometry.dispose();
      }
      if (typeof m.dispose === "function") m.dispose();
    });
    const [ucx, ucz] = ck.split(",").map(Number);
    const minX = ucx * CHUNK_SIZE;
    const minZ = ucz * CHUNK_SIZE;
    lanternPositions.forEach((pos, lk) => {
      const bx = Math.floor(pos.x);
      const bz = Math.floor(pos.z);
      if (bx >= minX && bx < minX + CHUNK_SIZE && bz >= minZ && bz < minZ + CHUNK_SIZE) {
        lanternPositions.delete(lk);
      }
    });
    loadedChunks.delete(ck);
  }

  const AO_CURVE = [1.0, 0.86, 0.72, 0.56];

  function getBlockFaceMaterial(blockId, faceIdx) {
    const bm = blockMaterials[blockId];
    if (!bm) return null;
    return Array.isArray(bm) ? bm[faceIdx] : bm;
  }

  function buildChunk(cx, cz) {
    const ck = chunkKey(cx, cz);
    unloadChunk(ck);

    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;
    const x1 = Math.min(WORLD_MAX_X, x0 + CHUNK_SIZE - 1);
    const z1 = Math.min(WORLD_MAX_Z, z0 + CHUNK_SIZE - 1);
    if (x0 > WORLD_MAX_X || x1 < WORLD_MIN_X || z0 > WORLD_MAX_Z || z1 < WORLD_MIN_Z) return;

    const minX = Math.max(WORLD_MIN_X, x0);
    const minZ = Math.max(WORLD_MIN_Z, z0);

    // Quick upper/lower Y bounds using spatial diffChunkIndex (O(1) 3x3 chunk lookup)
    const hasBuilding = x1 >= -43 && minX <= 20 && z1 >= -16 && minZ <= 18;
    const hasMine = x1 >= -36 && minX <= 30 && z1 >= -128 && minZ <= -69;
    const nearHills = Math.hypot(Math.max(Math.abs(minX), Math.abs(x1)), Math.max(Math.abs(minZ), Math.abs(z1))) >= 64;
    const baseMaxY = hasBuilding ? WORLD_MAX_Y : hasMine ? 29 : nearHills ? 22 : 8;
    const diffBounds = getChunkDiffBounds(cx, cz);
    const maxScan = Math.min(WORLD_MAX_Y, diffBounds.hasAny ? Math.max(baseMaxY, diffBounds.maxY + 1) : baseMaxY);
    const scanMinY = diffBounds.hasAny && diffBounds.minY <= 0 ? Math.max(WORLD_MIN_Y, diffBounds.minY - 1) : 0;

    const lenX = x1 - minX + 1;
    const lenY = maxScan - scanMinY + 1;
    const lenZ = z1 - minZ + 1;
    const grid = new Array(lenX * lenY * lenZ);
    const strideY = lenZ;
    const strideX = lenY * lenZ;

    // Padded 1-block halo opacity cache: eliminates string-key allocations during face culling and corner AO.
    const padX = lenX + 2;
    const padY = lenY + 2;
    const padZ = lenZ + 2;
    const padStrideY = padZ;
    const padStrideX = padY * padZ;
    const opaquePad = new Uint8Array(padX * padY * padZ);
    const padAt = (bx, by, bz) => opaquePad[(bx - minX + 1) * padStrideX + (by - scanMinY + 1) * padStrideY + (bz - minZ + 1)];

    const glassList = [];
    const stairList = [];

    for (let x = minX - 1; x <= x1 + 1; x++) {
      const inX = x >= minX && x <= x1;
      const ixOff = (x - minX) * strideX;
      const pxOff = (x - minX + 1) * padStrideX;
      for (let z = minZ - 1; z <= z1 + 1; z++) {
        const inZ = z >= minZ && z <= z1;
        const iz = z - minZ;
        const pz = z - minZ + 1;
        for (let y = scanMinY - 1; y <= maxScan + 1; y++) {
          const inY = y >= scanMinY && y <= maxScan;
          const id = (y > baseMaxY && !diffMap.has(kOf(x, y, z))) ? null : getBlockAt(x, y, z);
          if (!id || !BLOCK_BY_ID[id]) continue;
          const def = BLOCK_BY_ID[id];
          if (!(isTransparentBlock(id) || (def && def.stair))) {
            opaquePad[pxOff + (y - scanMinY + 1) * padStrideY + pz] = 1;
          }
          if (!inX || !inY || !inZ) continue;
          if (isLightBlock(id)) {
            const lk = kOf(x, y, z);
            if (!lanternPositions.has(lk)) {
              // LED panels give a neutral white; legacy lanterns keep their warm tone.
              const color = id === "led_panel" ? 0xf1f4f6 : 0xfde68a;
              lanternPositions.set(lk, { x: x + 0.5, y: y + 0.5, z: z + 0.5, color });
            }
          }
          if (id === "glass") {
            if (isExposed(x, y, z)) glassList.push([x, y, z]);
            continue;
          }
          if (def && def.stair) {
            if (isExposed(x, y, z)) stairList.push([x, y, z]);
            continue;
          }
          grid[ixOff + (y - scanMinY) * strideY + iz] = id;
        }
      }
    }

    const calcPadCornerAo = (bx, by, bz, face, sr, su) => {
      const [nx, ny, nz] = face.n;
      const [rx, ry, rz] = face.r;
      const [ux, uy, uz] = face.u;
      const px = bx + nx;
      const py = by + ny;
      const pz = bz + nz;
      const s1 = padAt(px + sr * rx, py + sr * ry, pz + sr * rz);
      const s2 = padAt(px + su * ux, py + su * uy, pz + su * uz);
      if (s1 && s2) return AO_CURVE[3];
      const corner = padAt(px + sr * rx + su * ux, py + sr * ry + su * uy, pz + sr * rz + su * uz);
      return AO_CURVE[s1 + s2 + corner];
    };

    // Per-material merged face buffers with face culling, uniform-AO greedy merging, and smooth corner AO.
    const matBuckets = new Map();
    const getMatBucket = (mat, transparent, noCastShadow) => {
      const key = `${mat.uuid}:${transparent ? 1 : 0}:${noCastShadow ? 1 : 0}`;
      let b = matBuckets.get(key);
      if (!b) {
        b = {
          mat,
          transparent,
          noCastShadow,
          positions: [],
          normals: [],
          uvs: [],
          colors: [],
          indices: [],
          vCount: 0
        };
        matBuckets.set(key, b);
      }
      return b;
    };

    const emitQuad = (bucket, bx, by, bz, face, w, h, ao0, ao1, ao2, ao3) => {
      const [nx, ny, nz] = face.n;
      const [rx, ry, rz] = face.r;
      const [ux, uy, uz] = face.u;
      const fcX = bx + 0.5 + nx * 0.5;
      const fcY = by + 0.5 + ny * 0.5;
      const fcZ = bz + 0.5 + nz * 0.5;
      const wr0 = -0.5;
      const wr1 = w - 0.5;
      const hu0 = -0.5;
      const hu1 = h - 0.5;

      const pos = bucket.positions;
      const norm = bucket.normals;
      const uv = bucket.uvs;
      const col = bucket.colors;
      const idx = bucket.indices;
      const v0 = bucket.vCount;

      pos.push(
        fcX + wr0 * rx + hu0 * ux, fcY + wr0 * ry + hu0 * uy, fcZ + wr0 * rz + hu0 * uz,
        fcX + wr1 * rx + hu0 * ux, fcY + wr1 * ry + hu0 * uy, fcZ + wr1 * rz + hu0 * uz,
        fcX + wr1 * rx + hu1 * ux, fcY + wr1 * ry + hu1 * uy, fcZ + wr1 * rz + hu1 * uz,
        fcX + wr0 * rx + hu1 * ux, fcY + wr0 * ry + hu1 * uy, fcZ + wr0 * rz + hu1 * uz
      );
      norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
      uv.push(0, 0, w, 0, w, h, 0, h);
      col.push(
        ao0, ao0, ao0,
        ao1, ao1, ao1,
        ao2, ao2, ao2,
        ao3, ao3, ao3
      );
      // Flip triangulation diagonal when opposite AO sum is darker to eliminate diagonal shadow artifacts.
      if (ao0 + ao2 < ao1 + ao3) {
        idx.push(v0 + 1, v0 + 2, v0 + 3, v0 + 1, v0 + 3, v0);
      } else {
        idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
      }
      bucket.vCount = v0 + 4;
    };

    const faceSliceSpecs = [
      { f: 0, sLen: lenX, uLen: lenZ, vLen: lenY },
      { f: 1, sLen: lenX, uLen: lenZ, vLen: lenY },
      { f: 2, sLen: lenY, uLen: lenX, vLen: lenZ },
      { f: 3, sLen: lenY, uLen: lenX, vLen: lenZ },
      { f: 4, sLen: lenZ, uLen: lenX, vLen: lenY },
      { f: 5, sLen: lenZ, uLen: lenX, vLen: lenY }
    ];

    for (let fi = 0; fi < 6; fi++) {
      const cfg = faceSliceSpecs[fi];
      const face = FACE_AXES[cfg.f];
      const [nx, ny, nz] = face.n;
      const mask = new Array(cfg.uLen * cfg.vLen);

      for (let s = 0; s < cfg.sLen; s++) {
        let anyCell = false;
        for (let iv = 0; iv < cfg.vLen; iv++) {
          const rowOff = iv * cfg.uLen;
          for (let iu = 0; iu < cfg.uLen; iu++) {
            let bx, by, bz;
            if (fi === 0) { bx = minX + s; by = scanMinY + iv; bz = z1 - iu; }
            else if (fi === 1) { bx = minX + s; by = scanMinY + iv; bz = minZ + iu; }
            else if (fi === 2) { bx = minX + iu; by = scanMinY + s; bz = z1 - iv; }
            else if (fi === 3) { bx = minX + iu; by = scanMinY + s; bz = minZ + iv; }
            else if (fi === 4) { bx = minX + iu; by = scanMinY + iv; bz = minZ + s; }
            else { bx = x1 - iu; by = scanMinY + iv; bz = minZ + s; }

            const id = grid[(bx - minX) * strideX + (by - scanMinY) * strideY + (bz - minZ)];
            if (!id) {
              mask[rowOff + iu] = null;
              continue;
            }
            const transparent = isTransparentBlock(id);
            const nbOpaque = padAt(bx + nx, by + ny, bz + nz) === 1;
            const culled = transparent
              ? (nbOpaque || getBlockAt(bx + nx, by + ny, bz + nz) === id)
              : nbOpaque;
            if (culled) {
              mask[rowOff + iu] = null;
              continue;
            }
            const mat = getBlockFaceMaterial(id, cfg.f);
            if (!mat) {
              mask[rowOff + iu] = null;
              continue;
            }
            const lightBlk = isLightBlock(id);
            let ao0 = 1, ao1 = 1, ao2 = 1, ao3 = 1;
            if (!lightBlk && !transparent) {
              ao0 = calcPadCornerAo(bx, by, bz, face, -1, -1);
              ao1 = calcPadCornerAo(bx, by, bz, face, 1, -1);
              ao2 = calcPadCornerAo(bx, by, bz, face, 1, 1);
              ao3 = calcPadCornerAo(bx, by, bz, face, -1, 1);
            }
            const uniformAo = ao0 === ao1 && ao1 === ao2 && ao2 === ao3;
            const noCast = transparent;
            mask[rowOff + iu] = {
              bx, by, bz, mat, transparent, noCast, ao0, ao1, ao2, ao3, uniformAo,
              mergeKey: uniformAo ? `${mat.uuid}:${transparent ? 1 : 0}:${noCast ? 1 : 0}:${ao0}` : ""
            };
            anyCell = true;
          }
        }
        if (!anyCell) continue;

        for (let iv = 0; iv < cfg.vLen; iv++) {
          const rowOff = iv * cfg.uLen;
          for (let iu = 0; iu < cfg.uLen; iu++) {
            const cell = mask[rowOff + iu];
            if (!cell) continue;
            let w = 1;
            let h = 1;
            if (cell.uniformAo) {
              const mk = cell.mergeKey;
              while (iu + w < cfg.uLen) {
                const next = mask[rowOff + iu + w];
                if (!next || next.mergeKey !== mk) break;
                w++;
              }
              outerH: while (iv + h < cfg.vLen) {
                const nRow = (iv + h) * cfg.uLen;
                for (let k = 0; k < w; k++) {
                  const next = mask[nRow + iu + k];
                  if (!next || next.mergeKey !== mk) break outerH;
                }
                h++;
              }
              for (let dv = 0; dv < h; dv++) {
                const cRow = (iv + dv) * cfg.uLen;
                for (let du = 0; du < w; du++) mask[cRow + iu + du] = null;
              }
            } else {
              mask[rowOff + iu] = null;
            }
            const bucket = getMatBucket(cell.mat, cell.transparent, cell.noCast);
            emitQuad(bucket, cell.bx, cell.by, cell.bz, face, w, h, cell.ao0, cell.ao1, cell.ao2, cell.ao3);
          }
        }
      }
    }

    const meshes = [];
    matBuckets.forEach((b) => {
      if (b.positions.length === 0) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(b.positions, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.normals, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uvs, 2));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(b.colors, 3));
      geo.setIndex(b.indices);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, b.mat);
      mesh.userData.ownGeo = true;
      if (b.transparent) mesh.renderOrder = 2;
      mesh.castShadow = !b.noCastShadow;
      mesh.receiveShadow = !b.transparent;
      scene.add(mesh);
      meshes.push(mesh);
    });

    if (glassList.length > 0) {
      const gm = buildConnectedGlassMesh(glassList);
      if (gm) {
        gm.castShadow = false;
        gm.receiveShadow = false;
        scene.add(gm);
        meshes.push(gm);
      }
    }

    if (stairList.length > 0) {
      const im = new THREE.InstancedMesh(stairGeo, blockMaterials.stairs, stairList.length);
      im.userData.blockId = "stairs";
      im.castShadow = true;
      im.receiveShadow = true;
      for (let i = 0; i < stairList.length; i++) {
        const [bx, by, bz] = stairList[i];
        tempMatrix.makeTranslation(bx + 0.5, by + 0.5, bz + 0.5);
        im.setMatrixAt(i, tempMatrix);
      }
      im.instanceMatrix.needsUpdate = true;
      scene.add(im);
      meshes.push(im);
    }

    loadedChunks.set(ck, { meshes });
  }

  function updateVisibleChunks(force) {
    const pcx = chunkCoord(Math.floor(player.x));
    const pcz = chunkCoord(Math.floor(player.z));
    if (!force && pcx === lastPlayerChunkX && pcz === lastPlayerChunkZ) return;
    lastPlayerChunkX = pcx;
    lastPlayerChunkZ = pcz;

    const wanted = new Set();
    for (let dx = -VIEW_CHUNK_RADIUS; dx <= VIEW_CHUNK_RADIUS; dx++) {
      for (let dz = -VIEW_CHUNK_RADIUS; dz <= VIEW_CHUNK_RADIUS; dz++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const ck = chunkKey(cx, cz);
        wanted.add(ck);
        if (!loadedChunks.has(ck)) {
          buildChunk(cx, cz);
        }
      }
    }

    Array.from(loadedChunks.keys()).forEach((ck) => {
      if (!wanted.has(ck)) unloadChunk(ck);
    });

    if (hudBlockCount) {
      const szLabel = isPersonalWorld() ? "64×64" : "128×128";
      hudBlockCount.textContent = `${szLabel} · ${loadedChunks.size}청크`;
    }
  }

  function rebuildChunksAroundBlock(bx, bz) {
    const cx = chunkCoord(bx);
    const cz = chunkCoord(bz);
    const lx = bx - cx * CHUNK_SIZE;
    const lz = bz - cz * CHUNK_SIZE;
    const toRebuild = new Set([chunkKey(cx, cz)]);
    if (lx === 0) toRebuild.add(chunkKey(cx - 1, cz));
    if (lx === CHUNK_SIZE - 1) toRebuild.add(chunkKey(cx + 1, cz));
    if (lz === 0) toRebuild.add(chunkKey(cx, cz - 1));
    if (lz === CHUNK_SIZE - 1) toRebuild.add(chunkKey(cx, cz + 1));
    // Corner AO also reads diagonal neighbor chunks.
    if (lx === 0 && lz === 0) toRebuild.add(chunkKey(cx - 1, cz - 1));
    if (lx === 0 && lz === CHUNK_SIZE - 1) toRebuild.add(chunkKey(cx - 1, cz + 1));
    if (lx === CHUNK_SIZE - 1 && lz === 0) toRebuild.add(chunkKey(cx + 1, cz - 1));
    if (lx === CHUNK_SIZE - 1 && lz === CHUNK_SIZE - 1) toRebuild.add(chunkKey(cx + 1, cz + 1));

    // Prune light positions whose block was removed or replaced
    lanternPositions.forEach((_, lk) => {
      const [px, py, pz] = parseKey(lk);
      if (!isLightBlock(getBlockAt(px, py, pz))) {
        lanternPositions.delete(lk);
      }
    });

    toRebuild.forEach((ck) => {
      if (loadedChunks.has(ck)) {
        const [rcx, rcz] = ck.split(",").map(Number);
        buildChunk(rcx, rcz);
      }
    });
    updatePooledLanternLights(true);
  }

  function rebuildAllLoadedChunks() {
    lanternPositions.clear();
    Array.from(loadedChunks.keys()).forEach((ck) => unloadChunk(ck));
    lastPlayerChunkX = null;
    lastPlayerChunkZ = null;
    updateVisibleChunks(true);
    updatePooledLanternLights(true);
  }

  // Hotbar UI (1-9, 0, -) & Block Inventory
  let activeSlotIdx = 0;
  let invMenuOpen = false;
  const pebbleGeo = ensureWhiteVertexColors(new THREE.SphereGeometry(0.11, 10, 8));
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.72 });
  function selectHotbarSlot(idx) {
    activeSlotIdx = ((idx % HOTBAR_BLOCKS.length) + HOTBAR_BLOCKS.length) % HOTBAR_BLOCKS.length;
    const blk = HOTBAR_BLOCKS[activeSlotIdx];
    if (blk.isHand) {
      heldMesh.visible = false;
    } else if (blk.id === "pebble") {
      heldMesh.geometry = pebbleGeo;
      heldMesh.scale.set(1, 0.86, 1);
      heldMesh.material = blockMaterials.stone;
      heldMesh.visible = shouldShowHeldMesh();
    } else if (blk.id === "gun") {
      heldMesh.geometry = boxGeo;
      heldMesh.scale.set(0.11, 0.14, 0.38);
      heldMesh.material = gunMat;
      heldMesh.visible = shouldShowHeldMesh();
    } else {
      heldMesh.geometry = blk.stair ? stairGeo : boxGeo;
      heldMesh.scale.setScalar(0.28);
      heldMesh.material = blockMaterials[blk.id];
      heldMesh.visible = shouldShowHeldMesh();
    }
    hotbarEl.querySelectorAll(".hotbar-slot").forEach((el, i) => {
      el.classList.toggle("active", i === activeSlotIdx);
      // Narrow phones scroll the hotbar; keep the active slot in view (scrollLeft only, so an
      // embedding page is never scrolled along with it).
      if (i === activeSlotIdx && hotbarEl.scrollWidth > hotbarEl.clientWidth) {
        const left = el.offsetLeft;
        const right = left + el.offsetWidth;
        if (left < hotbarEl.scrollLeft) hotbarEl.scrollLeft = Math.max(0, left - 4);
        else if (right > hotbarEl.scrollLeft + hotbarEl.clientWidth) hotbarEl.scrollLeft = right - hotbarEl.clientWidth + 4;
      }
    });
  }

  function renderHotbar() {
    hotbarEl.innerHTML = "";
    HOTBAR_BLOCKS.forEach((blk, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `hotbar-slot${idx === activeSlotIdx ? " active" : ""}`;

      const num = document.createElement("span");
      num.className = "hotbar-num";
      num.textContent = idx < 9 ? String(idx + 1) : idx === 9 ? "0" : "-";
      btn.appendChild(num);

      const icon = document.createElement("canvas");
      icon.width = 16;
      icon.height = 16;
      icon.className = "hotbar-icon";
      const ictx = icon.getContext("2d");
      ictx.imageSmoothingEnabled = false;
      const srcCv = previewTexById[blk.id];
      if (srcCv) ictx.drawImage(srcCv, 0, 0, 16, 16);
      btn.appendChild(icon);

      const lbl = document.createElement("span");
      lbl.className = "hotbar-name";
      lbl.textContent = blk.name;
      btn.appendChild(lbl);

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        selectHotbarSlot(idx);
      });
      hotbarEl.appendChild(btn);
    });
  }

  function selectInventoryBlock(blockId) {
    const blk = BLOCK_BY_ID[blockId];
    if (!blk) return;
    const existingIdx = HOTBAR_BLOCKS.findIndex((b) => b.id === blockId);
    if (existingIdx >= 0) {
      selectHotbarSlot(existingIdx);
      setInvMenuOpen(false);
      relockPointerIfPlaying();
      showToast(`${existingIdx + 1}번 슬롯 ← ${blk.name}`);
      return;
    }
    // Slots 0-2 hold the hand, pebble and gun; blocks go into slot 3 onward.
    const minBlockSlot = 3;
    const targetIdx = activeSlotIdx < minBlockSlot ? minBlockSlot : activeSlotIdx;
    HOTBAR_BLOCKS[targetIdx] = blk;
    renderHotbar();
    selectHotbarSlot(targetIdx);
    setInvMenuOpen(false);
    relockPointerIfPlaying();
    showToast(`${targetIdx + 1}번 슬롯 ← ${blk.name}`);
  }

  let lastConsumableUseAt = 0;
  let invCategoryFilter = "all";

  function renderInvMenu() {
    if (!invMenuGrid) return;
    invMenuGrid.innerHTML = "";
    const pillRow = document.createElement("div");
    pillRow.className = "inv-cat-pills";
    [{ id: "all", name: "전체" }].concat(BLOCK_CATEGORIES).forEach((cat) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = `inv-cat-pill${invCategoryFilter === cat.id ? " active" : ""}`;
      pill.textContent = cat.name;
      pill.addEventListener("click", (e) => {
        e.stopPropagation();
        invCategoryFilter = cat.id;
        renderInvMenu();
      });
      pillRow.appendChild(pill);
    });
    invMenuGrid.appendChild(pillRow);
    const smokeBtn = document.createElement("button");
    smokeBtn.type = "button";
    smokeBtn.className = "inv-card";
    smokeBtn.style.borderColor = "rgba(250, 204, 21, 0.55)";
    const smokeIcon = document.createElement("span");
    smokeIcon.style.cssText = "font-size:22px;line-height:1;";
    smokeIcon.textContent = "🚬";
    smokeBtn.appendChild(smokeIcon);
    const smokeName = document.createElement("span");
    smokeName.className = "inv-name";
    smokeName.textContent = "담배";
    smokeBtn.appendChild(smokeName);
    smokeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!invMenuOpen || performance.now() - lastConsumableUseAt < 500) return;
      lastConsumableUseAt = performance.now();
      smokeBtn.blur();
      setInvMenuOpen(false);
      triggerSmokePuff();
      relockPointerIfPlaying();
    });
    invMenuGrid.appendChild(smokeBtn);
    const activeIds = new Set(HOTBAR_BLOCKS.map((b) => b.id));
    BLOCK_CATEGORIES.forEach((cat) => {
      if (invCategoryFilter !== "all" && invCategoryFilter !== cat.id) return;
      const blocksInCat = BLOCKS.filter((blk) => !blk.hiddenInInventory && blk.cat === cat.id);
      if (blocksInCat.length === 0) return;
      const title = document.createElement("div");
      title.className = "inv-section-title";
      title.textContent = cat.name;
      invMenuGrid.appendChild(title);
      blocksInCat.forEach((blk) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `inv-card${activeIds.has(blk.id) ? " active" : ""}`;

        const icon = document.createElement("canvas");
        icon.width = 16;
        icon.height = 16;
        icon.className = "inv-icon";
        const ictx = icon.getContext("2d");
        ictx.imageSmoothingEnabled = false;
        const srcCv = previewTexById[blk.id];
        if (srcCv) ictx.drawImage(srcCv, 0, 0, 16, 16);
        btn.appendChild(icon);

        const nm = document.createElement("span");
        nm.className = "inv-name";
        nm.textContent = blk.name;
        btn.appendChild(nm);

        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          selectInventoryBlock(blk.id);
        });
        invMenuGrid.appendChild(btn);
      });
    });
  }

  function setInvMenuOpen(open) {
    invMenuOpen = Boolean(open) && isPlaying && !isChatTyping() && !menuOverlay.classList.contains("open");
    if (!invMenu) return;
    if (invMenuOpen) {
      setPropMenuOpen(false);
      renderInvMenu();
    }
    invMenu.classList.toggle("hidden", !invMenuOpen);
    if (btnHudInv) btnHudInv.classList.toggle("active", invMenuOpen);
    if (invMenuOpen) {
      keys.clear();
      resetTouchInputs();
      cancelHoldDelete();
      if (document.pointerLockElement === canvas && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch (_) {}
      }
    }
  }

  // World 3D Props, Room Swing Doors & Garry's Mod Furniture State
  const PROPS_STORAGE_KEY = "yhih_props_v1";
  const staticPropColliders = [];
  const staticSeats = [];
  const propLights = [];
  const roomDoors = [];
  let placedProps = [];
  let grabbedProp = null;
  let aimedProp = null;
  let aimedSeat = null;
  let aimedDoor = null;
  let sittingSeat = null;
  let propMenuOpen = false;

  // Automatic 10-minute Day / Sunset / Night / Dawn orbit (UTC-synced across all players, + local T override)
  const DAY_NIGHT_HALF_SEC = 600; // 10 min day + 10 min night = 1200s full orbit
  const FULL_DAY_CYCLE_SEC = DAY_NIGHT_HALF_SEC * 2;
  let timeCycleOffsetSec = 0; // 0 = synced with UTC epoch across all clients
  let isNight = false;
  let lastTimePhaseLabel = "";

  function getCycleSec() {
    const raw = (Date.now() / 1000) + timeCycleOffsetSec;
    return ((raw % FULL_DAY_CYCLE_SEC) + FULL_DAY_CYCLE_SEC) % FULL_DAY_CYCLE_SEC;
  }

  const _shadowDir = new THREE.Vector3();
  const _shadowRight = new THREE.Vector3();
  const _shadowUp = new THREE.Vector3();
  const _shadowWorldUp = new THREE.Vector3(0, 1, 0);
  const SHADOW_TEXEL_SIZE = 56 / 1024;
  let lastShadowSunAngle = -999;

  function updateDayNightCycle(force) {
    const cycleSec = getCycleSec();
    const theta = (cycleSec / FULL_DAY_CYCLE_SEC) * Math.PI * 2;
    const sunElev = Math.sin(theta);
    const sunHoriz = Math.cos(theta);
    const isSunsetSide = sunHoriz < 0;

    // Move Sun and opposite Moon along a wide sky arc anchored around player
    profSunSprite.position.set(player.x + sunHoriz * 76, 12 + sunElev * 54, player.z - 28);
    profSunSprite.visible = sunElev > -0.18;
    if (profSunSprite.visible && profSunSprite.material) {
      profSunSprite.material.opacity = Math.min(1, Math.max(0, (sunElev + 0.18) / 0.20));
    }

    const moonElev = -sunElev;
    mugeunMoonSprite.position.set(player.x - sunHoriz * 76, 12 + moonElev * 54, player.z - 28);
    mugeunMoonSprite.visible = moonElev > -0.18;
    if (mugeunMoonSprite.visible && mugeunMoonSprite.material) {
      mugeunMoonSprite.material.opacity = Math.min(1, Math.max(0, (moonElev + 0.18) / 0.20));
    }

    // Update directional light angle only in >= 0.5 deg steps and texel-snap shadow center in light space to stop edge shimmer
    const angStep = Math.PI / 360;
    const quantAngle = Math.round(theta / angStep) * angStep;
    const qElev = Math.sin(quantAngle);
    const qHoriz = Math.cos(quantAngle);
    const qMoonElev = -qElev;
    if (force || Math.abs(quantAngle - lastShadowSunAngle) >= angStep * 0.5) {
      lastShadowSunAngle = quantAngle;
      if (qElev >= 0) {
        _shadowDir.set(qHoriz * 32, Math.max(8, qElev * 42), -14);
      } else {
        _shadowDir.set(-qHoriz * 32, Math.max(10, qMoonElev * 42), -14);
      }
    }
    const dirNorm = _shadowDir.clone().normalize();
    _shadowRight.crossVectors(_shadowWorldUp, dirNorm);
    if (_shadowRight.lengthSq() < 1e-4) _shadowRight.set(1, 0, 0);
    _shadowRight.normalize();
    _shadowUp.crossVectors(dirNorm, _shadowRight).normalize();
    const baseY = Math.max(3, Math.round(player.y));
    const uCoord = Math.round((player.x * _shadowRight.x + baseY * _shadowRight.y + player.z * _shadowRight.z) / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
    const vCoord = Math.round((player.x * _shadowUp.x + baseY * _shadowUp.y + player.z * _shadowUp.z) / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
    const dCoord = player.x * dirNorm.x + baseY * dirNorm.y + player.z * dirNorm.z;
    const tx = _shadowRight.x * uCoord + _shadowUp.x * vCoord + dirNorm.x * dCoord;
    const ty = _shadowRight.y * uCoord + _shadowUp.y * vCoord + dirNorm.y * dCoord;
    const tz = _shadowRight.z * uCoord + _shadowUp.z * vCoord + dirNorm.z * dCoord;
    sunLight.target.position.set(tx, ty, tz);
    sunLight.position.set(tx + _shadowDir.x, ty + _shadowDir.y, tz + _shadowDir.z);
    sunLight.target.updateMatrixWorld();

    // Smoothly blend Sky, Fog, Sunlight, Clouds, and Stars across Day / Sunset / Night / Dawn
    const twiSky = isSunsetSide ? SUNSET_SKY : DAWN_SKY;
    const twiSun = isSunsetSide ? _sunsetSunCol : _dawnSunCol;
    const twiCloud = isSunsetSide ? _sunsetCloudCol : _dawnCloudCol;

    let hemiI, sunI, cloudOp, starsOp;
    if (sunElev >= 0.25) {
      _skyCol.copy(DAY_SKY);
      _sunCol.copy(_daySunCol);
      _cloudCol.copy(_dayCloudCol);
      hemiI = 0.48;
      sunI = 0.62;
      cloudOp = 0.72;
      starsOp = 0;
    } else if (sunElev >= 0.025) {
      const t = (sunElev - 0.025) / 0.225; // 0=peak twilight, 1=day
      _skyCol.copy(twiSky).lerp(DAY_SKY, t);
      _sunCol.copy(twiSun).lerp(_daySunCol, t);
      _cloudCol.copy(twiCloud).lerp(_dayCloudCol, t);
      hemiI = 0.36 + 0.12 * t;
      sunI = 0.42 + 0.20 * t;
      cloudOp = 0.56 + 0.16 * t;
      starsOp = 0;
    } else if (sunElev >= -0.20) {
      const t = (sunElev + 0.20) / 0.225; // 0=night, 1=peak twilight
      _skyCol.copy(NIGHT_SKY).lerp(twiSky, t);
      _sunCol.copy(_nightMoonCol).lerp(twiSun, t);
      _cloudCol.copy(_nightCloudCol).lerp(twiCloud, t);
      hemiI = 0.28 + 0.08 * t;
      sunI = 0.16 + 0.26 * t;
      cloudOp = 0.22 + 0.34 * t;
      starsOp = Math.max(0, Math.min(1, (0.02 - sunElev) / 0.22));
    } else {
      _skyCol.copy(NIGHT_SKY);
      _sunCol.copy(_nightMoonCol);
      _cloudCol.copy(_nightCloudCol);
      hemiI = 0.28;
      sunI = 0.16;
      cloudOp = 0.22;
      starsOp = 1;
    }

    scene.background.copy(_skyCol);
    scene.fog.color.copy(_skyCol);
    const horizonFade = Math.min(1, Math.abs(sunElev) / 0.06);
    hemiLight.intensity = hemiI;
    sunLight.intensity = sunI * horizonFade;
    sunLight.color.copy(_sunCol);
    cloudMat.color.copy(_cloudCol);
    cloudMat.opacity = cloudOp;
    nightStars.visible = starsOp > 0.01;
    if (nightStars.material) nightStars.material.opacity = starsOp;

    const newIsNight = sunElev < -0.05;
    const phaseLabel = sunElev >= 0.20 ? "DAY" : sunElev < -0.16 ? "NIGHT" : isSunsetSide ? "SUNSET" : "DAWN";

    if (force || newIsNight !== isNight || phaseLabel !== lastTimePhaseLabel) {
      isNight = newIsNight;
      lastTimePhaseLabel = phaseLabel;
      if (isNight) {
        scene.userData.__pbrEnvBackup = pbrEnvs.night || null;
        scene.environment = gfxQuality === "low" ? null : (pbrEnvs.night || null);
        if (THREE.ACESFilmicToneMapping) renderer.toneMappingExposure = 0.96;
      } else {
        scene.userData.__pbrEnvBackup = pbrEnvs.day || null;
        scene.environment = gfxQuality === "low" ? null : (pbrEnvs.day || null);
        if (THREE.ACESFilmicToneMapping) renderer.toneMappingExposure = 0.80;
      }
      updatePooledLanternLights(true);
      propLights.forEach((l) => {
        l.intensity = isNight ? 1.65 : 0.35;
      });
      if (hudTimeLabel) hudTimeLabel.textContent = phaseLabel;
      if (btnHudTime) btnHudTime.textContent = `TIME: ${phaseLabel}`;
      if (btnToggleTime) btnToggleTime.textContent = `TIME: ${phaseLabel}`;
    }
  }

  function applyTimeOfDay() {
    updateDayNightCycle(true);
  }

  function advanceTimePhase() {
    const curPhase = lastTimePhaseLabel || "DAY";
    let targetSec = 300;
    if (curPhase === "DAY") targetSec = 600;       // -> SUNSET (theta = PI)
    else if (curPhase === "SUNSET") targetSec = 900; // -> NIGHT (theta = 3PI/2)
    else if (curPhase === "NIGHT") targetSec = 0;    // -> DAWN (theta = 0)
    else targetSec = 300;                            // -> DAY (theta = PI/2)
    timeCycleOffsetSec = targetSec - (Date.now() / 1000);
    updateDayNightCycle(true);
  }

  // Hidden 10-HP Player Health (1 HP regen per 30s, intentionally invisible on HUD)
  const MAX_PLAYER_HP = 10;
  const HP_REGEN_SEC = 30.0;
  const damageVignetteEl = document.getElementById("damage-vignette");
  let playerHp = MAX_PLAYER_HP;
  let hpRegenAccum = 0;
  let hurtFlash = 0;
  let lowHpPulseClock = 0;
  let fallPeakY = 3.0;
  // PvP is opt-in on both sides: hits are only sent while the attacker has PvP on,
  // and only applied while the target has PvP on too.
  let pvpEnabled = false;

  function damagePlayer(amount, fromX, fromZ) {
    if (!isPlaying || !pvpEnabled) return;
    const dmg = Math.max(1, Math.round(amount || 1));
    playerHp = Math.max(0, playerHp - dmg);
    hurtFlash = 1.0;
    playVoxelSfx("hurt");

    if (sittingSeat) {
      toggleSit();
    }
    const dx = player.x - (fromX || 0);
    const dz = player.z - (fromZ || 0);
    const dLen = Math.hypot(dx, dz) || 1;
    player.vx = (dx / dLen) * 5.2;
    player.vz = (dz / dLen) * 5.2;
    player.vy = Math.max(player.vy, 3.6);
    player.onGround = false;

    if (playerHp <= 0) {
      playerHp = MAX_PLAYER_HP;
      hpRegenAccum = 0;
      player.x = 0.0;
      player.y = 3.0;
      player.z = 16.5;
      player.vx = 0;
      player.vy = 0;
      player.vz = 0;
      player.onGround = true;
      fallPeakY = 3.0;
      player.yaw = 0.0;
      player.pitch = -0.04;
      cancelGrabbedProp();
      cancelHoldDelete();
      extinguishCigarette();
      setInvMenuOpen(false);
      setPropMenuOpen(false);
      if (vehicleState.activeVehicle) {
        vehicleState.activeVehicle = "";
        saveVehicleState();
        updateEconomyHud();
      }
      showToast("쓰러졌습니다. 정문 앞에서 다시 시작합니다.");
      sendMove(true);
    }
  }

  function updatePlayerHealth(dt) {
    if (!isPlaying || idleKicked) return;
    if (playerHp < MAX_PLAYER_HP) {
      hpRegenAccum += dt;
      if (hpRegenAccum >= HP_REGEN_SEC) {
        const gained = Math.floor(hpRegenAccum / HP_REGEN_SEC);
        hpRegenAccum -= gained * HP_REGEN_SEC;
        playerHp = Math.min(MAX_PLAYER_HP, playerHp + gained);
      }
    } else {
      hpRegenAccum = 0;
    }

    if (hurtFlash > 0) {
      hurtFlash = Math.max(0, hurtFlash - dt * 2.2);
    }
    lowHpPulseClock += dt;
    if (damageVignetteEl) {
      const lowPulse =
        playerHp <= 3 && isPlaying && pvpEnabled
          ? (0.20 + (3 - playerHp) * 0.08) * (0.55 + 0.45 * Math.sin(lowHpPulseClock * 4.4))
          : 0;
      const op = Math.min(0.92, Math.max(hurtFlash * 0.85, lowPulse));
      damageVignetteEl.style.opacity = op > 0.01 ? op.toFixed(3) : "0";
    }
  }

  // Player Physics & State (Spawn right in front of 311 South Main Entrance or Personal World Meadow)
  const player = {
    x: 0.0,
    y: 3.0,
    z: isPersonalWorld() ? 7.0 : 16.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0.0,
    pitch: -0.04,
    onGround: true,
    radius: 0.28,
    height: 1.72,
    eyeHeight: 1.52
  };

  function getPropAabb(entry) {
    const c = Math.abs(Math.cos(entry.rotY || 0));
    const s = Math.abs(Math.sin(entry.rotY || 0));
    const hx = entry.def.halfX * c + entry.def.halfZ * s;
    const hz = entry.def.halfX * s + entry.def.halfZ * c;
    return {
      minX: entry.x - hx,
      maxX: entry.x + hx,
      minY: entry.y,
      maxY: entry.y + entry.def.height,
      minZ: entry.z - hz,
      maxZ: entry.z + hz
    };
  }

  function collidesAt(px, py, pz) {
    const r = player.radius;
    const minX = Math.floor(px - r);
    const maxX = Math.floor(px + r);
    const minY = Math.floor(py + 0.0005);
    const maxY = Math.floor(py + player.height - 0.0005);
    const minZ = Math.floor(pz - r);
    const maxZ = Math.floor(pz + r);

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          if (getBlockAt(x, y, z) !== null) return true;
        }
      }
    }

    const pMinX = px - r;
    const pMaxX = px + r;
    const pMinY = py + 0.001;
    const pMaxY = py + player.height - 0.001;
    const pMinZ = pz - r;
    const pMaxZ = pz + r;

    if (!isPersonalWorld()) {
      for (let i = 0; i < staticPropColliders.length; i++) {
        const c = staticPropColliders[i];
        if (pMaxX > c.minX && pMinX < c.maxX && pMaxY > c.minY && pMinY < c.maxY && pMaxZ > c.minZ && pMinZ < c.maxZ) {
          return true;
        }
      }
    }
    for (let i = 0; i < placedProps.length; i++) {
      const p = placedProps[i];
      if (grabbedProp && p.id === grabbedProp.id) continue;
      if (p.def && p.def.walkable) continue;
      const c = getPropAabb(p);
      if (pMaxX > c.minX && pMinX < c.maxX && pMaxY > c.minY && pMinY < c.maxY && pMaxZ > c.minZ && pMinZ < c.maxZ) {
        return true;
      }
    }
    if (!isPersonalWorld()) {
      for (let i = 0; i < roomDoors.length; i++) {
        const d = roomDoors[i];
        if (!isDoorBlocking(d)) continue;
        // Let a player already standing inside a closing doorway step out instead of trapping them.
        const curOverlap =
          player.x + r > d.minX && player.x - r < d.maxX &&
          player.y + player.height > d.minY && player.y < d.maxY &&
          player.z + r > d.minZ && player.z - r < d.maxZ;
        if (curOverlap) continue;
        if (pMaxX > d.minX && pMinX < d.maxX && pMaxY > d.minY && pMinY < d.maxY && pMaxZ > d.minZ && pMinZ < d.maxZ) {
          return true;
        }
      }
      for (let i = 0; i < FLOOR_YS.length; i++) {
        const { floor, y0 } = FLOOR_YS[i];
        if (!elevatorBusy && elevatorOpenState[floor] > 0.35) continue;
        // Same escape as room doors: a player already inside the doorway can step out of a closing door.
        const inDoorway =
          player.x + r > -22.0 && player.x - r < -20.0 &&
          player.y + player.height > y0 && player.y < y0 + 2.0 &&
          player.z + r > 2.05 && player.z - r < 2.19;
        if (inDoorway) continue;
        if (pMaxX > -22.0 && pMinX < -20.0 && pMaxY > y0 && pMinY < y0 + 2.0 && pMaxZ > 2.05 && pMinZ < 2.19) {
          return true;
        }
      }
    }
    return false;
  }

  function getLandingSurfaceY(px, nextY, pz) {
    const r = player.radius;
    const minX = Math.floor(px - r);
    const maxX = Math.floor(px + r);
    const minY = Math.floor(nextY + 0.0005);
    const maxY = Math.floor(nextY + player.height - 0.0005);
    const minZ = Math.floor(pz - r);
    const maxZ = Math.floor(pz + r);

    let bestTop = Math.floor(nextY + 0.0005) + 1;
    let found = false;

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          if (getBlockAt(x, y, z) !== null) {
            const top = y + 1;
            if (!found || top > bestTop) {
              bestTop = top;
              found = true;
            }
          }
        }
      }
    }

    const pMinX = px - r;
    const pMaxX = px + r;
    const pMinZ = pz - r;
    const pMaxZ = pz + r;
    const checkList = [];
    if (!isPersonalWorld()) staticPropColliders.forEach((c) => checkList.push(c));
    placedProps.forEach((p) => {
      if (p.def && p.def.walkable) return;
      if (!grabbedProp || p.id !== grabbedProp.id) checkList.push(getPropAabb(p));
    });
    for (let i = 0; i < checkList.length; i++) {
      const c = checkList[i];
      if (pMaxX > c.minX && pMinX < c.maxX && pMaxZ > c.minZ && pMinZ < c.maxZ) {
        if (nextY < c.maxY && c.maxY <= player.y + 0.28) {
          if (!found || c.maxY > bestTop) {
            bestTop = c.maxY;
            found = true;
          }
        }
      }
    }
    return bestTop;
  }

  function canStepUpOntoStair(nx, py, nz) {
    if (collidesAt(nx, py + 1.001, nz)) return false;
    const r = player.radius;
    const minX = Math.floor(nx - r);
    const maxX = Math.floor(nx + r);
    const minZ = Math.floor(nz - r);
    const maxZ = Math.floor(nz + r);
    const footBlockY = Math.floor(py + 0.05);
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (getBlockAt(x, footBlockY, z) === "stairs") return true;
      }
    }
    return false;
  }

  function blockOverlapsPlayer(bx, by, bz) {
    const r = player.radius;
    return (
      bx + 1 > player.x - r &&
      bx < player.x + r &&
      by + 1 > player.y &&
      by < player.y + player.height &&
      bz + 1 > player.z - r &&
      bz < player.z + r
    );
  }

  // Identity, GitHub Auth, Guest Block TTL & Multiplayer State
  const clientId = "c_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const GUEST_SESSION_KEY = "yhih_guest_session_v1";
  let wsAuthTicket = "";
  let googleSignInReady = false;
  const authState = {
    name: "Guest",
    ghLogin: "",
    avatarUrl: "",
    faceUv: "",
    isGuest: true,
    isGoogleVisitor: false,
    guestEmailMasked: "",
    guestAffiliation: "",
    guestOwnerKey: "",
    isHuiyeol: false
  };
  function hasVerifiedAccess() {
    if (OFFLINE_DEV_PREVIEW) return true;
    return Boolean(wsAuthTicket && (!authState.isGuest || authState.isGoogleVisitor));
  }
  // Creative is the only mode; the value is still sent to the server for older clients.
  const gameMode = "creative";
  let adminDestroyMode = false;
  let isFlying = false;
  function canFly() { return gameMode === "creative"; }
  let multiplayerConnected = false;
  const guestPlacedBlocks = new Map();

  function normKey(s) {
    return String(s || "").replace(/[\s_-]+/g, "").toLowerCase();
  }

  function isAdminIdentity(_name, _ghLogin, serverVerifiedAdmin) {
    return Boolean(serverVerifiedAdmin);
  }

  function resolveMemberFaceUv(name, ghLogin) {
    try {
      const custom = localStorage.getItem(CUSTOM_FACE_UV_KEY);
      if (custom) return custom;
    } catch (_) {}
    const core = window.YHIHCore;
    if (core && core.memberLinkCache && core.memberLinkCache.byLogin && ghLogin) {
      const linkedKo = core.memberLinkCache.byLogin[normKey(ghLogin)];
      if (linkedKo && LAB_FACE_UV_BY_KEY[normKey(linkedKo)]) {
        return LAB_FACE_UV_BY_KEY[normKey(linkedKo)];
      }
    }
    return (
      (core && typeof core.lookupFaceUvByName === "function" && (core.lookupFaceUvByName(ghLogin) || core.lookupFaceUvByName(name))) ||
      LAB_FACE_UV_BY_KEY[normKey(ghLogin)] ||
      LAB_FACE_UV_BY_KEY[normKey(name)] ||
      ""
    );
  }

  function renderMemberLinkBox() {
    if (!memberLinkBox) return;
    if (authState.isGuest || !authState.ghLogin) {
      memberLinkBox.classList.add("hidden");
      return;
    }
    const core = window.YHIHCore;
    if (!core || !Array.isArray(core.OFFICIAL_LAB_ROSTER)) {
      memberLinkBox.classList.add("hidden");
      return;
    }
    memberLinkBox.classList.remove("hidden");
    const byLogin = (core.memberLinkCache && core.memberLinkCache.byLogin) || {};
    const byMember = (core.memberLinkCache && core.memberLinkCache.byMember) || {};
    const lk = normKey(authState.ghLogin);
    const linkedName = byLogin[lk] || "";

    if (linkedName) {
      if (memberLinkStatus) {
        memberLinkStatus.textContent = `연구실 멤버 연동 완료: ${linkedName} (@${authState.ghLogin})`;
        memberLinkStatus.style.color = "#0f5c57";
      }
      if (memberLinkForm) memberLinkForm.classList.add("hidden");
    } else {
      if (memberLinkStatus) {
        memberLinkStatus.textContent = "공식 연구실 명단에서 본인 이름을 선택해 1회 연동하세요. (명단 외 등록 불가)";
        memberLinkStatus.style.color = "#b45309";
      }
      if (memberLinkSelect) {
        const prevVal = memberLinkSelect.value;
        memberLinkSelect.innerHTML = "";
        const ph = document.createElement("option");
        ph.value = "";
        ph.textContent = `본인 이름 선택 (공식 명단 ${core.OFFICIAL_LAB_ROSTER.length}명)`;
        memberLinkSelect.appendChild(ph);
        core.OFFICIAL_LAB_ROSTER.forEach((m) => {
          const opt = document.createElement("option");
          opt.value = m.nameKo;
          const owner = byMember[m.nameKo];
          if (owner) {
            opt.disabled = true;
            opt.textContent = `${m.nameKo} (연동됨 @${owner})`;
          } else {
            opt.textContent = `${m.nameKo} (${m.nameEn})`;
          }
          memberLinkSelect.appendChild(opt);
        });
        if (prevVal && !byMember[prevVal]) memberLinkSelect.value = prevVal;
      }
      if (memberLinkForm) memberLinkForm.classList.remove("hidden");
    }

    if (memberAdminUnlinkRow && memberUnlinkSelect) {
      if (authState.isHuiyeol) {
        const selfKey = normKey(authState.ghLogin);
        const linkedEntries = Object.keys(byMember).filter((name) => !selfKey || normKey(byMember[name]) !== selfKey);
        if (linkedEntries.length > 0) {
          memberUnlinkSelect.innerHTML = "";
          const ph = document.createElement("option");
          ph.value = "";
          ph.textContent = `관리자 연동 해제 (${linkedEntries.length}명 연동됨)`;
          memberUnlinkSelect.appendChild(ph);
          linkedEntries.forEach((name) => {
            const opt = document.createElement("option");
            opt.value = name;
            opt.textContent = `${name} ↔ @${byMember[name]}`;
            memberUnlinkSelect.appendChild(opt);
          });
          memberAdminUnlinkRow.classList.remove("hidden");
        } else {
          memberAdminUnlinkRow.classList.add("hidden");
        }
      } else {
        memberAdminUnlinkRow.classList.add("hidden");
      }
    }
    if (memberAdminLogsRow) {
      memberAdminLogsRow.classList.toggle("hidden", !authState.isHuiyeol);
    }
  }

  if (btnMemberLink) {
    btnMemberLink.addEventListener("click", async (e) => {
      e.stopPropagation();
      const core = window.YHIHCore;
      if (!core || !memberLinkSelect) return;
      const chosen = String(memberLinkSelect.value || "").trim();
      if (!chosen) {
        showToast("공식 명단에서 본인 이름을 먼저 선택해 주세요.");
        return;
      }
      const okConfirm = window.confirm(
        `${chosen}님으로 현재 GitHub 계정(@${authState.ghLogin})을 연동할까요?\n연동 후 오등록 해제는 관리자에게 문의해야 합니다.`
      );
      if (!okConfirm) return;
      btnMemberLink.disabled = true;
      btnMemberLink.textContent = "연동 중...";
      let tok = "";
      try {
        tok = localStorage.getItem("dilab_gh_token") || sessionStorage.getItem("dilab_gh_token") || "";
      } catch (_) {}
      const res = await core.submitMemberLink(chosen, tok, "link");
      btnMemberLink.disabled = false;
      btnMemberLink.textContent = "본인 연동";
      if (!res.ok) {
        showToast(res.error || "멤버 연동에 실패했습니다.");
        await core.fetchMemberLinks(true);
        renderMemberLinkBox();
        return;
      }
      setIdentity(chosen, authState.ghLogin, authState.avatarUrl);
      refreshRoomSigns();
      updateRoomHud();
      if (multiplayerConnected) joinRoom();
      showToast(`${chosen}님(@${authState.ghLogin}) 연구실 멤버 연동 완료!`);
    });
  }

  if (btnMemberUnlink) {
    btnMemberUnlink.addEventListener("click", async (e) => {
      e.stopPropagation();
      const core = window.YHIHCore;
      if (!core || !authState.isHuiyeol || !memberUnlinkSelect) return;
      const chosen = String(memberUnlinkSelect.value || "").trim();
      if (!chosen) {
        showToast("연동 해제할 멤버를 선택해 주세요.");
        return;
      }
      if (!window.confirm(`${chosen}님의 GitHub 연동을 해제할까요?`)) return;
      btnMemberUnlink.disabled = true;
      let tok = "";
      try {
        tok = localStorage.getItem("dilab_gh_token") || sessionStorage.getItem("dilab_gh_token") || "";
      } catch (_) {}
      const res = await core.submitMemberLink(chosen, tok, "unlink");
      btnMemberUnlink.disabled = false;
      if (!res.ok) {
        showToast(res.error || "연동 해제 실패");
        return;
      }
      renderMemberLinkBox();
      showToast(`${chosen}님 연동이 해제되었습니다.`);
    });
  }

  if (faceSelectEl) {
    try {
      const savedFace = localStorage.getItem(CUSTOM_FACE_UV_KEY) || "";
      faceSelectEl.value = savedFace;
    } catch (_) {}
    faceSelectEl.addEventListener("change", () => {
      const val = faceSelectEl.value || "";
      try {
        if (val) localStorage.setItem(CUSTOM_FACE_UV_KEY, val);
        else localStorage.removeItem(CUSTOM_FACE_UV_KEY);
      } catch (_) {}
      authState.faceUv = resolveMemberFaceUv(authState.name, authState.ghLogin);
      if (multiplayerConnected) joinRoom();
      showToast(val ? "메타랩 얼굴이 적용되었습니다." : "자동 얼굴 매칭으로 복원되었습니다.");
    });
  }

  function refreshAuthMenuUI() {
    const isSignedIn = !authState.isGuest || authState.isGoogleVisitor;
    if (ghUserName) {
      if (!authState.isGuest) {
        ghUserName.textContent = `${authState.name}${authState.ghLogin ? ` (@${authState.ghLogin})` : ""}`;
      } else if (authState.isGoogleVisitor) {
        ghUserName.textContent = `${authState.name} (게스트)`;
      } else {
        ghUserName.textContent = "311동 디지털 트윈 입장";
      }
    }
    if (ghUserSub) {
      if (!authState.isGuest) {
        ghUserSub.textContent = "GitHub 인증 완료 · 311호 방 배정 · 내 얼굴 아바타 · 영구 건축 가능";
      } else if (authState.isGoogleVisitor) {
        ghUserSub.textContent = `Google 게스트 출입증 발급됨 (${authState.guestEmailMasked || "24시간 유지"}) · 탐험·채팅 가능`;
      } else {
        ghUserSub.textContent = "게스트는 Google 1클릭, 연구실 멤버는 GitHub로 바로 입장";
      }
    }
    if (ghAvatarImg) {
      const picUrl = authState.avatarUrl || authState.faceUv;
      if (isSignedIn && picUrl) {
        ghAvatarImg.src = picUrl;
        ghAvatarImg.classList.remove("hidden");
      } else {
        ghAvatarImg.removeAttribute("src");
        ghAvatarImg.classList.add("hidden");
      }
    }
    if (btnGithubLogin) btnGithubLogin.classList.toggle("hidden", isSignedIn);
    if (btnGithubLogout) btnGithubLogout.classList.toggle("hidden", !isSignedIn);
    if (googleLoginWrap) googleLoginWrap.classList.toggle("hidden", isSignedIn);
    if (authRoleBadge) {
      authRoleBadge.textContent = authState.isHuiyeol
        ? "ADMIN"
        : !authState.isGuest
        ? "MEMBER"
        : authState.isGoogleVisitor
        ? "GUEST"
        : "출입증";
      authRoleBadge.classList.toggle("admin", isSignedIn);
    }
    if (btnPlay) {
      const canEnter = hasVerifiedAccess();
      btnPlay.classList.toggle("is-locked", !canEnter);
      if (hasStartedOnce && menuOverlay && menuOverlay.classList.contains("open") && canEnter) {
        btnPlay.textContent = "계속 탐험하기 (RESUME)";
      } else if (!authState.isGuest && wsAuthTicket) {
        btnPlay.textContent = "311동 입장하기 (GitHub)";
      } else if (authState.isGoogleVisitor && wsAuthTicket) {
        btnPlay.textContent = "311동 입장하기 (게스트)";
      } else {
        btnPlay.textContent = "로그인 후 311동 입장";
      }
    }
    if (!authState.isHuiyeol) adminDestroyMode = false;
    syncAdminDestroyUI();
    renderMemberLinkBox();
  }

  function syncAdminDestroyUI() {
    const show = Boolean(authState.isHuiyeol);
    const label = adminDestroyMode ? "관리자 파괴: ON ⚠" : "관리자 파괴: OFF";
    [btnAdminDestroy, btnMenuAdminDestroy].forEach((btn) => {
      if (!btn) return;
      btn.classList.toggle("hidden", !show);
      btn.textContent = label;
      btn.style.background = adminDestroyMode ? "#9f1239" : "";
      btn.style.color = adminDestroyMode ? "#ffffff" : (btn === btnMenuAdminDestroy ? "#9f1239" : "#fda4af");
    });
  }

  function toggleAdminDestroyMode() {
    if (!authState.isHuiyeol) return;
    adminDestroyMode = !adminDestroyMode;
    syncAdminDestroyUI();
    showToast(
      adminDestroyMode
        ? "관리자 파괴모드 ON — 이제 311동·공원·주차장·가로등 기본 구조물 편집이 가능합니다."
        : "관리자 파괴모드 OFF — 기본 구조물·가로등 안전 잠금이 활성화되었습니다."
    );
  }
  if (btnAdminDestroy) {
    btnAdminDestroy.addEventListener("click", (e) => {
      e.stopPropagation();
      btnAdminDestroy.blur();
      toggleAdminDestroyMode();
    });
  }
  if (btnMenuAdminDestroy) {
    btnMenuAdminDestroy.addEventListener("click", (e) => {
      e.stopPropagation();
      btnMenuAdminDestroy.blur();
      toggleAdminDestroyMode();
    });
  }

  function refreshGameModeUI() {
    // Every flight toggle passes through here; restart fall tracking from the current height.
    fallPeakY = player.y;
    const modeText = isFlying ? "CREATIVE · FLY" : "CREATIVE";
    if (hudModeLabel) hudModeLabel.textContent = modeText;
    if (btnFlyDown) {
      btnFlyDown.classList.toggle("hidden", !isFlying);
      if (!isFlying) {
        touchFlyDownHeld = false;
        btnFlyDown.classList.remove("active");
      }
    }

    raycaster.far = CREATIVE_REACH;
    refreshPvpUI();
    refreshAuthMenuUI();
  }

  function refreshPvpUI() {
    if (!btnHudPvp) return;
    btnHudPvp.textContent = pvpEnabled ? "PvP: ON" : "PvP: OFF";
    btnHudPvp.classList.toggle("active", pvpEnabled);
    btnHudPvp.setAttribute("aria-pressed", pvpEnabled ? "true" : "false");
  }

  function togglePvp() {
    pvpEnabled = !pvpEnabled;
    if (!pvpEnabled) {
      playerHp = MAX_PLAYER_HP;
      hpRegenAccum = 0;
    }
    refreshPvpUI();
    showToast(
      pvpEnabled
        ? "PvP 켜짐: 짱돌·총이 PvP를 켠 다른 플레이어에게 피해를 줍니다."
        : "PvP 꺼짐: 짱돌·총은 효과만 보이고 피해를 주거나 받지 않습니다."
    );
  }

  function setIdentity(nextName, nextGhLogin, nextAvatarUrl, serverIsAdmin) {
    const prevGh = authState.ghLogin;
    const cleanGh = nextGhLogin !== undefined ? String(nextGhLogin || "").trim() : authState.ghLogin;
    const cleanName = cleanGh ? String(nextName || cleanGh).trim().slice(0, 24) : "Guest";
    authState.ghLogin = cleanGh;
    authState.isGuest = !cleanGh;
    if (cleanGh) {
      authState.isGoogleVisitor = false;
      authState.guestEmailMasked = "";
      authState.guestAffiliation = "";
      authState.guestOwnerKey = "";
    }
    authState.name = cleanGh ? cleanName : "Guest";
    if (nextAvatarUrl !== undefined) authState.avatarUrl = cleanGh ? String(nextAvatarUrl || "").trim() : "";
    else if (!cleanGh) authState.avatarUrl = "";
    authState.faceUv = cleanGh ? resolveMemberFaceUv(authState.name, cleanGh) : "";
    const keepPriorAdmin = serverIsAdmin === undefined && Boolean(prevGh && cleanGh && normKey(prevGh) === normKey(cleanGh));
    authState.isHuiyeol = cleanGh ? (keepPriorAdmin ? authState.isHuiyeol : isAdminIdentity(authState.name, cleanGh, serverIsAdmin)) : false;
    try {
      if (cleanGh) localStorage.setItem(PLAYER_NAME_KEY, authState.name);
      else localStorage.removeItem(PLAYER_NAME_KEY);
    } catch (_) {}
    refreshGameModeUI();
    if (typeof fetchLabScheduleIfMember === "function") fetchLabScheduleIfMember(false);
  }

  // Live Chat UI
  function appendChatLine(name, text, color, isSys) {
    if (!chatLogEl) return;
    if (typeof text === "string" && (text.startsWith("[PEBBLE:") || text.startsWith("[COIN_SEND:") || text.startsWith("[UNIQUE_BOUGHT:") || text.startsWith("[VEH:"))) {
      return;
    }
    const line = document.createElement("div");
    line.className = `chat-line${isSys ? " sys" : ""}`;
    if (!isSys) {
      const sender = document.createElement("span");
      sender.className = "chat-sender";
      sender.style.color = color || "#5eead4";
      sender.textContent = name || "Guest";
      line.appendChild(sender);
    }
    line.appendChild(document.createTextNode(String(text || "")));
    chatLogEl.appendChild(line);
    while (chatLogEl.children.length > 24) {
      chatLogEl.removeChild(chatLogEl.firstChild);
    }
    chatLogEl.scrollTop = chatLogEl.scrollHeight;
  }

  // Remote 3D Voxel Avatars
  const remotePlayers = new Map();
  const tempRemoteEmberPos = new THREE.Vector3();

  function makeSpeechBubbleSprite(text) {
    const clean = String(text || "").trim().slice(0, 84);
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 148;
    const ctx = cv.getContext("2d");
    ctx.font = "600 26px 'Noto Sans KR', 'Inter', sans-serif";
    const maxLineW = 430;
    const lines = [];
    let cur = "";
    for (const ch of clean) {
      const test = cur + ch;
      if (ctx.measureText(test).width > maxLineW && cur.length > 0) {
        lines.push(cur);
        cur = ch;
        if (lines.length === 2) break;
      } else {
        cur = test;
      }
    }
    if (lines.length < 2 && cur) lines.push(cur);
    if (lines.length === 2 && clean.length > lines.join("").length) {
      lines[1] = `${lines[1].slice(0, -1)}…`;
    }

    const textW = lines.reduce((mx, ln) => Math.max(mx, ctx.measureText(ln).width), 0);
    const boxW = Math.max(116, Math.min(480, Math.ceil(textW + 44)));
    const boxH = lines.length > 1 ? 88 : 56;
    const x0 = Math.round((cv.width - boxW) * 0.5);
    const y0 = 10;

    ctx.fillStyle = "rgba(248, 250, 252, 0.96)";
    ctx.strokeStyle = "rgba(15, 23, 42, 0.78)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    drawRoundRect(ctx, x0, y0, boxW, boxH, 16);
    ctx.fill();
    ctx.stroke();

    // Pointer triangle
    ctx.beginPath();
    ctx.moveTo(cv.width * 0.5 - 10, y0 + boxH - 1);
    ctx.lineTo(cv.width * 0.5, y0 + boxH + 14);
    ctx.lineTo(cv.width * 0.5 + 10, y0 + boxH - 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (lines.length === 1) {
      ctx.fillText(lines[0], cv.width * 0.5, y0 + boxH * 0.5 + 1);
    } else {
      ctx.fillText(lines[0], cv.width * 0.5, y0 + 27);
      ctx.fillText(lines[1], cv.width * 0.5, y0 + 60);
    }

    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(2.35, 0.68, 1);
    sp.renderOrder = 10;
    return sp;
  }

  function showRemoteSpeechBubble(cid, text) {
    const entry = remotePlayers.get(cid);
    if (!entry || !text) return;
    if (entry.speechSprite) {
      entry.grp.remove(entry.speechSprite);
      if (entry.speechSprite.material) {
        if (entry.speechSprite.material.map) entry.speechSprite.material.map.dispose();
        entry.speechSprite.material.dispose();
      }
      entry.speechSprite = null;
    }
    const sp = makeSpeechBubbleSprite(text);
    sp.position.set(0, 2.74, 0);
    entry.grp.add(sp);
    entry.speechSprite = sp;
    entry.speechExpiresAt = performance.now() + 5500;
  }

  function makeNameTagSprite(name, colorHex, isAdmin) {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 80;
    const ctx = cv.getContext("2d");
    ctx.font = "700 32px 'Noto Sans KR', 'Inter', sans-serif";
    const text = isAdmin ? `★ ${name}` : name;
    const tw = Math.min(440, Math.ceil(ctx.measureText(text).width));
    const pw = Math.max(120, tw + 44);
    const x0 = (cv.width - pw) * 0.5;
    ctx.fillStyle = "rgba(15, 29, 36, 0.86)";
    ctx.beginPath();
    drawRoundRect(ctx, x0, 10, pw, 60, 16);
    ctx.fill();
    ctx.strokeStyle = colorHex || "#2dd4bf";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = isAdmin ? "#fde68a" : "#f8fafc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cv.width * 0.5, 42);

    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(1.85, 0.29, 1);
    return sp;
  }

  const avatarHeadTexLoader = typeof THREE.TextureLoader === "function" ? new THREE.TextureLoader() : null;
  if (avatarHeadTexLoader && typeof avatarHeadTexLoader.setCrossOrigin === "function") {
    avatarHeadTexLoader.setCrossOrigin("anonymous");
  }

  function buildAvatarHeadMaterial(p) {
    const hairColor = "#1e293b";
    const resolvedFaceUv =
      (p && p.faceUv) ||
      (p && p.ghLogin && LAB_FACE_UV_BY_KEY[normKey(p.ghLogin)]) ||
      (p && p.name && LAB_FACE_UV_BY_KEY[normKey(p.name)]) ||
      "";
    if (resolvedFaceUv && avatarHeadTexLoader) {
      const tex = avatarHeadTexLoader.load(resolvedFaceUv);
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      return {
        mat: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.02, envMapIntensity: 0.35 }),
        hasHumanTex: true,
        tex
      };
    }
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 256;
    const ctx = cv.getContext("2d");

    function paintBase() {
      ctx.fillStyle = "#f2d2c0";
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = hairColor;
      ctx.fillRect(0, 0, cv.width, 64);
      ctx.fillRect(0, 0, 146, cv.height);
      ctx.fillRect(cv.width - 146, 0, 146, cv.height);
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(224, 134, 11, 0, Math.PI * 2);
      ctx.arc(288, 134, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7c3b2f";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(256, 152, 16, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }

    paintBase();
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;

    if (p.avatarUrl) {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => {
        paintBase();
        ctx.save();
        ctx.beginPath();
        ctx.arc(256, 142, 74, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(im, 256 - 74, 142 - 74, 148, 148);
        ctx.restore();
        tex.needsUpdate = true;
      };
      im.src = p.avatarUrl;
    }

    return {
      mat: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.68, metalness: 0.02, envMapIntensity: 0.35 }),
      hasHumanTex: Boolean(p.avatarUrl),
      tex
    };
  }

  const avatarShadowGeo = new THREE.PlaneGeometry(0.86, 0.86);
  const avatarShadowMat = (function createAvatarShadowMat() {
    const cv = document.createElement("canvas");
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0.0, "rgba(15, 23, 42, 0.50)");
    g.addColorStop(0.6, "rgba(15, 23, 42, 0.20)");
    g.addColorStop(1.0, "rgba(15, 23, 42, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(cv);
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
  })();

  function createRemoteAvatar(p) {
    const grp = new THREE.Group();
    const shadowQuad = new THREE.Mesh(avatarShadowGeo, avatarShadowMat);
    shadowQuad.rotation.x = -Math.PI * 0.5;
    shadowQuad.position.y = 0.02;
    shadowQuad.userData.isBlobShadow = true;
    shadowQuad.userData.sharedGeo = true;
    shadowQuad.userData.sharedMat = true;
    grp.add(shadowQuad);
    const shirtMat = new THREE.MeshStandardMaterial({ color: p.color || "#0d9488", roughness: 0.8 });
    const coatMat = new THREE.MeshStandardMaterial({ color: "#f1f5f9", roughness: 0.78 });
    const pantMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.88 });
    const skinMat = new THREE.MeshStandardMaterial({ color: "#f2d2c0", roughness: 0.75 });

    const bodyPivot = new THREE.Group();
    bodyPivot.rotation.order = "YXZ";
    grp.add(bodyPivot);

    function makeLeg(xOff) {
      const lg = new THREE.Group();
      lg.position.set(xOff, 0.7, 0);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.24), pantMat);
      mesh.position.y = -0.35;
      lg.add(mesh);
      return lg;
    }
    const legL = makeLeg(-0.13);
    const legR = makeLeg(0.13);
    bodyPivot.add(legL, legR);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.68, 0.28), shirtMat);
    torso.position.y = 1.04;
    bodyPivot.add(torso);

    const coatBack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.66, 0.08), coatMat);
    coatBack.position.set(0, 1.04, 0.12);
    bodyPivot.add(coatBack);

    function makeArm(xOff) {
      const ag = new THREE.Group();
      ag.position.set(xOff, 1.34, 0);
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.20), coatMat);
      sleeve.position.y = -0.26;
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.18), skinMat);
      hand.position.y = -0.58;
      ag.add(sleeve, hand);
      return ag;
    }
    const armL = makeArm(-0.35);
    const armR = makeArm(0.35);
    bodyPivot.add(armL, armR);

    // 3rd-person cigarette & glowing ember for remote smoking players
    const cigGroup = new THREE.Group();
    cigGroup.position.set(0, -0.58, -0.10);
    cigGroup.rotation.set(0.15, 0, 0);
    const cigPaper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.14, 8),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 })
    );
    cigPaper.rotation.x = Math.PI * 0.5;
    cigPaper.position.z = -0.04;
    const cigFilter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0155, 0.0155, 0.045, 8),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.82 })
    );
    cigFilter.rotation.x = Math.PI * 0.5;
    cigFilter.position.z = 0.045;
    const cigEmberMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xff5a1f,
      emissiveIntensity: 0.75,
      roughness: 0.5
    });
    const cigEmber = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0155, 0.0155, 0.018, 8),
      cigEmberMat
    );
    cigEmber.rotation.x = Math.PI * 0.5;
    cigEmber.position.z = -0.115;
    const cigEmberTip = new THREE.Object3D();
    cigEmberTip.position.set(0, 0, -0.13);
    cigGroup.add(cigPaper, cigFilter, cigEmber, cigEmberTip);
    cigGroup.visible = Boolean(p.smoking);
    armR.add(cigGroup);

    const headGrp = new THREE.Group();
    headGrp.position.y = 1.66;
    const headVisual = buildAvatarHeadMaterial(p);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.285, 24, 18), headVisual.mat);
    head.rotation.y = Math.PI * 0.5;
    head.scale.set(0.86, 0.94, 0.86);
    headGrp.add(head);
    bodyPivot.add(headGrp);

    const tag = makeNameTagSprite(p.name || "Guest", p.color, Boolean(p.isHuiyeol));
    tag.position.set(0, 2.26, 0);
    grp.add(tag);

    const vehicleMount = new THREE.Group();
    bodyPivot.add(vehicleMount);

    grp.position.set(p.x || 0, p.y || 3, p.z || 0);
    applyPropShadowFlags(grp);
    scene.add(grp);
    const createdEntry = {
      data: p,
      grp,
      bodyPivot,
      vehicleMount,
      vehicleId: "",
      vehFlameAccum: 0,
      head,
      headMat: headVisual.mat,
      headTex: headVisual.tex,
      legL,
      legR,
      armL,
      armR,
      cigGroup,
      cigPaper,
      cigFilter,
      cigEmberMat,
      cigEmberTip,
      smokeStyle: "",
      smokeWispAccum: 0,
      smokePuffPhase: -1,
      smokeExhaledCount: 0,
      hitFlashMats: [shirtMat, coatMat, pantMat, skinMat, headVisual.mat],
      hitTimer: 0,
      punchTimer: 0,
      speechSprite: null,
      speechExpiresAt: 0,
      tag,
      walkPhase: 0,
      targetPos: new THREE.Vector3(p.x || 0, p.y || 3, p.z || 0),
      targetYaw: p.yaw || 0,
      lastSeenAt: performance.now()
    };
    if (p.vehicle) setRemoteAvatarVehicle(createdEntry, p.vehicle);
    applyRemoteSmokeStyle(createdEntry, p.smokeStyle);
    return createdEntry;
  }

  // Held-piece look per smoking style. Players from older clients send no style and stay classic.
  const REMOTE_SMOKE_LOOKS = {
    classic: { paper: 0xf8fafc, filter: 0xd97706, ember: 0xf97316, glow: 0xff5a1f, girth: 1 },
    slim: { paper: 0xf8fafc, filter: 0x0f766e, ember: 0xf97316, glow: 0xff5a1f, girth: 0.7 },
    vape: { paper: 0x334155, filter: 0x1e293b, ember: 0x0f766e, glow: 0x2dd4bf, girth: 1.15 }
  };
  function applyRemoteSmokeStyle(entry, style) {
    const key = Object.prototype.hasOwnProperty.call(REMOTE_SMOKE_LOOKS, style) ? style : "classic";
    if (!entry || entry.smokeStyle === key) return;
    entry.smokeStyle = key;
    const look = REMOTE_SMOKE_LOOKS[key];
    entry.cigPaper.material.color.setHex(look.paper);
    entry.cigFilter.material.color.setHex(look.filter);
    entry.cigEmberMat.color.setHex(look.ember);
    entry.cigEmberMat.emissive.setHex(look.glow);
    entry.cigGroup.scale.set(look.girth, look.girth, 1);
  }

  function buildRemoteVehicleGroup(vehId) {
    const g = new THREE.Group();
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.25 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.7 });
    if (vehId === "bike") {
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.42, metalness: 0.45 });
      const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 14);
      const wFront = new THREE.Mesh(wheelGeo, darkMat);
      wFront.rotation.z = Math.PI * 0.5;
      wFront.position.set(0, 0.28, -0.58);
      const wBack = new THREE.Mesh(wheelGeo, darkMat);
      wBack.rotation.z = Math.PI * 0.5;
      wBack.position.set(0, 0.28, 0.52);
      const barTop = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.85), frameMat);
      barTop.position.set(0, 0.62, -0.04);
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.08), frameMat);
      fork.position.set(0, 0.55, -0.46);
      fork.rotation.x = 0.26;
      const seatPost = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.46, 0.07), frameMat);
      seatPost.position.set(0, 0.52, 0.24);
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.28), darkMat);
      saddle.position.set(0, 0.76, 0.24);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.06), metalMat);
      handle.position.set(0, 0.86, -0.54);
      g.add(wFront, wBack, barTop, fork, seatPost, saddle, handle);
    } else if (vehId === "scooter") {
      const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.35 });
      const lightMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.85, roughness: 0.25 });
      const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.09, 12);
      const wFront = new THREE.Mesh(wheelGeo, darkMat);
      wFront.rotation.z = Math.PI * 0.5;
      wFront.position.set(0, 0.14, -0.52);
      const wBack = new THREE.Mesh(wheelGeo, darkMat);
      wBack.rotation.z = Math.PI * 0.5;
      wBack.position.set(0, 0.14, 0.44);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.96), deckMat);
      deck.position.set(0, 0.18, -0.04);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.98, 10), metalMat);
      stem.position.set(0, 0.65, -0.46);
      stem.rotation.x = 0.14;
      const tbar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.055), darkMat);
      tbar.position.set(0, 1.12, -0.52);
      const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.06), lightMat);
      headlight.position.set(0, 1.04, -0.56);
      g.add(wFront, wBack, deck, stem, tbar, headlight);
    } else if (vehId === "rocket_chair") {
      const seatMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.35 });
      const glowMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xff5a1f, emissiveIntensity: 1.15, roughness: 0.25 });
      const baseHub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.38, 10), metalMat);
      baseHub.position.set(0, 0.24, 0);
      const baseCross1 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.08), darkMat);
      baseCross1.position.set(0, 0.09, 0);
      const baseCross2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.62), darkMat);
      baseCross2.position.set(0, 0.09, 0);
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.54), seatMat);
      cushion.position.set(0, 0.46, 0.02);
      const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.72, 0.1), seatMat);
      backrest.position.set(0, 0.84, 0.28);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.64, 0.115), accentMat);
      stripe.position.set(0, 0.84, 0.285);
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.44), darkMat);
      armL.position.set(-0.31, 0.68, 0.02);
      const armR = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.44), darkMat);
      armR.position.set(0.31, 0.68, 0.02);
      const tankGeo = new THREE.CylinderGeometry(0.1, 0.11, 0.54, 12);
      const nozzleGeo = new THREE.CylinderGeometry(0.07, 0.11, 0.14, 10);
      [-0.17, 0.17].forEach((ox) => {
        const tank = new THREE.Mesh(tankGeo, metalMat);
        tank.rotation.x = Math.PI * 0.5;
        tank.position.set(ox, 0.76, 0.54);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.12), accentMat);
        cap.position.set(ox, 0.76, 0.36);
        const nozzle = new THREE.Mesh(nozzleGeo, glowMat);
        nozzle.rotation.x = Math.PI * 0.5;
        nozzle.position.set(ox, 0.76, 0.84);
        g.add(tank, cap, nozzle);
      });
      g.add(baseHub, baseCross1, baseCross2, cushion, backrest, stripe, armL, armR);
    }
    return g;
  }

  function setRemoteAvatarVehicle(entry, vehId) {
    if (!entry || !entry.vehicleMount) return;
    const nextId = (vehId === "kart" || vehId === "bike" || vehId === "scooter" || vehId === "rocket_chair") ? vehId : "";
    if (entry.vehicleId === nextId) return;
    while (entry.vehicleMount.children.length > 0) {
      const child = entry.vehicleMount.children[0];
      entry.vehicleMount.remove(child);
      child.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === "function") obj.geometry.dispose();
        if (obj.material && typeof obj.material.dispose === "function") obj.material.dispose();
      });
    }
    entry.vehicleId = nextId;
    if (nextId === "kart" && window.YHIHAvatar && typeof window.YHIHAvatar.buildVehicleMesh === "function") {
      const kg = window.YHIHAvatar.buildVehicleMesh("kart");
      kg.rotation.y = Math.PI;
      entry.vehicleMount.add(kg);
    } else if (nextId) {
      entry.vehicleMount.add(buildRemoteVehicleGroup(nextId));
    }
  }

  // Local Player 3rd-Person Camera (0: 1st-person, 1: 3rd-person back, 2: 3rd-person front selfie)
  let cameraViewMode = 0;
  let localPlayerAvatar = null;
  let localAvatarSig = "";
  let localWalkPhase = 0;

  function disposeAvatarGroup(entry) {
    if (!entry) return;
    if (entry.grp) scene.remove(entry.grp);
    if (entry.headTex && typeof entry.headTex.dispose === "function") entry.headTex.dispose();
    if (entry.headMat && typeof entry.headMat.dispose === "function") entry.headMat.dispose();
    if (entry.tag && entry.tag.material) {
      if (entry.tag.material.map) entry.tag.material.map.dispose();
      entry.tag.material.dispose();
    }
    if (entry.speechSprite && entry.speechSprite.material) {
      if (entry.speechSprite.material.map) entry.speechSprite.material.map.dispose();
      entry.speechSprite.material.dispose();
    }
    if (entry.grp) {
      const disposedMats = new Set();
      entry.grp.traverse((obj) => {
        if (!obj.userData.sharedGeo && obj.geometry && typeof obj.geometry.dispose === "function") obj.geometry.dispose();
        if (!obj.userData.sharedMat && obj.material && obj !== entry.tag && obj !== entry.speechSprite && !Array.isArray(obj.material) && !disposedMats.has(obj.material)) {
          disposedMats.add(obj.material);
          if (typeof obj.material.dispose === "function") obj.material.dispose();
        }
      });
    }
  }

  function disposeLocalPlayerAvatar() {
    if (!localPlayerAvatar) return;
    disposeAvatarGroup(localPlayerAvatar);
    localPlayerAvatar = null;
    localAvatarSig = "";
  }

  function ensureLocalPlayerAvatar() {
    const sig = `${authState.name}|${authState.ghLogin}|${authState.avatarUrl}|${authState.faceUv}|${authState.isHuiyeol ? 1 : 0}`;
    if (localPlayerAvatar && localAvatarSig === sig) return localPlayerAvatar;
    disposeLocalPlayerAvatar();
    localPlayerAvatar = createRemoteAvatar({
      cid: clientId,
      name: authState.name || "Guest",
      ghLogin: authState.ghLogin || "",
      avatarUrl: authState.avatarUrl || "",
      faceUv: authState.faceUv || "",
      isHuiyeol: authState.isHuiyeol,
      color: "#0d9488",
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      smokeStyle: activeSmokeStyle
    });
    localPlayerAvatar.grp.visible = cameraViewMode !== 0;
    localAvatarSig = sig;
    return localPlayerAvatar;
  }

  function syncCameraModeButton() {
    if (!btnHudCam) return;
    const labels = ["시점: 1인칭", "시점: 3인칭(뒤)", "시점: 3인칭(앞)"];
    btnHudCam.textContent = labels[cameraViewMode] || labels[0];
    btnHudCam.classList.toggle("active", cameraViewMode !== 0);
  }

  function cycleCameraViewMode() {
    cameraViewMode = (cameraViewMode + 1) % 3;
    if (cameraViewMode !== 0) ensureLocalPlayerAvatar();
    if (localPlayerAvatar) localPlayerAvatar.grp.visible = cameraViewMode !== 0;
    if (heldMesh) heldMesh.visible = shouldShowHeldMesh();
    syncCameraModeButton();
    const names = ["1인칭 시점", "3인칭 뒷모습 시점", "3인칭 앞모습 시점 (내 얼굴 보기)"];
    showToast(`${names[cameraViewMode]} (F5 / K 전환)`);
  }

  if (btnHudCam) {
    btnHudCam.addEventListener("click", (e) => {
      e.stopPropagation();
      btnHudCam.blur();
      cycleCameraViewMode();
    });
  }

  function applyLocalCameraAndAvatar(bobY, dt, isMoving, sprint) {
    // Scenic Aerial Drone Orbit Camera over Building 311 while initial title menu is open
    if (!isPlaying && !hasStartedOnce && menuOverlay && menuOverlay.classList.contains("open")) {
      if (localPlayerAvatar) localPlayerAvatar.grp.visible = false;
      if (heldMesh) heldMesh.visible = false;
      const ang = performance.now() * 0.00014 + 0.55;
      if (isPersonalWorld()) {
        camera.position.set(Math.sin(ang) * 16.5, 8.8, 6.0 + Math.cos(ang) * 16.5);
        camera.lookAt(0, 3.2, 6.0);
      } else {
        camera.position.set(Math.sin(ang) * 34.0, 16.5 + Math.sin(ang * 0.7) * 2.0, Math.cos(ang) * 34.0);
        camera.lookAt(0, 7.5, 0);
      }
      return;
    }
    if (cameraViewMode === 0) {
      if (localPlayerAvatar) localPlayerAvatar.grp.visible = false;
      if (heldMesh) heldMesh.visible = shouldShowHeldMesh();
      camera.position.set(player.x, player.y + player.eyeHeight + bobY, player.z);
      camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
      return;
    }

    const av = ensureLocalPlayerAvatar();
    av.grp.visible = true;
    if (heldMesh) heldMesh.visible = false;

    av.grp.position.set(player.x, player.y, player.z);
    av.bodyPivot.rotation.y = player.yaw;

    const actVeh = vehicleState.activeVehicle || "";
    setRemoteAvatarVehicle(av, actVeh);
    const isSit = Boolean(sittingSeat);
    // While lit, updateSmokingAnimation() poses the right arm after this function runs.
    if (av.cigGroup) {
      av.cigGroup.visible = smokeSession.lit;
      applyRemoteSmokeStyle(av, activeSmokeStyle);
    }
    if (!smokeSession.lit) av.armR.rotation.z = 0;

    if (actVeh === "rocket_chair" || actVeh === "kart") {
      av.bodyPivot.position.y = actVeh === "kart" ? 0.10 : 0.22;
      av.legL.rotation.x = -1.25;
      av.legR.rotation.x = -1.25;
      av.armL.rotation.x = -0.55;
      if (!smokeSession.lit) av.armR.rotation.x = -0.55;
    } else if (actVeh === "scooter") {
      av.bodyPivot.position.y = 0.14;
      av.legL.rotation.x = 0;
      av.legR.rotation.x = 0;
      av.armL.rotation.x = -0.85;
      if (!smokeSession.lit) av.armR.rotation.x = -0.85;
    } else if (actVeh === "bike") {
      av.bodyPivot.position.y = 0.24;
      av.armL.rotation.x = -0.75;
      if (!smokeSession.lit) av.armR.rotation.x = -0.75;
      if (isMoving) {
        localWalkPhase += dt * 14;
        const sw = Math.sin(localWalkPhase) * 0.45;
        av.legL.rotation.x = -0.85 + sw;
        av.legR.rotation.x = -0.85 - sw;
      } else {
        av.legL.rotation.x = -0.85;
        av.legR.rotation.x = -0.85;
      }
    } else if (isSit) {
      av.bodyPivot.position.y = 0;
      av.legL.rotation.x = -1.25;
      av.legR.rotation.x = -1.25;
      av.armL.rotation.x = 0;
      if (!smokeSession.lit) av.armR.rotation.x = 0;
    } else if (isMoving) {
      av.bodyPivot.position.y = 0;
      localWalkPhase += dt * (sprint ? 14 : 11);
      const sw = Math.sin(localWalkPhase) * 0.6;
      av.legL.rotation.x = sw;
      av.legR.rotation.x = -sw;
      av.armL.rotation.x = -sw * 0.7;
      if (!smokeSession.lit) av.armR.rotation.x = sw * 0.7;
    } else {
      av.bodyPivot.position.y = 0;
      av.legL.rotation.x *= 0.82;
      av.legR.rotation.x *= 0.82;
      av.armL.rotation.x *= 0.82;
      if (!smokeSession.lit) av.armR.rotation.x *= 0.82;
    }

    // Wall-safe spring-arm raymarch so camera never clips inside walls
    const pivotX = player.x;
    const pivotY = player.y + 1.50;
    const pivotZ = player.z;
    const isFront = cameraViewMode === 2;
    const maxDist = isFront ? 3.1 : 3.5;
    const sinY = Math.sin(player.yaw);
    const cosY = Math.cos(player.yaw);
    const cosP = Math.cos(player.pitch);
    const sinP = Math.sin(player.pitch);

    const dirX = isFront ? -sinY * cosP : sinY * cosP;
    const dirY = isFront ? Math.max(-0.45, Math.min(0.65, sinP * 0.65 + 0.08)) : Math.max(-0.35, Math.min(0.85, -sinP + 0.14));
    const dirZ = isFront ? -cosY * cosP : cosY * cosP;
    const dLen = Math.hypot(dirX, dirY, dirZ) || 1;
    const ux = dirX / dLen;
    const uy = dirY / dLen;
    const uz = dirZ / dLen;

    let safeDist = maxDist;
    for (let t = 0.45; t <= maxDist; t += 0.16) {
      const tx = pivotX + ux * t;
      const ty = pivotY + uy * t;
      const tz = pivotZ + uz * t;
      if (getBlockAt(Math.floor(tx), Math.floor(ty), Math.floor(tz)) !== null) {
        safeDist = Math.max(0.55, t - 0.34);
        break;
      }
    }

    camera.position.set(pivotX + ux * safeDist, pivotY + uy * safeDist, pivotZ + uz * safeDist);
    camera.lookAt(pivotX, player.y + 1.44, pivotZ);
  }

  function removeRemoteAvatar(cid) {
    const entry = remotePlayers.get(cid);
    if (!entry) return;
    disposeAvatarGroup(entry);
    remotePlayers.delete(cid);
    updateOnlineCountUI();
  }

  function upsertRemoteAvatar(p) {
    if (!p || !p.cid || p.cid === clientId) return;
    if (!authState.isGuest && authState.ghLogin && p.ghLogin && normKey(p.ghLogin) === normKey(authState.ghLogin)) {
      return;
    }
    if (p.ghLogin) {
      const targetGh = normKey(p.ghLogin);
      Array.from(remotePlayers.entries()).forEach(([oldCid, oldEntry]) => {
        if (oldCid !== p.cid && oldEntry.data && oldEntry.data.ghLogin && normKey(oldEntry.data.ghLogin) === targetGh) {
          removeRemoteAvatar(oldCid);
        }
      });
    }
    let entry = remotePlayers.get(p.cid);
    if (!entry) {
      entry = createRemoteAvatar(p);
      remotePlayers.set(p.cid, entry);
      updateOnlineCountUI();
    } else {
      entry.lastSeenAt = performance.now();
      if (entry.data.name !== p.name || entry.data.isHuiyeol !== p.isHuiyeol) {
        entry.grp.remove(entry.tag);
        if (entry.tag.material) {
          if (entry.tag.material.map) entry.tag.material.map.dispose();
          entry.tag.material.dispose();
        }
        entry.tag = makeNameTagSprite(p.name || "Guest", p.color, Boolean(p.isHuiyeol));
        entry.tag.position.set(0, 2.26, 0);
        entry.grp.add(entry.tag);
      }
      if (entry.data.faceUv !== p.faceUv || entry.data.avatarUrl !== p.avatarUrl) {
        if (entry.headTex && typeof entry.headTex.dispose === "function") entry.headTex.dispose();
        if (entry.headMat && typeof entry.headMat.dispose === "function") entry.headMat.dispose();
        const hv = buildAvatarHeadMaterial(p);
        entry.head.material = hv.mat;
        entry.headMat = hv.mat;
        entry.headTex = hv.tex;
        if (entry.hitFlashMats && entry.hitFlashMats.length > 0) {
          entry.hitFlashMats[entry.hitFlashMats.length - 1] = hv.mat;
        }
      }
      entry.data = p;
      entry.targetPos.set(p.x, p.y, p.z);
      entry.targetYaw = p.yaw || 0;
      applyRemoteSmokeStyle(entry, p.smokeStyle);
      if (typeof p.vehicle === "string") {
        setRemoteAvatarVehicle(entry, p.vehicle);
      }
    }
  }

  function updateOnlineCountUI() {
    onlinePlayerCount = remotePlayers.size + 1;
    updateAdaptiveQuality(false);
    // Player join/leave both land here, so the lobby board's online count stays current.
    refreshLobbyDirectoryBoard();
    if (!hudOnline) return;
    hudOnline.textContent = multiplayerConnected ? `ONLINE: ${onlinePlayerCount}명` : "ONLINE: 연결 중...";
  }

  // Fast 3D Voxel DDA Raymarch Targeting (zero matrix/chunk raycast overhead)
  const raycaster = new THREE.Raycaster();
  raycaster.far = CREATIVE_REACH;
  const centerVec = new THREE.Vector2(0, 0);
  const tempDdaPos = new THREE.Vector3();
  const tempDdaDir = new THREE.Vector3();
  let currentHit = null;
  let lastTargetBadgeText = "";

  function updateTargetBlock() {
    if (menuOverlay.classList.contains("open") || isChatTyping()) {
      highlightMesh.visible = false;
      targetBadge.classList.remove("visible");
      lastTargetBadgeText = "";
      currentHit = null;
      return;
    }

    const maxDist = CREATIVE_REACH;
    camera.getWorldPosition(tempDdaPos);
    camera.getWorldDirection(tempDdaDir);

    const ox = tempDdaPos.x;
    const oy = tempDdaPos.y;
    const oz = tempDdaPos.z;
    const dx = tempDdaDir.x;
    const dy = tempDdaDir.y;
    const dz = tempDdaDir.z;

    let vx = Math.floor(ox);
    let vy = Math.floor(oy);
    let vz = Math.floor(oz);

    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;

    const tDeltaX = dx === 0 ? 1e9 : Math.abs(1 / dx);
    const tDeltaY = dy === 0 ? 1e9 : Math.abs(1 / dy);
    const tDeltaZ = dz === 0 ? 1e9 : Math.abs(1 / dz);

    let tMaxX = dx === 0 ? 1e9 : (dx > 0 ? vx + 1 - ox : ox - vx) * tDeltaX;
    let tMaxY = dy === 0 ? 1e9 : (dy > 0 ? vy + 1 - oy : oy - vy) * tDeltaY;
    let tMaxZ = dz === 0 ? 1e9 : (dz > 0 ? vz + 1 - oz : oz - vz) * tDeltaZ;

    let t = 0;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let hitBlock = null;

    for (let iter = 0; iter < 32; iter++) {
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        t = tMaxX;
        tMaxX += tDeltaX;
        vx += stepX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        t = tMaxY;
        tMaxY += tDeltaY;
        vy += stepY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        t = tMaxZ;
        tMaxZ += tDeltaZ;
        vz += stepZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (t > maxDist) break;
      const bid = getBlockAt(vx, vy, vz);
      if (bid) {
        hitBlock = bid;
        break;
      }
    }

    if (hitBlock) {
      currentHit = {
        bx: vx,
        by: vy,
        bz: vz,
        nx,
        ny,
        nz,
        dist: t,
        px: ox + dx * t,
        pz: oz + dz * t,
        blockId: hitBlock
      };
      highlightMesh.position.set(vx + 0.5, vy + 0.5, vz + 0.5);
      highlightMesh.visible = true;
      const bInfo = BLOCK_BY_ID[hitBlock];
      const nextText = `${bInfo ? bInfo.name : hitBlock} [${vx}, ${vy}, ${vz}]`;
      if (nextText !== lastTargetBadgeText) {
        lastTargetBadgeText = nextText;
        targetBadge.textContent = nextText;
      }
      targetBadge.classList.add("visible");
      return;
    }

    highlightMesh.visible = false;
    targetBadge.classList.remove("visible");
    lastTargetBadgeText = "";
    currentHit = null;
  }

  function disposePropGroup(group) {
    if (!group) return;
    const disposedTex = new Set();
    const disposeMat = (m) => {
      if (!m || (m.userData && m.userData.sharedPropMat)) return;
      if (m.map && typeof m.map.dispose === "function" && !disposedTex.has(m.map)) {
        disposedTex.add(m.map);
        m.map.dispose();
      }
      if (typeof m.dispose === "function") m.dispose();
    };
    group.traverse((obj) => {
      if (
        obj.isMesh &&
        obj.geometry &&
        !(obj.geometry.userData && obj.geometry.userData.sharedPropGeo) &&
        typeof obj.geometry.dispose === "function"
      ) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(disposeMat);
        else disposeMat(obj.material);
      }
    });
    if (group.userData && group.userData.screenTex && typeof group.userData.screenTex.dispose === "function" && !disposedTex.has(group.userData.screenTex)) {
      disposedTex.add(group.userData.screenTex);
      group.userData.screenTex.dispose();
    }
  }

  // =========================================================================
  // 3D Smoking Pavilion + Garry's Mod Furniture System (Sit/Spawn/Move/Rotate/Del)
  // =========================================================================
  const propImageCache = new Map();
  const propImageInflight = new Map();

  function applyResolvedPropImage(hash, dataUrl) {
    if (!hash || !dataUrl) return;
    propImageCache.set(hash, dataUrl);
    for (let i = 0; i < placedProps.length; i++) {
      const p = placedProps[i];
      if (!p.meta || p.meta.screenImageHash !== hash) continue;
      if (p.meta.screenImage !== dataUrl) {
        p.meta.screenImage = dataUrl;
        if (window.YHIHProps && window.YHIHProps.updateSamtanbymeScreen) {
          window.YHIHProps.updateSamtanbymeScreen(p.group, p.meta);
        }
      }
    }
    if (activeSamtanProp && !activeSamtanImgTouched && activeSamtanProp.meta && activeSamtanProp.meta.screenImageHash === hash) {
      activeSamtanImgData = dataUrl;
      if (samtanPreviewImg) {
        samtanPreviewImg.src = dataUrl;
        samtanPreviewImg.classList.remove("hidden");
      }
      if (samtanImgStatus) samtanImgStatus.textContent = "사진 첨부됨";
    }
  }

  function hydratePropScreenImage(entry) {
    if (!entry || !entry.meta) return;
    const hash = typeof entry.meta.screenImageHash === "string" ? entry.meta.screenImageHash : "";
    if (entry.meta.screenImage) {
      if (hash) propImageCache.set(hash, entry.meta.screenImage);
      return;
    }
    if (!hash) return;
    const cached = propImageCache.get(hash);
    if (cached) {
      entry.meta.screenImage = cached;
      if (window.YHIHProps && window.YHIHProps.updateSamtanbymeScreen) {
        window.YHIHProps.updateSamtanbymeScreen(entry.group, entry.meta);
      }
      return;
    }
    if (!MP_WORKER_ORIGIN || propImageInflight.has(hash)) return;
    const url = `${MP_WORKER_ORIGIN}/api/prop-image?world=${encodeURIComponent(currentWorldId)}&hash=${encodeURIComponent(hash)}`;
    const req = fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (body && body.ok && typeof body.data === "string" && body.data) {
          applyResolvedPropImage(hash, body.data);
        }
      })
      .catch(() => {})
      .finally(() => {
        propImageInflight.delete(hash);
      });
    propImageInflight.set(hash, req);
  }

  function savePlacedProps() {
    try {
      const data = placedProps.map((p) => {
        let meta = p.meta || undefined;
        if (meta && meta.screenImageHash && meta.screenImage && meta.screenImage.startsWith("data:image/")) {
          meta = {
            screenTitle: meta.screenTitle || "",
            screenText: meta.screenText || "",
            screenImageHash: meta.screenImageHash
          };
        }
        return {
          id: p.id,
          typeId: p.typeId,
          x: p.x,
          y: p.y,
          z: p.z,
          rotY: p.rotY,
          ownerKey: p.ownerKey || "",
          meta
        };
      });
      localStorage.setItem(`${PROPS_STORAGE_KEY}_${currentWorldId}`, JSON.stringify(data));
    } catch (_) {}
  }

  function addPropInstanceFromData(rec) {
    if (!window.YHIHProps || !window.YHIHProps.createCatalogProp) return null;
    const hydratedMeta = rec.meta ? Object.assign({}, rec.meta) : undefined;
    if (hydratedMeta && !hydratedMeta.screenImage && hydratedMeta.screenImageHash && propImageCache.has(hydratedMeta.screenImageHash)) {
      hydratedMeta.screenImage = propImageCache.get(hydratedMeta.screenImageHash);
    }
    const built = window.YHIHProps.createCatalogProp(rec.typeId, hydratedMeta);
    if (!built) return null;
    const entry = {
      id: rec.id || `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      typeId: rec.typeId,
      x: rec.x,
      y: rec.y,
      z: rec.z,
      rotY: rec.rotY || 0,
      ownerKey: rec.ownerKey || "",
      meta: hydratedMeta,
      group: built.group,
      def: built.def,
      light: built.light || null
    };
    entry.group.position.set(entry.x, entry.y, entry.z);
    entry.group.rotation.y = entry.rotY;
    entry.group.traverse((obj) => {
      if (obj.isMesh) obj.userData.propInstanceId = entry.id;
    });
    applyPropShadowFlags(entry.group);
    scene.add(entry.group);
    if (entry.light) {
      entry.light.intensity = isNight ? 1.65 : 0.35;
      propLights.push(entry.light);
    }
    placedProps.push(entry);
    hydratePropScreenImage(entry);
    return entry;
  }

  const roomNameplates = new Map();
  const nameplateGeo = new THREE.PlaneGeometry(0.60, 0.225);
  // Lobby directory board (built in buildLabAmenities); null until then and in personal worlds.
  let lobbyBoard = null;

  function getRoomOccupantNames(info) {
    if (!info || !info.ownerKey) return [];
    const names = [info.owner || info.ownerKey];
    if (Array.isArray(info.roommates)) {
      info.roommates.forEach((rm) => names.push(rm.memberName || rm.memberKey || "룸메이트"));
    }
    return names;
  }

  function drawRoomNameplate(cv, roomId, names) {
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    drawRoundRect(ctx, 4, 4, cv.width - 8, cv.height - 8, 10);
    ctx.fill();
    ctx.strokeStyle = names.length ? "#2dd4bf" : "#94a3b8";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "800 30px 'Noto Sans KR', 'JetBrains Mono', sans-serif";
    ctx.fillText(`${roomId}호`, cv.width * 0.5, 30);
    let line = "비어 있음 · C로 배정";
    if (names.length === 1) line = names[0];
    else if (names.length === 2) line = `${names[0]} · ${names[1]}`;
    else if (names.length > 2) line = `${names[0]} 외 ${names.length - 1}명`;
    ctx.fillStyle = names.length ? "#99f6e4" : "#cbd5e1";
    ctx.font = "600 24px 'Noto Sans KR', sans-serif";
    ctx.fillText(line, cv.width * 0.5, 68, cv.width - 24);
  }

  function refreshRoomDoorNameplates() {
    ROOMS_META.forEach((r) => {
      const rec = roomNameplates.get(r.id);
      if (!rec) return;
      const names = getRoomOccupantNames(roomAssignments[r.id]);
      const sig = names.join("|");
      if (sig === rec.sig) return;
      rec.sig = sig;
      drawRoomNameplate(rec.cv, r.id, names);
      rec.tex.needsUpdate = true;
    });
  }

  function buildRoomDoors() {
    const doorWoodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.65, metalness: 0.04 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.38, metalness: 0.58, envMapIntensity: 1.1 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xbfe7fb,
      transparent: true,
      opacity: 0.58,
      roughness: 0.1,
      metalness: 0.15,
      envMapIntensity: 1.35
    });
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.22, metalness: 0.88, envMapIntensity: 1.3 });

    ROOMS_META.forEach((r) => {
      const isNorth = r.z0 < 0;
      const hingeX = r.x0 + 5.0;
      const hingeY = r.y0;
      const hingeZ = isNorth ? -1.06 : 2.06;

      const pivot = new THREE.Group();
      pivot.position.set(hingeX, hingeY, hingeZ);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.98, 0.08), doorWoodMat);
      panel.position.set(0.48, 0.99, 0);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.06, 0.10), frameMat);
      trim.position.set(0.48, 1.96, 0);
      const peep = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.44, 0.10), glassMat);
      peep.position.set(0.48, 1.46, 0);
      const knob = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.16), handleMat);
      knob.position.set(0.82, 0.96, 0);

      pivot.add(panel, trim, peep, knob);

      // Nameplate on the corridor face of the door; it swings with the panel.
      const plateCv = document.createElement("canvas");
      plateCv.width = 256;
      plateCv.height = 96;
      const plateTex = new THREE.CanvasTexture(plateCv);
      if (THREE.sRGBEncoding) plateTex.encoding = THREE.sRGBEncoding;
      const plate = new THREE.Mesh(nameplateGeo, new THREE.MeshBasicMaterial({ map: plateTex, transparent: true }));
      plate.position.set(0.44, 1.10, isNorth ? 0.045 : -0.045);
      if (!isNorth) plate.rotation.y = Math.PI;
      pivot.add(plate);
      roomNameplates.set(r.id, { cv: plateCv, tex: plateTex, sig: null });

      mainWorldOnlyGroup.add(pivot);

      roomDoors.push({
        roomId: r.id,
        isNorth,
        pivot,
        isOpen: false,
        openAmt: 0,
        cx: r.x0 + 5.5,
        cy: r.y0 + 1.0,
        cz: hingeZ,
        minX: r.x0 + 5.0,
        maxX: r.x0 + 6.0,
        minY: r.y0,
        maxY: r.y0 + 2.0,
        minZ: hingeZ - 0.10,
        maxZ: hingeZ + 0.10
      });
    });
  }

  // A closing door only becomes solid once it has swung most of the way shut, so a player
  // standing in the doorway when it starts closing can still step clear.
  const DOOR_BLOCK_OPEN_AMT = 0.4;
  function isDoorBlocking(d) {
    return !d.isOpen && d.openAmt < DOOR_BLOCK_OPEN_AMT;
  }

  function updateRoomDoors(dt) {
    roomDoors.forEach((d) => {
      const target = d.isOpen ? 1 : 0;
      if (Math.abs(target - d.openAmt) > 0.002) {
        d.openAmt += (target - d.openAmt) * Math.min(1, dt * 10);
        const swingAngle = (d.isNorth ? Math.PI * 0.52 : -Math.PI * 0.52) * d.openAmt;
        d.pivot.rotation.y = swingAngle;
      }
    });
  }

  function findNearestDoor() {
    if (isPersonalWorld()) return null;
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < roomDoors.length; i++) {
      const d = roomDoors[i];
      const dx = d.cx - player.x;
      const dy = d.minY - player.y;
      const dz = d.cz - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.6 || Math.abs(dy) > 2.0) continue;
      const dot = dist > 0.05 ? (dx * fx + dz * fz) / dist : 1;
      const score = dist - dot * 0.7;
      if (score < bestScore) {
        bestScore = score;
        best = d;
      }
    }
    return best;
  }

  // Placed props farther than 56m are hidden (checked every 250ms). The prop being carried, the
  // selected prop and the one the player sits on always stay visible. Props carrying a light are
  // never hidden: a hidden light changes the scene's light count and forces shader recompiles.
  const PROP_CULL_DIST_SQ = 56 * 56;
  const PROP_CULL_INTERVAL_MS = 250;
  let lastPropCullTs = 0;
  function cullDistantProps() {
    const grabbedId = grabbedProp ? grabbedProp.id : "";
    const selectedId = selectedProp ? selectedProp.id : "";
    const seatPropId = sittingSeat ? sittingSeat.propId : "";
    for (let i = 0; i < placedProps.length; i++) {
      const p = placedProps[i];
      let show = true;
      if (!p.light && p.id !== grabbedId && p.id !== selectedId && p.id !== seatPropId) {
        const dx = p.x - player.x;
        const dy = p.y - player.y;
        const dz = p.z - player.z;
        show = dx * dx + dy * dy + dz * dz <= PROP_CULL_DIST_SQ;
      }
      if (p.group.visible !== show) p.group.visible = show;
    }
  }

  function clearAllPlacedProps() {
    cancelHoldDelete();
    placedProps.forEach((p) => {
      if (p.light) {
        const li = propLights.indexOf(p.light);
        if (li >= 0) propLights.splice(li, 1);
      }
      scene.remove(p.group);
      disposePropGroup(p.group);
    });
    placedProps = [];
    selectedProp = null;
    aimedProp = null;
    propPreviewOutline.visible = false;
    selectedPropOutline.visible = false;
  }

  function toggleRoomDoor(door, fromRemote) {
    if (!door) return;
    door.isOpen = !door.isOpen;
    playVoxelSfx("place");
    lastPropActionSig = "";
    renderPropActionBar();
    if (!fromRemote) {
      postAction({ action: "door_toggle", roomId: door.roomId, isOpen: door.isOpen });
    }
  }

  function createCampusParkedCar(colorHex) {
    const grp = new THREE.Group();
    const paintMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.28, metalness: 0.62 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.14, metalness: 0.45 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85, metalness: 0.1 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.8 });
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

    // Car chassis & cabin (aligned along X axis, length ~4.0m, width ~1.85m)
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.68, 1.82), paintMat);
    body.position.set(0, 0.62, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.58, 1.62), paintMat);
    cabin.position.set(0.15, 1.22, 0);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.10, 0.44, 1.54), glassMat);
    windshield.position.set(0.15, 1.22, 0);
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.42, 1.65), glassMat);
    sideWin.position.set(0.15, 1.22, 0);
    const headL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.34), headMat);
    headL.position.set(-1.95, 0.68, -0.58);
    const headR = headL.clone();
    headR.position.z = 0.58;
    const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.38), tailMat);
    tailL.position.set(1.95, 0.70, -0.58);
    const tailR = tailL.clone();
    tailR.position.z = 0.58;
    grp.add(body, cabin, windshield, sideWin, headL, headR, tailL, tailR);

    const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12);
    tireGeo.rotateX(Math.PI * 0.5);
    const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.26, 10);
    rimGeo.rotateX(Math.PI * 0.5);
    [[-1.22, -0.86], [-1.22, 0.86], [1.22, -0.86], [1.22, 0.86]].forEach(([wx, wz]) => {
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.position.set(wx, 0.34, wz);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.set(wx, 0.34, wz);
      grp.add(tire, rim);
    });
    return grp;
  }

  function buildWorldProps() {
    if (!window.YHIHProps) return;
    if (typeof window.YHIHProps.createSmokingPavilion === "function") {
      const pav = window.YHIHProps.createSmokingPavilion(-23.6, 3.0, 12.6);
      mainWorldOnlyGroup.add(pav.group);
      if (pav.vendingSpot) pavilionVendingSpot = pav.vendingSpot;
      if (Array.isArray(pav.ashtrayButts)) pavilionAshtrayButts = pav.ashtrayButts;
      pav.colliders.forEach((c) => staticPropColliders.push(c));
      (pav.seats || []).forEach((s) => staticSeats.push(s));
      (pav.lights || []).forEach((l) => {
        l.intensity = isNight ? 1.65 : 0.35;
        propLights.push(l);
      });
    }

    // Indestructible Parked Cars in East 311 Parking Lot (4 of 6 stalls filled, 2 open for player karts!)
    const parkedCars = [
      { x: 35.8, z: -10.0, color: 0x334155 }, // Slate sedan
      { x: 35.8, z: -6.0,  color: 0xe2e8f0 }, // Pearl white EV
      { x: 35.8, z: 2.0,   color: 0x0f766e }, // Deep teal SUV
      { x: 35.8, z: 10.0,  color: 0x7f1d1d }  // Burgundy sedan
    ];
    parkedCars.forEach((car) => {
      const mesh = createCampusParkedCar(car.color);
      mesh.position.set(car.x, 3.0, car.z);
      mainWorldOnlyGroup.add(mesh);
      staticPropColliders.push({
        minX: car.x - 2.0,
        maxX: car.x + 2.0,
        minY: 3.0,
        maxY: 4.6,
        minZ: car.z - 0.96,
        maxZ: car.z + 0.96
      });
    });

    // Indestructible Campus Park Benches (West Fountain Park, South Garden Plaza, North Rest Plaza)
    if (typeof window.YHIHProps.createCatalogProp === "function") {
      const campusBenches = [
        { x: -36.5, z: -7.5,  rotY: 0,               label: "서쪽 분수공원 벤치" },
        { x: -36.5, z: 7.5,   rotY: Math.PI,         label: "서쪽 분수공원 벤치" },
        { x: -41.5, z: 0.0,   rotY: Math.PI * 0.5,   label: "서쪽 분수공원 벤치" },
        { x: -31.5, z: 0.0,   rotY: -Math.PI * 0.5,  label: "서쪽 분수공원 벤치" },
        { x: -4.2,  z: 33.0,  rotY: Math.PI * 0.5,   label: "남쪽 정원 벤치" },
        { x: 3.2,   z: 33.0,  rotY: -Math.PI * 0.5,  label: "남쪽 정원 벤치" },
        { x: -5.5,  z: -28.0, rotY: Math.PI * 0.5,   label: "북쪽 쉼터 벤치" },
        { x: 4.5,   z: -28.0, rotY: -Math.PI * 0.5,  label: "북쪽 쉼터 벤치" }
      ];
      campusBenches.forEach((b) => {
        const built = window.YHIHProps.createCatalogProp("park_bench");
        if (!built || !built.group) return;
        built.group.position.set(b.x, 3.0, b.z);
        built.group.rotation.y = b.rotY;
        mainWorldOnlyGroup.add(built.group);
        const c = Math.abs(Math.cos(b.rotY));
        const s = Math.abs(Math.sin(b.rotY));
        const hx = 0.84 * c + 0.28 * s;
        const hz = 0.84 * s + 0.28 * c;
        staticPropColliders.push({
          minX: b.x - hx,
          maxX: b.x + hx,
          minY: 3.0,
          maxY: 3.55,
          minZ: b.z - hz,
          maxZ: b.z + hz
        });
        staticSeats.push({
          x: b.x,
          y: 3.48,
          z: b.z,
          yaw: b.rotY,
          label: b.label,
          isStatic: true,
          isSmokingSeat: false
        });
      });
    }

    try {
      const raw = localStorage.getItem(`${PROPS_STORAGE_KEY}_${currentWorldId}`);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          arr.forEach((rec) => addPropInstanceFromData(rec));
        }
      }
    } catch (_) {}
  }

  // =========================================================================
  // 311 building amenities: lobby directory board, covered walkway to the smoking
  // pavilion, 2F lounge and 2F server corner. All main-world only, all outside the
  // eight room interiors, stairwell, elevator shaft and doorways.
  // =========================================================================
  let pavilionVendingSpot = null;
  let pavilionAshtrayButts = [];
  let ashtrayState = { date: "", count: 0 };
  const labLoungeSpots = [];
  const serverRackLedMats = [];
  const scheduleBoards = [];
  const scheduleBoardSpots = [];
  const posterSpots = [];
  const MAIN_GUESTBOOK_SPOT = { x: 1.45, y: 3.0, z: 8.4 };
  const PERSONAL_GUESTBOOK_SPOT = { x: 4.4, y: 3.0, z: 9.0 };
  const labScheduleState = { status: "locked", events: [], fetchedFor: "", fetching: false };
  let guestbookEntries = [];
  let lastVisitSummaryShownFor = "";
  let pendingSinceLastVisit = false;
  let latestInitActivity = [];

  function addAmenityBox(parent, w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function drawLobbyDirectoryBoard(cv) {
    const ctx = cv.getContext("2d");
    const W = cv.width;
    const H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    drawRoundRect(ctx, 6, 6, W - 12, H - 12, 22);
    ctx.fill();
    ctx.strokeStyle = "#5eead4";
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "800 46px 'Noto Sans KR', sans-serif";
    ctx.fillText("311 공동연구기기동 · 층별 안내", 44, 62);
    ctx.textAlign = "right";
    ctx.fillStyle = "#86efac";
    ctx.font = "700 30px 'Noto Sans KR', sans-serif";
    ctx.fillText(multiplayerConnected ? `현재 접속 ${onlinePlayerCount}명` : "접속 정보 연결 중", W - 44, 62);

    ctx.textAlign = "left";
    const floors = [
      ["RF", "RF 옥상 테라스"],
      ["2F", "2F 라운지 · 서버코너 · 연구실 201-204"],
      ["1F", "1F 로비 · 연구실 101-104"]
    ];
    floors.forEach(([tag, text], i) => {
      const y = 140 + i * 54;
      ctx.fillStyle = "#0f766e";
      ctx.beginPath();
      drawRoundRect(ctx, 44, y - 21, 70, 42, 10);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 26px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(tag, 79, y + 1);
      ctx.textAlign = "left";
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 30px 'Noto Sans KR', sans-serif";
      ctx.fillText(text, 132, y + 1);
    });

    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 26px 'Noto Sans KR', sans-serif";
    ctx.fillText("연구실 배정 현황", 44, 324);
    ROOMS_META.forEach((r, i) => {
      const col = r.floor === 1 ? 0 : 1;
      const row = i % 4;
      const x = 44 + col * ((W - 88) / 2);
      const y = 370 + row * 44;
      const names = getRoomOccupantNames(roomAssignments[r.id]);
      let who = "비어 있음";
      if (names.length === 1) who = names[0];
      else if (names.length > 1) who = `${names[0]} 외 ${names.length - 1}명`;
      ctx.fillStyle = names.length ? "#5eead4" : "#64748b";
      ctx.font = "800 26px 'JetBrains Mono', monospace";
      ctx.fillText(r.id, x, y);
      ctx.fillStyle = names.length ? "#f1f5f9" : "#94a3b8";
      ctx.font = "600 26px 'Noto Sans KR', sans-serif";
      ctx.fillText(who, x + 76, y, (W - 88) / 2 - 96);
    });

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 24px 'Noto Sans KR', sans-serif";
    ctx.fillText("실제 연구실: 311동 410B · PI 교수실: 508동 101호", 44, H - 40);
  }

  function getLobbyDirectorySig() {
    const rooms = ROOMS_META.map((r) => getRoomOccupantNames(roomAssignments[r.id]).join(",")).join("|");
    return `${multiplayerConnected ? onlinePlayerCount : -1}#${rooms}`;
  }

  function refreshLobbyDirectoryBoard() {
    if (!lobbyBoard) return;
    const sig = getLobbyDirectorySig();
    if (sig === lobbyBoard.sig) return;
    lobbyBoard.sig = sig;
    drawLobbyDirectoryBoard(lobbyBoard.cv);
    lobbyBoard.tex.needsUpdate = true;
  }

  function buildLobbyDirectoryBoard() {
    // 1F lobby west wall (inner face x = -2), between the corridor opening and the south doors.
    const cv = document.createElement("canvas");
    cv.width = 1024;
    cv.height = 640;
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.62, 2.54), frameMat);
    frame.position.set(-1.97, 4.75, 7.6);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.set(-1.935, 4.75, 7.6);
    face.rotation.y = Math.PI * 0.5;
    mainWorldOnlyGroup.add(frame, face);
    lobbyBoard = { cv, tex, sig: "" };
    refreshLobbyDirectoryBoard();
  }

  function buildCoveredWalkway() {
    // From the west entrance canopy (x -27, z -1..0) south along the strip between the
    // stairwell wall (x >= -26) and the park edge, ending at the pavilion's north eave.
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.55, metalness: 0.35 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.25 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.5, metalness: 0.2 });
    const grp = new THREE.Group();
    const z0 = 1.0;
    const z1 = 8.4;
    const xW = -28.9;
    const xE = -26.25;
    // Canopy underside at y = 6.0 keeps 3m of headroom above the y = 3 walking surface.
    // The east edge stops just short of the stairwell's outer wall face (x = -26).
    const roofW = xW - 0.25;
    const roofE = xE + 0.17;
    addAmenityBox(grp, roofE - roofW, 0.14, z1 - z0, roofMat, (roofW + roofE) * 0.5, 6.07, (z0 + z1) * 0.5);
    addAmenityBox(grp, 0.08, 0.2, z1 - z0, trimMat, roofW, 6.0, (z0 + z1) * 0.5);
    addAmenityBox(grp, 0.08, 0.2, z1 - z0, trimMat, roofE - 0.04, 6.0, (z0 + z1) * 0.5);
    [2.4, 5.0, 7.6].forEach((pz) => {
      [xW, xE].forEach((px) => {
        addAmenityBox(grp, 0.16, 3.0, 0.16, pillarMat, px, 4.5, pz);
        staticPropColliders.push({ minX: px - 0.1, maxX: px + 0.1, minY: 3.0, maxY: 6.0, minZ: pz - 0.1, maxZ: pz + 0.1 });
      });
    });
    mainWorldOnlyGroup.add(grp);
  }

  function buildLoungeTwoF() {
    // 2F south hall (x -2..2, z 4..12, floor y = 9); the corridor opening at z 2..3 stays clear.
    const y0 = 9.0;
    const props = window.YHIHProps;
    if (props && typeof props.createCatalogProp === "function") {
      const sofa = props.createCatalogProp("sofa");
      if (sofa && sofa.group) {
        // Backrest to the west wall, facing +X.
        sofa.group.position.set(-1.56, y0, 7.0);
        sofa.group.rotation.y = Math.PI * 0.5;
        mainWorldOnlyGroup.add(sofa.group);
        staticPropColliders.push({ minX: -1.96, maxX: -1.16, minY: y0, maxY: y0 + 0.46, minZ: 6.16, maxZ: 7.84 });
        [6.64, 7.36].forEach((sz) => {
          staticSeats.push({ x: -1.52, y: y0 + 0.46, z: sz, yaw: -Math.PI * 0.5, label: "2F 라운지 소파", isStatic: true, isSmokingSeat: false });
        });
      }
      const aquarium = props.createCatalogProp("glow_aquarium");
      if (aquarium && aquarium.group) {
        aquarium.group.position.set(1.68, y0, 6.4);
        aquarium.group.rotation.y = -Math.PI * 0.5;
        mainWorldOnlyGroup.add(aquarium.group);
        staticPropColliders.push({ minX: 1.38, maxX: 1.98, minY: y0, maxY: y0 + 1.5, minZ: 5.64, maxZ: 7.16 });
        labLoungeSpots.push({
          x: 1.0,
          y: y0,
          z: 6.4,
          label: "어항 물멍 힐링 (F)",
          run: () => {
            playerHp = MAX_PLAYER_HP;
            playVoxelSfx("chime");
            showToast("물멍 힐링! 기분이 상쾌해졌습니다!");
          }
        });
      }
      const espresso = props.createCatalogProp("espresso_machine");
      if (espresso && espresso.group) {
        espresso.group.position.set(1.68, y0, 9.6);
        espresso.group.rotation.y = -Math.PI * 0.5;
        mainWorldOnlyGroup.add(espresso.group);
        staticPropColliders.push({ minX: 1.38, maxX: 1.98, minY: y0, maxY: y0 + 1.28, minZ: 9.2, maxZ: 10.0 });
        labLoungeSpots.push({
          x: 1.0,
          y: y0,
          z: 9.6,
          label: "에스프레소 추출 (F)",
          run: () => activateVitaBuff(2, "에스프레소 추출! 이동속도·점프 업! (1분)")
        });
      }
    }
    // Low coffee table in front of the sofa.
    const topMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.55, metalness: 0.05 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.5 });
    const table = new THREE.Group();
    addAmenityBox(table, 0.56, 0.05, 1.0, topMat, 0, 0.40, 0);
    [[-0.22, -0.42], [-0.22, 0.42], [0.22, -0.42], [0.22, 0.42]].forEach(([lx, lz]) => {
      addAmenityBox(table, 0.05, 0.38, 0.05, legMat, lx, 0.19, lz);
    });
    table.position.set(-0.45, y0, 7.0);
    mainWorldOnlyGroup.add(table);
    staticPropColliders.push({ minX: -0.73, maxX: -0.17, minY: y0, maxY: y0 + 0.43, minZ: 6.5, maxZ: 7.5 });
  }

  function buildServerCornerTwoF() {
    // 2F north hall (x -2..2, z -11..-4, floor y = 9), racks against the west wall.
    const y0 = 9.0;
    const rackMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 });
    const faceMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.5 });
    const tealLed = new THREE.MeshStandardMaterial({ color: 0x14b8a6, emissive: 0x2dd4bf, emissiveIntensity: 1.0 });
    const greenLed = new THREE.MeshStandardMaterial({ color: 0x15803d, emissive: 0x22c55e, emissiveIntensity: 1.0 });
    serverRackLedMats.push(tealLed, greenLed);
    [-9.45, -8.7].forEach((rz, ri) => {
      const rack = new THREE.Group();
      addAmenityBox(rack, 0.9, 2.0, 0.7, rackMat, 0, 1.0, 0);
      addAmenityBox(rack, 0.02, 1.84, 0.62, faceMat, 0.46, 1.0, 0);
      for (let u = 0; u < 7; u++) {
        const ly = 0.32 + u * 0.24;
        addAmenityBox(rack, 0.02, 0.035, 0.06, (u + ri) % 2 === 0 ? tealLed : greenLed, 0.475, ly, -0.22);
        addAmenityBox(rack, 0.02, 0.035, 0.06, (u + ri) % 3 === 0 ? greenLed : tealLed, 0.475, ly, -0.12);
      }
      rack.position.set(-1.53, y0, rz);
      mainWorldOnlyGroup.add(rack);
      staticPropColliders.push({ minX: -1.98, maxX: -1.08, minY: y0, maxY: y0 + 2.0, minZ: rz - 0.35, maxZ: rz + 0.35 });
    });

    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 112;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    drawRoundRect(ctx, 4, 4, cv.width - 8, cv.height - 8, 14);
    ctx.fill();
    ctx.strokeStyle = "#2dd4bf";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#99f6e4";
    ctx.font = "800 54px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("DI-LAB HPC", cv.width * 0.5, cv.height * 0.5 + 2);
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.31), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    plate.position.set(-1.94, y0 + 2.45, -9.07);
    plate.rotation.y = Math.PI * 0.5;
    mainWorldOnlyGroup.add(plate);
  }

  // Racks blink out of phase; cheap enough to run every frame while the main world is shown.
  function updateServerRackLeds(nowMs) {
    if (serverRackLedMats.length === 0 || !mainWorldOnlyGroup.visible) return;
    serverRackLedMats[0].emissiveIntensity = 0.45 + (Math.sin(nowMs * 0.011) > 0.2 ? 1.1 : 0);
    serverRackLedMats[1].emissiveIntensity = 0.45 + (Math.sin(nowMs * 0.007 + 1.7) > -0.1 ? 1.1 : 0);
  }

  function getKstDateString(offsetDays) {
    const ms = Date.now() + 9 * 3600 * 1000 + (offsetDays || 0) * 86400 * 1000;
    return new Date(ms).toISOString().slice(0, 10);
  }

  function wrapCanvasLines(ctx, text, maxWidth, maxLines) {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = "";
    for (let i = 0; i < words.length; i++) {
      const next = cur ? `${cur} ${words[i]}` : words[i];
      if (ctx.measureText(next).width <= maxWidth) {
        cur = next;
      } else {
        if (cur) lines.push(cur);
        cur = words[i];
        if (lines.length >= maxLines - 1) break;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
      lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
    }
    return lines;
  }

  function applyAshtrayState(next) {
    if (!next || typeof next !== "object") return;
    const today = getKstDateString(0);
    const sameDay = !next.date || String(next.date) === today;
    ashtrayState = {
      date: today,
      count: sameDay ? Math.max(0, Number.parseInt(next.count, 10) || 0) : 0
    };
    const visibleCount = Math.min(pavilionAshtrayButts.length, ashtrayState.count);
    for (let i = 0; i < pavilionAshtrayButts.length; i++) {
      pavilionAshtrayButts[i].visible = i < visibleCount;
    }
    refreshScheduleBoards();
  }

  function drawScheduleBoardCanvas(board) {
    const cv = board.cv;
    const ctx = cv.getContext("2d");
    const W = cv.width;
    const H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = board.variant === "seminar" ? "#0f172a" : "#1e293b";
    ctx.beginPath();
    drawRoundRect(ctx, 6, 6, W - 12, H - 12, 22);
    ctx.fill();
    ctx.strokeStyle = board.variant === "seminar" ? "#38bdf8" : "#2dd4bf";
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "800 42px 'Noto Sans KR', sans-serif";
    ctx.fillText(board.title, 44, 62);
    ctx.textAlign = "right";
    ctx.fillStyle = "#5eead4";
    ctx.font = "700 24px 'JetBrains Mono', monospace";
    ctx.fillText(`DI-LAB · ${getKstDateString(0)}`, W - 44, 62);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(44, 102);
    ctx.lineTo(W - 44, 102);
    ctx.stroke();

    ctx.textAlign = "left";
    if (labScheduleState.status === "locked") {
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "700 32px 'Noto Sans KR', sans-serif";
      ctx.fillText("연구실 멤버 전용 일정 게시판", 44, 210);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 26px 'Noto Sans KR', sans-serif";
      ctx.fillText("연구실 GitHub 계정으로 로그인하면 이번 주 랩미팅과", 44, 270);
      ctx.fillText("발표자 일정을 확인할 수 있습니다.", 44, 312);
    } else if (labScheduleState.status === "loading") {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 30px 'Noto Sans KR', sans-serif";
      ctx.fillText("연구실 일정을 불러오는 중...", 44, 240);
    } else if (labScheduleState.events.length === 0) {
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 30px 'Noto Sans KR', sans-serif";
      ctx.fillText("향후 2주간 예정된 연구실 일정이 없습니다.", 44, 240);
    } else {
      const shown = labScheduleState.events.slice(0, 5);
      shown.forEach((ev, idx) => {
        const y = 152 + idx * 84;
        ctx.fillStyle = ev.category === "meeting" ? "#0f766e" : "#334155";
        ctx.beginPath();
        drawRoundRect(ctx, 44, y - 24, 176, 48, 10);
        ctx.fill();
        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 24px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        const dateLabel = ev.date.slice(5);
        ctx.fillText(ev.time ? `${dateLabel} ${ev.time.slice(0, 5)}` : dateLabel, 132, y + 1);
        ctx.textAlign = "left";
        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 28px 'Noto Sans KR', sans-serif";
        ctx.fillText(ev.title, 238, y - 8, W - 284);
        if (Array.isArray(ev.presenters) && ev.presenters.length > 0) {
          ctx.fillStyle = "#5eead4";
          ctx.font = "600 22px 'Noto Sans KR', sans-serif";
          ctx.fillText(`발표: ${ev.presenters.join(", ")}`, 238, y + 24, W - 284);
        } else if (ev.location) {
          ctx.fillStyle = "#94a3b8";
          ctx.font = "500 21px 'Noto Sans KR', sans-serif";
          ctx.fillText(ev.location, 238, y + 24, W - 284);
        }
      });
    }

    ctx.textAlign = "left";
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 22px 'Noto Sans KR', sans-serif";
    const footer = board.variant === "pavilion"
      ? `오늘 흡연장 공용 재떨이: ${ashtrayState.count}개비 (자정 KST 초기화) · F키로 자세히 보기`
      : "2F 세미나 홀 · 연구실 캘린더 자동 연동 · F키로 전체 일정 보기";
    ctx.fillText(footer, 44, H - 36, W - 88);
    board.tex.needsUpdate = true;
  }

  function refreshScheduleBoards() {
    for (let i = 0; i < scheduleBoards.length; i++) {
      drawScheduleBoardCanvas(scheduleBoards[i]);
    }
  }

  async function fetchLabScheduleIfMember(force) {
    const ghLogin = !authState.isGuest ? String(authState.ghLogin || "").trim() : "";
    if (!ghLogin || OFFLINE_DEV_PREVIEW) {
      labScheduleState.status = "locked";
      labScheduleState.events = [];
      labScheduleState.fetchedFor = "";
      labScheduleState.fetching = false;
      refreshScheduleBoards();
      return;
    }
    let ghToken = "";
    try {
      ghToken = localStorage.getItem("dilab_gh_token") || sessionStorage.getItem("dilab_gh_token") || "";
    } catch (_) {}
    if (!ghToken) {
      labScheduleState.status = "locked";
      labScheduleState.events = [];
      labScheduleState.fetchedFor = "";
      refreshScheduleBoards();
      return;
    }
    if (!GITHUB_OAUTH_RELAY) {
      labScheduleState.status = "locked";
      labScheduleState.events = [];
      refreshScheduleBoards();
      return;
    }
    if (!force && (labScheduleState.fetching || labScheduleState.fetchedFor === ghLogin)) return;
    labScheduleState.fetching = true;
    labScheduleState.status = "loading";
    refreshScheduleBoards();
    try {
      // Relay authenticates via Authorization: Bearer (does not emit Allow-Credentials).
      const res = await fetch(`${GITHUB_OAUTH_RELAY.replace(/\/+$/, "")}/calendar`, {
        method: "GET",
        headers: { Authorization: `Bearer ${ghToken}` }
      });
      if (authState.isGuest || authState.ghLogin !== ghLogin) return;
      if (!res.ok) {
        labScheduleState.status = "locked";
        labScheduleState.events = [];
        labScheduleState.fetchedFor = "";
      } else {
        const data = await res.json().catch(() => null);
        if (authState.isGuest || authState.ghLogin !== ghLogin) return;
        const today = getKstDateString(0);
        const limitDate = getKstDateString(14);
        const rawEvents = data && Array.isArray(data.events) ? data.events : [];
        // Keep strictly calendar fields (date, time, title, presenters, location); never suggestion board posts.
        labScheduleState.events = rawEvents
          .filter((ev) => ev && typeof ev.date === "string" && (ev.endDate || ev.date) >= today && ev.date <= limitDate)
          .map((ev) => ({
            id: String(ev.id || ""),
            date: String(ev.date || ""),
            endDate: String(ev.endDate || ""),
            time: String(ev.time || ""),
            title: String(ev.title || "").slice(0, 120),
            category: String(ev.category || "general"),
            location: String(ev.location || "").slice(0, 80),
            presenters: Array.isArray(ev.presenters) ? ev.presenters.map((p) => String(p)).slice(0, 8) : []
          }))
          .slice(0, 12);
        labScheduleState.status = "ready";
        labScheduleState.fetchedFor = ghLogin;
      }
    } catch (_) {
      if (authState.isGuest || authState.ghLogin !== ghLogin) return;
      labScheduleState.status = "locked";
      labScheduleState.events = [];
    } finally {
      labScheduleState.fetching = false;
      if (!authState.isGuest && authState.ghLogin === ghLogin) {
        refreshScheduleBoards();
      }
    }
  }

  function buildSmokingScheduleBoard() {
    // Overhead lab calendar board hung cleanly above the back vending machine (y=5.12..6.18, below roof y=6.82)
    // so all 18 seats can read it with zero obstruction to the covered walkway or benches.
    const cv = document.createElement("canvas");
    cv.width = 1024;
    cv.height = 640;
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const grp = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.52, metalness: 0.35 });
    const strutMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.45 });
    addAmenityBox(grp, 0.05, 0.72, 0.05, strutMat, -0.78, 0.88, 0);
    addAmenityBox(grp, 0.05, 0.72, 0.05, strutMat, 0.78, 0.88, 0);
    addAmenityBox(grp, 1.88, 1.18, 0.07, frameMat, 0, 0, 0);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 1.06), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.set(0, 0, 0.04);
    grp.add(face);
    grp.position.set(-23.6, 5.65, 10.12);
    mainWorldOnlyGroup.add(grp);
    const board = { cv, tex, title: "흡연장 랩 일정 게시판", variant: "pavilion" };
    scheduleBoards.push(board);
    scheduleBoardSpots.push({ x: -23.6, y: 3.0, z: 11.4, title: "흡연장 랩 일정 게시판", variant: "pavilion" });
    drawScheduleBoardCanvas(board);
  }

  function buildSeminarScreenTwoF() {
    // 2F north hall east wall (inner face x = 2), opposite the HPC server racks.
    const cv = document.createElement("canvas");
    cv.width = 1024;
    cv.height = 640;
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.45 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.54, 2.54), frameMat);
    frame.position.set(1.97, 10.8, -7.8);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 1.42), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.set(1.935, 10.8, -7.8);
    face.rotation.y = -Math.PI * 0.5;
    mainWorldOnlyGroup.add(frame, face);
    const board = { cv, tex, title: "2F 세미나실 · 주간 일정", variant: "seminar" };
    scheduleBoards.push(board);
    scheduleBoardSpots.push({ x: 1.2, y: 9.0, z: -7.8, title: "2F 세미나실 · 주간 일정", variant: "seminar" });
    drawScheduleBoardCanvas(board);
  }

  function createGuestbookPodiumMesh() {
    const grp = new THREE.Group();
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.35 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.62, metalness: 0.05 });
    const pageMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85, metalness: 0.0 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.5, metalness: 0.2 });
    addAmenityBox(grp, 0.54, 0.06, 0.46, baseMat, 0, 0.03, 0);
    addAmenityBox(grp, 0.14, 0.96, 0.14, baseMat, 0, 0.51, 0);
    const desk = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.05, 0.44), woodMat);
    desk.position.set(0, 1.02, 0.02);
    desk.rotation.x = 0.22;
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.30), pageMat);
    book.position.set(0, 1.06, 0.03);
    book.rotation.x = 0.22;
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.045, 0.30), accentMat);
    spine.position.set(0, 1.065, 0.03);
    spine.rotation.x = 0.22;
    grp.add(desk, book, spine);
    if (window.YHIHCore && typeof window.YHIHCore.makeBillboardSprite === "function") {
      const tag = window.YHIHCore.makeBillboardSprite("방명록 (F)", { worldHeight: 0.26, border: "#2dd4bf" });
      tag.position.set(0, 1.48, 0);
      grp.add(tag);
    }
    return grp;
  }

  function buildGuestbookPodiums() {
    const mainPodium = createGuestbookPodiumMesh();
    mainPodium.position.set(MAIN_GUESTBOOK_SPOT.x, MAIN_GUESTBOOK_SPOT.y, MAIN_GUESTBOOK_SPOT.z);
    mainPodium.rotation.y = -Math.PI * 0.5;
    mainWorldOnlyGroup.add(mainPodium);
    staticPropColliders.push({
      minX: MAIN_GUESTBOOK_SPOT.x - 0.32,
      maxX: MAIN_GUESTBOOK_SPOT.x + 0.32,
      minY: 3.0,
      maxY: 4.15,
      minZ: MAIN_GUESTBOOK_SPOT.z - 0.32,
      maxZ: MAIN_GUESTBOOK_SPOT.z + 0.32
    });

    const personalPodium = createGuestbookPodiumMesh();
    personalPodium.position.set(PERSONAL_GUESTBOOK_SPOT.x, PERSONAL_GUESTBOOK_SPOT.y, PERSONAL_GUESTBOOK_SPOT.z);
    personalPodium.rotation.y = -Math.PI * 0.25;
    personalWorldOnlyGroup.add(personalPodium);
  }

  function getRecentLabPublications(limit) {
    const pubs = window.LAB_DATA && Array.isArray(window.LAB_DATA.publications) ? window.LAB_DATA.publications : [];
    return pubs.slice(0, limit || 6);
  }

  function drawResearchPosterCanvas(pub, isLatest) {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 680;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = isLatest ? "#0f2429" : "#1e293b";
    ctx.beginPath();
    drawRoundRect(ctx, 6, 6, cv.width - 12, cv.height - 12, 20);
    ctx.fill();
    ctx.strokeStyle = isLatest ? "#2dd4bf" : "#475569";
    ctx.lineWidth = isLatest ? 8 : 5;
    ctx.stroke();

    // Header band
    ctx.fillStyle = isLatest ? "#0f766e" : "#334155";
    ctx.beginPath();
    drawRoundRect(ctx, 24, 24, cv.width - 48, 74, 12);
    ctx.fill();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 24px 'JetBrains Mono', monospace";
    ctx.fillText(isLatest ? `NEW PAPER #${pub.num || ""}` : `DI-LAB PAPER #${pub.num || ""}`, 42, 61);
    ctx.textAlign = "right";
    ctx.fillStyle = "#99f6e4";
    ctx.font = "700 22px 'JetBrains Mono', monospace";
    ctx.fillText(String(pub.year || ""), cv.width - 42, 61);

    // Journal & status pill
    ctx.textAlign = "left";
    ctx.fillStyle = isLatest ? "#5eead4" : "#93c5fd";
    ctx.font = "700 23px 'Inter', 'Noto Sans KR', sans-serif";
    const journalLine = wrapCanvasLines(ctx, `${pub.journal || "Journal"}${pub.status ? ` · ${pub.status}` : ""}`, cv.width - 64, 2);
    journalLine.forEach((ln, i) => ctx.fillText(ln, 32, 134 + i * 30));

    // Title
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 28px 'Inter', 'Noto Sans KR', sans-serif";
    const titleLines = wrapCanvasLines(ctx, pub.title || "", cv.width - 64, 6);
    titleLines.forEach((ln, i) => ctx.fillText(ln, 32, 224 + i * 40));

    // Authors
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "500 20px 'Inter', 'Noto Sans KR', sans-serif";
    const authorLines = wrapCanvasLines(ctx, pub.authors || "", cv.width - 64, 4);
    authorLines.forEach((ln, i) => ctx.fillText(ln, 32, 496 + i * 28));

    // Footer cue
    ctx.fillStyle = isLatest ? "#86efac" : "#94a3b8";
    ctx.font = "600 18px 'Noto Sans KR', sans-serif";
    ctx.fillText(isLatest ? "최신 연구 성과 축하! · F키로 전문 보기" : "1F 논문 포스터 복도 · F키로 자세히 보기", 32, cv.height - 34);
    return cv;
  }

  function buildPosterHallOneF() {
    const pubs = getRecentLabPublications(6);
    if (pubs.length === 0) return;
    // Slot 0: featured newest-paper celebration poster flush against 1F lobby east wall (x = 2.0); Slots 1..5: solid 1F corridor wall panels.
    const slots = [
      { x: 1.96,  y: 4.75, z: 5.6, rotY: -Math.PI * 0.5, spotX: 1.15, spotZ: 5.6, latest: true },
      { x: -5.0,  y: 4.65, z: -0.96, rotY: 0,              spotX: -5.0, spotZ: -0.1, latest: false },
      { x: 4.5,   y: 4.65, z: -0.96, rotY: 0,              spotX: 4.5,  spotZ: -0.1, latest: false },
      { x: -5.0,  y: 4.65, z: 1.96,  rotY: Math.PI,        spotX: -5.0, spotZ: 1.1,  latest: false },
      { x: 4.5,   y: 4.65, z: 1.96,  rotY: Math.PI,        spotX: 4.5,  spotZ: 1.1,  latest: false },
      { x: 15.0,  y: 4.65, z: -0.96, rotY: 0,              spotX: 15.0, spotZ: -0.1, latest: false }
    ];
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.35 });
    const latestFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.42, metalness: 0.3 });
    pubs.forEach((pub, idx) => {
      const slot = slots[idx];
      if (!slot) return;
      const cv = drawResearchPosterCanvas(pub, slot.latest);
      const tex = new THREE.CanvasTexture(cv);
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      const grp = new THREE.Group();
      addAmenityBox(grp, 1.18, 1.54, 0.04, slot.latest ? latestFrameMat : frameMat, 0, 0, -0.02);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.10, 1.46), new THREE.MeshBasicMaterial({ map: tex }));
      face.position.z = 0.005;
      grp.add(face);
      grp.position.set(slot.x, slot.y, slot.z);
      grp.rotation.y = slot.rotY;
      mainWorldOnlyGroup.add(grp);
      // Stand at spotX/spotZ (in front of the wall) but face the poster itself, so close reading still works.
      posterSpots.push({ x: slot.spotX, y: 3.0, z: slot.spotZ, faceX: slot.x, faceZ: slot.z, pub, isLatest: slot.latest });
    });
  }

  function buildLabAmenities() {
    buildLobbyDirectoryBoard();
    buildCoveredWalkway();
    buildLoungeTwoF();
    buildServerCornerTwoF();
    buildSmokingScheduleBoard();
    buildSeminarScreenTwoF();
    buildGuestbookPodiums();
    buildPosterHallOneF();
  }

  // Ownership follows the signed-in account, never the display name. Empty when not signed in.
  function getMyOwnerKey() {
    return normKey(authState.ghLogin || authState.guestOwnerKey);
  }

  function isMyOwnerKey(ownerKey) {
    const ok = normKey(ownerKey);
    return Boolean(ok) && ok === getMyOwnerKey();
  }

  function isRoomMember(info) {
    if (!info) return false;
    if (isMyOwnerKey(info.ownerKey)) return true;
    return Array.isArray(info.roommates) && info.roommates.some((rm) => isMyOwnerKey(rm.memberKey));
  }

  function isMyPersonalWorld() {
    if (!isPersonalWorld()) return false;
    if (authState.isHuiyeol) return true;
    const ok = currentWorldMeta.ownerKey || currentWorldId.replace(/^home-/, "");
    if (isMyOwnerKey(ok)) return true;
    if (typeof getMyPersonalWorldId === "function" && currentWorldId === getMyPersonalWorldId()) return true;
    return false;
  }

  function findRoomInteriorAt(px, py, pz) {
    return ROOMS_META.find(
      (r) => px >= r.x0 && px <= r.x1 + 1 && pz >= r.z0 && pz <= r.z1 + 1 && py >= r.y0 - 0.5 && py <= r.y1 + 1
    ) || null;
  }

  function canEditPropAt(px, py, pz) {
    if (authState.isHuiyeol) return { ok: true };
    if (isPersonalWorld()) {
      if (isMyPersonalWorld()) return { ok: true };
      return canVisitorBuildHere();
    }
    if (authState.isGuest) {
      return { ok: false, reason: "게스트는 개인 월드에서만 가구를 배치할 수 있습니다." };
    }
    const insideRoom = findRoomInteriorAt(px, py, pz);
    if (insideRoom) {
      const info = roomAssignments[insideRoom.id] || { owner: "", ownerKey: "" };
      if (!info.ownerKey) {
        return { ok: false, reason: `ROOM ${insideRoom.id}은(는) 빈 방입니다. 방을 배정받은 뒤 편집할 수 있습니다.` };
      }
      if (!isRoomMember(info)) {
        return { ok: false, reason: `ROOM ${insideRoom.id}은(는) ${info.owner}님의 개인 방입니다.` };
      }
    }
    return { ok: true };
  }

  function getUnclaimedRoomReason(p) {
    if (authState.isHuiyeol || isPersonalWorld()) return "";
    const room = findRoomInteriorAt(p.x, p.y, p.z);
    if (!room || (roomAssignments[room.id] && roomAssignments[room.id].ownerKey)) return "";
    return `ROOM ${room.id}은(는) 빈 방입니다. 방을 배정받은 뒤 편집할 수 있습니다.`;
  }

  function setPropMenuOpen(open) {
    propMenuOpen = Boolean(open) && isPlaying && !isChatTyping() && !menuOverlay.classList.contains("open");
    if (!propMenu) return;
    if (propMenuOpen) setInvMenuOpen(false);
    propMenu.classList.toggle("hidden", !propMenuOpen);
    if (btnHudProps) btnHudProps.classList.toggle("active", propMenuOpen);
    if (propMenuOpen) {
      renderPropMenu();
      keys.clear();
      resetTouchInputs();
      cancelHoldDelete();
      if (document.pointerLockElement === canvas && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch (_) {}
      }
    }
  }

  function spawnPropPreview(typeId) {
    if (!window.YHIHProps || !window.YHIHProps.createCatalogProp) return;
    if (sittingSeat) toggleSit();
    if (grabbedProp) cancelGrabbedProp();
    const built = window.YHIHProps.createCatalogProp(typeId);
    if (!built) return;
    const snapYaw = Math.round(player.yaw / (Math.PI / 4)) * (Math.PI / 4);
    grabbedProp = {
      id: null,
      typeId,
      group: built.group,
      def: built.def,
      light: built.light || null,
      rotY: snapYaw + Math.PI,
      ownerKey: getMyOwnerKey(),
      prevState: null
    };
    grabbedProp.group.rotation.y = grabbedProp.rotY;
    scene.add(grabbedProp.group);
    setPropMenuOpen(false);
    relockPointerIfPlaying();
    updateGrabbedPropPreview();
    renderPropActionBar();
    showToast(`${built.def.name} 소환 — R: 회전 · V/클릭: 배치 · X: 취소`);
  }

  function renderPropMenu() {
    if (!propMenuGrid || !window.YHIHProps || !window.YHIHProps.PROP_CATALOG) return;
    propMenuGrid.innerHTML = "";
    // The Nature trophy is awarded by the admin, so other players never see it in the menu.
    const visibleProps = window.YHIHProps.PROP_CATALOG.filter((item) => !(item.id === "nature_trophy" && !authState.isHuiyeol));
    const catOrder = Array.isArray(window.YHIHProps.PROP_CATEGORIES) ? window.YHIHProps.PROP_CATEGORIES.slice() : [];
    visibleProps.forEach((item) => {
      if (!catOrder.includes(item.cat)) catOrder.push(item.cat);
    });
    catOrder.forEach((catName) => {
      const items = visibleProps.filter((item) => item.cat === catName);
      if (items.length === 0) return;
      const title = document.createElement("div");
      title.className = "prop-section-title";
      title.textContent = catName;
      propMenuGrid.appendChild(title);
      items.forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "prop-card";
        const nm = document.createElement("span");
        nm.className = "prop-card-name";
        nm.textContent = item.name;
        const cat = document.createElement("span");
        cat.className = "prop-card-cat mono";
        cat.textContent = item.cat;
        btn.appendChild(nm);
        btn.appendChild(cat);
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          spawnPropPreview(item.id);
        });
        propMenuGrid.appendChild(btn);
      });
    });
  }

  function snapHalf(v) {
    return Math.round(v * 2) / 2;
  }

  const propBoxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
  const propPreviewOutline = new THREE.LineSegments(
    propBoxEdges,
    new THREE.LineBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.92 })
  );
  propPreviewOutline.visible = false;
  scene.add(propPreviewOutline);

  const selectedPropOutline = new THREE.LineSegments(
    propBoxEdges,
    new THREE.LineBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.95 })
  );
  selectedPropOutline.visible = false;
  scene.add(selectedPropOutline);

  function syncOutlineBox(lineSeg, entry, colorHex) {
    if (!entry || !entry.def) {
      lineSeg.visible = false;
      return;
    }
    const b = getPropAabb(entry);
    lineSeg.position.set((b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5);
    lineSeg.scale.set(
      Math.max(0.2, b.maxX - b.minX + 0.04),
      Math.max(0.2, b.maxY - b.minY + 0.04),
      Math.max(0.2, b.maxZ - b.minZ + 0.04)
    );
    if (colorHex != null) lineSeg.material.color.setHex(colorHex);
    lineSeg.visible = true;
  }

  function updateGrabbedPropPreview() {
    if (!grabbedProp) {
      propPreviewOutline.visible = false;
      return;
    }
    let tx = snapHalf(player.x - Math.sin(player.yaw) * 2.3);
    let tz = snapHalf(player.z - Math.cos(player.yaw) * 2.3);
    let ty = Math.floor(player.y + 0.05);
    const mountType = grabbedProp.def && grabbedProp.def.mount ? grabbedProp.def.mount : "";
    let mountOk = !mountType;
    let mountFailReason = "";

    if (mountType === "ceiling") {
      if (currentHit && currentHit.ny < 0) {
        tx = snapHalf(currentHit.px != null ? currentHit.px : currentHit.bx + 0.5);
        tz = snapHalf(currentHit.pz != null ? currentHit.pz : currentHit.bz + 0.5);
        ty = Number((currentHit.by - grabbedProp.def.height).toFixed(3));
        mountOk = true;
      } else {
        ty = Number((Math.floor(player.y + 0.05) + 3.4 - grabbedProp.def.height).toFixed(3));
        mountFailReason = "천장 블록을 조준해야 배치할 수 있습니다.";
      }
    } else if (mountType === "wall") {
      if (currentHit && currentHit.ny === 0 && (currentHit.nx !== 0 || currentHit.nz !== 0)) {
        grabbedProp.rotY = Math.atan2(currentHit.nx, currentHit.nz);
        tx = currentHit.nx > 0
          ? Number((currentHit.bx + 1 + grabbedProp.def.halfZ).toFixed(3))
          : currentHit.nx < 0
          ? Number((currentHit.bx - grabbedProp.def.halfZ).toFixed(3))
          : snapHalf(currentHit.px != null ? currentHit.px : currentHit.bx + 0.5);
        tz = currentHit.nz > 0
          ? Number((currentHit.bz + 1 + grabbedProp.def.halfZ).toFixed(3))
          : currentHit.nz < 0
          ? Number((currentHit.bz - grabbedProp.def.halfZ).toFixed(3))
          : snapHalf(currentHit.pz != null ? currentHit.pz : currentHit.bz + 0.5);
        ty = Number(Math.min(currentHit.by + 0.5, Math.max(Math.floor(player.y + 0.05) + 0.35, currentHit.by)).toFixed(3));
        const span = Math.max(0, (grabbedProp.def.halfX || 0.5) - 0.05);
        const yChecks = [Math.floor(ty + 0.05), Math.floor(ty + (grabbedProp.def.height || 0.8) - 0.05)];
        let blockedCorner = false;
        for (let yi = 0; yi < yChecks.length && !blockedCorner; yi++) {
          const cy = yChecks[yi];
          if (currentHit.nx !== 0) {
            const cx = Math.floor(tx);
            if (getBlockAt(cx, cy, Math.floor(tz - span)) || getBlockAt(cx, cy, Math.floor(tz + span))) blockedCorner = true;
          } else {
            const cz = Math.floor(tz);
            if (getBlockAt(Math.floor(tx - span), cy, cz) || getBlockAt(Math.floor(tx + span), cy, cz)) blockedCorner = true;
          }
        }
        if (blockedCorner) {
          mountFailReason = "모서리 벽과 겹쳐 부착할 수 없습니다.";
        } else {
          mountOk = true;
        }
      } else {
        ty = Number((Math.floor(player.y + 0.05) + 1.1).toFixed(3));
        mountFailReason = "벽면 블록을 조준해야 부착할 수 있습니다.";
      }
    } else {
      let placedOnProp = false;
      const propTargets = placedProps.filter((p) => p.group.visible && (!grabbedProp || p.id !== grabbedProp.id));
      if (propTargets.length > 0) {
        const maxReach = CREATIVE_REACH;
        raycaster.setFromCamera(centerVec, camera);
        const pHits = raycaster.intersectObjects(
          propTargets.map((p) => p.group),
          true
        );
        if (pHits.length > 0 && pHits[0].distance <= maxReach) {
          const ph = pHits[0];
          const blockDist = currentHit && currentHit.dist != null ? currentHit.dist : Infinity;
          if (ph.distance <= blockDist + 0.05) {
            let obj = ph.object;
            while (obj && !obj.userData.propInstanceId && obj.parent) obj = obj.parent;
            const hitProp =
              obj && obj.userData && obj.userData.propInstanceId
                ? placedProps.find((p) => p.id === obj.userData.propInstanceId)
                : null;
            if (hitProp && hitProp.def && !hitProp.def.mount) {
              tx = snapHalf(ph.point.x);
              tz = snapHalf(ph.point.z);
              ty = Number((hitProp.y + hitProp.def.height).toFixed(3));
              placedOnProp = true;
            }
          }
        }
      }

      if (!placedOnProp && currentHit && currentHit.ny >= 0) {
        if (currentHit.ny > 0) {
          tx = snapHalf(currentHit.px != null ? currentHit.px : currentHit.bx + 0.5);
          tz = snapHalf(currentHit.pz != null ? currentHit.pz : currentHit.bz + 0.5);
          ty = currentHit.by + 1;
        } else {
          const px = currentHit.px != null ? currentHit.px : currentHit.bx + 0.5;
          const pz = currentHit.pz != null ? currentHit.pz : currentHit.bz + 0.5;
          tx = snapHalf(px + currentHit.nx * 0.25);
          tz = snapHalf(pz + currentHit.nz * 0.25);
          ty = Math.floor(player.y + 0.05);
        }
      }
    }

    grabbedProp.x = tx;
    grabbedProp.y = ty;
    grabbedProp.z = tz;
    grabbedProp.mountOk = mountOk;
    grabbedProp.mountFailReason = mountFailReason;
    grabbedProp.group.position.set(tx, ty, tz);
    grabbedProp.group.rotation.y = grabbedProp.rotY;
    const valid = mountOk && canEditPropAt(tx, ty, tz).ok;
    syncOutlineBox(propPreviewOutline, grabbedProp, valid ? 0x2dd4bf : 0xf43f5e);
  }

  // Members always sync prop edits. Guests sync only inside personal worlds, where the server
  // keeps their props; in the main world a guest's furniture stays local to the browser.
  function canSyncPropEdits() {
    return !authState.isGuest || isPersonalWorld();
  }

  function canMutateProp(target, verb) {
    if (!target) return { ok: false, reason: "" };
    if (authState.isHuiyeol || isMyPersonalWorld()) return { ok: true };
    if (isPersonalWorld()) {
      const vp = canVisitorBuildHere();
      if (!vp.ok) return vp;
      if (target.ownerKey && !isMyOwnerKey(target.ownerKey)) {
        return { ok: false, reason: `다른 사람의 가구는 ${verb || "수정"}할 수 없습니다.` };
      }
      return { ok: true };
    }
    const lockedReason = getUnclaimedRoomReason(target);
    if (lockedReason) return { ok: false, reason: lockedReason };
    const targetRoom = findRoomInteriorAt(target.x, target.y, target.z);
    const assigned = targetRoom && roomAssignments[targetRoom.id];
    const isInOwnRoom = Boolean(assigned && isRoomMember(assigned));
    if (assigned && assigned.ownerKey && !isInOwnRoom) {
      return { ok: false, reason: `ROOM ${targetRoom.id}은(는) ${assigned.owner}님의 개인 방입니다.` };
    }
    if (target.ownerKey && !isMyOwnerKey(target.ownerKey) && !isInOwnRoom) {
      return { ok: false, reason: `다른 사람의 가구는 ${verb || "수정"}할 수 없습니다.` };
    }
    return { ok: true };
  }

  // Sends a prop that was already changed locally; onRefused(prop) puts it back if the server says no.
  function sendPropUpsert(entry, onRefused, onSaved) {
    if (!canSyncPropEdits()) return;
    const reqWorldId = currentWorldId;
    postAction({
      action: "prop_upsert",
      name: authState.name,
      ghLogin: authState.ghLogin,
      prop: {
        id: entry.id,
        typeId: entry.typeId,
        x: entry.x,
        y: entry.y,
        z: entry.z,
        rotY: entry.rotY,
        ownerKey: entry.ownerKey,
        meta: entry.meta || undefined
      }
    }).then(async (res) => {
      if (!res || currentWorldId !== reqWorldId) return;
      if (res.ok) {
        const okJson = await res.json().catch(() => null);
        const savedMeta = okJson && okJson.prop && okJson.prop.meta;
        if (savedMeta && savedMeta.screenImageHash) {
          if (savedMeta.screenImage) propImageCache.set(savedMeta.screenImageHash, savedMeta.screenImage);
          const live = placedProps.find((p) => p.id === entry.id);
          if (live && live.meta) {
            live.meta.screenImageHash = savedMeta.screenImageHash;
            savePlacedProps();
          }
        }
        if (typeof onSaved === "function") onSaved();
        return;
      }
      if (res.status < 400 || res.status >= 500) return;
      const live = placedProps.find((p) => p.id === entry.id);
      if (live) {
        onRefused(live);
        savePlacedProps();
      }
      const errJson = await res.json().catch(() => null);
      if (errJson && errJson.error) showToast(errJson.error);
    });
  }

  function placeGrabbedProp() {
    if (!grabbedProp) return false;
    updateGrabbedPropPreview();
    if (grabbedProp.mountOk === false) {
      showToast(grabbedProp.mountFailReason || "벽 또는 천장 블록을 조준하세요.");
      return false;
    }
    const perm = canEditPropAt(grabbedProp.x, grabbedProp.y, grabbedProp.z);
    if (!perm.ok) {
      showToast(perm.reason);
      return false;
    }
    const prevState = grabbedProp.prevState;
    let placedEntry = null;
    if (grabbedProp.id) {
      // Moving existing prop
      const existing = placedProps.find((p) => p.id === grabbedProp.id);
      if (existing) {
        existing.x = grabbedProp.x;
        existing.y = grabbedProp.y;
        existing.z = grabbedProp.z;
        existing.rotY = grabbedProp.rotY;
        placedEntry = existing;
      }
      grabbedProp = null;
    } else {
      const id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const entry = {
        id,
        typeId: grabbedProp.typeId,
        x: grabbedProp.x,
        y: grabbedProp.y,
        z: grabbedProp.z,
        rotY: grabbedProp.rotY,
        ownerKey: getMyOwnerKey(),
        group: grabbedProp.group,
        def: grabbedProp.def,
        light: grabbedProp.light || null
      };
      entry.group.traverse((obj) => {
        if (obj.isMesh) obj.userData.propInstanceId = id;
      });
      applyPropShadowFlags(entry.group);
      if (entry.light) {
        entry.light.intensity = isNight ? 1.65 : 0.35;
        propLights.push(entry.light);
      }
      placedProps.push(entry);
      placedEntry = entry;
      grabbedProp = null;
    }
    savePlacedProps();
    if (placedEntry) {
      sendPropUpsert(placedEntry, (live) => {
        if (prevState) {
          Object.assign(live, prevState);
          live.group.position.set(live.x, live.y, live.z);
          live.group.rotation.y = live.rotY;
          return;
        }
        removePlacedPropNow(live, true);
      });
    }
    playVoxelSfx("place");
    propPreviewOutline.visible = false;
    renderPropActionBar();
    return true;
  }

  function cancelGrabbedProp() {
    if (!grabbedProp) return;
    if (grabbedProp.id && grabbedProp.prevState) {
      const existing = placedProps.find((p) => p.id === grabbedProp.id);
      if (existing) {
        existing.x = grabbedProp.prevState.x;
        existing.y = grabbedProp.prevState.y;
        existing.z = grabbedProp.prevState.z;
        existing.rotY = grabbedProp.prevState.rotY;
        existing.group.position.set(existing.x, existing.y, existing.z);
        existing.group.rotation.y = existing.rotY;
      }
    } else {
      scene.remove(grabbedProp.group);
      disposePropGroup(grabbedProp.group);
    }
    grabbedProp = null;
    propPreviewOutline.visible = false;
    renderPropActionBar();
  }

  // A seat counts as taken when a seated remote player is within 0.55m (XZ) and 1.2m (Y) of it.
  // Seated avatars stand at seat.y - 0.42, matching toggleSit below.
  const SEAT_TAKEN_RADIUS = 0.55;
  const SEAT_TAKEN_HEIGHT = 1.2;
  let seatSearchHitTaken = false;
  function isSeatOccupiedByRemote(seat) {
    if (!seat) return false;
    for (const entry of remotePlayers.values()) {
      const d = entry && entry.data;
      if (!d || !d.sitting) continue;
      if (Math.hypot(d.x - seat.x, d.z - seat.z) > SEAT_TAKEN_RADIUS) continue;
      if (Math.abs(d.y - (seat.y - 0.42)) > SEAT_TAKEN_HEIGHT) continue;
      return true;
    }
    return false;
  }

  function getPropSeatCandidates(propEntry) {
    if (!propEntry || !propEntry.def || !propEntry.def.sittable) return [];
    const h = propEntry.def.seatHeight || 0.48;
    const rotY = propEntry.rotY || 0;
    const offsets = Array.isArray(propEntry.def.seatOffsets) && propEntry.def.seatOffsets.length > 0
      ? propEntry.def.seatOffsets
      : [{ x: 0, z: 0 }];
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    return offsets.map((off) => ({
      x: propEntry.x + (off.x || 0) * c + (off.z || 0) * s,
      y: propEntry.y + h,
      z: propEntry.z - (off.x || 0) * s + (off.z || 0) * c,
      yaw: rotY + Math.PI,
      isSmokingSeat: false,
      label: propEntry.def.name,
      propId: propEntry.id
    }));
  }

  function findNearestSeat() {
    const candidates = [];
    // Static seats belong to main-world furniture, which personal worlds do not show.
    if (!isPersonalWorld()) staticSeats.forEach((s) => candidates.push(s));
    placedProps.forEach((p) => {
      if (p.def && p.def.sittable && (!grabbedProp || grabbedProp.id !== p.id)) {
        const propSeats = getPropSeatCandidates(p);
        for (let j = 0; j < propSeats.length; j++) candidates.push(propSeats[j]);
      }
    });
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const s = candidates[i];
      const dx = s.x - player.x;
      const dy = s.y - player.y;
      const dz = s.z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.6 || Math.abs(dy) > 1.8) continue;
      if (isSeatOccupiedByRemote(s)) {
        seatSearchHitTaken = true;
        continue;
      }
      const dot = dist > 0.05 ? (dx * fx + dz * fz) / dist : 1;
      const score = dist - dot * 0.8;
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  function findPropSeat(propEntry) {
    const seats = getPropSeatCandidates(propEntry);
    if (seats.length === 0) return null;
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < seats.length; i++) {
      const seat = seats[i];
      if (isSeatOccupiedByRemote(seat)) {
        seatSearchHitTaken = true;
        continue;
      }
      const d = Math.hypot(seat.x - player.x, seat.z - player.z);
      if (d < bestDist) {
        bestDist = d;
        best = seat;
      }
    }
    return best;
  }

  let selectedProp = null;

  function updatePropTargeting() {
    if (!isPlaying || propMenuOpen || invMenuOpen || isChatTyping() || isAnyModalOpen()) {
      aimedProp = null;
      aimedSeat = null;
      aimedDoor = null;
      renderPropActionBar();
      return;
    }
    if (grabbedProp) {
      updateGrabbedPropPreview();
      aimedProp = null;
      aimedSeat = null;
      aimedDoor = null;
      renderPropActionBar();
      return;
    }

    if (selectedProp) {
      const stillExists = placedProps.some((p) => p.id === selectedProp.id);
      const distSel = Math.hypot(selectedProp.x - player.x, selectedProp.y - player.y, selectedProp.z - player.z);
      if (!stillExists || distSel > TAP_SELECT_REACH + 1.0) selectedProp = null;
    }

    // Raycast placedProps (reject props occluded behind closer solid blocks)
    aimedProp = null;
    if (placedProps.length > 0) {
      const propGroups = [];
      for (let i = 0; i < placedProps.length; i++) {
        if (placedProps[i].group.visible) propGroups.push(placedProps[i].group);
      }
      if (propGroups.length > 0) {
        raycaster.setFromCamera(centerVec, camera);
        const hits = raycaster.intersectObjects(propGroups, true);
        const blockDist = currentHit && currentHit.dist != null ? currentHit.dist : Infinity;
        if (hits.length > 0 && hits[0].distance <= 5.5 && hits[0].distance <= blockDist + 0.05) {
          let obj = hits[0].object;
          while (obj && !obj.userData.propInstanceId && obj.parent) obj = obj.parent;
          if (obj && obj.userData && obj.userData.propInstanceId) {
            aimedProp = placedProps.find((p) => p.id === obj.userData.propInstanceId) || null;
          }
        }
      }
    }
    aimedSeat = findNearestSeat();
    aimedDoor = findNearestDoor();
    renderPropActionBar();
  }

  // Mobile tap-to-select: a short, still tap on the canvas picks the placed prop under the finger.
  const TAP_SELECT_MAX_MS = 260;
  const TAP_SELECT_MAX_MOVE_PX = 12;
  const TAP_SELECT_REACH = 7.5;
  const tapNdc = new THREE.Vector2();
  const tapRayDir = new THREE.Vector3();

  // True when a solid voxel sits between the camera and a point `dist` metres along the tap ray.
  function isTapRayBlocked(origin, dir, dist) {
    for (let t = 0.2; t < dist - 0.1; t += 0.2) {
      const bx = Math.floor(origin.x + dir.x * t);
      const by = Math.floor(origin.y + dir.y * t);
      const bz = Math.floor(origin.z + dir.z * t);
      if (isOpaqueAt(bx, by, bz)) return true;
    }
    return false;
  }

  function selectPropAtScreenPoint(clientX, clientY) {
    if (!isPlaying || grabbedProp || propMenuOpen || invMenuOpen || isAnyModalOpen()) return false;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    tapNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    let picked = null;
    if (placedProps.length > 0) {
      const visibleGroups = [];
      for (let i = 0; i < placedProps.length; i++) {
        if (placedProps[i].group.visible) visibleGroups.push(placedProps[i].group);
      }
      if (visibleGroups.length > 0) {
        raycaster.setFromCamera(tapNdc, camera);
        tapRayDir.copy(raycaster.ray.direction);
        const hits = raycaster.intersectObjects(visibleGroups, true);
        const hit = hits.length > 0 && hits[0].distance <= TAP_SELECT_REACH ? hits[0] : null;
        if (hit && !isTapRayBlocked(raycaster.ray.origin, tapRayDir, hit.distance)) {
          let obj = hit.object;
          while (obj && !obj.userData.propInstanceId && obj.parent) obj = obj.parent;
          if (obj && obj.userData && obj.userData.propInstanceId) {
            picked = placedProps.find((p) => p.id === obj.userData.propInstanceId) || null;
          }
        }
      }
    }
    // Tapping empty space clears the selection.
    selectedProp = picked;
    lastPropActionSig = "";
    renderPropActionBar();
    return Boolean(picked);
  }

  function toggleSit() {
    if (sittingSeat) {
      player.x = sittingSeat.prevX;
      player.y = sittingSeat.prevY;
      player.z = sittingSeat.prevZ;
      player.vy = 0;
      player.onGround = true;
      sittingSeat = null;
      showToast("자리에서 일어났습니다.");
      renderPropActionBar();
      sendMove(true);
      return;
    }
    if (!sittingSeat && selectedProp && selectedProp.def && selectedProp.def.isDisplay) {
      openSamtanModal(selectedProp);
      return;
    }
    // aimedSeat is refreshed per frame, so recheck it against seated remote players.
    seatSearchHitTaken = false;
    const freshAimed = aimedSeat && !isSeatOccupiedByRemote(aimedSeat) ? aimedSeat : null;
    if (aimedSeat && !freshAimed) seatSearchHitTaken = true;
    const seat = findPropSeat(selectedProp) || freshAimed || findNearestSeat();
    if (!seat) {
      if (seatSearchHitTaken) showToast("주변 좌석이 모두 사용 중입니다.");
      return;
    }
    if (grabbedProp) cancelGrabbedProp();
    selectedProp = null;
    sittingSeat = {
      x: seat.x,
      y: seat.y,
      z: seat.z,
      prevX: player.x,
      prevY: player.y,
      prevZ: player.z,
      isSmokingSeat: Boolean(seat.isSmokingSeat),
      label: seat.label || "의자",
      propId: seat.propId || ""
    };
    player.x = seat.x;
    player.z = seat.z;
    player.y = seat.y - 0.42;
    if (seat.propId && Number.isFinite(seat.yaw)) player.yaw = seat.yaw;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    isFlying = false;
    refreshGameModeUI();
    if (sittingSeat.isSmokingSeat) {
      showToast(`${sittingSeat.label}에 앉았습니다 (E: ${smokeSession.lit ? "한 모금" : "불 붙이기"} · F/Space: 일어서기)`);
    } else {
      showToast(`${sittingSeat.label}에 앉았습니다 (F 또는 Space로 일어서기)`);
    }
    renderPropActionBar();
    sendMove(true);
  }

  function grabOrPlaceProp() {
    if (grabbedProp) {
      placeGrabbedProp();
      return;
    }
    const target = selectedProp || aimedProp;
    if (!target) return;
    const perm = canMutateProp(target, "이동");
    if (!perm.ok) {
      if (perm.reason) showToast(perm.reason);
      return;
    }
    selectedProp = null;
    grabbedProp = {
      id: target.id,
      typeId: target.typeId,
      group: target.group,
      def: target.def,
      light: target.light,
      rotY: target.rotY || 0,
      ownerKey: target.ownerKey,
      prevState: { x: target.x, y: target.y, z: target.z, rotY: target.rotY || 0 }
    };
    updateGrabbedPropPreview();
    renderPropActionBar();
    showToast(
      target.def.mount === "wall"
        ? `${target.def.name} 들기 — 벽 조준 후 V/클릭: 부착`
        : `${target.def.name} 들기 — R: 회전 · V/클릭: 놓기`
    );
  }

  function rotateActiveProp() {
    if (grabbedProp) {
      if (grabbedProp.def && grabbedProp.def.mount === "wall") return;
      grabbedProp.rotY = (grabbedProp.rotY || 0) + Math.PI / 4;
      grabbedProp.group.rotation.y = grabbedProp.rotY;
      playVoxelSfx("place");
      return;
    }
    const target = selectedProp;
    if (target) {
      if (target.def && target.def.mount === "wall") return;
      const perm = canMutateProp(target, "회전");
      if (!perm.ok) {
        if (perm.reason) showToast(perm.reason);
        return;
      }
      const prevRotY = target.rotY || 0;
      target.rotY = prevRotY + Math.PI / 4;
      target.group.rotation.y = target.rotY;
      savePlacedProps();
      sendPropUpsert(target, (live) => {
        live.rotY = prevRotY;
        live.group.rotation.y = prevRotY;
      });
      playVoxelSfx("place");
    }
  }

  function removePlacedPropNow(targetProp, fromRemote) {
    if (!targetProp) return;
    const idx = placedProps.findIndex((p) => p.id === targetProp.id);
    if (idx < 0) return;
    if (holdDelete && holdDelete.kind === "prop" && holdDelete.prop && holdDelete.prop.id === targetProp.id) {
      cancelHoldDelete();
    }
    const savedRec = {
      id: targetProp.id,
      typeId: targetProp.typeId,
      x: targetProp.x,
      y: targetProp.y,
      z: targetProp.z,
      rotY: targetProp.rotY || 0,
      ownerKey: targetProp.ownerKey || "",
      meta: targetProp.meta ? Object.assign({}, targetProp.meta) : undefined
    };
    if (targetProp.light) {
      const li = propLights.indexOf(targetProp.light);
      if (li >= 0) propLights.splice(li, 1);
    }
    if (sittingSeat && sittingSeat.propId === targetProp.id) {
      toggleSit();
    }
    scene.remove(targetProp.group);
    disposePropGroup(targetProp.group);
    placedProps.splice(idx, 1);
    if (aimedProp && aimedProp.id === targetProp.id) aimedProp = null;
    if (selectedProp && selectedProp.id === targetProp.id) selectedProp = null;
    savePlacedProps();
    if (!fromRemote && canSyncPropEdits()) {
      const reqWorldId = currentWorldId;
      postAction({
        action: "prop_del",
        id: targetProp.id,
        name: authState.name,
        ghLogin: authState.ghLogin
      }).then(async (res) => {
        if (!res || currentWorldId !== reqWorldId || res.ok || res.status < 400 || res.status >= 500) return;
        if (!placedProps.some((p) => p.id === savedRec.id)) {
          addPropInstanceFromData(savedRec);
        }
        savePlacedProps();
        renderPropActionBar();
        const errJson = await res.json().catch(() => null);
        showToast((errJson && errJson.error) || "가구를 삭제할 수 없습니다.");
      });
    }
    playVoxelSfx("break");
    renderPropActionBar();
  }

  function deleteActiveProp() {
    if (grabbedProp) {
      cancelGrabbedProp();
      return;
    }
    if (selectedProp) {
      startHoldDeleteProp(selectedProp);
    }
  }

  // Hold-to-Delete State (0.65s hold with fade-out to prevent accidental tap deletion)
  const HOLD_DELETE_MS = 650;
  let holdDelete = null;

  function cancelHoldDelete() {
    if (!holdDelete) return;
    if (holdDelete.kind === "prop" && Array.isArray(holdDelete.savedMats)) {
      holdDelete.savedMats.forEach((rec) => {
        rec.mesh.material = rec.orig;
        rec.clones.forEach((cm) => {
          if (cm && typeof cm.dispose === "function") cm.dispose();
        });
      });
    }
    breakOverlayMesh.visible = false;
    breakOverlayMesh.material.opacity = 0;
    highlightMesh.material.color.setHex(0xf8fafc);
    if (holdDeleteWrap) holdDeleteWrap.classList.add("hidden");
    if (holdDeleteFill) holdDeleteFill.style.width = "0%";
    holdDelete = null;
  }

  let mineButtonHeld = false;
  let nextAutoMineTs = 0;
  let lastPvpAttackTs = 0;
  let lastPebbleThrowTs = 0;
  let lastGunFireTs = 0;
  const tempPvpDir = new THREE.Vector3();
  const thrownPebbles = [];
  const gunTracers = [];
  const pebbleProjGeo = ensureWhiteVertexColors(new THREE.SphereGeometry(0.085, 8, 6));

  function throwPebble() {
    const now = performance.now();
    if (now - lastPebbleThrowTs < 380) return true;
    lastPebbleThrowTs = now;
    camera.getWorldDirection(tempPvpDir);
    const mesh = new THREE.Mesh(pebbleProjGeo, blockMaterials.stone);
    const px = camera.position.x + tempPvpDir.x * 0.48;
    const py = camera.position.y + tempPvpDir.y * 0.48 - 0.06;
    const pz = camera.position.z + tempPvpDir.z * 0.48;
    const vx = tempPvpDir.x * 22;
    const vy = tempPvpDir.y * 22 + 2.2;
    const vz = tempPvpDir.z * 22;
    mesh.position.set(px, py, pz);
    scene.add(mesh);
    thrownPebbles.push({
      mesh,
      vx,
      vy,
      vz,
      age: 0,
      isRemote: false
    });
    playVoxelSfx("throw");
    postAction({
      action: "pebble",
      px: Number(px.toFixed(2)),
      py: Number(py.toFixed(2)),
      pz: Number(pz.toFixed(2)),
      vx: Number(vx.toFixed(2)),
      vy: Number(vy.toFixed(2)),
      vz: Number(vz.toFixed(2))
    });
    return true;
  }

  function fireCreativeGun() {
    const now = performance.now();
    if (now - lastGunFireTs < 260) return true;
    lastGunFireTs = now;
    camera.getWorldDirection(tempPvpDir);
    playVoxelSfx("gunshot");

    const ox = camera.position.x;
    const oy = camera.position.y;
    const oz = camera.position.z;
    const maxDist = 65;
    let wallDist = maxDist;
    for (let d = 0.6; d <= maxDist; d += 0.45) {
      const rx = Math.floor(ox + tempPvpDir.x * d);
      const ry = Math.floor(oy + tempPvpDir.y * d);
      const rz = Math.floor(oz + tempPvpDir.z * d);
      if (getBlockAt(rx, ry, rz) !== null) {
        wallDist = d;
        break;
      }
    }

    let hitCid = null;
    let hitDist = wallDist;
    remotePlayers.forEach((entry, cid) => {
      const px = entry.grp.position.x;
      const py = entry.grp.position.y + 1.15;
      const pz = entry.grp.position.z;
      const ex = px - ox;
      const ey = py - oy;
      const ez = pz - oz;
      const proj = ex * tempPvpDir.x + ey * tempPvpDir.y + ez * tempPvpDir.z;
      if (proj < 0.3 || proj >= hitDist) return;
      const cx = ox + tempPvpDir.x * proj - px;
      const cy = oy + tempPvpDir.y * proj - py;
      const cz = oz + tempPvpDir.z * proj - pz;
      const horizSq = cx * cx + cz * cz;
      if (horizSq <= 0.42 * 0.42 && Math.abs(cy) <= 0.95) {
        hitDist = proj;
        hitCid = cid;
      }
    });

    const startPt = new THREE.Vector3(
      ox + tempPvpDir.x * 0.45,
      oy + tempPvpDir.y * 0.45 - 0.08,
      oz + tempPvpDir.z * 0.45
    );
    const endPt = new THREE.Vector3(
      ox + tempPvpDir.x * hitDist,
      oy + tempPvpDir.y * hitDist,
      oz + tempPvpDir.z * hitDist
    );
    const lineGeo = new THREE.BufferGeometry().setFromPoints([startPt, endPt]);
    const lineMat = new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 });
    const line = new THREE.Line(lineGeo, lineMat);
    scene.add(line);
    gunTracers.push({ line, geo: lineGeo, mat: lineMat, age: 0, maxAge: 0.14 });
    postAction({
      action: "gun_shot",
      x1: startPt.x,
      y1: startPt.y,
      z1: startPt.z,
      x2: endPt.x,
      y2: endPt.y,
      z2: endPt.z
    });

    if (hitCid) {
      const victim = remotePlayers.get(hitCid);
      if (victim) victim.hitTimer = 0.45;
      playVoxelSfx("punch");
      if (pvpEnabled) {
        postAction({
          action: "player_attack",
          targetCid: hitCid,
          damage: MAX_PLAYER_HP,
          name: authState.name,
          fromX: player.x,
          fromZ: player.z
        });
      }
    }
    return true;
  }

  function tryUseHeldTool() {
    const blk = HOTBAR_BLOCKS[activeSlotIdx];
    if (!blk || !blk.isTool) return false;
    if (blk.id === "pebble") return throwPebble();
    if (blk.id === "gun") return fireCreativeGun();
    return false;
  }

  function updateCombatProjectiles(dt) {
    for (let i = thrownPebbles.length - 1; i >= 0; i--) {
      const p = thrownPebbles[i];
      p.age += dt;
      p.vy -= 18 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      let remove = p.age > 3.5;
      if (!remove) {
        const bx = Math.floor(p.mesh.position.x);
        const by = Math.floor(p.mesh.position.y);
        const bz = Math.floor(p.mesh.position.z);
        if (getBlockAt(bx, by, bz) !== null) {
          playVoxelSfx("break");
          remove = true;
        }
      }
      if (!remove && !p.isRemote) {
        for (const [cid, entry] of remotePlayers.entries()) {
          const dx = p.mesh.position.x - entry.grp.position.x;
          const dy = p.mesh.position.y - (entry.grp.position.y + 1.15);
          const dz = p.mesh.position.z - entry.grp.position.z;
          if (dx * dx + dz * dz <= 0.55 * 0.55 && Math.abs(dy) <= 0.92) {
            entry.hitTimer = 0.36;
            playVoxelSfx("punch");
            if (pvpEnabled) {
              postAction({
                action: "player_attack",
                targetCid: cid,
                damage: 1,
                name: authState.name,
                fromX: p.mesh.position.x,
                fromZ: p.mesh.position.z
              });
            }
            remove = true;
            break;
          }
        }
      }
      if (remove) {
        scene.remove(p.mesh);
        thrownPebbles.splice(i, 1);
      }
    }

    for (let i = gunTracers.length - 1; i >= 0; i--) {
      const tr = gunTracers[i];
      tr.age += dt;
      if (tr.age >= tr.maxAge) {
        scene.remove(tr.line);
        tr.geo.dispose();
        tr.mat.dispose();
        gunTracers.splice(i, 1);
      } else {
        tr.mat.opacity = Math.max(0, 1 - tr.age / tr.maxAge);
      }
    }
  }

  // Melee punch; with PvP off the click falls through to normal block editing.
  function tryAttackRemotePlayer() {
    if (!pvpEnabled || !multiplayerConnected || remotePlayers.size === 0) return false;
    const now = performance.now();
    if (now - lastPvpAttackTs < 550) return false;
    camera.getWorldDirection(tempPvpDir);
    let bestCid = null;
    let bestDist = 3.6;
    remotePlayers.forEach((entry, cid) => {
      const dx = entry.grp.position.x - player.x;
      const dy = (entry.grp.position.y + 1.15) - (player.y + player.eyeHeight);
      const dz = entry.grp.position.z - player.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > bestDist || d < 0.1) return;
      const dot = (dx * tempPvpDir.x + dy * tempPvpDir.y + dz * tempPvpDir.z) / d;
      if (dot > 0.86) {
        bestDist = d;
        bestCid = cid;
      }
    });
    if (!bestCid) return false;
    // Verify line-of-sight so punches cannot land through solid walls
    const eyeX = player.x;
    const eyeY = player.y + player.eyeHeight;
    const eyeZ = player.z;
    for (let step = 0.5; step < bestDist - 0.35; step += 0.4) {
      if (getBlockAt(Math.floor(eyeX + tempPvpDir.x * step), Math.floor(eyeY + tempPvpDir.y * step), Math.floor(eyeZ + tempPvpDir.z * step)) !== null) {
        return false;
      }
    }
    lastPvpAttackTs = now;
    playVoxelSfx("punch");
    const victimEntry = remotePlayers.get(bestCid);
    if (victimEntry) victimEntry.hitTimer = 0.36;
    const pvpDmg = (vitaBuff.tier >= 3 && now < vitaBuff.expiresAt) ? 2 : 1;
    postAction({
      action: "player_attack",
      targetCid: bestCid,
      damage: pvpDmg,
      name: authState.name,
      fromX: player.x,
      fromZ: player.z
    });
    return true;
  }

  function startHoldDeleteBlock() {
    if (!currentHit) return;
    const { bx, by, bz } = currentHit;
    const perm = canEditAt(bx, by, bz, "del");
    if (!perm.ok) {
      showToast(perm.reason);
      return;
    }
    cancelHoldDelete();
    const dur = 130;
    holdDelete = {
      kind: "block",
      bx,
      by,
      bz,
      startTs: performance.now(),
      duration: dur
    };
    breakOverlayMesh.position.set(bx + 0.5, by + 0.5, bz + 0.5);
    breakOverlayMesh.material.opacity = 0;
    breakOverlayMesh.visible = true;
    if (holdDeleteLabel) holdDeleteLabel.textContent = "꾹 눌러서 블록 제거...";
    if (holdDeleteFill) holdDeleteFill.style.width = "0%";
    if (holdDeleteWrap) holdDeleteWrap.classList.remove("hidden");
  }

  function startHoldDeleteProp(targetProp) {
    if (!targetProp) return;
    const perm = canMutateProp(targetProp, "삭제");
    if (!perm.ok) {
      if (perm.reason) showToast(perm.reason);
      return;
    }
    cancelHoldDelete();
    const savedMats = [];
    targetProp.group.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const orig = obj.material;
      const cloneMat = (m) => {
        const c = m.clone();
        c.transparent = true;
        c.opacity = m.opacity !== undefined ? m.opacity : 1;
        return c;
      };
      if (Array.isArray(orig)) {
        const clones = orig.map(cloneMat);
        obj.material = clones;
        savedMats.push({ mesh: obj, orig, clones });
      } else {
        const c = cloneMat(orig);
        obj.material = c;
        savedMats.push({ mesh: obj, orig, clones: [c] });
      }
    });
    holdDelete = {
      kind: "prop",
      prop: targetProp,
      savedMats,
      startTs: performance.now(),
      duration: HOLD_DELETE_MS
    };
    if (holdDeleteLabel) holdDeleteLabel.textContent = `${targetProp.def.name} 삭제 중...`;
    if (holdDeleteFill) holdDeleteFill.style.width = "0%";
    if (holdDeleteWrap) holdDeleteWrap.classList.remove("hidden");
  }

  function updateHoldDelete(now) {
    if (!holdDelete) {
      if (mineButtonHeld && isPlaying && !propMenuOpen && !isChatTyping() && currentHit && now >= nextAutoMineTs) {
        startHoldDeleteBlock();
      }
      return;
    }
    if (!isPlaying || propMenuOpen || isChatTyping()) {
      cancelHoldDelete();
      return;
    }
    const p = Math.min(1, Math.max(0, (now - holdDelete.startTs) / holdDelete.duration));
    if (holdDeleteFill) holdDeleteFill.style.width = `${Math.round(p * 100)}%`;

    if (holdDelete.kind === "block") {
      if (
        !currentHit ||
        currentHit.bx !== holdDelete.bx ||
        currentHit.by !== holdDelete.by ||
        currentHit.bz !== holdDelete.bz
      ) {
        cancelHoldDelete();
        return;
      }
      breakOverlayMesh.visible = true;
      breakOverlayMesh.material.opacity = p * 0.72;
      highlightMesh.material.color.setRGB(1.0, 1.0 - p * 0.75, 1.0 - p * 0.75);
      if (p >= 1) {
        mineTargetBlockNow();
        cancelHoldDelete();
        nextAutoMineTs = now + 65;
      }
    } else if (holdDelete.kind === "prop") {
      const targetProp = holdDelete.prop;
      if (!targetProp || !placedProps.includes(targetProp)) {
        cancelHoldDelete();
        return;
      }
      const nextAlpha = Math.max(0.12, 1.0 - p * 0.88);
      holdDelete.savedMats.forEach((rec) => {
        rec.clones.forEach((cm) => {
          cm.opacity = nextAlpha;
        });
      });
      if (p >= 1) {
        cancelHoldDelete();
        removePlacedPropNow(targetProp);
      }
    }
  }

  let lastPropActionSig = "";
  function renderPropActionBar() {
    syncOutlineBox(selectedPropOutline, !grabbedProp && isPlaying ? selectedProp : null, 0x5eead4);
    if (!propActionBar) return;
    if (!isPlaying || propMenuOpen || invMenuOpen || isChatTyping()) {
      propActionBar.classList.add("hidden");
      lastPropActionSig = "";
      return;
    }
    const specialAct = typeof getNearbySpecialInteract === "function" ? getNearbySpecialInteract() : null;
    const vendingAct = !grabbedProp && !sittingSeat && !aimedDoor ? getNearbyVendingInteract() : null;
    // X puts the cigarette out only when no prop is waiting for the same key
    const extinguishLabel = selectedProp ? "끄기" : "끄기 (X)";
    const smokeSig = smokeSession.lit ? `lit:${extinguishLabel}` : "unlit";
    const vendingSig = vendingAct ? vendingAct.label : "";
    const sig = grabbedProp
      ? `g:${grabbedProp.id || "new"}:${grabbedProp.def.name}`
      : sittingSeat
      ? `s:${sittingSeat.label}:${sittingSeat.isSmokingSeat ? 1 : 0}:${smokeSig}`
      : specialAct
      ? `sp:${specialAct.label}:${vendingSig}:${smokeSig}|${selectedProp ? selectedProp.id : ""}`
      : `a:${smokeSig}|${vendingSig}|${aimedDoor ? `${aimedDoor.roomId}:${aimedDoor.isOpen ? 1 : 0}` : ""}|${aimedSeat && aimedSeat.isStatic ? aimedSeat.label : ""}|${selectedProp ? selectedProp.id : ""}`;
    if (sig === lastPropActionSig) return;
    lastPropActionSig = sig;

    const btns = [];
    if (grabbedProp) {
      btns.push(`<span class="prop-action-lbl">${grabbedProp.def.name}</span>`);
      btns.push(`<button type="button" class="prop-act-btn primary" data-pact="place">배치 (V)</button>`);
      if (grabbedProp.def.mount !== "wall") {
        btns.push(`<button type="button" class="prop-act-btn" data-pact="rotate">회전 45° (R)</button>`);
      }
      btns.push(`<button type="button" class="prop-act-btn danger" data-pact="cancel">취소 (X)</button>`);
    } else if (sittingSeat) {
      btns.push(`<span class="prop-action-lbl">${sittingSeat.label} 착석 중</span>`);
      if (sittingSeat.isSmokingSeat) {
        btns.push(`<button type="button" class="prop-act-btn primary" data-pact="puff">${smokeSession.lit ? "한 모금 (E)" : "불 붙이기 (E)"}</button>`);
      }
      btns.push(`<button type="button" class="prop-act-btn ${sittingSeat.isSmokingSeat ? "" : "primary"}" data-pact="sit">일어나기 (F)</button>`);
    } else {
      if (specialAct) {
        btns.push(`<button type="button" class="prop-act-btn primary" data-pact="special">${specialAct.label}</button>`);
      } else {
        if (aimedDoor) {
          btns.push(`<button type="button" class="prop-act-btn primary" data-pact="door">${aimedDoor.roomId}호 ${aimedDoor.isOpen ? "문 닫기" : "문 열기"} (E)</button>`);
        }
        if (aimedSeat && aimedSeat.isStatic) {
          btns.push(`<button type="button" class="prop-act-btn primary" data-pact="sit">${aimedSeat.label} 앉기 (F)</button>`);
        }
      }
      if (vendingAct) {
        btns.push(`<button type="button" class="prop-act-btn ${specialAct ? "" : "primary"}" data-pact="vending">${vendingAct.label}</button>`);
      }
      if (selectedProp) {
        btns.push(`<span class="prop-action-lbl">${selectedProp.def.name}</span>`);
        if (selectedProp.def.isDisplay) {
          btns.push(`<button type="button" class="prop-act-btn primary" data-pact="screen">화면 보기·편집 (F)</button>`);
        }
        if (selectedProp.def.sittable) {
          btns.push(`<button type="button" class="prop-act-btn primary" data-pact="sit">앉기 (F)</button>`);
        }
        btns.push(`<button type="button" class="prop-act-btn" data-pact="grab">들기 (V)</button>`);
        if (selectedProp.def.mount !== "wall") {
          btns.push(`<button type="button" class="prop-act-btn" data-pact="rotate">회전 (R)</button>`);
        }
        btns.push(`<button type="button" class="prop-act-btn danger" data-pact="del">꾹 눌러 삭제 (X)</button>`);
        btns.push(`<button type="button" class="prop-act-btn" data-pact="unselect">닫기</button>`);
      }
    }
    if (smokeSession.lit && !grabbedProp) {
      if (!sittingSeat || !sittingSeat.isSmokingSeat) {
        btns.push(`<button type="button" class="prop-act-btn" data-pact="puff">${aimedDoor || vendingAct ? "한 모금" : "한 모금 (E)"}</button>`);
      }
      btns.push(`<button type="button" class="prop-act-btn" data-pact="extinguish">${extinguishLabel}</button>`);
    }
    if (btns.length === 0) {
      propActionBar.classList.add("hidden");
      propActionBar.innerHTML = "";
      return;
    }
    propActionBar.innerHTML = btns.join("");
    propActionBar.classList.remove("hidden");
    propActionBar.querySelectorAll("[data-pact]").forEach((b) => {
      const act = b.getAttribute("data-pact");
      if (act === "special") {
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          const sp = typeof getNearbySpecialInteract === "function" ? getNearbySpecialInteract() : null;
          if (sp) sp.run();
        });
      } else if (act === "vending") {
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          const v = getNearbyVendingInteract();
          if (v) v.run();
        });
      } else if (act === "del") {
        const startHold = (e) => {
          e.stopPropagation();
          if (e.type === "touchstart") e.preventDefault();
          if (selectedProp) startHoldDeleteProp(selectedProp);
        };
        const stopHold = () => cancelHoldDelete();
        b.addEventListener("mousedown", startHold);
        b.addEventListener("touchstart", startHold, { passive: false });
        b.addEventListener("mouseup", stopHold);
        b.addEventListener("mouseleave", stopHold);
        b.addEventListener("touchend", stopHold, { passive: true });
        b.addEventListener("touchcancel", stopHold, { passive: true });
      } else {
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          if (act === "sit") toggleSit();
          else if (act === "screen") {
            if (selectedProp) openSamtanModal(selectedProp);
          } else if (act === "puff") triggerSmokePuff();
          else if (act === "extinguish") extinguishCigarette("담배를 껐습니다.", { recordAshtray: true });
          else if (act === "door") toggleRoomDoor(aimedDoor);
          else if (act === "place" || act === "grab") grabOrPlaceProp();
          else if (act === "rotate") rotateActiveProp();
          else if (act === "cancel") cancelGrabbedProp();
          else if (act === "unselect") {
            selectedProp = null;
            renderPropActionBar();
          }
        });
      }
    });
  }

  const MP_WORKER_ORIGIN = String((window.DILAB_CONFIG && window.DILAB_CONFIG.yhihApiOrigin) || "").replace(/\/+$/, "");
  const MP_WS_ORIGIN = String(
    (window.DILAB_CONFIG && window.DILAB_CONFIG.yhihWsOrigin) || MP_WORKER_ORIGIN.replace(/^http/i, "ws")
  ).replace(/\/+$/, "");
  const _mpOverride = (() => {
    try {
      return new URLSearchParams(location.search).get("mp") || "";
    } catch (_) {
      return "";
    }
  })();
  const _isLocalServerHost =
    location.hostname === "127.0.0.1" ||
    location.hostname === "localhost" ||
    /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[0-1])\./.test(location.hostname);
  const USE_WS_MULTIPLAYER = _mpOverride === "ws" || (!_isLocalServerHost && _mpOverride !== "local");

  let mpWs = null;
  let mpHeartbeatTimer = null;
  let mpReconnectTimer = null;
  let mpReconnectMs = 1500;
  let mpReqSeq = 0;
  const mpPendingReqs = new Map();

  function _clearMpPending(reason) {
    mpPendingReqs.forEach((p) => {
      clearTimeout(p.timer);
      p.resolve({
        ok: false,
        status: 503,
        json: async () => ({ error: reason || "연결이 끊겼습니다." })
      });
    });
    mpPendingReqs.clear();
  }

  async function postAction(payload) {
    if (idleKicked || OFFLINE_DEV_PREVIEW) return null;
    const bodyObj = Object.assign({ cid: clientId }, payload);
    if (USE_WS_MULTIPLAYER) {
      if (mpWs && mpWs.readyState === WebSocket.OPEN) {
        const fireAndForget =
          bodyObj.action === "move" ||
          bodyObj.action === "door_toggle" ||
          bodyObj.action === "pebble" ||
          bodyObj.action === "gun_shot" ||
          bodyObj.action === "leave";
        if (fireAndForget) {
          try {
            mpWs.send(JSON.stringify(bodyObj));
            return { ok: true, status: 200, json: async () => ({ ok: true }) };
          } catch (_) {}
        } else {
          return new Promise((resolve) => {
            const reqId = `r_${++mpReqSeq}`;
            const timer = setTimeout(() => {
              mpPendingReqs.delete(reqId);
              resolve({ ok: false, status: 504, json: async () => ({ error: "요청 시간 초과" }) });
            }, 5000);
            mpPendingReqs.set(reqId, { resolve, timer });
            try {
              mpWs.send(JSON.stringify(Object.assign({ reqId }, bodyObj)));
            } catch (_) {
              clearTimeout(timer);
              mpPendingReqs.delete(reqId);
              resolve(null);
            }
          });
        }
      }
      if (bodyObj.action === "move" || !wsAuthTicket || !MP_WORKER_ORIGIN) {
        // Never fall back to HTTP POST for high-frequency move packets or unauthenticated sessions
        return null;
      }
      try {
        const res = await fetch(`${MP_WORKER_ORIGIN}/api/action?world=${encodeURIComponent(currentWorldId)}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-YHIH-Ticket": wsAuthTicket
          },
          body: JSON.stringify(bodyObj)
        });
        return res;
      } catch (_) {
        return null;
      }
    }

    try {
      const res = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyObj)
      });
      return res;
    } catch (_) {
      return null;
    }
  }

  let lastMoveSentTs = 0;
  let lastSentX = -999;
  let lastSentY = -999;
  let lastSentZ = -999;
  let lastSentYaw = -999;
  let lastSentMode = "";
  function sendMove(force) {
    if (!multiplayerConnected || idleKicked) return;
    const now = performance.now();
    const dist = Math.hypot(player.x - lastSentX, player.y - lastSentY, player.z - lastSentZ);
    const dYaw = Math.abs(player.yaw - lastSentYaw);
    const isSitting = Boolean(sittingSeat);
    const isSmoking = smokeSession.lit;
    const curVehicle = vehicleState.activeVehicle || "";
    const curVitaTier = (typeof vitaBuff !== "undefined" && vitaBuff.tier > 0 && now < vitaBuff.expiresAt) ? vitaBuff.tier : 0;
    const modeSig = `${gameMode}_${isFlying ? 1 : 0}_${isSitting ? 1 : 0}_${isSmoking ? 1 : 0}_${activeSmokeStyle}_${curVehicle}_${curVitaTier}`;
    if (!force && now - lastMoveSentTs < 100) return;
    if (!force && dist < 0.03 && dYaw < 0.04 && modeSig === lastSentMode && now - lastMoveSentTs < 4000) return;
    lastMoveSentTs = now;
    lastSentX = player.x;
    lastSentY = player.y;
    lastSentZ = player.z;
    lastSentYaw = player.yaw;
    lastSentMode = modeSig;
    postAction({
      action: "move",
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      pitch: player.pitch,
      mode: gameMode,
      flying: isFlying,
      sitting: isSitting,
      smoking: isSmoking,
      smokeStyle: activeSmokeStyle,
      vehicle: curVehicle,
      vitaTier: curVitaTier
    });
  }

  function joinRoom() {
    if (idleKicked) return;
    const curVehicle = vehicleState.activeVehicle || "";
    const curVitaTier = (typeof vitaBuff !== "undefined" && vitaBuff.tier > 0 && performance.now() < vitaBuff.expiresAt) ? vitaBuff.tier : 0;
    postAction({
      action: "join",
      name: authState.name,
      ghLogin: authState.ghLogin,
      avatarUrl: authState.avatarUrl,
      faceUv: authState.faceUv,
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      pitch: player.pitch,
      mode: gameMode,
      flying: isFlying,
      sitting: Boolean(sittingSeat),
      smoking: smokeSession.lit,
      smokeStyle: activeSmokeStyle,
      vehicle: curVehicle,
      vitaTier: curVitaTier
    });
  }

  function handleMultiplayerMessage(msg) {
    if (!msg || !msg.type) return;

    if (msg.type === "init") {
      if (typeof msg.yourIsAdmin === "boolean" && !authState.isGuest) {
        authState.isHuiyeol = msg.yourIsAdmin;
        refreshGameModeUI();
      }
      extinguishCigarette();
      multiplayerConnected = true;
      guestPlacedBlocks.clear();
      editUndoStack.length = 0;
      if (grabbedProp) cancelGrabbedProp();
      if (sittingSeat && sittingSeat.propId) toggleSit();
      clearDiffEntries();
      if (msg.diff) {
        if (Array.isArray(msg.diff.del)) {
          msg.diff.del.forEach((k) => setDiffEntry(k, "__DEL__"));
        }
        if (Array.isArray(msg.diff.add)) {
          msg.diff.add.forEach(([k, id]) => {
            if (BLOCK_BY_ID[id]) setDiffEntry(k, id);
          });
        }
      }
      if (msg.worldMeta && typeof msg.worldMeta === "object") {
        currentWorldMeta = mergeWorldMeta(currentWorldMeta, msg.worldMeta);
        if (typeof syncPortalModalUI === "function") syncPortalModalUI();
      }
      rebuildAllLoadedChunks();
      applyTimeOfDay();
      updateRoomHud();
      if (msg.rooms && typeof msg.rooms === "object") {
        roomAssignments = msg.rooms;
        refreshRoomSigns();
        updateRoomHud();
      }
      if (Array.isArray(msg.props)) {
        clearAllPlacedProps();
        msg.props.forEach((rec) => addPropInstanceFromData(rec));
        savePlacedProps();
        cullDistantProps();
      }
      if (msg.doors && typeof msg.doors === "object") {
        roomDoors.forEach((d) => {
          if (Object.prototype.hasOwnProperty.call(msg.doors, String(d.roomId))) {
            d.isOpen = Boolean(msg.doors[String(d.roomId)]);
          }
        });
      }

      Array.from(remotePlayers.keys()).forEach((cid) => removeRemoteAvatar(cid));
      if (Array.isArray(msg.players)) {
        msg.players.forEach((p) => upsertRemoteAvatar(p));
      }
      updateOnlineCountUI();

      if (chatLogEl) chatLogEl.innerHTML = "";
      if (Array.isArray(msg.chat)) {
        msg.chat.forEach((c) => appendChatLine(c.name, c.text, c.color, false));
      }
      if (msg.ashtray) applyAshtrayState(msg.ashtray);
      guestbookEntries = Array.isArray(msg.guestbook) ? msg.guestbook.slice() : [];
      if (typeof renderGuestbookList === "function") renderGuestbookList();
      latestInitActivity = Array.isArray(msg.recentActivity) ? msg.recentActivity.slice() : [];
      pendingSinceLastVisit = true;
      if (isPlaying && typeof showSinceLastVisitCard === "function") showSinceLastVisitCard();
      if (msg.notice) showToast(msg.notice);
      joinRoom();
    } else if (msg.type === "rooms_update" && msg.rooms) {
      roomAssignments = msg.rooms;
      refreshRoomSigns();
      updateRoomHud();
    } else if (msg.type === "player_join") {
      if (msg.player && msg.player.cid !== clientId) {
        const isNew = !remotePlayers.has(msg.player.cid);
        upsertRemoteAvatar(msg.player);
        if (isNew) {
          appendChatLine("", `${msg.player.name} 님이 입장했습니다.`, "", true);
        }
      }
    } else if (msg.type === "player_move") {
      upsertRemoteAvatar(msg.player);
    } else if (msg.type === "pebble") {
      if (msg.cid !== clientId) {
        const nums = [msg.px, msg.py, msg.pz, msg.vx, msg.vy, msg.vz].map(Number);
        if (nums.every(Number.isFinite)) {
          const [px, py, pz, vx, vy, vz] = nums;
          const mesh = new THREE.Mesh(pebbleProjGeo, blockMaterials.stone);
          mesh.position.set(px, py, pz);
          scene.add(mesh);
          thrownPebbles.push({ mesh, vx, vy, vz, age: 0, isRemote: true });
          if (Math.hypot(px - player.x, pz - player.z) < 16) playVoxelSfx("throw");
        }
      }
    } else if (msg.type === "gun_shot") {
      if (msg.cid !== clientId) {
        const nums = [msg.x1, msg.y1, msg.z1, msg.x2, msg.y2, msg.z2].map(Number);
        if (nums.every(Number.isFinite)) {
          const sPt = new THREE.Vector3(nums[0], nums[1], nums[2]);
          const ePt = new THREE.Vector3(nums[3], nums[4], nums[5]);
          const lGeo = new THREE.BufferGeometry().setFromPoints([sPt, ePt]);
          const lMat = new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 });
          const lMesh = new THREE.Line(lGeo, lMat);
          scene.add(lMesh);
          gunTracers.push({ line: lMesh, geo: lGeo, mat: lMat, age: 0, maxAge: 0.14 });
          if (Math.hypot(nums[0] - player.x, nums[2] - player.z) < 42) playVoxelSfx("gunshot");
        }
      }
    } else if (msg.type === "player_leave") {
      const old = remotePlayers.get(msg.cid);
      if (old) {
        appendChatLine("", `${old.data.name} 님이 퇴장했습니다.`, "", true);
        removeRemoteAvatar(msg.cid);
      }
    } else if (msg.type === "block_update") {
      if (msg.cid === clientId) return;
      const k = kOf(msg.x, msg.y, msg.z);
      if (msg.op === "del") {
        guestPlacedBlocks.delete(k);
        if (msg.restoreBase || getBaseBlockAt(msg.x, msg.y, msg.z) === null) deleteDiffEntry(k);
        else setDiffEntry(k, "__DEL__");
      } else if (msg.op === "set" && BLOCK_BY_ID[msg.blockId]) {
        setDiffEntry(k, msg.blockId);
      }
      rebuildChunksAroundBlock(msg.x, msg.z);
      updateTargetBlock();
    } else if (msg.type === "prop_upsert" && msg.prop) {
      if (msg.cid === clientId) return;
      const p = msg.prop;
      const existing = placedProps.find((x) => x.id === p.id);
      if (existing) {
        existing.x = p.x;
        existing.y = p.y;
        existing.z = p.z;
        existing.rotY = p.rotY || 0;
        existing.meta = p.meta || undefined;
        existing.group.position.set(p.x, p.y, p.z);
        existing.group.rotation.y = existing.rotY;
        if (window.YHIHProps && window.YHIHProps.updateSamtanbymeScreen) {
          window.YHIHProps.updateSamtanbymeScreen(existing.group, existing.meta);
        }
        hydratePropScreenImage(existing);
      } else {
        addPropInstanceFromData(p);
      }
      savePlacedProps();
    } else if (msg.type === "prop_del" && msg.id) {
      if (msg.cid === clientId) return;
      const target = placedProps.find((x) => x.id === msg.id);
      if (target) removePlacedPropNow(target, true);
    } else if (msg.type === "door_toggle" && msg.roomId) {
      if (msg.cid === clientId) return;
      const door = roomDoors.find((d) => String(d.roomId) === String(msg.roomId));
      if (door) {
        door.isOpen = Boolean(msg.isOpen);
        lastPropActionSig = "";
        renderPropActionBar();
      }
    } else if (msg.type === "player_hit") {
      if (msg.targetCid === clientId) {
        damagePlayer(msg.damage || 1, msg.fromX, msg.fromZ);
      } else if (msg.targetCid) {
        const victim = remotePlayers.get(msg.targetCid);
        if (victim) {
          victim.hitTimer = 0.36;
          if (msg.fromCid !== clientId) {
            const dHit = Math.hypot(victim.grp.position.x - player.x, victim.grp.position.z - player.z);
            if (dHit < 14) playVoxelSfx("punch");
          }
        }
      }
      if (msg.fromCid && msg.fromCid !== clientId) {
        const attacker = remotePlayers.get(msg.fromCid);
        if (attacker) attacker.punchTimer = 0.28;
      }
    } else if (msg.type === "smoke_puff" && msg.cid) {
      if (msg.cid === clientId) return;
      const smoker = remotePlayers.get(msg.cid);
      if (smoker) {
        smoker.smokePuffPhase = 0;
        smoker.smokeExhaledCount = 0;
        if ((!smoker.data || !smoker.data.smoking) && isRemoteSmokeNear(smoker.grp.position)) {
          const sx = smoker.grp.position.x - Math.sin(smoker.targetYaw) * 0.4;
          const sz = smoker.grp.position.z - Math.cos(smoker.targetYaw) * 0.4;
          spawnSmokePuff(new THREE.Vector3(sx, smoker.grp.position.y + 1.55, sz), -Math.sin(smoker.targetYaw) * 0.35, 0.42, -Math.cos(smoker.targetYaw) * 0.35, 0.22, 1.9, 0.5);
        }
      }
    } else if (msg.type === "smoke_fx" && msg.cid) {
      if (msg.cid === clientId) return;
      const smoker = remotePlayers.get(msg.cid);
      if (msg.kind === "ring") {
        if (smoker) {
          smoker.smokeExhaledCount = 8;
          if (isRemoteSmokeNear(smoker.grp.position)) spawnRemoteSmokeRing(smoker);
        }
      } else if (msg.kind === "share_light" && msg.targetCid === clientId) {
        const fromName = typeof msg.fromName === "string" && msg.fromName ? msg.fromName : "누군가";
        showToast(`${fromName}님이 불을 빌려갔습니다.`);
        if (smoker) spawnShareLightSpark(smoker.grp.position);
      }
    } else if (msg.type === "smoke_end" && msg.ashtray) {
      applyAshtrayState(msg.ashtray);
    } else if (msg.type === "guestbook_update" && msg.entry) {
      guestbookEntries = [msg.entry].concat(guestbookEntries.filter((e) => e.id !== msg.entry.id)).slice(0, 60);
      if (typeof renderGuestbookList === "function") renderGuestbookList();
    } else if (msg.type === "guestbook_delete" && msg.id) {
      guestbookEntries = guestbookEntries.filter((e) => e.id !== msg.id);
      if (typeof renderGuestbookList === "function") renderGuestbookList();
    } else if (msg.type === "chat" && msg.message) {
      // Older clients may still post tagged control lines (coin transfers etc.); they are never shown.
      if (typeof msg.message.text === "string" && /^\[(COIN_SEND|UNIQUE_BOUGHT|PEBBLE|VEH):/.test(msg.message.text)) return;
      appendChatLine(msg.message.name, msg.message.text, msg.message.color, false);
      if (msg.message.cid && msg.message.cid !== clientId) {
        showRemoteSpeechBubble(msg.message.cid, msg.message.text);
      }
    } else if (msg.type === "world_meta" && msg.worldMeta) {
      currentWorldMeta = mergeWorldMeta(currentWorldMeta, msg.worldMeta);
      updateRoomHud();
      if (typeof syncPortalModalUI === "function") syncPortalModalUI();
    } else if (msg.type === "world_reset") {
      clearDiffEntries();
      guestPlacedBlocks.clear();
      editUndoStack.length = 0;
      cancelGrabbedProp();
      if (sittingSeat) toggleSit();
      clearAllPlacedProps();
      roomDoors.forEach((d) => { d.isOpen = false; });
      try {
        localStorage.removeItem(`${STORAGE_KEY}_${currentWorldId}`);
        localStorage.removeItem(`${PROPS_STORAGE_KEY}_${currentWorldId}`);
      } catch (_) {}
      if (msg.rooms && typeof msg.rooms === "object") {
        roomAssignments = msg.rooms;
      } else {
        ROOMS_META.forEach((r) => {
          roomAssignments[r.id] = { owner: "", ownerKey: "" };
        });
      }
      rebuildAllLoadedChunks();
      refreshRoomSigns();
      updateRoomHud();
      renderPropMenu();
      applyTimeOfDay();
      showToast(`${msg.by || "관리자"}님이 월드를 초기화했습니다.`);
    }
  }

  function disconnectMultiplayer() {
    if (mpReconnectTimer) {
      clearTimeout(mpReconnectTimer);
      mpReconnectTimer = null;
    }
    if (mpHeartbeatTimer) {
      clearInterval(mpHeartbeatTimer);
      mpHeartbeatTimer = null;
    }
    if (mpWs) {
      const old = mpWs;
      mpWs = null;
      try {
        old.close(1000, "logout");
      } catch (_) {}
    }
    if (mpEventSource) {
      try {
        mpEventSource.close();
      } catch (_) {}
      mpEventSource = null;
    }
    multiplayerConnected = false;
    updateOnlineCountUI();
  }

  let mpConsecutiveHandshakeFails = 0;
  let mpRefreshingTicket = false;

  async function tryRefreshExpiredWsSession() {
    if (mpRefreshingTicket) return false;
    mpRefreshingTicket = true;
    try {
      if (!authState.isGuest && authState.ghLogin) {
        let ghToken = "";
        try {
          ghToken = localStorage.getItem("dilab_gh_token") || sessionStorage.getItem("dilab_gh_token") || "";
        } catch (_) {}
        if (ghToken && MP_WORKER_ORIGIN) {
          const tRes = await fetch(`${MP_WORKER_ORIGIN}/api/ws-ticket`, {
            method: "POST",
            headers: { Authorization: `Bearer ${ghToken}` }
          });
          if (tRes.ok) {
            const tj = await tRes.json().catch(() => null);
            if (tj && tj.ok && tj.ticket) {
              wsAuthTicket = tj.ticket;
              if (typeof tj.isAdmin === "boolean" || typeof tj.isHuiyeol === "boolean") {
                authState.isHuiyeol = Boolean(tj.isAdmin || tj.isHuiyeol);
                refreshGameModeUI();
              }
              mpConsecutiveHandshakeFails = 0;
              return true;
            }
          } else if (tRes.status === 401) {
            wsAuthTicket = "";
            disconnectMultiplayer();
            setMenuOpen(true);
            showToast("GitHub 로그인 세션이 만료되었습니다. 다시 로그인해 주세요.");
            return false;
          }
        }
      } else if (authState.isGoogleVisitor && wsAuthTicket && MP_WORKER_ORIGIN) {
        const gRes = await fetch(`${MP_WORKER_ORIGIN}/api/guest-session`, {
          headers: { Authorization: `Bearer ${wsAuthTicket}` },
          cache: "no-store"
        });
        if (gRes.status === 401) {
          try { localStorage.removeItem(GUEST_SESSION_KEY); } catch (_) {}
          wsAuthTicket = "";
          authState.isGoogleVisitor = false;
          authState.guestOwnerKey = "";
          disconnectMultiplayer();
          setIdentity("Guest", "", "");
          setMenuOpen(true);
          initGoogleSignIn();
          showToast("방문자 임시 세션(24시간)이 만료되었습니다. 다시 로그인해 주세요.");
          return false;
        }
      }
    } catch (_) {}
    finally {
      mpRefreshingTicket = false;
    }
    return true;
  }

  function connectWebSocketMultiplayer() {
    if (idleKicked || typeof WebSocket === "undefined") return;
    if (!wsAuthTicket || !MP_WS_ORIGIN) return;
    if (mpReconnectTimer) {
      clearTimeout(mpReconnectTimer);
      mpReconnectTimer = null;
    }
    const wsUrl = `${MP_WS_ORIGIN}/ws?cid=${encodeURIComponent(clientId)}&world=${encodeURIComponent(currentWorldId)}&gt=${encodeURIComponent(wsAuthTicket)}&imgRef=1`;
    const ws = new WebSocket(wsUrl);
    mpWs = ws;
    let openedOnce = false;

    ws.onopen = () => {
      openedOnce = true;
      mpConsecutiveHandshakeFails = 0;
      mpReconnectMs = 1500;
      if (mpHeartbeatTimer) clearInterval(mpHeartbeatTimer);
      mpHeartbeatTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send("ping");
          } catch (_) {}
        }
      }, 25000);
    };

    ws.onmessage = (ev) => {
      if (ev.data === "pong") return;
      let msg = null;
      try {
        msg = JSON.parse(ev.data);
      } catch (_) {
        return;
      }
      if (!msg || !msg.type) return;
      if (msg.type === "ack" && msg.reqId) {
        const pending = mpPendingReqs.get(msg.reqId);
        if (pending) {
          clearTimeout(pending.timer);
          mpPendingReqs.delete(msg.reqId);
          pending.resolve({
            ok: Boolean(msg.ok),
            status: msg.status || 200,
            json: async () => msg.data || {}
          });
        }
        return;
      }
      handleMultiplayerMessage(msg);
    };

    const scheduleReconnect = () => {
      if (mpWs !== ws) return;
      mpWs = null;
      if (mpHeartbeatTimer) {
        clearInterval(mpHeartbeatTimer);
        mpHeartbeatTimer = null;
      }
      multiplayerConnected = false;
      updateOnlineCountUI();
      _clearMpPending("연결 재시도 중");
      if (idleKicked || !wsAuthTicket) return;
      if (!openedOnce) {
        mpConsecutiveHandshakeFails += 1;
      } else {
        mpConsecutiveHandshakeFails = 0;
      }
      if (mpConsecutiveHandshakeFails >= 2) {
        tryRefreshExpiredWsSession().then((shouldContinue) => {
          if (!shouldContinue || idleKicked || !wsAuthTicket || mpWs) return;
          if (!mpReconnectTimer) {
            const delay = mpReconnectMs;
            mpReconnectMs = Math.min(8000, Math.round(mpReconnectMs * 1.5));
            mpReconnectTimer = setTimeout(() => {
              mpReconnectTimer = null;
              connectWebSocketMultiplayer();
            }, delay);
          }
        });
        return;
      }
      if (!mpReconnectTimer) {
        const delay = mpReconnectMs;
        mpReconnectMs = Math.min(5000, Math.round(mpReconnectMs * 1.5));
        mpReconnectTimer = setTimeout(() => {
          mpReconnectTimer = null;
          connectWebSocketMultiplayer();
        }, delay);
      }
    };

    ws.onclose = (ev) => {
      if (ev && ev.code === 4003) {
        try { localStorage.removeItem(GUEST_SESSION_KEY); } catch (_) {}
        wsAuthTicket = "";
        authState.isGoogleVisitor = false;
        authState.guestOwnerKey = "";
        disconnectMultiplayer();
        setIdentity("Guest", "", "");
        setMenuOpen(true);
        showToast("세션이 관리자에 의해 종료되었습니다.");
        return;
      }
      scheduleReconnect();
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch (_) {}
    };
  }

  function connectMultiplayer() {
    updateOnlineCountUI();
    if (OFFLINE_DEV_PREVIEW) return;
    if (USE_WS_MULTIPLAYER) {
      connectWebSocketMultiplayer();
      return;
    }
    if (typeof EventSource === "undefined") return;
    const es = new EventSource(`/api/events?cid=${encodeURIComponent(clientId)}`);
    mpEventSource = es;
    es.onmessage = (ev) => {
      let msg = null;
      try {
        msg = JSON.parse(ev.data);
      } catch (_) {
        return;
      }
      handleMultiplayerMessage(msg);
    };
    es.onerror = () => {
      multiplayerConnected = false;
      updateOnlineCountUI();
    };
  }

  // 3D Corridor Doorway Signs & Room Protection Helpers
  const roomSignSprites = new Map();

  function drawRoomSignCanvas(cv, text, status) {
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);
    const borderCol = status === "mine" ? "#2dd4bf" : status === "taken" ? "#f43f5e" : "#94a3b8";
    ctx.fillStyle = "rgba(15, 29, 36, 0.90)";
    ctx.beginPath();
    drawRoundRect(ctx, 12, 8, cv.width - 24, cv.height - 16, 16);
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = status === "mine" ? "#99f6e4" : status === "taken" ? "#fecdd3" : "#f8fafc";
    ctx.font = "700 32px 'Noto Sans KR', 'JetBrains Mono', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cv.width * 0.5, cv.height * 0.5 + 1);
  }

  function buildRoomSigns() {
    const signGeo = new THREE.PlaneGeometry(2.35, 0.39);
    ROOMS_META.forEach((r) => {
      const cv = document.createElement("canvas");
      cv.width = 512;
      cv.height = 84;
      drawRoomSignCanvas(cv, `${r.label} · 빈 방`, "empty");
      const tex = new THREE.CanvasTexture(cv);
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
      const sp = new THREE.Mesh(signGeo, mat);
      sp.position.set(r.x0 + 5.5, r.y0 + 2.48, r.doorZ);
      sp.rotation.y = r.z0 < 0 ? 0 : Math.PI;
      mainWorldOnlyGroup.add(sp);
      roomSignSprites.set(r.id, { sp, cv, tex });
    });
  }

  function refreshRoomSigns() {
    ROOMS_META.forEach((r) => {
      const rec = roomSignSprites.get(r.id);
      if (!rec) return;
      const info = roomAssignments[r.id] || { owner: "", ownerKey: "" };
      const status = !info.ownerKey ? "empty" : isMyOwnerKey(info.ownerKey) ? "mine" : "taken";
      const label = info.owner ? `${r.label} · ${info.owner}` : `${r.label} · 빈 방`;
      drawRoomSignCanvas(rec.cv, label, status);
      rec.tex.needsUpdate = true;
    });
    // Every room-assignment change (init, rooms_update, claim/release, reset) passes through here.
    refreshRoomDoorNameplates();
    refreshLobbyDirectoryBoard();
  }

  function getContextRoom() {
    const under = findRoomForPlayer(player.x, player.y, player.z);
    if (under) return under;
    if (currentHit) {
      const aimed = findRoomEditAt(currentHit.bx, currentHit.by, currentHit.bz);
      if (aimed) return aimed;
    }
    return null;
  }

  function getPlayerFloorNum() {
    if (player.y >= 14.5) return 3; // RF
    if (player.y >= 8.5) return 2;
    return 1;
  }

  function isPlayerNearElevator() {
    if (isPersonalWorld()) return false;
    const inShaftY = player.y >= 2.0 && player.y <= 12.5;
    if (inShaftY && player.x >= -24.0 && player.x <= -18.2 && player.z >= 0.0 && player.z <= 4.6) {
      return true;
    }
    const onRoofLanding = player.y >= 14.5 && player.x >= -19.0 && player.x <= -12.0 && player.z >= 0.0 && player.z <= 4.6;
    return onRoofLanding;
  }

  let lastElevUiSig = "";
  function updateElevatorUI() {
    if (!elevatorPanel) return;
    const near = isPlayerNearElevator() && isPlaying && !isChatTyping();
    elevatorPanel.classList.toggle("hidden", !near);
    if (!near) {
      lastElevUiSig = "";
      return;
    }
    const fl = getPlayerFloorNum();
    const flLabel = fl === 3 ? "RF" : `${fl}F`;
    const sig = `${fl}:${elevatorBusy ? 1 : 0}:${elevatorDoorManual[fl] ? 1 : 0}`;
    if (sig === lastElevUiSig) return;
    lastElevUiSig = sig;
    if (elevFloorDisplay) elevFloorDisplay.textContent = elevatorBusy ? `${flLabel} (이동 중)` : flLabel;
    elevatorPanel.querySelectorAll("[data-elev-floor]").forEach((btn) => {
      btn.classList.toggle("current", parseInt(btn.getAttribute("data-elev-floor"), 10) === fl);
    });
    const hasDoor = Boolean(elevatorDoorsByFloor[fl]);
    if (btnElevOpen) {
      btnElevOpen.classList.toggle("hidden", !hasDoor);
      btnElevOpen.classList.toggle("current", !elevatorBusy && Boolean(elevatorDoorManual[fl]));
    }
    if (btnElevClose) {
      btnElevClose.classList.toggle("hidden", !hasDoor);
      btnElevClose.classList.toggle("current", elevatorBusy || !elevatorDoorManual[fl]);
    }
  }

  function triggerElevatorToFloor(targetFloor) {
    if (elevatorBusy || isPersonalWorld()) return;
    const fl = Math.max(1, Math.min(3, targetFloor));
    const targetY = fl === 3 ? 15.0 : fl === 2 ? 9.0 : 3.0;
    const flLabel = fl === 3 ? "옥상(RF)" : `${fl}층`;
    if (Math.abs(player.y - targetY) < 1.2) {
      showToast(`이미 ${flLabel}입니다.`);
      return;
    }
    elevatorBusy = true;
    FLOOR_YS.forEach(({ floor }) => {
      const rec = elevatorDoorsByFloor[floor];
      if (rec && rec.displayCv) {
        drawElevatorPanelDisplay(rec.displayCv, fl === 3 ? 2 : fl, true);
        rec.displayTex.needsUpdate = true;
      }
    });
    updateElevatorUI();
    playVoxelSfx("place");
    showToast(`엘리베이터 문이 닫힙니다 → ${fl === 3 ? "RF" : fl + "F"}`);
    setTimeout(() => {
      player.x = fl === 3 ? -16.0 : -21.0;
      player.z = fl === 3 ? 2.0 : 3.1;
      player.y = targetY;
      player.vy = 0;
      player.onGround = true;
      fallPeakY = targetY;
      isFlying = false;
      refreshGameModeUI();
      updateVisibleChunks(true);
      sendMove(true);
      playVoxelSfx("chime");
      setTimeout(() => {
        elevatorBusy = false;
        elevatorDoorManual[fl] = true;
        FLOOR_YS.forEach(({ floor }) => {
          const rec = elevatorDoorsByFloor[floor];
          if (rec && rec.displayCv) {
            drawElevatorPanelDisplay(rec.displayCv, fl === 3 ? 2 : fl, false);
            rec.displayTex.needsUpdate = true;
          }
        });
        showToast(`${flLabel} 도착! 문이 열렸습니다.`);
        updateRoomHud();
        updateElevatorUI();
      }, 260);
    }, 360);
  }

  let lastRoomHudText = "";
  let lastClaimBtnSig = "";
  function updateRoomHud() {
    if (isPersonalWorld()) {
      const ownerLabel = currentWorldMeta.ownerName || currentWorldId.replace(/^home-/, "");
      const nextLabel = `🏠 ${ownerLabel}의 개인 월드 (64×64)`;
      if (hudRoomLabel && nextLabel !== lastRoomHudText) {
        lastRoomHudText = nextLabel;
        hudRoomLabel.textContent = nextLabel;
      }
      if (btnClaimRoom) btnClaimRoom.classList.add("hidden");
      return;
    }
    if (btnClaimRoom) btnClaimRoom.classList.remove("hidden");
    const r = findRoomForPlayer(player.x, player.y, player.z);
    if (hudRoomLabel) {
      let nextLabel;
      if (!r) {
        const fl = getPlayerFloorNum();
        const inBuilding = player.x >= -18 && player.x <= 17 && player.z >= -13 && player.z <= 13;
        const inLobby = player.x >= -2 && player.x <= 1 && player.z >= 2 && player.z <= 12;
        const inStairwell = player.x >= -26 && player.x <= -18 && player.z >= -5 && player.z <= 5;
        const inSmokingPavilion = player.x >= -29 && player.x <= -19 && player.z >= 7 && player.z <= 16;
        nextLabel = fl === 3 && inBuilding
          ? "311 옥상 테라스 (RF)"
          : isPlayerNearElevator()
          ? `${fl}F 서쪽 엘리베이터`
          : inStairwell
          ? `${fl}F 서쪽 계단실`
          : inLobby
          ? `${fl}F 중앙 로비`
          : inBuilding
          ? `${fl}F 311 복도`
          : inSmokingPavilion
          ? "흡연장"
          : "311 메인 월드";
      } else {
        const info = roomAssignments[r.id] || { owner: "" };
        nextLabel = info.owner ? `${r.label} (${info.owner})` : `${r.label} (빈 방)`;
      }
      if (nextLabel !== lastRoomHudText) {
        lastRoomHudText = nextLabel;
        hudRoomLabel.textContent = nextLabel;
      }
    }
    if (btnClaimRoom) {
      const ctxR = getContextRoom();
      let btnText = "방 배정 (C)";
      let btnAct = false;
      if (ctxR) {
        const info = roomAssignments[ctxR.id] || { owner: "", ownerKey: "" };
        if (info.ownerKey && isMyOwnerKey(info.ownerKey)) {
          btnText = `${ctxR.id}호 반납 (C)`;
          btnAct = true;
        } else if (info.ownerKey) {
          btnText = `${ctxR.id}호 (${info.owner})`;
        } else {
          btnText = `${ctxR.id}호 배정 (C)`;
        }
      }
      const sig = `${btnText}|${btnAct ? 1 : 0}`;
      if (sig !== lastClaimBtnSig) {
        lastClaimBtnSig = sig;
        btnClaimRoom.textContent = btnText;
        btnClaimRoom.classList.toggle("active", btnAct);
      }
    }
  }

  async function claimOrReleaseRoom() {
    if (authState.isGuest || !authState.ghLogin) {
      showToast("방 배정은 메뉴(ESC)에서 GitHub 로그인 후 이용할 수 있습니다.");
      return;
    }
    const ctxR = getContextRoom();
    if (!ctxR) {
      showToast("12×8×4 방 안으로 들어가거나 문을 조준한 상태에서 C 키를 눌러주세요.");
      return;
    }
    const myKey = normKey(authState.ghLogin || authState.name);
    const info = roomAssignments[ctxR.id] || { owner: "", ownerKey: "" };
    const isMineOrAdmin = isMyOwnerKey(info.ownerKey) || (info.ownerKey && authState.isHuiyeol);
    const action = !info.ownerKey ? "claim_room" : isMineOrAdmin ? "unclaim_room" : "claim_room";
    const res = await postAction({
      action,
      roomId: ctxR.id,
      name: authState.name,
      ghLogin: authState.ghLogin
    });
    const json = res ? await res.json().catch(() => null) : null;
    if (res && res.ok && json && json.rooms) {
      roomAssignments = json.rooms;
      refreshRoomSigns();
      updateRoomHud();
      showToast(
        action === "claim_room"
          ? `ROOM ${ctxR.id} (12×8×4) 배정 완료!`
          : `ROOM ${ctxR.id} 배정을 반납했습니다.`
      );
    } else if (json && json.error) {
      showToast(json.error);
    } else if (!multiplayerConnected) {
      if (!info.ownerKey) {
        roomAssignments[ctxR.id] = { owner: authState.name, ownerKey: myKey };
        showToast(`ROOM ${ctxR.id} (12×8×4) 배정 완료!`);
      } else if (isMineOrAdmin) {
        roomAssignments[ctxR.id] = { owner: "", ownerKey: "" };
        showToast(`ROOM ${ctxR.id} 배정을 반납했습니다.`);
      } else {
        showToast(`ROOM ${ctxR.id}은(는) ${info.owner}님의 개인 방입니다.`);
      }
      refreshRoomSigns();
      updateRoomHud();
    }
  }

  // Mirrors the worker's public-space table: roads, plazas, the pavilion and its walkway, and the
  // portal pad, plus a 1-block ring, from the ground up to y = 7. Inclusive [x0, x1, z0, z1].
  const PUBLIC_SPACE_RECTS = [
    [-2, 1, 16, 40],
    [-2, 1, -36, -15],
    [19, 24, -1, 1],
    [-44, -28, -1, 1],
    [-36, 41, 20, 24],
    [21, 24, -18, 20],
    [-6, 5, 30, 36],
    [-16, 16, 32, 34],
    [-40, -33, -4, 4],
    [-37, -36, -14, 14],
    [-29, -19, 7, 16],
    [-29, -27, 1, 8],
    [7, 9, 16, 18]
  ];
  const PUBLIC_SPACE_MARGIN = 1;
  function isPublicSpaceBuffer(bx, by, bz) {
    if (by < 0 || by > 7) return false;
    for (let i = 0; i < PUBLIC_SPACE_RECTS.length; i++) {
      const [x0, x1, z0, z1] = PUBLIC_SPACE_RECTS[i];
      if (bx >= x0 - PUBLIC_SPACE_MARGIN && bx <= x1 + PUBLIC_SPACE_MARGIN && bz >= z0 - PUBLIC_SPACE_MARGIN && bz <= z1 + PUBLIC_SPACE_MARGIN) {
        return true;
      }
    }
    return false;
  }

  // Lab GitHub members (not guests) count as members for the "members" visitor tier.
  function canVisitorBuildHere() {
    const access = normalizeVisitorAccess(currentWorldMeta.visitorAccess, currentWorldMeta.allowVisitors);
    if (access === "all") return { ok: true };
    if (access === "members" && authState.ghLogin && !authState.isGuest) return { ok: true };
    if (access === "members") return { ok: false, reason: "이 개인 월드는 연구실 GitHub 멤버만 함께 건축할 수 있습니다." };
    return { ok: false, reason: "이 개인 월드는 현재 구경 모드입니다. (주인이 방문자 건축을 켜면 가능)" };
  }

  function canEditAt(bx, by, bz, op) {
    const adminCanDestroy = Boolean(authState.isHuiyeol && adminDestroyMode);
    if (by <= WORLD_MIN_Y) {
      return { ok: false, reason: "최하층 기반암은 부술 수 없습니다." };
    }
    if (isPersonalWorld()) {
      if (op === "del" && bx >= -3 && bx <= 3 && bz >= 8 && bz <= 13 && by >= 2 && by <= 3 && !adminCanDestroy) {
        return { ok: false, reason: "귀환 포탈 광장은 부술 수 없습니다." };
      }
      if (isMyPersonalWorld()) return { ok: true };
      return canVisitorBuildHere();
    }
    // Main World: protect ALL pre-built base structures (311 building, parks, parking lot, roads, street lamps, ground)
    if (op === "del" && getBaseBlockAt(bx, by, bz) !== null && !adminCanDestroy) {
      return {
        ok: false,
        reason: authState.isHuiyeol
          ? "안전 잠금: 상단 [관리자 파괴: OFF]를 ON으로 켜야 기본 구조물·가로등·지형을 부술 수 있습니다."
          : "기본 연구실·공원·주차장·가로등 구조물은 부술 수 없습니다. (직접 설치한 블록만 삭제 가능)"
      };
    }
    if (op !== "del" && !adminCanDestroy && isPublicSpaceBuffer(bx, by, bz)) {
      return {
        ok: false,
        reason: authState.isHuiyeol
          ? "안전 잠금: [관리자 파괴: ON] 상태에서만 공용 도로·광장·흡연장·포탈 주변에 블록을 둘 수 있습니다."
          : "공용 도로·광장·흡연장·포탈과 그 가장자리 1칸에는 블록을 설치할 수 없습니다."
      };
    }
    if (isRooftopTerrace(bx, by, bz)) {
      return { ok: true };
    }
    if (isLabBuildingZone(bx, by, bz)) {
      const room = findRoomEditAt(bx, by, bz);
      if (!room) {
        if (adminCanDestroy) return { ok: true };
        return {
          ok: false,
          reason: authState.isHuiyeol
            ? "안전 잠금: [관리자 파괴: ON] 상태에서만 311동 공용 골조를 편집할 수 있습니다."
            : op === "del"
            ? "311동 공용 구역·골조는 부술 수 없습니다."
            : "311동 공용 구역에는 블록을 설치할 수 없습니다."
        };
      }
      const info = roomAssignments[room.id] || { owner: "", ownerKey: "" };
      if (!info.ownerKey) {
        if (!authState.isHuiyeol) {
          return { ok: false, reason: `ROOM ${room.id}은(는) 빈 방입니다. 방을 배정받은 뒤 편집할 수 있습니다.` };
        }
      } else if (!isRoomMember(info) && !adminCanDestroy) {
        return { ok: false, reason: `ROOM ${room.id}은(는) ${info.owner}님의 개인 방입니다.` };
      }
      return { ok: true };
    }
    return { ok: true };
  }

  const editUndoStack = [];
  function pushUndoEdit(bx, by, bz, prevId, nextId) {
    editUndoStack.push({ bx, by, bz, prevId: prevId || null, nextId: nextId || null });
    if (editUndoStack.length > 15) editUndoStack.shift();
  }

  // Sends an edit that was already applied locally and puts the cell back if the server refuses it.
  function sendBlockEdit(edit, prevDiffVal, prevGuestRec, onRefused) {
    const key = kOf(edit.x, edit.y, edit.z);
    const reqWorldId = currentWorldId;
    postAction(Object.assign({
      action: "block",
      name: authState.name,
      ghLogin: authState.ghLogin,
      adminOverride: Boolean(authState.isHuiyeol && adminDestroyMode)
    }, edit)).then(async (res) => {
      if (!res || currentWorldId !== reqWorldId || res.ok || res.status < 400 || res.status >= 500) return;
      if (prevDiffVal === undefined) deleteDiffEntry(key);
      else setDiffEntry(key, prevDiffVal);
      if (prevGuestRec === undefined) guestPlacedBlocks.delete(key);
      else guestPlacedBlocks.set(key, prevGuestRec);
      if (onRefused) onRefused();
      rebuildChunksAroundBlock(edit.x, edit.z);
      saveWorldDiff(false);
      updateTargetBlock();
      const errJson = await res.json().catch(() => null);
      if (errJson && errJson.error) showToast(errJson.error);
    });
  }

  function undoLastBlockEdit() {
    if (editUndoStack.length === 0) {
      showToast("되돌릴 최근 블록 작업이 없습니다.");
      return;
    }
    const item = editUndoStack.pop();
    const { bx, by, bz, prevId } = item;
    const key = kOf(bx, by, bz);
    const prevDiffVal = diffMap.get(key);
    const prevGuestRec = guestPlacedBlocks.get(key);
    if (prevId) {
      const perm = canEditAt(bx, by, bz, "set");
      if (!perm.ok) {
        showToast(perm.reason);
        return;
      }
      setDiffEntry(key, prevId);
      if (authState.isGuest && !isMyPersonalWorld()) {
        guestPlacedBlocks.set(key, { ownerCid: clientId, expiresAt: Date.now() + GUEST_BLOCK_TTL_MS });
      }
      sendBlockEdit({ op: "set", x: bx, y: by, z: bz, blockId: prevId }, prevDiffVal, prevGuestRec);
    } else {
      const perm = canEditAt(bx, by, bz, "del");
      if (!perm.ok) {
        showToast(perm.reason);
        return;
      }
      guestPlacedBlocks.delete(key);
      if (getBaseBlockAt(bx, by, bz) === null) deleteDiffEntry(key);
      else setDiffEntry(key, "__DEL__");
      sendBlockEdit({ op: "del", x: bx, y: by, z: bz }, prevDiffVal, prevGuestRec);
    }
    playVoxelSfx("place");
    rebuildChunksAroundBlock(bx, bz);
    saveWorldDiff(true);
    updateTargetBlock();
    showToast("이전 블록 편집을 되돌렸습니다 (Ctrl+Z)");
  }

  function mineTargetBlockNow() {
    if (!currentHit) return;
    const { bx, by, bz } = currentHit;
    const perm = canEditAt(bx, by, bz, "del");
    if (!perm.ok) {
      showToast(perm.reason);
      return;
    }
    const prevBlock = getBlockAt(bx, by, bz);
    pushUndoEdit(bx, by, bz, prevBlock, null);
    const key = kOf(bx, by, bz);
    const prevDiffVal = diffMap.get(key);
    const prevGuestRec = guestPlacedBlocks.get(key);
    guestPlacedBlocks.delete(key);
    if (getBaseBlockAt(bx, by, bz) === null) deleteDiffEntry(key);
    else setDiffEntry(key, "__DEL__");
    playVoxelSfx("break");
    rebuildChunksAroundBlock(bx, bz);
    saveWorldDiff(false);
    sendBlockEdit({ op: "del", x: bx, y: by, z: bz }, prevDiffVal, prevGuestRec);
    updateTargetBlock();
  }

  function placeTargetBlock() {
    const blk = HOTBAR_BLOCKS[activeSlotIdx];
    if (!blk || blk.isHand) return;
    if (blk.isTool) {
      tryUseHeldTool();
      return;
    }
    if (!currentHit) return;
    const { bx, by, bz, nx, ny, nz } = currentHit;
    const px = bx + nx;
    const py = by + ny;
    const pz = bz + nz;
    if (!inBounds(px, py, pz)) return;
    if (getBlockAt(px, py, pz) !== null) return;
    if (blockOverlapsPlayer(px, py, pz)) return;
    const perm = canEditAt(px, py, pz, "set");
    if (!perm.ok) {
      showToast(perm.reason);
      return;
    }
    const pk = kOf(px, py, pz);
    const prevDiffVal = diffMap.has(pk) ? diffMap.get(pk) : undefined;
    const prevGuestRec = guestPlacedBlocks.has(pk) ? guestPlacedBlocks.get(pk) : undefined;
    pushUndoEdit(px, py, pz, null, blk.id);
    setDiffEntry(pk, blk.id);
    if (authState.isGuest && !isPersonalWorld()) {
      guestPlacedBlocks.set(pk, { ownerCid: clientId, expiresAt: Date.now() + GUEST_BLOCK_TTL_MS });
    } else {
      guestPlacedBlocks.delete(pk);
    }
    playVoxelSfx("place");
    rebuildChunksAroundBlock(px, pz);
    saveWorldDiff(false);
    sendBlockEdit({ op: "set", x: px, y: py, z: pz, blockId: blk.id }, prevDiffVal, prevGuestRec);
    updateTargetBlock();
  }

  setInterval(() => {
    const nowMs = Date.now();
    let changed = false;
    let expiredCount = 0;
    const dirtyChunks = new Set();
    guestPlacedBlocks.forEach((rec, key) => {
      if (rec.expiresAt <= nowMs) {
        guestPlacedBlocks.delete(key);
        deleteDiffEntry(key);
        const [ex, , ez] = parseKey(key);
        const cx = chunkCoord(ex);
        const cz = chunkCoord(ez);
        const lx = ex - cx * CHUNK_SIZE;
        const lz = ez - cz * CHUNK_SIZE;
        dirtyChunks.add(chunkKey(cx, cz));
        if (lx === 0) dirtyChunks.add(chunkKey(cx - 1, cz));
        if (lx === CHUNK_SIZE - 1) dirtyChunks.add(chunkKey(cx + 1, cz));
        if (lz === 0) dirtyChunks.add(chunkKey(cx, cz - 1));
        if (lz === CHUNK_SIZE - 1) dirtyChunks.add(chunkKey(cx, cz + 1));
        if (lx === 0 && lz === 0) dirtyChunks.add(chunkKey(cx - 1, cz - 1));
        if (lx === 0 && lz === CHUNK_SIZE - 1) dirtyChunks.add(chunkKey(cx - 1, cz + 1));
        if (lx === CHUNK_SIZE - 1 && lz === 0) dirtyChunks.add(chunkKey(cx + 1, cz - 1));
        if (lx === CHUNK_SIZE - 1 && lz === CHUNK_SIZE - 1) dirtyChunks.add(chunkKey(cx + 1, cz + 1));
        expiredCount++;
        changed = true;
      }
    });
    if (changed) {
      lanternPositions.forEach((_, lk) => {
        const [px, py, pz] = parseKey(lk);
        if (!isLightBlock(getBlockAt(px, py, pz))) lanternPositions.delete(lk);
      });
      dirtyChunks.forEach((ck) => {
        if (loadedChunks.has(ck)) {
          const [rcx, rcz] = ck.split(",").map(Number);
          buildChunk(rcx, rcz);
        }
      });
      updatePooledLanternLights(true);
      saveWorldDiff(true);
      updateTargetBlock();
      if (expiredCount > 0) {
        showToast(`게스트 설치 블록 ${expiredCount}개가 10분 경과로 자동 철거되었습니다.`);
      }
    }
  }, 5000);

  // Input Handling (Pointer Lock + Drag + Mobile Multi-Touch + Fullscreen + Chat + Tab Minimap)
  const keys = new Set();
  let isPlaying = false;
  let dragLook = false;
  let tabOverlayOpen = false;
  let lastForwardTapTs = 0;
  let lastSpaceTapTs = 0;
  let doubleTapSprinting = false;

  // Touch & Fullscreen State
  let joyTouchId = null;
  let lookTouchId = null;
  let lastLookX = 0;
  let lastLookY = 0;
  let touchMoveX = 0;
  let touchMoveY = 0;
  let touchSprint = false;
  let touchJumpHeld = false;
  let touchFlyDownHeld = false;
  let lastTouchTs = 0;
  let lookTapStart = null;

  function applyTouchModeClass() {
    if (gameShell) {
      gameShell.classList.toggle("touch-mode", Boolean(isTouchDevice));
    }
  }
  applyTouchModeClass();

  function updateTouchControlsUI() {
    if (!touchControls) return;
    const show = Boolean(isTouchDevice && isPlaying && !isChatTyping());
    touchControls.classList.toggle("hidden", !show);
  }

  function resetTouchInputs() {
    joyTouchId = null;
    lookTouchId = null;
    lookTapStart = null;
    touchMoveX = 0;
    touchMoveY = 0;
    touchSprint = false;
    touchJumpHeld = false;
    touchFlyDownHeld = false;
    if (touchJoyKnob) {
      touchJoyKnob.style.transform = "translate(0px, 0px)";
    }
    [btnTouchMine, btnTouchPlace, btnTouchJump, btnFlyDown, btnTouchChat].forEach((b) => {
      if (b) b.classList.remove("active");
    });
  }

  function getFullscreenElement() {
    return (
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.msFullscreenElement ||
      null
    );
  }

  function updateFullscreenUI() {
    if (!btnHudFullscreen) return;
    const active = Boolean(getFullscreenElement());
    btnHudFullscreen.textContent = active ? "🗗" : "⛶";
    btnHudFullscreen.classList.toggle("active", active);
  }

  function tryEnterFullscreen() {
    if (getFullscreenElement()) return;
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (typeof req === "function") {
      try {
        const res = req.call(el);
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch (_) {}
    }
  }

  function toggleFullscreen() {
    if (getFullscreenElement()) {
      const exitFn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
      if (typeof exitFn === "function") {
        try {
          const res = exitFn.call(document);
          if (res && typeof res.catch === "function") res.catch(() => {});
        } catch (_) {}
      }
      return;
    }
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (typeof req === "function") {
      try {
        const res = req.call(el);
        if (res && typeof res.catch === "function") {
          res.catch(() => showToast("이 브라우저에서는 전체화면 API가 제한됩니다. 홈 화면에 추가해 전체화면으로 실행하세요."));
        }
      } catch (_) {
        showToast("이 브라우저에서는 전체화면 API가 제한됩니다.");
      }
    } else {
      showToast("홈 화면에 추가(PWA) 시 전체화면으로 실행됩니다.");
    }
  }

  document.addEventListener("fullscreenchange", updateFullscreenUI);
  document.addEventListener("webkitfullscreenchange", updateFullscreenUI);

  function floorTagForY(yVal) {
    if (yVal >= 14.5) return "3F";
    if (yVal >= 8.5) return "2F";
    return "1F";
  }

  function setTabOverlayOpen(open, viaTap) {
    tabOverlayOpen = Boolean(open) && isPlaying && !isChatTyping();
    if (!tabOverlay) return;
    tabOverlay.classList.toggle("hidden", !tabOverlayOpen);
    tabOverlay.classList.toggle("tap-open", Boolean(tabOverlayOpen && viaTap));
    if (btnHudMap) btnHudMap.classList.toggle("active", tabOverlayOpen);
    if (tabOverlayOpen) {
      renderMinimap();
      renderTabPlayerList();
    }
  }

  function renderMinimap() {
    if (!minimapCanvas) return;
    const ctx = minimapCanvas.getContext("2d");
    const w = minimapCanvas.width;
    const h = minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = "#0b1520";
    ctx.fillRect(0, 0, w, h);

    // Preserve 256x256 (1:1) aspect inside canvas
    const mapSize = Math.min(w, h) - 24;
    const mapW = mapSize;
    const mapH = mapSize;
    const offX = Math.round((w - mapW) * 0.5);
    const offY = Math.round((h - mapH) * 0.5);

    const toMapX = (wx) => offX + ((wx - WORLD_MIN_X) / (WORLD_MAX_X - WORLD_MIN_X + 1)) * mapW;
    const toMapY = (wz) => offY + ((wz - WORLD_MIN_Z) / (WORLD_MAX_Z - WORLD_MIN_Z + 1)) * mapH;

    // World lawn fill & 64-block grid lines
    ctx.fillStyle = "#183328";
    ctx.fillRect(offX, offY, mapW, mapH);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    for (let gx = WORLD_MIN_X + 64; gx <= WORLD_MAX_X; gx += 64) {
      const mx = toMapX(gx);
      ctx.beginPath();
      ctx.moveTo(mx, offY);
      ctx.lineTo(mx, offY + mapH);
      ctx.stroke();
    }
    for (let gz = WORLD_MIN_Z + 64; gz <= WORLD_MAX_Z; gz += 64) {
      const my = toMapY(gz);
      ctx.beginPath();
      ctx.moveTo(offX, my);
      ctx.lineTo(offX + mapW, my);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.strokeRect(offX, offY, mapW, mapH);

    // Compass labels
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 10px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", w * 0.5, 6);
    ctx.fillText("S", w * 0.5, h - 6);
    ctx.fillText("W", offX * 0.5, h * 0.5);
    ctx.fillText("E", w - offX * 0.5, h * 0.5);

    if (isPersonalWorld()) {
      // Personal World 64x64 Return Portal Pad on Minimap
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(toMapX(-3), toMapY(8), toMapX(4) - toMapX(-3), toMapY(14) - toMapY(8));
      ctx.fillStyle = "#5eead4";
      ctx.font = "700 9px sans-serif";
      ctx.fillText("🌀 포탈", toMapX(0), toMapY(11));
    } else {
      // East Parking Lot & Roads on Minimap
      ctx.fillStyle = "#334155";
      ctx.fillRect(toMapX(-36), toMapY(20), toMapX(42) - toMapX(-36), toMapY(25) - toMapY(20));
      ctx.fillRect(toMapX(24), toMapY(-13), toMapX(42) - toMapX(24), toMapY(14) - toMapY(-13));
      // West Fountain Park & South Garden on Minimap
      ctx.fillStyle = "#166534";
      ctx.fillRect(toMapX(-44), toMapY(-14), toMapX(-29) - toMapX(-44), toMapY(15) - toMapY(-14));
      ctx.fillRect(toMapX(-16), toMapY(26), toMapX(17) - toMapX(-16), toMapY(41) - toMapY(26));
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(toMapX(-39), toMapY(-3), toMapX(-33) - toMapX(-39), toMapY(4) - toMapY(-3));
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "700 8px sans-serif";
      ctx.fillText("P 주차장", toMapX(33), toMapY(0));
      ctx.fillText("공원", toMapX(-36.5), toMapY(-8));
      ctx.fillText("정원", toMapX(0), toMapY(33));

      // Compact Plaza & 2-Story 311 Building footprint
      const px0 = toMapX(-28);
      const py0 = toMapY(-16);
      const px1 = toMapX(21);
      const py1 = toMapY(19);
      ctx.fillStyle = "#475569";
      ctx.fillRect(px0, py0, px1 - px0, py1 - py0);

      // Portal marker on Main Plaza
      ctx.fillStyle = "#2dd4bf";
      ctx.beginPath();
      ctx.arc(toMapX(8.5), toMapY(17.5), 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#99f6e4";
      ctx.font = "700 8px sans-serif";
      ctx.fillText("포탈", toMapX(8.5), toMapY(22));

      // Gate labels
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 9px sans-serif";
      ctx.fillText("정문", toMapX(-1), toMapY(23));
      ctx.fillText("북문", toMapX(-1), toMapY(-21));
      ctx.fillText("서문", toMapX(-32), toMapY(0));
      ctx.fillText("동문", toMapX(24), toMapY(0));

      // Compact West stairwell
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(toMapX(-26), toMapY(-5), toMapX(-18) - toMapX(-26), toMapY(6) - toMapY(-5));

      // Compact Main 311 body
      const bx0 = toMapX(-18);
      const by0 = toMapY(-13);
      const bx1 = toMapX(18);
      const by1 = toMapY(14);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(toMapX(-18), toMapY(-1), bx1 - bx0, Math.max(2, toMapY(2) - toMapY(-1)));
      ctx.fillRect(toMapX(-2), toMapY(2), Math.max(2, toMapX(2) - toMapX(-2)), toMapY(14) - toMapY(2));
      ctx.fillStyle = "#0d9488";
      ctx.fillRect(toMapX(-23), toMapY(2), Math.max(3, toMapX(-19) - toMapX(-23)), Math.max(2, toMapY(5) - toMapY(2)));

      // 311 label beside building
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 9px 'Noto Sans KR', sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("311동", bx1 + 4, (by0 + by1) * 0.5);

      // Outdoor Smoking Pavilion marker (West of 311: x in [-29..-19], z in [7..16])
      const sx0 = toMapX(-29);
      const sy0 = toMapY(7);
      const sx1 = toMapX(-19);
      const sy1 = toMapY(16);
      ctx.fillStyle = "#78402e";
      ctx.fillRect(sx0, sy0, Math.max(4, sx1 - sx0), Math.max(4, sy1 - sy0));
      ctx.fillStyle = "#fde68a";
      ctx.font = "700 8px 'Noto Sans KR', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText("흡연장", sx0 - 3, (sy0 + sy1) * 0.5);
    }

    // Remote players
    remotePlayers.forEach((entry) => {
      const p = entry.data;
      if (!p) return;
      const rx = toMapX(p.x || 0);
      const ry = toMapY(p.z || 0);
      ctx.beginPath();
      ctx.arc(rx, ry, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = p.color || "#fbbf24";
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "#0f172a";
      ctx.stroke();

      ctx.font = "600 9.5px 'Noto Sans KR', sans-serif";
      ctx.fillStyle = "#fde68a";
      ctx.textAlign = "left";
      ctx.fillText(p.name || "Guest", rx + 6, ry);
    });

    // Local player arrow (camera forward vector is (-sin(yaw), -cos(yaw)))
    const lx = toMapX(player.x);
    const ly = toMapY(player.z);
    const dirX = -Math.sin(player.yaw);
    const dirZ = -Math.cos(player.yaw);
    const angle = Math.atan2(dirZ, dirX);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fillStyle = "#2dd4bf";
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "#042f2e";
    ctx.stroke();
    ctx.restore();

    ctx.font = "700 9.5px 'JetBrains Mono', monospace";
    ctx.fillStyle = "#99f6e4";
    ctx.textAlign = "right";
    ctx.fillText(`${Math.floor(player.x)}, ${Math.floor(player.z)}`, w - 8, h - 7);
  }

  function renderTabPlayerList() {
    if (!tabPlayerList) return;
    const total = remotePlayers.size + 1;
    if (tabPlayerCount) tabPlayerCount.textContent = `${total}명`;

    tabPlayerList.innerHTML = "";
    const addRow = (name, color, x, y, z, isMe, isAdmin) => {
      const li = document.createElement("li");
      li.className = `tab-player-row${isMe ? " me" : ""}`;

      const left = document.createElement("span");
      left.className = "tab-player-name";
      const dot = document.createElement("i");
      dot.className = "tab-player-dot";
      dot.style.background = color || "#2dd4bf";
      left.appendChild(dot);
      const label = `${isAdmin ? "★ " : ""}${name || "Guest"}${isMe ? " (나)" : ""}`;
      left.appendChild(document.createTextNode(label));

      const loc = document.createElement("span");
      loc.className = "tab-player-loc";
      loc.textContent = `${floorTagForY(y)} · ${Math.floor(x)}, ${Math.floor(z)}`;

      li.appendChild(left);
      li.appendChild(loc);
      tabPlayerList.appendChild(li);
    };

    addRow(authState.name, "#2dd4bf", player.x, player.y, player.z, true, authState.isHuiyeol);
    remotePlayers.forEach((entry) => {
      const p = entry.data;
      if (!p) return;
      addRow(p.name, p.color || "#fbbf24", p.x || 0, p.y || 3, p.z || 0, false, Boolean(p.isHuiyeol));
    });
  }

  function isChatTyping() {
    return Boolean(chatForm && !chatForm.classList.contains("hidden") && document.activeElement === chatInput);
  }

  function openChatInput() {
    if (!chatForm || !chatInput) return;
    keys.clear();
    doubleTapSprinting = false;
    resetTouchInputs();
    cancelHoldDelete();
    chatForm.classList.remove("hidden");
    chatInput.focus();
    updateTouchControlsUI();
    updateElevatorUI();
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch (_) {}
    }
  }

  function closeChatInput() {
    if (!chatForm || !chatInput) return;
    chatInput.value = "";
    chatInput.blur();
    chatForm.classList.add("hidden");
    updateTouchControlsUI();
  }

  if (chatForm && chatInput) {
    chatForm.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });
    chatForm.addEventListener("mousedown", (e) => e.stopPropagation());
    if (chatSendBtn) {
      chatSendBtn.addEventListener(
        "touchend",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (typeof chatForm.requestSubmit === "function") chatForm.requestSubmit();
          else chatForm.dispatchEvent(new Event("submit", { cancelable: true }));
        },
        { passive: false }
      );
    }
    chatForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      closeChatInput();
      if (text) {
        if (text.startsWith("[COIN_SEND:") || text.startsWith("[UNIQUE_BOUGHT:") || text.startsWith("[PEBBLE:") || text.startsWith("[VEH:")) {
          showToast("허용되지 않은 메시지 형식입니다.");
          return;
        }
        const res = await postAction({ action: "chat", name: authState.name, text });
        if (res && !res.ok) {
          try {
            const err = await res.json();
            if (err && err.error) showToast(err.error);
          } catch (_) {}
        }
      }
    });
  }

  function setMenuOpen(open) {
    isPlaying = !open;
    if (open) {
      doubleTapSprinting = false;
      keys.clear();
      resetTouchInputs();
      cancelHoldDelete();
      selectedProp = null;
      setPropMenuOpen(false);
      setInvMenuOpen(false);
      setTabOverlayOpen(false);
      closeChatInput();
    }
    menuOverlay.classList.toggle("open", open);
    crosshair.classList.toggle("visible", !open);
    updateTouchControlsUI();
    updateElevatorUI();
    refreshAuthMenuUI();
    if (open && document.pointerLockElement === canvas && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch (_) {}
    }
  }

  function isVisitorLogsModalOpen() {
    return Boolean(visitorLogsModal && !visitorLogsModal.classList.contains("hidden"));
  }

  function isPatchNotesModalOpen() {
    return Boolean(patchNotesModal && !patchNotesModal.classList.contains("hidden"));
  }

  function isAnyModalOpen() {
    return Boolean(
      (typeof isSamtanModalOpen === "function" && isSamtanModalOpen()) ||
      (typeof isPortalModalOpen === "function" && isPortalModalOpen()) ||
      (typeof isGuestbookModalOpen === "function" && isGuestbookModalOpen()) ||
      (typeof isInfoBoardModalOpen === "function" && isInfoBoardModalOpen()) ||
      isVisitorLogsModalOpen() ||
      isPatchNotesModalOpen()
    );
  }

  function relockPointerIfPlaying() {
    if (document.activeElement && typeof document.activeElement.blur === "function" && !isChatTyping()) {
      document.activeElement.blur();
    }
    const modalOpen = isAnyModalOpen();
    if (!isPlaying || idleKicked || clientOutdated || isTouchDevice || menuOverlay.classList.contains("open") || propMenuOpen || invMenuOpen || modalOpen || isChatTyping()) {
      return;
    }
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try {
        const res = canvas.requestPointerLock();
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch (_) {}
    }
  }

  let hasStartedOnce = false;
  function startOrResumeGame() {
    if (idleKicked || clientOutdated) return;
    if (!hasVerifiedAccess()) {
      showToast("연구실 멤버는 GitHub, 게스트는 Google 로그인 후 입장해 주세요.");
      setMenuOpen(true);
      return;
    }
    if (!mpWs && !mpEventSource) connectMultiplayer();
    hasStartedOnce = true;
    lastActivityAt = Date.now();
    setMenuOpen(false);
    if (pendingSinceLastVisit && typeof showSinceLastVisitCard === "function") showSinceLastVisitCard();
    joinRoom();
    if (!isTouchDevice && canvas.requestPointerLock) {
      try {
        const res = canvas.requestPointerLock();
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch (_) {}
    }
  }

  document.addEventListener("pointerlockchange", () => {
    const locked = document.pointerLockElement === canvas;
    const modalOpen = isAnyModalOpen();
    if (locked) {
      setMenuOpen(false);
    } else if (isPlaying && !isTouchDevice && !propMenuOpen && !invMenuOpen && !modalOpen && !isChatTyping()) {
      setMenuOpen(true);
    }
  });

  window.addEventListener("mousemove", (e) => {
    if (!isPlaying || isChatTyping()) return;
    if (document.pointerLockElement === canvas || dragLook) {
      const sens = 0.0022;
      player.yaw -= e.movementX * sens;
      player.pitch = Math.max(-1.48, Math.min(1.48, player.pitch - e.movementY * sens));
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    if (!isPlaying || isChatTyping()) return;
    if (performance.now() - lastTouchTs < 600) return;
    if (!isTouchDevice && document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try {
        const res = canvas.requestPointerLock();
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch (_) {}
    }
    if (e.button === 0) {
      dragLook = true;
      if (elevatorClickables.length > 0 && !grabbedProp) {
        raycaster.setFromCamera(centerVec, camera);
        const eHits = raycaster.intersectObjects(elevatorClickables, false);
        const blockDist = currentHit && currentHit.dist != null ? currentHit.dist : Infinity;
        if (eHits.length > 0 && eHits[0].distance <= 4.5 && eHits[0].distance <= blockDist + 0.05 && eHits[0].object.userData.elevAction) {
          const act = eHits[0].object.userData.elevAction;
          if (act.type === "floor") triggerElevatorToFloor(act.floor);
          else if (act.type === "door") setElevatorDoorState(act.doorOp === "open", act.floor);
          return;
        }
      }
      if (grabbedProp) {
        placeGrabbedProp();
      } else if (aimedProp) {
        selectedProp = aimedProp;
        renderPropActionBar();
      } else if (tryUseHeldTool()) {
        return;
      } else if (tryAttackRemotePlayer()) {
        return;
      } else {
        if (selectedProp) {
          selectedProp = null;
          renderPropActionBar();
        }
        mineButtonHeld = true;
        startHoldDeleteBlock();
      }
    } else if (e.button === 1) {
      e.preventDefault();
      if (currentHit && currentHit.blockId && BLOCK_BY_ID[currentHit.blockId]) {
        selectInventoryBlock(currentHit.blockId);
      }
    } else if (e.button === 2) {
      if (grabbedProp) rotateActiveProp();
      else placeTargetBlock();
    }
  });

  // Multi-touch analog joystick & look controls for mobile
  function activateTouchUi() {
    lastTouchTs = performance.now();
    if (!isTouchDevice) {
      isTouchDevice = true;
      applyTouchModeClass();
      updateTouchControlsUI();
    }
  }

  window.addEventListener("touchstart", activateTouchUi, { passive: true });

  function updateJoystickFromTouch(touch) {
    if (!touchJoyZone || !touchJoyKnob) return;
    const rect = touchJoyZone.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = 42;
    let dx = touch.clientX - cx;
    let dy = touch.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR && dist > 0) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    touchJoyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const normX = dx / maxR;
    const normY = -dy / maxR; // up drag = +forward
    touchMoveX = Math.abs(normX) < 0.14 ? 0 : normX;
    touchMoveY = Math.abs(normY) < 0.14 ? 0 : normY;
    const distRatio = Math.min(1, dist / maxR);
    touchSprint = distRatio > 0.84 && touchMoveY > 0.5;
  }

  if (touchJoyZone) {
    touchJoyZone.addEventListener(
      "touchstart",
      (e) => {
        if (!isPlaying || isChatTyping()) return;
        activateTouchUi();
        e.preventDefault();
        if (joyTouchId === null && e.changedTouches.length > 0) {
          const t = e.changedTouches[0];
          joyTouchId = t.identifier;
          updateJoystickFromTouch(t);
        }
      },
      { passive: false }
    );
    touchJoyZone.addEventListener(
      "touchmove",
      (e) => {
        if (joyTouchId === null) return;
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === joyTouchId) {
            updateJoystickFromTouch(e.changedTouches[i]);
            break;
          }
        }
      },
      { passive: false }
    );
    const endJoy = (e) => {
      if (joyTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyTouchId) {
          joyTouchId = null;
          touchMoveX = 0;
          touchMoveY = 0;
          touchSprint = false;
          if (touchJoyKnob) touchJoyKnob.style.transform = "translate(0px, 0px)";
          break;
        }
      }
    };
    touchJoyZone.addEventListener("touchend", endJoy, { passive: true });
    touchJoyZone.addEventListener("touchcancel", endJoy, { passive: true });
  }

  canvas.addEventListener(
    "touchstart",
    (e) => {
      if (!isPlaying || isChatTyping()) return;
      activateTouchUi();
      e.preventDefault();
      if (e.touches.length > 1) {
        lookTapStart = null;
      } else if (lookTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        lookTouchId = t.identifier;
        lastLookX = t.clientX;
        lastLookY = t.clientY;
        lookTapStart = { x: t.clientX, y: t.clientY, ts: performance.now(), maxMove: 0 };
      }
    },
    { passive: false }
  );

  canvas.addEventListener(
    "touchmove",
    (e) => {
      if (!isPlaying || isChatTyping() || lookTouchId === null) return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === lookTouchId) {
          const dx = t.clientX - lastLookX;
          const dy = t.clientY - lastLookY;
          lastLookX = t.clientX;
          lastLookY = t.clientY;
          if (lookTapStart) {
            lookTapStart.maxMove = Math.max(lookTapStart.maxMove, Math.hypot(t.clientX - lookTapStart.x, t.clientY - lookTapStart.y));
          }
          const sens = 0.0052;
          player.yaw -= dx * sens;
          player.pitch = Math.max(-1.48, Math.min(1.48, player.pitch - dy * sens));
          break;
        }
      }
    },
    { passive: false }
  );

  const endCanvasLook = (e) => {
    if (lookTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId) {
        lookTouchId = null;
        const tap = lookTapStart;
        lookTapStart = null;
        // A short, still single-finger touch is a tap: pick the prop under the finger instead of looking around.
        if (e.type === "touchend" && e.touches.length === 0 && tap && isPlaying && !isChatTyping()) {
          const moved = Math.max(tap.maxMove, Math.hypot(t.clientX - tap.x, t.clientY - tap.y));
          if (performance.now() - tap.ts < TAP_SELECT_MAX_MS && moved < TAP_SELECT_MAX_MOVE_PX) {
            selectPropAtScreenPoint(t.clientX, t.clientY);
          }
        }
        break;
      }
    }
  };
  canvas.addEventListener("touchend", endCanvasLook, { passive: true });
  canvas.addEventListener("touchcancel", endCanvasLook, { passive: true });

  if (btnTouchMine) {
    btnTouchMine.addEventListener(
      "touchstart",
      (e) => {
        if (!isPlaying || isChatTyping()) return;
        e.preventDefault();
        btnTouchMine.classList.add("active");
        if (grabbedProp) placeGrabbedProp();
        else if (aimedProp) {
          // Select instead of hold-deleting; deletion stays behind the action bar's hold button.
          selectedProp = aimedProp;
          renderPropActionBar();
        } else if (tryUseHeldTool()) return;
        else if (tryAttackRemotePlayer()) return;
        else {
          mineButtonHeld = true;
          startHoldDeleteBlock();
        }
      },
      { passive: false }
    );
    const stopMine = () => {
      btnTouchMine.classList.remove("active");
      mineButtonHeld = false;
      cancelHoldDelete();
    };
    btnTouchMine.addEventListener("touchend", stopMine, { passive: true });
    btnTouchMine.addEventListener("touchcancel", stopMine, { passive: true });
  }

  if (btnTouchPlace) {
    btnTouchPlace.addEventListener(
      "touchstart",
      (e) => {
        if (!isPlaying || isChatTyping()) return;
        e.preventDefault();
        btnTouchPlace.classList.add("active");
        placeTargetBlock();
      },
      { passive: false }
    );
    btnTouchPlace.addEventListener("touchend", () => btnTouchPlace.classList.remove("active"), { passive: true });
    btnTouchPlace.addEventListener("touchcancel", () => btnTouchPlace.classList.remove("active"), { passive: true });
  }

  // Latches a stand-up request so a quick tap (released before the next frame) still stands up.
  let standUpRequested = false;
  if (btnTouchJump) {
    btnTouchJump.addEventListener(
      "touchstart",
      (e) => {
        if (!isPlaying || isChatTyping()) return;
        e.preventDefault();
        btnTouchJump.classList.add("active");
        touchJumpHeld = true;
        if (sittingSeat) standUpRequested = true;
        if (canFly() && !sittingSeat && !elevatorBusy) {
          const now = performance.now();
          if (now - lastSpaceTapTs <= 280) {
            isFlying = !isFlying;
            player.vy = 0;
            lastSpaceTapTs = 0;
            refreshGameModeUI();
            sendMove(true);
          } else {
            lastSpaceTapTs = now;
          }
        }
      },
      { passive: false }
    );
    const endJump = () => {
      touchJumpHeld = false;
      btnTouchJump.classList.remove("active");
    };
    btnTouchJump.addEventListener("touchend", endJump, { passive: true });
    btnTouchJump.addEventListener("touchcancel", endJump, { passive: true });
  }

  if (btnFlyDown) {
    btnFlyDown.addEventListener(
      "touchstart",
      (e) => {
        if (!isPlaying || isChatTyping() || !isFlying) return;
        e.preventDefault();
        btnFlyDown.classList.add("active");
        touchFlyDownHeld = true;
      },
      { passive: false }
    );
    const endFlyDown = () => {
      touchFlyDownHeld = false;
      btnFlyDown.classList.remove("active");
    };
    btnFlyDown.addEventListener("touchend", endFlyDown, { passive: true });
    btnFlyDown.addEventListener("touchcancel", endFlyDown, { passive: true });
  }

  if (btnTouchChat) {
    btnTouchChat.addEventListener("click", (e) => {
      e.stopPropagation();
      if (isPlaying) openChatInput();
    });
  }

  window.addEventListener("mouseup", () => {
    dragLook = false;
    mineButtonHeld = false;
    cancelHoldDelete();
  });

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
  });

  window.addEventListener("wheel", (e) => {
    if (!isPlaying || isChatTyping() || propMenuOpen || invMenuOpen || isAnyModalOpen()) return;
    if (e.deltaY > 0) selectHotbarSlot(activeSlotIdx + 1);
    else if (e.deltaY < 0) selectHotbarSlot(activeSlotIdx - 1);
  }, { passive: true });

  window.addEventListener("keydown", (e) => {
    const ae = document.activeElement;
    const tag = ae && ae.tagName ? ae.tagName.toUpperCase() : "";
    if (isChatTyping()) {
      if (e.code === "Escape") {
        e.preventDefault();
        closeChatInput();
      }
      return;
    }
    if (tag === "INPUT" || tag === "TEXTAREA") {
      if (e.code === "Escape") {
        if (typeof isGuestbookModalOpen === "function" && isGuestbookModalOpen()) {
          e.preventDefault();
          closeGuestbookModal();
        } else if (isSamtanModalOpen()) {
          e.preventDefault();
          ae.blur();
          closeSamtanModal();
        }
      }
      return;
    }

    // Tab opens the player list only in free play; inside modals/menus it moves focus as usual.
    if (e.code === "Tab" && isPlaying && !isAnyModalOpen() && !propMenuOpen && !invMenuOpen) {
      e.preventDefault();
      if (!tabOverlayOpen) setTabOverlayOpen(true);
      return;
    }
    if (e.code === "Escape") {
      if (typeof isInfoBoardModalOpen === "function" && isInfoBoardModalOpen()) {
        e.preventDefault();
        closeInfoBoardModal();
        return;
      }
      if (typeof isGuestbookModalOpen === "function" && isGuestbookModalOpen()) {
        e.preventDefault();
        closeGuestbookModal();
        return;
      }
      if (isPatchNotesModalOpen()) {
        e.preventDefault();
        dismissPatchNotes();
        return;
      }
      if (isVisitorLogsModalOpen()) {
        e.preventDefault();
        visitorLogsModal.classList.add("hidden");
        return;
      }
      if (typeof isSamtanModalOpen === "function" && isSamtanModalOpen()) {
        e.preventDefault();
        closeSamtanModal();
        return;
      }
      if (typeof isPortalModalOpen === "function" && isPortalModalOpen()) {
        e.preventDefault();
        closePortalModal(true);
        return;
      }
      if (invMenuOpen) {
        setInvMenuOpen(false);
        relockPointerIfPlaying();
        return;
      }
      if (propMenuOpen) {
        setPropMenuOpen(false);
        relockPointerIfPlaying();
        return;
      }
      if (grabbedProp) {
        cancelGrabbedProp();
        return;
      }
      if (selectedProp) {
        selectedProp = null;
        renderPropActionBar();
        return;
      }
      if (isPlaying) setMenuOpen(true);
      return;
    }
    if (isAnyModalOpen()) {
      return;
    }
    if (e.code === "KeyI" && isPlaying && !e.repeat) {
      setInvMenuOpen(!invMenuOpen);
      if (!invMenuOpen) relockPointerIfPlaying();
      return;
    }
    if (e.code === "KeyQ" && isPlaying && !e.repeat) {
      setPropMenuOpen(!propMenuOpen);
      if (!propMenuOpen) relockPointerIfPlaying();
      return;
    }
    if (propMenuOpen || invMenuOpen) return;
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ" && isPlaying && !e.repeat) {
      e.preventDefault();
      undoLastBlockEdit();
      return;
    }
    if (e.code === "KeyF" && isPlaying && !e.repeat) {
      if (typeof getNearbySpecialInteract === "function") {
        const sp = getNearbySpecialInteract();
        if (sp) {
          sp.run();
          return;
        }
      }
      toggleSit();
      return;
    }
    if (e.code === "KeyV" && isPlaying && !e.repeat) {
      grabOrPlaceProp();
      return;
    }
    if (e.code === "KeyR" && isPlaying && !e.repeat) {
      rotateActiveProp();
      return;
    }
    if ((e.code === "KeyX" || e.code === "Delete") && isPlaying && !e.repeat) {
      if (e.code === "KeyX" && smokeSession.lit && !grabbedProp && !selectedProp) {
      extinguishCigarette("담배를 껐습니다.", { recordAshtray: true });
    }
      else deleteActiveProp();
      return;
    }
    if (e.code === "Enter" && isPlaying && !e.repeat) {
      e.preventDefault();
      openChatInput();
      return;
    }
    if (e.code === "KeyM" && !e.repeat) {
      if (isPlaying) setMenuOpen(true);
      else startOrResumeGame();
      return;
    }
    if (e.code === "KeyC" && !e.repeat && isPlaying) {
      claimOrReleaseRoom();
      return;
    }
    if ((e.code === "F5" || e.code === "KeyK") && isPlaying && !e.repeat) {
      e.preventDefault();
      cycleCameraViewMode();
      return;
    }
    if (e.code === "KeyT" && !e.repeat) {
      advanceTimePhase();
      return;
    }
    if (e.code >= "Digit1" && e.code <= "Digit9") {
      const slot = parseInt(e.code.replace("Digit", ""), 10) - 1;
      selectHotbarSlot(slot);
      return;
    }
    if (e.code === "Digit0") {
      selectHotbarSlot(9);
      return;
    }
    if (e.code === "Minus") {
      selectHotbarSlot(10);
      return;
    }
    if (e.code === "KeyE" && !e.repeat && isPlaying) {
      const vendingAct = sittingSeat ? null : getNearbyVendingInteract();
      if (sittingSeat && sittingSeat.isSmokingSeat) triggerSmokePuff();
      else if (smokeSession.lit && smokeAnim.puffPhase >= 0) triggerSmokePuff();
      else if (aimedDoor) toggleRoomDoor(aimedDoor);
      else if (vendingAct) vendingAct.run();
      else if (smokeSession.lit && !grabbedProp) triggerSmokePuff();
      else placeTargetBlock();
      return;
    }
    if (
      ["Space", "KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)
    ) {
      if (isPlaying) e.preventDefault();
    }
    if ((e.code === "KeyW" || e.code === "ArrowUp") && !e.repeat && isPlaying) {
      const now = performance.now();
      if (now - lastForwardTapTs <= 280) {
        doubleTapSprinting = true;
      }
      lastForwardTapTs = now;
    }
    if (e.code === "Space" && !e.repeat && isPlaying && sittingSeat) standUpRequested = true;
    if (e.code === "Space" && !e.repeat && isPlaying && canFly() && !sittingSeat && !elevatorBusy) {
      const now = performance.now();
      if (now - lastSpaceTapTs <= 280) {
        isFlying = !isFlying;
        player.vy = 0;
        lastSpaceTapTs = 0;
        refreshGameModeUI();
        sendMove(true);
      } else {
        lastSpaceTapTs = now;
      }
    }
    keys.add(e.code);
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
    if (e.code === "Tab") {
      setTabOverlayOpen(false);
    }
    if (e.code === "KeyX" || e.code === "Delete") {
      cancelHoldDelete();
    }
    if ((e.code === "KeyW" || e.code === "ArrowUp") && !keys.has("KeyW") && !keys.has("ArrowUp")) {
      doubleTapSprinting = false;
    }
  });

  window.addEventListener("blur", () => {
    keys.clear();
    dragLook = false;
    doubleTapSprinting = false;
    resetTouchInputs();
    cancelHoldDelete();
    setPropMenuOpen(false);
    setInvMenuOpen(false);
    setTabOverlayOpen(false);
  });

  if (btnHudInv) {
    btnHudInv.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!isPlaying) return;
      setInvMenuOpen(!invMenuOpen);
      if (!invMenuOpen) relockPointerIfPlaying();
    });
  }

  if (btnInvMenuClose) {
    btnInvMenuClose.addEventListener("click", (e) => {
      e.stopPropagation();
      setInvMenuOpen(false);
      relockPointerIfPlaying();
    });
  }

  if (invMenu) {
    invMenu.addEventListener("click", (e) => {
      if (e.target === invMenu) {
        setInvMenuOpen(false);
        relockPointerIfPlaying();
      }
    });
  }

  if (btnHudProps) {
    btnHudProps.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!isPlaying) return;
      setPropMenuOpen(!propMenuOpen);
      if (!propMenuOpen) relockPointerIfPlaying();
    });
  }

  if (btnPropMenuClose) {
    btnPropMenuClose.addEventListener("click", (e) => {
      e.stopPropagation();
      setPropMenuOpen(false);
      relockPointerIfPlaying();
    });
  }

  if (propMenu) {
    propMenu.addEventListener("click", (e) => {
      if (e.target === propMenu) {
        setPropMenuOpen(false);
        relockPointerIfPlaying();
      }
    });
  }

  if (btnHudMap) {
    btnHudMap.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!isPlaying) return;
      setTabOverlayOpen(!tabOverlayOpen, !tabOverlayOpen);
    });
  }

  if (tabOverlay) {
    tabOverlay.addEventListener("click", () => {
      if (tabOverlayOpen) setTabOverlayOpen(false);
    });
  }

  if (btnHudFullscreen) {
    btnHudFullscreen.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleFullscreen();
    });
  }

  let activeGhPopup = null;
  let activeGhPollId = null;

  async function authenticateGitHubToken(token) {
    if (!token) return false;
    try {
      const r = await fetch("https://api.github.com/user", {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }
      });
      if (!r.ok) return false;
      const u = await r.json();
      if (!u || !u.login) return false;
      try {
        localStorage.setItem("dilab_gh_token", token);
      } catch (_) {}
      if (window.YHIHCore && typeof window.YHIHCore.fetchMemberLinks === "function") {
        await window.YHIHCore.fetchMemberLinks(true);
      }
      let serverIsAdmin = false;
      if (MP_WORKER_ORIGIN) {
        try {
          const tRes = await fetch(`${MP_WORKER_ORIGIN}/api/ws-ticket`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` }
          });
          if (tRes.ok) {
            const tj = await tRes.json();
            if (tj && tj.ok && tj.ticket) wsAuthTicket = tj.ticket;
            if (tj && (tj.isAdmin || tj.isHuiyeol)) serverIsAdmin = true;
          }
        } catch (_) {}
      }
      const linkedKo =
        window.YHIHCore &&
        window.YHIHCore.memberLinkCache &&
        window.YHIHCore.memberLinkCache.byLogin &&
        window.YHIHCore.memberLinkCache.byLogin[normKey(u.login)];
      const displayName = linkedKo || u.name || u.login;
      setIdentity(displayName, u.login, u.avatar_url || "", serverIsAdmin);
      refreshRoomSigns();
      updateRoomHud();
      if (wsAuthTicket) {
        if (mpWs) disconnectMultiplayer();
        connectMultiplayer();
      }
      showToast(linkedKo ? `GitHub 로그인: ${displayName} (@${u.login})` : `GitHub 로그인: @${u.login} (메뉴에서 본인 이름을 연동하세요)`);
      return true;
    } catch (_) {
      return false;
    }
  }

  function applyGoogleVisitorSession(token, guest) {
    wsAuthTicket = token;
    authState.ghLogin = "";
    authState.isGuest = true;
    authState.isGoogleVisitor = true;
    authState.isHuiyeol = false;
    authState.name = String((guest && (guest.displayName || guest.name)) || "Visitor").slice(0, 24);
    authState.avatarUrl = String((guest && guest.picture) || "");
    authState.faceUv = "";
    authState.guestEmailMasked = String((guest && guest.emailMasked) || "");
    authState.guestAffiliation = String((guest && guest.affiliation) || "");
    authState.guestOwnerKey = String((guest && guest.ownerKey) || "");
    try {
      localStorage.setItem(GUEST_SESSION_KEY, token);
      localStorage.setItem(PLAYER_NAME_KEY, authState.name);
    } catch (_) {}
    refreshGameModeUI();
    refreshRoomSigns();
    updateRoomHud();
  }

  async function handleGoogleCredentialResponse(resp) {
    const cred = resp && resp.credential;
    if (!cred) return;
    if (!MP_WORKER_ORIGIN) {
      if (googleLoginStatus) googleLoginStatus.textContent = "서버 API 주소가 설정되지 않았습니다.";
      return;
    }
    if (googleLoginStatus) googleLoginStatus.textContent = "Google 본인 확인 중...";
    try {
      const r = await fetch(`${MP_WORKER_ORIGIN}/api/google-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: cred })
      });
      const json = await r.json().catch(() => null);
      if (!r.ok || !json || !json.ok || !json.token) {
        const errMsg = (json && json.error) || `로그인 실패 (HTTP ${r.status})`;
        if (googleLoginStatus) googleLoginStatus.textContent = errMsg;
        showToast(errMsg);
        return;
      }
      if (googleLoginStatus) googleLoginStatus.textContent = "";
      applyGoogleVisitorSession(json.token, json.guest || {});
      if (mpWs) disconnectMultiplayer();
      connectMultiplayer();
      showToast(`${authState.name}님 환영합니다! (Google 방문자 확인 완료)`);
      startOrResumeGame();
    } catch (_) {
      if (googleLoginStatus) googleLoginStatus.textContent = "네트워크 오류로 로그인하지 못했습니다.";
      showToast("네트워크 오류로 Google 로그인에 실패했습니다.");
    }
  }

  async function restoreSavedGuestSession() {
    let tok = "";
    try {
      tok = localStorage.getItem(GUEST_SESSION_KEY) || "";
    } catch (_) {}
    if (!tok || !tok.startsWith("gst_") || !MP_WORKER_ORIGIN) return false;
    try {
      const r = await fetch(`${MP_WORKER_ORIGIN}/api/guest-session`, {
        headers: { Authorization: `Bearer ${tok}` },
        cache: "no-store"
      });
      if (!r.ok) {
        try { localStorage.removeItem(GUEST_SESSION_KEY); } catch (_) {}
        return false;
      }
      const json = await r.json();
      if (!json || !json.ok || !json.guest) return false;
      applyGoogleVisitorSession(tok, json.guest);
      connectMultiplayer();
      return true;
    } catch (_) {
      return false;
    }
  }

  async function initGoogleSignIn() {
    if (googleSignInReady || !googleSigninBtn || OFFLINE_DEV_PREVIEW) return;
    if (!MP_WORKER_ORIGIN) return;
    let clientIdVal = "";
    try {
      const r = await fetch(`${MP_WORKER_ORIGIN}/api/auth-config`, { cache: "no-store" });
      if (r.ok) {
        const j = await r.json();
        clientIdVal = String((j && j.googleClientId) || "").trim();
      }
    } catch (_) {}
    if (!clientIdVal) {
      if (googleLoginStatus) googleLoginStatus.textContent = "Google 로그인 준비 중입니다.";
      return;
    }
    let tries = 0;
    const mountBtn = () => {
      if (window.google && window.google.accounts && window.google.accounts.id) {
        try {
          window.google.accounts.id.initialize({
            client_id: clientIdVal,
            callback: handleGoogleCredentialResponse,
            auto_select: false
          });
          googleSigninBtn.innerHTML = "";
          const gsiAvail = (googleSigninBtn.clientWidth || (window.innerWidth - 76)) - 4;
          const gsiWidth = Math.max(196, Math.min(280, Math.floor(gsiAvail)));
          window.google.accounts.id.renderButton(googleSigninBtn, {
            theme: "outline",
            size: "large",
            width: gsiWidth,
            text: "signin_with",
            locale: "ko"
          });
          googleSignInReady = true;
          if (googleLoginStatus) googleLoginStatus.textContent = "";
        } catch (_) {}
        return;
      }
      if (++tries < 25) setTimeout(mountBtn, 300);
    };
    mountBtn();
  }

  function formatKoreanTime(ts) {
    if (!ts) return "-";
    try {
      const d = new Date(ts);
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      const hh = String(d.getHours()).padStart(2, "0");
      const mi = String(d.getMinutes()).padStart(2, "0");
      return `${mm}/${dd} ${hh}:${mi}`;
    } catch (_) {
      return "-";
    }
  }

  async function loadAdminVisitorLogs() {
    if (!authState.isHuiyeol || !visitorLogsBody || !MP_WORKER_ORIGIN) return;
    let tok = "";
    try {
      tok = localStorage.getItem("dilab_gh_token") || sessionStorage.getItem("dilab_gh_token") || "";
    } catch (_) {}
    if (!tok) return;
    if (visitorLogsSummary) visitorLogsSummary.textContent = "방문자 기록 불러오는 중...";
    visitorLogsBody.innerHTML = "";
    try {
      const r = await fetch(`${MP_WORKER_ORIGIN}/api/guest-logs`, {
        headers: { Authorization: `Bearer ${tok}` },
        cache: "no-store"
      });
      const json = await r.json().catch(() => null);
      if (!r.ok || !json || !json.ok) {
        if (visitorLogsSummary) visitorLogsSummary.textContent = (json && json.error) || `불러오기 실패 (HTTP ${r.status})`;
        return;
      }
      if (visitorLogsSummary) {
        visitorLogsSummary.textContent = `총 방문자 ${json.totalVisitors || 0}명 · 누적 접속 ${json.totalVisits || 0}회`;
      }
      const logs = Array.isArray(json.logs) ? json.logs : [];
      if (logs.length === 0) {
        const empty = document.createElement("div");
        empty.className = "mono";
        empty.style.cssText = "font-size:12px;color:#94a3b8;padding:12px;text-align:center;";
        empty.textContent = "아직 Google 로그인 방문자 기록이 없습니다.";
        visitorLogsBody.appendChild(empty);
        return;
      }
      logs.forEach((item) => {
        const card = document.createElement("div");
        card.style.cssText =
          "display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px;border-radius:10px;background:rgba(30,41,59,0.72);border:1px solid rgba(148,163,184,0.22);";
        const info = document.createElement("div");
        info.style.cssText = "min-width:0;flex:1;";

        const title = document.createElement("div");
        title.style.cssText = "font-weight:700;font-size:13px;color:#f8fafc;";
        title.textContent = item.affiliation ? `${item.name} (${item.affiliation})` : item.name;
        info.appendChild(title);

        const emailEl = document.createElement("div");
        emailEl.className = "mono";
        emailEl.style.cssText = "font-size:11.5px;color:#5eead4;word-break:break-all;";
        emailEl.textContent = item.email;
        info.appendChild(emailEl);

        const meta = document.createElement("div");
        meta.className = "mono";
        meta.style.cssText = "font-size:10.5px;color:#94a3b8;margin-top:3px;";
        meta.textContent = `최근 ${formatKoreanTime(item.lastSeenAt)} · ${item.visitCount}회 · ${item.device || "-"} · 월드 ${item.worldId || "main"}`;
        info.appendChild(meta);

        const actions = document.createElement("div");
        actions.style.cssText = "display:flex;flex-direction:column;gap:4px;";
        const btnRevoke = document.createElement("button");
        btnRevoke.type = "button";
        btnRevoke.className = "hud-btn";
        btnRevoke.style.cssText = "font-size:11px;padding:4px 8px;border-color:#f43f5e;color:#fda4af;";
        btnRevoke.textContent = "세션 차단";
        btnRevoke.addEventListener("click", async () => {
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
              showToast((j && j.error) || `세션 차단 실패 (HTTP ${res.status})`);
              return;
            }
            showToast(`${item.name}님의 세션을 차단했습니다.`);
            loadAdminVisitorLogs();
          } catch (_) {
            showToast("네트워크 오류로 세션을 차단하지 못했습니다.");
          } finally {
            btnRevoke.disabled = false;
          }
        });
        actions.appendChild(btnRevoke);

        const btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.className = "hud-btn";
        btnDel.style.cssText = "font-size:11px;padding:4px 8px;";
        btnDel.textContent = "기록 삭제";
        btnDel.addEventListener("click", async () => {
          btnDel.disabled = true;
          try {
            const res = await fetch(`${MP_WORKER_ORIGIN}/api/guest-logs`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
              body: JSON.stringify({ action: "delete", id: item.id })
            });
            const j = await res.json().catch(() => null);
            if (!res.ok || (j && j.ok === false)) {
              showToast((j && j.error) || `기록 삭제 실패 (HTTP ${res.status})`);
              return;
            }
            loadAdminVisitorLogs();
          } catch (_) {
            showToast("네트워크 오류로 기록을 삭제하지 못했습니다.");
          } finally {
            btnDel.disabled = false;
          }
        });
        actions.appendChild(btnDel);

        card.appendChild(info);
        card.appendChild(actions);
        visitorLogsBody.appendChild(card);
      });
    } catch (_) {
      if (visitorLogsSummary) visitorLogsSummary.textContent = "네트워크 오류로 불러오지 못했습니다.";
    }
  }

  if (btnVisitorLogs && visitorLogsModal) {
    btnVisitorLogs.addEventListener("click", (e) => {
      e.stopPropagation();
      visitorLogsModal.classList.remove("hidden");
      loadAdminVisitorLogs();
    });
  }
  if (btnVisitorLogsRefresh) {
    btnVisitorLogsRefresh.addEventListener("click", (e) => {
      e.stopPropagation();
      loadAdminVisitorLogs();
    });
  }
  if (btnVisitorLogsClose && visitorLogsModal) {
    btnVisitorLogsClose.addEventListener("click", (e) => {
      e.stopPropagation();
      visitorLogsModal.classList.add("hidden");
    });
  }

  // Samtanbyme Interactive Display Viewer & Editor Modal
  const samtanModal = document.getElementById("samtan-modal");
  const samtanModalTitle = document.getElementById("samtan-modal-title");
  const samtanPreviewImg = document.getElementById("samtan-preview-img");
  const samtanPreviewText = document.getElementById("samtan-preview-text");
  const samtanEditSection = document.getElementById("samtan-edit-section");
  const samtanInputTitle = document.getElementById("samtan-input-title");
  const samtanInputText = document.getElementById("samtan-input-text");
  const samtanInputFile = document.getElementById("samtan-input-file");
  const btnSamtanClearImg = document.getElementById("btn-samtan-clear-img");
  const samtanImgStatus = document.getElementById("samtan-img-status");
  const btnSamtanSave = document.getElementById("btn-samtan-save");
  const btnSamtanClose = document.getElementById("btn-samtan-close");
  let activeSamtanProp = null;
  let activeSamtanImgData = "";
  let activeSamtanImgHash = "";
  let activeSamtanImgTouched = false;

  function isSamtanModalOpen() {
    return Boolean(samtanModal && !samtanModal.classList.contains("hidden"));
  }

  function closeSamtanModal() {
    if (samtanModal) samtanModal.classList.add("hidden");
    activeSamtanProp = null;
    // Every close path (button, backdrop, Save, Esc) returns to mouse-look like the guestbook does.
    relockPointerIfPlaying();
  }

  function openSamtanModal(propEntry) {
    if (!samtanModal || !propEntry) return;
    keys.clear();
    resetTouchInputs();
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    activeSamtanProp = propEntry;
    const m = (propEntry.meta && typeof propEntry.meta === "object") ? propEntry.meta : {};
    activeSamtanImgData = m.screenImage || "";
    activeSamtanImgHash = m.screenImageHash || "";
    activeSamtanImgTouched = false;
    hydratePropScreenImage(propEntry);
    const isWhiteboard = propEntry.typeId === "whiteboard";
    const isWallTv = propEntry.typeId === "wall_tv";
    const defaultDisplayTitle = isWhiteboard ? "화이트보드" : isWallTv ? "벽걸이 TV" : "삼탠바이미 디스플레이";
    if (samtanModalTitle) samtanModalTitle.textContent = m.screenTitle || defaultDisplayTitle;
    samtanModal.setAttribute("aria-label", defaultDisplayTitle);
    if (samtanPreviewImg) samtanPreviewImg.alt = `${defaultDisplayTitle} 첨부 사진`;
    if (samtanInputText) {
      samtanInputText.placeholder = isWhiteboard
        ? "화이트보드에 적을 메모나 수식을 입력하세요 (최대 500자)"
        : isWallTv
        ? "벽걸이 TV에 표시할 발표·공지·이미지를 입력하세요 (최대 500자)"
        : "화면에 표시할 공지, 메모, 소개글을 입력하세요 (최대 500자)";
    }
    if (samtanPreviewImg) {
      const allowImg = window.YHIHProps && typeof window.YHIHProps.isAllowedScreenImageUrl === "function"
        ? window.YHIHProps.isAllowedScreenImageUrl(activeSamtanImgData)
        : (typeof activeSamtanImgData === "string" && /^(data:image\/|https?:\/\/)/i.test(activeSamtanImgData.trim()));
      if (activeSamtanImgData && allowImg) {
        samtanPreviewImg.src = activeSamtanImgData;
        samtanPreviewImg.classList.remove("hidden");
      } else {
        samtanPreviewImg.removeAttribute("src");
        samtanPreviewImg.classList.add("hidden");
      }
    }
    if (samtanPreviewText) {
      samtanPreviewText.textContent =
        m.screenText || (activeSamtanImgData ? "" : "아직 등록된 글이나 사진이 없습니다. 아래에서 바로 작성하거나 사진을 올려보세요.");
    }
    if (samtanInputTitle) samtanInputTitle.value = m.screenTitle || "";
    if (samtanInputText) samtanInputText.value = m.screenText || "";
    if (samtanImgStatus) {
      samtanImgStatus.textContent = activeSamtanImgData ? "사진 첨부됨" : "첨부 사진 없음 (텍스트 모드)";
    }
    // Same rule as the server: admin, the personal-world owner, or the prop's own owner
    // (guests only inside personal worlds, where their edits are stored).
    const canEdit = canSyncPropEdits() && canMutateProp(propEntry, "편집").ok;
    if (samtanEditSection) samtanEditSection.classList.toggle("hidden", !canEdit);
    samtanModal.classList.remove("hidden");
  }

  if (samtanInputFile) {
    samtanInputFile.addEventListener("change", async () => {
      const f = samtanInputFile.files && samtanInputFile.files[0];
      if (!f || !window.YHIHProps || !window.YHIHProps.compressScreenImageFile) return;
      if (samtanImgStatus) samtanImgStatus.textContent = "사진 최적화 중...";
      try {
        activeSamtanImgData = await window.YHIHProps.compressScreenImageFile(f, 480, 270, 0.78);
        activeSamtanImgHash = "";
        activeSamtanImgTouched = true;
        if (samtanPreviewImg) {
          samtanPreviewImg.src = activeSamtanImgData;
          samtanPreviewImg.classList.remove("hidden");
        }
        if (samtanImgStatus) samtanImgStatus.textContent = `사진 첨부됨 (${Math.round(activeSamtanImgData.length / 1024)}KB)`;
      } catch (err) {
        if (samtanImgStatus) samtanImgStatus.textContent = (err && err.message) || "사진 처리 실패";
      }
      samtanInputFile.value = "";
    });
  }

  if (btnSamtanClearImg) {
    btnSamtanClearImg.addEventListener("click", (e) => {
      e.stopPropagation();
      activeSamtanImgData = "";
      activeSamtanImgHash = "";
      activeSamtanImgTouched = true;
      if (samtanPreviewImg) {
        samtanPreviewImg.removeAttribute("src");
        samtanPreviewImg.classList.add("hidden");
      }
      if (samtanImgStatus) samtanImgStatus.textContent = "사진 제거됨 (텍스트 모드)";
    });
  }

  if (btnSamtanSave) {
    btnSamtanSave.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!activeSamtanProp) return;
      const nextMeta = {
        screenTitle: String((samtanInputTitle && samtanInputTitle.value) || "").trim().slice(0, 80),
        screenText: String((samtanInputText && samtanInputText.value) || "").trim().slice(0, 500),
        screenImage: activeSamtanImgData || ""
      };
      if (!activeSamtanImgTouched && !nextMeta.screenImage && activeSamtanImgHash) {
        nextMeta.screenImageHash = activeSamtanImgHash;
      }
      const prevMeta = activeSamtanProp.meta;
      activeSamtanProp.meta = (nextMeta.screenTitle || nextMeta.screenText || nextMeta.screenImage || nextMeta.screenImageHash) ? nextMeta : undefined;
      if (window.YHIHProps && window.YHIHProps.updateSamtanbymeScreen) {
        window.YHIHProps.updateSamtanbymeScreen(activeSamtanProp.group, activeSamtanProp.meta);
      }
      savePlacedProps();
      const savingProp = activeSamtanProp;
      const savedToast =
        savingProp.typeId === "whiteboard"
          ? "화이트보드가 저장되었습니다!"
          : savingProp.typeId === "wall_tv"
          ? "벽걸이 TV 화면이 저장되었습니다!"
          : "삼탠바이미 화면이 저장되었습니다!";
      if (canSyncPropEdits()) {
        sendPropUpsert(savingProp, (live) => {
          live.meta = prevMeta;
          if (window.YHIHProps && window.YHIHProps.updateSamtanbymeScreen) {
            window.YHIHProps.updateSamtanbymeScreen(live.group, prevMeta);
          }
        }, () => {
          showToast(savedToast);
        });
      } else {
        showToast(savedToast);
      }
      closeSamtanModal();
    });
  }

  if (btnSamtanClose) {
    btnSamtanClose.addEventListener("click", (e) => {
      e.stopPropagation();
      closeSamtanModal();
    });
  }
  if (samtanModal) {
    samtanModal.addEventListener("click", (e) => {
      if (e.target === samtanModal) closeSamtanModal();
    });
  }

  // =========================================================================
  // Guestbook Modal, Info Board Modal (Schedule / Poster), & Since-Last-Visit Card
  // =========================================================================
  const btnHudGuestbook = document.getElementById("btn-hud-guestbook");
  const guestbookModal = document.getElementById("guestbook-modal");
  const guestbookModalTitle = document.getElementById("guestbook-modal-title");
  const btnGuestbookClose = document.getElementById("btn-guestbook-close");
  const guestbookForm = document.getElementById("guestbook-form");
  const guestbookInput = document.getElementById("guestbook-input");
  const guestbookListEl = document.getElementById("guestbook-list");
  const infoBoardModal = document.getElementById("info-board-modal");
  const infoBoardTitle = document.getElementById("info-board-title");
  const infoBoardMeta = document.getElementById("info-board-meta");
  const infoBoardBody = document.getElementById("info-board-body");
  const infoBoardLink = document.getElementById("info-board-link");
  const btnInfoBoardClose = document.getElementById("btn-info-board-close");
  const sinceVisitCard = document.getElementById("since-visit-card");
  const sinceVisitList = document.getElementById("since-visit-list");
  const btnSinceVisitClose = document.getElementById("btn-since-visit-close");
  let sinceVisitHideTimer = null;

  function isGuestbookModalOpen() {
    return Boolean(guestbookModal && !guestbookModal.classList.contains("hidden"));
  }
  function isInfoBoardModalOpen() {
    return Boolean(infoBoardModal && !infoBoardModal.classList.contains("hidden"));
  }

  function formatGuestbookTime(ms) {
    if (!ms) return "";
    try {
      const d = new Date(ms + 9 * 3600 * 1000);
      return `${d.toISOString().slice(5, 10)} ${d.toISOString().slice(11, 16)}`;
    } catch (_) {
      return "";
    }
  }

  function renderGuestbookList() {
    if (!guestbookListEl) return;
    guestbookListEl.innerHTML = "";
    if (!guestbookEntries.length) {
      const empty = document.createElement("div");
      empty.className = "mono";
      empty.style.cssText = "font-size:12px;color:#94a3b8;padding:14px 4px;text-align:center;";
      empty.textContent = "아직 작성된 방명록이 없습니다. 첫 인사를 남겨보세요!";
      guestbookListEl.appendChild(empty);
      return;
    }
    guestbookEntries.forEach((entry) => {
      const card = document.createElement("div");
      card.className = "guestbook-item";
      const hdr = document.createElement("div");
      hdr.className = "guestbook-item-hdr";
      const left = document.createElement("span");
      const nameSpan = document.createElement("span");
      nameSpan.className = "guestbook-author";
      nameSpan.textContent = entry.authorName || "Guest";
      const badge = document.createElement("span");
      badge.className = `guestbook-badge${entry.isGuest ? " guest" : ""}`;
      badge.textContent = entry.isGuest ? "방문자" : "멤버";
      left.appendChild(nameSpan);
      left.appendChild(badge);
      const right = document.createElement("span");
      right.style.cssText = "display:flex;align-items:center;gap:6px;";
      const tsSpan = document.createElement("span");
      tsSpan.className = "mono";
      tsSpan.textContent = formatGuestbookTime(entry.createdAt);
      right.appendChild(tsSpan);
      const canDel = authState.isHuiyeol || isMyPersonalWorld() || isMyOwnerKey(entry.authorKey);
      if (canDel && entry.id) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "guestbook-del-btn";
        delBtn.textContent = "삭제";
        delBtn.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          const res = await postAction({ action: "guestbook_del", id: entry.id });
          if (res && !res.ok) {
            const err = await res.json().catch(() => null);
            showToast((err && err.error) || "방명록 삭제 실패");
          }
        });
        right.appendChild(delBtn);
      }
      hdr.appendChild(left);
      hdr.appendChild(right);
      const msgDiv = document.createElement("div");
      msgDiv.className = "guestbook-msg";
      msgDiv.textContent = entry.message || "";
      card.appendChild(hdr);
      card.appendChild(msgDiv);
      guestbookListEl.appendChild(card);
    });
  }

  function openGuestbookModal() {
    if (!guestbookModal) return;
    keys.clear();
    resetTouchInputs();
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    if (guestbookModalTitle) {
      guestbookModalTitle.textContent = isPersonalWorld()
        ? `${currentWorldMeta.ownerName || currentWorldId} 방명록`
        : "311동 캠퍼스 방명록";
    }
    renderGuestbookList();
    guestbookModal.classList.remove("hidden");
    if (guestbookInput) setTimeout(() => guestbookInput.focus(), 40);
  }

  function closeGuestbookModal() {
    if (!guestbookModal) return;
    guestbookModal.classList.add("hidden");
    relockPointerIfPlaying();
  }

  if (btnHudGuestbook) {
    btnHudGuestbook.addEventListener("click", () => {
      btnHudGuestbook.blur();
      openGuestbookModal();
    });
  }
  if (btnGuestbookClose) btnGuestbookClose.addEventListener("click", closeGuestbookModal);
  if (guestbookModal) {
    guestbookModal.addEventListener("click", (e) => {
      if (e.target === guestbookModal) closeGuestbookModal();
    });
  }
  if (guestbookForm) {
    guestbookForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!guestbookInput) return;
      const msg = String(guestbookInput.value || "").trim();
      if (!msg) return;
      if (!multiplayerConnected) {
        showToast("서버에 연결된 뒤 방명록을 남길 수 있습니다.");
        return;
      }
      const res = await postAction({ action: "guestbook_add", message: msg });
      if (!res || !res.ok) {
        const err = res ? await res.json().catch(() => null) : null;
        showToast((err && err.error) || "방명록 작성 실패");
        return;
      }
      guestbookInput.value = "";
      showToast("방명록을 남겼습니다!");
    });
  }

  function openInfoBoardModal(opts) {
    if (!infoBoardModal || !opts) return;
    keys.clear();
    resetTouchInputs();
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    if (infoBoardTitle) infoBoardTitle.textContent = opts.title || "연구실 안내";
    if (infoBoardMeta) infoBoardMeta.textContent = opts.meta || "";
    if (infoBoardBody) infoBoardBody.textContent = opts.body || "";
    if (infoBoardLink) {
      const safeUrl = typeof opts.link === "string" && /^https:\/\//i.test(opts.link) ? opts.link : "";
      if (safeUrl) {
        infoBoardLink.href = safeUrl;
        infoBoardLink.classList.remove("hidden");
      } else {
        infoBoardLink.removeAttribute("href");
        infoBoardLink.classList.add("hidden");
      }
    }
    infoBoardModal.classList.remove("hidden");
  }

  function closeInfoBoardModal() {
    if (!infoBoardModal) return;
    infoBoardModal.classList.add("hidden");
    relockPointerIfPlaying();
  }

  if (btnInfoBoardClose) btnInfoBoardClose.addEventListener("click", closeInfoBoardModal);
  if (infoBoardModal) {
    infoBoardModal.addEventListener("click", (e) => {
      if (e.target === infoBoardModal) closeInfoBoardModal();
    });
  }

  function openScheduleDetailModal(boardTitle, variant) {
    if (labScheduleState.status === "locked") {
      openInfoBoardModal({
        title: boardTitle,
        meta: variant === "pavilion" ? `오늘 공용 재떨이: ${ashtrayState.count}개비 (자정 KST 초기화)` : "연구실 멤버 전용",
        body: "연구실 일정은 GitHub로 로그인한 연구실 멤버에게만 공개됩니다.\n(메뉴에서 연구실 GitHub 계정으로 로그인해 주세요.)"
      });
      return;
    }
    const lines = labScheduleState.events.length
      ? labScheduleState.events.map((ev) => {
          const when = `${ev.date}${ev.endDate && ev.endDate !== ev.date ? ` ~ ${ev.endDate}` : ""}${ev.time ? ` ${ev.time}` : ""}`;
          const pres = ev.presenters && ev.presenters.length ? `\n   발표: ${ev.presenters.join(", ")}` : "";
          const loc = ev.location ? ` (${ev.location})` : "";
          return `• [${when}] ${ev.title}${loc}${pres}`;
        })
      : ["향후 2주간 예정된 연구실 일정이 없습니다."];
    const meta = variant === "pavilion"
      ? `오늘 흡연장 공용 재떨이: ${ashtrayState.count}개비 (자정 KST 초기화)`
      : `DI-LAB 향후 2주 일정 (${labScheduleState.events.length}건)`;
    openInfoBoardModal({ title: boardTitle, meta, body: lines.join("\n\n") });
  }

  function dismissSinceVisitCard() {
    if (sinceVisitHideTimer) {
      clearTimeout(sinceVisitHideTimer);
      sinceVisitHideTimer = null;
    }
    if (sinceVisitCard) sinceVisitCard.classList.add("hidden");
  }

  if (btnSinceVisitClose) {
    btnSinceVisitClose.addEventListener("click", (e) => {
      e.stopPropagation();
      dismissSinceVisitCard();
    });
  }

  function showSinceLastVisitCard() {
    if (!sinceVisitCard || !sinceVisitList || !isPlaying) return;
    pendingSinceLastVisit = false;
    if (lastVisitSummaryShownFor === currentWorldId) return;
    lastVisitSummaryShownFor = currentWorldId;
    const visitKey = `yhih_last_visit_ms_${currentWorldId}`;
    let prevMs = 0;
    try {
      prevMs = Number(localStorage.getItem(visitKey) || "0") || 0;
      localStorage.setItem(visitKey, String(Date.now()));
    } catch (_) {}
    if (!prevMs) return;

    const myKey = getMyOwnerKey();
    const newGuestbook = guestbookEntries.filter((e) => e.createdAt > prevMs && (!myKey || e.authorKey !== myKey)).length;
    const recentBuilders = latestInitActivity.filter((a) => a.lastTs * 1000 > prevMs && (!myKey || a.actorKey !== myKey));
    const totalEdits = recentBuilders.reduce((acc, a) => acc + (a.edits || 0), 0);

    const bullets = [];
    if (newGuestbook > 0) bullets.push(`새 방명록 ${newGuestbook}건이 올라왔습니다.`);
    if (totalEdits > 0) bullets.push(`최근 7일간 다른 멤버가 블록 ${totalEdits}곳을 꾸몄습니다.`);
    if (!isPersonalWorld() && ashtrayState.count > 0 && ashtrayState.date === getKstDateString(0)) {
      bullets.push(`오늘 흡연장 공용 재떨이: ${ashtrayState.count}개비`);
    }
    if (labScheduleState.status === "ready" && labScheduleState.events.length > 0) {
      const nextEv = labScheduleState.events[0];
      bullets.push(`다음 일정: ${nextEv.date.slice(5)} ${nextEv.title}`);
    }
    if (bullets.length === 0) return;

    sinceVisitList.innerHTML = "";
    bullets.forEach((line) => {
      const li = document.createElement("li");
      li.textContent = line;
      sinceVisitList.appendChild(li);
    });
    sinceVisitCard.classList.remove("hidden");
    if (sinceVisitHideTimer) clearTimeout(sinceVisitHideTimer);
    sinceVisitHideTimer = setTimeout(dismissSinceVisitCard, 12000);
  }

  // Keep daily KST ashtray count and schedule board header fresh across midnight rollover.
  setInterval(() => {
    const today = getKstDateString(0);
    if (ashtrayState.date && ashtrayState.date !== today) {
      applyAshtrayState({ date: today, count: 0 });
      if (!authState.isGuest && authState.ghLogin) fetchLabScheduleIfMember(true);
    }
  }, 60000);

  function startGitHubOAuthLogin() {
    const relay = GITHUB_OAUTH_RELAY.replace(/\/+$/, "");
    if (!relay) {
      showToast("OAuth 서버 주소가 설정되지 않았습니다 (js/config.js 확인).");
      return;
    }
    const baseAuthUrl = `${relay}/auth?origin=${encodeURIComponent(window.location.origin)}&next=yhih`;
    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch (_) {
      inIframe = true;
    }
    const redirectToAuth = () => {
      try {
        localStorage.setItem(
          "dilab_oauth_return_yhih",
          JSON.stringify({ ts: Date.now(), mode: inIframe ? "playground" : "standalone" })
        );
      } catch (_) {}
      // GitHub sends X-Frame-Options: DENY, so an embedded iframe must navigate the top window.
      if (inIframe) {
        try {
          window.top.location.assign(baseAuthUrl);
          return;
        } catch (_) {}
        try {
          const opened = window.open(baseAuthUrl, "_top");
          if (opened) return;
        } catch (_) {}
      }
      window.location.assign(baseAuthUrl);
    };
    const isStandaloneOrMobile =
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || "");
    if (isStandaloneOrMobile) {
      redirectToAuth();
      return;
    }
    const popupUrl = `${baseAuthUrl}&popup=1`;
    const w = 520;
    const h = 640;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) * 0.5));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) * 0.5));
    try {
      activeGhPopup = window.open(popupUrl, "dilab_gh_oauth", `width=${w},height=${h},left=${left},top=${top}`);
    } catch (_) {
      activeGhPopup = null;
    }
    if (!activeGhPopup) {
      redirectToAuth();
      return;
    }
    // Poll same-origin localStorage token in case OAuth relay redirects popup to main site
    let polls = 0;
    if (activeGhPollId) {
      clearInterval(activeGhPollId);
      activeGhPollId = null;
    }
    activeGhPollId = setInterval(() => {
      polls++;
      try {
        const tok = localStorage.getItem("dilab_gh_token") || sessionStorage.getItem("dilab_gh_token");
        if (tok && authState.isGuest) {
          clearInterval(activeGhPollId);
          activeGhPollId = null;
          authenticateGitHubToken(tok);
          try { if (activeGhPopup && !activeGhPopup.closed) activeGhPopup.close(); } catch (_) {}
          activeGhPopup = null;
          return;
        }
      } catch (_) {}
      if (polls >= 75 || (activeGhPopup && activeGhPopup.closed)) {
        clearInterval(activeGhPollId);
        activeGhPollId = null;
      }
    }, 800);
  }

  window.addEventListener("message", (ev) => {
    if (!ev.data || ev.data.type !== "dilab_github_oauth") return;
    try {
      if (ev.origin !== new URL(GITHUB_OAUTH_RELAY).origin) return;
    } catch (_) {
      return;
    }
    if (!activeGhPopup || ev.source !== activeGhPopup) return;
    activeGhPopup = null;
    if (ev.data.token) {
      authenticateGitHubToken(ev.data.token);
    } else if (ev.data.error) {
      showToast(`GitHub 로그인 실패: ${ev.data.error}`);
    }
  });

  window.addEventListener("storage", (ev) => {
    if (ev.key === "dilab_gh_token" && ev.newValue && authState.isGuest) {
      authenticateGitHubToken(ev.newValue);
    }
  });

  if (typeof BroadcastChannel === "function") {
    try {
      const ghBc = new BroadcastChannel("dilab_auth");
      ghBc.addEventListener("message", (ev) => {
        if (ev.data && ev.data.type === "dilab_github_oauth" && ev.data.token && authState.isGuest) {
          authenticateGitHubToken(ev.data.token);
        }
      });
    } catch (_) {}
  }

  if (btnGithubLogin) {
    btnGithubLogin.addEventListener("click", (e) => {
      e.stopPropagation();
      startGitHubOAuthLogin();
    });
  }

  if (btnGithubLogout) {
    btnGithubLogout.addEventListener("click", (e) => {
      e.stopPropagation();
      try {
        localStorage.removeItem("dilab_gh_token");
        sessionStorage.removeItem("dilab_gh_token");
        localStorage.removeItem(GUEST_SESSION_KEY);
      } catch (_) {}
      wsAuthTicket = "";
      authState.isGoogleVisitor = false;
      authState.guestEmailMasked = "";
      authState.guestAffiliation = "";
      authState.guestOwnerKey = "";
      disconnectMultiplayer();
      setIdentity("Guest", "", "");
      refreshRoomSigns();
      updateRoomHud();
      initGoogleSignIn();
      showToast("로그아웃했습니다. 다시 입장하려면 로그인해 주세요.");
    });
  }

  if (elevatorPanel) {
    elevatorPanel.querySelectorAll("[data-elev-floor]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const fl = parseInt(btn.getAttribute("data-elev-floor"), 10) || 1;
        triggerElevatorToFloor(fl);
      });
    });
  }
  if (btnElevOpen) {
    btnElevOpen.addEventListener("click", (e) => {
      e.stopPropagation();
      setElevatorDoorState(true);
    });
  }
  if (btnElevClose) {
    btnElevClose.addEventListener("click", (e) => {
      e.stopPropagation();
      setElevatorDoorState(false);
    });
  }

  btnPlay.addEventListener("click", startOrResumeGame);
  btnHudMenu.addEventListener("click", () => setMenuOpen(true));
  const btnHudTools = document.getElementById("btn-hud-tools");
  const hudToolsMenu = document.getElementById("hud-tools-menu");
  if (btnHudTools && hudToolsMenu) {
    const setToolsOpen = (open) => {
      hudToolsMenu.classList.toggle("hidden", !open);
      btnHudTools.setAttribute("aria-expanded", String(open));
      btnHudTools.classList.toggle("active", open);
    };
    btnHudTools.addEventListener("click", (e) => {
      e.stopPropagation();
      btnHudTools.blur();
      setToolsOpen(hudToolsMenu.classList.contains("hidden"));
    });
    hudToolsMenu.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target && e.target.closest("button")) setToolsOpen(false);
    });
    document.addEventListener("click", () => {
      if (!hudToolsMenu.classList.contains("hidden")) setToolsOpen(false);
    });
    window.addEventListener("keydown", (e) => {
      if (e.code === "Escape" && !hudToolsMenu.classList.contains("hidden")) {
        setToolsOpen(false);
      }
    });
  }
  const hudTourSection = document.getElementById("hud-tour-section");
  function syncTourSectionUI() {
    if (hudTourSection) hudTourSection.classList.toggle("hidden", isPersonalWorld());
  }
  if (hudTourSection) {
    const TOUR_STOPS = {
      lobby: { x: 0, y: 3.05, z: 15.5, yaw: 0, label: "311동 1F 정문 로비" },
      lab2f: { x: 0, y: 9.05, z: 0.0, yaw: -Math.PI * 0.5, label: "311동 2F DI Lab 중앙 복도" },
      roof: { x: 0, y: 15.05, z: 6.0, yaw: 0, label: "311동 옥상 전망대" }
    };
    hudTourSection.querySelectorAll("[data-tour-stop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        if (!isPlaying || isPersonalWorld() || elevatorBusy) return;
        const stop = TOUR_STOPS[btn.getAttribute("data-tour-stop")];
        if (!stop) return;
        if (sittingSeat) {
          sittingSeat = null;
          renderPropActionBar();
        }
        if (isInside311Building(stop.x, stop.y, stop.z)) extinguishCigarette();
        cancelGrabbedProp();
        player.x = stop.x;
        player.y = stop.y;
        player.z = stop.z;
        player.vx = 0;
        player.vy = 0;
        player.vz = 0;
        player.yaw = stop.yaw;
        player.pitch = -0.05;
        fallPeakY = stop.y;
        updateVisibleChunks(true);
        if (multiplayerConnected) sendMove(true);
        showToast(`${stop.label}로 이동했습니다.`);
      });
    });
    syncTourSectionUI();
  }
  if (btnClaimRoom) btnClaimRoom.addEventListener("click", claimOrReleaseRoom);
  if (btnHudPvp) {
    btnHudPvp.addEventListener("click", (e) => {
      e.stopPropagation();
      btnHudPvp.blur();
      togglePvp();
    });
  }
  function syncGfxButtons() {
    const isLow = gfxQuality === "low";
    if (btnHudGfx) btnHudGfx.textContent = isLow ? "그래픽: Clean" : "그래픽: Shader";
    if (btnToggleGfx) btnToggleGfx.textContent = isLow ? "그래픽: Clean (가벼움)" : "그래픽: Shader (픽셀 PBR)";
  }

  function applyLocalGraphicsQuality(nextLevel, announce) {
    gfxQuality = _pbrCore && _pbrCore.setGraphicsQuality
      ? _pbrCore.setGraphicsQuality(nextLevel)
      : (nextLevel === "low" ? "low" : "high");
    const envTex = isNight ? pbrEnvs.night : pbrEnvs.day;
    scene.userData.__pbrEnvBackup = envTex || null;
    if (_pbrCore && _pbrCore.applyGraphicsQualityToScene) {
      _pbrCore.applyGraphicsQualityToScene(scene, renderer, { level: gfxQuality, envTexture: envTex });
    }
    Object.values(blockMaterials).forEach((bm) => {
      const list = Array.isArray(bm) ? bm : [bm];
      list.forEach((m) => {
        if (!m || !m.userData || !m.userData.__pbrBackup) return;
        const bk = m.userData.__pbrBackup;
        const isLow = gfxQuality === "low";
        const wantNorm = isLow ? null : bk.normalMap;
        const wantRoughMap = isLow ? null : bk.roughnessMap;
        const wantRough = isLow ? bk.fallbackRoughness : bk.highRoughness;
        const wantEnv = isLow ? 0.0 : bk.envMapIntensity;
        if (m.normalMap !== wantNorm || m.roughnessMap !== wantRoughMap || m.roughness !== wantRough || m.envMapIntensity !== wantEnv) {
          m.normalMap = wantNorm;
          m.roughnessMap = wantRoughMap;
          m.roughness = wantRough;
          m.envMapIntensity = wantEnv;
          m.needsUpdate = true;
        }
      });
    });
    scene.environment = gfxQuality === "low" ? null : (envTex || null);
    syncShadowSettings();
    updateAdaptiveQuality(true);
    syncGfxButtons();
    if (announce) {
      showToast(gfxQuality === "low" ? "그래픽 프리셋: Clean (가벼움 · DPR 1.5)" : "그래픽 프리셋: Shader (픽셀 정렬 PBR)");
    }
  }
  syncGfxButtons();

  btnHudTime.addEventListener("click", () => { btnHudTime.blur(); advanceTimePhase(); });
  btnToggleTime.addEventListener("click", () => { btnToggleTime.blur(); advanceTimePhase(); });
  if (btnHudGfx) btnHudGfx.addEventListener("click", () => { btnHudGfx.blur(); applyLocalGraphicsQuality(gfxQuality === "low" ? "high" : "low", true); });
  if (btnToggleGfx) btnToggleGfx.addEventListener("click", () => { btnToggleGfx.blur(); applyLocalGraphicsQuality(gfxQuality === "low" ? "high" : "low", true); });
  function confirmWorldReset() {
    const typed = window.prompt(
      `모든 블록·가구·방 배정이 지워집니다.\n계속하려면 월드 ID(${currentWorldId}) 또는 "초기화"를 입력하세요.`
    );
    if (typed === null) return false;
    const answer = typed.normalize("NFC").trim().toLowerCase();
    if (answer === currentWorldId || answer === "초기화") return true;
    showToast("입력한 내용이 달라 초기화하지 않았습니다.");
    return false;
  }

  // Resolves to false when the reset did not go through, so the caller keeps the local world as it is.
  // Without a multiplayer server there is nothing to ask, and only the local copy is wiped.
  async function requestWorldReset() {
    const res = await postAction({ action: "reset", name: authState.name, ghLogin: authState.ghLogin });
    if (res ? res.ok : !USE_WS_MULTIPLAYER) return true;
    const errJson = res ? await res.json().catch(() => null) : null;
    showToast((errJson && errJson.error) || "월드를 초기화하지 못했습니다.");
    return false;
  }

  btnResetWorld.addEventListener("click", async () => {
    if (!authState.isHuiyeol) {
      showToast("초기화 권한이 없습니다.");
      return;
    }
    if (!confirmWorldReset() || !(await requestWorldReset())) return;
    try {
      localStorage.removeItem(`${STORAGE_KEY}_${currentWorldId}`);
      localStorage.removeItem(`${PROPS_STORAGE_KEY}_${currentWorldId}`);
    } catch (_) {}
    editUndoStack.length = 0;
    if (sittingSeat) sittingSeat = null;
    if (grabbedProp) cancelGrabbedProp();
    placedProps.forEach((p) => {
      if (p.light) {
        const li = propLights.indexOf(p.light);
        if (li >= 0) propLights.splice(li, 1);
      }
      scene.remove(p.group);
      disposePropGroup(p.group);
    });
    placedProps = [];
    clearDiffEntries();
    guestPlacedBlocks.clear();
    ROOMS_META.forEach((r) => {
      roomAssignments[r.id] = { owner: "", ownerKey: "" };
    });
    player.x = 0.0;
    player.y = 3.0;
    player.z = isPersonalWorld() ? 7.0 : 16.5;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.yaw = 0.0;
    player.pitch = -0.04;
    rebuildAllLoadedChunks();
    refreshRoomSigns();
    updateRoomHud();
    applyTimeOfDay();
    sendMove(true);
    showToast("초기 월드로 복원되었습니다.");
  });

  function syncViewportSize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    updateAdaptiveQuality(true);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  window.addEventListener("resize", syncViewportSize);
  window.addEventListener("orientationchange", () => {
    setTimeout(syncViewportSize, 120);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncViewportSize);
  }

  window.addEventListener("beforeunload", () => {
    try {
      if (USE_WS_MULTIPLAYER) {
        if (mpWs && mpWs.readyState === WebSocket.OPEN) {
          mpWs.send(JSON.stringify({ cid: clientId, action: "leave" }));
          mpWs.close();
        }
      } else if (navigator.sendBeacon) {
        navigator.sendBeacon(
          "/api/action",
          new Blob([JSON.stringify({ cid: clientId, action: "leave" })], { type: "application/json" })
        );
      }
    } catch (_) {}
  });

  // Main Simulation & Render Loop
  let lastTs = performance.now();
  let bobClock = 0;
  let lastTargetRaycastTs = 0;
  let lastTabUiTs = 0;
  let lastHudCoordsText = "";

  let _stepFrameErrLogged = false;
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    showToast("WebGL 그래픽 컨텍스트가 일시 중단되었습니다. 복구 중...");
  }, false);
  canvas.addEventListener("webglcontextrestored", () => {
    updateAdaptiveQuality(true);
    showToast("WebGL 그래픽이 복구되었습니다!");
  }, false);

  function stepFrame(ts) {
    requestAnimationFrame(stepFrame);
    try {
      stepFrameInner(ts);
    } catch (err) {
      if (!_stepFrameErrLogged) {
        _stepFrameErrLogged = true;
        console.error("[YHIH stepFrame error]", err);
      }
    }
  }

  // Frame statistics overlay, created only for ?perf=1
  const PERF_SAMPLE_FRAMES = 120;
  const PERF_REFRESH_MS = 500;
  function createPerfHud() {
    const samples = new Float32Array(PERF_SAMPLE_FRAMES);
    const sorted = new Float32Array(PERF_SAMPLE_FRAMES);
    let cursor = 0;
    let filled = 0;
    let lastRefreshTs = 0;
    const el = document.createElement("div");
    el.id = "perf-hud";
    el.setAttribute("aria-hidden", "true");
    (gameShell || document.body).appendChild(el);

    return {
      sample(frameMs) {
        // A gap over 1s means the tab was hidden, not that a frame was slow
        if (!(frameMs > 0) || frameMs > 1000) return;
        samples[cursor] = frameMs;
        cursor = (cursor + 1) % PERF_SAMPLE_FRAMES;
        filled = Math.min(PERF_SAMPLE_FRAMES, filled + 1);
      },
      // Call after renderer.render() so renderer.info holds the current frame
      refresh(ts) {
        if (filled === 0 || ts - lastRefreshTs < PERF_REFRESH_MS) return;
        lastRefreshTs = ts;
        sorted.set(samples);
        const view = sorted.subarray(0, filled).sort();
        let total = 0;
        for (let i = 0; i < filled; i++) total += view[i];
        const fps = (1000 * filled) / total;
        const p95 = view[Math.ceil(filled * 0.95) - 1];
        el.textContent =
          `FPS ${fps.toFixed(1)}\n` +
          `P95 ${p95.toFixed(1)} ms\n` +
          `CALLS ${renderer.info.render.calls}\n` +
          `TRIS ${renderer.info.render.triangles}\n` +
          `CHUNKS ${loadedChunks.size}\n` +
          `FX ${fxSystem.getActiveCount()}`;
      }
    };
  }
  const perfHud = new URLSearchParams(window.location.search).get("perf") === "1" ? createPerfHud() : null;

  function stepFrameInner(ts) {
    if (perfHud) perfHud.sample(ts - lastTs);
    const dt = Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000));
    lastTs = ts;

    // Scroll lightweight sky cloud texture and drive 10-min Day/Sunset/Night/Dawn celestial arc
    cloudTex.offset.x = (cloudTex.offset.x + dt * 0.0045) % 1;
    cloudTex.offset.y = (cloudTex.offset.y + dt * 0.0012) % 1;
    skyCloudMesh.position.set(player.x, 58, player.z);
    nightStars.position.set(player.x, 0, player.z);
    updateDayNightCycle(false);

    updateElevatorDoors(dt);
    updateRoomDoors(dt);
    updateServerRackLeds(ts);
    if (ts - lastPropCullTs >= PROP_CULL_INTERVAL_MS) {
      lastPropCullTs = ts;
      cullDistantProps();
    }

    if (isPlaying && !elevatorBusy) {
      const jumpPressed = keys.has("Space") || touchJumpHeld;
      if (!sittingSeat) standUpRequested = false;
      if (sittingSeat) {
        if (jumpPressed || standUpRequested) {
          standUpRequested = false;
          toggleSit();
        } else {
          applyLocalCameraAndAvatar(0, dt, false, false);
          camera.updateMatrixWorld();
          if (ts - lastTargetRaycastTs >= 48) {
            lastTargetRaycastTs = ts;
            updateTargetBlock();
            updatePropTargeting();
          }
          updateRoomHud();
          updateElevatorUI();
          sendMove(false);
        }
      } else {
      let fwd = touchMoveY;
      let strafe = touchMoveX;
      if (keys.has("KeyW") || keys.has("ArrowUp")) fwd += 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) fwd -= 1;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) strafe -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) strafe += 1;

      const flyingActive = isFlying && canFly();
      const sprint = flyingActive
        ? fwd > 0 && (doubleTapSprinting || touchSprint)
        : (fwd > 0 && (doubleTapSprinting || touchSprint)) || keys.has("ShiftLeft") || keys.has("ShiftRight");
      const moveMult = flyingActive ? 1 : (typeof getMoveSpeedMult === "function" ? getMoveSpeedMult() : 1);
      const baseSpd = (flyingActive ? (sprint ? 11.5 : 8.4) : sprint ? 7.4 : 4.8) * moveMult;
      const actVeh = vehicleState.activeVehicle || "";
      let targetFov = sprint && fwd > 0 ? 78 : 72;
      if (fwd > 0 && actVeh === "rocket_chair") targetFov = 86;
      else if (fwd > 0 && actVeh === "scooter") targetFov = 81;
      else if (fwd > 0 && actVeh === "kart") targetFov = 80;
      else if (fwd > 0 && actVeh === "bike") targetFov = 77;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12);
        camera.updateProjectionMatrix();
      }

      let moveX = 0;
      let moveZ = 0;
      if (fwd !== 0 || strafe !== 0) {
        const len = Math.hypot(fwd, strafe);
        const nf = len > 1 ? fwd / len : fwd;
        const ns = len > 1 ? strafe / len : strafe;
        const sinY = Math.sin(player.yaw);
        const cosY = Math.cos(player.yaw);
        moveX = (-sinY * nf + cosY * ns) * baseSpd;
        moveZ = (-cosY * nf - sinY * ns) * baseSpd;
      }

      player.vx = moveX;
      player.vz = moveZ;

      if (flyingActive) {
        let flyY = 0;
        if (jumpPressed) flyY += 6.8;
        if (keys.has("ShiftLeft") || keys.has("ShiftRight") || touchFlyDownHeld) flyY -= 6.8;
        // Ease toward the target climb rate so starting and stopping a climb does not jolt the camera.
        player.vy += (flyY - player.vy) * Math.min(1, dt * 10);
        if (Math.abs(player.vy) < 0.02 && flyY === 0) player.vy = 0;
        fallPeakY = player.y;
      } else {
        if (jumpPressed && player.onGround) {
          const jumpMult = typeof getJumpBoostMult === "function" ? getJumpBoostMult() : 1;
          player.vy = 7.4 * jumpMult;
          player.onGround = false;
        }
        player.vy = Math.max(-24, player.vy - 20.5 * dt);
      }

      // Axis-separated AABB resolution with automatic Stair block step-up!
      const nextX = Math.max(WORLD_MIN_X + 0.5, Math.min(WORLD_MAX_X - 0.5, player.x + player.vx * dt));
      if (!collidesAt(nextX, player.y, player.z)) {
        player.x = nextX;
      } else if (player.onGround && canStepUpOntoStair(nextX, player.y, player.z)) {
        player.x = nextX;
        player.y = Math.floor(player.y + 0.05) + 1;
      }

      const nextZ = Math.max(WORLD_MIN_Z + 0.5, Math.min(WORLD_MAX_Z - 0.5, player.z + player.vz * dt));
      if (!collidesAt(player.x, player.y, nextZ)) {
        player.z = nextZ;
      } else if (player.onGround && canStepUpOntoStair(player.x, player.y, nextZ)) {
        player.z = nextZ;
        player.y = Math.floor(player.y + 0.05) + 1;
      }

      const nextY = player.y + player.vy * dt;
      if (!collidesAt(player.x, nextY, player.z)) {
        const wasOnGround = player.onGround;
        player.y = Math.min(WORLD_MAX_Y + 4, nextY);
        player.onGround = false;
        if (isFlying || sittingSeat) {
          fallPeakY = player.y;
        } else if (wasOnGround) {
          fallPeakY = player.y;
        } else {
          fallPeakY = Math.max(fallPeakY, player.y);
        }
      } else {
        if (player.vy < 0) {
          player.onGround = true;
          player.y = getLandingSurfaceY(player.x, nextY, player.z);
          if (isFlying) {
            isFlying = false;
            refreshGameModeUI();
          }
          fallPeakY = player.y;
        } else if (player.vy > 0) {
          player.y = Math.floor(nextY + player.height - 0.0005) - player.height - 0.0005;
        }
        player.vy = 0;
      }

      if (player.y < WORLD_MIN_Y - 10) {
        player.x = 0.0;
        player.y = 3.0;
        player.z = 16.5;
        player.vy = 0;
        isFlying = false;
        refreshGameModeUI();
      }

      const moving = (moveX !== 0 || moveZ !== 0) && player.onGround;
      if (moving) bobClock += dt * (sprint ? 12 : 9);
      const bobY = moving ? Math.sin(bobClock) * 0.032 : 0;
      heldMesh.position.y = -0.34 + (moving ? Math.abs(Math.cos(bobClock)) * 0.025 : 0);

      applyLocalCameraAndAvatar(bobY, dt, moving, sprint);

      updateVisibleChunks(false);
      updatePooledLanternLights(false);
      if (grabbedProp || ts - lastTargetRaycastTs >= 48) {
        lastTargetRaycastTs = ts;
        updateTargetBlock();
        updatePropTargeting();
      }
      updateHoldDelete(ts);
      updateRoomHud();
      updateElevatorUI();
      sendMove(false);
      }
    } else {
      applyLocalCameraAndAvatar(0, dt, false, false);
    }

    fxSystem.update(dt);
    updateSmokingAnimation(dt);
    updatePlayerHealth(dt);
    updateCombatProjectiles(dt);

    // Interpolate remote 3D players (legs, arms, sitting, smoking wisps/puffs, speech bubbles)
    const nowMs = performance.now();
    remotePlayers.forEach((entry, cid) => {
      if (entry.lastSeenAt && nowMs - entry.lastSeenAt > 35000) {
        removeRemoteAvatar(cid);
        return;
      }
      const prevX = entry.grp.position.x;
      const prevZ = entry.grp.position.z;
      entry.grp.position.lerp(entry.targetPos, Math.min(1, dt * 14));
      entry.bodyPivot.rotation.y = entry.targetYaw;
      const moveDist = Math.hypot(entry.grp.position.x - prevX, entry.grp.position.z - prevZ);
      const isSitting = Boolean(entry.data && entry.data.sitting);
      const isSmoking = Boolean(entry.data && entry.data.smoking);
      const isRemoteFlying = Boolean(entry.data && entry.data.flying);
      const rVeh = entry.vehicleId || "";

      if (rVeh === "rocket_chair") {
        entry.bodyPivot.position.y = 0.22;
        entry.legL.rotation.x += (-1.25 - entry.legL.rotation.x) * Math.min(1, dt * 14);
        entry.legR.rotation.x += (-1.25 - entry.legR.rotation.x) * Math.min(1, dt * 14);
        entry.armL.rotation.x += (-0.55 - entry.armL.rotation.x) * Math.min(1, dt * 14);
        if (!isSmoking) entry.armR.rotation.x += (-0.55 - entry.armR.rotation.x) * Math.min(1, dt * 14);
        if (moveDist > 0.002) {
          entry.vehFlameAccum = (entry.vehFlameAccum || 0) + dt;
          if (entry.vehFlameAccum >= 0.07) {
            entry.vehFlameAccum = 0;
            if (isRemoteSmokeNear(entry.grp.position)) {
              const bx = entry.grp.position.x + Math.sin(entry.targetYaw) * 0.72;
              const bz = entry.grp.position.z + Math.cos(entry.targetYaw) * 0.72;
              spawnSmokePuff(new THREE.Vector3(bx, entry.grp.position.y + 0.65, bz), 0, 0.38, 0, 0.24, 0.45, 0.55);
            }
          }
        }
      } else if (rVeh === "kart") {
        entry.bodyPivot.position.y = 0.10;
        entry.legL.rotation.x += (-1.25 - entry.legL.rotation.x) * Math.min(1, dt * 14);
        entry.legR.rotation.x += (-1.25 - entry.legR.rotation.x) * Math.min(1, dt * 14);
        entry.armL.rotation.x += (-0.55 - entry.armL.rotation.x) * Math.min(1, dt * 14);
        if (!isSmoking) entry.armR.rotation.x += (-0.55 - entry.armR.rotation.x) * Math.min(1, dt * 14);
      } else if (rVeh === "scooter") {
        entry.bodyPivot.position.y = 0.14;
        entry.legL.rotation.x *= 0.85;
        entry.legR.rotation.x *= 0.85;
        entry.armL.rotation.x += (-0.85 - entry.armL.rotation.x) * Math.min(1, dt * 14);
        if (!isSmoking) entry.armR.rotation.x += (-0.85 - entry.armR.rotation.x) * Math.min(1, dt * 14);
      } else if (rVeh === "bike") {
        entry.bodyPivot.position.y = 0.24;
        entry.armL.rotation.x += (-0.75 - entry.armL.rotation.x) * Math.min(1, dt * 14);
        if (!isSmoking) entry.armR.rotation.x += (-0.75 - entry.armR.rotation.x) * Math.min(1, dt * 14);
        if (moveDist > 0.003) {
          entry.walkPhase += dt * 14;
          const sw = Math.sin(entry.walkPhase) * 0.45;
          entry.legL.rotation.x = -0.85 + sw;
          entry.legR.rotation.x = -0.85 - sw;
        } else {
          entry.legL.rotation.x += (-0.85 - entry.legL.rotation.x) * Math.min(1, dt * 14);
          entry.legR.rotation.x += (-0.85 - entry.legR.rotation.x) * Math.min(1, dt * 14);
        }
      } else if (isSitting) {
        entry.bodyPivot.position.y = 0;
        entry.legL.rotation.x += (-1.25 - entry.legL.rotation.x) * Math.min(1, dt * 14);
        entry.legR.rotation.x += (-1.25 - entry.legR.rotation.x) * Math.min(1, dt * 14);
        entry.armL.rotation.x *= 0.85;
        if (!isSmoking) entry.armR.rotation.x *= 0.85;
      } else if (isRemoteFlying) {
        entry.bodyPivot.position.y = 0.08 + Math.sin(nowMs * 0.005 + (entry.walkPhase || 0)) * 0.06;
        entry.legL.rotation.x += (0.22 - entry.legL.rotation.x) * Math.min(1, dt * 10);
        entry.legR.rotation.x += (-0.12 - entry.legR.rotation.x) * Math.min(1, dt * 10);
        entry.armL.rotation.x += (-0.28 - entry.armL.rotation.x) * Math.min(1, dt * 10);
        if (!isSmoking) entry.armR.rotation.x += (-0.28 - entry.armR.rotation.x) * Math.min(1, dt * 10);
      } else if (moveDist > 0.003) {
        entry.bodyPivot.position.y = 0;
        entry.walkPhase += dt * 12;
        const sw = Math.sin(entry.walkPhase) * 0.6;
        entry.legL.rotation.x = sw;
        entry.legR.rotation.x = -sw;
        entry.armL.rotation.x = -sw * 0.7;
        if (!isSmoking) entry.armR.rotation.x = sw * 0.7;
      } else {
        entry.bodyPivot.position.y = 0;
        entry.legL.rotation.x *= 0.85;
        entry.legR.rotation.x *= 0.85;
        entry.armL.rotation.x *= 0.85;
        if (!isSmoking) entry.armR.rotation.x *= 0.85;
      }

      const rVitaTier = Number(entry.data && entry.data.vitaTier) || 0;
      if (entry.hitTimer > 0) {
        entry.hitTimer = Math.max(0, entry.hitTimer - dt);
        const ratio = entry.hitTimer / 0.36;
        entry.bodyPivot.rotation.x = 0.24 * ratio;
        if (entry.hitFlashMats) {
          for (let i = 0; i < entry.hitFlashMats.length; i++) {
            const m = entry.hitFlashMats[i];
            if (m && m.emissive) {
              m.emissive.setHex(ratio > 0.01 ? 0xef4444 : 0x000000);
              m.emissiveIntensity = ratio > 0.01 ? 0.85 * ratio : 0;
            }
          }
        }
      } else {
        if (entry.bodyPivot.rotation.x !== 0) {
          entry.bodyPivot.rotation.x = 0;
        }
        if (rVitaTier >= 3 && entry.hitFlashMats) {
          const hue = ((nowMs * 0.00045) % 1 + 1) % 1;
          for (let i = 0; i < entry.hitFlashMats.length; i++) {
            const m = entry.hitFlashMats[i];
            if (m && m.emissive) {
              m.emissive.setHSL(hue, 0.9, 0.5);
              m.emissiveIntensity = 0.55;
            }
          }
          entry._rainbowOn = true;
        } else if (entry._rainbowOn && entry.hitFlashMats) {
          for (let i = 0; i < entry.hitFlashMats.length; i++) {
            const m = entry.hitFlashMats[i];
            if (m && m.emissive) {
              m.emissive.setHex(0x000000);
              m.emissiveIntensity = 0;
            }
          }
          entry._rainbowOn = false;
        }
      }

      if (entry.punchTimer > 0) {
        entry.punchTimer = Math.max(0, entry.punchTimer - dt);
        if (!isSmoking) {
          entry.armR.rotation.x = 1.55 * Math.sin((entry.punchTimer / 0.28) * Math.PI);
        }
      }

      if (entry.cigGroup) {
        entry.cigGroup.visible = isSmoking;
      }
      if (isSmoking) {
        const smokeNear = isRemoteSmokeNear(entry.grp.position);
        entry.smokeWispAccum += dt;
        if (entry.smokeWispAccum >= 0.28 && entry.cigEmberTip) {
          entry.smokeWispAccum = 0;
          if (smokeNear) {
            entry.cigEmberTip.getWorldPosition(tempRemoteEmberPos);
            spawnSmokePuff(
              tempRemoteEmberPos,
              (Math.random() - 0.5) * 0.08,
              0.34 + Math.random() * 0.14,
              (Math.random() - 0.5) * 0.08,
              0.09,
              1.5,
              0.32
            );
          }
        }

        let raiseAmt = 0;
        let flare = 0;
        if (entry.smokePuffPhase >= 0) {
          entry.smokePuffPhase += dt;
          const t = entry.smokePuffPhase;
          if (t < 0.55) {
            raiseAmt = Math.sin((t / 0.55) * Math.PI * 0.5);
          } else if (t < 1.10) {
            raiseAmt = 1;
            flare = Math.sin(((t - 0.55) / 0.55) * Math.PI);
          } else if (t < 1.60) {
            raiseAmt = 1 - Math.sin(((t - 1.10) / 0.50) * Math.PI * 0.5);
          } else {
            raiseAmt = 0;
          }

          if (t >= 1.45 && t <= 2.20) {
            const expected = Math.floor(((t - 1.45) / 0.75) * 8);
            while (entry.smokeExhaledCount < expected && entry.smokeExhaledCount < 8) {
              entry.smokeExhaledCount++;
              if (!smokeNear) continue;
              const fx = -Math.sin(entry.targetYaw);
              const fz = -Math.cos(entry.targetYaw);
              tempRemoteEmberPos.set(
                entry.grp.position.x + fx * 0.28,
                entry.grp.position.y + 1.56,
                entry.grp.position.z + fz * 0.28
              );
              spawnSmokePuff(
                tempRemoteEmberPos,
                fx * (0.65 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.12,
                0.32 + Math.random() * 0.16,
                fz * (0.65 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.12,
                0.15 + Math.random() * 0.05,
                2.25,
                0.48
              );
            }
          }
          if (t >= 2.25) {
            entry.smokePuffPhase = -1;
            entry.smokeExhaledCount = 0;
          }
        }
        entry.armR.rotation.x = 0.62 + (1.65 - 0.62) * raiseAmt;
        entry.armR.rotation.z = -0.34 * raiseAmt;
        if (entry.cigEmberMat) {
          entry.cigEmberMat.emissiveIntensity = 0.75 + flare * 2.1;
        }
      } else {
        entry.smokePuffPhase = -1;
        entry.smokeExhaledCount = 0;
        entry.armR.rotation.z *= 0.85;
      }

      if (entry.speechSprite && nowMs >= entry.speechExpiresAt) {
        entry.grp.remove(entry.speechSprite);
        if (entry.speechSprite.material) {
          if (entry.speechSprite.material.map) entry.speechSprite.material.map.dispose();
          entry.speechSprite.material.dispose();
        }
        entry.speechSprite = null;
      }
    });

    if (hudCoords) {
      const nextCoords = `XYZ ${Math.floor(player.x)}, ${Math.floor(player.y)}, ${Math.floor(player.z)}`;
      if (nextCoords !== lastHudCoordsText) {
        lastHudCoordsText = nextCoords;
        hudCoords.textContent = nextCoords;
      }
    }
    if (tabOverlayOpen && ts - lastTabUiTs >= 120) {
      lastTabUiTs = ts;
      renderMinimap();
      renderTabPlayerList();
    }

    if (typeof updateEconomyFrame === "function") updateEconomyFrame(dt);
    renderer.render(scene, camera);
    if (perfHud) perfHud.refresh(ts);
  }

  // === Vehicles, VitaPower buff & version gate ===
  const hudBuffEl = document.getElementById("hud-buff");
  const btnHudVehicle = document.getElementById("btn-hud-vehicle");
  const versionGateOverlay = document.getElementById("version-gate-overlay");
  const btnVersionReload = document.getElementById("btn-version-reload");
  const patchNotesModal = document.getElementById("patch-notes-modal");
  const btnPatchClose = document.getElementById("btn-patch-close");
  const btnPatchOk = document.getElementById("btn-patch-ok");

  const VEHICLES = [
    { id: "kart", name: "레이싱 카트", price: 0, speedMult: 2.2, desc: "DI Lab 카트 · 캠퍼스 자유 질주" },
    { id: "bike", name: "자전거", price: 0, speedMult: 1.5, desc: "걷기보다 1.5배 빠른 입문용 탈것" },
    { id: "scooter", name: "전동 킥보드", price: 0, speedMult: 2.0, desc: "2배 속도 · 캠퍼스 고속 이동" },
    { id: "rocket_chair", name: "로켓 연구실 바퀴 의자", price: 0, speedMult: 3.0, desc: "뒤에 로켓엔진 장착 · 3배 초고속 + 불꽃" }
  ];
  if (window.YHIHRegistry && typeof window.YHIHRegistry.registerVehicle === "function") {
    VEHICLES.forEach((v) => window.YHIHRegistry.registerVehicle(v));
  }
  const VEHICLE_IDS = new Set(VEHICLES.map((v) => v.id));

  // Vehicles are free in creative mode; only the currently ridden one is remembered locally.
  const vehicleState = { activeVehicle: "" };
  function loadVehicleState() {
    try {
      const raw = localStorage.getItem(VEHICLE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      const id = parsed && typeof parsed.activeVehicle === "string" ? parsed.activeVehicle : "";
      vehicleState.activeVehicle = VEHICLE_IDS.has(id) ? id : "";
    } catch (_) {
      vehicleState.activeVehicle = "";
    }
  }
  function saveVehicleState() {
    try {
      localStorage.setItem(VEHICLE_STORAGE_KEY, JSON.stringify({ activeVehicle: vehicleState.activeVehicle || "" }));
    } catch (_) {}
  }

  let vitaBuff = { tier: 0, expiresAt: 0 }; // tier: 1=500, 2=1000, 3=max
  let clientOutdated = false;
  let versionCheckIntervalId = null;
  let heartbeatIntervalId = null;
  let idleCheckIntervalId = null;
  let mpEventSource = null;

  function updateEconomyHud() {
    if (btnHudVehicle) {
      btnHudVehicle.classList.remove("hidden");
      const activeObj = VEHICLES.find((v) => v.id === vehicleState.activeVehicle);
      btnHudVehicle.textContent = activeObj ? `${activeObj.name} (B)` : "탈것 (B)";
      btnHudVehicle.classList.toggle("active", Boolean(activeObj));
    }
  }

  function activateVitaBuff(tier, label, durationMs) {
    const now = performance.now();
    const dur = durationMs || 60000;
    const isActive = vitaBuff.tier > 0 && now < vitaBuff.expiresAt;
    if (isActive && tier < vitaBuff.tier) {
      playVoxelSfx("chime");
      showToast("더 강력한 비타파워 효과가 유지 중입니다!");
      return;
    }
    if (!isActive || tier > vitaBuff.tier) {
      vitaBuff.tier = tier;
      vitaBuff.expiresAt = Math.max(isActive ? vitaBuff.expiresAt : 0, now + dur);
    } else {
      vitaBuff.expiresAt = Math.max(vitaBuff.expiresAt, now + dur);
    }
    playVoxelSfx("chime");
    showToast(label);
    if (multiplayerConnected) sendMove(true);
  }

  function getMoveSpeedMult() {
    let mult = 1.0;
    if (vehicleState.activeVehicle) {
      const vObj = VEHICLES.find((v) => v.id === vehicleState.activeVehicle);
      if (vObj && vObj.speedMult) mult *= vObj.speedMult;
    }
    const now = performance.now();
    if (vitaBuff.tier >= 2 && now < vitaBuff.expiresAt) {
      mult *= vitaBuff.tier >= 3 ? 1.5 : 1.3;
    }
    return mult;
  }

  function getJumpBoostMult() {
    const now = performance.now();
    if (vitaBuff.tier >= 3 && now < vitaBuff.expiresAt) {
      return 1.22;
    }
    return 1.0;
  }

  // Toggle Vehicle (B key or HUD button): cycles through all vehicles, then back to walking.
  function cycleVehicle() {
    const allIds = VEHICLES.map((v) => v.id);
    if (!vehicleState.activeVehicle) {
      vehicleState.activeVehicle = allIds[0];
    } else {
      const idx = allIds.indexOf(vehicleState.activeVehicle);
      vehicleState.activeVehicle = idx < 0 || idx >= allIds.length - 1 ? "" : allIds[idx + 1];
    }
    saveVehicleState();
    updateEconomyHud();
    sendMove(true);
    const activeObj = VEHICLES.find((v) => v.id === vehicleState.activeVehicle);
    if (activeObj) {
      const pos = allIds.indexOf(activeObj.id) + 1;
      showToast(`${activeObj.name} 탑승! (${pos}/${allIds.length})`);
    } else {
      showToast("탈것에서 내렸습니다.");
    }
  }
  if (btnHudVehicle) {
    btnHudVehicle.addEventListener("click", (e) => {
      e.stopPropagation();
      cycleVehicle();
    });
  }

  // === 3D Interdimensional Portal Gate + Personal Worlds Directory ===
  const portalModal = document.getElementById("portal-modal");
  const portalCurrentLabel = document.getElementById("portal-current-label");
  const btnHudPortal = document.getElementById("btn-hud-portal");
  const btnPortalClose = document.getElementById("btn-portal-close");
  const btnPortalMyHome = document.getElementById("btn-portal-my-home");
  const btnPortalMain = document.getElementById("btn-portal-main");
  const portalOwnerControls = document.getElementById("portal-owner-controls");
  const btnPortalToggleVisitors = document.getElementById("btn-portal-toggle-visitors");
  const btnPortalResetMine = document.getElementById("btn-portal-reset-mine");
  const portalWorldListEl = document.getElementById("portal-world-list");

  const MAIN_PORTAL_POS = { x: 8.5, y: 3.0, z: 17.5 };
  const HOME_PORTAL_POS = { x: 0.0, y: 3.0, z: 11.5 };
  function getActivePortalPos() {
    return isPersonalWorld() ? HOME_PORTAL_POS : MAIN_PORTAL_POS;
  }

  let portalGateGroup = null;
  let portalEnergyMat = null;
  let portalLabelSprite = null;
  let portalWalkCooldownUntil = 0;

  function buildPortalGateMesh() {
    const grp = new THREE.Group();
    const frameMat = _pbrCore && _pbrCore.createPbrMaterial
      ? _pbrCore.createPbrMaterial("dark_steel", { color: 0x1e293b, unique: true })
      : new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.8 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x14b8a6,
      emissiveIntensity: 0.9,
      roughness: 0.2
    });
    const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.6, 0.55), frameMat);
    leftP.position.set(-1.35, 1.8, 0);
    const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.6, 0.55), frameMat);
    rightP.position.set(1.35, 1.8, 0);
    const topB = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.45, 0.62), frameMat);
    topB.position.set(0, 3.65, 0);
    const baseB = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.16, 0.85), trimMat);
    baseB.position.set(0, 0.08, 0);

    const energyCv = document.createElement("canvas");
    energyCv.width = 128;
    energyCv.height = 128;
    const ectx = energyCv.getContext("2d");
    const eg = ectx.createRadialGradient(64, 64, 8, 64, 64, 64);
    eg.addColorStop(0.0, "rgba(224, 242, 254, 0.95)");
    eg.addColorStop(0.35, "rgba(45, 212, 191, 0.78)");
    eg.addColorStop(0.75, "rgba(79, 70, 229, 0.52)");
    eg.addColorStop(1.0, "rgba(15, 23, 42, 0.12)");
    ectx.fillStyle = eg;
    ectx.fillRect(0, 0, 128, 128);
    const energyTex = new THREE.CanvasTexture(energyCv);
    if (THREE.sRGBEncoding) energyTex.encoding = THREE.sRGBEncoding;
    portalEnergyMat = new THREE.MeshBasicMaterial({
      map: energyTex,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const energySheet = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.25), portalEnergyMat);
    energySheet.position.set(0, 1.82, 0);
    grp.add(leftP, rightP, topB, baseB, energySheet);

    if (_pbrCore && _pbrCore.makeBillboardSprite) {
      portalLabelSprite = _pbrCore.makeBillboardSprite("🌀 개인 월드 포탈 (F)", {
        border: "#2dd4bf",
        worldHeight: 0.44,
        alwaysOnTop: false
      });
      portalLabelSprite.position.set(0, 4.35, 0);
      grp.add(portalLabelSprite);
    }

    portalGateGroup = grp;
    scene.add(grp);
    syncPortalGatePosition();
  }

  function syncPortalGatePosition() {
    if (!portalGateGroup) return;
    const pos = getActivePortalPos();
    portalGateGroup.position.set(pos.x, pos.y, pos.z);
    if (portalLabelSprite && portalLabelSprite.userData && portalLabelSprite.userData.setLabel) {
      portalLabelSprite.userData.setLabel(
        isPersonalWorld() ? "🌀 311 메인 · 다른 월드 포탈 (F)" : "🌀 개인 월드 포탈 (F)"
      );
    }
  }
  buildPortalGateMesh();

  function getMyPersonalWorldId() {
    if (!authState.isGuest && authState.ghLogin) {
      const slug = normKey(authState.ghLogin).replace(/[^a-z0-9_-]/g, "").slice(0, 32);
      if (slug) return `home-${slug}`;
    }
    if (authState.guestOwnerKey) {
      const slug = normKey(authState.guestOwnerKey).replace(/[^a-z0-9_-]/g, "").slice(0, 32);
      if (slug) return `home-${slug}`;
    }
    let guestSlug = "";
    try {
      guestSlug = localStorage.getItem("yhih_guest_home_slug_v1") || "";
      if (!guestSlug) {
        guestSlug = `g${Math.random().toString(36).slice(2, 8)}`;
        localStorage.setItem("yhih_guest_home_slug_v1", guestSlug);
      }
    } catch (_) {
      guestSlug = `g${clientId.slice(-6).toLowerCase()}`;
    }
    return `home-${guestSlug}`;
  }

  function isPortalModalOpen() {
    return Boolean(portalModal && !portalModal.classList.contains("hidden"));
  }

  function closePortalModal(relock) {
    if (portalModal) portalModal.classList.add("hidden");
    if (relock) relockPointerIfPlaying();
  }

  function syncPortalModalUI() {
    if (portalCurrentLabel) {
      portalCurrentLabel.textContent = isPersonalWorld()
        ? `🌀 월드 포탈 · 현재: ${currentWorldMeta.ownerName || currentWorldId.slice(5)}의 개인 월드 (64×64)`
        : "🌀 월드 포탈 · 현재: 311 메인 월드 (128×128)";
    }
    if (btnPortalMain) btnPortalMain.classList.toggle("hidden", !isPersonalWorld());
    if (portalOwnerControls) {
      const showOwner = isPersonalWorld() && isMyPersonalWorld();
      portalOwnerControls.classList.toggle("hidden", !showOwner);
      portalOwnerControls.style.display = showOwner ? "flex" : "none";
      if (btnPortalToggleVisitors) {
        const access = normalizeVisitorAccess(currentWorldMeta.visitorAccess, currentWorldMeta.allowVisitors);
        const next = VISITOR_ACCESS_LEVELS[(VISITOR_ACCESS_LEVELS.indexOf(access) + 1) % VISITOR_ACCESS_LEVELS.length];
        btnPortalToggleVisitors.textContent = `방문자: ${VISITOR_ACCESS_LABELS[access]} (클릭 → ${VISITOR_ACCESS_LABELS[next]})`;
      }
    }
  }

  async function registerMyPersonalWorld(wid, visitorAccessOpt) {
    if (!MP_WORKER_ORIGIN || !wid || wid === "main" || !wsAuthTicket) return;
    const ownerName = !authState.isGuest ? authState.name : (authState.isGoogleVisitor ? authState.name : `게스트(${wid.slice(-5)})`);
    const ownerKey = !authState.isGuest
      ? normKey(authState.ghLogin || authState.name)
      : (authState.guestOwnerKey || wid.replace(/^home-/, ""));
    const payload = {
      worldId: wid,
      ownerKey,
      ownerName,
      title: `${ownerName}의 개인 월드`
    };
    // Both fields go out so an older registry that only knows allowVisitors stays in step.
    if (visitorAccessOpt !== undefined) {
      payload.visitorAccess = normalizeVisitorAccess(visitorAccessOpt, false);
      payload.allowVisitors = payload.visitorAccess !== "view";
    }
    try {
      await fetch(`${MP_WORKER_ORIGIN}/api/worlds`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-YHIH-Ticket": wsAuthTicket
        },
        body: JSON.stringify(payload)
      });
    } catch (_) {}
  }

  async function loadPortalWorldDirectory() {
    if (!portalWorldListEl) return;
    portalWorldListEl.innerHTML = `<div class="work-desc" style="padding:10px;">개인 월드 목록을 불러오는 중...</div>`;
    let worlds = [];
    if (!OFFLINE_DEV_PREVIEW && MP_WORKER_ORIGIN) try {
      const res = await fetch(`${MP_WORKER_ORIGIN}/api/worlds`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json && Array.isArray(json.worlds)) worlds = json.worlds;
      }
    } catch (_) {}

    if (worlds.length === 0) {
      portalWorldListEl.innerHTML = `<div class="work-desc" style="padding:10px;">아직 등록된 다른 개인 월드가 없습니다. 상단의 <strong>🏠 내 개인 월드 가기</strong>를 눌러 첫 번째 개인 월드를 열어보세요!</div>`;
      return;
    }

    portalWorldListEl.innerHTML = "";
    worlds.forEach((w) => {
      const row = document.createElement("div");
      row.className = "shop-card-item";
      row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.72);border:1px solid rgba(148,163,184,0.22);margin-bottom:8px;";
      const isCur = w.worldId === currentWorldId;
      const info = document.createElement("div");
      const access = normalizeVisitorAccess(w.visitorAccess, Boolean(w.allowVisitors));
      info.innerHTML = `<div style="font-weight:700;color:#f8fafc;font-size:13.5px;">🏠 ${String(w.title || w.ownerName || w.worldId).replace(/</g, "&lt;")}</div><div class="mono" style="font-size:11px;color:#94a3b8;">64×64 <span class="world-access-badge access-${access}">${VISITOR_ACCESS_LABELS[access]}</span></div>`;
      const goBtn = document.createElement("button");
      goBtn.type = "button";
      goBtn.className = "hud-btn";
      goBtn.textContent = isCur ? "현재 위치" : "놀러가기 →";
      goBtn.disabled = isCur;
      if (!isCur) {
        goBtn.style.borderColor = "#2dd4bf";
        goBtn.style.color = "#99f6e4";
        goBtn.addEventListener("click", () => switchWorld(w.worldId, w));
      }
      row.appendChild(info);
      row.appendChild(goBtn);
      portalWorldListEl.appendChild(row);
    });
  }

  function openPortalModal() {
    if (!portalModal) return;
    setInvMenuOpen(false);
    setPropMenuOpen(false);
    syncPortalModalUI();
    portalModal.classList.remove("hidden");
    keys.clear();
    resetTouchInputs();
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    loadPortalWorldDirectory();
  }

  async function switchWorld(nextWorldId, metaOpt) {
    const targetId = sanitizeWorldId(nextWorldId);
    closePortalModal(false);
    portalWalkCooldownUntil = performance.now() + 3000;

    extinguishCigarette();
    if (sittingSeat) toggleSit();
    cancelGrabbedProp();

    // Disconnect old WebSocket / SSE cleanly
    _clearMpPending("월드 전환");
    if (mpReconnectTimer) { clearTimeout(mpReconnectTimer); mpReconnectTimer = null; }
    if (mpHeartbeatTimer) { clearInterval(mpHeartbeatTimer); mpHeartbeatTimer = null; }
    if (mpWs) {
      const oldWs = mpWs;
      mpWs = null;
      try { oldWs.close(1000, "switch_world"); } catch (_) {}
    }
    if (mpEventSource) {
      try { mpEventSource.close(); } catch (_) {}
      mpEventSource = null;
    }
    multiplayerConnected = false;
    Array.from(remotePlayers.keys()).forEach((cid) => removeRemoteAvatar(cid));
    clearAllPlacedProps();
    clearDiffEntries();
    guestPlacedBlocks.clear();
    editUndoStack.length = 0;

    // Clear all loaded chunk meshes cleanly before resizing world bounds
    Array.from(loadedChunks.keys()).forEach((ck) => unloadChunk(ck));
    lastPlayerChunkX = 999999;
    lastPlayerChunkZ = 999999;

    currentWorldId = targetId;
    syncTourSectionUI();
    if (targetId === "main") {
      currentWorldMeta = { worldId: "main", ownerKey: "", ownerName: "311 메인 월드", allowVisitors: false, visitorAccess: "view" };
    } else {
      const defaultSlug = targetId.replace(/^home-/, "");
      const visitorAccess = normalizeVisitorAccess(metaOpt && metaOpt.visitorAccess, Boolean(metaOpt && metaOpt.allowVisitors));
      currentWorldMeta = {
        worldId: targetId,
        ownerKey: (metaOpt && metaOpt.ownerKey) || defaultSlug,
        ownerName: (metaOpt && metaOpt.ownerName) || defaultSlug,
        allowVisitors: visitorAccess !== "view",
        visitorAccess
      };
    }

    syncWorldBounds();
    mainWorldOnlyGroup.visible = !isPersonalWorld();
    personalWorldOnlyGroup.visible = isPersonalWorld();
    guestbookEntries = [];
    if (typeof renderGuestbookList === "function") renderGuestbookList();
    applyAshtrayState({ date: getKstDateString(0), count: 0 });
    lastVisitSummaryShownFor = "";
    pendingSinceLastVisit = false;
    dismissSinceVisitCard();
    build311Building();
    syncPortalGatePosition();

    // Update browser URL query so links can be shared directly!
    try {
      const u = new URL(window.location.href);
      if (targetId === "main") u.searchParams.delete("world");
      else u.searchParams.set("world", targetId);
      window.history.replaceState(null, "", u.toString());
    } catch (_) {}

    // Spawn safely in the new world
    player.x = 0.0;
    player.y = 3.0;
    player.z = isPersonalWorld() ? 7.0 : 16.5;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.yaw = 0.0;
    player.pitch = -0.04;
    isFlying = false;
    refreshGameModeUI();

    updateVisibleChunks(true);
    updateRoomHud();
    updateOnlineCountUI();
    playVoxelSfx("chime");

    if (targetId === getMyPersonalWorldId()) {
      registerMyPersonalWorld(targetId);
    }

    connectMultiplayer();
    showToast(
      targetId === "main"
        ? "🏛️ 311 메인 월드 (128×128)로 이동했습니다!"
        : `🌀 ${currentWorldMeta.ownerName}의 개인 월드 (64×64)에 도착했습니다!`
    );
    relockPointerIfPlaying();
  }

  if (btnHudPortal) {
    btnHudPortal.addEventListener("click", (e) => {
      e.stopPropagation();
      openPortalModal();
    });
  }
  if (btnPortalClose) {
    btnPortalClose.addEventListener("click", () => closePortalModal(true));
  }
  if (btnPortalMyHome) {
    btnPortalMyHome.addEventListener("click", () => {
      const myId = getMyPersonalWorldId();
      const myName = !authState.isGuest ? authState.name : `게스트(${myId.slice(-5)})`;
      const myKey = !authState.isGuest ? normKey(authState.ghLogin || authState.name) : myId.replace(/^home-/, "");
      switchWorld(myId, { ownerKey: myKey, ownerName: myName });
    });
  }
  if (btnPortalMain) {
    btnPortalMain.addEventListener("click", () => switchWorld("main"));
  }
  if (btnPortalToggleVisitors) {
    btnPortalToggleVisitors.addEventListener("click", async () => {
      if (!isPersonalWorld() || !isMyPersonalWorld()) return;
      // Cycles 구경만 -> 멤버 건축 -> 모두 건축 -> 구경만.
      const access = normalizeVisitorAccess(currentWorldMeta.visitorAccess, currentWorldMeta.allowVisitors);
      const nextAccess = VISITOR_ACCESS_LEVELS[(VISITOR_ACCESS_LEVELS.indexOf(access) + 1) % VISITOR_ACCESS_LEVELS.length];
      const nextAllow = nextAccess !== "view";
      const res = await postAction({
        action: "world_settings",
        visitorAccess: nextAccess,
        allowVisitors: nextAllow,
        ownerName: currentWorldMeta.ownerName || authState.name,
        name: authState.name,
        ghLogin: authState.ghLogin
      });
      if (res && res.ok) {
        currentWorldMeta = mergeWorldMeta(currentWorldMeta, { visitorAccess: nextAccess, allowVisitors: nextAllow });
        registerMyPersonalWorld(currentWorldId, nextAccess);
        syncPortalModalUI();
        const toastByAccess = {
          view: "방문자 구경 전용 모드로 전환했습니다.",
          members: "연구실 GitHub 멤버만 함께 건축할 수 있습니다.",
          all: "모든 방문자가 함께 건축할 수 있습니다."
        };
        showToast(toastByAccess[nextAccess]);
      }
    });
  }
  if (btnPortalResetMine) {
    btnPortalResetMine.addEventListener("click", async () => {
      if (!isPersonalWorld() || !isMyPersonalWorld()) return;
      if (!confirmWorldReset() || !(await requestWorldReset())) return;
      closePortalModal(true);
    });
  }

  // Free smoking-style vending: the pavilion machine (main world) and any placed vending_machine prop.
  // E also places blocks, so the machine only takes the key when the player stands close and faces it.
  const VENDING_LABEL = "자판기: 흡연 스타일 변경 (E)";
  function isFacingPoint(x, z, maxDist) {
    const dx = x - player.x;
    const dz = z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxDist) return false;
    if (dist < 0.05) return true;
    return (dx * -Math.sin(player.yaw) + dz * -Math.cos(player.yaw)) / dist > 0.5;
  }
  function getNearbyVendingInteract() {
    if (sittingSeat || grabbedProp) return null;
    const spot = !isPersonalWorld() ? pavilionVendingSpot : null;
    // The spot is 0.8m in front of the pavilion machine, so face the machine itself (0.8m further -Z).
    if (spot && Math.abs(player.y - spot.y) < 1.6 && Math.hypot(player.x - spot.x, player.z - spot.z) < 1.4 && isFacingPoint(spot.x, spot.z - 0.8, 2.4)) {
      return { label: VENDING_LABEL, run: cycleSmokeStyle };
    }
    for (let i = 0; i < placedProps.length; i++) {
      const pr = placedProps[i];
      if (pr.typeId !== "vending_machine") continue;
      if (Math.abs(player.y - pr.y) < 1.6 && isFacingPoint(pr.x, pr.z, 1.8)) {
        return { label: VENDING_LABEL, run: cycleSmokeStyle };
      }
    }
    return null;
  }

  function getNearbySpecialInteract() {
    let best = null;
    let bestDist = Infinity;
    const consider = (dist, item) => {
      if (dist < bestDist) {
        bestDist = dist;
        best = item;
      }
    };
    const pPos = getActivePortalPos();
    const dPortal = Math.hypot(player.x - pPos.x, player.z - pPos.z);
    if (dPortal < 3.4 && Math.abs(player.y - pPos.y) < 2.6) {
      consider(dPortal, {
        label: isPersonalWorld() ? "🌀 메인 / 다른 월드 포탈 열기 (F)" : "🌀 개인 월드 포탈 열기 (F)",
        run: openPortalModal
      });
    }
    const gbSpot = isPersonalWorld() ? PERSONAL_GUESTBOOK_SPOT : MAIN_GUESTBOOK_SPOT;
    const dGb = Math.hypot(player.x - gbSpot.x, player.z - gbSpot.z);
    if (dGb < 2.2 && Math.abs(player.y - gbSpot.y) < 1.8) {
      consider(dGb, { label: "방명록 보기 · 작성 (F)", run: openGuestbookModal });
    }
    if (!isPersonalWorld()) {
      for (let i = 0; i < scheduleBoardSpots.length; i++) {
        const sb = scheduleBoardSpots[i];
        const dSb = Math.hypot(player.x - sb.x, player.z - sb.z);
        if (dSb < 2.4 && Math.abs(player.y - sb.y) < 1.8) {
          consider(dSb, {
            label: `${sb.title} 보기 (F)`,
            run: () => openScheduleDetailModal(sb.title, sb.variant)
          });
        }
      }
      for (let i = 0; i < posterSpots.length; i++) {
        const ps = posterSpots[i];
        const dPs = Math.hypot(player.x - ps.x, player.z - ps.z);
        if (dPs < 2.1 && Math.abs(player.y - ps.y) < 1.8 && isFacingPoint(ps.faceX, ps.faceZ, 3.0)) {
          consider(dPs, {
            label: ps.isLatest ? "최신 논문 포스터 보기 (F)" : "논문 포스터 보기 (F)",
            run: () => {
              const pub = ps.pub;
              openInfoBoardModal({
                title: `${ps.isLatest ? "[최신 논문] " : ""}${pub.title || "논문"}`,
                meta: `${pub.journal || ""} · ${pub.year || ""}${pub.status ? ` (${pub.status})` : ""}`,
                body: `저자: ${pub.authors || ""}`,
                link: pub.link || ""
              });
            }
          });
        }
      }
      for (let i = 0; i < labLoungeSpots.length; i++) {
        const s = labLoungeSpots[i];
        const dLs = Math.hypot(player.x - s.x, player.z - s.z);
        if (dLs < 1.6 && Math.abs(player.y - s.y) < 1.8) {
          consider(dLs, { label: s.label, run: s.run });
        }
      }
    }
    if (best) return best;
    for (let i = 0; i < placedProps.length; i++) {
      const pr = placedProps[i];
      const d = Math.hypot(player.x - pr.x, player.z - pr.z);
      if (d < 2.6 && Math.abs(player.y - pr.y) < 1.8) {
        if (pr.typeId === "espresso_machine") {
          return {
            label: "에스프레소 추출 (F)",
            run: () => activateVitaBuff(2, "에스프레소 추출! 이동속도·점프 업! (1분)")
          };
        }
        if (pr.typeId === "glow_aquarium") {
          return {
            label: "어항 물멍 힐링 (F)",
            run: () => {
              playerHp = MAX_PLAYER_HP;
              playVoxelSfx("chime");
              showToast("🐠 물멍 힐링! 기분이 상쾌해졌습니다!");
            }
          };
        }
      }
    }
    return null;
  }

  // B key Vehicle toggle & P key World Portal shortcut
  window.addEventListener("keydown", (e) => {
    if (e.repeat || !isPlaying || isChatTyping() || propMenuOpen || invMenuOpen || isAnyModalOpen()) return;
    const ae = document.activeElement;
    const tag = ae && ae.tagName ? ae.tagName.toUpperCase() : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.code === "KeyB") {
      cycleVehicle();
    } else if (e.code === "KeyP") {
      openPortalModal();
    }
  });

  // Per-frame portal shimmer/walk-in, buff, & rocket-chair update
  let rocketFlameAccum = 0;
  function updateEconomyFrame(dt) {
    const now = performance.now();
    if (portalEnergyMat) {
      portalEnergyMat.opacity = 0.72 + Math.sin(now * 0.004) * 0.14;
    }
    if (isPlaying && !isPortalModalOpen() && now > portalWalkCooldownUntil) {
      const pPos = getActivePortalPos();
      if (Math.hypot(player.x - pPos.x, player.z - pPos.z) < 1.15 && Math.abs(player.y - pPos.y) < 2.2) {
        portalWalkCooldownUntil = now + 2600;
        openPortalModal();
      }
    }
    const buffActive = vitaBuff.tier > 0 && now < vitaBuff.expiresAt;
    if (!buffActive && vitaBuff.tier > 0) {
      vitaBuff.tier = 0;
      if (multiplayerConnected) sendMove(true);
    }
    if (hudBuffEl) {
      if (buffActive) {
        const rem = Math.ceil((vitaBuff.expiresAt - now) / 1000);
        const names = ["", "비타500", "비타1000", "비타맥스"];
        hudBuffEl.textContent = `${names[vitaBuff.tier]} ${rem}s`;
        hudBuffEl.classList.remove("hidden");
      } else {
        hudBuffEl.classList.add("hidden");
      }
    }

    // Rocket Lab Chair flame particles only when moving
    if (vehicleState.activeVehicle === "rocket_chair" && isPlaying && Math.hypot(player.vx, player.vz) > 0.25) {
      rocketFlameAccum += dt;
      if (rocketFlameAccum >= 0.06) {
        rocketFlameAccum = 0;
        const bx = player.x + Math.sin(player.yaw) * 0.55;
        const bz = player.z + Math.cos(player.yaw) * 0.55;
        spawnSmokePuff(new THREE.Vector3(bx, player.y + 0.45, bz), 0, 0.4, 0, 0.22, 0.45, 0.55);
      }
    }
  }

  // Version Gate & Patch Notes
  async function checkClientVersion() {
    try {
      const res = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.version && data.version !== CLIENT_VERSION) {
        clientOutdated = true;
        setMenuOpen(true);
        if (versionGateOverlay) versionGateOverlay.classList.remove("hidden");
        if (btnPlay) btnPlay.disabled = true;
        if (document.pointerLockElement === canvas) document.exitPointerLock();
      }
    } catch (_) {}
  }
  if (btnVersionReload) {
    btnVersionReload.addEventListener("click", () => window.location.reload());
  }
  const idleKickOverlay = document.getElementById("idle-kick-overlay");
  const btnIdleReconnect = document.getElementById("btn-idle-reconnect");
  if (btnIdleReconnect) {
    btnIdleReconnect.addEventListener("click", () => window.location.reload());
  }
  function markPlayerActivity() {
    if (!idleKicked) lastActivityAt = Date.now();
  }
  ["keydown", "mousedown", "mousemove", "pointerdown", "touchstart", "touchmove", "wheel"].forEach((evName) => {
    window.addEventListener(evName, markPlayerActivity, { passive: true });
  });
  idleCheckIntervalId = setInterval(() => {
    if (idleKicked || !hasStartedOnce || Date.now() - lastActivityAt < IDLE_KICK_MS) return;
    idleKicked = true;
    setInvMenuOpen(false);
    setPropMenuOpen(false);
    setMenuOpen(true);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    if (mpReconnectTimer) {
      clearTimeout(mpReconnectTimer);
      mpReconnectTimer = null;
    }
    if (mpHeartbeatTimer) {
      clearInterval(mpHeartbeatTimer);
      mpHeartbeatTimer = null;
    }
    if (versionCheckIntervalId) {
      clearInterval(versionCheckIntervalId);
      versionCheckIntervalId = null;
    }
    if (heartbeatIntervalId) {
      clearInterval(heartbeatIntervalId);
      heartbeatIntervalId = null;
    }
    if (idleCheckIntervalId) {
      clearInterval(idleCheckIntervalId);
      idleCheckIntervalId = null;
    }
    if (mpWs) {
      try {
        mpWs.close();
      } catch (_) {}
      mpWs = null;
    }
    if (mpEventSource) {
      try {
        mpEventSource.close();
      } catch (_) {}
      mpEventSource = null;
    }
    Array.from(remotePlayers.keys()).forEach((cid) => removeRemoteAvatar(cid));
    multiplayerConnected = false;
    updateOnlineCountUI();
    if (idleKickOverlay) idleKickOverlay.classList.remove("hidden");
  }, 10000);
  function maybeShowPatchNotes() {
    const vBadge = document.getElementById("menu-version-badge");
    if (vBadge) vBadge.textContent = `v${CLIENT_VERSION}`;
    const pTitle = document.getElementById("patch-notes-title");
    if (pTitle) pTitle.textContent = `UPDATE v${CLIENT_VERSION} · 업데이트 공지`;
    // Auto-open once per release; the menu button can always reopen it.
    let seenVersion = "";
    try {
      seenVersion = localStorage.getItem(PATCH_SEEN_KEY) || "";
    } catch (_) {}
    if (patchNotesModal && seenVersion !== CLIENT_VERSION) {
      patchNotesModal.classList.remove("hidden");
    }
  }
  function dismissPatchNotes() {
    try {
      localStorage.setItem(PATCH_SEEN_KEY, CLIENT_VERSION);
    } catch (_) {}
    if (patchNotesModal) patchNotesModal.classList.add("hidden");
  }
  const btnOpenPatchNotes = document.getElementById("btn-open-patch-notes");
  if (btnOpenPatchNotes) {
    btnOpenPatchNotes.addEventListener("click", () => {
      if (patchNotesModal) patchNotesModal.classList.remove("hidden");
    });
  }
  if (btnPatchClose) btnPatchClose.addEventListener("click", dismissPatchNotes);
  if (btnPatchOk) btnPatchOk.addEventListener("click", dismissPatchNotes);

  function initEconomyAndVersionSystems() {
    loadVehicleState();
    updateEconomyHud();
    renderPropMenu();
    renderInvMenu();
    maybeShowPatchNotes();
    checkClientVersion();
    versionCheckIntervalId = setInterval(checkClientVersion, 60000);
    heartbeatIntervalId = setInterval(() => {
      if (multiplayerConnected && !idleKicked) sendMove(true);
    }, 15000);
  }

  async function detectSavedIdentity() {
    if (OFFLINE_DEV_PREVIEW) {
      // Member-level local identity (never admin) so QA can walk, build and place furniture offline.
      setIdentity("Offline QA", "offline-qa", "");
      showToast("OFFLINE DEV PREVIEW · 서버 연결 없이 이 브라우저에서만 동작합니다.");
      return;
    }
    setIdentity("Guest", "", "");
    let ghToken = "";
    try {
      ghToken = localStorage.getItem("dilab_gh_token") || sessionStorage.getItem("dilab_gh_token") || "";
    } catch (_) {}
    if (ghToken) {
      const ok = await authenticateGitHubToken(ghToken);
      if (ok) return;
    }
    const guestOk = await restoreSavedGuestSession();
    if (!guestOk) {
      initGoogleSignIn();
    }
  }

  // Boot
  build311Building();
  applySavedDiff();
  renderHotbar();
  selectHotbarSlot(0);
  updateVisibleChunks(true);
  buildRoomSigns();
  buildRoomDoors();
  buildElevatorDoors();
  buildBuildingExteriorSign();
  buildWorldProps();
  buildLabAmenities();
  applyPropShadowFlags(mainWorldOnlyGroup);
  syncShadowSettings();
  renderPropMenu();
  renderInvMenu();
  applyTimeOfDay();
  detectSavedIdentity();
  refreshRoomSigns();
  updateRoomHud();
  setMenuOpen(true);
  initEconomyAndVersionSystems();
  requestAnimationFrame(stepFrame);
})();
