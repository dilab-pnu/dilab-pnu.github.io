// Research route: 3D orbit of papers led by lab members, and the lab's research areas.

import { ASSET_VER, getLabData, runtime, state } from "../state.js";
import { escapeHtml, formatAuthorsHtml, loadScriptOnce, resolveAsset, safeUrl } from "../util.js";
import { getPageDesc } from "../i18n.js";

const ORBIT_CORE_ID = "core";
const nameKey = (s) =>
  String(s || "")
    .replace(/\(.*?\)/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

// First authors of a paper: the first listed name, plus everyone marked † when that name is marked too.
function firstAuthors(paper) {
  const names = String(paper.authors || "")
    .split(/,\s*(?:and\s+)?|\s+and\s+/)
    .filter((n) => n.trim());
  return names
    .filter((n, i) => i === 0 || (names[0].includes("†") && n.includes("†")))
    .map(nameKey)
    .filter(Boolean);
}

// Papers with a (co-)first author in content/people.json. The PI's own papers form the core;
// members' and alumni papers sit on three rings: the two latest years, and everything before them.
export function getOrbitModel() {
  const D = getLabData();
  const people = new Map();
  [...(D.memberGroups || []).flatMap((g) => g.members), ...(D.alumni || [])].forEach((m) =>
    [m.name, ...(m.aliases || [])].forEach((n) => people.set(nameKey(n), m))
  );
  const piKey = nameKey(D.pi.nameEn);
  const led = [];
  const core = [];
  D.publications.forEach((p) => {
    const first = firstAuthors(p);
    const members = first.filter((k) => people.has(k)).map((k) => people.get(k));
    if (members.length) led.push({ paper: p, members });
    else if (first.includes(piKey)) core.push(p);
  });
  const newest = led.reduce((y, n) => Math.max(y, Number(n.paper.year) || 0), 0);
  const nodes = led.map((n) => ({
    ...n,
    id: String(n.paper.num),
    shell: Math.max(1, 3 - (newest - Number(n.paper.year)))
  }));
  const older = nodes.filter((n) => n.shell === 1).map((n) => Number(n.paper.year));
  const innerLabel = older.some((y) => y < newest - 2) ? `${Math.min(...older)}–${newest - 2}` : String(newest - 2);
  const shells = [
    { shell: 1, label: innerLabel },
    { shell: 2, label: String(newest - 1) },
    { shell: 3, label: String(newest) }
  ].filter((s) => nodes.some((n) => n.shell === s.shell));
  return { core, nodes, shells };
}

const orbitName = (n) =>
  n.members.map((m) => ((state.lang === "ko" && m.nameKo) || m.name).replace(/\s*\(.*?\)/g, "")).join(", ");
const orbitPiName = () => (state.lang === "ko" ? `${getLabData().pi.nameKo} 교수` : `Prof. ${getLabData().pi.nameEn}`);
const orbitJournal = (p) => String(p.journal || "").split(",")[0];

function orbitPaperHtml(p, tag) {
  const url = p.link ? safeUrl(p.link) : "#";
  return `
    <${tag}>${escapeHtml(p.title)}</${tag}>
    <p class="orbit-authors">${formatAuthorsHtml(p.authors)}</p>
    <p class="orbit-journal"><em>${escapeHtml(p.journal)}</em> (${escapeHtml(p.year)})${p.status ? ` · ${escapeHtml(p.status)}` : ""}${
      url !== "#" ? ` · <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">DOI &nearr;</a>` : ""
    }</p>`;
}

function renderOrbitDetail(model) {
  const node = model.nodes.find((n) => n.id === state.orbSelected);
  if (node) return `<p class="orbit-era">${escapeHtml(node.paper.year)}</p>${orbitPaperHtml(node.paper, "h3")}`;
  const years = model.core.map((p) => Number(p.year));
  return `<p class="orbit-era">${years.length ? `${Math.min(...years)}–${Math.max(...years)}` : ""}</p>
    <h3>${escapeHtml(orbitPiName())}</h3>
    <ul class="orbit-core-list">${model.core.map((p) => `<li>${orbitPaperHtml(p, "h4")}</li>`).join("")}</ul>`;
}

function normalizeOrbitState(model) {
  if (state.orbSelected !== ORBIT_CORE_ID && !model.nodes.some((n) => n.id === state.orbSelected)) {
    state.orbSelected = model.nodes.length ? model.nodes[0].id : ORBIT_CORE_ID;
  }
  if (!["all", "0"].includes(state.orbFilterShell) && !model.shells.some((s) => String(s.shell) === state.orbFilterShell)) {
    state.orbFilterShell = "all";
  }
}

function renderOrbitSection() {
  const ko = state.lang === "ko";
  const model = getOrbitModel();
  normalizeOrbitState(model);
  const tabs = [{ id: "all", label: "All" }, { id: "0", label: "PI" }, ...model.shells.map((s) => ({ id: String(s.shell), label: s.label }))];
  const item = (id, shell, title, sub) => `
    <button type="button" data-orb-node="${escapeHtml(id)}" aria-pressed="${state.orbSelected === id}">
      <i class="orbit-dot s${shell}" aria-hidden="true"></i><span>${escapeHtml(title)}<small>${escapeHtml(sub)}</small></span>
    </button>`;
  return `
    <section class="container journal journal-page orbit-section" id="orbital-chronicle">
      <div class="orbit-head">
        <h2 class="group-heading">Research Chronicle Orbit</h2>
        <p>${
          ko
            ? "연구실 구성원이 제1저자 또는 공동 제1저자인 논문입니다. 고리는 발표 연도를, 가운데 구는 강준희 교수의 제1저자·공동 제1저자 논문을 나타냅니다."
            : "Papers with a lab member as first or co-first author. Each ring is a publication year, and the center holds Prof. Joonhee Kang's own first- and co-first-author papers."
        }</p>
      </div>
      <div class="seg-track" role="group" aria-label="${ko ? "연도 선택" : "Filter by year"}">
        ${tabs.map((t) => `<button type="button" class="seg-btn ${state.orbFilterShell === t.id ? "active" : ""}" aria-pressed="${state.orbFilterShell === t.id}" data-orb-shell="${t.id}">${escapeHtml(t.label)}</button>`).join("")}
      </div>
      <div class="orbit-grid">
        <div>
          <div class="orbit-stage" id="orbit-stage"><button type="button" class="orbit-pause" id="orb-pause-btn"></button></div>
          <p class="orbit-hint">${ko ? "좌우로 끌어 돌리고, 구슬을 눌러 논문을 볼 수 있습니다." : "Drag sideways to turn the model. Select a bead to see the paper."}</p>
        </div>
        <div class="orbit-detail" id="orbit-detail" aria-live="polite">${renderOrbitDetail(model)}</div>
      </div>
      <div class="orbit-list" role="group" aria-label="${ko ? "논문 목록" : "Papers"}">
        ${item(ORBIT_CORE_ID, 0, orbitPiName(), ko ? `논문 ${model.core.length}편` : `${model.core.length} papers`)}
        ${model.nodes.map((n) => item(n.id, n.shell, orbitName(n), `${orbitJournal(n.paper)}, ${n.paper.year}`)).join("")}
      </div>
    </section>
  `;
}

export async function initResearchOrbit() {
  if (runtime.orbCleanupFn) {
    runtime.orbCleanupFn();
    runtime.orbCleanupFn = null;
  }
  const stage = document.getElementById("orbit-stage");
  const detail = document.getElementById("orbit-detail");
  const pauseBtn = document.getElementById("orb-pause-btn");
  if (!stage || !detail || !pauseBtn) return;
  const ko = state.lang === "ko";
  const model = getOrbitModel();
  let engine = null;
  const shellOf = (id) => (id === ORBIT_CORE_ID ? "0" : String(model.nodes.find((n) => n.id === id).shell));

  const sync = () => {
    detail.innerHTML = renderOrbitDetail(model);
    document.querySelectorAll("[data-orb-node]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.orbNode === state.orbSelected)));
    document.querySelectorAll("[data-orb-shell]").forEach((b) => {
      const on = b.dataset.orbShell === state.orbFilterShell;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
  };
  const select = (id, turn) => {
    state.orbSelected = id;
    if (state.orbFilterShell !== "all" && state.orbFilterShell !== shellOf(id)) state.orbFilterShell = "all";
    sync();
    if (engine) engine[turn ? "face" : "wake"](id);
  };
  document.querySelectorAll("[data-orb-node]").forEach((b) => b.addEventListener("click", () => select(b.dataset.orbNode, true)));
  document.querySelectorAll("[data-orb-shell]").forEach((b) =>
    b.addEventListener("click", () => {
      const shell = b.dataset.orbShell;
      state.orbFilterShell = shell;
      if (shell === "all" || shellOf(state.orbSelected) === shell) {
        sync();
        if (engine) engine.wake();
        return;
      }
      select(shell === "0" ? ORBIT_CORE_ID : model.nodes.find((n) => String(n.shell) === shell).id, true);
    })
  );

  const syncPause = () => {
    const label = state.orbPaused ? (ko ? "회전 재생" : "Resume rotation") : ko ? "회전 멈춤" : "Pause rotation";
    pauseBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${state.orbPaused ? "M7 4.5v15l12-7.5z" : "M6 5h4v14H6zM14 5h4v14h-4z"}"/></svg>`;
    pauseBtn.setAttribute("aria-label", label);
    pauseBtn.title = label;
  };
  if (state.orbPaused === null) state.orbPaused = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  syncPause();
  pauseBtn.addEventListener("click", () => {
    state.orbPaused = !state.orbPaused;
    syncPause();
    if (engine) engine.wake();
  });

  const tokenAtStart = runtime.asyncMountToken;
  try {
    if (typeof window.THREE === "undefined") await loadScriptOnce(`js/three.min.js?v=${ASSET_VER}`);
    if (typeof window.initDILabOrbit3D !== "function") await loadScriptOnce(`js/orbit3d.js?v=${ASSET_VER}`);
    if (tokenAtStart !== runtime.asyncMountToken || !stage.isConnected) return;
    engine = window.initDILabOrbit3D({
      stage,
      getState: () => state,
      nodes: [{ id: ORBIT_CORE_ID, shell: 0, label: orbitPiName() }, ...model.nodes.map((n) => ({ id: n.id, shell: n.shell, label: orbitName(n) }))],
      onSelect: (id) => select(id, false)
    });
    runtime.orbCleanupFn = engine.dispose;
  } catch (err) {
    // No WebGL: the paper list and details below still work, so only the empty stage is hidden.
    console.error("Failed to start the 3D orbit:", err);
    stage.parentElement.hidden = true;
  }
}

export function renderResearch() {
  const ko = state.lang === "ko";
  return `
    <div class="container journal journal-page journal-page-top">
      <div class="journal-pagehead">
        <h1>Research Areas</h1>
        <p>${escapeHtml(
          getPageDesc(
            "research",
            ko,
            "문헌 데이터 구조화, 로봇 자동화·디지털 트윈 기반 가상 자율실험실, 범용 머신러닝 포텐셜(MLIP) 다중스케일 시뮬레이션, 제1원리 DFT 메커니즘 규명을 통합 수행합니다.",
            "Integrating LLM-enabled data structuring, virtual self-driving laboratory automation, machine learning interatomic potentials, and first-principles DFT analysis."
          )
        )}</p>
      </div>
    </div>

    ${renderOrbitSection()}

    <div class="container journal journal-page">
      <div class="research-list">
        ${getLabData().researchAreas
          .map((r) => {
            const rTitle = r.title;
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
                      ? `<div class="research-fig" data-lightbox-img="${escapeHtml(posterSrc)}" data-lightbox-video="${escapeHtml(videoSrc)}" data-lightbox-title="Research Area ${escapeHtml(r.num)} · ${escapeHtml(rTitle)}" role="button" tabindex="0"><video src="${escapeHtml(videoSrc)}" poster="${escapeHtml(posterSrc)}" autoplay loop muted playsinline preload="auto" aria-label="${escapeHtml(rTitle)}"></video></div>`
                      : `<div class="research-fig" data-lightbox-img="${escapeHtml(posterSrc)}" data-lightbox-title="Research Area ${escapeHtml(r.num)} · ${escapeHtml(rTitle)}" role="button" tabindex="0"><img src="${escapeHtml(posterSrc)}" alt="${escapeHtml(rTitle)}" referrerpolicy="no-referrer" loading="lazy" decoding="async"></div>`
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
                    <div class="subfig-card" data-lightbox-img="${escapeHtml(resolveAsset(sf.image))}" data-lightbox-title="${escapeHtml(sfCap)}" role="button" tabindex="0">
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
