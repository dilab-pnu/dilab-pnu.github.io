// Kart-mode rules: a deterministic 60 Hz simulation over plain data.
// INVARIANTS: units=m,s,rad (heading 0 = +z, steer + = right); all randomness comes from state.rng;
//             one tickArcade() call = FIXED_DT; side effects are queued in state.events, never performed here.
import { AI_GRID, ARCADE, FIXED_DT, ITEM_TABLE, MAX_FRAME_DT, MAX_SUBSTEPS, TRACK_SPEC } from "./data.js";

// --- Seeded PRNG (mulberry32); its whole state is one uint32 so it can live inside a game state ---

export function createSeededRng(seed) {
  // A fractional seed would truncate to 0 and silently make every race identical
  if (!Number.isInteger(seed)) throw new TypeError("createSeededRng: seed must be an integer");
  return { s: seed >>> 0 };
}

/** Next value in [0, 1). */
export function nextRandom(rng) {
  rng.s = (rng.s + 0x6d2b79f5) >>> 0;
  let t = rng.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// --- Fixed-step clock ---

// Absorbs float error so that e.g. 120 frames of 1/120 s always yield exactly 60 ticks
const TICK_EPS = 1e-9;

/** Set `clock.acc = 0` after a pause so the hidden interval is not replayed. */
export function createClock() {
  return { acc: 0 };
}

/**
 * Runs the ticks due for this frame. `rate` scales the number of ticks, never the tick length.
 * GO frame: `clock.acc = 0; advance(clock, overshootSec, tick)` carries the time past zero into the race.
 */
export function advance(clock, frameDt, tickFn, rate = 1) {
  clock.acc += Math.min(MAX_FRAME_DT, Math.max(0, frameDt)) * rate;
  const maxSteps = Math.ceil(MAX_SUBSTEPS * rate);
  let steps = 0;
  while (steps < maxSteps && clock.acc >= FIXED_DT - TICK_EPS) {
    tickFn();
    clock.acc = Math.max(0, clock.acc - FIXED_DT);
    steps++;
  }
  return { steps, alpha: clock.acc / FIXED_DT };
}

// --- Small helpers ---

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cool = (timer) => Math.max(0, timer - FIXED_DT);
const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const roadHalf = TRACK_SPEC.roadWidth / 2;

// Reused by synchronous code only; never exposed through the state
const frameScratch = {};
const projectionScratch = {};

function emit(state, type, detail) {
  state.events.push({ type, ...detail });
}

/** Returns queued events and empties the queue. Works for draw states too. */
export function drainEvents(state) {
  const events = state.events;
  state.events = [];
  return events;
}

function wrapS(state, s) {
  const { length } = state.circuit;
  return ((s % length) + length) % length;
}

// Distance along the loop, the short way round
function loopGap(state, a, b) {
  const gap = Math.abs(a - b);
  return Math.min(gap, state.circuit.length - gap);
}

// --- Interpolation snapshots ---

const emptyPose = () => ({ x: 0, z: 0, heading: 0, driftAngle: 0, yaw: 0 });
const emptySnapshot = (aiCount) => ({ player: emptyPose(), ai: Array.from({ length: aiCount }, emptyPose) });

function writeSnapshot(state, snapshot) {
  const p = state.player;
  const pose = snapshot.player;
  pose.x = p.x;
  pose.z = p.z;
  pose.heading = p.heading;
  pose.driftAngle = p.driftAngle;
  pose.yaw = p.heading - p.driftAngle + p.spinTimer * state.tuning.spin.visualTurnRate;
  const { leanPerVd, leanMax } = state.tuning.ai;
  state.ai.forEach((ai, i) => {
    const aiPose = snapshot.ai[i];
    aiPose.x = ai.x;
    aiPose.z = ai.z;
    aiPose.heading = ai.heading;
    aiPose.yaw = ai.heading + clamp(-ai.vd * leanPerVd, -leanMax, leanMax);
  });
}

function snapSnapshots(state) {
  writeSnapshot(state, state.prev);
  writeSnapshot(state, state.curr);
}

function lerpPose(a, b, t, out) {
  out.x = a.x + (b.x - a.x) * t;
  out.z = a.z + (b.z - a.z) * t;
  out.heading = a.heading + angleDelta(a.heading, b.heading) * t;
  out.driftAngle = a.driftAngle + (b.driftAngle - a.driftAngle) * t;
  out.yaw = a.yaw + angleDelta(a.yaw, b.yaw) * t;
}

/** Render pose between two snapshots. Pass the previous result as `out` to avoid allocating every frame. */
export function interpolateArcade(prev, curr, alpha, out = emptySnapshot(curr.ai.length)) {
  lerpPose(prev.player, curr.player, alpha, out.player);
  curr.ai.forEach((pose, i) => lerpPose(prev.ai[i], pose, alpha, out.ai[i]));
  return out;
}

// --- State ---

/**
 * `circuit` and `tuning` are attached as non-enumerable properties: they are shared constants with functions,
 * so the enumerable state stays plain data that can be compared or serialised.
 */
export function createArcadeState({ circuit, seed, aiCount = AI_GRID.length, tuning = ARCADE }) {
  const rivals = Math.min(AI_GRID.length, aiCount);
  const state = {
    phase: "idle", // idle | countdown | racing (stays racing after the player finishes so rivals can finish)
    online: false,
    tick: 0,
    simTime: 0,
    wallElapsed: 0,
    countdown: 0,
    lastCountdownTick: 0,
    accelHeld: false,
    rocketArmed: false,
    rng: createSeededRng(seed),
    player: null,
    ai: [],
    boostPads: TRACK_SPEC.boostPads.map(({ ratio, d }) => ({ d, ...placeOnTrack(circuit, ratio * circuit.length, d) })),
    itemBoxes: TRACK_SPEC.itemRows.flatMap((ratio) =>
      TRACK_SPEC.itemLanes.map((d) => ({ d, cooldown: 0, ...placeOnTrack(circuit, ratio * circuit.length, d) }))
    ),
    bananas: [],
    nextBananaId: 1,
    remoteKarts: [],
    prev: emptySnapshot(rivals),
    curr: emptySnapshot(rivals),
    events: []
  };
  Object.defineProperties(state, { circuit: { value: circuit }, tuning: { value: tuning } });
  setUpGrid(state, 0, true);
  return state;
}

function placeOnTrack(circuit, s, d) {
  const f = circuit.sample(s, frameScratch);
  return { s, x: f.x + f.rx * d, z: f.z + f.rz * d, heading: f.heading };
}

function setUpGrid(state, gridD, useAi) {
  const { circuit, tuning } = state;
  const start = placeOnTrack(circuit, 0, gridD);
  state.player = {
    x: start.x,
    z: start.z,
    heading: start.heading,
    vx: 0,
    vz: 0,
    speed: 0,
    s: 0,
    d: gridD,
    segIdx: 0,
    lap: 1,
    checkpoint: 0,
    progress: 0, // signed distance travelled along the loop
    dist: 0, // progress clamped at 0: used for ranking and sent to peers
    driftDir: 0,
    driftTime: 0,
    driftAngle: 0,
    boostGauge: tuning.gauge.start,
    boostTimer: 0,
    miniTurboTimer: 0,
    shieldTimer: 0,
    spinTimer: 0,
    bumpCd: 0,
    heldItem: "", // "" | nitro | banana | shield
    wrongWay: false,
    finished: false,
    finishSec: 0,
    coastTimer: 0 // seconds of rolling left after the finish line
  };
  state.ai = state.curr.ai.map((_, i) => {
    const slot = AI_GRID[i];
    const spot = placeOnTrack(circuit, slot.sOff, slot.d);
    return {
      active: useAi,
      x: spot.x,
      z: spot.z,
      heading: spot.heading,
      dist: slot.sOff,
      d: slot.d,
      targetD: slot.d,
      vd: 0,
      speed: 0,
      baseSpeed: tuning.ai.baseSpeed + (i % 3) * tuning.ai.speedStep,
      boostTimer: 0,
      spinTimer: 0,
      finished: false,
      finishSec: 0
    };
  });
  state.tick = 0;
  state.simTime = 0;
  state.wallElapsed = 0;
  state.countdown = 0;
  state.accelHeld = false;
  state.rocketArmed = false;
  state.itemBoxes.forEach((box) => {
    box.cooldown = 0;
  });
  state.bananas = [];
  state.remoteKarts = [];
  state.events = [];
  snapSnapshots(state);
}

// --- Actions (everything that is not per-tick driving input) ---

/**
 * reset       { useAi? }                              back to the grid, idle
 * start       { gridD?, countdown?, useAi?, online?, accelHeld? } grid + countdown
 * countdown   { remaining, accelHeld? }               host clock; remaining <= 0 triggers GO
 * wall_clock  { elapsed }                             seconds since GO on the host clock (online timing)
 * use_item    {}                                      item / booster key press
 * race_item   { kind, s, d }                          peer dropped ("banana") or consumed ("banana_hit") a banana
 * snap        {}                                      drop interpolation history (after a pause)
 */
export function dispatch(state, action) {
  switch (action.type) {
    case "reset":
      setUpGrid(state, 0, action.useAi ?? true);
      state.phase = "idle";
      state.online = false;
      return;
    case "start":
      setUpGrid(state, action.gridD ?? 0, action.useAi ?? true);
      state.phase = "countdown";
      state.online = Boolean(action.online);
      state.countdown = action.countdown ?? state.tuning.countdownSec;
      state.lastCountdownTick = Math.ceil(state.countdown) + 1;
      // A key already down must not look like a new press on the first countdown frame
      state.accelHeld = Boolean(action.accelHeld);
      return;
    case "countdown":
      if (state.phase === "countdown") syncCountdown(state, action.remaining, Boolean(action.accelHeld));
      return;
    case "wall_clock":
      state.wallElapsed = Math.max(state.wallElapsed, action.elapsed);
      return;
    case "use_item":
      useItem(state);
      return;
    case "race_item":
      if (state.phase === "racing") applyPeerItem(state, action);
      return;
    case "snap":
      snapSnapshots(state);
      return;
    default:
      throw new Error(`dispatch: unknown action "${action.type}"`);
  }
}

function syncCountdown(state, remaining, accelHeld) {
  const { rocket } = state.tuning;
  const freshPress = accelHeld && !state.accelHeld;
  state.accelHeld = accelHeld;
  state.countdown = Math.max(0, remaining);
  if (remaining > 0) {
    if (remaining <= rocket.armSec && (rocket.freshPressOnly ? freshPress : accelHeld)) state.rocketArmed = true;
    const count = clamp(Math.ceil(remaining), 1, 3);
    if (count < state.lastCountdownTick) {
      state.lastCountdownTick = count;
      emit(state, "countdown_tick", { count });
    }
    return;
  }
  state.phase = "racing";
  if (state.rocketArmed) state.player.boostTimer = rocket.boostSec;
  emit(state, "go", { rocket: state.rocketArmed });
}

function useItem(state) {
  const { player: p, tuning } = state;
  if (state.phase === "countdown") {
    if (state.countdown <= tuning.rocket.armSec) state.rocketArmed = true;
    return;
  }
  if (state.phase !== "racing" || p.finished) return;
  const item = p.heldItem;
  p.heldItem = "";
  if (item === "nitro") {
    p.boostTimer = tuning.nitroSec;
    emit(state, "boost", { source: "nitro" });
  } else if (item === "banana") {
    const banana = addBanana(state, p.s - tuning.banana.dropBehind, p.d);
    emit(state, "banana_drop", { id: banana.id, s: banana.s, d: banana.d, x: banana.x, z: banana.z });
  } else if (item === "shield") {
    p.shieldTimer = tuning.shieldSec;
    emit(state, "shield_on");
  } else if (p.boostGauge >= tuning.gauge.max) {
    p.boostGauge = 0;
    p.boostTimer = tuning.gauge.boostSec;
    emit(state, "boost", { source: "gauge" });
  }
}

function addBanana(state, sRaw, dRaw) {
  const { circuit, tuning } = state;
  const lim = roadHalf - tuning.banana.edgeMargin;
  const s = wrapS(state, sRaw);
  const d = clamp(dRaw, -lim, lim);
  const { x, z } = placeOnTrack(circuit, s, d);
  const banana = { id: state.nextBananaId++, s, d, x, z, life: tuning.banana.lifeSec };
  state.bananas.push(banana);
  if (state.bananas.length > tuning.banana.max) state.bananas.shift();
  return banana;
}

function applyPeerItem(state, { kind, s, d }) {
  // Network payload: the relay forwards kinds and omits non-numeric coordinates
  if (!Number.isFinite(s) || !Number.isFinite(d)) return;
  if (kind === "banana") {
    addBanana(state, s, d);
  } else if (kind === "banana_hit") {
    // Peers hold coordinates rounded for the wire, so match by proximity
    const tol = state.tuning.banana.matchTolerance;
    const idx = state.bananas.findIndex((b) => loopGap(state, b.s, s) <= tol && Math.abs(b.d - d) <= tol);
    if (idx >= 0) state.bananas.splice(idx, 1);
  }
}

// --- Tick ---

/** Official race clock. Online it also counts wall time, so hiding the tab cannot stop a run. */
export function raceTime(state) {
  return state.online ? Math.max(state.simTime, state.wallElapsed) : state.simTime;
}

/**
 * Advances one FIXED_DT.
 * input: { steer: -1..1, brake, drift }.
 * remoteKarts: predictRemote() results; kept by reference so computeRank() sees them.
 */
export function tickArcade(state, input, remoteKarts = []) {
  const recycled = state.prev;
  state.prev = state.curr;
  state.curr = recycled;

  if (state.phase === "racing") {
    state.tick += 1;
    state.simTime = state.tick * FIXED_DT;
    state.remoteKarts = remoteKarts;
    const p = state.player;
    const moving = !p.finished || p.coastTimer > 0;
    if (moving) drivePlayer(state, p.finished ? coastInput(state) : input);
    state.ai.forEach((ai, i) => {
      if (ai.active && !ai.finished) driveAi(state, ai, i);
    });
    // Contacts come before the track pass so a shove can never leave the kart outside the rails.
    // A finished kart touches nobody: rivals still racing must not be disturbed by it.
    if (!p.finished) resolveContacts(state);
    if (moving) resolveTrack(state);
    if (!p.finished) resolvePickups(state);
    tickHazards(state);
  }

  writeSnapshot(state, state.curr);
}

// Steers a finished kart along the road; the player no longer controls it
function coastInput(state) {
  const { player: p, circuit, tuning } = state;
  const { lookSec, steerGain } = tuning.coast;
  const road = circuit.sample(p.s + p.speed * lookSec, frameScratch).heading;
  return { steer: angleDelta(road, p.heading) * steerGain, brake: false, drift: false };
}

function drivePlayer(state, input) {
  const { player: p, tuning } = state;
  p.spinTimer = cool(p.spinTimer);
  p.bumpCd = cool(p.bumpCd);
  p.shieldTimer = cool(p.shieldTimer);
  p.boostTimer = cool(p.boostTimer);
  p.miniTurboTimer = cool(p.miniTurboTimer);

  const steer = clamp(input.steer, -1, 1);
  const ground = Math.hypot(p.vx, p.vz);
  stepDrift(state, steer, Boolean(input.drift) && ground > tuning.drift.minSpeed && p.spinTimer <= 0);
  const drifting = p.driftDir !== 0;

  if (p.spinTimer <= 0) {
    const { turnRate, driftTurnRate, minFactor, fullSpeed } = tuning.steer;
    const effective = drifting ? steer * tuning.drift.steerMix + p.driftDir * tuning.drift.steerBias : steer;
    p.heading -= effective * (drifting ? driftTurnRate : turnRate) * clamp(ground / fullSpeed, minFactor, 1) * FIXED_DT;
  }

  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  let forward = p.vx * fx + p.vz * fz;
  let lateral = p.vx * -fz + p.vz * fx;

  if (p.finished) {
    // Scaling by the time left gives a constant deceleration that ends exactly at zero
    const left = cool(p.coastTimer);
    const keep = left / p.coastTimer;
    p.coastTimer = left;
    forward *= keep;
    lateral *= keep;
  } else if (p.spinTimer > 0) {
    forward += (tuning.spin.crawlSpeed - forward) * tuning.spin.crawlRate * FIXED_DT;
  } else if (input.brake) {
    forward -= forward * tuning.brakeRate * FIXED_DT;
    if (Math.abs(forward) < 0.15) forward = 0;
  } else {
    const boostMult = p.boostTimer > 0 ? tuning.boostMult : p.miniTurboTimer > 0 ? tuning.miniTurboMult : 1;
    const gap = tuning.topSpeed * boostMult * (drifting ? tuning.drift.speedMult : 1) - forward;
    if (gap > 0) forward += Math.min(gap, (p.boostTimer > 0 ? tuning.boostAccel : tuning.accel) * FIXED_DT);
    else forward += gap * tuning.overspeedDecay * FIXED_DT;
  }
  lateral *= 1 - (drifting ? tuning.grip.drift : tuning.grip.normal) * FIXED_DT;

  p.vx = fx * forward - fz * lateral;
  p.vz = fz * forward + fx * lateral;
  p.x += p.vx * FIXED_DT;
  p.z += p.vz * FIXED_DT;
  p.speed = Math.max(0, forward);
}

function stepDrift(state, steer, wantDrift) {
  const { player: p, tuning } = state;
  const { drift, gauge } = tuning;
  if (wantDrift && (p.driftDir !== 0 || Math.abs(steer) > drift.minSteer)) {
    if (p.driftDir === 0) p.driftDir = steer >= 0 ? 1 : -1;
    p.driftTime += FIXED_DT;
    p.driftAngle += (p.driftDir * drift.angle - p.driftAngle) * drift.angleRate * FIXED_DT;
    p.boostGauge = Math.min(gauge.max, p.boostGauge + drift.gaugePerSec * FIXED_DT);
    return;
  }
  const reward = tuning.miniTurbo.find((t) => p.driftTime >= t.chargeSec);
  if (reward) {
    p.miniTurboTimer = reward.boostSec;
    emit(state, "mini_turbo", { tier: reward.tier });
  }
  cancelDrift(p);
  p.driftAngle *= 1 - drift.angleRate * FIXED_DT;
  p.boostGauge = Math.min(gauge.max, p.boostGauge + gauge.idlePerSec * FIXED_DT);
}

// Discards the stored charge; also used when a spin interrupts a drift so it earns no mini-turbo
function cancelDrift(p) {
  p.driftDir = 0;
  p.driftTime = 0;
}

/** Lateral offset a rival steers for: its own lane, pulled to the inside of corners and around the next banana. */
function chooseAiLine(state, ai) {
  const { circuit, tuning } = state;
  const { corner, dodge } = tuning.ai;
  const here = circuit.sample(ai.dist, frameScratch).heading;
  const turn = angleDelta(here, circuit.sample(ai.dist + corner.lookAhead, frameScratch).heading);
  const sharpness = Math.abs(turn);
  // Heading grows to the left, so the inside of a positive turn is at negative d
  const inside = -Math.sign(turn) * Math.min(corner.insideD, corner.tightness / sharpness);
  const line = ai.targetD + (inside - ai.targetD) * corner.pull * Math.min(1, sharpness / corner.fullTurn);

  const banana = nextBanana(state, ai.dist, dodge.lookAhead);
  if (!banana) return line;
  // Pass on the side the kart is already on, unless there is no road left there
  const lim = roadHalf - tuning.wall.aiMargin;
  let side = ai.d >= banana.d ? 1 : -1;
  if (Math.abs(banana.d + side * dodge.clearance) > lim) side = -side;
  const edge = banana.d + side * dodge.clearance;
  return side > 0 ? Math.max(line, edge) : Math.min(line, edge);
}

// Nearest banana within `range` metres ahead, including one still under the kart
function nextBanana(state, dist, range) {
  const { reach } = state.tuning.banana;
  let next = null;
  let nearest = range + reach;
  state.bananas.forEach((banana) => {
    const gap = wrapS(state, banana.s - dist + reach);
    if (gap >= nearest) return;
    nearest = gap;
    next = banana;
  });
  return next;
}

function driveAi(state, ai, index) {
  const { circuit, tuning } = state;
  const rules = tuning.ai;
  ai.spinTimer = cool(ai.spinTimer);
  ai.boostTimer = cool(ai.boostTimer);

  let target = ai.baseSpeed + Math.sin(state.simTime * rules.wobbleRate + index) * rules.wobbleAmp;
  if (ai.spinTimer > 0) target = rules.spinSpeed;
  else if (ai.boostTimer > 0) target = ai.baseSpeed * rules.boostMult;
  const gap = target - ai.speed;
  if (gap > 0) ai.speed += Math.min(gap, (ai.boostTimer > 0 ? rules.boostAccel : tuning.accel) * FIXED_DT);
  else ai.speed += gap * tuning.overspeedDecay * FIXED_DT;
  ai.dist += ai.speed * FIXED_DT;

  ai.vd *= 1 - rules.lateralDamping * FIXED_DT;
  ai.d += (ai.vd + (chooseAiLine(state, ai) - ai.d) * rules.lineRate) * FIXED_DT;
  const lim = roadHalf - tuning.wall.aiMargin;
  if (Math.abs(ai.d) > lim) {
    const side = Math.sign(ai.d);
    ai.d = side * lim;
    ai.vd = -side * (Math.abs(ai.vd) * rules.wallBounceKeep + rules.wallBounceMin);
  }
  // Rolled every tick, boosting or not, so the random sequence does not depend on boost state
  if (nextRandom(state.rng) < rules.boostChancePerSec * FIXED_DT && ai.boostTimer <= 0) ai.boostTimer = rules.boostSec;

  const spot = placeOnTrack(circuit, ai.dist, ai.d);
  ai.x = spot.x;
  ai.z = spot.z;
  ai.heading = spot.heading;

  if (ai.dist >= tuning.laps * circuit.length) {
    ai.finished = true;
    ai.finishSec = raceTime(state);
    emit(state, "ai_finish", { index, finishSec: ai.finishSec });
    return;
  }

  const hit = takeBanana(state, ai.dist, ai.d, tuning.banana.aiReachD);
  if (hit) {
    ai.spinTimer = tuning.spin.sec;
    ai.speed *= tuning.spin.velocityKeep;
    emit(state, "banana_hit", { target: "ai", index, blocked: false, s: hit.s, d: hit.d, x: ai.x, z: ai.z });
  }
}

// Removes and returns the banana under a kart, if any
function takeBanana(state, s, d, reachD) {
  const onLoop = wrapS(state, s);
  const idx = state.bananas.findIndex(
    (b) => loopGap(state, onLoop, b.s) < state.tuning.banana.reach && Math.abs(d - b.d) < reachD
  );
  return idx >= 0 ? state.bananas.splice(idx, 1)[0] : null;
}

function resolveContacts(state) {
  const { contact } = state.tuning;
  state.ai.forEach((ai, index) => {
    if (!ai.active || ai.finished) return;
    const normal = bumpPlayer(state, ai, contact.ai, { kind: "ai", index });
    if (!normal) return;
    const f = state.circuit.sample(ai.dist, frameScratch);
    ai.vd -= (normal.x * f.rx + normal.z * f.rz) * contact.aiKnock;
  });
  state.remoteKarts.forEach((kart) => {
    if (kart.contending) bumpPlayer(state, kart, contact.remote, { kind: "remote", id: kart.id });
  });
}

// Separates the player from another kart; returns the contact normal only when an impulse was applied
function bumpPlayer(state, other, { push, separation }, detail) {
  const { player: p, tuning } = state;
  const { radius, cooldownSec, shieldPush } = tuning.contact;
  let nx = p.x - other.x;
  let nz = p.z - other.z;
  const gap = Math.hypot(nx, nz);
  if (gap >= radius) return null;
  if (gap > 0.001) {
    nx /= gap;
    nz /= gap;
  } else {
    const f = state.circuit.sample(p.s, frameScratch);
    nx = f.rx;
    nz = f.rz;
  }
  p.x += nx * (radius - gap) * separation;
  p.z += nz * (radius - gap) * separation;
  if (p.bumpCd > 0) return null;
  const impulse = p.shieldTimer > 0 ? shieldPush : push;
  p.vx += nx * impulse;
  p.vz += nz * impulse;
  p.bumpCd = cooldownSec;
  emit(state, "kart_bump", { ...detail, x: (p.x + other.x) / 2, z: (p.z + other.z) / 2 });
  return { x: nx, z: nz };
}

function resolveTrack(state) {
  const { player: p, circuit, tuning } = state;
  const { length } = circuit;
  const prevS = p.s;
  const { segIdx, s, d, frame } = circuit.project(p.x, p.z, p.segIdx, projectionScratch);
  p.segIdx = segIdx;
  p.s = s;
  p.d = d;
  const lim = roadHalf - tuning.wall.playerMargin;
  if (Math.abs(d) > lim) hitWall(state, frame, Math.sign(d), lim);

  const facing = Math.sin(p.heading) * frame.tx + Math.cos(p.heading) * frame.tz;
  p.wrongWay = facing < tuning.wrongWay.headingDot && p.speed > tuning.wrongWay.minSpeed;

  // Integrating the signed step keeps distance continuous when a kart reverses over the start line on any lap
  let step = s - prevS;
  if (step > length / 2) step -= length;
  else if (step < -length / 2) step += length;
  p.progress += step;

  const quarter = Math.floor((s / length) * 4);
  if (quarter === p.checkpoint + 1) p.checkpoint = quarter;
  if (prevS > length * 0.78 && s < length * 0.22 && p.checkpoint >= 2) completeLap(state);
  p.dist = p.finished ? tuning.laps * length : Math.max(0, p.progress);
}

function hitWall(state, frame, side, lim) {
  const { player: p, tuning } = state;
  const { wall, contact } = tuning;
  p.d = side * lim;
  p.x = frame.x + frame.rx * p.d;
  p.z = frame.z + frame.rz * p.d;
  const outward = (p.vx * frame.rx + p.vz * frame.rz) * side;
  if (outward <= 0) return;
  // A kart sliding along the rail can touch it every tick, so a light touch must cost little speed
  const scrub = (1 - wall.tangentKeep) * Math.min(1, outward / wall.fullImpact);
  const tangent = (p.vx * frame.tx + p.vz * frame.tz) * (1 - scrub);
  const inward = -side * outward * wall.bounceKeep;
  p.vx = frame.tx * tangent + frame.rx * inward;
  p.vz = frame.tz * tangent + frame.rz * inward;
  p.heading += angleDelta(p.heading, frame.heading) * wall.headingAssist;
  if (outward >= wall.cueSpeed && p.bumpCd <= 0) {
    p.bumpCd = contact.cooldownSec;
    emit(state, "wall_bump", { x: p.x, z: p.z });
  }
}

function completeLap(state) {
  const { player: p, circuit, tuning } = state;
  p.checkpoint = 0;
  p.lap += 1;
  if (p.lap <= tuning.laps) {
    p.progress = (p.lap - 1) * circuit.length + p.s;
    emit(state, "lap", { lap: p.lap });
    return;
  }
  p.finished = true;
  p.finishSec = raceTime(state);
  p.coastTimer = tuning.coast.sec;
  p.wrongWay = false;
  cancelDrift(p); // driftAngle eases back to zero while coasting
  p.boostTimer = 0;
  p.miniTurboTimer = 0;
  emit(state, "finish", { finishSec: p.finishSec, ...computeRank(state) });
}

function resolvePickups(state) {
  const { player: p, tuning } = state;
  const { pad, itemBox, spin } = tuning;

  state.boostPads.forEach((bp) => {
    if (loopGap(state, p.s, bp.s) >= pad.halfLength || Math.abs(p.d - bp.d) >= pad.halfWidth) return;
    if (p.boostTimer < pad.repeatCueBelowSec) emit(state, "boost", { source: "pad" });
    p.boostTimer = Math.max(p.boostTimer, pad.boostSec);
  });

  state.itemBoxes.forEach((box, index) => {
    if (box.cooldown > 0) return;
    if (loopGap(state, p.s, box.s) >= itemBox.reach || Math.abs(p.d - box.d) >= itemBox.reach) return;
    box.cooldown = itemBox.cooldownSec;
    if (p.heldItem) return;
    p.heldItem = rollItem(state.rng);
    emit(state, "item_pickup", { item: p.heldItem, index });
  });

  const hit = takeBanana(state, p.s, p.d, tuning.banana.reach);
  if (!hit) return;
  const blocked = p.shieldTimer > 0;
  if (blocked) {
    p.shieldTimer = 0;
  } else {
    p.spinTimer = spin.sec;
    p.vx *= spin.velocityKeep;
    p.vz *= spin.velocityKeep;
    p.speed *= spin.velocityKeep;
    cancelDrift(p);
  }
  // s/d identify the banana for peers: relay this event as race_item kind "banana_hit"
  emit(state, "banana_hit", { target: "player", blocked, s: hit.s, d: hit.d, x: p.x, z: p.z });
}

function rollItem(rng) {
  let roll = nextRandom(rng);
  for (const { id, weight } of ITEM_TABLE) {
    if (roll < weight) return id;
    roll -= weight;
  }
  return ITEM_TABLE[ITEM_TABLE.length - 1].id;
}

function tickHazards(state) {
  state.itemBoxes.forEach((box) => {
    box.cooldown = cool(box.cooldown);
  });
  state.bananas = state.bananas.filter((b) => {
    b.life -= FIXED_DT;
    return b.life > 0;
  });
}

// --- Ranking ---

/** Finishers rank by time, everyone else by distance. Ties go to the player. */
export function computeRank(state) {
  const p = state.player;
  let rank = 1;
  let total = 1;
  const compare = (finished, finishSec, dist) => {
    total += 1;
    if (finished !== p.finished) rank += finished ? 1 : 0;
    // A finisher whose time has not arrived yet (0) cannot be placed ahead
    else if (finished) rank += finishSec > 0 && finishSec < p.finishSec ? 1 : 0;
    else rank += dist > p.dist ? 1 : 0;
  };
  state.ai.forEach((ai) => {
    if (ai.active) compare(ai.finished, ai.finishSec, ai.dist);
  });
  state.remoteKarts.forEach((kart) => {
    if (kart.contending) compare(kart.finished, kart.finishSec, kart.dist);
  });
  return { rank, total };
}
