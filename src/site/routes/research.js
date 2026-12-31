// Research route: lab research focus areas and methodology cards.

import { getLabData, state } from "../state.js";
import { escapeHtml, resolveAsset } from "../util.js";
import { getPageDesc } from "../i18n.js";
import { renderOrbitalChronicleSection } from "./home.js";

export function renderResearch() {
  const ko = state.lang === "ko";
  return `
    <div class="container">
      <div class="page-header">
        <div class="page-eyebrow">${ko ? "연구 분야" : "Research Overview"}</div>
        <h1 class="page-title">Research Areas</h1>
        <p class="page-desc">${escapeHtml(
          getPageDesc(
            "research",
            ko,
            "문헌 데이터 구조화, 로봇 자동화·디지털 트윈 기반 가상 자율실험실, 범용 머신러닝 포텐셜(MLIP) 다중스케일 시뮬레이션, 제1원리 DFT 메커니즘 규명을 통합 수행합니다.",
            "Integrating LLM-enabled data structuring, virtual self-driving laboratory automation, machine learning interatomic potentials, and first-principles DFT analysis."
          )
        )}</p>
      </div>
    </div>

    ${renderOrbitalChronicleSection()}

    <div class="container" style="margin-top:36px;">
      <div class="research-list">
        ${getLabData().researchAreas
          .map((r) => {
            const rTitle = ko ? r.titleKo || r.title : r.title;
            const rDesc = ko ? r.descriptionKo || r.description : r.description;
            const hasMedia = Boolean(r.image || r.video);
            const posterSrc = r.image ? resolveAsset(r.image) : "";
            const videoSrc = r.video ? resolveAsset(r.video) : "";
            return `
            <section>
              <div class="research-block ${hasMedia ? "" : "single-col"}">
                <div>
                  <div class="research-num">Research Area ${r.num}</div>
                  <h2>${escapeHtml(rTitle)}</h2>
                  <p>${escapeHtml(rDesc)}</p>
                </div>
                ${
                  hasMedia
                    ? videoSrc
                      ? `<div class="research-fig" data-cover-img="${escapeHtml(posterSrc)}" data-cover-video="${escapeHtml(videoSrc)}" data-cover-title="Research Area ${escapeHtml(r.num)} · ${escapeHtml(rTitle)}" role="button" tabindex="0"><video src="${escapeHtml(videoSrc)}" poster="${escapeHtml(posterSrc)}" autoplay loop muted playsinline preload="auto" aria-label="${escapeHtml(rTitle)}"></video></div>`
                      : `<div class="research-fig" data-cover-img="${escapeHtml(posterSrc)}" data-cover-title="Research Area ${escapeHtml(r.num)} · ${escapeHtml(rTitle)}" role="button" tabindex="0"><img src="${escapeHtml(posterSrc)}" alt="${escapeHtml(rTitle)}" referrerpolicy="no-referrer" loading="lazy" decoding="async"></div>`
                    : ""
                }
              </div>
              ${
                r.subFigures && r.subFigures.length
                  ? `
                <div class="subfig-grid">
                  ${r.subFigures
                    .map(
                      (sf) => {
                        const sfCap = ko ? sf.captionKo || sf.caption : sf.caption;
                        return `
                    <div class="subfig-card" data-cover-img="${escapeHtml(resolveAsset(sf.image))}" data-cover-title="${escapeHtml(sfCap)}" role="button" tabindex="0">
                      <img src="${escapeHtml(resolveAsset(sf.image))}" alt="${escapeHtml(sfCap)}" referrerpolicy="no-referrer" loading="lazy" decoding="async">
                      <div class="subfig-caption">${escapeHtml(sfCap)}</div>
                    </div>
                  `;
                      }
                    )
                    .join("")}
                </div>
              `
                  : ""
              }
            </section>
          `;
          })
          .join("")}
      </div>
    </div>
  `;
}
