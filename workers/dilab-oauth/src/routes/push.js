// Web Push subscription management and test dispatch routes (/push/*).

import { ensureCoreTablesSchema, verifyLabMember } from "../lib/auth.js";
import {
  ensurePushSchema,
  isAllowedPushEndpoint,
  b64uToBytes,
  sendWebPushMessage
} from "../push/webpush.js";

export async function handlePushRoutes(request, env, url, corsHeaders) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (url.pathname === "/push/vapid-key" && request.method === "GET") {
    const pub = String(env.VAPID_PUBLIC_KEY || "").trim();
    if (!pub) {
      return Response.json(
        { error: "Web Push VAPID key not configured" },
        { status: 503, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
      );
    }
    return Response.json(
      { ok: true, publicKey: pub },
      { headers: { ...corsHeaders, "Cache-Control": "public, max-age=3600" } }
    );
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
  const member = authCheck.member;
  await ensurePushSchema(env.CALENDAR_DB);
  await ensureCoreTablesSchema(env.CALENDAR_DB);

  if (url.pathname === "/push/status" && request.method === "GET") {
    const res = await env.CALENDAR_DB.prepare(
      "SELECT endpoint, notify_eve AS notifyEve, notify_morning AS notifyMorning, updated_at AS updatedAt FROM push_subscriptions WHERE lower(user_login) = lower(?)"
    )
      .bind(member.login)
      .all();
    const rows = Array.isArray(res && res.results) ? res.results : [];
    return Response.json(
      {
        ok: true,
        count: rows.length,
        subscriptions: rows.map((r) => ({
          endpoint: r.endpoint,
          notifyEve: Boolean(r.notifyEve),
          notifyMorning: Boolean(r.notifyMorning),
          updatedAt: r.updatedAt
        }))
      },
      { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
    );
  }

  if (url.pathname === "/push/subscribe" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {
      return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: corsHeaders });
    }
    const endpoint = String(body.endpoint || "").trim();
    const keys = body.keys && typeof body.keys === "object" ? body.keys : {};
    const p256dh = String(keys.p256dh || "").trim();
    const auth = String(keys.auth || "").trim();
    if (!isAllowedPushEndpoint(endpoint)) {
      return Response.json({ error: "Unsupported or invalid push endpoint" }, { status: 400, headers: corsHeaders });
    }
    let p256Bytes;
    let authBytes;
    try {
      p256Bytes = b64uToBytes(p256dh);
      authBytes = b64uToBytes(auth);
    } catch (_) {
      return Response.json({ error: "Malformed base64 Web Push keys" }, { status: 400, headers: corsHeaders });
    }
    if (p256Bytes.length !== 65 || p256Bytes[0] !== 4 || authBytes.length !== 16) {
      return Response.json({ error: "Invalid Web Push encryption keys" }, { status: 400, headers: corsHeaders });
    }
    try {
      await crypto.subtle.importKey("raw", p256Bytes, { name: "ECDH", namedCurve: "P-256" }, false, []);
    } catch (_) {
      return Response.json({ error: "Invalid P-256 public key point" }, { status: 400, headers: corsHeaders });
    }
    const notifyEve = body.notifyEve === false ? 0 : 1;
    const notifyMorning = body.notifyMorning === false ? 0 : 1;

    await env.CALENDAR_DB.prepare(
      `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_login, user_name, notify_eve, notify_morning, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(endpoint) DO UPDATE SET
         p256dh = excluded.p256dh,
         auth = excluded.auth,
         user_login = excluded.user_login,
         user_name = excluded.user_name,
         notify_eve = excluded.notify_eve,
         notify_morning = excluded.notify_morning,
         updated_at = datetime('now')`
    )
      .bind(endpoint, p256dh, auth, member.login, member.name || member.login, notifyEve, notifyMorning)
      .run();

    return Response.json(
      { ok: true, notifyEve: Boolean(notifyEve), notifyMorning: Boolean(notifyMorning) },
      { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
    );
  }

  if (url.pathname === "/push/unsubscribe" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch (_) {}
    const endpoint = String(body.endpoint || "").trim();
    if (!endpoint) {
      return Response.json({ error: "Missing endpoint" }, { status: 400, headers: corsHeaders });
    }
    await env.CALENDAR_DB.prepare(
      "DELETE FROM push_subscriptions WHERE endpoint = ? AND lower(user_login) = lower(?)"
    )
      .bind(endpoint, member.login)
      .run();
    return Response.json({ ok: true }, { headers: { ...corsHeaders, "Cache-Control": "no-store" } });
  }

  if (url.pathname === "/push/test" && request.method === "POST") {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_JWK) {
      return Response.json({ error: "VAPID secrets not configured" }, { status: 503, headers: corsHeaders });
    }
    const subRes = await env.CALENDAR_DB.prepare(
      "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE lower(user_login) = lower(?)"
    )
      .bind(member.login)
      .all();
    const subs = Array.isArray(subRes && subRes.results) ? subRes.results : [];
    if (subs.length === 0) {
      return Response.json(
        { error: "이 계정에 등록된 알림 기기가 없습니다. 먼저 '일정 알림 켜기'를 눌러주세요." },
        { status: 404, headers: corsHeaders }
      );
    }
    const testPayload = {
      title: "DI Lab 일정 알림 테스트",
      body: `${member.name || member.login}님, 전날 21:00 · 당일 08:30 일정 푸시 알림이 정상 연결되었습니다.`,
      url: "https://dilab-pnu.github.io/#calendar",
      tag: `dilab-test-${Date.now()}`
    };
    let sent = 0;
    let failed = 0;
    let pruned = 0;
    const results = await Promise.allSettled(subs.map((sub) => sendWebPushMessage(sub, testPayload, env)));
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      if (r.status === "fulfilled" && r.value.ok) {
        sent += 1;
      } else {
        failed += 1;
        if (r.status === "fulfilled" && r.value.gone) {
          pruned += 1;
          try {
            await env.CALENDAR_DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?")
              .bind(subs[i].endpoint)
              .run();
          } catch (_) {}
        }
      }
    }
    return Response.json(
      { ok: sent > 0, sent, failed, pruned },
      { status: sent > 0 ? 200 : 502, headers: { ...corsHeaders, "Cache-Control": "no-store" } }
    );
  }

  return new Response("Not Found", { status: 404, headers: corsHeaders });
}
