// Your Home Is Here — static tables and tuning constants (pure data, no engine or browser access).

const CLIENT_VERSION = "0.5.9";

// Browser storage keys. World-scoped keys get a `_<worldId>` suffix from the caller.
const STORAGE_KEY = "yhih_world_diff_v2";
const PROPS_STORAGE_KEY = "yhih_props_v1";
const PLAYER_NAME_KEY = "yhih_player_name_v1";
const VEHICLE_STORAGE_KEY = "yhih_vehicle_v1";
const CUSTOM_FACE_UV_KEY = "yhih_custom_face_uv_v1";
const GUEST_SESSION_KEY = "yhih_guest_session_v1";
const GUEST_HOME_SLUG_KEY = "yhih_guest_home_slug_v1";
const SMOKE_STYLE_STORAGE_KEY = "yhih_smoke_style_v1";
const PATCH_SEEN_KEY = "yhih_patch_notes_seen_ver";
const LAST_VISIT_KEY_PREFIX = "yhih_last_visit_ms_";

// Fixed-step simulation
const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1;
const MAX_SUBSTEPS = 6;

// Player body
const PLAYER_RADIUS = 0.28;
const PLAYER_HEIGHT = 1.72;
const PLAYER_EYE_HEIGHT = 1.52;

// Movement (blocks, seconds)
const WALK_SPEED = 4.8;
const SPRINT_SPEED = 7.4;
const FLY_SPEED = 8.4;
const FLY_SPRINT_SPEED = 11.5;
const FLY_CLIMB_SPEED = 6.8;
const FLY_CLIMB_EASE = 10;
const JUMP_VELOCITY = 7.4;
const GRAVITY = 20.5;
const TERMINAL_VELOCITY = -24;
const JUMP_BUFFER_SEC = 0.10;
const COYOTE_TIME_SEC = 0.08;
const KNOCKBACK_SPEED = 5.2;
const KNOCKBACK_LIFT = 3.6;
const KNOCKBACK_DAMPING = 6;
const STEP_OFFSET_DAMPING = 14;
const FALL_DEATH_HEIGHT = 20;

// Spawn points: 311 south entrance in the main world, meadow in personal worlds.
const SPAWN_Y = 3.0;
const MAIN_SPAWN_Z = 16.5;
const PERSONAL_SPAWN_Z = 7.0;
const SPAWN_PITCH = -0.04;

const MAX_PLAYER_HP = 10;
const HP_REGEN_SEC = 30.0;

// World streaming and editing
const CHUNK_SIZE = 16;
const VIEW_CHUNK_RADIUS = 3;
const CREATIVE_REACH = 7.5;
const GUEST_BLOCK_TTL_MS = 10 * 60 * 1000;
const UNDO_LIMIT = 15;

// Doors
const DOOR_BLOCK_OPEN_AMT = 0.4;
const ELEVATOR_BLOCK_OPEN_AMT = 0.35;
const DOOR_SWING_RATE = 10;
const ELEVATOR_CLOSE_SEC = 0.36;
const ELEVATOR_OPEN_SEC = 0.26;

// Props
const PROP_CULL_DIST_SQ = 56 * 56;
const PROP_CULL_INTERVAL_MS = 250;
const TAP_SELECT_MAX_MS = 260;
const TAP_SELECT_MAX_MOVE = 12;
const TAP_SELECT_MAX_DIST = 7.5;
const HOLD_DELETE_MS = 650;
const SEAT_TAKEN_RADIUS = 0.55;
const SEAT_TAKEN_HEIGHT = 1.2;
const SEAT_BODY_DROP = 0.42;

const BLOCKS = [
  // Walls and cladding
  { id: "exposed_concrete", name: "노출 콘크리트", label: "ExposedConcrete", cat: "wall" },
  { id: "polished_concrete", name: "폴리싱 콘크리트", label: "PolishedConcrete", cat: "wall" },
  { id: "aluminum_panel", name: "알루미늄 패널", label: "AluminumPanel", cat: "wall" },
  { id: "wall_slate_blue", name: "도장벽 (슬레이트 블루)", label: "SlateBlueWall", cat: "wall" },
  { id: "wall_teal", name: "도장벽 (티얼)", label: "TealWall", cat: "wall" },
  { id: "plaster", name: "백색 석고벽", label: "Plaster", cat: "wall" },
  { id: "beige", name: "베이지 도장벽", label: "Beige", cat: "wall" },
  { id: "concrete_gray", name: "회색 콘크리트", label: "Concrete", cat: "wall" },
  { id: "wood_panel", name: "우드 월패널", label: "WoodPanel", cat: "wall" },
  { id: "brick", name: "적벽돌", label: "Brick", cat: "wall" },
  { id: "stone", name: "자연석", label: "Stone", cat: "wall" },
  // Floors and finishes
  { id: "tile_white", name: "타일 (화이트)", label: "WhiteTile", cat: "floor" },
  { id: "tile_gray", name: "타일 (그레이)", label: "GrayTile", cat: "floor" },
  { id: "tile_black", name: "타일 (블랙)", label: "BlackTile", cat: "floor" },
  { id: "terrazzo", name: "테라조", label: "Terrazzo", cat: "floor" },
  { id: "lab_epoxy", name: "실험실 에폭시 바닥", label: "LabEpoxy", cat: "floor" },
  { id: "oak_floor", name: "오크 마루", label: "OakFloor", cat: "floor" },
  { id: "dark_oak", name: "월넛 마루", label: "DarkOak", cat: "floor" },
  { id: "marble", name: "대리석", label: "Marble", cat: "floor" },
  { id: "slate_tile", name: "슬레이트 타일", label: "SlateTile", cat: "floor" },
  { id: "carpet_teal", name: "카펫 (티얼)", label: "TealCarpet", cat: "floor" },
  { id: "carpet_cream", name: "카펫 (크림)", label: "CreamCarpet", cat: "floor" },
  { id: "stairs", name: "계단", label: "Stairs", cat: "floor", stair: true },
  // Glazing and screens
  { id: "glass", name: "투명 유리", label: "Glass", cat: "glazing", transparent: true },
  { id: "frosted_glass", name: "반투명 유리", label: "FrostedGlass", cat: "glazing", transparent: true },
  { id: "steel_grating", name: "스틸 그레이팅", label: "SteelGrating", cat: "glazing", transparent: true },
  // Lighting and ceiling
  { id: "led_panel", name: "LED 평판 조명", label: "LedPanel", cat: "ceiling", light: true },
  { id: "acoustic_ceiling", name: "흡음 천장재", label: "AcousticCeiling", cat: "ceiling" },
  // Outdoor and roads
  { id: "grass", name: "잔디", label: "Grass", cat: "outdoor" },
  { id: "leaves", name: "조경 수목", label: "Leaves", cat: "outdoor" },
  { id: "asphalt", name: "아스팔트", label: "Asphalt", cat: "outdoor" },
  { id: "road_line_h", name: "차선 (가로)", label: "RoadLineH", cat: "outdoor" },
  { id: "road_line_v", name: "차선 (세로)", label: "RoadLineV", cat: "outdoor" },
  // Legacy blocks: still rendered in saved worlds, hidden from the palette
  { id: "dirt", name: "흙", label: "Dirt", hiddenInInventory: true },
  { id: "sand", name: "모래", label: "Sand", hiddenInInventory: true },
  { id: "moss_stone", name: "이끼돌", label: "MossStone", hiddenInInventory: true },
  { id: "wood", name: "원목", label: "Oak Log", hiddenInInventory: true },
  { id: "planks", name: "판자", label: "Planks", hiddenInInventory: true },
  { id: "terracotta", name: "테라코타", label: "Terracotta", hiddenInInventory: true },
  { id: "gold_block", name: "골드", label: "Gold", hiddenInInventory: true },
  { id: "copper_block", name: "코퍼", label: "Copper", hiddenInInventory: true },
  { id: "lantern", name: "등불", label: "Lantern", light: true, hiddenInInventory: true },
  { id: "door_block", name: "문", label: "Door", hiddenInInventory: true },
  { id: "bookshelf", name: "책장", label: "Bookshelf", hiddenInInventory: true },
  { id: "ore_iron", name: "철광석", label: "IronOre", isOre: true, hiddenInInventory: true },
  { id: "ore_lithium", name: "리튬광석", label: "LithiumOre", isOre: true, hiddenInInventory: true },
  { id: "ore_gold", name: "금광석", label: "GoldOre", isOre: true, hiddenInInventory: true }
];
const BLOCK_CATEGORIES = [
  { id: "wall", name: "벽체·외장" },
  { id: "floor", name: "바닥·마감" },
  { id: "glazing", name: "유리·스크린" },
  { id: "ceiling", name: "조명·천장" },
  { id: "outdoor", name: "외부·도로" }
];

// Keyed lookups go through BLOCK_MAP / BLOCK_ID_SET so ids from the network never hit object prototypes.
const BLOCK_MAP = new Map(BLOCKS.map((b) => [b.id, b]));
const BLOCK_ID_SET = new Set(BLOCK_MAP.keys());

const HAND_SLOT = { id: "hand", name: "맨손", label: "Hand", isHand: true };
const PEBBLE_SLOT = { id: "pebble", name: "짱돌", label: "Pebble", isTool: true };
const GUN_SLOT = { id: "gun", name: "총", label: "Gun", isTool: true };
// Slots 0-2 hold the hand, pebble and gun; blocks go into slot 3 onward.
const FIRST_BLOCK_SLOT = 3;
const HOTBAR_BLOCKS = [
  HAND_SLOT,
  PEBBLE_SLOT,
  GUN_SLOT,
  BLOCK_MAP.get("exposed_concrete"),
  BLOCK_MAP.get("plaster"),
  BLOCK_MAP.get("glass"),
  BLOCK_MAP.get("aluminum_panel"),
  BLOCK_MAP.get("oak_floor"),
  BLOCK_MAP.get("tile_gray"),
  BLOCK_MAP.get("led_panel"),
  BLOCK_MAP.get("stairs")
];
function isLightBlock(id) {
  return Boolean(BLOCK_MAP.get(id)?.light);
}
function isTransparentBlock(id) {
  return Boolean(BLOCK_MAP.get(id)?.transparent);
}

const VEHICLES = [
  { id: "kart", name: "레이싱 카트", price: 0, speedMult: 2.2, desc: "DI Lab 카트 · 캠퍼스 자유 질주" },
  { id: "bike", name: "자전거", price: 0, speedMult: 1.5, desc: "걷기보다 1.5배 빠른 입문용 탈것" },
  { id: "scooter", name: "전동 킥보드", price: 0, speedMult: 2.0, desc: "2배 속도 · 캠퍼스 고속 이동" },
  { id: "rocket_chair", name: "로켓 연구실 바퀴 의자", price: 0, speedMult: 3.0, desc: "뒤에 로켓엔진 장착 · 3배 초고속 + 불꽃" }
];
const VEHICLE_MAP = new Map(VEHICLES.map((v) => [v.id, v]));

export {
  CLIENT_VERSION,
  STORAGE_KEY,
  PROPS_STORAGE_KEY,
  PLAYER_NAME_KEY,
  VEHICLE_STORAGE_KEY,
  CUSTOM_FACE_UV_KEY,
  GUEST_SESSION_KEY,
  GUEST_HOME_SLUG_KEY,
  SMOKE_STYLE_STORAGE_KEY,
  PATCH_SEEN_KEY,
  LAST_VISIT_KEY_PREFIX,
  FIXED_DT,
  MAX_FRAME_DT,
  MAX_SUBSTEPS,
  PLAYER_RADIUS,
  PLAYER_HEIGHT,
  PLAYER_EYE_HEIGHT,
  WALK_SPEED,
  SPRINT_SPEED,
  FLY_SPEED,
  FLY_SPRINT_SPEED,
  FLY_CLIMB_SPEED,
  FLY_CLIMB_EASE,
  JUMP_VELOCITY,
  GRAVITY,
  TERMINAL_VELOCITY,
  JUMP_BUFFER_SEC,
  COYOTE_TIME_SEC,
  KNOCKBACK_SPEED,
  KNOCKBACK_LIFT,
  KNOCKBACK_DAMPING,
  STEP_OFFSET_DAMPING,
  FALL_DEATH_HEIGHT,
  SPAWN_Y,
  MAIN_SPAWN_Z,
  PERSONAL_SPAWN_Z,
  SPAWN_PITCH,
  MAX_PLAYER_HP,
  HP_REGEN_SEC,
  CHUNK_SIZE,
  VIEW_CHUNK_RADIUS,
  CREATIVE_REACH,
  GUEST_BLOCK_TTL_MS,
  UNDO_LIMIT,
  DOOR_BLOCK_OPEN_AMT,
  ELEVATOR_BLOCK_OPEN_AMT,
  DOOR_SWING_RATE,
  ELEVATOR_CLOSE_SEC,
  ELEVATOR_OPEN_SEC,
  PROP_CULL_DIST_SQ,
  PROP_CULL_INTERVAL_MS,
  TAP_SELECT_MAX_MS,
  TAP_SELECT_MAX_MOVE,
  TAP_SELECT_MAX_DIST,
  HOLD_DELETE_MS,
  SEAT_TAKEN_RADIUS,
  SEAT_TAKEN_HEIGHT,
  SEAT_BODY_DROP,
  BLOCKS,
  BLOCK_CATEGORIES,
  BLOCK_MAP,
  BLOCK_ID_SET,
  HAND_SLOT,
  PEBBLE_SLOT,
  GUN_SLOT,
  FIRST_BLOCK_SLOT,
  HOTBAR_BLOCKS,
  isLightBlock,
  isTransparentBlock,
  VEHICLES,
  VEHICLE_MAP
};
