// DI Lab @ PNU — Consolidated MetaLab 3D Object & Scene Builder Library
// Reusable geometry primitives, architectural walls & Hangar door, beveled PBR furniture,
// Research Zones (01-07 + PI Office), 6-axis Cobot arm, HPC racks, SD Avatars, and Hall of Fame.

(function () {
  function makeCanvasTex(w, h, drawFn, repeatX, repeatY) {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    if (repeatX || repeatY) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX || 1, repeatY || 1);
    }
    tex.anisotropy = 4;
    return tex;
  }

  function srgbColor(hex) {
    const c = new THREE.Color(typeof hex === "string" ? parseInt(hex.replace("#", ""), 16) : hex);
    if (typeof c.convertSRGBToLinear === "function") c.convertSRGBToLinear();
    return c;
  }

  // Smooth beveled 3D rounded box geometry (replaces harsh 90-degree Minecraft boxes!)
  function createRoundedBoxGeo(w, h, d, radius) {
    const r = Math.min(radius || 0.04, w * 0.35, h * 0.35, d * 0.35);
    const iw = Math.max(0.002, w - r * 2);
    const ih = Math.max(0.002, h - r * 2);
    const shape = new THREE.Shape();
    const x0 = -iw * 0.5;
    const y0 = -ih * 0.5;
    shape.moveTo(x0, y0 + r);
    shape.lineTo(x0, y0 + ih - r);
    shape.quadraticCurveTo(x0, y0 + ih, x0 + r, y0 + ih);
    shape.lineTo(x0 + iw - r, y0 + ih);
    shape.quadraticCurveTo(x0 + iw, y0 + ih, x0 + iw, y0 + ih - r);
    shape.lineTo(x0 + iw, y0 + r);
    shape.quadraticCurveTo(x0 + iw, y0, x0 + iw - r, y0);
    shape.lineTo(x0 + r, y0);
    shape.quadraticCurveTo(x0, y0, x0, y0 + r);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.002, d - r * 2),
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: r,
      bevelThickness: r,
      curveSegments: 6
    });
    geo.center();
    geo.computeVertexNormals();
    return geo;
  }

  function createAvatarFactory(opts) {
    const cfg = opts || {};
    const scene = cfg.scene;
    const track = typeof cfg.track === "function" ? cfg.track : (res) => res;
    const planeUnitGeo = cfg.planeUnitGeo || track(new THREE.PlaneGeometry(1, 1));
    const cylUnitGeo = cfg.cylUnitGeo || track(new THREE.CylinderGeometry(0.5, 0.5, 1, 24));

    let loadImgTex = cfg.loadImgTex;
    if (typeof loadImgTex !== "function") {
      const fallbackLoader = new THREE.TextureLoader();
      loadImgTex = (url, repX, repY) => {
        const t = track(fallbackLoader.load(url));
        if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
        if (repX || repY) {
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(repX || 1, repY || 1);
        }
        t.anisotropy = 4;
        return t;
      };
    }

    let addFloorShadow = cfg.addFloorShadow;
    if (typeof addFloorShadow !== "function") {
      const blobShadowTex = track(
        makeCanvasTex(128, 128, (ctx, w, h) => {
          const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
          g.addColorStop(0, "rgba(15, 32, 54, 0.22)");
          g.addColorStop(0.55, "rgba(15, 32, 54, 0.08)");
          g.addColorStop(1, "rgba(15, 32, 54, 0.0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        })
      );
      const shadowMat = track(
        new THREE.MeshBasicMaterial({ map: blobShadowTex, transparent: true, depthWrite: false })
      );
      addFloorShadow = function (parent, x, z, sx, sz) {
        const m = new THREE.Mesh(planeUnitGeo, shadowMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(x, 0.008, z);
        m.scale.set(sx, sz, 1);
        parent.add(m);
        return m;
      };
    }

    let makeBillboardSprite = cfg.makeBillboardSprite;
    if (typeof makeBillboardSprite !== "function") {
      makeBillboardSprite = function (text, bgHex, fgHex, fontSize, padX, worldHeight, alwaysOnTop) {
        const cv = document.createElement("canvas");
        cv.width = 768;
        cv.height = 96;
        const ctx = cv.getContext("2d");
        const baseFSize = Math.round((fontSize || 26) * 1.5);
        const px = Math.round((padX || 28) * 1.5);
        const worldH = worldHeight || 0.38;
        const tex = track(new THREE.CanvasTexture(cv));
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
        const mat = track(
          new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            alphaTest: 0.02,
            depthTest: !alwaysOnTop,
            depthWrite: false
          })
        );
        const sp = new THREE.Sprite(mat);
        sp.renderOrder = alwaysOnTop ? 10 : 7;
        const sx0 = (cv.width / cv.height) * worldH;
        sp.userData.baseSX = sx0;
        sp.userData.baseSY = worldH;
        sp.scale.set(sx0, worldH, 1);

        function setLabel(nextText) {
          ctx.clearRect(0, 0, cv.width, cv.height);
          let fSize = baseFSize;
          ctx.font = `800 ${fSize}px 'Noto Sans KR', Inter, sans-serif`;
          let tw = Math.ceil(ctx.measureText(nextText).width);
          if (tw > cv.width - px - 24) {
            fSize = Math.max(28, Math.floor(fSize * ((cv.width - px - 24) / tw)));
            ctx.font = `800 ${fSize}px 'Noto Sans KR', Inter, sans-serif`;
            tw = Math.ceil(ctx.measureText(nextText).width);
          }
          const pillW = Math.min(cv.width - 12, Math.max(100, tw + px));
          const pillH = Math.min(84, fSize + 30);
          const x0 = (cv.width - pillW) * 0.5;
          const y0 = (cv.height - pillH) * 0.5;

          ctx.fillStyle = bgHex || "rgba(6, 13, 28, 0.90)";
          ctx.beginPath();
          ctx.roundRect(x0, y0, pillW, pillH, 24);
          ctx.fill();
          ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
          ctx.lineWidth = 3.5;
          ctx.stroke();
          ctx.fillStyle = fgHex || "#f8fafc";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(nextText, cv.width * 0.5, cv.height * 0.5 + 2);
          tex.needsUpdate = true;
        }

        setLabel(text);
        sp.userData.setLabel = setLabel;
        return sp;
      };
    }

    function makeEquirectFaceTex(hairHex, hasGlasses) {
      return track(
        makeCanvasTex(512, 256, (ctx, w, h) => {
          ctx.fillStyle = "#f4d4c2";
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = hairHex;
          ctx.fillRect(0, 0, w, 62);
          ctx.fillRect(0, 0, 168, 215);
          ctx.fillRect(w - 168, 0, 168, 215);
          ctx.beginPath();
          ctx.arc(216, 60, 34, 0, Math.PI);
          ctx.arc(256, 58, 36, 0, Math.PI);
          ctx.arc(296, 60, 34, 0, Math.PI);
          ctx.fill();
          ctx.fillStyle = "#0f172a";
          ctx.beginPath();
          ctx.arc(226, 122, 8.5, 0, Math.PI * 2);
          ctx.arc(286, 122, 8.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(229, 119, 3, 0, Math.PI * 2);
          ctx.arc(289, 119, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = hairHex;
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.moveTo(212, 104);
          ctx.lineTo(239, 106);
          ctx.moveTo(273, 106);
          ctx.lineTo(300, 104);
          ctx.stroke();
          if (hasGlasses) {
            ctx.strokeStyle = "#475569";
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(226, 122, 18, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(286, 122, 18, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(244, 122);
            ctx.lineTo(268, 122);
            ctx.stroke();
          }
          ctx.fillStyle = "rgba(244, 114, 182, 0.18)";
          ctx.beginPath();
          ctx.arc(206, 142, 12, 0, Math.PI * 2);
          ctx.arc(306, 142, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#b45309";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(256, 150, 16, 0.18 * Math.PI, 0.82 * Math.PI);
          ctx.stroke();
        })
      );
    }

    const headSphereGeo = track(new THREE.SphereGeometry(0.275, 36, 28));
    const hairCrownGeo = track(new THREE.SphereGeometry(0.286, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.56));
    const earGeo = track(new THREE.SphereGeometry(0.050, 14, 12));
    const neckGeo = track(new THREE.CylinderGeometry(0.056, 0.064, 0.08, 18));
    const torsoCoreGeo = track(new THREE.CylinderGeometry(0.106, 0.128, 0.22, 24));
    const shoulderCapGeo = track(new THREE.SphereGeometry(0.108, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.5));
    const pelvisGeo = track(new THREE.SphereGeometry(0.122, 20, 14));
    const limbCapsuleGeo = track(
      THREE.CapsuleGeometry
        ? new THREE.CapsuleGeometry(0.048, 0.085, 8, 16)
        : new THREE.CylinderGeometry(0.048, 0.044, 0.17, 16)
    );
    const handSphereGeo = track(new THREE.SphereGeometry(0.044, 14, 12));
    const shoeCapsuleGeo = track(
      THREE.CapsuleGeometry
        ? new THREE.CapsuleGeometry(0.050, 0.065, 8, 14)
        : new THREE.SphereGeometry(0.068, 14, 12)
    );

    const trouserDarkMat = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0x1e293b), roughness: 0.84, metalness: 0.04, envMapIntensity: 0.25 })
    );
    const shoeMatShared = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0x0f172a), roughness: 0.42, metalness: 0.15, envMapIntensity: 0.4 })
    );
    const skinMatShared = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xf2d2c0), roughness: 0.70, metalness: 0.02, envMapIntensity: 0.22 })
    );
    const collarWhiteMat = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xffffff), roughness: 0.60, envMapIntensity: 0.3 })
    );
    const labCoatMatShared = track(
      new (THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial)({
        color: srgbColor(0xf8fafc),
        roughness: 0.46,
        metalness: 0.03,
        clearcoat: 0.12,
        envMapIntensity: 0.35
      })
    );
    const shoeSoleMatShared = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xffffff), roughness: 0.52 })
    );
    const goldRimMatShared = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xeab308), roughness: 0.25, metalness: 0.82 })
    );
    const FEMALE_HINTS = ["gaheun", "hyeon ji", "hyeonji", "soyun", "bokyeong", "sohyun", "chaeyun", "min kyung", "yewon", "seonhye", "nagyeong", "suyeon", "가흔", "현지", "소윤", "보경", "소현", "채윤", "민경", "예원", "선혜", "나경", "수연"];

    function createAvatar3D(optsAv) {
      const { shirtHex, hairHex, label, isPI, isPlayer, scaleX, scaleY, scaleZ, faceUrl, memberPhoto } = optsAv;
      const sx = scaleX || 1.5;
      const sy = scaleY || 1.5;
      const sz = scaleZ || 1.5;
      const lowLbl = String(label || "").toLowerCase();
      const isFemale = !isPI && !isPlayer && FEMALE_HINTS.some((h) => lowLbl.includes(h));
      const root = new THREE.Group();

      const shadow = addFloorShadow(root, 0, 0, 0.64 * sx, 0.64 * sz);
      shadow.position.y = 0.008;

      const bodyPivot = new THREE.Group();
      bodyPivot.scale.set(sx, sy, sz);
      root.add(bodyPivot);

      const jacketMat = track(
        new (THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial)({
          color: srgbColor(shirtHex),
          roughness: 0.58,
          metalness: 0.04,
          clearcoat: 0.08,
          envMapIntensity: 0.32
        })
      );
      const hairMat = track(
        new THREE.MeshStandardMaterial({
          color: srgbColor(hairHex || "#181c24"),
          roughness: 0.72,
          metalness: 0.05,
          envMapIntensity: 0.22
        })
      );

      function makeLegGroup(xOff) {
        const lg = new THREE.Group();
        lg.position.set(xOff, 0.215, 0);
        const thigh = new THREE.Mesh(limbCapsuleGeo, trouserDarkMat);
        thigh.position.set(0, -0.092, 0);
        thigh.castShadow = true;
        lg.add(thigh);

        const sole = new THREE.Mesh(shoeCapsuleGeo, shoeSoleMatShared);
        sole.position.set(0, -0.184, 0.026);
        sole.rotation.x = Math.PI / 2;
        sole.scale.set(1.12, 1.04, 0.36);
        lg.add(sole);

        const shoe = new THREE.Mesh(shoeCapsuleGeo, isPI ? shoeMatShared : jacketMat);
        shoe.position.set(0, -0.166, 0.022);
        shoe.rotation.x = Math.PI / 2;
        shoe.scale.set(1.04, 0.96, 0.56);
        shoe.castShadow = true;
        lg.add(shoe);

        const toe = new THREE.Mesh(earGeo, shoeSoleMatShared);
        toe.position.set(0, -0.168, 0.068);
        toe.scale.set(1.12, 0.74, 0.85);
        lg.add(toe);
        return lg;
      }
      const legL = makeLegGroup(-0.068);
      const legR = makeLegGroup(0.068);
      bodyPivot.add(legL, legR);

      const pelvis = new THREE.Mesh(pelvisGeo, trouserDarkMat);
      pelvis.position.set(0, 0.225, 0);
      pelvis.scale.set(1.02, 0.52, 0.82);
      bodyPivot.add(pelvis);

      const torso = new THREE.Mesh(torsoCoreGeo, jacketMat);
      torso.position.set(0, 0.34, 0);
      torso.scale.set(1.02, 0.98, 0.82);
      torso.castShadow = true;
      bodyPivot.add(torso);

      const coatBack = new THREE.Mesh(
        track(createRoundedBoxGeo(0.24, 0.24, 0.08, 0.025)),
        labCoatMatShared
      );
      coatBack.position.set(0, 0.33, -0.056);
      coatBack.castShadow = true;
      bodyPivot.add(coatBack);

      [-0.072, 0.072].forEach((cx) => {
        const coatPanel = new THREE.Mesh(
          track(createRoundedBoxGeo(0.088, 0.245, 0.14, 0.022)),
          labCoatMatShared
        );
        coatPanel.position.set(cx, 0.33, 0.022);
        coatPanel.castShadow = true;
        bodyPivot.add(coatPanel);
      });

      const shoulderDome = new THREE.Mesh(shoulderCapGeo, isPI ? jacketMat : labCoatMatShared);
      shoulderDome.position.set(0, 0.445, 0);
      shoulderDome.scale.set(1.08, 0.44, 0.88);
      bodyPivot.add(shoulderDome);

      const collar = new THREE.Mesh(cylUnitGeo, collarWhiteMat);
      collar.position.set(0, 0.47, 0.015);
      collar.scale.set(0.125, 0.04, 0.11);
      bodyPivot.add(collar);

      if (isPI) {
        const tie = new THREE.Mesh(
          track(createRoundedBoxGeo(0.042, 0.145, 0.02, 0.008)),
          track(new THREE.MeshStandardMaterial({ color: srgbColor(0x1d4ed8), roughness: 0.36 }))
        );
        tie.position.set(0, 0.362, 0.104);
        tie.rotation.x = 0.08;
        bodyPivot.add(tie);
      } else {
        const badge = new THREE.Mesh(
          track(createRoundedBoxGeo(0.052, 0.068, 0.014, 0.006)),
          track(
            new THREE.MeshStandardMaterial({
              color: srgbColor(isPlayer ? 0xf59e0b : 0x38bdf8),
              roughness: 0.28,
              metalness: 0.25
            })
          )
        );
        badge.position.set(0.048, 0.365, 0.105);
        badge.rotation.x = 0.08;
        bodyPivot.add(badge);
      }

      function makeArmGroup(xOff) {
        const ag = new THREE.Group();
        ag.position.set(xOff, 0.435, 0);
        const upperArm = new THREE.Mesh(
          track(createRoundedBoxGeo(0.072, 0.105, 0.072, 0.028)),
          isPI ? jacketMat : labCoatMatShared
        );
        upperArm.position.set(0, -0.045, 0);
        upperArm.castShadow = true;
        ag.add(upperArm);

        const forearmGrp = new THREE.Group();
        forearmGrp.position.set(0, -0.092, 0);
        forearmGrp.rotation.x = -0.34;
        const forearm = new THREE.Mesh(
          track(createRoundedBoxGeo(0.064, 0.088, 0.064, 0.026)),
          isPI ? jacketMat : labCoatMatShared
        );
        forearm.position.set(0, -0.038, 0);
        forearm.castShadow = true;
        forearmGrp.add(forearm);

        const cuff = new THREE.Mesh(cylUnitGeo, jacketMat);
        cuff.position.set(0, -0.076, 0);
        cuff.scale.set(0.036, 0.014, 0.036);
        forearmGrp.add(cuff);

        const hand = new THREE.Mesh(handSphereGeo, skinMatShared);
        hand.position.set(0, -0.102, 0);
        forearmGrp.add(hand);

        ag.add(forearmGrp);
        return ag;
      }
      const armL = makeArmGroup(-0.138);
      armL.rotation.z = 0.24;
      const armR = makeArmGroup(0.138);
      armR.rotation.z = -0.24;
      bodyPivot.add(armL, armR);

      const neck = new THREE.Mesh(neckGeo, skinMatShared);
      neck.position.set(0, 0.49, 0);
      bodyPivot.add(neck);

      let headTex;
      if (faceUrl) {
        headTex = loadImgTex(faceUrl);
      } else if (memberPhoto && window.DILabFaceCrop && typeof window.DILabFaceCrop.buildFaceTextureFromPhoto === "function") {
        headTex = makeEquirectFaceTex(hairHex || "#1e293b", isPI);
        window.DILabFaceCrop.buildFaceTextureFromPhoto(memberPhoto, headTex, THREE, track);
      } else {
        headTex = makeEquirectFaceTex(hairHex || "#1e293b", isPI);
      }
      const headMat = track(
        new THREE.MeshStandardMaterial({
          map: headTex,
          roughness: 0.62,
          metalness: 0.02,
          envMapIntensity: 0.22
        })
      );
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.715, 0);
      bodyPivot.add(headGroup);

      const head = new THREE.Mesh(headSphereGeo, headMat);
      head.position.set(0, 0, 0.012);
      head.rotation.y = -Math.PI / 2;
      head.scale.set(0.82, 0.89, 0.82);
      head.castShadow = true;
      headGroup.add(head);

      const hairCap = new THREE.Mesh(hairCrownGeo, hairMat);
      hairCap.position.set(0, 0.014, -0.022);
      hairCap.rotation.x = -0.38;
      hairCap.scale.set(0.84, 0.91, 0.84);
      headGroup.add(hairCap);

      if (isFemale) {
        const backHair = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 16, 12)), hairMat);
        backHair.position.set(0, -0.09, -0.092);
        backHair.scale.set(0.84, 1.12, 0.62);
        headGroup.add(backHair);
        [-0.192, 0.192].forEach((fx) => {
          const lock = new THREE.Mesh(track(createRoundedBoxGeo(0.054, 0.185, 0.078, 0.024)), hairMat);
          lock.position.set(fx, -0.055, -0.042);
          headGroup.add(lock);
        });
      }

      if (isPI) {
        const lensRimGeo = track(new THREE.TorusGeometry(0.046, 0.007, 8, 22));
        [-0.062, 0.062].forEach((gx) => {
          const rim = new THREE.Mesh(lensRimGeo, goldRimMatShared);
          rim.position.set(gx, 0.016, 0.228);
          headGroup.add(rim);
        });
        const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.007, 0.007)), goldRimMatShared);
        bridge.position.set(0, 0.020, 0.229);
        headGroup.add(bridge);
      }

      [-0.220, 0.220].forEach((ex) => {
        const ear = new THREE.Mesh(earGeo, skinMatShared);
        ear.position.set(ex, -0.018, 0.0);
        ear.scale.set(0.48, 0.86, 0.66);
        headGroup.add(ear);
      });

      const nameSprite = makeBillboardSprite(
        label,
        isPlayer ? "rgba(0, 90, 156, 0.92)" : isPI ? "rgba(15, 23, 42, 0.94)" : "rgba(6, 13, 28, 0.88)",
        isPI ? "#fde047" : "#f8fafc",
        isPI ? 30 : 26,
        30,
        isPI ? 0.52 : isPlayer ? 0.30 : 0.40,
        isPlayer
      );
      nameSprite.position.set(0, isPI ? 2.04 : 1.19 * sy, 0);
      root.add(nameSprite);

      if (scene) scene.add(root);
      return { root, bodyPivot, headGroup, legL, legR, armL, armR, nameSprite, sx, sy, sz };
    }

    return {
      makeEquirectFaceTex,
      headSphereGeo,
      shoeCapsuleGeo,
      handSphereGeo,
      shoeMatShared,
      skinMatShared,
      createAvatar3D
    };
  }

  function buildLabWorld(ctx) {
    const {
      THREE,
      scene,
      track,
      loadImgTex,
      getState,
      stations,
      npcs,
      assetVer,
      ROOM_W,
      ROOM_D,
      WALL_H,
      PARTITION_Z,
      gxToX,
      gyToZ
    } = ctx;

    // =========================================================================
    // 1. Cycles-Baked GI Corridor Floor + Natural PBR Wood, Metal & Skins
    // =========================================================================
    const floorGiTex = loadImgTex("assets/pg_floor_gi.webp?v=orb40");
    const woodWarmTex = loadImgTex("assets/pg_oak.jpg?v=orb27");
    const woodDarkTex = loadImgTex("assets/pg_walnut.jpg?v=orb27");

    const matOak = track(
      new THREE.MeshStandardMaterial({ map: woodWarmTex, roughness: 0.45, metalness: 0.04, envMapIntensity: 0.4 })
    );
    const matWalnut = track(
      new THREE.MeshStandardMaterial({ map: woodDarkTex, roughness: 0.40, metalness: 0.06, envMapIntensity: 0.45 })
    );
    const matDarkSteel = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0x1e293b), roughness: 0.32, metalness: 0.72, envMapIntensity: 0.8 })
    );
    const matBrushedSteel = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0x94a3b8), roughness: 0.25, metalness: 0.80, envMapIntensity: 0.85 })
    );
    const matAluminum = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xdbe3ec), roughness: 0.30, metalness: 0.62, envMapIntensity: 0.75 })
    );
    const matGoldBrass = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xeab308), roughness: 0.24, metalness: 0.86, envMapIntensity: 0.9 })
    );

    const planeUnitGeo = track(new THREE.PlaneGeometry(1, 1));
    const boxUnitGeo = track(new THREE.BoxGeometry(1, 1, 1));
    const cylUnitGeo = track(new THREE.CylinderGeometry(0.5, 0.5, 1, 24));
    const sphereUnitGeo = track(new THREE.SphereGeometry(0.5, 24, 18));

    const blobShadowTex = track(
      makeCanvasTex(128, 128, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
        g.addColorStop(0, "rgba(15, 32, 54, 0.22)");
        g.addColorStop(0.55, "rgba(15, 32, 54, 0.08)");
        g.addColorStop(1, "rgba(15, 32, 54, 0.0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      })
    );
    const shadowMat = track(
      new THREE.MeshBasicMaterial({ map: blobShadowTex, transparent: true, depthWrite: false })
    );

    function addFloorShadow(parent, x, z, sx, sz) {
      const m = new THREE.Mesh(planeUnitGeo, shadowMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.008, z);
      m.scale.set(sx, sz, 1);
      parent.add(m);
      return m;
    }

    // Photorealistic Clearcoat Architectural Terrazzo Floor
    const FloorMatCtor = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
    const floorMat = track(
      new FloorMatCtor({
        map: floorGiTex,
        roughness: 0.44,
        metalness: 0.06,
        clearcoat: 0.46,
        clearcoatRoughness: 0.24,
        envMapIntensity: 0.52
      })
    );
    const floorMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(ROOM_W, ROOM_D)), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // =========================================================================
    // 2. Architectural 3D Walls with Satin Plaster, Moldings & Auto-Cutaway
    // =========================================================================
    const wallGroups = [];

    function makeWallSkinTex(labelTop, subLabel) {
      return track(
        makeCanvasTex(1536, 320, (ctx, w, h) => {
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, "#f8fafc");
          g.addColorStop(0.55, "#f1f5f9");
          g.addColorStop(0.89, "#e5eaf1");
          g.addColorStop(0.895, "#cbd5e1");
          g.addColorStop(1, "#1e293b");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);

          // Top crown molding shadow line
          ctx.fillStyle = "rgba(15, 41, 66, 0.06)";
          ctx.fillRect(0, 0, w, 10);

          if (labelTop) {
            ctx.fillStyle = "#0f2942";
            ctx.beginPath();
            ctx.moveTo(460, 34);
            ctx.lineTo(482, 34);
            ctx.arc(482, 56, 22, -Math.PI / 2, Math.PI / 2);
            ctx.lineTo(460, 78);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = "#005a9c";
            ctx.beginPath();
            ctx.roundRect(512, 34, 10, 44, 5);
            ctx.fill();

            ctx.fillStyle = "#0f2942";
            ctx.font = "700 28px Inter, sans-serif";
            ctx.fillText(labelTop, 538, 58);
            ctx.fillStyle = "#64748b";
            ctx.font = "600 15px Inter, sans-serif";
            ctx.fillText(subLabel || "", 539, 80);
          }
        })
      );
    }

    function createFramedArt(tex, w, h) {
      const grp = new THREE.Group();
      const frameGeo = track(createRoundedBoxGeo(w + 0.10, h + 0.10, 0.05, 0.015));
      const frame = new THREE.Mesh(frameGeo, matDarkSteel);
      grp.add(frame);

      const matBoard = new THREE.Mesh(
        planeUnitGeo,
        track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }))
      );
      matBoard.position.z = 0.027;
      matBoard.scale.set(w + 0.02, h + 0.02, 1);
      grp.add(matBoard);

      const art = new THREE.Mesh(
        planeUnitGeo,
        track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.32, metalness: 0.05 }))
      );
      art.position.z = 0.031;
      art.scale.set(w - 0.06, h - 0.06, 1);
      grp.add(art);
      return grp;
    }

    // North End Wall (Innermost Sanctuary behind 06 PI Office)
    const northGroup = new THREE.Group();
    const northWall = new THREE.Mesh(
      track(new THREE.PlaneGeometry(ROOM_W, WALL_H)),
      track(
        new THREE.MeshStandardMaterial({
          map: makeWallSkinTex(
            "DATA INTELLIGENCE LAB",
            "Department of Nanoenergy Engineering · Pusan National University (Room 101)"
          ),
          roughness: 0.85,
          metalness: 0.02
        })
      )
    );
    northWall.position.set(0, WALL_H * 0.5, -ROOM_D * 0.5);
    northGroup.add(northWall);
    scene.add(northGroup);
    wallGroups.push({
      group: northGroup,
      center: new THREE.Vector3(0, 2.2, -ROOM_D * 0.5),
      normal: new THREE.Vector3(0, 0, 1)
    });

    const coverFiles = [
      "assets/publications_01.webp",
      "assets/publications_02.webp",
      "assets/publications_03.webp",
      "assets/publications_04.webp",
      "assets/publications_05.webp",
      "assets/publications_06.webp",
      "assets/publications_07.webp",
      "assets/publications_08.webp",
      "assets/publications_09.webp"
    ];

    // West Corridor Wall — Entrance Alumni Hall of Fame + Sunlit Campus Windows + Cover Art
    const westGroup = new THREE.Group();
    const westWall = new THREE.Mesh(
      track(new THREE.PlaneGeometry(ROOM_D, WALL_H)),
      track(new THREE.MeshStandardMaterial({ map: makeWallSkinTex("", ""), roughness: 0.85, metalness: 0.02 }))
    );
    westWall.rotation.y = Math.PI / 2;
    westWall.position.set(-ROOM_W * 0.5, WALL_H * 0.5, 0);
    westGroup.add(westWall);

    const windowSkin = track(
      makeCanvasTex(768, 320, (ctx, w, h) => {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, "#7dd3fc");
        sky.addColorStop(0.55, "#e0f2fe");
        sky.addColorStop(0.82, "#fef3c7");
        sky.addColorStop(1, "#bbf7d0");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#93c5fd";
        ctx.beginPath();
        ctx.moveTo(0, h * 0.74);
        ctx.quadraticCurveTo(w * 0.25, h * 0.44, w * 0.54, h * 0.68);
        ctx.quadraticCurveTo(w * 0.80, h * 0.48, w, h * 0.68);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.fill();
        ctx.fillStyle = "#86efac";
        ctx.beginPath();
        ctx.moveTo(0, h * 0.84);
        ctx.quadraticCurveTo(w * 0.4, h * 0.70, w, h * 0.82);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.fill();
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 12;
        ctx.strokeRect(6, 6, w - 12, h - 12);
        for (let k = 1; k <= 2; k++) {
          ctx.beginPath();
          ctx.moveTo((w * k) / 3, 0);
          ctx.lineTo((w * k) / 3, h);
          ctx.stroke();
        }
      })
    );

    const winGlassMat = track(
      new THREE.MeshStandardMaterial({
        map: windowSkin,
        emissiveMap: windowSkin,
        emissive: 0xffffff,
        emissiveIntensity: 0.35,
        roughness: 0.12,
        metalness: 0.1
      })
    );
    const winFrameGeo = track(createRoundedBoxGeo(3.30, 1.68, 0.06, 0.02));
    [9.8, -12.4].forEach((wz) => {
      const wf = new THREE.Mesh(winFrameGeo, matDarkSteel);
      wf.rotation.y = Math.PI / 2;
      wf.position.set(-ROOM_W * 0.5 + 0.03, 2.42, wz);
      westGroup.add(wf);
      const wg = new THREE.Mesh(planeUnitGeo, winGlassMat);
      wg.rotation.y = Math.PI / 2;
      wg.position.set(-ROOM_W * 0.5 + 0.065, 2.42, wz);
      wg.scale.set(3.18, 1.56, 1);
      westGroup.add(wg);

      // Subtle architectural golden sunlight shaft angled onto the terrazzo floor
      const shaftTex = track(
        makeCanvasTex(128, 256, (ctx, w, h) => {
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0.0, "rgba(255, 243, 214, 0.28)");
          g.addColorStop(0.65, "rgba(255, 243, 214, 0.09)");
          g.addColorStop(1.0, "rgba(255, 243, 214, 0.0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        })
      );
      const shaftMat = track(
        new THREE.MeshBasicMaterial({
          map: shaftTex,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide
        })
      );
      const shaftMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(3.0, 6.2)), shaftMat);
      shaftMesh.position.set(-ROOM_W * 0.5 + 2.4, 1.45, wz + 0.65);
      shaftMesh.rotation.order = "YXZ";
      shaftMesh.rotation.y = Math.PI / 2 - 0.18;
      shaftMesh.rotation.x = 0.68;
      westGroup.add(shaftMesh);
    });

    // Journal Covers 1..4 flanking the deep-corridor West window
    [-9.5, -10.4, -14.4, -15.3].forEach((wz, idx) => {
      const fr = createFramedArt(loadImgTex(coverFiles[idx]), 0.78, 1.06);
      fr.rotation.y = Math.PI / 2;
      fr.position.set(-ROOM_W * 0.5 + 0.04, 2.28, wz);
      westGroup.add(fr);
    });

    // Hall of Fame Header Banners inside the separated Starting Room (z = +14.2 to +24.0)
    const hofBannerTex = track(
      makeCanvasTex(1024, 128, (ctx, w, h) => {
        ctx.fillStyle = "#0f2942";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#eab308";
        ctx.lineWidth = 8;
        ctx.strokeRect(6, 6, w - 12, h - 12);
        ctx.fillStyle = "#fde047";
        ctx.font = "700 36px Inter, 'Noto Sans KR', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("ALUMNI HALL OF FAME", w * 0.5, 54);
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "600 20px Inter, 'Noto Sans KR', sans-serif";
        ctx.fillText("DI Lab Graduates in Academic Regalia · Click Any Graduate to Chat", w * 0.5, 94);
      })
    );
    const hofBannerMat = track(new THREE.MeshStandardMaterial({ map: hofBannerTex, roughness: 0.35, metalness: 0.25 }));
    const hofBannerW = new THREE.Mesh(planeUnitGeo, hofBannerMat);
    hofBannerW.rotation.y = Math.PI / 2;
    hofBannerW.position.set(-ROOM_W * 0.5 + 0.045, 3.82, 19.1);
    hofBannerW.scale.set(7.8, 0.58, 1);
    westGroup.add(hofBannerW);

    // Subtle architectural corridor bay pilasters along West Wall
    const pilasterGeo = track(createRoundedBoxGeo(0.24, WALL_H, 0.32, 0.02));
    const pilasterMat = track(new THREE.MeshStandardMaterial({ color: srgbColor(0xe2e8f0), roughness: 0.72, metalness: 0.06 }));
    const walnutSlatGeo = track(createRoundedBoxGeo(0.05, WALL_H - 0.25, 0.06, 0.01));
    const walnutSlatMat = track(new THREE.MeshStandardMaterial({ color: srgbColor(0x5c4033), roughness: 0.58, metalness: 0.04 }));
    [6.6, -0.5, -8.2, -16.8].forEach((pz) => {
      const pilW = new THREE.Mesh(pilasterGeo, pilasterMat);
      pilW.position.set(-ROOM_W * 0.5 + 0.12, WALL_H * 0.5, pz);
      westGroup.add(pilW);
      [-0.08, 0.0, 0.08].forEach((szOff) => {
        const slat = new THREE.Mesh(walnutSlatGeo, walnutSlatMat);
        slat.position.set(-ROOM_W * 0.5 + 0.25, WALL_H * 0.5, pz + szOff);
        westGroup.add(slat);
      });
    });

    scene.add(westGroup);
    wallGroups.push({
      group: westGroup,
      center: new THREE.Vector3(-ROOM_W * 0.5, 2.2, 0),
      normal: new THREE.Vector3(1, 0, 0)
    });

    // East Corridor Wall — Foyer HoF Banner (+19.1), Award Frame (+9.8), Whiteboard (+3.2), Pipeline (-4.2), Covers (-9.6..-15.2)
    const eastGroup = new THREE.Group();
    const eastWall = new THREE.Mesh(
      track(new THREE.PlaneGeometry(ROOM_D, WALL_H)),
      track(new THREE.MeshStandardMaterial({ map: makeWallSkinTex("", ""), roughness: 0.85, metalness: 0.02 }))
    );
    eastWall.rotation.y = -Math.PI / 2;
    eastWall.position.set(ROOM_W * 0.5, WALL_H * 0.5, 0);
    eastGroup.add(eastWall);

    const hofBannerE = new THREE.Mesh(planeUnitGeo, hofBannerMat);
    hofBannerE.rotation.y = -Math.PI / 2;
    hofBannerE.position.set(ROOM_W * 0.5 - 0.045, 3.82, 19.1);
    hofBannerE.scale.set(6.8, 0.56, 1);
    eastGroup.add(hofBannerE);

    const awardFrame = createFramedArt(loadImgTex("assets/news_08.webp"), 2.24, 1.52);
    awardFrame.rotation.y = -Math.PI / 2;
    awardFrame.position.set(ROOM_W * 0.5 - 0.04, 2.28, 9.8);
    eastGroup.add(awardFrame);

    const pipelineScreen = createFramedArt(loadImgTex(`assets/research_p1.webp?v=${assetVer || "orb72"}`), 2.62, 1.66);
    pipelineScreen.rotation.y = -Math.PI / 2;
    pipelineScreen.position.set(ROOM_W * 0.5 - 0.04, 2.32, -4.2);
    eastGroup.add(pipelineScreen);

    const wbTex = track(
      makeCanvasTex(640, 280, (ctx, w, h) => {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, w - 10, h - 10);
        ctx.fillStyle = "#0f2942";
        ctx.font = "700 22px Inter, sans-serif";
        ctx.fillText("First-Principles DFT + Universal MLIP Pipeline", 28, 46);
        ctx.fillStyle = "#005a9c";
        ctx.font = "italic 24px Georgia, serif";
        ctx.fillText("H_KS ψ_i(r) = ε_i ψ_i(r)   →   E_MLIP = Σ E_i({r_ij})", 28, 96);
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(45, 235);
        ctx.lineTo(175, 135);
        ctx.lineTo(305, 235);
        ctx.stroke();
        ctx.fillStyle = "#16a34a";
        ctx.beginPath();
        ctx.arc(175, 135, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#475569";
        ctx.font = "600 16px monospace";
        ctx.fillText("Co-N4 Spin State ΔG_OH*", 195, 144);
        ctx.fillText("sbatch run_slurm.sh", 345, 215);
      })
    );
    const wbFrame = createFramedArt(wbTex, 3.5, 1.54);
    wbFrame.rotation.y = -Math.PI / 2;
    wbFrame.position.set(ROOM_W * 0.5 - 0.04, 2.26, 3.2);
    eastGroup.add(wbFrame);

    // Journal Covers 5..9 along East Wall behind 05 LLM & Ontology (-9.6 to -15.2)
    [-9.6, -11.0, -12.4, -13.8, -15.2].forEach((ez, idx) => {
      const fr = createFramedArt(loadImgTex(coverFiles[4 + idx]), 0.92, 1.22);
      fr.rotation.y = -Math.PI / 2;
      fr.position.set(ROOM_W * 0.5 - 0.04, 2.26, ez);
      eastGroup.add(fr);
    });

    [6.6, -0.5, -8.2, -16.8].forEach((pz) => {
      const pilE = new THREE.Mesh(pilasterGeo, pilasterMat);
      pilE.position.set(ROOM_W * 0.5 - 0.12, WALL_H * 0.5, pz);
      eastGroup.add(pilE);
    });

    scene.add(eastGroup);
    wallGroups.push({
      group: eastGroup,
      center: new THREE.Vector3(ROOM_W * 0.5, 2.2, 0),
      normal: new THREE.Vector3(-1, 0, 0)
    });

    // South Back Wall of the Starting Foyer Room (z = +24.0)
    const southGroup = new THREE.Group();
    const southWall = new THREE.Mesh(
      track(new THREE.PlaneGeometry(ROOM_W, WALL_H)),
      track(
        new THREE.MeshStandardMaterial({
          map: makeWallSkinTex(
            "DI LAB · ALUMNI HALL OF FAME FOYER",
            "Samsung Industry-University Cooperation Building · Room 101 Antechamber"
          ),
          roughness: 0.85,
          metalness: 0.02
        })
      )
    );
    southWall.rotation.y = Math.PI;
    southWall.position.set(0, WALL_H * 0.5, ROOM_D * 0.5);
    southGroup.add(southWall);
    scene.add(southGroup);
    wallGroups.push({
      group: southGroup,
      center: new THREE.Vector3(0, 2.2, ROOM_D * 0.5),
      normal: new THREE.Vector3(0, 0, -1)
    });

    // =========================================================================
    // 2B. Interior Partition Wall (z = +14.2) + Hangar-Style Double Steel Sliding Lab Door!
    // =========================================================================
    const partitionGroup = new THREE.Group();
    const partWallMat = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xeef2f7), roughness: 0.80, metalness: 0.04, envMapIntensity: 0.35 })
    );
    const doorWhiteEnamelMat = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xf8fafc), roughness: 0.24, metalness: 0.16, envMapIntensity: 0.72 })
    );
    const doorFrameSilverMat = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xcbd5e1), roughness: 0.22, metalness: 0.86, envMapIntensity: 0.95 })
    );
    const doorGlassClearMat = track(
      new THREE.MeshStandardMaterial({
        color: srgbColor(0xdbeafe),
        transparent: true,
        opacity: 0.22,
        roughness: 0.06,
        metalness: 0.25,
        depthWrite: false
      })
    );

    // Solid Left & Right Partition Wall Wings + Top Soffit Header (leaving a 4.60m x 3.65m hangar portal opening!)
    const wingGeo = track(new THREE.BoxGeometry(4.90, WALL_H, 0.32));
    const wingL = new THREE.Mesh(wingGeo, partWallMat);
    wingL.position.set(-4.75, WALL_H * 0.5, PARTITION_Z);
    wingL.castShadow = true;
    wingL.receiveShadow = true;
    const wingR = new THREE.Mesh(wingGeo, partWallMat);
    wingR.position.set(4.75, WALL_H * 0.5, PARTITION_Z);
    wingR.castShadow = true;
    wingR.receiveShadow = true;
    const soffitMesh = new THREE.Mesh(track(new THREE.BoxGeometry(4.62, WALL_H - 3.65, 0.32)), partWallMat);
    soffitMesh.position.set(0, 3.65 + (WALL_H - 3.65) * 0.5, PARTITION_Z);
    partitionGroup.add(wingL, wingR, soffitMesh);

    // Architectural dark-steel baseboard trim along both partition wings
    const wingBaseGeo = track(new THREE.BoxGeometry(4.90, 0.18, 0.34));
    [-4.75, 4.75].forEach((wx) => {
      const wb = new THREE.Mesh(wingBaseGeo, matDarkSteel);
      wb.position.set(wx, 0.09, PARTITION_Z);
      partitionGroup.add(wb);
    });

    // Heavy Brushed Stainless-Steel Hangar Portal Jambs & Overhead Track Housing (matches reference image!)
    const jambGeo = track(createRoundedBoxGeo(0.44, 3.88, 0.42, 0.025));
    [-2.52, 2.52].forEach((jx) => {
      const jamb = new THREE.Mesh(jambGeo, doorFrameSilverMat);
      jamb.position.set(jx, 1.94, PARTITION_Z);
      jamb.castShadow = true;
      partitionGroup.add(jamb);
    });

    const headerRailBox = new THREE.Mesh(
      track(createRoundedBoxGeo(5.68, 0.52, 0.50, 0.03)),
      doorFrameSilverMat
    );
    headerRailBox.position.set(0, 3.94, PARTITION_Z);
    headerRailBox.castShadow = true;
    partitionGroup.add(headerRailBox);

    // Center Overhead Sensor / Digital LED Indicator Module on Track Header
    const sensorBezel = new THREE.Mesh(track(createRoundedBoxGeo(0.88, 0.22, 0.06, 0.015)), doorFrameSilverMat);
    sensorBezel.position.set(0, 3.94, PARTITION_Z + 0.26);
    const sensorRecess = new THREE.Mesh(
      track(createRoundedBoxGeo(0.74, 0.12, 0.04, 0.01)),
      track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.4 }))
    );
    sensorRecess.position.set(0, 3.94, PARTITION_Z + 0.28);
    const doorLedMat = track(
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.95, roughness: 0.2 })
    );
    const sensorLedBar = new THREE.Mesh(track(createRoundedBoxGeo(0.24, 0.065, 0.03, 0.008)), doorLedMat);
    sensorLedBar.position.set(0, 3.94, PARTITION_Z + 0.295);
    partitionGroup.add(sensorBezel, sensorRecess, sensorLedBar);

    // Right-Jamb Cleanroom Push-Button Control Panel (glowing red->green dome + dual interlocks + switch!)
    const ctrlBackplate = new THREE.Mesh(track(createRoundedBoxGeo(0.32, 0.72, 0.04, 0.012)), doorFrameSilverMat);
    ctrlBackplate.position.set(2.52, 1.58, PARTITION_Z + 0.22);
    partitionGroup.add(ctrlBackplate);

    const ctrlRim = new THREE.Mesh(cylUnitGeo, matDarkSteel);
    ctrlRim.rotation.x = Math.PI / 2;
    ctrlRim.position.set(2.52, 1.74, PARTITION_Z + 0.245);
    ctrlRim.scale.set(0.19, 0.03, 0.19);
    partitionGroup.add(ctrlRim);

    const doorDomeMat = track(
      new THREE.MeshStandardMaterial({ color: 0xfca5a5, emissive: 0xef4444, emissiveIntensity: 1.05, roughness: 0.15 })
    );
    const ctrlDomeBtn = new THREE.Mesh(sphereUnitGeo, doorDomeMat);
    ctrlDomeBtn.position.set(2.52, 1.74, PARTITION_Z + 0.26);
    ctrlDomeBtn.scale.set(0.16, 0.16, 0.10);
    partitionGroup.add(ctrlDomeBtn);

    [-0.065, 0.065].forEach((bx) => {
      const subBtn = new THREE.Mesh(cylUnitGeo, matDarkSteel);
      subBtn.rotation.x = Math.PI / 2;
      subBtn.position.set(2.52 + bx, 1.50, PARTITION_Z + 0.245);
      subBtn.scale.set(0.055, 0.025, 0.055);
      partitionGroup.add(subBtn);
    });
    const rockerPlate = new THREE.Mesh(track(createRoundedBoxGeo(0.15, 0.19, 0.03, 0.008)), doorWhiteEnamelMat);
    rockerPlate.position.set(2.52, 1.32, PARTITION_Z + 0.245);
    partitionGroup.add(rockerPlate);

    // Build Twin White-Surface Steel Hangar Sliding Leaves with Real See-Through Glass Windows!
    function buildHangarSlidingLeaf(sideSign) {
      // sideSign: -1 for Left leaf (x center -1.155), +1 for Right leaf (x center +1.155)
      const leaf = new THREE.Group();
      // Leaf total: width 2.31m (x: -1.155..+1.155), height 3.64m (y: 0..3.64), thickness 0.12m
      // Window cutout in leaf local coords: x in [-0.62, +0.62] (w=1.24), y in [1.54, 3.02] (h=1.48)
      const botPanel = new THREE.Mesh(track(createRoundedBoxGeo(2.31, 1.54, 0.12, 0.015)), doorWhiteEnamelMat);
      botPanel.position.set(0, 0.77, 0);
      botPanel.castShadow = true;
      botPanel.receiveShadow = true;

      const topPanel = new THREE.Mesh(track(createRoundedBoxGeo(2.31, 0.62, 0.12, 0.015)), doorWhiteEnamelMat);
      topPanel.position.set(0, 3.33, 0);
      topPanel.castShadow = true;

      const stileOuter = new THREE.Mesh(track(createRoundedBoxGeo(0.535, 1.50, 0.12, 0.012)), doorWhiteEnamelMat);
      stileOuter.position.set(-0.887, 2.28, 0);
      const stileInner = new THREE.Mesh(track(createRoundedBoxGeo(0.535, 1.50, 0.12, 0.012)), doorWhiteEnamelMat);
      stileInner.position.set(0.887, 2.28, 0);
      leaf.add(botPanel, topPanel, stileOuter, stileInner);

      // Brushed stainless window frame + dark cleanroom rubber gasket around the 1.24m x 1.48m viewport
      const wfHoriz = track(createRoundedBoxGeo(1.38, 0.075, 0.145, 0.01));
      const wfVert = track(createRoundedBoxGeo(0.075, 1.62, 0.145, 0.01));
      [1.505, 3.055].forEach((wy) => {
        const b = new THREE.Mesh(wfHoriz, doorFrameSilverMat);
        b.position.set(0, wy, 0);
        leaf.add(b);
      });
      [-0.655, 0.655].forEach((wx) => {
        const b = new THREE.Mesh(wfVert, doorFrameSilverMat);
        b.position.set(wx, 2.28, 0);
        leaf.add(b);
      });

      const gkHoriz = track(new THREE.BoxGeometry(1.24, 0.045, 0.135));
      const gkVert = track(new THREE.BoxGeometry(0.045, 1.48, 0.135));
      [1.555, 3.005].forEach((wy) => {
        const g = new THREE.Mesh(gkHoriz, matDarkSteel);
        g.position.set(0, wy, 0);
        leaf.add(g);
      });
      [-0.60, 0.60].forEach((wx) => {
        const g = new THREE.Mesh(gkVert, matDarkSteel);
        g.position.set(wx, 2.28, 0);
        leaf.add(g);
      });

      // Real Clear Tempered Glass Viewport!
      const glassPane = new THREE.Mesh(planeUnitGeo, doorGlassClearMat);
      glassPane.position.set(0, 2.28, 0.01);
      glassPane.scale.set(1.16, 1.41, 1);
      leaf.add(glassPane);

      // Bottom Brushed-Stainless Kickplate
      const kickPlate = new THREE.Mesh(track(createRoundedBoxGeo(2.29, 0.26, 0.135, 0.01)), doorFrameSilverMat);
      kickPlate.position.set(0, 0.14, 0);
      leaf.add(kickPlate);

      // Center Meeting Rubber Seal + Vertical Stainless D-Handle on both sides
      const seamX = -sideSign * 1.145;
      const seamSeal = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 3.64, 0.13)), matDarkSteel);
      seamSeal.position.set(seamX, 1.82, 0);
      leaf.add(seamSeal);

      const handleX = -sideSign * 0.98;
      [-0.085, 0.085].forEach((hz) => {
        const hBar = new THREE.Mesh(cylUnitGeo, doorFrameSilverMat);
        hBar.position.set(handleX, 1.42, hz);
        hBar.scale.set(0.032, 0.36, 0.032);
        leaf.add(hBar);
      });

      // Full-leaf raycast occluder (including glass window) so NPCs behind closed Hangar Door cannot be grabbed through the door!
      const leafBlocker = new THREE.Mesh(
        boxUnitGeo,
        track(new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }))
      );
      leafBlocker.position.set(0, 1.825, 0);
      leafBlocker.scale.set(2.34, 3.66, 0.22);
      leaf.add(leafBlocker);
      leaf.userData.blockerMesh = leafBlocker;

      leaf.position.set(sideSign * 1.155, 0, PARTITION_Z);
      return leaf;
    }

    const leftDoorLeaf = buildHangarSlidingLeaf(-1);
    const rightDoorLeaf = buildHangarSlidingLeaf(1);
    partitionGroup.add(leftDoorLeaf, rightDoorLeaf);
    const wallOccluderMeshes = [
      wingL,
      wingR,
      soffitMesh,
      leftDoorLeaf.userData.blockerMesh,
      rightDoorLeaf.userData.blockerMesh
    ];

    const doorPromptSprite = makeBillboardSprite(
      getState().lang === "ko" ? "문을 클릭해 연구실 입장" : "CLICK DOOR TO OPEN",
      "#0f2942",
      "#fde047",
      24,
      28,
      0.34,
      false
    );
    doorPromptSprite.position.set(0, 3.40, PARTITION_Z + 0.34);
    partitionGroup.add(doorPromptSprite);

    const doorHitBox = new THREE.Mesh(
      boxUnitGeo,
      track(new THREE.MeshBasicMaterial({ visible: false }))
    );
    doorHitBox.position.set(0.15, 2.05, PARTITION_Z);
    doorHitBox.scale.set(5.8, 4.1, 0.75);
    partitionGroup.add(doorHitBox);
    const doorHitMeshes = [doorHitBox];

    // Front Partition Wing HoF Banners flanking the Hangar Door (English only!)
    const hofWingBannerTex = track(
      makeCanvasTex(640, 96, (ctx, w, h) => {
        ctx.fillStyle = "#0f2942";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#eab308";
        ctx.lineWidth = 6;
        ctx.strokeRect(5, 5, w - 10, h - 10);
        ctx.fillStyle = "#fde047";
        ctx.font = "800 32px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("HALL OF FAME", w * 0.5, 59);
      })
    );
    const hofWingBannerMat = track(
      new THREE.MeshStandardMaterial({ map: hofWingBannerTex, roughness: 0.35, metalness: 0.25 })
    );
    [-4.98, 4.98].forEach((bx) => {
      const wb = new THREE.Mesh(planeUnitGeo, hofWingBannerMat);
      wb.position.set(bx, 3.56, PARTITION_Z + 0.17);
      wb.scale.set(3.45, 0.48, 1);
      partitionGroup.add(wb);
    });

    scene.add(partitionGroup);

    // Enclosed Architectural Ceiling + Linear LED Troffers (shown in 1st-person view for realistic corridor depth!)
    const ceilingGroup = new THREE.Group();
    const ceilingMesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(ROOM_W, ROOM_D)),
      track(new THREE.MeshStandardMaterial({ color: srgbColor(0xf1f5f9), roughness: 0.90, metalness: 0.02 }))
    );
    ceilingMesh.rotation.x = Math.PI / 2;
    ceilingMesh.position.set(0, WALL_H, 0);
    ceilingGroup.add(ceilingMesh);

    const ledBarGeo = track(createRoundedBoxGeo(3.8, 0.06, 0.42, 0.015));
    const ledBarMat = track(
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 0.85, roughness: 0.2 })
    );
    [21.0, 17.0, 10.5, 4.0, -2.5, -9.0, -15.5, -21.0].forEach((cz) => {
      const bar = new THREE.Mesh(ledBarGeo, ledBarMat);
      bar.position.set(0, WALL_H - 0.04, cz);
      ceilingGroup.add(bar);
    });
    ceilingGroup.visible = false;
    scene.add(ceilingGroup);

    // =========================================================================
    // 3. Beveled PBR Furniture, Glowing OLED Monitors, Ergonomic Chairs & Cobot Arm
    // =========================================================================
    function makeScreenSkin(title, lines, accentHex) {
      return track(
        makeCanvasTex(256, 160, (ctx, w, h) => {
          ctx.fillStyle = "#0b1120";
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = accentHex || "#0284c7";
          ctx.fillRect(0, 0, w, 25);
          ctx.fillStyle = "#ffffff";
          ctx.font = "700 13px Inter, sans-serif";
          ctx.fillText(title, 10, 17);
          ctx.font = "600 12px monospace";
          lines.forEach((ln, idx) => {
            ctx.fillStyle = idx % 2 === 0 ? "#e2e8f0" : "#7dd3fc";
            ctx.fillText(ln, 10, 48 + idx * 22);
          });
        })
      );
    }

    const kbGeo = track(createRoundedBoxGeo(0.36, 0.016, 0.13, 0.006));
    const mouseGeo = track(new THREE.SphereGeometry(0.032, 14, 10));

    function addMonitor(parent, x, y, z, rotY, w, h, screenTex) {
      const mGrp = new THREE.Group();
      mGrp.position.set(x, y, z);
      mGrp.rotation.y = rotY;

      const bezelGeo = track(createRoundedBoxGeo(w, h, 0.032, 0.014));
      const bezel = new THREE.Mesh(bezelGeo, matDarkSteel);
      bezel.position.y = h * 0.5 + 0.13;
      mGrp.add(bezel);

      const scrMat = track(
        new THREE.MeshStandardMaterial({
          map: screenTex,
          emissiveMap: screenTex,
          emissive: 0xffffff,
          emissiveIntensity: 0.42,
          roughness: 0.18,
          metalness: 0.1
        })
      );
      const scr = new THREE.Mesh(planeUnitGeo, scrMat);
      scr.position.set(0, h * 0.5 + 0.13, 0.018);
      scr.scale.set(w - 0.045, h - 0.045, 1);
      mGrp.add(scr);

      // Sleek aluminum VESA neck + flat circular base
      const neck = new THREE.Mesh(cylUnitGeo, matBrushedSteel);
      neck.position.set(0, 0.08, -0.02);
      neck.rotation.x = 0.15;
      neck.scale.set(0.045, 0.16, 0.045);
      mGrp.add(neck);

      const foot = new THREE.Mesh(cylUnitGeo, matAluminum);
      foot.position.set(0, 0.008, -0.01);
      foot.scale.set(0.20, 0.014, 0.16);
      mGrp.add(foot);

      // Wireless keyboard & ergonomic mouse in front of monitor
      const kb = new THREE.Mesh(kbGeo, matAluminum);
      kb.position.set(0, 0.01, 0.22);
      mGrp.add(kb);

      const ms = new THREE.Mesh(mouseGeo, matDarkSteel);
      ms.position.set(0.24, 0.01, 0.22);
      ms.scale.set(0.85, 0.45, 1.25);
      mGrp.add(ms);

      parent.add(mGrp);
    }

    const chairSeatGeo = track(createRoundedBoxGeo(0.48, 0.075, 0.46, 0.03));
    const chairBackGeo = track(createRoundedBoxGeo(0.45, 0.48, 0.065, 0.03));

    function addChair(parent, x, z, rotY, cushionHex) {
      const ch = new THREE.Group();
      ch.position.set(x, 0, z);
      ch.rotation.y = rotY || 0;

      const fabricMat = track(
        new THREE.MeshStandardMaterial({
          color: srgbColor(cushionHex || "#334155"),
          roughness: 0.82,
          metalness: 0.04,
          envMapIntensity: 0.25
        })
      );

      const seat = new THREE.Mesh(chairSeatGeo, fabricMat);
      seat.position.y = 0.45;
      ch.add(seat);

      const back = new THREE.Mesh(chairBackGeo, fabricMat);
      back.position.set(0, 0.74, -0.20);
      back.rotation.x = -0.08;
      ch.add(back);

      // Curved lumbar spine + armrests
      const spine = new THREE.Mesh(cylUnitGeo, matDarkSteel);
      spine.position.set(0, 0.58, -0.22);
      spine.scale.set(0.05, 0.30, 0.05);
      ch.add(spine);

      [-0.25, 0.25].forEach((ax) => {
        const armPost = new THREE.Mesh(cylUnitGeo, matDarkSteel);
        armPost.position.set(ax, 0.54, -0.04);
        armPost.scale.set(0.032, 0.18, 0.032);
        const armPad = new THREE.Mesh(track(createRoundedBoxGeo(0.06, 0.025, 0.22, 0.01)), matDarkSteel);
        armPad.position.set(ax, 0.63, -0.04);
        ch.add(armPost, armPad);
      });

      // Chrome gas lift + 5-star caster base!
      const stem = new THREE.Mesh(cylUnitGeo, matBrushedSteel);
      stem.position.y = 0.24;
      stem.scale.set(0.055, 0.36, 0.055);
      ch.add(stem);

      for (let k = 0; k < 5; k++) {
        const ang = (k * Math.PI * 2) / 5;
        const spoke = new THREE.Mesh(cylUnitGeo, matBrushedSteel);
        spoke.position.set(Math.sin(ang) * 0.14, 0.055, Math.cos(ang) * 0.14);
        spoke.rotation.z = Math.PI / 2;
        spoke.rotation.y = ang + Math.PI / 2;
        spoke.scale.set(0.03, 0.28, 0.03);
        const wheel = new THREE.Mesh(sphereUnitGeo, matDarkSteel);
        wheel.position.set(Math.sin(ang) * 0.26, 0.028, Math.cos(ang) * 0.26);
        wheel.scale.setScalar(0.055);
        ch.add(spoke, wheel);
      }

      parent.add(ch);
      return ch;
    }

    function addDesk(parent, x, z, w, d, useDarkWalnut, rotY) {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY || 0;

      const topGeo = track(createRoundedBoxGeo(w, 0.055, d, 0.022));
      // Planar UV mapping for realistic wood grain direction
      const posAttr = topGeo.attributes.position;
      const uvAttr = topGeo.attributes.uv;
      for (let i = 0; i < posAttr.count; i++) {
        uvAttr.setXY(i, posAttr.getX(i) / w + 0.5, posAttr.getZ(i) / d + 0.5);
      }
      uvAttr.needsUpdate = true;

      const top = new THREE.Mesh(topGeo, useDarkWalnut ? matWalnut : matOak);
      top.position.y = 0.74;
      top.receiveShadow = true;
      g.add(top);

      // Tubular steel frame + cylindrical legs + chrome feet
      const lx = w * 0.44;
      const lz = d * 0.39;
      [
        [-lx, -lz],
        [lx, -lz],
        [-lx, lz],
        [lx, lz]
      ].forEach(([px, pz]) => {
        const leg = new THREE.Mesh(cylUnitGeo, matDarkSteel);
        leg.position.set(px, 0.365, pz);
        leg.scale.set(0.058, 0.72, 0.058);
        const glide = new THREE.Mesh(cylUnitGeo, matBrushedSteel);
        glide.position.set(px, 0.012, pz);
        glide.scale.set(0.085, 0.024, 0.085);
        g.add(leg, glide);
      });

      const beam = new THREE.Mesh(cylUnitGeo, matDarkSteel);
      beam.position.set(0, 0.68, 0);
      beam.rotation.z = Math.PI / 2;
      beam.scale.set(0.045, w * 0.88, 0.045);
      g.add(beam);

      parent.add(g);
      return g;
    }

    function addPottedPlant(x, z, scaleFactor) {
      const s = scaleFactor || 1.0;
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      addFloorShadow(scene, x, z, 0.9 * s, 0.9 * s);

      // Ceramic tapered planter pot + dark soil
      const pot = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.26 * s, 0.19 * s, 0.44 * s, 24)),
        track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32, metalness: 0.08 }))
      );
      pot.position.y = 0.22 * s;
      g.add(pot);

      const soil = new THREE.Mesh(
        cylUnitGeo,
        track(new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.95 }))
      );
      soil.position.y = 0.43 * s;
      soil.scale.set(0.48 * s, 0.03, 0.48 * s);
      g.add(soil);

      const trunk = new THREE.Mesh(
        cylUnitGeo,
        track(new THREE.MeshStandardMaterial({ color: 0x6b442a, roughness: 0.85 }))
      );
      trunk.position.y = 0.62 * s;
      trunk.scale.set(0.065 * s, 0.46 * s, 0.065 * s);
      g.add(trunk);

      const leafMat1 = track(new THREE.MeshStandardMaterial({ color: srgbColor(0x15803d), roughness: 0.60, envMapIntensity: 0.3 }));
      const leafMat2 = track(new THREE.MeshStandardMaterial({ color: srgbColor(0x22c55e), roughness: 0.55, envMapIntensity: 0.3 }));
      [
        [0, 0.98, 0, 0.34, leafMat1],
        [0.17, 0.84, 0.13, 0.25, leafMat2],
        [-0.16, 0.86, -0.11, 0.26, leafMat2],
        [0.10, 1.12, -0.08, 0.22, leafMat2]
      ].forEach(([lx, ly, lz, rad, lm]) => {
        const canopy = new THREE.Mesh(sphereUnitGeo, lm);
        canopy.position.set(lx * s, ly * s, lz * s);
        canopy.scale.set(rad * 2 * s, rad * 1.65 * s, rad * 2 * s);
        g.add(canopy);
      });
      scene.add(g);
    }

    function addBookshelf(x, z, rotY) {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY || 0;

      const shelfTex = track(
        makeCanvasTex(256, 256, (ctx, w, h) => {
          ctx.fillStyle = "#3e2723";
          ctx.fillRect(0, 0, w, h);
          const colors = ["#0f2942", "#005a9c", "#b45309", "#047857", "#6d28d9", "#cbd5e1", "#dc2626"];
          for (let row = 0; row < 4; row++) {
            const sy = 10 + row * 62;
            ctx.fillStyle = "#1e1b18";
            ctx.fillRect(10, sy, w - 20, 50);
            let bx = 16;
            while (bx < w - 28) {
              const bw = 10 + ((bx * 7 + row * 13) % 10);
              ctx.fillStyle = colors[(bx + row) % colors.length];
              ctx.fillRect(bx, sy + 8, bw, 42);
              bx += bw + 3;
            }
          }
        })
      );

      const frame = new THREE.Mesh(track(createRoundedBoxGeo(1.68, 1.96, 0.42, 0.025)), matWalnut);
      frame.position.y = 0.98;
      g.add(frame);

      const booksPlane = new THREE.Mesh(
        planeUnitGeo,
        track(new THREE.MeshStandardMaterial({ map: shelfTex, roughness: 0.65 }))
      );
      booksPlane.position.set(0, 0.98, 0.215);
      booksPlane.scale.set(1.56, 1.84, 1);
      g.add(booksPlane);
      scene.add(g);
    }

    const texDos = loadImgTex(`assets/research_p4.webp?v=${assetVer || "orb72"}`);

    addBookshelf(-4.3, -23.55, 0.0);
    addBookshelf(4.3, -23.55, 0.0);
    addPottedPlant(-6.2, -23.0, 1.15);
    addPottedPlant(6.2, -23.0, 1.15);
    addPottedPlant(-3.06, 14.80, 0.90);
    addPottedPlant(3.06, 14.80, 0.90);
    addPottedPlant(-6.2, 23.0, 1.08);
    addPottedPlant(6.2, 23.0, 1.08);

    // --- Smooth Industrial 6-Axis Cobot Robotic Arm Station next to Chaeyun (Zone 02: gx=1.6 -> x=-4.4, gy=12.6 -> z=+5.2)! ---
    const roboStation = new THREE.Group();
    const roboX = -4.4;
    const roboZ = 5.2;
    roboStation.position.set(roboX, 0, roboZ);
    roboStation.rotation.y = Math.PI / 2;

    const roboPedGeo = track(createRoundedBoxGeo(1.08, 0.88, 0.92, 0.04));
    const roboPed = new THREE.Mesh(roboPedGeo, matDarkSteel);
    roboPed.position.y = 0.44;
    roboStation.add(roboPed);

    const roboScreenTex = makeScreenSkin("AUTO-SYNTH ARM", ["6-AXIS COBOT", "STATUS: RUNNING", "VIAL #04 READY"], "#0284c7");
    const roboDisp = new THREE.Mesh(
      planeUnitGeo,
      track(
        new THREE.MeshStandardMaterial({
          map: roboScreenTex,
          emissiveMap: roboScreenTex,
          emissive: 0xffffff,
          emissiveIntensity: 0.45,
          roughness: 0.2
        })
      )
    );
    roboDisp.position.set(0, 0.50, 0.465);
    roboDisp.scale.set(0.76, 0.46, 1);
    roboStation.add(roboDisp);

    const roboTopPlate = new THREE.Mesh(track(createRoundedBoxGeo(1.14, 0.05, 0.98, 0.02)), matAluminum);
    roboTopPlate.position.y = 0.90;
    roboStation.add(roboTopPlate);

    // Translucent glass vials in aluminum rack
    const vialTray = new THREE.Mesh(track(createRoundedBoxGeo(0.36, 0.06, 0.36, 0.015)), matBrushedSteel);
    vialTray.position.set(0.32, 0.95, 0.16);
    roboStation.add(vialTray);

    const vialCyanMat = track(
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.3, roughness: 0.12, metalness: 0.1 })
    );
    const vialGoldMat = track(
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.25, roughness: 0.12, metalness: 0.1 })
    );
    [
      [-0.08, -0.08, vialCyanMat],
      [0.08, -0.08, vialGoldMat],
      [-0.08, 0.08, vialGoldMat],
      [0.08, 0.08, vialCyanMat]
    ].forEach(([vx, vz, vMat]) => {
      const vial = new THREE.Mesh(cylUnitGeo, vMat);
      vial.position.set(0.32 + vx, 1.05, 0.16 + vz);
      vial.scale.set(0.062, 0.17, 0.062);
      roboStation.add(vial);
    });

    const cobotEnamelMat = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xf8fafc), roughness: 0.24, metalness: 0.22, envMapIntensity: 0.6 })
    );
    const cobotCapBlueMat = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0x0284c7), roughness: 0.28, metalness: 0.65, envMapIntensity: 0.7 })
    );
    const cobotAccentOrangeMat = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0xf97316), roughness: 0.28, metalness: 0.55, envMapIntensity: 0.7 })
    );

    const roboBaseFlange = new THREE.Mesh(cylUnitGeo, matBrushedSteel);
    roboBaseFlange.position.set(-0.18, 0.96, -0.06);
    roboBaseFlange.scale.set(0.38, 0.08, 0.38);
    roboStation.add(roboBaseFlange);

    const roboTurret = new THREE.Group();
    roboTurret.position.set(-0.18, 1.02, -0.06);
    roboStation.add(roboTurret);

    const turretCyl = new THREE.Mesh(cylUnitGeo, cobotEnamelMat);
    turretCyl.position.y = 0.12;
    turretCyl.scale.set(0.25, 0.24, 0.25);
    const turretCap = new THREE.Mesh(cylUnitGeo, cobotCapBlueMat);
    turretCap.position.y = 0.245;
    turretCap.scale.set(0.255, 0.04, 0.255);
    roboTurret.add(turretCyl, turretCap);

    const roboShoulder = new THREE.Group();
    roboShoulder.position.set(0, 0.22, 0);
    roboTurret.add(roboShoulder);

    const shoulderDrum = new THREE.Mesh(cylUnitGeo, cobotAccentOrangeMat);
    shoulderDrum.rotation.x = Math.PI / 2;
    shoulderDrum.scale.set(0.24, 0.28, 0.24);
    roboShoulder.add(shoulderDrum);

    // Cylindrical smooth tubular arm link!
    const lowerTube = new THREE.Mesh(cylUnitGeo, cobotEnamelMat);
    lowerTube.position.set(0, 0.40, 0);
    lowerTube.scale.set(0.145, 0.76, 0.145);
    lowerTube.castShadow = true;
    roboShoulder.add(lowerTube);

    const roboElbow = new THREE.Group();
    roboElbow.position.set(0, 0.78, 0);
    roboShoulder.add(roboElbow);

    const elbowDrum = new THREE.Mesh(cylUnitGeo, cobotCapBlueMat);
    elbowDrum.rotation.x = Math.PI / 2;
    elbowDrum.scale.set(0.21, 0.25, 0.21);
    roboElbow.add(elbowDrum);

    const upperTube = new THREE.Mesh(cylUnitGeo, cobotEnamelMat);
    upperTube.position.set(0.33, 0, 0);
    upperTube.rotation.z = Math.PI / 2;
    upperTube.scale.set(0.12, 0.66, 0.12);
    upperTube.castShadow = true;
    roboElbow.add(upperTube);

    const roboWrist = new THREE.Group();
    roboWrist.position.set(0.65, 0, 0);
    roboElbow.add(roboWrist);

    const wristDrum = new THREE.Mesh(cylUnitGeo, cobotAccentOrangeMat);
    wristDrum.scale.set(0.15, 0.14, 0.15);
    roboWrist.add(wristDrum);

    const gripBar = new THREE.Mesh(track(createRoundedBoxGeo(0.08, 0.05, 0.24, 0.015)), matDarkSteel);
    gripBar.position.set(0, -0.10, 0);
    roboWrist.add(gripBar);

    const clawGeo = track(createRoundedBoxGeo(0.038, 0.14, 0.032, 0.008));
    const clawL = new THREE.Mesh(clawGeo, matBrushedSteel);
    clawL.position.set(0, -0.19, -0.08);
    const clawR = new THREE.Mesh(clawGeo, matBrushedSteel);
    clawR.position.set(0, -0.19, 0.08);
    const heldVial = new THREE.Mesh(cylUnitGeo, vialCyanMat);
    heldVial.position.set(0, -0.21, 0);
    heldVial.scale.set(0.062, 0.18, 0.062);
    roboWrist.add(clawL, clawR, heldVial);

    scene.add(roboStation);

    // Fixed power-of-two 1024x128 CanvasTexture so WebGL texSubImage2D NEVER ghosts or overlaps old text!
    function makeBillboardSprite(text, bgHex, fgHex, fontSize, padX, worldHeight, alwaysOnTop) {
      const cv = document.createElement("canvas");
      cv.width = 768;
      cv.height = 96;
      const ctx = cv.getContext("2d");
      const baseFSize = Math.round((fontSize || 26) * 1.5);
      const px = Math.round((padX || 28) * 1.5);
      const worldH = worldHeight || 0.38;
      const tex = track(new THREE.CanvasTexture(cv));
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      const mat = track(
        new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.02,
          depthTest: !alwaysOnTop,
          depthWrite: false
        })
      );
      const sp = new THREE.Sprite(mat);
      sp.renderOrder = alwaysOnTop ? 10 : 7;
      const sx0 = (cv.width / cv.height) * worldH;
      sp.userData.baseSX = sx0;
      sp.userData.baseSY = worldH;
      sp.scale.set(sx0, worldH, 1);

      function setLabel(nextText) {
        ctx.clearRect(0, 0, cv.width, cv.height);
        let fSize = baseFSize;
        ctx.font = `800 ${fSize}px 'Noto Sans KR', Inter, sans-serif`;
        let tw = Math.ceil(ctx.measureText(nextText).width);
        if (tw > cv.width - px - 24) {
          fSize = Math.max(28, Math.floor(fSize * ((cv.width - px - 24) / tw)));
          ctx.font = `800 ${fSize}px 'Noto Sans KR', Inter, sans-serif`;
          tw = Math.ceil(ctx.measureText(nextText).width);
        }
        const pillW = Math.min(cv.width - 12, Math.max(100, tw + px));
        const pillH = Math.min(84, fSize + 30);
        const x0 = (cv.width - pillW) * 0.5;
        const y0 = (cv.height - pillH) * 0.5;

        ctx.fillStyle = bgHex || "rgba(6, 13, 28, 0.90)";
        ctx.beginPath();
        ctx.roundRect(x0, y0, pillW, pillH, 24);
        ctx.fill();
        ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.fillStyle = fgHex || "#f8fafc";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(nextText, cv.width * 0.5, cv.height * 0.5 + 2);
        tex.needsUpdate = true;
      }

      setLabel(text);
      sp.userData.setLabel = setLabel;
      return sp;
    }

    // =========================================================================
    // 3B. Build All 6 Research Experience Zones + PI Office + Ambient Lab Bays
    // =========================================================================
    const stationRings = {};
    const stationHitMeshes = [];
    const stationSigns = [];
    const holoOrbs = [];
    let sacSpinGrp = null;
    let kgGraphGrp = null;
    let limeLiquidMat = null;
    const limeIonMeshes = [];
    let hpcLedCtx = null;
    let hpcLedTex = null;

    // Ambient West Lounge Espresso Bar & Humantech Trophy across from Zone 01 (x=-4.6, z=+10.2)
    (function buildAmbientWestLounge() {
      const lx = -4.6;
      const lz = 10.2;
      const d = addDesk(scene, lx, lz, 2.20, 0.94, true, Math.PI / 2);
      const espBody = new THREE.Mesh(track(createRoundedBoxGeo(0.62, 0.48, 0.44, 0.03)), matBrushedSteel);
      espBody.position.set(-0.46, 1.00, -0.05);
      d.add(espBody);
      const espScrTex = makeScreenSkin("ESPRESSO BAR", ["9 BAR · 93°C", "COFFEE BOOST"], "#047857");
      const espScr = new THREE.Mesh(
        planeUnitGeo,
        track(new THREE.MeshStandardMaterial({ map: espScrTex, emissiveMap: espScrTex, emissive: 0xffffff, emissiveIntensity: 0.4 }))
      );
      espScr.position.set(-0.46, 1.04, 0.175);
      espScr.scale.set(0.52, 0.30, 1);
      d.add(espScr);

      const trBase = new THREE.Mesh(cylUnitGeo, matDarkSteel);
      trBase.position.set(0.50, 0.81, 0);
      trBase.scale.set(0.22, 0.08, 0.22);
      const trStem = new THREE.Mesh(cylUnitGeo, matGoldBrass);
      trStem.position.set(0.50, 0.92, 0);
      trStem.scale.set(0.06, 0.18, 0.06);
      const trCup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.05, 0.26, 24)), matGoldBrass);
      trCup.position.set(0.50, 1.10, 0);
      d.add(trBase, trStem, trCup);
    })();

    // Ambient West HPC Supercomputer Cluster Bay (x=-6.12, z=-10.0) behind Min Kyung, Yeongsik & Huiyeol
    (function buildAmbientWestHpcCluster() {
      const hpcZ = -10.0;
      const rackBaseCv = document.createElement("canvas");
      rackBaseCv.width = 256;
      rackBaseCv.height = 512;
      const baseCtx = rackBaseCv.getContext("2d");
      baseCtx.fillStyle = "#090d16";
      baseCtx.fillRect(0, 0, 256, 512);
      baseCtx.strokeStyle = "#334155";
      baseCtx.lineWidth = 8;
      baseCtx.strokeRect(4, 4, 248, 504);
      baseCtx.fillStyle = "#38bdf8";
      baseCtx.font = "700 17px monospace";
      baseCtx.fillText("PNU DI-LAB HPC", 36, 30);
      for (let row = 0; row < 10; row++) {
        const ry = 60 + row * 43;
        baseCtx.fillStyle = "#162032";
        baseCtx.fillRect(18, ry, 220, 33);
        baseCtx.fillStyle = "#020617";
        baseCtx.fillRect(26, ry + 7, 132, 19);
        if (row % 3 === 0) {
          baseCtx.fillStyle = "#f59e0b";
          baseCtx.fillRect(218, ry + 13, 10, 6);
        }
      }

      const ledCv = document.createElement("canvas");
      ledCv.width = 256;
      ledCv.height = 512;
      hpcLedCtx = ledCv.getContext("2d");
      hpcLedTex = track(new THREE.CanvasTexture(ledCv));
      if (THREE.sRGBEncoding) hpcLedTex.encoding = THREE.sRGBEncoding;

      function drawRackSkin(phase) {
        const c = hpcLedCtx;
        const activeJobs = getState().pgSlurmJobs || [];
        c.drawImage(rackBaseCv, 0, 0);
        c.fillStyle = "#4ade80";
        c.font = "700 13px monospace";
        c.fillText(`SLURM QUEUE: ${activeJobs.length} ACTIVE`, 32, 50);
        for (let row = 0; row < 10; row++) {
          const ry = 60 + row * 43;
          const on1 = Math.sin(phase * 4 + row * 1.3) > -0.2;
          const on2 = Math.cos(phase * 5.5 + row * 2.1) > 0;
          c.fillStyle = on1 ? "#22c55e" : "#14532d";
          c.beginPath();
          c.arc(182, ry + 16, 5.5, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = on2 ? "#38bdf8" : "#0c4a6e";
          c.beginPath();
          c.arc(204, ry + 16, 5.5, 0, Math.PI * 2);
          c.fill();
        }
        hpcLedTex.needsUpdate = true;
      }
      drawRackSkin(0);
      stationRings._drawRackSkin = drawRackSkin;

      const rackChassisGeo = track(createRoundedBoxGeo(1.64, 4.24, 1.68, 0.05));
      const rackFrontMat = track(
        new THREE.MeshStandardMaterial({
          map: hpcLedTex,
          emissiveMap: hpcLedTex,
          emissive: 0xffffff,
          emissiveIntensity: 0.72,
          roughness: 0.16,
          metalness: 0.75
        })
      );

      [-1.84, 0, 1.84].forEach((oz) => {
        const rGrp = new THREE.Group();
        rGrp.position.set(-6.12, 2.12, hpcZ + oz);
        rGrp.rotation.y = Math.PI / 2;
        rGrp.add(new THREE.Mesh(rackChassisGeo, matDarkSteel));
        const door = new THREE.Mesh(planeUnitGeo, rackFrontMat);
        door.position.set(0, 0, 0.845);
        door.scale.set(1.50, 4.06, 1);
        rGrp.add(door);
        const topVent = new THREE.Mesh(cylUnitGeo, matBrushedSteel);
        topVent.position.set(0, 2.13, 0);
        topVent.scale.set(0.75, 0.04, 0.75);
        rGrp.add(topVent);
        scene.add(rGrp);
      });
    })();

    stations.forEach((st) => {
      const sx = gxToX(st.gx);
      const sz = gyToZ(st.gy);
      const isKg = st.id === "kg";
      const ringGeo = track(new THREE.RingGeometry(isKg ? 1.85 : 1.32, isKg ? 2.08 : 1.50, 48));
      const ringMat = track(
        new THREE.MeshBasicMaterial({
          color: parseInt(st.accent.replace("#", ""), 16),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.30
        })
      );
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(sx, 0.014, sz);
      scene.add(ring);
      stationRings[st.id] = ring;

      const hitBox = new THREE.Mesh(
        boxUnitGeo,
        track(new THREE.MeshBasicMaterial({ visible: false }))
      );
      if (st.id === "hpc") {
        hitBox.position.set(sx - 0.9, 1.85, sz);
        hitBox.scale.set(4.6, 3.7, 5.2);
      } else {
        hitBox.position.set(sx, 1.15, sz);
        hitBox.scale.set(isKg ? 3.2 : 2.6, 2.3, isKg ? 4.2 : 2.6);
      }
      hitBox.userData.stationId = st.id;
      scene.add(hitBox);
      stationHitMeshes.push(hitBox);

      const initKo = getState().lang === "ko";
      const sign = makeBillboardSprite(
        initKo ? st.shortKo : st.shortEn,
        st.accent,
        "#ffffff",
        26,
        32,
        0.40,
        false
      );
      sign.position.set(sx, 2.75, sz);
      scene.add(sign);
      stationSigns.push({ sprite: sign, st });

      if (st.id === "pi") {
        const d = addDesk(scene, sx, sz - 0.25, 2.35, 1.05, true, 0);
        addMonitor(d, -0.46, 0.77, -0.18, 0.12, 0.72, 0.45, texDos);
        addMonitor(
          d,
          0.46,
          0.77,
          -0.18,
          -0.12,
          0.72,
          0.44,
          makeScreenSkin("PI · DI LAB @ PNU", ["94 SCI Publications", "2026 AI Co-Scientist #1", "Click Prof. Kang to Wake!"], "#0f2942")
        );
        addChair(d, 0, -0.76, 0, "#0f2942");
      } else if (st.id === "kg") {
        // 01 Knowledge Graph Collaborative Island Desk + Floating 3D Knowledge Graph Network!
        const d = addDesk(scene, sx + 0.15, sz, 3.40, 1.15, false, -Math.PI / 2);
        addMonitor(
          d,
          -0.95,
          0.77,
          -0.18,
          0.10,
          0.82,
          0.48,
          makeScreenSkin("Knowledge Graph Hub", ["Nodes: 12,480 Materials", "Edges: 38,910 Triples", "Li6.5P0.5Ge0.5S5Cl -> 14 mS/cm"], "#005a9c")
        );
        addMonitor(
          d,
          0.95,
          0.77,
          -0.18,
          -0.10,
          0.82,
          0.48,
          makeScreenSkin("Ontology JSON-LD", ['{ "subject": "Argyrodite",', '  "relation": "hasBarrier",', '  "object": "0.22 eV" }'], "#0284c7")
        );
        [-1.05, 0, 1.05].forEach((cx) => addChair(d, cx, -0.78, 0, "#005a9c"));

        kgGraphGrp = new THREE.Group();
        kgGraphGrp.position.set(sx + 0.10, 1.66, sz);
        const kgNodes = [
          [0, 0, 0, 0x0284c7, 0.13],
          [0.46, 0.22, 0.28, 0x22c55e, 0.09],
          [-0.44, 0.18, -0.30, 0xf59e0b, 0.09],
          [0.34, -0.20, -0.38, 0x6366f1, 0.085],
          [-0.38, -0.18, 0.36, 0xec4899, 0.085],
          [0.0, 0.36, -0.34, 0x38bdf8, 0.08],
          [0.0, -0.30, 0.42, 0x10b981, 0.08]
        ];
        const edgeMat = track(
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 })
        );
        kgNodes.forEach(([nx, ny, nz, col, rad], nIdx) => {
          const nm = new THREE.Mesh(
            sphereUnitGeo,
            track(
              new THREE.MeshStandardMaterial({
                color: col,
                emissive: col,
                emissiveIntensity: 0.55,
                roughness: 0.18,
                metalness: 0.25
              })
            )
          );
          nm.position.set(nx, ny, nz);
          nm.scale.setScalar(rad * 2);
          kgGraphGrp.add(nm);
          if (nIdx > 0) {
            const p0 = new THREE.Vector3(0, 0, 0);
            const p1 = new THREE.Vector3(nx, ny, nz);
            const dir = p1.clone().sub(p0);
            const len = dir.length();
            const link = new THREE.Mesh(cylUnitGeo, edgeMat);
            link.position.copy(p0).addScaledVector(dir, 0.5);
            link.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
            link.scale.set(0.018, len, 0.018);
            kgGraphGrp.add(link);
          }
        });
        scene.add(kgGraphGrp);
      } else if (st.id === "robot") {
        // 02 Robot Arm: roboStation is positioned right at (roboX=-4.4, roboZ=5.2) = (sx, sz)!
        addFloorShadow(scene, sx, sz, 1.5, 1.5);
      } else if (st.id === "aibat") {
        // 03 AI Battery Performance Prediction Workbench (Seongho Lee)
        const d = addDesk(scene, sx, sz, 2.50, 1.02, false, -Math.PI / 2);
        addMonitor(
          d,
          -0.54,
          0.77,
          -0.16,
          0.08,
          0.80,
          0.46,
          makeScreenSkin("AI Battery SoH ML", ["Model: Attention-GNN", "R² = 0.964 (RMSE 21 cyc)", "80% SoH: 1,440 Cycles"], "#b45309")
        );
        const cycGeo = track(createRoundedBoxGeo(0.78, 0.46, 0.46, 0.025));
        const cycler = new THREE.Mesh(cycGeo, matAluminum);
        cycler.position.set(0.56, 1.00, -0.12);
        d.add(cycler);
        const cycScrTex = makeScreenSkin("ARBIN 16-CH", ["CH1-8: NCM811 1C", "CH9-16: FAST-Si 4C"], "#0f2942");
        const cycScr = new THREE.Mesh(
          planeUnitGeo,
          track(
            new THREE.MeshStandardMaterial({
              map: cycScrTex,
              emissiveMap: cycScrTex,
              emissive: 0xffffff,
              emissiveIntensity: 0.4,
              roughness: 0.2
            })
          )
        );
        cycScr.position.set(0.56, 1.00, 0.115);
        cycScr.scale.set(0.70, 0.38, 1);
        d.add(cycScr);
        [-0.14, 0, 0.14].forEach((bx, bi) => {
          const cellCyl = new THREE.Mesh(
            cylUnitGeo,
            track(
              new THREE.MeshStandardMaterial({
                color: bi === 1 ? 0x22c55e : 0xf59e0b,
                metalness: 0.65,
                roughness: 0.22
              })
            )
          );
          cellCyl.position.set(0.10 + bx, 0.85, 0.24);
          cellCyl.scale.set(0.075, 0.16, 0.075);
          d.add(cellCyl);
        });
        addChair(d, -0.48, -0.72, 0, "#b45309");
      } else if (st.id === "lime") {
        // 04 Li-Metal Anode & Liquid Electrolyte Solvation Lab (Un Hwan Lee)
        const d = addDesk(scene, sx, sz, 2.45, 1.02, false, Math.PI / 2);
        addMonitor(
          d,
          -0.56,
          0.77,
          -0.16,
          0.10,
          0.78,
          0.46,
          makeScreenSkin("Li+ Solvation & SEI", ["Shell: Controlled CIP/AGG", "SEI: Inorganic LiF-rich", "CE: 99.58% (No Dendrite)"], "#0284c7")
        );
        // Glowing Transparent Liquid Electrolyte Reaction Vessel + Metallic Li Anode Foil!
        const cellBase = new THREE.Mesh(cylUnitGeo, matDarkSteel);
        cellBase.position.set(0.52, 0.79, 0.02);
        cellBase.scale.set(0.62, 0.06, 0.62);
        d.add(cellBase);

        const liFoil = new THREE.Mesh(
          cylUnitGeo,
          track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.12 }))
        );
        liFoil.position.set(0.52, 0.84, 0.02);
        liFoil.scale.set(0.48, 0.035, 0.48);
        d.add(liFoil);

        limeLiquidMat = track(
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0284c7,
            emissiveIntensity: 0.38,
            transparent: true,
            opacity: 0.48,
            roughness: 0.08,
            metalness: 0.1,
            depthWrite: false
          })
        );
        const vessel = new THREE.Mesh(cylUnitGeo, limeLiquidMat);
        vessel.position.set(0.52, 1.18, 0.02);
        vessel.scale.set(0.52, 0.66, 0.52);
        d.add(vessel);

        const capTop = new THREE.Mesh(cylUnitGeo, matBrushedSteel);
        capTop.position.set(0.52, 1.53, 0.02);
        capTop.scale.set(0.56, 0.05, 0.56);
        d.add(capTop);

        for (let k = 0; k < 7; k++) {
          const ion = new THREE.Mesh(
            sphereUnitGeo,
            track(
              new THREE.MeshStandardMaterial({
                color: k % 2 === 0 ? 0xfef08a : 0x4ade80,
                emissive: k % 2 === 0 ? 0xeab308 : 0x16a34a,
                emissiveIntensity: 0.7
              })
            )
          );
          ion.scale.setScalar(0.065);
          d.add(ion);
          limeIonMeshes.push({ mesh: ion, idx: k });
        }
        addChair(d, -0.50, -0.72, 0, "#0284c7");
      } else if (st.id === "lmo") {
        // 05 LMO (Monoclinic Li2MnO3) True 3D Volumetric Crystal Lattice Hologram (Mu Geun Son)
        const pedBase = new THREE.Mesh(track(new THREE.CylinderGeometry(1.04, 1.12, 0.12, 36)), matBrushedSteel);
        pedBase.position.set(sx, 0.06, sz);
        scene.add(pedBase);
        const pedBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.92, 1.00, 0.74, 36)), matDarkSteel);
        pedBody.position.set(sx, 0.47, sz);
        scene.add(pedBody);
        const glowLens = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.84, 0.84, 0.05, 36)),
          track(new THREE.MeshStandardMaterial({ color: 0xf5d0fe, emissive: 0x9b148e, emissiveIntensity: 0.78, roughness: 0.12 }))
        );
        glowLens.position.set(sx, 0.86, sz);
        scene.add(glowLens);

        const lmoLight = new THREE.PointLight(0xa21caf, 0.88, 5.5);
        lmoLight.position.set(sx, 1.65, sz);
        scene.add(lmoLight);

        const holoCard = new THREE.Group();
        holoCard.position.set(sx, 1.60, sz);
        const octGeo = track(new THREE.OctahedronGeometry(0.21, 0));
        const mnOctMat = track(
          new THREE.MeshPhysicalMaterial({
            color: 0x9b148e,
            emissive: 0x6b0f60,
            emissiveIntensity: 0.48,
            roughness: 0.18,
            metalness: 0.25,
            clearcoat: 0.7,
            transparent: true,
            opacity: 0.88
          })
        );
        const oxMat = track(
          new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0x9f1239, emissiveIntensity: 0.35, roughness: 0.25 })
        );
        const oxGeo = track(new THREE.SphereGeometry(0.052, 14, 12));
        const latticeOffsets = [
          [-0.28, -0.18, -0.14],
          [0.0, -0.18, 0.16],
          [0.28, -0.18, -0.14],
          [-0.18, 0.20, 0.14],
          [0.18, 0.20, -0.14]
        ];
        latticeOffsets.forEach(([ox, oy, oz]) => {
          const oct = new THREE.Mesh(octGeo, mnOctMat);
          oct.position.set(ox, oy, oz);
          oct.rotation.set(0.32, 0.55, 0.18);
          holoCard.add(oct);
          [
            [ox + 0.18, oy, oz],
            [ox - 0.18, oy, oz],
            [ox, oy + 0.18, oz]
          ].forEach(([rx, ry, rz]) => {
            const oxSphere = new THREE.Mesh(oxGeo, oxMat);
            oxSphere.position.set(rx, ry, rz);
            holoCard.add(oxSphere);
          });
        });
        const holoRing = new THREE.Mesh(
          track(new THREE.TorusGeometry(0.62, 0.014, 10, 48)),
          track(new THREE.MeshBasicMaterial({ color: 0xc026d3, transparent: true, opacity: 0.65 }))
        );
        holoRing.rotation.x = Math.PI / 2;
        holoRing.position.y = -0.34;
        holoCard.add(holoRing);
        scene.add(holoCard);
        stationRings._holoCard = holoCard;

        const orbGeo = track(new THREE.SphereGeometry(0.075, 18, 14));
        const orbMat = track(
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.72, roughness: 0.15 })
        );
        for (let k = 0; k < 6; k++) {
          const om = new THREE.Mesh(orbGeo, orbMat);
          scene.add(om);
          holoOrbs.push({ mesh: om, cx: sx, cz: sz, idx: k });
        }
      } else if (st.id === "sac") {
        // 06 SAC (Co-N4 / Mn-N4 Single-Atom Catalyst) True 3D Volumetric Coordination Complex Hologram
        const pedBase = new THREE.Mesh(track(new THREE.CylinderGeometry(1.04, 1.12, 0.12, 36)), matBrushedSteel);
        pedBase.position.set(sx, 0.06, sz);
        scene.add(pedBase);
        const pedBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.92, 1.00, 0.74, 36)), matDarkSteel);
        pedBody.position.set(sx, 0.47, sz);
        scene.add(pedBody);
        const glowLens = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.84, 0.84, 0.05, 36)),
          track(new THREE.MeshStandardMaterial({ color: 0xddd6fe, emissive: 0x7c3aed, emissiveIntensity: 0.78, roughness: 0.12 }))
        );
        glowLens.position.set(sx, 0.86, sz);
        scene.add(glowLens);

        const sacLight = new THREE.PointLight(0x8b5cf6, 0.85, 5.5);
        sacLight.position.set(sx, 1.65, sz);
        scene.add(sacLight);

        sacSpinGrp = new THREE.Group();
        sacSpinGrp.position.set(sx, 1.58, sz);

        const coMat = track(
          new THREE.MeshPhysicalMaterial({ color: 0xa78bfa, emissive: 0x7c3aed, emissiveIntensity: 0.65, roughness: 0.15, metalness: 0.45, clearcoat: 0.8 })
        );
        const nMat = track(new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.55, roughness: 0.2 }));
        const cMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.3 }));
        const bondMat = track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.35 }));

        const sheetGrp = new THREE.Group();
        sheetGrp.rotation.x = 0.48;
        const coAtom = new THREE.Mesh(track(new THREE.SphereGeometry(0.145, 24, 18)), coMat);
        sheetGrp.add(coAtom);

        const nGeo = track(new THREE.SphereGeometry(0.088, 18, 14));
        const bondGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 0.30, 8));
        [0, 1, 2, 3].forEach((ni) => {
          const ang = (ni * Math.PI) / 2 + Math.PI / 4;
          const nx = Math.cos(ang) * 0.30;
          const nz = Math.sin(ang) * 0.30;
          const na = new THREE.Mesh(nGeo, nMat);
          na.position.set(nx, 0, nz);
          sheetGrp.add(na);
          const b = new THREE.Mesh(bondGeo, bondMat);
          b.position.set(nx * 0.5, 0, nz * 0.5);
          b.rotation.z = Math.PI / 2;
          b.rotation.y = -ang;
          sheetGrp.add(b);
        });

        const cGeo = track(new THREE.SphereGeometry(0.058, 14, 10));
        for (let ci = 0; ci < 12; ci++) {
          const ang = (ci * Math.PI * 2) / 12;
          const rad = ci % 2 === 0 ? 0.54 : 0.62;
          const ca = new THREE.Mesh(cGeo, cMat);
          ca.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
          sheetGrp.add(ca);
        }
        sacSpinGrp.add(sheetGrp);

        const spinRingGeo = track(new THREE.TorusGeometry(0.76, 0.020, 12, 48));
        const spinRingMat1 = track(new THREE.MeshBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.78 }));
        const spinRingMat2 = track(new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.68 }));
        const sr1 = new THREE.Mesh(spinRingGeo, spinRingMat1);
        sr1.rotation.x = Math.PI / 3;
        const sr2 = new THREE.Mesh(spinRingGeo, spinRingMat2);
        sr2.rotation.y = Math.PI / 3;
        sacSpinGrp.add(sr1, sr2);
        sacSpinGrp.userData.sr1 = sr1;
        sacSpinGrp.userData.sr2 = sr2;
        scene.add(sacSpinGrp);
      } else if (st.id === "hpc") {
        // 07 HPC Cluster Operator Console Desk in front of the 3 West Supercomputer Racks
        const d = addDesk(scene, sx, sz, 2.20, 0.96, false, Math.PI / 2);
        addMonitor(
          d,
          -0.52,
          0.77,
          -0.16,
          0.10,
          0.78,
          0.46,
          makeScreenSkin("SLURM sbatch Queue", ["$ sbatch run_slurm.sh", "Nodes: EPYC-64 / A100x4", "Util: 98.4% · Online"], "#0369a1")
        );
        addMonitor(
          d,
          0.52,
          0.77,
          -0.16,
          -0.10,
          0.78,
          0.46,
          makeScreenSkin("HPC Cluster Telemetry", ["VASP 6.4 · KANG-D3", "MACE / SevenNet GPU", "Click to Submit Job!"], "#0284c7")
        );
        addChair(d, 0, -0.74, 0, "#0369a1");
      }
    });

    // =========================================================================
    // 4. Natural, Smooth, Organic 3D Human Characters + Real Blended Head UVs!
    // =========================================================================
    const stemGeo = track(new THREE.CylinderGeometry(0.015, 0.022, 0.30, 12));
    const leafGeo = track(new THREE.SphereGeometry(0.09, 14, 10));
    const petalGeo = track(new THREE.SphereGeometry(0.048, 12, 10));
    const flowerCenterGeo = track(new THREE.SphereGeometry(0.052, 14, 12));
    const stemGreenMat = track(new THREE.MeshStandardMaterial({ color: srgbColor(0x16a34a), roughness: 0.5, envMapIntensity: 0.3 }));
    const leafGreenMat = track(new THREE.MeshStandardMaterial({ color: srgbColor(0x22c55e), roughness: 0.42, envMapIntensity: 0.3 }));
    const petalWhiteMat = track(new THREE.MeshStandardMaterial({ color: srgbColor(0xffffff), roughness: 0.35, envMapIntensity: 0.4 }));
    const flowerGoldMat = track(new THREE.MeshStandardMaterial({ color: srgbColor(0xfacc15), roughness: 0.35, envMapIntensity: 0.4 }));
    const budPinkMat = track(new THREE.MeshStandardMaterial({ color: srgbColor(0xf472b6), roughness: 0.4, envMapIntensity: 0.35 }));

    function createPikminSprout(role) {
      const grp = new THREE.Group();
      grp.position.set(0, 1.025, 0);

      const stem = new THREE.Mesh(stemGeo, stemGreenMat);
      stem.position.set(0, 0.14, -0.01);
      stem.rotation.x = -0.18;
      grp.add(stem);

      if (role === "PI") {
        const flw = new THREE.Group();
        flw.position.set(0, 0.30, -0.04);
        flw.scale.setScalar(1.22);
        const ctr = new THREE.Mesh(flowerCenterGeo, flowerGoldMat);
        ctr.scale.set(1, 0.55, 1);
        flw.add(ctr);
        for (let p = 0; p < 5; p++) {
          const ang = (p * Math.PI * 2) / 5;
          const pet = new THREE.Mesh(petalGeo, petalWhiteMat);
          pet.position.set(Math.cos(ang) * 0.075, 0, Math.sin(ang) * 0.075);
          pet.scale.set(1.15, 0.38, 0.85);
          pet.rotation.y = -ang;
          flw.add(pet);
        }
        grp.add(flw);
      } else if (role === "Ph.D." || role === "Lab Head") {
        const bud = new THREE.Mesh(leafGeo, budPinkMat);
        bud.position.set(0, 0.30, -0.04);
        bud.scale.set(0.92, 1.12, 0.92);
        grp.add(bud);
      } else {
        const lf = new THREE.Mesh(leafGeo, leafGreenMat);
        lf.position.set(0.065, 0.29, -0.04);
        lf.rotation.z = -0.55;
        lf.scale.set(1.55, 0.26, 0.78);
        grp.add(lf);
      }

      grp.visible = false;
      return grp;
    }

    // Fixed power-of-two 1024x128 CanvasTexture so speech bubbles NEVER ghost or stack previous lines!
    function createDynamicBubble(initialText, worldHeightOverride) {
      const cv = document.createElement("canvas");
      cv.width = 768;
      cv.height = 96;
      const ctx = cv.getContext("2d");
      const tex = track(new THREE.CanvasTexture(cv));
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      const mat = track(
        new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.02,
          depthTest: true,
          depthWrite: false
        })
      );
      const sp = new THREE.Sprite(mat);
      sp.renderOrder = 9;
      const worldH = (worldHeightOverride || 0.42) * 0.72;
      const sx0 = (cv.width / cv.height) * worldH;
      sp.userData.baseSX = sx0;
      sp.userData.baseSY = worldH;
      sp.scale.set(sx0, worldH, 1);

      function updateText(txt, accentBorder) {
        ctx.clearRect(0, 0, cv.width, cv.height);
        let fSize = 32;
        ctx.font = `800 ${fSize}px 'Noto Sans KR', Inter, sans-serif`;
        let measured = Math.ceil(ctx.measureText(txt).width);
        if (measured > cv.width - 68) {
          fSize = Math.max(20, Math.floor(fSize * ((cv.width - 68) / measured)));
          ctx.font = `800 ${fSize}px 'Noto Sans KR', Inter, sans-serif`;
          measured = Math.ceil(ctx.measureText(txt).width);
        }
        const pillW = Math.min(cv.width - 12, Math.max(168, measured + 58));
        const pillH = 82;
        const x0 = (cv.width - pillW) * 0.5;
        const y0 = (cv.height - pillH) * 0.5;

        ctx.fillStyle = "rgba(6, 13, 28, 0.92)";
        ctx.beginPath();
        ctx.roundRect(x0, y0, pillW, pillH, 20);
        ctx.fill();
        ctx.strokeStyle = accentBorder || "#38bdf8";
        ctx.lineWidth = 3.8;
        ctx.stroke();
        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(txt, cv.width * 0.5, cv.height * 0.5 + 2);
        tex.needsUpdate = true;
      }

      updateText(initialText, "#0284c7");
      return { sprite: sp, updateText };
    }

    const {
      makeEquirectFaceTex,
      headSphereGeo,
      shoeCapsuleGeo,
      handSphereGeo,
      shoeMatShared,
      skinMatShared,
      createAvatar3D
    } = createAvatarFactory({
      scene,
      track,
      planeUnitGeo,
      cylUnitGeo,
      addFloorShadow,
      loadImgTex,
      makeBillboardSprite
    });

    function formatNpcLabel(n, ko) {
      return ko && n.nameKo ? n.nameKo : n.name;
    }

    const npcHitMeshes = [];
    const initLangKo = getState().lang === "ko";
    const npcObjs = npcs.map((n, idx) => {
      const isPI = n.role === "PI";
      const sx = isPI ? 1.64 : 1.5;
      const sy = isPI ? 1.68 : 1.5;
      const sz = isPI ? 1.64 : 1.5;
      const av = createAvatar3D({
        shirtHex: n.color,
        hairHex: "#1e293b",
        label: formatNpcLabel(n, initLangKo),
        isPI,
        isPlayer: false,
        scaleX: sx,
        scaleY: sy,
        scaleZ: sz,
        faceUrl: n.face || "",
        memberPhoto: n.memberPhoto || ""
      });
      const wx = gxToX(n.gx);
      const wz = gyToZ(n.gy);
      av.root.position.set(wx, 0, wz);
      const baseYaw = isPI ? -0.15 : wx < 0 ? 0.92 : -0.92;
      av.bodyPivot.rotation.y = baseYaw;

      const clampPatrolZ = (zVal) => Math.max(-14.5, Math.min(12.2, zVal));
      const patrolPoints = isPI
        ? []
        : [
            { x: wx, z: wz },
            { x: wx > 0 ? 1.65 : -1.65, z: clampPatrolZ(wz) },
            { x: wx > 0 ? 1.55 : -1.55, z: clampPatrolZ(wz + (idx % 2 === 0 ? -5.0 : 5.0)) },
            { x: wx > 0 ? 0.85 : -0.85, z: clampPatrolZ(wz + (idx % 2 === 0 ? -2.2 : 2.2)) }
          ];

      const sprout = createPikminSprout(n.role);
      av.bodyPivot.add(sprout);

      const hitMesh = new THREE.Mesh(
        boxUnitGeo,
        track(new THREE.MeshBasicMaterial({ visible: false }))
      );
      hitMesh.position.set(0, 0.62 * sy, 0);
      hitMesh.scale.set(0.74 * sx, 1.28 * sy, 0.74 * sz);
      hitMesh.userData.npcIdx = idx;
      av.root.add(hitMesh);
      npcHitMeshes.push(hitMesh);

      const initLines = initLangKo && n.quotesKo ? n.quotesKo : n.quotes;
      const dynBubble = createDynamicBubble(initLines[0], isPI ? 0.54 : 0.44);
      dynBubble.sprite.position.set(0, isPI ? 2.68 : 1.68 * sy, 0);
      dynBubble.sprite.visible = false;
      av.root.add(dynBubble.sprite);

      return {
        av,
        sxScale: sx,
        syScale: sy,
        sprout,
        sproutScale: 0,
        data: n,
        wx,
        wz,
        wy: 0,
        homeX: wx,
        homeZ: wz,
        baseYaw,
        motionStyle: idx % 4,
        motionSeed: idx * 1.73,
        patrolPoints,
        patrolIdx: idx % 4,
        patrolPause: 0.6 + (idx % 5) * 0.55,
        summonTarget: null,
        summonTimer: 0,
        bubble: dynBubble.sprite,
        setBubble: dynBubble.updateText,
        bubbleTimer: 0,
        idx,
        mode: "idle",
        arcT: 0,
        arcDur: 0.42,
        sx: wx,
        sy: 0,
        sz: wz,
        tx: wx,
        tz: wz,
        peakH: 1.8,
        walkPhase: idx * 1.3
      };
    });

    // =========================================================================
    // 4B. Smooth Sculpted Wall-Mounted ALUMNI HALL OF FAME (학위복 & 학위모)
    // =========================================================================
    const ALUMNI_HOF = [
      {
        nameKo: "양예원",
        nameEn: "Yewon Yang",
        deg: "M.S.",
        orgKo: "LG이노텍",
        orgEn: "LG Innotek",
        quotesKo: [
          "LG이노텍에서 응원합니다! 후배님들 화이팅!",
          "석사 논문 쓸 때 VASP 데이터 백업 꼭 미리 해두세요~!",
          "벽에 걸려있으니 연구실이 한눈에 다 보이네요 ㅎㅎ"
        ],
        quotesEn: [
          "Cheering for DI Lab from LG Innotek! Fighting!",
          "Back up your DFT runs early before thesis season!",
          "Great view of Room 101 from up here on the wall!"
        ]
      },
      {
        nameKo: "박선혜",
        nameEn: "Seonhye Park",
        deg: "M.S.",
        orgKo: "석사 졸업",
        orgEn: "M.S. Alumni",
        quotesKo: [
          "석사 디펜스 모두 무사 통과 기원합니다!",
          "교수님 피드백 꼼꼼히 챙기면 좋은 논문 꼭 나와요!",
          "학위복 입고 명예의 전당에 걸려있으니 뿌듯하네요"
        ],
        quotesEn: [
          "Wishing everyone a smooth thesis defense!",
          "Prof. Kang's feedback always leads to great papers!",
          "Proud to hang in the DI Lab Hall of Fame!"
        ]
      },
      {
        nameKo: "이진석",
        nameEn: "Jin Seok Lee",
        deg: "B.S.",
        orgKo: "SK온",
        orgEn: "SK On",
        quotesKo: [
          "SK온 배터리 현업에서도 DI Lab 경험이 최고 자산입니다!",
          "양극재·고체전해질 팀 후배님들 언제나 화이팅!",
          "졸업생 명예의 전당이라니 영광입니다 ㅎㅎ"
        ],
        quotesEn: [
          "DI Lab battery training shines every day at SK On!",
          "Keep pushing solid-state & cathode research!",
          "Honored to be mounted on the Hall of Fame wall!"
        ]
      },
      {
        nameKo: "김호성",
        nameEn: "Hoseong Kim",
        deg: "B.S.",
        orgKo: "LG에너지솔루션",
        orgEn: "LG Energy Sol.",
        quotesKo: [
          "LG에너지솔루션에서 잘 지내고 있습니다!",
          "차세대 이차전지 전산모사 화이팅하세요!",
          "부산 내려갈 때 맛있는 거 사들고 놀러 갈게요!"
        ],
        quotesEn: [
          "Doing great at LG Energy Solution!",
          "Rooting for the next-gen battery modeling team!",
          "I'll bring coffee & treats next time I visit PNU!"
        ]
      },
      {
        nameKo: "윤경준",
        nameEn: "Kyungjun Yoon",
        deg: "B.S.",
        orgKo: "삼성SDI",
        orgEn: "Samsung SDI",
        quotesKo: [
          "삼성SDI에서도 학부연구생 때 배운 기초가 큰 힘이 돼요!",
          "휴먼테크 대상 소식 들었어요! 역시 우리 랩 최고!",
          "학위모 황금 수술 흔들리는 거 멋지죠?"
        ],
        quotesEn: [
          "What I learned in DI Lab helps every day at Samsung SDI!",
          "Heard about the Grand Prize—so proud of DI Lab!",
          "Check out my mortarboard cap & golden tassel!"
        ]
      },
      {
        nameKo: "권나경",
        nameEn: "Nagyeong Kwon",
        deg: "B.S.",
        orgKo: "SK하이닉스",
        orgEn: "SK hynix",
        quotesKo: [
          "SK하이닉스에서 인사드려요! 건강 챙기며 연구하세요",
          "데이터 기반 소재 설계 역량은 반도체에서도 인기 만점!",
          "명예의 전당 자리 전망이 아주 명당인데요?"
        ],
        quotesEn: [
          "Hello from SK hynix! Stay healthy & happy coding!",
          "Materials informatics skills are huge in semiconductors too!",
          "Best seat in the house right on the Hall of Fame!"
        ]
      },
      {
        nameKo: "김수연",
        nameEn: "Suyeon Kim",
        deg: "B.S.",
        orgKo: "KTL",
        orgEn: "KTL",
        quotesKo: [
          "한국산업기술시험원(KTL)에서 DI Lab 응원합니다!",
          "신뢰성 검증도 탄탄한 기초 데이터에서 시작해요!",
          "후배님들 졸업할 때 옆자리 비워둘게요~!"
        ],
        quotesEn: [
          "Cheering for DI Lab from KTL!",
          "Reliable data is the heart of every engineering test!",
          "Saving a spot on the wall for future graduates!"
        ]
      }
    ];

    function makePlaqueSkin(nameKo, deg, orgKo) {
      return track(
        makeCanvasTex(256, 384, (ctx, w, h) => {
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, "#172554");
          g.addColorStop(1, "#0f172a");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = "#eab308";
          ctx.lineWidth = 8;
          ctx.strokeRect(8, 8, w - 16, h - 16);
          ctx.strokeStyle = "rgba(253, 224, 71, 0.45)";
          ctx.lineWidth = 2;
          ctx.strokeRect(18, 18, w - 36, h - 36);
          ctx.fillStyle = "#fef08a";
          ctx.beginPath();
          ctx.roundRect(22, h - 86, w - 44, 60, 8);
          ctx.fill();
          ctx.fillStyle = "#0f172a";
          ctx.textAlign = "center";
          ctx.font = "700 22px Inter, 'Noto Sans KR', sans-serif";
          ctx.fillText(`${nameKo} (${deg})`, w * 0.5, h - 59);
          ctx.fillStyle = "#334155";
          ctx.font = "700 17px Inter, 'Noto Sans KR', sans-serif";
          ctx.fillText(orgKo, w * 0.5, h - 35);
        })
      );
    }

    const gownVelvetMat = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0x0f172a), roughness: 0.80, metalness: 0.05, envMapIntensity: 0.25 })
    );
    const stoleBlueMat = track(
      new THREE.MeshStandardMaterial({ color: srgbColor(0x0284c7), roughness: 0.40, metalness: 0.25, envMapIntensity: 0.4 })
    );
    const scrollWhiteMat = track(
      new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.5 })
    );
    const ribbonRedMat = track(
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
    );
    const plaqueFrameGeo = track(createRoundedBoxGeo(1.18, 2.18, 0.06, 0.02));
    const gownConeGeo = track(new THREE.CylinderGeometry(0.112, 0.175, 0.40, 24));
    const bellSleeveGeo = track(new THREE.CylinderGeometry(0.042, 0.082, 0.22, 16));
    const mortarBoardGeo = track(createRoundedBoxGeo(0.64, 0.032, 0.64, 0.01));

    const alumniHitMeshes = [];
    const FOYER_SLOTS = [
      { x: -5.80, z: PARTITION_Z + 0.17, rotY: 0, wall: partitionGroup, wx: -5.80, wz: PARTITION_Z + 0.45 },
      { x: -4.16, z: PARTITION_Z + 0.17, rotY: 0, wall: partitionGroup, wx: -4.16, wz: PARTITION_Z + 0.45 },
      { x: 4.16, z: PARTITION_Z + 0.17, rotY: 0, wall: partitionGroup, wx: 4.16, wz: PARTITION_Z + 0.45 },
      { x: 5.80, z: PARTITION_Z + 0.17, rotY: 0, wall: partitionGroup, wx: 5.80, wz: PARTITION_Z + 0.45 },
      { x: -ROOM_W * 0.5 + 0.05, z: 16.3, rotY: Math.PI / 2, wall: westGroup, wx: -ROOM_W * 0.5 + 0.25, wz: 16.3 },
      { x: -ROOM_W * 0.5 + 0.05, z: 18.2, rotY: Math.PI / 2, wall: westGroup, wx: -ROOM_W * 0.5 + 0.25, wz: 18.2 },
      { x: ROOM_W * 0.5 - 0.05, z: 16.8, rotY: -Math.PI / 2, wall: eastGroup, wx: ROOM_W * 0.5 - 0.25, wz: 16.8 }
    ];
    const alumniObjs = ALUMNI_HOF.map((al, idx) => {
      const slot = FOYER_SLOTS[idx];
      const mountGrp = new THREE.Group();
      mountGrp.position.set(slot.x, 2.04, slot.z);
      mountGrp.rotation.y = slot.rotY;

      const plaqueFrame = new THREE.Mesh(plaqueFrameGeo, matWalnut);
      mountGrp.add(plaqueFrame);

      const plaqueTexKo = makePlaqueSkin(al.nameKo, al.deg === "M.S." ? "석사" : "학사", al.orgKo);
      const plaqueTexEn = makePlaqueSkin(al.nameEn, al.deg, al.orgEn);
      const plaqueMat = track(
        new THREE.MeshStandardMaterial({
          map: initLangKo ? plaqueTexKo : plaqueTexEn,
          roughness: 0.38,
          metalness: 0.18
        })
      );
      const plaqueFront = new THREE.Mesh(planeUnitGeo, plaqueMat);
      plaqueFront.position.z = 0.032;
      plaqueFront.scale.set(1.10, 2.10, 1);
      mountGrp.add(plaqueFront);

      const hook = new THREE.Mesh(cylUnitGeo, matGoldBrass);
      hook.position.set(0, 1.12, 0.035);
      hook.rotation.x = Math.PI / 2;
      hook.scale.set(0.12, 0.08, 0.12);
      mountGrp.add(hook);

      // Cute SD 3D Graduate Figure Hung on the Plaque in Mini Gown & Big Mortarboard!
      const figPivot = new THREE.Group();
      figPivot.position.set(0, -0.26, 0.19);
      figPivot.scale.setScalar(1.10);
      mountGrp.add(figPivot);

      [-0.065, 0.065].forEach((lx) => {
        const shoe = new THREE.Mesh(shoeCapsuleGeo, shoeMatShared);
        shoe.position.set(lx, 0.04, 0.025);
        shoe.rotation.x = Math.PI / 2;
        shoe.scale.set(0.95, 0.9, 0.7);
        figPivot.add(shoe);
      });

      const gownBody = new THREE.Mesh(gownConeGeo, gownVelvetMat);
      gownBody.position.set(0, 0.26, 0);
      gownBody.scale.set(1.06, 1.0, 0.80);
      figPivot.add(gownBody);

      // Miniature 3D Satin Academic V-Stole!
      const isMS = al.deg === "M.S.";
      [-1, 1].forEach((side) => {
        const stoleBand = new THREE.Mesh(
          track(createRoundedBoxGeo(0.048, 0.22, 0.02, 0.008)),
          isMS ? matGoldBrass : stoleBlueMat
        );
        stoleBand.position.set(side * 0.052, 0.36, 0.108);
        stoleBand.rotation.z = side * 0.18;
        stoleBand.rotation.x = 0.08;
        figPivot.add(stoleBand);
      });

      const armL = new THREE.Group();
      armL.position.set(-0.14, 0.42, 0.02);
      armL.rotation.z = 0.30;
      const slvL = new THREE.Mesh(bellSleeveGeo, gownVelvetMat);
      slvL.position.y = -0.10;
      const hndL = new THREE.Mesh(handSphereGeo, skinMatShared);
      hndL.position.y = -0.22;
      armL.add(slvL, hndL);
      figPivot.add(armL);

      const scrollGrp = new THREE.Group();
      scrollGrp.position.set(-0.23, 0.20, 0.12);
      scrollGrp.rotation.z = 0.55;
      const scrollCyl = new THREE.Mesh(cylUnitGeo, scrollWhiteMat);
      scrollCyl.scale.set(0.052, 0.24, 0.052);
      const scrollBand = new THREE.Mesh(cylUnitGeo, ribbonRedMat);
      scrollBand.scale.set(0.060, 0.04, 0.060);
      scrollGrp.add(scrollCyl, scrollBand);
      figPivot.add(scrollGrp);

      const armR = new THREE.Group();
      armR.position.set(0.14, 0.42, 0.02);
      armR.rotation.z = -0.30;
      const slvR = new THREE.Mesh(bellSleeveGeo, gownVelvetMat);
      slvR.position.y = -0.10;
      const hndR = new THREE.Mesh(handSphereGeo, skinMatShared);
      hndR.position.y = -0.22;
      armR.add(slvR, hndR);
      figPivot.add(armR);

      // Big Cute SD Graduate Head + Oversized 3D Mortarboard Cap + Gold Tassel!
      const gradHeadMat = track(
        new THREE.MeshStandardMaterial({
          map: makeEquirectFaceTex("#1e293b", idx % 3 === 1),
          roughness: 0.68,
          envMapIntensity: 0.20
        })
      );
      const head = new THREE.Mesh(headSphereGeo, gradHeadMat);
      head.position.set(0, 0.69, 0.015);
      head.rotation.y = -Math.PI / 2;
      head.scale.set(1.02, 0.98, 0.96);
      figPivot.add(head);

      const capSkull = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.245, 0.230, 0.09, 28)),
        gownVelvetMat
      );
      capSkull.position.set(0, 0.91, 0.01);
      figPivot.add(capSkull);

      const capBoard = new THREE.Mesh(mortarBoardGeo, gownVelvetMat);
      capBoard.position.set(0, 0.97, 0.02);
      capBoard.rotation.y = Math.PI / 4;
      capBoard.rotation.x = 0.08;
      figPivot.add(capBoard);

      const capBtn = new THREE.Mesh(cylUnitGeo, matGoldBrass);
      capBtn.position.set(0, 0.995, 0.02);
      capBtn.scale.set(0.06, 0.022, 0.06);
      figPivot.add(capBtn);

      const tasselPivot = new THREE.Group();
      tasselPivot.position.set(0.28, 0.96, 0.09);
      const tasselCord = new THREE.Mesh(cylUnitGeo, matGoldBrass);
      tasselCord.position.set(0, -0.12, 0);
      tasselCord.scale.set(0.024, 0.24, 0.024);
      const tasselFringe = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.016, 0.036, 0.085, 12)),
        matGoldBrass
      );
      tasselFringe.position.set(0, -0.23, 0);
      tasselPivot.add(tasselCord, tasselFringe);
      figPivot.add(tasselPivot);

      const alumBubble = createDynamicBubble(
        initLangKo ? al.quotesKo[0] : al.quotesEn[0],
        0.50
      );
      alumBubble.sprite.material.depthTest = false;
      alumBubble.sprite.renderOrder = 15;
      alumBubble.sprite.position.set(0, 1.18, 0.48);
      alumBubble.sprite.visible = false;
      mountGrp.add(alumBubble.sprite);

      const alumHit = new THREE.Mesh(
        boxUnitGeo,
        track(new THREE.MeshBasicMaterial({ visible: false }))
      );
      alumHit.position.set(0, 0.0, 0.18);
      alumHit.scale.set(1.22, 2.20, 0.45);
      alumHit.userData.alumIdx = idx;
      mountGrp.add(alumHit);
      alumniHitMeshes.push(alumHit);

      const parentWallGroup = slot.wall;
      alumHit.userData.parentWallGroup = parentWallGroup;
      parentWallGroup.add(mountGrp);

      return {
        data: al,
        plaqueMat,
        plaqueTexKo,
        plaqueTexEn,
        figPivot,
        armR,
        tasselPivot,
        bubble: alumBubble.sprite,
        setBubble: alumBubble.updateText,
        bubbleTimer: 0,
        wiggleTimer: 0,
        quoteCursor: 0,
        worldX: slot.wx,
        worldZ: slot.wz
      };
    });


    const playerAv = createAvatar3D({
      shirtHex: "#005a9c",
      hairHex: "#0f2942",
      label: "me",
      isPI: false,
      isPlayer: true,
      scaleX: 1.5,
      scaleY: 1.5,
      scaleZ: 1.5
    });

    const playerRingMat = track(
      new THREE.MeshBasicMaterial({ color: 0x005a9c, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
    );
    const playerRing = new THREE.Mesh(track(new THREE.RingGeometry(0.50, 0.64, 36)), playerRingMat);
    playerRing.rotation.x = -Math.PI / 2;
    playerRing.position.y = 0.015;
    playerAv.root.add(playerRing);

    const targetRing = new THREE.Mesh(
      track(new THREE.RingGeometry(0.26, 0.36, 28)),
      track(new THREE.MeshBasicMaterial({ color: 0x0284c7, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }))
    );
    targetRing.rotation.x = -Math.PI / 2;
    targetRing.position.y = 0.018;
    targetRing.visible = false;
    scene.add(targetRing);

    const pikminAimRing = new THREE.Mesh(
      track(new THREE.RingGeometry(0.34, 0.48, 32)),
      track(new THREE.MeshBasicMaterial({ color: 0x16a34a, side: THREE.DoubleSide, transparent: true, opacity: 0.88 }))
    );
    pikminAimRing.rotation.x = -Math.PI / 2;
    pikminAimRing.position.y = 0.022;
    pikminAimRing.visible = false;
    scene.add(pikminAimRing);

    const whistleRingMat = track(
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.0 })
    );
    const whistleRing = new THREE.Mesh(track(new THREE.RingGeometry(0.88, 1.0, 44)), whistleRingMat);
    whistleRing.rotation.x = -Math.PI / 2;
    whistleRing.position.y = 0.024;
    whistleRing.visible = false;
    scene.add(whistleRing);

    return {
      // Shared helpers & constructors for extending/reusing objects dynamically
      addFloorShadow,
      createFramedArt,
      makeWallSkinTex,
      makeScreenSkin,
      makeBillboardSprite,
      createDynamicBubble,
      makeEquirectFaceTex,
      addDesk,
      addChair,
      addMonitor,
      addPottedPlant,
      addBookshelf,
      createAvatar3D,
      createPikminSprout,
      formatNpcLabel,
      // Live scene groups & interactive handles
      floorMesh,
      wallGroups,
      wallOccluderMeshes,
      ceilingGroup,
      leftDoorLeaf,
      rightDoorLeaf,
      doorLedMat,
      doorDomeMat,
      doorPromptSprite,
      doorHitMeshes,
      roboTurret,
      roboShoulder,
      roboElbow,
      roboWrist,
      clawL,
      clawR,
      stationRings,
      stationHitMeshes,
      stationSigns,
      holoOrbs,
      sacSpinGrp,
      kgGraphGrp,
      limeLiquidMat,
      limeIonMeshes,
      npcObjs,
      npcHitMeshes,
      alumniObjs,
      alumniHitMeshes,
      playerAv,
      playerRingMat,
      targetRing,
      pikminAimRing,
      whistleRing,
      whistleRingMat,
      ALUMNI_HOF
    };
  }

  window.DILabMetaLabObjects = {
    makeCanvasTex,
    srgbColor,
    createRoundedBoxGeo,
    createAvatarFactory,
    buildLabWorld
  };
})();
