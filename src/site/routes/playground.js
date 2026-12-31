// Playground route: game hub, MetaLab 3D (superliminal), Proctor Sprint, and YHIH launcher/HUD.

import { ASSET_VER, getLabData, state, runtime } from "../state.js";
import {
  escapeHtml,
  resolveAsset,
  loadScriptOnce,
  renderLikeButtonHtml,
  hasMembersHubBottomNav,
  openLightbox
} from "../util.js";
import { getPageDesc } from "../i18n.js";

export function showStampToast(msg, isComplete) {
  const el = document.getElementById("pg-stamp-toast");
  if (!el || !msg) return;
  el.textContent = msg;
  el.className = `pg-stamp-toast show${isComplete ? " complete" : ""}`;
  if (runtime.stampToastTimer) clearTimeout(runtime.stampToastTimer);
  runtime.stampToastTimer = setTimeout(() => {
    runtime.stampToastTimer = null;
    if (el) el.classList.remove("show");
  }, isComplete ? 3600 : 2400);
}

export function markZoneVisited(id, silent) {
  const RESEARCH_ZONES = ["kg", "robot", "aibat", "lime", "lmo", "sac", "hpc"];
  if (!RESEARCH_ZONES.includes(id)) return false;
  if (!state.pgVisitedZones.includes(id)) {
    state.pgVisitedZones = state.pgVisitedZones.concat(id);
    const ko = state.lang === "ko";
    const n = state.pgVisitedZones.length;
    const pill = document.getElementById("pg-explore-pill");
    if (pill) {
      pill.textContent = ko ? `스탬프 ${n}/7` : `Stamps ${n}/7`;
      pill.classList.toggle("complete", n >= 7);
    }
    const chip = document.querySelector(`[data-pg-tp="${id}"]`);
    if (chip) chip.classList.add("visited");
    if (!silent) {
      const st = PG_STATIONS.find((s) => s.id === id);
      const zoneName = st ? (ko ? st.shortKo : st.shortEn) : id.toUpperCase();
      if (n >= 7) {
        showStampToast(
          ko ? "DI Lab 7/7 스탬프 완주! 설정에서 상공 디오라마 뷰를 즐겨보세요." : "7/7 Lab Stamps Complete! Try Diorama Overview in Settings.",
          true
        );
      } else {
        showStampToast(
          ko ? `스탬프 획득 · ${zoneName} (${n}/7)` : `Stamp Collected · ${zoneName} (${n}/7)`,
          false
        );
      }
    }
    return true;
  }
  return false;
}

export function syncPlaygroundHudTranslations() {
  const ko = state.lang === "ko";
  const setTxt = (id, t) => {
    const el = document.getElementById(id);
    if (el) el.textContent = t;
  };
  const exitBtn = document.getElementById("pg-back-to-hub");
  if (exitBtn) exitBtn.innerHTML = `&larr; ${ko ? "나가기" : "Exit"}`;
  const pill = document.getElementById("pg-explore-pill");
  if (pill) pill.textContent = ko ? `스탬프 ${state.pgVisitedZones.length}/7` : `Stamps ${state.pgVisitedZones.length}/7`;
  setTxt("pg-fp-toggle", ko ? "1인칭으로 복귀" : "Return to 1st-Person");
  setTxt("pg-meta-settings-btn", ko ? "설정 ▾" : "Settings ▾");
  setTxt("pg-booth-edit-btn", ko ? "부스 꾸미기(B)" : "Decorate(B)");
  setTxt("pg-interact-btn", ko ? "상호작용(E)" : "Interact(E)");
  setTxt(
    "pg-fs-btn",
    document.fullscreenElement ? (ko ? "창모드" : "Windowed") : (ko ? "전체화면" : "Fullscreen")
  );
  if (typeof window.__pgSyncLang === "function") {
    try { window.__pgSyncLang(); } catch (_) {}
  }
  document.querySelectorAll("[data-pg-tp]").forEach((btn) => {
    const s = PG_STATIONS.find((st) => st.id === btn.getAttribute("data-pg-tp"));
    if (s) btn.textContent = ko ? s.shortKo : s.shortEn;
  });
  const drawerBtn = document.getElementById("pg-drawer-toggle");
  if (drawerBtn) drawerBtn.innerHTML = `<span>[Tab]</span> ${ko ? "연구실 HUD" : "Lab HUD"}`;
  setTxt("pg-whistle-btn", ko ? "호루라기(R)" : "Whistle(R)");
  setTxt("pg-throw-btn", ko ? "던지기(F)" : "Throw(F)");
  setTxt("pg-drop-btn", ko ? "내려놓기(Q)" : "Drop(Q)");
  const hints = document.querySelector(".pg-key-hints");
  if (hints) {
    hints.innerHTML = ko
      ? "<kbd>WASD</kbd> 이동 · <kbd>Shift</kbd> 질주 · <kbd>Space</kbd> 점프 · <kbd>E</kbd>/<kbd>Click</kbd> 상호작용 · <kbd>B</kbd> 부스 꾸미기 · <kbd>Tab</kbd> HUD"
      : "<kbd>WASD</kbd> Move · <kbd>Shift</kbd> Sprint · <kbd>Space</kbd> Jump · <kbd>E</kbd>/<kbd>Click</kbd> Interact · <kbd>B</kbd> Decorate · <kbd>Tab</kbd> HUD";
  }
  setTxt("pg-dream-speaker", ko ? "강준희 교수님" : "Prof. Joonhee Kang");
  setTxt("pg-dream-question", ko ? "“정말 꿈에서 깨고 싶어?”" : "“Do you really want to wake up from the dream?”");
  setTxt(
    "pg-dream-sub",
    ko
      ? "‘네’를 선택하면 현재 시점을 종료하고 3인칭 상공 전체뷰로 전환합니다."
      : "Choose ‘Yes’ to switch into the 3rd-person overhead whole-lab view."
  );
  setTxt("pg-dream-yes", ko ? "네" : "Yes");
  setTxt("pg-dream-no", ko ? "아니오" : "No");
  refreshPlaygroundPanelOnly();
}

export function formatGameThumb(rawThumb) {
  const t = String(rawThumb || "").trim();
  if (!t) return "";
  if (/^(?:https?:|data:|blob:)/i.test(t) || t.includes("?")) return t;
  return `${t}?v=${ASSET_VER}`;
}

export function safeLocalEntryPath(rawPath, fallback) {
  const raw = String(rawPath || "").trim();
  if (!raw || raw.includes("\\")) return fallback;
  const p = raw.replace(/^\/+/, "");
  const pathPart = p.split(/[?#]/)[0];
  if (!p || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw) || pathPart.split("/").includes("..")) {
    return fallback;
  }
  return p;
}

export function parseGameOrder(v) {
  return v !== "" && v != null && Number.isFinite(Number(v)) ? Number(v) : 999;
}

// Playground games plugin registry (driven by Lazy Tier content/games.json)
export function getPlaygroundGames() {
  const raw = Array.isArray(getLabData().games) ? getLabData().games : [];
  return raw
    .filter((g) => g && g.id && g.enabled !== false)
    .slice()
    .sort((a, b) => parseGameOrder(a.order) - parseGameOrder(b.order))
    .map((g) =>
      Object.assign({}, g, {
        thumb: formatGameThumb(g.thumb),
        tagsEn: Array.isArray(g.tagsEn) ? g.tagsEn : [],
        tagsKo: Array.isArray(g.tagsKo) ? g.tagsKo : [],
        playable: g.playable !== false
      })
    );
}

// Corridor progression from Hangar Door (+14.2) -> North Innermost Core (-20.4)
// 6 Interactive Research Experience Zones + Innermost PI Office (Dream Exit)
export const PG_STATIONS = [
  {
    id: "kg",
    gx: 10.4,
    gy: 14.6,
    shortEn: "01 Knowledge Graph",
    shortKo: "01 지식그래프",
    eyebrowEn: "Zone 01 · Gaheun · Bokyeong · Hyeon Ji · Hyeok Jin · Sohyun",
    eyebrowKo: "체험존 01 · 신가흔 · 김보경 · 신현지 · 서혁진 · 석소현",
    titleEn: "Materials Knowledge Graph & Ontology Hub",
    titleKo: "소재 지식그래프 & 온톨로지 체험존",
    descEn: "Structures tens of thousands of materials papers into interconnected (Composition)–[Synthesis]–(Property) knowledge graphs for AI-guided discovery.",
    descKo: "수만 편의 문헌에서 추출한 조성·합성조건·결정구조·물성 관계를 3차원 지식그래프 온톨로지로 연결하고 탐색하는 구역입니다.",
    accent: "#005a9c"
  },
  {
    id: "robot",
    gx: 1.6,
    gy: 12.6,
    shortEn: "02 Robot Arm",
    shortKo: "02 로봇팔",
    eyebrowEn: "Zone 02 · Chaeyun Jin",
    eyebrowKo: "체험존 02 · 진채윤",
    titleEn: "6-Axis Autonomous Synthesis Robotic Arm",
    titleKo: "6축 자율합성 로봇팔 체험존",
    descEn: "Closed-loop 6-axis cobot station executing automated precursor weighing, vial handling, and solid-state synthesis protocols.",
    descKo: "AI가 제안한 최적 합성 레시피에 따라 전구체 바이알 피킹·혼합·분주를 자동으로 수행하는 6축 협동 로봇팔 구역입니다.",
    accent: "#ea580c"
  },
  {
    id: "aibat",
    gx: 10.4,
    gy: 11.2,
    shortEn: "03 AI Battery ML",
    shortKo: "03 AI 배터리성능예측",
    eyebrowEn: "Zone 03 · Seongho Lee",
    eyebrowKo: "체험존 03 · 이성호",
    titleEn: "AI Battery Cycle-Life & Performance Predictor",
    titleKo: "AI 배터리 수명 · 성능 예측 체험존",
    descEn: "Predicts long-term SoH degradation trajectories, rate capability, and remaining useful life across diverse electrode chemistries from early-cycle signatures.",
    descKo: "초기 충방전 전압·미분용량 특징량만으로 다양한 전극 소재의 장기 수명(SoH)과 고율 성능을 예측하는 AI 모델 체험 구역입니다.",
    accent: "#b45309"
  },
  {
    id: "lime",
    gx: 1.6,
    gy: 9.2,
    shortEn: "04 Li-Metal Electrolyte",
    shortKo: "04 리튬메탈 액체전해질",
    eyebrowEn: "Zone 04 · Un Hwan Lee",
    eyebrowKo: "체험존 04 · 이운환",
    titleEn: "Li-Metal Anode & Liquid Electrolyte Solvation Lab",
    titleKo: "리튬메탈 음극 · 액체 전해질 체험존",
    descEn: "Designs localized high-concentration electrolytes (LHCE) and dielectric-guided solvation sheaths to form inorganic LiF-rich SEI and suppress Li dendrites.",
    descKo: "리튬메탈 음극 계면에서 음이온 중심 용매화 구조(AGG/CIP)를 제어해 무기물 풍부 LiF SEI를 형성하고 수지상 성장을 억제하는 액체 전해질 설계 구역입니다.",
    accent: "#0284c7"
  },
  {
    id: "lmo",
    gx: 10.3,
    gy: 7.2,
    shortEn: "05 LMO Cathode",
    shortKo: "05 LMO 양극재",
    eyebrowEn: "Zone 05 · Mu Geun Son",
    eyebrowKo: "체험존 05 · 손무근",
    titleEn: "Monoclinic Li2MnO3 Layered Cathode Hologram",
    titleKo: "리튬 과잉 LMO 양극재 체험존",
    descEn: "Investigates monoclinic C2/m honeycomb ordering, local MnO6 octahedral strain, and Li-ion hopping barriers in high-capacity Li-rich cathodes.",
    descKo: "고용량 리튬 과잉 층상계 양극재의 국소 격자 변형에 따른 리튬 이온 확산 장벽과 산소 레독스 안정성을 3D 홀로그램으로 체험합니다.",
    accent: "#9b148e"
  },
  {
    id: "sac",
    gx: 10.3,
    gy: 4.4,
    shortEn: "06 SAC Catalyst",
    shortKo: "06 SAC 단원자촉매",
    eyebrowEn: "Zone 06 · Soyun Lee",
    eyebrowKo: "체험존 06 · 이소윤",
    titleEn: "M–N4 Single-Atom Catalyst Spin & Strain Lab",
    titleKo: "단일원자 촉매 스핀·변형 체험존",
    descEn: "Controls local graphene strain and 3d spin states on planar Co–N4 and Mn–N4 single-atom active centers to break OER/ORR scaling limits.",
    descKo: "그래핀 지지체 위 단일원자 활성점의 국소 변형과 스핀 상태를 정밀 제어해 산소 환원·발생 과전압을 낮추는 촉매 체험 구역입니다.",
    accent: "#7c3aed"
  },
  {
    id: "hpc",
    gx: 2.1,
    gy: 5.0,
    shortEn: "07 HPC Cluster",
    shortKo: "07 HPC 클러스터",
    eyebrowEn: "Zone 07 · Huiyeol Lee · Supercomputer Bay",
    eyebrowKo: "체험존 07 · 이희열 · 슈퍼컴퓨터 클러스터",
    titleEn: "SLURM Supercomputer & Job Submission Console",
    titleKo: "HPC 슈퍼컴퓨터 · SLURM 잡 제출 체험존",
    descEn: "High-performance CPU & GPU compute cluster running VASP first-principles DFT, KANG-D3 dispersion benchmarks, and MLIP molecular dynamics via SLURM sbatch.",
    descKo: "고성능 CPU·GPU 연산 노드에 SLURM sbatch 스크립트로 VASP 제일원리 계산, KANG-D3 분산 보정, 대규모 MLIP 분자동역학 잡을 직접 제출하고 모니터링하는 구역입니다.",
    accent: "#0369a1"
  },
  {
    id: "pi",
    gx: 6.0,
    gy: -0.2,
    shortEn: "08 PI Office",
    shortKo: "08 교수실",
    eyebrowEn: "Innermost Core · Prof. Joonhee Kang",
    eyebrowKo: "복도 최심부 · 강준희 교수님",
    titleEn: "Prof. Joonhee Kang's Office",
    titleKo: "강준희 교수 연구실",
    descEn: "Walk up to Prof. Kang at the end of the corridor and click directly on him to talk and wake up from the dream.",
    descKo: "복도 가장 안쪽으로 걸어가 강준희 교수님 캐릭터를 직접 클릭해 말을 걸면 꿈에서 깨어날지 선택할 수 있습니다.",
    accent: "#0f2942"
  }
];

export const PG_NPCS = [
  {
    name: "Prof. Kang",
    nameKo: "강준희 교수님",
    role: "PI",
    topic: "pi",
    gx: 8.1,
    gy: 0.3,
    face: `assets/face_uv_01.jpg?v=${ASSET_VER}`,
    color: "#0f2942",
    quotesKo: ["어서 와! 가까이 와서 말을 걸어 보렴", "연구실 체험존은 다 둘러봤니?", "꿈에서 깨어나고 싶다면 나에게 말을 걸어!"],
    quotes: ["Welcome! Come closer and click me to talk", "Did you explore all seven research zones?", "Talk to me whenever you want to wake up!"]
  },
  // 01 Knowledge Graph (신가흔, 김보경, 신현지, 서혁진, 석소현)
  {
    name: "Gaheun",
    nameKo: "신가흔",
    role: "Lab Head",
    topic: "kg",
    gx: 8.8,
    gy: 15.6,
    face: `assets/face_uv_06.jpg?v=${ASSET_VER}`,
    color: "#1d4ed8",
    quotesKo: ["지식그래프 온톨로지 동기화 완료!", "논문 이만 편에서 합성 경로 추출 중!"],
    quotes: ["Knowledge Graph ontology synced!", "Mining synthesis routes from 24k papers!"]
  },
  {
    name: "Bokyeong",
    nameKo: "김보경",
    role: "B.S./M.S.",
    topic: "kg",
    gx: 8.8,
    gy: 14.6,
    face: `assets/face_uv_10.jpg?v=${ASSET_VER}`,
    color: "#0284c7",
    quotesKo: ["소재 물성 지식그래프 검증 완료!", "온톨로지 스키마 정확도 구십구 퍼센트!"],
    quotes: ["Material-property KG triples verified!", "Ontology schema precision 99%!"]
  },
  {
    name: "Hyeon Ji",
    nameKo: "신현지",
    role: "M.S./Ph.D.",
    topic: "kg",
    gx: 8.8,
    gy: 13.6,
    face: `assets/face_uv_05.jpg?v=${ASSET_VER}`,
    color: "#1d4ed8",
    quotesKo: ["전고체 전해질 지식그래프 탐색 중!", "조성별 이온전도도 관계가 한눈에 보여요!"],
    quotes: ["Exploring solid-electrolyte KG nodes!", "Conductivity correlations mapped!"]
  },
  {
    name: "Hyeok Jin",
    nameKo: "서혁진",
    role: "B.S.",
    topic: "kg",
    gx: 10.6,
    gy: 16.0,
    face: `assets/face_uv_13.jpg?v=${ASSET_VER}`,
    color: "#0d9488",
    quotesKo: ["문헌 텍스트 개체 자동 태깅 중!", "지식그래프 노드 만 이천 개 돌파!"],
    quotes: ["Auto-tagging crystal entities!", "Over 12,400 KG nodes connected!"]
  },
  {
    name: "Sohyun",
    nameKo: "석소현",
    role: "B.S.",
    topic: "kg",
    gx: 10.6,
    gy: 13.2,
    face: `assets/face_uv_12.jpg?v=${ASSET_VER}`,
    color: "#0d9488",
    quotesKo: ["지식그래프 체험존에 오신 걸 환영해요!", "우측 패널에서 그래프 탐색을 해보세요!"],
    quotes: ["Welcome to the Knowledge Graph hub!", "Try exploring triples in the side panel!"]
  },
  // 02 Robot Arm (진채윤)
  {
    name: "Chaeyun",
    nameKo: "진채윤",
    role: "B.S.",
    topic: "robot",
    gx: 3.1,
    gy: 12.6,
    face: `assets/face_uv_14.jpg?v=${ASSET_VER}`,
    color: "#ea580c",
    quotesKo: ["육축 자율합성 로봇팔 가동 중!", "전구체 바이알 자동 배합 준비 완료!"],
    quotes: ["6-axis auto-synth cobot active!", "Precursor vial batch ready!"]
  },
  // 03 AI Battery Performance Prediction (이성호)
  {
    name: "Seongho",
    nameKo: "이성호",
    role: "B.S./M.S.",
    topic: "aibat",
    gx: 8.8,
    gy: 11.2,
    face: `assets/face_uv_09.jpg?v=${ASSET_VER}`,
    color: "#b45309",
    quotesKo: ["배터리 수명 예측 모델 가동 중!", "초기 사이클만으로 열화 곡선을 예측해요!"],
    quotes: ["AI battery life predictor running!", "Predicting SoH from early cycles!"]
  },
  // 04 Li-Metal Anode Liquid Electrolyte (이운환)
  {
    name: "Un Hwan",
    nameKo: "이운환",
    role: "M.S./Ph.D.",
    topic: "lime",
    gx: 3.1,
    gy: 9.2,
    face: `assets/face_uv_07.jpg?v=${ASSET_VER}`,
    color: "#0284c7",
    quotesKo: ["리튬메탈 음극 용매화 구조 제어 중!", "무기물 풍부 계면층으로 수지상 억제!"],
    quotes: ["Tuning LHCE Li+ solvation sheath!", "LiF-rich SEI suppresses dendrites!"]
  },
  // 05 LMO (손무근)
  {
    name: "Mu Geun",
    nameKo: "손무근",
    role: "M.S./Ph.D.",
    topic: "lmo",
    gx: 8.7,
    gy: 7.2,
    face: `assets/face_uv_04.jpg?v=${ASSET_VER}`,
    color: "#4f46e5",
    quotesKo: ["단사정계 양극재 격자변형 분석 중!", "리튬 이온 확산 장벽을 낮추고 있어요!"],
    quotes: ["Analyzing C2/m Li2MnO3 lattice strain!", "Lowering Li+ hopping barriers!"]
  },
  // 06 SAC (이소윤)
  {
    name: "Soyun",
    nameKo: "이소윤",
    role: "B.S./M.S.",
    topic: "sac",
    gx: 8.7,
    gy: 4.4,
    face: `assets/face_uv_08.jpg?v=${ASSET_VER}`,
    color: "#7c3aed",
    quotesKo: ["단일원자 촉매 스핀 상태 제어 성공!", "지지체 변형으로 과전압 대폭 감소!"],
    quotes: ["Co–N4 SAC spin-state tuned!", "Strain engineering cuts overpotential!"]
  },
  // West HPC Cluster Researcher (이희열)
  {
    name: "Huiyeol",
    nameKo: "이희열",
    role: "B.S./M.S.",
    topic: "hpc",
    gx: 2.9,
    gy: 4.1,
    face: `assets/face_uv_11.jpg?v=${ASSET_VER}`,
    color: "#0369a1",
    quotesKo: ["슈퍼컴퓨터 클러스터 가동 중!", "분산 보정 벤치마크 계산 완료!"],
    quotes: ["HPC GPU cluster running at 98%!", "Dispersion benchmark completed!"]
  }
];

export function buildActivePlaygroundNpcs() {
  const normName = (s) =>
    String(s || "")
      .replace(/\s*\(.*?\)/g, "")
      .replace(/\s+/g, "")
      .toLowerCase();

  const hiddenSet = new Set(["화영식", "김민경"]);
  const allMembers = [];
  (getLabData().memberGroups || []).forEach((g) => {
    (g.members || []).forEach((m) => {
      const nk = normName(m.nameKo);
      if (!hiddenSet.has(nk)) {
        allMembers.push({ group: g, m, nk, ne: normName(m.name) });
      }
    });
  });

  const cloned = PG_NPCS.map((npc) => {
    const copy = Object.assign({}, npc, {
      quotesKo: Array.isArray(npc.quotesKo) ? npc.quotesKo.slice() : [],
      quotes: Array.isArray(npc.quotes) ? npc.quotes.slice() : []
    });
    const nk = normName(copy.nameKo);
    const ne = normName(copy.name);
    const matched = allMembers.find((item) => item.nk === nk || item.ne === ne);
    if (matched) {
      if (!copy.face && matched.m.faceUv) copy.face = resolveAsset(matched.m.faceUv);
      if (!copy.face && matched.m.photo) copy.memberPhoto = resolveAsset(matched.m.photo);
    }
    return copy;
  });

  const existingKeys = new Set();
  cloned.forEach((n) => {
    if (n.nameKo) existingKeys.add(normName(n.nameKo));
    if (n.name) existingKeys.add(normName(n.name));
  });

  const openSlots = [
    [2.9, 14.5],
    [2.9, 12.2],
    [8.8, 9.2],
    [3.1, 7.2],
    [8.7, 2.6],
    [3.1, 2.8]
  ];
  const palette = ["#0284c7", "#0d9488", "#4f46e5", "#7c3aed", "#b45309", "#0369a1"];
  let slotIdx = 0;

  allMembers.forEach(({ m, nk, ne }) => {
    if (existingKeys.has(nk) || existingKeys.has(ne)) return;
    const [gx, gy] = openSlots[slotIdx % openSlots.length];
    const offsetX = slotIdx >= openSlots.length ? 0.55 * Math.floor(slotIdx / openSlots.length) : 0;
    const color = palette[slotIdx % palette.length];
    slotIdx++;

    const cleanKo = String(m.nameKo || m.name || "").replace(/\s*\(.*?\)/g, "").trim();
    const cleanEn = String(m.name || cleanKo).replace(/\s*\(.*?\)/g, "").trim();
    const shortRole = String(m.role || "Researcher").split(",")[0].trim();

    cloned.push({
      name: cleanEn,
      nameKo: cleanKo,
      role: shortRole,
      gx: gx + offsetX,
      gy,
      face: m.faceUv ? resolveAsset(m.faceUv) : "",
      memberPhoto: m.photo ? resolveAsset(m.photo) : "",
      color,
      quotesKo: [`안녕하세요, ${cleanKo}입니다!`, "DI Lab 가상 연구실에 오신 걸 환영해요!"],
      quotes: [`Hi! I'm ${cleanEn}`, "Welcome to the DI Lab virtual lab!"]
    });
  });

  return cloned;
}

export function renderPlaygroundPanel() {
  const ko = state.lang === "ko";
  const st = PG_STATIONS.find((s) => s.id === state.pgStation) || PG_STATIONS[0];
  let bodyHtml = "";

  if (st.id === "pi") {
    bodyHtml = `
      <div class="sim-box">
        <div class="sim-box-title">${ko ? "강준희 교수 연구실 안내" : "PI Office Briefing"}</div>
        <div class="sim-output" style="margin-bottom:10px;">
          <div><strong>${ko ? "지도교수" : "PI"}:</strong> ${ko ? "강준희 교수" : "Prof. Joonhee Kang"}</div>
          <div><strong>${ko ? "안내" : "How to Wake Up"}:</strong> ${
            ko
              ? "교수실 앞으로 직접 걸어가 강준희 교수님 캐릭터를 클릭해 말을 걸어 보세요."
              : "Walk directly up to Prof. Kang in the 3D lab and click on him to talk."
          }</div>
        </div>
        <div class="sim-actions">
          <a href="#members" class="sim-btn">${ko ? "구성원 보기" : "View Members"} &rarr;</a>
          <a href="#location" class="sim-btn secondary">${ko ? "오시는 길" : "Location"}</a>
        </div>
      </div>
    `;
  } else if (st.id === "kg") {
    const kgMap = {
      argyrodite: {
        citation: "J. Korean Appl. Artif. Intell. 2026 (Solid-State Electrolyte KG)",
        triples: [
          "(Li6.5P0.5Ge0.5S5Cl) ──[spaceGroup]──▶ (F-43m Argyrodite)",
          "(Ge/Si Co-Doping) ──[lowersBarrierTo]──▶ (Ea = 0.22 eV)",
          "(3D Cage Network) ──[boostsConductivity]──▶ (14.0 mS/cm @ RT)"
        ],
        stats: ko
          ? "노드 12,480개 · 관계 38,910개 · 신뢰도 99.2%"
          : "Nodes: 12,480 · Relations: 38,910 · Confidence: 99.2%"
      },
      pcec: {
        citation: "Adv. Intell. Discov. 2026, e70151 (Protonic Ceramic KG)",
        triples: [
          "(BCZYYb7111) ──[sinteredAt]──▶ (1450 °C · Dense Perovskite)",
          "(Y/Yb B-Site Dopant) ──[hydratesVacancy]──▶ (OH• Proton Hopping)",
          "(Protonic Electrolyte) ──[delivers]──▶ (24.0 mS/cm @ 600 °C)"
        ],
        stats: ko
          ? "분석 논문 8,640편 · 추출 트리플 21,300개"
          : "Papers Mined: 8,640 · Extracted Triples: 21,300"
      },
      corpus: {
        citation: ko
          ? "2026 AI 공동과학자 챌린지 코리아 — 대상 수상 파이프라인"
          : "2026 AI Co-Scientist Challenge Korea — Grand Prize Pipeline",
        triples: [
          "(Literature PDF Corpus) ──[LLM-RAG Parser]──▶ (Ontology JSON)",
          "(Ontology Graph) ──[GNN Screening]──▶ (Candidate Composition)",
          "(MLIP + DFT Check) ──[closedLoopTo]──▶ (Auto-Synth Recipe)"
        ],
        stats: ko
          ? "연구진: 신가흔 · 김보경 · 신현지 · 서혁진 · 석소현"
          : "Team: Gaheun · Bokyeong · Hyeon Ji · Hyeok Jin · Sohyun"
      }
    };
    const cur = kgMap[state.pgKgTopic] || kgMap.argyrodite;
    bodyHtml = `
      <div class="sim-box">
        <div class="sim-box-title">${ko ? "소재 지식그래프 트리플 탐색기" : "Materials Knowledge Graph Explorer"}</div>
        <div class="sim-actions">
          <button type="button" class="sim-btn secondary ${state.pgKgTopic === "argyrodite" ? "active" : ""}" data-pg-kg="argyrodite">${ko ? "아지로다이트 KG" : "Argyrodite KG"}</button>
          <button type="button" class="sim-btn secondary ${state.pgKgTopic === "pcec" ? "active" : ""}" data-pg-kg="pcec">${ko ? "프로톤 세라믹 KG" : "PCEC KG"}</button>
          <button type="button" class="sim-btn secondary ${state.pgKgTopic === "corpus" ? "active" : ""}" data-pg-kg="corpus">${ko ? "AI 연구원 파이프라인" : "AI Co-Scientist"}</button>
        </div>
        <div class="sim-output">
          <div style="font-weight:700;color:var(--navy);margin-bottom:6px;">${escapeHtml(cur.citation)}</div>
          <pre style="margin:0 0 8px;white-space:pre-wrap;font-size:11.5px;background:#f8fafc;padding:9px;border-radius:6px;border:1px solid var(--border);color:#0f2942;">${escapeHtml(cur.triples.join("\n"))}</pre>
          <div style="font-size:12px;color:var(--accent);font-weight:600;">${escapeHtml(cur.stats)}</div>
        </div>
      </div>
    `;
  } else if (st.id === "robot") {
    const modes = {
      vial: {
        titleKo: "프로토콜 A · 전구체 바이알 정밀 피킹",
        titleEn: "Protocol A · Precursor Vial Picking",
        detail: ko
          ? "Li2S : P2S5 : LiCl (몰비 5 : 1 : 2) · 그리퍼 토크 1.8 N·m"
          : "Li2S : P2S5 : LiCl (5 : 1 : 2 molar) · Gripper Torque 1.8 N·m"
      },
      mix: {
        titleKo: "프로토콜 B · 고에너지 볼밀 혼합 투입",
        titleEn: "Protocol B · Ball-Mill Batch Loading",
        detail: ko
          ? "ZrO2 볼 · 550 rpm · 불활성 Ar 글러브박스 분위기 (< 0.1 ppm)"
          : "ZrO2 Media · 550 rpm · Inert Ar Glovebox Atmosphere (< 0.1 ppm)"
      },
      dispense: {
        titleKo: "프로토콜 C · 전해질 용액 마이크로 분주",
        titleEn: "Protocol C · Electrolyte Micro-Dispensing",
        detail: ko
          ? "LHCE 60 uL 분주 · 코인/파우치 셀 조립 대기열 준비 완료"
          : "60 uL LHCE Dosing · Coin/Pouch Cell Assembly Queue Ready"
      }
    };
    const m = modes[state.pgRobotMode] || modes.vial;
    bodyHtml = `
      <div class="sim-box">
        <div class="sim-box-title">${ko ? "6축 자율합성 로봇팔 제어기 (담당: 진채윤)" : "6-Axis Cobot Synth Controller (Chaeyun Jin)"}</div>
        <div class="sim-actions">
          <button type="button" class="sim-btn secondary ${state.pgRobotMode === "vial" ? "active" : ""}" data-pg-robo="vial">${ko ? "바이알 피킹" : "Vial Pick"}</button>
          <button type="button" class="sim-btn secondary ${state.pgRobotMode === "mix" ? "active" : ""}" data-pg-robo="mix">${ko ? "전구체 배합" : "Batch Mix"}</button>
          <button type="button" class="sim-btn secondary ${state.pgRobotMode === "dispense" ? "active" : ""}" data-pg-robo="dispense">${ko ? "정밀 분주" : "Dispense"}</button>
        </div>
        <div class="sim-output" style="margin-bottom:10px;">
          <div style="font-weight:700;color:var(--navy);margin-bottom:4px;">${escapeHtml(ko ? m.titleKo : m.titleEn)}</div>
          <div style="font-size:12.5px;color:var(--ink-secondary);">${escapeHtml(m.detail)}</div>
        </div>
        <div class="sim-actions" style="margin-bottom:0;">
          <button type="button" class="sim-btn" id="pg-robo-turbo">
            ${state.pgRobotTurbo ? (ko ? "로봇팔 터보 가동 중 (2x)" : "Cobot Turbo ON (2x)") : ko ? "로봇팔 고속 합성 가동 (2x)" : "Run High-Speed Cobot (2x)"}
          </button>
          <button type="button" class="sim-btn secondary" id="pg-coffee-btn">
            ${state.pgCoffeeBoost ? (ko ? "속도 부스트 ON" : "Speed 1.5x ON") : ko ? "에스프레소 부스트" : "Coffee Boost"}
          </button>
        </div>
      </div>
    `;
  } else if (st.id === "aibat") {
    const cells = {
      ncm811: {
        name: ko ? "NCM811 || 흑연-SiO 파우치 셀 (1C / 25 °C)" : "NCM811 || Graphite-SiO Pouch Cell (1C / 25 °C)",
        metrics: [
          [ko ? "AI 예측 수명 (80% SoH)" : "Predicted 80% SoH Life", ko ? "1,440 사이클" : "1,440 Cycles"],
          [ko ? "모델 예측 정확도 (R² / RMSE)" : "Test Accuracy (R² / RMSE)", ko ? "0.964 / 21 사이클" : "0.964 / 21 Cycles"],
          [ko ? "핵심 열화 인자 (SHAP #1)" : "Top Descriptor (SHAP #1)", ko ? "ΔQ(V)_100-10 분산" : "ΔQ(V)_100-10 Variance"]
        ]
      },
      lfp: {
        name: ko ? "LiFePO4 || 흑연 장수명 셀 (2C / 25 °C)" : "LiFePO4 || Graphite Long-Life Cell (2C / 25 °C)",
        metrics: [
          [ko ? "AI 예측 수명 (80% SoH)" : "Predicted 80% SoH Life", ko ? "3,280 사이클" : "3,280 Cycles"],
          [ko ? "모델 예측 정확도 (R² / RMSE)" : "Test Accuracy (R² / RMSE)", ko ? "0.971 / 34 사이클" : "0.971 / 34 Cycles"],
          [ko ? "핵심 열화 인자 (SHAP #1)" : "Top Descriptor (SHAP #1)", ko ? "dQ/dV 피크 이동 (3.42 V)" : "dQ/dV Peak Shift (3.42 V)"]
        ]
      },
      fastsi: {
        name: ko ? "급속충전 SiC-흑연 음극 셀 (4C)" : "Fast-Charge SiC-Graphite Anode Cell (4C)",
        metrics: [
          [ko ? "AI 예측 수명 (80% SoH)" : "Predicted 80% SoH Life", ko ? "920 사이클 (@ 4C)" : "920 Cycles (@ 4C)"],
          [ko ? "15분 급속충전 유지율" : "15-min Fast-Charge Ret.", ko ? "500 사이클에서 91.8%" : "91.8% @ 500 Cycles"],
          [ko ? "핵심 열화 인자 (SHAP #1)" : "Top Descriptor (SHAP #1)", ko ? "초기 CE 및 R_ct 기울기" : "CE_initial & R_ct Slope"]
        ]
      }
    };
    const c = cells[state.pgAiCell] || cells.ncm811;
    bodyHtml = `
      <div class="sim-box">
        <div class="sim-box-title">${ko ? "AI 배터리 수명 · 열화 예측기 (담당: 이성호)" : "AI Battery Life Predictor (Seongho Lee)"}</div>
        <div class="sim-actions">
          <button type="button" class="sim-btn secondary ${state.pgAiCell === "ncm811" ? "active" : ""}" data-pg-aicell="ncm811">NCM811 (1C)</button>
          <button type="button" class="sim-btn secondary ${state.pgAiCell === "lfp" ? "active" : ""}" data-pg-aicell="lfp">LFP (2C)</button>
          <button type="button" class="sim-btn secondary ${state.pgAiCell === "fastsi" ? "active" : ""}" data-pg-aicell="fastsi">${ko ? "급속충전 Si (4C)" : "Fast-Si (4C)"}</button>
        </div>
        <div class="sim-output">
          <div style="font-weight:700;color:var(--navy);margin-bottom:6px;">${escapeHtml(c.name)}</div>
          ${c.metrics
            .map(
              ([k, v]) => `
            <div class="slurm-row" style="font-family:inherit;">
              <span style="color:var(--ink-secondary);">${escapeHtml(k)}</span>
              <strong style="color:var(--navy);">${escapeHtml(v)}</strong>
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  } else if (st.id === "lime") {
    const elMap = {
      lhce: {
        name: "Controlled-AGG LHCE (LiFSI / DME / TTE)",
        metrics: [
          [ko ? "1차 용매화 껍질 (Solvation)" : "Primary Solvation Sheath", "Controlled CIP / AGG (FSI⁻-rich)"],
          [ko ? "형성 계면층 (SEI 조성)" : "Resulting SEI Chemistry", "Inorganic LiF / Li2O-rich SEI"],
          [ko ? "리튬메탈 쿨롱 효율 (CE)" : "Li-Metal Coulombic Eff.", "99.58% (Dendrite-Free)"]
        ]
      },
      dielectric: {
        name: "Dielectric-Guided fluorinated Ether Electrolyte",
        metrics: [
          [ko ? "1차 용매화 껍질 (Solvation)" : "Primary Solvation Sheath", "Balanced Anion-Solvent Shell"],
          [ko ? "형성 계면층 (SEI 조성)" : "Resulting SEI Chemistry", "Thin Dual-Layer LiF-Li3N SEI"],
          [ko ? "리튬메탈 쿨롱 효율 (CE)" : "Li-Metal Coulombic Eff.", "99.42% (Fast Desolvation)"]
        ]
      },
      carbonate: {
        name: "Conventional 1M LiPF6 in EC/DEC (Baseline)",
        metrics: [
          [ko ? "1차 용매화 껍질 (Solvation)" : "Primary Solvation Sheath", "Solvent-Separated SSIP (EC-rich)"],
          [ko ? "형성 계면층 (SEI 조성)" : "Resulting SEI Chemistry", "Organic RCO2Li-rich Mosaic SEI"],
          [ko ? "리튬메탈 쿨롱 효율 (CE)" : "Li-Metal Coulombic Eff.", "92.4% (Whisker / Dendrite Risk)"]
        ]
      }
    };
    const el = elMap[state.pgLimeSystem] || elMap.lhce;
    bodyHtml = `
      <div class="sim-box">
        <div class="sim-box-title">${ko ? "리튬메탈 액체전해질 용매화 시뮬레이터 (담당: 이운환)" : "Li-Metal Solvation & SEI Simulator (Un Hwan Lee)"}</div>
        <div class="sim-actions">
          <button type="button" class="sim-btn secondary ${state.pgLimeSystem === "lhce" ? "active" : ""}" data-pg-lime="lhce">${ko ? "국소고농도 LHCE" : "LHCE (AGG)"}</button>
          <button type="button" class="sim-btn secondary ${state.pgLimeSystem === "dielectric" ? "active" : ""}" data-pg-lime="dielectric">${ko ? "유전율 제어 전해질" : "Dielectric Salt"}</button>
          <button type="button" class="sim-btn secondary ${state.pgLimeSystem === "carbonate" ? "active" : ""}" data-pg-lime="carbonate">${ko ? "일반 카보네이트" : "EC/DEC Baseline"}</button>
        </div>
        <div class="sim-output">
          <div style="font-weight:700;color:var(--navy);margin-bottom:6px;">${escapeHtml(el.name)}</div>
          ${el.metrics
            .map(
              ([k, v]) => `
            <div class="slurm-row" style="font-family:inherit;">
              <span style="color:var(--ink-secondary);">${escapeHtml(k)}</span>
              <strong style="color:var(--navy);">${escapeHtml(v)}</strong>
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  } else if (st.id === "lmo") {
    const strainMap = {
      "-2": {
        label: "Compressive Strain (-2.0% · C2/m Li2MnO3)",
        ea: "0.54 eV (Sluggish Hopping)",
        redox: "O–O Dimerization Suppressed, Narrowed Channel"
      },
      "0": {
        label: "Equilibrium Monoclinic Li2MnO3 (0.0% · C2/m)",
        ea: "0.42 eV (Chem. Mater. 2024)",
        redox: "Honeycomb LiMn6 Ordering · Reversible O-Redox"
      },
      "+2": {
        label: "Tensile Strain (+2.0% · Expanded Slab)",
        ea: "0.33 eV (Fast Li+ Transport)",
        redox: "Widened d-Spacing · Lowered Activation Barrier"
      }
    };
    const sm = strainMap[state.pgLmoStrain] || strainMap["0"];
    bodyHtml = `
      <div class="sim-box">
        <div class="sim-box-title">${ko ? "LMO 격자 변형 & Li+ 확산 홀로그램 (담당: 손무근)" : "LMO Lattice Strain & Li+ Hopping (Mu Geun Son)"}</div>
        <img src="assets/home_q3.webp?v=${ASSET_VER}" alt="Monoclinic Li2MnO3" class="crystal-preview-mini">
        <div style="font-weight:700;font-size:13px;color:var(--navy);margin-bottom:6px;">${escapeHtml(sm.label)}</div>
        <div class="sim-actions">
          <button type="button" class="sim-btn secondary ${state.pgLmoStrain === "-2" ? "active" : ""}" data-pg-strain="-2">${ko ? "압축 -2%" : "Strain -2%"}</button>
          <button type="button" class="sim-btn secondary ${state.pgLmoStrain === "0" ? "active" : ""}" data-pg-strain="0">${ko ? "평형 0%" : "Equil. 0%"}</button>
          <button type="button" class="sim-btn secondary ${state.pgLmoStrain === "+2" ? "active" : ""}" data-pg-strain="+2">${ko ? "인장 +2%" : "Strain +2%"}</button>
        </div>
        <div class="sim-output" style="margin-bottom:8px;">
          <div class="slurm-row" style="font-family:inherit;"><span>${ko ? "NEB Li+ 확산 장벽 (Ea)" : "NEB Li+ Barrier (Ea)"}</span><strong>${escapeHtml(sm.ea)}</strong></div>
          <div class="slurm-row" style="font-family:inherit;"><span>${ko ? "국소 메커니즘" : "Local Mechanism"}</span><strong>${escapeHtml(sm.redox)}</strong></div>
        </div>
        <button type="button" class="sim-btn" id="pg-toggle-diff">
          ${state.pgDiffusion ? (ko ? "Li+ 3D 확산 애니메이션 끄기" : "Pause Li+ Hopping") : ko ? "Li+ 3D 확산 애니메이션 켜기" : "Animate Li+ Hopping"}
        </button>
      </div>
    `;
  } else if (st.id === "sac") {
    const sacMap = {
      con4_strain: {
        name: "Tensile-Strained Co–N4 / Graphene (+3% · Nanoscale 2026)",
        spin: "Intermediate Spin (d_yz / d_z2 Tuned)",
        eta: "η_ORR = 0.29 V · η_OER = 0.34 V (Bifunctional Peak)"
      },
      con4_flat: {
        name: "Unstrained Planar Co–N4 Active Site (0% Strain)",
        spin: "Low Spin (S = 1/2)",
        eta: "η_ORR = 0.41 V · Strong *OH Binding"
      },
      mnn4_spin: {
        name: "Axial-Regulated Mn–N4 Single-Atom Center (JACS Cover)",
        spin: "High-to-Intermediate Spin Transition",
        eta: "η_ORR = 0.27 V · Scaling Relation Broken"
      }
    };
    const sc = sacMap[state.pgSacSite] || sacMap.con4_strain;
    bodyHtml = `
      <div class="sim-box">
        <div class="sim-box-title">${ko ? "SAC 단일원자 스핀·변형 탐색기 (담당: 이소윤)" : "SAC Spin & Strain Explorer (Soyun Lee)"}</div>
        <img src="assets/home_sac.webp?v=${ASSET_VER}" alt="Planar Co-N4 SAC" class="crystal-preview-mini">
        <div style="font-weight:700;font-size:13px;color:var(--navy);margin-bottom:6px;">${escapeHtml(sc.name)}</div>
        <div class="sim-actions">
          <button type="button" class="sim-btn secondary ${state.pgSacSite === "con4_strain" ? "active" : ""}" data-pg-sac="con4_strain">${ko ? "변형 Co–N4" : "Strained Co–N4"}</button>
          <button type="button" class="sim-btn secondary ${state.pgSacSite === "con4_flat" ? "active" : ""}" data-pg-sac="con4_flat">${ko ? "평면 Co–N4" : "Planar Co–N4"}</button>
          <button type="button" class="sim-btn secondary ${state.pgSacSite === "mnn4_spin" ? "active" : ""}" data-pg-sac="mnn4_spin">${ko ? "스핀제어 Mn–N4" : "Spin Mn–N4"}</button>
        </div>
        <div class="sim-output" style="margin-bottom:8px;">
          <div class="slurm-row" style="font-family:inherit;"><span>${ko ? "3d 스핀 상태" : "3d Spin State"}</span><strong>${escapeHtml(sc.spin)}</strong></div>
          <div class="slurm-row" style="font-family:inherit;"><span>${ko ? "촉매 활성" : "Activity"}</span><strong>${escapeHtml(sc.eta)}</strong></div>
        </div>
        <button type="button" class="sim-btn" id="pg-toggle-sac-spin">
          ${state.pgSacSpinAnim ? (ko ? "3D 스핀 궤도 회전 끄기" : "Pause 3D Spin Orbitals") : ko ? "3D 스핀 궤도 회전 켜기" : "Animate 3D Spin Orbitals"}
        </button>
      </div>
    `;
  } else if (st.id === "hpc") {
    const hpcPresets = {
      vasp_lmo: {
        btnKo: "VASP 양극재",
        btnEn: "VASP DFT",
        jobName: "dft_lmo_c2m",
        nodes: "cpu-epyc64",
        cmd: "#SBATCH -J dft_lmo_c2m -p cpu-epyc64 -n 64\nmpirun -np 64 vasp_std # PBE+U Li2MnO3"
      },
      mlip_md: {
        btnKo: "MLIP 합성MD",
        btnEn: "MLIP MD",
        jobName: "mlip_argyrodite",
        nodes: "gpu-a100x4",
        cmd: "#SBATCH -J mlip_argyrodite -p gpu-a100x4 --gpus=4\npython run_mace_npt.py --temp 820K"
      },
      kang_d3: {
        btnKo: "KANG-D3 촉매",
        btnEn: "KANG-D3 SAC",
        jobName: "dft_kang_d3_sac",
        nodes: "gpu-v100x2",
        cmd: "#SBATCH -J dft_kang_d3_sac -p gpu-v100x2 --gpus=2\nmpirun vasp_gam # Co-N4 Spin + KANG-D3"
      }
    };
    const curPreset = hpcPresets[state.pgHpcPreset] || hpcPresets.vasp_lmo;
    bodyHtml = `
      <div class="sim-box">
        <div class="sim-box-title">${ko ? "실시간 SLURM 잡 제출 콘솔 (담당: 이희열)" : "SLURM sbatch Compute Console (Huiyeol Lee)"}</div>
        <div class="sim-actions">
          ${Object.entries(hpcPresets)
            .map(
              ([key, p]) =>
                `<button type="button" class="sim-btn secondary ${state.pgHpcPreset === key ? "active" : ""}" data-pg-hpc-preset="${key}">${escapeHtml(ko ? p.btnKo : p.btnEn)}</button>`
            )
            .join("")}
        </div>
        <pre style="margin:0 0 10px;white-space:pre-wrap;font-size:11.5px;background:#09111f;padding:9px 10px;border-radius:6px;border:1px solid #1e3a5f;color:#7dd3fc;">${escapeHtml(curPreset.cmd)}</pre>
        <div class="sim-actions">
          <button type="button" class="sim-btn" id="pg-submit-job">$ sbatch run_slurm.sh</button>
          <button type="button" class="sim-btn secondary" id="pg-reset-jobs">${ko ? "큐 초기화" : "Reset Queue"}</button>
        </div>
        <div class="sim-output">
          ${state.pgSlurmJobs
            .map(
              (j) => `
            <div class="slurm-row">
              <span>${escapeHtml(j.id)} · ${escapeHtml(j.name)} (${escapeHtml(j.nodes)})</span>
              <span class="slurm-badge ${j.state === "PENDING" ? "pending" : ""}">${escapeHtml(j.state)}</span>
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  return `
    <div class="pg-drawer-zones" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
      ${PG_STATIONS.map((s) => {
        const visited = state.pgVisitedZones.includes(s.id);
        return `<button type="button" class="station-chip ${state.pgStation === s.id ? "active" : ""} ${visited ? "visited" : ""}" data-pg-tp="${s.id}" style="font-size:11.5px;padding:4px 9px;">${ko ? s.shortKo : s.shortEn}</button>`;
      }).join("")}
    </div>
    <div class="panel-station-eyebrow">${ko ? st.eyebrowKo : st.eyebrowEn}</div>
    <h2 class="panel-station-title">${ko ? st.titleKo : st.titleEn}</h2>
    <p class="panel-station-desc">${ko ? st.descKo : st.descEn}</p>
    ${bodyHtml}
    <div style="font-size:12px;color:var(--ink-muted);">
      ${ko ? "팁: 화면 클릭으로 1인칭 탐험 · WASD 이동 · E/클릭 상호작용 · B 부스 꾸미기" : "Tip: Click screen for 1st-person look · WASD move · E/Click interact · B decorate booth"}
    </div>
  `;
}

export function renderPlaygroundMobileBottomNavHtml() {
  if (!hasMembersHubBottomNav()) return "";
  let unreadCount = 0;
  try {
    const raw = window.localStorage.getItem("dilab_board_notifications_v1");
    const arr = raw ? JSON.parse(raw) : [];
    if (Array.isArray(arr)) unreadCount = arr.length;
  } catch (_) {}
  const badgeHtml = unreadCount > 0 ? `<span class="mbn-badge">${unreadCount > 9 ? "9+" : unreadCount}</span>` : "";
  return `
    <nav class="members-bottom-nav" aria-label="모바일 빠른 메뉴">
      <a href="#calendar" class="mbn-item">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2"></rect>
          <line x1="16" y1="2" x2="16" y2="6"></line>
          <line x1="8" y1="2" x2="8" y2="6"></line>
          <line x1="3" y1="10" x2="21" y2="10"></line>
        </svg>
        <span>캘린더</span>
      </a>
      <a href="#board" class="mbn-item">
        <span class="mbn-icon-wrap">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
          ${badgeHtml}
        </span>
        <span>게시판</span>
      </a>
      <a href="#playground" class="mbn-item active" aria-current="page">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="6" y1="11" x2="10" y2="11"></line>
          <line x1="8" y1="9" x2="8" y2="13"></line>
          <line x1="15" y1="12" x2="15.01" y2="12"></line>
          <line x1="18" y1="10" x2="18.01" y2="10"></line>
          <path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"></path>
        </svg>
        <span>게임</span>
      </a>
      <button type="button" class="mbn-item mbn-primary" id="pg-mobile-compose-btn">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 20h9"></path>
          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
        </svg>
        <span>글쓰기</span>
      </button>
    </nav>
  `;
}

export function renderPlayground() {
  const ko = state.lang === "ko";
  const games = getPlaygroundGames();
  if (state.pgActiveGame && !games.some((g) => g.id === state.pgActiveGame && g.playable)) {
    state.pgActiveGame = null;
  }
  if (!state.pgActiveGame) {
    return `
      <div class="container playground-shell">
        <div class="page-header" style="margin-bottom:28px;">
          <div class="page-eyebrow">${ko ? "인터랙티브 플레이그라운드 · 아케이드" : "Interactive Playground · Lab Arcade"}</div>
          <h1 class="page-title">DI Lab Playground</h1>
          <p class="page-desc">${escapeHtml(
            getPageDesc(
              "playground",
              ko,
              "Data Intelligence Lab의 연구 세계를 직접 체험해 볼 수 있는 인터랙티브 게임 허브입니다. 플레이할 게임을 클릭해 입장하세요.",
              "Select an interactive experience below to launch into Data Intelligence Lab's virtual worlds and mini-games."
            )
          )}</p>
        </div>

        <div class="pg-hub-grid">
          ${games.map((g) => {
            const tags = ko ? g.tagsKo : g.tagsEn;
            if (!g.playable) {
              return `
                <article class="pg-game-card upcoming" aria-disabled="true">
                  <div class="pg-game-thumb upcoming-thumb">
                    <div class="pg-upcoming-icon">+</div>
                    <div class="pg-upcoming-label">${ko ? "신규 게임 슬롯" : "New Game Slot"}</div>
                  </div>
                  <div class="pg-game-body">
                    <div class="pg-game-badge muted">${escapeHtml(ko ? g.badgeKo : g.badgeEn)}</div>
                    <h2 class="pg-game-title">${escapeHtml(ko ? g.titleKo : g.titleEn)}</h2>
                    <p class="pg-game-desc">${escapeHtml(ko ? g.descKo : g.descEn)}</p>
                    <div class="pg-game-footer">
                      <div class="pg-game-tags">
                        ${tags.map((t) => `<span class="pg-game-tag">${escapeHtml(t)}</span>`).join("")}
                      </div>
                      <span class="pg-play-cta disabled">${ko ? "준비 중" : "Coming Soon"}</span>
                    </div>
                  </div>
                </article>
              `;
            }
            return `
              <article class="pg-game-card playable" data-launch-game="${escapeHtml(g.id)}" tabindex="0" role="button" aria-label="${escapeHtml(ko ? g.titleKo : g.titleEn)}">
                <div class="pg-game-thumb">
                  <img src="${escapeHtml(g.thumb)}" alt="${escapeHtml(ko ? g.titleKo : g.titleEn)}">
                </div>
                <div class="pg-game-body">
                  <div class="pg-game-badge">${escapeHtml(ko ? g.badgeKo : g.badgeEn)}</div>
                  <div class="pg-title-row">
                    <h2 class="pg-game-title">${escapeHtml(ko ? g.titleKo : g.titleEn)}</h2>
                    ${renderLikeButtonHtml(g.id)}
                  </div>
                  <p class="pg-game-desc">${escapeHtml(ko ? g.descKo : g.descEn)}</p>
                  <div class="pg-game-footer">
                    <div class="pg-game-tags">
                      ${tags.map((t) => `<span class="pg-game-tag">${escapeHtml(t)}</span>`).join("")}
                    </div>
                    <span class="pg-play-cta">${ko ? "▶ 게임 시작" : "▶ Play Now"}</span>
                  </div>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      </div>
      ${renderPlaygroundMobileBottomNavHtml()}
    `;
  }

  if (state.pgActiveGame === "proctor_race") {
    return `
      <div id="race-app-root" class="race-immersive-root">
        <div class="race-loading-screen">
          <div class="admin-gate-badge">DI LAB ARCADE</div>
          <p style="margin:8px 0 0;color:#cbd5e1;">${
            ko ? "311 Grand Prix 복셀 레이싱을 불러오는 중입니다..." : "Loading 311 Grand Prix Voxel Racing..."
          }</p>
        </div>
      </div>
    `;
  }

  if (state.pgActiveGame === "your_home_is_here") {
    const yhihGame = games.find((g) => g.id === "your_home_is_here");
    const yhihPath = safeLocalEntryPath(yhihGame && yhihGame.entryPath, "your-home-is-here/index.html");
    const yhihSrc = `${yhihPath}${yhihPath.includes("?") ? "&" : "?"}v=${ASSET_VER}`;
    return `
      <div class="yhih-embed-wrap" style="position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;z-index:9999;background:#0b1626;">
        <button type="button" class="pg-hud-btn pg-exit-btn" id="yhih-exit-btn" aria-label="허브로 나가기" style="position:absolute;top:calc(env(safe-area-inset-top, 0px) + 12px);left:calc(env(safe-area-inset-left, 0px) + 12px);z-index:20;min-height:36px;">
          &larr; ${ko ? "나가기" : "Exit"}
        </button>
        <iframe src="${escapeHtml(yhihSrc)}" title="Your Home Is Here" style="width:100%;height:100%;border:0;display:block;" allow="pointer-lock; fullscreen" allowfullscreen></iframe>
      </div>
    `;
  }

  return `
    <div class="pg-immersive-root">
      <div class="metaverse-viewport">
        <canvas id="metaverse-canvas" tabindex="0" aria-label="DI Lab 3D Playground Canvas"></canvas>

        <!-- Floating Top-Left Minimal Status & Controls -->
        <div class="pg-hud-topleft">
          <button type="button" class="pg-hud-btn pg-exit-btn" id="pg-back-to-hub" aria-label="허브로 나가기">
            &larr; ${ko ? "나가기" : "Exit"}
          </button>
          <span class="pg-explore-pill ${state.pgVisitedZones.length >= 7 ? "complete" : ""}" id="pg-explore-pill">
            ${ko ? `스탬프 ${state.pgVisitedZones.length}/7` : `Stamps ${state.pgVisitedZones.length}/7`}
          </span>
          <button type="button" class="pg-hud-btn" id="pg-fp-toggle" style="display:none;" title="Return to 1st-Person View">${ko ? "1인칭으로 복귀" : "Return to 1st-Person"}</button>
          <div class="pg-meta-settings-wrap">
            <button type="button" class="pg-hud-btn" id="pg-meta-settings-btn" aria-expanded="false" aria-controls="pg-meta-settings-pop" title="Display & Audio Settings">${ko ? "설정 ▾" : "Settings ▾"}</button>
            <div class="pg-meta-settings-pop" id="pg-meta-settings-pop" role="menu" aria-label="표시 및 오디오 설정">
              <button type="button" class="pg-hud-btn" id="pg-diorama-btn" title="Toggle 3rd-Person Architectural Diorama View">${ko ? "상공 디오라마 뷰" : "Diorama Overview"}</button>
              <button type="button" class="pg-hud-btn" id="pg-fs-btn" title="Toggle Browser Fullscreen">${ko ? "전체화면" : "Fullscreen"}</button>
              <button type="button" class="pg-hud-btn" id="pg-gfx-toggle" title="Toggle Graphics Quality (PBR / Light)">${
                window.YHIHCore && window.YHIHCore.getGraphicsQuality && window.YHIHCore.getGraphicsQuality() === "low"
                  ? (ko ? "그래픽: 가벼움" : "GFX: Light")
                  : (ko ? "그래픽: PBR" : "GFX: PBR")
              }</button>
              <button type="button" class="pg-hud-btn sfx-btn" id="pg-sfx-toggle" title="Toggle Sound FX">${state.pgMuted ? "SFX Off" : "SFX On"}</button>
            </div>
          </div>
        </div>

        <div class="pg-stamp-toast" id="pg-stamp-toast" aria-live="polite"></div>

        <!-- Circular GTA-Style Rotating Radar -->
        <canvas id="pg-minimap" class="pg-minimap-radar" width="156" height="156" aria-hidden="true"></canvas>

        <div class="pg-interact-prompt" id="pg-interact-prompt" aria-live="polite"></div>
        <div class="fp-crosshair active" id="pg-fp-crosshair" aria-hidden="true"></div>

        <div class="pg-loading-overlay active" id="pg-loading-overlay">
          <div class="pg-loading-spinner"></div>
          <div class="pg-loading-text">${ko ? "3D 연구실 엔진 불러오는 중..." : "Loading 3D Laboratory Engine..."}</div>
        </div>

        <div class="pg-dream-modal" id="pg-dream-modal" aria-hidden="true" role="dialog" aria-labelledby="pg-dream-question">
          <div class="pg-dream-card">
            <div class="pg-dream-speaker" id="pg-dream-speaker">${ko ? "강준희 교수님" : "Prof. Joonhee Kang"}</div>
            <div class="pg-dream-question" id="pg-dream-question">${
              ko ? "“정말 꿈에서 깨고 싶어?”" : "“Do you really want to wake up from the dream?”"
            }</div>
            <div class="pg-dream-sub" id="pg-dream-sub">${
              ko
                ? "‘네’를 선택하면 현재 시점을 종료하고 3인칭 상공 전체뷰로 전환합니다."
                : "Choose ‘Yes’ to switch into the 3rd-person overhead whole-lab view."
            }</div>
            <div class="pg-dream-actions">
              <button type="button" class="pg-dream-btn yes" id="pg-dream-yes">${ko ? "네" : "Yes"}</button>
              <button type="button" class="pg-dream-btn no" id="pg-dream-no">${ko ? "아니오" : "No"}</button>
            </div>
          </div>
        </div>

        <div class="matrix-sync-overlay" id="pg-matrix-overlay" aria-hidden="true">
          <div class="matrix-terminal-box" id="pg-matrix-log"></div>
        </div>

        <!-- Right Collapsible Glass Lab HUD Drawer -->
        <div class="pg-hud-drawer-wrap${state.pgDrawerOpen ? " open" : ""}" id="pg-hud-drawer-wrap">
          <button type="button" class="pg-drawer-toggle" id="pg-drawer-toggle" aria-expanded="${state.pgDrawerOpen}" title="Toggle Lab HUD Drawer (Tab)">
            <span>[Tab]</span> ${ko ? "연구실 HUD" : "Lab HUD"}
          </button>
          <aside class="metaverse-panel" id="metaverse-panel">
            ${renderPlaygroundPanel()}
          </aside>
        </div>

        <!-- Bottom-Center Action & Control Dock -->
        <div class="pg-hud-bottom">
          <div class="pg-hud-actions">
            <span class="pikmin-hud-badge" id="pg-pikmin-badge">${ko ? "동료 0명" : "Squad: 0"}</span>
            <button type="button" class="dpad-btn action-pill pg-interact-pill" id="pg-interact-btn" title="Interact (E)">${ko ? "상호작용(E)" : "Interact(E)"}</button>
            <button type="button" class="dpad-btn pikmin-btn" id="pg-whistle-btn" title="Whistle Gather (R)">${ko ? "호루라기(R)" : "Whistle(R)"}</button>
            <button type="button" class="dpad-btn pikmin-btn" id="pg-throw-btn" title="Throw (F)">${ko ? "던지기(F)" : "Throw(F)"}</button>
            <button type="button" class="dpad-btn action-pill" id="pg-drop-btn" title="Release All (Q)">${ko ? "내려놓기(Q)" : "Drop(Q)"}</button>
          </div>
          <div class="pg-key-hints">${
            ko
              ? "<kbd>WASD</kbd> 이동 · <kbd>Shift</kbd> 질주 · <kbd>Space</kbd> 점프 · <kbd>E</kbd>/<kbd>Click</kbd> 상호작용 · <kbd>B</kbd> 부스 꾸미기 · <kbd>Tab</kbd> HUD"
              : "<kbd>WASD</kbd> Move · <kbd>Shift</kbd> Sprint · <kbd>Space</kbd> Jump · <kbd>E</kbd>/<kbd>Click</kbd> Interact · <kbd>B</kbd> Decorate · <kbd>Tab</kbd> HUD"
          }</div>
          <div class="metaverse-arrow-pad pg-touch-pad" role="group" aria-label="Directional Controls">
            <button type="button" class="dpad-btn dpad-arrow dpad-up" data-dpad="0,-1" title="Forward">&uarr;</button>
            <button type="button" class="dpad-btn dpad-arrow dpad-left" data-dpad="-1,0" title="Left">&larr;</button>
            <button type="button" class="dpad-btn dpad-arrow dpad-down" data-dpad="0,1" title="Backward">&darr;</button>
            <button type="button" class="dpad-btn dpad-arrow dpad-right" data-dpad="1,0" title="Right">&rarr;</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function refreshPlaygroundPanelOnly() {
  const panel = document.getElementById("metaverse-panel");
  if (!panel) return;
  panel.innerHTML = renderPlaygroundPanel();
  document.querySelectorAll("[data-pg-tp]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-pg-tp") === state.pgStation);
  });
  bindPlaygroundPanelControls();
}

export function bindPlaygroundPanelControls() {
  document.querySelectorAll("[data-pg-tp]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-pg-tp");
      const st = PG_STATIONS.find((s) => s.id === id);
      if (st) {
        state.pgStation = id;
        markZoneVisited(id);
        if (typeof window.__pgTeleport3D === "function") {
          window.__pgTeleport3D(id);
        }
        refreshPlaygroundPanelOnly();
      }
    });
  });
  document.querySelectorAll("[data-pg-kg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pgKgTopic = btn.getAttribute("data-pg-kg");
      refreshPlaygroundPanelOnly();
    });
  });
  document.querySelectorAll("[data-pg-robo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pgRobotMode = btn.getAttribute("data-pg-robo");
      refreshPlaygroundPanelOnly();
    });
  });
  const roboTurbo = document.getElementById("pg-robo-turbo");
  if (roboTurbo) {
    roboTurbo.addEventListener("click", () => {
      state.pgRobotTurbo = !state.pgRobotTurbo;
      refreshPlaygroundPanelOnly();
    });
  }
  document.querySelectorAll("[data-pg-aicell]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pgAiCell = btn.getAttribute("data-pg-aicell");
      refreshPlaygroundPanelOnly();
    });
  });
  document.querySelectorAll("[data-pg-lime]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pgLimeSystem = btn.getAttribute("data-pg-lime");
      refreshPlaygroundPanelOnly();
    });
  });
  document.querySelectorAll("[data-pg-strain]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pgLmoStrain = btn.getAttribute("data-pg-strain");
      refreshPlaygroundPanelOnly();
    });
  });
  const toggleDiff = document.getElementById("pg-toggle-diff");
  if (toggleDiff) {
    toggleDiff.addEventListener("click", () => {
      state.pgDiffusion = !state.pgDiffusion;
      refreshPlaygroundPanelOnly();
    });
  }
  document.querySelectorAll("[data-pg-sac]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pgSacSite = btn.getAttribute("data-pg-sac");
      refreshPlaygroundPanelOnly();
    });
  });
  const toggleSacSpin = document.getElementById("pg-toggle-sac-spin");
  if (toggleSacSpin) {
    toggleSacSpin.addEventListener("click", () => {
      state.pgSacSpinAnim = !state.pgSacSpinAnim;
      refreshPlaygroundPanelOnly();
    });
  }
  const coffeeBtn = document.getElementById("pg-coffee-btn");
  if (coffeeBtn) {
    coffeeBtn.addEventListener("click", () => {
      state.pgCoffeeBoost = !state.pgCoffeeBoost;
      refreshPlaygroundPanelOnly();
    });
  }
  document.querySelectorAll("[data-pg-hpc-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pgHpcPreset = btn.getAttribute("data-pg-hpc-preset");
      refreshPlaygroundPanelOnly();
    });
  });
  const submitJobBtn = document.getElementById("pg-submit-job");
  if (submitJobBtn) {
    submitJobBtn.addEventListener("click", () => {
      const presetMeta = {
        vasp_lmo: { name: "dft_lmo_c2m", nodes: "cpu-epyc64" },
        mlip_md: { name: "mlip_argyrodite", nodes: "gpu-a100x4" },
        kang_d3: { name: "dft_kang_d3_sac", nodes: "gpu-v100x2" }
      };
      const chosen = presetMeta[state.pgHpcPreset] || presetMeta.vasp_lmo;
      const maxId = state.pgSlurmJobs.reduce((acc, j) => Math.max(acc, Number(j.id) || 84201), 84201);
      const nextId = String(maxId + 1);
      const promoted = state.pgSlurmJobs.map((j) =>
        j.state === "PENDING" ? Object.assign({}, j, { state: "RUNNING" }) : j
      );
      const runningCount = promoted.filter((j) => j.state === "RUNNING").length;
      const newJob = {
        id: nextId,
        name: chosen.name,
        nodes: chosen.nodes,
        state: runningCount >= 4 ? "PENDING" : "RUNNING"
      };
      state.pgSlurmJobs = [newJob].concat(promoted).slice(0, 6);
      if (typeof window.__pgNotifyJobSubmit === "function") {
        window.__pgNotifyJobSubmit(newJob);
      }
      refreshPlaygroundPanelOnly();
    });
  }
  const resetJobsBtn = document.getElementById("pg-reset-jobs");
  if (resetJobsBtn) {
    resetJobsBtn.addEventListener("click", () => {
      state.pgSlurmJobs = [
        { id: "84192", name: "dft_lmo_strain", nodes: "cpu-epyc64", state: "RUNNING" },
        { id: "84195", name: "lhce_li_sei_md", nodes: "cpu-epyc64", state: "RUNNING" },
        { id: "84201", name: "dft_con4_spin", nodes: "gpu-v100x2", state: "RUNNING" }
      ];
      refreshPlaygroundPanelOnly();
    });
  }
  document.querySelectorAll("#metaverse-panel [data-cover-img]").forEach((el) => {
    el.addEventListener("click", () => {
      openLightbox(el.getAttribute("data-cover-img"), el.getAttribute("data-cover-title"), "");
    });
  });
}

export async function ensureYHIHEngineLoaded() {
  if (typeof window.DILabFaceCrop !== "object") {
    await loadScriptOnce(`js/face_crop.js?v=${ASSET_VER}`);
  }
  if (typeof THREE === "undefined") {
    await loadScriptOnce(`js/three.min.js?v=${ASSET_VER}`);
  }
  if (typeof window.YHIHRegistry !== "object") {
    await loadScriptOnce(`your-home-is-here/js/engine/yhih_registry.js?v=${ASSET_VER}`);
  }
  if (typeof window.YHIHCore !== "object") {
    await loadScriptOnce(`your-home-is-here/js/engine/yhih_core.js?v=${ASSET_VER}`);
  }
  if (window.YHIHCore && typeof window.YHIHCore.configure === "function") {
    window.YHIHCore.configure({ assetBase: "assets/" });
  }
  if (typeof window.YHIHAvatar !== "object") {
    await loadScriptOnce(`your-home-is-here/js/engine/yhih_avatar.js?v=${ASSET_VER}`);
  }
  if (typeof window.YHIHProps !== "object") {
    await loadScriptOnce(`your-home-is-here/js/props.js?v=${ASSET_VER}`);
  }
  if (typeof window.YHIHLabObjects !== "object") {
    await loadScriptOnce(`your-home-is-here/js/engine/yhih_lab_objects.js?v=${ASSET_VER}`);
  }
}

export async function initPlaygroundCanvas() {
  if (runtime.pgCleanupFn) {
    runtime.pgCleanupFn();
    runtime.pgCleanupFn = null;
  }
  const canvas = document.getElementById("metaverse-canvas");
  if (!canvas) return;

  const tokenAtStart = runtime.asyncMountToken;

  const drawerWrap = document.getElementById("pg-hud-drawer-wrap");
  const drawerBtn = document.getElementById("pg-drawer-toggle");
  const toggleDrawer = (force) => {
    if (!drawerWrap) return;
    const next = typeof force === "boolean" ? force : !drawerWrap.classList.contains("open");
    state.pgDrawerOpen = next;
    drawerWrap.classList.toggle("open", next);
    if (drawerBtn) drawerBtn.setAttribute("aria-expanded", String(next));
  };
  if (drawerBtn) {
    drawerBtn.addEventListener("click", () => {
      drawerBtn.blur();
      toggleDrawer();
    });
  }

  const fsBtn = document.getElementById("pg-fs-btn");
  const updateFsLabel = () => {
    if (!fsBtn) return;
    const koNow = state.lang === "ko";
    fsBtn.textContent = document.fullscreenElement
      ? (koNow ? "창모드" : "Windowed")
      : (koNow ? "전체화면" : "Fullscreen");
  };
  if (fsBtn) {
    updateFsLabel();
    fsBtn.addEventListener("click", () => {
      fsBtn.blur();
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      } else {
        document.documentElement.requestFullscreen?.().catch(() => {});
      }
    });
  }
  const metaSettingsBtn = document.getElementById("pg-meta-settings-btn");
  const metaSettingsPop = document.getElementById("pg-meta-settings-pop");
  const closeMetaSettings = () => {
    if (metaSettingsPop) metaSettingsPop.classList.remove("open");
    if (metaSettingsBtn) metaSettingsBtn.setAttribute("aria-expanded", "false");
  };
  if (metaSettingsBtn && metaSettingsPop) {
    metaSettingsBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      metaSettingsBtn.blur();
      const nextOpen = !metaSettingsPop.classList.contains("open");
      metaSettingsPop.classList.toggle("open", nextOpen);
      metaSettingsBtn.setAttribute("aria-expanded", String(nextOpen));
    });
    metaSettingsPop.addEventListener("click", (ev) => ev.stopPropagation());
  }
  const onFsChange = () => updateFsLabel();
  const onTabDrawerKey = (e) => {
    if (e.key !== "Tab") return;
    const ae = document.activeElement;
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT" || ae.tagName === "A")) return;
    if (ae && ae.tagName === "BUTTON" && !ae.closest(".pg-immersive-root")) return;
    if (document.getElementById("pg-dream-modal")?.classList.contains("open")) return;
    if (document.getElementById("pg-samtan-viewer")?.style.display === "flex") return;
    if (document.getElementById("member-dossier-modal")?.classList.contains("open")) return;
    if (document.getElementById("lightbox")?.classList.contains("open")) return;
    e.preventDefault();
    toggleDrawer();
  };
  const onMetaSettingsEsc = (e) => {
    if (e.key === "Escape" && metaSettingsPop && metaSettingsPop.classList.contains("open")) closeMetaSettings();
  };
  const cleanupEarlyHandlers = () => {
    document.removeEventListener("fullscreenchange", onFsChange);
    document.removeEventListener("click", closeMetaSettings);
    window.removeEventListener("keydown", onTabDrawerKey);
    window.removeEventListener("keydown", onMetaSettingsEsc);
    if (runtime.stampToastTimer) {
      clearTimeout(runtime.stampToastTimer);
      runtime.stampToastTimer = null;
    }
  };
  document.addEventListener("fullscreenchange", onFsChange);
  document.addEventListener("click", closeMetaSettings);
  window.addEventListener("keydown", onTabDrawerKey);
  window.addEventListener("keydown", onMetaSettingsEsc);
  runtime.pgCleanupFn = cleanupEarlyHandlers;

  const sfxBtn = document.getElementById("pg-sfx-toggle");
  if (sfxBtn) {
    sfxBtn.addEventListener("click", () => {
      sfxBtn.blur();
      state.pgMuted = !state.pgMuted;
      sfxBtn.textContent = state.pgMuted ? "SFX Off" : "SFX On";
    });
  }

  bindPlaygroundPanelControls();

  const loadingEl = document.getElementById("pg-loading-overlay");
  try {
    await ensureYHIHEngineLoaded();
    if (typeof window.initDILabPlayground3D !== "function") {
      await import("../../games/metalab/index.js");
    }
  } catch (err) {
    if (loadingEl) {
      loadingEl.innerHTML = `<div class="pg-loading-text">${escapeHtml(err.message)}</div>`;
    }
    cleanupEarlyHandlers();
    if (runtime.pgCleanupFn === cleanupEarlyHandlers) runtime.pgCleanupFn = null;
    return;
  }
  if (tokenAtStart !== runtime.asyncMountToken || !document.getElementById("metaverse-canvas")) {
    cleanupEarlyHandlers();
    if (runtime.pgCleanupFn === cleanupEarlyHandlers) runtime.pgCleanupFn = null;
    return;
  }

  if (typeof window.initDILabPlayground3D === "function") {
    // Zone 02 speed toggles drive the 3D arm; each new lab session starts at 1x.
    state.pgRobotTurbo = false;
    state.pgCoffeeBoost = false;
    try {
      const rawCleanup = window.initDILabPlayground3D({
        canvas,
        getState: () => state,
        stations: PG_STATIONS,
        npcs: buildActivePlaygroundNpcs(),
        onExploreZone: (zoneId) => markZoneVisited(zoneId),
        onSelectStation: (stationId, fromClick) => {
          markZoneVisited(stationId);
          const changed = state.pgStation !== stationId;
          state.pgStation = stationId;
          if (fromClick && stationId !== "pi") {
            toggleDrawer(true);
          }
          if (changed || fromClick) {
            refreshPlaygroundPanelOnly();
          }
        }
      });
      if (loadingEl) loadingEl.classList.remove("active");
      runtime.pgCleanupFn = () => {
        cleanupEarlyHandlers();
        if (typeof rawCleanup === "function") rawCleanup();
      };
    } catch (err) {
      if (loadingEl) {
        loadingEl.classList.add("active");
        loadingEl.innerHTML = `<div class="pg-loading-text">${escapeHtml(err && err.message ? err.message : "Failed to initialize WebGL 3D Lab.")}</div>`;
      }
      if (runtime.pgCleanupFn) {
        runtime.pgCleanupFn();
        runtime.pgCleanupFn = null;
      }
    }
  } else {
    if (runtime.pgCleanupFn) {
      runtime.pgCleanupFn();
      runtime.pgCleanupFn = null;
    }
  }
}

// Returns from a game to the hub. A game opened from the hub has its own history entry, so
// step back onto the hub entry (popstate re-renders); otherwise just clear the game state.
export function leavePlaygroundGame() {
  if (leavePlaygroundGame._busy) return;
  leavePlaygroundGame._busy = true;
  if (typeof setTimeout === "function") setTimeout(() => { leavePlaygroundGame._busy = false; }, 120);
  else leavePlaygroundGame._busy = false;
  if (window.history.state && window.history.state.pgPushed) {
    window.history.back();
    return;
  }
  try {
    window.history.replaceState(null, "", "#playground");
  } catch (_) {}
  state.pgActiveGame = null;
  if (runtime.render) runtime.render();
  window.scrollTo({ top: 0, behavior: "instant" });
}
