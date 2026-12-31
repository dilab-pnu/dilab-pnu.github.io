// Playground likes counter routes (/likes) with D1/KV persistence and burst rate limiting.

import { ALLOWED_ORIGINS, normalizeClientIp, hashShort } from "../lib/http.js";

export const ALLOWED_LIKE_IDS = new Set(["superliminal", "proctor_race", "your_home_is_here"]);
const LIKE_BURST_WINDOW_MS = 60 * 1000;
const LIKE_BURST_MAX = 20;
const likeBurstMap = new Map();
const likesSchemaPromises = new WeakMap();

export function ensureLikesSchema(db) {
  if (!db) return Promise.resolve();
  let p = likesSchemaPromises.get(db);
  if (!p) {
    p = db
      .prepare("CREATE TABLE IF NOT EXISTS playground_likes (id TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0)")
      .run()
      .catch((err) => {
        likesSchemaPromises.delete(db);
        throw err;
      });
    likesSchemaPromises.set(db, p);
  }
  return p;
}

export async function handleLikesRoute(request, env, url, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (!env.LIKES_KV && !env.CALENDAR_DB) {
    return Response.json({ error: "Likes storage not bound" }, { status: 500, headers: corsHeaders });
  }
  const readSeededCount = async (id) => {
    if (env.CALENDAR_DB) {
      await ensureLikesSchema(env.CALENDAR_DB);
      const row = await env.CALENDAR_DB.prepare("SELECT count FROM playground_likes WHERE id = ?").bind(id).first();
      if (row && typeof row.count === "number") return Math.max(0, row.count);
      let seed = 0;
      if (env.LIKES_KV) {
        // Propagate transient KV errors instead of seeding D1 with 0 and overwriting historical counts.
        const kvVal = await env.LIKES_KV.get("likes:" + id);
        seed = Math.max(0, parseInt(kvVal || "0", 10) || 0);
      }
      await env.CALENDAR_DB
        .prepare("INSERT OR IGNORE INTO playground_likes (id, count) VALUES (?, ?)")
        .bind(id, seed)
        .run();
      const seededRow = await env.CALENDAR_DB.prepare("SELECT count FROM playground_likes WHERE id = ?").bind(id).first();
      return seededRow ? Math.max(0, Number(seededRow.count) || 0) : seed;
    }
    const val = await env.LIKES_KV.get("likes:" + id);
    return Math.max(0, parseInt(val || "0", 10) || 0);
  };
  if (request.method === "GET") {
    const rawId = url.searchParams.get("id");
    const id = rawId === null || rawId === "" ? "superliminal" : String(rawId).trim();
    if (!ALLOWED_LIKE_IDS.has(id)) {
      return Response.json({ error: "Unknown game id" }, { status: 400, headers: corsHeaders });
    }
    const count = await readSeededCount(id);
    return Response.json({ id, count }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
  }
  if (request.method === "POST") {
    const reqOrigin = request.headers.get("Origin") || "";
    if (!reqOrigin || !ALLOWED_ORIGINS.includes(reqOrigin)) {
      return Response.json({ error: "Forbidden origin" }, { status: 403, headers: corsHeaders });
    }
    const ipKey = normalizeClientIp(request.headers.get("CF-Connecting-IP") || "");
    const nowMs = Date.now();
    if (likeBurstMap.size > 2000) {
      for (const [k, rec] of likeBurstMap) {
        if (!rec || rec.resetAt <= nowMs) likeBurstMap.delete(k);
      }
      // Evict oldest entries instead of flushing every active bucket
      if (likeBurstMap.size > 2000) {
        let dropCount = likeBurstMap.size - 1500;
        for (const k of likeBurstMap.keys()) {
          likeBurstMap.delete(k);
          if (--dropCount <= 0) break;
        }
      }
    }
    let bucket = likeBurstMap.get(ipKey);
    if (!bucket || bucket.resetAt <= nowMs) {
      bucket = { count: 0, resetAt: nowMs + LIKE_BURST_WINDOW_MS };
      likeBurstMap.set(ipKey, bucket);
    }
    bucket.count += 1;
    if (bucket.count > LIKE_BURST_MAX) {
      return Response.json({ error: "Too many requests" }, { status: 429, headers: corsHeaders });
    }
    let body = null;
    try {
      body = await request.json();
    } catch (_) {}
    const id = String((body && body.id) || "superliminal").trim();
    if (!ALLOWED_LIKE_IDS.has(id)) {
      return Response.json({ error: "Unknown game id" }, { status: 400, headers: corsHeaders });
    }
    const rawDelta = body && body.delta;
    if (rawDelta !== 1 && rawDelta !== -1) {
      return Response.json({ error: "Invalid delta (must be 1 or -1)" }, { status: 400, headers: corsHeaders });
    }
    const delta = rawDelta;
    const cfCache = typeof caches !== "undefined" && caches && caches.default ? caches.default : null;
    const dedupKey = `https://dilab-likes-dedup.internal/${encodeURIComponent(hashShort(ipKey))}/${encodeURIComponent(id)}/${delta}`;
    if (cfCache) {
      try {
        const hit = await cfCache.match(dedupKey);
        if (hit) {
          return Response.json({ error: "Too many requests" }, { status: 429, headers: corsHeaders });
        }
      } catch (_) {}
    }
    let next = 0;
    if (env.CALENDAR_DB) {
      await readSeededCount(id);
      const upd = await env.CALENDAR_DB
        .prepare(
          "INSERT INTO playground_likes (id, count) VALUES (?, MAX(0, ?)) ON CONFLICT(id) DO UPDATE SET count = MAX(0, count + ?) RETURNING count"
        )
        .bind(id, delta, delta)
        .first();
      next = upd ? Math.max(0, Number(upd.count) || 0) : 0;
    } else {
      const val = await env.LIKES_KV.get("likes:" + id);
      const cur = Math.max(0, parseInt(val || "0", 10) || 0);
      next = Math.max(0, cur + delta);
      await env.LIKES_KV.put("likes:" + id, String(next));
    }
    if (cfCache) {
      try {
        await cfCache.put(
          dedupKey,
          new Response("1", { headers: { "Cache-Control": "public, max-age=2" } })
        );
      } catch (_) {}
    }
    return Response.json({ id, count: next }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
  }
  return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
}
