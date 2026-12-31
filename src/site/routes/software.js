// Software route: ATMOS Studio and KANG-D3 open-source research tools showcase.

import { ASSET_VER, getLabData, state } from "../state.js";
import { escapeHtml, safeUrl } from "../util.js";
import { getPageDesc } from "../i18n.js";

export function renderSoftware() {
  const ko = state.lang === "ko";
  const activeTool = state.swTool === "kangd3" ? "kangd3" : "atmos";
  const swAtmos = (getLabData().software && getLabData().software.atmos) || {};
  const swKd = (getLabData().software && getLabData().software.kangd3) || {};

  // --- ATMOS data (editable via #admin -> content/software.json) ---
  const orgRepoUrl = swAtmos.repoUrl || "https://github.com/dilab-pnu/atmos";
  const authorRepoUrl = swAtmos.secondaryUrl || orgRepoUrl;
  const pipCmd = swAtmos.pipCmd || `pip install git+${orgRepoUrl}.git`;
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
      subKo: "Gaussian .cube · 양/음 등치면 ±0.015 e/Bohr³ · Cycles 투명 그림자",
      subEn: "Volumetric .cube · Dual ±0.015 e/Bohr³ lobes · Transparent Shadow",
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
      src: `assets/atmos_agent_gui.webp?v=${ASSET_VER}`,
      title: "AI-Led Studio Agent (FINDINGS + Guide Me)",
      subKo: "CoN₄ 활성점 자동 감지 · Guide Me 제안 카드 · 참고 그림 스타일 복제",
      subEn: "Auto-detected CoN₄ active site · Guide Me cards · Ref style cloning",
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
      coverTitle: "01 — Monoclinic Li2MnO3 (C2/m) rendered by ATMOS",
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
      coverTitle: "02 — Li2S + PxSy Synthesis MD rendered by ATMOS",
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
      coverTitle: "03 — Planar Co-N4 Single-Atom Catalyst rendered by ATMOS",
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
  const kdRepoUrl = swKd.repoUrl || "https://github.com/dilab-pnu/KANG-D3";
  const kdZenodoUrl = swKd.secondaryUrl || kdRepoUrl;
  const kdPipCmd = swKd.pipCmd || `pip install "git+${kdRepoUrl}.git"`;
  const kdCiteSentence = swKd.citeSentence || "";
  const kdCiteBibtex = swKd.citeBibtex || "";
  const kdTabData = (swKd.tabs && typeof swKd.tabs === "object" && Object.keys(swKd.tabs).length)
    ? swKd.tabs
    : {
        python: {
          labelKo: "Python & ASE (pip)",
          labelEn: "Python & ASE (pip)",
          code: kdPipCmd,
          noteKo: "",
          noteEn: ""
        }
      };
  const activeKdTabKey = Object.prototype.hasOwnProperty.call(kdTabData, state.kdTab)
    ? state.kdTab
    : Object.keys(kdTabData)[0];
  const activeKdTab = kdTabData[activeKdTabKey];
  const kdFeatures = Array.isArray(swKd.features) ? swKd.features : [];

  const kdBenchmarks = [
    {
      src: `assets/kangd3_lammps.webp?v=${ASSET_VER}`,
      title: "LAMMPS Two-Body Speed (up to 1.05M Atoms)",
      subKo: "RTX 4090 기준 105만 원자 204–432 ms/스텝 (Al-알케인·물·CrMnFeCoNi HEA, mixed)",
      subEn: "204–432 ms/step at 1,048,576 atoms on RTX 4090 across Al-alkane, water, and HEA (mixed)"
    },
    {
      src: `assets/kangd3_memory.webp?v=${ASSET_VER}`,
      title: "GPU Memory & Maximum System Reach",
      subKo: "105만 원자에서 397–697 MiB(mixed) / 397–879 MiB(fp64) 유지, 타 GPU 코드 OOM 구간 돌파",
      subEn: "397–697 MiB (mixed) and 397–879 MiB (fp64) at 1.05M atoms, past the OOM limits of pair-list codes"
    },
    {
      src: `assets/kangd3_atm.webp?v=${ASSET_VER}`,
      title: "Three-Body ATM Dispersion Scaling",
      subKo: "11만~13만 원자 3체 ATM 2.10–5.26초/스텝(LAMMPS), 437–607 MiB VRAM (LASP-D3 대비 107–253배)",
      subEn: "2.10–5.26 s/step (LAMMPS) at 112k–131k atoms in 437–607 MiB VRAM (107–253x faster than LASP-D3 ATM)"
    },
    {
      src: `assets/kangd3_mace.webp?v=${ASSET_VER}`,
      title: "Coupled MACE-MPA-0 MD Overhead",
      subKo: "11만~13만 원자 MACE-MPA-0 MD 결합 시 2B +11.9–13.9% 시간, 추가 VRAM 0–70 MiB",
      subEn: "+11.9–13.9% step time and 0–70 MiB extra VRAM on 112k–131k atom MACE-MPA-0 NVE MD"
    }
  ];

  const kdLogoMark = `<img src="assets/kangd3_logo.webp?v=${ASSET_VER}" alt="KANG-D3 Icon" class="sw-app-icon">`;

  const atmosBodyHtml = `
      <section class="sw-hero-card">
        <div>
          <div class="sw-title-row">
            <img src="assets/atmos_logo.webp?v=${ASSET_VER}" alt="ATMOS Icon" class="sw-app-icon">
            <div>
              <h2 class="sw-app-name">${escapeHtml(swAtmos.name || "ATMOS")} <span style="font-weight:500;font-size:0.62em;color:#94a3b8;">· ${escapeHtml(swAtmos.subtitle || "Atomic Modeling Studio")}</span></h2>
              <div class="sw-badge-row">
                <span class="sw-badge">${escapeHtml(swAtmos.version || "v1.0.0")}</span>
                <span class="sw-badge">${escapeHtml(swAtmos.license || "MIT License")}</span>
                <span class="sw-badge muted">${escapeHtml(swAtmos.badge3 || "GUI · CLI · MCP · Blender")}</span>
                <span class="sw-badge muted">${escapeHtml(swAtmos.badge4 || "AI-Led Studio Agent")}</span>
              </div>
            </div>
          </div>

          <p class="sw-hero-desc">${escapeHtml(
            ko
              ? swAtmos.heroDescKo ||
                  "VASP(POSCAR), CIF, XYZ, LAMMPS 파일을 끌어다 놓으면 3D 화면에서 바로 돌려보고, 재질·다면체·조명·심도(Bokeh)를 조절해 투명 배경 논문용 고해상도 PNG로 저장하는 원자구조 시각화 스튜디오입니다. 자연어 AI 제어와 CLI 일괄 렌더링도 지원합니다."
              : swAtmos.heroDescEn ||
                  "Drop VASP (POSCAR), CIF, XYZ, or LAMMPS files to inspect in 3D, tune materials, polyhedra, lighting, and depth of field, and export publication-grade transparent PNGs—via desktop GUI, natural-language AI, or batch CLI."
          )}</p>

          <div class="sw-cmd-bar">
            <code>${escapeHtml(pipCmd)}</code>
            <button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(pipCmd)}">${ko ? "복사" : "Copy"}</button>
          </div>

          <div class="sw-cta-row">
            <a href="${escapeHtml(safeUrl(orgRepoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-primary">DI Lab GitHub &nearr;</a>
            <a href="${escapeHtml(safeUrl(authorRepoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-obsidian-secondary">${escapeHtml(swAtmos.secondaryLabel || "Author Repo")} &nearr;</a>
          </div>
        </div>

        <div class="sw-gui-frame" data-cover-img="assets/atmos_gui.webp?v=${ASSET_VER}" data-cover-title="ATMOS — Atomic Modeling Studio" role="button" tabindex="0">
          <img src="assets/atmos_gui.webp?v=${ASSET_VER}" alt="ATMOS Desktop Studio Screenshot">
          <div class="sw-gui-caption">
            <span>atmos gui · Desktop Studio</span>
            <span>${ko ? "클릭해 확대" : "Click to enlarge"}</span>
          </div>
        </div>
      </section>

      <div class="sw-req-strip">
        <div class="sw-req-cell">
          <div class="sw-req-lbl">Input Formats</div>
          <div class="sw-req-val">POSCAR · CIF · XYZ · LAMMPS · .cube</div>
        </div>
        <div class="sw-req-cell">
          <div class="sw-req-lbl">Physics &amp; Export</div>
          <div class="sw-req-val">Δρ Iso · 3D Forces · PNG · Multi-Panel</div>
        </div>
        <div class="sw-req-cell">
          <div class="sw-req-lbl">Interfaces</div>
          <div class="sw-req-val">Desktop GUI · Headless CLI · MCP · Blender</div>
        </div>
        <div class="sw-req-cell">
          <div class="sw-req-lbl">AI Studio Agent</div>
          <div class="sw-req-val">Guide Me · Ref Clone · Gemini · Codex · Claude</div>
        </div>
      </div>

      <section class="sw-workflow-card">
        <h2 class="group-heading" style="margin-top:0;">${ko ? "설치 및 실행 가이드 (4가지 워크플로우)" : "Installation & Usage Workflows"}</h2>
        <div class="sw-tabs" role="tablist" aria-label="ATMOS workflows">
          ${Object.entries(tabData)
            .map(
              ([key, item]) => `
            <button type="button" role="tab" aria-selected="${activeSwTabKey === key}" class="filter-btn ${activeSwTabKey === key ? "active" : ""}" data-sw-tab="${escapeHtml(key)}">
              ${escapeHtml(ko ? item.labelKo : item.labelEn)}
            </button>`
            )
            .join("")}
        </div>
        <pre class="sw-code-block"><code>${escapeHtml(activeTab.code)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(activeTab.code)}">${ko ? "복사" : "Copy"}</button></pre>
        <p style="margin:12px 0 0;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${escapeHtml(ko ? activeTab.noteKo : activeTab.noteEn)}</p>
      </section>

      <h2 class="group-heading">${ko ? "주요 기능" : "Core Capabilities"}</h2>
      <div class="sw-feature-grid">
        ${features
          .map(
            (f) => `
          <div class="sw-feature-card">
            <div class="sw-feature-kicker">${escapeHtml(f.kicker)}</div>
            <h3 class="sw-feature-title">${escapeHtml(ko ? f.titleKo : f.titleEn)}</h3>
            <p class="sw-feature-desc">${escapeHtml(ko ? f.descKo : f.descEn)}</p>
          </div>`
          )
          .join("")}
      </div>

      <section class="sw-packs-section" id="sw-specimen-packs">
        <div class="sw-packs-head">
          <div>
            <h2 class="group-heading" style="margin:0 0 6px;">${
              ko ? "홈 스페시맨 100% 재현 예제 패키지 (다운로드)" : "Reproducible Hero Specimen Packs"
            }</h2>
            <p class="sw-packs-sub">${
              ko
                ? "메인 페이지의 3가지 원자구조 그림은 모두 아래 배포 파일(.extxyz + .style.json + .view.json)을 ATMOS로 직접 렌더링한 결과물입니다. ZIP을 받아 .extxyz 파일을 GUI 창에 끌어다 놓거나 아래 1줄 CLI 명령으로 똑같이 재현할 수 있습니다."
                : "All three specimen figures on our homepage were rendered directly with ATMOS from these public bundles. Download any pack and drag its .extxyz file onto the Desktop GUI window (companion style/view JSON auto-loads) or run the 1-line CLI command."
            }</p>
          </div>
          <a href="examples/atmos/dilab_atmos_specimens_all.zip" download class="btn-primary sw-pack-all-btn">
            ${ko ? "전체 3종 번들 (.zip)" : "Download All 3 Packs (.zip)"} &darr;
          </a>
        </div>

        <div class="sw-pack-grid">
          ${specimenPacks
            .map(
              (p) => `
            <article class="sw-pack-card">
              <div class="sw-pack-thumb" data-cover-img="${escapeHtml(p.img)}" data-cover-title="${escapeHtml(p.coverTitle)}" role="button" tabindex="0">
                <img src="${escapeHtml(p.img)}" alt="${escapeHtml(ko ? p.titleKo : p.titleEn)}" loading="lazy">
                <span class="sw-pack-badge">${escapeHtml(p.badge)}</span>
              </div>
              <div class="sw-pack-body">
                <h3 class="sw-pack-title">${escapeHtml(ko ? p.titleKo : p.titleEn)}</h3>
                <p class="sw-pack-desc">${escapeHtml(ko ? p.descKo : p.descEn)}</p>
                <div class="sw-pack-cli">
                  <code>${escapeHtml(p.cli)}</code>
                  <button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(p.cli)}">${ko ? "복사" : "Copy"}</button>
                </div>
                <div class="sw-pack-actions">
                  <a href="${escapeHtml(p.zipUrl)}" download class="sim-btn sw-pack-zip-btn">${ko ? "예제 ZIP 받기" : "Download ZIP"} &darr;</a>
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

      <h2 class="group-heading">${ko ? "기능 & 렌더링 쇼케이스" : "Feature & Render Showcase"}</h2>
      <div class="sw-gallery-grid">
        ${gallery
          .map(
            (g) => `
          <div class="sw-gallery-card${g.dark ? " sw-gallery-card-dark" : ""}" data-cover-img="${escapeHtml(g.src)}" data-cover-title="${escapeHtml(g.title)}" role="button" tabindex="0">
            <img src="${escapeHtml(g.src)}" alt="${escapeHtml(g.title)}" loading="lazy">
            <div class="sw-gallery-cap">
              <div>${escapeHtml(g.title)}</div>
              <div class="sw-gallery-sub">${escapeHtml(ko ? g.subKo : g.subEn)}</div>
            </div>
          </div>`
          )
          .join("")}
      </div>

      <section class="sw-workflow-card" style="margin-top:28px;">
        <h2 class="group-heading" style="margin-top:0;">${ko ? "논문 인용 안내 (How to Cite ATMOS)" : "Citation (How to Cite ATMOS)"}</h2>
        <p style="margin:0 0 12px;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${
          ko
            ? "연구·논문 그림 작성이나 구조 시각화에 ATMOS를 사용하신 경우, 아래와 같이 인용해 주시기 바랍니다:"
            : "If you use ATMOS in a scientific publication or figure preparation, please cite:"
        }<br><em style="color:var(--ink);">${escapeHtml(citeSentence)}</em></p>
        <pre class="sw-code-block"><code>${escapeHtml(citeBibtex)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(citeBibtex)}">${ko ? "복사" : "Copy"}</button></pre>
      </section>
  `;

  const kangd3BodyHtml = `
      <section class="sw-hero-card">
        <div>
          <div class="sw-title-row">
            ${kdLogoMark}
            <div>
              <h2 class="sw-app-name">${escapeHtml(swKd.name || "KANG-D3")} <span style="font-weight:500;font-size:0.60em;color:#94a3b8;">· ${escapeHtml(swKd.subtitle || "GPU DFT-D3 Engine")}</span></h2>
              <div class="sw-badge-row">
                <span class="sw-badge">${escapeHtml(swKd.version || "v0.1.2")}</span>
                <span class="sw-badge">${escapeHtml(swKd.license || "GPL-2.0")}</span>
                <span class="sw-badge muted">${escapeHtml(swKd.badge3 || "LAMMPS · Python / ASE · C")}</span>
                <span class="sw-badge muted">${escapeHtml(swKd.badge4 || "Zenodo DOI")}</span>
              </div>
            </div>
          </div>

          <p class="sw-hero-desc">${escapeHtml(
            ko
              ? swKd.heroDescKo ||
                  "LAMMPS와 Python/ASE에서 쓰는 단일 GPU용 DFT-D3 분산 보정 엔진입니다. 이웃 리스트를 따로 저장하지 않고 공간 셀 순회로 계산해 105만 원자 규모에서도 GPU 메모리가 697 MiB(mixed) 이하에 머뭅니다. MACE·Symmetrix·SevenNet 같은 머신러닝 포텐셜(MLIP)에 pair_style hybrid/overlay로 바로 결합됩니다. 선택적 3체 ATM 분산과 자동 커널 튜닝도 기본으로 켜져 있습니다."
              : swKd.heroDescEn ||
                  "KANG-D3 computes real-space DFT-D3 dispersion on a single NVIDIA GPU for LAMMPS, Python/ASE, and C. Spatial cell traversal replaces pair-list storage, holding two-body memory at 397–697 MiB (mixed) and 397–879 MiB (fp64) past one million atoms. It couples directly to MACE, Symmetrix, and SevenNet via hybrid/overlay, with optional three-body ATM dispersion and live GPU autotuning enabled by default."
          )}</p>

          <div class="sw-cmd-bar">
            <code>${escapeHtml(kdPipCmd)}</code>
            <button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(kdPipCmd)}">${ko ? "복사" : "Copy"}</button>
          </div>

          <div class="sw-cta-row">
            <a href="${escapeHtml(safeUrl(kdRepoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-primary">GitHub (dilab-pnu/KANG-D3) &nearr;</a>
            <a href="${escapeHtml(safeUrl(kdZenodoUrl))}" target="_blank" rel="noopener noreferrer" class="btn-obsidian-secondary">${escapeHtml(swKd.secondaryLabel || "Zenodo Archive (v0.1.2 DOI)")} &nearr;</a>
          </div>
        </div>

        <div class="sw-gui-frame sw-gui-frame-light" data-cover-img="assets/kangd3_arch.webp?v=${ASSET_VER}" data-cover-title="KANG-D3 · Architecture, Autotuning & Cross-GPU Scaling" role="button" tabindex="0">
          <img src="assets/kangd3_arch.webp?v=${ASSET_VER}" alt="KANG-D3 Architecture, Autotuning, and Cross-GPU Scaling">
          <div class="sw-gui-caption">
            <span>Architecture · Autotuning &amp; Scaling</span>
            <span>${ko ? "클릭해 확대" : "Click to enlarge"}</span>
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
        <h2 class="group-heading" style="margin-top:0;">${ko ? "설치 및 사용 가이드 (4가지 방법)" : "Installation & Usage"}</h2>
        <div class="sw-tabs" role="tablist" aria-label="KANG-D3 workflows">
          ${Object.entries(kdTabData)
            .map(
              ([key, item]) => `
            <button type="button" role="tab" aria-selected="${activeKdTabKey === key}" class="filter-btn ${activeKdTabKey === key ? "active" : ""}" data-kd-tab="${escapeHtml(key)}">
              ${escapeHtml(ko ? item.labelKo : item.labelEn)}
            </button>`
            )
            .join("")}
        </div>
        <pre class="sw-code-block"><code>${escapeHtml(activeKdTab.code)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(activeKdTab.code)}">${ko ? "복사" : "Copy"}</button></pre>
        <p style="margin:12px 0 0;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${escapeHtml(ko ? activeKdTab.noteKo : activeKdTab.noteEn)}</p>
      </section>

      <h2 class="group-heading">${ko ? "주요 특징" : "Key Features"}</h2>
      <div class="sw-feature-grid">
        ${kdFeatures
          .map(
            (f) => `
          <div class="sw-feature-card">
            <div class="sw-feature-kicker">${escapeHtml(f.kicker)}</div>
            <h3 class="sw-feature-title">${escapeHtml(ko ? f.titleKo : f.titleEn)}</h3>
            <p class="sw-feature-desc">${escapeHtml(ko ? f.descKo : f.descEn)}</p>
          </div>`
          )
          .join("")}
      </div>

      <h2 class="group-heading">${ko ? "속도 및 메모리 벤치마크" : "Speed & Memory Benchmarks"}</h2>
      <div class="sw-bench-grid">
        ${kdBenchmarks
          .map(
            (b) => `
          <div class="sw-gallery-card sw-bench-card" data-cover-img="${escapeHtml(b.src)}" data-cover-title="${escapeHtml(b.title)}" role="button" tabindex="0">
            <img src="${escapeHtml(b.src)}" alt="${escapeHtml(b.title)}" loading="lazy">
            <div class="sw-gallery-cap">
              <div>${escapeHtml(b.title)}</div>
              <div class="sw-gallery-sub">${escapeHtml(ko ? b.subKo : b.subEn)}</div>
            </div>
          </div>`
          )
          .join("")}
      </div>

      <section class="sw-workflow-card" style="margin-top:28px;">
        <h2 class="group-heading" style="margin-top:0;">${ko ? "논문 인용 안내 (How to Cite KANG-D3)" : "Citation (How to Cite KANG-D3)"}</h2>
        <p style="margin:0 0 12px;font-size:13.5px;color:var(--ink-secondary);line-height:1.6;">${
          ko
            ? "분자동역학이나 MLIP 시뮬레이션에 KANG-D3를 사용했다면 원 DFT-D3 논문(Grimme et al., J. Chem. Phys. 2010; J. Comput. Chem. 2011)과 함께 아래 소프트웨어 아카이브를 인용해 주세요."
            : "If KANG-D3 contributes to your simulations, please cite this release along with the original DFT-D3 papers (Grimme et al., J. Chem. Phys. 2010; J. Comput. Chem. 2011):"
        }<br><em style="color:var(--ink);">${escapeHtml(kdCiteSentence)}</em></p>
        <pre class="sw-code-block"><code>${escapeHtml(kdCiteBibtex)}</code><button type="button" class="sw-copy-btn" data-copy-text="${escapeHtml(kdCiteBibtex)}">${ko ? "복사" : "Copy"}</button></pre>
      </section>
  `;

  return `
    <div class="container">
      <div class="page-header">
        <div class="page-eyebrow">${ko ? "오픈소스 연구 소프트웨어 · TOOLS" : "OPEN-SOURCE RESEARCH TOOLS"}</div>
        <h1 class="page-title">Software</h1>
        <p class="page-desc">${escapeHtml(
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
            <span class="sw-tool-idx">01 · VISUALIZATION STUDIO</span>
            <span class="sw-tool-ver">${escapeHtml(swAtmos.version || "v1.0.0")} · ${escapeHtml((swAtmos.license || "MIT").replace(/\s+License$/i, ""))}</span>
          </div>
          <div class="sw-tool-title">${escapeHtml(swAtmos.name || "ATMOS")} <span class="sw-tool-sub">${escapeHtml(swAtmos.subtitle || "Atomic Modeling Studio")}</span></div>
          <p class="sw-tool-desc">${escapeHtml(
            ko
              ? swAtmos.switcherDescKo || "CIF · POSCAR · XYZ 파일을 끌어다 놓으면 논문용 3D 원자구조 그림을 바로 렌더링하는 시각화 스튜디오"
              : swAtmos.switcherDescEn || "Drag-and-drop 3D atomic & crystal visualization studio for publication-ready figures, with AI and CLI support."
          )}</p>
        </button>

        <button type="button" role="tab" aria-selected="${activeTool === "kangd3"}" class="sw-tool-card ${activeTool === "kangd3" ? "active" : ""}" data-sw-tool="kangd3">
          <div class="sw-tool-card-head">
            <span class="sw-tool-idx">02 · GPU DISPERSION ENGINE</span>
            <span class="sw-tool-ver">${escapeHtml(swKd.version || "v0.1.2")} · ${escapeHtml(swKd.license || "GPL-2.0")}</span>
          </div>
          <div class="sw-tool-title">${escapeHtml(swKd.name || "KANG-D3")} <span class="sw-tool-sub">${escapeHtml(swKd.subtitle || "GPU DFT-D3 Engine")}</span></div>
          <p class="sw-tool-desc">${escapeHtml(
            ko
              ? swKd.switcherDescKo || "100만 원자 이상 분자동역학과 MLIP 시뮬레이션에 바로 붙는 저메모리 GPU DFT-D3 엔진 (LAMMPS · Python/ASE)"
              : swKd.switcherDescEn || "Neighbor-list-free GPU DFT-D3 dispersion engine for million-atom MD and MLIP simulations (LAMMPS, Python/ASE, C)."
          )}</p>
        </button>
      </div>

      ${activeTool === "kangd3" ? kangd3BodyHtml : atmosBodyHtml}
    </div>
  `;
}
