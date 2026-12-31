// Admin Studio Tab: Active Members & Alumni (content/people.json).

import {
  getAdminConfig,
  METALAB_BOOTH_OPTIONS,
  KNOWN_METALAB_BOOTH_SET,
  SAFE_FACE_UV_RE,
  adminState,
  setBanner,
  esc,
  safeUrlInput,
  normRosterKo,
  makeUniqueMemberId,
  inferGraduateDegree,
  resolvePreviewSrc,
  getEditingMemberRef
} from "../store.js";
import { makeUploadPath, compressImageFile } from "../media.js";

export function renderMembersTab(D) {
  const edRef = getEditingMemberRef(D);
  const ed = edRef ? edRef.member : null;
  const edGi = edRef ? edRef.gi : 0;
  const curPhoto = ed && !adminState.memberPhotoRemoved ? ed.photo || "" : "";
  const curKwKo = ed && Array.isArray(ed.keywordsKo) ? ed.keywordsKo.join(", ") : "";
  const curKwEn = ed && Array.isArray(ed.keywordsEn) ? ed.keywordsEn.join(", ") : "";
  const curEduKo = ed && Array.isArray(ed.educationKo) ? ed.educationKo.join("\n") : "";
  const curEduEn = ed && Array.isArray(ed.educationEn) ? ed.educationEn.join("\n") : "";
  const curCarKo = ed && Array.isArray(ed.careerKo) ? ed.careerKo.join("\n") : "";
  const curCarEn = ed && Array.isArray(ed.careerEn) ? ed.careerEn.join("\n") : "";
  const curAliases = ed && Array.isArray(ed.aliases) ? ed.aliases.join(", ") : "";
  const curEmail = ed ? ed.email || "" : "";
  const curLinks =
    ed && Array.isArray(ed.links) ? ed.links.map((l) => `${l.label}|${l.url}`).join(", ") : "";
  const hasExtraFields = Boolean(curCarKo || curCarEn || curEmail || curLinks || (ed && Array.isArray(ed.aliases) && ed.aliases.length > 0));

  const edAlum =
    adminState.editingAlumIdx >= 0 && D.alumni[adminState.editingAlumIdx]
      ? D.alumni[adminState.editingAlumIdx]
      : null;
  if (adminState.editingAlumIdx >= 0 && !edAlum) {
    adminState.editingAlumIdx = -1;
  }

  return `
    <div class="admin-card" style="padding:14px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:#f8fafc;">
      <div style="font-size:13.5px;color:var(--ink-secondary);">
        <strong>${getAdminConfig().ORG_NAME} 조직원 전체 편집 가능</strong> · 멤버 이름·소속 과정·사진·연구 키워드·학력·이력·이메일·링크·졸업생 정보를 모두 수정할 수 있습니다. (지도교수 프로필은 별도 메뉴)
      </div>
      <button type="button" class="filter-btn" id="adm-goto-pi-btn">교수님(PI) 프로필 편집 &rarr;</button>
    </div>

    <div class="admin-card ${ed ? "admin-card-editing" : ""}" id="adm-mem-editor-card">
      <div class="admin-cms-box-head" style="margin-bottom:14px;">
        <h2 class="admin-sec-title" style="margin:0;">
          ${
            ed
              ? `<span class="admin-edit-badge">편집 중</span> 연구원 프로필 수정 — ${esc(ed.nameKo || ed.name)} (${esc(ed.name || "")})`
              : "새 연구원 추가 (Add Active Researcher)"
          }
        </h2>
        ${ed ? `<button type="button" class="filter-btn" id="adm-mem-cancel-top">편집 취소</button>` : ""}
      </div>

      <div class="admin-form-grid cols-3">
        <label class="admin-field">
          <span>소속 과정 그룹 (그룹 이동 가능)</span>
          <select id="adm-mem-group">
            ${D.memberGroups
              .map(
                (g, gi) =>
                  `<option value="${gi}" ${edGi === gi ? "selected" : ""}>${esc(g.titleKo)} (${esc(g.titleEn)})</option>`
              )
              .join("")}
          </select>
        </label>
        <label class="admin-field">
          <span>한글 이름 *</span>
          <input type="text" id="adm-mem-name-ko" value="${esc(ed ? ed.nameKo || "" : "")}" placeholder="예: 홍길동 또는 신가흔 (Lab Head)">
        </label>
        <label class="admin-field">
          <span>영문 이름 *</span>
          <input type="text" id="adm-mem-name-en" value="${esc(ed ? ed.name || "" : "")}" placeholder="예: Gildong Hong">
        </label>
      </div>

      <div class="admin-form-grid cols-2">
        <label class="admin-field">
          <span>한글 과정·학과 설명</span>
          <input type="text" id="adm-mem-role-ko" value="${esc(ed ? ed.roleKo || "" : "")}" placeholder="예: 석사과정, 나노융합기술학과">
        </label>
        <label class="admin-field">
          <span>영문 과정·학과 설명</span>
          <input type="text" id="adm-mem-role-en" value="${esc(ed ? ed.role || "" : "")}" placeholder="예: M.S. Student, Dept. of Nano Fusion Technology">
        </label>
      </div>

      <div class="admin-form-grid cols-2" style="align-items:end;">
        <label class="admin-field">
          <span>프로필 사진 업로드 (${ed ? "교체 시 선택" : "선택"} · 3D 아바타 얼굴 자동 인식)</span>
          <input type="file" id="adm-mem-file" accept="image/*">
        </label>
        <label class="admin-field">
          <span>프로필 사진 경로 (직접 수정 또는 업로드 시 자동 반영)</span>
          <input type="text" id="adm-mem-photo-path" value="${esc(curPhoto)}" placeholder="assets/members_01.webp">
        </label>
      </div>

      ${
        curPhoto
          ? `<div class="admin-member-photo-bar">
              <img src="${esc(resolvePreviewSrc(curPhoto))}" alt="" style="width:46px;height:56px;object-fit:cover;border-radius:6px;border:1px solid var(--border);flex-shrink:0;">
              <div style="flex:1;min-width:0;">
                <div style="font-weight:600;font-size:13px;color:var(--navy);">현재 프로필 사진</div>
                <div class="mono" style="font-size:11.5px;color:var(--ink-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(curPhoto)}</div>
              </div>
              <button type="button" class="filter-btn danger" id="adm-mem-photo-clear">사진 제거</button>
            </div>`
          : ""
      }
      <div id="adm-mem-face-preview" style="display:none;align-items:center;gap:14px;margin:0 0 12px;padding:10px 14px;border-radius:8px;border:1px solid #bfdbfe;background:#eff6ff;"></div>

      <div class="admin-form-grid cols-2">
        <label class="admin-field">
          <span>연구 키워드 (국문 · 쉼표로 구분)</span>
          <input type="text" id="adm-mem-kw-ko" value="${esc(curKwKo)}" placeholder="예: 전산재료과학, 범용 MLIP, 고체전해질">
        </label>
        <label class="admin-field">
          <span>연구 키워드 (영문 · 쉼표로 구분)</span>
          <input type="text" id="adm-mem-kw-en" value="${esc(curKwEn)}" placeholder="예: DFT, MLIP, Solid Electrolyte">
        </label>
      </div>

      <div class="admin-form-grid cols-2">
        <label class="admin-field">
          <span>학력·이력 (국문 · 한 줄에 하나씩)</span>
          <textarea id="adm-mem-edu-ko" rows="3" placeholder="예: 부산대학교 나노융합기술학과 석박사통합과정">${esc(curEduKo)}</textarea>
        </label>
        <label class="admin-field">
          <span>학력·이력 (영문 · 한 줄에 하나씩)</span>
          <textarea id="adm-mem-edu-en" rows="3" placeholder="예: Integrated M.S./Ph.D. Student, Dept. of Nano Fusion Technology, PNU">${esc(curEduEn)}</textarea>
        </label>
      </div>

      <details class="admin-help-box" style="margin-top:0;margin-bottom:14px;" ${hasExtraFields ? "open" : ""}>
        <summary>추가 프로필 항목 (논문 저자 별칭 · 이메일 · 외부 링크 · 주요 경력)</summary>
        <div class="admin-form-grid cols-3" style="margin-top:12px;">
          <label class="admin-field">
            <span>논문 저자 매칭 별칭 (영문 · 쉼표 구분)</span>
            <input type="text" id="adm-mem-aliases" value="${esc(curAliases)}" placeholder="예: Hyeon Ji Shin, Hyeonji Shin">
          </label>
          <label class="admin-field">
            <span>이메일 (선택 · 프로필 모달 노출)</span>
            <input type="email" id="adm-mem-email" value="${esc(curEmail)}" placeholder="예: member@pusan.ac.kr">
          </label>
          <label class="admin-field">
            <span>외부 링크 (선택 · '라벨|URL', 쉼표 구분)</span>
            <input type="text" id="adm-mem-links" value="${esc(curLinks)}" placeholder="예: GitHub|https://github.com/..., Scholar|https://...">
          </label>
        </div>
        <div class="admin-form-grid cols-2" style="margin-bottom:10px;">
          <label class="admin-field">
            <span>주요 경력 (국문 · 한 줄에 하나씩, 선택)</span>
            <textarea id="adm-mem-car-ko" rows="2" placeholder="예: 2025 – 현재 · 연구실 인턴 / 학연연구원">${esc(curCarKo)}</textarea>
          </label>
          <label class="admin-field">
            <span>주요 경력 (영문 · 한 줄에 하나씩, 선택)</span>
            <textarea id="adm-mem-car-en" rows="2" placeholder="예: 2025 – Present · Research Assistant, DI Lab">${esc(curCarEn)}</textarea>
          </label>
        </div>
        <div class="admin-form-grid cols-2" style="margin-bottom:10px;align-items:start;">
          <div class="admin-field">
            <span>MetaLab 담당 연구부스 (3D 부스 편집 권한)</span>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">
              ${(() => {
                const knownIds = new Set(METALAB_BOOTH_OPTIONS.map((b) => b.id));
                const extraBooths = (ed && Array.isArray(ed.boothIds) ? ed.boothIds : [])
                  .filter((bid) => bid && !knownIds.has(bid))
                  .map((bid) => ({ id: bid, label: `${bid} (커스텀)` }));
                return METALAB_BOOTH_OPTIONS.concat(extraBooths)
                  .map((b) => {
                    const checked = ed && Array.isArray(ed.boothIds) && ed.boothIds.includes(b.id);
                    return `<label style="display:inline-flex;align-items:center;gap:4px;font-size:12.5px;color:var(--ink-secondary);cursor:pointer;">
                      <input type="checkbox" name="adm-mem-booth" value="${esc(b.id)}" ${checked ? "checked" : ""}>
                      <span>${esc(b.label)}</span>
                    </label>`;
                  })
                  .join("");
              })()}
            </div>
          </div>
          <label class="admin-field" style="flex-direction:row;align-items:center;gap:8px;margin-top:22px;cursor:pointer;">
            <input type="checkbox" id="adm-mem-active" ${!ed || ed.active !== false ? "checked" : ""}>
            <span>3D 로스터 · YHIH 멤버 연동 활성화 (active)</span>
          </label>
        </div>
        <div class="admin-form-grid cols-1" style="margin-bottom:0;">
          <label class="admin-field">
            <span>3D 얼굴 UV 경로 (faceUv · 사진 업로드 시 자동 생성, 직접 지정 가능)</span>
            <input type="text" id="adm-mem-faceuv-path" value="${esc(ed && !adminState.memberPhotoRemoved ? ed.faceUv || "" : "")}" placeholder="assets/face_uv_01.jpg">
          </label>
        </div>
      </details>

      <div class="admin-row-actions">
        <button type="button" class="sim-btn" id="adm-mem-save">${ed ? "프로필 수정 반영" : "+ 연구원 추가"}</button>
        ${ed ? `<button type="button" class="sim-btn secondary" id="adm-mem-cancel-edit">수정 취소</button>` : ""}
      </div>
    </div>

    <div class="admin-card">
      <h2 class="admin-sec-title">현재 재학생 구성원 관리</h2>
      ${D.memberGroups
        .map(
          (g, gi) => `
        <div style="margin-bottom:18px;">
          <div style="font-weight:700;color:var(--navy);margin-bottom:8px;">${esc(g.titleKo)} · ${esc(g.titleEn)} (${g.members.length}명)</div>
          <div class="admin-item-list">
            ${g.members
              .map((m, mi) => {
                const isEditingRow = Boolean(edRef && edRef.gi === gi && edRef.mi === mi);
                return `
              <div class="admin-list-row ${isEditingRow ? "is-editing" : ""}">
                <div class="admin-list-main" style="display:flex;align-items:center;gap:12px;">
                  ${
                    m.photo
                      ? `<img src="${esc(resolvePreviewSrc(m.photo))}" alt="" style="width:38px;height:46px;object-fit:cover;border-radius:4px;border:1px solid var(--border);">`
                      : `<div style="width:38px;height:46px;border-radius:4px;background:var(--bg-muted);display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--ink-muted);">No Img</div>`
                  }
                  <div>
                    <strong>${esc(m.nameKo)} (${esc(m.name)})</strong> ${isEditingRow ? `<span class="admin-edit-badge">편집 중</span>` : ""}
                    <div class="admin-list-sub">${esc(m.roleKo || m.role)}</div>
                    ${
                      (m.keywordsKo || m.keywordsEn || []).length
                        ? `<div class="admin-list-sub" style="color:var(--accent);font-size:11.5px;margin-top:2px;">${esc((m.keywordsKo || m.keywordsEn).join(" · "))}</div>`
                        : ""
                    }
                    ${
                      m.email
                        ? `<div class="admin-list-sub mono" style="font-size:11px;">${esc(m.email)}</div>`
                        : ""
                    }
                  </div>
                </div>
                <div class="admin-mini-btns">
                  ${mi > 0 ? `<button type="button" class="filter-btn" data-move-mem="${gi},${mi},-1" title="위로 이동">↑</button>` : ""}
                  ${mi < g.members.length - 1 ? `<button type="button" class="filter-btn" data-move-mem="${gi},${mi},1" title="아래로 이동">↓</button>` : ""}
                  <button type="button" class="filter-btn" data-edit-mem="${gi},${mi}" title="이름·과정·사진·키워드·학력·이력 전체 편집">프로필 편집</button>
                  <button type="button" class="filter-btn" data-grad-mem="${gi},${mi}" title="졸업생(Alumni) 명단으로 이동">졸업 전환</button>
                  <button type="button" class="filter-btn danger" data-del-mem="${gi},${mi}">삭제</button>
                </div>
              </div>
            `;
              })
              .join("")}
          </div>
        </div>
      `
        )
        .join("")}
    </div>

    <div class="admin-card ${edAlum ? "admin-card-editing" : ""}" id="adm-alum-editor-card">
      <div class="admin-cms-box-head" style="margin-bottom:14px;">
        <h2 class="admin-sec-title" style="margin:0;">
          ${
            edAlum
              ? `<span class="admin-edit-badge">편집 중</span> 졸업생 정보 수정 — ${esc(edAlum.nameKo || edAlum.name)}`
              : `졸업생 (Alumni · ${D.alumni.length}명)`
          }
        </h2>
        ${edAlum ? `<button type="button" class="filter-btn" id="adm-alum-cancel-top">수정 취소</button>` : ""}
      </div>
      <div class="admin-form-grid cols-3">
        <label class="admin-field">
          <span>한글 성함 *</span>
          <input type="text" id="adm-alum-ko" value="${esc(edAlum ? edAlum.nameKo || "" : "")}" placeholder="예: 김부산">
        </label>
        <label class="admin-field">
          <span>영문 성함 *</span>
          <input type="text" id="adm-alum-en" value="${esc(edAlum ? edAlum.name || "" : "")}" placeholder="예: Busan Kim">
        </label>
        <label class="admin-field">
          <span>졸업 학위 (영문 · M.S. / Ph.D. / B.S.)</span>
          <input type="text" id="adm-alum-deg" value="${esc(edAlum ? edAlum.degree || "M.S." : "M.S.")}" placeholder="M.S.">
        </label>
      </div>
      <div class="admin-form-grid cols-3">
        <label class="admin-field">
          <span>졸업 학위 (국문 · 비우면 자동 입력)</span>
          <input type="text" id="adm-alum-deg-ko" value="${esc(edAlum ? edAlum.degreeKo || "" : "")}" placeholder="예: 석사 / 박사 / 학사">
        </label>
        <label class="admin-field">
          <span>현 소속 (국문)</span>
          <input type="text" id="adm-alum-pos-ko" value="${esc(edAlum ? edAlum.positionKo || "" : "")}" placeholder="예: 삼성SDI">
        </label>
        <label class="admin-field">
          <span>현 소속 (영문 · 비우면 국문과 동일)</span>
          <input type="text" id="adm-alum-pos-en" value="${esc(edAlum ? edAlum.position || "" : "")}" placeholder="예: Samsung SDI">
        </label>
      </div>
      <div class="admin-row-actions">
        <button type="button" class="sim-btn" id="adm-alum-save">${edAlum ? "졸업생 수정 반영" : "+ 졸업생 추가"}</button>
        ${edAlum ? `<button type="button" class="sim-btn secondary" id="adm-alum-cancel">수정 취소</button>` : ""}
      </div>

      <div class="admin-item-list" style="margin-top:14px;">
        ${D.alumni
          .map(
            (a, idx) => `
          <div class="admin-list-row ${adminState.editingAlumIdx === idx ? "is-editing" : ""}">
            <div class="admin-list-main">
              <strong>${esc(a.nameKo)} (${esc(a.name)})</strong> · ${esc(a.degreeKo || a.degree)} (${esc(a.degree)}) — <span>${esc(a.positionKo)} (${esc(a.position)})</span>
            </div>
            <div class="admin-mini-btns">
              ${idx > 0 ? `<button type="button" class="filter-btn" data-move-alum="${idx},-1" title="위로 이동">↑</button>` : ""}
              ${idx < D.alumni.length - 1 ? `<button type="button" class="filter-btn" data-move-alum="${idx},1" title="아래로 이동">↓</button>` : ""}
              <button type="button" class="filter-btn" data-edit-alum="${idx}">수정</button>
              <button type="button" class="filter-btn danger" data-del-alum="${idx}">삭제</button>
            </div>
          </div>
        `
          )
          .join("")}
      </div>
    </div>
  `;
}

export function bindMembersTab(D, rerender) {
const gotoPiBtn = document.getElementById("adm-goto-pi-btn");
if (gotoPiBtn) {
  gotoPiBtn.addEventListener("click", () => {
    adminState.tab = "site";
    adminState.siteSubTab = "pi";
    window.scrollTo({ top: 80, behavior: "smooth" });
    rerender();
  });
}

const memPhotoClearBtn = document.getElementById("adm-mem-photo-clear");
if (memPhotoClearBtn) {
  memPhotoClearBtn.addEventListener("click", () => {
    adminState.memberPhotoRemoved = true;
    const pathEl = document.getElementById("adm-mem-photo-path");
    if (pathEl) pathEl.value = "";
    rerender();
  });
}

const memFileInput = document.getElementById("adm-mem-file");
const memFacePreview = document.getElementById("adm-mem-face-preview");
if (memFileInput && memFacePreview) {
  memFileInput.addEventListener("change", async () => {
    const f = memFileInput.files && memFileInput.files[0];
    memFileInput._cachedBake = null;
    if (!f) {
      memFacePreview.style.display = "none";
      memFacePreview.innerHTML = "";
      return;
    }
    adminState.memberPhotoRemoved = false;
    if (window.DILabFaceCrop && typeof window.DILabFaceCrop.detectAndBakeFromFile === "function") {
      memFacePreview.style.display = "flex";
      memFacePreview.innerHTML = `<span style="font-size:13px;color:var(--ink-secondary);">얼굴 부위를 자동 인식하고 크롭하는 중...</span>`;
      try {
        const baked = await window.DILabFaceCrop.detectAndBakeFromFile(f);
        memFileInput._cachedBake = { file: f, baked };
        const prevCv = document.createElement("canvas");
        prevCv.width = 128;
        prevCv.height = 128;
        const prevCtx = prevCv.getContext("2d");
        prevCtx.drawImage(baked.canvas, 152, 24, 208, 208, 0, 0, 128, 128);
        const circleUrl = prevCv.toDataURL("image/jpeg", 0.9);
        const methodLabel =
          baked.faceBox && baked.faceBox.method === "native"
            ? "AI 얼굴 인식"
            : baked.faceBox && baked.faceBox.method === "skin"
            ? "스마트 얼굴 영역 인식"
            : "인물 상단 중앙 정렬";
        memFacePreview.innerHTML = `
          <img src="${circleUrl}" alt="Face Preview" style="width:60px;height:60px;border-radius:50%;object-fit:cover;border:2px solid #0284c7;background:#fff;flex-shrink:0;">
          <div>
            <div style="font-weight:700;font-size:13px;color:#0f2942;">✓ 3D 캐릭터 얼굴 자동 인식·크롭 완료 (${esc(methodLabel)})</div>
            <div style="font-size:12px;color:var(--ink-secondary);margin-top:2px;">저장하면 프로필 사진과 가상 연구실 아바타 얼굴이 함께 반영됩니다.</div>
          </div>
        `;
      } catch (_) {
        memFacePreview.style.display = "none";
      }
    }
  });
}

const cancelMemEdit = () => {
  adminState.editingMem = null;
  adminState.memberPhotoRemoved = false;
  rerender();
};
const cancelMemBtn = document.getElementById("adm-mem-cancel-edit");
if (cancelMemBtn) cancelMemBtn.addEventListener("click", cancelMemEdit);
const cancelMemTopBtn = document.getElementById("adm-mem-cancel-top");
if (cancelMemTopBtn) cancelMemTopBtn.addEventListener("click", cancelMemEdit);

const saveMemBtn = document.getElementById("adm-mem-save");
if (saveMemBtn) {
  saveMemBtn.addEventListener("click", async () => {
    if (adminState.compressing) return;
    const targetGi = Number(document.getElementById("adm-mem-group").value) || 0;
    const nameKo = document.getElementById("adm-mem-name-ko").value.trim();
    const name = document.getElementById("adm-mem-name-en").value.trim();
    const roleKo = document.getElementById("adm-mem-role-ko").value.trim();
    const role = document.getElementById("adm-mem-role-en").value.trim();
    const photoPathInput = (document.getElementById("adm-mem-photo-path")?.value || "").trim();
    const kwKoRaw = (document.getElementById("adm-mem-kw-ko")?.value || "").trim();
    const kwEnRaw = (document.getElementById("adm-mem-kw-en")?.value || "").trim();
    const eduKoRaw = document.getElementById("adm-mem-edu-ko")?.value || "";
    const eduEnRaw = document.getElementById("adm-mem-edu-en")?.value || "";
    const carKoRaw = document.getElementById("adm-mem-car-ko")?.value || "";
    const carEnRaw = document.getElementById("adm-mem-car-en")?.value || "";
    const aliasesRaw = (document.getElementById("adm-mem-aliases")?.value || "").trim();
    const emailRaw = (document.getElementById("adm-mem-email")?.value || "").trim();
    const linksRaw = (document.getElementById("adm-mem-links")?.value || "").trim();
    const fInput = document.getElementById("adm-mem-file");

    if (!nameKo || !name) {
      setBanner("연구원의 한글 이름과 영문 이름을 모두 입력해 주세요.", "err");
      rerender();
      return;
    }

    const splitComma = (s) =>
      String(s || "")
        .split(/[,，]+/)
        .map((v) => v.trim())
        .filter(Boolean);
    const splitLines = (s) =>
      String(s || "")
        .split(/\r?\n/)
        .map((v) => v.trim())
        .filter(Boolean);

    const parsedLinks = linksRaw
      ? linksRaw
          .split(",")
          .map((s) => s.trim().split("|"))
          .filter((p) => p.length >= 2 && safeUrlInput(p[1]))
          .map(([label, url]) => ({ label: label.trim(), url: safeUrlInput(url) }))
      : [];
    if (linksRaw && !parsedLinks.length) {
      setBanner("외부 링크는 '라벨|https://...' 형식으로 입력해 주세요.", "err");
      rerender();
      return;
    }

    const edRef = getEditingMemberRef(D);
    const existing = edRef ? edRef.member : null;

    const checkedBoothEls = Array.from(document.querySelectorAll('input[name="adm-mem-booth"]:checked') || []);
    const allBoothInputs = Array.from(document.querySelectorAll('input[name="adm-mem-booth"]') || []);
    const renderedBoothIds = new Set(allBoothInputs.map((el) => el.value).filter(Boolean));
    const preservedUnknownBooths = (existing && Array.isArray(existing.boothIds) ? existing.boothIds : []).filter(
      (bid) => bid && !renderedBoothIds.has(bid)
    );
    const checkedBooths = Array.from(
      new Set(checkedBoothEls.map((el) => el.value).filter(Boolean).concat(preservedUnknownBooths))
    );
    const activeCheckbox = document.getElementById("adm-mem-active");
    const isActiveMember = activeCheckbox ? Boolean(activeCheckbox.checked) : existing ? existing.active !== false : true;

    let photoPath = adminState.memberPhotoRemoved ? "" : photoPathInput;
    const faceUvInputEl = document.getElementById("adm-mem-faceuv-path");
    let faceUvPath = adminState.memberPhotoRemoved
      ? ""
      : faceUvInputEl
      ? faceUvInputEl.value.trim()
      : existing
      ? existing.faceUv || ""
      : "";
    const hasNewPhotoFile = Boolean(fInput && fInput.files && fInput.files.length > 0);

    // Validate ALL roster constraints BEFORE compressing/queuing portrait uploads so rejected saves
    // never leave orphaned images in adminState.pendingUploads.
    if (!hasNewPhotoFile && photoPath && faceUvPath && !SAFE_FACE_UV_RE.test(faceUvPath)) {
      setBanner(
        "3D 얼굴 UV 경로(faceUv) 형식이 올바르지 않습니다. 쿼리스트링(?v=...) 없이 'assets/face_uv_번호.jpg' 또는 'assets/uploads/face_uv_...' 형식으로 입력해 주세요.",
        "err"
      );
      rerender();
      return;
    }
    if (isActiveMember) {
      const unknownBooths = checkedBooths.filter((bid) => !KNOWN_METALAB_BOOTH_SET.has(String(bid).toLowerCase()));
      if (unknownBooths.length > 0) {
        setBanner(
          `활성 구성원의 MetaLab 담당 부스(${unknownBooths.join(", ")})는 공식 부스 목록(${METALAB_BOOTH_OPTIONS.map((b) => b.id).join(", ")})에 없어 YHIH 로스터 검증에서 거부됩니다. 커스텀 부스를 해제하거나 active를 끈 뒤 저장해 주세요.`,
          "err"
        );
        rerender();
        return;
      }
      const myKoKey = normRosterKo(nameKo);
      if (!myKoKey) {
        setBanner("활성 구성원의 한글 이름은 괄호 외 실명 문자를 포함해야 합니다.", "err");
        rerender();
        return;
      }
      const activePeople = [];
      if (D.pi && D.pi !== existing && D.pi.active !== false) activePeople.push(D.pi);
      for (const grp of D.memberGroups || []) {
        for (const m of (grp && grp.members) || []) {
          if (m && m !== existing && m.active !== false) activePeople.push(m);
        }
      }
      if (activePeople.some((p) => normRosterKo(p.nameKo) === myKoKey)) {
        setBanner(
          `이미 활성 로스터에 동일한 한글 이름('${nameKo}')이 등록되어 있습니다. 동명이인은 괄호 없는 구분 표기를 쓰거나 기존 항목의 active를 해제해 주세요.`,
          "err"
        );
        rerender();
        return;
      }
    }

    if (hasNewPhotoFile) {
      const selFile = fInput.files[0];
      let up;
      adminState.compressing = true;
      try {
        up = await compressImageFile(selFile, 800, 0.9);
      } catch (err) {
        setBanner(`이미지 처리 실패: ${(err && err.message) || err}`, "err");
        rerender();
        return;
      } finally {
        adminState.compressing = false;
      }
      adminState.pendingUploads[up.targetPath] = up;
      photoPath = up.targetPath;

      if (window.DILabFaceCrop && typeof window.DILabFaceCrop.detectAndBakeFromFile === "function") {
        try {
          const baked =
            memFileInput._cachedBake && memFileInput._cachedBake.file === selFile
              ? memFileInput._cachedBake.baked
              : await window.DILabFaceCrop.detectAndBakeFromFile(selFile);
          if (baked && baked.dataUrl) {
            faceUvPath = makeUploadPath("face_uv_", selFile.name);
            adminState.pendingUploads[faceUvPath] = {
              targetPath: faceUvPath,
              base64: baked.dataUrl.split(",")[1],
              previewUrl: baked.dataUrl
            };
          }
        } catch (_) {}
      }
    } else if (!photoPath) {
      faceUvPath = "";
    }

    if (faceUvPath && !SAFE_FACE_UV_RE.test(faceUvPath)) {
      setBanner(
        "3D 얼굴 UV 경로(faceUv) 형식이 올바르지 않습니다. 쿼리스트링(?v=...) 없이 'assets/face_uv_번호.jpg' 또는 'assets/uploads/face_uv_...' 형식으로 입력해 주세요.",
        "err"
      );
      rerender();
      return;
    }

    let keywordsKo = splitComma(kwKoRaw);
    let keywordsEn = splitComma(kwEnRaw);
    if (!existing) {
      if (keywordsKo.length && !keywordsEn.length) keywordsEn = keywordsKo.slice();
      else if (keywordsEn.length && !keywordsKo.length) keywordsKo = keywordsEn.slice();
    }
    let educationKo = splitLines(eduKoRaw);
    let educationEn = splitLines(eduEnRaw);
    if (!existing) {
      if (educationKo.length && !educationEn.length) educationEn = educationKo.slice();
      else if (educationEn.length && !educationKo.length) educationKo = educationEn.slice();
    }
    let careerKo = splitLines(carKoRaw);
    let careerEn = splitLines(carEnRaw);
    if (!existing) {
      if (careerKo.length && !careerEn.length) careerEn = careerKo.slice();
      else if (careerEn.length && !careerKo.length) careerKo = careerEn.slice();
    }

    const aliases = splitComma(aliasesRaw);
    const cleanDefaultAlias = name.replace(/\s*\(.*?\)/g, "").trim();

    const memberId = (existing && existing.id) || makeUniqueMemberId(name, D, existing);

    const memberObj = Object.assign({}, existing || {}, {
      id: memberId,
      name,
      nameKo,
      role: role || roleKo,
      roleKo: roleKo || role,
      photo: photoPath,
      faceUv: faceUvPath || "",
      boothIds: checkedBooths,
      active: isActiveMember
    });

    if (aliases.length) {
      memberObj.aliases = aliases;
    } else if (cleanDefaultAlias) {
      memberObj.aliases = [cleanDefaultAlias];
    } else {
      delete memberObj.aliases;
    }

    if (keywordsKo.length) memberObj.keywordsKo = keywordsKo;
    else delete memberObj.keywordsKo;
    if (keywordsEn.length) memberObj.keywordsEn = keywordsEn;
    else delete memberObj.keywordsEn;

    if (educationKo.length) memberObj.educationKo = educationKo;
    else delete memberObj.educationKo;
    if (educationEn.length) memberObj.educationEn = educationEn;
    else delete memberObj.educationEn;

    if (careerKo.length) memberObj.careerKo = careerKo;
    else delete memberObj.careerKo;
    if (careerEn.length) memberObj.careerEn = careerEn;
    else delete memberObj.careerEn;

    if (emailRaw) memberObj.email = emailRaw;
    else delete memberObj.email;

    if (parsedLinks.length) memberObj.links = parsedLinks;
    else delete memberObj.links;

    if (edRef) {
      if (edRef.gi === targetGi) {
        D.memberGroups[edRef.gi].members[edRef.mi] = memberObj;
      } else {
        D.memberGroups[edRef.gi].members.splice(edRef.mi, 1);
        D.memberGroups[targetGi].members.push(memberObj);
      }
      adminState.editingMem = null;
      adminState.memberPhotoRemoved = false;
      setBanner(
        `${nameKo} 연구원의 프로필이 수정되었습니다${
          edRef.gi !== targetGi ? ` (${D.memberGroups[targetGi].titleKo} 그룹으로 이동)` : ""
        }. 우측 상단 '사이트에 저장·배포'를 눌러 반영하세요.`,
        "ok"
      );
    } else {
      D.memberGroups[targetGi].members.push(memberObj);
      adminState.memberPhotoRemoved = false;
      setBanner(
        `${nameKo} 연구원이 추가되었습니다${faceUvPath ? " (3D 캐릭터 얼굴 자동 크롭 포함)" : ""}. 우측 상단 '사이트에 저장·배포'를 눌러 반영하세요.`,
        "ok"
      );
    }
    adminState.dirty = true;
    rerender();
  });
}

document.querySelectorAll("[data-move-mem]").forEach((b) => {
  b.addEventListener("click", () => {
    const [gi, mi, dir] = b.getAttribute("data-move-mem").split(",").map(Number);
    const list = D.memberGroups[gi] && D.memberGroups[gi].members;
    const ni = mi + dir;
    if (!list || ni < 0 || ni >= list.length) return;
    const tmp = list[mi];
    list[mi] = list[ni];
    list[ni] = tmp;
    if (adminState.editingMem && adminState.editingMem.gi === gi) {
      if (adminState.editingMem.mi === mi) adminState.editingMem.mi = ni;
      else if (adminState.editingMem.mi === ni) adminState.editingMem.mi = mi;
    }
    adminState.dirty = true;
    rerender();
  });
});

document.querySelectorAll("[data-edit-mem]").forEach((b) => {
  b.addEventListener("click", () => {
    const [gi, mi] = b.getAttribute("data-edit-mem").split(",").map(Number);
    if (!D.memberGroups[gi] || !D.memberGroups[gi].members[mi]) return;
    adminState.editingMem = { gi, mi };
    adminState.memberPhotoRemoved = false;
    rerender();
    const card = document.getElementById("adm-mem-editor-card");
    if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

document.querySelectorAll("[data-grad-mem]").forEach((b) => {
  b.addEventListener("click", () => {
    const [gi, mi] = b.getAttribute("data-grad-mem").split(",").map(Number);
    const grp = D.memberGroups[gi];
    const m = grp && grp.members[mi];
    if (!m) return;
    if (!confirm(`${m.nameKo} 연구원을 졸업생(Alumni) 명단으로 전환할까요?\n전환 후 아래 졸업생 편집창에서 학위와 현 소속(국·영문)을 바로 수정할 수 있습니다.`)) return;
    const { degree, degreeKo } = inferGraduateDegree(grp, gi);
    D.alumni.unshift({
      name: m.name.replace(/\s*\(.*?\)/g, "").trim(),
      nameKo: m.nameKo.replace(/\s*\(.*?\)/g, "").trim(),
      degree,
      degreeKo,
      position: "—",
      positionKo: "—"
    });
    grp.members.splice(mi, 1);
    if (adminState.editingMem && adminState.editingMem.gi === gi) {
      if (adminState.editingMem.mi === mi) adminState.editingMem = null;
      else if (adminState.editingMem.mi > mi) adminState.editingMem.mi -= 1;
    }
    adminState.editingAlumIdx = 0;
    adminState.dirty = true;
    setBanner(`${m.nameKo} 님이 졸업생(${degreeKo}) 명단으로 이동되었습니다. 아래 폼에서 현 소속과 학위를 확인·저장하세요.`, "ok");
    rerender();
    const alumCard = document.getElementById("adm-alum-editor-card");
    if (alumCard) alumCard.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

document.querySelectorAll("[data-del-mem]").forEach((b) => {
  b.addEventListener("click", () => {
    const [gi, mi] = b.getAttribute("data-del-mem").split(",").map(Number);
    const m = D.memberGroups[gi].members[mi];
    if (!confirm(`${m.nameKo} 연구원을 목록에서 삭제하시겠습니까?`)) return;
    D.memberGroups[gi].members.splice(mi, 1);
    if (adminState.editingMem && adminState.editingMem.gi === gi) {
      if (adminState.editingMem.mi === mi) adminState.editingMem = null;
      else if (adminState.editingMem.mi > mi) adminState.editingMem.mi -= 1;
    }
    adminState.dirty = true;
    rerender();
  });
});

const cancelAlumEdit = () => {
  adminState.editingAlumIdx = -1;
  rerender();
};
const cancelAlumBtn = document.getElementById("adm-alum-cancel");
if (cancelAlumBtn) cancelAlumBtn.addEventListener("click", cancelAlumEdit);
const cancelAlumTopBtn = document.getElementById("adm-alum-cancel-top");
if (cancelAlumTopBtn) cancelAlumTopBtn.addEventListener("click", cancelAlumEdit);

const saveAlumBtn = document.getElementById("adm-alum-save");
if (saveAlumBtn) {
  saveAlumBtn.addEventListener("click", () => {
    const nameKo = document.getElementById("adm-alum-ko").value.trim();
    const name = document.getElementById("adm-alum-en").value.trim();
    const degree = document.getElementById("adm-alum-deg").value.trim() || "M.S.";
    const degKoInput = (document.getElementById("adm-alum-deg-ko")?.value || "").trim();
    const posKoInput = (document.getElementById("adm-alum-pos-ko")?.value || "").trim();
    const posEnInput = (document.getElementById("adm-alum-pos-en")?.value || "").trim();
    if (!nameKo || !name) {
      setBanner("졸업생의 한글 성함과 영문 성함을 모두 입력해 주세요.", "err");
      rerender();
      return;
    }
    const degreeKo =
      degKoInput || (degree.includes("Ph") ? "박사" : degree.includes("B") ? "학사" : "석사");
    const positionKo = posKoInput || posEnInput || "—";
    const position = posEnInput || posKoInput || "—";
    const alumItem = { name, nameKo, degree, degreeKo, position, positionKo };
    if (adminState.editingAlumIdx >= 0 && D.alumni[adminState.editingAlumIdx]) {
      D.alumni[adminState.editingAlumIdx] = Object.assign({}, D.alumni[adminState.editingAlumIdx], alumItem);
      adminState.editingAlumIdx = -1;
      setBanner(`${nameKo} 졸업생 정보가 수정되었습니다. 우측 상단 '사이트에 저장·배포'를 눌러 반영하세요.`, "ok");
    } else {
      D.alumni.unshift(alumItem);
      setBanner(`${nameKo} 졸업생이 추가되었습니다. 우측 상단 '사이트에 저장·배포'를 눌러 반영하세요.`, "ok");
    }
    adminState.dirty = true;
    rerender();
  });
}

document.querySelectorAll("[data-move-alum]").forEach((b) => {
  b.addEventListener("click", () => {
    const [idx, dir] = b.getAttribute("data-move-alum").split(",").map(Number);
    const ni = idx + dir;
    if (ni < 0 || ni >= D.alumni.length) return;
    const tmp = D.alumni[idx];
    D.alumni[idx] = D.alumni[ni];
    D.alumni[ni] = tmp;
    if (adminState.editingAlumIdx === idx) adminState.editingAlumIdx = ni;
    else if (adminState.editingAlumIdx === ni) adminState.editingAlumIdx = idx;
    adminState.dirty = true;
    rerender();
  });
});

document.querySelectorAll("[data-edit-alum]").forEach((b) => {
  b.addEventListener("click", () => {
    const idx = Number(b.getAttribute("data-edit-alum"));
    if (!D.alumni[idx]) return;
    adminState.editingAlumIdx = idx;
    rerender();
    const card = document.getElementById("adm-alum-editor-card");
    if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

document.querySelectorAll("[data-del-alum]").forEach((b) => {
  b.addEventListener("click", () => {
    const idx = Number(b.getAttribute("data-del-alum"));
    const target = D.alumni[idx];
    if (!target || !confirm(`${target.nameKo || target.name} 졸업생을 목록에서 삭제하시겠습니까?`)) return;
    D.alumni.splice(idx, 1);
    if (adminState.editingAlumIdx === idx) adminState.editingAlumIdx = -1;
    else if (adminState.editingAlumIdx > idx) adminState.editingAlumIdx -= 1;
    adminState.dirty = true;
    rerender();
  });
});
}

export const membersTab = {
  id: "members",
  files: ["content/people.json"],
  getLabel: () => "구성원·졸업생",
  render: (D) => renderMembersTab(D),
  bind: (D, rerender) => bindMembersTab(D, rerender)
};
