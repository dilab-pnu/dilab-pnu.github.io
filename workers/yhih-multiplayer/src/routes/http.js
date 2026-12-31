// HTTP & WebSocket upgrade route handlers executed inside WorldRoom Durable Object.

import { METALAB_BOOTH_ID_SET, deriveBoothOwnersByBooth } from "../../../shared/roster.js";
import { sanitizeWorldId } from "../../../shared/world-layout.js";
import {
  ALLOWED_ORIGINS,
  MAX_CONCURRENT_PLAYERS,
  GUEST_SESSION_TTL_MS,
  GH_TICKET_TTL_MS,
  MAX_WS_PER_TOKEN,
  MAX_WS_PER_IP,
  PLAYER_COLORS
} from "../lib/constants.js";
import {
  buildCorsHeaders,
  jsonResponse,
  getGoogleClientId,
  hashIpAddr,
  hashGuestOwnerKey,
  generateSessionToken,
  isValidEmail,
  maskEmail,
  detectDeviceLabel,
  sanitizeVisitorText,
  verifyGithubBearer,
  canEditBooth,
  normKey,
  isSameVerifiedIdentity,
  isAdminIdentity,
  hashColorIndex,
  normalizeVisitorAccess
} from "../lib/auth.js";

export async function handleWorldRoomHttp(request, url) {
  // Trust only the internal header stamped by default.fetch on world-scoped routes.
  const doWorldHeader = request.headers.get("X-YHIH-DO-World");
  if (doWorldHeader === "main") {
    const curMeta = this.getWorldMeta();
    if (curMeta.worldId !== "main") {
      this.setWorldMeta("main", "", "", true, "all");
    }
  } else if (doWorldHeader) {
    const reqWorldId = sanitizeWorldId(doWorldHeader);
    if (reqWorldId !== "main") {
      const curMeta = this.getWorldMeta();
      if (curMeta.worldId !== reqWorldId) {
        const defOwner = reqWorldId.replace(/^home-/, "");
        this.setWorldMeta(reqWorldId, curMeta.ownerKey || defOwner, curMeta.ownerName || defOwner);
      }
    }
  }
  if (url.pathname === "/api/admin/freeze" && request.method === "POST") {
    const auth = this.checkMigrationToken(request);
    if (!auth.ok) return jsonResponse(request, auth.status, { error: auth.error });
    let data = {};
    try { data = await request.json(); } catch (_) {
      return jsonResponse(request, 400, { error: "Invalid JSON" });
    }
    if (!data || typeof data.readOnly !== "boolean") {
      return jsonResponse(request, 400, { error: "readOnly must be a boolean" });
    }
    const readOnly = data.readOnly;
    this.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('read_only', ?)", readOnly ? "1" : "0");
    return jsonResponse(request, 200, { ok: true, worldId: this.getWorldMeta().worldId, readOnly });
  }

  if (url.pathname === "/api/admin/export" && request.method === "GET") {
    const auth = this.checkMigrationToken(request);
    if (!auth.ok) return jsonResponse(request, auth.status, { error: auth.error });
    const includeVisitorLogs = url.searchParams.get("includeVisitorLogs") === "1";
    const body = this.exportWorldNdjson(includeVisitorLogs);
    return new Response(body, {
      status: 200,
      headers: {
        ...buildCorsHeaders(request),
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  }

  if (url.pathname === "/api/admin/import" && request.method === "POST") {
    const auth = this.checkMigrationToken(request);
    if (!auth.ok) return jsonResponse(request, auth.status, { error: auth.error });
    const rawWorld = url.searchParams.get("world");
    if (rawWorld !== null) {
      const trimmed = String(rawWorld).trim();
      const sanitized = sanitizeWorldId(trimmed);
      if (trimmed && trimmed !== "main" && trimmed !== "main-311" && sanitized !== trimmed) {
        return jsonResponse(request, 400, { error: `Invalid target world parameter: ${trimmed}` });
      }
    }
    const replace = url.searchParams.get("replace") !== "0";
    const text = await request.text();
    const targetWorldId = this.getWorldMeta().worldId || "main";
    const res = this.importWorldNdjson(text, replace, targetWorldId);
    if (!res.ok) return jsonResponse(request, res.status, { error: res.error });
    await this.scheduleNextGuestAlarm();
    return jsonResponse(request, 200, { ok: true, worldId: this.getWorldMeta().worldId, counts: res.counts });
  }

  if (url.pathname === "/api/auth-config" && request.method === "GET") {
    return jsonResponse(request, 200, {
      ok: true,
      googleClientId: getGoogleClientId(this.env)
    });
  }

  if (url.pathname === "/api/google-login" && request.method === "POST") {
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }
    const ipHash = request.headers.get("X-YHIH-IP-Hash") || (await hashIpAddr(request.headers.get("CF-Connecting-IP") || ""));
    if (!this.checkRateLimit(`ip:${ipHash}`, "google_login", 30, 600000)) {
      return jsonResponse(request, 429, { error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." });
    }
    const googleClientId = getGoogleClientId(this.env);
    if (!googleClientId) {
      return jsonResponse(request, 503, { error: "Google 로그인이 아직 설정되지 않았습니다." });
    }
    let data = null;
    try {
      data = await request.json();
    } catch (_) {
      return jsonResponse(request, 400, { error: "Invalid JSON" });
    }
    const credential = String((data && data.credential) || "").trim();
    if (!credential || credential.length < 40) {
      return jsonResponse(request, 400, { error: "유효한 Google 인증 토큰이 없습니다." });
    }

    let gInfo = null;
    try {
      const gRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
      if (!gRes.ok) {
        return jsonResponse(request, 401, { error: "Google 인증 검증에 실패했습니다. 다시 시도해 주세요." });
      }
      gInfo = await gRes.json();
    } catch (_) {
      return jsonResponse(request, 502, { error: "Google 인증 서버 연결 실패" });
    }

    const aud = String((gInfo && gInfo.aud) || "").trim();
    const email = String((gInfo && gInfo.email) || "").trim().toLowerCase();
    const emailVerified = gInfo && (gInfo.email_verified === true || gInfo.email_verified === "true");
    const expMs = Number((gInfo && gInfo.exp) || 0) * 1000;
    if (aud !== googleClientId) {
      return jsonResponse(request, 401, { error: "잘못된 Google 클라이언트 토큰입니다." });
    }
    if (!emailVerified || !isValidEmail(email)) {
      return jsonResponse(request, 401, { error: "이메일 인증이 완료된 Google 계정만 입장할 수 있습니다." });
    }
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      return jsonResponse(request, 401, { error: "Google 인증 토큰이 만료되었습니다. 다시 로그인해 주세요." });
    }

    const fallbackName = email.split("@")[0] || "Visitor";
    const name = sanitizeVisitorText((gInfo && gInfo.name) || fallbackName, 24) || fallbackName.slice(0, 24);
    const affiliation = sanitizeVisitorText((gInfo && gInfo.hd) || "", 40);
    const picture = sanitizeVisitorText((gInfo && gInfo.picture) || "", 300);
    const nowMs = Date.now();
    const expiresAt = nowMs + GUEST_SESSION_TTL_MS;
    const device = detectDeviceLabel(request.headers.get("User-Agent") || "");
    const token = generateSessionToken("gst_");
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }

    this.sql.exec("DELETE FROM guest_sessions WHERE expires_at < ?", nowMs - 86400000);
    this.sql.exec(
      "INSERT INTO guest_sessions (token, name, email, affiliation, ip_hash, device, created_at, expires_at, revoked) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)",
      token,
      name,
      email,
      affiliation,
      ipHash,
      device,
      nowMs,
      expiresAt
    );
    const existingLog = this.sql.exec("SELECT id, visit_count FROM visitor_logs WHERE email = ?", email).toArray()[0];
    if (existingLog) {
      this.sql.exec(
        "UPDATE visitor_logs SET name = ?, affiliation = ?, ip_hash = ?, device = ?, last_seen_at = ?, visit_count = ? WHERE id = ?",
        name,
        affiliation,
        ipHash,
        device,
        nowMs,
        (existingLog.visit_count || 1) + 1,
        existingLog.id
      );
    } else {
      this.sql.exec(
        "INSERT INTO visitor_logs (email, name, affiliation, ip_hash, device, world_id, first_seen_at, last_seen_at, visit_count) VALUES (?, ?, ?, ?, ?, 'main', ?, ?, 1)",
        email,
        name,
        affiliation,
        ipHash,
        device,
        nowMs,
        nowMs
      );
    }
    const displayName = name.slice(0, 24);
    const guestOwnerKey = await hashGuestOwnerKey(email);
    return jsonResponse(request, 200, {
      ok: true,
      token,
      guest: {
        name,
        affiliation,
        displayName,
        emailMasked: maskEmail(email),
        ownerKey: guestOwnerKey,
        picture,
        expiresAt
      }
    });
  }

  if (url.pathname === "/api/guest-session" && request.method === "GET") {
    const auth = request.headers.get("Authorization") || "";
    const m = auth.match(/^Bearer\s+(.+)$/i);
    const token = (m && m[1] ? m[1].trim() : String(url.searchParams.get("token") || "").trim());
    if (!token || !token.startsWith("gst_")) {
      return jsonResponse(request, 401, { ok: false, error: "방문자 임시 세션이 없습니다." });
    }
    const row = this.sql
      .exec("SELECT token, name, email, affiliation, expires_at, revoked FROM guest_sessions WHERE token = ?", token)
      .toArray()[0];
    const nowMs = Date.now();
    if (!row || row.revoked || row.expires_at <= nowMs) {
      return jsonResponse(request, 401, { ok: false, error: "방문자 임시 세션이 만료되었습니다. 다시 입력해 주세요." });
    }
    const displayName = row.affiliation ? `${row.name} (${row.affiliation})` : row.name;
    const guestOwnerKey = await hashGuestOwnerKey(row.email);
    return jsonResponse(request, 200, {
      ok: true,
      guest: {
        name: row.name,
        affiliation: row.affiliation || "",
        displayName: displayName.slice(0, 24),
        emailMasked: maskEmail(row.email),
        ownerKey: guestOwnerKey,
        expiresAt: row.expires_at
      }
    });
  }

  if (url.pathname === "/api/ws-ticket" && request.method === "POST") {
    const ghUser = await verifyGithubBearer(request, this.env);
    if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
    const nowMs = Date.now();
    const expiresAt = nowMs + GH_TICKET_TTL_MS;
    const ticket = generateSessionToken("ghs_");
    this.sql.exec("DELETE FROM gh_ws_tickets WHERE expires_at < ?", nowMs);
    this.sql.exec(
      "INSERT INTO gh_ws_tickets (token, gh_login, gh_name, is_admin, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
      ticket,
      ghUser.login,
      ghUser.name || ghUser.login,
      ghUser.isAdmin ? 1 : 0,
      nowMs,
      expiresAt
    );
    return jsonResponse(request, 200, {
      ok: true,
      ticket,
      ghLogin: ghUser.login,
      isAdmin: Boolean(ghUser.isAdmin),
      isHuiyeol: Boolean(ghUser.isAdmin),
      expiresAt
    });
  }

  if (url.pathname === "/internal/verify-ws-token" && request.method === "GET") {
    const token = String(url.searchParams.get("gt") || "").trim();
    const wid = sanitizeWorldId(url.searchParams.get("world") || "main");
    const nowMs = Date.now();
    if (wid !== "main" && this.isWorldReadOnly()) {
      const reg = this.sql.exec("SELECT 1 FROM personal_worlds WHERE world_id = ?", wid).toArray()[0];
      if (!reg) {
        return jsonResponse(request, 503, { ok: false, error: "월드 이관 작업 중 새 개인 월드를 생성할 수 없습니다." });
      }
    }
    if (token.startsWith("gst_")) {
      const row = this.sql
        .exec("SELECT name, email, affiliation, expires_at, revoked FROM guest_sessions WHERE token = ?", token)
        .toArray()[0];
      if (!row || row.revoked || row.expires_at <= nowMs) {
        return jsonResponse(request, 401, { ok: false, error: "방문자 임시 세션이 만료되었거나 차단되었습니다." });
      }
      if (!this.isWorldReadOnly()) {
        this.sql.exec(
          "UPDATE visitor_logs SET last_seen_at = ?, world_id = ? WHERE email = ?",
          nowMs,
          wid,
          row.email
        );
      }
      const displayName = row.affiliation ? `${row.name} (${row.affiliation})` : row.name;
      const guestOwnerKey = await hashGuestOwnerKey(row.email);
      return jsonResponse(request, 200, {
        ok: true,
        kind: "guest",
        name: displayName.slice(0, 24),
        ghLogin: "",
        ownerKey: guestOwnerKey,
        isAdmin: false
      });
    }
    if (token.startsWith("ghs_")) {
      const row = this.sql
        .exec("SELECT gh_login, gh_name, is_admin, expires_at FROM gh_ws_tickets WHERE token = ?", token)
        .toArray()[0];
      if (!row || row.expires_at <= nowMs) {
        return jsonResponse(request, 401, { ok: false, error: "GitHub 접속 티켓이 만료되었습니다. 새로고침해 주세요." });
      }
      return jsonResponse(request, 200, {
        ok: true,
        kind: "github",
        name: row.gh_name || row.gh_login,
        ghLogin: row.gh_login,
        ownerKey: normKey(row.gh_login),
        isAdmin: Boolean(row.is_admin)
      });
    }
    return jsonResponse(request, 401, { ok: false, error: "GitHub 로그인 또는 방문자 임시 로그인 후 입장할 수 있습니다." });
  }

  if (url.pathname === "/api/guest-logs" && request.method === "GET") {
    const ghUser = await verifyGithubBearer(request, this.env);
    if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
    if (!ghUser.isAdmin) {
      return jsonResponse(request, 403, { error: "방문자 기록은 관리자만 조회할 수 있습니다." });
    }
    const nowMs = Date.now();
    const rows = this.sql
      .exec(
        "SELECT id, email, name, affiliation, ip_hash, device, world_id, first_seen_at, last_seen_at, visit_count FROM visitor_logs ORDER BY last_seen_at DESC LIMIT 200"
      )
      .toArray();
    const activeSessions = this.sql
      .exec("SELECT email, COUNT(*) AS cnt FROM guest_sessions WHERE revoked = 0 AND expires_at > ? GROUP BY email", nowMs)
      .toArray();
    const activeByEmail = {};
    for (const a of activeSessions) activeByEmail[a.email] = a.cnt;
    return jsonResponse(request, 200, {
      ok: true,
      totalVisitors: rows.length,
      totalVisits: rows.reduce((acc, r) => acc + (r.visit_count || 1), 0),
      logs: rows.map((r) => ({
        id: r.id,
        name: r.name,
        affiliation: r.affiliation || "",
        email: r.email,
        device: r.device || "",
        worldId: r.world_id || "main",
        ipHash: r.ip_hash || "",
        firstSeenAt: r.first_seen_at || 0,
        lastSeenAt: r.last_seen_at || 0,
        visitCount: r.visit_count || 1,
        activeSessions: activeByEmail[r.email] || 0
      }))
    });
  }

  if (url.pathname === "/api/guest-logs" && request.method === "POST") {
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }
    const ghUser = await verifyGithubBearer(request, this.env);
    if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
    if (!ghUser.isAdmin) {
      return jsonResponse(request, 403, { error: "관리자만 방문자 기록을 관리할 수 있습니다." });
    }
    let data = null;
    try {
      data = await request.json();
    } catch (_) {
      return jsonResponse(request, 400, { error: "Invalid JSON" });
    }
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }
    const act = String((data && data.action) || "").trim();
    if (act === "revoke") {
      const email = String((data && data.email) || "").trim().toLowerCase();
      if (!email) return jsonResponse(request, 400, { error: "Missing email" });
      const tokens = this.sql.exec("SELECT token FROM guest_sessions WHERE email = ?", email).toArray().map((r) => r.token);
      this.sql.exec("UPDATE guest_sessions SET revoked = 1 WHERE email = ?", email);
      const tokSet = new Set(tokens);
      for (const ws of this.ctx.getWebSockets()) {
        let att = null;
        try { att = ws.deserializeAttachment(); } catch (_) {}
        if (att && att.authToken && tokSet.has(att.authToken)) {
          this.handleDisconnect(ws);
          try { ws.close(4003, "revoked"); } catch (_) {}
        }
      }
      return jsonResponse(request, 200, { ok: true, revoked: tokens.length });
    }
    if (act === "delete") {
      const id = Number.parseInt(data && data.id, 10);
      if (!Number.isFinite(id)) return jsonResponse(request, 400, { error: "Invalid id" });
      this.sql.exec("DELETE FROM visitor_logs WHERE id = ?", id);
      return jsonResponse(request, 200, { ok: true });
    }
    if (act === "clear") {
      this.sql.exec("DELETE FROM visitor_logs");
      return jsonResponse(request, 200, { ok: true });
    }
    return jsonResponse(request, 400, { error: "Unknown action" });
  }

  if (url.pathname === "/api/member-links" && request.method === "GET") {
    const roster = await this.getRoster();
    const rosterSet = new Set(roster.map((m) => m.nameKo));
    const rows = this.sql.exec("SELECT member_name, gh_login, linked_at FROM member_links").toArray();
    const byLogin = {};
    const byMember = {};
    for (const r of rows) {
      if (!rosterSet.has(r.member_name)) continue;
      const lk = String(r.gh_login || "").trim().toLowerCase();
      byLogin[lk] = r.member_name;
      byMember[r.member_name] = r.gh_login;
    }
    return jsonResponse(request, 200, {
      ok: true,
      roster,
      byLogin,
      byMember
    });
  }

  if (url.pathname === "/api/member-links" && request.method === "POST") {
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }
    const ghUser = await verifyGithubBearer(request, this.env);
    if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
    let data = null;
    try {
      data = await request.json();
    } catch (_) {
      return jsonResponse(request, 400, { error: "Invalid JSON" });
    }
    const roster = await this.getRoster();
    const rosterSet = new Set(roster.map((m) => m.nameKo));
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }
    const act = String((data && data.action) || "link").trim();
    const memberName = String((data && data.memberName) || "").trim();

    if (act === "unlink") {
      if (!ghUser.isAdmin) {
        return jsonResponse(request, 403, { error: "연동 해제는 관리자만 가능합니다." });
      }
      const existingLinked = this.sql
        .exec("SELECT member_name FROM member_links WHERE member_name = ?", memberName)
        .toArray()[0];
      if (!rosterSet.has(memberName) && !existingLinked) {
        return jsonResponse(request, 400, { error: "등록된 연구실 멤버 이름이 아닙니다." });
      }
      this.sql.exec("DELETE FROM member_links WHERE member_name = ?", memberName);
    } else {
      if (!rosterSet.has(memberName)) {
        return jsonResponse(request, 400, { error: "연구실 공식 명단에 있는 이름만 연동할 수 있습니다." });
      }
      const loginKey = String(ghUser.login || "").trim().toLowerCase();
      const existingByMember = this.sql
        .exec("SELECT gh_login FROM member_links WHERE member_name = ?", memberName)
        .toArray()[0];
      if (existingByMember && String(existingByMember.gh_login || "").trim().toLowerCase() !== loginKey) {
        return jsonResponse(request, 409, {
          error: `${memberName}님은 이미 @${existingByMember.gh_login} 계정에 연동되어 있습니다. 잘못 등록된 경우 관리자에게 문의하세요.`
        });
      }
      const allLinkRows = this.sql
        .exec("SELECT member_name, gh_login FROM member_links")
        .toArray();
      const existingByLogin = allLinkRows.find((r) => String(r.gh_login || "").trim().toLowerCase() === loginKey);
      if (existingByLogin && existingByLogin.member_name !== memberName) {
        if (!rosterSet.has(existingByLogin.member_name)) {
          // Release stale orphan link whose previous Korean name is no longer in the active roster (e.g. typo fix / rename).
          this.sql.exec("DELETE FROM member_links WHERE member_name = ?", existingByLogin.member_name);
        } else {
          return jsonResponse(request, 409, {
            error: `현재 계정은 이미 '${existingByLogin.member_name}'님으로 연동되어 있습니다. 변경은 관리자에게 문의하세요.`
          });
        }
      }
      this.sql.exec(
        "INSERT OR REPLACE INTO member_links (member_name, gh_login, linked_at) VALUES (?, ?, ?)",
        memberName,
        ghUser.login,
        Date.now()
      );
    }

    const rows = this.sql.exec("SELECT member_name, gh_login FROM member_links").toArray();
    const byLogin = {};
    const byMember = {};
    for (const r of rows) {
      if (!rosterSet.has(r.member_name)) continue;
      byLogin[String(r.gh_login || "").trim().toLowerCase()] = r.member_name;
      byMember[r.member_name] = r.gh_login;
    }
    return jsonResponse(request, 200, { ok: true, memberName, ghLogin: ghUser.login, roster, byLogin, byMember });
  }

  if (url.pathname === "/api/roster-refresh" && request.method === "POST") {
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }
    const auth = request.headers.get("Authorization") || "";
    const m = auth.match(/^Bearer\s+(.+)$/i);
    const token = m ? m[1].trim() : "";
    const ghUser = await verifyGithubBearer(request, this.env);
    if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
    if (!this.checkRateLimit(`roster_refresh:${String(ghUser.login || "").toLowerCase()}`, "roster_refresh", 10, 60000)) {
      return jsonResponse(request, 429, { ok: false, error: "로스터 갱신 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." });
    }

    // Never trust any client-supplied payload or SHA; fetch content/people.json directly from GitHub PUBLISH_BRANCH.
    const res = await this.refreshRosterFromGitHub(token);
    if (!res.ok) {
      return jsonResponse(request, res.status || 502, { ok: false, error: res.error });
    }
    return jsonResponse(request, 200, {
      ok: true,
      count: res.roster.length,
      roster: res.roster,
      refreshedAt: res.refreshedAt
    });
  }

  if (url.pathname === "/api/worlds" && request.method === "GET") {
    const rows = this.sql.exec("SELECT world_id, owner_key, owner_name, title, allow_visitors, visitor_access, updated_at FROM personal_worlds ORDER BY updated_at DESC LIMIT 60").toArray();
    return jsonResponse(request, 200, {
      ok: true,
      worlds: rows.map((r) => {
        const visitorAccess = normalizeVisitorAccess(r.visitor_access, Boolean(r.allow_visitors));
        return {
          worldId: r.world_id,
          ownerKey: r.owner_key,
          ownerName: r.owner_name,
          title: r.title,
          allowVisitors: visitorAccess !== "view",
          visitorAccess,
          updatedAt: r.updated_at
        };
      })
    });
  }
  if (url.pathname === "/api/worlds" && request.method === "POST") {
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }
    const ticket = String(request.headers.get("X-YHIH-Ticket") || url.searchParams.get("gt") || "").trim();
    const verified = await this.verifyLocalTicket(ticket);
    if (!verified.ok) {
      return jsonResponse(request, 401, { error: "로그인 후 개인 월드를 등록할 수 있습니다." });
    }
    let data = null;
    try { data = await request.json(); } catch (_) { return jsonResponse(request, 400, { error: "Invalid JSON" }); }
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }
    const wid = sanitizeWorldId(data && data.worldId);
    if (wid === "main") return jsonResponse(request, 400, { error: "Invalid personal worldId" });
    const widSlug = wid.replace(/^home-/, "");
    const existing = this.sql.exec("SELECT owner_key, allow_visitors, visitor_access FROM personal_worlds WHERE world_id = ?", wid).toArray()[0];
    if (!verified.isAdmin) {
      const expectedOwner = normKey(verified.ownerKey || verified.ghLogin);
      if (!expectedOwner || normKey(widSlug) !== expectedOwner) {
        return jsonResponse(request, 403, { error: "본인의 개인 월드만 등록·수정할 수 있습니다." });
      }
      if (existing && existing.owner_key && normKey(existing.owner_key) !== expectedOwner) {
        return jsonResponse(request, 403, { error: "다른 사용자의 개인 월드 설정은 변경할 수 없습니다." });
      }
    }
    const ownerKey = (verified.isAdmin ? normKey((data && data.ownerKey) || widSlug) : normKey(verified.ownerKey || verified.ghLogin || widSlug)).slice(0, 40) || widSlug;
    const ownerName = String((data && data.ownerName) || verified.name || ownerKey).trim().slice(0, 28) || ownerKey;
    const title = String((data && data.title) || (ownerName + "의 개인 월드")).trim().slice(0, 48);
    const prevAccess = existing ? normalizeVisitorAccess(existing.visitor_access, Boolean(existing.allow_visitors)) : "view";
    let nextAccess = prevAccess;
    if (data && data.visitorAccess !== undefined) nextAccess = normalizeVisitorAccess(data.visitorAccess, Boolean(data.allowVisitors));
    else if (data && data.allowVisitors !== undefined) nextAccess = normalizeVisitorAccess("", Boolean(data.allowVisitors));
    const nextAllow = nextAccess !== "view" ? 1 : 0;
    const nowMs = Date.now();
    this.sql.exec(
      "INSERT OR REPLACE INTO personal_worlds (world_id, owner_key, owner_name, title, allow_visitors, visitor_access, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      wid, ownerKey, ownerName, title, nextAllow, nextAccess, nowMs
    );
    return jsonResponse(request, 200, {
      ok: true,
      world: { worldId: wid, ownerKey, ownerName, title, allowVisitors: Boolean(nextAllow), visitorAccess: nextAccess, updatedAt: nowMs }
    });
  }

  if (url.pathname === "/ws") {
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return jsonResponse(request, 426, { error: "Expected WebSocket upgrade" });
    }
    const cid = String(url.searchParams.get("cid") || "").trim().slice(0, 64);
    if (!cid) {
      return jsonResponse(request, 400, { error: "Missing cid" });
    }

    const authKind = request.headers.get("X-YHIH-Auth-Kind") || "";
    const authToken = request.headers.get("X-YHIH-Auth-Token") || "";
    const verifiedGhLogin = request.headers.get("X-YHIH-Auth-Gh") || "";
    const verifiedName = decodeURIComponent(request.headers.get("X-YHIH-Auth-Name") || "");
    const verifiedOwnerKey = request.headers.get("X-YHIH-Auth-OwnerKey") || "";
    const verifiedIsAdmin = authKind === "github" && (
      request.headers.get("X-YHIH-Auth-Admin") === "1" ||
      isAdminIdentity(verifiedName, verifiedGhLogin, this.env)
    );
    const ipHash = request.headers.get("X-YHIH-IP-Hash") || "unknown";
    const incomingAuth = { authKind, verifiedGhLogin, verifiedOwnerKey };

    const toReplace = [];
    for (const oldWs of this.ctx.getWebSockets()) {
      let oldAtt = null;
      try {
        oldAtt = oldWs.deserializeAttachment();
      } catch (_) {}
      if (oldAtt && oldAtt.cid === cid) {
        if (!isSameVerifiedIdentity(oldAtt, incomingAuth)) {
          return jsonResponse(request, 409, { error: "이미 다른 계정이 사용 중인 접속 ID입니다." });
        }
        toReplace.push(oldWs);
      }
    }

    await this.reapExpiredGuestBlocks();

    const openSockets = this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN);
    let activeNonReplaced = 0;
    let sameTokenCount = 0;
    let sameIpCount = 0;
    for (const w of openSockets) {
      let a = null;
      try { a = w.deserializeAttachment(); } catch (_) {}
      if (a && a.cid === cid) continue;
      activeNonReplaced++;
      if (!a) continue;
      if (authToken && a.authToken === authToken) sameTokenCount++;
      if (ipHash !== "unknown" && a.ipHash === ipHash) sameIpCount++;
    }
    if (activeNonReplaced >= MAX_CONCURRENT_PLAYERS) {
      return jsonResponse(request, 503, {
        error: "현재 동시 접속 인원이 가득 찼습니다 (최대 40명). 잠시 후 다시 접속해 주세요."
      });
    }
    if (authToken && sameTokenCount >= MAX_WS_PER_TOKEN) {
      return jsonResponse(request, 429, {
        error: "동일 계정으로 동시에 접속할 수 있는 창 개수(최대 2개)를 초과했습니다."
      });
    }
    if (sameIpCount >= MAX_WS_PER_IP) {
      return jsonResponse(request, 429, {
        error: "현재 네트워크의 동시 접속 한도를 초과했습니다. 잠시 후 다시 시도해 주세요."
      });
    }

    for (const oldWs of toReplace) {
      try {
        oldWs.serializeAttachment({ cid, player: null });
      } catch (_) {}
      try {
        oldWs.close(1000, "replaced");
      } catch (_) {}
    }

    const imgRef = url.searchParams.get("imgRef") === "1";
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      cid,
      player: null,
      authKind,
      authToken,
      verifiedGhLogin,
      verifiedName,
      verifiedOwnerKey,
      verifiedIsAdmin,
      ipHash,
      imgRef
    });

    server.send(JSON.stringify({
      ...this.buildInitPayload(cid, { omitInlineImages: imgRef }),
      yourIsAdmin: Boolean(verifiedIsAdmin)
    }));
    return new Response(null, { status: 101, webSocket: client });
  }

  if (url.pathname === "/api/prop-image" && request.method === "GET") {
    const hash = String(url.searchParams.get("hash") || "").trim();
    if (!/^img_\d+_[0-9a-f]{16,64}$/.test(hash)) {
      return jsonResponse(request, 400, { error: "Invalid image hash" });
    }
    const row = this.sql.exec("SELECT data FROM prop_images WHERE hash = ?", hash).toArray()[0];
    if (!row || !row.data) return jsonResponse(request, 404, { error: "Image not found" });
    return new Response(JSON.stringify({ ok: true, hash, data: row.data }), {
      status: 200,
      headers: {
        ...buildCorsHeaders(request),
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=31536000, immutable"
      }
    });
  }

  if (url.pathname === "/api/race-status" && request.method === "GET") {
    const room = String(url.searchParams.get("room") || "lab1").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "lab1";
    const players = this.getRaceLobbySnapshot();
    return jsonResponse(request, 200, { ok: true, room, online: players.length, players });
  }

  if (url.pathname === "/ws-race") {
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return jsonResponse(request, 426, { error: "Expected WebSocket upgrade" });
    }
    const reqOrigin = request.headers.get("Origin") || "";
    if (!reqOrigin || !ALLOWED_ORIGINS.includes(reqOrigin)) {
      return jsonResponse(request, 403, { error: "Origin not allowed" });
    }
    const cid = String(url.searchParams.get("cid") || "").slice(0, 64);
    if (!cid) return jsonResponse(request, 400, { error: "Missing cid" });
    const ipHash = request.headers.get("X-YHIH-IP-Hash") || "unknown";
    const activeRaceSockets = this.ctx.getWebSockets("race");
    let sameIpCount = 0;
    let activeNonReplaced = 0;
    const toReplace = [];
    for (const w of activeRaceSockets) {
      let a = null;
      try { a = w.deserializeAttachment(); } catch (_) {}
      if (a && a.cid === cid) {
        if (a.ipHash && ipHash !== "unknown" && a.ipHash !== ipHash) {
          return jsonResponse(request, 409, { error: "이미 사용 중인 연결 ID입니다." });
        }
        toReplace.push(w);
        continue;
      }
      activeNonReplaced++;
      if (a && ipHash !== "unknown" && a.ipHash === ipHash) sameIpCount++;
    }
    if (activeNonReplaced >= 16) {
      return jsonResponse(request, 503, { error: "레이스 방 정원이 가득 찼습니다 (최대 16명)." });
    }
    if (sameIpCount >= 6) {
      return jsonResponse(request, 429, { error: "현재 네트워크의 레이스 동시 접속 한도를 초과했습니다." });
    }
    for (const oldWs of toReplace) {
      try {
        oldWs.serializeAttachment({ isRace: true, cid, replaced: true });
      } catch (_) {}
      try {
        oldWs.close(1000, "replaced");
      } catch (_) {}
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, ["race", `rcid:${cid}`]);
    server.serializeAttachment({
      isRace: true,
      cid,
      ipHash,
      name: "Racer",
      color: PLAYER_COLORS[hashColorIndex(cid)],
      faceUv: "",
      vehicle: "kart",
      ready: false,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      speed: 0,
      state: "lobby",
      pose: "drive",
      finishMs: 0
    });
    const peers = this.getRaceLobbySnapshot();
    server.send(JSON.stringify({ type: "race_init", cid, players: peers, chat: (this.raceChatHistory || []).slice(-25), serverTimeMs: Date.now() }));
    this.broadcastRace({ type: "race_lobby", players: peers }, server);
    return new Response(null, { status: 101, webSocket: client });
  }

  if (url.pathname === "/api/metalab-booths" && request.method === "GET") {
    const rows = this.sql
      .exec("SELECT booth_id, items_json, note, owners_json, updated_by, updated_at FROM metalab_booths")
      .toArray();
    const booths = {};
    for (const r of rows) {
      let items = [];
      let owners = [];
      try { items = JSON.parse(r.items_json || "[]"); } catch (_) {}
      try { owners = JSON.parse(r.owners_json || "[]"); } catch (_) {}
      booths[r.booth_id] = {
        boothId: r.booth_id,
        items: Array.isArray(items) ? items : [],
        note: r.note || "",
        owners: Array.isArray(owners) ? owners : [],
        updatedBy: r.updated_by || "",
        updatedAt: r.updated_at || 0
      };
    }
    const roster = await this.getRoster();
    return jsonResponse(request, 200, {
      ok: true,
      booths,
      defaultOwners: deriveBoothOwnersByBooth(roster)
    });
  }

  if (url.pathname === "/api/metalab-booths" && request.method === "POST") {
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }
    const ghUser = await verifyGithubBearer(request, this.env);
    if (!ghUser.ok) return jsonResponse(request, ghUser.status, { error: ghUser.error });
    let data = null;
    try {
      data = await request.json();
    } catch (_) {
      return jsonResponse(request, 400, { error: "Invalid JSON" });
    }
    const boothId = String((data && data.boothId) || "").trim().toLowerCase();
    if (!METALAB_BOOTH_ID_SET.has(boothId)) {
      return jsonResponse(request, 400, { error: "유효하지 않은 부스 ID입니다." });
    }
    const roster = await this.getRoster();
    const existing = this.sql
      .exec("SELECT owners_json FROM metalab_booths WHERE booth_id = ?", boothId)
      .toArray()[0];
    let existingOwners = [];
    if (existing && existing.owners_json) {
      try { existingOwners = JSON.parse(existing.owners_json); } catch (_) {}
    }
    const ghLoginExact = String(ghUser.login || "").trim().toLowerCase();
    const linkedRow = this.sql
      .exec("SELECT member_name, gh_login FROM member_links")
      .toArray()
      .find((r) => String(r.gh_login || "").trim().toLowerCase() === ghLoginExact);
    const linkedMemberName = linkedRow ? linkedRow.member_name : "";
    if (!canEditBooth(boothId, ghUser, existingOwners, linkedMemberName, roster)) {
      return jsonResponse(request, 403, { error: "해당 연구존 담당자 또는 관리자만 부스를 수정할 수 있습니다." });
    }
    const rawItems = Array.isArray(data.items) ? data.items : [];
    const cleanItems = rawItems.slice(0, 24).map((it) => {
      const base = {
        kind: it && it.kind === "object" ? "object" : "prop",
        id: String((it && it.id) || "").slice(0, 40),
        x: Math.max(-3.6, Math.min(3.6, Number(it && it.x) || 0)),
        y: Math.max(0, Math.min(3.0, Number(it && it.y) || 0)),
        z: Math.max(-3.2, Math.min(3.2, Number(it && it.z) || 0)),
        rotY: Number.isFinite(Number(it && it.rotY)) ? Number(it.rotY) : 0
      };
      const sm = this.sanitizeScreenMeta(it && (it.meta || it));
      if (sm) base.meta = sm;
      return base;
    }).filter((it) => it.id);
    const cleanNote = String((data && data.note) || "").trim().slice(0, 200);
    let nextOwners = existingOwners;
    if (ghUser.isAdmin && Array.isArray(data.owners)) {
      nextOwners = data.owners.map((s) => String(s || "").trim().slice(0, 40)).filter(Boolean).slice(0, 12);
    }
    const nowMs = Date.now();
    const itemsJson = JSON.stringify(cleanItems);
    if (itemsJson.length > 1500000) {
      return jsonResponse(request, 413, { error: "부스 총 데이터 용량이 너무 큽니다(최대 1.5MB). 일부 이미지 크기를 줄여 주세요." });
    }
    if (this.isWorldReadOnly()) {
      return jsonResponse(request, 503, { error: "월드 이관 작업 중 읽기 전용 상태입니다." });
    }
    this.sql.exec(
      "INSERT OR REPLACE INTO metalab_booths (booth_id, items_json, note, owners_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      boothId,
      itemsJson,
      cleanNote,
      JSON.stringify(nextOwners),
      ghUser.login,
      nowMs
    );
    return jsonResponse(request, 200, {
      ok: true,
      booth: {
        boothId,
        items: cleanItems,
        note: cleanNote,
        owners: nextOwners,
        updatedBy: ghUser.login,
        updatedAt: nowMs
      }
    });
  }

  if (url.pathname === "/api/econ") {
    // The coin economy was retired; stale clients get a stable answer and nothing is stored.
    return jsonResponse(request, 410, { ok: false, error: "Economy is no longer available." });
  }

  if (url.pathname === "/api/state" && request.method === "GET") {
    await this.reapExpiredGuestBlocks();
    const countRow = this.sql
      .exec("SELECT (SELECT COUNT(*) FROM diff_add) + (SELECT COUNT(*) FROM diff_del) AS c")
      .one();
    return jsonResponse(request, 200, {
      players: this.getActivePlayers(),
      rooms: this.getRoomsSnapshot(),
      blocksChanged: countRow ? countRow.c : 0
    });
  }

  if (url.pathname === "/api/action" && request.method === "POST") {
    let data = null;
    try {
      data = await request.json();
    } catch (_) {
      return jsonResponse(request, 400, { error: "Invalid JSON" });
    }
    const authKind = request.headers.get("X-YHIH-Auth-Kind") || "";
    const verifiedGhLogin = request.headers.get("X-YHIH-Auth-Gh") || "";
    const verifiedName = decodeURIComponent(request.headers.get("X-YHIH-Auth-Name") || "");
    const verifiedOwnerKey = request.headers.get("X-YHIH-Auth-OwnerKey") || "";
    if (!authKind) {
      return jsonResponse(request, 401, { error: "인증된 세션이 필요합니다." });
    }
    const httpAuth = {
      authKind,
      verifiedGhLogin,
      verifiedName,
      verifiedOwnerKey,
      isGuest: authKind !== "github",
      isAdmin: authKind === "github" && (
        request.headers.get("X-YHIH-Auth-Admin") === "1" ||
        isAdminIdentity(verifiedName, verifiedGhLogin, this.env)
      )
    };
    const { status, body } = await this.handleAction(
      data && typeof data === "object" ? data : {},
      null,
      httpAuth
    );
    return jsonResponse(request, status, body);
  }

  return jsonResponse(request, 404, { error: "Not found" });
}
