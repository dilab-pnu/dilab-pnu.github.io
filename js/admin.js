// DI Lab @ PNU — Built-in Web Admin Studio (#admin)
// 1-Click GitHub OAuth Login + dilab-pnu Organization & Maintainer Approval System.
// Role Hierarchy on GitHub Organization 'dilab-pnu':
//   1) Maintainer (Org Owner or team 'website-editors' role === 'maintainer'):
//      Can edit all content AND approve/revoke/promote dilab-pnu Organization members in 1 click.
//   2) Approved Editor (dilab-pnu Org member approved into team 'website-editors'):
//      Can edit all content (Publications, News, Members, Photos, Site Info) & publish in 1 click.
//   3) Unapproved Org Member (member of 'dilab-pnu', not yet in 'website-editors'):
//      Sees a 1-click "Maintainer에게 편집 승인 요청하기" screen (zero tokens needed).
//   4) External User (not in 'dilab-pnu' Organization):
//      Blocked automatically.

(function () {
  const CFG = window.DILAB_CONFIG || {};
  const ORG_NAME = CFG.org || "dilab-pnu";
  const REPO_SLUG = CFG.repo || "dilab-pnu/dilab-pnu.github.io";
  const PUBLISH_BRANCH = CFG.publishBranch || "develop";
  const EDITORS_TEAM = CFG.editorsTeam || "website-editors";
  const SITE_ORIGIN = String(CFG.siteOrigin || "https://dilab-pnu.github.io").replace(/\/+$/, "");
  const YHIH_API_ORIGIN = String(CFG.yhihApiOrigin || "").replace(/\/+$/, "");

  const CONTENT_DOMAINS =
    (window.DILabContent && window.DILabContent.ALL_DOMAINS) ||
    ["site", "people", "publications", "news", "research", "photos", "software", "games"];
  const DOMAIN_FILES =
    (window.DILabContent && window.DILabContent.DOMAIN_FILES) || {
      site: "content/site.json",
      people: "content/people.json",
      publications: "content/publications.json",
      news: "content/news.json",
      research: "content/research.json",
      photos: "content/photos.json",
      software: "content/software.json",
      games: "content/games.json"
    };
  const DOMAIN_KEYS =
    (window.DILabContent && window.DILabContent.DOMAIN_KEYS) || {
      site: ["home", "location", "siteCopy", "quotes"],
      people: ["pi", "memberGroups", "alumni"],
      publications: ["publications", "covers"],
      news: ["news"],
      research: ["researchAreas"],
      photos: ["photos"],
      software: ["software"],
      games: ["games"]
    };
  const METALAB_BOOTH_OPTIONS = [
    { id: "kg", label: "01 지식그래프 (kg)" },
    { id: "robot", label: "02 로봇팔 (robot)" },
    { id: "aibat", label: "03 배터리 AI (aibat)" },
    { id: "lime", label: "04 액체전해질 (lime)" },
    { id: "lmo", label: "05 리튬과잉 양극 (lmo)" },
    { id: "sac", label: "06 단일원자 촉매 (sac)" },
    { id: "hpc", label: "HPC 서버존 (hpc)" },
    { id: "pi", label: "지도교수실 (pi)" }
  ];
  const KNOWN_METALAB_BOOTH_SET = new Set(METALAB_BOOTH_OPTIONS.map((b) => b.id));
  const SAFE_FACE_UV_RE = /^(?:assets\/(?:uploads\/)?)?face_uv_[a-zA-Z0-9_-]{1,80}\.(?:jpg|jpeg|png|webp)$/;

  function normRosterKo(s) {
    return String(s || "")
      .replace(/\s*\([^)]*\)\s*/g, "")
      .replace(/[\s_-]+/g, "")
      .toLowerCase();
  }

  function makeUniqueNewsId(dateStr, titleStr, D) {
    const digits = String(dateStr || "").replace(/[^0-9]/g, "").slice(0, 8);
    const asciiSlug = String(titleStr || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 28);
    const base = `news-${digits || Date.now().toString(36)}${asciiSlug ? `-${asciiSlug}` : ""}`;
    const used = new Set(
      ((D && Array.isArray(D.news) ? D.news : []) || [])
        .map((n) => (n && n.id ? String(n.id) : ""))
        .filter(Boolean)
    );
    if (!used.has(base)) return base;
    let suffix = 2;
    while (used.has(`${base}-${suffix}`)) suffix += 1;
    return `${base}-${suffix}`;
  }

  function slugifyMemberId(nameEn, fallback) {
    const clean = String(nameEn || "")
      .replace(/\s*\([^)]*\)\s*/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return clean || fallback || `member-${Date.now().toString(36)}`;
  }

  function makeUniqueMemberId(nameEn, D, excludeMember) {
    const base = slugifyMemberId(nameEn, `member-${Date.now().toString(36)}`);
    const used = new Set();
    if (D && D.pi && D.pi !== excludeMember && D.pi.id) used.add(String(D.pi.id));
    for (const grp of (D && Array.isArray(D.memberGroups) ? D.memberGroups : [])) {
      for (const m of (grp && Array.isArray(grp.members) ? grp.members : [])) {
        if (m && m !== excludeMember && m.id) used.add(String(m.id));
      }
    }
    for (const a of (D && Array.isArray(D.alumni) ? D.alumni : [])) {
      if (a && a !== excludeMember && a.id) used.add(String(a.id));
    }
    if (!used.has(base)) return base;
    let suffix = 2;
    while (used.has(`${base}-${suffix}`)) suffix += 1;
    return `${base}-${suffix}`;
  }

  function parseGameOrder(v) {
    return v !== "" && v != null && Number.isFinite(Number(v)) ? Number(v) : 999;
  }

  function getOAuthRelayUrl() {
    if (window.DILabUtil && typeof window.DILabUtil.getOAuthRelayUrl === "function") {
      return window.DILabUtil.getOAuthRelayUrl();
    }
    if (window.DILAB_CONFIG && window.DILAB_CONFIG.oauthApiOrigin) {
      return String(window.DILAB_CONFIG.oauthApiOrigin).replace(/\/+$/, "");
    }
    return "";
  }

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
    if (window.DILabUtil && typeof window.DILabUtil.esc === "function") return window.DILabUtil.esc(s);
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function inferGraduateDegree(groupObj, gi) {
    const label = `${(groupObj && groupObj.titleEn) || ""} ${(groupObj && groupObj.titleKo) || ""}`;
    if (/Ph\.?\s*D|박사/i.test(label)) return { degree: "Ph.D.", degreeKo: "박사" };
    if (/M\.?\s*S|석사/i.test(label)) return { degree: "M.S.", degreeKo: "석사" };
    if (/B\.?\s*S|학부|학사/i.test(label)) return { degree: "B.S.", degreeKo: "학사" };
    return gi <= 1 ? { degree: "Ph.D.", degreeKo: "박사" } : gi === 2 ? { degree: "M.S.", degreeKo: "석사" } : { degree: "B.S.", degreeKo: "학사" };
  }

  function safeUrlInput(u) {
    const s = String(u || "").trim();
    if (!s) return "";
    if (/^(https?:\/\/|mailto:)/i.test(s)) return s;
    return "";
  }

  function makeUploadPath(prefix, origName) {
    const safeBase = String(origName || "")
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 28);
    const rand = Math.random().toString(36).slice(2, 6);
    return `assets/uploads/${prefix}${Date.now()}_${rand}_${safeBase || "img"}.jpg`;
  }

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
          const targetPath = makeUploadPath("", file.name);
          resolve({ targetPath, base64, previewUrl: dataUrl });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  const adminState = {
    stage: "logged_out", // logged_out | checking | unapproved_org_member | editor | local_preview
    token: "",
    repo: REPO_SLUG,
    branch: PUBLISH_BRANCH,
    baseDomainShas: {},
    baseDomainText: {},
    loadedDomains: [],
    syncFailed: false,
    user: null, // { login, avatar_url, name }
    role: "none", // maintainer | editor | pending_org | external
    requestSubmitted: false,
    tab: "publications", // publications | news | members | photos | site | games | access | visitors
    siteSubTab: "home_copy", // home_copy | quotes | research | pi | covers | software
    editingSwKey: "atmos", // atmos | kangd3
    dirty: false,
    saving: false,
    compressing: false,
    statusMsg: "",
    statusType: "info",
    pubFilter: "",
    editingPubIdx: -1,
    editingNewsIdx: -1,
    editingMem: null, // { gi, mi } | null
    memberPhotoRemoved: false,
    editingAlumIdx: -1,
    lastAutoCheckedToken: "",
    orgMembers: [], // [{ login, avatar_url, editorRole: 'maintainer'|'member'|null }]
    pendingIssues: [], // [{ number, title, userLogin, createdAt }]
    teamLoaded: false,
    visitsLoaded: false,
    visitsLoading: false,
    visitsError: "",
    visitsData: null,
    refDraftTag: "",
    refDraftRoute: "#playground",
    setupOpen: false,
    isOwner: false,
    pendingUploads: {}
  };

  let activeRerender = null;
  let activeOAuthPopup = null;
  let activePublishSeq = 0;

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
    const res = await fetch(`https://api.github.com${path}`, Object.assign({ cache: "no-store" }, opts, { headers }));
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

  function resetAdminAuthState() {
    adminState.stage = "logged_out";
    adminState.token = "";
    adminState.baseDomainShas = {};
    adminState.baseDomainText = {};
    adminState.loadedDomains = [];
    adminState.syncFailed = false;
    adminState.user = null;
    adminState.role = "none";
    adminState.isOwner = false;
    adminState.requestSubmitted = false;
    adminState.tab = "publications";
    adminState.dirty = false;
    adminState.saving = false;
    adminState.editingPubIdx = -1;
    adminState.editingNewsIdx = -1;
    adminState.editingMem = null;
    adminState.memberPhotoRemoved = false;
    adminState.editingAlumIdx = -1;
    adminState.lastAutoCheckedToken = "";
    adminState.orgMembers = [];
    adminState.pendingIssues = [];
    adminState.teamLoaded = false;
    adminState.visitsLoaded = false;
    adminState.visitsLoading = false;
    adminState.visitsError = "";
    adminState.visitsData = null;
    adminState.pendingUploads = {};
  }
  window.__resetDILabAdminAuth = resetAdminAuthState;

  function isAdminRouteActive() {
    const h = String(window.location.hash || "").split("?")[0].toLowerCase();
    return h === "#admin";
  }

  // Listen for 1-click OAuth Popup / BroadcastChannel callback message
  if (window.DILabAuth) {
    window.DILabAuth.bindOAuthListener({
      getPopup: () => activeOAuthPopup,
      clearPopup: () => { activeOAuthPopup = null; },
      isActive: isAdminRouteActive,
      isLoggedOut: () => adminState.stage === "logged_out",
      onToken: (tok) => authenticateWithToken(tok, () => { if (isAdminRouteActive() && activeRerender) activeRerender(); }),
      onError: (errMsg) => {
        setBanner(`GitHub 로그인 실패: ${errMsg}`, "err");
        if (isAdminRouteActive() && activeRerender) activeRerender();
      }
    });
  }

  function startOneClickGitHubPopup(rerender) {
    if (window.DILabAuth) {
      activeOAuthPopup = window.DILabAuth.openOAuth("admin", () => {
        adminState.setupOpen = true;
        setBanner(
          "OAuth 중계 주소가 설정되어 있지 않습니다. js/config.js의 oauthApiOrigin 설정을 확인해 주세요.",
          "info"
        );
        rerender();
      });
      return;
    }
    const relay = getOAuthRelayUrl();
    if (!relay) {
      adminState.setupOpen = true;
      setBanner(
        "OAuth 중계 주소가 설정되어 있지 않습니다. js/config.js의 oauthApiOrigin 설정을 확인해 주세요.",
        "info"
      );
      rerender();
      return;
    }
    window.location.assign(`${relay.replace(/\/+$/, "")}/auth?origin=${encodeURIComponent(window.location.origin)}&next=admin`);
  }

  async function authenticateWithToken(rawToken, rerender, authOpts) {
    const cleanTok = String(rawToken || "").trim();
    const clearLocalDrafts = Boolean(authOpts && authOpts.clearLocalDrafts);
    const startGen = window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function" ? window.DILabAuth.getAuthGen() : 0;
    const isStale = () => window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function" && window.DILabAuth.getAuthGen() !== startGen;
    if (!cleanTok) {
      setBanner("로그인 인증 정보가 비어 있습니다.", "err");
      rerender();
      return;
    }

    adminState.token = cleanTok;
    adminState.lastAutoCheckedToken = cleanTok;
    adminState.stage = "checking";
    setBanner("GitHub 계정 및 dilab-pnu 조직원·Maintainer 승인 상태를 확인 중입니다...", "info");
    rerender();

    try {
      const userRes = await fetch("https://api.github.com/user", {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          Authorization: `Bearer ${cleanTok}`
        }
      });
      const user = await userRes.json().catch(() => null);
      if (isStale()) return;
      if (!userRes.ok || !user || !user.login) {
        const err = new Error((user && user.message) || `GitHub API ${userRes.status}`);
        err.status = userRes.status;
        throw err;
      }
      const rawScopes = userRes.headers.get("X-OAuth-Scopes");
      if (rawScopes !== null) {
        const scopeList = rawScopes.split(",").map((s) => s.trim()).filter(Boolean);
        if (!scopeList.includes("repo") && !scopeList.includes("public_repo")) {
          adminState.token = "";
          adminState.stage = "logged_out";
          setBanner(
            "캘린더·게시판 전용 읽기 권한으로 로그인되어 있습니다. 웹사이트 편집을 위해 아래 버튼으로 관리자 권한 로그인을 한 번 더 진행해 주세요.",
            "info"
          );
          rerender();
          return;
        }
      }
      adminState.user = { login: user.login, avatar_url: user.avatar_url, name: user.name || user.login };

      // 1. Check dilab-pnu Organization membership & role
      let inOrg = false;
      let isOrgAdmin = false;
      try {
        const orgMem = await ghFetch(`/user/memberships/orgs/${ORG_NAME}`);
        if (orgMem && orgMem.state === "active") {
          inOrg = true;
          isOrgAdmin = orgMem.role === "admin";
        }
      } catch (errOrg) {
        // Fallback check via public/org members endpoint
        try {
          await ghFetch(`/orgs/${ORG_NAME}/members/${encodeURIComponent(user.login)}`);
          inOrg = true;
        } catch (_) {}
      }

      // 2. Check repository info & explicit publish branch
      const repoInfo = await ghFetch(`/repos/${REPO_SLUG}`);
      if (isStale()) return;
      adminState.branch = PUBLISH_BRANCH;
      const perms = repoInfo.permissions || {};

      // 3. Check membership & role in 'website-editors' team (Maintainer vs Approved Member)
      let teamRole = null; // "maintainer" | "member" | null
      try {
        const tm = await ghFetch(
          `/orgs/${ORG_NAME}/teams/${EDITORS_TEAM}/memberships/${encodeURIComponent(user.login)}`
        );
        if (tm && tm.state === "active") {
          teamRole = tm.role; // "maintainer" or "member"
        }
      } catch (_) {}

      const isOwner = Boolean(isOrgAdmin || perms.admin);
      const isMaintainer = Boolean(isOwner || teamRole === "maintainer" || perms.maintain);
      const isApprovedEditor = Boolean(isMaintainer || teamRole === "member" || perms.push);
      adminState.isOwner = isOwner;

      if (!inOrg && !isApprovedEditor) {
        adminState.token = "";
        adminState.stage = "logged_out";
        setBanner(
          `접근 불가: @${user.login} 계정은 '${ORG_NAME}' GitHub Organization 소속 조직원이 아닙니다. 먼저 Maintainer에게 조직 초대를 요청해 주세요.`,
          "err"
        );
        rerender();
        return;
      }

      if (isStale()) return;
      if (window.DILabAuth && typeof window.DILabAuth.saveToken === "function") {
        window.DILabAuth.saveToken(cleanTok);
      } else {
        try {
          localStorage.setItem("dilab_gh_token", cleanTok);
          sessionStorage.setItem("dilab_gh_token", cleanTok);
        } catch (_) {}
      }

      if (!isApprovedEditor) {
        // Active member of dilab-pnu, waiting for Maintainer approval!
        adminState.stage = "unapproved_org_member";
        adminState.role = "pending_org";
        // Check if they already submitted an open approval request issue
        try {
          const issues = await ghFetch(`/repos/${REPO_SLUG}/issues?state=open&per_page=50`);
          adminState.requestSubmitted = issues.some(
            (iss) => iss.user && iss.user.login === user.login && String(iss.title).includes("[편집승인요청]")
          );
        } catch (_) {}
        setBanner("", "info");
        rerender();
        return;
      }

      // Approved Editor or Maintainer!
      adminState.role = isMaintainer ? "maintainer" : "editor";
      adminState.stage = "editor";
      adminState.teamLoaded = false;
      adminState.visitsLoaded = false;
      adminState.visitsLoading = false;
      adminState.visitsError = "";
      adminState.visitsData = null;
      adminState.syncFailed = false;
      adminState.baseDomainShas = {};
      adminState.baseDomainText = {};
      adminState.loadedDomains = [];

      // Sync freshest content/*.json domains directly from GitHub and retain per-file SHAs for optimistic locking
      try {
        const synced = await Promise.all(
          CONTENT_DOMAINS.map(async (domain) => {
            const filePath = DOMAIN_FILES[domain];
            const fileData = await ghFetch(
              `/repos/${REPO_SLUG}/contents/${encodeRepoPath(filePath)}?ref=${encodeURIComponent(adminState.branch)}`
            );
            let rawContentB64 = fileData && fileData.content ? fileData.content : "";
            if (!rawContentB64 && fileData && fileData.sha) {
              const blob = await ghFetch(`/repos/${REPO_SLUG}/git/blobs/${encodeURIComponent(fileData.sha)}`);
              rawContentB64 = (blob && blob.content) || "";
            }
            if (!fileData || !fileData.sha || !rawContentB64) {
              throw new Error(`${filePath} 콘텐츠 또는 SHA가 비어 있습니다.`);
            }
            const parsed = JSON.parse(base64ToUtf8(rawContentB64));
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error(`${filePath} JSON 형식이 올바르지 않습니다.`);
            }
            for (const key of DOMAIN_KEYS[domain]) {
              if (!(key in parsed)) {
                throw new Error(`${filePath}에 필수 키 '${key}'가 누락되었습니다.`);
              }
            }
            return { domain, sha: fileData.sha, parsed };
          })
        );
        if (isStale()) return;

        for (const item of synced) {
          if (window.DILabContent && typeof window.DILabContent.applyDomainData === "function") {
            window.DILabContent.applyDomainData(item.domain, item.parsed);
          } else {
            const patch = {};
            for (const k of DOMAIN_KEYS[item.domain]) patch[k] = item.parsed[k];
            Object.assign(window.LAB_DATA, patch);
          }
          adminState.baseDomainShas[item.domain] = item.sha;
          adminState.baseDomainText[item.domain] = serializeDomainJson(item.domain);
          adminState.loadedDomains.push(item.domain);
        }
        if (window.DILabContent && typeof window.DILabContent.saveCoreSnapshotFromLabData === "function") {
          window.DILabContent.saveCoreSnapshotFromLabData();
        }
        if (clearLocalDrafts) {
          adminState.dirty = false;
          adminState.pendingUploads = {};
        }
      } catch (syncErr) {
        if (isStale()) return;
        adminState.syncFailed = true;
        setBanner(
          `주의: 최신 content/*.json 동기화에 실패했습니다 (${syncErr.message}). 다른 편집자 변경분을 덮어쓰지 않도록 '다시 동기화' 후 저장해 주세요.`,
          "err"
        );
        rerender();
        return;
      }

      // If Maintainer, pre-load org members & pending requests so badge count shows immediately!
      if (isMaintainer) {
        loadOrgAndTeamApprovals(rerender);
      }

      setBanner(
        `✓ 환영합니다, @${user.login} 님! (${
          isMaintainer ? "Maintainer · 승인관리자" : "조직원 편집자"
        }) 모든 메뉴(멤버·논문·뉴스·갤러리·사이트 콘텐츠)를 자유롭게 수정하고 우측 상단 '사이트에 저장·배포'를 누르세요.`,
        "ok"
      );
      rerender();
    } catch (e) {
      if (isStale()) return;
      adminState.token = "";
      adminState.stage = "logged_out";
      if (e && e.status === 401) {
        if (window.DILabAuth && typeof window.DILabAuth.clearGhTokenOnly === "function") {
          window.DILabAuth.clearGhTokenOnly();
        } else {
          try {
            sessionStorage.removeItem("dilab_gh_token");
            localStorage.removeItem("dilab_gh_token");
          } catch (_) {}
        }
      }
      setBanner(`로그인 확인 실패: ${e.message}`, "err");
      rerender();
    }
  }

  // Auto-restore saved session token (persistent across PWA restarts & multi-layer storage)
  try {
    const savedTok =
      (window.DILabAuth && window.DILabAuth.readToken()) ||
      localStorage.getItem("dilab_gh_token") ||
      sessionStorage.getItem("dilab_gh_token");
    if (savedTok) {
      if (window.DILabAuth) {
        window.DILabAuth.saveToken(savedTok);
      } else {
        try {
          localStorage.setItem("dilab_gh_token", savedTok);
          sessionStorage.setItem("dilab_gh_token", savedTok);
        } catch (_) {}
      }
      setTimeout(() => {
        if (activeRerender && adminState.stage === "logged_out" && savedTok !== adminState.lastAutoCheckedToken) {
          adminState.lastAutoCheckedToken = savedTok;
          authenticateWithToken(savedTok, activeRerender);
        }
      }, 60);
    } else if (window.DILabAuth && typeof window.DILabAuth.restoreSessionAsync === "function") {
      window.DILabAuth.restoreSessionAsync().then((restored) => {
        const ghTok = restored && restored.ghToken;
        if (ghTok && activeRerender && adminState.stage === "logged_out" && ghTok !== adminState.lastAutoCheckedToken) {
          adminState.lastAutoCheckedToken = ghTok;
          authenticateWithToken(ghTok, activeRerender);
        }
      });
    }
  } catch (_) {}

  async function submitApprovalRequest(rerender) {
    if (!adminState.user || !adminState.token) return;
    try {
      await ghFetch(`/repos/${REPO_SLUG}/issues`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `[편집승인요청] @${adminState.user.login} 웹사이트 수정 권한 요청`,
          body: `\`${ORG_NAME}\` 조직원 **@${adminState.user.login}** (${adminState.user.name}) 님이 연구실 웹사이트(\`${SITE_ORIGIN}/#admin\`) 편집 승인을 요청했습니다.\n\nMaintainer가 \`#admin\` &rarr; **조직원 편집 승인** 탭에서 **[✓ 승인]** 버튼만 누르면 즉시 활성화됩니다.`
        })
      });
      adminState.requestSubmitted = true;
      setBanner("✓ Maintainer에게 편집 승인 요청을 전송했습니다! 승인 후 새로고침하면 바로 편집 화면이 열립니다.", "ok");
      rerender();
    } catch (e) {
      setBanner(`승인 요청 전송 실패: ${e.message}`, "err");
      rerender();
    }
  }

  async function loadOrgAndTeamApprovals(rerender) {
    if (adminState.stage !== "editor" || adminState.role !== "maintainer") return;
    try {
      const [members, teamMembers, maintainers, openIssues] = await Promise.all([
        ghFetch(`/orgs/${ORG_NAME}/members?per_page=100`).catch(() => []),
        ghFetch(`/orgs/${ORG_NAME}/teams/${EDITORS_TEAM}/members?role=member&per_page=100`).catch(() => []),
        ghFetch(`/orgs/${ORG_NAME}/teams/${EDITORS_TEAM}/members?role=maintainer&per_page=100`).catch(() => []),
        ghFetch(`/repos/${REPO_SLUG}/issues?state=open&per_page=50`).catch(() => [])
      ]);

      const maintSet = new Set((maintainers || []).map((m) => m.login));
      const edSet = new Set((teamMembers || []).map((m) => m.login));

      adminState.orgMembers = (members || []).map((m) => ({
        login: m.login,
        avatar_url: m.avatar_url,
        teamRole: maintSet.has(m.login) ? "maintainer" : edSet.has(m.login) ? "member" : null
      }));

      adminState.pendingIssues = (openIssues || [])
        .filter((iss) => String(iss.title).includes("[편집승인요청]"))
        .map((iss) => ({
          number: iss.number,
          title: iss.title,
          userLogin: iss.user ? iss.user.login : "",
          avatar_url: iss.user ? iss.user.avatar_url : ""
        }));

      adminState.teamLoaded = true;
      rerender();
    } catch (e) {
      adminState.teamLoaded = true;
      rerender();
    }
  }

  async function approveOrgMember(username, roleToGrant, rerender) {
    const clean = String(username || "").trim().replace(/^@/, "");
    if (!clean) return;
    const targetRole = roleToGrant === "maintainer" ? "maintainer" : "member";
    try {
      await ghFetch(`/orgs/${ORG_NAME}/teams/${EDITORS_TEAM}/memberships/${encodeURIComponent(clean)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: targetRole })
      });

      // Automatically close any open approval request issue from this user
      for (const iss of adminState.pendingIssues) {
        if (iss.userLogin.toLowerCase() === clean.toLowerCase()) {
          await ghFetch(`/repos/${REPO_SLUG}/issues/${iss.number}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ state: "closed" })
          }).catch(() => {});
        }
      }

      setBanner(
        targetRole === "maintainer"
          ? `✓ @${clean} 님을 Maintainer(승인관리자)로 지정했습니다!`
          : `✓ @${clean} 님의 웹사이트 편집 권한을 승인했습니다! 이제 @${clean} 님도 로그인 즉시 모든 내용을 수정할 수 있습니다.`,
        "ok"
      );
      await loadOrgAndTeamApprovals(rerender);
    } catch (e) {
      setBanner(`승인 처리 실패: ${e.message}`, "err");
      rerender();
    }
  }

  async function approveAllUnapprovedOrgMembers(rerender) {
    const pending = (adminState.orgMembers || []).filter((m) => !m.teamRole && m.login);
    if (!pending.length) {
      setBanner("이미 모든 dilab-pnu 조직원이 웹사이트 편집 권한을 보유하고 있습니다.", "info");
      rerender();
      return;
    }
    if (!confirm(`미승인 ${ORG_NAME} 조직원 ${pending.length}명 전체에게 웹사이트 편집 권한을 부여하시겠습니까?`)) {
      return;
    }
    let okCount = 0;
    const failed = [];
    for (const m of pending) {
      try {
        await ghFetch(`/orgs/${ORG_NAME}/teams/${EDITORS_TEAM}/memberships/${encodeURIComponent(m.login)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "member" })
        });
        for (const iss of adminState.pendingIssues) {
          if (iss.userLogin.toLowerCase() === m.login.toLowerCase()) {
            await ghFetch(`/repos/${REPO_SLUG}/issues/${iss.number}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ state: "closed" })
            }).catch(() => {});
          }
        }
        okCount += 1;
      } catch (e) {
        failed.push(`@${m.login}(${e.message})`);
      }
    }
    if (failed.length) {
      setBanner(`일괄 권한 부여: ${okCount}명 완료, 실패 ${failed.length}명 (${failed.join(", ")})`, "err");
    } else {
      setBanner(`✓ 미승인 조직원 ${okCount}명 전원에게 웹사이트 편집 권한을 부여했습니다!`, "ok");
    }
    await loadOrgAndTeamApprovals(rerender);
  }

  async function revokeOrgMember(username, rerender) {
    const clean = String(username || "").trim().replace(/^@/, "");
    if (!clean || !confirm(`@${clean} 님의 웹사이트 편집 권한을 해제하시겠습니까?`)) return;
    try {
      await ghFetch(`/orgs/${ORG_NAME}/teams/${EDITORS_TEAM}/memberships/${encodeURIComponent(clean)}`, {
        method: "DELETE"
      });
      // Immediately revoke any 180-day lab sessions issued for the removed editor.
      const relay = getOAuthRelayUrl();
      if (relay && adminState.token) {
        try {
          await fetch(`${relay.replace(/\/+$/, "")}/session/logout`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${adminState.token}`
            },
            body: JSON.stringify({ login: clean })
          });
        } catch (_) {}
      }
      setBanner(`✓ @${clean} 님의 웹사이트 편집 권한이 해제되었습니다.`, "ok");
      await loadOrgAndTeamApprovals(rerender);
    } catch (e) {
      setBanner(`권한 해제 실패: ${e.message}`, "err");
      rerender();
    }
  }

  async function inviteOrgMember(usernameInput, autoApproveEditor, rerender) {
    const clean = String(usernameInput || "").trim().replace(/^@/, "");
    if (!clean) return;
    try {
      const targetUser = await ghFetch(`/users/${encodeURIComponent(clean)}`);
      const teamInfo = await ghFetch(`/orgs/${ORG_NAME}/teams/${EDITORS_TEAM}`).catch(() => null);
      const bodyPayload = { invitee_id: targetUser.id, role: "direct_member" };
      if (autoApproveEditor && teamInfo && teamInfo.id) {
        bodyPayload.team_ids = [teamInfo.id];
      }
      await ghFetch(`/orgs/${ORG_NAME}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload)
      });
      setBanner(
        `✓ @${clean} 님을 '${ORG_NAME}' 조직원${
          autoApproveEditor ? " + 웹사이트 편집 승인자" : ""
        }로 초대했습니다! 상대방이 GitHub 초대 알림을 수락하면 바로 로그인할 수 있습니다.`,
        "ok"
      );
      await loadOrgAndTeamApprovals(rerender);
    } catch (e) {
      setBanner(`조직 초대 실패: ${e.message}`, "err");
      rerender();
    }
  }

  function serializeDomainJson(domain) {
    const keys = DOMAIN_KEYS[domain];
    if (!keys) throw new Error(`알 수 없는 콘텐츠 도메인입니다: ${domain}`);
    const payload = {};
    for (const k of keys) {
      payload[k] = window.LAB_DATA ? window.LAB_DATA[k] : undefined;
    }
    return JSON.stringify(payload, null, 2) + "\n";
  }

  function getDirtyDomains() {
    const dirty = [];
    for (const domain of adminState.loadedDomains) {
      if (!adminState.baseDomainShas[domain]) continue;
      if (serializeDomainJson(domain) !== adminState.baseDomainText[domain]) {
        dirty.push(domain);
      }
    }
    return dirty;
  }

  function downloadContentBackup() {
    const snapshot = {};
    for (const domain of CONTENT_DOMAINS) {
      const obj = {};
      for (const k of DOMAIN_KEYS[domain]) {
        obj[k] = window.LAB_DATA ? window.LAB_DATA[k] : undefined;
      }
      snapshot[DOMAIN_FILES[domain]] = obj;
    }
    const blob = new Blob([JSON.stringify(snapshot, null, 2) + "\n"], {
      type: "application/json;charset=utf-8"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "dilab-content-backup.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  function encodeRepoPath(filePath) {
    const clean = String(filePath || "").replace(/^\/+/, "");
    const parts = clean.split("/");
    if (!clean || parts.some((seg) => !seg || seg === "." || seg === "..")) {
      throw new Error(`유효하지 않은 저장소 경로입니다: ${filePath}`);
    }
    return parts.map(encodeURIComponent).join("/");
  }

  function encodeBranchRef(branchName) {
    const clean = String(branchName || "").trim().replace(/^\/+|\/+$/g, "");
    const parts = clean.split("/");
    if (!clean || parts.some((seg) => !seg || seg === "." || seg === "..")) {
      throw new Error(`유효하지 않은 브랜치 이름입니다: ${branchName}`);
    }
    return parts.map(encodeURIComponent).join("/");
  }

  async function resolveRemoteBlobShas(repoSlug, headCommitSha, baseTreeSha, paths, requestFn) {
    const result = {};
    const uniquePaths = Array.from(new Set((paths || []).filter(Boolean)));
    if (!uniquePaths.length) return result;

    const treeCache = new Map();
    async function loadTree(treeSha) {
      if (treeCache.has(treeSha)) return treeCache.get(treeSha);
      const data = await requestFn(
        `/repos/${repoSlug}/git/trees/${encodeURIComponent(treeSha)}`
      );
      treeCache.set(treeSha, data || null);
      return data || null;
    }

    async function fallbackViaContents(filePath) {
      try {
        const fileMeta = await requestFn(
          `/repos/${repoSlug}/contents/${encodeRepoPath(filePath)}?ref=${encodeURIComponent(headCommitSha)}`
        );
        if (Array.isArray(fileMeta) || (fileMeta && fileMeta.type && fileMeta.type !== "file")) {
          return "__NON_BLOB_ENTRY__";
        }
        return (fileMeta && fileMeta.sha) || null;
      } catch (err) {
        if (err && err.status === 404) return null;
        throw err;
      }
    }

    for (const rawPath of uniquePaths) {
      const normalized = String(rawPath).replace(/^\/+/, "");
      const segments = normalized.split("/");
      let curTreeSha = baseTreeSha;
      let resolved = false;

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const isLast = i === segments.length - 1;
        const treeData = await loadTree(curTreeSha);
        if (!treeData || treeData.truncated || !Array.isArray(treeData.tree)) {
          result[normalized] = await fallbackViaContents(normalized);
          resolved = true;
          break;
        }
        const entry = treeData.tree.find((item) => item && item.path === seg);
        if (!entry) {
          result[normalized] = null;
          resolved = true;
          break;
        }
        if (isLast) {
          result[normalized] = entry.type === "blob" ? entry.sha || null : "__NON_BLOB_ENTRY__";
          resolved = true;
        } else {
          if (entry.type !== "tree" || !entry.sha) {
            result[normalized] = null;
            resolved = true;
            break;
          }
          curTreeSha = entry.sha;
        }
      }
      if (!resolved) {
        result[normalized] = null;
      }
    }

    return result;
  }

  async function commitFilesAtomically(options) {
    const repoSlug = (options && options.repo) || REPO_SLUG;
    const branch = (options && options.branch) || adminState.branch || PUBLISH_BRANCH;
    const message = String((options && options.message) || "chore: update lab website via admin studio");
    const expectedBlobShas = (options && options.expectedBlobShas) || {};
    const maxRetries =
      options && Number.isInteger(options.maxRetries) && options.maxRetries >= 0
        ? options.maxRetries
        : 3;
    const requestFn = (options && options.requestFn) || ghFetch;
    const rawFiles = (options && options.files) || [];
    const blobConcurrency = 4;

    if (!rawFiles.length) {
      throw new Error("커밋할 변경 파일이 없습니다.");
    }

    // Validate and deduplicate target file paths (last entry wins per path)
    const fileMap = new Map();
    for (const f of rawFiles) {
      const normalizedPath = String((f && f.path) || "").replace(/^\/+/, "");
      encodeRepoPath(normalizedPath);
      if (typeof (f && f.contentBase64) !== "string") {
        throw new Error(`파일 인코딩 데이터가 누락되었습니다: ${normalizedPath}`);
      }
      fileMap.set(normalizedPath, { path: normalizedPath, contentBase64: f.contentBase64 });
    }
    const files = Array.from(fileMap.values());
    const expectedMap = new Map();
    for (const rawKey of Object.keys(expectedBlobShas)) {
      const normalized = String(rawKey || "").replace(/^\/+/, "");
      encodeRepoPath(normalized);
      const val = expectedBlobShas[rawKey];
      if (val !== undefined) {
        expectedMap.set(normalized, val);
      }
    }
    const expectedPaths = Array.from(expectedMap.keys());

    const branchRefPath = `/repos/${repoSlug}/git/ref/heads/${encodeBranchRef(branch)}`;
    const patchRefPath = `/repos/${repoSlug}/git/refs/heads/${encodeBranchRef(branch)}`;

    let blobShaByPath = null;

    async function ensureBlobsCreated() {
      if (blobShaByPath) return blobShaByPath;
      const created = {};
      let cursor = 0;
      let failed = false;
      const workerCount = Math.min(blobConcurrency, files.length);
      async function worker() {
        while (!failed && cursor < files.length) {
          const idx = cursor++;
          const file = files[idx];
          try {
            const blobRes = await requestFn(`/repos/${repoSlug}/git/blobs`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                content: file.contentBase64,
                encoding: "base64"
              })
            });
            if (!blobRes || !blobRes.sha) {
              throw new Error(`Git Blob 생성 실패 (${file.path})`);
            }
            created[file.path] = blobRes.sha;
          } catch (err) {
            failed = true;
            throw err;
          }
        }
      }
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
      blobShaByPath = created;
      return blobShaByPath;
    }

    let lastHeadCommitSha = "";
    let lastFailedPatchErr = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      // 1. Read current branch HEAD commit & its base tree
      const refData = await requestFn(branchRefPath);
      const headCommitSha = refData && refData.object && refData.object.sha;
      if (!headCommitSha) {
        throw new Error(`브랜치 HEAD(${branch})를 확인할 수 없습니다.`);
      }

      // If a previous PATCH failed with 409/422 and HEAD did NOT advance, it is not a ref race
      // (e.g. branch protection / rule violation); abort immediately without creating orphan commits.
      if (attempt > 0 && lastFailedPatchErr && headCommitSha === lastHeadCommitSha) {
        throw lastFailedPatchErr;
      }

      const headCommit = await requestFn(
        `/repos/${repoSlug}/git/commits/${encodeURIComponent(headCommitSha)}`
      );
      const baseTreeSha = headCommit && headCommit.tree && headCommit.tree.sha;
      if (!baseTreeSha) {
        throw new Error(`HEAD 커밋(${headCommitSha.slice(0, 7)}) 트리를 확인할 수 없습니다.`);
      }

      // 2. Verify only dirty tracked files against remote blob SHAs (fail fast before uploading blobs)
      if (expectedPaths.length) {
        const remoteShas = await resolveRemoteBlobShas(
          repoSlug,
          headCommitSha,
          baseTreeSha,
          expectedPaths,
          requestFn
        );
        const conflictPaths = [];
        for (const p of expectedPaths) {
          const expected = expectedMap.get(p);
          const actual = remoteShas[p] === undefined ? null : remoteShas[p];
          if (actual !== expected) {
            conflictPaths.push(p);
          }
        }
        if (conflictPaths.length) {
          const conflictErr = new Error(
            `원격 저장소에서 같은 파일이 먼저 수정되었습니다: ${conflictPaths.join(", ")}`
          );
          conflictErr.status = 409;
          conflictErr.code = "FILE_CONFLICT";
          conflictErr.conflictPaths = conflictPaths;
          throw conflictErr;
        }
      }

      // 3. Create blobs once and reuse across non-fast-forward retries
      const blobs = await ensureBlobsCreated();

      // 4. Build single tree + single commit on current HEAD
      const treeEntries = files.map((file) => ({
        path: file.path,
        mode: "100644",
        type: "blob",
        sha: blobs[file.path]
      }));
      const newTree = await requestFn(`/repos/${repoSlug}/git/trees`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base_tree: baseTreeSha,
          tree: treeEntries
        })
      });
      if (!newTree || !newTree.sha) {
        throw new Error("Git Tree 생성에 실패했습니다.");
      }

      const newCommit = await requestFn(`/repos/${repoSlug}/git/commits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          tree: newTree.sha,
          parents: [headCommitSha]
        })
      });
      if (!newCommit || !newCommit.sha) {
        throw new Error("Git Commit 생성에 실패했습니다.");
      }

      // 5. Fast-forward branch ref atomically (never force-push)
      try {
        await requestFn(patchRefPath, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sha: newCommit.sha,
            force: false
          })
        });
        return {
          commitSha: newCommit.sha,
          treeSha: newTree.sha,
          blobShas: Object.assign({}, blobs),
          retries: attempt
        };
      } catch (patchErr) {
        const isRefRace = patchErr && (patchErr.status === 409 || patchErr.status === 422);
        if (isRefRace && attempt < maxRetries) {
          lastHeadCommitSha = headCommitSha;
          lastFailedPatchErr = patchErr;
          continue;
        }
        if (isRefRace && attempt > 0) {
          patchErr.code = "REF_CONFLICT_RETRY_EXHAUSTED";
        }
        throw patchErr;
      }
    }

    const exhaustedErr = new Error("브랜치 업데이트 재시도 한도를 초과했습니다.");
    exhaustedErr.status = 409;
    exhaustedErr.code = "REF_CONFLICT_RETRY_EXHAUSTED";
    throw exhaustedErr;
  }

  window.DILabAdminGit = Object.freeze({
    encodeRepoPath,
    encodeBranchRef,
    resolveRemoteBlobShas,
    commitFilesAtomically
  });

  async function publishChangesToGitHub(rerender) {
    if (adminState.saving) return;
    if (adminState.stage === "local_preview") {
      adminState.dirty = false;
      setBanner("로컬 미리보기 모드: 현재 탭에 변경사항이 즉시 반영되었습니다!", "ok");
      rerender();
      return;
    }
    if (adminState.stage !== "editor" || !adminState.token) {
      setBanner("먼저 승인된 계정으로 로그인해 주세요.", "err");
      rerender();
      return;
    }
    if (adminState.syncFailed || !adminState.loadedDomains.length) {
      setBanner("최신 content/*.json SHA를 확인하지 못했습니다. 상단 '다시 동기화' 후 저장해 주세요.", "err");
      rerender();
      return;
    }

    const dirtyDomains = getDirtyDomains();
    const committedUploads = [];
    const filesToCommit = [];
    for (const upPath of Object.keys(adminState.pendingUploads)) {
      const item = adminState.pendingUploads[upPath];
      if (!item || typeof item.base64 !== "string") continue;
      committedUploads.push({ path: upPath, item });
      filesToCommit.push({ path: upPath, contentBase64: item.base64 });
    }

    const committedDomainTexts = {};
    const expectedBlobShas = {};
    for (const domain of dirtyDomains) {
      const filePath = DOMAIN_FILES[domain];
      const text = serializeDomainJson(domain);
      committedDomainTexts[domain] = text;
      expectedBlobShas[filePath] = adminState.baseDomainShas[domain];
      filesToCommit.push({
        path: filePath,
        contentBase64: utf8ToBase64(text)
      });
    }

    if (!filesToCommit.length) {
      adminState.dirty = false;
      setBanner("변경된 콘텐츠 파일이 없어 커밋을 생략했습니다.", "info");
      rerender();
      return;
    }

    const startGen =
      window.DILabAuth && typeof window.DILabAuth.getAuthGen === "function"
        ? window.DILabAuth.getAuthGen()
        : 0;
    const startToken = adminState.token;
    const myPublishSeq = ++activePublishSeq;
    const isPublishStale = () =>
      (window.DILabAuth &&
        typeof window.DILabAuth.getAuthGen === "function" &&
        window.DILabAuth.getAuthGen() !== startGen) ||
      adminState.stage !== "editor" ||
      adminState.token !== startToken;
    const clearStaleSaving = () => {
      if (activePublishSeq === myPublishSeq) {
        adminState.saving = false;
        if (adminState.stage === "editor" && adminState.token === startToken) {
          adminState.syncFailed = true;
          setBanner(
            "저장 중 다른 탭에서 인증 세션이 갱신되었습니다. 커밋 결과 확인을 위해 상단 '최신 콘텐츠 다시 동기화'를 눌러 주세요.",
            "err"
          );
          rerender();
        }
      }
    };

    adminState.saving = true;
    setBanner(
      `변경된 파일 ${filesToCommit.length}건(${dirtyDomains.join(", ") || "assets"})을 단일 원자적 커밋으로 GitHub에 저장·배포하는 중입니다...`,
      "info"
    );
    rerender();

    try {
      const domainSummary = dirtyDomains.length ? dirtyDomains.join(", ") : "content";
      const commitMsg = committedUploads.length
        ? `chore: update ${domainSummary} and ${committedUploads.length} asset(s) via admin studio`
        : `chore: update ${domainSummary} via admin studio`;

      const result = await commitFilesAtomically({
        repo: REPO_SLUG,
        branch: adminState.branch,
        message: commitMsg,
        files: filesToCommit,
        expectedBlobShas,
        maxRetries: 3
      });

      if (isPublishStale()) {
        clearStaleSaving();
        return;
      }

      // Only mutate baseline SHAs & local snapshots AFTER the atomic ref update has succeeded,
      // preserving any new edits or uploads added while the commit was in flight.
      for (const domain of dirtyDomains) {
        const filePath = DOMAIN_FILES[domain];
        if (result && result.blobShas && result.blobShas[filePath]) {
          adminState.baseDomainShas[domain] = result.blobShas[filePath];
        }
        adminState.baseDomainText[domain] = committedDomainTexts[domain];
      }
      for (let i = 0; i < committedUploads.length; i++) {
        const entry = committedUploads[i];
        if (adminState.pendingUploads[entry.path] === entry.item) {
          delete adminState.pendingUploads[entry.path];
        }
      }
      if (window.DILabContent) {
        if (typeof window.DILabContent.saveCoreSnapshotFromLabData === "function") {
          window.DILabContent.saveCoreSnapshotFromLabData();
        }
        if (typeof window.DILabContent.markPublishedReloadWindow === "function") {
          window.DILabContent.markPublishedReloadWindow(180000);
        }
      }

      let rosterRefreshNote = "";
      let rosterRefreshRejected = false;
      if (dirtyDomains.includes("people") && YHIH_API_ORIGIN) {
        let refreshCtrl = null;
        let refreshTimer = null;
        try {
          const fetchOpts = {
            method: "POST",
            headers: { Authorization: `Bearer ${startToken}` }
          };
          if (typeof AbortController === "function") {
            refreshCtrl = new AbortController();
            fetchOpts.signal = refreshCtrl.signal;
            refreshTimer = setTimeout(() => {
              try { refreshCtrl.abort(); } catch (_) {}
            }, 5000);
          }
          const rRes = await fetch(`${YHIH_API_ORIGIN}/api/roster-refresh`, fetchOpts);
          if (isPublishStale()) {
            clearStaleSaving();
            return;
          }
          if (rRes.ok) {
            rosterRefreshNote = " · YHIH 로스터 즉시 동기화 완료";
          } else {
            let rErr = "";
            try {
              const rJson = await rRes.json();
              if (rJson && rJson.error) rErr = String(rJson.error);
            } catch (_) {}
            if (rRes.status === 422) {
              rosterRefreshRejected = true;
              rosterRefreshNote = ` · ⚠ YHIH 로스터 검증 거부 (HTTP 422${rErr ? `: ${rErr}` : ""}) — 자동 반영되지 않으니 구성원 정보를 수정 후 다시 배포하세요`;
            } else {
              rosterRefreshNote = ` · (YHIH 로스터 갱신 HTTP ${rRes.status}${rErr ? `: ${rErr}` : ""} — 최대 10분 내 자동 반영)`;
            }
          }
        } catch (_) {
          if (isPublishStale()) {
            clearStaleSaving();
            return;
          }
          rosterRefreshNote = " · (YHIH 로스터 즉시 동기화 지연 — 최대 10분 내 자동 반영)";
        } finally {
          if (refreshTimer) clearTimeout(refreshTimer);
        }
      }

      const hasMidFlightChanges =
        getDirtyDomains().length > 0 || Object.keys(adminState.pendingUploads).length > 0;
      adminState.saving = false;
      adminState.dirty = hasMidFlightChanges;
      const retryNote =
        result && result.retries > 0 ? ` (동시 커밋 ${result.retries}회 자동 병합)` : "";
      setBanner(
        hasMidFlightChanges
          ? `✓ 이전 변경사항 배포 완료${retryNote}${rosterRefreshNote}! 저장 도중 추가된 편집본이 남아 있으니 다시 '사이트에 저장·배포'를 눌러 주세요.`
          : `✓ 단일 커밋으로 저장 및 배포 완료${retryNote}${rosterRefreshNote} (${dirtyDomains.map((d) => DOMAIN_FILES[d]).join(", ") || "assets"})! 약 30~60초 내에 ${SITE_ORIGIN}/ 전체에 반영됩니다.`,
        rosterRefreshRejected ? "err" : "ok"
      );
      rerender();
    } catch (e) {
      if (isPublishStale()) {
        clearStaleSaving();
        return;
      }
      adminState.saving = false;
      if (e && e.code === "FILE_CONFLICT") {
        adminState.syncFailed = true;
        const list =
          Array.isArray(e.conflictPaths) && e.conflictPaths.length
            ? ` (${e.conflictPaths.join(", ")})`
            : "";
        setBanner(
          `저장 충돌(409)${list}: 다른 편집자가 먼저 같은 파일을 수정했습니다. 현재 편집본과 첨부 이미지는 그대로 보존되어 있으니 '콘텐츠 백업' 후 상단 '다시 동기화'를 눌러 주세요.`,
          "err"
        );
      } else if (e && e.code === "REF_CONFLICT_RETRY_EXHAUSTED") {
        setBanner(
          `다른 커밋이 연속 발생해 자동 재시도(3회)를 초과했습니다 (${(e && e.message) || "ref conflict"}). 편집 내용과 첨부 이미지는 그대로 보존되어 있으니 잠시 후 '사이트에 저장·배포'를 다시 눌러 주세요.`,
          "err"
        );
      } else {
        setBanner(
          `저장 중 오류 발생 (편집 내용 및 첨부 이미지 보존됨): ${(e && e.message) || e}`,
          "err"
        );
      }
      rerender();
    }
  }

  function resolvePreviewSrc(src) {
    if (!src) return "";
    if (adminState.pendingUploads[src]) return adminState.pendingUploads[src].previewUrl;
    return src;
  }
  window.__dilabResolveAsset = resolvePreviewSrc;

  function renderLoginGate() {
    const isLocalHost =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    const relayConfigured = Boolean(getOAuthRelayUrl());

    return `
      <div class="container admin-shell">
        <div class="admin-gate-card">
          <div class="admin-gate-badge">DILAB-PNU ORGANIZATION · ALL LAB MEMBERS</div>
          <h1 class="admin-gate-title">연구실 웹사이트 편집자 로그인</h1>
          <p class="admin-gate-desc">
            <strong><code>dilab-pnu</code> GitHub 조직원 전체</strong>가 별도의 토큰 발급 없이 GitHub 1초 로그인만으로
            멤버 프로필·논문·뉴스·갤러리·사이트 콘텐츠를 수정·배포할 수 있습니다.
          </p>

          ${
            adminState.statusMsg
              ? `<div class="admin-alert ${adminState.statusType}">${esc(adminState.statusMsg)}</div>`
              : ""
          }

          <div class="admin-oauth-hero">
            <button type="button" class="admin-gh-oauth-btn" id="adm-oauth-popup-btn">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.09 3.29 9.4 7.86 10.93.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.39-3.88-1.39-.52-1.33-1.28-1.68-1.28-1.68-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.7 5.39-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/>
              </svg>
              <span>GitHub 계정으로 1초 로그인</span>
            </button>
            ${
              isLocalHost
                ? `<button type="button" class="sim-btn secondary" id="adm-local-preview-btn" style="padding:11px 16px;">로컬 테스트 열기</button>`
                : ""
            }
          </div>

          <details class="admin-help-box" id="adm-setup-details" ${adminState.setupOpen ? "open" : ""}>
            <summary>비상용 개인 토큰 접속 ${relayConfigured ? "(OAuth 연동됨 ✓)" : "(js/config.js 확인 필요)"}</summary>
            <div style="margin-top:12px;display:flex;flex-direction:column;gap:10px;">
              <p style="margin:0;">
                OAuth 중계 주소는 보안상 <code>js/config.js</code>에서만 관리됩니다.
                현재 설정: <code>${esc(getOAuthRelayUrl() || "미설정")}</code>
              </p>
              <label class="admin-field">
                <span>Maintainer 비상용 토큰 접속 (OAuth 장애 시에만 사용)</span>
                <input type="password" id="adm-token-input" placeholder="ghp_... 또는 github_pat_...">
              </label>
              <div>
                <button type="button" class="sim-btn secondary" id="adm-fallback-login-btn">비상용 토큰으로 Maintainer 접속</button>
              </div>
            </div>
          </details>
        </div>
      </div>
    `;
  }

  function renderPendingApprovalScreen() {
    const u = adminState.user || { login: "member", avatar_url: "" };
    return `
      <div class="container admin-shell">
        <div class="admin-gate-card" style="text-align:center;">
          ${
            u.avatar_url
              ? `<img src="${esc(u.avatar_url)}" alt="" style="width:64px;height:64px;border-radius:50%;margin:0 auto 12px;border:2px solid var(--border);">`
              : ""
          }
          <div class="admin-gate-badge">✓ DILAB-PNU ORGANIZATION MEMBER VERIFIED</div>
          <h1 class="admin-gate-title">안녕하세요, @${esc(u.login)} 님!</h1>
          <p class="admin-gate-desc">
            <code>${ORG_NAME}</code> 조직원임이 확인되었습니다.<br>
            웹사이트 내용 수정을 위해 <strong>Maintainer(관리자)의 1회 승인</strong>이 필요합니다.
          </p>

          ${
            adminState.statusMsg
              ? `<div class="admin-alert ${adminState.statusType}">${esc(adminState.statusMsg)}</div>`
              : ""
          }

          ${
            adminState.requestSubmitted
              ? `<div class="admin-alert ok">이미 Maintainer에게 편집 승인 요청이 전달되었습니다! Maintainer가 승인한 뒤 이 페이지를 새로고침하면 즉시 모든 편집 메뉴가 열립니다.</div>`
              : `<button type="button" class="sim-btn" id="adm-req-approve-btn" style="padding:11px 22px;font-size:15px;">Maintainer에게 편집 권한 승인 요청하기</button>`
          }

          <div style="margin-top:18px;">
            <button type="button" class="filter-btn" id="adm-recheck-btn">승인 상태 다시 확인</button>
            <button type="button" class="filter-btn" id="adm-logout-btn" style="margin-left:6px;">로그아웃</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderPubListRowsHtml(D) {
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

  function renderPublicationsTab(D) {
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

  function renderNewsTab(D) {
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

  function getEditingMemberRef(D) {
    if (!adminState.editingMem) return null;
    const { gi, mi } = adminState.editingMem;
    if (!D.memberGroups[gi] || !D.memberGroups[gi].members[mi]) {
      adminState.editingMem = null;
      adminState.memberPhotoRemoved = false;
      return null;
    }
    return { gi, mi, member: D.memberGroups[gi].members[mi] };
  }

  function renderMembersTab(D) {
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
          <strong>${ORG_NAME} 조직원 전체 편집 가능</strong> · 멤버 이름·소속 과정·사진·연구 키워드·학력·이력·이메일·링크·졸업생 정보를 모두 수정할 수 있습니다. (지도교수 프로필은 별도 메뉴)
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

  function renderPhotosTab(D) {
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

  function ensureCmsDefaults(D) {
    if (!D.siteCopy) D.siteCopy = {};
    if (!D.siteCopy.pages) D.siteCopy.pages = {};
    if (!Array.isArray(D.quotes)) D.quotes = [];
    if (!Array.isArray(D.researchAreas)) D.researchAreas = [];
    if (!Array.isArray(D.covers)) D.covers = [];
    if (!D.software) D.software = {};
    if (!D.software.atmos) D.software.atmos = { name: "ATMOS", subtitle: "Atomic Modeling Studio", features: [] };
    if (!D.software.kangd3) D.software.kangd3 = { name: "KANG-D3", subtitle: "GPU DFT-D3 Engine", features: [] };
    return D;
  }

  function renderSiteTab(D) {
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

  function renderMaintainerAccessTab(D) {
    const curRelay = getOAuthRelayUrl();
    return `
      ${
        adminState.pendingIssues.length > 0
          ? `
        <div class="admin-card" style="border-color:#f59e0b;background:#fffbeb;">
          <h2 class="admin-sec-title" style="color:#92400e;">승인 대기 중인 조직원 요청 (${adminState.pendingIssues.length}건)</h2>
          <div class="admin-item-list">
            ${adminState.pendingIssues
              .map(
                (req) => `
              <div class="admin-list-row">
                <div class="admin-list-main" style="display:flex;align-items:center;gap:10px;">
                  ${req.avatar_url ? `<img src="${esc(req.avatar_url)}" alt="" style="width:32px;height:32px;border-radius:50%;">` : ""}
                  <div>
                    <strong>@${esc(req.userLogin)}</strong>
                    <div class="admin-list-sub">${esc(req.title)}</div>
                  </div>
                </div>
                <div class="admin-mini-btns">
                  <button type="button" class="sim-btn" data-approve-member="${esc(req.userLogin)}" data-approve-role="member">✓ 편집 승인</button>
                  <button type="button" class="filter-btn" data-approve-member="${esc(req.userLogin)}" data-approve-role="maintainer">⭐ Maintainer 지정</button>
                </div>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `
          : ""
      }

      <div class="admin-card">
        <div class="admin-cms-box-head" style="margin-bottom:10px;flex-wrap:wrap;gap:10px;">
          <h2 class="admin-sec-title" style="margin:0;"><code>${ORG_NAME}</code> 조직원 목록 및 편집 권한 관리</h2>
          ${
            adminState.stage !== "local_preview" && adminState.orgMembers.some((m) => !m.teamRole)
              ? `<button type="button" class="sim-btn" id="adm-approve-all-org-btn">✓ 미승인 조직원 전체 일괄 권한 부여 (${adminState.orgMembers.filter((m) => !m.teamRole).length}명)</button>`
              : ""
          }
        </div>
        <p style="font-size:14px;color:var(--ink-secondary);margin-bottom:16px;">
          조직원을 <code>${EDITORS_TEAM}</code> 팀에 등록하면 토큰 없이 GitHub 로그인만으로 멤버 정보·논문·뉴스·갤러리·사이트 콘텐츠 전체를 수정·배포할 수 있습니다.
          <strong>⭐ Maintainer 지정</strong>을 누르면 해당 구성원도 다른 연구원을 승인·초대할 수 있습니다.
        </p>
        ${
          adminState.stage !== "local_preview" && adminState.teamLoaded && adminState.orgMembers.length > 0 && !adminState.orgMembers.some((m) => !m.teamRole)
            ? `<div class="admin-alert ok" style="margin-bottom:16px;">✓ 현재 <code>${ORG_NAME}</code> 조직원 ${adminState.orgMembers.length}명 전원이 웹사이트 편집 권한을 보유하고 있습니다.</div>`
            : ""
        }

        ${
          adminState.stage === "local_preview"
            ? `<div class="admin-alert info">로컬 미리보기 모드입니다. 실제 사이트에서 Org Owner 또는 Maintainer로 로그인하면 조직원 실시간 승인·초대·Maintainer 위임이 즉시 작동합니다.</div>`
            : `
          <div class="admin-form-grid cols-2" style="align-items:end;margin-bottom:18px;">
            <label class="admin-field">
              <span>새 연구원을 <code>${ORG_NAME}</code> 조직원 + 편집 승인자로 한 번에 초대 (GitHub 아이디)</span>
              <input type="text" id="adm-org-invite-user" placeholder="예: gaheun-shin">
            </label>
            <div>
              <button type="button" class="sim-btn" id="adm-org-invite-btn">+ 조직 초대 &amp; 즉시 편집 승인</button>
              <a class="sim-btn secondary" style="margin-left:6px;text-decoration:none;" href="https://github.com/orgs/${ORG_NAME}/people" target="_blank" rel="noopener noreferrer">GitHub 조직원 관리 &nearr;</a>
            </div>
          </div>

          <div class="admin-item-list">
            ${adminState.orgMembers
              .map((m) => {
                const isSelf = adminState.user && m.login === adminState.user.login;
                const badge =
                  m.teamRole === "maintainer"
                    ? `<span class="admin-pill grant">⭐ Maintainer (승인권자)</span>`
                    : m.teamRole === "member"
                    ? `<span class="admin-pill award">✓ 승인된 편집자</span>`
                    : `<span class="admin-pill" style="background:#f1f5f9;color:#64748b;">미승인 조직원 (읽기 전용)</span>`;

                return `
                  <div class="admin-list-row">
                    <div class="admin-list-main" style="display:flex;align-items:center;gap:10px;">
                      <img src="${esc(m.avatar_url)}" alt="" style="width:34px;height:34px;border-radius:50%;">
                      <div>
                        <strong>@${esc(m.login)}</strong> ${isSelf ? `<span style="font-size:12px;color:var(--ink-muted);">(나)</span>` : ""}
                        <div class="admin-list-sub" style="margin-top:4px;">${badge}</div>
                      </div>
                    </div>
                    <div class="admin-mini-btns">
                      ${
                        !m.teamRole
                          ? `<button type="button" class="sim-btn" style="padding:5px 12px;font-size:12.5px;" data-approve-member="${esc(m.login)}" data-approve-role="member">✓ 편집 승인</button>`
                          : ""
                      }
                      ${
                        m.teamRole === "member"
                          ? `<button type="button" class="filter-btn" data-approve-member="${esc(m.login)}" data-approve-role="maintainer">⭐ Maintainer 승격</button>`
                          : ""
                      }
                      ${
                        m.teamRole && !isSelf
                          ? `<button type="button" class="filter-btn danger" data-revoke-member="${esc(m.login)}">권한 해제</button>`
                          : ""
                      }
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        `
        }
      </div>

      <div class="admin-card">
        <h2 class="admin-sec-title">1초 GitHub 로그인(OAuth) 중계 주소 정보</h2>
        <p style="font-size:13.5px;color:var(--ink-secondary);margin-bottom:8px;">
          보안을 위해 OAuth Worker 주소는 웹 편집 화면이 아닌 코드 리뷰 대상 파일(<code>js/config.js</code>의 <code>oauthApiOrigin</code>)에서만 변경합니다.
        </p>
        <div class="mono" style="font-size:13px;padding:10px 12px;border-radius:8px;background:var(--surface-soft, #f8fafc);border:1px solid var(--border-subtle, #e2e8f0);">
          ${esc(curRelay || "미설정")}
        </div>
      </div>
    `;
  }

  async function loadSiteVisits(rerender) {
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

  function formatKstVisitTime(isoRaw) {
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

  function buildInviteLink(rawTag, rawRoute) {
    const cleanTag = String(rawTag || "").trim().replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 48);
    const route = /^#[a-z0-9_-]{1,32}$/i.test(String(rawRoute || "")) ? rawRoute : "#playground";
    return cleanTag
      ? `${SITE_ORIGIN}/?ref=${encodeURIComponent(cleanTag)}${route}`
      : `${SITE_ORIGIN}/${route}`;
  }

  function renderVisitorsTab() {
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

  function renderGamesTab(D) {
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

  window.renderDILabAdmin = function renderDILabAdmin() {
    if (window.__dilabAdminInitialTab) {
      const wanted = String(window.__dilabAdminInitialTab);
      if (["publications", "news", "members", "photos", "site", "games", "access", "visitors"].includes(wanted)) {
        adminState.tab = wanted;
      }
      window.__dilabAdminInitialTab = "";
    }
    if (adminState.stage === "logged_out" || adminState.stage === "checking") {
      return renderLoginGate();
    }
    if (adminState.stage === "unapproved_org_member") {
      return renderPendingApprovalScreen();
    }

    const D = window.LAB_DATA;
    const isMaintainer = adminState.role === "maintainer" || adminState.stage === "local_preview";
    const pendingCnt = adminState.pendingIssues.length;

    const tabs = [
      { id: "publications", label: `논문 (${(D.publications || []).length})` },
      { id: "news", label: `뉴스·수상·과제 (${(D.news || []).length})` },
      { id: "members", label: "구성원·졸업생" },
      { id: "photos", label: `갤러리 (${(D.photos || []).length})` },
      { id: "site", label: "사이트 글 · 콘텐츠" },
      { id: "games", label: `게임 (${(D.games || []).filter((g) => g && g.enabled !== false).length}/${(D.games || []).length})` }
    ];
    if (isMaintainer) {
      tabs.push({
        id: "access",
        label: `조직원 편집 승인${pendingCnt > 0 ? ` (${pendingCnt})` : ""}`
      });
      tabs.push({
        id: "visitors",
        label: "방문자 기관 로그"
      });
    }

    if (!isMaintainer && (adminState.tab === "access" || adminState.tab === "visitors")) {
      adminState.tab = "publications";
    }

    let tabHtml = "";
    if (adminState.tab === "publications") tabHtml = renderPublicationsTab(D);
    else if (adminState.tab === "news") tabHtml = renderNewsTab(D);
    else if (adminState.tab === "members") tabHtml = renderMembersTab(D);
    else if (adminState.tab === "photos") tabHtml = renderPhotosTab(D);
    else if (adminState.tab === "site") tabHtml = renderSiteTab(D);
    else if (adminState.tab === "games") tabHtml = renderGamesTab(D);
    else if (adminState.tab === "visitors" && isMaintainer) tabHtml = renderVisitorsTab();
    else if (adminState.tab === "access" && isMaintainer) tabHtml = renderMaintainerAccessTab(D);
    else tabHtml = renderPublicationsTab(D);

    return `
      <div class="container admin-shell">
        <div class="admin-topbar">
          <div>
            <div class="page-eyebrow" style="margin-bottom:4px;">DILAB-PNU CONTENT STUDIO</div>
            <h1 class="page-title" style="font-size:28px;">연구실 사이트 관리자 스튜디오</h1>
            <div style="font-size:13px;color:var(--ink-secondary);margin-top:4px;">
              접속자: <strong>@${esc(adminState.user ? adminState.user.login : "local-admin")}</strong>
              (${isMaintainer ? "⭐ Maintainer" : "✓ 조직원 편집자"})
              · 조직: <span class="mono">${ORG_NAME}</span>
            </div>
          </div>
          <div class="admin-topbar-actions">
            <a href="#calendar" class="sim-btn secondary">연구실 캘린더</a>
            ${
              adminState.isOwner
                ? `<button type="button" class="sim-btn secondary" id="adm-visitor-logs-btn" style="border-color:#0f766e;color:#0f766e;">Google 방문자 기록</button>`
                : ""
            }
            ${
              adminState.syncFailed
                ? `<button type="button" class="sim-btn" id="adm-resync-btn">최신 콘텐츠 다시 동기화</button>`
                : ""
            }
            <button type="button" class="sim-btn ${adminState.dirty ? "pulse-dirty" : ""}" id="adm-publish-btn" ${adminState.saving || adminState.syncFailed ? "disabled" : ""}>
              ${adminState.saving ? "배포 중..." : adminState.dirty ? "변경사항 사이트에 저장·배포 *" : "사이트에 저장·배포"}
            </button>
            <button type="button" class="sim-btn secondary" id="adm-download-btn">콘텐츠 백업</button>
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
    activeRerender = rerender;
    const D = window.LAB_DATA;

    if (adminState.stage === "logged_out") {
      let storedTok = "";
      try {
        storedTok =
          (window.DILabAuth && window.DILabAuth.readToken()) ||
          localStorage.getItem("dilab_gh_token") ||
          sessionStorage.getItem("dilab_gh_token") ||
          "";
      } catch (_) {}
      if (storedTok && storedTok !== adminState.lastAutoCheckedToken) {
        adminState.lastAutoCheckedToken = storedTok;
        authenticateWithToken(storedTok, rerender);
        return;
      }
    }

    const oauthBtn = document.getElementById("adm-oauth-popup-btn");
    if (oauthBtn) {
      oauthBtn.addEventListener("click", () => startOneClickGitHubPopup(rerender));
    }

    const fallbackBtn = document.getElementById("adm-fallback-login-btn");
    if (fallbackBtn) {
      fallbackBtn.addEventListener("click", () => {
        const tok = document.getElementById("adm-token-input").value;
        authenticateWithToken(tok, rerender);
      });
    }

    const localBtn = document.getElementById("adm-local-preview-btn");
    if (localBtn) {
      localBtn.addEventListener("click", () => {
        adminState.stage = "local_preview";
        adminState.role = "maintainer";
        adminState.isOwner = true;
        adminState.user = { login: "local-maintainer" };
        setBanner("로컬 테스트 편집 모드로 열렸습니다.", "info");
        if (window.DILabContent && typeof window.DILabContent.loadAll === "function") {
          window.DILabContent.loadAll().then(rerender).catch(rerender);
        } else {
          rerender();
        }
      });
    }

    const reqApproveBtn = document.getElementById("adm-req-approve-btn");
    if (reqApproveBtn) {
      reqApproveBtn.addEventListener("click", () => submitApprovalRequest(rerender));
    }

    const recheckBtn = document.getElementById("adm-recheck-btn");
    if (recheckBtn) {
      recheckBtn.addEventListener("click", () => authenticateWithToken(adminState.token, rerender));
    }

    const outBtn = document.getElementById("adm-logout-btn");
    if (outBtn) {
      outBtn.addEventListener("click", () => {
        resetAdminAuthState();
        if (window.DILabAuth && typeof window.DILabAuth.revokeHubSession === "function") {
          window.DILabAuth.revokeHubSession();
        } else {
          try {
            sessionStorage.removeItem("dilab_gh_token");
            localStorage.removeItem("dilab_gh_token");
          } catch (_) {}
        }
        if (typeof window.__resetDILabCalendarAuth === "function") {
          window.__resetDILabCalendarAuth();
        }
        if (typeof window.__resetDILabBoardAuth === "function") {
          window.__resetDILabBoardAuth();
        }
        setBanner("로그아웃되었습니다.", "info");
        rerender();
      });
    }

    if (adminState.stage !== "editor" && adminState.stage !== "local_preview") return;

    const isMaintainerNow = adminState.role === "maintainer" || adminState.stage === "local_preview";
    if (adminState.tab === "access" && isMaintainerNow && !adminState.teamLoaded && adminState.stage === "editor") {
      loadOrgAndTeamApprovals(rerender);
    }
    if (adminState.tab === "visitors" && isMaintainerNow && !adminState.visitsLoaded && !adminState.visitsLoading) {
      loadSiteVisits(rerender);
    }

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

    document.querySelectorAll("[data-adm-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        adminState.tab = btn.getAttribute("data-adm-tab");
        rerender();
      });
    });

    const visitorLogsBtn = document.getElementById("adm-visitor-logs-btn");
    if (visitorLogsBtn) {
      visitorLogsBtn.addEventListener("click", () => {
        if (typeof window.openDILabVisitorLogsModal === "function") {
          window.openDILabVisitorLogsModal(adminState.token);
        }
      });
    }

    const resyncBtn = document.getElementById("adm-resync-btn");
    if (resyncBtn) {
      resyncBtn.addEventListener("click", () => {
        const hasPending =
          adminState.dirty || getDirtyDomains().length > 0 || Object.keys(adminState.pendingUploads).length > 0;
        if (
          hasPending &&
          typeof confirm === "function" &&
          !confirm("다시 동기화하면 현재 미배포 편집본과 대기 중인 업로드 이미지가 초기화됩니다. 계속할까요?")
        ) {
          return;
        }
        authenticateWithToken(adminState.token, rerender, { clearLocalDrafts: true });
      });
    }

    const pubBtn = document.getElementById("adm-publish-btn");
    if (pubBtn) pubBtn.addEventListener("click", () => publishChangesToGitHub(rerender));

    const dlBtn = document.getElementById("adm-download-btn");
    if (dlBtn) dlBtn.addEventListener("click", downloadContentBackup);

    // --- Publications ---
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

    // --- News ---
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

    // --- Members & Alumni ---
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

    // --- Photos ---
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

    // --- Site Content CMS Sub-tabs & Handlers ---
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

    // --- Games Plugin Registry Handlers (content/games.json) ---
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

    // --- Maintainer Org & Team Approval Handlers ---
    const approveAllBtn = document.getElementById("adm-approve-all-org-btn");
    if (approveAllBtn) {
      approveAllBtn.addEventListener("click", () => approveAllUnapprovedOrgMembers(rerender));
    }

    document.querySelectorAll("[data-approve-member]").forEach((b) => {
      b.addEventListener("click", () => {
        approveOrgMember(b.getAttribute("data-approve-member"), b.getAttribute("data-approve-role"), rerender);
      });
    });

    document.querySelectorAll("[data-revoke-member]").forEach((b) => {
      b.addEventListener("click", () => {
        revokeOrgMember(b.getAttribute("data-revoke-member"), rerender);
      });
    });

    const orgInvBtn = document.getElementById("adm-org-invite-btn");
    if (orgInvBtn) {
      orgInvBtn.addEventListener("click", () => {
        const u = document.getElementById("adm-org-invite-user").value;
        inviteOrgMember(u, true, rerender);
      });
    }
  };

  window.__dilabAdminHasUnsavedChanges = function () {
    return Boolean(
      adminState.stage === "editor" &&
        (adminState.dirty || getDirtyDomains().length > 0 || Object.keys(adminState.pendingUploads).length > 0)
    );
  };

  if (!window.__dilabAdminBeforeUnloadBound) {
    window.__dilabAdminBeforeUnloadBound = true;
    window.addEventListener("beforeunload", (ev) => {
      if (window.__dilabAdminHasUnsavedChanges && window.__dilabAdminHasUnsavedChanges()) {
        ev.preventDefault();
        ev.returnValue = "";
      }
    });
  }
})();
