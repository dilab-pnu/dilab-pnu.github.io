// Lab session exchange, status, and logout routes (/session/*).

import { sha256Hex } from "../lib/http.js";
import {
  SESSION_TOKEN_PREFIX,
  SESSION_TTL_DAYS,
  ensureSessionsSchema,
  issueLabSession,
  verifyLabMember
} from "../lib/auth.js";

export async function handleSessionRoutes(request, env, url, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (url.pathname === "/session/exchange" && request.method === "POST") {
    if (!env.CALENDAR_DB) {
      return Response.json(
        { error: "Session database not configured" },
        { status: 503, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    }
    const authCheck = await verifyLabMember(request, env, { bypassCache: true });
    if (!authCheck.ok) {
      return Response.json(
        { error: authCheck.error },
        { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    }
    if (authCheck.authType === "session") {
      return Response.json(
        { ok: true, alreadySession: true, member: authCheck.member, expiresInDays: SESSION_TTL_DAYS },
        { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    }
    try {
      const sessionToken = await issueLabSession(env.CALENDAR_DB, authCheck.member);
      return Response.json(
        { ok: true, sessionToken, member: authCheck.member, expiresInDays: SESSION_TTL_DAYS },
        { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    } catch (_) {
      return Response.json(
        { error: "Session issuance temporarily unavailable" },
        { status: 503, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    }
  }
  if (url.pathname === "/session/logout" && request.method === "POST") {
    let body = {};
    try {
      const txt = await request.text();
      if (txt) body = JSON.parse(txt);
    } catch (_) {}
    const revokeAll = Boolean(body && body.all);
    const targetLogin = String((body && body.login) || "").trim();
    const auth = request.headers.get("Authorization") || "";
    const m = auth.match(/^Bearer\s+(.+)$/i);
    const token = m ? m[1].trim() : "";

    if (env.CALENDAR_DB && (revokeAll || targetLogin)) {
      const authCheck = await verifyLabMember(request, env, { bypassCache: true });
      if (!authCheck.ok) {
        return Response.json(
          { error: authCheck.error },
          { status: authCheck.status, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }
      if (targetLogin && targetLogin.toLowerCase() !== authCheck.member.login.toLowerCase() && !authCheck.member.isOwner) {
        return Response.json(
          { error: "Owner permission required to revoke another member's sessions" },
          { status: 403, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }
      const loginToRevoke = targetLogin || authCheck.member.login;
      try {
        await ensureSessionsSchema(env.CALENDAR_DB);
        await env.CALENDAR_DB.prepare("DELETE FROM lab_sessions WHERE lower(user_login) = lower(?)").bind(loginToRevoke).run();
      } catch (_) {
        return Response.json(
          { error: "Session revocation temporarily unavailable" },
          { status: 503, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
        );
      }
      return Response.json({ ok: true, revokedAll: true }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
    }

    if (token && token.startsWith(SESSION_TOKEN_PREFIX) && env.CALENDAR_DB) {
      try {
        await ensureSessionsSchema(env.CALENDAR_DB);
        const tokenHash = await sha256Hex(token);
        await env.CALENDAR_DB.prepare("DELETE FROM lab_sessions WHERE token_hash = ?").bind(tokenHash).run();
      } catch (_) {}
    }
    return Response.json({ ok: true }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
  }
  return new Response("Not Found", { status: 404, headers: corsHeaders });
}
