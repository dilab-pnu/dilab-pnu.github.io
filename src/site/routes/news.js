// News route: lab announcements, awards, and category filtering.

import { getLabData, state } from "../state.js";
import { escapeHtml, safeUrl, resolveAsset } from "../util.js";
import { getPageDesc } from "../i18n.js";

export function renderNews() {
  const ko = state.lang === "ko";
  const awardCount = getLabData().news.filter((n) => n.category === "award").length;
  const grantCount = getLabData().news.filter((n) => n.category === "grant").length;
  const tabs = [
    { id: "all", label: ko ? `전체 (${getLabData().news.length})` : `All (${getLabData().news.length})` },
    { id: "award", label: ko ? `수상 및 선정 (${awardCount})` : `Awards & Honors (${awardCount})` },
    { id: "grant", label: ko ? `연구과제 수주 (${grantCount})` : `Research Grants (${grantCount})` }
  ];

  const list = getLabData().news.filter((n) => state.newsFilter === "all" || n.category === state.newsFilter);

  return `
    <div class="container">
      <div class="page-header">
        <div class="page-eyebrow">${ko ? "연구실 소식 · 수상 및 과제" : "LAB UPDATES · AWARDS & PROJECTS"}</div>
        <h1 class="page-title">${ko ? "뉴스 & 연구과제" : "News & Grants"}</h1>
        <p class="page-desc">${escapeHtml(
          getPageDesc(
            "news",
            ko,
            "수상 실적, 국책 및 산학 연구과제 수주, 주요 언론 보도 소식을 전합니다.",
            "Recent awards, national and industry R&D grants, and media coverage (2022–2026)."
          )
        )}</p>
      </div>

      <div class="filter-bar">
        <div class="year-tabs">
          ${tabs
            .map(
              (t) => `
            <button type="button" class="filter-btn ${state.newsFilter === t.id ? "active" : ""}" data-news-filter="${t.id}">
              ${t.label}
            </button>
          `
            )
            .join("")}
        </div>
      </div>

      <div class="news-feed">
        ${list
          .map(
            (n) => {
              const nTitle = ko ? n.title : n.titleEn || n.title;
              const nAgency = ko ? n.agency : n.agencyEn || n.agency;
              const nDesc = ko ? n.desc : n.descEn || n.desc;
              const imgCnt = (n.images || []).length;
              const thumbsCols = Math.min(3, Math.max(1, imgCnt));
              return `
          <article class="news-card ${imgCnt ? (imgCnt >= 3 ? "has-3-imgs" : "") : "no-img"}">
            <div>
              <div class="news-top">
                <span class="news-tag ${n.category === "grant" ? "grant" : ""}">${escapeHtml(nAgency)}</span>
                <span class="news-date">${escapeHtml(n.date)}</span>
              </div>
              <h3>${escapeHtml(nTitle)}</h3>
              <p>${escapeHtml(nDesc)}</p>
              ${
                n.links && n.links.length
                  ? `<div class="news-links">${n.links
                      .map(
                        (l) =>
                          `<a href="${escapeHtml(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} &nearr;</a>`
                      )
                      .join("")}</div>`
                  : ""
              }
            </div>
            ${
              imgCnt
                ? `<div class="news-thumbs cols-${thumbsCols}">
                    ${n.images
                      .map(
                        (img) =>
                          `<img src="${escapeHtml(resolveAsset(img))}" alt="${escapeHtml(nTitle)}" referrerpolicy="no-referrer" loading="lazy" role="button" tabindex="0" data-lb-title="${escapeHtml(nTitle)}" data-lb-date="${escapeHtml(n.date)}">`
                      )
                      .join("")}
                  </div>`
                : ""
            }
          </article>
        `;
            }
          )
          .join("")}
      </div>
    </div>
  `;
}
