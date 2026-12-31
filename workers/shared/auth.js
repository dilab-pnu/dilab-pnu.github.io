// Shared GitHub Organization role resolution & security helpers for DI Lab Cloudflare Workers.
// Pure ES module (zero cloudflare:* imports) so both Wrangler bundles and Node unit tests import it directly.

export function parseAdminLogins(raw) {
  const out = new Set();
  const s = String(raw || "").trim();
  if (!s) return out;
  for (const part of s.split(/[\s,;]+/)) {
    const clean = part.trim().toLowerCase();
    if (clean) out.add(clean);
  }
  return out;
}

export function isTransientGitHubRes(res) {
  if (!res) return true;
  if (res.networkError || res.status === 0) return true;
  if (res.status >= 500 || res.status === 429) return true;
  if (res.status === 403) {
    const rem = res.headers && typeof res.headers.get === "function" ? res.headers.get("x-ratelimit-remaining") : null;
    const retryAfter = res.headers && typeof res.headers.get === "function" ? res.headers.get("retry-after") : null;
    if (rem === "0" || retryAfter) return true;
    const msg = res.data && typeof res.data.message === "string" ? res.data.message : "";
    if (/rate limit/i.test(msg)) return true;
  }
  return false;
}

export function constantTimeEqual(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  const enc = new TextEncoder();
  const ba = enc.encode(sa);
  const bb = enc.encode(sb);
  const len = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ba[i] || 0) ^ (bb[i] || 0);
  }
  return diff === 0 && ba.length > 0;
}

async function ghGetJson(fetchImpl, path, token, userAgent) {
  let res;
  try {
    res = await fetchImpl(`https://api.github.com${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": userAgent
      }
    });
  } catch (_) {
    return { ok: false, status: 0, data: null, headers: null, networkError: true };
  }
  let data = null;
  if (res.status !== 204 && typeof res.json === "function") {
    try {
      data = await res.json();
    } catch (_) {
      if (res.ok) {
        return { ok: false, status: 0, data: null, headers: null, networkError: true };
      }
    }
  }
  return {
    ok: Boolean(res.ok),
    status: Number(res.status || 0),
    data,
    headers: res.headers || null,
    networkError: false
  };
}

/**
 * Resolves a GitHub OAuth / PAT token against the lab organization, repository, and editors team.
 *
 * Role hierarchy (strictly separated):
 *   - isOwner:      GitHub Org admin (Owner) OR repo admin permission OR exact lowercase match in adminLogins.
 *                   Required for destructive/PII endpoints (YHIH admin, visitor emails, world reset, undo).
 *   - isMaintainer: isOwner OR editorsTeam maintainer OR repo maintain permission.
 *                   Required for #admin editor approval, calendar/board moderation, site visits.
 *   - isMember:     Active org member OR isMaintainer OR editorsTeam member OR repo push permission.
 */
export async function resolveRole(ghToken, opts = {}) {
  const token = String(ghToken || "").trim();
  if (!token) {
    return { ok: false, status: 401, error: "Missing Authorization token", transient: false };
  }

  const fetchImpl = typeof opts.fetchImpl === "function" ? opts.fetchImpl : fetch;
  const org = String(opts.org || "dilab-pnu").trim() || "dilab-pnu";
  const repo = String(opts.repo || "dilab-pnu/dilab-pnu.github.io").trim() || "dilab-pnu/dilab-pnu.github.io";
  const editorsTeam = String(opts.editorsTeam || "website-editors").trim() || "website-editors";
  const userAgent = String(opts.userAgent || "dilab-worker").trim() || "dilab-worker";
  const adminSet = parseAdminLogins(opts.adminLogins);

  const userRes = await ghGetJson(fetchImpl, "/user", token, userAgent);
  if (isTransientGitHubRes(userRes)) {
    return { ok: false, status: 503, error: "GitHub API temporarily unavailable", transient: true };
  }
  if (userRes.status === 401) {
    return { ok: false, status: 401, error: "Invalid GitHub session token", transient: false };
  }
  if (!userRes.ok || !userRes.data || !userRes.data.login) {
    return { ok: false, status: 503, error: "GitHub API unexpected response", transient: true };
  }

  const login = String(userRes.data.login).trim();
  const loginLower = login.toLowerCase();
  const name = String(userRes.data.name || login).trim() || login;
  const avatarUrl = String(userRes.data.avatar_url || "").trim();

  let inOrg = false;
  let isOrgAdmin = false;
  let memErr = false;
  let pubErr = false;
  let repoErr = false;
  let teamErr = false;

  const memRes = await ghGetJson(fetchImpl, `/user/memberships/orgs/${encodeURIComponent(org)}`, token, userAgent);
  if (memRes.ok && memRes.data && memRes.data.state === "active") {
    inOrg = true;
    if (memRes.data.role === "admin") isOrgAdmin = true;
  } else if (isTransientGitHubRes(memRes)) {
    memErr = true;
  }

  if (!inOrg) {
    const pubMem = await ghGetJson(
      fetchImpl,
      `/orgs/${encodeURIComponent(org)}/members/${encodeURIComponent(login)}`,
      token,
      userAgent
    );
    if (pubMem.status === 204) {
      inOrg = true;
    } else if (isTransientGitHubRes(pubMem)) {
      pubErr = true;
    }
  }

  let repoAdmin = false;
  let repoMaintain = false;
  let repoPush = false;
  if (!inOrg || !isOrgAdmin) {
    const repoRes = await ghGetJson(fetchImpl, `/repos/${repo}`, token, userAgent);
    if (repoRes.ok && repoRes.data && repoRes.data.permissions) {
      const perms = repoRes.data.permissions;
      repoAdmin = Boolean(perms.admin);
      repoMaintain = Boolean(perms.maintain);
      repoPush = Boolean(perms.push);
    } else if (isTransientGitHubRes(repoRes)) {
      repoErr = true;
    }
  }

  let teamRole = "";
  const isOwner = Boolean(isOrgAdmin || repoAdmin || adminSet.has(loginLower));
  if ((inOrg || repoPush) && !isOwner && !repoMaintain) {
    const teamRes = await ghGetJson(
      fetchImpl,
      `/orgs/${encodeURIComponent(org)}/teams/${encodeURIComponent(editorsTeam)}/memberships/${encodeURIComponent(login)}`,
      token,
      userAgent
    );
    if (teamRes.ok && teamRes.data && teamRes.data.state === "active") {
      teamRole = String(teamRes.data.role || "").toLowerCase();
    } else if (isTransientGitHubRes(teamRes)) {
      teamErr = true;
    }
  }

  const isMaintainer = Boolean(isOwner || repoMaintain || teamRole === "maintainer");
  const isMember = Boolean(inOrg || isMaintainer || repoPush || teamRole === "member");

  if (((memErr || repoErr) && !isOwner) || (teamErr && !isMaintainer)) {
    return {
      ok: false,
      status: 503,
      error: "GitHub role verification temporarily unavailable",
      transient: true
    };
  }

  if (!isMember) {
    if (pubErr) {
      return {
        ok: false,
        status: 503,
        error: "GitHub membership verification temporarily unavailable",
        transient: true
      };
    }
    return {
      ok: false,
      status: 403,
      error: `User @${login} is not an active ${org} member`,
      transient: false
    };
  }

  return {
    ok: true,
    status: 200,
    login,
    name,
    avatarUrl,
    isMember: true,
    isMaintainer,
    isOwner
  };
}
