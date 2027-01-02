// Domain test suite: Public SPA routes (src/site/), Admin Studio (src/admin/), Hub (calendar/board), MetaLab, and repo-wide syntax/hardening checks.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { openWorldRoom } from "./helpers/cf_workers_runtime.mjs";
import {
  ROOT,
  readRepoFile,
  listJsFilesRecursive,
  readWorkerSources,
  readAllSiteCss,
  readAdminSources,
  readSiteSources,
  readMetalabSources,
  readRaceSources,
  readYhihClientSources,
  loadFunctionFromSource
} from "./helpers/repo_sources.mjs";
import { ALICE } from "./helpers/yhih_fixtures.mjs";

test("All modified JS & Worker files pass Node syntax check", () => {
  const files = [
    "js/config.js",
    "js/content-loader.js",
    "js/calendar.js",
    "js/board.js",
    ...listJsFilesRecursive("src"),
    ...listJsFilesRecursive("your-home-is-here/src"),
    "your-home-is-here/js/engine/yhih_core.js",
    "your-home-is-here/js/engine/yhih_registry.js",
    "workers/shared/auth.js",
    "workers/shared/roster.js",
    "workers/shared/world-layout.js",
    ...listJsFilesRecursive("workers/dilab-oauth/src"),
    ...listJsFilesRecursive("workers/yhih-multiplayer/src")
  ];
  for (const rel of files) {
    execFileSync(process.execPath, ["--check", path.join(ROOT, rel)], { stdio: "pipe" });
  }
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

  const appSrc = readSiteSources();
  assert.match(appSrc, /window\.DILabAuth\s*=/);
  assert.match(appSrc, /rawHash\.includes\("oauth_token="\)/);

  const yhihHtml = readRepoFile("your-home-is-here/index.html");
  assert.match(yhihHtml, /\.\.\/js\/three\.min\.js/);
  assert.equal(fs.existsSync(path.join(ROOT, "your-home-is-here/js/three.min.js")), false);
});

test("Admin Studio: full member & alumni profile editor and org-wide batch permission controls", () => {
  const adminSrc = readAdminSources();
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

  const appSrc = readSiteSources();
  assert.match(appSrc, /member\.email \|\| \(member\.links && member\.links\.length\)/);
  assert.match(appSrc, /members-edit-shortcut-btn/);
});

test("Cache-version sync, accessibility, and Admin/Visitor guardrails", () => {
  const indexHtml = readRepoFile("index.html");
  const appSrc = readSiteSources();
  const adminSrc = readAdminSources();
  const cssSrc = readAllSiteCss();

  // ASSET_VER in app.js must match index.html preload and static asset query strings
  const appVerMatch = appSrc.match(/const ASSET_VER = "([^"]+)";/);
  assert.ok(appVerMatch, "ASSET_VER not found in src/site/state.js");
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
  assert.ok(indexHtml.includes(`src/site/index.js?v=${ver}`), `src/site/index.js must match ?v=${ver}`);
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
  const appSrc = readSiteSources();
  assert.match(calSrc, /href="#calendar"[\s\S]*href="#board"[\s\S]*href="#playground"[\s\S]*id="cal-mobile-add-btn"/);
  assert.match(boardSrc, /href="#calendar"[\s\S]*href="#board"[\s\S]*href="#playground"[\s\S]*id="board-mobile-compose-btn"/);
  assert.match(appSrc, /href="#calendar"[\s\S]*href="#board"[\s\S]*href="#playground"[\s\S]*id="pg-mobile-compose-btn"/);
  assert.match(boardSrc, /dilab_board_open_compose/);
});

test("Playground history, like label, viewport-fit, mobile CTA and calendar PWA prompt fixes", async () => {
  const appSrc = readSiteSources();
  const cssSrc = readAllSiteCss();
  const calSrc = readRepoFile("js/calendar.js");
  const pgMod = await import(pathToFileURL(path.join(ROOT, "src/site/routes/playground.js")).href);
  const stateMod = await import(pathToFileURL(path.join(ROOT, "src/site/state.js")).href);
  const utilMod = await import(pathToFileURL(path.join(ROOT, "src/site/util.js")).href);

  // Launching a game pushes its own #playground entry; entering #playground from another route
  // takes the game from history.state (null => hub); popstate syncs hub <-> game.
  assert.match(appSrc, /history\.pushState\(\{ pgGame: nextGame, pgPushed: true \}, "", "#playground"\)/);
  const syncSrc = loadFunctionFromSource(appSrc, /function syncRouteFromHash\(/);
  assert.match(syncSrc, /if \(nextRoute === "playground" && state\.route !== "playground"\) \{\s*\/\/[^\n]*\n\s*state\.pgActiveGame = \(window\.history\.state && window\.history\.state\.pgGame\) \|\| null;/);
  assert.match(appSrc, /window\.addEventListener\("popstate", \(\) => \{/);
  const runLeave = (histState) => {
    const calls = [];
    const prevWin = globalThis.window;
    const prevRender = stateMod.runtime.render;
    const prevGame = stateMod.state.pgActiveGame;
    const prevSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = undefined;
    globalThis.window = {
      history: {
        state: histState,
        back: () => calls.push("back"),
        replaceState: (s, t, u) => calls.push(`replace:${u}`)
      },
      scrollTo: () => {}
    };
    stateMod.runtime.render = () => calls.push("render");
    stateMod.state.pgActiveGame = "proctor_race";
    try {
      pgMod.leavePlaygroundGame();
      return { calls, game: stateMod.state.pgActiveGame };
    } finally {
      stateMod.state.pgActiveGame = prevGame;
      stateMod.runtime.render = prevRender;
      globalThis.setTimeout = prevSetTimeout;
      if (prevWin === undefined) delete globalThis.window;
      else globalThis.window = prevWin;
    }
  };
  assert.deepEqual(runLeave({ pgGame: "proctor_race", pgPushed: true }), { calls: ["back"], game: "proctor_race" });
  assert.deepEqual(runLeave(null), { calls: ["replace:#playground", "render"], game: null });
  for (const exitSite of [/window\.__dilabExitPlaygroundGame = \(\) => \{[\s\S]{0,200}?leavePlaygroundGame\(\);/, /const leaveNow = \(\) => leavePlaygroundGame\(\);/]) {
    assert.match(appSrc, exitSite);
  }

  // Like pill text follows liked state and language instead of a hardcoded "Liked".
  assert.doesNotMatch(appSrc, /<span class="pg-like-label">Liked<\/span>/);
  const prevLang = stateMod.state.lang;
  stateMod.state.lang = "en";
  try {
    assert.equal(utilMod.likeLabelText(false), "Like");
    assert.equal(utilMod.likeLabelText(true), "Liked");
  } finally {
    stateMod.state.lang = prevLang;
  }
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

test("Board photo Blob URL, race viewport-fit, admin keep-all, and mobile layout fixes", () => {
  const boardSrc = readRepoFile("js/board.js");
  const raceSrc = readRaceSources();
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
  const appSrc = readSiteSources();
  const gameSrc = readYhihClientSources();
  assert.match(appSrc, /skipLink\.addEventListener\("click", \(e\) => \{\s*e\.preventDefault\(\);\s*const mainEl = dom\.getMain\(\);\s*if \(mainEl\) \{\s*mainEl\.setAttribute\("tabindex", "-1"\);\s*mainEl\.focus\(\);/);
  assert.match(appSrc, /closest\("a\.hero-software-link"\)\) state\.swTool = "atmos";/);
  const selSrc = loadFunctionFromSource(gameSrc, /function highlightActiveSlot\(/);
  assert.match(selSrc, /hotbarEl\.scrollLeft = right - hotbarEl\.clientWidth \+ 4;/);
  assert.doesNotMatch(selSrc, /scrollIntoView/);
});

test("MetaLab: open HUD drawer stacks above top-left pills and zone 05/06 readout labels are localized", () => {
  const css = readRepoFile("css/playground.css");
  const app = readSiteSources();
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
  const pg = readMetalabSources();
  const app = readSiteSources();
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
  const appSrc = readSiteSources();
  const pg3dSrc = readMetalabSources();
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
  assert.match(appSrc, /y === "all" \? "All" : y === "earlier" \? "2021 &amp; Earlier" : y/);
  assert.match(appSrc, /state\.lang === "ko" \? "조건에 맞는 논문이 없습니다\." : "No publications matched your filter\."/);
});

test("Repo security, media, ICS, and identity hardening regressions", async () => {
  const yhihWorker = readWorkerSources("workers/yhih-multiplayer/src", ["workers/shared/world-layout.js"]);
  const oauthWorker = readWorkerSources("workers/dilab-oauth/src");
  const adminSrc = readAdminSources();
  const calSrc = readRepoFile("js/calendar.js");
  const boardSrc = readRepoFile("js/board.js");
  const appSrc = readSiteSources();
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const pg3dSrc = readMetalabSources();
  const coreSrc = readRepoFile("your-home-is-here/js/engine/yhih_core.js");
  const labObjSrc = readRepoFile("your-home-is-here/js/engine/yhih_lab_objects.js");
  const avatarSrc = readRepoFile("your-home-is-here/js/engine/yhih_avatar.js");
  const gameSrc = readYhihClientSources();
  const raceSrc = readRaceSources();
  const orbitSrc = readRepoFile("js/orbit3d.js");
  const faceCropSrc = readRepoFile("js/face-crop.js");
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

test("Lazy CSS getRouteStyles(), loadStyleOnce() retry/DOM cleanup, reduced-motion cascade, and disabled game immersive guard", async () => {
  const appSrc = readSiteSources();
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

test("All 9 Native ESM site routes render cleanly against live content/*.json in EN and KO", async () => {
  const stateMod = await import(pathToFileURL(path.join(ROOT, "src/site/state.js")).href);
  const pgMod = await import(pathToFileURL(path.join(ROOT, "src/site/routes/playground.js")).href);
  const routeModules = {
    home: (await import(pathToFileURL(path.join(ROOT, "src/site/routes/home.js")).href)).renderHome,
    members: (await import(pathToFileURL(path.join(ROOT, "src/site/routes/members.js")).href)).renderMembers,
    research: (await import(pathToFileURL(path.join(ROOT, "src/site/routes/research.js")).href)).renderResearch,
    publications: (await import(pathToFileURL(path.join(ROOT, "src/site/routes/publications.js")).href)).renderPublications,
    software: (await import(pathToFileURL(path.join(ROOT, "src/site/routes/software.js")).href)).renderSoftware,
    news: (await import(pathToFileURL(path.join(ROOT, "src/site/routes/news.js")).href)).renderNews,
    photo: (await import(pathToFileURL(path.join(ROOT, "src/site/routes/photo.js")).href)).renderPhoto,
    location: (await import(pathToFileURL(path.join(ROOT, "src/site/routes/location.js")).href)).renderLocation,
    playground: pgMod.renderPlayground
  };
  const labData = {};
  for (const domain of ["site", "people", "publications", "news", "research", "photos", "software", "games"]) {
    Object.assign(labData, JSON.parse(readRepoFile(`content/${domain}.json`)));
  }
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevFetch = globalThis.fetch;
  const prevSetTimeout = globalThis.setTimeout;
  const prevLang = stateMod.state.lang;
  const prevPg = stateMod.state.pgActiveGame;
  const prevSwTool = stateMod.state.swTool;
  const prevPubYear = stateMod.state.pubYear;
  const prevPubQuery = stateMod.state.pubQuery;
  const storeMap = new Map();
  globalThis.setTimeout = () => 0;
  globalThis.window = {
    LAB_DATA: labData,
    DILAB_CONFIG: { oauthApiOrigin: "https://dilab-oauth.example.workers.dev", yhihApiOrigin: "https://yhih-multiplayer.example.workers.dev" },
    localStorage: { getItem: (k) => storeMap.get(k) ?? null, setItem: (k, v) => storeMap.set(k, String(v)), removeItem: (k) => storeMap.delete(k) },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    location: { hash: "#home", origin: "https://dilab-pnu.github.io" },
    navigator: {}
  };
  globalThis.document = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => []
  };
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ online: 0, worlds: [] }) });
  try {
    stateMod.state.pgActiveGame = null;
    for (const lang of ["en", "ko"]) {
      stateMod.state.lang = lang;
      for (const [name, fn] of Object.entries(routeModules)) {
        const html = fn();
        assert.equal(typeof html, "string", `Route ${name} (${lang}) must return HTML string`);
        assert.ok(html.length > 100, `Route ${name} (${lang}) rendered suspiciously short HTML (${html.length} chars)`);
      }
      for (const gameId of ["superliminal", "proctor_race", "your_home_is_here"]) {
        stateMod.state.pgActiveGame = gameId;
        const gameHtml = pgMod.renderPlayground();
        assert.equal(typeof gameHtml, "string", `Playground game ${gameId} (${lang}) must render HTML`);
        assert.ok(gameHtml.length > 100, `Playground game ${gameId} (${lang}) rendered suspiciously short HTML`);
      }
      stateMod.state.pgActiveGame = null;
    }
    // Research orbit: only papers with a first or co-first (†) author on the roster; the PI's own go to the core.
    const { getOrbitModel } = await import(pathToFileURL(path.join(ROOT, "src/site/routes/research.js")).href);
    const roster = JSON.parse(readRepoFile("content/people.json"));
    const bare = (n) => n.replace(/\(.*?\)|[*†]/g, "").trim();
    const labNames = new Set([...roster.memberGroups.flatMap((g) => g.members), ...roster.alumni].flatMap((m) => [m.name, ...(m.aliases || [])].map(bare)));
    const orbit = getOrbitModel();
    const firstAuthors = (p) => {
      const names = p.authors.split(/,| and /).map((n) => n.replace(/^\s*and /, "").trim()).filter(Boolean);
      return (names[0].includes("†") ? names.filter((n, i) => !i || n.includes("†")) : names.slice(0, 1)).map(bare);
    };
    const labLed = (p) => firstAuthors(p).some((n) => labNames.has(n));
    assert.ok(orbit.nodes.length > 0 && orbit.core.length > 0);
    assert.ok(orbit.nodes.every((n) => labLed(n.paper) && n.shell >= 1 && n.shell <= 3));
    assert.ok(orbit.core.every((p) => firstAuthors(p).includes(roster.pi.nameEn)));
    const pubs = JSON.parse(readRepoFile("content/publications.json"));
    const expected = (pubs.publications || pubs).filter(labLed).length;
    assert.equal(orbit.nodes.length, expected, "No lab-led paper may be missing from the orbit");

    // Software badge4 regression: ATMOS omits empty badge4 (no duplicate Works With), KANG-D3 keeps Zenodo DOI
    stateMod.state.lang = "en";
    stateMod.state.swTool = "atmos";
    const atmosHtml = routeModules.software();
    const atmosBadgeRow = atmosHtml.match(/<div class="sw-badge-row">([\s\S]*?)<\/div>/)?.[1] || "";
    assert.ok(atmosBadgeRow.length > 0, "ATMOS must render .sw-badge-row");
    assert.doesNotMatch(atmosBadgeRow, /<span class="sw-badge[^"]*">\s*<\/span>/, "ATMOS must not render empty sw-badge spans");
    assert.doesNotMatch(atmosBadgeRow, /Claude Code/, "ATMOS badge row must not duplicate Works With tools");
    stateMod.state.swTool = "kangd3";
    const kangd3Html = routeModules.software();
    const kangd3BadgeRow = kangd3Html.match(/<div class="sw-badge-row">([\s\S]*?)<\/div>/)?.[1] || "";
    assert.match(kangd3BadgeRow, /Zenodo DOI/, "KANG-D3 badge row must retain Zenodo DOI");

    // Theme-color & journal CSS regression guards
    const indexHtml = readRepoFile("index.html");
    const siteIndexSrc = readRepoFile("src/site/index.js");
    const siteCss = readRepoFile("css/site.css");
    const homeSrc = readRepoFile("src/site/routes/home.js");
    assert.match(indexHtml, /<meta name="theme-color" content="#ffffff">/, "index.html theme-color must match white journal header");
    assert.doesNotMatch(siteIndexSrc, /themeMeta\.setAttribute\("content",[^)]*#0b111a/, "src/site/index.js must not revert theme-color to #0b111a");
    assert.doesNotMatch(siteCss, /\.hero-obsidian\b|\.flagship-pub/, "css/site.css must not retain dead pre-journal rules");
    assert.doesNotMatch(siteCss, /\.hero-software-link:hover\s*\{[^}]*(?:#f1f5f9|#7dd3fc)/, "hero-software-link hover must not use dark-theme light colors");
    assert.match(siteCss, /\.journal figcaption \.hero-software-link\s*\{\s*display:\s*flex;/, "hero-software-link must sit on its own row below caption text");
    assert.match(siteCss, /\.journal figcaption \.hero-software-link:hover\s*\{[^}]*color:\s*var\(--accent-hover\);/, "hero-software-link hover must enforce high-contrast var(--accent-hover)");
    assert.match(siteCss, /\.journal figcaption \.hero-sw-mini-icon\s*\{[^}]*width:\s*18px;[^}]*height:\s*18px;/, "ATMOS mini icon must stay constrained to 18x18");
    assert.match(siteCss, /@media \(max-width:\s*900px\)[\s\S]*?\.journal figcaption \.hero-software-link\s*\{[^}]*min-height:\s*44px;/, "mobile hero-software-link must preserve 44px tap target");
    assert.match(homeSrc, /class="hero-software-link"[^>]*><img src="assets\/atmos_logo\.webp\?v=\$\{ASSET_VER\}"/, "Home caption link must include ATMOS mini icon");
    assert.match(siteCss, /\.journal-page \.sw-title-row\s*\{\s*align-items:\s*flex-start;\s*\}/, "css/site.css must top-align .sw-title-row icons");
    assert.match(siteCss, /@media \(max-width:\s*600px\)[\s\S]*?\.journal-page \.sw-badge:not\(:last-child\)::after\s*\{\s*display:\s*none;\s*\}/, "mobile badge rule must match :not(:last-child) specificity");

    // Journal Dossier Modal style guards (no legacy dark gradient header or rounded cyan pills)
    assert.match(siteCss, /\.dossier-head\s*\{[^}]*background:\s*#ffffff;/, "dossier header must use light journal white background");
    assert.doesNotMatch(siteCss, /\.dossier-head\s*\{[^}]*linear-gradient\(/, "dossier header must not use legacy dark navy gradient");
    assert.match(siteCss, /\.dossier-dialog\s*\{[^}]*--journal-serif:/, "dossier dialog must bind journal serif font token");
    assert.match(siteCss, /\.dossier-sec-title\s*\{[^}]*border-top:\s*2px solid #1a1f27;/, "dossier sections must use 2px top editorial rule");
    assert.match(siteCss, /\.dossier-pub-meta \.pub-if-badge[\s\S]*?\.dossier-pub-meta \.pub-link\s*\{[^}]*border:\s*0;/, "dossier pub badges and DOI link must be flat inline links");
    assert.doesNotMatch(siteCss, /\.dossier-pub-meta \.pub-if-badge,\s*\r?\n\.dossier-pub-meta \.dossier-role-pill,\s*\r?\n\.dossier-pub-meta \.pub-link\s*\{[^}]*display:\s*inline;/, "dossier .pub-link must not override mobile inline-flex 44px touch target");
    assert.match(siteCss, /@media \(max-height:\s*600px\)[\s\S]*?\.dossier-dialog\s*\{[^}]*overflow-y:\s*auto;/, "short/landscape viewports must scroll full dossier dialog");
    assert.match(siteCss, /\.journal-page \.search-input:focus-visible\s*\{[^}]*outline:\s*2px solid transparent;/, "search input focus must preserve forced-colors transparent outline");
    assert.match(siteCss, /\.journal-page \.pub-suggest-list\s*\{[^}]*position:\s*absolute;/, "pub-suggest-list must be positioned below search wrap");
    assert.match(siteCss, /\.journal-page \.pub-suggest-list\[hidden\]\s*\{\s*display:\s*none;\s*\}/, "hidden pub-suggest-list must stay hidden");
    assert.match(siteCss, /@media \(forced-colors:\s*active\)[\s\S]*?\.journal-page \.pub-suggest-item\.active\s*\{[^}]*Highlight/, "forced-colors active option must use Highlight system colors");
    assert.match(siteCss, /@media \(max-width:\s*600px\)[\s\S]*?\.journal-page \.pub-suggest-item\s*\{[^}]*min-height:\s*44px;/, "mobile pub-suggest-item must meet 44px touch target");

    // Publications search autocomplete behavior: authors (EN + KO + alias), co-authors, title keywords, journals, count parity, XSS, and combobox DOM lifecycle
    const pubMod = await import(pathToFileURL(path.join(ROOT, "src/site/routes/publications.js")).href);
    assert.doesNotMatch(pubMod.renderPublications(), /aria-activedescendant=""/, "initial #pub-search must not emit invalid empty aria-activedescendant");
    assert.deepEqual(pubMod.getPubSearchSuggestions("", 8, "all"), [], "empty query yields no suggestions");
    const koAuthorSugg = pubMod.getPubSearchSuggestions("김민경", 8, "all");
    assert.ok(koAuthorSugg.some((s) => s.type === "author" && s.value === "Min Kyung Kim" && s.sub === "김민경" && s.count >= 1), "Korean member name must resolve to English author suggestion");
    const aliasSugg = pubMod.getPubSearchSuggestions("Hyeon Ji Shin", 8, "all");
    assert.ok(aliasSugg.some((s) => s.type === "author" && s.value === "Hyeonji Shin" && s.count >= 1), "Member alias must suggest canonical author name");
    stateMod.state.pubYear = "all";
    stateMod.state.pubQuery = "Hyeon Ji Shin";
    const aliasDirectCount = (pubMod.buildPubResultsHtml().match(/class="pub-item"/g) || []).length;
    assert.equal(aliasDirectCount, aliasSugg.find((s) => s.value === "Hyeonji Shin").count, "Direct alias query must match suggestion count instead of returning 0");
    const journalSugg = pubMod.getPubSearchSuggestions("Nature", 8, "all");
    assert.ok(journalSugg.some((s) => s.type === "journal" && /Nature/i.test(s.value) && s.count >= 1), "Journal query must yield journal suggestions");
    const coAuthorSugg = pubMod.getPubSearchSuggestions("Jong Hun Sung", 8, "all");
    assert.ok(coAuthorSugg.some((s) => s.type === "author" && s.sub === "" && s.count >= 1), "Non-lab co-author must be suggested with empty sub");
    const titleSugg = pubMod.getPubSearchSuggestions("electroly", 8, "all");
    assert.ok(titleSugg.some((s) => s.type === "title" && /electrolyte/i.test(s.value) && s.count >= 1), "Title prefix must yield keyword suggestions");
    const enAuthorSugg = pubMod.getPubSearchSuggestions("Huiyeol", 8, "all");
    assert.ok(enAuthorSugg.length > 0 && enAuthorSugg[0].value === "Huiyeol Lee", "English lab author must rank first");
    for (const s of [koAuthorSugg[0], titleSugg[0], enAuthorSugg[0], journalSugg.find((x) => x.type === "journal")]) {
      stateMod.state.pubYear = "all";
      stateMod.state.pubQuery = s.value;
      const renderedItems = (pubMod.buildPubResultsHtml().match(/class="pub-item"/g) || []).length;
      assert.equal(renderedItems, s.count, `Suggestion "${s.value}" count (${s.count}) must match rendered pub-item count (${renderedItems})`);
    }
    stateMod.state.pubYear = "all";
    stateMod.state.pubQuery = "김민경";
    assert.ok((pubMod.buildPubResultsHtml().match(/class="pub-item"/g) || []).length >= 1, "Korean author query must directly filter publications");
    const y2026Sugg = pubMod.getPubSearchSuggestions("Kang", 8, "2026");
    if (y2026Sugg.length) {
      stateMod.state.pubYear = "2026";
      stateMod.state.pubQuery = y2026Sugg[0].value;
      const count2026 = (pubMod.buildPubResultsHtml().match(/class="pub-item"/g) || []).length;
      assert.equal(count2026, y2026Sugg[0].count, "2026-scoped suggestion count must match 2026 rendered results");
    }
    const xssHtml = pubMod.renderPubSuggestionsHtml(
      [{ type: "title", value: `<img src=x onerror=alert(1)>`, display: `<img src=x onerror=alert(1)>`, sub: "", count: 1 }],
      "onerror",
      0,
      false
    );
    assert.doesNotMatch(xssHtml, /<img\b/i, "Suggestion HTML must escape raw angle brackets");
    assert.match(xssHtml, /<mark>onerror<\/mark>/, "Suggestion HTML must highlight matched slice safely");

    // Behavioral combobox DOM wiring: keyboard nav, IME guard, scrollbar mousedown, and refocus suppression
    const listeners = (el) => {
      const map = new Map();
      el.addEventListener = (type, fn) => {
        if (!map.has(type)) map.set(type, []);
        map.get(type).push(fn);
      };
      el.dispatch = (type, ev = {}) => {
        const event = { prevented: false, preventDefault() { this.prevented = true; }, target: el, ...ev };
        for (const fn of map.get(type) || []) fn(event);
        return event;
      };
      return el;
    };
    const attrs = new Map();
    const mockResults = { innerHTML: "" };
    const mockInput = listeners({
      value: "",
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) ?? null,
      removeAttribute: (k) => attrs.delete(k),
      focus() { this.dispatch("focus"); }
    });
    const mockList = listeners({
      hidden: true,
      innerHTML: "",
      contains: () => false,
      querySelectorAll() {
        const matches = [...this.innerHTML.matchAll(/data-suggest-val="([^"]+)"/g)];
        return matches.map(() => ({
          classList: { toggle() {} },
          setAttribute() {}
        }));
      }
    });
    const prevGetById = globalThis.document.getElementById;
    globalThis.document.getElementById = (id) => (id === "pub-results" ? mockResults : null);
    try {
      stateMod.state.pubYear = "all";
      stateMod.state.pubQuery = "";
      pubMod.initPubSearchAutocomplete(mockInput, mockList);
      mockInput.value = "Kim";
      mockInput.dispatch("input", { target: mockInput });
      assert.equal(mockList.hidden, false, "typing 'Kim' must open suggestion list");
      assert.equal(attrs.get("aria-expanded"), "true");
      assert.equal(attrs.has("aria-activedescendant"), false, "no active option -> aria-activedescendant omitted");
      // Scrollbar/list-padding mousedown must prevent blur
      const scrollMd = mockList.dispatch("mousedown", { target: mockList });
      assert.equal(scrollMd.prevented, true, "mousedown on scrollable list must preventDefault to keep input focused");
      // ArrowDown selects option 0; IME Enter must be ignored
      mockInput.dispatch("keydown", { key: "ArrowDown" });
      assert.equal(attrs.get("aria-activedescendant"), "pub-opt-0");
      mockInput.dispatch("keydown", { key: "Enter", isComposing: true });
      assert.equal(mockInput.value, "Kim", "IME composing Enter must not apply suggestion");
      assert.equal(mockList.hidden, false);
      // Real Enter applies suggestion and refocus must NOT re-open the dropdown even for multi-match values
      mockInput.dispatch("keydown", { key: "Enter", isComposing: false });
      assert.equal(mockList.hidden, true, "applying suggestion + refocus must keep dropdown closed");
      assert.equal(attrs.get("aria-expanded"), "false");
      assert.equal(attrs.has("aria-activedescendant"), false);
      assert.ok(mockResults.innerHTML.includes("pub-item"), "applying suggestion must render filtered results");
      // Escape closes an open list
      mockInput.value = "Li";
      mockInput.dispatch("input", { target: mockInput });
      assert.equal(mockList.hidden, false);
      mockInput.dispatch("keydown", { key: "Escape" });
      assert.equal(mockList.hidden, true);
    } finally {
      globalThis.document.getElementById = prevGetById;
    }

    // Google Scholar profile links & monotonic scholarMetrics floor (OpenAlex never downgrades Google Scholar baseline)
    const peopleJson = readRepoFile("content/people.json");
    assert.match(indexHtml, /https:\/\/scholar\.google\.com\/citations\?user=4ggvV9oAAAAJ/, "Footer must link to Prof. Kang's Google Scholar profile");
    assert.match(peopleJson, /https:\/\/scholar\.google\.com\/citations\?user=4ggvV9oAAAAJ/, "PI profile must link to Google Scholar");
    assert.doesNotMatch(indexHtml, /OpenAlex Profile/, "Footer must not show OpenAlex Profile label");
    assert.doesNotMatch(pubMod.renderPublications(), /Citations \(OpenAlex\)/, "Publications metrics must not show OpenAlex label");
    const utilMod = await import(pathToFileURL(path.join(ROOT, "src/site/util.js")).href);
    const prevCitations = stateMod.state.scholarMetrics.citations;
    const prevHIndex = stateMod.state.scholarMetrics.hIndex;
    const prevFetchLocal = globalThis.fetch;
    assert.equal(stateMod.SCHOLAR_METRICS_CACHE_KEY, "dilab_openalex_metrics_v2", "Cache key must be bumped to v2 to clear stale lower OpenAlex caches");
    assert.ok(prevCitations >= 3792, `Default citations (${prevCitations}) must meet Google Scholar baseline`);
    assert.ok(prevHIndex >= 32, `Default hIndex (${prevHIndex}) must meet Google Scholar baseline`);
    try {
      let fetchCalls = 0;
      globalThis.fetch = async () => { fetchCalls++; return { ok: true, status: 200, json: async () => ({ cited_by_count: 2934, summary_stats: { h_index: 31 } }) }; };
      // 1) Cache hit with lower / invalid entries must hold floor without calling fetch
      storeMap.set(stateMod.SCHOLAR_METRICS_CACHE_KEY, JSON.stringify({ ts: Date.now(), citations: 2934, hIndex: 31 }));
      stateMod.state.scholarMetrics.citations = 3792;
      stateMod.state.scholarMetrics.hIndex = 32;
      await utilMod.fetchScholarMetrics();
      assert.equal(fetchCalls, 0, "Fresh localStorage cache must skip OpenAlex fetch");
      assert.equal(stateMod.state.scholarMetrics.citations, 3792, "Lower cached citations must not downgrade Google Scholar floor");
      assert.equal(stateMod.state.scholarMetrics.hIndex, 32, "Lower cached h-index must not downgrade Google Scholar floor");
      storeMap.set(stateMod.SCHOLAR_METRICS_CACHE_KEY, JSON.stringify({ ts: Date.now(), citations: "9999", hIndex: null }));
      await utilMod.fetchScholarMetrics();
      assert.equal(fetchCalls, 0);
      assert.equal(stateMod.state.scholarMetrics.citations, 3792, "Non-numeric cached citations must be ignored");
      assert.equal(stateMod.state.scholarMetrics.hIndex, 32, "Null cached h-index must be ignored");
      // 2) Live lower fetch & non-finite payload must preserve floor
      storeMap.clear();
      await utilMod.fetchScholarMetrics();
      assert.equal(fetchCalls, 1);
      assert.equal(stateMod.state.scholarMetrics.citations, 3792, "Lower OpenAlex citations must not downgrade Google Scholar floor");
      assert.equal(stateMod.state.scholarMetrics.hIndex, 32, "Lower OpenAlex h-index must not downgrade Google Scholar floor");
      storeMap.clear();
      globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ cited_by_count: NaN, summary_stats: { h_index: Infinity } }) });
      await utilMod.fetchScholarMetrics();
      assert.equal(stateMod.state.scholarMetrics.citations, 3792, "NaN citations must not corrupt scholarMetrics");
      assert.equal(stateMod.state.scholarMetrics.hIndex, 32, "Infinity h-index must not corrupt scholarMetrics");
      // 3) Higher live OpenAlex fetch upgrades monotonically
      storeMap.clear();
      globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ cited_by_count: 4200, summary_stats: { h_index: 35 } }) });
      await utilMod.fetchScholarMetrics();
      assert.equal(stateMod.state.scholarMetrics.citations, 4200, "Higher OpenAlex citations must monotonically upgrade metrics");
      assert.equal(stateMod.state.scholarMetrics.hIndex, 35, "Higher OpenAlex h-index must monotonically upgrade metrics");
    } finally {
      stateMod.state.scholarMetrics.citations = prevCitations;
      stateMod.state.scholarMetrics.hIndex = prevHIndex;
      globalThis.fetch = prevFetchLocal;
      storeMap.clear();
    }

    const npcs = pgMod.buildActivePlaygroundNpcs();
    assert.ok(Array.isArray(npcs) && npcs.length > 0, "buildActivePlaygroundNpcs() must resolve via getLabData() without bare LAB_DATA");
    for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
  } finally {
    stateMod.state.lang = prevLang;
    stateMod.state.pgActiveGame = prevPg;
    stateMod.state.swTool = prevSwTool;
    stateMod.state.pubYear = prevPubYear;
    stateMod.state.pubQuery = prevPubQuery;
    globalThis.setTimeout = prevSetTimeout;
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = prevFetch;
  }
});
