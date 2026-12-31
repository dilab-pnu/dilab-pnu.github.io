// GitHub OAuth sign-in, dilab-pnu Organization & website-editors approval workflows, and 8-domain content sync.

import {
  getAdminConfig,
  getContentDomainMeta,
  adminState,
  adminRuntime,
  setBanner,
  getOAuthRelayUrl,
  base64ToUtf8,
  esc,
  serializeDomainJson
} from "./store.js";
import { ghFetch, encodeRepoPath } from "./github.js";

export function isAdminRouteActive() {
  const h = String(window.location.hash || "").split("?")[0].toLowerCase();
  return h === "#admin";
}

let oauthListenerBound = false;
export function bindAdminOAuthListener() {
  if (oauthListenerBound || typeof window === "undefined" || !window.DILabAuth) return;
  oauthListenerBound = true;
  window.DILabAuth.bindOAuthListener({
    getPopup: () => adminRuntime.activeOAuthPopup,
    clearPopup: () => { adminRuntime.activeOAuthPopup = null; },
    isActive: isAdminRouteActive,
    isLoggedOut: () => adminState.stage === "logged_out",
    onToken: (tok) =>
      authenticateWithToken(tok, () => {
        if (isAdminRouteActive() && adminRuntime.activeRerender) adminRuntime.activeRerender();
      }),
    onError: (errMsg) => {
      setBanner(`GitHub 로그인 실패: ${errMsg}`, "err");
      if (isAdminRouteActive() && adminRuntime.activeRerender) adminRuntime.activeRerender();
    }
  });
}

export function tryRestoreSavedAdminSession() {
  try {
    const savedTok =
      (window.DILabAuth && window.DILabAuth.readToken()) ||
      localStorage.getItem("dilab_gh_token") ||
      sessionStorage.getItem("dilab_gh_token");
    if (savedTok) {
      if (window.DILabAuth) {
        window.DILabAuth.saveToken(savedTok);
      } else {
        try {
          localStorage.setItem("dilab_gh_token", savedTok);
          sessionStorage.setItem("dilab_gh_token", savedTok);
        } catch (_) {}
      }
      setTimeout(() => {
        if (
          adminRuntime.activeRerender &&
          adminState.stage === "logged_out" &&
          savedTok !== adminState.lastAutoCheckedToken
        ) {
          adminState.lastAutoCheckedToken = savedTok;
          authenticateWithToken(savedTok, adminRuntime.activeRerender);
        }
      }, 60);
    } else if (window.DILabAuth && typeof window.DILabAuth.restoreSessionAsync === "function") {
      window.DILabAuth.restoreSessionAsync().then((restored) => {
        const ghTok = restored && restored.ghToken;
        if (
          ghTok &&
          adminRuntime.activeRerender &&
          adminState.stage === "logged_out" &&
          ghTok !== adminState.lastAutoCheckedToken
        ) {
          adminState.lastAutoCheckedToken = ghTok;
          authenticateWithToken(ghTok, adminRuntime.activeRerender);
        }
      });
    }
  } catch (_) {}
}

export function startOneClickGitHubPopup(rerender) {
  if (window.DILabAuth) {
    adminRuntime.activeOAuthPopup = window.DILabAuth.openOAuth("admin", () => {
      adminState.setupOpen = true;
      setBanner(
        "OAuth 중계 주소가 설정되어 있지 않습니다. js/config.js의 oauthApiOrigin 설정을 확인해 주세요.",
        "info"
      );
      rerender();
    });
    return;
  }
  const relay = getOAuthRelayUrl();
  if (!relay) {
    adminState.setupOpen = true;
    setBanner(
      "OAuth 중계 주소가 설정되어 있지 않습니다. js/config.js의 oauthApiOrigin 설정을 확인해 주세요.",
      "info"
    );
    rerender();
    return;
  }
  window.location.assign(`${relay.replace(/\/+$/, "")}/auth?origin=${encodeURIComponent(window.location.origin)}&next=admin`);
}

export async function authenticateWithToken(rawToken, rerender, authOpts) {
  const cleanTok = String(rawToken || "").trim();
  const clearLocalDrafts = Boolean(authOpts && authOpts.clearLocalDrafts);
  const startGen = window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function" ? window.DILabAuth.getAuthGen() : 0;
  const isStale = () => window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function" && window.DILabAuth.getAuthGen() !== startGen;
  if (!cleanTok) {
    setBanner("로그인 인증 정보가 비어 있습니다.", "err");
    rerender();
    return;
  }

  adminState.token = cleanTok;
  adminState.lastAutoCheckedToken = cleanTok;
  adminState.stage = "checking";
  setBanner("GitHub 계정 및 dilab-pnu 조직원·Maintainer 승인 상태를 확인 중입니다...", "info");
  rerender();

  try {
    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        Authorization: `Bearer ${cleanTok}`
      }
    });
    const user = await userRes.json().catch(() => null);
    if (isStale()) return;
    if (!userRes.ok || !user || !user.login) {
      const err = new Error((user && user.message) || `GitHub API ${userRes.status}`);
      err.status = userRes.status;
      throw err;
    }
    const rawScopes = userRes.headers.get("X-OAuth-Scopes");
    if (rawScopes !== null) {
      const scopeList = rawScopes.split(",").map((s) => s.trim()).filter(Boolean);
      if (!scopeList.includes("repo") && !scopeList.includes("public_repo")) {
        adminState.token = "";
        adminState.stage = "logged_out";
        setBanner(
          "캘린더·게시판 전용 읽기 권한으로 로그인되어 있습니다. 웹사이트 편집을 위해 아래 버튼으로 관리자 권한 로그인을 한 번 더 진행해 주세요.",
          "info"
        );
        rerender();
        return;
      }
    }
    adminState.user = { login: user.login, avatar_url: user.avatar_url, name: user.name || user.login };

    // 1. Check dilab-pnu Organization membership & role
    let inOrg = false;
    let isOrgAdmin = false;
    try {
      const orgMem = await ghFetch(`/user/memberships/orgs/${getAdminConfig().ORG_NAME}`);
      if (orgMem && orgMem.state === "active") {
        inOrg = true;
        isOrgAdmin = orgMem.role === "admin";
      }
    } catch (errOrg) {
      // Fallback check via public/org members endpoint
      try {
        await ghFetch(`/orgs/${getAdminConfig().ORG_NAME}/members/${encodeURIComponent(user.login)}`);
        inOrg = true;
      } catch (_) {}
    }

    // 2. Check repository info & explicit publish branch
    const repoInfo = await ghFetch(`/repos/${getAdminConfig().REPO_SLUG}`);
    if (isStale()) return;
    adminState.branch = getAdminConfig().PUBLISH_BRANCH;
    const perms = repoInfo.permissions || {};

    // 3. Check membership & role in 'website-editors' team (Maintainer vs Approved Member)
    let teamRole = null; // "maintainer" | "member" | null
    try {
      const tm = await ghFetch(
        `/orgs/${getAdminConfig().ORG_NAME}/teams/${getAdminConfig().EDITORS_TEAM}/memberships/${encodeURIComponent(user.login)}`
      );
      if (tm && tm.state === "active") {
        teamRole = tm.role; // "maintainer" or "member"
      }
    } catch (_) {}

    if (isStale()) return;

    const isOwner = Boolean(isOrgAdmin || perms.admin);
    const isMaintainer = Boolean(isOwner || teamRole === "maintainer" || perms.maintain);
    const isApprovedEditor = Boolean(isMaintainer || teamRole === "member" || perms.push);
    adminState.isOwner = isOwner;

    if (!inOrg && !isApprovedEditor) {
      adminState.token = "";
      adminState.stage = "logged_out";
      setBanner(
        `접근 불가: @${user.login} 계정은 '${getAdminConfig().ORG_NAME}' GitHub Organization 소속 조직원이 아닙니다. 먼저 Maintainer에게 조직 초대를 요청해 주세요.`,
        "err"
      );
      rerender();
      return;
    }

    if (window.DILabAuth && typeof window.DILabAuth.saveToken === "function") {
      window.DILabAuth.saveToken(cleanTok);
    } else {
      try {
        localStorage.setItem("dilab_gh_token", cleanTok);
        sessionStorage.setItem("dilab_gh_token", cleanTok);
      } catch (_) {}
    }

    if (!isApprovedEditor) {
      // Active member of dilab-pnu, waiting for Maintainer approval!
      adminState.stage = "unapproved_org_member";
      adminState.role = "pending_org";
      // Check if they already submitted an open approval request issue
      try {
        const issues = await ghFetch(`/repos/${getAdminConfig().REPO_SLUG}/issues?state=open&per_page=50`);
        if (isStale()) return;
        adminState.requestSubmitted = issues.some(
          (iss) => iss.user && iss.user.login === user.login && String(iss.title).includes("[편집승인요청]")
        );
      } catch (_) {
        if (isStale()) return;
      }
      setBanner("", "info");
      rerender();
      return;
    }

    // Approved Editor or Maintainer!
    adminState.role = isMaintainer ? "maintainer" : "editor";
    adminState.stage = "editor";
    adminState.teamLoaded = false;
    adminState.visitsLoaded = false;
    adminState.visitsLoading = false;
    adminState.visitsError = "";
    adminState.visitsData = null;
    adminState.syncFailed = false;
    adminState.baseDomainShas = {};
    adminState.baseDomainText = {};
    adminState.loadedDomains = [];

    // Sync freshest content/*.json domains directly from GitHub and retain per-file SHAs for optimistic locking
    try {
      const synced = await Promise.all(
        getContentDomainMeta().CONTENT_DOMAINS.map(async (domain) => {
          const filePath = getContentDomainMeta().DOMAIN_FILES[domain];
          const fileData = await ghFetch(
            `/repos/${getAdminConfig().REPO_SLUG}/contents/${encodeRepoPath(filePath)}?ref=${encodeURIComponent(adminState.branch)}`
          );
          let rawContentB64 = fileData && fileData.content ? fileData.content : "";
          if (!rawContentB64 && fileData && fileData.sha) {
            const blob = await ghFetch(`/repos/${getAdminConfig().REPO_SLUG}/git/blobs/${encodeURIComponent(fileData.sha)}`);
            rawContentB64 = (blob && blob.content) || "";
          }
          if (!fileData || !fileData.sha || !rawContentB64) {
            throw new Error(`${filePath} 콘텐츠 또는 SHA가 비어 있습니다.`);
          }
          const parsed = JSON.parse(base64ToUtf8(rawContentB64));
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error(`${filePath} JSON 형식이 올바르지 않습니다.`);
          }
          const domainKeys = getContentDomainMeta().DOMAIN_KEYS;
          for (const key of domainKeys[domain]) {
            if (!(key in parsed)) {
              throw new Error(`${filePath}에 필수 키 '${key}'가 누락되었습니다.`);
            }
          }
          return { domain, sha: fileData.sha, parsed };
        })
      );
      if (isStale()) return;

      for (const item of synced) {
        if (window.DILabContent && typeof window.DILabContent.applyDomainData === "function") {
          window.DILabContent.applyDomainData(item.domain, item.parsed);
        } else {
          const patch = {};
          const domainKeys = getContentDomainMeta().DOMAIN_KEYS;
          for (const k of domainKeys[item.domain]) patch[k] = item.parsed[k];
          Object.assign(window.LAB_DATA, patch);
        }
        adminState.baseDomainShas[item.domain] = item.sha;
        adminState.baseDomainText[item.domain] = serializeDomainJson(item.domain);
        adminState.loadedDomains.push(item.domain);
      }
      if (window.DILabContent && typeof window.DILabContent.saveCoreSnapshotFromLabData === "function") {
        window.DILabContent.saveCoreSnapshotFromLabData();
      }
      if (clearLocalDrafts) {
        adminState.dirty = false;
        adminState.pendingUploads = {};
      }
    } catch (syncErr) {
      if (isStale()) return;
      adminState.syncFailed = true;
      setBanner(
        `주의: 최신 content/*.json 동기화에 실패했습니다 (${syncErr.message}). 다른 편집자 변경분을 덮어쓰지 않도록 '다시 동기화' 후 저장해 주세요.`,
        "err"
      );
      rerender();
      return;
    }

    // If Maintainer, pre-load org members & pending requests so badge count shows immediately!
    if (isMaintainer) {
      loadOrgAndTeamApprovals(rerender);
    }

    setBanner(
      `✓ 환영합니다, @${user.login} 님! (${
        isMaintainer ? "Maintainer · 승인관리자" : "조직원 편집자"
      }) 모든 메뉴(멤버·논문·뉴스·갤러리·사이트 콘텐츠)를 자유롭게 수정하고 우측 상단 '사이트에 저장·배포'를 누르세요.`,
      "ok"
    );
    rerender();
  } catch (e) {
    if (isStale()) return;
    adminState.token = "";
    adminState.stage = "logged_out";
    if (e && e.status === 401) {
      if (window.DILabAuth && typeof window.DILabAuth.clearGhTokenOnly === "function") {
        window.DILabAuth.clearGhTokenOnly();
      } else {
        try {
          sessionStorage.removeItem("dilab_gh_token");
          localStorage.removeItem("dilab_gh_token");
        } catch (_) {}
      }
    }
    setBanner(`로그인 확인 실패: ${e.message}`, "err");
    rerender();
  }
}


export async function submitApprovalRequest(rerender) {
  if (!adminState.user || !adminState.token) return;
  try {
    await ghFetch(`/repos/${getAdminConfig().REPO_SLUG}/issues`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `[편집승인요청] @${adminState.user.login} 웹사이트 수정 권한 요청`,
        body: `\`${getAdminConfig().ORG_NAME}\` 조직원 **@${adminState.user.login}** (${adminState.user.name}) 님이 연구실 웹사이트(\`${getAdminConfig().SITE_ORIGIN}/#admin\`) 편집 승인을 요청했습니다.\n\nMaintainer가 \`#admin\` &rarr; **조직원 편집 승인** 탭에서 **[✓ 승인]** 버튼만 누르면 즉시 활성화됩니다.`
      })
    });
    adminState.requestSubmitted = true;
    setBanner("✓ Maintainer에게 편집 승인 요청을 전송했습니다! 승인 후 새로고침하면 바로 편집 화면이 열립니다.", "ok");
    rerender();
  } catch (e) {
    setBanner(`승인 요청 전송 실패: ${e.message}`, "err");
    rerender();
  }
}

export async function loadOrgAndTeamApprovals(rerender) {
  if (adminState.stage !== "editor" || adminState.role !== "maintainer") return;
  const startGen = window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function" ? window.DILabAuth.getAuthGen() : 0;
  const startToken = adminState.token;
  const isStale = () => {
    const curGen = window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function" ? window.DILabAuth.getAuthGen() : 0;
    return curGen !== startGen || adminState.token !== startToken || adminState.stage !== "editor" || adminState.role !== "maintainer";
  };
  try {
    const [members, teamMembers, maintainers, openIssues] = await Promise.all([
      ghFetch(`/orgs/${getAdminConfig().ORG_NAME}/members?per_page=100`).catch(() => []),
      ghFetch(`/orgs/${getAdminConfig().ORG_NAME}/teams/${getAdminConfig().EDITORS_TEAM}/members?role=member&per_page=100`).catch(() => []),
      ghFetch(`/orgs/${getAdminConfig().ORG_NAME}/teams/${getAdminConfig().EDITORS_TEAM}/members?role=maintainer&per_page=100`).catch(() => []),
      ghFetch(`/repos/${getAdminConfig().REPO_SLUG}/issues?state=open&per_page=50`).catch(() => [])
    ]);
    if (isStale()) return;

    const maintSet = new Set((maintainers || []).map((m) => m.login));
    const edSet = new Set((teamMembers || []).map((m) => m.login));

    adminState.orgMembers = (members || []).map((m) => ({
      login: m.login,
      avatar_url: m.avatar_url,
      teamRole: maintSet.has(m.login) ? "maintainer" : edSet.has(m.login) ? "member" : null
    }));

    adminState.pendingIssues = (openIssues || [])
      .filter((iss) => String(iss.title).includes("[편집승인요청]"))
      .map((iss) => ({
        number: iss.number,
        title: iss.title,
        userLogin: iss.user ? iss.user.login : "",
        avatar_url: iss.user ? iss.user.avatar_url : ""
      }));

    adminState.teamLoaded = true;
    rerender();
  } catch (e) {
    if (isStale()) return;
    adminState.teamLoaded = true;
    rerender();
  }
}

export async function approveOrgMember(username, roleToGrant, rerender) {
  const clean = String(username || "").trim().replace(/^@/, "");
  if (!clean) return;
  const targetRole = roleToGrant === "maintainer" ? "maintainer" : "member";
  try {
    await ghFetch(`/orgs/${getAdminConfig().ORG_NAME}/teams/${getAdminConfig().EDITORS_TEAM}/memberships/${encodeURIComponent(clean)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: targetRole })
    });

    // Automatically close any open approval request issue from this user
    for (const iss of adminState.pendingIssues) {
      if (iss.userLogin.toLowerCase() === clean.toLowerCase()) {
        await ghFetch(`/repos/${getAdminConfig().REPO_SLUG}/issues/${iss.number}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ state: "closed" })
        }).catch(() => {});
      }
    }

    setBanner(
      targetRole === "maintainer"
        ? `✓ @${clean} 님을 Maintainer(승인관리자)로 지정했습니다!`
        : `✓ @${clean} 님의 웹사이트 편집 권한을 승인했습니다! 이제 @${clean} 님도 로그인 즉시 모든 내용을 수정할 수 있습니다.`,
      "ok"
    );
    await loadOrgAndTeamApprovals(rerender);
  } catch (e) {
    setBanner(`승인 처리 실패: ${e.message}`, "err");
    rerender();
  }
}

export async function approveAllUnapprovedOrgMembers(rerender) {
  const pending = (adminState.orgMembers || []).filter((m) => !m.teamRole && m.login);
  if (!pending.length) {
    setBanner("이미 모든 dilab-pnu 조직원이 웹사이트 편집 권한을 보유하고 있습니다.", "info");
    rerender();
    return;
  }
  if (!confirm(`미승인 ${getAdminConfig().ORG_NAME} 조직원 ${pending.length}명 전체에게 웹사이트 편집 권한을 부여하시겠습니까?`)) {
    return;
  }
  let okCount = 0;
  const failed = [];
  for (const m of pending) {
    try {
      await ghFetch(`/orgs/${getAdminConfig().ORG_NAME}/teams/${getAdminConfig().EDITORS_TEAM}/memberships/${encodeURIComponent(m.login)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "member" })
      });
      for (const iss of adminState.pendingIssues) {
        if (iss.userLogin.toLowerCase() === m.login.toLowerCase()) {
          await ghFetch(`/repos/${getAdminConfig().REPO_SLUG}/issues/${iss.number}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ state: "closed" })
          }).catch(() => {});
        }
      }
      okCount += 1;
    } catch (e) {
      failed.push(`@${m.login}(${e.message})`);
    }
  }
  if (failed.length) {
    setBanner(`일괄 권한 부여: ${okCount}명 완료, 실패 ${failed.length}명 (${failed.join(", ")})`, "err");
  } else {
    setBanner(`✓ 미승인 조직원 ${okCount}명 전원에게 웹사이트 편집 권한을 부여했습니다!`, "ok");
  }
  await loadOrgAndTeamApprovals(rerender);
}

export async function revokeOrgMember(username, rerender) {
  const clean = String(username || "").trim().replace(/^@/, "");
  if (!clean || !confirm(`@${clean} 님의 웹사이트 편집 권한을 해제하시겠습니까?`)) return;
  try {
    await ghFetch(`/orgs/${getAdminConfig().ORG_NAME}/teams/${getAdminConfig().EDITORS_TEAM}/memberships/${encodeURIComponent(clean)}`, {
      method: "DELETE"
    });
    // Immediately revoke any 180-day lab sessions issued for the removed editor.
    const relay = getOAuthRelayUrl();
    if (relay && adminState.token) {
      try {
        await fetch(`${relay.replace(/\/+$/, "")}/session/logout`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminState.token}`
          },
          body: JSON.stringify({ login: clean })
        });
      } catch (_) {}
    }
    setBanner(`✓ @${clean} 님의 웹사이트 편집 권한이 해제되었습니다.`, "ok");
    await loadOrgAndTeamApprovals(rerender);
  } catch (e) {
    setBanner(`권한 해제 실패: ${e.message}`, "err");
    rerender();
  }
}

export async function inviteOrgMember(usernameInput, autoApproveEditor, rerender) {
  const clean = String(usernameInput || "").trim().replace(/^@/, "");
  if (!clean) return;
  try {
    const targetUser = await ghFetch(`/users/${encodeURIComponent(clean)}`);
    const teamInfo = await ghFetch(`/orgs/${getAdminConfig().ORG_NAME}/teams/${getAdminConfig().EDITORS_TEAM}`).catch(() => null);
    const bodyPayload = { invitee_id: targetUser.id, role: "direct_member" };
    if (autoApproveEditor && teamInfo && teamInfo.id) {
      bodyPayload.team_ids = [teamInfo.id];
    }
    await ghFetch(`/orgs/${getAdminConfig().ORG_NAME}/invitations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyPayload)
    });
    setBanner(
      `✓ @${clean} 님을 '${getAdminConfig().ORG_NAME}' 조직원${
        autoApproveEditor ? " + 웹사이트 편집 승인자" : ""
      }로 초대했습니다! 상대방이 GitHub 초대 알림을 수락하면 바로 로그인할 수 있습니다.`,
      "ok"
    );
    await loadOrgAndTeamApprovals(rerender);
  } catch (e) {
    setBanner(`조직 초대 실패: ${e.message}`, "err");
    rerender();
  }
}

export function renderLoginGate() {
  const isLocalHost =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const relayConfigured = Boolean(getOAuthRelayUrl());

  return `
    <div class="container admin-shell">
      <div class="admin-gate-card">
        <div class="admin-gate-badge">DILAB-PNU ORGANIZATION · ALL LAB MEMBERS</div>
        <h1 class="admin-gate-title">연구실 웹사이트 편집자 로그인</h1>
        <p class="admin-gate-desc">
          <strong><code>dilab-pnu</code> GitHub 조직원 전체</strong>가 별도의 토큰 발급 없이 GitHub 1초 로그인만으로
          멤버 프로필·논문·뉴스·갤러리·사이트 콘텐츠를 수정·배포할 수 있습니다.
        </p>

        ${
          adminState.statusMsg
            ? `<div class="admin-alert ${adminState.statusType}">${esc(adminState.statusMsg)}</div>`
            : ""
        }

        <div class="admin-oauth-hero">
          <button type="button" class="admin-gh-oauth-btn" id="adm-oauth-popup-btn">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.09 3.29 9.4 7.86 10.93.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.39-3.88-1.39-.52-1.33-1.28-1.68-1.28-1.68-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.7 5.39-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/>
            </svg>
            <span>GitHub 계정으로 1초 로그인</span>
          </button>
          ${
            isLocalHost
              ? `<button type="button" class="sim-btn secondary" id="adm-local-preview-btn" style="padding:11px 16px;">로컬 테스트 열기</button>`
              : ""
          }
        </div>

        <details class="admin-help-box" id="adm-setup-details" ${adminState.setupOpen ? "open" : ""}>
          <summary>비상용 개인 토큰 접속 ${relayConfigured ? "(OAuth 연동됨 ✓)" : "(js/config.js 확인 필요)"}</summary>
          <div style="margin-top:12px;display:flex;flex-direction:column;gap:10px;">
            <p style="margin:0;">
              OAuth 중계 주소는 보안상 <code>js/config.js</code>에서만 관리됩니다.
              현재 설정: <code>${esc(getOAuthRelayUrl() || "미설정")}</code>
            </p>
            <label class="admin-field">
              <span>Maintainer 비상용 토큰 접속 (OAuth 장애 시에만 사용)</span>
              <input type="password" id="adm-token-input" placeholder="ghp_... 또는 github_pat_...">
            </label>
            <div>
              <button type="button" class="sim-btn secondary" id="adm-fallback-login-btn">비상용 토큰으로 Maintainer 접속</button>
            </div>
          </div>
        </details>
      </div>
    </div>
  `;
}

export function renderPendingApprovalScreen() {
  const u = adminState.user || { login: "member", avatar_url: "" };
  return `
    <div class="container admin-shell">
      <div class="admin-gate-card" style="text-align:center;">
        ${
          u.avatar_url
            ? `<img src="${esc(u.avatar_url)}" alt="" style="width:64px;height:64px;border-radius:50%;margin:0 auto 12px;border:2px solid var(--border);">`
            : ""
        }
        <div class="admin-gate-badge">✓ DILAB-PNU ORGANIZATION MEMBER VERIFIED</div>
        <h1 class="admin-gate-title">안녕하세요, @${esc(u.login)} 님!</h1>
        <p class="admin-gate-desc">
          <code>${getAdminConfig().ORG_NAME}</code> 조직원임이 확인되었습니다.<br>
          웹사이트 내용 수정을 위해 <strong>Maintainer(관리자)의 1회 승인</strong>이 필요합니다.
        </p>

        ${
          adminState.statusMsg
            ? `<div class="admin-alert ${adminState.statusType}">${esc(adminState.statusMsg)}</div>`
            : ""
        }

        ${
          adminState.requestSubmitted
            ? `<div class="admin-alert ok">이미 Maintainer에게 편집 승인 요청이 전달되었습니다! Maintainer가 승인한 뒤 이 페이지를 새로고침하면 즉시 모든 편집 메뉴가 열립니다.</div>`
            : `<button type="button" class="sim-btn" id="adm-req-approve-btn" style="padding:11px 22px;font-size:15px;">Maintainer에게 편집 권한 승인 요청하기</button>`
        }

        <div style="margin-top:18px;">
          <button type="button" class="filter-btn" id="adm-recheck-btn">승인 상태 다시 확인</button>
          <button type="button" class="filter-btn" id="adm-logout-btn" style="margin-left:6px;">로그아웃</button>
        </div>
      </div>
    </div>
  `;
}
