// DI Lab @ PNU — Built-in Web Admin Studio (#admin) Modular Entry Point
// Pure Native ESM: coordinates shared store, GitHub atomic commits, OAuth/Org auth, and pluggable tab modules.

import {
  getAdminConfig,
  adminState,
  adminRuntime,
  setBanner,
  resetAdminAuthState,
  getDirtyDomains,
  downloadContentBackup,
  resolvePreviewSrc,
  hasUnsavedAdminChanges,
  esc
} from "./store.js";
import { DILabAdminGit, publishChangesToGitHub } from "./github.js";
import {
  bindAdminOAuthListener,
  tryRestoreSavedAdminSession,
  startOneClickGitHubPopup,
  authenticateWithToken,
  submitApprovalRequest,
  loadOrgAndTeamApprovals,
  renderLoginGate,
  renderPendingApprovalScreen
} from "./auth.js";
import { publicationsTab } from "./tabs/publications.js";
import { newsTab } from "./tabs/news.js";
import { membersTab } from "./tabs/members.js";
import { photosTab } from "./tabs/photos.js";
import { siteTab } from "./tabs/site.js";
import { gamesTab } from "./tabs/games.js";
import { accessTab } from "./tabs/access.js";
import { visitorsTab, loadSiteVisits } from "./tabs/visitors.js";

export const ADMIN_TABS = [
  publicationsTab,
  newsTab,
  membersTab,
  photosTab,
  siteTab,
  gamesTab,
  accessTab,
  visitorsTab
];

const TAB_BY_ID = new Map(ADMIN_TABS.map((t) => [t.id, t]));

export function renderDILabAdmin() {
  if (window.__dilabAdminInitialTab) {
    const wanted = String(window.__dilabAdminInitialTab);
    if (TAB_BY_ID.has(wanted)) {
      adminState.tab = wanted;
    }
    window.__dilabAdminInitialTab = "";
  }
  if (adminState.stage === "logged_out" || adminState.stage === "checking") {
    return renderLoginGate();
  }
  if (adminState.stage === "unapproved_org_member") {
    return renderPendingApprovalScreen();
  }

  const D = window.LAB_DATA;
  const isMaintainer = adminState.role === "maintainer" || adminState.stage === "local_preview";
  const visibleTabs = ADMIN_TABS.filter((t) => !t.maintainerOnly || isMaintainer);

  const curTabDef = TAB_BY_ID.get(adminState.tab);
  if (!curTabDef || (curTabDef.maintainerOnly && !isMaintainer)) {
    adminState.tab = "publications";
  }

  const activeTabDef = TAB_BY_ID.get(adminState.tab) || publicationsTab;
  const tabHtml = activeTabDef.render(D);
  const { ORG_NAME } = getAdminConfig();

  return `
    <div class="container admin-shell">
      <div class="admin-topbar">
        <div>
          <div class="page-eyebrow" style="margin-bottom:4px;">DILAB-PNU CONTENT STUDIO</div>
          <h1 class="page-title" style="font-size:28px;">연구실 사이트 관리자 스튜디오</h1>
          <div style="font-size:13px;color:var(--ink-secondary);margin-top:4px;">
            접속자: <strong>@${esc(adminState.user ? adminState.user.login : "local-admin")}</strong>
            (${isMaintainer ? "⭐ Maintainer" : "✓ 조직원 편집자"})
            · 조직: <span class="mono">${ORG_NAME}</span>
          </div>
        </div>
        <div class="admin-topbar-actions">
          <a href="#calendar" class="sim-btn secondary">연구실 캘린더</a>
          ${
            adminState.isOwner
              ? `<button type="button" class="sim-btn secondary" id="adm-visitor-logs-btn" style="border-color:#0f766e;color:#0f766e;">Google 방문자 기록</button>`
              : ""
          }
          ${
            adminState.syncFailed
              ? `<button type="button" class="sim-btn" id="adm-resync-btn">최신 콘텐츠 다시 동기화</button>`
              : ""
          }
          <button type="button" class="sim-btn ${adminState.dirty ? "pulse-dirty" : ""}" id="adm-publish-btn" ${adminState.saving || adminState.syncFailed ? "disabled" : ""}>
            ${adminState.saving ? "배포 중..." : adminState.dirty ? "변경사항 사이트에 저장·배포 *" : "사이트에 저장·배포"}
          </button>
          <button type="button" class="sim-btn secondary" id="adm-download-btn">콘텐츠 백업</button>
          <button type="button" class="sim-btn secondary" id="adm-logout-btn">로그아웃</button>
        </div>
      </div>

      ${
        adminState.statusMsg
          ? `<div class="admin-alert ${adminState.statusType}">${esc(adminState.statusMsg)}</div>`
          : ""
      }

      <div class="admin-tabs">
        ${visibleTabs
          .map(
            (t) => `
          <button type="button" class="admin-tab-btn ${adminState.tab === t.id ? "active" : ""}" data-adm-tab="${t.id}">
            ${esc(t.getLabel(D))}
          </button>
        `
          )
          .join("")}
      </div>

      ${tabHtml}
    </div>
  `;
}

export function bindDILabAdminEvents(rerender) {
  adminRuntime.activeRerender = rerender;
  const D = window.LAB_DATA;

  if (adminState.stage === "logged_out") {
    let storedTok = "";
    try {
      storedTok =
        (window.DILabAuth && window.DILabAuth.readToken()) ||
        localStorage.getItem("dilab_gh_token") ||
        sessionStorage.getItem("dilab_gh_token") ||
        "";
    } catch (_) {}
    if (storedTok && storedTok !== adminState.lastAutoCheckedToken) {
      adminState.lastAutoCheckedToken = storedTok;
      authenticateWithToken(storedTok, rerender);
      return;
    }
  }

  const oauthBtn = document.getElementById("adm-oauth-popup-btn");
  if (oauthBtn) {
    oauthBtn.addEventListener("click", () => startOneClickGitHubPopup(rerender));
  }

  const fallbackBtn = document.getElementById("adm-fallback-login-btn");
  if (fallbackBtn) {
    fallbackBtn.addEventListener("click", () => {
      const tok = document.getElementById("adm-token-input").value;
      authenticateWithToken(tok, rerender);
    });
  }

  const localBtn = document.getElementById("adm-local-preview-btn");
  if (localBtn) {
    localBtn.addEventListener("click", () => {
      adminState.stage = "local_preview";
      adminState.role = "maintainer";
      adminState.isOwner = true;
      adminState.user = { login: "local-maintainer" };
      setBanner("로컬 테스트 편집 모드로 열렸습니다.", "info");
      if (window.DILabContent && typeof window.DILabContent.loadAll === "function") {
        window.DILabContent.loadAll().then(rerender).catch(rerender);
      } else {
        rerender();
      }
    });
  }

  const reqApproveBtn = document.getElementById("adm-req-approve-btn");
  if (reqApproveBtn) {
    reqApproveBtn.addEventListener("click", () => submitApprovalRequest(rerender));
  }

  const recheckBtn = document.getElementById("adm-recheck-btn");
  if (recheckBtn) {
    recheckBtn.addEventListener("click", () => authenticateWithToken(adminState.token, rerender));
  }

  const outBtn = document.getElementById("adm-logout-btn");
  if (outBtn) {
    outBtn.addEventListener("click", () => {
      resetAdminAuthState();
      if (window.DILabAuth && typeof window.DILabAuth.revokeHubSession === "function") {
        window.DILabAuth.revokeHubSession();
      } else {
        try {
          sessionStorage.removeItem("dilab_gh_token");
          localStorage.removeItem("dilab_gh_token");
        } catch (_) {}
      }
      if (typeof window.__resetDILabCalendarAuth === "function") {
        window.__resetDILabCalendarAuth();
      }
      if (typeof window.__resetDILabBoardAuth === "function") {
        window.__resetDILabBoardAuth();
      }
      setBanner("로그아웃되었습니다.", "info");
      rerender();
    });
  }

  if (adminState.stage !== "editor" && adminState.stage !== "local_preview") return;

  const isMaintainerNow = adminState.role === "maintainer" || adminState.stage === "local_preview";
  if (adminState.tab === "access" && isMaintainerNow && !adminState.teamLoaded && adminState.stage === "editor") {
    loadOrgAndTeamApprovals(rerender);
  }
  if (adminState.tab === "visitors" && isMaintainerNow && !adminState.visitsLoaded && !adminState.visitsLoading) {
    loadSiteVisits(rerender);
  }

  document.querySelectorAll("[data-adm-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      adminState.tab = btn.getAttribute("data-adm-tab");
      rerender();
    });
  });

  const visitorLogsBtn = document.getElementById("adm-visitor-logs-btn");
  if (visitorLogsBtn) {
    visitorLogsBtn.addEventListener("click", () => {
      if (typeof window.openDILabVisitorLogsModal === "function") {
        window.openDILabVisitorLogsModal(adminState.token);
      }
    });
  }

  const resyncBtn = document.getElementById("adm-resync-btn");
  if (resyncBtn) {
    resyncBtn.addEventListener("click", () => {
      const hasPending =
        adminState.dirty || getDirtyDomains().length > 0 || Object.keys(adminState.pendingUploads).length > 0;
      if (
        hasPending &&
        typeof confirm === "function" &&
        !confirm("다시 동기화하면 현재 미배포 편집본과 대기 중인 업로드 이미지가 초기화됩니다. 계속할까요?")
      ) {
        return;
      }
      return authenticateWithToken(adminState.token, rerender, { clearLocalDrafts: true });
    });
  }

  const pubBtn = document.getElementById("adm-publish-btn");
  if (pubBtn) pubBtn.addEventListener("click", () => publishChangesToGitHub(rerender));

  const dlBtn = document.getElementById("adm-download-btn");
  if (dlBtn) dlBtn.addEventListener("click", downloadContentBackup);

  // Bind all registered tab handlers (preserves existing DOM-conditional binding across tabs)
  for (const tab of ADMIN_TABS) {
    if (tab.maintainerOnly && !isMaintainerNow) continue;
    tab.bind(D, rerender);
  }
}

let beforeUnloadBound = false;
export function mountAdminGlobals() {
  if (typeof window === "undefined") return;
  window.DILabAdminGit = DILabAdminGit;
  window.__resetDILabAdminAuth = resetAdminAuthState;
  window.__dilabResolveAsset = resolvePreviewSrc;
  window.renderDILabAdmin = renderDILabAdmin;
  window.bindDILabAdminEvents = bindDILabAdminEvents;
  window.__dilabAdminHasUnsavedChanges = hasUnsavedAdminChanges;
  bindAdminOAuthListener();
  if (!beforeUnloadBound && typeof window.addEventListener === "function") {
    beforeUnloadBound = true;
    window.addEventListener("beforeunload", (e) => {
      if (hasUnsavedAdminChanges()) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  }
  tryRestoreSavedAdminSession();
}

export { adminState, adminRuntime, resetAdminAuthState, DILabAdminGit, publishChangesToGitHub };

mountAdminGlobals();
