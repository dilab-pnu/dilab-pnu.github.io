// Shared Admin-Only Google Visitor Logs Modal (accessible from Lab Members Hub & Content Studio).

import { getSiteConfig } from "./state.js";

export function openDILabVisitorLogsModal(tokenOpt) {
  const MP_WORKER_ORIGIN = getSiteConfig().YHIH_API_ORIGIN;
  let tok = String(tokenOpt || "").trim();
  if (!tok) {
    try {
      tok =
        (window.DILabAuth && window.DILabAuth.readToken()) ||
        localStorage.getItem("dilab_gh_token") ||
        sessionStorage.getItem("dilab_gh_token") ||
        "";
    } catch (_) {}
  }

  const existing = document.getElementById("dilab-visitor-logs-modal");
  if (existing) existing.remove();

  const overlay = document.createElement("div");
  overlay.id = "dilab-visitor-logs-modal";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Google 방문자 접속 기록");
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,0.58);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;";

  const dialog = document.createElement("div");
  dialog.style.cssText =
    "width:min(680px,100%);max-height:86vh;display:flex;flex-direction:column;background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;border-radius:16px;box-shadow:0 24px 60px rgba(15,23,42,0.28);overflow:hidden;";

  const header = document.createElement("div");
  header.style.cssText =
    "display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 20px;border-bottom:1px solid #e2e8f0;background:#f8fafc;";

  const titleWrap = document.createElement("div");
  const eyebrow = document.createElement("div");
  eyebrow.className = "mono";
  eyebrow.style.cssText = "font-size:11px;font-weight:700;letter-spacing:0.06em;color:#0f766e;";
  eyebrow.textContent = "ADMIN ONLY · GOOGLE OAUTH VISITORS";
  const h2 = document.createElement("h2");
  h2.style.cssText = "margin:3px 0 0;font-size:18px;font-weight:700;color:#0f172a;";
  h2.textContent = "Google 방문자 접속 기록";
  const summaryEl = document.createElement("div");
  summaryEl.className = "mono";
  summaryEl.style.cssText = "margin-top:4px;font-size:12px;color:#475569;";
  summaryEl.textContent = "불러오는 중...";
  titleWrap.appendChild(eyebrow);
  titleWrap.appendChild(h2);
  titleWrap.appendChild(summaryEl);

  const headBtns = document.createElement("div");
  headBtns.style.cssText = "display:flex;align-items:center;gap:6px;flex-shrink:0;";
  const btnRefresh = document.createElement("button");
  btnRefresh.type = "button";
  btnRefresh.className = "filter-btn";
  btnRefresh.style.cssText = "font-size:12px;padding:6px 10px;";
  btnRefresh.textContent = "새로고침";
  const btnClose = document.createElement("button");
  btnClose.type = "button";
  btnClose.className = "filter-btn";
  btnClose.style.cssText = "font-size:12px;padding:6px 10px;";
  btnClose.textContent = "닫기";
  headBtns.appendChild(btnRefresh);
  headBtns.appendChild(btnClose);
  header.appendChild(titleWrap);
  header.appendChild(headBtns);

  const toolbar = document.createElement("div");
  toolbar.style.cssText =
    "display:flex;align-items:center;gap:8px;padding:10px 20px;border-bottom:1px solid #e2e8f0;background:#ffffff;";
  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.placeholder = "이름, 소속, 이메일, 월드 검색...";
  searchInput.style.cssText =
    "flex:1;min-width:0;padding:8px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;color:#0f172a;background:#f8fafc;";
  toolbar.appendChild(searchInput);

  const bodyEl = document.createElement("div");
  bodyEl.style.cssText =
    "flex:1;overflow-y:auto;padding:14px 20px 18px;display:flex;flex-direction:column;gap:8px;background:#ffffff;";

  dialog.appendChild(header);
  dialog.appendChild(toolbar);
  dialog.appendChild(bodyEl);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  let cachedLogs = [];

  function formatKoTime(ms) {
    if (!ms) return "-";
    try {
      const d = new Date(Number(ms));
      if (Number.isNaN(d.getTime())) return "-";
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      return `${y}-${m}-${day} ${hh}:${mm}`;
    } catch (_) {
      return "-";
    }
  }

  function renderLogs() {
    bodyEl.innerHTML = "";
    const q = (searchInput.value || "").trim().toLowerCase();
    const filtered = q
      ? cachedLogs.filter((item) => {
          const hay = `${item.name || ""} ${item.affiliation || ""} ${item.email || ""} ${item.worldId || ""} ${item.device || ""}`.toLowerCase();
          return hay.includes(q);
        })
      : cachedLogs;

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "mono";
      empty.style.cssText = "font-size:12.5px;color:#64748b;padding:24px 12px;text-align:center;";
      empty.textContent = cachedLogs.length === 0
        ? "아직 Google 로그인 방문자 기록이 없습니다."
        : "검색 조건에 맞는 방문자 기록이 없습니다.";
      bodyEl.appendChild(empty);
      return;
    }

    filtered.forEach((item) => {
      const card = document.createElement("div");
      card.style.cssText =
        "display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;flex-wrap:wrap;";

      const info = document.createElement("div");
      info.style.cssText = "min-width:220px;flex:1;";

      const nameRow = document.createElement("div");
      nameRow.style.cssText = "display:flex;align-items:center;gap:6px;flex-wrap:wrap;";
      const title = document.createElement("span");
      title.style.cssText = "font-weight:700;font-size:14px;color:#0f172a;";
      title.textContent = item.affiliation ? `${item.name} (${item.affiliation})` : (item.name || "이름 없음");
      nameRow.appendChild(title);
      if (item.activeSessions > 0) {
        const badge = document.createElement("span");
        badge.className = "mono";
        badge.style.cssText =
          "font-size:10.5px;font-weight:700;padding:2px 6px;border-radius:999px;background:#ccfbf1;color:#0f766e;";
        badge.textContent = `활성 세션 ${item.activeSessions}`;
        nameRow.appendChild(badge);
      }
      info.appendChild(nameRow);

      const emailEl = document.createElement("div");
      emailEl.className = "mono";
      emailEl.style.cssText = "font-size:12px;color:#0f766e;margin-top:2px;word-break:break-all;";
      emailEl.textContent = item.email || "-";
      info.appendChild(emailEl);

      const meta = document.createElement("div");
      meta.className = "mono";
      meta.style.cssText = "font-size:11px;color:#64748b;margin-top:4px;";
      meta.textContent = `최근 ${formatKoTime(item.lastSeenAt)} · 최초 ${formatKoTime(item.firstSeenAt)} · ${item.visitCount || 1}회 · ${item.device || "-"} · 월드 ${item.worldId || "main"}`;
      info.appendChild(meta);

      const actions = document.createElement("div");
      actions.style.cssText = "display:flex;align-items:center;gap:6px;flex-shrink:0;";

      const btnRevoke = document.createElement("button");
      btnRevoke.type = "button";
      btnRevoke.className = "filter-btn";
      btnRevoke.style.cssText = "font-size:11.5px;padding:5px 9px;border-color:#be123c;color:#be123c;";
      btnRevoke.textContent = "세션 차단";
      btnRevoke.addEventListener("click", async () => {
        if (!MP_WORKER_ORIGIN) {
          summaryEl.textContent = "YHIH API 주소가 설정되지 않았습니다 (js/config.js 확인).";
          return;
        }
        if (!window.confirm(`${item.name} (${item.email})의 활성 세션을 즉시 차단할까요?`)) return;
        btnRevoke.disabled = true;
        try {
          const res = await fetch(`${MP_WORKER_ORIGIN}/api/guest-logs`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
            body: JSON.stringify({ action: "revoke", email: item.email })
          });
          const j = await res.json().catch(() => null);
          if (!res.ok || (j && j.ok === false)) {
            throw new Error((j && j.error) || `HTTP ${res.status}`);
          }
          await loadLogs();
        } catch (err) {
          summaryEl.textContent = `세션 차단 실패: ${err && err.message ? err.message : "네트워크 오류"}`;
          btnRevoke.disabled = false;
        }
      });

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "filter-btn";
      btnDel.style.cssText = "font-size:11.5px;padding:5px 9px;";
      btnDel.textContent = "기록 삭제";
      btnDel.addEventListener("click", async () => {
        if (!MP_WORKER_ORIGIN) {
          summaryEl.textContent = "YHIH API 주소가 설정되지 않았습니다 (js/config.js 확인).";
          return;
        }
        if (!window.confirm(`${item.name} (${item.email})의 방문 기록을 삭제할까요?`)) return;
        btnDel.disabled = true;
        try {
          const res = await fetch(`${MP_WORKER_ORIGIN}/api/guest-logs`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
            body: JSON.stringify({ action: "delete", id: item.id })
          });
          const j = await res.json().catch(() => null);
          if (!res.ok || (j && j.ok === false)) {
            throw new Error((j && j.error) || `HTTP ${res.status}`);
          }
          await loadLogs();
        } catch (err) {
          summaryEl.textContent = `기록 삭제 실패: ${err && err.message ? err.message : "네트워크 오류"}`;
          btnDel.disabled = false;
        }
      });

      actions.appendChild(btnRevoke);
      actions.appendChild(btnDel);

      card.appendChild(info);
      card.appendChild(actions);
      bodyEl.appendChild(card);
    });
  }

  async function loadLogs() {
    if (!MP_WORKER_ORIGIN) {
      summaryEl.textContent = "YHIH API 주소가 설정되지 않았습니다 (js/config.js 확인).";
      bodyEl.innerHTML = "";
      return;
    }
    if (!tok) {
      summaryEl.textContent = "관리자 GitHub 인증 토큰이 없습니다. GitHub 로그인 후 다시 시도하세요.";
      bodyEl.innerHTML = "";
      return;
    }
    summaryEl.textContent = "불러오는 중...";
    btnRefresh.disabled = true;
    try {
      const res = await fetch(`${MP_WORKER_ORIGIN}/api/guest-logs`, {
        headers: { Authorization: `Bearer ${tok}` },
        cache: "no-store"
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || !json.ok) {
        summaryEl.textContent = (json && json.error) || `불러오기 실패 (HTTP ${res.status})`;
        cachedLogs = [];
        renderLogs();
        return;
      }
      summaryEl.textContent = `총 방문자 ${json.totalVisitors || 0}명 · 누적 접속 ${json.totalVisits || 0}회`;
      cachedLogs = Array.isArray(json.logs) ? json.logs : [];
      renderLogs();
    } catch (_) {
      summaryEl.textContent = "네트워크 오류로 방문자 기록을 불러오지 못했습니다.";
    } finally {
      btnRefresh.disabled = false;
    }
  }

  function closeModal() {
    document.removeEventListener("keydown", onEsc);
    overlay.remove();
  }
  function onEsc(e) {
    if (e.key === "Escape") closeModal();
  }

  btnRefresh.addEventListener("click", loadLogs);
  btnClose.addEventListener("click", closeModal);
  searchInput.addEventListener("input", renderLogs);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeModal();
  });
  document.addEventListener("keydown", onEsc);

  loadLogs();
};


export function mountVisitorLogsGlobal() {
  if (typeof window !== "undefined") {
    window.openDILabVisitorLogsModal = openDILabVisitorLogsModal;
  }
}
