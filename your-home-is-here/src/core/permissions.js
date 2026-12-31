// Your Home Is Here — who may edit what. Mirrors the worker's rules so the client can refuse early;
// the worker still has the final say on every edit.
//
// Every state-first export reads the state and changes nothing. The rules themselves are the inner
// functions of bindPermissions, which share one snapshot of the state's identity and world.

import {
  WORLD_MIN_Y,
  findRoomEditAt,
  findRoomInteriorAt,
  isLabBuildingZone,
  isPersonalWorldId,
  isPublicSpaceBuffer,
  isRooftopTerrace,
  normalizeVisitorAccess
} from "../data/world-layout.js";
import { getWorldQuery } from "./world-data.js";

const VACANT_ROOM = Object.freeze({ owner: "", ownerKey: "" });

function normKey(s) {
  return String(s || "").replace(/[\s_-]+/g, "").toLowerCase();
}

// Admin rights come only from the server's verified flag, never from a display name or login.
function isAdminIdentity(_name, _ghLogin, serverVerifiedAdmin) {
  return Boolean(serverVerifiedAdmin);
}

// Ownership follows the signed-in account. Empty when not signed in.
function getOwnerKey(authState) {
  return normKey(authState.ghLogin || authState.guestOwnerKey);
}

function getPersonalWorldId(authState) {
  const account = !authState.isGuest && authState.ghLogin ? authState.ghLogin : authState.guestOwnerKey;
  const slug = normKey(account).replace(/[^a-z0-9]/g, "").slice(0, 32) || authState.guestHomeSlug;
  return slug ? `home-${slug}` : "";
}

function getRoomOccupantNames(info) {
  if (!info || !info.ownerKey) return [];
  const names = [info.owner || info.ownerKey];
  if (Array.isArray(info.roommates)) {
    info.roommates.forEach((rm) => names.push(rm.memberName || rm.memberKey || "룸메이트"));
  }
  return names;
}

// macOS and iOS can deliver Hangul as decomposed (NFD) jamo, so compare in composed form.
function isResetConfirmed(typed, worldId) {
  if (typeof typed !== "string") return false;
  const answer = typed.normalize("NFC").trim().toLowerCase();
  return answer !== "" && (answer === worldId || answer === "초기화");
}

function bindPermissions(state) {
  const { authState, adminDestroyMode, currentWorldId, currentWorldMeta, roomAssignments } = state;
  const { getBaseBlockAt } = getWorldQuery(state.world);

  function isPersonalWorld() {
    return isPersonalWorldId(currentWorldId);
  }

  function isMyOwnerKey(ownerKey) {
    const ok = normKey(ownerKey);
    return Boolean(ok) && ok === getOwnerKey(authState);
  }

  function isRoomMember(info) {
    if (!info) return false;
    if (isMyOwnerKey(info.ownerKey)) return true;
    return Array.isArray(info.roommates) && info.roommates.some((rm) => isMyOwnerKey(rm.memberKey));
  }

  function isMyPersonalWorld() {
    if (!isPersonalWorld()) return false;
    if (authState.isHuiyeol) return true;
    if (isMyOwnerKey(currentWorldMeta.ownerKey || currentWorldId.replace(/^home-/, ""))) return true;
    return currentWorldId === getPersonalWorldId(authState);
  }

  // Lab GitHub members (not guests) count as members for the "members" visitor tier.
  function canVisitorBuildHere() {
    const access = normalizeVisitorAccess(currentWorldMeta.visitorAccess, currentWorldMeta.allowVisitors);
    if (access === "all") return { ok: true };
    if (access === "members" && authState.ghLogin && !authState.isGuest) return { ok: true };
    if (access === "members") return { ok: false, reason: "이 개인 월드는 연구실 GitHub 멤버만 함께 건축할 수 있습니다." };
    return { ok: false, reason: "이 개인 월드는 현재 구경 모드입니다. (주인이 방문자 건축을 켜면 가능)" };
  }

  // Members always sync prop edits. Guests sync only inside personal worlds, where the server
  // keeps their props; in the main world a guest's furniture stays local to the browser.
  function canSyncPropEdits() {
    return !authState.isGuest || isPersonalWorld();
  }

  function canEditAt(bx, by, bz, op) {
    const adminCanDestroy = Boolean(authState.isHuiyeol && adminDestroyMode);
    if (by <= WORLD_MIN_Y) {
      return { ok: false, reason: "최하층 기반암은 부술 수 없습니다." };
    }
    if (isPersonalWorld()) {
      if (op === "del" && bx >= -3 && bx <= 3 && bz >= 8 && bz <= 13 && by >= 2 && by <= 3 && !adminCanDestroy) {
        return { ok: false, reason: "귀환 포탈 광장은 부술 수 없습니다." };
      }
      if (isMyPersonalWorld()) return { ok: true };
      return canVisitorBuildHere();
    }
    // Main world: every pre-built structure and the terrain itself is protected.
    if (op === "del" && getBaseBlockAt(bx, by, bz) !== null && !adminCanDestroy) {
      return {
        ok: false,
        reason: authState.isHuiyeol
          ? "안전 잠금: 상단 [관리자 파괴: OFF]를 ON으로 켜야 기본 구조물·가로등·지형을 부술 수 있습니다."
          : "기본 연구실·공원·주차장·가로등 구조물은 부술 수 없습니다. (직접 설치한 블록만 삭제 가능)"
      };
    }
    if (op !== "del" && !adminCanDestroy && isPublicSpaceBuffer(bx, by, bz)) {
      return {
        ok: false,
        reason: authState.isHuiyeol
          ? "안전 잠금: [관리자 파괴: ON] 상태에서만 공용 도로·광장·흡연장·포탈 주변에 블록을 둘 수 있습니다."
          : "공용 도로·광장·흡연장·포탈과 그 가장자리 1칸에는 블록을 설치할 수 없습니다."
      };
    }
    if (isRooftopTerrace(bx, by, bz) || !isLabBuildingZone(bx, by, bz)) return { ok: true };

    const room = findRoomEditAt(bx, by, bz);
    if (!room) {
      if (adminCanDestroy) return { ok: true };
      return {
        ok: false,
        reason: authState.isHuiyeol
          ? "안전 잠금: [관리자 파괴: ON] 상태에서만 311동 공용 골조를 편집할 수 있습니다."
          : op === "del"
          ? "311동 공용 구역·골조는 부술 수 없습니다."
          : "311동 공용 구역에는 블록을 설치할 수 없습니다."
      };
    }
    const info = roomAssignments[room.id] || VACANT_ROOM;
    if (!info.ownerKey) {
      if (authState.isHuiyeol) return { ok: true };
      return { ok: false, reason: `ROOM ${room.id}은(는) 빈 방입니다. 방을 배정받은 뒤 편집할 수 있습니다.` };
    }
    if (!isRoomMember(info) && !adminCanDestroy) {
      return { ok: false, reason: `ROOM ${room.id}은(는) ${info.owner}님의 개인 방입니다.` };
    }
    return { ok: true };
  }

  function canEditPropAt(px, py, pz) {
    if (authState.isHuiyeol) return { ok: true };
    if (isPersonalWorld()) {
      if (isMyPersonalWorld()) return { ok: true };
      return canVisitorBuildHere();
    }
    if (authState.isGuest) {
      return { ok: false, reason: "게스트는 개인 월드에서만 가구를 배치할 수 있습니다." };
    }
    const insideRoom = findRoomInteriorAt(px, py, pz);
    if (insideRoom) {
      const info = roomAssignments[insideRoom.id] || VACANT_ROOM;
      if (!info.ownerKey) {
        return { ok: false, reason: `ROOM ${insideRoom.id}은(는) 빈 방입니다. 방을 배정받은 뒤 편집할 수 있습니다.` };
      }
      if (!isRoomMember(info)) {
        return { ok: false, reason: `ROOM ${insideRoom.id}은(는) ${info.owner}님의 개인 방입니다.` };
      }
    }
    return { ok: true };
  }

  // Moving, rotating or deleting an existing prop. `verb` completes the refusal message.
  function canMutateProp(target, verb) {
    if (!target) return { ok: false, reason: "" };
    if (authState.isHuiyeol || isMyPersonalWorld()) return { ok: true };
    const notMine = Boolean(target.ownerKey) && !isMyOwnerKey(target.ownerKey);
    const refusal = { ok: false, reason: `다른 사람의 가구는 ${verb || "수정"}할 수 없습니다.` };
    if (isPersonalWorld()) {
      const vp = canVisitorBuildHere();
      if (!vp.ok) return vp;
      return notMine ? refusal : { ok: true };
    }
    const room = findRoomInteriorAt(target.x, target.y, target.z);
    if (!room) return notMine ? refusal : { ok: true };
    // Inside a room its owner and roommates manage every prop, whoever placed it.
    const info = roomAssignments[room.id] || VACANT_ROOM;
    if (!info.ownerKey) {
      return { ok: false, reason: `ROOM ${room.id}은(는) 빈 방입니다. 방을 배정받은 뒤 편집할 수 있습니다.` };
    }
    if (!isRoomMember(info)) {
      return { ok: false, reason: `ROOM ${room.id}은(는) ${info.owner}님의 개인 방입니다.` };
    }
    return { ok: true };
  }

  return {
    isPersonalWorld,
    isMyOwnerKey,
    isRoomMember,
    isMyPersonalWorld,
    canVisitorBuildHere,
    canSyncPropEdits,
    canEditAt,
    canEditPropAt,
    canMutateProp
  };
}

const isPersonalWorld = (state) => isPersonalWorldId(state.currentWorldId);
const isMyOwnerKey = (state, ownerKey) => bindPermissions(state).isMyOwnerKey(ownerKey);
const isRoomMember = (state, info) => bindPermissions(state).isRoomMember(info);
const isMyPersonalWorld = (state) => bindPermissions(state).isMyPersonalWorld();
const canVisitorBuildHere = (state) => bindPermissions(state).canVisitorBuildHere();
const canSyncPropEdits = (state) => bindPermissions(state).canSyncPropEdits();
const canEditAt = (state, bx, by, bz, op) => bindPermissions(state).canEditAt(bx, by, bz, op);
const canEditPropAt = (state, px, py, pz) => bindPermissions(state).canEditPropAt(px, py, pz);
const canMutateProp = (state, target, verb) => bindPermissions(state).canMutateProp(target, verb);

export {
  normKey,
  isAdminIdentity,
  getOwnerKey,
  getPersonalWorldId,
  getRoomOccupantNames,
  isResetConfirmed,
  isPersonalWorld,
  isMyOwnerKey,
  isRoomMember,
  isMyPersonalWorld,
  canVisitorBuildHere,
  canSyncPropEdits,
  canEditAt,
  canEditPropAt,
  canMutateProp
};
