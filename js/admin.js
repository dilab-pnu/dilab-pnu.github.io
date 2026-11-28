// DI Lab @ PNU — Built-in Web Admin Studio (#admin)
// Zero-backend CMS powered by GitHub REST API & Repository Collaborator / Organization Access Control.
// Only the repository Owner and explicitly approved Collaborators (permissions.push === true) can sign in & publish.

(function () {
  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const clean = b64.replace(/\s+/g, "");
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(bytes);
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function detectDefaultRepo() {
    if (window.LAB_REPO_CONFIG && window.LAB_REPO_CONFIG.repo) {
      return window.LAB_REPO_CONFIG.repo;
    }
    const host = window.location.hostname || "";
    if (host.endsWith(".github.io")) {
      const owner = host.replace(".github.io", "");
      const seg = (window.location.pathname || "/").split("/").filter(Boolean)[0];
      return seg ? `${owner}/${seg}` : `${owner}/${owner}.github.io`;
    }
    try {
      const saved = localStorage.getItem("dilab_admin_repo");
      if (saved) return saved;
    } catch (_) {}
    return "dilab-pnu/dilab-pnu.github.io";
  }

  // Compress & resize uploaded images client-side so large phone/camera photos stay fast & well under GitHub limits
  function compressImageFile(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("파일을 읽을 수 없습니다."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("이미지 형식이 올바르지 않습니다."));
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          const limit = maxDim || 1500;
          if (w > limit || h > limit) {
            if (w >= h) {
              h = Math.round((h * limit) / w);
              w = limit;
            } else {
              w = Math.round((w * limit) / h);
              h = limit;
            }
          }
          const cv = document.createElement("canvas");
          cv.width = w;
          cv.height = h;
          const ctx = cv.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = cv.toDataURL("image/jpeg", quality || 0.88);
          const base64 = dataUrl.split(",")[1];
          const safeBase = file.name
            .replace(/\.[^.]+$/, "")
            .replace(/[^a-zA-Z0-9_-]/g, "_")
            .slice(0, 32);
          const targetPath = `assets/uploads/${Date.now()}_${safeBase || "img"}.jpg`;
          resolve({ targetPath, base64, previewUrl: dataUrl });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  const adminState = {
    authenticated: false,
    localPreviewMode: false,
    token: "",
    repo: detectDefaultRepo(),
    branch: "develop",
    user: null, // { login, avatar_url, name }
    isAdmin: false,
    tab: "publications", // publications | news | members | photos | site | access
    dirty: false,
    saving: false,
    statusMsg: "",
    statusType: "info", // info | ok | err
    pubFilter: "",
    editingPubIdx: -1,
    editingNewsIdx: -1,
    collaborators: [],
    collabLoaded: false,
    pendingUploads: {} // { "assets/uploads/...": { base64, previewUrl } }
  };

  // Restore active session from sessionStorage (cleared automatically when browser tab closes)
  try {
    const savedTok = sessionStorage.getItem("dilab_gh_token");
    const savedRepo = sessionStorage.getItem("dilab_gh_repo");
    const savedUser = sessionStorage.getItem("dilab_gh_user");
    const savedBranch = sessionStorage.getItem("dilab_gh_branch");
    const savedAdmin = sessionStorage.getItem("dilab_gh_is_admin");
    if (savedTok && savedRepo && savedUser) {
      adminState.token = savedTok;
      adminState.repo = savedRepo;
      adminState.branch = savedBranch || "main";
      adminState.user = JSON.parse(savedUser);
      adminState.isAdmin = savedAdmin === "1";
      adminState.authenticated = true;
    }
  } catch (_) {}

  function setBanner(msg, type) {
    adminState.statusMsg = msg;
    adminState.statusType = type || "info";
  }

  async function ghFetch(path, opts) {
    const headers = Object.assign(
      {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"
      },
      (opts && opts.headers) || {}
    );
    if (adminState.token) {
      headers.Authorization = `Bearer ${adminState.token}`;
    }
    const res = await fetch(`https://api.github.com${path}`, Object.assign({}, opts, { headers }));
    let json = null;
    const txt = await res.text();
    try {
      json = txt ? JSON.parse(txt) : null;
    } catch (_) {
      json = { message: txt };
    }
    if (!res.ok) {
      const err = new Error((json && json.message) || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  async function verifyAndSignIn(repoInput, tokenInput, rerender) {
    const cleanRepo = String(repoInput || "").trim().replace(/^https?:\/\/github\.com\//, "").replace(/\/+$/, "");
    const cleanTok = String(tokenInput || "").trim();
    if (!cleanRepo.includes("/")) {
      setBanner("저장소 형식을 '조직명/저장소명' (예: pnu-dilab/pnu-dilab.github.io)으로 입력해 주세요.", "err");
      rerender();
      return;
    }
    if (!cleanTok) {
      setBanner("GitHub Personal Access Token을 입력해 주세요.", "err");
      rerender();
      return;
    }

    adminState.token = cleanTok;
    adminState.repo = cleanRepo;
    setBanner("GitHub 계정 및 편집 승인 권한을 확인하는 중입니다...", "info");
    rerender();

    try {
      const user = await ghFetch("/user");
      const repoInfo = await ghFetch(`/repos/${cleanRepo}`);
      const perms = repoInfo.permissions || {};
      if (!perms.push && !perms.admin && !perms.maintain) {
        adminState.token = "";
        adminState.authenticated = false;
        setBanner(
          `접근 거부 (403): @${user.login} 계정은 '${cleanRepo}' 저장소의 승인된 편집자(Collaborator)가 아닙니다. 관리자에게 GitHub 아이디 승인을 요청하세요.`,
          "err"
        );
        rerender();
        return;
      }

      adminState.user = { login: user.login, avatar_url: user.avatar_url, name: user.name || user.login };
      adminState.branch = repoInfo.default_branch || "main";
      adminState.isAdmin = Boolean(perms.admin || perms.maintain);
      adminState.authenticated = true;
      adminState.localPreviewMode = false;
      adminState.collabLoaded = false;

      try {
        localStorage.setItem("dilab_admin_repo", cleanRepo);
        sessionStorage.setItem("dilab_gh_token", cleanTok);
        sessionStorage.setItem("dilab_gh_repo", cleanRepo);
        sessionStorage.setItem("dilab_gh_branch", adminState.branch);
        sessionStorage.setItem("dilab_gh_user", JSON.stringify(adminState.user));
        sessionStorage.setItem("dilab_gh_is_admin", adminState.isAdmin ? "1" : "0");
      } catch (_) {}

      // Pull freshest js/data.js from GitHub so editors never overwrite newer commits
      try {
        const fileData = await ghFetch(`/repos/${cleanRepo}/contents/js/data.js?ref=${encodeURIComponent(adminState.branch)}`);
        if (fileData && fileData.content) {
          const decoded = base64ToUtf8(fileData.content);
          const match = decoded.match(/window\.LAB_DATA\s*=\s*([\s\S]+?);\s*$/);
          if (match) {
            const parsed = new Function(`return (${match[1]});`)();
            if (parsed && parsed.publications) {
              Object.assign(window.LAB_DATA, parsed);
            }
          }
        }
      } catch (_) {}

      setBanner(`✓ @${user.login} (${adminState.isAdmin ? "관리자 Admin" : "승인된 편집자 Editor"}) 인증 완료! 내용을 수정한 뒤 우측 상단 '사이트에 저장·배포'를 누르세요.`, "ok");
      rerender();
    } catch (e) {
      adminState.token = "";
      adminState.authenticated = false;
      setBanner(
        e.status === 401
          ? "토큰 인증 실패 (401): 토큰이 만료되었거나 잘못되었습니다."
          : e.status === 404
          ? `저장소('${cleanRepo}')를 찾을 수 없거나 비공개 접근 권한이 없습니다. 배포 후 정확한 저장소명을 입력하세요.`
          : `오류: ${e.message}`,
        "err"
      );
      rerender();
    }
  }

  async function loadCollaborators(rerender) {
    if (!adminState.authenticated || adminState.localPreviewMode) return;
    try {
      const list = await ghFetch(`/repos/${adminState.repo}/collaborators?per_page=100`);
      adminState.collaborators = Array.isArray(list) ? list : [];
      adminState.collabLoaded = true;
      rerender();
    } catch (e) {
      adminState.collabLoaded = true;
      setBanner(`편집자 목록 조회 안내: ${e.message}`, "info");
      rerender();
    }
  }

  async function inviteCollaborator(username, rerender) {
    const clean = String(username || "").trim().replace(/^@/, "");
    if (!clean) return;
    try {
      await ghFetch(`/repos/${adminState.repo}/collaborators/${encodeURIComponent(clean)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permission: "push" })
      });
      setBanner(`✓ @${clean} 님에게 편집 권한 초대장을 발송했습니다! 상대방이 GitHub 이메일/알림에서 수락하면 즉시 수정 가능합니다.`, "ok");
      adminState.collabLoaded = false;
      await loadCollaborators(rerender);
    } catch (e) {
      setBanner(`초대 실패: ${e.message}`, "err");
      rerender();
    }
  }

  async function removeCollaborator(username, rerender) {
    if (!confirm(`정말 @${username} 님의 사이트 편집 권한을 해제하시겠습니까?`)) return;
    try {
      await ghFetch(`/repos/${adminState.repo}/collaborators/${encodeURIComponent(username)}`, {
        method: "DELETE"
      });
      setBanner(`✓ @${username} 님의 편집 권한이 해제되었습니다.`, "ok");
      adminState.collabLoaded = false;
      await loadCollaborators(rerender);
    } catch (e) {
      setBanner(`권한 해제 실패: ${e.message}`, "err");
      rerender();
    }
  }

  function serializeLabData() {
    return (
      "// Data Intelligence Lab (Kang Group @ PNU) — Structured Lab Content\n" +
      "// Managed via DI Lab Web Admin Studio (#admin)\n\n" +
      "window.LAB_DATA = " +
      JSON.stringify(window.LAB_DATA, null, 2) +
      ";\n"
    );
  }

  function downloadDataJsBackup() {
    const blob = new Blob([serializeLabData()], { type: "application/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "data.js";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function publishChangesToGitHub(rerender) {
    if (adminState.localPreviewMode) {
      adminState.dirty = false;
      setBanner("로컬 미리보기 모드: 현재 브라우저 탭에 변경사항이 즉시 반영되었습니다! (파일 백업은 'data.js 다운로드'를 이용하세요)", "ok");
      rerender();
      return;
    }
    if (!adminState.authenticated || !adminState.token) {
      setBanner("먼저 승인된 GitHub 계정으로 로그인해 주세요.", "err");
      rerender();
      return;
    }

    adminState.saving = true;
    setBanner("이미지 및 변경 데이터를 GitHub 저장소에 커밋·배포하는 중입니다...", "info");
    rerender();

    try {
      // 1. Upload any newly staged images first
      const uploadPaths = Object.keys(adminState.pendingUploads);
      for (let i = 0; i < uploadPaths.length; i++) {
        const upPath = uploadPaths[i];
        const item = adminState.pendingUploads[upPath];
        await ghFetch(`/repos/${adminState.repo}/contents/${upPath}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: `chore: upload asset ${upPath.split("/").pop()}`,
            content: item.base64,
            branch: adminState.branch
          })
        });
        delete adminState.pendingUploads[upPath];
      }

      // 2. Fetch current sha of js/data.js
      const curFile = await ghFetch(
        `/repos/${adminState.repo}/contents/js/data.js?ref=${encodeURIComponent(adminState.branch)}`
      );
      const newContentB64 = utf8ToBase64(serializeLabData());

      await ghFetch(`/repos/${adminState.repo}/contents/js/data.js`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "chore: update lab website data via admin studio",
          content: newContentB64,
          sha: curFile.sha,
          branch: adminState.branch
        })
      });

      adminState.saving = false;
      adminState.dirty = false;
      setBanner("✓ GitHub 저장 및 배포 요청 완료! 약 30~60초 후 실제 사이트에 자동 반영됩니다. (현재 창에서는 즉시 확인 가능)", "ok");
      rerender();
    } catch (e) {
      adminState.saving = false;
      setBanner(`저장 중 오류 발생: ${e.message}`, "err");
      rerender();
    }
  }

  function resolvePreviewSrc(src) {
    if (!src) return "";
    if (adminState.pendingUploads[src]) return adminState.pendingUploads[src].previewUrl;
    return src;
  }

  function renderLoginGate() {
    const isLocalHost =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    return `
      <div class="container admin-shell">
        <div class="admin-gate-card">
          <div class="admin-gate-badge">🔒 DI LAB ADMIN STUDIO · AUTHORIZED EDITORS ONLY</div>
          <h1 class="admin-gate-title">연구실 웹사이트 관리자 로그인</h1>
          <p class="admin-gate-desc">
            이 페이지는 <strong>관리자(Owner) 및 승인된 연구실 구성원(GitHub Collaborators)</strong>만 접속하여
            논문·뉴스·구성원·갤러리 사진을 수정할 수 있습니다.
          </p>

          ${
            adminState.statusMsg
              ? `<div class="admin-alert ${adminState.statusType}">${esc(adminState.statusMsg)}</div>`
              : ""
          }

          <div class="admin-form-grid">
            <label class="admin-field">
              <span>대상 GitHub 저장소 (Owner / Repo)</span>
              <input type="text" id="adm-repo-input" value="${esc(adminState.repo)}" placeholder="dilab-pnu/dilab-pnu.github.io">
            </label>
            <label class="admin-field">
              <span>본인의 GitHub Personal Access Token (Contents 읽기/쓰기 권한)</span>
              <input type="password" id="adm-token-input" placeholder="github_pat_... 또는 ghp_...">
            </label>
          </div>

          <div class="admin-gate-actions">
            <button type="button" class="sim-btn" id="adm-login-btn">권한 확인 및 로그인 &rarr;</button>
            ${
              isLocalHost
                ? `<button type="button" class="sim-btn secondary" id="adm-local-preview-btn">로컬 테스트 편집 열기 (Localhost)</button>`
                : ""
            }
          </div>

          <details class="admin-help-box">
            <summary>💡 승인받은 연구원용 1분 로그인 토큰 발급 방법 & 관리자 승인 안내</summary>
            <ol>
              <li><strong>관리자 승인:</strong> 먼저 연구실 사이트 관리자에게 본인의 <strong>GitHub 아이디</strong>를 알려 저장소 <em>Collaborator (Write 권한)</em> 초대를 받고 수락합니다.</li>
              <li><strong>토큰 발급 (최초 1회):</strong> <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">GitHub Fine-grained Token 발급 페이지 &nearr;</a>로 이동합니다.</li>
              <li><strong>Repository access</strong>에서 연구실 사이트 저장소를 선택하고, <strong>Repository permissions &rarr; Contents</strong>를 <code>Read and write</code>로 설정한 뒤 생성된 토큰을 위 칸에 입력하면 바로 편집할 수 있습니다.</li>
            </ol>
          </details>
        </div>
      </div>
    `;
  }

  function renderPublicationsTab(D) {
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

    const nextNum = D.publications.reduce((m, p) => Math.max(m, Number(p.num) || 0), 0) + 1;
    const ed = adminState.editingPubIdx >= 0 ? D.publications[adminState.editingPubIdx] : null;

    return `
      <div class="admin-card">
        <h2 class="admin-sec-title">${ed ? `✏️ 논문 #${ed.num} 수정` : "➕ 새 논문 추가 (Add Publication)"}</h2>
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
          <h2 class="admin-sec-title" style="margin:0;">📚 등록된 논문 목록 (총 ${D.publications.length}편)</h2>
          <input type="search" class="admin-search" id="adm-pub-search" value="${esc(adminState.pubFilter)}" placeholder="제목·저자·저널 검색...">
        </div>
        <div class="admin-item-list">
          ${list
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
            .join("")}
        </div>
      </div>

      <div class="admin-card">
        <h2 class="admin-sec-title">🖼️ 저널 표지 갤러리 (Journal Covers · ${D.covers.length}건)</h2>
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

  function renderNewsTab(D) {
    const ed = adminState.editingNewsIdx >= 0 ? D.news[adminState.editingNewsIdx] : null;
    return `
      <div class="admin-card">
        <h2 class="admin-sec-title">${ed ? "✏️ 뉴스·수상·과제 수정" : "➕ 새 뉴스·수상·과제 등록"}</h2>
        <div class="admin-form-grid cols-3">
          <label class="admin-field">
            <span>분류 (Category)</span>
            <select id="adm-news-cat">
              <option value="award" ${ed && ed.category === "award" ? "selected" : ""}>🏆 수상 · 학술성과 (award)</option>
              <option value="grant" ${ed && ed.category === "grant" ? "selected" : ""}>🔬 연구과제 수주 (grant)</option>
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
            <span>제목 (Title)</span>
            <input type="text" id="adm-news-title" value="${esc(ed ? ed.title : "")}" placeholder="소식 제목 입력">
          </label>
          <label class="admin-field">
            <span>상세 내용 (Description)</span>
            <textarea id="adm-news-desc" rows="3" placeholder="수상자 및 상세 소식 설명">${esc(ed ? ed.desc : "")}</textarea>
          </label>
        </div>
        <div class="admin-form-grid cols-2">
          <label class="admin-field">
            <span>📷 첨부 사진 업로드 (여러 장 선택 가능)</span>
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
        <h2 class="admin-sec-title">📰 등록된 뉴스·수상·과제 (${D.news.length}건)</h2>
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

  function renderMembersTab(D) {
    return `
      <div class="admin-card">
        <h2 class="admin-sec-title">➕ 새 연구원 추가 (Add Active Researcher)</h2>
        <div class="admin-form-grid cols-3">
          <label class="admin-field">
            <span>소속 과정 그룹</span>
            <select id="adm-mem-group">
              ${D.memberGroups
                .map((g, gi) => `<option value="${gi}">${esc(g.titleKo)} (${esc(g.titleEn)})</option>`)
                .join("")}
            </select>
          </label>
          <label class="admin-field">
            <span>한글 이름</span>
            <input type="text" id="adm-mem-name-ko" placeholder="예: 홍길동">
          </label>
          <label class="admin-field">
            <span>영문 이름</span>
            <input type="text" id="adm-mem-name-en" placeholder="예: Gildong Hong">
          </label>
        </div>
        <div class="admin-form-grid cols-3">
          <label class="admin-field">
            <span>한글 과정·학과 설명</span>
            <input type="text" id="adm-mem-role-ko" placeholder="예: 석사과정, 나노융합기술학과">
          </label>
          <label class="admin-field">
            <span>영문 과정·학과 설명</span>
            <input type="text" id="adm-mem-role-en" placeholder="예: M.S. Student, Dept. of Nano Fusion Technology">
          </label>
          <label class="admin-field">
            <span>📷 프로필 사진 업로드 (선택)</span>
            <input type="file" id="adm-mem-file" accept="image/*">
          </label>
        </div>
        <button type="button" class="sim-btn" id="adm-mem-add">+ 연구원 추가</button>
      </div>

      <div class="admin-card">
        <h2 class="admin-sec-title">👥 현재 재학생 구성원 관리</h2>
        ${D.memberGroups
          .map(
            (g, gi) => `
          <div style="margin-bottom:18px;">
            <div style="font-weight:700;color:var(--navy);margin-bottom:8px;">${esc(g.titleKo)} · ${esc(g.titleEn)} (${g.members.length}명)</div>
            <div class="admin-item-list">
              ${g.members
                .map(
                  (m, mi) => `
                <div class="admin-list-row">
                  <div class="admin-list-main" style="display:flex;align-items:center;gap:12px;">
                    ${
                      m.photo
                        ? `<img src="${esc(resolvePreviewSrc(m.photo))}" alt="" style="width:38px;height:46px;object-fit:cover;border-radius:4px;border:1px solid var(--border);">`
                        : `<div style="width:38px;height:46px;border-radius:4px;background:var(--bg-muted);display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--ink-muted);">No Img</div>`
                    }
                    <div>
                      <strong>${esc(m.nameKo)} (${esc(m.name)})</strong>
                      <div class="admin-list-sub">${esc(m.roleKo)}</div>
                    </div>
                  </div>
                  <div class="admin-mini-btns">
                    <button type="button" class="filter-btn" data-grad-mem="${gi},${mi}" title="졸업생(Alumni) 명단으로 이동">🎓 졸업 전환</button>
                    <button type="button" class="filter-btn danger" data-del-mem="${gi},${mi}">삭제</button>
                  </div>
                </div>
              `
                )
                .join("")}
            </div>
          </div>
        `
          )
          .join("")}
      </div>

      <div class="admin-card">
        <h2 class="admin-sec-title">🎓 졸업생 (Alumni · ${D.alumni.length}명)</h2>
        <div class="admin-form-grid cols-4">
          <label class="admin-field">
            <span>한글 성함</span>
            <input type="text" id="adm-alum-ko" placeholder="예: 김부산">
          </label>
          <label class="admin-field">
            <span>영문 성함</span>
            <input type="text" id="adm-alum-en" placeholder="예: Busan Kim">
          </label>
          <label class="admin-field">
            <span>졸업 학위 (M.S. / Ph.D. / B.S.)</span>
            <input type="text" id="adm-alum-deg" value="M.S.">
          </label>
          <label class="admin-field">
            <span>현 소속 (한글/영문)</span>
            <input type="text" id="adm-alum-pos" placeholder="예: 삼성SDI / Samsung SDI">
          </label>
        </div>
        <button type="button" class="sim-btn" id="adm-alum-add">+ 졸업생 추가</button>

        <div class="admin-item-list" style="margin-top:14px;">
          ${D.alumni
            .map(
              (a, idx) => `
            <div class="admin-list-row">
              <div class="admin-list-main">
                <strong>${esc(a.nameKo)} (${esc(a.name)})</strong> · ${esc(a.degree)} — <span>${esc(a.positionKo)} (${esc(a.position)})</span>
              </div>
              <div class="admin-mini-btns">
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

  function renderPhotosTab(D) {
    return `
      <div class="admin-card">
        <h2 class="admin-sec-title">➕ 새 행사·갤러리 사진 업로드</h2>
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
            <span>📷 사진 파일 선택</span>
            <input type="file" id="adm-ph-file" accept="image/*">
          </label>
        </div>
        <button type="button" class="sim-btn" id="adm-ph-add">+ 갤러리에 사진 추가</button>
      </div>

      <div class="admin-card">
        <h2 class="admin-sec-title">📸 등록된 갤러리 사진 (${D.photos.length}장)</h2>
        <div class="admin-item-list">
          ${D.photos
            .map(
              (ph, idx) => `
            <div class="admin-list-row">
              <div class="admin-list-main" style="display:flex;align-items:center;gap:12px;">
                <img src="${esc(resolvePreviewSrc(ph.image))}" alt="" style="width:56px;height:40px;object-fit:cover;border-radius:4px;border:1px solid var(--border);">
                <div>
                  <strong>[${esc(ph.year)}] ${esc(ph.title)}</strong>
                  <div class="admin-list-sub">${esc(ph.date)}</div>
                </div>
              </div>
              <div class="admin-mini-btns">
                <button type="button" class="filter-btn danger" data-del-ph="${idx}">삭제</button>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function renderSiteTab(D) {
    return `
      <div class="admin-card">
        <h2 class="admin-sec-title">🏛️ 메인 홈 소개글 · 모집 공고 · 연락처 수정</h2>
        <div class="admin-form-grid">
          <label class="admin-field">
            <span>홈 연구실 소개글 (국문)</span>
            <textarea id="adm-site-intro-ko" rows="4">${esc(D.home.introKo)}</textarea>
          </label>
          <label class="admin-field">
            <span>홈 연구실 소개글 (영문)</span>
            <textarea id="adm-site-intro-en" rows="4">${esc(D.home.introEn)}</textarea>
          </label>
          <label class="admin-field">
            <span>학생 모집 안내 (Open Positions · 국문)</span>
            <textarea id="adm-site-open-ko" rows="2">${esc(D.home.openPositionsKo)}</textarea>
          </label>
          <label class="admin-field">
            <span>학생 모집 안내 (Open Positions · 영문)</span>
            <textarea id="adm-site-open-en" rows="2">${esc(D.home.openPositionsEn)}</textarea>
          </label>
        </div>
        <div class="admin-form-grid cols-2">
          <label class="admin-field">
            <span>연구실 주소 (국문)</span>
            <input type="text" id="adm-site-addr-ko" value="${esc(D.location.addressKo)}">
          </label>
          <label class="admin-field">
            <span>대표 이메일</span>
            <input type="email" id="adm-site-email" value="${esc(D.location.email)}">
          </label>
        </div>
        <button type="button" class="sim-btn" id="adm-site-apply">텍스트 수정 적용</button>
      </div>
    `;
  }

  function renderAccessTab() {
    return `
      <div class="admin-card">
        <h2 class="admin-sec-title">🛡️ 사이트 편집 권한 승인 관리 (Approved Editors)</h2>
        <p style="font-size:14px;color:var(--ink-secondary);margin-bottom:16px;">
          이 사이트는 <strong>GitHub 저장소 권한과 100% 연동</strong>되어 본인(Owner)과 아래 목록에 승인된 사람만 글을 수정하거나 사진을 올릴 수 있습니다.
        </p>

        ${
          adminState.localPreviewMode
            ? `<div class="admin-alert info">로컬 미리보기 모드입니다. GitHub 배포 후 로그인하면 여기서 실시간으로 연구원 GitHub 아이디를 초대·승인하거나 권한을 회수할 수 있습니다.</div>`
            : `
          <div class="admin-form-grid cols-2" style="align-items:end;margin-bottom:18px;">
            <label class="admin-field">
              <span>승인할 연구원의 GitHub 아이디 (Username)</span>
              <input type="text" id="adm-invite-user" placeholder="예: gaheun-shin" ${!adminState.isAdmin ? "disabled" : ""}>
            </label>
            <div>
              <button type="button" class="sim-btn" id="adm-invite-btn" ${!adminState.isAdmin ? "disabled" : ""}>+ 편집 권한 승인 및 초대 발송</button>
              <a class="sim-btn secondary" style="margin-left:6px;text-decoration:none;" href="https://github.com/${esc(adminState.repo)}/settings/access" target="_blank" rel="noopener noreferrer">GitHub 권한 설정 열기 &nearr;</a>
            </div>
          </div>

          <div class="admin-item-list">
            ${
              adminState.collaborators.length === 0
                ? `<div class="admin-list-sub">현재 조회된 편집자 목록을 불러오는 중이거나 관리자 전용 조회 항목입니다.</div>`
                : adminState.collaborators
                    .map((c) => {
                      const roleLabel = c.permissions && c.permissions.admin ? "관리자 (Owner/Admin)" : "승인된 편집자 (Editor)";
                      const isSelf = adminState.user && c.login === adminState.user.login;
                      return `
                        <div class="admin-list-row">
                          <div class="admin-list-main" style="display:flex;align-items:center;gap:10px;">
                            <img src="${esc(c.avatar_url)}" alt="" style="width:32px;height:32px;border-radius:50%;">
                            <div>
                              <strong>@${esc(c.login)}</strong> ${isSelf ? `<span class="admin-pill award">나 (Me)</span>` : ""}
                              <div class="admin-list-sub">${roleLabel}</div>
                            </div>
                          </div>
                          <div class="admin-mini-btns">
                            ${
                              adminState.isAdmin && !isSelf
                                ? `<button type="button" class="filter-btn danger" data-revoke-user="${esc(c.login)}">권한 해제</button>`
                                : ""
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join("")
            }
          </div>
        `
        }
      </div>
    `;
  }

  window.renderDILabAdmin = function renderDILabAdmin() {
    if (!adminState.authenticated) {
      return renderLoginGate();
    }

    const D = window.LAB_DATA;
    const tabs = [
      { id: "publications", label: `논문 (${D.publications.length})` },
      { id: "news", label: `뉴스·수상·과제 (${D.news.length})` },
      { id: "members", label: "구성원·졸업생" },
      { id: "photos", label: `갤러리 (${D.photos.length})` },
      { id: "site", label: "홈·소개·연락처" },
      { id: "access", label: "🛡️ 편집 권한 승인" }
    ];

    let tabHtml = "";
    if (adminState.tab === "publications") tabHtml = renderPublicationsTab(D);
    else if (adminState.tab === "news") tabHtml = renderNewsTab(D);
    else if (adminState.tab === "members") tabHtml = renderMembersTab(D);
    else if (adminState.tab === "photos") tabHtml = renderPhotosTab(D);
    else if (adminState.tab === "site") tabHtml = renderSiteTab(D);
    else tabHtml = renderAccessTab();

    return `
      <div class="container admin-shell">
        <div class="admin-topbar">
          <div>
            <div class="page-eyebrow" style="margin-bottom:4px;">DI LAB CONTENT MANAGEMENT & ACCESS CONTROL</div>
            <h1 class="page-title" style="font-size:28px;">연구실 사이트 관리자 스튜디오</h1>
            <div style="font-size:13px;color:var(--ink-secondary);margin-top:4px;">
              접속 계정: <strong>@${esc(adminState.user ? adminState.user.login : "local-preview")}</strong>
              · 저장소: <span class="mono">${esc(adminState.repo)}</span> (${esc(adminState.branch)})
            </div>
          </div>
          <div class="admin-topbar-actions">
            <button type="button" class="sim-btn ${adminState.dirty ? "pulse-dirty" : ""}" id="adm-publish-btn" ${adminState.saving ? "disabled" : ""}>
              ${adminState.saving ? "배포 중..." : adminState.dirty ? "💾 변경사항 사이트에 저장·배포 *" : "💾 사이트에 저장·배포"}
            </button>
            <button type="button" class="sim-btn secondary" id="adm-download-btn">data.js 백업</button>
            <button type="button" class="sim-btn secondary" id="adm-logout-btn">로그아웃</button>
          </div>
        </div>

        ${
          adminState.statusMsg
            ? `<div class="admin-alert ${adminState.statusType}">${esc(adminState.statusMsg)}</div>`
            : ""
        }

        <div class="admin-tabs">
          ${tabs
            .map(
              (t) => `
            <button type="button" class="admin-tab-btn ${adminState.tab === t.id ? "active" : ""}" data-adm-tab="${t.id}">
              ${esc(t.label)}
            </button>
          `
            )
            .join("")}
        </div>

        ${tabHtml}
      </div>
    `;
  };

  window.bindDILabAdminEvents = function bindDILabAdminEvents(rerender) {
    const D = window.LAB_DATA;

    const loginBtn = document.getElementById("adm-login-btn");
    if (loginBtn) {
      loginBtn.addEventListener("click", () => {
        const r = document.getElementById("adm-repo-input").value;
        const t = document.getElementById("adm-token-input").value;
        verifyAndSignIn(r, t, rerender);
      });
    }

    const localBtn = document.getElementById("adm-local-preview-btn");
    if (localBtn) {
      localBtn.addEventListener("click", () => {
        adminState.authenticated = true;
        adminState.localPreviewMode = true;
        adminState.isAdmin = true;
        adminState.user = { login: "local-admin" };
        setBanner("로컬 테스트 편집 모드로 열렸습니다. 모든 탭에서 논문·뉴스·멤버·사진 추가를 테스트해 보세요!", "info");
        rerender();
      });
    }

    if (!adminState.authenticated) return;

    if (adminState.tab === "access" && !adminState.collabLoaded && !adminState.localPreviewMode) {
      loadCollaborators(rerender);
    }

    document.querySelectorAll("[data-adm-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        adminState.tab = btn.getAttribute("data-adm-tab");
        rerender();
      });
    });

    const pubBtn = document.getElementById("adm-publish-btn");
    if (pubBtn) pubBtn.addEventListener("click", () => publishChangesToGitHub(rerender));

    const dlBtn = document.getElementById("adm-download-btn");
    if (dlBtn) dlBtn.addEventListener("click", downloadDataJsBackup);

    const outBtn = document.getElementById("adm-logout-btn");
    if (outBtn) {
      outBtn.addEventListener("click", () => {
        adminState.authenticated = false;
        adminState.localPreviewMode = false;
        adminState.token = "";
        try {
          sessionStorage.removeItem("dilab_gh_token");
          sessionStorage.removeItem("dilab_gh_user");
        } catch (_) {}
        setBanner("로그아웃되었습니다.", "info");
        rerender();
      });
    }

    // --- Publications Handlers ---
    const savePubBtn = document.getElementById("adm-pub-save-item");
    if (savePubBtn) {
      savePubBtn.addEventListener("click", () => {
        const item = {
          num: Number(document.getElementById("adm-pub-num").value) || D.publications.length + 1,
          year: Number(document.getElementById("adm-pub-year").value) || new Date().getFullYear(),
          authors: document.getElementById("adm-pub-authors").value.trim(),
          title: document.getElementById("adm-pub-title").value.trim(),
          journal: document.getElementById("adm-pub-journal").value.trim(),
          status: document.getElementById("adm-pub-status").value.trim(),
          link: document.getElementById("adm-pub-link").value.trim()
        };
        if (!item.title || !item.authors) {
          setBanner("논문 제목과 저자를 입력해 주세요.", "err");
          rerender();
          return;
        }
        if (adminState.editingPubIdx >= 0) {
          D.publications[adminState.editingPubIdx] = item;
          adminState.editingPubIdx = -1;
          setBanner(`논문 #${item.num} 정보가 수정되었습니다. 우측 상단 '사이트에 저장·배포'를 눌러 반영하세요.`, "ok");
        } else {
          D.publications.unshift(item);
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

    const pubSearch = document.getElementById("adm-pub-search");
    if (pubSearch) {
      pubSearch.addEventListener("input", (e) => {
        adminState.pubFilter = e.target.value;
        rerender();
      });
    }

    document.querySelectorAll("[data-edit-pub]").forEach((b) => {
      b.addEventListener("click", () => {
        adminState.editingPubIdx = Number(b.getAttribute("data-edit-pub"));
        window.scrollTo({ top: 120, behavior: "smooth" });
        rerender();
      });
    });

    document.querySelectorAll("[data-del-pub]").forEach((b) => {
      b.addEventListener("click", () => {
        const idx = Number(b.getAttribute("data-del-pub"));
        if (!confirm(`논문 #${D.publications[idx].num} 항목을 삭제하시겠습니까?`)) return;
        D.publications.splice(idx, 1);
        adminState.dirty = true;
        rerender();
      });
    });

    const addCovBtn = document.getElementById("adm-cov-add");
    if (addCovBtn) {
      addCovBtn.addEventListener("click", async () => {
        const j = document.getElementById("adm-cov-journal").value.trim();
        const y = document.getElementById("adm-cov-year").value.trim();
        const fInput = document.getElementById("adm-cov-file");
        if (!j || !fInput.files.length) {
          setBanner("학술지명과 표지 이미지 파일을 선택해 주세요.", "err");
          rerender();
          return;
        }
        const up = await compressImageFile(fInput.files[0], 1200, 0.9);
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
    });

    // --- News Handlers ---
    const saveNewsBtn = document.getElementById("adm-news-save");
    if (saveNewsBtn) {
      saveNewsBtn.addEventListener("click", async () => {
        const title = document.getElementById("adm-news-title").value.trim();
        const agency = document.getElementById("adm-news-agency").value.trim();
        const category = document.getElementById("adm-news-cat").value;
        const date = document.getElementById("adm-news-date").value.trim();
        const desc = document.getElementById("adm-news-desc").value.trim();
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
              .filter((p) => p.length >= 2)
              .map(([label, url]) => ({ label: label.trim(), url: url.trim() }))
          : [];

        const existingImgs =
          adminState.editingNewsIdx >= 0 ? (D.news[adminState.editingNewsIdx].images || []).slice() : [];
        if (fInput && fInput.files.length > 0) {
          for (let i = 0; i < fInput.files.length; i++) {
            const up = await compressImageFile(fInput.files[i], 1500, 0.88);
            adminState.pendingUploads[up.targetPath] = up;
            existingImgs.push(up.targetPath);
          }
        }

        const item = { title, agency, category, date, desc, images: existingImgs, links };
        if (adminState.editingNewsIdx >= 0) {
          D.news[adminState.editingNewsIdx] = item;
          adminState.editingNewsIdx = -1;
          setBanner("뉴스 항목이 수정되었습니다.", "ok");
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
        if (!confirm(`'${D.news[idx].title}' 항목을 삭제하시겠습니까?`)) return;
        D.news.splice(idx, 1);
        adminState.dirty = true;
        rerender();
      });
    });

    // --- Members & Alumni Handlers ---
    const addMemBtn = document.getElementById("adm-mem-add");
    if (addMemBtn) {
      addMemBtn.addEventListener("click", async () => {
        const gi = Number(document.getElementById("adm-mem-group").value) || 0;
        const nameKo = document.getElementById("adm-mem-name-ko").value.trim();
        const name = document.getElementById("adm-mem-name-en").value.trim();
        const roleKo = document.getElementById("adm-mem-role-ko").value.trim();
        const role = document.getElementById("adm-mem-role-en").value.trim();
        const fInput = document.getElementById("adm-mem-file");

        if (!nameKo || !name) {
          setBanner("연구원의 한글 이름과 영문 이름을 입력해 주세요.", "err");
          rerender();
          return;
        }
        let photoPath = "";
        if (fInput && fInput.files.length > 0) {
          const up = await compressImageFile(fInput.files[0], 800, 0.9);
          adminState.pendingUploads[up.targetPath] = up;
          photoPath = up.targetPath;
        }
        D.memberGroups[gi].members.push({ name, nameKo, role, roleKo, photo: photoPath });
        adminState.dirty = true;
        setBanner(`${nameKo} 연구원이 추가되었습니다.`, "ok");
        rerender();
      });
    }

    document.querySelectorAll("[data-grad-mem]").forEach((b) => {
      b.addEventListener("click", () => {
        const [gi, mi] = b.getAttribute("data-grad-mem").split(",").map(Number);
        const m = D.memberGroups[gi].members[mi];
        const pos = prompt(`${m.nameKo} 님의 졸업 후 현 소속(예: 삼성SDI)을 입력하세요:`, "—");
        if (pos === null) return;
        const deg = gi === 0 ? "Ph.D." : gi <= 2 ? "M.S." : "B.S.";
        const degKo = gi === 0 ? "박사" : gi <= 2 ? "석사" : "학사";
        D.alumni.unshift({
          name: m.name.replace(/\s*\(.*?\)/g, ""),
          nameKo: m.nameKo.replace(/\s*\(.*?\)/g, ""),
          degree: deg,
          degreeKo: degKo,
          position: pos || "—",
          positionKo: pos || "—"
        });
        D.memberGroups[gi].members.splice(mi, 1);
        adminState.dirty = true;
        setBanner(`${m.nameKo} 님이 졸업생(Alumni) 명단으로 이동되었습니다.`, "ok");
        rerender();
      });
    });

    document.querySelectorAll("[data-del-mem]").forEach((b) => {
      b.addEventListener("click", () => {
        const [gi, mi] = b.getAttribute("data-del-mem").split(",").map(Number);
        const m = D.memberGroups[gi].members[mi];
        if (!confirm(`${m.nameKo} 연구원을 목록에서 삭제하시겠습니까?`)) return;
        D.memberGroups[gi].members.splice(mi, 1);
        adminState.dirty = true;
        rerender();
      });
    });

    const addAlumBtn = document.getElementById("adm-alum-add");
    if (addAlumBtn) {
      addAlumBtn.addEventListener("click", () => {
        const nameKo = document.getElementById("adm-alum-ko").value.trim();
        const name = document.getElementById("adm-alum-en").value.trim();
        const degree = document.getElementById("adm-alum-deg").value.trim() || "M.S.";
        const pos = document.getElementById("adm-alum-pos").value.trim() || "—";
        if (!nameKo || !name) return;
        const degreeKo = degree.includes("Ph") ? "박사" : degree.includes("B") ? "학사" : "석사";
        D.alumni.unshift({ name, nameKo, degree, degreeKo, position: pos, positionKo: pos });
        adminState.dirty = true;
        rerender();
      });
    }

    document.querySelectorAll("[data-del-alum]").forEach((b) => {
      b.addEventListener("click", () => {
        D.alumni.splice(Number(b.getAttribute("data-del-alum")), 1);
        adminState.dirty = true;
        rerender();
      });
    });

    // --- Photos Handlers ---
    const addPhBtn = document.getElementById("adm-ph-add");
    if (addPhBtn) {
      addPhBtn.addEventListener("click", async () => {
        const year = Number(document.getElementById("adm-ph-year").value) || new Date().getFullYear();
        const title = document.getElementById("adm-ph-title").value.trim();
        const date = document.getElementById("adm-ph-date").value.trim();
        const fInput = document.getElementById("adm-ph-file");
        if (!title || !fInput.files.length) {
          setBanner("행사 제목과 사진 파일을 모두 입력해 주세요.", "err");
          rerender();
          return;
        }
        const up = await compressImageFile(fInput.files[0], 1600, 0.88);
        adminState.pendingUploads[up.targetPath] = up;
        D.photos.unshift({ year, title, date, image: up.targetPath });
        adminState.dirty = true;
        setBanner("행사 사진이 갤러리에 추가되었습니다! '사이트에 저장·배포'를 눌러 업로드하세요.", "ok");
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

    // --- Site Info Handler ---
    const applySiteBtn = document.getElementById("adm-site-apply");
    if (applySiteBtn) {
      applySiteBtn.addEventListener("click", () => {
        D.home.introKo = document.getElementById("adm-site-intro-ko").value.trim();
        D.home.introEn = document.getElementById("adm-site-intro-en").value.trim();
        D.home.openPositionsKo = document.getElementById("adm-site-open-ko").value.trim();
        D.home.openPositionsEn = document.getElementById("adm-site-open-en").value.trim();
        D.location.addressKo = document.getElementById("adm-site-addr-ko").value.trim();
        D.location.email = document.getElementById("adm-site-email").value.trim();
        D.pi.email = D.location.email;
        adminState.dirty = true;
        setBanner("홈 소개글 및 연락처가 수정되었습니다. '사이트에 저장·배포'를 눌러 반영하세요.", "ok");
        rerender();
      });
    }

    // --- Access / Collaborators Handlers ---
    const invBtn = document.getElementById("adm-invite-btn");
    if (invBtn) {
      invBtn.addEventListener("click", () => {
        const u = document.getElementById("adm-invite-user").value;
        inviteCollaborator(u, rerender);
      });
    }

    document.querySelectorAll("[data-revoke-user]").forEach((b) => {
      b.addEventListener("click", () => {
        removeCollaborator(b.getAttribute("data-revoke-user"), rerender);
      });
    });
  };
})();
