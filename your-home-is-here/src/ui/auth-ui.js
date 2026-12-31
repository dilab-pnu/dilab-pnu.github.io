// Your Home Is Here — sign-in area of the menu: identity card, member link, face selector and the
// admin's visitor log. Network calls arrive as ports, so this module only touches the DOM.

import { CUSTOM_FACE_UV_KEY } from "../data/constants.js";
import { normKey } from "../core/permissions.js";

function appendOption(selectEl, value, text, isDisabled) {
  const opt = document.createElement("option");
  opt.value = value;
  opt.textContent = text;
  if (isDisabled) opt.disabled = true;
  selectEl.appendChild(opt);
}

function renderMemberLinkBox(ctx) {
  const {
    authState,
    memberLinkBox,
    memberLinkStatus,
    memberLinkForm,
    memberLinkSelect,
    memberAdminUnlinkRow,
    memberUnlinkSelect,
    memberAdminLogsRow
  } = ctx;
  if (!memberLinkBox) return;
  const core = window.YHIHCore;
  if (authState.isGuest || !authState.ghLogin || !core || !Array.isArray(core.OFFICIAL_LAB_ROSTER)) {
    memberLinkBox.classList.add("hidden");
    return;
  }
  memberLinkBox.classList.remove("hidden");
  const byMember = (core.memberLinkCache && core.memberLinkCache.byMember) || {};
  const linkedName = core.getLinkedMemberName(authState.ghLogin);

  if (linkedName) {
    if (memberLinkStatus) {
      memberLinkStatus.textContent = `연구실 멤버 연동 완료: ${linkedName} (@${authState.ghLogin})`;
      memberLinkStatus.style.color = "#0f5c57";
    }
    if (memberLinkForm) memberLinkForm.classList.add("hidden");
  } else {
    if (memberLinkStatus) {
      memberLinkStatus.textContent = "공식 연구실 명단에서 본인 이름을 선택해 1회 연동하세요. (명단 외 등록 불가)";
      memberLinkStatus.style.color = "#b45309";
    }
    if (memberLinkSelect) {
      const prevVal = memberLinkSelect.value;
      memberLinkSelect.innerHTML = "";
      appendOption(memberLinkSelect, "", `본인 이름 선택 (공식 명단 ${core.OFFICIAL_LAB_ROSTER.length}명)`);
      core.OFFICIAL_LAB_ROSTER.forEach((m) => {
        const owner = byMember[m.nameKo];
        if (owner) appendOption(memberLinkSelect, m.nameKo, `${m.nameKo} (연동됨 @${owner})`, true);
        else appendOption(memberLinkSelect, m.nameKo, `${m.nameKo} (${m.nameEn})`);
      });
      if (prevVal && !byMember[prevVal]) memberLinkSelect.value = prevVal;
    }
    if (memberLinkForm) memberLinkForm.classList.remove("hidden");
  }

  if (memberAdminUnlinkRow && memberUnlinkSelect) {
    const selfKey = normKey(authState.ghLogin);
    const linkedEntries = authState.isHuiyeol
      ? Object.keys(byMember).filter((name) => normKey(byMember[name]) !== selfKey)
      : [];
    if (linkedEntries.length > 0) {
      memberUnlinkSelect.innerHTML = "";
      appendOption(memberUnlinkSelect, "", `관리자 연동 해제 (${linkedEntries.length}명 연동됨)`);
      linkedEntries.forEach((name) => appendOption(memberUnlinkSelect, name, `${name} ↔ @${byMember[name]}`));
    }
    memberAdminUnlinkRow.classList.toggle("hidden", linkedEntries.length === 0);
  }
  if (memberAdminLogsRow) memberAdminLogsRow.classList.toggle("hidden", !authState.isHuiyeol);
}

function readSavedFace() {
  try {
    return localStorage.getItem(CUSTOM_FACE_UV_KEY) || "";
  } catch (_) {
    return "";
  }
}

function populateFaceSelectOptions(faceSelectEl) {
  if (!faceSelectEl) return;
  const core = window.YHIHCore;
  const roster = (core && core.OFFICIAL_LAB_ROSTER) || [];
  const savedFace = readSavedFace();
  faceSelectEl.innerHTML = "";
  appendOption(faceSelectEl, "", "자동 매칭 (기본)");
  roster.forEach((m) => {
    const rawFace = m && (m.faceUv || m.faceFile);
    if (rawFace) appendOption(faceSelectEl, core.resolveAsset(rawFace), m.nameKo || m.nameEn || m.id);
  });
  const hasSavedFace = Array.from(faceSelectEl.options).some((o) => o.value === savedFace);
  faceSelectEl.value = hasSavedFace ? savedFace : "";
}

function refreshAuthMenuUI(ctx) {
  const {
    authState,
    wsAuthTicket,
    hasStartedOnce,
    hasVerifiedAccess,
    menuOverlay,
    ghUserName,
    ghUserSub,
    ghAvatarImg,
    btnGithubLogin,
    btnGithubLogout,
    googleLoginWrap,
    authRoleBadge,
    btnPlay,
    onSyncAfterRefresh
  } = ctx;
  const isSignedIn = !authState.isGuest || authState.isGoogleVisitor;
  if (ghUserName) {
    if (!authState.isGuest) {
      ghUserName.textContent = `${authState.name}${authState.ghLogin ? ` (@${authState.ghLogin})` : ""}`;
    } else if (authState.isGoogleVisitor) {
      ghUserName.textContent = `${authState.name} (게스트)`;
    } else {
      ghUserName.textContent = "311동 디지털 트윈 입장";
    }
  }
  if (ghUserSub) {
    if (!authState.isGuest) {
      ghUserSub.textContent = "GitHub 인증 완료 · 311호 방 배정 · 내 얼굴 아바타 · 영구 건축 가능";
    } else if (authState.isGoogleVisitor) {
      ghUserSub.textContent = `Google 게스트 출입증 발급됨 (${authState.guestEmailMasked || "24시간 유지"}) · 탐험·채팅 가능`;
    } else {
      ghUserSub.textContent = "게스트는 Google 1클릭, 연구실 멤버는 GitHub로 바로 입장";
    }
  }
  if (ghAvatarImg) {
    const picUrl = authState.avatarUrl || authState.faceUv;
    if (isSignedIn && picUrl) {
      ghAvatarImg.src = picUrl;
      ghAvatarImg.classList.remove("hidden");
    } else {
      ghAvatarImg.removeAttribute("src");
      ghAvatarImg.classList.add("hidden");
    }
  }
  if (btnGithubLogin) btnGithubLogin.classList.toggle("hidden", isSignedIn);
  if (btnGithubLogout) btnGithubLogout.classList.toggle("hidden", !isSignedIn);
  if (googleLoginWrap) googleLoginWrap.classList.toggle("hidden", isSignedIn);
  if (authRoleBadge) {
    authRoleBadge.textContent = authState.isHuiyeol
      ? "ADMIN"
      : !authState.isGuest
      ? "MEMBER"
      : authState.isGoogleVisitor
      ? "GUEST"
      : "출입증";
    authRoleBadge.classList.toggle("admin", isSignedIn);
  }
  if (btnPlay) {
    const canEnter = hasVerifiedAccess();
    btnPlay.classList.toggle("is-locked", !canEnter);
    if (hasStartedOnce && menuOverlay && menuOverlay.classList.contains("open") && canEnter) {
      btnPlay.textContent = "계속 탐험하기 (RESUME)";
    } else if (!authState.isGuest && wsAuthTicket) {
      btnPlay.textContent = "311동 입장하기 (GitHub)";
    } else if (authState.isGoogleVisitor && wsAuthTicket) {
      btnPlay.textContent = "311동 입장하기 (게스트)";
    } else if (canEnter) {
      btnPlay.textContent = "311동 입장하기 (오프라인)";
    } else {
      btnPlay.textContent = "로그인 후 311동 입장";
    }
  }
  if (typeof onSyncAfterRefresh === "function") onSyncAfterRefresh();
}

function formatKoreanTime(ts) {
  const d = new Date(ts || NaN);
  if (Number.isNaN(d.getTime())) return "-";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Each visitor-log list element remembers its latest load. A reply for an older one is dropped, so
// quick refreshes cannot append the same visitors twice.
const visitorLogGeneration = new WeakMap();

function appendText(parent, className, cssText, text) {
  const el = document.createElement("div");
  if (className) el.className = className;
  el.style.cssText = cssText;
  el.textContent = text;
  parent.appendChild(el);
}

// ctx: { authState, visitorLogsBody, visitorLogsSummary, readToken(), fetchLogs(token),
//        postLogAction(token, body), showToast(text) }
async function loadAdminVisitorLogs(ctx) {
  const { authState, visitorLogsBody, visitorLogsSummary, readToken, fetchLogs, postLogAction, showToast } = ctx;
  if (!authState.isHuiyeol || !visitorLogsBody) return;
  const tok = readToken();
  if (!tok) return;
  const generation = (visitorLogGeneration.get(visitorLogsBody) || 0) + 1;
  visitorLogGeneration.set(visitorLogsBody, generation);
  const isStale = () => visitorLogGeneration.get(visitorLogsBody) !== generation;
  const setSummary = (text) => {
    if (visitorLogsSummary) visitorLogsSummary.textContent = text;
  };

  setSummary("방문자 기록 불러오는 중...");
  visitorLogsBody.innerHTML = "";
  let r = null;
  let json = null;
  try {
    r = await fetchLogs(tok);
    json = r ? await r.json().catch(() => null) : null;
  } catch (_) {
    r = null;
  }
  if (isStale()) return;
  if (!r) {
    setSummary("네트워크 오류로 불러오지 못했습니다.");
    return;
  }
  if (!r.ok || !json || !json.ok) {
    setSummary((json && json.error) || `불러오기 실패 (HTTP ${r.status})`);
    return;
  }
  setSummary(`총 방문자 ${json.totalVisitors || 0}명 · 누적 접속 ${json.totalVisits || 0}회`);
  const logs = Array.isArray(json.logs) ? json.logs : [];
  if (logs.length === 0) {
    appendText(
      visitorLogsBody,
      "mono",
      "font-size:12px;color:#94a3b8;padding:12px;text-align:center;",
      "아직 Google 로그인 방문자 기록이 없습니다."
    );
    return;
  }

  // Runs one admin action on a visitor, then reloads the list.
  const makeActionButton = (label, cssText, { confirmText, body, failText, doneText }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hud-btn";
    btn.style.cssText = `font-size:11px;padding:4px 8px;${cssText}`;
    btn.textContent = label;
    btn.addEventListener("click", async () => {
      if (confirmText && !window.confirm(confirmText)) return;
      btn.disabled = true;
      try {
        const res = await postLogAction(tok, body);
        const j = res ? await res.json().catch(() => null) : null;
        if (!res || !res.ok || (j && j.ok === false)) {
          showToast((j && j.error) || `${failText} (HTTP ${res ? res.status : "-"})`);
          return;
        }
        if (doneText) showToast(doneText);
        loadAdminVisitorLogs(ctx);
      } catch (_) {
        showToast(`네트워크 오류: ${failText}`);
      } finally {
        btn.disabled = false;
      }
    });
    return btn;
  };

  logs.forEach((item) => {
    const card = document.createElement("div");
    card.style.cssText =
      "display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px;border-radius:10px;background:rgba(30,41,59,0.72);border:1px solid rgba(148,163,184,0.22);";
    const info = document.createElement("div");
    info.style.cssText = "min-width:0;flex:1;";
    appendText(
      info,
      "",
      "font-weight:700;font-size:13px;color:#f8fafc;",
      item.affiliation ? `${item.name} (${item.affiliation})` : item.name
    );
    appendText(info, "mono", "font-size:11.5px;color:#5eead4;word-break:break-all;", item.email);
    appendText(
      info,
      "mono",
      "font-size:10.5px;color:#94a3b8;margin-top:3px;",
      `최근 ${formatKoreanTime(item.lastSeenAt)} · ${item.visitCount}회 · ${item.device || "-"} · 월드 ${item.worldId || "main"}`
    );

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;flex-direction:column;gap:4px;";
    actions.appendChild(makeActionButton("세션 차단", "border-color:#f43f5e;color:#fda4af;", {
      confirmText: `${item.name} (${item.email})의 활성 세션을 즉시 차단할까요?`,
      body: { action: "revoke", email: item.email },
      failText: "세션 차단 실패",
      doneText: `${item.name}님의 세션을 차단했습니다.`
    }));
    actions.appendChild(makeActionButton("기록 삭제", "", {
      body: { action: "delete", id: item.id },
      failText: "기록 삭제 실패"
    }));
    card.appendChild(info);
    card.appendChild(actions);
    visitorLogsBody.appendChild(card);
  });
}

// deps:
//   signal             AbortSignal for every listener
//   getState, dispatch, showToast(text)
//   getTicket(), hasVerifiedAccess(), hasStartedOnce()
//   readToken(), fetchLogs(token), postLogAction(token, body)
//   setIdentity(name, ghLogin, avatarUrl), resolveFaceUv(name, ghLogin)
//   onLogin(), onLogout()
//   onIdentityChange()  signs, room HUD and the rest of the menu follow the identity
//   onProfileChange()   name or face changed; tell the other players
function createAuthUi(deps) {
  const { signal, getState, dispatch, showToast } = deps;
  const byId = (id) => document.getElementById(id);
  const menuEls = {
    menuOverlay: byId("menu-overlay"),
    ghUserName: byId("gh-user-name"),
    ghUserSub: byId("gh-user-sub"),
    ghAvatarImg: byId("gh-avatar-img"),
    btnGithubLogin: byId("btn-github-login"),
    btnGithubLogout: byId("btn-github-logout"),
    googleLoginWrap: byId("google-login-wrap"),
    authRoleBadge: byId("auth-role-badge"),
    btnPlay: byId("btn-play")
  };
  const linkEls = {
    memberLinkBox: byId("member-link-box"),
    memberLinkStatus: byId("member-link-status"),
    memberLinkForm: byId("member-link-form"),
    memberLinkSelect: byId("member-link-select"),
    memberAdminUnlinkRow: byId("member-admin-unlink-row"),
    memberUnlinkSelect: byId("member-unlink-select"),
    memberAdminLogsRow: byId("member-admin-logs-row")
  };
  const btnMemberLink = byId("btn-member-link");
  const btnMemberUnlink = byId("btn-member-unlink");
  const faceSelectEl = byId("face-select");
  const visitorLogsModal = byId("visitor-logs-modal");
  const visitorLogsBody = byId("visitor-logs-body");
  const visitorLogsSummary = byId("visitor-logs-summary");

  const on = (el, type, handler) => {
    if (el) el.addEventListener(type, handler, { signal });
  };
  const onClick = (el, handler) => on(el, "click", (e) => {
    e.stopPropagation();
    handler();
  });

  const renderLinkBox = () => renderMemberLinkBox({ authState: getState().authState, ...linkEls });

  function refresh() {
    refreshAuthMenuUI({
      authState: getState().authState,
      wsAuthTicket: deps.getTicket(),
      hasStartedOnce: deps.hasStartedOnce(),
      hasVerifiedAccess: deps.hasVerifiedAccess,
      ...menuEls,
      onSyncAfterRefresh: renderLinkBox
    });
  }

  const loadLogs = () => loadAdminVisitorLogs({
    authState: getState().authState,
    visitorLogsBody,
    visitorLogsSummary,
    readToken: deps.readToken,
    fetchLogs: deps.fetchLogs,
    postLogAction: deps.postLogAction,
    showToast
  });

  async function linkMember() {
    const core = window.YHIHCore;
    const { ghLogin, avatarUrl } = getState().authState;
    const chosen = String(linkEls.memberLinkSelect.value || "").trim();
    if (!chosen) {
      showToast("공식 명단에서 본인 이름을 먼저 선택해 주세요.");
      return;
    }
    const isConfirmed = window.confirm(
      `${chosen}님으로 현재 GitHub 계정(@${ghLogin})을 연동할까요?\n연동 후 오등록 해제는 관리자에게 문의해야 합니다.`
    );
    if (!isConfirmed) return;
    btnMemberLink.disabled = true;
    btnMemberLink.textContent = "연동 중...";
    const res = await core.submitMemberLink(chosen, deps.readToken(), "link");
    btnMemberLink.disabled = false;
    btnMemberLink.textContent = "본인 연동";
    if (!res.ok) {
      showToast(res.error || "멤버 연동에 실패했습니다.");
      await core.fetchMemberLinks(true);
      renderLinkBox();
      return;
    }
    if (getState().authState.ghLogin !== ghLogin) return; // signed out or switched meanwhile
    deps.setIdentity(chosen, ghLogin, avatarUrl);
    deps.onProfileChange();
    showToast(`${chosen}님(@${ghLogin}) 연구실 멤버 연동 완료!`);
  }

  async function unlinkMember() {
    if (!getState().authState.isHuiyeol) return;
    const chosen = String(linkEls.memberUnlinkSelect.value || "").trim();
    if (!chosen) {
      showToast("연동 해제할 멤버를 선택해 주세요.");
      return;
    }
    if (!window.confirm(`${chosen}님의 GitHub 연동을 해제할까요?`)) return;
    btnMemberUnlink.disabled = true;
    const res = await window.YHIHCore.submitMemberLink(chosen, deps.readToken(), "unlink");
    btnMemberUnlink.disabled = false;
    if (!res.ok) {
      showToast(res.error || "연동 해제 실패");
      return;
    }
    renderLinkBox();
    showToast(`${chosen}님 연동이 해제되었습니다.`);
  }

  // Applies the face that now fits the player. Returns whether it changed.
  function refreshFace() {
    const { authState } = getState();
    if (authState.isGuest) return false;
    const faceUv = deps.resolveFaceUv(authState.name, authState.ghLogin);
    if (faceUv === authState.faceUv) return false;
    dispatch({ type: "auth/set", auth: { faceUv } });
    deps.onIdentityChange();
    deps.onProfileChange();
    return true;
  }

  onClick(menuEls.btnGithubLogin, deps.onLogin);
  onClick(menuEls.btnGithubLogout, deps.onLogout);
  onClick(btnMemberLink, linkMember);
  onClick(btnMemberUnlink, unlinkMember);
  onClick(byId("btn-visitor-logs"), () => {
    visitorLogsModal.classList.remove("hidden");
    loadLogs();
  });
  onClick(byId("btn-visitor-logs-refresh"), loadLogs);
  onClick(byId("btn-visitor-logs-close"), () => visitorLogsModal.classList.add("hidden"));
  on(faceSelectEl, "change", () => {
    const val = faceSelectEl.value || "";
    try {
      if (val) localStorage.setItem(CUSTOM_FACE_UV_KEY, val);
      else localStorage.removeItem(CUSTOM_FACE_UV_KEY);
    } catch (_) {
      showToast("브라우저 저장소가 차단되어 얼굴 선택을 저장하지 못했습니다.");
      return;
    }
    refreshFace();
    showToast(val ? "메타랩 얼굴이 적용되었습니다." : "자동 얼굴 매칭으로 복원되었습니다.");
  });

  populateFaceSelectOptions(faceSelectEl);
  if (window.YHIHCore) {
    // The roster has no unsubscribe, so a disposed page ignores the call.
    window.YHIHCore.onRosterUpdated(() => {
      if (signal.aborted) return;
      populateFaceSelectOptions(faceSelectEl);
      renderLinkBox();
      refreshFace();
    });
  }

  return { refresh };
}

export {
  renderMemberLinkBox,
  populateFaceSelectOptions,
  refreshAuthMenuUI,
  formatKoreanTime,
  loadAdminVisitorLogs,
  createAuthUi
};
