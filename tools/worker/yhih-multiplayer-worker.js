// Your Home Is Here — Cloudflare Worker + Durable Object (WebSocket Hibernation + SQLite)
// Deployed to: https://yhih-multiplayer.core-deck.workers.dev

import { DurableObject } from "cloudflare:workers";

const WORLD_MIN_X = -128;
const WORLD_MAX_X = 127;
const WORLD_MIN_Z = -128;
const WORLD_MAX_Z = 127;
const WORLD_MAX_Y = 31;
const GUEST_BLOCK_TTL_SEC = 600.0;
const MAX_CONCURRENT_PLAYERS = 40;
const MAX_GUEST_BLOCKS_PER_CID = 100;
const RATE_LIMITED_ACTIONS = new Set([
  "claim_room",
  "claim_plot",
  "unclaim_room",
  "unclaim_plot",
  "block",
  "prop_upsert",
  "prop_del",
  "door_toggle",
  "smoke_puff",
  "player_attack"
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
  "terracotta", "gold_block", "copper_block", "moss_stone", "sand"
]);

const PLAYER_COLORS = [
  "#0284c7", "#0d9488", "#059669", "#9f1239",
  "#4f46e5", "#475569", "#0369a1", "#15803d"
];

const ROOM_COLS = [-30, -16, 4];
const ROOM_Z_WINGS = [-11, 4];
const FLOOR_YS = [[1, 3], [2, 9], [3, 15]];

const ROOMS_META = [];
for (const [floorNum, y0] of FLOOR_YS) {
  ROOM_Z_WINGS.forEach((z0, wIdx) => {
    ROOM_COLS.forEach((x0, cIdx) => {
      const id = String(floorNum * 100 + (wIdx * 3 + cIdx + 1));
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

function findRoomEditAt(bx, by, bz) {
  for (const r of ROOMS_META) {
    if (bx >= r.editX0 && bx <= r.editX1 && bz >= r.editZ0 && bz <= r.editZ1 && by >= r.editY0 && by <= r.editY1) {
      return r;
    }
  }
  return null;
}

function isLabBuildingZone(bx, by, bz) {
  const inMain = bx >= -32 && bx <= 17 && bz >= -13 && bz <= 13 && by >= 0 && by <= 22;
  const inStair = bx >= -40 && bx <= -33 && bz >= -5 && bz <= 5 && by >= 0 && by <= 22;
  const inCanopy = bx >= -3 && bx <= 2 && bz >= 14 && bz <= 15 && by >= 2 && by <= 7;
  const inEastEnt = bx === 18 && bz >= -1 && bz <= 1 && by >= 2 && by <= 6;
  const inWestEnt = bx === -41 && bz >= -1 && bz <= 0 && by >= 2 && by <= 6;
  const inNorthEnt = bx >= -1 && bx <= 0 && bz === -14 && by >= 2 && by <= 6;
  const inPavilion = bx >= -42 && bx <= -33 && bz >= 7 && bz <= 13 && by >= 0 && by <= 8;
  return inMain || inStair || inCanopy || inEastEnt || inWestEnt || inNorthEnt || inPavilion;
}

function normKey(val) {
  return String(val || "").replace(/\s+/g, "").toLowerCase();
}

function isHuiyeolIdentity(_name, ghLogin) {
  return Boolean(ghLogin) && normKey(ghLogin) === "polar2251";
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
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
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
    isHuiyeol: Boolean(p.isHuiyeol)
  };
}

export class WorldRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.rateBuckets = new Map();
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
          owner_key TEXT NOT NULL DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS chat (
          seq INTEGER PRIMARY KEY AUTOINCREMENT,
          id TEXT NOT NULL,
          name TEXT NOT NULL,
          color TEXT NOT NULL,
          text TEXT NOT NULL
        );
      `);
    });
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  getRoomsSnapshot() {
    const out = {};
    for (const id of ROOM_IDS) out[id] = { owner: "", ownerKey: "" };
    const rows = this.sql.exec("SELECT id, owner, owner_key FROM rooms").toArray();
    for (const r of rows) {
      if (ROOM_IDS.has(r.id)) {
        out[r.id] = { owner: r.owner || "", ownerKey: r.owner_key || "" };
      }
    }
    return out;
  }

  getPropsSnapshot() {
    return this.sql
      .exec("SELECT id, type_id, x, y, z, rot_y, owner_key FROM props")
      .toArray()
      .map((r) => ({
        id: r.id,
        typeId: r.type_id,
        x: r.x,
        y: r.y,
        z: r.z,
        rotY: r.rot_y,
        ownerKey: r.owner_key || ""
      }));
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

  findSocketByCid(cid) {
    for (const ws of this.ctx.getWebSockets()) {
      let att = null;
      try {
        att = ws.deserializeAttachment();
      } catch (_) {}
      if (att && att.cid === cid) return { ws, att };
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
    const nowSec = Date.now() / 1000;
    const expired = this.sql
      .exec("SELECT k FROM diff_add WHERE expires_at IS NOT NULL AND expires_at <= ?", nowSec)
      .toArray();
    if (expired.length === 0) return 0;

    this.sql.exec("DELETE FROM diff_add WHERE expires_at IS NOT NULL AND expires_at <= ?", nowSec);
    for (const row of expired) {
      const parts = String(row.k).split(",").map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        this.broadcast({
          type: "block_update",
          cid: "__EXPIRE__",
          op: "del",
          x: parts[0],
          y: parts[1],
          z: parts[2]
        });
      }
    }
    await this.scheduleNextGuestAlarm();
    return expired.length;
  }

  async alarm() {
    await this.reapExpiredGuestBlocks();
    await this.scheduleNextGuestAlarm();
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return jsonResponse(request, 426, { error: "Expected WebSocket upgrade" });
      }
      const cid = String(url.searchParams.get("cid") || "").trim().slice(0, 64);
      if (!cid) {
        return jsonResponse(request, 400, { error: "Missing cid" });
      }

      // Close any stale duplicate socket with the same cid cleanly without triggering a late leave race
      for (const oldWs of this.ctx.getWebSockets()) {
        let oldAtt = null;
        try {
          oldAtt = oldWs.deserializeAttachment();
        } catch (_) {}
        if (oldAtt && oldAtt.cid === cid) {
          try {
            oldWs.serializeAttachment({ cid, player: null });
          } catch (_) {}
          try {
            oldWs.close(1000, "replaced");
          } catch (_) {}
        }
      }

      await this.reapExpiredGuestBlocks();

      const openCount = this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN).length;
      if (openCount >= MAX_CONCURRENT_PLAYERS) {
        return jsonResponse(request, 503, {
          error: "현재 동시 접속 인원이 가득 찼습니다 (최대 40명). 잠시 후 다시 접속해 주세요."
        });
      }

      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ cid, player: null });

      const delRows = this.sql.exec("SELECT k FROM diff_del").toArray().map((r) => r.k);
      const addRows = this.sql
        .exec("SELECT k, block_id FROM diff_add ORDER BY k ASC")
        .toArray()
        .map((r) => [r.k, r.block_id]);
      const chatRows = this.sql
        .exec("SELECT id, name, color, text FROM chat ORDER BY seq DESC LIMIT 25")
        .toArray()
        .reverse();

      const initPayload = {
        type: "init",
        players: this.getActivePlayers(cid),
        diff: { del: delRows, add: addRows },
        rooms: this.getRoomsSnapshot(),
        props: this.getPropsSnapshot(),
        chat: chatRows
      };
      server.send(JSON.stringify(initPayload));
      return new Response(null, { status: 101, webSocket: client });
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
      const { status, body } = await this.handleAction(
        data && typeof data === "object" ? data : {},
        null
      );
      return jsonResponse(request, status, body);
    }

    return jsonResponse(request, 404, { error: "Not found" });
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
    if (att && att.cid) {
      const hasPlayer = Boolean(att.player);
      try {
        ws.serializeAttachment({ cid: att.cid, player: null });
      } catch (_) {}
      // Only broadcast leave if no newer open socket holds the same cid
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

  async handleAction(data, ws) {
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
    if (!targetWs) {
      const found = this.findSocketByCid(cid);
      if (found) {
        targetWs = found.ws;
        targetAtt = found.att;
      }
    }
    const currentPlayer = targetAtt ? targetAtt.player : null;
    const nowSec = Date.now() / 1000;

    if (action === "join") {
      const rawName = String(data.name || "Guest").trim().slice(0, 24) || "Guest";
      const ghLogin = String(data.ghLogin || "").trim().slice(0, 40);
      const isGuest = !ghLogin;
      const canGm = !isGuest && isHuiyeolIdentity(rawName, ghLogin);
      const color = PLAYER_COLORS[hashColorIndex(cid)];
      const px = Number(data.x ?? 0.5);
      const py = Number(data.y ?? 3.0);
      const pz = Number(data.z ?? 0.5);
      const pyaw = Number(data.yaw ?? 0.0);
      const ppitch = Number(data.pitch ?? -0.06);
      if (![px, py, pz, pyaw, ppitch].every(Number.isFinite)) {
        return { status: 400, body: { error: "Invalid coords" } };
      }
      const playerObj = {
        cid,
        name: rawName,
        ghLogin,
        isGuest,
        avatarUrl: String(data.avatarUrl || "").trim().slice(0, 300),
        faceUv: String(data.faceUv || "").trim().slice(0, 120),
        isHuiyeol: canGm,
        color,
        x: px,
        y: py,
        z: pz,
        yaw: pyaw,
        pitch: ppitch,
        mode: canGm && data.mode === "creative" ? "creative" : "survival",
        flying: Boolean(canGm && data.flying),
        sitting: Boolean(data.sitting),
        smoking: Boolean(data.sitting && data.smoking)
      };
      if (targetWs) {
        targetWs.serializeAttachment({ cid, player: playerObj });
      }
      const pub = publicPlayer(playerObj);
      this.broadcast({ type: "player_join", player: pub }, cid);
      return { status: 200, body: { ok: true, player: pub } };
    }

    if (action === "move") {
      if (!currentPlayer) return { status: 404, body: { error: "Not joined" } };
      if (!this.checkRateLimit(cid, "move", 14, 1000)) {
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
      const canGm = Boolean(currentPlayer.isHuiyeol);
      const mode = canGm && data.mode === "creative" ? "creative" : "survival";
      const updated = {
        ...currentPlayer,
        x: Math.round(mx * 1000) / 1000,
        y: Math.round(my * 1000) / 1000,
        z: Math.round(mz * 1000) / 1000,
        yaw: Math.round(myaw * 1000) / 1000,
        pitch: Math.round(mpitch * 1000) / 1000,
        mode,
        flying: Boolean(canGm && mode === "creative" && data.flying),
        sitting: data.sitting !== undefined ? Boolean(data.sitting) : Boolean(currentPlayer.sitting),
        smoking: data.smoking !== undefined ? Boolean(data.smoking) : Boolean(currentPlayer.smoking)
      };
      if (targetWs) {
        targetWs.serializeAttachment({ cid, player: updated });
      }
      this.broadcast({ type: "player_move", player: publicPlayer(updated) }, cid);
      return { status: 200, body: { ok: true } };
    }

    if (RATE_LIMITED_ACTIONS.has(action) && !this.checkRateLimit(cid, "act", 25, 5000)) {
      return { status: 429, body: { error: "요청이 너무 빠릅니다. 잠시 후 다시 시도해 주세요." } };
    }

    if (action === "claim_room" || action === "claim_plot") {
      const rid = String(data.roomId ?? data.plotId ?? "");
      if (!ROOM_IDS.has(rid)) return { status: 400, body: { error: "존재하지 않는 방입니다." } };
      const actorGh = (currentPlayer ? currentPlayer.ghLogin : String(data.ghLogin || "")).trim();
      if (!actorGh) return { status: 403, body: { error: "방 배정은 GitHub 로그인 후 이용할 수 있습니다." } };
      const actorName = (currentPlayer ? currentPlayer.name : String(data.name || "")).trim().slice(0, 24);
      const actorKey = normKey(actorName);
      if (!actorKey || actorKey === "guest") {
        return { status: 400, body: { error: "GitHub 계정 정보를 확인해 주세요." } };
      }

      const cur = this.sql.exec("SELECT owner, owner_key FROM rooms WHERE id = ?", rid).toArray()[0];
      if (cur && cur.owner_key && cur.owner_key !== actorKey) {
        return { status: 403, body: { error: `ROOM ${rid}은(는) 이미 ${cur.owner}님의 개인 방입니다.` } };
      }
      const other = this.sql
        .exec("SELECT id FROM rooms WHERE id != ? AND owner_key = ?", rid, actorKey)
        .toArray()[0];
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
      const actorGh = (currentPlayer ? currentPlayer.ghLogin : String(data.ghLogin || "")).trim();
      if (!actorGh) return { status: 403, body: { error: "방 반납은 GitHub 로그인 후 이용할 수 있습니다." } };
      const actorName = (currentPlayer ? currentPlayer.name : String(data.name || "")).trim().slice(0, 24);
      const actorKey = normKey(actorName);
      const isAdmin = Boolean(currentPlayer && currentPlayer.isHuiyeol) || isHuiyeolIdentity(actorName, actorGh);

      const cur = this.sql.exec("SELECT owner, owner_key FROM rooms WHERE id = ?", rid).toArray()[0];
      if (!cur || !cur.owner_key) {
        return { status: 200, body: { ok: true, rooms: this.getRoomsSnapshot() } };
      }
      if (cur.owner_key !== actorKey && !isAdmin) {
        return { status: 403, body: { error: `${cur.owner}님 또는 관리자만 방을 반납할 수 있습니다.` } };
      }
      this.sql.exec("DELETE FROM rooms WHERE id = ?", rid);
      const roomsCopy = this.getRoomsSnapshot();
      this.broadcast({ type: "rooms_update", rooms: roomsCopy });
      return { status: 200, body: { ok: true, rooms: roomsCopy } };
    }

    if (action === "block") {
      const op = String(data.op || "");
      const bx = Number.parseInt(data.x, 10);
      const by = Number.parseInt(data.y, 10);
      const bz = Number.parseInt(data.z, 10);
      if (!Number.isInteger(bx) || !Number.isInteger(by) || !Number.isInteger(bz)) {
        return { status: 400, body: { error: "Invalid coords" } };
      }
      if (bx < WORLD_MIN_X || bx > WORLD_MAX_X || bz < WORLD_MIN_Z || bz > WORLD_MAX_Z || by < 1 || by > WORLD_MAX_Y) {
        return { status: 403, body: { error: "최하층 기반암(y=0) 또는 월드 범위를 벗어난 위치입니다." } };
      }

      const actorName = (currentPlayer ? currentPlayer.name : String(data.name || "Guest")).trim().slice(0, 24) || "Guest";
      const actorGh = (currentPlayer ? currentPlayer.ghLogin : String(data.ghLogin || "")).trim();
      const isGuest = currentPlayer ? Boolean(currentPlayer.isGuest) : !actorGh;
      const actorKey = normKey(actorName);
      const isAdmin = !isGuest && (Boolean(currentPlayer && currentPlayer.isHuiyeol) || isHuiyeolIdentity(actorName, actorGh));
      const key = `${bx},${by},${bz}`;

      if (isGuest) {
        if (isLabBuildingZone(bx, by, bz)) {
          return { status: 403, body: { error: "게스트는 연구소 외부(야외)에만 블록을 설치할 수 있습니다." } };
        }
        if (op === "del") {
          const rec = this.sql.exec("SELECT guest_cid, expires_at FROM diff_add WHERE k = ?", key).toArray()[0];
          if (!rec || !rec.guest_cid || rec.guest_cid !== cid || (rec.expires_at && rec.expires_at <= nowSec)) {
            return { status: 403, body: { error: "게스트는 본인이 설치한 블록만 삭제할 수 있습니다." } };
          }
        }
      } else if (isLabBuildingZone(bx, by, bz)) {
        const room = findRoomEditAt(bx, by, bz);
        if (!room) {
          if (op === "del") {
            const existsInAdd = this.sql.exec("SELECT 1 FROM diff_add WHERE k = ?", key).toArray().length > 0;
            if (!existsInAdd) {
              return { status: 403, body: { error: "연구소 골조(외벽·복도·계단·엘리베이터)는 부술 수 없습니다." } };
            }
          } else if (!isAdmin) {
            return { status: 403, body: { error: "연구소 공용 구역에는 블록을 설치할 수 없습니다." } };
          }
        } else {
          const info = this.sql.exec("SELECT owner, owner_key FROM rooms WHERE id = ?", room.id).toArray()[0];
          if (!info || !info.owner_key) {
            return { status: 403, body: { error: `ROOM ${room.id}은(는) 빈 방입니다. 방 안에서 C 키로 먼저 배정받으세요.` } };
          }
          if (info.owner_key !== actorKey) {
            return { status: 403, body: { error: `ROOM ${room.id}은(는) ${info.owner}님의 개인 방입니다.` } };
          }
        }
      }

      const blockId = String(data.blockId || "");
      let event = null;
      if (op === "del") {
        this.sql.exec("DELETE FROM diff_add WHERE k = ?", key);
        if (!isGuest) {
          this.sql.exec("INSERT OR IGNORE INTO diff_del (k) VALUES (?)", key);
        }
        event = { type: "block_update", cid, op: "del", x: bx, y: by, z: bz };
      } else if (op === "set" && ALLOWED_BLOCKS.has(blockId)) {
        if (isGuest) {
          const guestCount = this.sql
            .exec(
              "SELECT COUNT(*) AS c FROM diff_add WHERE guest_cid = ? AND k != ? AND (expires_at IS NULL OR expires_at > ?)",
              cid,
              key,
              nowSec
            )
            .one();
          if (guestCount && guestCount.c >= MAX_GUEST_BLOCKS_PER_CID) {
            return {
              status: 403,
              body: { error: "게스트는 최대 100개까지만 블록을 설치할 수 있습니다. (10분 후 자동 해제)" }
            };
          }
          this.sql.exec("DELETE FROM diff_del WHERE k = ?", key);
          const exp = nowSec + GUEST_BLOCK_TTL_SEC;
          this.sql.exec(
            "INSERT OR REPLACE INTO diff_add (k, block_id, guest_cid, expires_at) VALUES (?, ?, ?, ?)",
            key,
            blockId,
            cid,
            exp
          );
          await this.scheduleNextGuestAlarm();
        } else {
          this.sql.exec("DELETE FROM diff_del WHERE k = ?", key);
          this.sql.exec(
            "INSERT OR REPLACE INTO diff_add (k, block_id, guest_cid, expires_at) VALUES (?, ?, NULL, NULL)",
            key,
            blockId
          );
        }
        event = { type: "block_update", cid, op: "set", x: bx, y: by, z: bz, blockId };
      } else {
        return { status: 400, body: { error: "Invalid block op" } };
      }

      this.broadcast(event, cid);
      return { status: 200, body: { ok: true } };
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

      const actorName = (currentPlayer ? currentPlayer.name : String(data.name || "Guest")).trim().slice(0, 24) || "Guest";
      const actorGh = (currentPlayer ? currentPlayer.ghLogin : String(data.ghLogin || "")).trim();
      if (!actorGh) return { status: 403, body: { error: "가구 배치는 GitHub 로그인 후 이용할 수 있습니다." } };
      const actorKey = normKey(actorName);
      const isAdmin = Boolean(currentPlayer && currentPlayer.isHuiyeol) || isHuiyeolIdentity(actorName, actorGh);

      const pid = String(prec.id).slice(0, 48);
      const existing = this.sql.exec("SELECT owner_key FROM props WHERE id = ?", pid).toArray()[0];
      if (existing && existing.owner_key && existing.owner_key !== actorKey && !isAdmin) {
        return { status: 403, body: { error: "다른 사람의 가구는 이동할 수 없습니다." } };
      }
      const ownerKey = (existing && existing.owner_key ? existing.owner_key : actorKey).slice(0, 40);
      const saved = {
        id: pid,
        typeId: String(prec.typeId).slice(0, 32),
        x: Math.round(px * 1000) / 1000,
        y: Math.round(py * 1000) / 1000,
        z: Math.round(pz * 1000) / 1000,
        rotY: Math.round(prot * 10000) / 10000,
        ownerKey
      };
      this.sql.exec(
        "INSERT OR REPLACE INTO props (id, type_id, x, y, z, rot_y, owner_key) VALUES (?, ?, ?, ?, ?, ?, ?)",
        saved.id,
        saved.typeId,
        saved.x,
        saved.y,
        saved.z,
        saved.rotY,
        saved.ownerKey
      );
      this.broadcast({ type: "prop_upsert", cid, prop: saved }, cid);
      return { status: 200, body: { ok: true, prop: saved } };
    }

    if (action === "prop_del") {
      const pid = String(data.id || "").slice(0, 48);
      if (!pid) return { status: 400, body: { error: "Missing prop id" } };
      const actorName = (currentPlayer ? currentPlayer.name : String(data.name || "Guest")).trim().slice(0, 24) || "Guest";
      const actorGh = (currentPlayer ? currentPlayer.ghLogin : String(data.ghLogin || "")).trim();
      if (!actorGh) return { status: 403, body: { error: "가구 삭제는 GitHub 로그인 후 이용할 수 있습니다." } };
      const actorKey = normKey(actorName);
      const isAdmin = Boolean(currentPlayer && currentPlayer.isHuiyeol) || isHuiyeolIdentity(actorName, actorGh);

      const existing = this.sql.exec("SELECT owner_key FROM props WHERE id = ?", pid).toArray()[0];
      if (!existing) return { status: 200, body: { ok: true } };
      if (existing.owner_key && existing.owner_key !== actorKey && !isAdmin) {
        return { status: 403, body: { error: "다른 사람의 가구는 삭제할 수 없습니다." } };
      }
      this.sql.exec("DELETE FROM props WHERE id = ?", pid);
      this.broadcast({ type: "prop_del", cid, id: pid }, cid);
      return { status: 200, body: { ok: true } };
    }

    if (action === "door_toggle") {
      const rid = String(data.roomId || "").slice(0, 16);
      if (!rid) return { status: 400, body: { error: "Missing roomId" } };
      const isOpen = Boolean(data.isOpen);
      this.broadcast({ type: "door_toggle", cid, roomId: rid, isOpen }, cid);
      return { status: 200, body: { ok: true } };
    }

    if (action === "smoke_puff") {
      this.broadcast({ type: "smoke_puff", cid }, cid);
      return { status: 200, body: { ok: true } };
    }

    if (action === "player_attack") {
      const targetCid = String(data.targetCid || "").trim().slice(0, 64);
      if (!targetCid || targetCid === cid) return { status: 400, body: { error: "Invalid target" } };
      const damage = Math.max(1, Math.min(2, Number.parseInt(data.damage, 10) || 1));
      const fromName = currentPlayer ? currentPlayer.name : String(data.name || "Guest").slice(0, 24);
      const fromX = currentPlayer ? currentPlayer.x : Number(data.fromX || 0);
      const fromZ = currentPlayer ? currentPlayer.z : Number(data.fromZ || 0);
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
      const senderName = currentPlayer ? currentPlayer.name : String(data.name || "Guest").slice(0, 24);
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
      const canGm =
        Boolean(currentPlayer && currentPlayer.isHuiyeol) ||
        isHuiyeolIdentity(data.name || "", data.ghLogin || "");
      if (!canGm) {
        return { status: 403, body: { error: "월드 초기화는 이희열(polar2251)만 가능합니다." } };
      }
      this.sql.exec("DELETE FROM diff_del; DELETE FROM diff_add; DELETE FROM props; DELETE FROM rooms;");
      await this.ctx.storage.deleteAlarm();
      const roomsCopy = this.getRoomsSnapshot();
      this.broadcast({
        type: "world_reset",
        rooms: roomsCopy,
        by: currentPlayer ? currentPlayer.name : "이희열"
      });
      return { status: 200, body: { ok: true } };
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
    if (url.pathname === "/ws" || url.pathname === "/api/action" || url.pathname === "/api/state") {
      const stub = env.WORLD_ROOM.getByName("main-311");
      return stub.fetch(request);
    }
    return jsonResponse(request, 404, { error: "Not found" });
  }
};
