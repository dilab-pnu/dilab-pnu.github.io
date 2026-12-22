// Unified YHIH Engine — Lightweight Voxel Lab & Stadium Objects (Phase 1 Skeletons)
// Registers reusable interactive voxel objects into YHIHRegistry so MetaLab, Race,
// and Your Home Is Here can instantiate or upgrade any object by ID without coupling.

(function () {
  if (typeof window === "undefined") return;
  if (window.YHIHLabObjects) return;

  function makeTagMesh(text, accentHex, width, height) {
    const core = window.YHIHCore;
    if (!core) return null;
    const tex = core.makeCanvasTex(512, 128, (ctx, w, h) => {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = accentHex || "#0d9488";
      ctx.fillRect(0, 0, w, 14);
      ctx.fillRect(0, h - 10, w, 10);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 40px 'Noto Sans KR', 'Inter', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(text || ""), w * 0.5, h * 0.5 + 3);
    });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width || 2.0, height || 0.52, 0.08), mat);
    return { mesh, tex, mat };
  }

  function makeDisposableGroup(group, hitMeshes, updateFn, extraDisposables) {
    return {
      group,
      hitMeshes: hitMeshes || [],
      update: typeof updateFn === "function" ? updateFn : () => {},
      dispose() {
        (extraDisposables || []).forEach((d) => {
          try {
            if (d && typeof d.dispose === "function") d.dispose();
          } catch (_) {}
        });
        const mats = new Set();
        const disposedTex = new Set();
        const disposeNonSharedTex = (t) => {
          if (t && !t.userData?.sharedPbrTex && !disposedTex.has(t) && typeof t.dispose === "function") {
            disposedTex.add(t);
            t.dispose();
          }
        };
        group.traverse((obj) => {
          if (!obj.userData.sharedGeo && obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
          if (obj.material && !obj.userData.sharedMat && !obj.material.userData?.sharedMat && !mats.has(obj.material)) {
            mats.add(obj.material);
            ["map", "normalMap", "roughnessMap"].forEach((k) => disposeNonSharedTex(obj.material[k]));
            const bk = obj.material.userData && obj.material.userData.__pbrBackup;
            if (bk) {
              disposeNonSharedTex(bk.normalMap);
              disposeNonSharedTex(bk.roughnessMap);
            }
            if (obj.material.dispose) obj.material.dispose();
          }
        });
      }
    };
  }

  // Generic lightweight voxel research station factory (clean silhouette per zone, easy to enrich in Phase 2)
  function createLabZoneSkeleton(zoneId, ctx) {
    const o = ctx || {};
    const palette = window.YHIHCore ? window.YHIHCore.getVoxelMaterials().materials : {};
    const accent = o.accent || "#0d9488";
    const accentColor = new THREE.Color(accent);
    const grp = new THREE.Group();
    const hitMeshes = [];

    // Voxel plinth (2.0 x 0.9 x 1.6)
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.88, 1.65),
      palette.slate_tile || new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 })
    );
    plinth.position.y = 0.44;
    plinth.userData.sharedMat = Boolean(palette.slate_tile);
    grp.add(plinth);
    hitMeshes.push(plinth);

    // Accent strip ring around plinth top
    const trimMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.35,
      roughness: 0.35
    });
    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.08, 1.71), trimMat);
    trim.position.y = 0.90;
    grp.add(trim);

    // Zone-specific lightweight voxel centerpiece
    const animPivot = new THREE.Group();
    animPivot.position.set(0, 1.55, 0);
    grp.add(animPivot);

    const glassMat = palette.glass || new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.45 });
    const metalMat = palette.brushed_steel || new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.82 });
    if (palette.glass) glassMat.userData = Object.assign(glassMat.userData || {}, { sharedMat: true });
    if (palette.brushed_steel) metalMat.userData = Object.assign(metalMat.userData || {}, { sharedMat: true });
    const glowMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.15
    });

    if (zoneId === "zone_kg") {
      // Voxel 3D Knowledge Graph cluster (central node + 4 orbiting nodes)
      const center = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), glowMat);
      animPivot.add(center);
      const offsets = [
        [0.52, 0.22, 0.18],
        [-0.50, 0.16, -0.24],
        [0.14, -0.26, -0.48],
        [-0.22, 0.32, 0.44]
      ];
      offsets.forEach(([ox, oy, oz]) => {
        const node = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), metalMat);
        node.position.set(ox, oy, oz);
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, Math.hypot(ox, oy, oz)), trimMat);
        edge.position.set(ox * 0.5, oy * 0.5, oz * 0.5);
        edge.lookAt(ox, oy, oz);
        animPivot.add(node, edge);
      });
      hitMeshes.push(center);
    } else if (zoneId === "zone_robot") {
      // Lightweight voxel robotic arm
      animPivot.position.y = 0.96;
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.46), metalMat);
      base.position.y = 0.09;
      const arm1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.16), trimMat);
      arm1.position.set(0, 0.46, 0);
      arm1.rotation.z = 0.28;
      const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.14), metalMat);
      arm2.position.set(-0.26, 0.88, 0);
      arm2.rotation.z = -0.65;
      const claw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.18), glowMat);
      claw.position.set(-0.52, 0.98, 0);
      animPivot.add(base, arm1, arm2, claw);
      hitMeshes.push(arm1, arm2);
    } else if (zoneId === "zone_aibat") {
      // Voxel battery cycler tower + glowing charge bars
      animPivot.position.y = 1.38;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.84, 0.56), metalMat);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.24), trimMat);
      cap.position.y = 0.48;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.59), glowMat);
      animPivot.add(body, cap, bar);
      hitMeshes.push(body);
    } else if (zoneId === "zone_lime") {
      // Transparent voxel liquid electrolyte cell + floating Li ions
      const tank = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.86, 0.74), glassMat);
      tank.userData.sharedMat = Boolean(palette.glass);
      animPivot.add(tank);
      for (let i = 0; i < 4; i++) {
        const ion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), glowMat);
        ion.position.set((i - 1.5) * 0.20, ((i % 2) - 0.5) * 0.24, (i % 3 - 1) * 0.14);
        animPivot.add(ion);
      }
      hitMeshes.push(tank);
    } else if (zoneId === "zone_lmo") {
      // Layered voxel crystal octahedron/lattice
      for (let layer = -1; layer <= 1; layer++) {
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(0.76, 0.10, 0.76),
          layer === 0 ? glowMat : metalMat
        );
        slab.position.y = layer * 0.28;
        animPivot.add(slab);
      }
      hitMeshes.push(animPivot.children[1]);
    } else {
      // zone_sac: Single-Atom Catalyst voxel reactor ring
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.30, 0.30), glowMat);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.96), metalMat);
      plate.position.y = -0.26;
      animPivot.add(core, plate);
      hitMeshes.push(core, plate);
    }

    // Floating readable sign board above station
    const labelText = o.label || zoneId.toUpperCase();
    const sign = makeTagMesh(labelText, accent, 2.05, 0.48);
    if (sign) {
      sign.mesh.position.set(0, 2.55, 0);
      grp.add(sign.mesh);
      hitMeshes.push(sign.mesh);
    }

    // Floor glow marker ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.38, 24), ringMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.025;
    grp.add(ring);

    const baseY = animPivot.position.y;
    const obj = makeDisposableGroup(
      grp,
      hitMeshes,
      (dt, nowSec) => {
        if (zoneId === "zone_robot") {
          animPivot.rotation.y = Math.sin(nowSec * 1.1) * 0.75;
        } else {
          animPivot.rotation.y += dt * 0.65;
          animPivot.position.y = baseY + Math.sin(nowSec * 2.0) * 0.06;
        }
      }
    );
    obj.ringMat = ringMat;
    obj.sign = sign;
    return obj;
  }

  // Hangar Sliding Steel Door (between Alumni Foyer and Main Lab Corridor)
  function createHangarDoor(ctx) {
    const o = ctx || {};
    const doorW = o.doorWidth || 4.8;
    const doorH = o.doorHeight || 3.8;
    const grp = new THREE.Group();
    const hitMeshes = [];

    const core = window.YHIHCore;
    const isGlassAtrium = Boolean(o.glassStyle);
    const palette = !isGlassAtrium && core ? core.getVoxelMaterials().materials : {};
    const steelMat = !isGlassAtrium
      ? (palette.dark_steel || new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.36, metalness: 0.72 }))
      : null;
    const stripeMat = !isGlassAtrium
      ? (core && core.createPbrMaterial
          ? core.createPbrMaterial("brushed_steel", { color: 0x0f766e, unique: true })
          : new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.38, metalness: 0.55 }))
      : null;
    const frameMat = isGlassAtrium
      ? new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.65 })
      : steelMat;
    const glassLeafMat = isGlassAtrium
      ? new THREE.MeshStandardMaterial({
          color: 0xdbeafe,
          roughness: 0.08,
          metalness: 0.12,
          transparent: true,
          opacity: 0.28,
          depthWrite: false
        })
      : null;
    const frostedBandMat = isGlassAtrium
      ? new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          roughness: 0.45,
          metalness: 0.05,
          transparent: true,
          opacity: 0.55,
          depthWrite: false
        })
      : stripeMat;
    const handleMat = isGlassAtrium
      ? new THREE.MeshStandardMaterial({ color: 0x005bac, roughness: 0.3, metalness: 0.5 })
      : null;
    const closedLedHex = isGlassAtrium ? 0x0f5c57 : 0xef4444;
    const ledMat = new THREE.MeshStandardMaterial({
      color: closedLedHex,
      emissive: closedLedHex,
      emissiveIntensity: isGlassAtrium ? 0.45 : 0.9
    });

    function buildLeaf(sideSign) {
      const leaf = new THREE.Group();
      const leafW = doorW * 0.5;
      const cx = sideSign * leafW * 0.5;
      if (isGlassAtrium) {
        const glassPane = new THREE.Mesh(new THREE.BoxGeometry(leafW - 0.14, doorH - 0.18, 0.06), glassLeafMat);
        glassPane.position.set(cx, doorH * 0.5, 0);
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.11, 0.12), frameMat);
        topRail.position.set(cx, doorH - 0.055, 0);
        const botRail = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.14, 0.12), frameMat);
        botRail.position.set(cx, 0.07, 0);
        const outerStile = new THREE.Mesh(new THREE.BoxGeometry(0.1, doorH, 0.12), frameMat);
        outerStile.position.set(sideSign * (leafW - 0.05), doorH * 0.5, 0);
        const innerStile = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, 0.1), frameMat);
        innerStile.position.set(sideSign * 0.03, doorH * 0.5, 0);
        const frostBand = new THREE.Mesh(new THREE.BoxGeometry(leafW - 0.16, 0.22, 0.075), frostedBandMat);
        frostBand.position.set(cx, 1.32, 0);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 0.16), handleMat);
        handle.position.set(sideSign * 0.18, 1.32, 0);
        leaf.add(glassPane, topRail, botRail, outerStile, innerStile, frostBand, handle);
        hitMeshes.push(glassPane);
      } else {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(leafW, doorH, 0.24), steelMat);
        panel.position.set(cx, doorH * 0.5, 0);
        panel.userData.sharedMat = Boolean(palette.dark_steel);
        const band = new THREE.Mesh(new THREE.BoxGeometry(leafW - 0.1, 0.28, 0.28), stripeMat);
        band.position.set(cx, doorH * 0.52, 0);
        leaf.add(panel, band);
        hitMeshes.push(panel);
      }
      return leaf;
    }

    const leftLeaf = buildLeaf(-1);
    const rightLeaf = buildLeaf(1);
    grp.add(leftLeaf, rightLeaf);

    const header = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.6, 0.28, 0.36), frameMat);
    header.position.set(0, doorH + 0.14, 0);
    if (!isGlassAtrium) header.userData.sharedMat = Boolean(palette.dark_steel);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.40), ledMat);
    led.position.set(0, doorH + 0.14, 0);
    grp.add(header, led);

    let promptSprite = null;
    if (window.YHIHCore) {
      const spriteText = typeof o.promptText === "string" && o.promptText ? o.promptText : "클릭 / E 키로 연구실 입장";
      promptSprite = window.YHIHCore.makeBillboardSprite(spriteText, {
        border: isGlassAtrium ? "#005bac" : "#2dd4bf",
        worldHeight: 0.34,
        alwaysOnTop: true
      });
      promptSprite.position.set(0, 2.35, 0.28);
      grp.add(promptSprite);
    }

    let openTarget = 0;
    let slide = 0;

    const obj = makeDisposableGroup(grp, hitMeshes, (dt) => {
      slide += (openTarget - slide) * Math.min(1, dt * 4.5);
      leftLeaf.position.x = -slide * (doorW * 0.48);
      rightLeaf.position.x = slide * (doorW * 0.48);
    });
    obj.setOpen = (isOpen) => {
      openTarget = isOpen ? 1 : 0;
      const nextHex = isOpen ? 0x22c55e : closedLedHex;
      ledMat.color.setHex(nextHex);
      ledMat.emissive.setHex(nextHex);
      if (promptSprite) promptSprite.visible = !isOpen;
    };
    obj.getSlide = () => slide;
    obj.promptSprite = promptSprite;
    return obj;
  }

  // PBR HPC Server Rack
  function createHpcRack() {
    const grp = new THREE.Group();
    const palette = window.YHIHCore ? window.YHIHCore.getVoxelMaterials().materials : {};
    const darkMat = palette.server_rack || new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.68 });
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.85 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 2.1, 0.86), darkMat);
    body.position.y = 1.05;
    body.userData.sharedMat = Boolean(palette.server_rack);
    grp.add(body);
    for (let i = 0; i < 6; i++) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.04), ledMat);
      led.position.set(0, 0.42 + i * 0.28, 0.44);
      grp.add(led);
    }
    return makeDisposableGroup(grp, [body], (dt, nowSec) => {
      ledMat.emissiveIntensity = 0.55 + 0.4 * Math.abs(Math.sin(nowSec * 3.2));
    });
  }

  // PBR Stadium Finish Gantry + Taut Tape (for Run for Free!)
  function createStadiumGantry(ctx) {
    const o = ctx || {};
    const trackW = o.trackWidth || 16;
    const halfW = trackW * 0.5;
    const grp = new THREE.Group();
    const core = window.YHIHCore;
    const palette = core ? core.getVoxelMaterials().materials : {};

    const pillarMat = palette.dark_steel || new THREE.MeshStandardMaterial({ color: 0x0f2942, roughness: 0.35, metalness: 0.72 });
    const tealMat =
      core && core.createPbrMaterial
        ? core.createPbrMaterial("concrete_gray", { color: 0x0d9488, unique: true })
        : new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.55 });

    [-1, 1].forEach((side) => {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.8, 0.55), pillarMat);
      pil.position.set(side * (halfW + 0.85), 2.4, 0);
      pil.userData.sharedMat = Boolean(palette.dark_steel);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.4, 0.9), tealMat);
      base.position.set(side * (halfW + 0.85), 0.2, 0);
      grp.add(pil, base);
    });

    const banner = makeTagMesh(o.title || "DI LAB PROCTOR SPRINT · FINISH", "#0d9488", trackW + 2.4, 1.05);
    if (banner) {
      banner.mesh.scale.z = 5;
      banner.mesh.position.set(0, 4.45, 0);
      grp.add(banner.mesh);
    }

    const tapeMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35
    });
    const tape = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.8, 0.14, 0.06), tapeMat);
    tape.position.set(0, 0.92, 0);
    grp.add(tape);

    const obj = makeDisposableGroup(grp, [], null);
    obj.finishTape = tape;
    return obj;
  }

  // PBR Concrete Stadium Bleachers + Minimalist Goofy Voxel Crowd (for Run for Free!)
  function createStadiumBleacher(ctx) {
    const o = ctx || {};
    const length = o.length || 130;
    const side = o.side || 1; // +1 or -1
    const grp = new THREE.Group();
    const core = window.YHIHCore;
    const repZ = Math.max(2, Math.round(length * 0.45));
    const stepMat =
      core && core.createPbrMaterial
        ? core.createPbrMaterial("concrete_gray", { repU: repZ, repV: 2, unique: true })
        : new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const seatMat =
      core && core.createPbrMaterial
        ? core.createPbrMaterial("slate_tile", { repU: repZ, repV: 2, unique: true })
        : new THREE.MeshStandardMaterial({ color: 0x1e3a52, roughness: 0.7 });

    for (let tier = 0; tier < 3; tier++) {
      const h = 1.0 + tier * 1.0;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.4, h, length), tier % 2 === 0 ? stepMat : seatMat);
      mesh.position.set(side * tier * 2.35, h * 0.5, 0);
      grp.add(mesh);
    }

    // Lightweight instanced voxel spectator blocks (1 draw call!)
    const crowdCount = 72;
    const crowdGeo = new THREE.BoxGeometry(0.46, 0.68, 0.46);
    const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.72 });
    const crowdInst = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdCount);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const crowdPalette = [0x38bdf8, 0x2dd4bf, 0xfbbf24, 0xf8fafc, 0xf43f5e, 0x94a3b8];
    const baseOffsets = [];

    for (let i = 0; i < crowdCount; i++) {
      const tier = i % 3;
      const z = ((i / crowdCount) - 0.5) * (length - 8);
      const x = side * tier * 2.35;
      const y = 1.0 + tier * 1.0 + 0.36;
      baseOffsets.push({ x, y, z, phase: i * 0.9 });
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      crowdInst.setMatrixAt(i, dummy.matrix);
      col.setHex(crowdPalette[i % crowdPalette.length]);
      if (crowdInst.setColorAt) crowdInst.setColorAt(i, col);
    }
    crowdInst.instanceMatrix.needsUpdate = true;
    if (crowdInst.instanceColor) crowdInst.instanceColor.needsUpdate = true;
    grp.add(crowdInst);

    return makeDisposableGroup(grp, [], (dt, nowSec) => {
      for (let i = 0; i < crowdCount; i++) {
        const b = baseOffsets[i];
        dummy.position.set(b.x, b.y + Math.abs(Math.sin(nowSec * 3.8 + b.phase)) * 0.12, b.z);
        dummy.updateMatrix();
        crowdInst.setMatrixAt(i, dummy.matrix);
      }
      crowdInst.instanceMatrix.needsUpdate = true;
    });
  }

  // Register all objects into YHIHRegistry
  const OBJECT_SPECS = [
    { id: "zone_kg", name: "소재 지식그래프 허브", tags: ["lab", "zone"], fn: (ctx) => createLabZoneSkeleton("zone_kg", ctx) },
    { id: "zone_robot", name: "6축 자율합성 로봇팔", tags: ["lab", "zone"], fn: (ctx) => createLabZoneSkeleton("zone_robot", ctx) },
    { id: "zone_aibat", name: "AI 배터리 예측 스테이션", tags: ["lab", "zone"], fn: (ctx) => createLabZoneSkeleton("zone_aibat", ctx) },
    { id: "zone_lime", name: "리튬메탈 액체전해질 셀", tags: ["lab", "zone"], fn: (ctx) => createLabZoneSkeleton("zone_lime", ctx) },
    { id: "zone_lmo", name: "LMO 양극재 홀로그램", tags: ["lab", "zone"], fn: (ctx) => createLabZoneSkeleton("zone_lmo", ctx) },
    { id: "zone_sac", name: "단원자 촉매(SAC) 반응기", tags: ["lab", "zone"], fn: (ctx) => createLabZoneSkeleton("zone_sac", ctx) },
    { id: "hangar_door", name: "격납고 슬라이딩 도어", tags: ["lab", "door"], fn: createHangarDoor },
    { id: "hpc_rack", name: "HPC 서버 랙", tags: ["lab", "indoor"], fn: createHpcRack },
    { id: "stadium_gantry", name: "경기장 결승선 아치", tags: ["stadium", "outdoor"], fn: createStadiumGantry },
    { id: "stadium_bleacher", name: "경기장 복셀 관중석", tags: ["stadium", "outdoor"], fn: createStadiumBleacher }
  ];

  if (window.YHIHRegistry && typeof window.YHIHRegistry.registerObject === "function") {
    OBJECT_SPECS.forEach((s) => {
      window.YHIHRegistry.registerObject({ id: s.id, name: s.name, tags: s.tags, games: ["all"] }, s.fn);
    });
  }

  window.YHIHLabObjects = {
    version: "1.0.0",
    createLabZoneSkeleton,
    createHangarDoor,
    createHpcRack,
    createStadiumGantry,
    createStadiumBleacher
  };
})();
