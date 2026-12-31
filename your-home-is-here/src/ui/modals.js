// Your Home Is Here — modal windows: display editor, guestbook, info board, world portal, patch notes,
// the version gate and the idle notice, plus the "since your last visit" card.

import { CLIENT_VERSION, LAST_VISIT_KEY_PREFIX, PATCH_SEEN_KEY } from "../data/constants.js";
import {
  VISITOR_ACCESS_LABELS,
  VISITOR_ACCESS_LEVELS,
  isPersonalWorldId,
  normalizeVisitorAccess
} from "../data/world-layout.js";
import { getPropById } from "../core/state.js";
import {
  canMutateProp,
  canSyncPropEdits,
  getOwnerKey,
  isMyOwnerKey,
  isMyPersonalWorld as isMyPersonalWorldState,
  isResetConfirmed,
  normKey
} from "../core/permissions.js";

const GUESTBOOK_LIMIT = 60;
const SINCE_VISIT_CARD_MS = 12000;
const SCREEN_IMAGE_MAX_W = 480;
const SCREEN_IMAGE_MAX_H = 270;
const SCREEN_IMAGE_QUALITY = 0.78;

const DISPLAY_TITLES = { whiteboard: "화이트보드", wall_tv: "벽걸이 TV" };
const DISPLAY_PLACEHOLDERS = {
  whiteboard: "화이트보드에 적을 메모나 수식을 입력하세요 (최대 500자)",
  wall_tv: "벽걸이 TV에 표시할 발표·공지·이미지를 입력하세요 (최대 500자)"
};
const ACCESS_TOASTS = {
  view: "방문자 구경 전용 모드로 전환했습니다.",
  members: "연구실 GitHub 멤버만 함께 건축할 수 있습니다.",
  all: "모든 방문자가 함께 건축할 수 있습니다."
};

// Korea Standard Time, whatever zone the browser is in.
function formatGuestbookTime(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const iso = new Date(ms + 9 * 3600 * 1000).toISOString();
  return `${iso.slice(5, 10)} ${iso.slice(11, 16)}`;
}

// deps:
//   signal, timers { after, cancel }, getState, dispatch, postAction, showToast(text)
//   isPlaying(), isConnected(), OFFLINE_DEV_PREVIEW, MP_WORKER_ORIGIN, getTicket()
//   releasePointer()             drop held input and give the mouse back
//   relockPointerIfPlaying()     return to mouse-look when nothing else is open
//   closeMenus()                 close the block and furniture menus
//   getDisplayImage(propId)      screen image of a placed display as data URL, or ""
//   switchWorld(worldId, meta), getMyPersonalWorldId()
function createModals(deps) {
  const {
    signal, timers, getState, dispatch, postAction, showToast,
    releasePointer, relockPointerIfPlaying, OFFLINE_DEV_PREVIEW, MP_WORKER_ORIGIN
  } = deps;
  const byId = (id) => document.getElementById(id);
  const isShown = (el) => Boolean(el && !el.classList.contains("hidden"));
  const on = (el, type, handler) => {
    if (el) el.addEventListener(type, handler, { signal });
  };
  const toClickListener = (handler) => (e) => {
    e.stopPropagation();
    handler();
  };
  const onClick = (el, handler) => on(el, "click", toClickListener(handler));
  // For list rows that are drawn again and again: without the signal, a listener goes away with its row.
  const onDrawnClick = (el, handler) => el.addEventListener("click", toClickListener(handler));
  const onBackdropClick = (el, handler) => on(el, "click", (e) => {
    if (e.target === el) handler();
  });

  const isPersonalWorld = () => isPersonalWorldId(getState().currentWorldId);
  const isMyPersonalWorld = () => isMyPersonalWorldState(getState());

  let labSchedule = { status: "locked", events: [] };
  let ashtray = { date: "", count: 0 };

  // -- Display editor (Samtanbyme, wall TV, whiteboard) -------------------------------------------
  // The window remembers the prop's id and reads the prop from the core each time: a reconnect or a
  // remote edit replaces the prop object while the window is open.

  const samtanModal = byId("samtan-modal");
  const samtanModalTitle = byId("samtan-modal-title");
  const samtanPreviewImg = byId("samtan-preview-img");
  const samtanPreviewText = byId("samtan-preview-text");
  const samtanEditSection = byId("samtan-edit-section");
  const samtanInputTitle = byId("samtan-input-title");
  const samtanInputText = byId("samtan-input-text");
  const samtanInputFile = byId("samtan-input-file");
  const samtanImgStatus = byId("samtan-img-status");
  let activeSamtanPropId = null;
  let activeSamtanImgData = "";
  let activeSamtanImgHash = "";
  let activeSamtanImgTouched = false;

  function isSamtanModalOpen() {
    return isShown(samtanModal);
  }

  function showSamtanImage(statusText) {
    const { isAllowedScreenImageUrl } = window.YHIHProps;
    const hasImage = Boolean(activeSamtanImgData) && isAllowedScreenImageUrl(activeSamtanImgData);
    if (hasImage) samtanPreviewImg.src = activeSamtanImgData;
    else samtanPreviewImg.removeAttribute("src");
    samtanPreviewImg.classList.toggle("hidden", !hasImage);
    samtanImgStatus.textContent = statusText;
  }

  function closeSamtanModal() {
    samtanModal.classList.add("hidden");
    activeSamtanPropId = null;
    activeSamtanImgData = "";
    activeSamtanImgHash = "";
    activeSamtanImgTouched = false;
    dispatch({ type: "prop/closeDisplay" });
    // Every close path (button, backdrop, Save, Esc) returns to mouse-look like the guestbook does.
    relockPointerIfPlaying();
  }

  function openSamtanModal(propId) {
    dispatch({ type: "prop/openDisplay", id: propId });
    const state = getState();
    if (state.activeSamtanPropId !== propId) return; // gone, or not a display
    releasePointer();
    const prop = getPropById(state, propId);
    const m = prop.meta || {};
    activeSamtanPropId = propId;
    activeSamtanImgHash = m.screenImageHash || "";
    activeSamtanImgData = m.screenImage || (activeSamtanImgHash && deps.getDisplayImage(propId)) || "";
    activeSamtanImgTouched = false;
    const displayTitle = DISPLAY_TITLES[prop.typeId] || "삼탠바이미 디스플레이";
    samtanModalTitle.textContent = m.screenTitle || displayTitle;
    samtanModal.setAttribute("aria-label", displayTitle);
    samtanPreviewImg.alt = `${displayTitle} 첨부 사진`;
    samtanInputText.placeholder =
      DISPLAY_PLACEHOLDERS[prop.typeId] || "화면에 표시할 공지, 메모, 소개글을 입력하세요 (최대 500자)";
    const hasImage = Boolean(activeSamtanImgData || activeSamtanImgHash);
    showSamtanImage(hasImage ? "사진 첨부됨" : "첨부 사진 없음 (텍스트 모드)");
    samtanPreviewText.textContent =
      m.screenText || (hasImage ? "" : "아직 등록된 글이나 사진이 없습니다. 아래에서 바로 작성하거나 사진을 올려보세요.");
    samtanInputTitle.value = m.screenTitle || "";
    samtanInputText.value = m.screenText || "";
    // Same rule as the server: admin, the personal-world owner, or the prop's own owner
    // (guests only inside personal worlds, where their edits are stored).
    const canEdit = canSyncPropEdits(state) && canMutateProp(state, prop, "편집").ok;
    samtanEditSection.classList.toggle("hidden", !canEdit);
    samtanModal.classList.remove("hidden");
  }

  function saveSamtan() {
    const prop = getPropById(getState(), activeSamtanPropId);
    if (!prop) {
      closeSamtanModal();
      return;
    }
    const nextMeta = {
      screenTitle: samtanInputTitle.value.trim().slice(0, 80),
      screenText: samtanInputText.value.trim().slice(0, 500),
      screenImage: activeSamtanImgData
    };
    if (!activeSamtanImgTouched && !nextMeta.screenImage && activeSamtanImgHash) {
      nextMeta.screenImageHash = activeSamtanImgHash; // the picture has not been downloaded yet
    }
    const hasContent = Object.values(nextMeta).some(Boolean);
    dispatch({ type: "prop/setMeta", id: prop.id, meta: hasContent ? nextMeta : undefined });
    closeSamtanModal();
  }

  // The picture behind a hash arrived after the window was opened.
  function handleDisplayImage(hash, dataUrl) {
    if (!isSamtanModalOpen() || activeSamtanImgTouched || activeSamtanImgData || hash !== activeSamtanImgHash) return;
    activeSamtanImgData = dataUrl;
    showSamtanImage("사진 첨부됨");
  }

  // Call after core changes. Closes the editor when its prop is gone.
  function syncDisplayModal() {
    if (activeSamtanPropId === null) return;
    const state = getState();
    if (state.activeSamtanPropId === activeSamtanPropId) return;
    if (getPropById(state, activeSamtanPropId)) {
      // A reconnect rebuilt the prop list; the same display is still there, so keep the draft.
      dispatch({ type: "prop/openDisplay", id: activeSamtanPropId });
      return;
    }
    closeSamtanModal();
    showToast("편집하던 화면이 삭제되어 창을 닫았습니다.");
  }

  on(samtanInputFile, "change", async () => {
    const file = samtanInputFile.files && samtanInputFile.files[0];
    if (!file) return;
    const propId = activeSamtanPropId;
    samtanImgStatus.textContent = "사진 최적화 중...";
    try {
      const dataUrl = await window.YHIHProps.compressScreenImageFile(
        file, SCREEN_IMAGE_MAX_W, SCREEN_IMAGE_MAX_H, SCREEN_IMAGE_QUALITY
      );
      // The window may show another display by the time a large photo is ready.
      if (propId !== activeSamtanPropId) return;
      activeSamtanImgData = dataUrl;
      activeSamtanImgHash = "";
      activeSamtanImgTouched = true;
      showSamtanImage(`사진 첨부됨 (${Math.round(dataUrl.length / 1024)}KB)`);
    } catch (err) {
      if (propId === activeSamtanPropId) samtanImgStatus.textContent = (err && err.message) || "사진 처리 실패";
    } finally {
      samtanInputFile.value = "";
    }
  });
  onClick(byId("btn-samtan-clear-img"), () => {
    activeSamtanImgData = "";
    activeSamtanImgHash = "";
    activeSamtanImgTouched = true;
    showSamtanImage("사진 제거됨 (텍스트 모드)");
  });
  onClick(byId("btn-samtan-save"), saveSamtan);
  onClick(byId("btn-samtan-close"), closeSamtanModal);
  onBackdropClick(samtanModal, closeSamtanModal);

  // -- Guestbook ----------------------------------------------------------------------------------

  const btnHudGuestbook = byId("btn-hud-guestbook");
  const guestbookModal = byId("guestbook-modal");
  const guestbookModalTitle = byId("guestbook-modal-title");
  const guestbookInput = byId("guestbook-input");
  const guestbookListEl = byId("guestbook-list");
  let guestbookEntries = [];

  function isGuestbookModalOpen() {
    return isShown(guestbookModal);
  }

  function appendSpan(parent, className, text) {
    const el = document.createElement("span");
    el.className = className;
    el.textContent = text;
    parent.appendChild(el);
    return el;
  }

  async function deleteGuestbookEntry(id) {
    const res = await postAction({ action: "guestbook_del", id });
    if (res && res.ok) return; // the server's broadcast removes the card
    const err = res ? await res.json().catch(() => null) : null;
    showToast((err && err.error) || "방명록 삭제 실패");
  }

  function renderGuestbookList() {
    guestbookListEl.innerHTML = "";
    if (guestbookEntries.length === 0) {
      const empty = document.createElement("div");
      empty.className = "mono";
      empty.style.cssText = "font-size:12px;color:#94a3b8;padding:14px 4px;text-align:center;";
      empty.textContent = "아직 작성된 방명록이 없습니다. 첫 인사를 남겨보세요!";
      guestbookListEl.appendChild(empty);
      return;
    }
    const state = getState();
    const canDeleteAll = state.authState.isHuiyeol || isMyPersonalWorld();
    guestbookEntries.forEach((entry) => {
      const card = document.createElement("div");
      card.className = "guestbook-item";
      const hdr = document.createElement("div");
      hdr.className = "guestbook-item-hdr";
      const left = document.createElement("span");
      appendSpan(left, "guestbook-author", entry.authorName || "Guest");
      appendSpan(left, `guestbook-badge${entry.isGuest ? " guest" : ""}`, entry.isGuest ? "방문자" : "멤버");
      const right = document.createElement("span");
      right.style.cssText = "display:flex;align-items:center;gap:6px;";
      appendSpan(right, "mono", formatGuestbookTime(entry.createdAt));
      if (entry.id && (canDeleteAll || isMyOwnerKey(state, entry.authorKey))) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "guestbook-del-btn";
        delBtn.textContent = "삭제";
        onDrawnClick(delBtn,() => deleteGuestbookEntry(entry.id));
        right.appendChild(delBtn);
      }
      hdr.appendChild(left);
      hdr.appendChild(right);
      const msgDiv = document.createElement("div");
      msgDiv.className = "guestbook-msg";
      msgDiv.textContent = entry.message || "";
      card.appendChild(hdr);
      card.appendChild(msgDiv);
      guestbookListEl.appendChild(card);
    });
  }

  function setGuestbookEntries(entries) {
    guestbookEntries = entries.slice();
    if (isGuestbookModalOpen()) renderGuestbookList();
  }

  const guestbook = {
    setEntries: setGuestbookEntries,
    upsertEntry: (entry) => {
      setGuestbookEntries([entry, ...guestbookEntries.filter((e) => e.id !== entry.id)].slice(0, GUESTBOOK_LIMIT));
    },
    removeEntry: (id) => setGuestbookEntries(guestbookEntries.filter((e) => e.id !== id))
  };

  function openGuestbookModal() {
    releasePointer();
    const { currentWorldId, currentWorldMeta } = getState();
    guestbookModalTitle.textContent = isPersonalWorld()
      ? `${currentWorldMeta.ownerName || currentWorldId} 방명록`
      : "311동 캠퍼스 방명록";
    renderGuestbookList();
    guestbookModal.classList.remove("hidden");
    // The key that opened the window must not end up as text in the field.
    timers.after(40, () => {
      if (isGuestbookModalOpen()) guestbookInput.focus();
    });
  }

  function closeGuestbookModal() {
    guestbookModal.classList.add("hidden");
    relockPointerIfPlaying();
  }

  if (btnHudGuestbook) {
    btnHudGuestbook.addEventListener("click", () => {
      btnHudGuestbook.blur();
      openGuestbookModal();
    }, { signal });
  }
  onClick(byId("btn-guestbook-close"), closeGuestbookModal);
  onBackdropClick(guestbookModal, closeGuestbookModal);
  let isPostingGuestbook = false;
  on(byId("guestbook-form"), "submit", async (e) => {
    e.preventDefault();
    const message = guestbookInput.value.trim();
    if (!message || isPostingGuestbook) return;
    if (!deps.isConnected()) {
      showToast("서버에 연결된 뒤 방명록을 남길 수 있습니다.");
      return;
    }
    isPostingGuestbook = true;
    const res = await postAction({ action: "guestbook_add", message });
    isPostingGuestbook = false;
    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => null) : null;
      showToast((err && err.error) || "방명록 작성 실패");
      return;
    }
    guestbookInput.value = "";
    showToast("방명록을 남겼습니다!");
  });

  // -- Info board: schedules and posters ----------------------------------------------------------

  const infoBoardModal = byId("info-board-modal");
  const infoBoardLink = byId("info-board-link");

  function isInfoBoardModalOpen() {
    return isShown(infoBoardModal);
  }

  function openInfoBoardModal({ title, meta, body, link }) {
    releasePointer();
    byId("info-board-title").textContent = title || "연구실 안내";
    byId("info-board-meta").textContent = meta || "";
    byId("info-board-body").textContent = body || "";
    const isSafeLink = typeof link === "string" && /^https:\/\//i.test(link);
    if (isSafeLink) infoBoardLink.href = link;
    else infoBoardLink.removeAttribute("href");
    infoBoardLink.classList.toggle("hidden", !isSafeLink);
    infoBoardModal.classList.remove("hidden");
  }

  function closeInfoBoardModal() {
    infoBoardModal.classList.add("hidden");
    relockPointerIfPlaying();
  }

  function formatScheduleEvent(ev) {
    const until = ev.endDate && ev.endDate !== ev.date ? ` ~ ${ev.endDate}` : "";
    const when = `${ev.date}${until}${ev.time ? ` ${ev.time}` : ""}`;
    const where = ev.location ? ` (${ev.location})` : "";
    const who = ev.presenters.length ? `\n   발표: ${ev.presenters.join(", ")}` : "";
    return `• [${when}] ${ev.title}${where}${who}`;
  }

  function openScheduleDetailModal(boardTitle, variant) {
    const isPavilion = variant === "pavilion";
    const ashtrayText = `오늘 흡연장 공용 재떨이: ${ashtray.count}개비 (자정 KST 초기화)`;
    if (labSchedule.status !== "ready") {
      openInfoBoardModal({
        title: boardTitle,
        meta: isPavilion ? ashtrayText : "연구실 멤버 전용",
        body: labSchedule.status === "loading"
          ? "연구실 일정을 불러오는 중입니다. 잠시 후 다시 열어 주세요."
          : "연구실 일정은 GitHub로 로그인한 연구실 멤버에게만 공개됩니다.\n(메뉴에서 연구실 GitHub 계정으로 로그인해 주세요.)"
      });
      return;
    }
    const { events } = labSchedule;
    openInfoBoardModal({
      title: boardTitle,
      meta: isPavilion ? ashtrayText : `DI-LAB 향후 2주 일정 (${events.length}건)`,
      body: events.length ? events.map(formatScheduleEvent).join("\n\n") : "향후 2주간 예정된 연구실 일정이 없습니다."
    });
  }

  onClick(byId("btn-info-board-close"), closeInfoBoardModal);
  onBackdropClick(infoBoardModal, closeInfoBoardModal);

  // -- "Since your last visit" card ---------------------------------------------------------------

  const sinceVisitCard = byId("since-visit-card");
  const sinceVisitList = byId("since-visit-list");
  let sinceVisitHideTimer = null;
  let pendingSinceLastVisit = false;
  let lastVisitSummaryShownFor = "";
  let latestInitActivity = [];

  function dismissSinceVisitCard() {
    if (sinceVisitHideTimer !== null) timers.cancel(sinceVisitHideTimer);
    sinceVisitHideTimer = null;
    if (sinceVisitCard) sinceVisitCard.classList.add("hidden");
  }
  onClick(byId("btn-since-visit-close"), dismissSinceVisitCard);

  // Reads the previous visit and stores this one. 0 on a first visit or with blocked storage.
  function swapLastVisitTime(worldId) {
    const visitKey = `${LAST_VISIT_KEY_PREFIX}${worldId}`;
    try {
      const prevMs = Number(localStorage.getItem(visitKey)) || 0;
      localStorage.setItem(visitKey, String(Date.now()));
      return prevMs;
    } catch (_) {
      return 0;
    }
  }

  // Shows once per world and visit, as soon as both the server data and the player are in.
  function showSinceLastVisitCard() {
    if (!pendingSinceLastVisit || !sinceVisitCard || !deps.isPlaying()) return;
    pendingSinceLastVisit = false;
    const { currentWorldId, authState } = getState();
    if (lastVisitSummaryShownFor === currentWorldId) return;
    lastVisitSummaryShownFor = currentWorldId;
    const prevMs = swapLastVisitTime(currentWorldId);
    if (!prevMs) return;

    const myKey = getOwnerKey(authState);
    const isByOthers = (key) => !myKey || normKey(key) !== myKey;
    const newGuestbook = guestbookEntries.filter((e) => e.createdAt > prevMs && isByOthers(e.authorKey)).length;
    const totalEdits = latestInitActivity
      .filter((a) => a.lastTs * 1000 > prevMs && isByOthers(a.actorKey))
      .reduce((sum, a) => sum + (a.edits || 0), 0);

    const bullets = [];
    if (newGuestbook > 0) bullets.push(`새 방명록 ${newGuestbook}건이 올라왔습니다.`);
    if (totalEdits > 0) bullets.push(`최근 7일간 다른 멤버가 블록 ${totalEdits}곳을 꾸몄습니다.`);
    if (!isPersonalWorld() && ashtray.count > 0) bullets.push(`오늘 흡연장 공용 재떨이: ${ashtray.count}개비`);
    if (labSchedule.status === "ready" && labSchedule.events.length > 0) {
      const nextEv = labSchedule.events[0];
      bullets.push(`다음 일정: ${nextEv.date.slice(5)} ${nextEv.title}`);
    }
    if (bullets.length === 0) return;
    sinceVisitList.innerHTML = "";
    bullets.forEach((line) => {
      const li = document.createElement("li");
      li.textContent = line;
      sinceVisitList.appendChild(li);
    });
    dismissSinceVisitCard();
    sinceVisitCard.classList.remove("hidden");
    sinceVisitHideTimer = timers.after(SINCE_VISIT_CARD_MS, dismissSinceVisitCard);
  }

  // -- World portal -------------------------------------------------------------------------------

  const portalModal = byId("portal-modal");
  const portalCurrentLabel = byId("portal-current-label");
  const portalOwnerControls = byId("portal-owner-controls");
  const portalWorldListEl = byId("portal-world-list");
  const btnPortalMain = byId("btn-portal-main");
  const btnPortalToggleVisitors = byId("btn-portal-toggle-visitors");
  const btnPortalResetMine = byId("btn-portal-reset-mine");
  let directoryGeneration = 0;

  function isPortalModalOpen() {
    return isShown(portalModal);
  }

  function closePortalModal(relock) {
    portalModal.classList.add("hidden");
    if (relock) relockPointerIfPlaying();
  }

  const getNextAccess = (access) =>
    VISITOR_ACCESS_LEVELS[(VISITOR_ACCESS_LEVELS.indexOf(access) + 1) % VISITOR_ACCESS_LEVELS.length];

  function syncPortalModalUI() {
    const { currentWorldId, currentWorldMeta } = getState();
    portalCurrentLabel.textContent = isPersonalWorld()
      ? `월드 포탈 · 현재: ${currentWorldMeta.ownerName || currentWorldId.slice(5)}의 개인 월드 (64×64)`
      : "월드 포탈 · 현재: 311 메인 월드 (128×128)";
    btnPortalMain.classList.toggle("hidden", !isPersonalWorld());
    const showOwner = isMyPersonalWorld();
    portalOwnerControls.classList.toggle("hidden", !showOwner);
    portalOwnerControls.style.display = showOwner ? "flex" : "none";
    const access = normalizeVisitorAccess(currentWorldMeta.visitorAccess, currentWorldMeta.allowVisitors);
    btnPortalToggleVisitors.textContent =
      `방문자: ${VISITOR_ACCESS_LABELS[access]} (클릭 → ${VISITOR_ACCESS_LABELS[getNextAccess(access)]})`;
  }

  // Lists the player's own world in the public directory. The directory is only a convenience, so a
  // failed request is left for the next visit.
  async function registerMyPersonalWorld(wid, visitorAccessOpt) {
    const ticket = deps.getTicket();
    if (!MP_WORKER_ORIGIN || !ticket || !isPersonalWorldId(wid)) return;
    const { authState } = getState();
    const isSignedIn = !authState.isGuest || authState.isGoogleVisitor;
    const ownerName = isSignedIn ? authState.name : `게스트(${wid.slice(-5)})`;
    const payload = {
      worldId: wid,
      // A visitor's key goes out exactly as the server issued it.
      ownerKey: authState.isGuest ? authState.guestOwnerKey || wid.replace(/^home-/, "") : normKey(authState.ghLogin),
      ownerName,
      title: `${ownerName}의 개인 월드`
    };
    // Both fields go out so an older registry that only knows allowVisitors stays in step.
    if (visitorAccessOpt !== undefined) {
      payload.visitorAccess = normalizeVisitorAccess(visitorAccessOpt, false);
      payload.allowVisitors = payload.visitorAccess !== "view";
    }
    await fetch(`${MP_WORKER_ORIGIN}/api/worlds`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-YHIH-Ticket": ticket },
      body: JSON.stringify(payload)
    }).catch(() => null);
  }

  function showDirectoryNotice(text) {
    portalWorldListEl.innerHTML = "";
    const el = document.createElement("div");
    el.className = "work-desc";
    el.style.padding = "10px";
    el.textContent = text;
    portalWorldListEl.appendChild(el);
  }

  function createDirectoryRow(w) {
    const row = document.createElement("div");
    row.className = "shop-card-item";
    row.style.cssText =
      "display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.72);border:1px solid rgba(148,163,184,0.22);margin-bottom:8px;";
    const info = document.createElement("div");
    info.style.cssText = "min-width:0;overflow-wrap:anywhere;";
    const title = document.createElement("div");
    title.style.cssText = "font-weight:700;color:#f8fafc;font-size:13.5px;";
    title.textContent = w.title || w.ownerName || w.worldId;
    const access = normalizeVisitorAccess(w.visitorAccess, Boolean(w.allowVisitors));
    const details = document.createElement("div");
    details.className = "mono";
    details.style.cssText = "font-size:11px;color:#94a3b8;";
    details.innerHTML = `64×64 <span class="world-access-badge access-${access}">${VISITOR_ACCESS_LABELS[access]}</span>`;
    info.appendChild(title);
    info.appendChild(details);

    const isCurrent = w.worldId === getState().currentWorldId;
    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "hud-btn";
    goBtn.style.flexShrink = "0";
    goBtn.textContent = isCurrent ? "현재 위치" : "놀러가기 →";
    goBtn.disabled = isCurrent;
    if (!isCurrent) {
      goBtn.style.borderColor = "#2dd4bf";
      goBtn.style.color = "#99f6e4";
      onDrawnClick(goBtn,() => deps.switchWorld(w.worldId, w));
    }
    row.appendChild(info);
    row.appendChild(goBtn);
    return row;
  }

  async function loadPortalWorldDirectory() {
    const generation = ++directoryGeneration;
    if (OFFLINE_DEV_PREVIEW || !MP_WORKER_ORIGIN) {
      showDirectoryNotice("서버에 연결되지 않아 다른 개인 월드 목록을 표시할 수 없습니다.");
      return;
    }
    showDirectoryNotice("개인 월드 목록을 불러오는 중...");
    let worlds = null;
    try {
      const res = await fetch(`${MP_WORKER_ORIGIN}/api/worlds`, { cache: "no-store" });
      const json = res.ok ? await res.json() : null;
      if (json && Array.isArray(json.worlds)) worlds = json.worlds;
    } catch (_) {
      worlds = null;
    }
    if (generation !== directoryGeneration) return;
    if (!worlds) {
      showDirectoryNotice("개인 월드 목록을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.");
      return;
    }
    if (worlds.length === 0) {
      showDirectoryNotice("아직 등록된 다른 개인 월드가 없습니다. 상단의 [내 개인 월드 가기]를 눌러 첫 번째 개인 월드를 열어보세요!");
      return;
    }
    portalWorldListEl.innerHTML = "";
    worlds.forEach((w) => portalWorldListEl.appendChild(createDirectoryRow(w)));
  }

  function openPortalModal() {
    deps.closeMenus();
    releasePointer();
    syncPortalModalUI();
    portalModal.classList.remove("hidden");
    loadPortalWorldDirectory();
  }

  onClick(byId("btn-hud-portal"), openPortalModal);
  onClick(byId("btn-portal-close"), () => closePortalModal(true));
  onBackdropClick(portalModal, () => closePortalModal(true));
  onClick(byId("btn-portal-my-home"), () => {
    const { authState } = getState();
    const myId = deps.getMyPersonalWorldId();
    const isSignedIn = !authState.isGuest || authState.isGoogleVisitor;
    deps.switchWorld(myId, {
      ownerKey: getOwnerKey(authState) || myId.replace(/^home-/, ""),
      ownerName: isSignedIn ? authState.name : `게스트(${myId.slice(-5)})`
    });
  });
  onClick(btnPortalMain, () => deps.switchWorld("main"));
  if (btnPortalToggleVisitors) {
    btnPortalToggleVisitors.addEventListener("click", async () => {
      if (!isMyPersonalWorld()) return;
      const { currentWorldId, currentWorldMeta, authState } = getState();
      const access = normalizeVisitorAccess(currentWorldMeta.visitorAccess, currentWorldMeta.allowVisitors);
      const nextAccess = getNextAccess(access);
      const nextAllow = nextAccess !== "view";
      const res = await postAction({
        action: "world_settings",
        visitorAccess: nextAccess,
        allowVisitors: nextAllow,
        ownerName: currentWorldMeta.ownerName || authState.name,
        name: authState.name,
        ghLogin: authState.ghLogin
      });
      if (getState().currentWorldId !== currentWorldId) return;
      if (!res || !res.ok) {
        const err = res ? await res.json().catch(() => null) : null;
        showToast((err && err.error) || "방문자 설정을 바꾸지 못했습니다.");
        return;
      }
      dispatch({ type: "world/meta", meta: { visitorAccess: nextAccess, allowVisitors: nextAllow } });
      registerMyPersonalWorld(currentWorldId, nextAccess);
      syncPortalModalUI();
      showToast(ACCESS_TOASTS[nextAccess]);
    }, { signal });
  }
  if (btnPortalResetMine) {
    btnPortalResetMine.addEventListener("click", async () => {
      if (!isMyPersonalWorld()) return;
      if (!confirmWorldReset() || !(await requestWorldReset())) return;
      closePortalModal(true);
    }, { signal });
  }

  // -- World reset --------------------------------------------------------------------------------

  function confirmWorldReset() {
    const { currentWorldId } = getState();
    const typed = window.prompt(
      `모든 블록·가구·방 배정이 지워집니다.\n계속하려면 월드 ID(${currentWorldId}) 또는 "초기화"를 입력하세요.`
    );
    if (typed === null) return false;
    if (isResetConfirmed(typed, currentWorldId)) return true;
    showToast("입력한 내용이 달라 초기화하지 않았습니다.");
    return false;
  }

  // Resolves to false when the reset did not go through, so the caller keeps the world as it is.
  // The server's world_reset broadcast wipes every client, this one included.
  async function requestWorldReset() {
    const { authState, currentWorldId } = getState();
    const res = await postAction({ action: "reset", name: authState.name, ghLogin: authState.ghLogin });
    if (res ? !res.ok : !OFFLINE_DEV_PREVIEW) {
      const errJson = res ? await res.json().catch(() => null) : null;
      showToast((errJson && errJson.error) || "월드를 초기화하지 못했습니다.");
      return false;
    }
    if (!deps.isConnected() && getState().currentWorldId === currentWorldId) {
      dispatch({ type: "world/reset", by: authState.name });
    }
    return true;
  }

  on(byId("btn-reset-world"), "click", async () => {
    if (!getState().authState.isHuiyeol) {
      showToast("초기화 권한이 없습니다.");
      return;
    }
    if (!confirmWorldReset() || !(await requestWorldReset())) return;
    relockPointerIfPlaying();
  });

  // -- Patch notes, version gate and idle notice --------------------------------------------------

  const patchNotesModal = byId("patch-notes-modal");
  const versionGateOverlay = byId("version-gate-overlay");
  const idleKickOverlay = byId("idle-kick-overlay");

  function isPatchNotesModalOpen() {
    return isShown(patchNotesModal);
  }

  function maybeShowPatchNotes() {
    const vBadge = document.getElementById("menu-version-badge");
    if (vBadge) vBadge.textContent = `v${CLIENT_VERSION}`;
    const pTitle = document.getElementById("patch-notes-title");
    if (pTitle) pTitle.textContent = `UPDATE v${CLIENT_VERSION} · 업데이트 공지`;
    // Auto-open once per release; the menu button can always reopen it.
    let seenVersion = "";
    try {
      seenVersion = localStorage.getItem(PATCH_SEEN_KEY) || "";
    } catch (_) {
      // Blocked storage: show the notes, there is no record of an earlier visit.
    }
    if (seenVersion !== CLIENT_VERSION) patchNotesModal.classList.remove("hidden");
  }

  function dismissPatchNotes() {
    try {
      localStorage.setItem(PATCH_SEEN_KEY, CLIENT_VERSION);
    } catch (_) {
      // Blocked storage: the notes open again next time.
    }
    patchNotesModal.classList.add("hidden");
  }

  onClick(byId("btn-open-patch-notes"), () => patchNotesModal.classList.remove("hidden"));
  onClick(byId("btn-patch-close"), dismissPatchNotes);
  onClick(byId("btn-patch-ok"), dismissPatchNotes);
  onClick(byId("btn-version-reload"), () => window.location.reload());
  onClick(byId("btn-idle-reconnect"), () => window.location.reload());

  // Resolves to true when a newer release is deployed. The game then waits for a reload.
  async function checkClientVersion() {
    let deployed = "";
    try {
      const res = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" });
      const data = res.ok ? await res.json() : null;
      deployed = (data && data.version) || "";
    } catch (_) {
      deployed = ""; // offline: ask again on the next check
    }
    if (signal.aborted || !deployed || deployed === CLIENT_VERSION) return false;
    versionGateOverlay.classList.remove("hidden");
    const btnPlay = byId("btn-play");
    if (btnPlay) btnPlay.disabled = true;
    return true;
  }

  // -- Shared -------------------------------------------------------------------------------------

  const visitorLogsModal = byId("visitor-logs-modal"); // filled by auth-ui.js

  function isAnyModalOpen() {
    return (
      isSamtanModalOpen() ||
      isPortalModalOpen() ||
      isGuestbookModalOpen() ||
      isInfoBoardModalOpen() ||
      isShown(visitorLogsModal) ||
      isPatchNotesModalOpen()
    );
  }

  // Esc: closes the window on top. Returns false when none was open.
  function closeTopModal() {
    if (isInfoBoardModalOpen()) closeInfoBoardModal();
    else if (isGuestbookModalOpen()) closeGuestbookModal();
    else if (isSamtanModalOpen()) closeSamtanModal();
    else if (isShown(visitorLogsModal)) visitorLogsModal.classList.add("hidden");
    else if (isPatchNotesModalOpen()) dismissPatchNotes();
    else if (isPortalModalOpen()) closePortalModal(true);
    else return false;
    return true;
  }

  return {
    guestbook,
    isSamtanModalOpen,
    openSamtanModal,
    closeSamtanModal,
    syncDisplayModal,
    handleDisplayImage,
    openGuestbookModal,
    openInfoBoardModal,
    openScheduleDetailModal,
    openPortalModal,
    closePortalModal,
    syncPortalModalUI,
    registerMyPersonalWorld,
    maybeShowPatchNotes,
    checkClientVersion,
    showIdleKick: () => idleKickOverlay.classList.remove("hidden"),
    isAnyModalOpen,
    closeTopModal,
    showSinceLastVisitCard,
    setSchedule: (next) => { labSchedule = next; },
    setAshtray: (next) => { ashtray = { date: String(next.date || ""), count: Number(next.count) || 0 }; },
    // The server's snapshot of a world arrived.
    handleServerWorld: (msg) => {
      latestInitActivity = Array.isArray(msg.recentActivity) ? msg.recentActivity : [];
      pendingSinceLastVisit = true;
      showSinceLastVisitCard();
    },
    // The player left for another world; nothing here belongs to it yet.
    resetForWorld: () => {
      setGuestbookEntries([]);
      ashtray = { date: "", count: 0 };
      latestInitActivity = [];
      pendingSinceLastVisit = false;
      lastVisitSummaryShownFor = "";
      dismissSinceVisitCard();
      syncDisplayModal();
      syncPortalModalUI();
    }
  };
}

export { formatGuestbookTime, createModals };
