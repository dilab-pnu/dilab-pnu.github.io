import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  WORLD_MIN_X,
  WORLD_MAX_X,
  WORLD_MIN_Z,
  WORLD_MAX_Z,
  PERSONAL_MIN_XZ,
  PERSONAL_MAX_XZ,
  WORLD_MIN_Y,
  WORLD_MAX_Y,
  ROOMS_META,
  ROOM_IDS,
  ROOM_COLS,
  ROOM_Z_WINGS,
  FLOOR_YS,
  PUBLIC_SPACE_RECTS,
  PUBLIC_SPACE_MARGIN,
  PUBLIC_SPACE_MIN_Y,
  PUBLIC_SPACE_MAX_Y,
  isPublicSpaceBuffer,
  sanitizeWorldId,
  findRoomEditAt,
  findRoomInteriorAt,
  isRooftopTerrace,
  isLabBuildingZone,
  blockZoneOf
} from "./world-layout.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");

test("world-layout: Building 311 rooms, bounds, public-space buffers, zones, and worldId sanitization", () => {
  assert.equal(WORLD_MIN_X, -64);
  assert.equal(WORLD_MAX_X, 63);
  assert.equal(WORLD_MIN_Z, -64);
  assert.equal(WORLD_MAX_Z, 63);
  assert.equal(PERSONAL_MIN_XZ, -32);
  assert.equal(PERSONAL_MAX_XZ, 31);
  assert.equal(WORLD_MIN_Y, -8);
  assert.equal(WORLD_MAX_Y, 31);

  assert.equal(ROOMS_META.length, 8);
  assert.deepEqual(
    Array.from(ROOM_IDS).sort(),
    ["101", "102", "103", "104", "201", "202", "203", "204"]
  );
  assert.equal(PUBLIC_SPACE_RECTS.length, 13);

  // Room interior & 1-block edit margin checks
  const r101 = findRoomInteriorAt(-12, 4, -8);
  assert.ok(r101 && r101.id === "101");
  assert.equal(findRoomEditAt(-17, 2, -12)?.id, "101");
  assert.equal(findRoomInteriorAt(40, 2, 40), null);

  // Public space buffer includes 1-block margin up to y=7, excludes y=8+
  assert.equal(isPublicSpaceBuffer(0, 3, 25), true);
  assert.equal(isPublicSpaceBuffer(2, 3, 28), true);
  assert.equal(isPublicSpaceBuffer(0, 8, 25), false);
  assert.equal(isPublicSpaceBuffer(40, 2, 40), false);

  // Zone classification
  assert.equal(isRooftopTerrace(0, 16, 0), true);
  assert.equal(blockZoneOf(0, 16, 0), "rooftop");
  assert.equal(isLabBuildingZone(0, 5, 0), true);
  assert.equal(blockZoneOf(0, 5, 0), "building");
  assert.equal(blockZoneOf(40, 2, 40), "outdoor");

  // World ID sanitization
  assert.equal(sanitizeWorldId(""), "main");
  assert.equal(sanitizeWorldId("main-311"), "main");
  assert.equal(sanitizeWorldId("home-Alice_1"), "home-alice_1");
  assert.equal(sanitizeWorldId("home-"), "main");
  assert.equal(sanitizeWorldId("../evil"), "main");
});

test("world-layout parity: your-home-is-here/src/data/world-layout.js matches workers/shared/world-layout.js exactly", async () => {
  const wl = await import(pathToFileURL(path.join(REPO_ROOT, "your-home-is-here", "src", "data", "world-layout.js")).href);
  assert.ok(wl, "YHIH world-layout ESM module must export layout bindings");

  // Exact scalar & array parity
  assert.equal(wl.WORLD_MIN_X, WORLD_MIN_X);
  assert.equal(wl.WORLD_MAX_X, WORLD_MAX_X);
  assert.equal(wl.WORLD_MIN_Z, WORLD_MIN_Z);
  assert.equal(wl.WORLD_MAX_Z, WORLD_MAX_Z);
  assert.equal(wl.PERSONAL_MIN_XZ, PERSONAL_MIN_XZ);
  assert.equal(wl.PERSONAL_MAX_XZ, PERSONAL_MAX_XZ);
  assert.equal(wl.WORLD_MIN_Y, WORLD_MIN_Y);
  assert.equal(wl.WORLD_MAX_Y, WORLD_MAX_Y);
  assert.equal(wl.PUBLIC_SPACE_MARGIN, PUBLIC_SPACE_MARGIN);
  assert.equal(wl.PUBLIC_SPACE_MIN_Y, PUBLIC_SPACE_MIN_Y);
  assert.equal(wl.PUBLIC_SPACE_MAX_Y, PUBLIC_SPACE_MAX_Y);
  assert.deepEqual(JSON.parse(JSON.stringify(wl.PUBLIC_SPACE_RECTS)), PUBLIC_SPACE_RECTS);
  assert.deepEqual(JSON.parse(JSON.stringify(wl.ROOM_COLS)), ROOM_COLS);
  assert.deepEqual(JSON.parse(JSON.stringify(wl.ROOM_Z_WINGS)), ROOM_Z_WINGS);
  assert.deepEqual(JSON.parse(JSON.stringify(wl.FLOOR_YS)), FLOOR_YS);
  assert.deepEqual(Array.from(wl.ROOM_IDS).sort(), Array.from(ROOM_IDS).sort());
  assert.equal(wl.ROOMS_META.length, ROOMS_META.length);
  for (let i = 0; i < ROOMS_META.length; i++) {
    const serverRoom = ROOMS_META[i];
    const clientRoom = wl.ROOMS_META[i];
    for (const key of Object.keys(serverRoom)) {
      assert.equal(clientRoom[key], serverRoom[key], `Room ${serverRoom.id} mismatch on ${key}`);
    }
    assert.ok(typeof clientRoom.doorZ === "number", `Client room ${clientRoom.id} must include doorZ`);
  }

  // Verify YHIH ESM modules bind FLOOR_YS with { floor, y0 } objects for elevator & collision loops
  const worldDataSrc = fs.readFileSync(path.join(REPO_ROOT, "your-home-is-here", "src", "core", "world-data.js"), "utf8");
  assert.match(worldDataSrc, /FLOOR_YS\.map\(\(\[floor, y0\]\) =>/);
  const mappedFloors = JSON.parse(JSON.stringify(wl.FLOOR_YS)).map(([floor, y0]) => ({ floor, y0 }));
  assert.deepEqual(mappedFloors, [{ floor: 1, y0: 3 }, { floor: 2, y0: 9 }]);

  // Exact helper parity across all building sub-zones and y-boundaries
  const samplePts = [
    [-12, 4, -8], [-17, 2, -12], [0, 3, 25], [2, 3, 28], [0, 8, 25],
    [0, -1, 25], [0, 0, 25], [0, 7, 25],
    [0, 14, 0], [0, 15, 0], [0, 16, 0], [0, 31, 0], [0, 32, 0],
    [0, 5, 0], [-22, 6, 0], [0, 4, 14], [0, 4, -14],
    [-25, 6, 10], [40, 2, 40], [18, 4, 0], [-27, 4, 0]
  ];
  for (const [x, y, z] of samplePts) {
    assert.equal(wl.isPublicSpaceBuffer(x, y, z), isPublicSpaceBuffer(x, y, z), `isPublicSpaceBuffer(${x},${y},${z})`);
    assert.equal(wl.isRooftopTerrace(x, y, z), isRooftopTerrace(x, y, z), `isRooftopTerrace(${x},${y},${z})`);
    assert.equal(wl.isLabBuildingZone(x, y, z), isLabBuildingZone(x, y, z), `isLabBuildingZone(${x},${y},${z})`);
    assert.equal(wl.blockZoneOf(x, y, z), blockZoneOf(x, y, z), `blockZoneOf(${x},${y},${z})`);
    assert.equal(wl.findRoomEditAt(x, y, z)?.id || null, findRoomEditAt(x, y, z)?.id || null, `findRoomEditAt(${x},${y},${z})`);
    assert.equal(wl.findRoomInteriorAt(x, y, z)?.id || null, findRoomInteriorAt(x, y, z)?.id || null, `findRoomInteriorAt(${x},${y},${z})`);
  }
  for (const raw of ["", "main", "main-311", "home-Alice_1", "home-", "../evil"]) {
    assert.equal(wl.sanitizeWorldId(raw), sanitizeWorldId(raw), `sanitizeWorldId(${raw})`);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(wl.getWorldBounds("main"))), { minX: -64, maxX: 63, minZ: -64, maxZ: 63 });
  assert.deepEqual(JSON.parse(JSON.stringify(wl.getWorldBounds("home-alice"))), { minX: -32, maxX: 31, minZ: -32, maxZ: 31 });
  assert.equal(wl.mergeWorldMeta({ allowVisitors: false, visitorAccess: "view" }, { allowVisitors: true }).visitorAccess, "all");
  assert.equal(wl.mergeWorldMeta({ allowVisitors: false, visitorAccess: "view" }, { visitorAccess: "members" }).allowVisitors, true);
});

test("YHIHNet & YHIHAuthUI ESM modules: WS ack multiplexing, HTTP fallback, origin resolution, and menu UI rendering", async () => {
  const net = await import(pathToFileURL(path.join(REPO_ROOT, "your-home-is-here", "src", "net", "client.js")).href);
  const authUi = await import(pathToFileURL(path.join(REPO_ROOT, "your-home-is-here", "src", "ui", "auth-ui.js")).href);
  const sentFrames = [];
  const fetchCalls = [];
  let storedGhToken = null;
  const savedGlobals = new Map();
  const patchGlobal = (k, v) => {
    savedGlobals.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  };
  const mockWin = {};
  patchGlobal("window", mockWin);
  patchGlobal("WebSocket", { OPEN: 1 });
  patchGlobal("localStorage", { getItem: (k) => (k === "dilab_gh_token" ? storedGhToken : null) });
  patchGlobal("sessionStorage", { getItem: () => null });
  patchGlobal("fetch", async (url, init) => {
    fetchCalls.push({ url: String(url), init });
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  });
  try {
  assert.ok(net && authUi, "YHIH net/client.js and ui/auth-ui.js ESM modules must load");

  // Origin resolution & WS URL builder (prod, localhost, ?mp=ws, ?mp=local, empty ticket)
  const orig = net.resolveOrigins(
    { yhihApiOrigin: "https://yhih.example.workers.dev/", oauthApiOrigin: "https://oauth.example.workers.dev/" },
    { hostname: "dilab-pnu.github.io", search: "" }
  );
  assert.equal(orig.mpWorkerOrigin, "https://yhih.example.workers.dev");
  assert.equal(orig.mpWsOrigin, "wss://yhih.example.workers.dev");
  assert.equal(orig.useWsMultiplayer, true);
  assert.equal(net.resolveOrigins({}, { hostname: "127.0.0.1", search: "" }).useWsMultiplayer, false);
  assert.equal(net.resolveOrigins({}, { hostname: "127.0.0.1", search: "?mp=ws" }).useWsMultiplayer, true);
  assert.equal(net.resolveOrigins({}, { hostname: "dilab-pnu.github.io", search: "?mp=local" }).useWsMultiplayer, false);
  assert.equal(
    net.buildWsUrl({ wsOrigin: orig.mpWsOrigin, clientId: "c1", worldId: "home-alice", ticket: "t_123" }),
    "wss://yhih.example.workers.dev/ws?cid=c1&world=home-alice&gt=t_123&imgRef=1"
  );
  assert.equal(net.buildWsUrl({ wsOrigin: orig.mpWsOrigin, clientId: "c1", worldId: "main", ticket: "" }), "");

  // WS action transport: fire-and-forget move + tracked reqId ack + error ack + disconnect 503 + HTTP fallback
  let fakeWs = { readyState: 1, send: (s) => sentFrames.push(JSON.parse(s)) };
  const transport = net.createActionTransport({
    isDisabled: () => false,
    getClientId: () => "c1",
    useWsMultiplayer: true,
    getWs: () => fakeWs,
    getWsAuthTicket: () => "t_123",
    mpWorkerOrigin: orig.mpWorkerOrigin,
    getWorldId: () => "main"
  });
  const mvRes = await transport.postAction({ action: "move", x: 1, y: 2, z: 3 });
  assert.equal(mvRes.ok, true);
  assert.equal(sentFrames[0].reqId, undefined, "move must be fire-and-forget without reqId");

  assert.equal(transport.handleAckMessage({ type: "chat", text: "hi" }), false);
  const claimPromise = transport.postAction({ action: "claim_room", roomId: "101" });
  const claimFrame = sentFrames[1];
  assert.ok(claimFrame && claimFrame.reqId, "claim_room must include reqId");
  assert.equal(transport.handleAckMessage({ type: "ack", reqId: claimFrame.reqId, ok: true, status: 200, data: { roomId: "101" } }), true);
  const claimRes = await claimPromise;
  assert.equal(claimRes.ok, true);
  assert.deepEqual(await claimRes.json(), { roomId: "101" });

  const deniedPromise = transport.postAction({ action: "place_block", bx: 0, by: 0, bz: 0 });
  const deniedFrame = sentFrames[2];
  assert.equal(transport.handleAckMessage({ type: "ack", reqId: deniedFrame.reqId, ok: false, status: 403, data: { error: "forbidden" } }), true);
  const deniedRes = await deniedPromise;
  assert.equal(deniedRes.ok, false);
  assert.equal(deniedRes.status, 403);

  // Disconnect resolves pending with 503 and clears pending queue
  const pendingP = transport.postAction({ action: "place_block", bx: 1, by: 2, bz: 3 });
  assert.equal(transport.getPendingCount(), 1);
  transport.clearPending("disconnected");
  const discRes = await pendingP;
  assert.equal(discRes.ok, false);
  assert.equal(discRes.status, 503);
  assert.equal(transport.getPendingCount(), 0);

  // Closed WS falls back to HTTP /api/action for non-move actions with full JSON payload, never for move
  fakeWs = null;
  assert.equal(await transport.postAction({ action: "move", x: 0, y: 0, z: 0 }), null);
  await transport.postAction({ action: "chat", text: "hi" });
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, "https://yhih.example.workers.dev/api/action?world=main");
  assert.equal(fetchCalls[0].init.method, "POST");
  assert.equal(fetchCalls[0].init.headers["Content-Type"], "application/json");
  assert.equal(fetchCalls[0].init.headers["X-YHIH-Ticket"], "t_123");
  assert.deepEqual(JSON.parse(fetchCalls[0].init.body), { cid: "c1", action: "chat", text: "hi" });

  // HTTP ticket / guest-session / guest-logs helpers
  await net.requestWsTicket(orig.mpWorkerOrigin, "gho_tok");
  assert.equal(fetchCalls.at(-1).url, "https://yhih.example.workers.dev/api/ws-ticket");
  assert.equal(fetchCalls.at(-1).init.method, "POST");
  assert.equal(fetchCalls.at(-1).init.headers.Authorization, "Bearer gho_tok");

  await net.fetchGuestSession(orig.mpWorkerOrigin, "gst_tok");
  assert.equal(fetchCalls.at(-1).url, "https://yhih.example.workers.dev/api/guest-session");
  assert.equal(fetchCalls.at(-1).init.headers.Authorization, "Bearer gst_tok");

  await net.fetchGuestLogs(orig.mpWorkerOrigin, "gho_tok");
  assert.equal(fetchCalls.at(-1).url, "https://yhih.example.workers.dev/api/guest-logs");

  await net.postGuestLogAction(orig.mpWorkerOrigin, "gho_tok", { action: "revoke", email: "v@example.com" });
  assert.equal(fetchCalls.at(-1).url, "https://yhih.example.workers.dev/api/guest-logs");
  assert.deepEqual(JSON.parse(fetchCalls.at(-1).init.body), { action: "revoke", email: "v@example.com" });

  // YHIHAuthUI.refreshAuthMenuUI across MEMBER, ADMIN, GUEST, logged-out, and RESUME branches
  const makeClassList = (initial = []) => {
    const set = new Set(initial);
    return { add: (c) => set.add(c), remove: (c) => set.delete(c), toggle: (c, f) => (f ? set.add(c) : set.delete(c)), contains: (c) => set.has(c) };
  };
  const runMenu = (overrides) => {
    const ghUserName = { textContent: "" };
    const authRoleBadge = { textContent: "", classList: makeClassList() };
    const btnPlay = { textContent: "", classList: makeClassList() };
    authUi.refreshAuthMenuUI(Object.assign({
      authState: { isGuest: false, isGoogleVisitor: false, isHuiyeol: false, name: "김보경", ghLogin: "bbo-k", avatarUrl: "", faceUv: "" },
      wsAuthTicket: "t_123",
      hasStartedOnce: false,
      hasVerifiedAccess: () => true,
      menuOverlay: null,
      ghUserName,
      ghUserSub: { textContent: "" },
      ghAvatarImg: null,
      btnGithubLogin: { classList: makeClassList() },
      btnGithubLogout: { classList: makeClassList() },
      googleLoginWrap: { classList: makeClassList() },
      authRoleBadge,
      btnPlay
    }, overrides));
    return { ghUserName, authRoleBadge, btnPlay };
  };
  const memberRes = runMenu({});
  assert.equal(memberRes.ghUserName.textContent, "김보경 (@bbo-k)");
  assert.equal(memberRes.authRoleBadge.textContent, "MEMBER");
  assert.equal(memberRes.btnPlay.textContent, "311동 입장하기 (GitHub)");

  const adminRes = runMenu({ authState: { isGuest: false, isGoogleVisitor: false, isHuiyeol: true, name: "관리자", ghLogin: "owner", avatarUrl: "", faceUv: "" } });
  assert.equal(adminRes.authRoleBadge.textContent, "ADMIN");

  const guestRes = runMenu({ authState: { isGuest: true, isGoogleVisitor: true, isHuiyeol: false, name: "방문자", ghLogin: "", avatarUrl: "", faceUv: "" } });
  assert.equal(guestRes.authRoleBadge.textContent, "GUEST");
  assert.equal(guestRes.btnPlay.textContent, "311동 입장하기 (게스트)");

  const loggedOutRes = runMenu({
    authState: { isGuest: true, isGoogleVisitor: false, isHuiyeol: false, name: "Guest", ghLogin: "", avatarUrl: "", faceUv: "" },
    wsAuthTicket: "",
    hasVerifiedAccess: () => false
  });
  assert.equal(loggedOutRes.btnPlay.classList.contains("is-locked"), true);
  assert.equal(loggedOutRes.btnPlay.textContent, "로그인 후 311동 입장");

  const resumeRes = runMenu({ hasStartedOnce: true, menuOverlay: { classList: makeClassList(["open"]) } });
  assert.equal(resumeRes.btnPlay.textContent, "계속 탐험하기 (RESUME)");

  // YHIHAuthUI.renderMemberLinkBox hides box for guests and shows linked status for linked GitHub members
  const linkBox = { classList: makeClassList() };
  const linkStatus = { textContent: "", style: {} };
  const linkForm = { classList: makeClassList() };
  mockWin.YHIHCore = { OFFICIAL_LAB_ROSTER: [{ nameKo: "김보경", nameEn: "Bokyung Kim" }], memberLinkCache: { byLogin: { "bbo-k": "김보경" }, byMember: { "김보경": "bbo-k" } }, getLinkedMemberName: (l) => (l === "bbo-k" ? "김보경" : "") };
  authUi.renderMemberLinkBox({ authState: { isGuest: true, ghLogin: "" }, memberLinkBox: linkBox, normKey: (s) => s });
  assert.equal(linkBox.classList.contains("hidden"), true);
  authUi.renderMemberLinkBox({ authState: { isGuest: false, ghLogin: "bbo-k", isHuiyeol: false }, memberLinkBox: linkBox, memberLinkStatus: linkStatus, memberLinkForm: linkForm, normKey: (s) => s });
  assert.equal(linkBox.classList.contains("hidden"), false);
  assert.match(linkStatus.textContent, /김보경/);
  assert.equal(linkForm.classList.contains("hidden"), true);

  // YHIHAuthUI.loadAdminVisitorLogs refuses non-admin calls even when a GitHub token is present
  storedGhToken = "gho_non_admin";
  try {
    const callsBeforeGuard = fetchCalls.length;
    await authUi.loadAdminVisitorLogs({ authState: { isHuiyeol: false }, visitorLogsBody: { innerHTML: "" }, mpWorkerOrigin: orig.mpWorkerOrigin });
    assert.equal(fetchCalls.length, callsBeforeGuard, "Non-admin loadAdminVisitorLogs must make 0 fetch calls");
  } finally {
    storedGhToken = null;
  }
  } finally {
    for (const [k, desc] of savedGlobals.entries()) {
      if (desc) Object.defineProperty(globalThis, k, desc);
      else delete globalThis[k];
    }
  }
});
