// DI Lab @ PNU — Cloudflare Worker: GitHub OAuth Relay + Playground Likes + Shared D1 Calendar & Board
// Configured via workers/dilab-oauth/wrangler.toml
// Bindings required:
//   - Secret Text: GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_JWK
//   - KV Namespace: LIKES_KV
//   - D1 Database: CALENDAR_DB (dilab-calendar-db)

import { buildCorsHeaders } from "./lib/http.js";
import {
  isAllowedPushEndpoint,
  encryptWebPushPayload,
  buildCalendarDigestPayload,
  dispatchScheduledCalendarDigest
} from "./push/webpush.js";
import { handleSessionRoutes } from "./routes/session.js";
import { handlePushRoutes } from "./routes/push.js";
import { handleVisitsRoute } from "./routes/visits.js";
import { handleLikesRoute } from "./routes/likes.js";
import { handleCalendarRoute } from "./routes/calendar.js";
import { handleBoardRoute, sanitizeBoardBody } from "./routes/board.js";
import { handleRaceRoute } from "./routes/race.js";
import { handleAuthRoute, handleCallbackRoute } from "./routes/oauth.js";

export {
  isAllowedPushEndpoint,
  encryptWebPushPayload,
  buildCalendarDigestPayload,
  sanitizeBoardBody
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = buildCorsHeaders(request);

    if (url.pathname.startsWith("/session/")) {
      return handleSessionRoutes(request, env, url, corsHeaders);
    }
    if (url.pathname.startsWith("/push/")) {
      return handlePushRoutes(request, env, url, corsHeaders);
    }
    if (url.pathname === "/visits") {
      return handleVisitsRoute(request, env, url, corsHeaders);
    }
    if (url.pathname === "/likes") {
      return handleLikesRoute(request, env, url, corsHeaders);
    }
    if (url.pathname === "/calendar") {
      return handleCalendarRoute(request, env, url, corsHeaders);
    }
    if (url.pathname === "/board") {
      return handleBoardRoute(request, env, url, corsHeaders);
    }
    if (url.pathname === "/race") {
      return handleRaceRoute(request, env, url, corsHeaders);
    }
    if (url.pathname === "/auth") {
      return handleAuthRoute(request, env, url);
    }
    if (url.pathname === "/callback") {
      return handleCallbackRoute(request, env, url);
    }

    return new Response("DI Lab OAuth, Calendar & Board Worker OK");
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(dispatchScheduledCalendarDigest(env, event && event.cron));
  }
};
