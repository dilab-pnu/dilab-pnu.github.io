import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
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
    "js/app.js",
    "js/calendar.js",
    "js/board.js",
    "js/admin.js",
    "js/race.js",
    "tools/worker/dilab-oauth-worker.js",
    "tools/worker/yhih-multiplayer-worker.js"
  ];
  for (const rel of files) {
    execFileSync(process.execPath, ["--check", path.join(ROOT, rel)], { stdio: "pipe" });
  }
});

test("dilab-oauth-worker: /auth least-privilege scopes + CSRF nonce cookie & /callback CSRF rejection", async () => {
  const workerMod = await import(`file:///${path.join(ROOT, "tools/worker/dilab-oauth-worker.js").replace(/\\/g, "/")}`);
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
  const workerMod = await import(`file:///${path.join(ROOT, "tools/worker/dilab-oauth-worker.js").replace(/\\/g, "/")}`);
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
  const src = readRepoFile("tools/worker/dilab-oauth-worker.js");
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

test("yhih-multiplayer-worker: canEditBooth blocks GitHub display-name spoofing", () => {
  const src = readRepoFile("tools/worker/yhih-multiplayer-worker.js");
  const normCode = loadFunctionFromSource(src, /function normKey\(/);
  const ownersMatch = src.match(/const METALAB_BOOTH_OWNERS = \{[\s\S]*?\};/);
  assert.ok(ownersMatch, "METALAB_BOOTH_OWNERS must exist");
  const fnCode = loadFunctionFromSource(src, /function canEditBooth\(/);
  const ctx = {};
  vm.runInNewContext(`${normCode}\n${ownersMatch[0]}\n${fnCode}\nthis.canEditBooth = canEditBooth;`, ctx);

  // Outsider setting display name to a real member name must NOT gain edit access
  const spoofed = { ok: true, login: "random_outsider_999", name: "신가흔", isAdmin: false };
  assert.equal(ctx.canEditBooth("kg", spoofed, [], ""), false);

  // Verified linked member, matching non-admin login, and admin MUST be allowed
  const linked = { ok: true, login: "member_gh", name: "Anyone", isAdmin: false };
  assert.equal(ctx.canEditBooth("kg", linked, [], "신가흔"), true);
  assert.equal(ctx.canEditBooth("kg", { ok: true, login: "gaheun", name: "", isAdmin: false }, [], ""), true);
  assert.equal(ctx.canEditBooth("kg", { ok: true, login: "polar2251", name: "", isAdmin: true }, [], ""), true);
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
  const workerMod = await import(pathToFileURL(path.join(ROOT, "tools/worker/dilab-oauth-worker.js")).href);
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
  const workerMod = await import(pathToFileURL(path.join(ROOT, "tools/worker/dilab-oauth-worker.js")).href);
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
  const cssSrc = readRepoFile("css/styles.css");

  // ASSET_VER in app.js must match index.html preload and static asset query strings
  const appVerMatch = appSrc.match(/const ASSET_VER = "([^"]+)";/);
  assert.ok(appVerMatch, "ASSET_VER not found in js/app.js");
  const ver = appVerMatch[1];
  assert.ok(indexHtml.includes(`assets/home_q3.webp?v=${ver}`), `index.html preload must match ?v=${ver}`);
  assert.ok(indexHtml.includes(`css/styles.css?v=${ver}`), `styles.css must match ?v=${ver}`);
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
  const cssSrc = readRepoFile("css/styles.css");

  // Calendar: endDate input, endDate < date validation, busy double-submit guard, multi-day expansion, aria-live
  assert.match(calSrc, /id="cal-in-end-date"/);
  assert.match(calSrc, /if \(endDateVal && endDateVal < dateVal\)/);
  assert.match(calSrc, /if \(calState\.busy\) return;/);
  assert.match(calSrc, /while \(cur <= end && guard < 60\)/);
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
  const workerMod = await import(pathToFileURL(path.join(ROOT, "tools/worker/dilab-oauth-worker.js")).href);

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
  const workerMod = await import(pathToFileURL(path.join(ROOT, "tools/worker/dilab-oauth-worker.js")).href);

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
            const [tokenHash, login, name, avatarUrl, isMaintainer] = args;
            const nowIso = new Date().toISOString().replace("T", " ").slice(0, 19);
            const expIso = new Date(Date.now() + 180 * 86400000).toISOString().replace("T", " ").slice(0, 19);
            sessions.set(tokenHash, {
              token_hash: tokenHash,
              user_login: login,
              user_name: name,
              avatar_url: avatarUrl,
              is_maintainer: isMaintainer,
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
  const authEnd = appSrc.indexOf("  window.addEventListener(\"hashchange\", syncRouteFromHash);");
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
  const workerSrc = readRepoFile("tools/worker/dilab-oauth-worker.js");
  assert.match(workerSrc, /const SESSION_MAX_LIFETIME_DAYS = 180;/);
  assert.doesNotMatch(workerSrc, /"http:\/\/dilab\.pusan\.ac\.kr"/);

  // race.js must never send hub sessions (dls_) to the GitHub API
  assert.match(raceSrc, /readCachedMember\(\)/);
  assert.match(raceSrc, /!ghTok\.startsWith\("dls_"\)/);

  // Real 401/403 during background sync logs out instead of looping on "temporary delay"
  assert.match(calSrc, /calState\.token = refreshed \|\| ghTok;/);
  assert.match(boardSrc, /boardState\.token = refreshed \|\| ghTok;/);

  // Legacy gho_ token silently upgrades via /session/exchange
  const exchanged = await auth.exchangeHubSession("gho_legacy_token");
  assert.equal(exchanged, "dls_exchanged_999");
  assert.equal(auth.readHubSession(), "dls_exchanged_999");
});

test("YHIH security permission matrix (cid impersonation, ownership, empty room, guest cap, pavilion) & client PBR/flight/minimap", async () => {
  const vm = await import("node:vm");
  const workerSrc = readRepoFile("tools/worker/yhih-multiplayer-worker.js");
  const runnable = workerSrc
    .replace(/import\s+\{\s*DurableObject\s*\}\s+from\s+"cloudflare:workers";/, "class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }")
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
    Response,
    Request,
    Headers,
    crypto: globalThis.crypto,
    WebSocketRequestResponsePair: class { constructor(a, b) { this.a = a; this.b = b; } },
    setTimeout,
    clearTimeout
  };
  vm.runInNewContext(`${runnable}\nthis.WorldRoom = WorldRoom;`, sandbox);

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
    const room = new sandbox.WorldRoom(ctx, {});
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

  const adminAuth = { authKind: "github", verifiedGhLogin: "polar2251", verifiedName: "Huiyeol Lee", verifiedOwnerKey: "polar2251" };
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
  assert.equal(verJson.version, "0.5.1");
  assert.match(gameSrc, /const CLIENT_VERSION = "0\.5\.1";/);
});
