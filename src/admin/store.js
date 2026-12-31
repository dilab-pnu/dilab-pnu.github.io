// Shared state, config getters, domain serialization, and pure helpers for Web Admin Studio (#admin).

export function getAdminConfig() {
  const win = typeof window !== "undefined" ? window : globalThis.window || {};
  const cfg = win.DILAB_CONFIG || {};
  return {
    ORG_NAME: cfg.org || "dilab-pnu",
    REPO_SLUG: cfg.repo || "dilab-pnu/dilab-pnu.github.io",
    PUBLISH_BRANCH: cfg.publishBranch || "develop",
    EDITORS_TEAM: cfg.editorsTeam || "website-editors",
    SITE_ORIGIN: String(cfg.siteOrigin || "https://dilab-pnu.github.io").replace(/\/+$/, ""),
    YHIH_API_ORIGIN: String(cfg.yhihApiOrigin || "").replace(/\/+$/, "")
  };
}

export function getContentDomainMeta() {
  const win = typeof window !== "undefined" ? window : globalThis.window || {};
  const CONTENT_DOMAINS =
    (win.DILabContent && win.DILabContent.ALL_DOMAINS) ||
    ["site", "people", "publications", "news", "research", "photos", "software", "games"];
  const DOMAIN_FILES =
    (win.DILabContent && win.DILabContent.DOMAIN_FILES) || {
      site: "content/site.json",
      people: "content/people.json",
      publications: "content/publications.json",
      news: "content/news.json",
      research: "content/research.json",
      photos: "content/photos.json",
      software: "content/software.json",
      games: "content/games.json"
    };
  const DOMAIN_KEYS =
    (win.DILabContent && win.DILabContent.DOMAIN_KEYS) || {
      site: ["home", "location", "siteCopy", "quotes"],
      people: ["pi", "memberGroups", "alumni"],
      publications: ["publications", "covers"],
      news: ["news"],
      research: ["researchAreas"],
      photos: ["photos"],
      software: ["software"],
      games: ["games"]
    };
  return { CONTENT_DOMAINS, DOMAIN_FILES, DOMAIN_KEYS };
}

export const METALAB_BOOTH_OPTIONS = [
  { id: "kg", label: "01 지식그래프 (kg)" },
  { id: "robot", label: "02 로봇팔 (robot)" },
  { id: "aibat", label: "03 배터리 AI (aibat)" },
  { id: "lime", label: "04 액체전해질 (lime)" },
  { id: "lmo", label: "05 리튬과잉 양극 (lmo)" },
  { id: "sac", label: "06 단일원자 촉매 (sac)" },
  { id: "hpc", label: "HPC 서버존 (hpc)" },
  { id: "pi", label: "지도교수실 (pi)" }
];
export const KNOWN_METALAB_BOOTH_SET = new Set(METALAB_BOOTH_OPTIONS.map((b) => b.id));
export const SAFE_FACE_UV_RE = /^(?:assets\/(?:uploads\/)?)?face_uv_[a-zA-Z0-9_-]{1,80}\.(?:jpg|jpeg|png|webp)$/;

export function normRosterKo(s) {
  return String(s || "")
    .replace(/\s*\([^)]*\)\s*/g, "")
    .replace(/[\s_-]+/g, "")
    .toLowerCase();
}

export function makeUniqueNewsId(dateStr, titleStr, D) {
  const digits = String(dateStr || "").replace(/[^0-9]/g, "").slice(0, 8);
  const asciiSlug = String(titleStr || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
  const base = `news-${digits || Date.now().toString(36)}${asciiSlug ? `-${asciiSlug}` : ""}`;
  const used = new Set(
    ((D && Array.isArray(D.news) ? D.news : []) || [])
      .map((n) => (n && n.id ? String(n.id) : ""))
      .filter(Boolean)
  );
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

export function slugifyMemberId(nameEn, fallback) {
  const clean = String(nameEn || "")
    .replace(/\s*\([^)]*\)\s*/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || fallback || `member-${Date.now().toString(36)}`;
}

export function makeUniqueMemberId(nameEn, D, excludeMember) {
  const base = slugifyMemberId(nameEn, `member-${Date.now().toString(36)}`);
  const used = new Set();
  if (D && D.pi && D.pi !== excludeMember && D.pi.id) used.add(String(D.pi.id));
  for (const grp of (D && Array.isArray(D.memberGroups) ? D.memberGroups : [])) {
    for (const m of (grp && Array.isArray(grp.members) ? grp.members : [])) {
      if (m && m !== excludeMember && m.id) used.add(String(m.id));
    }
  }
  for (const a of (D && Array.isArray(D.alumni) ? D.alumni : [])) {
    if (a && a !== excludeMember && a.id) used.add(String(a.id));
  }
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

export function parseGameOrder(v) {
  return v !== "" && v != null && Number.isFinite(Number(v)) ? Number(v) : 999;
}

export function getOAuthRelayUrl() {
  if (window.DILabUtil && typeof window.DILabUtil.getOAuthRelayUrl === "function") {
    return window.DILabUtil.getOAuthRelayUrl();
  }
  if (window.DILAB_CONFIG && window.DILAB_CONFIG.oauthApiOrigin) {
    return String(window.DILAB_CONFIG.oauthApiOrigin).replace(/\/+$/, "");
  }
  return "";
}

export function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function base64ToUtf8(b64) {
  const clean = b64.replace(/\s+/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(bytes);
}

export function esc(s) {
  if (window.DILabUtil && typeof window.DILabUtil.esc === "function") return window.DILabUtil.esc(s);
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function inferGraduateDegree(groupObj, gi) {
  const label = `${(groupObj && groupObj.titleEn) || ""} ${(groupObj && groupObj.titleKo) || ""}`;
  if (/Ph\.?\s*D|박사/i.test(label)) return { degree: "Ph.D.", degreeKo: "박사" };
  if (/M\.?\s*S|석사/i.test(label)) return { degree: "M.S.", degreeKo: "석사" };
  if (/B\.?\s*S|학부|학사/i.test(label)) return { degree: "B.S.", degreeKo: "학사" };
  return gi <= 1 ? { degree: "Ph.D.", degreeKo: "박사" } : gi === 2 ? { degree: "M.S.", degreeKo: "석사" } : { degree: "B.S.", degreeKo: "학사" };
}

export function safeUrlInput(u) {
  const s = String(u || "").trim();
  if (!s) return "";
  if (/^(https?:\/\/|mailto:)/i.test(s)) return s;
  return "";
}


const _initCfg = getAdminConfig();
const REPO_SLUG = _initCfg.REPO_SLUG;
const PUBLISH_BRANCH = _initCfg.PUBLISH_BRANCH;


export const adminState = {
  stage: "logged_out", // logged_out | checking | unapproved_org_member | editor | local_preview
  token: "",
  repo: REPO_SLUG,
  branch: PUBLISH_BRANCH,
  baseDomainShas: {},
  baseDomainText: {},
  loadedDomains: [],
  syncFailed: false,
  user: null, // { login, avatar_url, name }
  role: "none", // maintainer | editor | pending_org | external
  requestSubmitted: false,
  tab: "publications", // publications | news | members | photos | site | games | access | visitors
  siteSubTab: "home_copy", // home_copy | quotes | research | pi | covers | software
  editingSwKey: "atmos", // atmos | kangd3
  dirty: false,
  saving: false,
  compressing: false,
  statusMsg: "",
  statusType: "info",
  pubFilter: "",
  editingPubIdx: -1,
  editingNewsIdx: -1,
  editingMem: null, // { gi, mi } | null
  memberPhotoRemoved: false,
  editingAlumIdx: -1,
  lastAutoCheckedToken: "",
  orgMembers: [], // [{ login, avatar_url, editorRole: 'maintainer'|'member'|null }]
  pendingIssues: [], // [{ number, title, userLogin, createdAt }]
  teamLoaded: false,
  visitsLoaded: false,
  visitsLoading: false,
  visitsError: "",
  visitsData: null,
  refDraftTag: "",
  refDraftRoute: "#playground",
  setupOpen: false,
  isOwner: false,
  pendingUploads: {}
};

export const adminRuntime = {
  activeRerender: null,
  activeOAuthPopup: null,
  activePublishSeq: 0
};

export function setBanner(msg, type) {
  adminState.statusMsg = msg;
  adminState.statusType = type || "info";
}

export function resetAdminAuthState() {
  const cfg = getAdminConfig();
  adminState.stage = "logged_out";
  adminState.token = "";
  adminState.repo = cfg.REPO_SLUG;
  adminState.branch = cfg.PUBLISH_BRANCH;
  adminState.baseDomainShas = {};
  adminState.baseDomainText = {};
  adminState.loadedDomains = [];
  adminState.syncFailed = false;
  adminState.user = null;
  adminState.role = "none";
  adminState.isOwner = false;
  adminState.requestSubmitted = false;
  adminState.tab = "publications";
  adminState.dirty = false;
  adminState.saving = false;
  adminState.editingPubIdx = -1;
  adminState.editingNewsIdx = -1;
  adminState.editingMem = null;
  adminState.memberPhotoRemoved = false;
  adminState.editingAlumIdx = -1;
  adminState.lastAutoCheckedToken = "";
  adminState.orgMembers = [];
  adminState.pendingIssues = [];
  adminState.teamLoaded = false;
  adminState.visitsLoaded = false;
  adminState.visitsLoading = false;
  adminState.visitsError = "";
  adminState.visitsData = null;
  adminState.pendingUploads = {};
}

export function serializeDomainJson(domain) {
  const { DOMAIN_KEYS } = getContentDomainMeta();
  const keys = DOMAIN_KEYS[domain] || [];
  const D = window.LAB_DATA || {};
  const payload = {};
  for (const k of keys) {
    payload[k] = D[k];
  }
  return JSON.stringify(payload, null, 2) + "\n";
}

export function getDirtyDomains() {
  const { CONTENT_DOMAINS } = getContentDomainMeta();
  const dirty = [];
  for (const d of CONTENT_DOMAINS) {
    if (!Object.prototype.hasOwnProperty.call(adminState.baseDomainText, d)) continue;
    if (serializeDomainJson(d) !== adminState.baseDomainText[d]) {
      dirty.push(d);
    }
  }
  return dirty;
}

export function downloadContentBackup() {
  const { CONTENT_DOMAINS, DOMAIN_FILES } = getContentDomainMeta();
  const bundle = {};
  for (const d of CONTENT_DOMAINS) {
    bundle[DOMAIN_FILES[d]] = JSON.parse(serializeDomainJson(d));
  }
  const blob = new Blob([JSON.stringify(bundle, null, 2) + "\n"], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "dilab-content-backup.json";
  a.click();
  URL.revokeObjectURL(url);
}

export function resolvePreviewSrc(src) {
  if (!src) return "";
  if (adminState.pendingUploads[src]) return adminState.pendingUploads[src].previewUrl;
  return src;
}

export function getEditingMemberRef(D) {
  if (!adminState.editingMem) return null;
  const { gi, mi } = adminState.editingMem;
  if (!D.memberGroups[gi] || !D.memberGroups[gi].members[mi]) {
    adminState.editingMem = null;
    adminState.memberPhotoRemoved = false;
    return null;
  }
  return { gi, mi, member: D.memberGroups[gi].members[mi] };
}

export function ensureCmsDefaults(D) {
  if (!D.siteCopy) D.siteCopy = {};
  if (!D.siteCopy.pages) D.siteCopy.pages = {};
  if (!Array.isArray(D.quotes)) D.quotes = [];
  if (!Array.isArray(D.researchAreas)) D.researchAreas = [];
  if (!Array.isArray(D.covers)) D.covers = [];
  if (!D.software) D.software = {};
  if (!D.software.atmos) D.software.atmos = { name: "ATMOS", subtitle: "Atomic Modeling Studio", features: [] };
  if (!D.software.kangd3) D.software.kangd3 = { name: "KANG-D3", subtitle: "GPU DFT-D3 Engine", features: [] };
  return D;
}

export function hasUnsavedAdminChanges() {
  return Boolean(
    (adminState.stage === "editor" || adminState.stage === "local_preview") &&
      (adminState.dirty || getDirtyDomains().length > 0 || Object.keys(adminState.pendingUploads).length > 0)
  );
}
