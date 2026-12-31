// Quick-draw rules: an autonomous sprint that picks people, so the result must not depend on roster order.
// INVARIANTS: units=track units,s; every runner owns a random stream derived from (seed, id), never from its lane;
//             finishers are ordered by interpolated crossing time, exact ties by a seeded key.
import { DRAW, FIXED_DT } from "./data.js";
import { createSeededRng, nextRandom } from "./core.js";

function runnerRng(seed, id) {
  let hash = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  return createSeededRng(Math.imul(seed ^ hash, 0x9e3779b1));
}

const pickIn = (rng, [min, span]) => min + nextRandom(rng) * span;

function emit(state, type, detail) {
  state.events.push({ type, ...detail });
}

/**
 * entries: [{ id, nameKo, nameEn, photo, ... }] with unique ids; extra fields are carried through for rendering.
 * opts: { title, pickMode: "bottom" | "top", pickCount }.
 */
export function createDrawState(entries, opts, seed) {
  if (!Number.isInteger(seed)) throw new TypeError("createDrawState: seed must be an integer");
  if (new Set(entries.map((e) => e.id)).size !== entries.length) {
    throw new Error("createDrawState: entry ids must be unique");
  }
  const runners = entries.map((entry, lane) => {
    const rng = runnerRng(seed, String(entry.id));
    return {
      ...entry,
      lane,
      rng,
      tieKey: nextRandom(rng),
      x: 0,
      prevX: 0,
      speed: 0,
      baseSpeed: pickIn(rng, DRAW.baseSpeed),
      wobblePhase: nextRandom(rng) * Math.PI * 2,
      stridePhase: nextRandom(rng) * Math.PI * 2,
      state: "normal", // normal | boost | trip | finished
      stateTimer: 0,
      cooldown: pickIn(rng, DRAW.startCooldown),
      trips: 0,
      boosts: 0,
      crossTime: 0,
      finishTime: 0,
      gapSec: 0,
      rank: 0,
      isPicked: false
    };
  });
  return {
    title: opts.title || "",
    pickMode: opts.pickMode === "top" ? "top" : "bottom",
    // At least one person must always escape the draw
    pickCount: Math.min(Math.max(1, Math.floor(opts.pickCount) || 1), Math.max(1, entries.length - 1)),
    tick: 0,
    elapsed: 0,
    done: runners.length === 0,
    spurtCalled: false,
    leaderId: "",
    runners,
    finishOrder: [], // runner ids
    events: []
  };
}

/** Advances one FIXED_DT. Fast-forward = advance(clock, dt, tick, DRAW.fastForwardRate), i.e. more ticks, not longer ones. */
export function tickDraw(state) {
  if (state.done) return;
  const { runners } = state;
  const tickStart = state.tick * FIXED_DT;
  state.tick += 1;
  state.elapsed = state.tick * FIXED_DT;

  // Shared inputs are read before anyone moves, so runner order cannot matter within a tick
  let lead = 0;
  let last = DRAW.trackLen;
  runners.forEach((r) => {
    lead = Math.max(lead, r.x);
    last = Math.min(last, r.x);
  });
  const field = {
    lead,
    last,
    hasWinner: state.finishOrder.length > 0,
    spurt: state.elapsed >= DRAW.spurt.afterSec || lead >= DRAW.spurt.leadPos
  };
  if (field.spurt && !field.hasWinner && !state.spurtCalled) {
    state.spurtCalled = true;
    emit(state, "spurt");
  }

  const crossed = [];
  runners.forEach((r) => {
    r.prevX = r.x;
    if (r.state === "finished") return;
    stepCondition(state, r, field);
    r.speed = runnerSpeed(state, r, field);
    r.stridePhase += DRAW.strideRate[r.state] * FIXED_DT;
    const nextX = r.x + r.speed * FIXED_DT;
    if (nextX < DRAW.trackLen) {
      r.x = nextX;
      return;
    }
    r.crossTime = tickStart + (DRAW.trackLen - r.x) / r.speed;
    r.x = DRAW.trackLen;
    r.state = "finished";
    crossed.push(r);
  });

  crossed.sort((a, b) => a.crossTime - b.crossTime || a.tieKey - b.tieKey);
  crossed.forEach((r) => {
    state.finishOrder.push(r.id);
    r.rank = state.finishOrder.length;
    r.finishTime = Number(r.crossTime.toFixed(2));
    emit(state, "runner_finish", { id: r.id, rank: r.rank, finishTime: r.finishTime });
  });

  trackLeader(state);
  state.done = state.finishOrder.length === runners.length;
}

function stepCondition(state, r, field) {
  r.cooldown = Math.max(0, r.cooldown - FIXED_DT);
  if (r.state !== "normal") {
    r.stateTimer -= FIXED_DT;
    if (r.stateTimer <= 0 || (field.hasWinner && r.state === "trip")) {
      r.state = "normal";
      r.cooldown = pickIn(r.rng, DRAW.recoverCooldown);
    }
    return;
  }
  const { boost, trip, events } = DRAW;
  const eligible = state.elapsed > events.afterSec && r.x < DRAW.trackLen - events.finishBuffer && r.cooldown <= 0;
  if (field.hasWinner || !eligible) return;

  const gap = field.lead - r.x;
  const boostChance = (field.spurt ? boost.spurtChance : boost.chance) + (gap > boost.trailingGap ? boost.trailingBonus : 0);
  const tripChance = (field.spurt ? trip.spurtChance : trip.chance) + (gap < trip.leadingGap ? trip.leadingBonus : 0);
  const roll = nextRandom(r.rng);
  if (roll < boostChance * FIXED_DT) {
    r.state = "boost";
    r.stateTimer = pickIn(r.rng, boost.sec);
    r.boosts += 1;
    emit(state, "runner_boost", { id: r.id });
  } else if (roll < (boostChance + tripChance) * FIXED_DT) {
    r.state = "trip";
    r.stateTimer = pickIn(r.rng, trip.sec);
    r.trips += 1;
    emit(state, "runner_trip", { id: r.id });
  }
}

function runnerSpeed(state, r, { lead, last, hasWinner }) {
  const { wobble, catchUp } = DRAW;
  const speed = r.baseSpeed + Math.sin(state.elapsed * wobble.rate + r.wobblePhase) * wobble.amp;
  // Once someone has won, the rest are hurried home
  if (hasWinner) return speed * DRAW.afterWinnerMult;
  let adjust = 0;
  if (state.elapsed > catchUp.fromSec && state.elapsed < catchUp.toSec) {
    const gap = lead - r.x;
    if (gap > catchUp.gap) adjust = catchUp.bonus;
    else if (gap < catchUp.leadGap && lead - last > catchUp.spread) adjust = -catchUp.leadPenalty;
  }
  const mult = r.state === "boost" ? DRAW.boost.speedMult : r.state === "trip" ? DRAW.trip.speedMult : 1;
  return (speed + adjust) * mult;
}

function trackLeader(state) {
  if (state.finishOrder.length > 0 || state.elapsed <= DRAW.events.afterSec) return;
  const leader = state.runners.reduce((best, r) => (r.x > best.x ? r : best));
  if (leader.id === state.leaderId) return;
  if (state.leaderId) emit(state, "lead_change", { id: leader.id });
  state.leaderId = leader.id;
}

/** Marks who was picked and returns { title, durationSec, rankings, photoFinish } for display and storage. */
export function finalizeDraw(state) {
  if (!state.done) throw new Error("finalizeDraw: race still running");
  const byId = new Map(state.runners.map((r) => [r.id, r]));
  const ordered = state.finishOrder.map((id) => byId.get(id));
  const total = ordered.length;
  const durationSec = total > 0 ? ordered[0].finishTime : 0;
  const rankings = ordered.map((r) => {
    r.gapSec = Number((r.finishTime - durationSec).toFixed(2));
    r.isPicked = state.pickMode === "bottom" ? r.rank > total - state.pickCount : r.rank <= state.pickCount;
    return {
      rank: r.rank,
      nameKo: r.nameKo,
      nameEn: r.nameEn,
      photo: r.photo,
      finishTime: r.finishTime,
      gapSec: r.gapSec,
      trips: r.trips,
      boosts: r.boosts,
      isPicked: r.isPicked
    };
  });
  return { title: state.title, durationSec, rankings, photoFinish: isPhotoFinishRecord(rankings) };
}

/** True when 1st/2nd, or the last-safe/first-picked pair, finished within DRAW.photoFinishSec. Accepts stored records. */
export function isPhotoFinishRecord(rankings) {
  if (!Array.isArray(rankings) || rankings.length < 2) return false;
  const time = (i) => Number(rankings[i].finishTime) || 0;
  for (let i = 0; i < rankings.length - 1; i++) {
    const decisive = i === 0 || Boolean(rankings[i].isPicked) !== Boolean(rankings[i + 1].isPicked);
    if (decisive && Math.abs(time(i + 1) - time(i)) <= DRAW.photoFinishSec) return true;
  }
  return false;
}
