// Room ownership, roommate management, and personal world settings actions for WorldRoom.

import { ROOM_IDS } from "../../../shared/world-layout.js";
import { MAX_ROOMMATES_PER_ROOM } from "../lib/constants.js";
import { normKey, normalizeVisitorAccess, sanitizeVisitorText } from "../lib/auth.js";

export async function handleRoomAction(ctx) {
  const {
    action, data, verifiedIsAdmin, actorGh, actorName,
    isVerifiedOwner, matchesPersonalOwner
  } = ctx;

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

  return null;
}
