// Home route: interactive specimen showcase, 3D Orbital Chronicle, cover carousel, and latest highlights.

import { ASSET_VER, getLabData, state, runtime } from "../state.js";
import {
  escapeHtml,
  safeUrl,
  resolveAsset,
  loadScriptOnce,
  formatAuthorsHtml,
  getJournalImpactBadge,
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
            <div class="hero-eyebrow" style="margin-bottom:4px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:0.08em;">
              2014 – 2026 · DATA INTELLIGENCE LAB
            </div>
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
          <div class="orbital-shell-tabs">
            ${ORBITAL_SHELLS.map(
              (s) => `
              <button type="button" class="orbital-tab ${state.orbFilterShell === s.id ? "active" : ""}" data-orb-shell="${s.id}">
                ${escapeHtml(ko ? s.labelKo : s.labelEn)}
              </button>
            `
            ).join("")}
          </div>
          <div class="orbital-view-controls">
            <button type="button" class="filter-btn ${state.orbMode === "3d" ? "active" : ""}" data-orb-mode="3d">
              ${ko ? "3D 뷰" : "3D View"}
            </button>
            <button type="button" class="filter-btn ${state.orbMode === "shells" ? "active" : ""}" data-orb-mode="shells">
              ${ko ? "연도별 링 뷰" : "Timeline Rings"}
            </button>
            <button type="button" class="filter-btn" id="orb-pause-btn">
              ${state.orbPaused ? (ko ? "재생" : "Resume") : ko ? "일시정지" : "Pause"}
            </button>
          </div>
        </div>

        <div class="orbital-grid">
          <div class="orbital-stage-card">
            <div class="orbital-canvas-wrap">
              <canvas id="orbital-canvas" aria-label="Research Chronicle Orbit 3D Hologram Canvas"></canvas>
              <canvas id="orbital-labels-canvas" class="orbital-labels-canvas" aria-hidden="true"></canvas>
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
    pauseBtn.addEventListener("click", () => {
      state.orbPaused = !state.orbPaused;
      const ko = state.lang === "ko";
      pauseBtn.textContent = state.orbPaused
        ? ko
          ? "재생"
          : "Resume"
        : ko
        ? "일시정지"
        : "Pause";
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
  const latestNews = getLabData().news.slice(0, 4);
  const flagshipNums = [91, 93, 89, 90, 84];
  const flagshipPubs = flagshipNums
    .map((num) => getLabData().publications.find((p) => p.num === num))
    .filter(Boolean);
  const pillarThumbs = {
    "01": `assets/research_p1.webp?v=${ASSET_VER}`,
    "02": `assets/research_p2.webp?v=${ASSET_VER}`,
    "03": `assets/research_p3.webp?v=${ASSET_VER}`,
    "04": `assets/research_p4.webp?v=${ASSET_VER}`
  };
  const pillarVideos = {
    "02": `assets/research_p2_sdl.mp4?v=${ASSET_VER}`
  };

  const heroSpecimens = [
    {
      idx: "01",
      tabLabel: "Li₂MnO₃",
      code: "Li₂MnO₃ · C2/m",
      title: ko ? "단사정계 Li₂MnO₃ 층상 양극재" : "Monoclinic Li₂MnO₃ Layered Cathode",
      journal: "Chem. Mater. 2024",
      tag: "First-Principles DFT",
      metric: "Space Group C2/m · 4.5 V",
      img: `assets/home_q3.webp?v=${ASSET_VER}`,
      alt: "Monoclinic Li2MnO3 layered cathode crystal structure",
      coverTitle: "Monoclinic Li2MnO3 Layered Cathode (C2/m) — Chem. Mater. 2024 (Fig. 1a)"
    },
    {
      idx: "02",
      tabLabel: "Li₆PS₅Cl",
      code: "Li₆PS₅Cl · Argyrodite",
      title: ko ? "아지로다이트 고체전해질 MLIP 동역학" : "Argyrodite Solid Electrolyte MLIP MD",
      journal: "Chem. Eng. J. 2026",
      tag: "Synthesis MD",
      metric: "10,000+ Atoms · Nanosecond Scale",
      img: `assets/home_argyrodite.webp?v=${ASSET_VER}`,
      alt: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Electrolyte (Chem. Eng. J. 2026)",
      coverTitle: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Solid Electrolyte — Chem. Eng. J. 2026"
    },
    {
      idx: "03",
      tabLabel: "Co–N₄",
      code: "Co–N₄ · Graphene",
      title: ko ? "평면형 Co–N₄ 단일원자 촉매" : "Planar Co–N₄ Single-Atom Catalyst",
      journal: "Nanoscale 2026 · Adv. Sci. 2025",
      tag: "Spin & d-Band",
      metric: "Spin-Polarized Charge Transfer",
      img: `assets/home_sac.webp?v=${ASSET_VER}`,
      alt: "Planar Co-N4 Single-Atom Catalyst on Graphene (Nanoscale 2026)",
      coverTitle: "Planar Co–N₄ Single-Atom Catalyst — Nanoscale 2026 · Adv. Sci. 2025"
    }
  ];
  const activeSpec = heroSpecimens[state.heroSpecimen] || heroSpecimens[0];
  const sc = getSiteCopy();
  const heroEyebrow = ko
    ? (getLabData().home && getLabData().home.eyebrowKo) || "부산대학교 나노에너지공학과 · DATA INTELLIGENCE LAB"
    : (getLabData().home && getLabData().home.eyebrowEn) || "PUSAN NATIONAL UNIVERSITY · NANOENERGY ENGINEERING";
  const heroTitleRaw = ko
    ? sc.heroTitleKo || "양자역학적 정밀도와\n데이터 지능의 결합"
    : sc.heroTitleEn || "Atomistic Physics Meets\nData Intelligence.";
  const heroTitleHtml = escapeHtml(heroTitleRaw).replace(/\r?\n/g, "<br>");
  const heroSubline = sc.heroSubline || "Data Intelligence Lab · Prof. Joonhee Kang";
  const awardVal = sc.awardVal || "Grand Prize";
  const awardLabel = sc.awardLabel || "2026 AI Co-Scientist Korea";
  const awardSub = ko ? sc.awardSubKo || "과기정통부 장관상 · 1위" : sc.awardSubEn || "MSIT Minister's Award · 1st";
  const curQuote = getActiveQuote();

  return `
    <!-- Band 1: Swiss Editorial Matte-Light Hero + Graphite Interactive Lattice -->
    <section class="hero-obsidian hero-editorial">
      <canvas id="hero-lattice-canvas" class="hero-lattice-canvas" aria-hidden="true"></canvas>
      <div class="container hero-obsidian-inner">
        <div class="hero-obsidian-copy">
          <div class="hero-eyebrow hero-eyebrow-dark">${escapeHtml(heroEyebrow)}</div>
          <h1 class="hero-display-title hero-display-dark">${heroTitleHtml}</h1>
          <div class="hero-subline hero-subline-dark">${escapeHtml(heroSubline)}</div>
          <p class="hero-lead hero-lead-dark">${escapeHtml(
            ko
              ? (getLabData().home && getLabData().home.introKo) ||
                "제1원리 양자 계산(DFT), 범용 머신러닝 포텐셜(MLIP), 문헌 온톨로지·가상 자율실험실(Virtual SDL)을 결합해 차세대 이차전지와 촉매·센서 소재를 발굴합니다."
              : (getLabData().home && getLabData().home.introEn) ||
                "Integrating first-principles DFT, universal machine-learning potentials (MLIP), and ontology-driven virtual self-driving laboratory workflows to discover next-generation batteries and catalysts."
          )}</p>
          <div class="hero-actions hero-actions-dark">
            <a href="#research" class="btn-primary">${ko ? "연구 분야 탐색" : "Explore Research"} &rarr;</a>
            <a href="#publications" class="btn-secondary">${ko ? "대표 논문" : "Publications"}</a>
          </div>
        </div>

        <div class="hero-showcase-deck" id="hero-showcase-deck">
          <div class="hero-deck-header">
            <div class="hero-deck-brand">
              <span id="hero-spec-idx">SPECIMEN ${escapeHtml(activeSpec.idx)} / 03</span>
            </div>
            <span class="hero-deck-tag" id="hero-spec-tag">${escapeHtml(activeSpec.tag)}</span>
          </div>

          <div class="hero-specimen-stage" id="hero-specimen-stage" data-cover-img="${escapeHtml(activeSpec.img)}" data-cover-title="${escapeHtml(activeSpec.coverTitle)}" tabindex="0" role="button" title="${ko ? "클릭해 고해상도 보기" : "Click to enlarge figure"}">
            <img id="hero-spec-img" src="${escapeHtml(activeSpec.img)}" alt="${escapeHtml(activeSpec.alt)}" decoding="async">
          </div>

          <div class="hero-spec-hud">
            <span class="hero-spec-formula" id="hero-spec-code">${escapeHtml(activeSpec.code)}</span>
            <span class="hero-spec-journal" id="hero-spec-journal">${escapeHtml(activeSpec.journal)}</span>
          </div>

          <div class="hero-spec-meta">
            <div class="hero-spec-title" id="hero-spec-title">${escapeHtml(activeSpec.title)}</div>
            <div class="hero-spec-metric" id="hero-spec-metric">${escapeHtml(activeSpec.metric)}</div>
          </div>

          <div class="hero-spec-tabs" role="tablist" aria-label="Featured atomic specimens">
            ${heroSpecimens
              .map(
                (sp, idx) => `
              <button type="button" class="hero-spec-tab ${idx === (state.heroSpecimen || 0) ? "active" : ""}" data-hero-tab="${idx}" role="tab" aria-selected="${idx === (state.heroSpecimen || 0)}">
                <span class="hero-tab-idx">${sp.idx}</span>
                <span class="hero-tab-name">${escapeHtml(sp.tabLabel || sp.code)}</span>
              </button>`
              )
              .join("")}
          </div>

          <a href="#software" class="hero-software-link">
            <span class="hero-sw-left">
              <img src="assets/atmos_logo.webp?v=${ASSET_VER}" alt="ATMOS" class="hero-sw-mini-icon">
              <span>${ko ? "ATMOS 렌더링 · 오픈소스 원자구조 스튜디오" : "Rendered with ATMOS · Atomic Modeling Studio"}</span>
            </span>
            <span class="hero-sw-cta">${ko ? "소프트웨어 보기" : "Open ATMOS"} &rarr;</span>
          </a>
        </div>
      </div>

      <!-- Integrated 4-Column Hairline Scholarly Metrics Dock -->
      <div class="hero-metrics-dock">
        <div class="container">
          <div class="metrics-grid metrics-grid-dark">
            <div class="metric-cell">
              <div class="metric-val">${state.scholarMetrics.works}+</div>
              <div class="metric-label">${ko ? "SCI 학술 논문" : "SCI Publications"}</div>
              <div class="metric-sub">${ko ? "2014–2026 심사 논문" : "Peer-reviewed articles"}</div>
            </div>
            <div class="metric-cell">
              <div class="metric-val" data-metric="citations">${state.scholarMetrics.citations.toLocaleString()}+</div>
              <div class="metric-label">${ko ? "누적 피인용 수" : "Total Citations"}</div>
              <div class="metric-sub">OpenAlex Live · A5019907897</div>
            </div>
            <div class="metric-cell">
              <div class="metric-val" data-metric="hindex">${state.scholarMetrics.hIndex}</div>
              <div class="metric-label">h-index</div>
              <div class="metric-sub">OpenAlex Scholarly Impact</div>
            </div>
            <div class="metric-cell metric-cell-award">
              <div class="metric-val">${escapeHtml(awardVal)}</div>
              <div class="metric-label">${escapeHtml(awardLabel)}</div>
              <div class="metric-sub">${escapeHtml(awardSub)}</div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Band 3: Four Core Research Pillars (01-04) -->
    <section class="home-pillars-section reveal-on-scroll">
      <div class="container">
        <div class="band-header">
          <div>
            <div class="band-eyebrow">${ko ? "연구 아키텍처 · 01–04" : "RESEARCH ARCHITECTURE · 01–04"}</div>
            <h2 class="band-title">${ko ? "네 가지 핵심 연구 축" : "Four Core Research Pillars"}</h2>
          </div>
          <a href="#research" class="band-link">${ko ? "전체 연구 및 궤적 보기" : "Full Research & Orbit"} &rarr;</a>
        </div>
        <div class="pillars-grid">
          ${getLabData().researchAreas
            .map(
              (r) => {
                const pTitle = ko ? r.titleKo || r.title : r.title;
                const pThumb = resolveAsset(r.image || pillarThumbs[r.num] || `assets/research_p1.webp?v=${ASSET_VER}`);
                const pVideo = r.video ? resolveAsset(r.video) : pillarVideos[r.num] ? resolveAsset(pillarVideos[r.num]) : "";
                return `
            <a href="#research" class="pillar-card">
              <div>
                <div class="pillar-idx">0${Number(r.num)}</div>
                <div class="pillar-title">${escapeHtml(pTitle)}</div>
                <p class="pillar-desc">${escapeHtml(ko ? r.shortDescKo || r.shortDesc : r.shortDesc)}</p>
              </div>
              ${
                pVideo
                  ? `<video class="pillar-fig" src="${escapeHtml(pVideo)}" poster="${escapeHtml(pThumb)}" autoplay loop muted playsinline preload="auto" aria-label="${escapeHtml(pTitle)}"></video>`
                  : `<img class="pillar-fig" src="${escapeHtml(pThumb)}" alt="${escapeHtml(pTitle)}" loading="lazy" decoding="async">`
              }
            </a>
          `;
              }
            )
            .join("")}
        </div>
      </div>
    </section>

    <!-- Band 4: Single Matte Deep-Charcoal Anchor — Journal Covers Gallery -->
    <section class="obsidian-band covers-gallery-band reveal-on-scroll">
      <div class="container">
        <div class="band-header">
          <div>
            <div class="obsidian-eyebrow">SELECTED JOURNAL COVERS · ${getLabData().covers.length} ISSUES</div>
            <h2 class="obsidian-title">${ko ? "선정 저널 표지" : "Selected Journal Covers"}</h2>
          </div>
          <a href="#publications" class="obsidian-more">${ko ? `전체 ${state.scholarMetrics.works}편 논문 보기` : "All Publications"} &rarr;</a>
        </div>

        ${renderCoverCarouselHtml(true)}
      </div>
    </section>

    <!-- Band 4b: Recent Highlighted Works (Matte-Light Swiss Editorial Index) -->
    <section class="flagship-pubs-section reveal-on-scroll">
      <div class="container">
        <div class="band-header">
          <div>
            <div class="band-eyebrow">RECENT HIGHLIGHTS · 2026</div>
            <h2 class="band-title">${ko ? "주요 최신 논문" : "Recent Highlighted Works"}</h2>
          </div>
          <a href="#publications" class="band-link">${ko ? "전체 목록" : "View All"} &rarr;</a>
        </div>
        <div class="flagship-pubs-list">
          ${flagshipPubs
            .map(
              (p) => `
            <div class="flagship-pub-row">
              <div class="flagship-pub-num">#${p.num}</div>
              <div>
                <div class="flagship-pub-title">${escapeHtml(p.title)}</div>
                <div class="flagship-pub-authors">${formatAuthorsHtml(p.authors)}</div>
                <div class="flagship-pub-journal">
                  <em>${escapeHtml(p.journal)}</em> (${p.year})
                  ${getJournalImpactBadge(p.journal)}
                  ${p.status && p.link && safeUrl(p.link) !== "#" ? `<span class="flagship-pub-badge">${escapeHtml(p.status)}</span>` : ""}
                </div>
              </div>
              ${
                p.link && safeUrl(p.link) !== "#"
                  ? `<a class="flagship-pub-link" href="${escapeHtml(safeUrl(p.link))}" target="_blank" rel="noopener noreferrer">DOI &nearr;</a>`
                  : `<span class="flagship-pub-link" style="opacity:0.65;cursor:default;">${escapeHtml(p.status || "Accepted")}</span>`
              }
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    </section>

    <!-- Band 5: Interactive Lab Platforms + Quote Manifesto + News & Open Positions -->
    <section class="interactive-band reveal-on-scroll">
      <div class="container">
        <div class="interactive-callout-grid">
          <a href="#research" class="callout-card light">
            <div>
              <div class="callout-eyebrow">INTERACTIVE VISUALIZATION · 2014–2026</div>
              <div class="callout-title">Research Chronicle Orbit</div>
              <p class="callout-desc">${
                ko
                  ? "제1원리 DFT에서 촉매·배터리 계면, 단일원자 촉매, LLM 온톨로지와 범용 MLIP까지 연구실 12년의 진화를 3D 양자 오비탈로 탐색하세요."
                  : "Explore how DI Lab evolved from first-principles DFT to catalysis, batteries, RAG ontologies, and universal MLIPs in a real-time 3D quantum orbit."
              }</p>
            </div>
            <div class="callout-cta">${ko ? "오비탈 탐색하기" : "Open Research Orbit"} &rarr;</div>
          </a>

          <a href="#playground" class="callout-card light">
            <div>
              <div class="callout-eyebrow">3D DIGITAL TWIN · ROOM 101</div>
              <div class="callout-title">Superliminal Meta Laboratory</div>
              <p class="callout-desc">${
                ko
                  ? "부산대 삼성산학협력관 101호 연구실과 지식그래프·자율합성 로봇팔·AI 배터리 체험존을 1인칭·3인칭 3D 공간에서 직접 체험하세요."
                  : "Step inside our Room 101 digital-twin corridor featuring Knowledge Graph, Cobot Synth, LMO, SAC, and AI Battery interactive stations."
              }</p>
            </div>
            <div class="callout-cta">${ko ? "3D 연구실 입장" : "Enter Virtual Lab"} &rarr;</div>
          </a>
        </div>
      </div>
    </section>

    <div class="quote-strip">
      <div class="container quote-strip-inner">
        <span class="quote-text">&ldquo;${escapeHtml(ko ? curQuote.ko : curQuote.en)}&rdquo;</span>
        <span class="quote-author">&mdash; ${escapeHtml(curQuote.author)}</span>
      </div>
    </div>

    <section class="section reveal-on-scroll" style="padding-top:20px;">
      <div class="container two-col">
        <div class="home-news-panel">
          <div class="band-header" style="margin-bottom:20px;">
            <div>
              <div class="band-eyebrow">${ko ? "연구실 소식 · 수상 및 과제" : "UPDATES · AWARDS & GRANTS"}</div>
              <h2 class="band-title" style="font-size:26px;">${ko ? "최근 소식" : "Recent News"}</h2>
            </div>
            <a href="#news" class="band-link">${ko ? "전체 소식" : "All news"} &rarr;</a>
          </div>
          <ul class="news-mini-list">
            ${latestNews
              .map(
                (n) => `
              <li class="news-mini-item">
                <div class="news-mini-meta">${escapeHtml(n.date)} · ${escapeHtml(ko ? n.agency : n.agencyEn || n.agency)}</div>
                <div class="news-mini-title">${escapeHtml(ko ? n.title : n.titleEn || n.title)}</div>
              </li>
            `
              )
              .join("")}
          </ul>
        </div>

        <div class="open-box">
          <div class="band-eyebrow" style="margin-bottom:8px;">JOIN OUR GROUP</div>
          <h3>Open Positions</h3>
          <p>${escapeHtml(ko ? getLabData().home.openPositionsKo : getLabData().home.openPositionsEn)}</p>
          <div class="open-contact">
            <div><strong>Contact:</strong> <span class="mono">${escapeHtml(getLabData().pi.email)}</span></div>
            <div style="margin-top:8px;"><a href="#location">${ko ? "오시는 길 및 지원 안내" : "Location & How to Contact"} &rarr;</a></div>
          </div>
        </div>
      </div>
    </section>
  `;
}

export function initHeroInteractiveShowcase() {
  if (runtime.heroCleanupFn) {
    runtime.heroCleanupFn();
    runtime.heroCleanupFn = null;
  }
  const heroCanvas = document.getElementById("hero-lattice-canvas");

  const tabBtns = Array.from(document.querySelectorAll("[data-hero-tab]"));
  const stageEl = document.getElementById("hero-specimen-stage");
  if (tabBtns.length && stageEl) {
    const ko = state.lang === "ko";
    const specs = [
      {
        code: "Li₂MnO₃ · C2/m",
        title: ko ? "단사정계 Li₂MnO₃ 층상 양극재" : "Monoclinic Li₂MnO₃ Layered Cathode",
        journal: "Chem. Mater. 2024",
        tag: "First-Principles DFT",
        metric: "Space Group C2/m · 4.5 V",
        img: `assets/home_q3.webp?v=${ASSET_VER}`,
        alt: "Monoclinic Li2MnO3 layered cathode crystal structure",
        coverTitle: "Monoclinic Li2MnO3 Layered Cathode (C2/m) — Chem. Mater. 2024 (Fig. 1a)"
      },
      {
        code: "Li₆PS₅Cl · Argyrodite",
        title: ko ? "아지로다이트 고체전해질 MLIP 동역학" : "Argyrodite Solid Electrolyte MLIP MD",
        journal: "Chem. Eng. J. 2026",
        tag: "Synthesis MD",
        metric: "10,000+ Atoms · Nanosecond Scale",
        img: `assets/home_argyrodite.webp?v=${ASSET_VER}`,
        alt: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Electrolyte (Chem. Eng. J. 2026)",
        coverTitle: "MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Solid Electrolyte — Chem. Eng. J. 2026"
      },
      {
        code: "Co–N₄ · Graphene",
        title: ko ? "평면형 Co–N₄ 단일원자 촉매" : "Planar Co–N₄ Single-Atom Catalyst",
        journal: "Nanoscale 2026 · Adv. Sci. 2025",
        tag: "Spin & d-Band",
        metric: "Spin-Polarized Charge Transfer",
        img: `assets/home_sac.webp?v=${ASSET_VER}`,
        alt: "Planar Co-N4 Single-Atom Catalyst on Graphene (Nanoscale 2026)",
        coverTitle: "Planar Co–N₄ Single-Atom Catalyst — Nanoscale 2026 · Adv. Sci. 2025"
      }
    ];
    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-hero-tab")) || 0;
        const sp = specs[idx] || specs[0];
        state.heroSpecimen = idx;
        tabBtns.forEach((b, i) => {
          b.classList.toggle("active", i === idx);
          b.setAttribute("aria-selected", String(i === idx));
        });
        const imgEl = document.getElementById("hero-spec-img");
        const codeEl = document.getElementById("hero-spec-code");
        const jEl = document.getElementById("hero-spec-journal");
        const tEl = document.getElementById("hero-spec-title");
        const mEl = document.getElementById("hero-spec-metric");
        const tagEl = document.getElementById("hero-spec-tag");
        const idxEl = document.getElementById("hero-spec-idx");
        if (idxEl) idxEl.textContent = `SPECIMEN 0${idx + 1} / 03`;
        if (imgEl) {
          imgEl.src = sp.img;
          imgEl.alt = sp.alt;
        }
        if (codeEl) codeEl.textContent = sp.code;
        if (jEl) jEl.textContent = sp.journal;
        if (tEl) tEl.textContent = sp.title;
        if (mEl) mEl.textContent = sp.metric;
        if (tagEl) tagEl.textContent = sp.tag;
        stageEl.setAttribute("data-cover-img", sp.img);
        stageEl.setAttribute("data-cover-title", sp.coverTitle);
      });
    });
  }

  const prefetchSlides = () => {
    [`assets/home_argyrodite.webp?v=${ASSET_VER}`, `assets/home_sac.webp?v=${ASSET_VER}`].forEach((src) => {
      const pre = new Image();
      pre.src = src;
    });
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(prefetchSlides, { timeout: 2500 });
  } else {
    setTimeout(prefetchSlides, 1200);
  }

  if (!heroCanvas) return;
  const ctx = heroCanvas.getContext("2d");
  if (!ctx) return;

  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let rafId = 0;
  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let isHeroVisible = true;
  const pointer = { x: -9999, y: -9999, active: false };

  const nodes = [];
  const buildNodes = () => {
    nodes.length = 0;
    const count = width < 700 ? 28 : 48;
    for (let i = 0; i < count; i++) {
      nodes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.24,
        vy: (Math.random() - 0.5) * 0.24,
        r: 1.3 + Math.random() * 1.5,
        tone: i % 5 === 0 ? "#5b9bd5" : i % 3 === 0 ? "#8da9c4" : "#4b6482"
      });
    }
  };

  const drawFrame = (advance) => {
    ctx.clearRect(0, 0, width, height);
    if (advance) {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > width) n.vx *= -1;
        if (n.y < 0 || n.y > height) n.vy *= -1;
        n.x = Math.max(0, Math.min(width, n.x));
        n.y = Math.max(0, Math.min(height, n.y));
      }
    }

    const maxDist = 152;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < maxDist * maxDist) {
          const alpha = (1 - Math.sqrt(d2) / maxDist) * 0.16;
          ctx.strokeStyle = `rgba(148, 178, 212, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      if (pointer.active) {
        const dx = a.x - pointer.x;
        const dy = a.y - pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 190) {
          const ratio = 1 - dist / 190;
          const alpha = ratio * 0.36;
          ctx.strokeStyle = `rgba(91, 155, 213, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 1.05;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const nearCursor = pointer.active && Math.hypot(n.x - pointer.x, n.y - pointer.y) < 190;
      ctx.fillStyle = nearCursor ? "#7eb3e0" : n.tone;
      ctx.globalAlpha = nearCursor ? 0.82 : 0.48;
      ctx.beginPath();
      ctx.arc(n.x, n.y, nearCursor ? n.r + 0.55 : n.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const resize = () => {
    const rect = heroCanvas.parentElement ? heroCanvas.parentElement.getBoundingClientRect() : heroCanvas.getBoundingClientRect();
    width = Math.max(320, Math.round(rect.width));
    height = Math.max(260, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    heroCanvas.width = width * dpr;
    heroCanvas.height = height * dpr;
    heroCanvas.style.width = `${width}px`;
    heroCanvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!nodes.length) buildNodes();
    if (prefersReducedMotion) drawFrame(false);
  };
  resize();

  const onMove = (e) => {
    const rect = heroCanvas.getBoundingClientRect();
    pointer.x = e.clientX - rect.left;
    pointer.y = e.clientY - rect.top;
    pointer.active = true;
  };
  const onLeave = () => {
    pointer.active = false;
  };
  const heroSection = heroCanvas.closest(".hero-obsidian");
  if (heroSection) {
    heroSection.addEventListener("pointermove", onMove);
    heroSection.addEventListener("pointerleave", onLeave);
  }
  window.addEventListener("resize", resize);

  const tick = () => {
    rafId = 0;
    if (prefersReducedMotion || document.hidden || !isHeroVisible) return;
    drawFrame(true);
    rafId = window.requestAnimationFrame(tick);
  };

  const resumeHeroLoop = () => {
    if (!prefersReducedMotion && !document.hidden && isHeroVisible && !rafId) {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  let heroIo = null;
  if (typeof IntersectionObserver === "function" && heroSection) {
    heroIo = new IntersectionObserver(
      (entries) => {
        isHeroVisible = Boolean(entries[0] && entries[0].isIntersecting);
        if (isHeroVisible) resumeHeroLoop();
        else if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.02 }
    );
    heroIo.observe(heroSection);
  }

  const onHeroVisibility = () => {
    if (!document.hidden && isHeroVisible) resumeHeroLoop();
    else if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };
  document.addEventListener("visibilitychange", onHeroVisibility);

  if (prefersReducedMotion) drawFrame(false);
  else resumeHeroLoop();

  runtime.heroCleanupFn = () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;
    if (heroIo) heroIo.disconnect();
    document.removeEventListener("visibilitychange", onHeroVisibility);
    window.removeEventListener("resize", resize);
    if (heroSection) {
      heroSection.removeEventListener("pointermove", onMove);
      heroSection.removeEventListener("pointerleave", onLeave);
    }
  };
}
