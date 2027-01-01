// Home route: interactive specimen showcase, 3D Orbital Chronicle, cover carousel, and latest highlights.

import { ASSET_VER, getLabData, state, runtime } from "../state.js";
import {
  escapeHtml,
  safeUrl,
  resolveAsset,
  loadScriptOnce,
  formatAuthorsHtml,
  openLightbox
} from "../util.js";
import { getActiveQuote, getSiteCopy } from "../i18n.js";

export const ORBITAL_SHELLS = [
  {
    id: "all",
    labelEn: "All (2014–2026)",
    labelKo: "전체 (2014–2026)"
  },
  {
    id: "0",
    n: 0,
    era: "2014–Present",
    color: "#0f2942",
    labelEn: "Core · DFT (2014+)",
    labelKo: "기반 · 제1원리 DFT (2014+)",
    ringLabelEn: "First-Principles DFT",
    ringLabelKo: "제1원리 DFT"
  },
  {
    id: "1",
    n: 1,
    era: "2018–2023",
    color: "#1d4ed8",
    labelEn: "2018–2023 · Catalysis & Interfaces",
    labelKo: "2018–2023 · 촉매·계면",
    ringLabelEn: "2018–2023 · Catalysis & Li-Ion",
    ringLabelKo: "2018–2023 · 촉매·이차전지 계면"
  },
  {
    id: "2",
    n: 2,
    era: "2024–2025",
    color: "#6d28d9",
    labelEn: "2024–2025 · Atomic Sites & Devices",
    labelKo: "2024–2025 · 단원자·센서·시냅스",
    ringLabelEn: "2024–2025 · SAC · Cathode · Sensor · Synapse",
    ringLabelKo: "2024–2025 · 단일원자·양극·센서·시냅스"
  },
  {
    id: "3",
    n: 3,
    era: "2025–2026",
    color: "#0284c7",
    labelEn: "2025–2026 · AI & Multiscale MLIP",
    labelKo: "2025–2026 · AI·범용 MLIP",
    ringLabelEn: "2025–2026 · MLIP · Ontology · Solid-State AI",
    ringLabelKo: "2025–2026 · 범용 MLIP·온톨로지·전고체 역설계"
  }
];

export const ORBITAL_NODES = [
  {
    id: "core",
    shell: 0,
    era: "2014–Present · Foundation",
    color: "#0f2942",
    shortEn: "First-Principles DFT",
    shortKo: "제1원리 DFT 기반",
    titleEn: "First-Principles Quantum Mechanics & DFT Modeling",
    titleKo: "제1원리 양자역학 · DFT 전산모사 기반",
    descEn:
      "Starting from molten-salt liquid structures and defect thermodynamics (2014–2017), first-principles DFT provides ground-truth electronic structures, reaction barriers, and ionic migration landscapes across the group’s research.",
    descKo:
      "용융염 액체 구조와 결함 열역학 연구(2014–2017)에서 출발한 제1원리 양자역학(DFT) 전산모사는 전자구조, 반응 장벽, 이온 확산 경로 등 연구실 전반의 물리화학적 기준점(Ground Truth)을 제공합니다.",
    papers: [
      "J. Korean Phys. Soc. 2014 — Liquid Structure of Actinides in Molten Salt via FPMD",
      "94 SCI Publications Grounded in Quantum-Mechanical Precision (2014–2026)"
    ]
  },
  {
    id: "e1",
    shell: 1,
    era: "2018–2022",
    color: "#1d4ed8",
    angle0: 0.35,
    speed: 0.46,
    incX: 0.34,
    incZ: -0.22,
    shortEn: "Graphene & Nanocatalysts",
    shortKo: "그래핀·합금 나노촉매",
    titleEn: "Structure-Controlled Graphene & Alloy Electrocatalysts",
    titleKo: "구조 제어 그래핀 및 다원계 합금 전기화학 촉매",
    descEn:
      "Elucidated active-site energetics on ternary Pt-transition-metal nanoclusters and defect/functional-group-engineered graphene for selective H2O2 electrosynthesis and oxygen reduction.",
    descKo:
      "다원계 백금 나노클러스터와 결함·작용기가 정밀 제어된 그래핀 촉매의 활성점 전자구조를 규명하여 고선택성 과산화수소(H2O2) 생산 및 산소환원반응 설계 원리를 확립했습니다.",
    papers: [
      "Energy Environ. Sci. 2022 (Cover) — Structure-Controlled Graphene for H2O2 Production",
      "Phys. Chem. Chem. Phys. 2018 (Cover) — Ternary Pt Nanocatalyst Active-Site Design"
    ]
  },
  {
    id: "e2",
    shell: 1,
    era: "2021–2023",
    color: "#2563eb",
    angle0: 2.45,
    speed: 0.44,
    incX: -0.31,
    incZ: 0.28,
    shortEn: "High-V Cathodes & SEI",
    shortKo: "고전압 양극·계면 제어",
    titleEn: "5 V Spinel Cathodes, Binders & Inorganic-Rich SEI Design",
    titleKo: "5 V급 고전압 양극 바인더 및 무기물 기반 계면(SEI) 설계",
    descEn:
      "Expanded from catalyst surfaces into electrochemical battery interfaces—stabilizing 5 V LiNi0.5Mn1.5O4 cathodes via sacrificial functional binders and tailoring solvation-driven SEI chemistry.",
    descKo:
      "촉매 표면 연구를 이차전지 전극·전해질 계면으로 확장하여, 5 V급 고전압 스피넬 양극용 희생형 바인더 메커니즘과 무기물 풍부 SEI 형성 원리를 규명했습니다.",
    papers: [
      "Adv. Mater. 2023 — Multifunctional Sacrificial Binder for 5 V LiNi0.5Mn1.5O4",
      "Ultrason. Sonochem. 2023 — Solvation-Controlled Inorganic-Rich SEI Engineering"
    ]
  },
  {
    id: "e3",
    shell: 1,
    era: "2018–2022",
    color: "#1e40af",
    angle0: 4.55,
    speed: 0.48,
    incX: 0.22,
    incZ: 0.35,
    shortEn: "Neural Catalyst Screening",
    shortKo: "초기 신경망 스크리닝",
    titleEn: "Early Neural-Network High-Throughput Catalyst Screening",
    titleKo: "초기 인공신경망 기반 고속 촉매 스크리닝",
    descEn:
      "Pioneered machine-learning adsorption predictors coupled with DFT descriptor databases to screen multimetallic alloy compositions orders of magnitude faster than brute-force calculations.",
    descKo:
      "DFT 흡착 에너지 데이터베이스와 인공신경망 예측 모델을 결합하여 다성분 합금 촉매 조성을 고속 탐색하는 데이터 기반 소재 연구의 초석을 마련했습니다.",
    papers: [
      "Phys. Chem. Chem. Phys. 2018 — Neural-Network Screening of Ternary ORR Catalysts",
      "J. Phys. Chem. Lett. 2021 (Cover) — Descriptor-Guided Electrocatalyst Optimization"
    ]
  },
  {
    id: "e4",
    shell: 2,
    era: "2024",
    color: "#9b148e",
    angle0: 0.85,
    speed: 0.31,
    incX: 0.38,
    incZ: 0.18,
    shortEn: "Li2MnO3 Lattice Strain",
    shortKo: "Li2MnO3 격자변형·양극",
    titleEn: "Li-Excess Layered Cathode Strain & Oxygen-Redox Kinetics",
    titleKo: "리튬 과잉 층상계 양극(Li2MnO3) 국소 변형 및 산소 레독스 규명",
    descEn:
      "Resolved monoclinic C2/m Li2MnO3 honeycomb ordering, MnO6 octahedral distortion, and strain-coupled Li-ion hopping barriers governing initial activation in Li-rich layered oxides.",
    descKo:
      "단사정계(C2/m) Li2MnO3 층상 양극의 MnO6 팔면체 국소 변형과 리튬 확산 장벽 간의 상관관계를 원자 단위로 규명하여 고용량 양극 활성화 전략을 제시했습니다.",
    thumb: `assets/home_q3.webp?v=${ASSET_VER}`,
    papers: [
      "Chem. Mater. 2024, 36, 11065 — Local Strain & Li+ Transport in Monoclinic Li2MnO3",
      "J. Mater. Chem. A 2024 — Cation-Disorder & Oxygen Redox Stabilization"
    ]
  },
  {
    id: "e5",
    shell: 2,
    era: "2024–2025",
    color: "#6d28d9",
    angle0: 2.35,
    speed: 0.33,
    incX: -0.35,
    incZ: -0.24,
    shortEn: "Single-Atom Spin (M–N4)",
    shortKo: "단일원자 스핀·배위 촉매",
    titleEn: "Single-Atom Spin-State & M–N4 Coordination Control",
    titleKo: "단일원자 촉매(Mn/Co–N4) 스핀 상태 및 배위 구조 정밀 제어",
    descEn:
      "Demonstrated d-orbital spin-state switching and strain/ligand tuning of Co–N4 and Mn–N4 active centers on graphene to break conventional scaling relations in OER/ORR.",
    descKo:
      "그래핀 위 Co–N4·Mn–N4 단일원자 활성점의 국소 변형·배위 구조와 3d 스핀 상태를 제어하여 산소 발생·환원 반응의 스케일링 한계를 돌파했습니다.",
    thumb: `assets/home_sac.webp?v=${ASSET_VER}`,
    papers: [
      "J. Am. Chem. Soc. 2024 (Cover) — Spin-State Regulation in Mn–N4 Single-Atom Catalysts",
      "Adv. Sci. 2025 & Nanoscale 2026 — Ligand & Strain Engineering of Co–N4 Catalysts"
    ]
  },
  {
    id: "e6",
    shell: 2,
    era: "2024–2025",
    color: "#8b5cf6",
    angle0: 3.92,
    speed: 0.29,
    incX: 0.26,
    incZ: -0.36,
    shortEn: "2D & Nanowire Sensors",
    shortKo: "나노와이어·2D 가스센서",
    titleEn: "Ultrafast Pd Nanowire & 2D Chalcogenide Chemiresistive Sensors",
    titleKo: "초고속 나노와이어 수소 센서 및 2차원 칼코제나이드 가스 센서",
    descEn:
      "Bridged surface charge-transfer theory with wireless low-power sensor hardware for sub-second H2 leak detection and selective room-temperature NO2 sensing on SnSex heterostructures.",
    descKo:
      "표면 전하이동 및 흡착 열역학 계산을 실제 무선 센서 소자와 결합하여 초고속 팔라듐 수소 센서 및 고선택성 SnSex 이산화질소 가스 센서를 구현했습니다.",
    papers: [
      "Nature Commun. 2024 — Ultrafast Wireless Pd Nanowire H2 Sensor",
      "ACS Sensors 2025 (Cover) — Selective NO2 Chemiresistor via Stoichiometric SnSex"
    ]
  },
  {
    id: "e7",
    shell: 2,
    era: "2024–2025",
    color: "#5b21b6",
    angle0: 5.48,
    speed: 0.32,
    incX: -0.28,
    incZ: 0.33,
    shortEn: "Neuromorphic Synapses",
    shortKo: "뉴로모픽 인공시냅스",
    titleEn: "Ion-Dynamics Engineering in Organic Neuromorphic Transistors",
    titleKo: "이온 동역학 제어 기반 유기 뉴로모픽 인공시냅스 소자",
    descEn:
      "Revealed polymer-ion binding energetics and dopant retention mechanisms enabling linear, symmetric weight updates in electrolyte-gated organic synaptic transistors for neuromorphic computing.",
    descKo:
      "유기 반도체 내 이온 침투·포획 에너지를 정밀 제어하여 뇌 신경망을 모사하는 고선형성·저전력 전해질 게이트 인공시냅스 트랜지스터 설계 원리를 규명했습니다.",
    papers: [
      "Adv. Sci. 2024 (Cover) — Ion-Trapping Control in Organic Synaptic Transistors",
      "Adv. Funct. Mater. 2025 (Cover) — High-Linearity Neuromorphic Electrolyte-Gated Devices"
    ]
  },
  {
    id: "e8",
    shell: 3,
    era: "2025–2026",
    color: "#0284c7",
    angle0: 0.42,
    speed: 0.21,
    incX: 0.32,
    incZ: -0.26,
    shortEn: "Universal MLIP Dynamics",
    shortKo: "범용 MLIP·합성 동역학",
    titleEn: "Fine-Tuned Universal MLIPs (MACE / GRACE / CHGNet) for Synthesis",
    titleKo: "범용 머신러닝 포텐셜(MLIP) 미세조정 기반 다중스케일 합성 동역학",
    descEn:
      "Scaled quantum accuracy to tens of thousands of atoms and nanosecond reactive trajectories, capturing crystallization and phase competition during lithium thiophosphate / argyrodite solid-electrolyte synthesis.",
    descKo:
      "MACE·GRACE·CHGNet 등 범용 머신러닝 원자간 포텐셜을 도메인 미세조정하여 황화물계·아지로다이트 고체전해질의 실제 합성·결정화 동역학(MD)을 수만 원자 스케일에서 모사합니다.",
    thumb: `assets/home_argyrodite.webp?v=${ASSET_VER}`,
    papers: [
      "Chem. Eng. J. 2026 — Atomic-Scale Synthesis Dynamics of Lithium Thiophosphate Electrolytes via MLIPs",
      "J. Appl. Phys. 2025 — Atomistic Ion Conduction Mechanisms in Li10GeP2S12 via MLIPs"
    ]
  },
  {
    id: "e9",
    shell: 3,
    era: "2025–2026",
    color: "#d97706",
    angle0: 1.98,
    speed: 0.22,
    incX: -0.34,
    incZ: 0.24,
    shortEn: "LLM Mining & Ontologies",
    shortKo: "LLM 문헌마이닝·온톨로지",
    titleEn: "LLM Literature Mining, RAG Ontologies & AI Co-Scientist",
    titleKo: "LLM 문헌 마이닝·소재 온톨로지 및 자율형 AI 연구원 파이프라인",
    descEn:
      "Constructs domain-specific materials ontologies and LLM-RAG pipelines from tens of thousands of papers (PCEC ceramics & sulfide electrolytes), winning the 2026 AI Co-Scientist Challenge Korea Grand Prize.",
    descKo:
      "수만 편의 논문에서 합성 조건-구조-물성 관계를 추출하는 LLM 문헌 마이닝 및 온톨로지 파이프라인을 구축했으며, 2026 AI Co-Scientist Challenge Korea 대상(과기정통부 장관상)을 수상했습니다.",
    papers: [
      "Adv. Intell. Discov. 2026 — LLM Literature Mining for Protonic Ceramic Cells (PCEC)",
      "2026 AI Co-Scientist Challenge Korea — Grand Prize (MSIT / NRF)"
    ]
  },
  {
    id: "e10",
    shell: 3,
    era: "2025–2026",
    color: "#005a9c",
    angle0: 3.56,
    speed: 0.20,
    incX: 0.25,
    incZ: 0.34,
    shortEn: "Solid-State Inverse Design",
    shortKo: "전고체 전해질 역설계",
    titleEn: "AI-Guided Discovery of Superionic Argyrodite Solid Electrolytes",
    titleKo: "데이터 지능 기반 초이온전도성 아지로다이트 고체전해질 역설계",
    descEn:
      "Coupled structured domain knowledge with DFT/BVSE screening to identify Ge/Si co-substituted Li6.5P0.5Ge0.5S5Cl argyrodite (14.0 mS/cm, Ea = 0.22 eV) and 3D cage-to-cage percolation networks.",
    descKo:
      "구조화된 도메인 데이터와 제1원리·BVSE 이온 채널 분석을 결합해 상온 14.0 mS/cm급 초이온전도성 아지로다이트(Li6.5P0.5Ge0.5S5Cl) 조성과 3차원 케이지 확산 경로를 도출했습니다.",
    papers: [
      "J. Korean Assoc. Artif. Intell. 2026 — Discovery of Li6.5P0.5Ge0.5S5Cl & Li11Si2PS12",
      "Adv. Energy Mater. 2026 (Cover) — Interfacial Design in Sulfide All-Solid-State Cells"
    ]
  },
  {
    id: "e11",
    shell: 3,
    era: "2025–2026",
    color: "#0369a1",
    angle0: 5.12,
    speed: 0.23,
    incX: -0.27,
    incZ: -0.31,
    shortEn: "Anode-Less & Fast-Charge",
    shortKo: "무음극·급속충전 차세대전지",
    titleEn: "Fast-Charging Si Anodes, Dry Electrodes & Anode-Less Batteries",
    titleKo: "급속충전 실리콘 음극·건식 후막전극 및 무음극 전고체전지",
    descEn:
      "Integrates solvation-sheath design (LHCE), dry-processed thick-electrode tortuosity modeling, and lithiophilic seed engineering for high-energy-density anode-less and fast-charging cells.",
    descKo:
      "국소 고농도 전해질(LHCE) 용매화 제어, 건식 후막전극 이온 전달 모델링, 무음극 리튬 핵생성 제어를 결합해 초고에너지밀도·급속충전 차세대 이차전지를 구현합니다.",
    papers: [
      "Nature Commun. 2025 — Dry-Processed Thick Electrodes for High-Energy Li-Ion Batteries",
      "Adv. Energy Mater. 2025 & 2026 (3 Covers) — Fast-Charging Si/SiC & Anode-Less Batteries"
    ]
  }
];

export function getOrbitalNode(id) {
  return ORBITAL_NODES.find((n) => n.id === id) || ORBITAL_NODES[0];
}

export function renderOrbitalDetailCard() {
  const ko = state.lang === "ko";
  const node = getOrbitalNode(state.orbSelected);
  return `
    <div>
      <span class="orbital-era-badge" style="background:${node.color}14;color:${node.color};border:1px solid ${node.color}30;">
        ${escapeHtml(node.era)}
      </span>
      <h3 class="orbital-detail-title">${escapeHtml(ko ? node.titleKo : node.titleEn)}</h3>
      <p class="orbital-detail-desc">${escapeHtml(ko ? node.descKo : node.descEn)}</p>
      ${
        node.thumb
          ? `<img class="orbital-thumb" src="${node.thumb}" alt="${escapeHtml(node.shortEn)}" data-cover-img="${node.thumb}" data-cover-title="${escapeHtml(ko ? node.titleKo : node.titleEn)}">`
          : ""
      }
      <div class="orbital-papers" style="margin-bottom:0;">
        <div class="orbital-papers-head">${ko ? "대표 연구 성과 · 논문" : "Representative Milestones"}</div>
        ${node.papers
          .map((p) => `<div class="orbital-paper-item">&bull; ${escapeHtml(p)}</div>`)
          .join("")}
      </div>
    </div>
  `;
}

export function renderOrbitalChronicleSection() {
  const ko = state.lang === "ko";
  return `
    <section class="orbital-section" id="orbital-chronicle">
      <div class="container">
        <div class="section-head" style="margin-bottom:16px;">
          <div>
            <h2 class="section-title">Research Chronicle Orbit</h2>
          </div>
          <p style="margin:0;max-width:480px;font-size:13.5px;color:var(--ink-muted);line-height:1.58;">
            ${
              ko
                ? "제1원리 DFT 전산모사(2014+)를 기반으로 촉매·전극 계면(2018–2023), 단일원자·센서·시냅스 소자(2024–2025), 문헌 마이닝·범용 MLIP·전고체 역설계(2025–2026)로 확장되어 온 연구 흐름입니다."
                : "Tracing how our research expanded from first-principles DFT modeling (2014+) to catalysis & battery interfaces (2018–2023), atomic-site devices (2024–2025), and AI-driven discovery & universal MLIPs (2025–2026)."
            }
          </p>
        </div>

        <div class="orbital-toolbar">
          <div class="seg-track">
            ${ORBITAL_SHELLS.map(
              (s) => `
              <button type="button" class="seg-btn ${state.orbFilterShell === s.id ? "active" : ""}" data-orb-shell="${s.id}">
                ${escapeHtml(ko ? s.labelKo : s.labelEn)}
              </button>
            `
            ).join("")}
          </div>
        </div>

        <div class="orbital-grid">
          <div class="orbital-stage-card">
            <div class="orbital-canvas-wrap">
              <canvas id="orbital-canvas" aria-label="Research Chronicle Orbit 3D Hologram Canvas"></canvas>
              <canvas id="orbital-labels-canvas" class="orbital-labels-canvas" aria-hidden="true"></canvas>
              <div class="orbital-view-controls">
                <div class="seg-track seg-dark" role="group" aria-label="${ko ? "보기 방식" : "View mode"}">
                  <button type="button" class="seg-btn ${state.orbMode === "3d" ? "active" : ""}" data-orb-mode="3d">${ko ? "3D 뷰" : "3D View"}</button>
                  <button type="button" class="seg-btn ${state.orbMode === "shells" ? "active" : ""}" data-orb-mode="shells">${ko ? "연도별 링" : "Timeline Rings"}</button>
                </div>
                <button type="button" class="orbital-pause-btn" id="orb-pause-btn"></button>
              </div>
            </div>
            <div class="orbital-stage-foot">
              <div class="orbital-legend">
                <span><i class="orbital-dot" style="background:#38bdf8;"></i>2014+ DFT Core</span>
                <span><i class="orbital-dot" style="background:#60a5fa;"></i>2018–2023</span>
                <span><i class="orbital-dot" style="background:#a78bfa;"></i>2024–2025</span>
                <span><i class="orbital-dot" style="background:#0ea5e9;"></i>2025–2026</span>
              </div>
              <span>${ko ? "드래그 3D 회전 · 노드 클릭" : "Drag 3D orbit · Click node"}</span>
            </div>
          </div>

          <div class="orbital-detail-card" id="orbital-detail-panel">
            ${renderOrbitalDetailCard()}
          </div>
        </div>
      </div>
    </section>
  `;
}

export function refreshOrbitalDetailOnly() {
  const panel = document.getElementById("orbital-detail-panel");
  if (!panel) return;
  panel.innerHTML = renderOrbitalDetailCard();
  panel.querySelectorAll("[data-cover-img]").forEach((el) => {
    el.addEventListener("click", () => {
      openLightbox(el.getAttribute("data-cover-img"), el.getAttribute("data-cover-title"), "");
    });
  });
}

export async function initOrbitalChronicleCanvas() {
  if (runtime.orbCleanupFn) {
    runtime.orbCleanupFn();
    runtime.orbCleanupFn = null;
  }
  const webglCanvas = document.getElementById("orbital-canvas");
  const labelCanvas = document.getElementById("orbital-labels-canvas");
  if (!webglCanvas || !labelCanvas) return;

  document.querySelectorAll("[data-orb-shell]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sh = btn.getAttribute("data-orb-shell");
      state.orbFilterShell = sh;
      document.querySelectorAll("[data-orb-shell]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-orb-shell") === sh);
      });
      if (sh !== "all") {
        const match = ORBITAL_NODES.find((n) => String(n.shell) === sh);
        if (match && String(getOrbitalNode(state.orbSelected).shell) !== sh) {
          state.orbSelected = match.id;
          refreshOrbitalDetailOnly();
        }
      }
    });
  });

  document.querySelectorAll("[data-orb-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.orbMode = btn.getAttribute("data-orb-mode");
      document.querySelectorAll("[data-orb-mode]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-orb-mode") === state.orbMode);
      });
    });
  });

  const pauseBtn = document.getElementById("orb-pause-btn");
  if (pauseBtn) {
    const syncPauseBtn = () => {
      const ko = state.lang === "ko";
      const label = state.orbPaused ? (ko ? "재생" : "Resume") : ko ? "일시정지" : "Pause";
      pauseBtn.innerHTML = state.orbPaused
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"></path></svg>'
        : '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"></rect><rect x="14" y="5" width="4" height="14" rx="1"></rect></svg>';
      pauseBtn.setAttribute("aria-label", label);
      pauseBtn.title = label;
    };
    syncPauseBtn();
    pauseBtn.addEventListener("click", () => {
      state.orbPaused = !state.orbPaused;
      syncPauseBtn();
    });
  }

  refreshOrbitalDetailOnly();

  const tokenAtStart = runtime.asyncMountToken;
  try {
    if (typeof THREE === "undefined") {
      await loadScriptOnce(`js/three.min.js?v=${ASSET_VER}`);
    }
    if (typeof window.initDILabOrbit3D !== "function") {
      await loadScriptOnce(`js/orbit3d.js?v=${ASSET_VER}`);
    }
  } catch (err) {
    console.error("Failed to load 3D Orbit engine:", err);
    return;
  }

  if (
    tokenAtStart !== runtime.asyncMountToken ||
    !document.getElementById("orbital-canvas") ||
    typeof window.initDILabOrbit3D !== "function"
  ) {
    return;
  }

  runtime.orbCleanupFn = window.initDILabOrbit3D({
    webglCanvas,
    labelCanvas,
    getState: () => state,
    shells: ORBITAL_SHELLS,
    nodes: ORBITAL_NODES,
    onSelectNode: (id) => {
      state.orbSelected = id;
      refreshOrbitalDetailOnly();
    }
  });
}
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
      coverTitle: "Monoclinic Li2MnO3 Layered Cathode (C2/m) — Chem. Mater. 2024 (Fig. 1a)"
    },
    {
      tabLabel: "Li₆PS₅Cl",
      img: `assets/home_argyrodite.webp?v=${ASSET_VER}`,
      alt: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Electrolyte (Chem. Eng. J. 2026)",
      coverTitle: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Solid Electrolyte — Chem. Eng. J. 2026"
    },
    {
      tabLabel: "Co–N₄",
      img: `assets/home_sac.webp?v=${ASSET_VER}`,
      alt: "Planar Co-N4 Single-Atom Catalyst on Graphene (Nanoscale 2026)",
      coverTitle: "Planar Co–N₄ Single-Atom Catalyst — Nanoscale 2026 · Adv. Sci. 2025"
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
  <div class="jn">
    <section class="container jn-hero">
      <div class="jn-hero-copy">
        <p class="jn-dept">${escapeHtml(heroEyebrow)}</p>
        <h1>${heroTitleHtml}</h1>
        <p class="jn-lead">${escapeHtml(ko ? D.home.introKo : D.home.introEn)}</p>
        <p class="jn-links"><a href="#research">Our research</a><a href="#publications">Publications</a><a href="#members">People</a><a href="#location">Visit &amp; join us</a></p>
      </div>
      <figure class="jn-fig">
        <div class="jn-tabs" role="group" aria-label="${t("원자구조 선택", "Choose a structure")}">
          ${heroSpecimens.map((s, i) => `<button type="button" aria-pressed="${i === 0}" data-jn-spec="${i}">${escapeHtml(s.tabLabel)}</button>`).join("")}
        </div>
        <div class="jn-stage">${heroSpecimens.map((x, i) => `<img class="${i === (state.heroSpecimen || 0) ? "on" : ""}" src="${x.img}" alt="${escapeHtml(x.alt)}" data-cover-img="${x.img}" data-cover-title="${escapeHtml(x.coverTitle)}" role="button" tabindex="0">`).join("")}</div>
        <figcaption id="jn-cap"></figcaption>
      </figure>
    </section>

    <section class="container jn-stats">
      <div><b>${state.scholarMetrics.works}</b>peer-reviewed papers</div>
      <div><b data-metric="citations">${state.scholarMetrics.citations.toLocaleString()}+</b>citations</div>
      <div><b data-metric="hindex">${state.scholarMetrics.hIndex}</b>h-index</div>
      <div><b>${escapeHtml(awardVal)}</b>${escapeHtml(awardLabel)}</div>
    </section>

    <section class="container jn-sec reveal-on-scroll">
      <header><h2>Research</h2><a href="#research">See all research</a></header>
      <div class="jn-areas">
        <div class="jn-area-list">
          ${areas.map((r, i) => `
          <div class="jn-area ${i === 0 ? "on" : ""}">
            <button type="button" data-jn-area="${i}" aria-expanded="${i === 0}">${escapeHtml(r.t)}</button>
            <div class="jn-area-body"><div><p>${escapeHtml(r.d)}</p><img src="${escapeHtml(r.img)}" alt="" loading="lazy"></div></div>
          </div>`).join("")}
        </div>
        <div class="jn-area-fig">${areas.map((r, i) => `<img class="${i === 0 ? "on" : ""}" src="${escapeHtml(r.img)}" alt="${escapeHtml(r.t)}" data-cover-img="${escapeHtml(r.img)}" data-cover-title="${escapeHtml(r.t)}" role="button" tabindex="0">`).join("")}</div>
      </div>
    </section>

    <section class="container jn-sec reveal-on-scroll">
      <header><h2>Publications</h2><a href="#publications">All ${D.publications.length} papers</a></header>
      <div class="jn-bars" role="group" aria-label="${t("연도별 논문 수", "Papers per year")}">
        ${yKeys.map((y) => `<button type="button" data-jn-year="${y}" aria-pressed="false" aria-label="${y}: ${years[y]}"><span>${years[y]}</span><i style="height:${Math.round((years[y] / yMax) * 92)}px"></i><em data-s="’${y.slice(2)}">${y}</em></button>`).join("")}
      </div>
      <div id="jn-papers" aria-live="polite"></div>
    </section>

    <section class="container jn-sec jn-covers reveal-on-scroll">
      <header><h2>Journal covers</h2></header>
      ${renderCoverCarouselHtml(false)}
    </section>

    <section class="container jn-sec reveal-on-scroll">
      <header><h2>News</h2><a href="#news">All news</a></header>
      <div class="jn-news">
        <div>
          ${news.map((n) => `<a href="#news" data-jn-img="${escapeHtml(n.img)}"><time>${escapeHtml(String(n.date || "").split(" ~ ")[0])}</time><strong>${escapeHtml(n.t)}</strong><span>${escapeHtml(n.a)}</span></a>`).join("")}
        </div>
        ${firstImg ? `<div class="jn-news-img"><img id="jn-news-img" src="${escapeHtml(firstImg)}" alt=""></div>` : ""}
      </div>
    </section>

    <section class="container jn-sec jn-three reveal-on-scroll">
      <div><h3><a href="#research">Research Chronicle Orbit</a></h3><p>${t("2014년 DFT에서 지금의 범용 MLIP까지, 연구 흐름을 3D 궤도로 살펴보세요.", "Trace our work from DFT in 2014 to today's universal MLIPs in a 3D orbit.")}</p></div>
      <div><h3><a href="#playground">Superliminal Meta Laboratory</a></h3><p>${t("연구실 디지털 트윈을 직접 걸어 다니며 체험존을 둘러보세요.", "Walk through a digital twin of the lab and try its research stations.")}</p></div>
      <div><h3><a href="#location">Open positions</a></h3><p>${escapeHtml(ko ? D.home.openPositionsKo : D.home.openPositionsEn)}</p></div>
    </section>

    <blockquote class="container jn-quote">${escapeHtml(ko ? curQuote.ko : curQuote.en)}<cite>${escapeHtml(curQuote.author)}</cite></blockquote>
  </div>
  `;
}

export function initHeroInteractiveShowcase() {
  const cap = document.getElementById("jn-cap");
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
    $$("[data-jn-spec]").forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
    $$(".jn-stage img").forEach((x, k) => x.classList.toggle("on", k === i));
    cap.innerHTML = `<b>${escapeHtml(caps[i][0])}.</b> <em>${escapeHtml(caps[i][1])}</em>. <a class="hero-software-link" href="#software">Rendered with ATMOS</a>`;
  };
  $$("[data-jn-spec]").forEach((b, i) => b.addEventListener("click", () => pick(i)));
  pick(state.heroSpecimen || 0);

  $$("[data-jn-area]").forEach((b, i) => {
    const on = () => {
      $$(".jn-area").forEach((x, k) => { x.classList.toggle("on", k === i); x.firstElementChild.setAttribute("aria-expanded", String(k === i)); });
      $$(".jn-area-fig img").forEach((x, k) => x.classList.toggle("on", k === i));
    };
    b.addEventListener("click", on);
  });

  const papers = document.getElementById("jn-papers");
  const showYear = (y) => {
    $$("[data-jn-year]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.jnYear === y)));
    const list = getLabData().publications.filter((p) => String(p.year) === y);
    papers.innerHTML = list.slice(0, 5).map((p) => {
      const url = p.link ? safeUrl(p.link) : "#";
      const title = escapeHtml(p.title);
      return `<article class="jn-paper"><h3>${url !== "#" ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${title}</a>` : title}</h3><p>${formatAuthorsHtml(p.authors)}</p><p class="jn-src"><em>${escapeHtml(p.journal)}</em> (${p.year})${p.status ? ` · ${escapeHtml(p.status)}` : ""}</p></article>`;
    }).join("") + (list.length > 5 ? `<p class="jn-more"><a href="#publications">${list.length - 5} more from ${y}</a></p>` : "");
  };
  $$("[data-jn-year]").forEach((b) => b.addEventListener("click", () => showYear(b.dataset.jnYear)));
  const ys = $$("[data-jn-year]");
  if (ys.length) showYear(ys[ys.length - 1].dataset.jnYear);

  const nimg = document.getElementById("jn-news-img");
  $$("[data-jn-img]").forEach((a) => ["pointerenter", "focus"].forEach((ev) => a.addEventListener(ev, () => {
    if (nimg && a.dataset.jnImg) nimg.src = a.dataset.jnImg;
  })));
}
