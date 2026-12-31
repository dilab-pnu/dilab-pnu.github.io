// Domain test suite: 311 Grand Prix pure simulation (src/games/race: data, track, core, draw-core, remote), net.js, and the controls in input.js / ui.js.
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
import { createHistoryClient, createRoomClient, resolveAccountName, retryUnsynced } from "../../src/games/race/net.js";
import { createKartInput } from "../../src/games/race/input.js";
import { createDrawUi, createKartUi } from "../../src/games/race/ui.js";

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

  const armed = (steps, start = {}) => {
    const state = createArcadeState({ circuit, seed: 1 });
    dispatch(state, { type: "start", useAi: false, ...start });
    steps.forEach(([remaining, accelHeld]) => dispatch(state, { type: "countdown", remaining, accelHeld }));
    return state.rocketArmed;
  };
  assert.equal(armed([[1.2, true], [0.9, false], [0.5, false]]), false, "pressed and released too early");
  assert.equal(armed([[3, true], [1.2, true], [0.5, true], [0.1, true]]), false, "held since the countdown began");
  assert.equal(armed([[0.86, true], [0.84, true]]), false, "pressed just before the window");
  assert.equal(armed([[0.5, true]], { accelHeld: true }), false, "already down when the countdown began");
  assert.equal(armed([[1.2, false], [0.5, true]]), true, "new press inside the window");
  assert.equal(armed([[1.2, true], [0.9, false], [0.5, true], [0.2, false]]), true, "released, pressed again, tapped");

  const itemKeyAt = (remaining) => {
    const state = createArcadeState({ circuit, seed: 1 });
    dispatch(state, { type: "start", useAi: false });
    dispatch(state, { type: "countdown", remaining });
    dispatch(state, { type: "use_item" });
    return state.rocketArmed;
  };
  assert.deepEqual([1.2, 0.5].map(itemKeyAt), [false, true], "the item button is one press, so it follows the same window");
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

test("race core #7b: the rail returns speed in proportion to the impact, however light", () => {
  // Full speed, already at the right-hand rail, heading `angle` rad into it
  const railHit = (angle) => {
    const state = racingState();
    const p = state.player;
    putPlayer(state, 60, WALL_LIMIT + 0.05);
    p.heading -= angle;
    p.vx = 28 * Math.sin(p.heading);
    p.vz = 28 * Math.cos(p.heading);
    const before = { x: p.vx, z: p.vz };
    ticks(state, 1);
    const f = circuit.sample(p.s);
    near(p.d, WALL_LIMIT, 1e-9, "kept inside the rail");
    return {
      into: before.x * f.rx + before.z * f.rz,
      back: -(p.vx * f.rx + p.vz * f.rz),
      kept: (p.vx * f.tx + p.vz * f.tz) / (before.x * f.tx + before.z * f.tz),
      cue: drainEvents(state).some((e) => e.type === "wall_bump")
    };
  };
  const graze = railHit(0.05);
  assert.ok(graze.into > 0.3 && graze.into < 1.5, `graze at ${graze.into} m/s`);
  near(graze.back, 0.65 * graze.into, 1e-6, "graze rebound");
  assert.ok(graze.kept > 0.97, "a graze costs almost no speed");
  assert.equal(graze.cue, false);

  const crash = railHit(0.5);
  assert.ok(crash.into > 7.4);
  near(crash.back, 0.65 * crash.into, 1e-6, "crash rebound");
  near(crash.kept, 0.88, 1e-6, "crash speed loss");
  assert.equal(crash.cue, true);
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

test("race core #9d: a finished kart rolls to a stop over 1.5 s without changing its result", () => {
  const state = racingState();
  driveUntil(state, "finish");
  const p = state.player;
  const { finishSec, progress, speed } = p;
  assert.ok(speed > 20, "crosses the line at racing speed");
  const parked = { id: "r", contending: true, finished: false, finishSec: 0, dist: 0, x: p.x, z: p.z };

  let last = speed;
  for (let i = 0; i < 90; i++) {
    ticks(state, 1, { steer: 1, brake: true, drift: true }, [parked]);
    assert.ok(p.speed <= last + 0.05, `tick ${i}: ${last} -> ${p.speed}`);
    assert.ok(Math.abs(p.d) <= WALL_LIMIT + 1e-9);
    if (i === 44) near(p.speed, speed / 2, speed * 0.1, "half speed at half time");
    last = p.speed;
  }
  near((p.progress - progress) / speed, 0.74, 0.08, "rolling distance per m/s");

  ticks(state, 5);
  assert.equal(p.speed, 0);
  const rest = { x: p.x, z: p.z };
  ticks(state, 60);
  assert.deepEqual({ x: p.x, z: p.z }, rest);
  assert.deepEqual([p.finished, p.finishSec, p.dist], [true, finishSec, 2 * L]);
  assert.deepEqual(drainEvents(state).filter((e) => ["finish", "lap", "kart_bump"].includes(e.type)), []);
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

// --- Rival racing line ---

function lonelyRival({ dist, d }) {
  const state = racingState({ start: { useAi: true }, aiCount: 1 });
  Object.assign(state.ai[0], { dist, d, targetD: d, speed: 26 });
  return state;
}

test("race core: rivals move to the inside of a corner", () => {
  const turn = wrapAngle(circuit.sample(116).heading - circuit.sample(100).heading);
  assert.ok(Math.abs(turn) > 0.1, "the scenario needs a corner");
  const inside = -Math.sign(turn);
  for (const lane of [-4.2, 0]) {
    const state = lonelyRival({ dist: 90, d: lane });
    ticks(state, 45);
    assert.ok((state.ai[0].d - lane) * inside > 0.3, `lane ${lane} -> ${state.ai[0].d}`);
  }
});

test("race core: rivals steer around a banana seen in time, deterministically and without extra random draws", () => {
  const pass = (gap, d) => {
    const state = lonelyRival({ dist: 30, d });
    const [ai] = state.ai;
    dispatch(state, { type: "race_item", kind: "banana", s: 30 + gap, d: 0 });
    while (ai.dist < 30 + gap + 2) ticks(state, 1);
    return { state, side: Math.sign(ai.d), hit: state.events.some((e) => e.type === "banana_hit") };
  };
  for (const d of [0.4, -0.4]) {
    const seen = pass(29, d);
    assert.equal(seen.hit, false, `lane ${d}`);
    assert.equal(seen.side, Math.sign(d), "passes on the nearer side");
    assert.equal(seen.state.bananas.length, 1);
    assert.deepEqual(pass(29, d).state, seen.state);

    const clear = lonelyRival({ dist: 30, d });
    ticks(clear, seen.state.tick);
    assert.equal(clear.rng.s, seen.state.rng.s);
    assert.equal(pass(6, d).hit, true, "a banana dropped right in front still works");
  }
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

// --- net.js: race history sync and token handling ---

const HISTORY_KEY = "dilab_proctor_race_history_v1";
const RACE_URL = "https://relay.test/race";
const unsynced = (name) => ({ id: `local_${name}`, title: name, durationSec: 30, rankings: [{ rank: 1, nameKo: name }] });
const synced = (id) => ({ id, title: id, durationSec: 30, rankings: [] });
const reply = (status, json = null) => ({ status, ok: status >= 200 && status < 300, json: async () => json });
const ids = (records) => records.map((r) => r.id);

/** Minimal window + fetch. respond(call) answers each request; every request is recorded in `calls`. */
function fakeBrowser(t, { token = "dls_session", records = [], respond }) {
  const store = new Map([[HISTORY_KEY, JSON.stringify(records)]]);
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)) };
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.window = {
    localStorage: storage,
    sessionStorage: storage,
    DILAB_CONFIG: { oauthApiOrigin: "https://relay.test", yhihApiOrigin: "https://world.test" },
    DILabAuth: { getHubToken: () => token, readToken: () => token, readCachedMember: () => null },
    YHIHCore: {}
  };
  globalThis.fetch = async (url, init = {}) => {
    const call = {
      url,
      method: init.method || "GET",
      auth: (init.headers && init.headers.Authorization) || "",
      body: init.body ? JSON.parse(init.body) : null,
      signal: init.signal
    };
    calls.push(call);
    return respond(call);
  };
  t.after(() => {
    delete globalThis.window;
    globalThis.fetch = realFetch;
  });
  return {
    calls,
    posts: () => calls.filter((c) => c.method === "POST"),
    stored: () => JSON.parse(store.get(HISTORY_KEY)),
    addRecord: (record) => store.set(HISTORY_KEY, JSON.stringify([record, ...JSON.parse(store.get(HISTORY_KEY))]))
  };
}

function historyClient() {
  const shown = {};
  let updates = 0;
  const client = createHistoryClient({
    onChange(patch) {
      updates++;
      Object.assign(shown, patch);
    }
  });
  return { client, shown, updates: () => updates };
}

test("race net (B2): load, save and delete never drop records that are still waiting for upload", async (t) => {
  // Uploading "a" is refused as malformed, so it stays unsynced throughout
  const browser = fakeBrowser(t, {
    records: [unsynced("a"), synced("old")],
    respond({ method, body }) {
      if (method === "GET") {
        browser.addRecord(unsynced("late")); // finished in another tab while this request was in flight
        return reply(200, { results: [synced("s1")] });
      }
      if (body.action === "delete") return reply(200, { results: [synced("s2")] });
      return body.title === "new" ? reply(200, { results: [synced("s2"), synced("s1")] }) : reply(400);
    }
  });
  const { client, shown } = historyClient();

  await client.load();
  assert.deepEqual(ids(browser.stored()), ["local_late", "local_a", "s1"]);
  assert.deepEqual(ids(shown.history), ["local_late", "local_a", "s1"]);

  await client.save({ title: "new", durationSec: 31.234, rankings: [] });
  assert.deepEqual(ids(browser.stored()), ["local_late", "local_a", "s2", "s1"]);
  assert.equal(browser.posts().at(-1).body.durationSec, 31.23);

  await client.remove("s1");
  assert.deepEqual(browser.posts().at(-1).body, { action: "delete", id: "s1" });
  assert.deepEqual(ids(browser.stored()), ["local_late", "local_a", "s2"]);

  const before = browser.calls.length;
  await client.remove("local_late");
  assert.equal(browser.calls.length, before, "a local record is deleted without asking the server");
  assert.deepEqual(ids(shown.history), ["local_a", "s2"]);
});

test("race net (B2): a refused or failed save is kept locally next to older unsynced records", async (t) => {
  let answer = () => reply(401);
  const browser = fakeBrowser(t, { token: "", records: [unsynced("a")], respond: () => answer() });
  const { client, shown } = historyClient();
  await client.save({ title: "first", durationSec: 30, rankings: [] });
  assert.match(shown.saveStatus, /GitHub 로그인/);
  answer = () => {
    throw new TypeError("offline");
  };
  await client.save({ title: "second", durationSec: 30, rankings: [] });
  assert.deepEqual(browser.stored().map((r) => r.title), ["second", "first", "a"]);
  assert.ok(browser.stored().every((r) => r.id.startsWith("local_")));
});

test("race net (B3): concurrent loads share one upload run and post each record once", async (t) => {
  const server = [];
  const browser = fakeBrowser(t, {
    records: [unsynced("a"), unsynced("b")],
    async respond({ method, body }) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (method === "POST") server.unshift(synced(`s_${body.title}`));
      return reply(200, { results: [...server] });
    }
  });
  const [first, remounted] = [historyClient(), historyClient()];
  const loading = first.client.load();
  first.client.dispose();
  await Promise.all([loading, remounted.client.load(), retryUnsynced(), retryUnsynced()]);

  assert.deepEqual(browser.posts().map((c) => c.body.title), ["a", "b"]);
  assert.ok(browser.posts().every((c) => c.url === RACE_URL && c.auth === "Bearer dls_session"));
  assert.deepEqual(ids(browser.stored()), ["s_b", "s_a"]);
  assert.deepEqual(ids(remounted.shown.history), ["s_b", "s_a"]);

  browser.addRecord(unsynced("c"));
  await retryUnsynced();
  assert.equal(browser.posts().length, 3, "a finished run does not block the next one");
});

test("race net (B3): a record deleted while the upload run is busy is not posted", async (t) => {
  const { client } = historyClient();
  const browser = fakeBrowser(t, {
    records: [unsynced("a"), unsynced("b")],
    async respond() {
      await client.remove("local_b");
      return reply(200, { results: [synced("s_a")] });
    }
  });
  await retryUnsynced();
  assert.deepEqual(browser.posts().map((c) => c.body.title), ["a"]);
  assert.deepEqual(ids(browser.stored()), ["s_a"]);
});

test("race net: the upload run stops at 401/403, 429, 5xx and network errors, and never starts without a token", async (t) => {
  const answers = {
    401: () => reply(401),
    403: () => reply(403),
    429: () => reply(429),
    503: () => reply(503),
    offline() {
      throw new TypeError("offline");
    }
  };
  for (const [name, respond] of Object.entries(answers)) {
    await t.test(name, async (sub) => {
      const browser = fakeBrowser(sub, { records: [unsynced("a"), unsynced("b")], respond });
      await retryUnsynced();
      assert.equal(browser.calls.length, 1);
      assert.deepEqual(ids(browser.stored()), ["local_a", "local_b"]);
    });
  }
  await t.test("no token", async (sub) => {
    const browser = fakeBrowser(sub, { token: "", records: [unsynced("a")], respond: () => reply(200) });
    await retryUnsynced();
    assert.equal(browser.calls.length, 0);
  });
});

test("race net: hub sessions (dls_) are never sent to the GitHub API", async (t) => {
  const respond = () => reply(200, { login: "octo", name: "Octo Kim" });
  const { signal } = new AbortController();
  await t.test("dls_ session", async (sub) => {
    const browser = fakeBrowser(sub, { token: "dls_secret", respond });
    assert.equal(await resolveAccountName(signal), "");
    assert.equal(browser.calls.length, 0);
  });
  await t.test("GitHub token", async (sub) => {
    const browser = fakeBrowser(sub, { token: "gho_token", respond });
    assert.equal(await resolveAccountName(signal), "Octo Kim");
    assert.deepEqual(browser.calls.map((c) => [c.url, c.auth]), [["https://api.github.com/user", "Bearer gho_token"]]);
  });
});

test("race net: dispose aborts reads, lets uploads finish and silences the view", async (t) => {
  let finishUpload;
  const browser = fakeBrowser(t, {
    respond({ method, signal }) {
      if (method === "POST") return new Promise((resolve) => (finishUpload = resolve));
      return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    }
  });
  const { client, updates } = historyClient();
  const loading = client.load();
  const saving = client.save({ title: "new", durationSec: 30, rankings: [] });
  const [read, upload] = browser.calls;
  client.dispose();
  const seen = updates();
  assert.equal(read.signal.aborted, true);
  assert.equal(upload.signal, undefined);
  finishUpload(reply(200, { results: [synced("s1")] }));
  await Promise.all([loading, saving]);
  assert.deepEqual(ids(browser.stored()), ["s1"]);
  assert.equal(updates(), seen, "no view updates after dispose");
});

// --- net.js: room reconnect ---

/** Replaces globals for one test. */
function stubGlobals(t, values) {
  Object.entries(values).forEach(([name, value]) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  });
}

/** Replaces the timer functions and returns wait(ms), which runs everything due in order. */
function fakeTimers(t) {
  const pending = new Map();
  let nowMs = 0;
  let nextId = 1;
  const add = (repeats) => (run, ms) => {
    pending.set(nextId, { run, at: nowMs + ms, every: repeats ? ms : 0 });
    return nextId++;
  };
  const cancel = (id) => pending.delete(id);
  stubGlobals(t, { setTimeout: add(false), setInterval: add(true), clearTimeout: cancel, clearInterval: cancel });
  return (ms) => {
    const end = nowMs + ms;
    for (;;) {
      const [due] = [...pending].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at);
      if (!due) break;
      const [id, timer] = due;
      nowMs = timer.at;
      if (timer.every) timer.at += timer.every;
      else pending.delete(id);
      timer.run();
    }
    nowMs = end;
  };
}

function fakeRoom(t) {
  const sockets = [];
  class FakeSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    constructor(url) {
      Object.assign(this, { url, readyState: 0, sent: [] });
      sockets.push(this);
    }
    send(raw) {
      this.sent.push(JSON.parse(raw));
    }
    close() {
      this.readyState = 3;
    }
    open() {
      this.readyState = 1;
      this.onopen();
    }
    drop() {
      this.readyState = 3;
      this.onclose();
    }
  }
  stubGlobals(t, { window: { DILAB_CONFIG: { yhihApiOrigin: "https://world.test" } }, WebSocket: FakeSocket });
  const wait = fakeTimers(t);
  const statuses = [];
  const game = { driving: false };
  const room = createRoomClient({
    onStatus: (status) => statuses.push(status),
    shouldReconnect: () => !game.driving
  });
  room.connect("lab1", () => ({ name: "가" }));
  return { sockets, statuses, game, room, wait };
}

test("race net: a dropped lobby connection is retried after 1, 2 and 4 s, then given up", (t) => {
  const { sockets, statuses, room, wait } = fakeRoom(t);
  sockets[0].open();
  [1000, 2000, 4000].forEach((delay, i) => {
    sockets[i].drop();
    assert.equal(room.isConnecting(), true, "waiting counts as connecting");
    wait(delay - 1);
    assert.equal(sockets.length, i + 1, `not before ${delay} ms`);
    wait(1);
    assert.equal(sockets.length, i + 2, `at ${delay} ms`);
  });
  sockets[3].drop();
  wait(60000);
  assert.equal(sockets.length, 4);
  assert.equal(room.isConnecting(), false);
  assert.deepEqual(statuses.slice(0, 3), ["connecting", "online", "reconnecting"]);
  assert.equal(statuses.at(-1), "offline");
});

test("race net: a reconnect rejoins as the same player; only a stable connection resets the back-off", (t) => {
  const { sockets, statuses, wait } = fakeRoom(t);
  sockets[0].open();
  sockets[0].drop();
  wait(1000);
  sockets[1].open();
  assert.equal(sockets[1].url, sockets[0].url, "same room and cid");
  assert.deepEqual(sockets[1].sent[0], { action: "race_join", name: "가" });
  assert.equal(statuses.at(-1), "online");

  sockets[1].drop(); // flapping: the back-off continues at 2 s
  wait(1999);
  assert.equal(sockets.length, 2);
  wait(1);
  sockets[2].open();
  wait(10000);
  sockets[2].drop();
  wait(1000);
  assert.equal(sockets.length, 4, "back to 1 s");
});

test("race net: no reconnect while driving, after leaving, or when the first attempt never opened", async (t) => {
  await t.test("driving", (sub) => {
    const { sockets, statuses, game, wait } = fakeRoom(sub);
    sockets[0].open();
    game.driving = true;
    sockets[0].drop();
    wait(60000);
    assert.equal(sockets.length, 1);
    assert.equal(statuses.at(-1), "offline");
  });
  // leaveRoom(), the 30 s away timer and dispose() all go through close()
  await t.test("closed by the player", (sub) => {
    const { sockets, room, wait } = fakeRoom(sub);
    sockets[0].open();
    room.close();
    sockets[0].drop();
    wait(60000);
    assert.equal(sockets.length, 1);
  });
  await t.test("closed while a retry is pending", (sub) => {
    const { sockets, room, wait } = fakeRoom(sub);
    sockets[0].open();
    sockets[0].drop();
    room.close();
    assert.equal(room.isConnecting(), false);
    wait(60000);
    assert.equal(sockets.length, 1);
  });
  await t.test("first attempt refused", (sub) => {
    const { sockets, statuses, wait } = fakeRoom(sub);
    sockets[0].drop();
    wait(60000);
    assert.equal(sockets.length, 1);
    assert.deepEqual(statuses, ["connecting", "offline"]);
  });
});

// --- input.js and ui.js: controls ---

/** Just enough of an element for the listeners under test; unknown selectors create a child on demand. */
class FakeElement extends EventTarget {
  constructor(attributes = {}) {
    super();
    Object.assign(this, { attributes, children: new Map(), lists: {}, dataset: {}, style: {}, value: "" });
    const names = new Set();
    this.classList = {
      add: (name) => names.add(name),
      remove: (name) => names.delete(name),
      contains: (name) => names.has(name),
      toggle: (name, on) => (on ? names.add(name) : names.delete(name))
    };
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  querySelector(selector) {
    if (!this.children.has(selector)) this.children.set(selector, new FakeElement());
    return this.children.get(selector);
  }
  querySelectorAll(selector) {
    return this.lists[selector] || [];
  }
  closest() {
    return null;
  }
  getContext() {
    return {};
  }
  setAttribute() {}
  setPointerCapture() {}
  getBoundingClientRect() {
    return { left: 0, width: 140 };
  }
}

function fire(target, type, fields = {}) {
  const event = Object.assign(new Event(type, { cancelable: true }), fields);
  target.dispatchEvent(event);
  return event;
}

function kartControls(t, { driving = true } = {}) {
  const key = (code) => new FakeElement({ "data-arcade-key": code });
  const [left, right, brake] = ["ArrowLeft", "ArrowRight", "ArrowDown"].map(key);
  const root = new FakeElement();
  const steerPad = root.querySelector(".race-steer-pad");
  steerPad.lists["[data-arcade-key]"] = [left, right];
  root.lists[".race-pedal-pad [data-arcade-key]"] = [brake];
  const canvas = new FakeElement();
  const game = { driving, uses: 0 };
  const page = { activeElement: new FakeElement() };
  stubGlobals(t, { window: new EventTarget(), document: page });
  const input = createKartInput({ canvas, root, isDriving: () => game.driving, onUseItem: () => game.uses++ });
  return { input, canvas, steerPad, left, right, brake, game, page };
}

test("race input: one captured pointer slides between the steering pads, and the newest finger wins", (t) => {
  const { input, steerPad, left, right, brake } = kartControls(t);
  const touch = (pointerId, clientX) => ({ pointerId, clientX, pointerType: "touch", button: 0 });
  const steer = () => input.read().steer;
  fire(steerPad, "pointerdown", touch(1, 20));
  assert.equal(steer(), -1);
  assert.equal(left.classList.contains("is-pressed"), true);
  fire(steerPad, "pointermove", touch(1, 120));
  assert.equal(steer(), 1);
  assert.deepEqual([left, right].map((b) => b.classList.contains("is-pressed")), [false, true]);

  fire(steerPad, "pointerdown", touch(2, 20));
  assert.equal(steer(), -1);
  fire(steerPad, "pointerup", touch(1, 120));
  assert.equal(steer(), -1, "lifting the older finger changes nothing");
  fire(brake, "pointerdown", touch(3, 0));
  assert.deepEqual({ ...input.read() }, { steer: -1, brake: true, drift: false });
  fire(steerPad, "pointercancel", touch(2, 20));
  assert.equal(steer(), 0);
});

test("race input: drag steering grows from 0 at the 8 px dead zone to full lock at 72 px", (t) => {
  const { input, canvas } = kartControls(t);
  fire(canvas, "pointerdown", { pointerId: 1, clientX: 100, pointerType: "touch", button: 0 });
  const steerAt = (dx) => {
    fire(window, "pointermove", { pointerId: 1, clientX: 100 + dx });
    return input.read().steer;
  };
  [[0, 0], [8, 0], [9, 1 / 64], [40, 0.5], [72, 1], [200, 1], [-8, 0], [-40, -0.5], [-72, -1]].forEach(([dx, steer]) =>
    near(steerAt(dx), steer, 1e-12, `${dx} px`)
  );
});

test("race input: Space is the booster only while driving; elsewhere focused controls keep it", (t) => {
  const { input, game, page } = kartControls(t, { driving: false });
  const space = (fields = {}) => fire(window, "keydown", { code: "Space", ...fields }).defaultPrevented;
  assert.equal(space(), false);
  assert.equal(game.uses, 0);
  assert.equal(input.isAccelHeld(), false);

  game.driving = true;
  assert.equal(space({ repeat: true }), true, "still must not press a button");
  assert.deepEqual([game.uses, input.isAccelHeld()], [0, false], "a key held since the lobby is not a new press");
  assert.equal(space(), true);
  assert.deepEqual([game.uses, input.isAccelHeld()], [1, true]);

  page.activeElement.closest = (selector) => (selector === '[role="dialog"]' ? {} : null);
  assert.equal(space(), false, "settings dialog open during a race");
  assert.equal(game.uses, 1);
});

// Actions a test does not care about do nothing
const uiActions = (actions) => new Proxy(actions, { get: (known, name) => known[name] ?? (() => {}) });

function stubPage(t) {
  const body = new FakeElement();
  const page = { body, activeElement: body, fullscreenElement: null, querySelector: () => null };
  const host = Object.assign(new EventTarget(), { YHIHCore: { getGraphicsQuality: () => "high" } });
  class FakePath {
    lineTo() {}
    closePath() {}
  }
  stubGlobals(t, { window: host, document: Object.assign(new EventTarget(), page), Path2D: FakePath });
  return host;
}

test("race ui: the booster button acts on pointerdown once, and still works from the keyboard", (t) => {
  stubPage(t);
  let uses = 0;
  const root = new FakeElement();
  const options = { vehicle: "kart", roomCode: "lab1", muted: false, playerName: "가", circuit };
  createKartUi(root, options, uiActions({ onUseItem: () => uses++ }));
  const button = root.querySelector("#arcade-item-btn");
  fire(button, "pointerdown", { button: 0 });
  assert.equal(uses, 1);
  fire(button, "click", { detail: 1 });
  assert.equal(uses, 1, "the click that follows a press is ignored");
  fire(button, "click", { detail: 0 });
  assert.equal(uses, 2);
});

test("race ui: deleting a record asks first", (t) => {
  const host = stubPage(t);
  const deleted = [];
  const questions = [];
  const root = new FakeElement();
  const options = { roster: [], title: "", pickMode: "bottom", pickCount: 2, camMode: "chase", muted: false };
  const ui = createDrawUi(root, options, uiActions({ onDeleteRecord: (id) => deleted.push(id) }));
  ui.renderHistory({ history: [synced("s1")], notice: "" });
  const list = root.querySelector("#race-history-list");
  list.closest = () => new FakeElement({ "data-history-action": "delete", "data-record-id": "s1" });
  let answer = false;
  host.confirm = (question) => {
    questions.push(question);
    return answer;
  };
  fire(list, "click");
  assert.deepEqual(deleted, []);
  assert.match(questions[0], /s1/);
  answer = true;
  fire(list, "click");
  assert.deepEqual(deleted, ["s1"]);
});

test("race net: guest session lookup sends Bearer header (never ?token= query) and reads data.guest.name", async () => {
  const calls = [];
  const savedWin = Object.getOwnPropertyDescriptor(globalThis, "window");
  const savedLs = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const savedSs = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const savedFetch = globalThis.fetch;
  try {
    const ls = { getItem: (k) => (k === "yhih_guest_session_v1" ? "gst_secret_123" : null) };
    const ss = { getItem: () => null };
    Object.defineProperty(globalThis, "window", {
      value: { DILAB_CONFIG: { yhihApiOrigin: "https://yhih.example.workers.dev" }, localStorage: ls, sessionStorage: ss },
      configurable: true,
      writable: true
    });
    Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true, writable: true });
    Object.defineProperty(globalThis, "sessionStorage", { value: ss, configurable: true, writable: true });
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), headers: init && init.headers });
      return { ok: true, status: 200, json: async () => ({ ok: true, guest: { name: "Prof. Visitor" } }) };
    };
    const { resolveAccountName } = await import("../../src/games/race/net.js");
    const name = await resolveAccountName(new AbortController().signal);
    assert.equal(name, "Prof. Visitor");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://yhih.example.workers.dev/api/guest-session");
    assert.doesNotMatch(calls[0].url, /token=/);
    assert.equal(calls[0].headers.Authorization, "Bearer gst_secret_123");
  } finally {
    if (savedWin) Object.defineProperty(globalThis, "window", savedWin);
    else delete globalThis.window;
    if (savedLs) Object.defineProperty(globalThis, "localStorage", savedLs);
    else delete globalThis.localStorage;
    if (savedSs) Object.defineProperty(globalThis, "sessionStorage", savedSs);
    else delete globalThis.sessionStorage;
    globalThis.fetch = savedFetch;
  }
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
