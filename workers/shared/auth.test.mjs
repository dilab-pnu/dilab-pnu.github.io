import test from "node:test";
import assert from "node:assert/strict";
import { resolveRole, parseAdminLogins, isTransientGitHubRes, constantTimeEqual } from "./auth.js";

function makeFakeFetch(handlers) {
  return async (url) => {
    const u = new URL(url);
    const hit = handlers[u.pathname];
    if (typeof hit === "function") return hit(u);
    if (!hit) {
      return { ok: false, status: 404, headers: new Headers(), json: async () => ({ message: "Not Found" }) };
    }
    if (hit.throw) throw new Error(hit.throw);
    return {
      ok: hit.status >= 200 && hit.status < 300,
      status: hit.status,
      headers: new Headers(hit.headers || {}),
      json: async () => hit.body
    };
  };
}

test("parseAdminLogins uses exact lowercase tokens without stripping hyphens or underscores", () => {
  const s = parseAdminLogins("Polar2251, calmbird; gaheunn");
  assert.equal(s.has("polar2251"), true);
  assert.equal(s.has("calmbird"), true);
  assert.equal(s.has("gaheunn"), true);
  assert.equal(s.has("polar-2251"), false);
  assert.equal(s.has("polar_2251"), false);
});

test("resolveRole rejects hyphenated lookalike login (polar-2251) from owner escalation", async () => {
  const fetchImpl = makeFakeFetch({
    "/user": { status: 200, body: { login: "polar-2251", name: "Lookalike", avatar_url: "" } },
    "/user/memberships/orgs/dilab-pnu": { status: 200, body: { state: "active", role: "member" } },
    "/repos/dilab-pnu/dilab-pnu.github.io": { status: 200, body: { permissions: { push: true, maintain: false, admin: false } } },
    "/orgs/dilab-pnu/teams/website-editors/memberships/polar-2251": { status: 200, body: { state: "active", role: "member" } }
  });
  const role = await resolveRole("gho_fake", { fetchImpl, adminLogins: "polar2251" });
  assert.equal(role.ok, true);
  assert.equal(role.isMember, true);
  assert.equal(role.isMaintainer, false);
  assert.equal(role.isOwner, false);
});

test("resolveRole strictly separates website-editors maintainer from Org Owner (isOwner)", async () => {
  const fetchImpl = makeFakeFetch({
    "/user": { status: 200, body: { login: "editor_lead", name: "Editor Lead", avatar_url: "https://a" } },
    "/user/memberships/orgs/dilab-pnu": { status: 200, body: { state: "active", role: "member" } },
    "/repos/dilab-pnu/dilab-pnu.github.io": { status: 200, body: { permissions: { push: true, maintain: false, admin: false } } },
    "/orgs/dilab-pnu/teams/website-editors/memberships/editor_lead": { status: 200, body: { state: "active", role: "maintainer" } }
  });
  const role = await resolveRole("gho_fake", { fetchImpl });
  assert.equal(role.ok, true);
  assert.equal(role.isMember, true);
  assert.equal(role.isMaintainer, true);
  assert.equal(role.isOwner, false, "Team maintainer must NOT gain YHIH Owner privileges");
});

test("resolveRole grants isOwner + isMaintainer to any GitHub Org Admin without hardcoded login", async () => {
  const fetchImpl = makeFakeFetch({
    "/user": { status: 200, body: { login: "calmbird", name: "Prof. Kang", avatar_url: "" } },
    "/user/memberships/orgs/dilab-pnu": { status: 200, body: { state: "active", role: "admin" } }
  });
  const role = await resolveRole("gho_fake", { fetchImpl, adminLogins: "" });
  assert.equal(role.ok, true);
  assert.equal(role.isMember, true);
  assert.equal(role.isMaintainer, true);
  assert.equal(role.isOwner, true);
});

test("resolveRole returns 503 on transient GitHub 5xx/429/rate-limit instead of 401/403", async () => {
  const fetch500 = makeFakeFetch({
    "/user": { status: 502, body: { message: "Bad Gateway" } }
  });
  const r1 = await resolveRole("gho_fake", { fetchImpl: fetch500 });
  assert.equal(r1.ok, false);
  assert.equal(r1.status, 503);
  assert.equal(r1.transient, true);

  const fetchRateLimit = makeFakeFetch({
    "/user": { status: 200, body: { login: "alice", name: "Alice" } },
    "/user/memberships/orgs/dilab-pnu": { status: 403, headers: { "x-ratelimit-remaining": "0" }, body: { message: "API rate limit exceeded" } },
    "/orgs/dilab-pnu/members/alice": { status: 404, body: {} },
    "/repos/dilab-pnu/dilab-pnu.github.io": { status: 404, body: {} }
  });
  const r2 = await resolveRole("gho_fake", { fetchImpl: fetchRateLimit });
  assert.equal(r2.ok, false);
  assert.equal(r2.status, 503);
  assert.equal(r2.transient, true);
});

test("constantTimeEqual and isTransientGitHubRes behave deterministically", () => {
  assert.equal(constantTimeEqual("secret-token-123", "secret-token-123"), true);
  assert.equal(constantTimeEqual("secret-token-123", "secret-token-124"), false);
  assert.equal(constantTimeEqual("", ""), false);
  assert.equal(isTransientGitHubRes({ status: 429 }), true);
  assert.equal(isTransientGitHubRes({ status: 401 }), false);
});

test("resolveRole returns 503 on partial transient role-probe failures instead of silent privilege downgrade", async () => {
  // 1. /user/memberships 502 + public membership 204 must NOT silently downgrade an Org Owner to plain member
  const memBlip = makeFakeFetch({
    "/user": { status: 200, body: { login: "calmbird", name: "Prof. Kang" } },
    "/user/memberships/orgs/dilab-pnu": { status: 502, body: { message: "Bad Gateway" } },
    "/orgs/dilab-pnu/members/calmbird": { status: 204, body: null },
    "/repos/dilab-pnu/dilab-pnu.github.io": { status: 200, body: { permissions: { push: true, maintain: false, admin: false } } },
    "/orgs/dilab-pnu/teams/website-editors/memberships/calmbird": { status: 404, body: {} }
  });
  const rMem = await resolveRole("gho_fake", { fetchImpl: memBlip });
  assert.equal(rMem.ok, false);
  assert.equal(rMem.status, 503);
  assert.equal(rMem.transient, true);

  // 2. Active member + /repos 502 must NOT downgrade repo admin/maintain
  const repoBlip = makeFakeFetch({
    "/user": { status: 200, body: { login: "lead", name: "Lead" } },
    "/user/memberships/orgs/dilab-pnu": { status: 200, body: { state: "active", role: "member" } },
    "/repos/dilab-pnu/dilab-pnu.github.io": { status: 502, body: { message: "Bad Gateway" } },
    "/orgs/dilab-pnu/teams/website-editors/memberships/lead": { status: 404, body: {} }
  });
  const rRepo = await resolveRole("gho_fake", { fetchImpl: repoBlip });
  assert.equal(rRepo.ok, false);
  assert.equal(rRepo.status, 503);

  // 3. Active member + team membership 502 must NOT downgrade website-editors maintainer
  const teamBlip = makeFakeFetch({
    "/user": { status: 200, body: { login: "editor", name: "Editor" } },
    "/user/memberships/orgs/dilab-pnu": { status: 200, body: { state: "active", role: "member" } },
    "/repos/dilab-pnu/dilab-pnu.github.io": { status: 200, body: { permissions: { push: true, maintain: false, admin: false } } },
    "/orgs/dilab-pnu/teams/website-editors/memberships/editor": { status: 503, body: { message: "Unavailable" } }
  });
  const rTeam = await resolveRole("gho_fake", { fetchImpl: teamBlip });
  assert.equal(rTeam.ok, false);
  assert.equal(rTeam.status, 503);

  // 4. Network exception thrown by fetchImpl maps to 503
  const netThrow = makeFakeFetch({
    "/user": { throw: "ECONNRESET" }
  });
  const rNet = await resolveRole("gho_fake", { fetchImpl: netThrow });
  assert.equal(rNet.ok, false);
  assert.equal(rNet.status, 503);
  assert.equal(rNet.transient, true);

  // 5. Dropped/truncated 200 JSON body on /repos must fail closed with 503 (never silent downgrade)
  const droppedBody = makeFakeFetch({
    "/user": { status: 200, body: { login: "lead", name: "Lead" } },
    "/user/memberships/orgs/dilab-pnu": { status: 200, body: { state: "active", role: "member" } },
    "/repos/dilab-pnu/dilab-pnu.github.io": async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => { throw new Error("Unexpected end of JSON input"); }
    }),
    "/orgs/dilab-pnu/teams/website-editors/memberships/lead": { status: 404, body: {} }
  });
  const rDropped = await resolveRole("gho_fake", { fetchImpl: droppedBody });
  assert.equal(rDropped.ok, false);
  assert.equal(rDropped.status, 503);
  assert.equal(rDropped.transient, true);
});

test("resolveRole handles repo admin vs maintain, 401 invalid token, and 403 non-member", async () => {
  const repoAdminRes = await resolveRole("gho_fake", {
    fetchImpl: makeFakeFetch({
      "/user": { status: 200, body: { login: "repo_adm", name: "Admin" } },
      "/user/memberships/orgs/dilab-pnu": { status: 200, body: { state: "active", role: "member" } },
      "/repos/dilab-pnu/dilab-pnu.github.io": { status: 200, body: { permissions: { push: true, maintain: true, admin: true } } }
    })
  });
  assert.equal(repoAdminRes.ok, true);
  assert.equal(repoAdminRes.isOwner, true);
  assert.equal(repoAdminRes.isMaintainer, true);

  const repoMaintainRes = await resolveRole("gho_fake", {
    fetchImpl: makeFakeFetch({
      "/user": { status: 200, body: { login: "repo_mnt", name: "Maintainer" } },
      "/user/memberships/orgs/dilab-pnu": { status: 200, body: { state: "active", role: "member" } },
      "/repos/dilab-pnu/dilab-pnu.github.io": { status: 200, body: { permissions: { push: true, maintain: true, admin: false } } }
    })
  });
  assert.equal(repoMaintainRes.ok, true);
  assert.equal(repoMaintainRes.isOwner, false);
  assert.equal(repoMaintainRes.isMaintainer, true);

  const unauthRes = await resolveRole("gho_bad", {
    fetchImpl: makeFakeFetch({ "/user": { status: 401, body: { message: "Bad credentials" } } })
  });
  assert.equal(unauthRes.ok, false);
  assert.equal(unauthRes.status, 401);

  const outsiderRes = await resolveRole("gho_out", {
    fetchImpl: makeFakeFetch({
      "/user": { status: 200, body: { login: "outsider", name: "Outsider" } }
    })
  });
  assert.equal(outsiderRes.ok, false);
  assert.equal(outsiderRes.status, 403);
});
