// Domain test suite: 311 Grand Prix pure simulation (src/games/race: data, track, core, draw-core, remote).
import test from "node:test";
import assert from "node:assert/strict";
import { readRepoFile } from "./helpers/repo_sources.mjs";
import { ARCADE, DRAW, FIXED_DT, MAX_SUBSTEPS } from "../../src/games/race/data.js";
import { createCircuit } from "../../src/games/race/track.js";
import {
  advance,
  computeRank,
  createArcadeState,
  createClock,
  dispatch,
  drainEvents,
  interpolateArcade,
  raceTime,
  tickArcade
} from "../../src/games/race/core.js";
import { createDrawState, finalizeDraw, isPhotoFinishRecord, tickDraw } from "../../src/games/race/draw-core.js";
import { applyRaceGrid, applyRemoteSnapshot, predictRemote } from "../../src/games/race/remote.js";

const circuit = createCircuit();
const L = circuit.length;
const WALL_LIMIT = 7.18;
const STRAIGHT = { steer: 0, brake: false, drift: false };

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || "value"}: expected ${expected} ± ${tol}, got ${actual}`);

function racingState({ start = {}, seed = 311, rocket = false, ...options } = {}) {
  const state = createArcadeState({ circuit, seed, ...options });
  dispatch(state, { type: "start", useAi: false, ...start });
  if (rocket) dispatch(state, { type: "countdown", remaining: 0.4, accelHeld: true });
  dispatch(state, { type: "countdown", remaining: 0 });
  assert.equal(state.phase, "racing");
  drainEvents(state);
  return state;
}

// Steers toward a point ahead (or behind when reversed); d is the lateral line to hold
function autopilot(state, { reverse = false, d = 0 } = {}) {
  const p = state.player;
  const aim = circuit.sample(p.s + (reverse ? -14 : 14));
  const want = Math.atan2(aim.x + aim.rx * d - p.x, aim.z + aim.rz * d - p.z);
  return { steer: Math.max(-1, Math.min(1, -2.5 * wrapAngle(want - p.heading))), brake: false, drift: false };
}

function ticks(state, count, input = STRAIGHT, remote = []) {
  for (let i = 0; i < count; i++) tickArcade(state, typeof input === "function" ? input(state) : input, remote);
}

// Starts a right drift, then counter-steers: full lock would scrub speed below the drift threshold after about 1.1 s
const holdDrift = (state) => ({ steer: state.player.driftDir === 0 ? 1 : -0.3, brake: false, drift: true });

function driveUntil(state, eventType, input = autopilot, maxTicks = 6000) {
  const seen = [];
  for (let i = 0; i < maxTicks; i++) {
    tickArcade(state, input(state));
    const events = drainEvents(state);
    seen.push(...events);
    if (events.some((e) => e.type === eventType)) return seen;
  }
  assert.fail(`"${eventType}" did not happen within ${maxTicks} ticks`);
}

function putPlayer(state, s, d) {
  const f = circuit.sample(s);
  Object.assign(state.player, { x: f.x + f.rx * d, z: f.z + f.rz * d, heading: f.heading });
  const at = circuit.project(state.player.x, state.player.z);
  Object.assign(state.player, { s: at.s, d: at.d, segIdx: at.segIdx });
}

// A busy scripted run: steering, drifting, braking, items, rivals and a remote kart, all keyed by tick number
function scriptedRun() {
  const state = racingState({ start: { useAi: true }, seed: 2027 });
  const remote = { id: "r1", contending: true, finished: false, finishSec: 0, dist: 0, x: 0, z: 0 };
  let n = 0;
  return {
    state,
    tick() {
      const input = autopilot(state, { d: 5 * Math.sin(n * 0.02) });
      input.drift = n % 240 > 150;
      input.brake = n % 500 > 480;
      if (n % 97 === 0) dispatch(state, { type: "use_item" });
      const f = circuit.sample(n * 0.44);
      remote.x = f.x;
      remote.z = f.z;
      remote.dist = n * 0.44;
      tickArcade(state, input, [remote]);
      n++;
    }
  };
}

test("race track: projection inverts sampling, frames are orthonormal, scratch objects are reused", () => {
  const out = {};
  for (let i = 0; i < 400; i++) {
    const s = (i / 400) * L;
    const f = circuit.sample(s);
    near(Math.hypot(f.tx, f.tz), 1, 1e-12, "tangent length");
    near(f.tx * f.rx + f.tz * f.rz, 0, 1e-12, "tangent·right");
    const hit = circuit.project(f.x, f.z, null, out);
    assert.equal(hit, out);
    const gap = Math.abs(hit.s - s);
    near(Math.min(gap, L - gap), 0, 1e-6, "arc length");
    near(hit.d, 0, 1e-6, "lateral offset");
  }
  const [behind, wrapped] = [circuit.sample(-5), circuit.sample(L - 5)];
  Object.keys(wrapped).forEach((key) => near(behind[key], wrapped[key], 1e-9, key));
});

// --- Blueprint #1–#3: time model ---

test("race core #1: 30/60/120 Hz frames give identical state after 20 s (1200 ticks)", () => {
  const results = [30, 60, 120].map((hz) => {
    const run = scriptedRun();
    const clock = createClock();
    let steps = 0;
    for (let i = 0; i < 20 * hz; i++) steps += advance(clock, 1 / hz, run.tick).steps;
    assert.equal(steps, 1200, `${hz} Hz tick count`);
    return run.state;
  });
  assert.ok(results[0].events.length > 5, "the script must exercise the rules");
  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(results[2], results[0]);
});

test("race core #2: 144 Hz and irregular frames match at equal tick numbers with 0 <= alpha < 1", () => {
  const trace = (nextFrame) => {
    const run = scriptedRun();
    const clock = createClock();
    const states = [];
    for (let i = 0; states.length < 600; i++) {
      const { alpha } = advance(clock, nextFrame(i), () => {
        run.tick();
        states.push(JSON.stringify(run.state));
      });
      assert.ok(alpha >= 0 && alpha < 1, `alpha ${alpha}`);
    }
    return states.slice(0, 600);
  };
  const steady = trace(() => 1 / 144);
  const irregular = trace((i) => [0.004, 0.031, 0.0167, 0.09, 0.001][i % 5]);
  for (let i = 0; i < 600; i++) assert.equal(irregular[i], steady[i], `tick ${i + 1}`);
});

test("race core #3: spikes are capped, a cleared clock owes nothing, GO overshoot is carried, rate scales tick count", () => {
  const noop = () => {};
  const clock = createClock();
  const spike = advance(clock, 5, noop);
  assert.equal(spike.steps, MAX_SUBSTEPS);
  assert.ok(spike.alpha < 1);
  clock.acc = 0;
  assert.deepEqual(advance(clock, 0, noop), { steps: 0, alpha: 0 });
  assert.equal(advance(clock, -1, noop).steps, 0, "a clock running backwards must not tick");

  // 40 ms past GO: two ticks now, the remaining 6.7 ms kept for the next frame
  const go = advance(clock, 0.04, noop);
  assert.equal(go.steps, 2);
  near(clock.acc, 0.04 - 2 * FIXED_DT, 1e-9, "carried time");

  const fast = createClock();
  let total = 0;
  for (let i = 0; i < 60; i++) total += advance(fast, 1 / 60, noop, DRAW.fastForwardRate).steps;
  assert.equal(total, 150);
});

test("race core: interpolation takes the short way round and grid resets have prev === curr", () => {
  const pose = (x, heading) => ({ x, z: 0, heading, driftAngle: 0, yaw: heading });
  const mid = interpolateArcade({ player: pose(0, 3.1), ai: [] }, { player: pose(2, -3.1), ai: [] }, 0.5);
  near(mid.player.x, 1, 1e-12);
  near(Math.abs(wrapAngle(mid.player.heading)), Math.PI, 1e-9, "heading through ±π");

  const state = racingState({ start: { useAi: true } });
  ticks(state, 60);
  assert.notDeepEqual(state.prev, state.curr);
  dispatch(state, { type: "snap" });
  assert.deepEqual(state.prev, state.curr);
  ticks(state, 1);
  dispatch(state, { type: "start", gridD: 2.6 });
  assert.deepEqual(state.prev, state.curr);
  near(state.curr.player.x, circuit.sample(0).x + circuit.sample(0).rx * 2.6, 1e-12, "grid x");
});

// --- Blueprint #4–#6: start boost and drift ---

test("race core #4: rocket start needs the last 0.85 s; 60 ticks later 28.0 vs 15.0 m/s", () => {
  const speedAfter = (state) => {
    ticks(state, 60);
    return state.player.speed;
  };
  near(speedAfter(racingState({ rocket: true })), 28, 0.05, "rocket start");
  near(speedAfter(racingState()), 15, 0.05, "normal start");

  const armed = (tuning, steps) => {
    const state = createArcadeState({ circuit, seed: 1, tuning });
    dispatch(state, { type: "start", useAi: false });
    steps.forEach(([remaining, accelHeld]) => dispatch(state, { type: "countdown", remaining, accelHeld }));
    return state.rocketArmed;
  };
  assert.equal(armed(ARCADE, [[1.2, true], [0.9, false], [0.5, false]]), false, "pressed too early");
  assert.equal(armed(ARCADE, [[1.2, true], [0.5, true]]), true, "current rule: holding is accepted");

  const freshOnly = { ...ARCADE, rocket: { ...ARCADE.rocket, freshPressOnly: true } };
  assert.equal(armed(freshOnly, [[1.2, true], [0.5, true]]), false, "fresh-press rule: holding is rejected");
  assert.equal(armed(freshOnly, [[1.2, false], [0.5, true]]), true, "fresh-press rule: new press");
});

test("race core #4b: countdown beeps 3-2-1 once each, then GO starts the race", () => {
  const state = createArcadeState({ circuit, seed: 1 });
  dispatch(state, { type: "start" });
  for (let i = 0; i <= 61; i++) dispatch(state, { type: "countdown", remaining: 3 - i * 0.05 });
  const events = drainEvents(state);
  assert.deepEqual(events.filter((e) => e.type === "countdown_tick").map((e) => e.count), [3, 2, 1]);
  assert.deepEqual(events.filter((e) => e.type === "go"), [{ type: "go", rocket: false }]);
  assert.throws(() => dispatch(state, { type: "typo" }), /unknown action/);
});

test("race core #5: two-stage mini-turbo by drift length", () => {
  const rewardAfter = (driftTicks) => {
    const state = racingState();
    ticks(state, 60, autopilot);
    ticks(state, driftTicks, holdDrift);
    ticks(state, 1);
    return state.player.miniTurboTimer;
  };
  assert.deepEqual([25, 26, 68, 70].map(rewardAfter), [0, 0.85, 0.85, 1.45]);
});

test("race core #6 (B5): a banana hit cancels the drift and never pays a mini-turbo", () => {
  const state = racingState();
  ticks(state, 60, autopilot);
  ticks(state, 72, holdDrift);
  assert.ok(state.player.driftTime >= 1.15, "charged to the top tier");
  dispatch(state, { type: "race_item", kind: "banana", s: state.player.s, d: state.player.d });
  drainEvents(state);
  ticks(state, 1, holdDrift);
  assert.equal(state.player.spinTimer, 1);
  assert.equal(state.player.driftDir, 0);
  for (let i = 0; i < 70; i++) {
    ticks(state, 1);
    assert.equal(state.player.miniTurboTimer, 0);
  }
  const types = drainEvents(state).map((e) => e.type);
  assert.ok(types.includes("banana_hit"));
  assert.ok(!types.includes("mini_turbo"));
});

// --- Blueprint #7–#8: collisions ---

test("race core #7: guardrails hold |d| <= 7.18 and turn the normal velocity inward", () => {
  for (const steer of [-1, 1]) {
    const state = racingState({ start: { useAi: true } });
    let hits = 0;
    for (let i = 0; i < 900; i++) {
      ticks(state, 1, { steer: i % 300 < 220 ? steer * 0.6 : 0, brake: false, drift: i % 90 > 45 });
      const p = state.player;
      assert.ok(Math.abs(p.d) <= WALL_LIMIT + 1e-9, `tick ${i}: d=${p.d}`);
      [p.x, p.z, p.vx, p.vz, p.heading, p.dist].forEach((v) => assert.ok(Number.isFinite(v)));
      if (drainEvents(state).some((e) => e.type === "wall_bump")) {
        hits++;
        const f = circuit.sample(p.s);
        assert.ok((p.vx * f.rx + p.vz * f.rz) * Math.sign(p.d) < 0, "bounces back onto the road");
      }
    }
    assert.ok(hits > 0, "the rail must actually be hit");
  }
});

test("race core #8: kart contact separates, pushes once per 0.22 s, and a shield softens it to 3.5", () => {
  const remoteBeside = (state) => {
    const f = circuit.sample(state.player.s);
    return { id: "r", contending: true, finished: false, finishSec: 0, dist: 0, x: state.player.x + f.rx, z: state.player.z + f.rz };
  };
  const pushOf = (shieldTimer) => {
    const alone = racingState();
    const hit = racingState();
    alone.player.shieldTimer = hit.player.shieldTimer = shieldTimer;
    const other = remoteBeside(hit);
    ticks(alone, 1);
    ticks(hit, 1, STRAIGHT, [other]);
    const gap = (s) => Math.hypot(s.player.x - other.x, s.player.z - other.z);
    assert.ok(gap(hit) > gap(alone), "overlap shrinks");
    return Math.hypot(hit.player.vx - alone.player.vx, hit.player.vz - alone.player.vz);
  };
  near(pushOf(0), 9.2, 1e-9, "remote push");
  near(pushOf(2), 3.5, 1e-9, "shielded push");

  const glued = racingState();
  let bumps = 0;
  for (let i = 0; i < 13; i++) {
    ticks(glued, 1, STRAIGHT, [remoteBeside(glued)]);
    bumps += drainEvents(glued).filter((e) => e.type === "kart_bump").length;
  }
  assert.equal(bumps, 1);

  const bystander = racingState();
  ticks(bystander, 1, STRAIGHT, [{ ...remoteBeside(bystander), contending: false }]);
  assert.equal(drainEvents(bystander).length, 0, "karts outside this race are ghosts");

  const rival = racingState({ start: { useAi: true, gridD: -3.2 } });
  ticks(rival, 1);
  const bump = drainEvents(rival).find((e) => e.type === "kart_bump");
  assert.equal(bump.kind, "ai");
  assert.ok(rival.ai[bump.index].vd < 0, "the rival on the left is knocked further left");
});

// --- Blueprint #9–#10: laps, finish, distance ---

test("race core #9: checkpoints gate laps and the finish fires once", () => {
  const cheat = racingState();
  putPlayer(cheat, L * 0.97, 0);
  ticks(cheat, 180, autopilot);
  assert.ok(cheat.player.s < L * 0.2, "crossed the line");
  assert.equal(cheat.player.lap, 1, "no lap without checkpoints");

  const state = racingState();
  const events = driveUntil(state, "finish");
  assert.deepEqual(events.filter((e) => e.type === "lap").map((e) => e.lap), [2]);
  const { finishSec } = state.player;
  assert.equal(finishSec, state.simTime);
  assert.equal(state.player.dist, 2 * L);
  ticks(state, 600, autopilot);
  assert.equal(drainEvents(state).filter((e) => e.type === "finish" || e.type === "lap").length, 0);
  assert.equal(state.player.finishSec, finishSec);
});

test("race core #9b (B7): online finishes use wall time when it is longer, offline ones never do", () => {
  const finishWith = (online, elapsed) => {
    const state = racingState({ start: { online } });
    driveUntil(state, "lap");
    dispatch(state, { type: "wall_clock", elapsed });
    driveUntil(state, "finish");
    return state;
  };
  assert.equal(finishWith(true, 300).player.finishSec, 300);
  const honest = finishWith(true, 1);
  assert.equal(honest.player.finishSec, honest.simTime);
  const offline = finishWith(false, 300);
  assert.equal(offline.player.finishSec, offline.simTime);
});

test("race core #9c (B9): rivals finishing after the player get their own later times", () => {
  const state = racingState({ start: { useAi: true } });
  // Three rivals slow enough to be behind the player whatever the seed does
  state.ai.slice(2).forEach((ai, i) => {
    ai.baseSpeed = 17 + i;
  });
  const finishes = [];
  let playerSec = 0;
  for (let i = 0; i < 6000 && finishes.length < 5; i++) {
    tickArcade(state, autopilot(state));
    drainEvents(state).forEach((e) => {
      if (e.type === "finish") playerSec = e.finishSec;
      if (e.type === "ai_finish") {
        assert.equal(e.finishSec, raceTime(state));
        finishes.push({ sec: e.finishSec, afterPlayer: state.player.finished });
      }
    });
  }
  assert.equal(finishes.length, 5);
  const later = finishes.filter((f) => f.afterPlayer && f.sec !== playerSec);
  assert.ok(later.length >= 2, "the scenario needs rivals behind the player");
  later.forEach((f) => assert.ok(f.sec > playerSec));
  assert.ok(new Set(later.map((f) => f.sec)).size > 1, "times are not all frozen at the player's finish");
  assert.equal(computeRank(state).rank, 1 + finishes.filter((f) => f.sec < playerSec).length);
});

test("race core #10 (B4): reversing over the line on lap 2 never adds distance or rank", () => {
  const state = racingState();
  driveUntil(state, "lap");
  ticks(state, 5, autopilot);
  const p = state.player;
  const before = p.dist;
  near(before, L + p.s, 0.5, "distance just after the line");
  // One rival just ahead in the standings, too far away to touch the player
  state.ai[0].active = true;
  state.ai[0].dist = before + 30;
  p.heading += Math.PI;
  p.vx = 0;
  p.vz = 0;

  let last = before;
  for (let i = 0; i < 150; i++) {
    ticks(state, 1, (s) => autopilot(s, { reverse: true }));
    assert.ok(p.dist <= last + 1e-6, `tick ${i}: distance rose from ${last} to ${p.dist}`);
    assert.ok(last - p.dist < 2, "distance changes continuously");
    last = p.dist;
    assert.equal(computeRank(state).rank, 2);
  }
  assert.ok(p.s > L * 0.75, "the line was crossed backwards");
  assert.equal(p.wrongWay, true);
  assert.equal(p.lap, 2);

  // Turning round and crossing again must not count as a completed lap
  p.heading += Math.PI;
  p.vx = 0;
  p.vz = 0;
  ticks(state, 240, autopilot);
  assert.ok(p.s < L * 0.25);
  assert.equal(p.lap, 2);
});

// --- Items ---

test("race core: item boxes and bananas run on ticks; a shield absorbs one banana", () => {
  const state = racingState();
  const box = state.itemBoxes[1];
  putPlayer(state, box.s, box.d);
  ticks(state, 1);
  assert.ok(["nitro", "banana", "shield"].includes(state.player.heldItem));
  assert.ok(box.cooldown > 4.9);
  putPlayer(state, box.s + 20, 0);
  ticks(state, 298, { ...STRAIGHT, brake: true });
  assert.ok(box.cooldown > 0);
  ticks(state, 3, { ...STRAIGHT, brake: true });
  assert.equal(box.cooldown, 0);

  state.player.heldItem = "banana";
  drainEvents(state);
  dispatch(state, { type: "use_item" });
  assert.equal(state.player.heldItem, "");
  assert.equal(state.bananas.length, 1);
  assert.equal(drainEvents(state)[0].type, "banana_drop");
  ticks(state, 16 * 60 - 2, { ...STRAIGHT, brake: true });
  assert.equal(state.bananas.length, 1);
  ticks(state, 4, { ...STRAIGHT, brake: true });
  assert.equal(state.bananas.length, 0);

  state.player.heldItem = "shield";
  dispatch(state, { type: "use_item" });
  dispatch(state, { type: "race_item", kind: "banana", s: state.player.s, d: state.player.d });
  drainEvents(state);
  ticks(state, 1);
  assert.equal(state.player.spinTimer, 0);
  assert.equal(state.player.shieldTimer, 0);
  assert.equal(drainEvents(state).find((e) => e.type === "banana_hit").blocked, true);
});

test("race core (B10): a peer's banana_hit removes the matching banana only", () => {
  const state = racingState();
  dispatch(state, { type: "race_item", kind: "banana", s: 100.123, d: 2.456 });
  dispatch(state, { type: "race_item", kind: "banana", s: 101, d: -2 });
  dispatch(state, { type: "race_item", kind: "banana_hit", s: 100.12, d: 2.46 });
  assert.deepEqual(state.bananas.map((b) => b.d), [-2]);
  dispatch(state, { type: "race_item", kind: "banana_hit", s: 100.12, d: 2.46 });
  dispatch(state, { type: "race_item", kind: "banana_hit", s: undefined, d: -2 });
  dispatch(state, { type: "race_item", kind: "boost", s: 101, d: -2 });
  assert.equal(state.bananas.length, 1);
  assert.equal(state.player.spinTimer, 0);
});

// --- Blueprint #11–#12: remote karts ---

const startFrame = circuit.sample(0);
const live = { localCid: "me", startFrame, source: "state" };
const lobby = { ...live, source: "lobby" };
const cruising = (x, extra = {}) => ({ cid: "a", name: "가", x, y: x, z: 50, yaw: 1, speed: 28, state: "racing", ...extra });

test("race remote #11: malformed coordinates never move a kart; new karts fall back to the start line", () => {
  const map = new Map();
  assert.equal(applyRemoteSnapshot(map, { cid: "me", x: 1, z: 1 }, 0, live), null);
  assert.equal(applyRemoteSnapshot(map, null, 0, live), null);
  const entry = applyRemoteSnapshot(map, cruising(40), 0, live);
  const before = { x: entry.x, z: entry.z, yaw: entry.yaw, vx: entry.vx, vz: entry.vz, dist: entry.dist };
  const bad = [
    { x: NaN, z: 9 },
    { x: "", z: "" },
    { x: null, z: null },
    { x: 77 },
    { z: 77 },
    { x: 0, z: 0 },
    { x: Infinity, z: 9 }
  ];
  bad.forEach((coords, i) => {
    applyRemoteSnapshot(map, { cid: "a", y: 999, yaw: 2, state: "racing", ...coords }, 66 * (i + 1), live);
    const { x, z, yaw, vx, vz, dist } = entry;
    assert.deepEqual({ x, z, yaw, vx, vz, dist }, before, JSON.stringify(coords));

    const fresh = applyRemoteSnapshot(map, { cid: `new${i}`, ...coords }, 0, live);
    assert.deepEqual([fresh.x, fresh.z, fresh.yaw], [startFrame.x, startFrame.z, startFrame.heading]);
  });
  assert.equal(entry.name, "가", "a record without a name keeps the known one");
});

test("race remote #12 (B6): prediction is capped, teleports zero velocity, re-sent records change metadata only", () => {
  const map = new Map();
  let entry = null;
  for (let i = 0; i <= 10; i++) entry = applyRemoteSnapshot(map, cruising(10 + i * 1.4), i * 50, live);
  near(entry.vx, 28, 0.01, "estimated speed");
  near(entry.distRate, 28, 0.01, "estimated progress rate");

  const lead = (nowMs, rttMs) => (predictRemote(entry, nowMs, rttMs).x - entry.x) / entry.vx;
  near(lead(550, 40), 0.09, 1e-9, "age + rtt");
  near(lead(500, null), 0.06, 1e-9, "default latency");
  near(lead(500, 900), 0.15, 1e-9, "latency cap");
  near(lead(60000, 40), 0.25, 1e-9, "total cap");

  const kinematics = () => ({ x: entry.x, z: entry.z, vx: entry.vx, vz: entry.vz, dist: entry.dist, rate: entry.distRate, rxAt: entry.rxAt });
  const before = kinematics();
  applyRemoteSnapshot(map, cruising(12, { name: "나", vehicle: "toilet" }), 520, lobby);
  assert.deepEqual(kinematics(), before, "stale lobby coordinates are ignored");
  assert.deepEqual([entry.name, entry.vehicle], ["나", "toilet"]);
  applyRemoteSnapshot(map, cruising(24, { vehicle: "scooter" }), 530, live);
  assert.deepEqual(kinematics(), before, "race_state re-sent by a kart change is ignored");
  assert.equal(entry.vehicle, "scooter");

  applyRemoteSnapshot(map, cruising(200), 550, live);
  assert.deepEqual([entry.x, entry.vx, entry.vz, entry.distRate], [200, 0, 0, 0]);

  applyRemoteSnapshot(map, { cid: "a", state: "finished", finishMs: 45678 }, 600, lobby);
  assert.deepEqual([entry.finished, entry.finishSec], [true, 45.678]);
  assert.equal(predictRemote(entry, 60000, 40).x, 200, "finished karts are not extrapolated");
});

test("race remote: the grid is symmetric, excludes outsiders and feeds ranking", () => {
  const map = new Map();
  ["a", "b", "late"].forEach((cid) => applyRemoteSnapshot(map, { cid, name: cid, state: "lobby" }, 0, lobby));
  const grid = [{ cid: "a", gridIdx: 0 }, { cid: "me", gridIdx: 1 }, { cid: "b", gridIdx: 2, vehicle: "toilet" }];

  const untouched = structuredClone(map.get("a"));
  assert.equal(applyRaceGrid(map, [grid[0], grid[2]], live).joined, false);
  assert.deepEqual(map.get("a"), untouched, "a race without us changes nothing");

  assert.deepEqual(applyRaceGrid(map, grid, live), { joined: true, localD: 0, humanCount: 3 });
  near(circuit.project(map.get("a").x, map.get("a").z).d, -2.6, 0.01, "left slot");
  near(circuit.project(map.get("b").x, map.get("b").z).d, 2.6, 0.01, "right slot");
  assert.equal(map.get("b").vehicle, "toilet");

  const wide = Array.from({ length: 12 }, (_, gridIdx) => ({ cid: gridIdx === 11 ? "me" : `p${gridIdx}`, gridIdx }));
  assert.ok(applyRaceGrid(new Map(), wide, live).localD < WALL_LIMIT, "a full grid fits between the rails");

  applyRemoteSnapshot(map, { cid: "a", x: 5, z: 5, y: 30, state: "racing", speed: 20 }, 100, live);
  applyRemoteSnapshot(map, { cid: "b", state: "finished", finishMs: 40000 }, 100, lobby);
  applyRemoteSnapshot(map, { cid: "b", state: "lobby" }, 200, lobby);
  const karts = [...map.values()].map((e) => predictRemote(e, 100, 40));
  const state = racingState();
  ticks(state, 1, STRAIGHT, karts);
  assert.deepEqual(computeRank(state), { rank: 3, total: 3 }, "finisher and leader ahead, lobby newcomer ignored");
});

// --- Blueprint #13: quick draw ---

const roster = (n) => Array.from({ length: n }, (_, i) => ({ id: `mem_${i}`, nameKo: `이름${i}`, nameEn: `Name${i}`, photo: "" }));

function runDraw(entries, opts, seed, rate = 1) {
  const state = createDrawState(entries, opts, seed);
  const clock = createClock();
  for (let i = 0; i < 60 * 120 && !state.done; i++) advance(clock, 1 / 60, () => tickDraw(state), rate);
  return { state, record: finalizeDraw(state) };
}

test("race draw #13 (B1): same-tick finishers rank by crossing time, not roster order", () => {
  const entries = roster(2);
  for (const order of [entries, [...entries].reverse()]) {
    const state = createDrawState(order, { pickMode: "bottom", pickCount: 1 }, 5);
    const x = { mem_0: 999.6, mem_1: 999.9 };
    state.runners.forEach((r) => {
      r.x = x[r.id];
    });
    tickDraw(state);
    assert.equal(state.done, true, "both cross within one tick");
    assert.deepEqual(state.finishOrder, ["mem_1", "mem_0"]);
    const [first, second] = ["mem_1", "mem_0"].map((id) => state.runners.find((r) => r.id === id));
    assert.ok(first.crossTime > 0 && first.crossTime < second.crossTime && second.crossTime <= FIXED_DT);
  }
});

test("race draw #13b (B1): exact ties are settled by the seed, independent of roster order", () => {
  const winner = (order, seed) => {
    const state = createDrawState(order, {}, seed);
    state.runners.forEach((r) => Object.assign(r, { x: 999.9, baseSpeed: 33, wobblePhase: 0 }));
    tickDraw(state);
    return state.finishOrder[0];
  };
  const entries = roster(2);
  let firstWins = 0;
  for (let seed = 0; seed < 200; seed++) {
    const id = winner(entries, seed);
    assert.equal(winner([...entries].reverse(), seed), id);
    if (id === "mem_0") firstWins++;
  }
  assert.ok(firstWins > 65 && firstWins < 135, `mem_0 won ${firstWins}/200`);
});

test("race draw #13c: full races ignore roster order and fast-forward, and last place is evenly spread", () => {
  const entries = roster(8);
  const opts = { pickMode: "bottom", pickCount: 2 };
  const base = runDraw(entries, opts, 42);
  assert.deepEqual(runDraw([...entries].reverse(), opts, 42).record, base.record);
  assert.deepEqual(runDraw(entries, opts, 42, DRAW.fastForwardRate).record, base.record);
  assert.notDeepEqual(runDraw(entries, opts, 43).record, base.record);
  assert.ok(base.record.durationSec > 15 && base.record.durationSec < 45, `${base.record.durationSec} s`);
  base.record.rankings.forEach((r, i, all) => {
    assert.equal(r.rank, i + 1);
    if (i > 0) assert.ok(r.finishTime >= all[i - 1].finishTime);
  });
  assert.throws(() => createDrawState([entries[0], entries[0]], opts, 1), /unique/);
  assert.throws(() => createDrawState(entries, opts, 0.5), /integer/);

  // 300 seeded races, 4 runners: expected 75 last places each, sd 7.5; bounds are 4 sd
  const lastPlaces = new Map(roster(4).map((e) => [e.id, 0]));
  for (let seed = 1; seed <= 300; seed++) {
    const { state } = runDraw(roster(4), { pickCount: 1 }, seed);
    const last = state.finishOrder[3];
    lastPlaces.set(last, lastPlaces.get(last) + 1);
  }
  lastPlaces.forEach((n, id) => assert.ok(n >= 45 && n <= 105, `${id} was last ${n}/300 times`));
});

test("race draw #13d (B8): somebody always escapes; photo finish checks the podium and the pick boundary", () => {
  for (const [n, pickCount, expected] of [[2, 2, 1], [3, 99, 2], [5, 2, 2], [4, 0, 1]]) {
    for (const pickMode of ["bottom", "top"]) {
      const { rankings } = runDraw(roster(n), { pickMode, pickCount }, 7).record;
      const picked = rankings.filter((r) => r.isPicked).map((r) => r.rank);
      assert.equal(picked.length, expected);
      assert.equal(picked[0], pickMode === "top" ? 1 : n - expected + 1);
    }
  }
  const record = (times, pickedFrom) => times.map((finishTime, i) => ({ finishTime, isPicked: i >= pickedFrom }));
  assert.equal(isPhotoFinishRecord(record([30, 30.2, 35], 9)), true);
  assert.equal(isPhotoFinishRecord(record([30, 32, 32.1], 2)), true);
  assert.equal(isPhotoFinishRecord(record([30, 32, 32.1, 40], 3)), false);
  assert.equal(isPhotoFinishRecord([{ finishTime: 1 }]), false);
  assert.equal(isPhotoFinishRecord(null), false);
});

// --- Structure gate ---

test("race structure: rule modules stay pure ESM with no host, renderer or nondeterministic access", () => {
  const files = ["data", "track", "core", "draw-core", "remote"].map((n) => `src/games/race/${n}.js`);
  const forbidden = [
    /\bwindow\b/,
    /\bdocument\b/,
    /\bTHREE\b/,
    /\bperformance\b/,
    /\bMath\.random\b/,
    /\bDate\b/,
    /const vehiclesList =/,
    /polar2251/i,
    /https?:\/\//,
    /(?:from|import)\s*\(?\s*["'][^"']*\?v=/
  ];
  files.forEach((rel) => {
    const src = readRepoFile(rel);
    forbidden.forEach((re) => assert.doesNotMatch(src, re, `${rel} must not contain ${re}`));
  });

  const remoteSrc = readRepoFile("src/games/race/remote.js");
  assert.ok(remoteSrc.includes('const hasX = p.x != null && p.x !== "" && Number.isFinite(Number(p.x));'));
  assert.ok(remoteSrc.includes("const useStart = (!hasX || !hasZ) || (px === 0 && pz === 0);"));

  const state = racingState({ start: { useAi: true } });
  ticks(state, 30);
  assert.deepEqual(structuredClone(state), state, "arcade state is plain data");
});
