#!/usr/bin/env node
// DI Lab @ PNU — Cloudflare D1 & Durable Object (WorldRoom) Account Migration Helper
// Zero external dependencies (Node >= 22.13 built-ins only).
//
// Usage (safe dry-run by default):
//   node tools/migrate/migrate_cloudflare.mjs --dry-run \
//     --src-yhih https://<old-yhih-worker>.workers.dev \
//     --dst-yhih https://<new-yhih-worker>.workers.dev
//
// Execute live DO migration (requires temporary MIGRATION_TOKEN secret set on BOTH workers):
//   SRC_MIGRATION_TOKEN=... DST_MIGRATION_TOKEN=... \
//   node tools/migrate/migrate_cloudflare.mjs --execute \
//     --src-yhih https://<old-yhih-worker>.workers.dev \
//     --dst-yhih https://<new-yhih-worker>.workers.dev \
//     [--out-dir tools/migrate/out] [--include-visitor-logs]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

function parseArgs(argv) {
  const opts = {
    execute: false,
    dryRun: false,
    includeVisitorLogs: false,
    srcYhih: process.env.SRC_YHIH_ORIGIN || "",
    dstYhih: process.env.DST_YHIH_ORIGIN || "",
    srcToken: process.env.SRC_MIGRATION_TOKEN || "",
    dstToken: process.env.DST_MIGRATION_TOKEN || "",
    outDir: path.join(ROOT, "tools", "migrate", "out")
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--execute") opts.execute = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--include-visitor-logs") opts.includeVisitorLogs = true;
    else if (a === "--src-yhih" && argv[i + 1]) opts.srcYhih = argv[++i];
    else if (a === "--dst-yhih" && argv[i + 1]) opts.dstYhih = argv[++i];
    else if (a === "--src-token" && argv[i + 1]) opts.srcToken = argv[++i];
    else if (a === "--dst-token" && argv[i + 1]) opts.dstToken = argv[++i];
    else if (a === "--out-dir" && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (a === "-h" || a === "--help") opts.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (opts.execute && opts.dryRun) {
    throw new Error("Cannot pass both --execute and --dry-run");
  }
  if (!opts.execute) opts.dryRun = true;
  return opts;
}

function normalizeOrigin(raw, label) {
  const trimmed = String(raw || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  let u;
  try {
    u = new URL(trimmed);
  } catch (_) {
    throw new Error(`Invalid URL for ${label}: ${raw}`);
  }
  const isLocal = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(isLocal && u.protocol === "http:")) {
    throw new Error(`${label} must use https:// (got ${u.protocol})`);
  }
  return u.origin;
}

export function extractPersonalWorldsFromNdjson(ndjsonText) {
  const worldIds = new Set();
  for (const line of String(ndjsonText || "").split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const rec = JSON.parse(t);
    if (rec && rec.table === "personal_worlds" && rec.row && typeof rec.row.world_id === "string") {
      const raw = rec.row.world_id.trim();
      const canonical = raw.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 42);
      if (/^home-[a-z0-9_-]{1,37}$/.test(canonical)) {
        if (canonical !== raw) {
          console.warn(`[migrate] normalized non-canonical personal world id "${raw}" -> "${canonical}"`);
        }
        worldIds.add(canonical);
      }
    }
  }
  return Array.from(worldIds).sort();
}

export function parseNdjsonSummary(ndjsonText) {
  const counts = {};
  let hasHeader = false;
  let headerTables = null;
  for (const line of String(ndjsonText || "").split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const rec = JSON.parse(t);
    if (rec && rec.header === true) {
      hasHeader = true;
      if (Array.isArray(rec.tables)) headerTables = rec.tables;
      continue;
    }
    if (!rec || typeof rec.table !== "string" || !rec.table) {
      throw new Error("Malformed NDJSON record without table name");
    }
    counts[rec.table] = (counts[rec.table] || 0) + 1;
  }
  return { hasHeader, headerTables, counts };
}

export function countNdjsonRecordsByTable(ndjsonText) {
  return parseNdjsonSummary(ndjsonText).counts;
}

async function apiJson(url, { method = "GET", token, body } = {}) {
  const headers = { "X-YHIH-Migration-Token": token };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (_) {}
  if (!res.ok) {
    throw new Error(`${method} ${url} -> HTTP ${res.status}: ${(parsed && parsed.error) || text.slice(0, 200)}`);
  }
  return parsed;
}

async function exportWorld(origin, token, worldId, includeVisitorLogs) {
  const qs = new URLSearchParams({ world: worldId });
  if (includeVisitorLogs && worldId === "main") qs.set("includeVisitorLogs", "1");
  const url = `${origin}/api/admin/export?${qs.toString()}`;
  const res = await fetch(url, {
    method: "GET",
    headers: { "X-YHIH-Migration-Token": token }
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`GET ${url} -> HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  return text;
}

async function importWorld(origin, token, worldId, ndjsonText) {
  const qs = new URLSearchParams({ world: worldId, replace: "1" });
  const url = `${origin}/api/admin/import?${qs.toString()}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "X-YHIH-Migration-Token": token
    },
    body: ndjsonText
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (_) {}
  if (!res.ok || !parsed || !parsed.ok) {
    throw new Error(`POST ${url} -> HTTP ${res.status}: ${(parsed && parsed.error) || text.slice(0, 200)}`);
  }
  return parsed;
}

async function setFreeze(origin, token, worldId, readOnly) {
  const qs = new URLSearchParams({ world: worldId });
  return apiJson(`${origin}/api/admin/freeze?${qs.toString()}`, {
    method: "POST",
    token,
    body: { readOnly: Boolean(readOnly) }
  });
}

function printPlan(opts) {
  const src = opts.srcYhih || "https://<old-yhih-worker>.workers.dev";
  const dst = opts.dstYhih || "https://<new-yhih-worker>.workers.dev";
  console.log("=== DI Lab Cloudflare Account Migration Plan (DRY-RUN) ===");
  console.log("");
  console.log("[Phase A] D1 Database (CALENDAR_DB / dilab-calendar-db):");
  console.log("  1. On NEW account, create D1 + KV and apply schema:");
  console.log("       npx wrangler d1 execute dilab-calendar-db --remote -c workers/dilab-oauth/wrangler.toml --file=workers/dilab-oauth/schema.sql");
  console.log("  2. On OLD account, export D1 data-only SQL dump:");
  console.log("       npx wrangler d1 export dilab-calendar-db --remote -c workers/dilab-oauth/wrangler.toml --no-schema --output=tools/migrate/d1_data.sql");
  console.log("  3. On NEW account, import D1 dump and verify playground_likes (3 rows):");
  console.log("       npx wrangler d1 execute dilab-calendar-db --remote -c workers/dilab-oauth/wrangler.toml --file=tools/migrate/d1_data.sql");
  console.log("       npx wrangler d1 execute dilab-calendar-db --remote -c workers/dilab-oauth/wrangler.toml --command=\"SELECT id, count FROM playground_likes\"");
  console.log("");
  console.log("[Phase B] Durable Object (WorldRoom) NDJSON Migration:");
  console.log(`  Source YHIH Worker : ${src}`);
  console.log(`  Target YHIH Worker : ${dst}`);
  console.log(`  Backup NDJSON dir  : ${opts.outDir}`);
  console.log(`  Include visitor_logs: ${opts.includeVisitorLogs ? "YES" : "NO (pass --include-visitor-logs to include)"}`);
  console.log("  Steps on --execute:");
  console.log("    1. POST /api/admin/freeze?world=main  { readOnly: true } on source");
  console.log("    2. GET  /api/admin/export?world=main  -> save main.ndjson & discover ALL personal_worlds (no 60-world cap)");
  console.log("    3. For each personal world (home-*): freeze -> export -> save <worldId>.ndjson");
  console.log("    4. POST /api/admin/import?world=main&replace=1 on destination & assert exact per-table row counts");
  console.log("    5. For each personal world (home-*): import on destination & assert exact per-table row counts");
  console.log("");
  console.log("[Phase C] Cutover & Cleanup:");
  console.log("  1. Update js/config.js (oauthApiOrigin, yhihApiOrigin, yhihWsOrigin), run `node tools/stamp.mjs --write`, commit & push.");
  console.log("  2. Delete temporary MIGRATION_TOKEN secret from BOTH old and new yhih-multiplayer workers.");
  console.log("  3. Disable crons on old dilab-oauth worker so scheduled Web Push notifications do not duplicate.");
  console.log("");
  console.log("Dry-run complete. Re-run with --execute plus SRC_MIGRATION_TOKEN & DST_MIGRATION_TOKEN to perform live transfer.");
}

async function runExecute(opts) {
  const src = normalizeOrigin(opts.srcYhih, "--src-yhih");
  const dst = normalizeOrigin(opts.dstYhih, "--dst-yhih");
  if (!src || !dst) {
    throw new Error("Both --src-yhih and --dst-yhih origins are required for --execute");
  }
  if (src === dst) {
    throw new Error("Source and destination origins must be different");
  }
  if (!opts.srcToken || !opts.dstToken) {
    throw new Error("Both SRC_MIGRATION_TOKEN (--src-token) and DST_MIGRATION_TOKEN (--dst-token) are required");
  }

  fs.mkdirSync(opts.outDir, { recursive: true });
  const frozenWorlds = [];
  try {
    console.log(`[1/5] Freezing source world: main (${src})`);
    frozenWorlds.push("main");
    await setFreeze(src, opts.srcToken, "main", true);

    console.log("[2/5] Exporting main world NDJSON...");
    const mainNdjson = await exportWorld(src, opts.srcToken, "main", opts.includeVisitorLogs);
    fs.writeFileSync(path.join(opts.outDir, "main.ndjson"), mainNdjson, "utf8");
    const personalWorlds = extractPersonalWorldsFromNdjson(mainNdjson);
    console.log(`      Discovered ${personalWorlds.length} personal world(s): ${personalWorlds.join(", ") || "(none)"}`);

    const worldPayloads = new Map([["main", mainNdjson]]);
    console.log("[3/5] Freezing & exporting personal worlds...");
    for (const wid of personalWorlds) {
      frozenWorlds.push(wid);
      await setFreeze(src, opts.srcToken, wid, true);
      const data = await exportWorld(src, opts.srcToken, wid, false);
      fs.writeFileSync(path.join(opts.outDir, `${wid}.ndjson`), data, "utf8");
      worldPayloads.set(wid, data);
    }

    console.log(`[4/5] Importing ${worldPayloads.size} world(s) into destination (${dst})...`);
    for (const [wid, ndjson] of worldPayloads.entries()) {
      const summary = parseNdjsonSummary(ndjson);
      if (!summary.hasHeader || !Array.isArray(summary.headerTables)) {
        throw new Error(`Exported NDJSON for ${wid} is missing a valid header record`);
      }
      const expected = summary.counts;
      const res = await importWorld(dst, opts.dstToken, wid, ndjson);
      const actual = res.counts || {};
      const allTables = new Set([...Object.keys(expected), ...Object.keys(actual)]);
      for (const tbl of allTables) {
        const expCnt = expected[tbl] || 0;
        const actCnt = actual[tbl] || 0;
        if (actCnt !== expCnt) {
          throw new Error(`Row count mismatch for ${wid}.${tbl}: exported ${expCnt}, imported ${actCnt}`);
        }
      }
      const totalRows = Object.values(expected).reduce((a, b) => a + b, 0);
      console.log(`      [OK] ${wid}: ${totalRows} rows verified across ${Object.keys(expected).length} non-empty table(s)`);
    }

    console.log("[5/5] Migration complete! Source worlds remain frozen (readOnly=true) until DNS/config cutover.");
    console.log("      Next: flip js/config.js, run `node tools/stamp.mjs --write`, then delete MIGRATION_TOKEN on both accounts.");
  } catch (err) {
    console.error(`[ERROR] Migration aborted: ${err.message}`);
    if (frozenWorlds.length > 0) {
      console.error("Frozen (or in-flight freeze) source worlds that may need manual unfreeze if rolling back:");
      for (const wid of frozenWorlds) {
        console.error(
          `  curl -X POST "${src}/api/admin/freeze?world=${encodeURIComponent(wid)}" -H "X-YHIH-Migration-Token: $SRC_MIGRATION_TOKEN" -H "Content-Type: application/json" -d '{"readOnly":false}'`
        );
      }
    }
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      printPlan(opts);
      process.exit(0);
    }
    if (opts.dryRun) {
      const srcNorm = opts.srcYhih ? normalizeOrigin(opts.srcYhih, "--src-yhih") : "";
      const dstNorm = opts.dstYhih ? normalizeOrigin(opts.dstYhih, "--dst-yhih") : "";
      if (srcNorm && dstNorm && srcNorm === dstNorm) {
        throw new Error("Source and destination origins must be different");
      }
      printPlan(opts);
    } else {
      await runExecute(opts);
    }
  } catch (err) {
    console.error(`[migrate] ${err.message}`);
    process.exit(1);
  }
}
