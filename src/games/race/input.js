// Player input. Kart: keyboard, on-screen pads and drag steering. Quick draw: hold-to-fast-forward.
const SCROLL_KEYS = new Set(["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const DRAG_DEAD_PX = 8;
const DRAG_FULL_PX = 72;

function isTyping() {
  const el = document.activeElement;
  return Boolean(el) && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable);
}

/** Collects listeners so one call removes them all. */
export function createListeners() {
  const bound = [];
  return {
    on(target, type, handler, options) {
      if (!target) return;
      target.addEventListener(type, handler, options);
      bound.push([target, type, handler, options]);
    },
    dispose() {
      bound.forEach(([target, type, handler, options]) => target.removeEventListener(type, handler, options));
      bound.length = 0;
    }
  };
}

/** onUseItem fires once per press of Space / E. */
export function createKartInput({ canvas, root, onUseItem }) {
  const listeners = createListeners();
  const held = new Set();
  const pads = [...root.querySelectorAll("[data-arcade-key]")];
  const state = { steer: 0, brake: false, drift: false };
  let dragPointer = null;
  let dragStartX = 0;
  let dragSteer = 0;

  const anyHeld = (...codes) => codes.some((code) => held.has(code));

  function clear() {
    held.clear();
    dragPointer = null;
    dragSteer = 0;
    pads.forEach((pad) => pad.classList.remove("is-pressed"));
  }

  listeners.on(window, "keydown", (e) => {
    if (isTyping()) return;
    if (SCROLL_KEYS.has(e.code)) e.preventDefault();
    held.add(e.code);
    if (!e.repeat && (e.code === "Space" || e.code === "KeyE")) onUseItem();
  });
  // Not gated by focus: a key released after focus moved into a field must not stay held
  listeners.on(window, "keyup", (e) => held.delete(e.code));
  listeners.on(window, "blur", clear);

  pads.forEach((pad) => {
    const code = pad.getAttribute("data-arcade-key");
    const release = () => {
      held.delete(code);
      pad.classList.remove("is-pressed");
    };
    listeners.on(pad, "pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      held.add(code);
      pad.classList.add("is-pressed");
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((type) => listeners.on(pad, type, release));
  });

  // Tracked by pointer id so steering works while other fingers hold the pads
  listeners.on(canvas, "pointerdown", (e) => {
    if (dragPointer !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
    dragPointer = e.pointerId;
    dragStartX = e.clientX;
    dragSteer = 0;
    // Keeps the release event coming when a mouse drag leaves the window
    canvas.setPointerCapture(e.pointerId);
  });
  listeners.on(window, "pointermove", (e) => {
    if (e.pointerId !== dragPointer) return;
    const dx = e.clientX - dragStartX;
    dragSteer = Math.abs(dx) < DRAG_DEAD_PX ? 0 : Math.max(-1, Math.min(1, dx / DRAG_FULL_PX));
  });
  ["pointerup", "pointercancel"].forEach((type) =>
    listeners.on(window, type, (e) => {
      if (e.pointerId !== dragPointer) return;
      dragPointer = null;
      dragSteer = 0;
    })
  );

  return {
    /** Current input for tickArcade(); the same object is reused. */
    read() {
      const keySteer = (anyHeld("KeyD", "ArrowRight") ? 1 : 0) - (anyHeld("KeyA", "ArrowLeft") ? 1 : 0);
      state.steer = Math.max(-1, Math.min(1, keySteer + dragSteer));
      state.brake = anyHeld("KeyS", "ArrowDown");
      state.drift = anyHeld("ShiftLeft", "ShiftRight");
      return state;
    },
    isAccelHeld: () => anyHeld("Space", "KeyW", "ArrowUp"),
    clear,
    dispose() {
      clear();
      listeners.dispose();
    }
  };
}

/** Space or the on-screen button fast-forwards while held. isBusy(): countdown or race in progress. */
export function createDrawInput({ button, isBusy, onFastForward }) {
  const listeners = createListeners();
  const isSpace = (e) => e.code === "Space" || e.key === " ";
  const release = () => onFastForward(false);

  listeners.on(window, "keydown", (e) => {
    if (!isSpace(e) || isTyping()) return;
    const onControl = document.activeElement && ["BUTTON", "A"].includes(document.activeElement.tagName);
    if (isBusy()) {
      e.preventDefault();
      onFastForward(true);
    } else if (!onControl) {
      // Focused buttons keep their native Space activation; elsewhere Space must not scroll the page
      e.preventDefault();
    }
  });
  listeners.on(window, "keyup", (e) => {
    if (isSpace(e)) release();
  });
  listeners.on(window, "blur", release);
  listeners.on(button, "pointerdown", () => onFastForward(true));
  ["pointerup", "pointercancel", "pointerleave"].forEach((type) => listeners.on(button, type, release));

  return { clear: release, dispose: listeners.dispose };
}
