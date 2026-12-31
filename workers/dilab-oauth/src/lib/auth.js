// GitHub OAuth token verification, D1 core/session schema bootstrap, and 180-day lab sessions.

import { resolveRole } from "../../../shared/auth.js";
import { ORG_NAME, REPO_SLUG, EDITORS_TEAM, sha256Hex, generateHexNonce } from "./http.js";

export const SESSION_TOKEN_PREFIX = "dls_";
export const SESSION_TTL_DAYS = 180;
export const SESSION_MAX_LIFETIME_DAYS = 180;
export const SESSION_ROLLING_REFRESH_MS = 24 * 60 * 60 * 1000;
export const SESSION_ROLE_RECHECK_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_MAX_PER_USER = 20;

const coreTablesSchemaPromises = new WeakMap();
export async function ensureCoreTablesSchema(db) {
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
export async function ensureSessionsSchema(db) {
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

export async function issueLabSession(db, member) {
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

export async function verifyGitHubToken(token, env, opts) {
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

export async function verifyLabMember(request, env, opts) {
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
