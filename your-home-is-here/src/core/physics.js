// Your Home Is Here — fixed-step player physics.
//
// The player is an axis-aligned box, moved one axis at a time against voxels and solid boxes
// (static furniture, placed props, closed doors). stepPlayerPhysics advances state.player by one
// tick and returns what happened as plain events; it never touches rendering, sound or network.

import {
  COYOTE_TIME_SEC,
  DOOR_BLOCK_OPEN_AMT,
  DOOR_SWING_RATE,
  ELEVATOR_BLOCK_OPEN_AMT,
  FALL_DEATH_HEIGHT,
  FIXED_DT,
  FLY_CLIMB_EASE,
  FLY_CLIMB_SPEED,
  FLY_SPEED,
  FLY_SPRINT_SPEED,
  GRAVITY,
  JUMP_BUFFER_SEC,
  JUMP_VELOCITY,
  KNOCKBACK_DAMPING,
  KNOCKBACK_LIFT,
  KNOCKBACK_SPEED,
  MAIN_SPAWN_Z,
  MAX_FRAME_DT,
  MAX_SUBSTEPS,
  PERSONAL_SPAWN_Z,
  PLAYER_EYE_HEIGHT,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  SPAWN_PITCH,
  SPAWN_Y,
  SPRINT_SPEED,
  STEP_OFFSET_DAMPING,
  TERMINAL_VELOCITY,
  VEHICLE_MAP,
  WALK_SPEED
} from "../data/constants.js";
import { WORLD_MAX_Y, WORLD_MIN_Y, isPersonalWorldId } from "../data/world-layout.js";
import { ELEVATOR_DOORWAYS, getCachedPropAabb, getWorldQuery } from "./world-data.js";

const TIME_EPS = 1e-9;
// Boxes must overlap by more than this vertically, so standing exactly on top is not a collision.
const BOX_SKIN = 0.001;
const CELL_SKIN = 0.0005;
// Space left between the player and the surface that stopped them.
const CONTACT_GAP = 0.001;
// One sweep never moves further than this. It is below the body width (0.56), so any solid in the
// way still overlaps the body at the end of the sweep and cannot be skipped over.
const MAX_SWEEP = 0.45;

// Runs a fixed-dt simulation from variable frame times. Time beyond maxFrame / maxSteps is dropped,
// so a long stall slows the game down instead of causing a burst of catch-up ticks.
function createFixedStepper({ fixedDt = FIXED_DT, maxFrame = MAX_FRAME_DT, maxSteps = MAX_SUBSTEPS } = {}) {
  let acc = 0;
  return {
    step(frameDt, onTick) {
      if (!(frameDt > 0)) return 0;
      acc += Math.min(frameDt, maxFrame);
      let steps = 0;
      while (acc >= fixedDt - TIME_EPS && steps < maxSteps) {
        onTick(fixedDt);
        acc = Math.max(0, acc - fixedDt);
        steps++;
      }
      if (acc >= fixedDt) acc %= fixedDt;
      return steps;
    },
    reset() {
      acc = 0;
    },
    getAlpha() {
      return Math.min(1, acc / fixedDt);
    }
  };
}

function getSpawnPoint(worldId) {
  return { x: 0, y: SPAWN_Y, z: isPersonalWorldId(worldId) ? PERSONAL_SPAWN_Z : MAIN_SPAWN_Z, yaw: 0, pitch: SPAWN_PITCH };
}

function createPlayer(worldId) {
  return {
    ...getSpawnPoint(worldId),
    vx: 0,
    vy: 0,
    vz: 0,
    kx: 0,
    kz: 0,
    onGround: true,
    isFlying: false,
    jumpHeld: false,
    jumpBuffer: 0,
    coyoteTimer: 0,
    stepOffset: 0,
    fallPeakY: SPAWN_Y,
    teleportSeq: 0,
    radius: PLAYER_RADIUS,
    height: PLAYER_HEIGHT,
    eyeHeight: PLAYER_EYE_HEIGHT
  };
}

function teleportPlayer(state, { x, y, z, yaw = state.player.yaw, pitch = state.player.pitch }) {
  Object.assign(state.player, {
    x,
    y,
    z,
    yaw,
    pitch,
    vx: 0,
    vy: 0,
    vz: 0,
    kx: 0,
    kz: 0,
    onGround: true,
    isFlying: false,
    jumpBuffer: 0,
    coyoteTimer: 0,
    stepOffset: 0,
    fallPeakY: y,
    teleportSeq: state.player.teleportSeq + 1
  });
}

// The only way back to the spawn point, used by void falls, lethal falls, knock-outs and resets.
function respawnPlayer(state) {
  state.sitting = null;
  teleportPlayer(state, getSpawnPoint(state.currentWorldId));
}

// The shove lives in kx / kz, apart from the walking velocity that input overwrites every tick.
function applyKnockback(state, fromX, fromZ) {
  const { player } = state;
  const dx = player.x - fromX;
  const dz = player.z - fromZ;
  const len = Math.hypot(dx, dz) || 1;
  player.kx = (dx / len) * KNOCKBACK_SPEED;
  player.kz = (dz / len) * KNOCKBACK_SPEED;
  player.vy = Math.max(player.vy, KNOCKBACK_LIFT);
  player.onGround = false;
}

function evaluateFallDamage({ peakY, landY, fallDeath = false }) {
  const fallHeight = Math.max(0, peakY - landY);
  const lethal = fallHeight >= FALL_DEATH_HEIGHT - 1e-9;
  return { fallHeight, lethal, dies: Boolean(fallDeath) && lethal };
}

// A closing door only becomes solid once it has swung most of the way shut, so a player
// standing in the doorway when it starts closing can still step clear.
function isDoorBlocking(d) {
  return !d.isOpen && d.openAmt < DOOR_BLOCK_OPEN_AMT;
}

function isFacingPoint(player, x, z, maxDist) {
  const dx = x - player.x;
  const dz = z - player.z;
  const dist = Math.hypot(dx, dz);
  if (dist > maxDist) return false;
  if (dist < 0.05) return true;
  return (dx * -Math.sin(player.yaw) + dz * -Math.cos(player.yaw)) / dist > 0.5;
}

function bodyOverlapsBox(player, px, py, pz, c) {
  const r = player.radius;
  return (
    px + r > c.minX && px - r < c.maxX &&
    py + player.height - BOX_SKIN > c.minY && py + BOX_SKIN < c.maxY &&
    pz + r > c.minZ && pz - r < c.maxZ
  );
}

function blockOverlapsPlayer(state, bx, by, bz) {
  const { player } = state;
  return bodyOverlapsBox(player, player.x, player.y, player.z, {
    minX: bx,
    maxX: bx + 1,
    minY: by,
    maxY: by + 1,
    minZ: bz,
    maxZ: bz + 1
  });
}

function propOverlapsPlayer(state, entry) {
  if (entry.def.walkable) return false;
  const { player } = state;
  return bodyOverlapsBox(player, player.x, player.y, player.z, getCachedPropAabb(entry));
}

// Every solid box of the moment. A box the player is already inside is left out: a door that shut
// on them or furniture set down on them must let them walk out instead of trapping them.
function collectSolidBoxes(state, isPersonal) {
  const { player, placedProps, grabbedPropId, roomDoors, elevator } = state;
  const boxes = [];
  const add = (c) => {
    if (!bodyOverlapsBox(player, player.x, player.y, player.z, c)) boxes.push(c);
  };
  for (const p of placedProps) {
    if (p.id === grabbedPropId) continue;
    if (p.def && p.def.walkable) continue;
    add(getCachedPropAabb(p));
  }
  if (isPersonal) return boxes;
  for (const c of state.staticColliders) add(c);
  for (const d of roomDoors) {
    if (!isDoorBlocking(d)) continue;
    add(d);
  }
  for (const d of ELEVATOR_DOORWAYS) {
    if (elevator.busy || elevator.openAmt[d.floor] <= ELEVATOR_BLOCK_OPEN_AMT) add(d);
  }
  return boxes;
}

// Collision queries for one tick. `query` needs { getBlockAt, bounds, isPersonal }.
function bindPhysics(state, query = getWorldQuery(state.world)) {
  const { player } = state;
  const { getBlockAt, bounds } = query;
  const boxes = collectSolidBoxes(state, query.isPersonal);

  // Calls visit(x, y, z) for each solid cell the body would touch; stops when it returns true.
  function someSolidCell(px, py, pz, visit) {
    const r = player.radius;
    const maxX = Math.floor(px + r);
    const maxY = Math.floor(py + player.height - CELL_SKIN);
    const maxZ = Math.floor(pz + r);
    for (let y = Math.floor(py + CELL_SKIN); y <= maxY; y++) {
      for (let x = Math.floor(px - r); x <= maxX; x++) {
        for (let z = Math.floor(pz - r); z <= maxZ; z++) {
          if (getBlockAt(x, y, z) && visit(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  function hitsBlock(px, py, pz) {
    return someSolidCell(px, py, pz, () => true);
  }

  function collidesAt(px, py, pz) {
    return hitsBlock(px, py, pz) || boxes.some((c) => bodyOverlapsBox(player, px, py, pz, c));
  }

  // Top of the highest surface the body sinks into at nextY.
  function getLandingSurfaceY(px, nextY, pz) {
    let top = -Infinity;
    someSolidCell(px, nextY, pz, (_x, y) => {
      top = Math.max(top, y + 1);
      return false;
    });
    for (const c of boxes) {
      if (bodyOverlapsBox(player, px, nextY, pz, c)) top = Math.max(top, c.maxY);
    }
    return top === -Infinity ? nextY : top;
  }

  // Highest feet position that keeps the head under whatever it hits at nextY.
  function getCeilingY(px, nextY, pz) {
    let bottom = Infinity;
    someSolidCell(px, nextY, pz, (_x, y) => {
      bottom = Math.min(bottom, y);
      return false;
    });
    for (const c of boxes) {
      if (bodyOverlapsBox(player, px, nextY, pz, c)) bottom = Math.min(bottom, c.minY);
    }
    return bottom === Infinity ? nextY : Math.max(player.y, bottom - player.height - CONTACT_GAP);
  }

  function canStepUpOntoStair(nx, py, nz) {
    if (collidesAt(nx, py + 1 + BOX_SKIN, nz)) return false;
    const r = player.radius;
    const footY = Math.floor(py + 0.05);
    for (let x = Math.floor(nx - r); x <= Math.floor(nx + r); x++) {
      for (let z = Math.floor(nz - r); z <= Math.floor(nz + r); z++) {
        if (getBlockAt(x, footY, z) === "stairs") return true;
      }
    }
    return false;
  }

  // Where the body touches the obstacle it would overlap at (nx, nz), measured along one axis.
  function contactPosition(axis, nx, nz, dir) {
    const r = player.radius;
    const target = axis === "x" ? nx : nz;
    let limit = target;
    const stopAt = (nearFace, farFace) => {
      limit = dir > 0 ? Math.min(limit, nearFace - r - CONTACT_GAP) : Math.max(limit, farFace + r + CONTACT_GAP);
    };
    if (hitsBlock(nx, player.y, nz)) {
      const cell = Math.floor(target + dir * r);
      stopAt(cell, cell + 1);
    }
    for (const c of boxes) {
      if (!bodyOverlapsBox(player, nx, player.y, nz, c)) continue;
      if (axis === "x") stopAt(c.minX, c.maxX);
      else stopAt(c.minZ, c.maxZ);
    }
    // Never move backwards, e.g. when a block was placed into the player.
    return dir > 0 ? Math.max(player[axis], limit) : Math.min(player[axis], limit);
  }

  // Returns "" when the way was clear, "step" after climbing a stair, "wall" when stopped.
  function moveHorizontal(axis, delta) {
    if (delta === 0) return "";
    const lo = axis === "x" ? bounds.minX : bounds.minZ;
    const hi = axis === "x" ? bounds.maxX : bounds.maxZ;
    const target = Math.max(lo + 0.5, Math.min(hi - 0.5, player[axis] + delta));
    const nx = axis === "x" ? target : player.x;
    const nz = axis === "z" ? target : player.z;
    if (!collidesAt(nx, player.y, nz)) {
      player[axis] = target;
      return "";
    }
    if (player.onGround && canStepUpOntoStair(nx, player.y, nz)) {
      const stairTop = Math.floor(player.y + 0.05) + 1;
      player.stepOffset = Math.max(-1, player.stepOffset - (stairTop - player.y));
      player.y = stairTop;
      player[axis] = target;
      return "step";
    }
    player[axis] = contactPosition(axis, nx, nz, Math.sign(delta));
    return "wall";
  }

  // Returns true when a floor or ceiling stopped the move.
  function moveVertical(delta) {
    const nextY = player.y + delta;
    if (!collidesAt(player.x, nextY, player.z)) {
      player.y = Math.min(WORLD_MAX_Y + 4, nextY);
      player.onGround = false;
      return false;
    }
    if (delta < 0) {
      player.y = getLandingSurfaceY(player.x, nextY, player.z);
      player.onGround = true;
    } else {
      player.y = getCeilingY(player.x, nextY, player.z);
    }
    return true;
  }

  return { collidesAt, getLandingSurfaceY, getCeilingY, canStepUpOntoStair, moveHorizontal, moveVertical };
}

const collidesAt = (state, px, py, pz, query) => bindPhysics(state, query).collidesAt(px, py, pz);
const getLandingSurfaceY = (state, px, nextY, pz, query) => bindPhysics(state, query).getLandingSurfaceY(px, nextY, pz);
const canStepUpOntoStair = (state, nx, py, nz, query) => bindPhysics(state, query).canStepUpOntoStair(nx, py, nz);

function isBuffActive(buffs) {
  return buffs.tier > 0 && buffs.remainingMs > 0;
}

function getMoveSpeedMult(state) {
  const vehicleMult = VEHICLE_MAP.get(state.vehicleId)?.speedMult ?? 1;
  if (!isBuffActive(state.buffs) || state.buffs.tier < 2) return vehicleMult;
  return vehicleMult * (state.buffs.tier >= 3 ? 1.5 : 1.3);
}

function getJumpBoostMult(state) {
  return isBuffActive(state.buffs) && state.buffs.tier >= 3 ? 1.22 : 1;
}

function decayToZero(value, rate, dt) {
  const next = value * Math.exp(-rate * dt);
  return Math.abs(next) < 0.001 ? 0 : next;
}

function isJumpPressed(player, input) {
  return Boolean(input.jumpPressed || (input.jump && !player.jumpHeld));
}

function applyMoveInput(state, input) {
  const { player } = state;
  const fwd = input.forward || 0;
  const strafe = input.strafe || 0;
  const len = Math.max(1, Math.hypot(fwd, strafe));
  const speed = player.isFlying
    ? (input.sprint ? FLY_SPRINT_SPEED : FLY_SPEED)
    : (input.sprint ? SPRINT_SPEED : WALK_SPEED) * getMoveSpeedMult(state);
  const sinY = Math.sin(player.yaw);
  const cosY = Math.cos(player.yaw);
  player.vx = ((-sinY * fwd + cosY * strafe) / len) * speed;
  player.vz = ((-cosY * fwd - sinY * strafe) / len) * speed;
}

// Returns true when a jump started this tick.
function applyVerticalInput(state, input, jumpPressed, dt) {
  const { player } = state;
  if (player.isFlying) {
    const climb = (input.jump ? FLY_CLIMB_SPEED : 0) - (input.descend ? FLY_CLIMB_SPEED : 0);
    player.vy += (climb - player.vy) * Math.min(1, dt * FLY_CLIMB_EASE);
    if (climb === 0 && Math.abs(player.vy) < 0.02) player.vy = 0;
    player.onGround = false;
    player.jumpBuffer = 0;
    player.coyoteTimer = 0;
    return false;
  }
  player.jumpBuffer = jumpPressed ? JUMP_BUFFER_SEC : Math.max(0, player.jumpBuffer - dt);
  player.coyoteTimer = player.onGround ? COYOTE_TIME_SEC : Math.max(0, player.coyoteTimer - dt);
  const wantsJump = input.jump || player.jumpBuffer > TIME_EPS;
  const jumps = Boolean(wantsJump && (player.onGround || player.coyoteTimer > TIME_EPS));
  if (jumps) {
    player.vy = JUMP_VELOCITY * getJumpBoostMult(state);
    player.onGround = false;
    player.jumpBuffer = 0;
    player.coyoteTimer = 0;
  }
  player.vy = Math.max(TERMINAL_VELOCITY, player.vy - GRAVITY * dt);
  return jumps;
}

// input: { forward, strafe: -1..1, sprint, jump (held), jumpPressed (new press), descend }
// Returns events: jump, step, land { fallHeight, lethal }, flyEnd, respawn { reason }.
function stepPlayerPhysics(state, input, worldQuery = getWorldQuery(state.world), dt = FIXED_DT) {
  const { player } = state;
  const events = [];
  const jumpPressed = isJumpPressed(player, input);
  player.jumpHeld = Boolean(input.jump);
  player.stepOffset = decayToZero(player.stepOffset, STEP_OFFSET_DAMPING, dt);
  if (state.sitting || state.elevator.busy) return events;

  const wasGrounded = player.onGround;
  // Taken before the move, so walking off a ledge counts the full height of the ledge.
  if (wasGrounded || player.isFlying) player.fallPeakY = player.y;

  applyMoveInput(state, input);
  if (applyVerticalInput(state, input, jumpPressed, dt)) events.push({ type: "jump" });

  const body = bindPhysics(state, worldQuery);
  const dy = player.vy * dt;
  const longest = Math.max(Math.abs(player.vx + player.kx), Math.abs(player.vz + player.kz), Math.abs(player.vy)) * dt;
  const sweeps = Math.max(1, Math.ceil(longest / MAX_SWEEP));
  let verticalStopped = false;
  for (let i = 0; i < sweeps; i++) {
    for (const [axis, v, k] of [["x", "vx", "kx"], ["z", "vz", "kz"]]) {
      const outcome = body.moveHorizontal(axis, ((player[v] + player[k]) * dt) / sweeps);
      if (outcome === "step") events.push({ type: "step" });
      if (outcome === "wall") {
        player[v] = 0;
        player[k] = 0;
      }
    }
    if (!verticalStopped && dy !== 0) verticalStopped = body.moveVertical(dy / sweeps);
  }
  player.kx = decayToZero(player.kx, KNOCKBACK_DAMPING, dt);
  player.kz = decayToZero(player.kz, KNOCKBACK_DAMPING, dt);

  if (verticalStopped) player.vy = 0;
  if (!player.onGround) {
    player.fallPeakY = Math.max(player.fallPeakY, player.y);
  } else if (player.isFlying) {
    player.isFlying = false;
    player.fallPeakY = player.y;
    events.push({ type: "flyEnd" });
  } else if (!wasGrounded) {
    const { fallHeight, lethal, dies } = evaluateFallDamage({
      peakY: player.fallPeakY,
      landY: player.y,
      fallDeath: state.fallDeath
    });
    player.fallPeakY = player.y;
    events.push({ type: "land", fallHeight, lethal });
    if (dies) {
      respawnPlayer(state);
      events.push({ type: "respawn", reason: "fall" });
    }
  }

  if (player.y < WORLD_MIN_Y - 10) {
    respawnPlayer(state);
    events.push({ type: "respawn", reason: "void" });
  }
  return events;
}

function easeToward(current, target, dt) {
  const next = current + (target - current) * Math.min(1, dt * DOOR_SWING_RATE);
  return Math.abs(target - next) < 0.002 ? target : next;
}

function stepDoors(state, dt = FIXED_DT) {
  for (const d of state.roomDoors) d.openAmt = easeToward(d.openAmt, d.isOpen ? 1 : 0, dt);
  const { elevator } = state;
  for (const { floor } of ELEVATOR_DOORWAYS) {
    const isOpen = !elevator.busy && elevator.doorOpen[floor];
    elevator.openAmt[floor] = easeToward(elevator.openAmt[floor], isOpen ? 1 : 0, dt);
  }
}

function snapshotPlayer({ x, y, z, stepOffset, teleportSeq }) {
  return { x, y, z, stepOffset, teleportSeq };
}

// Render pose between two ticks. Position blends; view angles are always the latest so looking
// around has no added delay. After a teleport the old position is ignored.
function interpolatePlayer(prev, curr, alpha) {
  const from = prev.teleportSeq === curr.teleportSeq ? prev : curr;
  const mix = (key) => from[key] + (curr[key] - from[key]) * alpha;
  return {
    x: mix("x"),
    y: mix("y"),
    z: mix("z"),
    stepOffset: mix("stepOffset"),
    yaw: curr.yaw,
    pitch: curr.pitch
  };
}

export {
  createFixedStepper,
  createPlayer,
  teleportPlayer,
  respawnPlayer,
  applyKnockback,
  evaluateFallDamage,
  isDoorBlocking,
  isFacingPoint,
  blockOverlapsPlayer,
  propOverlapsPlayer,
  collidesAt,
  getLandingSurfaceY,
  canStepUpOntoStair,
  isBuffActive,
  getMoveSpeedMult,
  getJumpBoostMult,
  isJumpPressed,
  stepPlayerPhysics,
  stepDoors,
  snapshotPlayer,
  interpolatePlayer
};
