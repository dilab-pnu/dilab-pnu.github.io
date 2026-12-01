// DI Lab @ PNU — Cloudflare Worker: GitHub OAuth Relay + Playground Likes + Shared D1 Lab Calendar
// Deployed to: https://dilab-oauth.core-deck.workers.dev
// Bindings required:
//   - Secret Text: GITHUB_CLIENT_ID
//   - Secret Text: GITHUB_CLIENT_SECRET
//   - KV Namespace: LIKES_KV
//   - D1 Database: CALENDAR_DB (dilab-calendar-db)

const ORG_NAME = "dilab-pnu";
const REPO_SLUG = "dilab-pnu/dilab-pnu.github.io";
const ALLOWED_CATEGORIES = new Set(["meeting", "conference", "class", "deadline", "general"]);
const ALLOWED_ORIGINS = [
  "https://dilab-pnu.github.io",
  "https://dilab.pusan.ac.kr",
  "http://dilab.pusan.ac.kr",
  "http://localhost:8090",
  "http://127.0.0.1:8090"
];

function buildCorsHeaders(request) {
  const reqOrigin = request.headers.get("Origin") || "";
  const corsOrigin = ALLOWED_ORIGINS.includes(reqOrigin) ? reqOrigin : "https://dilab-pnu.github.io";
  return {
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin"
  };
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function ghApi(path, token) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "dilab-oauth-worker"
    }
  });
  let data = null;
  try {
    data = await res.json();
  } catch (_) {}
  return { ok: res.ok, status: res.status, data };
}

async function verifyLabMember(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  const token = m ? m[1].trim() : "";
  if (!token) {
    return { ok: false, status: 401, error: "Missing Authorization token" };
  }

  const tokenHash = await sha256Hex(token);
  const cacheKey = `cal_auth:${tokenHash}`;
  if (env.LIKES_KV) {
    try {
      const cached = await env.LIKES_KV.get(cacheKey, "json");
      if (cached && cached.login) {
        return { ok: true, member: cached };
      }
    } catch (_) {}
  }

  const userRes = await ghApi("/user", token);
  if (!userRes.ok || !userRes.data || !userRes.data.login) {
    return { ok: false, status: 401, error: "Invalid GitHub session token" };
  }
  const user = userRes.data;

  let authorized = false;
  const memRes = await ghApi(`/user/memberships/orgs/${ORG_NAME}`, token);
  if (memRes.ok && memRes.data && memRes.data.state === "active") {
    authorized = true;
  }
  if (!authorized) {
    const pubMem = await ghApi(`/orgs/${ORG_NAME}/members/${encodeURIComponent(user.login)}`, token);
    if (pubMem.status === 204) authorized = true;
  }
  if (!authorized) {
    const repoRes = await ghApi(`/repos/${REPO_SLUG}`, token);
    const perms = (repoRes.ok && repoRes.data && repoRes.data.permissions) || {};
    if (perms.admin || perms.maintain || perms.push) authorized = true;
  }

  if (!authorized) {
    return { ok: false, status: 403, error: `User @${user.login} is not an active ${ORG_NAME} member` };
  }

  const member = { login: user.login, name: user.name || user.login };
  if (env.LIKES_KV) {
    try {
      await env.LIKES_KV.put(cacheKey, JSON.stringify(member), { expirationTtl: 600 });
    } catch (_) {}
  }
  return { ok: true, member };
}

function sanitizeEventInput(raw, fallbackAuthor) {
  if (!raw || typeof raw !== "object") return null;
  const date = String(raw.date || "").trim();
  const endDate = String(raw.endDate || "").trim();
  const title = String(raw.title || "").trim().slice(0, 160);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !title) return null;
  const safeEndDate = /^\d{4}-\d{2}-\d{2}$/.test(endDate) && endDate >= date ? endDate : "";
  const rawCat = String(raw.category || "general").trim();
  const category = ALLOWED_CATEGORIES.has(rawCat) ? rawCat : "general";
  const time = String(raw.time || "").trim().slice(0, 60);
  const location = String(raw.location || "").trim().slice(0, 200);
  const rawId = String(raw.id || "").trim();
  const id = /^[a-zA-Z0-9_-]{3,64}$/.test(rawId)
    ? rawId
    : `cal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const author = String(raw.author || fallbackAuthor || "").trim().slice(0, 60) || fallbackAuthor;
  return { id, date, endDate: safeEndDate, category, time, title, location, author };
}

async function listCalendarEvents(db) {
  const res = await db
    .prepare(
      "SELECT id, date, end_date AS endDate, category, time, title, location, author, created_at AS createdAt, updated_at AS updatedAt FROM calendar_events ORDER BY date ASC, time ASC, created_at ASC"
    )
    .all();
  return Array.isArray(res && res.results) ? res.results : [];
}

function upsertStatement(db, ev) {
  return db
    .prepare(
      `INSERT INTO calendar_events (id, date, end_date, category, time, title, location, author, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         date = excluded.date,
         end_date = excluded.end_date,
         category = excluded.category,
         time = excluded.time,
         title = excluded.title,
         location = excluded.location,
         updated_at = datetime('now')`
    )
    .bind(ev.id, ev.date, ev.endDate, ev.category, ev.time, ev.title, ev.location, ev.author);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = buildCorsHeaders(request);

    if (url.pathname === "/likes") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      if (!env.LIKES_KV) {
        return Response.json({ error: "LIKES_KV not bound" }, { status: 500, headers: corsHeaders });
      }
      if (request.method === "GET") {
        const rawId = url.searchParams.get("id") || "superliminal";
        const id = /^[a-z0-9_-]{1,40}$/i.test(rawId) ? rawId : "superliminal";
        const val = await env.LIKES_KV.get("likes:" + id);
        const count = Math.max(0, parseInt(val || "0", 10) || 0);
        return Response.json({ id, count }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
      }
      if (request.method === "POST") {
        let body = {};
        try {
          body = await request.json();
        } catch (_) {}
        const rawId = String(body.id || "superliminal");
        const id = /^[a-z0-9_-]{1,40}$/i.test(rawId) ? rawId : "superliminal";
        const delta = Number(body.delta) >= 0 ? 1 : -1;
        const val = await env.LIKES_KV.get("likes:" + id);
        const cur = Math.max(0, parseInt(val || "0", 10) || 0);
        const next = Math.max(0, cur + delta);
        await env.LIKES_KV.put("likes:" + id, String(next));
        return Response.json({ id, count: next }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
      }
      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
    }

    if (url.pathname === "/calendar") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      if (!env.CALENDAR_DB) {
        return Response.json({ error: "CALENDAR_DB not bound" }, { status: 500, headers: corsHeaders });
      }

      const authCheck = await verifyLabMember(request, env);
      if (!authCheck.ok) {
        return Response.json(
          { error: authCheck.error },
          { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      if (request.method === "GET") {
        const events = await listCalendarEvents(env.CALENDAR_DB);
        return Response.json(
          { ok: true, user: authCheck.member.login, events },
          { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      if (request.method === "POST") {
        let body = {};
        try {
          body = await request.json();
        } catch (_) {
          return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: corsHeaders });
        }

        if (body && body.action === "delete") {
          const delId = String(body.id || "").trim();
          if (!/^[a-zA-Z0-9_-]{3,64}$/.test(delId)) {
            return Response.json({ error: "Invalid event id" }, { status: 400, headers: corsHeaders });
          }
          await env.CALENDAR_DB.prepare("DELETE FROM calendar_events WHERE id = ?").bind(delId).run();
          const events = await listCalendarEvents(env.CALENDAR_DB);
          return Response.json(
            { ok: true, events },
            { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
          );
        }

        const rawItems = Array.isArray(body && body.events)
          ? body.events.slice(0, 100)
          : [body && body.event ? body.event : body];
        const stmts = [];
        for (const item of rawItems) {
          const clean = sanitizeEventInput(item, authCheck.member.login);
          if (clean) stmts.push(upsertStatement(env.CALENDAR_DB, clean));
        }
        if (stmts.length === 0) {
          return Response.json({ error: "No valid calendar event data" }, { status: 400, headers: corsHeaders });
        }
        if (stmts.length === 1) {
          await stmts[0].run();
        } else {
          await env.CALENDAR_DB.batch(stmts);
        }
        const events = await listCalendarEvents(env.CALENDAR_DB);
        return Response.json(
          { ok: true, events },
          { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      if (request.method === "DELETE") {
        const delId = String(url.searchParams.get("id") || "").trim();
        if (!/^[a-zA-Z0-9_-]{3,64}$/.test(delId)) {
          return Response.json({ error: "Invalid event id" }, { status: 400, headers: corsHeaders });
        }
        await env.CALENDAR_DB.prepare("DELETE FROM calendar_events WHERE id = ?").bind(delId).run();
        const events = await listCalendarEvents(env.CALENDAR_DB);
        return Response.json(
          { ok: true, events },
          { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }

      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
    }

    if (url.pathname === "/auth") {
      if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
        return new Response("OAuth secrets not configured yet.", { status: 503 });
      }
      const origin = url.searchParams.get("origin") || "https://dilab-pnu.github.io";
      const safeOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : "https://dilab-pnu.github.io";
      const nextRoute = url.searchParams.get("next") === "calendar" ? "calendar" : "admin";
      const ghUrl = new URL("https://github.com/login/oauth/authorize");
      ghUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
      ghUrl.searchParams.set("scope", "repo admin:org");
      ghUrl.searchParams.set("redirect_uri", url.origin + "/callback");
      ghUrl.searchParams.set("state", `${safeOrigin}|${nextRoute}`);
      return Response.redirect(ghUrl.toString(), 302);
    }

    if (url.pathname === "/callback") {
      const code = url.searchParams.get("code");
      const rawState = url.searchParams.get("state") || "https://dilab-pnu.github.io|admin";
      const [rawOrigin, rawNext] = rawState.split("|");
      const safeOrigin = ALLOWED_ORIGINS.includes(rawOrigin) ? rawOrigin : "https://dilab-pnu.github.io";
      const targetHash = rawNext === "calendar" ? "#calendar" : "#admin";
      if (!code) {
        return new Response("Missing OAuth code", { status: 400 });
      }

      const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          client_id: env.GITHUB_CLIENT_ID,
          client_secret: env.GITHUB_CLIENT_SECRET,
          code
        })
      });
      const data = await tokenRes.json();
      const payload = JSON.stringify({
        type: "dilab_github_oauth",
        token: data.access_token || "",
        error: data.error_description || data.error || ""
      });

      const html = `<!doctype html><meta charset="utf-8"><title>DI Lab Auth</title><script>
        const p = ${payload};
        if (window.opener) {
          window.opener.postMessage(p, ${JSON.stringify(safeOrigin)});
          window.close();
        } else if (p.token) {
          location.replace(${JSON.stringify(safeOrigin)} + "/?oauth_token=" + encodeURIComponent(p.token) + ${JSON.stringify(targetHash)});
        } else {
          document.body.textContent = "Login error: " + (p.error || "unknown");
        }
      </script>`;
      return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }

    return new Response("DI Lab OAuth & Calendar Worker OK");
  }
};
