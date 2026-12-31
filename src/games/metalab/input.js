// MetaLab input: keyboard, pointer lock, touch look, D-pad and HUD action buttons.
// Turns DOM events into per-tick movement samples plus callbacks. Knows nothing about rules, UI or network.

const LOOK_SPEED = Object.freeze({ LOCKED: 0.0024, MOUSE_DRAG: 0.0045, TOUCH_DRAG: 0.0055 });
const TAP_MAX_MOVE = 10;
const OVERVIEW_TAP_MAX_MOVE = 8;

const clampUnit = (v) => Math.max(-1, Math.min(1, v));
const isTextField = (el) => Boolean(el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/**
 * handlers:
 *   isOverview() isEditorOpen() isBlocked()           current view / modal state
 *   handleTerminalKey(e) handleEscape()               return true when the key was consumed
 *   look(dYaw, dPitch) orbit(dx, dy) zoom(deltaY)
 *   interact() whistle() throwCompanion() dropAll() toggleEditor() triggerOverviewPick(clientX, clientY)
 */
export function createMetalabInput({ canvas, viewportEl, jumpBtn, sprintBtn, handlers, defer }) {
  const doc = canvas.ownerDocument;
  const win = doc.defaultView;
  const { triggerOverviewPick } = handlers;

  const listeners = new AbortController();
  defer(() => listeners.abort());
  const on = (target, type, fn, options) => {
    if (target) target.addEventListener(type, fn, { ...options, signal: listeners.signal });
  };

  const keys = Object.create(null);
  const padPointers = new Map(); // pointerId -> { btn, x, z }
  let jumpLatched = false;
  let sprintToggled = false;
  let pointerLocked = false;
  let lookPointer = null; // { id, x, y, moved }

  function setSprint(active) {
    sprintToggled = active;
    if (!sprintBtn) return;
    sprintBtn.classList.toggle("pressed", active);
    sprintBtn.setAttribute("aria-pressed", String(active));
  }

  function releasePad(pointerId, btn) {
    const held = padPointers.get(pointerId);
    if (!held || held.btn !== btn) return;
    padPointers.delete(pointerId);
    const stillHeld = [...padPointers.values()].some((p) => p.btn === btn);
    if (!stillHeld) btn.classList.remove("pressed");
  }

  function clear() {
    Object.keys(keys).forEach((code) => delete keys[code]);
    padPointers.forEach(({ btn }) => btn.classList.remove("pressed"));
    padPointers.clear();
    jumpLatched = false;
    lookPointer = null;
    setSprint(false);
  }

  /** Movement for one simulation tick. Consumes the jump latch, so call it once per tick. */
  function sample() {
    let padX = 0;
    let padZ = 0;
    padPointers.forEach((p) => {
      padX += p.x;
      padZ += p.z;
    });
    const held = (...codes) => (codes.some((code) => keys[code]) ? 1 : 0);
    const move = {
      forward: clampUnit(held("KeyW", "ArrowUp") - held("KeyS", "ArrowDown") - padZ),
      right: clampUnit(held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft") + padX),
      sprint: Boolean(held("ShiftLeft", "ShiftRight")) || sprintToggled,
      jump: jumpLatched || Boolean(keys.Space)
    };
    jumpLatched = false;
    return move;
  }

  function unlockPointer() {
    if (doc.pointerLockElement === canvas) doc.exitPointerLock();
  }

  function requestPointerLock() {
    if (!canvas.requestPointerLock) return;
    // Browsers refuse a re-lock right after Escape; the next click simply tries again.
    const pending = canvas.requestPointerLock();
    if (pending && typeof pending.catch === "function") pending.catch(() => {});
  }

  // -------------------------------------------------------------------------
  // Canvas pointer
  // -------------------------------------------------------------------------
  on(doc, "pointerlockchange", () => {
    pointerLocked = doc.pointerLockElement === canvas;
  });

  on(canvas, "pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;

    // Give the keyboard back to the game, and drop text selections whose handles would hijack touch drags.
    const focused = doc.activeElement;
    if (focused && focused !== canvas && typeof focused.blur === "function") focused.blur();
    const selection = win.getSelection();
    if (selection && selection.rangeCount > 0) selection.removeAllRanges();

    if (e.pointerType === "mouse" && !handlers.isOverview() && !handlers.isEditorOpen()) {
      if (pointerLocked) {
        handlers.interact();
        return;
      }
      requestPointerLock();
    }
    if (lookPointer) return;
    lookPointer = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {
      // The pointer may already be gone; window listeners still see the drag.
    }
  });

  on(win, "pointermove", (e) => {
    if (!lookPointer || e.pointerId !== lookPointer.id) return;
    const dx = e.clientX - lookPointer.x;
    const dy = e.clientY - lookPointer.y;
    lookPointer.x = e.clientX;
    lookPointer.y = e.clientY;
    lookPointer.moved += Math.hypot(dx, dy);
    if (handlers.isOverview()) {
      handlers.orbit(dx, dy);
    } else if (!pointerLocked) {
      const speed = e.pointerType === "mouse" ? LOOK_SPEED.MOUSE_DRAG : LOOK_SPEED.TOUCH_DRAG;
      handlers.look(-dx * speed, -dy * speed);
    }
  });

  function onPointerEnd(e) {
    if (!lookPointer || e.pointerId !== lookPointer.id) return;
    const { moved } = lookPointer;
    lookPointer = null;
    if (e.type !== "pointerup" || handlers.isEditorOpen()) return;
    const wasOverviewTap = handlers.isOverview() && moved < OVERVIEW_TAP_MAX_MOVE;
    const wasTouchTap = !handlers.isOverview() && e.pointerType !== "mouse" && moved < TAP_MAX_MOVE;
    if (wasOverviewTap) triggerOverviewPick(e.clientX, e.clientY);
    else if (wasTouchTap) handlers.interact();
  }
  on(win, "pointerup", onPointerEnd);
  on(win, "pointercancel", onPointerEnd);

  on(win, "mousemove", (e) => {
    if (!pointerLocked || handlers.isOverview()) return;
    handlers.look(-(e.movementX || 0) * LOOK_SPEED.LOCKED, -(e.movementY || 0) * LOOK_SPEED.LOCKED);
  });

  on(
    canvas,
    "wheel",
    (e) => {
      if (!handlers.isOverview()) return;
      e.preventDefault();
      handlers.zoom(e.deltaY);
    },
    { passive: false }
  );

  // -------------------------------------------------------------------------
  // Keyboard
  // -------------------------------------------------------------------------
  const KEY_ACTIONS = {
    KeyE: handlers.interact,
    KeyR: handlers.whistle,
    KeyF: handlers.throwCompanion,
    KeyQ: handlers.dropAll,
    KeyB: handlers.toggleEditor
  };

  on(win, "keydown", (e) => {
    if (handlers.handleTerminalKey(e)) return;
    if (e.code === "Escape" && handlers.handleEscape()) {
      e.preventDefault();
      return;
    }
    const focused = doc.activeElement;
    if (handlers.isBlocked() || isTextField(focused)) return;

    keys[e.code] = true;
    if (e.code === "Space" && !handlers.isOverview()) {
      // Space would otherwise click whichever HUD button still has focus.
      e.preventDefault();
      if (focused && focused.tagName === "BUTTON") focused.blur();
      jumpLatched = true;
    } else if (KEY_ACTIONS[e.code] && !e.repeat) {
      KEY_ACTIONS[e.code]();
    }
  });
  on(win, "keyup", (e) => {
    delete keys[e.code];
  });
  on(win, "blur", clear);

  // -------------------------------------------------------------------------
  // HUD buttons
  // -------------------------------------------------------------------------
  const bindClick = (id, action) => {
    const btn = doc.getElementById(id);
    on(btn, "click", () => {
      btn.blur();
      action();
    });
  };
  bindClick("pg-interact-btn", handlers.interact);
  bindClick("pg-whistle-btn", handlers.whistle);
  bindClick("pg-throw-btn", handlers.throwCompanion);
  bindClick("pg-drop-btn", handlers.dropAll);

  doc.querySelectorAll("[data-dpad]").forEach((btn) => {
    const [x, z] = String(btn.getAttribute("data-dpad")).split(",").map(Number);
    on(btn, "pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      padPointers.set(e.pointerId, { btn, x, z });
      btn.classList.add("pressed");
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((type) => {
      on(btn, type, (e) => releasePad(e.pointerId, btn));
    });
  });

  on(jumpBtn, "pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    jumpLatched = true;
    jumpBtn.classList.add("pressed");
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((type) => {
    on(jumpBtn, type, () => jumpBtn.classList.remove("pressed"));
  });
  // detail 0 means keyboard or assistive technology, which sends no pointerdown.
  on(jumpBtn, "click", (e) => {
    if (e.detail === 0) jumpLatched = true;
  });
  on(sprintBtn, "click", () => {
    sprintBtn.blur();
    setSprint(!sprintToggled);
  });

  // Long presses must not open the selection or context menu over the game.
  const preventOutsideFields = (e) => {
    if (!isTextField(e.target)) e.preventDefault();
  };
  on(viewportEl, "selectstart", preventOutsideFields);
  on(viewportEl, "contextmenu", preventOutsideFields);
  canvas.style.touchAction = "none";

  return {
    sample,
    clear,
    unlockPointer,
    isPointerLocked: () => pointerLocked
  };
}
