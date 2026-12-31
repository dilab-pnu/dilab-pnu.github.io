// MIGRATION_TOKEN-gated Durable Object NDJSON export/import & freeze helpers.

import { constantTimeEqual } from "../../shared/auth.js";
import {
  DO_EXPORT_SPECS,
  DO_WORLD_EXPORT_TABLES,
  DO_MAIN_GLOBAL_TABLES
} from "./lib/constants.js";

export function checkMigrationToken(request) {
  const expected = String((this.env && this.env.MIGRATION_TOKEN) || "").trim();
  if (!expected) {
    return { ok: false, status: 503, error: "MIGRATION_TOKEN secret is not configured" };
  }
  const provided = String(request.headers.get("X-YHIH-Migration-Token") || "").trim();
  if (!constantTimeEqual(provided, expected)) {
    return { ok: false, status: 403, error: "Invalid migration token" };
  }
  return { ok: true };
}

export function exportWorldNdjson(includeVisitorLogs) {
  const worldMeta = this.getWorldMeta();
  const isMain = !worldMeta.worldId || worldMeta.worldId === "main";
  const tables = [...DO_WORLD_EXPORT_TABLES];
  if (isMain) {
    tables.push(...DO_MAIN_GLOBAL_TABLES);
    if (includeVisitorLogs) tables.push("visitor_logs");
  }
  const rowCounts = {};
  const recordLines = [];
  for (const table of tables) {
    const cols = DO_EXPORT_SPECS[table];
    const whereClause = table === "meta" ? " WHERE k != 'read_only'" : "";
    const rows = this.sql.exec(`SELECT ${cols.join(", ")} FROM ${table}${whereClause}`).toArray();
    rowCounts[table] = rows.length;
    for (const row of rows) {
      recordLines.push(JSON.stringify({ table, row }));
    }
  }
  const headerLine = JSON.stringify({
    header: true,
    version: 1,
    worldId: worldMeta.worldId || "main",
    tables,
    rowCounts,
    exportedAt: Date.now()
  });
  return [headerLine, ...recordLines].join("\n") + "\n";
}

export function importWorldNdjson(ndjsonText, replace, expectedWorldId) {
  const rawLines = String(ndjsonText || "").split(/\r?\n/);
  const grouped = new Map();
  let hasHeader = false;
  let headerWorldId = "";
  let headerTables = null;
  let headerRowCounts = null;
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let rec;
    try {
      rec = JSON.parse(trimmed);
    } catch (_) {
      return { ok: false, status: 400, error: "Invalid NDJSON line" };
    }
    if (rec && rec.header) {
      hasHeader = true;
      if (typeof rec.worldId === "string") headerWorldId = rec.worldId.trim();
      if (Array.isArray(rec.tables)) {
        headerTables = rec.tables.filter((t) => typeof t === "string" && Object.hasOwn(DO_EXPORT_SPECS, t));
      }
      if (rec.rowCounts && typeof rec.rowCounts === "object" && !Array.isArray(rec.rowCounts)) {
        headerRowCounts = rec.rowCounts;
      }
      continue;
    }
    if (
      !rec ||
      typeof rec.table !== "string" ||
      !Object.hasOwn(DO_EXPORT_SPECS, rec.table) ||
      !rec.row ||
      typeof rec.row !== "object" ||
      Array.isArray(rec.row)
    ) {
      return { ok: false, status: 400, error: `Unsupported or malformed table record: ${rec && rec.table}` };
    }
    if (rec.table === "meta" && rec.row.k === "read_only") continue;
    if (!grouped.has(rec.table)) grouped.set(rec.table, []);
    grouped.get(rec.table).push(rec.row);
  }

  const targetWorldId = expectedWorldId || this.getWorldMeta().worldId || "main";
  if (replace && !hasHeader) {
    return { ok: false, status: 400, error: "NDJSON header record is required when replace=1" };
  }
  if (replace && !headerRowCounts) {
    return { ok: false, status: 400, error: "NDJSON header rowCounts is required when replace=1" };
  }
  if (hasHeader && (!headerWorldId || headerWorldId !== targetWorldId)) {
    return {
      ok: false,
      status: 400,
      error: `NDJSON worldId "${headerWorldId}" does not match target world "${targetWorldId}"`
    };
  }
  if (headerRowCounts) {
    const checkedTables = new Set([...Object.keys(headerRowCounts), ...grouped.keys()]);
    for (const tbl of checkedTables) {
      if (!Object.hasOwn(DO_EXPORT_SPECS, tbl)) {
        return { ok: false, status: 400, error: `Unknown table in header rowCounts: ${tbl}` };
      }
      const expectedCnt = Number(headerRowCounts[tbl] || 0);
      const actualCnt = grouped.has(tbl) ? grouped.get(tbl).length : 0;
      if (!Number.isInteger(expectedCnt) || expectedCnt < 0 || actualCnt !== expectedCnt) {
        return {
          ok: false,
          status: 400,
          error: `NDJSON row count mismatch for ${tbl}: header expects ${expectedCnt}, payload has ${actualCnt}`
        };
      }
    }
  }

  if (!this.ctx || !this.ctx.storage || typeof this.ctx.storage.transactionSync !== "function") {
    return { ok: false, status: 503, error: "Transactional storage is unavailable" };
  }

  const counts = {};
  try {
    this.ctx.storage.transactionSync(() => {
      if (replace) {
        const toClear = new Set(headerTables && headerTables.length > 0 ? headerTables : grouped.keys());
        for (const table of grouped.keys()) toClear.add(table);
        for (const table of toClear) {
          if (table === "meta") {
            this.sql.exec("DELETE FROM meta WHERE k != 'read_only'");
          } else {
            this.sql.exec(`DELETE FROM ${table}`);
          }
        }
      }
      for (const [table, rows] of grouped.entries()) {
        const cols = DO_EXPORT_SPECS[table];
        const placeholders = cols.map(() => "?").join(", ");
        const sqlText = `INSERT OR REPLACE INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`;
        for (const row of rows) {
          const vals = cols.map((c) => (row[c] === undefined ? null : row[c]));
          this.sql.exec(sqlText, ...vals);
        }
        counts[table] = rows.length;
      }
    });
  } catch (err) {
    return { ok: false, status: 400, error: `Import failed: ${String(err && err.message ? err.message : err)}` };
  }
  this.authorZoneCounts.clear();
  return { ok: true, status: 200, counts };
}
