// Admin Studio Tab: Publications & Journal Covers (content/publications.json).

import { adminState, setBanner, esc, safeUrlInput, resolvePreviewSrc } from "../store.js";
import { compressImageFile } from "../media.js";

export function renderPubListRowsHtml(D) {
  const q = adminState.pubFilter.trim().toLowerCase();
  const list = D.publications
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => {
      if (!q) return true;
      return (
        String(p.title || "").toLowerCase().includes(q) ||
        String(p.authors || "").toLowerCase().includes(q) ||
        String(p.journal || "").toLowerCase().includes(q) ||
        String(p.year || "").includes(q)
      );
    });
  return list
    .slice(0, 40)
    .map(
      ({ p, idx }) => `
    <div class="admin-list-row">
      <div class="admin-list-main">
        <strong>#${esc(p.num)} (${esc(p.year)})</strong> ${esc(p.title)}
        <div class="admin-list-sub">${esc(p.authors)} — <em>${esc(p.journal)}</em> ${p.status ? `[${esc(p.status)}]` : ""}</div>
      </div>
      <div class="admin-mini-btns">
        <button type="button" class="filter-btn" data-edit-pub="${idx}">수정</button>
        <button type="button" class="filter-btn danger" data-del-pub="${idx}">삭제</button>
      </div>
    </div>
  `
    )
    .join("");
}

export function renderPublicationsTab(D) {
  const nextNum = D.publications.reduce((m, p) => Math.max(m, Number(p.num) || 0), 0) + 1;
  const ed = adminState.editingPubIdx >= 0 ? D.publications[adminState.editingPubIdx] : null;

  return `
    <div class="admin-card">
      <h2 class="admin-sec-title">${ed ? `논문 #${ed.num} 수정` : "새 논문 추가 (Add Publication)"}</h2>
      <div class="admin-form-grid cols-3">
        <label class="admin-field">
          <span>논문 번호 (#)</span>
          <input type="number" id="adm-pub-num" value="${esc(ed ? ed.num : nextNum)}">
        </label>
        <label class="admin-field">
          <span>출판 연도 (Year)</span>
          <input type="number" id="adm-pub-year" value="${esc(ed ? ed.year : new Date().getFullYear())}">
        </label>
        <label class="admin-field">
          <span>상태 (Status — 출판 완료 시 비움)</span>
          <input type="text" id="adm-pub-status" value="${esc(ed ? ed.status : "")}" placeholder="예: Accepted (출판 시 공란)">
        </label>
      </div>
      <div class="admin-form-grid">
        <label class="admin-field">
          <span>논문 제목 (Title)</span>
          <input type="text" id="adm-pub-title" value="${esc(ed ? ed.title : "")}" placeholder="논문 전체 제목 입력">
        </label>
        <label class="admin-field">
          <span>저자 목록 (Authors — 공동1저자 †, 교신저자 * 표기 그대로 입력)</span>
          <input type="text" id="adm-pub-authors" value="${esc(ed ? ed.authors : "")}" placeholder="예: Un Hwan Lee†, Joonhee Kang*">
        </label>
      </div>
      <div class="admin-form-grid cols-2">
        <label class="admin-field">
          <span>학술지 및 권·호 (Journal)</span>
          <input type="text" id="adm-pub-journal" value="${esc(ed ? ed.journal : "")}" placeholder="예: Advanced Energy Materials, 16, 2600123">
        </label>
        <label class="admin-field">
          <span>DOI / 논문 원문 링크 (선택)</span>
          <input type="url" id="adm-pub-link" value="${esc(ed ? ed.link : "")}" placeholder="https://doi.org/...">
        </label>
      </div>
      <div class="admin-row-actions">
        <button type="button" class="sim-btn" id="adm-pub-save-item">${ed ? "논문 수정 반영" : "+ 목록에 논문 추가"}</button>
        ${ed ? `<button type="button" class="sim-btn secondary" id="adm-pub-cancel-edit">수정 취소</button>` : ""}
      </div>
    </div>

    <div class="admin-card">
      <div class="admin-list-head">
        <h2 class="admin-sec-title" style="margin:0;">등록된 논문 목록 (총 ${D.publications.length}편)</h2>
        <input type="search" class="admin-search" id="adm-pub-search" value="${esc(adminState.pubFilter)}" placeholder="제목·저자·저널 검색...">
      </div>
      <div class="admin-item-list" id="adm-pub-list-container">
        ${renderPubListRowsHtml(D)}
      </div>
    </div>

    <div class="admin-card">
      <h2 class="admin-sec-title">저널 표지 갤러리 (Journal Covers · ${D.covers.length}건)</h2>
      <div class="admin-form-grid cols-3">
        <label class="admin-field">
          <span>학술지명</span>
          <input type="text" id="adm-cov-journal" placeholder="예: Advanced Energy Materials">
        </label>
        <label class="admin-field">
          <span>연도</span>
          <input type="text" id="adm-cov-year" value="${new Date().getFullYear()}">
        </label>
        <label class="admin-field">
          <span>표지 이미지 업로드</span>
          <input type="file" id="adm-cov-file" accept="image/*">
        </label>
      </div>
      <button type="button" class="sim-btn" id="adm-cov-add">+ 저널 표지 추가</button>
      <div class="admin-thumb-strip" style="margin-top:14px;">
        ${D.covers
          .map(
            (c, idx) => `
          <div class="admin-thumb-chip">
            <img src="${esc(resolvePreviewSrc(c.image))}" alt="${esc(c.journal)}">
            <div>
              <div style="font-weight:700;font-size:12px;">${esc(c.journal)}</div>
              <div style="font-size:11px;color:var(--ink-muted);">${esc(c.year)}</div>
            </div>
            <button type="button" class="filter-btn danger" data-del-cov="${idx}">&times;</button>
          </div>
        `
          )
          .join("")}
      </div>
    </div>
  `;
}

export function bindPublicationsTab(D, rerender) {
const savePubBtn = document.getElementById("adm-pub-save-item");
if (savePubBtn) {
  savePubBtn.addEventListener("click", () => {
    const rawLink = document.getElementById("adm-pub-link").value.trim();
    if (rawLink && !safeUrlInput(rawLink)) {
      setBanner("DOI / 논문 링크는 https:// 또는 http:// 주소만 허용됩니다.", "err");
      rerender();
      return;
    }
    const item = {
      num: Number(document.getElementById("adm-pub-num").value) || D.publications.length + 1,
      year: Number(document.getElementById("adm-pub-year").value) || new Date().getFullYear(),
      authors: document.getElementById("adm-pub-authors").value.trim(),
      title: document.getElementById("adm-pub-title").value.trim(),
      journal: document.getElementById("adm-pub-journal").value.trim(),
      status: document.getElementById("adm-pub-status").value.trim(),
      link: safeUrlInput(rawLink)
    };
    if (!item.title || !item.authors) {
      setBanner("논문 제목과 저자를 입력해 주세요.", "err");
      rerender();
      return;
    }
    if (adminState.editingPubIdx >= 0 && D.publications[adminState.editingPubIdx]) {
      D.publications[adminState.editingPubIdx] = item;
      adminState.editingPubIdx = -1;
      setBanner(`논문 #${item.num} 정보가 수정되었습니다. 우측 상단 '사이트에 저장·배포'를 눌러 반영하세요.`, "ok");
    } else {
      D.publications.unshift(item);
      adminState.editingPubIdx = -1;
      setBanner(`새 논문 #${item.num} 추가 완료! 우측 상단 '사이트에 저장·배포'를 눌러 반영하세요.`, "ok");
    }
    adminState.dirty = true;
    rerender();
  });
}

const cancelPubBtn = document.getElementById("adm-pub-cancel-edit");
if (cancelPubBtn) {
  cancelPubBtn.addEventListener("click", () => {
    adminState.editingPubIdx = -1;
    rerender();
  });
}

function bindPubListRowButtons() {
  const container = document.getElementById("adm-pub-list-container");
  if (!container) return;
  container.querySelectorAll("[data-edit-pub]").forEach((b) => {
    b.addEventListener("click", () => {
      adminState.editingPubIdx = Number(b.getAttribute("data-edit-pub"));
      window.scrollTo({ top: 120, behavior: "smooth" });
      rerender();
    });
  });
  container.querySelectorAll("[data-del-pub]").forEach((b) => {
    b.addEventListener("click", () => {
      const idx = Number(b.getAttribute("data-del-pub"));
      if (!D.publications[idx]) return;
      if (!confirm(`논문 #${D.publications[idx].num} 항목을 삭제하시겠습니까?`)) return;
      D.publications.splice(idx, 1);
      if (adminState.editingPubIdx === idx) adminState.editingPubIdx = -1;
      else if (adminState.editingPubIdx > idx) adminState.editingPubIdx -= 1;
      adminState.dirty = true;
      rerender();
    });
  });
}

const pubSearch = document.getElementById("adm-pub-search");
if (pubSearch) {
  pubSearch.addEventListener("input", (e) => {
    adminState.pubFilter = e.target.value;
    const container = document.getElementById("adm-pub-list-container");
    if (container) {
      container.innerHTML = renderPubListRowsHtml(D);
      bindPubListRowButtons();
    }
  });
}
bindPubListRowButtons();

const addCovBtn = document.getElementById("adm-cov-add");
if (addCovBtn) {
  addCovBtn.addEventListener("click", async () => {
    if (adminState.compressing) return;
    const j = document.getElementById("adm-cov-journal").value.trim();
    const y = document.getElementById("adm-cov-year").value.trim();
    const fInput = document.getElementById("adm-cov-file");
    if (!j || !fInput.files.length) {
      setBanner("학술지명과 표지 이미지 파일을 선택해 주세요.", "err");
      rerender();
      return;
    }
    let up;
    adminState.compressing = true;
    try {
      up = await compressImageFile(fInput.files[0], 1200, 0.9);
    } catch (err) {
      setBanner(`이미지 처리 실패: ${(err && err.message) || err}`, "err");
      rerender();
      return;
    } finally {
      adminState.compressing = false;
    }
    adminState.pendingUploads[up.targetPath] = up;
    D.covers.unshift({ journal: j, year: y, image: up.targetPath });
    adminState.dirty = true;
    setBanner("저널 표지가 추가되었습니다. '사이트에 저장·배포'를 눌러 업로드하세요.", "ok");
    rerender();
  });
}

document.querySelectorAll("[data-del-cov]").forEach((b) => {
  b.addEventListener("click", () => {
    D.covers.splice(Number(b.getAttribute("data-del-cov")), 1);
    adminState.dirty = true;
    rerender();
  });
}
);
}

export const publicationsTab = {
  id: "publications",
  files: ["content/publications.json"],
  getLabel: (D) => `논문 (${(D.publications || []).length})`,
  render: (D) => renderPublicationsTab(D),
  bind: (D, rerender) => bindPublicationsTab(D, rerender)
};
