// Admin Studio Tab: Maintainer Organization & Team Approval (website-editors).

import { getAdminConfig, adminState, esc, getOAuthRelayUrl } from "../store.js";
import {
  approveOrgMember,
  approveAllUnapprovedOrgMembers,
  revokeOrgMember,
  inviteOrgMember
} from "../auth.js";

export function renderMaintainerAccessTab(D) {
  const curRelay = getOAuthRelayUrl();
  return `
    ${
      adminState.pendingIssues.length > 0
        ? `
      <div class="admin-card" style="border-color:#f59e0b;background:#fffbeb;">
        <h2 class="admin-sec-title" style="color:#92400e;">승인 대기 중인 조직원 요청 (${adminState.pendingIssues.length}건)</h2>
        <div class="admin-item-list">
          ${adminState.pendingIssues
            .map(
              (req) => `
            <div class="admin-list-row">
              <div class="admin-list-main" style="display:flex;align-items:center;gap:10px;">
                ${req.avatar_url ? `<img src="${esc(req.avatar_url)}" alt="" style="width:32px;height:32px;border-radius:50%;">` : ""}
                <div>
                  <strong>@${esc(req.userLogin)}</strong>
                  <div class="admin-list-sub">${esc(req.title)}</div>
                </div>
              </div>
              <div class="admin-mini-btns">
                <button type="button" class="sim-btn" data-approve-member="${esc(req.userLogin)}" data-approve-role="member">✓ 편집 승인</button>
                <button type="button" class="filter-btn" data-approve-member="${esc(req.userLogin)}" data-approve-role="maintainer">⭐ Maintainer 지정</button>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `
        : ""
    }

    <div class="admin-card">
      <div class="admin-cms-box-head" style="margin-bottom:10px;flex-wrap:wrap;gap:10px;">
        <h2 class="admin-sec-title" style="margin:0;"><code>${getAdminConfig().ORG_NAME}</code> 조직원 목록 및 편집 권한 관리</h2>
        ${
          adminState.stage !== "local_preview" && adminState.orgMembers.some((m) => !m.teamRole)
            ? `<button type="button" class="sim-btn" id="adm-approve-all-org-btn">✓ 미승인 조직원 전체 일괄 권한 부여 (${adminState.orgMembers.filter((m) => !m.teamRole).length}명)</button>`
            : ""
        }
      </div>
      <p style="font-size:14px;color:var(--ink-secondary);margin-bottom:16px;">
        조직원을 <code>${getAdminConfig().EDITORS_TEAM}</code> 팀에 등록하면 토큰 없이 GitHub 로그인만으로 멤버 정보·논문·뉴스·갤러리·사이트 콘텐츠 전체를 수정·배포할 수 있습니다.
        <strong>⭐ Maintainer 지정</strong>을 누르면 해당 구성원도 다른 연구원을 승인·초대할 수 있습니다.
      </p>
      ${
        adminState.stage !== "local_preview" && adminState.teamLoaded && adminState.orgMembers.length > 0 && !adminState.orgMembers.some((m) => !m.teamRole)
          ? `<div class="admin-alert ok" style="margin-bottom:16px;">✓ 현재 <code>${getAdminConfig().ORG_NAME}</code> 조직원 ${adminState.orgMembers.length}명 전원이 웹사이트 편집 권한을 보유하고 있습니다.</div>`
          : ""
      }

      ${
        adminState.stage === "local_preview"
          ? `<div class="admin-alert info">로컬 미리보기 모드입니다. 실제 사이트에서 Org Owner 또는 Maintainer로 로그인하면 조직원 실시간 승인·초대·Maintainer 위임이 즉시 작동합니다.</div>`
          : `
        <div class="admin-form-grid cols-2" style="align-items:end;margin-bottom:18px;">
          <label class="admin-field">
            <span>새 연구원을 <code>${getAdminConfig().ORG_NAME}</code> 조직원 + 편집 승인자로 한 번에 초대 (GitHub 아이디)</span>
            <input type="text" id="adm-org-invite-user" placeholder="예: gaheun-shin">
          </label>
          <div>
            <button type="button" class="sim-btn" id="adm-org-invite-btn">+ 조직 초대 &amp; 즉시 편집 승인</button>
            <a class="sim-btn secondary" style="margin-left:6px;text-decoration:none;" href="https://github.com/orgs/${getAdminConfig().ORG_NAME}/people" target="_blank" rel="noopener noreferrer">GitHub 조직원 관리 &nearr;</a>
          </div>
        </div>

        <div class="admin-item-list">
          ${adminState.orgMembers
            .map((m) => {
              const isSelf = adminState.user && m.login === adminState.user.login;
              const badge =
                m.teamRole === "maintainer"
                  ? `<span class="admin-pill grant">⭐ Maintainer (승인권자)</span>`
                  : m.teamRole === "member"
                  ? `<span class="admin-pill award">✓ 승인된 편집자</span>`
                  : `<span class="admin-pill" style="background:#f1f5f9;color:#64748b;">미승인 조직원 (읽기 전용)</span>`;

              return `
                <div class="admin-list-row">
                  <div class="admin-list-main" style="display:flex;align-items:center;gap:10px;">
                    <img src="${esc(m.avatar_url)}" alt="" style="width:34px;height:34px;border-radius:50%;">
                    <div>
                      <strong>@${esc(m.login)}</strong> ${isSelf ? `<span style="font-size:12px;color:var(--ink-muted);">(나)</span>` : ""}
                      <div class="admin-list-sub" style="margin-top:4px;">${badge}</div>
                    </div>
                  </div>
                  <div class="admin-mini-btns">
                    ${
                      !m.teamRole
                        ? `<button type="button" class="sim-btn" style="padding:5px 12px;font-size:12.5px;" data-approve-member="${esc(m.login)}" data-approve-role="member">✓ 편집 승인</button>`
                        : ""
                    }
                    ${
                      m.teamRole === "member"
                        ? `<button type="button" class="filter-btn" data-approve-member="${esc(m.login)}" data-approve-role="maintainer">⭐ Maintainer 승격</button>`
                        : ""
                    }
                    ${
                      m.teamRole && !isSelf
                        ? `<button type="button" class="filter-btn danger" data-revoke-member="${esc(m.login)}">권한 해제</button>`
                        : ""
                    }
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `
      }
    </div>

    <div class="admin-card">
      <h2 class="admin-sec-title">1초 GitHub 로그인(OAuth) 중계 주소 정보</h2>
      <p style="font-size:13.5px;color:var(--ink-secondary);margin-bottom:8px;">
        보안을 위해 OAuth Worker 주소는 웹 편집 화면이 아닌 코드 리뷰 대상 파일(<code>js/config.js</code>의 <code>oauthApiOrigin</code>)에서만 변경합니다.
      </p>
      <div class="mono" style="font-size:13px;padding:10px 12px;border-radius:8px;background:var(--surface-soft, #f8fafc);border:1px solid var(--border-subtle, #e2e8f0);">
        ${esc(curRelay || "미설정")}
      </div>
    </div>
  `;
}

export function bindAccessTab(D, rerender) {
const approveAllBtn = document.getElementById("adm-approve-all-org-btn");
if (approveAllBtn) {
  approveAllBtn.addEventListener("click", () => approveAllUnapprovedOrgMembers(rerender));
}

document.querySelectorAll("[data-approve-member]").forEach((b) => {
  b.addEventListener("click", () => {
    approveOrgMember(b.getAttribute("data-approve-member"), b.getAttribute("data-approve-role"), rerender);
  });
});

document.querySelectorAll("[data-revoke-member]").forEach((b) => {
  b.addEventListener("click", () => {
    revokeOrgMember(b.getAttribute("data-revoke-member"), rerender);
  });
});

const orgInvBtn = document.getElementById("adm-org-invite-btn");
if (orgInvBtn) {
  orgInvBtn.addEventListener("click", () => {
    const u = document.getElementById("adm-org-invite-user").value;
    inviteOrgMember(u, true, rerender);
  });
}
}

export const accessTab = {
  id: "access",
  maintainerOnly: true,
  files: [],
  getLabel: () => {
    const pendingCnt = adminState.pendingIssues.length;
    return `조직원 편집 승인${pendingCnt > 0 ? ` (${pendingCnt})` : ""}`;
  },
  render: (D) => renderMaintainerAccessTab(D),
  bind: (D, rerender) => bindAccessTab(D, rerender)
};
