import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runCheck as runStampCheck } from "../stamp.mjs";
import { extractPersonalWorldsFromNdjson, parseNdjsonSummary, countNdjsonRecordsByTable } from "../migrate/migrate_cloudflare.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function walkExecutableFiles(roots) {
  const out = [];
  const skipNames = new Set(["node_modules", ".git", "three.min.js", "leaflet.min.js"]);
  const exts = new Set([".js", ".mjs", ".html"]);
  function visit(rel) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) return;
    const st = fs.statSync(abs);
    if (st.isFile()) {
      if (exts.has(path.extname(rel).toLowerCase())) {
        out.push(rel.replace(/\\/g, "/"));
      }
      return;
    }
    for (const entry of fs.readdirSync(abs)) {
      if (skipNames.has(entry)) continue;
      visit(path.join(rel, entry));
    }
  }
  for (const r of roots) visit(r);
  return out.sort();
}

test("Identity gate: Cloudflare/Pages account origins are centralized in js/config.js only", () => {
  const files = walkExecutableFiles([
    "index.html",
    "sw.js",
    "js",
    "src",
    "your-home-is-here",
    "workers",
    "tools/stamp.mjs",
    "tools/migrate"
  ]);
  const allowedOriginFiles = new Set(["js/config.js"]);
  const forbiddenOriginRe = /core-deck|dilab-oauth\.pages\.dev/i;

  const violations = [];
  for (const rel of files) {
    if (allowedOriginFiles.has(rel) || rel.endsWith(".test.mjs")) continue;
    const text = readRepoFile(rel);
    const lines = text.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (forbiddenOriginRe.test(line)) {
        violations.push(`${rel}:${idx + 1}: ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(
    violations,
    [],
    `Personal Cloudflare/Pages origins must live only in js/config.js:\n${violations.join("\n")}`
  );
});

test("Identity gate: zero hardcoded polar2251 admin/privilege checks anywhere in executable code", () => {
  const allExecFiles = walkExecutableFiles([
    "index.html",
    "sw.js",
    "js",
    "src",
    "your-home-is-here",
    "workers",
    "tools/stamp.mjs",
    "tools/migrate"
  ]);
  const scopedExceptionFiles = new Set([
    "workers/yhih-multiplayer/src/world-room.js"
  ]);
  const strictViolations = [];
  for (const rel of allExecFiles) {
    if (scopedExceptionFiles.has(rel) || rel.endsWith(".test.mjs")) continue;
    readRepoFile(rel)
      .split(/\r?\n/)
      .forEach((line, idx) => {
        if (/polar2251/i.test(line)) {
          strictViolations.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
      });
  }
  assert.deepEqual(
    strictViolations,
    [],
    `Executable files must not contain hardcoded personal GitHub login polar2251:\n${strictViolations.join("\n")}`
  );

  // YHIH Worker may only keep the legacy SQLite bootstrap seed line for member_links
  const allowedRosterPatterns = [
    /^\s*"INSERT OR IGNORE INTO member_links \(member_name, gh_login, linked_at\) VALUES \('이희열', 'polar2251', \?\)",?\s*$/
  ];
  for (const rel of ["workers/yhih-multiplayer/src/world-room.js"]) {
    const bad = [];
    readRepoFile(rel)
      .split(/\r?\n/)
      .forEach((line, idx) => {
        if (/polar2251/i.test(line) && !allowedRosterPatterns.some((re) => re.test(line))) {
          bad.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
      });
    assert.deepEqual(bad, [], `Disallowed polar2251 usage in ${rel}:\n${bad.join("\n")}`);
  }
});

test("Operational invariants: sw.js stays at root with no fetch listener; your-home-is-here PWA path preserved", () => {
  const swPath = path.join(ROOT, "sw.js");
  assert.equal(fs.existsSync(swPath), true, "sw.js must remain at repository root");
  const swSrc = readRepoFile("sw.js");
  assert.doesNotMatch(
    swSrc,
    /addEventListener\s*\(\s*["']fetch["']|\bonfetch\s*=/i,
    "sw.js must NEVER intercept fetch() requests"
  );

  const yhihManifestPath = path.join(ROOT, "your-home-is-here/manifest.webmanifest");
  assert.equal(fs.existsSync(yhihManifestPath), true, "your-home-is-here/manifest.webmanifest must not move");
  const yhihManifest = JSON.parse(readRepoFile("your-home-is-here/manifest.webmanifest"));
  assert.equal(yhihManifest.start_url, "./", "YHIH PWA start_url must stay './'");
  assert.equal(fs.existsSync(path.join(ROOT, "your-home-is-here/index.html")), true);
});

test("Asset stamp, Wrangler IaC, and GitHub Actions workflow invariants", () => {
  const stamp = runStampCheck();
  assert.equal(stamp.ok, true, `Cache stamp drift detected:\n${stamp.mismatches.join("\n")}`);

  const oauthToml = readRepoFile("workers/dilab-oauth/wrangler.toml");
  assert.match(oauthToml, /name\s*=\s*"dilab-oauth"/);
  assert.match(oauthToml, /binding\s*=\s*"CALENDAR_DB"/);
  assert.match(oauthToml, /binding\s*=\s*"LIKES_KV"/);
  assert.match(oauthToml, /"0 12 \* \* \*"/);
  assert.match(oauthToml, /"30 23 \* \* \*"/);

  const yhihToml = readRepoFile("workers/yhih-multiplayer/wrangler.toml");
  assert.match(yhihToml, /name\s*=\s*"yhih-multiplayer"/);
  assert.match(yhihToml, /class_name\s*=\s*"WorldRoom"/);
  assert.match(yhihToml, /new_sqlite_classes\s*=\s*\[\s*"WorldRoom"\s*\]/);

  const ciYml = readRepoFile(".github/workflows/ci.yml");
  assert.match(ciYml, /tools\/stamp\.mjs --check/);
  assert.doesNotMatch(ciYml, /\bgit\s+(commit|push)\b/, "CI must never commit back to develop");

  const deployYml = readRepoFile(".github/workflows/deploy-workers.yml");
  assert.match(deployYml, /paths:\s*\r?\n\s*-\s*"workers\/\*\*"/);
  assert.match(deployYml, /CLOUDFLARE_API_TOKEN/);

  // Phase 3 Native ESM importmap + zero hardcoded ?v= inside src/**/*.js
  const indexHtml = readRepoFile("index.html");
  const imMatch = indexHtml.match(/<script\s+type="importmap">([\s\S]*?)<\/script>/i);
  assert.ok(imMatch, "index.html must contain an inline <script type=\"importmap\">");
  assert.doesNotMatch(indexHtml.slice(0, imMatch.index), /<script\b/i, "<script type=\"importmap\"> must precede all other <script> tags");
  const imJson = JSON.parse(imMatch[1]);
  assert.ok(imJson && imJson.imports && typeof imJson.imports === "object");
  const mappedUrlSet = new Set(
    Object.keys(imJson.imports).map((k) => new URL(k, "https://example.invalid/").pathname)
  );
  const srcFiles = walkExecutableFiles(["src"]).filter((rel) => rel.endsWith(".js"));
  assert.ok(srcFiles.length >= 29, `Expected >=29 ESM modules under src/, found ${srcFiles.length}`);
  const esmQueryRe = /(?:(?:import|export)\s+(?:[^'"`]*?\s+from\s+)?|import\s*\(\s*)(["'`])(?!https?:\/\/)([^"'`]*\?v=[^"'`]*)\1/;
  const relImportRe = /(?:(?:import|export)\s+(?:[^'"`]*?\s+from\s+)?|import\s*\(\s*)(["'])(\.\.?\/[^"']+\.js)\1/g;
  for (const rel of srcFiles) {
    const key = `./${rel}`;
    const mapped = imJson.imports[key];
    assert.ok(mapped, `importmap in index.html must map ${key}`);
    assert.match(mapped, new RegExp(`^\\.\\/${rel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\?v=[a-f0-9]{8}$`));
    const src = readRepoFile(rel);
    assert.doesNotMatch(
      src,
      esmQueryRe,
      `${rel} must not hardcode ?v= inside ESM imports/re-exports (rely on index.html importmap)`
    );
    for (const m of src.matchAll(relImportRe)) {
      const resolved = new URL(m[2], `https://example.invalid/${rel}`).pathname;
      assert.ok(mappedUrlSet.has(resolved), `${rel} imports "${m[2]}" -> ${resolved}, which is missing from index.html importmap`);
    }
  }
  // Verify dual importmap in your-home-is-here/index.html for your-home-is-here/src/**/*.js
  const yhihHtml = readRepoFile("your-home-is-here/index.html");
  const yhihImMatch = yhihHtml.match(/<script\s+type="importmap">([\s\S]*?)<\/script>/i);
  assert.ok(yhihImMatch, "your-home-is-here/index.html must contain an inline <script type=\"importmap\">");
  assert.doesNotMatch(
    yhihHtml.slice(0, yhihImMatch.index),
    /<script\b/i,
    "your-home-is-here/index.html <script type=\"importmap\"> must precede all other <script> tags"
  );
  const yhihImJson = JSON.parse(yhihImMatch[1]);
  assert.ok(yhihImJson && yhihImJson.imports && typeof yhihImJson.imports === "object");
  const yhihMappedSet = new Set(
    Object.keys(yhihImJson.imports).map((k) => new URL(k, "https://example.invalid/your-home-is-here/").pathname)
  );
  const yhihSrcFiles = walkExecutableFiles(["your-home-is-here/src"]).filter((rel) => rel.endsWith(".js"));
  assert.ok(yhihSrcFiles.length >= 22, `Expected >=22 ESM modules under your-home-is-here/src/, found ${yhihSrcFiles.length}`);
  for (const rel of yhihSrcFiles) {
    const localRel = rel.slice("your-home-is-here/".length);
    const key = `./${localRel}`;
    const mapped = yhihImJson.imports[key];
    assert.ok(mapped, `importmap in your-home-is-here/index.html must map ${key}`);
    assert.match(mapped, new RegExp(`^\\.\\/${localRel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\?v=[a-f0-9]{8}$`));
    const src = readRepoFile(rel);
    assert.doesNotMatch(
      src,
      esmQueryRe,
      `${rel} must not hardcode ?v= inside ESM imports/re-exports (rely on your-home-is-here/index.html importmap)`
    );
    for (const m of src.matchAll(relImportRe)) {
      const resolved = new URL(m[2], `https://example.invalid/${rel}`).pathname;
      assert.ok(
        yhihMappedSet.has(resolved),
        `${rel} imports "${m[2]}" -> ${resolved}, which is missing from your-home-is-here/index.html importmap`
      );
    }
  }

  // Verify every local script path passed to loadScriptOnce(...) exists on disk (prevents accidental deletion like js/orbit3d.js)
  for (const rel of srcFiles) {
    const src = readRepoFile(rel);
    for (const m of src.matchAll(/\bloadScriptOnce\s*\(\s*["'`](?!https?:\/\/|\/\/)([^"'`?$]+?)(?:\?[^"'`]*)?["'`]\s*\)/g)) {
      const targetRel = m[1].replace(/^\/+/, "");
      assert.equal(
        fs.existsSync(path.join(ROOT, targetRel)),
        true,
        `${rel} calls loadScriptOnce("${m[1]}"), but ${targetRel} does not exist on disk`
      );
    }
  }

  // Verify relative dynamic import() calls in js/*.js resolve against their own script URL to an index.html importmap entry
  for (const rel of walkExecutableFiles(["js"]).filter((r) => r.endsWith(".js"))) {
    const src = readRepoFile(rel);
    for (const m of src.matchAll(/\bimport\s*\(\s*(["'])(\.\.?\/[^"']+\.js)\1\s*\)/g)) {
      const resolved = new URL(m[2], `https://example.invalid/${rel}`).pathname;
      assert.ok(
        mappedUrlSet.has(resolved),
        `${rel} dynamic import("${m[2]}") resolves to ${resolved} (relative to ${rel}), which is missing from index.html importmap`
      );
    }
  }
});

test("Migration CLI: >60 personal_worlds discovery, NDJSON header summary, and safe dry-run validation", () => {
  const lines = [JSON.stringify({ header: true, version: 1, worldId: "main", tables: ["meta", "personal_worlds"] })];
  for (let i = 0; i < 65; i++) {
    lines.push(JSON.stringify({ table: "personal_worlds", row: { world_id: `home-u${String(i).padStart(2, "0")}` } }));
  }
  lines.push(JSON.stringify({ table: "personal_worlds", row: { world_id: "home-Alice_1" } }));
  lines.push(JSON.stringify({ table: "meta", row: { k: "world_id", v: "main" } }));
  const ndjson = lines.join("\n") + "\n";

  const worlds = extractPersonalWorldsFromNdjson(ndjson);
  assert.equal(worlds.length, 66, "Must extract all >60 personal_worlds without 60-world truncation");
  assert.ok(worlds.includes("home-alice_1"), "Must canonicalize world IDs consistently with sanitizeWorldId");

  const summary = parseNdjsonSummary(ndjson);
  assert.equal(summary.hasHeader, true);
  assert.deepEqual(summary.headerTables, ["meta", "personal_worlds"]);
  assert.deepEqual(countNdjsonRecordsByTable(ndjson), { personal_worlds: 66, meta: 1 });
  assert.equal(parseNdjsonSummary(JSON.stringify({ table: "meta", row: { k: "a", v: "b" } })).hasHeader, false);

  const migPath = path.join(ROOT, "tools/migrate/migrate_cloudflare.mjs");
  const dryOut = execFileSync(
    process.execPath,
    [migPath, "--dry-run", "--src-yhih", "https://old.example", "--dst-yhih", "https://new.example"],
    { encoding: "utf8" }
  );
  assert.match(dryOut, /DRY-RUN/);
  assert.match(dryOut, /-c workers\/dilab-oauth\/wrangler\.toml/);

  // Reject non-HTTPS, same-origin, and conflicting --execute --dry-run flags
  for (const badArgs of [
    ["--dry-run", "--src-yhih", "http://insecure.example", "--dst-yhih", "https://new.example"],
    ["--dry-run", "--src-yhih", "https://same.example", "--dst-yhih", "https://same.example"],
    ["--execute", "--dry-run"]
  ]) {
    assert.throws(
      () => execFileSync(process.execPath, [migPath, ...badArgs], { stdio: "pipe" }),
      `Expected non-zero exit for ${badArgs.join(" ")}`
    );
  }
});
