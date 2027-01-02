// Publications route: journal covers, live year/keyword filtering, search autocomplete, and author highlighting.

import { getLabData, state } from "../state.js";
import { escapeHtml, safeUrl, formatAuthorsHtml, getJournalImpactBadge } from "../util.js";
import { getPageDesc } from "../i18n.js";
import { renderCoverCarouselHtml } from "./home.js";

const TITLE_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "into", "over", "under",
  "using", "via", "based", "toward", "towards", "through", "between", "within",
  "without", "about", "study", "studies", "effect", "effects", "role", "high",
  "low", "new", "novel", "its", "our", "their", "are", "was", "were", "been",
  "have", "has", "can", "may", "not", "all", "two", "one", "non", "pre", "post",
  "sub", "ultra", "super", "multi", "highly", "enhanced", "improved", "efficient",
  "robust", "enables", "driven", "enabled", "augmented", "unveiling", "accelerating",
  "promoting", "suppressing", "turning", "local", "scale", "states", "like", "of",
  "in", "on", "to", "by", "at", "as", "an", "or", "be", "is", "de", "la"
]);

function stripParens(s) {
  return String(s || "").replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
}

function getYearFilteredPublications(year = state.pubYear) {
  const pubs = (getLabData() && Array.isArray(getLabData().publications)) ? getLabData().publications : [];
  return pubs.filter((p) =>
    year === "all" || (year === "earlier" ? p.year <= 2021 : String(p.year) === year)
  );
}

function getLabPeopleIndex() {
  const D = getLabData() || {};
  const list = [];
  if (D.pi && D.pi.nameEn) {
    list.push({
      nameEn: stripParens(D.pi.nameEn),
      nameKo: stripParens(D.pi.nameKo || ""),
      aliases: (D.pi.aliases || []).map(stripParens).filter(Boolean)
    });
  }
  const members = [
    ...(D.memberGroups || []).flatMap((g) => g.members || []),
    ...(D.alumni || [])
  ];
  for (const m of members) {
    const nameEn = stripParens(m.name || "");
    if (!nameEn) continue;
    list.push({
      nameEn,
      nameKo: stripParens(m.nameKo || ""),
      aliases: (m.aliases || []).map(stripParens).filter(Boolean)
    });
  }
  return list;
}

function matchesPubQuery(p, rawQuery, labPeople) {
  const q = String(rawQuery || "").trim().toLowerCase();
  if (!q) return true;
  const title = String(p.title || "").toLowerCase();
  const authors = String(p.authors || "").toLowerCase();
  const journal = String(p.journal || "").toLowerCase();
  if (title.includes(q) || authors.includes(q) || journal.includes(q)) return true;
  if (Array.isArray(labPeople)) {
    const isHangul = /[가-힣]/.test(q);
    for (const person of labPeople) {
      const enLower = person.nameEn.toLowerCase();
      const hitKo = isHangul && person.nameKo && person.nameKo.toLowerCase().includes(q);
      const hitEn = !isHangul && (enLower === q || person.aliases.some((al) => al.toLowerCase() === q));
      if (hitKo || hitEn) {
        const names = [person.nameEn, ...person.aliases];
        if (names.some((n) => n && authors.includes(n.toLowerCase()))) return true;
      }
    }
  }
  return false;
}

function prefersDisplayCasing(candidate, current) {
  if (!current) return true;
  const candUpper = (candidate.match(/[A-Z]/g) || []).length;
  const currUpper = (current.match(/[A-Z]/g) || []).length;
  // Prefer acronyms / chemical formulas (e.g. MLIP, DFT, Li2MnO3) over all-lowercase
  if (candUpper > currUpper && candUpper >= 2) return true;
  if (currUpper >= 2 && candUpper < currUpper) return false;
  // Otherwise prefer lowercase when it is a plain prose word appearing mid-sentence
  if (candidate === candidate.toLowerCase() && current !== current.toLowerCase() && currUpper === 1) return true;
  return false;
}

function wordStartsWith(text, q) {
  const lower = String(text || "").toLowerCase();
  if (lower.startsWith(q)) return true;
  return lower.split(/[\s\-–/,]+/).some((part) => part.startsWith(q));
}

export function getPubSearchSuggestions(rawQuery, limit = 8, year = state.pubYear) {
  const q = String(rawQuery || "").trim().toLowerCase();
  if (!q) return [];

  const pool = getYearFilteredPublications(year);
  if (!pool.length) return [];

  const labPeople = getLabPeopleIndex();
  const labAuthorKeys = new Set();
  const candidates = [];

  // 1) Lab authors (English + Korean names & aliases)
  for (const person of labPeople) {
    const key = person.nameEn.toLowerCase();
    if (labAuthorKeys.has(key)) continue;
    labAuthorKeys.add(key);
    for (const al of person.aliases) labAuthorKeys.add(al.toLowerCase());
    const matchTargets = [person.nameEn, person.nameKo, ...person.aliases].filter(Boolean);
    const isHit = matchTargets.some((t) => t.toLowerCase().includes(q));
    if (!isHit) continue;
    const count = pool.filter((p) => matchesPubQuery(p, person.nameEn, labPeople)).length;
    if (count <= 0) continue;
    const prefix = matchTargets.some((t) => wordStartsWith(t, q));
    candidates.push({
      type: "author",
      value: person.nameEn,
      display: person.nameEn,
      sub: person.nameKo || "",
      count,
      rank: prefix ? 0 : 3
    });
  }

  // 2) Co-authors from publications
  const coAuthorMap = new Map();
  for (const p of pool) {
    const parts = String(p.authors || "").split(/,\s*(?:and\s+)?|\s+and\s+/);
    for (const raw of parts) {
      const clean = raw.replace(/[*†‡]+/g, "").trim();
      const key = clean.toLowerCase();
      if (clean.length < 2 || labAuthorKeys.has(key) || !key.includes(q)) continue;
      if (!coAuthorMap.has(key)) coAuthorMap.set(key, clean);
    }
  }
  for (const [, name] of coAuthorMap) {
    const count = pool.filter((p) => matchesPubQuery(p, name, labPeople)).length;
    if (count <= 0) continue;
    candidates.push({
      type: "author",
      value: name,
      display: name,
      sub: "",
      count,
      rank: wordStartsWith(name, q) ? 2 : 3
    });
  }

  // 3) Title keywords (scientific terms, acronyms, formulas)
  const wordDisplay = new Map();
  for (const p of pool) {
    const tokens = String(p.title || "").match(/[A-Za-z0-9][A-Za-z0-9+/–-]*[A-Za-z0-9]|[A-Za-z]{2,}/g) || [];
    for (const rawTok of tokens) {
      const tok = rawTok.replace(/–/g, "-").replace(/^[-+]+|[-+]+$/g, "");
      const key = tok.toLowerCase();
      if (tok.length < 2 || /^\d+$/.test(tok) || TITLE_STOPWORDS.has(key)) continue;
      if (!key.includes(q)) continue;
      if (prefersDisplayCasing(tok, wordDisplay.get(key))) {
        wordDisplay.set(key, tok);
      }
    }
  }
  for (const [key, display] of wordDisplay) {
    const count = pool.filter((p) => matchesPubQuery(p, display, labPeople)).length;
    if (count <= 0) continue;
    candidates.push({
      type: "title",
      value: display,
      display,
      sub: "",
      count,
      rank: wordStartsWith(key, q) ? 1 : 3
    });
  }

  // 4) Journal base names
  const journalMap = new Map();
  for (const p of pool) {
    const base = String(p.journal || "").split(",")[0].trim();
    const key = base.toLowerCase();
    if (!base || !key.includes(q)) continue;
    if (!journalMap.has(key)) journalMap.set(key, base);
  }
  for (const [, journalName] of journalMap) {
    const count = pool.filter((p) => matchesPubQuery(p, journalName, labPeople)).length;
    if (count <= 0) continue;
    candidates.push({
      type: "journal",
      value: journalName,
      display: journalName,
      sub: "",
      count,
      rank: wordStartsWith(journalName, q) ? 1 : 3
    });
  }

  candidates.sort((a, b) =>
    a.rank - b.rank ||
    b.count - a.count ||
    a.value.length - b.value.length ||
    a.value.localeCompare(b.value)
  );

  const seen = new Set();
  const out = [];
  for (const item of candidates) {
    const key = item.value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      type: item.type,
      value: item.value,
      display: item.display,
      sub: item.sub,
      count: item.count
    });
    if (out.length >= limit) break;
  }
  return out;
}

function highlightMatchHtml(rawText, rawQuery) {
  const text = String(rawText || "");
  const q = String(rawQuery || "").trim();
  if (!q) return escapeHtml(text);
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return escapeHtml(text);
  return (
    escapeHtml(text.slice(0, idx)) +
    `<mark>${escapeHtml(text.slice(idx, idx + q.length))}</mark>` +
    escapeHtml(text.slice(idx + q.length))
  );
}

export function renderPubSuggestionsHtml(suggestions, rawQuery, activeIdx = -1, ko = state.lang === "ko") {
  const typeLabel = {
    author: ko ? "저자" : "Author",
    title: ko ? "키워드" : "Keyword",
    journal: ko ? "저널" : "Journal"
  };
  return (suggestions || [])
    .map((item, idx) => {
      const isActive = idx === activeIdx;
      const subHtml = item.sub
        ? `<span class="pub-suggest-sub">${highlightMatchHtml(item.sub, rawQuery)}</span>`
        : "";
      return `
        <li
          role="option"
          tabindex="-1"
          id="pub-opt-${idx}"
          class="pub-suggest-item${isActive ? " active" : ""}"
          aria-selected="${isActive}"
          data-suggest-idx="${idx}"
          data-suggest-val="${escapeHtml(item.value)}"
        >
          <span class="pub-suggest-main">${highlightMatchHtml(item.display, rawQuery)}${subHtml}</span>
          <span class="pub-suggest-meta">${escapeHtml(typeLabel[item.type] || item.type)} · ${item.count}</span>
        </li>
      `;
    })
    .join("");
}

export function buildPubResultsHtml() {
  const labPeople = getLabPeopleIndex();
  const filtered = getYearFilteredPublications(state.pubYear).filter((p) =>
    matchesPubQuery(p, state.pubQuery, labPeople)
  );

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
      <h2 class="pub-year-heading">${escapeHtml(gk)}</h2>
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
    <div class="container journal journal-page">
      <div class="journal-pagehead">
        <h1>Publications</h1>
        <p>${escapeHtml(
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
          <div class="pub-metric-lbl">Journal Articles</div>
        </div>
        <div class="pub-metric-cell">
          <div class="pub-metric-val" data-metric="citations">${state.scholarMetrics.citations.toLocaleString()}+</div>
          <div class="pub-metric-lbl">Citations</div>
        </div>
        <div class="pub-metric-cell">
          <div class="pub-metric-val" data-metric="hindex">${state.scholarMetrics.hIndex}</div>
          <div class="pub-metric-lbl">h-index</div>
        </div>
        <div class="pub-metric-cell">
          <div class="pub-metric-val">${getLabData().covers.length}</div>
          <div class="pub-metric-lbl">Journal Covers</div>
        </div>
      </div>

      <h2 class="group-heading">Selected Journal Covers</h2>
      ${renderCoverCarouselHtml(false)}

      <div class="filter-bar">
        <div class="seg-track">
          ${years
            .map(
              (y) => `
            <button type="button" class="seg-btn ${state.pubYear === y ? "active" : ""}" data-pub-year="${y}">
              ${y === "all" ? "All" : y === "earlier" ? "2021 &amp; Earlier" : y}
            </button>
          `
            )
            .join("")}
        </div>
        <div class="pub-search-wrap">
          <input
            type="search"
            id="pub-search"
            class="search-input"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="false"
            aria-controls="pub-suggest-list"
            autocomplete="off"
            spellcheck="false"
            placeholder="${ko ? "논문 제목, 저자, 저널명 검색..." : "Search title, author, journal..."}"
            value="${escapeHtml(state.pubQuery)}"
          >
          <ul id="pub-suggest-list" class="pub-suggest-list" role="listbox" aria-label="${ko ? "검색 자동완성 제안" : "Search suggestions"}" hidden></ul>
        </div>
      </div>

      <div id="pub-results">${buildPubResultsHtml()}</div>
    </div>
  `;
}

export function initPubSearchAutocomplete(pubSearch = document.getElementById("pub-search"), suggestList = document.getElementById("pub-suggest-list")) {
  if (!pubSearch) return;
  let suggestions = [];
  let activeIdx = -1;
  let skipFocusOpen = false;
  let interactingWithList = false;
  let blurTimer = null;

  const clearBlurTimer = () => {
    if (blurTimer !== null) {
      clearTimeout(blurTimer);
      blurTimer = null;
    }
  };

  const closeSuggest = () => {
    clearBlurTimer();
    suggestions = [];
    activeIdx = -1;
    interactingWithList = false;
    if (suggestList) {
      suggestList.hidden = true;
      suggestList.innerHTML = "";
    }
    pubSearch.setAttribute("aria-expanded", "false");
    pubSearch.removeAttribute("aria-activedescendant");
  };

  const syncActiveOption = () => {
    if (!suggestList) return;
    const items = suggestList.querySelectorAll(".pub-suggest-item");
    items.forEach((el, idx) => {
      const on = idx === activeIdx;
      el.classList.toggle("active", on);
      el.setAttribute("aria-selected", String(on));
      if (on && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ block: "nearest" });
      }
    });
    if (activeIdx >= 0) {
      pubSearch.setAttribute("aria-activedescendant", `pub-opt-${activeIdx}`);
    } else {
      pubSearch.removeAttribute("aria-activedescendant");
    }
  };

  const updateSuggest = () => {
    if (!suggestList) return;
    const raw = pubSearch.value;
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed) {
      closeSuggest();
      return;
    }
    const next = getPubSearchSuggestions(raw, 8, state.pubYear);
    if (!next.length || (next.length === 1 && next[0].value.toLowerCase() === trimmed)) {
      closeSuggest();
      return;
    }
    suggestions = next;
    activeIdx = -1;
    suggestList.innerHTML = renderPubSuggestionsHtml(suggestions, raw, activeIdx, state.lang === "ko");
    suggestList.hidden = false;
    pubSearch.setAttribute("aria-expanded", "true");
    pubSearch.removeAttribute("aria-activedescendant");
  };

  const applySuggestion = (val) => {
    pubSearch.value = val;
    state.pubQuery = val;
    const resultsEl = document.getElementById("pub-results");
    if (resultsEl) resultsEl.innerHTML = buildPubResultsHtml();
    closeSuggest();
    skipFocusOpen = true;
    try {
      pubSearch.focus();
    } finally {
      skipFocusOpen = false;
    }
  };

  pubSearch.addEventListener("input", (e) => {
    state.pubQuery = e.target.value;
    const resultsEl = document.getElementById("pub-results");
    if (resultsEl) resultsEl.innerHTML = buildPubResultsHtml();
    updateSuggest();
  });

  pubSearch.addEventListener("focus", () => {
    clearBlurTimer();
    if (skipFocusOpen) return;
    if (pubSearch.value.trim()) updateSuggest();
  });

  pubSearch.addEventListener("blur", (e) => {
    if (e && e.relatedTarget && suggestList && suggestList.contains(e.relatedTarget)) return;
    if (interactingWithList) {
      clearBlurTimer();
      blurTimer = setTimeout(() => {
        blurTimer = null;
        interactingWithList = false;
        if (document.activeElement !== pubSearch) closeSuggest();
      }, 180);
      return;
    }
    closeSuggest();
  });

  pubSearch.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown") {
      if (!suggestions.length) {
        if (pubSearch.value.trim()) updateSuggest();
        if (!suggestions.length) return;
      }
      e.preventDefault();
      activeIdx = (activeIdx + 1) % suggestions.length;
      syncActiveOption();
    } else if (e.key === "ArrowUp") {
      if (!suggestions.length) return;
      e.preventDefault();
      activeIdx = activeIdx <= 0 ? suggestions.length - 1 : activeIdx - 1;
      syncActiveOption();
    } else if (e.key === "Enter") {
      if (suggestions.length && activeIdx >= 0 && suggestions[activeIdx]) {
        e.preventDefault();
        applySuggestion(suggestions[activeIdx].value);
      } else {
        closeSuggest();
      }
    } else if (e.key === "Escape") {
      if (suggestions.length) {
        e.preventDefault();
        closeSuggest();
      }
    }
  });

  if (suggestList) {
    suggestList.addEventListener("pointerdown", () => {
      interactingWithList = true;
    });
    suggestList.addEventListener("mousedown", (e) => {
      interactingWithList = true;
      e.preventDefault();
    });
    suggestList.addEventListener("click", (e) => {
      interactingWithList = false;
      const opt = e.target && e.target.closest ? e.target.closest("[data-suggest-val]") : null;
      if (!opt) return;
      applySuggestion(opt.getAttribute("data-suggest-val") || "");
    });
  }
}
