// DI Lab @ PNU — Shared Pure-ESM Lab Roster Projection & Validation (SSOT: content/people.json)
// Zero cloudflare:* imports so both Cloudflare Workers and Node unit tests import this directly.

export const METALAB_BOOTH_IDS = Object.freeze([
  "kg",
  "robot",
  "aibat",
  "lime",
  "lmo",
  "sac",
  "hpc",
  "pi"
]);

export const METALAB_BOOTH_ID_SET = new Set(METALAB_BOOTH_IDS);

export const ROSTER_ALLOWED_KEYS = Object.freeze([
  "active",
  "boothIds",
  "faceUv",
  "id",
  "nameEn",
  "nameKo"
]);

// Strictly allow empty string or safe repo-relative face_uv asset filenames (including #admin uploads).
const SAFE_FACE_UV_RE = /^(?:assets\/(?:uploads\/)?)?face_uv_[a-zA-Z0-9_-]{1,80}\.(?:jpg|jpeg|png|webp)$/;
const SAFE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

// Compiled fallback seed used ONLY if neither DO SQLite meta nor content/people.json is reachable.
export const SEED_LAB_ROSTER = Object.freeze([
  Object.freeze({ id: "joonhee-kang", nameKo: "강준희", nameEn: "Joonhee Kang", faceUv: "assets/face_uv_01.jpg", boothIds: Object.freeze(["pi"]), active: true }),
  Object.freeze({ id: "gaheun-shin", nameKo: "신가흔", nameEn: "Gaheun Shin", faceUv: "assets/face_uv_06.jpg", boothIds: Object.freeze(["kg"]), active: true }),
  Object.freeze({ id: "mugeun-son", nameKo: "손무근", nameEn: "Mu Geun Son", faceUv: "assets/face_uv_04.jpg", boothIds: Object.freeze(["lmo"]), active: true }),
  Object.freeze({ id: "hyeonji-shin", nameKo: "신현지", nameEn: "Hyeonji Shin", faceUv: "assets/face_uv_05.jpg", boothIds: Object.freeze(["kg"]), active: true }),
  Object.freeze({ id: "unhwan-lee", nameKo: "이운환", nameEn: "Un Hwan Lee", faceUv: "assets/face_uv_07.jpg", boothIds: Object.freeze(["lime"]), active: true }),
  Object.freeze({ id: "soyun-lee", nameKo: "이소윤", nameEn: "Soyun Lee", faceUv: "assets/face_uv_08.jpg", boothIds: Object.freeze(["sac"]), active: true }),
  Object.freeze({ id: "seongho-lee", nameKo: "이성호", nameEn: "Seongho Lee", faceUv: "assets/face_uv_09.jpg", boothIds: Object.freeze(["aibat"]), active: true }),
  Object.freeze({ id: "bokyeong-kim", nameKo: "김보경", nameEn: "Bokyeong Kim", faceUv: "assets/face_uv_10.jpg", boothIds: Object.freeze(["kg"]), active: true }),
  Object.freeze({ id: "huiyeol-lee", nameKo: "이희열", nameEn: "Huiyeol Lee", faceUv: "assets/face_uv_11.jpg", boothIds: Object.freeze(["sac", "hpc"]), active: true }),
  Object.freeze({ id: "sohyun-suk", nameKo: "석소현", nameEn: "Sohyun Suk", faceUv: "assets/face_uv_12.jpg", boothIds: Object.freeze(["kg"]), active: true }),
  Object.freeze({ id: "hyeokjin-seo", nameKo: "서혁진", nameEn: "Hyeok Jin Seo", faceUv: "assets/face_uv_13.jpg", boothIds: Object.freeze(["kg"]), active: true }),
  Object.freeze({ id: "chaeyun-jin", nameKo: "진채윤", nameEn: "Chaeyun Jin", faceUv: "assets/face_uv_14.jpg", boothIds: Object.freeze(["robot"]), active: true })
]);

export function normRosterKey(s) {
  return String(s || "")
    .replace(/\s*\([^)]*\)\s*/g, "")
    .replace(/[\s_-]+/g, "")
    .toLowerCase();
}

function stripParens(raw) {
  if (raw == null || raw === "") return "";
  if (typeof raw !== "string") {
    throw new Error("Expected string name value in people.json");
  }
  return raw
    .replace(/\s*\([^)]*\)\s*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeFaceUv(raw) {
  if (raw == null || raw === "") return "";
  if (typeof raw !== "string") {
    throw new Error("Invalid faceUv type (must be string)");
  }
  const clean = raw.trim();
  if (!clean) return "";
  if (!SAFE_FACE_UV_RE.test(clean)) {
    throw new Error(`Invalid faceUv path: ${clean}`);
  }
  return clean.startsWith("assets/") ? clean : `assets/${clean}`;
}

function normalizeBoothIds(raw, label) {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Invalid boothIds for ${label} (must be array)`);
  }
  const out = [];
  const seen = new Set();
  for (const entry of raw) {
    if (typeof entry !== "string") {
      throw new Error(`Invalid boothId entry for ${label}`);
    }
    const id = entry.trim().toLowerCase();
    if (!METALAB_BOOTH_ID_SET.has(id)) {
      throw new Error(`Unknown boothId '${id}' for ${label}`);
    }
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/**
 * Strictly projects content/people.json into the 6-key whitelist:
 *   { active, boothIds, faceUv, id, nameEn, nameKo }
 *
 * Security invariant: NEVER copies ghLogin, role, isAdmin, isOwner, email, links, or any other field.
 * Alumni are excluded from the active interactive roster; members with active === false are skipped.
 */
export function projectRoster(peopleJson) {
  if (!peopleJson || typeof peopleJson !== "object" || Array.isArray(peopleJson)) {
    throw new Error("people.json payload must be an object");
  }

  const rawEntries = [];
  if (peopleJson.pi && typeof peopleJson.pi === "object" && !Array.isArray(peopleJson.pi)) {
    rawEntries.push(peopleJson.pi);
  }
  if (!Array.isArray(peopleJson.memberGroups)) {
    throw new Error("people.json missing memberGroups array");
  }
  for (const grp of peopleJson.memberGroups) {
    if (!grp || typeof grp !== "object" || Array.isArray(grp) || !Array.isArray(grp.members)) {
      throw new Error("Invalid memberGroups entry (missing members array)");
    }
    for (const m of grp.members) {
      if (!m || typeof m !== "object" || Array.isArray(m)) {
        throw new Error("Invalid member entry in memberGroups");
      }
      rawEntries.push(m);
    }
  }

  const projected = [];
  const seenIds = new Set();
  const seenNamesKo = new Set();

  for (const person of rawEntries) {
    const isActive = person.active !== false;
    if (!isActive) continue;

    const nameKo = stripParens(person.nameKo);
    const nameEn = stripParens(person.nameEn || person.name);
    if (!nameKo || nameKo.length > 40) {
      throw new Error(`Invalid or empty nameKo in people.json (${person.id || nameEn || "unknown"})`);
    }
    if (!nameEn || nameEn.length > 80) {
      throw new Error(`Invalid or empty nameEn in people.json (${nameKo})`);
    }

    const rawId = typeof person.id === "string" ? person.id.trim() : "";
    if (!rawId || !SAFE_ID_RE.test(rawId)) {
      throw new Error(`Invalid or missing id for member '${nameKo}'`);
    }
    const idLower = rawId.toLowerCase();
    if (seenIds.has(idLower)) {
      throw new Error(`Duplicate member id '${rawId}'`);
    }
    const nameKey = normRosterKey(nameKo);
    if (seenNamesKo.has(nameKey)) {
      throw new Error(`Duplicate member nameKo '${nameKo}'`);
    }

    const faceUv = normalizeFaceUv(person.faceUv);
    const boothIds = normalizeBoothIds(person.boothIds, nameKo);

    seenIds.add(idLower);
    seenNamesKo.add(nameKey);

    // Construct an exact 6-key plain object (never spreading raw person fields).
    projected.push({
      id: rawId,
      nameKo,
      nameEn,
      faceUv,
      boothIds,
      active: true
    });
  }

  if (projected.length === 0) {
    throw new Error("Projected active roster must not be empty");
  }

  return projected;
}

/**
 * Validates a people.json candidate against schema rules AND guards against >50% sudden shrink
 * compared to the previous valid roster.
 */
export function validateRosterUpdate(peopleJson, previousRoster) {
  let roster;
  try {
    roster = projectRoster(peopleJson);
  } catch (err) {
    return { ok: false, error: (err && err.message) || "Invalid roster payload" };
  }

  if (Array.isArray(previousRoster) && previousRoster.length > 0) {
    // Reject >50% shrink (e.g., 12 -> 5 rejected; 12 -> 6 is exact 50%, allowed).
    if (roster.length * 2 < previousRoster.length) {
      return {
        ok: false,
        error: `Roster shrink guard triggered: ${previousRoster.length} -> ${roster.length} (>50% drop)`
      };
    }
  }

  return { ok: true, roster };
}

/**
 * Validates a cached roster array read from DO SQLite meta.
 */
export function sanitizeCachedRoster(rawRoster) {
  if (!Array.isArray(rawRoster) || rawRoster.length === 0) return null;
  const out = [];
  const seenIds = new Set();
  const seenNames = new Set();
  try {
    for (const item of rawRoster) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      if (item.active !== true) continue;
      const id = typeof item.id === "string" ? item.id.trim() : "";
      const nameKo = stripParens(item.nameKo);
      const nameEn = stripParens(item.nameEn);
      if (!id || !SAFE_ID_RE.test(id) || !nameKo || !nameEn) return null;
      const idLow = id.toLowerCase();
      const nameLow = normRosterKey(nameKo);
      if (seenIds.has(idLow) || seenNames.has(nameLow)) return null;
      seenIds.add(idLow);
      seenNames.add(nameLow);
      out.push({
        id,
        nameKo,
        nameEn,
        faceUv: normalizeFaceUv(item.faceUv),
        boothIds: normalizeBoothIds(item.boothIds, nameKo),
        active: true
      });
    }
  } catch (_) {
    return null;
  }
  return out.length > 0 ? out : null;
}

/**
 * Derives { [boothId]: string[] } (Korean member names) directly from the unified roster.
 */
export function deriveBoothOwnersByBooth(roster) {
  const byBooth = {};
  for (const bid of METALAB_BOOTH_IDS) byBooth[bid] = [];
  for (const member of Array.isArray(roster) ? roster : []) {
    if (!member || member.active === false) continue;
    for (const bid of Array.isArray(member.boothIds) ? member.boothIds : []) {
      if (Object.prototype.hasOwnProperty.call(byBooth, bid) && !byBooth[bid].includes(member.nameKo)) {
        byBooth[bid].push(member.nameKo);
      }
    }
  }
  return byBooth;
}

/**
 * Unified single-source booth edit check:
 * 1) Verified Org Owner / admin (`ghUser.isAdmin`) -> allowed.
 * 2) Verified `member_links` linked member (`linkedMemberName`) whose roster `boothIds` includes `boothId` -> allowed.
 * 3) Admin-delegated `customOwners` (`metalab_booths.owners_json`) matching `ghUser.login` or `linkedMemberName` -> allowed.
 * Never trusts GitHub display names or editable `ghLogin` fields from people.json.
 */
export function canEditBoothWithRoster(boothId, ghUser, roster, customOwners, linkedMemberName) {
  if (!ghUser || !ghUser.ok) return false;
  if (ghUser.isAdmin) return true;
  const bid = String(boothId || "").trim().toLowerCase();
  if (!METALAB_BOOTH_ID_SET.has(bid)) return false;

  const linkedK = normRosterKey(linkedMemberName || "");
  if (linkedK) {
    const matchedMember = (Array.isArray(roster) ? roster : []).find(
      (m) => m && m.active !== false && normRosterKey(m.nameKo) === linkedK
    );
    if (matchedMember && Array.isArray(matchedMember.boothIds) && matchedMember.boothIds.includes(bid)) {
      return true;
    }
  }

  const loginExact = String(ghUser.login || "").trim().toLowerCase();
  if (Array.isArray(customOwners) && customOwners.length > 0) {
    return customOwners.some((entry) => {
      const raw = String(entry || "").trim();
      if (!raw) return false;
      if (loginExact && raw.toLowerCase() === loginExact) return true;
      const nk = normRosterKey(raw);
      return Boolean(nk && linkedK && nk === linkedK);
    });
  }
  return false;
}
