// Shared HTTP, CORS, cookie, and crypto helpers for dilab-oauth Worker.

export const ORG_NAME = "dilab-pnu";
export const REPO_SLUG = "dilab-pnu/dilab-pnu.github.io";
export const EDITORS_TEAM = "website-editors";
export const ALLOWED_ORIGINS = [
  "https://dilab-pnu.github.io",
  "https://dilab.pusan.ac.kr",
  "http://localhost:8090",
  "http://127.0.0.1:8090"
];

export function sameLogin(a, b) {
  const sa = String(a || "").trim().toLowerCase();
  const sb = String(b || "").trim().toLowerCase();
  return Boolean(sa) && sa === sb;
}

export function buildCorsHeaders(request) {
  const reqOrigin = request.headers.get("Origin") || "";
  const corsOrigin = ALLOWED_ORIGINS.includes(reqOrigin) ? reqOrigin : "https://dilab-pnu.github.io";
  return {
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin"
  };
}

export async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateHexNonce(byteLen) {
  const bytes = new Uint8Array(byteLen || 16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function parseCookieValue(cookieHeader, name) {
  const parts = String(cookieHeader || "").split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) return part.slice(eq + 1).trim();
  }
  return "";
}

export function serializeForInlineScript(val) {
  return JSON.stringify(val)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function normalizeClientIp(rawIp) {
  const s = String(rawIp || "unknown").trim().toLowerCase();
  // Unwrap IPv4-mapped IPv6 addresses so unrelated clients do not collapse into 0000:0000:0000:0000.
  const clean = s.split("%")[0];
  const mappedShort = clean.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mappedShort) return mappedShort[1];
  const mappedFull = clean.match(/^(?:0{1,4}:){5}ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mappedFull) return mappedFull[1];
  // Expand compressed IPv6 (::) before taking the /64 prefix so host bits cannot leak into the bucket.
  if (clean.includes(":")) {
    let groups;
    if (clean.includes("::")) {
      const halves = clean.split("::");
      const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
      const right = halves[1] ? halves[1].split(":").filter(Boolean) : [];
      const missing = Math.max(0, 8 - left.length - right.length);
      groups = left.concat(new Array(missing).fill("0"), right);
    } else {
      groups = clean.split(":");
    }
    return groups.slice(0, 4).map((g) => (g || "0").padStart(4, "0")).join(":");
  }
  return clean;
}

export function hashShort(rawStr) {
  const s = String(rawStr || "").trim();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
