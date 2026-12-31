// Your Home Is Here — what an input means at the current aim: mining, placing, furniture, seats,
// doors, vending machines and the nearby spots that open a dialog.
//
// controls.js decides when these run; core/state.js decides whether they are allowed.

import { HOLD_DELETE_MS, MAX_PLAYER_HP } from "../data/constants.js";
import { isPersonalWorldId } from "../data/world-layout.js";
import { getActiveSlot, getPropById } from "../core/state.js";
import { canEditAt, canMutateProp } from "../core/permissions.js";
import { isFacingPoint } from "../core/physics.js";

const BLOCK_MINE_MS = 130;
const NEXT_MINE_DELAY_MS = 65;
const ELEVATOR_BUTTON_REACH = 4.5;
const PUFF_MS = 2350; // length of the smoking animation in render/effects.js
const VENDING_LABEL = "자판기: 흡연 스타일 변경 (E)";

function getHitKey(hit) {
  return `${hit.bx},${hit.by},${hit.bz}`;
}

// deps:
//   getState, dispatch, showToast(text), playSfx(kind)
//   isActive()                  false while a menu, chat or dialog takes the input
//   aim                         { getAim() -> { hit, prop, seat }, castRay() -> hit | null,
//                                 pickElevatorButton(maxDist) -> { action, dist } | null }
//   entities                    render/entities.js
//   effects                     render/effects.js
//   campus                      render/campus.js
//   setBreakProgress(hit, progress), setHoldProgress(progress | null, label)
//   renderPropActionBar(), selectInventoryBlock(blockId)
//   dialogs                     { openSamtanModal(propId), openPortalModal(), openGuestbookModal(),
//                                 openScheduleDetailModal(title, variant), openInfoBoardModal(info) }
function createInteractions(deps) {
  const {
    getState, dispatch, showToast, playSfx, isActive, aim, entities, effects, campus, dialogs,
    setBreakProgress, setHoldProgress, renderPropActionBar, selectInventoryBlock
  } = deps;
  const { isSeatOccupiedByRemote, findPropSeat, findNearestSeat } = entities;
  const isPersonalWorld = () => isPersonalWorldId(getState().currentWorldId);

  // -- Mining and hold-to-delete ------------------------------------------------------------------

  let mineButtonHeld = false;
  let nextAutoMineTs = 0;
  let hold = null; // { kind: "block", hit, … } or { kind: "prop", id, … }
  // Blocks this press must leave alone: refused ones, and mined ones that the server put back.
  const skippedBlocks = new Set();
  let lastRefusal = "";
  // PvP mode the current press began with; it is off until the player turns it on.
  let pvpEnabled = false;

  function cancelHold() {
    if (!hold) return;
    if (hold.kind === "block") setBreakProgress(null, 0);
    else entities.cancelHoldDelete();
    hold = null;
    setHoldProgress(null);
  }

  // Ends the press. Every way of losing the button must come here: release, window blur, a menu.
  function stopMining() {
    mineButtonHeld = false;
    skippedBlocks.clear();
    lastRefusal = "";
    cancelHold();
  }

  function startBlockHold(hit) {
    const key = getHitKey(hit);
    if (skippedBlocks.has(key)) return;
    const perm = canEditAt(getState(), hit.bx, hit.by, hit.bz, "del");
    if (!perm.ok) {
      // Sweeping a held button over a protected wall explains the reason once, not per block.
      skippedBlocks.add(key);
      if (perm.reason && perm.reason !== lastRefusal) showToast(perm.reason);
      lastRefusal = perm.reason;
      return;
    }
    cancelHold();
    hold = { kind: "block", hit, startTs: performance.now(), duration: BLOCK_MINE_MS, label: "꾹 눌러서 블록 제거..." };
  }

  function startMining() {
    stopMining();
    mineButtonHeld = true;
    const hit = aim.castRay();
    if (hit) startBlockHold(hit);
  }

  function startHoldDelete(propId) {
    const state = getState();
    const target = getPropById(state, propId);
    if (!target) return;
    const perm = canMutateProp(state, target, "삭제");
    if (!perm.ok) {
      if (perm.reason) showToast(perm.reason);
      return;
    }
    stopMining();
    entities.startHoldDelete(propId);
    hold = {
      kind: "prop", id: propId, startTs: performance.now(), duration: HOLD_DELETE_MS, label: `${target.def.name} 삭제 중...`
    };
  }

  function advanceBlockHold(progress, nowMs) {
    const hit = aim.castRay();
    if (!hit || getHitKey(hit) !== getHitKey(hold.hit)) {
      cancelHold();
      return;
    }
    if (progress < 1) {
      setBreakProgress(hit, progress);
      return;
    }
    skippedBlocks.add(getHitKey(hit));
    cancelHold();
    dispatch({ type: "block/mine", hit });
    nextAutoMineTs = nowMs + NEXT_MINE_DELAY_MS;
  }

  function advancePropHold(progress) {
    const { id } = hold;
    if (!getPropById(getState(), id)) {
      cancelHold();
      return;
    }
    if (progress < 1) {
      entities.setHoldDeleteProgress(progress);
      return;
    }
    cancelHold();
    dispatch({ type: "prop/remove", id });
    renderPropActionBar();
  }

  // Call every frame with the performance.now() clock.
  function update(nowMs) {
    // The held button means something else after a PvP switch, so it has to be pressed again.
    const isPvpNow = getState().pvpEnabled;
    if (isPvpNow !== pvpEnabled) {
      pvpEnabled = isPvpNow;
      stopMining();
    }
    if (!isActive()) {
      if (mineButtonHeld || hold) stopMining();
      return;
    }
    if (!hold) {
      if (!mineButtonHeld || nowMs < nextAutoMineTs) return;
      const hit = aim.castRay();
      if (hit) startBlockHold(hit);
      return;
    }
    const progress = Math.min(1, Math.max(0, (nowMs - hold.startTs) / hold.duration));
    setHoldProgress(progress, hold.label);
    if (hold.kind === "block") advanceBlockHold(progress, nowMs);
    else advancePropHold(progress);
  }

  // -- Main actions -------------------------------------------------------------------------------

  function pressElevatorButton() {
    // Elevator cars stay in the scene graph of personal worlds, where they must not react.
    if (isPersonalWorld()) return false;
    const picked = aim.pickElevatorButton(ELEVATOR_BUTTON_REACH);
    if (!picked) return false;
    const hit = aim.castRay();
    if (hit && picked.dist > hit.dist + 0.05) return false;
    const { action } = picked;
    if (action.type === "floor") dispatch({ type: "elevator/call", floor: action.floor });
    else campus.setElevatorDoorState(action.doorOp === "open", action.floor);
    return true;
  }

  function placeCarriedProp() {
    const id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    dispatch({ type: "prop/placeGrabbed", id });
    renderPropActionBar();
  }

  // Left click and the touch "mine" button.
  function primaryAction() {
    const { grabDraft } = getState();
    if (grabDraft) {
      placeCarriedProp();
      return;
    }
    if (pressElevatorButton()) return;
    const { prop } = aim.getAim();
    if (prop) {
      // Selecting only: deleting stays behind the action bar's hold button.
      dispatch({ type: "prop/select", id: prop.id });
      renderPropActionBar();
      return;
    }
    if (effects.tryUseHeldTool() || effects.tryAttackRemotePlayer()) return;
    dispatch({ type: "prop/select", id: null });
    renderPropActionBar();
    startMining();
  }

  function placeTargetBlock() {
    const slot = getActiveSlot(getState());
    if (slot.isHand) return;
    if (slot.isTool) {
      effects.tryUseHeldTool();
      return;
    }
    // The shared aim is up to 48 ms old; a quick flick needs the block under the crosshair now.
    const hit = aim.castRay();
    if (hit) dispatch({ type: "block/place", hit, nowMs: Date.now() });
  }

  // Right click.
  function secondaryAction() {
    if (getState().grabDraft) rotateActiveProp();
    else placeTargetBlock();
  }

  // Middle click.
  function pickTargetBlock() {
    const hit = aim.castRay();
    if (hit && hit.blockId) selectInventoryBlock(hit.blockId);
  }

  function undoLastEdit() {
    dispatch({ type: "block/undo", nowMs: Date.now() });
  }

  // -- Furniture and seats ------------------------------------------------------------------------

  function grabOrPlaceProp() {
    const { grabDraft, selectedPropId } = getState();
    if (grabDraft) {
      placeCarriedProp();
      return;
    }
    const { prop } = aim.getAim();
    const id = selectedPropId || (prop ? prop.id : null);
    if (!id) return;
    dispatch({ type: "prop/grab", id });
    renderPropActionBar();
  }

  function rotateActiveProp() {
    const { grabDraft, selectedPropId } = getState();
    if (grabDraft || selectedPropId) dispatch({ type: "prop/rotate" });
  }

  function deleteActiveProp() {
    const { grabDraft, selectedPropId } = getState();
    if (grabDraft) dispatch({ type: "prop/cancelGrab" });
    else startHoldDelete(selectedPropId);
    renderPropActionBar();
  }

  function toggleSit() {
    const state = getState();
    if (state.sitting) {
      dispatch({ type: "player/stand" });
      renderPropActionBar();
      return;
    }
    const selected = getPropById(state, state.selectedPropId);
    if (selected && selected.def.isDisplay) {
      dialogs.openSamtanModal(selected.id);
      return;
    }
    // The aimed seat was found a moment ago; someone may have taken it since.
    entities.consumeSeatTaken();
    const aimedSeat = aim.getAim().seat;
    const isAimedTaken = Boolean(aimedSeat) && isSeatOccupiedByRemote(aimedSeat);
    const seat =
      (selected && findPropSeat(entities.placedProps.get(selected.id))) ||
      (aimedSeat && !isAimedTaken ? aimedSeat : findNearestSeat());
    if (!seat) {
      const seatSearchHitTaken = entities.consumeSeatTaken() || isAimedTaken;
      if (seatSearchHitTaken) showToast("주변 좌석이 모두 사용 중입니다.");
      return;
    }
    dispatch({ type: "player/sit", seat, smokeLit: effects.isSmokeLit() });
    renderPropActionBar();
  }

  // -- Nearby spots -------------------------------------------------------------------------------

  // E also places blocks, so a machine takes the key only when the player stands close and faces it.
  function getNearbyVendingInteract() {
    const { player, sitting, grabDraft, placedProps } = getState();
    if (sitting || grabDraft) return null;
    const vending = { label: VENDING_LABEL, run: effects.cycleSmokeStyle };
    const pavilionVendingSpot = isPersonalWorld() ? null : campus.getPavilionVendingSpot();
    if (pavilionVendingSpot) {
      const { x, y, z } = pavilionVendingSpot;
      const isNear = Math.abs(player.y - y) < 1.6 && Math.hypot(player.x - x, player.z - z) < 1.4;
      // The spot is 0.8 m in front of the machine, so the machine itself is 0.8 m further to -z.
      if (isNear && isFacingPoint(player, x, z - 0.8, 2.4)) return vending;
    }
    for (const pr of placedProps) {
      if (pr.typeId !== "vending_machine") continue;
      if (Math.abs(player.y - pr.y) < 1.6 && isFacingPoint(player, pr.x, pr.z, 1.8)) return vending;
    }
    return null;
  }

  function drinkEspresso() {
    dispatch({
      type: "buff/activate", tier: 2, label: "에스프레소 추출! 이동속도·점프 업! (1분)", durationMs: 60000
    });
  }

  function watchAquarium() {
    // Health is local to this client and core has no healing action, so it is restored here.
    const state = getState();
    state.hp = MAX_PLAYER_HP;
    state.hpRegenSec = 0;
    playSfx("chime");
    showToast("물멍 힐링! 기분이 상쾌해졌습니다!");
  }
  const LOUNGE_ACTIONS = { espresso: drinkEspresso, aquarium: watchAquarium };
  const LOUNGE_PROPS = {
    espresso_machine: { label: "에스프레소 추출 (F)", run: drinkEspresso },
    glow_aquarium: { label: "어항 물멍 힐링 (F)", run: watchAquarium }
  };

  function openPoster({ pub, isLatest }) {
    dialogs.openInfoBoardModal({
      title: `${isLatest ? "[최신 논문] " : ""}${pub.title || "논문"}`,
      meta: `${pub.journal || ""} · ${pub.year || ""}${pub.status ? ` (${pub.status})` : ""}`,
      body: `저자: ${pub.authors || ""}`,
      link: pub.link || ""
    });
  }

  // The nearest spot the F key acts on, as { label, run }, or null.
  function getNearbySpecialInteract() {
    const { player, placedProps, grabDraft, sitting } = getState();
    if (grabDraft || sitting) return null;
    const distTo = (spot) => Math.hypot(player.x - spot.x, player.z - spot.z);
    let best = null;
    let bestDist = Infinity;
    const consider = (spot, reach, reachY, item) => {
      const dist = distTo(spot);
      if (dist >= reach || dist >= bestDist || Math.abs(player.y - spot.y) >= reachY) return;
      bestDist = dist;
      best = item;
    };

    consider(campus.getActivePortalPos(), 3.4, 2.6, {
      label: isPersonalWorld() ? "메인 / 다른 월드 포탈 열기 (F)" : "개인 월드 포탈 열기 (F)",
      run: dialogs.openPortalModal
    });
    consider(campus.getActiveGuestbookSpot(), 2.2, 1.8, {
      label: "방명록 보기 · 작성 (F)",
      run: dialogs.openGuestbookModal
    });
    if (!isPersonalWorld()) {
      campus.scheduleBoardSpots.forEach((spot) => consider(spot, 2.4, 1.8, {
        label: `${spot.title} 보기 (F)`,
        run: () => dialogs.openScheduleDetailModal(spot.title, spot.variant)
      }));
      campus.posterSpots.forEach((spot) => {
        if (!isFacingPoint(player, spot.faceX, spot.faceZ, 3.0)) return;
        consider(spot, 2.1, 1.8, {
          label: spot.isLatest ? "최신 논문 포스터 보기 (F)" : "논문 포스터 보기 (F)",
          run: () => openPoster(spot)
        });
      });
      campus.labLoungeSpots.forEach((spot) => consider(spot, 1.6, 1.8, {
        label: spot.label,
        run: LOUNGE_ACTIONS[spot.kind]
      }));
    }
    if (best) return best;
    for (const pr of placedProps) {
      const item = LOUNGE_PROPS[pr.typeId];
      if (item && distTo(pr) < 2.6 && Math.abs(player.y - pr.y) < 1.8) return item;
    }
    return null;
  }

  // -- Doors and the E / F keys -------------------------------------------------------------------

  const getAimedDoor = () => (isActive() && !getState().grabDraft ? campus.findNearestDoor() : null);
  const getAimedSeat = () => (isActive() ? aim.getAim().seat : null);

  function toggleAimedDoor() {
    const door = getAimedDoor();
    if (door) dispatch({ type: "door/toggle", roomId: door.roomId });
  }

  let lastPuffAt = -Infinity;
  function puff() {
    const now = performance.now();
    // A second press during a puff tries a smoke ring and does not start the animation again.
    if (now - lastPuffAt >= PUFF_MS) lastPuffAt = now;
    effects.triggerSmokePuff();
  }

  // E key.
  function useAction() {
    const { sitting, grabDraft } = getState();
    const isLit = effects.isSmokeLit();
    const isPuffing = isLit && performance.now() - lastPuffAt < PUFF_MS;
    const aimedDoor = getAimedDoor();
    const vendingAct = getNearbyVendingInteract();
    if ((sitting && sitting.isSmokingSeat) || isPuffing) puff();
    else if (aimedDoor) dispatch({ type: "door/toggle", roomId: aimedDoor.roomId });
    else if (vendingAct) vendingAct.run();
    else if (isLit && !grabDraft) puff();
    else placeTargetBlock();
  }

  // F key.
  function interact() {
    const special = getNearbySpecialInteract();
    if (special) special.run();
    else toggleSit();
  }

  // X key. Puts the cigarette out when no furniture is waiting for the key.
  function discard() {
    const { grabDraft, selectedPropId } = getState();
    if (effects.isSmokeLit() && !grabDraft && !selectedPropId) extinguishCigarette();
    else deleteActiveProp();
  }

  function extinguishCigarette() {
    effects.extinguishCigarette("담배를 껐습니다.", { recordAshtray: true });
  }

  return {
    update,
    stopMining,
    cancelHoldDelete: () => {
      if (hold && hold.kind === "prop") cancelHold();
    },
    startHoldDelete,
    primaryAction,
    secondaryAction,
    pickTargetBlock,
    placeTargetBlock,
    undoLastEdit,
    grabOrPlaceProp,
    rotateActiveProp,
    deleteActiveProp,
    toggleSit,
    getNearbyVendingInteract,
    getNearbySpecialInteract,
    getAimedDoor,
    getAimedSeat,
    toggleAimedDoor,
    puff,
    useAction,
    interact,
    discard,
    extinguishCigarette
  };
}

export { createInteractions };
