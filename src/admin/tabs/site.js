// Admin Studio Tab: Site Copy, Quotes, Research, PI, Covers & Software CMS (content/{site,research,people,publications,software}.json).

import {
  adminState,
  setBanner,
  esc,
  safeUrlInput,
  resolvePreviewSrc,
  ensureCmsDefaults
} from "../store.js";
import { compressImageFile } from "../media.js";

export function renderSiteTab(D) {
  ensureCmsDefaults(D);
  const subTabs = [
    { id: "home_copy", label: "홈 · 페이지 문구" },
    { id: "quotes", label: `명언 (${D.quotes.length})` },
    { id: "research", label: `연구 분야 (${D.researchAreas.length})` },
    { id: "pi", label: "교수님 (PI)" },
    { id: "covers", label: `저널 표지 (${D.covers.length})` },
    { id: "software", label: "소프트웨어 (ATMOS·KANG-D3)" }
  ];
  const curSub = adminState.siteSubTab || "home_copy";
  const sc = D.siteCopy;

  let bodyHtml = "";

  if (curSub === "home_copy") {
    const pageDefs = [
      { key: "members", label: "Members (구성원)" },
      { key: "research", label: "Research (연구)" },
      { key: "publications", label: "Publications (논문 — {count} 자동 치환)" },
      { key: "software", label: "Software (소프트웨어)" },
      { key: "news", label: "News (소식)" },
      { key: "photo", label: "Photo (갤러리)" },
      { key: "location", label: "Location (위치)" },
      { key: "playground", label: "Playground (체험 허브)" }
    ];
    bodyHtml = `
      <div class="admin-card">
        <h2 class="admin-sec-title">1. 메인 홈 히어로 · 수상 배지 · 모집 공고</h2>
        <div class="admin-form-grid cols-2">
          <label class="admin-field">
            <span>히어로 상단 Eyebrow (국문)</span>
            <input type="text" id="adm-home-eyebrow-ko" value="${esc(D.home.eyebrowKo || "")}">
          </label>
          <label class="admin-field">
            <span>히어로 상단 Eyebrow (영문)</span>
            <input type="text" id="adm-home-eyebrow-en" value="${esc(D.home.eyebrowEn || "")}">
          </label>
          <label class="admin-field">
            <span>히어로 메인 제목 (국문 · 줄바꿈 가능)</span>
            <textarea id="adm-hero-title-ko" rows="2">${esc(sc.heroTitleKo || "")}</textarea>
          </label>
          <label class="admin-field">
            <span>히어로 메인 제목 (영문 · 줄바꿈 가능)</span>
            <textarea id="adm-hero-title-en" rows="2">${esc(sc.heroTitleEn || "")}</textarea>
          </label>
        </div>
        <div class="admin-form-grid" style="margin-top:10px;">
          <label class="admin-field">
            <span>히어로 부제 (예: Data Intelligence Lab · Prof. Joonhee Kang)</span>
            <input type="text" id="adm-hero-subline" value="${esc(sc.heroSubline || "")}">
          </label>
          <label class="admin-field">
            <span>홈 연구실 소개글 (국문)</span>
            <textarea id="adm-site-intro-ko" rows="4">${esc(D.home.introKo || "")}</textarea>
          </label>
          <label class="admin-field">
            <span>홈 연구실 소개글 (영문)</span>
            <textarea id="adm-site-intro-en" rows="4">${esc(D.home.introEn || "")}</textarea>
          </label>
        </div>
        <div class="admin-form-grid cols-2" style="margin-top:10px;">
          <label class="admin-field">
            <span>히어로 4번째 지표 강조값 (예: Grand Prize)</span>
            <input type="text" id="adm-award-val" value="${esc(sc.awardVal || "")}">
          </label>
          <label class="admin-field">
            <span>히어로 4번째 지표 제목 (예: 2026 AI Co-Scientist Korea)</span>
            <input type="text" id="adm-award-label" value="${esc(sc.awardLabel || "")}">
          </label>
          <label class="admin-field">
            <span>히어로 4번째 지표 부제 (국문)</span>
            <input type="text" id="adm-award-sub-ko" value="${esc(sc.awardSubKo || "")}">
          </label>
          <label class="admin-field">
            <span>히어로 4번째 지표 부제 (영문)</span>
            <input type="text" id="adm-award-sub-en" value="${esc(sc.awardSubEn || "")}">
          </label>
          <label class="admin-field">
            <span>학생 모집 안내 (Open Positions · 국문)</span>
            <textarea id="adm-site-open-ko" rows="3">${esc(D.home.openPositionsKo || "")}</textarea>
          </label>
          <label class="admin-field">
            <span>학생 모집 안내 (Open Positions · 영문)</span>
            <textarea id="adm-site-open-en" rows="3">${esc(D.home.openPositionsEn || "")}</textarea>
          </label>
        </div>
      </div>

      <div class="admin-card">
        <h2 class="admin-sec-title">2. 헤더 · 푸터 브랜드 · 연락처 및 주소</h2>
        <div class="admin-form-grid cols-3">
          <label class="admin-field">
            <span>연구실 브랜드명 (헤더/푸터)</span>
            <input type="text" id="adm-brand-name" value="${esc(sc.brandName || "")}">
          </label>
          <label class="admin-field">
            <span>헤더 부제</span>
            <input type="text" id="adm-brand-sub-h" value="${esc(sc.brandSubHeader || "")}">
          </label>
          <label class="admin-field">
            <span>푸터 부제</span>
            <input type="text" id="adm-brand-sub-f" value="${esc(sc.brandSubFooter || "")}">
          </label>
          <label class="admin-field">
            <span>푸터 학과·대학 표기</span>
            <input type="text" id="adm-footer-dept" value="${esc(sc.footerDept || "")}">
          </label>
          <label class="admin-field">
            <span>푸터 호수 안내</span>
            <input type="text" id="adm-footer-rooms" value="${esc(sc.footerRooms || "")}">
          </label>
          <label class="admin-field">
            <span>푸터 영문 주소</span>
            <input type="text" id="adm-footer-addr" value="${esc(sc.footerAddress || "")}">
          </label>
          <label class="admin-field">
            <span>저작권 문구</span>
            <input type="text" id="adm-footer-copy" value="${esc(sc.footerCopyright || "")}">
          </label>
          <label class="admin-field">
            <span>대표 이메일</span>
            <input type="email" id="adm-site-email" value="${esc(D.location.email || "")}">
          </label>
          <label class="admin-field">
            <span>연구실 주소 (국문)</span>
            <input type="text" id="adm-site-addr-ko" value="${esc(D.location.addressKo || "")}">
          </label>
          <label class="admin-field">
            <span>연구실 주소 (영문)</span>
            <input type="text" id="adm-site-addr-en" value="${esc(D.location.addressEn || "")}">
          </label>
          <label class="admin-field">
            <span>교수님 사무실 주소 (국문)</span>
            <input type="text" id="adm-site-off-ko" value="${esc(D.location.officeAddressKo || "")}">
          </label>
          <label class="admin-field">
            <span>교수님 사무실 주소 (영문)</span>
            <input type="text" id="adm-site-off-en" value="${esc(D.location.officeAddressEn || "")}">
          </label>
        </div>
      </div>

      <div class="admin-card">
        <h2 class="admin-sec-title">3. 각 페이지 상단 설명글 (국문 / 영문)</h2>
        <div class="admin-form-grid cols-2">
          ${pageDefs
            .map((pd) => {
              const entry = sc.pages[pd.key] || { ko: "", en: "" };
              return `
            <label class="admin-field">
              <span>${esc(pd.label)} · 국문</span>
              <textarea id="adm-pdesc-${pd.key}-ko" rows="2">${esc(entry.ko || "")}</textarea>
            </label>
            <label class="admin-field">
              <span>${esc(pd.label)} · 영문</span>
              <textarea id="adm-pdesc-${pd.key}-en" rows="2">${esc(entry.en || "")}</textarea>
            </label>`;
            })
            .join("")}
        </div>
        <div style="margin-top:14px;">
          <button type="button" class="sim-btn" id="adm-site-apply">홈 · 페이지 문구 전체 적용</button>
        </div>
      </div>
    `;
  } else if (curSub === "quotes") {
    bodyHtml = `
      <div class="admin-card">
        <h2 class="admin-sec-title">새 명언 추가 (홈 하단 랜덤 노출)</h2>
        <div class="admin-form-grid cols-2">
          <label class="admin-field">
            <span>영문 원문 *</span>
            <textarea id="adm-q-new-en" rows="2" placeholder="Any sufficiently advanced technology is indistinguishable from magic."></textarea>
          </label>
          <label class="admin-field">
            <span>국문 번역 *</span>
            <textarea id="adm-q-new-ko" rows="2" placeholder="충분히 발달한 기술은 마법과 구별할 수 없다."></textarea>
          </label>
        </div>
        <div class="admin-form-grid cols-2" style="margin-top:8px;align-items:end;">
          <label class="admin-field">
            <span>저자 *</span>
            <input type="text" id="adm-q-new-author" placeholder="예: Richard P. Feynman / Arthur C. Clarke">
          </label>
          <div>
            <button type="button" class="sim-btn" id="adm-q-add-btn">명언 추가</button>
          </div>
        </div>
      </div>

      <div class="admin-card">
        <h2 class="admin-sec-title">등록된 명언 목록 (${D.quotes.length}편)</h2>
        <div class="admin-cms-stack">
          ${D.quotes
            .map(
              (q, idx) => `
            <div class="admin-cms-box">
              <div class="admin-cms-box-head">
                <strong class="mono">#${idx + 1} · ${esc(q.author)}</strong>
                <div class="admin-item-actions">
                  <button type="button" class="sim-btn secondary" data-q-save="${idx}">수정 적용</button>
                  <button type="button" class="sim-btn danger" data-q-del="${idx}">삭제</button>
                </div>
              </div>
              <div class="admin-form-grid cols-2">
                <label class="admin-field">
                  <span>영문</span>
                  <textarea id="adm-q-en-${idx}" rows="2">${esc(q.en)}</textarea>
                </label>
                <label class="admin-field">
                  <span>국문</span>
                  <textarea id="adm-q-ko-${idx}" rows="2">${esc(q.ko)}</textarea>
                </label>
              </div>
              <label class="admin-field" style="margin-top:8px;max-width:340px;">
                <span>저자</span>
                <input type="text" id="adm-q-author-${idx}" value="${esc(q.author)}">
              </label>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  } else if (curSub === "research") {
    bodyHtml = `
      <div class="admin-card">
        <div class="admin-cms-box-head" style="margin-bottom:14px;">
          <h2 class="admin-sec-title" style="margin:0;">핵심 연구 분야 관리 (${D.researchAreas.length}개 축)</h2>
          <button type="button" class="sim-btn" id="adm-res-add-btn">+ 연구 분야 추가</button>
        </div>
        <div class="admin-cms-stack">
          ${D.researchAreas
            .map(
              (r, idx) => `
            <div class="admin-cms-box">
              <div class="admin-cms-box-head">
                <strong>PILLAR ${esc(r.num || String(idx + 1).padStart(2, "0"))} · ${esc(r.titleKo || r.title)}</strong>
                <div class="admin-item-actions">
                  ${idx > 0 ? `<button type="button" class="sim-btn secondary" data-res-move="${idx},-1">↑</button>` : ""}
                  ${idx < D.researchAreas.length - 1 ? `<button type="button" class="sim-btn secondary" data-res-move="${idx},1">↓</button>` : ""}
                  <button type="button" class="sim-btn" data-res-save="${idx}">적용</button>
                  <button type="button" class="sim-btn danger" data-res-del="${idx}">삭제</button>
                </div>
              </div>
              <div class="admin-form-grid cols-3">
                <label class="admin-field">
                  <span>번호 (예: 01)</span>
                  <input type="text" id="adm-res-num-${idx}" value="${esc(r.num || "")}">
                </label>
                <label class="admin-field">
                  <span>제목 (영문)</span>
                  <input type="text" id="adm-res-en-${idx}" value="${esc(r.title || "")}">
                </label>
                <label class="admin-field">
                  <span>제목 (국문)</span>
                  <input type="text" id="adm-res-ko-${idx}" value="${esc(r.titleKo || "")}">
                </label>
              </div>
              <div class="admin-form-grid cols-2" style="margin-top:8px;">
                <label class="admin-field">
                  <span>홈 요약 설명 (영문)</span>
                  <textarea id="adm-res-sen-${idx}" rows="2">${esc(r.shortDesc || "")}</textarea>
                </label>
                <label class="admin-field">
                  <span>홈 요약 설명 (국문)</span>
                  <textarea id="adm-res-sko-${idx}" rows="2">${esc(r.shortDescKo || "")}</textarea>
                </label>
                <label class="admin-field">
                  <span>Research 페이지 상세 설명 (영문)</span>
                  <textarea id="adm-res-den-${idx}" rows="3">${esc(r.description || "")}</textarea>
                </label>
                <label class="admin-field">
                  <span>Research 페이지 상세 설명 (국문)</span>
                  <textarea id="adm-res-dko-${idx}" rows="3">${esc(r.descriptionKo || "")}</textarea>
                </label>
              </div>
              <div class="admin-form-grid cols-2" style="margin-top:8px;align-items:center;">
                <label class="admin-field">
                  <span>대표 이미지 경로</span>
                  <input type="text" id="adm-res-img-${idx}" value="${esc(r.image || "")}">
                </label>
                <label class="admin-field">
                  <span>대표 이미지 교체 업로드 (선택)</span>
                  <input type="file" id="adm-res-file-${idx}" accept="image/*">
                </label>
              </div>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  } else if (curSub === "pi") {
    const pi = D.pi || {};
    const kwEn = Array.isArray(pi.keywordsEn) ? pi.keywordsEn.join(", ") : "";
    const kwKo = Array.isArray(pi.keywordsKo) ? pi.keywordsKo.join(", ") : "";
    const carEn = Array.isArray(pi.careerEn) ? pi.careerEn.join("\n") : "";
    const carKo = Array.isArray(pi.careerKo) ? pi.careerKo.join("\n") : "";
    const eduEn = Array.isArray(pi.educationEn) ? pi.educationEn.join("\n") : "";
    const eduKo = Array.isArray(pi.educationKo) ? pi.educationKo.join("\n") : "";
    bodyHtml = `
      <div class="admin-card">
        <h2 class="admin-sec-title">지도교수 (Principal Investigator) 프로필 수정</h2>
        <div class="admin-form-grid cols-3">
          <label class="admin-field">
            <span>성함 (국문)</span>
            <input type="text" id="adm-pi-name-ko" value="${esc(pi.nameKo || "")}">
          </label>
          <label class="admin-field">
            <span>성함 (영문)</span>
            <input type="text" id="adm-pi-name-en" value="${esc(pi.nameEn || "")}">
          </label>
          <label class="admin-field">
            <span>이메일</span>
            <input type="email" id="adm-pi-email" value="${esc(pi.email || "")}">
          </label>
          <label class="admin-field">
            <span>직함 (국문)</span>
            <input type="text" id="adm-pi-role-ko" value="${esc(pi.roleKo || "")}">
          </label>
          <label class="admin-field">
            <span>직함 (영문)</span>
            <input type="text" id="adm-pi-role-en" value="${esc(pi.roleEn || "")}">
          </label>
          <label class="admin-field">
            <span>프로필 사진 교체 (선택)</span>
            <input type="file" id="adm-pi-photo-file" accept="image/*">
          </label>
          <label class="admin-field">
            <span>소속 학과 (국문)</span>
            <input type="text" id="adm-pi-dept-ko" value="${esc(pi.deptKo || "")}">
          </label>
          <label class="admin-field">
            <span>소속 학과 (영문)</span>
            <input type="text" id="adm-pi-dept-en" value="${esc(pi.deptEn || "")}">
          </label>
          <label class="admin-field">
            <span>사무실 (영문)</span>
            <input type="text" id="adm-pi-off-en" value="${esc(pi.officeEn || pi.office || "")}">
          </label>
        </div>
        <div class="admin-form-grid cols-2" style="margin-top:10px;">
          <label class="admin-field">
            <span>사무실 (국문)</span>
            <input type="text" id="adm-pi-off-ko" value="${esc(pi.officeKo || "")}">
          </label>
          <label class="admin-field">
            <span>현재 프로필 사진 경로</span>
            <input type="text" id="adm-pi-photo-path" value="${esc(pi.photo || "")}">
          </label>
          <label class="admin-field">
            <span>연구 키워드 (국문 · 쉼표로 구분)</span>
            <textarea id="adm-pi-kw-ko" rows="2">${esc(kwKo)}</textarea>
          </label>
          <label class="admin-field">
            <span>연구 키워드 (영문 · 쉼표로 구분)</span>
            <textarea id="adm-pi-kw-en" rows="2">${esc(kwEn)}</textarea>
          </label>
          <label class="admin-field">
            <span>주요 약력 (국문 · 한 줄에 하나씩)</span>
            <textarea id="adm-pi-car-ko" rows="5">${esc(carKo)}</textarea>
          </label>
          <label class="admin-field">
            <span>주요 약력 (영문 · 한 줄에 하나씩)</span>
            <textarea id="adm-pi-car-en" rows="5">${esc(carEn)}</textarea>
          </label>
          <label class="admin-field">
            <span>학력 (국문 · 한 줄에 하나씩)</span>
            <textarea id="adm-pi-edu-ko" rows="4">${esc(eduKo)}</textarea>
          </label>
          <label class="admin-field">
            <span>학력 (영문 · 한 줄에 하나씩)</span>
            <textarea id="adm-pi-edu-en" rows="4">${esc(eduEn)}</textarea>
          </label>
        </div>
        <div style="margin-top:14px;">
          <button type="button" class="sim-btn" id="adm-pi-save-btn">교수님 프로필 적용</button>
        </div>
      </div>
    `;
  } else if (curSub === "covers") {
    bodyHtml = `
      <div class="admin-card">
        <h2 class="admin-sec-title">새 저널 표지(Journal Cover) 추가</h2>
        <div class="admin-form-grid cols-3">
          <label class="admin-field">
            <span>저널명 *</span>
            <input type="text" id="adm-cov-new-journal" placeholder="예: Advanced Energy Materials">
          </label>
          <label class="admin-field">
            <span>연도 *</span>
            <input type="text" id="adm-cov-new-year" value="${new Date().getFullYear()}">
          </label>
          <label class="admin-field">
            <span>표지 이미지 파일 *</span>
            <input type="file" id="adm-cov-new-file" accept="image/*">
          </label>
        </div>
        <div style="margin-top:10px;">
          <button type="button" class="sim-btn" id="adm-cov-add-btn">표지 추가 (맨 앞에 등록)</button>
        </div>
      </div>

      <div class="admin-card">
        <h2 class="admin-sec-title">등록된 저널 표지 (${D.covers.length}종)</h2>
        <div class="admin-cms-stack">
          ${D.covers
            .map(
              (c, idx) => `
            <div class="admin-cover-row">
              <img src="${esc(resolvePreviewSrc(c.image))}" alt="${esc(c.journal)}" class="admin-cover-thumb">
              <div class="admin-form-grid cols-2" style="flex:1;">
                <label class="admin-field">
                  <span>저널명</span>
                  <input type="text" id="adm-cov-j-${idx}" value="${esc(c.journal || "")}">
                </label>
                <label class="admin-field">
                  <span>연도</span>
                  <input type="text" id="adm-cov-y-${idx}" value="${esc(c.year || "")}">
                </label>
              </div>
              <div class="admin-item-actions">
                ${idx > 0 ? `<button type="button" class="sim-btn secondary" data-cov-move="${idx},-1">↑</button>` : ""}
                ${idx < D.covers.length - 1 ? `<button type="button" class="sim-btn secondary" data-cov-move="${idx},1">↓</button>` : ""}
                <button type="button" class="sim-btn" data-cov-save="${idx}">수정</button>
                <button type="button" class="sim-btn danger" data-cov-del="${idx}">삭제</button>
              </div>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  } else if (curSub === "software") {
    const swKey = adminState.editingSwKey === "kangd3" ? "kangd3" : "atmos";
    const sw = D.software[swKey] || {};
    const feats = Array.isArray(sw.features) ? sw.features : [];
    bodyHtml = `
      <div class="admin-card">
        <div class="admin-cms-box-head" style="margin-bottom:14px;">
          <h2 class="admin-sec-title" style="margin:0;">소프트웨어 소개글 · 링크 · 기능 편집</h2>
          <div class="admin-item-actions">
            <button type="button" class="sim-btn ${swKey === "atmos" ? "" : "secondary"}" data-adm-sw-pick="atmos">ATMOS</button>
            <button type="button" class="sim-btn ${swKey === "kangd3" ? "" : "secondary"}" data-adm-sw-pick="kangd3">KANG-D3</button>
          </div>
        </div>

        <div class="admin-form-grid cols-3">
          <label class="admin-field">
            <span>소프트웨어 이름</span>
            <input type="text" id="adm-sw-name" value="${esc(sw.name || "")}">
          </label>
          <label class="admin-field">
            <span>부제</span>
            <input type="text" id="adm-sw-sub" value="${esc(sw.subtitle || "")}">
          </label>
          <label class="admin-field">
            <span>버전</span>
            <input type="text" id="adm-sw-ver" value="${esc(sw.version || "")}">
          </label>
          <label class="admin-field">
            <span>라이선스</span>
            <input type="text" id="adm-sw-lic" value="${esc(sw.license || "")}">
          </label>
          <label class="admin-field">
            <span>배지 3</span>
            <input type="text" id="adm-sw-b3" value="${esc(sw.badge3 || "")}">
          </label>
          <label class="admin-field">
            <span>배지 4</span>
            <input type="text" id="adm-sw-b4" value="${esc(sw.badge4 || "")}">
          </label>
        </div>

        <div class="admin-form-grid cols-2" style="margin-top:10px;">
          <label class="admin-field">
            <span>상단 스위처 한 줄 소개 (국문)</span>
            <textarea id="adm-sw-swdesc-ko" rows="2">${esc(sw.switcherDescKo || "")}</textarea>
          </label>
          <label class="admin-field">
            <span>상단 스위처 한 줄 소개 (영문)</span>
            <textarea id="adm-sw-swdesc-en" rows="2">${esc(sw.switcherDescEn || "")}</textarea>
          </label>
          <label class="admin-field">
            <span>메인 소개글 (국문)</span>
            <textarea id="adm-sw-hero-ko" rows="3">${esc(sw.heroDescKo || "")}</textarea>
          </label>
          <label class="admin-field">
            <span>메인 소개글 (영문)</span>
            <textarea id="adm-sw-hero-en" rows="3">${esc(sw.heroDescEn || "")}</textarea>
          </label>
        </div>

        <div class="admin-form-grid cols-2" style="margin-top:10px;">
          <label class="admin-field">
            <span>설치 명령어 (1줄 복사 바)</span>
            <input type="text" id="adm-sw-pip" value="${esc(sw.pipCmd || "")}">
          </label>
          <label class="admin-field">
            <span>메인 GitHub URL</span>
            <input type="url" id="adm-sw-repo" value="${esc(sw.repoUrl || "")}">
          </label>
          <label class="admin-field">
            <span>보조 링크 버튼 라벨</span>
            <input type="text" id="adm-sw-sec-lbl" value="${esc(sw.secondaryLabel || "")}">
          </label>
          <label class="admin-field">
            <span>보조 링크 URL (Author Repo / Zenodo DOI)</span>
            <input type="url" id="adm-sw-sec-url" value="${esc(sw.secondaryUrl || "")}">
          </label>
        </div>

        <div class="admin-form-grid" style="margin-top:10px;">
          <label class="admin-field">
            <span>인용 문장 (Citation)</span>
            <textarea id="adm-sw-cite-sent" rows="2">${esc(sw.citeSentence || "")}</textarea>
          </label>
          <label class="admin-field">
            <span>BibTeX</span>
            <textarea id="adm-sw-cite-bib" rows="5" class="mono">${esc(sw.citeBibtex || "")}</textarea>
          </label>
        </div>

        <h3 style="margin:18px 0 10px;font-size:15px;color:var(--navy);">주요 기능 카드 (${feats.length}개)</h3>
        <div class="admin-cms-stack">
          ${feats
            .map(
              (f, fi) => `
            <div class="admin-cms-box">
              <div class="admin-form-grid cols-3">
                <label class="admin-field">
                  <span>상단 라벨 (Kicker)</span>
                  <input type="text" id="adm-swf-k-${fi}" value="${esc(f.kicker || "")}">
                </label>
                <label class="admin-field">
                  <span>제목 (국문)</span>
                  <input type="text" id="adm-swf-tko-${fi}" value="${esc(f.titleKo || "")}">
                </label>
                <label class="admin-field">
                  <span>제목 (영문)</span>
                  <input type="text" id="adm-swf-ten-${fi}" value="${esc(f.titleEn || "")}">
                </label>
              </div>
              <div class="admin-form-grid cols-2" style="margin-top:8px;">
                <label class="admin-field">
                  <span>설명 (국문)</span>
                  <textarea id="adm-swf-dko-${fi}" rows="2">${esc(f.descKo || "")}</textarea>
                </label>
                <label class="admin-field">
                  <span>설명 (영문)</span>
                  <textarea id="adm-swf-den-${fi}" rows="2">${esc(f.descEn || "")}</textarea>
                </label>
              </div>
            </div>`
            )
            .join("")}
        </div>

        <div style="margin-top:14px;">
          <button type="button" class="sim-btn" id="adm-sw-save-btn">${esc(sw.name || swKey)} 변경사항 적용</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="admin-subtabs" role="tablist" aria-label="Site Content Categories">
      ${subTabs
        .map(
          (st) => `
        <button type="button" role="tab" aria-selected="${curSub === st.id}" class="admin-subtab-btn ${curSub === st.id ? "active" : ""}" data-adm-subtab="${st.id}">
          ${esc(st.label)}
        </button>`
        )
        .join("")}
    </div>
    ${bodyHtml}
  `;
}

export function bindSiteTab(D, rerender) {
ensureCmsDefaults(D);

document.querySelectorAll("[data-adm-subtab]").forEach((b) => {
  b.addEventListener("click", () => {
    adminState.siteSubTab = b.getAttribute("data-adm-subtab") || "home_copy";
    rerender();
  });
});

// 1) Home, Header/Footer, Contact & Per-Page Descriptions
const applySiteBtn = document.getElementById("adm-site-apply");
if (applySiteBtn) {
  applySiteBtn.addEventListener("click", () => {
    const val = (id, fb) => {
      const el = document.getElementById(id);
      return el ? el.value.trim() : fb;
    };
    D.home.eyebrowKo = val("adm-home-eyebrow-ko", D.home.eyebrowKo);
    D.home.eyebrowEn = val("adm-home-eyebrow-en", D.home.eyebrowEn);
    D.home.introKo = val("adm-site-intro-ko", D.home.introKo);
    D.home.introEn = val("adm-site-intro-en", D.home.introEn);
    D.home.openPositionsKo = val("adm-site-open-ko", D.home.openPositionsKo);
    D.home.openPositionsEn = val("adm-site-open-en", D.home.openPositionsEn);

    const sc = D.siteCopy;
    sc.heroTitleKo = val("adm-hero-title-ko", sc.heroTitleKo);
    sc.heroTitleEn = val("adm-hero-title-en", sc.heroTitleEn);
    sc.heroSubline = val("adm-hero-subline", sc.heroSubline);
    sc.awardVal = val("adm-award-val", sc.awardVal);
    sc.awardLabel = val("adm-award-label", sc.awardLabel);
    sc.awardSubKo = val("adm-award-sub-ko", sc.awardSubKo);
    sc.awardSubEn = val("adm-award-sub-en", sc.awardSubEn);
    sc.brandName = val("adm-brand-name", sc.brandName);
    sc.brandSubHeader = val("adm-brand-sub-h", sc.brandSubHeader);
    sc.brandSubFooter = val("adm-brand-sub-f", sc.brandSubFooter);
    sc.footerDept = val("adm-footer-dept", sc.footerDept);
    sc.footerRooms = val("adm-footer-rooms", sc.footerRooms);
    sc.footerAddress = val("adm-footer-addr", sc.footerAddress);
    sc.footerCopyright = val("adm-footer-copy", sc.footerCopyright);

    ["members", "research", "publications", "software", "news", "photo", "location", "playground"].forEach((pk) => {
      sc.pages[pk] = {
        ko: val(`adm-pdesc-${pk}-ko`, (sc.pages[pk] && sc.pages[pk].ko) || ""),
        en: val(`adm-pdesc-${pk}-en`, (sc.pages[pk] && sc.pages[pk].en) || "")
      };
    });

    D.location.addressKo = val("adm-site-addr-ko", D.location.addressKo);
    D.location.addressEn = val("adm-site-addr-en", D.location.addressEn);
    D.location.officeAddressKo = val("adm-site-off-ko", D.location.officeAddressKo || "");
    D.location.officeAddressEn = val("adm-site-off-en", D.location.officeAddressEn || "");
    D.location.email = val("adm-site-email", D.location.email);
    D.pi.email = D.location.email;

    adminState.dirty = true;
    setBanner("홈·페이지 문구 및 브랜드/연락처가 적용되었습니다. 상단 '사이트에 저장·배포'를 눌러 반영하세요.", "ok");
    rerender();
  });
}

// 2) Quotes CMS
const addQuoteBtn = document.getElementById("adm-q-add-btn");
if (addQuoteBtn) {
  addQuoteBtn.addEventListener("click", () => {
    const en = (document.getElementById("adm-q-new-en")?.value || "").trim();
    const ko = (document.getElementById("adm-q-new-ko")?.value || "").trim();
    const author = (document.getElementById("adm-q-new-author")?.value || "").trim();
    if (!en || !ko || !author) {
      setBanner("영문 원문, 국문 번역, 저자를 모두 입력해 주세요.", "err");
      rerender();
      return;
    }
    D.quotes.push({ en, ko, author });
    adminState.dirty = true;
    setBanner(`새 명언(${author})이 추가되었습니다.`, "ok");
    rerender();
  });
}
document.querySelectorAll("[data-q-save]").forEach((b) => {
  b.addEventListener("click", () => {
    const idx = Number(b.getAttribute("data-q-save"));
    if (!D.quotes[idx]) return;
    D.quotes[idx] = {
      en: (document.getElementById(`adm-q-en-${idx}`)?.value || "").trim(),
      ko: (document.getElementById(`adm-q-ko-${idx}`)?.value || "").trim(),
      author: (document.getElementById(`adm-q-author-${idx}`)?.value || "").trim()
    };
    adminState.dirty = true;
    setBanner(`#${idx + 1} 명언이 수정되었습니다.`, "ok");
    rerender();
  });
});
document.querySelectorAll("[data-q-del]").forEach((b) => {
  b.addEventListener("click", () => {
    const idx = Number(b.getAttribute("data-q-del"));
    if (!confirm("이 명언을 삭제하시겠습니까?")) return;
    D.quotes.splice(idx, 1);
    adminState.dirty = true;
    setBanner("명언이 삭제되었습니다.", "ok");
    rerender();
  });
});

// 3) Research Pillars CMS
const addResBtn = document.getElementById("adm-res-add-btn");
if (addResBtn) {
  addResBtn.addEventListener("click", () => {
    const nextNum = String(D.researchAreas.length + 1).padStart(2, "0");
    D.researchAreas.push({
      num: nextNum,
      title: "New Research Area",
      titleKo: "새 연구 분야",
      shortDesc: "",
      shortDescKo: "",
      description: "",
      descriptionKo: "",
      image: "assets/research_p1.webp"
    });
    adminState.dirty = true;
    setBanner(`연구 분야 ${nextNum}이 추가되었습니다. 내용을 채운 뒤 적용해 주세요.`, "ok");
    rerender();
  });
}
document.querySelectorAll("[data-res-save]").forEach((b) => {
  b.addEventListener("click", async () => {
    if (adminState.compressing) return;
    const idx = Number(b.getAttribute("data-res-save"));
    const r = D.researchAreas[idx];
    if (!r) return;
    const fileEl = document.getElementById(`adm-res-file-${idx}`);
    let uploadedResImg = null;
    if (fileEl && fileEl.files && fileEl.files.length) {
      adminState.compressing = true;
      try {
        uploadedResImg = await compressImageFile(fileEl.files[0], 1400, 0.88);
      } catch (err) {
        setBanner(`이미지 처리 실패: ${(err && err.message) || err}`, "err");
        rerender();
        return;
      } finally {
        adminState.compressing = false;
      }
    }
    r.num = (document.getElementById(`adm-res-num-${idx}`)?.value || r.num || "").trim();
    r.title = (document.getElementById(`adm-res-en-${idx}`)?.value || "").trim();
    r.titleKo = (document.getElementById(`adm-res-ko-${idx}`)?.value || "").trim();
    r.shortDesc = (document.getElementById(`adm-res-sen-${idx}`)?.value || "").trim();
    r.shortDescKo = (document.getElementById(`adm-res-sko-${idx}`)?.value || "").trim();
    r.description = (document.getElementById(`adm-res-den-${idx}`)?.value || "").trim();
    r.descriptionKo = (document.getElementById(`adm-res-dko-${idx}`)?.value || "").trim();
    r.image = (document.getElementById(`adm-res-img-${idx}`)?.value || r.image || "").trim();
    if (uploadedResImg) {
      adminState.pendingUploads[uploadedResImg.targetPath] = uploadedResImg;
      r.image = uploadedResImg.targetPath;
    }
    adminState.dirty = true;
    setBanner(`연구 분야 '${r.titleKo || r.title}'가 수정되었습니다.`, "ok");
    rerender();
  });
});
document.querySelectorAll("[data-res-move]").forEach((b) => {
  b.addEventListener("click", () => {
    const [idx, dir] = b.getAttribute("data-res-move").split(",").map(Number);
    const ni = idx + dir;
    if (ni < 0 || ni >= D.researchAreas.length) return;
    const tmp = D.researchAreas[idx];
    D.researchAreas[idx] = D.researchAreas[ni];
    D.researchAreas[ni] = tmp;
    adminState.dirty = true;
    rerender();
  });
});
document.querySelectorAll("[data-res-del]").forEach((b) => {
  b.addEventListener("click", () => {
    const idx = Number(b.getAttribute("data-res-del"));
    if (!confirm("이 연구 분야를 삭제하시겠습니까?")) return;
    D.researchAreas.splice(idx, 1);
    adminState.dirty = true;
    setBanner("연구 분야가 삭제되었습니다.", "ok");
    rerender();
  });
});

// 4) PI Profile CMS
const savePiBtn = document.getElementById("adm-pi-save-btn");
if (savePiBtn) {
  savePiBtn.addEventListener("click", async () => {
    if (adminState.compressing) return;
    const pi = D.pi;
    const splitLines = (id) =>
      (document.getElementById(id)?.value || "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    const splitComma = (id) =>
      (document.getElementById(id)?.value || "")
        .split(/[,，\r\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);

    const piFile = document.getElementById("adm-pi-photo-file");
    let uploadedPiPhoto = null;
    if (piFile && piFile.files && piFile.files.length) {
      adminState.compressing = true;
      try {
        uploadedPiPhoto = await compressImageFile(piFile.files[0], 1000, 0.9);
      } catch (err) {
        setBanner(`이미지 처리 실패: ${(err && err.message) || err}`, "err");
        rerender();
        return;
      } finally {
        adminState.compressing = false;
      }
    }
    pi.nameKo = (document.getElementById("adm-pi-name-ko")?.value || pi.nameKo || "").trim();
    pi.nameEn = (document.getElementById("adm-pi-name-en")?.value || pi.nameEn || "").trim();
    pi.email = (document.getElementById("adm-pi-email")?.value || pi.email || "").trim();
    D.location.email = pi.email;
    pi.roleKo = (document.getElementById("adm-pi-role-ko")?.value || pi.roleKo || "").trim();
    pi.roleEn = (document.getElementById("adm-pi-role-en")?.value || pi.roleEn || "").trim();
    pi.deptKo = (document.getElementById("adm-pi-dept-ko")?.value || pi.deptKo || "").trim();
    pi.deptEn = (document.getElementById("adm-pi-dept-en")?.value || pi.deptEn || "").trim();
    pi.officeKo = (document.getElementById("adm-pi-off-ko")?.value || pi.officeKo || "").trim();
    pi.officeEn = (document.getElementById("adm-pi-off-en")?.value || pi.officeEn || "").trim();
    pi.office = pi.officeEn;
    pi.photo = (document.getElementById("adm-pi-photo-path")?.value || pi.photo || "").trim();
    pi.keywordsKo = splitComma("adm-pi-kw-ko");
    pi.keywordsEn = splitComma("adm-pi-kw-en");
    pi.careerKo = splitLines("adm-pi-car-ko");
    pi.careerEn = splitLines("adm-pi-car-en");
    pi.educationKo = splitLines("adm-pi-edu-ko");
    pi.educationEn = splitLines("adm-pi-edu-en");

    if (uploadedPiPhoto) {
      adminState.pendingUploads[uploadedPiPhoto.targetPath] = uploadedPiPhoto;
      pi.photo = uploadedPiPhoto.targetPath;
    }
    adminState.dirty = true;
    setBanner("교수님(PI) 프로필이 수정되었습니다. 상단 '사이트에 저장·배포'를 눌러 반영하세요.", "ok");
    rerender();
  });
}

// 5) Journal Covers CMS
const addCmsCovBtn = document.getElementById("adm-cov-add-btn");
if (addCmsCovBtn) {
  addCmsCovBtn.addEventListener("click", async () => {
    if (adminState.compressing) return;
    const journal = (document.getElementById("adm-cov-new-journal")?.value || "").trim();
    const year = (document.getElementById("adm-cov-new-year")?.value || "").trim();
    const fInput = document.getElementById("adm-cov-new-file");
    if (!journal || !year || !fInput || !fInput.files.length) {
      setBanner("저널명, 연도, 표지 이미지 파일을 모두 입력해 주세요.", "err");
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
    D.covers.unshift({ journal, year, image: up.targetPath });
    adminState.dirty = true;
    setBanner(`저널 표지 '${journal} (${year})'가 추가되었습니다.`, "ok");
    rerender();
  });
}
document.querySelectorAll("[data-cov-save]").forEach((b) => {
  b.addEventListener("click", () => {
    const idx = Number(b.getAttribute("data-cov-save"));
    if (!D.covers[idx]) return;
    D.covers[idx].journal = (document.getElementById(`adm-cov-j-${idx}`)?.value || "").trim();
    D.covers[idx].year = (document.getElementById(`adm-cov-y-${idx}`)?.value || "").trim();
    adminState.dirty = true;
    setBanner(`표지 #${idx + 1} 정보가 수정되었습니다.`, "ok");
    rerender();
  });
});
document.querySelectorAll("[data-cov-move]").forEach((b) => {
  b.addEventListener("click", () => {
    const [idx, dir] = b.getAttribute("data-cov-move").split(",").map(Number);
    const ni = idx + dir;
    if (ni < 0 || ni >= D.covers.length) return;
    const tmp = D.covers[idx];
    D.covers[idx] = D.covers[ni];
    D.covers[ni] = tmp;
    adminState.dirty = true;
    rerender();
  });
});
document.querySelectorAll("[data-cov-del]").forEach((b) => {
  b.addEventListener("click", () => {
    const idx = Number(b.getAttribute("data-cov-del"));
    if (!confirm("이 저널 표지를 삭제하시겠습니까?")) return;
    D.covers.splice(idx, 1);
    adminState.dirty = true;
    setBanner("저널 표지가 삭제되었습니다.", "ok");
    rerender();
  });
});

// 6) Software (ATMOS / KANG-D3) CMS
document.querySelectorAll("[data-adm-sw-pick]").forEach((b) => {
  b.addEventListener("click", () => {
    adminState.editingSwKey = b.getAttribute("data-adm-sw-pick") || "atmos";
    rerender();
  });
});
const saveSwBtn = document.getElementById("adm-sw-save-btn");
if (saveSwBtn) {
  saveSwBtn.addEventListener("click", () => {
    const swKey = adminState.editingSwKey === "kangd3" ? "kangd3" : "atmos";
    const sw = D.software[swKey] || (D.software[swKey] = {});
    const val = (id, fb) => {
      const el = document.getElementById(id);
      return el ? el.value.trim() : fb;
    };
    sw.name = val("adm-sw-name", sw.name);
    sw.subtitle = val("adm-sw-sub", sw.subtitle);
    sw.version = val("adm-sw-ver", sw.version);
    sw.license = val("adm-sw-lic", sw.license);
    sw.badge3 = val("adm-sw-b3", sw.badge3);
    sw.badge4 = val("adm-sw-b4", sw.badge4);
    sw.switcherDescKo = val("adm-sw-swdesc-ko", sw.switcherDescKo);
    sw.switcherDescEn = val("adm-sw-swdesc-en", sw.switcherDescEn);
    sw.heroDescKo = val("adm-sw-hero-ko", sw.heroDescKo);
    sw.heroDescEn = val("adm-sw-hero-en", sw.heroDescEn);
    sw.pipCmd = val("adm-sw-pip", sw.pipCmd);
    sw.repoUrl = safeUrlInput(val("adm-sw-repo", sw.repoUrl)) || sw.repoUrl;
    sw.secondaryLabel = val("adm-sw-sec-lbl", sw.secondaryLabel);
    sw.secondaryUrl = safeUrlInput(val("adm-sw-sec-url", sw.secondaryUrl)) || sw.secondaryUrl;
    sw.citeSentence = val("adm-sw-cite-sent", sw.citeSentence);
    sw.citeBibtex = document.getElementById("adm-sw-cite-bib")?.value || sw.citeBibtex || "";
    if (Array.isArray(sw.features)) {
      sw.features = sw.features.map((f, fi) => ({
        kicker: val(`adm-swf-k-${fi}`, f.kicker),
        titleKo: val(`adm-swf-tko-${fi}`, f.titleKo),
        titleEn: val(`adm-swf-ten-${fi}`, f.titleEn),
        descKo: val(`adm-swf-dko-${fi}`, f.descKo),
        descEn: val(`adm-swf-den-${fi}`, f.descEn)
      }));
    }
    adminState.dirty = true;
    setBanner(`${sw.name || swKey} 소프트웨어 정보가 적용되었습니다. 상단 '사이트에 저장·배포'를 눌러 반영하세요.`, "ok");
    rerender();
  });
}
}

export const siteTab = {
  id: "site",
  files: [
    "content/site.json",
    "content/research.json",
    "content/people.json",
    "content/publications.json",
    "content/software.json"
  ],
  getLabel: () => "사이트 글 · 콘텐츠",
  render: (D) => renderSiteTab(D),
  bind: (D, rerender) => bindSiteTab(D, rerender)
};
