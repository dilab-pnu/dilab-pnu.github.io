// Domain test suite: yhih-multiplayer Cloudflare Durable Object Worker (blocks, props, rooms, permissions, roster SSOT, migration).
import test from "node:test";
import assert from "node:assert/strict";
import {
  SEED_LAB_ROSTER,
  canEditBoothWithRoster
} from "../../workers/shared/roster.js";
import { openWorldRoom, loadYhihWorkerModule } from "./helpers/cf_workers_runtime.mjs";
import {
  readRepoFile,
  readWorkerSources
} from "./helpers/repo_sources.mjs";
import {
  memberAuth,
  visitorAuth,
  ADMIN,
  ALICE,
  BOB,
  CAROL,
  VISITOR,
  setBlock,
  delBlock,
  putProp,
  ARCHITECTURAL_BLOCK_IDS,
  HIDDEN_LEGACY_BLOCK_IDS,
  loadThreeWithCoreAndProps
} from "./helpers/yhih_fixtures.mjs";

test("yhih-multiplayer-worker: canEditBooth blocks display-name and unlinked login-alias spoofing via unified roster", () => {
  // Outsider setting display name to a real member name must NOT gain edit access
  const spoofed = { ok: true, login: "random_outsider_999", name: "신가흔", isAdmin: false };
  assert.equal(canEditBoothWithRoster("kg", spoofed, SEED_LAB_ROSTER, [], ""), false);

  // Unlinked login alias ("gaheun") without verified member_links must NOT gain edit access
  assert.equal(
    canEditBoothWithRoster("kg", { ok: true, login: "gaheun", name: "", isAdmin: false }, SEED_LAB_ROSTER, [], ""),
    false
  );

  // Verified linked member whose roster boothIds includes "kg", and verified admin MUST be allowed
  const linked = { ok: true, login: "member_gh", name: "Anyone", isAdmin: false };
  assert.equal(canEditBoothWithRoster("kg", linked, SEED_LAB_ROSTER, [], "신가흔"), true);
  assert.equal(canEditBoothWithRoster("kg", { ok: true, login: "lab_owner", name: "", isAdmin: true }, SEED_LAB_ROSTER, [], ""), true);
});

test("YHIH undo_actor reverts one author's edits and skips cells changed later by someone else", async () => {
  const { act, query, cell, events } = await openWorldRoom();
  const nowSec = Math.floor(Date.now() / 1000);
  query("INSERT INTO edit_log (ts, actor_key, op, k, prev_block, prev_author, next_block) VALUES (1, 'old', 'set', '50,4,50', '', '', 'stone')");

  assert.equal((await act(BOB, setBlock(43, 4, 40, "glass"))).status, 200);
  assert.equal(query("SELECT COUNT(*) AS c FROM edit_log WHERE actor_key = 'old'")[0].c, 0, "edit_log rows older than 90 days must be pruned");
  for (const x of [40, 41, 42, 43, 44]) {
    assert.equal((await act(ALICE, setBlock(x, 4, 40, "stone"))).status, 200);
  }
  assert.equal((await act(BOB, setBlock(42, 4, 40, "brick"))).status, 200);

  const placed = cell("40,4,40");
  assert.equal(placed.author_key, "alice");
  assert.ok(placed.placed_at >= nowSec, "placed_at must hold the placement time");
  const logged = query("SELECT actor_key, op, prev_block, prev_author, next_block FROM edit_log WHERE k = '43,4,40' ORDER BY seq");
  assert.deepEqual(logged.map((r) => ({ ...r })), [
    { actor_key: "bob", op: "set", prev_block: "", prev_author: "", next_block: "glass" },
    { actor_key: "alice", op: "set", prev_block: "glass", prev_author: "bob", next_block: "stone" }
  ]);

  // Alice's block at x=44 predates the undo window and has to stay.
  query("UPDATE edit_log SET ts = ts - 3600 WHERE k = '44,4,40'");
  const undo = { action: "undo_actor", actorKey: "alice", sinceTs: nowSec - 600 };
  assert.equal((await act(ALICE, undo)).status, 403);
  for (const badTs of [undefined, null, "", "   ", false, true, []]) {
    assert.equal((await act(ADMIN, { action: "undo_actor", actorKey: "alice", sinceTs: badTs })).status, 400);
  }

  // Interleaved Alice -> Bob -> Alice on (45,4,40): undoing Alice restores Bob's block, not pre-Alice air.
  assert.equal((await act(ALICE, setBlock(45, 4, 40, "stone"))).status, 200);
  assert.equal((await act(BOB, setBlock(45, 4, 40, "brick"))).status, 200);
  assert.equal((await act(ALICE, setBlock(45, 4, 40, "glass"))).status, 200);

  events.length = 0;
  assert.deepEqual(await act(ADMIN, undo), { status: 200, body: { ok: true, reverted: 4, skipped: 1 } });
  assert.equal(cell("40,4,40"), undefined);
  assert.equal(cell("41,4,40"), undefined);
  assert.equal(cell("42,4,40").block_id, "brick", "Bob's later block must survive");
  assert.equal(cell("43,4,40").block_id, "glass", "The block Alice replaced must come back");
  assert.equal(cell("43,4,40").author_key, "bob");
  assert.equal(cell("44,4,40").block_id, "stone");
  assert.equal(cell("45,4,40").block_id, "brick", "Interleaved edit restores Bob's intermediate block");
  assert.equal(events.filter((e) => e.type === "block_update").length, 4);

  // Undoing >50 cells broadcasts full init resync instead of 51+ individual block_update events.
  for (let i = 0; i < 52; i++) {
    assert.equal((await act(ALICE, setBlock(30 + (i % 13), 4, 30 + Math.floor(i / 13), "stone"))).status, 200);
  }
  events.length = 0;
  const bigUndo = await act(ADMIN, { action: "undo_actor", actorKey: "alice", sinceTs: nowSec - 600 });
  assert.equal(bigUndo.status, 200);
  assert.equal(bigUndo.body.reverted, 52);
  assert.ok(events.some((e) => e.type === "init"), "Undoing >50 cells must broadcast full init resync");
});

test("YHIH block integrity: base structures, cross-author limit and per-author caps", async () => {
  const { act, query, count, cell } = await openWorldRoom();

  for (const auth of [ALICE, VISITOR]) {
    assert.equal((await act(auth, delBlock(40, 1, 40))).status, 403);
  }
  assert.equal((await act(ADMIN, delBlock(40, 1, 40))).status, 403, "Admin needs adminOverride as well");
  assert.equal((await act(ALICE, setBlock(41, 1, 40, "stone"))).status, 200);
  assert.equal((await act(ALICE, delBlock(41, 1, 40))).status, 200);
  assert.equal(count("diff_add"), 0);
  assert.equal(count("diff_del"), 0, "Non-admin deletes must never remove base blocks");
  assert.equal((await act(ADMIN, delBlock(40, 1, 40, { adminOverride: true }))).status, 200);
  assert.equal(count("diff_del"), 1);

  for (let i = 0; i < 102; i++) {
    assert.equal((await act(BOB, setBlock(20 + (i % 40), 5, 30 + Math.floor(i / 40), "stone"))).status, 200);
  }
  const deleteBobs = (i) => act(ALICE, delBlock(20 + (i % 40), 5, 30 + Math.floor(i / 40)));
  for (let i = 0; i < 100; i++) assert.equal((await deleteBobs(i)).status, 200, `cross-author delete ${i + 1}`);
  assert.equal((await deleteBobs(100)).status, 429);
  assert.equal((await deleteBobs(101)).status, 429, "The lock must hold after the first refusal");
  assert.equal(count("diff_add"), 2);
  assert.equal((await act(ALICE, setBlock(50, 8, 50, "stone"))).status, 200, "Own building stays possible while locked");

  const fill = (author, total, width, keyOf) => query(
    `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${total - 1})
     INSERT INTO diff_add (k, block_id, author_key) SELECT ${keyOf(`(i % ${width})`, `(i / ${width})`)}, 'stone', '${author}' FROM n`
  );
  fill("carol", 300, 30, (a, b) => `(${a} - 15) || ',20,' || (${b} - 5)`);
  fill("carol", 2000, 60, (a, b) => `${a} || ',10,' || (20 + ${b})`);
  assert.equal((await act(CAROL, setBlock(0, 22, 0, "stone"))).status, 403, "Rooftop cap of 300");
  assert.equal((await act(CAROL, setBlock(50, 12, 50, "stone"))).status, 403, "Outdoor cap of 2000");
  assert.equal((await act(CAROL, setBlock(-15, 20, -5, "brick"))).status, 200, "Replacing an own block adds nothing");
  assert.equal((await act(CAROL, delBlock(-15, 20, -5))).status, 200);
  assert.equal((await act(CAROL, setBlock(0, 22, 0, "stone"))).status, 200, "Deleting frees a slot");
  assert.equal(cell("0,22,0").author_key, "carol");
});

test("YHIH guests cannot change members' blocks, and personal-world visitors stay temporary", async () => {
  const main = await openWorldRoom();
  assert.equal((await main.act(ALICE, setBlock(40, 4, 40, "stone"))).status, 200);
  assert.equal((await main.act(VISITOR, setBlock(40, 4, 40, "brick"))).status, 403);
  assert.equal((await main.act(VISITOR, delBlock(40, 4, 40))).status, 403);
  assert.equal(main.cell("40,4,40").block_id, "stone");
  assert.equal((await main.act(VISITOR, setBlock(41, 4, 40, "stone"))).status, 200);
  assert.equal((await main.act(visitorAuth("gother"), delBlock(41, 4, 40))).status, 403);
  assert.equal((await main.act(VISITOR, delBlock(41, 4, 40))).status, 200);

  const home = await openWorldRoom({ worldId: "home-alice", ownerKey: "alice", ownerName: "Alice", allowVisitors: true });
  const before = Date.now() / 1000;
  assert.equal((await home.act(VISITOR, setBlock(5, 4, 5, "stone"))).status, 200);
  const timed = home.cell("5,4,5");
  assert.equal(timed.guest_cid, "gabc123");
  assert.ok(timed.expires_at >= before + 600 && timed.expires_at <= Date.now() / 1000 + 600);
  assert.equal((await home.act(ALICE, setBlock(6, 4, 5, "stone"))).status, 200);
  assert.equal(home.cell("6,4,5").expires_at, null, "The owner's blocks are permanent");
  assert.equal((await home.act(VISITOR, delBlock(6, 4, 5))).status, 403);

  assert.equal((await home.act(ALICE, putProp("p_owner", "sofa", 2, 2, 2))).status, 200);
  assert.equal((await home.act(BOB, putProp("p_bob", "sofa", 4, 2, 2))).status, 200);
  for (const auth of [BOB, VISITOR]) {
    assert.equal((await home.act(auth, { action: "prop_del", id: "p_owner" })).status, 403);
  }
  assert.equal((await home.act(BOB, putProp("p_owner", "sofa", 3, 2, 2))).status, 403);
  assert.equal((await home.act(BOB, { action: "prop_del", id: "p_bob" })).status, 200);
  assert.equal(home.count("props"), 1);
});

test("YHIH props: type allowlist, bounds, admin-only trophy and caps", async () => {
  const { act, query, count } = await openWorldRoom();

  const propsSrc = readRepoFile("your-home-is-here/js/props.js");
  const catalog = propsSrc.slice(propsSrc.indexOf("const PROP_CATALOG = ["));
  const catalogIds = [...catalog.slice(0, catalog.indexOf("];")).matchAll(/\{ id: "([a-z_]+)"/g)].map((m) => m[1]);
  const allowed = readWorkerSources("workers/yhih-multiplayer/src").match(/const ALLOWED_PROP_TYPES = new Set\(\[([\s\S]*?)\]\)/)[1];
  assert.ok(catalogIds.length > 0);
  assert.deepEqual([...allowed.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).sort(), catalogIds.sort());

  assert.equal((await act(ALICE, putProp("p_bad", "not_a_prop", 40, 2, 40))).status, 400);
  assert.equal((await act(ALICE, putProp("p_far", "sofa", 400, 2, 40))).status, 403);

  assert.equal((await act(ALICE, putProp("p_trophy", "nature_trophy", 40, 2, 40))).status, 403);
  assert.equal((await act(ALICE, { action: "unique_buy", typeId: "nature_trophy" })).status, 403);
  const awarded = await act(ADMIN, { ...putProp("p_trophy", "nature_trophy", 40, 2, 40), awardOwnerKey: "alice" });
  assert.equal(awarded.status, 200);
  assert.equal(awarded.body.prop.ownerKey, "alice");
  assert.equal((await act(ALICE, putProp("p_trophy", "nature_trophy", 42, 2, 40))).status, 200, "The winner may move it");
  assert.equal((await act(BOB, putProp("p_trophy", "nature_trophy", 43, 2, 40))).status, 403);

  const meta = { screenTitle: "t", screenText: "", screenImage: "data:image/png;base64,AAAA" };
  for (let i = 0; i < 5; i++) {
    assert.equal((await act(BOB, putProp(`p_img${i}`, "samtanbyme", 30 + i, 2, 40, { meta }))).status, 200);
  }
  assert.equal((await act(BOB, putProp("p_img5", "samtanbyme", 36, 2, 40, { meta }))).status, 403);
  assert.equal((await act(BOB, putProp("p_img0", "samtanbyme", 37, 2, 40, { meta }))).status, 200, "Existing screens stay editable");

  const addProps = (prefix, owner, total) => query(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${total})
     INSERT INTO props (id, type_id, x, y, z, rot_y, owner_key) SELECT '${prefix}' || i, 'sofa', 40, 2, 40, 0, '${owner}' FROM n`
  );
  addProps("carol_", "carol", 150);
  assert.equal((await act(CAROL, putProp("p_over", "sofa", 40, 2, 40))).status, 403, "150 props per owner");
  addProps("other_", "dave", 600 - count("props"));
  assert.equal((await act(ALICE, putProp("p_full", "sofa", 40, 2, 40))).status, 403, "600 props per world");
});

test("YHIH reset keeps a snapshot and restore_snapshot brings the world back", async () => {
  const { act, query, count, cell, events } = await openWorldRoom();
  assert.deepEqual((await act(ADMIN, { action: "reset" })).body, { ok: true, snapshotId: null }, "An empty world is not saved");

  assert.equal((await act(ALICE, { action: "claim_room", roomId: "101" })).status, 200);
  assert.equal((await act(ALICE, { action: "room_add_member", roomId: "101", memberKey: "bob", memberName: "Bob" })).status, 200);
  assert.equal((await act(ALICE, setBlock(40, 4, 40, "stone"))).status, 200);
  assert.equal((await act(ADMIN, delBlock(41, 1, 40, { adminOverride: true }))).status, 200);
  // Enough distinct image data that the snapshot needs more than one storage row even with prop_images dedup.
  for (let i = 0; i < 6; i++) {
    const ch = String.fromCharCode(65 + i);
    const meta = { screenTitle: "", screenText: "", screenImage: `data:image/png;base64,${ch.repeat(120000)}` };
    assert.equal((await act(ADMIN, putProp(`p_big${i}`, "samtanbyme", 30 + i, 2, 40, { meta }))).status, 200);
  }
  const worldState = () => JSON.parse(JSON.stringify({
    blocks: query("SELECT * FROM diff_add ORDER BY k"),
    holes: query("SELECT * FROM diff_del ORDER BY k"),
    props: query("SELECT * FROM props ORDER BY id"),
    rooms: query("SELECT * FROM rooms ORDER BY id"),
    members: query("SELECT * FROM room_members ORDER BY room_id")
  }));
  const before = worldState();

  assert.equal((await act(ALICE, { action: "reset" })).status, 403);
  const reset = await act(ADMIN, { action: "reset" });
  assert.equal(reset.status, 200);
  const { snapshotId } = reset.body;
  assert.ok(Number.isInteger(snapshotId));
  for (const table of ["diff_add", "diff_del", "props", "rooms", "room_members"]) {
    assert.equal(count(table), 0, `${table} must be empty after reset`);
  }
  assert.ok(count("world_snapshot_chunks") > 0);

  for (const action of ["list_snapshots", "restore_snapshot"]) {
    assert.equal((await act(ALICE, { action, snapshotId })).status, 403);
  }
  const list = (await act(ADMIN, { action: "list_snapshots" })).body.snapshots;
  assert.deepEqual(list.map((s) => [s.id, s.createdBy, s.reason]), [[snapshotId, "polar2251", "reset"]]);
  assert.ok(list[0].bytes > 720000);

  for (const badId of [undefined, null, "", false, true, []]) {
    assert.equal((await act(ADMIN, { action: "restore_snapshot", snapshotId: badId })).status, 400);
  }
  assert.equal((await act(ADMIN, { action: "restore_snapshot", snapshotId: 999 })).status, 404);
  events.length = 0;
  assert.equal((await act(ADMIN, { action: "restore_snapshot", snapshotId })).status, 200);
  assert.deepEqual(worldState(), before);
  assert.equal(cell("40,4,40").author_key, "alice");
  const init = events.find((e) => e.type === "init");
  assert.ok(init && init.notice);
  assert.deepEqual(init.diff, { del: ["41,1,40"], add: [["40,4,40", "stone"]] });
  assert.equal(init.props.length, 6);

  for (let i = 0; i < 4; i++) {
    assert.equal((await act(ALICE, setBlock(40, 4, 40, "stone"))).status, 200);
    assert.equal((await act(ADMIN, { action: "reset" })).status, 200);
  }
  assert.equal(count("world_snapshots"), 3, "Only the latest three snapshots are kept");
  assert.equal(count("world_snapshot_chunks"), 0, "Chunks go away with their snapshot");
});

test("YHIH roommates can edit the shared room until they are removed", async () => {
  const { act, events } = await openWorldRoom();
  const editBlock = (auth) => act(auth, setBlock(-12, 4, -8, "stone"));
  const editProp = (auth) => act(auth, putProp(`p_${auth.verifiedOwnerKey}`, "lab_desk", -10, 3, -8));
  const addMember = (auth, memberKey) => act(auth, { action: "room_add_member", roomId: "101", memberKey });

  assert.equal((await addMember(ALICE, "bob")).status, 400, "An unassigned room has no roommates");
  assert.equal((await act(ALICE, { action: "claim_room", roomId: "101" })).status, 200);
  assert.equal((await editBlock(BOB)).status, 403);
  assert.equal((await editProp(BOB)).status, 403);
  assert.equal((await addMember(BOB, "bob")).status, 403, "Nobody can add themselves");

  const added = await addMember(ALICE, "bob");
  assert.equal(added.status, 200);
  assert.deepEqual(added.body.rooms["101"], {
    owner: "alice",
    ownerKey: "alice",
    roommates: [{ memberKey: "bob", memberName: "bob" }]
  });
  assert.equal(events.at(-1).type, "rooms_update");
  assert.equal((await editBlock(BOB)).status, 200);
  assert.equal((await editProp(BOB)).status, 200);
  assert.equal((await addMember(ALICE, "carol")).status, 409, "One roommate per room");
  assert.equal((await editBlock(CAROL)).status, 403);

  assert.equal((await act(ALICE, { action: "room_remove_member", roomId: "101", memberKey: "bob" })).status, 200);
  assert.equal((await editBlock(BOB)).status, 403);
  assert.equal((await editProp(BOB)).status, 403);

  assert.equal((await addMember(ADMIN, "bob")).status, 200);
  const returned = await act(ALICE, { action: "unclaim_room", roomId: "101" });
  assert.deepEqual(returned.body.rooms["101"].roommates, [], "Returning the room clears its roommates");
});

test("YHIH security permission matrix (cid impersonation, ownership, empty room, guest cap, pavilion) & client PBR/flight/minimap", async () => {
  const { WorldRoom } = await loadYhihWorkerModule();

  function makeMockWorldRoom(opts = {}) {
    const rooms = new Map(Object.entries(opts.rooms || {}));
    const diffAdd = new Map(Object.entries(opts.diffAdd || {}));
    const diffDel = new Set(opts.diffDel || []);
    const props = new Map(Object.entries(opts.props || {}));
    const meta = new Map(Object.entries(opts.meta || {
      worldId: "main",
      ownerKey: "",
      ownerName: "",
      title: "DI Lab Main World",
      allowVisitors: "1"
    }));
    const sockets = opts.sockets || [];

    const sql = {
      exec(query, ...args) {
        const q = String(query).trim();
        if (/^SELECT value FROM meta WHERE k = \?/i.test(q)) {
          const val = meta.get(args[0]);
          const rows = val !== undefined ? [{ value: val }] : [];
          return { toArray: () => rows, one: () => rows[0] };
        }
        if (/^INSERT OR REPLACE INTO meta/i.test(q)) {
          meta.set(args[0], String(args[1]));
          return { toArray: () => [] };
        }
        if (/^SELECT owner, owner_key FROM rooms WHERE id = \?/i.test(q)) {
          const r = rooms.get(args[0]);
          const rows = r ? [{ owner: r.owner, owner_key: r.owner_key }] : [];
          return { toArray: () => rows };
        }
        if (/^SELECT owner_key FROM rooms WHERE id = \?/i.test(q)) {
          const r = rooms.get(args[0]);
          const rows = r ? [{ owner_key: r.owner_key }] : [];
          return { toArray: () => rows };
        }
        if (/^SELECT COUNT\(\*\) AS c FROM diff_add WHERE guest_cid = \? AND expires_at > \? AND k != \?/i.test(q)) {
          const [gKey, nowSec, skipK] = args;
          let c = 0;
          for (const row of diffAdd.values()) {
            if (row.guest_cid === gKey && row.expires_at > nowSec && row.k !== skipK) c += 1;
          }
          return { one: () => ({ c }), toArray: () => [{ c }] };
        }
        if (/^DELETE FROM diff_del WHERE k = \?/i.test(q)) {
          diffDel.delete(args[0]);
          return { toArray: () => [] };
        }
        if (/^DELETE FROM diff_add WHERE k = \?/i.test(q)) {
          diffAdd.delete(args[0]);
          return { toArray: () => [] };
        }
        if (/^INSERT OR IGNORE INTO diff_del/i.test(q)) {
          diffDel.add(args[0]);
          return { toArray: () => [] };
        }
        if (/^INSERT OR REPLACE INTO diff_add/i.test(q)) {
          diffAdd.set(args[0], { k: args[0], block_id: args[1], guest_cid: args[2], expires_at: args[3] });
          return { toArray: () => [] };
        }
        if (/^SELECT owner_key, x, y, z FROM props WHERE id = \?/i.test(q)) {
          const p = props.get(args[0]);
          const rows = p ? [p] : [];
          return { toArray: () => rows };
        }
        if (/^INSERT OR REPLACE INTO props/i.test(q)) {
          const [id, type_id, x, y, z, rot_y, owner_key, screen_json] = args;
          props.set(id, { id, type_id, x, y, z, rot_y, owner_key, screen_json });
          return { toArray: () => [] };
        }
        if (/^DELETE FROM (diff_add|diff_del|props|rooms|world_uniques)/i.test(q)) {
          if (/diff_add/i.test(q)) diffAdd.clear();
          if (/diff_del/i.test(q)) diffDel.clear();
          if (/props/i.test(q)) props.clear();
          return { toArray: () => [] };
        }
        return { toArray: () => [], one: () => ({ c: 0 }) };
      }
    };

    const ctx = {
      storage: { sql, setAlarm: async () => {}, deleteAlarm: async () => {} },
      getWebSockets: () => sockets,
      blockConcurrencyWhile: (fn) => fn(),
      setWebSocketAutoResponse: () => {}
    };
    const room = new WorldRoom(ctx, {});
    room.sql = sql;
    room.broadcast = () => {};
    room.scheduleNextGuestAlarm = async () => {};
    room.getRoomsSnapshot = () => Object.fromEntries(rooms);
    room.getWorldMeta = () => ({
      worldId: meta.get("worldId") || "main",
      ownerKey: meta.get("ownerKey") || "",
      ownerName: meta.get("ownerName") || "",
      title: meta.get("title") || "",
      allowVisitors: meta.get("allowVisitors") === "1"
    });
    return { room, diffAdd, props, meta };
  }

  // 1) HTTP cid impersonation: guest sending an online admin's cid must NEVER inherit admin identity
  const adminSock = {
    deserializeAttachment: () => ({
      cid: "admin_ws_cid",
      authKind: "github",
      verifiedGhLogin: "polar2251",
      verifiedName: "Huiyeol Lee",
      verifiedOwnerKey: "polar2251",
      verifiedIsAdmin: true,
      player: { cid: "admin_ws_cid", name: "Huiyeol Lee" }
    })
  };
  const { room: mainRoom } = makeMockWorldRoom({
    sockets: [adminSock],
    rooms: { "101": { id: "101", owner: "신가흔", owner_key: "gaheun" } }
  });
  const guestAuth = { authKind: "guest", verifiedGhLogin: "", verifiedName: "Visitor", verifiedOwnerKey: "guest_abc" };
  const impReset = await mainRoom.handleAction({ action: "reset", cid: "admin_ws_cid" }, null, guestAuth);
  assert.equal(impReset.status, 403, "Guest impersonating admin cid must be blocked from reset");

  // 2) cid equal to personal world's ownerKey must NOT pass ownership check
  const { room: personalRoom } = makeMockWorldRoom({
    meta: { worldId: "home-alicegh", ownerKey: "alicegh", ownerName: "Alice", title: "Alice Home", allowVisitors: "0" }
  });
  const cidSpoof = await personalRoom.handleAction(
    { action: "world_settings", cid: "alicegh", allowVisitors: true },
    null,
    guestAuth
  );
  assert.equal(cidSpoof.status, 403, "Matching cid to ownerKey must not grant personal world ownership");

  // 3) Display name spoofing: member with display name matching room owner must NOT edit room 101
  const spoofMemberAuth = { authKind: "github", verifiedGhLogin: "attacker_gh", verifiedName: "신가흔", verifiedOwnerKey: "attackergh" };
  const nameSpoofBlock = await mainRoom.handleAction(
    { action: "block", op: "set", cid: "c_atk", x: -12, y: 4, z: -8, blockId: "stone" },
    null,
    spoofMemberAuth
  );
  assert.equal(nameSpoofBlock.status, 403, "Display name spoofing must not grant room edit permission");

  // 4) Empty unclaimed room (ROOM 102) rejects non-admin block & prop edits, allows admin
  const unclaimedBlock = await mainRoom.handleAction(
    { action: "block", op: "set", cid: "c_mem", x: 8, y: 4, z: -8, blockId: "stone" },
    null,
    spoofMemberAuth
  );
  assert.equal(unclaimedBlock.status, 403, "Unclaimed 311 room must reject non-admin block edits");
  const unclaimedProp = await mainRoom.handleAction(
    { action: "prop_upsert", cid: "c_mem", prop: { id: "p_unclaimed", typeId: "lab_desk", x: 8, y: 3, z: -8, rotY: 0 } },
    null,
    spoofMemberAuth
  );
  assert.equal(unclaimedProp.status, 403, "Unclaimed 311 room must reject non-admin prop placement");

  const adminAuth = { authKind: "github", verifiedGhLogin: "polar2251", verifiedName: "Huiyeol Lee", verifiedOwnerKey: "polar2251", isAdmin: true };
  const adminUnclaimed = await mainRoom.handleAction(
    { action: "block", op: "set", cid: "admin_ws_cid", x: 8, y: 4, z: -8, blockId: "stone" },
    null,
    adminAuth
  );
  assert.equal(adminUnclaimed.status, 200, "Admin can edit unclaimed room");

  // 5) Smoking pavilion south extension (z = 15) blocks non-admin placement
  const pavSouth = await mainRoom.handleAction(
    { action: "block", op: "set", cid: "c_mem", x: -24, y: 2, z: 15, blockId: "stone" },
    null,
    spoofMemberAuth
  );
  assert.equal(pavSouth.status, 403, "Smoking pavilion southern area (z=15) must be protected");

  // 6) Guest 400-block cap enforced on main world outdoors
  const prefilled = {};
  const futureExp = Date.now() / 1000 + 500;
  for (let i = 0; i < 400; i++) {
    prefilled[`${40 + (i % 20)},4,${40 + Math.floor(i / 20)}`] = {
      k: `${40 + (i % 20)},4,${40 + Math.floor(i / 20)}`,
      block_id: "stone",
      guest_cid: "guest_abc",
      expires_at: futureExp
    };
  }
  const { room: cappedRoom } = makeMockWorldRoom({ diffAdd: prefilled });
  const overCap = await cappedRoom.handleAction(
    { action: "block", op: "set", cid: "guest_other_cid", x: 50, y: 5, z: 50, blockId: "stone" },
    null,
    guestAuth
  );
  assert.equal(overCap.status, 403, "Guest 401st block must be rejected even with a different cid");

  // 7) Client PBR anti-shimmer, universal flight, minimap scoping & version sync checks
  const coreSrc = readRepoFile("your-home-is-here/js/engine/yhih_core.js");
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const yhihHtml = readRepoFile("your-home-is-here/index.html");
  const verJson = JSON.parse(readRepoFile("your-home-is-here/version.json"));

  assert.match(coreSrc, /let ny = dy \* str;/);
  assert.match(coreSrc, /const roughFloor = isMetallic \? 0\.35 : isPolishedStone \? 0\.38 : 0\.60;/);
  assert.match(coreSrc, /tex\.anisotropy = isTouchOnlyDevice \? 4 : 8;/);
  assert.match(gameSrc, /function canFly\(\) \{ return gameMode === "creative"; \}/);
  assert.match(gameSrc, /const flyingActive = isFlying && canFly\(\);/);
  assert.doesNotMatch(gameSrc, /if \(isFlying && gameMode === "creative" && authState\.isHuiyeol\)/);
  assert.match(gameSrc, /const sx0 = toMapX\(-29\);[\s\S]*const sy1 = toMapY\(16\);/);
  assert.match(yhihHtml, /id="btn-fly-down"/);
  assert.equal(verJson.version, "0.5.9");
  assert.match(gameSrc, /const CLIENT_VERSION = "0\.5\.9";/);
});

test("YHIH worker: smoke_puff needs a joined player and allows 6 puffs per 10 seconds", async () => {
  const { room, events } = await openWorldRoom();
  const att = { cid: "smoker", authKind: "guest", verifiedGhLogin: "", verifiedName: "Visitor", verifiedOwnerKey: "gsmoke", player: null };
  let current = att;
  const ws = {
    readyState: 1,
    deserializeAttachment: () => current,
    serializeAttachment: (next) => { current = next; },
    send: () => {}
  };
  const puff = () => room.handleAction({ action: "smoke_puff" }, ws);
  const puffEvents = () => events.filter((e) => e.type === "smoke_puff").length;

  assert.equal((await puff()).status, 403, "Puff before joining is rejected");
  assert.equal(puffEvents(), 0);

  const joined = await room.handleAction({ action: "join", x: 0, y: 3, z: 16, sitting: false, smoking: true }, ws);
  assert.equal(joined.status, 200);
  assert.equal(joined.body.player.smoking, true, "A standing smoker stays visible after joining");

  for (let i = 1; i <= 6; i++) assert.equal((await puff()).status, 200, `Puff ${i} is allowed`);
  const limited = await puff();
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error, "잠시 후 다시 시도해 주세요.");
  assert.equal(puffEvents(), 6, "A rejected puff is not broadcast");
});

test("YHIH worker: smoke_fx broadcasts rings and shared lights, and smokeStyle is sanitized", async () => {
  const { room, events } = await openWorldRoom();
  let current = { cid: "smoker", authKind: "github", verifiedGhLogin: "alice", verifiedName: "alice", verifiedOwnerKey: "alice", player: null };
  const ws = {
    readyState: 1,
    deserializeAttachment: () => current,
    serializeAttachment: (next) => { current = next; },
    send: () => {}
  };
  const fx = (data) => room.handleAction({ action: "smoke_fx", ...data }, ws);
  const fxEvents = () => JSON.parse(JSON.stringify(events.filter((e) => e.type === "smoke_fx")));

  assert.equal((await fx({ kind: "ring" })).status, 403, "Not joined yet");

  const joined = await room.handleAction({ action: "join", x: -23.6, y: 3, z: 12.6, smoking: true, smokeStyle: "SLIM" }, ws);
  assert.equal(joined.status, 200);
  assert.equal(joined.body.player.smokeStyle, "slim", "Case is normalised");
  await room.handleAction({ action: "move", x: -23.5, y: 3, z: 12.6 }, ws);
  assert.equal(current.player.smokeStyle, "slim", "A move without a style keeps the current one");
  await room.handleAction({ action: "move", x: -23.4, y: 3, z: 12.6, smokeStyle: "cigar<script>" }, ws);
  assert.equal(current.player.smokeStyle, "classic", "Unknown styles fall back to classic");
  await room.handleAction({ action: "move", x: -23.3, y: 3, z: 12.6, smokeStyle: "vape" }, ws);
  const lastMove = JSON.parse(JSON.stringify(events.filter((e) => e.type === "player_move").at(-1)));
  assert.equal(lastMove.player.smokeStyle, "vape", "Other players see the style");

  const badKind = await fx({ kind: "fireworks" });
  assert.equal(badKind.status, 400);
  assert.equal(badKind.body.error, "Invalid smoke effect");
  assert.equal((await fx({})).status, 400);
  assert.equal(fxEvents().length, 0, "Rejected effects are not broadcast");

  assert.equal((await fx({ kind: "ring", targetCid: "someone" })).status, 200);
  assert.equal((await fx({ kind: "share_light", targetCid: "bob_cid" })).status, 200);
  assert.deepEqual(fxEvents(), [
    { type: "smoke_fx", cid: "smoker", fromName: "alice", kind: "ring", targetCid: "" },
    { type: "smoke_fx", cid: "smoker", fromName: "alice", kind: "share_light", targetCid: "bob_cid" }
  ]);

  for (let i = 3; i <= 8; i++) assert.equal((await fx({ kind: "ring" })).status, 200, `Effect ${i} is allowed`);
  const limited = await fx({ kind: "ring" });
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error, "잠시 후 다시 시도해 주세요.");
  assert.equal(fxEvents().length, 8, "Eight effects per ten seconds");
});

test("YHIH worker: personal worlds are 64x64 with view, members and all visitor tiers", async () => {
  const { room, act, events } = await openWorldRoom({ worldId: "home-alice", ownerKey: "alice", ownerName: "Alice", allowVisitors: false });

  // Bounds -32..31 on both axes
  for (const [x, z] of [[-32, -32], [31, 31], [-32, 31], [0, 0]]) {
    assert.equal((await act(ALICE, setBlock(x, 3, z, "stone"))).status, 200, `${x},${z} is inside`);
  }
  for (const [x, z] of [[-33, 0], [32, 0], [0, -33], [0, 32]]) {
    const res = await act(ALICE, setBlock(x, 3, z, "stone"));
    assert.equal(res.status, 403, `${x},${z} is outside`);
    assert.equal(res.body.error, "월드 범위를 벗어난 위치입니다.");
  }

  // view: nobody but the owner builds
  assert.equal(JSON.parse(JSON.stringify(room.getWorldMeta())).visitorAccess, "view");
  const bobView = await act(BOB, setBlock(5, 3, 5, "stone"));
  assert.equal(bobView.status, 403);
  assert.equal(bobView.body.error, "이 개인 월드는 현재 구경 모드입니다.");
  assert.equal((await act(VISITOR, setBlock(5, 3, 6, "stone"))).status, 403);

  // members: lab GitHub members build, guests do not
  const toMembers = await act(ALICE, { action: "world_settings", visitorAccess: "members", allowVisitors: true });
  assert.equal(toMembers.status, 200);
  assert.equal(toMembers.body.worldMeta.visitorAccess, "members");
  assert.equal(toMembers.body.worldMeta.allowVisitors, true, "Older clients see the tier as allowed");
  const metaEvent = JSON.parse(JSON.stringify(events.filter((e) => e.type === "world_meta").at(-1)));
  assert.equal(metaEvent.worldMeta.visitorAccess, "members");
  assert.equal((await act(BOB, setBlock(5, 3, 5, "stone"))).status, 200);
  const guestMembers = await act(VISITOR, setBlock(5, 3, 6, "stone"));
  assert.equal(guestMembers.status, 403);
  assert.equal(guestMembers.body.error, "이 개인 월드는 연구실 GitHub 멤버만 함께 건축할 수 있습니다.");
  assert.equal((await act(VISITOR, putProp("p_guest", "sofa", 4, 3, 4))).status, 403, "Furniture follows the same tier");

  // all: guests build too
  assert.equal((await act(ALICE, { action: "world_settings", visitorAccess: "all" })).status, 200);
  assert.equal((await act(VISITOR, setBlock(5, 3, 6, "stone"))).status, 200);

  // Only the owner changes the tier
  assert.equal((await act(BOB, { action: "world_settings", visitorAccess: "view" })).status, 403);

  // Legacy clients send only allowVisitors: true means all, false means view
  assert.equal((await act(ALICE, { action: "world_settings", allowVisitors: false })).status, 200);
  assert.equal(JSON.parse(JSON.stringify(room.getWorldMeta())).visitorAccess, "view");
  assert.equal((await act(BOB, setBlock(6, 3, 6, "stone"))).status, 403);
  assert.equal((await act(ALICE, { action: "world_settings", allowVisitors: true })).status, 200);
  assert.equal(JSON.parse(JSON.stringify(room.getWorldMeta())).visitorAccess, "all");
  assert.equal((await act(VISITOR, setBlock(6, 3, 7, "stone"))).status, 200);

  // A meta row written before the tier column existed reads through allow_visitors
  room.setWorldMeta("home-alice", "alice", "Alice", true);
  assert.equal(JSON.parse(JSON.stringify(room.getWorldMeta())).visitorAccess, "all");
  room.setWorldMeta("home-alice", "alice", "Alice", undefined, "members");
  assert.deepEqual(
    JSON.parse(JSON.stringify(room.getWorldMeta())),
    { worldId: "home-alice", ownerKey: "alice", ownerName: "Alice", allowVisitors: true, visitorAccess: "members" }
  );

  const workerSrc = readWorkerSources("workers/yhih-multiplayer/src");
  assert.match(workerSrc, /ALTER TABLE personal_worlds ADD COLUMN visitor_access TEXT NOT NULL DEFAULT ''/);
});

test("YHIH worker: public roads, plazas, pavilion and portal keep a 1-block build-free edge", async () => {
  const { act } = await openWorldRoom();
  const blocked = [
    [0, 3, 25, "south walkway"],
    [2, 3, 28, "walkway edge, 1 block out"],
    [-24, 3, 6, "pavilion edge"],
    [-28, 4, 4, "covered walkway"],
    [8, 3, 19, "portal pad edge"],
    [30, 3, 25, "south avenue edge"]
  ];
  for (const [x, y, z, label] of blocked) {
    const res = await act(ALICE, setBlock(x, y, z, "stone"));
    assert.equal(res.status, 403, label);
    assert.equal(res.body.error, "공용 도로·광장·흡연장·포탈과 그 가장자리 1칸에는 블록을 설치할 수 없습니다.");
  }
  assert.equal((await act(ALICE, setBlock(3, 3, 28, "stone"))).status, 200, "Two blocks from the walkway");
  assert.equal((await act(ALICE, setBlock(0, 9, 25, "stone"))).status, 200, "Above the protected height");

  const adminNoOverride = await act(ADMIN, setBlock(0, 3, 26, "stone"));
  assert.equal(adminNoOverride.status, 403);
  assert.match(adminNoOverride.body.error, /관리자 파괴: ON/);
  assert.equal((await act(ADMIN, setBlock(0, 3, 26, "stone", { adminOverride: true }))).status, 200, "Admin override");
  assert.equal((await act(ADMIN, delBlock(0, 3, 26))).status, 200, "Removing a placed block from the edge is always allowed");
});

test("YHIH worker: every palette block is accepted and members build on the rooftop without a permit", async () => {
  const gameSrc = readRepoFile("your-home-is-here/js/game.js");
  const blocksSrc = gameSrc.slice(gameSrc.indexOf("const BLOCKS = ["));
  const clientIds = [...blocksSrc.slice(0, blocksSrc.indexOf("];")).matchAll(/\{ id: "([a-z_]+)"/g)].map((m) => m[1]);
  const workerSrc = readWorkerSources("workers/yhih-multiplayer/src");
  const allowedSrc = workerSrc.match(/const ALLOWED_BLOCKS = new Set\(\[([\s\S]*?)\]\)/)[1];
  const allowed = new Set([...allowedSrc.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));
  for (const id of [...clientIds, ...ARCHITECTURAL_BLOCK_IDS, ...HIDDEN_LEGACY_BLOCK_IDS]) {
    assert.ok(allowed.has(id), `${id} must be accepted by the worker`);
  }
  assert.doesNotMatch(workerSrc, /hasRooftopAccess|rooftopUnlocked/);

  const { act, query, cell } = await openWorldRoom();
  const ids = [...ARCHITECTURAL_BLOCK_IDS, ...HIDDEN_LEGACY_BLOCK_IDS];
  for (let i = 0; i < ids.length; i++) {
    assert.equal((await act(ALICE, setBlock(20 + i, 5, 31, ids[i]))).status, 200, `${ids[i]} can be placed`);
  }
  assert.equal(cell("37,5,31").block_id, ids[17]);
  assert.equal((await act(ALICE, setBlock(20, 6, 31, "diamond_block"))).status, 400);

  // 299 rooftop blocks already placed by Dave; no permit is ever bought.
  query(
    `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 298)
     INSERT INTO diff_add (k, block_id, author_key) SELECT ((i % 30) - 15) || ',20,' || ((i / 30) - 5), 'stone', 'dave' FROM n`
  );
  const DAVE = memberAuth("dave");
  assert.equal((await act(DAVE, setBlock(0, 22, 0, "led_panel"))).status, 200, "The 300th rooftop block needs no permit");
  assert.equal((await act(DAVE, setBlock(1, 22, 0, "glass"))).status, 403, "Rooftop cap of 300");
  assert.equal(cell("0,22,0").author_key, "dave");
});

test("YHIH guests keep furniture in their own personal world and manage only their own pieces", async () => {
  const OTHER_GUEST = visitorAuth("gzz9");
  const home = await openWorldRoom({ worldId: "home-gabc123", ownerKey: "gabc123", ownerName: "Visitor", allowVisitors: true });

  const placed = await home.act(VISITOR, putProp("p_screen", "samtanbyme", 2, 2, 2));
  assert.equal(placed.status, 200, "A guest furnishes the personal world it owns");
  assert.equal(placed.body.prop.ownerKey, "gabc123");
  const meta = { screenTitle: "공지", screenText: "세미나 3시", screenImage: "" };
  assert.equal((await home.act(VISITOR, putProp("p_screen", "samtanbyme", 2, 2, 2, { meta }))).status, 200);
  assert.match(home.query("SELECT meta_json FROM props WHERE id = 'p_screen'")[0].meta_json, /세미나 3시/);

  assert.equal((await home.act(OTHER_GUEST, putProp("p_visit", "sofa", 4, 2, 2))).status, 200, "allowVisitors lets visitors furnish");
  assert.equal((await home.act(OTHER_GUEST, putProp("p_screen", "samtanbyme", 3, 2, 2))).status, 403);
  assert.equal((await home.act(OTHER_GUEST, { action: "prop_del", id: "p_screen" })).status, 403, "Visitors cannot delete the owner's prop");
  assert.equal((await home.act(OTHER_GUEST, putProp("p_visit", "sofa", 5, 2, 2))).status, 200, "Visitors move their own prop");
  assert.equal((await home.act(VISITOR, { action: "prop_del", id: "p_visit" })).status, 200, "The owner tidies the world");
  assert.equal((await home.act(VISITOR, { action: "prop_del", id: "p_screen" })).status, 200);
  assert.equal(home.count("props"), 0);

  const closed = await openWorldRoom({ worldId: "home-gabc123", ownerKey: "gabc123", ownerName: "Visitor", allowVisitors: false });
  assert.equal((await closed.act(OTHER_GUEST, putProp("p_x", "sofa", 4, 2, 2))).status, 403);

  const main = await openWorldRoom();
  assert.equal((await main.act(VISITOR, putProp("p_main", "sofa", 40, 2, 40))).status, 403, "Guests do not furnish the shared campus");
  assert.equal((await main.act(ALICE, putProp("p_main", "sofa", 40, 2, 40))).status, 200);
  assert.equal((await main.act(VISITOR, putProp("p_main", "sofa", 41, 2, 40))).status, 403);
  assert.equal((await main.act(VISITOR, { action: "prop_del", id: "p_main" })).status, 403);

  assert.equal((await main.act(ALICE, { action: "coin_send", targetCid: "x", amount: 10 })).status, 410);
  assert.equal((await main.act(ALICE, { action: "unique_buy", typeId: "rgb_desk" })).status, 410);
  assert.equal(main.count("world_uniques"), 0, "Retired purchases store nothing");
});

test("YHIH worker: prop_images deduplicates screen images, shrinks meta_json, serves /api/prop-image, and prunes on delete", async () => {
  const { room, act, query, count } = await openWorldRoom();
  const sampleImg = `data:image/png;base64,${"A".repeat(4000)}`;
  const meta = { screenTitle: "Poster", screenText: "Summary", screenImage: sampleImg };

  const r1 = await act(ALICE, putProp("p_img1", "samtanbyme", 30, 3, 40, { meta }));
  const r2 = await act(ALICE, putProp("p_img2", "samtanbyme", 32, 3, 40, { meta }));
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  const hash1 = r1.body.prop.meta.screenImageHash;
  const hash2 = r2.body.prop.meta.screenImageHash;
  assert.match(hash1, /^img_\d+_[0-9a-f]{32}$/);
  assert.equal(hash1, hash2, "Identical images share one content hash");
  assert.equal(count("prop_images"), 1, "Deduplicated into a single prop_images row");

  // Updating text while image is still lazy-loading preserves screenImageHash without wiping prop_images.
  const textOnly = await act(ALICE, putProp("p_img1", "samtanbyme", 30, 3, 40, {
    meta: { screenTitle: "Updated", screenText: "New body", screenImage: "", screenImageHash: hash1 }
  }));
  assert.equal(textOnly.status, 200);
  assert.equal(textOnly.body.prop.meta.screenImageHash, hash1, "Text-only edit preserves existing image hash");
  assert.equal(count("prop_images"), 1);

  const storedMeta = query("SELECT meta_json FROM props WHERE id = 'p_img1'")[0].meta_json;
  assert.ok(storedMeta.length < 300, "props.meta_json stores only the compact hash, not the base64 blob");
  assert.ok(!storedMeta.includes("data:image/png"));

  // Legacy init hydrates screenImage; imgRef=1 init omits the inline base64 blob.
  const fullInit = room.buildInitPayload(undefined, { omitInlineImages: false });
  const refInit = room.buildInitPayload(undefined, { omitInlineImages: true });
  assert.equal(fullInit.props.find((p) => p.id === "p_img1").meta.screenImage, sampleImg);
  assert.equal(refInit.props.find((p) => p.id === "p_img1").meta.screenImage, "");
  assert.equal(refInit.props.find((p) => p.id === "p_img1").meta.screenImageHash, hash1);

  // /api/prop-image serves the cached image with immutable headers and 404s unknown hashes.
  const fetchRes = await room.fetch(new Request(`https://worker/api/prop-image?hash=${hash1}`));
  assert.equal(fetchRes.status, 200);
  assert.match(fetchRes.headers.get("Cache-Control") || "", /immutable/);
  assert.equal((await fetchRes.json()).data, sampleImg);
  assert.equal((await room.fetch(new Request("https://worker/api/prop-image?hash=bad"))).status, 400);
  assert.equal((await room.fetch(new Request("https://worker/api/prop-image?hash=img_1_0000000000000000"))).status, 404);

  // Deleting one prop keeps the shared image; deleting the last reference prunes prop_images.
  assert.equal((await act(ALICE, { action: "prop_del", id: "p_img1" })).status, 200);
  assert.equal(count("prop_images"), 1);
  assert.equal((await act(ALICE, { action: "prop_del", id: "p_img2" })).status, 200);
  assert.equal(count("prop_images"), 0);
});

test("YHIH worker: smoke_end increments daily KST ashtray count, enforces rate limit, and resets on KST date change", async () => {
  const { room, events } = await openWorldRoom();
  let current = { cid: "ashtray_alice", authKind: "github", verifiedGhLogin: "alice", verifiedName: "Alice", verifiedOwnerKey: "alice", player: null };
  const ws = { readyState: 1, deserializeAttachment: () => current, serializeAttachment: (n) => { current = n; }, send: () => {} };
  const smokeEnd = () => room.handleAction({ action: "smoke_end" }, ws);
  assert.equal((await smokeEnd()).status, 403, "Must be joined first");

  assert.equal((await room.handleAction({ action: "join", name: "Alice" }, ws)).status, 200);
  for (let i = 1; i <= 3; i++) {
    const res = await smokeEnd();
    assert.equal(res.status, 200);
    assert.equal(res.body.ashtray.count, i);
  }
  assert.equal(events.filter((e) => e.type === "smoke_end").length, 3);
  assert.equal((await smokeEnd()).status, 429, "Rate limited after 3 per minute");
  assert.equal(room.buildInitPayload().ashtray.count, 3);

  // Simulate previous KST date in meta table -> snapshot automatically resets to 0.
  room.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('ashtray_date', '2000-01-01')");
  assert.equal(room.getAshtraySnapshot().count, 0);
});

test("YHIH worker: guestbook enforces joined auth, 200-char trim, rate limit, and author/owner/admin-only delete", async () => {
  const { room, events } = await openWorldRoom();
  const makeSock = (base) => {
    let cur = { cid: `sock_${base.verifiedOwnerKey}`, ...base, player: null };
    return { readyState: 1, deserializeAttachment: () => cur, serializeAttachment: (n) => { cur = n; }, send: () => {} };
  };
  const wsAlice = makeSock(ALICE);
  const wsBob = makeSock(BOB);
  const wsAdmin = makeSock(ADMIN);

  assert.equal((await room.handleAction({ action: "guestbook_add", message: "hello" }, wsAlice)).status, 403);
  assert.equal((await room.handleAction({ action: "join", name: "Alice" }, wsAlice)).status, 200);
  assert.equal((await room.handleAction({ action: "join", name: "Bob" }, wsBob)).status, 200);
  assert.equal((await room.handleAction({ action: "join", name: "Huiyeol" }, wsAdmin)).status, 200);

  assert.equal((await room.handleAction({ action: "guestbook_add", message: "   " }, wsAlice)).status, 400);
  const longMsg = "x".repeat(260);
  const added = await room.handleAction({ action: "guestbook_add", message: longMsg }, wsAlice);
  assert.equal(added.status, 200);
  assert.equal(added.body.entry.message.length, 200);
  const entryId = added.body.entry.id;
  assert.equal(events.at(-1).type, "guestbook_update");

  // Rate limit: 3 per minute
  assert.equal((await room.handleAction({ action: "guestbook_add", message: "second" }, wsAlice)).status, 200);
  assert.equal((await room.handleAction({ action: "guestbook_add", message: "third" }, wsAlice)).status, 200);
  assert.equal((await room.handleAction({ action: "guestbook_add", message: "fourth" }, wsAlice)).status, 429);

  // Unauthenticated GET /api/guestbook route is removed; guestbook arrives via init payload instead.
  const listRes = await room.fetch(new Request("https://worker/api/guestbook?limit=10"));
  assert.equal(listRes.status, 404);
  assert.equal(room.buildInitPayload().guestbook.length, 3);

  // Another member cannot delete Alice's entry; Alice and Admin can.
  assert.equal((await room.handleAction({ action: "guestbook_del", id: entryId }, wsBob)).status, 403);
  assert.equal((await room.handleAction({ action: "guestbook_del", id: "" }, wsAlice)).status, 400);
  assert.equal((await room.handleAction({ action: "guestbook_del", id: 99999 }, wsAlice)).status, 404);
  assert.equal((await room.handleAction({ action: "guestbook_del", id: entryId }, wsAlice)).status, 200);
  assert.equal(events.at(-1).type, "guestbook_delete");

  const bobPost = await room.handleAction({ action: "guestbook_add", message: "from bob" }, wsBob);
  assert.equal((await room.handleAction({ action: "guestbook_del", id: bobPost.body.entry.id }, wsAdmin)).status, 200);

  // Personal-world owner can delete a visitor's guestbook entry, and snapshots preserve guestbook entries.
  const home = await openWorldRoom({ worldId: "home-alice", ownerKey: "alice", ownerName: "Alice", allowVisitors: true });
  const wsHomeOwner = makeSock(ALICE);
  const wsHomeVisitor = makeSock(VISITOR);
  assert.equal((await home.room.handleAction({ action: "join", name: "Alice" }, wsHomeOwner)).status, 200);
  assert.equal((await home.room.handleAction({ action: "join", name: "Visitor" }, wsHomeVisitor)).status, 200);
  const visEntry = await home.room.handleAction({ action: "guestbook_add", message: "nice room" }, wsHomeVisitor);
  assert.equal(visEntry.status, 200);
  const snapId = home.room.saveWorldSnapshot("alice", "before-del");
  assert.equal((await home.room.handleAction({ action: "guestbook_del", id: visEntry.body.entry.id }, wsHomeOwner)).status, 200);
  assert.equal(home.room.buildInitPayload().guestbook.length, 0);
  const loadedPayload = home.room.readWorldSnapshot(snapId);
  assert.ok(loadedPayload && Array.isArray(loadedPayload.guestbook));
  home.room.applyWorldSnapshot(loadedPayload);
  assert.equal(home.room.buildInitPayload().guestbook.length, 1, "Snapshot restores guestbook entries");
});

test("YHIH worker & client: all 14 new modern props are accepted and writable whiteboard syncs prop_images", async () => {
  const NEW_PROP_IDS = [
    "whiteboard", "server_rack", "standing_desk", "conference_table", "coffee_table",
    "bookcase", "file_cabinet", "lab_bench", "bar_stool", "beanbag",
    "recycling_bin", "modern_planter", "metal_railing", "standing_ashtray"
  ];
  const { act, count } = await openWorldRoom();
  for (let i = 0; i < NEW_PROP_IDS.length; i++) {
    const res = await act(ALICE, putProp(`p_new_${i}`, NEW_PROP_IDS[i], 30 + (i % 5) * 2, 3, 40 + Math.floor(i / 5) * 2));
    assert.equal(res.status, 200, `${NEW_PROP_IDS[i]} must be accepted by worker`);
  }
  assert.equal((await act(ALICE, putProp("p_bad", "unknown_gadget", 30, 3, 40))).status, 400);

  // Whiteboard stores text + deduplicated image in prop_images cleanly.
  const img = `data:image/png;base64,${"B".repeat(2000)}`;
  const wbRes = await act(ALICE, putProp("p_wb", "whiteboard", 34, 3, 44, {
    meta: { screenTitle: "Lab Notes", screenText: "DFT convergence check", screenImage: img }
  }));
  assert.equal(wbRes.status, 200);
  assert.match(wbRes.body.prop.meta.screenImageHash, /^img_\d+_[0-9a-f]{32}$/);
  assert.equal(count("prop_images"), 1);

  // Client whiteboard exposes isDisplay + updateScreen.
  const { props } = loadThreeWithCoreAndProps({ withProps: true });
  const wbBuilt = props.createCatalogProp("whiteboard", { screenTitle: "Memo", screenText: "Hello" });
  assert.equal(wbBuilt.def.isDisplay, true);
  assert.equal(typeof wbBuilt.group.userData.updateScreen, "function");
  wbBuilt.group.userData.updateScreen({ screenTitle: "Updated", screenText: "World" });
  assert.equal(wbBuilt.group.userData.screenMeta.screenTitle, "Updated");
});

test("Phase 1 S3: YHIH strict isOwner admin mapping, WS yourIsAdmin, freeze & NDJSON export/import round-trip", async () => {
  const { room: srcRoom, act: srcAct, query: srcQuery, acceptedSockets } = await openWorldRoom(null, {
    MIGRATION_TOKEN: "secret_mig_tok_987",
    ADMIN_LOGINS: ""
  });

  // 1. /api/ws-ticket maps isAdmin strictly to isOwner (NOT website-editors maintainer, NOT hardcoded polar2251)
  const origFetch = globalThis.fetch;
  let ticketMode = "maintainer";
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (ticketMode === "maintainer") {
      if (u.endsWith("/user")) return new Response(JSON.stringify({ login: "polar2251", name: "Former Student" }), { status: 200 });
      if (u.includes("/user/memberships/orgs/dilab-pnu")) return new Response(JSON.stringify({ state: "active", role: "member" }), { status: 200 });
      if (u.includes("/repos/dilab-pnu/dilab-pnu.github.io")) return new Response(JSON.stringify({ permissions: { push: true, maintain: true, admin: false } }), { status: 200 });
    } else if (ticketMode === "owner") {
      if (u.endsWith("/user")) return new Response(JSON.stringify({ login: "calmbird", name: "Prof. Kang" }), { status: 200 });
      if (u.includes("/user/memberships/orgs/dilab-pnu")) return new Response(JSON.stringify({ state: "active", role: "admin" }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 404 });
  };
  try {
    const nonOwnerRes = await srcRoom.fetch(
      new Request("https://yhih.example/api/ws-ticket", {
        method: "POST",
        headers: { Authorization: "Bearer gho_non_owner_polar" }
      })
    );
    assert.equal(nonOwnerRes.status, 200);
    const nonOwnerJson = await nonOwnerRes.json();
    assert.equal(nonOwnerJson.isAdmin, false, "Maintainer / former polar2251 without Org Owner must NOT be YHIH admin");
    assert.equal(nonOwnerJson.isHuiyeol, false);

    ticketMode = "owner";
    const ownerRes = await srcRoom.fetch(
      new Request("https://yhih.example/api/ws-ticket", {
        method: "POST",
        headers: { Authorization: "Bearer gho_org_owner_kang" }
      })
    );
    assert.equal(ownerRes.status, 200);
    const ownerJson = await ownerRes.json();
    assert.equal(ownerJson.isAdmin, true, "Org Owner must receive YHIH admin");
    assert.equal(ownerJson.isHuiyeol, true);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 2. /ws init emits per-socket yourIsAdmin matching X-YHIH-Auth-Admin
  const wsReq = new Request("https://yhih.example/ws?cid=ws_owner_1", {
    headers: {
      Upgrade: "websocket",
      "X-YHIH-DO-World": "main",
      "X-YHIH-Auth-Kind": "github",
      "X-YHIH-Auth-Token": "ghs_test",
      "X-YHIH-Auth-Gh": "calmbird",
      "X-YHIH-Auth-Name": "Prof",
      "X-YHIH-Auth-OwnerKey": "calmbird",
      "X-YHIH-Auth-Admin": "1"
    }
  });
  const wsRes = await srcRoom.fetch(wsReq);
  assert.equal(wsRes.status, 101);
  const initMsg = JSON.parse(acceptedSockets.at(-1).sent[0]);
  assert.equal(initMsg.type, "init");
  assert.equal(initMsg.yourIsAdmin, true);

  // 3. Populate source world state (blocks, props, rooms, personal_worlds, member_links)
  assert.equal((await srcAct(ALICE, setBlock(40, 4, 40, "marble"))).status, 200);
  assert.equal((await srcAct(ALICE, putProp("p_mig_1", "lab_desk", 40, 2, 40))).status, 200);
  assert.equal((await srcAct(ALICE, { action: "claim_room", roomId: "101" })).status, 200);
  srcQuery(
    "INSERT OR REPLACE INTO personal_worlds (world_id, owner_key, owner_name, title, allow_visitors, visitor_access, updated_at) VALUES ('home-alice', 'alice', 'Alice', 'Alice World', 1, 'members', 12345)"
  );

  // 4. Unconfigured MIGRATION_TOKEN returns 503; wrong token returns 403
  const { room: noTokRoom } = await openWorldRoom(null, {});
  const noTokRes = await noTokRoom.fetch(new Request("https://yhih.example/api/admin/export", { method: "GET" }));
  assert.equal(noTokRes.status, 503);
  const badTokRes = await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/export", {
      method: "GET",
      headers: { "X-YHIH-Migration-Token": "wrong_token" }
    })
  );
  assert.equal(badTokRes.status, 403);

  // 5. Freeze blocks world mutations (503) while allowing export & unfreeze
  const freezeRes = await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/freeze", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-YHIH-Migration-Token": "secret_mig_tok_987" },
      body: JSON.stringify({ readOnly: true })
    })
  );
  assert.equal(freezeRes.status, 200);
  assert.equal((await srcAct(ALICE, setBlock(41, 4, 40, "stone"))).status, 503, "Frozen world must block block edits");
  const frozenWorldPost = await srcRoom.fetch(
    new Request("https://yhih.example/api/worlds", { method: "POST", body: "{}" })
  );
  assert.equal(frozenWorldPost.status, 503, "Frozen world must block POST /api/worlds");

  // 6. Export NDJSON from frozen source & import into brand-new destination WorldRoom
  const expRes = await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/export", {
      method: "GET",
      headers: { "X-YHIH-Migration-Token": "secret_mig_tok_987" }
    })
  );
  assert.equal(expRes.status, 200);
  const ndjson = await expRes.text();
  assert.doesNotMatch(ndjson, /"read_only"/, "Export must exclude transient read_only flag");

  const { room: dstRoom, act: dstAct, query: dstQuery, alarmCalls: dstAlarms } = await openWorldRoom(null, {
    MIGRATION_TOKEN: "dst_mig_tok_123"
  });
  const impRes = await dstRoom.fetch(
    new Request("https://yhih.example/api/admin/import", {
      method: "POST",
      headers: { "Content-Type": "application/x-ndjson", "X-YHIH-Migration-Token": "dst_mig_tok_123" },
      body: ndjson
    })
  );
  assert.equal(impRes.status, 200);
  const impJson = await impRes.json();
  assert.equal(impJson.ok, true);
  assert.equal(dstRoom.isWorldReadOnly(), false, "Imported destination world must NOT start frozen");
  assert.equal(dstQuery("SELECT block_id FROM diff_add WHERE k = '40,4,40'")[0].block_id, "marble");
  assert.equal(dstQuery("SELECT type_id FROM props WHERE id = 'p_mig_1'")[0].type_id, "lab_desk");
  assert.equal(dstQuery("SELECT owner_key FROM rooms WHERE id = '101'")[0].owner_key, "alice");
  assert.equal(dstQuery("SELECT title FROM personal_worlds WHERE world_id = 'home-alice'")[0].title, "Alice World");
  assert.equal((await dstAct(ALICE, setBlock(42, 4, 40, "glass"))).status, 200, "Destination world must accept writes immediately");

  // 7. Frozen world skips reapExpiredGuestBlocks, blocks google-login (503), and permits leave (200)
  srcQuery(
    "INSERT OR REPLACE INTO diff_add (k, block_id, guest_cid, expires_at, author_key, placed_at) VALUES ('45,4,45', 'stone', 'g1', 1, 'g1', 1)"
  );
  assert.equal(await srcRoom.reapExpiredGuestBlocks(), 0, "Frozen world must not reap expired guest blocks");
  assert.equal(srcQuery("SELECT COUNT(*) AS c FROM diff_add WHERE k = '45,4,45'")[0].c, 1);
  const frozenGoogle = await srcRoom.fetch(
    new Request("https://yhih.example/api/google-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential: "x".repeat(50) })
    })
  );
  assert.equal(frozenGoogle.status, 503);
  assert.equal((await srcAct(ALICE, { action: "leave" })).status, 200, "leave must stay allowed while frozen");

  // 8. Export omits visitor_logs by default, includes when includeVisitorLogs=1, and has no 60-world cap
  srcQuery(
    "INSERT OR REPLACE INTO visitor_logs (email, name, affiliation, ip_hash, device, world_id, first_seen_at, last_seen_at, visit_count) VALUES ('v@example.com', 'Vis', 'PNU', 'h1', 'PC', 'main', 100, 200, 1)"
  );
  for (let i = 0; i < 65; i++) {
    srcQuery(
      "INSERT OR REPLACE INTO personal_worlds (world_id, owner_key, owner_name, title, allow_visitors, visitor_access, updated_at) VALUES (?, ?, ?, ?, 0, 'view', ?)",
      `home-u${i}`, `u${i}`, `User ${i}`, `World ${i}`, 1000 + i
    );
  }
  const expNoVis = await (
    await srcRoom.fetch(
      new Request("https://yhih.example/api/admin/export", {
        method: "GET",
        headers: { "X-YHIH-Migration-Token": "secret_mig_tok_987" }
      })
    )
  ).text();
  assert.doesNotMatch(expNoVis, /"table":"visitor_logs"/);
  const expWorldLines = expNoVis.split("\n").filter((l) => l.includes('"table":"personal_worlds"'));
  assert.ok(expWorldLines.length >= 66, `Export must bypass 60-world cap (got ${expWorldLines.length})`);

  const expWithVis = await (
    await srcRoom.fetch(
      new Request("https://yhih.example/api/admin/export?includeVisitorLogs=1", {
        method: "GET",
        headers: { "X-YHIH-Migration-Token": "secret_mig_tok_987" }
      })
    )
  ).text();
  assert.match(expWithVis, /"table":"visitor_logs"/);

  // 9. Unfreeze re-enables mutations on source world
  const unfreezeRes = await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/freeze", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-YHIH-Migration-Token": "secret_mig_tok_987" },
      body: JSON.stringify({ readOnly: false })
    })
  );
  assert.equal(unfreezeRes.status, 200);
  assert.equal((await srcAct(ALICE, setBlock(41, 4, 40, "stone"))).status, 200);

  // 10. Strict freeze boolean validation, worldId/header/rowCounts import guards, untracked world 503, and atomic rollback
  for (const badFreeze of [{}, { readonly: true }, { readOnly: "true" }]) {
    const bfRes = await srcRoom.fetch(
      new Request("https://yhih.example/api/admin/freeze", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-YHIH-Migration-Token": "secret_mig_tok_987" },
        body: JSON.stringify(badFreeze)
      })
    );
    assert.equal(bfRes.status, 400, `Malformed freeze payload must return 400: ${JSON.stringify(badFreeze)}`);
  }

  // Frozen main rejects WS verification for unregistered new personal worlds with 503 while allowing registered ones
  await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/freeze", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-YHIH-Migration-Token": "secret_mig_tok_987" },
      body: JSON.stringify({ readOnly: true })
    })
  );
  srcQuery(
    "INSERT OR REPLACE INTO gh_ws_tickets (token, gh_login, gh_name, is_admin, created_at, expires_at) VALUES ('ghs_mig_check', 'alice', 'Alice', 0, ?, ?)",
    Date.now(), Date.now() + 60000
  );
  const newPersonalRes = await srcRoom.fetch(new Request("https://internal/internal/verify-ws-token?gt=ghs_mig_check&world=home-unregistered"));
  assert.equal(newPersonalRes.status, 503, "Frozen main must block creating untracked personal worlds");
  const knownPersonalRes = await srcRoom.fetch(new Request("https://internal/internal/verify-ws-token?gt=ghs_mig_check&world=home-alice"));
  assert.equal(knownPersonalRes.status, 200, "Frozen main must still verify registered personal worlds");
  await srcRoom.fetch(
    new Request("https://yhih.example/api/admin/freeze", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-YHIH-Migration-Token": "secret_mig_tok_987" },
      body: JSON.stringify({ readOnly: false })
    })
  );

  // Import rejects typo ?world= param, missing header on replace=1, wrong header.worldId, truncated rowCounts, prototype key, array row, and SQL NOT NULL error
  const typoImp = await dstRoom.fetch(
    new Request("https://yhih.example/api/admin/import?world=hme-alice", {
      method: "POST",
      headers: { "Content-Type": "application/x-ndjson", "X-YHIH-Migration-Token": "dst_mig_tok_123" },
      body: ndjson
    })
  );
  assert.equal(typoImp.status, 400, "Typo ?world= parameter must be rejected with 400");

  for (const badBody of [
    "{not-json",
    JSON.stringify({ table: "meta", row: { k: "x", v: "y" } }),
    JSON.stringify({ header: true, version: 1, worldId: "main", tables: ["meta"] }),
    JSON.stringify({ header: true, version: 1, worldId: "home-alice", tables: ["meta"], rowCounts: { meta: 0 } }),
    JSON.stringify({ header: true, version: 1, worldId: "main", tables: ["meta"], rowCounts: { meta: 2 } }),
    JSON.stringify({ table: "toString", row: { a: 1 } }),
    JSON.stringify({ table: "meta", row: ["array_not_object"] }),
    [
      JSON.stringify({ header: true, version: 1, worldId: "main", tables: ["diff_add", "rooms"], rowCounts: { diff_add: 1, rooms: 0 } }),
      JSON.stringify({ table: "diff_add", row: { k: "99,4,99", block_id: null } })
    ].join("\n")
  ]) {
    const badImp = await dstRoom.fetch(
      new Request("https://yhih.example/api/admin/import", {
        method: "POST",
        headers: { "Content-Type": "application/x-ndjson", "X-YHIH-Migration-Token": "dst_mig_tok_123" },
        body: badBody
      })
    );
    assert.equal(badImp.status, 400, `Expected 400 for malformed import: ${badBody}`);
  }
  assert.equal(dstQuery("SELECT block_id FROM diff_add WHERE k = '40,4,40'")[0].block_id, "marble", "Failed import must leave pre-existing rows intact");

  // 11. join / publicPlayer emits both isAdmin and isHuiyeol
  const joinRes = await dstAct(ADMIN, { action: "join", name: "Prof. Kang" });
  assert.equal(joinRes.status, 200);
  assert.equal(joinRes.body.player.isAdmin, true);
  assert.equal(joinRes.body.player.isHuiyeol, true);

  // 12. default.fetch strips client-spoofed X-YHIH-Auth-Admin: 1 and forwards verified flag on /ws and /api/action
  const yhihEntry = (await loadYhihWorkerModule()).default;
  const capturedHeaders = [];
  const fakeEnv = {
    WORLD_ROOM: {
      getByName() {
        return {
          async fetch(reqOrUrl) {
            const urlStr = typeof reqOrUrl === "string" ? reqOrUrl : reqOrUrl.url;
            if (urlStr.includes("/internal/verify-ws-token")) {
              return Response.json({ ok: true, kind: "github", name: "Alice", ghLogin: "alice", ownerKey: "alice", isAdmin: false });
            }
            capturedHeaders.push({
              path: new URL(reqOrUrl.url).pathname,
              admin: reqOrUrl.headers.get("X-YHIH-Auth-Admin"),
              gh: reqOrUrl.headers.get("X-YHIH-Auth-Gh")
            });
            return Response.json({ ok: true });
          }
        };
      }
    }
  };
  await yhihEntry.fetch(
    new Request("https://yhih.example/ws?world=main&gt=ghs_member_tok&cid=c1", {
      headers: { Upgrade: "websocket", "X-YHIH-Auth-Admin": "1" }
    }),
    fakeEnv
  );
  await yhihEntry.fetch(
    new Request("https://yhih.example/api/action?world=main", {
      method: "POST",
      headers: { "X-YHIH-Ticket": "ghs_member_tok", "X-YHIH-Auth-Admin": "1" },
      body: "{}"
    }),
    fakeEnv
  );
  assert.deepEqual(capturedHeaders, [
    { path: "/ws", admin: "0", gh: "alice" },
    { path: "/api/action", admin: "0", gh: "alice" }
  ]);

  // 13. default.fetch preserves 503 status from /internal/verify-ws-token on /ws
  const frozenWsRes = await yhihEntry.fetch(
    new Request("https://yhih.example/ws?world=home-new&gt=ghs_member_tok&cid=c2", { headers: { Upgrade: "websocket" } }),
    {
      WORLD_ROOM: {
        getByName() {
          return {
            async fetch() { return Response.json({ ok: false, error: "frozen" }, { status: 503 }); }
          };
        }
      }
    }
  );
  assert.equal(frozenWsRes.status, 503, "default.fetch must preserve 503 from verify-ws-token");

  // 14. Post-await freeze TOCTOU re-check returns 503 if world freezes mid-flight during GitHub verify
  const origFetchToctou = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith("/user")) {
      srcQuery("INSERT OR REPLACE INTO meta (k, v) VALUES ('read_only', '1')");
      return new Response(JSON.stringify({ login: "calmbird", name: "Prof. Kang" }), { status: 200 });
    }
    if (u.includes("/user/memberships/orgs/dilab-pnu")) {
      return new Response(JSON.stringify({ state: "active", role: "admin" }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 404 });
  };
  try {
    const midFreezeRes = await srcRoom.fetch(
      new Request("https://yhih.example/api/member-links", {
        method: "POST",
        headers: { Authorization: "Bearer gho_toctou_freeze_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "link", memberName: "강준희" })
      })
    );
    assert.equal(midFreezeRes.status, 503, "Post-await isWorldReadOnly re-check must reject mid-flight freeze with 503");
  } finally {
    globalThis.fetch = origFetchToctou;
    srcQuery("INSERT OR REPLACE INTO meta (k, v) VALUES ('read_only', '0')");
  }

  // 15. One-time tickets_owner_only_v1 clears legacy is_admin=1 tickets on DO boot
  const { DatabaseSync } = await import("node:sqlite");
  const { WorldRoom: WorldRoomCls } = await loadYhihWorkerModule();
  const migDb = new DatabaseSync(":memory:");
  migDb.exec(`
    CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE gh_ws_tickets (token TEXT PRIMARY KEY, gh_login TEXT NOT NULL, gh_name TEXT NOT NULL DEFAULT '', is_admin INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL DEFAULT 0);
    INSERT INTO gh_ws_tickets (token, gh_login, gh_name, is_admin, created_at, expires_at) VALUES ('ghs_old', 'legacy', 'Legacy', 1, 1, 9999999999999);
  `);
  let migReady = null;
  new WorldRoomCls(
    {
      storage: {
        sql: {
          exec(text, ...binds) {
            const rows = binds.length === 0 && /;\s*\S/.test(text) ? (migDb.exec(text), []) : migDb.prepare(text).all(...binds);
            return { toArray: () => rows, one: () => rows[0] };
          }
        },
        setAlarm: async () => {},
        deleteAlarm: async () => {}
      },
      getWebSockets: () => [],
      blockConcurrencyWhile: (fn) => { migReady = fn(); },
      setWebSocketAutoResponse: () => {}
    },
    {}
  );
  await migReady;
  assert.equal(migDb.prepare("SELECT is_admin FROM gh_ws_tickets WHERE token = 'ghs_old'").get().is_admin, 0);
  assert.equal(migDb.prepare("SELECT v FROM meta WHERE k = 'tickets_owner_only_v1'").get().v, "1");

  // 16. Import schedules guest block expiry alarm when timed guest blocks are imported
  const futureExp = Date.now() / 1000 + 300;
  const timedNdjson = [
    JSON.stringify({ header: true, version: 1, worldId: "main", tables: ["diff_add"], rowCounts: { diff_add: 1 } }),
    JSON.stringify({ table: "diff_add", row: { k: "46,4,46", block_id: "stone", guest_cid: "g9", expires_at: futureExp, author_key: "g9", placed_at: 100 } })
  ].join("\n") + "\n";
  const prevAlarmLen = dstAlarms.length;
  const timedImp = await dstRoom.fetch(
    new Request("https://yhih.example/api/admin/import", {
      method: "POST",
      headers: { "Content-Type": "application/x-ndjson", "X-YHIH-Migration-Token": "dst_mig_tok_123" },
      body: timedNdjson
    })
  );
  assert.equal(timedImp.status, 200);
  assert.ok(dstAlarms.length > prevAlarmLen && typeof dstAlarms.at(-1) === "number", "Import with timed guest block must schedule expiry alarm");
});

test("Phase 2 Step 2C: YHIH single roster SSOT — zero constructor fetch, lazy single-flight fetch, POST /api/roster-refresh, race/503/TOCTOU, rename re-link & ordering", async () => {
  // Frozen 12-active fixture so normal #admin edits to live content/people.json never break CI count assertions.
  const realPeople = {
    pi: { id: "joonhee-kang", nameKo: "강준희", nameEn: "Joonhee Kang", faceUv: "assets/face_uv_01.jpg", boothIds: ["pi"], active: true },
    memberGroups: [
      { titleKo: "박사과정", titleEn: "Ph.D.", members: [{ id: "minkyung-kim", name: "Minkyung Kim", nameKo: "김민경", faceUv: "", boothIds: [], active: false }] },
      {
        titleKo: "석박사통합과정",
        titleEn: "Integrated",
        members: [
          { id: "gaheun-shin", name: "Gaheun Shin (Lab Head)", nameKo: "신가흔 (Lab Head)", faceUv: "assets/face_uv_06.jpg", boothIds: ["kg"], active: true },
          { id: "mugeun-son", name: "Mu Geun Son", nameKo: "손무근", faceUv: "assets/face_uv_04.jpg", boothIds: ["lmo"], active: true },
          { id: "hyeonji-shin", name: "Hyeonji Shin", nameKo: "신현지", faceUv: "assets/face_uv_05.jpg", boothIds: ["kg"], active: true },
          { id: "unhwan-lee", name: "Un Hwan Lee", nameKo: "이운환", faceUv: "assets/face_uv_07.jpg", boothIds: ["lime"], active: true }
        ]
      },
      {
        titleKo: "석사과정",
        titleEn: "M.S.",
        members: [
          { id: "soyun-lee", name: "Soyun Lee", nameKo: "이소윤", faceUv: "assets/face_uv_08.jpg", boothIds: ["sac"], active: true },
          { id: "seongho-lee", name: "Seongho Lee", nameKo: "이성호", faceUv: "assets/face_uv_09.jpg", boothIds: ["aibat"], active: true },
          { id: "bokyeong-kim", name: "Bokyeong Kim", nameKo: "김보경", faceUv: "assets/face_uv_10.jpg", boothIds: ["kg"], active: true },
          { id: "huiyeol-lee", name: "Huiyeol Lee", nameKo: "이희열", faceUv: "assets/face_uv_11.jpg", boothIds: ["sac", "hpc"], active: true }
        ]
      },
      {
        titleKo: "학부연구생",
        titleEn: "Undergrad",
        members: [
          { id: "sohyun-suk", name: "Sohyun Suk", nameKo: "석소현", faceUv: "assets/face_uv_12.jpg", boothIds: ["kg"], active: true },
          { id: "hyeokjin-seo", name: "Hyeok Jin Seo", nameKo: "서혁진", faceUv: "assets/face_uv_13.jpg", boothIds: ["kg"], active: true },
          { id: "chaeyun-jin", name: "Chaeyun Jin", nameKo: "진채윤", faceUv: "assets/face_uv_14.jpg", boothIds: ["robot"], active: true }
        ]
      }
    ],
    alumni: []
  };
  const origFetch = globalThis.fetch;
  const fetchLog = [];
  let ghPeoplePayload = structuredClone(realPeople);
  let sitePayload = structuredClone(realPeople);
  let siteMode = "ok";
  let ghContentsOmitBody = false;
  let onGhPeopleFetch = null;
  let holdSiteFetch = null;
  let holdGhFetchForTok = null;

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    fetchLog.push({ url: u, method: (init && init.method) || "GET" });
    if (u.endsWith("/content/people.json")) {
      if (holdSiteFetch) {
        const waiter = holdSiteFetch;
        holdSiteFetch = null;
        await waiter;
      }
      if (siteMode === "503") return new Response("Service Unavailable", { status: 503 });
      return Response.json(sitePayload);
    }
    if (u.endsWith("/user")) {
      const auth = (init && init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
      if (auth.includes("outsider")) return Response.json({ login: "outsider_x", name: "Outsider" }, { status: 200 });
      if (auth.includes("newstudent")) return Response.json({ login: "new-student", name: "New Student" }, { status: 200 });
      if (auth.includes("lookalike")) return Response.json({ login: "newstudent", name: "Lookalike" }, { status: 200 });
      if (auth.includes("editor2")) return Response.json({ login: "editor_two", name: "Editor Two" }, { status: 200 });
      return Response.json({ login: "editor_member", name: "Editor Member" }, { status: 200 });
    }
    if (u.includes("/user/memberships/orgs/dilab-pnu")) {
      const auth = (init && init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
      if (auth.includes("outsider")) return Response.json({ message: "Not Found" }, { status: 404 });
      return Response.json({ state: "active", role: "member" }, { status: 200 });
    }
    if (u.includes("/repos/dilab-pnu/dilab-pnu.github.io/contents/content/people.json")) {
      const auth = (init && init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
      const snapPayload = structuredClone(ghPeoplePayload);
      if (holdGhFetchForTok && auth.includes(holdGhFetchForTok.tok)) {
        const waiter = holdGhFetchForTok.promise;
        holdGhFetchForTok = null;
        await waiter;
      }
      if (onGhPeopleFetch) {
        const fn = onGhPeopleFetch;
        onGhPeopleFetch = null;
        fn();
      }
      const b64 = Buffer.from(JSON.stringify(snapPayload), "utf8").toString("base64");
      if (ghContentsOmitBody) {
        return Response.json({ sha: "blob_sha_people_1", content: "" }, { status: 200 });
      }
      return Response.json({ sha: "abc123", content: b64 }, { status: 200 });
    }
    if (u.includes("/repos/dilab-pnu/dilab-pnu.github.io/git/blobs/blob_sha_people_1")) {
      const b64 = Buffer.from(JSON.stringify(ghPeoplePayload), "utf8").toString("base64");
      return Response.json({ sha: "blob_sha_people_1", content: b64 }, { status: 200 });
    }
    if (u.includes("/repos/dilab-pnu/dilab-pnu.github.io")) {
      const auth = (init && init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
      if (auth.includes("outsider")) {
        return Response.json({ permissions: { push: false, maintain: false, admin: false } }, { status: 200 });
      }
      return Response.json({ permissions: { push: true, maintain: false, admin: false } }, { status: 200 });
    }
    return Response.json({ message: "Not Found" }, { status: 404 });
  };

  try {
    // 1) Constructor blockConcurrencyWhile MUST make zero external fetch() calls (pass env in 2nd slot!)
    const main = await openWorldRoom(null, {
      SITE_CONTENT_ORIGIN: "https://dilab-pnu.github.io",
      PUBLISH_BRANCH: "develop"
    });
    assert.equal(fetchLog.length, 0, "DO constructor blockConcurrencyWhile must NEVER call fetch()");

    // 2) Lazy single-flight fetch on concurrent GET /api/member-links calls
    const [r1, r2] = await Promise.all([
      main.room.fetch(new Request("https://yhih.example/api/member-links")),
      main.room.fetch(new Request("https://yhih.example/api/member-links"))
    ]);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    const j1 = await r1.json();
    assert.equal(j1.roster.length, 12);
    assert.equal(
      fetchLog.filter((f) => f.url.endsWith("/content/people.json")).length,
      1,
      "Concurrent GET /api/member-links must coalesce into single-flight fetch"
    );

    // 3) POST /api/roster-refresh rejects unauthenticated (401) and non-members (403)
    const noAuth = await main.room.fetch(new Request("https://yhih.example/api/roster-refresh", { method: "POST" }));
    assert.equal(noAuth.status, 401);
    const outsiderRes = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_outsider_tok" }
      })
    );
    assert.equal(outsiderRes.status, 403);

    // 4) Interleaving race: slow stale GET /api/member-links (12 members) vs faster POST /api/roster-refresh (13 via blob fallback)
    //    must NOT roll back the 13-member roster!
    const linksBefore = main.room.sql.exec("SELECT member_name, gh_login FROM member_links").toArray();
    ghPeoplePayload = structuredClone(realPeople);
    ghPeoplePayload.memberGroups[3].members.push({
      id: "shinip-kim",
      name: "Shinip Kim",
      nameKo: "김신입",
      faceUv: "assets/uploads/face_uv_1735689600_a1b2_kim.jpg",
      boothIds: ["robot"],
      active: true,
      isAdmin: true,
      ghLogin: "attacker"
    });
    main.room._rosterFetchedAt = 0; // force TTL expiry so getRoster starts a slow CDN fetch
    let releaseSlowSite;
    holdSiteFetch = new Promise((r) => { releaseSlowSite = r; });
    const slowLinksPromise = main.room.fetch(new Request("https://yhih.example/api/member-links"));
    await new Promise((r) => setImmediate(r));

    ghContentsOmitBody = true; // also exercises >1MB blob fallback
    const refreshRes = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ roster: [{ id: "fake", isAdmin: true }] })
      })
    );
    ghContentsOmitBody = false;
    assert.equal(refreshRes.status, 200);
    const refreshJson = await refreshRes.json();
    assert.equal(refreshJson.count, 13);
    const shinip = refreshJson.roster.find((m) => m.id === "shinip-kim");
    assert.ok(shinip && shinip.nameKo === "김신입");
    assert.equal("isAdmin" in shinip, false);
    assert.equal("ghLogin" in shinip, false);

    // Release slow 12-member site fetch -> generation guard must ignore stale payload!
    releaseSlowSite();
    await slowLinksPromise;
    assert.equal(main.room.getCachedRosterSync().length, 13, "Stale getRoster() must not roll back fresher refreshRosterFromGitHub()");
    const linksAfter = main.room.sql.exec("SELECT member_name, gh_login FROM member_links").toArray();
    assert.equal(linksAfter.length, linksBefore.length, "Roster refresh must NEVER delete member_links");

    // 5) New member ("new-student") links & edits "robot"; hyphenless lookalike ("newstudent") is denied (403)
    const linkNew = await main.room.fetch(
      new Request("https://yhih.example/api/member-links", {
        method: "POST",
        headers: { Authorization: "Bearer gho_newstudent_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "link", memberName: "김신입" })
      })
    );
    assert.equal(linkNew.status, 200);
    const editRobot = await main.room.fetch(
      new Request("https://yhih.example/api/metalab-booths", {
        method: "POST",
        headers: { Authorization: "Bearer gho_newstudent_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ boothId: "robot", items: [], note: "Updated by new student" })
      })
    );
    assert.equal(editRobot.status, 200);
    const lookalikeEdit = await main.room.fetch(
      new Request("https://yhih.example/api/metalab-booths", {
        method: "POST",
        headers: { Authorization: "Bearer gho_lookalike_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ boothId: "robot", items: [], note: "Hyphenless spoofing" })
      })
    );
    assert.equal(lookalikeEdit.status, 403, "Hyphenless lookalike login must NOT inherit member_links booth ownership");
    const editKg = await main.room.fetch(
      new Request("https://yhih.example/api/metalab-booths", {
        method: "POST",
        headers: { Authorization: "Bearer gho_newstudent_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ boothId: "kg", items: [], note: "Unauthorized booth" })
      })
    );
    assert.equal(editKg.status, 403);

    // 6) >50% shrink guard returns 422 and preserves the 13-member DO meta roster
    const shrinkPayload = { pi: realPeople.pi, memberGroups: [{ members: realPeople.memberGroups[1].members.slice(0, 2) }], alumni: [] };
    const savedValidPayload = ghPeoplePayload;
    ghPeoplePayload = shrinkPayload;
    const shrinkRes = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor_tok" }
      })
    );
    assert.equal(shrinkRes.status, 422);
    const afterShrink = await (await main.room.fetch(new Request("https://yhih.example/api/member-links"))).json();
    assert.equal(afterShrink.roster.length, 13, "Rejected >50% shrink must leave valid DO roster intact");

    // 7) Cold-start DO with persisted meta['roster_cache_v1'] falls back cleanly when SITE_CONTENT_ORIGIN returns 503
    const persistedCache = main.room.sql.exec("SELECT v FROM meta WHERE k = 'roster_cache_v1'").toArray()[0].v;
    siteMode = "503";
    const coldDo = await openWorldRoom(null, {
      SITE_CONTENT_ORIGIN: "https://dilab-pnu.github.io",
      PUBLISH_BRANCH: "develop"
    });
    coldDo.room.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('roster_cache_v1', ?)", persistedCache);
    const coldLinks = await (await coldDo.room.fetch(new Request("https://yhih.example/api/member-links"))).json();
    assert.equal(coldLinks.roster.length, 13, "Cold DO must fall back to persisted SQLite meta roster on origin 503");

    // 8) Post-await isWorldReadOnly() TOCTOU re-check inside POST /api/roster-refresh returns 503 without persisting
    ghPeoplePayload = savedValidPayload;
    onGhPeopleFetch = () => {
      main.room.sql.exec("INSERT OR REPLACE INTO meta (k, v) VALUES ('read_only', '1')");
    };
    const frozenRefresh = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor_tok" }
      })
    );
    assert.equal(frozenRefresh.status, 503, "Post-await read_only freeze must block roster persistence with 503");

    // Unfreeze for final rename + overlapping refresh ordering checks
    main.room.sql.exec("DELETE FROM meta WHERE k = 'read_only'");

    // 9) Overlapping refreshes finishing out of order: stalled v1 must NOT overwrite fresher v2
    const v1Payload = structuredClone(savedValidPayload);
    const v2Payload = structuredClone(savedValidPayload);
    v2Payload.memberGroups[3].members.push({
      id: "second-new",
      name: "Second New",
      nameKo: "박신입",
      faceUv: "",
      boothIds: ["aibat"],
      active: true
    });
    let releaseSlowRefresh;
    holdGhFetchForTok = {
      tok: "gho_editor_tok",
      promise: new Promise((r) => { releaseSlowRefresh = r; })
    };
    ghPeoplePayload = v1Payload;
    const pRefreshV1 = main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor_tok" }
      })
    );
    await new Promise((r) => setImmediate(r));
    ghPeoplePayload = v2Payload;
    const pRefreshV2 = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor2_tok" }
      })
    );
    assert.equal(pRefreshV2.status, 200);
    assert.equal((await pRefreshV2.json()).count, 14);
    releaseSlowRefresh();
    const resV1 = await pRefreshV1;
    assert.equal(resV1.status, 200);
    assert.equal(main.room.getCachedRosterSync().length, 14, "Older stalled refresh must not roll back fresher 14-member roster");

    // 10) Correcting a linked member's Korean name in #admin releases orphan member_links row so they can re-link cleanly
    const renamedPayload = structuredClone(v2Payload);
    const targetM = renamedPayload.memberGroups[3].members.find((m) => m.id === "shinip-kim");
    targetM.nameKo = "김신입수정";
    ghPeoplePayload = renamedPayload;
    const renameRefresh = await main.room.fetch(
      new Request("https://yhih.example/api/roster-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer gho_editor2_tok" }
      })
    );
    assert.equal(renameRefresh.status, 200);
    const relinkRes = await main.room.fetch(
      new Request("https://yhih.example/api/member-links", {
        method: "POST",
        headers: { Authorization: "Bearer gho_newstudent_tok", "Content-Type": "application/json" },
        body: JSON.stringify({ action: "link", memberName: "김신입수정" })
      })
    );
    assert.equal(relinkRes.status, 200, "Orphan link for renamed member must be auto-released instead of 409-locking out");
    const relinkJson = await relinkRes.json();
    assert.equal(relinkJson.byLogin["new-student"], "김신입수정");
  } finally {
    globalThis.fetch = origFetch;
  }
});
