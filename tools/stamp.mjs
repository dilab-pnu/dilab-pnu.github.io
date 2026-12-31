#!/usr/bin/env node
// DI Lab @ PNU — Zero-dependency deterministic asset cache-stamp & ESM importmap tool.
// Usage:
//   node tools/stamp.mjs --write   # compute code hash, update importmap in index.html, and stamp ?v= tokens
//   node tools/stamp.mjs --check   # verify all local ?v= tokens & ESM importmap match the code hash (CI gate)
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

const STATIC_HASH_INPUT_FILES = [
  "css/tokens.css",
  "css/site.css",
  "css/hub.css",
  "css/admin.css",
  "css/playground.css",
  "js/config.js",
  "js/content-loader.js",
  "js/calendar.js",
  "js/board.js",
  "js/orbit3d.js",
  "js/face_crop.js",
  "your-home-is-here/index.html",
  "your-home-is-here/css/styles.css",
  "your-home-is-here/js/engine/yhih_registry.js",
  "your-home-is-here/js/engine/yhih_core.js",
  "your-home-is-here/js/engine/yhih_avatar.js",
  "your-home-is-here/js/engine/yhih_lab_objects.js",
  "your-home-is-here/js/props.js"
];

const HTML_TARGETS = ["index.html", "your-home-is-here/index.html"];
const IMPORTMAP_TARGETS = new Map([
  ["index.html", { dir: "src", prefix: "./" }],
  ["your-home-is-here/index.html", { dir: "your-home-is-here/src", prefix: "./", stripDir: "your-home-is-here/" }]
]);
const APP_JS_REL = "src/site/state.js";

// Match local relative asset paths with ?v=<token> inside quotes (never https:// external CDN URLs).
const LOCAL_ASSET_VER_RE = /(["'])(?!https?:\/\/|\/\/)([^"'?#\s]+?)\?v=([a-zA-Z0-9._-]+)\1/g;
// Check-only regex for src/site/**/*.js that also catches backtick template literals with hardcoded ?v= tokens.
const APP_STATIC_VER_RE = /(["'`])(?!https?:\/\/|\/\/)([^"'`?#\s]+?)\?v=([a-zA-Z0-9._-]+)\1/g;
const APP_ASSET_VER_RE = /((?:export\s+)?const\s+ASSET_VER\s*=\s*")([^"]+)(";\s*)/;
const IMPORTMAP_BLOCK_RE = /(<script\s+type="importmap">)([\s\S]*?)(<\/script>)/;
const ESM_QUERY_IMPORT_RE = /(?:(?:import|export)\s+(?:[^'"`]*?\s+from\s+)?|import\s*\(\s*)(["'`])(?!https?:\/\/)([^"'`]*\?v=[^"'`]*)\1/g;

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function normalizeLf(str) {
  return str.replace(/\r\n/g, "\n");
}

export function discoverModulesIn(relDir) {
  const out = [];
  const absRoot = path.join(ROOT, relDir);
  if (!fs.existsSync(absRoot)) return out;
  function visit(rel) {
    const abs = path.join(ROOT, rel);
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      const child = path.posix.join(rel, ent.name);
      if (ent.isDirectory()) {
        visit(child);
      } else if (ent.name.endsWith(".js")) {
        out.push(child);
      }
    }
  }
  visit(relDir);
  return out.sort();
}

export function discoverSrcModules() {
  return discoverModulesIn("src");
}

export function discoverYhihSrcModules() {
  return discoverModulesIn("your-home-is-here/src");
}

export function getHashInputFiles() {
  return [...STATIC_HASH_INPUT_FILES, ...discoverSrcModules(), ...discoverYhihSrcModules()];
}

export function buildImportMapJson(srcModules, version, eol = "\n", stripDir = "") {
  const imports = {};
  for (const rel of srcModules) {
    const localRel = stripDir && rel.startsWith(stripDir) ? rel.slice(stripDir.length) : rel;
    const spec = `./${localRel}`;
    imports[spec] = `${spec}?v=${version}`;
  }
  const formatted = JSON.stringify({ imports }, null, 2)
    .split("\n")
    .map((line) => `  ${line}`)
    .join(eol);
  return `${eol}${formatted}${eol}  `;
}

export function computeCodeStamp() {
  const hash = crypto.createHash("sha256");
  const files = getHashInputFiles();
  for (const rel of files) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) {
      throw new Error(`Missing hash input file: ${rel}`);
    }
    let text = normalizeLf(fs.readFileSync(abs, "utf8"));
    if (rel === APP_JS_REL) {
      text = text.replace(APP_ASSET_VER_RE, "$1__STAMP__$3");
    } else if (HTML_TARGETS.includes(rel)) {
      text = text.replace(IMPORTMAP_BLOCK_RE, "$1__IMPORTMAP__$3");
      text = text.replace(LOCAL_ASSET_VER_RE, "$1$2?v=__STAMP__$1");
    }
    hash.update(`FILE:${rel}\n`);
    hash.update(text);
    hash.update("\n");
  }
  return hash.digest("hex").slice(0, 8);
}

function stampHtmlContent(relPath, html, version, mapConfig, targetModules) {
  let working = html;
  const eol = working.includes("\r\n") ? "\r\n" : "\n";
  if (mapConfig && targetModules.length > 0) {
    if (!IMPORTMAP_BLOCK_RE.test(working)) {
      throw new Error(`${relPath}: missing <script type="importmap"> block`);
    }
    working = working.replace(
      IMPORTMAP_BLOCK_RE,
      `$1${buildImportMapJson(targetModules, version, eol, mapConfig.stripDir || "")}$3`
    );
  }
  // Stamp non-importmap asset refs cleanly (mask importmap during LOCAL_ASSET_VER_RE replacement to avoid double-counting)
  let savedMap = "";
  const masked = working.replace(IMPORTMAP_BLOCK_RE, (m) => {
    savedMap = m;
    return "__IMPORTMAP_PLACEHOLDER__";
  });
  let count = 0;
  const stampedMasked = masked.replace(LOCAL_ASSET_VER_RE, (full, quote, assetPath) => {
    count += 1;
    return `${quote}${assetPath}?v=${version}${quote}`;
  });
  const updated = savedMap
    ? stampedMasked.replace("__IMPORTMAP_PLACEHOLDER__", () => savedMap)
    : stampedMasked;
  return { updated, count };
}

function checkHtmlContent(relPath, html, expectedVersion, mapConfig, targetModules) {
  const mismatches = [];
  let working = html;

  if (mapConfig && targetModules.length > 0) {
    const mapMatch = working.match(IMPORTMAP_BLOCK_RE);
    if (!mapMatch) {
      mismatches.push(`${relPath}: missing <script type="importmap"> block for ${mapConfig.dir}/**/*.js modules`);
    } else {
      const beforeMap = working.slice(0, mapMatch.index);
      if (/<script\b/i.test(beforeMap)) {
        mismatches.push(`${relPath}: <script type="importmap"> must precede all other <script> tags`);
      }
      let parsed = null;
      try {
        parsed = JSON.parse(mapMatch[2]);
      } catch (err) {
        mismatches.push(`${relPath}: invalid importmap JSON (${err.message})`);
      }
      if (parsed && parsed.imports && typeof parsed.imports === "object") {
        const stripDir = mapConfig.stripDir || "";
        const expectedEntries = new Map(
          targetModules.map((rel) => {
            const localRel = stripDir && rel.startsWith(stripDir) ? rel.slice(stripDir.length) : rel;
            return [`./${localRel}`, `./${localRel}?v=${expectedVersion}`];
          })
        );
        for (const [k, expVal] of expectedEntries) {
          if (parsed.imports[k] !== expVal) {
            mismatches.push(`${relPath} importmap: "${k}" is "${parsed.imports[k]}" (expected "${expVal}")`);
          }
        }
        for (const k of Object.keys(parsed.imports)) {
          if (!expectedEntries.has(k)) {
            mismatches.push(`${relPath} importmap: stale entry "${k}" not found in ${mapConfig.dir}/**/*.js`);
          }
        }
      } else if (parsed) {
        mismatches.push(`${relPath}: importmap missing "imports" object`);
      }
      working = working.replace(IMPORTMAP_BLOCK_RE, "");
    }
  }

  let count = 0;
  for (const m of working.matchAll(LOCAL_ASSET_VER_RE)) {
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
  const srcModules = discoverSrcModules();
  const yhihModules = discoverYhihSrcModules();
  const allEsmModules = [...srcModules, ...yhihModules];
  const expected = computeCodeStamp();
  const mismatches = [];

  const appSrc = readText(APP_JS_REL);
  const appMatch = appSrc.match(APP_ASSET_VER_RE);
  if (!appMatch) {
    mismatches.push(`${APP_JS_REL}: missing const ASSET_VER = "...";`);
  } else if (appMatch[2] !== expected) {
    mismatches.push(`${APP_JS_REL}: ASSET_VER is "${appMatch[2]}" (expected "${expected}")`);
  }

  // Enforce zero ?v= query strings in ESM imports under src/**/*.js and your-home-is-here/src/**/*.js
  // and zero hardcoded static ?v=<token> asset strings inside src/site/**/*.js (must use ?v=${ASSET_VER})
  for (const rel of allEsmModules) {
    const text = readText(rel);
    for (const m of text.matchAll(ESM_QUERY_IMPORT_RE)) {
      mismatches.push(`${rel}: ESM import must not hardcode ?v= query string (${m[2]})`);
    }
    if (rel.startsWith("src/site/")) {
      for (const m of text.matchAll(APP_STATIC_VER_RE)) {
        mismatches.push(`${rel}: hardcoded static ?v=${m[3]} on ${m[2]} (use ?v=\${ASSET_VER})`);
      }
    }
  }

  for (const rel of HTML_TARGETS) {
    const html = readText(rel);
    const mapConfig = IMPORTMAP_TARGETS.get(rel) || null;
    const targetModules = mapConfig ? discoverModulesIn(mapConfig.dir) : [];
    const res = checkHtmlContent(rel, html, expected, mapConfig, targetModules);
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
    const mapConfig = IMPORTMAP_TARGETS.get(rel) || null;
    const targetModules = mapConfig ? discoverModulesIn(mapConfig.dir) : [];
    const { updated, count } = stampHtmlContent(rel, html, version, mapConfig, targetModules);
    if (count === 0) {
      throw new Error(`No local ?v= tags found in ${rel}`);
    }
    if (updated !== html) {
      fs.writeFileSync(abs, updated, "utf8");
    }
    summary.push(
      `${rel}: ${count} asset refs${mapConfig && targetModules.length ? ` + ${targetModules.length} importmap entries` : ""} -> ?v=${version}`
    );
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
