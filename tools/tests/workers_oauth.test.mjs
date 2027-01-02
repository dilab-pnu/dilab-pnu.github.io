// Domain test suite: dilab-oauth Cloudflare Worker (OAuth, D1 sessions, visits, likes, board, race, Web Push).
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import vm from "node:vm";
import { pathToFileURL } from "node:url";
import { loadYhihWorkerModule } from "./helpers/cf_workers_runtime.mjs";
import {
  ROOT,
  readRepoFile,
  readWorkerSources,
  readAdminSources,
  readSiteSources,
  readMetalabSources,
  readRaceSources,
  readYhihClientSources,
  loadFunctionFromSource
} from "./helpers/repo_sources.mjs";

test("dilab-oauth-worker: /auth least-privilege scopes + CSRF nonce cookie & /callback CSRF rejection", async () => {
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/dilab-oauth/src/index.js")).href);
  const worker = workerMod.default;
  const mockEnv = { GITHUB_CLIENT_ID: "cid_test", GITHUB_CLIENT_SECRET: "csec_test" };

  // 1. Calendar login must only request read:org and set HttpOnly nonce cookie
  const calRes = await worker.fetch(
    new Request("https://dilab-oauth.pages.dev/auth?origin=https://dilab-pnu.github.io&next=calendar"),
    mockEnv
  );
  assert.equal(calRes.status, 302);
  const calLoc = new URL(calRes.headers.get("Location"));
  assert.equal(calLoc.searchParams.get("scope"), "read:org");
  const setCookie = calRes.headers.get("Set-Cookie") || "";
  assert.match(setCookie, /dilab_oauth_nonce=[a-f0-9]{32}/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /Secure/i);
  const cookieNonce = setCookie.match(/dilab_oauth_nonce=([a-f0-9]+)/)[1];
  assert.ok((calLoc.searchParams.get("state") || "").endsWith(`|${cookieNonce}`));

  // 2. Admin login escalates to repo admin:org
  const admRes = await worker.fetch(
    new Request("https://dilab-oauth.pages.dev/auth?origin=https://dilab-pnu.github.io&next=admin"),
    mockEnv
  );
  assert.equal(admRes.status, 302);
  const admLoc = new URL(admRes.headers.get("Location"));
  assert.equal(admLoc.searchParams.get("scope"), "repo admin:org");

  // 3. Callback with missing or mismatched CSRF cookie must be rejected with 403
  const badCb = await worker.fetch(
    new Request(
      "https://dilab-oauth.pages.dev/callback?code=fakecode&state=https://dilab-pnu.github.io|calendar|0|deadbeef"
    ),
    mockEnv
  );
  assert.equal(badCb.status, 403);
});

test("dilab-oauth-worker: POST /race rejects unauthenticated requests with 401", async () => {
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/dilab-oauth/src/index.js")).href);
  const worker = workerMod.default;
  const mockEnv = { CALENDAR_DB: {} };

  const res = await worker.fetch(
    new Request("https://dilab-oauth.pages.dev/race", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "spam",
        durationSec: 10,
        rankings: [
          { rank: 1, nameKo: "A" },
          { rank: 2, nameKo: "B" }
        ]
      })
    }),
    mockEnv
  );
  assert.equal(res.status, 401);
});

test("dilab-oauth-worker: sanitizeBoardBody preserves 25 KB JPEG attachment and trims text at 4000 chars", async () => {
  const { sanitizeBoardBody } = await import(pathToFileURL(path.join(ROOT, "workers/dilab-oauth/src/index.js")).href);

  const bigImg = "data:image/jpeg;base64," + "A".repeat(25000);
  const longText = "가".repeat(4500);
  const res = sanitizeBoardBody(`${longText}\n[IMG:${bigImg}]`);
  assert.ok(res.includes(`[IMG:${bigImg}]`), "Valid 25 KB JPEG attachment must not be truncated");
  const textPart = res.replace(`\n[IMG:${bigImg}]`, "");
  assert.equal(textPart.length, 4000);

  // Oversized image (>65000 chars) should be stripped cleanly
  const hugeImg = "data:image/jpeg;base64," + "B".repeat(70000);
  const resHuge = sanitizeBoardBody(`hello\n[IMG:${hugeImg}]`);
  assert.equal(resHuge, "hello");
});

test("dilab-oauth-worker: /visits origin/bot/auth gates & Admin non-maintainer visitors isolation", async () => {
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/dilab-oauth/src/index.js")).href);
  const fakeDb = {
    prepare() {
      return {
        bind() { return this; },
        async run() { return { success: true }; },
        async all() { return { results: [] }; },
        async first() { return { cnt: 0 }; }
      };
    }
  };
  const env = { CALENDAR_DB: fakeDb };

  // Missing Origin on POST /visits must be rejected with 403
  const noOriginRes = await workerMod.default.fetch(
    new Request("https://dilab-oauth.pages.dev/visits", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
      body: JSON.stringify({ route: "#home", ref: "snu_kim" })
    }),
    env
  );
  assert.equal(noOriginRes.status, 403);

  // Disallowed Origin on POST /visits must be rejected with 403
  const badOriginRes = await workerMod.default.fetch(
    new Request("https://dilab-oauth.pages.dev/visits", {
      method: "POST",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
      body: JSON.stringify({ route: "#home" })
    }),
    env
  );
  assert.equal(badOriginRes.status, 403);

  // Bot User-Agent with valid Origin should be skipped safely
  const botRes = await workerMod.default.fetch(
    new Request("https://dilab-oauth.pages.dev/visits", {
      method: "POST",
      headers: { Origin: "https://dilab-pnu.github.io", "Content-Type": "application/json", "User-Agent": "Googlebot/2.1" },
      body: JSON.stringify({ route: "#home" })
    }),
    env
  );
  assert.equal(botRes.status, 200);
  const botJson = await botRes.json();
  assert.equal(botJson.skipped, true);

  // Unauthenticated GET /visits must be rejected with 401
  const unauthGet = await workerMod.default.fetch(
    new Request("https://dilab-oauth.pages.dev/visits", { method: "GET" }),
    env
  );
  assert.equal(unauthGet.status, 401);

  // Admin ESM tab contract must isolate maintainerOnly tabs ("access", "visitors") from non-maintainers
  const adminMod = await import(pathToFileURL(path.join(ROOT, "src/admin/index.js")).href);
  const accessDef = adminMod.ADMIN_TABS.find((t) => t.id === "access");
  const visitorsDef = adminMod.ADMIN_TABS.find((t) => t.id === "visitors");
  assert.equal(accessDef?.maintainerOnly, true, "access tab must declare maintainerOnly: true");
  assert.equal(visitorsDef?.maintainerOnly, true, "visitors tab must declare maintainerOnly: true");
  const prevWindow = globalThis.window;
  globalThis.window = {
    DILAB_CONFIG: {},
    LAB_DATA: { publications: [], covers: [], news: [], memberGroups: [], alumni: [], photos: [], researchAreas: [], quotes: [], pi: {}, home: {}, location: {}, siteCopy: { pages: {} }, software: {}, games: [] },
    location: { hash: "#admin", hostname: "dilab-pnu.github.io", origin: "https://dilab-pnu.github.io" }
  };
  try {
    adminMod.resetAdminAuthState();
    adminMod.adminState.stage = "editor";
    adminMod.adminState.role = "editor";
    adminMod.adminState.tab = "visitors";
    const nonMaintHtml = adminMod.renderDILabAdmin();
    assert.equal(adminMod.adminState.tab, "publications", "Non-maintainer on visitors tab must be redirected to publications");
    assert.doesNotMatch(nonMaintHtml, /data-adm-tab="access"/, "Non-maintainer must not see access tab button");
    assert.doesNotMatch(nonMaintHtml, /data-adm-tab="visitors"/, "Non-maintainer must not see visitors tab button");
    adminMod.adminState.tab = "access";
    adminMod.renderDILabAdmin();
    assert.equal(adminMod.adminState.tab, "publications", "Non-maintainer on access tab must be redirected to publications");

    // Maintainer binding on visitors tab must succeed cleanly, wire refTagInp + visitsRefreshBtn, and never duplicate tab listeners
    const prevDoc = globalThis.document;
    const prevFetch = globalThis.fetch;
    const elements = new Map();
    const makeStubEl = (id, value = "") => {
      const listeners = {};
      const el = {
        id,
        value,
        textContent: "",
        addEventListener(ev, fn) {
          if (!listeners[ev]) listeners[ev] = [];
          listeners[ev].push(fn);
        },
        trigger(ev) {
          for (const fn of listeners[ev] || []) fn({ preventDefault() {} });
        },
        listenerCount(ev) {
          return (listeners[ev] || []).length;
        }
      };
      elements.set(id, el);
      return el;
    };
    const refTagInp = makeStubEl("adm-ref-tag-input", "");
    const refRouteSel = makeStubEl("adm-ref-route-select", "#playground");
    const refPreviewEl = makeStubEl("adm-ref-preview", "");
    const visitsRefreshBtn = makeStubEl("adm-visits-refresh-btn");
    const fakeTabBtn = makeStubEl("adm-tab-visitors-stub");
    fakeTabBtn.getAttribute = (k) => (k === "data-adm-tab" ? "visitors" : null);

    let visitsFetchCount = 0;
    globalThis.window.DILAB_CONFIG = {
      oauthApiOrigin: "https://dilab-oauth.example.workers.dev",
      siteOrigin: "https://dilab-pnu.github.io"
    };
    globalThis.document = {
      getElementById: (id) => elements.get(id) || null,
      querySelector: () => null,
      querySelectorAll: (sel) => (sel === "[data-adm-tab]" ? [fakeTabBtn] : [])
    };
    globalThis.fetch = async (url) => {
      if (String(url).includes("/visits")) visitsFetchCount += 1;
      return { ok: true, status: 200, json: async () => ({ total: 0, byOrg: [], byDay: [], byRef: [] }) };
    };
    try {
      adminMod.adminState.stage = "editor";
      adminMod.adminState.role = "maintainer";
      adminMod.adminState.token = "gho_maint";
      adminMod.adminState.tab = "visitors";
      adminMod.adminState.visitsLoaded = true;
      adminMod.adminState.visitsLoading = false;
      adminMod.bindDILabAdminEvents(() => {});
      assert.equal(fakeTabBtn.listenerCount("click"), 1, "Tab buttons must bind exactly 1 click listener (no duplicate in visitors.js)");
      refTagInp.value = "snu_kim";
      refTagInp.trigger("input");
      assert.equal(adminMod.adminState.refDraftTag, "snu_kim", "refTagInp input must update adminState.refDraftTag");
      assert.match(refPreviewEl.textContent, /ref=snu_kim/, "refTagInp input must update invite preview");
      visitsRefreshBtn.trigger("click");
      for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r));
      assert.equal(visitsFetchCount, 1, "Clicking #adm-visits-refresh-btn must reset visitsLoaded and fetch /visits");
    } finally {
      if (prevDoc === undefined) delete globalThis.document;
      else globalThis.document = prevDoc;
      if (prevFetch === undefined) delete globalThis.fetch;
      else globalThis.fetch = prevFetch;
    }
  } finally {
    adminMod.resetAdminAuthState();
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test("dilab-oauth-worker: POST /visits deduplicates identical IP+route+ref and enforces burst cap", async () => {
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/dilab-oauth/src/index.js")).href);
  let insertCount = 0;
  const fakeDb = {
    prepare(sql) {
      return {
        bind() { return this; },
        async run() {
          if (/INSERT INTO site_visits/i.test(sql)) insertCount += 1;
          return { success: true };
        },
        async all() { return { results: [] }; },
        async first() { return { cnt: 0 }; }
      };
    }
  };
  const env = { CALENDAR_DB: fakeDb };
  const makeReq = (ip, route, ref) =>
    new Request("https://dilab-oauth.pages.dev/visits", {
      method: "POST",
      headers: {
        Origin: "https://dilab-pnu.github.io",
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
        "CF-Connecting-IP": ip
      },
      body: JSON.stringify({ route, ref })
    });

  // First call inserts 1 row; duplicate from same IP+route+ref is throttled without inserting
  const r1 = await workerMod.default.fetch(makeReq("203.0.113.10", "#home", "prof_a"), env);
  assert.equal(r1.status, 200);
  const j1 = await r1.json();
  assert.equal(j1.ok, true);
  assert.equal(j1.throttled, undefined);
  assert.equal(insertCount, 1);

  const r2 = await workerMod.default.fetch(makeReq("203.0.113.10", "#home", "prof_a"), env);
  assert.equal(r2.status, 200);
  const j2 = await r2.json();
  assert.equal(j2.throttled, true);
  assert.equal(j2.reason, "dedup");
  assert.equal(insertCount, 1);

  // Different route from same IP and same route from different IP are both recorded
  const rDiffRoute = await workerMod.default.fetch(makeReq("203.0.113.10", "#software", "prof_a"), env);
  assert.equal((await rDiffRoute.json()).throttled, undefined);
  const rDiffIp = await workerMod.default.fetch(makeReq("203.0.113.11", "#home", "prof_a"), env);
  assert.equal((await rDiffIp.json()).throttled, undefined);
  assert.equal(insertCount, 3);

  // Burst flood from a single IP across distinct refs caps strictly at VISIT_BURST_MAX (12)
  let burstBlocked = 0;
  for (let i = 0; i < 16; i++) {
    const rb = await workerMod.default.fetch(makeReq("203.0.113.99", "#home", `ref_${i}`), env);
    const jb = await rb.json();
    if (jb.throttled && jb.reason === "burst") burstBlocked += 1;
  }
  assert.equal(burstBlocked, 4, `Expected exactly 4 burst-throttled requests, got ${burstBlocked}`);
  assert.equal(insertCount, 15, "Blocked requests must not write to D1");
});

test("Web Push RFC 8291 round-trip crypto, SSRF guard, digest builder, sw.js, and .ics export", async () => {
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/dilab-oauth/src/index.js")).href);

  // 1) SSRF guard: allow only known Web Push hosts over HTTPS
  assert.equal(workerMod.isAllowedPushEndpoint("https://web.push.apple.com/QAbc123"), true);
  assert.equal(workerMod.isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"), true);
  assert.equal(workerMod.isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc"), true);
  assert.equal(workerMod.isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/abc"), false);
  assert.equal(workerMod.isAllowedPushEndpoint("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(workerMod.isAllowedPushEndpoint("https://evil.example/push"), false);

  // 2) RFC 8291 aes128gcm round-trip encrypt -> decrypt using independent Web Crypto receiver
  const uaKeys = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const uaPubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", uaKeys.publicKey));
  const authSecret = new Uint8Array(16);
  crypto.getRandomValues(authSecret);
  const toB64u = (b) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  const original = { title: "DI Lab 내일 일정 (1건)", body: "• [랩미팅 14:00] 주간 랩미팅 · 발표: 신가흔", url: "https://dilab-pnu.github.io/#calendar" };
  const encrypted = await workerMod.encryptWebPushPayload(original, toB64u(uaPubRaw), toB64u(authSecret));

  // Parse 86-byte RFC 8291 header: salt(16) || rs(4) || idlen(1=65) || asPub(65) || ciphertext
  assert.ok(encrypted.length > 86 + 16);
  const salt = encrypted.slice(0, 16);
  const idlen = encrypted[20];
  assert.equal(idlen, 65);
  const asPubRaw = encrypted.slice(21, 86);
  const ciphertext = encrypted.slice(86);

  const asPubKey = await crypto.subtle.importKey("raw", asPubRaw, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asPubKey }, uaKeys.privateKey, 256));
  const hmac = async (k, d) => {
    const key = await crypto.subtle.importKey("raw", k, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await crypto.subtle.sign("HMAC", key, d));
  };
  const te = new TextEncoder();
  const prkKey = await hmac(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), Buffer.from(uaPubRaw), Buffer.from(asPubRaw), Buffer.from([1])]);
  const ikm = await hmac(prkKey, keyInfo);
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0"), Buffer.from([1])]))).slice(0, 16);
  const nonce = (await hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0"), Buffer.from([1])]))).slice(0, 12);
  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["decrypt"]);
  const decryptedPadded = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, aesKey, ciphertext));
  assert.equal(decryptedPadded[decryptedPadded.length - 1], 2, "Final RFC 8291 delimiter byte must be 0x02");
  const decoded = JSON.parse(new TextDecoder().decode(decryptedPadded.slice(0, -1)));
  assert.deepEqual(decoded, original);

  // 3) Digest builder formatting
  const digest = workerMod.buildCalendarDigestPayload(
    [{ category: "meeting", time: "14:00", title: "주간 랩미팅", presenters: ["신가흔", "손무근"] }],
    "2026-12-14",
    "eve"
  );
  assert.equal(digest.title, "DI Lab 내일 일정 (1건)");
  assert.match(digest.body, /신가흔, 손무근/);
  assert.equal(workerMod.buildCalendarDigestPayload([], "2026-12-14", "morning"), null);

  // 4) Unauthenticated /push/status & /push/subscribe rejected with 401; /push/vapid-key works
  const env = { CALENDAR_DB: { prepare() { return { bind() { return this; }, async run() { return {}; }, async all() { return { results: [] }; } }; } }, VAPID_PUBLIC_KEY: "test_pub_key" };
  const vkRes = await workerMod.default.fetch(new Request("https://dilab-oauth.pages.dev/push/vapid-key"), env);
  assert.equal(vkRes.status, 200);
  assert.equal((await vkRes.json()).publicKey, "test_pub_key");
  const statusRes = await workerMod.default.fetch(new Request("https://dilab-oauth.pages.dev/push/status"), env);
  assert.equal(statusRes.status, 401);

  // 5) Service Worker & Calendar .ics/Push hooks exist
  const swSrc = readRepoFile("sw.js");
  assert.match(swSrc, /addEventListener\("push"/);
  assert.match(swSrc, /addEventListener\("notificationclick"/);
  const calSrc = readRepoFile("js/calendar.js");
  assert.match(calSrc, /BEGIN:VCALENDAR/);
  assert.match(calSrc, /BEGIN:VALARM/);
  assert.match(calSrc, /id="cal-push-card"/);
  assert.match(calSrc, /id="cal-export-ics-btn"/);
});

test("Persistent auto-login: 180d D1 session lifecycle, GitHub 5xx->503 resilience, and multi-layer client", async () => {
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/dilab-oauth/src/index.js")).href);

  // In-memory D1 mock for lab_sessions + calendar_events
  const sessions = new Map();
  let updateTouchCount = 0;
  const fakeDb = {
    prepare(sql) {
      let args = [];
      return {
        bind(...b) {
          args = b;
          return this;
        },
        async run() {
          if (/INSERT INTO lab_sessions/i.test(sql)) {
            const [tokenHash, login, name, avatarUrl, isMaintainer, isOwner] = args;
            const nowIso = new Date().toISOString().replace("T", " ").slice(0, 19);
            const expIso = new Date(Date.now() + 180 * 86400000).toISOString().replace("T", " ").slice(0, 19);
            sessions.set(tokenHash, {
              token_hash: tokenHash,
              user_login: login,
              user_name: name,
              avatar_url: avatarUrl,
              is_maintainer: isMaintainer,
              is_owner: isOwner ? 1 : 0,
              role_checked_at: nowIso,
              created_at: nowIso,
              last_seen_at: nowIso,
              expires_at: expIso
            });
          } else if (/UPDATE lab_sessions SET last_seen_at/i.test(sql)) {
            const tokenHash = args[args.length - 1];
            const row = sessions.get(tokenHash);
            if (row) {
              updateTouchCount += 1;
              row.last_seen_at = new Date().toISOString().replace("T", " ").slice(0, 19);
              row.expires_at = new Date(Date.now() + 180 * 86400000).toISOString().replace("T", " ").slice(0, 19);
            }
          } else if (/DELETE FROM lab_sessions WHERE token_hash = \?/i.test(sql)) {
            sessions.delete(args[0]);
          } else if (/DELETE FROM lab_sessions WHERE lower\(user_login\) = lower\(\?\)/i.test(sql)) {
            const target = String(args[0] || "").toLowerCase();
            for (const [k, v] of sessions.entries()) {
              if (String(v.user_login || "").toLowerCase() === target) sessions.delete(k);
            }
          }
          return { success: true };
        },
        async first() {
          if (/FROM lab_sessions WHERE token_hash = \?/i.test(sql)) {
            const row = sessions.get(args[0]);
            if (!row) return null;
            const nowIso = new Date().toISOString().replace("T", " ").slice(0, 19);
            return row.expires_at > nowIso ? { ...row } : null;
          }
          return null;
        },
        async all() {
          return { results: [] };
        }
      };
    }
  };
  const env = { CALENDAR_DB: fakeDb };

  const origFetch = globalThis.fetch;
  let ghMode = "ok";
  let ghCallCount = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (!u.startsWith("https://api.github.com")) {
      throw new Error(`Unexpected outbound fetch in test: ${u}`);
    }
    ghCallCount += 1;
    if (ghMode === "502") {
      return new Response(JSON.stringify({ message: "Bad Gateway" }), { status: 502 });
    }
    if (ghMode === "429") {
      return new Response(JSON.stringify({ message: "API rate limit exceeded" }), { status: 403 });
    }
    if (ghMode === "401") {
      return new Response(JSON.stringify({ message: "Bad credentials" }), { status: 401 });
    }
    if (ghMode === "outsider") {
      if (u.endsWith("/user")) {
        return new Response(JSON.stringify({ login: "outsider_user", name: "Outsider", avatar_url: "" }), { status: 200 });
      }
      return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    }
    if (u.endsWith("/user")) {
      return new Response(JSON.stringify({ login: "polar2251", name: "Huiyeol Lee", avatar_url: "" }), { status: 200 });
    }
    if (u.includes("/user/memberships/orgs/dilab-pnu")) {
      return new Response(JSON.stringify({ state: "active", role: "admin" }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 404 });
  };

  try {
    // 1) Transient GitHub 502 or rate-limit 403 must return 503 (NOT 401/403) so client never logs out
    ghMode = "502";
    const res502 = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/session/exchange", {
        method: "POST",
        headers: { Authorization: "Bearer gho_test_token_502" }
      }),
      env
    );
    assert.equal(res502.status, 503, "GitHub 502 must map to transient 503");

    ghMode = "429";
    const resRl = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/session/exchange", {
        method: "POST",
        headers: { Authorization: "Bearer gho_test_token_rl" }
      }),
      env
    );
    assert.equal(resRl.status, 503, "GitHub rate-limit 403 must map to transient 503");

    // 2) Real invalid GitHub token returns 401; non-member returns 403 with zero sessions minted
    ghMode = "401";
    const res401 = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/session/exchange", {
        method: "POST",
        headers: { Authorization: "Bearer gho_invalid" }
      }),
      env
    );
    assert.equal(res401.status, 401);

    ghMode = "outsider";
    const res403 = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/session/exchange", {
        method: "POST",
        headers: { Authorization: "Bearer gho_outsider" }
      }),
      env
    );
    assert.equal(res403.status, 403);
    assert.equal(sessions.size, 0, "Non-member must not mint a session");

    // 3) Valid GitHub token exchanges for a 180-day dls_ session stored hashed in D1
    ghMode = "ok";
    const exRes = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/session/exchange", {
        method: "POST",
        headers: { Authorization: "Bearer gho_valid_member_token" }
      }),
      env
    );
    assert.equal(exRes.status, 200);
    const exJson = await exRes.json();
    assert.equal(exJson.ok, true);
    assert.ok(exJson.sessionToken && exJson.sessionToken.startsWith("dls_"));
    assert.equal(exJson.expiresInDays, 180);
    assert.equal(sessions.size, 1);
    assert.equal(sessions.has(exJson.sessionToken), false, "Raw session token must never be stored unhashed");

    // 3b) Exchanging an existing dls_ token returns alreadySession: true without minting duplicate
    const reEx = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/session/exchange", {
        method: "POST",
        headers: { Authorization: `Bearer ${exJson.sessionToken}` }
      }),
      env
    );
    assert.equal(reEx.status, 200);
    assert.equal((await reEx.json()).alreadySession, true);
    assert.equal(sessions.size, 1);

    // 4) dls_ session authenticates even when GitHub API is completely down (0 GitHub calls!)
    ghMode = "502";
    const beforeGhCalls = ghCallCount;
    const calRes = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/push/status", {
        method: "GET",
        headers: { Authorization: `Bearer ${exJson.sessionToken}` }
      }),
      env
    );
    assert.equal(calRes.status, 200);
    assert.equal(ghCallCount, beforeGhCalls, "dls_ session must not call GitHub API");

    // 5) Rolling TTL renewal fires when last_seen_at is >24h old
    for (const row of sessions.values()) {
      row.last_seen_at = new Date(Date.now() - 3 * 86400000).toISOString().replace("T", " ").slice(0, 19);
    }
    const renewRes = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/push/status", {
        method: "GET",
        headers: { Authorization: `Bearer ${exJson.sessionToken}` }
      }),
      env
    );
    assert.equal(renewRes.status, 200);
    assert.equal(updateTouchCount, 1, "Rolling TTL update must fire when last_seen_at > 24h");

    // 5b) Expired session is rejected with 401
    for (const row of sessions.values()) {
      row.expires_at = "2020-01-01 00:00:00";
    }
    const expRes = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/push/status", {
        method: "GET",
        headers: { Authorization: `Bearer ${exJson.sessionToken}` }
      }),
      env
    );
    assert.equal(expRes.status, 401);
    for (const row of sessions.values()) {
      row.expires_at = new Date(Date.now() + 180 * 86400000).toISOString().replace("T", " ").slice(0, 19);
    }

    // 6) Mint a second session and test /session/logout { all: true } revokes all sessions for the user
    ghMode = "ok";
    const ex2 = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/session/exchange", {
        method: "POST",
        headers: { Authorization: "Bearer gho_valid_member_token" }
      }),
      env
    );
    assert.equal(ex2.status, 200);
    assert.equal(sessions.size, 2);

    const logoutAllRes = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/session/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${exJson.sessionToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ all: true })
      }),
      env
    );
    assert.equal(logoutAllRes.status, 200);
    assert.equal((await logoutAllRes.json()).revokedAll, true);
    assert.equal(sessions.size, 0);

    const afterLogout = await workerMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/push/status", {
        method: "GET",
        headers: { Authorization: `Bearer ${exJson.sessionToken}` }
      }),
      env
    );
    assert.equal(afterLogout.status, 401);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 7) Frontend multi-layer persistence & optimistic restore contracts
  const appSrc = readSiteSources();
  const calSrc = readRepoFile("js/calendar.js");
  const boardSrc = readRepoFile("js/board.js");
  const adminSrc = readAdminSources();
  const raceSrc = readRaceSources();

  assert.match(appSrc, /const AUTH_HUB_KEY = "dilab_hub_session"/);
  assert.match(appSrc, /const AUTH_IDB_NAME = "dilab_auth_store_v1"/);
  assert.match(appSrc, /restoreSessionAsync\(/);
  assert.match(appSrc, /exchangeHubSession\(/);
  assert.match(appSrc, /revokeHubSession\(/);
  assert.match(appSrc, /oauth_session/);
  assert.match(calSrc, /preferHub:\s*true/);
  assert.match(calSrc, /verifyLabMemberToken\(tok,\s*\{\s*silent:\s*true\s*\}\)/);
  assert.match(calSrc, /window\.DILabAuth\.revokeHubSession/);
  assert.match(boardSrc, /preferHub:\s*true/);
  assert.match(boardSrc, /verifyLabMemberToken\(tok,\s*\{\s*silent:\s*true\s*\}\)/);
  assert.match(boardSrc, /window\.DILabAuth\.revokeHubSession/);
  assert.match(adminSrc, /if \(e && e\.status === 401\)/);
  assert.match(adminSrc, /clearGhTokenOnly/);
  assert.match(raceSrc, /window\.DILabAuth\.getHubToken/);

  // 8) Runtime behavioral test of DILabAuth via direct Native ESM import (4-layer persistence, IndexedDB recovery, exchange, revoke)
  const authMod = await import(pathToFileURL(path.join(ROOT, "src/site/auth.js")).href);
  const lsMap = new Map();
  const ssMap = new Map();
  const idbMap = new Map();
  const cookieJar = new Map();
  const fetchCalls = [];
  const makeStorage = (m) => ({
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k)
  });
  const fakeIndexedDB = {
    open() {
      const req = {};
      queueMicrotask(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {};
            const store = {
              get(k) {
                const r = {};
                queueMicrotask(() => {
                  r.result = idbMap.get(k);
                  if (r.onsuccess) r.onsuccess();
                  if (tx.oncomplete) tx.oncomplete();
                });
                return r;
              },
              put(v, k) {
                idbMap.set(k, v);
                queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
              },
              delete(k) {
                idbMap.delete(k);
                queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
              }
            };
            return Object.assign(tx, { objectStore: () => store });
          }
        };
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  const fakeDoc = {
    get cookie() {
      return Array.from(cookieJar.entries()).map(([k, v]) => `${k}=${v}`).join("; ");
    },
    set cookie(raw) {
      const parts = String(raw).split(";").map((s) => s.trim());
      const [kv] = parts;
      const eq = kv.indexOf("=");
      const k = kv.slice(0, eq);
      const v = kv.slice(eq + 1);
      if (parts.some((p) => /^Max-Age=0$/i.test(p)) || v === "") cookieJar.delete(k);
      else cookieJar.set(k, v);
    }
  };
  const fakeWin = {
    localStorage: makeStorage(lsMap),
    sessionStorage: makeStorage(ssMap),
    indexedDB: fakeIndexedDB,
    location: { protocol: "https:", origin: "https://dilab-pnu.github.io" },
    DILabUtil: { getOAuthRelayUrl: () => "https://dilab-oauth.pages.dev" },
    addEventListener() {}
  };
  const savedGlobals = new Map();
  const fakeNav = { storage: { persist: async () => true }, userAgent: "Test" };
  const fakeFetch = async (url, init) => {
    fetchCalls.push({ url: String(url), method: init && init.method, auth: init && init.headers && init.headers.Authorization });
    if (String(url).endsWith("/session/exchange")) {
      return { ok: true, json: async () => ({ ok: true, sessionToken: "dls_exchanged_999", member: { login: "polar2251", name: "Huiyeol Lee" } }) };
    }
    return { ok: true, json: async () => ({ ok: true }) };
  };
  const installGlobal = (k, v) => {
    const desc = Object.getOwnPropertyDescriptor(globalThis, k);
    savedGlobals.set(k, desc);
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  };
  installGlobal("window", fakeWin);
  installGlobal("document", fakeDoc);
  installGlobal("navigator", fakeNav);
  installGlobal("fetch", fakeFetch);
  try {
    authMod.mountDILabAuth();
    const auth = fakeWin.DILabAuth;

    // Save token + hub session -> mirrored across all 4 layers
    auth.saveToken("gho_initial_123");
    auth.saveHubSession("dls_session_abc");
    auth.saveCachedMember({ login: "polar2251", name: "Huiyeol Lee" });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(lsMap.get("dilab_hub_session"), "dls_session_abc");
    assert.equal(ssMap.get("dilab_hub_session"), "dls_session_abc");
    assert.equal(cookieJar.get("dilab_hub_session"), "dls_session_abc");
    assert.equal(cookieJar.has("dilab_gh_token"), false, "GitHub OAuth token must never be mirrored into cookies");
    assert.equal(idbMap.get("dilab_hub_session"), "dls_session_abc");
    assert.equal(auth.getHubToken(), "dls_session_abc");

    // Simulate iOS Safari ITP eviction: wipe localStorage + sessionStorage + cookie, keep IndexedDB only
    lsMap.clear();
    ssMap.clear();
    cookieJar.clear();
    assert.equal(auth.getHubToken(), "");
    const restored = await auth.restoreSessionAsync();
    assert.equal(restored.hubSession, "dls_session_abc");
    assert.equal(restored.ghToken, "gho_initial_123");
    assert.equal(restored.member.login, "polar2251");
    assert.equal(lsMap.get("dilab_hub_session"), "dls_session_abc", "restoreSessionAsync must re-hydrate localStorage");
    assert.equal(cookieJar.get("dilab_hub_session"), "dls_session_abc", "restoreSessionAsync must re-hydrate cookie");

    // Explicit logout revokes server session and wipes all 4 layers
    await auth.revokeHubSession();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(lsMap.size, 0);
    assert.equal(ssMap.size, 0);
    assert.equal(cookieJar.size, 0);
    assert.equal(idbMap.size, 0);
    assert.ok(fetchCalls.some((c) => c.url.endsWith("/session/logout") && c.auth === "Bearer dls_session_abc"));

    // Legacy gh token cookie is migrated into localStorage and deleted on load
    lsMap.clear();
    cookieJar.set("dilab_gh_token", "gho_legacy_cookie");
    authMod.migrateLegacyGhTokenCookie();
    assert.equal(lsMap.get("dilab_gh_token"), "gho_legacy_cookie");
    assert.equal(cookieJar.has("dilab_gh_token"), false);

    // Worker: 6-month absolute session cap and HTTPS-only production origins
    const workerSrc = readWorkerSources("workers/dilab-oauth/src");
    assert.match(workerSrc, /const SESSION_MAX_LIFETIME_DAYS = 180;/);
    assert.doesNotMatch(workerSrc, /"http:\/\/dilab\.pusan\.ac\.kr"/);

    // race.js must never send hub sessions (dls_) to the GitHub API
    assert.match(raceSrc, /readCachedMember\(\)/);
    assert.match(raceSrc, /!ghTok\.startsWith\("dls_"\)/);

    // Real 401/403 during background sync logs out instead of looping on "temporary delay"
    assert.match(calSrc, /calState\.token = refreshed \|\| ghTok;/);
    assert.match(boardSrc, /boardState\.token = refreshed \|\| ghTok;/);

    // Legacy gho_ token silently upgrades via /session/exchange; force:true refreshes stale elevated roles
    const exchanged = await auth.exchangeHubSession("gho_legacy_token");
    assert.equal(exchanged, "dls_exchanged_999");
    assert.equal(auth.readHubSession(), "dls_exchanged_999");
    const prevExCalls = fetchCalls.filter((c) => c.url.endsWith("/session/exchange")).length;
    const forced = await auth.exchangeHubSession("gho_legacy_token", { force: true });
    assert.equal(forced, "dls_exchanged_999");
    assert.equal(fetchCalls.filter((c) => c.url.endsWith("/session/exchange")).length, prevExCalls + 1, "force:true must bypass existing dls_ early return");
  } finally {
    for (const [k, desc] of savedGlobals.entries()) {
      if (desc) Object.defineProperty(globalThis, k, desc);
      else delete globalThis[k];
    }
  }
});

test("OAuth, Worker, and client security hardening: /likes delta, /ws-race Origin/guards, &world=, booths 413, ICS noon, SW origin, authGen, YHIH & race", async () => {
  const oauthSrc = readWorkerSources("workers/dilab-oauth/src");
  const yhihSrc = readWorkerSources("workers/yhih-multiplayer/src", ["workers/shared/world-layout.js"]);
  const calSrc = readRepoFile("js/calendar.js");
  const boardSrc = readRepoFile("js/board.js");
  const appSrc = readSiteSources();
  const adminSrc = readAdminSources();
  const swSrc = readRepoFile("sw.js");
  const manifest = JSON.parse(readRepoFile("manifest.webmanifest"));
  const gameSrc = readYhihClientSources();
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const raceSrc = readRaceSources();

  // #1: /ws-race redacts ipHash, excludes replaced sockets, validates Origin, rate-limits & cleans rateBuckets
  const yhihLoaded = await loadYhihWorkerModule();
  const yhihMod = { WorldRoom: yhihLoaded.WorldRoom, defaultExport: yhihLoaded.default };
  const noOriginRace = await yhihMod.defaultExport.fetch(
    new Request("https://yhih-multiplayer.core-deck.workers.dev/ws-race?room=lab1&cid=c1", { headers: { Upgrade: "websocket" } }),
    { WORLD_ROOM: { getByName: () => { throw new Error("must reject before DO"); } } }
  );
  assert.equal(noOriginRace.status, 403);
  const raceSent = [];
  const makeRaceSock = (att) => ({
    _att: { ...att },
    deserializeAttachment() { return this._att; },
    serializeAttachment(v) { this._att = { ...v }; },
    send(msg) { raceSent.push(JSON.parse(msg)); }
  });
  const liveSock = makeRaceSock({ isRace: true, cid: "alice", ipHash: "secret_ip_1", name: "Alice", ready: true, state: "ready" });
  const staleSock = makeRaceSock({ isRace: true, cid: "alice", replaced: true, ipHash: "secret_ip_1" });
  const mockRoom = Object.create(yhihMod.WorldRoom.prototype);
  mockRoom.ctx = { getWebSockets: () => [liveSock, staleSock] };
  mockRoom.rateBuckets = new Map([["alice:race_state", [Date.now()]]]);
  const snap = mockRoom.getRaceLobbySnapshot();
  assert.equal(snap.length, 1, "replaced socket must be excluded from lobby snapshot");
  assert.equal("ipHash" in snap[0], false, "ipHash must never leak in public race snapshot");
  assert.equal("replaced" in snap[0], false, "internal replaced flag must be stripped");
  assert.equal(mockRoom.launchRaceForSockets([liveSock, staleSock], "Alice"), true);
  assert.equal(raceSent.find((m) => m.type === "race_start").grid.length, 1, "replaced socket must not get a duplicate grid slot");
  assert.equal(staleSock._att.state, undefined, "replaced socket must stay out of racing state");
  assert.match(yhihSrc, /if \(sameIpCount >= 6\)/);
  assert.match(yhihSrc, /if \(!att\.ready && peers\.length > 1\) return;/);
  assert.match(yhihSrc, /if \(!Number\.isFinite\(nx\) \|\| !Number\.isFinite\(ny\) \|\| !Number\.isFinite\(nz\)/);
  assert.match(yhihSrc, /if \(!hasReplacement\) \{[\s\S]*?rateBuckets\.delete\(k\)/);

  // #19b: renderAvatarHtml rejects safeUrl() "#" sentinel and javascript: URLs
  const renderAvSrc = loadFunctionFromSource(boardSrc, /function renderAvatarHtml\(/);
  const renderAv = vm.runInNewContext(`(${renderAvSrc})`, {
    String, RegExp, Boolean,
    esc: (s) => String(s || ""),
    window: { DILabUtil: { safeUrl: (u) => /^https?:\/\//i.test(u) ? u : "#" } }
  });
  assert.match(renderAv("Kim", "kim", "javascript:alert(1)", false), /fallback/);
  assert.doesNotMatch(renderAv("Kim", "kim", "javascript:alert(1)", false), /src="#"/);
  assert.match(renderAv("Kim", "kim", "https://avatars.githubusercontent.com/u/1", false), /<img /);

  // #5b: canMutateProp denies non-roommates inside another member's assigned room
  const canMutSrc = loadFunctionFromSource(gameSrc, /function canMutateProp\(/);
  const canMut = vm.runInNewContext(`(${canMutSrc})`, {
    authState: { isHuiyeol: false },
    isMyPersonalWorld: () => false,
    isPersonalWorld: () => false,
    canVisitorBuildHere: () => ({ ok: true }),
    getUnclaimedRoomReason: () => "",
    findRoomInteriorAt: () => ({ id: "101" }),
    roomAssignments: { "101": { owner: "Alice", ownerKey: "alice_key" } },
    isRoomMember: () => false,
    isMyOwnerKey: (k) => k === "bob_key"
  });
  assert.equal(canMut({ x: 0, y: 0, z: 0, ownerKey: "" }, "이동").ok, false);
  assert.equal(canMut({ x: 0, y: 0, z: 0, ownerKey: "bob_key" }, "편집").ok, false);

  // #2: default.fetch forwards &world= on /internal/verify-ws-token for both /ws and /api/action
  assert.equal((yhihSrc.match(/verify-ws-token\?gt=\$\{encodeURIComponent\(gt\)\}&world=\$\{encodeURIComponent\(wid\)\}/g) || []).length, 2);

  // #3: POST /likes rejects missing/NaN/non-(1|-1) delta with 400 and bad Origin with 403
  const oauthMod = await import(`${pathToFileURL(path.join(ROOT, "workers/dilab-oauth/src/index.js")).href}?audit=${Date.now()}`);
  const mockKvStore = new Map([["likes:superliminal", "5"]]);
  const mockEnv = {
    LIKES_KV: {
      get: async (k) => mockKvStore.get(k) ?? null,
      put: async (k, v) => { mockKvStore.set(k, v); }
    }
  };
  const badOriginLike = await oauthMod.default.fetch(
    new Request("https://dilab-oauth.pages.dev/likes", { method: "POST", body: JSON.stringify({ id: "superliminal", delta: 1 }) }),
    mockEnv
  );
  assert.equal(badOriginLike.status, 403);
  for (const badBody of [{ id: "superliminal" }, { id: "superliminal", delta: "abc" }, { id: "superliminal", delta: 0 }, { id: "superliminal", delta: 2 }]) {
    const r = await oauthMod.default.fetch(
      new Request("https://dilab-oauth.pages.dev/likes", {
        method: "POST",
        headers: { Origin: "https://dilab-pnu.github.io", "CF-Connecting-IP": "198.51.100.42" },
        body: JSON.stringify(badBody)
      }),
      mockEnv
    );
    assert.equal(r.status, 400, `Expected 400 for ${JSON.stringify(badBody)}`);
  }
  assert.equal(mockKvStore.get("likes:superliminal"), "5");
  const okLike = await oauthMod.default.fetch(
    new Request("https://dilab-oauth.pages.dev/likes", {
      method: "POST",
      headers: { Origin: "https://dilab-pnu.github.io", "CF-Connecting-IP": "198.51.100.43" },
      body: JSON.stringify({ id: "superliminal", delta: 1 })
    }),
    mockEnv
  );
  assert.equal(okLike.status, 200);
  assert.equal((await okLike.json()).count, 6);
  assert.doesNotMatch(oauthSrc, /likeBurstMap\.clear\(\)/);

  // #5/#6: roommate prop_upsert parity + metalab-booths 1.5MB cap
  assert.match(yhihSrc, /const existingRoom = findRoomInteriorAt\(existing\.x, existing\.y, existing\.z\);/);
  assert.match(yhihSrc, /if \(itemsJson\.length > 1500000\)/);
  assert.match(yhihSrc, /return jsonResponse\(request, 413,/);

  // #7: Board refresh button wraps syncFromRemote(false)
  assert.match(boardSrc, /syncBtn\.addEventListener\("click", \(\) => \{\s*syncFromRemote\(false\);\s*\}\);/);
  assert.doesNotMatch(boardSrc, /syncBtn\.addEventListener\("click", syncFromRemote\);/);

  // #8: ICS noon-hour event stays same-day while late-night 22:00 ~ 12:30 rolls to next day
  const buildIcsSrc = loadFunctionFromSource(calSrc, /function buildCalendarIcs\(/);
  const buildVeventSrc = loadFunctionFromSource(calSrc, /function buildVeventLines\(/);
  const noonIcs = vm.runInNewContext(
    `${buildVeventSrc}\n${buildIcsSrc}\nbuildCalendarIcs([\n  { id: "n1", date: "2026-12-22", time: "12:00 ~ 12:30", title: "점심미팅" },\n  { id: "n2", date: "2026-12-22", time: "22:00 ~ 12:30", title: "심야실험" }\n]);`,
    {
      Date, Math, Number, String, Array, parseInt,
      CALENDAR_CATEGORIES: { general: { label: "일반" } },
      normalizePresenters: (p) => Array.isArray(p) ? p : [],
      nextIsoDate: (iso) => {
        const [y, m, d] = iso.split("-").map(Number);
        return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
      },
      escapeIcsText: (s) => String(s || "")
    }
  );
  assert.match(noonIcs, /DTSTART;TZID=Asia\/Seoul:20261222T120000[\s\S]*DTEND;TZID=Asia\/Seoul:20261222T123000/);
  assert.match(noonIcs, /DTSTART;TZID=Asia\/Seoul:20261222T220000[\s\S]*DTEND;TZID=Asia\/Seoul:20261223T003000/);

  // #9/#11: authGen generation guard + fail-closed OAuth postMessage + Admin relay validation
  assert.match(appSrc, /getAuthGen\(\)/);
  assert.match(appSrc, /authGen \+= 1;/);
  assert.match(appSrc, /if \(!relay\) return;/);
  assert.match(appSrc, /if \(!popup \|\| ev\.source !== popup\) return;/);
  assert.doesNotMatch(adminSrc, /adminConfig\.oauthRelayUrl|adm-relay-url-input|adm-cfg-relay/);
  assert.doesNotMatch(appSrc, /adminConfig\.oauthRelayUrl/);
  assert.doesNotMatch(readRepoFile("js/board.js"), /adminConfig\.oauthRelayUrl/);
  assert.doesNotMatch(readRepoFile("js/calendar.js"), /adminConfig\.oauthRelayUrl/);
  const cfgSandbox = { window: {} };
  vm.runInNewContext(readRepoFile("js/config.js"), cfgSandbox);
  assert.equal(Object.isFrozen(cfgSandbox.window.DILAB_CONFIG), true);
  assert.equal(cfgSandbox.window.DILAB_CONFIG.publishBranch, "develop");
  const pg3dAuthChunk = readMetalabSources().match(/async function resolveCurrentGithubIdentity[\s\S]{0,1600}/);
  assert.ok(pg3dAuthChunk && pg3dAuthChunk[0].includes("Bearer ${tok}") && !pg3dAuthChunk[0].includes("Bearer ${token}"));
  assert.match(gameSrc, /const MP_WS_ORIGIN =/);
  assert.match(gameSrc, /if \(!wsAuthTicket \|\| !MP_WS_ORIGIN\) return;/);
  assert.match(adminSrc, /adminState\.compressing/);
  assert.match(gameSrc, /if \(!activeGhPopup \|\| ev\.source !== activeGhPopup\) return;/);

  // #10: Service Worker resolveSafeUrl enforces same-origin
  const resolveSafeSrc = loadFunctionFromSource(swSrc, /function resolveSafeUrl\(/);
  const resolveSafe = vm.runInNewContext(`(${resolveSafeSrc})`, { URL, self: { location: { origin: "https://dilab-pnu.github.io" } } });
  assert.equal(resolveSafe("https://evil.example/phish"), "https://dilab-pnu.github.io/#calendar");
  assert.equal(resolveSafe("./#board"), "https://dilab-pnu.github.io/#board");
  assert.doesNotMatch(swSrc, /client\.url\.includes\("dilab"\)/);

  // #12/#13/#14/#5 client: YHIH door guard, holdDelete cancel, guest TTL in personal worlds, unified canMutateProp
  assert.match(gameSrc, /function findNearestDoor\(\) \{\s*if \(isPersonalWorld\(\)\) return null;/);
  assert.match(gameSrc, /function clearAllPlacedProps\(\) \{\s*cancelHoldDelete\(\);/);
  assert.match(gameSrc, /holdDelete\.prop\.id === targetProp\.id\) \{\s*cancelHoldDelete\(\);/);
  assert.match(gameSrc, /state\.authState\.isGuest && !isPersonalWorld\(state\)/);
  assert.match(gameSrc, /function canMutateProp\(target, verb\)/);

  // #15: race.js upsertRemoteRacer rejects NaN/partial coords
  assert.match(raceSrc, /const hasX = p\.x != null && p\.x !== "" && Number\.isFinite\(Number\(p\.x\)\);/);
  assert.match(raceSrc, /const useStart = \(!hasX \|\| !hasZ\) \|\| \(px === 0 && pz === 0\);/);

  // #17: root PWA manifest uses "./" so Hub opt-out works
  assert.equal(manifest.start_url, "./");

  // #19: props.js exports isAllowedScreenImageUrl and docs no longer reference js/metalab_objects.js
  const allowImgSrc = loadFunctionFromSource(propsSrc, /function isAllowedScreenImageUrl\(/);
  const allowImg = vm.runInNewContext(`(${allowImgSrc})`, {});
  assert.equal(allowImg("data:image/png;base64,abc"), true);
  assert.equal(allowImg("https://example.com/a.png"), true);
  assert.equal(allowImg("javascript:alert(1)"), false);
  assert.doesNotMatch(readRepoFile("README.md"), /js\/metalab_objects\.js/);
  assert.doesNotMatch(readRepoFile("tools/README.md"), /js\/metalab_objects\.js/);
});

test("D1 schema.sql completeness, legacy lab_sessions migration, isOwner separation & 7d role expiry", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const schemaSql = readRepoFile("workers/dilab-oauth/schema.sql");
  const db = new DatabaseSync(":memory:");
  db.exec(schemaSql);
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => r.name);
  assert.deepEqual(tables, [
    "board_comments",
    "board_notifications",
    "board_posts",
    "calendar_events",
    "lab_sessions",
    "playground_likes",
    "push_dispatch_log",
    "push_subscriptions",
    "race_results",
    "site_visits"
  ]);
  const indexes = db
    .prepare("SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => r.name);
  assert.equal(indexes.length, 9, `Expected 9 D1 indexes, got ${indexes.length}`);

  // Test dilab-oauth worker against a real node:sqlite D1 adapter starting from a LEGACY lab_sessions table
  const legacyDb = new DatabaseSync(":memory:");
  legacyDb.exec(`
    CREATE TABLE lab_sessions (
      token_hash TEXT PRIMARY KEY,
      user_login TEXT NOT NULL,
      user_name TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      is_maintainer INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL
    );
  `);
  const makeD1Adapter = (sqliteDb) => ({
    prepare(sqlText) {
      let bound = [];
      return {
        bind(...args) { bound = args; return this; },
        async run() {
          const stmt = sqliteDb.prepare(sqlText);
          const info = stmt.run(...bound);
          return { success: true, meta: { changes: Number(info.changes || 0) } };
        },
        async first() {
          const row = sqliteDb.prepare(sqlText).get(...bound);
          return row === undefined ? null : row;
        },
        async all() {
          const rows = sqliteDb.prepare(sqlText).all(...bound);
          return { results: rows };
        }
      };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    }
  });
  const d1 = makeD1Adapter(legacyDb);
  const workerMod = await import(`${pathToFileURL(path.join(ROOT, "workers/dilab-oauth/src/index.js")).href}?s3=${Date.now()}`);
  const origFetch = globalThis.fetch;
  let ghProfile = "owner";
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (ghProfile === "owner") {
      if (u.endsWith("/user")) return new Response(JSON.stringify({ login: "calmbird", name: "Prof. Kang", avatar_url: "" }), { status: 200 });
      if (u.includes("/user/memberships/orgs/dilab-pnu")) return new Response(JSON.stringify({ state: "active", role: "admin" }), { status: 200 });
    } else if (ghProfile === "maintainer") {
      if (u.endsWith("/user")) return new Response(JSON.stringify({ login: "editor_lead", name: "Lead", avatar_url: "" }), { status: 200 });
      if (u.includes("/user/memberships/orgs/dilab-pnu")) return new Response(JSON.stringify({ state: "active", role: "member" }), { status: 200 });
      if (u.includes("/repos/dilab-pnu/dilab-pnu.github.io")) return new Response(JSON.stringify({ permissions: { push: true, maintain: false, admin: false } }), { status: 200 });
      if (u.includes("/teams/website-editors/memberships/")) return new Response(JSON.stringify({ state: "active", role: "maintainer" }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 404 });
  };

  try {
    // 1. Org Owner exchanges token -> alters legacy lab_sessions cleanly and gets isOwner=true, isMaintainer=true
    const ownerEx = await workerMod.default.fetch(
      new Request("https://dilab-oauth.example/session/exchange", {
        method: "POST",
        headers: { Authorization: "Bearer gho_owner_s3" }
      }),
      { CALENDAR_DB: d1 }
    );
    assert.equal(ownerEx.status, 200);
    const ownerData = await ownerEx.json();
    assert.equal(ownerData.member.isOwner, true);
    assert.equal(ownerData.member.isMaintainer, true);

    // 2. GET /calendar on fresh DB auto-creates missing core tables via ensureCoreTablesSchema
    const calFresh = await workerMod.default.fetch(
      new Request("https://dilab-oauth.example/calendar", {
        method: "GET",
        headers: { Authorization: `Bearer ${ownerData.sessionToken}` }
      }),
      { CALENDAR_DB: d1 }
    );
    assert.equal(calFresh.status, 200);
    const calBody = await calFresh.json();
    assert.equal(calBody.member.isOwner, true);
    assert.equal(calBody.member.isMaintainer, true);
    assert.equal(calBody.member.roleStale, false, "Fresh session must have roleStale=false");

    // 3. After role_checked_at ages past 7 days, elevated roles downgrade to false and roleStale=true while session stays 200
    legacyDb.prepare("UPDATE lab_sessions SET role_checked_at = datetime('now', '-8 days')").run();
    const calStale = await workerMod.default.fetch(
      new Request("https://dilab-oauth.example/calendar", {
        method: "GET",
        headers: { Authorization: `Bearer ${ownerData.sessionToken}` }
      }),
      { CALENDAR_DB: d1 }
    );
    assert.equal(calStale.status, 200);
    const staleBody = await calStale.json();
    assert.equal(staleBody.member.isOwner, false, "Stale >7d session must downgrade isOwner");
    assert.equal(staleBody.member.isMaintainer, false, "Stale >7d session must downgrade isMaintainer");
    assert.equal(staleBody.member.roleStale, true, "Stale >7d session must signal roleStale=true for client refresh");

    // 4. Team maintainer (non-owner) gets isMaintainer=true, isOwner=false
    ghProfile = "maintainer";
    const maintEx = await workerMod.default.fetch(
      new Request("https://dilab-oauth.example/session/exchange", {
        method: "POST",
        headers: { Authorization: "Bearer gho_maint_s3" }
      }),
      { CALENDAR_DB: d1 }
    );
    assert.equal(maintEx.status, 200);
    const maintData = await maintEx.json();
    assert.equal(maintData.member.isMaintainer, true);
    assert.equal(maintData.member.isOwner, false);
  } finally {
    globalThis.fetch = origFetch;
  }
});
