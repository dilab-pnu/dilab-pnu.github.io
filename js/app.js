(function () {
  const D = window.LAB_DATA;
  const main = document.getElementById("app-main");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));
  const navEl = document.getElementById("site-nav");
  const navToggle = document.getElementById("nav-toggle");
  const langBtn = document.getElementById("lang-toggle");
  const headerBrandSlot = document.getElementById("header-brand-mark");
  const footerBrandSlot = document.getElementById("footer-brand-mark");

  const ASSET_VER = "orb59";
  const LIKES_API = "https://dilab-oauth.dilab-pnu.workers.dev/likes";
  const OFFICIAL_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <path d="M22 24 H44 C64 24 78 39 78 60 C78 81 64 96 44 96 H22 V24 Z" fill="#0f2537"/>
    <rect x="86" y="24" width="14" height="72" rx="7" fill="#005bac"/>
  </svg>`;
  const OFFICIAL_LOGO_DARK_BG_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
    <path d="M22 24 H44 C64 24 78 39 78 60 C78 81 64 96 44 96 H22 V24 Z" fill="#f8fafc"/>
    <rect x="86" y="24" width="14" height="72" rx="7" fill="#38bdf8"/>
  </svg>`;

  const scriptPromiseCache = {};
  function loadScriptOnce(src) {
    if (scriptPromiseCache[src]) return scriptPromiseCache[src];
    scriptPromiseCache[src] = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        delete scriptPromiseCache[src];
        reject(new Error("Failed to load script: " + src));
      };
      document.head.appendChild(s);
    });
    return scriptPromiseCache[src];
  }

  let pgCleanupFn = null;
  let orbCleanupFn = null;
  let asyncMountToken = 0;

  let state = {
    route: "home",
    lang: "en",
    pubYear: "all",
    pubQuery: "",
    newsFilter: "all",
    photoYear: "all",
    orbSelected: "e9",
    orbFilterShell: "all",
    orbMode: "3d",
    orbPaused: false,
    pgActiveGame: null,
    pgLikes: {},
    scholarMetrics: { works: 94, citations: 2851, hIndex: 30 },
    pgStation: "kg",
    pgRole: "Student",
    pgVisitedZones: [],
    pgMuted: false,
    pgCoffeeBoost: false,
    pgKgTopic: "argyrodite",
    pgKgExtracted: true,
    pgRobotMode: "vial",
    pgRobotTurbo: false,
    pgAiCell: "ncm811",
    pgLimeSystem: "lhce",
    pgLmoStrain: "0",
    pgDiffusion: true,
    pgSacSite: "con4_strain",
    pgSacSpinAnim: true,
    pgSlurmJobs: [
      { id: "84192", name: "mlip_lmo_nvt", nodes: "gpu-a100x4", state: "RUNNING" },
      { id: "84195", name: "lhce_li_sei_md", nodes: "cpu-epyc64", state: "RUNNING" },
      { id: "84201", name: "dft_con4_spin", nodes: "gpu-v100x2", state: "RUNNING" }
    ]
  };

  function markZoneVisited(id) {
    const RESEARCH_ZONES = ["kg", "robot", "aibat", "lime", "lmo", "sac"];
    if (!RESEARCH_ZONES.includes(id)) return false;
    if (!state.pgVisitedZones.includes(id)) {
      state.pgVisitedZones = state.pgVisitedZones.concat(id);
      const pill = document.getElementById("pg-explore-pill");
      if (pill) {
        const ko = state.lang === "ko";
        const n = state.pgVisitedZones.length;
        pill.textContent = ko ? `탐험 진행: ${n} / 6` : `Explored: ${n} / 6`;
        pill.classList.toggle("complete", n >= 6);
      }
      const chip = document.querySelector(`[data-pg-tp="${id}"]`);
      if (chip) chip.classList.add("visited");
      return true;
    }
    return false;
  }

  function isGameLiked(id) {
    try {
      return window.localStorage.getItem(`dilab_liked_${id}`) === "1";
    } catch (_) {
      return false;
    }
  }

  function setGameLiked(id, liked) {
    try {
      if (liked) window.localStorage.setItem(`dilab_liked_${id}`, "1");
      else window.localStorage.removeItem(`dilab_liked_${id}`);
    } catch (_) {}
  }

  function renderLikeButtonHtml(gameId) {
    const liked = isGameLiked(gameId);
    const count = typeof state.pgLikes[gameId] === "number" ? state.pgLikes[gameId] : 0;
    const label = state.lang === "ko" ? "좋아요" : "Like";
    return `<button type="button" class="pg-like-btn ${liked ? "liked" : ""}" data-like-game="${escapeHtml(gameId)}" aria-pressed="${liked}" aria-label="${label}" title="${label}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7-4.55-9.2-8.45C1.2 9.2 2.4 5.5 6 4.7c2.2-.48 4.45.45 6 2.3 1.55-1.85 3.8-2.78 6-2.3 3.6.8 4.8 4.5 3.2 7.35C19 15.95 12 20.5 12 20.5z" stroke-linejoin="round"/></svg>
      <span class="pg-like-label">Liked</span>
      <span class="pg-like-count">${count}</span>
    </button>`;
  }

  function syncGameLikeButtons(gameId) {
    const liked = isGameLiked(gameId);
    const count = typeof state.pgLikes[gameId] === "number" ? state.pgLikes[gameId] : 0;
    document.querySelectorAll(`[data-like-game="${gameId}"]`).forEach((btn) => {
      btn.classList.toggle("liked", liked);
      btn.setAttribute("aria-pressed", String(liked));
      const cntEl = btn.querySelector(".pg-like-count");
      if (cntEl) cntEl.textContent = String(count);
    });
  }

  async function fetchGameLikes(gameId) {
    try {
      const res = await fetch(`${LIKES_API}?id=${encodeURIComponent(gameId)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.count === "number") {
        state.pgLikes[gameId] = Math.max(0, data.count);
        syncGameLikeButtons(gameId);
      }
    } catch (_) {}
  }

  async function toggleGameLike(gameId) {
    const wasLiked = isGameLiked(gameId);
    const nextLiked = !wasLiked;
    const prevCount = typeof state.pgLikes[gameId] === "number" ? state.pgLikes[gameId] : 0;
    setGameLiked(gameId, nextLiked);
    state.pgLikes[gameId] = Math.max(0, prevCount + (nextLiked ? 1 : -1));
    syncGameLikeButtons(gameId);

    try {
      const res = await fetch(LIKES_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: gameId, delta: nextLiked ? 1 : -1 })
      });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.count === "number") {
        state.pgLikes[gameId] = Math.max(0, data.count);
        syncGameLikeButtons(gameId);
      }
    } catch (_) {}
  }

  async function fetchOpenAlexMetrics() {
    try {
      const res = await fetch("https://api.openalex.org/authors/A5019907897", { cache: "force-cache" });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.cited_by_count === "number" && data.cited_by_count > 0) {
        state.scholarMetrics.citations = data.cited_by_count;
      }
      if (data.summary_stats && typeof data.summary_stats.h_index === "number" && data.summary_stats.h_index > 0) {
        state.scholarMetrics.hIndex = data.summary_stats.h_index;
      }
      document.querySelectorAll('[data-metric="citations"]').forEach((el) => {
        el.textContent = `${state.scholarMetrics.citations.toLocaleString()}+`;
      });
      document.querySelectorAll('[data-metric="hindex"]').forEach((el) => {
        el.textContent = String(state.scholarMetrics.hIndex);
      });
    } catch (_) {}
  }

  function formatAuthorsHtml(authorsStr) {
    let html = escapeHtml(authorsStr);
    html = html.replace(/\bJoonhee Kang[*†]*/g, (m) => `<span class="pub-author-pi">${m}</span>`);
    const memberNames = [
      "Un Hwan Lee",
      "Gaheun Shin",
      "Hyeonji Shin",
      "Hyeon Ji Shin",
      "Mu Geun Son",
      "Soyun Lee",
      "Seongho Lee",
      "Bokyeong Kim",
      "Huiyeol Lee",
      "Sohyun Seok",
      "Hyeok Jin Seo",
      "Chaeyun Jin",
      "Min Kyung Kim",
      "Yeongsik Hwa",
      "Seonhye Park",
      "Yewon Yang"
    ];
    const reMembers = new RegExp(`\\b(${memberNames.join("|")})(?:[*†]*)`, "g");
    html = html.replace(reMembers, (m) => `<span class="pub-author-member">${m}</span>`);
    return html;
  }

  function initScrollReveals() {
    const els = Array.from(document.querySelectorAll(".reveal-on-scroll"));
    if (els.length === 0) return;
    if (typeof IntersectionObserver !== "function") {
      els.forEach((el) => el.classList.add("revealed"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("revealed");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
    );
    els.forEach((el) => io.observe(el));
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let lbGallery = [];
  let lbIndex = 0;

  function renderLightboxItem() {
    const item = lbGallery[lbIndex];
    if (!item) return;
    document.getElementById("lightbox-img").src = item.src;
    document.getElementById("lightbox-title").textContent = item.title || "";
    document.getElementById("lightbox-date").textContent = item.date || "";
    const prevBtn = document.getElementById("lightbox-prev");
    const nextBtn = document.getElementById("lightbox-next");
    const counter = document.getElementById("lightbox-counter");
    const multi = lbGallery.length > 1;
    if (prevBtn) prevBtn.style.display = multi ? "" : "none";
    if (nextBtn) nextBtn.style.display = multi ? "" : "none";
    if (counter) counter.textContent = multi ? `${lbIndex + 1} / ${lbGallery.length}` : "";
  }

  function openLightbox(src, title, date, gallery, startIdx) {
    lbGallery = Array.isArray(gallery) && gallery.length > 0 ? gallery : [{ src, title, date }];
    lbIndex = Math.max(0, Math.min(lbGallery.length - 1, startIdx || 0));
    renderLightboxItem();
    const lb = document.getElementById("lightbox");
    lb.classList.add("open");
    lb.setAttribute("aria-hidden", "false");
  }

  function stepLightbox(delta) {
    if (lbGallery.length <= 1) return;
    lbIndex = (lbIndex + delta + lbGallery.length) % lbGallery.length;
    renderLightboxItem();
  }

  function closeLightbox() {
    const lb = document.getElementById("lightbox");
    if (!lb.classList.contains("open")) return;
    lb.classList.remove("open");
    lb.setAttribute("aria-hidden", "true");
    document.getElementById("lightbox-img").src = "";
    lbGallery = [];
  }

  document.getElementById("lightbox-close").addEventListener("click", closeLightbox);
  const lbPrevBtn = document.getElementById("lightbox-prev");
  const lbNextBtn = document.getElementById("lightbox-next");
  if (lbPrevBtn) lbPrevBtn.addEventListener("click", () => stepLightbox(-1));
  if (lbNextBtn) lbNextBtn.addEventListener("click", () => stepLightbox(1));
  document.getElementById("lightbox").addEventListener("click", (e) => {
    if (e.target.id === "lightbox") closeLightbox();
  });
  window.addEventListener("keydown", (e) => {
    const lb = document.getElementById("lightbox");
    if (!lb || !lb.classList.contains("open")) return;
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowLeft") stepLightbox(-1);
    else if (e.key === "ArrowRight") stepLightbox(1);
  });

  navToggle.addEventListener("click", () => {
    const open = navEl.classList.toggle("open");
    navToggle.setAttribute("aria-expanded", String(open));
  });

  langBtn.addEventListener("click", () => {
    state.lang = state.lang === "en" ? "ko" : "en";
    langBtn.textContent = state.lang === "en" ? "KO" : "EN";
    render();
  });

  const SCIENTIST_QUOTES = [
    // I. Ontology, Epistemology & Philosophy of Science
    {
      en: "For it is the same thing that can be thought and that can be.",
      ko: "사유될 수 있는 것과 존재할 수 있는 것은 동일하다.",
      author: "Parmenides"
    },
    {
      en: "True opinions become knowledge when they are bound fast by causal reasoning.",
      ko: "참된 의견은 인과적 추론이라는 사슬로 단단히 묶일 때 비로소 참된 지식(에피스테메)이 된다.",
      author: "Plato"
    },
    {
      en: "Divide things by classes where the natural joints are, and try not to splinter any part.",
      ko: "자연의 마디가 놓인 결을 따라 사물을 부류별로 나누어야 하며, 어떤 부분도 억지로 쪼개지 말아야 한다.",
      author: "Plato"
    },
    {
      en: "There is a science which investigates being as being and the attributes which belong to this in virtue of its own nature.",
      ko: "존재로서의 존재와, 그것에 본성상 속하는 속성들을 탐구하는 하나의 학문이 있다.",
      author: "Aristotle"
    },
    {
      en: "We do not have knowledge of a thing until we have grasped its why, that is to say, its cause.",
      ko: "사물의 ‘왜 그런가’, 곧 그 근본 원인을 파악하기 전까지 우리는 그것을 진정으로 안다고 할 수 없다.",
      author: "Aristotle"
    },
    {
      en: "Thoughts without content are empty, intuitions without concepts are blind.",
      ko: "내용 없는 사유는 공허하고, 개념 없는 직관은 맹목적이다.",
      author: "Immanuel Kant"
    },
    {
      en: "The world is the totality of facts, not of things.",
      ko: "세계는 사물들의 총체가 아니라 사실들의 총체이다.",
      author: "Ludwig Wittgenstein"
    },
    {
      en: "Theories are nets cast to catch what we call ‘the world’: to rationalize, to explain, and to master it.",
      ko: "이론이란 우리가 ‘세계’라 부르는 것을 포착하고, 설명하며, 이해하기 위해 던지는 그물이다.",
      author: "Karl Popper"
    },
    // II. Quantum Mechanics Pioneers
    {
      en: "Nature isn’t classical, dammit, and if you want to make a simulation of nature, you’d better make it quantum mechanical.",
      ko: "자연은 고전역학적이지 않다. 자연을 시뮬레이션하고 싶다면, 양자역학적으로 만들어야 한다.",
      author: "Richard P. Feynman"
    },
    {
      en: "What I cannot create, I do not understand.",
      ko: "스스로 만들어낼 수 없다면, 그것을 진정으로 이해한 것이 아니다.",
      author: "Richard P. Feynman"
    },
    {
      en: "There’s plenty of room at the bottom.",
      ko: "바닥(원자의 세계)에는 아직도 무궁무진한 공간이 남아 있다.",
      author: "Richard P. Feynman"
    },
    {
      en: "The underlying physical laws necessary for the mathematical theory of a large part of physics and the whole of chemistry are thus completely known.",
      ko: "물리학의 대부분과 화학 전체의 수학적 이론에 필요한 근본 물리 법칙은 이미 완전히 알려져 있다.",
      author: "Paul A. M. Dirac"
    },
    {
      en: "What we observe is not nature itself, but nature exposed to our method of questioning.",
      ko: "우리가 관찰하는 것은 자연 그 자체가 아니라, 우리의 질문 방식에 드러난 자연이다.",
      author: "Werner Heisenberg"
    },
    {
      en: "In our description of nature the purpose is not to disclose the real essence of the phenomena but only to track down relations between the manifold aspects of our experience.",
      ko: "자연 기술의 목적은 현상의 숨은 본질을 폭로하는 것이 아니라, 우리의 다채로운 경험들 사이의 관계를 끝까지 추적하는 데 있다.",
      author: "Niels Bohr"
    },
    {
      en: "An experiment is a question which science poses to Nature, and a measurement is the recording of Nature’s answer.",
      ko: "실험이란 과학이 자연에게 던지는 질문이며, 측정은 자연의 응답을 기록하는 것이다.",
      author: "Max Planck"
    },
    {
      en: "We have inherited from our forefathers the keen longing for unified, all-embracing knowledge.",
      ko: "우리는 선조들로부터 모든 것을 아우르는 통합된 지식에 대한 강렬한 갈망을 물려받았다.",
      author: "Erwin Schrödinger"
    }
  ];

  const activeQuote = (() => {
    let prev = -1;
    try {
      const saved = window.sessionStorage.getItem("dilab_quote_idx");
      if (saved !== null) prev = Number(saved);
    } catch (_) {}
    let idx = Math.floor(Math.random() * SCIENTIST_QUOTES.length);
    if (SCIENTIST_QUOTES.length > 1 && idx === prev) {
      idx = (idx + 1 + Math.floor(Math.random() * (SCIENTIST_QUOTES.length - 1))) % SCIENTIST_QUOTES.length;
    }
    try {
      window.sessionStorage.setItem("dilab_quote_idx", String(idx));
    } catch (_) {}
    return SCIENTIST_QUOTES[idx];
  })();

  const ORBITAL_SHELLS = [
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

  const ORBITAL_NODES = [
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
      color: "#7c3aed",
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
      thumb: "assets/home_q3.webp?v=li2mno3_v13",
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
      thumb: "assets/home_sac.webp?v=sac12",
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
      thumb: "assets/home_argyrodite.webp?v=arg12",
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

  function getOrbitalNode(id) {
    return ORBITAL_NODES.find((n) => n.id === id) || ORBITAL_NODES[0];
  }

  function renderOrbitalDetailCard() {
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

  function renderOrbitalChronicleSection() {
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
              <canvas id="orbital-canvas" aria-label="Research Chronicle Orbit Interactive Canvas"></canvas>
              <div class="orbital-stage-foot">
                <div class="orbital-legend">
                  <span><i class="orbital-dot" style="background:#cbd5e1;"></i>2014+ DFT</span>
                  <span><i class="orbital-dot" style="background:#60a5fa;"></i>2018–2023</span>
                  <span><i class="orbital-dot" style="background:#a78bfa;"></i>2024–2025</span>
                  <span><i class="orbital-dot" style="background:#38bdf8;"></i>2025–2026</span>
                </div>
                <span>${ko ? "드래그 회전 · 노드 클릭" : "Drag to rotate · Click node"}</span>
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

  function refreshOrbitalDetailOnly() {
    const panel = document.getElementById("orbital-detail-panel");
    if (!panel) return;
    panel.innerHTML = renderOrbitalDetailCard();
    panel.querySelectorAll("[data-orb-node]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.orbSelected = btn.getAttribute("data-orb-node");
        if (window.__triggerOrbPulse) window.__triggerOrbPulse();
        refreshOrbitalDetailOnly();
      });
    });
    panel.querySelectorAll("[data-cover-img]").forEach((el) => {
      el.addEventListener("click", () => {
        openLightbox(el.getAttribute("data-cover-img"), el.getAttribute("data-cover-title"), "");
      });
    });
  }

  function initOrbitalChronicleCanvas() {
    const canvas = document.getElementById("orbital-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    // Bind toolbar controls without tearing down canvas animation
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

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = 720;
    let height = 450;

    function syncSize() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      const cw = Math.round(width * dpr);
      const ch = Math.round(height * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
    }
    syncSize();

    let resizeObs = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObs = new ResizeObserver(() => syncSize());
      resizeObs.observe(canvas);
    }

    // Tightly packed 20-nucleon coordinates for realistic 3D quantum DFT nucleus
    const nucleons = [
      { x: 0.0, y: 0.0, z: 0.4, type: "p" },
      { x: 5.4, y: -3.2, z: 3.4, type: "n" },
      { x: -5.6, y: -2.8, z: 3.0, type: "p" },
      { x: 0.6, y: 5.9, z: 3.1, type: "n" },
      { x: 4.6, y: 4.2, z: -3.4, type: "p" },
      { x: -5.0, y: 4.0, z: -3.1, type: "n" },
      { x: -0.4, y: -6.2, z: -2.8, type: "p" },
      { x: 8.4, y: 1.0, z: 0.2, type: "p" },
      { x: -8.3, y: 0.8, z: 0.6, type: "n" },
      { x: 2.8, y: -2.4, z: 7.2, type: "p" },
      { x: -3.2, y: 2.6, z: 6.9, type: "n" },
      { x: 2.6, y: 2.2, z: -7.1, type: "n" },
      { x: -2.8, y: -2.2, z: -6.9, type: "p" },
      { x: 6.5, y: -5.6, z: -3.5, type: "n" },
      { x: -6.4, y: -5.4, z: 3.8, type: "p" },
      { x: 6.2, y: 6.0, z: 3.6, type: "n" },
      { x: -6.2, y: 5.8, z: -3.8, type: "p" },
      { x: 0.2, y: 8.6, z: -1.8, type: "n" },
      { x: 0.4, y: -8.5, z: 2.1, type: "p" },
      { x: 9.2, y: -2.2, z: 3.2, type: "p" }
    ];

    const ambientSpecks = Array.from({ length: 28 }, (_, idx) => ({
      rx: ((Math.sin(idx * 12.9898) * 43758.5453) % 1 + 1) % 1,
      ry: ((Math.sin(idx * 78.233 + 1.5) * 43758.5453) % 1 + 1) % 1,
      r: 0.55 + (idx % 3) * 0.35,
      a: 0.055 + (idx % 4) * 0.025
    }));

    function studioColor(shell, fallback) {
      if (shell === 0) return "#cbd5e1";
      if (shell === 1) return "#60a5fa";
      if (shell === 2) return "#a78bfa";
      if (shell === 3) return "#38bdf8";
      return fallback || "#60a5fa";
    }

    const shellRadiiRatio = { 1: 0.205, 2: 0.322, 3: 0.435 };
    const phases = {};
    ORBITAL_NODES.forEach((n) => {
      if (n.shell > 0) phases[n.id] = n.angle0;
    });

    let rotYaw = -0.28;
    let rotPitch = 0.42;
    let modeBlend = state.orbMode === "shells" ? 1 : 0; // 0 = 3D orbitals, 1 = concentric Bohr shells
    let dragging = false;
    let dragMoved = false;
    let lastX = 0;
    let lastY = 0;
    let pointerX = -9999;
    let pointerY = -9999;
    let hoveredId = null;
    let pulseProgress = 0;
    let simClock = 0;
    let lastTs = performance.now();
    let rafId = null;
    let screenTargets = [];

    window.__triggerOrbPulse = () => {
      pulseProgress = 0.01;
    };

    function projectNode3D(node, theta, baseScale, blend) {
      const r = shellRadiiRatio[node.shell] * baseScale;
      const lx = r * Math.cos(theta);
      const ly = r * Math.sin(theta);

      // Local orbital tilt (attenuated to 0 when blend -> 1 for planar Bohr shells)
      const tiltFactor = 1 - blend;
      const ix = (node.incX || 0) * tiltFactor;
      const iz = (node.incZ || 0) * tiltFactor;

      // Rotate around X by ix, then around Z by iz
      const y1 = ly * Math.cos(ix);
      const z1 = ly * Math.sin(ix);
      const x2 = lx * Math.cos(iz) - y1 * Math.sin(iz);
      const y2 = lx * Math.sin(iz) + y1 * Math.cos(iz);
      const z2 = z1;

      // Global camera rotation (yaw around Y, pitch around X), smoothly flattened when blend -> 1
      const yaw = rotYaw * tiltFactor;
      const pitch = rotPitch * tiltFactor;

      const x3 = x2 * Math.cos(yaw) + z2 * Math.sin(yaw);
      const z3 = -x2 * Math.sin(yaw) + z2 * Math.cos(yaw);
      const y4 = y2 * Math.cos(pitch) - z3 * Math.sin(pitch);
      const z4 = y2 * Math.sin(pitch) + z3 * Math.cos(pitch);

      const fov = 680;
      const persp = fov / (fov - z4 * 0.55);
      return {
        x: width * 0.5 + x3 * persp,
        y: height * 0.5 + y4 * persp * (1 - 0.14 * tiltFactor),
        z: z4,
        persp
      };
    }

    function onPointerDown(e) {
      const rect = canvas.getBoundingClientRect();
      dragging = true;
      dragMoved = false;
      lastX = e.clientX - rect.left;
      lastY = e.clientY - rect.top;
    }

    function onPointerMove(e) {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      pointerX = mx;
      pointerY = my;

      if (dragging) {
        const dx = mx - lastX;
        const dy = my - lastY;
        if (Math.hypot(dx, dy) > 3) dragMoved = true;
        if (state.orbMode === "3d") {
          rotYaw += dx * 0.0075;
          rotPitch = Math.max(-0.85, Math.min(0.95, rotPitch + dy * 0.0065));
        }
        lastX = mx;
        lastY = my;
      }
    }

    function onPointerUp(e) {
      if (!dragging) return;
      dragging = false;
      if (!dragMoved) {
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        let best = null;
        let bestDist = 32;
        for (const t of screenTargets) {
          const d = Math.hypot(mx - t.x, my - t.y);
          if (d < bestDist) {
            bestDist = d;
            best = t;
          }
        }
        if (best) {
          state.orbSelected = best.id;
          pulseProgress = 0.01;
          refreshOrbitalDetailOnly();
        }
      }
    }

    function onPointerLeave() {
      dragging = false;
      pointerX = -9999;
      pointerY = -9999;
      hoveredId = null;
    }

    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("resize", syncSize);

    function drawRoundedPill(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    function frame(now) {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const targetBlend = state.orbMode === "shells" ? 1 : 0;
      modeBlend += (targetBlend - modeBlend) * Math.min(1, dt * 7.5);

      // Hover detection & gentle time dilation when aiming at an electron
      hoveredId = null;
      let minHoverDist = 999;
      for (const t of screenTargets) {
        const d = Math.hypot(pointerX - t.x, pointerY - t.y);
        if (d < minHoverDist) minHoverDist = d;
        if (d < (t.id === "core" ? 30 : 24)) {
          hoveredId = t.id;
        }
      }
      canvas.style.cursor = hoveredId ? "pointer" : dragging ? "grabbing" : "grab";

      const speedScale = state.orbPaused ? 0 : minHoverDist < 42 ? 0.14 : 1.0;
      simClock += dt * (state.orbPaused ? 0.35 : 1.0);

      ORBITAL_NODES.forEach((n) => {
        if (n.shell > 0) {
          phases[n.id] = (phases[n.id] + n.speed * dt * speedScale) % (Math.PI * 2);
        }
      });

      if (pulseProgress > 0) {
        pulseProgress += dt * 1.45;
        if (pulseProgress > 1) pulseProgress = 0;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Deep Obsidian Studio radial lighting + subtle instrument crosshair & ambient quantum field
      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        14,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.65
      );
      bgGrad.addColorStop(0, "#0d182b");
      bgGrad.addColorStop(0.62, "#070d18");
      bgGrad.addColorStop(1, "#040811");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const baseScale = Math.min(width * 0.92, height * 0.94);

      ambientSpecks.forEach((sp) => {
        ctx.fillStyle = `rgba(226, 232, 240, ${sp.a})`;
        ctx.beginPath();
        ctx.arc(sp.rx * width, sp.ry * height, sp.r, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.strokeStyle = "rgba(148, 163, 184, 0.055)";
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(cx - baseScale * 0.52, cy);
      ctx.lineTo(cx + baseScale * 0.52, cy);
      ctx.moveTo(cx, cy - baseScale * 0.48);
      ctx.lineTo(cx, cy + baseScale * 0.48);
      ctx.stroke();

      const ko = state.lang === "ko";
      const filterShell = state.orbFilterShell;

      // 1. Hairline reference shell boundary rings + minimal monospace era index
      [1, 2, 3].forEach((shNum) => {
        const shMeta = ORBITAL_SHELLS.find((s) => s.n === shNum);
        const r = shellRadiiRatio[shNum] * baseScale;
        const isFilteredOut = filterShell !== "all" && filterShell !== String(shNum);
        const ringAlpha = isFilteredOut ? 0.04 : 0.09 + 0.19 * modeBlend;

        ctx.save();
        ctx.beginPath();
        const ry = r * (1 - 0.18 * (1 - modeBlend));
        ctx.ellipse(cx, cy, r, ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = studioColor(shNum, shMeta.color);
        ctx.globalAlpha = ringAlpha;
        ctx.setLineDash([2, 5]);
        ctx.lineWidth = 0.75;
        ctx.stroke();
        ctx.restore();

        if (!isFilteredOut) {
          ctx.save();
          ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.fillStyle = studioColor(shNum, shMeta.color);
          ctx.globalAlpha = 0.36 + 0.42 * modeBlend;
          ctx.textAlign = "center";
          ctx.fillText(shMeta.era, cx, cy - ry - 6);
          ctx.restore();
        }
      });

      // 2. Hairline 3D elliptical orbital paths + additive optical comet trails
      const electronNodes = ORBITAL_NODES.filter((n) => n.shell > 0);
      electronNodes.forEach((node) => {
        const isSelected = state.orbSelected === node.id;
        const isHovered = hoveredId === node.id;
        const shellDimmed = filterShell !== "all" && filterShell !== String(node.shell);
        const lumColor = studioColor(node.shell, node.color);

        if (modeBlend < 0.96) {
          ctx.save();
          ctx.beginPath();
          const steps = 72;
          for (let i = 0; i <= steps; i++) {
            const ang = (i / steps) * Math.PI * 2;
            const p = projectNode3D(node, ang, baseScale, modeBlend);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.strokeStyle = lumColor;
          ctx.lineWidth = isSelected || isHovered ? 1.25 : 0.75;
          ctx.globalAlpha = (1 - modeBlend) * (shellDimmed ? 0.04 : isSelected || isHovered ? 0.44 : 0.14);
          ctx.stroke();
          ctx.restore();
        }

        if (!shellDimmed) {
          const tailSegments = 24;
          const tailArc = 0.62;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.lineCap = "round";
          for (let s = 0; s < tailSegments; s++) {
            const t0 = phases[node.id] - (s / tailSegments) * tailArc;
            const t1 = phases[node.id] - ((s + 1) / tailSegments) * tailArc;
            const p0 = projectNode3D(node, t0, baseScale, modeBlend);
            const p1 = projectNode3D(node, t1, baseScale, modeBlend);
            const frac = 1 - s / tailSegments;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.strokeStyle = lumColor;
            ctx.lineWidth = (isSelected ? 2.6 : 1.7) * frac;
            ctx.globalAlpha = (isSelected ? 0.46 : 0.24) * frac * frac;
            ctx.stroke();
          }
          ctx.restore();
        }
      });

      // Compute current 3D positions of all electrons + central nucleus for depth-sorted rendering
      const renderItems = [];
      electronNodes.forEach((node) => {
        const pos = projectNode3D(node, phases[node.id], baseScale, modeBlend);
        renderItems.push({ kind: "electron", node, ...pos });
      });
      renderItems.push({
        kind: "nucleus",
        node: ORBITAL_NODES[0],
        x: cx,
        y: cy,
        z: 0,
        persp: 1
      });

      renderItems.sort((a, b) => a.z - b.z);

      // Clean optical excitation beam from central Nucleus to currently selected electron
      const selectedItem = renderItems.find((it) => it.node.id === state.orbSelected);
      if (selectedItem && selectedItem.kind === "electron") {
        const selColor = studioColor(selectedItem.node.shell, selectedItem.node.color);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const rayGrad = ctx.createLinearGradient(cx, cy, selectedItem.x, selectedItem.y);
        rayGrad.addColorStop(0, "rgba(148, 163, 184, 0.14)");
        rayGrad.addColorStop(1, selColor);
        ctx.strokeStyle = rayGrad;
        ctx.lineWidth = 0.9;
        ctx.globalAlpha = 0.48;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(selectedItem.x, selectedItem.y);
        ctx.stroke();

        const waveT = pulseProgress > 0 ? pulseProgress : (simClock * 0.45) % 1;
        const wx = cx + (selectedItem.x - cx) * waveT;
        const wy = cy + (selectedItem.y - cy) * waveT;
        const pg = ctx.createRadialGradient(wx, wy, 0.5, wx, wy, 6);
        pg.addColorStop(0, "#ffffff");
        pg.addColorStop(0.4, selColor);
        pg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.beginPath();
        ctx.arc(wx, wy, 6, 0, Math.PI * 2);
        ctx.fillStyle = pg;
        ctx.globalAlpha = 0.85;
        ctx.fill();
        ctx.restore();
      }

      const nextScreenTargets = [];
      const labelBoxes = [];

      // 3. Render depth-sorted Nucleus & Electrons
      renderItems.forEach((item) => {
        if (item.kind === "nucleus") {
          const coreSelected = state.orbSelected === "core";
          const coreHovered = hoveredId === "core";
          const coreDimmed = filterShell !== "all" && filterShell !== "0";

          ctx.save();
          ctx.globalAlpha = coreDimmed ? 0.28 : 1;

          // Volumetric multi-layer s-orbital probability cloud
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const haloR = 54 + Math.sin(simClock * 1.9) * 3.0;
          const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, haloR);
          halo.addColorStop(0, "rgba(56, 189, 248, 0.24)");
          halo.addColorStop(0.42, "rgba(37, 99, 235, 0.10)");
          halo.addColorStop(1, "rgba(7, 13, 24, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          if (coreSelected || coreHovered) {
            ctx.beginPath();
            ctx.arc(cx, cy, 25, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(226, 232, 240, 0.65)";
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }

          // Realistic 3D-lit clustered nucleons with directional specular + depth AO
          const nucSorted = nucleons
            .map((nu, idx) => {
              const ang = simClock * 0.4 + idx * 0.42;
              const jx = nu.x + Math.cos(ang) * 0.45;
              const jy = nu.y + Math.sin(ang * 1.1) * 0.45;
              const jz = nu.z;
              const rx = jx * Math.cos(rotYaw * 0.65) + jz * Math.sin(rotYaw * 0.65);
              const rz = -jx * Math.sin(rotYaw * 0.65) + jz * Math.cos(rotYaw * 0.65);
              const ry = jy * Math.cos(rotPitch * 0.35) - rz * Math.sin(rotPitch * 0.35);
              const fz = jy * Math.sin(rotPitch * 0.35) + rz * Math.cos(rotPitch * 0.35);
              return { x: cx + rx, y: cy + ry, z: fz, type: nu.type };
            })
            .sort((a, b) => a.z - b.z);

          nucSorted.forEach((nu) => {
            const ao = Math.max(0.55, Math.min(1.08, 0.82 + nu.z / 28));
            const nr = 5.4 * (0.94 + Math.max(-0.1, Math.min(0.12, nu.z / 60)));
            const g = ctx.createRadialGradient(nu.x - nr * 0.34, nu.y - nr * 0.34, nr * 0.08, nu.x, nu.y, nr);
            if (nu.type === "p") {
              g.addColorStop(0, "#e0f2fe");
              g.addColorStop(0.28, "#38bdf8");
              g.addColorStop(0.68, "#0284c7");
              g.addColorStop(1, "#071b33");
            } else {
              g.addColorStop(0, "#f8fafc");
              g.addColorStop(0.32, "#94a3b8");
              g.addColorStop(0.74, "#334155");
              g.addColorStop(1, "#090f1d");
            }
            ctx.save();
            ctx.globalAlpha *= ao;
            ctx.beginPath();
            ctx.arc(nu.x, nu.y, nr, 0, Math.PI * 2);
            ctx.fillStyle = g;
            ctx.fill();
            ctx.restore();
          });

          // Subtle editorial monospace core tag (no clunky box/border)
          ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.fillStyle = coreSelected || coreHovered ? "#f8fafc" : "rgba(203, 213, 225, 0.72)";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("DFT · 2014+", cx, cy + 28);

          ctx.restore();
          nextScreenTargets.push({ id: "core", x: cx, y: cy });
          return;
        }

        // Photorealistic Wave-Packet Electron with Depth-of-Field
        const { node, x, y, persp } = item;
        const isSelected = state.orbSelected === node.id;
        const isHovered = hoveredId === node.id;
        const shellDimmed = filterShell !== "all" && filterShell !== String(node.shell);
        const lumColor = studioColor(node.shell, node.color);
        const depthAlpha = shellDimmed ? 0.14 : Math.max(0.34, Math.min(1, 0.70 + (persp - 1) * 1.9));
        const rad = (isSelected ? 7.2 : isHovered ? 6.6 : 5.2) * Math.max(0.84, Math.min(1.18, persp));

        ctx.save();
        ctx.globalAlpha = depthAlpha;

        // Soft additive volumetric wave-packet halo
        if (!shellDimmed) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const glowR = isSelected || isHovered ? rad * 4.2 : rad * 3.0;
          const eg = ctx.createRadialGradient(x, y, rad * 0.2, x, y, glowR);
          eg.addColorStop(0, "#ffffffcc");
          eg.addColorStop(0.22, lumColor + "88");
          eg.addColorStop(0.55, lumColor + "24");
          eg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = eg;
          ctx.beginPath();
          ctx.arc(x, y, glowR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        if (isSelected || isHovered) {
          ctx.beginPath();
          ctx.arc(x, y, rad + 5.0, 0, Math.PI * 2);
          ctx.strokeStyle = lumColor;
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }

        // Smooth incandescent core -> saturated shell color -> deep rim (no flat white stroke!)
        const sg = ctx.createRadialGradient(x - rad * 0.25, y - rad * 0.25, rad * 0.08, x, y, rad);
        sg.addColorStop(0, "#ffffff");
        sg.addColorStop(0.45, lumColor);
        sg.addColorStop(1, "#091529");
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fillStyle = sg;
        ctx.fill();

        ctx.restore();

        nextScreenTargets.push({ id: node.id, x, y });

        if (!shellDimmed && (width >= 480 || isSelected || isHovered || filterShell !== "all")) {
          const dirX = x >= cx ? 1 : -1;
          const text = ko ? node.shortKo : node.shortEn;
          ctx.font = `${isSelected || isHovered ? "600" : "500"} 11px 'Inter', 'Pretendard', sans-serif`;
          const tw = ctx.measureText(text).width + 6;
          const th = 18;
          const lx = dirX > 0 ? x + rad + 10 : x - rad - 10 - tw;
          const ly = y - th * 0.5;
          labelBoxes.push({
            node,
            lumColor,
            ax: x,
            ay: y,
            x: Math.max(10, Math.min(width - tw - 10, lx)),
            y: Math.max(10, Math.min(height - th - 14, ly)),
            w: tw,
            h: th,
            text,
            isSelected,
            isHovered,
            alpha: depthAlpha,
            alignRight: dirX < 0
          });
        }
      });

      // 4. Lightweight anti-overlap relaxation for borderless labels
      const coreObstacles = [
        { x: cx - 44, y: cy + 20, w: 88, h: 20 },
        { x: cx - 30, y: cy - 30, w: 60, h: 52 },
        { x: cx - 36, y: cy - shellRadiiRatio[3] * baseScale * 0.85 - 16, w: 72, h: 24 }
      ];
      for (let iter = 0; iter < 6; iter++) {
        for (let i = 0; i < labelBoxes.length; i++) {
          const a = labelBoxes[i];
          for (const obs of coreObstacles) {
            const ox = Math.min(a.x + a.w, obs.x + obs.w) - Math.max(a.x, obs.x);
            const oy = Math.min(a.y + a.h + 3, obs.y + obs.h + 3) - Math.max(a.y, obs.y);
            if (ox > 0 && oy > 0) {
              if (a.y + a.h * 0.5 < obs.y + obs.h * 0.5) {
                a.y = Math.max(20, obs.y - a.h - 4);
              } else {
                a.y = Math.min(height - a.h - 14, obs.y + obs.h + 4);
              }
            }
          }
          for (let j = i + 1; j < labelBoxes.length; j++) {
            const b = labelBoxes[j];
            const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
            const oy = Math.min(a.y + a.h + 4, b.y + b.h + 4) - Math.max(a.y, b.y);
            if (ox > 0 && oy > 0) {
              const push = oy * 0.54;
              if (a.y <= b.y) {
                a.y = Math.max(20, a.y - push);
                b.y = Math.min(height - b.h - 14, b.y + push);
              } else {
                a.y = Math.min(height - a.h - 14, a.y + push);
                b.y = Math.max(20, b.y - push);
              }
            }
          }
        }
      }

      // Render borderless Swiss editorial labels (no floating pill boxes!)
      labelBoxes
        .sort((a, b) => Number(a.isSelected || a.isHovered) - Number(b.isSelected || b.isHovered))
        .forEach((lb) => {
          ctx.save();
          const active = lb.isSelected || lb.isHovered;
          const textX = lb.alignRight ? lb.x + lb.w - 2 : lb.x + 2;
          const midY = lb.y + lb.h * 0.5;

          if (active) {
            // Precision hairline callout tick for selected / hovered topic only
            const tickX = lb.alignRight ? lb.x + lb.w + 2 : lb.x - 2;
            ctx.beginPath();
            ctx.moveTo(lb.ax, lb.ay);
            ctx.lineTo(tickX, midY);
            ctx.strokeStyle = lb.lumColor;
            ctx.globalAlpha = 0.72;
            ctx.lineWidth = 0.85;
            ctx.stroke();
          }

          ctx.globalAlpha = active ? 1.0 : Math.max(0.36, Math.min(0.84, lb.alpha * 0.88));
          ctx.shadowColor = "rgba(4, 8, 17, 0.92)";
          ctx.shadowBlur = 6;
          ctx.font = `${active ? "600" : "500"} 11px 'Inter', 'Pretendard', sans-serif`;
          ctx.fillStyle = active ? "#ffffff" : "#cbd5e1";
          ctx.textAlign = lb.alignRight ? "right" : "left";
          ctx.textBaseline = "middle";
          ctx.fillText(lb.text, textX, midY);

          if (active) {
            ctx.shadowBlur = 0;
            ctx.font = "500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
            ctx.fillStyle = lb.lumColor;
            ctx.fillText(lb.node.era, textX, midY + 12);
          }
          ctx.restore();
        });

      screenTargets = nextScreenTargets;
      ctx.restore();
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);

    orbCleanupFn = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (resizeObs) resizeObs.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("resize", syncSize);
      delete window.__triggerOrbPulse;
    };
  }

  function renderHome() {
    const ko = state.lang === "ko";
    const latestNews = D.news.slice(0, 4);
    const flagshipNums = [91, 93, 89, 90, 84];
    const flagshipPubs = flagshipNums
      .map((num) => D.publications.find((p) => p.num === num))
      .filter(Boolean);
    const pillarThumbs = {
      "01": "assets/research_01.webp",
      "02": "assets/research_02.webp",
      "03": "assets/home_argyrodite.webp?v=arg12",
      "04": "assets/research_06.webp"
    };

    return `
      <!-- Band 1: Swiss Architectural Hero + 2x2 Scientific Bento -->
      <section class="hero-section">
        <div class="container hero-grid">
          <div>
            <div class="hero-eyebrow">${
              ko ? "부산대학교 나노에너지공학과 · DATA INTELLIGENCE LAB" : "PUSAN NATIONAL UNIVERSITY · NANOENERGY ENGINEERING"
            }</div>
            <h1 class="hero-display-title">${
              ko ? "양자역학적 정밀도와<br>데이터 지능의 결합" : "Atomistic Physics Meets<br>Data Intelligence."
            }</h1>
            <div class="hero-subline">Data Intelligence Lab · Prof. Joonhee Kang</div>
            <p class="hero-lead">${
              ko
                ? "제1원리 양자 계산(DFT), 범용 머신러닝 포텐셜(MLIP), 문헌 온톨로지·생성형 AI 역설계를 결합해 차세대 이차전지와 촉매·센서 소재를 발굴합니다."
                : "Integrating first-principles DFT, universal machine-learning potentials (MLIP), and ontology-driven generative AI to discover next-generation batteries and catalysts."
            }</p>
            <div class="hero-actions">
              <a href="#research" class="btn-primary">${ko ? "연구 분야 탐색" : "Explore Research"} &rarr;</a>
              <a href="#publications" class="btn-secondary">${ko ? "대표 논문" : "Publications"}</a>
              <a href="#playground" class="btn-ghost-accent">${ko ? "3D 가상 연구실" : "3D Virtual Lab"}</a>
            </div>
          </div>
          <div class="hero-figure">
            <div class="hero-quad-grid">
              <figure class="hero-quad-tile" data-cover-img="assets/home_q3.webp?v=li2mno3_v13" data-cover-title="Monoclinic Li2MnO3 Layered Cathode (C2/m) — Chem. Mater. 2024 (Fig. 1a)">
                <img src="assets/home_q3.webp?v=li2mno3_v13" alt="Monoclinic Li2MnO3 layered cathode crystal structure" decoding="async">
                <span class="hero-tile-idx">01</span>
                <figcaption class="hero-tile-caption">Li<sub>2</sub>MnO<sub>3</sub> Cathode</figcaption>
              </figure>
              <figure class="hero-quad-tile" data-cover-img="assets/home_argyrodite.webp?v=arg12" data-cover-title="MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Solid Electrolyte — Chem. Eng. J. 2026">
                <img src="assets/home_argyrodite.webp?v=arg12" alt="MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Electrolyte (Chem. Eng. J. 2026)" decoding="async">
                <span class="hero-tile-idx">02</span>
                <figcaption class="hero-tile-caption">Argyrodite MLIP MD</figcaption>
              </figure>
              <figure class="hero-quad-tile" data-cover-img="assets/home_sac.webp?v=sac12" data-cover-title="Planar Co–N4 Single-Atom Catalyst — Nanoscale 2026 · Adv. Sci. 2025">
                <img src="assets/home_sac.webp?v=sac12" alt="Planar Co-N4 Single-Atom Catalyst on Graphene (Nanoscale 2026)" decoding="async">
                <span class="hero-tile-idx">03</span>
                <figcaption class="hero-tile-caption">Co–N<sub>4</sub> SAC</figcaption>
              </figure>
              <div class="hero-logo-tile">
                ${OFFICIAL_LOGO_SVG}
                <div class="hero-logo-tile-title">DI Lab</div>
                <div class="hero-logo-tile-sub">Data Intelligence Lab</div>
              </div>
            </div>
            <div class="hero-caption">${escapeHtml(D.home.heroCaption)}</div>
          </div>
        </div>
      </section>

      <!-- Band 2: 4-Column Hairline Live Metrics Strip -->
      <section class="metrics-strip">
        <div class="container">
          <div class="metrics-grid">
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
            <div class="metric-cell">
              <div class="metric-val" style="color:var(--accent);">Grand Prize</div>
              <div class="metric-label">2026 AI Co-Scientist Korea</div>
              <div class="metric-sub">${ko ? "과기정통부 장관상 · 1위" : "MSIT Minister's Award · 1st"}</div>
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
            ${D.researchAreas
              .map(
                (r) => `
              <a href="#research" class="pillar-card">
                <div>
                  <div class="pillar-idx">PILLAR ${r.num}</div>
                  <div class="pillar-title">${escapeHtml(r.title)}</div>
                  <p class="pillar-desc">${escapeHtml(r.shortDesc)}</p>
                </div>
                <img class="pillar-fig" src="${pillarThumbs[r.num] || "assets/research_01.webp"}" alt="${escapeHtml(r.title)}" loading="lazy" decoding="async">
              </a>
            `
              )
              .join("")}
          </div>
        </div>
      </section>

      <!-- Band 4: Full-Bleed Obsidian Journal Covers + Flagship Publications -->
      <section class="obsidian-band reveal-on-scroll">
        <div class="container">
          <div class="band-header">
            <div>
              <div class="obsidian-eyebrow">SELECTED JOURNAL COVERS · ${D.covers.length} ISSUES</div>
              <h2 class="obsidian-title">${ko ? "선정 저널 표지 및 대표 성과" : "Journal Covers & Flagship Papers"}</h2>
            </div>
            <a href="#publications" class="obsidian-more">${ko ? "전체 94편 논문 보기" : "All Publications"} &rarr;</a>
          </div>

          <div class="cover-strip">
            ${D.covers
              .map(
                (c) => `
              <div class="cover-plate" data-cover-img="${c.image}" data-cover-title="${escapeHtml(c.journal)} (${c.year})">
                <img src="${c.image}" alt="${escapeHtml(c.journal)}" loading="lazy" decoding="async">
                <div class="cover-plate-meta">
                  <div class="cover-plate-journal">${escapeHtml(c.journal)}</div>
                  <div class="cover-plate-year">${c.year}</div>
                </div>
              </div>
            `
              )
              .join("")}
          </div>

          <div class="flagship-pubs-block">
            <div class="band-header" style="margin-bottom:20px;">
              <div>
                <div class="obsidian-eyebrow">RECENT HIGHLIGHTS · 2026</div>
                <h3 class="obsidian-title" style="font-size:24px;">${ko ? "주요 최신 논문" : "Recent Highlighted Works"}</h3>
              </div>
              <a href="#publications" class="obsidian-more">${ko ? "전체 목록" : "View All"} &rarr;</a>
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
                      ${p.status ? `<span class="flagship-pub-badge">${escapeHtml(p.status)}</span>` : ""}
                    </div>
                  </div>
                  ${
                    p.link
                      ? `<a class="flagship-pub-link" href="${p.link}" target="_blank" rel="noopener noreferrer">DOI &nearr;</a>`
                      : `<span class="flagship-pub-link" style="opacity:0.55;cursor:default;">Accepted</span>`
                  }
                </div>
              `
                )
                .join("")}
            </div>
          </div>
        </div>
      </section>

      <!-- Band 5: Interactive Lab Platforms + Quote Manifesto + News & Open Positions -->
      <section class="interactive-band reveal-on-scroll">
        <div class="container">
          <div class="interactive-callout-grid">
            <a href="#research" class="callout-card">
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
          <span class="quote-text">&ldquo;${escapeHtml(ko ? activeQuote.ko : activeQuote.en)}&rdquo;</span>
          <span class="quote-author">&mdash; ${escapeHtml(activeQuote.author)}</span>
        </div>
      </div>

      <section class="section reveal-on-scroll" style="padding-top:20px;">
        <div class="container two-col">
          <div>
            <div class="section-head">
              <h2 class="section-title">${ko ? "최근 소식" : "Recent News"}</h2>
              <a href="#news" class="section-more">${ko ? "전체 소식" : "All news"} &rarr;</a>
            </div>
            <ul class="news-mini-list">
              ${latestNews
                .map(
                  (n) => `
                <li class="news-mini-item">
                  <div class="news-mini-meta">${escapeHtml(n.date)} · ${escapeHtml(n.agency)}</div>
                  <div class="news-mini-title">${escapeHtml(n.title)}</div>
                </li>
              `
                )
                .join("")}
            </ul>
          </div>

          <div class="open-box">
            <h3>Open Positions</h3>
            <p>${ko ? D.home.openPositionsKo : D.home.openPositionsEn}</p>
            <div class="open-contact">
              <div><strong>Contact:</strong> <span class="mono">${D.pi.email}</span></div>
              <div style="margin-top:6px;"><a href="#location">${ko ? "오시는 길 및 지원 안내" : "Location & How to Contact"} &rarr;</a></div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderMembers() {
    const ko = state.lang === "ko";
    const piDisplayName = ko ? D.pi.nameKo : D.pi.nameEn;
    const piOffice = ko ? D.pi.officeKo || D.pi.office : D.pi.officeEn || D.pi.office;
    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "멤버 소개" : "People"}</div>
          <h1 class="page-title">${ko ? "멤버" : "Members"}</h1>
          <p class="page-desc">${
            ko
              ? "부산대학교 나노에너지공학과 Data Intelligence Lab 멤버 및 졸업생 현황입니다."
              : "Principal Investigator, graduate and undergraduate researchers, and alumni of Data Intelligence Lab."
          }</p>
        </div>

        <section class="pi-section">
          <img class="pi-photo" src="${D.pi.photo}" alt="${escapeHtml(piDisplayName)}" referrerpolicy="no-referrer" decoding="async">
          <div>
            <div class="pi-role">${ko ? D.pi.roleKo : D.pi.roleEn}</div>
            <h2 class="pi-name">${escapeHtml(piDisplayName)}</h2>
            <div class="pi-affil">${ko ? D.pi.deptKo : D.pi.deptEn}</div>
            <ul class="pi-meta-list">
              <li><strong>${ko ? "이메일" : "Email"}</strong> <span class="mono">${D.pi.email}</span></li>
              <li><strong>${ko ? "연구실" : "Office"}</strong> ${escapeHtml(piOffice)}</li>
              <li><strong>${ko ? "연구 분야" : "Research"}</strong> ${
                ko
                  ? "데이터 기반 소재 설계, 범용 머신러닝 포텐셜(MLIP), 생성형 역설계, 제1원리 DFT"
                  : "Data-Driven Materials Discovery, ML Potentials, Generative Design, First-Principles DFT"
              }</li>
            </ul>
          </div>
        </section>

        ${D.memberGroups
          .map(
            (g) => `
          <section class="member-group">
            <h2 class="group-heading">${ko ? g.titleKo : g.titleEn}</h2>
            <div class="member-grid">
              ${g.members
                .map((m) => {
                  const dispName = ko ? m.nameKo || m.name : m.name;
                  const dispRole = ko ? m.roleKo || m.role : m.role;
                  const initials = m.name
                    .split(" ")
                    .map((w) => w[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();
                  return `
                  <div class="member-card">
                    ${
                      m.photo
                        ? `<img class="member-photo" src="${m.photo}" alt="${escapeHtml(dispName)}" referrerpolicy="no-referrer" loading="lazy" decoding="async">`
                        : `<div class="member-placeholder">${initials}</div>`
                    }
                    <div class="member-body">
                      <div class="member-name">${escapeHtml(dispName)}</div>
                      <div class="member-role">${escapeHtml(dispRole)}</div>
                    </div>
                  </div>
                `;
                })
                .join("")}
            </div>
          </section>
        `
          )
          .join("")}

        <section class="member-group">
          <h2 class="group-heading">${ko ? "졸업생" : "Alumni"}</h2>
          <table class="alumni-table">
            <thead>
              <tr>
                <th>${ko ? "이름" : "Name"}</th>
                <th>${ko ? "학위" : "Degree"}</th>
                <th>${ko ? "현 소속" : "Current Affiliation"}</th>
              </tr>
            </thead>
            <tbody>
              ${D.alumni
                .map(
                  (a) => `
                <tr>
                  <td><strong>${escapeHtml(ko ? a.nameKo || a.name : a.name)}</strong></td>
                  <td>${escapeHtml(ko ? a.degreeKo || a.degree : a.degree)}</td>
                  <td>${escapeHtml(ko ? a.positionKo || a.position : a.position)}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </section>
      </div>
    `;
  }

  function renderResearch() {
    const ko = state.lang === "ko";
    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "연구 분야" : "Research Overview"}</div>
          <h1 class="page-title">Research Areas</h1>
          <p class="page-desc">${
            ko
              ? "문헌 데이터 구조화, 생성형 AI 소재 역설계, 범용 머신러닝 포텐셜(MLIP) 다중스케일 시뮬레이션, 제1원리 DFT 메커니즘 규명을 통합 수행합니다."
              : "Integrating LLM-enabled data structuring, generative inverse design, machine learning interatomic potentials, and first-principles DFT analysis."
          }</p>
        </div>
      </div>

      ${renderOrbitalChronicleSection()}

      <div class="container" style="margin-top:36px;">
        <div class="research-list">
          ${D.researchAreas
            .map((r) => {
              const hasImg = Boolean(r.image);
              return `
              <section>
                <div class="research-block ${hasImg ? "" : "single-col"}">
                  <div>
                    <div class="research-num">Research Area ${r.num}</div>
                    <h2>${escapeHtml(r.title)}</h2>
                    <p>${escapeHtml(r.description)}</p>
                  </div>
                  ${
                    hasImg
                      ? `<div class="research-fig"><img src="${r.image}" alt="${escapeHtml(r.title)}" referrerpolicy="no-referrer" loading="lazy" decoding="async"></div>`
                      : ""
                  }
                </div>
                ${
                  r.subFigures && r.subFigures.length
                    ? `
                  <div class="subfig-grid">
                    ${r.subFigures
                      .map(
                        (sf) => `
                      <div class="subfig-card">
                        <img src="${sf.image}" alt="${escapeHtml(sf.caption)}" referrerpolicy="no-referrer" loading="lazy" decoding="async">
                        <div class="subfig-caption">${escapeHtml(sf.caption)}</div>
                      </div>
                    `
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

  function buildPubResultsHtml() {
    const q = state.pubQuery.trim().toLowerCase();

    const filtered = D.publications.filter((p) => {
      const yearMatch =
        state.pubYear === "all" ||
        (state.pubYear === "earlier" ? p.year <= 2023 : String(p.year) === state.pubYear);
      if (!yearMatch) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.authors.toLowerCase().includes(q) ||
        p.journal.toLowerCase().includes(q)
      );
    });

    const grouped = {};
    filtered.forEach((p) => {
      const key = p.year <= 2023 ? "2023 & Earlier" : String(p.year);
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(p);
    });
    const groupKeys = Object.keys(grouped).sort((a, b) => {
      if (a === "2023 & Earlier") return 1;
      if (b === "2023 & Earlier") return -1;
      return Number(b) - Number(a);
    });

    if (groupKeys.length === 0) {
      return `<p style="color:var(--ink-muted);padding:24px 0;">No publications matched your filter.</p>`;
    }

    return groupKeys
      .map(
        (gk) => `
        <h2 class="pub-year-heading">${gk}</h2>
        <ol class="pub-list">
          ${grouped[gk]
            .map(
              (p) => `
            <li class="pub-item">
              <div class="pub-num">${p.num}.</div>
              <div>
                <div class="pub-title">${escapeHtml(p.title)}</div>
                <div class="pub-authors">${formatAuthorsHtml(p.authors)}</div>
                <div class="pub-journal">
                  <em>${escapeHtml(p.journal)}</em> (${p.year})
                  ${p.status ? `<span class="pub-badge">${escapeHtml(p.status)}</span>` : ""}
                  ${
                    p.link
                      ? `<a class="pub-link" href="${p.link}" target="_blank" rel="noopener noreferrer">Link &nearr;</a>`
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

  function renderPublications() {
    const ko = state.lang === "ko";
    const years = ["all", "2026", "2025", "2024", "earlier"];

    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "연구 성과" : "Academic Output"}</div>
          <h1 class="page-title">Publications</h1>
          <p class="page-desc">${
            ko
              ? "총 94편의 학술 논문 중 최근 논문(#46–#94) 및 대표 저널 표지 목록입니다. 연도 필터와 검색으로 빠르게 찾아보실 수 있습니다."
              : "Peer-reviewed journal articles (94 total publications since 2014) and selected journal cover artworks."
          }</p>
        </div>

        <div class="pub-metrics-bar">
          <div class="pub-metric-cell">
            <div class="pub-metric-val">${state.scholarMetrics.works}+</div>
            <div class="pub-metric-lbl">${ko ? "SCI 학술 논문" : "Journal Articles"}</div>
          </div>
          <div class="pub-metric-cell">
            <div class="pub-metric-val" data-metric="citations">${state.scholarMetrics.citations.toLocaleString()}+</div>
            <div class="pub-metric-lbl">${ko ? "누적 피인용 (OpenAlex)" : "Citations (OpenAlex)"}</div>
          </div>
          <div class="pub-metric-cell">
            <div class="pub-metric-val" data-metric="hindex">${state.scholarMetrics.hIndex}</div>
            <div class="pub-metric-lbl">h-index</div>
          </div>
          <div class="pub-metric-cell">
            <div class="pub-metric-val">${D.covers.length}</div>
            <div class="pub-metric-lbl">${ko ? "선정 저널 표지" : "Journal Covers"}</div>
          </div>
        </div>

        <h2 class="group-heading">${ko ? "표지 선정 논문 (Journal Covers)" : "Selected Journal Covers"}</h2>
        <div class="cover-gallery-grid">
          ${D.covers
            .map(
              (c) => `
            <div class="cover-card" style="flex:none;" data-cover-img="${c.image}" data-cover-title="${escapeHtml(c.journal)} (${c.year})">
              <img src="${c.image}" alt="${escapeHtml(c.journal)}" referrerpolicy="no-referrer" loading="lazy">
              <div class="cover-info">
                <div class="cover-journal">${escapeHtml(c.journal)}</div>
                <div class="cover-year">${c.year}</div>
              </div>
            </div>
          `
            )
            .join("")}
        </div>

        <div class="filter-bar">
          <div class="year-tabs">
            ${years
              .map(
                (y) => `
              <button type="button" class="filter-btn ${state.pubYear === y ? "active" : ""}" data-pub-year="${y}">
                ${y === "all" ? "All" : y === "earlier" ? "2023 & Earlier" : y}
              </button>
            `
              )
              .join("")}
          </div>
          <input type="search" id="pub-search" class="search-input" placeholder="${
            ko ? "논문 제목, 저자, 저널명 검색..." : "Search title, author, journal..."
          }" value="${escapeHtml(state.pubQuery)}">
        </div>

        <div id="pub-results">${buildPubResultsHtml()}</div>
      </div>
    `;
  }

  function renderNews() {
    const ko = state.lang === "ko";
    const tabs = [
      { id: "all", label: ko ? "전체 (25)" : "All (25)" },
      { id: "award", label: ko ? "수상 및 선정" : "Awards & Honors" },
      { id: "grant", label: ko ? "연구과제 수주" : "Research Grants" }
    ];

    const list = D.news.filter((n) => state.newsFilter === "all" || n.category === state.newsFilter);

    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "연구실 소식" : "Lab Updates"}</div>
          <h1 class="page-title">News</h1>
          <p class="page-desc">${
            ko
              ? "수상 실적, 국책 및 산학 연구과제 수주, 주요 언론 보도 소식을 전합니다."
              : "Recent awards, national & industry research grants, and media coverage (2022–2026)."
          }</p>
        </div>

        <div class="filter-bar">
          <div class="year-tabs">
            ${tabs
              .map(
                (t) => `
              <button type="button" class="filter-btn ${state.newsFilter === t.id ? "active" : ""}" data-news-filter="${t.id}">
                ${t.label}
              </button>
            `
              )
              .join("")}
          </div>
        </div>

        <div class="news-feed">
          ${list
            .map(
              (n) => `
            <article class="news-card ${n.images.length ? "" : "no-img"}">
              <div>
                <div class="news-top">
                  <span class="news-tag">${escapeHtml(n.agency)}</span>
                  <span class="news-date">${escapeHtml(n.date)}</span>
                </div>
                <h3>${escapeHtml(n.title)}</h3>
                <p>${escapeHtml(n.desc)}</p>
                ${
                  n.links.length
                    ? `<div class="news-links">${n.links
                        .map(
                          (l) =>
                            `<a href="${l.url}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} &nearr;</a>`
                        )
                        .join("")}</div>`
                    : ""
                }
              </div>
              ${
                n.images.length
                  ? `<div class="news-thumbs">
                      ${n.images
                        .map(
                          (img) =>
                            `<img src="${img}" alt="${escapeHtml(n.title)}" referrerpolicy="no-referrer" loading="lazy" data-lb-title="${escapeHtml(n.title)}" data-lb-date="${escapeHtml(n.date)}">`
                        )
                        .join("")}
                    </div>`
                  : ""
              }
            </article>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function renderPhoto() {
    const ko = state.lang === "ko";
    const years = ["all", "2026", "2025", "2024", "earlier"];
    const filtered = D.photos.filter((ph) => {
      if (state.photoYear === "all") return true;
      if (state.photoYear === "earlier") return ph.year <= 2023;
      return String(ph.year) === state.photoYear;
    });

    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "연구실 활동" : "Gallery"}</div>
          <h1 class="page-title">Photo</h1>
          <p class="page-desc">${
            ko
              ? "국내외 학술대회, 워크숍, 학위수여식 및 연구실 행사 사진입니다. 사진을 클릭하면 크게 볼 수 있습니다."
              : "Conferences, joint workshops, graduation ceremonies, and lab events. Click any image to view larger."
          }</p>
        </div>

        <div class="filter-bar">
          <div class="year-tabs">
            ${years
              .map(
                (y) => `
              <button type="button" class="filter-btn ${state.photoYear === y ? "active" : ""}" data-photo-year="${y}">
                ${y === "all" ? "All" : y === "earlier" ? "2022–2023" : y}
              </button>
            `
              )
              .join("")}
          </div>
        </div>

        <div class="photo-grid">
          ${filtered
            .map(
              (ph) => `
            <div class="photo-card" data-lb-src="${ph.image}" data-lb-title="${escapeHtml(ph.title)}" data-lb-date="${escapeHtml(ph.date)}">
              <img src="${ph.image}" alt="${escapeHtml(ph.title)}" referrerpolicy="no-referrer" loading="lazy">
              <div class="photo-meta">
                <div class="photo-title">${escapeHtml(ph.title)}</div>
                <div class="photo-date">${escapeHtml(ph.date)}</div>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function renderLocation() {
    const ko = state.lang === "ko";
    return `
      <div class="container">
        <div class="page-header">
          <div class="page-eyebrow">${ko ? "오시는 길 및 지원" : "Contact"}</div>
          <h1 class="page-title">Location</h1>
          <p class="page-desc">${
            ko
              ? "부산대학교 나노에너지공학과 Data Intelligence Lab 위치 및 연구실 합류 문의 안내입니다."
              : "Visit Data Intelligence Lab at Pusan National University or reach out regarding graduate and undergraduate research positions."
          }</p>
        </div>

        <div class="location-grid">
          <div>
            <iframe
              class="map-frame"
              title="Pusan National University Samsung Industry-University Cooperation Building"
              src="${D.location.mapSrc}"
              loading="lazy">
            </iframe>
            <div style="margin-top:10px;display:flex;gap:14px;font-size:13.5px;font-weight:600;">
              <a href="${D.location.googleMapUrl}" target="_blank" rel="noopener noreferrer">Google Maps &nearr;</a>
              <a href="${D.location.naverMapUrl}" target="_blank" rel="noopener noreferrer">Naver Map &nearr;</a>
            </div>
          </div>

          <div class="contact-card">
            <h2>Data Intelligence Lab @ PNU</h2>
            <div class="contact-row">
              <strong>Address (Korean)</strong>
              <div>${D.location.addressKo}</div>
            </div>
            <div class="contact-row">
              <strong>Address (English)</strong>
              <div>${D.location.addressEn}</div>
            </div>
            <div class="contact-row">
              <strong>Email</strong>
              <div class="mono">${D.location.email}</div>
            </div>
            <div class="contact-row">
              <strong>Open Positions</strong>
              <div style="font-size:14.5px;color:var(--ink-secondary);">${
                ko ? D.home.openPositionsKo : D.home.openPositionsEn
              }</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const PG_GAMES = [
    {
      id: "superliminal",
      thumb: "assets/pg_game_room101.webp?v=orb43",
      badgeEn: "3D Corridor Metaverse · Interactive Lab",
      badgeKo: "3D 복도형 메타버스 · 인터랙티브 연구실",
      tagsEn: ["Hangar Airlock Door", "mugy Squad & Throw", "1st-Person Matrix Sync"],
      tagsKo: ["격납고 슬라이딩 도어", "mugy 들기·던지기", "1인칭 매트릭스 동기화"],
      titleEn: "Superliminal Meta Laboratory",
      titleKo: "Superliminal Meta Laboratory",
      descEn: "The virtual as reality, reality as virtual.",
      descKo: "The virtual as reality, reality as virtual.",
      playable: true
    },
    {
      id: "coming_soon",
      thumb: "",
      badgeEn: "Upcoming Mini-Game · Slot #02",
      badgeKo: "차기 미니게임 · 슬롯 #02",
      tagsEn: ["Coming Soon", "Materials Arcade"],
      tagsKo: ["준비 중", "연구실 미니게임"],
      titleEn: "Next DI Lab Game (Coming Soon)",
      titleKo: "다음 DI Lab 미니게임 (준비 중)",
      descEn:
        "Reserved Playground slot for upcoming materials-AI & physics mini-games.",
      descKo:
        "새로운 DI Lab 미니게임이 추가될 예정인 플레이그라운드 슬롯입니다.",
      playable: false
    }
  ];

  // Corridor progression from Hangar Door (+14.2) -> North Innermost Core (-20.4)
  // 6 Interactive Research Experience Zones + Innermost PI Office (Dream Exit)
  const PG_STATIONS = [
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
      accent: "#4f46e5"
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
      id: "pi",
      gx: 6.0,
      gy: -0.2,
      shortEn: "07 PI Office",
      shortKo: "07 교수실",
      eyebrowEn: "Innermost Core · Prof. Joonhee Kang",
      eyebrowKo: "복도 최심부 · 강준희 교수님",
      titleEn: "Prof. Joonhee Kang's Office",
      titleKo: "강준희 교수 연구실",
      descEn: "Walk up to Prof. Kang at the end of the corridor and click directly on him to talk and wake up from the dream.",
      descKo: "복도 가장 안쪽으로 걸어가 강준희 교수님 캐릭터를 직접 클릭해 말을 걸면 꿈에서 깨어날지 선택할 수 있습니다.",
      accent: "#0f2942"
    }
  ];

  const PG_NPCS = [
    {
      name: "Prof. Kang",
      nameKo: "강준희 교수님",
      role: "PI",
      topic: "pi",
      gx: 8.1,
      gy: 0.3,
      face: "assets/face_uv_01.jpg?v=orb27",
      color: "#0f2942",
      quotesKo: ["어서 와! 가까이 와서 말을 걸어 보렴", "연구실 체험존은 다 둘러봤니?", "꿈에서 깨어나고 싶다면 나에게 말을 걸어!"],
      quotes: ["Welcome! Come closer and click me to talk", "Did you explore all six research zones?", "Talk to me whenever you want to wake up!"]
    },
    // 01 Knowledge Graph (신가흔, 김보경, 신현지, 서혁진, 석소현)
    {
      name: "Gaheun",
      nameKo: "신가흔",
      role: "Lab Head",
      topic: "kg",
      gx: 8.8,
      gy: 15.6,
      face: "assets/face_uv_06.jpg?v=orb27",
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
      face: "assets/face_uv_10.jpg?v=orb27",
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
      face: "assets/face_uv_05.jpg?v=orb27",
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
      face: "assets/face_uv_13.jpg?v=orb27",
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
      face: "assets/face_uv_12.jpg?v=orb27",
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
      face: "",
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
      face: "assets/face_uv_09.jpg?v=orb27",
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
      face: "assets/face_uv_07.jpg?v=orb27",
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
      face: "assets/face_uv_04.jpg?v=orb27",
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
      face: "assets/face_uv_08.jpg?v=orb27",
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
      gx: 3.0,
      gy: 4.8,
      face: "assets/face_uv_11.jpg?v=orb27",
      color: "#0369a1",
      quotesKo: ["슈퍼컴퓨터 클러스터 가동 중!", "분산 보정 벤치마크 계산 완료!"],
      quotes: ["HPC GPU cluster running at 98%!", "Dispersion benchmark completed!"]
    }
  ];

  function buildActivePlaygroundNpcs() {
    const resolveAsset =
      typeof window.__dilabResolveAsset === "function" ? window.__dilabResolveAsset : (s) => s;
    const normName = (s) =>
      String(s || "")
        .replace(/\s*\(.*?\)/g, "")
        .replace(/\s+/g, "")
        .toLowerCase();

    const hiddenSet = new Set(["화영식", "김민경"]);
    const allMembers = [];
    (LAB_DATA.memberGroups || []).forEach((g) => {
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

  let pgPlayerState = { gx: 4.5, gy: 4.8, targetGx: 4.5, targetGy: 4.8 };

  function renderPlaygroundPanel() {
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
          stats: "Nodes: 12,480 · Relations: 38,910 · Confidence: 99.2%"
        },
        pcec: {
          citation: "Adv. Intell. Discov. 2026, e70151 (Protonic Ceramic KG)",
          triples: [
            "(BCZYYb7111) ──[sinteredAt]──▶ (1450 °C · Dense Perovskite)",
            "(Y/Yb B-Site Dopant) ──[hydratesVacancy]──▶ (OH• Proton Hopping)",
            "(Protonic Electrolyte) ──[delivers]──▶ (24.0 mS/cm @ 600 °C)"
          ],
          stats: "Papers Mined: 8,640 · Extracted Triples: 21,300"
        },
        corpus: {
          citation: "2026 AI Co-Scientist Challenge Korea — Grand Prize Pipeline",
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
          detail: "Li2S : P2S5 : LiCl (5 : 1 : 2 molar) · Gripper Torque 1.8 N·m"
        },
        mix: {
          titleKo: "프로토콜 B · 고에너지 볼밀 혼합 투입",
          titleEn: "Protocol B · Ball-Mill Batch Loading",
          detail: "ZrO2 Media · 550 rpm · Inert Ar Glovebox Atmosphere (< 0.1 ppm)"
        },
        dispense: {
          titleKo: "프로토콜 C · 전해질 용액 마이크로 분주",
          titleEn: "Protocol C · Electrolyte Micro-Dispensing",
          detail: "60 uL LHCE Dosing · Coin/Pouch Cell Assembly Queue Ready"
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
          name: "NCM811 || Graphite-SiO Pouch Cell (1C / 25 °C)",
          metrics: [
            [ko ? "AI 예측 수명 (80% SoH)" : "Predicted 80% SoH Life", "1,440 Cycles"],
            [ko ? "모델 예측 정확도 (R² / RMSE)" : "Test Accuracy (R² / RMSE)", "0.964 / 21 Cycles"],
            [ko ? "핵심 열화 인자 (SHAP #1)" : "Top Descriptor (SHAP #1)", "ΔQ(V)_100-10 Variance"]
          ]
        },
        lfp: {
          name: "LiFePO4 || Graphite Long-Life Cell (2C / 25 °C)",
          metrics: [
            [ko ? "AI 예측 수명 (80% SoH)" : "Predicted 80% SoH Life", "3,280 Cycles"],
            [ko ? "모델 예측 정확도 (R² / RMSE)" : "Test Accuracy (R² / RMSE)", "0.971 / 34 Cycles"],
            [ko ? "핵심 열화 인자 (SHAP #1)" : "Top Descriptor (SHAP #1)", "dQ/dV Peak Shift (3.42 V)"]
          ]
        },
        fastsi: {
          name: "Fast-Charge SiC-Graphite Anode Cell (4C)",
          metrics: [
            [ko ? "AI 예측 수명 (80% SoH)" : "Predicted 80% SoH Life", "920 Cycles (@ 4C)"],
            [ko ? "15분 급속충전 유지율" : "15-min Fast-Charge Ret.", "91.8% @ 500 Cycles"],
            [ko ? "핵심 열화 인자 (SHAP #1)" : "Top Descriptor (SHAP #1)", "CE_initial & R_ct Slope"]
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
          <img src="assets/home_q3.webp?v=li2mno3_v13" alt="Monoclinic Li2MnO3" class="crystal-preview-mini">
          <div style="font-weight:700;font-size:13px;color:var(--navy);margin-bottom:6px;">${escapeHtml(sm.label)}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn secondary ${state.pgLmoStrain === "-2" ? "active" : ""}" data-pg-strain="-2">${ko ? "압축 -2%" : "Strain -2%"}</button>
            <button type="button" class="sim-btn secondary ${state.pgLmoStrain === "0" ? "active" : ""}" data-pg-strain="0">${ko ? "평형 0%" : "Equil. 0%"}</button>
            <button type="button" class="sim-btn secondary ${state.pgLmoStrain === "+2" ? "active" : ""}" data-pg-strain="+2">${ko ? "인장 +2%" : "Strain +2%"}</button>
          </div>
          <div class="sim-output" style="margin-bottom:8px;">
            <div class="slurm-row" style="font-family:inherit;"><span>NEB Li+ Barrier (Ea)</span><strong>${escapeHtml(sm.ea)}</strong></div>
            <div class="slurm-row" style="font-family:inherit;"><span>Local Mechanism</span><strong>${escapeHtml(sm.redox)}</strong></div>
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
          <img src="assets/home_sac.webp?v=sac12" alt="Planar Co-N4 SAC" class="crystal-preview-mini">
          <div style="font-weight:700;font-size:13px;color:var(--navy);margin-bottom:6px;">${escapeHtml(sc.name)}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn secondary ${state.pgSacSite === "con4_strain" ? "active" : ""}" data-pg-sac="con4_strain">${ko ? "변형 Co–N4" : "Strained Co–N4"}</button>
            <button type="button" class="sim-btn secondary ${state.pgSacSite === "con4_flat" ? "active" : ""}" data-pg-sac="con4_flat">${ko ? "평면 Co–N4" : "Planar Co–N4"}</button>
            <button type="button" class="sim-btn secondary ${state.pgSacSite === "mnn4_spin" ? "active" : ""}" data-pg-sac="mnn4_spin">${ko ? "스핀제어 Mn–N4" : "Spin Mn–N4"}</button>
          </div>
          <div class="sim-output" style="margin-bottom:8px;">
            <div class="slurm-row" style="font-family:inherit;"><span>3d Spin State</span><strong>${escapeHtml(sc.spin)}</strong></div>
            <div class="slurm-row" style="font-family:inherit;"><span>Activity</span><strong>${escapeHtml(sc.eta)}</strong></div>
          </div>
          <button type="button" class="sim-btn" id="pg-toggle-sac-spin">
            ${state.pgSacSpinAnim ? (ko ? "3D 스핀 궤도 회전 끄기" : "Pause 3D Spin Orbitals") : ko ? "3D 스핀 궤도 회전 켜기" : "Animate 3D Spin Orbitals"}
          </button>
        </div>
      `;
    }

    return `
      <div class="panel-station-eyebrow">${ko ? st.eyebrowKo : st.eyebrowEn}</div>
      <h2 class="panel-station-title">${ko ? st.titleKo : st.titleEn}</h2>
      <p class="panel-station-desc">${ko ? st.descKo : st.descEn}</p>
      ${bodyHtml}
      <div style="font-size:12px;color:var(--ink-muted);">
        ${ko ? "팁: 캔버스 바닥을 클릭하거나 WASD/방향키로 연구실 안을 자유롭게 걸어다닐 수 있습니다." : "Tip: Click anywhere on the lab floor or use WASD / Arrow keys to walk between benches."}
      </div>
    `;
  }

  function renderPlayground() {
    const ko = state.lang === "ko";
    if (!state.pgActiveGame) {
      return `
        <div class="container playground-shell">
          <div class="page-header" style="margin-bottom:28px;">
            <div class="page-eyebrow">${ko ? "인터랙티브 플레이그라운드 · 아케이드" : "Interactive Playground · Lab Arcade"}</div>
            <h1 class="page-title">DI Lab Playground</h1>
            <p class="page-desc">${
              ko
                ? "Data Intelligence Lab의 연구 세계를 직접 체험해 볼 수 있는 인터랙티브 게임 허브입니다. 플레이할 게임을 클릭해 입장하세요."
                : "Select an interactive experience below to launch into Data Intelligence Lab's virtual worlds and mini-games."
            }</p>
          </div>

          <div class="pg-hub-grid">
            ${PG_GAMES.map((g) => {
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
                <article class="pg-game-card playable" data-launch-game="${g.id}" tabindex="0" role="button" aria-label="${escapeHtml(ko ? g.titleKo : g.titleEn)}">
                  <div class="pg-game-thumb">
                    <img src="${g.thumb}" alt="${escapeHtml(ko ? g.titleKo : g.titleEn)}">
                    <span class="pg-thumb-overlay-pill">${ko ? "클릭하여 입장 ▶" : "Click to Enter ▶"}</span>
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
      `;
    }

    return `
      <div class="container playground-shell">
        <div class="page-header pg-active-header" style="margin-bottom:18px;">
          <div class="pg-header-top-row">
            <button type="button" class="pg-back-btn" id="pg-back-to-hub">
              &larr; ${ko ? "게임 목록으로" : "All Games"}
            </button>
            <div class="page-eyebrow" style="margin-bottom:0;">${ko ? "3D 복도형 디지털 트윈 · 입구 → 최심부" : "3D Corridor Digital Twin · Entrance → Core"}</div>
          </div>
          <div class="pg-title-row" style="margin-top:8px;">
            <h1 class="page-title">${escapeHtml(
              ((g) => (g ? (ko ? g.titleKo : g.titleEn) : "Superliminal Meta Laboratory"))(
                PG_GAMES.find((x) => x.id === state.pgActiveGame)
              )
            )}</h1>
            ${renderLikeButtonHtml(state.pgActiveGame)}
          </div>
          <p class="page-desc">The virtual as reality, reality as virtual.</p>
        </div>

        <div class="playground-toolbar">
          <div class="station-chips">
            ${PG_STATIONS.map(
              (s) => {
                const visited = state.pgVisitedZones.includes(s.id);
                return `
              <button type="button" class="station-chip ${state.pgStation === s.id ? "active" : ""} ${visited ? "visited" : ""}" data-pg-tp="${s.id}">
                ${ko ? s.shortKo : s.shortEn}
              </button>
            `;
              }
            ).join("")}
          </div>
          <span class="pg-explore-pill ${state.pgVisitedZones.length >= 6 ? "complete" : ""}" id="pg-explore-pill">
            ${ko ? `탐험 진행: ${state.pgVisitedZones.length} / 6` : `Explored: ${state.pgVisitedZones.length} / 6`}
          </span>
        </div>

        <div class="playground-grid">
          <div class="metaverse-stage-wrap">
            <div class="metaverse-viewport">
              <canvas id="metaverse-canvas" tabindex="0" aria-label="DI Lab 3D Playground Canvas"></canvas>
              <canvas id="pg-minimap" class="pg-minimap" width="104" height="188" aria-hidden="true"></canvas>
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
                      ? "‘네’를 선택하면 1인칭 꿈속 시점을 종료하고 3인칭 상공 전체뷰로 깨어납니다."
                      : "Choose ‘Yes’ to exit the 1st-person dream and wake up into the 3rd-person whole-lab view."
                  }</div>
                  <div class="pg-dream-actions">
                    <button type="button" class="pg-dream-btn yes" id="pg-dream-yes">${ko ? "네" : "Yes"}</button>
                    <button type="button" class="pg-dream-btn no" id="pg-dream-no">${ko ? "아니오" : "No"}</button>
                  </div>
                </div>
              </div>
              <div class="matrix-sync-overlay" id="pg-matrix-overlay" aria-hidden="true">
                <canvas id="pg-matrix-rain"></canvas>
                <div class="matrix-terminal-box" id="pg-matrix-log"></div>
              </div>
            </div>
            <div class="metaverse-hud">
              <span>${
                ko
                  ? "강준희 교수님 클릭: 대화(꿈 깨기) · 멤버 클릭: 들기 · 우클릭: 던지기 · R: 호루라기"
                  : "Click Prof. Kang: Talk (Wake Up) · Click Member: Pick Up · Right-Click/Space: Throw · R: Whistle"
              }</span>
              <div class="metaverse-dpad">
                <div class="metaverse-actions-group">
                  <button type="button" class="dpad-btn fp-btn" id="pg-fp-toggle" style="display:none;" title="Re-enter 1st-Person Dream">${ko ? "꿈속 재접속" : "Re-enter Dream"}</button>
                  <span class="pikmin-hud-badge" id="pg-pikmin-badge">${ko ? "동료 0명" : "Squad: 0"}</span>
                  <button type="button" class="dpad-btn pikmin-btn" id="pg-whistle-btn" title="Whistle Gather (R)">${ko ? "호루라기" : "Whistle(R)"}</button>
                  <button type="button" class="dpad-btn pikmin-btn" id="pg-throw-btn" title="Throw (Space)">${ko ? "던지기" : "Throw"}</button>
                  <button type="button" class="dpad-btn action-pill" id="pg-drop-btn" title="Release All (Q)">${ko ? "내려놓기" : "Drop"}</button>
                  <button type="button" class="dpad-btn action-pill" id="pg-expand-toggle" title="Expand 3D Viewport">${ko ? "와이드뷰" : "Wide Stage"}</button>
                  <button type="button" class="dpad-btn action-pill sfx-btn" id="pg-sfx-toggle" title="Toggle Sound FX">${state.pgMuted ? "SFX Off" : "SFX On"}</button>
                  <button type="button" class="dpad-btn action-pill" id="pg-cam-toggle" style="display:none;" title="Reset Overhead Whole-Lab View">${ko ? "전체뷰" : "Overview"}</button>
                </div>
                <div class="metaverse-arrow-pad" role="group" aria-label="Directional Controls">
                  <button type="button" class="dpad-btn dpad-arrow dpad-up" data-dpad="0,-1" title="Forward / Up">&uarr;</button>
                  <button type="button" class="dpad-btn dpad-arrow dpad-left" data-dpad="-1,0" title="Left">&larr;</button>
                  <button type="button" class="dpad-btn dpad-arrow dpad-down" data-dpad="0,1" title="Backward / Down">&darr;</button>
                  <button type="button" class="dpad-btn dpad-arrow dpad-right" data-dpad="1,0" title="Right">&rarr;</button>
                </div>
              </div>
            </div>
          </div>

          <aside class="metaverse-panel" id="metaverse-panel">
            ${renderPlaygroundPanel()}
          </aside>
        </div>
      </div>
    `;
  }

  function refreshPlaygroundPanelOnly() {
    const panel = document.getElementById("metaverse-panel");
    if (!panel) return;
    panel.innerHTML = renderPlaygroundPanel();
    document.querySelectorAll("[data-pg-tp]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-pg-tp") === state.pgStation);
    });
    bindPlaygroundPanelControls();
  }

  function bindPlaygroundPanelControls() {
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
    document.querySelectorAll("#metaverse-panel [data-cover-img]").forEach((el) => {
      el.addEventListener("click", () => {
        openLightbox(el.getAttribute("data-cover-img"), el.getAttribute("data-cover-title"), "");
      });
    });
  }

  async function initPlaygroundCanvas() {
    if (pgCleanupFn) {
      pgCleanupFn();
      pgCleanupFn = null;
    }
    const canvas = document.getElementById("metaverse-canvas");
    if (!canvas) return;

    const tokenAtStart = asyncMountToken;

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

    const expandBtn = document.getElementById("pg-expand-toggle");
    const pgGrid = document.querySelector(".playground-grid");
    if (expandBtn && pgGrid) {
      expandBtn.addEventListener("click", () => {
        pgGrid.classList.toggle("stage-expanded");
      });
    }

    const sfxBtn = document.getElementById("pg-sfx-toggle");
    if (sfxBtn) {
      sfxBtn.addEventListener("click", () => {
        state.pgMuted = !state.pgMuted;
        sfxBtn.textContent = state.pgMuted ? "SFX Off" : "SFX On";
      });
    }

    bindPlaygroundPanelControls();

    const loadingEl = document.getElementById("pg-loading-overlay");
    try {
      if (typeof window.DILabFaceCrop !== "object") {
        await loadScriptOnce(`js/face_crop.js?v=${ASSET_VER}`);
      }
      if (typeof window.initDILabPlayground3D !== "function") {
        await loadScriptOnce(`js/three.min.js?v=${ASSET_VER}`);
        await loadScriptOnce(`js/playground3d.js?v=${ASSET_VER}`);
      }
    } catch (err) {
      if (loadingEl) {
        loadingEl.innerHTML = `<div class="pg-loading-text">${escapeHtml(err.message)}</div>`;
      }
      return;
    }
    if (tokenAtStart !== asyncMountToken || !document.getElementById("metaverse-canvas")) return;
    if (loadingEl) loadingEl.classList.remove("active");

    if (typeof window.initDILabPlayground3D === "function") {
      markZoneVisited(state.pgStation);
      pgCleanupFn = window.initDILabPlayground3D({
        canvas,
        getState: () => state,
        stations: PG_STATIONS,
        npcs: buildActivePlaygroundNpcs(),
        onExploreZone: (zoneId) => markZoneVisited(zoneId),
        onSelectStation: (stationId) => {
          markZoneVisited(stationId);
          if (state.pgStation !== stationId) {
            state.pgStation = stationId;
            refreshPlaygroundPanelOnly();
          }
        }
      });
    }
  }

  function bindDynamicEvents() {
    // Cover cards & Hero quad tiles (multi-image gallery enabled)
    const coverEls = Array.from(document.querySelectorAll("[data-cover-img]"));
    const coverGallery = coverEls.map((el) => ({
      src: el.getAttribute("data-cover-img"),
      title: el.getAttribute("data-cover-title") || "",
      date: ""
    }));
    coverEls.forEach((el, idx) => {
      el.addEventListener("click", () => {
        openLightbox(
          el.getAttribute("data-cover-img"),
          el.getAttribute("data-cover-title"),
          "",
          coverGallery,
          idx
        );
      });
    });

    // News thumbnails (multi-image gallery enabled)
    const newsImgEls = Array.from(document.querySelectorAll(".news-thumbs img"));
    const newsGallery = newsImgEls.map((img) => ({
      src: img.src,
      title: img.getAttribute("data-lb-title") || "",
      date: img.getAttribute("data-lb-date") || ""
    }));
    newsImgEls.forEach((img, idx) => {
      img.addEventListener("click", () => {
        openLightbox(
          img.src,
          img.getAttribute("data-lb-title"),
          img.getAttribute("data-lb-date"),
          newsGallery,
          idx
        );
      });
    });

    // Photo gallery cards (multi-image gallery enabled)
    const photoCards = Array.from(document.querySelectorAll(".photo-card"));
    const photoGallery = photoCards.map((card) => ({
      src: card.getAttribute("data-lb-src"),
      title: card.getAttribute("data-lb-title") || "",
      date: card.getAttribute("data-lb-date") || ""
    }));
    photoCards.forEach((card, idx) => {
      card.addEventListener("click", () => {
        openLightbox(
          card.getAttribute("data-lb-src"),
          card.getAttribute("data-lb-title"),
          card.getAttribute("data-lb-date"),
          photoGallery,
          idx
        );
      });
    });

    // Publications filters
    document.querySelectorAll("[data-pub-year]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pubYear = btn.getAttribute("data-pub-year");
        render();
      });
    });

    const pubSearch = document.getElementById("pub-search");
    if (pubSearch) {
      pubSearch.addEventListener("input", (e) => {
        state.pubQuery = e.target.value;
        const resultsEl = document.getElementById("pub-results");
        if (resultsEl) resultsEl.innerHTML = buildPubResultsHtml();
      });
    }

    // News filters
    document.querySelectorAll("[data-news-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.newsFilter = btn.getAttribute("data-news-filter");
        render();
      });
    });

    // Photo filters
    document.querySelectorAll("[data-photo-year]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.photoYear = btn.getAttribute("data-photo-year");
        render();
      });
    });

    initScrollReveals();
    initOrbitalChronicleCanvas();
    initPlaygroundCanvas();
    if (state.route === "admin") {
      if (typeof window.bindDILabAdminEvents === "function") {
        window.bindDILabAdminEvents(render);
      } else {
        const tokenAtStart = asyncMountToken;
        Promise.all([
          loadScriptOnce(`js/face_crop.js?v=${ASSET_VER}`),
          loadScriptOnce(`js/admin.js?v=${ASSET_VER}`)
        ]).then(() => {
          if (tokenAtStart === asyncMountToken && state.route === "admin") render();
        });
      }
    }

    // Game heart reaction buttons & Playground Hub cards
    document.querySelectorAll("[data-like-game]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleGameLike(btn.getAttribute("data-like-game"));
      });
    });
    if (state.route === "playground") {
      PG_GAMES.filter((g) => g.playable).forEach((g) => fetchGameLikes(g.id));
    }

    // Playground Game Hub launcher cards & Back-to-Hub button
    document.querySelectorAll("[data-launch-game]").forEach((card) => {
      const launch = (e) => {
        if (e && e.target && e.target.closest("[data-like-game]")) return;
        state.pgActiveGame = card.getAttribute("data-launch-game");
        state.pgStation = "kg";
        render();
        window.scrollTo({ top: 0, behavior: "instant" });
      };
      card.addEventListener("click", launch);
      card.addEventListener("keydown", (e) => {
        if (e.target && e.target.closest("[data-like-game]")) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          launch(e);
        }
      });
    });

    const backToHubBtn = document.getElementById("pg-back-to-hub");
    if (backToHubBtn) {
      backToHubBtn.addEventListener("click", () => {
        state.pgActiveGame = null;
        render();
        window.scrollTo({ top: 0, behavior: "instant" });
      });
    }
  }

  function render() {
    asyncMountToken++;
    document.documentElement.lang = state.lang;
    if (pgCleanupFn) {
      pgCleanupFn();
      pgCleanupFn = null;
    }
    if (orbCleanupFn) {
      orbCleanupFn();
      orbCleanupFn = null;
    }
    if (headerBrandSlot) {
      headerBrandSlot.innerHTML = OFFICIAL_LOGO_SVG;
    }
    if (footerBrandSlot) {
      footerBrandSlot.innerHTML = OFFICIAL_LOGO_DARK_BG_SVG;
    }
    navLinks.forEach((link) => {
      link.classList.toggle("active", link.getAttribute("data-route") === state.route);
    });

    let html = "";
    switch (state.route) {
      case "members":
        html = renderMembers();
        break;
      case "research":
        html = renderResearch();
        break;
      case "publications":
        html = renderPublications();
        break;
      case "news":
        html = renderNews();
        break;
      case "photo":
        html = renderPhoto();
        break;
      case "location":
        html = renderLocation();
        break;
      case "playground":
        html = renderPlayground();
        break;
      case "admin":
        html =
          typeof window.renderDILabAdmin === "function"
            ? window.renderDILabAdmin()
            : `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">DI LAB STUDIO</div><p style="margin:0;color:var(--ink-secondary);">${
                state.lang === "ko" ? "관리자 모듈을 불러오는 중입니다..." : "Loading Admin Studio..."
              }</p></div></div>`;
        break;
      default:
        html = renderHome();
        break;
    }

    main.innerHTML = html;
    bindDynamicEvents();
  }

  function syncRouteFromHash() {
    const hash = (window.location.hash || "#home").replace("#", "").toLowerCase();
    const valid = ["home", "members", "research", "publications", "news", "photo", "location", "playground", "admin"];
    state.route = valid.includes(hash) ? hash : "home";
    navEl.classList.remove("open");
    navToggle.setAttribute("aria-expanded", "false");
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  const pgNavLink = document.querySelector('.nav-link[data-route="playground"]');
  if (pgNavLink) {
    pgNavLink.addEventListener("click", () => {
      if (state.route === "playground" && state.pgActiveGame) {
        state.pgActiveGame = null;
        render();
      }
    });
  }

  window.addEventListener("hashchange", syncRouteFromHash);
  fetchOpenAlexMetrics();
  syncRouteFromHash();
})();
