// Your Home Is Here — Cloudflare Worker + Durable Object (WebSocket Hibernation + SQLite)
// Configured via workers/yhih-multiplayer/wrangler.toml

import { sanitizeWorldId } from "../../shared/world-layout.js";
import { ALLOWED_ORIGINS } from "./lib/constants.js";
import {
  buildCorsHeaders,
  jsonResponse,
  hashIpAddr,
  stripInternalHeaders,
  clearGhAuthCache
} from "./lib/auth.js";
import { WorldRoom } from "./world-room.js";

export { WorldRoom, clearGhAuthCache };

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
    }
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return jsonResponse(request, 200, { ok: true, service: "yhih-multiplayer" });
    }
    if (url.pathname === "/api/race-status" && request.method === "GET") {
      const roomRaw = String(url.searchParams.get("room") || "lab1").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "lab1";
      const stub = env.WORLD_ROOM.getByName(`race-${roomRaw}`);
      const fwdHeaders = stripInternalHeaders(request.headers);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (url.pathname === "/ws-race") {
      const reqOrigin = request.headers.get("Origin") || "";
      if (!reqOrigin || !ALLOWED_ORIGINS.includes(reqOrigin)) {
        return jsonResponse(request, 403, { error: "Origin not allowed" });
      }
      const roomRaw = String(url.searchParams.get("room") || "lobby").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "lobby";
      const stub = env.WORLD_ROOM.getByName(`race-${roomRaw}`);
      const fwdHeaders = stripInternalHeaders(request.headers);
      const ipHash = await hashIpAddr(request.headers.get("CF-Connecting-IP") || "");
      fwdHeaders.set("X-YHIH-IP-Hash", ipHash);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (
      url.pathname === "/api/auth-config" ||
      url.pathname === "/api/google-login" ||
      url.pathname === "/api/guest-session" ||
      url.pathname === "/api/ws-ticket" ||
      url.pathname === "/api/guest-logs" ||
      url.pathname === "/api/member-links" ||
      url.pathname === "/api/roster-refresh" ||
      url.pathname === "/api/worlds" ||
      url.pathname === "/api/econ" ||
      url.pathname === "/api/metalab-booths"
    ) {
      const stub = env.WORLD_ROOM.getByName("main-311");
      const fwdHeaders = stripInternalHeaders(request.headers);
      if (url.pathname === "/api/google-login") {
        const ipHash = await hashIpAddr(request.headers.get("CF-Connecting-IP") || "");
        fwdHeaders.set("X-YHIH-IP-Hash", ipHash);
      }
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (
      url.pathname === "/api/admin/freeze" ||
      url.pathname === "/api/admin/export" ||
      url.pathname === "/api/admin/import"
    ) {
      const rawWorld = String(url.searchParams.get("world") || "main").trim();
      const wid = sanitizeWorldId(rawWorld);
      if (rawWorld !== "main" && rawWorld !== "main-311" && wid !== rawWorld) {
        return jsonResponse(request, 400, { error: `Invalid target world parameter: ${rawWorld}` });
      }
      const stub = env.WORLD_ROOM.getByName(wid === "main" ? "main-311" : wid);
      const fwdHeaders = stripInternalHeaders(request.headers);
      fwdHeaders.set("X-YHIH-DO-World", wid);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (url.pathname === "/ws") {
      const wid = sanitizeWorldId(url.searchParams.get("world") || "main");
      const gt = String(url.searchParams.get("gt") || "").trim();
      if (!gt || !(gt.startsWith("gst_") || gt.startsWith("ghs_"))) {
        return jsonResponse(request, 401, {
          error: "GitHub 로그인 또는 Google 방문자 로그인 후 접속할 수 있습니다."
        });
      }
      const mainStub = env.WORLD_ROOM.getByName("main-311");
      const verifyRes = await mainStub.fetch(
        `https://internal/internal/verify-ws-token?gt=${encodeURIComponent(gt)}&world=${encodeURIComponent(wid)}`
      );
      if (!verifyRes.ok) {
        const errBody = await verifyRes.json().catch(() => ({ error: "세션이 만료되었습니다." }));
        return jsonResponse(request, verifyRes.status || 401, errBody);
      }
      const verified = await verifyRes.json();
      const ipHash = await hashIpAddr(request.headers.get("CF-Connecting-IP") || "");
      const fwdHeaders = stripInternalHeaders(request.headers);
      fwdHeaders.set("X-YHIH-DO-World", wid);
      fwdHeaders.set("X-YHIH-Auth-Kind", String(verified.kind || "guest"));
      fwdHeaders.set("X-YHIH-Auth-Token", gt);
      fwdHeaders.set("X-YHIH-Auth-Gh", String(verified.ghLogin || ""));
      fwdHeaders.set("X-YHIH-Auth-Name", encodeURIComponent(String(verified.name || "Guest")));
      fwdHeaders.set("X-YHIH-Auth-OwnerKey", String(verified.ownerKey || ""));
      fwdHeaders.set("X-YHIH-Auth-Admin", verified.isAdmin ? "1" : "0");
      fwdHeaders.set("X-YHIH-IP-Hash", ipHash);
      const doName = wid === "main" ? "main-311" : wid;
      const stub = env.WORLD_ROOM.getByName(doName);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (url.pathname === "/api/action") {
      const wid = sanitizeWorldId(url.searchParams.get("world") || "main");
      const gt = String(request.headers.get("X-YHIH-Ticket") || url.searchParams.get("gt") || "").trim();
      if (!gt || !(gt.startsWith("gst_") || gt.startsWith("ghs_"))) {
        return jsonResponse(request, 401, { error: "인증된 세션이 필요합니다." });
      }
      const mainStub = env.WORLD_ROOM.getByName("main-311");
      const verifyRes = await mainStub.fetch(
        `https://internal/internal/verify-ws-token?gt=${encodeURIComponent(gt)}&world=${encodeURIComponent(wid)}`
      );
      if (!verifyRes.ok) {
        const errBody = await verifyRes.json().catch(() => ({ error: "세션이 만료되었습니다." }));
        return jsonResponse(request, verifyRes.status || 401, errBody);
      }
      const verified = await verifyRes.json();
      const fwdHeaders = stripInternalHeaders(request.headers);
      fwdHeaders.set("X-YHIH-DO-World", wid);
      fwdHeaders.set("X-YHIH-Auth-Kind", String(verified.kind || "guest"));
      fwdHeaders.set("X-YHIH-Auth-Gh", String(verified.ghLogin || ""));
      fwdHeaders.set("X-YHIH-Auth-Name", encodeURIComponent(String(verified.name || "Guest")));
      fwdHeaders.set("X-YHIH-Auth-OwnerKey", String(verified.ownerKey || ""));
      fwdHeaders.set("X-YHIH-Auth-Admin", verified.isAdmin ? "1" : "0");
      const stub = env.WORLD_ROOM.getByName(wid === "main" ? "main-311" : wid);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    if (url.pathname === "/api/state" || url.pathname === "/api/prop-image") {
      const wid = sanitizeWorldId(url.searchParams.get("world") || "main");
      const stub = env.WORLD_ROOM.getByName(wid === "main" ? "main-311" : wid);
      const fwdHeaders = stripInternalHeaders(request.headers);
      fwdHeaders.set("X-YHIH-DO-World", wid);
      return stub.fetch(new Request(request, { headers: fwdHeaders }));
    }
    return jsonResponse(request, 404, { error: "Not found" });
  }
};
