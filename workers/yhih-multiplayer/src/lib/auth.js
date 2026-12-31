// Auth, CORS, identity, visitor sanitization, and helper utilities for yhih-multiplayer.

import { resolveRole, parseAdminLogins } from "../../../shared/auth.js";
import { SEED_LAB_ROSTER, canEditBoothWithRoster } from "../../../shared/roster.js";
import {
  ALLOWED_ORIGINS,
  ALLOWED_VEHICLES,
  SMOKE_STYLES,
  VISITOR_ACCESS_LEVELS,
  SNAPSHOT_CHUNK_CHARS,
  PLAYER_COLORS,
  DEFAULT_GOOGLE_CLIENT_ID,
  GH_ORG_NAME,
  GH_REPO_SLUG,
  GH_AUTH_CACHE_TTL_MS
} from "./constants.js";

// Cryptographic SHA-256 content hash (128-bit hex prefix + length) for content-addressed prop images.
export async function hashPropImageData(str) {
  const bytes = new TextEncoder().encode(str);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  let hex = "";
  for (let i = 0; i < 16; i++) hex += digest[i].toString(16).padStart(2, "0");
  return `img_${str.length}_${hex}`;
}

export function hasStoredScreenImage(metaJson) {
  if (!metaJson) return false;
  try {
    const parsed = JSON.parse(metaJson);
    return Boolean(parsed && (parsed.screenImageHash || parsed.screenImage));
  } catch (_) {
    return false;
  }
}

export function sanitizeSmokeStyle(raw, fallback) {
  const s = String(raw || "").trim().toLowerCase();
  if (SMOKE_STYLES.has(s)) return s;
  return SMOKE_STYLES.has(fallback) ? fallback : "classic";
}

// Personal-world visitor rights. Older records only carry the allowVisitors boolean.
export function normalizeVisitorAccess(val, fallbackBool) {
  const s = String(val || "").trim().toLowerCase();
  if (VISITOR_ACCESS_LEVELS.has(s)) return s;
  return fallbackBool ? "all" : "view";
}

// Why a visitor (not the owner, not the admin) may not edit a personal world; empty when allowed.
export function personalVisitorDenial(worldMeta, isGuest) {
  const visitorAccess = normalizeVisitorAccess(worldMeta && worldMeta.visitorAccess, Boolean(worldMeta && worldMeta.allowVisitors));
  if (visitorAccess === "all") return "";
  if (visitorAccess === "members" && !isGuest) return "";
  if (visitorAccess === "members") return "이 개인 월드는 연구실 GitHub 멤버만 함께 건축할 수 있습니다.";
  return "이 개인 월드는 현재 구경 모드입니다.";
}


export function getKstDateKey() {
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  return kst.toISOString().slice(0, 10);
}


export function parseCellKey(k) {
  const parts = String(k).split(",").map(Number);
  return parts.length === 3 && parts.every(Number.isFinite) ? parts : null;
}

export function splitSnapshotText(text) {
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

export function parseStrictNum(val) {
  if (typeof val === "number") return val;
  if (typeof val === "string" && val.trim() !== "") return Number(val);
  return NaN;
}

export function normKey(val) {
  return String(val || "").replace(/[\s_-]+/g, "").toLowerCase();
}

// Display names are chosen by the client, so only the verified GitHub login or account key counts.
export function matchesOwner(ownerKey, actorGh, actorOwnerKey) {
  const ok = normKey(ownerKey);
  return Boolean(ok) && (ok === normKey(actorGh) || ok === normKey(actorOwnerKey));
}

export function isSameVerifiedIdentity(att, auth) {
  if (!att || !auth || !auth.authKind || att.authKind !== auth.authKind) return false;
  const field = auth.authKind === "github" ? "verifiedGhLogin" : "verifiedOwnerKey";
  const expected = String(auth[field] || "").toLowerCase();
  return Boolean(expected) && String(att[field] || "").toLowerCase() === expected;
}

export function isAdminIdentity(_name, ghLogin, env) {
  const adminSet = parseAdminLogins(env && env.ADMIN_LOGINS);
  return Boolean(ghLogin) && adminSet.has(String(ghLogin).trim().toLowerCase());
}

export function hashColorIndex(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % PLAYER_COLORS.length;
}

export function buildCorsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : "https://dilab-pnu.github.io";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-YHIH-Ticket",
    "Vary": "Origin"
  };
}

export function decodeBase64Utf8(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(bytes);
}


export function getGoogleClientId(env) {
  return String((env && env.GOOGLE_CLIENT_ID) || DEFAULT_GOOGLE_CLIENT_ID).trim();
}

export async function hashIpAddr(ip) {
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

export async function hashGuestOwnerKey(email) {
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

export function generateSessionToken(prefix) {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
  return `${prefix}${hex}`;
}

export function isValidEmail(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (s.length < 5 || s.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}

export function maskEmail(email) {
  const parts = String(email || "").split("@");
  if (parts.length !== 2) return "";
  const local = parts[0];
  const shown = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${shown}***@${parts[1]}`;
}

export function detectDeviceLabel(ua) {
  const s = String(ua || "");
  if (/iPhone|iPad|iPod/i.test(s)) return "Mobile (iOS)";
  if (/Android/i.test(s)) return "Mobile (Android)";
  if (/Windows/i.test(s)) return "PC (Windows)";
  if (/Macintosh|Mac OS/i.test(s)) return "PC (Mac)";
  if (/Linux/i.test(s)) return "PC (Linux)";
  return "Other";
}

export function sanitizeVisitorText(raw, maxLen) {
  return String(raw || "")
    .replace(/[\r\n\t\x00-\x1f\x7f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

const ghAuthCache = new Map();

export async function hashTokenKey(token) {
  const bytes = new TextEncoder().encode(String(token || ""));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyGithubBearer(request, env) {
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

export function canEditBooth(boothId, ghUser, customOwners, linkedMemberName, rosterOpt) {
  return canEditBoothWithRoster(
    boothId,
    ghUser,
    Array.isArray(rosterOpt) ? rosterOpt : SEED_LAB_ROSTER,
    customOwners,
    linkedMemberName
  );
}

export function jsonResponse(request, status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...buildCorsHeaders(request)
    }
  });
}

export function publicPlayer(p) {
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

export function clearGhAuthCache() {
  ghAuthCache.clear();
}

export function stripInternalHeaders(headers) {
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
