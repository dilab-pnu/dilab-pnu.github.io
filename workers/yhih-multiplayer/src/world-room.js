// WorldRoom Durable Object (WebSocket Hibernation + SQLite persistence).

import { DurableObject } from "cloudflare:workers";
import {
  SEED_LAB_ROSTER,
  validateRosterUpdate,
  sanitizeCachedRoster
} from "../../shared/roster.js";
import {
  ROOM_IDS,
  findRoomInteriorAt,
  blockZoneOf
} from "../../shared/world-layout.js";
import {
  ALLOWED_VEHICLES,
  CROSS_AUTHOR_EDIT_LIMIT,
  CROSS_AUTHOR_WINDOW_MS,
  MAX_WORLD_SNAPSHOTS,
  MAX_GUESTBOOK_ENTRIES,
  MAX_ASHTRAY_DAILY_COUNT,
  EDIT_LOG_RETENTION_SEC,
  EDIT_LOG_PRUNE_INTERVAL_MS,
  REMOVED_BASE,
  ROSTER_CACHE_META_KEY,
  ROSTER_TTL_MS,
  ROSTER_FAILURE_BACKOFF_MS,
  DEFAULT_PUBLISH_BRANCH,
  DEFAULT_SITE_CONTENT_ORIGIN,
  GH_REPO_SLUG
} from "./lib/constants.js";
import {
  hashPropImageData,
  hashGuestOwnerKey,
  sanitizeVisitorText,
  normalizeVisitorAccess,
  getKstDateKey,
  parseCellKey,
  splitSnapshotText,
  normKey,
  matchesOwner,
  isSameVerifiedIdentity,
  isAdminIdentity,
  decodeBase64Utf8,
  hashTokenKey,
  publicPlayer
} from "./lib/auth.js";
import {
  checkMigrationToken as runCheckMigrationToken,
  exportWorldNdjson as runExportWorldNdjson,
  importWorldNdjson as runImportWorldNdjson
} from "./migration.js";
import { handleWorldRoomHttp } from "./routes/http.js";
import { handleSocialAction } from "./actions/social.js";
import { handleRoomAction } from "./actions/room.js";
import { handleBlockAction } from "./actions/block.js";
import { handlePropAction } from "./actions/prop.js";
import { handleAdminAction } from "./actions/admin.js";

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
    return runCheckMigrationToken.call(this, request);
  }

  exportWorldNdjson(includeVisitorLogs) {
    return runExportWorldNdjson.call(this, includeVisitorLogs);
  }

  importWorldNdjson(ndjsonText, replace, expectedWorldId) {
    return runImportWorldNdjson.call(this, ndjsonText, replace, expectedWorldId);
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
    return handleWorldRoomHttp.call(this, request, url);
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

    const actionCtx = {
      action,
      data,
      cid,
      targetWs,
      targetAtt,
      currentPlayer,
      verifiedKind,
      verifiedGh,
      verifiedName,
      verifiedOwnerKey,
      verifiedIsGuest,
      verifiedIsAdmin,
      actorGh,
      actorName,
      actorOwnerKey,
      isVerifiedOwner,
      authorKey,
      canEditRoom,
      matchesPersonalOwner,
      nowSec
    };

    const socialRes = await handleSocialAction.call(this, actionCtx);
    if (socialRes) return socialRes;

    const roomRes = await handleRoomAction.call(this, actionCtx);
    if (roomRes) return roomRes;

    const blockRes = await handleBlockAction.call(this, actionCtx);
    if (blockRes) return blockRes;

    const propRes = await handlePropAction.call(this, actionCtx);
    if (propRes) return propRes;

    const adminRes = await handleAdminAction.call(this, actionCtx);
    if (adminRes) return adminRes;

    return { status: 400, body: { error: "Unknown action" } };
  }
}
