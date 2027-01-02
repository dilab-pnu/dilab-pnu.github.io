// News route: lab announcements, awards, and category filtering.

import { getLabData, state } from "../state.js";
import { escapeHtml, safeUrl, resolveAsset } from "../util.js";
import { getPageDesc } from "../i18n.js";

export function renderNews() {
  const ko = state.lang === "ko";
  const awardCount = getLabData().news.filter((n) => n.category === "award").length;
  const grantCount = getLabData().news.filter((n) => n.category === "grant").length;
  const tabs = [
    { id: "all", label: `All (${getLabData().news.length})` },
    { id: "award", label: `Awards & Honors (${awardCount})` },
    { id: "grant", label: `Research Grants (${grantCount})` }
  ];

  const list = getLabData().news.filter((n) => state.newsFilter === "all" || n.category === state.newsFilter);

  const byYear = {};
  list.forEach((n) => { const y = String(n.date).slice(0, 4); (byYear[y] = byYear[y] || []).push(n); });
  const ys = Object.keys(byYear).sort().reverse();
  return `
  <div class="container journal journal-newspage">
    <div class="journal-pagehead">
      <h1>News</h1>
      <p>${escapeHtml(getPageDesc("news", ko, "수상 실적과 연구과제 수주 소식을 전합니다.", "Recent awards and research grants."))}</p>
      <div class="journal-tabs" role="group" aria-label="${ko ? "소식 분류" : "Filter news"}">
        ${tabs.map((x) => `<button type="button" aria-pressed="${state.newsFilter === x.id}" data-news-filter="${x.id}">${x.label}</button>`).join("")}
      </div>
    </div>
    ${ys.map((y) => `
    <section class="journal-year">
      <h2>${y}<small>${byYear[y].length} item${byYear[y].length > 1 ? "s" : ""}</small></h2>
      <div>
        ${byYear[y].map((n) => {
          const nt = ko ? n.title : n.titleEn || n.title;
          const imgs = n.images || [];
          return `
        <article class="journal-item">
          <div>
            <p class="journal-src">${escapeHtml(n.date)} · ${escapeHtml(ko ? n.agency : n.agencyEn || n.agency)}</p>
            <h3>${escapeHtml(nt)}</h3>
            <p>${escapeHtml(ko ? n.desc : n.descEn || n.desc)}</p>
            ${(n.links || []).length ? `<p class="journal-links">${n.links.map((l) => `<a href="${escapeHtml(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)}</a>`).join("")}</p>` : ""}
          </div>
          ${imgs.length ? `<div class="news-thumbs journal-stack" data-n="${Math.min(imgs.length, 3)}">${imgs.map((im) => `<img src="${escapeHtml(resolveAsset(im))}" alt="${escapeHtml(nt)}" referrerpolicy="no-referrer" loading="lazy" role="button" tabindex="0" data-lb-title="${escapeHtml(nt)}" data-lb-date="${escapeHtml(n.date)}">`).join("")}</div>` : ""}
        </article>`;
        }).join("")}
      </div>
    </section>`).join("")}
  </div>`;
}
