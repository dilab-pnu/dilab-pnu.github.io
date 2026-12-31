// RFC 8291 Web Push encryption, VAPID ES256 auth, and KST scheduled calendar digest dispatcher.

import { ensureCoreTablesSchema } from "../lib/auth.js";
import { normalizePresentersList } from "../routes/calendar.js";

export const PUSH_CATEGORY_LABELS = {
  meeting: "랩미팅",
  conference: "학회·세미나",
  deadline: "시험",
  class: "수업",
  general: "기타"
};

export const VAPID_SUBJECT = "mailto:j.kang@pusan.ac.kr";
const ALLOWED_PUSH_HOST_RE =
  /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.samsungosp\.com)$/i;

export function isAllowedPushEndpoint(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s || s.length > 1024) return false;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:") return false;
    return ALLOWED_PUSH_HOST_RE.test(u.hostname);
  } catch (_) {
    return false;
  }
}

export function bytesToB64u(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64uToBytes(str) {
  const clean = String(str || "").trim().replace(/-/g, "+").replace(/_/g, "/");
  if (!clean) return new Uint8Array(0);
  const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
  const bin = atob(clean + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function concatBytes(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export async function hmacSha256(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, dataBytes));
}

export async function encryptWebPushPayload(payloadObj, p256dhB64u, authB64u) {
  const uaPubBytes = b64uToBytes(p256dhB64u);
  const authBytes = b64uToBytes(authB64u);
  if (uaPubBytes.length !== 65 || uaPubBytes[0] !== 4) {
    throw new Error("Invalid p256dh public key");
  }
  if (authBytes.length !== 16) {
    throw new Error("Invalid auth secret");
  }

  const uaPubKey = await crypto.subtle.importKey(
    "raw",
    uaPubBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const asKeyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const asPubBytes = new Uint8Array(await crypto.subtle.exportKey("raw", asKeyPair.publicKey));
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: uaPubKey }, asKeyPair.privateKey, 256)
  );

  const te = new TextEncoder();
  const prkKey = await hmacSha256(authBytes, ecdhSecret);
  const keyInfo = concatBytes(te.encode("WebPush: info\0"), uaPubBytes, asPubBytes, new Uint8Array([1]));
  const ikm = await hmacSha256(prkKey, keyInfo);

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const prk = await hmacSha256(salt, ikm);
  const cekFull = await hmacSha256(prk, concatBytes(te.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])));
  const nonceFull = await hmacSha256(prk, concatBytes(te.encode("Content-Encoding: nonce\0"), new Uint8Array([1])));
  const cek = cekFull.slice(0, 16);
  const nonce = nonceFull.slice(0, 12);

  const payloadBytes = te.encode(typeof payloadObj === "string" ? payloadObj : JSON.stringify(payloadObj));
  const padded = concatBytes(payloadBytes, new Uint8Array([2]));

  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, padded)
  );

  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);
  const header = concatBytes(salt, rsBytes, new Uint8Array([asPubBytes.length]), asPubBytes);
  return concatBytes(header, ciphertext);
}

export async function buildVapidAuthHeader(endpoint, env) {
  const pubKey = String(env.VAPID_PUBLIC_KEY || "").trim();
  const privJwkRaw = String(env.VAPID_PRIVATE_JWK || "").trim();
  if (!pubKey || !privJwkRaw) {
    throw new Error("VAPID secrets not configured");
  }
  const aud = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const te = new TextEncoder();
  const headerB64 = bytesToB64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claimsB64 = bytesToB64u(te.encode(JSON.stringify({ aud, exp, sub: VAPID_SUBJECT })));
  const signingInput = `${headerB64}.${claimsB64}`;

  const privJwk = JSON.parse(privJwkRaw);
  const signingKey = await crypto.subtle.importKey(
    "jwk",
    privJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const sigBytes = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signingKey, te.encode(signingInput))
  );
  const jwt = `${signingInput}.${bytesToB64u(sigBytes)}`;
  return `vapid t=${jwt}, k=${pubKey}`;
}

export async function sendWebPushMessage(sub, payloadObj, env) {
  const bodyBytes = await encryptWebPushPayload(payloadObj, sub.p256dh, sub.auth);
  const authHeader = await buildVapidAuthHeader(sub.endpoint, env);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      TTL: "86400",
      Urgency: "normal"
    },
    body: bodyBytes
  });
  return {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    gone: res.status === 404 || res.status === 410
  };
}

const pushSchemaPromises = new WeakMap();
export async function ensurePushSchema(db) {
  if (!db) return;
  let p = pushSchemaPromises.get(db);
  if (!p) {
    p = (async () => {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS push_subscriptions (
            endpoint TEXT PRIMARY KEY,
            p256dh TEXT NOT NULL,
            auth TEXT NOT NULL,
            user_login TEXT NOT NULL,
            user_name TEXT NOT NULL DEFAULT '',
            notify_eve INTEGER NOT NULL DEFAULT 1,
            notify_morning INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        )
        .run();
      await db
        .prepare("CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions (user_login)")
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS push_dispatch_log (
            slot_key TEXT PRIMARY KEY,
            sent_count INTEGER NOT NULL DEFAULT 0,
            dispatched_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        )
        .run();
    })().catch((err) => {
      pushSchemaPromises.delete(db);
      throw err;
    });
    pushSchemaPromises.set(db, p);
  }
  return p;
}

export function formatKstIsoDate(msUtc) {
  const kst = new Date(msUtc + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kst.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildCalendarDigestPayload(events, targetDateIso, slot) {
  if (!Array.isArray(events) || events.length === 0) return null;
  const isEve = slot === "eve";
  const prefix = isEve ? "내일" : "오늘";
  const title = `DI Lab ${prefix} 일정 (${events.length}건)`;
  const lines = events.slice(0, 3).map((ev) => {
    const catLabel = PUSH_CATEGORY_LABELS[ev.category] || "일정";
    const timePart = ev.time ? ` ${String(ev.time).slice(0, 24)}` : "";
    const shortTitle = String(ev.title || "일정").slice(0, 60);
    const pres = ev.category === "meeting" ? normalizePresentersList(ev.presenters) : [];
    const presList = pres.slice(0, 4).join(", ") + (pres.length > 4 ? ` 외 ${pres.length - 4}명` : "");
    const presPart = pres.length > 0 ? ` · 발표: ${presList}` : "";
    return `• [${catLabel}${timePart}] ${shortTitle}${presPart}`;
  });
  if (events.length > 3) {
    lines.push(`외 ${events.length - 3}건 더 보기`);
  }
  // Keep UTF-8 JSON well below RFC 8291 single-record / Apple-FCM 4 KB limit
  const body = lines.join("\n").slice(0, 600);
  return {
    title,
    body,
    url: "https://dilab-pnu.github.io/#calendar",
    tag: `dilab-cal-${targetDateIso}-${slot}`
  };
}

export async function dispatchScheduledCalendarDigest(env, cronExpr) {
  if (!env.CALENDAR_DB || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_JWK) {
    return { skipped: true, reason: "missing_bindings" };
  }
  await ensurePushSchema(env.CALENDAR_DB);
  await ensureCoreTablesSchema(env.CALENDAR_DB);

  const nowMs = Date.now();
  const kstHour = new Date(nowMs + 9 * 60 * 60 * 1000).getUTCHours();
  const slot = cronExpr === "0 12 * * *" ? "eve" : cronExpr === "30 23 * * *" ? "morning" : kstHour >= 15 ? "eve" : "morning";
  const targetDateIso = slot === "eve" ? formatKstIsoDate(nowMs + 24 * 60 * 60 * 1000) : formatKstIsoDate(nowMs);
  const slotKey = `${targetDateIso}:${slot}`;

  const evRes = await env.CALENDAR_DB.prepare(
    `SELECT id, date, COALESCE(end_date, '') AS endDate, category, time, title, location, presenters
     FROM calendar_events
     WHERE date <= ? AND ((COALESCE(end_date, '') = '' AND date = ?) OR COALESCE(end_date, '') >= ?)
     ORDER BY time ASC, created_at ASC`
  )
    .bind(targetDateIso, targetDateIso, targetDateIso)
    .all();
  const events = Array.isArray(evRes && evRes.results) ? evRes.results : [];
  const payload = buildCalendarDigestPayload(events, targetDateIso, slot);
  if (!payload) {
    return { ok: true, slotKey, eventCount: 0, sent: 0 };
  }

  // Deduplicate cron firing for the same KST date + slot
  const lockRes = await env.CALENDAR_DB.prepare(
    "INSERT OR IGNORE INTO push_dispatch_log (slot_key, sent_count) VALUES (?, 0)"
  )
    .bind(slotKey)
    .run();
  if (lockRes && lockRes.meta && lockRes.meta.changes === 0) {
    return { ok: true, slotKey, duplicate: true, sent: 0 };
  }

  const col = slot === "eve" ? "notify_eve" : "notify_morning";
  const subRes = await env.CALENDAR_DB.prepare(
    `SELECT endpoint, p256dh, auth, user_login AS userLogin FROM push_subscriptions WHERE ${col} = 1`
  ).all();
  const subs = Array.isArray(subRes && subRes.results) ? subRes.results : [];

  let sent = 0;
  let pruned = 0;
  try {
    const results = await Promise.allSettled(subs.map((sub) => sendWebPushMessage(sub, payload, env)));
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      if (r.status === "fulfilled" && r.value.ok) {
        sent += 1;
      } else if (r.status === "fulfilled" && r.value.gone) {
        pruned += 1;
        try {
          await env.CALENDAR_DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?")
            .bind(subs[i].endpoint)
            .run();
        } catch (_) {}
      }
    }
    if (subs.length > 0 && sent === 0) {
      // Release lock so a transient full failure does not permanently suppress this slot
      await env.CALENDAR_DB.prepare("DELETE FROM push_dispatch_log WHERE slot_key = ?").bind(slotKey).run();
    } else {
      await env.CALENDAR_DB.prepare("UPDATE push_dispatch_log SET sent_count = ? WHERE slot_key = ?")
        .bind(sent, slotKey)
        .run();
    }
  } catch (err) {
    try {
      await env.CALENDAR_DB.prepare("DELETE FROM push_dispatch_log WHERE slot_key = ?").bind(slotKey).run();
    } catch (_) {}
    throw err;
  }
  return { ok: true, slotKey, eventCount: events.length, subscribers: subs.length, sent, pruned };
}
