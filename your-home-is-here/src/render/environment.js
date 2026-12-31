// Your Home Is Here — sky, clouds, stars, day/night lighting and the pooled lantern lights.

import { getEngine, isSharedResource } from "../engine.js";

const DAY_NIGHT_HALF_SEC = 600; // 10 min day + 10 min night
const FULL_DAY_CYCLE_SEC = DAY_NIGHT_HALF_SEC * 2;
const SHADOW_TEXEL_SIZE = 56 / 1024; // shadow camera width / shadow map width
const LANTERN_RANGE_SQ = 28 * 28;
const LANTERN_LIGHTS_DESKTOP = 4;
const LANTERN_LIGHTS_TOUCH = 2;
const CLOUD_HEIGHT = 58;

// Cycle second that each phase jumps to when the player steps through the times of day.
const NEXT_PHASE_SEC = { DAY: 600, SUNSET: 900, NIGHT: 0, DAWN: 300 };

function drawCloudTexture(size) {
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d");

  function prng(s) {
    const v = Math.sin(s * 127.1 + 311.7) * 43758.5453123;
    return v - Math.floor(v);
  }

  // Repeats each puff across the edges so the texture tiles without a seam.
  function drawTiledPuff(cx, cy, r, rgb, alpha) {
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        const px = cx + ox;
        const py = cy + oy;
        if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
        const g = ctx.createRadialGradient(px, py, r * 0.08, px, py, r);
        g.addColorStop(0.0, `rgba(${rgb},${alpha})`);
        g.addColorStop(0.45, `rgba(${rgb},${(alpha * 0.62).toFixed(3)})`);
        g.addColorStop(1.0, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  for (let c = 0; c < 14; c++) {
    const bx = prng(c * 3.1 + 1) * size;
    const by = prng(c * 5.7 + 2) * size;
    for (let k = 0; k < 8; k++) {
      const ang = prng(c * 17 + k * 2.3) * Math.PI * 2;
      const dist = prng(c * 19 + k * 3.7) * 26;
      const rad = 16 + prng(c * 23 + k * 4.1) * 22;
      const px = bx + Math.cos(ang) * dist;
      const py = by + Math.sin(ang) * dist * 0.65;
      drawTiledPuff(px + 2, py + 4, rad * 1.05, "198,212,228", 0.14); // cool underside
      drawTiledPuff(px, py, rad * 0.86, "255,255,255", 0.18); // sunlit crest
    }
  }
  return cv;
}

function drawCelestialFace(ctx, kind, img, isUvSheet) {
  const isSun = kind === "sun";
  const cx = 128;
  const cy = 128;
  ctx.clearRect(0, 0, 256, 256);

  const haloR = isSun ? 124 : 120;
  const halo = ctx.createRadialGradient(cx, cy, isSun ? 42 : 44, cx, cy, haloR);
  halo.addColorStop(0.0, isSun ? "rgba(254, 240, 138, 0.98)" : "rgba(226, 232, 240, 0.96)");
  halo.addColorStop(isSun ? 0.56 : 0.55, isSun ? "rgba(250, 204, 21, 0.72)" : "rgba(148, 197, 253, 0.45)");
  halo.addColorStop(1.0, isSun ? "rgba(245, 158, 11, 0.0)" : "rgba(15, 23, 42, 0.0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
  ctx.fill();

  if (isSun) {
    ctx.fillStyle = "rgba(253, 224, 71, 0.92)";
    for (let i = 0; i < 16; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((i / 16) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(-10, -70);
      ctx.lineTo(0, -118);
      ctx.lineTo(10, -70);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  const r = 64;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = isSun ? "#fef08a" : "#e2e8f0";
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  if (img && img.naturalWidth > 0) {
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    const side = Math.min(nw, nh) * 0.66;
    const crop = isUvSheet
      ? [nw * 0.35, nh * 0.22, nw * 0.30, nh * 0.56]
      : [(nw - side) * 0.5, nh * 0.05, side, side];
    ctx.drawImage(img, ...crop, cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = isSun ? "rgba(254, 215, 102, 0.24)" : "rgba(186, 214, 250, 0.28)";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  ctx.restore();

  ctx.strokeStyle = isSun ? "rgba(253, 224, 71, 0.95)" : "rgba(226, 232, 240, 0.85)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
}

// deps:
//   sceneKit         createSceneRenderer() result
//   player           render pose { x, y, z }, updated by the caller before update()
//   lanternPositions Map owned by the chunk builder: key -> { x, y, z, color }
//   onPhaseChange    optional (label, isNight) callback for the HUD
function createEnvironment({ sceneKit, player, lanternPositions, onPhaseChange }) {
  const { THREE } = getEngine();
  const { scene, hemiLight, sunLight, isTouchDevice } = sceneKit;
  const color = (hex) => new THREE.Color(hex);

  const DAY_SKY = color(0x7cb9f8);
  const SUNSET_SKY = color(0xd97a54);
  const DAWN_SKY = color(0xd88c7a);
  const NIGHT_SKY = color(0x0b1626);
  const _daySunCol = color(0xfff5db);
  const _sunsetSunCol = color(0xff9e64);
  const _dawnSunCol = color(0xffbe8c);
  const _nightMoonCol = color(0x93c5fd);
  const _dayCloudCol = color(0xffffff);
  const _sunsetCloudCol = color(0xf5b8a0);
  const _dawnCloudCol = color(0xf3c2bc);
  const _nightCloudCol = color(0x64748b);
  const _skyCol = color(0);
  const _sunCol = color(0);
  const _cloudCol = color(0);

  let disposed = false;
  let isNight = false;
  let lastTimePhaseLabel = "";
  let timeCycleOffsetSec = 0; // 0 follows UTC, so every client sees the same sky

  const cloudTex = new THREE.CanvasTexture(drawCloudTexture(256));
  cloudTex.wrapS = THREE.RepeatWrapping;
  cloudTex.wrapT = THREE.RepeatWrapping;
  cloudTex.repeat.set(3, 3);
  if (THREE.sRGBEncoding) cloudTex.encoding = THREE.sRGBEncoding;
  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide
  });
  const skyCloudMesh = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), cloudMat);
  skyCloudMesh.rotation.x = Math.PI * 0.5;
  skyCloudMesh.position.set(0, CLOUD_HEIGHT, 0);
  scene.add(skyCloudMesh);

  function createCelestialFaceSprite(kind, primaryUrl, fallbackUrl) {
    const cv = document.createElement("canvas");
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext("2d");
    drawCelestialFace(ctx, kind, null, false);
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;

    const loadImg = (url, isUvSheet, onError) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => {
        if (disposed) return;
        drawCelestialFace(ctx, kind, im, isUvSheet);
        tex.needsUpdate = true;
      };
      im.onerror = () => {
        if (onError && !disposed) onError();
      };
      im.src = url;
    };
    loadImg(primaryUrl, false, () => loadImg(fallbackUrl, true, null));

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })
    );
    sprite.scale.setScalar(kind === "sun" ? 19 : 16);
    scene.add(sprite);
    return sprite;
  }

  const profSunSprite = createCelestialFaceSprite("sun", "../assets/members_01.webp", "../assets/face_uv_01.jpg");
  const mugeunMoonSprite = createCelestialFaceSprite("moon", "../assets/members_04.webp", "../assets/face_uv_04.jpg");

  function createNightStars() {
    const count = 180;
    const pos = new Float32Array(count * 3);
    const fract = (v) => v - Math.floor(v);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (fract(Math.sin(i * 12.9898 + 4.1) * 43758.5453) - 0.5) * 220;
      pos[i * 3 + 1] = 52 + fract(Math.sin(i * 39.425 + 1.3) * 19573.8412) * 24;
      pos[i * 3 + 2] = (fract(Math.sin(i * 78.233 + 9.7) * 28461.1234) - 0.5) * 220;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.78, sizeAttenuation: true, transparent: true, opacity: 0, fog: false })
    );
    // The cloud of points follows the player, so its original bounds must not cull it.
    pts.frustumCulled = false;
    pts.visible = false;
    scene.add(pts);
    return pts;
  }
  const nightStars = createNightStars();

  // Fixed number of point lights moved to the nearest lamps. A constant count avoids shader rebuilds.
  const pooledLanternLights = [];
  const lanternLightCount = isTouchDevice ? LANTERN_LIGHTS_TOUCH : LANTERN_LIGHTS_DESKTOP;
  for (let i = 0; i < lanternLightCount; i++) {
    const pt = new THREE.PointLight(0xfde68a, 0, 14, 1.5);
    pt.position.set(0, -100, 0);
    scene.add(pt);
    pooledLanternLights.push(pt);
  }
  const nearestDist = new Array(lanternLightCount);
  const nearestPos = new Array(lanternLightCount);
  let lastLightPoolX = Infinity;
  let lastLightPoolY = Infinity;
  let lastLightPoolZ = Infinity;

  function updatePooledLanternLights(force) {
    const dxp = player.x - lastLightPoolX;
    const dyp = player.y - lastLightPoolY;
    const dzp = player.z - lastLightPoolZ;
    if (!force && dxp * dxp + dyp * dyp + dzp * dzp < 0.36) return;
    lastLightPoolX = player.x;
    lastLightPoolY = player.y;
    lastLightPoolZ = player.z;

    nearestDist.fill(Infinity);
    nearestPos.fill(null);
    const last = lanternLightCount - 1;
    lanternPositions.forEach((pos) => {
      const dx = pos.x - player.x;
      const dy = pos.y - player.y;
      const dz = pos.z - player.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > LANTERN_RANGE_SQ || d2 >= nearestDist[last]) return;
      let ins = last;
      while (ins > 0 && d2 < nearestDist[ins - 1]) {
        nearestDist[ins] = nearestDist[ins - 1];
        nearestPos[ins] = nearestPos[ins - 1];
        ins--;
      }
      nearestDist[ins] = d2;
      nearestPos[ins] = pos;
    });

    const targetIntensity = isNight ? 1.85 : 0.38;
    for (let i = 0; i < pooledLanternLights.length; i++) {
      const pt = pooledLanternLights[i];
      const pos = nearestPos[i];
      if (pos) {
        pt.position.set(pos.x, pos.y, pos.z);
        pt.color.setHex(pos.color || 0xfde68a);
        pt.intensity = targetIntensity;
      } else {
        pt.intensity = 0;
      }
    }
  }

  // Fixtures that carry their own light (pavilion lamps). They only switch between day and night.
  const propLights = new Set();
  function addPropLight(light) {
    if (!light) return;
    propLights.add(light);
    light.intensity = isNight ? 1.65 : 0.35;
  }
  function removePropLight(light) {
    propLights.delete(light);
  }

  function getCycleSec() {
    const raw = Date.now() / 1000 + timeCycleOffsetSec;
    return ((raw % FULL_DAY_CYCLE_SEC) + FULL_DAY_CYCLE_SEC) % FULL_DAY_CYCLE_SEC;
  }

  const _shadowDir = new THREE.Vector3(32, 8, -14);
  const _dirNorm = new THREE.Vector3();
  const _shadowRight = new THREE.Vector3();
  const _shadowUp = new THREE.Vector3();
  const _shadowWorldUp = new THREE.Vector3(0, 1, 0);
  let lastShadowAngle = Infinity;

  function updateDayNightCycle(force) {
    const theta = (getCycleSec() / FULL_DAY_CYCLE_SEC) * Math.PI * 2;
    const sunElev = Math.sin(theta);
    const sunHoriz = Math.cos(theta);
    const moonElev = -sunElev;
    const isSunsetSide = sunHoriz < 0;

    // Sun and moon sit on opposite ends of a wide arc centred on the player.
    profSunSprite.position.set(player.x + sunHoriz * 76, 12 + sunElev * 54, player.z - 28);
    profSunSprite.visible = sunElev > -0.18;
    profSunSprite.material.opacity = Math.min(1, Math.max(0, (sunElev + 0.18) / 0.20));
    mugeunMoonSprite.position.set(player.x - sunHoriz * 76, 12 + moonElev * 54, player.z - 28);
    mugeunMoonSprite.visible = moonElev > -0.18;
    mugeunMoonSprite.material.opacity = Math.min(1, Math.max(0, (moonElev + 0.18) / 0.20));

    // Turn the light in 0.5 degree steps and snap its centre to shadow texels, so edges do not shimmer.
    const angStep = Math.PI / 360;
    const quantAngle = Math.round(theta / angStep) * angStep;
    if (force || Math.abs(quantAngle - lastShadowAngle) >= angStep * 0.5) {
      lastShadowAngle = quantAngle;
      const qElev = Math.sin(quantAngle);
      const qHoriz = Math.cos(quantAngle);
      if (qElev >= 0) _shadowDir.set(qHoriz * 32, Math.max(8, qElev * 42), -14);
      else _shadowDir.set(-qHoriz * 32, Math.max(10, -qElev * 42), -14);
    }
    _dirNorm.copy(_shadowDir).normalize();
    _shadowRight.crossVectors(_shadowWorldUp, _dirNorm).normalize();
    _shadowUp.crossVectors(_dirNorm, _shadowRight).normalize();
    const target = sunLight.target.position;
    target.set(player.x, Math.max(3, Math.round(player.y)), player.z);
    const uCoord = Math.round(target.dot(_shadowRight) / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
    const vCoord = Math.round(target.dot(_shadowUp) / SHADOW_TEXEL_SIZE) * SHADOW_TEXEL_SIZE;
    const dCoord = target.dot(_dirNorm);
    target
      .set(0, 0, 0)
      .addScaledVector(_shadowRight, uCoord)
      .addScaledVector(_shadowUp, vCoord)
      .addScaledVector(_dirNorm, dCoord);
    sunLight.position.copy(target).add(_shadowDir);
    sunLight.target.updateMatrixWorld();

    // Blend sky, fog, light, clouds and stars across day, twilight and night.
    const twiSky = isSunsetSide ? SUNSET_SKY : DAWN_SKY;
    const twiSun = isSunsetSide ? _sunsetSunCol : _dawnSunCol;
    const twiCloud = isSunsetSide ? _sunsetCloudCol : _dawnCloudCol;
    let hemiI = 0.28;
    let sunI = 0.16;
    let cloudOp = 0.22;
    let starsOp = 1;
    if (sunElev >= 0.25) {
      _skyCol.copy(DAY_SKY);
      _sunCol.copy(_daySunCol);
      _cloudCol.copy(_dayCloudCol);
      hemiI = 0.48;
      sunI = 0.62;
      cloudOp = 0.72;
      starsOp = 0;
    } else if (sunElev >= 0.025) {
      const t = (sunElev - 0.025) / 0.225; // 0 = peak twilight, 1 = day
      _skyCol.copy(twiSky).lerp(DAY_SKY, t);
      _sunCol.copy(twiSun).lerp(_daySunCol, t);
      _cloudCol.copy(twiCloud).lerp(_dayCloudCol, t);
      hemiI = 0.36 + 0.12 * t;
      sunI = 0.42 + 0.20 * t;
      cloudOp = 0.56 + 0.16 * t;
      starsOp = 0;
    } else if (sunElev >= -0.20) {
      const t = (sunElev + 0.20) / 0.225; // 0 = night, 1 = peak twilight
      _skyCol.copy(NIGHT_SKY).lerp(twiSky, t);
      _sunCol.copy(_nightMoonCol).lerp(twiSun, t);
      _cloudCol.copy(_nightCloudCol).lerp(twiCloud, t);
      hemiI = 0.28 + 0.08 * t;
      sunI = 0.16 + 0.26 * t;
      cloudOp = 0.22 + 0.34 * t;
      starsOp = Math.max(0, Math.min(1, (0.02 - sunElev) / 0.22));
    } else {
      _skyCol.copy(NIGHT_SKY);
      _sunCol.copy(_nightMoonCol);
      _cloudCol.copy(_nightCloudCol);
    }

    scene.background.copy(_skyCol);
    scene.fog.color.copy(_skyCol);
    hemiLight.intensity = hemiI;
    // The light changes sides at the horizon; fading it out there hides the jump.
    sunLight.intensity = sunI * Math.min(1, Math.abs(sunElev) / 0.06);
    sunLight.color.copy(_sunCol);
    cloudMat.color.copy(_cloudCol);
    cloudMat.opacity = cloudOp;
    nightStars.visible = starsOp > 0.01;
    nightStars.material.opacity = starsOp;

    const newIsNight = sunElev < -0.05;
    const phaseLabel = sunElev >= 0.20 ? "DAY" : sunElev < -0.16 ? "NIGHT" : isSunsetSide ? "SUNSET" : "DAWN";
    if (!force && newIsNight === isNight && phaseLabel === lastTimePhaseLabel) return;
    isNight = newIsNight;
    lastTimePhaseLabel = phaseLabel;
    sceneKit.setNight(isNight);
    updatePooledLanternLights(true);
    propLights.forEach((light) => {
      light.intensity = isNight ? 1.65 : 0.35;
    });
    if (onPhaseChange) onPhaseChange(phaseLabel, isNight);
  }

  function applyTimeOfDay() {
    updateDayNightCycle(true);
  }

  function advanceTimePhase() {
    timeCycleOffsetSec = NEXT_PHASE_SEC[lastTimePhaseLabel || "DAY"] - Date.now() / 1000;
    updateDayNightCycle(true);
  }

  function update(dt) {
    cloudTex.offset.x = (cloudTex.offset.x + dt * 0.0045) % 1;
    cloudTex.offset.y = (cloudTex.offset.y + dt * 0.0012) % 1;
    skyCloudMesh.position.set(player.x, CLOUD_HEIGHT, player.z);
    nightStars.position.set(player.x, 0, player.z);
    updateDayNightCycle(false);
    updatePooledLanternLights(false);
  }

  sceneKit.onDispose(() => {
    disposed = true;
    propLights.clear();
    pooledLanternLights.forEach((light) => {
      scene.remove(light);
      light.dispose();
    });
    [skyCloudMesh, nightStars, profSunSprite, mugeunMoonSprite].forEach((obj) => {
      scene.remove(obj);
      if (!obj.isSprite) obj.geometry.dispose();
      const { map } = obj.material;
      if (map && !isSharedResource(map)) map.dispose();
      obj.material.dispose();
    });
  });

  return {
    update,
    updateDayNightCycle,
    applyTimeOfDay,
    advanceTimePhase,
    updatePooledLanternLights,
    addPropLight,
    removePropLight,
    isNight: () => isNight,
    getPhaseLabel: () => lastTimePhaseLabel
  };
}

export { createEnvironment };
