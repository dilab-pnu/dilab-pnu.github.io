// Voxel block placement/deletion and admin undo_actor actions for WorldRoom.

import {
  WORLD_MIN_X, WORLD_MAX_X,
  PERSONAL_MIN_XZ, PERSONAL_MAX_XZ, WORLD_MIN_Y, WORLD_MAX_Y,
  isPublicSpaceBuffer, findRoomEditAt, blockZoneOf
} from "../../../shared/world-layout.js";
import {
  GUEST_BLOCK_TTL_SEC,
  MAX_GUEST_BLOCKS_PER_CID,
  MAX_ROOFTOP_BLOCKS_PER_MEMBER,
  MAX_OUTDOOR_BLOCKS_PER_MEMBER,
  UNDO_FULL_SYNC_THRESHOLD,
  ALLOWED_BLOCKS
} from "../lib/constants.js";
import {
  normKey,
  parseStrictNum,
  personalVisitorDenial
} from "../lib/auth.js";

export async function handleBlockAction(ctx) {
  const {
    action, data, cid, verifiedOwnerKey, verifiedIsGuest, verifiedIsAdmin,
    authorKey, canEditRoom, matchesPersonalOwner, nowSec
  } = ctx;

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

  return null;
}
