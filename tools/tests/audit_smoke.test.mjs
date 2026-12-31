import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolveRole, parseAdminLogins, constantTimeEqual } from "../../workers/shared/auth.js";
import {
  METALAB_BOOTH_ID_SET,
  SEED_LAB_ROSTER,
  validateRosterUpdate,
  sanitizeCachedRoster,
  deriveBoothOwnersByBooth,
  canEditBoothWithRoster
} from "../../workers/shared/roster.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function readAllSiteCss() {
  return ["css/tokens.css", "css/site.css", "css/hub.css", "css/admin.css", "css/playground.css"]
    .map((rel) => readRepoFile(rel))
    .join("\n");
}

function loadFunctionFromSource(source, fnSignatureRegex) {
  const m = source.match(fnSignatureRegex);
  assert.ok(m, `Expected to find function matching ${fnSignatureRegex}`);
  const start = m.index;
  let depth = 0;
  let inBrace = false;
  let end = -1;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{") {
      depth++;
      inBrace = true;
    } else if (ch === "}") {
      depth--;
      if (inBrace && depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  assert.ok(end > start, "Failed to locate balanced closing brace");
  return source.slice(start, end);
}

test("All modified JS & Worker files pass Node syntax check", () => {
  const files = [
    "js/config.js",
    "js/content-loader.js",
    "js/app.js",
    "js/calendar.js",
    "js/board.js",
    "js/admin.js",
    "js/race.js",
    "your-home-is-here/js/game.js",
    "your-home-is-here/js/engine/yhih_core.js",
    "your-home-is-here/js/engine/yhih_registry.js",
    "workers/shared/auth.js",
    "workers/shared/roster.js",
    "workers/dilab-oauth/src/index.js",
    "workers/yhih-multiplayer/src/index.js"
  ];
  for (const rel of files) {
    execFileSync(process.execPath, ["--check", path.join(ROOT, rel)], { stdio: "pipe" });
  }
});

test("dilab-oauth-worker: /auth least-privilege scopes + CSRF nonce cookie & /callback CSRF rejection", async () => {
  const workerMod = await import(`file:///${path.join(ROOT, "workers/dilab-oauth/src/index.js").replace(/\\/g, "/")}`);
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
  const workerMod = await import(`file:///${path.join(ROOT, "workers/dilab-oauth/src/index.js").replace(/\\/g, "/")}`);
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

test("dilab-oauth-worker: sanitizeBoardBody preserves 25 KB JPEG attachment and trims text at 4000 chars", () => {
  const src = readRepoFile("workers/dilab-oauth/src/index.js");
  const fnCode = loadFunctionFromSource(src, /function sanitizeBoardBody\(/);
  const ctx = {};
  vm.runInNewContext(`${fnCode}; this.fn = sanitizeBoardBody;`, ctx);

  const bigImg = "data:image/jpeg;base64," + "A".repeat(25000);
  const longText = "가".repeat(4500);
  const res = ctx.fn(`${longText}\n[IMG:${bigImg}]`);
  assert.ok(res.includes(`[IMG:${bigImg}]`), "Valid 25 KB JPEG attachment must not be truncated");
  const textPart = res.replace(`\n[IMG:${bigImg}]`, "");
  assert.equal(textPart.length, 4000);

  // Oversized image (>65000 chars) should be stripped cleanly
  const hugeImg = "data:image/jpeg;base64," + "B".repeat(70000);
  const resHuge = ctx.fn(`hello\n[IMG:${hugeImg}]`);
  assert.equal(resHuge, "hello");
});

test("yhih-multiplayer-worker: canEditBooth blocks display-name and unlinked login-alias spoofing via unified roster", () => {
  // Outsider setting display name to a real member name must NOT gain edit access
  const spoofed = { ok: true, login: "random_outsider_999", name: "신가흔", isAdmin: false };
  assert.equal(canEditBoothWithRoster("kg", spoofed, SEED_LAB_ROSTER, [], ""), false);

  // Unlinked login alias ("gaheun") without verified member_links must NOT gain edit access
  assert.equal(
    canEditBoothWithRoster("kg", { ok: true, login: "gaheun", name: "", isAdmin: false }, SEED_LAB_ROSTER, [], ""),
    false
  );

  // Verified linked member whose roster boothIds includes "kg", and verified admin MUST be allowed
  const linked = { ok: true, login: "member_gh", name: "Anyone", isAdmin: false };
  assert.equal(canEditBoothWithRoster("kg", linked, SEED_LAB_ROSTER, [], "신가흔"), true);
  assert.equal(canEditBoothWithRoster("kg", { ok: true, login: "lab_owner", name: "", isAdmin: true }, SEED_LAB_ROSTER, [], ""), true);
});

test("Frontend regression checks: endDate preservation, delete confirms, board edit/image, fragment OAuth, and deduplicated Three.js", () => {
  const calSrc = readRepoFile("js/calendar.js");
  assert.match(calSrc, /endDate:\s*normalizedEndDate/);
  assert.match(calSrc, /editingEv \? editingEv\.endDate \|\| ""/);
  assert.match(calSrc, /window\.confirm\(/);

  const boardSrc = readRepoFile("js/board.js");
  assert.match(boardSrc, /function extractBoardImage\(/);
  assert.match(boardSrc, /boardState\.pendingImageData\s*=\s*targetPost\s*\?\s*extractBoardImage/);
  assert.match(boardSrc, /function renderBoard\(skipDraftCapture\)/);
  assert.match(boardSrc, /window\.confirm\(/);

  const appSrc = readRepoFile("js/app.js");
  assert.match(appSrc, /window\.DILabAuth\s*=/);
  assert.match(appSrc, /rawHash\.includes\("oauth_token="\)/);

  const yhihHtml = readRepoFile("your-home-is-here/index.html");
  assert.match(yhihHtml, /\.\.\/js\/three\.min\.js/);
  assert.equal(fs.existsSync(path.join(ROOT, "your-home-is-here/js/three.min.js")), false);
});

test("Admin Studio: full member & alumni profile editor and org-wide batch permission controls", () => {
  const adminSrc = readRepoFile("js/admin.js");
  // Must NOT use legacy prompt()-only member profile editing
  assert.doesNotMatch(adminSrc, /prompt\(`\$\{m\.nameKo\} 연구원의 연구 키워드/);
  // Must expose full editable member fields (group, names, roles, photo, Ko/En keywords & education, aliases, email, links, career)
  for (const fieldId of [
    "adm-mem-group",
    "adm-mem-name-ko",
    "adm-mem-name-en",
    "adm-mem-role-ko",
    "adm-mem-role-en",
    "adm-mem-photo-path",
    "adm-mem-kw-ko",
    "adm-mem-kw-en",
    "adm-mem-edu-ko",
    "adm-mem-edu-en",
    "adm-mem-aliases",
    "adm-mem-email",
    "adm-mem-links",
    "adm-mem-car-ko",
    "adm-mem-car-en",
    "adm-mem-save",
    "adm-alum-save",
    "adm-approve-all-org-btn"
  ]) {
    assert.ok(adminSrc.includes(fieldId), `Expected admin.js to contain ${fieldId}`);
  }
  assert.match(adminSrc, /async function approveAllUnapprovedOrgMembers/);
  assert.match(adminSrc, /data-edit-alum/);
  assert.match(adminSrc, /data-move-mem/);

  const appSrc = readRepoFile("js/app.js");
  assert.match(appSrc, /member\.email \|\| \(member\.links && member\.links\.length\)/);
  assert.match(appSrc, /members-edit-shortcut-btn/);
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

  // Admin JS must prevent non-maintainers from falling through to renderMaintainerAccessTab on visitors
  const adminSrc = readRepoFile("js/admin.js");
  assert.match(adminSrc, /if \(!isMaintainer && \(adminState\.tab === "access" \|\| adminState\.tab === "visitors"\)\)/);
  assert.match(adminSrc, /else if \(adminState\.tab === "access" && isMaintainer\) tabHtml = renderMaintainerAccessTab\(D\);/);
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

test("Cache-version sync, accessibility, and Admin/Visitor guardrails", () => {
  const indexHtml = readRepoFile("index.html");
  const appSrc = readRepoFile("js/app.js");
  const adminSrc = readRepoFile("js/admin.js");
  const cssSrc = readAllSiteCss();

  // ASSET_VER in app.js must match index.html preload and static asset query strings
  const appVerMatch = appSrc.match(/const ASSET_VER = "([^"]+)";/);
  assert.ok(appVerMatch, "ASSET_VER not found in js/app.js");
  const ver = appVerMatch[1];
  assert.ok(indexHtml.includes(`assets/home_q3.webp?v=${ver}`), `index.html preload must match ?v=${ver}`);
  assert.ok(indexHtml.includes(`css/tokens.css?v=${ver}`), `tokens.css must match ?v=${ver}`);
  assert.ok(indexHtml.includes(`css/site.css?v=${ver}`), `site.css must match ?v=${ver}`);
  assert.equal(indexHtml.includes("css/hub.css"), false, "hub.css must be lazy-loaded, not eager in index.html");
  assert.equal(indexHtml.includes("css/admin.css"), false, "admin.css must be lazy-loaded, not eager in index.html");
  assert.equal(indexHtml.includes("css/playground.css"), false, "playground.css must be lazy-loaded, not eager in index.html");
  assert.equal(fs.existsSync(path.join(ROOT, "css/styles.css")), false, "Legacy monolithic css/styles.css must be removed");
  for (const rel of ["css/tokens.css", "css/site.css", "css/hub.css", "css/admin.css", "css/playground.css"]) {
    const content = readRepoFile(rel);
    assert.doesNotMatch(content, /@import\b/i, `${rel} must never use @import chains`);
    let d = 0, inC = false;
    for (let i = 0; i < content.length; i++) {
      if (!inC && content[i] === "/" && content[i + 1] === "*") { inC = true; i++; continue; }
      if (inC && content[i] === "*" && content[i + 1] === "/") { inC = false; i++; continue; }
      if (!inC) { if (content[i] === "{") d++; else if (content[i] === "}") d--; }
    }
    assert.equal(d, 0, `${rel} must have balanced CSS braces`);
  }
  assert.ok(indexHtml.includes(`js/app.js?v=${ver}`), `app.js must match ?v=${ver}`);
  assert.ok(indexHtml.includes(`class="skip-link"`), "skip-link must exist in index.html");

  // Admin Studio: no window.prompt(), degree inferred from group title, beforeunload + route guard wired
  assert.doesNotMatch(adminSrc, /\bprompt\s*\(/);
  assert.match(adminSrc, /function inferGraduateDegree\(/);
  assert.match(adminSrc, /window\.__dilabAdminHasUnsavedChanges\s*=/);
  assert.match(adminSrc, /addEventListener\("beforeunload"/);
  assert.match(appSrc, /window\.__dilabAdminHasUnsavedChanges/);

  // Visitor modal checks res.ok on destructive actions and does not strip focus outline
  assert.match(appSrc, /세션 차단 실패:/);
  assert.match(appSrc, /기록 삭제 실패:/);
  assert.doesNotMatch(appSrc, /background:#f8fafc;outline:none;/);

  // CSS: WCAG AA --ink-muted and Korean word-break rules present; zero transition: all
  assert.match(cssSrc, /--ink-muted:\s*#4f5f76;/);
  assert.match(cssSrc, /html\[lang="ko"\]\s+body\s*\{[^}]*word-break:\s*keep-all;/s);
  assert.doesNotMatch(cssSrc, /transition:\s*all\b/);
  // Lab member authors share PI bold + underline highlight styling and dynamic matching
  assert.match(cssSrc, /\.pub-author-pi,\s*\r?\n\.pub-author-member\s*\{[^}]*text-decoration:\s*underline;/s);
  assert.match(appSrc, /function getLabAuthorHighlightRegex\(/);
});

test("Calendar & Board logged-in bugfixes and mobile UX guardrails", () => {
  const calSrc = readRepoFile("js/calendar.js");
  const boardSrc = readRepoFile("js/board.js");
  const cssSrc = readRepoFile("css/hub.css");

  // Calendar: endDate input, endDate < date validation, busy double-submit guard, multi-day expansion, aria-live
  assert.match(calSrc, /id="cal-in-end-date"/);
  assert.match(calSrc, /if \(endDateVal && endDateVal < dateVal\)/);
  assert.match(calSrc, /if \(calState\.busy\) return;/);
  assert.match(calSrc, /while \(cur <= end && guard < 32\)/);
  assert.match(calSrc, /role="status" aria-live="polite"/);

  // Board: do not wipe pendingImageData before runBoardMutation, renderBoard on image error, case-insensitive author check
  assert.doesNotMatch(boardSrc, /body = `\$\{body\}\\n\[IMG:\$\{boardState\.pendingImageData\}\]`;\s*\r?\n\s*}\s*\r?\n\s*boardState\.pendingImageData = "";/);
  assert.match(boardSrc, /사진 처리 실패: \$\{err\.message\}`\s*,\s*"err"\);\s*\r?\n\s*renderBoard\(\);/);
  assert.match(boardSrc, /myLoginLower === String\(post\.authorLogin \|\| ""\)\.toLowerCase\(\)/);
  assert.match(boardSrc, /myLoginLower === String\(c\.authorLogin \|\| ""\)\.toLowerCase\(\)/);
  assert.match(boardSrc, /role="status" aria-live="polite"/);

  // Mobile CSS: wrapped top actions & category chips, nowrap month label, 44px touch targets
  assert.match(cssSrc, /\.cal-top-actions\s*\{[^}]*flex-wrap:\s*wrap;/s);
  assert.match(cssSrc, /\.cal-cat-chips\s*\{[^}]*flex-wrap:\s*wrap;/s);
  assert.match(cssSrc, /\.cal-month-label\s*\{[^}]*white-space:\s*nowrap;/s);
  assert.match(cssSrc, /\.board-cmt-del\s*\{[^}]*min-height:\s*44px;/s);

  // Mobile bottom tab bar: 캘린더 -> 게시판 -> 게임 -> 일정 추가/글쓰기 across calendar, board, and playground
  const appSrc = readRepoFile("js/app.js");
  assert.match(calSrc, /href="#calendar"[\s\S]*href="#board"[\s\S]*href="#playground"[\s\S]*id="cal-mobile-add-btn"/);
  assert.match(boardSrc, /href="#calendar"[\s\S]*href="#board"[\s\S]*href="#playground"[\s\S]*id="board-mobile-compose-btn"/);
  assert.match(appSrc, /href="#calendar"[\s\S]*href="#board"[\s\S]*href="#playground"[\s\S]*id="pg-mobile-compose-btn"/);
  assert.match(boardSrc, /dilab_board_open_compose/);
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
  const appSrc = readRepoFile("js/app.js");
  const calSrc = readRepoFile("js/calendar.js");
  const boardSrc = readRepoFile("js/board.js");
  const adminSrc = readRepoFile("js/admin.js");
  const raceSrc = readRepoFile("js/race.js");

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

  // 8) Runtime behavioral test of window.DILabAuth (4-layer persistence, IndexedDB recovery, exchange, revoke)
  const vm = await import("node:vm");
  const authStart = appSrc.indexOf("  const AUTH_GH_KEY =");
  const authEnd = appSrc.indexOf("  const initialSearchForBeacon =");
  assert.ok(authStart > 0 && authEnd > authStart, "DILabAuth block bounds not found");
  const authSnippet = appSrc.slice(authStart, authEnd);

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
  const sandbox = {
    window: fakeWin,
    document: fakeDoc,
    navigator: { storage: { persist: async () => true }, userAgent: "Test" },
    URL,
    fetch: async (url, init) => {
      fetchCalls.push({ url: String(url), method: init && init.method, auth: init && init.headers && init.headers.Authorization });
      if (String(url).endsWith("/session/exchange")) {
        return { ok: true, json: async () => ({ ok: true, sessionToken: "dls_exchanged_999", member: { login: "polar2251", name: "Huiyeol Lee" } }) };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    }
  };
  vm.runInNewContext(authSnippet, sandbox);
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
  vm.runInNewContext(authSnippet, { ...sandbox });
  assert.equal(lsMap.get("dilab_gh_token"), "gho_legacy_cookie");
  assert.equal(cookieJar.has("dilab_gh_token"), false);

  // Worker: 6-month absolute session cap and HTTPS-only production origins
  const workerSrc = readRepoFile("workers/dilab-oauth/src/index.js");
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
});

function loadWorldRoomClass() {
  const workerSrc = readRepoFile("workers/yhih-multiplayer/src/index.js");
  const runnable = workerSrc
    .replace(/import\s+\{\s*DurableObject\s*\}\s+from\s+"cloudflare:workers";/, "class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }")
    .replace(/import\s+\{[^}]+\}\s+from\s+"\.\.\/\.\.\/shared\/auth\.js";/, "")
    .replace(/import\s+\{[\s\S]*?\}\s+from\s+"\.\.\/\.\.\/shared\/roster\.js";/, "")
    .replace(/\bexport\s+class\s+/g, "class ")
    .replace(/\bexport\s+default\s+\{/, "const _defaultExport = {");
  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise,
    Uint8Array,
    TextEncoder,
    TextDecoder,
    URL,
    URLSearchParams,
    Response: class MockWorkerResponse {
      constructor(body, init) {
        if (init && init.status === 101) {
          this.status = 101;
          this.ok = false;
          this.webSocket = init.webSocket || null;
          this.headers = new Headers(init.headers || {});
          return;
        }
        return new Response(body, init);
      }
      static json(...args) { return Response.json(...args); }
    },
    Request,
    Headers,
    crypto: globalThis.crypto,
    fetch: (...a) => globalThis.fetch(...a),
    encodeURIComponent,
    decodeURIComponent,
    parseInt,
    parseFloat,
    isFinite,
    isNaN,
    resolveRole,
    parseAdminLogins,
    constantTimeEqual,
    METALAB_BOOTH_ID_SET,
    SEED_LAB_ROSTER,
    validateRosterUpdate,
    sanitizeCachedRoster,
    deriveBoothOwnersByBooth,
    canEditBoothWithRoster,
    atob,
    btoa,
    AbortSignal,
    WebSocket: { OPEN: 1 },
    WebSocketPair: class {
      constructor() {
        this[0] = { sent: [] };
        this[1] = {
          readyState: 1,
          sent: [],
          _att: null,
          serializeAttachment(v) { this._att = v; },
          deserializeAttachment() { return this._att; },
          send(m) { this.sent.push(m); },
          close() { this.readyState = 3; }
        };
      }
    },
    WebSocketRequestResponsePair: class { constructor(a, b) { this.a = a; this.b = b; } },
    setTimeout,
    clearTimeout
  };
  vm.runInNewContext(`${runnable}\nthis.WorldRoom = WorldRoom;`, sandbox);
  return sandbox.WorldRoom;
}

// Runs WorldRoom against a real in-memory SQLite database. node:sqlite needs Node 22.13 or newer.
async function openWorldRoom(worldMeta, env = {}) {
  const { DatabaseSync } = await import("node:sqlite");
  const WorldRoom = loadWorldRoomClass();
  const db = new DatabaseSync(":memory:");
  const query = (text, ...binds) => db.prepare(text).all(...binds);
  const sql = {
    exec(text, ...binds) {
      let rows = [];
      if (binds.length === 0 && /;\s*\S/.test(text)) db.exec(text);
      else rows = query(text, ...binds);
      return {
        toArray: () => rows,
        one: () => {
          assert.equal(rows.length, 1, `one() expects exactly one row: ${text}`);
          return rows[0];
        }
      };
    }
  };
  const transactionSync = (fn) => {
    db.exec("BEGIN");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  };
  const events = [];
  const observer = {
    readyState: 1,
    deserializeAttachment: () => ({ cid: "observer", player: null }),
    send: (raw) => events.push(JSON.parse(raw))
  };
  const acceptedSockets = [];
  const alarmCalls = [];
  let ready = null;
  const ctx = {
    storage: {
      sql,
      transactionSync,
      setAlarm: async (ts) => { alarmCalls.push(ts); },
      deleteAlarm: async () => { alarmCalls.push(null); }
    },
    getWebSockets: () => [observer, ...acceptedSockets],
    acceptWebSocket: (ws) => { acceptedSockets.push(ws); },
    blockConcurrencyWhile: (fn) => { ready = fn(); },
    setWebSocketAutoResponse: () => {}
  };
  const room = new WorldRoom(ctx, env);
  await ready;
  if (worldMeta) room.setWorldMeta(worldMeta.worldId, worldMeta.ownerKey, worldMeta.ownerName, worldMeta.allowVisitors);

  let callNo = 0;
  // A fresh cid per call keeps ownership checks tied to the account, not to the connection.
  const act = async (auth, data) => {
    const res = await room.handleAction({ cid: `c_${++callNo}`, ...data }, null, auth);
    // Objects made inside the vm have foreign prototypes, which strict deepEqual rejects.
    return { status: res.status, body: JSON.parse(JSON.stringify(res.body)) };
  };
  const count = (table) => query(`SELECT COUNT(*) AS c FROM ${table}`)[0].c;
  const cell = (k) => query("SELECT block_id, author_key, guest_cid, expires_at, placed_at FROM diff_add WHERE k = ?", k)[0];
  return { room, act, query, count, cell, events, acceptedSockets, alarmCalls };
}

const memberAuth = (login) => ({ authKind: "github", verifiedGhLogin: login, verifiedName: login, verifiedOwnerKey: login });
const visitorAuth = (key) => ({ authKind: "guest", verifiedGhLogin: "", verifiedName: "Visitor", verifiedOwnerKey: key });
const ADMIN = { ...memberAuth("polar2251"), isAdmin: true, verifiedIsAdmin: true };
const ALICE = memberAuth("alice");
const BOB = memberAuth("bob");
const CAROL = memberAuth("carol");
const VISITOR = visitorAuth("gabc123");
const setBlock = (x, y, z, blockId, extra) => ({ action: "block", op: "set", x, y, z, blockId, ...extra });
const delBlock = (x, y, z, extra) => ({ action: "block", op: "del", x, y, z, ...extra });
const putProp = (id, typeId, x, y, z, extra) => ({ action: "prop_upsert", prop: { id, typeId, x, y, z, rotY: 0, ...extra } });

test("YHIH undo_actor reverts one author's edits and skips cells changed later by someone else", async () => {
  const { act, query, cell, events } = await openWorldRoom();
  const nowSec = Math.floor(Date.now() / 1000);
  query("INSERT INTO edit_log (ts, actor_key, op, k, prev_block, prev_author, next_block) VALUES (1, 'old', 'set', '50,4,50', '', '', 'stone')");

  assert.equal((await act(BOB, setBlock(43, 4, 40, "glass"))).status, 200);
  assert.equal(query("SELECT COUNT(*) AS c FROM edit_log WHERE actor_key = 'old'")[0].c, 0, "edit_log rows older than 90 days must be pruned");
  for (const x of [40, 41, 42, 43, 44]) {
    assert.equal((await act(ALICE, setBlock(x, 4, 40, "stone"))).status, 200);
  }
  assert.equal((await act(BOB, setBlock(42, 4, 40, "brick"))).status, 200);

  const placed = cell("40,4,40");
  assert.equal(placed.author_key, "alice");
  assert.ok(placed.placed_at >= nowSec, "placed_at must hold the placement time");
  const logged = query("SELECT actor_key, op, prev_block, prev_author, next_block FROM edit_log WHERE k = '43,4,40' ORDER BY seq");
  assert.deepEqual(logged.map((r) => ({ ...r })), [
    { actor_key: "bob", op: "set", prev_block: "", prev_author: "", next_block: "glass" },
    { actor_key: "alice", op: "set", prev_block: "glass", prev_author: "bob", next_block: "stone" }
  ]);

  // Alice's block at x=44 predates the undo window and has to stay.
  query("UPDATE edit_log SET ts = ts - 3600 WHERE k = '44,4,40'");
  const undo = { action: "undo_actor", actorKey: "alice", sinceTs: nowSec - 600 };
  assert.equal((await act(ALICE, undo)).status, 403);
  for (const badTs of [undefined, null, "", "   ", false, true, []]) {
    assert.equal((await act(ADMIN, { action: "undo_actor", actorKey: "alice", sinceTs: badTs })).status, 400);
  }

  // Interleaved Alice -> Bob -> Alice on (45,4,40): undoing Alice restores Bob's block, not pre-Alice air.
  assert.equal((await act(ALICE, setBlock(45, 4, 40, "stone"))).status, 200);
  assert.equal((await act(BOB, setBlock(45, 4, 40, "brick"))).status, 200);
  assert.equal((await act(ALICE, setBlock(45, 4, 40, "glass"))).status, 200);

  events.length = 0;
  assert.deepEqual(await act(ADMIN, undo), { status: 200, body: { ok: true, reverted: 4, skipped: 1 } });
  assert.equal(cell("40,4,40"), undefined);
  assert.equal(cell("41,4,40"), undefined);
  assert.equal(cell("42,4,40").block_id, "brick", "Bob's later block must survive");
  assert.equal(cell("43,4,40").block_id, "glass", "The block Alice replaced must come back");
  assert.equal(cell("43,4,40").author_key, "bob");
  assert.equal(cell("44,4,40").block_id, "stone");
  assert.equal(cell("45,4,40").block_id, "brick", "Interleaved edit restores Bob's intermediate block");
  assert.equal(events.filter((e) => e.type === "block_update").length, 4);

  // Undoing >50 cells broadcasts full init resync instead of 51+ individual block_update events.
  for (let i = 0; i < 52; i++) {
    assert.equal((await act(ALICE, setBlock(30 + (i % 13), 4, 30 + Math.floor(i / 13), "stone"))).status, 200);
  }
  events.length = 0;
  const bigUndo = await act(ADMIN, { action: "undo_actor", actorKey: "alice", sinceTs: nowSec - 600 });
  assert.equal(bigUndo.status, 200);
  assert.equal(bigUndo.body.reverted, 52);
  assert.ok(events.some((e) => e.type === "init"), "Undoing >50 cells must broadcast full init resync");
});

test("YHIH block integrity: base structures, cross-author limit and per-author caps", async () => {
  const { act, query, count, cell } = await openWorldRoom();

  for (const auth of [ALICE, VISITOR]) {
    assert.equal((await act(auth, delBlock(40, 1, 40))).status, 403);
  }
  assert.equal((await act(ADMIN, delBlock(40, 1, 40))).status, 403, "Admin needs adminOverride as well");
  assert.equal((await act(ALICE, setBlock(41, 1, 40, "stone"))).status, 200);
  assert.equal((await act(ALICE, delBlock(41, 1, 40))).status, 200);
  assert.equal(count("diff_add"), 0);
  assert.equal(count("diff_del"), 0, "Non-admin deletes must never remove base blocks");
  assert.equal((await act(ADMIN, delBlock(40, 1, 40, { adminOverride: true }))).status, 200);
  assert.equal(count("diff_del"), 1);

  for (let i = 0; i < 102; i++) {
    assert.equal((await act(BOB, setBlock(20 + (i % 40), 5, 30 + Math.floor(i / 40), "stone"))).status, 200);
  }
  const deleteBobs = (i) => act(ALICE, delBlock(20 + (i % 40), 5, 30 + Math.floor(i / 40)));
  for (let i = 0; i < 100; i++) assert.equal((await deleteBobs(i)).status, 200, `cross-author delete ${i + 1}`);
  assert.equal((await deleteBobs(100)).status, 429);
  assert.equal((await deleteBobs(101)).status, 429, "The lock must hold after the first refusal");
  assert.equal(count("diff_add"), 2);
  assert.equal((await act(ALICE, setBlock(50, 8, 50, "stone"))).status, 200, "Own building stays possible while locked");

  const fill = (author, total, width, keyOf) => query(
    `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${total - 1})
     INSERT INTO diff_add (k, block_id, author_key) SELECT ${keyOf(`(i % ${width})`, `(i / ${width})`)}, 'stone', '${author}' FROM n`
  );
  fill("carol", 300, 30, (a, b) => `(${a} - 15) || ',20,' || (${b} - 5)`);
  fill("carol", 2000, 60, (a, b) => `${a} || ',10,' || (20 + ${b})`);
  assert.equal((await act(CAROL, setBlock(0, 22, 0, "stone"))).status, 403, "Rooftop cap of 300");
  assert.equal((await act(CAROL, setBlock(50, 12, 50, "stone"))).status, 403, "Outdoor cap of 2000");
  assert.equal((await act(CAROL, setBlock(-15, 20, -5, "brick"))).status, 200, "Replacing an own block adds nothing");
  assert.equal((await act(CAROL, delBlock(-15, 20, -5))).status, 200);
  assert.equal((await act(CAROL, setBlock(0, 22, 0, "stone"))).status, 200, "Deleting frees a slot");
  assert.equal(cell("0,22,0").author_key, "carol");
});

test("YHIH guests cannot change members' blocks, and personal-world visitors stay temporary", async () => {
  const main = await openWorldRoom();
  assert.equal((await main.act(ALICE, setBlock(40, 4, 40, "stone"))).status, 200);
  assert.equal((await main.act(VISITOR, setBlock(40, 4, 40, "brick"))).status, 403);
  assert.equal((await main.act(VISITOR, delBlock(40, 4, 40))).status, 403);
  assert.equal(main.cell("40,4,40").block_id, "stone");
  assert.equal((await main.act(VISITOR, setBlock(41, 4, 40, "stone"))).status, 200);
  assert.equal((await main.act(visitorAuth("gother"), delBlock(41, 4, 40))).status, 403);
  assert.equal((await main.act(VISITOR, delBlock(41, 4, 40))).status, 200);

  const home = await openWorldRoom({ worldId: "home-alice", ownerKey: "alice", ownerName: "Alice", allowVisitors: true });
  const before = Date.now() / 1000;
  assert.equal((await home.act(VISITOR, setBlock(5, 4, 5, "stone"))).status, 200);
  const timed = home.cell("5,4,5");
  assert.equal(timed.guest_cid, "gabc123");
  assert.ok(timed.expires_at >= before + 600 && timed.expires_at <= Date.now() / 1000 + 600);
  assert.equal((await home.act(ALICE, setBlock(6, 4, 5, "stone"))).status, 200);
  assert.equal(home.cell("6,4,5").expires_at, null, "The owner's blocks are permanent");
  assert.equal((await home.act(VISITOR, delBlock(6, 4, 5))).status, 403);

  assert.equal((await home.act(ALICE, putProp("p_owner", "sofa", 2, 2, 2))).status, 200);
  assert.equal((await home.act(BOB, putProp("p_bob", "sofa", 4, 2, 2))).status, 200);
  for (const auth of [BOB, VISITOR]) {
    assert.equal((await home.act(auth, { action: "prop_del", id: "p_owner" })).status, 403);
  }
  assert.equal((await home.act(BOB, putProp("p_owner", "sofa", 3, 2, 2))).status, 403);
  assert.equal((await home.act(BOB, { action: "prop_del", id: "p_bob" })).status, 200);
  assert.equal(home.count("props"), 1);
});

test("YHIH props: type allowlist, bounds, admin-only trophy and caps", async () => {
  const { act, query, count } = await openWorldRoom();

  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const catalog = propsSrc.slice(propsSrc.indexOf("const PROP_CATALOG = ["));
  const catalogIds = [...catalog.slice(0, catalog.indexOf("];")).matchAll(/\{ id: "([a-z_]+)"/g)].map((m) => m[1]);
  const workerSrc = readRepoFile("workers/yhih-multiplayer/src/index.js");
  const allowed = workerSrc.match(/const ALLOWED_PROP_TYPES = new Set\(\[([\s\S]*?)\]\)/)[1];
  assert.ok(catalogIds.length > 0);
  assert.deepEqual([...allowed.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).sort(), catalogIds.sort());

  assert.equal((await act(ALICE, putProp("p_bad", "not_a_prop", 40, 2, 40))).status, 400);
  assert.equal((await act(ALICE, putProp("p_far", "sofa", 400, 2, 40))).status, 403);

  assert.equal((await act(ALICE, putProp("p_trophy", "nature_trophy", 40, 2, 40))).status, 403);
  assert.equal((await act(ALICE, { action: "unique_buy", typeId: "nature_trophy" })).status, 403);
  const awarded = await act(ADMIN, { ...putProp("p_trophy", "nature_trophy", 40, 2, 40), awardOwnerKey: "alice" });
  assert.equal(awarded.status, 200);
  assert.equal(awarded.body.prop.ownerKey, "alice");
  assert.equal((await act(ALICE, putProp("p_trophy", "nature_trophy", 42, 2, 40))).status, 200, "The winner may move it");
  assert.equal((await act(BOB, putProp("p_trophy", "nature_trophy", 43, 2, 40))).status, 403);

  const meta = { screenTitle: "t", screenText: "", screenImage: "data:image/png;base64,AAAA" };
  for (let i = 0; i < 5; i++) {
    assert.equal((await act(BOB, putProp(`p_img${i}`, "samtanbyme", 30 + i, 2, 40, { meta }))).status, 200);
  }
  assert.equal((await act(BOB, putProp("p_img5", "samtanbyme", 36, 2, 40, { meta }))).status, 403);
  assert.equal((await act(BOB, putProp("p_img0", "samtanbyme", 37, 2, 40, { meta }))).status, 200, "Existing screens stay editable");

  const addProps = (prefix, owner, total) => query(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${total})
     INSERT INTO props (id, type_id, x, y, z, rot_y, owner_key) SELECT '${prefix}' || i, 'sofa', 40, 2, 40, 0, '${owner}' FROM n`
  );
  addProps("carol_", "carol", 150);
  assert.equal((await act(CAROL, putProp("p_over", "sofa", 40, 2, 40))).status, 403, "150 props per owner");
  addProps("other_", "dave", 600 - count("props"));
  assert.equal((await act(ALICE, putProp("p_full", "sofa", 40, 2, 40))).status, 403, "600 props per world");
});

test("YHIH reset keeps a snapshot and restore_snapshot brings the world back", async () => {
  const { act, query, count, cell, events } = await openWorldRoom();
  assert.deepEqual((await act(ADMIN, { action: "reset" })).body, { ok: true, snapshotId: null }, "An empty world is not saved");

  assert.equal((await act(ALICE, { action: "claim_room", roomId: "101" })).status, 200);
  assert.equal((await act(ALICE, { action: "room_add_member", roomId: "101", memberKey: "bob", memberName: "Bob" })).status, 200);
  assert.equal((await act(ALICE, setBlock(40, 4, 40, "stone"))).status, 200);
  assert.equal((await act(ADMIN, delBlock(41, 1, 40, { adminOverride: true }))).status, 200);
  // Enough distinct image data that the snapshot needs more than one storage row even with prop_images dedup.
  for (let i = 0; i < 6; i++) {
    const ch = String.fromCharCode(65 + i);
    const meta = { screenTitle: "", screenText: "", screenImage: `data:image/png;base64,${ch.repeat(120000)}` };
    assert.equal((await act(ADMIN, putProp(`p_big${i}`, "samtanbyme", 30 + i, 2, 40, { meta }))).status, 200);
  }
  const worldState = () => JSON.parse(JSON.stringify({
    blocks: query("SELECT * FROM diff_add ORDER BY k"),
    holes: query("SELECT * FROM diff_del ORDER BY k"),
    props: query("SELECT * FROM props ORDER BY id"),
    rooms: query("SELECT * FROM rooms ORDER BY id"),
    members: query("SELECT * FROM room_members ORDER BY room_id")
  }));
  const before = worldState();

  assert.equal((await act(ALICE, { action: "reset" })).status, 403);
  const reset = await act(ADMIN, { action: "reset" });
  assert.equal(reset.status, 200);
  const { snapshotId } = reset.body;
  assert.ok(Number.isInteger(snapshotId));
  for (const table of ["diff_add", "diff_del", "props", "rooms", "room_members"]) {
    assert.equal(count(table), 0, `${table} must be empty after reset`);
  }
  assert.ok(count("world_snapshot_chunks") > 0);

  for (const action of ["list_snapshots", "restore_snapshot"]) {
    assert.equal((await act(ALICE, { action, snapshotId })).status, 403);
  }
  const list = (await act(ADMIN, { action: "list_snapshots" })).body.snapshots;
  assert.deepEqual(list.map((s) => [s.id, s.createdBy, s.reason]), [[snapshotId, "polar2251", "reset"]]);
  assert.ok(list[0].bytes > 720000);

  for (const badId of [undefined, null, "", false, true, []]) {
    assert.equal((await act(ADMIN, { action: "restore_snapshot", snapshotId: badId })).status, 400);
  }
  assert.equal((await act(ADMIN, { action: "restore_snapshot", snapshotId: 999 })).status, 404);
  events.length = 0;
  assert.equal((await act(ADMIN, { action: "restore_snapshot", snapshotId })).status, 200);
  assert.deepEqual(worldState(), before);
  assert.equal(cell("40,4,40").author_key, "alice");
  const init = events.find((e) => e.type === "init");
  assert.ok(init && init.notice);
  assert.deepEqual(init.diff, { del: ["41,1,40"], add: [["40,4,40", "stone"]] });
  assert.equal(init.props.length, 6);

  for (let i = 0; i < 4; i++) {
    assert.equal((await act(ALICE, setBlock(40, 4, 40, "stone"))).status, 200);
    assert.equal((await act(ADMIN, { action: "reset" })).status, 200);
  }
  assert.equal(count("world_snapshots"), 3, "Only the latest three snapshots are kept");
  assert.equal(count("world_snapshot_chunks"), 0, "Chunks go away with their snapshot");
});

test("YHIH roommates can edit the shared room until they are removed", async () => {
  const { act, events } = await openWorldRoom();
  const editBlock = (auth) => act(auth, setBlock(-12, 4, -8, "stone"));
  const editProp = (auth) => act(auth, putProp(`p_${auth.verifiedOwnerKey}`, "lab_desk", -10, 3, -8));
  const addMember = (auth, memberKey) => act(auth, { action: "room_add_member", roomId: "101", memberKey });

  assert.equal((await addMember(ALICE, "bob")).status, 400, "An unassigned room has no roommates");
  assert.equal((await act(ALICE, { action: "claim_room", roomId: "101" })).status, 200);
  assert.equal((await editBlock(BOB)).status, 403);
  assert.equal((await editProp(BOB)).status, 403);
  assert.equal((await addMember(BOB, "bob")).status, 403, "Nobody can add themselves");

  const added = await addMember(ALICE, "bob");
  assert.equal(added.status, 200);
  assert.deepEqual(added.body.rooms["101"], {
    owner: "alice",
    ownerKey: "alice",
    roommates: [{ memberKey: "bob", memberName: "bob" }]
  });
  assert.equal(events.at(-1).type, "rooms_update");
  assert.equal((await editBlock(BOB)).status, 200);
  assert.equal((await editProp(BOB)).status, 200);
  assert.equal((await addMember(ALICE, "carol")).status, 409, "One roommate per room");
  assert.equal((await editBlock(CAROL)).status, 403);

  assert.equal((await act(ALICE, { action: "room_remove_member", roomId: "101", memberKey: "bob" })).status, 200);
  assert.equal((await editBlock(BOB)).status, 403);
  assert.equal((await editProp(BOB)).status, 403);

  assert.equal((await addMember(ADMIN, "bob")).status, 200);
  const returned = await act(ALICE, { action: "unclaim_room", roomId: "101" });
  assert.deepEqual(returned.body.rooms["101"].roommates, [], "Returning the room clears its roommates");
});

test("YHIH client: roommate rights, typed reset confirmation and release version", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const yhihHtml = readRepoFile("your-home-is-here/index.html");

  const isRoomMember = vm.runInNewContext(
    `(${loadFunctionFromSource(gameSrc, /function isRoomMember\(info\) \{/)})`,
    { isMyOwnerKey: (key) => key === "bob" }
  );
  assert.equal(isRoomMember(null), false);
  assert.equal(isRoomMember({ ownerKey: "bob" }), true);
  assert.equal(isRoomMember({ ownerKey: "alice" }), false, "Rooms from an older worker have no roommates field");
  assert.equal(isRoomMember({ ownerKey: "alice", roommates: [{ memberKey: "bob" }] }), true);
  assert.equal(isRoomMember({ ownerKey: "alice", roommates: [{ memberKey: "carol" }] }), false);
  for (const signature of [/function canEditAt\(/, /function canEditPropAt\(/]) {
    assert.match(loadFunctionFromSource(gameSrc, signature), /!isRoomMember\(info\)/);
  }

  const confirmSrc = loadFunctionFromSource(gameSrc, /function confirmWorldReset\(\) \{/);
  const confirmWith = (typed) => vm.runInNewContext(`(${confirmSrc})()`, {
    window: { prompt: () => typed },
    currentWorldId: "home-alice",
    showToast: () => {}
  });
  assert.equal(confirmWith("home-alice"), true);
  assert.equal(confirmWith(" 초기화 "), true);
  for (const typed of [null, "", "yes", "main"]) assert.equal(confirmWith(typed), false);
  const guardedResets = gameSrc.match(/if \(!confirmWorldReset\(\) \|\| !\(await requestWorldReset\(\)\)\) return;/g) || [];
  assert.equal(guardedResets.length, 2, "Both reset buttons ask first");
  assert.equal((gameSrc.match(/action: "reset"/g) || []).length, 1);

  assert.match(yhihHtml, /id="menu-version-badge"[^>]*>v0\.5\.9</);
  assert.match(yhihHtml, /id="patch-notes-title">UPDATE v0\.5\.9 /);
  const appVerMatch = readRepoFile("js/app.js").match(/const ASSET_VER = "([^"]+)";/);
  assert.ok(appVerMatch, "ASSET_VER must be declared in js/app.js");
  const ver = appVerMatch[1];
  for (const asset of ["css/styles.css", "../js/config.js", "../js/three.min.js", "../js/content-loader.js", "js/engine/yhih_registry.js", "js/engine/yhih_core.js", "js/engine/yhih_avatar.js", "js/props.js", "js/engine/yhih_lab_objects.js", "js/game.js"]) {
    assert.ok(yhihHtml.includes(`"${asset}?v=${ver}"`), `${asset} must carry synced cache key ${ver}`);
  }
  assert.doesNotMatch(readRepoFile("index.html"), /\?v=ed6[012345]\b/);
  assert.doesNotMatch(yhihHtml, /32×32|32x32/, "Personal worlds are 64x64 now");
});

test("YHIH security permission matrix (cid impersonation, ownership, empty room, guest cap, pavilion) & client PBR/flight/minimap", async () => {
  const WorldRoom = loadWorldRoomClass();

  function makeMockWorldRoom(opts = {}) {
    const rooms = new Map(Object.entries(opts.rooms || {}));
    const diffAdd = new Map(Object.entries(opts.diffAdd || {}));
    const diffDel = new Set(opts.diffDel || []);
    const props = new Map(Object.entries(opts.props || {}));
    const meta = new Map(Object.entries(opts.meta || {
      worldId: "main",
      ownerKey: "",
      ownerName: "",
      title: "DI Lab Main World",
      allowVisitors: "1"
    }));
    const sockets = opts.sockets || [];

    const sql = {
      exec(query, ...args) {
        const q = String(query).trim();
        if (/^SELECT value FROM meta WHERE k = \?/i.test(q)) {
          const val = meta.get(args[0]);
          const rows = val !== undefined ? [{ value: val }] : [];
          return { toArray: () => rows, one: () => rows[0] };
        }
        if (/^INSERT OR REPLACE INTO meta/i.test(q)) {
          meta.set(args[0], String(args[1]));
          return { toArray: () => [] };
        }
        if (/^SELECT owner, owner_key FROM rooms WHERE id = \?/i.test(q)) {
          const r = rooms.get(args[0]);
          const rows = r ? [{ owner: r.owner, owner_key: r.owner_key }] : [];
          return { toArray: () => rows };
        }
        if (/^SELECT owner_key FROM rooms WHERE id = \?/i.test(q)) {
          const r = rooms.get(args[0]);
          const rows = r ? [{ owner_key: r.owner_key }] : [];
          return { toArray: () => rows };
        }
        if (/^SELECT COUNT\(\*\) AS c FROM diff_add WHERE guest_cid = \? AND expires_at > \? AND k != \?/i.test(q)) {
          const [gKey, nowSec, skipK] = args;
          let c = 0;
          for (const row of diffAdd.values()) {
            if (row.guest_cid === gKey && row.expires_at > nowSec && row.k !== skipK) c += 1;
          }
          return { one: () => ({ c }), toArray: () => [{ c }] };
        }
        if (/^DELETE FROM diff_del WHERE k = \?/i.test(q)) {
          diffDel.delete(args[0]);
          return { toArray: () => [] };
        }
        if (/^DELETE FROM diff_add WHERE k = \?/i.test(q)) {
          diffAdd.delete(args[0]);
          return { toArray: () => [] };
        }
        if (/^INSERT OR IGNORE INTO diff_del/i.test(q)) {
          diffDel.add(args[0]);
          return { toArray: () => [] };
        }
        if (/^INSERT OR REPLACE INTO diff_add/i.test(q)) {
          diffAdd.set(args[0], { k: args[0], block_id: args[1], guest_cid: args[2], expires_at: args[3] });
          return { toArray: () => [] };
        }
        if (/^SELECT owner_key, x, y, z FROM props WHERE id = \?/i.test(q)) {
          const p = props.get(args[0]);
          const rows = p ? [p] : [];
          return { toArray: () => rows };
        }
        if (/^INSERT OR REPLACE INTO props/i.test(q)) {
          const [id, type_id, x, y, z, rot_y, owner_key, screen_json] = args;
          props.set(id, { id, type_id, x, y, z, rot_y, owner_key, screen_json });
          return { toArray: () => [] };
        }
        if (/^DELETE FROM (diff_add|diff_del|props|rooms|world_uniques)/i.test(q)) {
          if (/diff_add/i.test(q)) diffAdd.clear();
          if (/diff_del/i.test(q)) diffDel.clear();
          if (/props/i.test(q)) props.clear();
          return { toArray: () => [] };
        }
        return { toArray: () => [], one: () => ({ c: 0 }) };
      }
    };

    const ctx = {
      storage: { sql, setAlarm: async () => {}, deleteAlarm: async () => {} },
      getWebSockets: () => sockets,
      blockConcurrencyWhile: (fn) => fn(),
      setWebSocketAutoResponse: () => {}
    };
    const room = new WorldRoom(ctx, {});
    room.sql = sql;
    room.broadcast = () => {};
    room.scheduleNextGuestAlarm = async () => {};
    room.getRoomsSnapshot = () => Object.fromEntries(rooms);
    room.getWorldMeta = () => ({
      worldId: meta.get("worldId") || "main",
      ownerKey: meta.get("ownerKey") || "",
      ownerName: meta.get("ownerName") || "",
      title: meta.get("title") || "",
      allowVisitors: meta.get("allowVisitors") === "1"
    });
    return { room, diffAdd, props, meta };
  }

  // 1) HTTP cid impersonation: guest sending an online admin's cid must NEVER inherit admin identity
  const adminSock = {
    deserializeAttachment: () => ({
      cid: "admin_ws_cid",
      authKind: "github",
      verifiedGhLogin: "polar2251",
      verifiedName: "Huiyeol Lee",
      verifiedOwnerKey: "polar2251",
      verifiedIsAdmin: true,
      player: { cid: "admin_ws_cid", name: "Huiyeol Lee" }
    })
  };
  const { room: mainRoom } = makeMockWorldRoom({
    sockets: [adminSock],
    rooms: { "101": { id: "101", owner: "신가흔", owner_key: "gaheun" } }
  });
  const guestAuth = { authKind: "guest", verifiedGhLogin: "", verifiedName: "Visitor", verifiedOwnerKey: "guest_abc" };
  const impReset = await mainRoom.handleAction({ action: "reset", cid: "admin_ws_cid" }, null, guestAuth);
  assert.equal(impReset.status, 403, "Guest impersonating admin cid must be blocked from reset");

  // 2) cid equal to personal world's ownerKey must NOT pass ownership check
  const { room: personalRoom } = makeMockWorldRoom({
    meta: { worldId: "home-alicegh", ownerKey: "alicegh", ownerName: "Alice", title: "Alice Home", allowVisitors: "0" }
  });
  const cidSpoof = await personalRoom.handleAction(
    { action: "world_settings", cid: "alicegh", allowVisitors: true },
    null,
    guestAuth
  );
  assert.equal(cidSpoof.status, 403, "Matching cid to ownerKey must not grant personal world ownership");

  // 3) Display name spoofing: member with display name matching room owner must NOT edit room 101
  const spoofMemberAuth = { authKind: "github", verifiedGhLogin: "attacker_gh", verifiedName: "신가흔", verifiedOwnerKey: "attackergh" };
  const nameSpoofBlock = await mainRoom.handleAction(
    { action: "block", op: "set", cid: "c_atk", x: -12, y: 4, z: -8, blockId: "stone" },
    null,
    spoofMemberAuth
  );
  assert.equal(nameSpoofBlock.status, 403, "Display name spoofing must not grant room edit permission");

  // 4) Empty unclaimed room (ROOM 102) rejects non-admin block & prop edits, allows admin
  const unclaimedBlock = await mainRoom.handleAction(
    { action: "block", op: "set", cid: "c_mem", x: 8, y: 4, z: -8, blockId: "stone" },
    null,
    spoofMemberAuth
  );
  assert.equal(unclaimedBlock.status, 403, "Unclaimed 311 room must reject non-admin block edits");
  const unclaimedProp = await mainRoom.handleAction(
    { action: "prop_upsert", cid: "c_mem", prop: { id: "p_unclaimed", typeId: "lab_desk", x: 8, y: 3, z: -8, rotY: 0 } },
    null,
    spoofMemberAuth
  );
  assert.equal(unclaimedProp.status, 403, "Unclaimed 311 room must reject non-admin prop placement");

  const adminAuth = { authKind: "github", verifiedGhLogin: "polar2251", verifiedName: "Huiyeol Lee", verifiedOwnerKey: "polar2251", isAdmin: true };
  const adminUnclaimed = await mainRoom.handleAction(
    { action: "block", op: "set", cid: "admin_ws_cid", x: 8, y: 4, z: -8, blockId: "stone" },
    null,
    adminAuth
  );
  assert.equal(adminUnclaimed.status, 200, "Admin can edit unclaimed room");

  // 5) Smoking pavilion south extension (z = 15) blocks non-admin placement
  const pavSouth = await mainRoom.handleAction(
    { action: "block", op: "set", cid: "c_mem", x: -24, y: 2, z: 15, blockId: "stone" },
    null,
    spoofMemberAuth
  );
  assert.equal(pavSouth.status, 403, "Smoking pavilion southern area (z=15) must be protected");

  // 6) Guest 400-block cap enforced on main world outdoors
  const prefilled = {};
  const futureExp = Date.now() / 1000 + 500;
  for (let i = 0; i < 400; i++) {
    prefilled[`${40 + (i % 20)},4,${40 + Math.floor(i / 20)}`] = {
      k: `${40 + (i % 20)},4,${40 + Math.floor(i / 20)}`,
      block_id: "stone",
      guest_cid: "guest_abc",
      expires_at: futureExp
    };
  }
  const { room: cappedRoom } = makeMockWorldRoom({ diffAdd: prefilled });
  const overCap = await cappedRoom.handleAction(
    { action: "block", op: "set", cid: "guest_other_cid", x: 50, y: 5, z: 50, blockId: "stone" },
    null,
    guestAuth
  );
  assert.equal(overCap.status, 403, "Guest 401st block must be rejected even with a different cid");

  // 7) Client PBR anti-shimmer, universal flight, minimap scoping & version sync checks
  const coreSrc = readRepoFile("your-home-is-here/js/engine/yhih_core.js");
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const yhihHtml = readRepoFile("your-home-is-here/index.html");
  const verJson = JSON.parse(readRepoFile("your-home-is-here/version.json"));

  assert.match(coreSrc, /let ny = dy \* str;/);
  assert.match(coreSrc, /const roughFloor = isMetallic \? 0\.35 : isPolishedStone \? 0\.38 : 0\.60;/);
  assert.match(coreSrc, /tex\.anisotropy = isTouchOnlyDevice \? 4 : 8;/);
  assert.match(gameSrc, /function canFly\(\) \{ return gameMode === "creative"; \}/);
  assert.match(gameSrc, /const flyingActive = isFlying && canFly\(\);/);
  assert.doesNotMatch(gameSrc, /if \(isFlying && gameMode === "creative" && authState\.isHuiyeol\)/);
  assert.match(gameSrc, /const sx0 = toMapX\(-29\);[\s\S]*const sy1 = toMapY\(16\);/);
  assert.match(yhihHtml, /id="btn-fly-down"/);
  assert.equal(verJson.version, "0.5.9");
  assert.match(gameSrc, /const CLIENT_VERSION = "0\.5\.9";/);
});

test("YHIH worker: smoke_puff needs a joined player and allows 6 puffs per 10 seconds", async () => {
  const { room, events } = await openWorldRoom();
  const att = { cid: "smoker", authKind: "guest", verifiedGhLogin: "", verifiedName: "Visitor", verifiedOwnerKey: "gsmoke", player: null };
  let current = att;
  const ws = {
    readyState: 1,
    deserializeAttachment: () => current,
    serializeAttachment: (next) => { current = next; },
    send: () => {}
  };
  const puff = () => room.handleAction({ action: "smoke_puff" }, ws);
  const puffEvents = () => events.filter((e) => e.type === "smoke_puff").length;

  assert.equal((await puff()).status, 403, "Puff before joining is rejected");
  assert.equal(puffEvents(), 0);

  const joined = await room.handleAction({ action: "join", x: 0, y: 3, z: 16, sitting: false, smoking: true }, ws);
  assert.equal(joined.status, 200);
  assert.equal(joined.body.player.smoking, true, "A standing smoker stays visible after joining");

  for (let i = 1; i <= 6; i++) assert.equal((await puff()).status, 200, `Puff ${i} is allowed`);
  const limited = await puff();
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error, "잠시 후 다시 시도해 주세요.");
  assert.equal(puffEvents(), 6, "A rejected puff is not broadcast");
});

test("YHIH worker: smoke_fx broadcasts rings and shared lights, and smokeStyle is sanitized", async () => {
  const { room, events } = await openWorldRoom();
  let current = { cid: "smoker", authKind: "github", verifiedGhLogin: "alice", verifiedName: "alice", verifiedOwnerKey: "alice", player: null };
  const ws = {
    readyState: 1,
    deserializeAttachment: () => current,
    serializeAttachment: (next) => { current = next; },
    send: () => {}
  };
  const fx = (data) => room.handleAction({ action: "smoke_fx", ...data }, ws);
  const fxEvents = () => JSON.parse(JSON.stringify(events.filter((e) => e.type === "smoke_fx")));

  assert.equal((await fx({ kind: "ring" })).status, 403, "Not joined yet");

  const joined = await room.handleAction({ action: "join", x: -23.6, y: 3, z: 12.6, smoking: true, smokeStyle: "SLIM" }, ws);
  assert.equal(joined.status, 200);
  assert.equal(joined.body.player.smokeStyle, "slim", "Case is normalised");
  await room.handleAction({ action: "move", x: -23.5, y: 3, z: 12.6 }, ws);
  assert.equal(current.player.smokeStyle, "slim", "A move without a style keeps the current one");
  await room.handleAction({ action: "move", x: -23.4, y: 3, z: 12.6, smokeStyle: "cigar<script>" }, ws);
  assert.equal(current.player.smokeStyle, "classic", "Unknown styles fall back to classic");
  await room.handleAction({ action: "move", x: -23.3, y: 3, z: 12.6, smokeStyle: "vape" }, ws);
  const lastMove = JSON.parse(JSON.stringify(events.filter((e) => e.type === "player_move").at(-1)));
  assert.equal(lastMove.player.smokeStyle, "vape", "Other players see the style");

  const badKind = await fx({ kind: "fireworks" });
  assert.equal(badKind.status, 400);
  assert.equal(badKind.body.error, "Invalid smoke effect");
  assert.equal((await fx({})).status, 400);
  assert.equal(fxEvents().length, 0, "Rejected effects are not broadcast");

  assert.equal((await fx({ kind: "ring", targetCid: "someone" })).status, 200);
  assert.equal((await fx({ kind: "share_light", targetCid: "bob_cid" })).status, 200);
  assert.deepEqual(fxEvents(), [
    { type: "smoke_fx", cid: "smoker", fromName: "alice", kind: "ring", targetCid: "" },
    { type: "smoke_fx", cid: "smoker", fromName: "alice", kind: "share_light", targetCid: "bob_cid" }
  ]);

  for (let i = 3; i <= 8; i++) assert.equal((await fx({ kind: "ring" })).status, 200, `Effect ${i} is allowed`);
  const limited = await fx({ kind: "ring" });
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error, "잠시 후 다시 시도해 주세요.");
  assert.equal(fxEvents().length, 8, "Eight effects per ten seconds");
});

test("YHIH worker: personal worlds are 64x64 with view, members and all visitor tiers", async () => {
  const { room, act, events } = await openWorldRoom({ worldId: "home-alice", ownerKey: "alice", ownerName: "Alice", allowVisitors: false });

  // Bounds -32..31 on both axes
  for (const [x, z] of [[-32, -32], [31, 31], [-32, 31], [0, 0]]) {
    assert.equal((await act(ALICE, setBlock(x, 3, z, "stone"))).status, 200, `${x},${z} is inside`);
  }
  for (const [x, z] of [[-33, 0], [32, 0], [0, -33], [0, 32]]) {
    const res = await act(ALICE, setBlock(x, 3, z, "stone"));
    assert.equal(res.status, 403, `${x},${z} is outside`);
    assert.equal(res.body.error, "월드 범위를 벗어난 위치입니다.");
  }

  // view: nobody but the owner builds
  assert.equal(JSON.parse(JSON.stringify(room.getWorldMeta())).visitorAccess, "view");
  const bobView = await act(BOB, setBlock(5, 3, 5, "stone"));
  assert.equal(bobView.status, 403);
  assert.equal(bobView.body.error, "이 개인 월드는 현재 구경 모드입니다.");
  assert.equal((await act(VISITOR, setBlock(5, 3, 6, "stone"))).status, 403);

  // members: lab GitHub members build, guests do not
  const toMembers = await act(ALICE, { action: "world_settings", visitorAccess: "members", allowVisitors: true });
  assert.equal(toMembers.status, 200);
  assert.equal(toMembers.body.worldMeta.visitorAccess, "members");
  assert.equal(toMembers.body.worldMeta.allowVisitors, true, "Older clients see the tier as allowed");
  const metaEvent = JSON.parse(JSON.stringify(events.filter((e) => e.type === "world_meta").at(-1)));
  assert.equal(metaEvent.worldMeta.visitorAccess, "members");
  assert.equal((await act(BOB, setBlock(5, 3, 5, "stone"))).status, 200);
  const guestMembers = await act(VISITOR, setBlock(5, 3, 6, "stone"));
  assert.equal(guestMembers.status, 403);
  assert.equal(guestMembers.body.error, "이 개인 월드는 연구실 GitHub 멤버만 함께 건축할 수 있습니다.");
  assert.equal((await act(VISITOR, putProp("p_guest", "sofa", 4, 3, 4))).status, 403, "Furniture follows the same tier");

  // all: guests build too
  assert.equal((await act(ALICE, { action: "world_settings", visitorAccess: "all" })).status, 200);
  assert.equal((await act(VISITOR, setBlock(5, 3, 6, "stone"))).status, 200);

  // Only the owner changes the tier
  assert.equal((await act(BOB, { action: "world_settings", visitorAccess: "view" })).status, 403);

  // Legacy clients send only allowVisitors: true means all, false means view
  assert.equal((await act(ALICE, { action: "world_settings", allowVisitors: false })).status, 200);
  assert.equal(JSON.parse(JSON.stringify(room.getWorldMeta())).visitorAccess, "view");
  assert.equal((await act(BOB, setBlock(6, 3, 6, "stone"))).status, 403);
  assert.equal((await act(ALICE, { action: "world_settings", allowVisitors: true })).status, 200);
  assert.equal(JSON.parse(JSON.stringify(room.getWorldMeta())).visitorAccess, "all");
  assert.equal((await act(VISITOR, setBlock(6, 3, 7, "stone"))).status, 200);

  // A meta row written before the tier column existed reads through allow_visitors
  room.setWorldMeta("home-alice", "alice", "Alice", true);
  assert.equal(JSON.parse(JSON.stringify(room.getWorldMeta())).visitorAccess, "all");
  room.setWorldMeta("home-alice", "alice", "Alice", undefined, "members");
  assert.deepEqual(
    JSON.parse(JSON.stringify(room.getWorldMeta())),
    { worldId: "home-alice", ownerKey: "alice", ownerName: "Alice", allowVisitors: true, visitorAccess: "members" }
  );

  const workerSrc = readRepoFile("workers/yhih-multiplayer/src/index.js");
  assert.match(workerSrc, /ALTER TABLE personal_worlds ADD COLUMN visitor_access TEXT NOT NULL DEFAULT ''/);
});

test("YHIH worker: public roads, plazas, pavilion and portal keep a 1-block build-free edge", async () => {
  const { act } = await openWorldRoom();
  const blocked = [
    [0, 3, 25, "south walkway"],
    [2, 3, 28, "walkway edge, 1 block out"],
    [-24, 3, 6, "pavilion edge"],
    [-28, 4, 4, "covered walkway"],
    [8, 3, 19, "portal pad edge"],
    [30, 3, 25, "south avenue edge"]
  ];
  for (const [x, y, z, label] of blocked) {
    const res = await act(ALICE, setBlock(x, y, z, "stone"));
    assert.equal(res.status, 403, label);
    assert.equal(res.body.error, "공용 도로·광장·흡연장·포탈과 그 가장자리 1칸에는 블록을 설치할 수 없습니다.");
  }
  assert.equal((await act(ALICE, setBlock(3, 3, 28, "stone"))).status, 200, "Two blocks from the walkway");
  assert.equal((await act(ALICE, setBlock(0, 9, 25, "stone"))).status, 200, "Above the protected height");

  const adminNoOverride = await act(ADMIN, setBlock(0, 3, 26, "stone"));
  assert.equal(adminNoOverride.status, 403);
  assert.match(adminNoOverride.body.error, /관리자 파괴: ON/);
  assert.equal((await act(ADMIN, setBlock(0, 3, 26, "stone", { adminOverride: true }))).status, 200, "Admin override");
  assert.equal((await act(ADMIN, delBlock(0, 3, 26))).status, 200, "Removing a placed block from the edge is always allowed");
});

// Minimal stand-ins for the THREE and canvas calls made by createFxSystem().
function loadFxSystem() {
  const coreSrc = readRepoFile("your-home-is-here/js/engine/yhih_core.js");
  const stats = { sprites: 0, disposedMaterials: 0, disposedTextures: 0 };
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { return this.set(v.x, v.y, v.z); }
  }
  class Color {
    constructor(hex = 0) { this.hex = hex; }
    setHex(hex) { this.hex = hex; return this; }
  }
  const THREE = {
    Color,
    CanvasTexture: class { dispose() { stats.disposedTextures++; } },
    SpriteMaterial: class {
      constructor(params) { Object.assign(this, params, { color: new Color(params.color) }); }
      dispose() { stats.disposedMaterials++; }
    },
    Sprite: class {
      constructor(material) {
        stats.sprites++;
        this.material = material;
        this.position = new Vec3();
        this.scale = new Vec3(1, 1, 1);
        this.visible = true;
      }
    }
  };
  const ctx2d = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  const document = { createElement: () => ({ getContext: () => ctx2d }) };
  const children = new Set();
  const scene = { add: (o) => children.add(o), remove: (o) => children.delete(o) };
  const code = [/function makeCanvasTex\(/, /function createFxSystem\(/]
    .map((signature) => loadFunctionFromSource(coreSrc, signature))
    .join("\n");
  const createFxSystem = vm.runInNewContext(`${code}\ncreateFxSystem;`, { THREE, document, Math });
  return { createFxSystem, scene, children, stats, Vec3 };
}

const assertNear = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} should be close to ${expected}`);

test("YHIH FX system: two-argument callers keep the 36-particle cap and the default puff look", () => {
  const { createFxSystem, scene, children, stats, Vec3 } = loadFxSystem();
  const tracked = [];
  const fx = createFxSystem(scene, (o) => { tracked.push(o); return o; });
  assert.equal(tracked.length, 1, "The shared texture goes through the caller's tracker");

  fx.spawnSmokePuff(new Vec3(1, 2, 3), 1, 2, 0, 0.5, 1, 0.8);
  const [sprite] = children;
  fx.update(0.5);
  assertNear(sprite.position.x, 1.5);
  assertNear(sprite.position.y, 3);
  assertNear(sprite.position.z, 3);
  assertNear(sprite.scale.x, 0.5 + (0.5 * 2.4 - 0.5) * 0.5);
  assertNear(sprite.material.opacity, 0.4);

  for (let i = 0; i < 50; i++) fx.spawnSmokePuff(new Vec3(), 0, 0.4, 0, 0.2, 1, 0.5);
  assert.equal(fx.getActiveCount(), 36);
  assert.equal(stats.sprites, 36);

  fx.dispose();
  assert.equal(children.size, 0);
  assert.equal(stats.disposedMaterials, 36);
  assert.equal(stats.disposedTextures, 0, "The tracker owns a tracked texture");
});

test("YHIH FX system: maxParticles pool reuses sprites, hides expired ones and disposes everything", () => {
  const { createFxSystem, scene, children, stats, Vec3 } = loadFxSystem();
  const fx = createFxSystem(scene, null, { maxParticles: 4 });
  const visible = () => [...children].filter((s) => s.visible).length;
  assert.equal(fx.getActiveCount(), 0);
  assert.equal(stats.sprites, 0, "Sprites are only created when needed");

  for (let i = 0; i < 10; i++) fx.spawnSmokePuff(new Vec3(i, 0, 0), 0, 0.4, 0, 0.2, 1, 0.5);
  assert.equal(fx.getActiveCount(), 4);
  assert.equal(stats.sprites, 4);
  assert.deepEqual([...children].map((s) => s.position.x).sort(), [6, 7, 8, 9], "The oldest puffs are recycled first");

  fx.update(1.1);
  assert.equal(fx.getActiveCount(), 0);
  assert.equal(visible(), 0);
  assert.equal(children.size, 4, "Expired sprites stay in the scene, hidden");
  assert.equal(stats.disposedMaterials, 0);

  fx.spawnBoostSpark(new Vec3(), 0xff0000);
  const spark = [...children].find((s) => s.visible);
  assert.equal(spark.material.color.hex, 0xff0000);
  fx.update(0.5);
  fx.spawnSmokePuff(new Vec3(), 0, 1, 0, 0.1, 2, 0.5, { sway: 0.08, opacityPower: 2, endScaleAdd: 0.45 });
  assert.equal(stats.sprites, 4, "Later spawns reuse the pool");
  const puff = [...children].find((s) => s.visible);
  assert.equal(puff.material.color.hex, 0xffffff, "A reused sprite loses its previous tint");
  fx.update(1);
  assertNear(puff.scale.x, 0.1 + (0.1 * 2.4 + 0.45 - 0.1) * 0.5);
  assertNear(puff.material.opacity, 0.5 * 0.25);
  assert.notEqual(puff.position.x, 0, "Sway drifts a puff that has no sideways velocity");

  fx.dispose();
  assert.equal(fx.getActiveCount(), 0);
  assert.equal(children.size, 0);
  assert.equal(stats.disposedMaterials, 4);
  assert.equal(stats.disposedTextures, 1, "An untracked texture is disposed with the pool");
});

test("YHIH client: smoking is free, stays outside building 311 and shares the pooled FX system", () => {
  const registrySandbox = { window: {} };
  vm.runInNewContext(readRepoFile("your-home-is-here/js/engine/yhih_registry.js"), registrySandbox);
  const item = registrySandbox.window.YHIHRegistry.getItem("cigarettes");
  assert.equal(item.name, "담배");
  assert.equal("price" in item, false);

  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  for (const stale of [/smokeParticles/, /smokeTex\b/, /econState\.cigarettes/, /smokeBoost/, /"야외 쉼터"/]) {
    assert.doesNotMatch(gameSrc, stale);
  }
  assert.match(gameSrc, /window\.YHIHCore\.createFxSystem\(scene, null, \{ maxParticles: isTouchDevice \? 48 : 96 \}\)/);
  assert.equal((gameSrc.match(/fxSystem\.update\(dt\)/g) || []).length, 1, "Particles advance once per frame");
  assert.match(gameSrc, /const inSmokingPavilion = player\.x >= -29 && player\.x <= -19 && player\.z >= 7 && player\.z <= 16;/);
  assert.match(loadFunctionFromSource(gameSrc, /function sendMove\(/), /const isSmoking = smokeSession\.lit;/);
  assert.match(loadFunctionFromSource(gameSrc, /function joinRoom\(/), /smoking: smokeSession\.lit,/);

  // Run the session functions themselves against a stubbed game state
  const signatures = [
    /function isInside311Building\(/, /function lightCigarette\(/, /function extinguishCigarette\(/,
    /function triggerSmokePuff\(/, /function isRemoteSmokeNear\(/, /function tryStartSmokeRing\(/,
    /function findShareLightPartner\(/, /function shareLightWith\(/
  ];
  const constants = gameSrc
    .match(/const (?:SMOKE_BURN_PER_PUFF|REMOTE_SMOKE_CULL_SQ|SMOKE_RING_[A-Z_]+|SHARE_LIGHT_RANGE) = .*;|const smokeSession = .*;/g)
    .join("\n");
  const toasts = [];
  const actions = [];
  const sounds = [];
  const sparks = [];
  const state = {
    player: { x: -23.6, y: 3.1, z: 12.6 },
    smokeAnim: { idleClock: 0, puffPhase: -1, exhaledCount: 0, wispAccum: 0 },
    performance: { now: () => 1234 },
    personal: false,
    multiplayerConnected: true,
    remotePlayers: new Map(),
    setCigaretteLength() {},
    renderPropActionBar() {},
    playVoxelSfx: (kind) => sounds.push(kind),
    spawnShareLightSpark: (pos) => sparks.push(pos),
    sendMove: () => actions.push("move"),
    postAction: (p) => actions.push(p.action === "smoke_fx" ? `smoke_fx:${p.kind}:${p.targetCid || ""}` : p.action),
    showToast: (text) => toasts.push(text)
  };
  state.resetSmokingPose = () => { state.smokeAnim.puffPhase = -1; };
  state.isPersonalWorld = () => state.personal;
  vm.runInNewContext(
    `${constants}\n${signatures.map((s) => loadFunctionFromSource(gameSrc, s)).join("\n")}\n` +
      "this.api = { smokeSession, isInside311Building, extinguishCigarette, triggerSmokePuff, isRemoteSmokeNear, tryStartSmokeRing, findShareLightPartner };",
    state
  );
  const { smokeSession, isInside311Building, extinguishCigarette, triggerSmokePuff, isRemoteSmokeNear, tryStartSmokeRing, findShareLightPartner } = state.api;

  triggerSmokePuff();
  assert.equal(smokeSession.lit, true, "One press lights the cigarette without any economy state");
  assertNear(smokeSession.burn, 0.07);
  assert.equal(state.smokeAnim.puffPhase, 0, "The same press starts a puff");
  assert.deepEqual(actions, ["move", "smoke_puff"]);
  triggerSmokePuff();
  assertNear(smokeSession.burn, 0.07);

  extinguishCigarette("off");
  assert.equal(smokeSession.lit, false);
  assert.equal(smokeSession.burn, 0);
  assert.deepEqual(toasts, ["off"]);

  state.player = { x: 0, y: 9, z: 0 };
  triggerSmokePuff();
  assert.equal(smokeSession.lit, false, "Nothing is lit inside the building");
  assert.match(toasts[1], /서쪽 흡연장/);

  assert.equal(isInside311Building(-22, 3, 0), true, "West stairwell");
  assert.equal(isInside311Building(0, 15, 0), false, "Rooftop");
  assert.equal(isInside311Building(0, 3, 14.5), false, "Entrance canopy");
  assert.equal(isInside311Building(-23.6, 3, 12.6), false, "Smoking pavilion");
  state.personal = true;
  assert.equal(isInside311Building(0, 3, 0), false, "Personal worlds have no building");

  state.player = { x: 0, y: 0, z: 0 };
  assert.equal(isRemoteSmokeNear({ x: 16, y: 0, z: 0 }), true);
  assert.equal(isRemoteSmokeNear({ x: 12, y: 8, z: 8 }), false, "Height counts toward the 16 m limit");
  assert.match(gameSrc, /const smokeNear = isRemoteSmokeNear\(entry\.grp\.position\);/);
  assert.match(gameSrc, /&& isRemoteSmokeNear\(smoker\.grp\.position\)\)/);

  // Smoke ring: one attempt per puff, and only a press inside 0.60-1.05 s of the puff counts.
  state.personal = false;
  state.player = { x: -23.6, y: 3.1, z: 12.6 };
  toasts.length = 0;
  actions.length = 0;
  triggerSmokePuff();
  state.smokeAnim.puffPhase = 0.3;
  assert.equal(tryStartSmokeRing(), false, "Too early");
  state.smokeAnim.puffPhase = 0.8;
  assert.equal(tryStartSmokeRing(), false, "A missed press uses up the attempt for this puff");
  assert.deepEqual(toasts, [], "A missed ring is silent");
  state.smokeAnim.puffPhase = -1;
  triggerSmokePuff();
  assert.equal(state.smokeAnim.ringAttempted, false, "A new puff resets the attempt");
  state.smokeAnim.puffPhase = 0.8;
  triggerSmokePuff();
  assert.equal(state.smokeAnim.ringPending, true, "A press during a puff is the ring attempt");
  assert.deepEqual(toasts, ["연기 고리 준비!"]);
  assert.ok(sounds.includes("smoke_ring"));
  state.smokeAnim.puffPhase = -1;
  triggerSmokePuff();
  state.smokeAnim.puffPhase = 1.2;
  assert.equal(tryStartSmokeRing(), false, "After the exhale window");
  assert.match(gameSrc, /if \(multiplayerConnected\) postAction\(\{ action: "smoke_fx", kind: "ring" \}\);/);

  // Share a light: lighting up within 2 m of a lit remote smoker borrows their ember.
  extinguishCigarette("off");
  state.remotePlayers.set("c_far", { data: { smoking: true, name: "Far" }, grp: { position: { x: -21.0, y: 3.1, z: 12.6 } } });
  state.remotePlayers.set("c_unlit", { data: { smoking: false, name: "Unlit" }, grp: { position: { x: -23.1, y: 3.1, z: 12.6 } } });
  assert.equal(findShareLightPartner(), null, "2.6 m away, or not smoking");
  state.remotePlayers.set("c_near", { data: { smoking: true, name: "민지" }, grp: { position: { x: -22.4, y: 3.6, z: 12.6 } } });
  assert.equal(findShareLightPartner().cid, "c_near");
  toasts.length = 0;
  actions.length = 0;
  triggerSmokePuff();
  assert.deepEqual(toasts, ["민지님에게 불을 빌렸습니다."]);
  assert.deepEqual(actions, ["move", "smoke_fx:share_light:c_near", "smoke_puff"]);
  assert.equal(sparks.length, 1);
  extinguishCigarette("");
  state.remotePlayers.get("c_near").grp.position.y = 6.0;
  assert.equal(findShareLightPartner(), null, "Height counts toward the 2 m range");

  // Receiving: rings only near the smoker; the light toast only for the targeted player.
  const fxBranch = gameSrc.slice(gameSrc.indexOf('msg.type === "smoke_fx"'), gameSrc.indexOf('msg.type === "chat"'));
  assert.match(fxBranch, /smoker\.smokeExhaledCount = 8;\s+if \(isRemoteSmokeNear\(smoker\.grp\.position\)\) spawnRemoteSmokeRing\(smoker\);/);
  assert.match(fxBranch, /msg\.kind === "share_light" && msg\.targetCid === clientId/);
  assert.match(fxBranch, /님이 불을 빌려갔습니다\./);
});

test("YHIH client: free smoking styles cycle at the vending machine and travel with the player", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const consts = gameSrc.match(/const SMOKE_STYLES = .*;|const SMOKE_STYLE_LABELS = .*;|const SMOKE_STYLE_STORAGE_KEY = .*;/g).join("\n");
  const store = new Map();
  const toasts = [];
  let moves = 0;
  const ctx = {
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) },
    applySmokeStyleToRig() {},
    playVoxelSfx() {},
    renderPropActionBar() {},
    showToast: (t) => toasts.push(t),
    sendMove: () => { moves++; }
  };
  vm.runInNewContext(
    `${consts}\nlet lastPropActionSig = "";\n${loadFunctionFromSource(gameSrc, /function loadSmokeStyle\(\) \{/)}\n` +
      `let activeSmokeStyle = loadSmokeStyle();\n${loadFunctionFromSource(gameSrc, /function cycleSmokeStyle\(\) \{/)}\n` +
      "this.api = { cycleSmokeStyle, loadSmokeStyle, style: () => activeSmokeStyle };",
    ctx
  );
  assert.equal(ctx.api.style(), "classic", "Nothing saved yet");
  ctx.api.cycleSmokeStyle();
  ctx.api.cycleSmokeStyle();
  ctx.api.cycleSmokeStyle();
  assert.deepEqual(toasts, ["스타일 변경: 슬림 (무료)", "스타일 변경: 전자담배 (무료)", "스타일 변경: 클래식 (무료)"]);
  assert.equal(store.get("yhih_smoke_style_v1"), "classic");
  assert.equal(moves, 3, "Every change is pushed to the other players");
  store.set("yhih_smoke_style_v1", "vape");
  assert.equal(ctx.api.loadSmokeStyle(), "vape");
  store.set("yhih_smoke_style_v1", "cigar");
  assert.equal(ctx.api.loadSmokeStyle(), "classic", "Unknown saved styles fall back");

  assert.match(loadFunctionFromSource(gameSrc, /function sendMove\(/), /smokeStyle: activeSmokeStyle,/);
  assert.match(loadFunctionFromSource(gameSrc, /function joinRoom\(/), /smokeStyle: activeSmokeStyle,/);
  const vending = loadFunctionFromSource(gameSrc, /function getNearbyVendingInteract\(\) \{/);
  assert.match(vending, /pavilionVendingSpot/);
  assert.match(vending, /pr\.typeId !== "vending_machine"/);
  assert.match(gameSrc, /const VENDING_LABEL = "자판기: 흡연 스타일 변경 \(E\)";/);
  assert.match(gameSrc, /else if \(vendingAct\) vendingAct\.run\(\);/);
  assert.match(loadFunctionFromSource(gameSrc, /function renderPropActionBar\(\) \{/), /getNearbyVendingInteract\(\)/);
  assert.match(gameSrc, /applyRemoteSmokeStyle\(entry, p\.smokeStyle\);/);
  assert.match(gameSrc, /applyRemoteSmokeStyle\(createdEntry, p\.smokeStyle\);/);
});

test("YHIH client: pavilion has 18 seats and seats held by remote players are skipped", () => {
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const pavilion = loadFunctionFromSource(propsSrc, /function createSmokingPavilion\(/);
  const benchRows = pavilion.slice(pavilion.indexOf("const benches = ["), pavilion.indexOf("];", pavilion.indexOf("const benches = [")));
  assert.equal((benchRows.match(/\{ x:/g) || []).length, 9, "Nine benches");
  assert.match(pavilion, /\[-0\.4, 0\.4\]\.forEach\(\(off\) => \{\s+seats\.push\(/, "Two seats per bench");
  assert.match(pavilion, /return \{ group: grp, colliders, seats, lights, vendingSpot, ashtrayButts \};/);

  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const remotePlayers = new Map();
  const occupied = vm.runInNewContext(
    `${gameSrc.match(/const SEAT_TAKEN_(?:RADIUS|HEIGHT) = .*;/g).join("\n")}\n` +
      `(${loadFunctionFromSource(gameSrc, /function isSeatOccupiedByRemote\(seat\) \{/)})`,
    { remotePlayers, Math }
  );
  const seat = { x: -26.2, y: 3.54, z: 15.25 };
  assert.equal(occupied(seat), false);
  remotePlayers.set("a", { data: { sitting: false, x: -26.2, y: 3.12, z: 15.25 } });
  assert.equal(occupied(seat), false, "Standing on the spot does not take the seat");
  remotePlayers.set("b", { data: { sitting: true, x: -25.4, y: 3.12, z: 15.25 } });
  assert.equal(occupied(seat), false, "The neighbouring seat, 0.8 m away");
  remotePlayers.set("c", { data: { sitting: true, x: -26.0, y: 3.12, z: 15.4 } });
  assert.equal(occupied(seat), true);
  remotePlayers.set("c", { data: { sitting: true, x: -26.0, y: 9.12, z: 15.4 } });
  assert.equal(occupied(seat), false, "A seat on another floor");

  assert.match(loadFunctionFromSource(gameSrc, /function findNearestSeat\(\) \{/), /if \(isSeatOccupiedByRemote\(s\)\) \{/);
  assert.match(loadFunctionFromSource(gameSrc, /function findPropSeat\(propEntry\) \{/), /if \(isSeatOccupiedByRemote\(seat\)\) \{/);
  const sit = loadFunctionFromSource(gameSrc, /function toggleSit\(\) \{/);
  assert.match(sit, /isSeatOccupiedByRemote\(aimedSeat\)/);
  assert.match(sit, /if \(seatSearchHitTaken\) showToast\("주변 좌석이 모두 사용 중입니다\."\);/);
});

test("YHIH client: 311 directory board, door nameplates, closing-door collision and prop culling", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");

  // Lobby directory board
  const board = loadFunctionFromSource(gameSrc, /function drawLobbyDirectoryBoard\(cv\) \{/);
  for (const text of ["RF 옥상 테라스", "2F 라운지 · 서버코너 · 연구실 201-204", "1F 로비 · 연구실 101-104", "311동 410B", "508동 101호"]) {
    assert.ok(board.includes(text), `Board shows ${text}`);
  }
  assert.match(board, /현재 접속 \$\{onlinePlayerCount\}명/);
  const signs = loadFunctionFromSource(gameSrc, /function refreshRoomSigns\(\) \{/);
  assert.match(signs, /refreshRoomDoorNameplates\(\);\s+refreshLobbyDirectoryBoard\(\);/, "Every room change redraws plates and board");
  assert.match(loadFunctionFromSource(gameSrc, /function updateOnlineCountUI\(\) \{/), /refreshLobbyDirectoryBoard\(\);/, "Join and leave update the count");
  assert.match(gameSrc, /buildWorldProps\(\);\s+buildLabAmenities\(\);/);

  // Nameplates: owner plus roommates, or how to claim an empty room
  const names = vm.runInNewContext(`(${loadFunctionFromSource(gameSrc, /function getRoomOccupantNames\(info\) \{/)})`, {});
  assert.deepEqual([...names(null)], []);
  assert.deepEqual([...names({ owner: "", ownerKey: "" })], []);
  assert.deepEqual([...names({ owner: "앨리스", ownerKey: "alice" })], ["앨리스"], "Older workers send no roommates");
  assert.deepEqual([...names({ owner: "앨리스", ownerKey: "alice", roommates: [{ memberKey: "bob", memberName: "밥" }, { memberKey: "carol" }] })], ["앨리스", "밥", "carol"]);
  const plate = loadFunctionFromSource(gameSrc, /function drawRoomNameplate\(cv, roomId, names\) \{/);
  assert.match(plate, /"비어 있음 · C로 배정"/);
  assert.match(loadFunctionFromSource(gameSrc, /function buildRoomDoors\(\) \{/), /roomNameplates\.set\(r\.id, /);

  // A closing door turns solid only once it is mostly shut
  const blocking = vm.runInNewContext(
    `${gameSrc.match(/const DOOR_BLOCK_OPEN_AMT = .*;/)[0]}\n(${loadFunctionFromSource(gameSrc, /function isDoorBlocking\(d\) \{/)})`,
    {}
  );
  assert.equal(blocking({ isOpen: false, openAmt: 0 }), true);
  assert.equal(blocking({ isOpen: false, openAmt: 0.7 }), false, "Still swinging shut");
  assert.equal(blocking({ isOpen: false, openAmt: 0.39 }), true);
  assert.equal(blocking({ isOpen: true, openAmt: 0 }), false);
  assert.match(loadFunctionFromSource(gameSrc, /function collidesAt\(px, py, pz\) \{/), /if \(!isDoorBlocking\(d\)\) continue;/);

  // Prop culling every 250 ms at 56 m, never for carried, selected, sat-on or lit props
  assert.match(gameSrc, /const PROP_CULL_DIST_SQ = 56 \* 56;/);
  assert.match(gameSrc, /if \(ts - lastPropCullTs >= PROP_CULL_INTERVAL_MS\) \{\s+lastPropCullTs = ts;\s+cullDistantProps\(\);/);
  const mk = (id, x, extra) => ({ id, x, y: 3, z: 0, group: { visible: true }, ...extra });
  const props = [mk("near", 10), mk("far", 80), mk("held", 80), mk("picked", 80), mk("seat", 80), mk("lamp", 80, { light: {} })];
  vm.runInNewContext(
    `${gameSrc.match(/const PROP_CULL_DIST_SQ = .*;/)[0]}\n${loadFunctionFromSource(gameSrc, /function cullDistantProps\(\) \{/)}\ncullDistantProps();`,
    {
      placedProps: props,
      player: { x: 0, y: 3, z: 0 },
      grabbedProp: { id: "held" },
      selectedProp: { id: "picked" },
      sittingSeat: { propId: "seat" }
    }
  );
  assert.deepEqual(props.map((p) => [p.id, p.group.visible]), [
    ["near", true], ["far", false], ["held", true], ["picked", true], ["seat", true], ["lamp", true]
  ]);
});

test("YHIH client: visitor access tiers and the public-space buffer match the worker", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const workerSrc = readRepoFile("workers/yhih-multiplayer/src/index.js");
  assert.match(gameSrc, /const PERSONAL_MIN_XZ = -32;/);
  assert.match(gameSrc, /const PERSONAL_MAX_XZ = 31;/);

  const tierCode = [
    gameSrc.match(/const VISITOR_ACCESS_LEVELS = .*;/)[0],
    gameSrc.match(/const VISITOR_ACCESS_LABELS = .*;/)[0],
    loadFunctionFromSource(gameSrc, /function normalizeVisitorAccess\(access, allowVisitors\) \{/),
    loadFunctionFromSource(gameSrc, /function mergeWorldMeta\(base, incoming\) \{/),
    loadFunctionFromSource(gameSrc, /function canVisitorBuildHere\(\) \{/)
  ].join("\n");
  const ctx = { currentWorldMeta: {}, authState: {} };
  vm.runInNewContext(`${tierCode}\nthis.api = { normalizeVisitorAccess, mergeWorldMeta, canVisitorBuildHere };`, ctx);
  const { mergeWorldMeta, canVisitorBuildHere } = ctx.api;
  const plain = (o) => JSON.parse(JSON.stringify(o));

  assert.deepEqual(plain(mergeWorldMeta({ visitorAccess: "view", allowVisitors: false }, { allowVisitors: true })), { visitorAccess: "all", allowVisitors: true }, "Older servers send only the boolean");
  assert.deepEqual(plain(mergeWorldMeta({ visitorAccess: "all", allowVisitors: true }, { allowVisitors: true, visitorAccess: "members" })), { visitorAccess: "members", allowVisitors: true });
  assert.deepEqual(plain(mergeWorldMeta({ visitorAccess: "members", allowVisitors: true }, { ownerName: "A" })), { visitorAccess: "members", allowVisitors: true, ownerName: "A" }, "Unrelated updates keep the tier");

  const check = (meta, auth) => {
    ctx.currentWorldMeta = meta;
    ctx.authState = auth;
    return canVisitorBuildHere().ok;
  };
  const member = { ghLogin: "bob", isGuest: false };
  const guest = { ghLogin: "", isGuest: true };
  assert.equal(check({ visitorAccess: "view" }, member), false);
  assert.equal(check({ visitorAccess: "members" }, member), true);
  assert.equal(check({ visitorAccess: "members" }, guest), false);
  assert.equal(check({ visitorAccess: "all" }, guest), true);
  assert.equal(check({ allowVisitors: true }, guest), true, "Legacy boolean only");
  for (const sig of [/function canEditAt\(/, /function canEditPropAt\(/]) {
    assert.match(loadFunctionFromSource(gameSrc, sig), /return canVisitorBuildHere\(\);/);
  }

  // Portal toggle cycles the three tiers and sends both fields
  const toggle = gameSrc.slice(gameSrc.indexOf("btnPortalToggleVisitors.addEventListener"), gameSrc.indexOf("if (btnPortalResetMine)"));
  assert.match(toggle, /action: "world_settings",\s+visitorAccess: nextAccess,\s+allowVisitors: nextAllow,/);
  assert.match(toggle, /registerMyPersonalWorld\(currentWorldId, nextAccess\);/);
  assert.match(loadFunctionFromSource(gameSrc, /async function registerMyPersonalWorld\(/), /payload\.allowVisitors = payload\.visitorAccess !== "view";/);
  assert.match(gameSrc, /class="world-access-badge access-\$\{access\}"/);
  assert.match(readRepoFile("your-home-is-here/css/styles.css"), /\.world-access-badge \{/);

  // The client's public-space table is the worker's table
  const rects = (src) => JSON.stringify(vm.runInNewContext(`${src.match(/const PUBLIC_SPACE_RECTS = \[[\s\S]*?\n\s*\];/)[0]}\nPUBLIC_SPACE_RECTS;`, {}));
  assert.equal(rects(gameSrc), rects(workerSrc));
  const canEdit = loadFunctionFromSource(gameSrc, /function canEditAt\(/);
  assert.match(canEdit, /if \(op !== "del" && !adminCanDestroy && isPublicSpaceBuffer\(bx, by, bz\)\) \{/);
});

test("YHIH client: the frame statistics overlay exists only with ?perf=1", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  assert.match(gameSrc, /new URLSearchParams\(window\.location\.search\)\.get\("perf"\) === "1" \? createPerfHud\(\) : null;/);
  assert.equal((gameSrc.match(/createPerfHud\(\)/g) || []).length, 2, "Defined once and called once");
  assert.match(gameSrc, /if \(perfHud\) perfHud\.sample\(ts - lastTs\);/);
  assert.match(gameSrc, /renderer\.render\(scene, camera\);\s+if \(perfHud\) perfHud\.refresh\(ts\);/);
  assert.match(readRepoFile("your-home-is-here/css/styles.css"), /#perf-hud \{[^}]*pointer-events: none;/);

  const el = { setAttribute() {}, textContent: "" };
  const hud = vm.runInNewContext(
    `${gameSrc.match(/const PERF_SAMPLE_FRAMES = .*;|const PERF_REFRESH_MS = .*;/g).join("\n")}\n` +
      `${loadFunctionFromSource(gameSrc, /function createPerfHud\(/)}\ncreatePerfHud();`,
    {
      document: { createElement: () => el },
      gameShell: { appendChild() {} },
      renderer: { info: { render: { calls: 321, triangles: 45678 } } },
      loadedChunks: { size: 49 },
      fxSystem: { getActiveCount: () => 7 }
    }
  );
  assert.equal(el.id, "perf-hud");
  for (let i = 0; i < 30; i++) hud.sample(500); // pushed out by the next 120 frames
  for (let i = 0; i < 108; i++) hud.sample(10);
  for (let i = 0; i < 12; i++) hud.sample(50);
  hud.sample(5000);
  hud.refresh(400);
  assert.equal(el.textContent, "", "Nothing is written before the refresh interval");
  hud.refresh(600);
  assert.equal(el.textContent, "FPS 71.4\nP95 50.0 ms\nCALLS 321\nTRIS 45678\nCHUNKS 49\nFX 7");
});

const ARCHITECTURAL_BLOCK_IDS = [
  "exposed_concrete", "polished_concrete", "aluminum_panel", "wall_slate_blue", "wall_teal",
  "tile_white", "tile_gray", "tile_black", "terrazzo", "lab_epoxy", "oak_floor",
  "frosted_glass", "steel_grating", "led_panel", "acoustic_ceiling",
  "asphalt", "road_line_h", "road_line_v"
];
const HIDDEN_LEGACY_BLOCK_IDS = [
  "dirt", "sand", "moss_stone", "wood", "planks", "terracotta", "gold_block", "copper_block",
  "lantern", "door_block", "bookshelf", "ore_iron", "ore_lithium", "ore_gold"
];

test("YHIH worker: every palette block is accepted and members build on the rooftop without a permit", async () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const blocksSrc = gameSrc.slice(gameSrc.indexOf("const BLOCKS = ["));
  const clientIds = [...blocksSrc.slice(0, blocksSrc.indexOf("];")).matchAll(/\{ id: "([a-z_]+)"/g)].map((m) => m[1]);
  const workerSrc = readRepoFile("workers/yhih-multiplayer/src/index.js");
  const allowedSrc = workerSrc.match(/const ALLOWED_BLOCKS = new Set\(\[([\s\S]*?)\]\)/)[1];
  const allowed = new Set([...allowedSrc.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));
  for (const id of [...clientIds, ...ARCHITECTURAL_BLOCK_IDS, ...HIDDEN_LEGACY_BLOCK_IDS]) {
    assert.ok(allowed.has(id), `${id} must be accepted by the worker`);
  }
  assert.doesNotMatch(workerSrc, /hasRooftopAccess|rooftopUnlocked/);

  const { act, query, cell } = await openWorldRoom();
  const ids = [...ARCHITECTURAL_BLOCK_IDS, ...HIDDEN_LEGACY_BLOCK_IDS];
  for (let i = 0; i < ids.length; i++) {
    assert.equal((await act(ALICE, setBlock(20 + i, 5, 31, ids[i]))).status, 200, `${ids[i]} can be placed`);
  }
  assert.equal(cell("37,5,31").block_id, ids[17]);
  assert.equal((await act(ALICE, setBlock(20, 6, 31, "diamond_block"))).status, 400);

  // 299 rooftop blocks already placed by Dave; no permit is ever bought.
  query(
    `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 298)
     INSERT INTO diff_add (k, block_id, author_key) SELECT ((i % 30) - 15) || ',20,' || ((i / 30) - 5), 'stone', 'dave' FROM n`
  );
  const DAVE = memberAuth("dave");
  assert.equal((await act(DAVE, setBlock(0, 22, 0, "led_panel"))).status, 200, "The 300th rooftop block needs no permit");
  assert.equal((await act(DAVE, setBlock(1, 22, 0, "glass"))).status, 403, "Rooftop cap of 300");
  assert.equal(cell("0,22,0").author_key, "dave");
});

test("YHIH guests keep furniture in their own personal world and manage only their own pieces", async () => {
  const OTHER_GUEST = visitorAuth("gzz9");
  const home = await openWorldRoom({ worldId: "home-gabc123", ownerKey: "gabc123", ownerName: "Visitor", allowVisitors: true });

  const placed = await home.act(VISITOR, putProp("p_screen", "samtanbyme", 2, 2, 2));
  assert.equal(placed.status, 200, "A guest furnishes the personal world it owns");
  assert.equal(placed.body.prop.ownerKey, "gabc123");
  const meta = { screenTitle: "공지", screenText: "세미나 3시", screenImage: "" };
  assert.equal((await home.act(VISITOR, putProp("p_screen", "samtanbyme", 2, 2, 2, { meta }))).status, 200);
  assert.match(home.query("SELECT meta_json FROM props WHERE id = 'p_screen'")[0].meta_json, /세미나 3시/);

  assert.equal((await home.act(OTHER_GUEST, putProp("p_visit", "sofa", 4, 2, 2))).status, 200, "allowVisitors lets visitors furnish");
  assert.equal((await home.act(OTHER_GUEST, putProp("p_screen", "samtanbyme", 3, 2, 2))).status, 403);
  assert.equal((await home.act(OTHER_GUEST, { action: "prop_del", id: "p_screen" })).status, 403, "Visitors cannot delete the owner's prop");
  assert.equal((await home.act(OTHER_GUEST, putProp("p_visit", "sofa", 5, 2, 2))).status, 200, "Visitors move their own prop");
  assert.equal((await home.act(VISITOR, { action: "prop_del", id: "p_visit" })).status, 200, "The owner tidies the world");
  assert.equal((await home.act(VISITOR, { action: "prop_del", id: "p_screen" })).status, 200);
  assert.equal(home.count("props"), 0);

  const closed = await openWorldRoom({ worldId: "home-gabc123", ownerKey: "gabc123", ownerName: "Visitor", allowVisitors: false });
  assert.equal((await closed.act(OTHER_GUEST, putProp("p_x", "sofa", 4, 2, 2))).status, 403);

  const main = await openWorldRoom();
  assert.equal((await main.act(VISITOR, putProp("p_main", "sofa", 40, 2, 40))).status, 403, "Guests do not furnish the shared campus");
  assert.equal((await main.act(ALICE, putProp("p_main", "sofa", 40, 2, 40))).status, 200);
  assert.equal((await main.act(VISITOR, putProp("p_main", "sofa", 41, 2, 40))).status, 403);
  assert.equal((await main.act(VISITOR, { action: "prop_del", id: "p_main" })).status, 403);

  assert.equal((await main.act(ALICE, { action: "coin_send", targetCid: "x", amount: 10 })).status, 410);
  assert.equal((await main.act(ALICE, { action: "unique_buy", typeId: "rgb_desk" })).status, 410);
  assert.equal(main.count("world_uniques"), 0, "Retired purchases store nothing");
});

test("YHIH client palette: hidden legacy blocks, architectural blocks and the 11-slot hotbar", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const coreSrc = readRepoFile("your-home-is-here/js/engine/yhih_core.js");
  const start = gameSrc.indexOf("const BLOCKS = [");
  const transparentSig = gameSrc.indexOf("function isTransparentBlock(id) {");
  const end = transparentSig + loadFunctionFromSource(gameSrc, /function isTransparentBlock\(id\) \{/).length;
  const sandbox = {};
  vm.runInNewContext(
    `${gameSrc.slice(start, end)}\nthis.out = { BLOCKS, BLOCK_CATEGORIES, HOTBAR_BLOCKS, isLightBlock, isTransparentBlock };`,
    sandbox
  );
  const { BLOCKS, BLOCK_CATEGORIES, HOTBAR_BLOCKS, isLightBlock, isTransparentBlock } = sandbox.out;

  const hidden = Array.from(BLOCKS.filter((b) => b.hiddenInInventory).map((b) => b.id));
  assert.deepEqual(hidden.slice().sort(), HIDDEN_LEGACY_BLOCK_IDS.slice().sort());
  const visible = BLOCKS.filter((b) => !b.hiddenInInventory);
  const catIds = new Set(BLOCK_CATEGORIES.map((c) => c.id));
  for (const b of visible) assert.ok(catIds.has(b.cat), `${b.id} needs a palette category`);
  for (const id of ARCHITECTURAL_BLOCK_IDS) {
    assert.ok(visible.some((b) => b.id === id), `${id} is in the palette`);
    const preset = id === "asphalt" ? "asphalt_plain" : id;
    assert.match(gameSrc, new RegExp(`textures\\.${id} = makePbrOrFallback\\("${preset}"`));
    assert.match(gameSrc, new RegExp(`\\n    ${id}: makeMat\\(textures\\.${id},`));
    assert.ok(coreSrc.includes(`id === "${preset}"`), `${preset} has a PBR preset`);
  }

  assert.deepEqual(Array.from(HOTBAR_BLOCKS.map((b) => b.id)), [
    "hand", "pebble", "gun", "exposed_concrete", "plaster", "glass", "aluminum_panel",
    "oak_floor", "tile_gray", "led_panel", "stairs"
  ]);
  assert.equal("creativeOnly" in HOTBAR_BLOCKS[2], false, "The gun works for everyone");

  assert.equal(isLightBlock("led_panel"), true);
  assert.equal(isLightBlock("lantern"), true, "Saved lanterns keep their light");
  assert.equal(isLightBlock("glass"), false);
  for (const id of ["glass", "frosted_glass", "steel_grating"]) assert.equal(isTransparentBlock(id), true, id);
  for (const id of ["exposed_concrete", "led_panel", "not_a_block"]) assert.equal(isTransparentBlock(id), false, id);
});

test("YHIH client: PvP is opt-in, patch notes open once per release and furniture taps select", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const yhihHtml = readRepoFile("your-home-is-here/index.html");

  // PvP: off by default, and every hit path is gated.
  assert.match(gameSrc, /let pvpEnabled = false;/);
  assert.match(yhihHtml, /id="btn-hud-pvp"[^>]*>PvP: OFF</);
  assert.match(loadFunctionFromSource(gameSrc, /function damagePlayer\(/), /^function damagePlayer\([^)]*\) \{\s+if \(!isPlaying \|\| !pvpEnabled\) return;/);
  for (const sig of [/function fireCreativeGun\(/, /function updateCombatProjectiles\(/]) {
    const body = loadFunctionFromSource(gameSrc, sig);
    assert.match(body, /if \(pvpEnabled\) \{\s+postAction\(\{\s+action: "player_attack"/);
    assert.equal((body.match(/action: "player_attack"/g) || []).length, 1);
  }
  assert.match(loadFunctionFromSource(gameSrc, /function tryAttackRemotePlayer\(/), /if \(!pvpEnabled \|\|/);
  assert.equal((gameSrc.match(/action: "player_attack"/g) || []).length, 3);

  // Patch notes: auto-open only when the stored release differs; closing records it.
  const patchFns = ["maybeShowPatchNotes", "dismissPatchNotes"]
    .map((name) => loadFunctionFromSource(gameSrc, new RegExp(`function ${name}\\(\\) \\{`)))
    .join("\n");
  const runPatch = (stored) => {
    const store = new Map(stored === null ? [] : [["yhih_patch_notes_seen_ver", stored]]);
    const modal = { hidden: true, classList: { remove() { modal.hidden = false; }, add() { modal.hidden = true; } } };
    const ctx = {
      CLIENT_VERSION: "0.5.5",
      PATCH_SEEN_KEY: "yhih_patch_notes_seen_ver",
      patchNotesModal: modal,
      document: { getElementById: () => null },
      localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) }
    };
    vm.runInNewContext(`${patchFns}\nmaybeShowPatchNotes();`, ctx);
    const shown = !modal.hidden;
    vm.runInNewContext(`${patchFns}\ndismissPatchNotes();`, ctx);
    return { shown, closed: modal.hidden, saved: store.get("yhih_patch_notes_seen_ver") };
  };
  assert.deepEqual(runPatch(null), { shown: true, closed: true, saved: "0.5.5" });
  assert.deepEqual(runPatch("0.5.4"), { shown: true, closed: true, saved: "0.5.5" });
  assert.equal(runPatch("0.5.5").shown, false, "Already seen this release");
  assert.match(yhihHtml, /id="btn-open-patch-notes"/);

  // The coin economy is gone from the client.
  for (const stale of [/\/api\/econ/, /econState/, /id="hud-coins"/, /id="shop-modal"/, /id="work-modal"/, /btn-gamemode/]) {
    assert.doesNotMatch(`${gameSrc}\n${yhihHtml}`, stale);
  }

  // Furniture menu: seven categories, no prices, trophy only for the admin.
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const categories = JSON.parse(propsSrc.match(/const PROP_CATEGORIES = (\[[^\]]*\]);/)[1]);
  assert.equal(categories.length, 7);
  const catalog = propsSrc.slice(propsSrc.indexOf("const PROP_CATALOG = ["));
  const catalogSrc = catalog.slice(0, catalog.indexOf("];"));
  assert.doesNotMatch(catalogSrc, /price:/);
  for (const m of catalogSrc.matchAll(/cat: "([^"]+)"/g)) assert.ok(categories.includes(m[1]), m[1]);

  const renderPropMenuSrc = loadFunctionFromSource(gameSrc, /function renderPropMenu\(\) \{/);
  const menuNames = (isHuiyeol) => {
    const makeEl = () => ({ children: [], appendChild(c) { this.children.push(c); }, addEventListener() {} });
    const grid = makeEl();
    vm.runInNewContext(`${renderPropMenuSrc}\nrenderPropMenu();`, {
      propMenuGrid: grid,
      authState: { isHuiyeol },
      document: { createElement: makeEl },
      spawnPropPreview() {},
      window: {
        YHIHProps: {
          PROP_CATEGORIES: categories,
          PROP_CATALOG: [
            { id: "sofa", name: "2인 소파", cat: "좌석" },
            { id: "nature_trophy", name: "Nature 트로피", cat: "기념·장식" }
          ]
        }
      }
    });
    return grid.children.filter((c) => c.className === "prop-card").map((c) => c.children[0].textContent);
  };
  assert.deepEqual(menuNames(false), ["2인 소파"]);
  assert.deepEqual(menuNames(true), ["2인 소파", "Nature 트로피"]);

  // Mobile tap-to-select uses the camera ray and never deletes on a long press.
  assert.match(gameSrc, /const TAP_SELECT_MAX_MS = 260;/);
  assert.match(gameSrc, /const TAP_SELECT_MAX_MOVE_PX = 12;/);
  assert.match(gameSrc, /const TAP_SELECT_REACH = 7\.5;/);
  assert.match(loadFunctionFromSource(gameSrc, /function selectPropAtScreenPoint\(/), /raycaster\.setFromCamera\(tapNdc, camera\);/);

  // Guests sync props in personal worlds; no blanket guest return remains.
  const sendSrc = loadFunctionFromSource(gameSrc, /function sendPropUpsert\(/);
  assert.match(sendSrc, /^function sendPropUpsert\([^)]*\) \{\s+if \(!canSyncPropEdits\(\)\) return;/);
  assert.doesNotMatch(sendSrc, /authState\.isGuest/);
  const canSync = (isGuest, personal) => vm.runInNewContext(
    `(${loadFunctionFromSource(gameSrc, /function canSyncPropEdits\(\) \{/)})()`,
    { authState: { isGuest }, isPersonalWorld: () => personal }
  );
  assert.equal(canSync(false, false), true);
  assert.equal(canSync(true, true), true);
  assert.equal(canSync(true, false), false);
});

test("YHIH worker: prop_images deduplicates screen images, shrinks meta_json, serves /api/prop-image, and prunes on delete", async () => {
  const { room, act, query, count } = await openWorldRoom();
  const sampleImg = `data:image/png;base64,${"A".repeat(4000)}`;
  const meta = { screenTitle: "Poster", screenText: "Summary", screenImage: sampleImg };

  const r1 = await act(ALICE, putProp("p_img1", "samtanbyme", 30, 3, 40, { meta }));
  const r2 = await act(ALICE, putProp("p_img2", "samtanbyme", 32, 3, 40, { meta }));
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  const hash1 = r1.body.prop.meta.screenImageHash;
  const hash2 = r2.body.prop.meta.screenImageHash;
  assert.match(hash1, /^img_\d+_[0-9a-f]{32}$/);
  assert.equal(hash1, hash2, "Identical images share one content hash");
  assert.equal(count("prop_images"), 1, "Deduplicated into a single prop_images row");

  // Updating text while image is still lazy-loading preserves screenImageHash without wiping prop_images.
  const textOnly = await act(ALICE, putProp("p_img1", "samtanbyme", 30, 3, 40, {
    meta: { screenTitle: "Updated", screenText: "New body", screenImage: "", screenImageHash: hash1 }
  }));
  assert.equal(textOnly.status, 200);
  assert.equal(textOnly.body.prop.meta.screenImageHash, hash1, "Text-only edit preserves existing image hash");
  assert.equal(count("prop_images"), 1);

  const storedMeta = query("SELECT meta_json FROM props WHERE id = 'p_img1'")[0].meta_json;
  assert.ok(storedMeta.length < 300, "props.meta_json stores only the compact hash, not the base64 blob");
  assert.ok(!storedMeta.includes("data:image/png"));

  // Legacy init hydrates screenImage; imgRef=1 init omits the inline base64 blob.
  const fullInit = room.buildInitPayload(undefined, { omitInlineImages: false });
  const refInit = room.buildInitPayload(undefined, { omitInlineImages: true });
  assert.equal(fullInit.props.find((p) => p.id === "p_img1").meta.screenImage, sampleImg);
  assert.equal(refInit.props.find((p) => p.id === "p_img1").meta.screenImage, "");
  assert.equal(refInit.props.find((p) => p.id === "p_img1").meta.screenImageHash, hash1);

  // /api/prop-image serves the cached image with immutable headers and 404s unknown hashes.
  const fetchRes = await room.fetch(new Request(`https://worker/api/prop-image?hash=${hash1}`));
  assert.equal(fetchRes.status, 200);
  assert.match(fetchRes.headers.get("Cache-Control") || "", /immutable/);
  assert.equal((await fetchRes.json()).data, sampleImg);
  assert.equal((await room.fetch(new Request("https://worker/api/prop-image?hash=bad"))).status, 400);
  assert.equal((await room.fetch(new Request("https://worker/api/prop-image?hash=img_1_0000000000000000"))).status, 404);

  // Deleting one prop keeps the shared image; deleting the last reference prunes prop_images.
  assert.equal((await act(ALICE, { action: "prop_del", id: "p_img1" })).status, 200);
  assert.equal(count("prop_images"), 1);
  assert.equal((await act(ALICE, { action: "prop_del", id: "p_img2" })).status, 200);
  assert.equal(count("prop_images"), 0);
});

test("YHIH worker: smoke_end increments daily KST ashtray count, enforces rate limit, and resets on KST date change", async () => {
  const { room, events } = await openWorldRoom();
  let current = { cid: "ashtray_alice", authKind: "github", verifiedGhLogin: "alice", verifiedName: "Alice", verifiedOwnerKey: "alice", player: null };
  const ws = { readyState: 1, deserializeAttachment: () => current, serializeAttachment: (n) => { current = n; }, send: () => {} };
  const smokeEnd = () => room.handleAction({ action: "smoke_end" }, ws);
  assert.equal((await smokeEnd()).status, 403, "Must be joined first");

  assert.equal((await room.handleAction({ action: "join", name: "Alice" }, ws)).status, 200);
  for (let i = 1; i <= 3; i++) {
    const res = await smokeEnd();
    assert.equal(res.status, 200);
    assert.equal(res.body.ashtray.count, i);
  }
  assert.equal(events.filter((e) => e.type === "smoke_end").length, 3);
  assert.equal((await smokeEnd()).status, 429, "Rate limited after 3 per minute");
  assert.equal(room.buildInitPayload().ashtray.count, 3);

  // Simulate previous KST date in meta table -> snapshot automatically resets to 0.
  room.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('ashtray_date', '2000-01-01')");
  assert.equal(room.getAshtraySnapshot().count, 0);
});

test("YHIH worker: guestbook enforces joined auth, 200-char trim, rate limit, and author/owner/admin-only delete", async () => {
  const { room, events } = await openWorldRoom();
  const makeSock = (base) => {
    let cur = { cid: `sock_${base.verifiedOwnerKey}`, ...base, player: null };
    return { readyState: 1, deserializeAttachment: () => cur, serializeAttachment: (n) => { cur = n; }, send: () => {} };
  };
  const wsAlice = makeSock(ALICE);
  const wsBob = makeSock(BOB);
  const wsAdmin = makeSock(ADMIN);

  assert.equal((await room.handleAction({ action: "guestbook_add", message: "hello" }, wsAlice)).status, 403);
  assert.equal((await room.handleAction({ action: "join", name: "Alice" }, wsAlice)).status, 200);
  assert.equal((await room.handleAction({ action: "join", name: "Bob" }, wsBob)).status, 200);
  assert.equal((await room.handleAction({ action: "join", name: "Huiyeol" }, wsAdmin)).status, 200);

  assert.equal((await room.handleAction({ action: "guestbook_add", message: "   " }, wsAlice)).status, 400);
  const longMsg = "x".repeat(260);
  const added = await room.handleAction({ action: "guestbook_add", message: longMsg }, wsAlice);
  assert.equal(added.status, 200);
  assert.equal(added.body.entry.message.length, 200);
  const entryId = added.body.entry.id;
  assert.equal(events.at(-1).type, "guestbook_update");

  // Rate limit: 3 per minute
  assert.equal((await room.handleAction({ action: "guestbook_add", message: "second" }, wsAlice)).status, 200);
  assert.equal((await room.handleAction({ action: "guestbook_add", message: "third" }, wsAlice)).status, 200);
  assert.equal((await room.handleAction({ action: "guestbook_add", message: "fourth" }, wsAlice)).status, 429);

  // Unauthenticated GET /api/guestbook route is removed; guestbook arrives via init payload instead.
  const listRes = await room.fetch(new Request("https://worker/api/guestbook?limit=10"));
  assert.equal(listRes.status, 404);
  assert.equal(room.buildInitPayload().guestbook.length, 3);

  // Another member cannot delete Alice's entry; Alice and Admin can.
  assert.equal((await room.handleAction({ action: "guestbook_del", id: entryId }, wsBob)).status, 403);
  assert.equal((await room.handleAction({ action: "guestbook_del", id: "" }, wsAlice)).status, 400);
  assert.equal((await room.handleAction({ action: "guestbook_del", id: 99999 }, wsAlice)).status, 404);
  assert.equal((await room.handleAction({ action: "guestbook_del", id: entryId }, wsAlice)).status, 200);
  assert.equal(events.at(-1).type, "guestbook_delete");

  const bobPost = await room.handleAction({ action: "guestbook_add", message: "from bob" }, wsBob);
  assert.equal((await room.handleAction({ action: "guestbook_del", id: bobPost.body.entry.id }, wsAdmin)).status, 200);

  // Personal-world owner can delete a visitor's guestbook entry, and snapshots preserve guestbook entries.
  const home = await openWorldRoom({ worldId: "home-alice", ownerKey: "alice", ownerName: "Alice", allowVisitors: true });
  const wsHomeOwner = makeSock(ALICE);
  const wsHomeVisitor = makeSock(VISITOR);
  assert.equal((await home.room.handleAction({ action: "join", name: "Alice" }, wsHomeOwner)).status, 200);
  assert.equal((await home.room.handleAction({ action: "join", name: "Visitor" }, wsHomeVisitor)).status, 200);
  const visEntry = await home.room.handleAction({ action: "guestbook_add", message: "nice room" }, wsHomeVisitor);
  assert.equal(visEntry.status, 200);
  const snapId = home.room.saveWorldSnapshot("alice", "before-del");
  assert.equal((await home.room.handleAction({ action: "guestbook_del", id: visEntry.body.entry.id }, wsHomeOwner)).status, 200);
  assert.equal(home.room.buildInitPayload().guestbook.length, 0);
  const loadedPayload = home.room.readWorldSnapshot(snapId);
  assert.ok(loadedPayload && Array.isArray(loadedPayload.guestbook));
  home.room.applyWorldSnapshot(loadedPayload);
  assert.equal(home.room.buildInitPayload().guestbook.length, 1, "Snapshot restores guestbook entries");
});

test("YHIH client: schedule boards stay locked for non-members and link lab publications from content/publications.json", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const fetchSrc = loadFunctionFromSource(gameSrc, /async function fetchLabScheduleIfMember\(/);
  assert.match(fetchSrc, /const ghLogin = !authState\.isGuest \? String\(authState\.ghLogin \|\| ""\)\.trim\(\) : "";/);
  assert.match(fetchSrc, /if \(!ghLogin( \|\| OFFLINE_DEV_PREVIEW)?\) \{/);
  assert.match(fetchSrc, /\/calendar/);
  assert.doesNotMatch(fetchSrc, /\/board/, "Schedule boards never pull suggestion board posts");
  assert.doesNotMatch(fetchSrc, /credentials\s*:/, "Calendar fetch omits credentials:include to match dilab-oauth CORS");
  assert.match(fetchSrc, /if \(authState\.isGuest \|\| authState\.ghLogin !== ghLogin\) return;/);

  const pubPayload = JSON.parse(readRepoFile("content/publications.json"));
  const getPubs = vm.runInNewContext(
    `(${loadFunctionFromSource(gameSrc, /function getRecentLabPublications\(/)})`,
    { window: { LAB_DATA: pubPayload } }
  );
  const recent = getPubs(6);
  assert.equal(recent.length, 6);
  assert.ok(recent[0].title && recent[0].journal);

  assert.match(gameSrc, /buildSmokingScheduleBoard\(\);/);
  assert.match(gameSrc, /buildSeminarScreenTwoF\(\);/);
  assert.match(gameSrc, /buildPosterHallOneF\(\);/);
});

test("YHIH client: shared ashtray butts, guestbook modal, since-last-visit card, and imgRef lazy hydration", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const yhihHtml = readRepoFile("your-home-is-here/index.html");

  assert.match(propsSrc, /return \{ group: grp, colliders, seats, lights, vendingSpot, ashtrayButts \};/);
  assert.match(gameSrc, /action: "smoke_end"/);
  assert.match(gameSrc, /msg\.type === "smoke_end" && msg\.ashtray/);
  assert.match(gameSrc, /msg\.type === "guestbook_update"/);
  assert.match(gameSrc, /msg\.type === "guestbook_delete"/);
  assert.match(gameSrc, /&imgRef=1/);
  assert.match(gameSrc, /\/api\/prop-image\?world=/);
  assert.match(gameSrc, /yhih_last_visit_ms_/);
  assert.doesNotMatch(gameSrc, /setToolsMenuOpen/, "HUD guestbook button must not call nonexistent setToolsMenuOpen");
  assert.match(gameSrc, /if \(btnHudGuestbook\) \{\s+btnHudGuestbook\.addEventListener\("click", \(\) => \{\s+btnHudGuestbook\.blur\(\);\s+openGuestbookModal\(\);/);
  assert.match(gameSrc, /if \(!activeSamtanImgTouched && !nextMeta\.screenImage && activeSamtanImgHash\) \{/);
  for (const id of ["since-visit-card", "guestbook-modal", "info-board-modal", "btn-hud-guestbook"]) {
    assert.ok(yhihHtml.includes(`id="${id}"`), `Missing DOM element #${id}`);
  }
});

function createPixelCanvasFactory() {
  return () => {
    let w = 0;
    let h = 0;
    let buf = new Uint8ClampedArray(0);
    const ensure = () => {
      if (buf.length !== w * h * 4) buf = new Uint8ClampedArray(w * h * 4);
    };
    const cv = {
      get width() { return w; },
      set width(v) { w = v | 0; ensure(); },
      get height() { return h; },
      set height(v) { h = v | 0; ensure(); },
      getContext() {
        return {
          fillStyle: "#000",
          strokeStyle: "#000",
          lineWidth: 1,
          font: "",
          textAlign: "left",
          textBaseline: "top",
          createImageData: (cw, ch) => ({ width: cw, height: ch, data: new Uint8ClampedArray(cw * ch * 4) }),
          putImageData: (im) => { buf = new Uint8ClampedArray(im.data); },
          getImageData: (x, y, cw, ch) => ({ width: cw, height: ch, data: new Uint8ClampedArray(buf) }),
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
          clearRect() {},
          fillRect() {},
          strokeRect() {},
          fillText() {},
          measureText: (s) => ({ width: String(s || "").length * 10 }),
          beginPath() {},
          moveTo() {},
          lineTo() {},
          arc() {},
          arcTo() {},
          closePath() {},
          fill() {},
          stroke() {},
          save() {},
          restore() {},
          translate() {},
          rotate() {},
          clip() {},
          drawImage() {}
        };
      }
    };
    return cv;
  };
}

function loadThreeWithCoreAndProps(opts = {}) {
  const makeCanvas = createPixelCanvasFactory();
  const store = new Map(Object.entries(opts.storage || {}));
  const isTouch = Boolean(opts.isTouch);
  const win = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: (q) => ({
      matches: q.includes("pointer: coarse") ? isTouch : q.includes("any-pointer: fine") ? !isTouch : false
    })
  };
  const ctx = {
    window: win,
    self: win,
    document: { createElement: (tag) => (tag === "canvas" ? makeCanvas() : {}) },
    Image: class MockImage { set src(v) { this._src = v; } },
    FileReader: class MockFileReader {},
    Math,
    Float32Array,
    Uint8ClampedArray,
    Int32Array,
    Uint16Array,
    Uint32Array,
    ArrayBuffer,
    Map,
    Set,
    console
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(readRepoFile("js/three.min.js"), ctx);
  win.THREE = ctx.THREE;
  vm.runInNewContext(readRepoFile("your-home-is-here/js/engine/yhih_core.js"), ctx);
  if (opts.withProps) {
    vm.runInNewContext(readRepoFile("your-home-is-here/js/props.js"), ctx);
  }
  return { THREE: ctx.THREE, core: win.YHIHCore, props: win.YHIHProps, store };
}

test("YHIH core: 32px pixel-aligned PBR, 4-step quantized 35-deg normals, selective maps, and Clean/Shader presets", () => {
  const { THREE, core } = loadThreeWithCoreAndProps({ isTouch: false });

  // Desktop defaults to Shader ("high"); mobile touch-only defaults to Clean ("low").
  assert.equal(core.getGraphicsQuality(), "high");
  const mobile = loadThreeWithCoreAndProps({ isTouch: true });
  assert.equal(mobile.core.getGraphicsQuality(), "low");
  const mobileOverride = loadThreeWithCoreAndProps({ isTouch: true, storage: { yhih_gfx_quality_v1: "high" } });
  assert.equal(mobileOverride.core.getGraphicsQuality(), "high");

  // Full G-B block: brick -> 32x32 Nearest-filtered albedo, normal (<= 35 deg), roughness.
  const brick = core.getPbrTextureSet("brick");
  assert.equal(brick.texSize, 32);
  assert.equal(brick.pixelAligned, true);
  assert.equal(brick.map.magFilter, THREE.NearestFilter);
  assert.ok(brick.normalMap && brick.normalMap.magFilter === THREE.NearestFilter);
  assert.ok(brick.roughnessMap && brick.roughnessMap.magFilter === THREE.NearestFilter);
  const normPx = brick.normalMap.image.getContext("2d").getImageData(0, 0, 32, 32).data;
  const minNz = Math.cos((35.5 * Math.PI) / 180);
  let tiltedCount = 0;
  for (let i = 0; i < 32 * 32; i++) {
    const nx = (normPx[i * 4] / 255) * 2 - 1;
    const ny = (normPx[i * 4 + 1] / 255) * 2 - 1;
    const nz = (normPx[i * 4 + 2] / 255) * 2 - 1;
    assert.ok(nz >= minNz - 0.02, `Brick normal tilt exceeded 35 deg (nz=${nz.toFixed(3)})`);
    if (Math.hypot(nx, ny) > 0.05) tiltedCount++;
  }
  assert.ok(tiltedCount > 0, "Mortar seams should still produce tilted edge normals");

  // Albedo-only matte presets have neither normalMap nor roughnessMap, and tiled clones never throw.
  for (const id of ["grass", "plaster", "carpet_teal", "wall_teal"]) {
    const s = core.getPbrTextureSet(id);
    assert.equal(s.texSize, 32, id);
    assert.equal(s.normalMap, null, `${id} should be albedo-only`);
    assert.equal(s.roughnessMap, null, `${id} should omit roughnessMap`);
  }
  const tiledPlaster = core.createPbrMaterial("plaster", { repU: 3, repV: 2, unique: true });
  assert.equal(tiledPlaster.normalMap, null);
  assert.equal(tiledPlaster.roughnessMap, null);
  assert.ok(tiledPlaster.roughness < 1.0 && tiledPlaster.roughness >= 0.8, "Albedo-only roughness stays at scalar fallback");

  // Polished / metallic presets omit normalMap while keeping roughnessMap and envMapIntensity.
  for (const id of ["marble", "brushed_steel", "aluminum_panel", "steel_grating"]) {
    const s = core.getPbrTextureSet(id);
    assert.equal(s.texSize, 32, id);
    assert.equal(s.normalMap, null, `${id} omits normalMap`);
    assert.ok(s.roughnessMap !== null, `${id} keeps roughnessMap`);
  }
  // Cutout alpha preservation for steel_grating after 4x4 downsampling (source ~26% solid -> stays 20-45% solid).
  const gratePx = core.getPbrTextureSet("steel_grating").canvas.getContext("2d").getImageData(0, 0, 32, 32).data;
  let opaque = 0;
  let transparent = 0;
  for (let i = 0; i < 32 * 32; i++) {
    if (gratePx[i * 4 + 3] >= 128) opaque++;
    else transparent++;
  }
  const solidRatio = opaque / (32 * 32);
  assert.ok(solidRatio >= 0.20 && solidRatio <= 0.45, `steel_grating solid ratio=${solidRatio.toFixed(3)} should stay near 26% source`);

  // Race track asphalt stays 256px smooth for race.js.
  const track = core.getPbrTextureSet("asphalt");
  assert.equal(track.texSize, 256);
  assert.equal(track.pixelAligned, false);
});

test("YHIH props: geometry merging (<=3 draw calls, triangle budget), shared GPU geo safety, and emissive-only floor_lamp", () => {
  const { THREE, props } = loadThreeWithCoreAndProps({ withProps: true });
  assert.equal(props.PROP_CATALOG.length, 37, "37 catalog props");

  const HIGH_TRI_BUDGET_IDS = new Set([
    "vending_machine", "arcade_machine", "rgb_desk", "nature_trophy",
    "sofa", "glow_aquarium", "conference_table", "lab_bench", "office_chair", "bookcase", "potted_plant", "modern_planter"
  ]);

  for (const def of props.PROP_CATALOG) {
    const built = props.createCatalogProp(def.id);
    assert.ok(built && built.group, `${def.id} failed to build`);
    assert.equal(built.light, null, `${def.id} must not spawn a WebGL PointLight`);

    let pointLights = 0;
    const bodyMeshes = [];
    let totalTris = 0;
    const bbox = new THREE.Box3();
    built.group.updateMatrixWorld(true);
    built.group.traverse((obj) => {
      if (obj.isPointLight) pointLights++;
      if (obj.isMesh && !(obj.userData && obj.userData.isBlobShadow)) {
        bodyMeshes.push(obj);
        const geo = obj.geometry;
        const tris = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
        totalTris += tris;
        bbox.expandByObject(obj);
      }
    });
    assert.equal(pointLights, 0, `${def.id} must contain zero PointLights`);
    assert.ok(bodyMeshes.length >= 1 && bodyMeshes.length <= 3, `${def.id} draw calls=${bodyMeshes.length} (budget <= 3)`);
    const triLimit = HIGH_TRI_BUDGET_IDS.has(def.id) ? 1500 : 800;
    assert.ok(totalTris > 0 && totalTris <= triLimit, `${def.id} tris=${totalTris} (budget <= ${triLimit})`);
    assert.ok(bbox.min.y >= -0.06, `${def.id} sinks below floor (minY=${bbox.min.y.toFixed(3)})`);
    assert.ok(
      bbox.max.y <= def.height + 0.025 &&
      Math.max(-bbox.min.x, bbox.max.x) <= def.halfX + 0.07 &&
      Math.max(-bbox.min.z, bbox.max.z) <= def.halfZ + 0.07,
      `${def.id} geometry exceeds catalog bounds (bbox X=[${bbox.min.x.toFixed(2)},${bbox.max.x.toFixed(2)}] Z=[${bbox.min.z.toFixed(2)},${bbox.max.z.toFixed(2)}] Y<=${bbox.max.y.toFixed(2)} vs halfX=${def.halfX} halfZ=${def.halfZ} H=${def.height})`
    );
  }

  // Merged normals stay unit-length after non-uniform scale/rotation (beanbag), and seatHeight matches visible cushion top.
  const bb = props.createCatalogProp("beanbag");
  const bbMeshes = bb.group.children.filter((m) => m.isMesh && !m.userData.isBlobShadow);
  assert.equal(bbMeshes.length, 2, "Beanbag keeps both base fabric and visible seat cushion materials");
  assert.equal(bb.def.seatHeight, 0.45);
  for (const m of bbMeshes) {
    const nArr = m.geometry.attributes.normal.array;
    for (let i = 0; i < nArr.length; i += 3) {
      const len = Math.hypot(nArr[i], nArr[i + 1], nArr[i + 2]);
      assert.ok(Math.abs(len - 1) < 0.02, `Merged beanbag normal must stay unit-length (got ${len.toFixed(4)})`);
    }
  }

  // Smoking pavilion static merge preserves 24 hidden noMerge ashtrayButts, 3 lights, 18 seats, and separate plaque.
  const pav = props.createSmokingPavilion(-23.6, 3.0, 12.6);
  assert.equal(pav.ashtrayButts.length, 24);
  assert.equal(pav.lights.length, 3);
  assert.equal(pav.seats.length, 18);
  for (const butt of pav.ashtrayButts) {
    assert.equal(butt.visible, false, "Ashtray butts start hidden and unmerged");
    assert.equal(butt.userData.noMerge, true);
  }
  let plaqueNodes = 0;
  pav.group.traverse((o) => { if (o.isMesh && o.userData && o.userData.noMerge) plaqueNodes++; });
  assert.equal(plaqueNodes, 1, "Pavilion signage plaque stays unmerged");

  // Static props share cached merged BufferGeometry across instances, and disposing one does not dispose shared GPU buffers.
  const c1 = props.createCatalogProp("office_chair");
  const c2 = props.createCatalogProp("office_chair");
  const c1Body = c1.group.children.filter((m) => m.isMesh && !m.userData.isBlobShadow);
  const c2Body = c2.group.children.filter((m) => m.isMesh && !m.userData.isBlobShadow);
  assert.equal(c1Body.length, c2Body.length);
  assert.equal(c1Body[0].geometry, c2Body[0].geometry, "Static prop instances share merged BufferGeometry");
  assert.equal(c1Body[0].geometry.userData.sharedPropGeo, true);
  let sharedDisposed = false;
  const origDispose = c1Body[0].geometry.dispose.bind(c1Body[0].geometry);
  c1Body[0].geometry.dispose = () => { sharedDisposed = true; origDispose(); };
  c1.dispose();
  assert.equal(sharedDisposed, false, "Disposing one prop instance must preserve shared BufferGeometry");

  // game.js disposePropGroup must also respect sharedPropGeo.
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  assert.match(loadFunctionFromSource(gameSrc, /function disposePropGroup\(/), /sharedPropGeo/);
  assert.match(loadFunctionFromSource(gameSrc, /function makeMat\(/), /const highRoughness = \(pbr && pbr\.roughnessMap\) \? 1\.0 : fallbackRoughness;/);
  assert.match(loadFunctionFromSource(gameSrc, /function updateAdaptiveQuality\(/), /const baseCap = gfxQuality === "low" \? 1\.5 : 1\.75;/);
});

test("YHIH worker & client: all 14 new modern props are accepted and writable whiteboard syncs prop_images", async () => {
  const NEW_PROP_IDS = [
    "whiteboard", "server_rack", "standing_desk", "conference_table", "coffee_table",
    "bookcase", "file_cabinet", "lab_bench", "bar_stool", "beanbag",
    "recycling_bin", "modern_planter", "metal_railing", "standing_ashtray"
  ];
  const { act, count } = await openWorldRoom();
  for (let i = 0; i < NEW_PROP_IDS.length; i++) {
    const res = await act(ALICE, putProp(`p_new_${i}`, NEW_PROP_IDS[i], 30 + (i % 5) * 2, 3, 40 + Math.floor(i / 5) * 2));
    assert.equal(res.status, 200, `${NEW_PROP_IDS[i]} must be accepted by worker`);
  }
  assert.equal((await act(ALICE, putProp("p_bad", "unknown_gadget", 30, 3, 40))).status, 400);

  // Whiteboard stores text + deduplicated image in prop_images cleanly.
  const img = `data:image/png;base64,${"B".repeat(2000)}`;
  const wbRes = await act(ALICE, putProp("p_wb", "whiteboard", 34, 3, 44, {
    meta: { screenTitle: "Lab Notes", screenText: "DFT convergence check", screenImage: img }
  }));
  assert.equal(wbRes.status, 200);
  assert.match(wbRes.body.prop.meta.screenImageHash, /^img_\d+_[0-9a-f]{32}$/);
  assert.equal(count("prop_images"), 1);

  // Client whiteboard exposes isDisplay + updateScreen.
  const { props } = loadThreeWithCoreAndProps({ withProps: true });
  const wbBuilt = props.createCatalogProp("whiteboard", { screenTitle: "Memo", screenText: "Hello" });
  assert.equal(wbBuilt.def.isDisplay, true);
  assert.equal(typeof wbBuilt.group.userData.updateScreen, "function");
  wbBuilt.group.userData.updateScreen({ screenTitle: "Updated", screenText: "World" });
  assert.equal(wbBuilt.group.userData.screenMeta.screenTitle, "Updated");
});

test("YHIH chunks: face culling, greedy uniform-AO merging, smooth corner AO, and diff spatial index", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const { THREE } = loadThreeWithCoreAndProps({ withProps: false });

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x888888, vertexColors: true });
  const grassSideMat = new THREE.MeshStandardMaterial({ color: 0x557744, vertexColors: true });
  const grassTopMat = new THREE.MeshStandardMaterial({ color: 0x33aa33, vertexColors: true });
  const dirtMat = new THREE.MeshStandardMaterial({ color: 0x775533, vertexColors: true });
  const sceneMeshes = [];
  const worldBlocks = new Map();
  const kOf = (x, y, z) => `${x},${y},${z}`;
  const parseKey = (k) => k.split(",").map(Number);

  const fns = [
    loadFunctionFromSource(gameSrc, /function ensureWhiteVertexColors\(/),
    loadFunctionFromSource(gameSrc, /function setDiffEntry\(/),
    loadFunctionFromSource(gameSrc, /function deleteDiffEntry\(/),
    loadFunctionFromSource(gameSrc, /function clearDiffEntries\(/),
    loadFunctionFromSource(gameSrc, /function getChunkDiffBounds\(/),
    loadFunctionFromSource(gameSrc, /function getBlockFaceMaterial\(/),
    loadFunctionFromSource(gameSrc, /function unloadChunk\(/),
    loadFunctionFromSource(gameSrc, /function buildChunk\(/)
  ].join("\n");

  const faceAxesDecl = gameSrc.match(/const FACE_AXES = \[[\s\S]*?\n  \];/)[0];
  const aoCurveDecl = gameSrc.match(/const AO_CURVE = \[[^\]]+\];/)[0];

  const env = {
    THREE,
    Math,
    Map,
    Set,
    Array,
    Float32Array,
    Uint8Array,
    Number,
    CHUNK_SIZE: 16,
    WORLD_MIN_X: -32,
    WORLD_MAX_X: 63,
    WORLD_MIN_Z: -32,
    WORLD_MAX_Z: 63,
    WORLD_MIN_Y: 0,
    WORLD_MAX_Y: 29,
    diffMap: new Map(),
    diffChunkIndex: new Map(),
    loadedChunks: new Map(),
    lanternPositions: new Map(),
    BLOCK_BY_ID: { stone: { id: "stone" }, grass: { id: "grass" } },
    blockMaterials: {
      stone: stoneMat,
      grass: [grassSideMat, grassSideMat, grassTopMat, dirtMat, grassSideMat, grassSideMat]
    },
    kOf,
    parseKey,
    chunkKey: (cx, cz) => `${cx},${cz}`,
    getBlockAt: (x, y, z) => worldBlocks.get(kOf(x, y, z)) || null,
    isOpaqueAt: (x, y, z) => worldBlocks.has(kOf(x, y, z)),
    isTransparentBlock: () => false,
    isLightBlock: () => false,
    isExposed: () => true,
    buildConnectedGlassMesh: () => null,
    stairGeo: null,
    tempMatrix: new THREE.Matrix4(),
    scene: {
      add: (m) => sceneMeshes.push(m),
      remove: (m) => { const idx = sceneMeshes.indexOf(m); if (idx >= 0) sceneMeshes.splice(idx, 1); }
    }
  };
  vm.runInNewContext(
    `${faceAxesDecl}\n${aoCurveDecl}\n${fns}\n` +
    "this.api = { ensureWhiteVertexColors, setDiffEntry, deleteDiffEntry, clearDiffEntries, getChunkDiffBounds, buildChunk, unloadChunk };",
    env
  );
  const { ensureWhiteVertexColors, setDiffEntry, deleteDiffEntry, getChunkDiffBounds, buildChunk } = env.api;

  // 1) Spatial diff index tracks exact per-chunk Y bounds for both positive and negative coordinates.
  setDiffEntry("5,18,5", "stone");
  setDiffEntry("5,22,5", "stone");
  setDiffEntry("-1,5,-17", "stone");
  assert.deepEqual(JSON.parse(JSON.stringify(getChunkDiffBounds(0, 0))), { hasAny: true, minY: 18, maxY: 22 });
  assert.equal(getChunkDiffBounds(-1, -2).hasAny, true, "Negative coord (-1,5,-17) indexes into chunk (-1,-2)");
  assert.equal(getChunkDiffBounds(0, -1).hasAny, true, "3x3 neighbor chunk (0,-1) sees negative diff in (-1,-2)");
  assert.equal(getChunkDiffBounds(3, 3).hasAny, false);
  deleteDiffEntry("-1,5,-17");
  deleteDiffEntry("5,22,5");
  assert.equal(getChunkDiffBounds(0, 0).maxY, 18);
  deleteDiffEntry("5,18,5");
  assert.equal(env.diffChunkIndex.size, 0);

  // 2) Flat 16x16 slab merges into just 6 quads (12 triangles) instead of 256 cubes (3,072 triangles).
  for (let x = 0; x < 16; x++) {
    for (let z = 0; z < 16; z++) worldBlocks.set(kOf(x, 2, z), "stone");
  }
  buildChunk(0, 0);
  assert.equal(sceneMeshes.length, 1, "Single material chunk merges into 1 draw call");
  const flatGeo = sceneMeshes[0].geometry;
  assert.equal(flatGeo.index.count / 3, 12, "16x16 flat slab collapses to 6 merged faces (12 triangles)");
  assert.equal(sceneMeshes[0].castShadow, true);
  assert.equal(sceneMeshes[0].receiveShadow, true);

  // 3) Adding a pillar on top creates smooth corner AO (< 1.0) while preserving outward CCW winding on every triangle.
  worldBlocks.set(kOf(4, 3, 4), "stone");
  buildChunk(0, 0);
  const aoGeo = sceneMeshes[0].geometry;
  const cols = aoGeo.attributes.color.array;
  let minAo = 1;
  for (let i = 0; i < cols.length; i += 3) minAo = Math.min(minAo, cols[i]);
  assert.ok(minAo <= 0.87 && minAo >= 0.55, `Expected darkened AO corner around pillar (minAo=${minAo})`);

  const pos = aoGeo.attributes.position.array;
  const norm = aoGeo.attributes.normal.array;
  const idx = aoGeo.index.array;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
    const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    const dot = cx * norm[a] + cy * norm[a + 1] + cz * norm[a + 2];
    assert.ok(dot > 0, `Triangle ${t / 3} winding must match outward normal (dot=${dot})`);
  }

  // 3b) Multi-material grass block routes +Y top face to grassTopMat with U running along +X, -Y to dirtMat, sides to grassSideMat.
  worldBlocks.clear();
  worldBlocks.set(kOf(2, 4, 2), "grass");
  buildChunk(0, 0);
  const topMesh = sceneMeshes.find((m) => m.material === grassTopMat);
  const dirtMesh = sceneMeshes.find((m) => m.material === dirtMat);
  const sideMesh = sceneMeshes.find((m) => m.material === grassSideMat);
  assert.ok(topMesh && dirtMesh && sideMesh, "Grass block routes top, bottom, and side faces to their exact materials");
  const tNorm = topMesh.geometry.attributes.normal.array;
  const tPos = topMesh.geometry.attributes.position.array;
  const tUv = topMesh.geometry.attributes.uv.array;
  assert.deepEqual([tNorm[0], tNorm[1], tNorm[2]], [0, 1, 0], "grassTopMat receives +Y face");
  assert.ok(tPos[3] - tPos[0] > 0 && tUv[2] - tUv[0] > 0, "Top face UV U runs along +X");

  // 4) Non-chunk geometries using blockMaterials receive white vertex colors so vertexColors:true never renders black.
  const gBox = ensureWhiteVertexColors(new THREE.BoxGeometry(1, 1, 1));
  assert.equal(gBox.attributes.color.count, gBox.attributes.position.count);
  assert.equal(gBox.attributes.color.array[0], 1);
  for (const sym of ["boxGeo", "stairGeo", "pebbleGeo", "pebbleProjGeo"]) {
    assert.match(gameSrc, new RegExp(`const ${sym} = ensureWhiteVertexColors\\(`));
  }
  assert.doesNotMatch(
    gameSrc.replace(/function (?:setDiffEntry|deleteDiffEntry|clearDiffEntries)[\s\S]*?\n  \}/g, ""),
    /diffMap\.(?:set|delete|clear)\(/,
    "All diffMap mutations must flow through spatial index helpers"
  );
});

test("YHIH lighting & smoke: desktop-only shadows and dynamic day/night/pavilion smoke tint", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");

  // 1) Desktop-only shadows: enabled only on desktop Shader ("high"), disabled on Clean ("low") and touch devices.
  // Also verifies early boot syncShadowSettings(true) does not trigger TDZ ReferenceError before scene globals exist.
  assert.match(gameSrc, /syncShadowSettings\(true\);/);
  const shadowFns = [
    loadFunctionFromSource(gameSrc, /function isDesktopShadowEnabled\(/),
    loadFunctionFromSource(gameSrc, /function syncShadowSettings\(/)
  ].join("\n");
  const checkShadow = (gfxQuality, isTouchDevice) => {
    const renderer = { shadowMap: { enabled: false, type: 0, needsUpdate: false } };
    const sunLight = { castShadow: false };
    vm.runInNewContext(
      `${shadowFns}\nsyncShadowSettings(true);\nconst mainWorldOnlyGroup = null;\nlet placedProps = [];\nconst remotePlayers = new Map();\nsyncShadowSettings();`,
      {
        gfxQuality,
        isTouchDevice,
        renderer,
        sunLight,
        THREE: { PCFSoftShadowMap: 2 }
      }
    );
    return { enabled: renderer.shadowMap.enabled, castShadow: sunLight.castShadow };
  };
  assert.deepEqual(checkShadow("high", false), { enabled: true, castShadow: true });
  assert.deepEqual(checkShadow("low", false), { enabled: false, castShadow: false });
  assert.deepEqual(checkShadow("high", true), { enabled: false, castShadow: false });

  // 1b) updateDayNightCycle must quantize `theta` (never an undefined `sunAngle` symbol).
  const cycleSrc = loadFunctionFromSource(gameSrc, /function updateDayNightCycle\(/);
  assert.match(cycleSrc, /Math\.round\(theta \/ angStep\)/);
  assert.doesNotMatch(cycleSrc, /\bsunAngle\b/);

  // 1c) Embedded iframe mobile OAuth must navigate window.top (GitHub sends X-Frame-Options: DENY) and return to YHIH.
  const oauthSrc = loadFunctionFromSource(gameSrc, /function startGitHubOAuthLogin\(/);
  assert.match(oauthSrc, /window\.top\.location\.assign\(baseAuthUrl\)/);
  assert.match(oauthSrc, /dilab_oauth_return_yhih/);
  assert.match(readRepoFile("js/app.js"), /dilab_oauth_return_yhih/);
  assert.match(gameSrc, /buildLabAmenities\(\);\s+applyPropShadowFlags\(mainWorldOnlyGroup\);/);

  // 2) Dynamic smoke tint reacts to pavilion warm lamps vs night/sunset/day outdoors.
  const tintFnSrc = loadFunctionFromSource(gameSrc, /function getSmokeTint\(/);
  const tintAt = (pos, state) => vm.runInNewContext(`(${tintFnSrc})(pos)`, {
    pos,
    isPersonalWorld: () => Boolean(state.personal),
    isNight: Boolean(state.isNight),
    lastTimePhaseLabel: state.phase || "DAY"
  });
  const pavPos = { x: -23.6, y: 4.0, z: 12.6 };
  const outPos = { x: 10.0, y: 4.0, z: 25.0 };
  assert.equal(tintAt(pavPos, { isNight: true, phase: "NIGHT" }), 0xffe7b8, "Pavilion night gets warm lamp glow");
  assert.equal(tintAt(outPos, { isNight: true, phase: "NIGHT" }), 0xb8cde0, "Outdoor night gets cool moonlit tint");
  assert.equal(tintAt(outPos, { isNight: false, phase: "SUNSET" }), 0xf8d7c0, "Sunset gets twilight tint");
  assert.equal(tintAt(outPos, { isNight: false, phase: "DAY" }), 0xf1f5f9, "Daylight stays crisp neutral");
  assert.equal(tintAt(pavPos, { isNight: true, phase: "NIGHT", personal: true }), 0xb8cde0, "Personal world ignores campus pavilion bounds");

  // 3) FX pool applies optional smoke tint and resets to white on untinted puffs.
  const { createFxSystem, scene, children, Vec3 } = loadFxSystem();
  const fx = createFxSystem(scene, null, { maxParticles: 2 });
  fx.spawnSmokePuff(new Vec3(), 0, 1, 0, 0.1, 1, 0.5, { color: 0xffe7b8 });
  assert.equal([...children][0].material.color.hex, 0xffe7b8);
  fx.update(2);
  fx.spawnSmokePuff(new Vec3(), 0, 1, 0, 0.1, 1, 0.5, {});
  assert.equal([...children][0].material.color.hex, 0xffffff);
});

test("YHIH props mechanics: walkable rug, multi-seat sofa/bench, wall/ceiling mount, and 9 new props", async () => {
  const MOUNT_AND_LAB_PROP_IDS = [
    "fume_hood", "microscope", "printer_3d", "fridge", "water_dispenser",
    "smoking_glass_partition", "rug", "ceiling_light", "wall_tv"
  ];
  const { act, count } = await openWorldRoom();
  for (let i = 0; i < MOUNT_AND_LAB_PROP_IDS.length; i++) {
    const y = MOUNT_AND_LAB_PROP_IDS[i] === "ceiling_light" ? 7.86 : MOUNT_AND_LAB_PROP_IDS[i] === "wall_tv" ? 4.2 : 3;
    const res = await act(ALICE, putProp(`p_new_${i}`, MOUNT_AND_LAB_PROP_IDS[i], 30 + (i % 4) * 2, y, 40 + Math.floor(i / 4) * 2));
    assert.equal(res.status, 200, `${MOUNT_AND_LAB_PROP_IDS[i]} must be accepted by worker`);
  }
  const tvImg = `data:image/png;base64,${"C".repeat(1600)}`;
  const tvRes = await act(ALICE, putProp("p_tv_meta", "wall_tv", 35, 4.4, 42, {
    meta: { screenTitle: "Seminar Slide", screenText: "DFT Results", screenImage: tvImg }
  }));
  assert.equal(tvRes.status, 200);
  assert.match(tvRes.body.prop.meta.screenImageHash, /^img_\d+_[0-9a-f]{32}$/);
  assert.equal(count("prop_images"), 1);

  // Verify all 9 new props strictly fit catalog bounds, walkable/mount omit blob shadows, rug disables real shadow casting, and wall_tv uses WALL TV branding.
  const { THREE, props } = loadThreeWithCoreAndProps({ withProps: true });
  for (const id of MOUNT_AND_LAB_PROP_IDS) {
    const def = props.PROP_DEF_BY_ID[id];
    const built = props.createCatalogProp(id);
    const box = new THREE.Box3();
    built.group.updateMatrixWorld(true);
    built.group.traverse((o) => {
      if (o.isMesh && !(o.userData && o.userData.isBlobShadow)) box.expandByObject(o);
    });
    assert.ok(
      box.max.y <= def.height + 0.01 &&
      Math.max(-box.min.x, box.max.x) <= def.halfX + 0.01 &&
      Math.max(-box.min.z, box.max.z) <= def.halfZ + 0.01,
      `${id} exceeds strict catalog bounds`
    );
  }
  for (const id of ["rug", "ceiling_light", "wall_tv"]) {
    const built = props.createCatalogProp(id);
    let blobs = 0;
    built.group.traverse((o) => { if (o.userData && o.userData.isBlobShadow) blobs++; });
    assert.equal(blobs, 0, `${id} must not render a floor blob shadow`);
  }
  const rugBuilt = props.createCatalogProp("rug");
  rugBuilt.group.traverse((o) => {
    if (o.isMesh) assert.equal(o.userData.noCastShadow, true, "Walkable rug skips real shadow map casting");
  });
  const tvBuilt = props.createCatalogProp("wall_tv", { screenTitle: "TV" });
  assert.equal(tvBuilt.def.isDisplay, true);
  assert.equal(tvBuilt.def.mount, "wall");
  assert.equal(typeof tvBuilt.group.userData.updateScreen, "function");
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  assert.match(propsSrc, /brand:\s*"DI LAB · WALL TV"/);

  // Multi-seat sofa rotates seat offsets, faces outward (rotY + PI), and skips an occupied cushion using real SEAT_TAKEN constants.
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const radMatch = gameSrc.match(/const SEAT_TAKEN_RADIUS\s*=\s*([0-9.]+);/);
  const hMatch = gameSrc.match(/const SEAT_TAKEN_HEIGHT\s*=\s*([0-9.]+);/);
  assert.ok(radMatch && hMatch, "SEAT_TAKEN constants must exist in game.js");
  const seatFns = [
    loadFunctionFromSource(gameSrc, /function isSeatOccupiedByRemote\(/),
    loadFunctionFromSource(gameSrc, /function getPropSeatCandidates\(/),
    loadFunctionFromSource(gameSrc, /function findPropSeat\(/)
  ].join("\n");
  const remotePlayers = new Map();
  const seatCtx = {
    SEAT_TAKEN_RADIUS: Number(radMatch[1]),
    SEAT_TAKEN_HEIGHT: Number(hMatch[1]),
    remotePlayers,
    player: { x: 10.0, y: 3.0, z: 10.4 },
    seatSearchHitTaken: false,
    Math
  };
  vm.runInNewContext(`${seatFns}\nthis.api = { getPropSeatCandidates, findPropSeat };`, seatCtx);
  const sofaProp = {
    id: "p_sofa",
    x: 10,
    y: 3,
    z: 10,
    rotY: Math.PI * 0.5,
    def: props.PROP_DEF_BY_ID.sofa
  };
  const seats = seatCtx.api.getPropSeatCandidates(sofaProp);
  assert.equal(seats.length, 2, "Sofa provides two distinct seats");
  assertNear(seats[0].z, 10.36);
  assertNear(seats[1].z, 9.64);
  assertNear(seats[0].yaw, Math.PI * 1.5);
  // Occupy the closer cushion (z=10.36); findPropSeat must select the free cushion at z=9.64.
  remotePlayers.set("r1", { data: { sitting: true, x: seats[0].x, y: seats[0].y - 0.42, z: seats[0].z } });
  const chosen = seatCtx.api.findPropSeat(sofaProp);
  assert.ok(chosen, "Second cushion stays available when first is occupied");
  assertNear(chosen.z, 9.64);

  // Walkable rug bypasses horizontal collision and landing surface checks; collidesAt also handles closed doors without throwing.
  const collidesSrc = loadFunctionFromSource(gameSrc, /function collidesAt\(/);
  assert.match(collidesSrc, /if \(p\.def && p\.def\.walkable\) continue;/);
  const colCtx = {
    Math,
    player: { x: -12.0, y: 3.0, z: 16.0, radius: 0.3, height: 1.72 },
    getBlockAt: () => null,
    isPersonalWorld: () => false,
    staticPropColliders: [],
    placedProps: [{ id: "p_rug", x: -12.0, y: 3.0, z: 16.0, rotY: 0, def: props.PROP_DEF_BY_ID.rug }],
    grabbedProp: null,
    getPropAabb: () => ({ minX: -14, maxX: -10, minY: 3, maxY: 3.03, minZ: 15, maxZ: 17 }),
    roomDoors: [{ minX: -12.5, maxX: -11.5, minY: 7.0, maxY: 9.0, minZ: -3.1, maxZ: -2.9 }],
    isDoorBlocking: () => true,
    FLOOR_YS: []
  };
  vm.runInNewContext(`${collidesSrc}\nthis.collidesAt = collidesAt;`, colCtx);
  // Walking outdoors across a 2F closed door's X interval must not throw ReferenceError or collide.
  assert.equal(colCtx.collidesAt(-12.0, 3.0, 16.0), false);
  // Standing inside a closing doorway lets the player step out cleanly without trapping.
  colCtx.player.y = 7.0;
  colCtx.player.z = -3.0;
  assert.equal(colCtx.collidesAt(-12.0, 7.0, -3.0), false);
  // Approaching a closed door from outside must block.
  colCtx.player.z = -4.0;
  assert.equal(colCtx.collidesAt(-12.0, 7.0, -3.0), true);
  assert.match(loadFunctionFromSource(gameSrc, /function getLandingSurfaceY\(/), /if \(p\.def && p\.def\.walkable\) return;/);
  assert.match(loadFunctionFromSource(gameSrc, /function toggleSit\(/), /if \(seat\.propId && Number\.isFinite\(seat\.yaw\)\) player\.yaw = seat\.yaw;/);

  // Behavioural VM test for wall/ceiling mount preview, corner-clip rejection, floating rejection, and wall rotate guard.
  const mountFns = [
    loadFunctionFromSource(gameSrc, /function updateGrabbedPropPreview\(/),
    loadFunctionFromSource(gameSrc, /function rotateActiveProp\(/)
  ].join("\n");
  const blocks = new Map();
  let lastOutlineColor = null;
  const makeStubGroup = () => ({ position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { y: 0 } });
  const mountCtx = {
    Math,
    Number,
    grabbedProp: null,
    selectedProp: null,
    currentHit: null,
    player: { x: 3, y: 3, z: 2, yaw: 0 },
    placedProps: [],
    propPreviewOutline: { visible: false },
    snapHalf: (v) => Math.round(v * 2) / 2,
    getBlockAt: (x, y, z) => blocks.get(`${x},${y},${z}`) || null,
    canEditPropAt: () => ({ ok: true }),
    syncOutlineBox: (_seg, _entry, col) => { lastOutlineColor = col; },
    playVoxelSfx: () => {},
    showToast: () => {},
    savePlacedProps: () => {},
    sendPropUpsert: () => {},
    isMyOwnerKey: () => true,
    isMyPersonalWorld: () => false,
    getUnclaimedRoomReason: () => "",
    authState: { isHuiyeol: true }
  };
  vm.runInNewContext(`${mountFns}\nthis.api = { updateGrabbedPropPreview, rotateActiveProp };`, mountCtx);

  // 1) Wall TV flush on -X face at bx=5 -> x=4.92, rotY=-PI/2, mountOk=true, green outline.
  mountCtx.grabbedProp = { def: props.PROP_DEF_BY_ID.wall_tv, rotY: 0, group: makeStubGroup() };
  mountCtx.currentHit = { nx: -1, ny: 0, nz: 0, bx: 5, by: 3, bz: 2 };
  mountCtx.api.updateGrabbedPropPreview();
  assertNear(mountCtx.grabbedProp.x, 4.92);
  assertNear(mountCtx.grabbedProp.rotY, -Math.PI * 0.5);
  assert.equal(mountCtx.grabbedProp.mountOk, true);
  assert.equal(lastOutlineColor, 0x2dd4bf);

  // 2) Rotating a wall_tv (grabbed or selected) must be blocked so it cannot clip 45 deg into the wall.
  mountCtx.api.rotateActiveProp();
  assertNear(mountCtx.grabbedProp.rotY, -Math.PI * 0.5);
  mountCtx.selectedProp = mountCtx.grabbedProp;
  mountCtx.grabbedProp = null;
  mountCtx.api.rotateActiveProp();
  assertNear(mountCtx.selectedProp.rotY, -Math.PI * 0.5);
  mountCtx.grabbedProp = mountCtx.selectedProp;
  mountCtx.selectedProp = null;

  // 3) Inside-corner side wall at (4, 3, 1) must reject wall_tv at bz=2 (tz=2.5, span=0.67 -> z=1.83 in cell 1).
  blocks.set("4,3,1", { type: "stone" });
  mountCtx.api.updateGrabbedPropPreview();
  assert.equal(mountCtx.grabbedProp.mountOk, false);
  assert.equal(lastOutlineColor, 0xf43f5e);
  blocks.clear();

  // 4) Aiming at floor / empty air must reject mounted props (no floating TV or light).
  mountCtx.currentHit = { nx: 0, ny: 1, nz: 0, bx: 5, by: 2, bz: 2 };
  mountCtx.api.updateGrabbedPropPreview();
  assert.equal(mountCtx.grabbedProp.mountOk, false);
  assert.equal(lastOutlineColor, 0xf43f5e);

  // 5) Ceiling light snaps flush beneath underside hit (by=7, height=0.14 -> y=6.86) and rejects non-ceiling hit.
  mountCtx.grabbedProp = { def: props.PROP_DEF_BY_ID.ceiling_light, rotY: 0, group: makeStubGroup() };
  mountCtx.currentHit = { nx: 0, ny: -1, nz: 0, bx: 4, by: 7, bz: 4 };
  mountCtx.api.updateGrabbedPropPreview();
  assertNear(mountCtx.grabbedProp.y, 6.86);
  assert.equal(mountCtx.grabbedProp.mountOk, true);
  mountCtx.currentHit = null;
  mountCtx.api.updateGrabbedPropPreview();
  assert.equal(mountCtx.grabbedProp.mountOk, false);
});

test("YHIH offline dev preview is localhost-only, skips the Worker and never grants admin", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const m = gameSrc.match(/const OFFLINE_DEV_PREVIEW = (\(\(\) => \{[\s\S]*?\n  \}\)\(\));/);
  assert.ok(m, "OFFLINE_DEV_PREVIEW flag must exist");
  const evalFlag = (hostname, search) =>
    vm.runInNewContext(m[1], { window: { location: { hostname, search } }, URLSearchParams });
  assert.equal(evalFlag("127.0.0.1", "?offline=1&perf=1"), true);
  assert.equal(evalFlag("localhost", "?offline=1"), true);
  assert.equal(evalFlag("127.0.0.1", ""), false);
  assert.equal(evalFlag("127.0.0.1", "?offline=0"), false);
  assert.equal(evalFlag("dilab-pnu.github.io", "?offline=1"), false);
  assert.equal(evalFlag("192.168.0.5", "?offline=1"), false);
  assert.equal(evalFlag("localhost.evil.com", "?offline=1"), false);

  // Declared before any function body that reads it at boot.
  assert.ok(gameSrc.indexOf("const OFFLINE_DEV_PREVIEW") < gameSrc.indexOf("function hasVerifiedAccess("));
  assert.match(loadFunctionFromSource(gameSrc, /function hasVerifiedAccess\(/), /if \(OFFLINE_DEV_PREVIEW\) return true;/);
  assert.match(loadFunctionFromSource(gameSrc, /async function postAction\(/), /if \(idleKicked \|\| OFFLINE_DEV_PREVIEW\) return null;/);
  assert.match(loadFunctionFromSource(gameSrc, /function connectMultiplayer\(/), /if \(OFFLINE_DEV_PREVIEW\) return;/);
  assert.match(loadFunctionFromSource(gameSrc, /async function initGoogleSignIn\(/), /OFFLINE_DEV_PREVIEW\) return;/);
  assert.match(loadFunctionFromSource(gameSrc, /async function fetchLabScheduleIfMember\(/), /if \(!ghLogin \|\| OFFLINE_DEV_PREVIEW\)/);
  const detectSrc = loadFunctionFromSource(gameSrc, /async function detectSavedIdentity\(/);
  assert.match(detectSrc, /setIdentity\("Offline QA", "offline-qa", ""\)/);
  assert.doesNotMatch(detectSrc, /polar2251|isHuiyeol\s*=/, "Offline preview must never impersonate the admin");
});

test("Playground history, like label, viewport-fit, mobile CTA and calendar PWA prompt fixes", () => {
  const appSrc = readRepoFile("js/app.js");
  const cssSrc = readAllSiteCss();
  const calSrc = readRepoFile("js/calendar.js");

  // Launching a game pushes its own #playground entry; entering #playground from another route
  // takes the game from history.state (null => hub); popstate syncs hub <-> game.
  assert.match(appSrc, /history\.pushState\(\{ pgGame: nextGame, pgPushed: true \}, "", "#playground"\)/);
  const syncSrc = loadFunctionFromSource(appSrc, /function syncRouteFromHash\(/);
  assert.match(syncSrc, /if \(nextRoute === "playground" && state\.route !== "playground"\) \{\s*\/\/[^\n]*\n\s*state\.pgActiveGame = \(window\.history\.state && window\.history\.state\.pgGame\) \|\| null;/);
  assert.match(appSrc, /window\.addEventListener\("popstate", \(\) => \{/);
  const leaveSrc = loadFunctionFromSource(appSrc, /function leavePlaygroundGame\(/);
  const runLeave = (histState) => {
    const calls = [];
    const ctx = {
      state: { pgActiveGame: "proctor_race" },
      window: {
        history: {
          state: histState,
          back: () => calls.push("back"),
          replaceState: (s, t, u) => calls.push(`replace:${u}`)
        },
        scrollTo: () => {}
      },
      render: () => calls.push("render")
    };
    vm.runInNewContext(`${leaveSrc}; leavePlaygroundGame();`, ctx);
    return { calls, game: ctx.state.pgActiveGame };
  };
  assert.deepEqual(runLeave({ pgGame: "proctor_race", pgPushed: true }), { calls: ["back"], game: "proctor_race" });
  assert.deepEqual(runLeave(null), { calls: ["replace:#playground", "render"], game: null });
  for (const exitSite of [/window\.__dilabExitPlaygroundGame = \(\) => \{[\s\S]{0,200}?leavePlaygroundGame\(\);/, /const leaveNow = \(\) => leavePlaygroundGame\(\);/]) {
    assert.match(appSrc, exitSite);
  }

  // Like pill text follows liked state and language instead of a hardcoded "Liked".
  assert.doesNotMatch(appSrc, /<span class="pg-like-label">Liked<\/span>/);
  const likeLabel = vm.runInNewContext(`(${loadFunctionFromSource(appSrc, /function likeLabelText\(/)})`, { state: { lang: "en" } });
  assert.equal(likeLabel(false), "Like");
  assert.equal(likeLabel(true), "Liked");
  assert.match(loadFunctionFromSource(appSrc, /function syncGameLikeButtons\(/), /labelEl\.textContent = likeLabelText\(liked\)/);

  // Non-immersive viewport keeps viewport-fit=cover so env(safe-area-inset-*) still applies.
  assert.match(appSrc, /const VIEWPORT_DEFAULT = "width=device-width, initial-scale=1\.0, viewport-fit=cover";/);

  // Mobile hides the duplicate desktop CTA even though .sim-btn sets display later.
  assert.match(cssSrc, /\.sim-btn\.cal-desktop-add-btn,\s*\.cal-desktop-add-btn \{\s*display: none;/);
  // Mobile Superliminal drawer sits above the top-left HUD and clears the touch pad.
  assert.match(cssSrc, /\.pg-hud-drawer-wrap \{\s*top: calc\(env\(safe-area-inset-top, 0px\) \+ 12px\);\s*right: calc\(env\(safe-area-inset-right, 0px\) \+ 10px\);\s*bottom: calc\(env\(safe-area-inset-bottom, 0px\) \+ 188px\);\s*z-index: 21;/);

  // Calendar PWA prompt re-renders while the calendar root is mounted (no #view-calendar in the DOM).
  assert.doesNotMatch(calSrc, /#view-calendar\.active/);
  assert.match(calSrc, /if \(activeRoot && activeRoot\.isConnected\) \{/);
});

test("YHIH campus fixes: ashtray butts in the bowl, poster facing, elevator doorway escape and RF door buttons", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const yhihCss = readRepoFile("your-home-is-here/css/styles.css");

  // Butts are centred on the ashtray bowl (local x=-0.26) and stay inside its 0.15 radius.
  assert.match(propsSrc, /ashBowl\.position\.set\(-0\.26, 0\.87, 0\);/);
  assert.match(propsSrc, /butt\.position\.set\(bx - 0\.26 \+ Math\.cos\(ang\) \* rad, 0\.965, -2\.45 \+ Math\.sin\(ang\) \* rad\);/);
  assert.match(propsSrc, /const rad = 0\.03 \+ \(\(seed \* 37\) % 100\) \/ 100 \* 0\.09;/);

  // Posters: stand near the spot but face the poster wall itself.
  assert.match(gameSrc, /posterSpots\.push\(\{ x: slot\.spotX, y: 3\.0, z: slot\.spotZ, faceX: slot\.x, faceZ: slot\.z,/);
  assert.match(loadFunctionFromSource(gameSrc, /function getNearbySpecialInteract\(/), /isFacingPoint\(ps\.faceX, ps\.faceZ, 3\.0\)/);
  const isFacingSrc = loadFunctionFromSource(gameSrc, /function isFacingPoint\(/);
  // 0.5m from the latest poster (x=1.96, z=5.6), looking +X (yaw=-PI/2): must still count as facing.
  const facing = vm.runInNewContext(`${isFacingSrc}; isFacingPoint(1.96, 5.6, 3.0)`, {
    Math, player: { x: 1.0, z: 5.6, yaw: -Math.PI / 2 }
  });
  assert.equal(facing, true);

  // Elevator: a player already standing in the doorway is not trapped by the closing door.
  const collidesSrc = loadFunctionFromSource(gameSrc, /function collidesAt\(/);
  const ctx = {
    Math,
    player: { x: -21.0, y: 3.0, z: 2.0, radius: 0.3, height: 1.72 },
    getBlockAt: () => null,
    isPersonalWorld: () => false,
    staticPropColliders: [],
    placedProps: [],
    grabbedProp: null,
    getPropAabb: () => null,
    roomDoors: [],
    isDoorBlocking: () => false,
    FLOOR_YS: [{ floor: 1, y0: 3.0 }],
    elevatorBusy: false,
    elevatorOpenState: { 1: 0 }
  };
  vm.runInNewContext(`${collidesSrc}\nthis.collidesAt = collidesAt;`, ctx);
  assert.equal(ctx.collidesAt(-21.0, 3.0, 1.7), false, "Stepping out of the doorway is allowed");
  ctx.player.z = 1.0;
  assert.equal(ctx.collidesAt(-21.0, 3.0, 2.0), true, "A closed door still blocks a player walking into it");

  // RF has no elevator door: no open/close buttons and no fake toast.
  assert.match(loadFunctionFromSource(gameSrc, /function setElevatorDoorState\(/), /if \(!elevatorDoorsByFloor\[fl\]\) return;/);
  const uiSrc = loadFunctionFromSource(gameSrc, /function updateElevatorUI\(/);
  assert.match(uiSrc, /btnElevOpen\.classList\.toggle\("hidden", !hasDoor\)/);
  assert.match(uiSrc, /btnElevClose\.classList\.toggle\("hidden", !hasDoor\)/);

  // Embedded mobile HUD wraps to three rows; chat sits below it.
  assert.match(yhihCss, /body\.in-embed #chat-wrap \{\s*top: calc\(env\(safe-area-inset-top, 0px\) \+ 148px\);/);
});

test("Site batch 2: board photo opens as Blob URL, race viewport-fit, admin keep-all, mobile layout fixes", () => {
  const boardSrc = readRepoFile("js/board.js");
  const raceSrc = readRepoFile("js/race.js");
  const cssSrc = readAllSiteCss();

  assert.doesNotMatch(boardSrc, /window\.open\(this\.src/);
  assert.match(boardSrc, /<img class="board-attach-img"/);
  const openSrc = loadFunctionFromSource(boardSrc, /function openBoardImage\(/);
  const opened = [];
  vm.runInNewContext(`${openSrc}; openBoardImage("data:image/png;base64,iVBORw0KGgo="); openBoardImage("javascript:alert(1)");`, {
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    Uint8Array,
    Blob: class { constructor(parts, opts) { this.type = opts.type; } },
    URL: { createObjectURL: (b) => `blob:test/${b.type}`, revokeObjectURL: () => {} },
    window: { open: (u) => opened.push(u) },
    setTimeout: () => {}
  });
  assert.deepEqual(opened, ["blob:test/image/png"], "Only data:image URLs open, as Blob URLs");

  assert.doesNotMatch(raceSrc, /setAttribute\("content", "width=device-width, initial-scale=1\.0"\)/);
  assert.match(cssSrc, /\.admin-gate-title \{[^}]*word-break: keep-all;/);
  assert.match(cssSrc, /\.admin-gate-desc \{[^}]*word-break: keep-all;/);
  assert.match(cssSrc, /\.section-head \{\s*display: flex;\s*flex-wrap: wrap;/);
  assert.match(cssSrc, /@media \(max-width: 768px\) \{\s*\/\*[^*]*\*\/\s*\.sw-code-block \{\s*padding: 62px 18px 16px;/);
  assert.match(cssSrc, /\.pg-booth-editor \{\s*top: calc\(env\(safe-area-inset-top, 0px\) \+ 156px\);/);
});

test("Skip link focuses main, Open ATMOS resets the tool, and the mobile hotbar keeps the active slot visible", () => {
  const appSrc = readRepoFile("js/app.js");
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  assert.match(appSrc, /skipLink\.addEventListener\("click", \(e\) => \{\s*e\.preventDefault\(\);\s*main\.setAttribute\("tabindex", "-1"\);\s*main\.focus\(\);/);
  assert.match(appSrc, /closest\("a\.hero-software-link"\)\) state\.swTool = "atmos";/);
  const selSrc = loadFunctionFromSource(gameSrc, /function selectHotbarSlot\(/);
  assert.match(selSrc, /hotbarEl\.scrollLeft = right - hotbarEl\.clientWidth \+ 4;/);
  assert.doesNotMatch(selSrc, /scrollIntoView/);
});

test("YHIH input & geometry: Tab/Esc inside modals, samtan relock, quick Space stand-up, lamp and elevator door placement", () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  assert.match(gameSrc, /if \(e\.code === "Tab" && isPlaying && !isAnyModalOpen\(\) && !propMenuOpen && !invMenuOpen\) \{/);
  assert.match(gameSrc, /\} else if \(isSamtanModalOpen\(\)\) \{\s*e\.preventDefault\(\);\s*ae\.blur\(\);\s*closeSamtanModal\(\);/);
  assert.match(loadFunctionFromSource(gameSrc, /function closeSamtanModal\(/), /relockPointerIfPlaying\(\);/);
  // A quick tap latches a stand-up request that the frame loop consumes while seated.
  assert.ok(gameSrc.indexOf("let standUpRequested = false;") < gameSrc.indexOf("if (btnTouchJump) {"));
  assert.match(gameSrc, /if \(e\.code === "Space" && !e\.repeat && isPlaying && sittingSeat\) standUpRequested = true;/);
  assert.match(gameSrc, /if \(sittingSeat\) \{\s*if \(jumpPressed \|\| standUpRequested\) \{\s*standUpRequested = false;\s*toggleSit\(\);/);
  // West Park lamp no longer pierces the smoking pavilion (pad x=-28.8..-18.4).
  assert.doesNotMatch(gameSrc, /\[-29, 14\]\]\.forEach/);
  assert.match(gameSrc, /\[-31, 14\]\]\.forEach\(\(\[lx, lz\]\) => addStreetLamp\(lx, lz\)\);/);
  // Elevator doors sit behind the shaft wall face, and the collider follows them.
  assert.match(gameSrc, /const doorZ = 2\.12;/);
  assert.match(loadFunctionFromSource(gameSrc, /function collidesAt\(/), /pMaxZ > 2\.05 && pMinZ < 2\.19/);
});

test("MetaLab: open HUD drawer stacks above top-left pills and zone 05/06 readout labels are localized", () => {
  const css = readRepoFile("css/playground.css");
  const app = readRepoFile("js/app.js");
  const openRule = css.match(/\.pg-hud-drawer-wrap\.open\s*\{([^}]*)\}/);
  assert.ok(openRule, ".pg-hud-drawer-wrap.open rule must exist");
  const openZ = Number((openRule[1].match(/z-index:\s*(\d+)/) || [])[1]);
  const topLeftRule = css.match(/\.pg-hud-topleft\s*\{([^}]*)\}/);
  const topLeftZ = Number((topLeftRule[1].match(/z-index:\s*(\d+)/) || [])[1]);
  assert.ok(openZ > topLeftZ, `open drawer z-index (${openZ}) must exceed .pg-hud-topleft (${topLeftZ})`);
  for (const en of ["NEB Li+ Barrier (Ea)", "Local Mechanism", "3d Spin State", "Activity"]) {
    assert.ok(!app.includes(`<span>${en}</span>`), `"${en}" label must be ko/en conditional`);
    assert.ok(app.includes(`: "${en}"}</span>`), `"${en}" English fallback kept`);
  }
});

test("MetaLab: zone 3D centerpieces, diorama booth picking, Escape closes settings, mobile drawer clears d-pad", () => {
  const pg = readRepoFile("js/playground3d.js");
  const app = readRepoFile("js/app.js");
  const css = readRepoFile("css/playground.css");
  assert.match(pg, /bc\.objId && bc\.objId !== "hpc_rack"[\s\S]{0,200}reg\.createObject\(bc\.objId/, "zone objId objects must be instantiated in booths");
  assert.match(pg, /staticDisposables\.push\(zoneObj\)/, "zone objects must be disposed on exit");
  assert.match(pg, /zoneObj\.group\.rotation\.y = bc\.side > 0/, "zone objects must face the corridor");
  assert.match(pg, /function triggerOverviewPick[\s\S]{0,600}intersectObjects\(stationHitMeshes\.concat\(staticBoothHitMeshes\)/, "diorama view must raycast booths");
  assert.match(pg, /wasOverviewTap[\s\S]{0,200}triggerOverviewPick\(e\.clientX, e\.clientY\)/);
  assert.match(app, /onMetaSettingsEsc[\s\S]{0,200}closeMetaSettings\(\)/);
  assert.match(app, /removeEventListener\("keydown", onMetaSettingsEsc\)/, "Escape listener must be cleaned up");
  assert.match(css, /\.pg-hud-drawer-wrap \{\s*top: calc\(env\(safe-area-inset-top, 0px\) \+ 12px\);\s*right: [^;]+;\s*bottom: calc\(env\(safe-area-inset-bottom, 0px\) \+ 188px\);/, "mobile drawer must end above the d-pad dock");
});

test("MetaLab & site backlog: arm speed toggles, partition clamp, i18n, stamp toast, cover dots and photo-card keys", () => {
  const appSrc = readRepoFile("js/app.js");
  const pg3dSrc = readRepoFile("js/playground3d.js");
  const cssSrc = readAllSiteCss();
  const peopleSrc = readRepoFile("content/people.json");

  // 1) Zone 02 arm speed follows Cobot Turbo (2x) x Coffee Boost (1.5x) via an accumulated phase; reset per session.
  assert.match(pg3dSrc, /const mult = \(s\.pgRobotTurbo \? 2 : 1\) \* \(s\.pgCoffeeBoost \? 1\.5 : 1\);\s*armPhase \+= dt \* mult;\s*rawArmUpdate\.call\(zoneObj, dt \* mult, armPhase\);/);
  assert.match(appSrc, /state\.pgRobotTurbo = false;\s*state\.pgCoffeeBoost = false;\s*try \{\s*const rawCleanup = window\.initDILabPlayground3D\(/);

  // 4) Partition doorway: no teleport snap; only motion further into the wall is stopped.
  assert.doesNotMatch(pg3dSrc, /nz = PARTITION_Z \+ wallBand;/);
  assert.doesNotMatch(pg3dSrc, /nz = PARTITION_Z - wallBand;/);
  const clampZ = (prevZ, nz, P = 0, band = 0.65) => {
    if (prevZ >= P && nz < P + band) return Math.max(nz, Math.min(prevZ, P + band));
    if (prevZ < P && nz > P - band) return Math.min(nz, Math.max(prevZ, P - band));
    return nz;
  };
  assert.match(pg3dSrc, /nz = Math\.max\(nz, Math\.min\(prevZ, PARTITION_Z \+ wallBand\)\);/);
  assert.match(pg3dSrc, /nz = Math\.min\(nz, Math\.max\(prevZ, PARTITION_Z - wallBand\)\);/);
  assert.equal(clampZ(0.3, 0.25), 0.3, "Inside the band, sidestepping out of the doorway keeps z (no 0.65m snap)");
  assert.equal(clampZ(0.3, 0.4), 0.4, "Moving away from the wall is allowed");
  assert.equal(clampZ(1.0, 0.5), 0.65, "Approaching from outside stops at the band edge");
  assert.match(pg3dSrc, /nx = Math\.sign\(nx\) \* Math\.min\(Math\.abs\(nx\), maxAbsX\);/);

  // 2) MetaLab i18n: zone 01-03 readouts localized in KO; booth editor & viewer localized in EN.
  assert.match(appSrc, /\? "노드 12,480개 · 관계 38,910개 · 신뢰도 99\.2%"/);
  assert.match(appSrc, /ko \? "1,440 사이클" : "1,440 Cycles"/);
  assert.match(appSrc, /\? "ZrO2 볼 · 550 rpm/);
  assert.match(pg3dSrc, /const L = \(koText, enText\) => \(getState\(\)\.lang === "ko" \? koText : enText\);/);
  assert.match(pg3dSrc, /\$\{L\("서버에 영구 저장", "Save to Server"\)\}/);
  assert.match(pg3dSrc, /L\("삼탠바이미 디스플레이", "Samtanbyme Display"\)/);
  assert.doesNotMatch(pg3dSrc, />부스 꾸미기<\/strong>/);
  assert.ok(pg3dSrc.indexOf("const L = (koText") < pg3dSrc.indexOf("editorEl.innerHTML = `"), "L is declared before the editor template uses it");

  // 3) Stamp toast passes beneath an open drawer on mobile.
  assert.match(cssSrc, /body:has\(\.pg-hud-drawer-wrap\.open\) \.pg-stamp-toast \{\s*z-index: 20;/);

  // 5) Cover dots: colour rules use background-color so mobile background-clip: content-box survives.
  for (const sel of [".cover-carousel-dark .cover-dot", ".cover-carousel-dark .cover-dot.active", ".cover-carousel-light .cover-dot", ".cover-carousel-light .cover-dot.active"]) {
    const esc = sel.replace(/\./g, "\\.");
    const rule = cssSrc.match(new RegExp(`(?:^|\\n)${esc} \\{([^}]*)\\}`));
    assert.ok(rule, `${sel} rule exists`);
    assert.doesNotMatch(rule[1], /(^|[\s;])background:/, `${sel} must not use the background shorthand`);
  }

  // 6) Enter/Space on photo-card arrows does not bubble into the card's lightbox handler.
  assert.match(appSrc, /if \(e\.target && e\.target\.closest && e\.target\.closest\("\[data-ph-step\]"\)\) return;/);

  // 7) Member & publications i18n.
  const json = JSON.stringify(JSON.parse(peopleSrc));
  const unIdx = json.indexOf('"name":"Un Hwan Lee"');
  assert.ok(unIdx > 0);
  const unChunk = json.slice(unIdx, json.indexOf("}", unIdx));
  assert.match(unChunk, /"keywordsKo":\["계산 재료과학","머신러닝 포텐셜","AI 기반 소재 설계"\]/);
  assert.match(unChunk, /"educationEn":\["Integrated M\.S\.\/Ph\.D\. Student, Dept\. of Nano Fusion Technology, PNU"\]/);
  assert.match(appSrc, /\(ko \? "전체" : "All"\) : y === "earlier" \? \(ko \? "2021년 이전" : "2021 & Earlier"\)/);
  assert.match(appSrc, /state\.lang === "ko" \? "조건에 맞는 논문이 없습니다\." : "No publications matched your filter\."/);
});

test("Full repo audit hardening regressions (#1-#20 + Naming Cleanup)", async () => {
  const yhihWorker = readRepoFile("workers/yhih-multiplayer/src/index.js");
  const oauthWorker = readRepoFile("workers/dilab-oauth/src/index.js");
  const adminSrc = readRepoFile("js/admin.js");
  const calSrc = readRepoFile("js/calendar.js");
  const boardSrc = readRepoFile("js/board.js");
  const appSrc = readRepoFile("js/app.js");
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const pg3dSrc = readRepoFile("js/playground3d.js");
  const coreSrc = readRepoFile("your-home-is-here/js/engine/yhih_core.js");
  const labObjSrc = readRepoFile("your-home-is-here/js/engine/yhih_lab_objects.js");
  const avatarSrc = readRepoFile("your-home-is-here/js/engine/yhih_avatar.js");
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const raceSrc = readRepoFile("js/race.js");
  const orbitSrc = readRepoFile("js/orbit3d.js");
  const faceCropSrc = readRepoFile("js/face_crop.js");
  const manifest = JSON.parse(readRepoFile("your-home-is-here/manifest.webmanifest"));

  // #1: DO trusts only internal X-YHIH-DO-World header; default.fetch strips client copy
  assert.match(yhihWorker, /request\.headers\.get\("X-YHIH-DO-World"\)/);
  assert.match(yhihWorker, /function stripInternalHeaders\(headers\)/);
  assert.match(yhihWorker, /"X-YHIH-DO-World"/);
  assert.match(yhihWorker, /curMeta\.worldId !== "main"/);

  // #2: /ws verifies identity before replacing socket & rejects cross-account takeover with 409
  assert.match(yhihWorker, /status:\s*409/);
  assert.match(yhihWorker, /isSameVerifiedIdentity\(oldAtt, incomingAuth\)/);

  // #3: outdoor prop factories wrapped correctly & playground3d filters furniture tag + guards sharedPropGeo
  assert.match(propsSrc, /factory:\s*\(\) => createStreetLamp\(getSharedMats\(\)\)/);
  assert.match(propsSrc, /const built = createSmokingPavilion\(0, 0, 0\);/);
  assert.match(pg3dSrc, /reg\.listProps\(\{ tag: "furniture" \}\)/);
  assert.match(pg3dSrc, /obj\.userData\.sharedPropGeo/);

  // #4: door_toggle rejects personal worlds & non-ROOM_IDS
  assert.match(yhihWorker, /if \(action === "door_toggle"\) \{[\s\S]{0,350}status:\s*400/);

  // #5: OAuth /callback has <body> before <script> and safe JSON parse
  assert.match(oauthWorker, /<body>[\s\S]*?<script>/);
  assert.match(oauthWorker, /tokenRes\.ok/);

  // #6/#7a/#8/#14a: admin reset hook, logout revoke, syncFailed on 409/422, try/catch image compress
  assert.match(adminSrc, /window\.__resetDILabAdminAuth\s*=\s*resetAdminAuthState/);
  assert.match(adminSrc, /\/session\/logout/);
  assert.match(adminSrc, /adminState\.syncFailed\s*=\s*true/);
  assert.match(adminSrc, /function inviteOrgMember\(/);
  assert.doesNotMatch(adminSrc, /inviteNewMemberToOrg/);

  // #9/#10b/#14c/#16b/#17a/#17b/#17c/#20d: game.js invariants
  const initIdx = gameSrc.indexOf('if (msg.type === "init")');
  assert.ok(initIdx >= 0, "Expected server init handler in game.js");
  assert.doesNotMatch(gameSrc.slice(initIdx, initIdx + 1800), /healSavedBuildingDiff/, "Server init handler must not wipe admin-destroyed 311 blocks");
  // Behavioral Worker checks for #1 and #4
  const mainRoom = await openWorldRoom();
  await mainRoom.room.fetch(new Request("https://worker/api/state?world=home-attacker"));
  assert.equal(mainRoom.room.getWorldMeta().worldId, "main", "Query param ?world= must not mutate DO meta");
  mainRoom.room.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('world_id', ?)", "home-stale");
  await mainRoom.room.fetch(new Request("https://worker/api/state", { headers: { "X-YHIH-DO-World": "main" } }));
  assert.equal(mainRoom.room.getWorldMeta().worldId, "main", "Internal X-YHIH-DO-World: main must self-heal stale worldId");
  const badDoor = await mainRoom.act(ALICE, { action: "door_toggle", roomId: "999", isOpen: true });
  assert.equal(badDoor.status, 400, "door_toggle must reject unknown roomId");
  const personalRoom = await openWorldRoom({ worldId: "home-alice", ownerKey: "alice", ownerName: "Alice" });
  const personalDoor = await personalRoom.act(ALICE, { action: "door_toggle", roomId: "311-1", isOpen: true });
  assert.equal(personalDoor.status, 400, "door_toggle must reject personal worlds");
  assert.match(gameSrc, /_clearMpPending\("월드 전환"\);/);
  assert.match(gameSrc, /const reqWorldId = currentWorldId;/);
  assert.match(gameSrc, /localStorage\.removeItem\(`\$\{STORAGE_KEY\}_\$\{currentWorldId\}`\)/);
  assert.match(gameSrc, /localStorage\.removeItem\(`\$\{PROPS_STORAGE_KEY\}_\$\{currentWorldId\}`\)/);
  assert.match(gameSrc, /player\.z = isPersonalWorld\(\) \? 7\.0 : 16\.5;/);
  assert.match(gameSrc, /function disposeAvatarGroup\(entry\)/);
  assert.match(gameSrc, /else if \(rVeh === "kart"\)/);
  assert.match(gameSrc, /else if \(fwd > 0 && actVeh === "kart"\) targetFov = 80;/);
  assert.match(gameSrc, /function findRoomInteriorAt\(px, py, pz\)/);
  assert.match(gameSrc, /if \(!mpWs && !mpEventSource\) connectMultiplayer\(\);/);
  assert.match(gameSrc, /function isAdminIdentity\(/);
  assert.doesNotMatch(gameSrc, /ALLOWED_HUIYEOL_KEYS/);
  assert.doesNotMatch(gameSrc, /_preferDesktopAA/);
  assert.doesNotMatch(gameSrc, /findRoomXZFloor/);
  assert.doesNotMatch(gameSrc, /getNaturalTreeBlockAt/);
  assert.doesNotMatch(gameSrc, /공식 명단 14명/);

  // #10a: prop_upsert sync transaction
  assert.match(yhihWorker, /this\.ctx\.storage\.transactionSync\(fn\)/);

  // #11b: race.js local retry sends bearer token & stops on 401/403
  assert.match(raceSrc, /const retryToken = readStoredToken\(\);/);
  assert.match(raceSrc, /if \(upRes\.status === 401 \|\| upRes\.status === 403\) break;/);
  assert.doesNotMatch(raceSrc, /const vehiclesList =/);

  // #12: ICS buildCalendarIcs + buildVeventLines behavioral check (VTIMEZONE, AM/PM, 24:00, overnight)
  const buildIcsSrc = loadFunctionFromSource(calSrc, /function buildCalendarIcs\(/);
  const buildVeventSrc = loadFunctionFromSource(calSrc, /function buildVeventLines\(/);
  const icsOut = vm.runInNewContext(
    `${buildVeventSrc}\n${buildIcsSrc}\nbuildCalendarIcs([\n  { id: "e1", date: "2026-12-22", time: "오후 2:30", title: "세미나" },\n  { id: "e2", date: "2026-12-22", time: "23:00-01:00", title: "야간실험" },\n  { id: "e3", date: "2026-12-22", time: "24:00", title: "자정체크" },\n  { id: "e4", date: "2026-12-22", time: "오후 11:30 - 12:30", title: "심야점검" },\n  { id: "e5", date: "2026-12-22", time: "14:00 - 14:00", title: "동일시각" }\n]);`,
    {
      Date,
      Math,
      Number,
      String,
      Array,
      parseInt,
      CALENDAR_CATEGORIES: { general: { label: "일반" }, meeting: { label: "랩미팅" } },
      normalizePresenters: (p) => Array.isArray(p) ? p : [],
      nextIsoDate: (iso) => {
        const [y, m, d] = iso.split("-").map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d + 1));
        return dt.toISOString().slice(0, 10);
      },
      escapeIcsText: (s) => String(s || "")
    }
  );
  assert.match(icsOut, /BEGIN:VTIMEZONE[\s\S]*TZID:Asia\/Seoul[\s\S]*END:VTIMEZONE/);
  assert.match(icsOut, /DTSTART;TZID=Asia\/Seoul:20261222T143000/);
  assert.match(icsOut, /DTSTART;TZID=Asia\/Seoul:20261222T230000[\s\S]*DTEND;TZID=Asia\/Seoul:20261223T010000/);
  assert.match(icsOut, /DTSTART;TZID=Asia\/Seoul:20261223T000000/);
  assert.match(icsOut, /DTSTART;TZID=Asia\/Seoul:20261222T233000[\s\S]*DTEND;TZID=Asia\/Seoul:20261223T003000/);
  assert.match(icsOut, /DTSTART;TZID=Asia\/Seoul:20261222T140000[\s\S]*DTEND;TZID=Asia\/Seoul:20261222T150000/);

  // #13a: /likes hardened with allowlist, Origin check & atomic D1 table
  assert.match(oauthWorker, /ALLOWED_LIKE_IDS = new Set/);
  assert.match(oauthWorker, /CREATE TABLE IF NOT EXISTS playground_likes/);
  // #13b: shared resolveRole returns 503 on transient upstream failure
  const sharedAuthSrc = readRepoFile("workers/shared/auth.js");
  assert.match(sharedAuthSrc, /export function isTransientGitHubRes\(res\)/);
  assert.match(sharedAuthSrc, /status:\s*503/);
  assert.match(yhihWorker, /from "\.\.\/\.\.\/shared\/auth\.js"/);

  // #15a: case-insensitive login + CAS toggle_upvote
  assert.match(oauthWorker, /function sameLogin\(a, b\)/);
  assert.match(oauthWorker, /AND COALESCE\(NULLIF\(upvotes_json, ''\), '\[\]'\) = \?/);
  // #15b/#15c: board & calendar cleanup
  assert.match(boardSrc, /boardState\.pendingImageData = "";/);
  assert.match(calSrc, /LOCAL_PREVIEW_KEY/);
  assert.doesNotMatch(calSrc, /LEGACY_LOCAL_KEY/);

  // #16a: PBR clones marked non-shared & __pbrBackup disposed
  assert.match(coreSrc, /sharedPbrTex:\s*false/);
  assert.match(labObjSrc, /disposeNonSharedTex\(bk\.normalMap\)/);
  assert.match(avatarSrc, /get bubbleSprite\(\)/);
  assert.doesNotMatch(avatarSrc, /geos\.hair|const hairMat =/);

  // #18b: opaque 192x192 PNG icon registered in manifest
  const icon192 = manifest.icons.find((ic) => ic.sizes === "192x192");
  assert.ok(icon192 && icon192.src === "./icon-192.png");
  const iconBytes = fs.readFileSync(path.join(ROOT, "your-home-is-here/icon-192.png"));
  assert.equal(iconBytes.readUInt32BE(16), 192);
  assert.equal(iconBytes.readUInt32BE(20), 192);
  assert.equal(iconBytes[25], 2, "icon-192.png must be opaque RGB (colorType=2)");

  // #19a/b/c + Naming #1/#2/#5 + #20a/d
  assert.doesNotMatch(yhihWorker, /WORLD_UNIQUE_IDS|ensureDailyMineReset|isMineInterior|_unusedMineReset|isHuiyeolIdentity/);
  assert.match(appSrc, /readCachedNotifications/);
  assert.match(appSrc, /renderHubTabsHtml/);
  assert.match(readRepoFile("content/games.json"), /64×64/);
  assert.match(orbitSrc, /Math\.max\(0, Math\.min\(0\.05,/);
  assert.match(faceCropSrc, /_ovalMaskCanvas/);
  assert.doesNotMatch(faceCropSrc, /_maskCvV3/);

  const normIpSrc = loadFunctionFromSource(oauthWorker, /function normalizeClientIp\(/);
  const normIp = vm.runInNewContext(`(${normIpSrc})`, { String, Array });
  assert.equal(normIp("2001:db8::1"), "2001:0db8:0000:0000");
  assert.equal(normIp("2001:db8:0:1::abcd"), "2001:0db8:0000:0001");
  assert.equal(normIp("2001:db8::"), "2001:0db8:0000:0000");
  assert.equal(normIp("::ffff:203.0.113.10"), "203.0.113.10");
  assert.equal(normIp("0:0:0:0:0:ffff:198.51.100.7"), "198.51.100.7");
  assert.equal(normIp("1.2.3.4"), "1.2.3.4");
});

test("2026-12-23 full audit hardening: /likes delta, /ws-race Origin/guards, &world=, booths 413, ICS noon, SW origin, authGen, YHIH & race", async () => {
  const oauthSrc = readRepoFile("workers/dilab-oauth/src/index.js");
  const yhihSrc = readRepoFile("workers/yhih-multiplayer/src/index.js");
  const calSrc = readRepoFile("js/calendar.js");
  const boardSrc = readRepoFile("js/board.js");
  const appSrc = readRepoFile("js/app.js");
  const adminSrc = readRepoFile("js/admin.js");
  const swSrc = readRepoFile("sw.js");
  const manifest = JSON.parse(readRepoFile("manifest.webmanifest"));
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const raceSrc = readRepoFile("js/race.js");

  // #1: /ws-race redacts ipHash, excludes replaced sockets, validates Origin, rate-limits & cleans rateBuckets
  const yhihRunnable = yhihSrc
    .replace(/import\s+\{\s*DurableObject\s*\}\s+from\s+"cloudflare:workers";/, "class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }")
    .replace(/import\s+\{[^}]+\}\s+from\s+"\.\.\/\.\.\/shared\/auth\.js";/, "")
    .replace(/import\s+\{[\s\S]*?\}\s+from\s+"\.\.\/\.\.\/shared\/roster\.js";/, "")
    .replace(/\bexport\s+class\s+/g, "class ")
    .replace(/\bexport\s+default\s+\{/, "const _defaultExport = {");
  const yhihMod = vm.runInNewContext(`${yhihRunnable}\n({ WorldRoom, defaultExport: _defaultExport });`, {
    console, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, RegExp, Error, Promise,
    URL, Headers, Request, Response, crypto, TextEncoder, TextDecoder, Uint8Array, setTimeout, clearTimeout,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isFinite, isNaN, atob, btoa, AbortSignal,
    resolveRole, parseAdminLogins, constantTimeEqual,
    METALAB_BOOTH_ID_SET, SEED_LAB_ROSTER, validateRosterUpdate, sanitizeCachedRoster, deriveBoothOwnersByBooth, canEditBoothWithRoster
  });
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
  const pg3dAuthChunk = readRepoFile("js/playground3d.js").match(/async function resolveCurrentGithubIdentity[\s\S]{0,1600}/);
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
  assert.match(gameSrc, /if \(authState\.isGuest && !isPersonalWorld\(\)\)/);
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

test("Phase 1 S3: D1 schema.sql completeness, legacy lab_sessions migration, isOwner separation & 7d role expiry", async () => {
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

test("Phase 1 S3: YHIH strict isOwner admin mapping, WS yourIsAdmin, freeze & NDJSON export/import round-trip", async () => {
  const { room: srcRoom, act: srcAct, query: srcQuery, acceptedSockets } = await openWorldRoom(null, {
    MIGRATION_TOKEN: "secret_mig_tok_987",
    ADMIN_LOGINS: ""
  });

  // 1. /api/ws-ticket maps isAdmin strictly to isOwner (NOT website-editors maintainer, NOT hardcoded polar2251)
  const origFetch = globalThis.fetch;
  let ticketMode = "maintainer";
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (ticketMode === "maintainer") {
      if (u.endsWith("/user")) return new Response(JSON.stringify({ login: "polar2251", name: "Former Student" }), { status: 200 });
      if (u.includes("/user/memberships/orgs/dilab-pnu")) return new Response(JSON.stringify({ state: "active", role: "member" }), { status: 200 });
      if (u.includes("/repos/dilab-pnu/dilab-pnu.github.io")) return new Response(JSON.stringify({ permissions: { push: true, maintain: true, admin: false } }), { status: 200 });
    } else if (ticketMode === "owner") {
      if (u.endsWith("/user")) return new Response(JSON.stringify({ login: "calmbird", name: "Prof. Kang" }), { status: 200 });
      if (u.includes("/user/memberships/orgs/dilab-pnu")) return new Response(JSON.stringify({ state: "active", role: "admin" }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 404 });
  };
  try {
    const nonOwnerRes = await srcRoom.fetch(
      new Request("https://yhih.example/api/ws-ticket", {
        method: "POST",
        headers: { Authorization: "Bearer gho_non_owner_polar" }
      })
    );
    assert.equal(nonOwnerRes.status, 200);
    const nonOwnerJson = await nonOwnerRes.json();
    assert.equal(nonOwnerJson.isAdmin, false, "Maintainer / former polar2251 without Org Owner must NOT be YHIH admin");
    assert.equal(nonOwnerJson.isHuiyeol, false);

    ticketMode = "owner";
    const ownerRes = await srcRoom.fetch(
      new Request("https://yhih.example/api/ws-ticket", {
        method: "POST",
        headers: { Authorization: "Bearer gho_org_owner_kang" }
      })
    );
    assert.equal(ownerRes.status, 200);
    const ownerJson = await ownerRes.json();
    assert.equal(ownerJson.isAdmin, true, "Org Owner must receive YHIH admin");
    assert.equal(ownerJson.isHuiyeol, true);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 2. /ws init emits per-socket yourIsAdmin matching X-YHIH-Auth-Admin
  const wsReq = new Request("https://yhih.example/ws?cid=ws_owner_1", {
    headers: {
      Upgrade: "websocket",
      "X-YHIH-DO-World": "main",
      "X-YHIH-Auth-Kind": "github",
      "X-YHIH-Auth-Token": "ghs_test",
      "X-YHIH-Auth-Gh": "calmbird",
      "X-YHIH-Auth-Name": "Prof",
      "X-YHIH-Auth-OwnerKey": "calmbird",
      "X-YHIH-Auth-Admin": "1"
    }
  });
  const wsRes = await srcRoom.fetch(wsReq);
  assert.equal(wsRes.status, 101);
  const initMsg = JSON.parse(acceptedSockets.at(-1).sent[0]);
  assert.equal(initMsg.type, "init");
  assert.equal(initMsg.yourIsAdmin, true);

  // 3. Populate source world state (blocks, props, rooms, personal_worlds, member_links)
  assert.equal((await srcAct(ALICE, setBlock(40, 4, 40, "marble"))).status, 200);
  assert.equal((await srcAct(ALICE, putProp("p_mig_1", "lab_desk", 40, 2, 40))).status, 200);
  assert.equal((await srcAct(ALICE, { action: "claim_room", roomId: "101" })).status, 200);
  srcQuery(
    "INSERT OR REPLACE INTO personal_worlds (world_id, owner_key, owner_name, title, allow_visitors, visitor_access, updated_at) VALUES ('home-alice', 'alice', 'Alice', 'Alice World', 1, 'members', 12345)"
  );

  // 4. Unconfigured MIGRATION_TOKEN returns 503; wrong token returns 403
  const { room: noTokRoom } = await openWorldRoom(null, {});
  const noTokRes = await noTokRoom.fetch(new Request("https://yhih.example/api/admin/export", { method: "GET" }));
  assert.equal(noTokRes.status, 503);
  const badTokRes = await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/export", {
      method: "GET",
      headers: { "X-YHIH-Migration-Token": "wrong_token" }
    })
  );
  assert.equal(badTokRes.status, 403);

  // 5. Freeze blocks world mutations (503) while allowing export & unfreeze
  const freezeRes = await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/freeze", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-YHIH-Migration-Token": "secret_mig_tok_987" },
      body: JSON.stringify({ readOnly: true })
    })
  );
  assert.equal(freezeRes.status, 200);
  assert.equal((await srcAct(ALICE, setBlock(41, 4, 40, "stone"))).status, 503, "Frozen world must block block edits");
  const frozenWorldPost = await srcRoom.fetch(
    new Request("https://yhih.example/api/worlds", { method: "POST", body: "{}" })
  );
  assert.equal(frozenWorldPost.status, 503, "Frozen world must block POST /api/worlds");

  // 6. Export NDJSON from frozen source & import into brand-new destination WorldRoom
  const expRes = await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/export", {
      method: "GET",
      headers: { "X-YHIH-Migration-Token": "secret_mig_tok_987" }
    })
  );
  assert.equal(expRes.status, 200);
  const ndjson = await expRes.text();
  assert.doesNotMatch(ndjson, /"read_only"/, "Export must exclude transient read_only flag");

  const { room: dstRoom, act: dstAct, query: dstQuery, alarmCalls: dstAlarms } = await openWorldRoom(null, {
    MIGRATION_TOKEN: "dst_mig_tok_123"
  });
  const impRes = await dstRoom.fetch(
    new Request("https://yhih.example/api/admin/import", {
      method: "POST",
      headers: { "Content-Type": "application/x-ndjson", "X-YHIH-Migration-Token": "dst_mig_tok_123" },
      body: ndjson
    })
  );
  assert.equal(impRes.status, 200);
  const impJson = await impRes.json();
  assert.equal(impJson.ok, true);
  assert.equal(dstRoom.isWorldReadOnly(), false, "Imported destination world must NOT start frozen");
  assert.equal(dstQuery("SELECT block_id FROM diff_add WHERE k = '40,4,40'")[0].block_id, "marble");
  assert.equal(dstQuery("SELECT type_id FROM props WHERE id = 'p_mig_1'")[0].type_id, "lab_desk");
  assert.equal(dstQuery("SELECT owner_key FROM rooms WHERE id = '101'")[0].owner_key, "alice");
  assert.equal(dstQuery("SELECT title FROM personal_worlds WHERE world_id = 'home-alice'")[0].title, "Alice World");
  assert.equal((await dstAct(ALICE, setBlock(42, 4, 40, "glass"))).status, 200, "Destination world must accept writes immediately");

  // 7. Frozen world skips reapExpiredGuestBlocks, blocks google-login (503), and permits leave (200)
  srcQuery(
    "INSERT OR REPLACE INTO diff_add (k, block_id, guest_cid, expires_at, author_key, placed_at) VALUES ('45,4,45', 'stone', 'g1', 1, 'g1', 1)"
  );
  assert.equal(await srcRoom.reapExpiredGuestBlocks(), 0, "Frozen world must not reap expired guest blocks");
  assert.equal(srcQuery("SELECT COUNT(*) AS c FROM diff_add WHERE k = '45,4,45'")[0].c, 1);
  const frozenGoogle = await srcRoom.fetch(
    new Request("https://yhih.example/api/google-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential: "x".repeat(50) })
    })
  );
  assert.equal(frozenGoogle.status, 503);
  assert.equal((await srcAct(ALICE, { action: "leave" })).status, 200, "leave must stay allowed while frozen");

  // 8. Export omits visitor_logs by default, includes when includeVisitorLogs=1, and has no 60-world cap
  srcQuery(
    "INSERT OR REPLACE INTO visitor_logs (email, name, affiliation, ip_hash, device, world_id, first_seen_at, last_seen_at, visit_count) VALUES ('v@example.com', 'Vis', 'PNU', 'h1', 'PC', 'main', 100, 200, 1)"
  );
  for (let i = 0; i < 65; i++) {
    srcQuery(
      "INSERT OR REPLACE INTO personal_worlds (world_id, owner_key, owner_name, title, allow_visitors, visitor_access, updated_at) VALUES (?, ?, ?, ?, 0, 'view', ?)",
      `home-u${i}`, `u${i}`, `User ${i}`, `World ${i}`, 1000 + i
    );
  }
  const expNoVis = await (
    await srcRoom.fetch(
      new Request("https://yhih.example/api/admin/export", {
        method: "GET",
        headers: { "X-YHIH-Migration-Token": "secret_mig_tok_987" }
      })
    )
  ).text();
  assert.doesNotMatch(expNoVis, /"table":"visitor_logs"/);
  const expWorldLines = expNoVis.split("\n").filter((l) => l.includes('"table":"personal_worlds"'));
  assert.ok(expWorldLines.length >= 66, `Export must bypass 60-world cap (got ${expWorldLines.length})`);

  const expWithVis = await (
    await srcRoom.fetch(
      new Request("https://yhih.example/api/admin/export?includeVisitorLogs=1", {
        method: "GET",
        headers: { "X-YHIH-Migration-Token": "secret_mig_tok_987" }
      })
    )
  ).text();
  assert.match(expWithVis, /"table":"visitor_logs"/);

  // 9. Unfreeze re-enables mutations on source world
  const unfreezeRes = await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/freeze", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-YHIH-Migration-Token": "secret_mig_tok_987" },
      body: JSON.stringify({ readOnly: false })
    })
  );
  assert.equal(unfreezeRes.status, 200);
  assert.equal((await srcAct(ALICE, setBlock(41, 4, 40, "stone"))).status, 200);

  // 10. Strict freeze boolean validation, worldId/header/rowCounts import guards, untracked world 503, and atomic rollback
  for (const badFreeze of [{}, { readonly: true }, { readOnly: "true" }]) {
    const bfRes = await srcRoom.fetch(
      new Request("https://yhih.example/api/admin/freeze", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-YHIH-Migration-Token": "secret_mig_tok_987" },
        body: JSON.stringify(badFreeze)
      })
    );
    assert.equal(bfRes.status, 400, `Malformed freeze payload must return 400: ${JSON.stringify(badFreeze)}`);
  }

  // Frozen main rejects WS verification for unregistered new personal worlds with 503 while allowing registered ones
  await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/freeze", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-YHIH-Migration-Token": "secret_mig_tok_987" },
      body: JSON.stringify({ readOnly: true })
    })
  );
  srcQuery(
    "INSERT OR REPLACE INTO gh_ws_tickets (token, gh_login, gh_name, is_admin, created_at, expires_at) VALUES ('ghs_mig_check', 'alice', 'Alice', 0, ?, ?)",
    Date.now(), Date.now() + 60000
  );
  const newPersonalRes = await srcRoom.fetch(new Request("https://internal/internal/verify-ws-token?gt=ghs_mig_check&world=home-unregistered"));
  assert.equal(newPersonalRes.status, 503, "Frozen main must block creating untracked personal worlds");
  const knownPersonalRes = await srcRoom.fetch(new Request("https://internal/internal/verify-ws-token?gt=ghs_mig_check&world=home-alice"));
  assert.equal(knownPersonalRes.status, 200, "Frozen main must still verify registered personal worlds");
  await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/freeze", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-YHIH-Migration-Token": "secret_mig_tok_987" },
      body: JSON.stringify({ readOnly: false })
    })
  );

  // Import rejects typo ?world= param, missing header on replace=1, wrong header.worldId, truncated rowCounts, prototype key, array row, and SQL NOT NULL error
  const typoImp = await dstRoom.fetch(
    new Request("https://yhih.example/api/admin/import?world=hme-alice", {
      method: "POST",
      headers: { "Content-Type": "application/x-ndjson", "X-YHIH-Migration-Token": "dst_mig_tok_123" },
      body: ndjson
    })
  );
  assert.equal(typoImp.status, 400, "Typo ?world= parameter must be rejected with 400");

  for (const badBody of [
    "{not-json",
    JSON.stringify({ table: "meta", row: { k: "x", v: "y" } }),
    JSON.stringify({ header: true, version: 1, worldId: "main", tables: ["meta"] }),
    JSON.stringify({ header: true, version: 1, worldId: "home-alice", tables: ["meta"], rowCounts: { meta: 0 } }),
    JSON.stringify({ header: true, version: 1, worldId: "main", tables: ["meta"], rowCounts: { meta: 2 } }),
    JSON.stringify({ table: "toString", row: { a: 1 } }),
    JSON.stringify({ table: "meta", row: ["array_not_object"] }),
    [
      JSON.stringify({ header: true, version: 1, worldId: "main", tables: ["diff_add", "rooms"], rowCounts: { diff_add: 1, rooms: 0 } }),
      JSON.stringify({ table: "diff_add", row: { k: "99,4,99", block_id: null } })
    ].join("\n")
  ]) {
    const badImp = await dstRoom.fetch(
      new Request("https://yhih.example/api/admin/import", {
        method: "POST",
        headers: { "Content-Type": "application/x-ndjson", "X-YHIH-Migration-Token": "dst_mig_tok_123" },
        body: badBody
      })
    );
    assert.equal(badImp.status, 400, `Expected 400 for malformed import: ${badBody}`);
  }
  assert.equal(dstQuery("SELECT block_id FROM diff_add WHERE k = '40,4,40'")[0].block_id, "marble", "Failed import must leave pre-existing rows intact");

  // 11. join / publicPlayer emits both isAdmin and isHuiyeol
  const joinRes = await dstAct(ADMIN, { action: "join", name: "Prof. Kang" });
  assert.equal(joinRes.status, 200);
  assert.equal(joinRes.body.player.isAdmin, true);
  assert.equal(joinRes.body.player.isHuiyeol, true);

  // 12. default.fetch strips client-spoofed X-YHIH-Auth-Admin: 1 and forwards verified flag on /ws and /api/action
  const yhihSrc = readRepoFile("workers/yhih-multiplayer/src/index.js");
  const yhihRunnable = yhihSrc
    .replace(/import\s+\{\s*DurableObject\s*\}\s+from\s+"cloudflare:workers";/, "class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }")
    .replace(/import\s+\{[^}]+\}\s+from\s+"\.\.\/\.\.\/shared\/auth\.js";/, "")
    .replace(/import\s+\{[\s\S]*?\}\s+from\s+"\.\.\/\.\.\/shared\/roster\.js";/, "")
    .replace(/\bexport\s+class\s+/g, "class ")
    .replace(/\bexport\s+default\s+\{/, "const _defaultExport = {");
  const yhihEntry = vm.runInNewContext(`${yhihRunnable}\n_defaultExport;`, {
    console, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, RegExp, Error, Promise,
    URL, Headers, Request, Response, crypto, TextEncoder, TextDecoder, Uint8Array, setTimeout, clearTimeout,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isFinite, isNaN, atob, btoa, AbortSignal,
    resolveRole, parseAdminLogins, constantTimeEqual,
    METALAB_BOOTH_ID_SET, SEED_LAB_ROSTER, validateRosterUpdate, sanitizeCachedRoster, deriveBoothOwnersByBooth, canEditBoothWithRoster
  });
  const capturedHeaders = [];
  const fakeEnv = {
    WORLD_ROOM: {
      getByName() {
        return {
          async fetch(reqOrUrl) {
            const urlStr = typeof reqOrUrl === "string" ? reqOrUrl : reqOrUrl.url;
            if (urlStr.includes("/internal/verify-ws-token")) {
              return Response.json({ ok: true, kind: "github", name: "Alice", ghLogin: "alice", ownerKey: "alice", isAdmin: false });
            }
            capturedHeaders.push({
              path: new URL(reqOrUrl.url).pathname,
              admin: reqOrUrl.headers.get("X-YHIH-Auth-Admin"),
              gh: reqOrUrl.headers.get("X-YHIH-Auth-Gh")
            });
            return Response.json({ ok: true });
          }
        };
      }
    }
  };
  await yhihEntry.fetch(
    new Request("https://yhih.example/ws?world=main&gt=ghs_member_tok&cid=c1", {
      headers: { Upgrade: "websocket", "X-YHIH-Auth-Admin": "1" }
    }),
    fakeEnv
  );
  await yhihEntry.fetch(
    new Request("https://yhih.example/api/action?world=main", {
      method: "POST",
      headers: { "X-YHIH-Ticket": "ghs_member_tok", "X-YHIH-Auth-Admin": "1" },
      body: "{}"
    }),
    fakeEnv
  );
  assert.deepEqual(capturedHeaders, [
    { path: "/ws", admin: "0", gh: "alice" },
    { path: "/api/action", admin: "0", gh: "alice" }
  ]);

  // 13. default.fetch preserves 503 status from /internal/verify-ws-token on /ws
  const frozenWsRes = await yhihEntry.fetch(
    new Request("https://yhih.example/ws?world=home-new&gt=ghs_member_tok&cid=c2", { headers: { Upgrade: "websocket" } }),
    {
      WORLD_ROOM: {
        getByName() {
          return {
            async fetch() { return Response.json({ ok: false, error: "frozen" }, { status: 503 }); }
          };
        }
      }
    }
  );
  assert.equal(frozenWsRes.status, 503, "default.fetch must preserve 503 from verify-ws-token");

  // 14. Post-await freeze TOCTOU re-check returns 503 if world freezes mid-flight during GitHub verify
  const origFetchToctou = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith("/user")) {
      srcQuery("INSERT OR REPLACE INTO meta (k, v) VALUES ('read_only', '1')");
      return new Response(JSON.stringify({ login: "calmbird", name: "Prof. Kang" }), { status: 200 });
    }
    if (u.includes("/user/memberships/orgs/dilab-pnu")) {
      return new Response(JSON.stringify({ state: "active", role: "admin" }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 404 });
  };
  try {
    const midFreezeRes = await srcRoom.fetch(
      new Request("https://yhih.example/api/member-links", {
        method: "POST",
        headers: { Authorization: "Bearer gho_toctou_freeze_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "link", memberName: "강준희" })
      })
    );
    assert.equal(midFreezeRes.status, 503, "Post-await isWorldReadOnly re-check must reject mid-flight freeze with 503");
  } finally {
    globalThis.fetch = origFetchToctou;
    srcQuery("INSERT OR REPLACE INTO meta (k, v) VALUES ('read_only', '0')");
  }

  // 15. One-time tickets_owner_only_v1 clears legacy is_admin=1 tickets on DO boot
  const { DatabaseSync } = await import("node:sqlite");
  const WorldRoomCls = loadWorldRoomClass();
  const migDb = new DatabaseSync(":memory:");
  migDb.exec(`
    CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE gh_ws_tickets (token TEXT PRIMARY KEY, gh_login TEXT NOT NULL, gh_name TEXT NOT NULL DEFAULT '', is_admin INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL DEFAULT 0);
    INSERT INTO gh_ws_tickets (token, gh_login, gh_name, is_admin, created_at, expires_at) VALUES ('ghs_old', 'legacy', 'Legacy', 1, 1, 9999999999999);
  `);
  let migReady = null;
  new WorldRoomCls(
    {
      storage: {
        sql: {
          exec(text, ...binds) {
            const rows = binds.length === 0 && /;\s*\S/.test(text) ? (migDb.exec(text), []) : migDb.prepare(text).all(...binds);
            return { toArray: () => rows, one: () => rows[0] };
          }
        },
        setAlarm: async () => {},
        deleteAlarm: async () => {}
      },
      getWebSockets: () => [],
      blockConcurrencyWhile: (fn) => { migReady = fn(); },
      setWebSocketAutoResponse: () => {}
    },
    {}
  );
  await migReady;
  assert.equal(migDb.prepare("SELECT is_admin FROM gh_ws_tickets WHERE token = 'ghs_old'").get().is_admin, 0);
  assert.equal(migDb.prepare("SELECT v FROM meta WHERE k = 'tickets_owner_only_v1'").get().v, "1");

  // 16. Import schedules guest block expiry alarm when timed guest blocks are imported
  const futureExp = Date.now() / 1000 + 300;
  const timedNdjson = [
    JSON.stringify({ header: true, version: 1, worldId: "main", tables: ["diff_add"], rowCounts: { diff_add: 1 } }),
    JSON.stringify({ table: "diff_add", row: { k: "46,4,46", block_id: "stone", guest_cid: "g9", expires_at: futureExp, author_key: "g9", placed_at: 100 } })
  ].join("\n") + "\n";
  const prevAlarmLen = dstAlarms.length;
  const timedImp = await dstRoom.fetch(
    new Request("https://yhih.example/api/admin/import", {
      method: "POST",
      headers: { "Content-Type": "application/x-ndjson", "X-YHIH-Migration-Token": "dst_mig_tok_123" },
      body: timedNdjson
    })
  );
  assert.equal(timedImp.status, 200);
  assert.ok(dstAlarms.length > prevAlarmLen && typeof dstAlarms.at(-1) === "number", "Import with timed guest block must schedule expiry alarm");
});

test("Phase 2 Step 2C: YHIH single roster SSOT — zero constructor fetch, lazy single-flight fetch, POST /api/roster-refresh, race/503/TOCTOU, rename re-link & ordering", async () => {
  // Frozen 12-active fixture so normal #admin edits to live content/people.json never break CI count assertions.
  const realPeople = {
    pi: { id: "joonhee-kang", nameKo: "강준희", nameEn: "Joonhee Kang", faceUv: "assets/face_uv_01.jpg", boothIds: ["pi"], active: true },
    memberGroups: [
      { titleKo: "박사과정", titleEn: "Ph.D.", members: [{ id: "minkyung-kim", name: "Minkyung Kim", nameKo: "김민경", faceUv: "", boothIds: [], active: false }] },
      {
        titleKo: "석박사통합과정",
        titleEn: "Integrated",
        members: [
          { id: "gaheun-shin", name: "Gaheun Shin (Lab Head)", nameKo: "신가흔 (Lab Head)", faceUv: "assets/face_uv_06.jpg", boothIds: ["kg"], active: true },
          { id: "mugeun-son", name: "Mu Geun Son", nameKo: "손무근", faceUv: "assets/face_uv_04.jpg", boothIds: ["lmo"], active: true },
          { id: "hyeonji-shin", name: "Hyeonji Shin", nameKo: "신현지", faceUv: "assets/face_uv_05.jpg", boothIds: ["kg"], active: true },
          { id: "unhwan-lee", name: "Un Hwan Lee", nameKo: "이운환", faceUv: "assets/face_uv_07.jpg", boothIds: ["lime"], active: true }
        ]
      },
      {
        titleKo: "석사과정",
        titleEn: "M.S.",
        members: [
          { id: "soyun-lee", name: "Soyun Lee", nameKo: "이소윤", faceUv: "assets/face_uv_08.jpg", boothIds: ["sac"], active: true },
          { id: "seongho-lee", name: "Seongho Lee", nameKo: "이성호", faceUv: "assets/face_uv_09.jpg", boothIds: ["aibat"], active: true },
          { id: "bokyeong-kim", name: "Bokyeong Kim", nameKo: "김보경", faceUv: "assets/face_uv_10.jpg", boothIds: ["kg"], active: true },
          { id: "huiyeol-lee", name: "Huiyeol Lee", nameKo: "이희열", faceUv: "assets/face_uv_11.jpg", boothIds: ["sac", "hpc"], active: true }
        ]
      },
      {
        titleKo: "학부연구생",
        titleEn: "Undergrad",
        members: [
          { id: "sohyun-suk", name: "Sohyun Suk", nameKo: "석소현", faceUv: "assets/face_uv_12.jpg", boothIds: ["kg"], active: true },
          { id: "hyeokjin-seo", name: "Hyeok Jin Seo", nameKo: "서혁진", faceUv: "assets/face_uv_13.jpg", boothIds: ["kg"], active: true },
          { id: "chaeyun-jin", name: "Chaeyun Jin", nameKo: "진채윤", faceUv: "assets/face_uv_14.jpg", boothIds: ["robot"], active: true }
        ]
      }
    ],
    alumni: []
  };
  const origFetch = globalThis.fetch;
  const fetchLog = [];
  let ghPeoplePayload = structuredClone(realPeople);
  let sitePayload = structuredClone(realPeople);
  let siteMode = "ok";
  let ghContentsOmitBody = false;
  let onGhPeopleFetch = null;
  let holdSiteFetch = null;
  let holdGhFetchForTok = null;

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    fetchLog.push({ url: u, method: (init && init.method) || "GET" });
    if (u.endsWith("/content/people.json")) {
      if (holdSiteFetch) {
        const waiter = holdSiteFetch;
        holdSiteFetch = null;
        await waiter;
      }
      if (siteMode === "503") return new Response("Service Unavailable", { status: 503 });
      return Response.json(sitePayload);
    }
    if (u.endsWith("/user")) {
      const auth = (init && init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
      if (auth.includes("outsider")) return Response.json({ login: "outsider_x", name: "Outsider" }, { status: 200 });
      if (auth.includes("newstudent")) return Response.json({ login: "new-student", name: "New Student" }, { status: 200 });
      if (auth.includes("lookalike")) return Response.json({ login: "newstudent", name: "Lookalike" }, { status: 200 });
      if (auth.includes("editor2")) return Response.json({ login: "editor_two", name: "Editor Two" }, { status: 200 });
      return Response.json({ login: "editor_member", name: "Editor Member" }, { status: 200 });
    }
    if (u.includes("/user/memberships/orgs/dilab-pnu")) {
      const auth = (init && init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
      if (auth.includes("outsider")) return Response.json({ message: "Not Found" }, { status: 404 });
      return Response.json({ state: "active", role: "member" }, { status: 200 });
    }
    if (u.includes("/repos/dilab-pnu/dilab-pnu.github.io/contents/content/people.json")) {
      const auth = (init && init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
      const snapPayload = structuredClone(ghPeoplePayload);
      if (holdGhFetchForTok && auth.includes(holdGhFetchForTok.tok)) {
        const waiter = holdGhFetchForTok.promise;
        holdGhFetchForTok = null;
        await waiter;
      }
      if (onGhPeopleFetch) {
        const fn = onGhPeopleFetch;
        onGhPeopleFetch = null;
        fn();
      }
      const b64 = Buffer.from(JSON.stringify(snapPayload), "utf8").toString("base64");
      if (ghContentsOmitBody) {
        return Response.json({ sha: "blob_sha_people_1", content: "" }, { status: 200 });
      }
      return Response.json({ sha: "abc123", content: b64 }, { status: 200 });
    }
    if (u.includes("/repos/dilab-pnu/dilab-pnu.github.io/git/blobs/blob_sha_people_1")) {
      const b64 = Buffer.from(JSON.stringify(ghPeoplePayload), "utf8").toString("base64");
      return Response.json({ sha: "blob_sha_people_1", content: b64 }, { status: 200 });
    }
    if (u.includes("/repos/dilab-pnu/dilab-pnu.github.io")) {
      const auth = (init && init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
      if (auth.includes("outsider")) {
        return Response.json({ permissions: { push: false, maintain: false, admin: false } }, { status: 200 });
      }
      return Response.json({ permissions: { push: true, maintain: false, admin: false } }, { status: 200 });
    }
    return Response.json({ message: "Not Found" }, { status: 404 });
  };

  try {
    // 1) Constructor blockConcurrencyWhile MUST make zero external fetch() calls (pass env in 2nd slot!)
    const main = await openWorldRoom(null, {
      SITE_CONTENT_ORIGIN: "https://dilab-pnu.github.io",
      PUBLISH_BRANCH: "develop"
    });
    assert.equal(fetchLog.length, 0, "DO constructor blockConcurrencyWhile must NEVER call fetch()");

    // 2) Lazy single-flight fetch on concurrent GET /api/member-links calls
    const [r1, r2] = await Promise.all([
      main.room.fetch(new Request("https://yhih.example/api/member-links")),
      main.room.fetch(new Request("https://yhih.example/api/member-links"))
    ]);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    const j1 = await r1.json();
    assert.equal(j1.roster.length, 12);
    assert.equal(
      fetchLog.filter((f) => f.url.endsWith("/content/people.json")).length,
      1,
      "Concurrent GET /api/member-links must coalesce into single-flight fetch"
    );

    // 3) POST /api/roster-refresh rejects unauthenticated (401) and non-members (403)
    const noAuth = await main.room.fetch(new Request("https://yhih.example/api/roster-refresh", { method: "POST" }));
    assert.equal(noAuth.status, 401);
    const outsiderRes = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_outsider_tok" }
      })
    );
    assert.equal(outsiderRes.status, 403);

    // 4) Interleaving race: slow stale GET /api/member-links (12 members) vs faster POST /api/roster-refresh (13 via blob fallback)
    //    must NOT roll back the 13-member roster!
    const linksBefore = main.room.sql.exec("SELECT member_name, gh_login FROM member_links").toArray();
    ghPeoplePayload = structuredClone(realPeople);
    ghPeoplePayload.memberGroups[3].members.push({
      id: "shinip-kim",
      name: "Shinip Kim",
      nameKo: "김신입",
      faceUv: "assets/uploads/face_uv_1735689600_a1b2_kim.jpg",
      boothIds: ["robot"],
      active: true,
      isAdmin: true,
      ghLogin: "attacker"
    });
    main.room._rosterFetchedAt = 0; // force TTL expiry so getRoster starts a slow CDN fetch
    let releaseSlowSite;
    holdSiteFetch = new Promise((r) => { releaseSlowSite = r; });
    const slowLinksPromise = main.room.fetch(new Request("https://yhih.example/api/member-links"));
    await new Promise((r) => setImmediate(r));

    ghContentsOmitBody = true; // also exercises >1MB blob fallback
    const refreshRes = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ roster: [{ id: "fake", isAdmin: true }] })
      })
    );
    ghContentsOmitBody = false;
    assert.equal(refreshRes.status, 200);
    const refreshJson = await refreshRes.json();
    assert.equal(refreshJson.count, 13);
    const shinip = refreshJson.roster.find((m) => m.id === "shinip-kim");
    assert.ok(shinip && shinip.nameKo === "김신입");
    assert.equal("isAdmin" in shinip, false);
    assert.equal("ghLogin" in shinip, false);

    // Release slow 12-member site fetch -> generation guard must ignore stale payload!
    releaseSlowSite();
    await slowLinksPromise;
    assert.equal(main.room.getCachedRosterSync().length, 13, "Stale getRoster() must not roll back fresher refreshRosterFromGitHub()");
    const linksAfter = main.room.sql.exec("SELECT member_name, gh_login FROM member_links").toArray();
    assert.equal(linksAfter.length, linksBefore.length, "Roster refresh must NEVER delete member_links");

    // 5) New member ("new-student") links & edits "robot"; hyphenless lookalike ("newstudent") is denied (403)
    const linkNew = await main.room.fetch(
      new Request("https://yhih.example/api/member-links", {
        method: "POST",
        headers: { Authorization: "Bearer gho_newstudent_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "link", memberName: "김신입" })
      })
    );
    assert.equal(linkNew.status, 200);
    const editRobot = await main.room.fetch(
      new Request("https://yhih.example/api/metalab-booths", {
        method: "POST",
        headers: { Authorization: "Bearer gho_newstudent_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ boothId: "robot", items: [], note: "Updated by new student" })
      })
    );
    assert.equal(editRobot.status, 200);
    const lookalikeEdit = await main.room.fetch(
      new Request("https://yhih.example/api/metalab-booths", {
        method: "POST",
        headers: { Authorization: "Bearer gho_lookalike_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ boothId: "robot", items: [], note: "Hyphenless spoofing" })
      })
    );
    assert.equal(lookalikeEdit.status, 403, "Hyphenless lookalike login must NOT inherit member_links booth ownership");
    const editKg = await main.room.fetch(
      new Request("https://yhih.example/api/metalab-booths", {
        method: "POST",
        headers: { Authorization: "Bearer gho_newstudent_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ boothId: "kg", items: [], note: "Unauthorized booth" })
      })
    );
    assert.equal(editKg.status, 403);

    // 6) >50% shrink guard returns 422 and preserves the 13-member DO meta roster
    const shrinkPayload = { pi: realPeople.pi, memberGroups: [{ members: realPeople.memberGroups[1].members.slice(0, 2) }], alumni: [] };
    const savedValidPayload = ghPeoplePayload;
    ghPeoplePayload = shrinkPayload;
    const shrinkRes = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor_tok" }
      })
    );
    assert.equal(shrinkRes.status, 422);
    const afterShrink = await (await main.room.fetch(new Request("https://yhih.example/api/member-links"))).json();
    assert.equal(afterShrink.roster.length, 13, "Rejected >50% shrink must leave valid DO roster intact");

    // 7) Cold-start DO with persisted meta['roster_cache_v1'] falls back cleanly when SITE_CONTENT_ORIGIN returns 503
    const persistedCache = main.room.sql.exec("SELECT v FROM meta WHERE k = 'roster_cache_v1'").toArray()[0].v;
    siteMode = "503";
    const coldDo = await openWorldRoom(null, {
      SITE_CONTENT_ORIGIN: "https://dilab-pnu.github.io",
      PUBLISH_BRANCH: "develop"
    });
    coldDo.room.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('roster_cache_v1', ?)", persistedCache);
    const coldLinks = await (await coldDo.room.fetch(new Request("https://yhih.example/api/member-links"))).json();
    assert.equal(coldLinks.roster.length, 13, "Cold DO must fall back to persisted SQLite meta roster on origin 503");

    // 8) Post-await isWorldReadOnly() TOCTOU re-check inside POST /api/roster-refresh returns 503 without persisting
    ghPeoplePayload = savedValidPayload;
    onGhPeopleFetch = () => {
      main.room.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('read_only', '1')");
    };
    const frozenRefresh = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor_tok" }
      })
    );
    assert.equal(frozenRefresh.status, 503, "Post-await read_only freeze must block roster persistence with 503");

    // Unfreeze for final rename + overlapping refresh ordering checks
    main.room.sql.exec("DELETE FROM meta WHERE k = 'read_only'");

    // 9) Overlapping refreshes finishing out of order: stalled v1 must NOT overwrite fresher v2
    const v1Payload = structuredClone(savedValidPayload);
    const v2Payload = structuredClone(savedValidPayload);
    v2Payload.memberGroups[3].members.push({
      id: "second-new",
      name: "Second New",
      nameKo: "박신입",
      faceUv: "",
      boothIds: ["aibat"],
      active: true
    });
    let releaseSlowRefresh;
    holdGhFetchForTok = {
      tok: "gho_editor_tok",
      promise: new Promise((r) => { releaseSlowRefresh = r; })
    };
    ghPeoplePayload = v1Payload;
    const pRefreshV1 = main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor_tok" }
      })
    );
    await new Promise((r) => setImmediate(r));
    ghPeoplePayload = v2Payload;
    const pRefreshV2 = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor2_tok" }
      })
    );
    assert.equal(pRefreshV2.status, 200);
    assert.equal((await pRefreshV2.json()).count, 14);
    releaseSlowRefresh();
    const resV1 = await pRefreshV1;
    assert.equal(resV1.status, 200);
    assert.equal(main.room.getCachedRosterSync().length, 14, "Older stalled refresh must not roll back fresher 14-member roster");

    // 10) Correcting a linked member's Korean name in #admin releases orphan member_links row so they can re-link cleanly
    const renamedPayload = structuredClone(v2Payload);
    const targetM = renamedPayload.memberGroups[3].members.find((m) => m.id === "shinip-kim");
    targetM.nameKo = "김신입수정";
    ghPeoplePayload = renamedPayload;
    const renameRefresh = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor2_tok" }
      })
    );
    assert.equal(renameRefresh.status, 200);
    const relinkRes = await main.room.fetch(
      new Request("https://yhih.example/api/member-links", {
        method: "POST",
        headers: { Authorization: "Bearer gho_newstudent_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "link", memberName: "김신입수정" })
      })
    );
    assert.equal(relinkRes.status, 200, "Orphan link for renamed member must be auto-released instead of 409-locking out");
    const relinkJson = await relinkRes.json();
    assert.equal(relinkJson.byLogin["new-student"], "김신입수정");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Phase 2 Step 2D: lazy CSS getRouteStyles(), loadStyleOnce() retry/DOM cleanup, reduced-motion cascade, and disabled game immersive guard", async () => {
  const vm = await import("node:vm");
  const appSrc = readRepoFile("js/app.js");
  const siteCss = readRepoFile("css/site.css");
  const pgCss = readRepoFile("css/playground.css");

  // 1) Reduced-motion rules for Playground animations live in playground.css after matrixCursorBlink (never overridden by lazy load order)
  assert.doesNotMatch(siteCss, /\.pg-loading-spinner,\s*\r?\n\s*\.matrix-cursor/);
  const blinkIdx = pgCss.indexOf("@keyframes matrixCursorBlink");
  const reducedIdx = pgCss.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(blinkIdx >= 0 && reducedIdx > blinkIdx, "playground.css must place prefers-reduced-motion after @keyframes matrixCursorBlink");

  // 2) Extract & execute loadStyleOnce + getRouteStyles behaviorally in VM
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

  let hasBottomNav = false;
  const headLinks = [];
  let failNextLoad = true;
  const sandbox = {
    ASSET_VER: "test1234",
    hasMembersHubBottomNav: () => hasBottomNav,
    document: {
      createElement: () => {
        const node = {
          rel: "",
          href: "",
          removed: false,
          remove() {
            this.removed = true;
            const idx = headLinks.indexOf(this);
            if (idx >= 0) headLinks.splice(idx, 1);
          }
        };
        return node;
      },
      head: {
        appendChild(el) {
          headLinks.push(el);
          queueMicrotask(() => {
            if (failNextLoad) {
              failNextLoad = false;
              el.onerror && el.onerror();
            } else {
              el.onload && el.onload();
            }
          });
        }
      }
    },
    Promise,
    Set,
    Error
  };
  const helperCode = `
    const stylePromiseCache = {};
    const loadedStyles = new Set();
    ${extractFn(appSrc, /function loadStyleOnce\(/)}
    ${extractFn(appSrc, /function getRouteStyles\(/)}
    ({ loadStyleOnce, getRouteStyles, loadedStyles, stylePromiseCache });
  `;
  const api = vm.runInNewContext(helperCode, sandbox);

  // Route style mapping across all routes (including PWA Members Hub bottom nav on playground)
  assert.deepEqual(Array.from(api.getRouteStyles("home")), []);
  assert.deepEqual(Array.from(api.getRouteStyles("members")), []);
  assert.deepEqual(Array.from(api.getRouteStyles("calendar")), ["css/hub.css?v=test1234"]);
  assert.deepEqual(Array.from(api.getRouteStyles("board")), ["css/hub.css?v=test1234"]);
  assert.deepEqual(Array.from(api.getRouteStyles("admin")), ["css/admin.css?v=test1234"]);
  hasBottomNav = false;
  assert.deepEqual(Array.from(api.getRouteStyles("playground")), ["css/playground.css?v=test1234"]);
  hasBottomNav = true;
  assert.deepEqual(Array.from(api.getRouteStyles("playground")), ["css/playground.css?v=test1234", "css/hub.css?v=test1234"]);

  // loadStyleOnce evicts cache & removes failed <link> on onerror, then succeeds cleanly on retry
  await assert.rejects(() => api.loadStyleOnce("css/hub.css?v=test1234"), /Failed to load stylesheet/);
  assert.equal(headLinks.length, 0, "Failed <link> node must be removed from document.head");
  assert.equal("css/hub.css?v=test1234" in api.stylePromiseCache, false, "Failed href must be evicted from stylePromiseCache");
  await api.loadStyleOnce("css/hub.css?v=test1234");
  assert.equal(api.loadedStyles.has("css/hub.css?v=test1234"), true);
  assert.equal(headLinks.length, 1);

  // 3) render() clears disabled pgActiveGame and guards isImmersivePg with !needLazyDomain && missingStyles.length === 0
  assert.match(appSrc, /if \(!needLazyDomain && state\.route === "playground" && state\.pgActiveGame\)/);
  assert.match(appSrc, /const isImmersivePg =\s*\r?\n\s*!needLazyDomain &&\s*\r?\n\s*missingStyles\.length === 0 &&/);
});
