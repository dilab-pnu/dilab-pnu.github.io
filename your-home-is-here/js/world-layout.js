// Your Home Is Here — Shared Building 311 & Campus World Layout Constants / Geometry (Classic Script)
// Mirrors workers/shared/world-layout.js (verified by automated parity test in workers/shared/world-layout.test.mjs).
(function () {
  const WORLD_MIN_X = -64;
  const WORLD_MAX_X = 63;
  const WORLD_MIN_Z = -64;
  const WORLD_MAX_Z = 63;
  const PERSONAL_MIN_XZ = -32;
  const PERSONAL_MAX_XZ = 31;
  const WORLD_MIN_Y = -8;
  const WORLD_MAX_Y = 31;

  // Shared campus ground the public walks through: roads, the south and west plazas, the smoking
  // pavilion and the portal pad. Rectangles are inclusive block ranges [x0, x1, z0, z1].
  const PUBLIC_SPACE_RECTS = [
    [-2, 1, 16, 40],     // south walkway
    [-2, 1, -36, -15],   // north walkway
    [19, 24, -1, 1],     // east walkway
    [-44, -28, -1, 1],   // west walkway
    [-36, 41, 20, 24],   // south campus avenue
    [21, 24, -18, 20],   // east access lane
    [-6, 5, 30, 36],     // south garden plaza
    [-16, 16, 32, 34],   // south garden cross path
    [-40, -33, -4, 4],   // west fountain plaza
    [-37, -36, -14, 14], // west park promenade
    [-29, -19, 7, 16],   // smoking pavilion
    [-29, -27, 1, 8],    // covered walkway from the west entrance to the pavilion
    [7, 9, 16, 18]       // main portal pad
  ];
  const PUBLIC_SPACE_MARGIN = 1;
  const PUBLIC_SPACE_MIN_Y = 0;
  const PUBLIC_SPACE_MAX_Y = 7;

  function isPublicSpaceBuffer(bx, by, bz) {
    if (by < PUBLIC_SPACE_MIN_Y || by > PUBLIC_SPACE_MAX_Y) return false;
    for (let i = 0; i < PUBLIC_SPACE_RECTS.length; i++) {
      const rect = PUBLIC_SPACE_RECTS[i];
      const x0 = rect[0];
      const x1 = rect[1];
      const z0 = rect[2];
      const z1 = rect[3];
      if (
        bx >= x0 - PUBLIC_SPACE_MARGIN && bx <= x1 + PUBLIC_SPACE_MARGIN &&
        bz >= z0 - PUBLIC_SPACE_MARGIN && bz <= z1 + PUBLIC_SPACE_MARGIN
      ) {
        return true;
      }
    }
    return false;
  }

  const ROOM_COLS = [-16, 4];
  const ROOM_Z_WINGS = [-11, 4];
  const FLOOR_YS = [
    [1, 3],
    [2, 9]
  ];

  const ROOMS_META = [];
  FLOOR_YS.forEach(([floorNum, y0]) => {
    ROOM_Z_WINGS.forEach((z0, wIdx) => {
      ROOM_COLS.forEach((x0, cIdx) => {
        const id = String(floorNum * 100 + (wIdx * 2 + cIdx + 1));
        ROOMS_META.push({
          id,
          label: `ROOM ${id}`,
          floor: floorNum,
          x0,
          x1: x0 + 11,
          z0,
          z1: z0 + 7,
          y0,
          y1: y0 + 3,
          editX0: x0 - 1,
          editX1: x0 + 12,
          editZ0: z0 - 1,
          editZ1: z0 + 8,
          editY0: y0 - 1,
          editY1: y0 + 4,
          doorZ: wIdx === 0 ? -0.96 : 1.96
        });
      });
    });
  });

  const ROOM_IDS = new Set(ROOMS_META.map((r) => r.id));

  const VISITOR_ACCESS_LEVELS = ["view", "members", "all"];
  const VISITOR_ACCESS_LABELS = { view: "구경만", members: "멤버 건축", all: "모두 건축" };

  function normalizeVisitorAccess(access, allowVisitors) {
    if (VISITOR_ACCESS_LEVELS.includes(access)) return access;
    return allowVisitors ? "all" : "view";
  }

  function mergeWorldMeta(base, incoming) {
    const next = Object.assign({}, base, incoming);
    const hasAccess = incoming && VISITOR_ACCESS_LEVELS.includes(incoming.visitorAccess);
    const hasAllow = incoming && typeof incoming.allowVisitors === "boolean";
    if (hasAccess || hasAllow) {
      next.visitorAccess = normalizeVisitorAccess(hasAccess ? incoming.visitorAccess : "", incoming.allowVisitors);
    } else {
      next.visitorAccess = normalizeVisitorAccess(next.visitorAccess, next.allowVisitors);
    }
    next.allowVisitors = next.visitorAccess !== "view";
    return next;
  }

  function sanitizeWorldId(raw) {
    const s = String(raw || "main").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 42);
    if (!s || s === "main" || s === "main-311") return "main";
    if (s.startsWith("home-") && s.length > 5) return s;
    return "main";
  }

  function isPersonalWorldId(worldId) {
    return worldId !== "main" && String(worldId || "").startsWith("home-");
  }

  function getWorldBounds(worldId) {
    if (isPersonalWorldId(worldId)) {
      return {
        minX: PERSONAL_MIN_XZ,
        maxX: PERSONAL_MAX_XZ,
        minZ: PERSONAL_MIN_XZ,
        maxZ: PERSONAL_MAX_XZ
      };
    }
    return {
      minX: WORLD_MIN_X,
      maxX: WORLD_MAX_X,
      minZ: WORLD_MIN_Z,
      maxZ: WORLD_MAX_Z
    };
  }

  function findRoomEditAt(bx, by, bz) {
    for (let i = 0; i < ROOMS_META.length; i++) {
      const r = ROOMS_META[i];
      if (
        bx >= r.editX0 && bx <= r.editX1 &&
        bz >= r.editZ0 && bz <= r.editZ1 &&
        by >= r.editY0 && by <= r.editY1
      ) {
        return r;
      }
    }
    return null;
  }

  function findRoomForPlayer(px, py, pz) {
    const bx = Math.floor(px);
    const by = Math.floor(py + 0.1);
    const bz = Math.floor(pz);
    for (let i = 0; i < ROOMS_META.length; i++) {
      const r = ROOMS_META[i];
      if (bx >= r.x0 && bx <= r.x1 && bz >= r.z0 && bz <= r.z1 && by >= r.y0 && by <= r.y1) {
        return r;
      }
    }
    return null;
  }

  function findRoomInteriorAt(px, py, pz) {
    for (let i = 0; i < ROOMS_META.length; i++) {
      const r = ROOMS_META[i];
      if (px >= r.x0 && px <= r.x1 + 1 && pz >= r.z0 && pz <= r.z1 + 1 && py >= r.y0 - 0.5 && py <= r.y1 + 1) {
        return r;
      }
    }
    return null;
  }

  function isRooftopTerrace(bx, by, bz) {
    return bx >= -18 && bx <= 17 && bz >= -13 && bz <= 13 && by >= 15 && by <= WORLD_MAX_Y;
  }

  function isLabBuildingZone(bx, by, bz) {
    const inMain = bx >= -18 && bx <= 17 && bz >= -13 && bz <= 13 && by >= 0 && by <= 14;
    const inStair = bx >= -26 && bx <= -19 && bz >= -5 && bz <= 5 && by >= 0 && by <= 16;
    const inCanopy = bx >= -3 && bx <= 2 && bz >= 14 && bz <= 15 && by >= 2 && by <= 7;
    const inEastEnt = bx === 18 && bz >= -1 && bz <= 1 && by >= 2 && by <= 6;
    const inWestEnt = bx === -27 && bz >= -1 && bz <= 0 && by >= 2 && by <= 6;
    const inNorthEnt = bx >= -1 && bx <= 0 && bz === -14 && by >= 2 && by <= 6;
    const inPavilion = bx >= -29 && bx <= -19 && bz >= 7 && bz <= 16 && by >= 0 && by <= 8;
    return inMain || inStair || inCanopy || inEastEnt || inWestEnt || inNorthEnt || inPavilion;
  }

  function blockZoneOf(bx, by, bz) {
    if (isRooftopTerrace(bx, by, bz)) return "rooftop";
    return isLabBuildingZone(bx, by, bz) ? "building" : "outdoor";
  }

  window.YHIHWorldLayout = Object.freeze({
    WORLD_MIN_X,
    WORLD_MAX_X,
    WORLD_MIN_Z,
    WORLD_MAX_Z,
    PERSONAL_MIN_XZ,
    PERSONAL_MAX_XZ,
    WORLD_MIN_Y,
    WORLD_MAX_Y,
    PUBLIC_SPACE_RECTS,
    PUBLIC_SPACE_MARGIN,
    PUBLIC_SPACE_MIN_Y,
    PUBLIC_SPACE_MAX_Y,
    ROOM_COLS,
    ROOM_Z_WINGS,
    FLOOR_YS,
    ROOMS_META,
    ROOM_IDS,
    VISITOR_ACCESS_LEVELS,
    VISITOR_ACCESS_LABELS,
    isPublicSpaceBuffer,
    normalizeVisitorAccess,
    mergeWorldMeta,
    sanitizeWorldId,
    isPersonalWorldId,
    getWorldBounds,
    findRoomEditAt,
    findRoomForPlayer,
    findRoomInteriorAt,
    isRooftopTerrace,
    isLabBuildingZone,
    blockZoneOf
  });
})();
