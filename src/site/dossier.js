// Member profile dossier modal (PI + lab members publications, awards, education, career).

import { getLabData, state, runtime } from "./state.js";
import {
  escapeHtml,
  safeUrl,
  resolveAsset,
  formatAuthorsHtml,
  getJournalImpactBadge,
  getMemberPublications,
  detectAuthorRole,
  getMemberAwards,
  openLightbox
} from "./util.js";

export function closeMemberDossier() {
  const modal = document.getElementById("member-dossier-modal");
  if (!modal || !modal.classList.contains("open")) return;
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
  runtime.activeDossierMemberId = null;
  if (!document.getElementById("lightbox")?.classList.contains("open")) {
    document.body.style.overflow = "";
  }
  if (runtime.lastFocusedBeforeModal && typeof runtime.lastFocusedBeforeModal.focus === "function") {
    runtime.lastFocusedBeforeModal.focus();
    runtime.lastFocusedBeforeModal = null;
  }
}

export function openMemberDossier(memberId) {
  const modal = document.getElementById("member-dossier-modal");
  const body = document.getElementById("member-dossier-body");
  if (!modal || !body) return;
  if (!modal.classList.contains("open")) {
    runtime.lastFocusedBeforeModal = document.activeElement;
  }
  runtime.activeDossierMemberId = memberId;

  const ko = state.lang === "ko";
  const isPi = memberId === "pi";
  let member = null;
  let groupTitle = "";

  if (isPi) {
    member = getLabData().pi;
    groupTitle = ko ? getLabData().pi.roleKo : getLabData().pi.roleEn;
  } else {
    const mMatch = String(memberId || "").match(/^g(\d+)-m(\d+)$/);
    if (mMatch) {
      const g = getLabData().memberGroups[Number(mMatch[1])];
      if (g && g.members[Number(mMatch[2])]) {
        member = g.members[Number(mMatch[2])];
        groupTitle = ko ? g.titleKo : g.titleEn;
      }
    }
  }
  if (!member) return;

  const dispName = isPi
    ? ko ? member.nameKo : member.nameEn
    : ko ? member.nameKo || member.name : member.name;
  const altName = isPi
    ? ko ? member.nameEn : member.nameKo
    : ko ? member.name : member.nameKo || "";
  const roleText = isPi ? (ko ? member.deptKo : member.deptEn) : (ko ? member.roleKo || member.role : member.role);
  const keywords = ko ? member.keywordsKo || member.keywordsEn || [] : member.keywordsEn || [];
  const career = ko ? member.careerKo || member.careerEn || [] : member.careerEn || [];
  const education = ko ? member.educationKo || member.educationEn || [] : member.educationEn || [];
  const pubs = getMemberPublications(member);
  const awards = getMemberAwards(member);
  const initials = (member.name || member.nameEn || "DI")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const avatarHtml = member.photo
    ? `<img class="dossier-photo ${isPi ? "is-pi" : ""}" src="${escapeHtml(resolveAsset(member.photo))}" alt="${escapeHtml(dispName)}">`
    : `<div class="dossier-placeholder">${escapeHtml(initials)}</div>`;

  const pubsToShow = isPi ? pubs.slice(0, 8) : pubs;
  const totalPubDisplay = isPi ? `${state.scholarMetrics.works}+` : String(pubs.length);

  body.innerHTML = `
    <div class="dossier-head">
      <div class="dossier-head-main">
        ${avatarHtml}
        <div class="dossier-head-info">
          <div class="dossier-eyebrow">${escapeHtml(groupTitle)}</div>
          <h2 class="dossier-name">${escapeHtml(dispName)}${altName ? ` <span class="dossier-alt-name">${escapeHtml(altName)}</span>` : ""}</h2>
          <p class="dossier-role">${escapeHtml(roleText)}</p>
          ${
            keywords.length
              ? `<div class="dossier-tags">${keywords.map((k) => `<span class="dossier-tag">${escapeHtml(k)}</span>`).join("")}</div>`
              : ""
          }
          <div class="dossier-stats-bar">
            <span><strong>${totalPubDisplay}</strong> ${ko ? "편의 논문" : "Publications"}</span>
            <span><strong>${awards.length}</strong> ${ko ? "건의 수상 · 장학" : "Honors & Awards"}</span>
            ${isPi ? `<span><strong>${state.scholarMetrics.citations.toLocaleString()}+</strong> ${ko ? "피인용" : "Citations"}</span>` : ""}
            ${isPi ? `<span><strong>h-${state.scholarMetrics.hIndex}</strong></span>` : ""}
          </div>
          ${
            member.email || (member.links && member.links.length)
              ? `<div class="dossier-pi-links">
                  ${member.email ? `<span class="mono">${escapeHtml(member.email)}</span>` : ""}
                  ${(member.links || []).map((l) => `<a href="${escapeHtml(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} &nearr;</a>`).join("")}
                 </div>`
              : ""
          }
        </div>
      </div>
      <button type="button" class="dossier-close" id="dossier-close-btn" aria-label="Close">&times;</button>
    </div>

    <div class="dossier-scroll">
      ${
        career.length || education.length
          ? `<section class="dossier-sec">
              <h3 class="dossier-sec-title">${ko ? "소속 및 학력 · 주요 이력" : "Profile, Affiliation & Education"}</h3>
              <ul class="dossier-bio-list">
                ${career.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}
                ${education.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}
              </ul>
            </section>`
          : ""
      }

      <section class="dossier-sec">
        <div class="dossier-sec-head">
          <h3 class="dossier-sec-title">${ko ? "수상 및 선정 실적" : "Honors, Awards & Fellowships"} (${awards.length})</h3>
        </div>
        ${
          awards.length
            ? `<div class="dossier-awards-list">
                ${awards
                  .map(
                    (a) => `
                  <div class="dossier-award-row">
                    <div class="dossier-award-body">
                      <div class="dossier-award-meta">${escapeHtml(a.date)} · ${escapeHtml(ko ? a.agency : a.agencyEn || a.agency)}</div>
                      <div class="dossier-award-title">${escapeHtml(ko ? a.title : a.titleEn || a.title)}</div>
                      <div class="dossier-award-desc">${escapeHtml(ko ? a.desc : a.descEn || a.desc)}</div>
                      ${
                        a.links && a.links.length
                          ? `<div class="dossier-award-links">${a.links.map((l) => `<a href="${escapeHtml(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} &nearr;</a>`).join("")}</div>`
                          : ""
                      }
                    </div>
                    ${
                      a.images && a.images.length
                        ? `<img class="dossier-award-thumb" src="${escapeHtml(resolveAsset(a.images[0]))}" alt="${escapeHtml(a.title)}" data-dossier-lb="${escapeHtml(resolveAsset(a.images[0]))}" data-dossier-lb-title="${escapeHtml(ko ? a.title : a.titleEn || a.title)}" data-dossier-lb-date="${escapeHtml(a.date)}">`
                        : ""
                    }
                  </div>
                `
                  )
                  .join("")}
              </div>`
            : `<p class="dossier-empty">${ko ? "등록된 수상 및 선정 이력이 업데이트될 예정입니다." : "Awards and fellowship records will be updated soon."}</p>`
        }
      </section>

      <section class="dossier-sec">
        <div class="dossier-sec-head">
          <h3 class="dossier-sec-title">${isPi ? (ko ? "최근 대표 논문" : "Recent Representative Papers") : (ko ? "참여 학술 논문" : "Publications")} (${pubs.length}${isPi ? ` / ${state.scholarMetrics.works}+` : ""})</h3>
          ${isPi ? `<button type="button" class="dossier-view-all-btn" id="dossier-all-pubs-btn">${ko ? "전체 논문 목록 보기" : "View All Publications"} &rarr;</button>` : ""}
        </div>
        ${
          pubsToShow.length
            ? `<ol class="dossier-pub-list">
                ${pubsToShow
                  .map((p) => {
                    const roleBadge = !isPi ? `<span class="dossier-role-pill">${escapeHtml(detectAuthorRole(p.authors, member, ko))}</span>` : "";
                    const pubHref = safeUrl(p.link);
                    return `
                      <li class="dossier-pub-item">
                        <div class="dossier-pub-num">#${escapeHtml(p.num)}</div>
                        <div>
                          <div class="dossier-pub-title">${escapeHtml(p.title)}</div>
                          <div class="dossier-pub-authors">${formatAuthorsHtml(p.authors)}</div>
                          <div class="dossier-pub-meta">
                            <em>${escapeHtml(p.journal)}</em> (${escapeHtml(p.year)})
                            ${getJournalImpactBadge(p.journal)}
                            ${roleBadge}
                            ${p.link && pubHref !== "#" ? `<a class="pub-link" href="${escapeHtml(pubHref)}" target="_blank" rel="noopener noreferrer">DOI &nearr;</a>` : ""}
                          </div>
                        </div>
                      </li>
                    `;
                  })
                  .join("")}
              </ol>`
            : `<p class="dossier-empty">${ko ? "등록된 논문 목록에 해당 연구원의 논문이 아직 없습니다 (진행 중 연구 포함)." : "No indexed publications listed yet (including ongoing manuscripts)."}</p>`
        }
      </section>
    </div>
  `;

  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  const closeBtn = document.getElementById("dossier-close-btn");
  if (closeBtn) {
    closeBtn.addEventListener("click", closeMemberDossier);
    closeBtn.focus();
  }

  const allPubsBtn = document.getElementById("dossier-all-pubs-btn");
  if (allPubsBtn) {
    allPubsBtn.addEventListener("click", () => {
      closeMemberDossier();
      window.location.hash = "#publications";
    });
  }

  body.querySelectorAll("[data-dossier-lb]").forEach((imgEl) => {
    imgEl.addEventListener("click", () => {
      openLightbox(
        imgEl.getAttribute("data-dossier-lb"),
        imgEl.getAttribute("data-dossier-lb-title"),
        imgEl.getAttribute("data-dossier-lb-date")
      );
    });
  });
}
