// Shared repository source-reading & function-extraction helpers for Labwebsite test suites.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, "..", "..", "..");

export function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

export function listJsFilesRecursive(relDir) {
  const out = [];
  function visit(rel) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) return;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = path.posix.join(rel.replace(/\\/g, "/"), ent.name);
      if (ent.isDirectory()) visit(childRel);
      else if (ent.name.endsWith(".js") && !ent.name.endsWith(".test.js")) out.push(childRel);
    }
  }
  visit(relDir);
  return out.sort();
}

export function readWorkerSources(relDir, extraFiles = []) {
  return [...listJsFilesRecursive(relDir), ...extraFiles]
    .map((rel) => readRepoFile(rel))
    .join("\n");
}

export function readAllSiteCss() {
  return ["css/tokens.css", "css/site.css", "css/hub.css", "css/admin.css", "css/playground.css"]
    .map((rel) => readRepoFile(rel))
    .join("\n");
}

export function readAdminSources() {
  return readWorkerSources("src/admin");
}

export function readSiteSources() {
  return readWorkerSources("src/site");
}

export function readMetalabSources() {
  return readWorkerSources("src/games/metalab");
}

export function readRaceSources() {
  return readWorkerSources("src/games/race");
}

export function readYhihClientSources() {
  return [
    "your-home-is-here/js/world-layout.js",
    "your-home-is-here/js/net.js",
    "your-home-is-here/js/auth-ui.js",
    "your-home-is-here/js/game.js"
  ]
    .map((rel) => readRepoFile(rel))
    .join("\n");
}

export function loadFunctionFromSource(source, fnSignatureRegex) {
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
