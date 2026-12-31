// Player input. Kart: keyboard, on-screen pads and drag steering. Quick draw: hold-to-fast-forward.
const SCROLL_KEYS = new Set(["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const DRAG_DEAD_PX = 8;
const DRAG_RANGE_PX = 64; // travel beyond the dead zone that reaches full lock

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

const isSecondaryClick = (e) => e.pointerType === "mouse" && e.button !== 0;

/** isDriving(): countdown or race in progress. onUseItem fires once per press of Space / E. */
export function createKartInput({ canvas, root, isDriving, onUseItem }) {
  const listeners = createListeners();
  const held = new Set();
  const steerPad = root.querySelector(".race-steer-pad");
  const steerButtons = [...steerPad.querySelectorAll("[data-arcade-key]")];
  const pedals = [...root.querySelectorAll(".race-pedal-pad [data-arcade-key]")];
  const state = { steer: 0, brake: false, drift: false };
  let dragPointer = null;
  let dragStartX = 0;
  let dragSteer = 0;
  let padPointer = null;
  let padCenterX = 0;
  let padSteer = 0;

  const anyHeld = (...codes) => codes.some((code) => held.has(code));

  function setPadSteer(steer) {
    padSteer = steer;
    const pressed = steer < 0 ? "ArrowLeft" : steer > 0 ? "ArrowRight" : "";
    steerButtons.forEach((btn) => btn.classList.toggle("is-pressed", btn.getAttribute("data-arcade-key") === pressed));
  }

  function clear() {
    held.clear();
    dragPointer = null;
    dragSteer = 0;
    padPointer = null;
    setPadSteer(0);
    pedals.forEach((pad) => pad.classList.remove("is-pressed"));
  }

  // In the lobby and inside dialogs Space must keep activating the focused control
  function isSpaceForControls() {
    const el = document.activeElement;
    return !isDriving() || Boolean(el && el.closest('[role="dialog"]'));
  }

  listeners.on(window, "keydown", (e) => {
    if (isTyping() || (e.code === "Space" && isSpaceForControls())) return;
    if (SCROLL_KEYS.has(e.code)) e.preventDefault();
    // Auto-repeat after a blur would otherwise look like a new press and arm the rocket start
    if (e.repeat) return;
    held.add(e.code);
    if (e.code === "Space" || e.code === "KeyE") onUseItem();
  });
  // Not gated by focus: a key released after focus moved into a field must not stay held
  listeners.on(window, "keyup", (e) => held.delete(e.code));
  listeners.on(window, "blur", clear);

  // One captured pointer for both arrows, so a thumb can slide from left to right without lifting
  const steerFromPad = (e) => setPadSteer(e.clientX < padCenterX ? -1 : 1);
  listeners.on(steerPad, "pointerdown", (e) => {
    if (isSecondaryClick(e)) return;
    e.preventDefault();
    const { left, width } = steerPad.getBoundingClientRect();
    padCenterX = left + width / 2;
    // The newest finger wins: a second thumb may press before the first one lifts
    padPointer = e.pointerId;
    steerPad.setPointerCapture(e.pointerId);
    steerFromPad(e);
  });
  listeners.on(steerPad, "pointermove", (e) => {
    if (e.pointerId === padPointer) steerFromPad(e);
  });
  ["pointerup", "pointercancel"].forEach((type) =>
    listeners.on(steerPad, type, (e) => {
      if (e.pointerId !== padPointer) return;
      padPointer = null;
      setPadSteer(0);
    })
  );

  pedals.forEach((pad) => {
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
    if (dragPointer !== null || isSecondaryClick(e)) return;
    dragPointer = e.pointerId;
    dragStartX = e.clientX;
    dragSteer = 0;
    // Keeps the release event coming when a mouse drag leaves the window
    canvas.setPointerCapture(e.pointerId);
  });
  listeners.on(window, "pointermove", (e) => {
    if (e.pointerId !== dragPointer) return;
    const dx = e.clientX - dragStartX;
    // Measured from the edge of the dead zone, so steering starts at 0 instead of jumping
    dragSteer = Math.sign(dx) * Math.max(0, Math.min(1, (Math.abs(dx) - DRAG_DEAD_PX) / DRAG_RANGE_PX));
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
      state.steer = Math.max(-1, Math.min(1, keySteer + padSteer + dragSteer));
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
