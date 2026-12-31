// Admin Studio Tab: Site Visitor Organization Logs & Tracking Invite Links (/visits).

import { getAdminConfig, adminState, setBanner, getOAuthRelayUrl, esc } from "../store.js";

export async function loadSiteVisits(rerender) {
  if (adminState.visitsLoading) return;
  if (adminState.stage !== "editor" || !adminState.token) {
    adminState.visitsLoaded = true;
    adminState.visitsError = "GitHub Maintainer 로그인 후 Cloudflare 기관 방문 로그를 조회할 수 있습니다.";
    if (typeof rerender === "function") rerender();
    return;
  }
  const reqToken = adminState.token;
  adminState.visitsLoading = true;
  adminState.visitsError = "";
  if (typeof rerender === "function") rerender();
  try {
    const relay = String(getOAuthRelayUrl() || "").replace(/\/+$/, "");
    if (!relay) throw new Error("OAuth API 주소가 설정되지 않았습니다.");
    const res = await fetch(`${relay}/visits`, {
      headers: { Authorization: `Bearer ${reqToken}` },
      cache: "no-store"
    });
    const data = await res.json().catch(() => ({}));
    if (adminState.token !== reqToken || adminState.stage !== "editor") return;
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    adminState.visitsData = {
      visits: Array.isArray(data.visits) ? data.visits : [],
      topOrgs: Array.isArray(data.topOrgs) ? data.topOrgs : [],
      topRefs: Array.isArray(data.topRefs) ? data.topRefs : [],
      total30d: Number(data.total30d || 0)
    };
    adminState.visitsLoaded = true;
  } catch (err) {
    if (adminState.token !== reqToken || adminState.stage !== "editor") return;
    adminState.visitsLoaded = true;
    adminState.visitsError = `방문 로그 조회 실패: ${err.message || err}`;
  } finally {
    if (adminState.token === reqToken) {
      adminState.visitsLoading = false;
      if (typeof rerender === "function") rerender();
    }
  }
}

export function formatKstVisitTime(isoRaw) {
  const s = String(isoRaw || "").trim();
  if (!s) return "-";
  try {
    const dt = new Date(s.includes("T") ? s : `${s.replace(" ", "T")}Z`);
    if (Number.isNaN(dt.getTime())) return s;
    return dt.toLocaleString("ko-KR", {
      timeZone: "Asia/Seoul",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
  } catch (_) {
    return s;
  }
}

export function buildInviteLink(rawTag, rawRoute) {
  const cleanTag = String(rawTag || "").trim().replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 48);
  const route = /^#[a-z0-9_-]{1,32}$/i.test(String(rawRoute || "")) ? rawRoute : "#playground";
  return cleanTag
    ? `${getAdminConfig().SITE_ORIGIN}/?ref=${encodeURIComponent(cleanTag)}${route}`
    : `${getAdminConfig().SITE_ORIGIN}/${route}`;
}

export function renderVisitorsTab() {
  const data = adminState.visitsData;
  const previewUrl = buildInviteLink(adminState.refDraftTag, adminState.refDraftRoute);
  const topOrgs = (data && data.topOrgs) || [];
  const topRefs = (data && data.topRefs) || [];
  const visits = (data && data.visits) || [];

  return `
    <div class="admin-card adm-visits-card">
      <div class="adm-visits-head">
        <div>
          <h2 style="margin:0 0 4px;">교수님 · 외부 기관 초대 링크 생성기</h2>
          <p class="adm-visits-sub">메일·CV·발표자료에 태그 링크를 공유하면 로그인 없이도 어떤 초대 링크와 소속 기관망에서 접속했는지 아래 로그에 기록됩니다.</p>
        </div>
      </div>
      <div class="adm-ref-builder">
        <label class="admin-field" style="flex:1;min-width:180px;">
          <span>초대 태그 (영문·숫자·_·-)</span>
          <input type="text" id="adm-ref-tag-input" maxlength="48" spellcheck="false" value="${esc(adminState.refDraftTag)}" placeholder="예: snu_kim, kaist_lee, kcs2026">
        </label>
        <label class="admin-field" style="min-width:170px;">
          <span>첫 도착 화면</span>
          <select id="adm-ref-route-select">
            <option value="#playground" ${adminState.refDraftRoute === "#playground" ? "selected" : ""}>Playground (3D 게임)</option>
            <option value="#home" ${adminState.refDraftRoute === "#home" ? "selected" : ""}>홈페이지 메인</option>
            <option value="#research" ${adminState.refDraftRoute === "#research" ? "selected" : ""}>Research</option>
            <option value="#software" ${adminState.refDraftRoute === "#software" ? "selected" : ""}>Software (ATMOS·KANG-D3)</option>
          </select>
        </label>
        <button type="button" class="sim-btn" id="adm-ref-copy-btn">초대 링크 복사</button>
      </div>
      <div class="adm-ref-preview mono" id="adm-ref-preview">${esc(previewUrl)}</div>
    </div>

    <div class="admin-card adm-visits-card" style="margin-top:16px;">
      <div class="adm-visits-head">
        <div>
          <h2 style="margin:0 0 4px;">홈페이지 방문 기관 · 유입 로그 (최근 30일 ${data ? data.total30d : 0}건)</h2>
          <p class="adm-visits-sub">Cloudflare 엣지 네트워크의 소속 기관명(<code>asOrganization</code>)과 초대 태그(<code>?ref=</code>)만 익명 집계하며, 원본 IP나 개인정보는 저장하지 않습니다.</p>
        </div>
        <button type="button" class="sim-btn secondary" id="adm-visits-refresh-btn" ${adminState.visitsLoading ? "disabled" : ""}>
          ${adminState.visitsLoading ? "불러오는 중..." : "새로고침"}
        </button>
      </div>

      ${adminState.visitsError ? `<div class="admin-alert err" style="margin-top:10px;">${esc(adminState.visitsError)}</div>` : ""}

      ${
        topOrgs.length > 0
          ? `<div class="adm-visits-chips-wrap">
              <div class="adm-visits-chips-lbl">최근 30일 주요 방문 기관 / 네트워크</div>
              <div class="adm-visits-chips">
                ${topOrgs.map((o) => `<span class="adm-org-chip">${esc(o.org)} <strong class="mono">${Number(o.cnt) || 0}</strong></span>`).join("")}
              </div>
            </div>`
          : ""
      }

      ${
        topRefs.length > 0
          ? `<div class="adm-visits-chips-wrap">
              <div class="adm-visits-chips-lbl">최근 30일 초대 태그 (?ref=)</div>
              <div class="adm-visits-chips">
                ${topRefs.map((r) => `<span class="adm-ref-chip mono">?ref=${esc(r.refTag)} <strong>${Number(r.cnt) || 0}</strong></span>`).join("")}
              </div>
            </div>`
          : ""
      }

      ${
        adminState.visitsLoading && !data
          ? `<p class="adm-visits-empty">방문 기록을 불러오는 중입니다...</p>`
          : visits.length === 0
          ? `<p class="adm-visits-empty">아직 기록된 방문 로그가 없습니다. Worker 배포 후 홈페이지 접속 시 자동으로 기록됩니다.</p>`
          : `<div class="adm-visits-table-wrap">
              <table class="adm-visits-table">
                <thead>
                  <tr>
                    <th>시각 (KST)</th>
                    <th>소속 기관 / 네트워크</th>
                    <th>지역</th>
                    <th>초대 태그</th>
                    <th>페이지</th>
                    <th>유입</th>
                  </tr>
                </thead>
                <tbody>
                  ${visits
                    .map(
                      (v) => `
                    <tr>
                      <td class="mono">${esc(formatKstVisitTime(v.visitedAt))}</td>
                      <td><strong>${esc(v.org || "알 수 없음")}</strong>${v.asn ? ` <span class="adm-asn-tag mono">AS${Number(v.asn)}</span>` : ""}</td>
                      <td>${esc([v.city, v.country].filter(Boolean).join(", ") || "-")}</td>
                      <td class="mono">${v.refTag ? `<span class="adm-ref-inline">${esc(v.refTag)}</span>` : "-"}</td>
                      <td class="mono">${esc(v.route || "#home")}</td>
                      <td class="mono">${esc(v.referrer || "direct")}</td>
                    </tr>
                  `
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
      }
    </div>
  `;
}

export function bindVisitorsTab(_D, rerender) {
  const visitsRefreshBtn = document.getElementById("adm-visits-refresh-btn");
  if (visitsRefreshBtn) {
    visitsRefreshBtn.addEventListener("click", () => {
      adminState.visitsLoaded = false;
      loadSiteVisits(rerender);
    });
  }

  const refTagInp = document.getElementById("adm-ref-tag-input");
  const refRouteSel = document.getElementById("adm-ref-route-select");
const refPreviewEl = document.getElementById("adm-ref-preview");
const syncRefPreview = () => {
  if (refTagInp) adminState.refDraftTag = refTagInp.value;
  if (refRouteSel) adminState.refDraftRoute = refRouteSel.value;
  if (refPreviewEl) refPreviewEl.textContent = buildInviteLink(adminState.refDraftTag, adminState.refDraftRoute);
};
if (refTagInp) refTagInp.addEventListener("input", syncRefPreview);
if (refRouteSel) refRouteSel.addEventListener("change", syncRefPreview);
const refCopyBtn = document.getElementById("adm-ref-copy-btn");
if (refCopyBtn) {
  refCopyBtn.addEventListener("click", async () => {
    const rawInput = String(adminState.refDraftTag || "").trim();
    const cleanTag = rawInput.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 48);
    if (rawInput && !cleanTag) {
      setBanner("초대 태그는 영문·숫자·._- 만 사용할 수 있습니다. (예: snu_kim, kaist_lee)", "err");
      rerender();
      return;
    }
    const urlToCopy = buildInviteLink(cleanTag, adminState.refDraftRoute);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(urlToCopy);
      } else {
        const ta = document.createElement("textarea");
        ta.value = urlToCopy;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setBanner(`초대 링크를 복사했습니다: ${urlToCopy}`, "ok");
    } catch (_) {
      setBanner(`복사 실패 — 아래 주소를 직접 복사해 주세요: ${urlToCopy}`, "err");
    }
    rerender();
  });
}
}

export const visitorsTab = {
  id: "visitors",
  maintainerOnly: true,
  files: [],
  getLabel: () => "방문자 기관 로그",
  render: () => renderVisitorsTab(),
  bind: (D, rerender) => bindVisitorsTab(D, rerender)
};
