// MetaLab HUD: prompts, radar, dream modal, terminal overlay, touch buttons, screen viewer and booth editor.
// Owns the DOM only. Rules and network results come in through `actions` (wired in index.js).

import {
  BOOTH_IDS,
  BOOTH_LIMITS,
  PARTITION_Z,
  TERMINAL_SCRIPTS,
  getBoothCenter,
  resolveBoothAccent
} from "./data.js";

const TERMINAL_TIMING = Object.freeze({ FIRST_LINE: 80, LINE_GAP: 320, HOLD: 340, DOUBLE_PRESS: 450 });
const RADAR_SCALE = 2.6; // px per meter

/** Boot/exit text overlay. Runs on its own clock so a hidden tab can pause it. */
function createTerminal({ overlayEl, logEl }) {
  let run = null; // { steps, next, elapsed, startedAt, timer, onDone }
  let hintEl = null;
  let lastPressAt = -Infinity;

  function scheduleNext() {
    const current = run;
    const step = current.steps[current.next];
    current.startedAt = performance.now();
    current.timer = setTimeout(() => {
      current.timer = null;
      current.elapsed = step.at;
      current.next += 1;
      step.show();
      if (run === current && current.next < current.steps.length) scheduleNext();
    }, Math.max(0, step.at - current.elapsed));
  }

  function hide() {
    clearTimeout(run.timer);
    run = null;
    overlayEl.classList.remove("active");
    overlayEl.setAttribute("aria-hidden", "true");
  }

  function finish() {
    if (!run) return;
    const { onDone } = run;
    hide();
    if (onDone) onDone();
  }

  function start(kind, onDone) {
    finish();
    if (!overlayEl || !logEl) {
      if (onDone) onDone();
      return;
    }
    const linesEl = document.createElement("div");
    linesEl.className = "matrix-lines";
    hintEl = document.createElement("div");
    hintEl.className = "matrix-skip-hint";
    hintEl.textContent = "Double press to skip";
    logEl.replaceChildren(linesEl, hintEl);
    overlayEl.classList.add("active");
    overlayEl.setAttribute("aria-hidden", "false");
    lastPressAt = -Infinity;

    const lines = TERMINAL_SCRIPTS[kind];
    const steps = lines.map((text, i) => ({
      at: TERMINAL_TIMING.FIRST_LINE + i * TERMINAL_TIMING.LINE_GAP,
      show() {
        const line = document.createElement("div");
        line.className = i === lines.length - 1 ? "matrix-line highlight" : "matrix-line";
        line.textContent = text;
        linesEl.appendChild(line);
      }
    }));
    steps.push({
      at: TERMINAL_TIMING.FIRST_LINE + lines.length * TERMINAL_TIMING.LINE_GAP + TERMINAL_TIMING.HOLD,
      show: finish
    });
    run = { steps, next: 0, elapsed: 0, startedAt: 0, timer: null, onDone };
    if (!document.hidden) scheduleNext();
  }

  function press() {
    if (!run) return;
    const now = performance.now();
    if (now - lastPressAt <= TERMINAL_TIMING.DOUBLE_PRESS) {
      finish();
      return;
    }
    lastPressAt = now;
    hintEl.textContent = "Press once more to skip · Double press to skip";
  }

  return {
    start,
    press,
    /** Swallows every key while the overlay is up; Space, Enter and Escape count toward the double press. */
    handleKey(e) {
      if (!run) return false;
      if (["Space", "Enter", "Escape"].includes(e.code)) {
        e.preventDefault();
        if (!e.repeat) press();
      }
      return true;
    },
    pause() {
      if (!run || run.timer === null) return;
      clearTimeout(run.timer);
      run.timer = null;
      run.elapsed += performance.now() - run.startedAt;
    },
    resume() {
      if (run && run.timer === null) scheduleNext();
    },
    /** Stops without running onDone. */
    cancel() {
      if (run) hide();
    }
  };
}

/**
 * actions:
 *   overlayOpened()                                     a modal took over: release keys and pointer lock
 *   confirmWake() declineWake() reenterFirstPerson() toggleOverview() toggleQuality()
 *   requestEditor(open) switchBooth(boothId) getEditorModel(boothId)
 *   placeItem(boothId, item) removeLastItem(boothId) applyScreen(boothId, meta) saveBooth(boothId)
 *   retryLoads() linkMember(memberName)
 */
export function createMetalabUi({ canvas, engine, reg, props, getState, stations, isTouch, actions, defer }) {
  const viewportEl = canvas.parentElement;
  const byId = (id) => document.getElementById(id);
  // Booth editor and screen viewer copy follow the site language.
  const L = (koText, enText) => (getState().lang === "ko" ? koText : enText);

  let disposed = false;
  let mode = "firstPerson";
  const listeners = new AbortController();
  defer(() => {
    disposed = true;
    listeners.abort();
  });
  const on = (target, type, fn) => {
    if (target) target.addEventListener(type, fn, { signal: listeners.signal });
  };
  const onClick = (btn, fn) =>
    on(btn, "click", () => {
      btn.blur(); // keep Space and Enter for the game
      fn();
    });
  const addElement = (parent, tag, className, id) => {
    const node = document.createElement(tag);
    node.className = className;
    if (id) node.id = id;
    if (tag === "button") node.type = "button";
    parent.appendChild(node);
    defer(() => node.remove());
    return node;
  };
  const boothLabel = (boothId) => {
    const st = stations.find((s) => s.id === boothId);
    return st ? L(st.shortKo, st.shortEn) : boothId.toUpperCase();
  };

  // -------------------------------------------------------------------------
  // HUD
  // -------------------------------------------------------------------------
  const badgeEl = byId("pg-pikmin-badge");
  const promptEl = byId("pg-interact-prompt");
  const crosshairEl = byId("pg-fp-crosshair");
  const gfxBtn = byId("pg-gfx-toggle");
  const fpToggleBtn = byId("pg-fp-toggle");
  const dioramaBtn = byId("pg-diorama-btn");
  let squadCount = 0;
  let promptText = "";

  const editorToggleBtn = addElement(
    viewportEl.querySelector(".pg-hud-topleft") || viewportEl,
    "button",
    "pg-hud-btn",
    "pg-booth-edit-btn"
  );

  const actionsDock = viewportEl.querySelector(".pg-hud-actions");
  let jumpBtn = null;
  let sprintBtn = null;
  if (isTouch && actionsDock) {
    jumpBtn = addElement(actionsDock, "button", "dpad-btn action-pill", "pg-jump-btn");
    sprintBtn = addElement(actionsDock, "button", "dpad-btn action-pill", "pg-sprint-btn");
    sprintBtn.setAttribute("aria-pressed", "false");
  }

  function syncHudLabels() {
    if (badgeEl) badgeEl.textContent = L(`동료 ${squadCount}명`, `Squad: ${squadCount}`);
    if (gfxBtn) {
      gfxBtn.textContent =
        engine.getGraphicsQuality() === "low" ? L("그래픽: 가벼움", "GFX: Light") : L("그래픽: PBR", "GFX: PBR");
    }
    const isOverview = mode === "overview";
    if (fpToggleBtn) {
      fpToggleBtn.style.display = isOverview ? "" : "none";
      fpToggleBtn.textContent = L("1인칭으로 복귀", "Return to 1st-Person");
    }
    if (dioramaBtn) {
      dioramaBtn.textContent = isOverview
        ? L("시점: 1인칭 복귀", "View: 1st-Person")
        : L("상공 디오라마 뷰", "Diorama Overview");
    }
    editorToggleBtn.textContent = L("부스 꾸미기(B)", "Decorate(B)");
    if (jumpBtn) jumpBtn.textContent = L("점프", "Jump");
    if (sprintBtn) sprintBtn.textContent = L("질주", "Sprint");
  }

  function syncCrosshair() {
    if (crosshairEl) crosshairEl.classList.toggle("active", mode === "firstPerson" && !editorOpen && !isBlocking());
  }

  // The prompt is an aria-live region: rewriting the same text every frame costs layout and repeats announcements.
  function setPrompt(text) {
    if (!promptEl || text === promptText) return;
    promptText = text;
    promptEl.textContent = text;
    promptEl.classList.toggle("visible", Boolean(text));
  }

  const narrowScreen = window.matchMedia("(max-width: 860px)");
  function updatePrompt({ pointerLocked, doorOpen, nearPi, playerZ }) {
    let text = "";
    if (mode === "firstPerson" && !editorOpen && !isBlocking()) {
      if (!pointerLocked && !isTouch && !narrowScreen.matches) {
        text = L(
          "화면을 클릭하여 1인칭 탐험 시작 · [B] 부스 꾸미기 · [Tab] 연구실 HUD",
          "Click to lock mouse (1st-Person) · [B] Decorate · [Tab] Lab HUD"
        );
      } else if (!doorOpen && Math.abs(playerZ - PARTITION_Z) < 4.5) {
        text = L("[E / 클릭] 유리 자동문 열고 DI Lab 입장", "[E / Click] Open Glass Door & Enter DI Lab");
      } else if (nearPi) {
        text = L("[E / 클릭] 강준희 교수님과 대화하기", "[E / Click] Talk to Prof. Kang");
      }
    }
    setPrompt(text);
  }

  onClick(gfxBtn, () => {
    actions.toggleQuality();
    syncHudLabels();
  });
  onClick(fpToggleBtn, () => actions.reenterFirstPerson());
  onClick(dioramaBtn, () => {
    const pop = byId("pg-meta-settings-pop");
    if (pop) pop.classList.remove("open");
    const settingsBtn = byId("pg-meta-settings-btn");
    if (settingsBtn) settingsBtn.setAttribute("aria-expanded", "false");
    actions.toggleOverview();
  });
  onClick(editorToggleBtn, () => actions.requestEditor(!editorOpen));

  // -------------------------------------------------------------------------
  // Radar
  // -------------------------------------------------------------------------
  const radarEl = byId("pg-minimap");
  const radarCtx = radarEl ? radarEl.getContext("2d") : null;
  const radarBooths = BOOTH_IDS.map((id) => {
    const { x, z } = getBoothCenter(id);
    return { x, z, accent: resolveBoothAccent(id, stations) };
  });

  function drawRadar(player) {
    if (!radarCtx) return;
    const { width: w, height: h } = radarEl;
    const cx = w * 0.5;
    const cy = h * 0.5;
    radarCtx.clearRect(0, 0, w, h);
    radarCtx.save();
    radarCtx.beginPath();
    radarCtx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    radarCtx.clip();
    radarCtx.fillStyle = "rgba(15, 23, 42, 0.86)";
    radarCtx.fillRect(0, 0, w, h);
    radarBooths.forEach(({ x, z, accent }) => {
      radarCtx.fillStyle = accent;
      radarCtx.beginPath();
      radarCtx.arc(cx + (x - player.x) * RADAR_SCALE, cy + (z - player.z) * RADAR_SCALE, 4.5, 0, Math.PI * 2);
      radarCtx.fill();
    });
    radarCtx.translate(cx, cy);
    radarCtx.rotate(-player.yaw);
    radarCtx.fillStyle = "#38bdf8";
    radarCtx.beginPath();
    radarCtx.moveTo(0, -7);
    radarCtx.lineTo(-5, 6);
    radarCtx.lineTo(5, 6);
    radarCtx.closePath();
    radarCtx.fill();
    radarCtx.restore();
  }

  // -------------------------------------------------------------------------
  // Terminal, dream modal, context-loss notice
  // -------------------------------------------------------------------------
  const terminalEl = byId("pg-matrix-overlay");
  const terminal = createTerminal({ overlayEl: terminalEl, logEl: byId("pg-matrix-log") });
  defer(() => terminal.cancel());
  on(terminalEl, "pointerdown", () => terminal.press());

  const dreamEl = byId("pg-dream-modal");
  const isDreamOpen = () => Boolean(dreamEl && dreamEl.classList.contains("open"));
  function setDreamOpen(open) {
    if (!dreamEl) return;
    if (open) actions.overlayOpened();
    dreamEl.classList.toggle("open", open);
    dreamEl.setAttribute("aria-hidden", String(!open));
    syncCrosshair();
  }
  onClick(byId("pg-dream-yes"), () => {
    setDreamOpen(false);
    actions.confirmWake();
  });
  onClick(byId("pg-dream-no"), () => {
    setDreamOpen(false);
    actions.declineWake();
  });

  // Reuses the prompt pill so the exit button stays visible and clickable.
  const contextNoticeEl = addElement(viewportEl, "div", "pg-interact-prompt");
  contextNoticeEl.setAttribute("role", "alert");
  contextNoticeEl.style.bottom = "50%";
  function setContextLost(lost) {
    contextNoticeEl.textContent = lost
      ? L(
          "그래픽 연결이 끊겨 화면을 복구하는 중입니다. 계속 멈춰 있으면 나갔다가 다시 들어와 주세요.",
          "The graphics connection was lost and is being restored. If it stays frozen, exit and enter again."
        )
      : "";
    contextNoticeEl.classList.toggle("visible", lost);
  }

  // -------------------------------------------------------------------------
  // Full-size Samtanbyme viewer
  // -------------------------------------------------------------------------
  const viewerEl = addElement(viewportEl, "div", "pg-samtan-viewer", "pg-samtan-viewer");
  viewerEl.style.display = "none";
  viewerEl.innerHTML = `
      <div class="pg-sv-card">
        <div class="pg-sv-head">
          <strong id="pg-sv-title" class="pg-sv-title">${L("삼탠바이미 디스플레이", "Samtanbyme Display")}</strong>
          <button type="button" id="pg-sv-close" class="pg-hud-btn">${L("닫기", "Close")}</button>
        </div>
        <img id="pg-sv-img" class="pg-sv-img" style="display:none;" alt="${L("삼탠바이미 화면 이미지", "Samtanbyme screen image")}">
        <div id="pg-sv-text" class="pg-sv-text"></div>
      </div>
    `;
  const viewerTitle = viewerEl.querySelector("#pg-sv-title");
  const viewerImg = viewerEl.querySelector("#pg-sv-img");
  const viewerText = viewerEl.querySelector("#pg-sv-text");
  const isViewerOpen = () => viewerEl.style.display === "flex";
  const isBlocking = () => isDreamOpen() || isViewerOpen();

  function openScreenViewer(item) {
    const meta = item.meta || item;
    actions.overlayOpened();
    viewerTitle.textContent = meta.screenTitle || L("삼탠바이미 디스플레이", "Samtanbyme Display");
    if (props && props.isAllowedScreenImageUrl(meta.screenImage)) {
      viewerImg.src = meta.screenImage;
      viewerImg.style.display = "block";
    } else {
      viewerImg.removeAttribute("src");
      viewerImg.style.display = "none";
    }
    viewerText.textContent =
      meta.screenText ||
      (meta.screenImage
        ? ""
        : L(
            "아직 등록된 글이나 사진이 없습니다. 담당자는 B키(부스 꾸미기)에서 화면을 편집할 수 있습니다.",
            "No text or photo yet. The booth owner can edit this screen with B (Decorate Booth)."
          ));
    viewerEl.style.display = "flex";
    syncCrosshair();
  }
  function closeScreenViewer() {
    viewerEl.style.display = "none";
    syncCrosshair();
  }
  onClick(viewerEl.querySelector("#pg-sv-close"), closeScreenViewer);
  on(viewerEl, "click", (e) => {
    if (e.target === viewerEl) closeScreenViewer();
  });

  // -------------------------------------------------------------------------
  // Booth editor
  // -------------------------------------------------------------------------
  let editorOpen = false;
  let activeBoothId = BOOTH_IDS[0];
  let nearbyBoothId = activeBoothId;
  let selectedPropId = "samtanbyme";
  let placeRotY = 0;
  let pendingScreenImage = "";
  let screenDraftDirty = false; // typed or attached, but not applied to a placed screen yet
  let noticeAction = null;

  const editorEl = addElement(viewportEl, "div", "pg-booth-editor", "pg-booth-editor");
  editorEl.style.display = "none";
  const rosterCount = engine.getRoster().length;
  editorEl.innerHTML = `
      <div class="pg-be-head">
        <strong id="pg-be-title" class="pg-be-title">${L("부스 꾸미기", "Decorate Booth")}</strong>
        <button type="button" id="pg-be-close" class="pg-be-close" aria-label="${L("닫기", "Close")}">✕</button>
      </div>
      <div id="pg-be-status" class="pg-be-status" role="status"></div>
      <button type="button" id="pg-be-notice-btn" class="pg-hud-btn pg-be-btn-sm pg-be-secondary" style="display:none;width:100%;margin-bottom:8px;"></button>
      <div id="pg-be-target" class="pg-be-link-wrap" role="status" style="display:none;">
        <div id="pg-be-target-text" class="pg-be-link-note"></div>
        <button type="button" id="pg-be-target-btn" class="pg-hud-btn pg-be-btn-sm pg-be-secondary" style="width:100%;"></button>
      </div>
      <div id="pg-be-link-wrap" class="pg-be-link-wrap" style="display:none;">
        <div class="pg-be-link-note">${L(
          `공식 연구실 명단(${rosterCount}명)에서 본인 이름을 1회 연동하면 담당 부스를 바로 꾸밀 수 있습니다.`,
          `Link your name once from the official lab roster (${rosterCount} members) to decorate your booth.`
        )}</div>
        <div class="pg-be-row">
          <select id="pg-be-link-select" class="pg-be-field" aria-label="${L("본인 이름", "Your name")}"></select>
          <button type="button" id="pg-be-link-btn" class="pg-hud-btn pg-be-primary">${L("본인 연동", "Link Me")}</button>
        </div>
      </div>
      <div id="pg-be-controls" style="display:none;">
        <select id="pg-be-select" class="pg-be-field" style="width:100%;margin-bottom:8px;" aria-label="${L("배치할 가구", "Furniture to place")}"></select>
        <div id="pg-be-screen-box" class="pg-be-screen-box">
          <div class="pg-be-section-lbl">${L("삼탠바이미 화면 (글 · 사진)", "Samtanbyme Screen (Text · Photo)")}</div>
          <input type="text" id="pg-be-stitle" maxlength="80" placeholder="${L("제목 (예: 연구 소개 / 포스터)", "Title (e.g. Research intro / Poster)")}" class="pg-be-field">
          <textarea id="pg-be-stext" rows="2" maxlength="500" placeholder="${L("화면에 표시할 글 입력...", "Text to show on the screen...")}" class="pg-be-field" style="resize:vertical;"></textarea>
          <div class="pg-be-row">
            <label class="pg-hud-btn pg-be-btn-sm" style="flex:1;cursor:pointer;">
              ${L("사진 올리기", "Upload Photo")}
              <input type="file" id="pg-be-sfile" accept="image/*" style="display:none;">
            </label>
            <button type="button" id="pg-be-sclearimg" class="pg-hud-btn pg-be-btn-sm">${L("사진 지우기", "Remove Photo")}</button>
          </div>
          <div id="pg-be-simg-status" class="pg-be-hint">${L("첨부 사진 없음 (텍스트 모드)", "No photo attached (text mode)")}</div>
          <button type="button" id="pg-be-sapply" class="pg-hud-btn pg-be-btn-sm pg-be-secondary" style="width:100%;">${L("배치된 삼탠바이미 화면에 반영", "Apply to Placed Samtanbyme")}</button>
        </div>
        <div class="pg-be-row" style="flex-wrap:wrap;margin-bottom:8px;">
          <button type="button" id="pg-be-add" class="pg-hud-btn pg-be-btn-sm" style="flex:1;">${L("+ 현재 위치 배치", "+ Place Here")}</button>
          <button type="button" id="pg-be-rot" class="pg-hud-btn pg-be-btn-sm">${L("회전 90°", "Rotate 90°")}</button>
          <button type="button" id="pg-be-undo" class="pg-hud-btn pg-be-btn-sm">${L("마지막 삭제", "Remove Last")}</button>
        </div>
        <button type="button" id="pg-be-save" class="pg-hud-btn pg-be-primary" style="width:100%;">${L("서버에 영구 저장", "Save to Server")}</button>
      </div>
    `;
  const part = (id) => editorEl.querySelector(`#pg-be-${id}`);
  const titleEl = part("title");
  const statusEl = part("status");
  const noticeBtn = part("notice-btn");
  const targetEl = part("target");
  const targetText = part("target-text");
  const targetBtn = part("target-btn");
  const linkWrap = part("link-wrap");
  const linkSelect = part("link-select");
  const linkBtn = part("link-btn");
  const controlsEl = part("controls");
  const paletteSelect = part("select");
  const screenBox = part("screen-box");
  const screenTitleInput = part("stitle");
  const screenTextInput = part("stext");
  const screenFileInput = part("sfile");
  const screenImageStatus = part("simg-status");
  const saveBtn = part("save");

  const activeItems = () => actions.getEditorModel(activeBoothId).booth.items;

  function fillPalette() {
    const furniture = reg.listProps({ tag: "furniture" });
    const group = document.createElement("optgroup");
    group.label = `${L("연구실 가구 · 삼탠바이미", "Lab Furniture · Samtanbyme")} (${furniture.length})`;
    furniture.forEach((def) => {
      const option = document.createElement("option");
      option.value = def.id;
      option.textContent = def.name;
      group.appendChild(option);
    });
    paletteSelect.replaceChildren(group);
    if (!furniture.some((def) => def.id === selectedPropId) && furniture.length > 0) selectedPropId = furniture[0].id;
    paletteSelect.value = selectedPropId;
  }

  function syncScreenBox() {
    const hasScreen = activeItems().some((it) => it.id === "samtanbyme");
    screenBox.style.display = selectedPropId === "samtanbyme" || hasScreen ? "flex" : "none";
  }

  function readScreenDraft() {
    const screenTitle = screenTitleInput.value.trim().slice(0, 80);
    const screenText = screenTextInput.value.trim().slice(0, 500);
    if (!screenTitle && !screenText && !pendingScreenImage) return undefined;
    return { screenTitle, screenText, screenImage: pendingScreenImage };
  }

  function loadScreenDraft() {
    const screen = activeItems().findLast((it) => it.id === "samtanbyme");
    const meta = (screen && (screen.meta || screen)) || {};
    screenTitleInput.value = meta.screenTitle || "";
    screenTextInput.value = meta.screenText || "";
    pendingScreenImage = meta.screenImage || "";
    screenDraftDirty = false;
    screenImageStatus.textContent = pendingScreenImage
      ? L("사진 첨부됨 (적용/저장 시 반영)", "Photo attached (applies on Apply/Save)")
      : L("첨부 사진 없음 (텍스트 모드)", "No photo attached (text mode)");
    syncScreenBox();
  }

  function syncLinkForm(model) {
    linkWrap.style.display = model.needsMemberLink ? "block" : "none";
    if (!model.needsMemberLink) return;
    const previous = linkSelect.value;
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = L("본인 이름 선택 (공식 명단)", "Select your name (official roster)");
    const options = model.roster.map((m) => {
      const option = document.createElement("option");
      const owner = model.loginByMember[m.nameKo];
      option.value = m.nameKo;
      option.disabled = Boolean(owner);
      option.textContent = owner
        ? L(`${m.nameKo} (연동됨 @${owner})`, `${m.nameKo} (linked @${owner})`)
        : `${m.nameKo} (${m.nameEn})`;
      return option;
    });
    linkSelect.replaceChildren(placeholder, ...options);
    if (previous && !model.loginByMember[previous]) linkSelect.value = previous;
  }

  /** Default status line for the current state: { text, action? }. */
  function describeEditor(model) {
    const retry = { label: L("다시 시도", "Try Again"), run: actions.retryLoads };
    if (!model.hasApi) {
      return { text: L("서버 API 주소가 설정되지 않았습니다.", "Server API origin is not configured.") };
    }
    if (!model.signedIn) {
      return {
        text: L(
          "GitHub 로그인(#calendar 또는 YHIH) 후 담당 연구존 부스를 꾸밀 수 있습니다.",
          "Sign in with GitHub (#calendar or YHIH) to decorate your research zone booth."
        )
      };
    }
    if (model.loadStatus === "error") {
      return {
        text: L(
          "서버에 저장된 부스 내용을 불러오지 못했습니다. 기존 내용을 덮어쓰지 않도록 편집과 저장을 막아 두었습니다.",
          "Could not load the saved booths. Editing and saving stay locked so existing content is not overwritten."
        ),
        action: retry
      };
    }
    if (model.identityStatus === "error") {
      return { text: L("GitHub 계정을 확인하지 못했습니다.", "Could not verify your GitHub account."), action: retry };
    }
    if (model.loadStatus !== "loaded" || !model.identity) {
      return { text: L("계정과 부스 내용을 확인하는 중...", "Checking your account and booth...") };
    }
    const { login, linkedMemberName } = model.identity;
    const who = linkedMemberName ? `${linkedMemberName} (@${login})` : `@${login}`;
    if (!model.canEdit) {
      return {
        text: L(
          `현재 계정(${who})은 이 존 담당자가 아닙니다. 본인 담당 연구존에서 B키를 눌러 주세요.`,
          `This account (${who}) does not own this zone. Press B in your own research zone.`
        )
      };
    }
    const count = model.booth.items.length;
    const degrees = Math.round((placeRotY * 180) / Math.PI);
    const unsaved = model.dirty ? L(" · 저장 안 됨", " · Not saved") : "";
    return {
      text: L(
        `담당 권한 확인됨 (${who}) · 배치 ${count}/${BOOTH_LIMITS.MAX_ITEMS} · 회전 ${degrees}°${unsaved}`,
        `Owner verified (${who}) · Placed ${count}/${BOOTH_LIMITS.MAX_ITEMS} · Rotation ${degrees}°${unsaved}`
      )
    };
  }

  /** message/action replace the default status line until the next refresh. */
  function refreshEditor({ message = "", action = null } = {}) {
    if (!editorOpen) return;
    const model = actions.getEditorModel(activeBoothId);
    const label = boothLabel(activeBoothId);
    titleEl.textContent = L(`부스 꾸미기 · ${label}`, `Decorate Booth · ${label}`);
    syncLinkForm(model);

    const status = message ? { text: message, action } : describeEditor(model);
    statusEl.textContent = status.text;
    noticeAction = status.action || null;
    noticeBtn.style.display = noticeAction ? "" : "none";
    noticeBtn.textContent = noticeAction ? noticeAction.label : "";

    controlsEl.style.display = model.canEdit && model.loadStatus === "loaded" ? "block" : "none";
    controlsEl.querySelectorAll("button, input, select, textarea").forEach((field) => {
      field.disabled = model.saving;
    });
    saveBtn.disabled = !model.canSave;
    syncScreenBox();
    syncTargetNotice();
  }

  /** Placement always goes to the booth in the title, so say so once the player has walked to another one. */
  function syncTargetNotice() {
    const isElsewhere = editorOpen && nearbyBoothId !== activeBoothId;
    targetEl.style.display = isElsewhere ? "block" : "none";
    if (!isElsewhere) return;
    const here = boothLabel(nearbyBoothId);
    const editing = boothLabel(activeBoothId);
    targetText.textContent = L(
      `지금은 '${here}' 부스 근처입니다. 편집 대상은 '${editing}' 부스입니다.`,
      `You are near '${here}', but still editing '${editing}'.`
    );
    targetBtn.textContent = L(`'${here}' 부스 편집으로 전환`, `Edit '${here}' instead`);
  }

  function setNearbyBooth(boothId) {
    if (boothId === nearbyBoothId) return;
    nearbyBoothId = boothId;
    syncTargetNotice();
  }

  function openEditor(boothId) {
    actions.overlayOpened();
    editorOpen = true;
    activeBoothId = boothId;
    nearbyBoothId = boothId;
    fillPalette();
    loadScreenDraft();
    editorEl.style.display = "block";
    refreshEditor();
    syncCrosshair();
  }
  function closeEditor() {
    editorOpen = false;
    screenDraftDirty = false;
    editorEl.style.display = "none";
    syncCrosshair();
  }

  onClick(part("close"), () => actions.requestEditor(false));
  onClick(noticeBtn, () => {
    if (noticeAction) noticeAction.run();
  });
  onClick(targetBtn, () => actions.switchBooth(nearbyBoothId));
  onClick(saveBtn, () => actions.saveBooth(activeBoothId));
  on(paletteSelect, "change", () => {
    selectedPropId = paletteSelect.value;
    syncScreenBox();
    paletteSelect.blur(); // so WASD moves again right away
  });
  [screenTitleInput, screenTextInput].forEach((field) => {
    on(field, "input", () => {
      screenDraftDirty = true;
    });
  });
  on(screenFileInput, "change", async () => {
    const file = screenFileInput.files[0];
    screenFileInput.value = "";
    if (!file) return;
    const targetBoothId = activeBoothId;
    screenImageStatus.textContent = L("사진 최적화 중...", "Optimizing photo...");
    let image = "";
    let failure = "";
    try {
      image = await props.compressScreenImageFile(file, 480, 270, 0.78);
    } catch (err) {
      failure = (err && err.message) || L("사진 처리 실패", "Photo processing failed");
    }
    if (disposed || !editorOpen || activeBoothId !== targetBoothId) return;
    if (failure) {
      screenImageStatus.textContent = failure;
      return;
    }
    pendingScreenImage = image;
    screenDraftDirty = true;
    const kb = Math.round(image.length / 1024);
    screenImageStatus.textContent = L(`사진 첨부됨 (${kb}KB)`, `Photo attached (${kb} KB)`);
  });
  onClick(part("sclearimg"), () => {
    if (pendingScreenImage) screenDraftDirty = true;
    pendingScreenImage = "";
    screenImageStatus.textContent = L("첨부 사진 제거됨 (텍스트 모드)", "Photo removed (text mode)");
  });
  onClick(part("sapply"), () => {
    if (actions.applyScreen(activeBoothId, readScreenDraft())) screenDraftDirty = false;
  });
  onClick(part("rot"), () => {
    placeRotY = (placeRotY + Math.PI * 0.5) % (Math.PI * 2);
    refreshEditor();
  });
  onClick(part("add"), () => {
    const isScreen = selectedPropId === "samtanbyme";
    const item = { kind: "prop", id: selectedPropId, rotY: placeRotY };
    if (isScreen) item.meta = readScreenDraft();
    if (actions.placeItem(activeBoothId, item) && isScreen) screenDraftDirty = false;
  });
  onClick(part("undo"), () => {
    if (actions.removeLastItem(activeBoothId)) loadScreenDraft();
  });
  onClick(linkBtn, async () => {
    const chosen = linkSelect.value.trim();
    if (!chosen) {
      statusEl.textContent = L("공식 명단에서 본인 이름을 먼저 선택해 주세요.", "Select your name from the official roster first.");
      return;
    }
    linkBtn.disabled = true;
    linkBtn.textContent = L("연동 중...", "Linking...");
    await actions.linkMember(chosen);
    linkBtn.disabled = false;
    linkBtn.textContent = L("본인 연동", "Link Me");
  });

  syncHudLabels();
  syncCrosshair();

  return {
    jumpBtn,
    sprintBtn,
    isBlocking,
    updatePrompt,
    drawRadar,
    setSquadCount(count) {
      squadCount = count;
      syncHudLabels();
    },
    setMode(nextMode) {
      mode = nextMode;
      syncHudLabels();
      syncCrosshair();
    },
    syncLanguage() {
      syncHudLabels();
      refreshEditor();
    },

    runTerminal: terminal.start,
    handleTerminalKey: terminal.handleKey,
    pauseTerminal: terminal.pause,
    resumeTerminal: terminal.resume,
    openDreamModal: () => setDreamOpen(true),
    closeDreamModal: () => setDreamOpen(false),
    openScreenViewer,
    setContextLost,

    isEditorOpen: () => editorOpen,
    getActiveBoothId: () => activeBoothId,
    hasScreenDraft: () => screenDraftDirty,
    openEditor,
    closeEditor,
    refreshEditor,
    loadScreenDraft,
    setNearbyBooth,

    /** Closes the topmost panel. Returns false when nothing was open. */
    handleEscape() {
      if (isViewerOpen()) closeScreenViewer();
      else if (isDreamOpen()) setDreamOpen(false);
      else if (editorOpen) actions.requestEditor(false);
      else return false;
      return true;
    }
  };
}
