// Your Home Is Here — Auth Menu, Member Link, Face Selector, and Admin Visitor Logs UI (Classic Script)
(function () {
  function readStoredGhToken() {
    try {
      return localStorage.getItem("dilab_gh_token") || sessionStorage.getItem("dilab_gh_token") || "";
    } catch (_) {
      return "";
    }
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
      memberAdminLogsRow,
      normKey
    } = ctx;
    if (!memberLinkBox) return;
    if (authState.isGuest || !authState.ghLogin) {
      memberLinkBox.classList.add("hidden");
      return;
    }
    const core = window.YHIHCore;
    if (!core || !Array.isArray(core.OFFICIAL_LAB_ROSTER)) {
      memberLinkBox.classList.add("hidden");
      return;
    }
    memberLinkBox.classList.remove("hidden");
    const byLogin = (core.memberLinkCache && core.memberLinkCache.byLogin) || {};
    const byMember = (core.memberLinkCache && core.memberLinkCache.byMember) || {};
    const linkedName =
      typeof core.getLinkedMemberName === "function"
        ? core.getLinkedMemberName(authState.ghLogin)
        : byLogin[String(authState.ghLogin || "").trim().toLowerCase()] || "";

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
        const ph = document.createElement("option");
        ph.value = "";
        ph.textContent = `본인 이름 선택 (공식 명단 ${core.OFFICIAL_LAB_ROSTER.length}명)`;
        memberLinkSelect.appendChild(ph);
        core.OFFICIAL_LAB_ROSTER.forEach((m) => {
          const opt = document.createElement("option");
          opt.value = m.nameKo;
          const owner = byMember[m.nameKo];
          if (owner) {
            opt.disabled = true;
            opt.textContent = `${m.nameKo} (연동됨 @${owner})`;
          } else {
            opt.textContent = `${m.nameKo} (${m.nameEn})`;
          }
          memberLinkSelect.appendChild(opt);
        });
        if (prevVal && !byMember[prevVal]) memberLinkSelect.value = prevVal;
      }
      if (memberLinkForm) memberLinkForm.classList.remove("hidden");
    }

    if (memberAdminUnlinkRow && memberUnlinkSelect) {
      if (authState.isHuiyeol) {
        const selfKey = normKey(authState.ghLogin);
        const linkedEntries = Object.keys(byMember).filter((name) => !selfKey || normKey(byMember[name]) !== selfKey);
        if (linkedEntries.length > 0) {
          memberUnlinkSelect.innerHTML = "";
          const ph = document.createElement("option");
          ph.value = "";
          ph.textContent = `관리자 연동 해제 (${linkedEntries.length}명 연동됨)`;
          memberUnlinkSelect.appendChild(ph);
          linkedEntries.forEach((name) => {
            const opt = document.createElement("option");
            opt.value = name;
            opt.textContent = `${name} ↔ @${byMember[name]}`;
            memberUnlinkSelect.appendChild(opt);
          });
          memberAdminUnlinkRow.classList.remove("hidden");
        } else {
          memberAdminUnlinkRow.classList.add("hidden");
        }
      } else {
        memberAdminUnlinkRow.classList.add("hidden");
      }
    }
    if (memberAdminLogsRow) {
      memberAdminLogsRow.classList.toggle("hidden", !authState.isHuiyeol);
    }
  }

  function populateFaceSelectOptions(faceSelectEl, customFaceUvKey) {
    if (!faceSelectEl) return;
    const core = window.YHIHCore;
    const roster = (core && Array.isArray(core.OFFICIAL_LAB_ROSTER)) ? core.OFFICIAL_LAB_ROSTER : [];
    let savedFace = "";
    try {
      savedFace = localStorage.getItem(customFaceUvKey) || "";
    } catch (_) {}
    faceSelectEl.innerHTML = "";
    const autoOpt = document.createElement("option");
    autoOpt.value = "";
    autoOpt.textContent = "자동 매칭 (기본)";
    faceSelectEl.appendChild(autoOpt);
    roster.forEach((m) => {
      const rawFace = m && (m.faceUv || m.faceFile);
      if (!rawFace) return;
      const resolved = core && typeof core.resolveAsset === "function" ? core.resolveAsset(rawFace) : rawFace;
      const opt = document.createElement("option");
      opt.value = resolved;
      opt.textContent = m.nameKo || m.nameEn || m.id;
      faceSelectEl.appendChild(opt);
    });
    if (savedFace && Array.from(faceSelectEl.options).some((o) => o.value === savedFace)) {
      faceSelectEl.value = savedFace;
    } else {
      faceSelectEl.value = "";
    }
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
      } else {
        btnPlay.textContent = "로그인 후 311동 입장";
      }
    }
    if (typeof onSyncAfterRefresh === "function") onSyncAfterRefresh();
  }

  async function loadAdminVisitorLogs(ctx) {
    const { authState, visitorLogsBody, visitorLogsSummary, mpWorkerOrigin, formatKoreanTime, showToast } = ctx;
    if (!authState.isHuiyeol || !visitorLogsBody || !mpWorkerOrigin) return;
    const tok = readStoredGhToken();
    if (!tok) return;
    if (visitorLogsSummary) visitorLogsSummary.textContent = "방문자 기록 불러오는 중...";
    visitorLogsBody.innerHTML = "";
    try {
      const r = await window.YHIHNet.fetchGuestLogs(mpWorkerOrigin, tok);
      const json = await r.json().catch(() => null);
      if (!r.ok || !json || !json.ok) {
        if (visitorLogsSummary) visitorLogsSummary.textContent = (json && json.error) || `불러오기 실패 (HTTP ${r.status})`;
        return;
      }
      if (visitorLogsSummary) {
        visitorLogsSummary.textContent = `총 방문자 ${json.totalVisitors || 0}명 · 누적 접속 ${json.totalVisits || 0}회`;
      }
      const logs = Array.isArray(json.logs) ? json.logs : [];
      if (logs.length === 0) {
        const empty = document.createElement("div");
        empty.className = "mono";
        empty.style.cssText = "font-size:12px;color:#94a3b8;padding:12px;text-align:center;";
        empty.textContent = "아직 Google 로그인 방문자 기록이 없습니다.";
        visitorLogsBody.appendChild(empty);
        return;
      }
      logs.forEach((item) => {
        const card = document.createElement("div");
        card.style.cssText =
          "display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px;border-radius:10px;background:rgba(30,41,59,0.72);border:1px solid rgba(148,163,184,0.22);";
        const info = document.createElement("div");
        info.style.cssText = "min-width:0;flex:1;";

        const title = document.createElement("div");
        title.style.cssText = "font-weight:700;font-size:13px;color:#f8fafc;";
        title.textContent = item.affiliation ? `${item.name} (${item.affiliation})` : item.name;
        info.appendChild(title);

        const emailEl = document.createElement("div");
        emailEl.className = "mono";
        emailEl.style.cssText = "font-size:11.5px;color:#5eead4;word-break:break-all;";
        emailEl.textContent = item.email;
        info.appendChild(emailEl);

        const meta = document.createElement("div");
        meta.className = "mono";
        meta.style.cssText = "font-size:10.5px;color:#94a3b8;margin-top:3px;";
        meta.textContent = `최근 ${formatKoreanTime(item.lastSeenAt)} · ${item.visitCount}회 · ${item.device || "-"} · 월드 ${item.worldId || "main"}`;
        info.appendChild(meta);

        const actions = document.createElement("div");
        actions.style.cssText = "display:flex;flex-direction:column;gap:4px;";
        const btnRevoke = document.createElement("button");
        btnRevoke.type = "button";
        btnRevoke.className = "hud-btn";
        btnRevoke.style.cssText = "font-size:11px;padding:4px 8px;border-color:#f43f5e;color:#fda4af;";
        btnRevoke.textContent = "세션 차단";
        btnRevoke.addEventListener("click", async () => {
          if (!window.confirm(`${item.name} (${item.email})의 활성 세션을 즉시 차단할까요?`)) return;
          btnRevoke.disabled = true;
          try {
            const res = await window.YHIHNet.postGuestLogAction(mpWorkerOrigin, tok, { action: "revoke", email: item.email });
            const j = await res.json().catch(() => null);
            if (!res.ok || (j && j.ok === false)) {
              showToast((j && j.error) || `세션 차단 실패 (HTTP ${res.status})`);
              return;
            }
            showToast(`${item.name}님의 세션을 차단했습니다.`);
            loadAdminVisitorLogs(ctx);
          } catch (_) {
            showToast("네트워크 오류로 세션을 차단하지 못했습니다.");
          } finally {
            btnRevoke.disabled = false;
          }
        });
        actions.appendChild(btnRevoke);

        const btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.className = "hud-btn";
        btnDel.style.cssText = "font-size:11px;padding:4px 8px;";
        btnDel.textContent = "기록 삭제";
        btnDel.addEventListener("click", async () => {
          btnDel.disabled = true;
          try {
            const res = await window.YHIHNet.postGuestLogAction(mpWorkerOrigin, tok, { action: "delete", id: item.id });
            const j = await res.json().catch(() => null);
            if (!res.ok || (j && j.ok === false)) {
              showToast((j && j.error) || `기록 삭제 실패 (HTTP ${res.status})`);
              return;
            }
            loadAdminVisitorLogs(ctx);
          } catch (_) {
            showToast("네트워크 오류로 기록을 삭제하지 못했습니다.");
          } finally {
            btnDel.disabled = false;
          }
        });
        actions.appendChild(btnDel);

        card.appendChild(info);
        card.appendChild(actions);
        visitorLogsBody.appendChild(card);
      });
    } catch (_) {
      if (visitorLogsSummary) visitorLogsSummary.textContent = "네트워크 오류로 불러오지 못했습니다.";
    }
  }

  window.YHIHAuthUI = Object.freeze({
    readStoredGhToken,
    renderMemberLinkBox,
    populateFaceSelectOptions,
    refreshAuthMenuUI,
    loadAdminVisitorLogs
  });
})();
