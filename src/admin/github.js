// GitHub REST API client and single-commit atomic Git Data API publisher for #admin.

import {
  getAdminConfig,
  getContentDomainMeta,
  adminState,
  adminRuntime,
  setBanner,
  utf8ToBase64,
  serializeDomainJson,
  getDirtyDomains
} from "./store.js";

export async function ghFetch(path, opts) {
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

export function encodeRepoPath(filePath) {
  const clean = String(filePath || "").replace(/^\/+/, "");
  const parts = clean.split("/");
  if (!clean || parts.some((seg) => !seg || seg === "." || seg === "..")) {
    throw new Error(`유효하지 않은 저장소 경로입니다: ${filePath}`);
  }
  return parts.map(encodeURIComponent).join("/");
}

export function encodeBranchRef(branchName) {
  const clean = String(branchName || "").trim().replace(/^\/+|\/+$/g, "");
  const parts = clean.split("/");
  if (!clean || parts.some((seg) => !seg || seg === "." || seg === "..")) {
    throw new Error(`유효하지 않은 브랜치 이름입니다: ${branchName}`);
  }
  return parts.map(encodeURIComponent).join("/");
}

export async function resolveRemoteBlobShas(repoSlug, headCommitSha, baseTreeSha, paths, requestFn) {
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

export async function commitFilesAtomically(options) {
  const repoSlug = (options && options.repo) || getAdminConfig().REPO_SLUG;
  const branch = (options && options.branch) || adminState.branch || getAdminConfig().PUBLISH_BRANCH;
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

export const DILabAdminGit = Object.freeze({
  encodeRepoPath,
  encodeBranchRef,
  resolveRemoteBlobShas,
  commitFilesAtomically
});

export async function publishChangesToGitHub(rerender) {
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
    const filePath = getContentDomainMeta().DOMAIN_FILES[domain];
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
  const myPublishSeq = ++adminRuntime.activePublishSeq;
  const isPublishStale = () =>
    (window.DILabAuth &&
      typeof window.DILabAuth.getAuthGen === "function" &&
      window.DILabAuth.getAuthGen() !== startGen) ||
    adminState.stage !== "editor" ||
    adminState.token !== startToken;
  const clearStaleSaving = () => {
    if (adminRuntime.activePublishSeq === myPublishSeq) {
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
      repo: getAdminConfig().REPO_SLUG,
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
      const filePath = getContentDomainMeta().DOMAIN_FILES[domain];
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
    if (dirtyDomains.includes("people") && getAdminConfig().YHIH_API_ORIGIN) {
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
        const rRes = await fetch(`${getAdminConfig().YHIH_API_ORIGIN}/api/roster-refresh`, fetchOpts);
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
        : `✓ 단일 커밋으로 저장 및 배포 완료${retryNote}${rosterRefreshNote} (${dirtyDomains.map((d) => getContentDomainMeta().DOMAIN_FILES[d]).join(", ") || "assets"})! 약 30~60초 내에 ${getAdminConfig().SITE_ORIGIN}/ 전체에 반영됩니다.`,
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
