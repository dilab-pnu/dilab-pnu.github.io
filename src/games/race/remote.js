// Remote karts: snapshot validation, dead reckoning and grid placement. Entries are plain data keyed by cid.
import { TRACK_SPEC, VEHICLES } from "./data.js";

const DEFAULT_NAME = "레이서";
const LOBBY_STATES = new Set(["lobby", "ready", "racing", "finished"]);
const VEHICLE_IDS = new Set(VEHICLES.map((v) => v.id));
const MAX_LEAD_SEC = 0.25;
const MAX_NET_LEAD_SEC = 0.15;
const DEFAULT_NET_LEAD_SEC = 0.06;
const MAX_SPEED = 60;
// Outside this range consecutive snapshots are too close (burst) or too far apart (stall) to derive a velocity
const MIN_GAP_SEC = 0.02;
const MAX_GAP_SEC = 0.5;
const MAX_GRID_SPACING = 2.6;
const GRID_SPREAD = 0.775; // fraction of the road width the full grid may occupy

export function isPlaceholderName(name) {
  const t = String(name || "").trim().toLowerCase();
  return !t || t === "me" || t === "racer" || t === "guest" || t === "player";
}

/**
 * Applies one player record from the relay and returns its entry (null when ignored).
 * ctx: { localCid, startFrame, source }. Use source "lobby" for race_init / race_lobby / race_join / race_finish:
 * those re-send the server's last stored coordinates, so for a known kart only metadata is taken from them.
 */
export function applyRemoteSnapshot(map, p, nowMs, ctx) {
  if (!p || !p.cid || p.cid === ctx.localCid) return null;
  const hasX = p.x != null && p.x !== "" && Number.isFinite(Number(p.x));
  const hasZ = p.z != null && p.z !== "" && Number.isFinite(Number(p.z));
  const hasYaw = p.yaw != null && p.yaw !== "" && Number.isFinite(Number(p.yaw));
  const hasDist = p.y != null && p.y !== "" && Number.isFinite(Number(p.y));
  const px = hasX ? Number(p.x) : 0;
  const pz = hasZ ? Number(p.z) : 0;
  // The relay stores (0,0) until a kart reports its first real position
  const useStart = (!hasX || !hasZ) || (px === 0 && pz === 0);

  let entry = map.get(p.cid);
  if (!entry) {
    entry = {
      cid: p.cid,
      name: DEFAULT_NAME,
      color: "",
      faceUv: "",
      vehicle: "kart",
      lobbyState: "lobby",
      pose: "drive",
      inGrid: false,
      x: useStart ? ctx.startFrame.x : px,
      z: useStart ? ctx.startFrame.z : pz,
      yaw: !useStart && hasYaw ? Number(p.yaw) : ctx.startFrame.heading,
      vx: 0,
      vz: 0,
      dist: !useStart && hasDist ? Number(p.y) : 0,
      distRate: 0,
      rxAt: null,
      finished: false,
      finishSec: 0
    };
    map.set(p.cid, entry);
  } else if (!useStart && ctx.source !== "lobby") {
    // A name or kart change also re-broadcasts race_state with old coordinates; a moving kart never repeats a position
    const resent = px === entry.x && pz === entry.z && Number(p.speed) > 1;
    if (!resent) {
      const dist = hasDist ? Number(p.y) : entry.dist;
      updateVelocity(entry, px, pz, dist, nowMs);
      entry.x = px;
      entry.z = pz;
      entry.dist = dist;
      entry.rxAt = nowMs;
      if (hasYaw) entry.yaw = Number(p.yaw);
    }
  }
  applyMetadata(entry, p);
  return entry;
}

function updateVelocity(entry, x, z, dist, nowMs) {
  const gap = entry.rxAt === null ? 0 : (nowMs - entry.rxAt) / 1000;
  const vx = (x - entry.x) / gap;
  const vz = (z - entry.z) / gap;
  // Implausible speeds are teleports: jump to the new position but do not extrapolate from it
  if (gap > MIN_GAP_SEC && gap < MAX_GAP_SEC && Math.hypot(vx, vz) <= MAX_SPEED) {
    entry.vx = entry.vx * 0.4 + vx * 0.6;
    entry.vz = entry.vz * 0.4 + vz * 0.6;
    const rate = (dist - entry.dist) / gap;
    entry.distRate = rate >= 0 && rate <= MAX_SPEED ? rate : 0;
  } else {
    entry.vx = 0;
    entry.vz = 0;
    entry.distRate = 0;
  }
}

function applyMetadata(entry, p) {
  if (!isPlaceholderName(p.name)) entry.name = String(p.name).trim().slice(0, 24);
  if (typeof p.color === "string") entry.color = p.color;
  if (typeof p.faceUv === "string") entry.faceUv = p.faceUv;
  if (VEHICLE_IDS.has(p.vehicle)) entry.vehicle = p.vehicle;
  if (typeof p.pose === "string" && p.pose) entry.pose = p.pose;
  if (LOBBY_STATES.has(p.state)) entry.lobbyState = p.state;
  const finishMs = Number(p.finishMs);
  if (p.state === "finished" && finishMs > 0) {
    entry.finished = true;
    entry.finishSec = finishMs / 1000;
  }
}

/**
 * Extrapolates an entry to "now" and writes the kart shape that tickArcade()/computeRank() expect.
 * rttMs may be null/Infinity while no ping has completed. Reuse `out` per kart.
 */
export function predictRemote(entry, nowMs, rttMs, out = {}) {
  let lead = 0;
  if (entry.rxAt !== null && entry.lobbyState === "racing" && !entry.finished) {
    const netLead = Number.isFinite(rttMs) ? Math.min(MAX_NET_LEAD_SEC, rttMs / 1000) : DEFAULT_NET_LEAD_SEC;
    lead = Math.min(MAX_LEAD_SEC, Math.max(0, (nowMs - entry.rxAt) / 1000) + netLead);
  }
  out.id = entry.cid;
  out.x = entry.x + entry.vx * lead;
  out.z = entry.z + entry.vz * lead;
  out.yaw = entry.yaw;
  out.dist = Math.max(0, entry.dist + entry.distRate * lead);
  out.finished = entry.finished;
  out.finishSec = entry.finishSec;
  // Someone who finished and went back to the lobby still holds their place in this race
  out.contending = entry.inGrid && (entry.finished || entry.lobbyState === "racing");
  return out;
}

/**
 * Lines everyone up for race_start. ctx: { localCid, startFrame }.
 * joined=false means the race started without this client, and nothing was changed.
 */
export function applyRaceGrid(map, grid, ctx) {
  const slots = grid.filter((g) => g && g.cid);
  if (!slots.some((g) => g.cid === ctx.localCid)) return { joined: false, localD: 0, humanCount: slots.length };

  const spacing = Math.min(MAX_GRID_SPACING, (TRACK_SPEC.roadWidth * GRID_SPREAD) / Math.max(1, slots.length - 1));
  let localD = 0;
  map.forEach((entry) => {
    entry.inGrid = false;
  });
  slots.forEach((slot, i) => {
    const order = Number.isInteger(slot.gridIdx) ? slot.gridIdx : i;
    const d = (order - (slots.length - 1) / 2) * spacing;
    if (slot.cid === ctx.localCid) {
      localD = d;
      return;
    }
    const entry = map.get(slot.cid);
    if (!entry) return;
    const { x, z, rx, rz, heading } = ctx.startFrame;
    Object.assign(entry, {
      inGrid: true,
      lobbyState: "racing",
      pose: "drive",
      x: x + rx * d,
      z: z + rz * d,
      yaw: heading,
      vx: 0,
      vz: 0,
      dist: 0,
      distRate: 0,
      rxAt: null,
      finished: false,
      finishSec: 0
    });
    if (VEHICLE_IDS.has(slot.vehicle)) entry.vehicle = slot.vehicle;
  });
  return { joined: true, localD, humanCount: slots.length };
}
