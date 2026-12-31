// Site visit analytics ingestion & maintainer summary routes (/visits).

import { ALLOWED_ORIGINS, normalizeClientIp, hashShort } from "../lib/http.js";
import { verifyLabMember } from "../lib/auth.js";

const siteVisitsSchemaPromises = new WeakMap();
export async function ensureSiteVisitsSchema(db) {
  if (!db) return;
  let p = siteVisitsSchemaPromises.get(db);
  if (!p) {
    p = (async () => {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS site_visits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            org TEXT NOT NULL DEFAULT '',
            asn INTEGER NOT NULL DEFAULT 0,
            country TEXT NOT NULL DEFAULT '',
            city TEXT NOT NULL DEFAULT '',
            route TEXT NOT NULL DEFAULT '',
            ref_tag TEXT NOT NULL DEFAULT '',
            referrer TEXT NOT NULL DEFAULT '',
            visited_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        )
        .run();
      await db
        .prepare("CREATE INDEX IF NOT EXISTS idx_site_visits_at ON site_visits (visited_at DESC)")
        .run();
    })().catch((err) => {
      siteVisitsSchemaPromises.delete(db);
      throw err;
    });
    siteVisitsSchemaPromises.set(db, p);
  }
  return p;
}

const SELF_REFERRER_HOSTS = new Set([
  "dilab-pnu.github.io",
  "dilab.pusan.ac.kr",
  "localhost",
  "127.0.0.1"
]);

const VISIT_DEDUP_MS = 10 * 60 * 1000;
const VISIT_BURST_WINDOW_MS = 60 * 1000;
const VISIT_BURST_MAX = 12;
const visitDedupMap = new Map();
const visitBurstMap = new Map();

export function checkVisitThrottle(ipHash, uaHash, route, refTag, nowMs) {
  if (visitDedupMap.size > 4000) {
    for (const [k, exp] of visitDedupMap) {
      if (exp <= nowMs) visitDedupMap.delete(k);
    }
    if (visitDedupMap.size > 4000) visitDedupMap.clear();
  }
  if (visitBurstMap.size > 4000) {
    for (const [k, rec] of visitBurstMap) {
      if (rec.resetAt <= nowMs) visitBurstMap.delete(k);
    }
    if (visitBurstMap.size > 4000) visitBurstMap.clear();
  }

  const burst = visitBurstMap.get(ipHash);
  if (!burst || burst.resetAt <= nowMs) {
    visitBurstMap.set(ipHash, { count: 1, resetAt: nowMs + VISIT_BURST_WINDOW_MS });
  } else {
    burst.count += 1;
    if (burst.count > VISIT_BURST_MAX) {
      return { blocked: true, reason: "burst" };
    }
  }

  const dedupKey = `${ipHash}|${uaHash}|${route}|${refTag}`;
  const prevExp = visitDedupMap.get(dedupKey) || 0;
  if (prevExp > nowMs) {
    return { blocked: true, reason: "dedup" };
  }
  return { blocked: false, dedupKey };
}

export function sanitizeReferrerHost(rawRef, selfHost) {
  const s = String(rawRef || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    const host = String(u.hostname || "").toLowerCase().slice(0, 120);
    const selfLower = String(selfHost || "").toLowerCase();
    if (!host || SELF_REFERRER_HOSTS.has(host) || (selfLower && host === selfLower)) return "";
    return host;
  } catch (_) {
    return "";
  }
}

export async function handleVisitsRoute(request, env, url, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (!env.CALENDAR_DB) {
    return Response.json({ error: "CALENDAR_DB not bound" }, { status: 500, headers: corsHeaders });
  }

  if (request.method === "POST") {
    const reqOrigin = request.headers.get("Origin") || "";
    if (!reqOrigin || !ALLOWED_ORIGINS.includes(reqOrigin)) {
      return Response.json({ error: "Origin not allowed" }, { status: 403, headers: corsHeaders });
    }
    const ua = String(request.headers.get("User-Agent") || "");
    if (!ua || /bot|crawl|spider|slurp|headless|curl|wget|python-requests|go-http-client/i.test(ua)) {
      return Response.json({ ok: true, skipped: true }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
    }
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const cf = request.cf || {};
    const org = String(cf.asOrganization || "").trim().slice(0, 120);
    const asnNum = Number(cf.asn);
    const asn = Number.isFinite(asnNum) && asnNum > 0 ? Math.floor(asnNum) : 0;
    const country = String(cf.country || "").trim().slice(0, 16);
    const city = String(cf.city || "").trim().slice(0, 80);
    const rawRoute = String(body.route || "#home").trim();
    const route = /^#[a-z0-9_-]{1,32}$/i.test(rawRoute) ? rawRoute.toLowerCase() : "#home";
    const rawRef = String(body.ref || "").trim();
    const refTag = /^[a-zA-Z0-9._-]{1,48}$/.test(rawRef) ? rawRef : "";
    const referrer = sanitizeReferrerHost(body.referrer, url.hostname);

    const clientIp =
      request.headers.get("CF-Connecting-IP") ||
      String(request.headers.get("X-Forwarded-For") || "").split(",")[0].trim() ||
      "unknown";
    const ipHash = hashShort(normalizeClientIp(clientIp));
    const uaHash = hashShort(ua.slice(0, 120));
    const nowMs = Date.now();
    const throttle = checkVisitThrottle(ipHash, uaHash, route, refTag, nowMs);
    if (throttle.blocked) {
      return Response.json(
        { ok: true, throttled: true, reason: throttle.reason },
        { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    }

    const cacheKeyUrl = `https://dilab-visits-dedup.internal/${encodeURIComponent(throttle.dedupKey)}`;
    const cfCache = typeof caches !== "undefined" && caches && caches.default ? caches.default : null;
    if (cfCache) {
      try {
        const hit = await cfCache.match(cacheKeyUrl);
        if (hit) {
          return Response.json(
            { ok: true, throttled: true, reason: "cache_dedup" },
            { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }
      } catch (_) {}
    }

    try {
      await ensureSiteVisitsSchema(env.CALENDAR_DB);
      await env.CALENDAR_DB.prepare(
        "INSERT INTO site_visits (org, asn, country, city, route, ref_tag, referrer) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
        .bind(org, asn, country, city, route, refTag, referrer)
        .run();
      visitDedupMap.set(throttle.dedupKey, nowMs + VISIT_DEDUP_MS);
      if (cfCache) {
        try {
          await cfCache.put(
            cacheKeyUrl,
            new Response("1", { headers: { "Cache-Control": "public, max-age=600" } })
          );
        } catch (_) {}
      }
      if (Math.random() < 0.05) {
        try {
          await env.CALENDAR_DB.prepare(
            "DELETE FROM site_visits WHERE id < (SELECT id FROM site_visits ORDER BY id DESC LIMIT 1 OFFSET 1999)"
          ).run();
        } catch (_) {}
      }
      return Response.json({ ok: true }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
    } catch (err) {
      return Response.json(
        { error: "Failed to record visit", detail: String(err && err.message ? err.message : err) },
        { status: 500, headers: corsHeaders }
      );
    }
  }

  if (request.method === "GET") {
    const authCheck = await verifyLabMember(request, env);
    if (!authCheck.ok) {
      return Response.json(
        { error: authCheck.error },
        { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    }
    if (!authCheck.member || !authCheck.member.isMaintainer) {
      return Response.json(
        { error: "Maintainer permission required" },
        { status: 403, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    }
    try {
      await ensureSiteVisitsSchema(env.CALENDAR_DB);
      const [recentRes, orgRes, refRes, totalRes] = await Promise.all([
        env.CALENDAR_DB.prepare(
          "SELECT id, org, asn, country, city, route, ref_tag AS refTag, referrer, visited_at AS visitedAt FROM site_visits ORDER BY id DESC LIMIT 120"
        ).all(),
        env.CALENDAR_DB.prepare(
          "SELECT org, COUNT(*) AS cnt FROM site_visits WHERE org != '' AND visited_at >= datetime('now', '-30 days') GROUP BY org ORDER BY cnt DESC LIMIT 15"
        ).all(),
        env.CALENDAR_DB.prepare(
          "SELECT ref_tag AS refTag, COUNT(*) AS cnt FROM site_visits WHERE ref_tag != '' AND visited_at >= datetime('now', '-30 days') GROUP BY ref_tag ORDER BY cnt DESC LIMIT 15"
        ).all(),
        env.CALENDAR_DB.prepare(
          "SELECT COUNT(*) AS cnt FROM site_visits WHERE visited_at >= datetime('now', '-30 days')"
        ).first()
      ]);
      return Response.json(
        {
          visits: (recentRes && recentRes.results) || [],
          topOrgs: (orgRes && orgRes.results) || [],
          topRefs: (refRes && refRes.results) || [],
          total30d: Number((totalRes && totalRes.cnt) || 0)
        },
        { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    } catch (err) {
      return Response.json(
        { error: "Failed to load visits", detail: String(err && err.message ? err.message : err) },
        { status: 500, headers: corsHeaders }
      );
    }
  }

  return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
}
