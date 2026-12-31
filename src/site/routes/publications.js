// Publications route: journal covers, live year/keyword filtering, and author highlighting.

import { getLabData, state } from "../state.js";
import { escapeHtml, safeUrl, formatAuthorsHtml, getJournalImpactBadge } from "../util.js";
import { getPageDesc } from "../i18n.js";
import { renderCoverCarouselHtml } from "./home.js";

export function buildPubResultsHtml() {
  const q = state.pubQuery.trim().toLowerCase();

  const filtered = getLabData().publications.filter((p) => {
    const yearMatch =
      state.pubYear === "all" ||
      (state.pubYear === "earlier" ? p.year <= 2021 : String(p.year) === state.pubYear);
    if (!yearMatch) return false;
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      p.authors.toLowerCase().includes(q) ||
      p.journal.toLowerCase().includes(q)
    );
  });

  const grouped = {};
  filtered.forEach((p) => {
    const key = p.year <= 2021 ? "2021 & Earlier" : String(p.year);
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(p);
  });
  const groupKeys = Object.keys(grouped).sort((a, b) => {
    if (a === "2021 & Earlier") return 1;
    if (b === "2021 & Earlier") return -1;
    return Number(b) - Number(a);
  });

  if (groupKeys.length === 0) {
    return `<p style="color:var(--ink-muted);padding:24px 0;">${
      state.lang === "ko" ? "조건에 맞는 논문이 없습니다." : "No publications matched your filter."
    }</p>`;
  }

  return groupKeys
    .map(
      (gk) => `
      <h2 class="pub-year-heading">${gk === "2021 & Earlier" && state.lang === "ko" ? "2021년 이전" : gk}</h2>
      <ol class="pub-list">
        ${grouped[gk]
          .map(
            (p) => `
          <li class="pub-item">
            <div class="pub-num">${escapeHtml(p.num)}.</div>
            <div>
              <div class="pub-title">${escapeHtml(p.title)}</div>
              <div class="pub-authors">${formatAuthorsHtml(p.authors)}</div>
              <div class="pub-journal">
                <em>${escapeHtml(p.journal)}</em> (${escapeHtml(p.year)})
                ${getJournalImpactBadge(p.journal)}
                ${p.status ? `<span class="pub-badge">${escapeHtml(p.status)}</span>` : ""}
                ${
                  p.link && safeUrl(p.link) !== "#"
                    ? `<a class="pub-link" href="${escapeHtml(safeUrl(p.link))}" target="_blank" rel="noopener noreferrer">DOI &nearr;</a>`
                    : ""
                }
              </div>
            </div>
          </li>
        `
          )
          .join("")}
      </ol>
    `
    )
    .join("");
}

export function renderPublications() {
  const ko = state.lang === "ko";
  const years = ["all", "2026", "2025", "2024", "2023", "2022", "earlier"];

  const totalWorks = getLabData().publications.length;
  return `
    <div class="container">
      <div class="page-header">
        <div class="page-eyebrow">${ko ? "연구 성과" : "Academic Output"}</div>
        <h1 class="page-title">Publications</h1>
        <p class="page-desc">${escapeHtml(
          getPageDesc(
            "publications",
            ko,
            "2014년부터 현재까지 발표된 전체 {count}편의 SCI 학술 논문(#1–#{count}) 및 선정 저널 표지 목록입니다. 연도 필터와 검색으로 빠르게 찾아보실 수 있습니다.",
            "Complete list of all {count} peer-reviewed journal articles (#1–#{count}, 2014–2026) and selected journal cover artworks.",
            { count: totalWorks }
          )
        )}</p>
      </div>

      <div class="pub-metrics-bar">
        <div class="pub-metric-cell">
          <div class="pub-metric-val">${totalWorks}+</div>
          <div class="pub-metric-lbl">${ko ? "SCI 학술 논문" : "Journal Articles"}</div>
        </div>
        <div class="pub-metric-cell">
          <div class="pub-metric-val" data-metric="citations">${state.scholarMetrics.citations.toLocaleString()}+</div>
          <div class="pub-metric-lbl">${ko ? "누적 피인용 (OpenAlex)" : "Citations (OpenAlex)"}</div>
        </div>
        <div class="pub-metric-cell">
          <div class="pub-metric-val" data-metric="hindex">${state.scholarMetrics.hIndex}</div>
          <div class="pub-metric-lbl">h-index</div>
        </div>
        <div class="pub-metric-cell">
          <div class="pub-metric-val">${getLabData().covers.length}</div>
          <div class="pub-metric-lbl">${ko ? "선정 저널 표지" : "Journal Covers"}</div>
        </div>
      </div>

      <h2 class="group-heading">${ko ? "표지 선정 논문 (Journal Covers)" : "Selected Journal Covers"}</h2>
      ${renderCoverCarouselHtml(false)}

      <div class="filter-bar">
        <div class="year-tabs">
          ${years
            .map(
              (y) => `
            <button type="button" class="filter-btn ${state.pubYear === y ? "active" : ""}" data-pub-year="${y}">
              ${y === "all" ? (ko ? "전체" : "All") : y === "earlier" ? (ko ? "2021년 이전" : "2021 & Earlier") : y}
            </button>
          `
            )
            .join("")}
        </div>
        <input type="search" id="pub-search" class="search-input" placeholder="${
          ko ? "논문 제목, 저자, 저널명 검색..." : "Search title, author, journal..."
        }" value="${escapeHtml(state.pubQuery)}">
      </div>

      <div id="pub-results">${buildPubResultsHtml()}</div>
    </div>
  `;
}
