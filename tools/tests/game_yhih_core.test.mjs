// Domain test suite: Your Home Is Here pure data/core modules (fixed-step physics, permissions, blocks, props, worlds).
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { listJsFilesRecursive, readRepoFile } from "./helpers/repo_sources.mjs";
import * as workerLayout from "../../workers/shared/world-layout.js";
import * as clientLayout from "../../your-home-is-here/src/data/world-layout.js";
import {
  FIXED_DT,
  GUEST_BLOCK_TTL_MS,
  HOTBAR_BLOCKS,
  MAX_SUBSTEPS,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  SPRINT_SPEED,
  TERMINAL_VELOCITY,
  UNDO_LIMIT
} from "../../your-home-is-here/src/data/constants.js";
import { getBlockAt, getWorldQuery, serializeDiff } from "../../your-home-is-here/src/core/world-data.js";
import {
  canEditAt,
  canEditPropAt,
  canMutateProp,
  canVisitorBuildHere,
  isResetConfirmed,
  isRoomMember
} from "../../your-home-is-here/src/core/permissions.js";
import {
  collidesAt,
  createFixedStepper,
  evaluateFallDamage,
  getMoveSpeedMult,
  interpolatePlayer,
  isDoorBlocking,
  snapshotPlayer,
  stepPlayerPhysics,
  teleportPlayer
} from "../../your-home-is-here/src/core/physics.js";
import { createYhihState, dispatch, getActiveSlot, getPropById } from "../../your-home-is-here/src/core/state.js";
import { createInteractions } from "../../your-home-is-here/src/input/interactions.js";
import {
  buildWsUrl,
  createActionTransport,
  createNetClient,
  resolveOrigins
} from "../../your-home-is-here/src/net/client.js";
import { loadAdminVisitorLogs, renderMemberLinkBox } from "../../your-home-is-here/src/ui/auth-ui.js";
import { createModals } from "../../your-home-is-here/src/ui/modals.js";

const PROP_DEFS = {
  desk: { name: "책상", halfX: 0.8, halfZ: 0.4, height: 0.75 },
  chair: { name: "의자", halfX: 0.3, halfZ: 0.3, height: 0.9, sittable: true },
  rug: { name: "러그", halfX: 1.5, halfZ: 1, height: 0.02, walkable: true },
  tv: { name: "TV", halfX: 0.5, halfZ: 0.2, height: 1.4, isDisplay: true },
  light: { name: "천장등", halfX: 0.6, halfZ: 0.6, height: 0.14, mount: "ceiling" }
};
const AUTH = {
  alice: { ghLogin: "alice", name: "Alice" },
  bob: { ghLogin: "bob", name: "Bob" },
  carol: { ghLogin: "carol", name: "Carol" },
  guest: { name: "Visitor", guestOwnerKey: "guest1" },
  admin: { ghLogin: "lab-owner", name: "Owner", isHuiyeol: true }
};
// Open campus ground: grass at y = 2, outside every protected area.
const FIELD = { x: 30, y: 3, z: 40 };
const FORWARD = { forward: 1 };
const YAW_NORTH = 0;
const YAW_WEST = Math.PI / 2;
const YAW_SOUTH = Math.PI;

function makeState(who, opts = {}) {
  return createYhihState({ auth: AUTH[who], clientId: `cid-${who}`, propDefs: PROP_DEFS, ...opts });
}

function makeHome(who, visitorAccess = "view") {
  return makeState(who, { worldId: "home-alice", worldMeta: { ownerKey: "alice", ownerName: "Alice", visitorAccess } });
}

// A bare test world: solid ground up to floorTop plus the given cells.
function makeQuery({ floorTop = 3, cells = {} } = {}) {
  return {
    isPersonal: true,
    bounds: { minX: -500, maxX: 500, minZ: -500, maxZ: 500 },
    getBlockAt: (x, y, z) => cells[`${x},${y},${z}`] ?? (y < floorTop ? "stone" : null)
  };
}

function runUntil(step, isDone, maxTicks = 2000) {
  for (let i = 0; i < maxTicks; i++) {
    const result = step(i);
    if (isDone(result)) return result;
  }
  return assert.fail(`Not finished after ${maxTicks} ticks`);
}

function fallUntilLanded(state, query) {
  const events = runUntil(() => stepPlayerPhysics(state, {}, query), (evs) => evs.some((e) => e.type === "land"));
  return { land: events.find((e) => e.type === "land"), respawn: events.find((e) => e.type === "respawn") };
}

function tick(state, input = {}, count = 1) {
  const effects = [];
  for (let i = 0; i < count; i++) effects.push(...dispatch(state, { type: "tick", input }).effects);
  return effects;
}

function putProp(state, id, typeId, x, y, z, extra) {
  dispatch(state, { type: "prop/remoteUpsert", prop: { id, typeId, x, y, z, rotY: 0, ...extra } });
  assert.ok(getPropById(state, id), `${id} should be placed`);
}

const hitTopOf = (x, groundY, z) => ({ bx: x, by: groundY, bz: z, nx: 0, ny: 1, nz: 0 });
const FIELD_HIT = hitTopOf(FIELD.x, FIELD.y - 1, FIELD.z);
const FIELD_CELL_HIT = { ...FIELD_HIT, by: FIELD.y };
const blockInField = (state) => getBlockAt(state.world, FIELD.x, FIELD.y, FIELD.z);
const toastsOf = (effects) => effects.filter((e) => e.type === "toast").map((e) => e.text);

function editBlock(state, action) {
  const { effects } = dispatch(state, { nowMs: 1000, ...action });
  const net = effects.find((e) => e.type === "net");
  assert.ok(net, `${action.type} should reach the server: ${toastsOf(effects)}`);
  return net;
}

function placeInField(state, extra) {
  dispatch(state, { type: "hotbar/select", idx: 3 });
  return editBlock(state, { type: "block/place", hit: FIELD_HIT, ...extra });
}

const snapshotBlocks = (state) => structuredClone({ diff: serializeDiff(state.world), guest: state.guestPlacedBlocks });

const assertClose = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not within ${tolerance} of ${expected}`);

test("YHIH core: 30/60/120/144 Hz run the same ticks and end in the same state", () => {
  const simulate = (hz) => {
    const state = makeState("carol");
    const stepper = createFixedStepper();
    let ticks = 0;
    const onTick = (dt) => {
      state.player.yaw = Math.sin(ticks / 50);
      dispatch(state, { type: "tick", input: { forward: 1, sprint: ticks % 200 < 80, jump: ticks % 90 < 5 }, dt });
      ticks++;
    };
    for (let frame = 0; frame < hz * 10; frame++) stepper.step(1 / hz, onTick);
    return { ticks, state };
  };
  const reference = simulate(60);
  assert.equal(reference.ticks, 600);
  const { player } = reference.state;
  assert.ok(Math.hypot(player.x, player.z - 16.5) > 3, "The scripted input must move the player");
  for (const hz of [30, 120, 144]) assert.deepEqual(simulate(hz), reference, `${hz} Hz`);
});

test("YHIH core: the accumulator caps catch-up ticks and resets cleanly", () => {
  const stepper = createFixedStepper();
  let ticks = 0;
  const onTick = () => { ticks++; };
  assert.equal(stepper.step(5, onTick), MAX_SUBSTEPS);
  assert.equal(ticks, 6);
  assert.equal(stepper.step(FIXED_DT, onTick), 1, "The rest of the stall is dropped, not carried over");

  for (let i = 0; i < 400; i++) {
    for (const frameDt of [5, 0.001, 1 / 144, 0.1, 0.0999, 1 / 60, 0.0166, 0.034]) {
      assert.ok(stepper.step(frameDt, onTick) <= MAX_SUBSTEPS);
      const alpha = stepper.getAlpha();
      assert.ok(alpha >= 0 && alpha < 1, `alpha ${alpha}`);
    }
  }

  stepper.reset();
  stepper.step(0.012, onTick);
  stepper.reset();
  assert.equal(stepper.getAlpha(), 0);
  for (const frameDt of [0, -1, NaN, 0.012]) assert.equal(stepper.step(frameDt, onTick), 0, `frameDt ${frameDt}`);

  const state = makeState("carol");
  const before = snapshotPlayer(state.player);
  state.player.x += 1;
  assert.equal(interpolatePlayer(before, state.player, 0.25).x, before.x + 0.25);
  teleportPlayer(state, { x: 40, y: 3, z: 40 });
  assert.equal(interpolatePlayer(before, state.player, 0.25).x, 40, "A teleport is not blended");
});

test("YHIH core: jump height, terminal velocity and exact landing height", () => {
  const state = makeState("carol");
  const query = makeQuery();
  let peak = 0;
  const landing = runUntil(
    (i) => {
      const events = stepPlayerPhysics(state, { jump: i === 0 }, query);
      peak = Math.max(peak, state.player.y - 3);
      return events;
    },
    (events) => events.some((e) => e.type === "land")
  );
  assert.equal(landing[0].lethal, false);
  assertClose(peak, 1.27, 0.02, "Jump apex");
  assert.equal(state.player.y, 3);
  assert.equal(state.player.onGround, true);

  const deep = makeQuery({ floorTop: -8 });
  teleportPlayer(state, { x: 0, y: 34, z: 0 });
  let slowest = 0;
  runUntil(
    () => {
      const events = stepPlayerPhysics(state, {}, deep);
      slowest = Math.min(slowest, state.player.vy);
      return events;
    },
    (events) => events.some((e) => e.type === "land")
  );
  assert.equal(slowest, TERMINAL_VELOCITY);
  assert.equal(TERMINAL_VELOCITY, -24);
  assert.equal(state.player.y, -8);

  putProp(state, "d1", "desk", 0, 3, 0);
  teleportPlayer(state, { x: 0, y: 6, z: 0 });
  fallUntilLanded(state, query);
  assert.equal(state.player.y, 3.75, "Lands on top of furniture at its real height");
});

test("YHIH core: falls are lethal from 20 blocks, and only when fall death is on", () => {
  assert.equal(evaluateFallDamage({ peakY: 22.99, landY: 3, fallDeath: true }).dies, false);
  assert.equal(evaluateFallDamage({ peakY: 23, landY: 3, fallDeath: true }).dies, true);
  const disabled = evaluateFallDamage({ peakY: 23, landY: 3, fallDeath: false });
  assert.deepEqual([disabled.lethal, disabled.dies], [true, false]);

  const query = makeQuery({ floorTop: 0 });
  const dropFrom = (y, fallDeath) => {
    const state = makeState("carol", { fallDeath });
    teleportPlayer(state, { x: 100, y, z: 100 });
    return { ...fallUntilLanded(state, query), player: state.player };
  };
  const survived = dropFrom(19.99, true);
  assert.equal(survived.respawn, undefined);
  assert.equal(survived.player.x, 100);
  const died = dropFrom(20, true);
  assert.equal(died.respawn.reason, "fall");
  assert.deepEqual([died.player.x, died.player.y, died.player.z], [0, 3, 16.5]);
  const spared = dropFrom(20, false);
  assert.equal(spared.land.lethal, true);
  assert.equal(spared.respawn, undefined);
  assert.equal(spared.player.y, 0);

  const flyer = makeState("carol", { fallDeath: true });
  teleportPlayer(flyer, { x: 100, y: 30, z: 100 });
  runUntil(() => stepPlayerPhysics(flyer, {}, query), () => flyer.player.y < 15);
  dispatch(flyer, { type: "player/toggleFly" });
  for (let i = 0; i < 10; i++) stepPlayerPhysics(flyer, {}, query);
  assert.equal(flyer.player.isFlying, true);
  dispatch(flyer, { type: "player/toggleFly" });
  const afterFlight = fallUntilLanded(flyer, query);
  assert.ok(afterFlight.land.fallHeight < 15, `Flying restarts the fall: ${afterFlight.land.fallHeight}`);
  assert.equal(afterFlight.respawn, undefined);

  teleportPlayer(flyer, { x: 100, y: 30, z: 100 });
  runUntil(() => stepPlayerPhysics(flyer, {}, query), () => flyer.player.y < 10);
  dispatch(flyer, { type: "player/teleport", x: 100, y: 12, z: 100 });
  assert.equal(fallUntilLanded(flyer, query).land.fallHeight, 12, "A teleport restarts the fall");
});

test("YHIH core: closed doors stop the full body at any speed and never trap anyone", () => {
  const boundary = makeState("carol");
  const emptyQuery = { ...makeQuery({ floorTop: -Infinity }), isPersonal: false };
  const door = boundary.roomDoors.find((d) => d.roomId === "103");
  const touchesDoorAt = (feetY) => collidesAt(boundary, door.cx, feetY, door.cz, emptyQuery);
  assert.equal(boundary.player.height, 1.72);
  assert.equal(PLAYER_HEIGHT, 1.72);
  assert.equal(touchesDoorAt(door.minY - 1.72), false, "Head exactly at the lower edge");
  assert.equal(touchesDoorAt(door.minY - 1.71), true, "Head just inside");
  assert.equal(touchesDoorAt(door.maxY - 0.01), true, "Feet just inside");
  assert.equal(touchesDoorAt(door.maxY), false, "Standing on the upper edge");

  const approaches = [
    { name: "room door from the corridor", x: -10.5, z: 0, yaw: YAW_SOUTH, limit: 1.96 - PLAYER_RADIUS },
    { name: "room door from inside", x: -10.5, z: 4, yaw: YAW_NORTH, limit: 2.16 + PLAYER_RADIUS },
    { name: "elevator door", x: -21, z: 0, yaw: YAW_SOUTH, limit: 2.05 - PLAYER_RADIUS }
  ];
  for (const tier of [2, 3]) {
    const state = makeState("carol", { vehicleId: "rocket_chair" });
    dispatch(state, { type: "buff/activate", tier, durationMs: 1e9 });
    if (tier === 2) assert.equal((SPRINT_SPEED * getMoveSpeedMult(state)).toFixed(1), "28.9");
    dispatch(state, { type: "elevator/door", floor: 1, isOpen: false });
    tick(state, {}, 120);
    for (const { name, x, z, yaw, limit } of approaches) {
      const direction = yaw === YAW_SOUTH ? 1 : -1;
      for (let offset = -0.5; offset <= 0.5; offset += 0.05) {
        teleportPlayer(state, { x, y: 3, z: z + offset, yaw, pitch: 0 });
        for (let i = 0; i < 40; i++) {
          tick(state, { forward: 1, sprint: true });
          assert.ok((limit - state.player.z) * direction >= 0, `${name}: passed at tier ${tier}, offset ${offset}`);
        }
        assertClose(state.player.z, limit, 0.01, `${name}: stops at the door`);
      }
    }
  }

  const state = makeState("carol");
  const closing = state.roomDoors.find((d) => d.roomId === "103");
  dispatch(state, { type: "door/toggle", roomId: "103" });
  tick(state, {}, 120);
  teleportPlayer(state, { x: -10.5, y: 3, z: 2, yaw: YAW_SOUTH });
  dispatch(state, { type: "door/toggle", roomId: "103" });
  tick(state, {}, 120);
  assert.equal(isDoorBlocking(closing), true);
  assert.deepEqual([state.player.y, state.player.z], [3, 2], "The door does not push the player");
  tick(state, FORWARD, 30);
  assert.ok(state.player.z - PLAYER_RADIUS > closing.maxZ, "Walks out of a door that shut on them");
  state.player.yaw = YAW_NORTH;
  tick(state, FORWARD, 60);
  assert.ok(state.player.z - PLAYER_RADIUS >= closing.maxZ, "Outside, the door is solid again");
});

test("YHIH core: fractional ceilings and furniture never teleport or trap the player", () => {
  const state = makeHome("alice");
  putProp(state, "l1", "light", 0.5, 6.86, 0.5);
  const query = makeQuery({ cells: { "0,3,0": "stone" } });
  const ceilingY = 6.86 - PLAYER_HEIGHT;
  for (const [name, input] of [["jump", (i) => ({ jump: i === 0 })], ["flight", () => ({ jump: true })]]) {
    teleportPlayer(state, { x: 0.5, y: 4, z: 0.5 });
    state.player.jumpHeld = false;
    if (name === "flight") dispatch(state, { type: "player/toggleFly" });
    let peak = 0;
    for (let i = 0; i < 90; i++) {
      const fromY = state.player.y;
      stepPlayerPhysics(state, input(i), query);
      assert.ok(Math.abs(state.player.y - fromY) <= Math.abs(TERMINAL_VELOCITY) * FIXED_DT, `${name}: no vertical snap`);
      peak = Math.max(peak, state.player.y);
    }
    // Contact tolerates a 1 mm overlap, so standing exactly against a surface is not a collision.
    assert.ok(peak <= ceilingY + 0.0011, `${name}: head stays below the light, peak ${peak}`);
    assertClose(peak, ceilingY, 0.01, `${name}: reaches the light`);
    assert.equal(state.player.y === 4, name === "jump", `${name}: resting height ${state.player.y}`);
  }

  const home = makeHome("alice");
  const { x, y, z } = home.player;
  dispatch(home, { type: "prop/spawn", typeId: "desk" });
  dispatch(home, { type: "prop/preview", x, y, z, rotY: 0 });
  const refused = dispatch(home, { type: "prop/placeGrabbed", id: "d1" });
  assert.equal(home.placedProps.length, 0);
  assert.equal(home.grabDraft.typeId, "desk", "The desk stays in hand");
  assert.match(toastsOf(refused.effects)[0], /겹치는/);
  dispatch(home, { type: "prop/preview", x: 5, y, z, rotY: 0 });
  dispatch(home, { type: "prop/placeGrabbed", id: "d1" });
  assert.equal(getPropById(home, "d1").x, 5);
  assert.equal(home.grabDraft, null);

  putProp(home, "d2", "desk", x, y, z);
  tick(home, {}, 10);
  assert.deepEqual([home.player.x, home.player.y, home.player.z], [x, y, z], "Furniture set down on a player does not move them");
  tick(home, FORWARD, 30);
  assert.equal(home.player.y, y);
  assert.ok(home.player.z + PLAYER_RADIUS < z - 0.4, "Walks out of the desk");
  home.player.yaw = YAW_SOUTH;
  tick(home, FORWARD, 60);
  assert.ok(home.player.z + PLAYER_RADIUS <= z - 0.4, "Outside, the desk is solid again");

  const buried = makeHome("alice");
  dispatch(buried, { type: "block/remote", op: "set", x: 0, y: 3, z: 7, blockId: "brick" });
  assert.equal(collidesAt(buried, buried.player.x, buried.player.y, buried.player.z), true);
  tick(buried, {}, 5);
  assert.equal(buried.player.y, 4, "Surfaces on top of a block placed into them");
  assert.equal(collidesAt(buried, buried.player.x, buried.player.y, buried.player.z), false);
});

test("YHIH core: stairs climb one block from the ground only, and rugs do not block", () => {
  const stairs = { "0,3,-1": "stairs" };
  const walkNorth = (cells, prepare = () => {}) => {
    const state = makeState("carol");
    teleportPlayer(state, { x: 0.5, y: 3, z: 0.29, yaw: YAW_NORTH });
    prepare(state.player);
    const query = makeQuery({ cells });
    const steps = [];
    for (let i = 0; i < 30; i++) {
      const { onGround, y } = state.player;
      if (stepPlayerPhysics(state, FORWARD, query).some((e) => e.type === "step")) {
        steps.push({ tick: i, onGround, rise: state.player.y - y });
      }
    }
    return { player: state.player, steps };
  };

  assert.deepEqual(walkNorth(stairs).steps, [{ tick: 0, onGround: true, rise: 1 }]);
  const airborne = walkNorth(stairs, (player) => { Object.assign(player, { y: 3.3, onGround: false }); });
  assert.equal(airborne.steps.length, 1);
  assert.equal(airborne.steps[0].onGround, true, "No step while in the air");
  assert.ok(airborne.steps[0].tick > 5);
  for (const [name, cells] of [
    ["low ceiling above the stair", { ...stairs, "0,5,-1": "stone" }],
    ["ordinary block", { "0,3,-1": "stone" }]
  ]) {
    const { player, steps } = walkNorth(cells);
    assert.deepEqual(steps, [], name);
    assert.equal(player.y, 3, name);
    assert.ok(player.z >= PLAYER_RADIUS, name);
  }

  const climber = makeState("carol");
  teleportPlayer(climber, { x: -18.5, y: 3, z: -0.6, yaw: YAW_NORTH });
  runUntil(() => tick(climber, FORWARD), () => climber.player.z <= -1.5, 100);
  climber.player.yaw = YAW_WEST;
  runUntil(() => tick(climber, FORWARD), () => climber.player.x <= -24.5, 200);
  assert.equal(climber.player.y, 9, "The Building 311 flight leads from 1F to 2F");

  const walkPast = (typeId) => {
    const state = makeHome("alice");
    putProp(state, "p1", typeId, 0, 3, 5);
    tick(state, FORWARD, 60);
    assert.equal(state.player.y, 3);
    return state.player.z;
  };
  assertClose(walkPast("rug"), 7 - 4.8, 0.01, "Walks across a rug");
  assert.ok(walkPast("desk") >= 5.4 + PLAYER_RADIUS, "A desk in the same place blocks");
});

test("YHIH core: main-world permission table by role", () => {
  const rooms = {
    101: { owner: "Alice", ownerKey: "alice", roommates: [{ memberKey: "B_ob", memberName: "Bob" }] }
  };
  const roles = {};
  for (const who of ["alice", "bob", "carol", "guest", "admin"]) {
    roles[who] = makeState(who);
    dispatch(roles[who], { type: "rooms/set", rooms });
  }
  roles.adminDestroy = structuredClone(roles.admin);
  dispatch(roles.adminDestroy, { type: "admin/toggleDestroy" });
  const allowed = (check) => Object.keys(roles).filter((who) => check(roles[who]).ok);
  const everyone = Object.keys(roles);

  assert.deepEqual(everyone.filter((who) => isRoomMember(roles[who], rooms[101])), ["alice", "bob"]);
  assert.equal(isRoomMember(roles.alice, null), false);
  assert.equal(isRoomMember(roles.bob, { ownerKey: "alice" }), false, "Rooms from an older worker have no roommates field");
  assert.equal(isRoomMember(roles.guest, { ownerKey: "" }), false);

  for (const [name, x, y, z, op, expected] of [
    ["own room", -10, 4, -7, "set", ["alice", "bob", "adminDestroy"]],
    ["vacant room", 8, 4, -7, "set", ["admin", "adminDestroy"]],
    ["corridor", 10, 4, 0, "set", ["adminDestroy"]],
    ["public road", 0, 3, 22, "set", ["adminDestroy"]],
    ["open field", FIELD.x, FIELD.y, FIELD.z, "set", everyone],
    ["rooftop", 0, 16, 0, "set", everyone],
    ["built structure", 0, 2, 22, "del", ["adminDestroy"]],
    ["bedrock", FIELD.x, -8, FIELD.z, "del", []]
  ]) {
    assert.deepEqual(allowed((s) => canEditAt(s, x, y, z, op)), expected, `canEditAt: ${name}`);
  }

  for (const [name, x, y, z, expected] of [
    ["own room", -10, 3, -7, ["alice", "bob", "admin", "adminDestroy"]],
    ["vacant room", 8, 3, -7, ["admin", "adminDestroy"]],
    ["open field", FIELD.x, FIELD.y, FIELD.z, ["alice", "bob", "carol", "admin", "adminDestroy"]]
  ]) {
    assert.deepEqual(allowed((s) => canEditPropAt(s, x, y, z)), expected, `canEditPropAt: ${name}`);
  }

  const inRoom = { x: -10, y: 3, z: -7 };
  for (const [name, target, expected] of [
    ["carol's prop in alice's room", { ...inRoom, ownerKey: "carol" }, ["alice", "bob", "admin", "adminDestroy"]],
    ["alice's prop outdoors", { ...FIELD, ownerKey: "alice" }, ["alice", "admin", "adminDestroy"]],
    ["guest's prop outdoors", { ...FIELD, ownerKey: "guest1" }, ["guest", "admin", "adminDestroy"]],
    ["unowned prop outdoors", { ...FIELD, ownerKey: "" }, everyone],
    ["missing prop", null, []]
  ]) {
    assert.deepEqual(allowed((s) => canMutateProp(s, target, "이동")), expected, `canMutateProp: ${name}`);
  }

  const impostor = createYhihState({ auth: { name: "lab-owner", isHuiyeol: true } });
  assert.equal(impostor.authState.isHuiyeol, false, "A guest is never an admin");
  dispatch(roles.adminDestroy, { type: "auth/set", auth: { ghLogin: "carol" } });
  assert.deepEqual(
    [roles.adminDestroy.authState.isHuiyeol, roles.adminDestroy.adminDestroyMode],
    [false, false],
    "Admin rights do not carry over to another login"
  );
});

test("YHIH core: visitor tiers of personal worlds and typed reset confirmation", () => {
  const visitors = ["carol", "guest"];
  for (const [access, expected] of [["view", []], ["members", ["carol"]], ["all", visitors]]) {
    const builders = (check) => visitors.filter((who) => check(makeHome(who, access)).ok);
    assert.deepEqual(builders(canVisitorBuildHere), expected, access);
    assert.deepEqual(builders((s) => canEditAt(s, 10, 3, 10, "set")), expected, access);
    assert.deepEqual(builders((s) => canEditPropAt(s, 10, 3, 10)), expected, access);
    assert.deepEqual(builders((s) => canMutateProp(s, { x: 10, y: 3, z: 10, ownerKey: "" })), expected, access);
    for (const who of ["alice", "admin"]) {
      assert.equal(canEditAt(makeHome(who, access), 10, 3, 10, "set").ok, true, `${who} in ${access}`);
    }
  }
  const alicesProp = { x: 10, y: 3, z: 10, ownerKey: "alice" };
  assert.equal(canMutateProp(makeHome("carol", "all"), alicesProp).ok, false, "Visitors leave other people's props alone");
  assert.equal(canEditAt(makeHome("alice"), 0, 2, 10, "del").ok, false, "The return portal plaza is protected");

  const legacy = makeState("guest", { worldId: "home-alice", worldMeta: { ownerKey: "alice", allowVisitors: true } });
  assert.equal(legacy.currentWorldMeta.visitorAccess, "all", "Older servers send only allowVisitors");
  dispatch(legacy, { type: "world/meta", meta: { visitorAccess: "members" } });
  assert.equal(canVisitorBuildHere(legacy).ok, false);
  dispatch(legacy, { type: "world/meta", meta: { allowVisitors: false } });
  assert.deepEqual([legacy.currentWorldMeta.visitorAccess, legacy.currentWorldMeta.allowVisitors], ["view", false]);

  const decomposed = "초기화".normalize("NFD");
  assert.notEqual(decomposed, "초기화");
  for (const typed of ["home-alice", " HOME-Alice ", "초기화", " 초기화 ", decomposed]) {
    assert.equal(isResetConfirmed(typed, "home-alice"), true, JSON.stringify(typed));
  }
  for (const typed of [null, undefined, "", "  ", "yes", "main", "home-bob"]) {
    assert.equal(isResetConfirmed(typed, "home-alice"), false, JSON.stringify(typed));
  }
  assert.equal(isResetConfirmed("", ""), false);
});

test("YHIH core: refused edits roll back exactly and undo never overwrites other people", () => {
  const member = makeState("carol");
  const untouched = snapshotBlocks(member);
  const placed = placeInField(member);
  assert.equal(blockInField(member), "exposed_concrete");
  assert.deepEqual(
    [placed.payload.op, placed.payload.blockId, placed.payload.x, placed.payload.y, placed.payload.z],
    ["set", "exposed_concrete", FIELD.x, FIELD.y, FIELD.z]
  );
  dispatch(member, placed.onRefused);
  assert.deepEqual(snapshotBlocks(member), untouched);
  assert.equal(member.world.diffChunkIndex.size, 0);
  assert.equal(member.undoStack.length, 0);

  const guest = makeState("guest");
  assert.throws(() => placeInField(guest, { nowMs: undefined }), TypeError);
  placeInField(guest);
  const guestPlaced = snapshotBlocks(guest);
  assert.equal(guestPlaced.guest.size, 1);
  const mined = editBlock(guest, { type: "block/mine", hit: FIELD_CELL_HIT });
  assert.equal(guest.guestPlacedBlocks.size, 0);
  dispatch(guest, mined.onRefused);
  assert.deepEqual(snapshotBlocks(guest), guestPlaced, "Block, owner and expiry come back");
  assert.equal(guest.undoStack.length, 1);

  const undone = editBlock(guest, { type: "block/undo" });
  assert.equal(blockInField(guest), null);
  assert.equal(guest.undoStack.length, 0);
  dispatch(guest, undone.onRefused);
  assert.deepEqual(snapshotBlocks(guest), guestPlaced);
  assert.equal(guest.undoStack.length, 1, "A refused undo can be tried again");

  const { expiresAt } = [...guest.guestPlacedBlocks.values()][0];
  assert.equal(expiresAt, 1000 + GUEST_BLOCK_TTL_MS);
  dispatch(guest, { type: "block/expireGuest", nowMs: expiresAt - 1 });
  assert.equal(blockInField(guest), "exposed_concrete");
  dispatch(guest, { type: "block/expireGuest", nowMs: expiresAt });
  assert.equal(blockInField(guest), null);
  assert.equal(guest.guestPlacedBlocks.size, 0);

  const overwrite = { type: "block/remote", op: "set", x: FIELD.x, y: FIELD.y, z: FIELD.z, blockId: "brick", cid: "cid-bob" };
  const contested = makeState("carol");
  const contestedEdit = placeInField(contested);
  dispatch(contested, { ...overwrite, cid: contested.clientId });
  assert.equal(blockInField(contested), "exposed_concrete", "Own echoes are ignored");
  dispatch(contested, overwrite);
  const conflict = dispatch(contested, { type: "block/undo", nowMs: 2000 });
  assert.equal(blockInField(contested), "brick");
  assert.equal(contested.undoStack.length, 0);
  assert.ok(!conflict.effects.some((e) => e.type === "net"));
  dispatch(contested, contestedEdit.onRefused);
  assert.equal(blockInField(contested), "brick", "A late refusal keeps the newer block");

  const builder = makeState("carol");
  dispatch(builder, { type: "hotbar/select", idx: 3 });
  for (let i = 0; i < 20; i++) editBlock(builder, { type: "block/place", hit: hitTopOf(FIELD.x + i, 2, FIELD.z) });
  assert.equal(UNDO_LIMIT, 15);
  assert.equal(builder.undoStack.length, 15);
  for (let i = 0; i < 15; i++) editBlock(builder, { type: "block/undo" });
  assert.equal(builder.world.diffMap.size, 5);
  assert.match(toastsOf(dispatch(builder, { type: "block/undo" }).effects)[0], /없습니다/);

  const admin = makeState("admin");
  dispatch(admin, { type: "admin/toggleDestroy" });
  editBlock(admin, { type: "block/mine", hit: FIELD_HIT });
  assert.equal(getBlockAt(admin.world, FIELD.x, 2, FIELD.z), null);
  editBlock(admin, { type: "block/undo" });
  assert.equal(admin.world.diffMap.size, 0, "Restored terrain leaves no diff behind");

  const homeGuest = makeHome("guest", "all");
  dispatch(homeGuest, { type: "hotbar/select", idx: 3 });
  const homeEdit = editBlock(homeGuest, { type: "block/place", hit: hitTopOf(10, 2, 10) });
  assert.equal(homeGuest.guestPlacedBlocks.size, 0);
  dispatch(homeGuest, { type: "block/expireGuest", nowMs: Number.MAX_SAFE_INTEGER });
  assert.equal(getBlockAt(homeGuest.world, 10, 3, 10), "exposed_concrete", "Personal worlds keep guest blocks");
  dispatch(homeGuest, { type: "world/switch", worldId: "main" });
  dispatch(homeGuest, { ...overwrite, x: 10, y: 3, z: 40 });
  const beforeLateReply = snapshotBlocks(homeGuest);
  dispatch(homeGuest, homeEdit.onRefused);
  assert.deepEqual(snapshotBlocks(homeGuest), beforeLateReply, "A refusal from the previous world is ignored");
});

test("YHIH core: removed props leave no references, the hotbar wraps and worlds do not leak", () => {
  for (const removal of ["prop/remove", "prop/remoteRemove"]) {
    const state = makeHome("alice");
    const { x, y, z } = state.player;
    putProp(state, "c1", "chair", 5, 3, 5, { ownerKey: "alice" });
    dispatch(state, { type: "prop/select", id: "c1" });
    assert.equal(state.selectedPropId, "c1");
    dispatch(state, { type: removal, id: "c1" });
    assert.equal(state.selectedPropId, null, removal);

    putProp(state, "d1", "desk", 5, 3, 5);
    dispatch(state, { type: "prop/grab", id: "d1" });
    assert.equal(state.grabbedPropId, "d1");
    dispatch(state, { type: removal, id: "d1" });
    assert.deepEqual([state.grabbedPropId, state.grabDraft], [null, null], removal);

    putProp(state, "t1", "tv", 5, 3, 5);
    dispatch(state, { type: "prop/openDisplay", id: "t1" });
    assert.equal(state.activeSamtanPropId, "t1");
    dispatch(state, { type: removal, id: "t1" });
    assert.equal(state.activeSamtanPropId, null, removal);

    putProp(state, "c2", "chair", 5, 3, 5);
    dispatch(state, { type: "player/sit", seat: { x: 5, y: 3.48, z: 5, propId: "c2" } });
    assert.equal(state.sitting.propId, "c2");
    dispatch(state, { type: removal, id: "c2" });
    assert.equal(state.sitting, null, removal);
    assert.deepEqual([state.player.x, state.player.y, state.player.z], [x, y, z], "Stands up where they sat down");
    assert.equal(state.placedProps.length, 0);
  }

  const inventory = makeState("carol");
  assert.equal(HOTBAR_BLOCKS.length, 11);
  assert.ok(HOTBAR_BLOCKS.every(Boolean));
  for (let i = 0; i < 22; i++) {
    assert.equal(getActiveSlot(inventory).id, HOTBAR_BLOCKS[i % 11].id);
    dispatch(inventory, { type: "hotbar/select", idx: inventory.hotbar.activeIdx + 1 });
  }
  dispatch(inventory, { type: "hotbar/select", idx: -1 });
  assert.equal(inventory.hotbar.activeIdx, 10);
  dispatch(inventory, { type: "hotbar/select", idx: 0 });
  dispatch(inventory, { type: "hotbar/assign", blockId: "brick" });
  assert.deepEqual([inventory.hotbar.activeIdx, inventory.hotbar.slots[3]], [3, "brick"], "Tools keep their slots");

  const WORLD_KEYS = [
    "currentWorldId", "currentWorldMeta", "worldBounds", "world", "roomAssignments", "roomDoors", "elevator",
    "placedProps", "grabbedPropId", "grabDraft", "selectedPropId", "activeSamtanPropId", "undoStack",
    "guestPlacedBlocks", "sitting"
  ];
  const worldPart = (state) => Object.fromEntries(WORLD_KEYS.map((key) => [key, state[key]]));
  const homeMeta = { ownerKey: "alice", ownerName: "Alice", visitorAccess: "all" };
  const fillWorld = (state) => {
    placeInField(state);
    putProp(state, "t1", "tv", 20, 3, 28);
    putProp(state, "c1", "chair", 22, 3, 28);
    dispatch(state, { type: "rooms/set", rooms: { 101: { owner: "Alice", ownerKey: "alice" } } });
    dispatch(state, { type: "door/toggle", roomId: "101" });
    dispatch(state, { type: "elevator/door", floor: 1, isOpen: false });
    dispatch(state, { type: "prop/openDisplay", id: "t1" });
  };
  for (const occupy of [
    { type: "prop/spawn", typeId: "desk" },
    { type: "prop/select", id: "c1" },
    { type: "player/sit", seat: { x: 22, y: 3.48, z: 28, propId: "c1" } },
    { type: "elevator/call", floor: 2 }
  ]) {
    const traveller = makeState("guest");
    fillWorld(traveller);
    dispatch(traveller, occupy);
    dispatch(traveller, { type: "world/switch", worldId: "home-alice", meta: homeMeta });
    const freshHome = makeState("guest", { worldId: "home-alice", worldMeta: homeMeta });
    assert.deepEqual(worldPart(traveller), worldPart(freshHome), `After ${occupy.type}`);
    assert.deepEqual([traveller.player.x, traveller.player.y, traveller.player.z], [0, 3, 7]);
    assert.deepEqual(getWorldQuery(traveller.world).bounds, clientLayout.getWorldBounds("home-alice"));

    dispatch(traveller, { type: "world/init", worldId: "main", diff: { add: [["30,3,40", "brick"]], del: [] } });
    assert.equal(traveller.world.diffMap.size, 0, "A late snapshot of the previous world is ignored");

    dispatch(traveller, { type: "world/switch", worldId: "main" });
    assert.deepEqual(worldPart(traveller), worldPart(makeState("guest")));
    assert.deepEqual([traveller.player.x, traveller.player.y, traveller.player.z], [0, 3, 16.5]);
  }
});

test("YHIH core: data/core modules stay pure, layered and acyclic, and the state is cloneable", () => {
  const SRC = "your-home-is-here/src";
  const files = ["data", "core"].flatMap((layer) => listJsFilesRecursive(`${SRC}/${layer}`));
  for (const name of ["data/constants", "data/world-layout", "core/world-data", "core/permissions", "core/physics", "core/state"]) {
    assert.ok(files.includes(`${SRC}/${name}.js`), `${name}.js is missing`);
  }

  const importsOf = new Map();
  for (const file of files) {
    const source = readRepoFile(file);
    for (const token of [/\bwindow\b/, /\bdocument\b/, /\bTHREE\b/, /\?v=/, /polar2251/, /\bDate\.now\b/, /\bMath\.random\b/, /\bimport\s*\(/]) {
      assert.doesNotMatch(source, token, file);
    }
    const specifiers = [...source.matchAll(/^(?:import|export)\b[^;"]*?(?:\bfrom\s*)?"([^"]+)";/gm)].map((m) => m[1]);
    assert.equal(specifiers.length, (source.match(/^import\b/gm) || []).length, `${file}: every import is recognised`);
    const targets = specifiers.map((specifier) => {
      assert.match(specifier, /^\.{1,2}\/.+\.js$/, `${file}: ${specifier}`);
      return path.posix.join(path.posix.dirname(file), specifier);
    });
    const allowedLayers = file.startsWith(`${SRC}/data/`) ? ["data"] : ["data", "core"];
    for (const target of targets) {
      assert.ok(files.includes(target), `${file} imports unknown module ${target}`);
      assert.ok(allowedLayers.some((layer) => target.startsWith(`${SRC}/${layer}/`)), `${file} must not import ${target}`);
    }
    importsOf.set(file, targets);
  }
  assert.ok([...importsOf.values()].flat().length > 0);
  const finished = new Set();
  const visit = (file, trail) => {
    assert.ok(!trail.includes(file), `Import cycle: ${[...trail, file].join(" -> ")}`);
    if (finished.has(file)) return;
    importsOf.get(file).forEach((target) => visit(target, [...trail, file]));
    finished.add(file);
  };
  files.forEach((file) => visit(file, []));

  const state = makeState("guest");
  placeInField(state);
  putProp(state, "t1", "tv", 20, 3, 28, { meta: { text: "hello" } });
  dispatch(state, { type: "prop/spawn", typeId: "desk" });
  tick(state, FORWARD, 20);
  const copy = structuredClone(state);
  assert.deepEqual(copy, state);
  tick(state, { forward: 1, jump: true }, 30);
  assert.notDeepEqual(copy.player, state.player);
  tick(copy, { forward: 1, jump: true }, 30);
  assert.deepEqual(copy, state, "A clone continues exactly like the original");
  assert.throws(() => dispatch(state, { type: "no/such-action" }), /Unknown action type/);
});

test("YHIH core: client world layout matches workers/shared/world-layout.js", () => {
  const workerFunctions = [];
  for (const [name, value] of Object.entries(workerLayout)) {
    assert.ok(name in clientLayout, `${name} is missing in the client copy`);
    if (typeof value === "function") workerFunctions.push(name);
    else if (name !== "ROOMS_META") assert.deepEqual(clientLayout[name], value, name);
  }
  // The client adds doorZ for rendering; everything else about a room is shared.
  assert.deepEqual(clientLayout.ROOMS_META.map(({ doorZ: _doorZ, ...room }) => room), workerLayout.ROOMS_META);

  const cellFunctions = [
    "isPublicSpaceBuffer", "findRoomEditAt", "findRoomInteriorAt", "isRooftopTerrace", "isLabBuildingZone", "blockZoneOf"
  ];
  assert.deepEqual([...cellFunctions, "sanitizeWorldId"].sort(), workerFunctions.sort(), "Every shared function is compared");
  const comparable = (result) => (result && typeof result === "object" ? result.id : result);
  for (const name of cellFunctions) {
    const fromClient = clientLayout[name];
    const fromWorker = workerLayout[name];
    const mismatches = [];
    for (let x = -66; x <= 65; x++) {
      for (let z = -66; z <= 65; z++) {
        for (let y = -9; y <= 33; y++) {
          for (const half of [0, 0.5]) {
            const at = [x + half, y + half, z + half];
            if (comparable(fromClient(...at)) !== comparable(fromWorker(...at))) mismatches.push(at);
          }
        }
      }
    }
    assert.deepEqual(mismatches.slice(0, 5), [], name);
  }
  for (const raw of [undefined, null, "", "main", "MAIN-311", "home-", "home-alice", " Home-Al!ce ", "elsewhere", `home-${"a".repeat(60)}`]) {
    assert.equal(clientLayout.sanitizeWorldId(raw), workerLayout.sanitizeWorldId(raw), String(raw));
  }
});

// ---------------------------------------------------------------------------
// Whole client: 22 modules, network, UI and input
// ---------------------------------------------------------------------------

test("YHIH client: all 22 modules are layered, acyclic and free of hard-coded services", () => {
  const SRC = "your-home-is-here/src";
  const files = listJsFilesRecursive(SRC);
  assert.deepEqual(files.map((file) => file.slice(SRC.length + 1)), [
    "core/permissions.js", "core/physics.js", "core/state.js", "core/world-data.js",
    "data/constants.js", "data/world-layout.js",
    "engine.js", "index.js",
    "input/controls.js", "input/interactions.js",
    "net/client.js", "net/sync.js",
    "render/campus.js", "render/chunks.js", "render/effects.js", "render/entities.js",
    "render/environment.js", "render/materials.js", "render/scene.js",
    "ui/auth-ui.js", "ui/hud.js", "ui/modals.js"
  ]);

  const layerOf = (file) => file.slice(SRC.length + 1).split("/")[0];
  const pureLayers = ["data", "core"];
  const allowed = {
    "data": ["data"],
    "core": pureLayers,
    "engine.js": [],
    "render": [...pureLayers, "engine.js", "render"],
    "input": pureLayers,
    "net": pureLayers,
    "ui": pureLayers,
    "index.js": [...pureLayers, "engine.js", "render", "input", "net", "ui"]
  };
  const forbidden = [
    /\?v=/, /polar2251/, /workers\.dev/, /pages\.dev/, /\bimport\s*\(/, /DILAB_CONFIG\s*=/,
    /ALLOWED_HUIYEOL_KEYS/, /_preferDesktopAA/, /findRoomXZFloor/, /getNaturalTreeBlockAt/, /healSavedBuildingDiff/
  ];
  const importsOf = new Map();
  for (const file of files) {
    const source = readRepoFile(file);
    for (const token of forbidden) assert.doesNotMatch(source, token, file);
    const specifiers = [...source.matchAll(/^(?:import|export)\b[^;"]*?(?:\bfrom\s*)?"([^"]+)";/gm)].map((m) => m[1]);
    assert.equal(specifiers.length, (source.match(/^import\b/gm) || []).length, `${file}: every import is recognised`);
    const targets = specifiers.map((specifier) => path.posix.join(path.posix.dirname(file), specifier));
    for (const target of targets) {
      assert.ok(files.includes(target), `${file} imports unknown module ${target}`);
      assert.ok(allowed[layerOf(file)].includes(layerOf(target)), `${file} must not import ${target}`);
    }
    importsOf.set(file, targets);
  }

  const finished = new Set();
  const visit = (file, trail) => {
    assert.ok(!trail.includes(file), `Import cycle: ${[...trail, file].join(" -> ")}`);
    if (finished.has(file)) return;
    importsOf.get(file).forEach((target) => visit(target, [...trail, file]));
    finished.add(file);
  };
  visit(`${SRC}/index.js`, []);
  assert.deepEqual([...finished].sort(), files, "index.js reaches every module");
});

test("YHIH client: every named import exists in the module it comes from", () => {
  const SRC = "your-home-is-here/src";
  const splitNames = (list) => list.split(",").map((name) => name.trim()).filter(Boolean);
  const exportsOf = (file) => {
    const block = readRepoFile(file).match(/^export \{([^}]*)\};/m);
    assert.ok(block, `${file} ends with an export list`);
    return splitNames(block[1]).map((name) => name.split(/\s+as\s+/).at(-1));
  };
  let checked = 0;
  for (const file of listJsFilesRecursive(SRC)) {
    for (const [, names, specifier] of readRepoFile(file).matchAll(/^import \{([^}]*)\} from "([^"]+)";/gm)) {
      const target = path.posix.join(path.posix.dirname(file), specifier);
      const available = exportsOf(target);
      for (const name of splitNames(names)) {
        assert.ok(available.includes(name.split(/\s+as\s+/)[0]), `${file}: ${target} has no export ${name}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 100);
});

// Replaces browser globals for one test and puts the originals back afterwards.
function stubGlobals(t, stubs) {
  for (const [name, value] of Object.entries(stubs)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
}

function createStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => { items.set(key, String(value)); },
    removeItem: (key) => { items.delete(key); }
  };
}

// The part of a DOM element that the UI modules use.
function createFakeElement(tagName = "div") {
  const classes = new Set();
  const listeners = [];
  let text = "";
  const el = {
    tagName: tagName.toUpperCase(),
    children: [],
    style: {},
    value: "",
    disabled: false,
    classList: {
      add: (name) => { classes.add(name); },
      remove: (name) => { classes.delete(name); },
      contains: (name) => classes.has(name),
      toggle: (name, force = !classes.has(name)) => { classes[force ? "add" : "delete"](name); }
    },
    get textContent() { return text + el.children.map((child) => child.textContent).join(""); },
    set textContent(value) {
      el.children = [];
      text = String(value);
    },
    set innerHTML(value) { el.textContent = value; },
    appendChild: (child) => { el.children.push(child); },
    setAttribute() {},
    removeAttribute() {},
    focus() {},
    blur() {},
    addEventListener: (type, handler) => { listeners.push({ type, handler }); },
    fire: (type) => Promise.all(
      listeners.filter((l) => l.type === type).map((l) => l.handler({ target: el, stopPropagation() {}, preventDefault() {} }))
    )
  };
  return el;
}

// Every id resolves to an element; windows and overlays start closed, as in index.html.
function createFakeDocument() {
  const byId = new Map();
  return {
    createElement: createFakeElement,
    getElementById(id) {
      if (!byId.has(id)) {
        const el = createFakeElement();
        if (/-(modal|overlay|card)$/.test(id)) el.classList.add("hidden");
        byId.set(id, el);
      }
      return byId.get(id);
    }
  };
}

const jsonResponse = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

test("YHIH net: service origins come from the config and the action transport settles every request", async (t) => {
  const config = { yhihApiOrigin: "https://mp.example/", oauthApiOrigin: "https://oauth.example/" };
  const origins = resolveOrigins(config, { hostname: "lab.example", search: "" });
  assert.equal(origins.mpWorkerOrigin, "https://mp.example");
  assert.equal(origins.mpWsOrigin, "wss://mp.example");
  assert.equal(origins.githubOAuthRelay, "https://oauth.example");
  assert.equal(origins.useWsMultiplayer, true);
  assert.equal(resolveOrigins(config, { hostname: "localhost", search: "" }).useWsMultiplayer, false);
  assert.equal(resolveOrigins(config, { hostname: "localhost", search: "?mp=ws" }).useWsMultiplayer, true);
  assert.equal(resolveOrigins(undefined, { hostname: "lab.example", search: "" }).mpWorkerOrigin, "");

  assert.equal(
    buildWsUrl({ wsOrigin: "wss://mp.example/", clientId: "c 1", worldId: "home-alice", ticket: "a&b" }),
    "wss://mp.example/ws?cid=c%201&world=home-alice&gt=a%26b&imgRef=1"
  );
  assert.equal(buildWsUrl({ wsOrigin: "wss://mp.example", ticket: "" }), "");

  const posted = [];
  stubGlobals(t, {
    WebSocket: { OPEN: 1 },
    fetch: async (url, init) => {
      posted.push({ url, init });
      return jsonResponse({ ok: true });
    }
  });
  const sent = [];
  let socket = { readyState: 1, send: (data) => sent.push(JSON.parse(data)) };
  const transport = createActionTransport({
    getClientId: () => "me",
    useWsMultiplayer: true,
    getWs: () => socket,
    getWsAuthTicket: () => "ticket",
    mpWorkerOrigin: "https://mp.example",
    getWorldId: () => "main"
  });

  const answered = transport.postAction({ action: "block" });
  assert.equal(transport.handleAckMessage({ type: "ack", reqId: sent[0].reqId, ok: false, status: 403, data: { error: "no" } }), true);
  const refusal = await answered;
  assert.deepEqual([refusal.ok, refusal.status, await refusal.json()], [false, 403, { error: "no" }]);

  assert.equal((await transport.postAction({ action: "move", x: 1 })).ok, true);
  assert.equal(transport.getPendingCount(), 0, "Pose packets do not wait for an ack");
  const dropped = transport.postAction({ action: "chat", text: "hi" });
  transport.clearPending("월드 전환");
  assert.equal((await dropped).status, 503);

  socket = null;
  assert.equal(await transport.postAction({ action: "move", x: 2 }), null, "Pose packets never use HTTP");
  assert.equal((await transport.postAction({ action: "chat", text: "hi" })).ok, true);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].url, "https://mp.example/api/action?world=main");
  assert.equal(posted[0].init.headers["X-YHIH-Ticket"], "ticket");
});

test("YHIH net: one login per token opens one socket, and an old world's socket is ignored", async (t) => {
  const requests = [];
  const sockets = [];
  class FakeWebSocket {
    static OPEN = 1;
    constructor(url) {
      this.url = url;
      this.readyState = 1;
      this.sent = [];
      sockets.push(this);
    }
    send(data) { this.sent.push(data); }
    close() { this.readyState = 3; }
  }
  const localStorage = createStorage();
  stubGlobals(t, {
    localStorage,
    window: {
      location: { hostname: "lab.example", search: "", origin: "https://lab.example" },
      DILAB_CONFIG: { yhihApiOrigin: "https://mp.example", oauthApiOrigin: "https://oauth.example" },
      localStorage,
      sessionStorage: createStorage(),
      addEventListener() {}
    },
    BroadcastChannel: undefined,
    WebSocket: FakeWebSocket,
    fetch: async (url) => {
      requests.push(url);
      if (url.endsWith("/user")) return jsonResponse({ login: "alice", name: "Alice" });
      return jsonResponse({ ok: true, ticket: "t1", isAdmin: false });
    }
  });
  const state = createYhihState({ clientId: "me" });
  const messages = [];
  const net = createNetClient({
    clientId: "me",
    signal: new AbortController().signal,
    timers: { after: () => 1, every: () => 1, cancel() {} },
    getState: () => state,
    dispatch: (action) => { dispatch(state, action); },
    onMessage: (msg) => messages.push(msg),
    onStatusChange() {},
    onIdentityChange() {},
    onLoggedIn() {},
    onSessionLost() {},
    showToast() {},
    setGoogleStatus() {}
  });

  // The popup message, the storage event and the poll can report the same login at once.
  const logins = await Promise.all([1, 2, 3].map(() => net.authenticateGitHubToken("tok")));
  assert.deepEqual(logins, [true, true, true]);
  assert.equal(await net.authenticateGitHubToken("tok"), true);
  assert.deepEqual(requests, ["https://api.github.com/user", "https://mp.example/api/ws-ticket"]);
  assert.equal(sockets.length, 1);
  assert.equal(state.authState.ghLogin, "alice");
  assert.equal(state.authState.isGuest, false);
  assert.equal(net.hasVerifiedAccess(), true);

  const [mainSocket] = sockets;
  mainSocket.onmessage({ data: JSON.stringify({ type: "init" }) });
  assert.equal(net.isConnected(), true);
  assert.equal(messages.length, 1);

  dispatch(state, { type: "world/switch", worldId: "home-alice" });
  net.reconnectForWorld();
  assert.equal(mainSocket.readyState, 3);
  assert.equal(sockets.length, 2);
  assert.match(sockets[1].url, /world=home-alice&gt=t1/);
  mainSocket.onmessage({ data: JSON.stringify({ type: "init" }) });
  mainSocket.onclose({ code: 1000 });
  assert.equal(messages.length, 1, "A late message of the previous world is dropped");
  assert.equal(sockets.length, 2);

  net.dispose();
  assert.deepEqual(JSON.parse(sockets[1].sent.at(-1)), { cid: "me", action: "leave" });
  assert.equal(sockets[1].readyState, 3);
});

test("YHIH auth UI: only the latest visitor-log request fills the list, and the roster size is counted", async (t) => {
  stubGlobals(t, {
    document: createFakeDocument(),
    window: {
      YHIHCore: {
        OFFICIAL_LAB_ROSTER: [{ nameKo: "가", nameEn: "A" }, { nameKo: "나", nameEn: "B" }],
        memberLinkCache: { byMember: { "나": "bob" } },
        getLinkedMemberName: () => ""
      }
    }
  });
  const pending = [];
  const ctx = {
    authState: makeState("admin").authState,
    visitorLogsBody: createFakeElement(),
    visitorLogsSummary: createFakeElement(),
    readToken: () => "tok",
    fetchLogs: () => new Promise((resolve) => { pending.push(resolve); }),
    postLogAction: async () => jsonResponse({ ok: true }),
    showToast() {}
  };
  const logsWith = (name) => jsonResponse({ ok: true, totalVisitors: 1, totalVisits: 1, logs: [{ id: 1, name, email: "v@example.org" }] });
  const loads = [loadAdminVisitorLogs(ctx), loadAdminVisitorLogs(ctx)];
  pending[1](logsWith("newer"));
  pending[0](logsWith("older"));
  await Promise.all(loads);
  assert.equal(ctx.visitorLogsBody.children.length, 1);
  assert.match(ctx.visitorLogsBody.textContent, /newer/);
  assert.doesNotMatch(ctx.visitorLogsBody.textContent, /older/);

  await loadAdminVisitorLogs({ ...ctx, authState: makeState("alice").authState });
  assert.equal(pending.length, 2, "Members cannot request the visitor log");

  const memberLinkSelect = createFakeElement("select");
  renderMemberLinkBox({
    authState: makeState("alice").authState,
    memberLinkBox: createFakeElement(),
    memberLinkSelect
  });
  assert.match(memberLinkSelect.children[0].textContent, /2명/);
  assert.deepEqual(memberLinkSelect.children.map((opt) => opt.disabled), [false, false, true]);
});

test("YHIH modals: the display editor follows its prop by id, and a reset needs the typed confirmation", async (t) => {
  const document = createFakeDocument();
  const byId = document.getElementById;
  let typed = null;
  const localStorage = createStorage();
  stubGlobals(t, {
    document,
    localStorage,
    window: { prompt: () => typed, YHIHProps: { isAllowedScreenImageUrl: () => true } }
  });
  const state = makeHome("alice");
  const toasts = [];
  const posted = [];
  const modals = createModals({
    signal: new AbortController().signal,
    timers: { after: () => 1, cancel() {} },
    getState: () => state,
    dispatch: (action) => { toasts.push(...toastsOf(dispatch(state, action).effects)); },
    postAction: async (payload) => {
      posted.push(payload);
      return jsonResponse({ ok: true });
    },
    showToast: (text) => toasts.push(text),
    isPlaying: () => true,
    isConnected: () => true,
    OFFLINE_DEV_PREVIEW: false,
    MP_WORKER_ORIGIN: "",
    getTicket: () => "",
    releasePointer() {},
    relockPointerIfPlaying() {},
    closeMenus() {},
    getDisplayImage: () => "",
    switchWorld() {},
    getMyPersonalWorldId: () => "home-alice"
  });

  const tv = { id: "t1", typeId: "tv", x: 5, y: 3, z: 5, rotY: 0, ownerKey: "alice", meta: { screenText: "first" } };
  putProp(state, "t1", "tv", 5, 3, 5, { ownerKey: "alice", meta: tv.meta });
  putProp(state, "d1", "desk", 8, 3, 8);
  modals.openSamtanModal("d1");
  assert.equal(modals.isSamtanModalOpen(), false, "A desk has no screen");
  modals.openSamtanModal("t1");
  assert.equal(modals.isSamtanModalOpen(), true);
  assert.equal(byId("samtan-input-text").value, "first");

  // A reconnect rebuilds the prop list while the window is open.
  const before = getPropById(state, "t1");
  dispatch(state, { type: "world/init", props: [tv] });
  assert.notEqual(getPropById(state, "t1"), before);
  modals.syncDisplayModal();
  assert.equal(modals.isSamtanModalOpen(), true);
  byId("samtan-input-text").value = "second";
  await byId("btn-samtan-save").fire("click");
  assert.equal(getPropById(state, "t1").meta.screenText, "second", "Saving reaches the live prop");
  assert.equal(modals.isSamtanModalOpen(), false);

  modals.openSamtanModal("t1");
  dispatch(state, { type: "prop/remoteRemove", id: "t1", cid: "someone" });
  modals.syncDisplayModal();
  assert.equal(modals.isSamtanModalOpen(), false, "The window closes with its prop");

  modals.maybeShowPatchNotes();
  assert.equal(modals.isAnyModalOpen(), true);
  assert.equal(modals.closeTopModal(), true);
  assert.equal(modals.closeTopModal(), false);
  modals.maybeShowPatchNotes();
  assert.equal(modals.isAnyModalOpen(), false, "Seen notes stay closed");

  const reset = byId("btn-portal-reset-mine");
  for (const answer of [null, "", "home-bob"]) {
    typed = answer;
    await reset.fire("click");
  }
  assert.deepEqual(posted, []);
  typed = "초기화";
  await reset.fire("click");
  assert.deepEqual(posted.map((p) => p.action), ["reset"]);
});

test("YHIH interactions: a held button never repeats a refusal, and personal worlds have no elevator", () => {
  const setup = (state, hit, elevatorButton = null) => {
    const log = { toasts: [], actions: [] };
    let isActive = true;
    const interactions = createInteractions({
      getState: () => state,
      dispatch: (action) => {
        log.actions.push(action);
        dispatch(state, action);
      },
      showToast: (text) => log.toasts.push(text),
      playSfx() {},
      isActive: () => isActive,
      aim: { getAim: () => ({ hit, prop: null, seat: null }), castRay: () => hit, pickElevatorButton: () => elevatorButton },
      entities: { cancelHoldDelete() {} },
      effects: { tryUseHeldTool: () => false, tryAttackRemotePlayer: () => false },
      campus: { setElevatorDoorState() {} },
      dialogs: {},
      setBreakProgress() {},
      setHoldProgress() {},
      renderPropActionBar() {},
      selectInventoryBlock() {}
    });
    const hold = (frames) => {
      for (let i = 1; i <= frames; i++) interactions.update(performance.now() + i * 1000);
    };
    const countOf = (type) => log.actions.filter((a) => a.type === type).length;
    return { interactions, log, hold, countOf, setActive: (value) => { isActive = value; } };
  };

  const guest = makeState("guest");
  const floorOf311 = hitTopOf(0, 2, 0);
  assert.equal(canEditAt(guest, 0, 2, 0, "del").ok, false);
  const refused = setup(guest, floorOf311);
  refused.interactions.primaryAction();
  refused.hold(20);
  assert.equal(refused.log.toasts.length, 1, "One explanation per press");
  assert.equal(refused.countOf("block/mine"), 0);
  refused.interactions.stopMining();
  refused.interactions.primaryAction();
  assert.equal(refused.log.toasts.length, 2, "A new press explains again");

  // The ray keeps reporting the block, as it does when the server puts a mined block back.
  const makeBuilder = () => {
    const state = makeState("alice");
    placeInField(state);
    return state;
  };
  const allowed = setup(makeBuilder(), FIELD_CELL_HIT);
  allowed.interactions.primaryAction();
  allowed.hold(20);
  assert.equal(allowed.countOf("block/mine"), 1);

  const interrupted = setup(makeBuilder(), FIELD_CELL_HIT);
  interrupted.interactions.primaryAction();
  interrupted.setActive(false);
  interrupted.hold(1);
  interrupted.setActive(true);
  interrupted.hold(5);
  assert.equal(interrupted.countOf("block/mine"), 0, "Losing the input releases the held button");

  const button = { action: { type: "floor", floor: 2 }, dist: 1 };
  const inMain = setup(makeState("alice"), null, button);
  inMain.interactions.primaryAction();
  assert.equal(inMain.countOf("elevator/call"), 1);
  const inHome = setup(makeHome("alice"), null, button);
  inHome.interactions.primaryAction();
  assert.equal(inHome.countOf("elevator/call"), 0);
});
