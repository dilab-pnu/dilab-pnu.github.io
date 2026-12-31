// Shared Lab Calendar D1 routes (/calendar).

import { ensureCoreTablesSchema, verifyLabMember } from "../lib/auth.js";
import { listUnreadBoardNotifications } from "./board.js";

export const ALLOWED_CATEGORIES = new Set(["meeting", "conference", "class", "deadline", "general"]);

export function normalizePresentersList(rawVal) {
  let list = [];
  if (Array.isArray(rawVal)) {
    list = rawVal;
  } else if (typeof rawVal === "string") {
    const trimmed = rawVal.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed;
      } catch (_) {
        list = trimmed.split(/[,/\n]+/);
      }
    } else if (trimmed) {
      list = trimmed.split(/[,/\n]+/);
    }
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item == null ? "" : item).trim().slice(0, 40);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 20) break;
  }
  return out;
}

export function sanitizeEventInput(raw, fallbackAuthor) {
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
  const author = String(fallbackAuthor || raw.author || "").trim().slice(0, 60);
  const updatedBy = String(fallbackAuthor || author || "").trim().slice(0, 60);
  const presenters = category === "meeting" ? normalizePresentersList(raw.presenters) : [];
  return { id, date, endDate: safeEndDate, category, time, title, location, author, updatedBy, presenters };
}

export async function listCalendarEvents(db) {
  const res = await db
    .prepare(
      "SELECT id, date, end_date AS endDate, category, time, title, location, author, updated_by AS updatedBy, presenters, created_at AS createdAt, updated_at AS updatedAt FROM calendar_events ORDER BY date ASC, time ASC, created_at ASC"
    )
    .all();
  const rows = Array.isArray(res && res.results) ? res.results : [];
  return rows.map((r) => ({
    ...r,
    updatedBy: String(r.updatedBy || ""),
    presenters: normalizePresentersList(r.presenters)
  }));
}

export function upsertStatement(db, ev) {
  const presentersJson = ev.presenters && ev.presenters.length > 0 ? JSON.stringify(ev.presenters) : "";
  return db
    .prepare(
      `INSERT INTO calendar_events (id, date, end_date, category, time, title, location, author, updated_by, presenters, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         date = excluded.date,
         end_date = excluded.end_date,
         category = excluded.category,
         time = excluded.time,
         title = excluded.title,
         location = excluded.location,
         updated_by = excluded.updated_by,
         presenters = excluded.presenters,
         updated_at = datetime('now')`
    )
    .bind(ev.id, ev.date, ev.endDate, ev.category, ev.time, ev.title, ev.location, ev.author, ev.updatedBy || "", presentersJson);
}

export async function handleCalendarRoute(request, env, url, corsHeaders) {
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
  await ensureCoreTablesSchema(env.CALENDAR_DB);

  if (request.method === "GET") {
    const [events, notifications] = await Promise.all([
      listCalendarEvents(env.CALENDAR_DB),
      listUnreadBoardNotifications(env.CALENDAR_DB, authCheck.member.login)
    ]);
    return Response.json(
      { ok: true, user: authCheck.member.login, member: authCheck.member, events, notifications },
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
