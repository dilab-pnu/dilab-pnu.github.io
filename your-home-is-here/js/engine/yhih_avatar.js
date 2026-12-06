// Unified YHIH Engine — Shared Voxel Avatar, Vehicle Mounts & Pose Controller
// Renders the signature Your Home Is Here voxel body + lab coat + portrait head across all 3 games.

(function () {
  if (typeof window === "undefined") return;
  if (window.YHIHAvatar) return;

  let sharedGeos = null;
  let sharedShadowMat = null;
  let texLoader = null;

  function getTexLoader() {
    if (!texLoader && typeof THREE !== "undefined" && typeof THREE.TextureLoader === "function") {
      texLoader = new THREE.TextureLoader();
      if (typeof texLoader.setCrossOrigin === "function") texLoader.setCrossOrigin("anonymous");
    }
    return texLoader;
  }

  function getSharedAssets() {
    if (sharedGeos) return { geos: sharedGeos, shadowMat: sharedShadowMat };

    sharedGeos = {
      shadow: new THREE.PlaneGeometry(0.88, 0.88),
      leg: new THREE.BoxGeometry(0.22, 0.70, 0.24),
      torso: new THREE.BoxGeometry(0.50, 0.68, 0.28),
      coatBack: new THREE.BoxGeometry(0.52, 0.66, 0.08),
      sleeve: new THREE.BoxGeometry(0.18, 0.56, 0.20),
      hand: new THREE.BoxGeometry(0.16, 0.14, 0.18),
      head: new THREE.SphereGeometry(0.285, 22, 16),
      hair: new THREE.SphereGeometry(0.295, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      sproutStem: new THREE.CylinderGeometry(0.018, 0.022, 0.22, 6),
      sproutLeaf: new THREE.BoxGeometry(0.14, 0.03, 0.09),
      boostRing: new THREE.RingGeometry(0.54, 0.76, 22),
      boostStreak: new THREE.BoxGeometry(0.07, 0.07, 0.95),
      tripStar: new THREE.BoxGeometry(0.11, 0.11, 0.11)
    };

    const cv = document.createElement("canvas");
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0.0, "rgba(15, 23, 42, 0.48)");
    g.addColorStop(0.6, "rgba(15, 23, 42, 0.18)");
    g.addColorStop(1.0, "rgba(15, 23, 42, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(cv);
    sharedShadowMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
    sharedShadowMat.userData.sharedMat = true;

    return { geos: sharedGeos, shadowMat: sharedShadowMat };
  }

  function buildHeadMaterial(opts) {
    const core = window.YHIHCore;
    const resolvedUv = core
      ? core.resolveFaceUv({
          faceUv: opts.faceUv || opts.faceUrl || "",
          ghLogin: opts.ghLogin || "",
          name: opts.name || opts.label || "",
          preferCustomForSelf: Boolean(opts.preferCustomForSelf)
        })
      : (opts.faceUv || opts.faceUrl || "");

    const loader = getTexLoader();
    if (resolvedUv && loader) {
      const tex = loader.load(resolvedUv);
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      return {
        mat: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.02 }),
        tex,
        hasHumanTex: true
      };
    }

    // Fallback painted equirectangular face + optional portrait photo overlay
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 256;
    const ctx = cv.getContext("2d");
    const hairColor = opts.hairHex || "#1e293b";

    function paintBase() {
      ctx.fillStyle = "#f2d2c0";
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = hairColor;
      ctx.fillRect(0, 0, 512, 64);
      ctx.fillRect(0, 0, 146, 256);
      ctx.fillRect(512 - 146, 0, 146, 256);
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(224, 134, 11, 0, Math.PI * 2);
      ctx.arc(288, 134, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7c3b2f";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(256, 152, 16, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }

    paintBase();
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;

    const photoUrl = opts.avatarUrl || (opts.memberPhoto && core ? core.resolveAsset(opts.memberPhoto) : opts.memberPhoto);
    if (photoUrl) {
      if (window.DILabFaceCrop && typeof window.DILabFaceCrop.buildFaceTextureFromPhoto === "function") {
        window.DILabFaceCrop.buildFaceTextureFromPhoto(photoUrl, tex, THREE);
      } else {
        const im = new Image();
        im.crossOrigin = "anonymous";
        im.onload = () => {
          paintBase();
          ctx.save();
          ctx.beginPath();
          ctx.arc(256, 142, 74, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(im, 256 - 74, 142 - 74, 148, 148);
          ctx.restore();
          tex.needsUpdate = true;
        };
        im.src = photoUrl;
      }
    }

    return {
      mat: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.68, metalness: 0.02 }),
      tex,
      hasHumanTex: Boolean(photoUrl)
    };
  }

  // Shared 3D Vehicle Builders (bike, scooter, rocket_chair)
  function buildVehicleMesh(vehId) {
    const g = new THREE.Group();
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.25 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.7 });

    if (vehId === "kart") {
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.38 });
      const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42 });
      const glowMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.9 });
      const exhaustMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xff5a1f, emissiveIntensity: 0.85 });
      // Low wide kart chassis & nose cone
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.24, 1.56), bodyMat);
      chassis.position.set(0, 0.24, 0.02);
      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.20, 0.48), trimMat);
      nose.position.set(0, 0.24, 0.92);
      const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.14, 0.16), darkMat);
      frontBumper.position.set(0, 0.18, 1.14);
      const sidePodL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.92), trimMat);
      sidePodL.position.set(-0.54, 0.24, 0.0);
      const sidePodR = sidePodL.clone();
      sidePodR.position.x = 0.54;
      // Rear spoiler wing
      const wingStalkL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.12), darkMat);
      wingStalkL.position.set(-0.34, 0.52, -0.66);
      const wingStalkR = wingStalkL.clone();
      wingStalkR.position.x = 0.34;
      const wingTop = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.08, 0.26), bodyMat);
      wingTop.position.set(0, 0.72, -0.70);
      // Twin turbo boosters
      const pipeGeo = new THREE.CylinderGeometry(0.08, 0.10, 0.36, 10);
      [-0.22, 0.22].forEach((ox) => {
        const pipe = new THREE.Mesh(pipeGeo, metalMat);
        pipe.rotation.x = Math.PI * 0.5;
        pipe.position.set(ox, 0.34, -0.84);
        const flame = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.10, 8), exhaustMat);
        flame.rotation.x = Math.PI * 0.5;
        flame.position.set(ox, 0.34, -1.04);
        g.add(pipe, flame);
      });
      // Steering column + wheel + headlight bar
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), darkMat);
      col.position.set(0, 0.52, 0.44);
      col.rotation.x = -0.4;
      const wheelBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.06), darkMat);
      wheelBar.position.set(0, 0.68, 0.34);
      const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.06), glowMat);
      headlight.position.set(0, 0.30, 1.15);
      // 4 chunky kart tires
      const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.20, 12);
      [
        [-0.56, 0.22, 0.62],
        [0.56, 0.22, 0.62],
        [-0.60, 0.22, -0.54],
        [0.60, 0.22, -0.54]
      ].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wheelGeo, darkMat);
        w.rotation.z = Math.PI * 0.5;
        w.position.set(wx, wy, wz);
        g.add(w);
      });
      g.add(chassis, nose, frontBumper, sidePodL, sidePodR, wingStalkL, wingStalkR, wingTop, col, wheelBar, headlight);
    } else if (vehId === "bike") {
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.42, metalness: 0.45 });
      const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12);
      const wFront = new THREE.Mesh(wheelGeo, darkMat);
      wFront.rotation.z = Math.PI * 0.5;
      wFront.position.set(0, 0.28, 0.58);
      const wBack = new THREE.Mesh(wheelGeo, darkMat);
      wBack.rotation.z = Math.PI * 0.5;
      wBack.position.set(0, 0.28, -0.52);
      const barTop = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.85), frameMat);
      barTop.position.set(0, 0.62, 0.04);
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.08), frameMat);
      fork.position.set(0, 0.55, 0.46);
      fork.rotation.x = -0.26;
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.28), darkMat);
      saddle.position.set(0, 0.76, -0.24);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.06), metalMat);
      handle.position.set(0, 0.86, 0.54);
      g.add(wFront, wBack, barTop, fork, saddle, handle);
    } else if (vehId === "scooter") {
      const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.35 });
      const lightMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.85 });
      const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.09, 10);
      const wFront = new THREE.Mesh(wheelGeo, darkMat);
      wFront.rotation.z = Math.PI * 0.5;
      wFront.position.set(0, 0.14, 0.52);
      const wBack = new THREE.Mesh(wheelGeo, darkMat);
      wBack.rotation.z = Math.PI * 0.5;
      wBack.position.set(0, 0.14, -0.44);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.96), deckMat);
      deck.position.set(0, 0.18, 0.04);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.98, 8), metalMat);
      stem.position.set(0, 0.65, 0.46);
      stem.rotation.x = -0.14;
      const tbar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.055), darkMat);
      tbar.position.set(0, 1.12, 0.52);
      const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.06), lightMat);
      headlight.position.set(0, 1.04, 0.56);
      g.add(wFront, wBack, deck, stem, tbar, headlight);
    } else if (vehId === "rocket_chair") {
      const seatMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.35 });
      const glowMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xff5a1f, emissiveIntensity: 1.1 });
      const baseHub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.38, 8), metalMat);
      baseHub.position.set(0, 0.24, 0);
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.54), seatMat);
      cushion.position.set(0, 0.46, -0.02);
      const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.72, 0.1), seatMat);
      backrest.position.set(0, 0.84, -0.28);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.64, 0.115), accentMat);
      stripe.position.set(0, 0.84, -0.285);
      const tankGeo = new THREE.CylinderGeometry(0.1, 0.11, 0.52, 10);
      const nozzleGeo = new THREE.CylinderGeometry(0.07, 0.11, 0.14, 8);
      [-0.17, 0.17].forEach((ox) => {
        const tank = new THREE.Mesh(tankGeo, metalMat);
        tank.rotation.x = Math.PI * 0.5;
        tank.position.set(ox, 0.76, -0.54);
        const nozzle = new THREE.Mesh(nozzleGeo, glowMat);
        nozzle.rotation.x = Math.PI * 0.5;
        nozzle.position.set(ox, 0.76, -0.82);
        g.add(tank, nozzle);
      });
      g.add(baseHub, cushion, backrest, stripe);
    }
    return g;
  }

  // Register standard YHIH vehicles into YHIHRegistry
  if (window.YHIHRegistry) {
    [
      { id: "kart", name: "DI Lab 레이싱 카트", price: 0, speedMult: 2.2, tags: ["vehicle", "kart"] },
      { id: "bike", name: "자전거", price: 1000, speedMult: 1.5, tags: ["vehicle"] },
      { id: "scooter", name: "전동 킥보드", price: 10000, speedMult: 2.0, tags: ["vehicle"] },
      { id: "rocket_chair", name: "로켓 연구실 바퀴 의자", price: 30000, speedMult: 3.0, tags: ["vehicle", "flame"] }
    ].forEach((v) => {
      window.YHIHRegistry.registerVehicle(v, () => buildVehicleMesh(v.id));
    });
  }

  function createAvatar(opts) {
    const o = opts || {};
    const { geos, shadowMat } = getSharedAssets();
    const scale = o.scale || 1.0;
    const faceForwardZ = o.faceForwardZ !== false; // default +Z forward (MetaLab & Race)

    const root = new THREE.Group();

    const shadowQuad = new THREE.Mesh(geos.shadow, shadowMat);
    shadowQuad.rotation.x = -Math.PI * 0.5;
    shadowQuad.position.y = 0.015;
    shadowQuad.scale.set(scale, scale, 1);
    shadowQuad.userData.sharedGeo = true;
    shadowQuad.userData.sharedMat = true;
    root.add(shadowQuad);

    const shirtMat = new THREE.MeshStandardMaterial({ color: o.shirtHex || o.color || "#0d9488", roughness: 0.78 });
    const coatMat = new THREE.MeshStandardMaterial({ color: o.isPI ? "#e2e8f0" : "#f1f5f9", roughness: 0.74 });
    const pantMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.86 });
    const skinMat = new THREE.MeshStandardMaterial({ color: "#f2d2c0", roughness: 0.75 });
    const hairMat = new THREE.MeshStandardMaterial({ color: o.hairHex || "#1e293b", roughness: 0.78 });

    const bodyPivot = new THREE.Group();
    bodyPivot.rotation.order = "YXZ";
    bodyPivot.scale.set(scale, scale, scale);
    root.add(bodyPivot);

    function makeLeg(xOff) {
      const lg = new THREE.Group();
      lg.position.set(xOff, 0.70, 0);
      const mesh = new THREE.Mesh(geos.leg, pantMat);
      mesh.position.y = -0.35;
      mesh.userData.sharedGeo = true;
      lg.add(mesh);
      return lg;
    }
    const legL = makeLeg(-0.13);
    const legR = makeLeg(0.13);
    bodyPivot.add(legL, legR);

    const torso = new THREE.Mesh(geos.torso, shirtMat);
    torso.position.y = 1.04;
    torso.userData.sharedGeo = true;
    bodyPivot.add(torso);

    const coatBack = new THREE.Mesh(geos.coatBack, coatMat);
    coatBack.position.set(0, 1.04, faceForwardZ ? -0.12 : 0.12);
    coatBack.userData.sharedGeo = true;
    bodyPivot.add(coatBack);

    function makeArm(xOff) {
      const ag = new THREE.Group();
      ag.position.set(xOff, 1.34, 0);
      const sleeve = new THREE.Mesh(geos.sleeve, coatMat);
      sleeve.position.y = -0.26;
      sleeve.userData.sharedGeo = true;
      const hand = new THREE.Mesh(geos.hand, skinMat);
      hand.position.y = -0.58;
      hand.userData.sharedGeo = true;
      ag.add(sleeve, hand);
      return ag;
    }
    const armL = makeArm(-0.35);
    const armR = makeArm(0.35);
    bodyPivot.add(armL, armR);

    const headGroup = new THREE.Group();
    headGroup.position.y = 1.66;
    const headVisual = buildHeadMaterial(o);
    const head = new THREE.Mesh(geos.head, headVisual.mat);
    head.rotation.y = faceForwardZ ? -Math.PI * 0.5 : Math.PI * 0.5;
    head.scale.set(0.86, 0.94, 0.86);
    head.userData.sharedGeo = true;

    const hair = new THREE.Mesh(geos.hair, hairMat);
    hair.position.set(0, 0.015, faceForwardZ ? -0.018 : 0.015);
    hair.rotation.x = faceForwardZ ? -0.26 : 0.26;
    hair.scale.set(0.88, 0.94, 0.88);
    hair.userData.sharedGeo = true;
    headGroup.add(head, hair);

    // Optional Pikmin sprout (for Superliminal companion squad)
    let sproutGroup = null;
    if (o.withPikminSprout) {
      sproutGroup = new THREE.Group();
      sproutGroup.position.set(0, 0.28, 0);
      const stemMat = new THREE.MeshStandardMaterial({ color: o.isPI ? 0xeab308 : 0x22c55e, roughness: 0.6 });
      const leafMat = new THREE.MeshStandardMaterial({
        color: o.isPI ? 0xfacc15 : 0x4ade80,
        emissive: o.isPI ? 0xca8a04 : 0x15803d,
        emissiveIntensity: 0.22
      });
      const stem = new THREE.Mesh(geos.sproutStem, stemMat);
      stem.position.y = 0.11;
      stem.userData.sharedGeo = true;
      const leaf = new THREE.Mesh(geos.sproutLeaf, leafMat);
      leaf.position.set(0.06, 0.22, 0);
      leaf.rotation.z = -0.35;
      leaf.userData.sharedGeo = true;
      sproutGroup.add(stem, leaf);
      headGroup.add(sproutGroup);
    }

    bodyPivot.add(headGroup);

    // Name tag sprite
    let nameSprite = null;
    if (o.label && window.YHIHCore) {
      const displayLabel = o.isPI ? `★ ${o.label}` : o.label;
      nameSprite = window.YHIHCore.makeBillboardSprite(displayLabel, {
        border: o.isPI ? "#eab308" : (o.shirtHex || o.color || "#2dd4bf"),
        fg: o.isPI ? "#fde68a" : "#f8fafc",
        worldHeight: 0.30 * scale
      });
      nameSprite.position.set(0, 2.24 * scale, 0);
      root.add(nameSprite);
    }

    // Optional speech bubble sprite (hidden by default)
    let bubbleSprite = null;
    function setBubble(text, borderHex) {
      if (!window.YHIHCore) return;
      if (!text) {
        if (bubbleSprite) bubbleSprite.visible = false;
        return;
      }
      if (!bubbleSprite) {
        bubbleSprite = window.YHIHCore.makeBillboardSprite(text, {
          bg: "rgba(255, 255, 255, 0.96)",
          fg: "#0f172a",
          border: borderHex || "#0284c7",
          fontSize: 26,
          worldHeight: 0.38 * scale,
          alwaysOnTop: true
        });
        bubbleSprite.position.set(0, 2.66 * scale, 0);
        root.add(bubbleSprite);
      } else {
        bubbleSprite.userData.setLabel(text, borderHex || "#0284c7");
        bubbleSprite.visible = true;
      }
    }

    // Optional Race Boost FX (VitaPower rainbow ground aura + speed streaks)
    let boostFx = null;
    let boostMat = null;
    if (o.withBoostFx) {
      boostFx = new THREE.Group();
      boostMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide
      });
      const aura = new THREE.Mesh(geos.boostRing, boostMat);
      aura.rotation.x = -Math.PI * 0.5;
      aura.position.y = 0.04;
      aura.userData.sharedGeo = true;
      boostFx.add(aura);
      [-0.36, 0, 0.36].forEach((sx, k) => {
        const st = new THREE.Mesh(geos.boostStreak, boostMat);
        st.position.set(sx, 0.52 + (k === 1 ? 0.3 : 0), -0.82);
        st.userData.sharedGeo = true;
        boostFx.add(st);
      });
      boostFx.scale.set(scale, scale, scale);
      boostFx.visible = false;
      root.add(boostFx);
    }

    // Optional Race Trip FX (orbiting dizzy stars)
    let tripFx = null;
    if (o.withTripFx) {
      tripFx = new THREE.Group();
      const starMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const star = new THREE.Mesh(geos.tripStar, starMat);
        star.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
        star.userData.sharedGeo = true;
        tripFx.add(star);
      }
      tripFx.position.set(0, 1.48 * scale, 0.35 * scale);
      tripFx.visible = false;
      root.add(tripFx);
    }

    const vehicleMount = new THREE.Group();
    bodyPivot.add(vehicleMount);

    const auraMats = [shirtMat, coatMat, pantMat, headVisual.mat];
    const hitMeshes = [torso, head];

    const avatar = {
      root,
      bodyPivot,
      headGroup,
      head,
      headMat: headVisual.mat,
      headTex: headVisual.tex,
      legL,
      legR,
      armL,
      armR,
      nameSprite,
      bubbleSprite,
      sproutGroup,
      boostFx,
      boostMat,
      tripFx,
      vehicleMount,
      vehicleId: "",
      auraMats,
      hitMeshes,
      scale,
      setBubble,
      setLabel(nextText) {
        if (nameSprite && nameSprite.userData.setLabel) {
          nameSprite.userData.setLabel(o.isPI ? `★ ${nextText}` : nextText);
        }
      },
      setVehicle(vehId) {
        const nextId = vehId || "";
        if (avatar.vehicleId === nextId) return;
        while (vehicleMount.children.length > 0) {
          const ch = vehicleMount.children[0];
          vehicleMount.remove(ch);
          ch.traverse((obj) => {
            if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
            if (obj.material && obj.material.dispose) obj.material.dispose();
          });
        }
        avatar.vehicleId = nextId;
        if (nextId) {
          const mesh = window.YHIHRegistry
            ? window.YHIHRegistry.createVehicleMesh(nextId)
            : buildVehicleMesh(nextId);
          if (mesh) vehicleMount.add(mesh);
        }
      }
    };

    if (o.vehicle) avatar.setVehicle(o.vehicle);
    if (o.scene) o.scene.add(root);
    return avatar;
  }

  const _boostRingColor = new THREE.Color();

  function updateAvatarPose(av, state, dt, nowSec, fxSystem) {
    if (!av) return;
    const mode = (state && state.mode) || "idle";
    const phase = (state && state.phase) || 0;

    if (mode === "drive" || mode === "drift" || mode === "kart_boost" || mode === "spinout") {
      const isBoost = mode === "kart_boost";
      const isSpin = mode === "spinout";
      const steerLean = (state && state.lean) || 0;
      av.bodyPivot.position.y = -0.18;
      av.bodyPivot.rotation.x = isBoost ? 0.10 : 0.03;
      av.bodyPivot.rotation.z = isSpin ? Math.sin(nowSec * 18) * 0.24 : -steerLean * 0.16;
      // Seated kart driving posture (legs forward, arms gripping wheel)
      av.legL.rotation.x = -1.25;
      av.legR.rotation.x = -1.25;
      av.armL.rotation.x = -1.05;
      av.armR.rotation.x = -1.05;
      if (av.boostFx) {
        av.boostFx.visible = isBoost;
        if (isBoost) {
          av.boostFx.rotation.y += dt * 8;
          if (av.boostMat) {
            _boostRingColor.setHSL((nowSec * 0.95) % 1, 0.95, 0.58);
            av.boostMat.color.copy(_boostRingColor);
          }
        }
      }
      if (av.tripFx) {
        av.tripFx.visible = isSpin;
        if (isSpin) av.tripFx.rotation.y += dt * 11;
      }
      if (fxSystem) {
        if (isBoost) fxSystem.applyVitaAura(av.auraMats, 3, nowSec);
        else fxSystem.clearVitaAura(av.auraMats);
      }
    } else if (mode === "countdown") {
      av.bodyPivot.position.y = 0;
      av.bodyPivot.rotation.x = 0.16;
      av.bodyPivot.rotation.z = 0;
      av.legL.rotation.x = 0.25;
      av.legR.rotation.x = -0.25;
      av.armL.rotation.x = -0.5;
      av.armR.rotation.x = 0.35;
      if (av.boostFx) av.boostFx.visible = false;
      if (av.tripFx) av.tripFx.visible = false;
      if (fxSystem) fxSystem.clearVitaAura(av.auraMats);
    } else if (mode === "victory") {
      const seed = (state && state.seed) || 0;
      av.bodyPivot.position.y = Math.abs(Math.sin(nowSec * 6.5 + seed)) * 0.24;
      av.bodyPivot.rotation.x = 0;
      av.bodyPivot.rotation.z = Math.sin(nowSec * 4 + seed) * 0.06;
      av.legL.rotation.x = 0;
      av.legR.rotation.x = 0;
      av.armL.rotation.x = -2.65;
      av.armR.rotation.x = -2.65;
      if (av.boostFx) av.boostFx.visible = false;
      if (av.tripFx) av.tripFx.visible = false;
      if (fxSystem) fxSystem.clearVitaAura(av.auraMats);
    } else if (mode === "trip") {
      av.bodyPivot.rotation.x += (1.16 - av.bodyPivot.rotation.x) * Math.min(1, dt * 14);
      av.bodyPivot.position.y += (0.28 - av.bodyPivot.position.y) * Math.min(1, dt * 14);
      av.bodyPivot.rotation.z = Math.sin(nowSec * 16) * 0.14;
      av.legL.rotation.x = -0.55;
      av.legR.rotation.x = -0.25;
      av.armL.rotation.x = -1.25;
      av.armR.rotation.x = -1.25;
      if (av.boostFx) av.boostFx.visible = false;
      if (av.tripFx) {
        av.tripFx.visible = true;
        av.tripFx.rotation.y += dt * 9;
      }
      if (fxSystem) fxSystem.clearVitaAura(av.auraMats);
    } else if (mode === "boost" || mode === "run" || mode === "walk") {
      const isBoost = mode === "boost";
      const amp = isBoost ? 0.94 : mode === "run" ? 0.72 : 0.48;
      const sw = Math.sin(phase) * amp;
      av.legL.rotation.x = sw;
      av.legR.rotation.x = -sw;
      av.armL.rotation.x = state && state.carrying ? -2.4 : -sw * 0.85;
      av.armR.rotation.x = state && state.carrying ? -2.4 : sw * 0.85;
      av.bodyPivot.position.y = Math.abs(Math.cos(phase)) * (isBoost ? 0.14 : 0.06);
      av.bodyPivot.rotation.x += ((isBoost ? 0.26 : mode === "run" ? 0.14 : 0.04) - av.bodyPivot.rotation.x) * Math.min(1, dt * 12);
      av.bodyPivot.rotation.z = 0;

      if (av.boostFx) {
        av.boostFx.visible = isBoost;
        if (isBoost) {
          av.boostFx.rotation.y += dt * 7;
          if (av.boostMat) {
            _boostRingColor.setHSL((nowSec * 0.9) % 1, 0.95, 0.58);
            av.boostMat.color.copy(_boostRingColor);
          }
        }
      }
      if (av.tripFx) av.tripFx.visible = false;
      if (fxSystem) {
        if (isBoost) fxSystem.applyVitaAura(av.auraMats, 3, nowSec);
        else fxSystem.clearVitaAura(av.auraMats);
      }
    } else {
      // idle
      av.bodyPivot.position.y *= Math.max(0, 1 - dt * 10);
      av.bodyPivot.rotation.x *= Math.max(0, 1 - dt * 10);
      av.bodyPivot.rotation.z = 0;
      av.legL.rotation.x *= Math.max(0, 1 - dt * 10);
      av.legR.rotation.x *= Math.max(0, 1 - dt * 10);
      av.armL.rotation.x = state && state.carrying ? -2.4 : av.armL.rotation.x * Math.max(0, 1 - dt * 10);
      av.armR.rotation.x = state && state.carrying ? -2.4 : av.armR.rotation.x * Math.max(0, 1 - dt * 10);
      if (av.boostFx) av.boostFx.visible = false;
      if (av.tripFx) av.tripFx.visible = false;
      if (fxSystem) fxSystem.clearVitaAura(av.auraMats);
    }
  }

  function disposeAvatar(av, scene) {
    if (!av) return;
    if (scene && av.root) scene.remove(av.root);
    if (av.headTex && av.headTex.dispose) av.headTex.dispose();
    const seenMats = new Set();
    if (av.root) {
      av.root.traverse((obj) => {
        if (!obj.userData.sharedGeo && obj.geometry && typeof obj.geometry.dispose === "function") {
          obj.geometry.dispose();
        }
        if (obj.material && !obj.userData.sharedMat && !seenMats.has(obj.material)) {
          seenMats.add(obj.material);
          if (obj.material.map && obj.material.map !== av.headTex && typeof obj.material.map.dispose === "function") {
            obj.material.map.dispose();
          }
          if (typeof obj.material.dispose === "function") obj.material.dispose();
        }
      });
    }
  }

  window.YHIHAvatar = {
    version: "1.0.0",
    createAvatar,
    buildVehicleMesh,
    updateAvatarPose,
    disposeAvatar
  };
})();
