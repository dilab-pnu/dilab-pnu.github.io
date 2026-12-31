// Quick-draw award picture: a 1200 x 760 PNG with the podium, the last-place bin and the full standings.
import { isPhotoFinishRecord } from "./draw-core.js";

const W = 1200;
const H = 760;
const FLOOR_Y = 628;
const MAX_ROWS = 14;
const MONO = "'JetBrains Mono', monospace";
const SANS = "'Noto Sans KR', sans-serif";
const CONFETTI = ["#38bdf8", "#2dd4bf", "#fbbf24", "#e2e8f0", "#34d399"];
const PODIUM = [
  { idx: 1, x: 146, w: 122, h: 120, color: "#94a3b8", cup: "#e2e8f0", shine: "#ffffff", jacket: "#0d9488", label: "2nd" },
  { idx: 0, x: 286, w: 136, h: 175, color: "#eab308", cup: "#fbbf24", shine: "#fef08a", jacket: "#0284c7", label: "1st" },
  { idx: 2, x: 440, w: 122, h: 90, color: "#b45309", cup: "#d97706", shine: "#fde68a", jacket: "#059669", label: "3rd" }
];

// --- Portrait cache: url -> Promise<HTMLImageElement | null> ---

const imageCache = new Map();

export function loadPortrait(url) {
  if (!url) return Promise.resolve(null);
  if (!imageCache.has(url)) {
    imageCache.set(
      url,
      new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => {
          imageCache.delete(url); // a later attempt may succeed
          resolve(null);
        };
        img.src = url;
      })
    );
  }
  return imageCache.get(url);
}

export function clearPortraits() {
  imageCache.clear();
}

/** "2027.01.01 09:30" in local time. SQLite timestamps carry no zone and are UTC. */
export function formatTimestamp(raw) {
  if (!raw) return "";
  const text = String(raw).trim();
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text) ? `${text.replace(" ", "T")}Z` : text);
  if (Number.isNaN(date.getTime())) return text.slice(0, 16);
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}.${two(date.getMonth() + 1)}.${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

// --- Canvas primitives ---

const seconds = (value) => `${Number(value || 0).toFixed(2)}s`;

function text(ctx, str, x, y, { font, fill, align = "left" }) {
  ctx.font = font;
  ctx.fillStyle = fill;
  ctx.textAlign = align;
  ctx.fillText(str, x, y);
}

function panel(ctx, x, y, w, h, radius, { fill, stroke, lineWidth = 1 }) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (!stroke) return;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function lines(ctx, segments, stroke, lineWidth) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  segments.forEach(([x0, y0, x1, y1]) => {
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
  });
  ctx.stroke();
}

function polygon(ctx, points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

function circle(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
}

// --- Scene parts ---

function drawHead(ctx, cx, cy, radius, img, name, border) {
  circle(ctx, cx, cy, radius);
  ctx.fillStyle = "#1e3a52";
  ctx.fill();
  if (img) {
    const inner = radius - 2;
    ctx.save();
    circle(ctx, cx, cy, inner);
    ctx.clip();
    ctx.drawImage(img, cx - inner, cy - inner, inner * 2, inner * 2);
    ctx.restore();
  } else {
    text(ctx, String(name || "").slice(0, 2), cx, cy + 6, { font: `700 16px ${SANS}`, fill: "#ffffff", align: "center" });
  }
  circle(ctx, cx, cy, radius);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = border;
  ctx.stroke();
}

function drawTrophy(ctx, x, y, cup, shine) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#334155";
  ctx.fillRect(-10, 16, 20, 6);
  ctx.fillStyle = cup;
  ctx.fillRect(-3, 8, 6, 9);
  ctx.strokeStyle = cup;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(-11, -3, 6, Math.PI * 0.4, Math.PI * 1.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(11, -3, 6, -Math.PI * 0.6, Math.PI * 0.6);
  ctx.stroke();
  polygon(ctx, [[-12, -12], [12, -12], [8, 6], [-8, 6]]);
  ctx.fill();
  ctx.fillStyle = shine;
  ctx.fillRect(-7, -9, 4, 11);
  ctx.restore();
}

function drawBackdrop(ctx, record, rankings) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#0f2537");
  sky.addColorStop(1, "#16334c");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = CONFETTI[i % CONFETTI.length];
    circle(ctx, ((i * 193) % 690) + 32, ((i * 97) % 240) + 110, (i % 3) + 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(0, 0, W, 94);
  text(ctx, "DATA INTELLIGENCE LAB @ PNU · PROCTOR SPRINT CEREMONY", 36, 32, { font: `700 13px ${MONO}`, fill: "#93c5fd" });
  text(ctx, String(record.title || "시험감독 정하기 달리기"), 36, 70, { font: `700 28px ${SANS}`, fill: "#f8fafc" });
  const when = formatTimestamp(record.createdAt || new Date().toISOString());
  text(ctx, `${when} · ${rankings.length}명 참가`, W - 36, 66, { font: `600 14px ${MONO}`, fill: "#cbd5e1", align: "right" });
  if (isPhotoFinishRecord(rankings)) {
    panel(ctx, W - 210, 18, 174, 26, 13, { fill: "#0f5c57" });
    text(ctx, "PHOTO FINISH!", W - 123, 35, { font: `700 12px ${MONO}`, fill: "#ffffff", align: "center" });
  }

  panel(ctx, 32, 118, 676, 610, 18, { fill: "rgba(15, 37, 55, 0.72)", stroke: "rgba(148, 163, 184, 0.25)", lineWidth: 1.5 });
  ctx.fillStyle = "#0c1d2d";
  ctx.fillRect(34, FLOOR_Y, 672, 98);
  lines(ctx, [[34, FLOOR_Y, 706, FLOOR_Y]], "rgba(56, 189, 248, 0.28)", 1.5);
}

function drawPodiumPlace(ctx, place, runner, img) {
  const top = FLOOR_Y - place.h;
  const cx = place.x + place.w / 2;
  panel(ctx, place.x, top, place.w, place.h, [10, 10, 0, 0], { fill: "#1e3a52", stroke: place.color, lineWidth: 2.5 });
  text(ctx, place.label, cx, top + 34, { font: `800 22px ${MONO}`, fill: place.color, align: "center" });
  text(ctx, runner.nameKo || runner.nameEn, cx, top + 58, { font: `700 15px ${SANS}`, fill: "#f8fafc", align: "center" });
  text(ctx, seconds(runner.finishTime), cx, top + 78, { font: `600 12px ${MONO}`, fill: "#cbd5e1", align: "center" });

  const bodyTop = top - 58;
  const headY = bodyTop - 26;
  ctx.lineCap = "round";
  lines(ctx, [[cx - 10, top - 22, cx - 12, top], [cx + 10, top - 22, cx + 12, top]], "#cbd5e1", 5);
  panel(ctx, cx - 22, bodyTop, 44, 40, 12, { fill: place.jacket });
  lines(
    ctx,
    [[cx + 18, bodyTop + 12, cx + 36, bodyTop - 18], [cx - 18, bodyTop + 12, cx - 30, bodyTop + 28]],
    "#e2e8f0",
    5
  );
  drawTrophy(ctx, cx + 38, bodyTop - 34, place.cup, place.shine);
  drawHead(ctx, cx, headY, 27, img, runner.nameKo, place.color);
  if (place.idx !== 0) return;
  ctx.fillStyle = "#fbbf24";
  polygon(ctx, [[-16, -28], [-19, -44], [-7, -35], [0, -48], [7, -35], [19, -44], [16, -28]].map(([x, y]) => [cx + x, headY + y]));
  ctx.fill();
}

function drawLastPlaceBin(ctx, runner, place, img) {
  const x = 626;
  const half = 43;
  const top = FLOOR_Y - 96;
  drawHead(ctx, x, top - 16, 25, img, runner.nameKo, "#9f1239");

  // Sweat drop
  ctx.fillStyle = "#38bdf8";
  ctx.beginPath();
  ctx.moveTo(x + 24, top - 34);
  ctx.quadraticCurveTo(x + 31, top - 22, x + 24, top - 18);
  ctx.quadraticCurveTo(x + 17, top - 22, x + 24, top - 34);
  ctx.fill();

  // Tilted lid
  ctx.save();
  ctx.translate(x - 24, top - 42);
  ctx.rotate(-0.32);
  panel(ctx, -24, -6, 48, 10, 4, { fill: "#64748b", stroke: "#cbd5e1", lineWidth: 2 });
  ctx.fillRect(-8, -12, 16, 6);
  ctx.restore();

  // Body, rim, ribs and label
  polygon(ctx, [[x - half, top], [x + half, top], [x + half - 8, FLOOR_Y], [x - half + 8, FLOOR_Y]]);
  ctx.fillStyle = "#475569";
  ctx.fill();
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  panel(ctx, x - half - 4, top - 6, half * 2 + 8, 12, 5, { fill: "#64748b", stroke: "#94a3b8", lineWidth: 2.5 });
  lines(ctx, [-20, 0, 20].map((dx) => [x + dx, top + 14, x + dx * 0.85, FLOOR_Y - 8]), "#334155", 2);
  panel(ctx, x - 34, top + 26, 68, 24, 6, { fill: "#9f1239" });
  text(ctx, `꼴등 (${place}위)`, x, top + 42, { font: `800 12px ${SANS}`, fill: "#ffffff", align: "center" });

  text(ctx, runner.nameKo || runner.nameEn, x, FLOOR_Y + 26, { font: `700 14px ${SANS}`, fill: "#fda4af", align: "center" });
  text(ctx, `${seconds(runner.finishTime)}${runner.isPicked ? " · 당첨!" : ""}`, x, FLOOR_Y + 46, {
    font: `600 12px ${MONO}`,
    fill: "#cbd5e1",
    align: "center"
  });
}

function drawStandings(ctx, rankings) {
  panel(ctx, 728, 118, 440, 610, 18, { fill: "#f8fafc" });
  text(ctx, "공식 참가자 명단 및 기록", 750, 154, { font: `800 18px ${SANS}`, fill: "#0f2942" });
  lines(ctx, [[750, 168, 1146, 168]], "#e2e8f0", 1);

  const rows = rankings.slice(0, MAX_ROWS);
  const rowH = Math.min(38, Math.floor(530 / rows.length));
  rows.forEach((r, i) => {
    const y = 180 + i * rowH;
    const baseline = y + rowH * 0.62;
    if (r.isPicked) panel(ctx, 746, y, 404, rowH - 4, 8, { fill: "#fff1f2" });
    const rankInk = r.rank <= 3 ? "#005bac" : r.isPicked ? "#9f1239" : "#475569";
    text(ctx, `${r.rank}등`, 756, baseline, { font: `700 13px ${MONO}`, fill: rankInk });
    text(ctx, String(r.nameKo || r.nameEn).slice(0, 10), 806, baseline, { font: `700 13.5px ${SANS}`, fill: "#0f2537" });
    if (r.isPicked) {
      panel(ctx, 898, y + 7, 38, 20, 6, { fill: "#9f1239" });
      text(ctx, "당첨", 917, y + 21, { font: `700 10.5px ${SANS}`, fill: "#ffffff", align: "center" });
    }
    text(ctx, `B${r.boosts || 0} / T${r.trips || 0}`, 1066, baseline, { font: `500 11.5px ${MONO}`, fill: "#64748b", align: "right" });
    const time = r.rank === 1 ? seconds(r.finishTime) : `+${seconds(r.gapSec)}`;
    text(ctx, time, 1142, baseline, { font: `700 12.5px ${MONO}`, fill: "#0f2942", align: "right" });
  });
}

/** findPhoto(nameKo, nameEn) supplies portraits for old records saved without one. */
export async function downloadCeremonyPng(record, findPhoto) {
  const rankings = Array.isArray(record.rankings) ? record.rankings : [];
  if (rankings.length === 0) return;
  const portraits = await Promise.all(rankings.map((r) => loadPortrait(r.photo || findPhoto(r.nameKo, r.nameEn))));

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const lastIdx = rankings.length - 1;

  drawBackdrop(ctx, record, rankings);
  PODIUM.forEach((place) => {
    // With 2-3 runners the last one belongs in the bin, not also on the podium
    const inBin = lastIdx >= 1 && place.idx === lastIdx;
    if (rankings[place.idx] && !inBin) drawPodiumPlace(ctx, place, rankings[place.idx], portraits[place.idx]);
  });
  if (lastIdx >= 1) drawLastPlaceBin(ctx, rankings[lastIdx], lastIdx + 1, portraits[lastIdx]);
  text(ctx, "TOP 3 명예의 전당  ·  꼴등 쓰레기통 입성식", 52, 152, { font: `600 13px ${SANS}`, fill: "#94a3b8" });
  drawStandings(ctx, rankings);

  const link = document.createElement("a");
  const safeTitle = String(record.title || "dilab_race").replace(/[^a-zA-Z0-9가-힣_-]+/g, "_").slice(0, 32);
  link.href = canvas.toDataURL("image/png");
  link.download = `dilab_ceremony_${safeTitle}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
