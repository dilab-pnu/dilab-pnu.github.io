import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ROSTER_ALLOWED_KEYS,
  SEED_LAB_ROSTER,
  projectRoster,
  validateRosterUpdate,
  sanitizeCachedRoster,
  deriveBoothOwnersByBooth,
  canEditBoothWithRoster
} from "./roster.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

function loadRealPeopleJson() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "content", "people.json"), "utf8"));
}

// Frozen 12-active / 2-inactive / 1-alumna fixture so normal #admin member additions/graduations never break CI count tests.
function makeFrozenPeopleFixture() {
  return {
    pi: { id: "joonhee-kang", nameKo: "강준희", nameEn: "Joonhee Kang", faceUv: "assets/face_uv_01.jpg", boothIds: ["pi"], active: true },
    memberGroups: [
      {
        titleKo: "박사과정",
        titleEn: "Ph.D. Students",
        members: [
          { id: "minkyung-kim", name: "Minkyung Kim", nameKo: "김민경", faceUv: "", boothIds: [], active: false },
          { id: "yeongsik-hwa", name: "Yeongsik Hwa", nameKo: "화영식", faceUv: "", boothIds: [], active: false }
        ]
      },
      {
        titleKo: "석박사통합과정",
        titleEn: "Integrated M.S. / Ph.D. Students",
        members: [
          { id: "gaheun-shin", name: "Gaheun Shin (Lab Head)", nameKo: "신가흔 (Lab Head)", faceUv: "assets/face_uv_06.jpg", boothIds: ["kg"], active: true },
          { id: "mugeun-son", name: "Mu Geun Son", nameKo: "손무근", faceUv: "assets/face_uv_04.jpg", boothIds: ["lmo"], active: true },
          { id: "hyeonji-shin", name: "Hyeonji Shin", nameKo: "신현지", faceUv: "assets/face_uv_05.jpg", boothIds: ["kg"], active: true },
          { id: "unhwan-lee", name: "Un Hwan Lee", nameKo: "이운환", faceUv: "assets/face_uv_07.jpg", boothIds: ["lime"], active: true }
        ]
      },
      {
        titleKo: "석사과정",
        titleEn: "M.S. Students",
        members: [
          { id: "soyun-lee", name: "Soyun Lee", nameKo: "이소윤", faceUv: "assets/face_uv_08.jpg", boothIds: ["sac"], active: true },
          { id: "seongho-lee", name: "Seongho Lee", nameKo: "이성호", faceUv: "assets/face_uv_09.jpg", boothIds: ["aibat"], active: true },
          { id: "bokyeong-kim", name: "Bokyeong Kim", nameKo: "김보경", faceUv: "assets/face_uv_10.jpg", boothIds: ["kg"], active: true },
          { id: "huiyeol-lee", name: "Huiyeol Lee", nameKo: "이희열", faceUv: "assets/face_uv_11.jpg", boothIds: ["sac", "hpc"], active: true }
        ]
      },
      {
        titleKo: "학부연구생",
        titleEn: "Undergraduate Researchers",
        members: [
          { id: "sohyun-suk", name: "Sohyun Suk", nameKo: "석소현", aliases: ["Sohyun Seok"], faceUv: "assets/face_uv_12.jpg", boothIds: ["kg"], active: true },
          { id: "hyeokjin-seo", name: "Hyeok Jin Seo", nameKo: "서혁진", faceUv: "assets/face_uv_13.jpg", boothIds: ["kg"], active: true },
          { id: "chaeyun-jin", name: "Chaeyun Jin", nameKo: "진채윤", faceUv: "assets/face_uv_14.jpg", boothIds: ["robot"], active: true }
        ]
      }
    ],
    alumni: [
      { id: "yewon-yang", name: "Yewon Yang", nameKo: "양예원", degree: "M.S.", degreeKo: "석사" }
    ]
  };
}

test("roster-privilege: projectRoster strictly whitelists ONLY 6 safe keys and strips injected ghLogin/isAdmin/role fields", () => {
  // Structural check on live content/people.json (count-independent so #admin edits never break CI)
  const liveProjected = projectRoster(loadRealPeopleJson());
  assert.ok(liveProjected.length >= 1, "Live content/people.json must project at least 1 active member");
  for (const entry of liveProjected) {
    assert.deepEqual(Object.keys(entry).sort(), Array.from(ROSTER_ALLOWED_KEYS));
  }

  const malicious = makeFrozenPeopleFixture();
  // Inject privilege escalation payloads into PI and a member
  malicious.pi.isAdmin = true;
  malicious.pi.isOwner = true;
  malicious.pi.role = "owner";
  malicious.pi.ghLogin = "polar2251";
  malicious.memberGroups[1].members[0].isAdmin = true;
  malicious.memberGroups[1].members[0].role = "owner";
  malicious.memberGroups[1].members[0].ghLogin = "polar2251";
  malicious.memberGroups[1].members[0].__proto__ = { polluted: true };

  const projected = projectRoster(malicious);
  assert.equal(projected.length, 12, "Frozen 12-active fixture must project exactly 12 active members (excluding inactive & alumni)");

  for (const entry of projected) {
    assert.deepEqual(
      Object.keys(entry).sort(),
      Array.from(ROSTER_ALLOWED_KEYS),
      `Projected entry for ${entry.nameKo} leaked unexpected keys`
    );
    assert.equal("ghLogin" in entry, false);
    assert.equal("isAdmin" in entry, false);
    assert.equal("isOwner" in entry, false);
    assert.equal("role" in entry, false);
    assert.equal("email" in entry, false);
    assert.equal(entry.active, true);
  }

  // Verify parenthetical "(Lab Head)" is stripped cleanly for canonical member-link matching
  const gaheun = projected.find((m) => m.id === "gaheun-shin");
  assert.ok(gaheun);
  assert.equal(gaheun.nameKo, "신가흔");
  assert.equal(gaheun.nameEn, "Gaheun Shin");
  assert.deepEqual(gaheun.boothIds, ["kg"]);
  assert.equal(gaheun.faceUv, "assets/face_uv_06.jpg");

  // Inactive members (김민경, 화영식) and alumni must NOT enter interactive roster
  assert.equal(projected.some((m) => m.nameKo === "김민경" || m.nameKo === "화영식"), false);
  assert.equal(projected.some((m) => m.nameKo === "양예원"), false);
});

test("roster validation: rejects malicious faceUv paths, unknown boothIds, duplicates, empty roster, and >50% shrink", () => {
  const base = makeFrozenPeopleFixture();
  const baseRoster = projectRoster(base);

  // 1) Malicious faceUv paths (traversal, external URL, javascript:, non-face_uv path)
  for (const badFace of [
    "https://evil.example/face_uv_01.jpg",
    "../secret/face_uv_01.jpg",
    "assets/face_uv_01.jpg?x=1",
    "javascript:alert(1)",
    "assets/members_01.webp",
    "assets/uploads/../../face_uv_01.jpg"
  ]) {
    const copy = structuredClone(base);
    copy.memberGroups[1].members[0].faceUv = badFace;
    const res = validateRosterUpdate(copy, baseRoster);
    assert.equal(res.ok, false, `Must reject bad faceUv: ${badFace}`);
  }

  // Valid #admin uploaded face_uv under assets/uploads/ MUST be accepted
  const uploadCopy = structuredClone(base);
  uploadCopy.memberGroups[1].members[0].faceUv = "assets/uploads/face_uv_1735689600_ab12_shin.jpg";
  assert.equal(validateRosterUpdate(uploadCopy, baseRoster).ok, true);

  // 2) Unknown boothId rejected
  const badBooth = structuredClone(base);
  badBooth.memberGroups[1].members[0].boothIds = ["kg", "evil_booth"];
  assert.equal(validateRosterUpdate(badBooth, baseRoster).ok, false);

  // 3) Duplicate nameKo rejected
  const dupName = structuredClone(base);
  dupName.memberGroups[1].members.push({
    id: "gaheun-dup",
    name: "Gaheun Two",
    nameKo: "신가흔",
    faceUv: "",
    boothIds: [],
    active: true
  });
  assert.equal(validateRosterUpdate(dupName, baseRoster).ok, false);

  // 4) Empty active roster rejected
  const emptyActive = { pi: { ...base.pi, active: false }, memberGroups: [{ members: [] }], alumni: [] };
  assert.equal(validateRosterUpdate(emptyActive, baseRoster).ok, false);

  // 5) >50% shrink guard: 12 -> 5 rejected, 12 -> 6 allowed
  const shrink5 = {
    pi: base.pi,
    memberGroups: [{ members: base.memberGroups[1].members.slice(0, 4) }],
    alumni: []
  };
  const r5 = validateRosterUpdate(shrink5, baseRoster);
  assert.equal(r5.ok, false, "12 -> 5 (>50% drop) must be rejected by shrink guard");
  assert.match(r5.error, />50% drop/);

  const shrink6 = {
    pi: base.pi,
    memberGroups: [{ members: base.memberGroups[1].members.concat(base.memberGroups[2].members.slice(0, 1)) }],
    alumni: []
  };
  assert.equal(validateRosterUpdate(shrink6, baseRoster).ok, true, "12 -> 6 (exact 50%) is permitted");
});

test("canEditBoothWithRoster: authorizes via verified member_links + boothIds[], blocks display-name & login-alias spoofing", () => {
  const roster = projectRoster(makeFrozenPeopleFixture());
  const ownersByBooth = deriveBoothOwnersByBooth(roster);
  assert.ok(ownersByBooth.kg.includes("신가흔"));
  assert.ok(ownersByBooth.sac.includes("이희열") && ownersByBooth.hpc.includes("이희열"));
  assert.deepEqual(ownersByBooth.robot, ["진채윤"]);

  // Unlinked outsider with spoofed display name or matching login alias ("gaheun") MUST be denied
  assert.equal(
    canEditBoothWithRoster("kg", { ok: true, login: "random_outsider", name: "신가흔", isAdmin: false }, roster, [], ""),
    false
  );
  assert.equal(
    canEditBoothWithRoster("kg", { ok: true, login: "gaheun", name: "Gaheun Shin", isAdmin: false }, roster, [], ""),
    false,
    "Unlinked login-alias matching must be disabled; ownership requires verified member_links"
  );

  // Linked member whose roster boothIds includes "kg" is allowed on "kg", denied on "robot"
  const memberUser = { ok: true, login: "some_gh_handle", name: "Anything", isAdmin: false };
  assert.equal(canEditBoothWithRoster("kg", memberUser, roster, [], "신가흔"), true);
  assert.equal(canEditBoothWithRoster("robot", memberUser, roster, [], "신가흔"), false);

  // Admin-delegated customOwners allows exact lowercase login match (NOT hyphen-stripped spoofing)
  assert.equal(
    canEditBoothWithRoster("robot", { ok: true, login: "Guest-Helper", name: "", isAdmin: false }, roster, ["guest-helper"], ""),
    true
  );
  assert.equal(
    canEditBoothWithRoster("robot", { ok: true, login: "guesthelper", name: "", isAdmin: false }, roster, ["guest-helper"], ""),
    false,
    "Custom owner login check must use exact lowercase comparison"
  );

  // Verified Owner/Admin always allowed
  assert.equal(
    canEditBoothWithRoster("pi", { ok: true, login: "lab_owner", name: "", isAdmin: true }, roster, [], ""),
    true
  );

  // Cached roster sanitizer rejects malformed payloads and accepts SEED_LAB_ROSTER
  assert.equal(sanitizeCachedRoster(null), null);
  assert.equal(sanitizeCachedRoster([]), null);
  assert.equal(sanitizeCachedRoster([{ id: "x", nameKo: "홍", nameEn: "Hong", faceUv: "https://bad", boothIds: [], active: true }]), null);
  assert.equal(sanitizeCachedRoster(SEED_LAB_ROSTER).length, 12);

  // Malformed memberGroups entry and non-string name values fail closed; deriveBoothOwnersByBooth guards prototype keys
  const corruptGroup = makeFrozenPeopleFixture();
  corruptGroup.memberGroups[2].members = null;
  assert.equal(validateRosterUpdate(corruptGroup, roster).ok, false, "Malformed memberGroups entry must fail closed");

  const nonStringName = makeFrozenPeopleFixture();
  nonStringName.memberGroups[1].members[0].nameKo = { evil: true };
  assert.equal(validateRosterUpdate(nonStringName, roster).ok, false, "Non-string nameKo must fail closed");

  const protoSafe = deriveBoothOwnersByBooth([{ id: "p", nameKo: "홍", nameEn: "Hong", faceUv: "", boothIds: ["toString", "kg"], active: true }]);
  assert.deepEqual(protoSafe.kg, ["홍"]);
});

test("yhih_core.js client roster sync: 3-word English names, colliding given names, alias preservation, and stale-source guard", async () => {
  const vm = await import("node:vm");
  const coreSrc = fs.readFileSync(path.join(ROOT, "your-home-is-here", "js", "engine", "yhih_core.js"), "utf8");
  const realPeople = makeFrozenPeopleFixture();
  let resolveReady;
  const readyPromise = new Promise((r) => { resolveReady = r; });

  const workerRoster = projectRoster(realPeople);
  workerRoster.push({
    id: "new-member",
    nameKo: "김신입",
    nameEn: "Min Ji Kim",
    faceUv: "assets/uploads/face_uv_new.jpg",
    boothIds: ["robot"],
    active: true
  });

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise,
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        roster: workerRoster,
        byLogin: { "bbo-k": "김보경" },
        byMember: { "김보경": "bbo-k" }
      })
    }),
    window: null
  };
  sandbox.window = {
    DILAB_CONFIG: { yhihApiOrigin: "https://yhih.example" },
    DILabContent: { ready: readyPromise },
    LAB_DATA: structuredClone(realPeople),
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(coreSrc, sandbox, { filename: "yhih_core.js" });

  const core = sandbox.window.YHIHCore;
  core.configure({ assetBase: "../assets/" });

  // 1) 3-word English names ("Mu Geun Son", "Un Hwan Lee", "Hyeok Jin Seo") generate proper reversed + given keys
  assert.equal(core.lookupFaceUvByName("sonmugeun"), "../assets/face_uv_04.jpg");
  assert.equal(core.lookupFaceUvByName("mugeun"), "../assets/face_uv_04.jpg");
  assert.equal(core.lookupFaceUvByName("leeunhwan"), "../assets/face_uv_07.jpg");
  assert.equal(core.lookupFaceUvByName("unhwan"), "../assets/face_uv_07.jpg");
  assert.equal(core.lookupFaceUvByName("seohyeokjin"), "../assets/face_uv_13.jpg");
  assert.equal(core.lookupFaceUvByName("hyeokjin"), "../assets/face_uv_13.jpg");
  assert.equal(core.lookupFaceUvByName("mu"), "", "2-char syllable fragment must not be indexed");
  assert.equal(core.lookupFaceUvByName("Sohyun Seok"), "../assets/face_uv_12.jpg", "people.json alias must resolve");

  // 2) Worker fetchMemberLinks updates roster to 13, preserves people.json aliases, and uses exact lowercase login keys
  await core.fetchMemberLinks(true);
  assert.equal(core.OFFICIAL_LAB_ROSTER.length, 13);
  assert.equal(core.lookupFaceUvByName("Sohyun Seok"), "../assets/face_uv_12.jpg", "Worker roster must not wipe people.json aliases");
  assert.equal(core.lookupFaceUvByName("bbo-k"), "../assets/face_uv_10.jpg");
  assert.equal(core.getLinkedMemberName("bbo-k"), "김보경");
  assert.equal(core.getLinkedMemberName("bbok"), "", "Hyphenless lookalike login must NOT match hyphenated member_link");

  // 3) Late DILabContent.ready from stale people.json (12 members) must NOT roll back fresher 13-member Worker roster
  resolveReady();
  await new Promise((r) => setImmediate(r));
  assert.equal(core.OFFICIAL_LAB_ROSTER.length, 13, "Stale LAB_DATA must not overwrite fresher Worker roster");
});

