// DI Lab @ PNU — 2-Tier Pure JSON Content Loader
// Replaces monolithic js/data.js while preserving window.LAB_DATA object identity in-place.
//
// Core Tier (5 files, fetched in parallel at initial boot with all-or-nothing localStorage fallback):
//   content/site.json, content/people.json, content/publications.json, content/news.json, content/research.json
// Lazy Tier (3 files, fetched on demand on #photo, #software, #playground, and #admin):
//   content/photos.json, content/software.json, content/games.json

(function () {
  if (typeof window === "undefined") return;

  const CORE_DOMAINS = Object.freeze(["site", "people", "publications", "news", "research"]);
  const LAZY_DOMAINS = Object.freeze(["photos", "software", "games"]);
  const ALL_DOMAINS = Object.freeze(CORE_DOMAINS.concat(LAZY_DOMAINS));

  const DOMAIN_FILES = Object.freeze({
    site: "content/site.json",
    people: "content/people.json",
    publications: "content/publications.json",
    news: "content/news.json",
    research: "content/research.json",
    photos: "content/photos.json",
    software: "content/software.json",
    games: "content/games.json"
  });

  const DOMAIN_KEYS = Object.freeze({
    site: Object.freeze(["home", "location", "siteCopy", "quotes"]),
    people: Object.freeze(["pi", "memberGroups", "alumni"]),
    publications: Object.freeze(["publications", "covers"]),
    news: Object.freeze(["news"]),
    research: Object.freeze(["researchAreas"]),
    photos: Object.freeze(["photos"]),
    software: Object.freeze(["software"]),
    games: Object.freeze(["games"])
  });

  const CORE_CACHE_KEY = "dilab_content_core_v1";
  const RELOAD_UNTIL_KEY = "dilab_content_reload_until";

  function createDefaultLabData() {
    return {
      home: {
        eyebrowEn: "",
        eyebrowKo: "",
        title: "Data Intelligence Lab",
        introEn: "",
        introKo: "",
        openPositionsEn: "",
        openPositionsKo: ""
      },
      location: {
        addressKo: "",
        addressEn: "",
        officeAddressKo: "",
        officeAddressEn: "",
        email: "",
        mapSrc: "",
        googleMapUrl: "",
        naverMapUrl: "",
        places: []
      },
      siteCopy: { pages: {} },
      quotes: [],
      pi: {
        id: "joonhee-kang",
        nameEn: "Joonhee Kang",
        nameKo: "강준희",
        faceUv: "assets/face_uv_01.jpg",
        boothIds: ["pi"],
        active: true,
        keywordsEn: [],
        keywordsKo: [],
        careerEn: [],
        careerKo: [],
        educationEn: [],
        educationKo: [],
        links: []
      },
      memberGroups: [],
      alumni: [],
      publications: [],
      covers: [],
      news: [],
      researchAreas: [],
      photos: [],
      software: {},
      games: []
    };
  }

  // Always preserve existing window.LAB_DATA object identity (bare LAB_DATA and `const D = window.LAB_DATA`).
  if (!window.LAB_DATA || typeof window.LAB_DATA !== "object") {
    window.LAB_DATA = createDefaultLabData();
  } else {
    const defaults = createDefaultLabData();
    for (const k of Object.keys(defaults)) {
      if (window.LAB_DATA[k] === undefined) {
        window.LAB_DATA[k] = defaults[k];
      }
    }
  }

  function resolveBaseUrl(override) {
    const raw =
      override ||
      window.DILAB_CONTENT_BASE ||
      (window.DILAB_CONFIG && window.DILAB_CONFIG.contentBaseUrl) ||
      "./content/";
    const s = String(raw).trim();
    return s.endsWith("/") ? s : `${s}/`;
  }

  function shouldForceReloadFromSession() {
    try {
      const raw =
        window.localStorage.getItem(RELOAD_UNTIL_KEY) ||
        window.sessionStorage.getItem(RELOAD_UNTIL_KEY) ||
        "";
      const until = Number(raw);
      if (Number.isFinite(until) && until > Date.now()) {
        return true;
      }
      if (raw) {
        try { window.localStorage.removeItem(RELOAD_UNTIL_KEY); } catch (_) {}
        try { window.sessionStorage.removeItem(RELOAD_UNTIL_KEY); } catch (_) {}
      }
    } catch (_) {}
    return false;
  }

  function markPublishedReloadWindow(durationMs) {
    const ms = Number.isFinite(Number(durationMs)) && Number(durationMs) > 0 ? Number(durationMs) : 180000;
    const until = String(Date.now() + ms);
    try { window.localStorage.setItem(RELOAD_UNTIL_KEY, until); } catch (_) {}
    try { window.sessionStorage.setItem(RELOAD_UNTIL_KEY, until); } catch (_) {}
  }

  function validateDomainPayload(domain, payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error(`Invalid JSON object for domain '${domain}'`);
    }
    const keys = DOMAIN_KEYS[domain];
    if (!keys) throw new Error(`Unknown content domain '${domain}'`);
    for (const k of keys) {
      if (!(k in payload)) {
        throw new Error(`Missing required key '${k}' in content/${domain}.json`);
      }
    }
    if (domain === "site" && "adminConfig" in payload) {
      throw new Error("content/site.json must not contain adminConfig");
    }
    return payload;
  }

  function applyDomainData(domain, payload) {
    const valid = validateDomainPayload(domain, payload);
    // Advance per-domain sequence so any older in-flight fetch cannot overwrite externally applied data (e.g. #admin GitHub sync).
    nextDomainSeq(domain);
    const keys = DOMAIN_KEYS[domain];
    const patch = {};
    for (const k of keys) {
      patch[k] = valid[k];
    }
    Object.assign(window.LAB_DATA, patch);
    loadedDomains.add(domain);
    return patch;
  }

  function saveCoreSnapshotFromLabData() {
    try {
      const domains = {};
      for (const d of CORE_DOMAINS) {
        if (!loadedDomains.has(d)) return false;
        const obj = {};
        for (const k of DOMAIN_KEYS[d]) obj[k] = window.LAB_DATA[k];
        domains[d] = obj;
      }
      window.localStorage.setItem(
        CORE_CACHE_KEY,
        JSON.stringify({ v: 1, savedAt: Date.now(), domains })
      );
      return true;
    } catch (_) {
      return false;
    }
  }

  function readValidCoreSnapshot() {
    try {
      const raw = window.localStorage.getItem(CORE_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.v !== 1 || !parsed.domains || typeof parsed.domains !== "object") {
        return null;
      }
      for (const d of CORE_DOMAINS) {
        validateDomainPayload(d, parsed.domains[d]);
      }
      return parsed.domains;
    } catch (_) {
      return null;
    }
  }

  const loadedDomains = new Set();
  const inflightByDomain = new Map();
  const domainSeq = new Map();
  let usedFallbackCache = false;
  let coreBootPromise = null;

  function nextDomainSeq(domain) {
    const next = (domainSeq.get(domain) || 0) + 1;
    domainSeq.set(domain, next);
    return next;
  }

  async function fetchDomainJson(domain, opts) {
    if (!DOMAIN_FILES[domain]) {
      throw new Error(`Unknown content domain: ${domain}`);
    }
    const o = opts || {};
    const forceReload = Boolean(o.reload) || shouldForceReloadFromSession();
    const baseUrl = resolveBaseUrl(o.baseUrl);
    const url = `${baseUrl}${domain}.json`;

    // Consume <head> inline prefetch promise only for default ./content/ baseUrl when not forcing reload
    if (
      !forceReload &&
      !o.baseUrl &&
      baseUrl === "./content/" &&
      window.__dilabPrefetchPromises &&
      window.__dilabPrefetchPromises[domain]
    ) {
      const prefetched = window.__dilabPrefetchPromises[domain];
      delete window.__dilabPrefetchPromises[domain];
      const data = await prefetched;
      return validateDomainPayload(domain, data);
    }

    const res = await fetch(url, {
      cache: forceReload ? "reload" : "default",
      headers: { Accept: "application/json" }
    });
    if (!res.ok) {
      const err = new Error(`Failed to fetch ${url} (HTTP ${res.status})`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    return validateDomainPayload(domain, data);
  }

  function loadDomain(domain, opts) {
    if (!DOMAIN_FILES[domain]) {
      return Promise.reject(new Error(`Unknown content domain: ${domain}`));
    }
    const o = opts || {};
    const forceReload = Boolean(o.reload);
    if (!forceReload && loadedDomains.has(domain)) {
      return Promise.resolve(window.LAB_DATA);
    }
    if (!forceReload && inflightByDomain.has(domain)) {
      return inflightByDomain.get(domain);
    }
    const seq = nextDomainSeq(domain);
    const p = fetchDomainJson(domain, o)
      .then((payload) => {
        if (domainSeq.get(domain) === seq) {
          applyDomainData(domain, payload);
          if (CORE_DOMAINS.includes(domain)) {
            saveCoreSnapshotFromLabData();
          }
        }
        return window.LAB_DATA;
      })
      .finally(() => {
        if (inflightByDomain.get(domain) === p) {
          inflightByDomain.delete(domain);
        }
      });
    inflightByDomain.set(domain, p);
    return p;
  }

  async function loadCore(opts) {
    const o = opts || {};
    const forceReload = Boolean(o.reload);
    if (!forceReload && CORE_DOMAINS.every((d) => loadedDomains.has(d))) {
      return window.LAB_DATA;
    }
    if (!forceReload && coreBootPromise) {
      return coreBootPromise;
    }

    // All-or-nothing Core fetch: parse and validate ALL 5 Core JSONs before mutating window.LAB_DATA,
    // so a transient failure on 1 domain cleanly falls back to the complete last-good snapshot.
    const seqs = CORE_DOMAINS.map((d) => nextDomainSeq(d));
    const run = (async () => {
      try {
        const payloads = await Promise.all(
          CORE_DOMAINS.map((d) => fetchDomainJson(d, o))
        );
        for (let i = 0; i < CORE_DOMAINS.length; i++) {
          if (domainSeq.get(CORE_DOMAINS[i]) === seqs[i]) {
            applyDomainData(CORE_DOMAINS[i], payloads[i]);
          }
        }
        usedFallbackCache = false;
        saveCoreSnapshotFromLabData();
        return window.LAB_DATA;
      } catch (err) {
        const cached = readValidCoreSnapshot();
        if (cached) {
          for (let i = 0; i < CORE_DOMAINS.length; i++) {
            const d = CORE_DOMAINS[i];
            if (domainSeq.get(d) === seqs[i]) {
              applyDomainData(d, cached[d]);
            }
          }
          usedFallbackCache = true;
          return window.LAB_DATA;
        }
        throw err;
      }
    })();

    if (!forceReload) {
      coreBootPromise = run.catch((err) => {
        coreBootPromise = null;
        throw err;
      });
      return coreBootPromise;
    }
    return run;
  }

  async function loadDomains(domains, opts) {
    const list = Array.from(new Set((domains || []).filter((d) => Boolean(DOMAIN_FILES[d]))));
    if (!list.length) return window.LAB_DATA;
    const isExactCore =
      list.length === CORE_DOMAINS.length && CORE_DOMAINS.every((d) => list.includes(d));
    if (isExactCore) return loadCore(opts);

    const o = opts || {};
    try {
      await Promise.all(list.map((d) => loadDomain(d, o)));
      if (CORE_DOMAINS.every((d) => loadedDomains.has(d))) {
        saveCoreSnapshotFromLabData();
      }
      return window.LAB_DATA;
    } catch (err) {
      const cached = readValidCoreSnapshot();
      if (cached && list.every((d) => d in cached)) {
        for (const d of list) {
          if (!loadedDomains.has(d)) {
            applyDomainData(d, cached[d]);
          }
        }
        usedFallbackCache = true;
        return window.LAB_DATA;
      }
      throw err;
    }
  }

  async function loadAll(opts) {
    await loadCore(opts);
    await Promise.all(LAZY_DOMAINS.map((d) => loadDomain(d, opts)));
    return window.LAB_DATA;
  }

  const bootDomains = Array.isArray(window.DILAB_CONTENT_BOOT_DOMAINS)
    ? window.DILAB_CONTENT_BOOT_DOMAINS.filter((d) => Boolean(DOMAIN_FILES[d]))
    : CORE_DOMAINS.slice();

  const ready =
    window.DILAB_CONTENT_DEFER_BOOT === true
      ? Promise.resolve(window.LAB_DATA)
      : loadDomains(bootDomains);

  window.DILabContent = Object.freeze({
    CORE_DOMAINS,
    LAZY_DOMAINS,
    ALL_DOMAINS,
    DOMAIN_FILES,
    DOMAIN_KEYS,
    isLoaded: (domain) => loadedDomains.has(domain),
    getLoadedDomains: () => Array.from(loadedDomains),
    usedFallbackCache: () => usedFallbackCache,
    loadDomain,
    loadDomains,
    loadCore,
    loadAll,
    applyDomainData,
    saveCoreSnapshotFromLabData,
    markPublishedReloadWindow,
    ready
  });
})();
