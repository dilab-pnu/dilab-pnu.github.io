// MetaLab static tables: room geometry, booth layout, physics constants, editor limits, terminal copy.
// Pure data (no renderer, no DOM) so Node tests and the browser import the same module.

export const ROOM = Object.freeze({
  WIDTH: 14.4,
  HALF_W: 7.2,
  WALL_H: 4.6,
  Z_SOUTH: 22.0,
  Z_NORTH: -22.0
});

// Glass vestibule partition with a sliding door in the middle.
export const PARTITION_Z = 13.5;

export const DOORWAY = Object.freeze({
  HALF_W: 2.15,
  WALL_BAND: 0.65,
  AUTO_OPEN_HALF_W: 2.5,
  AUTO_OPEN_RANGE: 2.2
});

// side: +1 east wall, -1 west wall, 0 centered (PI office). Accent colors are deliberately absent:
// the host's `stations[].accent` is the single source (see resolveBoothAccent).
export const BOOTH_COORDS = Object.freeze({
  kg:    Object.freeze({ x:  4.2, z:   8.5, side:  1, objId: "zone_kg" }),
  robot: Object.freeze({ x: -4.2, z:   4.5, side: -1, objId: "zone_robot" }),
  aibat: Object.freeze({ x:  4.2, z:   1.0, side:  1, objId: "zone_aibat" }),
  lime:  Object.freeze({ x: -4.2, z:  -3.0, side: -1, objId: "zone_lime" }),
  lmo:   Object.freeze({ x:  4.2, z:  -6.8, side:  1, objId: "zone_lmo" }),
  sac:   Object.freeze({ x: -4.2, z: -10.8, side: -1, objId: "zone_sac" }),
  hpc:   Object.freeze({ x:  4.2, z: -12.6, side:  1, objId: "hpc_rack" }),
  pi:    Object.freeze({ x:  0.0, z: -18.5, side:  0, objId: "" })
});

export const RESEARCH_ZONE_IDS = Object.freeze(["kg", "robot", "aibat", "lime", "lmo", "sac", "hpc"]);
export const BOOTH_IDS = Object.freeze([...RESEARCH_ZONE_IDS, "pi"]);

export function isBoothId(id) {
  return BOOTH_IDS.includes(id);
}

export function getBoothCenter(id) {
  return isBoothId(id) ? BOOTH_COORDS[id] : BOOTH_COORDS.kg;
}

export const FALLBACK_ACCENT = "#64748b";

export function resolveBoothAccent(id, stations) {
  const station = (Array.isArray(stations) ? stations : []).find((s) => s && s.id === id);
  return (station && station.accent) || FALLBACK_ACCENT;
}

// Each research booth has two divider panels (north and south); the corridor side stays open.
export const BOOTH_PANEL = Object.freeze({ OFFSET_Z: 1.84, WIDTH: 5.2, DEPTH: 0.13 });

export const BOOTH_OBSTACLES = Object.freeze(
  RESEARCH_ZONE_IDS.flatMap((boothId) => {
    const { x, z } = BOOTH_COORDS[boothId];
    return [-BOOTH_PANEL.OFFSET_Z, BOOTH_PANEL.OFFSET_Z].map((dz) =>
      Object.freeze({
        boothId,
        minX: x - BOOTH_PANEL.WIDTH / 2,
        maxX: x + BOOTH_PANEL.WIDTH / 2,
        minZ: z + dz - BOOTH_PANEL.DEPTH / 2,
        maxZ: z + dz + BOOTH_PANEL.DEPTH / 2
      })
    );
  })
);

// Distances in meters, speeds in m/s, accelerations in m/s^2, angles in radians.
export const PHYSICS = Object.freeze({
  FIXED_DT: 1 / 60,
  MAX_FRAME_DT: 0.1,
  MAX_SUBSTEPS: 6,

  WALK_SPEED: 5.2,
  SPRINT_SPEED: 8.2,
  JUMP_VELOCITY: 6.2,
  GRAVITY: 17.5,
  PLAYER_RADIUS: 0.35,
  PLAYER_MARGIN_X: 0.65,
  PLAYER_MARGIN_Z: 0.7,
  EYE_HEIGHT: 1.62,
  PITCH_LIMIT: 1.35,

  ZONE_RADIUS: 3.2,
  TELEPORT_OFFSET_X: 2.4,
  TELEPORT_OFFSET_PI_Z: 3.2,

  NPC_MARGIN_X: 0.7,
  NPC_MARGIN_Z: 0.8,
  NPC_WALK_PHASE_RATE: 11,
  NPC_RETURN_SPEED: 4.2,
  WHISTLE_RADIUS: 9.5,
  FOLLOW_RADIUS: 1.9,
  FOLLOW_SPREAD: 0.55,
  FOLLOW_STOP_DIST: 0.25,
  // Chase speed = BASE + GAIN * distance, capped at MAX. Settles ~1.3 m behind the slot at full sprint.
  FOLLOW_BASE_SPEED: 5.4,
  FOLLOW_GAIN: 2.2,
  FOLLOW_MAX_SPEED: 12,

  CARRY_DIST: 1.15,
  CARRY_HEIGHT: 0.55,
  THROW_START_DIST: 0.9,
  THROW_START_HEIGHT: 1.25,
  THROW_SPEED: 9.5,
  THROW_LIFT: 4.8,
  THROW_GRAVITY: 14.0
});

export const PLAYER_SPAWN = Object.freeze({ x: 0, y: 0, z: 19.2, yaw: 0, pitch: 0 });

const RESEARCH_BOOTH_LIMIT = Object.freeze({ maxX: 2.3, maxZ: 1.5 });
const PI_BOOTH_LIMIT = Object.freeze({ maxX: 3.4, maxZ: 2.2 });

export const BOOTH_LIMITS = Object.freeze({
  MAX_ITEMS: 24,
  MAX_Y: 3.0,
  RESEARCH: RESEARCH_BOOTH_LIMIT,
  PI: PI_BOOTH_LIMIT
});

export function getBoothLimit(id) {
  return id === "pi" ? BOOTH_LIMITS.PI : BOOTH_LIMITS.RESEARCH;
}

export const TERMINAL_SCRIPTS = Object.freeze({
  enter: Object.freeze([
    "> CONNECTING TO DI LAB · ROOM 101...",
    "> LOADING YHIH VOXEL ENGINE & SHARED REGISTRY...",
    `> SYNCING ${RESEARCH_ZONE_IDS.length} RESEARCH BOOTHS...`,
    "> NEURAL LINK READY."
  ]),
  wake: Object.freeze([
    "> PROF. KANG OVERRIDE CONFIRMED.",
    "> DISCONNECTING 1ST-PERSON DREAM VIEW...",
    "> SWITCHING TO 3RD-PERSON LAB OVERVIEW."
  ]),
  reenter: Object.freeze([
    "> RE-ESTABLISHING NEURAL LINK...",
    "> ENTERING 1ST-PERSON LAB VIEW."
  ]),
  exit: Object.freeze([
    "> CLOSING ROOM 101 SESSION...",
    "> SAVING EXPLORATION STATE...",
    "> RETURNING TO DI LAB PLAYGROUND HUB."
  ])
});
