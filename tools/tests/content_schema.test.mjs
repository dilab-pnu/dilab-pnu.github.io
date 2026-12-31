import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

const EXPECTED_FILES = {
  site: ["home", "location", "siteCopy", "quotes"],
  people: ["pi", "memberGroups", "alumni"],
  publications: ["publications", "covers"],
  news: ["news"],
  research: ["researchAreas"],
  photos: ["photos"],
  software: ["software"],
  games: ["games"]
};

function readContentJson(domain) {
  const abs = path.join(ROOT, "content", `${domain}.json`);
  assert.equal(fs.existsSync(abs), true, `Missing content/${domain}.json`);
  return JSON.parse(fs.readFileSync(abs, "utf8"));
}

test("Content JSON schema: all 8 content/*.json files parse cleanly, contain required keys, and exclude oauthRelayUrl/adminConfig", () => {
  assert.equal(fs.existsSync(path.join(ROOT, "js", "data.js")), false, "Legacy js/data.js must be removed after JSON split");

  for (const [domain, keys] of Object.entries(EXPECTED_FILES)) {
    const raw = fs.readFileSync(path.join(ROOT, "content", `${domain}.json`), "utf8");
    assert.doesNotMatch(raw, /oauthRelayUrl|adminConfig|dilab-oauth\.pages\.dev|core-deck/i, `content/${domain}.json must not contain runtime origins or adminConfig`);
    const data = JSON.parse(raw);
    for (const key of keys) {
      assert.ok(key in data, `content/${domain}.json missing required key '${key}'`);
    }
  }

  // People schema & unique IDs + clean roster metadata
  const people = readContentJson("people");
  assert.ok(people.pi && people.pi.id && people.pi.nameKo && people.pi.nameEn);
  assert.ok(Array.isArray(people.memberGroups) && people.memberGroups.length >= 1);
  const memberIds = new Set([people.pi.id]);
  let activeCount = people.pi.active !== false ? 1 : 0;
  for (const grp of people.memberGroups) {
    for (const m of grp.members || []) {
      assert.ok(m.id && typeof m.id === "string", `Member ${m.nameKo || m.name} missing id`);
      assert.equal(memberIds.has(m.id), false, `Duplicate member id: ${m.id}`);
      memberIds.add(m.id);
      assert.ok(Array.isArray(m.boothIds), `Member ${m.id} must have boothIds array`);
      assert.equal(typeof m.active, "boolean", `Member ${m.id} must have boolean active flag`);
      assert.equal("ghLogin" in m, false, "content/people.json must NEVER store ghLogin privilege fields");
      if (m.active) activeCount += 1;
    }
  }
  assert.ok(activeCount >= 1, `Expected at least 1 active roster member, got ${activeCount}`);

  // Publications, News, Research, Photos unique IDs
  const pubs = readContentJson("publications");
  assert.ok(Array.isArray(pubs.publications) && pubs.publications.length >= 1);
  const news = readContentJson("news");
  const newsIds = new Set();
  for (const n of news.news) {
    assert.ok(n.id, "News item missing id");
    assert.equal(newsIds.has(n.id), false, `Duplicate news id: ${n.id}`);
    newsIds.add(n.id);
  }
  const research = readContentJson("research");
  assert.ok(Array.isArray(research.researchAreas) && research.researchAreas.length >= 1);
  const photos = readContentJson("photos");
  assert.ok(Array.isArray(photos.photos) && photos.photos.length >= 1);

  // Software schema (absorbs ATMOS & KANG-D3 tabs + features)
  const sw = readContentJson("software");
  assert.ok(sw.software.atmos && sw.software.atmos.tabs && Array.isArray(sw.software.atmos.features));
  assert.ok(sw.software.kangd3 && sw.software.kangd3.tabs && Array.isArray(sw.software.kangd3.features));

  // Games plugin registry schema (keeps your-home-is-here/ entryPath intact)
  const games = readContentJson("games");
  assert.ok(Array.isArray(games.games) && games.games.length >= 3);
  const gameIds = new Set();
  for (const g of games.games) {
    assert.ok(g.id && typeof g.enabled === "boolean" && Number.isFinite(Number(g.order)));
    assert.equal(gameIds.has(g.id), false, `Duplicate game id: ${g.id}`);
    gameIds.add(g.id);
  }
  const yhih = games.games.find((g) => g.id === "your_home_is_here");
  assert.ok(yhih && yhih.entryPath === "your-home-is-here/index.html", "YHIH entryPath must preserve your-home-is-here/");
});

function loadContentLoaderHarness(opts = {}) {
  const loaderSrc = fs.readFileSync(path.join(ROOT, "js", "content-loader.js"), "utf8");
  const ls = new Map(Object.entries(opts.localStorage || {}));
  const ss = new Map(Object.entries(opts.sessionStorage || {}));
  const fetches = [];

  const sandbox = {
    console,
    Date,
    fetch: async (url, fetchOpts) => {
      fetches.push({ url, opts: fetchOpts });
      if (opts.onFetch) return opts.onFetch(url, fetchOpts);
      const m = String(url).match(/\/([a-z]+)\.json$/);
      assert.ok(m, `Unexpected URL in content-loader test: ${url}`);
      const payload = readContentJson(m[1]);
      return { ok: true, status: 200, json: async () => payload };
    },
    window: null
  };
  sandbox.window = {
    DILAB_CONFIG: { contentBaseUrl: "./content/" },
    localStorage: {
      getItem: (k) => (ls.has(k) ? ls.get(k) : null),
      setItem: (k, v) => ls.set(k, String(v)),
      removeItem: (k) => ls.delete(k)
    },
    sessionStorage: {
      getItem: (k) => (ss.has(k) ? ss.get(k) : null),
      setItem: (k, v) => ss.set(k, String(v)),
      removeItem: (k) => ss.delete(k)
    },
    ...(opts.windowExtra || {})
  };
  sandbox.localStorage = sandbox.window.localStorage;
  sandbox.sessionStorage = sandbox.window.sessionStorage;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(loaderSrc, sandbox, { filename: "js/content-loader.js" });
  return { window: sandbox.window, fetches, ls, ss };
}

test("js/content-loader.js: preserves LAB_DATA identity in-place, loads Core only at boot, Lazy on demand, and honors reload window", async () => {
  const h = loadContentLoaderHarness();
  const refBeforeBoot = h.window.LAB_DATA;
  await h.window.DILabContent.ready;

  assert.equal(h.window.LAB_DATA, refBeforeBoot, "window.LAB_DATA object reference must be mutated in-place");
  assert.equal(h.fetches.length, 5, "Initial boot must fetch ONLY the 5 Core JSON domains");
  assert.ok(h.fetches.every((f) => f.opts.cache === "default"), "Normal boot must use default browser HTTP cache");
  assert.equal(h.window.DILabContent.isLoaded("photos"), false, "Lazy domain 'photos' must not load at boot");
  assert.equal(h.window.DILabContent.isLoaded("games"), false, "Lazy domain 'games' must not load at boot");
  assert.ok(h.window.LAB_DATA.publications.length >= 50);
  assert.ok(h.ls.has("dilab_content_core_v1"), "Valid Core snapshot must be persisted to localStorage");

  // On-demand Lazy load
  await h.window.DILabContent.loadDomain("games");
  assert.equal(h.window.DILabContent.isLoaded("games"), true);
  assert.ok(h.window.LAB_DATA.games.length >= 3);
  assert.equal(h.fetches.length, 6);

  // Second call to already-loaded domain is a cache hit (0 extra fetches)
  await h.window.DILabContent.loadDomain("games");
  assert.equal(h.fetches.length, 6);

  // Post-publish reload window forces cache: "reload"
  h.window.DILabContent.markPublishedReloadWindow(60000);
  await h.window.DILabContent.loadDomain("software");
  assert.equal(h.fetches[6].opts.cache, "reload", "Post-publish reload window must pass cache:'reload'");
});

test("js/content-loader.js: all-or-nothing Core fallback restores last-good localStorage snapshot on partial fetch failure", async () => {
  // First boot populates localStorage cache
  const first = loadContentLoaderHarness();
  await first.window.DILabContent.ready;
  const savedCache = first.ls.get("dilab_content_core_v1");
  assert.ok(savedCache);

  // Second boot fails on news.json (HTTP 503) while site.json returns mutated data -> must restore complete cached snapshot
  const second = loadContentLoaderHarness({
    localStorage: { dilab_content_core_v1: savedCache },
    onFetch: async (url) => {
      if (url.endsWith("/news.json")) {
        return { ok: false, status: 503, json: async () => ({}) };
      }
      if (url.endsWith("/site.json")) {
        const site = readContentJson("site");
        site.home.title = "HALF-MUTATED-SHOULD-NOT-APPLY";
        return { ok: true, status: 200, json: async () => site };
      }
      const m = url.match(/\/([a-z]+)\.json$/);
      return { ok: true, status: 200, json: async () => readContentJson(m[1]) };
    }
  });
  await second.window.DILabContent.ready;
  assert.equal(second.window.DILabContent.usedFallbackCache(), true);
  assert.notEqual(
    second.window.LAB_DATA.home.title,
    "HALF-MUTATED-SHOULD-NOT-APPLY",
    "All-or-nothing fallback must not leave half-fetched domains mixed into LAB_DATA"
  );
  assert.ok(second.window.LAB_DATA.news.length > 0 && second.window.LAB_DATA.publications.length >= 50);
});

test("js/content-loader.js: YHIH subset boot loads ONLY people + publications from ../content/", async () => {
  const h = loadContentLoaderHarness({
    windowExtra: {
      DILAB_CONTENT_BASE: "../content/",
      DILAB_CONTENT_BOOT_DOMAINS: ["people", "publications"]
    }
  });
  await h.window.DILabContent.ready;
  assert.deepEqual(
    h.fetches.map((f) => f.url).sort(),
    ["../content/people.json", "../content/publications.json"]
  );
  assert.ok(h.window.LAB_DATA.publications.length >= 50);
  assert.ok(h.window.LAB_DATA.pi && h.window.LAB_DATA.pi.nameKo === "강준희");
  assert.equal(h.window.DILabContent.isLoaded("news"), false);
  assert.equal(h.window.DILabContent.isLoaded("photos"), false);
});

test("js/content-loader.js: consumes <head> prefetch once, skips it under reload window or custom baseUrl, and prevents stale overwrite", async () => {
  let consumedPrefetch = 0;
  const h = loadContentLoaderHarness({
    windowExtra: {
      __dilabPrefetchPromises: {
        site: Promise.resolve().then(() => { consumedPrefetch += 1; return readContentJson("site"); }),
        people: Promise.resolve(readContentJson("people")),
        publications: Promise.resolve(readContentJson("publications")),
        news: Promise.resolve(readContentJson("news")),
        research: Promise.resolve(readContentJson("research"))
      }
    }
  });
  await h.window.DILabContent.ready;
  assert.equal(consumedPrefetch, 1, "Must consume default ./content/ <head> prefetch promise once");
  assert.equal(h.fetches.length, 0, "Zero duplicate fetches when all 5 Core domains were prefetched");

  // Reload window skips prefetch and issues cache:reload fetch
  const reloadReject = Promise.reject(new Error("Should never consume prefetch during reload window"));
  reloadReject.catch(() => {});
  const hReload = loadContentLoaderHarness({
    localStorage: { dilab_content_reload_until: String(Date.now() + 60000) },
    windowExtra: {
      __dilabPrefetchPromises: {
        site: reloadReject
      }
    }
  });
  await hReload.window.DILabContent.ready;
  assert.equal(hReload.fetches.length, 5);
  assert.ok(hReload.fetches.every((f) => f.opts.cache === "reload"));

  // Custom baseUrl ignores default ./content/ prefetch
  const customReject = Promise.reject(new Error("Must not consume ./content/ prefetch for ../content/ baseUrl"));
  customReject.catch(() => {});
  const hCustom = loadContentLoaderHarness({
    windowExtra: {
      DILAB_CONTENT_BASE: "../content/",
      DILAB_CONTENT_BOOT_DOMAINS: ["people"],
      __dilabPrefetchPromises: {
        people: customReject
      }
    }
  });
  await hCustom.window.DILabContent.ready;
  assert.deepEqual(hCustom.fetches.map((f) => f.url), ["../content/people.json"]);

  // Overlapping non-reload and reload loadDomain: slow non-reload must not overwrite faster reload
  let releaseSlow;
  let fetchNum = 0;
  const hRace = loadContentLoaderHarness({
    windowExtra: { DILAB_CONTENT_DEFER_BOOT: true },
    onFetch: async () => {
      fetchNum += 1;
      if (fetchNum === 1) {
        await new Promise((r) => { releaseSlow = r; });
        return { ok: true, status: 200, json: async () => ({ games: [{ id: "stale" }] }) };
      }
      return { ok: true, status: 200, json: async () => ({ games: [{ id: "fresh" }] }) };
    }
  });
  const pSlow = hRace.window.DILabContent.loadDomain("games");
  const pFresh = hRace.window.DILabContent.loadDomain("games", { reload: true });
  await pFresh;
  assert.equal(hRace.window.LAB_DATA.games[0].id, "fresh");
  releaseSlow();
  await pSlow;
  assert.equal(hRace.window.LAB_DATA.games[0].id, "fresh", "Stale slower loadDomain must not overwrite newer reload");

  // External applyDomainData (e.g. #admin GitHub sync) must advance domainSeq so slower in-flight loadDomain cannot overwrite it
  let releaseSlowPhoto;
  const hApplyRace = loadContentLoaderHarness({
    windowExtra: { DILAB_CONTENT_DEFER_BOOT: true },
    onFetch: async () => {
      await new Promise((r) => { releaseSlowPhoto = r; });
      return { ok: true, status: 200, json: async () => ({ photos: [{ id: "stale-photo" }] }) };
    }
  });
  const pSlowPhoto = hApplyRace.window.DILabContent.loadDomain("photos");
  hApplyRace.window.DILabContent.applyDomainData("photos", { photos: [{ id: "synced-admin-photo" }] });
  releaseSlowPhoto();
  await pSlowPhoto;
  assert.equal(
    hApplyRace.window.LAB_DATA.photos[0].id,
    "synced-admin-photo",
    "Slow in-flight loadDomain must NOT overwrite fresher applyDomainData payload"
  );
});

test("Playground games registry & Software tabs: escapes attributes, handles order:0, sanitizes entryPath, and decouples stamp from content/*.json", async () => {
  const appSrc = fs.readFileSync(path.join(ROOT, "js", "app.js"), "utf8");
  const stampSrc = fs.readFileSync(path.join(ROOT, "tools", "stamp.mjs"), "utf8");

  // 1) stamp.mjs excludes content/*.json from HASH_INPUT_FILES
  assert.doesNotMatch(stampSrc, /"content\//, "tools/stamp.mjs must exclude content/*.json from HASH_INPUT_FILES");

  // 2) Attribute escaping in Playground cards & Software tab buttons
  assert.match(appSrc, /data-launch-game="\$\{escapeHtml\(g\.id\)\}"/);
  assert.match(appSrc, /<img src="\$\{escapeHtml\(g\.thumb\)\}"/);
  assert.match(appSrc, /data-sw-tab="\$\{escapeHtml\(key\)\}"/);
  assert.match(appSrc, /data-kd-tab="\$\{escapeHtml\(key\)\}"/);
  assert.match(appSrc, /Object\.prototype\.hasOwnProperty\.call\(tabData,\s*state\.swTab\)/);
  assert.match(appSrc, /Object\.prototype\.hasOwnProperty\.call\(kdTabData,\s*state\.kdTab\)/);

  // 3) Behavioral test of safeLocalEntryPath & parseGameOrder & getPlaygroundGames
  function extractFn(src, re) {
    const m = src.match(re);
    assert.ok(m, `Missing function ${re}`);
    let depth = 0, inBrace = false, end = -1;
    for (let i = m.index; i < src.length; i++) {
      if (src[i] === "{") { depth++; inBrace = true; }
      else if (src[i] === "}") { depth--; if (inBrace && depth === 0) { end = i + 1; break; } }
    }
    return src.slice(m.index, end);
  }
  const helpers = vm.runInNewContext(
    `${extractFn(appSrc, /function formatGameThumb\(/)}\n${extractFn(appSrc, /function safeLocalEntryPath\(/)}\n${extractFn(appSrc, /function parseGameOrder\(/)}\n${extractFn(appSrc, /function getPlaygroundGames\(/)}\n({ safeLocalEntryPath, parseGameOrder, getPlaygroundGames });`,
    {
      ASSET_VER: "testver",
      D: {
        games: [
          { id: "second", enabled: true, order: 1, thumb: "assets/b.webp" },
          { id: "pinned_zero", enabled: true, order: 0, thumb: "assets/a.webp" },
          { id: "disabled_one", enabled: false, order: -1, thumb: "assets/c.webp" }
        ]
      }
    }
  );
  assert.deepEqual(
    helpers.getPlaygroundGames().map((g) => g.id),
    ["pinned_zero", "second"],
    "order:0 must sort ahead of order:1 and enabled:false must be filtered out"
  );
  assert.equal(helpers.safeLocalEntryPath("your-home-is-here/index.html", "fallback.html"), "your-home-is-here/index.html");
  assert.equal(helpers.safeLocalEntryPath("your-home-is-here/index.html?mode=lab", "fallback.html"), "your-home-is-here/index.html?mode=lab");
  for (const bad of ["https://evil.example/x", "//evil.example/x", "\\\\evil.example\\x", "..\\evil.html", "../evil.html", "javascript:alert(1)"]) {
    assert.equal(helpers.safeLocalEntryPath(bad, "fallback.html"), "fallback.html", `Must reject unsafe entryPath: ${bad}`);
  }
  assert.match(appSrc, /yhihPath\.includes\("\?"\) \? "&" : "\?"/);
});

