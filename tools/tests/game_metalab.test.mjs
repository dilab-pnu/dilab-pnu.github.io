import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import {
  BOOTH_COORDS,
  BOOTH_IDS,
  BOOTH_LIMITS,
  BOOTH_OBSTACLES,
  FALLBACK_ACCENT,
  PARTITION_Z,
  PHYSICS,
  RESEARCH_ZONE_IDS,
  TERMINAL_SCRIPTS,
  getBoothCenter,
  resolveBoothAccent
} from "../../src/games/metalab/data.js";
import {
  canEditBooth,
  canSaveBooth,
  cloneRenderSnapshot,
  createFixedStepper,
  createMetalabState,
  detectBoothConflict,
  dispatch,
  interpolateRenderState,
  nearestBoothId,
  placeBoothItem,
  stepMetalab
} from "../../src/games/metalab/core.js";
import { initDILabPlayground3D } from "../../src/games/metalab/index.js";
import { createMetalabInput } from "../../src/games/metalab/input.js";
import { createMetalabNet } from "../../src/games/metalab/net.js";
import { createFrameLimiter } from "../../src/games/metalab/render.js";
import { createGpuResourceLedger } from "../../src/games/metalab/scene.js";
import {
  METALAB_BOOTH_IDS,
  SEED_LAB_ROSTER,
  canEditBoothWithRoster,
  deriveBoothOwnersByBooth
} from "../../workers/shared/roster.js";

const NPCS = [
  { nameKo: "교수", role: "PI", topic: "pi" },
  { nameKo: "가", topic: "kg" },
  { nameKo: "나", topic: "kg" },
  { nameKo: "다", topic: "robot" }
];
const EPS = 1e-9;
const FORWARD = { forward: 1, right: 0 };

const near = (actual, expected, tol = EPS, msg = "") =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg} expected ${expected} ± ${tol}, got ${actual}`);
const typesOf = (events) => events.map((e) => e.type);

function newState(playerPatch = {}) {
  const state = createMetalabState({ npcs: NPCS });
  Object.assign(state.player, playerPatch);
  return state;
}

function run(state, input, ticks) {
  const events = [];
  for (let i = 0; i < ticks; i += 1) events.push(...stepMetalab(state, input));
  return events;
}

test("1. fixed stepper: same tick count at any refresh rate, spikes capped, bad dt ignored", () => {
  for (const hz of [30, 60, 120, 144, 240]) {
    const stepper = createFixedStepper();
    let ticks = 0;
    for (let i = 0; i < hz * 2; i += 1) stepper.step(1 / hz, () => { ticks += 1; });
    near(ticks, 120, hz === 144 ? 1 : 0, `${hz} Hz for 2 s`);
    assert.ok(stepper.getAlpha() >= 0 && stepper.getAlpha() <= 1);
  }

  const stepper = createFixedStepper();
  const dts = [];
  assert.equal(stepper.step(30, (dt) => dts.push(dt)), 6, "a 30 s tab-switch spike runs at most 6 ticks");
  assert.ok(dts.every((dt) => dt === PHYSICS.FIXED_DT));
  assert.equal(stepper.step(0, () => assert.fail("spike backlog must not carry over")), 0);
  assert.equal(stepper.step(NaN, () => assert.fail("NaN must not tick")), 0);
  assert.equal(stepper.step(-1, () => assert.fail("negative dt must not tick")), 0);

  stepper.reset();
  stepper.step(PHYSICS.FIXED_DT / 2, () => assert.fail("half a tick must not run"));
  near(stepper.getAlpha(), 0.5);
  stepper.reset();
  assert.equal(stepper.getAlpha(), 0);

  const slow = createFixedStepper({ maxSteps: 2 });
  assert.equal(slow.step(0.1, () => {}), 2);
  assert.ok(slow.getAlpha() < 1, "backlog beyond maxSteps is dropped");
});

test("2. movement is frame-rate independent; diagonals normalized, sprint and analog input scale speed", () => {
  const travel = (hz) => {
    const state = newState();
    const stepper = createFixedStepper();
    for (let i = 0; i < hz; i += 1) stepper.step(1 / hz, (dt) => stepMetalab(state, FORWARD, dt));
    return state.player.z;
  };
  near(travel(30), travel(120));
  near(travel(60), travel(240));

  const distance = (input) => {
    const startZ = -16; // open floor: no booth panel within reach
    const state = newState({ x: 0, z: startZ });
    run(state, input, 30);
    return Math.hypot(state.player.x, state.player.z - startZ);
  };
  near(distance(FORWARD), PHYSICS.WALK_SPEED / 2);
  near(distance({ forward: 1, right: 1 }), PHYSICS.WALK_SPEED / 2);
  near(distance({ forward: 0.5, right: 0 }), PHYSICS.WALK_SPEED / 4);
  near(distance({ forward: 1, right: 0, sprint: true }), PHYSICS.SPRINT_SPEED / 2);
});

test("3. jump peaks near 1.047 m, cannot retrigger mid-air, and lands cleanly", () => {
  const apex = (holdJump) => {
    const state = newState();
    let peak = 0;
    let ticks = 0;
    do {
      stepMetalab(state, { jump: ticks === 0 || holdJump });
      peak = Math.max(peak, state.player.y);
      ticks += 1;
    } while (!state.player.onGround && ticks < 200);
    assert.equal(state.player.y, 0);
    assert.equal(state.player.vy, 0);
    return { peak, ticks };
  };
  const tap = apex(false);
  near(tap.peak, 1.047, 0.001);
  assert.deepEqual(apex(true), tap, "holding jump must not change the arc");
});

test("4. outer walls, glass partition and doorway", () => {
  const corner = newState({ x: 0, z: 19.2 });
  run(corner, { forward: -1, right: 1, sprint: true }, 300);
  near(corner.player.x, 6.55);
  near(corner.player.z, 21.3);
  const north = newState({ x: 0, z: -18 });
  run(north, { forward: 1, right: -1, sprint: true }, 300);
  near(north.player.x, -6.55);
  near(north.player.z, -21.3);

  // Beside the doorway the glass stops the player on both sides, door open or not.
  for (const doorOpen of [false, true]) {
    const south = newState({ x: 5, z: 16 });
    south.doorOpen = doorOpen;
    run(south, { forward: 1, right: 0, sprint: true }, 120);
    near(south.player.z, PARTITION_Z + 0.65);
    const inside = newState({ x: 5, z: 11.5 });
    inside.doorOpen = doorOpen;
    run(inside, { forward: -1, right: 0, sprint: true }, 120);
    near(inside.player.z, PARTITION_Z - 0.65);
  }

  // Walking up the middle opens the door exactly once and passes through.
  const middle = newState();
  const events = run(middle, FORWARD, 120);
  assert.equal(events.filter((e) => e.type === "door-open").length, 1);
  assert.equal(middle.doorOpen, true);
  assert.ok(middle.player.z < PARTITION_Z - 0.65);

  // Standing in the doorway, strafing stops at the jamb and never moves z.
  const jamb = newState({ x: 0, z: PARTITION_Z + 0.3 });
  jamb.doorOpen = true;
  run(jamb, { forward: 0, right: 1 }, 120);
  near(jamb.player.x, 2.15);
  near(jamb.player.z, PARTITION_Z + 0.3);
});

test("5. booth panels block and slide; teleport points and booth interiors stay reachable", () => {
  const r = PHYSICS.PLAYER_RADIUS;
  assert.equal(BOOTH_OBSTACLES.length, RESEARCH_ZONE_IDS.length * 2);
  const insidePanel = (x, z) =>
    BOOTH_OBSTACLES.some((o) => x > o.minX - r && x < o.maxX + r && z > o.minZ - r && z < o.maxZ + r);

  for (const id of RESEARCH_ZONE_IDS) {
    const bc = BOOTH_COORDS[id];
    const state = newState();
    dispatch(state, { type: "teleport", boothId: id });
    near(state.player.x, bc.side * 1.8);
    assert.equal(insidePanel(state.player.x, state.player.z), false, `${id} teleport point is clear`);

    // Facing the booth: forward reaches its center, strafing hits the panel instead of passing it.
    run(state, FORWARD, 28);
    near(state.player.x, bc.x, 0.05, `${id} center is reachable`);
    run(state, { forward: 0, right: 1, sprint: true }, 60);
    near(Math.abs(state.player.z - bc.z), 1.84 - 0.065 - r, EPS, `${id} panel stops the player`);

    // Pushing diagonally along the panel still slides back out to the corridor.
    const pressedZ = state.player.z;
    run(state, { forward: -1, right: 1 }, 60);
    assert.ok(Math.abs(state.player.x) < 1.8, `${id} slides out along the panel`);
    assert.ok(Math.abs(pressedZ - bc.z) < 1.84);
  }

  // Panel end seen from the corridor.
  const panel = BOOTH_OBSTACLES.find((o) => o.boothId === "kg");
  const side = newState({ x: 0, z: (panel.minZ + panel.maxZ) / 2 });
  run(side, { forward: 0, right: 1, sprint: true }, 120);
  near(side.player.x, panel.minX - r);
});

test("6. interpolation blends positions only and teleport asks for prev = curr", () => {
  const prev = cloneRenderSnapshot(newState({ x: 0, y: 0, z: 10, yaw: 0, pitch: 0 }));
  const state = newState({ x: 2, y: 1, z: 6, yaw: 3, pitch: 0.5 });
  state.npcs[1].x += 1;
  const mid = interpolateRenderState(prev, state, 0.25);
  assert.deepEqual(mid.player, { x: 0.5, y: 0.25, z: 9, yaw: 3, pitch: 0.5 });
  near(mid.npcs[1].x, prev.npcs[1].x + 0.25);
  assert.deepEqual(interpolateRenderState(prev, state, 1).player, cloneRenderSnapshot(state).player);
  assert.deepEqual(interpolateRenderState(null, state, 0.3), cloneRenderSnapshot(state));
  assert.equal(state.player.x, 2, "live state is not mutated");

  dispatch(state, { type: "pickUp", npcId: "npc-1" });
  const events = dispatch(state, { type: "teleport", boothId: "sac" });
  assert.ok(typesOf(events).includes("render-sync"));
  assert.ok(typesOf(events).includes("door-open"));
  near(Math.hypot(state.npcs[1].x - state.player.x, state.npcs[1].z - state.player.z), PHYSICS.CARRY_DIST, EPS, "carried companion teleports too");

  const before = JSON.stringify(state);
  assert.deepEqual(dispatch(state, { type: "teleport", boothId: "constructor" }), []);
  assert.equal(JSON.stringify(state), before, "unknown booth id is a no-op");
});

test("7. zone stamps fire once per research zone and never for the PI office", () => {
  const state = newState();
  const seen = [];
  for (const id of BOOTH_IDS) {
    seen.push(...dispatch(state, { type: "teleport", boothId: id }), ...run(state, {}, 5));
  }
  seen.push(...dispatch(state, { type: "teleport", boothId: "kg" }));
  assert.deepEqual(seen.filter((e) => e.type === "zone-explored").map((e) => e.zoneId), [...RESEARCH_ZONE_IDS]);
  assert.deepEqual(state.visited, [...RESEARCH_ZONE_IDS]);

  // Walking in (no teleport) also counts, but the overview camera does not explore.
  const walker = newState({ x: 0, z: BOOTH_COORDS.kg.z });
  walker.mode = "overview";
  assert.deepEqual(run(walker, { forward: 0, right: 1 }, 60), []);
  assert.equal(walker.player.x, 0);
  dispatch(walker, { type: "setMode", mode: "firstPerson" });
  assert.deepEqual(run(walker, { forward: 0, right: 1 }, 60).filter((e) => e.type === "zone-explored"), [
    { type: "zone-explored", zoneId: "kg" }
  ]);
});

test("8. companions keep up with a sprint, return home when dropped, and cannot cross walls or glass", () => {
  const distToPlayer = (state, npc) => Math.hypot(npc.x - state.player.x, npc.z - state.player.z);

  // Whistle and sprint: legacy constant-speed followers would trail by more than 8 m here.
  const squad = newState({ x: 0, z: 9 });
  squad.doorOpen = true;
  const whistled = dispatch(squad, { type: "whistle" });
  assert.deepEqual(whistled[0], { type: "whistle", joined: ["npc-1", "npc-2", "npc-3"] });
  assert.deepEqual(whistled[1], { type: "squad-changed", count: 3 });
  assert.equal(squad.npcs[0].squadState, "idle", "the PI never joins");
  run(squad, { forward: 1, right: 0, sprint: true }, 180);
  for (const id of squad.squad) {
    assert.ok(distToPlayer(squad, squad.npcs.find((n) => n.id === id)) < 4, `${id} keeps up`);
  }

  // Release: everyone walks back to their own spot and faces the corridor again.
  dispatch(squad, { type: "drop" });
  assert.deepEqual(squad.squad, []);
  const homeEvents = run(squad, {}, 900).filter((e) => e.type === "npc-home");
  assert.equal(homeEvents.length, 3);
  for (const n of squad.npcs) {
    assert.deepEqual([n.x, n.z, n.yaw, n.squadState], [n.homeX, n.homeZ, n.homeYaw, "idle"]);
  }

  // Drop while facing the outer wall: the companion lands inside the room.
  const wall = newState({ x: 6.5, z: 5, yaw: -Math.PI / 2 });
  dispatch(wall, { type: "pickUp", npcId: "npc-1" });
  run(wall, {}, 1);
  assert.ok(wall.npcs[1].x > 7.2, "precondition: held beyond the wall");
  dispatch(wall, { type: "drop" });
  near(wall.npcs[1].x, 6.5);
  assert.equal(wall.npcs[1].y, 0);
  assert.equal(wall.carriedId, null);

  // Throw at the glass, even from right against it: stays on the thrower's side.
  for (const z of [16, PARTITION_Z + 0.65]) {
    const glass = newState({ x: 5, z });
    glass.doorOpen = true;
    dispatch(glass, { type: "pickUp", npcId: "npc-1" });
    dispatch(glass, { type: "throw" });
    const landed = run(glass, {}, 120).filter((e) => e.type === "npc-landed");
    assert.equal(landed.length, 1);
    assert.ok(landed[0].z >= PARTITION_Z + 0.65 - EPS, `thrown from z=${z}, landed at ${landed[0].z}`);
    assert.equal(glass.npcs[1].squadState, "idle");
  }

  // Through the open doorway the same throw passes.
  const door = newState({ x: 0, z: 16 });
  door.doorOpen = true;
  dispatch(door, { type: "pickUp", npcId: "npc-1" });
  dispatch(door, { type: "throw" });
  run(door, {}, 120);
  assert.ok(door.npcs[1].z < PARTITION_Z);

  const empty = newState();
  assert.deepEqual(dispatch(empty, { type: "throw" }), []);
  assert.deepEqual(dispatch(empty, { type: "drop" }), []);
  assert.deepEqual(dispatch(empty, { type: "pickUp", npcId: "npc-0" }), [], "the PI cannot be picked up");
});

test("9. canEditBooth matches the server's canEditBoothWithRoster on every input combination", () => {
  assert.deepEqual([...BOOTH_IDS].sort(), [...METALAB_BOOTH_IDS].sort());

  const roster = [
    ...SEED_LAB_ROSTER,
    { id: "gone", nameKo: "퇴소자", nameEn: "Gone", faceUv: "", boothIds: ["kg"], active: false }
  ];
  const defaultOwners = deriveBoothOwnersByBooth(roster);
  const users = [
    null,
    { ok: false, login: "lab_owner", isAdmin: true },
    { ok: true, login: "lab_owner", isAdmin: true },
    { ok: true, login: "random_outsider", name: "신가흔", isAdmin: false }, // display-name spoof
    { ok: true, login: "신가흔", name: "", isAdmin: false },
    { ok: true, login: "Guest-Helper", name: "", isAdmin: false },
    { ok: true, login: "guesthelper", name: "", isAdmin: false }, // hyphen-stripped spoof
    { ok: true, login: "", name: "", isAdmin: false }
  ];
  const linkedNames = ["", "신가흔", " 신 가흔 (Lab Head)", "이희열", "퇴소자", "외부인"];
  const customOwnerLists = [undefined, [], [""], ["guest-helper"], ["외부인"], ["이희열", null]];
  const boothIds = [...BOOTH_IDS, " KG ", "unknown", "constructor", "", null];

  let allowed = 0;
  let denied = 0;
  for (const user of users) {
    for (const linkedMemberName of linkedNames) {
      for (const customOwners of customOwnerLists) {
        for (const boothId of boothIds) {
          const expected = canEditBoothWithRoster(boothId, user, roster, customOwners, linkedMemberName);
          const identity = user && { ...user, linkedMemberName };
          const label = JSON.stringify({ boothId, identity, customOwners });
          assert.equal(canEditBooth({ boothId, identity, roster, customOwners }), expected, label);
          // The server-provided owner map must neither add nor remove access, with or without a roster.
          assert.equal(canEditBooth({ boothId, identity, roster, defaultOwners, customOwners }), expected, label);
          assert.equal(canEditBooth({ boothId, identity, defaultOwners, customOwners }), expected, `no roster ${label}`);
          if (expected) allowed += 1;
          else denied += 1;
        }
      }
    }
  }
  assert.ok(allowed > 0 && denied > 0, "the table exercises both outcomes");

  const helper = (login) => ({ boothId: "robot", identity: { ok: true, login }, roster, customOwners: ["guest-helper"] });
  assert.equal(canEditBooth(helper("Guest-Helper")), true);
  assert.equal(canEditBooth(helper("guesthelper")), false);
});

test("10. booth saving needs loaded data; placement is capped and clamped; stale saves are detected", () => {
  for (const loadStatus of ["idle", "loading", "error", undefined]) {
    assert.equal(canSaveBooth({ loadStatus, canEdit: true }), false, `blocked while ${loadStatus}`);
  }
  assert.equal(canSaveBooth({ loadStatus: "loaded", canEdit: false }), false);
  assert.equal(canSaveBooth({ loadStatus: "loaded", canEdit: true }), true);

  const place = (boothId, items, item) => placeBoothItem({ boothId, items, item });
  const far = { kind: "prop", id: "desk", x: 99, z: -99, rotY: Math.PI / 2 };
  assert.deepEqual(place("kg", [], far).items, [{ kind: "prop", id: "desk", x: 2.3, y: 0, z: -1.5, rotY: 1.571 }]);
  const pi = place("pi", [], far).items[0];
  assert.deepEqual([pi.x, pi.z], [3.4, -2.2]);
  const bad = place("kg", [], { id: "desk", x: NaN, z: "x" }).items[0];
  assert.deepEqual([bad.x, bad.z], [0, 0]);
  const full = Array.from({ length: BOOTH_LIMITS.MAX_ITEMS - 1 }, () => ({ id: "desk" }));
  const last = place("kg", full, far);
  assert.equal(last.items.length, 24);
  assert.equal(full.length, 23, "input array is not mutated");
  assert.deepEqual([place("kg", last.items, far).ok, place("kg", last.items, far).reason], [false, "limit"]);
  assert.equal(place("nope", [], far).reason, "unknown-booth");
  assert.equal(place("kg", [], {}).reason, "invalid-item");

  assert.equal(detectBoothConflict({ loadedUpdatedAt: 100, serverUpdatedAt: 100 }), false);
  assert.equal(detectBoothConflict({ loadedUpdatedAt: 100, serverUpdatedAt: 200 }), true);
  assert.equal(detectBoothConflict({ loadedUpdatedAt: 0, serverUpdatedAt: undefined }), false, "never saved");
  assert.equal(detectBoothConflict({ loadedUpdatedAt: 0, serverUpdatedAt: 5 }), true, "someone saved first");

  // The same rules through dispatch.
  const state = newState({ x: BOOTH_COORDS.kg.x + 1, z: BOOTH_COORDS.kg.z });
  const add = { type: "placeBoothItem", boothId: "kg", item: { id: "samtanbyme" } };
  assert.equal(dispatch(state, add)[0].reason, "not-loaded");
  dispatch(state, { type: "setBoothLoadStatus", status: "loaded" });
  assert.equal(state.boothLoadStatus, "error", "'loaded' without a payload fails closed");
  dispatch(state, {
    type: "setBoothLoadStatus",
    status: "loaded",
    booths: { kg: { items: [{ kind: "object", id: "old" }, { kind: "prop", id: "desk" }], owners: ["guest"], updatedAt: 7 } }
  });
  assert.deepEqual(state.booths.kg.items.map((it) => it.id), ["desk"], "retired object items are dropped");
  assert.deepEqual([state.booths.kg.updatedAt, state.booths.robot.updatedAt], [7, 0]);
  assert.deepEqual(dispatch(state, add), [{ type: "booth-changed", boothId: "kg" }]);
  assert.equal(state.booths.kg.items[1].x, 1, "defaults to the player's position in the booth");
  dispatch(state, { type: "setBoothScreen", boothId: "kg", meta: { screenTitle: "T" } });
  assert.equal(state.booths.kg.items[1].meta.screenTitle, "T");
  dispatch(state, { type: "removeLastBoothItem", boothId: "kg" });
  assert.equal(state.booths.kg.items.length, 1);
  dispatch(state, { type: "boothSaved", boothId: "kg", updatedAt: 9, updatedBy: "me" });
  assert.equal(state.booths.kg.updatedAt, 9);
});

test("11. data.js and core.js stay renderer-free, DOM-free and free of hardcoded identities", () => {
  for (const name of ["data.js", "core.js"]) {
    const src = fs.readFileSync(new URL(`../../src/games/metalab/${name}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /\b(?:THREE|document|window)\b/, `${name} must not touch the renderer or DOM`);
    assert.doesNotMatch(src, /\?v=/, `${name} must not carry cache queries`);
    assert.doesNotMatch(src, /polar2251|workers\.dev|pages\.dev|isHuiyeol|promptToast/, name);
  }

  // The partition clamp contract that site_routes.test.mjs pins on the legacy file.
  const core = fs.readFileSync(new URL("../../src/games/metalab/core.js", import.meta.url), "utf8");
  assert.match(core, /nz = Math\.max\(nz, Math\.min\(prevZ, PARTITION_Z \+ wallBand\)\);/);
  assert.match(core, /nz = Math\.min\(nz, Math\.max\(prevZ, PARTITION_Z - wallBand\)\);/);
  assert.match(core, /nx = Math\.sign\(nx\) \* Math\.min\(Math\.abs\(nx\), maxAbsX\);/);
  assert.doesNotMatch(core, /nz = PARTITION_Z [+-] wallBand;/);
});

test("12. state is JSON-safe and booth data is normalized", () => {
  const stations = [{ id: "sac", accent: "#7c3aed" }];
  const state = createMetalabState({ npcs: NPCS, stations });
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  assert.equal(state.booths.sac.accent, "#7c3aed");
  assert.equal(resolveBoothAccent("kg", stations), FALLBACK_ACCENT);
  assert.ok(Object.values(BOOTH_COORDS).every((bc) => !("accent" in bc)), "stations[] owns the accent colors");

  assert.equal(getBoothCenter("missing"), BOOTH_COORDS.kg);
  for (const id of BOOTH_IDS) assert.equal(nearestBoothId(BOOTH_COORDS[id].x, BOOTH_COORDS[id].z), id);
  assert.deepEqual(Object.keys(TERMINAL_SCRIPTS), ["enter", "wake", "reenter", "exit"]);
  assert.throws(() => dispatch(state, { type: "nope" }), /Unknown MetaLab action/);
});

const readModule = (name) => fs.readFileSync(new URL(`../../src/games/metalab/${name}.js`, import.meta.url), "utf8");

test("13. module boundaries and the source contracts pinned by the site and Worker suites", () => {
  const allowedImports = {
    data: [],
    core: ["data"],
    scene: ["data"],
    render: ["data", "scene"],
    ui: ["data"],
    input: [],
    net: [],
    index: ["data", "core", "scene", "render", "input", "ui", "net"]
  };
  for (const [name, allowed] of Object.entries(allowedImports)) {
    const src = readModule(name);
    for (const [, dep] of src.matchAll(/from "\.\/(\w+)\.js"/g)) {
      assert.ok(allowed.includes(dep), `${name}.js must not import ${dep}.js`);
    }
    assert.doesNotMatch(src, /\?v=|polar2251|workers\.dev|pages\.dev|isHuiyeol|promptToast/, name);
  }

  const scene = readModule("scene");
  assert.match(scene, /bc\.objId && bc\.objId !== "hpc_rack"[\s\S]{0,200}reg\.createObject\(bc\.objId/);
  assert.match(scene, /staticDisposables\.push\(zoneObj\)/);
  assert.match(scene, /zoneObj\.group\.rotation\.y = bc\.side > 0/);
  assert.match(
    scene,
    /const mult = \(s\.pgRobotTurbo \? 2 : 1\) \* \(s\.pgCoffeeBoost \? 1\.5 : 1\);\s*armPhase \+= dt \* mult;\s*rawArmUpdate\.call\(zoneObj, dt \* mult, armPhase\);/
  );

  const render = readModule("render");
  assert.match(render, /function triggerOverviewPick[\s\S]{0,600}intersectObjects\(stationHitMeshes\.concat\(staticBoothHitMeshes\)/);
  assert.match(render, /obj\.userData\.sharedPropGeo/);
  assert.match(readModule("input"), /wasOverviewTap[\s\S]{0,200}triggerOverviewPick\(e\.clientX, e\.clientY\)/);

  const ui = readModule("ui");
  assert.match(ui, /const L = \(koText, enText\) => \(getState\(\)\.lang === "ko" \? koText : enText\);/);
  assert.ok(ui.indexOf("const L = (koText") < ui.indexOf("editorEl.innerHTML = `"));
  assert.match(ui, /\$\{L\("서버에 영구 저장", "Save to Server"\)\}/);
  assert.match(ui, /L\("삼탠바이미 디스플레이", "Samtanbyme Display"\)/);
  assert.match(ui, /reg\.listProps\(\{ tag: "furniture" \}\)/);
  assert.doesNotMatch(ui, />부스 꾸미기<\/strong>/);

  const auth = readModule("net").match(/async function resolveCurrentGithubIdentity[\s\S]{0,1600}/);
  assert.ok(auth && auth[0].includes("Bearer ${tok}") && !auth[0].includes("Bearer ${token}"));

  const index = readModule("index");
  assert.match(index, /export function initDILabPlayground3D\(opts\)/);
  assert.match(index, /if \(typeof window !== "undefined"\) window\.initDILabPlayground3D = initDILabPlayground3D;/);
  for (const hook of ["__pgSyncLang", "__pgTeleport3D", "__pgNotifyJobSubmit", "__pgRunExitTerminal"]) {
    assert.ok(index.includes(hook), `host hook ${hook} is installed`);
  }
});

test("14. a failure during setup releases everything in reverse order and reaches the host", () => {
  const order = [];
  globalThis.window = {
    THREE: {},
    YHIHAvatar: {},
    YHIHRegistry: {},
    YHIHCore: {
      createSceneKit: () => ({ scene: { traverse() {} }, dispose: () => order.push("kit") }),
      createSfxEngine: () => ({ dispose: () => order.push("sfx") })
    }
  };
  try {
    // The canvas has no viewport, so building the HUD throws after the kit and sound engine exist.
    assert.throws(() => initDILabPlayground3D({ canvas: {}, getState: () => ({ lang: "ko" }) }));
    assert.deepEqual(order, ["sfx", "kit"]);

    delete window.THREE;
    assert.equal(typeof initDILabPlayground3D({ canvas: {} }), "function", "a missing engine stays a no-op");
  } finally {
    delete globalThis.window;
  }
});

test("15. GPU ledger releases shared resources, including maps detached by the light preset", () => {
  const released = [];
  const resource = (name, extra = {}) => ({ name, userData: {}, dispose: () => released.push(name), ...extra });
  const texture = (name) => resource(name, { isTexture: true });
  const rootOf = (...objs) => ({ traverse: (fn) => objs.forEach(fn) });

  const ledger = createGpuResourceLedger();
  const sharedMat = resource("sharedMat", { map: texture("map") });
  sharedMat.userData = { sharedPropMat: true, __pbrBackup: { normalMap: texture("normal"), roughnessMap: null } };
  const prop = { userData: { sharedPropGeo: true }, geometry: resource("sharedGeo"), material: sharedMat };
  const own = { userData: {}, geometry: resource("ownGeo"), material: resource("ownMat") };
  ledger.collect(rootOf(prop, own, { userData: {} }), { sharedOnly: true });
  ledger.collect(rootOf(prop), { sharedOnly: true });
  ledger.release();
  assert.deepEqual(released.sort(), ["map", "normal", "sharedGeo", "sharedMat"], "each shared resource once, owned ones never");

  released.length = 0;
  ledger.release();
  assert.deepEqual(released, []);
  ledger.collect(rootOf({ ...own, isInstancedMesh: true, dispose: () => released.push("instances") }));
  ledger.release();
  assert.deepEqual(released.sort(), ["instances", "ownGeo", "ownMat"]);
});

test("16. frame limiter averages 60 fps on fast panels and never drops frames on 60 Hz ones", () => {
  const countFrames = (hz) => {
    const shouldRender = createFrameLimiter(60);
    let rendered = 0;
    for (let i = 0; i < hz * 2; i += 1) if (shouldRender((i * 1000) / hz)) rendered += 1;
    return rendered;
  };
  for (const hz of [90, 120]) near(countFrames(hz), 120, 2, `${hz} Hz`);
  assert.equal(countFrames(60), 120);
  assert.equal(countFrames(60.05), 121, "every frame of a slightly fast panel");
  assert.equal(countFrames(30), 60);
});

function fakeInput(overrides = {}) {
  const element = (tagName, attrs = {}) => {
    const classes = new Set();
    return Object.assign(new EventTarget(), {
      tagName,
      attrs,
      style: {},
      blur() {},
      setPointerCapture() {},
      getAttribute: (name) => attrs[name],
      setAttribute: (name, value) => { attrs[name] = value; },
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, force) => (force ? classes.add(c) : classes.delete(c))
      }
    });
  };
  const pads = { up: "0,-1", left: "-1,0", right: "1,0" };
  for (const [name, dir] of Object.entries(pads)) pads[name] = element("BUTTON", { "data-dpad": dir });
  const win = Object.assign(new EventTarget(), { getSelection: () => null });
  const doc = Object.assign(new EventTarget(), {
    defaultView: win,
    activeElement: null,
    pointerLockElement: null,
    getElementById: () => null,
    querySelectorAll: () => Object.values(pads)
  });
  const canvas = Object.assign(element("CANVAS"), { ownerDocument: doc });
  const jumpBtn = element("BUTTON");
  const sprintBtn = element("BUTTON");
  const calls = [];
  const record = (name) => (...args) => { calls.push([name, ...args]); };
  const disposers = [];
  const handlers = {
    isOverview: () => false,
    isEditorOpen: () => false,
    isBlocked: () => false,
    handleTerminalKey: () => false,
    handleEscape: () => false,
    ...Object.fromEntries(
      ["look", "orbit", "zoom", "interact", "whistle", "throwCompanion", "dropAll", "toggleEditor", "triggerOverviewPick"]
        .map((name) => [name, record(name)])
    ),
    ...overrides
  };
  const input = createMetalabInput({ canvas, viewportEl: null, jumpBtn, sprintBtn, handlers, defer: (fn) => disposers.push(fn) });
  const fire = (target, type, init = {}) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), init));
  return { input, fire, win, canvas, pads, jumpBtn, sprintBtn, calls, dispose: () => disposers.forEach((fn) => fn()) };
}

test("17. D-pad adds up per finger, short jump taps survive until a tick, teardown removes listeners", () => {
  const { input, fire, win, pads, jumpBtn, sprintBtn, calls, dispose } = fakeInput();
  const direction = () => {
    const { forward, right } = input.sample();
    return [forward + 0, right + 0];
  };

  fire(pads.up, "pointerdown", { pointerId: 1 });
  fire(pads.right, "pointerdown", { pointerId: 2 });
  assert.deepEqual(direction(), [1, 1], "two fingers move diagonally");
  fire(pads.up, "pointerup", { pointerId: 1 });
  assert.deepEqual(direction(), [0, 1], "lifting one finger keeps the other direction");
  fire(pads.left, "pointerup", { pointerId: 2 });
  assert.deepEqual(direction(), [0, 1], "another button cannot release this finger");
  assert.equal(pads.right.classList.contains("pressed"), true);
  fire(win, "blur");
  assert.deepEqual(direction(), [0, 0]);
  assert.equal(pads.right.classList.contains("pressed"), false);

  // Pressed and released between two ticks.
  fire(win, "keydown", { code: "Space" });
  fire(win, "keyup", { code: "Space" });
  assert.equal(input.sample().jump, true);
  assert.equal(input.sample().jump, false, "one tap is one jump");
  fire(jumpBtn, "pointerdown", { pointerId: 3 });
  fire(jumpBtn, "pointerup", { pointerId: 3 });
  assert.deepEqual([input.sample().jump, input.sample().jump], [true, false]);

  fire(sprintBtn, "click");
  assert.equal(input.sample().sprint, true);
  assert.equal(sprintBtn.attrs["aria-pressed"], "true");
  input.clear();
  assert.equal(input.sample().sprint, false);

  fire(win, "keydown", { code: "KeyR", repeat: false });
  fire(win, "keydown", { code: "KeyR", repeat: true });
  assert.deepEqual(calls, [["whistle"]], "key repeat does not whistle again");

  dispose();
  fire(win, "keydown", { code: "KeyW" });
  assert.deepEqual(direction(), [0, 0]);
});

test("18. taps interact or pick a booth; drags and cancelled touches do not", () => {
  const gesture = (ctx, endType, moveBy) => {
    const at = { pointerId: 7, pointerType: "touch", clientX: 50, clientY: 40 };
    ctx.fire(ctx.canvas, "pointerdown", at);
    ctx.fire(ctx.win, "pointermove", { ...at, clientX: 50 + moveBy });
    ctx.fire(ctx.win, endType, { ...at, clientX: 50 + moveBy });
    return ctx.calls.splice(0).map(([name]) => name).filter((name) => name !== "look" && name !== "orbit");
  };
  const firstPerson = fakeInput();
  assert.deepEqual(gesture(firstPerson, "pointerup", 2), ["interact"]);
  assert.deepEqual(gesture(firstPerson, "pointerup", 40), []);
  assert.deepEqual(gesture(firstPerson, "pointercancel", 0), []);
  const overview = fakeInput({ isOverview: () => true });
  assert.deepEqual(gesture(overview, "pointerup", 2), ["triggerOverviewPick"]);
  assert.deepEqual(gesture(overview, "pointerup", 40), []);
});

test("19. network: failures stay failures, teardown aborts requests, admin comes only from isAdmin", async () => {
  const engine = {
    getStoredAuthToken: () => "secret",
    fetchMemberLinks: async () => {},
    getLinkedMemberName: () => "가"
  };
  const reply = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
  const connect = (fetchImpl, apiOrigin = "https://api.example/") => {
    const disposers = [];
    const net = createMetalabNet({ apiOrigin, engine, fetchImpl, defer: (fn) => disposers.push(fn) });
    return { net, dispose: () => disposers.forEach((fn) => fn()) };
  };

  for (const res of [reply({ booths: {} }, 500), reply(null), reply({ ok: true }), reply({ booths: [] })]) {
    assert.deepEqual(await connect(async () => res).net.loadBooths(), { ok: false });
  }
  const loaded = await connect(async () => reply({ booths: { kg: { updatedAt: 3 } } })).net.loadBooths();
  assert.deepEqual(loaded, { ok: true, booths: { kg: { updatedAt: 3 } }, defaultOwners: {} });
  assert.deepEqual(await connect(() => assert.fail("no origin, no request"), "").net.loadBooths(), { ok: false });

  const signals = [];
  const hanging = connect((url, { signal }) => {
    signals.push(signal);
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
  });
  const pending = [hanging.net.loadBooths(), hanging.net.saveBooth({ boothId: "kg", items: [] })];
  hanging.dispose();
  assert.deepEqual((await Promise.all(pending)).map((r) => r.ok), [false, false]);
  assert.deepEqual(signals.map((s) => s.aborted), [true, true]);

  const saved = await connect(async () => reply({ error: "권한 없음" }, 403)).net.saveBooth({ boothId: "kg", items: [] });
  assert.deepEqual(saved, { ok: false, status: 403, error: "권한 없음" });

  const identityWith = async (ticket) => {
    const { net } = connect(async (url, { headers }) => {
      assert.equal(headers.Authorization, "Bearer secret");
      return url.endsWith("/api/ws-ticket") ? ticket : reply({ login: "Member-1", name: "Display" });
    });
    return (await net.resolveCurrentGithubIdentity()).identity;
  };
  assert.deepEqual(await identityWith(reply({ isAdmin: true })), {
    ok: true, login: "Member-1", name: "Display", linkedMemberName: "가", isAdmin: true
  });
  assert.equal((await identityWith(reply({ ["is" + "Huiyeol"]: true }))).isAdmin, false, "the retired flag grants nothing");
  assert.equal((await identityWith(reply({ isAdmin: true }, 503))).isAdmin, false);
  const rejected = await connect(async () => reply({}, 401)).net.resolveCurrentGithubIdentity();
  assert.deepEqual(rejected, { status: "error", identity: null });
});
