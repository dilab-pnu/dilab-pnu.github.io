// Members route: Principal Investigator, student groups, and alumni directory.

import { getLabData, state } from "../state.js";
import { escapeHtml, resolveAsset, getMemberPublications, getMemberAwards } from "../util.js";
import { getPageDesc } from "../i18n.js";

export function renderMembers() {
  const ko = state.lang === "ko";
  const piDisplayName = ko ? getLabData().pi.nameKo : getLabData().pi.nameEn;
  const piOffice = ko ? getLabData().pi.officeKo || getLabData().pi.office : getLabData().pi.officeEn || getLabData().pi.office;
  const piKeywords = ko ? getLabData().pi.keywordsKo || getLabData().pi.keywordsEn || [] : getLabData().pi.keywordsEn || [];
  const piAwards = getMemberAwards(getLabData().pi);

  return `
    <div class="container">
      <div class="page-header">
        <div class="page-eyebrow">${ko ? "연구진 소개 · 클릭 시 상세 이력·논문·수상 보기" : "PEOPLE · CLICK ANY PROFILE FOR PUBLICATIONS & HONORS"}</div>
        <h1 class="page-title">${ko ? "멤버" : "Members"}</h1>
        <p class="page-desc">${escapeHtml(
          getPageDesc(
            "members",
            ko,
            "부산대학교 나노에너지공학과 Data Intelligence Lab 연구진입니다. 각 연구원의 사진이나 카드를 클릭하면 학력·이력, 참여 논문, 수상 실적을 확인하실 수 있습니다.",
            "Principal Investigator, graduate and undergraduate researchers, and alumni of Data Intelligence Lab. Select any profile to view full career, publications, and awards."
          )
        )}</p>
        ${
          window.DILabAuth && window.DILabAuth.getHubToken()
            ? `<div class="members-edit-shortcut-row">
                <button type="button" class="filter-btn" id="members-edit-shortcut-btn">${
                  ko ? "멤버 정보 편집 (조직원)" : "Edit Member Profiles (Org)"
                } &rarr;</button>
               </div>`
            : ""
        }
      </div>

      <section class="pi-section" data-member-id="pi" role="button" tabindex="0">
        <div class="pi-photo-wrap">
          <img class="pi-photo" src="${escapeHtml(resolveAsset(getLabData().pi.photo))}" alt="${escapeHtml(piDisplayName)}" referrerpolicy="no-referrer" decoding="async">
        </div>
        <div>
          <div class="pi-role">${escapeHtml(ko ? getLabData().pi.roleKo : getLabData().pi.roleEn)}</div>
          <h2 class="pi-name">${escapeHtml(piDisplayName)} <span class="member-alt-name">${escapeHtml(ko ? getLabData().pi.nameEn : getLabData().pi.nameKo)}</span></h2>
          <div class="pi-affil">${escapeHtml(ko ? getLabData().pi.deptKo : getLabData().pi.deptEn)}</div>
          ${
            piKeywords.length
              ? `<div class="member-tags" style="margin-bottom:14px;">${piKeywords.map((k) => `<span class="member-tag">${escapeHtml(k)}</span>`).join("")}</div>`
              : ""
          }
          <ul class="pi-meta-list">
            <li><strong>${ko ? "이메일" : "Email"}</strong> <span class="mono">${escapeHtml(getLabData().pi.email)}</span></li>
            <li><strong>${ko ? "연구실" : "Office"}</strong> ${escapeHtml(piOffice)}</li>
            <li><strong>${ko ? "성과" : "Metrics"}</strong> ${state.scholarMetrics.works}+ ${ko ? "편 SCI 논문" : "SCI Papers"} &middot; ${state.scholarMetrics.citations.toLocaleString()}+ ${ko ? "피인용" : "Citations"} &middot; h-index ${state.scholarMetrics.hIndex} &middot; ${piAwards.length} ${ko ? "건 수상" : "Honors"}</li>
          </ul>
          <div class="pi-profile-cta">${ko ? "이력 · 대표 논문 · 수상 실적 전체 보기" : "View Full CV, Publications & Honors"} &rarr;</div>
        </div>
      </section>

      ${getLabData().memberGroups
        .map(
          (g, gi) => `
        <section class="member-group">
          <h2 class="group-heading">${escapeHtml(ko ? g.titleKo : g.titleEn)} <span class="group-count">${g.members.length}</span></h2>
          <div class="member-grid">
            ${g.members
              .map((m, mi) => {
                const dispName = ko ? m.nameKo || m.name : m.name;
                const altName = ko ? m.name : m.nameKo || "";
                const dispRole = ko ? m.roleKo || m.role : m.role;
                const keywords = (ko ? m.keywordsKo || m.keywordsEn || [] : m.keywordsEn || []).slice(0, 3);
                const pubCnt = getMemberPublications(m).length;
                const awdCnt = getMemberAwards(m).length;
                const initials = m.name
                  .split(" ")
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();
                return `
                <article class="member-card" data-member-id="g${gi}-m${mi}" role="button" tabindex="0">
                  ${
                    m.photo
                      ? `<img class="member-photo" src="${escapeHtml(resolveAsset(m.photo))}" alt="${escapeHtml(dispName)}" referrerpolicy="no-referrer" loading="lazy" decoding="async">`
                      : `<div class="member-placeholder">${escapeHtml(initials)}</div>`
                  }
                  <div class="member-body">
                    <div>
                      <div class="member-name">${escapeHtml(dispName)}</div>
                      ${altName ? `<div class="member-subname">${escapeHtml(altName)}</div>` : ""}
                      <div class="member-role">${escapeHtml(dispRole)}</div>
                      ${
                        keywords.length
                          ? `<div class="member-tags">${keywords.map((k) => `<span class="member-tag">${escapeHtml(k)}</span>`).join("")}</div>`
                          : ""
                      }
                    </div>
                    <div class="member-stats-row">
                      <span>${pubCnt} ${ko ? "논문" : "Papers"} &middot; ${awdCnt} ${ko ? "수상" : "Honors"}</span>
                      <span class="member-more-cta">${ko ? "상세 보기" : "Profile"} &rarr;</span>
                    </div>
                  </div>
                </article>
              `;
              })
              .join("")}
          </div>
        </section>
      `
        )
        .join("")}

      <section class="member-group">
        <h2 class="group-heading">${ko ? "졸업생" : "Alumni"}</h2>
        <div class="alumni-table-wrap">
        <table class="alumni-table">
          <thead>
            <tr>
              <th>${ko ? "이름" : "Name"}</th>
              <th>${ko ? "학위" : "Degree"}</th>
              <th>${ko ? "현 소속" : "Current Affiliation"}</th>
            </tr>
          </thead>
          <tbody>
            ${getLabData().alumni
              .map(
                (a) => `
              <tr>
                <td><strong>${escapeHtml(ko ? a.nameKo || a.name : a.name)}</strong></td>
                <td>${escapeHtml(ko ? a.degreeKo || a.degree : a.degree)}</td>
                <td>${escapeHtml(ko ? a.positionKo || a.position : a.position)}</td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
        </div>
      </section>
    </div>
  `;
}
