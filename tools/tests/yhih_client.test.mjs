// Domain test suite: Your Home Is Here 3D client (FX pool, PBR textures, geometry merging, chunks, lighting, campus mechanics, offline preview).
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import vm from "node:vm";
import { pathToFileURL } from "node:url";
import { openWorldRoom } from "./helpers/cf_workers_runtime.mjs";
import {
  ROOT,
  readRepoFile,
  readWorkerSources,
  readSiteSources,
  readYhihClientSources,
  loadFunctionFromSource
} from "./helpers/repo_sources.mjs";
import {
  ALICE,
  putProp,
  ARCHITECTURAL_BLOCK_IDS,
  HIDDEN_LEGACY_BLOCK_IDS,
  loadFxSystem,
  assertNear,
  loadThreeWithCoreAndProps
} from "./helpers/yhih_fixtures.mjs";

test("YHIH client: roommate rights, typed reset confirmation and release version", async () => {
  const gameSrc = readYhihClientSources();
  const yhihHtml = readRepoFile("your-home-is-here/index.html");
  const perms = await import(pathToFileURL(path.join(ROOT, "your-home-is-here/src/core/permissions.js")).href);

  const isRoomMember = vm.runInNewContext(
    `(${loadFunctionFromSource(gameSrc, /function isRoomMember\(info\) \{/)})`,
    { isMyOwnerKey: (key) => key === "bob" }
  );
  assert.equal(isRoomMember(null), false);
  assert.equal(isRoomMember({ ownerKey: "bob" }), true);
  assert.equal(isRoomMember({ ownerKey: "alice" }), false, "Rooms from an older worker have no roommates field");
  assert.equal(isRoomMember({ ownerKey: "alice", roommates: [{ memberKey: "bob" }] }), true);
  assert.equal(isRoomMember({ ownerKey: "alice", roommates: [{ memberKey: "carol" }] }), false);
  for (const signature of [/function canEditAt\(/, /function canEditPropAt\(/]) {
    assert.match(loadFunctionFromSource(gameSrc, signature), /!isRoomMember\(info\)/);
  }

  const confirmSrc = loadFunctionFromSource(gameSrc, /function confirmWorldReset\(\) \{/);
  const confirmWith = (typed) => vm.runInNewContext(`(${confirmSrc})()`, {
    window: { prompt: () => typed },
    getState: () => ({ currentWorldId: "home-alice" }),
    isResetConfirmed: perms.isResetConfirmed,
    showToast: () => {}
  });
  assert.equal(confirmWith("home-alice"), true);
  assert.equal(confirmWith(" 초기화 "), true);
  for (const typed of [null, "", "yes", "main"]) assert.equal(confirmWith(typed), false);
  const guardedResets = gameSrc.match(/if \(!confirmWorldReset\(\) \|\| !\(await requestWorldReset\(\)\)\) return;/g) || [];
  assert.equal(guardedResets.length, 2, "Both reset buttons ask first");
  assert.equal((gameSrc.match(/action: "reset"/g) || []).length, 1);

  assert.match(yhihHtml, /id="menu-version-badge"[^>]*>v0\.5\.9</);
  assert.match(yhihHtml, /id="patch-notes-title">UPDATE v0\.5\.9 /);
  const appVerMatch = readSiteSources().match(/const ASSET_VER = "([^"]+)";/);
  assert.ok(appVerMatch, "ASSET_VER must be declared in src/site/state.js");
  const ver = appVerMatch[1];
  for (const asset of ["css/styles.css", "../js/config.js", "../js/three.min.js", "../js/content-loader.js", "js/engine/yhih_registry.js", "js/engine/yhih_core.js", "js/engine/yhih_avatar.js", "js/props.js", "js/engine/yhih_lab_objects.js", "src/index.js"]) {
    assert.ok(yhihHtml.includes(`"${asset}?v=${ver}"`), `${asset} must carry synced cache key ${ver}`);
  }
  assert.doesNotMatch(readRepoFile("index.html"), /\?v=ed6[012345]\b/);
  assert.doesNotMatch(yhihHtml, /32×32|32x32/, "Personal worlds are 64x64 now");
});

test("YHIH FX system: two-argument callers keep the 36-particle cap and the default puff look", () => {
  const { createFxSystem, scene, children, stats, Vec3 } = loadFxSystem();
  const tracked = [];
  const fx = createFxSystem(scene, (o) => { tracked.push(o); return o; });
  assert.equal(tracked.length, 1, "The shared texture goes through the caller's tracker");

  fx.spawnSmokePuff(new Vec3(1, 2, 3), 1, 2, 0, 0.5, 1, 0.8);
  const [sprite] = children;
  fx.update(0.5);
  assertNear(sprite.position.x, 1.5);
  assertNear(sprite.position.y, 3);
  assertNear(sprite.position.z, 3);
  assertNear(sprite.scale.x, 0.5 + (0.5 * 2.4 - 0.5) * 0.5);
  assertNear(sprite.material.opacity, 0.4);

  for (let i = 0; i < 50; i++) fx.spawnSmokePuff(new Vec3(), 0, 0.4, 0, 0.2, 1, 0.5);
  assert.equal(fx.getActiveCount(), 36);
  assert.equal(stats.sprites, 36);

  fx.dispose();
  assert.equal(children.size, 0);
  assert.equal(stats.disposedMaterials, 36);
  assert.equal(stats.disposedTextures, 0, "The tracker owns a tracked texture");
});

test("YHIH FX system: maxParticles pool reuses sprites, hides expired ones and disposes everything", () => {
  const { createFxSystem, scene, children, stats, Vec3 } = loadFxSystem();
  const fx = createFxSystem(scene, null, { maxParticles: 4 });
  const visible = () => [...children].filter((s) => s.visible).length;
  assert.equal(fx.getActiveCount(), 0);
  assert.equal(stats.sprites, 0, "Sprites are only created when needed");

  for (let i = 0; i < 10; i++) fx.spawnSmokePuff(new Vec3(i, 0, 0), 0, 0.4, 0, 0.2, 1, 0.5);
  assert.equal(fx.getActiveCount(), 4);
  assert.equal(stats.sprites, 4);
  assert.deepEqual([...children].map((s) => s.position.x).sort(), [6, 7, 8, 9], "The oldest puffs are recycled first");

  fx.update(1.1);
  assert.equal(fx.getActiveCount(), 0);
  assert.equal(visible(), 0);
  assert.equal(children.size, 4, "Expired sprites stay in the scene, hidden");
  assert.equal(stats.disposedMaterials, 0);

  fx.spawnBoostSpark(new Vec3(), 0xff0000);
  const spark = [...children].find((s) => s.visible);
  assert.equal(spark.material.color.hex, 0xff0000);
  fx.update(0.5);
  fx.spawnSmokePuff(new Vec3(), 0, 1, 0, 0.1, 2, 0.5, { sway: 0.08, opacityPower: 2, endScaleAdd: 0.45 });
  assert.equal(stats.sprites, 4, "Later spawns reuse the pool");
  const puff = [...children].find((s) => s.visible);
  assert.equal(puff.material.color.hex, 0xffffff, "A reused sprite loses its previous tint");
  fx.update(1);
  assertNear(puff.scale.x, 0.1 + (0.1 * 2.4 + 0.45 - 0.1) * 0.5);
  assertNear(puff.material.opacity, 0.5 * 0.25);
  assert.notEqual(puff.position.x, 0, "Sway drifts a puff that has no sideways velocity");

  fx.dispose();
  assert.equal(fx.getActiveCount(), 0);
  assert.equal(children.size, 0);
  assert.equal(stats.disposedMaterials, 4);
  assert.equal(stats.disposedTextures, 1, "An untracked texture is disposed with the pool");
});

test("YHIH client: smoking is free, stays outside building 311 and shares the pooled FX system", () => {
  const registrySandbox = { window: {} };
  vm.runInNewContext(readRepoFile("your-home-is-here/js/engine/yhih_registry.js"), registrySandbox);
  const item = registrySandbox.window.YHIHRegistry.getItem("cigarettes");
  assert.equal(item.name, "담배");
  assert.equal("price" in item, false);

  const gameSrc = readYhihClientSources();
  for (const stale of [/smokeParticles/, /smokeTex\b/, /econState\.cigarettes/, /smokeBoost/, /"야외 쉼터"/]) {
    assert.doesNotMatch(gameSrc, stale);
  }
  assert.match(gameSrc, /(?:window\.YHIHCore|core)\.createFxSystem\(scene, null, \{ maxParticles: isTouchDevice \? 48 : 96 \}\)/);
  assert.equal((gameSrc.match(/fxSystem\.update\(dt\)/g) || []).length, 1, "Particles advance once per frame");
  assert.match(gameSrc, /const inSmokingPavilion = player\.x >= -29 && player\.x <= -19 && player\.z >= 7 && player\.z <= 16;/);
  assert.match(loadFunctionFromSource(gameSrc, /function sendMove\(/), /const isSmoking = smokeSession\.lit;/);
  assert.match(loadFunctionFromSource(gameSrc, /function joinRoom\(/), /smoking: smokeSession\.lit,/);

  // Run the session functions themselves against a stubbed game state
  const signatures = [
    /function isInside311Building\(/, /function lightCigarette\(/, /function extinguishCigarette\(/,
    /function triggerSmokePuff\(/, /function isRemoteSmokeNear\(/, /function tryStartSmokeRing\(/,
    /function findShareLightPartner\(/, /function shareLightWith\(/
  ];
  const effectsSrc = readRepoFile("your-home-is-here/src/render/effects.js");
  const constants = effectsSrc
    .match(/const (?:SMOKE_BURN_PER_PUFF|REMOTE_SMOKE_CULL_SQ|SMOKE_RING_[A-Z_]+|SHARE_LIGHT_RANGE) = .*;|const smokeSession = .*;/g)
    .join("\n");
  const toasts = [];
  const actions = [];
  const sounds = [];
  const sparks = [];
  const state = {
    player: { x: -23.6, y: 3.1, z: 12.6 },
    smokeAnim: { idleClock: 0, puffPhase: -1, exhaledCount: 0, wispAccum: 0 },
    performance: { now: () => 1234 },
    personal: false,
    activeSmokeStyle: "classic",
    multiplayerConnected: true,
    remotePlayers: new Map(),
    setCigaretteLength() {},
    renderPropActionBar() {},
    playVoxelSfx: (kind) => sounds.push(kind),
    spawnShareLightSpark: (pos) => sparks.push(pos),
    sendMove: () => actions.push("move"),
    postAction: (p) => actions.push(p.action === "smoke_fx" ? `smoke_fx:${p.kind}:${p.targetCid || ""}` : p.action),
    showToast: (text) => toasts.push(text)
  };
  state.resetSmokingPose = () => { state.smokeAnim.puffPhase = -1; };
  state.isPersonalWorld = () => state.personal;
  vm.runInNewContext(
    `${constants}\n${signatures.map((s) => loadFunctionFromSource(effectsSrc, s)).join("\n")}\n` +
      "this.api = { smokeSession, isInside311Building, extinguishCigarette, triggerSmokePuff, isRemoteSmokeNear, tryStartSmokeRing, findShareLightPartner };",
    state
  );
  const { smokeSession, isInside311Building, extinguishCigarette, triggerSmokePuff, isRemoteSmokeNear, tryStartSmokeRing, findShareLightPartner } = state.api;

  triggerSmokePuff();
  assert.equal(smokeSession.lit, true, "One press lights the cigarette without any economy state");
  assertNear(smokeSession.burn, 0.07);
  assert.equal(state.smokeAnim.puffPhase, 0, "The same press starts a puff");
  assert.deepEqual(actions, ["move", "smoke_puff"]);
  triggerSmokePuff();
  assertNear(smokeSession.burn, 0.07);

  extinguishCigarette("off");
  assert.equal(smokeSession.lit, false);
  assert.equal(smokeSession.burn, 0);
  assert.deepEqual(toasts, ["off"]);

  state.player = { x: 0, y: 9, z: 0 };
  triggerSmokePuff();
  assert.equal(smokeSession.lit, false, "Nothing is lit inside the building");
  assert.match(toasts[1], /서쪽 흡연장/);

  assert.equal(isInside311Building(-22, 3, 0), true, "West stairwell");
  assert.equal(isInside311Building(0, 15, 0), false, "Rooftop");
  assert.equal(isInside311Building(0, 3, 14.5), false, "Entrance canopy");
  assert.equal(isInside311Building(-23.6, 3, 12.6), false, "Smoking pavilion");
  state.personal = true;
  assert.equal(isInside311Building(0, 3, 0), false, "Personal worlds have no building");

  state.player = { x: 0, y: 0, z: 0 };
  assert.equal(isRemoteSmokeNear({ x: 16, y: 0, z: 0 }), true);
  assert.equal(isRemoteSmokeNear({ x: 12, y: 8, z: 8 }), false, "Height counts toward the 16 m limit");
  assert.match(gameSrc, /const smokeNear = isRemoteSmokeNear\(entry\.grp\.position\);/);
  assert.match(gameSrc, /&& isRemoteSmokeNear\(smoker\.grp\.position\)\)/);

  // Smoke ring: one attempt per puff, and only a press inside 0.60-1.05 s of the puff counts.
  state.personal = false;
  state.player = { x: -23.6, y: 3.1, z: 12.6 };
  toasts.length = 0;
  actions.length = 0;
  triggerSmokePuff();
  state.smokeAnim.puffPhase = 0.3;
  assert.equal(tryStartSmokeRing(), false, "Too early");
  state.smokeAnim.puffPhase = 0.8;
  assert.equal(tryStartSmokeRing(), false, "A missed press uses up the attempt for this puff");
  assert.deepEqual(toasts, [], "A missed ring is silent");
  state.smokeAnim.puffPhase = -1;
  triggerSmokePuff();
  assert.equal(state.smokeAnim.ringAttempted, false, "A new puff resets the attempt");
  state.smokeAnim.puffPhase = 0.8;
  triggerSmokePuff();
  assert.equal(state.smokeAnim.ringPending, true, "A press during a puff is the ring attempt");
  assert.deepEqual(toasts, ["연기 고리 준비!"]);
  assert.ok(sounds.includes("smoke_ring"));
  state.smokeAnim.puffPhase = -1;
  triggerSmokePuff();
  state.smokeAnim.puffPhase = 1.2;
  assert.equal(tryStartSmokeRing(), false, "After the exhale window");
  assert.match(gameSrc, /if \(multiplayerConnected\) postAction\(\{ action: "smoke_fx", kind: "ring" \}\);/);

  // Share a light: lighting up within 2 m of a lit remote smoker borrows their ember.
  extinguishCigarette("off");
  state.remotePlayers.set("c_far", { data: { smoking: true, name: "Far" }, grp: { position: { x: -21.0, y: 3.1, z: 12.6 } } });
  state.remotePlayers.set("c_unlit", { data: { smoking: false, name: "Unlit" }, grp: { position: { x: -23.1, y: 3.1, z: 12.6 } } });
  assert.equal(findShareLightPartner(), null, "2.6 m away, or not smoking");
  state.remotePlayers.set("c_near", { data: { smoking: true, name: "민지" }, grp: { position: { x: -22.4, y: 3.6, z: 12.6 } } });
  assert.equal(findShareLightPartner().cid, "c_near");
  toasts.length = 0;
  actions.length = 0;
  triggerSmokePuff();
  assert.deepEqual(toasts, ["민지님에게 불을 빌렸습니다."]);
  assert.deepEqual(actions, ["move", "smoke_fx:share_light:c_near", "smoke_puff"]);
  assert.equal(sparks.length, 1);
  extinguishCigarette("");
  state.remotePlayers.get("c_near").grp.position.y = 6.0;
  assert.equal(findShareLightPartner(), null, "Height counts toward the 2 m range");

  // Receiving: rings only near the smoker; the light toast only for the targeted player.
  const fxBranch = loadFunctionFromSource(effectsSrc, /function handleRemoteEffect\(/);
  assert.match(fxBranch, /smoker\.smokeExhaledCount = 8;\s+if \(isRemoteSmokeNear\(smoker\.grp\.position\)\) spawnRemoteSmokeRing\(smoker\);/);
  assert.match(fxBranch, /msg\.kind === "share_light" && msg\.targetCid === clientId/);
  assert.match(fxBranch, /님이 불을 빌려갔습니다\./);
});

test("YHIH client: free smoking styles cycle at the vending machine and travel with the player", () => {
  const gameSrc = readYhihClientSources();
  const consts = gameSrc.match(/const SMOKE_STYLES = .*;|const SMOKE_STYLE_LABELS = .*;|const SMOKE_STYLE_STORAGE_KEY = .*;/g).join("\n");
  const store = new Map();
  const toasts = [];
  let moves = 0;
  const ctx = {
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) },
    applySmokeStyleToRig() {},
    playVoxelSfx() {},
    renderPropActionBar() {},
    showToast: (t) => toasts.push(t),
    sendMove: () => { moves++; }
  };
  vm.runInNewContext(
    `${consts}\nlet lastPropActionSig = "";\n${loadFunctionFromSource(gameSrc, /function loadSmokeStyle\(\) \{/)}\n` +
      `let activeSmokeStyle = loadSmokeStyle();\n${loadFunctionFromSource(gameSrc, /function cycleSmokeStyle\(\) \{/)}\n` +
      "this.api = { cycleSmokeStyle, loadSmokeStyle, style: () => activeSmokeStyle };",
    ctx
  );
  assert.equal(ctx.api.style(), "classic", "Nothing saved yet");
  ctx.api.cycleSmokeStyle();
  ctx.api.cycleSmokeStyle();
  ctx.api.cycleSmokeStyle();
  assert.deepEqual(toasts, ["스타일 변경: 슬림 (무료)", "스타일 변경: 전자담배 (무료)", "스타일 변경: 클래식 (무료)"]);
  assert.equal(store.get("yhih_smoke_style_v1"), "classic");
  assert.equal(moves, 3, "Every change is pushed to the other players");
  store.set("yhih_smoke_style_v1", "vape");
  assert.equal(ctx.api.loadSmokeStyle(), "vape");
  store.set("yhih_smoke_style_v1", "cigar");
  assert.equal(ctx.api.loadSmokeStyle(), "classic", "Unknown saved styles fall back");

  assert.match(loadFunctionFromSource(gameSrc, /function sendMove\(/), /smokeStyle: activeSmokeStyle,/);
  assert.match(loadFunctionFromSource(gameSrc, /function joinRoom\(/), /smokeStyle: activeSmokeStyle,/);
  const vending = loadFunctionFromSource(gameSrc, /function getNearbyVendingInteract\(\) \{/);
  assert.match(vending, /pavilionVendingSpot/);
  assert.match(vending, /pr\.typeId !== "vending_machine"/);
  assert.match(gameSrc, /const VENDING_LABEL = "자판기: 흡연 스타일 변경 \(E\)";/);
  assert.match(gameSrc, /else if \(vendingAct\) vendingAct\.run\(\);/);
  assert.match(loadFunctionFromSource(gameSrc, /function listPropActions\(\) \{/), /getNearbyVendingInteract\(\)/);
  assert.match(gameSrc, /applyRemoteSmokeStyle\(entry, p\.smokeStyle\);/);
  assert.match(gameSrc, /applyRemoteSmokeStyle\(createdEntry, p\.smokeStyle\);/);
});

test("YHIH client: pavilion has 18 seats and seats held by remote players are skipped", () => {
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const pavilion = loadFunctionFromSource(propsSrc, /function createSmokingPavilion\(/);
  const benchRows = pavilion.slice(pavilion.indexOf("const benches = ["), pavilion.indexOf("];", pavilion.indexOf("const benches = [")));
  assert.equal((benchRows.match(/\{ x:/g) || []).length, 9, "Nine benches");
  assert.match(pavilion, /\[-0\.4, 0\.4\]\.forEach\(\(off\) => \{\s+seats\.push\(/, "Two seats per bench");
  assert.match(pavilion, /return \{ group: grp, colliders, seats, lights, vendingSpot, ashtrayButts \};/);

  const gameSrc = readYhihClientSources();
  const remotePlayers = new Map();
  const occupied = vm.runInNewContext(
    `${gameSrc.match(/const SEAT_TAKEN_(?:RADIUS|HEIGHT) = .*;/g).join("\n")}\n` +
      `(${loadFunctionFromSource(gameSrc, /function isSeatOccupiedByRemote\(seat\) \{/)})`,
    { remotePlayers, Math }
  );
  const seat = { x: -26.2, y: 3.54, z: 15.25 };
  assert.equal(occupied(seat), false);
  remotePlayers.set("a", { data: { sitting: false, x: -26.2, y: 3.12, z: 15.25 } });
  assert.equal(occupied(seat), false, "Standing on the spot does not take the seat");
  remotePlayers.set("b", { data: { sitting: true, x: -25.4, y: 3.12, z: 15.25 } });
  assert.equal(occupied(seat), false, "The neighbouring seat, 0.8 m away");
  remotePlayers.set("c", { data: { sitting: true, x: -26.0, y: 3.12, z: 15.4 } });
  assert.equal(occupied(seat), true);
  remotePlayers.set("c", { data: { sitting: true, x: -26.0, y: 9.12, z: 15.4 } });
  assert.equal(occupied(seat), false, "A seat on another floor");

  assert.match(loadFunctionFromSource(gameSrc, /function findNearestSeat\(\) \{/), /if \(isSeatOccupiedByRemote\(s\)\) \{/);
  assert.match(loadFunctionFromSource(gameSrc, /function findPropSeat\(propEntry\) \{/), /if \(isSeatOccupiedByRemote\(seat\)\) \{/);
  const sit = loadFunctionFromSource(gameSrc, /function toggleSit\(\) \{/);
  assert.match(sit, /isSeatOccupiedByRemote\(aimedSeat\)/);
  assert.match(sit, /if \(seatSearchHitTaken\) showToast\("주변 좌석이 모두 사용 중입니다\."\);/);
});

test("YHIH client: 311 directory board, door nameplates, closing-door collision and prop culling", () => {
  const gameSrc = readYhihClientSources();

  // Lobby directory board
  const board = loadFunctionFromSource(gameSrc, /function drawLobbyDirectoryBoard\(cv\) \{/);
  for (const text of ["RF 옥상 테라스", "2F 라운지 · 서버코너 · 연구실 201-204", "1F 로비 · 연구실 101-104", "311동 410B", "508동 101호"]) {
    assert.ok(board.includes(text), `Board shows ${text}`);
  }
  assert.match(board, /현재 접속 \$\{onlinePlayerCount\}명/);
  const signs = loadFunctionFromSource(gameSrc, /function refreshRoomSigns\(\) \{/);
  assert.match(signs, /refreshRoomDoorNameplates\(\);\s+refreshLobbyDirectoryBoard\(\);/, "Every room change redraws plates and board");
  assert.match(loadFunctionFromSource(gameSrc, /function updateOnlineCountUI\(\) \{/), /refreshLobbyDirectoryBoard\(\);/, "Join and leave update the count");
  assert.match(gameSrc, /buildWorldProps\(\);\s+buildLabAmenities\(\);/);

  // Nameplates: owner plus roommates, or how to claim an empty room
  const names = vm.runInNewContext(`(${loadFunctionFromSource(gameSrc, /function getRoomOccupantNames\(info\) \{/)})`, {});
  assert.deepEqual([...names(null)], []);
  assert.deepEqual([...names({ owner: "", ownerKey: "" })], []);
  assert.deepEqual([...names({ owner: "앨리스", ownerKey: "alice" })], ["앨리스"], "Older workers send no roommates");
  assert.deepEqual([...names({ owner: "앨리스", ownerKey: "alice", roommates: [{ memberKey: "bob", memberName: "밥" }, { memberKey: "carol" }] })], ["앨리스", "밥", "carol"]);
  const plate = loadFunctionFromSource(gameSrc, /function drawRoomNameplate\(cv, roomId, names\) \{/);
  assert.match(plate, /"비어 있음 · C로 배정"/);
  assert.match(loadFunctionFromSource(gameSrc, /function buildRoomDoors\(\) \{/), /roomNameplates\.set\(r\.id, /);

  // A closing door turns solid only once it is mostly shut
  const blocking = vm.runInNewContext(
    `${gameSrc.match(/const DOOR_BLOCK_OPEN_AMT = .*;/)[0]}\n(${loadFunctionFromSource(gameSrc, /function isDoorBlocking\(d\) \{/)})`,
    {}
  );
  assert.equal(blocking({ isOpen: false, openAmt: 0 }), true);
  assert.equal(blocking({ isOpen: false, openAmt: 0.7 }), false, "Still swinging shut");
  assert.equal(blocking({ isOpen: false, openAmt: 0.39 }), true);
  assert.equal(blocking({ isOpen: true, openAmt: 0 }), false);
  assert.match(loadFunctionFromSource(gameSrc, /function collectSolidBoxes\(/), /if \(!isDoorBlocking\(d\)\) continue;/);

  // Prop culling every 250 ms at 56 m, never for carried, selected, sat-on or lit props
  assert.match(gameSrc, /const PROP_CULL_DIST_SQ = 56 \* 56;/);
  assert.match(gameSrc, /if \(ts - lastPropCullTs >= PROP_CULL_INTERVAL_MS\) \{\s+lastPropCullTs = ts;\s+cullDistantProps\(\);/);
  const mk = (id, x, extra) => ({ id, x, y: 3, z: 0, group: { visible: true }, ...extra });
  const props = [mk("near", 10), mk("far", 80), mk("held", 80), mk("picked", 80), mk("seat", 80), mk("lamp", 80, { light: {} })];
  vm.runInNewContext(
    `${gameSrc.match(/const PROP_CULL_DIST_SQ = .*;/)[0]}\n${loadFunctionFromSource(gameSrc, /function cullDistantProps\(\) \{/)}\ncullDistantProps();`,
    {
      placedProps: props,
      player: { x: 0, y: 3, z: 0 },
      grabbedProp: { id: "held" },
      selectedProp: { id: "picked" },
      sittingSeat: { propId: "seat" }
    }
  );
  assert.deepEqual(props.map((p) => [p.id, p.group.visible]), [
    ["near", true], ["far", false], ["held", true], ["picked", true], ["seat", true], ["lamp", true]
  ]);
});

test("YHIH client: visitor access tiers and the public-space buffer match the worker", () => {
  const gameSrc = readYhihClientSources();
  const workerSrc = readWorkerSources("workers/yhih-multiplayer/src", ["workers/shared/world-layout.js"]);
  assert.match(gameSrc, /const PERSONAL_MIN_XZ = -32;/);
  assert.match(gameSrc, /const PERSONAL_MAX_XZ = 31;/);

  const tierCode = [
    gameSrc.match(/const VISITOR_ACCESS_LEVELS = .*;/)[0],
    gameSrc.match(/const VISITOR_ACCESS_LABELS = .*;/)[0],
    loadFunctionFromSource(gameSrc, /function normalizeVisitorAccess\(access, allowVisitors\) \{/),
    loadFunctionFromSource(gameSrc, /function mergeWorldMeta\(base, incoming\) \{/),
    loadFunctionFromSource(gameSrc, /function canVisitorBuildHere\(\) \{/)
  ].join("\n");
  const ctx = { currentWorldMeta: {}, authState: {} };
  vm.runInNewContext(`${tierCode}\nthis.api = { normalizeVisitorAccess, mergeWorldMeta, canVisitorBuildHere };`, ctx);
  const { mergeWorldMeta, canVisitorBuildHere } = ctx.api;
  const plain = (o) => JSON.parse(JSON.stringify(o));

  assert.deepEqual(plain(mergeWorldMeta({ visitorAccess: "view", allowVisitors: false }, { allowVisitors: true })), { visitorAccess: "all", allowVisitors: true }, "Older servers send only the boolean");
  assert.deepEqual(plain(mergeWorldMeta({ visitorAccess: "all", allowVisitors: true }, { allowVisitors: true, visitorAccess: "members" })), { visitorAccess: "members", allowVisitors: true });
  assert.deepEqual(plain(mergeWorldMeta({ visitorAccess: "members", allowVisitors: true }, { ownerName: "A" })), { visitorAccess: "members", allowVisitors: true, ownerName: "A" }, "Unrelated updates keep the tier");

  const check = (meta, auth) => {
    ctx.currentWorldMeta = meta;
    ctx.authState = auth;
    return canVisitorBuildHere().ok;
  };
  const member = { ghLogin: "bob", isGuest: false };
  const guest = { ghLogin: "", isGuest: true };
  assert.equal(check({ visitorAccess: "view" }, member), false);
  assert.equal(check({ visitorAccess: "members" }, member), true);
  assert.equal(check({ visitorAccess: "members" }, guest), false);
  assert.equal(check({ visitorAccess: "all" }, guest), true);
  assert.equal(check({ allowVisitors: true }, guest), true, "Legacy boolean only");
  for (const sig of [/function canEditAt\(/, /function canEditPropAt\(/]) {
    assert.match(loadFunctionFromSource(gameSrc, sig), /return canVisitorBuildHere\(\);/);
  }

  // Portal toggle cycles the three tiers and sends both fields
  const toggle = gameSrc.slice(gameSrc.indexOf("btnPortalToggleVisitors.addEventListener"), gameSrc.indexOf("if (btnPortalResetMine)"));
  assert.match(toggle, /action: "world_settings",\s+visitorAccess: nextAccess,\s+allowVisitors: nextAllow,/);
  assert.match(toggle, /registerMyPersonalWorld\(currentWorldId, nextAccess\);/);
  assert.match(loadFunctionFromSource(gameSrc, /async function registerMyPersonalWorld\(/), /payload\.allowVisitors = payload\.visitorAccess !== "view";/);
  assert.match(gameSrc, /class="world-access-badge access-\$\{access\}"/);
  assert.match(readRepoFile("your-home-is-here/css/styles.css"), /\.world-access-badge \{/);

  // The client's public-space table is the worker's table
  const rects = (src) => JSON.stringify(vm.runInNewContext(`${src.match(/const PUBLIC_SPACE_RECTS = \[[\s\S]*?\n\s*\];/)[0]}\nPUBLIC_SPACE_RECTS;`, {}));
  assert.equal(rects(gameSrc), rects(workerSrc));
  const canEdit = loadFunctionFromSource(gameSrc, /function canEditAt\(/);
  assert.match(canEdit, /if \(op !== "del" && !adminCanDestroy && isPublicSpaceBuffer\(bx, by, bz\)\) \{/);
});

test("YHIH client: the frame statistics overlay exists only with ?perf=1", () => {
  const gameSrc = readYhihClientSources();
  assert.match(gameSrc, /new URLSearchParams\(window\.location\.search\)\.get\("perf"\) === "1" \? createPerfHud\(\) : null;/);
  assert.equal((gameSrc.match(/createPerfHud\(\)/g) || []).length, 2, "Defined once and called once");
  assert.match(gameSrc, /if \(perfHud\) perfHud\.sample\(ts - lastTs\);/);
  assert.match(gameSrc, /(?:renderer\.render\(scene, camera\)|sceneKit\.render\(frameMs\));\s+if \(perfHud\) perfHud\.refresh\(ts\);/);
  assert.match(readRepoFile("your-home-is-here/css/styles.css"), /#perf-hud \{[^}]*pointer-events: none;/);

  const el = { setAttribute() {}, textContent: "" };
  const hud = vm.runInNewContext(
    `${gameSrc.match(/const PERF_SAMPLE_FRAMES = .*;|const PERF_REFRESH_MS = .*;/g).join("\n")}\n` +
      `${loadFunctionFromSource(gameSrc, /function createPerfHud\(/)}\ncreatePerfHud();`,
    {
      document: { createElement: () => el },
      gameShell: { appendChild() {} },
      addedElements: [],
      renderer: { info: { render: { calls: 321, triangles: 45678 } } },
      loadedChunks: { size: 49 },
      fxSystem: { getActiveCount: () => 7 }
    }
  );
  assert.equal(el.id, "perf-hud");
  for (let i = 0; i < 30; i++) hud.sample(500); // pushed out by the next 120 frames
  for (let i = 0; i < 108; i++) hud.sample(10);
  for (let i = 0; i < 12; i++) hud.sample(50);
  hud.sample(5000);
  hud.refresh(400);
  assert.equal(el.textContent, "", "Nothing is written before the refresh interval");
  hud.refresh(600);
  assert.equal(el.textContent, "FPS 71.4\nP95 50.0 ms\nCALLS 321\nTRIS 45678\nCHUNKS 49\nFX 7");
});

test("YHIH client palette: hidden legacy blocks, architectural blocks and the 11-slot hotbar", () => {
  const gameSrc = readYhihClientSources();
  const coreSrc = readRepoFile("your-home-is-here/js/engine/yhih_core.js");
  const start = gameSrc.indexOf("const BLOCKS = [");
  const transparentSig = gameSrc.indexOf("function isTransparentBlock(id) {");
  const end = transparentSig + loadFunctionFromSource(gameSrc, /function isTransparentBlock\(id\) \{/).length;
  const sandbox = {};
  vm.runInNewContext(
    `${gameSrc.slice(start, end)}\nthis.out = { BLOCKS, BLOCK_CATEGORIES, HOTBAR_BLOCKS, isLightBlock, isTransparentBlock };`,
    sandbox
  );
  const { BLOCKS, BLOCK_CATEGORIES, HOTBAR_BLOCKS, isLightBlock, isTransparentBlock } = sandbox.out;

  const hidden = Array.from(BLOCKS.filter((b) => b.hiddenInInventory).map((b) => b.id));
  assert.deepEqual(hidden.slice().sort(), HIDDEN_LEGACY_BLOCK_IDS.slice().sort());
  const visible = BLOCKS.filter((b) => !b.hiddenInInventory);
  const catIds = new Set(BLOCK_CATEGORIES.map((c) => c.id));
  for (const b of visible) assert.ok(catIds.has(b.cat), `${b.id} needs a palette category`);
  for (const id of ARCHITECTURAL_BLOCK_IDS) {
    assert.ok(visible.some((b) => b.id === id), `${id} is in the palette`);
    const preset = id === "asphalt" ? "asphalt_plain" : id;
    assert.match(gameSrc, new RegExp(`textures\\.${id} = makePbrOrFallback\\("${preset}"`));
    assert.match(gameSrc, new RegExp(`\\n    ${id}: makeMat\\(textures\\.${id},`));
    assert.ok(coreSrc.includes(`id === "${preset}"`), `${preset} has a PBR preset`);
  }

  assert.deepEqual(Array.from(HOTBAR_BLOCKS.map((b) => b.id)), [
    "hand", "pebble", "gun", "exposed_concrete", "plaster", "glass", "aluminum_panel",
    "oak_floor", "tile_gray", "led_panel", "stairs"
  ]);
  assert.equal("creativeOnly" in HOTBAR_BLOCKS[2], false, "The gun works for everyone");

  assert.equal(isLightBlock("led_panel"), true);
  assert.equal(isLightBlock("lantern"), true, "Saved lanterns keep their light");
  assert.equal(isLightBlock("glass"), false);
  for (const id of ["glass", "frosted_glass", "steel_grating"]) assert.equal(isTransparentBlock(id), true, id);
  for (const id of ["exposed_concrete", "led_panel", "not_a_block"]) assert.equal(isTransparentBlock(id), false, id);
});

test("YHIH client: PvP is opt-in, patch notes open once per release and furniture taps select", () => {
  const gameSrc = readYhihClientSources();
  const yhihHtml = readRepoFile("your-home-is-here/index.html");

  // PvP: off by default, and every hit path is gated.
  assert.match(gameSrc, /let pvpEnabled = false;/);
  assert.match(yhihHtml, /id="btn-hud-pvp"[^>]*>PvP: OFF</);
  assert.match(gameSrc, /function damagePlayer\(state, \{ amount, fromX, fromZ \}, fx\) \{\s+if \(!state\.pvpEnabled\) return;/);
  for (const sig of [/function fireCreativeGun\(/, /function updateCombatProjectiles\(/]) {
    const body = loadFunctionFromSource(gameSrc, sig);
    assert.match(body, /if \(pvpEnabled\) \{\s+postAction\(\{\s+action: "player_attack"/);
    assert.equal((body.match(/action: "player_attack"/g) || []).length, 1);
  }
  assert.match(loadFunctionFromSource(gameSrc, /function tryAttackRemotePlayer\(/), /if \(!pvpEnabled \|\|/);
  assert.equal((gameSrc.match(/action: "player_attack"/g) || []).length, 3);

  // Patch notes: auto-open only when the stored release differs; closing records it.
  const patchFns = ["maybeShowPatchNotes", "dismissPatchNotes"]
    .map((name) => loadFunctionFromSource(gameSrc, new RegExp(`function ${name}\\(\\) \\{`)))
    .join("\n");
  const runPatch = (stored) => {
    const store = new Map(stored === null ? [] : [["yhih_patch_notes_seen_ver", stored]]);
    const modal = { hidden: true, classList: { remove() { modal.hidden = false; }, add() { modal.hidden = true; } } };
    const ctx = {
      CLIENT_VERSION: "0.5.5",
      PATCH_SEEN_KEY: "yhih_patch_notes_seen_ver",
      patchNotesModal: modal,
      document: { getElementById: () => null },
      localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) }
    };
    vm.runInNewContext(`${patchFns}\nmaybeShowPatchNotes();`, ctx);
    const shown = !modal.hidden;
    vm.runInNewContext(`${patchFns}\ndismissPatchNotes();`, ctx);
    return { shown, closed: modal.hidden, saved: store.get("yhih_patch_notes_seen_ver") };
  };
  assert.deepEqual(runPatch(null), { shown: true, closed: true, saved: "0.5.5" });
  assert.deepEqual(runPatch("0.5.4"), { shown: true, closed: true, saved: "0.5.5" });
  assert.equal(runPatch("0.5.5").shown, false, "Already seen this release");
  assert.match(yhihHtml, /id="btn-open-patch-notes"/);

  // The coin economy is gone from the client.
  for (const stale of [/\/api\/econ/, /econState/, /id="hud-coins"/, /id="shop-modal"/, /id="work-modal"/, /btn-gamemode/]) {
    assert.doesNotMatch(`${gameSrc}\n${yhihHtml}`, stale);
  }

  // Furniture menu: seven categories, no prices, trophy only for the admin.
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const categories = JSON.parse(propsSrc.match(/const PROP_CATEGORIES = (\[[^\]]*\]);/)[1]);
  assert.equal(categories.length, 7);
  const catalog = propsSrc.slice(propsSrc.indexOf("const PROP_CATALOG = ["));
  const catalogSrc = catalog.slice(0, catalog.indexOf("];"));
  assert.doesNotMatch(catalogSrc, /price:/);
  for (const m of catalogSrc.matchAll(/cat: "([^"]+)"/g)) assert.ok(categories.includes(m[1]), m[1]);

  const renderPropMenuSrc = loadFunctionFromSource(gameSrc, /function renderPropMenu\(\) \{/);
  const menuNames = (isHuiyeol) => {
    const makeEl = () => ({ children: [], appendChild(c) { this.children.push(c); }, addEventListener() {} });
    const grid = makeEl();
    vm.runInNewContext(`${renderPropMenuSrc}\nrenderPropMenu();`, {
      propMenuGrid: grid,
      getState: () => ({ authState: { isHuiyeol } }),
      authState: { isHuiyeol },
      document: { createElement: makeEl },
      appendSpan: (parent, className, text) => {
        const el = makeEl();
        el.className = className;
        el.textContent = text;
        parent.appendChild(el);
        return el;
      },
      onDrawnClick() {},
      spawnPropPreview() {},
      window: {
        YHIHProps: {
          PROP_CATEGORIES: categories,
          PROP_CATALOG: [
            { id: "sofa", name: "2인 소파", cat: "좌석" },
            { id: "nature_trophy", name: "Nature 트로피", cat: "기념·장식" }
          ]
        }
      }
    });
    return grid.children.filter((c) => c.className === "prop-card").map((c) => c.children[0].textContent);
  };
  assert.deepEqual(menuNames(false), ["2인 소파"]);
  assert.deepEqual(menuNames(true), ["2인 소파", "Nature 트로피"]);

  // Mobile tap-to-select uses the camera ray and never deletes on a long press.
  assert.match(gameSrc, /const TAP_SELECT_MAX_MS = 260;/);
  assert.match(gameSrc, /const TAP_SELECT_MAX_MOVE = 12;/);
  assert.match(gameSrc, /const TAP_SELECT_MAX_DIST = 7\.5;/);
  assert.match(loadFunctionFromSource(gameSrc, /function selectPropAtScreenPoint\(/), /raycaster\.setFromCamera\(tapNdc, camera\);/);

  // Guests sync props in personal worlds; no blanket guest return remains.
  const sendSrc = loadFunctionFromSource(gameSrc, /function queuePropUpsert\(/);
  assert.match(sendSrc, /^function queuePropUpsert\([^)]*\) \{\s+if \(!canSyncPropEdits\(state\)\) return;/);
  assert.doesNotMatch(sendSrc, /authState\.isGuest/);
  const canSync = (isGuest, personal) => vm.runInNewContext(
    `(${loadFunctionFromSource(gameSrc, /function canSyncPropEdits\(\) \{/)})()`,
    { authState: { isGuest }, isPersonalWorld: () => personal }
  );
  assert.equal(canSync(false, false), true);
  assert.equal(canSync(true, true), true);
  assert.equal(canSync(true, false), false);
});

test("YHIH client: schedule boards stay locked for non-members and link lab publications from content/publications.json", () => {
  const gameSrc = readYhihClientSources();
  const fetchSrc = loadFunctionFromSource(gameSrc, /async function fetchLabScheduleIfMember\(/);
  assert.match(fetchSrc, /const ghLogin = !authState\.isGuest \? String\(authState\.ghLogin \|\| ""\)\.trim\(\) : "";/);
  assert.match(fetchSrc, /if \(!ghLogin( \|\| OFFLINE_DEV_PREVIEW)?\) \{/);
  assert.match(fetchSrc, /\/calendar/);
  assert.doesNotMatch(fetchSrc, /\/board/, "Schedule boards never pull suggestion board posts");
  assert.doesNotMatch(fetchSrc, /credentials\s*:/, "Calendar fetch omits credentials:include to match dilab-oauth CORS");
  assert.match(fetchSrc, /if \(authState\.isGuest \|\| authState\.ghLogin !== ghLogin\) return;/);

  const pubPayload = JSON.parse(readRepoFile("content/publications.json"));
  const getPubs = vm.runInNewContext(
    `(${loadFunctionFromSource(gameSrc, /function getRecentLabPublications\(/)})`,
    { window: { LAB_DATA: pubPayload } }
  );
  const recent = getPubs(6);
  assert.equal(recent.length, 6);
  assert.ok(recent[0].title && recent[0].journal);

  assert.match(gameSrc, /buildSmokingScheduleBoard\(\);/);
  assert.match(gameSrc, /buildSeminarScreenTwoF\(\);/);
  assert.match(gameSrc, /buildPosterHallOneF\(\);/);
});

test("YHIH client: shared ashtray butts, guestbook modal, since-last-visit card, and imgRef lazy hydration", () => {
  const gameSrc = readYhihClientSources();
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const yhihHtml = readRepoFile("your-home-is-here/index.html");

  assert.match(propsSrc, /return \{ group: grp, colliders, seats, lights, vendingSpot, ashtrayButts \};/);
  assert.match(gameSrc, /action: "smoke_end"/);
  assert.match(gameSrc, /msg\.type === "smoke_end" && msg\.ashtray/);
  assert.match(gameSrc, /msg\.type === "guestbook_update"/);
  assert.match(gameSrc, /msg\.type === "guestbook_delete"/);
  assert.match(gameSrc, /&imgRef=1/);
  assert.match(gameSrc, /\/api\/prop-image\?world=/);
  assert.match(gameSrc, /yhih_last_visit_ms_/);
  assert.doesNotMatch(gameSrc, /setToolsMenuOpen/, "HUD guestbook button must not call nonexistent setToolsMenuOpen");
  assert.match(gameSrc, /if \(btnHudGuestbook\) \{\s+btnHudGuestbook\.addEventListener\("click", \(\) => \{\s+btnHudGuestbook\.blur\(\);\s+openGuestbookModal\(\);/);
  assert.match(gameSrc, /if \(!activeSamtanImgTouched && !nextMeta\.screenImage && activeSamtanImgHash\) \{/);
  for (const id of ["since-visit-card", "guestbook-modal", "info-board-modal", "btn-hud-guestbook"]) {
    assert.ok(yhihHtml.includes(`id="${id}"`), `Missing DOM element #${id}`);
  }
});

test("YHIH core: 32px pixel-aligned PBR, 4-step quantized 35-deg normals, selective maps, and Clean/Shader presets", () => {
  const { THREE, core } = loadThreeWithCoreAndProps({ isTouch: false });

  // Desktop defaults to Shader ("high"); mobile touch-only defaults to Clean ("low").
  assert.equal(core.getGraphicsQuality(), "high");
  const mobile = loadThreeWithCoreAndProps({ isTouch: true });
  assert.equal(mobile.core.getGraphicsQuality(), "low");
  const mobileOverride = loadThreeWithCoreAndProps({ isTouch: true, storage: { yhih_gfx_quality_v1: "high" } });
  assert.equal(mobileOverride.core.getGraphicsQuality(), "high");

  // Full G-B block: brick -> 32x32 Nearest-filtered albedo, normal (<= 35 deg), roughness.
  const brick = core.getPbrTextureSet("brick");
  assert.equal(brick.texSize, 32);
  assert.equal(brick.pixelAligned, true);
  assert.equal(brick.map.magFilter, THREE.NearestFilter);
  assert.ok(brick.normalMap && brick.normalMap.magFilter === THREE.NearestFilter);
  assert.ok(brick.roughnessMap && brick.roughnessMap.magFilter === THREE.NearestFilter);
  const normPx = brick.normalMap.image.getContext("2d").getImageData(0, 0, 32, 32).data;
  const minNz = Math.cos((35.5 * Math.PI) / 180);
  let tiltedCount = 0;
  for (let i = 0; i < 32 * 32; i++) {
    const nx = (normPx[i * 4] / 255) * 2 - 1;
    const ny = (normPx[i * 4 + 1] / 255) * 2 - 1;
    const nz = (normPx[i * 4 + 2] / 255) * 2 - 1;
    assert.ok(nz >= minNz - 0.02, `Brick normal tilt exceeded 35 deg (nz=${nz.toFixed(3)})`);
    if (Math.hypot(nx, ny) > 0.05) tiltedCount++;
  }
  assert.ok(tiltedCount > 0, "Mortar seams should still produce tilted edge normals");

  // Albedo-only matte presets have neither normalMap nor roughnessMap, and tiled clones never throw.
  for (const id of ["grass", "plaster", "carpet_teal", "wall_teal"]) {
    const s = core.getPbrTextureSet(id);
    assert.equal(s.texSize, 32, id);
    assert.equal(s.normalMap, null, `${id} should be albedo-only`);
    assert.equal(s.roughnessMap, null, `${id} should omit roughnessMap`);
  }
  const tiledPlaster = core.createPbrMaterial("plaster", { repU: 3, repV: 2, unique: true });
  assert.equal(tiledPlaster.normalMap, null);
  assert.equal(tiledPlaster.roughnessMap, null);
  assert.ok(tiledPlaster.roughness < 1.0 && tiledPlaster.roughness >= 0.8, "Albedo-only roughness stays at scalar fallback");

  // Polished / metallic presets omit normalMap while keeping roughnessMap and envMapIntensity.
  for (const id of ["marble", "brushed_steel", "aluminum_panel", "steel_grating"]) {
    const s = core.getPbrTextureSet(id);
    assert.equal(s.texSize, 32, id);
    assert.equal(s.normalMap, null, `${id} omits normalMap`);
    assert.ok(s.roughnessMap !== null, `${id} keeps roughnessMap`);
  }
  // Cutout alpha preservation for steel_grating after 4x4 downsampling (source ~26% solid -> stays 20-45% solid).
  const gratePx = core.getPbrTextureSet("steel_grating").canvas.getContext("2d").getImageData(0, 0, 32, 32).data;
  let opaque = 0;
  let transparent = 0;
  for (let i = 0; i < 32 * 32; i++) {
    if (gratePx[i * 4 + 3] >= 128) opaque++;
    else transparent++;
  }
  const solidRatio = opaque / (32 * 32);
  assert.ok(solidRatio >= 0.20 && solidRatio <= 0.45, `steel_grating solid ratio=${solidRatio.toFixed(3)} should stay near 26% source`);

  // Race track asphalt stays 256px smooth for race.js.
  const track = core.getPbrTextureSet("asphalt");
  assert.equal(track.texSize, 256);
  assert.equal(track.pixelAligned, false);
});

test("YHIH props: geometry merging (<=3 draw calls, triangle budget), shared GPU geo safety, and emissive-only floor_lamp", () => {
  const { THREE, props } = loadThreeWithCoreAndProps({ withProps: true });
  assert.equal(props.PROP_CATALOG.length, 37, "37 catalog props");

  const HIGH_TRI_BUDGET_IDS = new Set([
    "vending_machine", "arcade_machine", "rgb_desk", "nature_trophy",
    "sofa", "glow_aquarium", "conference_table", "lab_bench", "office_chair", "bookcase", "potted_plant", "modern_planter"
  ]);

  for (const def of props.PROP_CATALOG) {
    const built = props.createCatalogProp(def.id);
    assert.ok(built && built.group, `${def.id} failed to build`);
    assert.equal(built.light, null, `${def.id} must not spawn a WebGL PointLight`);

    let pointLights = 0;
    const bodyMeshes = [];
    let totalTris = 0;
    const bbox = new THREE.Box3();
    built.group.updateMatrixWorld(true);
    built.group.traverse((obj) => {
      if (obj.isPointLight) pointLights++;
      if (obj.isMesh && !(obj.userData && obj.userData.isBlobShadow)) {
        bodyMeshes.push(obj);
        const geo = obj.geometry;
        const tris = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
        totalTris += tris;
        bbox.expandByObject(obj);
      }
    });
    assert.equal(pointLights, 0, `${def.id} must contain zero PointLights`);
    assert.ok(bodyMeshes.length >= 1 && bodyMeshes.length <= 3, `${def.id} draw calls=${bodyMeshes.length} (budget <= 3)`);
    const triLimit = HIGH_TRI_BUDGET_IDS.has(def.id) ? 1500 : 800;
    assert.ok(totalTris > 0 && totalTris <= triLimit, `${def.id} tris=${totalTris} (budget <= ${triLimit})`);
    assert.ok(bbox.min.y >= -0.06, `${def.id} sinks below floor (minY=${bbox.min.y.toFixed(3)})`);
    assert.ok(
      bbox.max.y <= def.height + 0.025 &&
      Math.max(-bbox.min.x, bbox.max.x) <= def.halfX + 0.07 &&
      Math.max(-bbox.min.z, bbox.max.z) <= def.halfZ + 0.07,
      `${def.id} geometry exceeds catalog bounds (bbox X=[${bbox.min.x.toFixed(2)},${bbox.max.x.toFixed(2)}] Z=[${bbox.min.z.toFixed(2)},${bbox.max.z.toFixed(2)}] Y<=${bbox.max.y.toFixed(2)} vs halfX=${def.halfX} halfZ=${def.halfZ} H=${def.height})`
    );
  }

  // Merged normals stay unit-length after non-uniform scale/rotation (beanbag), and seatHeight matches visible cushion top.
  const bb = props.createCatalogProp("beanbag");
  const bbMeshes = bb.group.children.filter((m) => m.isMesh && !m.userData.isBlobShadow);
  assert.equal(bbMeshes.length, 2, "Beanbag keeps both base fabric and visible seat cushion materials");
  assert.equal(bb.def.seatHeight, 0.45);
  for (const m of bbMeshes) {
    const nArr = m.geometry.attributes.normal.array;
    for (let i = 0; i < nArr.length; i += 3) {
      const len = Math.hypot(nArr[i], nArr[i + 1], nArr[i + 2]);
      assert.ok(Math.abs(len - 1) < 0.02, `Merged beanbag normal must stay unit-length (got ${len.toFixed(4)})`);
    }
  }

  // Smoking pavilion static merge preserves 24 hidden noMerge ashtrayButts, 3 lights, 18 seats, and separate plaque.
  const pav = props.createSmokingPavilion(-23.6, 3.0, 12.6);
  assert.equal(pav.ashtrayButts.length, 24);
  assert.equal(pav.lights.length, 3);
  assert.equal(pav.seats.length, 18);
  for (const butt of pav.ashtrayButts) {
    assert.equal(butt.visible, false, "Ashtray butts start hidden and unmerged");
    assert.equal(butt.userData.noMerge, true);
  }
  let plaqueNodes = 0;
  pav.group.traverse((o) => { if (o.isMesh && o.userData && o.userData.noMerge) plaqueNodes++; });
  assert.equal(plaqueNodes, 1, "Pavilion signage plaque stays unmerged");

  // Static props share cached merged BufferGeometry across instances, and disposing one does not dispose shared GPU buffers.
  const c1 = props.createCatalogProp("office_chair");
  const c2 = props.createCatalogProp("office_chair");
  const c1Body = c1.group.children.filter((m) => m.isMesh && !m.userData.isBlobShadow);
  const c2Body = c2.group.children.filter((m) => m.isMesh && !m.userData.isBlobShadow);
  assert.equal(c1Body.length, c2Body.length);
  assert.equal(c1Body[0].geometry, c2Body[0].geometry, "Static prop instances share merged BufferGeometry");
  assert.equal(c1Body[0].geometry.userData.sharedPropGeo, true);
  let sharedDisposed = false;
  const origDispose = c1Body[0].geometry.dispose.bind(c1Body[0].geometry);
  c1Body[0].geometry.dispose = () => { sharedDisposed = true; origDispose(); };
  c1.dispose();
  assert.equal(sharedDisposed, false, "Disposing one prop instance must preserve shared BufferGeometry");

  // YHIH render disposeObject3D (called by disposePropGroup) checks isSharedResource -> sharedPropGeo.
  const gameSrc = readYhihClientSources();
  assert.match(loadFunctionFromSource(gameSrc, /function disposePropGroup\(/), /disposeObject3D/);
  assert.match(loadFunctionFromSource(gameSrc, /function disposeObject3D\(/), /isSharedResource/);
  assert.match(loadFunctionFromSource(gameSrc, /function isSharedResource\(/), /sharedPropGeo/);
  assert.match(loadFunctionFromSource(gameSrc, /function makeMat\(/), /const highRoughness = \(pbr && pbr\.roughnessMap\) \? 1\.0 : fallbackRoughness;/);
  assert.match(loadFunctionFromSource(gameSrc, /function updateAdaptiveQuality\(/), /const baseCap = gfxQuality === "low" \? 1\.5 : 1\.75;/);
});

test("YHIH chunks: face culling, greedy uniform-AO merging, smooth corner AO, and diff spatial index", () => {
  const gameSrc = readYhihClientSources();
  const { THREE } = loadThreeWithCoreAndProps({ withProps: false });

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x888888, vertexColors: true });
  const grassSideMat = new THREE.MeshStandardMaterial({ color: 0x557744, vertexColors: true });
  const grassTopMat = new THREE.MeshStandardMaterial({ color: 0x33aa33, vertexColors: true });
  const dirtMat = new THREE.MeshStandardMaterial({ color: 0x775533, vertexColors: true });
  const sceneMeshes = [];
  const worldBlocks = new Map();
  const kOf = (x, y, z) => `${x},${y},${z}`;
  const parseKey = (k) => k.split(",").map(Number);

  const fns = [
    loadFunctionFromSource(gameSrc, /function ensureWhiteVertexColors\(/),
    loadFunctionFromSource(gameSrc, /function setDiffEntry\(/),
    loadFunctionFromSource(gameSrc, /function deleteDiffEntry\(/),
    loadFunctionFromSource(gameSrc, /function clearDiffEntries\(/),
    loadFunctionFromSource(gameSrc, /function getChunkDiffBounds\(/),
    loadFunctionFromSource(gameSrc, /function getBlockFaceMaterial\(/),
    loadFunctionFromSource(gameSrc, /function unloadChunk\(/),
    loadFunctionFromSource(gameSrc, /function buildChunk\(/)
  ].join("\n");

  const faceAxesDecl = gameSrc.match(/const FACE_AXES = \[[\s\S]*?\n  \];/)[0];
  const aoCurveDecl = gameSrc.match(/const AO_CURVE = \[[^\]]+\];/)[0];

  const env = {
    THREE,
    Math,
    Map,
    Set,
    Array,
    Float32Array,
    Uint8Array,
    Number,
    CHUNK_SIZE: 16,
    WORLD_MIN_X: -32,
    WORLD_MAX_X: 63,
    WORLD_MIN_Z: -32,
    WORLD_MAX_Z: 63,
    WORLD_MIN_Y: 0,
    WORLD_MAX_Y: 29,
    world: { minX: -32, maxX: 63, minZ: -32, maxZ: 63, minY: 0, maxY: 29 },
    getChunkScanRange: (_w, cx, cz) => ({
      x0: cx * 16, x1: cx * 16 + 15, z0: cz * 16, z1: cz * 16 + 15,
      baseMaxY: 29, minY: 0, maxY: 29
    }),
    diffMap: new Map(),
    diffChunkIndex: new Map(),
    loadedChunks: new Map(),
    lanternPositions: new Map(),
    BLOCK_BY_ID: { stone: { id: "stone" }, grass: { id: "grass" } },
    blockMaterials: {
      stone: stoneMat,
      grass: [grassSideMat, grassSideMat, grassTopMat, dirtMat, grassSideMat, grassSideMat]
    },
    kOf,
    parseKey,
    chunkKey: (cx, cz) => `${cx},${cz}`,
    getBlockAt: (x, y, z) => worldBlocks.get(kOf(x, y, z)) || null,
    isOpaqueAt: (x, y, z) => worldBlocks.has(kOf(x, y, z)),
    isTransparentBlock: () => false,
    isLightBlock: () => false,
    isExposed: () => true,
    buildConnectedGlassMesh: () => null,
    stairGeo: null,
    tempMatrix: new THREE.Matrix4(),
    scene: {
      add: (m) => sceneMeshes.push(m),
      remove: (m) => { const idx = sceneMeshes.indexOf(m); if (idx >= 0) sceneMeshes.splice(idx, 1); }
    }
  };
  vm.runInNewContext(
    `${faceAxesDecl}\n${aoCurveDecl}\n${fns}\n` +
    "this.api = { ensureWhiteVertexColors, setDiffEntry, deleteDiffEntry, clearDiffEntries, getChunkDiffBounds, buildChunk, unloadChunk };",
    env
  );
  const { ensureWhiteVertexColors, setDiffEntry, deleteDiffEntry, getChunkDiffBounds, buildChunk } = env.api;

  // 1) Spatial diff index tracks exact per-chunk Y bounds for both positive and negative coordinates.
  setDiffEntry("5,18,5", "stone");
  setDiffEntry("5,22,5", "stone");
  setDiffEntry("-1,5,-17", "stone");
  assert.deepEqual(JSON.parse(JSON.stringify(getChunkDiffBounds(0, 0))), { hasAny: true, minY: 18, maxY: 22 });
  assert.equal(getChunkDiffBounds(-1, -2).hasAny, true, "Negative coord (-1,5,-17) indexes into chunk (-1,-2)");
  assert.equal(getChunkDiffBounds(0, -1).hasAny, true, "3x3 neighbor chunk (0,-1) sees negative diff in (-1,-2)");
  assert.equal(getChunkDiffBounds(3, 3).hasAny, false);
  deleteDiffEntry("-1,5,-17");
  deleteDiffEntry("5,22,5");
  assert.equal(getChunkDiffBounds(0, 0).maxY, 18);
  deleteDiffEntry("5,18,5");
  assert.equal(env.diffChunkIndex.size, 0);

  // 2) Flat 16x16 slab merges into just 6 quads (12 triangles) instead of 256 cubes (3,072 triangles).
  for (let x = 0; x < 16; x++) {
    for (let z = 0; z < 16; z++) worldBlocks.set(kOf(x, 2, z), "stone");
  }
  buildChunk(0, 0);
  assert.equal(sceneMeshes.length, 1, "Single material chunk merges into 1 draw call");
  const flatGeo = sceneMeshes[0].geometry;
  assert.equal(flatGeo.index.count / 3, 12, "16x16 flat slab collapses to 6 merged faces (12 triangles)");
  assert.equal(sceneMeshes[0].castShadow, true);
  assert.equal(sceneMeshes[0].receiveShadow, true);

  // 3) Adding a pillar on top creates smooth corner AO (< 1.0) while preserving outward CCW winding on every triangle.
  worldBlocks.set(kOf(4, 3, 4), "stone");
  buildChunk(0, 0);
  const aoGeo = sceneMeshes[0].geometry;
  const cols = aoGeo.attributes.color.array;
  let minAo = 1;
  for (let i = 0; i < cols.length; i += 3) minAo = Math.min(minAo, cols[i]);
  assert.ok(minAo <= 0.87 && minAo >= 0.55, `Expected darkened AO corner around pillar (minAo=${minAo})`);

  const pos = aoGeo.attributes.position.array;
  const norm = aoGeo.attributes.normal.array;
  const idx = aoGeo.index.array;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
    const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    const dot = cx * norm[a] + cy * norm[a + 1] + cz * norm[a + 2];
    assert.ok(dot > 0, `Triangle ${t / 3} winding must match outward normal (dot=${dot})`);
  }

  // 3b) Multi-material grass block routes +Y top face to grassTopMat with U running along +X, -Y to dirtMat, sides to grassSideMat.
  worldBlocks.clear();
  worldBlocks.set(kOf(2, 4, 2), "grass");
  buildChunk(0, 0);
  const topMesh = sceneMeshes.find((m) => m.material === grassTopMat);
  const dirtMesh = sceneMeshes.find((m) => m.material === dirtMat);
  const sideMesh = sceneMeshes.find((m) => m.material === grassSideMat);
  assert.ok(topMesh && dirtMesh && sideMesh, "Grass block routes top, bottom, and side faces to their exact materials");
  const tNorm = topMesh.geometry.attributes.normal.array;
  const tPos = topMesh.geometry.attributes.position.array;
  const tUv = topMesh.geometry.attributes.uv.array;
  assert.deepEqual([tNorm[0], tNorm[1], tNorm[2]], [0, 1, 0], "grassTopMat receives +Y face");
  assert.ok(tPos[3] - tPos[0] > 0 && tUv[2] - tUv[0] > 0, "Top face UV U runs along +X");

  // 4) Non-chunk geometries using blockMaterials receive white vertex colors so vertexColors:true never renders black.
  const gBox = ensureWhiteVertexColors(new THREE.BoxGeometry(1, 1, 1));
  assert.equal(gBox.attributes.color.count, gBox.attributes.position.count);
  assert.equal(gBox.attributes.color.array[0], 1);
  for (const sym of ["boxGeo", "stairGeo", "pebbleGeo", "pebbleProjGeo"]) {
    assert.match(gameSrc, new RegExp(`const ${sym} = ensureWhiteVertexColors\\(`));
  }
  assert.doesNotMatch(
    gameSrc.replace(/function (?:setDiffEntry|deleteDiffEntry|clearDiffEntries)[\s\S]*?\n  \}/g, ""),
    /diffMap\.(?:set|delete|clear)\(/,
    "All diffMap mutations must flow through spatial index helpers"
  );
});

test("YHIH lighting & smoke: desktop-only shadows and dynamic day/night/pavilion smoke tint", () => {
  const gameSrc = readYhihClientSources();

  // 1) Desktop-only shadows: enabled only on desktop Shader ("high"), disabled on Clean ("low") and touch devices.
  // Also verifies early boot syncShadowSettings(true) does not trigger TDZ ReferenceError before scene globals exist.
  assert.match(gameSrc, /syncShadowSettings\(true\);/);
  const shadowFns = [
    loadFunctionFromSource(gameSrc, /function isDesktopShadowEnabled\(/),
    loadFunctionFromSource(gameSrc, /function syncShadowSettings\(/)
  ].join("\n");
  const checkShadow = (gfxQuality, isTouchDevice) => {
    const renderer = { shadowMap: { enabled: false, type: 0, needsUpdate: false } };
    const sunLight = { castShadow: false };
    vm.runInNewContext(
      `${shadowFns}\nsyncShadowSettings(true);\nconst mainWorldOnlyGroup = null;\nlet placedProps = [];\nconst remotePlayers = new Map();\nsyncShadowSettings();`,
      {
        gfxQuality,
        isTouchDevice,
        renderer,
        sunLight,
        THREE: { PCFSoftShadowMap: 2 }
      }
    );
    return { enabled: renderer.shadowMap.enabled, castShadow: sunLight.castShadow };
  };
  assert.deepEqual(checkShadow("high", false), { enabled: true, castShadow: true });
  assert.deepEqual(checkShadow("low", false), { enabled: false, castShadow: false });
  assert.deepEqual(checkShadow("high", true), { enabled: false, castShadow: false });

  // 1b) updateDayNightCycle must quantize `theta` (never an undefined `sunAngle` symbol).
  const cycleSrc = loadFunctionFromSource(gameSrc, /function updateDayNightCycle\(/);
  assert.match(cycleSrc, /Math\.round\(theta \/ angStep\)/);
  assert.doesNotMatch(cycleSrc, /\bsunAngle\b/);

  // 1c) Embedded iframe mobile OAuth must navigate window.top (GitHub sends X-Frame-Options: DENY) and return to YHIH.
  const oauthSrc = loadFunctionFromSource(gameSrc, /function startGitHubOAuthLogin\(/);
  assert.match(oauthSrc, /window\.top\.location\.assign\(baseAuthUrl\)/);
  assert.match(oauthSrc, /dilab_oauth_return_yhih/);
  assert.match(readSiteSources(), /dilab_oauth_return_yhih/);
  assert.match(gameSrc, /buildLabAmenities\(\);\s+applyPropShadowFlags\(mainWorldOnlyGroup\);/);

  // 2) Dynamic smoke tint reacts to pavilion warm lamps vs night/sunset/day outdoors.
  const tintFnSrc = loadFunctionFromSource(gameSrc, /function getSmokeTint\(/);
  const tintAt = (pos, state) => vm.runInNewContext(`(${tintFnSrc})(pos)`, {
    pos,
    isPersonalWorld: () => Boolean(state.personal),
    isNight: Boolean(state.isNight),
    lastTimePhaseLabel: state.phase || "DAY"
  });
  const pavPos = { x: -23.6, y: 4.0, z: 12.6 };
  const outPos = { x: 10.0, y: 4.0, z: 25.0 };
  assert.equal(tintAt(pavPos, { isNight: true, phase: "NIGHT" }), 0xffe7b8, "Pavilion night gets warm lamp glow");
  assert.equal(tintAt(outPos, { isNight: true, phase: "NIGHT" }), 0xb8cde0, "Outdoor night gets cool moonlit tint");
  assert.equal(tintAt(outPos, { isNight: false, phase: "SUNSET" }), 0xf8d7c0, "Sunset gets twilight tint");
  assert.equal(tintAt(outPos, { isNight: false, phase: "DAY" }), 0xf1f5f9, "Daylight stays crisp neutral");
  assert.equal(tintAt(pavPos, { isNight: true, phase: "NIGHT", personal: true }), 0xb8cde0, "Personal world ignores campus pavilion bounds");

  // 3) FX pool applies optional smoke tint and resets to white on untinted puffs.
  const { createFxSystem, scene, children, Vec3 } = loadFxSystem();
  const fx = createFxSystem(scene, null, { maxParticles: 2 });
  fx.spawnSmokePuff(new Vec3(), 0, 1, 0, 0.1, 1, 0.5, { color: 0xffe7b8 });
  assert.equal([...children][0].material.color.hex, 0xffe7b8);
  fx.update(2);
  fx.spawnSmokePuff(new Vec3(), 0, 1, 0, 0.1, 1, 0.5, {});
  assert.equal([...children][0].material.color.hex, 0xffffff);
});

test("YHIH props mechanics: walkable rug, multi-seat sofa/bench, wall/ceiling mount, and 9 new props", async () => {
  const MOUNT_AND_LAB_PROP_IDS = [
    "fume_hood", "microscope", "printer_3d", "fridge", "water_dispenser",
    "smoking_glass_partition", "rug", "ceiling_light", "wall_tv"
  ];
  const { act, count } = await openWorldRoom();
  for (let i = 0; i < MOUNT_AND_LAB_PROP_IDS.length; i++) {
    const y = MOUNT_AND_LAB_PROP_IDS[i] === "ceiling_light" ? 7.86 : MOUNT_AND_LAB_PROP_IDS[i] === "wall_tv" ? 4.2 : 3;
    const res = await act(ALICE, putProp(`p_new_${i}`, MOUNT_AND_LAB_PROP_IDS[i], 30 + (i % 4) * 2, y, 40 + Math.floor(i / 4) * 2));
    assert.equal(res.status, 200, `${MOUNT_AND_LAB_PROP_IDS[i]} must be accepted by worker`);
  }
  const tvImg = `data:image/png;base64,${"C".repeat(1600)}`;
  const tvRes = await act(ALICE, putProp("p_tv_meta", "wall_tv", 35, 4.4, 42, {
    meta: { screenTitle: "Seminar Slide", screenText: "DFT Results", screenImage: tvImg }
  }));
  assert.equal(tvRes.status, 200);
  assert.match(tvRes.body.prop.meta.screenImageHash, /^img_\d+_[0-9a-f]{32}$/);
  assert.equal(count("prop_images"), 1);

  // Verify all 9 new props strictly fit catalog bounds, walkable/mount omit blob shadows, rug disables real shadow casting, and wall_tv uses WALL TV branding.
  const { THREE, props } = loadThreeWithCoreAndProps({ withProps: true });
  for (const id of MOUNT_AND_LAB_PROP_IDS) {
    const def = props.PROP_DEF_BY_ID[id];
    const built = props.createCatalogProp(id);
    const box = new THREE.Box3();
    built.group.updateMatrixWorld(true);
    built.group.traverse((o) => {
      if (o.isMesh && !(o.userData && o.userData.isBlobShadow)) box.expandByObject(o);
    });
    assert.ok(
      box.max.y <= def.height + 0.01 &&
      Math.max(-box.min.x, box.max.x) <= def.halfX + 0.01 &&
      Math.max(-box.min.z, box.max.z) <= def.halfZ + 0.01,
      `${id} exceeds strict catalog bounds`
    );
  }
  for (const id of ["rug", "ceiling_light", "wall_tv"]) {
    const built = props.createCatalogProp(id);
    let blobs = 0;
    built.group.traverse((o) => { if (o.userData && o.userData.isBlobShadow) blobs++; });
    assert.equal(blobs, 0, `${id} must not render a floor blob shadow`);
  }
  const rugBuilt = props.createCatalogProp("rug");
  rugBuilt.group.traverse((o) => {
    if (o.isMesh) assert.equal(o.userData.noCastShadow, true, "Walkable rug skips real shadow map casting");
  });
  const tvBuilt = props.createCatalogProp("wall_tv", { screenTitle: "TV" });
  assert.equal(tvBuilt.def.isDisplay, true);
  assert.equal(tvBuilt.def.mount, "wall");
  assert.equal(typeof tvBuilt.group.userData.updateScreen, "function");
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  assert.match(propsSrc, /brand:\s*"DI LAB · WALL TV"/);

  // Multi-seat sofa rotates seat offsets, faces outward (rotY + PI), and skips an occupied cushion using real SEAT_TAKEN constants.
  const gameSrc = readYhihClientSources();
  const radMatch = gameSrc.match(/const SEAT_TAKEN_RADIUS\s*=\s*([0-9.]+);/);
  const hMatch = gameSrc.match(/const SEAT_TAKEN_HEIGHT\s*=\s*([0-9.]+);/);
  assert.ok(radMatch && hMatch, "SEAT_TAKEN constants must exist in game.js");
  const seatFns = [
    loadFunctionFromSource(gameSrc, /function isSeatOccupiedByRemote\(/),
    loadFunctionFromSource(gameSrc, /function getPropSeatCandidates\(/),
    loadFunctionFromSource(gameSrc, /function findPropSeat\(/)
  ].join("\n");
  const remotePlayers = new Map();
  const seatCtx = {
    SEAT_TAKEN_RADIUS: Number(radMatch[1]),
    SEAT_TAKEN_HEIGHT: Number(hMatch[1]),
    remotePlayers,
    player: { x: 10.0, y: 3.0, z: 10.4 },
    seatSearchHitTaken: false,
    Math
  };
  vm.runInNewContext(`${seatFns}\nthis.api = { getPropSeatCandidates, findPropSeat };`, seatCtx);
  const sofaProp = {
    id: "p_sofa",
    x: 10,
    y: 3,
    z: 10,
    rotY: Math.PI * 0.5,
    def: props.PROP_DEF_BY_ID.sofa
  };
  const seats = seatCtx.api.getPropSeatCandidates(sofaProp);
  assert.equal(seats.length, 2, "Sofa provides two distinct seats");
  assertNear(seats[0].z, 10.36);
  assertNear(seats[1].z, 9.64);
  assertNear(seats[0].yaw, Math.PI * 1.5);
  // Occupy the closer cushion (z=10.36); findPropSeat must select the free cushion at z=9.64.
  remotePlayers.set("r1", { data: { sitting: true, x: seats[0].x, y: seats[0].y - 0.42, z: seats[0].z } });
  const chosen = seatCtx.api.findPropSeat(sofaProp);
  assert.ok(chosen, "Second cushion stays available when first is occupied");
  assertNear(chosen.z, 9.64);

  // Walkable rug bypasses horizontal collision and landing surface checks; collidesAt also handles closed doors without throwing.
  const physics = await import(pathToFileURL(path.join(ROOT, "your-home-is-here/src/core/physics.js")).href);
  assert.match(loadFunctionFromSource(gameSrc, /function collectSolidBoxes\(/), /if \(p\.def && p\.def\.walkable\) continue;/);
  const colPlayer = { x: -12.0, y: 3.0, z: 16.0, radius: 0.3, height: 1.72 };
  const colState = {
    player: colPlayer,
    staticColliders: [],
    placedProps: [{ id: "p_rug", x: -12.0, y: 3.0, z: 16.0, rotY: 0, def: props.PROP_DEF_BY_ID.rug }],
    grabbedPropId: null,
    roomDoors: [{ minX: -12.5, maxX: -11.5, minY: 7.0, maxY: 9.0, minZ: -3.1, maxZ: -2.9, isOpen: false, openAmt: 0 }],
    elevator: { busy: false, openAmt: { 1: 1, 2: 1 } }
  };
  const colQuery = { getBlockAt: () => null, isPersonal: false, bounds: { minX: -64, maxX: 63, minZ: -64, maxZ: 63 } };
  // Walking outdoors across a 2F closed door's X interval must not throw ReferenceError or collide.
  assert.equal(physics.collidesAt(colState, -12.0, 3.0, 16.0, colQuery), false);
  // Standing inside a closing doorway lets the player step out cleanly without trapping.
  colPlayer.y = 7.0;
  colPlayer.z = -3.0;
  assert.equal(physics.collidesAt(colState, -12.0, 7.0, -3.0, colQuery), false);
  // Approaching a closed door from outside must block.
  colPlayer.z = -4.0;
  assert.equal(physics.collidesAt(colState, -12.0, 7.0, -3.0, colQuery), true);
  assert.match(loadFunctionFromSource(gameSrc, /function propOverlapsPlayer\(/), /if \(entry\.def\.walkable\) return false;/);
  assert.match(gameSrc, /\.\.\.\(seat\.propId && Number\.isFinite\(seat\.yaw\) \? \{ yaw: seat\.yaw \} : \{\}\)/);

  // Behavioural VM test for wall/ceiling mount preview, corner-clip rejection, floating rejection, and wall rotate guard.
  const stateMod = await import(pathToFileURL(path.join(ROOT, "your-home-is-here/src/core/state.js")).href);
  const mountFns = loadFunctionFromSource(readRepoFile("your-home-is-here/src/render/entities.js"), /function updateGrabbedPropPreview\(/);
  const blocks = new Map();
  let lastOutlineColor = null;
  const makeStubGroup = () => ({ position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { y: 0 } });
  const mountCtx = {
    Math,
    Number,
    grabbedProp: null,
    selectedProp: null,
    currentHit: null,
    player: { x: 3, y: 3, z: 2, yaw: 0 },
    placedProps: [],
    propPreviewOutline: { visible: false },
    snapHalf: (v) => Math.round(v * 2) / 2,
    getBlockAt: (x, y, z) => blocks.get(`${x},${y},${z}`) || null,
    canEditPropAt: () => ({ ok: true }),
    syncOutlineBox: (_seg, _entry, col) => { lastOutlineColor = col; },
    playVoxelSfx: () => {},
    showToast: () => {},
    savePlacedProps: () => {},
    sendPropUpsert: () => {},
    isMyOwnerKey: () => true,
    isMyPersonalWorld: () => false,
    getUnclaimedRoomReason: () => "",
    authState: { isHuiyeol: true }
  };
  vm.runInNewContext(`${mountFns}\nthis.api = { updateGrabbedPropPreview };`, mountCtx);

  // 1) Wall TV flush on -X face at bx=5 -> x=4.92, rotY=-PI/2, mountOk=true, green outline.
  mountCtx.grabbedProp = { def: props.PROP_DEF_BY_ID.wall_tv, rotY: 0, group: makeStubGroup() };
  mountCtx.currentHit = { nx: -1, ny: 0, nz: 0, bx: 5, by: 3, bz: 2 };
  mountCtx.api.updateGrabbedPropPreview();
  assertNear(mountCtx.grabbedProp.x, 4.92);
  assertNear(mountCtx.grabbedProp.rotY, -Math.PI * 0.5);
  assert.equal(mountCtx.grabbedProp.mountOk, true);
  assert.equal(lastOutlineColor, 0x2dd4bf);

  // 2) Rotating a wall_tv (grabbed or selected) must be blocked by core/state.js so it cannot clip 45 deg into the wall.
  const rotState = stateMod.createYhihState({
    authState: { ghLogin: "admin", isHuiyeol: true, name: "Admin" },
    propDefById: props.PROP_DEF_BY_ID
  });
  rotState.grabDraft = { id: null, typeId: "wall_tv", x: 4.92, y: 3, z: 2.5, rotY: -Math.PI * 0.5, def: props.PROP_DEF_BY_ID.wall_tv };
  stateMod.dispatch(rotState, { type: "prop/rotate" });
  assertNear(rotState.grabDraft.rotY, -Math.PI * 0.5);
  rotState.grabDraft = null;
  rotState.placedProps.push({ id: "tv1", typeId: "wall_tv", x: 4.92, y: 3, z: 2.5, rotY: -Math.PI * 0.5, def: props.PROP_DEF_BY_ID.wall_tv });
  rotState.selectedPropId = "tv1";
  stateMod.dispatch(rotState, { type: "prop/rotate" });
  assertNear(rotState.placedProps[0].rotY, -Math.PI * 0.5);

  // 3) Inside-corner side wall at (4, 3, 1) must reject wall_tv at bz=2 (tz=2.5, span=0.67 -> z=1.83 in cell 1).
  blocks.set("4,3,1", { type: "stone" });
  mountCtx.api.updateGrabbedPropPreview();
  assert.equal(mountCtx.grabbedProp.mountOk, false);
  assert.equal(lastOutlineColor, 0xf43f5e);
  blocks.clear();

  // 4) Aiming at floor / empty air must reject mounted props (no floating TV or light).
  mountCtx.currentHit = { nx: 0, ny: 1, nz: 0, bx: 5, by: 2, bz: 2 };
  mountCtx.api.updateGrabbedPropPreview();
  assert.equal(mountCtx.grabbedProp.mountOk, false);
  assert.equal(lastOutlineColor, 0xf43f5e);

  // 5) Ceiling light snaps flush beneath underside hit (by=7, height=0.14 -> y=6.86) and rejects non-ceiling hit.
  mountCtx.grabbedProp = { def: props.PROP_DEF_BY_ID.ceiling_light, rotY: 0, group: makeStubGroup() };
  mountCtx.currentHit = { nx: 0, ny: -1, nz: 0, bx: 4, by: 7, bz: 4 };
  mountCtx.api.updateGrabbedPropPreview();
  assertNear(mountCtx.grabbedProp.y, 6.86);
  assert.equal(mountCtx.grabbedProp.mountOk, true);
  mountCtx.currentHit = null;
  mountCtx.api.updateGrabbedPropPreview();
  assert.equal(mountCtx.grabbedProp.mountOk, false);
});

test("YHIH offline dev preview is localhost-only, skips the Worker and never grants admin", () => {
  const gameSrc = readYhihClientSources();
  const m = gameSrc.match(/const OFFLINE_DEV_PREVIEW = (\(\(\) => \{[\s\S]*?\n  \}\)\(\));/);
  assert.ok(m, "OFFLINE_DEV_PREVIEW flag must exist");
  const evalFlag = (hostname, search) =>
    vm.runInNewContext(m[1], { window: { location: { hostname, search } }, URLSearchParams });
  assert.equal(evalFlag("127.0.0.1", "?offline=1&perf=1"), true);
  assert.equal(evalFlag("localhost", "?offline=1"), true);
  assert.equal(evalFlag("127.0.0.1", ""), false);
  assert.equal(evalFlag("127.0.0.1", "?offline=0"), false);
  assert.equal(evalFlag("dilab-pnu.github.io", "?offline=1"), false);
  assert.equal(evalFlag("192.168.0.5", "?offline=1"), false);
  assert.equal(evalFlag("localhost.evil.com", "?offline=1"), false);

  // Declared before any function body that reads it at boot.
  assert.ok(gameSrc.indexOf("const OFFLINE_DEV_PREVIEW") < gameSrc.indexOf("function hasVerifiedAccess("));
  assert.match(loadFunctionFromSource(gameSrc, /function hasVerifiedAccess\(/), /if \(OFFLINE_DEV_PREVIEW\) return true;/);
  assert.match(gameSrc, /isDisabled:\s*\(\)\s*=>\s*idleKicked \|\| OFFLINE_DEV_PREVIEW/);
  assert.match(loadFunctionFromSource(readRepoFile("your-home-is-here/src/net/client.js"), /async function postAction\(/), /if \(deps\.isDisabled && deps\.isDisabled\(\)\) return null;/);
  assert.match(loadFunctionFromSource(gameSrc, /function connectMultiplayer\(/), /if \(OFFLINE_DEV_PREVIEW\) return;/);
  assert.match(loadFunctionFromSource(gameSrc, /async function initGoogleSignIn\(/), /OFFLINE_DEV_PREVIEW\) return;/);
  assert.match(loadFunctionFromSource(gameSrc, /async function fetchLabScheduleIfMember\(/), /if \(!ghLogin \|\| OFFLINE_DEV_PREVIEW\)/);
  const detectSrc = loadFunctionFromSource(gameSrc, /async function detectSavedIdentity\(/);
  assert.match(detectSrc, /setIdentity\("Offline QA", "offline-qa", ""\)/);
  assert.doesNotMatch(detectSrc, /polar2251|isHuiyeol\s*=/, "Offline preview must never impersonate the admin");
});

test("YHIH campus fixes: ashtray butts in the bowl, poster facing, elevator doorway escape and RF door buttons", async () => {
  const gameSrc = readYhihClientSources();
  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const yhihCss = readRepoFile("your-home-is-here/css/styles.css");
  const physics = await import(pathToFileURL(path.join(ROOT, "your-home-is-here/src/core/physics.js")).href);

  // Butts are centred on the ashtray bowl (local x=-0.26) and stay inside its 0.15 radius.
  assert.match(propsSrc, /ashBowl\.position\.set\(-0\.26, 0\.87, 0\);/);
  assert.match(propsSrc, /butt\.position\.set\(bx - 0\.26 \+ Math\.cos\(ang\) \* rad, 0\.965, -2\.45 \+ Math\.sin\(ang\) \* rad\);/);
  assert.match(propsSrc, /const rad = 0\.03 \+ \(\(seed \* 37\) % 100\) \/ 100 \* 0\.09;/);

  // Posters: stand near the spot but face the poster wall itself.
  assert.match(gameSrc, /posterSpots\.push\(\{ x: slot\.spotX, y: 3\.0, z: slot\.spotZ, faceX: slot\.x, faceZ: slot\.z,/);
  assert.match(loadFunctionFromSource(gameSrc, /function getNearbySpecialInteract\(/), /isFacingPoint\(player, spot\.faceX, spot\.faceZ, 3\.0\)/);
  // 0.5m from the latest poster (x=1.96, z=5.6), looking +X (yaw=-PI/2): must still count as facing.
  assert.equal(physics.isFacingPoint({ x: 1.0, z: 5.6, yaw: -Math.PI / 2 }, 1.96, 5.6, 3.0), true);

  // Elevator: a player already standing in the doorway is not trapped by the closing door.
  const elevPlayer = { x: -21.0, y: 3.0, z: 2.0, radius: 0.3, height: 1.72 };
  const elevState = {
    player: elevPlayer,
    staticColliders: [],
    placedProps: [],
    grabbedPropId: null,
    roomDoors: [],
    elevator: { busy: false, openAmt: { 1: 0, 2: 1 } }
  };
  const elevQuery = { getBlockAt: () => null, isPersonal: false, bounds: { minX: -64, maxX: 63, minZ: -64, maxZ: 63 } };
  assert.equal(physics.collidesAt(elevState, -21.0, 3.0, 1.7, elevQuery), false, "Stepping out of the doorway is allowed");
  elevPlayer.z = 1.0;
  assert.equal(physics.collidesAt(elevState, -21.0, 3.0, 2.0, elevQuery), true, "A closed door still blocks a player walking into it");

  // RF has no elevator door: no open/close buttons and no fake toast.
  assert.match(loadFunctionFromSource(gameSrc, /function setElevatorDoorState\(/), /if \(!elevatorDoorsByFloor\[fl\]\) return;/);
  const uiSrc = loadFunctionFromSource(gameSrc, /function updateElevatorUI\(/);
  assert.match(uiSrc, /btnElevOpen\.classList\.toggle\("hidden", !hasDoor\)/);
  assert.match(uiSrc, /btnElevClose\.classList\.toggle\("hidden", !hasDoor\)/);

  // Embedded mobile HUD wraps to three rows; chat sits below it.
  assert.match(yhihCss, /body\.in-embed #chat-wrap \{\s*top: calc\(env\(safe-area-inset-top, 0px\) \+ 148px\);/);
});

test("YHIH input & geometry: Tab/Esc inside modals, samtan relock, quick Space stand-up, lamp and elevator door placement", () => {
  const gameSrc = readYhihClientSources();
  assert.match(gameSrc, /if \(e\.code === "Tab" && isPlaying && !isAnyModalOpen\(\) && !propMenuOpen && !invMenuOpen\) \{/);
  assert.match(gameSrc, /\} else if \(isSamtanModalOpen\(\)\) \{\s*e\.preventDefault\(\);\s*ae\.blur\(\);\s*closeSamtanModal\(\);/);
  assert.match(loadFunctionFromSource(gameSrc, /function closeSamtanModal\(/), /relockPointerIfPlaying\(\);/);
  // A quick tap latches a stand-up request that the frame loop consumes while seated.
  assert.ok(gameSrc.indexOf("let standUpRequested = false;") < gameSrc.indexOf("if (btnTouchJump) {"));
  assert.match(gameSrc, /if \(e\.code === "Space" && !e\.repeat && isPlaying && sittingSeat\) standUpRequested = true;/);
  assert.match(gameSrc, /if \(sittingSeat\) \{\s*if \(jumpPressed \|\| standUpRequested\) \{\s*standUpRequested = false;\s*toggleSit\(\);/);
  // West Park lamp no longer pierces the smoking pavilion (pad x=-28.8..-18.4).
  assert.doesNotMatch(gameSrc, /\[-29, 14\]\]\.forEach/);
  assert.match(gameSrc, /\[-31, 14\]\]\.forEach\(\(\[lx, lz\]\) => addStreetLamp\(lx, lz\)\);/);
  // Elevator doors sit behind the shaft wall face, and the collider follows them.
  assert.match(gameSrc, /const doorZ = 2\.12;/);
  assert.match(gameSrc, /minZ: 2\.05,\s*maxZ: 2\.19/);
});
