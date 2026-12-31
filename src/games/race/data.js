// 311 Grand Prix — static tables. Units: metres, seconds, radians unless a name says otherwise.

function deepFreeze(value) {
  Object.values(value).forEach((v) => {
    if (v && typeof v === "object") deepFreeze(v);
  });
  return Object.freeze(value);
}

// --- Time model ---
export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.1;
export const MAX_SUBSTEPS = 6;

// --- Circuit: closed curve x(th), z(th) sampled at `segments` points, s = arc length from the start line ---
export const TRACK_SPEC = deepFreeze({
  segments: 160,
  xHarmonics: [54, 14, -6], // sin(th), sin(2th), sin(3th)
  zLoop: 76, // zLoop * (1 - cos(th))
  zTwist: 10, // zTwist * sin(2th)
  roadWidth: 16,
  // `ratio` is the fraction of a lap, `d` the lateral offset (+ = right of travel)
  boostPads: [
    { ratio: 0.12, d: -3.2 },
    { ratio: 0.3, d: 0 },
    { ratio: 0.5, d: 3.2 },
    { ratio: 0.72, d: -3.2 },
    { ratio: 0.88, d: 0 }
  ],
  itemRows: [0.2, 0.42, 0.62, 0.8],
  itemLanes: [-3.4, 0, 3.4]
});

// --- Kart mode rules ---
export const ARCADE = deepFreeze({
  laps: 2,
  countdownSec: 3,
  topSpeed: 28,
  accel: 15,
  boostAccel: 28,
  overspeedDecay: 4.5,
  brakeRate: 6.5,
  boostMult: 1.48,
  miniTurboMult: 1.24,
  steer: { turnRate: 1.75, driftTurnRate: 2.45, minFactor: 0.28, fullSpeed: 12 },
  grip: { normal: 9.5, drift: 2.8 },
  drift: {
    minSpeed: 8.5,
    minSteer: 0.12,
    angle: 0.42,
    angleRate: 10,
    speedMult: 0.92,
    steerMix: 0.72,
    steerBias: 0.38,
    gaugePerSec: 36
  },
  // Ordered strongest first: the first tier whose charge time was reached is awarded
  miniTurbo: [
    { tier: 2, chargeSec: 1.15, boostSec: 1.45 },
    { tier: 1, chargeSec: 0.42, boostSec: 0.85 }
  ],
  gauge: { start: 50, max: 100, idlePerSec: 5, boostSec: 2.2 },
  // freshPressOnly: the accelerator must be pressed inside the last armSec; one held since earlier does not count
  rocket: { armSec: 0.85, boostSec: 1.1, freshPressOnly: true },
  spin: { sec: 1, crawlSpeed: 4.5, crawlRate: 4, velocityKeep: 0.35, visualTurnRate: 12 },
  // The rebound is bounceKeep of the speed into the rail. tangentKeep applies in full from fullImpact (m/s) upwards
  // and fades out below it; contacts softer than cueSpeed make no sound or smoke.
  wall: {
    playerMargin: 0.82,
    aiMargin: 0.85,
    bounceKeep: 0.65,
    tangentKeep: 0.88,
    fullImpact: 7.4,
    cueSpeed: 1.5,
    headingAssist: 0.28
  },
  // After the finish line: speed ramps to zero over `sec` while the kart follows the road
  coast: { sec: 1.5, lookSec: 0.35, steerGain: 3 },
  contact: {
    radius: 1.55,
    cooldownSec: 0.22,
    shieldPush: 3.5,
    ai: { push: 8.8, separation: 0.6 },
    remote: { push: 9.2, separation: 0.65 },
    aiKnock: 8.5
  },
  pad: { halfWidth: 1.65, halfLength: 2.5, boostSec: 1.45, repeatCueBelowSec: 0.7 },
  itemBox: { reach: 1.5, cooldownSec: 5 },
  nitroSec: 2.3,
  shieldSec: 4,
  banana: { reach: 1.2, aiReachD: 1.25, lifeSec: 16, max: 18, dropBehind: 2.6, edgeMargin: 1, matchTolerance: 0.05 },
  wrongWay: { headingDot: -0.35, minSpeed: 2.5 },
  ai: {
    baseSpeed: 25.8,
    speedStep: 0.9,
    wobbleAmp: 1.6,
    wobbleRate: 1.1,
    boostMult: 1.32,
    boostSec: 1.25,
    boostChancePerSec: 0.22,
    boostAccel: 26,
    spinSpeed: 5,
    lateralDamping: 6.5,
    lineRate: 1.1,
    // turn = heading change (rad) over the next lookAhead metres. Karts move `pull` of the way from their own lane to the
    // inside, so they never stack up. The inside offset is min(insideD, tightness / turn): a hairpin has no room for more.
    corner: { lookAhead: 16, fullTurn: 0.5, pull: 0.55, insideD: 4.6, tightness: 2.4 },
    // At racing speed a banana closer than about 19 m can no longer be avoided
    dodge: { lookAhead: 30, clearance: 2.4 },
    wallBounceKeep: 0.6,
    wallBounceMin: 3,
    leanPerVd: 0.04,
    leanMax: 0.4
  }
});

export const ITEM_TABLE = deepFreeze([
  { id: "nitro", weight: 0.45 },
  { id: "banana", weight: 0.3 },
  { id: "shield", weight: 0.25 }
]);

// All karts share identical stats; the choice is cosmetic
export const VEHICLES = deepFreeze([
  { id: "kart", name: "DI연습카트" },
  { id: "scooter", name: "전동 킥보드" },
  { id: "toilet", name: "똥이 들어있는 변기" },
  { id: "rocket_chair", name: "로켓 연구실 바퀴의자" }
]);

export const AI_GRID = deepFreeze([
  { sOff: 0, d: -4.2, vehicle: "kart" },
  { sOff: 0, d: 4.2, vehicle: "scooter" },
  { sOff: -2.6, d: -4.2, vehicle: "toilet" },
  { sOff: -2.6, d: 0, vehicle: "rocket_chair" },
  { sOff: -2.6, d: 4.2, vehicle: "kart" }
]);

// --- Quick draw (autonomous sprint). Distances are abstract track units: 1000 units = 300 displayed metres ---
export const DRAW = deepFreeze({
  trackLen: 1000,
  worldLen: 120,
  displayMeters: 300,
  fastForwardRate: 2.5,
  baseSpeed: [31.8, 2.8], // [min, span]
  startCooldown: [1.5, 2],
  recoverCooldown: [2.6, 1.8],
  wobble: { amp: 2.4, rate: 3.1 },
  spurt: { afterSec: 22.5, leadPos: 760 },
  events: { afterSec: 2, finishBuffer: 45 },
  boost: { sec: [1.25, 0.55], speedMult: 1.88, chance: 0.22, spurtChance: 0.34, trailingGap: 85, trailingBonus: 0.14 },
  trip: { sec: [1.15, 0.4], speedMult: 0.14, chance: 0.19, spurtChance: 0.26, leadingGap: 18, leadingBonus: 0.08 },
  catchUp: { fromSec: 5, toSec: 23.5, gap: 75, bonus: 5.5, leadGap: 5, spread: 95, leadPenalty: 2.2 },
  afterWinnerMult: 1.45,
  strideRate: { normal: 13, boost: 24, trip: 3 },
  photoFinishSec: 0.3
});

// Normalised name keys that never appear in race rosters
export const EXCLUDED_RACE_KEYS = new Set(["화영식", "yeongsikhwa", "김민경", "minkyungkim", "minkyung"]);
