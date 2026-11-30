// Realistic PBR + Blender-Baked GI + Smooth Organic 3D Playground for Data Intelligence Lab (Room 101 @ PNU)
// Combines Cycles-baked Global Illumination floor lightmap, PMREM studio reflections, soft directional shadows,
// beveled ergonomic furniture, and smooth capsule/ovoid 3D characters at 60 FPS.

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

  window.initDILabPlayground3D = function initDILabPlayground3D(opts) {
    const { canvas, getState, stations, npcs, onSelectStation, onExploreZone } = opts;
    if (!canvas || typeof THREE === "undefined") return () => {};

    const isTouchDevice =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 900px), (pointer: coarse)").matches;

    // Zero-byte procedural Web Audio synthesizer for game-feel sound effects
    const SoundFX = (() => {
      let ctx = null;
      function getCtx() {
        if (getState().pgMuted) return null;
        if (!ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          try {
            ctx = new AC();
          } catch (_) {
            return null;
          }
        }
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        return ctx;
      }
      function tone(freq0, freq1, dur, type, vol) {
        const c = getCtx();
        if (!c) return;
        const now = c.currentTime;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = type || "sine";
        osc.frequency.setValueAtTime(freq0, now);
        if (freq1 && freq1 !== freq0) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq1), now + dur);
        }
        gain.gain.setValueAtTime(vol || 0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      }
      return {
        doorOpen: () => {
          tone(140, 260, 0.24, "triangle", 0.08);
          setTimeout(() => tone(392, 523, 0.16, "sine", 0.05), 110);
        },
        pickUp: () => tone(360, 680, 0.11, "sine", 0.06),
        throwWhoosh: () => tone(520, 210, 0.16, "triangle", 0.06),
        whistle: () => {
          tone(780, 1040, 0.11, "sine", 0.06);
          setTimeout(() => tone(980, 1320, 0.14, "sine", 0.055), 95);
        },
        discover: () => {
          tone(523, 659, 0.11, "sine", 0.055);
          setTimeout(() => tone(659, 784, 0.16, "sine", 0.055), 90);
        },
        wakePrompt: () => tone(330, 440, 0.18, "triangle", 0.05),
        wakeSuccess: () => {
          tone(392, 523, 0.18, "sine", 0.06);
          setTimeout(() => tone(523, 784, 0.28, "sine", 0.06), 120);
        }
      };
    })();

    const disposables = [];
    const track = (obj) => {
      if (obj) disposables.push(obj);
      return obj;
    };

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.35 : 1.75));
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
    if (THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.96;
    }
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0xe6edf5, 1);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xe6edf5, 52, 112);

    // Build smooth Equirectangular Studio & Sky PMREM Environment Map for crisp PBR clearcoat reflections
    let envRT = null;
    if (THREE.PMREMGenerator && THREE.EquirectangularReflectionMapping) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader?.();
      const envCv = document.createElement("canvas");
      envCv.width = 512;
      envCv.height = 256;
      const ectx = envCv.getContext("2d");
      const grad = ectx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, "#f8fafc");
      grad.addColorStop(0.32, "#e0f2fe");
      grad.addColorStop(0.50, "#fff7ed");
      grad.addColorStop(0.56, "#cbd5e1");
      grad.addColorStop(1.0, "#475569");
      ectx.fillStyle = grad;
      ectx.fillRect(0, 0, 512, 256);
      // Warm skylight softbox + cool studio highlight blobs
      const rgWarm = ectx.createRadialGradient(130, 88, 12, 130, 88, 95);
      rgWarm.addColorStop(0, "rgba(255, 243, 214, 0.95)");
      rgWarm.addColorStop(1, "rgba(255, 243, 214, 0)");
      ectx.fillStyle = rgWarm;
      ectx.fillRect(0, 0, 512, 256);
      const rgCool = ectx.createRadialGradient(380, 96, 10, 380, 96, 95);
      rgCool.addColorStop(0, "rgba(186, 230, 253, 0.9)");
      rgCool.addColorStop(1, "rgba(186, 230, 253, 0)");
      ectx.fillStyle = rgCool;
      ectx.fillRect(0, 0, 512, 256);
      const eqTex = new THREE.CanvasTexture(envCv);
      eqTex.mapping = THREE.EquirectangularReflectionMapping;
      if (THREE.sRGBEncoding) eqTex.encoding = THREE.sRGBEncoding;
      envRT = pmrem.fromEquirectangular(eqTex);
      scene.environment = envRT.texture;
      eqTex.dispose();
      pmrem.dispose();
    }

    // Natural Architectural 3-Point Lighting + Player-Tracking Crisp Shadows across 48m Corridor
    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.56);
    hemiLight.position.set(0, 14, 0);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff7e6, 0.86);
    sunLight.position.set(-10, 22, 10);
    sunLight.castShadow = true;
    const shadowRes = isTouchDevice ? 1024 : 2048;
    sunLight.shadow.mapSize.width = shadowRes;
    sunLight.shadow.mapSize.height = shadowRes;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 68;
    sunLight.shadow.camera.left = -13;
    sunLight.shadow.camera.right = 13;
    sunLight.shadow.camera.top = 13;
    sunLight.shadow.camera.bottom = -13;
    sunLight.shadow.bias = -0.0004;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.26);
    fillLight.position.set(12, 12, -10);
    scene.add(fillLight);

    const camera = new THREE.PerspectiveCamera(44, 1.6, 0.2, 155);

    function syncSize() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      renderer.setSize(rect.width, rect.height, false);
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
    }
    syncSize();

    let resizeObs = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObs = new ResizeObserver(() => syncSize());
      resizeObs.observe(canvas);
    }

    // Two-Room Corridor Architecture: 14.4m wide x 48.0m deep
    // Room A (South +24.0 to +14.2): Separated Alumni Hall of Fame Foyer
    // Partition Wall at z = +14.2: Giant Hangar-Style Double Steel Sliding Lab Door
    // Room B (+14.2 to -24.0): Main DI Lab Research Corridor culminating at 06 PI Office
    const ROOM_W = 14.4;
    const ROOM_D = 48.0;
    const WALL_H = 5.15;
    const PARTITION_Z = 14.2;
    const gxToX = (gx) => (gx - 6.0) * 1.0;
    const gyToZ = (gy) => (gy - 10.0) * 2.0;

    const texLoader = new THREE.TextureLoader();
    function loadImgTex(url, repX, repY) {
      const t = texLoader.load(url);
      if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
      if (repX || repY) {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repX || 1, repY || 1);
      }
      t.anisotropy = 4;
      return track(t);
    }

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
        ctx.fillText("명예의 전당 · ALUMNI HALL OF FAME", w * 0.5, 54);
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

    const pipelineScreen = createFramedArt(loadImgTex("assets/research_p1.webp?v=orb63"), 2.62, 1.66);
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

    const texLmo = loadImgTex("assets/home_q3.webp?v=lmo_plum1");
    const texSac = loadImgTex("assets/home_sac.webp?v=sac12");
    const texArg = loadImgTex("assets/home_argyrodite.webp?v=arg12");
    const texDos = loadImgTex("assets/research_p4.webp?v=orb63");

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
      cv.width = 1024;
      cv.height = 128;
      const ctx = cv.getContext("2d");
      const baseFSize = (fontSize || 26) * 2;
      const px = (padX || 28) * 2;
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
        const pillW = Math.min(cv.width - 16, Math.max(132, tw + px));
        const pillH = Math.min(112, fSize + 40);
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
    let holoDisplayMat = null;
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
      const ledCv = document.createElement("canvas");
      ledCv.width = 256;
      ledCv.height = 512;
      hpcLedCtx = ledCv.getContext("2d");
      hpcLedTex = track(new THREE.CanvasTexture(ledCv));
      if (THREE.sRGBEncoding) hpcLedTex.encoding = THREE.sRGBEncoding;

      function drawRackSkin(phase) {
        const c = hpcLedCtx;
        const activeJobs = getState().pgSlurmJobs || [];
        c.fillStyle = "#090d16";
        c.fillRect(0, 0, 256, 512);
        c.strokeStyle = "#334155";
        c.lineWidth = 8;
        c.strokeRect(4, 4, 248, 504);
        c.fillStyle = "#38bdf8";
        c.font = "700 17px monospace";
        c.fillText("PNU DI-LAB HPC", 36, 30);
        c.fillStyle = "#4ade80";
        c.font = "700 13px monospace";
        c.fillText(`SLURM QUEUE: ${activeJobs.length} ACTIVE`, 32, 50);
        for (let row = 0; row < 10; row++) {
          const ry = 60 + row * 43;
          c.fillStyle = "#162032";
          c.fillRect(18, ry, 220, 33);
          c.fillStyle = "#020617";
          c.fillRect(26, ry + 7, 132, 19);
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
          c.fillStyle = "#f59e0b";
          if (row % 3 === 0) c.fillRect(218, ry + 13, 10, 6);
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
      cv.width = 1024;
      cv.height = 128;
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
        let fSize = 42;
        ctx.font = `800 ${fSize}px 'Noto Sans KR', Inter, sans-serif`;
        let measured = Math.ceil(ctx.measureText(txt).width);
        if (measured > cv.width - 92) {
          fSize = Math.max(26, Math.floor(fSize * ((cv.width - 92) / measured)));
          ctx.font = `800 ${fSize}px 'Noto Sans KR', Inter, sans-serif`;
          measured = Math.ceil(ctx.measureText(txt).width);
        }
        const pillW = Math.min(cv.width - 16, Math.max(220, measured + 76));
        const pillH = 108;
        const x0 = (cv.width - pillW) * 0.5;
        const y0 = (cv.height - pillH) * 0.5;

        ctx.fillStyle = "rgba(6, 13, 28, 0.92)";
        ctx.beginPath();
        ctx.roundRect(x0, y0, pillW, pillH, 26);
        ctx.fill();
        ctx.strokeStyle = accentBorder || "#38bdf8";
        ctx.lineWidth = 5.0;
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

    // Fallback equirectangular illustrated face UV for characters without a photo ('me', Chaeyun, Alumni)
    function makeEquirectFaceTex(hairHex, hasGlasses) {
      return track(
        makeCanvasTex(512, 256, (ctx, w, h) => {
          ctx.fillStyle = "#f4d4c2";
          ctx.fillRect(0, 0, w, h);
          // Hair wrap on back & top crown
          ctx.fillStyle = hairHex;
          ctx.fillRect(0, 0, w, 62);
          ctx.fillRect(0, 0, 168, 215);
          ctx.fillRect(w - 168, 0, 168, 215);
          // Soft bangs across forehead (center x=256)
          ctx.beginPath();
          ctx.arc(216, 60, 34, 0, Math.PI);
          ctx.arc(256, 58, 36, 0, Math.PI);
          ctx.arc(296, 60, 34, 0, Math.PI);
          ctx.fill();
          // Eyes around y=124, x=224 & x=288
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
          // Eyebrows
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
          // Subtle warm cheeks + gentle smile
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

    // Shared Cute 2-Head-Tall SD (Super-Deformed / Chibi) Character Geometries!
    // Big rounded expressive head (~54% of height) + compact chubby body & stubby limbs (~46% of height)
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
    const armCapsuleGeo = track(
      THREE.CapsuleGeometry
        ? new THREE.CapsuleGeometry(0.040, 0.085, 8, 16)
        : new THREE.CylinderGeometry(0.040, 0.036, 0.16, 16)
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

      // Stubby SD Legs + Layered 3-Part Sneakers (Upper, White Midsole, Toe Cap)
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

      // Layered SD Torso: Inner Crewneck Sweater + Open White Lab Coat Flaps + Rear Coat Skirt
      const pelvis = new THREE.Mesh(pelvisGeo, trouserDarkMat);
      pelvis.position.set(0, 0.225, 0);
      pelvis.scale.set(1.02, 0.52, 0.82);
      bodyPivot.add(pelvis);

      const torso = new THREE.Mesh(torsoCoreGeo, jacketMat);
      torso.position.set(0, 0.34, 0);
      torso.scale.set(1.02, 0.98, 0.82);
      torso.castShadow = true;
      bodyPivot.add(torso);

      // Open white lab-coat flaps & back coat panel for authentic scientist designer-toy silhouette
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

      // Crisp Collar + Tie (PI) or Lanyard ID Badge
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

      // Articulated 2-Joint Bent SD Arms (Upper Lab-Coat Sleeve + Elbow + Forearm + Spherical Hand)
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

      // Short Neck + BIG Expressive Rounded SD Head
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
      headGroup.position.set(0, 0.755, 0);
      bodyPivot.add(headGroup);

      const head = new THREE.Mesh(headSphereGeo, headMat);
      head.position.set(0, 0, 0.015);
      head.rotation.y = -Math.PI / 2;
      head.scale.set(1.02, 0.98, 0.96);
      head.castShadow = true;
      headGroup.add(head);

      // Proportional 3D Hair Volume + Side Locks / Back Drape for Female Researchers + 3D Spectacles for PI
      const hairCap = new THREE.Mesh(hairCrownGeo, hairMat);
      hairCap.position.set(0, 0.018, -0.028);
      hairCap.rotation.x = 0.46;
      hairCap.scale.set(1.04, 1.00, 0.99);
      headGroup.add(hairCap);

      if (isFemale) {
        const backHair = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 16, 12)), hairMat);
        backHair.position.set(0, -0.10, -0.11);
        backHair.scale.set(1.02, 1.25, 0.72);
        headGroup.add(backHair);
        [-0.22, 0.22].forEach((fx) => {
          const lock = new THREE.Mesh(track(createRoundedBoxGeo(0.075, 0.21, 0.095, 0.03)), hairMat);
          lock.position.set(fx, -0.06, -0.02);
          headGroup.add(lock);
        });
      }

      if (isPI) {
        const lensRimGeo = track(new THREE.TorusGeometry(0.055, 0.008, 8, 22));
        [-0.076, 0.076].forEach((gx) => {
          const rim = new THREE.Mesh(lensRimGeo, goldRimMatShared);
          rim.position.set(gx, 0.018, 0.275);
          headGroup.add(rim);
        });
        const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.044, 0.008, 0.008)), goldRimMatShared);
        bridge.position.set(0, 0.022, 0.276);
        headGroup.add(bridge);
      }

      [-0.272, 0.272].forEach((ex) => {
        const ear = new THREE.Mesh(earGeo, skinMatShared);
        ear.position.set(ex, -0.02, 0.0);
        ear.scale.set(0.55, 0.95, 0.75);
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
      nameSprite.position.set(0, isPI ? 2.18 : 1.28 * sy, 0);
      root.add(nameSprite);

      scene.add(root);
      return { root, bodyPivot, headGroup, legL, legR, armL, armR, nameSprite, sx, sy, sz };
    }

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

    let lastLang = getState().lang;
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
    let whistleAnim = 0;

    // =========================================================================
    // 5. mugy Grab/Carry/Squad/Throw + 3rd-Person Orbit + WASD / Click Controls
    // =========================================================================
    // Spawn 'me' inside the separated Alumni Hall of Fame Starting Foyer (z = +22.8), facing the Hangar Lab Door!
    // Spawn 'me' inside the separated Alumni Hall of Fame Starting Foyer (z = +19.6) with 4.4m clearance behind for GTA chase cam
    const pPos = { x: 0.0, y: 0.0, vy: 0.0, z: 19.6, tx: 0.0, tz: 19.6, facing: Math.PI };
    const overviewFocus = { x: 0.0, z: -0.5 };
    let camYaw = 0.0;
    let camPitch = 0.88;
    let fpPitch = 0.16;
    let camDist = 39.5;
    let camMode = "chase"; // "chase" (GTA 3rd-person) | "fp" (1st-person) | "aerial" (Overview)
    let overviewMode = false;
    let firstPersonMode = true;
    let tourCleared = false;
    let labDoorOpen = false;
    let doorSlide = 0.0;
    let queuedStationAfterDoor = null;
    let matrixTransitioning = false;
    const matrixTimers = [];

    camera.fov = 56;
    camera.updateProjectionMatrix();
    playerAv.root.visible = true;

    function openLabHangarDoor(stepInside) {
      if (!labDoorOpen) {
        labDoorOpen = true;
        SoundFX.doorOpen();
        doorPromptSprite.visible = false;
        doorLedMat.color.setHex(0x22c55e);
        doorLedMat.emissive.setHex(0x22c55e);
        doorDomeMat.color.setHex(0x86efac);
        doorDomeMat.emissive.setHex(0x22c55e);
      }
      if (stepInside && pPos.z > PARTITION_Z) {
        pPos.tx = 0.0;
        pPos.tz = PARTITION_Z - 2.4;
        targetRing.position.set(0.0, 0.018, PARTITION_Z - 2.4);
        targetRing.visible = true;
      }
    }

    // Direct conversation with Prof. Kang ("정말 꿈에서 깨고 싶어?") — no floor portal ring!
    let queuedTalkToPI = false;
    const dreamModalEl = document.getElementById("pg-dream-modal");
    const dreamSpeakerEl = document.getElementById("pg-dream-speaker");
    const dreamQuestionEl = document.getElementById("pg-dream-question");
    const dreamYesBtn = document.getElementById("pg-dream-yes");
    const dreamNoBtn = document.getElementById("pg-dream-no");
    const dreamSubEl = document.getElementById("pg-dream-sub");

    function openDreamWakeModal() {
      queuedTalkToPI = false;
      SoundFX.wakePrompt();
      const piObj = npcObjs.find((n) => n.data.role === "PI");
      const ko = getState().lang === "ko";
      if (piObj) {
        piObj.av.bodyPivot.rotation.y = Math.atan2(pPos.x - piObj.wx, pPos.z - piObj.wz);
        piObj.setBubble(
          ko ? "정말 꿈에서 깨고 싶어?" : "Do you really want to wake up from the dream?",
          "#eab308"
        );
        piObj.bubbleTimer = 8.0;
      }
      onSelectStation("pi");
      if (dreamSpeakerEl) {
        dreamSpeakerEl.textContent = ko ? "강준희 교수님" : "Prof. Joonhee Kang";
      }
      if (dreamQuestionEl) {
        dreamQuestionEl.textContent = ko
          ? "“정말 꿈에서 깨고 싶어?”"
          : "“Do you really want to wake up from the dream?”";
      }
      if (dreamSubEl) {
        dreamSubEl.textContent = ko
          ? "‘네’를 선택하면 1인칭 꿈속 시점을 종료하고 3인칭 상공 전체뷰로 깨어납니다."
          : "Choose ‘Yes’ to exit the 1st-person dream and wake up into the 3rd-person whole-lab view.";
      }
      if (dreamYesBtn) dreamYesBtn.textContent = ko ? "네" : "Yes";
      if (dreamNoBtn) dreamNoBtn.textContent = ko ? "아니오" : "No";
      if (dreamModalEl) {
        dreamModalEl.classList.add("open");
        dreamModalEl.setAttribute("aria-hidden", "false");
      }
    }

    function closeDreamWakeModal() {
      if (dreamModalEl) {
        dreamModalEl.classList.remove("open");
        dreamModalEl.setAttribute("aria-hidden", "true");
      }
    }

    function requestTalkToProfKang() {
      if (!firstPersonMode) return;
      const piObj = npcObjs.find((n) => n.data.role === "PI");
      if (!piObj || !labDoorOpen || pPos.z >= PARTITION_Z) return;
      const dist = Math.hypot(pPos.x - piObj.wx, pPos.z - piObj.wz);
      if (dist <= 5.2) {
        openDreamWakeModal();
      } else {
        // Walk directly up in front of Prof. Kang to talk face-to-face
        const c = clampRoom(piObj.wx - 1.2, piObj.wz + 2.0);
        pPos.tx = c.x;
        pPos.tz = c.z;
        targetRing.position.set(c.x, 0.018, c.z);
        targetRing.visible = true;
        queuedTalkToPI = true;
      }
    }

    if (dreamYesBtn) {
      dreamYesBtn.addEventListener("click", () => {
        closeDreamWakeModal();
        SoundFX.wakeSuccess();
        tourCleared = true;
        const piObj = npcObjs.find((n) => n.data.role === "PI");
        if (piObj) {
          piObj.setBubble(
            getState().lang === "ko" ? "좋은 꿈이었길 바란다! 현실에서 또 보자" : "Hope it was a great dream! Welcome back",
            "#eab308"
          );
          piObj.bubbleTimer = 6.5;
        }
        runMatrixSequence("clear_3p");
      });
    }

    if (dreamNoBtn) {
      dreamNoBtn.addEventListener("click", () => {
        closeDreamWakeModal();
        const piObj = npcObjs.find((n) => n.data.role === "PI");
        if (piObj) {
          piObj.setBubble(
            getState().lang === "ko" ? "그래, 연구실 체험존들을 더 둘러보고 오렴!" : "Sure, explore the lab experience zones more!",
            "#0284c7"
          );
          piObj.bubbleTimer = 5.0;
        }
        canvas.focus();
      });
    }

    // Matrix Digital Rain & Terminal Sync Sequence
    const matrixOverlay = document.getElementById("pg-matrix-overlay");
    const matrixRainCv = document.getElementById("pg-matrix-rain");
    const matrixLogEl = document.getElementById("pg-matrix-log");
    const fpCrosshairEl = document.getElementById("pg-fp-crosshair");
    const fpToggleBtn = document.getElementById("pg-fp-toggle");
    let matrixDrops = [];
    let matrixRainLast = 0;
    const MATRIX_CHARS = "01ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝψ∇ħΣΔΩ";

    function initMatrixRain() {}
    function stepMatrixRain() {}

    function syncFpHudButton() {
      const ko = getState().lang === "ko";
      const camBtn = document.getElementById("pg-cam-toggle");
      const modeBtn = document.getElementById("pg-cam-mode-btn");
      if (fpToggleBtn) {
        fpToggleBtn.style.display = camMode === "aerial" ? "" : "none";
        fpToggleBtn.classList.toggle("active", camMode === "aerial");
        fpToggleBtn.textContent = ko ? "꿈속 재접속" : "Re-enter Lab";
      }
      if (camBtn) {
        camBtn.style.display = camMode === "aerial" ? "" : "none";
      }
      if (modeBtn) {
        modeBtn.textContent =
          camMode === "chase"
            ? (ko ? "시점: 3인칭 GTA" : "CAM: CHASE")
            : camMode === "fp"
            ? (ko ? "시점: 1인칭" : "CAM: FP")
            : (ko ? "시점: 전체뷰" : "CAM: OVERVIEW");
      }
      if (fpCrosshairEl) {
        fpCrosshairEl.classList.toggle("active", camMode === "fp");
      }
    }

    function cycleCameraMode() {
      if (matrixTransitioning) return;
      if (camMode === "chase") {
        camMode = "fp";
        firstPersonMode = true;
        overviewMode = false;
        fpPitch = -0.02;
        camera.fov = 60;
        camera.updateProjectionMatrix();
        playerAv.root.visible = false;
      } else if (camMode === "fp") {
        camMode = "aerial";
        firstPersonMode = false;
        overviewMode = true;
        overviewFocus.x = 0.0;
        overviewFocus.z = -0.5;
        camYaw = 0.48;
        camPitch = 0.88;
        camDist = 39.5;
        camera.fov = 45;
        camera.updateProjectionMatrix();
        playerAv.root.visible = false;
        targetRing.visible = false;
      } else {
        camMode = "chase";
        firstPersonMode = true;
        overviewMode = false;
        fpPitch = 0.14;
        camera.fov = 56;
        camera.updateProjectionMatrix();
        playerAv.root.visible = true;
      }
      syncFpHudButton();
      canvas.focus();
    }

    function runMatrixSequence(mode) {
      // mode: "intro_fp" | "enter_fp" | "exit_3p" | "clear_3p"
      if (matrixTransitioning) return;
      matrixTransitioning = true;
      matrixTimers.forEach(clearTimeout);
      matrixTimers.length = 0;

      const targetFP = mode === "intro_fp" || mode === "enter_fp";
      const ko = getState().lang === "ko";
      let seqLines = [];
      if (mode === "intro_fp") {
        seqLines = ko
          ? [
              { text: "C:\\DI_LAB> connect room101 --view=chase-3d", cls: "dim" },
              { text: "Room 101 가상 연구실 HD 렌더링 동기화 중...", cls: "" },
              { text: "연결 완료. 3인칭 자유 시점으로 탐사를 시작합니다.", cls: "highlight" }
            ]
          : [
              { text: "C:\\DI_LAB> connect room101 --view=chase-3d", cls: "dim" },
              { text: "Syncing Room 101 high-craft 3D laboratory...", cls: "" },
              { text: "Sync complete. Entering 3rd-person chase camera.", cls: "highlight" }
            ];
      } else if (mode === "clear_3p") {
        seqLines = ko
          ? [
              { text: "C:\\DI_LAB> wake --confirm=yes", cls: "dim" },
              { text: "1인칭 동기화 해제 중...", cls: "" },
              { text: "꿈에서 깨어났습니다. 3인칭 전체뷰로 전환합니다.", cls: "highlight" }
            ]
          : [
              { text: "C:\\DI_LAB> wake --confirm=yes", cls: "dim" },
              { text: "Releasing first-person sync...", cls: "" },
              { text: "Awake. Switching to overhead third-person view.", cls: "highlight" }
            ];
      } else if (mode === "enter_fp") {
        seqLines = ko
          ? [
              { text: "C:\\DI_LAB> reconnect room101 --view=1p", cls: "dim" },
              { text: "Room 101 1인칭 시점 복원 중...", cls: "" },
              { text: "재접속 완료.", cls: "highlight" }
            ]
          : [
              { text: "C:\\DI_LAB> reconnect room101 --view=1p", cls: "dim" },
              { text: "Restoring Room 101 first-person link...", cls: "" },
              { text: "Reconnected.", cls: "highlight" }
            ];
      } else {
        seqLines = ko
          ? [
              { text: "C:\\DI_LAB> disconnect --view=3p", cls: "dim" },
              { text: "연결 종료 중...", cls: "" },
              { text: "3인칭 시점으로 복귀합니다.", cls: "highlight" }
            ]
          : [
              { text: "C:\\DI_LAB> disconnect --view=3p", cls: "dim" },
              { text: "Closing session...", cls: "" },
              { text: "Returned to third-person view.", cls: "highlight" }
            ];
      }

      if (matrixLogEl) matrixLogEl.innerHTML = '<div class="matrix-line"><span class="matrix-cursor"></span></div>';
      if (matrixOverlay) matrixOverlay.classList.add("active");

      const escapeTxt = (s) =>
        String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

      const CHAR_MS = 38;
      const LINE_PAUSE_MS = 320;
      let cursorMs = 220;
      const completedHtml = [];

      seqLines.forEach((ln) => {
        const chars = Array.from(ln.text);
        const startMs = cursorMs;
        chars.forEach((_, ci) => {
          const tid = setTimeout(() => {
            if (!matrixLogEl) return;
            const partial = escapeTxt(chars.slice(0, ci + 1).join(""));
            matrixLogEl.innerHTML =
              completedHtml.join("") +
              `<div class="matrix-line ${ln.cls}">${partial}<span class="matrix-cursor"></span></div>`;
          }, startMs + ci * CHAR_MS);
          matrixTimers.push(tid);
        });
        const lineEndMs = startMs + chars.length * CHAR_MS;
        const finTid = setTimeout(() => {
          completedHtml.push(`<div class="matrix-line ${ln.cls}">${escapeTxt(ln.text)}</div>`);
        }, lineEndMs + 10);
        matrixTimers.push(finTid);
        cursorMs = lineEndMs + LINE_PAUSE_MS;
      });

      const switchTid = setTimeout(() => {
        firstPersonMode = targetFP;
        if (firstPersonMode) {
          camMode = "chase";
          overviewMode = false;
          if (mode === "intro_fp") {
            camYaw = 0.0;
            fpPitch = 0.14;
          } else {
            camYaw = pPos.facing + Math.PI;
            fpPitch = 0.14;
          }
          camera.fov = 56;
          camera.updateProjectionMatrix();
          playerAv.root.visible = true;
        } else {
          camMode = "aerial";
          // 3rd-Person Overview Mode: hide 'me' avatar & rise to a panoramic bird's-eye view over the entire lab
          overviewMode = true;
          overviewFocus.x = 0.0;
          overviewFocus.z = -0.5;
          pPos.facing = Math.PI;
          camYaw = 0.48;
          camPitch = 0.88;
          camDist = 39.5;
          camera.fov = 45;
          camera.updateProjectionMatrix();
          playerAv.root.visible = false;
          targetRing.visible = false;
        }
        syncFpHudButton();
      }, cursorMs + 80);
      matrixTimers.push(switchTid);

      const closeTid = setTimeout(() => {
        if (matrixOverlay) matrixOverlay.classList.remove("active");
        matrixTransitioning = false;
        canvas.focus();
      }, cursorMs + 420);
      matrixTimers.push(closeTid);
    }

    function triggerMatrixFpToggle() {
      // Only re-enter 1st-person from 3rd-person; exiting 1st-person requires directly talking to Prof. Kang!
      if (!firstPersonMode) {
        runMatrixSequence("enter_fp");
      }
    }

    let heldNpc = null;
    const squadList = [];
    let pointerDownNpc = null;
    let pointerDownAlum = null;
    let cursorDraggingNpc = false;
    const dragFloorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const dragHitVec = new THREE.Vector3();

    const PLUCK_LINES_KO = [
      "으악! 손에 잡혔다!",
      "어디로 배치하시나요?!",
      "잠깐만요 계산 확인만요!",
      "둥실둥실~ 출동합니다!",
      "연구실 투어 출발~!"
    ];
    const PLUCK_LINES_EN = [
      "Whoa! Picked up!",
      "Where are you deploying me?!",
      "Hold on, my job is running!",
      "Wheee! Ready to go!",
      "Ready for lab deployment!"
    ];
    const STATION_LAND_KO = {
      pi: "교수님께 연구 결과 보고합니다!",
      kg: "지식그래프 온톨로지 트리플 연결 시작!",
      robot: "6축 자동합성 로봇팔 바이알 투입!",
      aibat: "AI 배터리 수명 예측 모델 가동!",
      lime: "리튬메탈 LHCE 용매화 분석 시작!",
      lmo: "LMO 격자 변형 확산 시뮬레이션 가동!",
      sac: "SAC 단일원자 스핀 상태 계산 시작!",
      hpc: "SLURM 클러스터에 VASP · MLIP 잡 제출!"
    };
    const STATION_LAND_EN = {
      pi: "Reporting latest results to Prof. Kang!",
      kg: "Linking Knowledge Graph triples!",
      robot: "Loading precursor vials on Cobot!",
      aibat: "Running AI battery SoH predictor!",
      lime: "Analyzing Li+ LHCE solvation!",
      lmo: "Running C2/m Li2MnO3 NEB hops!",
      sac: "Computing Co–N4 SAC spin state!",
      hpc: "Submitting VASP & MLIP jobs via sbatch!"
    };

    function syncPikminHudBadge() {
      const badge = document.getElementById("pg-pikmin-badge");
      if (!badge) return;
      const total = (heldNpc ? 1 : 0) + squadList.length;
      const ko = getState().lang === "ko";
      badge.textContent = ko ? `동료 ${total}명` : `Squad: ${total}`;
      badge.classList.toggle("active", total > 0);
    }

    function triggerGrabQuote(no) {
      const ko = getState().lang === "ko";
      if (no.data.role === "PI") {
        no.setBubble(ko ? "허허, 연구실 투어 시켜주나요?" : "Haha, giving me a lab tour?", "#eab308");
      } else {
        const pool = ko ? PLUCK_LINES_KO : PLUCK_LINES_EN;
        no.setBubble(pool[(no.idx + Math.floor(performance.now() * 0.01)) % pool.length], "#16a34a");
      }
      no.bubbleTimer = 2.8;
    }

    function removeFromPikminGroup(no) {
      if (heldNpc === no) heldNpc = null;
      const sIdx = squadList.indexOf(no);
      if (sIdx !== -1) squadList.splice(sIdx, 1);
    }

    function pickUpToPlayerHands(no) {
      if (heldNpc === no) {
        const dropPos = clampRoom(
          pPos.x + Math.cos(pPos.facing) * 1.1,
          pPos.z - Math.sin(pPos.facing) * 1.1
        );
        no.sx = no.av.root.position.x;
        no.sy = no.av.root.position.y;
        no.sz = no.av.root.position.z;
        no.tx = dropPos.x;
        no.tz = dropPos.z;
        no.arcT = 0;
        no.arcDur = 0.26;
        no.peakH = 0.55;
        no.mode = "thrown";
        heldNpc = squadList.length > 0 ? squadList.shift() : null;
        if (heldNpc) heldNpc.mode = "held";
        syncPikminHudBadge();
        return;
      }

      removeFromPikminGroup(no);
      no.summonTarget = null;
      if (heldNpc) {
        heldNpc.mode = "squad";
        squadList.unshift(heldNpc);
      }
      heldNpc = no;
      SoundFX.pickUp();
      no.sx = no.av.root.position.x;
      no.sy = no.av.root.position.y;
      no.sz = no.av.root.position.z;
      no.arcT = 0;
      no.arcDur = 0.28;
      no.mode = "hop_to_hand";
      triggerGrabQuote(no);
      syncPikminHudBadge();
    }

    function throwPikminTo(targetX, targetZ) {
      let thrower = heldNpc;
      if (!thrower && squadList.length > 0) {
        thrower = squadList.shift();
      }
      if (!thrower) return false;

      if (heldNpc === thrower) {
        heldNpc = squadList.length > 0 ? squadList.shift() : null;
        if (heldNpc) {
          heldNpc.sx = heldNpc.av.root.position.x;
          heldNpc.sy = heldNpc.av.root.position.y;
          heldNpc.sz = heldNpc.av.root.position.z;
          heldNpc.arcT = 0;
          heldNpc.arcDur = 0.22;
          heldNpc.mode = "hop_to_hand";
        }
      }

      const c = clampRoom(targetX, targetZ);
      pPos.facing = Math.atan2(c.x - pPos.x, c.z - pPos.z);
      thrower.sx = thrower.av.root.position.x;
      thrower.sy = Math.max(0.9, thrower.av.root.position.y);
      thrower.sz = thrower.av.root.position.z;
      thrower.tx = c.x;
      thrower.tz = c.z;
      thrower.arcT = 0;
      const dist = Math.hypot(c.x - thrower.sx, c.z - thrower.sz);
      thrower.arcDur = Math.max(0.34, Math.min(0.68, 0.30 + dist * 0.045));
      thrower.peakH = Math.max(1.45, Math.min(2.9, 1.2 + dist * 0.22));
      thrower.mode = "thrown";
      SoundFX.throwWhoosh();

      const ko = getState().lang === "ko";
      thrower.setBubble(ko ? "야호~! 날아간다!" : "Wheee~! Flying!", "#0284c7");
      thrower.bubbleTimer = 2.2;
      syncPikminHudBadge();
      return true;
    }

    function throwForward() {
      const dist = 3.8;
      if (firstPersonMode) {
        pPos.facing = camYaw - Math.PI;
      }
      const tx = pPos.x + Math.sin(pPos.facing) * dist;
      const tz = pPos.z + Math.cos(pPos.facing) * dist;
      throwPikminTo(tx, tz);
    }

    function isBlockedByClosedPartition(wx, wz) {
      if (labDoorOpen && doorSlide > 0.45) return false;
      return (pPos.z >= PARTITION_Z) !== (wz >= PARTITION_Z);
    }

    function whistleGather() {
      SoundFX.whistle();
      whistleAnim = 0.48;
      whistleRing.position.set(pPos.x, 0.024, pPos.z);
      whistleRing.visible = true;
      let gathered = 0;
      npcObjs.forEach((no) => {
        if (no.mode === "held" || no.mode === "squad" || no.mode === "hop_to_hand") return;
        if (firstPersonMode && isBlockedByClosedPartition(no.wx, no.wz)) return;
        const d = Math.hypot(no.wx - pPos.x, no.wz - pPos.z);
        if (d < 6.8) {
          no.summonTarget = null;
          if (!heldNpc) {
            heldNpc = no;
            no.sx = no.av.root.position.x;
            no.sy = no.av.root.position.y;
            no.sz = no.av.root.position.z;
            no.arcT = 0;
            no.arcDur = 0.28;
            no.mode = "hop_to_hand";
          } else if (!squadList.includes(no)) {
            no.mode = "squad";
            squadList.push(no);
          }
          const ko = getState().lang === "ko";
          no.setBubble(ko ? "집합!" : "Reporting!", "#16a34a");
          no.bubbleTimer = 2.0;
          gathered++;
        }
      });
      if (gathered === 0) {
        let best = null;
        let bestD = Infinity;
        npcObjs.forEach((no) => {
          if (no.mode === "idle") {
            if (firstPersonMode && isBlockedByClosedPartition(no.wx, no.wz)) return;
            const d = Math.hypot(no.wx - pPos.x, no.wz - pPos.z);
            if (d < bestD && (!firstPersonMode || d < 8.5)) {
              bestD = d;
              best = no;
            }
          }
        });
        if (best) pickUpToPlayerHands(best);
      }
      syncPikminHudBadge();
    }

    function releaseAllPikmin() {
      if (heldNpc) {
        const c = clampRoom(pPos.x + Math.sin(pPos.facing) * 1.15, pPos.z + Math.cos(pPos.facing) * 1.15);
        heldNpc.sx = heldNpc.av.root.position.x;
        heldNpc.sy = heldNpc.av.root.position.y;
        heldNpc.sz = heldNpc.av.root.position.z;
        heldNpc.tx = c.x;
        heldNpc.tz = c.z;
        heldNpc.arcT = 0;
        heldNpc.arcDur = 0.25;
        heldNpc.peakH = 0.5;
        heldNpc.mode = "thrown";
        heldNpc = null;
      }
      while (squadList.length > 0) {
        const s = squadList.shift();
        s.mode = "idle";
        s.wy = 0;
        s.av.root.position.y = 0;
      }
      syncPikminHudBadge();
    }

    const camLookCurrent = new THREE.Vector3(pPos.x, 1.05, pPos.z);
    const keysDown = new Set();
    let dragging = false;
    let dragDist = 0;
    let lastMX = 0;
    let lastMY = 0;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    function updateNdc(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
    }

    function clampRoom(x, z) {
      let cx = Math.max(-ROOM_W * 0.5 + 0.9, Math.min(ROOM_W * 0.5 - 0.9, x));
      let cz = Math.max(-ROOM_D * 0.5 + 0.9, Math.min(ROOM_D * 0.5 - 0.9, z));

      // Solid Partition Wall & Hangar Door Collision at z = PARTITION_Z (+14.2)
      const doorPassable = labDoorOpen && doorSlide > 0.45 && Math.abs(cx) <= 1.92;
      if (!doorPassable) {
        if (pPos.z >= PARTITION_Z && cz < PARTITION_Z + 0.72) {
          cz = PARTITION_Z + 0.72;
        } else if (pPos.z < PARTITION_Z && cz > PARTITION_Z - 0.72) {
          cz = PARTITION_Z - 0.72;
        }
      } else if (cz > PARTITION_Z - 0.68 && cz < PARTITION_Z + 0.68) {
        cx = Math.max(-1.88, Math.min(1.88, cx));
      }
      return { x: cx, z: cz };
    }

    function summonTopicAvatars(stationId) {
      const st = stations.find((s) => s.id === stationId);
      if (!st) return;
      const list = npcObjs.filter((no) => no.mode === "idle" && no.data.topic === stationId);
      if (list.length === 0) return;
      const stX = gxToX(st.gx);
      const stZ = gyToZ(st.gy);
      const standX = stationId === "pi" ? 1.6 : stX > 0 ? stX - 1.55 : stX + 1.55;
      const baseZ = stationId === "pi" ? stZ + 1.8 : stZ;
      const ko = getState().lang === "ko";
      list.forEach((no, k) => {
        const spreadZ = (k - (list.length - 1) / 2) * 0.92;
        const tz = stationId === "pi" ? Math.max(-21.5, Math.min(12.5, baseZ + spreadZ)) : Math.max(-16.5, Math.min(12.5, baseZ + spreadZ));
        no.summonTarget = { x: standX, z: tz };
        no.summonTimer = 14.0;
        const pool = ko && no.data.quotesKo ? no.data.quotesKo : no.data.quotes;
        if (pool && pool.length > 0 && k === 0) {
          no.setBubble(pool[0], no.data.color || "#0284c7");
          no.bubbleTimer = 5.0;
        }
      });
    }

    function teleportToStation(stId) {
      summonTopicAvatars(stId);
      const st = stations.find((s) => s.id === stId);
      if (!st) return;
      if (!labDoorOpen) {
        openLabHangarDoor(false);
        queuedStationAfterDoor = stId;
        pPos.tx = 0.0;
        pPos.tz = PARTITION_Z + 0.8;
        return;
      }
      const sx = gxToX(st.gx);
      const sz = gyToZ(st.gy);
      let destX = 0.0;
      let destZ = sz;
      if (stId === "pi") {
        destX = 0.0;
        destZ = sz + 2.5;
      } else if (sx < -1.5) {
        destX = -1.45;
        destZ = sz;
      } else {
        destX = 1.45;
        destZ = sz;
      }
      // If still inside Foyer, pass straight through center doorway first
      if (pPos.z > PARTITION_Z) {
        queuedStationAfterDoor = stId;
        pPos.tx = 0.0;
        pPos.tz = PARTITION_Z - 1.2;
        targetRing.position.set(destX, 0.018, destZ);
        targetRing.visible = true;
        return;
      }
      const c = clampRoom(destX, destZ);
      pPos.tx = c.x;
      pPos.tz = c.z;
      pPos.facing = Math.atan2(sx - c.x, sz - c.z);
      targetRing.position.set(c.x, 0.018, c.z);
      targetRing.visible = true;
    }

    function triggerAlumniQuote(ao) {
      const ko = getState().lang === "ko";
      const pool = ko ? ao.data.quotesKo : ao.data.quotesEn;
      const line = pool[ao.quoteCursor % pool.length];
      ao.quoteCursor++;
      ao.setBubble(line, "#eab308");
      ao.bubbleTimer = 4.0;
      ao.wiggleTimer = 0.85;
    }

    function getWallOcclusionDist() {
      // In 3rd-person whole-lab bird's-eye view, allow unobstructed overhead inspection & picking;
      // in 1st-person view, strictly block raycasts at partition walls & closed Hangar Door leaves!
      if (!firstPersonMode) return Infinity;
      const occHits = raycaster.intersectObjects(wallOccluderMeshes, false);
      return occHits.length > 0 ? occHits[0].distance : Infinity;
    }

    function filterValidNpcHits(rawHits, occDist) {
      return rawHits.filter((h) => {
        if (h.distance >= occDist) return false;
        const no = npcObjs[h.object.userData.npcIdx];
        if (!no) return false;
        if (firstPersonMode && isBlockedByClosedPartition(no.wx, no.wz)) return false;
        return true;
      });
    }

    function onPointerDown(e) {
      if (e.button === 2) return;
      dragging = true;
      dragDist = 0;
      lastMX = e.clientX;
      lastMY = e.clientY;
      pointerDownNpc = null;
      pointerDownAlum = null;
      cursorDraggingNpc = false;

      updateNdc(e.clientX, e.clientY);
      const occDist = getWallOcclusionDist();
      const npcHits = filterValidNpcHits(raycaster.intersectObjects(npcHitMeshes, false), occDist);
      if (npcHits.length > 0) {
        pointerDownNpc = npcObjs[npcHits[0].object.userData.npcIdx] || null;
      } else {
        const alumHits = raycaster
          .intersectObjects(alumniHitMeshes, false)
          .filter(
            (h) =>
              h.distance < occDist &&
              (!h.object.userData.parentWallGroup || h.object.userData.parentWallGroup.visible)
          );
        if (alumHits.length > 0) {
          pointerDownAlum = alumniObjs[alumHits[0].object.userData.alumIdx] || null;
        }
      }
      canvas.focus();
    }

    function onPointerMove(e) {
      if (!dragging) {
        const rect = canvas.getBoundingClientRect();
        const promptEl = document.getElementById("pg-interact-prompt");
        if (
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom
        ) {
          updateNdc(e.clientX, e.clientY);
          const occDist = getWallOcclusionDist();
          const hoverHits = filterValidNpcHits(raycaster.intersectObjects(npcHitMeshes, false), occDist);
          const alumHover = raycaster
            .intersectObjects(alumniHitMeshes, false)
            .filter(
              (h) =>
                h.distance < occDist &&
                (!h.object.userData.parentWallGroup || h.object.userData.parentWallGroup.visible)
            );
          const doorHover = !labDoorOpen ? raycaster.intersectObjects(doorHitMeshes, false) : [];
          const hasHit = hoverHits.length > 0 || alumHover.length > 0 || doorHover.length > 0;
          canvas.style.cursor = hasHit ? "pointer" : "grab";

          if (promptEl) {
            const ko = getState().lang === "ko";
            let msg = "";
            if (doorHover.length > 0) {
              msg = ko ? "[클릭] 격납고 문 열기" : "[Click] Open Hangar Door";
            } else if (hoverHits.length > 0) {
              const no = npcObjs[hoverHits[0].object.userData.npcIdx];
              if (no) {
                const nm = formatNpcLabel(no.data, ko);
                if (firstPersonMode && no.data.role === "PI") {
                  msg = ko ? `[클릭] ${nm}께 말 걸기` : `[Click] Talk to ${nm}`;
                } else {
                  msg = ko ? `[클릭] ${nm} 들기` : `[Click] Pick Up ${nm}`;
                }
              }
            } else if (alumHover.length > 0) {
              const ao = alumniObjs[alumHover[0].object.userData.alumIdx];
              if (ao) {
                msg = ko ? `[클릭] ${ao.data.nameKo} 선배 이야기` : `[Click] ${ao.data.nameEn} Story`;
              }
            }
            promptEl.textContent = msg;
            promptEl.classList.toggle("visible", Boolean(msg));
          }
        } else if (promptEl) {
          promptEl.classList.remove("visible");
        }
        return;
      }

      const dx = e.clientX - lastMX;
      const dy = e.clientY - lastMY;
      dragDist += Math.hypot(dx, dy);
      lastMX = e.clientX;
      lastMY = e.clientY;

      if (pointerDownNpc && !(firstPersonMode && pointerDownNpc.data.role === "PI")) {
        if (dragDist >= 6) {
          if (!cursorDraggingNpc) {
            cursorDraggingNpc = true;
            removeFromPikminGroup(pointerDownNpc);
            pointerDownNpc.mode = "dragged";
            triggerGrabQuote(pointerDownNpc);
            syncPikminHudBadge();
          }
          updateNdc(e.clientX, e.clientY);
          if (raycaster.ray.intersectPlane(dragFloorPlane, dragHitVec)) {
            let c;
            if (firstPersonMode) {
              c = clampRoom(dragHitVec.x, dragHitVec.z);
            } else {
              c = {
                x: Math.max(-ROOM_W * 0.5 + 0.9, Math.min(ROOM_W * 0.5 - 0.9, dragHitVec.x)),
                z: Math.max(-ROOM_D * 0.5 + 0.9, Math.min(ROOM_D * 0.5 - 0.9, dragHitVec.z))
              };
            }
            pointerDownNpc.wx = c.x;
            pointerDownNpc.wz = c.z;
            pointerDownNpc.wy = 1.42;
            pikminAimRing.position.set(c.x, 0.022, c.z);
            pikminAimRing.visible = true;
          }
          canvas.style.cursor = "grabbing";
        }
        return;
      }

      if (camMode === "chase") {
        camYaw -= dx * 0.0058;
        fpPitch = Math.max(-0.22, Math.min(0.58, fpPitch + dy * 0.0046));
      } else if (firstPersonMode) {
        camYaw -= dx * 0.0055;
        fpPitch = Math.max(-0.82, Math.min(0.82, fpPitch - dy * 0.0050));
      } else {
        camYaw -= dx * 0.0072;
        camPitch = Math.max(0.32, Math.min(1.38, camPitch + dy * 0.0062));
      }
    }

    function checkStationWorkReaction(no) {
      let hitSt = null;
      let bestD = 2.8;
      stations.forEach((s) => {
        const sx = gxToX(s.gx);
        const sz = gyToZ(s.gy);
        const d = Math.hypot(no.wx - sx, no.wz - sz);
        if (d < bestD) {
          bestD = d;
          hitSt = s;
        }
      });
      if (hitSt) {
        const sx = gxToX(hitSt.gx);
        const sz = gyToZ(hitSt.gy);
        no.av.bodyPivot.rotation.y = Math.atan2(sx - no.wx, sz - no.wz);
        const ko = getState().lang === "ko";
        const line = (ko ? STATION_LAND_KO : STATION_LAND_EN)[hitSt.id];
        if (line) {
          no.setBubble(line, hitSt.accent);
          no.bubbleTimer = 3.5;
        }
      }
    }

    function onPointerUp(e) {
      if (!dragging) return;
      dragging = false;

      if (cursorDraggingNpc && pointerDownNpc) {
        pointerDownNpc.sx = pointerDownNpc.wx;
        pointerDownNpc.sy = pointerDownNpc.wy;
        pointerDownNpc.sz = pointerDownNpc.wz;
        pointerDownNpc.tx = pointerDownNpc.wx;
        pointerDownNpc.tz = pointerDownNpc.wz;
        pointerDownNpc.arcT = 0;
        pointerDownNpc.arcDur = 0.22;
        pointerDownNpc.peakH = 0.35;
        pointerDownNpc.mode = "thrown";
        pikminAimRing.visible = false;
        pointerDownNpc = null;
        cursorDraggingNpc = false;
        canvas.style.cursor = "grab";
        return;
      }

      if (dragDist < 6) {
        if (pointerDownAlum) {
          triggerAlumniQuote(pointerDownAlum);
          pointerDownAlum = null;
          return;
        }

        if (pointerDownNpc) {
          if (firstPersonMode && pointerDownNpc.data.role === "PI") {
            pointerDownNpc = null;
            requestTalkToProfKang();
            return;
          }
          pickUpToPlayerHands(pointerDownNpc);
          pointerDownNpc = null;
          return;
        }

        updateNdc(e.clientX, e.clientY);

        if (!labDoorOpen) {
          const dHits = raycaster.intersectObjects(doorHitMeshes, false);
          if (dHits.length > 0) {
            openLabHangarDoor(true);
            return;
          }
        }

        const occDist = getWallOcclusionDist();
        const stHits = raycaster.intersectObjects(stationHitMeshes, false).filter((h) => h.distance < occDist);
        if (stHits.length > 0) {
          const hitId = stHits[0].object.userData.stationId;
          summonTopicAvatars(hitId);
          if (firstPersonMode) {
            teleportToStation(hitId);
          } else {
            const stObj = stations.find((s) => s.id === hitId);
            if (stObj) {
              overviewFocus.x = gxToX(stObj.gx) * 0.35;
              overviewFocus.z = gyToZ(stObj.gy);
            }
          }
          onSelectStation(hitId, true);
          return;
        }

        const flHits = raycaster.intersectObject(floorMesh, false).filter((h) => h.distance < occDist);
        if (flHits.length > 0) {
          const pt = flHits[0].point;
          if (firstPersonMode) {
            const c = clampRoom(pt.x, pt.z);
            pPos.tx = c.x;
            pPos.tz = c.z;
            targetRing.position.set(c.x, 0.018, c.z);
            targetRing.visible = true;
          } else {
            overviewFocus.x = Math.max(-5.5, Math.min(5.5, pt.x));
            overviewFocus.z = Math.max(-22.0, Math.min(22.0, pt.z));
          }
        }
      }
      pointerDownNpc = null;
      pointerDownAlum = null;
    }

    function onContextMenu(e) {
      if (heldNpc || squadList.length > 0) {
        e.preventDefault();
        updateNdc(e.clientX, e.clientY);
        const occDist = getWallOcclusionDist();
        const stHits = raycaster.intersectObjects(stationHitMeshes, false).filter((h) => h.distance < occDist);
        if (stHits.length > 0) {
          const hitId = stHits[0].object.userData.stationId;
          const st = stations.find((s) => s.id === hitId);
          if (st) {
            throwPikminTo(gxToX(st.gx), gyToZ(st.gy) + (gyToZ(st.gy) < 0 ? 1.4 : -1.8));
            return;
          }
        }
        const flHits = raycaster.intersectObject(floorMesh, false).filter((h) => h.distance < occDist);
        if (flHits.length > 0) {
          throwPikminTo(flHits[0].point.x, flHits[0].point.z);
        }
      }
    }

    function onWheel(e) {
      e.preventDefault();
      camDist = Math.max(6.5, Math.min(54.0, camDist + e.deltaY * 0.012));
    }

    function onKeyDown(e) {
      if (document.activeElement && ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "shift", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        keysDown.add(k);
        if (k.startsWith("arrow")) e.preventDefault();
      } else if (k === "f") {
        if (heldNpc || squadList.length > 0) {
          e.preventDefault();
          throwForward();
        }
      } else if (k === " ") {
        e.preventDefault();
        if (heldNpc || squadList.length > 0) {
          throwForward();
        } else if (firstPersonMode && pPos.y <= 0.02) {
          pPos.vy = 6.2;
        }
      } else if (k === "e") {
        if (!labDoorOpen) {
          openLabHangarDoor(true);
        } else if (firstPersonMode) {
          const piObj = npcObjs.find((n) => n.data.role === "PI");
          if (piObj && Math.hypot(pPos.x - piObj.wx, pPos.z - piObj.wz) <= 5.8) {
            openDreamWakeModal();
          }
        }
      } else if (k === "escape") {
        closeDreamWakeModal();
      } else if (k === "v") {
        e.preventDefault();
        cycleCameraMode();
      } else if (k === "r") {
        whistleGather();
      } else if (k === "q") {
        releaseAllPikmin();
      }
    }

    function onKeyUp(e) {
      keysDown.delete(e.key.toLowerCase());
    }

    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("contextmenu", onContextMenu);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    if (fpToggleBtn) fpToggleBtn.addEventListener("click", triggerMatrixFpToggle);
    const whistleBtn = document.getElementById("pg-whistle-btn");
    if (whistleBtn) whistleBtn.addEventListener("click", whistleGather);
    const throwBtn = document.getElementById("pg-throw-btn");
    if (throwBtn) throwBtn.addEventListener("click", throwForward);
    const dropBtn = document.getElementById("pg-drop-btn");
    if (dropBtn) dropBtn.addEventListener("click", releaseAllPikmin);
    syncPikminHudBadge();
    syncFpHudButton();
    // Kick off automatic Matrix 1st-person neural connection screen right on launch!
    runMatrixSequence("intro_fp");

    const dpadHold = { x: 0, y: 0 };
    document.querySelectorAll("[data-dpad]").forEach((btn) => {
      const [dx, dy] = btn.getAttribute("data-dpad").split(",").map(Number);
      const startHold = (ev) => {
        ev.preventDefault();
        dpadHold.x = dx;
        dpadHold.y = dy;
        btn.classList.add("pressed");
      };
      const stopHold = () => {
        if (dpadHold.x === dx && dpadHold.y === dy) {
          dpadHold.x = 0;
          dpadHold.y = 0;
        }
        btn.classList.remove("pressed");
      };
      btn.addEventListener("pointerdown", startHold);
      btn.addEventListener("pointerup", stopHold);
      btn.addEventListener("pointerleave", stopHold);
      btn.addEventListener("pointercancel", stopHold);
      btn.addEventListener("click", () => {
        const fwdX = -Math.sin(camYaw);
        const fwdZ = -Math.cos(camYaw);
        const rightX = Math.cos(camYaw);
        const rightZ = -Math.sin(camYaw);
        const stepX = (rightX * dx + fwdX * -dy) * 2.1;
        const stepZ = (rightZ * dx + fwdZ * -dy) * 2.1;
        if (firstPersonMode) {
          const c = clampRoom(pPos.x + stepX, pPos.z + stepZ);
          pPos.tx = c.x;
          pPos.tz = c.z;
          targetRing.position.set(c.x, 0.018, c.z);
          targetRing.visible = true;
        } else {
          overviewFocus.x = Math.max(-5.5, Math.min(5.5, overviewFocus.x + stepX * 1.4));
          overviewFocus.z = Math.max(-22.0, Math.min(22.0, overviewFocus.z + stepZ * 1.4));
        }
      });
    });

    const camToggleBtn = document.getElementById("pg-cam-toggle");
    if (camToggleBtn) {
      camToggleBtn.addEventListener("click", () => {
        if (firstPersonMode) {
          triggerMatrixFpToggle();
          return;
        }
        overviewMode = true;
        overviewFocus.x = 0.0;
        overviewFocus.z = -0.5;
        camDist = camDist > 30 ? 22.0 : 39.5;
        camPitch = camDist > 30 ? 0.88 : 0.80;
        camYaw = 0.48;
      });
    }

    window.__pgTeleport3D = teleportToStation;
    window.__pgTalkToPI = requestTalkToProfKang;
    window.__pgCycleCam = cycleCameraMode;
    window.__pgNotifyJobSubmit = (job) => {
      SoundFX.discover();
      const hpcNpc = npcObjs.find((n) => n.data.topic === "hpc");
      if (hpcNpc && job) {
        const ko = getState().lang === "ko";
        hpcNpc.setBubble(
          ko ? `잡 #${job.id} (${job.name}) 제출 완료!` : `Submitted Job #${job.id} (${job.name})!`,
          "#0369a1"
        );
        hpcNpc.bubbleTimer = 4.5;
      }
    };

    // =========================================================================
    // 6. Main 60 FPS Render Loop
    // =========================================================================
    let rafId = 0;
    let lastTs = performance.now();
    let walkClock = 0;
    let rackTick = 0;
    let minimapTick = 0;
    const walkVel = { x: 0, z: 0 };
    const minimapEl = document.getElementById("pg-minimap");
    const minimapCtx = minimapEl ? minimapEl.getContext("2d") : null;

    function drawMinimap(stNow) {
      if (!minimapCtx || !minimapEl) return;
      const w = minimapEl.width;
      const h = minimapEl.height;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const r = Math.min(cx, cy) - 4;
      const ctx = minimapCtx;
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();

      // Deep Obsidian GTA Radar Dial
      const bgGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      bgGrad.addColorStop(0, "rgba(15, 23, 42, 0.90)");
      bgGrad.addColorStop(1, "rgba(5, 10, 20, 0.96)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      const scalePx = 5.4;
      const refX = firstPersonMode ? pPos.x : overviewFocus.x;
      const refZ = firstPersonMode ? pPos.z : overviewFocus.z;

      ctx.save();
      ctx.translate(cx, cy);
      if (firstPersonMode) {
        ctx.rotate(-camYaw);
      }

      const toRX = (wx) => (wx - refX) * scalePx;
      const toRY = (wz) => (wz - refZ) * scalePx;

      // Subtle radar range rings
      ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
      ctx.lineWidth = 1;
      [30, 56].forEach((rr) => {
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Corridor & Foyer boundary
      const xL = toRX(-ROOM_W * 0.5);
      const xR = toRX(ROOM_W * 0.5);
      const zN = toRY(-ROOM_D * 0.5);
      const zS = toRY(ROOM_D * 0.5);
      ctx.fillStyle = "rgba(30, 58, 95, 0.36)";
      ctx.fillRect(xL, zN, xR - xL, zS - zN);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.65)";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(xL, zN, xR - xL, zS - zN);

      // Partition & Hangar Door at z = PARTITION_Z
      const py = toRY(PARTITION_Z);
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xL, py);
      ctx.lineTo(toRX(-2.1), py);
      ctx.moveTo(toRX(2.1), py);
      ctx.lineTo(xR, py);
      ctx.stroke();

      ctx.strokeStyle = labDoorOpen ? "#22c55e" : "#ef4444";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(toRX(-2.05), py);
      ctx.lineTo(toRX(2.05), py);
      ctx.stroke();

      // Research Station Blips
      const visitedList = stNow.pgVisitedZones || [];
      stations.forEach((s) => {
        const sx = toRX(gxToX(s.gx));
        const sy = toRY(gyToZ(s.gy));
        const isActive = stNow.pgStation === s.id;
        const isVisited = visitedList.includes(s.id);
        ctx.beginPath();
        ctx.arc(sx, sy, isActive ? 4.8 : isVisited ? 3.5 : 3.0, 0, Math.PI * 2);
        ctx.fillStyle = s.id === "pi" ? "#facc15" : isVisited ? "#4ade80" : s.accent || "#38bdf8";
        ctx.fill();
        if (isActive) {
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      });

      // NPC Dots
      npcObjs.forEach((no) => {
        if (no.mode === "held") return;
        ctx.beginPath();
        ctx.arc(toRX(no.wx), toRY(no.wz), no.data.role === "PI" ? 3.2 : 2.1, 0, Math.PI * 2);
        ctx.fillStyle = no.data.role === "PI" ? "#fde047" : no.mode === "squad" ? "#22c55e" : "rgba(226, 232, 240, 0.78)";
        ctx.fill();
      });

      ctx.restore();

      // Forward View Cone & Player Center Chevron (always points UP relative to radar orientation)
      if (firstPersonMode) {
        ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r * 0.65, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = "#38bdf8";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 7);
      ctx.lineTo(cx + 5.2, cy + 5.5);
      ctx.lineTo(cx, cy + 2.6);
      ctx.lineTo(cx - 5.2, cy + 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      // Crisp outer ring & orbiting North marker
      ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      const northAng = (firstPersonMode ? -camYaw : 0) - Math.PI / 2;
      const nx = cx + Math.cos(northAng) * (r - 2);
      const ny = cy + Math.sin(northAng) * (r - 2);
      ctx.fillStyle = "#050a14";
      ctx.beginPath();
      ctx.arc(nx, ny, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 8px JetBrains Mono, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("N", nx, ny + 0.5);
    }

    function animate(now) {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const tSec = now * 0.001;
      const st = getState();

      stepMatrixRain(now);

      if (st.lang !== lastLang) {
        lastLang = st.lang;
        const koNow = st.lang === "ko";
        syncPikminHudBadge();
        syncFpHudButton();
        if (doorPromptSprite.userData.setLabel) {
          doorPromptSprite.userData.setLabel(koNow ? "문을 클릭해 연구실 입장" : "CLICK DOOR TO OPEN");
        }
        npcObjs.forEach((no) => {
          if (no.av.nameSprite.userData.setLabel) {
            no.av.nameSprite.userData.setLabel(formatNpcLabel(no.data, koNow));
          }
          no.lastAutoQuoteIdx = -1;
          const lines = koNow && no.data.quotesKo ? no.data.quotesKo : no.data.quotes;
          no.setBubble(lines[0], no.data.color || "#0284c7");
        });
        alumniObjs.forEach((ao) => {
          ao.plaqueMat.map = koNow ? ao.plaqueTexKo : ao.plaqueTexEn;
          ao.plaqueMat.needsUpdate = true;
          ao.setBubble((koNow ? ao.data.quotesKo : ao.data.quotesEn)[0], "#eab308");
        });
        stationSigns.forEach(({ sprite, st: stDef }) => {
          if (sprite.userData.setLabel) {
            sprite.userData.setLabel(koNow ? stDef.shortKo : stDef.shortEn);
          }
        });
      }

      playerRingMat.color.setHex(st.pgCoffeeBoost ? 0xf59e0b : 0x005a9c);

      let inFwd = -dpadHold.y;
      let inRight = dpadHold.x;
      if (keysDown.has("w") || keysDown.has("arrowup")) inFwd += 1;
      if (keysDown.has("s") || keysDown.has("arrowdown")) inFwd -= 1;
      if (keysDown.has("d") || keysDown.has("arrowright")) inRight += 1;
      if (keysDown.has("a") || keysDown.has("arrowleft")) inRight -= 1;

      const isSprinting = Boolean((keysDown.has("shift") || st.pgCoffeeBoost) && (inFwd !== 0 || inRight !== 0));
      const speed = keysDown.has("shift") ? 7.8 : st.pgCoffeeBoost ? 7.2 : 4.6;
      let moving = false;

      if (pPos.y > 0 || pPos.vy !== 0) {
        pPos.y += pPos.vy * dt;
        pPos.vy -= 18.5 * dt;
        if (pPos.y <= 0) {
          pPos.y = 0;
          pPos.vy = 0;
        }
      }

      // Smooth Hydraulic Hangar Double Steel Sliding Door Animation!
      if (labDoorOpen && doorSlide < 1.0) {
        doorSlide = Math.min(1.0, doorSlide + dt * 1.15);
        const ease = 1 - Math.pow(1 - doorSlide, 3);
        leftDoorLeaf.position.x = -1.155 - ease * 2.26;
        rightDoorLeaf.position.x = 1.155 + ease * 2.26;
        if (queuedStationAfterDoor && doorSlide > 0.55) {
          const nextId = queuedStationAfterDoor;
          queuedStationAfterDoor = null;
          teleportToStation(nextId);
        }
      } else if (!labDoorOpen && doorPromptSprite.visible) {
        doorPromptSprite.position.y = 3.40 + Math.sin(tSec * 3.4) * 0.05;
      }

      if (!firstPersonMode) {
        walkVel.x = 0;
        walkVel.z = 0;
        // In 3rd-person overhead whole-lab mode, keep 'me' hidden and let directional input pan the overhead camera!
        playerAv.root.visible = false;
        targetRing.visible = false;
        if (inFwd !== 0 || inRight !== 0) {
          const fwdX = -Math.sin(camYaw);
          const fwdZ = -Math.cos(camYaw);
          const rightX = Math.cos(camYaw);
          const rightZ = -Math.sin(camYaw);
          let vx = fwdX * inFwd + rightX * inRight;
          let vz = fwdZ * inFwd + rightZ * inRight;
          const len = Math.hypot(vx, vz) || 1;
          vx /= len;
          vz /= len;
          const panSpeed = 12.5;
          overviewFocus.x = Math.max(-5.5, Math.min(5.5, overviewFocus.x + vx * panSpeed * dt));
          overviewFocus.z = Math.max(-22.0, Math.min(22.0, overviewFocus.z + vz * panSpeed * dt));
        }
      } else if (inFwd !== 0 || inRight !== 0) {
        queuedStationAfterDoor = null;
        const fwdX = -Math.sin(camYaw);
        const fwdZ = -Math.cos(camYaw);
        const rightX = Math.cos(camYaw);
        const rightZ = -Math.sin(camYaw);
        let vx = fwdX * inFwd + rightX * inRight;
        let vz = fwdZ * inFwd + rightZ * inRight;
        const len = Math.hypot(vx, vz) || 1;
        vx = (vx / len) * speed;
        vz = (vz / len) * speed;
        const blend = Math.min(1, dt * 14);
        walkVel.x += (vx - walkVel.x) * blend;
        walkVel.z += (vz - walkVel.z) * blend;
        const c = clampRoom(pPos.x + walkVel.x * dt, pPos.z + walkVel.z * dt);
        pPos.x = c.x;
        pPos.z = c.z;
        pPos.tx = c.x;
        pPos.tz = c.z;
        pPos.facing = Math.atan2(walkVel.x, walkVel.z);
        targetRing.visible = false;
        moving = true;
      } else {
        const dx = pPos.tx - pPos.x;
        const dz = pPos.tz - pPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.06) {
          walkVel.x = 0;
          walkVel.z = 0;
          const step = Math.min(dist, speed * dt);
          const c = clampRoom(pPos.x + (dx / dist) * step, pPos.z + (dz / dist) * step);
          pPos.x = c.x;
          pPos.z = c.z;
          pPos.facing = Math.atan2(dx, dz);
          moving = true;
          if (queuedStationAfterDoor && pPos.z < PARTITION_Z - 0.6) {
            const nextId = queuedStationAfterDoor;
            queuedStationAfterDoor = null;
            teleportToStation(nextId);
          }
        } else {
          targetRing.visible = false;
          // Smooth inertia coast-down when releasing WASD / D-pad
          const damp = Math.max(0, 1 - dt * 11);
          walkVel.x *= damp;
          walkVel.z *= damp;
          if (Math.hypot(walkVel.x, walkVel.z) > 0.12) {
            const c = clampRoom(pPos.x + walkVel.x * dt, pPos.z + walkVel.z * dt);
            pPos.x = c.x;
            pPos.z = c.z;
            pPos.tx = c.x;
            pPos.tz = c.z;
            moving = true;
          } else {
            walkVel.x = 0;
            walkVel.z = 0;
          }
        }
      }

      playerAv.root.visible = camMode === "chase";
      playerAv.root.position.set(pPos.x, pPos.y, pPos.z);
      playerAv.nameSprite.position.set(0, heldNpc ? 0.34 : 1.78, heldNpc ? 0.38 : 0);
      let diffAng = pPos.facing - playerAv.bodyPivot.rotation.y;
      while (diffAng > Math.PI) diffAng -= Math.PI * 2;
      while (diffAng < -Math.PI) diffAng += Math.PI * 2;
      playerAv.bodyPivot.rotation.y += diffAng * Math.min(1, dt * 12);
      const bankTarget = moving ? Math.max(-0.18, Math.min(0.18, -diffAng * 0.25)) : 0;
      playerAv.bodyPivot.rotation.z += (bankTarget - playerAv.bodyPivot.rotation.z) * Math.min(1, dt * 10);
      const leanTarget = isSprinting ? 0.09 : moving ? 0.035 : 0;
      playerAv.bodyPivot.rotation.x += (leanTarget - playerAv.bodyPivot.rotation.x) * Math.min(1, dt * 10);

      if (moving) {
        walkClock += dt * (isSprinting ? 15.5 : 10.5);
        const sw = Math.sin(walkClock) * (isSprinting ? 0.64 : 0.52);
        playerAv.legL.rotation.x = sw;
        playerAv.legR.rotation.x = -sw;
        if (heldNpc) {
          playerAv.armL.rotation.x = -2.85;
          playerAv.armR.rotation.x = -2.85;
        } else {
          playerAv.armL.rotation.x = -sw * 0.78;
          playerAv.armR.rotation.x = sw * 0.78;
        }
        playerAv.bodyPivot.position.y = pPos.y > 0.02 ? 0 : Math.abs(Math.cos(walkClock)) * 0.045;
      } else {
        playerAv.legL.rotation.x *= 0.85;
        playerAv.legR.rotation.x *= 0.85;
        if (heldNpc) {
          playerAv.armL.rotation.x += (-2.85 - playerAv.armL.rotation.x) * Math.min(1, dt * 14);
          playerAv.armR.rotation.x += (-2.85 - playerAv.armR.rotation.x) * Math.min(1, dt * 14);
        } else {
          playerAv.armL.rotation.x *= 0.85;
          playerAv.armR.rotation.x *= 0.85;
        }
        playerAv.bodyPivot.position.y = 0;
      }

      // Dynamic shadow frustum following active focus so shadows remain pin-sharp corridor-wide
      const shadowRefX = camMode === "aerial" ? overviewFocus.x : pPos.x;
      const shadowRefZ = camMode === "aerial" ? overviewFocus.z : pPos.z;
      sunLight.target.position.set(shadowRefX, 0, shadowRefZ);
      sunLight.position.set(shadowRefX - 10, 22, shadowRefZ + 10);
      sunLight.target.updateMatrixWorld();

      if (whistleAnim > 0) {
        whistleAnim = Math.max(0, whistleAnim - dt);
        const prog = 1 - whistleAnim / 0.48;
        const rad = 0.5 + prog * 5.8;
        whistleRing.position.set(pPos.x, 0.024, pPos.z);
        whistleRing.scale.set(rad, rad, 1);
        whistleRingMat.opacity = (1 - prog) * 0.72;
        if (whistleAnim <= 0) whistleRing.visible = false;
      }

      let nearId = null;
      let nearD = 3.8;
      stations.forEach((s) => {
        const d = Math.hypot(pPos.x - gxToX(s.gx), pPos.z - gyToZ(s.gy));
        const r = stationRings[s.id];
        if (r) {
          const active = st.pgStation === s.id;
          r.material.opacity = active ? 0.74 + Math.sin(tSec * 4) * 0.14 : 0.24;
          const sc = active ? 1.05 + Math.sin(tSec * 3) * 0.025 : 1.0;
          r.scale.set(sc, sc, 1);
        }
        if (d < nearD) {
          nearD = d;
          nearId = s.id;
        }
      });
      if (nearId && nearId !== st.pgStation && moving) {
        if (onExploreZone && onExploreZone(nearId)) {
          SoundFX.discover();
        }
        onSelectStation(nearId);
      }

      // Queued face-to-face walk-up talk when user directly clicked Prof. Kang from further back in the room
      if (queuedTalkToPI && firstPersonMode && !matrixTransitioning && labDoorOpen && pPos.z < PARTITION_Z) {
        const piObj = npcObjs.find((n) => n.data.role === "PI");
        if (piObj && Math.hypot(pPos.x - piObj.wx, pPos.z - piObj.wz) <= 4.2) {
          openDreamWakeModal();
        }
      }

      if (kgGraphGrp) {
        kgGraphGrp.rotation.y = tSec * 0.55;
        kgGraphGrp.position.y = 1.66 + Math.sin(tSec * 2.1) * 0.06;
      }

      if (stationRings._holoCard) {
        const strainScale = st.pgLmoStrain === "+2" ? 1.12 : st.pgLmoStrain === "-2" ? 0.90 : 1.0;
        stationRings._holoCard.scale.set(strainScale, 1.0, strainScale);
        stationRings._holoCard.rotation.y = tSec * 0.55;
        stationRings._holoCard.position.y = 1.60 + Math.sin(tSec * 2.2) * 0.05;
      }
      const lmoHopSpeed = st.pgDiffusion
        ? st.pgLmoStrain === "+2"
          ? 2.8
          : st.pgLmoStrain === "-2"
          ? 1.25
          : 2.05
        : 0.2;
      holoOrbs.forEach((o) => {
        const ang = tSec * lmoHopSpeed + (o.idx * Math.PI * 2) / 6;
        o.mesh.position.set(
          o.cx + Math.cos(ang) * 0.84,
          1.54 + Math.sin(ang * 2.0 + o.idx) * 0.22,
          o.cz + Math.sin(ang) * 0.84
        );
      });

      if (sacSpinGrp) {
        sacSpinGrp.rotation.y = tSec * 0.48;
        sacSpinGrp.position.y = 1.56 + Math.sin(tSec * 2.4 + 1.0) * 0.05;
        const spinRate = st.pgSacSpinAnim ? (st.pgSacSite === "mnn4_spin" ? 2.6 : 1.7) : 0.15;
        if (sacSpinGrp.userData.sr1) sacSpinGrp.userData.sr1.rotation.z = tSec * spinRate;
        if (sacSpinGrp.userData.sr2) sacSpinGrp.userData.sr2.rotation.x = tSec * spinRate * 1.2;
      }

      if (limeLiquidMat) {
        const wantCol = st.pgLimeSystem === "carbonate" ? 0xf59e0b : st.pgLimeSystem === "dielectric" ? 0x818cf8 : 0x38bdf8;
        limeLiquidMat.color.setHex(wantCol);
        limeLiquidMat.emissive.setHex(wantCol);
      }
      limeIonMeshes.forEach(({ mesh, idx }) => {
        const a = tSec * (st.pgLimeSystem === "lhce" ? 2.2 : 1.3) + idx * 0.9;
        mesh.position.set(
          0.52 + Math.cos(a) * 0.14,
          0.95 + ((Math.sin(a * 1.3 + idx) + 1) * 0.5) * 0.44,
          0.02 + Math.sin(a) * 0.14
        );
      });

      if (stationRings._drawRackSkin && now - rackTick > 130) {
        rackTick = now;
        stationRings._drawRackSkin(tSec * (0.6 + st.pgSlurmJobs.length * 0.25));
      }

      // Smooth 6-Axis Cobot Robotic Arm Animation (reacts live to Zone 02 controls!)
      const roboRate = (st.pgRobotTurbo ? 2.2 : 1.0) * (st.pgRobotMode === "mix" ? 1.45 : 1.0);
      const armSweep = Math.sin(tSec * 1.15 * roboRate);
      const armDip = Math.sin(tSec * 2.3 * roboRate);
      roboTurret.rotation.y = -0.55 + armSweep * (st.pgRobotMode === "dispense" ? 0.38 : 0.68);
      roboShoulder.rotation.z = -0.22 + armDip * 0.22;
      roboElbow.rotation.z = -0.28 - armDip * 0.28;
      roboWrist.rotation.z = -(roboShoulder.rotation.z + roboElbow.rotation.z);
      const gripOffset = 0.075 + Math.max(0, Math.cos(tSec * 2.3 * roboRate)) * 0.025;
      clawL.position.z = -gripOffset;
      clawR.position.z = gripOffset;

      // Find the SINGLE closest idle visible NPC so nearby researchers' speech bubbles NEVER overlap!
      const refX = firstPersonMode ? pPos.x : overviewFocus.x;
      const refZ = firstPersonMode ? pPos.z : overviewFocus.z;
      const trigDist = firstPersonMode ? 5.6 : 7.8;
      let closestIdleNpc = null;
      let closestIdleDist = trigDist;
      npcObjs.forEach((no) => {
        if (no.mode !== "idle" || no.bubbleTimer > 0) return;
        if (firstPersonMode && isBlockedByClosedPartition(no.wx, no.wz)) return;
        const d = Math.hypot(refX - no.wx, refZ - no.wz);
        if (d < closestIdleDist) {
          closestIdleDist = d;
          closestIdleNpc = no;
        }
      });

      // Update all Smooth 3D NPCs
      npcObjs.forEach((no) => {
        const isPikminActive = no.mode !== "idle";
        const targetSp = isPikminActive ? 1.0 : 0.0;
        no.sproutScale += (targetSp - no.sproutScale) * Math.min(1, dt * 14);
        no.sprout.visible = no.sproutScale > 0.03;
        if (no.sprout.visible) {
          const sp = no.sproutScale;
          no.sprout.scale.set(sp, sp * (no.sxScale / no.syScale), sp);
          no.sprout.rotation.z = Math.sin(tSec * 5.5 + no.idx) * 0.14;
        }
        const sy = no.syScale || 1.5;
        const isPI = no.data.role === "PI";
        const distToCam = Math.hypot(camera.position.x - no.wx, camera.position.z - no.wz);
        const labelMult = firstPersonMode ? Math.min(1.0, Math.max(0.42, distToCam / 5.2)) : 1.52;
        const bubbleMult = firstPersonMode ? Math.min(1.0, Math.max(0.38, distToCam / 5.5)) : 1.48;
        if (no.av.nameSprite.userData.baseSX) {
          no.av.nameSprite.scale.set(
            no.av.nameSprite.userData.baseSX * labelMult,
            no.av.nameSprite.userData.baseSY * labelMult,
            1
          );
        }
        if (no.bubble.userData.baseSX) {
          no.bubble.scale.set(
            no.bubble.userData.baseSX * bubbleMult,
            no.bubble.userData.baseSY * bubbleMult,
            1
          );
        }
        no.av.nameSprite.position.y = isPI
          ? 2.24 + no.sproutScale * 0.28
          : (1.30 + (firstPersonMode ? 0 : 0.14) + no.sproutScale * 0.26) * sy;
        no.bubble.position.y = isPI
          ? 2.86 + no.sproutScale * 0.30
          : (1.76 + (firstPersonMode ? 0 : 0.30) + no.sproutScale * 0.28) * sy;

        if (no.bubbleTimer > 0) {
          no.bubbleTimer = Math.max(0, no.bubbleTimer - dt);
        }

        if (no.mode !== "idle") {
          no.av.bodyPivot.rotation.z *= 0.82;
          if (no.av.headGroup) {
            no.av.headGroup.rotation.x *= 0.82;
            no.av.headGroup.rotation.y *= 0.82;
            no.av.headGroup.rotation.z *= 0.82;
          }
        }
        if (no.mode === "dragged") {
          no.av.root.position.set(no.wx, no.wy + Math.sin(tSec * 9) * 0.05, no.wz);
          no.av.bodyPivot.position.y = 0;
          no.av.bodyPivot.rotation.y += dt * 2.2;
          const kick = Math.sin(tSec * 20 + no.idx) * 0.58;
          no.av.legL.rotation.x = kick;
          no.av.legR.rotation.x = -kick;
          no.av.armL.rotation.x = -2.6;
          no.av.armR.rotation.x = -2.6;
          no.bubble.visible = true;
        } else if (no.mode === "hop_to_hand") {
          no.arcT += dt;
          const u = Math.min(1, no.arcT / no.arcDur);
          const fpFwdX = -Math.sin(camYaw);
          const fpFwdZ = -Math.cos(camYaw);
          const fpRightX = Math.cos(camYaw);
          const fpRightZ = -Math.sin(camYaw);
          const handX = firstPersonMode
            ? pPos.x + fpFwdX * 0.95 + fpRightX * 0.44
            : pPos.x + Math.sin(pPos.facing) * 0.10;
          const handZ = firstPersonMode
            ? pPos.z + fpFwdZ * 0.95 + fpRightZ * 0.44
            : pPos.z + Math.cos(pPos.facing) * 0.10;
          const handY = firstPersonMode ? 0.56 : 1.58;
          no.wx = no.sx + (handX - no.sx) * u;
          no.wz = no.sz + (handZ - no.sz) * u;
          no.wy = no.sy + (handY - no.sy) * u + 4 * 0.90 * u * (1 - u);
          no.av.root.position.set(no.wx, no.wy, no.wz);
          no.av.bodyPivot.rotation.y = firstPersonMode ? camYaw - 0.35 : pPos.facing;
          const kick = Math.sin(tSec * 18) * 0.52;
          no.av.legL.rotation.x = kick;
          no.av.legR.rotation.x = -kick;
          no.av.armL.rotation.x = -2.3;
          no.av.armR.rotation.x = -2.3;
          no.bubble.visible = no.bubbleTimer > 0;
          if (u >= 1) {
            no.mode = "held";
          }
        } else if (no.mode === "held") {
          const bob = moving ? Math.abs(Math.cos(walkClock)) * 0.05 : Math.sin(tSec * 3.2) * 0.025;
          if (firstPersonMode) {
            const fpFwdX = -Math.sin(camYaw);
            const fpFwdZ = -Math.cos(camYaw);
            const fpRightX = Math.cos(camYaw);
            const fpRightZ = -Math.sin(camYaw);
            no.wx = pPos.x + fpFwdX * 0.95 + fpRightX * 0.44;
            no.wz = pPos.z + fpFwdZ * 0.95 + fpRightZ * 0.44;
            no.wy = 0.56 + bob;
            no.av.bodyPivot.rotation.y = camYaw - 0.35;
          } else {
            no.wx = pPos.x + Math.sin(pPos.facing) * 0.10;
            no.wz = pPos.z + Math.cos(pPos.facing) * 0.10;
            no.wy = 1.58 + bob;
            no.av.bodyPivot.rotation.y = playerAv.bodyPivot.rotation.y;
          }
          no.av.root.position.set(no.wx, no.wy, no.wz);
          no.av.bodyPivot.position.y = 0;
          const kick = Math.sin(tSec * 14 + no.idx) * 0.42;
          no.av.legL.rotation.x = kick;
          no.av.legR.rotation.x = -kick;
          no.av.armL.rotation.x = -0.5 + Math.sin(tSec * 6) * 0.22;
          no.av.armR.rotation.x = -0.5 - Math.sin(tSec * 6) * 0.22;
          no.bubble.visible = no.bubbleTimer > 0;
        } else if (no.mode === "squad") {
          const sqIdx = squadList.indexOf(no);
          const leaderX = sqIdx <= 0 ? pPos.x : squadList[sqIdx - 1].wx;
          const leaderZ = sqIdx <= 0 ? pPos.z : squadList[sqIdx - 1].wz;
          const spacing = sqIdx <= 0 ? 1.55 : 1.22;
          const dx = leaderX - no.wx;
          const dz = leaderZ - no.wz;
          const dist = Math.hypot(dx, dz);
          if (dist > spacing) {
            const moveStep = Math.min(dist - spacing, (st.pgCoffeeBoost ? 7.8 : 5.4) * dt);
            no.wx += (dx / dist) * moveStep;
            no.wz += (dz / dist) * moveStep;
            no.av.bodyPivot.rotation.y = Math.atan2(dx, dz);
            no.walkPhase += dt * 15;
            const sw = Math.sin(no.walkPhase) * 0.55;
            no.av.legL.rotation.x = sw;
            no.av.legR.rotation.x = -sw;
            no.av.armL.rotation.x = -sw * 0.7;
            no.av.armR.rotation.x = sw * 0.7;
            no.av.bodyPivot.position.y = Math.abs(Math.cos(no.walkPhase)) * 0.045;
          } else {
            no.av.legL.rotation.x *= 0.82;
            no.av.legR.rotation.x *= 0.82;
            no.av.armL.rotation.x *= 0.82;
            no.av.armR.rotation.x *= 0.82;
            no.av.bodyPivot.position.y = Math.sin(tSec * 3.2 + no.idx) * 0.012;
          }
          no.wy = 0;
          no.av.root.position.set(no.wx, 0, no.wz);
          no.bubble.visible = no.bubbleTimer > 0;
        } else if (no.mode === "thrown") {
          no.arcT += dt;
          const u = Math.min(1, no.arcT / no.arcDur);
          no.wx = no.sx + (no.tx - no.sx) * u;
          no.wz = no.sz + (no.tz - no.sz) * u;
          no.wy = no.sy * (1 - u) + 4 * no.peakH * u * (1 - u);
          no.av.root.position.set(no.wx, Math.max(0, no.wy), no.wz);
          no.av.bodyPivot.rotation.y += dt * 10.0;
          no.av.legL.rotation.x = 0.55;
          no.av.legR.rotation.x = -0.55;
          no.av.armL.rotation.x = -2.5;
          no.av.armR.rotation.x = -2.5;
          no.bubble.visible = true;
          if (u >= 1) {
            no.wy = 0;
            no.av.root.position.set(no.wx, 0, no.wz);
            no.av.legL.rotation.x = 0;
            no.av.legR.rotation.x = 0;
            no.av.armL.rotation.x = 0;
            no.av.armR.rotation.x = 0;
            no.mode = "idle";
            checkStationWorkReaction(no);
          }
        } else {
          if (no.bubbleTimer > 0) {
            no.bubble.visible = true;
          } else {
            const showNear = no === closestIdleNpc;
            if (showNear) {
              const quotePool =
                st.lang === "ko" && no.data.quotesKo ? no.data.quotesKo : no.data.quotes;
              const qIdx = Math.floor(tSec * 0.22 + no.idx) % quotePool.length;
              if (no.lastAutoQuoteIdx !== qIdx) {
                no.lastAutoQuoteIdx = qIdx;
                no.setBubble(quotePool[qIdx], no.data.color || "#0284c7");
              }
            }
            no.bubble.visible = showNear;
          }
          const seed = no.motionSeed || 0;
          const style = no.motionStyle || 0;
          const armLerp = Math.min(1, dt * 7);
          const turnToward = (targetYaw, rate) => {
            let diff = targetYaw - no.av.bodyPivot.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            no.av.bodyPivot.rotation.y += diff * Math.min(1, dt * rate);
          };

          if (no.summonTarget) {
            no.summonTimer = Math.max(0, no.summonTimer - dt);
            const sdx = no.summonTarget.x - no.wx;
            const sdz = no.summonTarget.z - no.wz;
            const sdist = Math.hypot(sdx, sdz);
            const distPlayer = Math.hypot(pPos.x - no.wx, pPos.z - no.wz);

            if (sdist > 0.24) {
              const runStep = Math.min(sdist, 4.9 * dt);
              no.wx += (sdx / sdist) * runStep;
              no.wz += (sdz / sdist) * runStep;
              no.av.root.position.set(no.wx, 0, no.wz);
              turnToward(Math.atan2(sdx, sdz), 9.5);
              no.walkPhase += dt * 15;
              const sw = Math.sin(no.walkPhase) * 0.62;
              no.av.legL.rotation.x = sw;
              no.av.legR.rotation.x = -sw;
              no.av.armL.rotation.x = -sw * 0.78;
              no.av.armR.rotation.x = sw * 0.78;
              no.av.armL.rotation.z += (0.24 - no.av.armL.rotation.z) * armLerp;
              no.av.armR.rotation.z += (-0.24 - no.av.armR.rotation.z) * armLerp;
              no.av.bodyPivot.position.y = Math.abs(Math.cos(no.walkPhase)) * 0.05;
              no.av.bodyPivot.rotation.z *= 0.85;
              if (no.av.headGroup) {
                no.av.headGroup.rotation.y *= 0.85;
                no.av.headGroup.rotation.x += (0.08 - no.av.headGroup.rotation.x) * armLerp;
                no.av.headGroup.rotation.z *= 0.85;
              }
            } else {
              // Arrived beside clicked topic station -> face the player and greet!
              turnToward(Math.atan2(pPos.x - no.wx, pPos.z - no.wz), 8.0);
              no.av.legL.rotation.x *= 0.82;
              no.av.legR.rotation.x *= 0.82;
              no.av.bodyPivot.position.y = Math.abs(Math.sin(tSec * 3.8 + seed)) * 0.026;
              no.av.bodyPivot.rotation.z = Math.sin(tSec * 1.8 + seed) * 0.032;
              if (no.av.headGroup) {
                no.av.headGroup.rotation.y += (Math.sin(tSec * 1.5 + seed) * 0.08 - no.av.headGroup.rotation.y) * armLerp;
                no.av.headGroup.rotation.x += (Math.sin(tSec * 4.5 + seed) * 0.10 - no.av.headGroup.rotation.x) * armLerp;
                no.av.headGroup.rotation.z += (Math.sin(tSec * 1.2 + seed) * 0.05 - no.av.headGroup.rotation.z) * armLerp;
              }
              no.av.armR.rotation.x += (-2.25 - no.av.armR.rotation.x) * armLerp;
              no.av.armR.rotation.z += ((-0.35 + Math.sin(tSec * 8.5 + seed) * 0.28) - no.av.armR.rotation.z) * armLerp;
              no.av.armL.rotation.x += (Math.sin(tSec * 2.4 + seed) * 0.14 - no.av.armL.rotation.x) * armLerp;
              no.av.armL.rotation.z += (0.24 - no.av.armL.rotation.z) * armLerp;
              if (no.summonTimer <= 0 && distPlayer >= 4.2) {
                no.summonTarget = null;
              }
            }
          } else if (no.patrolPoints && no.patrolPoints.length > 0) {
            const distPlayer = Math.hypot(pPos.x - no.wx, pPos.z - no.wz);
            const nearPlayer = firstPersonMode && distPlayer < 3.8;
            if (no.patrolPause > 0 || nearPlayer) {
              if (!nearPlayer) no.patrolPause = Math.max(0, no.patrolPause - dt);
              const targetYaw = nearPlayer
                ? Math.atan2(pPos.x - no.wx, pPos.z - no.wz)
                : no.baseYaw + Math.sin(tSec * 0.65 + seed) * 0.24;
              turnToward(targetYaw, 4.5);

              const isSpeaking = no.bubble.visible;
              const bounceAmp = isSpeaking ? 0.032 : nearPlayer ? 0.024 : 0.018;
              const bounceSpd = isSpeaking ? 4.4 : 2.5 + style * 0.25;
              no.av.bodyPivot.position.y = Math.abs(Math.sin(tSec * bounceSpd + seed)) * bounceAmp;
              no.av.bodyPivot.rotation.z = Math.sin(tSec * 1.45 + seed) * 0.04;
              const stepShift = Math.sin(tSec * 1.45 + seed) * 0.09;
              no.av.legL.rotation.x += (stepShift - no.av.legL.rotation.x) * armLerp;
              no.av.legR.rotation.x += (-stepShift - no.av.legR.rotation.x) * armLerp;

              if (no.av.headGroup) {
                const headY = nearPlayer ? Math.sin(tSec * 1.6 + seed) * 0.09 : Math.sin(tSec * 0.95 + seed * 1.4) * 0.25;
                const headX = isSpeaking ? Math.sin(tSec * 5.2 + seed) * 0.11 : Math.sin(tSec * 1.8 + seed) * 0.06;
                const headZ = Math.sin(tSec * 1.15 + seed * 0.7) * 0.07;
                no.av.headGroup.rotation.y += (headY - no.av.headGroup.rotation.y) * armLerp;
                no.av.headGroup.rotation.x += (headX - no.av.headGroup.rotation.x) * armLerp;
                no.av.headGroup.rotation.z += (headZ - no.av.headGroup.rotation.z) * armLerp;
              }

              let tLX = 0;
              let tRX = 0;
              let tLZ = 0.24;
              let tRZ = -0.24;
              if (nearPlayer) {
                tRX = -2.25;
                tRZ = -0.35 + Math.sin(tSec * 8.5 + seed) * 0.28;
                tLX = Math.sin(tSec * 2.4 + seed) * 0.14;
              } else if (isSpeaking) {
                tLX = -0.45 + Math.sin(tSec * 5.0 + seed) * 0.24;
                tRX = -0.45 + Math.cos(tSec * 4.8 + seed) * 0.24;
              } else if (style === 0) {
                tLX = -0.58 + Math.sin(tSec * 4.2 + seed) * 0.14;
                tRX = -0.58 + Math.cos(tSec * 4.5 + seed) * 0.14;
              } else if (style === 1) {
                tLX = Math.sin(tSec * 2.1 + seed) * 0.26;
                tRX = -Math.sin(tSec * 2.1 + seed) * 0.26;
              } else if (style === 2) {
                tRX = -0.82 + Math.sin(tSec * 2.4 + seed) * 0.10;
                tLX = 0.12 + Math.sin(tSec * 1.6 + seed) * 0.08;
              } else {
                const waveBurst = Math.sin(tSec * 0.8 + seed) > 0.74;
                tRX = waveBurst ? -1.95 : Math.sin(tSec * 2.6 + seed) * 0.22;
                tRZ = waveBurst ? -0.32 + Math.sin(tSec * 8.0) * 0.22 : -0.24;
                tLX = -Math.sin(tSec * 2.6 + seed) * 0.20;
              }
              no.av.armL.rotation.x += (tLX - no.av.armL.rotation.x) * armLerp;
              no.av.armR.rotation.x += (tRX - no.av.armR.rotation.x) * armLerp;
              no.av.armL.rotation.z += (tLZ - no.av.armL.rotation.z) * armLerp;
              no.av.armR.rotation.z += (tRZ - no.av.armR.rotation.z) * armLerp;
            } else {
              const wp = no.patrolPoints[no.patrolIdx];
              const pdx = wp.x - no.wx;
              const pdz = wp.z - no.wz;
              const pdist = Math.hypot(pdx, pdz);
              if (pdist > 0.18) {
                const walkStep = Math.min(pdist, 1.65 * dt);
                no.wx += (pdx / pdist) * walkStep;
                no.wz += (pdz / pdist) * walkStep;
                no.av.root.position.set(no.wx, 0, no.wz);
                turnToward(Math.atan2(pdx, pdz), 5.5);
                no.walkPhase += dt * 9.5;
                const sw = Math.sin(no.walkPhase) * 0.44;
                no.av.legL.rotation.x = sw;
                no.av.legR.rotation.x = -sw;
                no.av.armL.rotation.x = -sw * 0.65;
                no.av.armR.rotation.x = sw * 0.65;
                no.av.armL.rotation.z += (0.24 - no.av.armL.rotation.z) * armLerp;
                no.av.armR.rotation.z += (-0.24 - no.av.armR.rotation.z) * armLerp;
                no.av.bodyPivot.position.y = Math.abs(Math.cos(no.walkPhase)) * 0.032;
                no.av.bodyPivot.rotation.z *= 0.85;
                if (no.av.headGroup) {
                  no.av.headGroup.rotation.y += (Math.sin(tSec * 0.9 + seed) * 0.14 - no.av.headGroup.rotation.y) * armLerp;
                  no.av.headGroup.rotation.x += (Math.sin(tSec * 2.2 + seed) * 0.04 - no.av.headGroup.rotation.x) * armLerp;
                  no.av.headGroup.rotation.z *= 0.85;
                }
              } else {
                no.patrolIdx = (no.patrolIdx + 1) % no.patrolPoints.length;
                no.patrolPause = 2.0 + ((no.idx * 7 + no.patrolIdx * 3) % 5) * 0.55;
              }
            }
          } else {
            // PI Office: stays reliably at PI desk with dignified breathing, nodding & welcoming hand gesture
            const distPlayer = Math.hypot(pPos.x - no.wx, pPos.z - no.wz);
            const nearPlayer = firstPersonMode && distPlayer < 5.2;
            const isSpeaking = no.bubble.visible;
            const targetYaw = nearPlayer
              ? Math.atan2(pPos.x - no.wx, pPos.z - no.wz)
              : no.baseYaw + Math.sin(tSec * 0.55 + seed) * 0.14;
            turnToward(targetYaw, 4.0);
            no.av.legL.rotation.x *= 0.85;
            no.av.legR.rotation.x *= 0.85;
            no.av.bodyPivot.position.y = Math.abs(Math.sin(tSec * 2.2 + seed)) * 0.016;
            no.av.bodyPivot.rotation.z = Math.sin(tSec * 1.2 + seed) * 0.022;
            if (no.av.headGroup) {
              no.av.headGroup.rotation.y += (Math.sin(tSec * 0.9 + seed) * 0.12 - no.av.headGroup.rotation.y) * armLerp;
              no.av.headGroup.rotation.x += ((isSpeaking ? Math.sin(tSec * 4.2 + seed) * 0.10 : Math.sin(tSec * 1.6 + seed) * 0.05) - no.av.headGroup.rotation.x) * armLerp;
              no.av.headGroup.rotation.z *= 0.85;
            }
            const piRX = nearPlayer || isSpeaking ? -0.68 + Math.sin(tSec * 3.4 + seed) * 0.16 : Math.sin(tSec * 1.6 + seed) * 0.08;
            const piLX = nearPlayer || isSpeaking ? -0.28 + Math.cos(tSec * 2.6 + seed) * 0.10 : -Math.sin(tSec * 1.6 + seed) * 0.08;
            const piRZ = nearPlayer || isSpeaking ? -0.36 : -0.24;
            no.av.armR.rotation.x += (piRX - no.av.armR.rotation.x) * armLerp;
            no.av.armL.rotation.x += (piLX - no.av.armL.rotation.x) * armLerp;
            no.av.armR.rotation.z += (piRZ - no.av.armR.rotation.z) * armLerp;
            no.av.armL.rotation.z += (0.24 - no.av.armL.rotation.z) * armLerp;
          }
        }
      });

      // Wall-Mounted Alumni Hall of Fame animation (show only 1 closest idle plaque bubble to avoid overlap!)
      let closestAlum = null;
      let closestAlumDist = 2.9;
      if (firstPersonMode && pPos.z >= PARTITION_Z) {
        alumniObjs.forEach((ao) => {
          if (ao.bubbleTimer > 0) return;
          const d = Math.hypot(pPos.x - ao.worldX, pPos.z - ao.worldZ);
          if (d < closestAlumDist) {
            closestAlumDist = d;
            closestAlum = ao;
          }
        });
      }
      alumniObjs.forEach((ao, idx) => {
        if (ao.bubbleTimer > 0) {
          ao.bubbleTimer = Math.max(0, ao.bubbleTimer - dt);
        }
        const showAlumNear = ao === closestAlum;
        if (showAlumNear && !ao.bubble.visible) {
          const ko = st.lang === "ko";
          ao.setBubble((ko ? ao.data.quotesKo : ao.data.quotesEn)[0], "#eab308");
        }
        ao.bubble.visible = ao.bubbleTimer > 0 || showAlumNear;

        if (ao.wiggleTimer > 0) {
          ao.wiggleTimer = Math.max(0, ao.wiggleTimer - dt);
          ao.figPivot.rotation.z = Math.sin(tSec * 22) * 0.08;
          ao.armR.rotation.z = -2.4 + Math.sin(tSec * 20) * 0.35;
          ao.tasselPivot.rotation.z = Math.sin(tSec * 24) * 0.45;
        } else {
          ao.figPivot.rotation.z *= 0.85;
          ao.armR.rotation.z += (-0.25 - ao.armR.rotation.z) * Math.min(1, dt * 10);
          ao.tasselPivot.rotation.z = Math.sin(tSec * 2.4 + idx) * 0.08;
        }
      });

      if (camMode === "chase") {
        const targetFov = isSprinting ? 61 : 56;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8);
          camera.updateProjectionMatrix();
        }
        const fwdX = -Math.sin(camYaw);
        const fwdZ = -Math.cos(camYaw);
        const rightX = Math.cos(camYaw);
        const rightZ = -Math.sin(camYaw);
        const pitchClamped = Math.max(-0.22, Math.min(0.58, fpPitch));
        const chaseDist = 3.25;
        const shoulderRight = 0.28;
        const focusX = pPos.x + rightX * shoulderRight;
        const focusZ = pPos.z + rightZ * shoulderRight;
        const focusY = 1.32 + pPos.y;
        const horizBack = chaseDist * Math.cos(pitchClamped);
        let desiredCamX = focusX - fwdX * horizBack;
        let desiredCamZ = focusZ - fwdZ * horizBack;
        const desiredCamY = Math.max(0.45, Math.min(WALL_H - 0.35, focusY + chaseDist * Math.sin(pitchClamped) + 0.32));

        desiredCamX = Math.max(-ROOM_W * 0.5 + 0.48, Math.min(ROOM_W * 0.5 - 0.48, desiredCamX));
        desiredCamZ = Math.max(-ROOM_D * 0.5 + 0.48, Math.min(ROOM_D * 0.5 - 0.48, desiredCamZ));
        if (!(labDoorOpen && doorSlide > 0.45)) {
          if (pPos.z >= PARTITION_Z && desiredCamZ < PARTITION_Z + 0.42) desiredCamZ = PARTITION_Z + 0.42;
          else if (pPos.z < PARTITION_Z && desiredCamZ > PARTITION_Z - 0.42) desiredCamZ = PARTITION_Z - 0.42;
        }
        camera.position.set(desiredCamX, desiredCamY, desiredCamZ);
        camera.lookAt(focusX + fwdX * 1.4, focusY - Math.sin(pitchClamped) * 0.45, focusZ + fwdZ * 1.4);
        ceilingGroup.visible = true;
        wallGroups.forEach((wg) => {
          wg.group.visible = true;
        });
      } else if (firstPersonMode) {
        const headBob = moving && pPos.y <= 0.02 ? Math.sin(walkClock * 2.0) * 0.032 : 0;
        const eyeY = 1.28 + pPos.y + headBob;
        const fwdX = -Math.sin(camYaw);
        const fwdZ = -Math.cos(camYaw);
        camera.position.set(pPos.x, eyeY, pPos.z);
        camera.lookAt(
          pPos.x + fwdX * Math.cos(fpPitch) * 6.0,
          eyeY + Math.sin(fpPitch) * 6.0,
          pPos.z + fwdZ * Math.cos(fpPitch) * 6.0
        );
        ceilingGroup.visible = true;
        wallGroups.forEach((wg) => {
          wg.group.visible = true;
        });
      } else {
        ceilingGroup.visible = false;
        playerAv.root.visible = false;
        const targetLookX = overviewFocus.x;
        const targetLookZ = overviewFocus.z;
        const targetLookY = 0.9;
        camLookCurrent.x += (targetLookX - camLookCurrent.x) * Math.min(1, dt * 8);
        camLookCurrent.y += (targetLookY - camLookCurrent.y) * Math.min(1, dt * 8);
        camLookCurrent.z += (targetLookZ - camLookCurrent.z) * Math.min(1, dt * 8);

        const horizR = camDist * Math.cos(camPitch);
        camera.position.set(
          camLookCurrent.x + Math.sin(camYaw) * horizR,
          camLookCurrent.y + camDist * Math.sin(camPitch),
          camLookCurrent.z + Math.cos(camYaw) * horizR
        );
        camera.lookAt(camLookCurrent);

        wallGroups.forEach((wg) => {
          const toCamX = camera.position.x - wg.center.x;
          const toCamZ = camera.position.z - wg.center.z;
          const dotInward = toCamX * wg.normal.x + toCamZ * wg.normal.z;
          wg.group.visible = dotInward > 0.8;
        });
      }

      if (now - minimapTick > 66) {
        minimapTick = now;
        drawMinimap(st);
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    }

    function handleVisibilityChange() {
      if (!document.hidden && rafId === 0) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(animate);
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    rafId = requestAnimationFrame(animate);

    return function cleanup3D() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      matrixTimers.forEach(clearTimeout);
      if (resizeObs) resizeObs.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      delete window.__pgTeleport3D;
      delete window.__pgTalkToPI;
      delete window.__pgCycleCam;
      delete window.__pgNotifyJobSubmit;
      if (envRT) envRT.dispose();
      disposables.forEach((d) => {
        if (d && typeof d.dispose === "function") d.dispose();
      });
      renderer.dispose();
    };
  };
})();
