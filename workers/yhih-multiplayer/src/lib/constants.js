// Constants and limits for yhih-multiplayer Worker & WorldRoom Durable Object.

export const GUEST_BLOCK_TTL_SEC = 600.0;
export const MAX_CONCURRENT_PLAYERS = 40;
export const MAX_GUEST_BLOCKS_PER_CID = 400;
export const MAX_ROOFTOP_BLOCKS_PER_MEMBER = 300;
export const MAX_OUTDOOR_BLOCKS_PER_MEMBER = 2000;
export const CROSS_AUTHOR_EDIT_LIMIT = 100;
export const CROSS_AUTHOR_WINDOW_MS = 10 * 60 * 1000;
export const MAX_PROPS_PER_OWNER = 150;
export const MAX_PROPS_PER_WORLD = 600;
export const MAX_SCREEN_IMAGES_PER_OWNER = 5;
export const MAX_ROOMMATES_PER_ROOM = 1;
export const MAX_WORLD_SNAPSHOTS = 3;
// SQLite rows in a Durable Object are capped at 2 MB; 600k characters stay below that even at 3 bytes each.
export const SNAPSHOT_CHUNK_CHARS = 600000;
export const EDIT_LOG_RETENTION_SEC = 90 * 86400;
export const EDIT_LOG_PRUNE_INTERVAL_MS = 60 * 60 * 1000;
export const UNDO_FULL_SYNC_THRESHOLD = 50;
// Cell state meaning "the generated base block was removed", shared with the client's diff map.
export const REMOVED_BASE = "__DEL__";

export const RATE_LIMITED_ACTIONS = new Set([
  "undo_actor",
  "reset",
  "list_snapshots",
  "restore_snapshot",
  "room_add_member",
  "room_remove_member",
  "claim_room",
  "claim_plot",
  "unclaim_room",
  "unclaim_plot",
  "block",
  "prop_upsert",
  "prop_del",
  "door_toggle",
  "smoke_puff",
  "smoke_fx",
  "smoke_end",
  "guestbook_add",
  "guestbook_del",
  "player_attack",
  "coin_send",
  "unique_buy"
]);

export const ALLOWED_ORIGINS = [
  "https://dilab-pnu.github.io",
  "https://dilab.pusan.ac.kr",
  "http://dilab.pusan.ac.kr",
  "http://localhost:8090",
  "http://127.0.0.1:8090",
  "http://localhost:8095",
  "http://127.0.0.1:8095"
];

export const ALLOWED_BLOCKS = new Set([
  "grass", "dirt", "stone", "wood", "planks", "brick", "glass", "lantern",
  "plaster", "wood_panel", "beige", "stairs", "leaves", "dark_oak", "marble",
  "slate_tile", "carpet_teal", "carpet_cream", "bookshelf", "concrete_gray",
  "terracotta", "gold_block", "copper_block", "moss_stone", "sand", "door_block",
  "ore_iron", "ore_lithium", "ore_gold",
  // Architectural palette (PBR presets in js/engine/yhih_core.js)
  "exposed_concrete", "polished_concrete", "aluminum_panel", "wall_slate_blue", "wall_teal",
  "tile_white", "tile_gray", "tile_black", "terrazzo", "lab_epoxy", "oak_floor",
  "frosted_glass", "steel_grating", "led_panel", "acoustic_ceiling",
  "asphalt", "road_line_h", "road_line_v"
]);

export const ALLOWED_VEHICLES = new Set(["", "kart", "bike", "scooter", "toilet", "rocket_chair"]);
export const SMOKE_STYLES = new Set(["classic", "slim", "vape"]);
export const SMOKE_FX_KINDS = new Set(["ring", "share_light"]);
export const VISITOR_ACCESS_LEVELS = new Set(["view", "members", "all"]);
export const MAX_GUESTBOOK_ENTRIES = 200;
export const MAX_GUESTBOOK_PER_AUTHOR = 20;
export const MAX_GUESTBOOK_MSG_LEN = 200;
export const MAX_ASHTRAY_DAILY_COUNT = 9999;


// Must list every id in PROP_CATALOG (your-home-is-here/js/props.js).
export const ALLOWED_PROP_TYPES = new Set([
  "samtanbyme", "wall_tv", "whiteboard", "office_chair", "lab_desk", "standing_desk",
  "conference_table", "coffee_table", "bookcase", "file_cabinet", "lab_bench", "fume_hood",
  "pc_setup", "server_rack", "microscope", "printer_3d", "park_bench", "sofa", "bar_stool",
  "beanbag", "potted_plant", "modern_planter", "floor_lamp", "ceiling_light",
  "vending_machine", "arcade_machine", "rgb_desk", "glow_aquarium", "espresso_machine",
  "fridge", "water_dispenser", "recycling_bin", "standing_ashtray", "smoking_glass_partition",
  "rug", "metal_railing", "nature_trophy"
]);

export const PLAYER_COLORS = [
  "#0284c7", "#0d9488", "#059669", "#9f1239",
  "#4f46e5", "#475569", "#0369a1", "#15803d"
];


export const ROSTER_CACHE_META_KEY = "roster_cache_v1";
export const ROSTER_TTL_MS = 10 * 60 * 1000;
export const ROSTER_FAILURE_BACKOFF_MS = 60 * 1000;
export const DEFAULT_PUBLISH_BRANCH = "develop";
export const DEFAULT_SITE_CONTENT_ORIGIN = "https://dilab-pnu.github.io";
export const DEFAULT_GOOGLE_CLIENT_ID = "716572557778-cmtqb2o2krrsru78lcfvfeg07ldii14m.apps.googleusercontent.com";
export const GUEST_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
export const GH_TICKET_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_WS_PER_TOKEN = 2;
export const MAX_WS_PER_IP = 20;
export const GH_ORG_NAME = "dilab-pnu";
export const GH_REPO_SLUG = "dilab-pnu/dilab-pnu.github.io";
export const GH_AUTH_CACHE_TTL_MS = 5 * 60 * 1000;

export const DO_EXPORT_SPECS = {
  meta: ["k", "v"],
  diff_add: ["k", "block_id", "guest_cid", "expires_at", "author_key", "placed_at"],
  diff_del: ["k"],
  rooms: ["id", "owner", "owner_key"],
  room_members: ["room_id", "member_key", "member_name", "added_at"],
  props: ["id", "type_id", "x", "y", "z", "rot_y", "owner_key", "meta_json"],
  prop_images: ["hash", "data", "created_at"],
  doors: ["room_id", "is_open"],
  world_uniques: ["type_id", "owner_key", "owner_name", "bought_at"],
  guestbook: ["id", "author_key", "author_name", "is_guest", "message", "created_at"],
  edit_log: ["seq", "ts", "actor_key", "op", "k", "prev_block", "prev_author", "next_block", "prev_expires_at"],
  user_econ: ["gh_login", "econ_json", "updated_at"],
  chat: ["seq", "id", "name", "color", "text"],
  world_snapshots: ["id", "created_at", "created_by", "reason", "payload_json"],
  world_snapshot_chunks: ["snapshot_id", "idx", "chunk"],
  member_links: ["member_name", "gh_login", "linked_at"],
  metalab_booths: ["booth_id", "items_json", "note", "owners_json", "updated_by", "updated_at"],
  personal_worlds: ["world_id", "owner_key", "owner_name", "title", "allow_visitors", "visitor_access", "updated_at"],
  visitor_logs: ["id", "email", "name", "affiliation", "ip_hash", "device", "world_id", "first_seen_at", "last_seen_at", "visit_count"]
};
export const DO_WORLD_EXPORT_TABLES = [
  "meta", "diff_add", "diff_del", "rooms", "room_members",
  "props", "prop_images", "doors", "world_uniques", "guestbook",
  "edit_log", "user_econ", "chat", "world_snapshots", "world_snapshot_chunks"
];
export const DO_MAIN_GLOBAL_TABLES = ["member_links", "metalab_booths", "personal_worlds"];
