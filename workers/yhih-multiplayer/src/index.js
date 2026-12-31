// Your Home Is Here — Cloudflare Worker + Durable Object (WebSocket Hibernation + SQLite)
// Configured via workers/yhih-multiplayer/wrangler.toml

import { DurableObject } from "cloudflare:workers";
import { resolveRole, parseAdminLogins, constantTimeEqual } from "../../shared/auth.js";
import {
  METALAB_BOOTH_ID_SET,
  SEED_LAB_ROSTER,
  validateRosterUpdate,
  sanitizeCachedRoster,
  deriveBoothOwnersByBooth,
  canEditBoothWithRoster
} from "../../shared/roster.js";

const WORLD_MIN_X = -64;
const WORLD_MAX_X = 63;
const WORLD_MIN_Z = -64;
const WORLD_MAX_Z = 63;
const PERSONAL_MIN_XZ = -32;
const PERSONAL_MAX_XZ = 31;
const WORLD_MIN_Y = -8;
const WORLD_MAX_Y = 31;
const GUEST_BLOCK_TTL_SEC = 600.0;
const MAX_CONCURRENT_PLAYERS = 40;
const MAX_GUEST_BLOCKS_PER_CID = 400;
const MAX_ROOFTOP_BLOCKS_PER_MEMBER = 300;
const MAX_OUTDOOR_BLOCKS_PER_MEMBER = 2000;
const CROSS_AUTHOR_EDIT_LIMIT = 100;
const CROSS_AUTHOR_WINDOW_MS = 10 * 60 * 1000;
const MAX_PROPS_PER_OWNER = 150;
const MAX_PROPS_PER_WORLD = 600;
const MAX_SCREEN_IMAGES_PER_OWNER = 5;
const MAX_ROOMMATES_PER_ROOM = 1;
const MAX_WORLD_SNAPSHOTS = 3;
// SQLite rows in a Durable Object are capped at 2 MB; 600k characters stay below that even at 3 bytes each.
const SNAPSHOT_CHUNK_CHARS = 600000;
const EDIT_LOG_RETENTION_SEC = 90 * 86400;
const EDIT_LOG_PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const UNDO_FULL_SYNC_THRESHOLD = 50;
// Cell state meaning "the generated base block was removed", shared with the client's diff map.
const REMOVED_BASE = "__DEL__";

const RATE_LIMITED_ACTIONS = new Set([
  "undo_actor",
  "reset",
  "list_snapshots",
  "restore_snapshot",
  "room_add_member",
  "room_remove_member",
  "claim_room",
  "claim_plot",
  "unclaim_room",
  "unclaim_plot",
  "block",
  "prop_upsert",
  "prop_del",
  "door_toggle",
  "smoke_puff",
  "smoke_fx",
  "smoke_end",
  "guestbook_add",
  "guestbook_del",
  "player_attack",
  "coin_send",
  "unique_buy"
]);

const ALLOWED_ORIGINS = [
  "https://dilab-pnu.github.io",
  "https://dilab.pusan.ac.kr",
  "http://dilab.pusan.ac.kr",
  "http://localhost:8090",
  "http://127.0.0.1:8090",
  "http://localhost:8095",
  "http://127.0.0.1:8095"
];

const ALLOWED_BLOCKS = new Set([
  "grass", "dirt", "stone", "wood", "planks", "brick", "glass", "lantern",
  "plaster", "wood_panel", "beige", "stairs", "leaves", "dark_oak", "marble",
  "slate_tile", "carpet_teal", "carpet_cream", "bookshelf", "concrete_gray",
  "terracotta", "gold_block", "copper_block", "moss_stone", "sand", "door_block",
  "ore_iron", "ore_lithium", "ore_gold",
  // Architectural palette (PBR presets in js/engine/yhih_core.js)
  "exposed_concrete", "polished_concrete", "aluminum_panel", "wall_slate_blue", "wall_teal",
  "tile_white", "tile_gray", "tile_black", "terrazzo", "lab_epoxy", "oak_floor",
  "frosted_glass", "steel_grating", "led_panel", "acoustic_ceiling",
  "asphalt", "road_line_h", "road_line_v"
]);

const ALLOWED_VEHICLES = new Set(["", "kart", "bike", "scooter", "toilet", "rocket_chair"]);
const SMOKE_STYLES = new Set(["classic", "slim", "vape"]);
const SMOKE_FX_KINDS = new Set(["ring", "share_light"]);
const VISITOR_ACCESS_LEVELS = new Set(["view", "members", "all"]);
const MAX_GUESTBOOK_ENTRIES = 200;
const MAX_GUESTBOOK_PER_AUTHOR = 20;
const MAX_GUESTBOOK_MSG_LEN = 200;
const MAX_ASHTRAY_DAILY_COUNT = 9999;

// Cryptographic SHA-256 content hash (128-bit hex prefix + length) for content-addressed prop images.
async function hashPropImageData(str) {
  const bytes = new TextEncoder().encode(str);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  let hex = "";
  for (let i = 0; i < 16; i++) hex += digest[i].toString(16).padStart(2, "0");
  return `img_${str.length}_${hex}`;
}

function hasStoredScreenImage(metaJson) {
  if (!metaJson) return false;
  try {
    const parsed = JSON.parse(metaJson);
    return Boolean(parsed && (parsed.screenImageHash || parsed.screenImage));
  } catch (_) {
    return false;
  }
}

function sanitizeSmokeStyle(raw, fallback) {
  const s = String(raw || "").trim().toLowerCase();
  if (SMOKE_STYLES.has(s)) return s;
  return SMOKE_STYLES.has(fallback) ? fallback : "classic";
}

// Personal-world visitor rights. Older records only carry the allowVisitors boolean.
function normalizeVisitorAccess(val, fallbackBool) {
  const s = String(val || "").trim().toLowerCase();
  if (VISITOR_ACCESS_LEVELS.has(s)) return s;
  return fallbackBool ? "all" : "view";
}

// Why a visitor (not the owner, not the admin) may not edit a personal world; empty when allowed.
function personalVisitorDenial(worldMeta, isGuest) {
  const visitorAccess = normalizeVisitorAccess(worldMeta && worldMeta.visitorAccess, Boolean(worldMeta && worldMeta.allowVisitors));
  if (visitorAccess === "all") return "";
  if (visitorAccess === "members" && !isGuest) return "";
  if (visitorAccess === "members") return "이 개인 월드는 연구실 GitHub 멤버만 함께 건축할 수 있습니다.";
  return "이 개인 월드는 현재 구경 모드입니다.";
}

// Shared campus ground the public walks through: roads, the south and west plazas, the smoking
// pavilion and the portal pad. Rectangles are inclusive block ranges [x0, x1, z0, z1].
const PUBLIC_SPACE_RECTS = [
  [-2, 1, 16, 40],     // south walkway
  [-2, 1, -36, -15],   // north walkway
  [19, 24, -1, 1],     // east walkway
  [-44, -28, -1, 1],   // west walkway
  [-36, 41, 20, 24],   // south campus avenue
  [21, 24, -18, 20],   // east access lane
  [-6, 5, 30, 36],     // south garden plaza
  [-16, 16, 32, 34],   // south garden cross path
  [-40, -33, -4, 4],   // west fountain plaza
  [-37, -36, -14, 14], // west park promenade
  [-29, -19, 7, 16],   // smoking pavilion
  [-29, -27, 1, 8],    // covered walkway from the west entrance to the pavilion
  [7, 9, 16, 18]       // main portal pad
];
const PUBLIC_SPACE_MARGIN = 1;
const PUBLIC_SPACE_MIN_Y = 0;
const PUBLIC_SPACE_MAX_Y = 7;

// True for the public ground itself and the 1-block ring around it, from the ground up to y = 7.
function isPublicSpaceBuffer(bx, by, bz) {
  if (by < PUBLIC_SPACE_MIN_Y || by > PUBLIC_SPACE_MAX_Y) return false;
  for (const [x0, x1, z0, z1] of PUBLIC_SPACE_RECTS) {
    if (
      bx >= x0 - PUBLIC_SPACE_MARGIN && bx <= x1 + PUBLIC_SPACE_MARGIN &&
      bz >= z0 - PUBLIC_SPACE_MARGIN && bz <= z1 + PUBLIC_SPACE_MARGIN
    ) {
      return true;
    }
  }
  return false;
}
// Must list every id in PROP_CATALOG (your-home-is-here/js/props.js).
const ALLOWED_PROP_TYPES = new Set([
  "samtanbyme", "wall_tv", "whiteboard", "office_chair", "lab_desk", "standing_desk",
  "conference_table", "coffee_table", "bookcase", "file_cabinet", "lab_bench", "fume_hood",
  "pc_setup", "server_rack", "microscope", "printer_3d", "park_bench", "sofa", "bar_stool",
  "beanbag", "potted_plant", "modern_planter", "floor_lamp", "ceiling_light",
  "vending_machine", "arcade_machine", "rgb_desk", "glow_aquarium", "espresso_machine",
  "fridge", "water_dispenser", "recycling_bin", "standing_ashtray", "smoking_glass_partition",
  "rug", "metal_railing", "nature_trophy"
]);

const PLAYER_COLORS = [
  "#0284c7", "#0d9488", "#059669", "#9f1239",
  "#4f46e5", "#475569", "#0369a1", "#15803d"
];

const ROOM_COLS = [-16, 4];
const ROOM_Z_WINGS = [-11, 4];
const FLOOR_YS = [[1, 3], [2, 9]];

const ROOMS_META = [];
for (const [floorNum, y0] of FLOOR_YS) {
  ROOM_Z_WINGS.forEach((z0, wIdx) => {
    ROOM_COLS.forEach((x0, cIdx) => {
      const id = String(floorNum * 100 + (wIdx * 2 + cIdx + 1));
      ROOMS_META.push({
        id,
        label: `ROOM ${id}`,
        floor: floorNum,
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
        editY1: y0 + 4
      });
    });
  });
}

const ROOM_IDS = new Set(ROOMS_META.map((r) => r.id));

function sanitizeWorldId(raw) {
  const s = String(raw || "main").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 42);
  if (!s || s === "main" || s === "main-311") return "main";
  if (s.startsWith("home-") && s.length > 5) return s;
  return "main";
}

function getKstDateKey() {
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  return kst.toISOString().slice(0, 10);
}

function findRoomEditAt(bx, by, bz) {
  for (const r of ROOMS_META) {
    if (bx >= r.editX0 && bx <= r.editX1 && bz >= r.editZ0 && bz <= r.editZ1 && by >= r.editY0 && by <= r.editY1) {
      return r;
    }
  }
  return null;
}

function findRoomInteriorAt(x, y, z) {
  for (const r of ROOMS_META) {
    if (x >= r.x0 && x <= r.x1 + 1 && z >= r.z0 && z <= r.z1 + 1 && y >= r.y0 - 0.5 && y <= r.y1 + 1) {
      return r;
    }
  }
  return null;
}

function isRooftopTerrace(bx, by, bz) {
  return bx >= -18 && bx <= 17 && bz >= -13 && bz <= 13 && by >= 15 && by <= WORLD_MAX_Y;
}

function isLabBuildingZone(bx, by, bz) {
  const inMain = bx >= -18 && bx <= 17 && bz >= -13 && bz <= 13 && by >= 0 && by <= 14;
  const inStair = bx >= -26 && bx <= -19 && bz >= -5 && bz <= 5 && by >= 0 && by <= 16;
  const inCanopy = bx >= -3 && bx <= 2 && bz >= 14 && bz <= 15 && by >= 2 && by <= 7;
  const inEastEnt = bx === 18 && bz >= -1 && bz <= 1 && by >= 2 && by <= 6;
  const inWestEnt = bx === -27 && bz >= -1 && bz <= 0 && by >= 2 && by <= 6;
  const inNorthEnt = bx >= -1 && bx <= 0 && bz === -14 && by >= 2 && by <= 6;
  const inPavilion = bx >= -29 && bx <= -19 && bz >= 7 && bz <= 16 && by >= 0 && by <= 8;
  return inMain || inStair || inCanopy || inEastEnt || inWestEnt || inNorthEnt || inPavilion;
}

function blockZoneOf(bx, by, bz) {
  if (isRooftopTerrace(bx, by, bz)) return "rooftop";
  return isLabBuildingZone(bx, by, bz) ? "building" : "outdoor";
}

function parseCellKey(k) {
  const parts = String(k).split(",").map(Number);
  return parts.length === 3 && parts.every(Number.isFinite) ? parts : null;
}

function splitSnapshotText(text) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + SNAPSHOT_CHUNK_CHARS);
    const last = text.charCodeAt(end - 1);
    // Keep surrogate pairs together; a lone half would be stored as U+FFFD.
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end -= 1;
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

function parseStrictNum(val) {
  if (typeof val === "number") return val;
  if (typeof val === "string" && val.trim() !== "") return Number(val);
  return NaN;
}

function normKey(val) {
  return String(val || "").replace(/[\s_-]+/g, "").toLowerCase();
}

// Display names are chosen by the client, so only the verified GitHub login or account key counts.
function matchesOwner(ownerKey, actorGh, actorOwnerKey) {
  const ok = normKey(ownerKey);
  return Boolean(ok) && (ok === normKey(actorGh) || ok === normKey(actorOwnerKey));
}

function isSameVerifiedIdentity(att, auth) {
  if (!att || !auth || !auth.authKind || att.authKind !== auth.authKind) return false;
  const field = auth.authKind === "github" ? "verifiedGhLogin" : "verifiedOwnerKey";
  const expected = String(auth[field] || "").toLowerCase();
  return Boolean(expected) && String(att[field] || "").toLowerCase() === expected;
}

function isAdminIdentity(_name, ghLogin, env) {
  const adminSet = parseAdminLogins(env && env.ADMIN_LOGINS);
  return Boolean(ghLogin) && adminSet.has(String(ghLogin).trim().toLowerCase());
}

function hashColorIndex(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % PLAYER_COLORS.length;
}

function buildCorsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : "https://dilab-pnu.github.io";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-YHIH-Ticket",
    "Vary": "Origin"
  };
}

const ROSTER_CACHE_META_KEY = "roster_cache_v1";
const ROSTER_TTL_MS = 10 * 60 * 1000;
const ROSTER_FAILURE_BACKOFF_MS = 60 * 1000;
const DEFAULT_PUBLISH_BRANCH = "develop";
const DEFAULT_SITE_CONTENT_ORIGIN = "https://dilab-pnu.github.io";

function decodeBase64Utf8(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(bytes);
}

const DEFAULT_GOOGLE_CLIENT_ID = "716572557778-cmtqb2o2krrsru78lcfvfeg07ldii14m.apps.googleusercontent.com";
function getGoogleClientId(env) {
  return String((env && env.GOOGLE_CLIENT_ID) || DEFAULT_GOOGLE_CLIENT_ID).trim();
}
const GUEST_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const GH_TICKET_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_WS_PER_TOKEN = 2;
const MAX_WS_PER_IP = 20;

async function hashIpAddr(ip) {
  const clean = String(ip || "").trim();
  if (!clean) return "unknown";
  try {
    const data = new TextEncoder().encode("yhih-ip-v1:" + clean);
    const buf = await crypto.subtle.digest("SHA-256", data);
    const bytes = new Uint8Array(buf);
    let hex = "";
    for (let i = 0; i < 6; i++) hex += bytes[i].toString(16).padStart(2, "0");
    return hex;
  } catch (_) {
    return "ip_" + String(clean.length);
  }
}

async function hashGuestOwnerKey(email) {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean) return "";
  try {
    const data = new TextEncoder().encode("yhih-guest-owner-v1:" + clean);
    const buf = await crypto.subtle.digest("SHA-256", data);
    const bytes = new Uint8Array(buf);
    let hex = "";
    for (let i = 0; i < 5; i++) hex += bytes[i].toString(16).padStart(2, "0");
    return `g${hex}`;
  } catch (_) {
    return `g${hashColorIndex(clean)}${clean.length}`;
  }
}

function generateSessionToken(prefix) {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
  return `${prefix}${hex}`;
}

function isValidEmail(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (s.length < 5 || s.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}

function maskEmail(email) {
  const parts = String(email || "").split("@");
  if (parts.length !== 2) return "";
  const local = parts[0];
  const shown = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${shown}***@${parts[1]}`;
}

function detectDeviceLabel(ua) {
  const s = String(ua || "");
  if (/iPhone|iPad|iPod/i.test(s)) return "Mobile (iOS)";
  if (/Android/i.test(s)) return "Mobile (Android)";
  if (/Windows/i.test(s)) return "PC (Windows)";
  if (/Macintosh|Mac OS/i.test(s)) return "PC (Mac)";
  if (/Linux/i.test(s)) return "PC (Linux)";
  return "Other";
}

function sanitizeVisitorText(raw, maxLen) {
  return String(raw || "")
    .replace(/[\r\n\t\x00-\x1f\x7f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

const GH_ORG_NAME = "dilab-pnu";
const GH_REPO_SLUG = "dilab-pnu/dilab-pnu.github.io";
const GH_AUTH_CACHE_TTL_MS = 5 * 60 * 1000;
const ghAuthCache = new Map();

async function hashTokenKey(token) {
  const bytes = new TextEncoder().encode(String(token || ""));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function verifyGithubBearer(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return { ok: false, status: 401, error: "GitHub 로그인이 필요합니다." };
  const token = m[1].trim();
  if (!token) return { ok: false, status: 401, error: "유효한 토큰이 없습니다." };

  const org = String((env && env.GITHUB_ORG) || GH_ORG_NAME).trim() || GH_ORG_NAME;
  const repo = String((env && env.GITHUB_REPO) || GH_REPO_SLUG).trim() || GH_REPO_SLUG;
  const editorsTeam = String((env && env.EDITORS_TEAM) || "website-editors").trim() || "website-editors";
  const adminLogins = String((env && env.ADMIN_LOGINS) || "");

  const nowMs = Date.now();
  const cacheKey = await hashTokenKey(`${token}|${org}|${repo}|${editorsTeam}|${adminLogins}`);
  const cached = ghAuthCache.get(cacheKey);
  if (cached && cached.expiresAt > nowMs) {
    return cached.value;
  }

  const role = await resolveRole(token, {
    org,
    repo,
    editorsTeam,
    adminLogins,
    userAgent: "yhih-multiplayer-worker"
  });
  if (!role.ok) {
    const errMsg =
      role.status === 401
        ? "GitHub 인증이 만료되었습니다."
        : role.status === 403
          ? `연구실 GitHub Organization(${org}) 구성원만 이용할 수 있습니다.`
          : "GitHub 인증 서버가 일시적으로 응답하지 않습니다.";
    return { ok: false, status: role.status, error: errMsg };
  }

  // Strictly map YHIH admin (visitor emails, world reset, undo) to Org Owner / ADMIN_LOGINS only.
  const value = {
    ok: true,
    login: role.login,
    name: role.name,
    isAdmin: Boolean(role.isOwner),
    isOwner: Boolean(role.isOwner),
    isMaintainer: Boolean(role.isMaintainer)
  };
  if (ghAuthCache.size >= 200) {
    const firstKey = ghAuthCache.keys().next().value;
    if (firstKey) ghAuthCache.delete(firstKey);
  }
  ghAuthCache.set(cacheKey, { value, expiresAt: nowMs + GH_AUTH_CACHE_TTL_MS });
  return value;
}

function canEditBooth(boothId, ghUser, customOwners, linkedMemberName, rosterOpt) {
  return canEditBoothWithRoster(
    boothId,
    ghUser,
    Array.isArray(rosterOpt) ? rosterOpt : SEED_LAB_ROSTER,
    customOwners,
    linkedMemberName
  );
}

function jsonResponse(request, status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...buildCorsHeaders(request)
    }
  });
}

function publicPlayer(p) {
  return {
    cid: p.cid,
    name: p.name,
    ghLogin: p.ghLogin || "",
    isGuest: Boolean(p.isGuest),
    avatarUrl: p.avatarUrl || "",
    faceUv: p.faceUv || "",
    color: p.color,
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw,
    pitch: p.pitch,
    mode: p.mode,
    flying: Boolean(p.flying),
    sitting: Boolean(p.sitting),
    smoking: Boolean(p.smoking),
    smokeStyle: sanitizeSmokeStyle(p.smokeStyle),
    vehicle: ALLOWED_VEHICLES.has(p.vehicle) ? p.vehicle : "",
    vitaTier: Number.isInteger(p.vitaTier) ? Math.max(0, Math.min(3, p.vitaTier)) : 0,
    isAdmin: Boolean(p.isAdmin || p.isHuiyeol),
    isHuiyeol: Boolean(p.isAdmin || p.isHuiyeol)
  };
}

const DO_EXPORT_SPECS = {
  meta: ["k", "v"],
  diff_add: ["k", "block_id", "guest_cid", "expires_at", "author_key", "placed_at"],
  diff_del: ["k"],
  rooms: ["id", "owner", "owner_key"],
  room_members: ["room_id", "member_key", "member_name", "added_at"],
  props: ["id", "type_id", "x", "y", "z", "rot_y", "owner_key", "meta_json"],
  prop_images: ["hash", "data", "created_at"],
  doors: ["room_id", "is_open"],
  world_uniques: ["type_id", "owner_key", "owner_name", "bought_at"],
  guestbook: ["id", "author_key", "author_name", "is_guest", "message", "created_at"],
  edit_log: ["seq", "ts", "actor_key", "op", "k", "prev_block", "prev_author", "next_block", "prev_expires_at"],
  user_econ: ["gh_login", "econ_json", "updated_at"],
  chat: ["seq", "id", "name", "color", "text"],
  world_snapshots: ["id", "created_at", "created_by", "reason", "payload_json"],
  world_snapshot_chunks: ["snapshot_id", "idx", "chunk"],
  member_links: ["member_name", "gh_login", "linked_at"],
  metalab_booths: ["booth_id", "items_json", "note", "owners_json", "updated_by", "updated_at"],
  personal_worlds: ["world_id", "owner_key", "owner_name", "title", "allow_visitors", "visitor_access", "updated_at"],
  visitor_logs: ["id", "email", "name", "affiliation", "ip_hash", "device", "world_id", "first_seen_at", "last_seen_at", "visit_count"]
};
const DO_WORLD_EXPORT_TABLES = [
  "meta", "diff_add", "diff_del", "rooms", "room_members",
  "props", "prop_images", "doors", "world_uniques", "guestbook",
  "edit_log", "user_econ", "chat", "world_snapshots", "world_snapshot_chunks"
];
const DO_MAIN_GLOBAL_TABLES = ["member_links", "metalab_booths", "personal_worlds"];

function stripInternalHeaders(headers) {
  const h = new Headers(headers);
  for (const name of [
    "X-YHIH-DO-World",
    "X-YHIH-Auth-Kind",
    "X-YHIH-Auth-Token",
    "X-YHIH-Auth-Gh",
    "X-YHIH-Auth-Name",
    "X-YHIH-Auth-OwnerKey",
    "X-YHIH-Auth-Admin",
    "X-YHIH-IP-Hash"
  ]) {
    h.delete(name);
  }
  return h;
}

export class WorldRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env || {};
    this.sql = ctx.storage.sql;
    this.rateBuckets = new Map();
    this.raceChatHistory = [];
    this.authorZoneCounts = new Map();
    this.crossAuthorEdits = new Map();
    this.nextEditLogPruneAt = 0;
    // Lazy roster cache (never fetches externally inside blockConcurrencyWhile)
    this._rosterMem = null;
    this._rosterFetchedAt = 0;
    this._rosterGen = 0;
    this._refreshSeq = 0;
    this._lastPersistedRefreshSeq = 0;
    this._rosterInflight = null;
    this._rosterRefreshByTok = new Map();
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS diff_add (
          k TEXT PRIMARY KEY,
          block_id TEXT NOT NULL,
          guest_cid TEXT,
          expires_at REAL
        );
        CREATE TABLE IF NOT EXISTS diff_del (
          k TEXT PRIMARY KEY
        );
        CREATE TABLE IF NOT EXISTS rooms (
          id TEXT PRIMARY KEY,
          owner TEXT NOT NULL DEFAULT '',
          owner_key TEXT NOT NULL DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS props (
          id TEXT PRIMARY KEY,
          type_id TEXT NOT NULL,
          x REAL NOT NULL,
          y REAL NOT NULL,
          z REAL NOT NULL,
          rot_y REAL NOT NULL,
          owner_key TEXT NOT NULL DEFAULT '',
          meta_json TEXT NOT NULL DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS chat (
          seq INTEGER PRIMARY KEY AUTOINCREMENT,
          id TEXT NOT NULL,
          name TEXT NOT NULL,
          color TEXT NOT NULL,
          text TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS user_econ (
          gh_login TEXT PRIMARY KEY,
          econ_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS world_uniques (
          type_id TEXT PRIMARY KEY,
          owner_key TEXT NOT NULL,
          owner_name TEXT NOT NULL,
          bought_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS doors (
          room_id TEXT PRIMARY KEY,
          is_open INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS meta (
          k TEXT PRIMARY KEY,
          v TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS metalab_booths (
          booth_id TEXT PRIMARY KEY,
          items_json TEXT NOT NULL DEFAULT '[]',
          note TEXT NOT NULL DEFAULT '',
          owners_json TEXT NOT NULL DEFAULT '[]',
          updated_by TEXT NOT NULL DEFAULT '',
          updated_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS personal_worlds (
          world_id TEXT PRIMARY KEY,
          owner_key TEXT NOT NULL DEFAULT '',
          owner_name TEXT NOT NULL DEFAULT '',
          title TEXT NOT NULL DEFAULT '',
          allow_visitors INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS member_links (
          member_name TEXT PRIMARY KEY,
          gh_login TEXT UNIQUE NOT NULL,
          linked_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS guest_sessions (
          token TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          affiliation TEXT NOT NULL DEFAULT '',
          ip_hash TEXT NOT NULL DEFAULT '',
          device TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL DEFAULT 0,
          expires_at INTEGER NOT NULL DEFAULT 0,
          revoked INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS visitor_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          affiliation TEXT NOT NULL DEFAULT '',
          ip_hash TEXT NOT NULL DEFAULT '',
          device TEXT NOT NULL DEFAULT '',
          world_id TEXT NOT NULL DEFAULT 'main',
          first_seen_at INTEGER NOT NULL DEFAULT 0,
          last_seen_at INTEGER NOT NULL DEFAULT 0,
          visit_count INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS gh_ws_tickets (
          token TEXT PRIMARY KEY,
          gh_login TEXT NOT NULL,
          gh_name TEXT NOT NULL DEFAULT '',
          is_admin INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL DEFAULT 0,
          expires_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS edit_log (
          seq INTEGER PRIMARY KEY AUTOINCREMENT,
          ts INTEGER NOT NULL,
          actor_key TEXT NOT NULL,
          op TEXT NOT NULL,
          k TEXT NOT NULL,
          prev_block TEXT NOT NULL DEFAULT '',
          prev_author TEXT NOT NULL DEFAULT '',
          next_block TEXT NOT NULL DEFAULT '',
          prev_expires_at REAL
        );
        CREATE INDEX IF NOT EXISTS idx_edit_log_actor_ts ON edit_log (actor_key, ts);
        CREATE INDEX IF NOT EXISTS idx_edit_log_k_seq ON edit_log (k, seq);
        CREATE TABLE IF NOT EXISTS room_members (
          room_id TEXT NOT NULL,
          member_key TEXT NOT NULL,
          member_name TEXT NOT NULL DEFAULT '',
          added_at INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (room_id, member_key)
        );
        CREATE TABLE IF NOT EXISTS world_snapshots (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at INTEGER NOT NULL,
          created_by TEXT NOT NULL,
          reason TEXT NOT NULL DEFAULT 'reset',
          payload_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS world_snapshot_chunks (
          snapshot_id INTEGER NOT NULL,
          idx INTEGER NOT NULL,
          chunk TEXT NOT NULL,
          PRIMARY KEY (snapshot_id, idx)
        );
        CREATE TABLE IF NOT EXISTS prop_images (
          hash TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          created_at INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS guestbook (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          author_key TEXT NOT NULL,
          author_name TEXT NOT NULL,
          is_guest INTEGER NOT NULL DEFAULT 0,
          message TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
      `);
      this.sql.exec(
        "INSERT OR IGNORE INTO member_links (member_name, gh_login, linked_at) VALUES ('이희열', 'polar2251', ?)",
        Date.now()
      );
      try {
        this.sql.exec("ALTER TABLE props ADD COLUMN meta_json TEXT NOT NULL DEFAULT ''");
      } catch (_) {}
      try {
        this.sql.exec("ALTER TABLE diff_add ADD COLUMN author_key TEXT NOT NULL DEFAULT ''");
      } catch (_) {}
      try {
        this.sql.exec("ALTER TABLE diff_add ADD COLUMN placed_at INTEGER NOT NULL DEFAULT 0");
      } catch (_) {}
      try {
        this.sql.exec("ALTER TABLE personal_worlds ADD COLUMN visitor_access TEXT NOT NULL DEFAULT ''");
      } catch (_) {}
      this.sql.exec("CREATE INDEX IF NOT EXISTS idx_diff_add_author ON diff_add (author_key)");
      const migratedTickets = this.sql
        .exec("SELECT v FROM meta WHERE k = 'tickets_owner_only_v1'")
        .toArray()[0];
      if (!migratedTickets) {
        this.sql.exec("UPDATE gh_ws_tickets SET is_admin = 0");
        this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('tickets_owner_only_v1', '1')");
      }
    });
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  getCachedRosterSync() {
    if (Array.isArray(this._rosterMem) && this._rosterMem.length > 0) {
      return this._rosterMem;
    }
    try {
      const row = this.sql
        .exec("SELECT v FROM meta WHERE k = ?", ROSTER_CACHE_META_KEY)
        .toArray()[0];
      if (row && row.v) {
        const parsed = JSON.parse(row.v);
        const sanitized = sanitizeCachedRoster(parsed && parsed.roster);
        if (sanitized) {
          this._rosterMem = sanitized;
          this._rosterFetchedAt = Number(parsed.fetchedAt) || 0;
          return sanitized;
        }
      }
    } catch (_) {}
    return SEED_LAB_ROSTER;
  }

  persistRosterCache(roster, source) {
    const nowMs = Date.now();
    this._rosterGen += 1;
    this._rosterMem = roster;
    this._rosterFetchedAt = nowMs;
    if (!this.isWorldReadOnly()) {
      this.sql.exec(
        "INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)",
        ROSTER_CACHE_META_KEY,
        JSON.stringify({ roster, fetchedAt: nowMs, source: source || "remote" })
      );
    }
    return nowMs;
  }

  async getRoster() {
    const baseline = this.getCachedRosterSync();
    const nowMs = Date.now();
    if (this._rosterMem && nowMs - this._rosterFetchedAt < ROSTER_TTL_MS) {
      return this._rosterMem;
    }
    const rawOrigin =
      this.env && this.env.SITE_CONTENT_ORIGIN !== undefined
        ? String(this.env.SITE_CONTENT_ORIGIN).trim()
        : DEFAULT_SITE_CONTENT_ORIGIN;
    if (!rawOrigin || rawOrigin.toLowerCase() === "none") {
      return baseline;
    }
    if (this._rosterInflight) {
      try {
        await this._rosterInflight;
      } catch (_) {}
      return this.getCachedRosterSync();
    }

    const origin = rawOrigin.replace(/\/+$/, "");
    const fetchUrl = `${origin}/content/people.json`;
    const startGen = this._rosterGen;
    const run = (async () => {
      try {
        const fetchOpts = { headers: { Accept: "application/json" } };
        if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
          fetchOpts.signal = AbortSignal.timeout(4000);
        }
        const res = await fetch(fetchUrl, fetchOpts);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const peopleJson = await res.json();
        if (this._rosterGen !== startGen) return;
        const checked = validateRosterUpdate(peopleJson, this.getCachedRosterSync());
        if (!checked.ok) throw new Error(checked.error);
        if (this._rosterGen !== startGen) return;
        this.persistRosterCache(checked.roster, "site");
      } catch (_) {
        // Never overwrite or roll back if a fresher write (e.g. POST /api/roster-refresh) landed while awaiting.
        if (this._rosterGen !== startGen) return;
        this._rosterMem = baseline;
        this._rosterFetchedAt = Date.now() - ROSTER_TTL_MS + ROSTER_FAILURE_BACKOFF_MS;
      }
    })();

    this._rosterInflight = run;
    try {
      await run;
    } finally {
      if (this._rosterInflight === run) this._rosterInflight = null;
    }
    return this.getCachedRosterSync();
  }

  async refreshRosterFromGitHub(ghToken) {
    const tokKey = await hashTokenKey(ghToken);
    if (this._rosterRefreshByTok.has(tokKey)) {
      return this._rosterRefreshByTok.get(tokKey);
    }
    const repo = String((this.env && this.env.GITHUB_REPO) || GH_REPO_SLUG).trim() || GH_REPO_SLUG;
    const branch = String((this.env && this.env.PUBLISH_BRANCH) || DEFAULT_PUBLISH_BRANCH).trim() || DEFAULT_PUBLISH_BRANCH;

    const run = (async () => {
      const mySeq = ++this._refreshSeq;
      try {
        const ghHeaders = {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "yhih-multiplayer-worker",
          Authorization: `Bearer ${ghToken}`
        };
        const makeFetchOpts = () => {
          const o = { headers: ghHeaders };
          if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
            o.signal = AbortSignal.timeout(4000);
          }
          return o;
        };
        const contentsUrl = `https://api.github.com/repos/${repo}/contents/content/people.json?ref=${encodeURIComponent(branch)}`;
        const res = await fetch(contentsUrl, makeFetchOpts());
        if (res.status === 429 || res.status >= 500) {
          return { ok: false, status: 503, error: `GitHub API 일시 오류 (HTTP ${res.status})` };
        }
        if (!res.ok) {
          return { ok: false, status: 502, error: `GitHub content/people.json 조회 실패 (HTTP ${res.status})` };
        }
        const meta = await res.json().catch(() => null);
        let contentB64 = meta && typeof meta.content === "string" ? meta.content : "";
        if (!contentB64 && meta && meta.sha) {
          const blobRes = await fetch(
            `https://api.github.com/repos/${repo}/git/blobs/${encodeURIComponent(meta.sha)}`,
            makeFetchOpts()
          );
          if (blobRes.status === 429 || blobRes.status >= 500) {
            return { ok: false, status: 503, error: `GitHub Blob API 일시 오류 (HTTP ${blobRes.status})` };
          }
          if (!blobRes.ok) {
            return { ok: false, status: 502, error: `GitHub Blob 조회 실패 (HTTP ${blobRes.status})` };
          }
          const blobJson = await blobRes.json().catch(() => null);
          contentB64 = blobJson && typeof blobJson.content === "string" ? blobJson.content : "";
        }
        if (!contentB64) {
          return { ok: false, status: 502, error: "content/people.json 본문이 비어 있습니다." };
        }

        let peopleJson = null;
        try {
          peopleJson = JSON.parse(decodeBase64Utf8(contentB64));
        } catch (_) {
          return { ok: false, status: 422, error: "content/people.json JSON 파싱 실패" };
        }

        const checked = validateRosterUpdate(peopleJson, this.getCachedRosterSync());
        if (!checked.ok) {
          return { ok: false, status: 422, error: checked.error };
        }
        if (this.isWorldReadOnly()) {
          return { ok: false, status: 503, error: "월드 이관 작업 중 읽기 전용 상태입니다." };
        }
        if (mySeq < this._lastPersistedRefreshSeq) {
          return {
            ok: true,
            roster: this.getCachedRosterSync(),
            refreshedAt: this._rosterFetchedAt,
            superseded: true
          };
        }
        this._lastPersistedRefreshSeq = mySeq;
        // Persist projected whitelist roster ONLY; NEVER delete rows from member_links.
        const refreshedAt = this.persistRosterCache(checked.roster, "github");
        return { ok: true, roster: checked.roster, refreshedAt };
      } catch (err) {
        return { ok: false, status: 503, error: `GitHub 로스터 갱신 중 네트워크 오류: ${(err && err.message) || err}` };
      }
    })();

    this._rosterRefreshByTok.set(tokKey, run);
    try {
      return await run;
    } finally {
      if (this._rosterRefreshByTok.get(tokKey) === run) this._rosterRefreshByTok.delete(tokKey);
    }
  }

  getWorldMeta() {
    const rows = this.sql.exec("SELECT k, v FROM meta WHERE k IN ('world_id', 'owner_key', 'owner_name', 'allow_visitors', 'visitor_access')").toArray();
    const m = {};
    for (const r of rows) m[r.k] = r.v;
    const visitorAccess = normalizeVisitorAccess(m.visitor_access, m.allow_visitors === "1");
    return {
      worldId: m.world_id || "main",
      ownerKey: m.owner_key || "",
      ownerName: m.owner_name || "",
      allowVisitors: visitorAccess !== "view",
      visitorAccess
    };
  }

  // visitorAccess wins when given; a bare allowVisitors (older clients) maps to "all" or "view".
  setWorldMeta(worldId, ownerKey, ownerName, allowVisitors, visitorAccess) {
    if (worldId) this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('world_id', ?)", worldId);
    if (ownerKey !== undefined) this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('owner_key', ?)", String(ownerKey || ""));
    if (ownerName !== undefined) this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('owner_name', ?)", String(ownerName || ""));
    if (visitorAccess === undefined && allowVisitors === undefined) return;
    const access = normalizeVisitorAccess(visitorAccess, Boolean(allowVisitors));
    this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('visitor_access', ?)", access);
    this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('allow_visitors', ?)", access !== "view" ? "1" : "0");
  }

  getRoomsSnapshot() {
    const out = {};
    for (const id of ROOM_IDS) out[id] = { owner: "", ownerKey: "", roommates: [] };
    const rows = this.sql.exec("SELECT id, owner, owner_key FROM rooms").toArray();
    for (const r of rows) {
      if (ROOM_IDS.has(r.id)) {
        out[r.id] = { owner: r.owner || "", ownerKey: r.owner_key || "", roommates: [] };
      }
    }
    const members = this.sql
      .exec("SELECT room_id, member_key, member_name FROM room_members ORDER BY added_at ASC")
      .toArray();
    for (const m of members) {
      if (out[m.room_id]) {
        out[m.room_id].roommates.push({ memberKey: m.member_key, memberName: m.member_name || "" });
      }
    }
    return out;
  }

  getRoomMembers(roomId) {
    return this.sql.exec("SELECT member_key, member_name FROM room_members WHERE room_id = ?", roomId).toArray();
  }

  readCell(k) {
    const row = this.sql
      .exec("SELECT block_id, guest_cid, expires_at, author_key FROM diff_add WHERE k = ?", k)
      .toArray()[0];
    if (row) {
      return {
        placed: true,
        block: row.block_id,
        author: row.author_key || normKey(row.guest_cid),
        guestCid: row.guest_cid || "",
        expiresAt: typeof row.expires_at === "number" ? row.expires_at : null
      };
    }
    const removed = this.sql.exec("SELECT k FROM diff_del WHERE k = ?", k).toArray().length > 0;
    return { placed: false, block: removed ? REMOVED_BASE : "", author: "", guestCid: "", expiresAt: null };
  }

  writeCell(k, cell) {
    if (!cell.block || cell.block === REMOVED_BASE) {
      this.sql.exec("DELETE FROM diff_add WHERE k = ?", k);
      if (cell.block) this.sql.exec("INSERT OR IGNORE INTO diff_del (k) VALUES (?)", k);
      else this.sql.exec("DELETE FROM diff_del WHERE k = ?", k);
      return;
    }
    const expiresAt = typeof cell.expiresAt === "number" ? cell.expiresAt : null;
    // A timed block keeps the removed-base marker underneath so the hole returns when it expires.
    if (expiresAt === null) this.sql.exec("DELETE FROM diff_del WHERE k = ?", k);
    this.sql.exec(
      "INSERT OR REPLACE INTO diff_add (k, block_id, guest_cid, expires_at, author_key, placed_at) VALUES (?, ?, ?, ?, ?, ?)",
      k,
      cell.block,
      cell.guestCid || null,
      expiresAt,
      cell.author || "",
      Math.floor(Date.now() / 1000)
    );
  }

  cellUpdateEvent(cid, k, cell) {
    const [x, y, z] = parseCellKey(k);
    if (cell.block && cell.block !== REMOVED_BASE) {
      return { type: "block_update", cid, op: "set", x, y, z, blockId: cell.block };
    }
    // restoreBase separates "base block is back" from "base block is gone"; older clients ignore it.
    return { type: "block_update", cid, op: "del", x, y, z, restoreBase: cell.block !== REMOVED_BASE };
  }

  appendEditLog(actorKey, op, k, prev, nextBlock) {
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    this.sql.exec(
      "INSERT INTO edit_log (ts, actor_key, op, k, prev_block, prev_author, next_block, prev_expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      nowSec,
      actorKey,
      op,
      k,
      prev.block,
      prev.author,
      nextBlock,
      prev.expiresAt
    );
    if (nowMs >= this.nextEditLogPruneAt) {
      this.nextEditLogPruneAt = nowMs + EDIT_LOG_PRUNE_INTERVAL_MS;
      this.sql.exec("DELETE FROM edit_log WHERE ts < ?", nowSec - EDIT_LOG_RETENTION_SEC);
    }
  }

  // Counted once per author and then kept in step by adjustAuthorZoneCount, so placing a block
  // does not re-read every row the author owns.
  getAuthorZoneCounts(authorKey) {
    let counts = this.authorZoneCounts.get(authorKey);
    if (!counts) {
      counts = { rooftop: 0, building: 0, outdoor: 0 };
      for (const row of this.sql.exec("SELECT k FROM diff_add WHERE author_key = ?", authorKey).toArray()) {
        const pos = parseCellKey(row.k);
        if (pos) counts[blockZoneOf(pos[0], pos[1], pos[2])] += 1;
      }
      this.authorZoneCounts.set(authorKey, counts);
    }
    return counts;
  }

  adjustAuthorZoneCount(authorKey, zone, delta) {
    const counts = this.authorZoneCounts.get(authorKey);
    if (counts) counts[zone] = Math.max(0, counts[zone] + delta);
  }

  tryCrossAuthorEdit(actorKey) {
    const nowMs = Date.now();
    const rec = this.crossAuthorEdits.get(actorKey) || { times: [], lockedUntil: 0 };
    if (rec.lockedUntil > nowMs) return false;
    rec.times = rec.times.filter((t) => t > nowMs - CROSS_AUTHOR_WINDOW_MS);
    const allowed = rec.times.length < CROSS_AUTHOR_EDIT_LIMIT;
    if (allowed) {
      rec.times.push(nowMs);
    } else {
      rec.times = [];
      rec.lockedUntil = nowMs + CROSS_AUTHOR_WINDOW_MS;
    }
    this.crossAuthorEdits.set(actorKey, rec);
    return allowed;
  }

  // Reverts the actor's edits since sinceTs. Cells someone else edited afterwards, or whose current
  // state no longer matches the log (expired block, world reset), are left alone and counted as skipped.
  undoActorEdits(actorKey, sinceTs, undoneBy) {
    const nowSec = Date.now() / 1000;
    const rows = this.sql
      .exec(
        "SELECT seq, k, prev_block, prev_author, prev_expires_at, next_block FROM edit_log WHERE actor_key = ? AND ts >= ? ORDER BY seq DESC",
        actorKey,
        sinceTs
      )
      .toArray();
    const cells = new Map();
    for (const row of rows) {
      let cell = cells.get(row.k);
      if (!cell) {
        const other = this.sql
          .exec("SELECT MAX(seq) AS seq FROM edit_log WHERE k = ? AND actor_key != ?", row.k, actorKey)
          .one();
        cell = { latest: row, oldest: row, otherSeq: (other && other.seq) || 0 };
        cells.set(row.k, cell);
      } else if (row.seq > cell.otherSeq) {
        // Stop at the last edit by someone else so their block is what comes back.
        cell.oldest = row;
      }
    }

    const reverted = [];
    let skipped = 0;
    for (const [k, cell] of cells) {
      const current = this.readCell(k);
      if (cell.otherSeq > cell.latest.seq || current.block !== cell.latest.next_block) {
        skipped += 1;
        continue;
      }
      const { prev_block: prevBlock, prev_author: prevAuthor, prev_expires_at: prevExpiresAt } = cell.oldest;
      const isTimed = typeof prevExpiresAt === "number";
      const target = isTimed && prevExpiresAt <= nowSec
        ? { block: "", author: "", guestCid: "", expiresAt: null }
        : { block: prevBlock, author: prevAuthor, guestCid: isTimed ? prevAuthor : "", expiresAt: isTimed ? prevExpiresAt : null };
      if (target.block === current.block && target.author === current.author) continue;
      this.writeCell(k, target);
      this.appendEditLog(undoneBy, "undo", k, current, target.block);
      reverted.push(this.cellUpdateEvent("__UNDO__", k, target));
    }
    this.authorZoneCounts.clear();
    return { reverted, skipped };
  }

  saveWorldSnapshot(createdBy, reason) {
    const all = (query) => this.sql.exec(query).toArray();
    const propsRows = all("SELECT id, type_id, x, y, z, rot_y, owner_key, meta_json FROM props");
    const usedHashes = new Set();
    for (const r of propsRows) {
      if (!r.meta_json) continue;
      try {
        const m = JSON.parse(r.meta_json);
        if (m && m.screenImageHash) usedHashes.add(m.screenImageHash);
      } catch (_) {}
    }
    const propImages = [];
    for (const h of usedHashes) {
      const imgRow = this.sql.exec("SELECT hash, data, created_at FROM prop_images WHERE hash = ?", h).toArray()[0];
      if (imgRow) propImages.push(imgRow);
    }
    const payload = {
      diffAdd: all("SELECT k, block_id, guest_cid, expires_at, author_key, placed_at FROM diff_add"),
      diffDel: all("SELECT k FROM diff_del").map((r) => r.k),
      props: propsRows,
      propImages,
      rooms: all("SELECT id, owner, owner_key FROM rooms"),
      roomMembers: all("SELECT room_id, member_key, member_name, added_at FROM room_members"),
      doors: all("SELECT room_id, is_open FROM doors"),
      uniques: all("SELECT type_id, owner_key, owner_name, bought_at FROM world_uniques"),
      guestbook: all("SELECT id, author_key, author_name, is_guest, message, created_at FROM guestbook ORDER BY id ASC")
    };
    // Resetting an already empty world must not push a useful snapshot out of the retained set.
    if (Object.values(payload).every((list) => list.length === 0)) return 0;

    const [head, ...rest] = splitSnapshotText(JSON.stringify(payload));
    this.sql.exec(
      "INSERT INTO world_snapshots (created_at, created_by, reason, payload_json) VALUES (?, ?, ?, ?)",
      Date.now(),
      createdBy,
      reason,
      head
    );
    const id = this.sql.exec("SELECT MAX(id) AS id FROM world_snapshots").one().id;
    rest.forEach((chunk, idx) => {
      this.sql.exec("INSERT INTO world_snapshot_chunks (snapshot_id, idx, chunk) VALUES (?, ?, ?)", id, idx, chunk);
    });
    this.sql.exec(
      "DELETE FROM world_snapshots WHERE id NOT IN (SELECT id FROM world_snapshots ORDER BY id DESC LIMIT ?)",
      MAX_WORLD_SNAPSHOTS
    );
    this.sql.exec("DELETE FROM world_snapshot_chunks WHERE snapshot_id NOT IN (SELECT id FROM world_snapshots)");
    return id;
  }

  listWorldSnapshots() {
    return this.sql
      .exec(
        `SELECT id, created_at, created_by, reason,
          LENGTH(CAST(payload_json AS BLOB)) + COALESCE(
            (SELECT SUM(LENGTH(CAST(chunk AS BLOB))) FROM world_snapshot_chunks WHERE snapshot_id = world_snapshots.id), 0
          ) AS bytes
        FROM world_snapshots ORDER BY id DESC`
      )
      .toArray()
      .map((r) => ({ id: r.id, createdAt: r.created_at, createdBy: r.created_by, reason: r.reason, bytes: r.bytes }));
  }

  readWorldSnapshot(id) {
    const row = this.sql.exec("SELECT payload_json FROM world_snapshots WHERE id = ?", id).toArray()[0];
    if (!row) return null;
    const chunks = this.sql
      .exec("SELECT chunk FROM world_snapshot_chunks WHERE snapshot_id = ? ORDER BY idx ASC", id)
      .toArray();
    return JSON.parse(row.payload_json + chunks.map((c) => c.chunk).join(""));
  }

  clearWorldTables() {
    this.sql.exec("DELETE FROM diff_del; DELETE FROM diff_add; DELETE FROM props; DELETE FROM prop_images; DELETE FROM rooms; DELETE FROM room_members; DELETE FROM world_uniques; DELETE FROM doors; DELETE FROM guestbook;");
    this.authorZoneCounts.clear();
  }

  pruneUnusedPropImages() {
    const propsRows = this.sql.exec("SELECT meta_json FROM props WHERE meta_json != ''").toArray();
    const used = new Set();
    for (const r of propsRows) {
      try {
        const m = JSON.parse(r.meta_json);
        if (m && m.screenImageHash) used.add(m.screenImageHash);
      } catch (_) {}
    }
    const stored = this.sql.exec("SELECT hash FROM prop_images").toArray();
    for (const row of stored) {
      if (!used.has(row.hash)) {
        this.sql.exec("DELETE FROM prop_images WHERE hash = ?", row.hash);
      }
    }
  }

  getAshtraySnapshot() {
    const today = getKstDateKey();
    const rows = this.sql.exec("SELECT k, v FROM meta WHERE k IN ('ashtray_date', 'ashtray_count')").toArray();
    const m = {};
    for (const r of rows) m[r.k] = r.v;
    if (m.ashtray_date !== today) return { date: today, count: 0 };
    const count = Math.max(0, Math.min(MAX_ASHTRAY_DAILY_COUNT, Number.parseInt(m.ashtray_count, 10) || 0));
    return { date: today, count };
  }

  incrementAshtrayCount() {
    const cur = this.getAshtraySnapshot();
    const nextCount = Math.min(MAX_ASHTRAY_DAILY_COUNT, cur.count + 1);
    this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('ashtray_date', ?)", cur.date);
    this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('ashtray_count', ?)", String(nextCount));
    return { date: cur.date, count: nextCount };
  }

  getGuestbookSnapshot(limit = 40) {
    const lim = Math.max(1, Math.min(MAX_GUESTBOOK_ENTRIES, Number(limit) || 40));
    return this.sql
      .exec("SELECT id, author_key, author_name, is_guest, message, created_at FROM guestbook ORDER BY id DESC LIMIT ?", lim)
      .toArray()
      .map((r) => ({
        id: r.id,
        authorKey: r.author_key || "",
        authorName: r.author_name || "Guest",
        isGuest: Boolean(r.is_guest),
        message: r.message || "",
        createdAt: r.created_at || 0
      }));
  }

  getRecentActivitySnapshot() {
    const cutoffSec = Math.floor(Date.now() / 1000) - 7 * 86400;
    const rows = this.sql
      .exec(
        "SELECT actor_key, COUNT(*) AS edits, MAX(ts) AS last_ts FROM edit_log WHERE ts >= ? GROUP BY actor_key ORDER BY last_ts DESC LIMIT 12",
        cutoffSec
      )
      .toArray();
    return rows.map((r) => ({
      actorKey: r.actor_key || "",
      edits: Number(r.edits) || 0,
      lastTs: Number(r.last_ts) || 0
    }));
  }

  applyWorldSnapshot(payload) {
    const nowSec = Date.now() / 1000;
    this.clearWorldTables();
    if (Array.isArray(payload.propImages)) {
      for (const img of payload.propImages) {
        if (!img || !img.hash || !img.data) continue;
        this.sql.exec(
          "INSERT OR REPLACE INTO prop_images (hash, data, created_at) VALUES (?, ?, ?)",
          img.hash, img.data, Number(img.created_at) || Date.now()
        );
      }
    }
    for (const r of payload.diffAdd) {
      if (typeof r.expires_at === "number" && r.expires_at <= nowSec) continue;
      this.sql.exec(
        "INSERT OR REPLACE INTO diff_add (k, block_id, guest_cid, expires_at, author_key, placed_at) VALUES (?, ?, ?, ?, ?, ?)",
        r.k, r.block_id, r.guest_cid, r.expires_at, r.author_key, r.placed_at
      );
    }
    for (const k of payload.diffDel) {
      this.sql.exec("INSERT OR IGNORE INTO diff_del (k) VALUES (?)", k);
    }
    for (const r of payload.props) {
      this.sql.exec(
        "INSERT OR REPLACE INTO props (id, type_id, x, y, z, rot_y, owner_key, meta_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        r.id, r.type_id, r.x, r.y, r.z, r.rot_y, r.owner_key, r.meta_json
      );
    }
    for (const r of payload.rooms) {
      this.sql.exec("INSERT OR REPLACE INTO rooms (id, owner, owner_key) VALUES (?, ?, ?)", r.id, r.owner, r.owner_key);
    }
    for (const r of payload.roomMembers) {
      this.sql.exec(
        "INSERT OR REPLACE INTO room_members (room_id, member_key, member_name, added_at) VALUES (?, ?, ?, ?)",
        r.room_id, r.member_key, r.member_name, r.added_at
      );
    }
    for (const r of payload.doors) {
      this.sql.exec("INSERT OR REPLACE INTO doors (room_id, is_open) VALUES (?, ?)", r.room_id, r.is_open);
    }
    for (const r of payload.uniques) {
      this.sql.exec(
        "INSERT OR REPLACE INTO world_uniques (type_id, owner_key, owner_name, bought_at) VALUES (?, ?, ?, ?)",
        r.type_id, r.owner_key, r.owner_name, r.bought_at
      );
    }
    if (Array.isArray(payload.guestbook)) {
      for (const g of payload.guestbook) {
        if (!g || !g.message) continue;
        this.sql.exec(
          "INSERT OR REPLACE INTO guestbook (id, author_key, author_name, is_guest, message, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          g.id, g.author_key || "", g.author_name || "Guest", g.is_guest ? 1 : 0, g.message, Number(g.created_at) || 0
        );
      }
    }
  }

  buildInitPayload(excludeCid, options = {}) {
    const delRows = this.sql.exec("SELECT k FROM diff_del").toArray().map((r) => r.k);
    const addRows = this.sql
      .exec("SELECT k, block_id FROM diff_add ORDER BY k ASC")
      .toArray()
      .map((r) => [r.k, r.block_id]);
    const chatRows = this.sql
      .exec("SELECT id, name, color, text FROM chat ORDER BY seq DESC LIMIT 25")
      .toArray()
      .reverse()
      .filter((r) => {
        const t = String(r.text || "");
        return !(t.startsWith("[PEBBLE:") || t.startsWith("[COIN_SEND:") || t.startsWith("[UNIQUE_BOUGHT:") || t.startsWith("[VEH:"));
      });
    const worldMeta = this.getWorldMeta();
    return {
      type: "init",
      worldId: worldMeta.worldId,
      worldMeta,
      players: this.getActivePlayers(excludeCid),
      diff: { del: delRows, add: addRows },
      rooms: this.getRoomsSnapshot(),
      props: this.getPropsSnapshot({ inlineImages: !options.omitInlineImages }),
      uniques: this.getUniquesSnapshot(),
      doors: this.getDoorsSnapshot(),
      chat: chatRows,
      ashtray: this.getAshtraySnapshot(),
      guestbook: this.getGuestbookSnapshot(30),
      recentActivity: this.getRecentActivitySnapshot(),
      serverTimeMs: Date.now()
    };
  }

  // Re-sends the full state as a regular "init", respecting each socket's imgRef preference.
  broadcastFullState(notice) {
    let rawInline = null;
    let rawRef = null;
    for (const client of this.ctx.getWebSockets()) {
      if (client.readyState !== WebSocket.OPEN) continue;
      let att = null;
      try { att = client.deserializeAttachment(); } catch (_) {}
      const wantsRef = Boolean(att && att.imgRef);
      try {
        if (wantsRef) {
          if (rawRef === null) rawRef = JSON.stringify({ ...this.buildInitPayload(undefined, { omitInlineImages: true }), notice });
          client.send(rawRef);
        } else {
          if (rawInline === null) rawInline = JSON.stringify({ ...this.buildInitPayload(undefined, { omitInlineImages: false }), notice });
          client.send(rawInline);
        }
      } catch (_) {}
    }
  }

  isWorldReadOnly() {
    const row = this.sql.exec("SELECT v FROM meta WHERE k = 'read_only'").toArray()[0];
    return Boolean(row && row.v === "1");
  }

  checkMigrationToken(request) {
    const expected = String((this.env && this.env.MIGRATION_TOKEN) || "").trim();
    if (!expected) {
      return { ok: false, status: 503, error: "MIGRATION_TOKEN secret is not configured" };
    }
    const provided = String(request.headers.get("X-YHIH-Migration-Token") || "").trim();
    if (!constantTimeEqual(provided, expected)) {
      return { ok: false, status: 403, error: "Invalid migration token" };
    }
    return { ok: true };
  }

  exportWorldNdjson(includeVisitorLogs) {
    const worldMeta = this.getWorldMeta();
    const isMain = !worldMeta.worldId || worldMeta.worldId === "main";
    const tables = [...DO_WORLD_EXPORT_TABLES];
    if (isMain) {
      tables.push(...DO_MAIN_GLOBAL_TABLES);
      if (includeVisitorLogs) tables.push("visitor_logs");
    }
    const rowCounts = {};
    const recordLines = [];
    for (const table of tables) {
      const cols = DO_EXPORT_SPECS[table];
      const whereClause = table === "meta" ? " WHERE k != 'read_only'" : "";
      const rows = this.sql.exec(`SELECT ${cols.join(", ")} FROM ${table}${whereClause}`).toArray();
      rowCounts[table] = rows.length;
      for (const row of rows) {
        recordLines.push(JSON.stringify({ table, row }));
      }
    }
    const headerLine = JSON.stringify({
      header: true,
      version: 1,
      worldId: worldMeta.worldId || "main",
      tables,
      rowCounts,
      exportedAt: Date.now()
    });
    return [headerLine, ...recordLines].join("\n") + "\n";
  }

  importWorldNdjson(ndjsonText, replace, expectedWorldId) {
    const rawLines = String(ndjsonText || "").split(/\r?\n/);
    const grouped = new Map();
    let hasHeader = false;
    let headerWorldId = "";
    let headerTables = null;
    let headerRowCounts = null;
    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let rec;
      try {
        rec = JSON.parse(trimmed);
      } catch (_) {
        return { ok: false, status: 400, error: "Invalid NDJSON line" };
      }
      if (rec && rec.header) {
        hasHeader = true;
        if (typeof rec.worldId === "string") headerWorldId = rec.worldId.trim();
        if (Array.isArray(rec.tables)) {
          headerTables = rec.tables.filter((t) => typeof t === "string" && Object.hasOwn(DO_EXPORT_SPECS, t));
        }
        if (rec.rowCounts && typeof rec.rowCounts === "object" && !Array.isArray(rec.rowCounts)) {
          headerRowCounts = rec.rowCounts;
        }
        continue;
      }
      if (
        !rec ||
        typeof rec.table !== "string" ||
        !Object.hasOwn(DO_EXPORT_SPECS, rec.table) ||
        !rec.row ||
        typeof rec.row !== "object" ||
        Array.isArray(rec.row)
      ) {
        return { ok: false, status: 400, error: `Unsupported or malformed table record: ${rec && rec.table}` };
      }
      if (rec.table === "meta" && rec.row.k === "read_only") continue;
      if (!grouped.has(rec.table)) grouped.set(rec.table, []);
      grouped.get(rec.table).push(rec.row);
    }

    const targetWorldId = expectedWorldId || this.getWorldMeta().worldId || "main";
    if (replace && !hasHeader) {
      return { ok: false, status: 400, error: "NDJSON header record is required when replace=1" };
    }
    if (replace && !headerRowCounts) {
      return { ok: false, status: 400, error: "NDJSON header rowCounts is required when replace=1" };
    }
    if (hasHeader && (!headerWorldId || headerWorldId !== targetWorldId)) {
      return {
        ok: false,
        status: 400,
        error: `NDJSON worldId "${headerWorldId}" does not match target world "${targetWorldId}"`
      };
    }
    if (headerRowCounts) {
      const checkedTables = new Set([...Object.keys(headerRowCounts), ...grouped.keys()]);
      for (const tbl of checkedTables) {
        if (!Object.hasOwn(DO_EXPORT_SPECS, tbl)) {
          return { ok: false, status: 400, error: `Unknown table in header rowCounts: ${tbl}` };
        }
        const expectedCnt = Number(headerRowCounts[tbl] || 0);
        const actualCnt = grouped.has(tbl) ? grouped.get(tbl).length : 0;
        if (!Number.isInteger(expectedCnt) || expectedCnt < 0 || actualCnt !== expectedCnt) {
          return {
            ok: false,
            status: 400,
            error: `NDJSON row count mismatch for ${tbl}: header expects ${expectedCnt}, payload has ${actualCnt}`
          };
        }
      }
    }

    if (!this.ctx || !this.ctx.storage || typeof this.ctx.storage.transactionSync !== "function") {
      return { ok: false, status: 503, error: "Transactional storage is unavailable" };
    }

    const counts = {};
    try {
      this.ctx.storage.transactionSync(() => {
        if (replace) {
          const toClear = new Set(headerTables && headerTables.length > 0 ? headerTables : grouped.keys());
          for (const table of grouped.keys()) toClear.add(table);
          for (const table of toClear) {
            if (table === "meta") {
              this.sql.exec("DELETE FROM meta WHERE k != 'read_only'");
            } else {
              this.sql.exec(`DELETE FROM ${table}`);
            }
          }
        }
        for (const [table, rows] of grouped.entries()) {
          const cols = DO_EXPORT_SPECS[table];
          const placeholders = cols.map(() => "?").join(", ");
          const sqlText = `INSERT OR REPLACE INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`;
          for (const row of rows) {
            const vals = cols.map((c) => (row[c] === undefined ? null : row[c]));
            this.sql.exec(sqlText, ...vals);
          }
          counts[table] = rows.length;
        }
      });
    } catch (err) {
      return { ok: false, status: 400, error: `Import failed: ${String(err && err.message ? err.message : err)}` };
    }
    this.authorZoneCounts.clear();
    return { ok: true, status: 200, counts };
  }

  findUnclaimedRoomAt(x, y, z) {
    const room = findRoomInteriorAt(x, y, z);
    if (!room) return null;
    const info = this.sql.exec("SELECT owner_key FROM rooms WHERE id = ?", room.id).toArray()[0];
    return info && info.owner_key ? null : room;
  }

  sanitizeScreenMeta(raw) {
    if (!raw || typeof raw !== "object") return null;
    const screenTitle = String(raw.screenTitle || "").trim().slice(0, 80);
    const screenText = String(raw.screenText || "").trim().slice(0, 500);
    let screenImage = String(raw.screenImage || "").trim();
    const okImg =
      screenImage.length <= 125000 &&
      (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(screenImage) ||
        /^https:\/\/[^\s"'<>]{6,500}$/i.test(screenImage));
    if (!okImg) screenImage = "";
    const rawHash = String(raw.screenImageHash || "").trim();
    let screenImageHash = /^img_\d+_[0-9a-f]{16,64}$/.test(rawHash) ? rawHash : "";
    let resolvedHash = "";
    if (!screenImage && screenImageHash) {
      const found = this.sql.exec("SELECT data FROM prop_images WHERE hash = ?", screenImageHash).toArray()[0];
      if (found && found.data) {
        screenImage = found.data;
        resolvedHash = screenImageHash;
      } else {
        screenImageHash = "";
      }
    }
    if (!screenTitle && !screenText && !screenImage) return null;
    return { screenTitle, screenText, screenImage, screenImageHash: resolvedHash };
  }

  storePropMetaSync(cleanMeta, precomputedHash) {
    if (!cleanMeta) return { storageJson: "", publicMeta: undefined };
    const { screenTitle, screenText, screenImage } = cleanMeta;
    const hash = precomputedHash || cleanMeta.screenImageHash || "";
    if (screenImage && screenImage.startsWith("data:image/") && hash) {
      this.sql.exec(
        "INSERT OR IGNORE INTO prop_images (hash, data, created_at) VALUES (?, ?, ?)",
        hash,
        screenImage,
        Date.now()
      );
      return {
        storageJson: JSON.stringify({ screenTitle, screenText, screenImageHash: hash }),
        publicMeta: { screenTitle, screenText, screenImage, screenImageHash: hash }
      };
    }
    return {
      storageJson: JSON.stringify({ screenTitle, screenText, screenImage }),
      publicMeta: { screenTitle, screenText, screenImage }
    };
  }

  async storePropMeta(cleanMeta) {
    if (!cleanMeta) return { storageJson: "", publicMeta: undefined };
    const { screenImage } = cleanMeta;
    const hash = screenImage && screenImage.startsWith("data:image/") ? await hashPropImageData(screenImage) : "";
    return this.storePropMetaSync(cleanMeta, hash);
  }

  getPropsSnapshot(options = {}) {
    const inlineImages = options.inlineImages !== false;
    const rows = this.sql
      .exec("SELECT id, type_id, x, y, z, rot_y, owner_key, meta_json FROM props")
      .toArray();
    const imageCache = new Map();
    const loadImage = (hash) => {
      if (imageCache.has(hash)) return imageCache.get(hash);
      const row = this.sql.exec("SELECT data FROM prop_images WHERE hash = ?", hash).toArray()[0];
      const val = row && row.data ? row.data : "";
      imageCache.set(hash, val);
      return val;
    };
    return rows.map((r) => {
      let meta = null;
      if (r.meta_json) {
        try { meta = JSON.parse(r.meta_json); } catch (_) {}
      }
      if (meta && meta.screenImageHash) {
        if (inlineImages) {
          const data = loadImage(meta.screenImageHash);
          meta = {
            screenTitle: meta.screenTitle || "",
            screenText: meta.screenText || "",
            screenImage: data,
            screenImageHash: meta.screenImageHash
          };
        } else {
          meta = {
            screenTitle: meta.screenTitle || "",
            screenText: meta.screenText || "",
            screenImage: "",
            screenImageHash: meta.screenImageHash
          };
        }
      }
      return {
        id: r.id,
        typeId: r.type_id,
        x: r.x,
        y: r.y,
        z: r.z,
        rotY: r.rot_y,
        ownerKey: r.owner_key || "",
        meta: meta || undefined
      };
    });
  }

  getUniquesSnapshot() {
    return this.sql
      .exec("SELECT type_id, owner_key, owner_name FROM world_uniques")
      .toArray()
      .map((r) => ({
        typeId: r.type_id,
        ownerKey: r.owner_key,
        ownerName: r.owner_name
      }));
  }

  getDoorsSnapshot() {
    const out = {};
    const rows = this.sql.exec("SELECT room_id, is_open FROM doors").toArray();
    for (const r of rows) {
      out[r.room_id] = Boolean(r.is_open);
    }
    return out;
  }

  getActivePlayers(excludeCid) {
    const seen = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      let att = null;
      try {
        att = ws.deserializeAttachment();
      } catch (_) {}
      if (att && att.player && att.cid && att.cid !== excludeCid) {
        seen.set(att.cid, publicPlayer(att.player));
      }
    }
    return Array.from(seen.values());
  }

  findSocketByCid(cid, requiredAuth = null) {
    for (const ws of this.ctx.getWebSockets()) {
      let att = null;
      try {
        att = ws.deserializeAttachment();
      } catch (_) {}
      if (!att || att.cid !== cid) continue;
      if (requiredAuth && !isSameVerifiedIdentity(att, requiredAuth)) continue;
      return { ws, att };
    }
    return null;
  }

  broadcast(payload, excludeCid) {
    const raw = JSON.stringify(payload);
    for (const client of this.ctx.getWebSockets()) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (excludeCid) {
        let att = null;
        try {
          att = client.deserializeAttachment();
        } catch (_) {}
        if (att && att.cid === excludeCid) continue;
      }
      try {
        client.send(raw);
      } catch (_) {}
    }
  }

  async verifyLocalTicket(token) {
    const t = String(token || "").trim();
    const nowMs = Date.now();
    if (t.startsWith("gst_")) {
      const row = this.sql
        .exec("SELECT name, email, affiliation, expires_at, revoked FROM guest_sessions WHERE token = ?", t)
        .toArray()[0];
      if (!row || row.revoked || row.expires_at <= nowMs) {
        return { ok: false };
      }
      const displayName = row.affiliation ? `${row.name} (${row.affiliation})` : row.name;
      const ownerKey = await hashGuestOwnerKey(row.email);
      return {
        ok: true,
        kind: "guest",
        name: displayName.slice(0, 24),
        ghLogin: "",
        ownerKey,
        isAdmin: false
      };
    }
    if (t.startsWith("ghs_")) {
      const row = this.sql
        .exec("SELECT gh_login, gh_name, is_admin, expires_at FROM gh_ws_tickets WHERE token = ?", t)
        .toArray()[0];
      if (!row || row.expires_at <= nowMs) {
        return { ok: false };
      }
      return {
        ok: true,
        kind: "github",
        name: row.gh_name || row.gh_login,
        ghLogin: row.gh_login,
        ownerKey: normKey(row.gh_login),
        isAdmin: Boolean(row.is_admin)
      };
    }
    return { ok: false };
  }

  async scheduleNextGuestAlarm() {
    const row = this.sql
      .exec("SELECT MIN(expires_at) AS next_exp FROM diff_add WHERE expires_at IS NOT NULL")
      .one();
    if (row && typeof row.next_exp === "number" && Number.isFinite(row.next_exp)) {
      await this.ctx.storage.setAlarm(Math.max(Date.now() + 500, Math.ceil(row.next_exp * 1000)));
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }

  async reapExpiredGuestBlocks() {
    if (this.isWorldReadOnly()) return 0;
    const nowSec = Date.now() / 1000;
    const expired = this.sql
      .exec("SELECT k FROM diff_add WHERE expires_at IS NOT NULL AND expires_at <= ?", nowSec)
      .toArray();
    if (expired.length === 0) return 0;

    this.sql.exec("DELETE FROM diff_add WHERE expires_at IS NOT NULL AND expires_at <= ?", nowSec);
    for (const row of expired) {
      if (parseCellKey(row.k)) this.broadcast(this.cellUpdateEvent("__EXPIRE__", row.k, this.readCell(row.k)));
    }
    await this.scheduleNextGuestAlarm();
    return expired.length;
  }

  async alarm() {
    if (this.isWorldReadOnly()) {
      await this.ctx.storage.setAlarm(Date.now() + 60000);
      return;
    }
    await this.reapExpiredGuestBlocks();
    await this.scheduleNextGuestAlarm();
  }

  async fetch(request) {
    const url = new URL(request.url);
    // Trust only the internal header stamped by default.fetch on world-scoped routes.
    const doWorldHeader = request.headers.get("X-YHIH-DO-World");
    if (doWorldHeader === "main") {
      const curMeta = this.getWorldMeta();
      if (curMeta.worldId !== "main") {
        this.setWorldMeta("main", "", "", true, "all");
      }
    } else if (doWorldHeader) {
      const reqWorldId = sanitizeWorldId(doWorldHeader);
      if (reqWorldId !== "main") {
        const curMeta = this.getWorldMeta();
        if (curMeta.worldId !== reqWorldId) {
          const defOwner = reqWorldId.replace(/^home-/, "");
          this.setWorldMeta(reqWorldId, curMeta.ownerKey || defOwner, curMeta.ownerName || defOwner);
        }
      }
    }
    if (url.pathname === "/api/admin/freeze" && request.method === "POST") {
      const auth = this.checkMigrationToken(request);
      if (!auth.ok) return jsonResponse(request, auth.status, { error: auth.error });
      let data = {};
      try { data = await request.json(); } catch (_) {
        return jsonResponse(request, 400, { error: "Invalid JSON" });
      }
      if (!data || typeof data.readOnly !== "boolean") {
        return jsonResponse(request, 400, { error: "readOnly must be a boolean" });
      }
      const readOnly = data.readOnly;
      this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('read_only', ?)", readOnly ? "1" : "0");
      return jsonResponse(request, 200, { ok: true, worldId: this.getWorldMeta().worldId, readOnly });
    }

    if (url.pathname === "/api/admin/export" && request.method === "GET") {
      const auth = this.checkMigrationToken(request);
      if (!auth.ok) return jsonResponse(request, auth.status, { error: auth.error });
      const includeVisitorLogs = url.searchParams.get("includeVisitorLogs") === "1";
      const body = this.exportWorldNdjson(includeVisitorLogs);
      return new Response(body, {
        status: 200,
        headers: {
          ...buildCorsHeaders(request),
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }

    if (url.pathname === "/api/admin/import" && request.method === "POST") {
      const auth = this.checkMigrationToken(request);
      if (!auth.ok) return jsonResponse(request, auth.status, { error: auth.error });
      const rawWorld = url.searchParams.get("world");
      if (rawWorld !== null) {
        const trimmed = String(rawWorld).trim();
        const sanitized = sanitizeWorldId(trimmed);
        if (trimmed && trimmed !== "main" && trimmed !== "main-311" && sanitized !== trimmed) {
          return jsonResponse(request, 400, { error: `Invalid target world parameter: ${trimmed}` });
        }
      }
      const replace = url.searchParams.get("replace") !== "0";
      const text = await request.text();
      const targetWorldId = this.getWorldMeta().worldId || "main";
      const res = this.importWorldNdjson(text, replace, targetWorldId);
      if (!res.ok) return jsonResponse(request, res.status, { error: res.error });
      await this.scheduleNextGuestAlarm();
      return jsonResponse(request, 200, { ok: true, worldId: this.getWorldMeta().worldId, counts: res.counts });
    }

    if (url.pathname === "/api/auth-config" && request.method === "GET") {
      return jsonResponse(request, 200, {
        ok: true,
        googleClientId: getGoogleClientId(this.env)
      });
    }

    if (url.pathname === "/api/google-login" && request.method === "POST") {
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }
      const ipHash = request.headers.get("X-YHIH-IP-Hash") || (await hashIpAddr(request.headers.get("CF-Connecting-IP") || ""));
      if (!this.checkRateLimit(`ip:${ipHash}`, "google_login", 30, 600000)) {
        return jsonResponse(request, 429, { error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." });
      }
      const googleClientId = getGoogleClientId(this.env);
      if (!googleClientId) {
        return jsonResponse(request, 503, { error: "Google 로그인이 아직 설정되지 않았습니다." });
      }
      let data = null;
      try {
        data = await request.json();
      } catch (_) {
        return jsonResponse(request, 400, { error: "Invalid JSON" });
      }
      const credential = String((data && data.credential) || "").trim();
      if (!credential || credential.length < 40) {
        return jsonResponse(request, 400, { error: "유효한 Google 인증 토큰이 없습니다." });
      }

      let gInfo = null;
      try {
        const gRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
        if (!gRes.ok) {
          return jsonResponse(request, 401, { error: "Google 인증 검증에 실패했습니다. 다시 시도해 주세요." });
        }
        gInfo = await gRes.json();
      } catch (_) {
        return jsonResponse(request, 502, { error: "Google 인증 서버 연결 실패" });
      }

      const aud = String((gInfo && gInfo.aud) || "").trim();
      const email = String((gInfo && gInfo.email) || "").trim().toLowerCase();
      const emailVerified = gInfo && (gInfo.email_verified === true || gInfo.email_verified === "true");
      const expMs = Number((gInfo && gInfo.exp) || 0) * 1000;
      if (aud !== googleClientId) {
        return jsonResponse(request, 401, { error: "잘못된 Google 클라이언트 토큰입니다." });
      }
      if (!emailVerified || !isValidEmail(email)) {
        return jsonResponse(request, 401, { error: "이메일 인증이 완료된 Google 계정만 입장할 수 있습니다." });
      }
      if (!Number.isFinite(expMs) || expMs <= Date.now()) {
        return jsonResponse(request, 401, { error: "Google 인증 토큰이 만료되었습니다. 다시 로그인해 주세요." });
      }

      const fallbackName = email.split("@")[0] || "Visitor";
      const name = sanitizeVisitorText((gInfo && gInfo.name) || fallbackName, 24) || fallbackName.slice(0, 24);
      const affiliation = sanitizeVisitorText((gInfo && gInfo.hd) || "", 40);
      const picture = sanitizeVisitorText((gInfo && gInfo.picture) || "", 300);
      const nowMs = Date.now();
      const expiresAt = nowMs + GUEST_SESSION_TTL_MS;
      const device = detectDeviceLabel(request.headers.get("User-Agent") || "");
      const token = generateSessionToken("gst_");
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }

      this.sql.exec("DELETE FROM guest_sessions WHERE expires_at < ?", nowMs - 86400000);
      this.sql.exec(
        "INSERT INTO guest_sessions (token, name, email, affiliation, ip_hash, device, created_at, expires_at, revoked) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)",
        token,
        name,
        email,
        affiliation,
        ipHash,
        device,
        nowMs,
        expiresAt
      );
      const existingLog = this.sql.exec("SELECT id, visit_count FROM visitor_logs WHERE email = ?", email).toArray()[0];
      if (existingLog) {
        this.sql.exec(
          "UPDATE visitor_logs SET name = ?, affiliation = ?, ip_hash = ?, device = ?, last_seen_at = ?, visit_count = ? WHERE id = ?",
          name,
          affiliation,
          ipHash,
          device,
          nowMs,
          (existingLog.visit_count || 1) + 1,
          existingLog.id
        );
      } else {
        this.sql.exec(
          "INSERT INTO visitor_logs (email, name, affiliation, ip_hash, device, world_id, first_seen_at, last_seen_at, visit_count) VALUES (?, ?, ?, ?, ?, 'main', ?, ?, 1)",
          email,
          name,
          affiliation,
          ipHash,
          device,
          nowMs,
          nowMs
        );
      }
      const displayName = name.slice(0, 24);
      const guestOwnerKey = await hashGuestOwnerKey(email);
      return jsonResponse(request, 200, {
        ok: true,
        token,
        guest: {
          name,
          affiliation,
          displayName,
          emailMasked: maskEmail(email),
          ownerKey: guestOwnerKey,
          picture,
          expiresAt
        }
      });
    }

    if (url.pathname === "/api/guest-session" && request.method === "GET") {
      const auth = request.headers.get("Authorization") || "";
      const m = auth.match(/^Bearer\s+(.+)$/i);
      const token = (m && m[1] ? m[1].trim() : String(url.searchParams.get("token") || "").trim());
      if (!token || !token.startsWith("gst_")) {
        return jsonResponse(request, 401, { ok: false, error: "방문자 임시 세션이 없습니다." });
      }
      const row = this.sql
        .exec("SELECT token, name, email, affiliation, expires_at, revoked FROM guest_sessions WHERE token = ?", token)
        .toArray()[0];
      const nowMs = Date.now();
      if (!row || row.revoked || row.expires_at <= nowMs) {
        return jsonResponse(request, 401, { ok: false, error: "방문자 임시 세션이 만료되었습니다. 다시 입력해 주세요." });
      }
      const displayName = row.affiliation ? `${row.name} (${row.affiliation})` : row.name;
      const guestOwnerKey = await hashGuestOwnerKey(row.email);
      return jsonResponse(request, 200, {
        ok: true,
        guest: {
          name: row.name,
          affiliation: row.affiliation || "",
          displayName: displayName.slice(0, 24),
          emailMasked: maskEmail(row.email),
          ownerKey: guestOwnerKey,
          expiresAt: row.expires_at
        }
      });
    }

    if (url.pathname === "/api/ws-ticket" && request.method === "POST") {
      const ghUser = await verifyGithubBearer(request, this.env);
      if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
      const nowMs = Date.now();
      const expiresAt = nowMs + GH_TICKET_TTL_MS;
      const ticket = generateSessionToken("ghs_");
      this.sql.exec("DELETE FROM gh_ws_tickets WHERE expires_at < ?", nowMs);
      this.sql.exec(
        "INSERT INTO gh_ws_tickets (token, gh_login, gh_name, is_admin, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
        ticket,
        ghUser.login,
        ghUser.name || ghUser.login,
        ghUser.isAdmin ? 1 : 0,
        nowMs,
        expiresAt
      );
      return jsonResponse(request, 200, {
        ok: true,
        ticket,
        ghLogin: ghUser.login,
        isAdmin: Boolean(ghUser.isAdmin),
        isHuiyeol: Boolean(ghUser.isAdmin),
        expiresAt
      });
    }

    if (url.pathname === "/internal/verify-ws-token" && request.method === "GET") {
      const token = String(url.searchParams.get("gt") || "").trim();
      const wid = sanitizeWorldId(url.searchParams.get("world") || "main");
      const nowMs = Date.now();
      if (wid !== "main" && this.isWorldReadOnly()) {
        const reg = this.sql.exec("SELECT 1 FROM personal_worlds WHERE world_id = ?", wid).toArray()[0];
        if (!reg) {
          return jsonResponse(request, 503, { ok: false, error: "월드 이관 작업 중 새 개인 월드를 생성할 수 없습니다." });
        }
      }
      if (token.startsWith("gst_")) {
        const row = this.sql
          .exec("SELECT name, email, affiliation, expires_at, revoked FROM guest_sessions WHERE token = ?", token)
          .toArray()[0];
        if (!row || row.revoked || row.expires_at <= nowMs) {
          return jsonResponse(request, 401, { ok: false, error: "방문자 임시 세션이 만료되었거나 차단되었습니다." });
        }
        if (!this.isWorldReadOnly()) {
          this.sql.exec(
            "UPDATE visitor_logs SET last_seen_at = ?, world_id = ? WHERE email = ?",
            nowMs,
            wid,
            row.email
          );
        }
        const displayName = row.affiliation ? `${row.name} (${row.affiliation})` : row.name;
        const guestOwnerKey = await hashGuestOwnerKey(row.email);
        return jsonResponse(request, 200, {
          ok: true,
          kind: "guest",
          name: displayName.slice(0, 24),
          ghLogin: "",
          ownerKey: guestOwnerKey,
          isAdmin: false
        });
      }
      if (token.startsWith("ghs_")) {
        const row = this.sql
          .exec("SELECT gh_login, gh_name, is_admin, expires_at FROM gh_ws_tickets WHERE token = ?", token)
          .toArray()[0];
        if (!row || row.expires_at <= nowMs) {
          return jsonResponse(request, 401, { ok: false, error: "GitHub 접속 티켓이 만료되었습니다. 새로고침해 주세요." });
        }
        return jsonResponse(request, 200, {
          ok: true,
          kind: "github",
          name: row.gh_name || row.gh_login,
          ghLogin: row.gh_login,
          ownerKey: normKey(row.gh_login),
          isAdmin: Boolean(row.is_admin)
        });
      }
      return jsonResponse(request, 401, { ok: false, error: "GitHub 로그인 또는 방문자 임시 로그인 후 입장할 수 있습니다." });
    }

    if (url.pathname === "/api/guest-logs" && request.method === "GET") {
      const ghUser = await verifyGithubBearer(request, this.env);
      if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
      if (!ghUser.isAdmin) {
        return jsonResponse(request, 403, { error: "방문자 기록은 관리자만 조회할 수 있습니다." });
      }
      const nowMs = Date.now();
      const rows = this.sql
        .exec(
          "SELECT id, email, name, affiliation, ip_hash, device, world_id, first_seen_at, last_seen_at, visit_count FROM visitor_logs ORDER BY last_seen_at DESC LIMIT 200"
        )
        .toArray();
      const activeSessions = this.sql
        .exec("SELECT email, COUNT(*) AS cnt FROM guest_sessions WHERE revoked = 0 AND expires_at > ? GROUP BY email", nowMs)
        .toArray();
      const activeByEmail = {};
      for (const a of activeSessions) activeByEmail[a.email] = a.cnt;
      return jsonResponse(request, 200, {
        ok: true,
        totalVisitors: rows.length,
        totalVisits: rows.reduce((acc, r) => acc + (r.visit_count || 1), 0),
        logs: rows.map((r) => ({
          id: r.id,
          name: r.name,
          affiliation: r.affiliation || "",
          email: r.email,
          device: r.device || "",
          worldId: r.world_id || "main",
          ipHash: r.ip_hash || "",
          firstSeenAt: r.first_seen_at || 0,
          lastSeenAt: r.last_seen_at || 0,
          visitCount: r.visit_count || 1,
          activeSessions: activeByEmail[r.email] || 0
        }))
      });
    }

    if (url.pathname === "/api/guest-logs" && request.method === "POST") {
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }
      const ghUser = await verifyGithubBearer(request, this.env);
      if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
      if (!ghUser.isAdmin) {
        return jsonResponse(request, 403, { error: "관리자만 방문자 기록을 관리할 수 있습니다." });
      }
      let data = null;
      try {
        data = await request.json();
      } catch (_) {
        return jsonResponse(request, 400, { error: "Invalid JSON" });
      }
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }
      const act = String((data && data.action) || "").trim();
      if (act === "revoke") {
        const email = String((data && data.email) || "").trim().toLowerCase();
        if (!email) return jsonResponse(request, 400, { error: "Missing email" });
        const tokens = this.sql.exec("SELECT token FROM guest_sessions WHERE email = ?", email).toArray().map((r) => r.token);
        this.sql.exec("UPDATE guest_sessions SET revoked = 1 WHERE email = ?", email);
        const tokSet = new Set(tokens);
        for (const ws of this.ctx.getWebSockets()) {
          let att = null;
          try { att = ws.deserializeAttachment(); } catch (_) {}
          if (att && att.authToken && tokSet.has(att.authToken)) {
            this.handleDisconnect(ws);
            try { ws.close(4003, "revoked"); } catch (_) {}
          }
        }
        return jsonResponse(request, 200, { ok: true, revoked: tokens.length });
      }
      if (act === "delete") {
        const id = Number.parseInt(data && data.id, 10);
        if (!Number.isFinite(id)) return jsonResponse(request, 400, { error: "Invalid id" });
        this.sql.exec("DELETE FROM visitor_logs WHERE id = ?", id);
        return jsonResponse(request, 200, { ok: true });
      }
      if (act === "clear") {
        this.sql.exec("DELETE FROM visitor_logs");
        return jsonResponse(request, 200, { ok: true });
      }
      return jsonResponse(request, 400, { error: "Unknown action" });
    }

    if (url.pathname === "/api/member-links" && request.method === "GET") {
      const roster = await this.getRoster();
      const rosterSet = new Set(roster.map((m) => m.nameKo));
      const rows = this.sql.exec("SELECT member_name, gh_login, linked_at FROM member_links").toArray();
      const byLogin = {};
      const byMember = {};
      for (const r of rows) {
        if (!rosterSet.has(r.member_name)) continue;
        const lk = String(r.gh_login || "").trim().toLowerCase();
        byLogin[lk] = r.member_name;
        byMember[r.member_name] = r.gh_login;
      }
      return jsonResponse(request, 200, {
        ok: true,
        roster,
        byLogin,
        byMember
      });
    }

    if (url.pathname === "/api/member-links" && request.method === "POST") {
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }
      const ghUser = await verifyGithubBearer(request, this.env);
      if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
      let data = null;
      try {
        data = await request.json();
      } catch (_) {
        return jsonResponse(request, 400, { error: "Invalid JSON" });
      }
      const roster = await this.getRoster();
      const rosterSet = new Set(roster.map((m) => m.nameKo));
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }
      const act = String((data && data.action) || "link").trim();
      const memberName = String((data && data.memberName) || "").trim();

      if (act === "unlink") {
        if (!ghUser.isAdmin) {
          return jsonResponse(request, 403, { error: "연동 해제는 관리자만 가능합니다." });
        }
        const existingLinked = this.sql
          .exec("SELECT member_name FROM member_links WHERE member_name = ?", memberName)
          .toArray()[0];
        if (!rosterSet.has(memberName) && !existingLinked) {
          return jsonResponse(request, 400, { error: "등록된 연구실 멤버 이름이 아닙니다." });
        }
        this.sql.exec("DELETE FROM member_links WHERE member_name = ?", memberName);
      } else {
        if (!rosterSet.has(memberName)) {
          return jsonResponse(request, 400, { error: "연구실 공식 명단에 있는 이름만 연동할 수 있습니다." });
        }
        const loginKey = String(ghUser.login || "").trim().toLowerCase();
        const existingByMember = this.sql
          .exec("SELECT gh_login FROM member_links WHERE member_name = ?", memberName)
          .toArray()[0];
        if (existingByMember && String(existingByMember.gh_login || "").trim().toLowerCase() !== loginKey) {
          return jsonResponse(request, 409, {
            error: `${memberName}님은 이미 @${existingByMember.gh_login} 계정에 연동되어 있습니다. 잘못 등록된 경우 관리자에게 문의하세요.`
          });
        }
        const allLinkRows = this.sql
          .exec("SELECT member_name, gh_login FROM member_links")
          .toArray();
        const existingByLogin = allLinkRows.find((r) => String(r.gh_login || "").trim().toLowerCase() === loginKey);
        if (existingByLogin && existingByLogin.member_name !== memberName) {
          if (!rosterSet.has(existingByLogin.member_name)) {
            // Release stale orphan link whose previous Korean name is no longer in the active roster (e.g. typo fix / rename).
            this.sql.exec("DELETE FROM member_links WHERE member_name = ?", existingByLogin.member_name);
          } else {
            return jsonResponse(request, 409, {
              error: `현재 계정은 이미 '${existingByLogin.member_name}'님으로 연동되어 있습니다. 변경은 관리자에게 문의하세요.`
            });
          }
        }
        this.sql.exec(
          "INSERT OR REPLACE INTO member_links (member_name, gh_login, linked_at) VALUES (?, ?, ?)",
          memberName,
          ghUser.login,
          Date.now()
        );
      }

      const rows = this.sql.exec("SELECT member_name, gh_login FROM member_links").toArray();
      const byLogin = {};
      const byMember = {};
      for (const r of rows) {
        if (!rosterSet.has(r.member_name)) continue;
        byLogin[String(r.gh_login || "").trim().toLowerCase()] = r.member_name;
        byMember[r.member_name] = r.gh_login;
      }
      return jsonResponse(request, 200, { ok: true, memberName, ghLogin: ghUser.login, roster, byLogin, byMember });
    }

    if (url.pathname === "/api/roster-refresh" && request.method === "POST") {
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }
      const auth = request.headers.get("Authorization") || "";
      const m = auth.match(/^Bearer\s+(.+)$/i);
      const token = m ? m[1].trim() : "";
      const ghUser = await verifyGithubBearer(request, this.env);
      if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
      if (!this.checkRateLimit(`roster_refresh:${String(ghUser.login || "").toLowerCase()}`, "roster_refresh", 10, 60000)) {
        return jsonResponse(request, 429, { ok: false, error: "로스터 갱신 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." });
      }

      // Never trust any client-supplied payload or SHA; fetch content/people.json directly from GitHub PUBLISH_BRANCH.
      const res = await this.refreshRosterFromGitHub(token);
      if (!res.ok) {
        return jsonResponse(request, res.status || 502, { ok: false, error: res.error });
      }
      return jsonResponse(request, 200, {
        ok: true,
        count: res.roster.length,
        roster: res.roster,
        refreshedAt: res.refreshedAt
      });
    }

    if (url.pathname === "/api/worlds" && request.method === "GET") {
      const rows = this.sql.exec("SELECT world_id, owner_key, owner_name, title, allow_visitors, visitor_access, updated_at FROM personal_worlds ORDER BY updated_at DESC LIMIT 60").toArray();
      return jsonResponse(request, 200, {
        ok: true,
        worlds: rows.map((r) => {
          const visitorAccess = normalizeVisitorAccess(r.visitor_access, Boolean(r.allow_visitors));
          return {
            worldId: r.world_id,
            ownerKey: r.owner_key,
            ownerName: r.owner_name,
            title: r.title,
            allowVisitors: visitorAccess !== "view",
            visitorAccess,
            updatedAt: r.updated_at
          };
        })
      });
    }
    if (url.pathname === "/api/worlds" && request.method === "POST") {
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }
      const ticket = String(request.headers.get("X-YHIH-Ticket") || url.searchParams.get("gt") || "").trim();
      const verified = await this.verifyLocalTicket(ticket);
      if (!verified.ok) {
        return jsonResponse(request, 401, { error: "로그인 후 개인 월드를 등록할 수 있습니다." });
      }
      let data = null;
      try { data = await request.json(); } catch (_) { return jsonResponse(request, 400, { error: "Invalid JSON" }); }
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }
      const wid = sanitizeWorldId(data && data.worldId);
      if (wid === "main") return jsonResponse(request, 400, { error: "Invalid personal worldId" });
      const widSlug = wid.replace(/^home-/, "");
      const existing = this.sql.exec("SELECT owner_key, allow_visitors, visitor_access FROM personal_worlds WHERE world_id = ?", wid).toArray()[0];
      if (!verified.isAdmin) {
        const expectedOwner = normKey(verified.ownerKey || verified.ghLogin);
        if (!expectedOwner || normKey(widSlug) !== expectedOwner) {
          return jsonResponse(request, 403, { error: "본인의 개인 월드만 등록·수정할 수 있습니다." });
        }
        if (existing && existing.owner_key && normKey(existing.owner_key) !== expectedOwner) {
          return jsonResponse(request, 403, { error: "다른 사용자의 개인 월드 설정은 변경할 수 없습니다." });
        }
      }
      const ownerKey = (verified.isAdmin ? normKey((data && data.ownerKey) || widSlug) : normKey(verified.ownerKey || verified.ghLogin || widSlug)).slice(0, 40) || widSlug;
      const ownerName = String((data && data.ownerName) || verified.name || ownerKey).trim().slice(0, 28) || ownerKey;
      const title = String((data && data.title) || (ownerName + "의 개인 월드")).trim().slice(0, 48);
      const prevAccess = existing ? normalizeVisitorAccess(existing.visitor_access, Boolean(existing.allow_visitors)) : "view";
      let nextAccess = prevAccess;
      if (data && data.visitorAccess !== undefined) nextAccess = normalizeVisitorAccess(data.visitorAccess, Boolean(data.allowVisitors));
      else if (data && data.allowVisitors !== undefined) nextAccess = normalizeVisitorAccess("", Boolean(data.allowVisitors));
      const nextAllow = nextAccess !== "view" ? 1 : 0;
      const nowMs = Date.now();
      this.sql.exec(
        "INSERT OR REPLACE INTO personal_worlds (world_id, owner_key, owner_name, title, allow_visitors, visitor_access, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        wid, ownerKey, ownerName, title, nextAllow, nextAccess, nowMs
      );
      return jsonResponse(request, 200, {
        ok: true,
        world: { worldId: wid, ownerKey, ownerName, title, allowVisitors: Boolean(nextAllow), visitorAccess: nextAccess, updatedAt: nowMs }
      });
    }

    if (url.pathname === "/ws") {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return jsonResponse(request, 426, { error: "Expected WebSocket upgrade" });
      }
      const cid = String(url.searchParams.get("cid") || "").trim().slice(0, 64);
      if (!cid) {
        return jsonResponse(request, 400, { error: "Missing cid" });
      }

      const authKind = request.headers.get("X-YHIH-Auth-Kind") || "";
      const authToken = request.headers.get("X-YHIH-Auth-Token") || "";
      const verifiedGhLogin = request.headers.get("X-YHIH-Auth-Gh") || "";
      const verifiedName = decodeURIComponent(request.headers.get("X-YHIH-Auth-Name") || "");
      const verifiedOwnerKey = request.headers.get("X-YHIH-Auth-OwnerKey") || "";
      const verifiedIsAdmin = authKind === "github" && (
        request.headers.get("X-YHIH-Auth-Admin") === "1" ||
        isAdminIdentity(verifiedName, verifiedGhLogin, this.env)
      );
      const ipHash = request.headers.get("X-YHIH-IP-Hash") || "unknown";
      const incomingAuth = { authKind, verifiedGhLogin, verifiedOwnerKey };

      const toReplace = [];
      for (const oldWs of this.ctx.getWebSockets()) {
        let oldAtt = null;
        try {
          oldAtt = oldWs.deserializeAttachment();
        } catch (_) {}
        if (oldAtt && oldAtt.cid === cid) {
          if (!isSameVerifiedIdentity(oldAtt, incomingAuth)) {
            return jsonResponse(request, 409, { error: "이미 다른 계정이 사용 중인 접속 ID입니다." });
          }
          toReplace.push(oldWs);
        }
      }

      await this.reapExpiredGuestBlocks();

      const openSockets = this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN);
      let activeNonReplaced = 0;
      let sameTokenCount = 0;
      let sameIpCount = 0;
      for (const w of openSockets) {
        let a = null;
        try { a = w.deserializeAttachment(); } catch (_) {}
        if (a && a.cid === cid) continue;
        activeNonReplaced++;
        if (!a) continue;
        if (authToken && a.authToken === authToken) sameTokenCount++;
        if (ipHash !== "unknown" && a.ipHash === ipHash) sameIpCount++;
      }
      if (activeNonReplaced >= MAX_CONCURRENT_PLAYERS) {
        return jsonResponse(request, 503, {
          error: "현재 동시 접속 인원이 가득 찼습니다 (최대 40명). 잠시 후 다시 접속해 주세요."
        });
      }
      if (authToken && sameTokenCount >= MAX_WS_PER_TOKEN) {
        return jsonResponse(request, 429, {
          error: "동일 계정으로 동시에 접속할 수 있는 창 개수(최대 2개)를 초과했습니다."
        });
      }
      if (sameIpCount >= MAX_WS_PER_IP) {
        return jsonResponse(request, 429, {
          error: "현재 네트워크의 동시 접속 한도를 초과했습니다. 잠시 후 다시 시도해 주세요."
        });
      }

      for (const oldWs of toReplace) {
        try {
          oldWs.serializeAttachment({ cid, player: null });
        } catch (_) {}
        try {
          oldWs.close(1000, "replaced");
        } catch (_) {}
      }

      const imgRef = url.searchParams.get("imgRef") === "1";
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({
        cid,
        player: null,
        authKind,
        authToken,
        verifiedGhLogin,
        verifiedName,
        verifiedOwnerKey,
        verifiedIsAdmin,
        ipHash,
        imgRef
      });

      server.send(JSON.stringify({
        ...this.buildInitPayload(cid, { omitInlineImages: imgRef }),
        yourIsAdmin: Boolean(verifiedIsAdmin)
      }));
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/api/prop-image" && request.method === "GET") {
      const hash = String(url.searchParams.get("hash") || "").trim();
      if (!/^img_\d+_[0-9a-f]{16,64}$/.test(hash)) {
        return jsonResponse(request, 400, { error: "Invalid image hash" });
      }
      const row = this.sql.exec("SELECT data FROM prop_images WHERE hash = ?", hash).toArray()[0];
      if (!row || !row.data) return jsonResponse(request, 404, { error: "Image not found" });
      return new Response(JSON.stringify({ ok: true, hash, data: row.data }), {
        status: 200,
        headers: {
          ...buildCorsHeaders(request),
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=31536000, immutable"
        }
      });
    }

    if (url.pathname === "/api/race-status" && request.method === "GET") {
      const room = String(url.searchParams.get("room") || "lab1").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "lab1";
      const players = this.getRaceLobbySnapshot();
      return jsonResponse(request, 200, { ok: true, room, online: players.length, players });
    }

    if (url.pathname === "/ws-race") {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return jsonResponse(request, 426, { error: "Expected WebSocket upgrade" });
      }
      const reqOrigin = request.headers.get("Origin") || "";
      if (!reqOrigin || !ALLOWED_ORIGINS.includes(reqOrigin)) {
        return jsonResponse(request, 403, { error: "Origin not allowed" });
      }
      const cid = String(url.searchParams.get("cid") || "").slice(0, 64);
      if (!cid) return jsonResponse(request, 400, { error: "Missing cid" });
      const ipHash = request.headers.get("X-YHIH-IP-Hash") || "unknown";
      const activeRaceSockets = this.ctx.getWebSockets("race");
      let sameIpCount = 0;
      let activeNonReplaced = 0;
      const toReplace = [];
      for (const w of activeRaceSockets) {
        let a = null;
        try { a = w.deserializeAttachment(); } catch (_) {}
        if (a && a.cid === cid) {
          if (a.ipHash && ipHash !== "unknown" && a.ipHash !== ipHash) {
            return jsonResponse(request, 409, { error: "이미 사용 중인 연결 ID입니다." });
          }
          toReplace.push(w);
          continue;
        }
        activeNonReplaced++;
        if (a && ipHash !== "unknown" && a.ipHash === ipHash) sameIpCount++;
      }
      if (activeNonReplaced >= 16) {
        return jsonResponse(request, 503, { error: "레이스 방 정원이 가득 찼습니다 (최대 16명)." });
      }
      if (sameIpCount >= 6) {
        return jsonResponse(request, 429, { error: "현재 네트워크의 레이스 동시 접속 한도를 초과했습니다." });
      }
      for (const oldWs of toReplace) {
        try {
          oldWs.serializeAttachment({ isRace: true, cid, replaced: true });
        } catch (_) {}
        try {
          oldWs.close(1000, "replaced");
        } catch (_) {}
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server, ["race", `rcid:${cid}`]);
      server.serializeAttachment({
        isRace: true,
        cid,
        ipHash,
        name: "Racer",
        color: PLAYER_COLORS[hashColorIndex(cid)],
        faceUv: "",
        vehicle: "kart",
        ready: false,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        speed: 0,
        state: "lobby",
        pose: "drive",
        finishMs: 0
      });
      const peers = this.getRaceLobbySnapshot();
      server.send(JSON.stringify({ type: "race_init", cid, players: peers, chat: (this.raceChatHistory || []).slice(-25), serverTimeMs: Date.now() }));
      this.broadcastRace({ type: "race_lobby", players: peers }, server);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/api/metalab-booths" && request.method === "GET") {
      const rows = this.sql
        .exec("SELECT booth_id, items_json, note, owners_json, updated_by, updated_at FROM metalab_booths")
        .toArray();
      const booths = {};
      for (const r of rows) {
        let items = [];
        let owners = [];
        try { items = JSON.parse(r.items_json || "[]"); } catch (_) {}
        try { owners = JSON.parse(r.owners_json || "[]"); } catch (_) {}
        booths[r.booth_id] = {
          boothId: r.booth_id,
          items: Array.isArray(items) ? items : [],
          note: r.note || "",
          owners: Array.isArray(owners) ? owners : [],
          updatedBy: r.updated_by || "",
          updatedAt: r.updated_at || 0
        };
      }
      const roster = await this.getRoster();
      return jsonResponse(request, 200, {
        ok: true,
        booths,
        defaultOwners: deriveBoothOwnersByBooth(roster)
      });
    }

    if (url.pathname === "/api/metalab-booths" && request.method === "POST") {
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }
      const ghUser = await verifyGithubBearer(request, this.env);
      if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
      let data = null;
      try {
        data = await request.json();
      } catch (_) {
        return jsonResponse(request, 400, { error: "Invalid JSON" });
      }
      const boothId = String((data && data.boothId) || "").trim().toLowerCase();
      if (!METALAB_BOOTH_ID_SET.has(boothId)) {
        return jsonResponse(request, 400, { error: "유효하지 않은 부스 ID입니다." });
      }
      const roster = await this.getRoster();
      const existing = this.sql
        .exec("SELECT owners_json FROM metalab_booths WHERE booth_id = ?", boothId)
        .toArray()[0];
      let existingOwners = [];
      if (existing && existing.owners_json) {
        try { existingOwners = JSON.parse(existing.owners_json); } catch (_) {}
      }
      const ghLoginExact = String(ghUser.login || "").trim().toLowerCase();
      const linkedRow = this.sql
        .exec("SELECT member_name, gh_login FROM member_links")
        .toArray()
        .find((r) => String(r.gh_login || "").trim().toLowerCase() === ghLoginExact);
      const linkedMemberName = linkedRow ? linkedRow.member_name : "";
      if (!canEditBooth(boothId, ghUser, existingOwners, linkedMemberName, roster)) {
        return jsonResponse(request, 403, { error: "해당 연구존 담당자 또는 관리자만 부스를 수정할 수 있습니다." });
      }
      const rawItems = Array.isArray(data.items) ? data.items : [];
      const cleanItems = rawItems.slice(0, 24).map((it) => {
        const base = {
          kind: it && it.kind === "object" ? "object" : "prop",
          id: String((it && it.id) || "").slice(0, 40),
          x: Math.max(-3.6, Math.min(3.6, Number(it && it.x) || 0)),
          y: Math.max(0, Math.min(3.0, Number(it && it.y) || 0)),
          z: Math.max(-3.2, Math.min(3.2, Number(it && it.z) || 0)),
          rotY: Number.isFinite(Number(it && it.rotY)) ? Number(it.rotY) : 0
        };
        const sm = this.sanitizeScreenMeta(it && (it.meta || it));
        if (sm) base.meta = sm;
        return base;
      }).filter((it) => it.id);
      const cleanNote = String((data && data.note) || "").trim().slice(0, 200);
      let nextOwners = existingOwners;
      if (ghUser.isAdmin && Array.isArray(data.owners)) {
        nextOwners = data.owners.map((s) => String(s || "").trim().slice(0, 40)).filter(Boolean).slice(0, 12);
      }
      const nowMs = Date.now();
      const itemsJson = JSON.stringify(cleanItems);
      if (itemsJson.length > 1500000) {
        return jsonResponse(request, 413, { error: "부스 총 데이터 용량이 너무 큽니다(최대 1.5MB). 일부 이미지 크기를 줄여 주세요." });
      }
      if (this.isWorldReadOnly()) {
        return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
      }
      this.sql.exec(
        "INSERT OR REPLACE INTO metalab_booths (booth_id, items_json, note, owners_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        boothId,
        itemsJson,
        cleanNote,
        JSON.stringify(nextOwners),
        ghUser.login,
        nowMs
      );
      return jsonResponse(request, 200, {
        ok: true,
        booth: {
          boothId,
          items: cleanItems,
          note: cleanNote,
          owners: nextOwners,
          updatedBy: ghUser.login,
          updatedAt: nowMs
        }
      });
    }

    if (url.pathname === "/api/econ") {
      // The coin economy was retired; stale clients get a stable answer and nothing is stored.
      return jsonResponse(request, 410, { ok: false, error: "Economy is no longer available." });
    }

    if (url.pathname === "/api/state" && request.method === "GET") {
      await this.reapExpiredGuestBlocks();
      const countRow = this.sql
        .exec("SELECT (SELECT COUNT(*) FROM diff_add) + (SELECT COUNT(*) FROM diff_del) AS c")
        .one();
      return jsonResponse(request, 200, {
        players: this.getActivePlayers(),
        rooms: this.getRoomsSnapshot(),
        blocksChanged: countRow ? countRow.c : 0
      });
    }

    if (url.pathname === "/api/action" && request.method === "POST") {
      let data = null;
      try {
        data = await request.json();
      } catch (_) {
        return jsonResponse(request, 400, { error: "Invalid JSON" });
      }
      const authKind = request.headers.get("X-YHIH-Auth-Kind") || "";
      const verifiedGhLogin = request.headers.get("X-YHIH-Auth-Gh") || "";
      const verifiedName = decodeURIComponent(request.headers.get("X-YHIH-Auth-Name") || "");
      const verifiedOwnerKey = request.headers.get("X-YHIH-Auth-OwnerKey") || "";
      if (!authKind) {
        return jsonResponse(request, 401, { error: "인증된 세션이 필요합니다." });
      }
      const httpAuth = {
        authKind,
        verifiedGhLogin,
        verifiedName,
        verifiedOwnerKey,
        isGuest: authKind !== "github",
        isAdmin: authKind === "github" && (
          request.headers.get("X-YHIH-Auth-Admin") === "1" ||
          isAdminIdentity(verifiedName, verifiedGhLogin, this.env)
        )
      };
      const { status, body } = await this.handleAction(
        data && typeof data === "object" ? data : {},
        null,
        httpAuth
      );
      return jsonResponse(request, status, body);
    }

    return jsonResponse(request, 404, { error: "Not found" });
  }

  publicRacePlayer(att) {
    if (!att || !att.isRace || att.replaced || !att.cid) return null;
    return {
      cid: att.cid,
      name: att.name,
      color: att.color,
      faceUv: att.faceUv,
      vehicle: att.vehicle,
      ready: Boolean(att.ready),
      x: att.x,
      y: att.y,
      z: att.z,
      yaw: att.yaw,
      speed: att.speed,
      state: att.state,
      pose: att.pose,
      finishMs: att.finishMs
    };
  }

  getRaceLobbySnapshot(excludeWs = null) {
    const out = [];
    for (const s of this.ctx.getWebSockets("race")) {
      if (s === excludeWs) continue;
      let a = null;
      try { a = s.deserializeAttachment(); } catch (_) {}
      const pub = this.publicRacePlayer(a);
      if (pub) out.push(pub);
    }
    return out;
  }

  broadcastRace(payload, excludeWs = null) {
    const raw = JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets("race")) {
      if (ws === excludeWs) continue;
      try {
        ws.send(raw);
      } catch (_) {}
    }
  }

  launchRaceForSockets(sockets, byName = "") {
    const nowMs = Date.now();
    const countdownMs = 3000;
    const startAtMs = nowMs + countdownMs;
    const grid = [];
    let idx = 0;
    for (const s of sockets) {
      let a = null;
      try { a = s.deserializeAttachment(); } catch (_) {}
      if (a && a.isRace && !a.replaced && a.cid) {
        a.ready = false;
        a.state = "racing";
        a.pose = "drive";
        a.finishMs = 0;
        a.x = 0;
        a.y = 0;
        a.z = 0;
        a.speed = 0;
        s.serializeAttachment(a);
        grid.push({ cid: a.cid, name: a.name, vehicle: a.vehicle || "kart", gridIdx: idx++ });
      }
    }
    if (grid.length === 0) return false;
    const payload = { type: "race_start", startAtMs, serverNowMs: nowMs, countdownMs, grid };
    if (byName) payload.by = byName;
    this.broadcastRace(payload);
    this.broadcastRace({ type: "race_lobby", players: this.getRaceLobbySnapshot() });
    return true;
  }

  tryAutoStartRace(excludeWs = null) {
    const peers = this.getRaceLobbySnapshot(excludeWs);
    if (peers.length < 1) return false;
    if (peers.some((p) => p.state === "racing")) return false;
    if (!peers.every((p) => Boolean(p.ready))) return false;
    const activeSockets = this.ctx.getWebSockets("race").filter((s) => {
      if (s === excludeWs) return false;
      try {
        const a = s.deserializeAttachment();
        return Boolean(a && a.isRace && !a.replaced && a.cid);
      } catch (_) { return false; }
    });
    return this.launchRaceForSockets(activeSockets);
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string") return;
    if (message === "ping") {
      try {
        ws.send("pong");
      } catch (_) {}
      return;
    }

    let data = null;
    try {
      data = JSON.parse(message);
    } catch (_) {
      return;
    }
    if (!data || typeof data !== "object") return;

    const att = ws.deserializeAttachment();
    if (att && att.isRace) {
      if (att.replaced) return;
      const act = String(data.action || "");
      if (act === "race_join") {
        att.name = String(data.name || "Racer").trim().slice(0, 24) || "Racer";
        att.faceUv = String(data.faceUv || "").slice(0, 160);
        att.vehicle = ALLOWED_VEHICLES.has(data.vehicle) ? data.vehicle : "kart";
        att.color = typeof data.color === "string" && /^#[0-9a-fA-F]{6}$/.test(data.color) ? data.color : att.color;
        att.ready = false;
        att.state = "lobby";
        att.finishMs = 0;
        ws.serializeAttachment(att);
        this.broadcastRace({ type: "race_join", player: this.publicRacePlayer(att) }, ws);
        this.broadcastRace({ type: "race_lobby", players: this.getRaceLobbySnapshot() });
      } else if (act === "race_chat") {
        if (!this.checkRateLimit(att.cid, "race_chat", 12, 10000)) return;
        const text = sanitizeVisitorText(data.text, 140);
        if (!text) return;
        const msg = {
          id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          cid: att.cid,
          name: att.name || "Racer",
          color: att.color || "#38bdf8",
          text,
          ts: Date.now()
        };
        if (!Array.isArray(this.raceChatHistory)) this.raceChatHistory = [];
        this.raceChatHistory.push(msg);
        if (this.raceChatHistory.length > 30) this.raceChatHistory.shift();
        this.broadcastRace({ type: "race_chat", msg });
      } else if (act === "race_ping") {
        if (!this.checkRateLimit(att.cid, "race_ping", 15, 10000)) return;
        try {
          const t0 = Number(data.t0);
          ws.send(JSON.stringify({ type: "race_pong", t0: Number.isFinite(t0) ? t0 : 0, serverMs: Date.now() }));
        } catch (_) {}
      } else if (act === "race_profile") {
        if (!this.checkRateLimit(att.cid, "race_profile", 10, 10000)) return;
        const nextName = String(data.name || "").trim().slice(0, 24);
        if (nextName) att.name = nextName;
        if (typeof data.faceUv === "string") att.faceUv = data.faceUv.slice(0, 160);
        if (ALLOWED_VEHICLES.has(data.vehicle)) att.vehicle = data.vehicle;
        ws.serializeAttachment(att);
        this.broadcastRace({ type: "race_lobby", players: this.getRaceLobbySnapshot() });
        this.broadcastRace({ type: "race_state", player: this.publicRacePlayer(att) }, ws);
      } else if (act === "race_vehicle") {
        if (!this.checkRateLimit(att.cid, "race_vehicle", 15, 10000)) return;
        if (ALLOWED_VEHICLES.has(data.vehicle)) {
          att.vehicle = data.vehicle;
          ws.serializeAttachment(att);
          this.broadcastRace({ type: "race_lobby", players: this.getRaceLobbySnapshot() });
          this.broadcastRace({ type: "race_state", player: this.publicRacePlayer(att) }, ws);
        }
      } else if (act === "race_ready") {
        if (!this.checkRateLimit(att.cid, "race_ready", 12, 10000)) return;
        if (att.state === "racing") return;
        att.ready = Boolean(data.ready);
        att.state = att.ready ? "ready" : "lobby";
        if (ALLOWED_VEHICLES.has(data.vehicle)) att.vehicle = data.vehicle;
        ws.serializeAttachment(att);
        this.broadcastRace({ type: "race_lobby", players: this.getRaceLobbySnapshot() });
        this.tryAutoStartRace();
      } else if (act === "race_start") {
        if (!this.checkRateLimit(att.cid, "race_start", 4, 10000)) return;
        const peers = this.getRaceLobbySnapshot();
        if (peers.some((p) => p.state === "racing")) return;
        // Prevent unready outsiders from force-starting other players' races
        if (!att.ready && peers.length > 1) return;
        const allSockets = this.ctx.getWebSockets("race").filter((s) => {
          try {
            const a = s.deserializeAttachment();
            return Boolean(a && a.isRace && !a.replaced && a.cid);
          } catch (_) { return false; }
        });
        let selected = allSockets;
        if (data.onlyReady) {
          selected = allSockets.filter((s) => {
            try {
              const a = s.deserializeAttachment();
              return Boolean(a && (a.ready || s === ws));
            } catch (_) { return false; }
          });
        }
        this.launchRaceForSockets(selected, att.name);
      } else if (act === "race_state") {
        if (att.state === "finished") return;
        if (!this.checkRateLimit(att.cid, "race_state", 30, 1000)) return;
        const nx = Number(data.x);
        const ny = Number(data.y);
        const nz = Number(data.z);
        const nyaw = Number(data.yaw);
        const nspd = Number(data.speed);
        if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) || !Number.isFinite(nyaw) || !Number.isFinite(nspd)) {
          return;
        }
        att.x = Math.max(-2000, Math.min(2000, nx));
        att.y = Math.max(-100, Math.min(20000, ny));
        att.z = Math.max(-2000, Math.min(2000, nz));
        att.yaw = nyaw;
        att.speed = Math.max(-20, Math.min(120, nspd));
        att.pose = String(data.pose || data.state || "drive").slice(0, 16);
        att.vehicle = ALLOWED_VEHICLES.has(data.vehicle) ? data.vehicle : att.vehicle;
        ws.serializeAttachment(att);
        this.broadcastRace({ type: "race_state", player: this.publicRacePlayer(att) }, ws);
      } else if (act === "race_item") {
        if (!this.checkRateLimit(att.cid, "race_item", 12, 10000)) return;
        const itemPayload = {
          type: "race_item",
          cid: att.cid,
          name: att.name,
          kind: String(data.kind || "boost").slice(0, 24)
        };
        if (Number.isFinite(Number(data.s))) itemPayload.s = Number(data.s);
        if (Number.isFinite(Number(data.d))) itemPayload.d = Number(data.d);
        this.broadcastRace(itemPayload, ws);
      } else if (act === "race_finish") {
        if (att.state !== "racing") return;
        const finMs = Number(data.finishMs);
        if (!Number.isFinite(finMs) || finMs < 3000 || finMs > 600000) return;
        if (!att.finishMs) {
          att.finishMs = Math.round(finMs);
          att.state = "finished";
          att.pose = "drive";
          att.ready = false;
          ws.serializeAttachment(att);
          this.broadcastRace({ type: "race_finish", cid: att.cid, name: att.name, finishMs: att.finishMs });
          this.broadcastRace({ type: "race_lobby", players: this.getRaceLobbySnapshot() });
          this.tryAutoStartRace();
        }
      }
      return;
    }

    const reqId = typeof data.reqId === "string" || typeof data.reqId === "number" ? data.reqId : null;
    const { status, body } = await this.handleAction(data, ws);

    if (reqId !== null) {
      try {
        ws.send(
          JSON.stringify({
            type: "ack",
            reqId,
            ok: status >= 200 && status < 300,
            status,
            data: body
          })
        );
      } catch (_) {}
    }
  }

  checkRateLimit(cid, bucketName, maxCount, windowMs) {
    const key = `${cid}:${bucketName}`;
    const nowMs = Date.now();
    const cutoff = nowMs - windowMs;
    const prev = this.rateBuckets.get(key) || [];
    const recent = prev.filter((t) => t > cutoff);
    if (recent.length >= maxCount) {
      this.rateBuckets.set(key, recent);
      return false;
    }
    recent.push(nowMs);
    this.rateBuckets.set(key, recent);
    return true;
  }

  handleDisconnect(ws) {
    let att = null;
    try {
      att = ws.deserializeAttachment();
    } catch (_) {}
    if (att && att.isRace && att.cid) {
      if (att.replaced) return;
      const hasReplacement = this.ctx.getWebSockets("race").some((other) => {
        if (other === ws) return false;
        try {
          const oa = other.deserializeAttachment();
          return Boolean(oa && oa.isRace && !oa.replaced && oa.cid === att.cid);
        } catch (_) { return false; }
      });
      if (!hasReplacement) {
        for (const k of this.rateBuckets.keys()) {
          if (k.startsWith(`${att.cid}:`)) this.rateBuckets.delete(k);
        }
      }
      this.broadcastRace({ type: "race_leave", cid: att.cid }, ws);
      this.broadcastRace({ type: "race_lobby", players: this.getRaceLobbySnapshot(ws) }, ws);
      this.tryAutoStartRace(ws);
      return;
    }
    if (att && att.cid) {
      const hasPlayer = Boolean(att.player);
      try {
        ws.serializeAttachment({ cid: att.cid, player: null });
      } catch (_) {}
      const replacement = this.getActivePlayers().some((p) => p.cid === att.cid);
      if (!replacement) {
        for (const k of this.rateBuckets.keys()) {
          if (k.startsWith(`${att.cid}:`)) this.rateBuckets.delete(k);
        }
        if (hasPlayer) {
          this.broadcast({ type: "player_leave", cid: att.cid }, att.cid);
        }
      }
    }
  }

  async webSocketClose(ws) {
    this.handleDisconnect(ws);
  }

  async webSocketError(ws) {
    this.handleDisconnect(ws);
  }

  async handleAction(data, ws, httpAuth = null) {
    const action = String(data.action || "").trim();
    let att = null;
    if (ws) {
      try {
        att = ws.deserializeAttachment();
      } catch (_) {}
    }
    const cid = String((att && att.cid) || data.cid || "").trim().slice(0, 64);
    if (!cid) return { status: 400, body: { error: "Missing cid" } };

    let targetWs = ws;
    let targetAtt = att;
    if (!targetWs && httpAuth) {
      // The cid is client-supplied, so an HTTP caller may only drive a socket opened by the same account.
      const found = this.findSocketByCid(cid, httpAuth);
      if (found) {
        targetWs = found.ws;
        targetAtt = found.att;
      }
    }
    if (!targetWs && !httpAuth) {
      return { status: 401, body: { error: "인증된 세션이 필요합니다." } };
    }
    const currentPlayer = targetAtt ? targetAtt.player : null;
    const authSource = httpAuth || targetAtt;
    const verifiedKind = authSource && authSource.authKind ? authSource.authKind : "";
    const verifiedGh = authSource && authSource.verifiedGhLogin ? authSource.verifiedGhLogin : "";
    const verifiedName = authSource && authSource.verifiedName ? authSource.verifiedName : "";
    const verifiedOwnerKey =
      (authSource && authSource.verifiedOwnerKey) ||
      (verifiedGh ? normKey(verifiedGh) : "");
    const verifiedIsGuest = verifiedKind ? verifiedKind !== "github" : !verifiedGh;
    const verifiedIsAdmin = !verifiedIsGuest && Boolean(
      (authSource && (authSource.isAdmin === true || authSource.verifiedIsAdmin === true)) ||
      isAdminIdentity(verifiedName, verifiedGh, this.env)
    );
    if (this.isWorldReadOnly() && action !== "join" && action !== "move" && action !== "list_snapshots" && action !== "leave") {
      return { status: 503, body: { error: "월드 이관 작업 중 읽기 전용 상태입니다." } };
    }
    const actorGh = verifiedIsGuest ? "" : verifiedGh;
    const actorName = (
      (currentPlayer && currentPlayer.name) ||
      verifiedName ||
      actorGh ||
      "Guest"
    ).trim().slice(0, 24) || "Guest";
    const actorOwnerKey = verifiedOwnerKey || (actorGh ? normKey(actorGh) : "");
    const isVerifiedOwner = (ownerKey) => matchesOwner(ownerKey, actorGh, actorOwnerKey);
    // The cid is client-supplied, so the fallback is prefixed to never equal an account key.
    const authorKey = normKey(actorOwnerKey) || normKey(`cid:${cid}`);
    const canEditRoom = (roomId, roomOwnerKey) =>
      isVerifiedOwner(roomOwnerKey) || this.getRoomMembers(roomId).some((m) => isVerifiedOwner(m.member_key));
    const matchesPersonalOwner = (worldMeta) => verifiedIsAdmin || isVerifiedOwner(worldMeta.ownerKey);
    const nowSec = Date.now() / 1000;

    if (action === "join") {
      const isGuest = verifiedIsGuest;
      const ghLogin = actorGh;
      const rawName = isGuest
        ? (verifiedName || "Guest").trim().slice(0, 24) || "Guest"
        : (String(data.name || verifiedName || ghLogin || "Member").trim().slice(0, 24) || ghLogin);
      const canGm = verifiedIsAdmin;
      const color = PLAYER_COLORS[hashColorIndex(cid)];
      const px = Number(data.x ?? 0.5);
      const py = Number(data.y ?? 3.0);
      const pz = Number(data.z ?? 0.5);
      const pyaw = Number(data.yaw ?? 0.0);
      const ppitch = Number(data.pitch ?? -0.06);
      if (![px, py, pz, pyaw, ppitch].every(Number.isFinite)) {
        return { status: 400, body: { error: "Invalid coords" } };
      }
      const veh = ALLOWED_VEHICLES.has(String(data.vehicle || "")) ? String(data.vehicle || "") : "";
      const vt = Number.isInteger(data.vitaTier) ? Math.max(0, Math.min(3, data.vitaTier)) : 0;
      const playerObj = {
        cid,
        name: rawName,
        ghLogin,
        isGuest,
        avatarUrl: isGuest ? "" : String(data.avatarUrl || "").trim().slice(0, 300),
        faceUv: isGuest ? "" : String(data.faceUv || "").trim().slice(0, 120),
        isHuiyeol: canGm,
        color,
        x: px,
        y: py,
        z: pz,
        yaw: pyaw,
        pitch: ppitch,
        mode: data.mode === "survival" ? "survival" : "creative",
        flying: Boolean(data.flying),
        sitting: Boolean(data.sitting),
        smoking: Boolean(data.smoking),
        smokeStyle: sanitizeSmokeStyle(data.smokeStyle),
        vehicle: veh,
        vitaTier: vt
      };
      if (targetWs) {
        targetWs.serializeAttachment({
          ...(targetAtt || {}),
          cid,
          player: playerObj
        });
      }
      const pub = publicPlayer(playerObj);
      this.broadcast({ type: "player_join", player: pub }, cid);
      return { status: 200, body: { ok: true, player: pub } };
    }

    if (action === "move") {
      if (!currentPlayer) return { status: 404, body: { error: "Not joined" } };
      if (!this.checkRateLimit(cid, "move", 16, 1000)) {
        return { status: 200, body: { ok: true, throttled: true } };
      }
      const mx = Number(data.x ?? currentPlayer.x);
      const my = Number(data.y ?? currentPlayer.y);
      const mz = Number(data.z ?? currentPlayer.z);
      const myaw = Number(data.yaw ?? currentPlayer.yaw);
      const mpitch = Number(data.pitch ?? currentPlayer.pitch);
      if (![mx, my, mz, myaw, mpitch].every(Number.isFinite)) {
        return { status: 400, body: { error: "Invalid coords" } };
      }
      const mode = data.mode === "survival" ? "survival" : "creative";
      const veh = data.vehicle !== undefined
        ? (ALLOWED_VEHICLES.has(String(data.vehicle || "")) ? String(data.vehicle || "") : "")
        : (currentPlayer.vehicle || "");
      const vt = data.vitaTier !== undefined
        ? Math.max(0, Math.min(3, Number.parseInt(data.vitaTier, 10) || 0))
        : (currentPlayer.vitaTier || 0);
      const updated = {
        ...currentPlayer,
        x: Math.round(mx * 1000) / 1000,
        y: Math.round(my * 1000) / 1000,
        z: Math.round(mz * 1000) / 1000,
        yaw: Math.round(myaw * 1000) / 1000,
        pitch: Math.round(mpitch * 1000) / 1000,
        mode,
        flying: Boolean(data.flying),
        sitting: data.sitting !== undefined ? Boolean(data.sitting) : Boolean(currentPlayer.sitting),
        smoking: data.smoking !== undefined ? Boolean(data.smoking) : Boolean(currentPlayer.smoking),
        smokeStyle: data.smokeStyle !== undefined
          ? sanitizeSmokeStyle(data.smokeStyle)
          : sanitizeSmokeStyle(currentPlayer.smokeStyle),
        vehicle: veh,
        vitaTier: vt
      };
      if (targetWs) {
        targetWs.serializeAttachment({ ...(targetAtt || {}), cid, player: updated });
      }
      this.broadcast({ type: "player_move", player: publicPlayer(updated) }, cid);
      return { status: 200, body: { ok: true } };
    }

    if (action === "pebble") {
      if (!this.checkRateLimit(cid, "pebble", 12, 3000)) {
        return { status: 429, body: { error: "Too fast" } };
      }
      const nums = [data.px, data.py, data.pz, data.vx, data.vy, data.vz].map(Number);
      if (!nums.every(Number.isFinite)) {
        return { status: 400, body: { error: "Invalid pebble" } };
      }
      this.broadcast({
        type: "pebble",
        cid,
        px: Math.round(nums[0] * 100) / 100,
        py: Math.round(nums[1] * 100) / 100,
        pz: Math.round(nums[2] * 100) / 100,
        vx: Math.round(nums[3] * 100) / 100,
        vy: Math.round(nums[4] * 100) / 100,
        vz: Math.round(nums[5] * 100) / 100
      }, cid);
      return { status: 200, body: { ok: true } };
    }

    if (action === "gun_shot") {
      if (!currentPlayer) return { status: 403, body: { error: "Not joined" } };
      if (!this.checkRateLimit(cid, "gun_shot", 8, 1000)) {
        return { status: 429, body: { error: "사격이 너무 빠릅니다." } };
      }
      const nums = [data.x1, data.y1, data.z1, data.x2, data.y2, data.z2].map(Number);
      if (!nums.every(Number.isFinite)) return { status: 400, body: { error: "Invalid tracer" } };
      this.broadcast({
        type: "gun_shot",
        cid,
        x1: Math.round(nums[0] * 100) / 100,
        y1: Math.round(nums[1] * 100) / 100,
        z1: Math.round(nums[2] * 100) / 100,
        x2: Math.round(nums[3] * 100) / 100,
        y2: Math.round(nums[4] * 100) / 100,
        z2: Math.round(nums[5] * 100) / 100
      }, cid);
      return { status: 200, body: { ok: true } };
    }

    if (RATE_LIMITED_ACTIONS.has(action) && !this.checkRateLimit(cid, "act", 30, 5000)) {
      return { status: 429, body: { error: "요청이 너무 빠릅니다. 잠시 후 다시 시도해 주세요." } };
    }

    // Coin transfers and unique purchases belonged to the retired economy. Stale clients get a
    // stable refusal and nothing is relayed or stored.
    if (action === "coin_send") {
      return { status: 410, body: { error: "코인 기능이 종료되었습니다." } };
    }

    if (action === "unique_buy") {
      const typeId = String(data.typeId || "").trim();
      if (typeId === "nature_trophy" && !verifiedIsAdmin) {
        return { status: 403, body: { error: "Nature 논문 트로피는 관리자가 수여하는 가구입니다." } };
      }
      return { status: 410, body: { error: "가구 구매 기능이 종료되었습니다. 모든 가구는 무료로 배치할 수 있습니다." } };
    }

    if (action === "claim_room" || action === "claim_plot") {
      const rid = String(data.roomId ?? data.plotId ?? "");
      if (!ROOM_IDS.has(rid)) return { status: 400, body: { error: "존재하지 않는 방입니다." } };
      if (!actorGh) return { status: 403, body: { error: "방 배정은 GitHub 로그인 후 이용할 수 있습니다." } };
      const actorKey = normKey(actorGh);
      if (!actorKey || actorKey === "guest") {
        return { status: 400, body: { error: "GitHub 계정 정보를 확인해 주세요." } };
      }

      const cur = this.sql.exec("SELECT owner, owner_key FROM rooms WHERE id = ?", rid).toArray()[0];
      if (cur && cur.owner_key && !isVerifiedOwner(cur.owner_key)) {
        return { status: 403, body: { error: `ROOM ${rid}은(는) 이미 ${cur.owner}님의 개인 방입니다.` } };
      }
      const allRooms = this.sql.exec("SELECT id, owner, owner_key FROM rooms WHERE id != ?", rid).toArray();
      const other = allRooms.find((r) => isVerifiedOwner(r.owner_key));
      if (other) {
        return {
          status: 400,
          body: { error: `이미 ROOM ${other.id}을(를) 배정받았습니다. 먼저 반납해 주세요.` }
        };
      }
      this.sql.exec(
        "INSERT OR REPLACE INTO rooms (id, owner, owner_key) VALUES (?, ?, ?)",
        rid,
        actorName,
        actorKey
      );
      const roomsCopy = this.getRoomsSnapshot();
      this.broadcast({ type: "rooms_update", rooms: roomsCopy });
      return { status: 200, body: { ok: true, rooms: roomsCopy } };
    }

    if (action === "unclaim_room" || action === "unclaim_plot") {
      const rid = String(data.roomId ?? data.plotId ?? "");
      if (!ROOM_IDS.has(rid)) return { status: 400, body: { error: "존재하지 않는 방입니다." } };
      if (!actorGh) return { status: 403, body: { error: "방 반납은 GitHub 로그인 후 이용할 수 있습니다." } };
      const isAdmin = verifiedIsAdmin;

      const cur = this.sql.exec("SELECT owner, owner_key FROM rooms WHERE id = ?", rid).toArray()[0];
      if (!cur || !cur.owner_key) {
        return { status: 200, body: { ok: true, rooms: this.getRoomsSnapshot() } };
      }
      if (!isVerifiedOwner(cur.owner_key) && !isAdmin) {
        return { status: 403, body: { error: `${cur.owner}님 또는 관리자만 방을 반납할 수 있습니다.` } };
      }
      this.sql.exec("DELETE FROM rooms WHERE id = ?", rid);
      this.sql.exec("DELETE FROM room_members WHERE room_id = ?", rid);
      const roomsCopy = this.getRoomsSnapshot();
      this.broadcast({ type: "rooms_update", rooms: roomsCopy });
      return { status: 200, body: { ok: true, rooms: roomsCopy } };
    }

    if (action === "room_add_member" || action === "room_remove_member") {
      const rid = String(data.roomId ?? "");
      if (!ROOM_IDS.has(rid)) return { status: 400, body: { error: "존재하지 않는 방입니다." } };
      const cur = this.sql.exec("SELECT owner, owner_key FROM rooms WHERE id = ?", rid).toArray()[0];
      if (!cur || !cur.owner_key) return { status: 400, body: { error: `ROOM ${rid}은(는) 아직 배정되지 않은 방입니다.` } };
      if (!isVerifiedOwner(cur.owner_key) && !verifiedIsAdmin) {
        return { status: 403, body: { error: `${cur.owner}님 또는 관리자만 룸메이트를 관리할 수 있습니다.` } };
      }
      const memberKey = normKey(data.memberKey);
      if (!/^[a-z0-9]{1,40}$/.test(memberKey)) return { status: 400, body: { error: "룸메이트 계정을 확인해 주세요." } };

      if (action === "room_add_member") {
        if (memberKey === normKey(cur.owner_key)) {
          return { status: 400, body: { error: "방 주인은 룸메이트로 추가할 수 없습니다." } };
        }
        const others = this.getRoomMembers(rid).filter((m) => m.member_key !== memberKey);
        if (others.length >= MAX_ROOMMATES_PER_ROOM) {
          return { status: 409, body: { error: `ROOM ${rid}에는 이미 룸메이트가 있습니다. (방마다 최대 2명)` } };
        }
        this.sql.exec(
          "INSERT OR REPLACE INTO room_members (room_id, member_key, member_name, added_at) VALUES (?, ?, ?, ?)",
          rid,
          memberKey,
          sanitizeVisitorText(data.memberName, 24) || memberKey,
          Date.now()
        );
      } else {
        this.sql.exec("DELETE FROM room_members WHERE room_id = ? AND member_key = ?", rid, memberKey);
      }
      const roomsCopy = this.getRoomsSnapshot();
      this.broadcast({ type: "rooms_update", rooms: roomsCopy });
      return { status: 200, body: { ok: true, rooms: roomsCopy } };
    }

    if (action === "world_settings") {
      const worldMeta = this.getWorldMeta();
      if (!worldMeta.worldId || worldMeta.worldId === "main") return { status: 400, body: { error: "개인 월드에서만 설정할 수 있습니다." } };
      if (!matchesPersonalOwner(worldMeta)) return { status: 403, body: { error: "개인 월드 주인만 설정을 변경할 수 있습니다." } };
      this.setWorldMeta(
        worldMeta.worldId,
        worldMeta.ownerKey,
        String(data.ownerName || worldMeta.ownerName || actorName).slice(0, 28),
        Boolean(data.allowVisitors),
        data.visitorAccess !== undefined ? normalizeVisitorAccess(data.visitorAccess, Boolean(data.allowVisitors)) : undefined
      );
      const updated = this.getWorldMeta();
      this.broadcast({ type: "world_meta", worldMeta: updated });
      return { status: 200, body: { ok: true, worldMeta: updated } };
    }

    if (action === "block") {
      const op = String(data.op || "");
      const bx = Number.parseInt(data.x, 10);
      const by = Number.parseInt(data.y, 10);
      const bz = Number.parseInt(data.z, 10);
      if (!Number.isInteger(bx) || !Number.isInteger(by) || !Number.isInteger(bz)) return { status: 400, body: { error: "Invalid coords" } };
      const worldMeta = this.getWorldMeta();
      const isPersonal = worldMeta.worldId && worldMeta.worldId.startsWith("home-");
      const minXZ = isPersonal ? PERSONAL_MIN_XZ : WORLD_MIN_X;
      const maxXZ = isPersonal ? PERSONAL_MAX_XZ : WORLD_MAX_X;
      if (bx < minXZ || bx > maxXZ || bz < minXZ || bz > maxXZ || by < WORLD_MIN_Y || by > WORLD_MAX_Y) return { status: 403, body: { error: "월드 범위를 벗어난 위치입니다." } };
      const isGuest = verifiedIsGuest;
      const isAdmin = verifiedIsAdmin;
      const adminCanDestroy = isAdmin && Boolean(data.adminOverride);
      const key = `${bx},${by},${bz}`;
      const isPersonalOwner = isPersonal && matchesPersonalOwner(worldMeta);
      const existing = this.readCell(key);
      const zone = isPersonal ? "personal" : blockZoneOf(bx, by, bz);
      if (isPersonal) {
        const denial = isPersonalOwner ? "" : personalVisitorDenial(worldMeta, verifiedIsGuest);
        if (denial) return { status: 403, body: { error: denial } };
      } else {
        // Placing on public ground or its 1-block edge could wall off a path; removing a placed block cannot.
        if (op !== "del" && !adminCanDestroy && isPublicSpaceBuffer(bx, by, bz)) {
          return {
            status: 403,
            body: {
              error: isAdmin
                ? "안전 잠금: [관리자 파괴: ON] 상태에서만 공용 도로·광장·흡연장·포탈 주변에 블록을 둘 수 있습니다."
                : "공용 도로·광장·흡연장·포탈과 그 가장자리 1칸에는 블록을 설치할 수 없습니다."
            }
          };
        }
        if (op === "del") {
          if (!existing.placed && !adminCanDestroy) {
            return {
              status: 403,
              body: {
                error: isAdmin
                  ? "안전 잠금: 상단 [관리자 파괴: OFF]를 ON으로 켜야 기본 구조물·가로등·지형을 부술 수 있습니다."
                  : "기본 연구실·공원·주차장·가로등 구조물은 부술 수 없습니다. (직접 설치한 블록만 삭제 가능)"
              }
            };
          }
        }
        if (zone === "building") {
          const room = findRoomEditAt(bx, by, bz);
          if (!room) {
            if (!adminCanDestroy) {
              return { status: 403, body: { error: isAdmin ? "안전 잠금: [관리자 파괴: ON] 상태에서만 311동 공용 골조를 편집할 수 있습니다." : "311동 공용 구역·골조는 편집할 수 없습니다." } };
            }
          } else {
            const info = this.sql.exec("SELECT owner, owner_key FROM rooms WHERE id = ?", room.id).toArray()[0];
            if (!info || !info.owner_key) {
              if (!isAdmin) {
                return { status: 403, body: { error: `ROOM ${room.id}은(는) 빈 방입니다. 방을 배정받은 뒤 편집할 수 있습니다.` } };
              }
            } else if (!canEditRoom(room.id, info.owner_key) && !adminCanDestroy) {
              return { status: 403, body: { error: `ROOM ${room.id}은(는) ${info.owner}님의 개인 방입니다.` } };
            }
          }
        }
      }
      const blockId = String(data.blockId || "");
      const isSet = op === "set";
      if (op !== "del" && !(isSet && ALLOWED_BLOCKS.has(blockId))) {
        return { status: 400, body: { error: "Invalid block op" } };
      }

      // Guests build temporarily everywhere except in a personal world they own.
      const isTemporaryGuest = isGuest && !isPersonalOwner;
      const guestKey = verifiedOwnerKey || cid;
      const isOwnBlock =
        existing.placed && (existing.author === authorKey || (isGuest && existing.guestCid === guestKey));
      if (isTemporaryGuest) {
        if (isSet ? existing.placed && !isOwnBlock : !isOwnBlock) {
          return { status: 403, body: { error: "게스트는 본인이 설치한 블록만 바꾸거나 삭제할 수 있습니다." } };
        }
        if (isSet) {
          const active = this.sql
            .exec("SELECT COUNT(*) AS c FROM diff_add WHERE guest_cid = ? AND expires_at > ? AND k != ?", guestKey, nowSec, key)
            .one();
          if (active.c >= MAX_GUEST_BLOCKS_PER_CID) {
            return { status: 403, body: { error: `게스트는 블록을 최대 ${MAX_GUEST_BLOCKS_PER_CID}개까지 설치할 수 있습니다. 기존 블록이 사라진 뒤 다시 시도해 주세요.` } };
          }
        }
      } else if (!isAdmin && !isPersonalOwner) {
        const zoneCap = zone === "rooftop" ? MAX_ROOFTOP_BLOCKS_PER_MEMBER : zone === "outdoor" ? MAX_OUTDOOR_BLOCKS_PER_MEMBER : 0;
        if (isSet && zoneCap && !isOwnBlock && this.getAuthorZoneCounts(authorKey)[zone] >= zoneCap) {
          const zoneLabel = zone === "rooftop" ? "옥상" : "야외";
          return { status: 403, body: { error: `${zoneLabel}에는 1인당 블록을 최대 ${zoneCap}개까지 설치할 수 있습니다.` } };
        }
        // Overwriting counts like deleting, otherwise replacing a block first would sidestep the limit.
        // Inside a room the actor already passed the room permission check, so clearing it is allowed.
        if (existing.placed && !isOwnBlock && zone !== "building" && !this.tryCrossAuthorEdit(authorKey)) {
          return { status: 429, body: { error: "다른 사람의 블록을 짧은 시간에 너무 많이 지웠습니다. 10분 뒤에 다시 시도해 주세요." } };
        }
      }

      if (isSet) {
        this.writeCell(key, {
          block: blockId,
          author: authorKey,
          guestCid: isTemporaryGuest ? guestKey : "",
          expiresAt: isTemporaryGuest ? nowSec + GUEST_BLOCK_TTL_SEC : null
        });
      } else {
        this.sql.exec("DELETE FROM diff_add WHERE k = ?", key);
        // Only these callers may leave a hole in generated terrain; for everyone else the base block returns.
        if (isPersonal ? !isTemporaryGuest : adminCanDestroy) {
          this.sql.exec("INSERT OR IGNORE INTO diff_del (k) VALUES (?)", key);
        }
      }
      const updated = this.readCell(key);
      this.appendEditLog(authorKey, op, key, existing, updated.block);
      if (!isPersonal) {
        if (existing.placed) this.adjustAuthorZoneCount(existing.author, zone, -1);
        if (isSet) this.adjustAuthorZoneCount(authorKey, zone, 1);
      }
      this.broadcast(this.cellUpdateEvent(cid, key, updated), cid);
      if (isTemporaryGuest || existing.expiresAt !== null) await this.scheduleNextGuestAlarm();
      return { status: 200, body: { ok: true } };
    }

    if (action === "undo_actor") {
      if (!verifiedIsAdmin) return { status: 403, body: { error: "관리자만 편집을 되돌릴 수 있습니다." } };
      const targetKey = normKey(data.actorKey);
      const sinceTs = parseStrictNum(data.sinceTs);
      if (!targetKey) return { status: 400, body: { error: "Missing actorKey" } };
      if (!Number.isFinite(sinceTs) || sinceTs < 0) {
        return { status: 400, body: { error: "sinceTs must be a Unix time in seconds" } };
      }
      const { reverted, skipped } = this.ctx.storage.transactionSync(
        () => this.undoActorEdits(targetKey, sinceTs, authorKey)
      );
      if (reverted.length > UNDO_FULL_SYNC_THRESHOLD) {
        this.broadcastFullState("관리자가 일부 블록 편집을 되돌렸습니다.");
      } else {
        for (const event of reverted) this.broadcast(event);
      }
      await this.scheduleNextGuestAlarm();
      return { status: 200, body: { ok: true, reverted: reverted.length, skipped } };
    }

    if (action === "prop_upsert") {
      const prec = data.prop;
      if (!prec || typeof prec !== "object" || !prec.id || !prec.typeId) {
        return { status: 400, body: { error: "Invalid prop data" } };
      }
      const px = Number(prec.x ?? 0);
      const py = Number(prec.y ?? 1);
      const pz = Number(prec.z ?? 0);
      const prot = Number(prec.rotY ?? 0);
      if (![px, py, pz, prot].every(Number.isFinite)) {
        return { status: 400, body: { error: "Invalid prop coords" } };
      }
      const typeId = String(prec.typeId);
      if (!ALLOWED_PROP_TYPES.has(typeId)) return { status: 400, body: { error: "지원하지 않는 가구 종류입니다." } };

      const actorKey = normKey(actorOwnerKey) || cid;
      const isAdmin = verifiedIsAdmin;
      const pid = String(prec.id).slice(0, 48);
      const rawMeta = prec.meta && typeof prec.meta === "object" ? prec.meta : null;
      const rawScreenImg = rawMeta ? String(rawMeta.screenImage || "").trim() : "";
      const validInlineImg =
        rawScreenImg.length <= 125000 &&
        /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(rawScreenImg);
      // Compute SHA-256 before entering the synchronous SQL check-then-write block so no await opens a race window.
      const precomputedHash = validInlineImg ? await hashPropImageData(rawScreenImg) : "";

      const runTx = (fn) =>
        this.ctx && this.ctx.storage && typeof this.ctx.storage.transactionSync === "function"
          ? this.ctx.storage.transactionSync(fn)
          : fn();

      const txResult = runTx(() => {
        const existing = this.sql
          .exec("SELECT owner_key, x, y, z, type_id, meta_json FROM props WHERE id = ?", pid)
          .toArray()[0];
        const worldMeta = this.getWorldMeta();
        const isPersonal = worldMeta.worldId && worldMeta.worldId.startsWith("home-");
        const isPersonalOwner = isPersonal && matchesPersonalOwner(worldMeta);
        const minXZ = isPersonal ? PERSONAL_MIN_XZ : WORLD_MIN_X;
        const maxXZ = isPersonal ? PERSONAL_MAX_XZ : WORLD_MAX_X;
        if (px < minXZ || px > maxXZ + 1 || pz < minXZ || pz > maxXZ + 1 || py < WORLD_MIN_Y || py > WORLD_MAX_Y + 2) {
          return { status: 403, body: { error: "월드 범위를 벗어난 위치입니다." } };
        }
        if (existing && existing.type_id !== typeId) {
          return { status: 400, body: { error: "이미 놓인 가구의 종류는 바꿀 수 없습니다." } };
        }
        if (!existing && typeId === "nature_trophy" && !isAdmin) {
          return { status: 403, body: { error: "Nature 논문 트로피는 관리자만 수여할 수 있습니다." } };
        }
        if (isPersonal) {
          const denial = isPersonalOwner ? "" : personalVisitorDenial(worldMeta, verifiedIsGuest);
          if (denial) return { status: 403, body: { error: denial } };
        } else if (!isAdmin) {
          // Guests furnish their own personal world; the shared campus keeps member-owned furniture only.
          if (verifiedIsGuest) {
            return { status: 403, body: { error: "메인 캠퍼스 가구 배치는 GitHub 로그인 후 가능합니다. 개인 월드에서는 자유롭게 배치할 수 있습니다." } };
          }
          const existingEmptyRoom = existing && this.findUnclaimedRoomAt(existing.x, existing.y, existing.z);
          if (existingEmptyRoom) {
            return { status: 403, body: { error: `ROOM ${existingEmptyRoom.id}은(는) 빈 방입니다. 방을 배정받은 뒤 편집할 수 있습니다.` } };
          }
          const room = findRoomInteriorAt(px, py, pz);
          if (room) {
            const info = this.sql.exec("SELECT owner, owner_key FROM rooms WHERE id = ?", room.id).toArray()[0];
            if (!info || !info.owner_key) {
              return { status: 403, body: { error: `ROOM ${room.id}은(는) 빈 방입니다. 방을 배정받은 뒤 편집할 수 있습니다.` } };
            }
            if (!canEditRoom(room.id, info.owner_key)) {
              return { status: 403, body: { error: `ROOM ${room.id}은(는) ${info.owner}님의 개인 방입니다.` } };
            }
          }
        }
        let canMutateExisting =
          isAdmin ||
          isPersonalOwner ||
          isVerifiedOwner(existing && existing.owner_key);
        if (existing && !canMutateExisting && !isPersonal) {
          const existingRoom = findRoomInteriorAt(existing.x, existing.y, existing.z);
          if (existingRoom) {
            const existingInfo = this.sql.exec("SELECT owner, owner_key FROM rooms WHERE id = ?", existingRoom.id).toArray()[0];
            if (existingInfo && canEditRoom(existingRoom.id, existingInfo.owner_key)) {
              canMutateExisting = true;
            }
          }
        }
        if (
          existing && !canMutateExisting &&
          (isPersonal || existing.owner_key)
        ) {
          return { status: 403, body: { error: "다른 사람의 가구는 이동할 수 없습니다." } };
        }
        const awardedKey = !existing && typeId === "nature_trophy"
          ? normKey(data.awardOwnerKey ?? prec.awardOwnerKey)
          : "";
        const ownerKey = (existing && existing.owner_key ? existing.owner_key : awardedKey || actorKey).slice(0, 40);
        const cleanMeta = this.sanitizeScreenMeta(prec.meta);
        if (!isAdmin) {
          if (!existing) {
            const counts = this.sql
              .exec("SELECT COUNT(*) AS total, COUNT(CASE WHEN owner_key = ? THEN 1 END) AS owned FROM props", ownerKey)
              .one();
            if (counts.owned >= MAX_PROPS_PER_OWNER) {
              return { status: 403, body: { error: `가구는 1인당 최대 ${MAX_PROPS_PER_OWNER}개까지 놓을 수 있습니다.` } };
            }
            if (counts.total >= MAX_PROPS_PER_WORLD) {
              return { status: 403, body: { error: `이 월드에는 가구를 최대 ${MAX_PROPS_PER_WORLD}개까지 놓을 수 있습니다.` } };
            }
          }
          const hadImage = Boolean(existing && hasStoredScreenImage(existing.meta_json));
          if (cleanMeta && cleanMeta.screenImage && !hadImage) {
            const images = this.sql
              .exec(
                "SELECT COUNT(*) AS c FROM props WHERE owner_key = ? AND id != ? AND (meta_json LIKE '%\"screenImageHash\":\"%' OR (meta_json LIKE '%\"screenImage\":\"%' AND meta_json NOT LIKE '%\"screenImage\":\"\"%'))",
                ownerKey,
                pid
              )
              .one();
            if (images.c >= MAX_SCREEN_IMAGES_PER_OWNER) {
              return { status: 403, body: { error: `사진을 넣은 화면은 1인당 최대 ${MAX_SCREEN_IMAGES_PER_OWNER}개까지 둘 수 있습니다.` } };
            }
          }
        }
        const { storageJson, publicMeta } = this.storePropMetaSync(cleanMeta, precomputedHash);
        const saved = {
          id: pid,
          typeId,
          x: Math.round(px * 1000) / 1000,
          y: Math.round(py * 1000) / 1000,
          z: Math.round(pz * 1000) / 1000,
          rotY: Math.round(prot * 10000) / 10000,
          ownerKey,
          meta: publicMeta
        };
        this.sql.exec(
          "INSERT OR REPLACE INTO props (id, type_id, x, y, z, rot_y, owner_key, meta_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          saved.id,
          saved.typeId,
          saved.x,
          saved.y,
          saved.z,
          saved.rotY,
          saved.ownerKey,
          storageJson
        );
        if (existing && existing.meta_json && existing.meta_json !== storageJson) {
          this.pruneUnusedPropImages();
        }
        return { status: 200, saved };
      });

      if (txResult.status !== 200) return txResult;
      this.broadcast({ type: "prop_upsert", cid, prop: txResult.saved }, cid);
      return { status: 200, body: { ok: true, prop: txResult.saved } };
    }

    if (action === "prop_del") {
      const pid = String(data.id || "").slice(0, 48);
      if (!pid) return { status: 400, body: { error: "Missing prop id" } };
      const isAdmin = verifiedIsAdmin;
      const worldMeta = this.getWorldMeta();
      const isPersonal = worldMeta.worldId && worldMeta.worldId.startsWith("home-");
      const isPersonalOwner = isPersonal && matchesPersonalOwner(worldMeta);
      const existing = this.sql.exec("SELECT owner_key, x, y, z FROM props WHERE id = ?", pid).toArray()[0];
      if (!existing) return { status: 200, body: { ok: true } };
      if (isPersonal && !isPersonalOwner) {
        const denial = personalVisitorDenial(worldMeta, verifiedIsGuest);
        if (denial) return { status: 403, body: { error: denial } };
      }
      if (!isPersonal && !isAdmin) {
        const emptyRoom = this.findUnclaimedRoomAt(existing.x, existing.y, existing.z);
        if (emptyRoom) return { status: 403, body: { error: `ROOM ${emptyRoom.id}은(는) 빈 방입니다. 방을 배정받은 뒤 편집할 수 있습니다.` } };
      }
      let canDelete =
        isAdmin ||
        isPersonalOwner ||
        isVerifiedOwner(existing.owner_key);
      if (!canDelete && !isPersonal) {
        const room = findRoomInteriorAt(existing.x, existing.y, existing.z);
        if (room) {
          const info = this.sql.exec("SELECT owner, owner_key FROM rooms WHERE id = ?", room.id).toArray()[0];
          if (info && canEditRoom(room.id, info.owner_key)) {
            canDelete = true;
          }
        }
      }
      if (!canDelete) {
        return { status: 403, body: { error: "다른 사람의 가구는 삭제할 수 없습니다." } };
      }
      this.sql.exec("DELETE FROM props WHERE id = ?", pid);
      this.pruneUnusedPropImages();
      this.broadcast({ type: "prop_del", cid, id: pid }, cid);
      return { status: 200, body: { ok: true } };
    }

    if (action === "door_toggle") {
      const worldMeta = this.getWorldMeta();
      const isPersonal = Boolean(worldMeta.worldId && worldMeta.worldId.startsWith("home-"));
      if (isPersonal) return { status: 400, body: { error: "개인 월드에는 방 문이 없습니다." } };
      const rid = String(data.roomId || "").trim().slice(0, 16);
      if (!ROOM_IDS.has(rid)) return { status: 400, body: { error: "Invalid roomId" } };
      const isOpen = Boolean(data.isOpen);
      this.sql.exec("INSERT OR REPLACE INTO doors (room_id, is_open) VALUES (?, ?)", rid, isOpen ? 1 : 0);
      this.broadcast({ type: "door_toggle", cid, roomId: rid, isOpen }, cid);
      return { status: 200, body: { ok: true } };
    }

    if (action === "smoke_puff") {
      if (!currentPlayer) return { status: 403, body: { error: "Not joined" } };
      if (!this.checkRateLimit(cid, "smoke_puff", 6, 10000)) {
        return { status: 429, body: { error: "잠시 후 다시 시도해 주세요." } };
      }
      this.broadcast({ type: "smoke_puff", cid }, cid);
      return { status: 200, body: { ok: true } };
    }

    // Shared smoking moments: a smoke ring, or lighting up from a nearby smoker's ember.
    if (action === "smoke_fx") {
      if (!currentPlayer) return { status: 403, body: { error: "Not joined" } };
      const kind = String(data.kind || "").trim();
      if (!SMOKE_FX_KINDS.has(kind)) return { status: 400, body: { error: "Invalid smoke effect" } };
      if (!this.checkRateLimit(cid, "smoke_fx", 8, 10000)) {
        return { status: 429, body: { error: "잠시 후 다시 시도해 주세요." } };
      }
      const targetCid = kind === "share_light" ? String(data.targetCid || "").trim().slice(0, 64) : "";
      this.broadcast({ type: "smoke_fx", cid, fromName: actorName, kind, targetCid }, cid);
      return { status: 200, body: { ok: true } };
    }

    // Shared daily pavilion ashtray counter (resets at KST midnight).
    if (action === "smoke_end") {
      if (!currentPlayer) return { status: 403, body: { error: "Not joined" } };
      if (!this.checkRateLimit(authorKey, "smoke_end", 3, 60000)) {
        return { status: 429, body: { error: "잠시 후 다시 시도해 주세요." } };
      }
      const ashtray = this.incrementAshtrayCount();
      this.broadcast({ type: "smoke_end", cid, ashtray }, cid);
      return { status: 200, body: { ok: true, ashtray } };
    }

    // Campus & personal-world guestbook (author/owner/admin may delete).
    if (action === "guestbook_add") {
      if (!currentPlayer) return { status: 403, body: { error: "Not joined" } };
      const message = String(data.message || "").replace(/\s+/g, " ").trim().slice(0, MAX_GUESTBOOK_MSG_LEN);
      if (!message) return { status: 400, body: { error: "방명록 내용을 입력해 주세요." } };
      if (!this.checkRateLimit(authorKey, "guestbook_add", 3, 60000)) {
        return { status: 429, body: { error: "방명록은 1분에 3건까지 남길 수 있습니다." } };
      }
      const gbAuthorKey = authorKey.slice(0, 48);
      const authorName = String(actorName || "Guest").trim().slice(0, 28) || "Guest";
      const createdAt = Date.now();
      this.sql.exec(
        "INSERT INTO guestbook (author_key, author_name, is_guest, message, created_at) VALUES (?, ?, ?, ?, ?)",
        gbAuthorKey,
        authorName,
        verifiedIsGuest ? 1 : 0,
        message,
        createdAt
      );
      const inserted = this.sql.exec("SELECT MAX(id) AS id FROM guestbook").one();
      const id = inserted ? inserted.id : 0;
      this.sql.exec(
        "DELETE FROM guestbook WHERE author_key = ? AND id NOT IN (SELECT id FROM guestbook WHERE author_key = ? ORDER BY id DESC LIMIT ?)",
        gbAuthorKey,
        gbAuthorKey,
        MAX_GUESTBOOK_PER_AUTHOR
      );
      this.sql.exec(
        "DELETE FROM guestbook WHERE id NOT IN (SELECT id FROM guestbook ORDER BY id DESC LIMIT ?)",
        MAX_GUESTBOOK_ENTRIES
      );
      const entry = { id, authorKey: gbAuthorKey, authorName, isGuest: verifiedIsGuest, message, createdAt };
      this.broadcast({ type: "guestbook_update", entry });
      return { status: 200, body: { ok: true, entry } };
    }

    if (action === "guestbook_del") {
      if (!currentPlayer) return { status: 403, body: { error: "Not joined" } };
      const entryId = parseStrictNum(data.id);
      if (!Number.isInteger(entryId) || entryId < 1) {
        return { status: 400, body: { error: "Invalid guestbook id" } };
      }
      const existing = this.sql.exec("SELECT id, author_key FROM guestbook WHERE id = ?", entryId).toArray()[0];
      if (!existing) return { status: 404, body: { error: "해당 방명록 글을 찾을 수 없습니다." } };
      const worldMeta = this.getWorldMeta();
      const isPersonal = worldMeta.worldId && worldMeta.worldId.startsWith("home-");
      const isPersonalOwner = isPersonal && matchesPersonalOwner(worldMeta);
      const canDelete = verifiedIsAdmin || isPersonalOwner || isVerifiedOwner(existing.author_key);
      if (!canDelete) {
        return { status: 403, body: { error: "본인이 작성한 방명록 글만 삭제할 수 있습니다." } };
      }
      this.sql.exec("DELETE FROM guestbook WHERE id = ?", entryId);
      this.broadcast({ type: "guestbook_delete", id: entryId });
      return { status: 200, body: { ok: true, id: entryId } };
    }

    if (action === "player_attack") {
      if (!currentPlayer) return { status: 403, body: { error: "Not joined" } };
      if (!this.checkRateLimit(cid, "attack", 4, 1000)) {
        return { status: 429, body: { error: "공격이 너무 빠릅니다." } };
      }
      const targetCid = String(data.targetCid || "").trim().slice(0, 64);
      if (!targetCid || targetCid === cid) return { status: 400, body: { error: "Invalid target" } };
      const targetFound = this.findSocketByCid(targetCid);
      const targetPlayer = targetFound && targetFound.att ? targetFound.att.player : null;
      if (!targetPlayer) return { status: 404, body: { error: "Target offline" } };
      const isCreativeAdmin = Boolean(verifiedIsAdmin && currentPlayer.mode === "creative");
      const maxDmg = isCreativeAdmin ? 10 : (currentPlayer.vitaTier >= 3 ? 4 : 2);
      const damage = Math.max(1, Math.min(maxDmg, Number.parseInt(data.damage, 10) || 1));
      const dist = Math.hypot(
        (targetPlayer.x || 0) - (currentPlayer.x || 0),
        (targetPlayer.y || 0) - (currentPlayer.y || 0),
        (targetPlayer.z || 0) - (currentPlayer.z || 0)
      );
      const maxRange = 52;
      if (!Number.isFinite(dist) || dist > maxRange) {
        return { status: 400, body: { error: "공격 사거리를 벗어났습니다." } };
      }
      const fromName = actorName;
      const fromX = currentPlayer.x;
      const fromZ = currentPlayer.z;
      this.broadcast(
        { type: "player_hit", fromCid: cid, fromName, targetCid, damage, fromX, fromZ },
        cid
      );
      return { status: 200, body: { ok: true } };
    }

    if (action === "chat") {
      if (!this.checkRateLimit(cid, "chat", 5, 10000)) {
        return { status: 429, body: { error: "채팅을 너무 빠르게 입력하고 있습니다. 잠시 후 다시 시도해 주세요." } };
      }
      const text = String(data.text || "").trim().slice(0, 160);
      if (!text) return { status: 400, body: { error: "Empty message" } };
      if (
        text.startsWith("[COIN_SEND:") ||
        text.startsWith("[UNIQUE_BOUGHT:") ||
        text.startsWith("[PEBBLE:") ||
        text.startsWith("[VEH:")
      ) {
        return { status: 400, body: { error: "허용되지 않은 메시지 형식입니다." } };
      }
      const senderName = actorName;
      const senderCol = currentPlayer ? currentPlayer.color : "#0d9488";
      const msg = {
        id: `c_${Date.now()}_${cid.slice(0, 6)}`,
        cid,
        name: senderName,
        color: senderCol,
        text
      };
      this.sql.exec(
        "INSERT INTO chat (id, name, color, text) VALUES (?, ?, ?, ?)",
        msg.id,
        msg.name,
        msg.color,
        msg.text
      );
      this.sql.exec(
        "DELETE FROM chat WHERE seq NOT IN (SELECT seq FROM chat ORDER BY seq DESC LIMIT 40)"
      );
      this.broadcast({ type: "chat", message: msg });
      return { status: 200, body: { ok: true, message: msg } };
    }

    if (action === "reset") {
      const worldMeta = this.getWorldMeta();
      const isPersonal = worldMeta.worldId && worldMeta.worldId.startsWith("home-");
      const canGm = verifiedIsAdmin;
      const isPersonalOwner = isPersonal && matchesPersonalOwner(worldMeta);
      if (!canGm && !isPersonalOwner) return { status: 403, body: { error: isPersonal ? "개인 월드 주인만 초기화할 수 있습니다." : "메인 월드 초기화는 관리자만 가능합니다." } };
      const snapshotId = this.ctx.storage.transactionSync(() => {
        const savedId = this.saveWorldSnapshot(authorKey, "reset");
        this.clearWorldTables();
        return savedId;
      });
      await this.ctx.storage.deleteAlarm();
      const roomsCopy = this.getRoomsSnapshot();
      this.broadcast({
        type: "world_reset",
        rooms: roomsCopy,
        by: actorName
      });
      return { status: 200, body: { ok: true, snapshotId: snapshotId || null } };
    }

    if (action === "list_snapshots" || action === "restore_snapshot") {
      const worldMeta = this.getWorldMeta();
      const isPersonal = worldMeta.worldId && worldMeta.worldId.startsWith("home-");
      if (!verifiedIsAdmin && !(isPersonal && matchesPersonalOwner(worldMeta))) {
        return { status: 403, body: { error: isPersonal ? "개인 월드 주인만 백업을 관리할 수 있습니다." : "메인 월드 백업은 관리자만 관리할 수 있습니다." } };
      }
      if (action === "list_snapshots") {
        return { status: 200, body: { ok: true, snapshots: this.listWorldSnapshots() } };
      }
      const snapshotId = parseStrictNum(data.snapshotId);
      if (!Number.isInteger(snapshotId) || snapshotId < 1) return { status: 400, body: { error: "Invalid snapshotId" } };
      const payload = this.readWorldSnapshot(snapshotId);
      if (!payload) return { status: 404, body: { error: "해당 백업을 찾을 수 없습니다." } };
      this.ctx.storage.transactionSync(() => this.applyWorldSnapshot(payload));
      await this.scheduleNextGuestAlarm();
      this.broadcastFullState(`${actorName}님이 월드를 백업 시점으로 되돌렸습니다.`);
      return { status: 200, body: { ok: true, snapshotId } };
    }

    if (action === "leave") {
      if (targetWs) {
        this.handleDisconnect(targetWs);
        try {
          targetWs.close(1000, "leave");
        } catch (_) {}
      }
      return { status: 200, body: { ok: true } };
    }

    return { status: 400, body: { error: "Unknown action" } };
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
    }
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return jsonResponse(request, 200, { ok: true, service: "yhih-multiplayer" });
    }
    if (url.pathname === "/api/race-status" && request.method === "GET") {
      const roomRaw = String(url.searchParams.get("room") || "lab1").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "lab1";
      const stub = env.WORLD_ROOM.getByName(`race-${roomRaw}`);
      const fwdHeaders = stripInternalHeaders(request.headers);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (url.pathname === "/ws-race") {
      const reqOrigin = request.headers.get("Origin") || "";
      if (!reqOrigin || !ALLOWED_ORIGINS.includes(reqOrigin)) {
        return jsonResponse(request, 403, { error: "Origin not allowed" });
      }
      const roomRaw = String(url.searchParams.get("room") || "lobby").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "lobby";
      const stub = env.WORLD_ROOM.getByName(`race-${roomRaw}`);
      const fwdHeaders = stripInternalHeaders(request.headers);
      const ipHash = await hashIpAddr(request.headers.get("CF-Connecting-IP") || "");
      fwdHeaders.set("X-YHIH-IP-Hash", ipHash);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (
      url.pathname === "/api/auth-config" ||
      url.pathname === "/api/google-login" ||
      url.pathname === "/api/guest-session" ||
      url.pathname === "/api/ws-ticket" ||
      url.pathname === "/api/guest-logs" ||
      url.pathname === "/api/member-links" ||
      url.pathname === "/api/roster-refresh" ||
      url.pathname === "/api/worlds" ||
      url.pathname === "/api/econ" ||
      url.pathname === "/api/metalab-booths"
    ) {
      const stub = env.WORLD_ROOM.getByName("main-311");
      const fwdHeaders = stripInternalHeaders(request.headers);
      if (url.pathname === "/api/google-login") {
        const ipHash = await hashIpAddr(request.headers.get("CF-Connecting-IP") || "");
        fwdHeaders.set("X-YHIH-IP-Hash", ipHash);
      }
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (
      url.pathname === "/api/admin/freeze" ||
      url.pathname === "/api/admin/export" ||
      url.pathname === "/api/admin/import"
    ) {
      const rawWorld = String(url.searchParams.get("world") || "main").trim();
      const wid = sanitizeWorldId(rawWorld);
      if (rawWorld !== "main" && rawWorld !== "main-311" && wid !== rawWorld) {
        return jsonResponse(request, 400, { error: `Invalid target world parameter: ${rawWorld}` });
      }
      const stub = env.WORLD_ROOM.getByName(wid === "main" ? "main-311" : wid);
      const fwdHeaders = stripInternalHeaders(request.headers);
      fwdHeaders.set("X-YHIH-DO-World", wid);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (url.pathname === "/ws") {
      const wid = sanitizeWorldId(url.searchParams.get("world") || "main");
      const gt = String(url.searchParams.get("gt") || "").trim();
      if (!gt || !(gt.startsWith("gst_") || gt.startsWith("ghs_"))) {
        return jsonResponse(request, 401, {
          error: "GitHub 로그인 또는 Google 방문자 로그인 후 접속할 수 있습니다."
        });
      }
      const mainStub = env.WORLD_ROOM.getByName("main-311");
      const verifyRes = await mainStub.fetch(
        `https://internal/internal/verify-ws-token?gt=${encodeURIComponent(gt)}&world=${encodeURIComponent(wid)}`
      );
      if (!verifyRes.ok) {
        const errBody = await verifyRes.json().catch(() => ({ error: "세션이 만료되었습니다." }));
        return jsonResponse(request, verifyRes.status || 401, errBody);
      }
      const verified = await verifyRes.json();
      const ipHash = await hashIpAddr(request.headers.get("CF-Connecting-IP") || "");
      const fwdHeaders = stripInternalHeaders(request.headers);
      fwdHeaders.set("X-YHIH-DO-World", wid);
      fwdHeaders.set("X-YHIH-Auth-Kind", String(verified.kind || "guest"));
      fwdHeaders.set("X-YHIH-Auth-Token", gt);
      fwdHeaders.set("X-YHIH-Auth-Gh", String(verified.ghLogin || ""));
      fwdHeaders.set("X-YHIH-Auth-Name", encodeURIComponent(String(verified.name || "Guest")));
      fwdHeaders.set("X-YHIH-Auth-OwnerKey", String(verified.ownerKey || ""));
      fwdHeaders.set("X-YHIH-Auth-Admin", verified.isAdmin ? "1" : "0");
      fwdHeaders.set("X-YHIH-IP-Hash", ipHash);
      const doName = wid === "main" ? "main-311" : wid;
      const stub = env.WORLD_ROOM.getByName(doName);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (url.pathname === "/api/action") {
      const wid = sanitizeWorldId(url.searchParams.get("world") || "main");
      const gt = String(request.headers.get("X-YHIH-Ticket") || url.searchParams.get("gt") || "").trim();
      if (!gt || !(gt.startsWith("gst_") || gt.startsWith("ghs_"))) {
        return jsonResponse(request, 401, { error: "인증된 세션이 필요합니다." });
      }
      const mainStub = env.WORLD_ROOM.getByName("main-311");
      const verifyRes = await mainStub.fetch(
        `https://internal/internal/verify-ws-token?gt=${encodeURIComponent(gt)}&world=${encodeURIComponent(wid)}`
      );
      if (!verifyRes.ok) {
        const errBody = await verifyRes.json().catch(() => ({ error: "세션이 만료되었습니다." }));
        return jsonResponse(request, verifyRes.status || 401, errBody);
      }
      const verified = await verifyRes.json();
      const fwdHeaders = stripInternalHeaders(request.headers);
      fwdHeaders.set("X-YHIH-DO-World", wid);
      fwdHeaders.set("X-YHIH-Auth-Kind", String(verified.kind || "guest"));
      fwdHeaders.set("X-YHIH-Auth-Gh", String(verified.ghLogin || ""));
      fwdHeaders.set("X-YHIH-Auth-Name", encodeURIComponent(String(verified.name || "Guest")));
      fwdHeaders.set("X-YHIH-Auth-OwnerKey", String(verified.ownerKey || ""));
      fwdHeaders.set("X-YHIH-Auth-Admin", verified.isAdmin ? "1" : "0");
      const stub = env.WORLD_ROOM.getByName(wid === "main" ? "main-311" : wid);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (url.pathname === "/api/state" || url.pathname === "/api/prop-image") {
      const wid = sanitizeWorldId(url.searchParams.get("world") || "main");
      const stub = env.WORLD_ROOM.getByName(wid === "main" ? "main-311" : wid);
      const fwdHeaders = stripInternalHeaders(request.headers);
      fwdHeaders.set("X-YHIH-DO-World", wid);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    return jsonResponse(request, 404, { error: "Not found" });
  }
};