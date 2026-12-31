#!/usr/bin/env node
// DI Lab @ PNU — Zero-dependency deterministic asset cache-stamp tool.
// Usage:
//   node tools/stamp.mjs --write   # compute code hash and stamp index.html, your-home-is-here/index.html, js/app.js
//   node tools/stamp.mjs --check   # verify all local ?v= tokens match the code hash (CI gate; exits 1 on drift)
//   node tools/stamp.mjs --print   # print the computed 8-char hex stamp
//
// Deliberately EXCLUDES content/*.json and assets/ from hash inputs so #admin web edits
// committed directly from the browser never fail CI stamp checks.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const HASH_INPUT_FILES = [
  "css/tokens.css",
  "css/site.css",
  "css/hub.css",
  "css/admin.css",
  "css/playground.css",
  "js/config.js",
  "js/content-loader.js",
  "js/app.js",
  "js/admin.js",
  "js/calendar.js",
  "js/board.js",
  "js/race.js",
  "js/playground3d.js",
  "js/orbit3d.js",
  "js/face_crop.js",
  "your-home-is-here/index.html",
  "your-home-is-here/css/styles.css",
  "your-home-is-here/js/engine/yhih_registry.js",
  "your-home-is-here/js/engine/yhih_core.js",
  "your-home-is-here/js/engine/yhih_avatar.js",
  "your-home-is-here/js/engine/yhih_lab_objects.js",
  "your-home-is-here/js/props.js",
  "your-home-is-here/js/game.js"
];

const HTML_TARGETS = ["index.html", "your-home-is-here/index.html"];
const APP_JS_REL = "js/app.js";

// Match local relative asset paths with ?v=<token> inside quotes (never https:// external CDN URLs).
const LOCAL_ASSET_VER_RE = /(["'])(?!https?:\/\/|\/\/)([^"'?#\s]+?)\?v=([a-zA-Z0-9._-]+)\1/g;
// Check-only regex for js/app.js that also catches backtick template literals with hardcoded ?v= tokens.
const APP_STATIC_VER_RE = /(["'`])(?!https?:\/\/|\/\/)([^"'`?#\s]+?)\?v=([a-zA-Z0-9._-]+)\1/g;
const APP_ASSET_VER_RE = /(const\s+ASSET_VER\s*=\s*")([^"]+)(";\s*)/;

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function normalizeLf(str) {
  return str.replace(/\r\n/g, "\n");
}

export function computeCodeStamp() {
  const hash = crypto.createHash("sha256");
  for (const rel of HASH_INPUT_FILES) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) {
      throw new Error(`Missing hash input file: ${rel}`);
    }
    let text = normalizeLf(fs.readFileSync(abs, "utf8"));
    if (rel === APP_JS_REL) {
      text = text.replace(APP_ASSET_VER_RE, '$1__STAMP__$3');
    } else if (HTML_TARGETS.includes(rel)) {
      text = text.replace(LOCAL_ASSET_VER_RE, "$1$2?v=__STAMP__$1");
    }
    hash.update(`FILE:${rel}\n`);
    hash.update(text);
    hash.update("\n");
  }
  return hash.digest("hex").slice(0, 8);
}

function stampHtmlContent(html, version) {
  let count = 0;
  const updated = html.replace(LOCAL_ASSET_VER_RE, (full, quote, assetPath) => {
    count += 1;
    return `${quote}${assetPath}?v=${version}${quote}`;
  });
  return { updated, count };
}

function checkHtmlContent(relPath, html, expectedVersion) {
  const mismatches = [];
  let count = 0;
  for (const m of html.matchAll(LOCAL_ASSET_VER_RE)) {
    count += 1;
    const assetPath = m[2];
    const actual = m[3];
    if (actual !== expectedVersion) {
      mismatches.push(`${relPath}: ${assetPath}?v=${actual} (expected ?v=${expectedVersion})`);
    }
  }
  if (count === 0) {
    mismatches.push(`${relPath}: no local ?v= asset references found`);
  }
  return { count, mismatches };
}

export function runCheck() {
  const expected = computeCodeStamp();
  const mismatches = [];

  const appSrc = readText(APP_JS_REL);
  const appMatch = appSrc.match(APP_ASSET_VER_RE);
  if (!appMatch) {
    mismatches.push(`${APP_JS_REL}: missing const ASSET_VER = "...";`);
  } else if (appMatch[2] !== expected) {
    mismatches.push(`${APP_JS_REL}: ASSET_VER is "${appMatch[2]}" (expected "${expected}")`);
  }

  for (const m of appSrc.matchAll(APP_STATIC_VER_RE)) {
    mismatches.push(`${APP_JS_REL}: hardcoded static ?v=${m[3]} on ${m[2]} (use ?v=\${ASSET_VER})`);
  }

  for (const rel of HTML_TARGETS) {
    const html = readText(rel);
    const res = checkHtmlContent(rel, html, expected);
    mismatches.push(...res.mismatches);
  }

  return { ok: mismatches.length === 0, expected, mismatches };
}

export function runWrite() {
  const version = computeCodeStamp();
  const summary = [];

  const appAbs = path.join(ROOT, APP_JS_REL);
  const appSrc = fs.readFileSync(appAbs, "utf8");
  if (!APP_ASSET_VER_RE.test(appSrc)) {
    throw new Error(`Could not locate const ASSET_VER in ${APP_JS_REL}`);
  }
  const nextAppSrc = appSrc.replace(APP_ASSET_VER_RE, `$1${version}$3`);
  if (nextAppSrc !== appSrc) {
    fs.writeFileSync(appAbs, nextAppSrc, "utf8");
  }
  summary.push(`${APP_JS_REL}: ASSET_VER="${version}"`);

  for (const rel of HTML_TARGETS) {
    const abs = path.join(ROOT, rel);
    const html = fs.readFileSync(abs, "utf8");
    const { updated, count } = stampHtmlContent(html, version);
    if (count === 0) {
      throw new Error(`No local ?v= tags found in ${rel}`);
    }
    if (updated !== html) {
      fs.writeFileSync(abs, updated, "utf8");
    }
    summary.push(`${rel}: ${count} asset refs -> ?v=${version}`);
  }
  return { version, summary };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = new Set(process.argv.slice(2));
  if (args.has("--print")) {
    console.log(computeCodeStamp());
  } else if (args.has("--write")) {
    const { version, summary } = runWrite();
    console.log(`[stamp] stamped ${version}`);
    for (const line of summary) console.log(`  - ${line}`);
  } else if (args.has("--check")) {
    const { ok, expected, mismatches } = runCheck();
    if (!ok) {
      console.error(`[stamp] DRIFT DETECTED (expected ${expected}):`);
      for (const m of mismatches) console.error(`  - ${m}`);
      console.error("Run: node tools/stamp.mjs --write");
      process.exit(1);
    }
    console.log(`[stamp] OK (${expected})`);
  } else {
    console.error("Usage: node tools/stamp.mjs [--write | --check | --print]");
    process.exit(2);
  }
}
