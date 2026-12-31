import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

function loadAdminGitHarness() {
  const adminSrc = fs.readFileSync(path.join(REPO_ROOT, "js", "admin.js"), "utf8");
  const storage = new Map();
  const sandbox = {
    console,
    setTimeout: () => 0,
    clearTimeout: () => {},
    TextEncoder,
    TextDecoder,
    btoa: (str) => Buffer.from(str, "binary").toString("base64"),
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
    URL,
    Blob,
    fetch: async () => {
      throw new Error("Unexpected real fetch in unit test");
    },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    sessionStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    },
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    },
    window: null
  };
  sandbox.window = {
    addEventListener: () => {},
    DILAB_CONFIG: {
      org: "dilab-pnu",
      repo: "dilab-pnu/dilab-pnu.github.io",
      publishBranch: "develop",
      editorsTeam: "website-editors",
      oauthApiOrigin: "https://dilab-oauth.example.workers.dev",
      yhihApiOrigin: "https://yhih-multiplayer.example.workers.dev",
      siteOrigin: "https://dilab-pnu.github.io"
    },
    LAB_DATA: { publications: [] },
    location: { hash: "#admin", hostname: "dilab-pnu.github.io", origin: "https://dilab-pnu.github.io" }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(adminSrc, sandbox, { filename: "js/admin.js" });
  assert.ok(sandbox.window.DILabAdminGit, "window.DILabAdminGit must be exposed");
  return sandbox.window.DILabAdminGit;
}

function sha1Hex(text) {
  return crypto.createHash("sha1").update(text).digest("hex");
}

function createFakeGitHubRepo(initialFiles, opts = {}) {
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  const log = [];
  let headCommitSha = "";
  let patchCount = 0;

  function buildNestedTree(fileShaMap) {
    const rootChildren = new Map();
    for (const [fullPath, blobSha] of Object.entries(fileShaMap)) {
      const parts = fullPath.split("/");
      let node = rootChildren;
      for (let i = 0; i < parts.length - 1; i++) {
        const dir = parts[i];
        if (!node.has(dir)) node.set(dir, new Map());
        node = node.get(dir);
      }
      node.set(parts[parts.length - 1], blobSha);
    }
    function materialize(map) {
      const entries = [];
      for (const [name, val] of Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b))) {
        if (val instanceof Map) {
          const childSha = materialize(val);
          entries.push({ path: name, mode: "040000", type: "tree", sha: childSha });
        } else {
          entries.push({ path: name, mode: "100644", type: "blob", sha: val });
        }
      }
      const treeSha = sha1Hex("tree:" + JSON.stringify(entries));
      trees.set(treeSha, entries);
      return treeSha;
    }
    return materialize(rootChildren);
  }

  function flattenTree(treeSha, prefix = "") {
    const out = {};
    const entries = trees.get(treeSha) || [];
    for (const entry of entries) {
      const p = prefix ? `${prefix}/${entry.path}` : entry.path;
      if (entry.type === "tree") {
        Object.assign(out, flattenTree(entry.sha, p));
      } else if (entry.type === "blob") {
        out[p] = entry.sha;
      }
    }
    return out;
  }

  const initialBlobShas = {};
  for (const [p, content] of Object.entries(initialFiles)) {
    const b64 = Buffer.from(content, "utf8").toString("base64");
    const sha = sha1Hex("blob:" + b64);
    blobs.set(sha, b64);
    initialBlobShas[p] = sha;
  }
  const initialTreeSha = buildNestedTree(initialBlobShas);
  headCommitSha = sha1Hex("commit:init:" + initialTreeSha);
  commits.set(headCommitSha, { sha: headCommitSha, tree: { sha: initialTreeSha }, parents: [], message: "init" });

  function advanceHeadExternally(updates, message = "external commit") {
    const currentTreeSha = commits.get(headCommitSha).tree.sha;
    const flat = flattenTree(currentTreeSha);
    for (const [p, content] of Object.entries(updates)) {
      const b64 = Buffer.from(content, "utf8").toString("base64");
      const sha = sha1Hex("blob:" + b64);
      blobs.set(sha, b64);
      flat[p] = sha;
    }
    const nextTreeSha = buildNestedTree(flat);
    const nextCommitSha = sha1Hex(`commit:${headCommitSha}:${nextTreeSha}:${message}`);
    commits.set(nextCommitSha, {
      sha: nextCommitSha,
      tree: { sha: nextTreeSha },
      parents: [headCommitSha],
      message
    });
    headCommitSha = nextCommitSha;
    return { commitSha: nextCommitSha, files: flat };
  }

  async function requestFn(apiPath, reqOpts = {}) {
    const method = (reqOpts.method || "GET").toUpperCase();
    const body = reqOpts.body ? JSON.parse(reqOpts.body) : null;
    log.push({ method, path: apiPath, body });

    if (opts.onRequest) {
      const hookResult = await opts.onRequest({ method, path: apiPath, body, advanceHeadExternally, log });
      if (hookResult !== undefined) return hookResult;
    }

    if (method === "GET" && apiPath === "/repos/dilab-pnu/dilab-pnu.github.io/git/ref/heads/develop") {
      return { ref: "refs/heads/develop", object: { sha: headCommitSha, type: "commit" } };
    }

    const commitMatch = apiPath.match(/^\/repos\/dilab-pnu\/dilab-pnu\.github\.io\/git\/commits\/([^/?]+)$/);
    if (method === "GET" && commitMatch) {
      const c = commits.get(decodeURIComponent(commitMatch[1]));
      if (!c) {
        const err = new Error("Not Found");
        err.status = 404;
        throw err;
      }
      return c;
    }

    const treeMatch = apiPath.match(/^\/repos\/dilab-pnu\/dilab-pnu\.github\.io\/git\/trees\/([^/?]+)$/);
    if (method === "GET" && treeMatch) {
      const sha = decodeURIComponent(treeMatch[1]);
      const entries = trees.get(sha);
      if (!entries) {
        const err = new Error("Tree Not Found");
        err.status = 404;
        throw err;
      }
      if (opts.truncateRootTree && sha === commits.get(headCommitSha).tree.sha) {
        return { sha, tree: [], truncated: true };
      }
      return { sha, tree: entries, truncated: false };
    }

    const contentsMatch = apiPath.match(/^\/repos\/dilab-pnu\/dilab-pnu\.github\.io\/contents\/(.+)\?ref=([^&]+)$/);
    if (method === "GET" && contentsMatch) {
      const filePath = contentsMatch[1].split("/").map(decodeURIComponent).join("/");
      const refSha = decodeURIComponent(contentsMatch[2]);
      const c = commits.get(refSha);
      const flat = c ? flattenTree(c.tree.sha) : {};
      if (!(filePath in flat)) {
        const err = new Error("Not Found");
        err.status = 404;
        throw err;
      }
      return { path: filePath, sha: flat[filePath] };
    }

    if (method === "POST" && apiPath === "/repos/dilab-pnu/dilab-pnu.github.io/git/blobs") {
      if (opts.failBlobAt && log.filter((x) => x.path.endsWith("/git/blobs")).length === opts.failBlobAt) {
        const err = new Error("Upstream 502 on blob creation");
        err.status = 502;
        throw err;
      }
      const sha = sha1Hex("blob:" + body.content);
      blobs.set(sha, body.content);
      return { sha };
    }

    if (method === "POST" && apiPath === "/repos/dilab-pnu/dilab-pnu.github.io/git/trees") {
      const flat = flattenTree(body.base_tree);
      for (const entry of body.tree) {
        flat[entry.path] = entry.sha;
      }
      const sha = buildNestedTree(flat);
      return { sha };
    }

    if (method === "POST" && apiPath === "/repos/dilab-pnu/dilab-pnu.github.io/git/commits") {
      const sha = sha1Hex(`commit:${body.parents.join(",")}:${body.tree}:${body.message}:${commits.size}`);
      commits.set(sha, { sha, tree: { sha: body.tree }, parents: body.parents, message: body.message });
      return { sha };
    }

    if (method === "PATCH" && apiPath === "/repos/dilab-pnu/dilab-pnu.github.io/git/refs/heads/develop") {
      patchCount += 1;
      assert.equal(body.force, false, "Ref PATCH must never force-push");
      if (opts.onPatch) {
        opts.onPatch({ patchCount, advanceHeadExternally });
      }
      const targetCommit = commits.get(body.sha);
      if (!targetCommit || targetCommit.parents[0] !== headCommitSha) {
        const err = new Error("Update is not a fast forward");
        err.status = 422;
        throw err;
      }
      headCommitSha = body.sha;
      return { ref: "refs/heads/develop", object: { sha: headCommitSha } };
    }

    throw new Error(`Unhandled mock GitHub request: ${method} ${apiPath}`);
  }

  return {
    requestFn,
    log,
    initialBlobShas,
    advanceHeadExternally,
    getHeadCommit: () => commits.get(headCommitSha),
    getHeadFiles: () => flattenTree(commits.get(headCommitSha).tree.sha),
    getCommitCount: () => commits.size,
    getBlobContentUtf8: (sha) => Buffer.from(blobs.get(sha), "base64").toString("utf8")
  };
}

test("Admin atomic commit: bundles 3 images + 2 data files into exactly 1 commit without /contents PUT", async () => {
  const { commitFilesAtomically } = loadAdminGitHarness();
  const repo = createFakeGitHubRepo({
    "content/people.json": '{"pi":{}}',
    "content/news.json": '{"news":[]}',
    "README.md": "hello"
  });

  const files = [
    { path: "assets/uploads/img1.jpg", contentBase64: Buffer.from("img1").toString("base64") },
    { path: "assets/uploads/img2.jpg", contentBase64: Buffer.from("img2").toString("base64") },
    { path: "assets/uploads/img3.jpg", contentBase64: Buffer.from("img3").toString("base64") },
    { path: "content/people.json", contentBase64: Buffer.from('{"pi":{"name":"Kang"}}').toString("base64") },
    { path: "content/news.json", contentBase64: Buffer.from('{"news":[{"id":"n1"}]}').toString("base64") }
  ];

  const res = await commitFilesAtomically({
    repo: "dilab-pnu/dilab-pnu.github.io",
    branch: "develop",
    message: "chore: atomic batch",
    files,
    expectedBlobShas: {
      "content/people.json": repo.initialBlobShas["content/people.json"],
      "content/news.json": repo.initialBlobShas["content/news.json"]
    },
    requestFn: repo.requestFn
  });

  assert.equal(res.retries, 0);
  assert.equal(repo.getCommitCount(), 2, "Must add exactly 1 commit over initial commit");
  const blobCalls = repo.log.filter((x) => x.method === "POST" && x.path.endsWith("/git/blobs"));
  const commitCalls = repo.log.filter((x) => x.method === "POST" && x.path.endsWith("/git/commits"));
  const patchCalls = repo.log.filter((x) => x.method === "PATCH");
  const putContentsCalls = repo.log.filter((x) => x.method === "PUT");
  assert.equal(blobCalls.length, 5);
  assert.equal(commitCalls.length, 1);
  assert.equal(patchCalls.length, 1);
  assert.equal(putContentsCalls.length, 0, "Must never use sequential PUT /contents");

  const headFiles = repo.getHeadFiles();
  assert.equal(repo.getBlobContentUtf8(headFiles["content/people.json"]), '{"pi":{"name":"Kang"}}');
  assert.equal(repo.getBlobContentUtf8(headFiles["assets/uploads/img3.jpg"]), "img3");
  assert.equal(repo.getBlobContentUtf8(headFiles["README.md"]), "hello");
});

test("Admin atomic commit: auto-rebases on non-fast-forward when unrelated file changed without re-uploading blobs", async () => {
  const { commitFilesAtomically } = loadAdminGitHarness();
  const repo = createFakeGitHubRepo(
    {
      "js/data.js": "window.LAB_DATA = { v: 1 };\n",
      "README.md": "v1"
    },
    {
      onPatch({ patchCount, advanceHeadExternally }) {
        if (patchCount === 1) {
          advanceHeadExternally({ "README.md": "v2-by-other" }, "unrelated README edit");
        }
      }
    }
  );

  const res = await commitFilesAtomically({
    repo: "dilab-pnu/dilab-pnu.github.io",
    branch: "develop",
    message: "chore: update data",
    files: [
      { path: "assets/uploads/photo.jpg", contentBase64: Buffer.from("jpg").toString("base64") },
      { path: "js/data.js", contentBase64: Buffer.from("window.LAB_DATA = { v: 2 };\n").toString("base64") }
    ],
    expectedBlobShas: { "js/data.js": repo.initialBlobShas["js/data.js"] },
    maxRetries: 3,
    requestFn: repo.requestFn
  });

  assert.equal(res.retries, 1, "Should succeed on 1st automatic retry");
  const blobCalls = repo.log.filter((x) => x.method === "POST" && x.path.endsWith("/git/blobs"));
  assert.equal(blobCalls.length, 2, "Must reuse already created blobs across retries");

  const headFiles = repo.getHeadFiles();
  assert.equal(repo.getBlobContentUtf8(headFiles["README.md"]), "v2-by-other", "Other user's commit must be preserved");
  assert.equal(repo.getBlobContentUtf8(headFiles["js/data.js"]), "window.LAB_DATA = { v: 2 };\n");
  assert.equal(repo.getBlobContentUtf8(headFiles["assets/uploads/photo.jpg"]), "jpg");
});

test("Admin atomic commit: aborts with FILE_CONFLICT (409) when dirty file diverged before blob upload", async () => {
  const { commitFilesAtomically } = loadAdminGitHarness();
  const repo = createFakeGitHubRepo({
    "js/data.js": "window.LAB_DATA = { v: 1 };\n"
  });
  repo.advanceHeadExternally({ "js/data.js": "window.LAB_DATA = { v: 99 };\n" }, "concurrent editor");

  await assert.rejects(
    () =>
      commitFilesAtomically({
        repo: "dilab-pnu/dilab-pnu.github.io",
        branch: "develop",
        message: "chore: update data",
        files: [
          { path: "assets/uploads/orphan.jpg", contentBase64: Buffer.from("jpg").toString("base64") },
          { path: "js/data.js", contentBase64: Buffer.from("window.LAB_DATA = { v: 2 };\n").toString("base64") }
        ],
        expectedBlobShas: { "js/data.js": repo.initialBlobShas["js/data.js"] },
        requestFn: repo.requestFn
      }),
    (err) => {
      assert.equal(err.status, 409);
      assert.equal(err.code, "FILE_CONFLICT");
      assert.deepEqual(Array.from(err.conflictPaths), ["js/data.js"]);
      return true;
    }
  );

  const blobCalls = repo.log.filter((x) => x.method === "POST" && x.path.endsWith("/git/blobs"));
  const patchCalls = repo.log.filter((x) => x.method === "PATCH");
  assert.equal(blobCalls.length, 0, "Must fail fast before uploading blobs on pre-existing conflict");
  assert.equal(patchCalls.length, 0, "Must never attempt ref update on conflict");
  assert.equal(
    repo.getBlobContentUtf8(repo.getHeadFiles()["js/data.js"]),
    "window.LAB_DATA = { v: 99 };\n",
    "Remote concurrent edit must remain intact"
  );
});

test("Admin atomic commit: detects dirty file conflict that arrives mid-flight during retry and refuses overwrite", async () => {
  const { commitFilesAtomically } = loadAdminGitHarness();
  const repo = createFakeGitHubRepo(
    {
      "js/data.js": "window.LAB_DATA = { v: 1 };\n"
    },
    {
      onPatch({ patchCount, advanceHeadExternally }) {
        if (patchCount === 1) {
          advanceHeadExternally({ "js/data.js": "window.LAB_DATA = { v: 777 };\n" }, "mid-flight edit");
        }
      }
    }
  );

  await assert.rejects(
    () =>
      commitFilesAtomically({
        repo: "dilab-pnu/dilab-pnu.github.io",
        branch: "develop",
        message: "chore: update data",
        files: [{ path: "js/data.js", contentBase64: Buffer.from("window.LAB_DATA = { v: 2 };\n").toString("base64") }],
        expectedBlobShas: { "js/data.js": repo.initialBlobShas["js/data.js"] },
        maxRetries: 3,
        requestFn: repo.requestFn
      }),
    (err) => err.status === 409 && err.code === "FILE_CONFLICT"
  );

  assert.equal(repo.getBlobContentUtf8(repo.getHeadFiles()["js/data.js"]), "window.LAB_DATA = { v: 777 };\n");
});

test("Admin atomic commit: mid-upload 502 error creates zero commits and leaves HEAD untouched", async () => {
  const { commitFilesAtomically } = loadAdminGitHarness();
  const repo = createFakeGitHubRepo(
    { "js/data.js": "v1" },
    { failBlobAt: 2 }
  );
  const beforeHead = repo.getHeadCommit().sha;

  await assert.rejects(
    () =>
      commitFilesAtomically({
        repo: "dilab-pnu/dilab-pnu.github.io",
        branch: "develop",
        message: "chore: update",
        files: [
          { path: "assets/uploads/a.jpg", contentBase64: Buffer.from("a").toString("base64") },
          { path: "assets/uploads/b.jpg", contentBase64: Buffer.from("b").toString("base64") },
          { path: "js/data.js", contentBase64: Buffer.from("v2").toString("base64") }
        ],
        expectedBlobShas: { "js/data.js": repo.initialBlobShas["js/data.js"] },
        requestFn: repo.requestFn
      }),
    (err) => err.status === 502
  );

  assert.equal(repo.getHeadCommit().sha, beforeHead, "HEAD must not move on blob upload error");
  assert.equal(repo.log.filter((x) => x.method === "PATCH").length, 0);
});

test("Admin atomic commit: falls back to /contents?ref= when Git Tree response is truncated", async () => {
  const { commitFilesAtomically } = loadAdminGitHarness();
  const repo = createFakeGitHubRepo(
    { "js/data.js": "v1" },
    { truncateRootTree: true }
  );

  const res = await commitFilesAtomically({
    repo: "dilab-pnu/dilab-pnu.github.io",
    branch: "develop",
    message: "chore: truncated tree fallback",
    files: [{ path: "js/data.js", contentBase64: Buffer.from("v2").toString("base64") }],
    expectedBlobShas: { "js/data.js": repo.initialBlobShas["js/data.js"] },
    requestFn: repo.requestFn
  });

  assert.equal(res.retries, 0);
  assert.ok(
    repo.log.some((x) => x.method === "GET" && x.path.includes("/contents/js/data.js?ref=")),
    "Must fall back to /contents?ref= when tree is truncated"
  );
  assert.equal(repo.getBlobContentUtf8(repo.getHeadFiles()["js/data.js"]), "v2");
});

test("Admin atomic commit: rejects path traversal and enforces maxRetries limit", async () => {
  const { commitFilesAtomically } = loadAdminGitHarness();
  const repo = createFakeGitHubRepo(
    { "js/data.js": "v1", "README.md": "0" },
    {
      onPatch({ patchCount, advanceHeadExternally }) {
        advanceHeadExternally({ "README.md": String(patchCount) }, `race-${patchCount}`);
      }
    }
  );

  await assert.rejects(
    () =>
      commitFilesAtomically({
        repo: "dilab-pnu/dilab-pnu.github.io",
        branch: "develop",
        message: "bad path",
        files: [{ path: "../evil.js", contentBase64: "QQ==" }],
        requestFn: repo.requestFn
      }),
    /유효하지 않은 저장소 경로/
  );

  await assert.rejects(
    () =>
      commitFilesAtomically({
        repo: "dilab-pnu/dilab-pnu.github.io",
        branch: "develop",
        message: "chore: nonstop races",
        files: [{ path: "js/data.js", contentBase64: Buffer.from("v2").toString("base64") }],
        expectedBlobShas: { "js/data.js": repo.initialBlobShas["js/data.js"] },
        maxRetries: 3,
        requestFn: repo.requestFn
      }),
    (err) => err.code === "REF_CONFLICT_RETRY_EXHAUSTED"
  );

  const patchCalls = repo.log.filter((x) => x.method === "PATCH");
  assert.equal(patchCalls.length, 4, "Should try 1 initial + 3 retries = 4 PATCH attempts");
});

test("Admin atomic commit: encodeBranchRef preserves slashes and rejects traversal", () => {
  const { encodeBranchRef, encodeRepoPath } = loadAdminGitHarness();
  assert.equal(encodeBranchRef("develop"), "develop");
  assert.equal(encodeBranchRef("feat/phase2-test"), "feat/phase2-test");
  assert.equal(encodeBranchRef("release/v2.0+beta"), "release/v2.0%2Bbeta");
  assert.throws(() => encodeBranchRef("feat/../main"), /유효하지 않은 브랜치/);
  assert.equal(encodeRepoPath("/content/people.json"), "content/people.json");
  assert.throws(() => encodeRepoPath("content/../secret.txt"), /유효하지 않은 저장소 경로/);
});

test("Admin atomic commit: handles nested missing file expected as null (new file creation) and conflicts if already created", async () => {
  const { commitFilesAtomically } = loadAdminGitHarness();
  const repo = createFakeGitHubRepo({ "README.md": "hi" });

  const created = await commitFilesAtomically({
    repo: "dilab-pnu/dilab-pnu.github.io",
    branch: "develop",
    message: "chore: create games.json",
    files: [{ path: "content/games.json", contentBase64: Buffer.from('{"games":[]}').toString("base64") }],
    expectedBlobShas: { "content/games.json": null },
    requestFn: repo.requestFn
  });
  assert.ok(created.blobShas["content/games.json"]);

  // Now that content/games.json exists, expecting null must reject as FILE_CONFLICT
  await assert.rejects(
    () =>
      commitFilesAtomically({
        repo: "dilab-pnu/dilab-pnu.github.io",
        branch: "develop",
        message: "chore: duplicate create",
        files: [{ path: "content/games.json", contentBase64: Buffer.from('{"games":[1]}').toString("base64") }],
        expectedBlobShas: { "content/games.json": null },
        requestFn: repo.requestFn
      }),
    (err) => err.status === 409 && err.code === "FILE_CONFLICT"
  );
});

test("Admin atomic commit: leading-slash expectedBlobShas still detects conflict and directory collision fails closed", async () => {
  const { commitFilesAtomically } = loadAdminGitHarness();
  const repo = createFakeGitHubRepo({
    "content/people.json": '{"pi":{"name":"v1"}}'
  });
  repo.advanceHeadExternally({ "content/people.json": '{"pi":{"name":"v2"}}' }, "concurrent edit");

  await assert.rejects(
    () =>
      commitFilesAtomically({
        repo: "dilab-pnu/dilab-pnu.github.io",
        branch: "develop",
        message: "chore: leading slash conflict check",
        files: [{ path: "/content/people.json", contentBase64: Buffer.from('{"pi":{"name":"v3"}}').toString("base64") }],
        expectedBlobShas: { "/content/people.json": repo.initialBlobShas["content/people.json"] },
        requestFn: repo.requestFn
      }),
    (err) => err.status === 409 && err.code === "FILE_CONFLICT"
  );

  // Attempting to create a file at an existing directory path ("content") with expected null must conflict
  await assert.rejects(
    () =>
      commitFilesAtomically({
        repo: "dilab-pnu/dilab-pnu.github.io",
        branch: "develop",
        message: "chore: dir collision",
        files: [{ path: "content", contentBase64: Buffer.from("oops").toString("base64") }],
        expectedBlobShas: { content: null },
        requestFn: repo.requestFn
      }),
    (err) => err.status === 409 && err.code === "FILE_CONFLICT"
  );
});

test("Admin atomic commit: handles 409 ref race retry and aborts immediately on branch-protection 422 (HEAD unchanged)", async () => {
  const { commitFilesAtomically } = loadAdminGitHarness();
  // Case 1: 409 ref race with unrelated HEAD advance retries cleanly
  let raceOnce = false;
  const repo409 = createFakeGitHubRepo(
    { "js/data.js": "v1", "README.md": "r1" },
    {
      onRequest({ method, path: apiPath, advanceHeadExternally }) {
        if (method === "PATCH" && apiPath.endsWith("/refs/heads/develop") && !raceOnce) {
          raceOnce = true;
          advanceHeadExternally({ "README.md": "r2" }, "unrelated 409 race");
          const err = new Error("Conflict");
          err.status = 409;
          throw err;
        }
      }
    }
  );
  const res409 = await commitFilesAtomically({
    repo: "dilab-pnu/dilab-pnu.github.io",
    branch: "develop",
    message: "chore: 409 rebase",
    files: [{ path: "js/data.js", contentBase64: Buffer.from("v2").toString("base64") }],
    expectedBlobShas: { "js/data.js": repo409.initialBlobShas["js/data.js"] },
    requestFn: repo409.requestFn
  });
  assert.equal(res409.retries, 1);

  // Case 2: branch-protection 422 where HEAD does NOT advance stops before creating a 2nd commit
  const repoProtected = createFakeGitHubRepo(
    { "js/data.js": "v1" },
    {
      onRequest({ method, path: apiPath }) {
        if (method === "PATCH" && apiPath.endsWith("/refs/heads/develop")) {
          const err = new Error("Required status check or pull request required");
          err.status = 422;
          throw err;
        }
      }
    }
  );
  await assert.rejects(
    () =>
      commitFilesAtomically({
        repo: "dilab-pnu/dilab-pnu.github.io",
        branch: "develop",
        message: "chore: blocked by protection",
        files: [{ path: "js/data.js", contentBase64: Buffer.from("v2").toString("base64") }],
        expectedBlobShas: { "js/data.js": repoProtected.initialBlobShas["js/data.js"] },
        maxRetries: 3,
        requestFn: repoProtected.requestFn
      }),
    (err) => {
      assert.equal(err.status, 422);
      assert.notEqual(err.code, "REF_CONFLICT_RETRY_EXHAUSTED");
      assert.match(err.message, /pull request required/i);
      return true;
    }
  );
  assert.equal(
    repoProtected.log.filter((x) => x.method === "POST" && x.path.endsWith("/git/commits")).length,
    1,
    "Must not create dangling retry commits when HEAD did not advance"
  );
});

test("Admin Studio publishChangesToGitHub: commits ONLY dirty content/*.json domains, auto-rebases unrelated domain edits, and preserves mid-flight/conflict edits", async () => {
  const adminSrc = fs.readFileSync(path.join(REPO_ROOT, "js", "admin.js"), "utf8");
  const initialRepoFiles = {
    "content/site.json": JSON.stringify(
      {
        home: { eyebrowEn: "", eyebrowKo: "", title: "DI Lab", introEn: "", introKo: "", openPositionsEn: "", openPositionsKo: "" },
        location: { addressKo: "", addressEn: "", officeAddressKo: "", officeAddressEn: "", email: "j.kang@pusan.ac.kr", places: [] },
        siteCopy: { pages: {} },
        quotes: []
      },
      null,
      2
    ) + "\n",
    "content/people.json": JSON.stringify(
      {
        pi: { id: "joonhee-kang", nameEn: "Joonhee Kang", nameKo: "강준희", email: "j.kang@pusan.ac.kr", links: {}, keywordsKo: [], keywordsEn: [], careerKo: [], careerEn: [], educationKo: [], educationEn: [] },
        memberGroups: [],
        alumni: []
      },
      null,
      2
    ) + "\n",
    "content/publications.json": JSON.stringify(
      {
        publications: [{ num: 1, year: 2026, authors: "A", title: "T1", journal: "J", status: "", link: "" }],
        covers: []
      },
      null,
      2
    ) + "\n",
    "content/news.json": JSON.stringify({ news: [] }, null, 2) + "\n",
    "content/research.json": JSON.stringify({ researchAreas: [] }, null, 2) + "\n",
    "content/photos.json": JSON.stringify({ photos: [{ id: "photo-001", year: "2026", title: "Untouched Photo" }] }, null, 2) + "\n",
    "content/software.json": JSON.stringify({ software: { atmos: {}, kangd3: {} } }, null, 2) + "\n",
    "content/games.json": JSON.stringify({ games: [{ id: "superliminal", enabled: true, order: 1, titleKo: "MetaLab", titleEn: "MetaLab" }] }, null, 2) + "\n"
  };

  let midFlightMutate = null;
  const repo = createFakeGitHubRepo(initialRepoFiles, {
    onRequest({ method, path: apiPath }) {
      if (method === "POST" && apiPath.endsWith("/git/commits") && midFlightMutate) {
        const fn = midFlightMutate;
        midFlightMutate = null;
        fn();
      }
    }
  });

  const elements = new Map();
  function makeEl(id, value = "") {
    const handlers = {};
    const el = {
      id,
      value,
      files: [],
      addEventListener(ev, fn) {
        handlers[ev] = fn;
      },
      async click() {
        if (handlers.click) return handlers.click({ preventDefault() {} });
      }
    };
    elements.set(id, el);
    return el;
  }
  const pubBtn = makeEl("adm-publish-btn");
  const savePubBtn = makeEl("adm-pub-save-item");
  makeEl("adm-pub-num", "2");
  makeEl("adm-pub-year", "2026");
  makeEl("adm-pub-authors", "B. Researcher");
  makeEl("adm-pub-title", "New Paper");
  makeEl("adm-pub-journal", "Nature");
  makeEl("adm-pub-status", "");
  makeEl("adm-pub-link", "https://doi.org/10.1000/test");

  const storage = new Map([["dilab_gh_token", "gho_valid_editor"]]);
  const scheduled = [];
  let reloadMarked = 0;
  let coreSnapshotSaved = 0;
  const sandbox = {
    console,
    setTimeout: (fn) => {
      scheduled.push(fn);
      return scheduled.length;
    },
    clearTimeout: () => {},
    TextEncoder,
    TextDecoder,
    btoa: (str) => Buffer.from(str, "binary").toString("base64"),
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
    URL,
    Blob,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: {
      getElementById: (id) => elements.get(id) || null,
      querySelector: () => null,
      querySelectorAll: () => []
    },
    fetch: async (url, opts = {}) => {
      const apiPath = String(url).replace(/^https:\/\/api\.github\.com/, "");
      const makeRes = (status, bodyObj, headersMap = {}) => ({
        ok: status >= 200 && status < 300,
        status,
        headers: { get: (k) => headersMap[k.toLowerCase()] ?? null },
        text: async () => JSON.stringify(bodyObj),
        json: async () => bodyObj
      });

      if (apiPath === "/user") {
        return makeRes(200, { login: "editor1", avatar_url: "", name: "Editor One" }, { "x-oauth-scopes": "repo, read:org" });
      }
      if (apiPath === "/user/memberships/orgs/dilab-pnu") {
        return makeRes(200, { state: "active", role: "member" });
      }
      if (apiPath === "/repos/dilab-pnu/dilab-pnu.github.io") {
        return makeRes(200, { permissions: { push: true, maintain: false, admin: false } });
      }
      if (apiPath === "/orgs/dilab-pnu/teams/website-editors/memberships/editor1") {
        return makeRes(200, { state: "active", role: "member" });
      }
      const contentMatch = apiPath.match(/^\/repos\/dilab-pnu\/dilab-pnu\.github\.io\/contents\/(content\/[a-z]+\.json)\?ref=/);
      if (contentMatch) {
        const p = contentMatch[1];
        const curSha = repo.getHeadFiles()[p];
        const contentB64 = Buffer.from(repo.getBlobContentUtf8(curSha), "utf8").toString("base64");
        return makeRes(200, { sha: curSha, content: contentB64 });
      }
      try {
        const data = await repo.requestFn(apiPath, opts);
        return makeRes(200, data);
      } catch (err) {
        return makeRes(err.status || 500, { message: err.message });
      }
    },
    window: null
  };
  sandbox.window = {
    addEventListener: () => {},
    DILAB_CONFIG: {
      org: "dilab-pnu",
      repo: "dilab-pnu/dilab-pnu.github.io",
      publishBranch: "develop",
      editorsTeam: "website-editors",
      oauthApiOrigin: "https://dilab-oauth.example.workers.dev",
      yhihApiOrigin: "https://yhih-multiplayer.example.workers.dev",
      siteOrigin: "https://dilab-pnu.github.io"
    },
    DILabContent: {
      applyDomainData: (domain, payload) => Object.assign(sandbox.window.LAB_DATA, payload),
      saveCoreSnapshotFromLabData: () => { coreSnapshotSaved += 1; },
      markPublishedReloadWindow: () => { reloadMarked += 1; }
    },
    LAB_DATA: { publications: [], covers: [], news: [], memberGroups: [], alumni: [], photos: [], researchAreas: [], quotes: [], pi: {}, home: {}, location: {}, siteCopy: { pages: {} }, software: {}, games: [] },
    location: { hash: "#admin", hostname: "dilab-pnu.github.io", origin: "https://dilab-pnu.github.io" }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(adminSrc, sandbox, { filename: "js/admin.js" });

  let lastHtml = "";
  const rerender = () => {
    lastHtml = sandbox.window.renderDILabAdmin();
    sandbox.window.bindDILabAdminEvents(rerender);
  };
  rerender();
  for (const fn of scheduled.splice(0)) fn();
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  assert.equal(sandbox.window.LAB_DATA.publications.length, 1);
  assert.match(lastHtml, /adm-publish-btn/, "Editor stage must render publish button");

  // Add a publication locally -> ONLY publications.json is dirty!
  await savePubBtn.click();
  assert.equal(sandbox.window.__dilabAdminHasUnsavedChanges(), true);

  // Another editor concurrently edits content/news.json -> MUST NOT conflict with our publications.json edit!
  repo.advanceHeadExternally(
    { "content/news.json": JSON.stringify({ news: [{ id: "news-other", title: "Concurrent News" }] }, null, 2) + "\n" },
    "other editor edited news"
  );

  // Mutate publications mid-flight during publish -> dirty MUST stay true after first commit succeeds!
  midFlightMutate = () => {
    sandbox.window.LAB_DATA.publications.push({
      num: 3,
      year: 2026,
      authors: "C. Late",
      title: "Mid-flight Edit",
      journal: "Science",
      status: "",
      link: ""
    });
  };
  const treeLogsBefore = repo.log.filter((x) => x.method === "POST" && x.path.endsWith("/git/trees")).length;
  await pubBtn.click();
  const treeLog = repo.log.filter((x) => x.method === "POST" && x.path.endsWith("/git/trees"))[treeLogsBefore];
  assert.deepEqual(
    treeLog.body.tree.map((e) => e.path),
    ["content/publications.json"],
    "Must commit ONLY dirty content/publications.json and never touch untouched Lazy domains"
  );
  assert.equal(
    sandbox.window.__dilabAdminHasUnsavedChanges(),
    true,
    "Mid-flight edit added while commit was running must keep dirty=true"
  );
  assert.match(lastHtml, /저장 도중 추가된 편집본/);
  assert.ok(reloadMarked >= 1 && coreSnapshotSaved >= 1, "Must refresh local cache and mark reload window after commit");

  // Verify the other editor's concurrent content/news.json edit is preserved on HEAD!
  const headFilesAfter1 = repo.getHeadFiles();
  assert.match(repo.getBlobContentUtf8(headFilesAfter1["content/news.json"]), /Concurrent News/);

  // Publish again with no mid-flight mutation -> dirty becomes false
  await pubBtn.click();
  assert.equal(sandbox.window.__dilabAdminHasUnsavedChanges(), false);
  assert.match(lastHtml, /단일 커밋으로 저장 및 배포 완료/);

  // Simulate remote conflict on content/publications.json -> dirty stays true and syncFailed surfaces resync button
  repo.advanceHeadExternally(
    { "content/publications.json": JSON.stringify({ publications: [], covers: [] }, null, 2) + "\n" },
    "conflicting publications edit"
  );
  await savePubBtn.click();
  assert.equal(sandbox.window.__dilabAdminHasUnsavedChanges(), true);
  await pubBtn.click();
  assert.equal(sandbox.window.__dilabAdminHasUnsavedChanges(), true, "FILE_CONFLICT must preserve dirty state");
  assert.match(lastHtml, /저장 충돌\(409\)/);
  assert.match(lastHtml, /content\/publications\.json/);
  assert.match(lastHtml, /adm-resync-btn/);
});

test("Admin Studio: games tab toggle/reorder/save, unique member ID + unknown booth preservation, sync failure, and logout staleness guard", async () => {
  const adminSrc = fs.readFileSync(path.join(REPO_ROOT, "js", "admin.js"), "utf8");
  const initialRepoFiles = {
    "content/site.json": JSON.stringify({ home: {}, location: { places: [] }, siteCopy: { pages: {} }, quotes: [] }, null, 2) + "\n",
    "content/people.json": JSON.stringify(
      {
        pi: { id: "joonhee-kang", nameEn: "Joonhee Kang", nameKo: "강준희", links: [] },
        memberGroups: [
          {
            titleKo: "석사과정",
            titleEn: "M.S. Students",
            members: [
              { id: "minji-kim", name: "Minji Kim", nameKo: "김민지", role: "M.S.", roleKo: "석사", photo: "assets/m1.webp", faceUv: "assets/face_uv_99.jpg", boothIds: ["kg", "custom-zone"], active: false }
            ]
          }
        ],
        alumni: []
      },
      null,
      2
    ) + "\n",
    "content/publications.json": JSON.stringify({ publications: [], covers: [] }, null, 2) + "\n",
    "content/news.json": JSON.stringify({ news: [] }, null, 2) + "\n",
    "content/research.json": JSON.stringify({ researchAreas: [] }, null, 2) + "\n",
    "content/photos.json": JSON.stringify({ photos: [] }, null, 2) + "\n",
    "content/software.json": JSON.stringify({ software: { atmos: {}, kangd3: {} } }, null, 2) + "\n",
    "content/games.json": JSON.stringify(
      {
        games: [
          { id: "g_second", enabled: true, order: 2, titleKo: "둘째", titleEn: "Second", badgeKo: "b2", badgeEn: "b2", descKo: "d2", descEn: "d2", tagsKo: ["t2"], tagsEn: ["t2"] },
          { id: "g_first", enabled: true, order: 1, titleKo: "첫째", titleEn: "First", badgeKo: "b1", badgeEn: "b1", descKo: "d1", descEn: "d1", tagsKo: ["t1"], tagsEn: ["t1"] }
        ]
      },
      null,
      2
    ) + "\n"
  };

  let failSyncDomain = "";
  let onCommitHook = null;
  const repo = createFakeGitHubRepo(initialRepoFiles, {
    onRequest({ method, path: apiPath }) {
      if (method === "POST" && apiPath.endsWith("/git/commits") && onCommitHook) {
        const fn = onCommitHook;
        onCommitHook = null;
        fn();
      }
    }
  });

  const elements = new Map();
  const selectorAllMap = new Map();
  function makeEl(id, props = {}) {
    const handlers = {};
    const el = Object.assign(
      {
        id,
        value: "",
        checked: false,
        files: [],
        attrs: {},
        getAttribute(k) { return this.attrs[k] ?? null; },
        addEventListener(ev, fn) { handlers[ev] = fn; },
        async click() { if (handlers.click) return handlers.click({ preventDefault() {} }); }
      },
      props
    );
    if (id) elements.set(id, el);
    return el;
  }

  const pubBtn = makeEl("adm-publish-btn");
  const memSaveBtn = makeEl("adm-mem-save");
  const newsSaveBtn = makeEl("adm-news-save");
  makeEl("adm-news-title", { value: "New Paper Accepted" });
  makeEl("adm-news-agency", { value: "DI Lab" });
  makeEl("adm-news-cat", { value: "Award" });
  makeEl("adm-news-date", { value: "2026.12.31" });
  makeEl("adm-news-desc", { value: "Details" });
  makeEl("adm-news-links", { value: "" });
  makeEl("adm-news-files", { files: [] });
  makeEl("adm-mem-group", { value: "0" });
  makeEl("adm-mem-name-ko", { value: "김민지" });
  makeEl("adm-mem-name-en", { value: "Minji Kim" });
  makeEl("adm-mem-role-ko", { value: "석사과정" });
  makeEl("adm-mem-role-en", { value: "M.S. Student" });
  makeEl("adm-mem-photo-path", { value: "assets/m2.webp" });
  makeEl("adm-mem-faceuv-path", { value: "assets/face_uv_100.jpg" });
  makeEl("adm-mem-active", { checked: true });
  makeEl("adm-mem-kw-ko", { value: "" });
  makeEl("adm-mem-kw-en", { value: "" });
  makeEl("adm-mem-edu-ko", { value: "" });
  makeEl("adm-mem-edu-en", { value: "" });
  makeEl("adm-mem-car-ko", { value: "" });
  makeEl("adm-mem-car-en", { value: "" });
  makeEl("adm-mem-aliases", { value: "" });
  makeEl("adm-mem-email", { value: "" });
  makeEl("adm-mem-links", { value: "" });
  makeEl("adm-mem-file", { files: [] });

  const toggleBtn0 = makeEl("", { attrs: { "data-game-toggle": "0" } });
  const moveBtn1 = makeEl("", { attrs: { "data-game-move": "1,-1" } });
  const saveGameBtn0 = makeEl("", { attrs: { "data-game-save": "0" } });
  const kgBox = makeEl("", { value: "kg", checked: true });
  selectorAllMap.set("[data-game-toggle]", [toggleBtn0]);
  selectorAllMap.set("[data-game-move]", [moveBtn1]);
  selectorAllMap.set("[data-game-save]", [saveGameBtn0]);
  selectorAllMap.set('input[name="adm-mem-booth"]', [kgBox]);
  selectorAllMap.set('input[name="adm-mem-booth"]:checked', [kgBox]);

  let authGen = 1;
  let rosterRefreshMode = "ok"; // ok | 503 | 422 | logout_mid_refresh | calendar_401_mid_refresh
  const rosterRefreshCalls = [];
  const ghFetchOptsLog = [];
  const storage = new Map([["dilab_gh_token", "gho_valid_editor"]]);
  const scheduled = [];
  const sandbox = {
    console,
    confirm: () => true,
    setTimeout: (fn) => { scheduled.push(fn); return scheduled.length; },
    clearTimeout: () => {},
    TextEncoder,
    TextDecoder,
    btoa: (str) => Buffer.from(str, "binary").toString("base64"),
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
    URL,
    Blob,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: {
      getElementById: (id) => elements.get(id) || null,
      querySelector: () => null,
      querySelectorAll: (sel) => selectorAllMap.get(sel) || []
    },
    fetch: async (url, opts = {}) => {
      const apiPath = String(url).replace(/^https:\/\/api\.github\.com/, "");
      const makeRes = (status, bodyObj, headersMap = {}) => ({
        ok: status >= 200 && status < 300,
        status,
        headers: { get: (k) => headersMap[k.toLowerCase()] ?? null },
        text: async () => JSON.stringify(bodyObj),
        json: async () => bodyObj
      });
      if (String(url).startsWith("https://api.github.com")) {
        ghFetchOptsLog.push({ path: apiPath, method: opts.method || "GET", cache: opts.cache });
      }
      if (String(url).endsWith("/api/roster-refresh")) {
        rosterRefreshCalls.push({ url: String(url), method: opts.method, auth: opts.headers && opts.headers.Authorization });
        if (rosterRefreshMode === "503") return makeRes(503, { ok: false, error: "Temporary outage" });
        if (rosterRefreshMode === "422") return makeRes(422, { ok: false, error: "Duplicate member nameKo '김민지'" });
        if (rosterRefreshMode === "logout_mid_refresh") {
          authGen += 1;
          sandbox.window.__resetDILabAdminAuth();
          return makeRes(200, { ok: true, count: 2 });
        }
        if (rosterRefreshMode === "calendar_401_mid_refresh") {
          // Simulates js/calendar.js clearToken() advancing authGen without calling resetAdminAuthState()
          authGen += 1;
          return makeRes(200, { ok: true, count: 2 });
        }
        return makeRes(200, { ok: true, count: 2 });
      }
      if (apiPath === "/user") return makeRes(200, { login: "editor1", avatar_url: "", name: "Editor One" }, { "x-oauth-scopes": "repo, read:org" });
      if (apiPath === "/user/memberships/orgs/dilab-pnu") return makeRes(200, { state: "active", role: "member" });
      if (apiPath === "/repos/dilab-pnu/dilab-pnu.github.io") return makeRes(200, { permissions: { push: true } });
      if (apiPath === "/orgs/dilab-pnu/teams/website-editors/memberships/editor1") return makeRes(200, { state: "active", role: "member" });
      const contentMatch = apiPath.match(/^\/repos\/dilab-pnu\/dilab-pnu\.github\.io\/contents\/(content\/([a-z]+)\.json)\?ref=/);
      if (contentMatch) {
        if (failSyncDomain && contentMatch[2] === failSyncDomain) {
          return makeRes(500, { message: "Simulated sync failure" });
        }
        const curSha = repo.getHeadFiles()[contentMatch[1]];
        const contentB64 = Buffer.from(repo.getBlobContentUtf8(curSha), "utf8").toString("base64");
        return makeRes(200, { sha: curSha, content: contentB64 });
      }
      try {
        return makeRes(200, await repo.requestFn(apiPath, opts));
      } catch (err) {
        return makeRes(err.status || 500, { message: err.message });
      }
    },
    window: null
  };
  sandbox.window = {
    addEventListener: () => {},
    DILAB_CONFIG: {
      org: "dilab-pnu",
      repo: "dilab-pnu/dilab-pnu.github.io",
      publishBranch: "develop",
      editorsTeam: "website-editors",
      yhihApiOrigin: "https://yhih-multiplayer.example.workers.dev",
      siteOrigin: "https://dilab-pnu.github.io"
    },
    DILabAuth: {
      getAuthGen: () => authGen,
      readToken: () => storage.get("dilab_gh_token") || "",
      saveToken: (t) => storage.set("dilab_gh_token", t),
      clearGhTokenOnly: () => storage.delete("dilab_gh_token"),
      bindOAuthListener: () => {}
    },
    LAB_DATA: { publications: [], covers: [], news: [], memberGroups: [], alumni: [], photos: [], researchAreas: [], quotes: [], pi: {}, home: {}, location: {}, siteCopy: { pages: {} }, software: {}, games: [] },
    location: { hash: "#admin", hostname: "dilab-pnu.github.io", origin: "https://dilab-pnu.github.io" }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(adminSrc, sandbox, { filename: "js/admin.js" });

  let lastHtml = "";
  const rerender = () => {
    lastHtml = sandbox.window.renderDILabAdmin();
    sandbox.window.bindDILabAdminEvents(rerender);
  };

  // 1) Partial 8-domain sync failure must set syncFailed=true and disable publish
  failSyncDomain = "games";
  rerender();
  for (const fn of scheduled.splice(0)) fn();
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  assert.match(lastHtml, /adm-resync-btn/, "Partial sync failure must surface resync button");

  // 2) Clean resync succeeds
  failSyncDomain = "";
  sandbox.window.__resetDILabAdminAuth();
  rerender();
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  assert.doesNotMatch(lastHtml, /adm-resync-btn/);

  // 3) Games tab sorts by order (g_first before g_second), toggles & reorders, commits ONLY content/games.json
  sandbox.window.__dilabAdminInitialTab = "games";
  rerender();
  assert.deepEqual(Array.from(sandbox.window.LAB_DATA.games, (g) => g.id), ["g_first", "g_second"]);
  await toggleBtn0.click();
  assert.equal(sandbox.window.LAB_DATA.games[0].enabled, false);
  await moveBtn1.click();
  assert.deepEqual(Array.from(sandbox.window.LAB_DATA.games, (g) => g.id), ["g_second", "g_first"]);
  assert.deepEqual(Array.from(sandbox.window.LAB_DATA.games, (g) => g.order), [1, 2]);
  await saveGameBtn0.click();
  assert.deepEqual(Array.from(sandbox.window.LAB_DATA.games[0].tagsKo), ["t2"], "Missing tag input must preserve existing tags");

  const treesBeforeGames = repo.log.filter((x) => x.method === "POST" && x.path.endsWith("/git/trees")).length;
  await pubBtn.click();
  const gamesTree = repo.log.filter((x) => x.method === "POST" && x.path.endsWith("/git/trees"))[treesBeforeGames];
  assert.deepEqual(gamesTree.body.tree.map((e) => e.path), ["content/games.json"]);
  assert.equal(rosterRefreshCalls.length, 0, "Committing games.json must NOT trigger /api/roster-refresh");

  // Verify ghFetch passes cache: "no-store" on GitHub ref & contents reads (prevents 60s browser cache conflicts)
  const refReads = ghFetchOptsLog.filter((x) => x.method === "GET" && x.path.includes("/git/ref/heads/"));
  assert.ok(refReads.length >= 1, "Expected at least one GET /git/ref/heads/ call");
  assert.ok(refReads.every((x) => x.cache === "no-store"), "Every GitHub ref read must pass cache: 'no-store'");

  // 3b) New news item created via #admin always gets a non-empty unique id
  await newsSaveBtn.click();
  assert.ok(sandbox.window.LAB_DATA.news[0] && sandbox.window.LAB_DATA.news[0].id, "New news item must get an auto-generated id");
  const newsId1 = sandbox.window.LAB_DATA.news[0].id;
  await newsSaveBtn.click();
  assert.notEqual(sandbox.window.LAB_DATA.news[0].id, newsId1, "Duplicate news title/date must get distinct suffixed id");

  // 4) Member save validates faceUv, duplicate active nameKo, and active unknown boothIds before mutating LAB_DATA
  makeEl("adm-mem-faceuv-path", { value: "assets/face_uv_15.jpg?v=bg9" });
  await memSaveBtn.click();
  assert.equal(sandbox.window.LAB_DATA.memberGroups[0].members.length, 1, "Invalid ?v= faceUv must be rejected");
  assert.match(lastHtml, /쿼리스트링/);
  makeEl("adm-mem-faceuv-path", { value: "assets/face_uv_100.jpg" });

  // Adding active "김민지" succeeds because existing "김민지" is inactive (active: false), and generates unique slug "minji-kim-2"
  await memSaveBtn.click();
  const added = sandbox.window.LAB_DATA.memberGroups[0].members[1];
  assert.equal(added.id, "minji-kim-2", "Homonymous member must get unique slug suffix");
  assert.equal(added.faceUv, "assets/face_uv_100.jpg");
  assert.deepEqual(Array.from(added.boothIds), ["kg"]);
  assert.equal(added.active, true);

  // Attempting to add a SECOND active "김민지" with a selected photo must be rejected BEFORE compressing/queuing uploads
  makeEl("adm-mem-file", { files: [{ name: "should_not_upload.jpg" }] });
  await memSaveBtn.click();
  assert.equal(sandbox.window.LAB_DATA.memberGroups[0].members.length, 2, "Duplicate active nameKo must be rejected");
  assert.match(lastHtml, /동일한 한글 이름/);
  makeEl("adm-mem-file", { files: [] });

  await pubBtn.click();
  assert.equal(rosterRefreshCalls.length, 1, "Committing content/people.json must fire POST /api/roster-refresh");
  assert.equal(rosterRefreshCalls[0].method, "POST");
  assert.equal(rosterRefreshCalls[0].auth, "Bearer gho_valid_editor");
  assert.match(lastHtml, /YHIH 로스터 즉시 동기화 완료/);

  // 5) Editing inactive member preserves unknown boothIds ("custom-zone"), while turning it active with custom-zone is blocked;
  //    non-fatal 503 clears dirty with 10-min note, whereas 422 surfaces Worker error WITHOUT false 10-min promise
  const editMemBtn = makeEl("", { attrs: { "data-edit-mem": "0,0" } });
  selectorAllMap.set("[data-edit-mem]", [editMemBtn]);
  rerender();
  await editMemBtn.click();
  makeEl("adm-mem-name-ko", { value: "김민지B" });
  makeEl("adm-mem-active", { checked: true });
  await memSaveBtn.click();
  assert.match(lastHtml, /공식 부스 목록/, "Active member with unknown custom-zone boothId must be rejected");
  makeEl("adm-mem-active", { checked: false });
  await memSaveBtn.click();
  const edited = sandbox.window.LAB_DATA.memberGroups[0].members[0];
  assert.equal(edited.id, "minji-kim");
  assert.ok(edited.boothIds.includes("custom-zone"), "Inactive member must preserve unknown boothIds");
  rosterRefreshMode = "503";
  await pubBtn.click();
  assert.equal(sandbox.window.__dilabAdminHasUnsavedChanges(), false, "Non-fatal 503 on /api/roster-refresh must still clear dirty after commit");
  assert.match(lastHtml, /YHIH 로스터 갱신 HTTP 503/);

  await editMemBtn.click();
  makeEl("adm-mem-role-ko", { value: "박사과정" });
  await memSaveBtn.click();
  rosterRefreshMode = "422";
  await pubBtn.click();
  assert.match(lastHtml, /HTTP 422: Duplicate member nameKo/);
  assert.doesNotMatch(lastHtml, /최대 10분 내 자동 반영/, "422 validation rejection must NOT promise 10-minute auto-sync");

  // 6) Calendar 401 advancing authGen during publish must clear adminState.saving and prompt resync instead of false conflict
  await editMemBtn.click();
  makeEl("adm-mem-role-ko", { value: "석박통합" });
  await memSaveBtn.click();
  rosterRefreshMode = "calendar_401_mid_refresh";
  await pubBtn.click();
  assert.doesNotMatch(lastHtml, /배포 중\.\.\./, "Stale publish after external authGen bump must clear saving flag");
  assert.match(lastHtml, /adm-resync-btn/, "Stale publish while still in editor must set syncFailed and prompt resync");
  assert.match(lastHtml, /최신 콘텐츠 다시 동기화/);
  // Resync clears syncFailed before test 7
  const resyncBtn = makeEl("adm-resync-btn");
  rerender();
  await resyncBtn.click();

  // 7) Logging out during /api/roster-refresh await must suppress post-await UI overwrite
  await editMemBtn.click();
  makeEl("adm-mem-role-ko", { value: "연구원" });
  await memSaveBtn.click();
  rosterRefreshMode = "logout_mid_refresh";
  await pubBtn.click();
  assert.equal(sandbox.window.__dilabAdminHasUnsavedChanges(), false, "Logged-out session must remain cleanly logged out after mid-refresh logout");
  assert.doesNotMatch(lastHtml, /YHIH 로스터 즉시 동기화 완료/);
});



