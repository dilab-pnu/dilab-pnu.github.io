// Shared site configuration, runtime handles, and SPA UI state (pure Native ESM).

export const ASSET_VER = "bd880215";
export const SCHOLAR_METRICS_CACHE_KEY = "dilab_openalex_metrics_v2";
export const SCHOLAR_METRICS_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

export function getSiteConfig() {
  const cfg = (typeof window !== "undefined" && window.DILAB_CONFIG) || {};
  const oauthApiOrigin = String(cfg.oauthApiOrigin || "").replace(/\/+$/, "");
  const yhihApiOrigin = String(cfg.yhihApiOrigin || "").replace(/\/+$/, "");
  return {
    cfg,
    OAUTH_API_ORIGIN: oauthApiOrigin,
    YHIH_API_ORIGIN: yhihApiOrigin,
    LIKES_API: oauthApiOrigin ? `${oauthApiOrigin}/likes` : ""
  };
}

export function getLabData() {
  return (typeof window !== "undefined" && window.LAB_DATA) || {};
}

export const OFFICIAL_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
  <path d="M22 24 H44 C64 24 78 39 78 60 C78 81 64 96 44 96 H22 V24 Z" fill="#0f2537"/>
  <rect x="86" y="24" width="14" height="72" rx="7" fill="#005bac"/>
</svg>`;
export const OFFICIAL_LOGO_DARK_BG_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
  <path d="M22 24 H44 C64 24 78 39 78 60 C78 81 64 96 44 96 H22 V24 Z" fill="#f8fafc"/>
  <rect x="86" y="24" width="14" height="72" rx="7" fill="#5b9bd5"/>
</svg>`;

export const runtime = {
  pgCleanupFn: null,
  orbCleanupFn: null,
  locMapCleanupFn: null,
  revealObserver: null,
  activeDossierMemberId: null,
  lastFocusedBeforeModal: null,
  asyncMountToken: 0,
  stampToastTimer: null,
  render: null
};

export const dom = {
  getMain: () => (typeof document !== "undefined" ? document.getElementById("app-main") : null),
  getNavLinks: () => (typeof document !== "undefined" ? Array.from(document.querySelectorAll(".nav-link")) : []),
  getNavEl: () => (typeof document !== "undefined" ? document.getElementById("site-nav") : null),
  getNavToggle: () => (typeof document !== "undefined" ? document.getElementById("nav-toggle") : null),
  getLangBtn: () => (typeof document !== "undefined" ? document.getElementById("lang-toggle") : null),
  getHeaderBrandSlot: () => (typeof document !== "undefined" ? document.getElementById("header-brand-mark") : null),
  getFooterBrandSlot: () => (typeof document !== "undefined" ? document.getElementById("footer-brand-mark") : null),
  getHeaderCalLink: () => (typeof document !== "undefined" ? document.getElementById("header-cal-link") : null)
};

export const state = {
  route: "home",
  lang: "en",
  pubYear: "all",
  pubQuery: "",
  newsFilter: "all",
  photoYear: "all",
  heroSpecimen: 0,
  orbSelected: "",
  orbFilterShell: "all",
  orbPaused: null, // null until first shown: follows prefers-reduced-motion
  swTool: "atmos",
  swTab: "agent",
  kangd3Tab: "python",
  pgActiveGame: null,
  pgDrawerOpen: false,
  pgLikes: {},
  scholarMetrics: {
    works: (() => { const d = getLabData(); return Array.isArray(d.publications) && d.publications.length ? d.publications.length : 94; })(),
    citations: 3792,
    hIndex: 32
  },
  pgStation: "kg",
  pgVisitedZones: [],
  pgMuted: false,
  pgCoffeeBoost: false,
  pgKgTopic: "argyrodite",
  pgRobotMode: "vial",
  pgRobotTurbo: false,
  pgAiCell: "ncm811",
  pgLimeSystem: "lhce",
  pgLmoStrain: "0",
  pgDiffusion: true,
  pgSacSite: "con4_strain",
  pgSacSpinAnim: true,
  pgHpcPreset: "vasp_lmo",
  pgSlurmJobs: [
    { id: "84192", name: "dft_lmo_strain", nodes: "cpu-epyc64", state: "RUNNING" },
    { id: "84195", name: "lhce_li_sei_md", nodes: "cpu-epyc64", state: "RUNNING" },
    { id: "84201", name: "dft_con4_spin", nodes: "gpu-v100x2", state: "RUNNING" }
  ]
};
