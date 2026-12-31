// World reset and snapshot list/restore admin actions for WorldRoom.

import { parseStrictNum } from "../lib/auth.js";

export async function handleAdminAction(ctx) {
  const {
    action, data, verifiedIsAdmin, actorName,
    authorKey, matchesPersonalOwner
  } = ctx;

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

  return null;
}
