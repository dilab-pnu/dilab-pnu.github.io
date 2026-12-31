// DI Lab @ PNU — Shared Pure-ESM Building 311 & Campus World Layout Constants / Geometry
// Zero cloudflare:* imports so Workers, clients, and Node tests share a single layout contract.

export const WORLD_MIN_X = -64;
export const WORLD_MAX_X = 63;
export const WORLD_MIN_Z = -64;
export const WORLD_MAX_Z = 63;
export const PERSONAL_MIN_XZ = -32;
export const PERSONAL_MAX_XZ = 31;
export const WORLD_MIN_Y = -8;
export const WORLD_MAX_Y = 31;

// Shared campus ground the public walks through: roads, the south and west plazas, the smoking
// pavilion and the portal pad. Rectangles are inclusive block ranges [x0, x1, z0, z1].
export const PUBLIC_SPACE_RECTS = [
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
export const PUBLIC_SPACE_MARGIN = 1;
export const PUBLIC_SPACE_MIN_Y = 0;
export const PUBLIC_SPACE_MAX_Y = 7;

// True for the public ground itself and the 1-block ring around it, from the ground up to y = 7.
export function isPublicSpaceBuffer(bx, by, bz) {
  if (by < PUBLIC_SPACE_MIN_Y || by > PUBLIC_SPACE_MAX_Y) return false;
  for (const [x0, x1, z0, z1] of PUBLIC_SPACE_RECTS) {
    if (
      bx >= x0 - PUBLIC_SPACE_MARGIN && bx <= x1 + PUBLIC_SPACE_MARGIN &&
      bz >= z0 - PUBLIC_SPACE_MARGIN && bz <= z1 + PUBLIC_SPACE_MARGIN
    ) {
      return true;
    }
  }
  return false;
}

export const ROOM_COLS = [-16, 4];
export const ROOM_Z_WINGS = [-11, 4];
export const FLOOR_YS = [[1, 3], [2, 9]];

export const ROOMS_META = [];
for (const [floorNum, y0] of FLOOR_YS) {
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
        editY1: y0 + 4
      });
    });
  });
}

export const ROOM_IDS = new Set(ROOMS_META.map((r) => r.id));


export function sanitizeWorldId(raw) {
  const s = String(raw || "main").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 42);
  if (!s || s === "main" || s === "main-311") return "main";
  if (s.startsWith("home-") && s.length > 5) return s;
  return "main";
}

export function findRoomEditAt(bx, by, bz) {
  for (const r of ROOMS_META) {
    if (bx >= r.editX0 && bx <= r.editX1 && bz >= r.editZ0 && bz <= r.editZ1 && by >= r.editY0 && by <= r.editY1) {
      return r;
    }
  }
  return null;
}

export function findRoomInteriorAt(x, y, z) {
  for (const r of ROOMS_META) {
    if (x >= r.x0 && x <= r.x1 + 1 && z >= r.z0 && z <= r.z1 + 1 && y >= r.y0 - 0.5 && y <= r.y1 + 1) {
      return r;
    }
  }
  return null;
}

export function isRooftopTerrace(bx, by, bz) {
  return bx >= -18 && bx <= 17 && bz >= -13 && bz <= 13 && by >= 15 && by <= WORLD_MAX_Y;
}

export function isLabBuildingZone(bx, by, bz) {
  const inMain = bx >= -18 && bx <= 17 && bz >= -13 && bz <= 13 && by >= 0 && by <= 14;
  const inStair = bx >= -26 && bx <= -19 && bz >= -5 && bz <= 5 && by >= 0 && by <= 16;
  const inCanopy = bx >= -3 && bx <= 2 && bz >= 14 && bz <= 15 && by >= 2 && by <= 7;
  const inEastEnt = bx === 18 && bz >= -1 && bz <= 1 && by >= 2 && by <= 6;
  const inWestEnt = bx === -27 && bz >= -1 && bz <= 0 && by >= 2 && by <= 6;
  const inNorthEnt = bx >= -1 && bx <= 0 && bz === -14 && by >= 2 && by <= 6;
  const inPavilion = bx >= -29 && bx <= -19 && bz >= 7 && bz <= 16 && by >= 0 && by <= 8;
  return inMain || inStair || inCanopy || inEastEnt || inWestEnt || inNorthEnt || inPavilion;
}

export function blockZoneOf(bx, by, bz) {
  if (isRooftopTerrace(bx, by, bz)) return "rooftop";
  return isLabBuildingZone(bx, by, bz) ? "building" : "outdoor";
}
