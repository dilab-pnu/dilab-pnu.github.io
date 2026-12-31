// DI Lab @ PNU — Cloudflare Worker: GitHub OAuth Relay + Playground Likes + Shared D1 Calendar & Board
// Configured via workers/dilab-oauth/wrangler.toml
// Bindings required:
//   - Secret Text: GITHUB_CLIENT_ID
//   - Secret Text: GITHUB_CLIENT_SECRET
//   - Secret Text: VAPID_PUBLIC_KEY
//   - Secret Text: VAPID_PRIVATE_JWK
//   - KV Namespace: LIKES_KV
//   - D1 Database: CALENDAR_DB (dilab-calendar-db)

import { resolveRole, constantTimeEqual } from "../../shared/auth.js";

const ORG_NAME = "dilab-pnu";
const REPO_SLUG = "dilab-pnu/dilab-pnu.github.io";
const EDITORS_TEAM = "website-editors";
const ALLOWED_CATEGORIES = new Set(["meeting", "conference", "class", "deadline", "general"]);
const ALLOWED_BOARD_CATEGORIES = new Set(["suggestion", "equipment", "environment", "seminar", "free"]);
const ALLOWED_BOARD_STATUSES = new Set(["open", "reviewing", "resolved"]);
const ALLOWED_LIKE_IDS = new Set(["superliminal", "proctor_race", "your_home_is_here"]);
const ALLOWED_NEXT = new Set(["admin", "calendar", "board"]);
const LIKE_BURST_WINDOW_MS = 60 * 1000;
const LIKE_BURST_MAX = 20;
const likeBurstMap = new Map();
const likesSchemaPromises = new WeakMap();

function sameLogin(a, b) {
  const sa = String(a || "").trim().toLowerCase();
  const sb = String(b || "").trim().toLowerCase();
  return Boolean(sa) && sa === sb;
}

function ensureLikesSchema(db) {
  if (!db) return Promise.resolve();
  let p = likesSchemaPromises.get(db);
  if (!p) {
    p = db
      .prepare("CREATE TABLE IF NOT EXISTS playground_likes (id TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0)")
      .run()
      .catch((err) => {
        likesSchemaPromises.delete(db);
        throw err;
      });
    likesSchemaPromises.set(db, p);
  }
  return p;
}
const SESSION_TOKEN_PREFIX = "dls_";
const SESSION_TTL_DAYS = 180;
const SESSION_MAX_LIFETIME_DAYS = 180;
const SESSION_ROLLING_REFRESH_MS = 24 * 60 * 60 * 1000;
const SESSION_ROLE_RECHECK_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_MAX_PER_USER = 20;
const ALLOWED_ORIGINS = [
  "https://dilab-pnu.github.io",
  "https://dilab.pusan.ac.kr",
  "http://localhost:8090",
  "http://127.0.0.1:8090"
];

function buildCorsHeaders(request) {
  const reqOrigin = request.headers.get("Origin") || "";
  const corsOrigin = ALLOWED_ORIGINS.includes(reqOrigin) ? reqOrigin : "https://dilab-pnu.github.io";
  return {
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin"
  };
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const coreTablesSchemaPromises = new WeakMap();
async function ensureCoreTablesSchema(db) {
  if (!db) return;
  let p = coreTablesSchemaPromises.get(db);
  if (!p) {
    p = (async () => {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS calendar_events (
            id TEXT PRIMARY KEY,
            date TEXT NOT NULL,
            end_date TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'general',
            time TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL,
            location TEXT NOT NULL DEFAULT '',
            author TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            presenters TEXT NOT NULL DEFAULT '',
            updated_by TEXT NOT NULL DEFAULT ''
          )`
        )
        .run();
      await db
        .prepare("CREATE INDEX IF NOT EXISTS idx_cal_date ON calendar_events(date)")
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS board_posts (
            id TEXT PRIMARY KEY,
            category TEXT NOT NULL DEFAULT 'suggestion',
            status TEXT NOT NULL DEFAULT 'open',
            pinned INTEGER NOT NULL DEFAULT 0,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            author_login TEXT NOT NULL,
            author_name TEXT NOT NULL,
            author_avatar TEXT NOT NULL DEFAULT '',
            upvotes_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        )
        .run();
      await db
        .prepare("CREATE INDEX IF NOT EXISTS idx_board_posts_created ON board_posts(pinned DESC, created_at DESC)")
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS board_comments (
            id TEXT PRIMARY KEY,
            post_id TEXT NOT NULL,
            body TEXT NOT NULL,
            author_login TEXT NOT NULL,
            author_name TEXT NOT NULL,
            author_avatar TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        )
        .run();
      await db
        .prepare("CREATE INDEX IF NOT EXISTS idx_board_comments_post ON board_comments(post_id, created_at ASC)")
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS race_results (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            duration_sec REAL NOT NULL DEFAULT 30.0,
            rankings_json TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        )
        .run();
      await db
        .prepare("CREATE INDEX IF NOT EXISTS idx_race_results_created ON race_results(created_at DESC)")
        .run();
    })().catch((err) => {
      coreTablesSchemaPromises.delete(db);
      throw err;
    });
    coreTablesSchemaPromises.set(db, p);
  }
  return p;
}

const sessionSchemaPromises = new WeakMap();
async function ensureSessionsSchema(db) {
  if (!db) return;
  let p = sessionSchemaPromises.get(db);
  if (!p) {
    p = (async () => {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS lab_sessions (
            token_hash TEXT PRIMARY KEY,
            user_login TEXT NOT NULL,
            user_name TEXT NOT NULL DEFAULT '',
            avatar_url TEXT NOT NULL DEFAULT '',
            is_maintainer INTEGER NOT NULL DEFAULT 0,
            is_owner INTEGER NOT NULL DEFAULT 0,
            role_checked_at TEXT NOT NULL DEFAULT (datetime('now')),
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
            expires_at TEXT NOT NULL
          )`
        )
        .run();
      for (const alterSql of [
        "ALTER TABLE lab_sessions ADD COLUMN is_owner INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE lab_sessions ADD COLUMN role_checked_at TEXT NOT NULL DEFAULT ''"
      ]) {
        try {
          await db.prepare(alterSql).run();
        } catch (err) {
          const msg = String(err && err.message ? err.message : err);
          if (!/duplicate column/i.test(msg)) throw err;
        }
      }
      await db
        .prepare("CREATE INDEX IF NOT EXISTS idx_lab_sessions_login ON lab_sessions (user_login)")
        .run();
      await db
        .prepare("CREATE INDEX IF NOT EXISTS idx_lab_sessions_expires ON lab_sessions (expires_at)")
        .run();
    })().catch((err) => {
      sessionSchemaPromises.delete(db);
      throw err;
    });
    sessionSchemaPromises.set(db, p);
  }
  return p;
}

async function issueLabSession(db, member) {
  if (!db || !member || !member.login) return "";
  await ensureSessionsSchema(db);
  const sessionToken = `${SESSION_TOKEN_PREFIX}${generateHexNonce(32)}`;
  const tokenHash = await sha256Hex(sessionToken);
  const ttlModifier = `+${SESSION_TTL_DAYS} days`;
  await db
    .prepare(
      "INSERT INTO lab_sessions (token_hash, user_login, user_name, avatar_url, is_maintainer, is_owner, role_checked_at, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'), datetime('now'), datetime('now', ?))"
    )
    .bind(
      tokenHash,
      String(member.login),
      String(member.name || member.login),
      String(member.avatarUrl || ""),
      member.isMaintainer ? 1 : 0,
      member.isOwner ? 1 : 0,
      ttlModifier
    )
    .run();
  try {
    await db.prepare("DELETE FROM lab_sessions WHERE expires_at <= datetime('now')").run();
    await db
      .prepare(
        "DELETE FROM lab_sessions WHERE user_login = ? AND token_hash NOT IN (SELECT token_hash FROM lab_sessions WHERE user_login = ? ORDER BY last_seen_at DESC LIMIT ?)"
      )
      .bind(String(member.login), String(member.login), SESSION_MAX_PER_USER)
      .run();
  } catch (err) {
    console.warn("[lab_sessions] prune failed:", err && err.message ? err.message : String(err));
  }
  return sessionToken;
}

async function verifyGitHubToken(token, env, opts) {
  const bypassCache = Boolean(opts && opts.bypassCache);
  const org = String((env && env.GITHUB_ORG) || ORG_NAME).trim() || ORG_NAME;
  const repo = String((env && env.GITHUB_REPO) || REPO_SLUG).trim() || REPO_SLUG;
  const editorsTeam = String((env && env.EDITORS_TEAM) || EDITORS_TEAM).trim() || EDITORS_TEAM;
  const adminLogins = String((env && env.ADMIN_LOGINS) || "");
  const tokenHash = await sha256Hex(`${token}|${org}|${repo}|${editorsTeam}|${adminLogins}`);
  const cacheKey = `lab_auth_v3:${tokenHash}`;
  if (!bypassCache && env.LIKES_KV) {
    try {
      const cached = await env.LIKES_KV.get(cacheKey, "json");
      if (cached && cached.login) {
        return {
          ok: true,
          member: {
            login: cached.login,
            name: cached.name || cached.login,
            avatarUrl: cached.avatarUrl || "",
            isMaintainer: Boolean(cached.isMaintainer),
            isOwner: Boolean(cached.isOwner)
          },
          authType: "github"
        };
      }
    } catch (_) {}
  }

  const role = await resolveRole(token, {
    org,
    repo,
    editorsTeam,
    adminLogins,
    userAgent: "dilab-oauth-worker"
  });
  if (!role.ok) {
    return {
      ok: false,
      status: role.status,
      error: role.error,
      transient: Boolean(role.transient)
    };
  }

  const member = {
    login: role.login,
    name: role.name,
    avatarUrl: role.avatarUrl,
    isMaintainer: Boolean(role.isMaintainer),
    isOwner: Boolean(role.isOwner)
  };
  if (env.LIKES_KV) {
    try {
      await env.LIKES_KV.put(cacheKey, JSON.stringify(member), { expirationTtl: 600 });
    } catch (_) {}
  }
  return { ok: true, member, authType: "github" };
}

async function verifyLabMember(request, env, opts) {
  const auth = request.headers.get("Authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  const token = m ? m[1].trim() : "";
  if (!token) {
    return { ok: false, status: 401, error: "Missing Authorization token" };
  }

  if (token.startsWith(SESSION_TOKEN_PREFIX)) {
    if (!env.CALENDAR_DB) {
      return { ok: false, status: 503, error: "Session storage temporarily unavailable", transient: true };
    }
    try {
      await ensureSessionsSchema(env.CALENDAR_DB);
      const tokenHash = await sha256Hex(token);
      const row = await env.CALENDAR_DB
        .prepare(
          "SELECT user_login, user_name, avatar_url, is_maintainer, is_owner, role_checked_at, created_at, last_seen_at, expires_at FROM lab_sessions WHERE token_hash = ? AND expires_at > datetime('now')"
        )
        .bind(tokenHash)
        .first();
      if (!row || !row.user_login) {
        return { ok: false, status: 401, error: "Session expired or revoked" };
      }
      const lastSeenMs = Date.parse(String(row.last_seen_at || "").replace(" ", "T") + "Z");
      if (!Number.isFinite(lastSeenMs) || Date.now() - lastSeenMs > SESSION_ROLLING_REFRESH_MS) {
        try {
          await env.CALENDAR_DB
            .prepare(
              "UPDATE lab_sessions SET last_seen_at = datetime('now'), expires_at = min(datetime(created_at, ?), datetime('now', ?)) WHERE token_hash = ?"
            )
            .bind(`+${SESSION_MAX_LIFETIME_DAYS} days`, `+${SESSION_TTL_DAYS} days`, tokenHash)
            .run();
        } catch (_) {}
      }
      const hasRoleCheckedAt = Boolean(String(row.role_checked_at || "").trim());
      const checkedRaw = String(row.role_checked_at || row.created_at || "").trim();
      const checkedMs = Date.parse(checkedRaw.replace(" ", "T") + "Z");
      const roleFresh = Number.isFinite(checkedMs) && Date.now() - checkedMs <= SESSION_ROLE_RECHECK_MS;
      const roleStale = !roleFresh || !hasRoleCheckedAt;
      const isOwner = Boolean(row.is_owner) && roleFresh;
      const isMaintainer = (Boolean(row.is_maintainer) || isOwner) && roleFresh;
      return {
        ok: true,
        authType: "session",
        member: {
          login: row.user_login,
          name: row.user_name || row.user_login,
          avatarUrl: row.avatar_url || "",
          isMaintainer,
          isOwner,
          roleStale
        }
      };
    } catch (_) {
      return { ok: false, status: 503, error: "Session lookup temporarily unavailable", transient: true };
    }
  }

  return verifyGitHubToken(token, env, opts);
}

function normalizePresentersList(rawVal) {
  let list = [];
  if (Array.isArray(rawVal)) {
    list = rawVal;
  } else if (typeof rawVal === "string") {
    const trimmed = rawVal.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed;
      } catch (_) {
        list = trimmed.split(/[,/\n]+/);
      }
    } else if (trimmed) {
      list = trimmed.split(/[,/\n]+/);
    }
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item == null ? "" : item).trim().slice(0, 40);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 20) break;
  }
  return out;
}

function sanitizeEventInput(raw, fallbackAuthor) {
  if (!raw || typeof raw !== "object") return null;
  const date = String(raw.date || "").trim();
  const endDate = String(raw.endDate || "").trim();
  const title = String(raw.title || "").trim().slice(0, 160);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !title) return null;
  const safeEndDate = /^\d{4}-\d{2}-\d{2}$/.test(endDate) && endDate >= date ? endDate : "";
  const rawCat = String(raw.category || "general").trim();
  const category = ALLOWED_CATEGORIES.has(rawCat) ? rawCat : "general";
  const time = String(raw.time || "").trim().slice(0, 60);
  const location = String(raw.location || "").trim().slice(0, 200);
  const rawId = String(raw.id || "").trim();
  const id = /^[a-zA-Z0-9_-]{3,64}$/.test(rawId)
    ? rawId
    : `cal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const author = String(fallbackAuthor || raw.author || "").trim().slice(0, 60);
  const updatedBy = String(fallbackAuthor || author || "").trim().slice(0, 60);
  const presenters = category === "meeting" ? normalizePresentersList(raw.presenters) : [];
  return { id, date, endDate: safeEndDate, category, time, title, location, author, updatedBy, presenters };
}

async function listCalendarEvents(db) {
  const res = await db
    .prepare(
      "SELECT id, date, end_date AS endDate, category, time, title, location, author, updated_by AS updatedBy, presenters, created_at AS createdAt, updated_at AS updatedAt FROM calendar_events ORDER BY date ASC, time ASC, created_at ASC"
    )
    .all();
  const rows = Array.isArray(res && res.results) ? res.results : [];
  return rows.map((r) => ({
    ...r,
    updatedBy: String(r.updatedBy || ""),
    presenters: normalizePresentersList(r.presenters)
  }));
}

function upsertStatement(db, ev) {
  const presentersJson = ev.presenters && ev.presenters.length > 0 ? JSON.stringify(ev.presenters) : "";
  return db
    .prepare(
      `INSERT INTO calendar_events (id, date, end_date, category, time, title, location, author, updated_by, presenters, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         date = excluded.date,
         end_date = excluded.end_date,
         category = excluded.category,
         time = excluded.time,
         title = excluded.title,
         location = excluded.location,
         updated_by = excluded.updated_by,
         presenters = excluded.presenters,
         updated_at = datetime('now')`
    )
    .bind(ev.id, ev.date, ev.endDate, ev.category, ev.time, ev.title, ev.location, ev.author, ev.updatedBy || "", presentersJson);
}

function sanitizeBoardBody(raw) {
  const str = String(raw || "").trim();
  const imgRe = /\[IMG:(data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+)\]/g;
  let keptImg = "";
  const textOnly = str
    .replace(imgRe, (_, dataUrl) => {
      if (!keptImg && dataUrl.length <= 65000) {
        keptImg = dataUrl;
      }
      return "";
    })
    .trim()
    .slice(0, 4000);
  if (keptImg) {
    return textOnly ? `${textOnly}\n[IMG:${keptImg}]` : `[IMG:${keptImg}]`;
  }
  return textOnly;
}

function generateHexNonce(byteLen) {
  const bytes = new Uint8Array(byteLen || 16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function parseCookieValue(cookieHeader, name) {
  const parts = String(cookieHeader || "").split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) return part.slice(eq + 1).trim();
  }
  return "";
}

function serializeForInlineScript(val) {
  return JSON.stringify(val)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function parseUpvotesJson(raw) {
  try {
    const arr = JSON.parse(raw || "[]");
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string" && x.trim()) : [];
  } catch (_) {
    return [];
  }
}

let notificationsSchemaReady = false;
async function ensureNotificationsSchema(db) {
  if (notificationsSchemaReady) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS board_notifications (
        id TEXT PRIMARY KEY,
        recipient_login TEXT NOT NULL,
        post_id TEXT NOT NULL,
        post_title TEXT NOT NULL,
        actor_login TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'resolved',
        message TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
  await db
    .prepare(
      "CREATE INDEX IF NOT EXISTS idx_board_notif_recipient ON board_notifications (recipient_login, is_read, created_at DESC)"
    )
    .run();
  notificationsSchemaReady = true;
}

async function listUnreadBoardNotifications(db, viewerLogin) {
  const login = String(viewerLogin || "").trim();
  if (!login) return [];
  try {
    await ensureNotificationsSchema(db);
    const res = await db
      .prepare(
        `SELECT id, post_id, post_title, actor_login, actor_name, kind, message, is_read, created_at
         FROM board_notifications
         WHERE LOWER(recipient_login) = LOWER(?) AND is_read = 0
         ORDER BY created_at DESC
         LIMIT 20`
      )
      .bind(login)
      .all();
    const rows = Array.isArray(res && res.results) ? res.results : [];
    return rows.map((r) => ({
      id: r.id,
      postId: r.post_id,
      postTitle: r.post_title,
      actorLogin: r.actor_login,
      actorName: r.actor_name,
      kind: r.kind || "resolved",
      message: r.message,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at
    }));
  } catch (_) {
    return [];
  }
}

async function listBoardPosts(db, viewerLogin) {
  const postsRes = await db
    .prepare(
      "SELECT id, category, status, pinned, title, body, author_login, author_name, author_avatar, upvotes_json, created_at, updated_at FROM board_posts ORDER BY pinned DESC, created_at DESC LIMIT 200"
    )
    .all();
  const postRows = Array.isArray(postsRes && postsRes.results) ? postsRes.results : [];
  const commentsByPost = {};
  if (postRows.length > 0) {
    const ids = postRows.map((p) => p.id).filter(Boolean);
    for (let i = 0; i < ids.length; i += 80) {
      const slice = ids.slice(i, i + 80);
      const placeholders = slice.map(() => "?").join(",");
      const commentsRes = await db
        .prepare(
          `SELECT id, post_id, body, author_login, author_name, author_avatar, created_at, updated_at FROM board_comments WHERE post_id IN (${placeholders}) ORDER BY created_at ASC`
        )
        .bind(...slice)
        .all();
      const commentRows = Array.isArray(commentsRes && commentsRes.results) ? commentsRes.results : [];
      for (const c of commentRows) {
        if (!commentsByPost[c.post_id]) commentsByPost[c.post_id] = [];
        commentsByPost[c.post_id].push({
          id: c.id,
          postId: c.post_id,
          body: c.body,
          authorLogin: c.author_login,
          authorName: c.author_name,
          authorAvatar: c.author_avatar || "",
          createdAt: c.created_at,
          updatedAt: c.updated_at
        });
      }
    }
  }

  return postRows.map((p) => {
    const upvotes = parseUpvotesJson(p.upvotes_json);
    return {
      id: p.id,
      category: ALLOWED_BOARD_CATEGORIES.has(p.category) ? p.category : "suggestion",
      status: ALLOWED_BOARD_STATUSES.has(p.status) ? p.status : "open",
      pinned: Boolean(p.pinned),
      title: p.title,
      body: p.body,
      authorLogin: p.author_login,
      authorName: p.author_name,
      authorAvatar: p.author_avatar || "",
      upvotes,
      upvoteCount: upvotes.length,
      upvotedByMe: upvotes.some((u) => sameLogin(u, viewerLogin)),
      comments: commentsByPost[p.id] || [],
      createdAt: p.created_at,
      updatedAt: p.updated_at
    };
  });
}

const PUSH_CATEGORY_LABELS = {
  meeting: "랩미팅",
  conference: "학회·세미나",
  deadline: "시험",
  class: "수업",
  general: "기타"
};

const VAPID_SUBJECT = "mailto:j.kang@pusan.ac.kr";
const ALLOWED_PUSH_HOST_RE =
  /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.samsungosp\.com)$/i;

export function isAllowedPushEndpoint(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s || s.length > 1024) return false;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:") return false;
    return ALLOWED_PUSH_HOST_RE.test(u.hostname);
  } catch (_) {
    return false;
  }
}

function bytesToB64u(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64uToBytes(str) {
  const clean = String(str || "").trim().replace(/-/g, "+").replace(/_/g, "/");
  if (!clean) return new Uint8Array(0);
  const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
  const bin = atob(clean + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

async function hmacSha256(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, dataBytes));
}

export async function encryptWebPushPayload(payloadObj, p256dhB64u, authB64u) {
  const uaPubBytes = b64uToBytes(p256dhB64u);
  const authBytes = b64uToBytes(authB64u);
  if (uaPubBytes.length !== 65 || uaPubBytes[0] !== 4) {
    throw new Error("Invalid p256dh public key");
  }
  if (authBytes.length !== 16) {
    throw new Error("Invalid auth secret");
  }

  const uaPubKey = await crypto.subtle.importKey(
    "raw",
    uaPubBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const asKeyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const asPubBytes = new Uint8Array(await crypto.subtle.exportKey("raw", asKeyPair.publicKey));
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: uaPubKey }, asKeyPair.privateKey, 256)
  );

  const te = new TextEncoder();
  const prkKey = await hmacSha256(authBytes, ecdhSecret);
  const keyInfo = concatBytes(te.encode("WebPush: info\0"), uaPubBytes, asPubBytes, new Uint8Array([1]));
  const ikm = await hmacSha256(prkKey, keyInfo);

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const prk = await hmacSha256(salt, ikm);
  const cekFull = await hmacSha256(prk, concatBytes(te.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])));
  const nonceFull = await hmacSha256(prk, concatBytes(te.encode("Content-Encoding: nonce\0"), new Uint8Array([1])));
  const cek = cekFull.slice(0, 16);
  const nonce = nonceFull.slice(0, 12);

  const payloadBytes = te.encode(typeof payloadObj === "string" ? payloadObj : JSON.stringify(payloadObj));
  const padded = concatBytes(payloadBytes, new Uint8Array([2]));

  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, padded)
  );

  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);
  const header = concatBytes(salt, rsBytes, new Uint8Array([asPubBytes.length]), asPubBytes);
  return concatBytes(header, ciphertext);
}

async function buildVapidAuthHeader(endpoint, env) {
  const pubKey = String(env.VAPID_PUBLIC_KEY || "").trim();
  const privJwkRaw = String(env.VAPID_PRIVATE_JWK || "").trim();
  if (!pubKey || !privJwkRaw) {
    throw new Error("VAPID secrets not configured");
  }
  const aud = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const te = new TextEncoder();
  const headerB64 = bytesToB64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claimsB64 = bytesToB64u(te.encode(JSON.stringify({ aud, exp, sub: VAPID_SUBJECT })));
  const signingInput = `${headerB64}.${claimsB64}`;

  const privJwk = JSON.parse(privJwkRaw);
  const signingKey = await crypto.subtle.importKey(
    "jwk",
    privJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const sigBytes = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signingKey, te.encode(signingInput))
  );
  const jwt = `${signingInput}.${bytesToB64u(sigBytes)}`;
  return `vapid t=${jwt}, k=${pubKey}`;
}

async function sendWebPushMessage(sub, payloadObj, env) {
  const bodyBytes = await encryptWebPushPayload(payloadObj, sub.p256dh, sub.auth);
  const authHeader = await buildVapidAuthHeader(sub.endpoint, env);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      TTL: "86400",
      Urgency: "normal"
    },
    body: bodyBytes
  });
  return {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    gone: res.status === 404 || res.status === 410
  };
}

let pushSchemaPromise = null;
async function ensurePushSchema(db) {
  if (!pushSchemaPromise) {
    pushSchemaPromise = (async () => {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS push_subscriptions (
            endpoint TEXT PRIMARY KEY,
            p256dh TEXT NOT NULL,
            auth TEXT NOT NULL,
            user_login TEXT NOT NULL,
            user_name TEXT NOT NULL DEFAULT '',
            notify_eve INTEGER NOT NULL DEFAULT 1,
            notify_morning INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        )
        .run();
      await db
        .prepare("CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions (user_login)")
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS push_dispatch_log (
            slot_key TEXT PRIMARY KEY,
            sent_count INTEGER NOT NULL DEFAULT 0,
            dispatched_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        )
        .run();
    })().catch((err) => {
      pushSchemaPromise = null;
      throw err;
    });
  }
  return pushSchemaPromise;
}

function formatKstIsoDate(msUtc) {
  const kst = new Date(msUtc + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kst.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildCalendarDigestPayload(events, targetDateIso, slot) {
  if (!Array.isArray(events) || events.length === 0) return null;
  const isEve = slot === "eve";
  const prefix = isEve ? "내일" : "오늘";
  const title = `DI Lab ${prefix} 일정 (${events.length}건)`;
  const lines = events.slice(0, 3).map((ev) => {
    const catLabel = PUSH_CATEGORY_LABELS[ev.category] || "일정";
    const timePart = ev.time ? ` ${String(ev.time).slice(0, 24)}` : "";
    const shortTitle = String(ev.title || "일정").slice(0, 60);
    const pres = ev.category === "meeting" ? normalizePresentersList(ev.presenters) : [];
    const presList = pres.slice(0, 4).join(", ") + (pres.length > 4 ? ` 외 ${pres.length - 4}명` : "");
    const presPart = pres.length > 0 ? ` · 발표: ${presList}` : "";
    return `• [${catLabel}${timePart}] ${shortTitle}${presPart}`;
  });
  if (events.length > 3) {
    lines.push(`외 ${events.length - 3}건 더 보기`);
  }
  // Keep UTF-8 JSON well below RFC 8291 single-record / Apple-FCM 4 KB limit
  const body = lines.join("\n").slice(0, 600);
  return {
    title,
    body,
    url: "https://dilab-pnu.github.io/#calendar",
    tag: `dilab-cal-${targetDateIso}-${slot}`
  };
}

async function dispatchScheduledCalendarDigest(env, cronExpr) {
  if (!env.CALENDAR_DB || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_JWK) {
    return { skipped: true, reason: "missing_bindings" };
  }
  await ensurePushSchema(env.CALENDAR_DB);
  await ensureCoreTablesSchema(env.CALENDAR_DB);

  const nowMs = Date.now();
  const kstHour = new Date(nowMs + 9 * 60 * 60 * 1000).getUTCHours();
  const slot = cronExpr === "0 12 * * *" ? "eve" : cronExpr === "30 23 * * *" ? "morning" : kstHour >= 15 ? "eve" : "morning";
  const targetDateIso = slot === "eve" ? formatKstIsoDate(nowMs + 24 * 60 * 60 * 1000) : formatKstIsoDate(nowMs);
  const slotKey = `${targetDateIso}:${slot}`;

  const evRes = await env.CALENDAR_DB.prepare(
    `SELECT id, date, COALESCE(end_date, '') AS endDate, category, time, title, location, presenters
     FROM calendar_events
     WHERE date <= ? AND ((COALESCE(end_date, '') = '' AND date = ?) OR COALESCE(end_date, '') >= ?)
     ORDER BY time ASC, created_at ASC`
  )
    .bind(targetDateIso, targetDateIso, targetDateIso)
    .all();
  const events = Array.isArray(evRes && evRes.results) ? evRes.results : [];
  const payload = buildCalendarDigestPayload(events, targetDateIso, slot);
  if (!payload) {
    return { ok: true, slotKey, eventCount: 0, sent: 0 };
  }

  // Deduplicate cron firing for the same KST date + slot
  const lockRes = await env.CALENDAR_DB.prepare(
    "INSERT OR IGNORE INTO push_dispatch_log (slot_key, sent_count) VALUES (?, 0)"
  )
    .bind(slotKey)
    .run();
  if (lockRes && lockRes.meta && lockRes.meta.changes === 0) {
    return { ok: true, slotKey, duplicate: true, sent: 0 };
  }

  const col = slot === "eve" ? "notify_eve" : "notify_morning";
  const subRes = await env.CALENDAR_DB.prepare(
    `SELECT endpoint, p256dh, auth, user_login AS userLogin FROM push_subscriptions WHERE ${col} = 1`
  ).all();
  const subs = Array.isArray(subRes && subRes.results) ? subRes.results : [];

  let sent = 0;
  let pruned = 0;
  try {
    const results = await Promise.allSettled(subs.map((sub) => sendWebPushMessage(sub, payload, env)));
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      if (r.status === "fulfilled" && r.value.ok) {
        sent += 1;
      } else if (r.status === "fulfilled" && r.value.gone) {
        pruned += 1;
        try {
          await env.CALENDAR_DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?")
            .bind(subs[i].endpoint)
            .run();
        } catch (_) {}
      }
    }
    if (subs.length > 0 && sent === 0) {
      // Release lock so a transient full failure does not permanently suppress this slot
      await env.CALENDAR_DB.prepare("DELETE FROM push_dispatch_log WHERE slot_key = ?").bind(slotKey).run();
    } else {
      await env.CALENDAR_DB.prepare("UPDATE push_dispatch_log SET sent_count = ? WHERE slot_key = ?")
        .bind(sent, slotKey)
        .run();
    }
  } catch (err) {
    try {
      await env.CALENDAR_DB.prepare("DELETE FROM push_dispatch_log WHERE slot_key = ?").bind(slotKey).run();
    } catch (_) {}
    throw err;
  }
  return { ok: true, slotKey, eventCount: events.length, subscribers: subs.length, sent, pruned };
}

let siteVisitsSchemaPromise = null;
async function ensureSiteVisitsSchema(db) {
  if (!siteVisitsSchemaPromise) {
    siteVisitsSchemaPromise = (async () => {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS site_visits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            org TEXT NOT NULL DEFAULT '',
            asn INTEGER NOT NULL DEFAULT 0,
            country TEXT NOT NULL DEFAULT '',
            city TEXT NOT NULL DEFAULT '',
            route TEXT NOT NULL DEFAULT '',
            ref_tag TEXT NOT NULL DEFAULT '',
            referrer TEXT NOT NULL DEFAULT '',
            visited_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        )
        .run();
      await db
        .prepare("CREATE INDEX IF NOT EXISTS idx_site_visits_at ON site_visits (visited_at DESC)")
        .run();
    })().catch((err) => {
      siteVisitsSchemaPromise = null;
      throw err;
    });
  }
  return siteVisitsSchemaPromise;
}

const SELF_REFERRER_HOSTS = new Set([
  "dilab-pnu.github.io",
  "dilab.pusan.ac.kr",
  "localhost",
  "127.0.0.1"
]);

const VISIT_DEDUP_MS = 10 * 60 * 1000;
const VISIT_BURST_WINDOW_MS = 60 * 1000;
const VISIT_BURST_MAX = 12;
const visitDedupMap = new Map();
const visitBurstMap = new Map();

function normalizeClientIp(rawIp) {
  const s = String(rawIp || "unknown").trim().toLowerCase();
  // Unwrap IPv4-mapped IPv6 addresses so unrelated clients do not collapse into 0000:0000:0000:0000.
  const clean = s.split("%")[0];
  const mappedShort = clean.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mappedShort) return mappedShort[1];
  const mappedFull = clean.match(/^(?:0{1,4}:){5}ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mappedFull) return mappedFull[1];
  // Expand compressed IPv6 (::) before taking the /64 prefix so host bits cannot leak into the bucket.
  if (clean.includes(":")) {
    let groups;
    if (clean.includes("::")) {
      const halves = clean.split("::");
      const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
      const right = halves[1] ? halves[1].split(":").filter(Boolean) : [];
      const missing = Math.max(0, 8 - left.length - right.length);
      groups = left.concat(new Array(missing).fill("0"), right);
    } else {
      groups = clean.split(":");
    }
    return groups.slice(0, 4).map((g) => (g || "0").padStart(4, "0")).join(":");
  }
  return clean;
}

function hashShort(rawStr) {
  const s = String(rawStr || "").trim();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function checkVisitThrottle(ipHash, uaHash, route, refTag, nowMs) {
  if (visitDedupMap.size > 4000) {
    for (const [k, exp] of visitDedupMap) {
      if (exp <= nowMs) visitDedupMap.delete(k);
    }
    if (visitDedupMap.size > 4000) visitDedupMap.clear();
  }
  if (visitBurstMap.size > 4000) {
    for (const [k, rec] of visitBurstMap) {
      if (rec.resetAt <= nowMs) visitBurstMap.delete(k);
    }
    if (visitBurstMap.size > 4000) visitBurstMap.clear();
  }

  const burst = visitBurstMap.get(ipHash);
  if (!burst || burst.resetAt <= nowMs) {
    visitBurstMap.set(ipHash, { count: 1, resetAt: nowMs + VISIT_BURST_WINDOW_MS });
  } else {
    burst.count += 1;
    if (burst.count > VISIT_BURST_MAX) {
      return { blocked: true, reason: "burst" };
    }
  }

  const dedupKey = `${ipHash}|${uaHash}|${route}|${refTag}`;
  const prevExp = visitDedupMap.get(dedupKey) || 0;
  if (prevExp > nowMs) {
    return { blocked: true, reason: "dedup" };
  }
  return { blocked: false, dedupKey };
}

function sanitizeReferrerHost(rawRef, selfHost) {
  const s = String(rawRef || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    const host = String(u.hostname || "").toLowerCase().slice(0, 120);
    const selfLower = String(selfHost || "").toLowerCase();
    if (!host || SELF_REFERRER_HOSTS.has(host) || (selfLower && host === selfLower)) return "";
    return host;
  } catch (_) {
    return "";
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = buildCorsHeaders(request);

    if (url.pathname.startsWith("/session/")) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      if (url.pathname === "/session/exchange" && request.method === "POST") {
        if (!env.CALENDAR_DB) {
          return Response.json(
            { error: "Session database not configured" },
            { status: 503, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }
        const authCheck = await verifyLabMember(request, env, { bypassCache: true });
        if (!authCheck.ok) {
          return Response.json(
            { error: authCheck.error },
            { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }
        if (authCheck.authType === "session") {
          return Response.json(
            { ok: true, alreadySession: true, member: authCheck.member, expiresInDays: SESSION_TTL_DAYS },
            { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }
        try {
          const sessionToken = await issueLabSession(env.CALENDAR_DB, authCheck.member);
          return Response.json(
            { ok: true, sessionToken, member: authCheck.member, expiresInDays: SESSION_TTL_DAYS },
            { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        } catch (_) {
          return Response.json(
            { error: "Session issuance temporarily unavailable" },
            { status: 503, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }
      }
      if (url.pathname === "/session/logout" && request.method === "POST") {
        let body = {};
        try {
          const txt = await request.text();
          if (txt) body = JSON.parse(txt);
        } catch (_) {}
        const revokeAll = Boolean(body && body.all);
        const targetLogin = String((body && body.login) || "").trim();
        const auth = request.headers.get("Authorization") || "";
        const m = auth.match(/^Bearer\s+(.+)$/i);
        const token = m ? m[1].trim() : "";

        if (env.CALENDAR_DB && (revokeAll || targetLogin)) {
          const authCheck = await verifyLabMember(request, env, { bypassCache: true });
          if (!authCheck.ok) {
            return Response.json(
              { error: authCheck.error },
              { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
            );
          }
          if (targetLogin && targetLogin.toLowerCase() !== authCheck.member.login.toLowerCase() && !authCheck.member.isOwner) {
            return Response.json(
              { error: "Owner permission required to revoke another member's sessions" },
              { status: 403, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
            );
          }
          const loginToRevoke = targetLogin || authCheck.member.login;
          try {
            await ensureSessionsSchema(env.CALENDAR_DB);
            await env.CALENDAR_DB.prepare("DELETE FROM lab_sessions WHERE lower(user_login) = lower(?)").bind(loginToRevoke).run();
          } catch (_) {
            return Response.json(
              { error: "Session revocation temporarily unavailable" },
              { status: 503, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
            );
          }
          return Response.json({ ok: true, revokedAll: true }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
        }

        if (token && token.startsWith(SESSION_TOKEN_PREFIX) && env.CALENDAR_DB) {
          try {
            await ensureSessionsSchema(env.CALENDAR_DB);
            const tokenHash = await sha256Hex(token);
            await env.CALENDAR_DB.prepare("DELETE FROM lab_sessions WHERE token_hash = ?").bind(tokenHash).run();
          } catch (_) {}
        }
        return Response.json({ ok: true }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
      }
      return new Response("Not Found", { status: 404, headers: corsHeaders });
    }

    if (url.pathname.startsWith("/push/")) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      if (url.pathname === "/push/vapid-key" && request.method === "GET") {
        const pub = String(env.VAPID_PUBLIC_KEY || "").trim();
        if (!pub) {
          return Response.json(
            { error: "Web Push VAPID key not configured" },
            { status: 503, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }
        return Response.json(
          { ok: true, publicKey: pub },
          { headers: { ...corsHeaders, "Cache-Control": "public, max-age=3600" } }
        );
      }

      if (!env.CALENDAR_DB) {
        return Response.json({ error: "CALENDAR_DB not bound" }, { status: 500, headers: corsHeaders });
      }
      const authCheck = await verifyLabMember(request, env);
      if (!authCheck.ok) {
        return Response.json(
          { error: authCheck.error },
          { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }
      const member = authCheck.member;
      await ensurePushSchema(env.CALENDAR_DB);
      await ensureCoreTablesSchema(env.CALENDAR_DB);

      if (url.pathname === "/push/status" && request.method === "GET") {
        const res = await env.CALENDAR_DB.prepare(
          "SELECT endpoint, notify_eve AS notifyEve, notify_morning AS notifyMorning, updated_at AS updatedAt FROM push_subscriptions WHERE lower(user_login) = lower(?)"
        )
          .bind(member.login)
          .all();
        const rows = Array.isArray(res && res.results) ? res.results : [];
        return Response.json(
          {
            ok: true,
            count: rows.length,
            subscriptions: rows.map((r) => ({
              endpoint: r.endpoint,
              notifyEve: Boolean(r.notifyEve),
              notifyMorning: Boolean(r.notifyMorning),
              updatedAt: r.updatedAt
            }))
          },
          { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      if (url.pathname === "/push/subscribe" && request.method === "POST") {
        let body = {};
        try {
          body = await request.json();
        } catch (_) {
          return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: corsHeaders });
        }
        const endpoint = String(body.endpoint || "").trim();
        const keys = body.keys && typeof body.keys === "object" ? body.keys : {};
        const p256dh = String(keys.p256dh || "").trim();
        const auth = String(keys.auth || "").trim();
        if (!isAllowedPushEndpoint(endpoint)) {
          return Response.json({ error: "Unsupported or invalid push endpoint" }, { status: 400, headers: corsHeaders });
        }
        let p256Bytes;
        let authBytes;
        try {
          p256Bytes = b64uToBytes(p256dh);
          authBytes = b64uToBytes(auth);
        } catch (_) {
          return Response.json({ error: "Malformed base64 Web Push keys" }, { status: 400, headers: corsHeaders });
        }
        if (p256Bytes.length !== 65 || p256Bytes[0] !== 4 || authBytes.length !== 16) {
          return Response.json({ error: "Invalid Web Push encryption keys" }, { status: 400, headers: corsHeaders });
        }
        try {
          await crypto.subtle.importKey("raw", p256Bytes, { name: "ECDH", namedCurve: "P-256" }, false, []);
        } catch (_) {
          return Response.json({ error: "Invalid P-256 public key point" }, { status: 400, headers: corsHeaders });
        }
        const notifyEve = body.notifyEve === false ? 0 : 1;
        const notifyMorning = body.notifyMorning === false ? 0 : 1;

        await env.CALENDAR_DB.prepare(
          `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_login, user_name, notify_eve, notify_morning, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(endpoint) DO UPDATE SET
             p256dh = excluded.p256dh,
             auth = excluded.auth,
             user_login = excluded.user_login,
             user_name = excluded.user_name,
             notify_eve = excluded.notify_eve,
             notify_morning = excluded.notify_morning,
             updated_at = datetime('now')`
        )
          .bind(endpoint, p256dh, auth, member.login, member.name || member.login, notifyEve, notifyMorning)
          .run();

        return Response.json(
          { ok: true, notifyEve: Boolean(notifyEve), notifyMorning: Boolean(notifyMorning) },
          { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      if (url.pathname === "/push/unsubscribe" && request.method === "POST") {
        let body = {};
        try {
          body = await request.json();
        } catch (_) {}
        const endpoint = String(body.endpoint || "").trim();
        if (!endpoint) {
          return Response.json({ error: "Missing endpoint" }, { status: 400, headers: corsHeaders });
        }
        await env.CALENDAR_DB.prepare(
          "DELETE FROM push_subscriptions WHERE endpoint = ? AND lower(user_login) = lower(?)"
        )
          .bind(endpoint, member.login)
          .run();
        return Response.json({ ok: true }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
      }

      if (url.pathname === "/push/test" && request.method === "POST") {
        if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_JWK) {
          return Response.json({ error: "VAPID secrets not configured" }, { status: 503, headers: corsHeaders });
        }
        const subRes = await env.CALENDAR_DB.prepare(
          "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE lower(user_login) = lower(?)"
        )
          .bind(member.login)
          .all();
        const subs = Array.isArray(subRes && subRes.results) ? subRes.results : [];
        if (subs.length === 0) {
          return Response.json(
            { error: "이 계정에 등록된 알림 기기가 없습니다. 먼저 '일정 알림 켜기'를 눌러주세요." },
            { status: 404, headers: corsHeaders }
          );
        }
        const testPayload = {
          title: "DI Lab 일정 알림 테스트",
          body: `${member.name || member.login}님, 전날 21:00 · 당일 08:30 일정 푸시 알림이 정상 연결되었습니다.`,
          url: "https://dilab-pnu.github.io/#calendar",
          tag: `dilab-test-${Date.now()}`
        };
        let sent = 0;
        let failed = 0;
        let pruned = 0;
        const results = await Promise.allSettled(subs.map((sub) => sendWebPushMessage(sub, testPayload, env)));
        for (let i = 0; i < results.length; i++) {
          const r = results[i];
          if (r.status === "fulfilled" && r.value.ok) {
            sent += 1;
          } else {
            failed += 1;
            if (r.status === "fulfilled" && r.value.gone) {
              pruned += 1;
              try {
                await env.CALENDAR_DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?")
                  .bind(subs[i].endpoint)
                  .run();
              } catch (_) {}
            }
          }
        }
        return Response.json(
          { ok: sent > 0, sent, failed, pruned },
          { status: sent > 0 ? 200 : 502, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      return new Response("Not Found", { status: 404, headers: corsHeaders });
    }

    if (url.pathname === "/visits") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      if (!env.CALENDAR_DB) {
        return Response.json({ error: "CALENDAR_DB not bound" }, { status: 500, headers: corsHeaders });
      }

      if (request.method === "POST") {
        const reqOrigin = request.headers.get("Origin") || "";
        if (!reqOrigin || !ALLOWED_ORIGINS.includes(reqOrigin)) {
          return Response.json({ error: "Origin not allowed" }, { status: 403, headers: corsHeaders });
        }
        const ua = String(request.headers.get("User-Agent") || "");
        if (!ua || /bot|crawl|spider|slurp|headless|curl|wget|python-requests|go-http-client/i.test(ua)) {
          return Response.json({ ok: true, skipped: true }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
        }
        let body = {};
        try {
          body = await request.json();
        } catch (_) {}
        const cf = request.cf || {};
        const org = String(cf.asOrganization || "").trim().slice(0, 120);
        const asnNum = Number(cf.asn);
        const asn = Number.isFinite(asnNum) && asnNum > 0 ? Math.floor(asnNum) : 0;
        const country = String(cf.country || "").trim().slice(0, 16);
        const city = String(cf.city || "").trim().slice(0, 80);
        const rawRoute = String(body.route || "#home").trim();
        const route = /^#[a-z0-9_-]{1,32}$/i.test(rawRoute) ? rawRoute.toLowerCase() : "#home";
        const rawRef = String(body.ref || "").trim();
        const refTag = /^[a-zA-Z0-9._-]{1,48}$/.test(rawRef) ? rawRef : "";
        const referrer = sanitizeReferrerHost(body.referrer, url.hostname);

        const clientIp =
          request.headers.get("CF-Connecting-IP") ||
          String(request.headers.get("X-Forwarded-For") || "").split(",")[0].trim() ||
          "unknown";
        const ipHash = hashShort(normalizeClientIp(clientIp));
        const uaHash = hashShort(ua.slice(0, 120));
        const nowMs = Date.now();
        const throttle = checkVisitThrottle(ipHash, uaHash, route, refTag, nowMs);
        if (throttle.blocked) {
          return Response.json(
            { ok: true, throttled: true, reason: throttle.reason },
            { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }

        const cacheKeyUrl = `https://dilab-visits-dedup.internal/${encodeURIComponent(throttle.dedupKey)}`;
        const cfCache = typeof caches !== "undefined" && caches && caches.default ? caches.default : null;
        if (cfCache) {
          try {
            const hit = await cfCache.match(cacheKeyUrl);
            if (hit) {
              return Response.json(
                { ok: true, throttled: true, reason: "cache_dedup" },
                { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
              );
            }
          } catch (_) {}
        }

        try {
          await ensureSiteVisitsSchema(env.CALENDAR_DB);
          await env.CALENDAR_DB.prepare(
            "INSERT INTO site_visits (org, asn, country, city, route, ref_tag, referrer) VALUES (?, ?, ?, ?, ?, ?, ?)"
          )
            .bind(org, asn, country, city, route, refTag, referrer)
            .run();
          visitDedupMap.set(throttle.dedupKey, nowMs + VISIT_DEDUP_MS);
          if (cfCache) {
            try {
              await cfCache.put(
                cacheKeyUrl,
                new Response("1", { headers: { "Cache-Control": "public, max-age=600" } })
              );
            } catch (_) {}
          }
          if (Math.random() < 0.05) {
            try {
              await env.CALENDAR_DB.prepare(
                "DELETE FROM site_visits WHERE id < (SELECT id FROM site_visits ORDER BY id DESC LIMIT 1 OFFSET 1999)"
              ).run();
            } catch (_) {}
          }
          return Response.json({ ok: true }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
        } catch (err) {
          return Response.json(
            { error: "Failed to record visit", detail: String(err && err.message ? err.message : err) },
            { status: 500, headers: corsHeaders }
          );
        }
      }

      if (request.method === "GET") {
        const authCheck = await verifyLabMember(request, env);
        if (!authCheck.ok) {
          return Response.json(
            { error: authCheck.error },
            { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }
        if (!authCheck.member || !authCheck.member.isMaintainer) {
          return Response.json(
            { error: "Maintainer permission required" },
            { status: 403, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }
        try {
          await ensureSiteVisitsSchema(env.CALENDAR_DB);
          const [recentRes, orgRes, refRes, totalRes] = await Promise.all([
            env.CALENDAR_DB.prepare(
              "SELECT id, org, asn, country, city, route, ref_tag AS refTag, referrer, visited_at AS visitedAt FROM site_visits ORDER BY id DESC LIMIT 120"
            ).all(),
            env.CALENDAR_DB.prepare(
              "SELECT org, COUNT(*) AS cnt FROM site_visits WHERE org != '' AND visited_at >= datetime('now', '-30 days') GROUP BY org ORDER BY cnt DESC LIMIT 15"
            ).all(),
            env.CALENDAR_DB.prepare(
              "SELECT ref_tag AS refTag, COUNT(*) AS cnt FROM site_visits WHERE ref_tag != '' AND visited_at >= datetime('now', '-30 days') GROUP BY ref_tag ORDER BY cnt DESC LIMIT 15"
            ).all(),
            env.CALENDAR_DB.prepare(
              "SELECT COUNT(*) AS cnt FROM site_visits WHERE visited_at >= datetime('now', '-30 days')"
            ).first()
          ]);
          return Response.json(
            {
              visits: (recentRes && recentRes.results) || [],
              topOrgs: (orgRes && orgRes.results) || [],
              topRefs: (refRes && refRes.results) || [],
              total30d: Number((totalRes && totalRes.cnt) || 0)
            },
            { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        } catch (err) {
          return Response.json(
            { error: "Failed to load visits", detail: String(err && err.message ? err.message : err) },
            { status: 500, headers: corsHeaders }
          );
        }
      }

      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
    }

    if (url.pathname === "/likes") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      if (!env.LIKES_KV && !env.CALENDAR_DB) {
        return Response.json({ error: "Likes storage not bound" }, { status: 500, headers: corsHeaders });
      }
      const readSeededCount = async (id) => {
        if (env.CALENDAR_DB) {
          await ensureLikesSchema(env.CALENDAR_DB);
          const row = await env.CALENDAR_DB.prepare("SELECT count FROM playground_likes WHERE id = ?").bind(id).first();
          if (row && typeof row.count === "number") return Math.max(0, row.count);
          let seed = 0;
          if (env.LIKES_KV) {
            // Propagate transient KV errors instead of seeding D1 with 0 and overwriting historical counts.
            const kvVal = await env.LIKES_KV.get("likes:" + id);
            seed = Math.max(0, parseInt(kvVal || "0", 10) || 0);
          }
          await env.CALENDAR_DB
            .prepare("INSERT OR IGNORE INTO playground_likes (id, count) VALUES (?, ?)")
            .bind(id, seed)
            .run();
          const seededRow = await env.CALENDAR_DB.prepare("SELECT count FROM playground_likes WHERE id = ?").bind(id).first();
          return seededRow ? Math.max(0, Number(seededRow.count) || 0) : seed;
        }
        const val = await env.LIKES_KV.get("likes:" + id);
        return Math.max(0, parseInt(val || "0", 10) || 0);
      };
      if (request.method === "GET") {
        const rawId = url.searchParams.get("id");
        const id = rawId === null || rawId === "" ? "superliminal" : String(rawId).trim();
        if (!ALLOWED_LIKE_IDS.has(id)) {
          return Response.json({ error: "Unknown game id" }, { status: 400, headers: corsHeaders });
        }
        const count = await readSeededCount(id);
        return Response.json({ id, count }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
      }
      if (request.method === "POST") {
        const reqOrigin = request.headers.get("Origin") || "";
        if (!reqOrigin || !ALLOWED_ORIGINS.includes(reqOrigin)) {
          return Response.json({ error: "Forbidden origin" }, { status: 403, headers: corsHeaders });
        }
        const ipKey = normalizeClientIp(request.headers.get("CF-Connecting-IP") || "");
        const nowMs = Date.now();
        if (likeBurstMap.size > 2000) {
          for (const [k, rec] of likeBurstMap) {
            if (!rec || rec.resetAt <= nowMs) likeBurstMap.delete(k);
          }
          // Evict oldest entries instead of flushing every active bucket
          if (likeBurstMap.size > 2000) {
            let dropCount = likeBurstMap.size - 1500;
            for (const k of likeBurstMap.keys()) {
              likeBurstMap.delete(k);
              if (--dropCount <= 0) break;
            }
          }
        }
        let bucket = likeBurstMap.get(ipKey);
        if (!bucket || bucket.resetAt <= nowMs) {
          bucket = { count: 0, resetAt: nowMs + LIKE_BURST_WINDOW_MS };
          likeBurstMap.set(ipKey, bucket);
        }
        bucket.count += 1;
        if (bucket.count > LIKE_BURST_MAX) {
          return Response.json({ error: "Too many requests" }, { status: 429, headers: corsHeaders });
        }
        let body = null;
        try {
          body = await request.json();
        } catch (_) {}
        const id = String((body && body.id) || "superliminal").trim();
        if (!ALLOWED_LIKE_IDS.has(id)) {
          return Response.json({ error: "Unknown game id" }, { status: 400, headers: corsHeaders });
        }
        const rawDelta = body && body.delta;
        if (rawDelta !== 1 && rawDelta !== -1) {
          return Response.json({ error: "Invalid delta (must be 1 or -1)" }, { status: 400, headers: corsHeaders });
        }
        const delta = rawDelta;
        const cfCache = typeof caches !== "undefined" && caches && caches.default ? caches.default : null;
        const dedupKey = `https://dilab-likes-dedup.internal/${encodeURIComponent(hashShort(ipKey))}/${encodeURIComponent(id)}/${delta}`;
        if (cfCache) {
          try {
            const hit = await cfCache.match(dedupKey);
            if (hit) {
              return Response.json({ error: "Too many requests" }, { status: 429, headers: corsHeaders });
            }
          } catch (_) {}
        }
        let next = 0;
        if (env.CALENDAR_DB) {
          await readSeededCount(id);
          const upd = await env.CALENDAR_DB
            .prepare(
              "INSERT INTO playground_likes (id, count) VALUES (?, MAX(0, ?)) ON CONFLICT(id) DO UPDATE SET count = MAX(0, count + ?) RETURNING count"
            )
            .bind(id, delta, delta)
            .first();
          next = upd ? Math.max(0, Number(upd.count) || 0) : 0;
        } else {
          const val = await env.LIKES_KV.get("likes:" + id);
          const cur = Math.max(0, parseInt(val || "0", 10) || 0);
          next = Math.max(0, cur + delta);
          await env.LIKES_KV.put("likes:" + id, String(next));
        }
        if (cfCache) {
          try {
            await cfCache.put(
              dedupKey,
              new Response("1", { headers: { "Cache-Control": "public, max-age=2" } })
            );
          } catch (_) {}
        }
        return Response.json({ id, count: next }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
      }
      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
    }

    if (url.pathname === "/calendar") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      if (!env.CALENDAR_DB) {
        return Response.json({ error: "CALENDAR_DB not bound" }, { status: 500, headers: corsHeaders });
      }

      const authCheck = await verifyLabMember(request, env);
      if (!authCheck.ok) {
        return Response.json(
          { error: authCheck.error },
          { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }
      await ensureCoreTablesSchema(env.CALENDAR_DB);

      if (request.method === "GET") {
        const [events, notifications] = await Promise.all([
          listCalendarEvents(env.CALENDAR_DB),
          listUnreadBoardNotifications(env.CALENDAR_DB, authCheck.member.login)
        ]);
        return Response.json(
          { ok: true, user: authCheck.member.login, member: authCheck.member, events, notifications },
          { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      if (request.method === "POST") {
        let body = {};
        try {
          body = await request.json();
        } catch (_) {
          return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: corsHeaders });
        }

        if (body && body.action === "delete") {
          const delId = String(body.id || "").trim();
          if (!/^[a-zA-Z0-9_-]{3,64}$/.test(delId)) {
            return Response.json({ error: "Invalid event id" }, { status: 400, headers: corsHeaders });
          }
          await env.CALENDAR_DB.prepare("DELETE FROM calendar_events WHERE id = ?").bind(delId).run();
          const events = await listCalendarEvents(env.CALENDAR_DB);
          return Response.json(
            { ok: true, events },
            { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }

        const rawItems = Array.isArray(body && body.events)
          ? body.events.slice(0, 100)
          : [body && body.event ? body.event : body];
        const stmts = [];
        for (const item of rawItems) {
          const clean = sanitizeEventInput(item, authCheck.member.login);
          if (clean) stmts.push(upsertStatement(env.CALENDAR_DB, clean));
        }
        if (stmts.length === 0) {
          return Response.json({ error: "No valid calendar event data" }, { status: 400, headers: corsHeaders });
        }
        if (stmts.length === 1) {
          await stmts[0].run();
        } else {
          await env.CALENDAR_DB.batch(stmts);
        }
        const events = await listCalendarEvents(env.CALENDAR_DB);
        return Response.json(
          { ok: true, events },
          { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      if (request.method === "DELETE") {
        const delId = String(url.searchParams.get("id") || "").trim();
        if (!/^[a-zA-Z0-9_-]{3,64}$/.test(delId)) {
          return Response.json({ error: "Invalid event id" }, { status: 400, headers: corsHeaders });
        }
        await env.CALENDAR_DB.prepare("DELETE FROM calendar_events WHERE id = ?").bind(delId).run();
        const events = await listCalendarEvents(env.CALENDAR_DB);
        return Response.json(
          { ok: true, events },
          { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
    }

    if (url.pathname === "/board") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      if (!env.CALENDAR_DB) {
        return Response.json({ error: "CALENDAR_DB not bound" }, { status: 500, headers: corsHeaders });
      }

      const authCheck = await verifyLabMember(request, env);
      if (!authCheck.ok) {
        return Response.json(
          { error: authCheck.error },
          { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }
      const member = authCheck.member;
      await ensureCoreTablesSchema(env.CALENDAR_DB);

      if (request.method === "GET") {
        const [posts, notifications] = await Promise.all([
          listBoardPosts(env.CALENDAR_DB, member.login),
          listUnreadBoardNotifications(env.CALENDAR_DB, member.login)
        ]);
        return Response.json(
          { ok: true, member, posts, notifications },
          { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      if (request.method === "POST") {
        let body = {};
        try {
          body = await request.json();
        } catch (_) {
          return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: corsHeaders });
        }

        const action = String((body && body.action) || "").trim();

        if (action === "create_post") {
          const rawCat = String(body.category || "suggestion").trim();
          const category = ALLOWED_BOARD_CATEGORIES.has(rawCat) ? rawCat : "suggestion";
          const title = String(body.title || "").trim().slice(0, 160);
          const content = sanitizeBoardBody(body.body);
          if (!title || !content) {
            return Response.json({ error: "제목과 내용을 모두 입력해 주세요." }, { status: 400, headers: corsHeaders });
          }
          const id = `brd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          await env.CALENDAR_DB
            .prepare(
              `INSERT INTO board_posts (id, category, status, pinned, title, body, author_login, author_name, author_avatar, upvotes_json, created_at, updated_at)
               VALUES (?, ?, 'open', 0, ?, ?, ?, ?, ?, '[]', datetime('now'), datetime('now'))`
            )
            .bind(id, category, title, content, member.login, member.name, member.avatarUrl || "")
            .run();
        } else if (action === "update_post") {
          const id = String(body.id || "").trim();
          if (!/^[a-zA-Z0-9_-]{3,64}$/.test(id)) {
            return Response.json({ error: "Invalid post id" }, { status: 400, headers: corsHeaders });
          }
          const existing = await env.CALENDAR_DB
            .prepare("SELECT id, author_login FROM board_posts WHERE id = ?")
            .bind(id)
            .first();
          if (!existing) {
            return Response.json({ error: "게시글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
          }
          if (!sameLogin(existing.author_login, member.login) && !member.isMaintainer) {
            return Response.json({ error: "작성자 본인 또는 관리자만 수정할 수 있습니다." }, { status: 403, headers: corsHeaders });
          }
          const rawCat = String(body.category || "suggestion").trim();
          const category = ALLOWED_BOARD_CATEGORIES.has(rawCat) ? rawCat : "suggestion";
          const title = String(body.title || "").trim().slice(0, 160);
          const content = sanitizeBoardBody(body.body);
          if (!title || !content) {
            return Response.json({ error: "제목과 내용을 모두 입력해 주세요." }, { status: 400, headers: corsHeaders });
          }
          await env.CALENDAR_DB
            .prepare("UPDATE board_posts SET category = ?, title = ?, body = ?, updated_at = datetime('now') WHERE id = ?")
            .bind(category, title, content, id)
            .run();
        } else if (action === "delete_post") {
          const id = String(body.id || "").trim();
          if (!/^[a-zA-Z0-9_-]{3,64}$/.test(id)) {
            return Response.json({ error: "Invalid post id" }, { status: 400, headers: corsHeaders });
          }
          const existing = await env.CALENDAR_DB
            .prepare("SELECT id, author_login FROM board_posts WHERE id = ?")
            .bind(id)
            .first();
          if (!existing) {
            return Response.json({ error: "게시글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
          }
          if (!sameLogin(existing.author_login, member.login) && !member.isMaintainer) {
            return Response.json({ error: "작성자 본인 또는 관리자만 삭제할 수 있습니다." }, { status: 403, headers: corsHeaders });
          }
          await ensureNotificationsSchema(env.CALENDAR_DB);
          await env.CALENDAR_DB.batch([
            env.CALENDAR_DB.prepare("DELETE FROM board_comments WHERE post_id = ?").bind(id),
            env.CALENDAR_DB.prepare("DELETE FROM board_notifications WHERE post_id = ?").bind(id),
            env.CALENDAR_DB.prepare("DELETE FROM board_posts WHERE id = ?").bind(id)
          ]);
        } else if (action === "set_status") {
          const id = String(body.id || "").trim();
          if (!/^[a-zA-Z0-9_-]{3,64}$/.test(id)) {
            return Response.json({ error: "Invalid post id" }, { status: 400, headers: corsHeaders });
          }
          const existing = await env.CALENDAR_DB
            .prepare("SELECT id, status, pinned, author_login, title FROM board_posts WHERE id = ?")
            .bind(id)
            .first();
          if (!existing) {
            return Response.json({ error: "게시글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
          }
          const hasStatusUpdate = body.status !== undefined;
          const hasPinUpdate = body.pinned !== undefined;
          if (!hasStatusUpdate && !hasPinUpdate) {
            return Response.json({ error: "변경할 상태 또는 고정 값이 없습니다." }, { status: 400, headers: corsHeaders });
          }
          let nextStatus = existing.status;
          if (hasStatusUpdate) {
            if (!sameLogin(existing.author_login, member.login) && !member.isMaintainer) {
              return Response.json({ error: "작성자 본인 또는 관리자만 상태를 변경할 수 있습니다." }, { status: 403, headers: corsHeaders });
            }
            const reqStatus = String(body.status || "").trim();
            if (!ALLOWED_BOARD_STATUSES.has(reqStatus)) {
              return Response.json({ error: "유효하지 않은 상태 값입니다." }, { status: 400, headers: corsHeaders });
            }
            nextStatus = reqStatus;
          }
          let nextPinned = existing.pinned ? 1 : 0;
          if (hasPinUpdate) {
            if (!member.isMaintainer) {
              return Response.json({ error: "상단 고정은 관리자만 변경할 수 있습니다." }, { status: 403, headers: corsHeaders });
            }
            nextPinned = body.pinned ? 1 : 0;
          }
          await env.CALENDAR_DB
            .prepare("UPDATE board_posts SET status = ?, pinned = ?, updated_at = datetime('now') WHERE id = ?")
            .bind(nextStatus, nextPinned, id)
            .run();

          if (
            hasStatusUpdate &&
            nextStatus === "resolved" &&
            existing.status !== "resolved" &&
            existing.author_login &&
            existing.author_login.toLowerCase() !== member.login.toLowerCase()
          ) {
            await ensureNotificationsSchema(env.CALENDAR_DB);
            const notifId = `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const actorLabel = member.name || member.login;
            const postTitle = String(existing.title || "건의사항").slice(0, 160);
            const msg = `${actorLabel}님이 "${postTitle}" 건의사항을 반영완료 처리했습니다.`;
            await env.CALENDAR_DB
              .prepare(
                `INSERT INTO board_notifications (id, recipient_login, post_id, post_title, actor_login, actor_name, kind, message, is_read, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, 'resolved', ?, 0, datetime('now'))`
              )
              .bind(notifId, existing.author_login, id, postTitle, member.login, actorLabel, msg)
              .run();
          }
        } else if (action === "toggle_upvote") {
          const id = String(body.id || "").trim();
          if (!/^[a-zA-Z0-9_-]{3,64}$/.test(id)) {
            return Response.json({ error: "Invalid post id" }, { status: 400, headers: corsHeaders });
          }
          let updated = false;
          for (let attempt = 0; attempt < 3 && !updated; attempt++) {
            const existing = await env.CALENDAR_DB
              .prepare("SELECT id, upvotes_json FROM board_posts WHERE id = ?")
              .bind(id)
              .first();
            if (!existing) {
              return Response.json({ error: "게시글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
            }
            const prevJson = existing.upvotes_json || "[]";
            const list = parseUpvotesJson(prevJson);
            const idx = list.findIndex((u) => sameLogin(u, member.login));
            if (idx >= 0) {
              list.splice(idx, 1);
            } else {
              list.push(member.login);
            }
            const updRes = await env.CALENDAR_DB
              .prepare("UPDATE board_posts SET upvotes_json = ? WHERE id = ? AND COALESCE(NULLIF(upvotes_json, ''), '[]') = ?")
              .bind(JSON.stringify(list), id, prevJson)
              .run();
            if (updRes && updRes.meta && updRes.meta.changes > 0) {
              updated = true;
            }
          }
          if (!updated) {
            return Response.json({ error: "동시 추천 충돌이 발생했습니다. 다시 시도해 주세요." }, { status: 409, headers: corsHeaders });
          }
        } else if (action === "add_comment") {
          const postId = String(body.postId || "").trim();
          const content = String(body.body || "").trim().slice(0, 1500);
          if (!/^[a-zA-Z0-9_-]{3,64}$/.test(postId) || !content) {
            return Response.json({ error: "댓글 내용을 입력해 주세요." }, { status: 400, headers: corsHeaders });
          }
          const existingPost = await env.CALENDAR_DB
            .prepare("SELECT id FROM board_posts WHERE id = ?")
            .bind(postId)
            .first();
          if (!existingPost) {
            return Response.json({ error: "원본 게시글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
          }
          const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          await env.CALENDAR_DB
            .prepare(
              `INSERT INTO board_comments (id, post_id, body, author_login, author_name, author_avatar, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
            )
            .bind(commentId, postId, content, member.login, member.name, member.avatarUrl || "")
            .run();
        } else if (action === "delete_comment") {
          const commentId = String(body.commentId || "").trim();
          if (!/^[a-zA-Z0-9_-]{3,64}$/.test(commentId)) {
            return Response.json({ error: "Invalid comment id" }, { status: 400, headers: corsHeaders });
          }
          const existing = await env.CALENDAR_DB
            .prepare("SELECT id, author_login FROM board_comments WHERE id = ?")
            .bind(commentId)
            .first();
          if (!existing) {
            return Response.json({ error: "댓글을 찾을 수 없습니다." }, { status: 404, headers: corsHeaders });
          }
          if (!sameLogin(existing.author_login, member.login) && !member.isMaintainer) {
            return Response.json({ error: "댓글 작성자 본인 또는 관리자만 삭제할 수 있습니다." }, { status: 403, headers: corsHeaders });
          }
          await env.CALENDAR_DB.prepare("DELETE FROM board_comments WHERE id = ?").bind(commentId).run();
        } else if (action === "mark_notifications_read") {
          await ensureNotificationsSchema(env.CALENDAR_DB);
          const notifId = String(body.notificationId || "").trim();
          if (notifId) {
            if (!/^[a-zA-Z0-9_-]{3,64}$/.test(notifId)) {
              return Response.json({ error: "Invalid notification id" }, { status: 400, headers: corsHeaders });
            }
            await env.CALENDAR_DB
              .prepare("UPDATE board_notifications SET is_read = 1 WHERE id = ? AND LOWER(recipient_login) = LOWER(?)")
              .bind(notifId, member.login)
              .run();
          } else {
            await env.CALENDAR_DB
              .prepare("UPDATE board_notifications SET is_read = 1 WHERE LOWER(recipient_login) = LOWER(?) AND is_read = 0")
              .bind(member.login)
              .run();
          }
        } else {
          return Response.json({ error: "Unsupported board action" }, { status: 400, headers: corsHeaders });
        }

        const [posts, notifications] = await Promise.all([
          listBoardPosts(env.CALENDAR_DB, member.login),
          listUnreadBoardNotifications(env.CALENDAR_DB, member.login)
        ]);
        return Response.json(
          { ok: true, member, posts, notifications },
          { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
    }

    if (url.pathname === "/race") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      if (!env.CALENDAR_DB) {
        return Response.json({ error: "CALENDAR_DB not bound" }, { status: 500, headers: corsHeaders });
      }

      const listRaceResults = async () => {
        await ensureCoreTablesSchema(env.CALENDAR_DB);
        const res = await env.CALENDAR_DB
          .prepare(
            "SELECT id, title, duration_sec AS durationSec, rankings_json, created_at AS createdAt FROM race_results ORDER BY created_at DESC LIMIT 30"
          )
          .all();
        const rows = Array.isArray(res && res.results) ? res.results : [];
        return rows.map((r) => {
          let rankings = [];
          try {
            const parsed = JSON.parse(r.rankings_json || "[]");
            if (Array.isArray(parsed)) rankings = parsed;
          } catch (_) {}
          return {
            id: r.id,
            title: r.title,
            durationSec: Number(r.durationSec) || 30,
            rankings,
            createdAt: r.createdAt
          };
        });
      };

      if (request.method === "GET") {
        const results = await listRaceResults();
        return Response.json({ ok: true, results }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
      }

      if (request.method === "POST") {
        let body = {};
        try {
          body = await request.json();
        } catch (_) {
          return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: corsHeaders });
        }

        if (body && body.action === "delete") {
          const authCheck = await verifyLabMember(request, env);
          if (!authCheck.ok) {
            return Response.json(
              { error: "기록 삭제는 연구실 구성원(dilab-pnu) 로그인 후 가능합니다." },
              { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
            );
          }
          const delId = String(body.id || "").trim();
          if (!/^[a-zA-Z0-9_-]{3,64}$/.test(delId)) {
            return Response.json({ error: "Invalid race id" }, { status: 400, headers: corsHeaders });
          }
          await ensureCoreTablesSchema(env.CALENDAR_DB);
          await env.CALENDAR_DB.prepare("DELETE FROM race_results WHERE id = ?").bind(delId).run();
          const results = await listRaceResults();
          return Response.json({ ok: true, results }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
        }

        const authCheck = await verifyLabMember(request, env);
        if (!authCheck.ok) {
          return Response.json(
            { error: "공유 기록 저장은 연구실 구성원(dilab-pnu) 로그인 후 가능합니다." },
            { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }

        const title = String((body && body.title) || "시험감독 정하기 달리기").trim().slice(0, 120) || "시험감독 정하기 달리기";
        const durationSec = Math.max(1, Math.min(180, Number(body && body.durationSec) || 30));
        const rawRankings = Array.isArray(body && body.rankings) ? body.rankings.slice(0, 30) : [];
        if (rawRankings.length < 2) {
          return Response.json({ error: "최소 2명 이상의 순위 데이터가 필요합니다." }, { status: 400, headers: corsHeaders });
        }
        const rankings = rawRankings.map((item, idx) => ({
          rank: Number(item && item.rank) || idx + 1,
          nameKo: String((item && item.nameKo) || "").trim().slice(0, 40),
          nameEn: String((item && item.nameEn) || "").trim().slice(0, 60),
          photo: String((item && item.photo) || "").trim().slice(0, 200),
          finishTime: Number(item && item.finishTime) || 0,
          gapSec: Math.max(0, Number(item && item.gapSec) || 0),
          trips: Math.max(0, parseInt((item && item.trips) || 0, 10) || 0),
          boosts: Math.max(0, parseInt((item && item.boosts) || 0, 10) || 0),
          isPicked: Boolean(item && item.isPicked)
        }));
        const id = `race_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await ensureCoreTablesSchema(env.CALENDAR_DB);
        await env.CALENDAR_DB
          .prepare(
            "INSERT INTO race_results (id, title, duration_sec, rankings_json, created_at) VALUES (?, ?, ?, ?, datetime('now'))"
          )
          .bind(id, title, durationSec, JSON.stringify(rankings))
          .run();
        const results = await listRaceResults();
        return Response.json({ ok: true, id, results }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
      }

      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
    }

    if (url.pathname === "/auth") {
      if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
        return new Response("OAuth secrets not configured yet.", { status: 503 });
      }
      const origin = url.searchParams.get("origin") || "https://dilab-pnu.github.io";
      const safeOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : "https://dilab-pnu.github.io";
      const rawNext = url.searchParams.get("next") || "calendar";
      const nextRoute = ALLOWED_NEXT.has(rawNext) ? rawNext : "calendar";
      const isPopup = url.searchParams.get("popup") === "1" ? "1" : "0";
      const nonce = generateHexNonce(16);
      const oauthScope = nextRoute === "admin" ? "repo admin:org" : "read:org";
      const ghUrl = new URL("https://github.com/login/oauth/authorize");
      ghUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
      ghUrl.searchParams.set("scope", oauthScope);
      ghUrl.searchParams.set("redirect_uri", url.origin + "/callback");
      ghUrl.searchParams.set("state", `${safeOrigin}|${nextRoute}|${isPopup}|${nonce}`);
      const headers = new Headers({
        Location: ghUrl.toString(),
        "Cache-Control": "no-store",
        "Set-Cookie": `dilab_oauth_nonce=${nonce}; HttpOnly; Secure; SameSite=Lax; Path=/callback; Max-Age=600`
      });
      return new Response(null, { status: 302, headers });
    }

    if (url.pathname === "/callback") {
      const code = url.searchParams.get("code");
      const rawState = url.searchParams.get("state") || "";
      const [rawOrigin, rawNext, rawPopup, stateNonce] = rawState.split("|");
      const safeOrigin = ALLOWED_ORIGINS.includes(rawOrigin) ? rawOrigin : "https://dilab-pnu.github.io";
      const nextRoute = ALLOWED_NEXT.has(rawNext) ? rawNext : "calendar";
      const isPopup = rawPopup === "1";
      const cookieNonce = parseCookieValue(request.headers.get("Cookie"), "dilab_oauth_nonce");
      const clearNonceCookie = "dilab_oauth_nonce=; HttpOnly; Secure; SameSite=Lax; Path=/callback; Max-Age=0";
      if (!code) {
        return new Response("Missing OAuth code", {
          status: 400,
          headers: { "Set-Cookie": clearNonceCookie, "Cache-Control": "no-store" }
        });
      }
      if (!stateNonce || !cookieNonce || !constantTimeEqual(stateNonce, cookieNonce)) {
        return new Response("Invalid OAuth state (please retry login).", {
          status: 403,
          headers: { "Set-Cookie": clearNonceCookie, "Cache-Control": "no-store" }
        });
      }

      const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          client_id: env.GITHUB_CLIENT_ID,
          client_secret: env.GITHUB_CLIENT_SECRET,
          code
        })
      });
      let data = {};
      if (tokenRes.ok) {
        try {
          data = (await tokenRes.json()) || {};
        } catch (_) {
          data = { error: "GitHub OAuth token exchange returned invalid JSON" };
        }
      } else {
        data = { error: `GitHub OAuth token exchange failed (${tokenRes.status})` };
      }
      let hubSession = "";
      if (data.access_token && env.CALENDAR_DB && safeOrigin.startsWith("https://")) {
        try {
          const authCheck = await verifyGitHubToken(data.access_token, env, { bypassCache: true });
          if (authCheck.ok && authCheck.member) {
            hubSession = await issueLabSession(env.CALENDAR_DB, authCheck.member);
          }
        } catch (_) {}
      }
      const payloadJson = serializeForInlineScript({
        type: "dilab_github_oauth",
        token: data.access_token || "",
        hubSession,
        error: data.error_description || data.error || ""
      });

      const redirectUrl =
        `${safeOrigin}/#oauth_token=` +
        encodeURIComponent(data.access_token || "") +
        (hubSession ? `&oauth_session=${encodeURIComponent(hubSession)}` : "") +
        `&oauth_next=${encodeURIComponent(nextRoute)}` +
        (isPopup ? "&oauth_popup=1" : "");

      const html = `<!doctype html><meta charset="utf-8"><title>DI Lab Auth</title><body><script>
        const p = ${payloadJson};
        if (window.opener) {
          try { window.opener.postMessage(p, ${serializeForInlineScript(safeOrigin)}); } catch (_) {}
          window.close();
        }
        if (p.token) {
          location.replace(${serializeForInlineScript(redirectUrl)});
        } else {
          document.body.textContent = "Login error: " + (p.error || "unknown");
        }
      </script></body>`;
      return new Response(html, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Set-Cookie": clearNonceCookie
        }
      });
    }

    return new Response("DI Lab OAuth, Calendar & Board Worker OK");
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(dispatchScheduledCalendarDigest(env, event && event.cron));
  }
};
