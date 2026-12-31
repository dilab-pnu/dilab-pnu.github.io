// Photo route: chronological lab gallery cards with in-card slides and lightbox metadata.

import { getLabData, state } from "../state.js";
import { escapeHtml, resolveAsset } from "../util.js";
import { getPageDesc } from "../i18n.js";

export function getPhotoSlides(ph) {
  if (Array.isArray(ph.images) && ph.images.length > 0) return ph.images;
  return ph.image ? [ph.image] : [];
}

export function renderPhoto() {
  const ko = state.lang === "ko";
  const years = ["all", "2026", "2025", "2024", "earlier"];
  const filtered = getLabData().photos
    .map((ph, origIdx) => ({ ph, origIdx }))
    .filter(({ ph }) => {
      if (state.photoYear === "all") return true;
      if (state.photoYear === "earlier") return ph.year <= 2023;
      return String(ph.year) === state.photoYear;
    });
  const totalSlidesCount = filtered.reduce((acc, { ph }) => acc + getPhotoSlides(ph).length, 0);

  return `
    <div class="container">
      <div class="page-header">
        <div class="page-eyebrow">${ko ? `연구실 활동 · ${filtered.length}개 행사 · 총 ${totalSlidesCount}장` : `Gallery · ${filtered.length} Events · ${totalSlidesCount} Photos`}</div>
        <h1 class="page-title">Photo</h1>
        <p class="page-desc">${escapeHtml(
          getPageDesc(
            "photo",
            ko,
            "국내외 학술대회, 워크숍, 학위수여식 및 연구실 행사 전체 사진입니다. 카드 내 화살표(‹ ›) 또는 사진을 클릭해 행사별 모든 사진을 크게 볼 수 있습니다.",
            "Complete archive of conferences, workshops, graduation ceremonies, and lab events. Use card arrows or click any event to browse all slides in high resolution."
          )
        )}</p>
      </div>

      <div class="filter-bar">
        <div class="year-tabs">
          ${years
            .map(
              (y) => `
            <button type="button" class="filter-btn ${state.photoYear === y ? "active" : ""}" data-photo-year="${y}">
              ${y === "all" ? (ko ? "전체" : "All") : y === "earlier" ? "2022–2023" : y}
            </button>
          `
            )
            .join("")}
        </div>
        <div class="photo-total-pill">${ko ? `${filtered.length}개 행사 · 총 ${totalSlidesCount}장` : `${filtered.length} Events · ${totalSlidesCount} Photos`}</div>
      </div>

      <div class="photo-grid">
        ${filtered
          .map(({ ph, origIdx }) => {
            const slides = getPhotoSlides(ph);
            const multi = slides.length > 1;
            const coverSrc = resolveAsset(slides[0] || ph.image);
            const fullTitle = ph.caption ? `${ph.title} — ${ph.caption}` : ph.title;
            return `
          <div class="photo-card" data-photo-idx="${origIdx}" data-cur-slide="0" role="button" tabindex="0">
            <div class="photo-img-wrap">
              <img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(fullTitle)}" referrerpolicy="no-referrer" loading="lazy" decoding="async">
              ${
                multi
                  ? `<span class="photo-count-badge" aria-label="${slides.length} photos">1 / ${slides.length}</span>
                     <button type="button" class="photo-card-nav prev" data-ph-step="-1" aria-label="${ko ? "이전 사진" : "Previous photo"}">&lsaquo;</button>
                     <button type="button" class="photo-card-nav next" data-ph-step="1" aria-label="${ko ? "다음 사진" : "Next photo"}">&rsaquo;</button>`
                  : ""
              }
            </div>
            <div class="photo-meta">
              <div class="photo-title">${escapeHtml(ph.title)}</div>
              <div class="photo-date">${escapeHtml(ph.date)}${multi ? ` · ${slides.length}${ko ? "장" : " photos"}` : ""}</div>
            </div>
          </div>
        `;
          })
          .join("")}
      </div>
    </div>
  `;
}
