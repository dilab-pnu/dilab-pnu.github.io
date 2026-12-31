// MetaLab entry point: wires rules, view, input, UI and network, and owns the frame loop and teardown.
// Host contract: initDILabPlayground3D(opts) returns a cleanup function and throws if WebGL setup fails.

import { BOOTH_LIMITS, PHYSICS } from "./data.js";
import {
  canEditBooth,
  canSaveBooth,
  cloneRenderSnapshot,
  createFixedStepper,
  createMetalabState,
  detectBoothConflict,
  dispatch,
  interpolateRenderState,
  nearestBoothId,
  stepMetalab
} from "./core.js";
import { createGpuResourceLedger } from "./scene.js";
import { createFrameLimiter, createMetalabView } from "./render.js";
import { createMetalabInput } from "./input.js";
import { createMetalabUi } from "./ui.js";
import { createMetalabNet } from "./net.js";

const TOUCH_MAX_FPS = 60;
const HUD_INTERVAL = 0.12; // s between radar redraws
const PI_TALK_DIST = 4.2;

/** Runs the callbacks newest first. One failing callback must not leave the rest of the session alive. */
function createDisposerStack() {
  const disposers = [];
  return {
    defer: (fn) => disposers.push(fn),
    run() {
      while (disposers.length > 0) {
        try {
          disposers.pop()();
        } catch (err) {
          console.error("[MetaLab] cleanup step failed", err);
        }
      }
    }
  };
}

/** Publishes the window.__pg* hooks the site calls. The disposer removes only hooks that are still ours. */
function installHostBridge(api) {
  Object.assign(window, api);
  return () => {
    Object.keys(api).forEach((name) => {
      if (window[name] === api[name]) delete window[name];
    });
  };
}

const countScreenImages = (items) => items.filter((it) => it.meta && it.meta.screenImage).length;

export function initDILabPlayground3D(opts) {
  const { canvas, getState, onSelectStation, onExploreZone } = opts;
  const stations = Array.isArray(opts.stations) ? opts.stations : [];
  const npcs = Array.isArray(opts.npcs) ? opts.npcs : [];
  const { THREE, YHIHCore: engine, YHIHAvatar: avatarApi, YHIHRegistry: reg, YHIHProps: props } = window;
  if (!canvas || !THREE || !engine || !avatarApi || !reg) return () => {};

  const { defer, run: runDisposers } = createDisposerStack();
  const ledger = createGpuResourceLedger();
  let disposed = false;
  let kit = null;

  function cleanup() {
    if (disposed) return;
    disposed = true;
    // Collect while everything is still attached; the kit disposer below releases it last.
    if (kit) ledger.collect(kit.scene);
    runDisposers();
  }

  try {
    kit = engine.createSceneKit({
      canvas,
      mode: "outdoor",
      bgHex: 0x8bc4f9,
      fogNear: 36,
      fogFar: 120,
      fov: 68,
      shadows: false,
      celestialFaces: false
    });
    defer(() => {
      ledger.release();
      kit.dispose();
    });
    startSession();
  } catch (err) {
    cleanup();
    throw err;
  }
  return cleanup;

  function startSession() {
    const t = (koText, enText) => (getState().lang === "ko" ? koText : enText);
    const sfx = engine.createSfxEngine(() => Boolean(getState().pgMuted));
    defer(() => sfx.dispose());

    const state = createMetalabState({ npcs, stations });
    const pi = state.npcs.find((n) => n.isPI);
    const account = { status: "loading", identity: null }; // status: loading | signed-out | error | ready
    const unsavedBooths = new Set();
    let defaultOwners = {};
    let saving = false;

    const ui = createMetalabUi({
      canvas,
      engine,
      reg,
      props,
      getState,
      stations,
      isTouch: kit.isTouch,
      defer,
      actions: {
        overlayOpened: releaseControls,
        confirmWake() {
          sfx.wakeSuccess();
          ui.runTerminal("wake", () => setMode("overview"));
        },
        declineWake() {
          if (!pi) return;
          view.setBubble(pi.id, t("연구실 부스들을 더 둘러보렴!", "Explore the booths more!"), "#0284c7", 4);
        },
        reenterFirstPerson: () => ui.runTerminal("reenter", () => setMode("firstPerson")),
        toggleOverview: () => setMode(state.mode === "overview" ? "firstPerson" : "overview"),
        toggleQuality: () => kit.applyQuality(engine.getGraphicsQuality() === "low" ? "high" : "low"),
        requestEditor,
        switchBooth,
        getEditorModel,
        placeItem: placeBoothProp,
        removeLastItem: (boothId) => editBooth({ type: "removeLastBoothItem", boothId }),
        applyScreen: applyBoothScreen,
        saveBooth,
        retryLoads,
        linkMember
      }
    });

    const view = createMetalabView({
      THREE,
      engine,
      avatarApi,
      reg,
      kit,
      ledger,
      getState,
      stations,
      npcs,
      npcStates: state.npcs,
      defer
    });

    const input = createMetalabInput({
      canvas,
      viewportEl: canvas.parentElement,
      jumpBtn: ui.jumpBtn,
      sprintBtn: ui.sprintBtn,
      defer,
      handlers: {
        isOverview: () => state.mode === "overview",
        isEditorOpen: ui.isEditorOpen,
        isBlocked: ui.isBlocking,
        handleTerminalKey: ui.handleTerminalKey,
        handleEscape: ui.handleEscape,
        look: (dYaw, dPitch) => act({ type: "look", dYaw, dPitch }),
        orbit: view.orbitBy,
        zoom: view.zoomBy,
        interact,
        whistle: () => act({ type: "whistle" }),
        throwCompanion: () => act({ type: "throw" }),
        dropAll: () => act({ type: "drop" }),
        toggleEditor: () => requestEditor(!ui.isEditorOpen()),
        triggerOverviewPick(clientX, clientY) {
          openBooth(view.triggerOverviewPick(clientX, clientY));
        }
      }
    });

    const net = createMetalabNet({
      apiOrigin: window.DILAB_CONFIG && window.DILAB_CONFIG.yhihApiOrigin,
      engine,
      defer
    });

    // -----------------------------------------------------------------------
    // Actions and events
    // -----------------------------------------------------------------------
    let prevSnapshot = cloneRenderSnapshot(state);

    function act(action) {
      const events = dispatch(state, action);
      events.forEach(handleEvent);
      return events;
    }

    function handleEvent(ev) {
      switch (ev.type) {
        case "door-open":
          sfx.doorOpen();
          view.openDoor();
          break;
        case "mode-changed":
          if (ev.mode === "overview") releaseControls();
          view.setMode(ev.mode);
          ui.setMode(ev.mode);
          break;
        case "render-sync":
          prevSnapshot = cloneRenderSnapshot(state);
          break;
        case "zone-explored":
          if (onExploreZone) onExploreZone(ev.zoneId);
          break;
        case "squad-changed":
          ui.setSquadCount(ev.count);
          break;
        case "whistle":
          sfx.whistle();
          ev.joined.forEach((id) => view.setBubble(id, t("합류!", "Joining!"), "#22c55e", 2.4));
          break;
        case "npc-picked-up":
          sfx.pickUp();
          view.setBubble(ev.npcId, t("어디로 던지려고요?!", "Where are we going?!"), "#0284c7", 2.6);
          break;
        case "npc-thrown":
          sfx.throwWhoosh();
          view.setBubble(ev.npcId, "🚀", "#38bdf8", 2);
          break;
        case "npc-landed":
          view.spawnLandingPuff(ev.x, ev.z);
          break;
        case "booth-changed":
          view.rebuildBoothVisuals(ev.boothId, state.booths[ev.boothId].items);
          break;
        case "booth-saved":
          unsavedBooths.delete(ev.boothId);
          sfx.discover();
          break;
        default: // the remaining events need no presentation
      }
    }

    function releaseControls() {
      input.clear();
      input.unlockPointer();
    }

    /** window.confirm swallows key-up events, so controls are released first. */
    function ask(question) {
      releaseControls();
      return window.confirm(question);
    }

    function setMode(mode) {
      if (mode === "overview") {
        ui.closeDreamModal();
        if (ui.isEditorOpen()) ui.closeEditor();
      }
      act({ type: "setMode", mode });
    }

    function openDreamModal() {
      sfx.wakePrompt();
      if (onSelectStation) onSelectStation("pi", false);
      ui.openDreamModal();
    }

    function openBooth(boothId) {
      if (!boothId) return;
      if (boothId === "pi") {
        openDreamModal();
        return;
      }
      releaseControls();
      sfx.discover();
      if (onSelectStation) onSelectStation(boothId, true);
    }

    function interact() {
      if (state.mode !== "firstPerson" || ui.isBlocking()) return;
      const target = view.pickCenter({ doorOpen: state.doorOpen, carriedId: state.carriedId });
      if (!target) return;
      if (target.type === "door") {
        act({ type: "openDoor" });
      } else if (target.type === "screen") {
        sfx.discover();
        ui.openScreenViewer(target.item);
      } else if (target.type === "booth") {
        openBooth(target.boothId);
      } else if (target.isPI) {
        openDreamModal();
      } else {
        act({ type: "pickUp", npcId: target.npcId });
      }
    }

    // -----------------------------------------------------------------------
    // Booth editor
    // -----------------------------------------------------------------------
    function getEditorModel(boothId) {
      const booth = state.booths[boothId];
      const { identity } = account;
      const canEdit = canEditBooth({
        boothId,
        identity,
        roster: engine.getRoster(),
        defaultOwners,
        customOwners: booth.owners
      });
      return {
        booth,
        canEdit,
        canSave: canSaveBooth({ loadStatus: state.boothLoadStatus, canEdit }) && !saving,
        saving,
        dirty: unsavedBooths.has(boothId),
        loadStatus: state.boothLoadStatus,
        hasApi: net.hasApi,
        signedIn: Boolean(engine.getStoredAuthToken()),
        identityStatus: account.status,
        identity,
        // Without a loaded link table every member would look unlinked.
        needsMemberLink: Boolean(identity && !identity.linkedMemberName && engine.memberLinkCache.loaded),
        roster: engine.getRoster(),
        loginByMember: engine.memberLinkCache.byMember
      };
    }

    const hasUnsavedWork = (boothId) => unsavedBooths.has(boothId) || ui.hasScreenDraft();

    function requestEditor(open) {
      if (open === ui.isEditorOpen()) return;
      if (open) {
        ui.openEditor(nearestBoothId(state.player.x, state.player.z));
        return;
      }
      const canClose =
        !hasUnsavedWork(ui.getActiveBoothId()) ||
        ask(
          t(
            "서버에 저장하지 않은 변경이 있습니다. 편집기를 닫을까요?\n배치한 물건은 연구실을 나갈 때까지만 유지됩니다.",
            "You have changes that are not saved to the server. Close the editor?\nPlaced items stay only until you leave the lab."
          )
        );
      if (canClose) ui.closeEditor();
    }

    function switchBooth(boothId) {
      const canSwitch =
        !hasUnsavedWork(ui.getActiveBoothId()) ||
        ask(
          t(
            "지금 부스에 저장하지 않은 변경이 있습니다. 저장하지 않고 다른 부스로 전환할까요?\n배치한 물건은 연구실을 나갈 때까지만 유지됩니다.",
            "This booth has unsaved changes. Switch to another booth without saving?\nPlaced items stay only until you leave the lab."
          )
        );
      if (canSwitch) ui.openEditor(boothId);
    }

    /** Applies one local edit. Returns true when it changed the booth. */
    function editBooth(action, successMessage = "") {
      if (saving || !getEditorModel(action.boothId).canEdit) return false;
      const events = act(action);
      const rejection = events.find((ev) => ev.type === "booth-edit-rejected");
      if (rejection) {
        const reasons = {
          limit: t(
            `부스에는 최대 ${BOOTH_LIMITS.MAX_ITEMS}개까지 배치할 수 있습니다.`,
            `A booth holds up to ${BOOTH_LIMITS.MAX_ITEMS} items.`
          ),
          empty: t("삭제할 물건이 없습니다.", "There is nothing to remove."),
          "no-screen": t(
            "먼저 '+ 현재 위치 배치'로 삼탠바이미를 부스에 배치해 주세요.",
            "Place a Samtanbyme in the booth first with '+ Place Here'."
          )
        };
        ui.refreshEditor({ message: reasons[rejection.reason] || "" });
        return false;
      }
      unsavedBooths.add(action.boothId);
      ui.refreshEditor({ message: successMessage });
      return true;
    }

    function placeBoothProp(boothId, item) {
      const placed = editBooth({ type: "placeBoothItem", boothId, item });
      if (placed) sfx.pickUp();
      return placed;
    }

    function applyBoothScreen(boothId, meta) {
      const applied = editBooth(
        { type: "setBoothScreen", boothId, meta },
        t(
          "삼탠바이미 화면을 반영했습니다. '서버에 영구 저장'을 눌러 저장하세요.",
          "Screen applied to the Samtanbyme. Press 'Save to Server' to keep it."
        )
      );
      if (applied) sfx.discover();
      return applied;
    }

    /** Replaces one booth with the server's copy and leaves unsaved edits in the other booths alone. */
    function adoptServerBooth(boothId, serverBooth) {
      const booths = { ...state.booths, [boothId]: serverBooth };
      dispatch(state, { type: "setBoothLoadStatus", status: "loaded", booths })
        .filter((ev) => ev.boothId === boothId)
        .forEach(handleEvent);
      unsavedBooths.delete(boothId);
      // Text typed but not applied yet is not part of the saved booth, so keep it.
      if (ui.getActiveBoothId() === boothId && !ui.hasScreenDraft()) ui.loadScreenDraft();
    }

    async function saveBooth(boothId) {
      if (!getEditorModel(boothId).canSave) return;
      saving = true;
      ui.refreshEditor({ message: t("서버에 저장 중...", "Saving to server...") });
      let outcome = {};
      try {
        outcome = await checkAndSaveBooth(boothId);
      } finally {
        saving = false;
        // The editor may have been reopened on another booth while the request was running.
        if (!disposed) ui.refreshEditor(ui.getActiveBoothId() === boothId ? outcome : {});
      }
    }

    /** Returns the status line for the editor: { message, action? }. */
    async function checkAndSaveBooth(boothId) {
      // Saving replaces the whole booth, so look for someone else's newer version first.
      const latest = await net.loadBooths();
      if (disposed) return {};
      if (!latest.ok) {
        return {
          message: t(
            "서버의 최신 내용을 확인하지 못해 저장하지 않았습니다. 잠시 후 다시 저장해 주세요.",
            "Not saved: the latest server version could not be checked. Please try again shortly."
          )
        };
      }
      const booth = state.booths[boothId];
      const serverBooth = latest.booths[boothId] || null;
      const isStale = detectBoothConflict({
        loadedUpdatedAt: booth.updatedAt,
        serverUpdatedAt: serverBooth && serverBooth.updatedAt
      });
      if (isStale) {
        const editor = (serverBooth && serverBooth.updatedBy) || t("다른 사용자", "someone else");
        const overwrite = ask(
          t(
            `불러온 뒤에 ${editor} 님이 이 부스를 수정했습니다. 내 변경으로 덮어쓸까요?`,
            `This booth was changed by ${editor} after you loaded it. Overwrite it with your version?`
          )
        );
        if (!overwrite) {
          return {
            message: t(
              "저장을 취소했습니다. 서버 버전을 불러오면 이 부스의 내 변경은 사라집니다.",
              "Save cancelled. Loading the server version discards your changes to this booth."
            ),
            action: {
              label: t("서버 버전 불러오기", "Load Server Version"),
              run() {
                adoptServerBooth(boothId, serverBooth);
                ui.loadScreenDraft();
                ui.refreshEditor();
              }
            }
          };
        }
      }

      const sentItems = booth.items;
      const result = await net.saveBooth({ boothId, items: sentItems, note: booth.note });
      if (disposed) return {};
      if (!result.ok) {
        const fallback =
          result.status === 0
            ? t("네트워크 오류로 저장하지 못했습니다.", "Network error: could not save.")
            : t(`저장 실패 (HTTP ${result.status})`, `Save failed (HTTP ${result.status})`);
        return { message: result.error || fallback };
      }

      // The server clamps coordinates and may drop oversized photos: show what was really stored.
      adoptServerBooth(boothId, result.booth);
      const { updatedAt, updatedBy } = result.booth;
      act({ type: "boothSaved", boothId, updatedAt, updatedBy });
      const droppedImages = countScreenImages(sentItems) - countScreenImages(state.booths[boothId].items);
      if (droppedImages > 0) {
        return {
          message: t(
            `저장했지만 사진 ${droppedImages}장은 서버에 저장되지 않았습니다. 더 작은 사진으로 다시 올려 주세요.`,
            `Saved, but ${droppedImages} photo(s) were not stored. Please upload smaller ones.`
          )
        };
      }
      return { message: t("저장 완료! 이제 모든 방문자에게 반영됩니다.", "Saved! Every visitor now sees this booth.") };
    }

    async function refreshBooths() {
      act({ type: "setBoothLoadStatus", status: "loading" });
      ui.refreshEditor();
      const result = await net.loadBooths();
      if (disposed) return;
      if (result.ok) defaultOwners = result.defaultOwners;
      act({ type: "setBoothLoadStatus", status: result.ok ? "loaded" : "error", booths: result.booths });
      if (ui.isEditorOpen()) ui.loadScreenDraft();
      ui.refreshEditor();
    }

    async function refreshIdentity() {
      account.status = "loading";
      ui.refreshEditor();
      const { status, identity } = await net.resolveCurrentGithubIdentity();
      if (disposed) return;
      account.status = status;
      account.identity = identity;
      if (identity) {
        // The display name picks a face only; permissions use the verified member link.
        const member = engine.resolveLinkedMember(identity.login, identity.name);
        const label =
          identity.linkedMemberName || (member && member.nameKo) || engine.getStoredPlayerName() || identity.login;
        const face = member && (member.faceUv || member.faceFile);
        view.setPlayerIdentity(label, face ? engine.resolveAsset(face) : "");
      }
      ui.refreshEditor();
    }

    function retryLoads() {
      if (state.boothLoadStatus === "error") refreshBooths();
      if (account.status === "error") refreshIdentity();
    }

    async function linkMember(memberName) {
      const { identity } = account;
      const confirmed = ask(
        t(
          `${memberName}님으로 현재 GitHub 계정(@${identity.login})을 연동할까요?\n연동 후 오등록 해제는 관리자에게 문의해야 합니다.`,
          `Link the current GitHub account (@${identity.login}) as ${memberName}?\nTo undo a wrong link later, contact an admin.`
        )
      );
      if (!confirmed) return;
      const result = await net.linkMember(memberName);
      if (disposed) return;
      if (!result.ok) {
        await engine.fetchMemberLinks(true); // someone may have taken the name meanwhile
        if (disposed) return;
        ui.refreshEditor({ message: result.error || t("멤버 연동에 실패했습니다.", "Member link failed.") });
        return;
      }
      identity.linkedMemberName = memberName;
      try {
        window.localStorage.setItem(engine.PLAYER_NAME_KEY, memberName);
      } catch (_) {
        // Private browsing: the link itself is stored on the server.
      }
      sfx.discover();
      ui.refreshEditor();
    }

    // -----------------------------------------------------------------------
    // Frame loop: 60 Hz fixed ticks, interpolated rendering
    // -----------------------------------------------------------------------
    const stepper = createFixedStepper();
    const shouldRender = kit.isTouch ? createFrameLimiter(TOUCH_MAX_FPS) : () => true;
    let rafId = null;
    let lastTs = null;
    let hudTimer = HUD_INTERVAL;
    let contextLost = false;

    function tick(dt) {
      prevSnapshot = cloneRenderSnapshot(state);
      stepMetalab(state, input.sample(), dt).forEach(handleEvent);
    }

    function frame(now) {
      rafId = requestAnimationFrame(frame);
      if (!shouldRender(now)) return;
      const elapsed = lastTs === null ? 0 : Math.max(0, (now - lastTs) / 1000);
      lastTs = now;
      stepper.step(elapsed, tick);

      const { player } = state;
      const dt = Math.min(elapsed, PHYSICS.MAX_FRAME_DT);
      view.renderFrame(interpolateRenderState(prevSnapshot, state, stepper.getAlpha()), dt, now / 1000);
      ui.updatePrompt({
        pointerLocked: input.isPointerLocked(),
        doorOpen: state.doorOpen,
        nearPi: Boolean(pi) && Math.hypot(player.x - pi.x, player.z - pi.z) < PI_TALK_DIST,
        playerZ: player.z
      });
      hudTimer += dt;
      if (hudTimer >= HUD_INTERVAL) {
        hudTimer = 0;
        ui.drawRadar(player);
        if (ui.isEditorOpen()) ui.setNearbyBooth(nearestBoothId(player.x, player.z));
      }
    }

    /** Runs the loop only while the tab is visible and the GPU context is alive. */
    function syncLoop() {
      const shouldRun = !document.hidden && !contextLost;
      if (shouldRun === (rafId !== null)) return;
      if (shouldRun) {
        // Time spent away must not reach the simulation.
        stepper.reset();
        lastTs = null;
        prevSnapshot = cloneRenderSnapshot(state);
        rafId = requestAnimationFrame(frame);
      } else {
        cancelAnimationFrame(rafId);
        rafId = null;
        input.clear();
      }
    }
    defer(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      input.unlockPointer();
    });

    const listeners = new AbortController();
    const { signal } = listeners;
    defer(() => listeners.abort());
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) ui.pauseTerminal();
        else ui.resumeTerminal();
        syncLoop();
      },
      { signal }
    );
    canvas.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault(); // tells the browser we can recover
        contextLost = true;
        syncLoop();
        ui.setContextLost(true);
      },
      { signal }
    );
    // three.js registered its own restore handler first, so the renderer is usable again at this point.
    canvas.addEventListener(
      "webglcontextrestored",
      () => {
        contextLost = false;
        view.restoreAfterContextLoss();
        ui.setContextLost(false);
        syncLoop();
      },
      { signal }
    );
    window.addEventListener(
      "beforeunload",
      (e) => {
        if (unsavedBooths.size === 0) return;
        e.preventDefault();
        e.returnValue = true; // browsers older than Chrome 119 ignore preventDefault here
      },
      { signal }
    );

    defer(
      installHostBridge({
        __pgSyncLang() {
          view.syncLanguage();
          ui.syncLanguage();
        },
        __pgTeleport3D: (boothId) => {
          act({ type: "teleport", boothId });
        },
        __pgNotifyJobSubmit(job) {
          sfx.discover();
          const hpcMember = state.npcs.find((n) => n.boothId === "hpc");
          if (!hpcMember) return;
          const name = (job && job.name) || "SLURM";
          view.setBubble(hpcMember.id, t(`sbatch ${name} 제출!`, `sbatch ${name} submitted!`), "#0284c7", 3.2);
        },
        __pgRunExitTerminal(onDone) {
          const canLeave =
            unsavedBooths.size === 0 ||
            ask(
              t(
                "서버에 저장하지 않은 부스 변경이 있습니다. 지금 나가면 사라집니다. 나갈까요?",
                "You have booth changes that are not saved to the server. They will be lost if you leave. Leave now?"
              )
            );
          if (!canLeave) return;
          releaseControls();
          ui.runTerminal("exit", onDone);
        }
      })
    );

    ui.runTerminal("enter", null);
    syncLoop();
    refreshBooths();
    refreshIdentity();
  }
}

if (typeof window !== "undefined") window.initDILabPlayground3D = initDILabPlayground3D;
