// Furniture/prop upsert/delete and Building 311 door toggle actions for WorldRoom.

import {
  WORLD_MIN_X, WORLD_MAX_X,
  PERSONAL_MIN_XZ, PERSONAL_MAX_XZ, WORLD_MIN_Y, WORLD_MAX_Y,
  ROOM_IDS, findRoomInteriorAt
} from "../../../shared/world-layout.js";
import {
  ALLOWED_PROP_TYPES,
  MAX_PROPS_PER_OWNER,
  MAX_PROPS_PER_WORLD,
  MAX_SCREEN_IMAGES_PER_OWNER
} from "../lib/constants.js";
import {
  normKey,
  hashPropImageData,
  hasStoredScreenImage,
  personalVisitorDenial
} from "../lib/auth.js";

export async function handlePropAction(ctx) {
  const {
    action, data, cid, verifiedIsGuest, verifiedIsAdmin,
    actorOwnerKey, isVerifiedOwner, canEditRoom, matchesPersonalOwner
  } = ctx;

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

  return null;
}
