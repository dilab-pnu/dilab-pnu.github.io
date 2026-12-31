// GitHub OAuth authorize (/auth) and CSRF-verified callback (/callback) routes.

import { constantTimeEqual } from "../../../shared/auth.js";
import {
  ALLOWED_ORIGINS,
  generateHexNonce,
  parseCookieValue,
  serializeForInlineScript
} from "../lib/http.js";
import { issueLabSession, verifyGitHubToken } from "../lib/auth.js";

export const ALLOWED_NEXT = new Set(["admin", "calendar", "board"]);

export function handleAuthRoute(request, env, url) {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return new Response("OAuth secrets not configured yet.", { status: 503 });
  }
  const origin = url.searchParams.get("origin") || "https://dilab-pnu.github.io";
  const safeOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : "https://dilab-pnu.github.io";
  const rawNext = url.searchParams.get("next") || "calendar";
  const nextRoute = ALLOWED_NEXT.has(rawNext) ? rawNext : "calendar";
  const isPopup = url.searchParams.get("popup") === "1" ? "1" : "0";
  const nonce = generateHexNonce(16);
  const oauthScope = nextRoute === "admin" ? "repo admin:org" : "read:org";
  const ghUrl = new URL("https://github.com/login/oauth/authorize");
  ghUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  ghUrl.searchParams.set("scope", oauthScope);
  ghUrl.searchParams.set("redirect_uri", url.origin + "/callback");
  ghUrl.searchParams.set("state", `${safeOrigin}|${nextRoute}|${isPopup}|${nonce}`);
  const headers = new Headers({
    Location: ghUrl.toString(),
    "Cache-Control": "no-store",
    "Set-Cookie": `dilab_oauth_nonce=${nonce}; HttpOnly; Secure; SameSite=Lax; Path=/callback; Max-Age=600`
  });
  return new Response(null, { status: 302, headers });
}

export async function handleCallbackRoute(request, env, url) {
  const code = url.searchParams.get("code");
  const rawState = url.searchParams.get("state") || "";
  const [rawOrigin, rawNext, rawPopup, stateNonce] = rawState.split("|");
  const safeOrigin = ALLOWED_ORIGINS.includes(rawOrigin) ? rawOrigin : "https://dilab-pnu.github.io";
  const nextRoute = ALLOWED_NEXT.has(rawNext) ? rawNext : "calendar";
  const isPopup = rawPopup === "1";
  const cookieNonce = parseCookieValue(request.headers.get("Cookie"), "dilab_oauth_nonce");
  const clearNonceCookie = "dilab_oauth_nonce=; HttpOnly; Secure; SameSite=Lax; Path=/callback; Max-Age=0";
  if (!code) {
    return new Response("Missing OAuth code", {
      status: 400,
      headers: { "Set-Cookie": clearNonceCookie, "Cache-Control": "no-store" }
    });
  }
  if (!stateNonce || !cookieNonce || !constantTimeEqual(stateNonce, cookieNonce)) {
    return new Response("Invalid OAuth state (please retry login).", {
      status: 403,
      headers: { "Set-Cookie": clearNonceCookie, "Cache-Control": "no-store" }
    });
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
  let data = {};
  if (tokenRes.ok) {
    try {
      data = (await tokenRes.json()) || {};
    } catch (_) {
      data = { error: "GitHub OAuth token exchange returned invalid JSON" };
    }
  } else {
    data = { error: `GitHub OAuth token exchange failed (${tokenRes.status})` };
  }
  let hubSession = "";
  if (data.access_token && env.CALENDAR_DB && safeOrigin.startsWith("https://")) {
    try {
      const authCheck = await verifyGitHubToken(data.access_token, env, { bypassCache: true });
      if (authCheck.ok && authCheck.member) {
        hubSession = await issueLabSession(env.CALENDAR_DB, authCheck.member);
      }
    } catch (_) {}
  }
  const payloadJson = serializeForInlineScript({
    type: "dilab_github_oauth",
    token: data.access_token || "",
    hubSession,
    error: data.error_description || data.error || ""
  });

  const redirectUrl =
    `${safeOrigin}/#oauth_token=` +
    encodeURIComponent(data.access_token || "") +
    (hubSession ? `&oauth_session=${encodeURIComponent(hubSession)}` : "") +
    `&oauth_next=${encodeURIComponent(nextRoute)}` +
    (isPopup ? "&oauth_popup=1" : "");

  const html = `<!doctype html><meta charset="utf-8"><title>DI Lab Auth</title><body><script>
    const p = ${payloadJson};
    if (window.opener) {
      try { window.opener.postMessage(p, ${serializeForInlineScript(safeOrigin)}); } catch (_) {}
      window.close();
    }
    if (p.token) {
      location.replace(${serializeForInlineScript(redirectUrl)});
    } else {
      document.body.textContent = "Login error: " + (p.error || "unknown");
    }
  </script></body>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": clearNonceCookie
    }
  });
}
