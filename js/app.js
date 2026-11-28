(function () {
  const D = window.LAB_DATA;
  const main = document.getElementById("app-main");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));
  const navEl = document.getElementById("site-nav");
  const navToggle = document.getElementById("nav-toggle");
  const langBtn = document.getElementById("lang-toggle");
  const logoStudioBtn = document.getElementById("logo-studio-toggle");
  const headerBrandSlot = document.getElementById("header-brand-mark");

  const LOGO_CONCEPTS = [
    {
      id: "w4",
      name: "W4 · Bauhaus Geometry (D | I)",
      descEn: "Minimalist geometric reduction—balanced ink semicircle & cobalt bar.",
      descKo: "불필요한 장식을 완전히 덜어낸 바우하우스 스타일의 기하학적 D | I",
      file: "assets/logos/logo_w4_bauhaus_di.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <path d="M22 24 H44 C64 24 78 39 78 60 C78 81 64 96 44 96 H22 V24 Z" fill="#0f2537"/>
        <rect x="86" y="24" width="14" height="72" rx="7" fill="#005bac"/>
      </svg>`
    },
    {
      id: "w1",
      name: "W1 · Swiss Editorial (DI | ■)",
      descEn: "ETH / EPFL-inspired clean typography with a hairline rule and cobalt anchor.",
      descKo: "스위스 공대 스타일의 단정한 DI 타이포그래피와 코발트 포인트",
      file: "assets/logos/logo_w1_swiss_editorial.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <rect x="8" y="8" width="104" height="104" rx="8" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5"/>
        <path fill-rule="evenodd" clip-rule="evenodd" d="M24 38 H40 C52 38 59 46 59 60 C59 74 52 82 40 82 H24 V38 Z M31.5 45 V75 H39.5 C47 75 51 69.5 51 60 C51 50.5 47 45 39.5 45 H31.5 Z" fill="#0f2537"/>
        <rect x="65" y="38" width="7.5" height="44" fill="#0f2537"/>
        <line x1="81" y1="34" x2="81" y2="86" stroke="#cbd5e1" stroke-width="1.5"/>
        <rect x="89" y="54" width="12" height="12" rx="1.5" fill="#005bac"/>
      </svg>`
    },
    {
      id: "w2",
      name: "W2 · Intersection Lens",
      descEn: "Quiet Pentagram-style intersecting circles with understated proportion.",
      descKo: "절제된 비례의 두 원이 교차하는 담백한 연구소 심볼",
      file: "assets/logos/logo_w2_minimal_intersection.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <path d="M60 33.47 A30 30 0 0 1 60 86.53 A30 30 0 0 1 60 33.47 Z" fill="#005bac"/>
        <circle cx="46" cy="60" r="30" stroke="#0f2537" stroke-width="2.6"/>
        <circle cx="74" cy="60" r="30" stroke="#0f2537" stroke-width="2.6"/>
      </svg>`
    },
    {
      id: "w3",
      name: "W3 · Editorial Serif Frame",
      descEn: "Classic academic double-rule frame pairing serif D with sans-serif I.",
      descKo: "학술지 판형 느낌의 프레임에 세리프 D와 산세리프 I를 조화시킨 시안",
      file: "assets/logos/logo_w3_editorial_serif.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <rect x="10" y="10" width="100" height="100" fill="#ffffff" stroke="#0f2537" stroke-width="2.4"/>
        <rect x="15" y="15" width="90" height="90" stroke="#cbd5e1" stroke-width="1"/>
        <path d="M28 40 H44 C57 40 65 48 65 60 C65 72 57 80 44 80 H28" stroke="#0f2537" stroke-width="2.4"/>
        <line x1="33" y1="40" x2="33" y2="80" stroke="#0f2537" stroke-width="5.2"/>
        <line x1="26" y1="40" x2="39" y2="40" stroke="#0f2537" stroke-width="2.2"/>
        <line x1="26" y1="80" x2="39" y2="80" stroke="#0f2537" stroke-width="2.2"/>
        <line x1="81" y1="40" x2="81" y2="80" stroke="#005bac" stroke-width="5.4"/>
        <line x1="74" y1="40" x2="88" y2="40" stroke="#005bac" stroke-width="2.2"/>
        <line x1="74" y1="80" x2="88" y2="80" stroke="#005bac" stroke-width="2.2"/>
      </svg>`
    },
    {
      id: "w5",
      name: "W5 · 3×3 Precision Grid",
      descEn: "Architectural 3×3 dot grid with single-weight continuous DI lines.",
      descKo: "정교한 3×3 그리드 위에 단일 선 두께로 그려낸 미니멀 DI 마크",
      file: "assets/logos/logo_w5_dot_grid.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <circle cx="28" cy="28" r="2.2" fill="#cbd5e1"/>
        <circle cx="60" cy="28" r="2.2" fill="#cbd5e1"/>
        <circle cx="92" cy="28" r="5" fill="#005bac"/>
        <circle cx="28" cy="60" r="2.2" fill="#cbd5e1"/>
        <circle cx="60" cy="60" r="2.2" fill="#cbd5e1"/>
        <circle cx="92" cy="60" r="2.2" fill="#cbd5e1"/>
        <circle cx="28" cy="92" r="2.2" fill="#cbd5e1"/>
        <circle cx="60" cy="92" r="2.2" fill="#cbd5e1"/>
        <circle cx="92" cy="92" r="2.2" fill="#cbd5e1"/>
        <path d="M28 28 V92 H46 C62 92 70 80 70 60 C70 40 62 28 46 28 H28 Z" stroke="#0f2537" stroke-width="6.5" stroke-linejoin="round"/>
        <line x1="92" y1="45" x2="92" y2="92" stroke="#0f2537" stroke-width="6.5" stroke-linecap="round"/>
      </svg>`
    },
    {
      id: "w6",
      name: "W6 · Harmonic Contour",
      descEn: "Fraunhofer-style parallel linework with a calm central curve.",
      descKo: "독일 프라운호퍼 연구소 스타일의 정제된 평행 곡선 심볼",
      file: "assets/logos/logo_w6_parallel_lines.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <path d="M14 42 H36 C47 42, 52 24, 60 24 C68 24, 73 42, 84 42 H106" stroke="#0f2537" stroke-width="3" stroke-linecap="round"/>
        <path d="M14 54 H34 C46 54, 51 36, 60 36 C69 36, 74 54, 86 54 H106" stroke="#005bac" stroke-width="3" stroke-linecap="round"/>
        <path d="M14 66 H36 C47 66, 52 50, 60 50 C68 50, 73 66, 84 66 H106" stroke="#0f2537" stroke-width="3" stroke-linecap="round"/>
        <path d="M14 78 H38 C48 78, 53 66, 60 66 C67 66, 72 78, 82 78 H106" stroke="#64748b" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="14" y1="90" x2="106" y2="90" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>
      </svg>`
    },
    {
      id: "w7",
      name: "W7 · Split Seal (DI | LAB)",
      descEn: "Balanced two-chamber horizontal badge built for papers and PPT footers.",
      descKo: "논문 그림과 발표 슬라이드 하단에 얹기 좋은 분할 실(Seal) 마크",
      file: "assets/logos/logo_w7_pill_badge.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <rect x="8" y="34" width="104" height="52" rx="6" fill="#ffffff" stroke="#0f2537" stroke-width="2.4"/>
        <path d="M8 40 C8 36.7 10.7 34 14 34 H58 V86 H14 C10.7 86 8 83.3 8 80 V40 Z" fill="#0f2537"/>
        <path fill-rule="evenodd" clip-rule="evenodd" d="M18 47 H28 C35.5 47 39.5 52 39.5 60 C39.5 68 35.5 73 28 73 H18 V47 Z M22.5 51.5 V68.5 H27.5 C32 68.5 34.5 65.5 34.5 60 C34.5 54.5 32 51.5 27.5 51.5 H22.5 Z" fill="#ffffff"/>
        <rect x="44" y="47" width="4.5" height="26" fill="#ffffff"/>
        <path d="M66 51 V69 H74" stroke="#005bac" stroke-width="3.2" stroke-linecap="square"/>
        <path d="M77 69 L82.5 51 L88 69 M78.8 64 H86.2" stroke="#0f2537" stroke-width="2.8" stroke-linecap="square" stroke-linejoin="round"/>
        <path d="M92 51 V69 H99 C102 69 103.5 67 103.5 64 C103.5 61.5 102 60 99 59.5 C101.5 59 103 57.5 103 55 C103 52.5 101.5 51 98.5 51 H92 Z M92 59.5 H99" stroke="#0f2537" stroke-width="2.8" stroke-linejoin="round"/>
      </svg>`
    },
    {
      id: "w8",
      name: "W8 · Matrix Frame [ DI ]",
      descEn: "Quiet typographic bracket frame—understated and immediately legible.",
      descKo: "과하지 않은 수식 괄호 프레임 속에 깔끔한 DI를 담은 시안",
      file: "assets/logos/logo_w8_matrix_brackets.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <path d="M30 28 H18 V92 H30" stroke="#005bac" stroke-width="3.4" stroke-linecap="square"/>
        <path d="M90 28 H102 V92 H90" stroke="#005bac" stroke-width="3.4" stroke-linecap="square"/>
        <path fill-rule="evenodd" clip-rule="evenodd" d="M36 41 H51 C62.5 41 69 48.5 69 60 C69 71.5 62.5 79 51 79 H36 V41 Z M43 47.5 V72.5 H50.5 C57.5 72.5 61.5 67.5 61.5 60 C61.5 52.5 57.5 47.5 50.5 47.5 H43 Z" fill="#0f2537"/>
        <rect x="76" y="41" width="7.2" height="38" fill="#0f2537"/>
      </svg>`
    },
    {
      id: "k",
      name: "K · Lowercase 'di' Mark",
      descEn: "Clean lowercase wordmark with a subtle cobalt point.",
      descKo: "유럽 공대 스타일의 소문자 'di' 타이포그래피 시안",
      file: "assets/logos/concept_k_swiss_typographic.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <rect x="8" y="8" width="104" height="104" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
        <circle cx="43" cy="70" r="18" stroke="#0f2942" stroke-width="8.5"/>
        <line x1="61" y1="26" x2="61" y2="88" stroke="#0f2942" stroke-width="8.5" stroke-linecap="round"/>
        <line x1="84" y1="53" x2="84" y2="88" stroke="#0f2942" stroke-width="8.5" stroke-linecap="round"/>
        <path d="M61 32 C68 23, 79 24, 84 34" stroke="#005bac" stroke-width="3" stroke-linecap="round"/>
        <circle cx="84" cy="36" r="6.5" fill="#005bac"/>
      </svg>`
    },
    {
      id: "a",
      name: "A · Hexagonal Lattice",
      descEn: "Clean hexagonal graph structure.",
      descKo: "단정한 육각 격자 구조 심볼",
      file: "assets/logos/concept_a_lattice_gnn.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <polygon points="60,12 101.6,36 101.6,84 60,108 18.4,84 18.4,36" stroke="#0f2942" stroke-width="3.2" stroke-linejoin="round" fill="#f8fafc"/>
        <line x1="60" y1="12" x2="60" y2="60" stroke="#94a3b8" stroke-width="2.2"/>
        <line x1="101.6" y1="36" x2="60" y2="60" stroke="#005bac" stroke-width="2.6"/>
        <line x1="101.6" y1="84" x2="60" y2="60" stroke="#94a3b8" stroke-width="2.2"/>
        <line x1="60" y1="108" x2="60" y2="60" stroke="#005bac" stroke-width="2.6"/>
        <line x1="18.4" y1="84" x2="60" y2="60" stroke="#94a3b8" stroke-width="2.2"/>
        <line x1="18.4" y1="36" x2="60" y2="60" stroke="#005bac" stroke-width="2.6"/>
        <circle cx="60" cy="12" r="5.5" fill="#0f2942"/>
        <circle cx="101.6" cy="36" r="6.5" fill="#005bac"/>
        <circle cx="101.6" cy="84" r="5.5" fill="#0f2942"/>
        <circle cx="60" cy="108" r="6.5" fill="#005bac"/>
        <circle cx="18.4" cy="84" r="5.5" fill="#0f2942"/>
        <circle cx="18.4" cy="36" r="6.5" fill="#005bac"/>
        <circle cx="60" cy="60" r="11" fill="#0f2942"/>
        <circle cx="60" cy="60" r="4.5" fill="#ffffff"/>
      </svg>`
    },
    {
      id: "d",
      name: "D · Octahedron Prism",
      descEn: "Minimal isometric octahedron.",
      descKo: "절제된 아이소메트릭 팔면체 심볼",
      file: "assets/logos/concept_d_octahedron.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <line x1="60" y1="14" x2="36" y2="54" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="3 3"/>
        <line x1="60" y1="106" x2="36" y2="54" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="3 3"/>
        <line x1="20" y1="64" x2="36" y2="54" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="3 3"/>
        <line x1="100" y1="56" x2="36" y2="54" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="3 3"/>
        <polygon points="60,14 20,64 76,72" fill="#005bac" fill-opacity="0.08"/>
        <polygon points="60,14 76,72 100,56" fill="#0f2942" fill-opacity="0.12"/>
        <polygon points="60,14 20,64 60,106 100,56" stroke="#0f2942" stroke-width="3" stroke-linejoin="round"/>
        <line x1="60" y1="14" x2="76" y2="72" stroke="#0f2942" stroke-width="3"/>
        <line x1="60" y1="106" x2="76" y2="72" stroke="#0f2942" stroke-width="3"/>
        <line x1="20" y1="64" x2="76" y2="72" stroke="#005bac" stroke-width="2.8"/>
        <line x1="76" y1="72" x2="100" y2="56" stroke="#005bac" stroke-width="2.8"/>
        <circle cx="60" cy="60" r="8" fill="#005bac"/>
        <circle cx="60" cy="60" r="3" fill="#ffffff"/>
        <circle cx="60" cy="14" r="5" fill="#0f2942"/>
        <circle cx="60" cy="106" r="5" fill="#0f2942"/>
        <circle cx="20" cy="64" r="5" fill="#0f2942"/>
        <circle cx="100" cy="56" r="5" fill="#0f2942"/>
        <circle cx="76" cy="72" r="5.8" fill="#005bac" stroke="#ffffff" stroke-width="1.5"/>
      </svg>`
    },
    {
      id: "c",
      name: "C · Navy Monogram",
      descEn: "Rounded navy emblem with geometric DI.",
      descKo: "네이비 스퀘어 안에 DI를 담은 기본 엠블럼",
      file: "assets/logos/concept_c_monogram_grid.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <rect x="10" y="10" width="100" height="100" rx="16" fill="#0f2942"/>
        <rect x="15.5" y="15.5" width="89" height="89" rx="12" stroke="rgba(255,255,255,0.18)" stroke-width="1.2"/>
        <path d="M30 34 H50 C64.5 34 73 43.5 73 60 C73 76.5 64.5 86 50 86 H30 V34 Z" stroke="#ffffff" stroke-width="7.2" stroke-linejoin="round"/>
        <line x1="87" y1="34" x2="87" y2="86" stroke="#ffffff" stroke-width="7.2" stroke-linecap="round"/>
        <line x1="43" y1="53" x2="54" y2="60" stroke="#93c5fd" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="54" y1="60" x2="43" y2="67" stroke="#93c5fd" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="43" cy="53" r="3.4" fill="#ffffff"/>
        <circle cx="54" cy="60" r="3.8" fill="#60a5fa"/>
        <circle cx="43" cy="67" r="3.4" fill="#ffffff"/>
      </svg>`
    },
    {
      id: "b",
      name: "B · Quantum Orbital",
      descEn: "Orbital rings",
      descKo: "오비탈",
      file: "assets/logos/concept_b_quantum_orbital.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <circle cx="60" cy="60" r="48" fill="#f8fafc" stroke="#e2e8f0" stroke-width="2"/>
        <ellipse cx="60" cy="60" rx="42" ry="15.5" transform="rotate(-30 60 60)" stroke="#0f2942" stroke-width="2.8"/>
        <ellipse cx="60" cy="60" rx="42" ry="15.5" transform="rotate(30 60 60)" stroke="#005bac" stroke-width="2.8"/>
        <ellipse cx="60" cy="60" rx="42" ry="15.5" transform="rotate(90 60 60)" stroke="#64748b" stroke-width="2.2" stroke-dasharray="4 3"/>
        <circle cx="24" cy="39" r="4.8" fill="#005bac" stroke="#ffffff" stroke-width="1.5"/>
        <circle cx="96" cy="81" r="4.8" fill="#005bac" stroke="#ffffff" stroke-width="1.5"/>
        <circle cx="96" cy="39" r="4.8" fill="#0f2942" stroke="#ffffff" stroke-width="1.5"/>
        <circle cx="60" cy="18" r="4.5" fill="#475569" stroke="#ffffff" stroke-width="1.5"/>
        <circle cx="60" cy="60" r="10.5" fill="#0f2942"/>
        <circle cx="60" cy="60" r="4" fill="#ffffff"/>
      </svg>`
    },
    {
      id: "e",
      name: "E · PES Curve",
      descEn: "Energy surface",
      descKo: "에너지 곡선",
      file: "assets/logos/concept_e_pes_landscape.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <rect x="10" y="10" width="100" height="100" rx="14" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
        <path d="M18 36 C34 26, 48 44, 60 44 C72 44, 86 26, 102 36" stroke="#cbd5e1" stroke-width="1.8" fill="none"/>
        <path d="M18 84 C34 94, 48 76, 60 76 C72 76, 86 94, 102 84" stroke="#cbd5e1" stroke-width="1.8" fill="none"/>
        <ellipse cx="32" cy="60" rx="14" ry="18" stroke="#94a3b8" stroke-width="1.6" stroke-dasharray="3 2"/>
        <ellipse cx="88" cy="60" rx="14" ry="18" stroke="#94a3b8" stroke-width="1.6" stroke-dasharray="3 2"/>
        <path d="M28 66 C42 66, 48 42, 60 42 C72 42, 78 66, 92 66" stroke="#0f2942" stroke-width="3.6" stroke-linecap="round"/>
        <circle cx="28" cy="66" r="6" fill="#0f2942"/>
        <circle cx="92" cy="66" r="6" fill="#005bac"/>
        <circle cx="60" cy="42" r="5.5" fill="#ffffff" stroke="#005bac" stroke-width="3"/>
      </svg>`
    },
    {
      id: "f",
      name: "F · 3D Unit Cell",
      descEn: "Cubic cell",
      descKo: "단위 격자",
      file: "assets/logos/concept_f_cubic_perovskite.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <polygon points="60,14 100,37 60,60 20,37" fill="#eff6ff"/>
        <polygon points="20,37 60,60 60,106 20,84" fill="#f8fafc"/>
        <polygon points="60,60 100,37 100,84 60,106" fill="#e2e8f0" fill-opacity="0.45"/>
        <polygon points="60,14 100,37 100,84 60,106 20,84 20,37" stroke="#0f2942" stroke-width="3" stroke-linejoin="round"/>
        <polyline points="20,37 60,60 100,37" stroke="#0f2942" stroke-width="2.6" stroke-linejoin="round"/>
        <line x1="60" y1="60" x2="60" y2="106" stroke="#005bac" stroke-width="4" stroke-linecap="round"/>
        <path d="M29 50 V76 L49 66 V59 Z" fill="#0f2942"/>
        <circle cx="60" cy="60" r="6.8" fill="#005bac" stroke="#ffffff" stroke-width="1.8"/>
      </svg>`
    },
    {
      id: "g",
      name: "G · Layered Slab",
      descEn: "Intercalation",
      descKo: "층상 소재",
      file: "assets/logos/concept_g_intercalation_layers.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <polygon points="60,18 104,34 60,50 16,34" fill="#0f2942"/>
        <polygon points="16,34 60,50 60,56 16,40" fill="#1e4268"/>
        <polygon points="60,50 104,34 104,40 60,56" fill="#0a1c2e"/>
        <path d="M26 62 C44 56, 76 68, 94 62" stroke="#93c5fd" stroke-width="2.2" stroke-dasharray="4 3"/>
        <circle cx="34" cy="61" r="6" fill="#005bac"/>
        <circle cx="60" cy="62" r="7.2" fill="#005bac" stroke="#ffffff" stroke-width="1.6"/>
        <circle cx="86" cy="61" r="6" fill="#3b82f6"/>
        <polygon points="60,72 104,88 60,104 16,88" fill="#0f2942"/>
        <polygon points="16,88 60,104 60,110 16,94" fill="#1e4268"/>
        <polygon points="60,104 104,88 104,94 60,110" fill="#0a1c2e"/>
      </svg>`
    },
    {
      id: "h",
      name: "H · Convergence",
      descEn: "Data to crystal",
      descKo: "역설계",
      file: "assets/logos/concept_h_inverse_funnel.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <circle cx="20" cy="30" r="4" fill="#94a3b8"/>
        <circle cx="30" cy="46" r="4.5" fill="#64748b"/>
        <circle cx="18" cy="62" r="3.8" fill="#94a3b8"/>
        <circle cx="31" cy="76" r="4.2" fill="#64748b"/>
        <circle cx="21" cy="90" r="3.8" fill="#94a3b8"/>
        <line x1="20" y1="30" x2="54" y2="60" stroke="#cbd5e1" stroke-width="1.8"/>
        <line x1="30" y1="46" x2="54" y2="60" stroke="#cbd5e1" stroke-width="1.8"/>
        <line x1="18" y1="62" x2="54" y2="60" stroke="#94a3b8" stroke-width="1.8"/>
        <line x1="31" y1="76" x2="54" y2="60" stroke="#cbd5e1" stroke-width="1.8"/>
        <line x1="21" y1="90" x2="54" y2="60" stroke="#cbd5e1" stroke-width="1.8"/>
        <circle cx="54" cy="60" r="9" fill="#005bac"/>
        <circle cx="54" cy="60" r="3.5" fill="#ffffff"/>
        <line x1="54" y1="60" x2="86" y2="34" stroke="#0f2942" stroke-width="2.6"/>
        <line x1="54" y1="60" x2="86" y2="86" stroke="#0f2942" stroke-width="2.6"/>
        <polygon points="86,34 104,60 86,86 68,60" fill="#eff6ff" stroke="#0f2942" stroke-width="2.8" stroke-linejoin="round"/>
      </svg>`
    },
    {
      id: "i",
      name: "I · Shield Crest",
      descEn: "Academic shield",
      descKo: "방패 문장",
      file: "assets/logos/concept_i_academic_crest.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <path d="M22 18 H98 V56 C98 83 78 99 60 107 C42 99 22 83 22 56 V18 Z" fill="#0f2942"/>
        <path d="M40 37 C48 33 55 34 60 38 C65 34 72 33 80 37 V47 C72 44 65 45 60 49 C55 45 48 44 40 47 V37 Z" stroke="#93c5fd" stroke-width="2.4" stroke-linejoin="round" fill="none"/>
        <line x1="60" y1="63" x2="46" y2="76" stroke="#ffffff" stroke-width="2.2"/>
        <line x1="60" y1="63" x2="74" y2="76" stroke="#ffffff" stroke-width="2.2"/>
        <line x1="46" y1="76" x2="60" y2="89" stroke="#ffffff" stroke-width="2.2"/>
        <line x1="74" y1="76" x2="60" y2="89" stroke="#ffffff" stroke-width="2.2"/>
        <circle cx="60" cy="63" r="4" fill="#60a5fa"/>
        <circle cx="46" cy="76" r="4" fill="#ffffff"/>
        <circle cx="74" cy="76" r="4" fill="#ffffff"/>
        <circle cx="60" cy="89" r="4" fill="#60a5fa"/>
      </svg>`
    },
    {
      id: "j",
      name: "J · Closed Loop",
      descEn: "Infinity ribbon",
      descKo: "순환 루프",
      file: "assets/logos/concept_j_ribbon_mobius.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <path d="M36 40 C20 40, 16 60, 16 60 C16 60, 20 80, 36 80 C52 80, 68 40, 84 40 C100 40, 104 60, 104 60 C104 60, 100 80, 84 80 C68 80, 52 40, 36 40 Z" stroke="#0f2942" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M56 53 C64 44, 73 40, 84 40 C96 40, 102 50, 104 58" stroke="#005bac" stroke-width="8" stroke-linecap="round"/>
        <circle cx="35" cy="60" r="8" fill="#0f2942"/>
        <circle cx="35" cy="60" r="3" fill="#ffffff"/>
        <circle cx="85" cy="60" r="8" fill="#005bac"/>
        <circle cx="85" cy="60" r="3" fill="#ffffff"/>
      </svg>`
    },
    {
      id: "l",
      name: "L · Tetra Seal",
      descEn: "Circular seal",
      descKo: "원형 인장",
      file: "assets/logos/concept_l_neural_diamond.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <circle cx="60" cy="60" r="50" fill="#0f2942"/>
        <polygon points="60,24 91,78 29,78" stroke="#ffffff" stroke-width="2.8" stroke-linejoin="round"/>
        <line x1="60" y1="24" x2="60" y2="60" stroke="#60a5fa" stroke-width="2.6"/>
        <line x1="91" y1="78" x2="60" y2="60" stroke="#60a5fa" stroke-width="2.6"/>
        <line x1="29" y1="78" x2="60" y2="60" stroke="#60a5fa" stroke-width="2.6"/>
        <circle cx="60" cy="24" r="5.5" fill="#ffffff"/>
        <circle cx="91" cy="78" r="5.5" fill="#ffffff"/>
        <circle cx="29" cy="78" r="5.5" fill="#ffffff"/>
        <circle cx="60" cy="60" r="7.5" fill="#60a5fa" stroke="#0f2942" stroke-width="2"/>
      </svg>`
    }
  ];

  let pgCleanupFn = null;
  let orbCleanupFn = null;

  let state = {
    route: "home",
    lang: "en",
    pubYear: "all",
    pubQuery: "",
    newsFilter: "all",
    photoYear: "all",
    logoConcept: "w4",
    logoSheetDark: false,
    showLogoStudio: false,
    orbSelected: "e9",
    orbFilterShell: "all",
    orbMode: "3d",
    orbPaused: false,
    pgActiveGame: null,
    pgStation: "kg",
    pgRole: "Student",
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

  function getActiveLogo() {
    return LOGO_CONCEPTS.find((c) => c.id === state.logoConcept) || LOGO_CONCEPTS[0];
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function openLightbox(src, title, date) {
    const lb = document.getElementById("lightbox");
    document.getElementById("lightbox-img").src = src;
    document.getElementById("lightbox-title").textContent = title || "";
    document.getElementById("lightbox-date").textContent = date || "";
    lb.classList.add("open");
    lb.setAttribute("aria-hidden", "false");
  }

  function closeLightbox() {
    const lb = document.getElementById("lightbox");
    lb.classList.remove("open");
    lb.setAttribute("aria-hidden", "true");
    document.getElementById("lightbox-img").src = "";
  }

  document.getElementById("lightbox-close").addEventListener("click", closeLightbox);
  document.getElementById("lightbox").addEventListener("click", (e) => {
    if (e.target.id === "lightbox") closeLightbox();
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

  if (logoStudioBtn) {
    logoStudioBtn.addEventListener("click", () => {
      state.showLogoStudio = !state.showLogoStudio;
      if (state.route !== "home") {
        window.location.hash = "#home";
      } else {
        render();
      }
    });
  }

  function renderLogoStudio() {
    if (!state.showLogoStudio) return "";
    const ko = state.lang === "ko";
    return `
      <section class="logo-studio">
        <div class="container">
          <div class="logo-studio-head">
            <h2>${ko ? "전체 로고 시안 한눈에 보기 (20종)" : "All Logo Concepts at a Glance (20)"}</h2>
            <div class="logo-studio-controls">
              <button type="button" class="filter-btn ${state.logoSheetDark ? "active" : ""}" id="toggle-sheet-bg">
                ${state.logoSheetDark ? (ko ? "밝은 배경으로" : "Light BG") : ko ? "다크 배경 미리보기" : "Dark BG"}
              </button>
              <button type="button" class="filter-btn" id="close-logo-studio">${ko ? "접기" : "Hide"}</button>
            </div>
          </div>
          <div class="logo-grid ${state.logoSheetDark ? "dark-preview" : ""}">
            ${LOGO_CONCEPTS.map((c) => {
              const selected = c.id === state.logoConcept;
              const shortLabel = c.name.includes("·") ? c.name.split("·")[1].trim() : c.name;
              const code = c.id.toUpperCase();
              return `
                <div class="logo-tile ${selected ? "selected" : ""}" data-select-logo="${c.id}" title="${escapeHtml(c.name)}">
                  <div class="logo-tile-top">
                    <span class="logo-tile-code">${code}</span>
                    <a class="logo-svg-dl" href="${c.file}" download onclick="event.stopPropagation()">SVG &darr;</a>
                  </div>
                  <div class="logo-tile-art">${c.svg}</div>
                  <div class="logo-tile-label">${escapeHtml(shortLabel)}</div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      </section>
    `;
  }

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
      thumb: "assets/home_q3.png?v=li2mno3_v13",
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
      thumb: "assets/home_sac.png?v=sac12",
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
      thumb: "assets/home_argyrodite.png?v=arg12",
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
          <div class="section-head" style="margin-bottom:14px;">
            <div>
              <div class="hero-eyebrow" style="margin-bottom:4px;">
                ${ko ? "연구실 연혁 · 2014 – 2026" : "RESEARCH CHRONICLE · 2014 – 2026"}
              </div>
              <h2 class="section-title">
                ${ko ? "연구 주제의 확장" : "Research Evolution"}
              </h2>
            </div>
            <p style="margin:0;max-width:480px;font-size:13.5px;color:var(--ink-muted);line-height:1.55;">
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
                ${state.orbPaused ? (ko ? "▶ 재생" : "▶ Resume") : ko ? "⏸ 일시정지" : "⏸ Pause"}
              </button>
            </div>
          </div>

          <div class="orbital-grid">
            <div class="orbital-stage-card">
              <canvas id="orbital-canvas" aria-label="Interactive Research Evolution Map"></canvas>
              <div class="orbital-stage-foot">
                <div class="orbital-legend">
                  <span><i class="orbital-dot" style="background:#0f2942;"></i>${ko ? "2014+ DFT 기반" : "2014+ DFT Core"}</span>
                  <span><i class="orbital-dot" style="background:#1d4ed8;"></i>2018–2023</span>
                  <span><i class="orbital-dot" style="background:#6d28d9;"></i>2024–2025</span>
                  <span><i class="orbital-dot" style="background:#0284c7;"></i>2025–2026</span>
                </div>
                <span>${ko ? "드래그하여 회전 · 각 주제를 클릭하면 대표 연구가 표시됩니다" : "Drag to rotate · Click any topic to view milestones"}</span>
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
            ? "▶ 재생"
            : "▶ Resume"
          : ko
          ? "⏸ 일시정지"
          : "⏸ Pause";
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

    // Multi-nucleon coordinates for central quantum DFT nucleus
    const nucleons = [
      { x: 0, y: 0, z: 0.4, type: "p" },
      { x: 7.5, y: -4.2, z: 4.5, type: "n" },
      { x: -7.8, y: -3.5, z: 4.0, type: "p" },
      { x: 0.8, y: 8.2, z: 4.2, type: "n" },
      { x: 6.2, y: 5.8, z: -4.5, type: "p" },
      { x: -6.8, y: 5.4, z: -4.2, type: "n" },
      { x: -0.5, y: -8.6, z: -3.8, type: "p" },
      { x: 11.2, y: 1.5, z: 0.2, type: "p" },
      { x: -11.0, y: 1.2, z: 0.8, type: "n" },
      { x: 3.8, y: -3.2, z: 9.2, type: "p" },
      { x: -4.2, y: 3.6, z: 8.8, type: "n" },
      { x: 3.5, y: 2.8, z: -9.0, type: "n" },
      { x: -3.6, y: -3.0, z: -8.8, type: "p" }
    ];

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

      // Subtle clean scientific laboratory background gradient + coordinate grid
      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        12,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.62
      );
      bgGrad.addColorStop(0, "#f4f8fd");
      bgGrad.addColorStop(0.58, "#fbfdff");
      bgGrad.addColorStop(1, "#ffffff");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Faint polar azimuth ticks for scientific instrument precision
      const cx = width * 0.5;
      const cy = height * 0.5;
      const baseScale = Math.min(width * 0.92, height * 0.94);

      ctx.strokeStyle = "rgba(15, 41, 66, 0.045)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - baseScale * 0.52, cy);
      ctx.lineTo(cx + baseScale * 0.52, cy);
      ctx.moveTo(cx, cy - baseScale * 0.48);
      ctx.lineTo(cx, cy + baseScale * 0.48);
      ctx.stroke();

      const ko = state.lang === "ko";
      const filterShell = state.orbFilterShell;

      // 1. Reference shell boundary rings (visible strongly in Bohr Shells mode, softly in 3D mode)
      [1, 2, 3].forEach((shNum) => {
        const shMeta = ORBITAL_SHELLS.find((s) => s.n === shNum);
        const r = shellRadiiRatio[shNum] * baseScale;
        const isFilteredOut = filterShell !== "all" && filterShell !== String(shNum);
        const ringAlpha = isFilteredOut ? 0.06 : 0.11 + 0.24 * modeBlend;

        ctx.save();
        ctx.beginPath();
        const ry = r * (1 - 0.18 * (1 - modeBlend));
        ctx.ellipse(cx, cy, r, ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = shMeta.color;
        ctx.globalAlpha = ringAlpha;
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.15;
        ctx.stroke();
        ctx.restore();

        // Era badge at top of each concentric shell
        if (!isFilteredOut) {
          ctx.save();
          ctx.font = "600 10.5px 'Inter', 'Pretendard', sans-serif";
          const ringText = ko ? shMeta.ringLabelKo : shMeta.ringLabelEn;
          ctx.fillStyle = shMeta.color;
          ctx.globalAlpha = 0.48 + 0.42 * modeBlend;
          ctx.textAlign = "center";
          ctx.fillText(ringText, cx, cy - ry - 6);
          ctx.restore();
        }
      });

      // 2. Individual 3D elliptical orbital paths + fading probability comet trails
      const electronNodes = ORBITAL_NODES.filter((n) => n.shell > 0);
      electronNodes.forEach((node) => {
        const isSelected = state.orbSelected === node.id;
        const isHovered = hoveredId === node.id;
        const shellDimmed = filterShell !== "all" && filterShell !== String(node.shell);

        // Full orbital ellipse in 3D
        if (modeBlend < 0.96) {
          ctx.save();
          ctx.beginPath();
          const steps = 64;
          for (let i = 0; i <= steps; i++) {
            const ang = (i / steps) * Math.PI * 2;
            const p = projectNode3D(node, ang, baseScale, modeBlend);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.strokeStyle = node.color;
          ctx.lineWidth = isSelected || isHovered ? 1.5 : 0.95;
          ctx.globalAlpha = (1 - modeBlend) * (shellDimmed ? 0.05 : isSelected || isHovered ? 0.42 : 0.16);
          ctx.stroke();
          ctx.restore();
        }

        // Comet probability tail behind each orbiting electron
        if (!shellDimmed) {
          const tailSegments = 16;
          const tailArc = 0.52;
          for (let s = 0; s < tailSegments; s++) {
            const t0 = phases[node.id] - (s / tailSegments) * tailArc;
            const t1 = phases[node.id] - ((s + 1) / tailSegments) * tailArc;
            const p0 = projectNode3D(node, t0, baseScale, modeBlend);
            const p1 = projectNode3D(node, t1, baseScale, modeBlend);
            const frac = 1 - s / tailSegments;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.strokeStyle = node.color;
            ctx.lineWidth = (isSelected ? 3.2 : 2.1) * frac;
            ctx.globalAlpha = (isSelected ? 0.55 : 0.28) * frac * frac;
            ctx.stroke();
            ctx.restore();
          }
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

      // Draw quantum excitation ray from central DFT Nucleus to currently selected electron
      const selectedItem = renderItems.find((it) => it.node.id === state.orbSelected);
      if (selectedItem && selectedItem.kind === "electron") {
        ctx.save();
        const rayGrad = ctx.createLinearGradient(cx, cy, selectedItem.x, selectedItem.y);
        rayGrad.addColorStop(0, "rgba(15, 41, 66, 0.36)");
        rayGrad.addColorStop(1, selectedItem.node.color);
        ctx.strokeStyle = rayGrad;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(selectedItem.x, selectedItem.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Travelling photon packet along the nucleus -> electron ray
        const waveT = pulseProgress > 0 ? pulseProgress : (simClock * 0.45) % 1;
        const wx = cx + (selectedItem.x - cx) * waveT;
        const wy = cy + (selectedItem.y - cy) * waveT;
        ctx.beginPath();
        ctx.arc(wx, wy, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = selectedItem.node.color;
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
          ctx.globalAlpha = coreDimmed ? 0.35 : 1;

          // Soft quantum s-orbital halo around nucleus
          const haloR = 38 + Math.sin(simClock * 2.1) * 2.5;
          const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, haloR);
          halo.addColorStop(0, "rgba(0, 90, 156, 0.28)");
          halo.addColorStop(0.55, "rgba(15, 41, 66, 0.09)");
          halo.addColorStop(1, "rgba(15, 41, 66, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
          ctx.fill();

          if (coreSelected || coreHovered) {
            ctx.beginPath();
            ctx.arc(cx, cy, 26, 0, Math.PI * 2);
            ctx.strokeStyle = "#0f2942";
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }

          // Rotate nucleons subtly in 3D for authentic atomic nucleus feel
          const nucSorted = nucleons
            .map((nu, idx) => {
              const ang = simClock * 0.45 + idx * 0.4;
              const jx = nu.x + Math.cos(ang) * 0.7;
              const jy = nu.y + Math.sin(ang * 1.1) * 0.7;
              const jz = nu.z;
              const rx = jx * Math.cos(rotYaw * 0.6) + jz * Math.sin(rotYaw * 0.6);
              const rz = -jx * Math.sin(rotYaw * 0.6) + jz * Math.cos(rotYaw * 0.6);
              return { x: cx + rx, y: cy + jy, z: rz, type: nu.type };
            })
            .sort((a, b) => a.z - b.z);

          nucSorted.forEach((nu) => {
            const nr = 6.4;
            const g = ctx.createRadialGradient(nu.x - 2, nu.y - 2, 1, nu.x, nu.y, nr);
            if (nu.type === "p") {
              g.addColorStop(0, "#38bdf8");
              g.addColorStop(0.45, "#005a9c");
              g.addColorStop(1, "#0f2942");
            } else {
              g.addColorStop(0, "#cbd5e1");
              g.addColorStop(0.5, "#64748b");
              g.addColorStop(1, "#1e293b");
            }
            ctx.beginPath();
            ctx.arc(nu.x, nu.y, nr, 0, Math.PI * 2);
            ctx.fillStyle = g;
            ctx.fill();
            ctx.strokeStyle = "rgba(255,255,255,0.45)";
            ctx.lineWidth = 0.6;
            ctx.stroke();
          });

          // Core badge directly below nucleus
          const coreLabel = ko ? "DFT 코어 (2014+)" : "DFT Core (2014+)";
          ctx.font = "700 11px 'Inter', 'Pretendard', sans-serif";
          const cw = ctx.measureText(coreLabel).width + 14;
          const ch = 20;
          const bx = cx - cw * 0.5;
          const by = cy + 24;
          drawRoundedPill(bx, by, cw, ch, 10);
          ctx.fillStyle = coreSelected ? "#0f2942" : "rgba(255, 255, 255, 0.94)";
          ctx.fill();
          ctx.strokeStyle = "#0f2942";
          ctx.lineWidth = coreSelected ? 1.5 : 1;
          ctx.stroke();
          ctx.fillStyle = coreSelected ? "#ffffff" : "#0f2942";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(coreLabel, cx, by + ch * 0.5);

          ctx.restore();
          nextScreenTargets.push({ id: "core", x: cx, y: cy });
          return;
        }

        // Orbiting Research Electron
        const { node, x, y, persp } = item;
        const isSelected = state.orbSelected === node.id;
        const isHovered = hoveredId === node.id;
        const shellDimmed = filterShell !== "all" && filterShell !== String(node.shell);
        const depthAlpha = shellDimmed ? 0.16 : Math.max(0.52, Math.min(1, 0.78 + (persp - 1) * 1.4));
        const rad = (isSelected ? 8.8 : isHovered ? 8.0 : 6.5) * Math.max(0.86, Math.min(1.16, persp));

        ctx.save();
        ctx.globalAlpha = depthAlpha;

        // Outer electron wave-packet glow
        if (!shellDimmed) {
          const glowR = isSelected || isHovered ? rad * 2.9 : rad * 2.1;
          const eg = ctx.createRadialGradient(x, y, rad * 0.3, x, y, glowR);
          eg.addColorStop(0, node.color + "55");
          eg.addColorStop(1, node.color + "00");
          ctx.fillStyle = eg;
          ctx.beginPath();
          ctx.arc(x, y, glowR, 0, Math.PI * 2);
          ctx.fill();
        }

        if (isSelected || isHovered) {
          ctx.beginPath();
          ctx.arc(x, y, rad + 4.2, 0, Math.PI * 2);
          ctx.strokeStyle = node.color;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        // Crisp 3D-shaded electron sphere
        const sg = ctx.createRadialGradient(x - rad * 0.32, y - rad * 0.32, rad * 0.12, x, y, rad);
        sg.addColorStop(0, "#ffffff");
        sg.addColorStop(0.32, node.color);
        sg.addColorStop(1, "#0f2942");
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.1;
        ctx.stroke();

        ctx.restore();

        nextScreenTargets.push({ id: node.id, x, y });

        if (!shellDimmed) {
          const dirX = x >= cx ? 1 : -1;
          const text = ko ? node.shortKo : node.shortEn;
          ctx.font = `${isSelected || isHovered ? "700" : "600"} 11px 'Inter', 'Pretendard', sans-serif`;
          const tw = ctx.measureText(text).width + 14;
          const th = 20;
          const lx = dirX > 0 ? x + rad + 7 : x - rad - 7 - tw;
          const ly = y - th * 0.5;
          labelBoxes.push({
            node,
            ax: x,
            ay: y,
            x: Math.max(8, Math.min(width - tw - 8, lx)),
            y: Math.max(8, Math.min(height - th - 8, ly)),
            w: tw,
            h: th,
            text,
            isSelected,
            isHovered,
            alpha: depthAlpha
          });
        }
      });

      // 4. Lightweight anti-overlap relaxation for floating electron labels (including nucleus obstacle)
      const coreObstacles = [
        { x: cx - 58, y: cy + 20, w: 116, h: 24 },
        { x: cx - 26, y: cy - 26, w: 52, h: 48 }
      ];
      for (let iter = 0; iter < 6; iter++) {
        for (let i = 0; i < labelBoxes.length; i++) {
          const a = labelBoxes[i];
          for (const obs of coreObstacles) {
            const ox = Math.min(a.x + a.w, obs.x + obs.w) - Math.max(a.x, obs.x);
            const oy = Math.min(a.y + a.h + 3, obs.y + obs.h + 3) - Math.max(a.y, obs.y);
            if (ox > 0 && oy > 0) {
              if (a.y + a.h * 0.5 < obs.y + obs.h * 0.5) {
                a.y = Math.max(22, obs.y - a.h - 4);
              } else {
                a.y = Math.min(height - a.h - 8, obs.y + obs.h + 4);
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
                a.y = Math.max(22, a.y - push);
                b.y = Math.min(height - b.h - 8, b.y + push);
              } else {
                a.y = Math.min(height - a.h - 8, a.y + push);
                b.y = Math.max(22, b.y - push);
              }
            }
          }
        }
      }

      // Render relaxed electron topic pills (active/hovered on top)
      labelBoxes
        .sort((a, b) => Number(a.isSelected || a.isHovered) - Number(b.isSelected || b.isHovered))
        .forEach((lb) => {
          ctx.save();
          ctx.globalAlpha = lb.isSelected || lb.isHovered ? 1 : lb.alpha * 0.92;

          // Subtle leader tick from electron to displaced pill
          const nearX = Math.abs(lb.ax - lb.x) < Math.abs(lb.ax - (lb.x + lb.w)) ? lb.x : lb.x + lb.w;
          const nearY = lb.y + lb.h * 0.5;
          ctx.beginPath();
          ctx.moveTo(lb.ax, lb.ay);
          ctx.lineTo(nearX, nearY);
          ctx.strokeStyle = lb.node.color;
          ctx.globalAlpha *= 0.45;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.globalAlpha = lb.isSelected || lb.isHovered ? 1 : lb.alpha * 0.94;
          drawRoundedPill(lb.x, lb.y, lb.w, lb.h, 6);
          ctx.fillStyle = lb.isSelected ? lb.node.color : "rgba(255, 255, 255, 0.92)";
          ctx.fill();
          ctx.strokeStyle = lb.isSelected || lb.isHovered ? lb.node.color : "rgba(15, 41, 66, 0.16)";
          ctx.lineWidth = lb.isSelected || lb.isHovered ? 1.4 : 1;
          ctx.stroke();

          ctx.font = `${lb.isSelected || lb.isHovered ? "700" : "600"} 11px 'Inter', 'Pretendard', sans-serif`;
          ctx.fillStyle = lb.isSelected ? "#ffffff" : "#0f2942";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(lb.text, lb.x + lb.w * 0.5, lb.y + lb.h * 0.5 + 0.5);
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
    const latestNews = D.news.slice(0, 3);
    const activeLogo = getActiveLogo();

    return `
      ${renderLogoStudio()}
      <section class="hero-section">
        <div class="container hero-grid">
          <div>
            <div class="hero-eyebrow">${ko ? D.home.eyebrowKo : D.home.eyebrowEn}</div>
            <h1 class="hero-title">${D.home.title}</h1>
            <p class="hero-text">${ko ? D.home.introKo : D.home.introEn}</p>
            <div class="hero-actions">
              <a href="#research" class="btn-primary">${ko ? "연구 분야 살펴보기" : "Research Areas"} &rarr;</a>
              <a href="#publications" class="btn-secondary">${ko ? "논문 목록" : "Publications"}</a>
            </div>
          </div>
          <div class="hero-figure">
            <div class="hero-quad-grid">
              <img src="assets/home_q3.png?v=li2mno3_v13" alt="Monoclinic Li2MnO3 layered cathode crystal structure" data-cover-img="assets/home_q3.png?v=li2mno3_v13" data-cover-title="Monoclinic Li2MnO3 Layered Cathode (C2/m) — Chem. Mater. 2024 (Fig. 1a)">
              <img src="assets/home_argyrodite.png?v=arg12" alt="MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Electrolyte (Chem. Eng. J. 2026)" data-cover-img="assets/home_argyrodite.png?v=arg12" data-cover-title="MLIP Synthesis MD of Lithium Thiophosphate Solid Electrolyte — Chem. Eng. J. 2026">
              <img src="assets/home_sac.png?v=sac12" alt="Planar Co-N4 Single-Atom Catalyst on Graphene (Nanoscale 2026)" data-cover-img="assets/home_sac.png?v=sac12" data-cover-title="Planar Co–N4 Single-Atom Catalyst — Nanoscale 2026 · Adv. Sci. 2025">
              <div class="hero-logo-tile">
                ${activeLogo.svg}
                <div class="hero-logo-tile-title">DI Lab</div>
                <div class="hero-logo-tile-sub">Data Intelligence Lab</div>
              </div>
            </div>
            <div class="hero-caption">${D.home.heroCaption}</div>
          </div>
        </div>
      </section>

      <div class="quote-strip">
        <div class="container quote-strip-inner">
          <span class="quote-text">&ldquo;${escapeHtml(ko ? activeQuote.ko : activeQuote.en)}&rdquo;</span>
          <span class="quote-author">&mdash; ${escapeHtml(activeQuote.author)}</span>
        </div>
      </div>

      <section class="section">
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
          <img class="pi-photo" src="${D.pi.photo}" alt="${escapeHtml(piDisplayName)}" referrerpolicy="no-referrer">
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
                        ? `<img class="member-photo" src="${m.photo}" alt="${escapeHtml(dispName)}" referrerpolicy="no-referrer" loading="lazy">`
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
                      ? `<div class="research-fig"><img src="${r.image}" alt="${escapeHtml(r.title)}" referrerpolicy="no-referrer"></div>`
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
                        <img src="${sf.image}" alt="${escapeHtml(sf.caption)}" referrerpolicy="no-referrer">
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
                <div class="pub-title">&ldquo;${escapeHtml(p.title)}&rdquo;</div>
                <div class="pub-authors">${escapeHtml(p.authors)}</div>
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
      thumb: "assets/pg_game_room101.jpg?v=orb43",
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
      eyebrowEn: "Zone 01 · 신가흔 · 김보경 · 신현지 · 서혁진 · 석소현",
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
      eyebrowEn: "Zone 02 · 진채윤 (Chaeyun Jin)",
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
      eyebrowEn: "Zone 03 · 이성호 (Seongho Lee)",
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
      eyebrowEn: "Zone 04 · 이운환 (Un Hwan Lee)",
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
      eyebrowEn: "Zone 05 · 손무근 (Mu Geun Son)",
      eyebrowKo: "체험존 05 · 손무근",
      titleEn: "Monoclinic Li2MnO3 Layered Cathode Hologram",
      titleKo: "리튬 과잉 LMO (Li2MnO3) 양극재 체험존",
      descEn: "Investigates monoclinic C2/m honeycomb ordering, local MnO6 octahedral strain, and Li-ion hopping barriers in high-capacity Li-rich cathodes.",
      descKo: "고용량 리튬 과잉 층상계 양극재(단사정계 Li2MnO3)의 국소 격자 변형에 따른 리튬 이온 확산 장벽과 산소 레독스 안정성을 3D 홀로그램으로 체험합니다.",
      accent: "#4f46e5"
    },
    {
      id: "sac",
      gx: 10.3,
      gy: 4.4,
      shortEn: "06 SAC Catalyst",
      shortKo: "06 SAC 단원자촉매",
      eyebrowEn: "Zone 06 · 이소윤 (Soyun Lee)",
      eyebrowKo: "체험존 06 · 이소윤",
      titleEn: "M–N4 Single-Atom Catalyst Spin & Strain Lab",
      titleKo: "단일원자 촉매 (SAC) 스핀·변형 체험존",
      descEn: "Controls local graphene strain and 3d spin states on planar Co–N4 and Mn–N4 single-atom active centers to break OER/ORR scaling limits.",
      descKo: "그래핀 지지체 위 Co–N4·Mn–N4 단일원자 활성점의 국소 변형과 3d 스핀 상태를 정밀 제어해 산소 환원·발생 과전압을 낮추는 촉매 체험 구역입니다.",
      accent: "#7c3aed"
    },
    {
      id: "pi",
      gx: 6.0,
      gy: -0.2,
      shortEn: "07 PI Office",
      shortKo: "07 교수실 (꿈 깨기)",
      eyebrowEn: "Innermost Core · 강준희 교수님 (Prof. Joonhee Kang)",
      eyebrowKo: "복도 최심부 · 강준희 교수님께 말 걸어 꿈에서 깨기",
      titleEn: "Prof. Joonhee Kang's Office · Dream Exit",
      titleKo: "강준희 교수 연구실 · 꿈의 출구",
      descEn: "Walk up and talk to Prof. Kang at the end of the corridor! Answer 'Yes' when he asks if you want to wake up from the dream to enter the 3rd-person whole-lab view.",
      descKo: "복도 가장 안쪽에서 강준희 교수님을 클릭해 말을 걸어 보세요! '정말 꿈에서 깨고 싶어?'라는 질문에 '네'를 선택하면 3인칭 상공 전체뷰로 깨어납니다.",
      accent: "#0f2942"
    }
  ];

  const PG_NPCS = [
    {
      name: "Prof. Kang",
      nameKo: "강준희 교수님",
      role: "PI",
      gx: 8.1,
      gy: 0.3,
      face: "assets/face_uv_01.jpg?v=orb27",
      color: "#0f2942",
      quotesKo: ["어서 와! 클릭해서 말을 걸어 보렴 ✨", "정말 꿈에서 깨고 싶어? 💭", "연구실 체험존은 다 둘러봤니?"],
      quotes: ["Click me to talk! ✨", "Do you really want to wake up? 💭", "Did you try all 6 research zones?"]
    },
    // 01 Knowledge Graph (신가흔, 김보경, 신현지, 서혁진, 석소현)
    {
      name: "Gaheun",
      nameKo: "신가흔",
      role: "Lab Head",
      gx: 8.8,
      gy: 15.6,
      face: "assets/face_uv_06.jpg?v=orb27",
      color: "#1d4ed8",
      quotesKo: ["지식그래프 온톨로지 동기화 완료! 🕸️", "2만 편 논문에서 합성 경로 추출 중!"],
      quotes: ["Knowledge Graph ontology synced! 🕸️", "Mining synthesis routes from 24k papers!"]
    },
    {
      name: "Bokyeong",
      nameKo: "김보경",
      role: "B.S./M.S.",
      gx: 8.8,
      gy: 14.6,
      face: "assets/face_uv_10.jpg?v=orb27",
      color: "#0284c7",
      quotesKo: ["소재-물성 지식그래프 트리플 검증 완료! 📚", "온톨로지 스키마 정확도 99%!"],
      quotes: ["Material-property KG triples verified! 📚", "Ontology schema precision 99%!"]
    },
    {
      name: "Hyeon Ji",
      nameKo: "신현지",
      role: "M.S./Ph.D.",
      gx: 8.8,
      gy: 13.6,
      face: "assets/face_uv_05.jpg?v=orb27",
      color: "#1d4ed8",
      quotesKo: ["전고체 전해질 지식그래프 탐색 중! ✨", "조성별 이온전도도 관계가 한눈에!"],
      quotes: ["Exploring solid-electrolyte KG nodes! ✨", "Conductivity correlations mapped!"]
    },
    {
      name: "Hyeok Jin",
      nameKo: "서혁진",
      role: "B.S.",
      gx: 10.6,
      gy: 16.0,
      face: "assets/face_uv_13.jpg?v=orb27",
      color: "#0d9488",
      quotesKo: ["문헌 텍스트 엔티티 자동 태깅 중! 🔍", "지식그래프 노드 12,400개 돌파!"],
      quotes: ["Auto-tagging crystal entities! 🔍", "Over 12,400 KG nodes connected!"]
    },
    {
      name: "Sohyun",
      nameKo: "석소현",
      role: "B.S.",
      gx: 10.6,
      gy: 13.2,
      face: "assets/face_uv_12.jpg?v=orb27",
      color: "#0d9488",
      quotesKo: ["지식그래프 체험존에 오신 걸 환영해요! 💡", "우측 패널에서 추론을 실행해 보세요!"],
      quotes: ["Welcome to the Knowledge Graph hub! 💡", "Try running KG inference in the panel!"]
    },
    // 02 Robot Arm (진채윤)
    {
      name: "Chaeyun",
      nameKo: "진채윤",
      role: "B.S.",
      gx: 3.1,
      gy: 12.6,
      face: "",
      color: "#ea580c",
      quotesKo: ["6축 자율합성 로봇팔 가동 중! 🤖", "전구체 바이알 자동 배합 준비 완료!"],
      quotes: ["6-axis auto-synth cobot active! 🤖", "Precursor vial batch ready!"]
    },
    // 03 AI Battery Performance Prediction (이성호)
    {
      name: "Seongho",
      nameKo: "이성호",
      role: "B.S./M.S.",
      gx: 8.8,
      gy: 11.2,
      face: "assets/face_uv_09.jpg?v=orb27",
      color: "#b45309",
      quotesKo: ["AI 배터리 수명 예측 R² = 0.96! 🔋", "초기 사이클만으로 열화 곡선 예측해요!"],
      quotes: ["AI battery life predictor R² = 0.96! 🔋", "Predicting SoH from early cycles!"]
    },
    // 04 Li-Metal Anode Liquid Electrolyte (이운환)
    {
      name: "Un Hwan",
      nameKo: "이운환",
      role: "M.S./Ph.D.",
      gx: 3.1,
      gy: 9.2,
      face: "assets/face_uv_07.jpg?v=orb27",
      color: "#0284c7",
      quotesKo: ["리튬메탈 음극 LHCE 용매화 제어! 🧪", "무기물 풍부 LiF SEI로 덴드라이트 억제!"],
      quotes: ["Tuning LHCE Li+ solvation sheath! 🧪", "LiF-rich SEI suppresses dendrites!"]
    },
    // 05 LMO (손무근)
    {
      name: "Mu Geun",
      nameKo: "손무근",
      role: "M.S./Ph.D.",
      gx: 8.7,
      gy: 7.2,
      face: "assets/face_uv_04.jpg?v=orb27",
      color: "#4f46e5",
      quotesKo: ["단사정계 LMO(Li2MnO3) 격자변형 분석! 💎", "리튬 이온 확산 장벽 낮추는 중!"],
      quotes: ["Analyzing C2/m Li2MnO3 lattice strain! 💎", "Lowering Li+ hopping barriers!"]
    },
    // 06 SAC (이소윤)
    {
      name: "Soyun",
      nameKo: "이소윤",
      role: "B.S./M.S.",
      gx: 8.7,
      gy: 4.4,
      face: "assets/face_uv_08.jpg?v=orb27",
      color: "#7c3aed",
      quotesKo: ["Co–N4 단일원자 촉매 스핀 제어 성공! ⚛️", "그래핀 변형으로 과전압 대폭 감소!"],
      quotes: ["Co–N4 SAC spin-state tuned! ⚛️", "Strain engineering cuts overpotential!"]
    },
    // West HPC & Multiscale DFT Cluster Researchers (김민경, 화영식, 이희열)
    {
      name: "Min Kyung",
      nameKo: "김민경",
      role: "Ph.D.",
      gx: 3.0,
      gy: 6.2,
      face: "assets/face_uv_02.jpg?v=orb27",
      color: "#2563eb",
      quotesKo: ["KIER 건식 후막전극 전산모사 중! ⚡", "무불소 바인더 전극 구조 최적화!"],
      quotes: ["Modeling dry thick electrodes (KIER)! ⚡", "PTFE-free binder tortuosity analyzed!"]
    },
    {
      name: "Yeongsik",
      nameKo: "화영식",
      role: "Ph.D.",
      gx: 3.0,
      gy: 5.0,
      face: "assets/face_uv_03.jpg?v=orb27",
      color: "#2563eb",
      quotesKo: ["KICET 칼코제나이드 가스센서 DFT 계산! 📡", "선택적 NO2 흡착 전하이동 규명!"],
      quotes: ["Chalcogenide NO2 sensor DFT running! 📡", "Charge-transfer selectivity verified!"]
    },
    {
      name: "Huiyeol",
      nameKo: "이희열",
      role: "B.S./M.S.",
      gx: 3.0,
      gy: 3.8,
      face: "assets/face_uv_11.jpg?v=orb27",
      color: "#0369a1",
      quotesKo: ["HPC GPU 클러스터 98% 가동 중! 💻", "KANG-D3 분산 보정 벤치마크 완료!"],
      quotes: ["HPC GPU cluster running at 98%! 💻", "KANG-D3 dispersion benchmark clear!"]
    }
  ];

  let pgPlayerState = { gx: 4.5, gy: 4.8, targetGx: 4.5, targetGy: 4.8 };

  function renderPlaygroundPanel() {
    const ko = state.lang === "ko";
    const st = PG_STATIONS.find((s) => s.id === state.pgStation) || PG_STATIONS[0];
    let bodyHtml = "";

    if (st.id === "pi") {
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "💭 꿈의 출구 · 강준희 교수님과 대화" : "💭 Dream Exit · Talk to Prof. Kang"}</div>
          <div class="sim-output" style="margin-bottom:10px;">
            <div><strong>PI:</strong> Prof. Joonhee Kang (강준희 교수)</div>
            <div><strong>${ko ? "안내" : "Guide"}:</strong> ${
              ko
                ? "3D 화면에서 교수님 캐릭터를 직접 클릭하거나 아래 버튼을 누르면 “정말 꿈에서 깨고 싶어?” 선택창이 열립니다."
                : "Click Prof. Kang in the 3D lab or press the button below to answer “정말 꿈에서 깨고 싶어?” (Wake up to 3rd-person view)."
            }</div>
          </div>
          <div class="sim-actions">
            <button type="button" class="sim-btn" id="pg-talk-pi-btn">${ko ? "💬 교수님께 말 걸기 (꿈에서 깨기)" : "💬 Talk to Prof. Kang (Wake Up)"}</button>
            <a href="#members" class="sim-btn secondary">${ko ? "구성원 보기" : "Members"}</a>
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
          stats: "Researchers: 신가흔 · 김보경 · 신현지 · 서혁진 · 석소현"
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
              ${state.pgRobotTurbo ? (ko ? "⚡ 로봇팔 터보 가동 중 (2x)" : "⚡ Cobot Turbo ON (2x)") : ko ? "로봇팔 고속 합성 가동 (2x)" : "Run High-Speed Cobot (2x)"}
            </button>
            <button type="button" class="sim-btn secondary" id="pg-coffee-btn">
              ${state.pgCoffeeBoost ? (ko ? "☕ 속도 부스트 ON" : "☕ Speed 1.5x ON") : ko ? "☕ 에스프레소 부스트" : "☕ Coffee Boost"}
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
          <img src="assets/home_q3.png?v=li2mno3_v13" alt="Monoclinic Li2MnO3" class="crystal-preview-mini">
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
          <img src="assets/home_sac.png?v=sac12" alt="Planar Co-N4 SAC" class="crystal-preview-mini">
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
                    <h2 class="pg-game-title">${escapeHtml(ko ? g.titleKo : g.titleEn)}</h2>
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
          <h1 class="page-title" style="margin-top:8px;">Superliminal Meta Laboratory</h1>
          <p class="page-desc">The virtual as reality, reality as virtual.</p>
        </div>

        <div class="playground-toolbar">
          <div class="station-chips">
            ${PG_STATIONS.map(
              (s) => `
              <button type="button" class="station-chip ${state.pgStation === s.id ? "active" : ""}" data-pg-tp="${s.id}">
                ${ko ? s.shortKo : s.shortEn}
              </button>
            `
            ).join("")}
          </div>
        </div>

        <div class="playground-grid">
          <div class="metaverse-stage-wrap">
            <div class="metaverse-viewport">
              <canvas id="metaverse-canvas" tabindex="0" aria-label="DI Lab 3D Playground Canvas"></canvas>
              <div class="fp-crosshair active" id="pg-fp-crosshair" aria-hidden="true"></div>
              <div class="pg-dream-modal" id="pg-dream-modal" aria-hidden="true" role="dialog" aria-labelledby="pg-dream-question">
                <div class="pg-dream-card">
                  <div class="pg-dream-speaker" id="pg-dream-speaker">🎓 강준희 교수님 · Prof. Joonhee Kang</div>
                  <div class="pg-dream-question" id="pg-dream-question">“정말 꿈에서 깨고 싶어?”</div>
                  <div class="pg-dream-sub" id="pg-dream-sub">${
                    ko
                      ? "‘네’를 선택하면 1인칭 꿈속 시점을 종료하고 3인칭 상공 전체뷰로 깨어납니다."
                      : "Choose ‘네 (Yes)’ to wake up from the 1st-person dream into the 3rd-person overhead lab view."
                  }</div>
                  <div class="pg-dream-actions">
                    <button type="button" class="pg-dream-btn yes" id="pg-dream-yes">${ko ? "네 (꿈에서 깨기)" : "네 · Yes"}</button>
                    <button type="button" class="pg-dream-btn no" id="pg-dream-no">${ko ? "아니오 (더 둘러보기)" : "아니오 · No"}</button>
                  </div>
                </div>
              </div>
              <div class="matrix-sync-overlay active" id="pg-matrix-overlay" aria-hidden="true">
                <canvas id="pg-matrix-rain"></canvas>
                <div class="matrix-terminal-box" id="pg-matrix-log"></div>
              </div>
            </div>
            <div class="metaverse-hud">
              <span>${
                ko
                  ? "교수님 클릭: 대화(‘정말 꿈에서 깨고 싶어?’) · 멤버 클릭: mugy 들기 · 우클릭/Space: 던지기 · R: 호루라기"
                  : "Click Prof. Kang: Talk (‘정말 꿈에서 깨고 싶어?’) · Click Member: mugy · Space: Throw · R: Whistle"
              }</span>
              <div class="metaverse-dpad">
                <div class="metaverse-actions-group">
                  <button type="button" class="dpad-btn fp-btn" id="pg-fp-toggle" title="Toggle 1st-Person / 3rd-Person Overhead (V)">${ko ? "1인칭(V)" : "1st Person(V)"}</button>
                  <span class="pikmin-hud-badge" id="pg-pikmin-badge">${ko ? "🌱 mugy 0명" : "🌱 mugy: 0"}</span>
                  <button type="button" class="dpad-btn pikmin-btn" id="pg-whistle-btn" title="Whistle Gather (R)">${ko ? "호루라기(R)" : "Whistle(R)"}</button>
                  <button type="button" class="dpad-btn pikmin-btn" id="pg-throw-btn" title="Throw Held mugy (Space)">${ko ? "던지기(Space)" : "Throw"}</button>
                  <button type="button" class="dpad-btn action-pill" id="pg-drop-btn" title="Release All (Q)">${ko ? "내려놓기" : "Drop"}</button>
                  <button type="button" class="dpad-btn action-pill" id="pg-expand-toggle" title="Expand 3D Viewport">${ko ? "와이드뷰" : "Wide Stage"}</button>
                  <button type="button" class="dpad-btn action-pill" id="pg-cam-toggle" title="Reset Overhead Whole-Lab View">${ko ? "전체뷰" : "Overview"}</button>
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
    const talkPiBtn = document.getElementById("pg-talk-pi-btn");
    if (talkPiBtn) {
      talkPiBtn.addEventListener("click", () => {
        if (typeof window.__pgTalkToPI === "function") {
          window.__pgTalkToPI();
        }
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

  function initPlaygroundCanvas() {
    if (pgCleanupFn) {
      pgCleanupFn();
      pgCleanupFn = null;
    }
    const canvas = document.getElementById("metaverse-canvas");
    if (!canvas) return;

    document.querySelectorAll("[data-pg-tp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-pg-tp");
        const st = PG_STATIONS.find((s) => s.id === id);
        if (st) {
          state.pgStation = id;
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

    bindPlaygroundPanelControls();

    if (typeof window.initDILabPlayground3D === "function") {
      pgCleanupFn = window.initDILabPlayground3D({
        canvas,
        getState: () => state,
        stations: PG_STATIONS,
        npcs: PG_NPCS,
        onSelectStation: (stationId) => {
          if (state.pgStation !== stationId) {
            state.pgStation = stationId;
            refreshPlaygroundPanelOnly();
          }
        }
      });
    }
  }

  function bindDynamicEvents() {
    // Cover cards
    document.querySelectorAll("[data-cover-img]").forEach((el) => {
      el.addEventListener("click", () => {
        openLightbox(el.getAttribute("data-cover-img"), el.getAttribute("data-cover-title"), "");
      });
    });

    // News thumbnails
    document.querySelectorAll(".news-thumbs img").forEach((img) => {
      img.addEventListener("click", () => {
        openLightbox(img.src, img.getAttribute("data-lb-title"), img.getAttribute("data-lb-date"));
      });
    });

    // Photo gallery cards
    document.querySelectorAll(".photo-card").forEach((card) => {
      card.addEventListener("click", () => {
        openLightbox(
          card.getAttribute("data-lb-src"),
          card.getAttribute("data-lb-title"),
          card.getAttribute("data-lb-date")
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

    // Logo Studio selectors
    document.querySelectorAll("[data-select-logo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.logoConcept = btn.getAttribute("data-select-logo");
        render();
      });
    });

    const toggleSheetBg = document.getElementById("toggle-sheet-bg");
    if (toggleSheetBg) {
      toggleSheetBg.addEventListener("click", () => {
        state.logoSheetDark = !state.logoSheetDark;
        render();
      });
    }

    const closeStudio = document.getElementById("close-logo-studio");
    if (closeStudio) {
      closeStudio.addEventListener("click", () => {
        state.showLogoStudio = false;
        render();
      });
    }

    initOrbitalChronicleCanvas();
    initPlaygroundCanvas();
    if (state.route === "admin" && typeof window.bindDILabAdminEvents === "function") {
      window.bindDILabAdminEvents(render);
    }

    // Playground Game Hub launcher cards & Back-to-Hub button
    document.querySelectorAll("[data-launch-game]").forEach((card) => {
      const launch = () => {
        state.pgActiveGame = card.getAttribute("data-launch-game");
        state.pgStation = "kg";
        render();
        window.scrollTo({ top: 0, behavior: "instant" });
      };
      card.addEventListener("click", launch);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          launch();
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
    if (pgCleanupFn) {
      pgCleanupFn();
      pgCleanupFn = null;
    }
    if (orbCleanupFn) {
      orbCleanupFn();
      orbCleanupFn = null;
    }
    if (headerBrandSlot) {
      headerBrandSlot.innerHTML = getActiveLogo().svg;
    }
    if (logoStudioBtn) {
      logoStudioBtn.classList.toggle("active", state.showLogoStudio && state.route === "home");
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
        html = typeof window.renderDILabAdmin === "function" ? window.renderDILabAdmin() : "";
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
  syncRouteFromHash();
})();
