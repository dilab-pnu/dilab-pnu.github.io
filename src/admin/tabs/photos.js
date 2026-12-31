// Admin Studio Tab: Photo Gallery (content/photos.json).

import { adminState, setBanner, esc, resolvePreviewSrc } from "../store.js";
import { compressImageFile } from "../media.js";

export function renderPhotosTab(D) {
  const totalCount = D.photos.reduce(
    (sum, ph) => sum + (Array.isArray(ph.images) && ph.images.length ? ph.images.length : 1),
    0
  );
  return `
    <div class="admin-card">
      <h2 class="admin-sec-title">새 행사·갤러리 사진 업로드 (여러 장 선택 가능)</h2>
      <div class="admin-form-grid cols-4">
        <label class="admin-field">
          <span>연도 (Year)</span>
          <input type="number" id="adm-ph-year" value="${new Date().getFullYear()}">
        </label>
        <label class="admin-field">
          <span>행사 제목</span>
          <input type="text" id="adm-ph-title" placeholder="예: 2026 추계 학술대회 단체사진">
        </label>
        <label class="admin-field">
          <span>날짜</span>
          <input type="text" id="adm-ph-date" placeholder="예: 2026.11.28">
        </label>
        <label class="admin-field">
          <span>사진 파일 선택 (다중 선택)</span>
          <input type="file" id="adm-ph-file" accept="image/*" multiple>
        </label>
      </div>
      <button type="button" class="sim-btn" id="adm-ph-add">+ 갤러리에 사진 추가</button>
    </div>

    <div class="admin-card">
      <h2 class="admin-sec-title">등록된 갤러리 행사 (${D.photos.length}개 행사 · 총 ${totalCount}장)</h2>
      <div class="admin-item-list">
        ${D.photos
          .map((ph, idx) => {
            const cnt = Array.isArray(ph.images) && ph.images.length ? ph.images.length : 1;
            return `
          <div class="admin-list-row">
            <div class="admin-list-main" style="display:flex;align-items:center;gap:12px;">
              <img src="${esc(resolvePreviewSrc(ph.image))}" alt="" style="width:56px;height:40px;object-fit:cover;border-radius:4px;border:1px solid var(--border);">
              <div>
                <strong>[${esc(ph.year)}] ${esc(ph.title)}</strong>
                <div class="admin-list-sub">${esc(ph.date)} · 사진 ${cnt}장</div>
              </div>
            </div>
            <div class="admin-mini-btns">
              <button type="button" class="filter-btn danger" data-del-ph="${idx}">삭제</button>
            </div>
          </div>
        `;
          })
          .join("")}
      </div>
    </div>
  `;
}

export function bindPhotosTab(D, rerender) {
const addPhBtn = document.getElementById("adm-ph-add");
if (addPhBtn) {
  addPhBtn.addEventListener("click", async () => {
    if (adminState.compressing) return;
    const year = Number(document.getElementById("adm-ph-year").value) || new Date().getFullYear();
    const title = document.getElementById("adm-ph-title").value.trim();
    const date = document.getElementById("adm-ph-date").value.trim();
    const fInput = document.getElementById("adm-ph-file");
    if (!title || !fInput.files.length) {
      setBanner("행사 제목과 사진 파일을 모두 입력해 주세요.", "err");
      rerender();
      return;
    }
    const uploadedPhotos = [];
    adminState.compressing = true;
    try {
      for (let i = 0; i < fInput.files.length; i++) {
        uploadedPhotos.push(await compressImageFile(fInput.files[i], 1440, 0.86));
      }
    } catch (err) {
      setBanner(`이미지 처리 실패: ${(err && err.message) || err}`, "err");
      rerender();
      return;
    } finally {
      adminState.compressing = false;
    }
    const imgPaths = [];
    for (const up of uploadedPhotos) {
      adminState.pendingUploads[up.targetPath] = up;
      imgPaths.push(up.targetPath);
    }
    D.photos.unshift({ year, title, date, image: imgPaths[0], images: imgPaths });
    adminState.dirty = true;
    setBanner(`행사 사진 ${imgPaths.length}장이 갤러리에 추가되었습니다! '사이트에 저장·배포'를 눌러 업로드하세요.`, "ok");
    rerender();
  });
}

document.querySelectorAll("[data-del-ph]").forEach((b) => {
  b.addEventListener("click", () => {
    D.photos.splice(Number(b.getAttribute("data-del-ph")), 1);
    adminState.dirty = true;
    rerender();
  });
});
}

export const photosTab = {
  id: "photos",
  files: ["content/photos.json"],
  getLabel: (D) => `갤러리 (${(D.photos || []).length})`,
  render: (D) => renderPhotosTab(D),
  bind: (D, rerender) => bindPhotosTab(D, rerender)
};
