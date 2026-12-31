// Admin Studio Tab: News, Awards & Projects (content/news.json).

import { adminState, setBanner, esc, safeUrlInput, makeUniqueNewsId } from "../store.js";
import { compressImageFile } from "../media.js";

export function renderNewsTab(D) {
  const ed = adminState.editingNewsIdx >= 0 ? D.news[adminState.editingNewsIdx] : null;
  return `
    <div class="admin-card">
      <h2 class="admin-sec-title">${ed ? "뉴스·수상·과제 수정" : "새 뉴스·수상·과제 등록"}</h2>
      <div class="admin-form-grid cols-3">
        <label class="admin-field">
          <span>분류 (Category)</span>
          <select id="adm-news-cat">
            <option value="award" ${ed && ed.category === "award" ? "selected" : ""}>수상 · 학술성과 (award)</option>
            <option value="grant" ${ed && ed.category === "grant" ? "selected" : ""}>연구과제 수주 (grant)</option>
          </select>
        </label>
        <label class="admin-field">
          <span>수여 / 지원 기관</span>
          <input type="text" id="adm-news-agency" value="${esc(ed ? ed.agency : "")}" placeholder="예: 대한금속·재료학회 / 과학기술정보통신부">
        </label>
        <label class="admin-field">
          <span>날짜 / 기간</span>
          <input type="text" id="adm-news-date" value="${esc(ed ? ed.date : "")}" placeholder="예: 2026.11.28">
        </label>
      </div>
      <div class="admin-form-grid">
        <label class="admin-field">
          <span>제목 (Title · 국문)</span>
          <input type="text" id="adm-news-title" value="${esc(ed ? ed.title : "")}" placeholder="소식 제목 입력">
        </label>
        <label class="admin-field">
          <span>상세 내용 (Description · 국문)</span>
          <textarea id="adm-news-desc" rows="3" placeholder="수상자 및 상세 소식 설명">${esc(ed ? ed.desc : "")}</textarea>
        </label>
      </div>
      <div class="admin-form-grid cols-2">
        <label class="admin-field">
          <span>영문 제목 (Title EN · 선택)</span>
          <input type="text" id="adm-news-title-en" value="${esc(ed ? ed.titleEn : "")}" placeholder="English title (preserved if left blank on edit)">
        </label>
        <label class="admin-field">
          <span>영문 기관명 (Agency EN · 선택)</span>
          <input type="text" id="adm-news-agency-en" value="${esc(ed ? ed.agencyEn : "")}" placeholder="English agency name">
        </label>
      </div>
      <div class="admin-form-grid cols-2">
        <label class="admin-field">
          <span>영문 요약 (Description EN · 선택)</span>
          <input type="text" id="adm-news-desc-en" value="${esc(ed ? ed.descEn : "")}" placeholder="English summary">
        </label>
        <label class="admin-field">
          <span>수상·관련 멤버 이름 (쉼표 구분 · 프로필 자동 연동)</span>
          <input type="text" id="adm-news-recipients" value="${esc(ed && Array.isArray(ed.recipients) ? ed.recipients.join(", ") : "")}" placeholder="예: 손무근, 이성호">
        </label>
      </div>
      <div class="admin-form-grid cols-2">
        <label class="admin-field">
          <span>첨부 사진 업로드 (여러 장 선택 가능)</span>
          <input type="file" id="adm-news-files" accept="image/*" multiple>
        </label>
        <label class="admin-field">
          <span>외부 기사 링크 (선택 — '라벨|URL' 형식, 쉼표 구분)</span>
          <input type="text" id="adm-news-links" value="${esc(
            ed && ed.links ? ed.links.map((l) => `${l.label}|${l.url}`).join(", ") : ""
          )}" placeholder="예: 연합뉴스|https://..., YouTube|https://...">
        </label>
      </div>
      <div class="admin-row-actions">
        <button type="button" class="sim-btn" id="adm-news-save">${ed ? "뉴스 수정 반영" : "+ 새 뉴스 등록"}</button>
        ${ed ? `<button type="button" class="sim-btn secondary" id="adm-news-cancel">수정 취소</button>` : ""}
      </div>
    </div>

    <div class="admin-card">
      <h2 class="admin-sec-title">등록된 뉴스·수상·과제 (${D.news.length}건)</h2>
      <div class="admin-item-list">
        ${D.news
          .map(
            (n, idx) => `
          <div class="admin-list-row">
            <div class="admin-list-main">
              <span class="admin-pill ${n.category === "grant" ? "grant" : "award"}">${n.category === "grant" ? "과제" : "수상"}</span>
              <strong>${esc(n.title)}</strong>
              <div class="admin-list-sub">${esc(n.date)} · ${esc(n.agency)} · 사진 ${(n.images || []).length}장</div>
            </div>
            <div class="admin-mini-btns">
              <button type="button" class="filter-btn" data-edit-news="${idx}">수정</button>
              <button type="button" class="filter-btn danger" data-del-news="${idx}">삭제</button>
            </div>
          </div>
        `
          )
          .join("")}
      </div>
    </div>
  `;
}

export function bindNewsTab(D, rerender) {
const saveNewsBtn = document.getElementById("adm-news-save");
if (saveNewsBtn) {
  saveNewsBtn.addEventListener("click", async () => {
    if (adminState.compressing) return;
    const targetIdx = adminState.editingNewsIdx;
    const title = document.getElementById("adm-news-title").value.trim();
    const agency = document.getElementById("adm-news-agency").value.trim();
    const category = document.getElementById("adm-news-cat").value;
    const date = document.getElementById("adm-news-date").value.trim();
    const desc = document.getElementById("adm-news-desc").value.trim();
    const titleEn = (document.getElementById("adm-news-title-en")?.value || "").trim();
    const agencyEn = (document.getElementById("adm-news-agency-en")?.value || "").trim();
    const descEn = (document.getElementById("adm-news-desc-en")?.value || "").trim();
    const recRaw = (document.getElementById("adm-news-recipients")?.value || "").trim();
    const rawLinks = document.getElementById("adm-news-links").value.trim();
    const fInput = document.getElementById("adm-news-files");

    if (!title) {
      setBanner("뉴스 제목을 입력해 주세요.", "err");
      rerender();
      return;
    }

    const links = rawLinks
      ? rawLinks
          .split(",")
          .map((s) => s.trim().split("|"))
          .filter((p) => p.length >= 2 && safeUrlInput(p[1]))
          .map(([label, url]) => ({ label: label.trim(), url: safeUrlInput(url) }))
      : [];

    const prevItem = targetIdx >= 0 && D.news[targetIdx] ? D.news[targetIdx] : null;
    const existingImgs = prevItem ? (prevItem.images || []).slice() : [];
    if (fInput && fInput.files.length > 0) {
      const uploadedBatch = [];
      adminState.compressing = true;
      try {
        for (let i = 0; i < fInput.files.length; i++) {
          uploadedBatch.push(await compressImageFile(fInput.files[i], 1500, 0.88));
        }
      } catch (err) {
        setBanner(`이미지 처리 실패: ${(err && err.message) || err}`, "err");
        rerender();
        return;
      } finally {
        adminState.compressing = false;
      }
      for (const up of uploadedBatch) {
        adminState.pendingUploads[up.targetPath] = up;
        existingImgs.push(up.targetPath);
      }
    }

    const item = Object.assign({}, prevItem || {}, {
      id: (prevItem && prevItem.id) || makeUniqueNewsId(date, title, D),
      title,
      agency,
      category,
      date,
      desc,
      images: existingImgs,
      links
    });
    if (titleEn) item.titleEn = titleEn;
    if (agencyEn) item.agencyEn = agencyEn;
    if (descEn) item.descEn = descEn;
    if (recRaw) {
      item.recipients = recRaw.split(",").map((s) => s.trim()).filter(Boolean);
    } else if (prevItem && !recRaw) {
      delete item.recipients;
    }

    if (prevItem) {
      D.news[targetIdx] = item;
      adminState.editingNewsIdx = -1;
      setBanner("뉴스 항목이 수정되었습니다 (영문·수상 연동 필드 유지).", "ok");
    } else {
      D.news.unshift(item);
      setBanner("새 뉴스가 등록되었습니다! '사이트에 저장·배포'를 눌러 반영하세요.", "ok");
    }
    adminState.dirty = true;
    rerender();
  });
}

const cancelNewsBtn = document.getElementById("adm-news-cancel");
if (cancelNewsBtn) {
  cancelNewsBtn.addEventListener("click", () => {
    adminState.editingNewsIdx = -1;
    rerender();
  });
}

document.querySelectorAll("[data-edit-news]").forEach((b) => {
  b.addEventListener("click", () => {
    adminState.editingNewsIdx = Number(b.getAttribute("data-edit-news"));
    window.scrollTo({ top: 120, behavior: "smooth" });
    rerender();
  });
});

document.querySelectorAll("[data-del-news]").forEach((b) => {
  b.addEventListener("click", () => {
    const idx = Number(b.getAttribute("data-del-news"));
    if (!D.news[idx]) return;
    if (!confirm(`'${D.news[idx].title}' 항목을 삭제하시겠습니까?`)) return;
    D.news.splice(idx, 1);
    if (adminState.editingNewsIdx === idx) adminState.editingNewsIdx = -1;
    else if (adminState.editingNewsIdx > idx) adminState.editingNewsIdx -= 1;
    adminState.dirty = true;
    rerender();
  });
});
}

export const newsTab = {
  id: "news",
  files: ["content/news.json"],
  getLabel: (D) => `뉴스·수상·과제 (${(D.news || []).length})`,
  render: (D) => renderNewsTab(D),
  bind: (D, rerender) => bindNewsTab(D, rerender)
};
