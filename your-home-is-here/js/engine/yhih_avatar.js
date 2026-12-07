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
        resolvedUv,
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
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.88, metalness: 0.08 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.76 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.9 });

    if (vehId === "kart") {
      // DI연습카트 (DI Lab Practice Kart)
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.34, metalness: 0.36 });
      const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.40 });
      const glowMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.95 });
      const exhaustMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.95 });
      // Low wide kart chassis & nose cone
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.24, 1.58), bodyMat);
      chassis.position.set(0, 0.24, 0.02);
      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.20, 0.50), trimMat);
      nose.position.set(0, 0.24, 0.92);
      const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.21, 0.52), bodyMat);
      noseStripe.position.set(0, 0.245, 0.92);
      const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.14, 0.16), darkMat);
      frontBumper.position.set(0, 0.18, 1.16);
      const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.13, 0.14), darkMat);
      rearBumper.position.set(0, 0.20, -0.78);
      const sidePodL = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.22, 0.94), trimMat);
      sidePodL.position.set(-0.55, 0.24, 0.0);
      const sidePodR = sidePodL.clone();
      sidePodR.position.x = 0.55;
      // Rear spoiler wing + endplates
      const wingStalkL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.12), darkMat);
      wingStalkL.position.set(-0.34, 0.52, -0.66);
      const wingStalkR = wingStalkL.clone();
      wingStalkR.position.x = 0.34;
      const wingTop = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.08, 0.28), bodyMat);
      wingTop.position.set(0, 0.72, -0.70);
      [-0.55, 0.55].forEach((ex) => {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.20, 0.32), trimMat);
        ep.position.set(ex, 0.72, -0.70);
        g.add(ep);
      });
      // Twin turbo boosters
      const pipeGeo = new THREE.CylinderGeometry(0.08, 0.10, 0.38, 10);
      [-0.22, 0.22].forEach((ox) => {
        const pipe = new THREE.Mesh(pipeGeo, metalMat);
        pipe.rotation.x = Math.PI * 0.5;
        pipe.position.set(ox, 0.34, -0.84);
        const flame = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 0.14, 8), exhaustMat);
        flame.rotation.x = Math.PI * 0.5;
        flame.position.set(ox, 0.34, -1.06);
        g.add(pipe, flame);
      });
      // Steering column + wheel + headlight bar
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.08), darkMat);
      col.position.set(0, 0.52, 0.44);
      col.rotation.x = -0.4;
      const wheelBar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.032, 8, 14), darkMat);
      wheelBar.position.set(0, 0.69, 0.34);
      wheelBar.rotation.x = -0.35;
      const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.06), glowMat);
      headlight.position.set(0, 0.30, 1.17);
      // 4 chunky kart tires with alloy rims
      const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.22, 14);
      const hubGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.235, 10);
      [
        [-0.58, 0.22, 0.62],
        [0.58, 0.22, 0.62],
        [-0.62, 0.22, -0.54],
        [0.62, 0.22, -0.54]
      ].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.rotation.z = Math.PI * 0.5;
        w.position.set(wx, wy, wz);
        const hub = new THREE.Mesh(hubGeo, chromeMat);
        hub.rotation.z = Math.PI * 0.5;
        hub.position.set(wx, wy, wz);
        g.add(w, hub);
      });
      g.add(chassis, nose, noseStripe, frontBumper, rearBumper, sidePodL, sidePodR, wingStalkL, wingStalkR, wingTop, col, wheelBar, headlight);
    } else if (vehId === "bike") {
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.42, metalness: 0.45 });
      const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12);
      const wFront = new THREE.Mesh(wheelGeo, tireMat);
      wFront.rotation.z = Math.PI * 0.5;
      wFront.position.set(0, 0.28, 0.58);
      const wBack = new THREE.Mesh(wheelGeo, tireMat);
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
      // 전동 킥보드 (Oversized Detailed Electric Kick-Scooter)
      const deckMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.35 });
      const gripMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92, metalness: 0.05 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.36, metalness: 0.48 });
      const lightMat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x06b6d4, emissiveIntensity: 1.05 });
      const tailMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 1.0 });
      const gripRedMat = new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.55 });

      // Chunky front & rear pneumatic wheels + alloy rims + brake rotors + fenders
      const wheelGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.14, 16);
      const rimGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.155, 12);
      const rotorGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.02, 12);
      [0.70, -0.60].forEach((wz, idx) => {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.rotation.z = Math.PI * 0.5;
        w.position.set(0, 0.21, wz);
        const rim = new THREE.Mesh(rimGeo, chromeMat);
        rim.rotation.z = Math.PI * 0.5;
        rim.position.set(0, 0.21, wz);
        const rotor = new THREE.Mesh(rotorGeo, metalMat);
        rotor.rotation.z = Math.PI * 0.5;
        rotor.position.set(0.085, 0.21, wz);
        // Mudguard fender arching over wheel
        const fender = new THREE.Mesh(
          new THREE.CylinderGeometry(0.245, 0.245, 0.16, 12, 1, true, -0.75, 1.5),
          accentMat
        );
        fender.rotation.z = Math.PI * 0.5;
        fender.rotation.x = idx === 0 ? -0.35 : 0.45;
        fender.position.set(0, 0.21, wz);
        g.add(w, rim, rotor, fender);
      });

      // Wide reinforced standing deck + battery box + grip tape + cyan LED side strips
      const deckBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.10, 1.18), deckMat);
      deckBase.position.set(0, 0.22, 0.04);
      const batteryPack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.96), accentMat);
      batteryPack.position.set(0, 0.15, 0.04);
      const gripTape = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.018, 1.06), gripMat);
      gripTape.position.set(0, 0.278, 0.02);
      // Anti-slip rubber tread ribs
      for (let i = -3; i <= 3; i++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.012, 0.03), accentMat);
        rib.position.set(0, 0.288, i * 0.13);
        g.add(rib);
      }
      // Dual cyan LED underglow strips along deck edges
      [-0.215, 0.215].forEach((sx) => {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 1.02), lightMat);
        led.position.set(sx, 0.21, 0.04);
        g.add(led);
      });
      // Rear kicktail footrest + taillight + rear dual shock absorbers
      const kicktail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.22), deckMat);
      kicktail.position.set(0, 0.30, -0.52);
      kicktail.rotation.x = 0.42;
      const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.04), tailMat);
      taillight.position.set(0, 0.33, -0.68);
      [-0.11, 0.11].forEach((sx) => {
        const rearShock = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.26, 8), gripRedMat);
        rearShock.position.set(sx, 0.24, -0.48);
        rearShock.rotation.x = -0.35;
        g.add(rearShock);
      });
      // Kickstand on left side
      const kickstand = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 6), metalMat);
      kickstand.position.set(-0.22, 0.13, -0.22);
      kickstand.rotation.x = -0.95;
      kickstand.rotation.z = 0.28;

      // Twin front suspension fork + folding hinge collar + angled telescopic steering column
      const neckBridge = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.14, 0.30), accentMat);
      neckBridge.position.set(0, 0.31, 0.56);
      neckBridge.rotation.x = -0.45;
      [-0.095, 0.095].forEach((fx) => {
        const forkTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.36, 8), chromeMat);
        forkTube.position.set(fx, 0.34, 0.66);
        forkTube.rotation.x = -0.22;
        const springCoil = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.12, 8), gripRedMat);
        springCoil.position.set(fx, 0.32, 0.67);
        springCoil.rotation.x = -0.22;
        g.add(forkTube, springCoil);
      });
      const foldCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.12, 10), gripRedMat);
      foldCollar.position.set(0, 0.49, 0.61);
      foldCollar.rotation.x = -0.18;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 1.06, 10), darkMat);
      stem.position.set(0, 0.99, 0.52);
      stem.rotation.x = -0.18;
      const stemStripe = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.78, 0.095), accentMat);
      stemStripe.position.set(0, 0.96, 0.52);
      stemStripe.rotation.x = -0.18;

      // Handlebar T-bar + ergonomic grips + brake levers + digital LCD dashboard + LED headlamp
      const tbar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.78, 10), chromeMat);
      tbar.rotation.z = Math.PI * 0.5;
      tbar.position.set(0, 1.49, 0.43);
      [-0.31, 0.31].forEach((gx) => {
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.19, 10), gripMat);
        grip.rotation.z = Math.PI * 0.5;
        grip.position.set(gx, 1.49, 0.43);
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.025, 10), accentMat);
        ring.rotation.z = Math.PI * 0.5;
        ring.position.set(gx * 0.72, 1.49, 0.43);
        const lever = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.045), metalMat);
        lever.position.set(gx * 0.62, 1.46, 0.48);
        g.add(grip, ring, lever);
      });
      const dashHousing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.11), darkMat);
      dashHousing.position.set(0, 1.53, 0.44);
      dashHousing.rotation.x = 0.25;
      const dashScreen = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.015, 0.075), lightMat);
      dashScreen.position.set(0, 1.558, 0.445);
      dashScreen.rotation.x = 0.25;
      const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.12, 12), darkMat);
      lampHousing.rotation.x = Math.PI * 0.5;
      lampHousing.position.set(0, 1.41, 0.51);
      const lampLens = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.02, 12), lightMat);
      lampLens.rotation.x = Math.PI * 0.5;
      lampLens.position.set(0, 1.41, 0.57);

      g.add(
        deckBase, batteryPack, gripTape, kicktail, taillight, kickstand,
        neckBridge, foldCollar, stem, stemStripe, tbar,
        dashHousing, dashScreen, lampHousing, lampLens
      );
    } else if (vehId === "toilet") {
      // 똥이 들어있는 변기 (Poop-Filled Racing Toilet!)
      const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.16, metalness: 0.06 });
      const porcelainShade = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.06 });
      const basinMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35 });
      const waterMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.12, transparent: true, opacity: 0.78 });
      const poopMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1b, roughness: 0.58, metalness: 0.04 });
      const poopHighlight = new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.52 });
      const stinkMat = new THREE.MeshBasicMaterial({ color: 0xa3e635, transparent: true, opacity: 0.65 });
      const plungerRubberMat = new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.62 });
      const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 });
      const jetMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.95 });

      // Wheeled steel racing trolley plinth + 4 chunky racing wheels
      const trolley = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 1.14), darkMat);
      trolley.position.set(0, 0.14, 0.02);
      const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.13, 12);
      const hubGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.145, 8);
      [
        [-0.45, 0.14, 0.42],
        [0.45, 0.14, 0.42],
        [-0.45, 0.14, -0.38],
        [0.45, 0.14, -0.38]
      ].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.rotation.z = Math.PI * 0.5;
        w.position.set(wx, wy, wz);
        const hub = new THREE.Mesh(hubGeo, chromeMat);
        hub.rotation.z = Math.PI * 0.5;
        hub.position.set(wx, wy, wz);
        g.add(w, hub);
      });
      // Twin rear turbo flush-jet exhaust pipes
      [-0.22, 0.22].forEach((ox) => {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.30, 10), chromeMat);
        pipe.rotation.x = Math.PI * 0.5;
        pipe.position.set(ox, 0.24, -0.62);
        const jet = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 8), jetMat);
        jet.rotation.x = -Math.PI * 0.5;
        jet.position.set(ox, 0.24, -0.84);
        g.add(pipe, jet);
      });

      // Porcelain pedestal base + wide oval bowl + dark basin + water surface
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.31, 0.28, 14), porcelainShade);
      pedestal.position.set(0, 0.30, 0.05);
      pedestal.scale.set(1.0, 1.0, 1.25);
      const bowlOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 0.26, 16), porcelainMat);
      bowlOuter.position.set(0, 0.48, 0.12);
      bowlOuter.scale.set(1.05, 1.0, 1.32);
      const bowlInterior = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.19, 0.12, 14), basinMat);
      bowlInterior.position.set(0, 0.56, 0.14);
      bowlInterior.scale.set(1.0, 1.0, 1.28);
      const waterDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 14), waterMat);
      waterDisk.position.set(0, 0.55, 0.14);
      waterDisk.scale.set(1.0, 1.0, 1.25);

      // Porcelain toilet seat ring around the bowl rim
      const seatRing = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.058, 10, 20), porcelainMat);
      seatRing.rotation.x = Math.PI * 0.5;
      seatRing.scale.set(1.06, 1.30, 1.0);
      seatRing.position.set(0, 0.62, 0.13);

      // Sculpted 3-tier spiral cartoon POOP inside the bowl (peeking clearly at the front-center!)
      const poopBase = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.068, 10, 16), poopMat);
      poopBase.rotation.x = Math.PI * 0.5;
      poopBase.position.set(0, 0.60, 0.26);
      const poopMid = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.058, 10, 14), poopHighlight);
      poopMid.rotation.x = Math.PI * 0.5;
      poopMid.position.set(0, 0.68, 0.27);
      const poopTop = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 10), poopMat);
      poopTop.position.set(0, 0.74, 0.27);
      const poopTip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 10), poopHighlight);
      poopTip.position.set(0.01, 0.82, 0.27);
      poopTip.rotation.z = -0.22;
      // Cute floating green stink wisps rising from the poop
      [
        [-0.14, 0.90, 0.30, 0.036],
        [0.14, 0.96, 0.26, 0.032],
        [0.0, 1.04, 0.32, 0.028]
      ].forEach(([sx, sy, sz, sr]) => {
        const wisp = new THREE.Mesh(new THREE.SphereGeometry(sr, 7, 7), stinkMat);
        wisp.position.set(sx, sy, sz);
        g.add(wisp);
      });

      // Rear porcelain water tank + lid + chrome flush lever + side toilet-paper roll!
      const tank = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.58, 0.26), porcelainMat);
      tank.position.set(0, 0.78, -0.36);
      const tankLid = new THREE.Mesh(new THREE.BoxGeometry(0.73, 0.07, 0.30), porcelainShade);
      tankLid.position.set(0, 1.09, -0.36);
      const flushBase = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8), chromeMat);
      flushBase.rotation.z = Math.PI * 0.5;
      flushBase.position.set(0.36, 0.95, -0.32);
      const flushLever = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.14), chromeMat);
      flushLever.position.set(0.39, 0.95, -0.27);
      // Toilet paper roll on left side of tank
      const tpBar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), chromeMat);
      tpBar.rotation.z = Math.PI * 0.5;
      tpBar.position.set(-0.42, 0.84, -0.32);
      const tpRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 12), porcelainMat);
      tpRoll.rotation.z = Math.PI * 0.5;
      tpRoll.position.set(-0.43, 0.84, -0.32);
      const tpSheet = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, 0.01), porcelainMat);
      tpSheet.position.set(-0.43, 0.75, -0.38);

      // Plunger steering column stuck onto the front porcelain rim!
      const plungerCup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.10, 0.11, 12), plungerRubberMat);
      plungerCup.position.set(0, 0.67, 0.54);
      const plungerStick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 8), woodMat);
      plungerStick.position.set(0, 0.88, 0.50);
      plungerStick.rotation.x = -0.22;
      const plungerBar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.42, 8), darkMat);
      plungerBar.rotation.z = Math.PI * 0.5;
      plungerBar.position.set(0, 1.07, 0.45);

      g.add(
        trolley, pedestal, bowlOuter, bowlInterior, waterDisk, seatRing,
        poopBase, poopMid, poopTop, poopTip,
        tank, tankLid, flushBase, flushLever, tpBar, tpRoll, tpSheet,
        plungerCup, plungerStick, plungerBar
      );
    } else if (vehId === "rocket_chair") {
      // 로켓 연구실 바퀴의자 (Detailed Rocket Lab Rolling Chair)
      const seatMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.56 });
      const cushionMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.40, metalness: 0.30 });
      const cyanFuelMat = new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.35, metalness: 0.5 });
      const glowOuterMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.15, transparent: true, opacity: 0.88 });
      const glowCoreMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x7dd3fc, emissiveIntensity: 1.4 });

      // 5-star splayed office chair wheelbase + 5 hooded caster wheels + pneumatic piston
      const baseHub = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.34, 10), chromeMat);
      baseHub.position.set(0, 0.27, 0);
      const pistonCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.10, 10), darkMat);
      pistonCollar.position.set(0, 0.14, 0);
      const tiltBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.26), darkMat);
      tiltBox.position.set(0, 0.42, -0.02);
      const liftLever = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), chromeMat);
      liftLever.rotation.z = Math.PI * 0.5;
      liftLever.position.set(0.19, 0.41, 0.04);
      const liftPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.07), seatMat);
      liftPaddle.position.set(0.30, 0.41, 0.04);

      const casterGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.055, 10);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 + Math.PI * 0.1;
        const dx = Math.sin(ang);
        const dz = Math.cos(ang);
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.44), metalMat);
        spoke.position.set(dx * 0.22, 0.12, dz * 0.22);
        spoke.rotation.y = ang;
        const casterHood = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.045, 0.085), darkMat);
        casterHood.position.set(dx * 0.43, 0.09, dz * 0.43);
        const casterWheel = new THREE.Mesh(casterGeo, tireMat);
        casterWheel.rotation.z = Math.PI * 0.5;
        casterWheel.position.set(dx * 0.43, 0.058, dz * 0.43);
        g.add(spoke, casterHood, casterWheel);
      }

      // Ergonomic bolstered seat + armrests + contoured backrest + headrest + lumbar pillow
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.11, 0.58), seatMat);
      cushion.position.set(0, 0.50, -0.01);
      [-0.29, 0.29].forEach((bx) => {
        const seatBolster = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.54), accentMat);
        seatBolster.position.set(bx, 0.55, -0.01);
        const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.06), darkMat);
        armPost.position.set(bx * 1.18, 0.62, -0.02);
        const armPad = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.055, 0.36), cushionMat);
        armPad.position.set(bx * 1.18, 0.75, 0.02);
        g.add(seatBolster, armPost, armPad);
      });
      const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.80, 0.11), seatMat);
      backrest.position.set(0, 0.92, -0.29);
      backrest.rotation.x = -0.08;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.74, 0.125), accentMat);
      stripe.position.set(0, 0.92, -0.295);
      stripe.rotation.x = -0.08;
      [-0.28, 0.28].forEach((sx) => {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.62, 0.14), cushionMat);
        wing.position.set(sx, 0.92, -0.26);
        wing.rotation.y = sx > 0 ? -0.28 : 0.28;
        wing.rotation.x = -0.08;
        g.add(wing);
      });
      const lumbar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.08), accentMat);
      lumbar.position.set(0, 0.67, -0.21);
      const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 0.10), cushionMat);
      headrest.position.set(0, 1.32, -0.29);

      // Heavy-duty twin rear rocket booster rig + brackets + fuel hoses + plasma nozzles
      const harnessBar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.08), darkMat);
      harnessBar.position.set(0, 0.86, -0.40);
      const harnessBarLow = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.08), darkMat);
      harnessBarLow.position.set(0, 0.64, -0.40);
      const tankGeo = new THREE.CylinderGeometry(0.115, 0.125, 0.58, 12);
      const capGeo = new THREE.SphereGeometry(0.115, 10, 8);
      const bandGeo = new THREE.CylinderGeometry(0.128, 0.128, 0.07, 12);
      const nozzleGeo = new THREE.CylinderGeometry(0.075, 0.135, 0.18, 10);
      const flameOuterGeo = new THREE.ConeGeometry(0.115, 0.36, 10);
      const flameCoreGeo = new THREE.ConeGeometry(0.062, 0.22, 8);
      [-0.21, 0.21].forEach((ox) => {
        const tank = new THREE.Mesh(tankGeo, chromeMat);
        tank.rotation.x = Math.PI * 0.5;
        tank.position.set(ox, 0.80, -0.58);
        const cap = new THREE.Mesh(capGeo, accentMat);
        cap.position.set(ox, 0.80, -0.29);
        const band = new THREE.Mesh(bandGeo, accentMat);
        band.rotation.x = Math.PI * 0.5;
        band.position.set(ox, 0.80, -0.60);
        const hose = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 6), cyanFuelMat);
        hose.position.set(ox * 0.72, 0.93, -0.45);
        hose.rotation.x = 0.65;
        const nozzle = new THREE.Mesh(nozzleGeo, darkMat);
        nozzle.rotation.x = Math.PI * 0.5;
        nozzle.position.set(ox, 0.80, -0.94);
        const flameOuter = new THREE.Mesh(flameOuterGeo, glowOuterMat);
        flameOuter.rotation.x = -Math.PI * 0.5;
        flameOuter.position.set(ox, 0.80, -1.16);
        const flameCore = new THREE.Mesh(flameCoreGeo, glowCoreMat);
        flameCore.rotation.x = -Math.PI * 0.5;
        flameCore.position.set(ox, 0.80, -1.09);
        g.add(tank, cap, band, hose, nozzle, flameOuter, flameCore);
      });
      g.add(baseHub, pistonCollar, tiltBox, liftLever, liftPaddle, cushion, backrest, stripe, lumbar, headrest, harnessBar, harnessBarLow);
    }
    return g;
  }

  // Register standard YHIH vehicles into YHIHRegistry
  if (window.YHIHRegistry) {
    [
      { id: "kart", name: "DI연습카트", price: 0, speedMult: 2.2, tags: ["vehicle", "kart", "race"] },
      { id: "scooter", name: "전동 킥보드", price: 10000, speedMult: 2.0, tags: ["vehicle", "race"] },
      { id: "toilet", name: "똥이 들어있는 변기", price: 0, speedMult: 2.2, tags: ["vehicle", "race"] },
      { id: "rocket_chair", name: "로켓 연구실 바퀴의자", price: 30000, speedMult: 3.0, tags: ["vehicle", "flame", "race"] },
      { id: "bike", name: "자전거", price: 1000, speedMult: 1.5, tags: ["vehicle"] }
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
    headGroup.add(head);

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
      faceUvUrl: headVisual.resolvedUv || "",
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
      setFaceUv(nextFaceUrl, nextName) {
        const core = window.YHIHCore;
        const resolved = core
          ? core.resolveFaceUv({
              faceUv: nextFaceUrl || "",
              name: nextName || "",
              preferCustomForSelf: Boolean(o.preferCustomForSelf)
            })
          : (nextFaceUrl || "");
        if (!resolved || avatar.faceUvUrl === resolved) return;
        const loader = getTexLoader();
        if (!loader || !avatar.headMat) return;
        const nextTex = loader.load(resolved);
        if (THREE.sRGBEncoding) nextTex.encoding = THREE.sRGBEncoding;
        const prevTex = avatar.headTex;
        avatar.headMat.map = nextTex;
        avatar.headMat.needsUpdate = true;
        avatar.headTex = nextTex;
        avatar.faceUvUrl = resolved;
        if (prevTex && prevTex !== nextTex && typeof prevTex.dispose === "function") {
          prevTex.dispose();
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
      const vid = av.vehicleId || "";
      if (vid === "scooter") {
        // Standing upright on the oversized electric kick-scooter deck
        av.bodyPivot.position.y = 0.28;
        if (av.vehicleMount) av.vehicleMount.position.y = -0.28;
        av.bodyPivot.rotation.x = isBoost ? 0.14 : 0.06;
        av.bodyPivot.rotation.z = isSpin ? Math.sin(nowSec * 18) * 0.24 : -steerLean * 0.22;
        av.legL.rotation.x = -0.14;
        av.legR.rotation.x = 0.20;
        av.armL.rotation.x = -0.92;
        av.armR.rotation.x = -0.92;
      } else {
        // Seated posture: kart low, rocket_chair mid, toilet on porcelain seat (wheels kept flush on ground!)
        const seatOffset = vid === "toilet" ? -0.02 : vid === "rocket_chair" ? -0.09 : -0.20;
        av.bodyPivot.position.y = seatOffset;
        if (av.vehicleMount) av.vehicleMount.position.y = -seatOffset;
        av.bodyPivot.rotation.x = isBoost ? 0.10 : 0.03;
        av.bodyPivot.rotation.z = isSpin ? Math.sin(nowSec * 18) * 0.24 : -steerLean * 0.16;
        av.legL.rotation.x = -1.25;
        av.legR.rotation.x = -1.25;
        av.armL.rotation.x = vid === "toilet" ? -0.92 : -1.05;
        av.armR.rotation.x = vid === "toilet" ? -0.92 : -1.05;
      }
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
      if (av.vehicleMount) av.vehicleMount.position.y = 0;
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
