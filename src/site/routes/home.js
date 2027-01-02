// Home route: interactive specimen showcase, cover carousel, and latest highlights.

import { ASSET_VER, getLabData, state } from "../state.js";
import {
  escapeHtml,
  safeUrl,
  resolveAsset,
  formatAuthorsHtml
} from "../util.js";
import { getActiveQuote, getSiteCopy } from "../i18n.js";

export function renderCoverCarouselHtml(isDark) {
  const ko = state.lang === "ko";
  const total = getLabData().covers.length;
  const totalStr = String(total).padStart(2, "0");
  const tripled = [];
  for (let copy = 0; copy < 3; copy++) {
    for (let i = 0; i < total; i++) {
      tripled.push({ cover: getLabData().covers[i], realIdx: i, domIdx: copy * total + i, isMiddle: copy === 1 });
    }
  }
  return `
    <div class="cover-carousel ${isDark ? "cover-carousel-dark" : "cover-carousel-light"}" data-cover-count="${total}" tabindex="0" aria-label="${
      ko ? "선정 저널 표지 무한 가로 카드 캐러셀" : "Selected Journal Covers Infinite Carousel"
    }">
      <div class="cover-carousel-viewport">
        <button type="button" class="cover-edge-btn prev" data-cover-nav="-1" aria-label="${ko ? "이전 표지" : "Previous cover"}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>
        </button>
        <div class="cover-carousel-track">
          ${tripled
            .map(
              ({ cover: c, realIdx, domIdx, isMiddle }) => `
            <article class="cover-slide ${isMiddle && realIdx === 0 ? "is-active" : ""}" data-dom-idx="${domIdx}" data-real-idx="${realIdx}" role="button" tabindex="${isMiddle ? "0" : "-1"}">
              <div class="cover-slide-top">
                <span class="cover-slide-idx">${String(realIdx + 1).padStart(2, "0")}</span>
                <span class="cover-slide-year">${escapeHtml(c.year)}</span>
              </div>
              <div class="cover-slide-media">
                <img src="${escapeHtml(resolveAsset(c.image))}" alt="${escapeHtml(c.journal)}" referrerpolicy="no-referrer" draggable="false" loading="eager" decoding="async">
              </div>
              <div class="cover-slide-meta">
                <div class="cover-slide-journal">${escapeHtml(c.journal)}</div>
              </div>
            </article>
          `
            )
            .join("")}
        </div>
        <button type="button" class="cover-edge-btn next" data-cover-nav="1" aria-label="${ko ? "다음 표지" : "Next cover"}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
        </button>
      </div>
      <div class="cover-carousel-foot">
        <div class="cover-dots" role="tablist" aria-label="${ko ? "표지 선택" : "Select cover"}">
          ${getLabData().covers
            .map(
              (c, i) => `
            <button type="button" class="cover-dot ${i === 0 ? "active" : ""}" data-cover-dot="${i}" aria-label="${escapeHtml(c.journal)} (${escapeHtml(c.year)})" aria-selected="${i === 0}"></button>
          `
            )
            .join("")}
        </div>
        <div class="cover-foot-controls">
          <span class="cover-counter" data-cover-counter>01 / ${totalStr}</span>
          <div class="cover-mini-nav">
            <button type="button" class="cover-mini-btn" data-cover-nav="-1" aria-label="${ko ? "이전 표지" : "Previous cover"}">&larr;</button>
            <button type="button" class="cover-mini-btn" data-cover-nav="1" aria-label="${ko ? "다음 표지" : "Next cover"}">&rarr;</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderHome() {
  const ko = state.lang === "ko";
  const pillarThumbs = {
    "01": `assets/research_p1.webp?v=${ASSET_VER}`,
    "02": `assets/research_p2.webp?v=${ASSET_VER}`,
    "03": `assets/research_p3.webp?v=${ASSET_VER}`,
    "04": `assets/research_p4.webp?v=${ASSET_VER}`
  };

  const heroSpecimens = [
    {
      tabLabel: "Li₂MnO₃",
      img: `assets/home_q3.webp?v=${ASSET_VER}`,
      alt: "Monoclinic Li2MnO3 layered cathode crystal structure",
      lightboxTitle: "Monoclinic Li2MnO3 Layered Cathode (C2/m) — Chem. Mater. 2024 (Fig. 1a)"
    },
    {
      tabLabel: "Li₆PS₅Cl",
      img: `assets/home_argyrodite.webp?v=${ASSET_VER}`,
      alt: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Electrolyte (Chem. Eng. J. 2026)",
      lightboxTitle: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Solid Electrolyte — Chem. Eng. J. 2026"
    },
    {
      tabLabel: "Co–N₄",
      img: `assets/home_sac.webp?v=${ASSET_VER}`,
      alt: "Planar Co-N4 Single-Atom Catalyst on Graphene (Nanoscale 2026)",
      lightboxTitle: "Planar Co–N₄ Single-Atom Catalyst — Nanoscale 2026 · Adv. Sci. 2025"
    }
  ];
  const sc = getSiteCopy();
  const heroEyebrow = ko
    ? (getLabData().home && getLabData().home.eyebrowKo) || "부산대학교 나노에너지공학과 · DATA INTELLIGENCE LAB"
    : (getLabData().home && getLabData().home.eyebrowEn) || "PUSAN NATIONAL UNIVERSITY · NANOENERGY ENGINEERING";
  const heroTitleRaw = ko
    ? sc.heroTitleKo || "양자역학적 정밀도와\n데이터 지능의 결합"
    : sc.heroTitleEn || "Atomistic Physics Meets\nData Intelligence.";
  const heroTitleHtml = escapeHtml(heroTitleRaw).replace(/\r?\n/g, "<br>");
  const awardVal = sc.awardVal || "Grand Prize";
  const awardLabel = sc.awardLabel || "2026 AI Co-Scientist Korea";
  const curQuote = getActiveQuote();

  const D = getLabData();
  const t = (a, b) => (ko ? a : b);
  const years = {};
  D.publications.forEach((p) => { years[p.year] = (years[p.year] || 0) + 1; });
  const yKeys = Object.keys(years).sort();
  const yMax = Math.max(...Object.values(years));
  const areas = D.researchAreas.map((r) => ({
    ...r,
    t: r.title,
    d: ko ? r.shortDescKo || r.shortDesc : r.shortDesc,
    img: resolveAsset(r.image || pillarThumbs[r.num] || pillarThumbs["01"])
  }));
  const news = D.news.slice(0, 5).map((n) => ({
    date: n.date, t: ko ? n.title : n.titleEn || n.title, a: ko ? n.agency : n.agencyEn || n.agency,
    img: (n.images || [])[0] ? resolveAsset(n.images[0]) : ""
  }));
  const firstImg = (news.find((n) => n.img) || {}).img || "";
  return `
  <div class="journal">
    <section class="container journal-hero">
      <div class="journal-hero-copy">
        <p class="journal-dept">${escapeHtml(heroEyebrow)}</p>
        <h1>${heroTitleHtml}</h1>
        <p class="journal-lead">${escapeHtml(ko ? D.home.introKo : D.home.introEn)}</p>
        <p class="journal-links"><a href="#research">Our research</a><a href="#publications">Publications</a><a href="#members">People</a><a href="#location">Visit &amp; join us</a></p>
      </div>
      <figure class="journal-fig">
        <div class="journal-tabs" role="group" aria-label="${t("원자구조 선택", "Choose a structure")}">
          ${heroSpecimens.map((s, i) => `<button type="button" aria-pressed="${i === 0}" data-journal-spec="${i}">${escapeHtml(s.tabLabel)}</button>`).join("")}
        </div>
        <div class="journal-stage">${heroSpecimens.map((x, i) => `<img class="${i === (state.heroSpecimen || 0) ? "on" : ""}" src="${x.img}" alt="${escapeHtml(x.alt)}" data-lightbox-img="${x.img}" data-lightbox-title="${escapeHtml(x.lightboxTitle)}" role="button" tabindex="0">`).join("")}</div>
        <figcaption id="journal-cap"></figcaption>
      </figure>
    </section>

    <section class="container journal-stats">
      <div><b>${state.scholarMetrics.works}</b>peer-reviewed papers</div>
      <div><b data-metric="citations">${state.scholarMetrics.citations.toLocaleString()}+</b>citations</div>
      <div><b data-metric="hindex">${state.scholarMetrics.hIndex}</b>h-index</div>
      <div><b>${escapeHtml(awardVal)}</b>${escapeHtml(awardLabel)}</div>
    </section>

    <section class="container journal-sec reveal-on-scroll">
      <header><h2>Research</h2><a href="#research">See all research</a></header>
      <div class="journal-areas">
        <div class="journal-area-list">
          ${areas.map((r, i) => `
          <div class="journal-area ${i === 0 ? "on" : ""}">
            <button type="button" data-journal-area="${i}" aria-expanded="${i === 0}">${escapeHtml(r.t)}</button>
            <div class="journal-area-body"><div><p>${escapeHtml(r.d)}</p><img src="${escapeHtml(r.img)}" alt="" loading="lazy"></div></div>
          </div>`).join("")}
        </div>
        <div class="journal-area-fig">${areas.map((r, i) => `<img class="${i === 0 ? "on" : ""}" src="${escapeHtml(r.img)}" alt="${escapeHtml(r.t)}" data-lightbox-img="${escapeHtml(r.img)}" data-lightbox-title="${escapeHtml(r.t)}" role="button" tabindex="0">`).join("")}</div>
      </div>
    </section>

    <section class="container journal-sec reveal-on-scroll">
      <header><h2>Publications</h2><a href="#publications">All ${D.publications.length} papers</a></header>
      <div class="journal-bars" role="group" aria-label="${t("연도별 논문 수", "Papers per year")}">
        ${yKeys.map((y) => `<button type="button" data-journal-year="${y}" aria-pressed="false" aria-label="${y}: ${years[y]}"><span>${years[y]}</span><i style="height:${Math.round((years[y] / yMax) * 92)}px"></i><em data-s="’${y.slice(2)}">${y}</em></button>`).join("")}
      </div>
      <div id="journal-papers" aria-live="polite"></div>
    </section>

    <section class="container journal-sec journal-covers reveal-on-scroll">
      <header><h2>Journal covers</h2></header>
      ${renderCoverCarouselHtml(false)}
    </section>

    <section class="container journal-sec reveal-on-scroll">
      <header><h2>News</h2><a href="#news">All news</a></header>
      <div class="journal-news">
        <div>
          ${news.map((n) => `<a href="#news" data-journal-img="${escapeHtml(n.img)}"><time>${escapeHtml(String(n.date || "").split(" ~ ")[0])}</time><strong>${escapeHtml(n.t)}</strong><span>${escapeHtml(n.a)}</span></a>`).join("")}
        </div>
        ${firstImg ? `<div class="journal-news-img"><img id="journal-news-img" src="${escapeHtml(firstImg)}" alt=""></div>` : ""}
      </div>
    </section>

    <section class="container journal-sec journal-three reveal-on-scroll">
      <div><h3><a href="#research">Research Chronicle Orbit</a></h3><p>${t("2014년 DFT에서 지금의 범용 MLIP까지, 연구 흐름을 3D 궤도로 살펴보세요.", "Trace our work from DFT in 2014 to today's universal MLIPs in a 3D orbit.")}</p></div>
      <div><h3><a href="#playground">Superliminal Meta Laboratory</a></h3><p>${t("연구실 디지털 트윈을 직접 걸어 다니며 체험존을 둘러보세요.", "Walk through a digital twin of the lab and try its research stations.")}</p></div>
      <div><h3><a href="#location">Open positions</a></h3><p>${escapeHtml(ko ? D.home.openPositionsKo : D.home.openPositionsEn)}</p></div>
    </section>

    <blockquote class="container journal-quote">${escapeHtml(ko ? curQuote.ko : curQuote.en)}<cite>${escapeHtml(curQuote.author)}</cite></blockquote>
  </div>
  `;
}

export function initHeroInteractiveShowcase() {
  const cap = document.getElementById("journal-cap");
  if (!cap) return;
  const ko = state.lang === "ko";
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const caps = [
    ["Monoclinic Li₂MnO₃ layered cathode (C2/m)", "Chem. Mater. 2024"],
    ["MLIP molecular dynamics of argyrodite electrolyte synthesis", "Chem. Eng. J. 2026"],
    ["Planar Co–N₄ single-atom catalyst on graphene", "Nanoscale 2026"]
  ];
  const pick = (i) => {
    state.heroSpecimen = i;
    $$("[data-journal-spec]").forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
    $$(".journal-stage img").forEach((x, k) => x.classList.toggle("on", k === i));
    cap.innerHTML = `<b>${escapeHtml(caps[i][0])}.</b> <em>${escapeHtml(caps[i][1])}</em>.<a class="hero-software-link" href="#software"><img src="assets/atmos_logo.webp?v=${ASSET_VER}" alt="" class="hero-sw-mini-icon" aria-hidden="true"><span>Rendered with ATMOS</span></a>`;
  };
  $$("[data-journal-spec]").forEach((b, i) => b.addEventListener("click", () => pick(i)));
  pick(state.heroSpecimen || 0);

  $$("[data-journal-area]").forEach((b, i) => {
    const on = () => {
      $$(".journal-area").forEach((x, k) => { x.classList.toggle("on", k === i); x.firstElementChild.setAttribute("aria-expanded", String(k === i)); });
      $$(".journal-area-fig img").forEach((x, k) => x.classList.toggle("on", k === i));
    };
    b.addEventListener("click", on);
  });

  const papers = document.getElementById("journal-papers");
  const showYear = (y) => {
    $$("[data-journal-year]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.journalYear === y)));
    const list = getLabData().publications.filter((p) => String(p.year) === y);
    papers.innerHTML = list.slice(0, 5).map((p) => {
      const url = p.link ? safeUrl(p.link) : "#";
      const title = escapeHtml(p.title);
      return `<article class="journal-paper"><h3>${url !== "#" ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${title}</a>` : title}</h3><p>${formatAuthorsHtml(p.authors)}</p><p class="journal-src"><em>${escapeHtml(p.journal)}</em> (${p.year})${p.status ? ` · ${escapeHtml(p.status)}` : ""}</p></article>`;
    }).join("") + (list.length > 5 ? `<p class="journal-more"><a href="#publications">${list.length - 5} more from ${y}</a></p>` : "");
  };
  $$("[data-journal-year]").forEach((b) => b.addEventListener("click", () => showYear(b.dataset.journalYear)));
  const ys = $$("[data-journal-year]");
  if (ys.length) showYear(ys[ys.length - 1].dataset.journalYear);

  const nimg = document.getElementById("journal-news-img");
  $$("[data-journal-img]").forEach((a) => ["pointerenter", "focus"].forEach((ev) => a.addEventListener(ev, () => {
    if (nimg && a.dataset.journalImg) nimg.src = a.dataset.journalImg;
  })));
}
