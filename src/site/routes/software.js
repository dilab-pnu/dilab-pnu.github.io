// Software route: ATMOS Studio and KANG-D3 open-source research tools showcase.

import { ASSET_VER, getLabData, state } from "../state.js";
import { escapeHtml, safeUrl } from "../util.js";
import { getPageDesc } from "../i18n.js";

export function renderSoftware() {
  const ko = state.lang === "ko";
  const activeTool = state.swTool === "kangd3" ? "kangd3" : "atmos";
  const swAtmos = (getLabData().software && getLabData().software.atmos) || {};
  const swKangd3 = (getLabData().software && getLabData().software.kangd3) || {};

  // --- ATMOS data (editable via #admin -> content/software.json) ---
  const atmosRepoUrl = swAtmos.repoUrl || "https://pypi.org/project/atmos-studio/";
  const releasesUrl = swAtmos.secondaryUrl || atmosRepoUrl;
  const pipCmd = swAtmos.pipCmd || "pip install atmos-studio";
  const citeSentence = swAtmos.citeSentence || "";
  const citeBibtex = swAtmos.citeBibtex || "";
  const tabData = (swAtmos.tabs && typeof swAtmos.tabs === "object" && Object.keys(swAtmos.tabs).length)
    ? swAtmos.tabs
    : {
        gui: {
          labelKo: "데스크탑 GUI",
          labelEn: "Desktop GUI",
          code: pipCmd,
          noteKo: "",
          noteEn: ""
        }
      };
  const activeSwTabKey = Object.prototype.hasOwnProperty.call(tabData, state.swTab)
    ? state.swTab
    : Object.keys(tabData)[0];
  const activeTab = tabData[activeSwTabKey];
  const features = Array.isArray(swAtmos.features) ? swAtmos.features : [];

  const gallery = [
    {
      src: `assets/atmos_chgdiff.webp?v=${ASSET_VER}`,
      title: "CO / Pt(111) Δρ Charge-Density Isosurface",
      subKo: "Gaussian .cube · 양/음 등치면 ±0.015 e/Å³ · Cycles 투명 그림자",
      subEn: "Volumetric .cube · Dual ±0.015 e/Å³ lobes · Transparent Shadow",
      dark: false
    },
    {
      src: `assets/atmos_forces.webp?v=${ASSET_VER}`,
      title: "CO / Pt(111) MLIP 3D Force Vectors",
      subKo: "3D 힘 벡터 화살표 (teal_burgundy) · 하이브리드 VdW + Ball & Stick",
      subEn: "Synchronized 3D force arrows · Hybrid VdW slab + Ball & Stick CO",
      dark: false
    },
    {
      src: `assets/atmos_look.webp?v=${ASSET_VER}`,
      title: "Headless atmos look (2×2 Physics Sheet)",
      subKo: "Blender 없이 Top/Side/Iso/Focus 2×2 시트 + PBC 물리 오류 진단",
      subEn: "Zero-Blender 2×2 Top/Side/Iso/Focus sheet + PBC diagnostics",
      dark: true
    },
    {
      src: `assets/atmos_gui.webp?v=${ASSET_VER}`,
      title: "Desktop App (Optional)",
      subKo: "구조를 직접 돌려 보고 에이전트의 편집 결과를 확인하는 화면",
      subEn: "For rotating structures and reviewing an agent's edits",
      dark: true
    }
  ];

  const specimenPacks = [
    {
      id: "01_li2mno3_c2m",
      badge: "01 · Chem. Mater. 2024",
      titleKo: "단사정계 Li₂MnO₃ (C2/m) 다면체 슬랩",
      titleEn: "Monoclinic Li₂MnO₃ (C2/m) Slab",
      img: `assets/home_q3.webp?v=${ASSET_VER}`,
      lightboxTitle: "01 — Monoclinic Li2MnO3 (C2/m) rendered by ATMOS",
      descKo: "Wyckoff 사이트별 Li(4h/2c/2b) 색상 분리, 베벨 처리된 유리 질감 MnO₆ 배위 다면체, 엣지 실린더·내부 결합선을 그대로 재현합니다.",
      descEn: "Reproduces Wyckoff Li(4h/2c/2b) site colors, beveled glossy MnO₆ polyhedra with edge cylinders, and PERSP f/3.2 depth-of-field.",
      cli: "atmos render 01_li2mno3_c2m.extxyz --style 01_li2mno3_c2m.style.json --view 01_li2mno3_c2m.view.json --no-cell -o li2mno3.png",
      zipUrl: "examples/atmos/01_li2mno3_c2m.zip",
      files: [
        { label: ".extxyz", href: "examples/atmos/01_li2mno3_c2m/01_li2mno3_c2m.extxyz" },
        { label: ".cif", href: "examples/atmos/01_li2mno3_c2m/01_li2mno3_unitcell.cif" },
        { label: "style.json", href: "examples/atmos/01_li2mno3_c2m/01_li2mno3_c2m.style.json" },
        { label: "view.json", href: "examples/atmos/01_li2mno3_c2m/01_li2mno3_c2m.view.json" }
      ]
    },
    {
      id: "02_lips_synthesis_md",
      badge: "02 · Chem. Eng. J. 2026",
      titleKo: "Li₂S + PₓSᵧ 반응성 용융 합성 MD",
      titleEn: "Li₂S + PₓSᵧ Synthesis MD",
      img: `assets/home_argyrodite.webp?v=${ASSET_VER}`,
      lightboxTitle: "02 — Li2S + PxSy Synthesis MD rendered by ATMOS",
      descKo: "결정질 Li₂S 나노결정과 용융 PₓSᵧ 클러스터의 사이트별 색상·크기 구분, 선택적 P–S 결합 컷오프, 원근 DoF 보케를 구현합니다.",
      descEn: "Site-differentiated crystalline Li₂S + melted PₓSᵧ oligomers, selective P–S bond cutoffs, and soft 3-point PERSP bokeh lighting.",
      cli: "atmos render 02_lips_synthesis_md.extxyz --style 02_lips_synthesis_md.style.json --view 02_lips_synthesis_md.view.json --no-cell -o lips_md.png",
      zipUrl: "examples/atmos/02_lips_synthesis_md.zip",
      files: [
        { label: ".extxyz", href: "examples/atmos/02_lips_synthesis_md/02_lips_synthesis_md.extxyz" },
        { label: "style.json", href: "examples/atmos/02_lips_synthesis_md/02_lips_synthesis_md.style.json" },
        { label: "view.json", href: "examples/atmos/02_lips_synthesis_md/02_lips_synthesis_md.view.json" }
      ]
    },
    {
      id: "03_con4_graphene_sac",
      badge: "03 · Nanoscale 2026",
      titleKo: "평면형 Co–N₄ / 그래핀 단일원자 촉매",
      titleEn: "Planar Co–N₄ / Graphene SAC",
      img: `assets/home_sac.webp?v=${ASSET_VER}`,
      lightboxTitle: "03 — Planar Co-N4 Single-Atom Catalyst rendered by ATMOS",
      descKo: "중심 Co 원자의 방사형 발광 헤일로·핀 스팟라이트, 구 표면 기준 이색 결합 분할(bicolor_split: surface), 쌍별 결합 두께를 포함합니다.",
      descEn: "Radial Co emitter halo + pin spotlight, surface-balanced bicolor bonds (bicolor_split: surface), and pair-specific C–H/Co–N bond radii.",
      cli: "atmos render 03_con4_graphene_sac.extxyz --style 03_con4_graphene_sac.style.json --view 03_con4_graphene_sac.view.json --no-cell -o con4_sac.png",
      zipUrl: "examples/atmos/03_con4_graphene_sac.zip",
      files: [
        { label: ".extxyz", href: "examples/atmos/03_con4_graphene_sac/03_con4_graphene_sac.extxyz" },
        { label: "style.json", href: "examples/atmos/03_con4_graphene_sac/03_con4_graphene_sac.style.json" },
        { label: "view.json", href: "examples/atmos/03_con4_graphene_sac/03_con4_graphene_sac.view.json" }
      ]
    }
  ];

  // --- KANG-D3 data (editable via #admin -> content/software.json) ---
  const kangd3RepoUrl = swKangd3.repoUrl || "https://github.com/dilab-pnu/KANG-D3";
  const kangd3ZenodoUrl = swKangd3.secondaryUrl || kangd3RepoUrl;
  const kangd3PipCmd = swKangd3.pipCmd || `pip install "git+${kangd3RepoUrl}.git"`;
  const kangd3CiteSentence = swKangd3.citeSentence || "";
  const kangd3CiteBibtex = swKangd3.citeBibtex || "";
  const kangd3TabData = (swKangd3.tabs && typeof swKangd3.tabs === "object" && Object.keys(swKangd3.tabs).length)
    ? swKangd3.tabs
    : {
        python: {
          labelKo: "Python & ASE (pip)",
          labelEn: "Python & ASE (pip)",
          code: kangd3PipCmd,
          noteKo: "",
          noteEn: ""
        }
      };
  const activeKangd3TabKey = Object.prototype.hasOwnProperty.call(kangd3TabData, state.kangd3Tab)
    ? state.kangd3Tab
    : Object.keys(kangd3TabData)[0];
  const activeKangd3Tab = kangd3TabData[activeKangd3TabKey];
  const kangd3Features = Array.isArray(swKangd3.features) ? swKangd3.features : [];

  const kangd3Benchmarks = [
    {
      src: `assets/kangd3_speed.webp?v=${ASSET_VER}`,
      title: "LAMMPS Two-Body Speed",
      subKo: "CrMnFeCoNi 합금 105만 원자에서 스텝당 432 ms (mixed, RTX 4090)",
      subEn: "432 ms/step at 1.05M atoms of CrMnFeCoNi alloy (mixed, RTX 4090)"
    },
    {
      src: `assets/kangd3_memory.webp?v=${ASSET_VER}`,
      title: "Peak GPU Memory",
      subKo: "CrMnFeCoNi 합금 105만 원자에서 697 MiB (mixed). LASP-D3는 517 MiB로 더 적지만 호출당 80초가 걸리고, KANG-D3는 0.49초입니다 (Python)",
      subEn: "697 MiB (mixed) at 1.05M atoms of CrMnFeCoNi alloy. LASP-D3 uses less (517 MiB) but takes 80 s per call, against 0.49 s for KANG-D3 (Python)"
    },
    {
      src: `assets/kangd3_mace.webp?v=${ASSET_VER}`,
      title: "MACE-MPA-0 Molecular Dynamics with D3",
      subKo: "CrMnFeCoNi 합금 13만 원자에서 2체 D3를 더하면 스텝 시간이 13.9% 늘고, 3체까지 더하면 MACE 단독의 11.1배입니다",
      subEn: "At 131k atoms of CrMnFeCoNi alloy, two-body D3 adds 13.9% to the step time; adding three-body brings it to 11.1x MACE alone"
    },
    {
      src: `assets/kangd3_atm.webp?v=${ASSET_VER}`,
      title: "Three-Body ATM Speed",
      subKo: "CrMnFeCoNi 합금 2천 원자에서 LASP-D3보다 107배 빠르고, 13만 원자도 호출당 6.9초에 계산합니다 (mixed, Python)",
      subEn: "107x faster than LASP-D3 at 2k atoms of CrMnFeCoNi alloy, and 6.9 s per call at 131k atoms (mixed, Python)"
    }
  ];

  const kangd3LogoMark = `<img src="assets/kangd3_logo.webp?v=${ASSET_VER}" alt="KANG-D3 Icon" class="sw-app-icon">`;

  const atmosBodyHtml = `
      <section class="sw-hero-card">
        <div>
          <div class="sw-title-row">
            <img src="assets/atmos_logo.webp?v=${ASSET_VER}" alt="ATMOS Icon" class="sw-app-icon">
            <div>
              <h2 class="sw-app-name">${escapeHtml(swAtmos.name || "ATMOS")} <span>· ${escapeHtml(swAtmos.subtitle || "Atomic Modeling Studio")}</span></h2>
              <div class="sw-badge-row">
                <span class="sw-badge">${escapeHtml(swAtmos.version || "v0.1.1")}</span>
                <span class="sw-badge">${escapeHtml(swAtmos.license || "MIT License")}</span>
                <span class="sw-badge muted">${escapeHtml(swAtmos.badge3 || "MCP · CLI · Desktop")}</span>
                ${swAtmos.badge4 ? `<span class="sw-badge muted">${escapeHtml(swAtmos.badge4)}</span>` : ""}
              </div>
            </div>
          </div>

          <p class="sw-hero-desc">${escapeHtml(
            ko
              ? swAtmos.heroDescKo ||
                  "AI 에이전트가 MCP로 조작하는 원자구조 시각화 도구입니다."
              : swAtmos.heroDescEn ||
                  "An atomic-structure visualization tool that AI agents operate through MCP."
          )}</p>

          <div class="sw-cmd-bar">
            <code>${escapeHtml(pipCmd)}</code>
            <button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(pipCmd)}">Copy</button>
          </div>

          <div class="sw-cta-row">
            <a href="${escapeHtml(safeUrl(atmosRepoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-primary">GitHub &nearr;</a>
            <a href="${escapeHtml(safeUrl(releasesUrl))}" target="_blank" rel="noopener noreferrer" class="btn-outline-secondary">${escapeHtml(swAtmos.secondaryLabel || "Releases")} &nearr;</a>
          </div>
        </div>

        <div class="sw-gui-frame" data-lightbox-img="assets/atmos_mcp_demo.webp?v=${ASSET_VER}" data-lightbox-title="ATMOS: Li2MnO3 before and after an MCP edit" role="button" tabindex="0">
          <img src="assets/atmos_mcp_demo.webp?v=${ASSET_VER}" alt="${ko ? "MCP 편집 전과 후의 Li₂MnO₃ 렌더링" : "Li₂MnO₃ rendered before and after an MCP edit"}">
          <div class="sw-gui-caption">
            <span>${ko ? "위: 기본 렌더링. 아래: MCP로 MnO₆ 팔면체와 Li 자리별 색을 적용한 결과." : "Top: default render. Bottom: after MCP calls added MnO₆ octahedra and Li site colors."}</span>
          </div>
        </div>
      </section>

      <div class="sw-req-strip">
        <div class="sw-req-cell">
          <div class="sw-req-lbl">Input Formats</div>
          <div class="sw-req-val">POSCAR · CIF · XYZ · LAMMPS · .cube</div>
        </div>
        <div class="sw-req-cell">
          <div class="sw-req-lbl">Platforms</div>
          <div class="sw-req-val">Windows · macOS</div>
        </div>
        <div class="sw-req-cell">
          <div class="sw-req-lbl">Interfaces</div>
          <div class="sw-req-val">MCP · CLI · Desktop App</div>
        </div>
        <div class="sw-req-cell">
          <div class="sw-req-lbl">Works With</div>
          <div class="sw-req-val">Claude Code · Codex · Cursor · Antigravity</div>
        </div>
      </div>

      <section class="sw-workflow-card">
        <h2 class="group-heading">Installation & Usage Workflows</h2>
        <div class="seg-track sw-tabs" role="tablist" aria-label="ATMOS workflows">
          ${Object.entries(tabData)
            .map(
              ([key, item]) => `
            <button type="button" role="tab" aria-selected="${activeSwTabKey === key}" class="seg-btn ${activeSwTabKey === key ? "active" : ""}" data-sw-tab="${escapeHtml(key)}">
              ${escapeHtml(ko ? item.labelKo : item.labelEn)}
            </button>`
            )
            .join("")}
        </div>
        <pre class="sw-code-block"><code>${escapeHtml(activeTab.code)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(activeTab.code)}">Copy</button></pre>
        <p style="margin:12px 0 0;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${escapeHtml(ko ? activeTab.noteKo : activeTab.noteEn)}</p>
      </section>

      <h2 class="group-heading">Core Capabilities</h2>
      <div class="sw-feature-grid">
        ${features
          .map(
            (f) => `
          <div class="sw-feature-card">
            <h3 class="sw-feature-title">${escapeHtml(ko ? f.titleKo : f.titleEn)}</h3>
            <p class="sw-feature-desc">${escapeHtml(ko ? f.descKo : f.descEn)}</p>
          </div>`
          )
          .join("")}
      </div>

      <section class="sw-packs-section" id="sw-specimen-packs">
        <div class="sw-packs-head">
          <div>
            <h2 class="group-heading">Reproducible Hero Specimen Packs</h2>
            <p class="sw-packs-sub">${
              ko
                ? "메인 페이지의 3가지 원자구조 그림은 모두 아래 배포 파일(.extxyz + .style.json + .view.json)을 ATMOS로 직접 렌더링한 결과물입니다. ZIP을 받아 .extxyz 파일을 GUI 창에 끌어다 놓거나 아래 1줄 CLI 명령으로 똑같이 재현할 수 있습니다."
                : "All three specimen figures on our homepage were rendered directly with ATMOS from these public bundles. Download any pack and drag its .extxyz file onto the Desktop GUI window (companion style/view JSON auto-loads) or run the 1-line CLI command."
            }</p>
          </div>
          <a href="examples/atmos/dilab_atmos_specimens_all.zip" download class="btn-primary sw-pack-all-btn">
            Download All 3 Packs (.zip) &darr;
          </a>
        </div>

        <div class="sw-pack-grid">
          ${specimenPacks
            .map(
              (p) => `
            <article class="sw-pack-card">
              <div class="sw-pack-thumb" data-lightbox-img="${escapeHtml(p.img)}" data-lightbox-title="${escapeHtml(p.lightboxTitle)}" role="button" tabindex="0">
                <img src="${escapeHtml(p.img)}" alt="${escapeHtml(ko ? p.titleKo : p.titleEn)}" loading="lazy">
                <span class="sw-pack-badge">${escapeHtml(p.badge)}</span>
              </div>
              <div class="sw-pack-body">
                <h3 class="sw-pack-title">${escapeHtml(ko ? p.titleKo : p.titleEn)}</h3>
                <p class="sw-pack-desc">${escapeHtml(ko ? p.descKo : p.descEn)}</p>
                <div class="sw-pack-cli">
                  <code>${escapeHtml(p.cli)}</code>
                  <button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(p.cli)}">Copy</button>
                </div>
                <div class="sw-pack-actions">
                  <a href="${escapeHtml(p.zipUrl)}" download class="sim-btn sw-pack-zip-btn">Download ZIP &darr;</a>
                  <div class="sw-pack-files">
                    ${p.files
                      .map(
                        (f) => `<a href="${escapeHtml(f.href)}" download class="sw-file-pill">${escapeHtml(f.label)}</a>`
                      )
                      .join("")}
                  </div>
                </div>
              </div>
            </article>`
            )
            .join("")}
        </div>
      </section>

      <h2 class="group-heading">Feature & Render Showcase</h2>
      <div class="sw-gallery-grid">
        ${gallery
          .map(
            (g) => `
          <div class="sw-gallery-card${g.dark ? " sw-gallery-card-dark" : ""}" data-lightbox-img="${escapeHtml(g.src)}" data-lightbox-title="${escapeHtml(g.title)}" role="button" tabindex="0">
            <img src="${escapeHtml(g.src)}" alt="${escapeHtml(g.title)}" loading="lazy">
            <div class="sw-gallery-cap">
              <div>${escapeHtml(g.title)}</div>
              <div class="sw-gallery-sub">${escapeHtml(ko ? g.subKo : g.subEn)}</div>
            </div>
          </div>`
          )
          .join("")}
      </div>

      <section class="sw-workflow-card">
        <h2 class="group-heading">Citation (How to Cite ATMOS)</h2>
        <p style="margin:0 0 12px;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${
          ko
            ? "연구·논문 그림 작성이나 구조 시각화에 ATMOS를 사용하신 경우, 아래와 같이 인용해 주시기 바랍니다:"
            : "If you use ATMOS in a scientific publication or figure preparation, please cite:"
        }<br><em style="color:var(--ink);">${escapeHtml(citeSentence)}</em></p>
        <pre class="sw-code-block"><code>${escapeHtml(citeBibtex)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(citeBibtex)}">Copy</button></pre>
      </section>
  `;

  const kangd3BodyHtml = `
      <section class="sw-hero-card">
        <div>
          <div class="sw-title-row">
            ${kangd3LogoMark}
            <div>
              <h2 class="sw-app-name">${escapeHtml(swKangd3.name || "KANG-D3")} <span>· ${escapeHtml(swKangd3.subtitle || "GPU DFT-D3 Engine")}</span></h2>
              <div class="sw-badge-row">
                <span class="sw-badge">${escapeHtml(swKangd3.version || "v0.1.2")}</span>
                <span class="sw-badge">${escapeHtml(swKangd3.license || "GPL-2.0")}</span>
                <span class="sw-badge muted">${escapeHtml(swKangd3.badge3 || "LAMMPS · Python / ASE · C")}</span>
                ${swKangd3.badge4 ? `<span class="sw-badge muted">${escapeHtml(swKangd3.badge4)}</span>` : ""}
              </div>
            </div>
          </div>

          <p class="sw-hero-desc">${escapeHtml(
            ko
              ? swKangd3.heroDescKo ||
                  "LAMMPS와 Python/ASE에서 쓰는 단일 GPU용 DFT-D3 분산 보정 엔진입니다. 이웃 리스트를 따로 저장하지 않고 공간 셀 순회로 계산해 105만 원자 규모에서도 GPU 메모리가 697 MiB(mixed) 이하에 머뭅니다. MACE·Symmetrix·SevenNet 같은 머신러닝 포텐셜(MLIP)에 pair_style hybrid/overlay로 바로 결합됩니다. 선택적 3체 ATM 분산과 자동 커널 튜닝도 기본으로 켜져 있습니다."
              : swKangd3.heroDescEn ||
                  "KANG-D3 computes real-space DFT-D3 dispersion on a single NVIDIA GPU for LAMMPS, Python/ASE, and C. Spatial cell traversal replaces pair-list storage, holding two-body memory at 397–697 MiB (mixed) and 397–879 MiB (fp64) past one million atoms. It couples directly to MACE, Symmetrix, and SevenNet via hybrid/overlay, with optional three-body ATM dispersion and live GPU autotuning enabled by default."
          )}</p>

          <div class="sw-cmd-bar">
            <code>${escapeHtml(kangd3PipCmd)}</code>
            <button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(kangd3PipCmd)}">Copy</button>
          </div>

          <div class="sw-cta-row">
            <a href="${escapeHtml(safeUrl(kangd3RepoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-primary">GitHub (dilab-pnu/KANG-D3) &nearr;</a>
            <a href="${escapeHtml(safeUrl(kangd3ZenodoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-outline-secondary">${escapeHtml(swKangd3.secondaryLabel || "Zenodo Archive (v0.1.2 DOI)")} &nearr;</a>
          </div>
        </div>

        <div class="sw-gui-frame sw-gui-frame-light" data-lightbox-img="assets/kangd3_cell_index.webp?v=${ASSET_VER}" data-lightbox-title="KANG-D3 · Cell Index vs. Pair List" role="button" tabindex="0">
          <img src="assets/kangd3_cell_index.webp?v=${ASSET_VER}" alt="A pair list stores every neighbor; the KANG-D3 cell index stores sorted atoms and cell starts">
          <div class="sw-gui-caption">
            <span>Cell Index vs. Pair List</span>
            <span>Click to enlarge</span>
          </div>
        </div>
      </section>

      <div class="sw-req-strip">
        <div class="sw-req-cell">
          <div class="sw-req-lbl">Interfaces</div>
          <div class="sw-req-val">LAMMPS · Python · ASE · C</div>
        </div>
        <div class="sw-req-cell">
          <div class="sw-req-lbl">Supported D3</div>
          <div class="sw-req-val">BJ · Zero · BJM · ZeroM + ATM</div>
        </div>
        <div class="sw-req-cell">
          <div class="sw-req-lbl">Scale &amp; Memory</div>
          <div class="sw-req-val">1.05M Atoms · &le; 697 MiB</div>
        </div>
        <div class="sw-req-cell">
          <div class="sw-req-lbl">MLIP Ready</div>
          <div class="sw-req-val">MACE · SevenNet · Symmetrix</div>
        </div>
      </div>

      <section class="sw-workflow-card">
        <h2 class="group-heading">Installation & Usage</h2>
        <div class="seg-track sw-tabs" role="tablist" aria-label="KANG-D3 workflows">
          ${Object.entries(kangd3TabData)
            .map(
              ([key, item]) => `
            <button type="button" role="tab" aria-selected="${activeKangd3TabKey === key}" class="seg-btn ${activeKangd3TabKey === key ? "active" : ""}" data-kangd3-tab="${escapeHtml(key)}">
              ${escapeHtml(ko ? item.labelKo : item.labelEn)}
            </button>`
            )
            .join("")}
        </div>
        <pre class="sw-code-block"><code>${escapeHtml(activeKangd3Tab.code)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(activeKangd3Tab.code)}">Copy</button></pre>
        <p style="margin:12px 0 0;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${escapeHtml(ko ? activeKangd3Tab.noteKo : activeKangd3Tab.noteEn)}</p>
      </section>

      <h2 class="group-heading">Key Features</h2>
      <div class="sw-feature-grid">
        ${kangd3Features
          .map(
            (f) => `
          <div class="sw-feature-card">
            <h3 class="sw-feature-title">${escapeHtml(ko ? f.titleKo : f.titleEn)}</h3>
            <p class="sw-feature-desc">${escapeHtml(ko ? f.descKo : f.descEn)}</p>
          </div>`
          )
          .join("")}
      </div>

      <h2 class="group-heading">Speed & Memory Benchmarks</h2>
      <div class="sw-bench-grid">
        ${kangd3Benchmarks
          .map(
            (b) => `
          <div class="sw-gallery-card sw-bench-card" data-lightbox-img="${escapeHtml(b.src)}" data-lightbox-title="${escapeHtml(b.title)}" role="button" tabindex="0">
            <img src="${escapeHtml(b.src)}" alt="${escapeHtml(b.title)}" loading="lazy">
            <div class="sw-gallery-cap">
              <div>${escapeHtml(b.title)}</div>
              <div class="sw-gallery-sub">${escapeHtml(ko ? b.subKo : b.subEn)}</div>
            </div>
          </div>`
          )
          .join("")}
      </div>

      <section class="sw-workflow-card">
        <h2 class="group-heading">Citation (How to Cite KANG-D3)</h2>
        <p style="margin:0 0 12px;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${
          ko
            ? "분자동역학이나 MLIP 시뮬레이션에 KANG-D3를 사용했다면 원 DFT-D3 논문(Grimme et al., J. Chem. Phys. 2010; J. Comput. Chem. 2011)과 함께 아래 소프트웨어 아카이브를 인용해 주세요."
            : "If KANG-D3 contributes to your simulations, please cite this release along with the original DFT-D3 papers (Grimme et al., J. Chem. Phys. 2010; J. Comput. Chem. 2011):"
        }<br><em style="color:var(--ink);">${escapeHtml(kangd3CiteSentence)}</em></p>
        <pre class="sw-code-block"><code>${escapeHtml(kangd3CiteBibtex)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(kangd3CiteBibtex)}">Copy</button></pre>
      </section>
  `;

  return `
    <div class="container journal journal-page">
      <div class="journal-pagehead">
        <h1>Software</h1>
        <p>${escapeHtml(
          getPageDesc(
            "software",
            ko,
            "Data Intelligence Lab에서 개발해 공개하는 원자구조 시각화 스튜디오 ATMOS와 GPU 기반 DFT-D3 분산 보정 엔진 KANG-D3입니다.",
            "Open-source computational materials tools from DI Lab @ PNU: ATMOS for atomistic visualization and KANG-D3 for GPU DFT-D3 dispersion."
          )
        )}</p>
      </div>

      <div class="sw-tool-switcher" role="tablist" aria-label="DI Lab Open-Source Software">
        <button type="button" role="tab" aria-selected="${activeTool === "atmos"}" class="sw-tool-card ${activeTool === "atmos" ? "active" : ""}" data-sw-tool="atmos">
          <div class="sw-tool-card-head">
            <div class="sw-tool-title">${escapeHtml(swAtmos.name || "ATMOS")} <span class="sw-tool-sub">${escapeHtml(swAtmos.subtitle || "Atomic Modeling Studio")}</span></div>
            <span class="sw-tool-ver">${escapeHtml(swAtmos.version || "v0.1.1")} · ${escapeHtml((swAtmos.license || "MIT").replace(/\s+License$/i, ""))}</span>
          </div>
          <p class="sw-tool-desc">${escapeHtml(
            ko
              ? swAtmos.switcherDescKo || "CIF · POSCAR · XYZ 파일을 끌어다 놓으면 논문용 3D 원자구조 그림을 바로 렌더링하는 시각화 스튜디오"
              : swAtmos.switcherDescEn || "Drag-and-drop 3D atomic & crystal visualization studio for publication-ready figures, with AI and CLI support."
          )}</p>
        </button>

        <button type="button" role="tab" aria-selected="${activeTool === "kangd3"}" class="sw-tool-card ${activeTool === "kangd3" ? "active" : ""}" data-sw-tool="kangd3">
          <div class="sw-tool-card-head">
            <div class="sw-tool-title">${escapeHtml(swKangd3.name || "KANG-D3")} <span class="sw-tool-sub">${escapeHtml(swKangd3.subtitle || "GPU DFT-D3 Engine")}</span></div>
            <span class="sw-tool-ver">${escapeHtml(swKangd3.version || "v0.1.2")} · ${escapeHtml(swKangd3.license || "GPL-2.0")}</span>
          </div>
          <p class="sw-tool-desc">${escapeHtml(
            ko
              ? swKangd3.switcherDescKo || "100만 원자 이상 분자동역학과 MLIP 시뮬레이션에 바로 붙는 저메모리 GPU DFT-D3 엔진 (LAMMPS · Python/ASE)"
              : swKangd3.switcherDescEn || "Neighbor-list-free GPU DFT-D3 dispersion engine for million-atom MD and MLIP simulations (LAMMPS, Python/ASE, C)."
          )}</p>
        </button>
      </div>

      ${activeTool === "kangd3" ? kangd3BodyHtml : atmosBodyHtml}
    </div>
  `;
}
