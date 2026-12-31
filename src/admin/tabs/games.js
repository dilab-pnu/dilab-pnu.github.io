// Admin Studio Tab: Playground Games Plugin Registry ON/OFF & Ordering (content/games.json).

import { adminState, setBanner, esc, parseGameOrder } from "../store.js";

export function renderGamesTab(D) {
  if (!Array.isArray(D.games)) D.games = [];
  D.games.sort((a, b) => parseGameOrder(a && a.order) - parseGameOrder(b && b.order));
  const games = D.games;
  return `
    <div class="admin-card">
      <div class="admin-cms-box-head" style="margin-bottom:10px;">
        <h2 class="admin-sec-title" style="margin:0;">Playground 게임 플러그인 관리 (content/games.json · ${games.length}종)</h2>
      </div>
      <p style="font-size:13.5px;color:var(--ink-secondary);margin:0 0 16px;">
        개별 게임을 공식 홈페이지 본체 코드 변경 없이 ON/OFF 전환하거나 노출 순서·제목·설명을 편집할 수 있습니다.
        OFF로 전환된 게임은 <code>#playground</code> 허브에서 즉시 숨겨집니다.
      </p>

      ${
        games.length === 0
          ? `<p style="color:var(--ink-muted);font-size:13.5px;">등록된 게임이 없습니다.</p>`
          : games
              .map((g, idx) => {
                const enabled = g.enabled !== false;
                const tagsKo = Array.isArray(g.tagsKo) ? g.tagsKo.join(", ") : "";
                const tagsEn = Array.isArray(g.tagsEn) ? g.tagsEn.join(", ") : "";
                return `
                  <div class="admin-card" style="padding:16px 18px;margin-bottom:14px;background:${enabled ? "#ffffff" : "#f8fafc"};opacity:${enabled ? "1" : "0.82"};">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
                      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                        <span class="mono" style="font-size:12px;padding:2px 8px;border-radius:999px;background:${enabled ? "#dcfce7;color:#166534" : "#e2e8f0;color:#475569"};font-weight:700;">
                          ${enabled ? "ON · 공개 중" : "OFF · 숨김"}
                        </span>
                        <strong style="font-size:15.5px;color:var(--navy);">${esc(g.titleKo || g.titleEn || g.id)}</strong>
                        <span class="mono" style="font-size:12px;color:var(--ink-muted);">id: ${esc(g.id)} · entry: ${esc(g.entryPath || "-")}</span>
                      </div>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        ${idx > 0 ? `<button type="button" class="filter-btn" data-game-move="${idx},-1" title="위로 이동">↑</button>` : ""}
                        ${idx < games.length - 1 ? `<button type="button" class="filter-btn" data-game-move="${idx},1" title="아래로 이동">↓</button>` : ""}
                        <button type="button" class="filter-btn ${enabled ? "danger" : ""}" data-game-toggle="${idx}">
                          ${enabled ? "OFF (숨기기)" : "ON (공개하기)"}
                        </button>
                      </div>
                    </div>
                    <div class="admin-form-grid cols-2">
                      <label class="admin-field">
                        <span>게임 제목 (국문)</span>
                        <input type="text" id="adm-game-title-ko-${idx}" value="${esc(g.titleKo || "")}">
                      </label>
                      <label class="admin-field">
                        <span>게임 제목 (영문)</span>
                        <input type="text" id="adm-game-title-en-${idx}" value="${esc(g.titleEn || "")}">
                      </label>
                    </div>
                    <div class="admin-form-grid cols-2">
                      <label class="admin-field">
                        <span>배지 문구 (국문)</span>
                        <input type="text" id="adm-game-badge-ko-${idx}" value="${esc(g.badgeKo || "")}">
                      </label>
                      <label class="admin-field">
                        <span>배지 문구 (영문)</span>
                        <input type="text" id="adm-game-badge-en-${idx}" value="${esc(g.badgeEn || "")}">
                      </label>
                    </div>
                    <div class="admin-form-grid cols-2">
                      <label class="admin-field">
                        <span>설명 (국문)</span>
                        <textarea id="adm-game-desc-ko-${idx}" rows="2">${esc(g.descKo || "")}</textarea>
                      </label>
                      <label class="admin-field">
                        <span>설명 (영문)</span>
                        <textarea id="adm-game-desc-en-${idx}" rows="2">${esc(g.descEn || "")}</textarea>
                      </label>
                    </div>
                    <div class="admin-form-grid cols-2" style="margin-bottom:10px;">
                      <label class="admin-field">
                        <span>태그 (국문 · 쉼표 구분)</span>
                        <input type="text" id="adm-game-tags-ko-${idx}" value="${esc(tagsKo)}">
                      </label>
                      <label class="admin-field">
                        <span>태그 (영문 · 쉼표 구분)</span>
                        <input type="text" id="adm-game-tags-en-${idx}" value="${esc(tagsEn)}">
                      </label>
                    </div>
                    <button type="button" class="sim-btn" data-game-save="${idx}">이 게임 정보 적용</button>
                  </div>
                `;
              })
              .join("")
      }
    </div>
  `;
}

export function bindGamesTab(D, rerender) {
document.querySelectorAll("[data-game-toggle]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const idx = Number(btn.getAttribute("data-game-toggle"));
    if (!Array.isArray(D.games) || !D.games[idx]) return;
    D.games[idx].enabled = D.games[idx].enabled === false;
    adminState.dirty = true;
    setBanner(
      `'${D.games[idx].titleKo || D.games[idx].id}' 상태가 ${D.games[idx].enabled ? "ON (공개)" : "OFF (숨김)"}으로 변경되었습니다. '사이트에 저장·배포'를 눌러 반영하세요.`,
      "ok"
    );
    rerender();
  });
});

document.querySelectorAll("[data-game-move]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const [idx, dir] = btn.getAttribute("data-game-move").split(",").map(Number);
    if (!Array.isArray(D.games)) return;
    const ni = idx + dir;
    if (ni < 0 || ni >= D.games.length) return;
    const tmp = D.games[idx];
    D.games[idx] = D.games[ni];
    D.games[ni] = tmp;
    D.games.forEach((g, i) => {
      if (g) g.order = i + 1;
    });
    adminState.dirty = true;
    rerender();
  });
});

document.querySelectorAll("[data-game-save]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const idx = Number(btn.getAttribute("data-game-save"));
    if (!Array.isArray(D.games) || !D.games[idx]) return;
    const g = D.games[idx];
    const readVal = (id, fb) => {
      const el = document.getElementById(id);
      return el ? el.value.trim() : fb;
    };
    const splitTags = (s) =>
      String(s || "")
        .split(/[,，]+/)
        .map((t) => t.trim())
        .filter(Boolean);
    g.titleKo = readVal(`adm-game-title-ko-${idx}`, g.titleKo || "");
    g.titleEn = readVal(`adm-game-title-en-${idx}`, g.titleEn || "");
    g.badgeKo = readVal(`adm-game-badge-ko-${idx}`, g.badgeKo || "");
    g.badgeEn = readVal(`adm-game-badge-en-${idx}`, g.badgeEn || "");
    g.descKo = readVal(`adm-game-desc-ko-${idx}`, g.descKo || "");
    g.descEn = readVal(`adm-game-desc-en-${idx}`, g.descEn || "");
    g.tagsKo = splitTags(readVal(`adm-game-tags-ko-${idx}`, Array.isArray(g.tagsKo) ? g.tagsKo.join(", ") : ""));
    g.tagsEn = splitTags(readVal(`adm-game-tags-en-${idx}`, Array.isArray(g.tagsEn) ? g.tagsEn.join(", ") : ""));
    adminState.dirty = true;
    setBanner(`'${g.titleKo || g.id}' 게임 정보가 적용되었습니다. 상단 '사이트에 저장·배포'를 눌러 반영하세요.`, "ok");
    rerender();
  });
});
}

export const gamesTab = {
  id: "games",
  files: ["content/games.json"],
  getLabel: (D) =>
    `게임 (${(D.games || []).filter((g) => g && g.enabled !== false).length}/${(D.games || []).length})`,
  render: (D) => renderGamesTab(D),
  bind: (D, rerender) => bindGamesTab(D, rerender)
};
