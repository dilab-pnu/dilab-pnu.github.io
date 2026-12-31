// Your Home Is Here — keyboard, mouse (pointer lock) and touch input, the chat field, and the switch
// between playing and the menu.
//
// Every listener is registered with deps.signal, so aborting it removes all of them at once.

import { TAP_SELECT_MAX_MOVE, TAP_SELECT_MAX_MS } from "../data/constants.js";

const MOUSE_LOOK_SPEED = 0.0022; // radians per pixel at 100 % sensitivity
const TOUCH_LOOK_SPEED = 0.0052;
const MAX_PITCH = 1.48;
const DOUBLE_TAP_MS = 280;
const JOYSTICK_RADIUS = 42;
const JOYSTICK_DEADZONE = 0.14;
const GHOST_CLICK_MS = 600; // browsers send mouse events after a touch
// Tagged lines were control messages in older clients, so players may not type them.
const CONTROL_CHAT_RE = /^\[(COIN_SEND|UNIQUE_BOUGHT|PEBBLE|VEH):/;
const MOVEMENT_KEYS = new Set([
  "Space", "KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"
]);
const ACTIVITY_EVENTS = ["keydown", "mousedown", "mousemove", "pointerdown", "touchstart", "touchmove", "wheel"];

// deps:
//   signal, canvas, startsWithTouch, getState, dispatch, postAction, showToast(text)
//   sensitivity                 { mouse, touch } multipliers, read on every move
//   canFly()
//   interactions                input/interactions.js
//   hud, modals                 ui/hud.js and ui/modals.js
//   selectPropAtScreenPoint(x, y)
//   isBlocked()                 the page waits for a reload (idle kick, outdated client)
//   hasVerifiedAccess()
//   onStart()                   the player enters or resumes
//   onMenuChange(open)
//   onActivity()                any input; feeds the idle timer
//   claimRoom(), cycleCamera(), advanceTimePhase()
function createControls(deps) {
  const {
    signal, canvas, getState, dispatch, postAction, showToast, sensitivity, canFly, interactions, hud, modals,
    selectPropAtScreenPoint, isBlocked, hasVerifiedAccess
  } = deps;
  const { toggleSit } = interactions;
  const { isAnyModalOpen, isSamtanModalOpen, closeSamtanModal } = modals;
  const byId = (id) => document.getElementById(id);
  const on = (el, type, handler, options) => {
    if (el) el.addEventListener(type, handler, { signal, ...options });
  };
  const blocking = { passive: false }; // the handler calls preventDefault()

  const menuOverlay = byId("menu-overlay");
  const crosshair = byId("crosshair");
  const gameShell = byId("game-shell");
  const touchControls = byId("touch-controls");
  const touchJoyZone = byId("touch-joy-zone");
  const touchJoyKnob = byId("touch-joy-knob");
  const btnTouchMine = byId("btn-touch-mine");
  const btnTouchPlace = byId("btn-touch-place");
  const btnTouchJump = byId("btn-touch-jump");
  const btnFlyDown = byId("btn-fly-down");
  const chatForm = byId("chat-form");
  const chatInput = byId("chat-input");
  const chatSendBtn = byId("chat-send-btn");

  let isPlaying = false;
  let isTouchDevice = Boolean(deps.startsWithTouch);

  const keys = new Set();
  let dragLook = false;
  let lastForwardTapTs = -Infinity;
  let lastSpaceTapTs = -Infinity;
  let doubleTapSprinting = false;
  // Latches a stand-up request so a quick tap (released before the next frame) still stands up.
  let standUpRequested = false;
  // The press that stood the player up must not also make them jump.
  let isJumpSpent = false;

  let joyTouchId = null;
  let lookTouchId = null;
  let lastLookX = 0;
  let lastLookY = 0;
  let lookTapStart = null; // { x, y, ts, maxMove } while the touch may still be a tap
  let touchMoveX = 0;
  let touchMoveY = 0;
  let touchSprint = false;
  let touchJumpHeld = false;
  let touchFlyDownHeld = false;
  let lastTouchTs = -Infinity;

  const isPointerLocked = () => document.pointerLockElement === canvas;

  function isChatTyping() {
    return !chatForm.classList.contains("hidden") && document.activeElement === chatInput;
  }

  // True while the player controls the character and nothing else takes the input.
  function isActive() {
    return isPlaying && !isChatTyping() && !hud.isPropMenuOpen() && !hud.isInvMenuOpen() && !isAnyModalOpen();
  }

  // -- Releasing input ----------------------------------------------------------------------------

  function resetJoystick() {
    joyTouchId = null;
    touchMoveX = 0;
    touchMoveY = 0;
    touchSprint = false;
    touchJoyKnob.style.transform = "translate(0px, 0px)";
  }

  // Drops everything that is held. The browser sends no keyup or mouseup for input that ends while
  // another window, a dialog or the menu has the focus.
  function releaseInput() {
    keys.clear();
    dragLook = false;
    doubleTapSprinting = false;
    standUpRequested = false;
    isJumpSpent = false;
    lookTouchId = null;
    lookTapStart = null;
    touchJumpHeld = false;
    touchFlyDownHeld = false;
    resetJoystick();
    [btnTouchMine, btnTouchPlace, btnTouchJump, btnFlyDown].forEach((btn) => btn.classList.remove("active"));
    interactions.stopMining();
  }

  function releasePointer() {
    releaseInput();
    if (isPointerLocked()) document.exitPointerLock();
  }

  function requestPointerLock() {
    if (isTouchDevice || isPointerLocked() || !canvas.requestPointerLock) return;
    const request = canvas.requestPointerLock();
    // Browsers refuse a new lock for about a second after Esc. The next click on the world asks again.
    if (request && request.catch) request.catch(() => {});
  }

  function relockPointerIfPlaying() {
    if (document.activeElement && !isChatTyping()) document.activeElement.blur();
    if (isActive() && !isBlocked()) requestPointerLock();
  }

  // -- Menu, start and chat -----------------------------------------------------------------------

  function updateTouchControlsUI() {
    gameShell.classList.toggle("touch-mode", isTouchDevice);
    touchControls.classList.toggle("hidden", !(isTouchDevice && isPlaying && !isChatTyping()));
  }

  function setMenuOpen(open) {
    isPlaying = !open;
    if (open) {
      dispatch({ type: "prop/select", id: null });
      hud.closeMenus();
      hud.setTabOverlayOpen(false);
      closeChatInput();
      releasePointer();
    }
    menuOverlay.classList.toggle("open", open);
    crosshair.classList.toggle("visible", !open);
    updateTouchControlsUI();
    deps.onMenuChange(open);
  }

  function startOrResumeGame() {
    if (isBlocked()) return;
    if (!hasVerifiedAccess()) {
      showToast("연구실 멤버는 GitHub, 게스트는 Google 로그인 후 입장해 주세요.");
      setMenuOpen(true);
      return;
    }
    setMenuOpen(false);
    deps.onStart();
    requestPointerLock();
  }

  function openChatInput() {
    releasePointer();
    chatForm.classList.remove("hidden");
    chatInput.focus();
    updateTouchControlsUI();
  }

  function closeChatInput() {
    chatInput.value = "";
    chatInput.blur();
    chatForm.classList.add("hidden");
    updateTouchControlsUI();
  }

  async function sendChat() {
    const text = chatInput.value.trim();
    closeChatInput();
    relockPointerIfPlaying();
    if (!text) return;
    if (CONTROL_CHAT_RE.test(text)) {
      showToast("허용되지 않은 메시지 형식입니다.");
      return;
    }
    const res = await postAction({ action: "chat", name: getState().authState.name, text });
    if (res && res.ok) return;
    const err = res ? await res.json().catch(() => null) : null;
    showToast((err && err.error) || "서버에 연결되지 않아 메시지를 보내지 못했습니다.");
  }

  on(chatForm, "submit", (e) => {
    e.preventDefault();
    sendChat();
  });
  // On phones the first tap would only close the keyboard, so the button submits on touch.
  on(chatSendBtn, "touchend", (e) => {
    e.preventDefault();
    chatForm.requestSubmit();
  }, blocking);
  on(chatInput, "blur", updateTouchControlsUI);
  on(byId("btn-touch-chat"), "click", (e) => {
    e.stopPropagation();
    if (isPlaying) openChatInput();
  });
  on(byId("btn-play"), "click", startOrResumeGame);
  on(byId("btn-hud-menu"), "click", () => setMenuOpen(true));

  // -- Mouse --------------------------------------------------------------------------------------

  // Look angles go straight into the player, so turning never waits for the next physics tick.
  function applyLook(dx, dy, speed) {
    const { player } = getState();
    player.yaw -= dx * speed;
    player.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, player.pitch - dy * speed));
  }

  on(document, "pointerlockchange", () => {
    if (isPointerLocked()) {
      // A lock is granted a moment after the request; a menu or dialog may have opened meanwhile.
      if (!isActive()) document.exitPointerLock();
    } else if (isActive() && !isTouchDevice) {
      setMenuOpen(true); // Esc while looking around
    }
  });

  on(window, "mousemove", (e) => {
    if (!isActive() || !(isPointerLocked() || dragLook)) return;
    applyLook(e.movementX, e.movementY, MOUSE_LOOK_SPEED * sensitivity.mouse);
  });

  on(canvas, "mousedown", (e) => {
    if (!isActive() || performance.now() - lastTouchTs < GHOST_CLICK_MS) return;
    requestPointerLock();
    if (e.button === 0) {
      dragLook = true;
      interactions.primaryAction();
    } else if (e.button === 1) {
      e.preventDefault(); // no autoscroll
      interactions.pickTargetBlock();
    } else if (e.button === 2) {
      interactions.secondaryAction();
    }
  });

  on(window, "mouseup", (e) => {
    if (e.button !== 0) return;
    dragLook = false;
    interactions.stopMining();
  });

  on(canvas, "contextmenu", (e) => e.preventDefault());

  on(window, "wheel", (e) => {
    if (!isActive() || e.deltaY === 0) return;
    hud.cycleHotbar(e.deltaY > 0 ? 1 : -1);
  }, { passive: true });

  // -- Touch --------------------------------------------------------------------------------------

  function activateTouchUi() {
    lastTouchTs = performance.now();
    if (isTouchDevice) return;
    isTouchDevice = true;
    updateTouchControlsUI();
  }
  on(window, "touchstart", activateTouchUi, { passive: true });

  const canTouchPlay = () => isPlaying && !isChatTyping();
  const findTouch = (e, id) => Array.from(e.changedTouches).find((t) => t.identifier === id);

  function updateJoystickFromTouch(touch) {
    const rect = touchJoyZone.getBoundingClientRect();
    let dx = touch.clientX - (rect.left + rect.width * 0.5);
    let dy = touch.clientY - (rect.top + rect.height * 0.5);
    const dist = Math.hypot(dx, dy);
    if (dist > JOYSTICK_RADIUS) {
      dx = (dx / dist) * JOYSTICK_RADIUS;
      dy = (dy / dist) * JOYSTICK_RADIUS;
    }
    touchJoyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const normX = dx / JOYSTICK_RADIUS;
    const normY = -dy / JOYSTICK_RADIUS; // dragging up moves forward
    touchMoveX = Math.abs(normX) < JOYSTICK_DEADZONE ? 0 : normX;
    touchMoveY = Math.abs(normY) < JOYSTICK_DEADZONE ? 0 : normY;
    touchSprint = dist / JOYSTICK_RADIUS > 0.84 && touchMoveY > 0.5;
  }

  on(touchJoyZone, "touchstart", (e) => {
    if (!canTouchPlay()) return;
    e.preventDefault();
    if (joyTouchId !== null) return;
    joyTouchId = e.changedTouches[0].identifier;
    updateJoystickFromTouch(e.changedTouches[0]);
  }, blocking);
  on(touchJoyZone, "touchmove", (e) => {
    if (joyTouchId === null) return;
    e.preventDefault();
    const touch = findTouch(e, joyTouchId);
    if (touch) updateJoystickFromTouch(touch);
  }, blocking);
  const endJoystick = (e) => {
    if (joyTouchId !== null && findTouch(e, joyTouchId)) resetJoystick();
  };
  on(touchJoyZone, "touchend", endJoystick);
  on(touchJoyZone, "touchcancel", endJoystick);

  on(canvas, "touchstart", (e) => {
    if (!canTouchPlay()) return;
    e.preventDefault();
    if (lookTouchId !== null) {
      lookTapStart = null;
      return;
    }
    const touch = e.changedTouches[0];
    lookTouchId = touch.identifier;
    lastLookX = touch.clientX;
    lastLookY = touch.clientY;
    // With another finger on the joystick this is looking around, never a tap.
    lookTapStart = e.touches.length === 1
      ? { x: touch.clientX, y: touch.clientY, ts: performance.now(), maxMove: 0 }
      : null;
  }, blocking);
  on(canvas, "touchmove", (e) => {
    if (!canTouchPlay() || lookTouchId === null) return;
    e.preventDefault();
    const touch = findTouch(e, lookTouchId);
    if (!touch) return;
    const { clientX, clientY } = touch;
    if (lookTapStart) {
      const moved = Math.hypot(clientX - lookTapStart.x, clientY - lookTapStart.y);
      lookTapStart.maxMove = Math.max(lookTapStart.maxMove, moved);
    }
    applyLook(clientX - lastLookX, clientY - lastLookY, TOUCH_LOOK_SPEED * sensitivity.touch);
    lastLookX = clientX;
    lastLookY = clientY;
  }, blocking);
  const endLook = (e) => {
    const touch = lookTouchId === null ? null : findTouch(e, lookTouchId);
    if (!touch) return;
    lookTouchId = null;
    const tap = lookTapStart;
    lookTapStart = null;
    // A short, still, single-finger touch picks the furniture under the finger.
    if (!tap || e.type !== "touchend" || !isActive()) return;
    if (performance.now() - tap.ts >= TAP_SELECT_MAX_MS || tap.maxMove >= TAP_SELECT_MAX_MOVE) return;
    selectPropAtScreenPoint(touch.clientX, touch.clientY);
    hud.renderPropActionBar();
  };
  on(canvas, "touchend", endLook);
  on(canvas, "touchcancel", endLook);

  function bindTouchButton(btn, onPress, onRelease) {
    on(btn, "touchstart", (e) => {
      if (!canTouchPlay()) return;
      e.preventDefault();
      btn.classList.add("active");
      onPress();
    }, blocking);
    const release = () => {
      btn.classList.remove("active");
      if (onRelease) onRelease();
    };
    on(btn, "touchend", release);
    on(btn, "touchcancel", release);
  }

  bindTouchButton(btnTouchMine, interactions.primaryAction, interactions.stopMining);
  bindTouchButton(btnTouchPlace, interactions.placeTargetBlock);
  if (btnTouchJump) {
    bindTouchButton(btnTouchJump, () => {
      touchJumpHeld = true;
      if (getState().sitting) standUpRequested = true;
      else toggleFlyOnDoubleTap();
    }, () => {
      touchJumpHeld = false;
      isJumpSpent = false;
    });
  }
  bindTouchButton(btnFlyDown, () => { touchFlyDownHeld = true; }, () => { touchFlyDownHeld = false; });

  // -- Keyboard -----------------------------------------------------------------------------------

  function toggleFlyOnDoubleTap() {
    if (!canFly()) return;
    const now = performance.now();
    if (now - lastSpaceTapTs <= DOUBLE_TAP_MS) {
      lastSpaceTapTs = -Infinity;
      dispatch({ type: "player/toggleFly" });
    } else {
      lastSpaceTapTs = now;
    }
  }

  function handleEscape(e) {
    if (modals.closeTopModal()) {
      e.preventDefault();
      return;
    }
    const { grabDraft, selectedPropId } = getState();
    if (hud.isInvMenuOpen() || hud.isPropMenuOpen()) hud.closeMenusAndResume();
    else if (hud.isTabOverlayOpen()) hud.setTabOverlayOpen(false);
    else if (grabDraft) dispatch({ type: "prop/cancelGrab" });
    else if (selectedPropId) dispatch({ type: "prop/select", id: null });
    else if (isPlaying) setMenuOpen(true);
    hud.renderPropActionBar();
  }

  // Esc is the only game key while a form field has the focus.
  function handleFieldKey(e, ae) {
    if (e.code !== "Escape") return;
    if (isChatTyping()) {
      e.preventDefault();
      closeChatInput();
      relockPointerIfPlaying();
    } else if (isSamtanModalOpen()) {
      e.preventDefault();
      ae.blur();
      closeSamtanModal();
    } else if (modals.closeTopModal()) {
      e.preventDefault();
    }
  }

  // Keys that act once per press while the world has the input.
  const PRESS_ACTIONS = {
    KeyF: interactions.interact,
    KeyV: interactions.grabOrPlaceProp,
    KeyR: interactions.rotateActiveProp,
    KeyX: interactions.discard,
    Delete: interactions.deleteActiveProp,
    KeyE: interactions.useAction,
    KeyC: () => deps.claimRoom(),
    KeyK: () => deps.cycleCamera(),
    F5: () => deps.cycleCamera(),
    KeyB: () => dispatch({ type: "vehicle/cycle" }),
    KeyP: () => modals.openPortalModal(),
    Enter: openChatInput
  };

  on(window, "keydown", (e) => {
    const ae = document.activeElement;
    if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) {
      handleFieldKey(e, ae);
      return;
    }
    const propMenuOpen = hud.isPropMenuOpen();
    const invMenuOpen = hud.isInvMenuOpen();
    const sittingSeat = getState().sitting;

    // Tab opens the player list only in free play; inside dialogs and menus it moves the focus.
    if (e.code === "Tab" && isPlaying && !isAnyModalOpen() && !propMenuOpen && !invMenuOpen) {
      e.preventDefault();
      if (!hud.isTabOverlayOpen()) hud.setTabOverlayOpen(true);
      return;
    }
    if (e.code === "Escape") {
      handleEscape(e);
      return;
    }
    if (isAnyModalOpen()) return;
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ" && isActive() && !e.repeat) {
      e.preventDefault();
      interactions.undoLastEdit();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // browser shortcuts
    if (isPlaying && e.code === "F5") e.preventDefault(); // held F5 would reload the page
    if (e.code === "KeyI" && isPlaying && !e.repeat) {
      hud.toggleInvMenu();
      return;
    }
    if (e.code === "KeyQ" && isPlaying && !e.repeat) {
      hud.togglePropMenu();
      return;
    }
    if (propMenuOpen || invMenuOpen) return;
    if (e.code === "KeyM" && !e.repeat) {
      if (isPlaying) setMenuOpen(true);
      else startOrResumeGame();
      return;
    }
    if (e.code === "KeyT" && !e.repeat) {
      deps.advanceTimePhase();
      return;
    }
    if (!isPlaying) return;

    const slotKey = /^Digit(\d)$/.exec(e.code);
    if (slotKey || e.code === "Minus") {
      hud.selectHotbarSlot(slotKey ? (Number(slotKey[1]) + 9) % 10 : 10); // 1..9, 0, -
      return;
    }
    if (Object.hasOwn(PRESS_ACTIONS, e.code)) {
      e.preventDefault();
      if (!e.repeat) PRESS_ACTIONS[e.code]();
      return;
    }
    if (MOVEMENT_KEYS.has(e.code)) e.preventDefault();
    if ((e.code === "KeyW" || e.code === "ArrowUp") && !e.repeat) {
      const now = performance.now();
      if (now - lastForwardTapTs <= DOUBLE_TAP_MS) doubleTapSprinting = true;
      lastForwardTapTs = now;
    }
    if (e.code === "Space" && !e.repeat && isPlaying && sittingSeat) standUpRequested = true;
    else if (e.code === "Space" && !e.repeat) toggleFlyOnDoubleTap();
    keys.add(e.code);
  });

  on(window, "keyup", (e) => {
    keys.delete(e.code);
    if (e.code === "Tab") hud.setTabOverlayOpen(false);
    if (e.code === "KeyX" || e.code === "Delete") interactions.cancelHoldDelete();
    if (e.code === "Space") isJumpSpent = false;
    if (!keys.has("KeyW") && !keys.has("ArrowUp")) doubleTapSprinting = false;
  });

  on(window, "blur", () => {
    releaseInput();
    hud.closeMenus();
    hud.setTabOverlayOpen(false);
  });

  ACTIVITY_EVENTS.forEach((type) => on(window, type, deps.onActivity, { passive: true }));

  // -- Per-frame input ----------------------------------------------------------------------------

  const IDLE_INPUT = Object.freeze({ forward: 0, strafe: 0, sprint: false, jump: false, descend: false });
  const toAxis = (value) => Math.max(-1, Math.min(1, value));

  // Input for the physics ticks of this frame. Shift sprints on foot and descends in flight.
  function readInput(flyingActive) {
    if (!isActive()) return IDLE_INPUT;
    const sittingSeat = getState().sitting;
    const jumpPressed = keys.has("Space") || touchJumpHeld;
    if (sittingSeat) {
      if (jumpPressed || standUpRequested) {
        standUpRequested = false;
        toggleSit();
        isJumpSpent = jumpPressed;
      }
      return IDLE_INPUT;
    }
    standUpRequested = false;

    let forward = touchMoveY;
    let strafe = touchMoveX;
    if (keys.has("KeyW") || keys.has("ArrowUp")) forward += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) forward -= 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) strafe -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) strafe += 1;
    const isShiftHeld = keys.has("ShiftLeft") || keys.has("ShiftRight");
    const isForwardSprint = forward > 0 && (doubleTapSprinting || touchSprint);
    return {
      forward: toAxis(forward),
      strafe: toAxis(strafe),
      sprint: isForwardSprint || (!flyingActive && isShiftHeld),
      jump: jumpPressed && !isJumpSpent,
      descend: flyingActive && (isShiftHeld || touchFlyDownHeld)
    };
  }

  updateTouchControlsUI();

  return {
    isPlaying: () => isPlaying,
    isActive,
    isChatTyping,
    isMenuOpen: () => menuOverlay.classList.contains("open"),
    setMenuOpen,
    startOrResumeGame,
    releaseInput,
    releasePointer,
    relockPointerIfPlaying,
    readInput
  };
}

export { createControls };
