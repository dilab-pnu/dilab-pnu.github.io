// Social, presence, movement, combat, smoking, guestbook, and chat actions for WorldRoom.

import {
  ALLOWED_VEHICLES,
  SMOKE_FX_KINDS,
  MAX_GUESTBOOK_ENTRIES,
  MAX_GUESTBOOK_PER_AUTHOR,
  MAX_GUESTBOOK_MSG_LEN,
  PLAYER_COLORS,
  RATE_LIMITED_ACTIONS
} from "../lib/constants.js";
import {
  publicPlayer,
  hashColorIndex,
  sanitizeSmokeStyle,
  parseStrictNum
} from "../lib/auth.js";

export async function handleSocialAction(ctx) {
  const {
    action, data, cid, targetWs, targetAtt, currentPlayer,
    verifiedName, verifiedIsGuest, verifiedIsAdmin, actorGh, actorName,
    authorKey, isVerifiedOwner, matchesPersonalOwner
  } = ctx;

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

  if (action === "leave") {
    if (targetWs) {
      this.handleDisconnect(targetWs);
      try {
        targetWs.close(1000, "leave");
      } catch (_) {}
    }
    return { status: 200, body: { ok: true } };
  }

  return null;
}
