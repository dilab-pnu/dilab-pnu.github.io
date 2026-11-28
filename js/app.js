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
      id: "dilab",
      name: "Official · DI Crystal-Graph Crest",
      descEn: "Atomic crystal lattice & neural-graph DI emblem in PNU Navy and Quantum Cyan.",
      descKo: "결정 격자와 그래프 신경망 노드를 결합한 DI Lab 공식 네이비·시안 엠블럼",
      file: "assets/logos/logo_dilab_official.svg",
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
        <defs>
          <linearGradient id="dilabBgIn" x1="10" y1="8" x2="110" y2="114" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#133252"/>
            <stop offset="100%" stop-color="#09192b"/>
          </linearGradient>
          <linearGradient id="dilabAccIn" x1="82" y1="26" x2="92" y2="94" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#38bdf8"/>
            <stop offset="100%" stop-color="#0284c7"/>
          </linearGradient>
        </defs>
        <rect x="6" y="6" width="108" height="108" rx="26" fill="url(#dilabBgIn)"/>
        <rect x="9.5" y="9.5" width="101" height="101" rx="22.5" stroke="#38bdf8" stroke-opacity="0.26" stroke-width="1.5"/>
        <polygon points="56,20 92,40 92,80 56,100 20,80 20,40" stroke="#60a5fa" stroke-opacity="0.20" stroke-width="1.6" stroke-linejoin="round"/>
        <path fill-rule="evenodd" clip-rule="evenodd" d="M27 30 H48 C65.5 30 76 41.8 76 60 C76 78.2 65.5 90 48 90 H27 C25.3 90 24 88.7 24 87 V33 C24 31.3 25.3 30 27 30 Z M35.5 40.5 V79.5 H47 C58.2 79.5 64.2 72.2 64.2 60 C64.2 47.8 58.2 40.5 47 40.5 H35.5 Z" fill="#ffffff"/>
        <line x1="35.5" y1="48" x2="51" y2="60" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round"/>
        <line x1="51" y1="60" x2="35.5" y2="72" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round"/>
        <circle cx="51" cy="60" r="4.8" fill="#38bdf8"/>
        <circle cx="51" cy="60" r="2.0" fill="#ffffff"/>
        <rect x="83" y="45" width="11.5" height="45" rx="5.75" fill="url(#dilabAccIn)"/>
        <circle cx="88.75" cy="33" r="6.5" fill="#38bdf8"/>
        <circle cx="88.75" cy="33" r="2.6" fill="#ffffff"/>
      </svg>`
    },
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
    logoConcept: "dilab",
    logoSheetDark: false,
    showLogoStudio: false,
    orbSelected: "e9",
    orbFilterShell: "all",
    orbMode: "3d",
    orbPaused: false,
    pgActiveGame: null,
    pgStation: "award",
    pgRole: "Student",
    pgCoffeeBoost: false,
    pgCrystal: "lmo",
    pgDiffusion: true,
    pgBatteryMat: "lmo",
    pgLlmIdx: 0,
    pgLlmExtracted: false,
    pgSlurmJobs: [
      { id: "84192", name: "mlip_lmo_nvt", nodes: "gpu-a100x4", state: "RUNNING" },
      { id: "84195", name: "dft_neb_li_hop", nodes: "cpu-epyc64", state: "RUNNING" },
      { id: "84201", name: "llm_ont_extract", nodes: "gpu-v100x2", state: "PENDING" }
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
    {
      en: "There’s plenty of room at the bottom.",
      ko: "바닥(원자의 세계)에는 아직도 무궁무진한 공간이 남아 있다.",
      author: "Richard P. Feynman"
    },
    {
      en: "What I cannot create, I do not understand.",
      ko: "스스로 만들어낼 수 없다면, 그것을 진정으로 이해한 것이 아니다.",
      author: "Richard P. Feynman"
    },
    {
      en: "If you want to make a simulation of nature, you’d better make it quantum mechanical.",
      ko: "자연을 시뮬레이션하고 싶다면, 양자역학적으로 만들어야 한다.",
      author: "Richard P. Feynman"
    },
    {
      en: "Nothing in life is to be feared, it is only to be understood.",
      ko: "삶에서 두려워할 것은 아무것도 없으며, 오직 이해해야 할 대상만이 있을 뿐이다.",
      author: "Marie Curie"
    },
    {
      en: "Everything should be made as simple as possible, but not simpler.",
      ko: "모든 것은 가능한 한 단순하게 만들어야 하지만, 그보다 더 단순해서는 안 된다.",
      author: "Albert Einstein"
    },
    {
      en: "An experiment is a question which science poses to Nature.",
      ko: "실험이란 과학이 자연에게 던지는 하나의 질문이다.",
      author: "Max Planck"
    },
    {
      en: "Information is the resolution of uncertainty.",
      ko: "정보란 불확실성의 해소이다.",
      author: "Claude E. Shannon"
    },
    {
      en: "What we observe is not nature itself, but nature exposed to our method of questioning.",
      ko: "우리가 관찰하는 것은 자연 그 자체가 아니라, 우리의 질문 방식에 드러난 자연이다.",
      author: "Werner Heisenberg"
    },
    {
      en: "Chance favors only the prepared mind.",
      ko: "기회는 오직 준비된 지성에게만 찾아온다.",
      author: "Louis Pasteur"
    },
    {
      en: "Nothing is too wonderful to be true, if it be consistent with the laws of nature.",
      ko: "자연의 법칙에 부합한다면, 그 어떤 경이로움도 사실이 못 될 이유가 없다.",
      author: "Michael Faraday"
    },
    {
      en: "Prediction is very difficult, especially if it’s about the future.",
      ko: "예측이란 참으로 어렵다. 특히 미래에 관한 것이라면 더욱 그렇다.",
      author: "Niels Bohr"
    },
    {
      en: "Somewhere, something incredible is waiting to be known.",
      ko: "어딘가에서, 경이로운 무언가가 알려지기를 기다리고 있다.",
      author: "Carl Sagan"
    },
    {
      en: "We can only see a short distance ahead, but we can see plenty there that needs to be done.",
      ko: "앞날을 멀리 내다볼 수는 없지만, 그 안에서도 우리가 해야 할 일은 분명히 보인다.",
      author: "Alan M. Turing"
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
              <img src="assets/home_sac.png?v=sac12" alt="Planar Co-N4 Single-Atom Catalyst on Graphene (Nanoscale 2026)" data-cover-img="assets/home_sac.png?v=sac12" data-cover-title="Planar Co–N4 Single-Atom Catalyst — Nanoscale 2026 · Adv. Sci. 2025">
              <img src="assets/home_argyrodite.png?v=arg12" alt="MLIP Synthesis Molecular Dynamics of Lithium Thiophosphate Electrolyte (Chem. Eng. J. 2026)" data-cover-img="assets/home_argyrodite.png?v=arg12" data-cover-title="MLIP Synthesis MD of Lithium Thiophosphate Solid Electrolyte — Chem. Eng. J. 2026">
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
  const PG_STATIONS = [
    {
      id: "award",
      gx: 10.4,
      gy: 14.9,
      shortEn: "01 Humantech Lounge",
      shortKo: "01 수상 월 & 라운지",
      eyebrowEn: "Corridor Bay 1 · Achievements & Espresso Bar",
      eyebrowKo: "복도 1구역 · 주요 수상 실적 & 에스프레소 바",
      titleEn: "Humantech Award Wall & Coffee Bar",
      titleKo: "휴먼테크·AI 대상 월 & 에스프레소 바",
      descEn: "Open the Hangar Sliding Door from the Alumni Hall of Fame Foyer to step into the main lab! Grab a virtual espresso here for a 1.5× walking speed boost.",
      descKo: "명예의 전당 대기실에서 격납고 슬라이딩 도어를 열고 들어서면 가장 먼저 만나는 라운지입니다. 가상 에스프레소를 마시면 복도 이동 속도가 1.5배 빨라집니다.",
      accent: "#047857"
    },
    {
      id: "battery",
      gx: 10.4,
      gy: 11.6,
      shortEn: "02 Battery & Catalyst",
      shortKo: "02 배터리·촉매 트윈",
      eyebrowEn: "Corridor Bay 2 · Electrochemistry & Cobot Arm",
      eyebrowKo: "복도 2구역 · 이차전지·촉매 벤치 & 6축 로봇팔",
      titleEn: "Battery & Electrocatalyst Bench",
      titleKo: "차세대 전지 · 전기촉매 물성 벤치",
      descEn: "Compare predicted electrochemical properties across layered oxide cathodes, argyrodite solid electrolytes, and nanocluster catalysts right across from the 6-axis Auto-Synth Cobot Arm.",
      descKo: "맞은편 6축 자동합성 로봇팔(Auto-Synth Arm)과 마주한 구역으로, 층상계 양극재·아지로다이트 고체전해질·나노촉매의 예측 전기화학 물성을 비교합니다.",
      accent: "#b45309"
    },
    {
      id: "crystal",
      gx: 10.2,
      gy: 7.9,
      shortEn: "03 Crystal Hologram",
      shortKo: "03 결정 홀로그램",
      eyebrowEn: "Corridor Bay 3 · Interactive 3D Crystal Workbench",
      eyebrowKo: "복도 3구역 · 원자 구조 & MLIP 홀로그램",
      titleEn: "Crystal Structure & MLIP Hologram",
      titleKo: "결정 구조 & 머신러닝 포텐셜 홀로그램",
      descEn: "Inspect Blender-rendered structures used in DI Lab publications and toggle live Li-ion hopping trajectories on the holographic pedestal.",
      descKo: "DI Lab 논문 대표 결정 구조를 전환해 보고, 홀로그램 테이블 위 리튬 이온 확산 시뮬레이션을 켜거나 끌 수 있습니다.",
      accent: "#6d28d9"
    },
    {
      id: "hpc",
      gx: 1.4,
      gy: 7.9,
      shortEn: "04 HPC Cluster",
      shortKo: "04 HPC 클러스터",
      eyebrowEn: "Corridor Bay 4 · CPU & GPU High-Performance Compute",
      eyebrowKo: "복도 4구역 · 제일원리 DFT · MLIP 연산 클러스터",
      titleEn: "VASP & MLIP HPC Cluster",
      titleKo: "VASP · 머신러닝 포텐셜 HPC 클러스터",
      descEn: "Powers large-scale ab initio molecular dynamics (AIMD), NEB migration barriers, and equivariant GNN machine learning interatomic potential training across CPU & GPU nodes.",
      descKo: "CPU 및 GPU 연산 노드를 함께 운용하여 제일원리 분자동역학(AIMD), NEB 이온 이동 장벽 계산 및 머신러닝 포텐셜(MLIP) 학습을 수행합니다.",
      accent: "#0369a1"
    },
    {
      id: "llm",
      gx: 10.4,
      gy: 3.8,
      shortEn: "05 LLM & Ontology",
      shortKo: "05 LLM/온톨로지",
      eyebrowEn: "Corridor Bay 5 · AI Materials Informatics Bench",
      eyebrowKo: "복도 5구역 · AI 문헌 마이닝 & 온톨로지",
      titleEn: "LLM Literature Mining & Graph Desk",
      titleKo: "LLM 문헌 추출 및 물질 그래프 데스크",
      descEn: "Transforms scientific papers into structured CIF/ontology schemas for automated high-throughput discovery of solid electrolytes and cathodes.",
      descKo: "논문 텍스트에서 공간군·Wyckoff 좌표·합성 조건을 자동 추출해 구조화된 물질 데이터베이스로 변환합니다.",
      accent: "#005a9c"
    },
    {
      id: "pi",
      gx: 6.0,
      gy: -0.2,
      shortEn: "06 PI Office",
      shortKo: "06 교수실",
      eyebrowEn: "Innermost Sanctuary · Advisor Desk",
      eyebrowKo: "복도 최심부 · 지도교수 연구실",
      titleEn: "Prof. Joonhee Kang's Office",
      titleKo: "강준희 교수 연구실 (PI Office)",
      descEn: "Located at the culmination of the Room 101 research corridor. Meet Prof. Kang and explore open graduate & undergraduate research opportunities at DI Lab.",
      descKo: "복도 끝 가장 안쪽에 자리한 지도교수 연구실입니다. 강준희 교수님 아바타와 인사하고 연구실 합류 정보를 확인해 보세요.",
      accent: "#0f2942"
    }
  ];

  const PG_NPCS = [
    { name: "Prof. Kang", role: "PI", gx: 8.2, gy: 0.3, face: "assets/face_uv_01.jpg?v=orb27", color: "#0f2942", quotes: ["Welcome all the way inside!", "Let's check the MLIP loss.", "Humantech Grand Prize!"] },
    { name: "Gaheun", role: "Lab Head", gx: 8.9, gy: 4.3, face: "assets/face_uv_06.jpg?v=orb27", color: "#1d4ed8", quotes: ["Ontology graph synced.", "Extracting Wyckoff sites..."] },
    { name: "Min Kyung", role: "Ph.D.", gx: 8.8, gy: 8.5, face: "assets/face_uv_02.jpg?v=orb27", color: "#2563eb", quotes: ["Checking Li2MnO3 stability", "KIER joint sample ready"] },
    { name: "Yeongsik", role: "Ph.D.", gx: 3.1, gy: 8.5, face: "assets/face_uv_03.jpg?v=orb27", color: "#2563eb", quotes: ["VASP NEB job running", "KICET collab run"] },
    { name: "Mu Geun", role: "M.S./Ph.D.", gx: 8.8, gy: 7.3, face: "assets/face_uv_04.jpg?v=orb27", color: "#1d4ed8", quotes: ["Rendering C2/m slab!", "Grain boundary MD done"] },
    { name: "Hyeon Ji", role: "M.S./Ph.D.", gx: 8.9, gy: 12.2, face: "assets/face_uv_05.jpg?v=orb27", color: "#1d4ed8", quotes: ["Argyrodite conductivity up!", "Electrochem plot updated"] },
    { name: "Un Hwan", role: "M.S./Ph.D.", gx: 3.1, gy: 7.3, face: "assets/face_uv_07.jpg?v=orb27", color: "#1d4ed8", quotes: ["HPC cluster utilization 96%", "sbatch queue clear"] },
    { name: "Soyun", role: "B.S./M.S.", gx: 8.9, gy: 3.3, face: "assets/face_uv_08.jpg?v=orb27", color: "#0284c7", quotes: ["LLM corpus 12k papers", "JSON schema validated"] },
    { name: "Seongho", role: "B.S./M.S.", gx: 9.0, gy: 11.0, face: "assets/face_uv_09.jpg?v=orb27", color: "#0284c7", quotes: ["Catalyst HER deltaG", "Checking active sites"] },
    { name: "Bokyeong", role: "B.S./M.S.", gx: 8.8, gy: 11.6, face: "assets/face_uv_10.jpg?v=orb27", color: "#0284c7", quotes: ["Electrolyte RDF smooth", "DFT relax converged"] },
    { name: "Huiyeol", role: "B.S./M.S.", gx: 10.5, gy: 7.0, face: "assets/face_uv_11.jpg?v=orb27", color: "#0284c7", quotes: ["Blender Cycles GPU ready", "KANG-D3 check complete"] },
    { name: "Sohyun", role: "B.S.", gx: 9.0, gy: 15.4, face: "assets/face_uv_12.jpg?v=orb27", color: "#0d9488", quotes: ["Welcome! Grab an espresso!", "Seminar slides ready"] },
    { name: "Hyeok Jin", role: "B.S.", gx: 9.0, gy: 14.4, face: "assets/face_uv_13.jpg?v=orb27", color: "#0d9488", quotes: ["Learning VASP basics!", "Checking Bader charge"] },
    { name: "Chaeyun", role: "B.S.", gx: 3.1, gy: 12.2, face: "", color: "#0d9488", quotes: ["Robotic arm calibrated! 🤖", "Dataset benchmark clean"] }
  ];

  let pgPlayerState = { gx: 4.5, gy: 4.8, targetGx: 4.5, targetGy: 4.8 };

  function renderPlaygroundPanel() {
    const ko = state.lang === "ko";
    const st = PG_STATIONS.find((s) => s.id === state.pgStation) || PG_STATIONS[0];
    let bodyHtml = "";

    if (st.id === "pi") {
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "연구실 디지털 트윈 브리핑" : "DI Lab Briefing"}</div>
          <div class="sim-output">
            <div><strong>PI:</strong> Prof. Joonhee Kang (Assistant Professor)</div>
            <div><strong>${ko ? "구성원" : "Researchers"}:</strong> 13 Active + 7 Alumni</div>
            <div><strong>${ko ? "위치" : "Office"}:</strong> Samsung Ind.-Univ. Bldg., Room 101, PNU</div>
            <div style="margin-top:6px;">${ko ? D.home.openPositionsKo : D.home.openPositionsEn}</div>
          </div>
        </div>
        <div class="sim-actions">
          <a href="#members" class="sim-btn">${ko ? "구성원 전체 보기" : "View Members"} &rarr;</a>
          <a href="#location" class="sim-btn secondary">${ko ? "지원·오시는 길" : "Visit & Apply"}</a>
        </div>
      `;
    } else if (st.id === "llm") {
      const samples = [
        {
          citation: "Adv. Intell. Discov. 2026, e70151 (PCEC Electrolyte)",
          snippet: '"Y/Yb-codoped BaCe0.7Zr0.1Y0.1Yb0.1O3-d sintered at 1450 C delivers 24 mS/cm proton conductivity at 600 C (Ea = 0.43 eV) in humid air."',
          schema: `{ "formula": "BCZYYb7111", "a_site": "Ba", "b_site": ["Ce", "Zr"], "dopant": ["Y", "Yb"], "sigma_H_mScm": 24.0, "Ea_eV": 0.43, "T_C": 600 }`
        },
        {
          citation: "Chem. Mater. 2024, 36, 11065 (Li2MnO3)",
          snippet: '"Monoclinic Li2MnO3 crystallizes in space group C2/m with a = 4.988 A, b = 8.623 A, c = 10.141 A, beta = 109.541 deg."',
          schema: `{ "formula": "Li2MnO3", "space_group": "C2/m", "a": 4.988, "b": 8.623, "c": 10.141, "beta": 109.541, "wyckoff": ["Mn(4g)", "Li(4h,2c,2b)", "O(4i,8j)"] }`
        }
      ];
      const cur = samples[state.pgLlmIdx % samples.length];
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "LLM 문헌 → 결정 온톨로지 추출기" : "Interactive LLM Literature-to-Crystal Extractor"}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn" id="pg-run-llm">${ko ? "온톨로지 추출 실행" : "Run LLM Extractor"}</button>
            <button type="button" class="sim-btn secondary" id="pg-next-llm">${ko ? "다른 논문 샘플" : "Switch Paper"}</button>
          </div>
          <div class="sim-output">
            <div style="font-weight:700;color:var(--navy);margin-bottom:4px;">${escapeHtml(cur.citation)}</div>
            <div style="font-style:italic;color:var(--ink-secondary);margin-bottom:8px;">${escapeHtml(cur.snippet)}</div>
            ${
              state.pgLlmExtracted
                ? `<pre style="margin:0;white-space:pre-wrap;font-size:11.5px;background:#f8fafc;padding:8px;border-radius:4px;border:1px solid var(--border);">${escapeHtml(cur.schema)}</pre>`
                : `<div style="color:var(--ink-muted);font-size:12px;">${ko ? "상단 '온톨로지 추출 실행'을 눌러 JSON 스키마를 확인하세요." : "Click 'Run LLM Extractor' to parse crystallographic metadata."}</div>`
            }
          </div>
        </div>
      `;
    } else if (st.id === "crystal") {
      const crystalMap = {
        lmo: {
          title: "Monoclinic Li2MnO3 (C2/m)",
          img: "assets/home_q3.png?v=li2mno3_v13",
          meta: "a = 4.988 A · b = 8.623 A · c = 10.141 A · Chem. Mater. 2024"
        },
        argyrodite: {
          title: "MLIP Synthesis MD · Lithium Thiophosphate",
          img: "assets/home_argyrodite.png?v=arg12",
          meta: "Li2S + P2S5 Reactive Synthesis MD · Chem. Eng. J. 2026"
        },
        cluster: {
          title: "Planar Co–N4 Single-Atom Catalyst",
          img: "assets/home_sac.png?v=sac12",
          meta: "Strain-Engineered Co–N4 Active Center · Nanoscale 2026 · Adv. Sci. 2025"
        }
      };
      const cr = crystalMap[state.pgCrystal] || crystalMap.lmo;
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "홀로그램 결정 구조 전환 & 이온 확산" : "Hologram Structure & Ion Diffusion"}</div>
          <img src="${cr.img}" alt="${escapeHtml(cr.title)}" class="crystal-preview-mini">
          <div style="font-weight:700;font-size:13.5px;color:var(--navy);">${escapeHtml(cr.title)}</div>
          <div style="font-size:12px;color:var(--ink-muted);margin-bottom:10px;">${escapeHtml(cr.meta)}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn secondary ${state.pgCrystal === "lmo" ? "active" : ""}" data-pg-crystal="lmo">Li2MnO3</button>
            <button type="button" class="sim-btn secondary ${state.pgCrystal === "argyrodite" ? "active" : ""}" data-pg-crystal="argyrodite">Argyrodite</button>
            <button type="button" class="sim-btn secondary ${state.pgCrystal === "cluster" ? "active" : ""}" data-pg-crystal="cluster">Co–N4 SAC</button>
          </div>
          <button type="button" class="sim-btn" id="pg-toggle-diff">
            ${state.pgDiffusion ? (ko ? "Li+ 확산 애니메이션 끄기" : "Pause Li+ Hopping") : ko ? "Li+ 확산 애니메이션 켜기" : "Animate Li+ Hopping"}
          </button>
        </div>
      `;
    } else if (st.id === "hpc") {
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "실시간 SLURM 작업 대기열" : "Virtual SLURM Compute Queue"}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn" id="pg-submit-job">sbatch run_slurm.sh</button>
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
    } else if (st.id === "battery") {
      const props = {
        lmo: {
          name: "Li2MnO3-rich Layered Cathode (NCM / LLO)",
          metrics: [
            ["Average Voltage", "4.15 V vs. Li/Li+"],
            ["Specific Capacity", "252 mAh g^-1"],
            ["Oxygen Redox Stability", "Stabilized (C2/m honeycombing)"]
          ]
        },
        lpsc: {
          name: "Li6PS5Cl-x Halide-Rich Argyrodite",
          metrics: [
            ["Ionic Conductivity (298 K)", "6.8 mS cm^-1"],
            ["Activation Energy (Ea)", "0.24 eV"],
            ["Electrochemical Window", "0.9 – 2.9 V (MLIP-AIMD)"]
          ]
        },
        catalyst: {
          name: "Core-Shell Nanocluster Electrocatalyst",
          metrics: [
            ["Overpotential (eta_10)", "28 mV (HER, 0.5M H2SO4)"],
            ["Delta G_H* Descriptor", "-0.04 eV (near thermoneutral)"],
            ["Cohesive Stability", "Retained @ 800 K MD"]
          ]
        }
      };
      const bm = props[state.pgBatteryMat] || props.lmo;
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "계산화학 물성 비교기" : "Predicted Property Explorer"}</div>
          <div class="sim-actions">
            <button type="button" class="sim-btn secondary ${state.pgBatteryMat === "lmo" ? "active" : ""}" data-pg-bat="lmo">${ko ? "층상계 양극재" : "Layered Cathode"}</button>
            <button type="button" class="sim-btn secondary ${state.pgBatteryMat === "lpsc" ? "active" : ""}" data-pg-bat="lpsc">${ko ? "고체전해질" : "Solid Electrolyte"}</button>
            <button type="button" class="sim-btn secondary ${state.pgBatteryMat === "catalyst" ? "active" : ""}" data-pg-bat="catalyst">${ko ? "전기촉매" : "Electrocatalyst"}</button>
          </div>
          <div class="sim-output">
            <div style="font-weight:700;color:var(--navy);margin-bottom:6px;">${escapeHtml(bm.name)}</div>
            ${bm.metrics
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
    } else if (st.id === "award") {
      bodyHtml = `
        <div class="sim-box">
          <div class="sim-box-title">${ko ? "AI Co-Scientist 대상 & 랩 라운지" : "AI Co-Scientist Grand Prize & Lounge"}</div>
          <img src="assets/news_08.png" alt="AI Co-Scientist Challenge Korea Grand Prize" class="crystal-preview-mini" style="cursor:pointer;" data-cover-img="assets/news_08.png" data-cover-title="AI Co-Scientist Challenge Korea — Grand Prize">
          <div class="sim-actions">
            <button type="button" class="sim-btn" id="pg-coffee-btn">
              ${state.pgCoffeeBoost ? (ko ? "에스프레소 부스트 ON (속도 1.5x)" : "Espresso Boost ON (1.5x Speed)") : ko ? "가상 에스프레소 마시기 (+50% 속도)" : "Grab Virtual Espresso (+50% Speed)"}
            </button>
          </div>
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
              <div class="matrix-sync-overlay active" id="pg-matrix-overlay" aria-hidden="true">
                <canvas id="pg-matrix-rain"></canvas>
                <div class="matrix-terminal-box" id="pg-matrix-log"></div>
              </div>
            </div>
            <div class="metaverse-hud">
              <span>${
                ko
                  ? "V: 1인칭 동기화 · 멤버 클릭: mugy 들기 · 우클릭/Space: 던지기 · R: 호루라기 · 드래그: 시점 회전"
                  : "V: 1st-Person Sync · Click Member: mugy · Right-Click/Space: Throw · R: Whistle · Drag: Look/Orbit"
              }</span>
              <div class="metaverse-dpad">
                <button type="button" class="dpad-btn fp-btn" id="pg-fp-toggle" title="Toggle 1st-Person Neural Sync (V)">${ko ? "1인칭(V)" : "1st Person(V)"}</button>
                <span class="pikmin-hud-badge" id="pg-pikmin-badge">${ko ? "🌱 mugy 0명" : "🌱 mugy: 0"}</span>
                <button type="button" class="dpad-btn pikmin-btn" id="pg-whistle-btn" title="Whistle Gather (R)">${ko ? "호루라기(R)" : "Whistle(R)"}</button>
                <button type="button" class="dpad-btn pikmin-btn" id="pg-throw-btn" title="Throw Held mugy (Space)">${ko ? "던지기(Space)" : "Throw"}</button>
                <button type="button" class="dpad-btn" id="pg-drop-btn" style="width:auto;padding:0 8px;" title="Release All (Q)">${ko ? "내려놓기" : "Drop"}</button>
                <button type="button" class="dpad-btn" id="pg-expand-toggle" style="width:auto;padding:0 9px;" title="Expand 3D Viewport">${ko ? "와이드뷰" : "Wide Stage"}</button>
                <button type="button" class="dpad-btn" id="pg-cam-toggle" style="width:auto;padding:0 9px;margin-right:2px;" title="Toggle Overview Camera">${ko ? "전체뷰" : "Overview"}</button>
                <button type="button" class="dpad-btn" data-dpad="-1,0" title="Left">&larr;</button>
                <button type="button" class="dpad-btn" data-dpad="0,-1" title="Up">&uarr;</button>
                <button type="button" class="dpad-btn" data-dpad="0,1" title="Down">&darr;</button>
                <button type="button" class="dpad-btn" data-dpad="1,0" title="Right">&rarr;</button>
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
    const runLlm = document.getElementById("pg-run-llm");
    if (runLlm) {
      runLlm.addEventListener("click", () => {
        state.pgLlmExtracted = true;
        refreshPlaygroundPanelOnly();
      });
    }
    const nextLlm = document.getElementById("pg-next-llm");
    if (nextLlm) {
      nextLlm.addEventListener("click", () => {
        state.pgLlmIdx = (state.pgLlmIdx + 1) % 2;
        state.pgLlmExtracted = true;
        refreshPlaygroundPanelOnly();
      });
    }
    document.querySelectorAll("[data-pg-crystal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pgCrystal = btn.getAttribute("data-pg-crystal");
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
    const submitJob = document.getElementById("pg-submit-job");
    if (submitJob) {
      submitJob.addEventListener("click", () => {
        const nextId = String(84202 + state.pgSlurmJobs.length);
        const names = ["vasp_o3_cathode", "mlip_argyrodite", "dft_con4_spin"];
        const nodePool = ["cpu-epyc64", "gpu-a100x4", "cpu-xeon48"];
        state.pgSlurmJobs.unshift({
          id: nextId,
          name: names[state.pgSlurmJobs.length % names.length],
          nodes: nodePool[state.pgSlurmJobs.length % nodePool.length],
          state: "RUNNING"
        });
        if (state.pgSlurmJobs.length > 5) state.pgSlurmJobs.pop();
        refreshPlaygroundPanelOnly();
      });
    }
    document.querySelectorAll("[data-pg-bat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pgBatteryMat = btn.getAttribute("data-pg-bat");
        refreshPlaygroundPanelOnly();
      });
    });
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
        state.pgStation = "award";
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
