// Closed-circuit geometry: arc-length sampling and closest-point projection (pure math).
import { TRACK_SPEC } from "./data.js";

// Segments searched on each side of the hint before trusting the local result
const HINT_REACH = 14;
// Farther than this from every nearby point means the hint is stale (teleport), so scan the whole loop
const STALE_HINT_DIST_SQ = 900;

/**
 * Frame fields: position x/z, unit tangent tx/tz, unit right vector rx/rz, heading = atan2(tx, tz).
 * `out` objects are written in place so per-tick callers allocate nothing.
 */
export function createCircuit(spec = TRACK_SPEC) {
  const count = spec.segments;
  const [h1, h2, h3] = spec.xHarmonics;
  const points = [];
  for (let i = 0; i < count; i++) {
    const th = (i / count) * Math.PI * 2;
    points.push({
      x: h1 * Math.sin(th) + h2 * Math.sin(2 * th) + h3 * Math.sin(3 * th),
      z: spec.zLoop * (1 - Math.cos(th)) + spec.zTwist * Math.sin(2 * th)
    });
  }

  const arc = [0];
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    arc.push(arc[i] + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const length = arc[count];

  function wrap(s) {
    return ((s % length) + length) % length;
  }

  function sample(sRaw, out = {}) {
    const s = wrap(sRaw);
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (arc[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    const t = (s - arc[lo]) / (arc[lo + 1] - arc[lo]);
    const before = points[(lo - 1 + count) % count];
    const p0 = points[lo];
    const p1 = points[(lo + 1) % count];
    const after = points[(lo + 2) % count];
    // Blend central-difference tangents so heading is continuous across segment joints
    const t0x = p1.x - before.x;
    const t0z = p1.z - before.z;
    const tx = t0x + (after.x - p0.x - t0x) * t;
    const tz = t0z + (after.z - p0.z - t0z) * t;
    const len = Math.hypot(tx, tz);
    out.x = p0.x + (p1.x - p0.x) * t;
    out.z = p0.z + (p1.z - p0.z) * t;
    out.tx = tx / len;
    out.tz = tz / len;
    out.rx = -out.tz;
    out.rz = out.tx;
    out.heading = Math.atan2(out.tx, out.tz);
    return out;
  }

  /** Returns { segIdx, s, d, frame }: nearest arc length, signed lateral offset (+ = right) and the frame there. */
  function project(x, z, hint = null, out = {}) {
    let best = 0;
    let bestSq = Infinity;
    const visit = (idx) => {
      const dx = x - points[idx].x;
      const dz = z - points[idx].z;
      const sq = dx * dx + dz * dz;
      if (sq < bestSq) {
        bestSq = sq;
        best = idx;
      }
    };
    if (hint != null) {
      for (let off = -HINT_REACH; off <= HINT_REACH; off++) visit((hint + off + count) % count);
    }
    if (bestSq > STALE_HINT_DIST_SQ) {
      for (let idx = 0; idx < count; idx++) visit(idx);
    }

    const p0 = points[best];
    const next = points[(best + 1) % count];
    const nextLen = arc[best + 1] - arc[best];
    const alongNext = ((x - p0.x) * (next.x - p0.x) + (z - p0.z) * (next.z - p0.z)) / nextLen;
    let s;
    if (alongNext >= 0) {
      s = arc[best] + Math.min(nextLen, alongNext);
    } else {
      const prevIdx = (best - 1 + count) % count;
      const prev = points[prevIdx];
      const prevLen = arc[prevIdx + 1] - arc[prevIdx];
      const alongPrev = ((x - prev.x) * (p0.x - prev.x) + (z - prev.z) * (p0.z - prev.z)) / prevLen;
      s = arc[prevIdx] + Math.max(0, Math.min(prevLen, alongPrev));
    }

    out.frame = sample(s, out.frame);
    out.segIdx = best;
    out.s = wrap(s);
    out.d = (x - out.frame.x) * out.frame.rx + (z - out.frame.z) * out.frame.rz;
    return out;
  }

  return { length, points, sample, project };
}
