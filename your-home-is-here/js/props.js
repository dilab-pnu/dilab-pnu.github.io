// Your Home Is Here — Extensible 3D Prop & Furniture Library (window.YHIHProps)
// Non-voxel detailed Three.js 3D models with world-space AABB colliders & lighting.

(function () {
  function jitterRgb(hex, seed, amp) {
    const num = parseInt(hex.replace("#", ""), 16);
    let r = (num >> 16) & 255;
    let g = (num >> 8) & 255;
    let b = num & 255;
    const n = Math.sin(seed * 12.9898) * 43758.5453;
    const d = ((n - Math.floor(n)) - 0.5) * 2 * (amp || 14);
    r = Math.max(0, Math.min(255, Math.round(r + d)));
    g = Math.max(0, Math.min(255, Math.round(g + d)));
    b = Math.max(0, Math.min(255, Math.round(b + d)));
    return `rgb(${r},${g},${b})`;
  }

  function makeCanvasTex(w, h, drawFn, repeatX, repeatY) {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(cv);
    if (repeatX || repeatY) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX || 1, repeatY || 1);
    }
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSharedMaterials() {
    const woodTex = makeCanvasTex(64, 128, (ctx, w, h) => {
      for (let x = 0; x < w; x++) {
        const grain = x % 6 === 0 ? "#4e271b" : x % 2 === 0 ? "#6e3927" : "#7d4330";
        for (let y = 0; y < h; y += 2) {
          ctx.fillStyle = jitterRgb(grain, x * 13 + y * 5, 10);
          ctx.fillRect(x, y, 1, 2);
        }
      }
    });
    const darkWoodTex = makeCanvasTex(64, 64, (ctx, w, h) => {
      for (let x = 0; x < w; x++) {
        const grain = x % 5 === 0 ? "#361b12" : "#4e281b";
        for (let y = 0; y < h; y += 2) {
          ctx.fillStyle = jitterRgb(grain, x * 17 + y * 9, 8);
          ctx.fillRect(x, y, 1, 2);
        }
      }
    });
    const plinthTex = makeCanvasTex(64, 64, (ctx, w, h) => {
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          ctx.fillStyle = jitterRgb("#e5e7eb", x * 19 + y * 11, 8);
          ctx.fillRect(x, y, 2, 2);
        }
      }
      ctx.fillStyle = "rgba(100,116,139,0.22)";
      ctx.fillRect(0, h - 6, w, 6);
    });
    const padTex = makeCanvasTex(
      128,
      128,
      (ctx, w, h) => {
        for (let y = 0; y < h; y += 2) {
          for (let x = 0; x < w; x += 2) {
            ctx.fillStyle = jitterRgb("#c9b99c", x * 7 + y * 23, 12);
            ctx.fillRect(x, y, 2, 2);
          }
        }
        ctx.strokeStyle = "rgba(100, 116, 139, 0.28)";
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, w - 2, h - 2);
      },
      4,
      2
    );
    const benchSlatTex = makeCanvasTex(128, 32, (ctx, w, h) => {
      for (let y = 0; y < h; y++) {
        const col = y % 7 === 0 ? "#b8bec6" : "#d9dfe5";
        for (let x = 0; x < w; x += 2) {
          ctx.fillStyle = jitterRgb(col, x * 11 + y * 29, 7);
          ctx.fillRect(x, y, 2, 1);
        }
      }
    });
    const roofTex = makeCanvasTex(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = "#3f2e28";
        ctx.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 8) {
          ctx.fillStyle = x % 16 === 0 ? "#2d201c" : "#4b3831";
          ctx.fillRect(x, 0, 5, h);
        }
      },
      6,
      3
    );

    const vendingFrontTex = makeCanvasTex(256, 512, (ctx, w, h) => {
      // Deep cobalt blue cabinet matching photo vending machine
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#144ea4");
      grad.addColorStop(0.55, "#0d3b80");
      grad.addColorStop(1, "#08285c");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Left vertical soda logo stripe
      ctx.fillStyle = "#061e46";
      ctx.fillRect(10, 14, 52, h - 28);
      // Circular tricolor wave badge
      ctx.save();
      ctx.translate(36, 92);
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fillStyle = "#e11d48";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0.15, Math.PI - 0.15);
      ctx.fillStyle = "#1d4ed8";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-19, -3, 38, 6);
      ctx.restore();

      // Stylized vertical lettering
      ctx.save();
      ctx.translate(36, 290);
      ctx.rotate(-Math.PI * 0.5);
      ctx.fillStyle = "#e0f2fe";
      ctx.font = "800 32px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("COLD SODA", 0, 0);
      ctx.restore();

      // Lit beverage display window
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(74, 24, 166, 260);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 4;
      ctx.strokeRect(74, 24, 166, 260);

      // 4 shelves of drink cans & bottles
      const canColors = ["#2563eb", "#0284c7", "#16a34a", "#dc2626", "#f59e0b", "#0d9488"];
      for (let row = 0; row < 4; row++) {
        const sy = 36 + row * 62;
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(80, sy + 44, 154, 6);
        for (let col = 0; col < 5; col++) {
          const cx = 86 + col * 29;
          ctx.fillStyle = canColors[(row * 5 + col) % canColors.length];
          ctx.fillRect(cx, sy + 8, 22, 34);
          ctx.fillStyle = "rgba(255,255,255,0.45)";
          ctx.fillRect(cx + 3, sy + 12, 5, 24);
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(cx, sy + 47, 22, 5);
        }
      }

      // Price LED & coin slot
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(184, 300, 52, 68);
      ctx.fillStyle = "#22c55e";
      ctx.font = "700 14px monospace";
      ctx.fillText("1200", 192, 320);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(204, 336, 12, 20);

      // Pickup flap chute
      ctx.fillStyle = "#040d1c";
      ctx.fillRect(76, 386, 160, 74);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 3;
      ctx.strokeRect(76, 386, 160, 74);
    });

    const vendingSideTex = makeCanvasTex(128, 256, (ctx, w, h) => {
      ctx.fillStyle = "#0d3b80";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#1e3a8a";
      ctx.fillRect(8, 8, w - 16, h - 16);
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.4, 32, 0, Math.PI * 2);
      ctx.fillStyle = "#e11d48";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.4, 32, 0.1, Math.PI - 0.1);
      ctx.fillStyle = "#0284c7";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(w * 0.5 - 31, h * 0.4 - 4, 62, 8);
    });

    const plaqueTex = makeCanvasTex(256, 96, (ctx, w, h) => {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 5;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 32px 'Noto Sans KR', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("흡연 구역", w * 0.5, 36);
      ctx.fillStyle = "#5eead4";
      ctx.font = "700 18px 'Inter', sans-serif";
      ctx.fillText("SMOKING AREA", w * 0.5, 68);
    });

    const pcScreenTex = makeCanvasTex(128, 80, (ctx, w, h) => {
      ctx.fillStyle = "#0b1520";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#0d9488";
      ctx.fillRect(0, 0, w, 12);
      ctx.fillStyle = "#5eead4";
      ctx.fillRect(10, 22, 48, 6);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(10, 34, 72, 4);
      ctx.fillRect(10, 42, 60, 4);
      ctx.fillRect(10, 50, 82, 4);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(10, 62, 42, 8);
      ctx.fillStyle = "#fde68a";
      ctx.fillRect(62, 62, 34, 8);
    });

    const blobShadowTex = makeCanvasTex(64, 64, (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.5);
      grad.addColorStop(0.0, "rgba(15, 23, 42, 0.52)");
      grad.addColorStop(0.55, "rgba(15, 23, 42, 0.24)");
      grad.addColorStop(1.0, "rgba(15, 23, 42, 0.0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    });

    const core = window.YHIHCore;
    const pbr = (preset, opts) =>
      core && typeof core.createPbrMaterial === "function"
        ? core.createPbrMaterial(preset, Object.assign({ unique: true }, opts || {}))
        : null;

    return {
      timberMat: pbr("wood_panel", { color: 0xb07c56 }) || new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.68, metalness: 0.03 }),
      darkTimberMat: pbr("dark_oak") || new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.64, metalness: 0.03 }),
      plinthMat: pbr("concrete_gray", { color: 0xe2e8f0 }) || new THREE.MeshStandardMaterial({ map: plinthTex, roughness: 0.88, metalness: 0.04 }),
      padMat: pbr("concrete_gray", { color: 0xd9cbb4, repU: 4, repV: 2 }) || new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.86, metalness: 0.02 }),
      benchSlatMat: pbr("planks", { color: 0xdbe2ea }) || new THREE.MeshStandardMaterial({ map: benchSlatTex, roughness: 0.62, metalness: 0.04 }),
      ironMat: pbr("dark_steel", { color: 0x3b4452, metalness: 0.78 }) || new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.42, metalness: 0.72, envMapIntensity: 1.15 }),
      roofMat: pbr("corrugated_roof", { repU: 5, repV: 2 }) || new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.80, metalness: 0.05 }),
      soffitMat: pbr("dark_oak", { side: THREE.DoubleSide }) || new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.72, metalness: 0.02, side: THREE.DoubleSide }),
      steelMat: pbr("brushed_steel") || new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.82, envMapIntensity: 1.25 }),
      darkSteelMat: pbr("dark_steel") || new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.36, metalness: 0.75, envMapIntensity: 1.15 }),
      lampGlowMat: new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
      vendingFrontMat: new THREE.MeshStandardMaterial({ map: vendingFrontTex, roughness: 0.26, metalness: 0.38, envMapIntensity: 1.3 }),
      vendingSideMat: new THREE.MeshStandardMaterial({ map: vendingSideTex, roughness: 0.28, metalness: 0.38, envMapIntensity: 1.25 }),
      plaqueMat: new THREE.MeshBasicMaterial({ map: plaqueTex }),
      oakMat: pbr("planks", { color: 0xdfc198 }) || new THREE.MeshStandardMaterial({ color: 0xc9a374, roughness: 0.56, metalness: 0.04, envMapIntensity: 0.9 }),
      cushionMat: pbr("fabric_woven", { color: 0x475569 }) || new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.90, metalness: 0.0, envMapIntensity: 0.5 }),
      sofaFabricMat: pbr("fabric_woven", { color: 0x6495a8 }) || new THREE.MeshStandardMaterial({ color: 0x2b5060, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.5 }),
      sofaCushionMat: pbr("fabric_woven", { color: 0x7cb0c4 }) || new THREE.MeshStandardMaterial({ color: 0x3b6e80, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.5 }),
      potMat: pbr("terracotta") || new THREE.MeshStandardMaterial({ color: 0xb45339, roughness: 0.84, metalness: 0.02 }),
      leafMat: pbr("leaves") || new THREE.MeshStandardMaterial({ color: 0x2d7a47, roughness: 0.88, metalness: 0.0 }),
      shadeMat: new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.55, roughness: 0.75, metalness: 0.0 }),
      pcScreenMat: new THREE.MeshBasicMaterial({ map: pcScreenTex }),
      blobShadowMat: new THREE.MeshBasicMaterial({ map: blobShadowTex, transparent: true, opacity: 0.72, depthWrite: false }),
      rgbDarkMat: pbr("dark_steel", { color: 0x283548 }) || new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.35 }),
      rgbGlowMat: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x06b6d4, emissiveIntensity: 0.9, roughness: 0.2 }),
      arcadeBodyMat: pbr("dark_steel", { color: 0x3730a3, metalness: 0.45 }) || new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.45, metalness: 0.25 }),
      arcadeNeonMat: new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 0.95, roughness: 0.2 }),
      arcadeScrMat: new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.85, roughness: 0.15 }),
      aquaStandMat: pbr("dark_oak") || new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }),
      aquaWaterMat: new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.45, transparent: true, opacity: 0.32, depthWrite: false, roughness: 0.12, envMapIntensity: 1.5 }),
      aquaFishMats: [0xfbbf24, 0xf97316, 0x34d399, 0xf472b6, 0x38bdf8].map(
        (col) => new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.55 })
      ),
      trophyPedMat: pbr("slate_tile", { color: 0x475569 }) || new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.4 }),
      trophyGoldMat: pbr("gold_block", { emissive: 0xca8a04, emissiveIntensity: 0.25 }) || new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.45, roughness: 0.2, metalness: 0.85 }),
      espressoSteelMat: pbr("brushed_steel", { color: 0xe2e8f0 }) || new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.8 }),
      espressoDarkMat: pbr("dark_steel") || new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
      espressoGlowMat: new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 0.9 }),
      espressoCupMat: new THREE.MeshStandardMaterial({ color: 0xf8fafc })
    };
  }

  let _cachedMats = null;
  function getSharedMats() {
    if (!_cachedMats) {
      _cachedMats = createSharedMaterials();
      const markShared = (m) => {
        if (!m) return;
        if (Array.isArray(m)) {
          m.forEach(markShared);
          return;
        }
        if (typeof m === "object") {
          m.userData = Object.assign(m.userData || {}, { sharedPropMat: true });
        }
      };
      Object.keys(_cachedMats).forEach((k) => markShared(_cachedMats[k]));
    }
    return _cachedMats;
  }

  function addBox(parent, w, h, d, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    parent.add(m);
    return m;
  }

  /**
   * Backless slatted outdoor bench with curved cast-iron legs (matching campus pavilion benches).
   */
  function createParkBench(mats) {
    const grp = new THREE.Group();
    // 4 horizontal pale-wood slats along seat height y = 0.45
    const slatZs = [-0.165, -0.055, 0.055, 0.165];
    slatZs.forEach((sz) => {
      addBox(grp, 1.66, 0.045, 0.092, mats.benchSlatMat, 0, 0.455, sz);
    });
    // Cast-iron side frames & scrolled legs at x = -0.68 and +0.68
    [-0.68, 0.68].forEach((lx) => {
      addBox(grp, 0.055, 0.045, 0.44, mats.ironMat, lx, 0.415, 0);
      addBox(grp, 0.05, 0.41, 0.055, mats.ironMat, lx, 0.21, -0.17, 0.12, 0, 0);
      addBox(grp, 0.05, 0.41, 0.055, mats.ironMat, lx, 0.21, 0.17, -0.12, 0, 0);
      // Curved decorative iron arch under seat
      addBox(grp, 0.04, 0.04, 0.30, mats.ironMat, lx, 0.22, 0);
    });
    // Longitudinal iron tie rod
    addBox(grp, 1.38, 0.035, 0.035, mats.ironMat, 0, 0.16, 0);
    return grp;
  }

  /**
   * Blue beverage vending machine.
   */
  function createVendingMachine(mats) {
    const grp = new THREE.Group();
    const materials = [
      mats.vendingSideMat,  // +X
      mats.vendingSideMat,  // -X
      mats.darkSteelMat,    // +Y
      mats.darkSteelMat,    // -Y
      mats.vendingFrontMat, // +Z front
      mats.vendingSideMat   // -Z back
    ];
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.86, 0.72), materials);
    body.position.set(0, 0.93, 0);
    grp.add(body);
    return grp;
  }

  /**
   * Standing steel cylindrical ashtray + outdoor trash bin.
   */
  function createAshtrayBin(mats) {
    const grp = new THREE.Group();
    // Standing cylindrical ashtray
    const ashPost = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.86, 14), mats.steelMat);
    ashPost.position.set(-0.26, 0.43, 0);
    const ashBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 14), mats.darkSteelMat);
    ashBowl.position.set(-0.26, 0.87, 0);
    grp.add(ashPost, ashBowl);

    // Dual metal waste bin
    addBox(grp, 0.56, 0.78, 0.40, mats.steelMat, 0.26, 0.39, 0);
    addBox(grp, 0.60, 0.07, 0.44, mats.darkSteelMat, 0.26, 0.81, 0);
    return grp;
  }

  /**
   * Classic campus iron streetlamp with glowing globe.
   */
  function createStreetLamp(mats) {
    const grp = new THREE.Group();
    // Base pedestal
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.45, 10), mats.darkTimberMat);
    base.position.set(0, 0.225, 0);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.15, 10), mats.darkTimberMat);
    pole.position.set(0, 2.3, 0);
    grp.add(base, pole);

    // Ornate arm extending +X
    addBox(grp, 0.85, 0.06, 0.06, mats.darkTimberMat, 0.42, 4.15, 0);
    addBox(grp, 0.52, 0.04, 0.04, mats.darkTimberMat, 0.25, 3.92, 0, 0, 0, 0.68);
    // Glowing milk-glass lamp sphere hanging from arm
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), mats.lampGlowMat);
    globe.position.set(0.74, 3.92, 0);
    grp.add(globe);

    const light = new THREE.PointLight(0xfef3c7, 0.45, 13, 1.7);
    light.position.set(0.74, 3.85, 0);
    grp.add(light);
    return { group: grp, light };
  }

  /**
   * Full 3D Modeled Smoking Pavilion (8.6 x 4.6m pitched wood gazebo matching user photo).
   * Returns { group, colliders, seats, lights, vendingSpot }.
   */
  function createSmokingPavilion(originX, originY, originZ) {
    const mats = getSharedMats();
    const grp = new THREE.Group();
    grp.position.set(originX, originY, originZ);

    const colliders = [];
    const seats = [];
    const lights = [];
    const addCollider = (minX, maxX, minY, maxY, minZ, maxZ) => {
      colliders.push({
        minX: originX + minX,
        maxX: originX + maxX,
        minY: originY + minY,
        maxY: originY + maxY,
        minZ: originZ + minZ,
        maxZ: originZ + maxZ
      });
    };

    // 1) Raised spacious stone/concrete pad (10.4m x 7.6m, y = 0 .. 0.08)
    addBox(grp, 10.4, 0.08, 7.6, mats.padMat, 0, 0.04, 0);

    // 2) 6 Timber Posts on White Concrete Plinths + Diagonal Knee Braces
    const postXs = [-4.4, 0, 4.4];
    const postZs = [-3.0, 3.0];
    const postH = 3.05; // plinth 0.42 + timber 3.05 -> top beam y = 3.47
    postXs.forEach((px) => {
      postZs.forEach((pz) => {
        // White concrete plinth base
        addBox(grp, 0.36, 0.42, 0.36, mats.plinthMat, px, 0.25, pz);
        // Reddish-brown square timber post
        addBox(grp, 0.25, postH, 0.25, mats.timberMat, px, 0.46 + postH * 0.5, pz);
        addCollider(px - 0.18, px + 0.18, 0, 3.5, pz - 0.18, pz + 0.18);

        // Knee braces along X toward beam
        if (px <= 0) addBox(grp, 0.72, 0.11, 0.11, mats.timberMat, px + 0.34, 3.16, pz, 0, 0, 0.78);
        if (px >= 0) addBox(grp, 0.72, 0.11, 0.11, mats.timberMat, px - 0.34, 3.16, pz, 0, 0, -0.78);
        // Knee braces along Z toward tie beam
        const zDir = pz < 0 ? 1 : -1;
        addBox(grp, 0.11, 0.11, 0.72, mats.timberMat, px, 3.16, pz + zDir * 0.34, zDir * 0.78, 0, 0);
      });
    });

    // Front-left post signage ("흡연 구역 · SMOKING AREA") facing South (+Z)
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.25), mats.plaqueMat);
    plaque.position.set(-4.4, 1.95, 3.14);
    grp.add(plaque);

    // 3) Wide Pitched Gable Roof Framing
    postZs.forEach((pz) => {
      addBox(grp, 9.8, 0.22, 0.22, mats.darkTimberMat, 0, 3.48, pz);
    });
    postXs.forEach((px) => {
      addBox(grp, 0.20, 0.22, 6.4, mats.darkTimberMat, px, 3.48, 0);
      // Short king post supporting ridge beam
      addBox(grp, 0.18, 1.05, 0.18, mats.darkTimberMat, px, 4.02, 0);
    });
    // Center ridge beam along X
    addBox(grp, 10.2, 0.22, 0.22, mats.darkTimberMat, 0, 4.55, 0);

    // Wide Pitched Gable Roof Panels (ridge y=4.65 -> eave y=3.40 over z run 3.85m)
    const slopeAngle = Math.atan2(1.25, 3.85);
    const slopeLen = Math.hypot(1.25, 3.85);
    addBox(grp, 10.6, 0.10, slopeLen, mats.roofMat, 0, 4.05, -1.88, -slopeAngle, 0, 0);
    addBox(grp, 10.4, 0.04, slopeLen - 0.04, mats.soffitMat, 0, 3.99, -1.88, -slopeAngle, 0, 0);
    addBox(grp, 10.6, 0.10, slopeLen, mats.roofMat, 0, 4.05, 1.88, slopeAngle, 0, 0);
    addBox(grp, 10.4, 0.04, slopeLen - 0.04, mats.soffitMat, 0, 3.99, 1.88, slopeAngle, 0, 0);
    // Ridge cap & gable fascia boards
    addBox(grp, 10.66, 0.10, 0.28, mats.darkTimberMat, 0, 4.68, 0);
    addBox(grp, 10.66, 0.16, 0.08, mats.timberMat, 0, 3.42, -3.76);
    addBox(grp, 10.66, 0.16, 0.08, mats.timberMat, 0, 3.42, 3.76);

    // 9 Pairs of Exposed Interior Rafters
    for (let i = -4; i <= 4; i++) {
      const rx = i * 1.18;
      addBox(grp, 0.08, 0.11, slopeLen - 0.16, mats.darkTimberMat, rx, 3.94, -1.84, -slopeAngle, 0, 0);
      addBox(grp, 0.08, 0.11, slopeLen - 0.16, mats.darkTimberMat, rx, 3.94, 1.84, slopeAngle, 0, 0);
    }

    // 3 Warm Ceiling Pendant Globes inside pavilion bays (2 lights for mobile FPS)
    [-2.4, 0, 2.4].forEach((lx, idx) => {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.32, 8), mats.ironMat);
      stem.position.set(lx, 4.24, 0);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), mats.lampGlowMat);
      bulb.position.set(lx, 4.04, 0);
      grp.add(stem, bulb);
      if (idx !== 1) {
        const pt = new THREE.PointLight(0xfef08a, 0.5, 15, 1.6);
        pt.position.set(lx, 3.92, 0);
        grp.add(pt);
        lights.push(pt);
      }
    });

    // 4) 9 slatted park benches, two seats each (18 seats, 0.8m apart along the bench)
    const benches = [
      { x: -2.6, z: 2.65, rotY: 0, seatYaw: 0 },
      { x:  0.0, z: 2.65, rotY: 0, seatYaw: 0 },
      { x:  2.6, z: 2.65, rotY: 0, seatYaw: 0 },
      { x: -4.05, z: -1.1, rotY: Math.PI * 0.5, seatYaw: -Math.PI * 0.5 },
      { x: -4.05, z:  1.1, rotY: Math.PI * 0.5, seatYaw: -Math.PI * 0.5 },
      { x:  4.05, z: -1.1, rotY: Math.PI * 0.5, seatYaw: Math.PI * 0.5 },
      { x:  4.05, z:  1.1, rotY: Math.PI * 0.5, seatYaw: Math.PI * 0.5 },
      { x: -2.6, z: -2.65, rotY: 0, seatYaw: Math.PI },
      { x:  2.6, z: -2.65, rotY: 0, seatYaw: Math.PI }
    ];
    benches.forEach((b) => {
      const bench = createParkBench(mats);
      bench.position.set(b.x, 0.08, b.z);
      bench.rotation.y = b.rotY;
      grp.add(bench);
      const isSideways = Math.abs(Math.sin(b.rotY)) > 0.5;
      const hx = isSideways ? 0.23 : 0.83;
      const hz = isSideways ? 0.83 : 0.23;
      addCollider(b.x - hx, b.x + hx, 0.08, 0.54, b.z - hz, b.z + hz);
      [-0.4, 0.4].forEach((off) => {
        seats.push({
          x: originX + b.x + (isSideways ? 0 : off),
          y: originY + 0.54,
          z: originZ + b.z + (isSideways ? off : 0),
          yaw: b.seatYaw,
          isSmokingSeat: true,
          isStatic: true,
          label: "흡연장 벤치"
        });
      });
    });

    // 5) Blue Vending Machine at Back-Center (front faces +Z; players stand at vendingSpot to use it)
    const vm = createVendingMachine(mats);
    vm.position.set(0.0, 0.08, -2.55);
    grp.add(vm);
    addCollider(-0.46, 0.46, 0.08, 1.94, -2.91, -2.19);
    const vendingSpot = { x: originX, y: originY, z: originZ - 1.75 };

    // 6) Standing Ashtray & Trash Bins on both sides + pre-allocated daily cigarette butts
    const ashtrayButts = [];
    const buttFilterMat = new THREE.MeshStandardMaterial({ color: 0xd99b52, roughness: 0.72, metalness: 0.0 });
    const buttAshMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85, metalness: 0.0 });
    const buttFilterGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.032, 6);
    const buttAshGeo = new THREE.CylinderGeometry(0.0085, 0.009, 0.022, 6);
    [-1.45, 1.45].forEach((bx, binIdx) => {
      const bin = createAshtrayBin(mats);
      bin.position.set(bx, 0.08, -2.45);
      grp.add(bin);
      addCollider(bx - 0.42, bx + 0.42, 0.08, 0.96, -2.72, -2.18);
      for (let i = 0; i < 12; i++) {
        const seed = binIdx * 17 + i * 11 + 3;
        const ang = (seed * 2.39996) % (Math.PI * 2);
        const rad = 0.04 + ((seed * 37) % 100) / 100 * 0.14;
        const butt = new THREE.Group();
        const fMesh = new THREE.Mesh(buttFilterGeo, buttFilterMat);
        fMesh.position.y = -0.012;
        const aMesh = new THREE.Mesh(buttAshGeo, buttAshMat);
        aMesh.position.y = 0.014;
        butt.add(fMesh, aMesh);
        butt.position.set(bx + Math.cos(ang) * rad, 0.965, -2.45 + Math.sin(ang) * rad);
        butt.rotation.set(Math.PI * 0.46, ang + 0.7, ((seed % 7) - 3) * 0.08);
        butt.visible = false;
        grp.add(butt);
        ashtrayButts.push(butt);
      }
    });

    // 7) Classic Street Lamp outside North-West Corner
    const lamp = createStreetLamp(mats);
    lamp.group.position.set(-5.0, 0.0, -3.25);
    grp.add(lamp.group);
    lights.push(lamp.light);
    addCollider(-5.2, -4.8, 0.0, 4.3, -3.45, -3.05);

    return { group: grp, colliders, seats, lights, vendingSpot, ashtrayButts };
  }

  // =========================================================================
  // Garry's Mod-style Placeable 3D Furniture & Prop Catalog
  // =========================================================================
  function createOfficeChair(mats) {
    const grp = new THREE.Group();
    // 5-star wheel base
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.28), mats.ironMat);
      spoke.position.set(Math.sin(ang) * 0.14, 0.05, Math.cos(ang) * 0.14);
      spoke.rotation.y = ang;
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8), mats.darkSteelMat);
      wheel.rotation.z = Math.PI * 0.5;
      wheel.position.set(Math.sin(ang) * 0.26, 0.03, Math.cos(ang) * 0.26);
      grp.add(spoke, wheel);
    }
    // Pneumatic lift cylinder
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.36, 10), mats.steelMat);
    stem.position.set(0, 0.25, 0);
    grp.add(stem);
    // Cushioned seat
    addBox(grp, 0.52, 0.08, 0.50, mats.cushionMat, 0, 0.45, 0);
    // Contoured backrest & lumbar post (chair faces +Z; back at -Z)
    addBox(grp, 0.07, 0.44, 0.05, mats.ironMat, 0, 0.68, -0.24, -0.08, 0, 0);
    addBox(grp, 0.48, 0.52, 0.07, mats.cushionMat, 0, 0.78, -0.22, -0.06, 0, 0);
    // Armrests
    [-0.27, 0.27].forEach((ax) => {
      addBox(grp, 0.04, 0.20, 0.05, mats.ironMat, ax, 0.56, -0.02);
      addBox(grp, 0.06, 0.04, 0.30, mats.darkSteelMat, ax, 0.66, 0.02);
    });
    return grp;
  }

  function createSofa(mats) {
    const grp = new THREE.Group();
    // Wooden feet
    [-0.74, 0.74].forEach((fx) => {
      [-0.32, 0.32].forEach((fz) => {
        addBox(grp, 0.07, 0.10, 0.07, mats.oakMat, fx, 0.05, fz);
      });
    });
    // Base frame
    addBox(grp, 1.66, 0.18, 0.78, mats.sofaFabricMat, 0, 0.19, 0);
    // Two seat cushions
    addBox(grp, 0.70, 0.16, 0.66, mats.sofaCushionMat, -0.36, 0.36, 0.04);
    addBox(grp, 0.70, 0.16, 0.66, mats.sofaCushionMat, 0.36, 0.36, 0.04);
    // Backrest & two side armrests
    addBox(grp, 1.66, 0.58, 0.18, mats.sofaFabricMat, 0, 0.56, -0.30);
    addBox(grp, 0.14, 0.42, 0.78, mats.sofaFabricMat, -0.78, 0.48, 0);
    addBox(grp, 0.14, 0.42, 0.78, mats.sofaFabricMat, 0.78, 0.48, 0);
    return grp;
  }

  function createLabDesk(mats) {
    const grp = new THREE.Group();
    // Desktop slab
    addBox(grp, 1.54, 0.06, 0.78, mats.oakMat, 0, 0.73, 0);
    // Left steel legs
    [-0.32, 0.32].forEach((lz) => {
      addBox(grp, 0.05, 0.70, 0.05, mats.ironMat, -0.70, 0.35, lz);
    });
    // Right drawer pedestal
    addBox(grp, 0.42, 0.66, 0.68, mats.darkSteelMat, 0.52, 0.35, 0);
    [0.54, 0.35, 0.16].forEach((dy) => {
      addBox(grp, 0.38, 0.14, 0.03, mats.steelMat, 0.52, dy, 0.35);
    });
    // Modesty panel
    addBox(grp, 0.98, 0.42, 0.03, mats.ironMat, -0.18, 0.48, -0.32);
    return grp;
  }

  function createPcSetup(mats) {
    const grp = new THREE.Group();
    // Monitor stand + widescreen display
    addBox(grp, 0.22, 0.02, 0.16, mats.darkSteelMat, -0.08, 0.01, -0.10);
    addBox(grp, 0.04, 0.14, 0.04, mats.darkSteelMat, -0.08, 0.09, -0.12);
    addBox(grp, 0.62, 0.38, 0.03, mats.ironMat, -0.08, 0.32, -0.11);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.34), mats.pcScreenMat);
    screen.position.set(-0.08, 0.32, -0.093);
    grp.add(screen);
    // Keyboard & mouse
    addBox(grp, 0.36, 0.02, 0.12, mats.darkSteelMat, -0.10, 0.01, 0.10);
    addBox(grp, 0.06, 0.025, 0.09, mats.steelMat, 0.16, 0.012, 0.10);
    // Compact lab workstation tower
    addBox(grp, 0.18, 0.38, 0.34, mats.ironMat, 0.30, 0.19, -0.04);
    addBox(grp, 0.02, 0.30, 0.04, mats.shadeMat, 0.30, 0.19, 0.135);
    return grp;
  }

  function createPottedPlant(mats) {
    const grp = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.14, 0.34, 12), mats.potMat);
    pot.position.set(0, 0.17, 0);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 12), mats.darkTimberMat);
    soil.position.set(0, 0.33, 0);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.42, 8), mats.timberMat);
    stem.position.set(0, 0.52, 0);
    grp.add(pot, soil, stem);

    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.42), mats.leafMat);
      frond.position.set(Math.sin(ang) * 0.16, 0.68 + (i % 3) * 0.10, Math.cos(ang) * 0.16);
      frond.rotation.y = ang;
      frond.rotation.x = 0.42;
      grp.add(frond);
    }
    addBox(grp, 0.16, 0.18, 0.16, mats.leafMat, 0, 0.94, 0);
    return grp;
  }

  function createFloorLamp(mats) {
    const grp = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.04, 14), mats.ironMat);
    base.position.set(0, 0.02, 0);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.38, 10), mats.ironMat);
    pole.position.set(0, 0.71, 0);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.30, 14), mats.shadeMat);
    shade.position.set(0, 1.48, 0);
    grp.add(base, pole, shade);
    const light = new THREE.PointLight(0xfef08a, 0.45, 9, 1.8);
    light.position.set(0, 1.38, 0);
    grp.add(light);
    return { group: grp, light };
  }

  function createRgbDesk(mats) {
    const grp = new THREE.Group();
    const darkMat = mats.rgbDarkMat;
    const rgbMat = mats.rgbGlowMat;
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.8), darkMat);
    top.position.y = 0.74;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.03, 0.82), rgbMat);
    strip.position.y = 0.71;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.72), darkMat);
    legL.position.set(-0.78, 0.36, 0);
    const legR = legL.clone();
    legR.position.x = 0.78;
    const monCenter = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.38, 0.04), darkMat);
    monCenter.position.set(0, 1.06, -0.18);
    const scrC = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.32), rgbMat);
    scrC.position.set(0, 1.06, -0.155);
    const monL = monCenter.clone();
    monL.position.set(-0.56, 1.06, -0.06);
    monL.rotation.y = 0.38;
    const monR = monCenter.clone();
    monR.position.set(0.56, 1.06, -0.06);
    monR.rotation.y = -0.38;
    grp.add(top, strip, legL, legR, monCenter, scrC, monL, monR);
    return grp;
  }

  function createArcadeMachine(mats) {
    const grp = new THREE.Group();
    const bodyMat = mats.arcadeBodyMat;
    const neonMat = mats.arcadeNeonMat;
    const scrMat = mats.arcadeScrMat;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.72, 0.68), bodyMat);
    base.position.y = 0.86;
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.46, 0.05), scrMat);
    screen.position.set(0, 1.24, 0.33);
    screen.rotation.x = -0.15;
    const marquee = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.16, 0.08), neonMat);
    marquee.position.set(0, 1.62, 0.34);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 0.24), bodyMat);
    deck.position.set(0, 0.92, 0.42);
    grp.add(base, screen, marquee, deck);
    return grp;
  }

  function createGlowAquarium(mats) {
    const grp = new THREE.Group();
    const standMat = mats.aquaStandMat;
    const waterMat = mats.aquaWaterMat;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.56), standMat);
    stand.position.y = 0.325;
    const tank = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.78, 0.52), waterMat);
    tank.position.y = 1.04;
    tank.renderOrder = 3;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.07, 0.56), standMat);
    cap.position.y = 1.46;
    for (let i = 0; i < 5; i++) {
      const fMat = mats.aquaFishMats[i % mats.aquaFishMats.length];
      const fish = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.06), fMat);
      fish.position.set(-0.48 + i * 0.24, 0.88 + (i % 3) * 0.14, (i % 2 === 0 ? 0.08 : -0.08));
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.03), fMat);
      tail.position.set(-0.12, 0, 0);
      fish.add(tail);
      grp.add(fish);
    }
    grp.add(stand, tank, cap);
    return grp;
  }

  function createNatureTrophy(mats) {
    const grp = new THREE.Group();
    const pedMat = mats.trophyPedMat;
    const goldMat = mats.trophyGoldMat;
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.82, 0.54), pedMat);
    ped.position.y = 0.41;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.28, 12), goldMat);
    stem.position.y = 0.96;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.09, 0.34, 14), goldMat);
    cup.position.y = 1.24;
    grp.add(ped, stem, cup);
    return grp;
  }

  function createEspressoMachine(mats) {
    const grp = new THREE.Group();
    const steelMat = mats.espressoSteelMat;
    const darkMat = mats.espressoDarkMat;
    const glowMat = mats.espressoGlowMat;
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.78, 0.56), darkMat);
    counter.position.y = 0.39;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.42), steelMat);
    body.position.set(0, 1.02, -0.02);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.04), glowMat);
    led.position.set(0, 1.16, 0.20);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.09, 10), mats.espressoCupMat);
    cup.position.set(0, 0.83, 0.12);
    grp.add(counter, body, led, cup);
    return grp;
  }

  function wrapCanvasLines(ctx, text, maxW, maxLines) {
    const out = [];
    const paras = String(text || "").split(/\r?\n/);
    for (let p = 0; p < paras.length; p++) {
      let line = "";
      for (const ch of paras[p]) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxW && line.length > 0) {
          out.push(line);
          line = ch;
          if (out.length >= maxLines) return out;
        } else {
          line = test;
        }
      }
      if (line.length > 0 || paras[p].length === 0) {
        out.push(line);
        if (out.length >= maxLines) return out;
      }
    }
    return out;
  }

  function renderSamtanbymeCanvas(cv, tex, meta) {
    const ctx = cv.getContext("2d");
    const w = cv.width;
    const h = cv.height;
    const m = meta && typeof meta === "object" ? meta : {};
    const title = String(m.screenTitle || "").trim();
    const body = String(m.screenText || "").trim();
    const imgSrc = String(m.screenImage || "").trim();

    function drawTextOverlay(hasImage) {
      if (!hasImage) {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, "#0f172a");
        grad.addColorStop(1, "#1e293b");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#14b8a6";
        ctx.fillRect(0, 0, w, 10);

        if (!title && !body) {
          ctx.fillStyle = "#5eead4";
          ctx.font = "700 22px 'JetBrains Mono', monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("DI LAB · SAMTANBYME", w * 0.5, h * 0.38);
          ctx.fillStyle = "#e2e8f0";
          ctx.font = "600 26px 'Noto Sans KR', sans-serif";
          ctx.fillText("삼탠바이미 디스플레이", w * 0.5, h * 0.53);
          ctx.fillStyle = "#94a3b8";
          ctx.font = "500 17px 'Noto Sans KR', sans-serif";
          ctx.fillText("글 작성 또는 사진 업로드 가능", w * 0.5, h * 0.69);
        } else {
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          let y = 30;
          if (title) {
            ctx.fillStyle = "#5eead4";
            ctx.font = "700 28px 'Noto Sans KR', sans-serif";
            const tLines = wrapCanvasLines(ctx, title, w - 56, 2);
            tLines.forEach((ln) => {
              ctx.fillText(ln, 28, y);
              y += 36;
            });
            ctx.fillStyle = "rgba(94, 234, 212, 0.35)";
            ctx.fillRect(28, y + 2, w - 56, 2);
            y += 16;
          }
          if (body) {
            ctx.fillStyle = "#f1f5f9";
            ctx.font = "500 21px 'Noto Sans KR', sans-serif";
            const bLines = wrapCanvasLines(ctx, body, w - 56, 7);
            bLines.forEach((ln) => {
              if (y > h - 30) return;
              ctx.fillText(ln, 28, y);
              y += 30;
            });
          }
        }
      } else if (title || body) {
        const barH = body ? 86 : 50;
        ctx.fillStyle = "rgba(15, 23, 42, 0.80)";
        ctx.fillRect(0, h - barH, w, barH);
        ctx.fillStyle = "#14b8a6";
        ctx.fillRect(0, h - barH, w, 3);
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        let y = h - barH + 10;
        if (title) {
          ctx.fillStyle = "#5eead4";
          ctx.font = "700 22px 'Noto Sans KR', sans-serif";
          ctx.fillText(wrapCanvasLines(ctx, title, w - 36, 1)[0] || "", 18, y);
          y += 28;
        }
        if (body) {
          ctx.fillStyle = "#f8fafc";
          ctx.font = "500 17px 'Noto Sans KR', sans-serif";
          const cap = wrapCanvasLines(ctx, body, w - 36, 2);
          cap.forEach((ln) => {
            ctx.fillText(ln, 18, y);
            y += 22;
          });
        }
      }
      tex.needsUpdate = true;
    }

    if (imgSrc && (imgSrc.startsWith("data:image/") || imgSrc.startsWith("https://") || imgSrc.startsWith("http://"))) {
      drawTextOverlay(false);
      const im = new Image();
      if (!imgSrc.startsWith("data:")) im.crossOrigin = "anonymous";
      im.onload = () => {
        ctx.fillStyle = "#0b1120";
        ctx.fillRect(0, 0, w, h);
        const iw = im.naturalWidth || im.width || 1;
        const ih = im.naturalHeight || im.height || 1;
        const scale = Math.min(w / iw, h / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(im, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
        drawTextOverlay(true);
      };
      im.onerror = () => {
        drawTextOverlay(false);
      };
      im.src = imgSrc;
    } else {
      drawTextOverlay(false);
    }
  }

  function createSamtanbyme(mats, meta) {
    const grp = new THREE.Group();
    const whiteStandMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.34, metalness: 0.14 });
    const bezelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.35 });
    const silverMat = mats.metal || new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.82 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.2 });

    // Weighted rolling circular base + 5 hidden casters
    const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.32, 0.055, 24), whiteStandMat);
    baseDisc.position.y = 0.055;
    grp.add(baseDisc);
    const wheelGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.022, 10);
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const wh = new THREE.Mesh(wheelGeo, wheelMat);
      wh.position.set(Math.cos(a) * 0.24, 0.026, Math.sin(a) * 0.24);
      grp.add(wh);
    }

    // Tall sleek white stand pole + brushed steel pivot neck
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 1.24, 16), whiteStandMat);
    pole.position.set(0, 0.70, -0.04);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.07), silverMat);
    neck.position.set(0, 1.32, -0.025);
    grp.add(pole, neck);

    // Slim 16:9 smart display housing (white rear, dark thin bezel)
    const backShell = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.68, 0.036), whiteStandMat);
    backShell.position.set(0, 1.34, 0.012);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.66, 0.016), bezelMat);
    bezel.position.set(0, 1.34, 0.032);
    const powerLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.008, 0.006),
      new THREE.MeshBasicMaterial({ color: 0x2dd4bf })
    );
    powerLed.position.set(0, 1.018, 0.041);
    grp.add(backShell, bezel, powerLed);

    // Dynamic 512x288 interactive canvas screen facing +Z
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 288;
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const screenMat = new THREE.MeshBasicMaterial({ map: tex });
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.09, 0.61), screenMat);
    screenMesh.position.set(0, 1.34, 0.043);
    grp.add(screenMesh);

    const updateScreen = (nextMeta) => {
      grp.userData.screenMeta = nextMeta && typeof nextMeta === "object" ? Object.assign({}, nextMeta) : {};
      renderSamtanbymeCanvas(cv, tex, grp.userData.screenMeta);
    };
    grp.userData.updateScreen = updateScreen;
    grp.userData.screenCanvas = cv;
    grp.userData.screenTex = tex;
    updateScreen(meta);
    return grp;
  }

  function updateSamtanbymeScreen(group, meta) {
    if (group && group.userData && typeof group.userData.updateScreen === "function") {
      group.userData.updateScreen(meta);
    }
  }

  function compressScreenImageFile(file, maxW, maxH, quality) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error("파일이 선택되지 않았습니다."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("이미지 파일을 읽지 못했습니다."));
      reader.onload = () => {
        const im = new Image();
        im.onerror = () => reject(new Error("지원하지 않는 이미지 형식입니다."));
        im.onload = () => {
          const mw = maxW || 480;
          const mh = maxH || 270;
          const iw = im.naturalWidth || im.width || 1;
          const ih = im.naturalHeight || im.height || 1;
          const scale = Math.min(1, mw / iw, mh / ih);
          const cw = Math.max(1, Math.round(iw * scale));
          const ch = Math.max(1, Math.round(ih * scale));
          const cv = document.createElement("canvas");
          cv.width = cw;
          cv.height = ch;
          const ctx = cv.getContext("2d");
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(im, 0, 0, cw, ch);
          let q = quality || 0.78;
          let out = cv.toDataURL("image/jpeg", q);
          while (out.length > 95000 && q > 0.35) {
            q -= 0.12;
            out = cv.toDataURL("image/jpeg", q);
          }
          resolve(out);
        };
        im.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  const PROP_CATALOG = [
    { id: "office_chair", name: "사무용 의자", cat: "좌석", sittable: true, seatHeight: 0.48, halfX: 0.30, halfZ: 0.30, height: 1.05, isBasic: true },
    { id: "sofa", name: "2인 소파", cat: "좌석", sittable: true, seatHeight: 0.46, halfX: 0.84, halfZ: 0.40, height: 0.86 },
    { id: "park_bench", name: "공원 벤치", cat: "좌석", sittable: true, seatHeight: 0.48, halfX: 0.83, halfZ: 0.24, height: 0.54 },
    { id: "lab_desk", name: "연구실 책상", cat: "책상·작업", sittable: false, halfX: 0.78, halfZ: 0.40, height: 0.76, isBasic: true },
    { id: "rgb_desk", name: "트리플 모니터 데스크", cat: "책상·작업", sittable: false, halfX: 0.86, halfZ: 0.42, height: 1.25, worldUnique: true },
    { id: "pc_setup", name: "모니터·PC", cat: "디지털 기기", sittable: false, halfX: 0.42, halfZ: 0.26, height: 0.56, isBasic: true },
    { id: "samtanbyme", name: "삼탠바이미 (글·사진 디스플레이)", cat: "디지털 기기", sittable: false, isDisplay: true, halfX: 0.60, halfZ: 0.34, height: 1.72, isBasic: true },
    { id: "floor_lamp", name: "스탠드 조명", cat: "조명", sittable: false, halfX: 0.22, halfZ: 0.22, height: 1.65, hasLight: true },
    { id: "potted_plant", name: "화분", cat: "식물·수조", sittable: false, halfX: 0.24, halfZ: 0.24, height: 1.05 },
    { id: "glow_aquarium", name: "대형 어항", cat: "식물·수조", sittable: false, halfX: 0.76, halfZ: 0.30, height: 1.50, worldUnique: true },
    { id: "vending_machine", name: "자판기", cat: "라운지·편의", sittable: false, halfX: 0.46, halfZ: 0.36, height: 1.86 },
    { id: "espresso_machine", name: "에스프레소 머신", cat: "라운지·편의", sittable: false, halfX: 0.40, halfZ: 0.30, height: 1.28, isEspresso: true, worldUnique: true },
    { id: "arcade_machine", name: "아케이드 오락기", cat: "라운지·편의", sittable: false, halfX: 0.40, halfZ: 0.38, height: 1.72, worldUnique: true },
    { id: "nature_trophy", name: "Nature 논문 트로피 (관리자 수여)", cat: "기념·장식", sittable: false, halfX: 0.30, halfZ: 0.30, height: 1.42, worldUnique: true, adminOnly: true }
  ];
  // Display order of the furniture menu sections.
  const PROP_CATEGORIES = ["좌석", "책상·작업", "디지털 기기", "조명", "식물·수조", "라운지·편의", "기념·장식"];

  const PROP_DEF_BY_ID = {};
  PROP_CATALOG.forEach((p) => {
    PROP_DEF_BY_ID[p.id] = p;
  });

  function createCatalogProp(typeId, meta) {
    const def = PROP_DEF_BY_ID[typeId];
    if (!def) return null;
    const mats = getSharedMats();
    let group = null;
    let light = null;
    if (typeId === "samtanbyme") group = createSamtanbyme(mats, meta);
    else if (typeId === "office_chair") group = createOfficeChair(mats);
    else if (typeId === "park_bench") group = createParkBench(mats);
    else if (typeId === "sofa") group = createSofa(mats);
    else if (typeId === "lab_desk") group = createLabDesk(mats);
    else if (typeId === "pc_setup") group = createPcSetup(mats);
    else if (typeId === "potted_plant") group = createPottedPlant(mats);
    else if (typeId === "floor_lamp") {
      const res = createFloorLamp(mats);
      group = res.group;
      light = res.light;
    } else if (typeId === "vending_machine") {
      group = createVendingMachine(mats);
    } else if (typeId === "rgb_desk") {
      group = createRgbDesk(mats);
    } else if (typeId === "arcade_machine") {
      group = createArcadeMachine(mats);
    } else if (typeId === "glow_aquarium") {
      group = createGlowAquarium(mats);
    } else if (typeId === "nature_trophy") {
      group = createNatureTrophy(mats);
    } else if (typeId === "espresso_machine") {
      group = createEspressoMachine(mats);
    }
    if (!group) return null;
    group.traverse((obj) => {
      if (obj.isMesh) obj.userData.propType = typeId;
    });
    if (mats.blobShadowMat) {
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(def.halfX * 2.35, def.halfZ * 2.35), mats.blobShadowMat);
      sh.rotation.x = -Math.PI * 0.5;
      sh.position.y = 0.015;
      sh.raycast = function () {};
      group.add(sh);
    }
    const dispose = () => {
      const disposedTex = new Set();
      const disposedMat = new Set();
      const disposeMat = (m) => {
        if (!m || disposedMat.has(m) || (m.userData && m.userData.sharedPropMat)) return;
        disposedMat.add(m);
        if (m.map && typeof m.map.dispose === "function" && !disposedTex.has(m.map)) {
          disposedTex.add(m.map);
          m.map.dispose();
        }
        if (typeof m.dispose === "function") m.dispose();
      };
      group.traverse((obj) => {
        if (obj.isMesh && obj.geometry && typeof obj.geometry.dispose === "function") {
          obj.geometry.dispose();
        }
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach(disposeMat);
          else disposeMat(obj.material);
        }
      });
      if (group.userData && group.userData.screenTex && typeof group.userData.screenTex.dispose === "function" && !disposedTex.has(group.userData.screenTex)) {
        disposedTex.add(group.userData.screenTex);
        group.userData.screenTex.dispose();
      }
    };
    return { group, def, light, dispose };
  }

  window.YHIHProps = {
    PROP_CATALOG,
    PROP_CATEGORIES,
    PROP_DEF_BY_ID,
    createCatalogProp,
    updateSamtanbymeScreen,
    compressScreenImageFile,
    createParkBench,
    createVendingMachine,
    createAshtrayBin,
    createStreetLamp,
    createSmokingPavilion
  };

  // Auto-register all YHIH furniture & outdoor structures into YHIHRegistry
  // so Superliminal MetaLab, Run for Free!, and future games can spawn any prop by ID.
  if (window.YHIHRegistry && typeof window.YHIHRegistry.registerProp === "function") {
    PROP_CATALOG.forEach((def) => {
      const tags = ["prop", "furniture"];
      if (def.isBasic) tags.push("basic", "lab");
      if (def.worldUnique) tags.push("unique", "premium");
      if (def.sittable) tags.push("sittable");
      if (def.isDisplay) tags.push("display");
      window.YHIHRegistry.registerProp(
        Object.assign({ tags, games: ["all"] }, def),
        (ctx) => createCatalogProp(def.id, ctx)
      );
    });
    const extraOutdoor = [
      { id: "ashtray_bin", name: "재떨이 쓰레기통", cat: "야외", halfX: 0.25, halfZ: 0.25, height: 0.9, fn: createAshtrayBin },
      { id: "street_lamp", name: "가로등", cat: "야외", halfX: 0.22, halfZ: 0.22, height: 4.0, fn: createStreetLamp },
      { id: "smoking_pavilion", name: "흡연 부스", cat: "야외", halfX: 2.2, halfZ: 1.5, height: 2.8, fn: createSmokingPavilion }
    ];
    extraOutdoor.forEach((ex) => {
      window.YHIHRegistry.registerProp(
        { id: ex.id, name: ex.name, cat: ex.cat, halfX: ex.halfX, halfZ: ex.halfZ, height: ex.height, tags: ["prop", "outdoor"], games: ["all"] },
        () => ({ group: ex.fn(getSharedMats()), def: ex, light: null })
      );
    });
  }
})();
