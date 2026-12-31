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

test("Identity gate: Cloudflare/Pages account origins are centralized in js/config.js (and legacy js/data.js only)", () => {
  const files = walkExecutableFiles([
    "index.html",
    "sw.js",
    "js",
    "your-home-is-here",
    "workers",
    "tools/stamp.mjs",
    "tools/migrate"
  ]);
  const allowedOriginFiles = new Set(["js/config.js", "js/data.js"]);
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
    "your-home-is-here",
    "workers",
    "tools/stamp.mjs",
    "tools/migrate"
  ]);
  const scopedExceptionFiles = new Set([
    "js/data.js",
    "js/app.js",
    "your-home-is-here/js/engine/yhih_core.js",
    "your-home-is-here/js/game.js",
    "workers/yhih-multiplayer/src/index.js"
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

  // js/app.js may only reference polar2251 in the public ATMOS author repository citation URL/label
  const appViolations = [];
  readRepoFile("js/app.js")
    .split(/\r?\n/)
    .forEach((line, idx) => {
      if (/polar2251/i.test(line) && !/polar2251\/atmos-studio/i.test(line)) {
        appViolations.push(`js/app.js:${idx + 1}: ${line.trim()}`);
      }
    });
  assert.deepEqual(appViolations, [], `Unexpected polar2251 reference in js/app.js:\n${appViolations.join("\n")}`);

  // YHIH / MetaLab files may only keep strictly anchored non-privilege member-roster, face-UV, or booth-owner seed entries
  const allowedRosterPatterns = [
    /^\s*"polar2251":\s*"(?:\.\.\/assets\/)?face_uv_11\.jpg",?\s*$/,
    /^\s*byLogin:\s*\{\s*polar2251:\s*"이희열"\s*\},?\s*$/,
    /^\s*byMember:\s*\{\s*"이희열":\s*"polar2251"\s*\},?\s*$/,
    /^\s*"INSERT OR IGNORE INTO member_links \(member_name, gh_login, linked_at\) VALUES \('이희열', 'polar2251', \?\)",?\s*$/,
    /^\s*(?:sac|hpc):\s*\[[^\]]*"polar2251"[^\]]*\],?\s*$/
  ];
  for (const rel of [
    "your-home-is-here/js/engine/yhih_core.js",
    "your-home-is-here/js/game.js",
    "workers/yhih-multiplayer/src/index.js"
  ]) {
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
