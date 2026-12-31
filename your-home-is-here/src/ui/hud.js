// Your Home Is Here — heads-up display: toasts, chat log, hotbar, block and furniture menus, the prop
// action bar, elevator panel, room label, minimap, look sensitivity and the frame statistics overlay.
//
// The HUD reads the core state and writes to the DOM only when a shown value changed.

import {
  BLOCKS,
  BLOCK_CATEGORIES,
  BLOCK_MAP,
  HAND_SLOT,
  MAX_PLAYER_HP,
  PEBBLE_SLOT,
  GUN_SLOT,
  VEHICLE_MAP
} from "../data/constants.js";
import { findRoomForPlayer, isPersonalWorldId } from "../data/world-layout.js";
import { getPropById } from "../core/state.js";
import { isMyOwnerKey } from "../core/permissions.js";
import { isBuffActive } from "../core/physics.js";

const TOAST_MS = 2000;
const CHAT_MAX_LINES = 24;
const SLOW_REFRESH_MS = 100;
const TAB_REFRESH_MS = 120;
const LOW_HP = 3;
const SMOKE_CARD_GUARD_MS = 500;

// Frame statistics overlay, created only for ?perf=1
const PERF_SAMPLE_FRAMES = 120;
const PERF_REFRESH_MS = 500;

const LOOK_SENSITIVITY_KEY = "yhih_look_sensitivity_v1";
const SENSITIVITY_MIN = 0.3;
const SENSITIVITY_MAX = 2.5;
const SENSITIVITY_LABELS = { mouse: "마우스 감도", touch: "터치 감도" };

const BUFF_NAMES = ["", "비타500", "비타1000", "비타맥스"];
const CAMERA_LABELS = ["시점: 1인칭", "시점: 3인칭(뒤)", "시점: 3인칭(앞)"];
const CAMERA_TOASTS = ["1인칭 시점", "3인칭 뒷모습 시점", "3인칭 앞모습 시점 (내 얼굴 보기)"];
const TOUR_STOPS = {
  lobby: { x: 0, y: 3.05, z: 15.5, yaw: 0, label: "311동 1F 정문 로비" },
  lab2f: { x: 0, y: 9.05, z: 0.0, yaw: -Math.PI * 0.5, label: "311동 2F DI Lab 중앙 복도" },
  roof: { x: 0, y: 15.05, z: 6.0, yaw: 0, label: "311동 옥상 전망대" }
};
const TOOL_SLOTS = new Map([HAND_SLOT, PEBBLE_SLOT, GUN_SLOT].map((slot) => [slot.id, slot]));

function clampSensitivity(value) {
  return Number.isFinite(value) ? Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, value)) : 1;
}

// Multipliers of the base look speed: { mouse, touch }.
function loadSensitivity() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(LOOK_SENSITIVITY_KEY) || "null");
  } catch (_) {
    saved = null; // blocked storage or a damaged value: use the defaults
  }
  return {
    mouse: clampSensitivity(saved ? Number(saved.mouse) : 1),
    touch: clampSensitivity(saved ? Number(saved.touch) : 1)
  };
}

function floorTagForY(y) {
  if (y >= 14.5) return "RF";
  return y >= 8.5 ? "2F" : "1F";
}

function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

// deps:
//   signal, timers { after, cancel }, getState, dispatch
//   previewTexById              block id -> icon canvas
//   remotePlayers               Map cid -> { data }
//   renderer, loadedChunks { size }, fxSystem { getActiveCount() }   read by the statistics overlay
//   isPlaying(), isMenuOpen(), isChatTyping()
//   releasePointer(), relockPointerIfPlaying()
//   refreshLobbyDirectoryBoard({ connected, count })
//   campus { getPlayerFloorNum(), isPlayerNearElevator(), setElevatorDoorState(isOpen) }
//   getContextRoom()            room the player stands in or aims at, or null
//   actions                     see the button handlers below
function createHud(deps) {
  const {
    signal, timers, getState, dispatch, previewTexById, remotePlayers, renderer, loadedChunks, fxSystem,
    campus, actions, isPlaying, isMenuOpen, isChatTyping, releasePointer, relockPointerIfPlaying,
    getContextRoom
  } = deps;
  const byId = (id) => document.getElementById(id);
  const on = (el, type, handler, options) => {
    if (el) el.addEventListener(type, handler, { signal, ...options });
  };
  // Blurs the button first, so a later Space or Enter in the game does not press it again.
  const toClickListener = (el, handler) => (e) => {
    e.stopPropagation();
    el.blur();
    handler();
  };
  const onClick = (el, handler) => {
    if (el) on(el, "click", toClickListener(el, handler));
  };
  // For buttons that are drawn again and again: without the signal, a listener goes away with its button.
  const onDrawnClick = (el, handler) => el.addEventListener("click", toClickListener(el, handler));
  const isPersonalWorld = () => isPersonalWorldId(getState().currentWorldId);
  const addedElements = []; // created here and not part of index.html

  // Writes text only when it changed.
  const shownText = new Map();
  function setText(el, text) {
    if (!el || shownText.get(el) === text) return;
    shownText.set(el, text);
    el.textContent = text;
  }

  // -- Toast and chat log -------------------------------------------------------------------------

  const toastBanner = byId("toast-banner");
  let toastTimer = null;
  function showToast(text) {
    toastBanner.textContent = text;
    toastBanner.classList.add("show");
    if (toastTimer !== null) timers.cancel(toastTimer);
    toastTimer = timers.after(TOAST_MS, () => {
      toastTimer = null;
      toastBanner.classList.remove("show");
    });
  }

  const chatLogEl = byId("chat-log");
  function appendChatLine(name, text, color, isSys) {
    const line = document.createElement("div");
    line.className = `chat-line${isSys ? " sys" : ""}`;
    if (!isSys) {
      const sender = document.createElement("span");
      sender.className = "chat-sender";
      sender.style.color = color || "#5eead4";
      sender.textContent = name || "Guest";
      line.appendChild(sender);
    }
    line.appendChild(document.createTextNode(String(text || "")));
    chatLogEl.appendChild(line);
    while (chatLogEl.children.length > CHAT_MAX_LINES) chatLogEl.removeChild(chatLogEl.firstChild);
    chatLogEl.scrollTop = chatLogEl.scrollHeight;
  }
  function clearChat() {
    chatLogEl.innerHTML = "";
  }

  // -- Hotbar -------------------------------------------------------------------------------------

  const hotbarEl = byId("hotbar");

  function createBlockIcon(blockId, className) {
    const icon = document.createElement("canvas");
    icon.width = 16;
    icon.height = 16;
    icon.className = className;
    const ictx = icon.getContext("2d");
    ictx.imageSmoothingEnabled = false;
    const source = previewTexById[blockId];
    if (source) ictx.drawImage(source, 0, 0, 16, 16);
    return icon;
  }

  function appendSpan(parent, className, text) {
    const el = document.createElement("span");
    el.className = className;
    el.textContent = text;
    parent.appendChild(el);
    return el;
  }

  function selectHotbarSlot(idx) {
    dispatch({ type: "hotbar/select", idx });
    highlightActiveSlot();
  }

  function highlightActiveSlot() {
    const { activeIdx } = getState().hotbar;
    hotbarEl.querySelectorAll(".hotbar-slot").forEach((el, i) => {
      el.classList.toggle("active", i === activeIdx);
      // Narrow phones scroll the hotbar; keep the active slot in view (scrollLeft only, so an
      // embedding page is never scrolled along with it).
      if (i !== activeIdx || hotbarEl.scrollWidth <= hotbarEl.clientWidth) return;
      const left = el.offsetLeft;
      const right = left + el.offsetWidth;
      if (left < hotbarEl.scrollLeft) hotbarEl.scrollLeft = Math.max(0, left - 4);
      else if (right > hotbarEl.scrollLeft + hotbarEl.clientWidth) hotbarEl.scrollLeft = right - hotbarEl.clientWidth + 4;
    });
  }

  function renderHotbar() {
    hotbarEl.innerHTML = "";
    getState().hotbar.slots.forEach((id, idx) => {
      const slot = TOOL_SLOTS.get(id) || BLOCK_MAP.get(id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hotbar-slot";
      appendSpan(btn, "hotbar-num", idx < 9 ? String(idx + 1) : idx === 9 ? "0" : "-");
      btn.appendChild(createBlockIcon(id, "hotbar-icon"));
      appendSpan(btn, "hotbar-name", slot.name);
      onDrawnClick(btn, () => selectHotbarSlot(idx));
      hotbarEl.appendChild(btn);
    });
    highlightActiveSlot();
  }

  // -- Block inventory and furniture menu ---------------------------------------------------------

  const invMenu = byId("inv-menu");
  const invMenuGrid = byId("inv-menu-grid");
  const btnHudInv = byId("btn-hud-inv");
  const propMenu = byId("prop-menu");
  const propMenuGrid = byId("prop-menu-grid");
  const btnHudProps = byId("btn-hud-props");
  let invMenuOpen = false;
  let propMenuOpen = false;
  let invCategoryFilter = "all";
  let lastConsumableUseAt = -Infinity;

  function useSmokeCard() {
    const now = performance.now();
    if (!invMenuOpen || now - lastConsumableUseAt < SMOKE_CARD_GUARD_MS) return;
    lastConsumableUseAt = now;
    setInvMenuOpen(false);
    actions.triggerSmokePuff();
    relockPointerIfPlaying();
  }

  function selectInventoryBlock(blockId) {
    dispatch({ type: "hotbar/assign", blockId });
    renderHotbar();
    setInvMenuOpen(false);
    relockPointerIfPlaying();
  }

  function renderInvMenu() {
    invMenuGrid.innerHTML = "";
    const pillRow = document.createElement("div");
    pillRow.className = "inv-cat-pills";
    [{ id: "all", name: "전체" }, ...BLOCK_CATEGORIES].forEach((cat) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = `inv-cat-pill${invCategoryFilter === cat.id ? " active" : ""}`;
      pill.textContent = cat.name;
      onDrawnClick(pill, () => {
        invCategoryFilter = cat.id;
        renderInvMenu();
      });
      pillRow.appendChild(pill);
    });
    invMenuGrid.appendChild(pillRow);

    const smokeBtn = document.createElement("button");
    smokeBtn.type = "button";
    smokeBtn.className = "inv-card";
    smokeBtn.style.borderColor = "rgba(250, 204, 21, 0.55)";
    const smokeIcon = appendSpan(smokeBtn, "", "🚬");
    smokeIcon.style.cssText = "font-size:22px;line-height:1;";
    appendSpan(smokeBtn, "inv-name", "담배");
    onDrawnClick(smokeBtn, useSmokeCard);
    invMenuGrid.appendChild(smokeBtn);

    const { slots } = getState().hotbar;
    BLOCK_CATEGORIES.forEach((cat) => {
      if (invCategoryFilter !== "all" && invCategoryFilter !== cat.id) return;
      const blocksInCat = BLOCKS.filter((blk) => !blk.hiddenInInventory && blk.cat === cat.id);
      if (blocksInCat.length === 0) return;
      const title = document.createElement("div");
      title.className = "inv-section-title";
      title.textContent = cat.name;
      invMenuGrid.appendChild(title);
      blocksInCat.forEach((blk) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `inv-card${slots.includes(blk.id) ? " active" : ""}`;
        btn.appendChild(createBlockIcon(blk.id, "inv-icon"));
        appendSpan(btn, "inv-name", blk.name);
        onDrawnClick(btn, () => selectInventoryBlock(blk.id));
        invMenuGrid.appendChild(btn);
      });
    });
  }

  function spawnPropPreview(typeId) {
    dispatch({ type: "prop/spawn", typeId });
    setPropMenuOpen(false);
    relockPointerIfPlaying();
    renderPropActionBar();
  }

  function renderPropMenu() {
    const { authState } = getState();
    propMenuGrid.innerHTML = "";
    // The Nature trophy is awarded by the admin, so other players never see it in the menu.
    const visibleProps = window.YHIHProps.PROP_CATALOG.filter((item) => item.id !== "nature_trophy" || authState.isHuiyeol);
    const catOrder = window.YHIHProps.PROP_CATEGORIES.slice();
    visibleProps.forEach((item) => {
      if (!catOrder.includes(item.cat)) catOrder.push(item.cat);
    });
    catOrder.forEach((catName) => {
      const items = visibleProps.filter((item) => item.cat === catName);
      if (items.length === 0) return;
      const title = document.createElement("div");
      title.className = "prop-section-title";
      title.textContent = catName;
      propMenuGrid.appendChild(title);
      items.forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "prop-card";
        const nm = document.createElement("span");
        nm.className = "prop-card-name";
        nm.textContent = item.name;
        const cat = document.createElement("span");
        cat.className = "prop-card-cat mono";
        cat.textContent = item.cat;
        btn.appendChild(nm);
        btn.appendChild(cat);
        onDrawnClick(btn, () => spawnPropPreview(item.id));
        propMenuGrid.appendChild(btn);
      });
    });
  }

  const canOpenMenu = () => isPlaying() && !isChatTyping() && !isMenuOpen();

  function setInvMenuOpen(open) {
    invMenuOpen = Boolean(open) && canOpenMenu();
    if (invMenuOpen) {
      setPropMenuOpen(false);
      renderInvMenu();
      releasePointer();
    }
    invMenu.classList.toggle("hidden", !invMenuOpen);
    if (btnHudInv) btnHudInv.classList.toggle("active", invMenuOpen);
  }

  function setPropMenuOpen(open) {
    propMenuOpen = Boolean(open) && canOpenMenu();
    if (propMenuOpen) {
      setInvMenuOpen(false);
      renderPropMenu();
      releasePointer();
    }
    propMenu.classList.toggle("hidden", !propMenuOpen);
    if (btnHudProps) btnHudProps.classList.toggle("active", propMenuOpen);
  }

  function closeMenus() {
    setInvMenuOpen(false);
    setPropMenuOpen(false);
  }

  function toggleInvMenu() {
    setInvMenuOpen(!invMenuOpen);
    if (!invMenuOpen) relockPointerIfPlaying();
  }
  function togglePropMenu() {
    setPropMenuOpen(!propMenuOpen);
    if (!propMenuOpen) relockPointerIfPlaying();
  }
  function closeMenusAndResume() {
    closeMenus();
    relockPointerIfPlaying();
  }
  onClick(btnHudInv, toggleInvMenu);
  onClick(btnHudProps, togglePropMenu);
  onClick(byId("btn-inv-menu-close"), closeMenusAndResume);
  onClick(byId("btn-prop-menu-close"), closeMenusAndResume);
  [invMenu, propMenu].forEach((menu) => on(menu, "click", (e) => {
    if (e.target === menu) closeMenusAndResume();
  }));

  // -- Prop action bar ----------------------------------------------------------------------------
  // Shows what the player can do right now. Buttons carry data-pact and share one set of listeners,
  // so redrawing the bar never adds listeners.

  const propActionBar = byId("prop-action-bar");
  let lastPropActionSig = "";
  let isDeletePressed = false;

  function endDeletePress() {
    isDeletePressed = false;
    actions.cancelHoldDelete();
  }

  function listPropActions() {
    const state = getState();
    const { grabDraft, sitting } = state;
    const isLit = actions.isSmokeLit();
    const items = []; // { act, label, tone } or { label } for plain text
    if (grabDraft) {
      items.push({ label: grabDraft.def.name });
      items.push({ act: "place", label: "배치 (V)", tone: "primary" });
      if (grabDraft.def.mount !== "wall") items.push({ act: "rotate", label: "회전 45° (R)" });
      items.push({ act: "cancel", label: "취소 (X)", tone: "danger" });
      return items;
    }

    const selected = getPropById(state, state.selectedPropId);
    // X puts the cigarette out only when no prop is waiting for the same key
    const extinguish = { act: "extinguish", label: selected ? "끄기" : "끄기 (X)" };
    if (sitting) {
      items.push({ label: `${sitting.label} 착석 중` });
      if (sitting.isSmokingSeat) {
        items.push({ act: "puff", label: isLit ? "한 모금 (E)" : "불 붙이기 (E)", tone: "primary" });
      } else if (isLit) {
        items.push({ act: "puff", label: "한 모금 (E)" });
      }
      items.push({ act: "sit", label: "일어나기 (F)", tone: sitting.isSmokingSeat ? "" : "primary" });
      if (isLit) items.push(extinguish);
      return items;
    }

    const special = actions.getNearbySpecialInteract();
    const door = actions.getAimedDoor();
    const seat = actions.getAimedSeat();
    const vending = door ? null : actions.getNearbyVendingInteract();
    if (special) {
      items.push({ act: "special", label: special.label, tone: "primary" });
    } else {
      if (door) {
        items.push({ act: "door", label: `${door.roomId}호 ${door.isOpen ? "문 닫기" : "문 열기"} (E)`, tone: "primary" });
      }
      if (seat && !seat.propId) items.push({ act: "sit", label: `${seat.label} 앉기 (F)`, tone: "primary" });
    }
    if (vending) items.push({ act: "vending", label: vending.label, tone: special ? "" : "primary" });
    if (selected) {
      items.push({ label: selected.def.name });
      if (selected.def.isDisplay) items.push({ act: "screen", label: "화면 보기·편집 (F)", tone: "primary" });
      if (selected.def.sittable) items.push({ act: "sit", label: "앉기 (F)", tone: "primary" });
      items.push({ act: "grab", label: "들기 (V)" });
      if (selected.def.mount !== "wall") items.push({ act: "rotate", label: "회전 (R)" });
      items.push({ act: "del", label: "꾹 눌러 삭제 (X)", tone: "danger" });
      items.push({ act: "unselect", label: "닫기" });
    }
    if (isLit) {
      items.push({ act: "puff", label: door || vending ? "한 모금" : "한 모금 (E)" });
      items.push(extinguish);
    }
    return items;
  }

  function renderPropActionBar() {
    const isHidden = !isPlaying() || propMenuOpen || invMenuOpen || isChatTyping();
    const items = isHidden ? [] : listPropActions();
    const sig = items.map((i) => `${i.act || ""}:${i.label}:${i.tone || ""}`).join("|");
    if (sig === lastPropActionSig) return;
    lastPropActionSig = sig;
    // The pressed button goes away with the redraw, and its release event with it.
    if (isDeletePressed) endDeletePress();
    propActionBar.innerHTML = "";
    propActionBar.classList.toggle("hidden", items.length === 0);
    items.forEach(({ act, label, tone }) => {
      if (!act) {
        appendSpan(propActionBar, "prop-action-lbl", label);
        return;
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `prop-act-btn${tone ? ` ${tone}` : ""}`;
      btn.setAttribute("data-pact", act);
      if (act === "del") btn.style.touchAction = "none"; // a small finger slip must not end the long press
      btn.textContent = label;
      propActionBar.appendChild(btn);
    });
  }

  const PROP_ACTION_HANDLERS = {
    place: () => actions.grabOrPlaceProp(),
    grab: () => actions.grabOrPlaceProp(),
    rotate: () => actions.rotateActiveProp(),
    cancel: () => dispatch({ type: "prop/cancelGrab" }),
    sit: () => actions.toggleSit(),
    puff: () => actions.triggerSmokePuff(),
    extinguish: () => actions.extinguishCigarette(),
    door: () => actions.toggleAimedDoor(),
    screen: () => actions.openDisplay(getState().selectedPropId),
    unselect: () => dispatch({ type: "prop/select", id: null }),
    special: () => {
      const special = actions.getNearbySpecialInteract();
      if (special) special.run();
    },
    vending: () => {
      const vending = actions.getNearbyVendingInteract();
      if (vending) vending.run();
    }
  };
  const getPressedAct = (e) => {
    const btn = e.target.closest("[data-pact]");
    return btn ? btn.getAttribute("data-pact") : "";
  };
  on(propActionBar, "click", (e) => {
    e.stopPropagation();
    const handler = PROP_ACTION_HANDLERS[getPressedAct(e)];
    if (!handler) return;
    handler();
    renderPropActionBar();
  });
  // Deleting takes a long press on the button itself.
  on(propActionBar, "pointerdown", (e) => {
    if (getPressedAct(e) !== "del") return;
    e.preventDefault();
    e.target.closest("[data-pact]").setPointerCapture(e.pointerId);
    isDeletePressed = true;
    actions.startHoldDelete(getState().selectedPropId);
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => {
    on(propActionBar, type, () => {
      if (isDeletePressed) endDeletePress();
    });
  });
  on(propActionBar, "contextmenu", (e) => e.preventDefault());

  // -- Hold-to-delete progress --------------------------------------------------------------------

  const holdDeleteWrap = byId("hold-delete-wrap");
  const holdDeleteFill = byId("hold-delete-fill");
  const holdDeleteLabel = byId("hold-delete-label");
  // progress 0..1, or null to hide the bar.
  function setHoldProgress(progress, label) {
    holdDeleteWrap.classList.toggle("hidden", progress === null);
    if (progress === null) return;
    holdDeleteFill.style.width = `${Math.round(Math.min(1, progress) * 100)}%`;
    setText(holdDeleteLabel, label);
  }

  // -- Target badge -------------------------------------------------------------------------------

  const targetBadge = byId("target-badge");
  function setTarget(hit) {
    targetBadge.classList.toggle("visible", Boolean(hit));
    if (!hit) return;
    const block = BLOCK_MAP.get(hit.blockId);
    setText(targetBadge, `${block ? block.name : hit.blockId} [${hit.bx}, ${hit.by}, ${hit.bz}]`);
  }

  // -- Elevator panel -----------------------------------------------------------------------------

  const elevatorPanel = byId("elevator-panel");
  const elevFloorDisplay = byId("elev-floor-display");
  const btnElevOpen = byId("btn-elev-open");
  const btnElevClose = byId("btn-elev-close");
  let lastElevUiSig = "";

  function updateElevatorUI() {
    const isNear = isPlaying() && !isChatTyping() && campus.isPlayerNearElevator();
    elevatorPanel.classList.toggle("hidden", !isNear);
    if (!isNear) return;
    const { elevator } = getState();
    const floor = campus.getPlayerFloorNum();
    const sig = `${floor}:${elevator.busy}:${elevator.doorOpen[floor]}`;
    if (sig === lastElevUiSig) return;
    lastElevUiSig = sig;
    const floorLabel = floor === 3 ? "RF" : `${floor}F`;
    elevFloorDisplay.textContent = elevator.busy ? `${floorLabel} (이동 중)` : floorLabel;
    elevatorPanel.querySelectorAll("[data-elev-floor]").forEach((btn) => {
      btn.classList.toggle("current", Number(btn.getAttribute("data-elev-floor")) === floor);
    });
    // The rooftop landing has no elevator door.
    const hasDoor = Object.hasOwn(elevator.doorOpen, floor);
    const isOpen = hasDoor && !elevator.busy && elevator.doorOpen[floor];
    btnElevOpen.classList.toggle("hidden", !hasDoor);
    btnElevOpen.classList.toggle("current", isOpen);
    btnElevClose.classList.toggle("hidden", !hasDoor);
    btnElevClose.classList.toggle("current", !isOpen);
  }

  elevatorPanel.querySelectorAll("[data-elev-floor]").forEach((btn) => {
    onClick(btn, () => dispatch({ type: "elevator/call", floor: Number(btn.getAttribute("data-elev-floor")) }));
  });
  onClick(btnElevOpen, () => campus.setElevatorDoorState(true));
  onClick(btnElevClose, () => campus.setElevatorDoorState(false));

  // -- Room label and claim button ----------------------------------------------------------------

  const hudRoomLabel = byId("hud-room-label");
  const btnClaimRoom = byId("btn-claim-room");

  function describePlace(player) {
    const floor = campus.getPlayerFloorNum();
    const inBuilding = player.x >= -18 && player.x <= 17 && player.z >= -13 && player.z <= 13;
    const inLobby = player.x >= -2 && player.x <= 1 && player.z >= 2 && player.z <= 12;
    const inStairwell = player.x >= -26 && player.x <= -18 && player.z >= -5 && player.z <= 5;
    const inSmokingPavilion = player.x >= -29 && player.x <= -19 && player.z >= 7 && player.z <= 16;
    if (floor === 3 && inBuilding) return "311 옥상 테라스 (RF)";
    if (campus.isPlayerNearElevator()) return `${floor}F 서쪽 엘리베이터`;
    if (inStairwell) return `${floor}F 서쪽 계단실`;
    if (inLobby) return `${floor}F 중앙 로비`;
    if (inBuilding) return `${floor}F 311 복도`;
    return inSmokingPavilion ? "흡연장" : "311 메인 월드";
  }

  function updateRoomHud() {
    const state = getState();
    const { player, roomAssignments, currentWorldId, currentWorldMeta } = state;
    btnClaimRoom.classList.toggle("hidden", isPersonalWorld());
    if (isPersonalWorld()) {
      const owner = currentWorldMeta.ownerName || currentWorldId.replace(/^home-/, "");
      setText(hudRoomLabel, `${owner}의 개인 월드 (64×64)`);
      return;
    }
    const room = findRoomForPlayer(player.x, player.y, player.z);
    const owner = room && roomAssignments[room.id] && roomAssignments[room.id].owner;
    setText(hudRoomLabel, room ? `${room.label} (${owner || "빈 방"})` : describePlace(player));

    const target = getContextRoom();
    const info = target && roomAssignments[target.id];
    const isMine = Boolean(info && info.ownerKey) && isMyOwnerKey(state, info.ownerKey);
    let label = "방 배정 (C)";
    if (target) {
      if (isMine) label = `${target.id}호 반납 (C)`;
      else if (info && info.ownerKey) label = `${target.id}호 (${info.owner})`;
      else label = `${target.id}호 배정 (C)`;
    }
    setText(btnClaimRoom, label);
    btnClaimRoom.classList.toggle("active", isMine);
  }

  onClick(btnClaimRoom, () => actions.claimRoom());

  // -- Status line and tool buttons ---------------------------------------------------------------

  const hudCoords = byId("hud-coords");
  const hudModeLabel = byId("hud-mode-label");
  const hudTimeLabel = byId("hud-time-label");
  const hudOnline = byId("hud-online");
  const hudBlockCount = byId("hud-block-count");
  const hudBuffEl = byId("hud-buff");
  const btnHudTime = byId("btn-hud-time");
  const btnToggleTime = byId("btn-toggle-time");
  const btnHudGfx = byId("btn-hud-gfx");
  const btnToggleGfx = byId("btn-toggle-gfx");
  const btnHudCam = byId("btn-hud-cam");
  const btnHudPvp = byId("btn-hud-pvp");
  const btnHudVehicle = byId("btn-hud-vehicle");
  const btnFlyDown = byId("btn-fly-down");
  const btnAdminDestroy = byId("btn-admin-destroy");
  const btnMenuAdminDestroy = byId("btn-menu-admin-destroy");
  const hudTourSection = byId("hud-tour-section");
  let multiplayerConnected = false;

  // The buttons that mirror a core value. Cheap to call often: it returns when nothing changed.
  let lastStatusSig = "";
  function updateStatusButtons() {
    const { player, pvpEnabled, vehicleId, adminDestroyMode, authState } = getState();
    const isPersonal = isPersonalWorld();
    const sig = [player.isFlying, pvpEnabled, vehicleId, adminDestroyMode, authState.isHuiyeol, isPersonal].join("|");
    if (sig === lastStatusSig) return;
    lastStatusSig = sig;
    hudModeLabel.textContent = player.isFlying ? "CREATIVE · FLY" : "CREATIVE";
    btnFlyDown.classList.toggle("hidden", !player.isFlying);
    btnHudPvp.textContent = pvpEnabled ? "PvP: ON" : "PvP: OFF";
    btnHudPvp.classList.toggle("active", pvpEnabled);
    btnHudPvp.setAttribute("aria-pressed", String(pvpEnabled));
    const vehicle = VEHICLE_MAP.get(vehicleId);
    btnHudVehicle.textContent = `${vehicle ? vehicle.name : "탈것"} (B)`;
    btnHudVehicle.classList.toggle("active", Boolean(vehicle));
    [[btnAdminDestroy, "#fda4af"], [btnMenuAdminDestroy, "#9f1239"]].forEach(([btn, idleColor]) => {
      btn.classList.toggle("hidden", !authState.isHuiyeol);
      btn.textContent = `관리자 파괴: ${adminDestroyMode ? "ON" : "OFF"}`;
      btn.style.background = adminDestroyMode ? "#9f1239" : "";
      btn.style.color = adminDestroyMode ? "#ffffff" : idleColor;
    });
    hudTourSection.classList.toggle("hidden", isPersonal);
  }

  function updateOnlineCountUI() {
    const count = remotePlayers.size + 1;
    setText(hudOnline, multiplayerConnected ? `ONLINE: ${count}명` : "ONLINE: 연결 중...");
    const refreshLobbyDirectoryBoard = () => deps.refreshLobbyDirectoryBoard({ connected: multiplayerConnected, count });
    refreshLobbyDirectoryBoard();
  }

  function setTimePhase(label) {
    hudTimeLabel.textContent = label;
    btnHudTime.textContent = `TIME: ${label}`;
    btnToggleTime.textContent = `TIME: ${label}`;
  }

  function setGraphicsLabel(quality) {
    const isLow = quality === "low";
    btnHudGfx.textContent = isLow ? "그래픽: Clean" : "그래픽: Shader";
    btnToggleGfx.textContent = isLow ? "그래픽: Clean (가벼움)" : "그래픽: Shader (픽셀 PBR)";
  }

  function setCameraMode(mode, shouldAnnounce) {
    btnHudCam.textContent = CAMERA_LABELS[mode];
    btnHudCam.classList.toggle("active", mode !== 0);
    if (shouldAnnounce) showToast(`${CAMERA_TOASTS[mode]} (F5 / K 전환)`);
  }

  onClick(btnHudTime, () => actions.advanceTimePhase());
  onClick(btnToggleTime, () => actions.advanceTimePhase());
  onClick(btnHudGfx, () => actions.toggleGraphics());
  onClick(btnToggleGfx, () => actions.toggleGraphics());
  onClick(btnHudCam, () => actions.cycleCamera());
  onClick(btnHudPvp, () => dispatch({ type: "player/togglePvp" }));
  onClick(btnHudVehicle, () => {
    if (isPlaying()) dispatch({ type: "vehicle/cycle" });
  });
  onClick(btnAdminDestroy, () => dispatch({ type: "admin/toggleDestroy" }));
  onClick(btnMenuAdminDestroy, () => dispatch({ type: "admin/toggleDestroy" }));

  hudTourSection.querySelectorAll("[data-tour-stop]").forEach((btn) => {
    on(btn, "click", () => {
      btn.blur();
      const stop = TOUR_STOPS[btn.getAttribute("data-tour-stop")];
      if (!stop || !isPlaying() || isPersonalWorld() || getState().elevator.busy) return;
      actions.leaveForTour(stop);
      dispatch({ type: "prop/cancelGrab" });
      dispatch({ type: "player/teleport", x: stop.x, y: stop.y, z: stop.z, yaw: stop.yaw, pitch: -0.05 });
      showToast(`${stop.label}로 이동했습니다.`);
    });
  });

  const btnHudTools = byId("btn-hud-tools");
  const hudToolsMenu = byId("hud-tools-menu");
  const setToolsOpen = (open) => {
    hudToolsMenu.classList.toggle("hidden", !open);
    btnHudTools.setAttribute("aria-expanded", String(open));
    btnHudTools.classList.toggle("active", open);
  };
  onClick(btnHudTools, () => setToolsOpen(hudToolsMenu.classList.contains("hidden")));
  // Buttons inside stop the event at the target, so the menu listens before they do.
  on(hudToolsMenu, "click", (e) => {
    if (e.target.closest("button")) setToolsOpen(false);
  }, { capture: true });
  on(document, "click", (e) => {
    if (!hudToolsMenu.contains(e.target)) setToolsOpen(false);
  });
  on(window, "keydown", (e) => {
    if (e.code === "Escape") setToolsOpen(false);
  });

  // -- Fullscreen ---------------------------------------------------------------------------------

  const btnHudFullscreen = byId("btn-hud-fullscreen");
  function updateFullscreenUI() {
    const isActive = Boolean(getFullscreenElement());
    btnHudFullscreen.textContent = isActive ? "전체화면 종료" : "전체화면";
    btnHudFullscreen.classList.toggle("active", isActive);
  }

  // Resolves to false when the browser has no fullscreen or refuses it.
  async function enterFullscreen() {
    if (getFullscreenElement()) return true;
    const el = document.documentElement;
    const request = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!request) return false;
    try {
      await request.call(el);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function toggleFullscreen() {
    if (getFullscreenElement()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      exit.call(document);
      return;
    }
    if (!(await enterFullscreen())) {
      showToast("이 브라우저에서는 전체화면이 제한됩니다. 홈 화면에 추가하면 전체화면으로 실행됩니다.");
    }
  }
  onClick(btnHudFullscreen, toggleFullscreen);
  on(document, "fullscreenchange", updateFullscreenUI);
  on(document, "webkitfullscreenchange", updateFullscreenUI);

  // -- Minimap and player list --------------------------------------------------------------------

  const tabOverlay = byId("tab-overlay");
  const minimapCanvas = byId("minimap-canvas");
  const tabPlayerCount = byId("tab-player-count");
  const tabPlayerList = byId("tab-player-list");
  const btnHudMap = byId("btn-hud-map");
  let tabOverlayOpen = false;
  let lastTabUiTs = 0;

  function setTabOverlayOpen(open, viaTap) {
    tabOverlayOpen = Boolean(open) && isPlaying() && !isChatTyping();
    tabOverlay.classList.toggle("hidden", !tabOverlayOpen);
    tabOverlay.classList.toggle("tap-open", Boolean(tabOverlayOpen && viaTap));
    btnHudMap.classList.toggle("active", tabOverlayOpen);
    if (tabOverlayOpen) {
      renderMinimap();
      renderTabPlayerList();
    }
  }
  onClick(btnHudMap, () => setTabOverlayOpen(!tabOverlayOpen, true));
  on(tabOverlay, "click", () => setTabOverlayOpen(false));

  function renderMinimap() {
    const { player, worldBounds } = getState();
    const ctx = minimapCanvas.getContext("2d");
    const w = minimapCanvas.width;
    const h = minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#0b1520";
    ctx.fillRect(0, 0, w, h);

    // The world is square, so the map keeps a 1:1 aspect inside the taller canvas.
    const mapSize = Math.min(w, h) - 24;
    const offX = Math.round((w - mapSize) * 0.5);
    const offY = Math.round((h - mapSize) * 0.5);
    const { minX, maxX, minZ, maxZ } = worldBounds;
    const toMapX = (wx) => offX + ((wx - minX) / (maxX - minX + 1)) * mapSize;
    const toMapY = (wz) => offY + ((wz - minZ) / (maxZ - minZ + 1)) * mapSize;
    // Fills world block range [x0, x1) x [z0, z1).
    const fillWorldRect = (color, x0, z0, x1, z1) => {
      ctx.fillStyle = color;
      ctx.fillRect(toMapX(x0), toMapY(z0), toMapX(x1) - toMapX(x0), toMapY(z1) - toMapY(z0));
    };
    const drawLabel = (text, wx, wz, color, size) => {
      ctx.fillStyle = color;
      ctx.font = `700 ${size}px 'Noto Sans KR', sans-serif`;
      ctx.fillText(text, toMapX(wx), toMapY(wz));
    };

    ctx.fillStyle = "#183328";
    ctx.fillRect(offX, offY, mapSize, mapSize);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.strokeRect(offX, offY, mapSize, mapSize);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 10px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", w * 0.5, 6);
    ctx.fillText("S", w * 0.5, h - 6);
    ctx.fillText("W", offX * 0.5, h * 0.5);
    ctx.fillText("E", w - offX * 0.5, h * 0.5);

    if (isPersonalWorld()) {
      fillWorldRect("#38bdf8", -3, 8, 4, 14); // return portal plaza
      drawLabel("포탈", 0, 11, "#042f2e", 9);
    } else {
      // Campus avenue, parking lot, west park and south garden
      fillWorldRect("#334155", -36, 20, 42, 25);
      fillWorldRect("#334155", 24, -13, 42, 14);
      fillWorldRect("#166534", -44, -14, -29, 15);
      fillWorldRect("#166534", -16, 26, 17, 41);
      fillWorldRect("#38bdf8", -39, -3, -33, 4);
      drawLabel("P 주차장", 33, 0, "#cbd5e1", 8);
      drawLabel("공원", -36.5, -8, "#cbd5e1", 8);
      drawLabel("정원", 0, 33, "#cbd5e1", 8);

      fillWorldRect("#475569", -28, -16, 21, 19); // paving around 311
      ctx.fillStyle = "#2dd4bf";
      ctx.beginPath();
      ctx.arc(toMapX(8.5), toMapY(17.5), 4.5, 0, Math.PI * 2);
      ctx.fill();
      drawLabel("포탈", 8.5, 22, "#99f6e4", 8);
      drawLabel("정문", -1, 23, "#e2e8f0", 9);
      drawLabel("북문", -1, -21, "#e2e8f0", 9);
      drawLabel("서문", -32, 0, "#e2e8f0", 9);
      drawLabel("동문", 24, 0, "#e2e8f0", 9);

      // Building 311: stairwell, body, corridor, lobby and elevator
      fillWorldRect("#94a3b8", -26, -5, -18, 6);
      fillWorldRect("#cbd5e1", -18, -13, 18, 14);
      fillWorldRect("#64748b", -18, -1, 18, 2);
      fillWorldRect("#64748b", -2, 2, 2, 14);
      fillWorldRect("#0d9488", -23, 2, -19, 5);
      ctx.textAlign = "left";
      drawLabel("311동", 20, 0.5, "#e2e8f0", 9);

      // Outdoor smoking pavilion (x -29..-19, z 7..16)
      const sx0 = toMapX(-29);
      const sy0 = toMapY(7);
      const sx1 = toMapX(-19);
      const sy1 = toMapY(16);
      ctx.fillStyle = "#78402e";
      ctx.fillRect(sx0, sy0, Math.max(4, sx1 - sx0), Math.max(4, sy1 - sy0));
      ctx.fillStyle = "#fde68a";
      ctx.font = "700 8px 'Noto Sans KR', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText("흡연장", sx0 - 3, (sy0 + sy1) * 0.5);
    }

    ctx.textAlign = "left";
    remotePlayers.forEach(({ data }) => {
      const rx = toMapX(data.x);
      const ry = toMapY(data.z);
      ctx.beginPath();
      ctx.arc(rx, ry, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = data.color || "#fbbf24";
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "#0f172a";
      ctx.stroke();
      ctx.font = "600 9.5px 'Noto Sans KR', sans-serif";
      ctx.fillStyle = "#fde68a";
      ctx.fillText(data.name || "Guest", rx + 6, ry);
    });

    // Local player arrow (the camera looks along (-sin(yaw), -cos(yaw)))
    ctx.save();
    ctx.translate(toMapX(player.x), toMapY(player.z));
    ctx.rotate(Math.atan2(-Math.cos(player.yaw), -Math.sin(player.yaw)));
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fillStyle = "#2dd4bf";
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "#042f2e";
    ctx.stroke();
    ctx.restore();

    ctx.font = "700 9.5px 'JetBrains Mono', monospace";
    ctx.fillStyle = "#99f6e4";
    ctx.textAlign = "right";
    ctx.fillText(`${Math.floor(player.x)}, ${Math.floor(player.z)}`, w - 8, h - 7);
  }

  function renderTabPlayerList() {
    const { player, authState } = getState();
    setText(tabPlayerCount, `${remotePlayers.size + 1}명`);
    tabPlayerList.innerHTML = "";
    const addRow = (data, color, isMe) => {
      const li = document.createElement("li");
      li.className = `tab-player-row${isMe ? " me" : ""}`;
      const left = document.createElement("span");
      left.className = "tab-player-name";
      const dot = document.createElement("i");
      dot.className = "tab-player-dot";
      dot.style.background = color;
      left.appendChild(dot);
      left.appendChild(document.createTextNode(`${data.isHuiyeol ? "★ " : ""}${data.name || "Guest"}${isMe ? " (나)" : ""}`));
      li.appendChild(left);
      appendSpan(li, "tab-player-loc", `${floorTagForY(data.y)} · ${Math.floor(data.x)}, ${Math.floor(data.z)}`);
      tabPlayerList.appendChild(li);
    };
    const { x, y, z } = player;
    addRow({ name: authState.name, isHuiyeol: authState.isHuiyeol, x, y, z }, "#2dd4bf", true);
    remotePlayers.forEach(({ data }) => addRow(data, data.color || "#fbbf24", false));
  }

  // -- Look sensitivity ---------------------------------------------------------------------------

  const sensitivity = loadSensitivity();

  function buildSensitivitySliders() {
    const anchor = document.querySelector("#menu-overlay .controls-disclosure");
    Object.keys(SENSITIVITY_LABELS).forEach((kind) => {
      const row = document.createElement("div");
      row.className = "face-picker-row";
      const label = document.createElement("label");
      label.className = "mono";
      label.htmlFor = `${kind}-sensitivity`;
      label.textContent = SENSITIVITY_LABELS[kind];
      const slider = document.createElement("input");
      slider.type = "range";
      slider.id = `${kind}-sensitivity`;
      slider.min = String(SENSITIVITY_MIN);
      slider.max = String(SENSITIVITY_MAX);
      slider.step = "0.1";
      slider.value = String(sensitivity[kind]);
      slider.style.cssText = "flex:1;min-width:0;min-height:44px;accent-color:#0f766e;";
      const output = document.createElement("output");
      output.className = "mono";
      output.htmlFor = slider.id;
      output.style.cssText = "min-width:44px;text-align:right;font-variant-numeric:tabular-nums;";
      const showValue = () => { output.textContent = `${Math.round(sensitivity[kind] * 100)}%`; };
      showValue();
      on(slider, "input", () => {
        sensitivity[kind] = clampSensitivity(Number(slider.value));
        showValue();
      });
      on(slider, "change", () => {
        try {
          localStorage.setItem(LOOK_SENSITIVITY_KEY, JSON.stringify(sensitivity));
        } catch (_) {
          showToast("브라우저 저장소가 차단되어 감도는 이번 접속에만 적용됩니다.");
        }
      });
      row.appendChild(label);
      row.appendChild(slider);
      row.appendChild(output);
      anchor.parentNode.insertBefore(row, anchor);
      addedElements.push(row);
    });
  }

  // -- Damage vignette ----------------------------------------------------------------------------

  const damageVignetteEl = byId("damage-vignette");
  let hurtFlash = 0;
  let lowHpPulseClock = 0;
  let shownVignette = "0";

  function flashDamage() {
    hurtFlash = 1;
  }

  function updateVignette(dt) {
    const { hp, pvpEnabled } = getState();
    hurtFlash = Math.max(0, hurtFlash - dt * 2.2);
    lowHpPulseClock += dt;
    const isLow = isPlaying() && pvpEnabled && hp <= LOW_HP && hp < MAX_PLAYER_HP;
    const lowPulse = isLow ? (0.20 + (LOW_HP - hp) * 0.08) * (0.55 + 0.45 * Math.sin(lowHpPulseClock * 4.4)) : 0;
    const strength = Math.min(0.92, Math.max(hurtFlash * 0.85, lowPulse));
    const opacity = strength > 0.01 ? strength.toFixed(3) : "0";
    if (opacity === shownVignette) return;
    shownVignette = opacity;
    damageVignetteEl.style.opacity = opacity;
  }

  // -- Frame statistics ---------------------------------------------------------------------------

  const gameShell = byId("game-shell");
  function createPerfHud() {
    const samples = new Float32Array(PERF_SAMPLE_FRAMES);
    const sorted = new Float32Array(PERF_SAMPLE_FRAMES);
    let cursor = 0;
    let filled = 0;
    let lastRefreshTs = 0;
    const el = document.createElement("div");
    el.id = "perf-hud";
    el.setAttribute("aria-hidden", "true");
    gameShell.appendChild(el);
    addedElements.push(el);

    return {
      sample(frameMs) {
        // A gap over 1s means the tab was hidden, not that a frame was slow
        if (!(frameMs > 0) || frameMs > 1000) return;
        samples[cursor] = frameMs;
        cursor = (cursor + 1) % PERF_SAMPLE_FRAMES;
        filled = Math.min(PERF_SAMPLE_FRAMES, filled + 1);
      },
      // Call after rendering, so renderer.info holds the current frame
      refresh(ts) {
        if (filled === 0 || ts - lastRefreshTs < PERF_REFRESH_MS) return;
        lastRefreshTs = ts;
        sorted.set(samples);
        const view = sorted.subarray(0, filled).sort();
        let total = 0;
        for (let i = 0; i < filled; i++) total += view[i];
        const fps = (1000 * filled) / total;
        const p95 = view[Math.ceil(filled * 0.95) - 1];
        el.textContent =
          `FPS ${fps.toFixed(1)}\n` +
          `P95 ${p95.toFixed(1)} ms\n` +
          `CALLS ${renderer.info.render.calls}\n` +
          `TRIS ${renderer.info.render.triangles}\n` +
          `CHUNKS ${loadedChunks.size}\n` +
          `FX ${fxSystem.getActiveCount()}`;
      }
    };
  }
  const perfHud = new URLSearchParams(window.location.search).get("perf") === "1" ? createPerfHud() : null;

  // -- Frame update -------------------------------------------------------------------------------

  let lastSlowTs = -Infinity;
  function update({ dt, nowMs }) {
    const { player, buffs } = getState();
    setText(hudCoords, `XYZ ${Math.floor(player.x)}, ${Math.floor(player.y)}, ${Math.floor(player.z)}`);
    updateStatusButtons();
    updateElevatorUI();
    updateVignette(dt);
    if (nowMs - lastSlowTs >= SLOW_REFRESH_MS) {
      lastSlowTs = nowMs;
      updateRoomHud();
      renderPropActionBar();
      setText(hudBlockCount, `${isPersonalWorld() ? "64×64" : "128×128"} · ${loadedChunks.size}청크`);
      const hasBuff = isBuffActive(buffs);
      hudBuffEl.classList.toggle("hidden", !hasBuff);
      if (hasBuff) setText(hudBuffEl, `${BUFF_NAMES[buffs.tier]} ${Math.ceil(buffs.remainingMs / 1000)}s`);
    }
    if (tabOverlayOpen && nowMs - lastTabUiTs >= TAB_REFRESH_MS) {
      lastTabUiTs = nowMs;
      renderMinimap();
      renderTabPlayerList();
    }
  }

  buildSensitivitySliders();
  updateFullscreenUI();
  renderHotbar();
  updateStatusButtons();

  return {
    perfHud,
    sensitivity,
    showToast,
    appendChatLine,
    clearChat,
    selectHotbarSlot,
    cycleHotbar: (step) => selectHotbarSlot(getState().hotbar.activeIdx + step),
    selectInventoryBlock,
    toggleInvMenu,
    togglePropMenu,
    closeMenus,
    closeMenusAndResume,
    isInvMenuOpen: () => invMenuOpen,
    isPropMenuOpen: () => propMenuOpen,
    setTabOverlayOpen,
    isTabOverlayOpen: () => tabOverlayOpen,
    renderPropActionBar,
    setHoldProgress,
    setTarget,
    updateRoomHud,
    updateStatusButtons,
    updateOnlineCountUI,
    setConnected: (connected) => {
      multiplayerConnected = connected;
      updateOnlineCountUI();
    },
    setTimePhase,
    setGraphicsLabel,
    setCameraMode,
    enterFullscreen,
    flashDamage,
    update,
    dispose: () => addedElements.forEach((el) => el.remove())
  };
}

export { loadSensitivity, createHud };
