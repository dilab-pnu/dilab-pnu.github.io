// MetaLab rules: fixed-tick movement, collisions, companion squad, zone stamps, booth permissions and edits.
// State is plain JSON-safe data. dispatch() and stepMetalab() mutate it and return events for render/ui/net.

import {
  BOOTH_COORDS,
  BOOTH_IDS,
  BOOTH_LIMITS,
  BOOTH_OBSTACLES,
  DOORWAY,
  PARTITION_Z,
  PHYSICS,
  PLAYER_SPAWN,
  RESEARCH_ZONE_IDS,
  ROOM,
  getBoothCenter,
  getBoothLimit,
  isBoothId,
  resolveBoothAccent
} from "./data.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const finiteOr0 = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
// Rounds for storage; `+ 0` turns -0 into 0.
const roundTo = (v, digits) => Number(v.toFixed(digits)) + 0;

// ---------------------------------------------------------------------------
// Fixed-step clock
// ---------------------------------------------------------------------------

export function createFixedStepper({
  fixedDt = PHYSICS.FIXED_DT,
  maxFrame = PHYSICS.MAX_FRAME_DT,
  maxSteps = PHYSICS.MAX_SUBSTEPS
} = {}) {
  const EPS = 1e-9; // absorbs rounding so 120 frames of 1/120 s give exactly 60 ticks
  let acc = 0;
  return {
    /** Runs onTick(fixedDt) zero or more times and returns the number of ticks run. */
    step(frameDt, onTick) {
      acc += clamp(finiteOr0(frameDt), 0, maxFrame);
      let steps = 0;
      while (acc + EPS >= fixedDt && steps < maxSteps) {
        onTick(fixedDt);
        acc = Math.max(0, acc - fixedDt);
        steps += 1;
      }
      // Drop backlog beyond maxSteps instead of letting it snowball on slow devices.
      if (acc + EPS >= fixedDt) acc %= fixedDt;
      return steps;
    },
    reset() {
      acc = 0;
    },
    getAlpha() {
      return clamp(acc / fixedDt, 0, 1);
    }
  };
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const NPC_SPREAD_ANGLES = [0, 0.85, -0.85, 1.55, -1.55, 2.2, -2.2];
const PI_HOME = { x: 0, z: -17.2 };

const facingCorridorYaw = (side) => (side === 0 ? 0 : side > 0 ? -Math.PI / 2 : Math.PI / 2);

function createNpcs(list) {
  const slotCounts = {};
  return list.map((n, idx) => {
    const isPI = n.role === "PI";
    const rawZone = String(n.stationId || n.topic || "").trim().toLowerCase();
    const boothId = isPI ? "pi" : isBoothId(rawZone) ? rawZone : RESEARCH_ZONE_IDS[idx % RESEARCH_ZONE_IDS.length];
    const bc = BOOTH_COORDS[boothId];
    const slot = slotCounts[boothId] || 0;
    slotCounts[boothId] = slot + 1;

    let homeX = PI_HOME.x;
    let homeZ = PI_HOME.z;
    if (!isPI) {
      // The first member stands on the corridor side; the rest fan out around the booth center.
      const ang = NPC_SPREAD_ANGLES[slot % NPC_SPREAD_ANGLES.length];
      homeX = slot === 0 ? bc.x - bc.side * 0.55 : bc.x - bc.side * 1.18 + Math.cos(ang) * 0.45;
      homeZ = slot === 0 ? bc.z : bc.z + Math.sin(ang) * 1.08;
    }
    const homeYaw = isPI ? 0 : facingCorridorYaw(bc.side);
    return {
      id: `npc-${idx}`, // idx matches the host's npcs[] order
      boothId,
      isPI,
      homeX,
      homeZ,
      homeYaw,
      x: homeX,
      y: 0,
      z: homeZ,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: homeYaw,
      phase: idx * 0.7,
      moving: false,
      squadState: "idle" // idle | follow | carried | thrown | return
    };
  });
}

const emptyBooth = (accent) => ({ accent, items: [], note: "", owners: [], updatedBy: "", updatedAt: 0 });

export function createMetalabState({ npcs = [], stations = [] } = {}) {
  const booths = {};
  for (const id of BOOTH_IDS) booths[id] = emptyBooth(resolveBoothAccent(id, stations));
  return {
    tick: 0,
    mode: "firstPerson", // firstPerson | overview
    doorOpen: false,
    player: { ...PLAYER_SPAWN, vy: 0, onGround: true },
    npcs: createNpcs(Array.isArray(npcs) ? npcs : []),
    squad: [], // npc ids in follow order
    carriedId: null,
    visited: [], // research zone ids
    booths,
    boothLoadStatus: "idle" // idle | loading | loaded | error
  };
}

export function cloneRenderSnapshot(state) {
  const { x, y, z, yaw, pitch } = state.player;
  return {
    tick: state.tick,
    mode: state.mode,
    doorOpen: state.doorOpen,
    player: { x, y, z, yaw, pitch },
    npcs: state.npcs.map((n) => ({
      id: n.id,
      x: n.x,
      y: n.y,
      z: n.z,
      yaw: n.yaw,
      phase: n.phase,
      moving: n.moving,
      squadState: n.squadState
    }))
  };
}

/**
 * Blends positions only; every other field comes from `curr` so mouse look has no added latency.
 * `curr` may be the live state itself, which keeps yaw/pitch fresh on frames that run no tick.
 */
export function interpolateRenderState(prev, curr, alpha) {
  const out = cloneRenderSnapshot(curr);
  if (!prev) return out;
  const t = clamp(alpha, 0, 1);
  const blend = (from, to) => {
    to.x = lerp(from.x, to.x, t);
    to.y = lerp(from.y, to.y, t);
    to.z = lerp(from.z, to.z, t);
  };
  blend(prev.player, out.player);
  out.npcs.forEach((n, i) => {
    if (prev.npcs[i]) blend(prev.npcs[i], n);
  });
  return out;
}

// ---------------------------------------------------------------------------
// Collisions
// ---------------------------------------------------------------------------

/** Room bounds plus the glass partition. Shared by the player, thrown companions and drops. */
function resolveRoomMove(prevX, prevZ, targetX, targetZ, doorOpen, marginX, marginZ) {
  const wallBand = DOORWAY.WALL_BAND;
  let nx = clamp(targetX, -ROOM.HALF_W + marginX, ROOM.HALF_W - marginX);
  let nz = clamp(targetZ, ROOM.Z_NORTH + marginZ, ROOM.Z_SOUTH - marginZ);
  // Axis-separated: never teleport, only stop motion that pushes further into the wall.
  if (Math.abs(prevZ - PARTITION_Z) < wallBand && Math.abs(nx) > DOORWAY.HALF_W) {
    const maxAbsX = Math.max(DOORWAY.HALF_W, Math.abs(prevX));
    nx = Math.sign(nx) * Math.min(Math.abs(nx), maxAbsX);
  }
  if (!doorOpen || Math.abs(nx) > DOORWAY.HALF_W) {
    if (prevZ >= PARTITION_Z && nz < PARTITION_Z + wallBand) {
      nz = Math.max(nz, Math.min(prevZ, PARTITION_Z + wallBand));
    } else if (prevZ < PARTITION_Z && nz > PARTITION_Z - wallBand) {
      nz = Math.min(nz, Math.max(prevZ, PARTITION_Z - wallBand));
    }
  }
  return { x: nx, z: nz };
}

/** Stops a coordinate at the face of [lo, hi] when it enters from outside; inside points may leave freely. */
function stopAtFace(prev, next, lo, hi) {
  if (prev <= lo && next > lo) return lo;
  if (prev >= hi && next < hi) return hi;
  return next;
}

/** Slides a circle of radius r (as an inflated AABB) along the booth divider panels. */
function resolveBoothPanels(prevX, prevZ, targetX, targetZ, r) {
  let nx = targetX;
  let nz = targetZ;
  for (const o of BOOTH_OBSTACLES) {
    if (prevZ > o.minZ - r && prevZ < o.maxZ + r) nx = stopAtFace(prevX, nx, o.minX - r, o.maxX + r);
  }
  for (const o of BOOTH_OBSTACLES) {
    if (nx > o.minX - r && nx < o.maxX + r) nz = stopAtFace(prevZ, nz, o.minZ - r, o.maxZ + r);
  }
  return { x: nx, z: nz };
}

// ---------------------------------------------------------------------------
// Shared transitions
// ---------------------------------------------------------------------------

const squadChanged = (state) => ({ type: "squad-changed", count: state.squad.length + (state.carriedId ? 1 : 0) });
const findNpc = (state, id) => state.npcs.find((n) => n.id === id);
const forwardOf = (yaw) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });

function openDoor(state, events) {
  if (state.doorOpen) return;
  state.doorOpen = true;
  events.push({ type: "door-open" });
}

function markVisited(state, zoneId, events) {
  if (!RESEARCH_ZONE_IDS.includes(zoneId) || state.visited.includes(zoneId)) return;
  state.visited.push(zoneId);
  events.push({ type: "zone-explored", zoneId });
}

function placeCarried(state) {
  const npc = findNpc(state, state.carriedId);
  if (!npc) return;
  const fwd = forwardOf(state.player.yaw);
  npc.x = state.player.x + fwd.x * PHYSICS.CARRY_DIST;
  npc.y = state.player.y + PHYSICS.CARRY_HEIGHT;
  npc.z = state.player.z + fwd.z * PHYSICS.CARRY_DIST;
}

/** Puts an npc at (x, z) swept from the player, so it cannot appear beyond a wall or the glass. */
function placeFromPlayer(state, npc, x, z) {
  const pos = resolveRoomMove(
    state.player.x, state.player.z, x, z, state.doorOpen, PHYSICS.NPC_MARGIN_X, PHYSICS.NPC_MARGIN_Z
  );
  npc.x = pos.x;
  npc.z = pos.z;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function teleport(state, boothId) {
  if (!isBoothId(boothId)) return [];
  const events = [];
  const bc = BOOTH_COORDS[boothId];
  openDoor(state, events);
  Object.assign(state.player, {
    x: bc.side === 0 ? 0 : bc.x - bc.side * PHYSICS.TELEPORT_OFFSET_X,
    y: 0,
    z: bc.side === 0 ? bc.z + PHYSICS.TELEPORT_OFFSET_PI_Z : bc.z,
    vy: 0,
    onGround: true,
    yaw: facingCorridorYaw(bc.side),
    pitch: 0
  });
  placeCarried(state);
  // The render loop must set prev = curr, otherwise one frame streaks across the lab.
  events.push({ type: "render-sync" });
  markVisited(state, boothId, events);
  return events;
}

function setMode(state, mode) {
  if (mode !== "firstPerson" && mode !== "overview") throw new Error(`Unknown MetaLab mode: ${mode}`);
  if (state.mode === mode) return [];
  const events = [];
  if (mode === "overview") {
    openDoor(state, events);
    Object.assign(state.player, { y: 0, vy: 0, onGround: true });
  }
  state.mode = mode;
  events.push({ type: "mode-changed", mode });
  return events;
}

function whistle(state) {
  const joined = [];
  for (const npc of state.npcs) {
    if (npc.isPI || (npc.squadState !== "idle" && npc.squadState !== "return")) continue;
    if (Math.hypot(npc.x - state.player.x, npc.z - state.player.z) > PHYSICS.WHISTLE_RADIUS) continue;
    npc.squadState = "follow";
    state.squad.push(npc.id);
    joined.push(npc.id);
  }
  const events = [{ type: "whistle", joined }];
  if (joined.length > 0) events.push(squadChanged(state));
  return events;
}

function pickUp(state, npcId) {
  const npc = findNpc(state, npcId);
  if (!npc || npc.isPI || state.carriedId) return [];
  state.squad = state.squad.filter((id) => id !== npc.id);
  state.carriedId = npc.id;
  Object.assign(npc, { squadState: "carried", moving: false, vx: 0, vy: 0, vz: 0 });
  placeCarried(state);
  return [{ type: "npc-picked-up", npcId: npc.id }, squadChanged(state)];
}

function throwCompanion(state) {
  const id = state.carriedId || state.squad.shift();
  if (!id) return [];
  state.carriedId = null;
  const npc = findNpc(state, id);
  const { player } = state;
  const fwd = forwardOf(player.yaw);
  placeFromPlayer(
    state, npc, player.x + fwd.x * PHYSICS.THROW_START_DIST, player.z + fwd.z * PHYSICS.THROW_START_DIST
  );
  Object.assign(npc, {
    squadState: "thrown",
    moving: false,
    y: PHYSICS.THROW_START_HEIGHT,
    vx: fwd.x * PHYSICS.THROW_SPEED,
    vy: PHYSICS.THROW_LIFT,
    vz: fwd.z * PHYSICS.THROW_SPEED
  });
  return [{ type: "npc-thrown", npcId: id }, squadChanged(state)];
}

/** Q key: sets the carried companion down and sends the whole squad back to their booths. */
function dropAll(state) {
  const released = state.squad.slice();
  const carried = findNpc(state, state.carriedId);
  if (carried) {
    placeFromPlayer(state, carried, carried.x, carried.z);
    carried.y = 0;
    released.push(carried.id);
  }
  if (released.length === 0) return [];
  for (const id of released) findNpc(state, id).squadState = "return";
  state.squad = [];
  state.carriedId = null;
  return [{ type: "squad-released", npcIds: released }, squadChanged(state)];
}

function setBoothLoadStatus(state, { status, booths }) {
  if (!["idle", "loading", "loaded", "error"].includes(status)) {
    throw new Error(`Unknown booth load status: ${status}`);
  }
  if (status !== "loaded") {
    state.boothLoadStatus = status;
    return [{ type: "booth-load-status", status }];
  }
  // "loaded" without data would unlock saving over content we never saw, so it counts as a failure.
  if (!booths || typeof booths !== "object" || Array.isArray(booths)) {
    state.boothLoadStatus = "error";
    return [{ type: "booth-load-status", status: "error" }];
  }
  const events = [];
  for (const boothId of BOOTH_IDS) {
    const src = Object.hasOwn(booths, boothId) ? booths[boothId] : null;
    const next = emptyBooth(state.booths[boothId].accent);
    if (src) {
      next.items = (Array.isArray(src.items) ? src.items : []).filter((it) => it && it.kind !== "object");
      next.note = src.note || "";
      next.owners = Array.isArray(src.owners) ? src.owners.slice() : [];
      next.updatedBy = src.updatedBy || "";
      next.updatedAt = finiteOr0(src.updatedAt);
    }
    state.booths[boothId] = next;
    events.push({ type: "booth-changed", boothId });
  }
  state.boothLoadStatus = "loaded";
  events.push({ type: "booth-load-status", status: "loaded" });
  return events;
}

/** Local booth edits. The caller checks canEditBooth first; the server re-checks on save. */
function editBooth(state, action) {
  const { boothId } = action;
  const reject = (reason) => [{ type: "booth-edit-rejected", boothId, reason }];
  if (!isBoothId(boothId)) return reject("unknown-booth");
  // Edits made before the server copy arrives would be overwritten by it.
  if (state.boothLoadStatus !== "loaded") return reject("not-loaded");
  const booth = state.booths[boothId];

  if (action.type === "placeBoothItem") {
    const bc = BOOTH_COORDS[boothId];
    const res = placeBoothItem({
      boothId,
      items: booth.items,
      item: { x: state.player.x - bc.x, z: state.player.z - bc.z, ...action.item }
    });
    if (!res.ok) return reject(res.reason);
    booth.items = res.items;
  } else if (action.type === "removeLastBoothItem") {
    if (booth.items.length === 0) return reject("empty");
    booth.items = booth.items.slice(0, -1);
  } else {
    const idx = booth.items.findLastIndex((it) => it.id === "samtanbyme");
    if (idx < 0) return reject("no-screen");
    booth.items = booth.items.map((it, i) => (i === idx ? { ...it, meta: action.meta } : it));
  }
  return [{ type: "booth-changed", boothId }];
}

function markBoothSaved(state, { boothId, updatedAt, updatedBy }) {
  if (!isBoothId(boothId)) return [];
  const booth = state.booths[boothId];
  booth.updatedAt = finiteOr0(updatedAt);
  booth.updatedBy = updatedBy || "";
  return [{ type: "booth-saved", boothId }];
}

/**
 * Applies one player/UI/network action and returns the resulting events.
 *
 * look {dYaw, dPitch} | teleport {boothId} | openDoor | setMode {mode} | whistle | pickUp {npcId} |
 * throw | drop | setBoothLoadStatus {status, booths?} | placeBoothItem {boothId, item} |
 * removeLastBoothItem {boothId} | setBoothScreen {boothId, meta} | boothSaved {boothId, updatedAt, updatedBy}
 */
export function dispatch(state, action) {
  switch (action.type) {
    case "look": {
      const { player } = state;
      player.yaw += finiteOr0(action.dYaw);
      player.pitch = clamp(player.pitch + finiteOr0(action.dPitch), -PHYSICS.PITCH_LIMIT, PHYSICS.PITCH_LIMIT);
      return [];
    }
    case "teleport":
      return teleport(state, action.boothId);
    case "openDoor": {
      const events = [];
      openDoor(state, events);
      return events;
    }
    case "setMode":
      return setMode(state, action.mode);
    case "whistle":
      return whistle(state);
    case "pickUp":
      return pickUp(state, action.npcId);
    case "throw":
      return throwCompanion(state);
    case "drop":
      return dropAll(state);
    case "setBoothLoadStatus":
      return setBoothLoadStatus(state, action);
    case "placeBoothItem":
    case "removeLastBoothItem":
    case "setBoothScreen":
      return editBooth(state, action);
    case "boothSaved":
      return markBoothSaved(state, action);
    default:
      throw new Error(`Unknown MetaLab action: ${action.type}`);
  }
}

// ---------------------------------------------------------------------------
// Simulation tick
// ---------------------------------------------------------------------------

function stepPlayer(state, input, dt, events) {
  const { player } = state;
  const forward = finiteOr0(input.forward);
  const right = finiteOr0(input.right);
  const mag = Math.hypot(forward, right);
  if (mag > 0.01) {
    // Diagonals are normalized; an analog stick below full tilt stays proportional.
    const dist = ((input.sprint ? PHYSICS.SPRINT_SPEED : PHYSICS.WALK_SPEED) * dt) / Math.max(1, mag);
    const sinY = Math.sin(player.yaw);
    const cosY = Math.cos(player.yaw);
    const room = resolveRoomMove(
      player.x,
      player.z,
      player.x + (-sinY * forward + cosY * right) * dist,
      player.z + (-cosY * forward - sinY * right) * dist,
      state.doorOpen,
      PHYSICS.PLAYER_MARGIN_X,
      PHYSICS.PLAYER_MARGIN_Z
    );
    const pos = resolveBoothPanels(player.x, player.z, room.x, room.z, PHYSICS.PLAYER_RADIUS);
    player.x = pos.x;
    player.z = pos.z;
  }

  if (input.jump && player.onGround) {
    player.vy = PHYSICS.JUMP_VELOCITY;
    player.onGround = false;
  }
  if (!player.onGround) {
    player.vy -= PHYSICS.GRAVITY * dt;
    player.y += player.vy * dt;
    if (player.y <= 0) Object.assign(player, { y: 0, vy: 0, onGround: true });
  }

  if (
    Math.abs(player.x) < DOORWAY.AUTO_OPEN_HALF_W &&
    Math.abs(player.z - PARTITION_Z) < DOORWAY.AUTO_OPEN_RANGE
  ) {
    openDoor(state, events);
  }

  for (const zoneId of RESEARCH_ZONE_IDS) {
    const bc = BOOTH_COORDS[zoneId];
    if (Math.hypot(player.x - bc.x, player.z - bc.z) < PHYSICS.ZONE_RADIUS) markVisited(state, zoneId, events);
  }
}

/** Walks an npc toward a point and returns true once it is within stopDist. */
function walkNpc(npc, targetX, targetZ, speed, stopDist, dt) {
  const dx = targetX - npc.x;
  const dz = targetZ - npc.z;
  const dist = Math.hypot(dx, dz);
  npc.y = 0;
  npc.moving = dist > stopDist;
  if (!npc.moving) return true;
  const step = speed * dt;
  // Land exactly on the target on the last step so homecoming cannot stall on rounding error.
  npc.x = step >= dist ? targetX : npc.x + (dx / dist) * step;
  npc.z = step >= dist ? targetZ : npc.z + (dz / dist) * step;
  npc.yaw = Math.atan2(dx, dz);
  npc.phase += dt * PHYSICS.NPC_WALK_PHASE_RATE;
  return false;
}

function stepFollower(state, npc, dt) {
  const { player, squad } = state;
  const slot = squad.indexOf(npc.id) - (squad.length - 1) / 2;
  const ang = player.yaw + Math.PI + slot * PHYSICS.FOLLOW_SPREAD;
  const maxX = ROOM.HALF_W - PHYSICS.NPC_MARGIN_X;
  const tx = clamp(player.x + Math.sin(ang) * PHYSICS.FOLLOW_RADIUS, -maxX, maxX);
  const tz = clamp(
    player.z + Math.cos(ang) * PHYSICS.FOLLOW_RADIUS,
    ROOM.Z_NORTH + PHYSICS.NPC_MARGIN_Z,
    ROOM.Z_SOUTH - PHYSICS.NPC_MARGIN_Z
  );
  const speed = Math.min(
    PHYSICS.FOLLOW_MAX_SPEED,
    PHYSICS.FOLLOW_BASE_SPEED + PHYSICS.FOLLOW_GAIN * Math.hypot(tx - npc.x, tz - npc.z)
  );
  walkNpc(npc, tx, tz, speed, PHYSICS.FOLLOW_STOP_DIST, dt);
}

function stepThrown(state, npc, dt, events) {
  npc.vy -= PHYSICS.THROW_GRAVITY * dt;
  const pos = resolveRoomMove(
    npc.x,
    npc.z,
    npc.x + npc.vx * dt,
    npc.z + npc.vz * dt,
    state.doorOpen,
    PHYSICS.NPC_MARGIN_X,
    PHYSICS.NPC_MARGIN_Z
  );
  npc.x = pos.x;
  npc.z = pos.z;
  npc.y += npc.vy * dt;
  if (npc.y <= 0) {
    Object.assign(npc, { y: 0, vx: 0, vy: 0, vz: 0, squadState: "idle" });
    events.push({ type: "npc-landed", npcId: npc.id, x: npc.x, z: npc.z });
  }
}

/**
 * Advances the simulation by one fixed tick.
 * input: { forward, right } in [-1, 1], sprint, jump. Latch short jump taps until a tick consumes them.
 */
export function stepMetalab(state, input, dt = PHYSICS.FIXED_DT) {
  const events = [];
  state.tick += 1;
  if (state.mode === "firstPerson") stepPlayer(state, input || {}, dt, events);
  placeCarried(state);
  for (const npc of state.npcs) {
    if (npc.squadState === "follow") {
      stepFollower(state, npc, dt);
    } else if (npc.squadState === "thrown") {
      stepThrown(state, npc, dt, events);
    } else if (npc.squadState === "return" && walkNpc(npc, npc.homeX, npc.homeZ, PHYSICS.NPC_RETURN_SPEED, 0, dt)) {
      npc.squadState = "idle";
      npc.yaw = npc.homeYaw;
      events.push({ type: "npc-home", npcId: npc.id });
    }
  }
  return events;
}

// ---------------------------------------------------------------------------
// Booth permissions and edit rules
// ---------------------------------------------------------------------------

export function nearestBoothId(x, z) {
  const distTo = (id) => Math.hypot(x - getBoothCenter(id).x, z - getBoothCenter(id).z);
  return BOOTH_IDS.reduce((best, id) => (distTo(id) < distTo(best) ? id : best));
}

// Same normalization as normRosterKey in workers/shared/roster.js (parity is covered by tests).
function normNameKey(s) {
  return String(s || "")
    .replace(/\s*\([^)]*\)\s*/g, "")
    .replace(/[\s_-]+/g, "")
    .toLowerCase();
}

/**
 * Client mirror of the server's canEditBoothWithRoster; UI gating only, the server stays authoritative.
 *
 * identity:      { ok, isAdmin, login, linkedMemberName }. `name` (GitHub display name) is never read.
 * roster:        projected roster with boothIds[].
 * defaultOwners: member names from GET /api/metalab-booths, as { [boothId]: names } or one booth's names.
 *                Derived from the server roster, so only the linked member name can match.
 * customOwners:  admin-delegated owners of this booth (`booth.owners`): linked name or exact login.
 */
export function canEditBooth({ boothId, identity, roster, defaultOwners, customOwners }) {
  if (!identity || !identity.ok) return false;
  if (identity.isAdmin) return true;
  const bid = String(boothId || "").trim().toLowerCase();
  if (!isBoothId(bid)) return false;

  const linkedKey = normNameKey(identity.linkedMemberName);
  const isLinkedName = (name) => Boolean(linkedKey) && normNameKey(name) === linkedKey;

  const member = (Array.isArray(roster) ? roster : []).find((m) => m && m.active !== false && isLinkedName(m.nameKo));
  if (member && Array.isArray(member.boothIds) && member.boothIds.includes(bid)) return true;

  const defaults = Array.isArray(defaultOwners) ? defaultOwners : defaultOwners && defaultOwners[bid];
  if (Array.isArray(defaults) && defaults.some(isLinkedName)) return true;

  const login = String(identity.login || "").trim().toLowerCase();
  return (Array.isArray(customOwners) ? customOwners : []).some((entry) => {
    const raw = String(entry || "").trim();
    return Boolean(raw) && ((Boolean(login) && raw.toLowerCase() === login) || isLinkedName(raw));
  });
}

/** Saving replaces the whole booth, so it stays blocked (admins included) until the server copy is loaded. */
export function canSaveBooth({ loadStatus, canEdit }) {
  return loadStatus === "loaded" && canEdit === true;
}

/** Returns { ok, items, reason? } without mutating the input. Coordinates are relative to the booth center. */
export function placeBoothItem({ boothId, items, item }) {
  const current = Array.isArray(items) ? items : [];
  const reject = (reason) => ({ ok: false, reason, items: current });
  if (!isBoothId(boothId)) return reject("unknown-booth");
  if (!item || !item.id) return reject("invalid-item");
  if (current.length >= BOOTH_LIMITS.MAX_ITEMS) return reject("limit");
  const { maxX, maxZ } = getBoothLimit(boothId);
  const placed = {
    kind: item.kind || "prop",
    id: String(item.id),
    x: clamp(roundTo(finiteOr0(item.x), 2), -maxX, maxX),
    y: clamp(roundTo(finiteOr0(item.y), 2), 0, BOOTH_LIMITS.MAX_Y),
    z: clamp(roundTo(finiteOr0(item.z), 2), -maxZ, maxZ),
    rotY: roundTo(finiteOr0(item.rotY), 3)
  };
  if (item.meta) placed.meta = item.meta;
  return { ok: true, items: [...current, placed] };
}

/** True when the server's booth is not the version this client loaded. A booth with no row counts as 0. */
export function detectBoothConflict({ loadedUpdatedAt, serverUpdatedAt }) {
  return Number(loadedUpdatedAt || 0) !== Number(serverUpdatedAt || 0);
}
