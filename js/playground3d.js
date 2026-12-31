// DI Lab @ PNU — Superliminal Meta Laboratory (Unified YHIH Voxel Engine · Phase 1 Lightweight Skeleton)
// - 1st-Person Pointer Lock (identical to Your Home Is Here); 3rd-Person Overview unlocked via Prof. Kang's Dream Exit
// - Bright windowed voxel Room 101 corridor + 6 modular research zone booths + PI Office
// - Shared YHIHRegistry props/objects + server-persisted booth editor (/api/metalab-booths) for assigned members & admin
// - Preserves Hangar Door, Pikmin Companion Squad (R/F/Q), Lab HUD sync, Radar Minimap, and Dream Wake sequence

(function () {
  const WORKER_ORIGIN = String((window.DILAB_CONFIG && window.DILAB_CONFIG.yhihApiOrigin) || "").replace(/\/+$/, "");
  const BOOTH_COORDS = {
    kg:    { x:  4.2, z:  8.5, side:  1, accent: "#005a9c", objId: "zone_kg" },
    robot: { x: -4.2, z:  4.5, side: -1, accent: "#ea580c", objId: "zone_robot" },
    aibat: { x:  4.2, z:  1.0, side:  1, accent: "#b45309", objId: "zone_aibat" },
    lime:  { x: -4.2, z: -3.0, side: -1, accent: "#0284c7", objId: "zone_lime" },
    lmo:   { x:  4.2, z: -6.8, side:  1, accent: "#9b148e", objId: "zone_lmo" },
    sac:   { x: -4.2, z: -10.8, side: -1, accent: "#0f766e", objId: "zone_sac" },
    hpc:   { x:  4.2, z: -12.6, side:  1, accent: "#0369a1", objId: "hpc_rack" },
    pi:    { x:  0.0, z: -18.5, side:  0, accent: "#eab308", objId: "" }
  };

  const DEFAULT_BOOTH_ITEMS = {
    kg: [],
    robot: [],
    aibat: [],
    lime: [],
    lmo: [],
    sac: [],
    hpc: [],
    pi: []
  };

  function getBoothCenter(id) {
    return BOOTH_COORDS[id] || BOOTH_COORDS.kg;
  }

  window.initDILabPlayground3D = function initDILabPlayground3D(opts) {
    const { canvas, getState, stations, npcs, onSelectStation, onExploreZone } = opts;
    const core = window.YHIHCore;
    const avatarApi = window.YHIHAvatar;
    const reg = window.YHIHRegistry;
    if (!canvas || typeof THREE === "undefined" || !core || !avatarApi || !reg) {
      return () => {};
    }

    const kit = core.createSceneKit({
      canvas,
      mode: "outdoor",
      bgHex: 0x8bc4f9,
      fogNear: 36,
      fogFar: 120,
      fov: 68,
      shadows: false,
      celestialFaces: false
    });
    if (!kit) return () => {};

    const { renderer, scene, camera, track } = kit;
    camera.rotation.order = "YXZ";
    const sfx = core.createSfxEngine(() => Boolean(getState().pgMuted));
    const fx = core.createFxSystem(scene, track);
    const vb = core.createVoxelBuilder(scene, track);

    const gfxBtn = document.getElementById("pg-gfx-toggle");
    const syncMetaGfxBtn = () => {
      if (!gfxBtn || !core.getGraphicsQuality) return;
      const isLow = core.getGraphicsQuality() === "low";
      const ko = getState().lang === "ko";
      gfxBtn.textContent = isLow ? (ko ? "그래픽: 가벼움" : "GFX: Light") : (ko ? "그래픽: PBR" : "GFX: PBR");
    };
    const onGfxToggle = () => {
      if (gfxBtn && typeof gfxBtn.blur === "function") gfxBtn.blur();
      if (!kit.applyQuality || !core.getGraphicsQuality) return;
      const next = core.getGraphicsQuality() === "low" ? "high" : "low";
      kit.applyQuality(next);
      syncMetaGfxBtn();
    };
    syncMetaGfxBtn();
    if (gfxBtn) gfxBtn.addEventListener("click", onGfxToggle);

    // Room 101 Voxel Architecture (Bright windowed 2-room corridor: 14.4m x 46m)
    const ROOM_W = 14.4;
    const HALF_W = ROOM_W * 0.5;
    const WALL_H = 4.6;
    const Z_SOUTH = 22.0;
    const Z_NORTH = -22.0;
    const PARTITION_Z = 13.5;

    // Exterior voxel grass lawn visible through windows
    vb.addFloorPlane(0, -0.06, 0, 96, 110, "grass", { repU: 48, repV: 55 });

    // Main Lab Floor (slate_tile corridor + marble foyer + cream carpet PI office)
    vb.addFloorPlane(0, 0, (PARTITION_Z + Z_SOUTH) * 0.5, ROOM_W, Z_SOUTH - PARTITION_Z, "marble", { repU: 7, repV: 5 });
    vb.addFloorPlane(0, 0, (Z_NORTH + PARTITION_Z) * 0.5, ROOM_W, PARTITION_Z - Z_NORTH, "slate_tile", { repU: 7, repV: 18 });
    vb.addFloorPlane(0, 0.015, -18.5, 7.6, 5.2, "carpet_cream", { repU: 4, repV: 3 });
    vb.addFloorPlane(0, 0.012, -2.0, 2.6, 29.0, "carpet_teal", { repU: 2, repV: 14 });

    // East & West windowed voxel walls (lower wainscot + glass windows + upper header + pillars)
    const wallLen = Z_SOUTH - Z_NORTH;
    const wallMidZ = (Z_SOUTH + Z_NORTH) * 0.5;
    [-1, 1].forEach((side) => {
      const wx = side * (HALF_W + 0.25);
      vb.addBox(wx, 0.55, wallMidZ, 0.5, 1.1, wallLen, "plaster", { repU: wallLen, repV: 1 });
      vb.addBox(wx, 2.35, wallMidZ, 0.22, 2.5, wallLen, "glass", { repU: wallLen * 0.5, repV: 2 });
      vb.addBox(wx, 4.10, wallMidZ, 0.5, 1.0, wallLen, "plaster", { repU: wallLen, repV: 1 });
      for (let z = Z_NORTH; z <= Z_SOUTH; z += 5.5) {
        vb.addBox(wx, WALL_H * 0.5, z, 0.56, WALL_H, 0.56, "concrete_gray", { repU: 1, repV: 4 });
      }
    });

    // North & South End Walls (Cleanroom architectural concrete + brushed steel trim, zero wood)
    vb.addBox(0, WALL_H * 0.5, Z_SOUTH + 0.25, ROOM_W + 1.0, WALL_H, 0.5, "plaster", { repU: 14, repV: 4 });
    vb.addBox(0, WALL_H * 0.5, Z_NORTH - 0.25, ROOM_W + 1.0, WALL_H, 0.5, "concrete_gray", { repU: 14, repV: 4 });
    vb.addBox(0, 1.05, Z_NORTH + 0.04, ROOM_W, 0.08, 0.08, "brushed_steel", { repU: 14, repV: 1 });
    vb.addBox(0, 3.65, Z_NORTH + 0.04, ROOM_W, 0.08, 0.08, "brushed_steel", { repU: 14, repV: 1 });

    // Ceiling beams + voxel ceiling lanterns (kept lightweight & hidden in overview wake mode)
    const ceilingGroup = new THREE.Group();
    scene.add(ceilingGroup);
    vb.addBox(0, WALL_H + 0.2, wallMidZ, ROOM_W + 1.0, 0.4, wallLen + 1.0, "plaster", { parent: ceilingGroup, repU: 14, repV: 44 });
    for (let z = Z_NORTH + 4; z <= Z_SOUTH - 3; z += 6) {
      vb.addBox(0, WALL_H - 0.08, z, 1.2, 0.16, 0.6, "lantern", { parent: ceilingGroup, repU: 1, repV: 1 });
    }

    // Architectural Glass Vestibule Partition + Sliding Glass Atrium Door at PARTITION_Z
    [-4.8, 4.8].forEach((px) => {
      vb.addBox(px, 0.55, PARTITION_Z, 4.8, 1.1, 0.32, "plaster", { repU: 5, repV: 1 });
      vb.addBox(px, 2.45, PARTITION_Z, 4.65, 2.7, 0.14, "glass", { repU: 3, repV: 2 });
      vb.addBox(px, 4.2, PARTITION_Z, 4.8, 0.8, 0.32, "plaster", { repU: 5, repV: 1 });
    });
    vb.addBox(-2.45, WALL_H * 0.5, PARTITION_Z, 0.2, WALL_H, 0.36, "brushed_steel", { repU: 1, repV: 4 });
    vb.addBox(2.45, WALL_H * 0.5, PARTITION_Z, 0.2, WALL_H, 0.36, "brushed_steel", { repU: 1, repV: 4 });
    vb.addBox(0, 4.2, PARTITION_Z, 4.8, 0.8, 0.32, "plaster", { repU: 5, repV: 1 });

    const koBoot = getState().lang === "ko";
    const hangarDoor = reg.createObject("hangar_door", {
      doorWidth: 4.8,
      doorHeight: 3.8,
      glassStyle: true,
      promptText: koBoot ? "클릭 / E · DI Lab 입장" : "Click / E · Enter DI Lab"
    });
    if (hangarDoor) {
      hangarDoor.group.position.set(0, 0, PARTITION_Z);
      scene.add(hangarDoor.group);
    }

    // Clean Modular Laboratory Booth Frames (6 Research Zones + PI Office — zero wood, cleanroom glass + steel)
    const boothDataMap = new Map(); // boothId -> { items: [], note, owners, updatedBy }
    const boothRuntimeGroups = new Map(); // boothId -> { group, entries[] }
    const staticBoothHitMeshes = [];
    const stationHitMeshes = [];
    const updatables = [];
    const staticDisposables = [];
    if (hangarDoor) updatables.push(hangarDoor);

    const stationList = Array.isArray(stations) && stations.length > 0 ? stations : [];
    const allBoothIds = ["kg", "robot", "aibat", "lime", "lmo", "sac", "hpc", "pi"];

    allBoothIds.forEach((bid) => {
      const bc = getBoothCenter(bid);
      const st = stationList.find((s) => s.id === bid);
      const accent = (st && st.accent) || bc.accent;

      if (bid !== "pi") {
        // Clean anti-static laboratory floor pad + brushed steel border
        const pad = vb.addFloorPlane(bc.x, 0.018, bc.z, 5.2, 3.6, "marble", { repU: 4, repV: 3 });
        if (pad) {
          pad.userData.boothId = bid;
          staticBoothHitMeshes.push(pad);
        }
        // Subtle zone-accent LED floor strip on corridor side
        const ledMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(accent),
          emissive: new THREE.Color(accent),
          emissiveIntensity: 0.72,
          roughness: 0.25,
          metalness: 0.1
        });
        const ledGeo = new THREE.BoxGeometry(0.08, 0.03, 3.64);
        const ledStrip = new THREE.Mesh(ledGeo, ledMat);
        ledStrip.position.set(bc.x - bc.side * 2.58, 0.024, bc.z);
        scene.add(ledStrip);
        track(ledGeo);
        track(ledMat);

        // Cleanroom glass + white lab panel + brushed aluminum dividers (North & South sides)
        [-1.84, 1.84].forEach((dz) => {
          const pz = bc.z + dz;
          const lower = vb.addBox(bc.x, 0.45, pz, 5.18, 0.90, 0.10, "plaster", { repU: 5, repV: 1 });
          if (lower) {
            lower.userData.boothId = bid;
            staticBoothHitMeshes.push(lower);
          }
          vb.addBox(bc.x, 0.93, pz, 5.20, 0.06, 0.13, "brushed_steel", { repU: 5, repV: 1 });
          vb.addBox(bc.x, 1.48, pz, 5.14, 1.04, 0.05, "glass", { repU: 4, repV: 1 });
          vb.addBox(bc.x, 2.02, pz, 5.22, 0.06, 0.12, "brushed_steel", { repU: 5, repV: 1 });
          // Stainless corner stanchions
          [-2.58, 0, 2.58].forEach((dx) => {
            vb.addBox(bc.x + dx, 1.02, pz, 0.09, 2.04, 0.11, "brushed_steel", { repU: 1, repV: 2 });
          });
        });

        // Overhead lab linear LED fixture
        vb.addBox(bc.x, 3.62, bc.z, 2.6, 0.07, 0.28, "brushed_steel", { parent: ceilingGroup, repU: 2, repV: 1 });
        vb.addBox(bc.x, 3.56, bc.z, 2.4, 0.05, 0.18, "lantern", { parent: ceilingGroup, repU: 2, repV: 1 });

        const baySign = core.makeBillboardSprite(
          st ? (getState().lang === "ko" ? st.shortKo : st.shortEn) : bid.toUpperCase(),
          { border: accent, worldHeight: 0.34 }
        );
        baySign.position.set(bc.x, 2.85, bc.z);
        scene.add(baySign);
        track(baySign.material);
        if (baySign.userData.tex) track(baySign.userData.tex);

        if (bc.objId && bc.objId !== "hpc_rack") {
          // Zone centerpiece (KG cluster / robot arm / battery tower / electrolyte cell / LMO lattice / SAC reactor)
          const zoneObj = reg.createObject(bc.objId, {
            accent,
            label: st ? (getState().lang === "ko" ? st.shortKo : st.shortEn) : bid.toUpperCase()
          });
          if (zoneObj && zoneObj.group) {
            // Face the corridor and sit beside (not behind) the NPC so the centerpiece is not occluded on teleport
            zoneObj.group.position.set(bc.x + bc.side * 1.25, 0.02, bc.z + 0.7);
            zoneObj.group.rotation.y = bc.side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
            if (bid === "robot") {
              // Zone 02 Cobot Turbo (2x) and Coffee Boost (1.5x) multiply the arm sweep. The arm reads
              // its clock as the phase, so feed an accumulated phase to avoid jumps when toggling.
              const rawArmUpdate = zoneObj.update;
              let armPhase = 0;
              zoneObj.update = (dt, nowSec) => {
                const s = getState();
                const mult = (s.pgRobotTurbo ? 2 : 1) * (s.pgCoffeeBoost ? 1.5 : 1);
                armPhase += dt * mult;
                rawArmUpdate.call(zoneObj, dt * mult, armPhase);
              };
            }
            scene.add(zoneObj.group);
            updatables.push(zoneObj);
            staticDisposables.push(zoneObj);
            zoneObj.group.traverse((m) => {
              if (m.isMesh) {
                m.userData.boothId = bid;
                staticBoothHitMeshes.push(m);
              }
            });
          }
        }

        if (bid === "hpc") {
          [-0.65, 0.65].forEach((dzRack) => {
            const rack = reg.createObject("hpc_rack");
            if (rack && rack.group) {
              rack.group.position.set(bc.x + 1.85, 0.02, bc.z + dzRack);
              rack.group.rotation.y = -Math.PI * 0.5;
              scene.add(rack.group);
              updatables.push(rack);
              staticDisposables.push(rack);
              rack.group.traverse((m) => {
                if (m.isMesh) {
                  m.userData.boothId = "hpc";
                  staticBoothHitMeshes.push(m);
                }
              });
            }
          });
        }
      } else {
        // PI Office sleek lab floor border + glass side wings
        const piPad = vb.addFloorPlane(bc.x, 0.02, bc.z, 7.6, 5.2, "marble", { repU: 5, repV: 4 });
        if (piPad) {
          piPad.userData.boothId = "pi";
          staticBoothHitMeshes.push(piPad);
        }
        vb.addBox(bc.x, 0.03, bc.z + 2.62, 7.64, 0.04, 0.10, "brushed_steel", { repU: 7, repV: 1 });
      }

      boothDataMap.set(bid, {
        items: (DEFAULT_BOOTH_ITEMS[bid] || []).map((x) => Object.assign({}, x)),
        note: "",
        owners: [],
        updatedBy: ""
      });

      const rtGrp = new THREE.Group();
      rtGrp.position.set(bc.x, 0, bc.z);
      scene.add(rtGrp);
      boothRuntimeGroups.set(bid, { group: rtGrp, entries: [] });
    });

    function clearBoothRuntime(bid) {
      const rt = boothRuntimeGroups.get(bid);
      if (!rt) return;
      rt.entries.forEach((en) => {
        if (en.obj && typeof en.obj.dispose === "function") {
          en.obj.dispose();
        } else if (en.group) {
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
          en.group.traverse((obj) => {
            if (
              obj.isMesh &&
              obj.geometry &&
              !(obj.userData && obj.userData.sharedPropGeo) &&
              !(obj.geometry.userData && obj.geometry.userData.sharedPropGeo) &&
              typeof obj.geometry.dispose === "function"
            ) {
              obj.geometry.dispose();
            }
            if (obj.material) {
              if (Array.isArray(obj.material)) obj.material.forEach(disposeMat);
              else disposeMat(obj.material);
            }
          });
          if (en.group.userData && en.group.userData.screenTex && typeof en.group.userData.screenTex.dispose === "function" && !disposedTex.has(en.group.userData.screenTex)) {
            disposedTex.add(en.group.userData.screenTex);
            en.group.userData.screenTex.dispose();
          }
        }
        if (en.group && en.group.parent) en.group.parent.remove(en.group);
      });
      rt.entries.length = 0;
      // Remove stale station hit meshes for this booth
      for (let i = stationHitMeshes.length - 1; i >= 0; i--) {
        if (stationHitMeshes[i].userData && stationHitMeshes[i].userData.boothId === bid) {
          stationHitMeshes.splice(i, 1);
        }
      }
    }

    function rebuildBoothVisuals(bid) {
      clearBoothRuntime(bid);
      const rt = boothRuntimeGroups.get(bid);
      const bdata = boothDataMap.get(bid);
      if (!rt || !bdata) return;
      const st = stationList.find((s) => s.id === bid);
      const ko = getState().lang === "ko";

      bdata.items.forEach((item, idx) => {
        if (item.kind === "object") return;
        const built = reg.createProp(item.id, item.meta || item);
        if (!built || !built.group) return;
        built.group.position.set(item.x || 0, item.y || 0, item.z || 0);
        built.group.rotation.y = item.rotY || 0;
        built.group.traverse((m) => {
          if (m.isMesh) {
            m.userData.boothId = bid;
            m.userData.boothItemIndex = idx;
            if (item.id === "samtanbyme") m.userData.samtanbymeItem = item;
            stationHitMeshes.push(m);
          }
        });
        rt.group.add(built.group);
        rt.entries.push({ group: built.group, obj: built });
      });
    }

    allBoothIds.forEach(rebuildBoothVisuals);

    // Fetch server-persisted booth layouts from yhih-multiplayer (/api/metalab-booths)
    let serverDefaultOwners = {};
    let currentGhUser = null;

    async function loadServerBooths() {
      if (!WORKER_ORIGIN) return;
      try {
        const res = await fetch(`${WORKER_ORIGIN}/api/metalab-booths`, { cache: "no-store" });
        if (disposed || !res.ok) return;
        const json = await res.json();
        if (disposed) return;
        if (json && json.defaultOwners) serverDefaultOwners = json.defaultOwners;
        if (json && json.booths) {
          Object.keys(json.booths).forEach((bid) => {
            if (!boothDataMap.has(bid)) return;
            const sb = json.booths[bid];
            if (Array.isArray(sb.items)) {
              boothDataMap.set(bid, {
                items: sb.items.filter((it) => it && it.kind !== "object"),
                note: sb.note || "",
                owners: Array.isArray(sb.owners) ? sb.owners : [],
                updatedBy: sb.updatedBy || ""
              });
              rebuildBoothVisuals(bid);
            }
          });
        }
      } catch (_) {}
    }

    async function resolveCurrentGithubIdentity() {
      const tok = core.getStoredAuthToken();
      if (typeof core.fetchMemberLinks === "function") {
        await core.fetchMemberLinks(true);
      }
      if (disposed || !tok) return;
      try {
        const res = await fetch("https://api.github.com/user", {
          headers: { Authorization: `Bearer ${tok}`, Accept: "application/vnd.github+json" }
        });
        if (disposed || !res.ok) return;
        const u = await res.json();
        if (disposed) return;
        if (u && u.login) {
          const linkedName =
            typeof core.getLinkedMemberName === "function"
              ? core.getLinkedMemberName(u.login)
              : (core.memberLinkCache &&
                  core.memberLinkCache.byLogin &&
                  core.memberLinkCache.byLogin[String(u.login || "").trim().toLowerCase()]) ||
                "";
          const resolvedMember = typeof core.resolveLinkedMember === "function" ? core.resolveLinkedMember(u.login, u.name) : null;
          let serverIsAdmin = false;
          if (WORKER_ORIGIN) {
            try {
              const tRes = await fetch(`${WORKER_ORIGIN}/api/ws-ticket`, {
                method: "POST",
                headers: { Authorization: `Bearer ${tok}` }
              });
              if (tRes.ok) {
                const tj = await tRes.json().catch(() => null);
                serverIsAdmin = Boolean(tj && (tj.isAdmin || tj.isHuiyeol));
              }
            } catch (_) {}
          }
          if (disposed) return;
          currentGhUser = {
            login: String(u.login),
            name: String(u.name || u.login),
            linkedMemberName: linkedName,
            linkedMember: resolvedMember,
            isAdmin: serverIsAdmin
          };
          if (playerAv) {
            const displayLabel = linkedName || (resolvedMember && resolvedMember.nameKo) || core.getStoredPlayerName() || u.login;
            if (typeof playerAv.setLabel === "function") playerAv.setLabel(displayLabel);
            if (typeof playerAv.setFaceUv === "function") {
              const rawFace = resolvedMember && (resolvedMember.faceUv || resolvedMember.faceFile);
              const faceUrl = rawFace ? core.resolveAsset(rawFace) : "";
              playerAv.setFaceUv(faceUrl, displayLabel);
            }
          }
          updateBoothEditorAccessUI();
        }
      } catch (_) {}
    }

    function canCurrentUserEditBooth(bid) {
      if (!currentGhUser) return false;
      if (currentGhUser.isAdmin) return true;
      const bdata = boothDataMap.get(bid);
      const allowed = []
        .concat(serverDefaultOwners[bid] || [])
        .concat(bdata && Array.isArray(bdata.owners) ? bdata.owners : []);
      const lk = core.normKey(currentGhUser.login);
      const nk = core.normKey(currentGhUser.name);
      const mk = core.normKey(currentGhUser.linkedMemberName || (currentGhUser.linkedMember ? currentGhUser.linkedMember.nameKo : ""));
      return allowed.some((k) => {
        const ak = core.normKey(k);
        return ak && (ak === lk || (nk && ak === nk) || (mk && ak === mk));
      });
    }

    loadServerBooths();
    resolveCurrentGithubIdentity();

    // Spawn Lab Members as Unified YHIH Avatars (with Pikmin Sprout & Shared FaceUV)
    const npcObjs = [];
    const npcHitMeshes = [];
    const npcList = Array.isArray(npcs) ? npcs : [];
    const researchBoothIds = ["kg", "robot", "aibat", "lime", "lmo", "sac", "hpc"];
    const boothNpcCounts = Object.create(null);

    npcList.forEach((n, idx) => {
      const isPI = Boolean(n.role === "PI" || /강준희|junhee kang/i.test(`${n.nameKo || ""} ${n.name || ""}`));
      const rawZone = String(n.stationId || n.topic || "").trim().toLowerCase();
      const bid = isPI ? "pi" : (rawZone && BOOTH_COORDS[rawZone] ? rawZone : researchBoothIds[idx % researchBoothIds.length]);
      const bc = getBoothCenter(bid);
      const slotInBooth = boothNpcCounts[bid] || 0;
      boothNpcCounts[bid] = slotInBooth + 1;
      const spreadAngles = [0, 0.85, -0.85, 1.55, -1.55, 2.2, -2.2];
      const ang = spreadAngles[slotInBooth % spreadAngles.length];
      const radiusX = slotInBooth === 0 ? 0.55 : 1.18;
      const radiusZ = slotInBooth === 0 ? 0.0 : 1.08;
      const wx = isPI ? 0.0 : bc.x - bc.side * radiusX + Math.cos(ang) * (slotInBooth === 0 ? 0 : 0.45);
      const wz = isPI ? -17.2 : bc.z + Math.sin(ang) * radiusZ;

      const av = avatarApi.createAvatar({
        scene,
        shirtHex: n.color || "#0d9488",
        label: getState().lang === "ko" ? (n.nameKo || n.name) : (n.name || n.nameKo),
        name: n.nameKo || n.name,
        isPI,
        faceUrl: n.face || "",
        memberPhoto: n.memberPhoto || "",
        withPikminSprout: !isPI,
        scale: 0.92
      });
      av.root.position.set(wx, 0, wz);
      av.bodyPivot.rotation.y = isPI ? 0 : (bc.side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);

      const entry = {
        data: n,
        isPI,
        boothId: bid,
        av,
        homeX: wx,
        homeZ: wz,
        wx,
        wy: 0,
        wz,
        vx: 0,
        vy: 0,
        vz: 0,
        phase: idx * 0.7,
        squadState: "idle", // idle | follow | carried | thrown
        bubbleTimer: 0
      };
      av.hitMeshes.forEach((m) => {
        m.userData.npcEntry = entry;
        npcHitMeshes.push(m);
      });
      npcObjs.push(entry);
    });

    // Player Avatar (visible only in 3rd-person overview wake mode; uses shared custom FaceUV!)
    const playerAv = avatarApi.createAvatar({
      scene,
      shirtHex: "#0284c7",
      label: core.getStoredPlayerName() || "ME",
      name: core.getStoredPlayerName() || "",
      preferCustomForSelf: true,
      scale: 0.94
    });
    playerAv.root.visible = false;

    let disposed = false;
    let editorOpen = false;
    let viewerEl = null;
    const keys = Object.create(null);
    const dpadVec = { x: 0, z: 0 };
    let activeLookPointerId = null;

    // 1st-Person Player Physics & Camera State (YHIH-identical Pointer Lock)
    const player = {
      x: 0.0,
      y: 0.0,
      z: 19.2,
      vy: 0.0,
      yaw: 0.0, // 0 faces -Z (toward Hangar Door & Lab Corridor)
      pitch: 0.0,
      onGround: true,
      eyeHeight: 1.62
    };
    let labDoorOpen = false;
    let overviewMode = false; // Unlocked ONLY via Prof. Kang's "정말 꿈에서 깨고 싶어?" Dream Exit
    let overviewYaw = 0.35;
    let overviewPitch = 0.85;
    let overviewDist = 36.0;
    let pointerLocked = false;
    let draggingLook = false;
    let lastDragX = 0;
    let lastDragY = 0;

    // Pikmin Squad State
    const squad = [];
    let carriedNpc = null;
    const pikminBadgeEl = document.getElementById("pg-pikmin-badge");
    const interactPromptEl = document.getElementById("pg-interact-prompt");

    function syncPikminBadge() {
      if (!pikminBadgeEl) return;
      const ko = getState().lang === "ko";
      const total = squad.length + (carriedNpc ? 1 : 0);
      pikminBadgeEl.textContent = ko ? `동료 ${total}명` : `Squad: ${total}`;
    }
    syncPikminBadge();

    function openHangarDoor() {
      if (labDoorOpen) return;
      labDoorOpen = true;
      sfx.doorOpen();
      if (hangarDoor) hangarDoor.setOpen(true);
    }

    function whistleGather() {
      sfx.whistle();
      npcObjs.forEach((no) => {
        if (no.isPI || no === carriedNpc) return;
        const d = Math.hypot(no.wx - player.x, no.wz - player.z);
        if (d <= 9.5 && !squad.includes(no)) {
          no.squadState = "follow";
          squad.push(no);
          no.av.setBubble(getState().lang === "ko" ? "합류!" : "Joining!", "#22c55e");
          no.bubbleTimer = 2.4;
        }
      });
      syncPikminBadge();
    }

    function throwSquadMember() {
      let target = carriedNpc;
      if (!target && squad.length > 0) target = squad.shift();
      if (!target) return;
      if (target === carriedNpc) carriedNpc = null;
      sfx.throwWhoosh();
      const fwdX = -Math.sin(player.yaw);
      const fwdZ = -Math.cos(player.yaw);
      target.squadState = "thrown";
      target.wx = player.x + fwdX * 0.9;
      target.wy = 1.25;
      target.wz = player.z + fwdZ * 0.9;
      target.vx = fwdX * 9.5;
      target.vy = 4.8;
      target.vz = fwdZ * 9.5;
      target.av.setBubble("🚀", "#38bdf8");
      target.bubbleTimer = 2.0;
      syncPikminBadge();
    }

    function releaseAllSquad() {
      if (carriedNpc) {
        carriedNpc.squadState = "idle";
        carriedNpc.wy = 0;
        carriedNpc = null;
      }
      squad.forEach((no) => {
        no.squadState = "idle";
      });
      squad.length = 0;
      syncPikminBadge();
    }

    // Prof. Kang Dream Wake Modal & Matrix Sync
    const dreamModalEl = document.getElementById("pg-dream-modal");
    const dreamYesBtn = document.getElementById("pg-dream-yes");
    const dreamNoBtn = document.getElementById("pg-dream-no");
    const fpToggleBtn = document.getElementById("pg-fp-toggle");
    const dioramaBtn = document.getElementById("pg-diorama-btn");
    const crosshairEl = document.getElementById("pg-fp-crosshair");
    const matrixOverlay = document.getElementById("pg-matrix-overlay");
    const matrixLogEl = document.getElementById("pg-matrix-log");
    let promptToastText = "";
    let promptToastUntil = 0;

    function isDreamModalOpen() {
      return Boolean(dreamModalEl && dreamModalEl.classList.contains("open"));
    }

    function isSamtanViewerOpen() {
      return Boolean(viewerEl && viewerEl.style.display === "flex");
    }

    function syncCrosshairVisibility() {
      if (!crosshairEl) return;
      const show = !overviewMode && !editorOpen && !isDreamModalOpen() && !isSamtanViewerOpen();
      crosshairEl.classList.toggle("active", show);
    }

    function clearMovementInputs() {
      Object.keys(keys).forEach((k) => { keys[k] = false; });
      dpadVec.x = 0;
      dpadVec.z = 0;
      draggingLook = false;
      activeLookPointerId = null;
    }

    function unlockPointer() {
      if (document.pointerLockElement === canvas && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch (_) {}
      }
    }

    function syncCameraButtons() {
      const ko = getState().lang === "ko";
      if (fpToggleBtn) {
        fpToggleBtn.style.display = overviewMode ? "" : "none";
        fpToggleBtn.textContent = ko ? "1인칭으로 복귀" : "Return to 1st-Person";
      }
      if (dioramaBtn) {
        dioramaBtn.textContent = overviewMode
          ? (ko ? "시점: 1인칭 복귀" : "View: 1st-Person")
          : (ko ? "상공 디오라마 뷰" : "Diorama Overview");
      }
      syncCrosshairVisibility();
    }
    syncCameraButtons();

    function enterOverviewWake() {
      if (editorOpen && typeof setEditorOpen === "function") setEditorOpen(false);
      if (isDreamModalOpen()) closeDreamModal();
      overviewMode = true;
      ceilingGroup.visible = false;
      playerAv.root.visible = true;
      playerAv.root.position.set(player.x, 0, player.z);
      playerAv.bodyPivot.rotation.y = player.yaw + Math.PI;
      clearMovementInputs();
      unlockPointer();
      syncCameraButtons();
    }

    function reenterFirstPerson() {
      overviewMode = false;
      ceilingGroup.visible = true;
      playerAv.root.visible = false;
      syncCameraButtons();
    }

    function openDreamModal() {
      clearMovementInputs();
      unlockPointer();
      sfx.wakePrompt();
      if (typeof onSelectStation === "function") onSelectStation("pi", false);
      if (dreamModalEl) {
        dreamModalEl.classList.add("open");
        dreamModalEl.setAttribute("aria-hidden", "false");
      }
      syncCrosshairVisibility();
    }

    function closeDreamModal() {
      if (dreamModalEl) {
        dreamModalEl.classList.remove("open");
        dreamModalEl.setAttribute("aria-hidden", "true");
      }
      syncCrosshairVisibility();
    }

    const activeTimers = new Set();
    function scheduleTimer(fn, ms) {
      const id = setTimeout(() => {
        activeTimers.delete(id);
        fn();
      }, ms);
      activeTimers.add(id);
      return id;
    }

    // Entry & Exit Terminal Sequence with "Double press to skip" (touch, click, or keyboard)
    let terminalActive = false;
    let terminalTimers = [];
    let terminalOnDone = null;
    let lastSkipPressAt = 0;

    function finishTerminalImmediately() {
      if (!terminalActive) return;
      terminalActive = false;
      terminalTimers.forEach((id) => {
        clearTimeout(id);
        activeTimers.delete(id);
      });
      terminalTimers = [];
      if (matrixOverlay) {
        matrixOverlay.classList.remove("active");
        matrixOverlay.setAttribute("aria-hidden", "true");
      }
      const cb = terminalOnDone;
      terminalOnDone = null;
      if (typeof cb === "function") cb();
    }

    function handleTerminalSkipPress(ev) {
      if (!terminalActive) return;
      if (ev && ev.type === "keydown") {
        if (!["Space", "Enter", "Escape"].includes(ev.code)) return;
        ev.preventDefault();
      }
      const now = performance.now();
      if (now - lastSkipPressAt <= 450) {
        lastSkipPressAt = 0;
        finishTerminalImmediately();
      } else {
        lastSkipPressAt = now;
        const hint = matrixLogEl ? matrixLogEl.querySelector(".matrix-skip-hint") : null;
        if (hint) hint.textContent = "Press once more to skip · Double press to skip";
      }
    }

    if (matrixOverlay) {
      matrixOverlay.addEventListener("pointerdown", handleTerminalSkipPress);
    }

    function runTerminalSequence(kind, onDone) {
      if (!matrixOverlay || !matrixLogEl) {
        if (typeof onDone === "function") onDone();
        return;
      }
      finishTerminalImmediately();
      terminalActive = true;
      terminalOnDone = onDone || null;
      lastSkipPressAt = 0;

      const ko = getState().lang === "ko";
      const scripts = {
        enter: ko
          ? [
              "> CONNECTING TO DI LAB · ROOM 101...",
              "> LOADING YHIH VOXEL ENGINE & SHARED REGISTRY...",
              "> SYNCING 6 RESEARCH BOOTHS...",
              "> NEURAL LINK READY."
            ]
          : [
              "> CONNECTING TO DI LAB · ROOM 101...",
              "> LOADING YHIH VOXEL ENGINE & SHARED REGISTRY...",
              "> SYNCING 6 RESEARCH BOOTHS...",
              "> NEURAL LINK READY."
            ],
        wake: [
          "> PROF. KANG OVERRIDE CONFIRMED.",
          "> DISCONNECTING 1ST-PERSON DREAM VIEW...",
          "> SWITCHING TO 3RD-PERSON LAB OVERVIEW."
        ],
        reenter: [
          "> RE-ESTABLISHING NEURAL LINK...",
          "> ENTERING 1ST-PERSON LAB VIEW."
        ],
        exit: [
          "> CLOSING ROOM 101 SESSION...",
          "> SAVING EXPLORATION STATE...",
          "> RETURNING TO DI LAB PLAYGROUND HUB."
        ]
      };

      const lines = scripts[kind] || scripts.enter;
      matrixOverlay.classList.add("active");
      matrixOverlay.setAttribute("aria-hidden", "false");
      matrixLogEl.innerHTML = `<div class="matrix-lines"></div><div class="matrix-skip-hint">Double press to skip</div>`;
      const linesWrap = matrixLogEl.querySelector(".matrix-lines");

      let delay = 80;
      lines.forEach((line, idx) => {
        const tid = scheduleTimer(() => {
          if (!terminalActive || !linesWrap) return;
          const div = document.createElement("div");
          div.className = idx === lines.length - 1 ? "matrix-line highlight" : "matrix-line";
          div.textContent = line;
          linesWrap.appendChild(div);
        }, delay);
        terminalTimers.push(tid);
        delay += 320;
      });

      const endTid = scheduleTimer(() => {
        finishTerminalImmediately();
      }, delay + 340);
      terminalTimers.push(endTid);
    }

    const onDreamYes = () => {
      closeDreamModal();
      sfx.wakeSuccess();
      runTerminalSequence("wake", () => enterOverviewWake());
    };
    const onDreamNo = () => {
      closeDreamModal();
      const piObj = npcObjs.find((n) => n.isPI);
      if (piObj) {
        piObj.av.setBubble(getState().lang === "ko" ? "연구실 부스들을 더 둘러보렴!" : "Explore the booths more!", "#0284c7");
        piObj.bubbleTimer = 4.0;
      }
    };
    const onFpReenter = () => {
      runTerminalSequence("reenter", () => reenterFirstPerson());
    };

    window.__pgRunExitTerminal = (onDone) => {
      unlockPointer();
      runTerminalSequence("exit", onDone);
    };

    // Play entry terminal animation on launch (skippable via Double press to skip)
    runTerminalSequence("enter", null);

    if (dreamYesBtn) dreamYesBtn.addEventListener("click", onDreamYes);
    if (dreamNoBtn) dreamNoBtn.addEventListener("click", onDreamNo);
    const onDioramaToggle = () => {
      if (dioramaBtn) dioramaBtn.blur();
      const pop = document.getElementById("pg-meta-settings-pop");
      if (pop) pop.classList.remove("open");
      const settingsBtn = document.getElementById("pg-meta-settings-btn");
      if (settingsBtn) settingsBtn.setAttribute("aria-expanded", "false");
      if (overviewMode) {
        reenterFirstPerson();
      } else {
        if (!labDoorOpen) openHangarDoor();
        enterOverviewWake();
      }
    };
    if (fpToggleBtn) fpToggleBtn.addEventListener("click", onFpReenter);
    if (dioramaBtn) dioramaBtn.addEventListener("click", onDioramaToggle);

    // Lightweight Modular Booth Editor Overlay (injected inside viewport; cleaned up on exit)
    let activeBoothId = "kg";
    let selectedPaletteEntry = { kind: "prop", id: "samtanbyme" };
    let placeRotY = 0;
    let pendingScreenImage = "";

    const viewportEl = canvas.parentElement;
    const rosterCount = Array.isArray(core.OFFICIAL_LAB_ROSTER) ? core.OFFICIAL_LAB_ROSTER.length : 12;
    const editorEl = document.createElement("div");
    // Booth editor / Samtanbyme viewer copy follows the site language.
    const L = (koText, enText) => (getState().lang === "ko" ? koText : enText);
    editorEl.id = "pg-booth-editor";
    editorEl.className = "pg-booth-editor";
    editorEl.style.display = "none";
    editorEl.innerHTML = `
      <div class="pg-be-head">
        <strong id="pg-be-title" class="pg-be-title">${L("부스 꾸미기", "Decorate Booth")}</strong>
        <button type="button" id="pg-be-close" class="pg-be-close" aria-label="${L("닫기", "Close")}">✕</button>
      </div>
      <div id="pg-be-status" class="pg-be-status"></div>
      <div id="pg-be-link-wrap" class="pg-be-link-wrap" style="display:none;">
        <div class="pg-be-link-note">${L(
          `공식 연구실 명단(${rosterCount}명)에서 본인 이름을 1회 연동하면 담당 부스를 바로 꾸밀 수 있습니다.`,
          `Link your name once from the official lab roster (${rosterCount} members) to decorate your booth.`
        )}</div>
        <div class="pg-be-row">
          <select id="pg-be-link-select" class="pg-be-field"></select>
          <button type="button" id="pg-be-link-btn" class="pg-hud-btn pg-be-primary">${L("본인 연동", "Link Me")}</button>
        </div>
      </div>
      <div id="pg-be-controls" style="display:none;">
        <select id="pg-be-select" class="pg-be-field" style="width:100%;margin-bottom:8px;"></select>
        <div id="pg-be-screen-box" class="pg-be-screen-box">
          <div class="pg-be-section-lbl">${L("삼탠바이미 화면 (글 · 사진)", "Samtanbyme Screen (Text · Photo)")}</div>
          <input type="text" id="pg-be-stitle" maxlength="80" placeholder="${L("제목 (예: 연구 소개 / 포스터)", "Title (e.g. Research intro / Poster)")}" class="pg-be-field">
          <textarea id="pg-be-stext" rows="2" maxlength="500" placeholder="${L("화면에 표시할 글 입력...", "Text to show on the screen...")}" class="pg-be-field" style="resize:vertical;"></textarea>
          <div class="pg-be-row">
            <label class="pg-hud-btn pg-be-btn-sm" style="flex:1;cursor:pointer;">
              ${L("사진 올리기", "Upload Photo")}
              <input type="file" id="pg-be-sfile" accept="image/*" style="display:none;">
            </label>
            <button type="button" id="pg-be-sclearimg" class="pg-hud-btn pg-be-btn-sm">${L("사진 지우기", "Remove Photo")}</button>
          </div>
          <div id="pg-be-simg-status" class="pg-be-hint">${L("첨부 사진 없음 (텍스트 모드)", "No photo attached (text mode)")}</div>
          <button type="button" id="pg-be-sapply" class="pg-hud-btn pg-be-btn-sm pg-be-secondary" style="width:100%;">${L("배치된 삼탠바이미 화면에 반영", "Apply to Placed Samtanbyme")}</button>
        </div>
        <div class="pg-be-row" style="flex-wrap:wrap;margin-bottom:8px;">
          <button type="button" id="pg-be-add" class="pg-hud-btn pg-be-btn-sm" style="flex:1;">${L("+ 현재 위치 배치", "+ Place Here")}</button>
          <button type="button" id="pg-be-rot" class="pg-hud-btn pg-be-btn-sm">${L("회전 90°", "Rotate 90°")}</button>
          <button type="button" id="pg-be-undo" class="pg-hud-btn pg-be-btn-sm">${L("마지막 삭제", "Remove Last")}</button>
        </div>
        <button type="button" id="pg-be-save" class="pg-hud-btn pg-be-primary" style="width:100%;">${L("서버에 영구 저장", "Save to Server")}</button>
      </div>
    `;
    if (viewportEl) viewportEl.appendChild(editorEl);

    // Full-size Samtanbyme Screen Viewer Modal (opens when any visitor clicks a Samtanbyme)
    viewerEl = document.createElement("div");
    viewerEl.id = "pg-samtan-viewer";
    viewerEl.className = "pg-samtan-viewer";
    viewerEl.style.display = "none";
    viewerEl.innerHTML = `
      <div class="pg-sv-card">
        <div class="pg-sv-head">
          <strong id="pg-sv-title" class="pg-sv-title">${L("삼탠바이미 디스플레이", "Samtanbyme Display")}</strong>
          <button type="button" id="pg-sv-close" class="pg-hud-btn">${L("닫기", "Close")}</button>
        </div>
        <img id="pg-sv-img" class="pg-sv-img" style="display:none;" alt="${L("삼탠바이미 화면 이미지", "Samtanbyme screen image")}">
        <div id="pg-sv-text" class="pg-sv-text"></div>
      </div>
    `;
    if (viewportEl) viewportEl.appendChild(viewerEl);
    const svTitle = viewerEl.querySelector("#pg-sv-title");
    const svImg = viewerEl.querySelector("#pg-sv-img");
    const svText = viewerEl.querySelector("#pg-sv-text");
    const svClose = viewerEl.querySelector("#pg-sv-close");
    function closeSamtanViewer() {
      if (viewerEl) viewerEl.style.display = "none";
      syncCrosshairVisibility();
    }
    function openSamtanViewer(meta) {
      const m = (meta && meta.meta) || meta || {};
      clearMovementInputs();
      unlockPointer();
      if (svTitle) svTitle.textContent = m.screenTitle || L("삼탠바이미 디스플레이", "Samtanbyme Display");
      if (svImg) {
        const allowImg = window.YHIHProps && typeof window.YHIHProps.isAllowedScreenImageUrl === "function"
          ? window.YHIHProps.isAllowedScreenImageUrl(m.screenImage)
          : (typeof m.screenImage === "string" && /^(data:image\/|https?:\/\/)/i.test(m.screenImage.trim()));
        if (m.screenImage && allowImg) {
          svImg.src = m.screenImage;
          svImg.style.display = "block";
        } else {
          svImg.removeAttribute("src");
          svImg.style.display = "none";
        }
      }
      if (svText) {
        svText.textContent = m.screenText || (m.screenImage ? "" : L(
          "아직 등록된 글이나 사진이 없습니다. 담당자는 B키(부스 꾸미기)에서 화면을 편집할 수 있습니다.",
          "No text or photo yet. The booth owner can edit this screen with B (Decorate Booth)."
        ));
      }
      viewerEl.style.display = "flex";
      syncCrosshairVisibility();
    }
    if (svClose) svClose.addEventListener("click", closeSamtanViewer);
    viewerEl.addEventListener("click", (ev) => {
      if (ev.target === viewerEl) closeSamtanViewer();
    });

    // Add quick "부스 꾸미기 (B)" button to top-left HUD
    const hudTopLeft = viewportEl ? viewportEl.querySelector(".pg-hud-topleft") : null;
    const editorToggleBtn = document.createElement("button");
    editorToggleBtn.type = "button";
    editorToggleBtn.className = "pg-hud-btn";
    editorToggleBtn.id = "pg-booth-edit-btn";
    editorToggleBtn.textContent = getState().lang === "ko" ? "부스 꾸미기(B)" : "Decorate(B)";
    if (hudTopLeft) hudTopLeft.appendChild(editorToggleBtn);

    const beTitle = editorEl.querySelector("#pg-be-title");
    const beStatus = editorEl.querySelector("#pg-be-status");
    const beLinkWrap = editorEl.querySelector("#pg-be-link-wrap");
    const beLinkSelect = editorEl.querySelector("#pg-be-link-select");
    const beLinkBtn = editorEl.querySelector("#pg-be-link-btn");
    const beControls = editorEl.querySelector("#pg-be-controls");
    const beSelect = editorEl.querySelector("#pg-be-select");
    const beScreenBox = editorEl.querySelector("#pg-be-screen-box");
    const beSTitle = editorEl.querySelector("#pg-be-stitle");
    const beSText = editorEl.querySelector("#pg-be-stext");
    const beSFile = editorEl.querySelector("#pg-be-sfile");
    const beSClearImg = editorEl.querySelector("#pg-be-sclearimg");
    const beSImgStatus = editorEl.querySelector("#pg-be-simg-status");
    const beSApply = editorEl.querySelector("#pg-be-sapply");
    const beAddBtn = editorEl.querySelector("#pg-be-add");
    const beRotBtn = editorEl.querySelector("#pg-be-rot");
    const beUndoBtn = editorEl.querySelector("#pg-be-undo");
    const beSaveBtn = editorEl.querySelector("#pg-be-save");
    const beCloseBtn = editorEl.querySelector("#pg-be-close");

    function syncScreenEditorVisibility() {
      if (!beScreenBox) return;
      const bdata = boothDataMap.get(activeBoothId);
      const hasSamtan = Boolean(bdata && bdata.items.some((it) => it.id === "samtanbyme"));
      beScreenBox.style.display = selectedPaletteEntry.id === "samtanbyme" || hasSamtan ? "flex" : "none";
    }

    function readEditorScreenMeta() {
      const screenTitle = String((beSTitle && beSTitle.value) || "").trim().slice(0, 80);
      const screenText = String((beSText && beSText.value) || "").trim().slice(0, 500);
      const screenImage = pendingScreenImage || "";
      if (!screenTitle && !screenText && !screenImage) return undefined;
      return { screenTitle, screenText, screenImage };
    }

    function loadLatestSamtanToEditor() {
      const bdata = boothDataMap.get(activeBoothId);
      if (!bdata) return;
      const samtan = [...bdata.items].reverse().find((it) => it.id === "samtanbyme");
      const m = (samtan && (samtan.meta || samtan)) || {};
      if (beSTitle) beSTitle.value = m.screenTitle || "";
      if (beSText) beSText.value = m.screenText || "";
      pendingScreenImage = m.screenImage || "";
      if (beSImgStatus) {
        beSImgStatus.textContent = pendingScreenImage ? L("사진 첨부됨 (적용/저장 시 반영)", "Photo attached (applies on Apply/Save)") : L("첨부 사진 없음 (텍스트 모드)", "No photo attached (text mode)");
      }
      syncScreenEditorVisibility();
    }

    // Populate palette dynamically from shared YHIHRegistry (clean furniture only, Samtanbyme first!)
    function populateEditorPalette() {
      if (!beSelect) return;
      const props = reg.listProps({ tag: "furniture" });
      beSelect.innerHTML =
        `<optgroup label="${L("연구실 가구 · 삼탠바이미", "Lab Furniture · Samtanbyme")} (${props.length})">` +
        props.map((p) => `<option value="prop:${p.id}">${p.name}</option>`).join("") +
        `</optgroup>`;
      beSelect.value = `${selectedPaletteEntry.kind}:${selectedPaletteEntry.id}`;
      if (!beSelect.value && props.length > 0) {
        selectedPaletteEntry = { kind: "prop", id: props[0].id };
        beSelect.value = `prop:${props[0].id}`;
      }
      syncScreenEditorVisibility();
    }
    populateEditorPalette();

    function detectNearestBoothId() {
      let bestId = "kg";
      let bestDist = Infinity;
      allBoothIds.forEach((bid) => {
        const bc = getBoothCenter(bid);
        const d = Math.hypot(player.x - bc.x, player.z - bc.z);
        if (d < bestDist) {
          bestDist = d;
          bestId = bid;
        }
      });
      return bestId;
    }

    function updateBoothEditorAccessUI() {
      if (!editorOpen) return;
      const ko = getState().lang === "ko";
      const st = stationList.find((s) => s.id === activeBoothId);
      const label = st ? (ko ? st.shortKo : st.shortEn) : activeBoothId.toUpperCase();
      if (beTitle) beTitle.textContent = ko ? `부스 꾸미기 · ${label}` : `Decorate Booth · ${label}`;
      const canEdit = canCurrentUserEditBooth(activeBoothId);
      const bdata = boothDataMap.get(activeBoothId);
      const count = bdata ? bdata.items.length : 0;

      const needsMemberLink = Boolean(
        currentGhUser &&
          !currentGhUser.linkedMemberName &&
          Array.isArray(core.OFFICIAL_LAB_ROSTER)
      );
      if (beLinkWrap) {
        if (needsMemberLink) {
          beLinkWrap.style.display = "block";
          if (beLinkSelect) {
            const byMember = (core.memberLinkCache && core.memberLinkCache.byMember) || {};
            const prevVal = beLinkSelect.value;
            beLinkSelect.innerHTML = "";
            const ph = document.createElement("option");
            ph.value = "";
            ph.textContent = L("본인 이름 선택 (공식 명단)", "Select your name (official roster)");
            beLinkSelect.appendChild(ph);
            core.OFFICIAL_LAB_ROSTER.forEach((m) => {
              const opt = document.createElement("option");
              opt.value = m.nameKo;
              const owner = byMember[m.nameKo];
              if (owner) {
                opt.disabled = true;
                opt.textContent = L(`${m.nameKo} (연동됨 @${owner})`, `${m.nameKo} (linked @${owner})`);
              } else {
                opt.textContent = `${m.nameKo} (${m.nameEn})`;
              }
              beLinkSelect.appendChild(opt);
            });
            if (prevVal && !byMember[prevVal]) beLinkSelect.value = prevVal;
          }
        } else {
          beLinkWrap.style.display = "none";
        }
      }

      if (!core.getStoredAuthToken()) {
        beStatus.textContent = L("GitHub 로그인(#calendar 또는 YHIH) 후 담당 연구존 부스를 꾸밀 수 있습니다.", "Sign in with GitHub (#calendar or YHIH) to decorate your research zone booth.");
        beControls.style.display = "none";
      } else if (!canEdit) {
        const who = currentGhUser
          ? currentGhUser.linkedMemberName
            ? `${currentGhUser.linkedMemberName} (@${currentGhUser.login})`
            : `@${currentGhUser.login}`
          : L("확인 중", "checking");
        beStatus.textContent = L(
          `현재 계정(${who})은 이 존 담당자가 아닙니다. 본인 담당 연구존에서 B키를 눌러 주세요.`,
          `This account (${who}) does not own this zone. Press B in your own research zone.`
        );
        beControls.style.display = "none";
      } else {
        const who = currentGhUser.linkedMemberName ? `${currentGhUser.linkedMemberName} (@${currentGhUser.login})` : currentGhUser.login;
        const rotDeg = Math.round((placeRotY * 180) / Math.PI);
        beStatus.textContent = L(
          `담당 권한 확인됨 (${who}) · 배치 ${count}/24 · 회전 ${rotDeg}°`,
          `Owner verified (${who}) · Placed ${count}/24 · Rotation ${rotDeg}°`
        );
        beControls.style.display = "block";
      }
    }

    if (beLinkBtn) {
      beLinkBtn.addEventListener("click", async () => {
        if (!currentGhUser || !beLinkSelect) return;
        const chosen = String(beLinkSelect.value || "").trim();
        if (!chosen) {
          beStatus.textContent = L("공식 명단에서 본인 이름을 먼저 선택해 주세요.", "Select your name from the official roster first.");
          return;
        }
        if (
          !window.confirm(
            L(
              `${chosen}님으로 현재 GitHub 계정(@${currentGhUser.login})을 연동할까요?\n연동 후 오등록 해제는 관리자에게 문의해야 합니다.`,
              `Link the current GitHub account (@${currentGhUser.login}) as ${chosen}?\nTo undo a wrong link later, contact an admin.`
            )
          )
        ) {
          return;
        }
        beLinkBtn.disabled = true;
        beLinkBtn.textContent = L("연동 중...", "Linking...");
        const res = await core.submitMemberLink(chosen, core.getStoredAuthToken(), "link");
        beLinkBtn.disabled = false;
        beLinkBtn.textContent = L("본인 연동", "Link Me");
        if (!res.ok) {
          beStatus.textContent = res.error || L("멤버 연동에 실패했습니다.", "Member link failed.");
          await core.fetchMemberLinks(true);
          updateBoothEditorAccessUI();
          return;
        }
        currentGhUser.linkedMemberName = chosen;
        currentGhUser.linkedMember = core.resolveLinkedMember(currentGhUser.login, chosen);
        try {
          window.localStorage.setItem("yhih_player_name_v1", chosen);
        } catch (_) {}
        sfx.discover();
        updateBoothEditorAccessUI();
      });
    }

    function setEditorOpen(nextOpen) {
      editorOpen = Boolean(nextOpen);
      if (editorOpen) {
        clearMovementInputs();
        unlockPointer();
        activeBoothId = detectNearestBoothId();
        populateEditorPalette();
        loadLatestSamtanToEditor();
        editorEl.style.display = "block";
        updateBoothEditorAccessUI();
      } else {
        editorEl.style.display = "none";
      }
      syncCrosshairVisibility();
    }

    editorToggleBtn.addEventListener("click", () => {
      editorToggleBtn.blur();
      setEditorOpen(!editorOpen);
    });
    if (beCloseBtn) beCloseBtn.addEventListener("click", () => setEditorOpen(false));
    if (beSelect) {
      beSelect.addEventListener("change", () => {
        const [kind, id] = String(beSelect.value || "prop:samtanbyme").split(":");
        selectedPaletteEntry = { kind: kind === "object" ? "object" : "prop", id: id || "samtanbyme" };
        syncScreenEditorVisibility();
        beSelect.blur();
      });
    }
    if (beSFile) {
      beSFile.addEventListener("change", async () => {
        const f = beSFile.files && beSFile.files[0];
        if (!f || !window.YHIHProps || !window.YHIHProps.compressScreenImageFile) return;
        if (beSImgStatus) beSImgStatus.textContent = L("사진 최적화 중...", "Optimizing photo...");
        try {
          pendingScreenImage = await window.YHIHProps.compressScreenImageFile(f, 480, 270, 0.78);
          if (beSImgStatus) beSImgStatus.textContent = L(`사진 첨부됨 (${Math.round(pendingScreenImage.length / 1024)}KB)`, `Photo attached (${Math.round(pendingScreenImage.length / 1024)} KB)`);
        } catch (err) {
          if (beSImgStatus) beSImgStatus.textContent = (err && err.message) || L("사진 처리 실패", "Photo processing failed");
        }
        beSFile.value = "";
      });
    }
    if (beSClearImg) {
      beSClearImg.addEventListener("click", () => {
        beSClearImg.blur();
        pendingScreenImage = "";
        if (beSImgStatus) beSImgStatus.textContent = L("첨부 사진 제거됨 (텍스트 모드)", "Photo removed (text mode)");
      });
    }
    if (beSApply) {
      beSApply.addEventListener("click", () => {
        beSApply.blur();
        if (!canCurrentUserEditBooth(activeBoothId)) return;
        const bdata = boothDataMap.get(activeBoothId);
        if (!bdata) return;
        const samtan = [...bdata.items].reverse().find((it) => it.id === "samtanbyme");
        if (!samtan) {
          beStatus.textContent = L("먼저 '+ 현재 위치 배치'로 삼탠바이미를 부스에 배치해 주세요.", "Place a Samtanbyme in the booth first with '+ Place Here'.");
          return;
        }
        samtan.meta = readEditorScreenMeta();
        rebuildBoothVisuals(activeBoothId);
        sfx.discover();
        beStatus.textContent = L("삼탠바이미 화면을 반영했습니다. '서버에 영구 저장'을 눌러 저장하세요.", "Screen applied to the Samtanbyme. Press 'Save to Server' to keep it.");
      });
    }
    if (beRotBtn) {
      beRotBtn.addEventListener("click", () => {
        beRotBtn.blur();
        placeRotY = (placeRotY + Math.PI * 0.5) % (Math.PI * 2);
        updateBoothEditorAccessUI();
      });
    }
    if (beAddBtn) {
      beAddBtn.addEventListener("click", () => {
        beAddBtn.blur();
        if (!canCurrentUserEditBooth(activeBoothId)) return;
        const bdata = boothDataMap.get(activeBoothId);
        if (!bdata || bdata.items.length >= 24) return;
        const bc = getBoothCenter(activeBoothId);
        const maxX = activeBoothId === "pi" ? 3.4 : 2.3;
        const maxZ = activeBoothId === "pi" ? 2.2 : 1.5;
        const relX = Math.max(-maxX, Math.min(maxX, Number((player.x - bc.x).toFixed(2))));
        const relZ = Math.max(-maxZ, Math.min(maxZ, Number((player.z - bc.z).toFixed(2))));
        const newItem = {
          kind: selectedPaletteEntry.kind,
          id: selectedPaletteEntry.id,
          x: relX,
          y: 0,
          z: relZ,
          rotY: Number(placeRotY.toFixed(3))
        };
        if (newItem.id === "samtanbyme") {
          const m = readEditorScreenMeta();
          if (m) newItem.meta = m;
        }
        bdata.items.push(newItem);
        rebuildBoothVisuals(activeBoothId);
        syncScreenEditorVisibility();
        sfx.pickUp();
        updateBoothEditorAccessUI();
      });
    }
    if (beUndoBtn) {
      beUndoBtn.addEventListener("click", () => {
        beUndoBtn.blur();
        if (!canCurrentUserEditBooth(activeBoothId)) return;
        const bdata = boothDataMap.get(activeBoothId);
        if (!bdata || bdata.items.length === 0) return;
        bdata.items.pop();
        rebuildBoothVisuals(activeBoothId);
        loadLatestSamtanToEditor();
        updateBoothEditorAccessUI();
      });
    }
    if (beSaveBtn) {
      beSaveBtn.addEventListener("click", async () => {
        beSaveBtn.blur();
        const tok = core.getStoredAuthToken();
        if (!WORKER_ORIGIN) {
          beStatus.textContent = L("서버 API 주소가 설정되지 않았습니다.", "Server API origin is not configured.");
          return;
        }
        if (!tok || !canCurrentUserEditBooth(activeBoothId)) return;
        const bdata = boothDataMap.get(activeBoothId);
        beStatus.textContent = L("서버에 저장 중...", "Saving to server...");
        try {
          const res = await fetch(`${WORKER_ORIGIN}/api/metalab-booths`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${tok}`
            },
            body: JSON.stringify({
              boothId: activeBoothId,
              items: bdata.items,
              note: bdata.note || ""
            })
          });
          const json = await res.json().catch(() => null);
          if (res.ok && json && json.ok) {
            beStatus.textContent = L("저장 완료! 이제 모든 방문자에게 반영됩니다.", "Saved! Every visitor now sees this booth.");
            sfx.discover();
          } else {
            beStatus.textContent = (json && json.error) || L(`저장 실패 (HTTP ${res.status})`, `Save failed (HTTP ${res.status})`);
          }
        } catch (_) {
          beStatus.textContent = L("네트워크 오류로 저장하지 못했습니다.", "Network error: could not save.");
        }
      });
    }

    // Center Crosshair Interaction (E key or Left Click while pointer-locked)
    const raycaster = new THREE.Raycaster();
    const centerNdc = new THREE.Vector2(0, 0);

    function triggerCenterInteract() {
      if (overviewMode) return;
      raycaster.setFromCamera(centerNdc, camera);

      // 1) Hangar door check
      if (!labDoorOpen && hangarDoor && hangarDoor.hitMeshes.length > 0) {
        const doorHits = raycaster.intersectObjects(hangarDoor.hitMeshes, false);
        if (doorHits.length > 0 && doorHits[0].distance <= 6.5) {
          openHangarDoor();
          return;
        }
      }

      // 2) NPC / Prof. Kang check
      const nHits = raycaster.intersectObjects(npcHitMeshes, false);
      if (nHits.length > 0 && nHits[0].distance <= 5.5) {
        const entry = nHits[0].object.userData.npcEntry;
        if (entry) {
          if (entry.isPI) {
            openDreamModal();
            return;
          }
          if (!carriedNpc) {
            carriedNpc = entry;
            entry.squadState = "carried";
            const idx = squad.indexOf(entry);
            if (idx >= 0) squad.splice(idx, 1);
            sfx.pickUp();
            entry.av.setBubble(getState().lang === "ko" ? "어디로 던지려고요?!" : "Where are we going?!", "#0284c7");
            entry.bubbleTimer = 2.6;
            syncPikminBadge();
            return;
          }
        }
      }

      // 3) Samtanbyme screen click -> full-size viewer; otherwise Research Zone Booth -> HUD drawer
      const sHits = raycaster.intersectObjects(stationHitMeshes.concat(staticBoothHitMeshes), false);
      if (sHits.length > 0 && sHits[0].distance <= 7.5) {
        const hitObj = sHits[0].object;
        if (hitObj && hitObj.userData && hitObj.userData.samtanbymeItem) {
          openSamtanViewer(hitObj.userData.samtanbymeItem);
          sfx.discover();
          return;
        }
        const bid = hitObj && hitObj.userData ? hitObj.userData.boothId : "";
        if (bid) {
          if (bid === "pi") {
            openDreamModal();
          } else if (typeof onSelectStation === "function") {
            unlockPointer();
            onSelectStation(bid, true);
            sfx.discover();
          }
        }
      }
    }

    // Diorama (overhead) view: click / tap a research booth on the canvas to open its zone drawer
    const pickNdc = new THREE.Vector2();
    function triggerOverviewPick(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pickNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pickNdc, camera);
      const hits = raycaster.intersectObjects(stationHitMeshes.concat(staticBoothHitMeshes), false);
      const hitObj = hits.length > 0 ? hits[0].object : null;
      const bid = hitObj && hitObj.userData ? hitObj.userData.boothId : "";
      if (!bid) return;
      if (bid === "pi") {
        sfx.discover();
        openDreamModal();
      } else if (typeof onSelectStation === "function") {
        onSelectStation(bid, true);
        sfx.discover();
      }
    }

    // Input Listeners (YHIH-identical WASD + Pointer Lock + Mobile Multi-Touch Pointer Drag & D-pad)
    let dragStartX = 0;
    let dragStartY = 0;
    let dragMovedDist = 0;

    const onPointerLockChange = () => {
      pointerLocked = document.pointerLockElement === canvas;
    };
    document.addEventListener("pointerlockchange", onPointerLockChange);

    const onCanvasPointerDown = (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;

      // Blur any focused editor select/input when interacting with the 3D canvas so WASD works immediately
      const ae = document.activeElement;
      if (ae && ae !== canvas && typeof ae.blur === "function") {
        try { ae.blur(); } catch (_) {}
      }

      // Clear any accidental mobile text selection so OS selection handles can never hijack touch drags
      if (window.getSelection) {
        try {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) sel.removeAllRanges();
        } catch (_) {}
      }

      if (e.pointerType === "mouse" && !overviewMode && !editorOpen) {
        if (pointerLocked) {
          triggerCenterInteract();
          return;
        }
        if (canvas.requestPointerLock) {
          try {
            const p = canvas.requestPointerLock();
            if (p && typeof p.catch === "function") p.catch(() => {});
          } catch (_) {}
        }
      }

      if (activeLookPointerId === null) {
        activeLookPointerId = e.pointerId;
        draggingLook = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        dragMovedDist = 0;
        if (typeof canvas.setPointerCapture === "function") {
          try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        }
      }
    };

    const onCanvasPointerMove = (e) => {
      if (e.pointerId !== activeLookPointerId || !draggingLook) return;
      const dx = e.clientX - lastDragX;
      const dy = e.clientY - lastDragY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      dragMovedDist += Math.hypot(dx, dy);

      if (overviewMode) {
        overviewYaw -= dx * 0.006;
        overviewPitch = Math.max(0.35, Math.min(1.42, overviewPitch + dy * 0.005));
      } else if (!pointerLocked) {
        const sens = e.pointerType === "touch" ? 0.0055 : 0.0045;
        player.yaw -= dx * sens;
        player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch - dy * sens));
      }
    };

    const onCanvasPointerUp = (e) => {
      if (e.pointerId !== activeLookPointerId) return;
      const wasTap = e.pointerType === "touch" && dragMovedDist < 10 && !overviewMode && !editorOpen;
      const wasOverviewTap = overviewMode && !editorOpen && e.type === "pointerup" && dragMovedDist < 8;
      activeLookPointerId = null;
      draggingLook = false;
      if (typeof canvas.releasePointerCapture === "function") {
        try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      if (wasTap) {
        triggerCenterInteract();
      } else if (wasOverviewTap) {
        triggerOverviewPick(e.clientX, e.clientY);
      }
    };

    const onWindowMouseMove = (e) => {
      if (!pointerLocked || overviewMode) return;
      player.yaw -= (e.movementX || 0) * 0.0024;
      player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch - (e.movementY || 0) * 0.0024));
    };

    const onWheel = (e) => {
      if (!overviewMode) return;
      e.preventDefault();
      overviewDist = Math.max(16, Math.min(56, overviewDist + e.deltaY * 0.03));
    };

    const onKeyDown = (e) => {
      if (terminalActive) {
        handleTerminalSkipPress(e);
        return;
      }
      if (e.code === "Escape") {
        if (isSamtanViewerOpen()) {
          e.preventDefault();
          closeSamtanViewer();
          return;
        }
        if (isDreamModalOpen()) {
          e.preventDefault();
          closeDreamModal();
          return;
        }
        if (editorOpen) {
          e.preventDefault();
          setEditorOpen(false);
          return;
        }
      }
      if (isDreamModalOpen() || isSamtanViewerOpen()) return;
      const ae = document.activeElement;
      if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT")) return;
      keys[e.code] = true;
      if (e.code === "KeyE" && !e.repeat) triggerCenterInteract();
      else if (e.code === "KeyR" && !e.repeat) whistleGather();
      else if (e.code === "KeyF" && !e.repeat) throwSquadMember();
      else if (e.code === "KeyQ" && !e.repeat) releaseAllSquad();
      else if (e.code === "KeyB" && !e.repeat) setEditorOpen(!editorOpen);
      else if (e.code === "Space" && !overviewMode && player.onGround) {
        e.preventDefault();
        if (ae && ae.tagName === "BUTTON" && typeof ae.blur === "function") ae.blur();
        player.vy = 6.2;
        player.onGround = false;
      }
    };

    const onKeyUp = (e) => {
      keys[e.code] = false;
    };
    const onWindowBlur = () => {
      Object.keys(keys).forEach((k) => { keys[k] = false; });
      dpadVec.x = 0;
      dpadVec.z = 0;
    };

    const onPreventSelect = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      e.preventDefault();
    };
    if (viewportEl) {
      viewportEl.addEventListener("selectstart", onPreventSelect);
      viewportEl.addEventListener("contextmenu", onPreventSelect);
    }

    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", onCanvasPointerDown);
    window.addEventListener("pointermove", onCanvasPointerMove);
    window.addEventListener("pointerup", onCanvasPointerUp);
    window.addEventListener("pointercancel", onCanvasPointerUp);
    window.addEventListener("mousemove", onWindowMouseMove);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);

    // Wire HUD action buttons (Interact / Whistle / Throw / Drop / D-Pad)
    const interactBtn = document.getElementById("pg-interact-btn");
    const whistleBtn = document.getElementById("pg-whistle-btn");
    const throwBtn = document.getElementById("pg-throw-btn");
    const dropBtn = document.getElementById("pg-drop-btn");
    const onInteractClick = () => { if (interactBtn) interactBtn.blur(); triggerCenterInteract(); };
    const onWhistleClick = () => { if (whistleBtn) whistleBtn.blur(); whistleGather(); };
    const onThrowClick = () => { if (throwBtn) throwBtn.blur(); throwSquadMember(); };
    const onDropClick = () => { if (dropBtn) dropBtn.blur(); releaseAllSquad(); };
    if (interactBtn) interactBtn.addEventListener("click", onInteractClick);
    if (whistleBtn) whistleBtn.addEventListener("click", onWhistleClick);
    if (throwBtn) throwBtn.addEventListener("click", onThrowClick);
    if (dropBtn) dropBtn.addEventListener("click", onDropClick);

    const dpadBtns = Array.from(document.querySelectorAll("[data-dpad]"));
    const dpadHandlers = [];
    dpadBtns.forEach((btn) => {
      const [dx, dz] = String(btn.getAttribute("data-dpad") || "0,0").split(",").map(Number);
      const down = (ev) => { ev.preventDefault(); ev.stopPropagation(); dpadVec.x = dx; dpadVec.z = dz; btn.classList.add("pressed"); };
      const up = () => { dpadVec.x = 0; dpadVec.z = 0; btn.classList.remove("pressed"); };
      btn.addEventListener("pointerdown", down);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointercancel", up);
      btn.addEventListener("pointerleave", up);
      dpadHandlers.push({ btn, down, up });
    });

    // Expose Teleport API for app.js zone chips
    window.__pgTeleport3D = (stationId) => {
      const bc = getBoothCenter(stationId);
      if (!labDoorOpen) openHangarDoor();
      player.x = bc.side === 0 ? 0 : bc.x - bc.side * 2.4;
      player.z = bc.side === 0 ? bc.z + 3.2 : bc.z;
      player.y = 0;
      player.vy = 0;
      player.onGround = true;
      player.yaw = bc.side === 0 ? 0 : (bc.side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
      player.pitch = 0;
      if (typeof onExploreZone === "function") onExploreZone(stationId);
    };
    window.__pgNotifyJobSubmit = (job) => {
      sfx.discover();
      const hpcNpc = npcObjs.find((n) => n.boothId === "hpc");
      if (hpcNpc) {
        const jName = (job && job.name) || "SLURM";
        hpcNpc.av.setBubble(`sbatch ${jName} 제출!`, "#0284c7");
        hpcNpc.bubbleTimer = 3.2;
      }
    };

    // Lightweight Circular Radar Minimap
    const miniCv = document.getElementById("pg-minimap");
    const miniCtx = miniCv ? miniCv.getContext("2d") : null;
    function drawMinimap() {
      if (!miniCtx || !miniCv) return;
      const w = miniCv.width;
      const h = miniCv.height;
      const cx = w * 0.5;
      const cy = h * 0.5;
      miniCtx.clearRect(0, 0, w, h);
      miniCtx.save();
      miniCtx.beginPath();
      miniCtx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
      miniCtx.clip();
      miniCtx.fillStyle = "rgba(15, 23, 42, 0.86)";
      miniCtx.fillRect(0, 0, w, h);

      const scale = 2.6;
      allBoothIds.forEach((bid) => {
        const bc = getBoothCenter(bid);
        const rx = cx + (bc.x - player.x) * scale;
        const ry = cy + (bc.z - player.z) * scale;
        miniCtx.fillStyle = bc.accent;
        miniCtx.beginPath();
        miniCtx.arc(rx, ry, 4.5, 0, Math.PI * 2);
        miniCtx.fill();
      });

      // Player triangle
      miniCtx.translate(cx, cy);
      miniCtx.rotate(-player.yaw);
      miniCtx.fillStyle = "#38bdf8";
      miniCtx.beginPath();
      miniCtx.moveTo(0, -7);
      miniCtx.lineTo(-5, 6);
      miniCtx.lineTo(5, 6);
      miniCtx.closePath();
      miniCtx.fill();
      miniCtx.restore();
    }

    // Main Animation Loop
    let rafId = null;
    let lastTs = performance.now();
    let minimapAccum = 0;
    const visitedLocal = new Set();

    function animate(now) {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
      lastTs = now;
      const nowSec = now * 0.001;

      // 1) Player Movement (1st-person)
      if (!overviewMode) {
        let moveF = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - dpadVec.z;
        let moveR = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + dpadVec.x;
        const mag = Math.hypot(moveF, moveR);
        if (mag > 0.01) {
          moveF /= mag;
          moveR /= mag;
          const spd = keys.ShiftLeft || keys.ShiftRight ? 8.2 : 5.2;
          const sinY = Math.sin(player.yaw);
          const cosY = Math.cos(player.yaw);
          const prevX = player.x;
          const prevZ = player.z;
          const wallBand = 0.65;
          const doorwayHalfW = 2.15;
          // Axis-separated resolution against the glass partition: never teleport, only stop motion
          // that would push further into the wall.
          let nx = Math.max(-HALF_W + 0.65, Math.min(HALF_W - 0.65, prevX + (-sinY * moveF + cosY * moveR) * spd * dt));
          if (Math.abs(prevZ - PARTITION_Z) < wallBand && Math.abs(nx) > doorwayHalfW) {
            // Inside the doorway band: slide along x only up to the door jamb.
            const maxAbsX = Math.max(doorwayHalfW, Math.abs(prevX));
            nx = Math.sign(nx) * Math.min(Math.abs(nx), maxAbsX);
          }
          let nz = Math.max(Z_NORTH + 0.7, Math.min(Z_SOUTH - 0.7, prevZ + (-cosY * moveF - sinY * moveR) * spd * dt));
          const blockedByDoor = !labDoorOpen;
          const blockedBySideWall = Math.abs(nx) > doorwayHalfW;
          if (blockedByDoor || blockedBySideWall) {
            if (prevZ >= PARTITION_Z && nz < PARTITION_Z + wallBand) {
              nz = Math.max(nz, Math.min(prevZ, PARTITION_Z + wallBand));
            } else if (prevZ < PARTITION_Z && nz > PARTITION_Z - wallBand) {
              nz = Math.min(nz, Math.max(prevZ, PARTITION_Z - wallBand));
            }
          }
          player.x = nx;
          player.z = nz;
        }

        // Gravity & Jump
        if (!player.onGround || player.y > 0) {
          player.vy -= 17.5 * dt;
          player.y += player.vy * dt;
          if (player.y <= 0) {
            player.y = 0;
            player.vy = 0;
            player.onGround = true;
          }
        }

        // Auto-open Hangar Door when walking right up to it
        if (!labDoorOpen && Math.abs(player.x) < 2.5 && Math.abs(player.z - PARTITION_Z) < 2.2) {
          openHangarDoor();
        }

        // Zone proximity discovery
        allBoothIds.forEach((bid) => {
          const bc = getBoothCenter(bid);
          if (Math.hypot(player.x - bc.x, player.z - bc.z) < 3.2 && !visitedLocal.has(bid)) {
            visitedLocal.add(bid);
            if (typeof onExploreZone === "function") onExploreZone(bid);
          }
        });

        // Update 1st-person camera
        camera.position.set(player.x, player.y + player.eyeHeight, player.z);
        camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");

        // Context interact prompt
        if (interactPromptEl) {
          if (editorOpen || isDreamModalOpen() || isSamtanViewerOpen()) {
            interactPromptEl.textContent = "";
            interactPromptEl.classList.remove("visible");
          } else if (now < promptToastUntil && promptToastText) {
            interactPromptEl.textContent = promptToastText;
            interactPromptEl.classList.add("visible");
          } else {
            const ko = getState().lang === "ko";
            let promptText = "";
            if (!pointerLocked && !kit.isTouch && window.innerWidth > 860) {
              promptText = ko ? "화면을 클릭하여 1인칭 탐험 시작 · [B] 부스 꾸미기 · [Tab] 연구실 HUD" : "Click to lock mouse (1st-Person) · [B] Decorate · [Tab] Lab HUD";
            } else if (!labDoorOpen && Math.abs(player.z - PARTITION_Z) < 4.5) {
              promptText = ko ? "[E / 클릭] 유리 자동문 열고 DI Lab 입장" : "[E / Click] Open Glass Door & Enter DI Lab";
            } else if (Math.hypot(player.x, player.z - (-17.2)) < 4.2) {
              promptText = ko ? "[E / 클릭] 강준희 교수님과 대화하기" : "[E / Click] Talk to Prof. Kang";
            }
            interactPromptEl.textContent = promptText;
            interactPromptEl.classList.toggle("visible", Boolean(promptText));
          }
        }
      } else {
        // 3rd-Person Overview Camera (unlocked via Dream Exit)
        if (interactPromptEl) {
          interactPromptEl.textContent = "";
          interactPromptEl.classList.remove("visible");
        }
        playerAv.root.position.set(player.x, 0, player.z);
        playerAv.bodyPivot.rotation.y = player.yaw + Math.PI;
        avatarApi.updateAvatarPose(playerAv, { mode: "idle", phase: nowSec }, dt, nowSec);
        camera.position.set(
          Math.sin(overviewYaw) * Math.cos(overviewPitch) * overviewDist,
          Math.sin(overviewPitch) * overviewDist,
          Math.cos(overviewYaw) * Math.cos(overviewPitch) * overviewDist
        );
        camera.lookAt(0, 1.0, -2.0);
      }

      // 2) Update dynamic booth objects & Hangar door
      updatables.forEach((u) => u.update(dt, nowSec));
      boothRuntimeGroups.forEach((rt) => {
        rt.entries.forEach((en) => {
          if (en.obj && typeof en.obj.update === "function") en.obj.update(dt, nowSec);
        });
      });

      // 3) Update NPCs & Pikmin Squad
      npcObjs.forEach((no, idx) => {
        if (no.bubbleTimer > 0) {
          no.bubbleTimer -= dt;
          if (no.bubbleTimer <= 0) no.av.setBubble("");
        }
        if (no.squadState === "carried") {
          const fwdX = -Math.sin(player.yaw);
          const fwdZ = -Math.cos(player.yaw);
          no.wx = player.x + fwdX * 1.15;
          no.wy = player.y + 0.55;
          no.wz = player.z + fwdZ * 1.15;
          no.av.root.position.set(no.wx, no.wy, no.wz);
          avatarApi.updateAvatarPose(no.av, { mode: "idle" }, dt, nowSec);
        } else if (no.squadState === "thrown") {
          no.vy -= 14.0 * dt;
          no.wx = Math.max(-HALF_W + 0.7, Math.min(HALF_W - 0.7, no.wx + no.vx * dt));
          no.wz = Math.max(Z_NORTH + 0.8, Math.min(Z_SOUTH - 0.8, no.wz + no.vz * dt));
          no.wy += no.vy * dt;
          if (no.wy <= 0) {
            no.wy = 0;
            no.vx = 0;
            no.vy = 0;
            no.vz = 0;
            no.squadState = "idle";
            fx.spawnSmokePuff(new THREE.Vector3(no.wx, 0.25, no.wz), 0, 0.4, 0, 0.3, 0.6, 0.5);
          }
          no.av.root.position.set(no.wx, no.wy, no.wz);
        } else if (no.squadState === "follow") {
          const slot = squad.indexOf(no);
          const ang = player.yaw + Math.PI + (slot - (squad.length - 1) * 0.5) * 0.55;
          const tx = player.x + Math.sin(ang) * 1.9;
          const tz = player.z + Math.cos(ang) * 1.9;
          const dx = tx - no.wx;
          const dz = tz - no.wz;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.25) {
            const step = Math.min(dist, 5.4 * dt);
            no.wx += (dx / dist) * step;
            no.wz += (dz / dist) * step;
            no.av.bodyPivot.rotation.y = Math.atan2(dx, dz);
            no.phase += dt * 11;
            avatarApi.updateAvatarPose(no.av, { mode: "walk", phase: no.phase }, dt, nowSec);
          } else {
            avatarApi.updateAvatarPose(no.av, { mode: "idle" }, dt, nowSec);
          }
          no.av.root.position.set(no.wx, 0, no.wz);
        } else {
          no.av.root.position.set(no.wx, 0, no.wz);
          avatarApi.updateAvatarPose(no.av, { mode: "idle", phase: nowSec + idx }, dt, nowSec);
        }
      });

      fx.update(dt);
      if (kit.cloudMesh) {
        kit.cloudMesh.material.map.offset.x = (nowSec * 0.004) % 1;
      }

      minimapAccum += dt;
      if (minimapAccum >= 0.12) {
        minimapAccum = 0;
        drawMinimap();
      }

      renderer.render(scene, camera);
    }

    const syncLangHook = () => {
      const koNow = getState().lang === "ko";
      syncCameraButtons();
      syncMetaGfxBtn();
      syncPikminBadge();
      if (editorToggleBtn) editorToggleBtn.textContent = koNow ? "부스 꾸미기(B)" : "Decorate(B)";
      updateBoothEditorAccessUI();
      if (hangarDoor && hangarDoor.promptSprite && hangarDoor.promptSprite.userData && typeof hangarDoor.promptSprite.userData.setLabel === "function") {
        hangarDoor.promptSprite.userData.setLabel(koNow ? "클릭 / E · DI Lab 입장" : "Click / E · Enter DI Lab");
      }
    };
    window.__pgSyncLang = syncLangHook;

    rafId = requestAnimationFrame(animate);

    return function cleanup3D() {
      disposed = true;
      if (window.__pgSyncLang === syncLangHook) window.__pgSyncLang = null;
      if (rafId) cancelAnimationFrame(rafId);
      activeTimers.forEach(clearTimeout);
      activeTimers.clear();
      unlockPointer();

      if (matrixOverlay) matrixOverlay.removeEventListener("pointerdown", handleTerminalSkipPress);
      if (viewportEl) {
        viewportEl.removeEventListener("selectstart", onPreventSelect);
        viewportEl.removeEventListener("contextmenu", onPreventSelect);
      }
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      canvas.removeEventListener("pointerdown", onCanvasPointerDown);
      window.removeEventListener("pointermove", onCanvasPointerMove);
      window.removeEventListener("pointerup", onCanvasPointerUp);
      window.removeEventListener("pointercancel", onCanvasPointerUp);
      window.removeEventListener("mousemove", onWindowMouseMove);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      if (dreamYesBtn) dreamYesBtn.removeEventListener("click", onDreamYes);
      if (dreamNoBtn) dreamNoBtn.removeEventListener("click", onDreamNo);
      if (fpToggleBtn) fpToggleBtn.removeEventListener("click", onFpReenter);
      if (dioramaBtn) dioramaBtn.removeEventListener("click", onDioramaToggle);
      if (gfxBtn) gfxBtn.removeEventListener("click", onGfxToggle);
      if (interactBtn) interactBtn.removeEventListener("click", onInteractClick);
      if (whistleBtn) whistleBtn.removeEventListener("click", onWhistleClick);
      if (throwBtn) throwBtn.removeEventListener("click", onThrowClick);
      if (dropBtn) dropBtn.removeEventListener("click", onDropClick);
      dpadHandlers.forEach(({ btn, down, up }) => {
        btn.removeEventListener("pointerdown", down);
        btn.removeEventListener("pointerup", up);
        btn.removeEventListener("pointercancel", up);
        btn.removeEventListener("pointerleave", up);
      });

      if (editorEl.parentNode) editorEl.parentNode.removeChild(editorEl);
      if (viewerEl && viewerEl.parentNode) viewerEl.parentNode.removeChild(viewerEl);
      if (editorToggleBtn.parentNode) editorToggleBtn.parentNode.removeChild(editorToggleBtn);

      allBoothIds.forEach(clearBoothRuntime);
      staticDisposables.forEach((d) => {
        if (d && typeof d.dispose === "function") d.dispose();
        if (d && d.group && d.group.parent) d.group.parent.remove(d.group);
      });
      if (hangarDoor) hangarDoor.dispose();
      npcObjs.forEach((no) => avatarApi.disposeAvatar(no.av, scene));
      avatarApi.disposeAvatar(playerAv, scene);
      fx.dispose();
      sfx.dispose();
      kit.dispose();
      delete window.__pgTeleport3D;
      delete window.__pgRunExitTerminal;
      delete window.__pgNotifyJobSubmit;
    };
  };
})();
