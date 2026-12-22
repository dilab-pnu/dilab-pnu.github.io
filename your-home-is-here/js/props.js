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
    let _woodTex = null;
    const getWoodTex = () => {
      if (!_woodTex) {
        _woodTex = makeCanvasTex(64, 128, (ctx, w, h) => {
          for (let x = 0; x < w; x++) {
            const grain = x % 6 === 0 ? "#4e271b" : x % 2 === 0 ? "#6e3927" : "#7d4330";
            for (let y = 0; y < h; y += 2) {
              ctx.fillStyle = jitterRgb(grain, x * 13 + y * 5, 10);
              ctx.fillRect(x, y, 1, 2);
            }
          }
        });
      }
      return _woodTex;
    };
    let _darkWoodTex = null;
    const getDarkWoodTex = () => {
      if (!_darkWoodTex) {
        _darkWoodTex = makeCanvasTex(64, 64, (ctx, w, h) => {
          for (let x = 0; x < w; x++) {
            const grain = x % 5 === 0 ? "#361b12" : "#4e281b";
            for (let y = 0; y < h; y += 2) {
              ctx.fillStyle = jitterRgb(grain, x * 17 + y * 9, 8);
              ctx.fillRect(x, y, 1, 2);
            }
          }
        });
      }
      return _darkWoodTex;
    };
    let _plinthTex = null;
    const getPlinthTex = () => {
      if (!_plinthTex) {
        _plinthTex = makeCanvasTex(64, 64, (ctx, w, h) => {
          for (let y = 0; y < h; y += 2) {
            for (let x = 0; x < w; x += 2) {
              ctx.fillStyle = jitterRgb("#e5e7eb", x * 19 + y * 11, 8);
              ctx.fillRect(x, y, 2, 2);
            }
          }
          ctx.fillStyle = "rgba(100,116,139,0.22)";
          ctx.fillRect(0, h - 6, w, 6);
        });
      }
      return _plinthTex;
    };
    let _padTex = null;
    const getPadTex = () => {
      if (!_padTex) {
        _padTex = makeCanvasTex(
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
      }
      return _padTex;
    };
    let _benchSlatTex = null;
    const getBenchSlatTex = () => {
      if (!_benchSlatTex) {
        _benchSlatTex = makeCanvasTex(128, 32, (ctx, w, h) => {
          for (let y = 0; y < h; y++) {
            const col = y % 7 === 0 ? "#b8bec6" : "#d9dfe5";
            for (let x = 0; x < w; x += 2) {
              ctx.fillStyle = jitterRgb(col, x * 11 + y * 29, 7);
              ctx.fillRect(x, y, 2, 1);
            }
          }
        });
      }
      return _benchSlatTex;
    };
    let _roofTex = null;
    const getRoofTex = () => {
      if (!_roofTex) {
        _roofTex = makeCanvasTex(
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
      }
      return _roofTex;
    };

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
      timberMat: pbr("wood_panel", { color: 0xb07c56 }) || new THREE.MeshStandardMaterial({ map: getWoodTex(), roughness: 0.68, metalness: 0.03 }),
      darkTimberMat: pbr("dark_oak") || new THREE.MeshStandardMaterial({ map: getDarkWoodTex(), roughness: 0.64, metalness: 0.03 }),
      plinthMat: pbr("concrete_gray", { color: 0xe2e8f0 }) || new THREE.MeshStandardMaterial({ map: getPlinthTex(), roughness: 0.88, metalness: 0.04 }),
      padMat: pbr("concrete_gray", { color: 0xd9cbb4, repU: 4, repV: 2 }) || new THREE.MeshStandardMaterial({ map: getPadTex(), roughness: 0.86, metalness: 0.02 }),
      benchSlatMat: pbr("planks", { color: 0xdbe2ea }) || new THREE.MeshStandardMaterial({ map: getBenchSlatTex(), roughness: 0.62, metalness: 0.04 }),
      ironMat: pbr("dark_steel", { color: 0x3b4452, metalness: 0.78 }) || new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.42, metalness: 0.72, envMapIntensity: 1.15 }),
      roofMat: pbr("corrugated_roof", { repU: 5, repV: 2 }) || new THREE.MeshStandardMaterial({ map: getRoofTex(), roughness: 0.80, metalness: 0.05 }),
      soffitMat: pbr("dark_oak", { side: THREE.DoubleSide }) || new THREE.MeshStandardMaterial({ map: getDarkWoodTex(), roughness: 0.72, metalness: 0.02, side: THREE.DoubleSide }),
      steelMat: pbr("brushed_steel") || new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.82, envMapIntensity: 1.25 }),
      darkSteelMat: pbr("dark_steel") || new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.36, metalness: 0.75, envMapIntensity: 1.15 }),
      lampGlowMat: new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
      plaqueMat: new THREE.MeshBasicMaterial({ map: plaqueTex }),
      oakMat: pbr("planks", { color: 0xdfc198 }) || new THREE.MeshStandardMaterial({ color: 0xc9a374, roughness: 0.56, metalness: 0.04, envMapIntensity: 0.9 }),
      cushionMat: pbr("fabric_woven", { color: 0x475569 }) || new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.90, metalness: 0.0, envMapIntensity: 0.5 }),
      sofaFabricMat: pbr("fabric_woven", { color: 0x6495a8 }) || new THREE.MeshStandardMaterial({ color: 0x2b5060, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.5 }),
      sofaCushionMat: pbr("fabric_woven", { color: 0x7cb0c4 }) || new THREE.MeshStandardMaterial({ color: 0x3b6e80, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.5 }),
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
      aquaFishMat: new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xfbbf24, emissiveIntensity: 0.55 }),
      trophyPedMat: pbr("slate_tile", { color: 0x475569 }) || new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.4 }),
      trophyGoldMat: pbr("gold_block", { emissive: 0xca8a04, emissiveIntensity: 0.25 }) || new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.45, roughness: 0.2, metalness: 0.85 }),
      espressoSteelMat: pbr("brushed_steel", { color: 0xe2e8f0 }) || new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.8 }),
      espressoDarkMat: pbr("dark_steel") || new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
      espressoGlowMat: new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 0.9 }),
      espressoCupMat: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.04 }),
      glassPanelMat: new THREE.MeshStandardMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.34, roughness: 0.18, metalness: 0.12, depthWrite: false }),
      vendingHeaderMat: new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 0.65, roughness: 0.3 }),
      modernPlanterMat: pbr("concrete_gray", { color: 0xd6d9de }) || new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.82, metalness: 0.04 }),
      bookSpineMat: new THREE.MeshStandardMaterial({ color: 0x3b6e80, roughness: 0.78, metalness: 0.02 }),
      recycleAccentMat: new THREE.MeshStandardMaterial({ color: 0x2f6f5e, roughness: 0.52, metalness: 0.15 }),
      whiteFrameMat: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.38, metalness: 0.16 }),
      screenBezelMat: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.40, metalness: 0.32 })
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

  function addBeveledBox(parent, w, h, d, mat, x, y, z, rx, ry, rz, bevel) {
    const bv = Math.min(bevel || 0.024, w * 0.18, h * 0.18, d * 0.18);
    const iw = Math.max(0.01, w - bv * 2);
    const ih = Math.max(0.01, h - bv * 2);
    const id = Math.max(0.01, d - bv * 2);
    const hw = iw * 0.5;
    const hh = ih * 0.5;
    const r = Math.min(bv, hw * 0.9, hh * 0.9);
    const shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: id,
      bevelEnabled: true,
      bevelThickness: bv,
      bevelSize: bv,
      bevelSegments: 1,
      curveSegments: 2
    });
    geo.translate(0, 0, -id * 0.5);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    parent.add(m);
    return m;
  }

  function mergeGeometriesList(entries) {
    let totalVerts = 0;
    const prepared = [];
    for (let i = 0; i < entries.length; i++) {
      const item = entries[i];
      const src = item.geometry;
      if (!src || !src.attributes || !src.attributes.position) continue;
      const g = src.index ? src.toNonIndexed() : src.clone();
      g.applyMatrix4(item.matrix);
      if (!g.attributes.normal) g.computeVertexNormals();
      const count = g.attributes.position.count;
      totalVerts += count;
      prepared.push(g);
    }
    if (totalVerts === 0) return null;
    const pos = new Float32Array(totalVerts * 3);
    const norm = new Float32Array(totalVerts * 3);
    const uv = new Float32Array(totalVerts * 2);
    let vOff = 0;
    for (let i = 0; i < prepared.length; i++) {
      const g = prepared[i];
      const count = g.attributes.position.count;
      pos.set(g.attributes.position.array, vOff * 3);
      if (g.attributes.normal) {
        norm.set(g.attributes.normal.array, vOff * 3);
      }
      if (g.attributes.uv && g.attributes.uv.array.length >= count * 2) {
        uv.set(g.attributes.uv.array.subarray(0, count * 2), vOff * 2);
      }
      vOff += count;
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
    merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }

  function mergeGroupByMaterial(rootGroup, markSharedGeo) {
    if (!rootGroup) return rootGroup;
    rootGroup.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
    const buckets = new Map();
    const toRemove = [];
    const toDispose = new Set();

    rootGroup.traverse((obj) => {
      if (!obj || !obj.isMesh || !obj.geometry || !obj.material) return;
      if (Array.isArray(obj.material)) return;
      let cur = obj;
      while (cur && cur !== rootGroup) {
        if (cur.userData && cur.userData.noMerge) return;
        cur = cur.parent;
      }
      const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
      const key = `${obj.material.uuid}:${obj.renderOrder || 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { material: obj.material, renderOrder: obj.renderOrder || 0, items: [] };
        buckets.set(key, bucket);
      }
      bucket.items.push({ geometry: obj.geometry, matrix: relMat });
      toRemove.push(obj);
      if (!(obj.geometry.userData && obj.geometry.userData.sharedPropGeo)) {
        toDispose.add(obj.geometry);
      }
    });

    for (let i = 0; i < toRemove.length; i++) {
      const m = toRemove[i];
      if (m.parent) m.parent.remove(m);
    }
    // Prune now-empty nested helper groups while preserving lights and noMerge subtrees.
    const pruneEmpty = (node) => {
      for (let i = node.children.length - 1; i >= 0; i--) {
        const ch = node.children[i];
        if (ch.isGroup && !(ch.userData && ch.userData.noMerge)) {
          pruneEmpty(ch);
          if (ch.children.length === 0) node.remove(ch);
        }
      }
    };
    pruneEmpty(rootGroup);

    buckets.forEach((bucket) => {
      const mergedGeo = mergeGeometriesList(bucket.items);
      if (!mergedGeo) return;
      if (markSharedGeo) mergedGeo.userData.sharedPropGeo = true;
      const mesh = new THREE.Mesh(mergedGeo, bucket.material);
      if (bucket.renderOrder) mesh.renderOrder = bucket.renderOrder;
      rootGroup.add(mesh);
    });
    toDispose.forEach((g) => {
      if (typeof g.dispose === "function") g.dispose();
    });
    return rootGroup;
  }

  const _cachedStaticPropTemplates = Object.create(null);
  const _cachedBlobShadowGeos = Object.create(null);

  function getSharedBlobShadowGeo(halfX, halfZ) {
    const key = `${halfX}_${halfZ}`;
    if (!_cachedBlobShadowGeos[key]) {
      const geo = new THREE.PlaneGeometry(halfX * 2.35, halfZ * 2.35);
      geo.userData.sharedPropGeo = true;
      _cachedBlobShadowGeos[key] = geo;
    }
    return _cachedBlobShadowGeos[key];
  }

  function instantiateCachedStaticProp(typeId, builderFn) {
    let parts = _cachedStaticPropTemplates[typeId];
    if (!parts) {
      const proto = builderFn();
      mergeGroupByMaterial(proto, true);
      parts = [];
      proto.children.forEach((ch) => {
        if (ch.isMesh && ch.geometry && ch.material) {
          ch.geometry.userData.sharedPropGeo = true;
          parts.push({
            geometry: ch.geometry,
            material: ch.material,
            renderOrder: ch.renderOrder || 0
          });
        }
      });
      _cachedStaticPropTemplates[typeId] = parts;
    }
    const grp = new THREE.Group();
    for (let i = 0; i < parts.length; i++) {
      const m = new THREE.Mesh(parts[i].geometry, parts[i].material);
      if (parts[i].renderOrder) m.renderOrder = parts[i].renderOrder;
      grp.add(m);
    }
    return grp;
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
   * 3D recessed beverage vending machine: glass door, 4 shelves, 3D cans, pickup chute, lit header.
   * Fits strictly inside halfX=0.46, halfZ=0.36, height=1.86 (0.92 x 1.86 x 0.72).
   */
  function createVendingMachine(mats) {
    const grp = new THREE.Group();
    // Outer shell: rear wall, left/right side walls, top canopy, lower kickbase
    addBox(grp, 0.90, 1.84, 0.14, mats.darkSteelMat, 0, 0.92, -0.28);
    addBox(grp, 0.08, 1.84, 0.70, mats.darkSteelMat, -0.41, 0.92, 0);
    addBox(grp, 0.08, 1.84, 0.70, mats.darkSteelMat, 0.41, 0.92, 0);
    addBox(grp, 0.90, 0.16, 0.70, mats.darkSteelMat, 0, 1.77, 0);
    addBox(grp, 0.90, 0.22, 0.70, mats.darkSteelMat, 0, 0.11, 0);
    // Mid divider between display bay (y=0.58..1.66) and recessed pickup chute (y=0.22..0.52)
    addBox(grp, 0.76, 0.06, 0.56, mats.darkSteelMat, 0, 0.56, -0.02);
    // Right payment console column
    addBox(grp, 0.16, 1.12, 0.56, mats.darkSteelMat, 0.30, 1.12, 0.04);
    // Recessed pickup flap door at bottom
    addBox(grp, 0.54, 0.22, 0.04, mats.darkSteelMat, -0.06, 0.37, 0.24, 0.18, 0, 0);

    // Glowing top header light panel + keypad indicator + coin/card slot
    addBox(grp, 0.74, 0.09, 0.04, mats.vendingHeaderMat, 0, 1.77, 0.34);
    addBox(grp, 0.10, 0.06, 0.02, mats.vendingHeaderMat, 0.30, 1.30, 0.33);
    addBox(grp, 0.08, 0.16, 0.02, mats.vendingHeaderMat, 0.30, 1.06, 0.33);

    // 4 Interior display shelves + 16 3D beverage cans (4 rows x 4 cans, internally lit display)
    const shelfYs = [0.72, 0.96, 1.20, 1.44];
    const canXs = [-0.27, -0.14, -0.01, 0.12];
    const canGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.12, 6);
    shelfYs.forEach((sy) => {
      addBox(grp, 0.56, 0.025, 0.44, mats.darkSteelMat, -0.07, sy, 0.02);
      canXs.forEach((cx, cIdx) => {
        const can = new THREE.Mesh(canGeo, mats.vendingHeaderMat);
        can.position.set(cx, sy + 0.072, 0.12 - (cIdx % 2) * 0.03);
        grp.add(can);
      });
    });

    // Translucent glass display door framing the 4 shelves
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.10, 0.025), mats.glassPanelMat);
    glass.position.set(-0.07, 1.13, 0.33);
    glass.renderOrder = 2;
    grp.add(glass);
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
    plaque.userData.noMerge = true;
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

    // 5) Vending Machine at Back-Center (front faces +Z; players stand at vendingSpot to use it)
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
        // Inside the ashtray bowl (r=0.15, local x=-0.26 in createAshtrayBin), not the bin lid.
        const rad = 0.03 + ((seed * 37) % 100) / 100 * 0.09;
        const butt = new THREE.Group();
        butt.userData.noMerge = true;
        const fMesh = new THREE.Mesh(buttFilterGeo, buttFilterMat);
        fMesh.position.y = -0.012;
        const aMesh = new THREE.Mesh(buttAshGeo, buttAshMat);
        aMesh.position.y = 0.014;
        butt.add(fMesh, aMesh);
        butt.position.set(bx - 0.26 + Math.cos(ang) * rad, 0.965, -2.45 + Math.sin(ang) * rad);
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

    mergeGroupByMaterial(grp, false);
    return { group: grp, colliders, seats, lights, vendingSpot, ashtrayButts };
  }

  // =========================================================================
  // Garry's Mod-style Placeable 3D Furniture & Prop Catalog
  // =========================================================================
  function createOfficeChair(mats) {
    const grp = new THREE.Group();
    // 5-star wheel base (ironMat + steelMat lift + beveled cushionMat = 3 draw calls merged)
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.28), mats.ironMat);
      spoke.position.set(Math.sin(ang) * 0.14, 0.05, Math.cos(ang) * 0.14);
      spoke.rotation.y = ang;
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 6), mats.ironMat);
      wheel.rotation.z = Math.PI * 0.5;
      wheel.position.set(Math.sin(ang) * 0.26, 0.03, Math.cos(ang) * 0.26);
      grp.add(spoke, wheel);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.36, 8), mats.steelMat);
    stem.position.set(0, 0.25, 0);
    grp.add(stem);
    // Beveled cushioned seat & contoured backrest (chair faces +Z; back at -Z)
    addBeveledBox(grp, 0.52, 0.09, 0.50, mats.cushionMat, 0, 0.45, 0, 0, 0, 0, 0.024);
    addBox(grp, 0.07, 0.44, 0.05, mats.ironMat, 0, 0.68, -0.24, -0.08, 0, 0);
    addBeveledBox(grp, 0.48, 0.52, 0.08, mats.cushionMat, 0, 0.78, -0.22, -0.06, 0, 0, 0.022);
    [-0.27, 0.27].forEach((ax) => {
      addBox(grp, 0.04, 0.20, 0.05, mats.ironMat, ax, 0.56, -0.02);
      addBox(grp, 0.06, 0.04, 0.30, mats.ironMat, ax, 0.66, 0.02);
    });
    return grp;
  }

  function createSofa(mats) {
    const grp = new THREE.Group();
    [-0.74, 0.74].forEach((fx) => {
      [-0.32, 0.32].forEach((fz) => {
        addBox(grp, 0.07, 0.10, 0.07, mats.oakMat, fx, 0.05, fz);
      });
    });
    // Beveled frame, two plush cushions, backrest & rounded armrests (3 materials)
    addBeveledBox(grp, 1.66, 0.18, 0.78, mats.sofaFabricMat, 0, 0.19, 0, 0, 0, 0, 0.024);
    addBeveledBox(grp, 0.70, 0.17, 0.66, mats.sofaCushionMat, -0.36, 0.36, 0.04, 0, 0, 0, 0.032);
    addBeveledBox(grp, 0.70, 0.17, 0.66, mats.sofaCushionMat, 0.36, 0.36, 0.04, 0, 0, 0, 0.032);
    addBeveledBox(grp, 1.64, 0.56, 0.18, mats.sofaFabricMat, 0, 0.56, -0.30, -0.06, 0, 0, 0.028);
    addBeveledBox(grp, 0.15, 0.42, 0.78, mats.sofaFabricMat, -0.77, 0.48, 0, 0, 0, 0, 0.026);
    addBeveledBox(grp, 0.15, 0.42, 0.78, mats.sofaFabricMat, 0.77, 0.48, 0, 0, 0, 0, 0.026);
    return grp;
  }

  function createLabDesk(mats) {
    const grp = new THREE.Group();
    // Desktop slab (oakMat) + steel legs/pedestal (darkSteelMat) + drawer fronts (steelMat) = 3 mats
    addBox(grp, 1.54, 0.06, 0.78, mats.oakMat, 0, 0.73, 0);
    [-0.32, 0.32].forEach((lz) => {
      addBox(grp, 0.05, 0.70, 0.05, mats.darkSteelMat, -0.70, 0.35, lz);
    });
    addBox(grp, 0.42, 0.66, 0.68, mats.darkSteelMat, 0.52, 0.35, 0);
    [0.54, 0.35, 0.16].forEach((dy) => {
      addBox(grp, 0.38, 0.14, 0.03, mats.steelMat, 0.52, dy, 0.35);
    });
    addBox(grp, 0.98, 0.42, 0.03, mats.darkSteelMat, -0.18, 0.48, -0.32);
    return grp;
  }

  function createPcSetup(mats) {
    const grp = new THREE.Group();
    // Monitor stand + widescreen display + tower (ironMat, steelMat, pcScreenMat = 3 mats)
    addBox(grp, 0.22, 0.02, 0.16, mats.ironMat, -0.08, 0.01, -0.10);
    addBox(grp, 0.04, 0.14, 0.04, mats.ironMat, -0.08, 0.09, -0.12);
    addBox(grp, 0.62, 0.38, 0.03, mats.ironMat, -0.08, 0.32, -0.11);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.34), mats.pcScreenMat);
    screen.position.set(-0.08, 0.32, -0.093);
    grp.add(screen);
    addBox(grp, 0.36, 0.02, 0.12, mats.ironMat, -0.10, 0.01, 0.10);
    addBox(grp, 0.06, 0.025, 0.09, mats.steelMat, 0.16, 0.012, 0.10);
    addBox(grp, 0.18, 0.38, 0.34, mats.ironMat, 0.30, 0.19, -0.04);
    addBox(grp, 0.02, 0.30, 0.04, mats.steelMat, 0.30, 0.19, 0.135);
    return grp;
  }

  function addCurvedBotanicalLeaf(parent, mat, baseX, baseY, baseZ, yaw, tilt, len, width) {
    const leafGrp = new THREE.Group();
    leafGrp.position.set(baseX, baseY, baseZ);
    leafGrp.rotation.y = yaw;
    // Two-segment arching botanical blade (stemward rise + gracefully drooping tip)
    const seg1Len = len * 0.56;
    const seg2Len = len * 0.48;
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(width, 0.014, seg1Len), mat);
    s1.position.set(0, Math.sin(tilt) * seg1Len * 0.5, Math.cos(tilt) * seg1Len * 0.5);
    s1.rotation.x = -tilt;
    const tipTilt = tilt - 0.58;
    const jY = Math.sin(tilt) * seg1Len;
    const jZ = Math.cos(tilt) * seg1Len;
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.012, seg2Len), mat);
    s2.position.set(0, jY + Math.sin(tipTilt) * seg2Len * 0.45, jZ + Math.cos(tipTilt) * seg2Len * 0.45);
    s2.rotation.x = -tipTilt;
    leafGrp.add(s1, s2);
    parent.add(leafGrp);
  }

  function createPottedPlant(mats) {
    const grp = new THREE.Group();
    // Modern tapered square architectural planter (modernPlanterMat, darkTimberMat, leafMat = 3 mats)
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.38, 4), mats.modernPlanterMat);
    pot.rotation.y = Math.PI * 0.25;
    pot.position.set(0, 0.19, 0);
    grp.add(pot);
    addBox(grp, 0.37, 0.04, 0.37, mats.modernPlanterMat, 0, 0.38, 0);
    addBox(grp, 0.31, 0.03, 0.31, mats.darkTimberMat, 0, 0.385, 0);
    // Natural inner stems
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.26, 6), mats.darkTimberMat);
    stem.position.set(0, 0.50, 0);
    grp.add(stem);

    // 11 curved layered botanical leaves (7 outer arching + 4 inner upright, compactly aligned with halfX=0.24, height=1.05)
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2 + 0.18;
      const tilt = 0.78 + (i % 3) * 0.08;
      const len = 0.28 + (i % 2) * 0.05;
      addCurvedBotanicalLeaf(grp, mats.leafMat, Math.sin(ang) * 0.025, 0.54 + (i % 2) * 0.06, Math.cos(ang) * 0.025, ang, tilt, len, 0.085);
    }
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.52;
      addCurvedBotanicalLeaf(grp, mats.leafMat, Math.sin(ang) * 0.015, 0.64, Math.cos(ang) * 0.015, ang, 1.12, 0.34, 0.078);
    }
    return grp;
  }

  function createFloorLamp(mats) {
    const grp = new THREE.Group();
    // Emissive-only modern floor lamp (ZERO PointLight per performance budget; 3 mats)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.04, 12), mats.ironMat);
    base.position.set(0, 0.02, 0);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 1.38, 8), mats.ironMat);
    pole.position.set(0, 0.71, 0);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8), mats.steelMat);
    collar.position.set(0, 1.33, 0);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.30, 12), mats.shadeMat);
    shade.position.set(0, 1.48, 0);
    grp.add(base, pole, collar, shade);
    return grp;
  }

  function createRgbDesk(mats) {
    const grp = new THREE.Group();
    // Matte workstation desk + steel monitor arm + 3 complete monitors + keyboard/mouse (3 mats)
    addBox(grp, 1.70, 0.05, 0.80, mats.rgbDarkMat, 0, 0.74, 0);
    addBox(grp, 1.66, 0.025, 0.025, mats.rgbGlowMat, 0, 0.735, -0.405);
    // Steel frame legs & crossbar
    [-0.76, 0.76].forEach((lx) => {
      addBox(grp, 0.06, 0.72, 0.06, mats.rgbDarkMat, lx, 0.36, -0.32);
      addBox(grp, 0.06, 0.72, 0.06, mats.rgbDarkMat, lx, 0.36, 0.30);
      addBox(grp, 0.06, 0.05, 0.68, mats.steelMat, lx, 0.025, -0.01);
    });
    addBox(grp, 1.48, 0.04, 0.04, mats.steelMat, 0, 0.22, -0.32);

    // Articulated central desk-clamp pole + 3-way monitor arm reaching center, left & right monitors
    addBox(grp, 0.10, 0.08, 0.08, mats.steelMat, 0, 0.77, -0.33);
    const armPole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.36, 8), mats.steelMat);
    armPole.position.set(0, 0.94, -0.33);
    grp.add(armPole);
    addBox(grp, 0.04, 0.04, 0.14, mats.steelMat, 0, 1.04, -0.26);
    addBox(grp, 0.58, 0.032, 0.032, mats.steelMat, -0.28, 1.04, -0.25, 0, 0.28, 0);
    addBox(grp, 0.58, 0.032, 0.032, mats.steelMat, 0.28, 1.04, -0.25, 0, -0.28, 0);

    // 3 Monitors (center + angled left + angled right), ALL with bezels and glowing screens
    const monitors = [
      { x: 0, z: -0.19, ry: 0 },
      { x: -0.56, z: -0.07, ry: 0.36 },
      { x: 0.56, z: -0.07, ry: -0.36 }
    ];
    monitors.forEach((mo) => {
      const mGrp = new THREE.Group();
      mGrp.position.set(mo.x, 1.05, mo.z);
      mGrp.rotation.y = mo.ry;
      addBox(mGrp, 0.58, 0.35, 0.03, mats.rgbDarkMat, 0, 0, 0);
      addBox(mGrp, 0.54, 0.31, 0.012, mats.rgbGlowMat, 0, 0, 0.015);
      grp.add(mGrp);
    });

    // Desk mat, mechanical keyboard & ergonomic mouse
    addBox(grp, 0.76, 0.008, 0.32, mats.rgbDarkMat, -0.04, 0.769, 0.14);
    addBox(grp, 0.38, 0.022, 0.13, mats.rgbDarkMat, -0.10, 0.784, 0.14, 0.06, 0, 0);
    addBox(grp, 0.36, 0.006, 0.11, mats.rgbGlowMat, -0.10, 0.794, 0.14, 0.06, 0, 0);
    addBox(grp, 0.065, 0.028, 0.105, mats.rgbDarkMat, 0.22, 0.786, 0.14);
    addBox(grp, 0.014, 0.014, 0.024, mats.steelMat, 0.22, 0.80, 0.11);
    return grp;
  }

  function createArcadeMachine(mats) {
    const grp = new THREE.Group();
    // Classic angled upright arcade cabinet silhouette (3 materials: arcadeBodyMat, arcadeScrMat, arcadeNeonMat)
    const cheekShape = new THREE.Shape();
    cheekShape.moveTo(-0.34, 0.0);
    cheekShape.lineTo(0.28, 0.0);
    cheekShape.lineTo(0.28, 0.14);
    cheekShape.lineTo(0.22, 0.18);  // recessed kickplate
    cheekShape.lineTo(0.22, 0.82);
    cheekShape.lineTo(0.36, 0.88);  // protruding control deck lip
    cheekShape.lineTo(0.36, 0.98);
    cheekShape.lineTo(0.20, 1.04);  // recessed monitor cowl
    cheekShape.lineTo(0.14, 1.44);  // angled screen recess
    cheekShape.lineTo(0.32, 1.54);  // overhanging marquee hood
    cheekShape.lineTo(0.32, 1.71);
    cheekShape.lineTo(-0.34, 1.71);
    cheekShape.closePath();

    const cheekGeo = new THREE.ExtrudeGeometry(cheekShape, { depth: 0.055, bevelEnabled: false });
    // Rotate so shape X maps to +Z (front) and extrusion sits along X.
    cheekGeo.rotateY(-Math.PI * 0.5);
    [-0.34, 0.395].forEach((cx) => {
      const cheek = new THREE.Mesh(cheekGeo.clone(), mats.arcadeBodyMat);
      cheek.position.set(cx, 0, 0);
      grp.add(cheek);
    });
    cheekGeo.dispose();

    // Cabinet structural core (back wall, lower coin door panel, control deck, top roof, CRT bezel)
    addBox(grp, 0.68, 1.71, 0.08, mats.arcadeBodyMat, 0, 0.855, -0.30);
    addBox(grp, 0.68, 0.82, 0.48, mats.arcadeBodyMat, 0, 0.41, -0.04);
    addBox(grp, 0.68, 0.10, 0.64, mats.arcadeBodyMat, 0, 0.91, 0.02);
    addBox(grp, 0.68, 0.06, 0.64, mats.arcadeBodyMat, 0, 1.68, -0.02);
    // Bezel framing recessed CRT screen inside the cowl
    addBox(grp, 0.68, 0.44, 0.05, mats.arcadeBodyMat, 0, 1.24, 0.14, -0.22, 0, 0);
    const crt = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.36), mats.arcadeScrMat);
    crt.position.set(0, 1.24, 0.172);
    crt.rotation.x = -0.22;
    grp.add(crt);

    // Lit marquee sign inside hood
    addBox(grp, 0.64, 0.14, 0.04, mats.arcadeScrMat, 0, 1.60, 0.28);

    // Joystick + 6 buttons + coin-return accent trim
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.075, 6), mats.arcadeNeonMat);
    stick.position.set(-0.18, 0.99, 0.24);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), mats.arcadeNeonMat);
    ball.position.set(-0.18, 1.035, 0.24);
    grp.add(stick, ball);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.018, 6), mats.arcadeNeonMat);
        btn.position.set(0.04 + c * 0.07, 0.97, 0.21 + r * 0.065);
        grp.add(btn);
      }
    }
    addBox(grp, 0.18, 0.06, 0.02, mats.arcadeNeonMat, 0, 0.54, 0.21);
    return grp;
  }

  function createGlowAquarium(mats) {
    const grp = new THREE.Group();
    // Stand + translucent tank + glowing tropical fish (3 materials)
    addBox(grp, 1.50, 0.65, 0.56, mats.aquaStandMat, 0, 0.325, 0);
    const tank = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.78, 0.52), mats.aquaWaterMat);
    tank.position.y = 1.04;
    tank.renderOrder = 3;
    grp.add(tank);
    addBox(grp, 1.50, 0.07, 0.56, mats.aquaStandMat, 0, 1.46, 0);
    const fishMat = mats.aquaFishMat;
    for (let i = 0; i < 5; i++) {
      const fx = -0.48 + i * 0.24;
      const fy = 0.88 + (i % 3) * 0.14;
      const fz = i % 2 === 0 ? 0.08 : -0.08;
      addBox(grp, 0.16, 0.08, 0.05, fishMat, fx, fy, fz);
      addBox(grp, 0.06, 0.10, 0.025, fishMat, fx - 0.10, fy, fz);
    }
    return grp;
  }

  function createNatureTrophy(mats) {
    const grp = new THREE.Group();
    // 2-tier stepped slate pedestal + front brass nameplate + LatheGeometry chalice + 2 ear handles (2 mats!)
    addBox(grp, 0.56, 0.14, 0.56, mats.trophyPedMat, 0, 0.07, 0);
    addBox(grp, 0.42, 0.60, 0.42, mats.trophyPedMat, 0, 0.44, 0);
    addBox(grp, 0.48, 0.08, 0.48, mats.trophyPedMat, 0, 0.78, 0);
    // Brass front nameplate
    addBox(grp, 0.26, 0.10, 0.016, mats.trophyGoldMat, 0, 0.52, 0.215);

    // Revolved chalice profile via LatheGeometry (y = 0.82 .. 1.40)
    const lathePts = [
      new THREE.Vector2(0.14, 0.82),
      new THREE.Vector2(0.13, 0.86),
      new THREE.Vector2(0.06, 0.90),
      new THREE.Vector2(0.04, 0.98),
      new THREE.Vector2(0.055, 1.04),
      new THREE.Vector2(0.11, 1.12),
      new THREE.Vector2(0.17, 1.24),
      new THREE.Vector2(0.20, 1.38),
      new THREE.Vector2(0.17, 1.40),
      new THREE.Vector2(0.13, 1.22),
      new THREE.Vector2(0.05, 1.10),
      new THREE.Vector2(0.0, 1.10)
    ];
    const chalice = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 14), mats.trophyGoldMat);
    grp.add(chalice);

    // Two curved ear handles flanking the bowl
    [-1, 1].forEach((side) => {
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.016, 6, 10, Math.PI * 1.15), mats.trophyGoldMat);
      handle.position.set(side * 0.185, 1.24, 0);
      handle.rotation.z = side > 0 ? -Math.PI * 0.58 : Math.PI * 0.42;
      grp.add(handle);
    });
    return grp;
  }

  function createEspressoMachine(mats) {
    const grp = new THREE.Group();
    // Counter cabinet + C-shaped stainless housing with open brew recess, grouphead, steam wand, drip tray & visible cup (3 mats)
    addBox(grp, 0.76, 0.78, 0.56, mats.espressoDarkMat, 0, 0.39, 0);
    // C-shaped espresso machine body: rear boiler tower (z=-0.19..-0.01) + upper brew canopy (y=1.06..1.20, z=-0.19..+0.17)
    addBox(grp, 0.56, 0.42, 0.18, mats.espressoSteelMat, 0, 0.99, -0.10);
    addBox(grp, 0.56, 0.14, 0.36, mats.espressoSteelMat, 0, 1.13, -0.01);
    // Cup warmer rails on top (resting on y=1.20)
    addBox(grp, 0.54, 0.025, 0.018, mats.espressoSteelMat, 0, 1.213, -0.17);
    addBox(grp, 0.018, 0.025, 0.30, mats.espressoSteelMat, -0.26, 1.213, -0.02);
    addBox(grp, 0.018, 0.025, 0.30, mats.espressoSteelMat, 0.26, 1.213, -0.02);
    // Slotted drip tray at counter top inside open recess (y=0.78..0.815, z=-0.01..+0.19)
    addBox(grp, 0.54, 0.035, 0.22, mats.espressoDarkMat, 0, 0.798, 0.09);
    addBox(grp, 0.50, 0.012, 0.18, mats.espressoSteelMat, 0, 0.818, 0.09);
    // Grouphead + portafilter handle at y=1.035
    const grouphead = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.05, 10), mats.espressoSteelMat);
    grouphead.position.set(-0.06, 1.035, 0.08);
    grp.add(grouphead);
    addBox(grp, 0.024, 0.024, 0.13, mats.espressoDarkMat, -0.06, 1.03, 0.16, 0.12, 0, 0);
    // Angled stainless steam wand on right side of brew bay
    const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.008, 0.18, 6), mats.espressoSteelMat);
    wand.position.set(0.18, 0.975, 0.09);
    wand.rotation.z = -0.22;
    wand.rotation.x = 0.18;
    grp.add(wand);
    // Clearly visible ceramic cup & saucer sitting on drip tray in open recess (z=+0.08) + spare cup on y=1.20 warmer
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.048, 0.012, 10), mats.espressoCupMat);
    saucer.position.set(-0.06, 0.830, 0.08);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.085, 10), mats.espressoCupMat);
    cup.position.set(-0.06, 0.878, 0.08);
    const spareCup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.030, 0.065, 8), mats.espressoCupMat);
    spareCup.position.set(0.16, 1.233, -0.06);
    grp.add(saucer, cup, spareCup);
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

  function renderSamtanbymeCanvas(cv, tex, meta, label) {
    const ctx = cv.getContext("2d");
    const w = cv.width;
    const h = cv.height;
    const m = meta && typeof meta === "object" ? meta : {};
    const title = String(m.screenTitle || "").trim();
    const body = String(m.screenText || "").trim();
    const imgSrc = String(m.screenImage || "").trim();
    const brandText = (label && label.brand) || "DI LAB · SAMTANBYME";
    const nameText = (label && label.name) || "삼탠바이미 디스플레이";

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
          ctx.fillText(brandText, w * 0.5, h * 0.38);
          ctx.fillStyle = "#e2e8f0";
          ctx.font = "600 26px 'Noto Sans KR', sans-serif";
          ctx.fillText(nameText, w * 0.5, h * 0.53);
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

    if (imgSrc && isAllowedScreenImageUrl(imgSrc)) {
      const gen = (cv.__renderGen = (cv.__renderGen || 0) + 1);
      drawTextOverlay(false);
      const im = new Image();
      if (!imgSrc.startsWith("data:")) im.crossOrigin = "anonymous";
      im.onload = () => {
        if (cv.__renderGen !== gen) return;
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
        if (cv.__renderGen !== gen) return;
        drawTextOverlay(false);
      };
      im.src = imgSrc;
    } else {
      cv.__renderGen = (cv.__renderGen || 0) + 1;
      drawTextOverlay(false);
    }
  }

  function createSamtanbyme(mats, meta) {
    const grp = new THREE.Group();
    const whiteStandMat = mats.whiteFrameMat;
    const bezelMat = mats.screenBezelMat;

    // Weighted rolling circular base + 5 hidden casters (2 shared static materials + 1 dynamic screen = 3 draw calls!)
    const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.32, 0.055, 16), whiteStandMat);
    baseDisc.position.y = 0.055;
    grp.add(baseDisc);
    const wheelGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.022, 6);
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const wh = new THREE.Mesh(wheelGeo, bezelMat);
      wh.position.set(Math.cos(a) * 0.24, 0.026, Math.sin(a) * 0.24);
      grp.add(wh);
    }

    // Tall sleek white stand pole + pivot neck
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 1.24, 10), whiteStandMat);
    pole.position.set(0, 0.70, -0.04);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.07), whiteStandMat);
    neck.position.set(0, 1.32, -0.025);
    grp.add(pole, neck);

    // Slim 16:9 smart display housing (white rear, dark thin bezel)
    addBox(grp, 1.16, 0.68, 0.036, whiteStandMat, 0, 1.34, 0.012);
    addBox(grp, 1.14, 0.66, 0.016, bezelMat, 0, 1.34, 0.032);
    mergeGroupByMaterial(grp, false);

    // Dynamic 512x288 interactive canvas screen facing +Z (kept unmerged for live updates)
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 288;
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const screenMat = new THREE.MeshBasicMaterial({ map: tex });
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.09, 0.61), screenMat);
    screenMesh.position.set(0, 1.34, 0.043);
    screenMesh.userData.noMerge = true;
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

  function renderWhiteboardCanvas(cv, tex, meta) {
    const ctx = cv.getContext("2d");
    const w = cv.width;
    const h = cv.height;
    const m = meta && typeof meta === "object" ? meta : {};
    const title = String(m.screenTitle || "").trim();
    const body = String(m.screenText || "").trim();
    const imgSrc = String(m.screenImage || "").trim();

    function drawBoard(hasImage) {
      if (!hasImage) {
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(0, 0, w, h);
        // Subtle dry-erase dot grid
        ctx.fillStyle = "rgba(148, 163, 184, 0.25)";
        for (let gy = 28; gy < h - 16; gy += 28) {
          for (let gx = 28; gx < w - 16; gx += 28) {
            ctx.fillRect(gx, gy, 2, 2);
          }
        }
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, w - 6, h - 6);
        if (!title && !body) {
          ctx.fillStyle = "#0f766e";
          ctx.font = "700 22px 'JetBrains Mono', monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("DI LAB · WHITEBOARD", w * 0.5, h * 0.36);
          ctx.fillStyle = "#1e293b";
          ctx.font = "700 26px 'Noto Sans KR', sans-serif";
          ctx.fillText("화이트보드 (F키로 작성)", w * 0.5, h * 0.52);
          ctx.fillStyle = "#64748b";
          ctx.font = "500 17px 'Noto Sans KR', sans-serif";
          ctx.fillText("아이디어 메모 · 수식 스케치 · 사진 부착", w * 0.5, h * 0.68);
        } else {
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          let y = 24;
          if (title) {
            ctx.fillStyle = "#0f766e";
            ctx.font = "700 28px 'Noto Sans KR', sans-serif";
            wrapCanvasLines(ctx, title, w - 52, 2).forEach((ln) => {
              ctx.fillText(ln, 26, y);
              y += 35;
            });
            ctx.fillStyle = "#0f766e";
            ctx.fillRect(26, y + 2, w - 52, 3);
            y += 16;
          }
          if (body) {
            ctx.fillStyle = "#1e293b";
            ctx.font = "500 21px 'Noto Sans KR', sans-serif";
            wrapCanvasLines(ctx, body, w - 52, 8).forEach((ln) => {
              if (y > h - 26) return;
              ctx.fillText(ln, 26, y);
              y += 30;
            });
          }
        }
      } else if (title || body) {
        const barH = body ? 82 : 48;
        ctx.fillStyle = "rgba(248, 250, 252, 0.90)";
        ctx.fillRect(0, h - barH, w, barH);
        ctx.fillStyle = "#0f766e";
        ctx.fillRect(0, h - barH, w, 3);
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        let y = h - barH + 8;
        if (title) {
          ctx.fillStyle = "#0f766e";
          ctx.font = "700 21px 'Noto Sans KR', sans-serif";
          ctx.fillText(wrapCanvasLines(ctx, title, w - 34, 1)[0] || "", 17, y);
          y += 26;
        }
        if (body) {
          ctx.fillStyle = "#1e293b";
          ctx.font = "500 17px 'Noto Sans KR', sans-serif";
          wrapCanvasLines(ctx, body, w - 34, 2).forEach((ln) => {
            ctx.fillText(ln, 17, y);
            y += 21;
          });
        }
      }
      tex.needsUpdate = true;
    }

    if (imgSrc && isAllowedScreenImageUrl(imgSrc)) {
      const gen = (cv.__renderGen = (cv.__renderGen || 0) + 1);
      drawBoard(false);
      const im = new Image();
      if (!imgSrc.startsWith("data:")) im.crossOrigin = "anonymous";
      im.onload = () => {
        if (cv.__renderGen !== gen) return;
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(0, 0, w, h);
        const iw = im.naturalWidth || im.width || 1;
        const ih = im.naturalHeight || im.height || 1;
        const scale = Math.min((w - 16) / iw, (h - 16) / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(im, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
        drawBoard(true);
      };
      im.onerror = () => {
        if (cv.__renderGen !== gen) return;
        drawBoard(false);
      };
      im.src = imgSrc;
    } else {
      cv.__renderGen = (cv.__renderGen || 0) + 1;
      drawBoard(false);
    }
  }

  function createWhiteboard(mats, meta) {
    const grp = new THREE.Group();
    // Rolling steel stand + aluminum frame + marker tray (2 static mats + 1 dynamic board canvas = 3 draw calls)
    [-0.68, 0.68].forEach((lx) => {
      addBox(grp, 0.045, 1.72, 0.045, mats.steelMat, lx, 0.90, 0);
      addBox(grp, 0.05, 0.045, 0.52, mats.ironMat, lx, 0.055, 0);
      [-0.22, 0.22].forEach((wz) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.022, 6), mats.ironMat);
        w.rotation.z = Math.PI * 0.5;
        w.position.set(lx, 0.025, wz);
        grp.add(w);
      });
    });
    addBox(grp, 1.38, 0.04, 0.04, mats.steelMat, 0, 0.44, 0);
    // Board backing & aluminum frame
    addBox(grp, 1.44, 0.94, 0.036, mats.steelMat, 0, 1.32, 0);
    // Marker tray + 3 markers + eraser
    addBox(grp, 1.24, 0.025, 0.08, mats.steelMat, 0, 0.84, 0.055);
    addBox(grp, 0.14, 0.022, 0.022, mats.ironMat, -0.34, 0.862, 0.06);
    addBox(grp, 0.14, 0.022, 0.022, mats.ironMat, -0.14, 0.862, 0.06);
    addBox(grp, 0.12, 0.036, 0.048, mats.ironMat, 0.36, 0.87, 0.06);
    mergeGroupByMaterial(grp, false);

    // Dynamic 512x320 writable dry-erase surface facing +Z
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 320;
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const boardMat = new THREE.MeshBasicMaterial({ map: tex });
    const boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.86), boardMat);
    boardMesh.position.set(0, 1.32, 0.022);
    boardMesh.userData.noMerge = true;
    grp.add(boardMesh);

    const updateScreen = (nextMeta) => {
      grp.userData.screenMeta = nextMeta && typeof nextMeta === "object" ? Object.assign({}, nextMeta) : {};
      renderWhiteboardCanvas(cv, tex, grp.userData.screenMeta);
    };
    grp.userData.updateScreen = updateScreen;
    grp.userData.screenCanvas = cv;
    grp.userData.screenTex = tex;
    updateScreen(meta);
    return grp;
  }

  // ── Lab & Lounge Props (merged to <= 3 draw calls per prop) ──
  function createServerRack(mats) {
    const grp = new THREE.Group();
    // 42U HPC server cabinet (darkSteelMat, steelMat, espressoGlowMat = 3 mats)
    addBox(grp, 0.68, 1.90, 0.82, mats.darkSteelMat, 0, 0.95, 0);
    // Vertical aluminum rack rails
    [-0.29, 0.29].forEach((rx) => {
      addBox(grp, 0.04, 1.82, 0.04, mats.steelMat, rx, 0.95, 0.40);
    });
    // 8 blade server chassis slots + status LEDs
    for (let i = 0; i < 8; i++) {
      const y = 0.22 + i * 0.21;
      addBox(grp, 0.54, 0.14, 0.03, mats.steelMat, 0, y, 0.415);
      addBox(grp, 0.06, 0.02, 0.015, mats.espressoGlowMat, 0.20, y + 0.02, 0.432);
    }
    return grp;
  }

  function createStandingDesk(mats) {
    const grp = new THREE.Group();
    // Height-adjustable modern standing desk (oakMat, darkSteelMat, steelMat = 3 mats)
    addBox(grp, 1.50, 0.045, 0.74, mats.oakMat, 0, 1.03, 0);
    [-0.62, 0.62].forEach((lx) => {
      addBox(grp, 0.07, 0.54, 0.07, mats.darkSteelMat, lx, 0.30, 0);
      addBox(grp, 0.055, 0.48, 0.055, mats.steelMat, lx, 0.78, 0);
      addBox(grp, 0.08, 0.04, 0.64, mats.darkSteelMat, lx, 0.02, 0);
    });
    addBox(grp, 1.18, 0.05, 0.05, mats.darkSteelMat, 0, 0.97, -0.06);
    // Under-desk cable tray & height control pad
    addBox(grp, 0.92, 0.05, 0.12, mats.steelMat, 0, 0.96, -0.26);
    addBox(grp, 0.12, 0.025, 0.06, mats.darkSteelMat, 0.58, 0.995, 0.35);
    return grp;
  }

  function createConferenceTable(mats) {
    const grp = new THREE.Group();
    // Long seminar/conference table with flush center cable channel (oakMat, steelMat, ironMat = 3 mats)
    addBox(grp, 2.38, 0.055, 1.08, mats.oakMat, 0, 0.73, 0);
    addBox(grp, 1.36, 0.012, 0.14, mats.steelMat, 0, 0.752, 0);
    // Twin angled sled-frame legs + longitudinal beam
    [-0.90, 0.90].forEach((lx) => {
      addBox(grp, 0.05, 0.05, 0.86, mats.ironMat, lx, 0.025, 0);
      addBox(grp, 0.05, 0.70, 0.05, mats.ironMat, lx, 0.37, -0.36);
      addBox(grp, 0.05, 0.70, 0.05, mats.ironMat, lx, 0.37, 0.36);
      addBox(grp, 0.05, 0.05, 0.76, mats.ironMat, lx, 0.68, 0);
    });
    addBox(grp, 1.76, 0.05, 0.06, mats.ironMat, 0, 0.68, 0);
    return grp;
  }

  function createCoffeeTable(mats) {
    const grp = new THREE.Group();
    // Low lounge coffee table (oakMat, darkTimberMat, ironMat = 3 mats)
    addBeveledBox(grp, 1.14, 0.045, 0.66, mats.oakMat, 0, 0.42, 0, 0, 0, 0, 0.014);
    addBox(grp, 1.02, 0.028, 0.54, mats.darkTimberMat, 0, 0.16, 0);
    [-0.52, 0.52].forEach((lx) => {
      [-0.28, 0.28].forEach((lz) => {
        addBox(grp, 0.032, 0.40, 0.032, mats.ironMat, lx, 0.20, lz);
      });
    });
    return grp;
  }

  function createBookcase(mats) {
    const grp = new THREE.Group();
    // Modern open 4-shelf architectural steel+oak bookcase (ironMat, oakMat, bookSpineMat = 3 mats)
    [-0.50, 0.50].forEach((lx) => {
      [-0.18, 0.18].forEach((lz) => {
        addBox(grp, 0.032, 1.74, 0.032, mats.ironMat, lx, 0.87, lz);
      });
      addBox(grp, 0.025, 0.025, 0.36, mats.ironMat, lx, 0.12, 0);
      addBox(grp, 0.025, 0.025, 0.36, mats.ironMat, lx, 1.72, 0);
    });
    // Back X-brace bars
    addBox(grp, 1.00, 0.02, 0.02, mats.ironMat, 0, 0.92, -0.18, 0, 0, 0.45);
    addBox(grp, 1.00, 0.02, 0.02, mats.ironMat, 0, 0.92, -0.18, 0, 0, -0.45);
    const shelfYs = [0.14, 0.56, 0.98, 1.40, 1.73];
    shelfYs.forEach((sy, idx) => {
      addBox(grp, 0.98, 0.03, 0.36, mats.oakMat, 0, sy, 0);
      if (idx < 4) {
        // Neat clusters of books & lab binders on each shelf
        const startX = idx % 2 === 0 ? -0.42 : -0.22;
        for (let b = 0; b < 5; b++) {
          const bh = 0.22 + ((idx + b) % 3) * 0.04;
          addBox(grp, 0.045, bh, 0.24, mats.bookSpineMat, startX + b * 0.056, sy + 0.015 + bh * 0.5, 0);
        }
      }
    });
    return grp;
  }

  function createFileCabinet(mats) {
    const grp = new THREE.Group();
    // Compact 3-drawer matte steel office cabinet (darkSteelMat, steelMat, ironMat = 3 mats)
    addBox(grp, 0.46, 0.68, 0.58, mats.darkSteelMat, 0, 0.36, 0);
    addBox(grp, 0.44, 0.04, 0.54, mats.ironMat, 0, 0.02, 0);
    [0.16, 0.36, 0.56].forEach((dy) => {
      addBox(grp, 0.41, 0.17, 0.02, mats.steelMat, 0, dy, 0.295);
      addBox(grp, 0.14, 0.018, 0.022, mats.ironMat, 0, dy + 0.04, 0.31);
    });
    return grp;
  }

  function createLabBench(mats) {
    const grp = new THREE.Group();
    // Chemical-resistant dark epoxy laboratory workbench with overhead reagent shelf (rgbDarkMat, steelMat, glassPanelMat = 3 mats)
    addBox(grp, 1.78, 0.055, 0.82, mats.rgbDarkMat, 0, 0.84, 0);
    // Steel frame legs + lower storage cabinet
    [-0.84, 0.84].forEach((lx) => {
      [-0.36, 0.36].forEach((lz) => {
        addBox(grp, 0.05, 0.82, 0.05, mats.steelMat, lx, 0.41, lz);
      });
    });
    addBox(grp, 0.64, 0.62, 0.68, mats.steelMat, -0.46, 0.38, 0);
    addBox(grp, 1.72, 0.04, 0.04, mats.steelMat, 0, 0.16, -0.34);
    // Overhead reagent rack uprights & two shelves
    [-0.78, 0.78].forEach((lx) => {
      addBox(grp, 0.04, 0.72, 0.04, mats.steelMat, lx, 1.22, -0.26);
    });
    addBox(grp, 1.62, 0.03, 0.24, mats.rgbDarkMat, 0, 1.24, -0.26);
    addBox(grp, 1.62, 0.03, 0.24, mats.rgbDarkMat, 0, 1.54, -0.26);
    // Glass reagent bottles & beakers on shelf
    [-0.45, -0.25, 0.18, 0.38].forEach((bx, idx) => {
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.13 + (idx % 2) * 0.04, 8), mats.glassPanelMat);
      bottle.position.set(bx, 1.32, -0.26);
      bottle.renderOrder = 2;
      grp.add(bottle);
    });
    return grp;
  }

  function createBarStool(mats) {
    const grp = new THREE.Group();
    // Modern tall counter/lounge bar stool (cushionMat, ironMat = 2 mats)
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.19, 0.065, 12), mats.cushionMat);
    seat.position.set(0, 0.70, 0);
    grp.add(seat);
    addBeveledBox(grp, 0.34, 0.20, 0.055, mats.cushionMat, 0, 0.84, -0.17, -0.10, 0, 0, 0.016);
    addBox(grp, 0.03, 0.10, 0.02, mats.ironMat, 0, 0.76, -0.165);
    // 4 tapered iron legs + circular footrest ring
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.70, 6), mats.ironMat);
      leg.position.set(Math.cos(a) * 0.15, 0.34, Math.sin(a) * 0.15);
      leg.rotation.z = Math.cos(a) * 0.07;
      leg.rotation.x = -Math.sin(a) * 0.07;
      grp.add(leg);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 6, 12), mats.ironMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.set(0, 0.24, 0);
    grp.add(ring);
    return grp;
  }

  function createBeanbag(mats) {
    const grp = new THREE.Group();
    // Sculpted lounge beanbag (base top y=0.41, visible seat cushion top y=0.445, matches seatHeight=0.45)
    const base = new THREE.Mesh(new THREE.SphereGeometry(0.41, 12, 8), mats.sofaFabricMat);
    base.scale.set(1.0, 0.50, 1.0);
    base.position.set(0, 0.205, 0.02);
    const backPouch = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), mats.sofaFabricMat);
    backPouch.scale.set(0.95, 1.02, 0.76);
    backPouch.position.set(0, 0.38, -0.16);
    const seatDimple = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.055, 10), mats.sofaCushionMat);
    seatDimple.position.set(0, 0.415, 0.06);
    grp.add(base, backPouch, seatDimple);
    return grp;
  }

  function createRecyclingBin(mats) {
    const grp = new THREE.Group();
    // 3-compartment modern sorting bin (steelMat, darkSteelMat, recycleAccentMat = 3 mats)
    addBox(grp, 1.06, 0.70, 0.40, mats.steelMat, 0, 0.37, 0);
    addBox(grp, 1.04, 0.05, 0.38, mats.darkSteelMat, 0, 0.025, 0);
    // Top sorting lid frame + 3 drop slots & color-coded calm indicator strips
    addBox(grp, 1.08, 0.06, 0.42, mats.darkSteelMat, 0, 0.75, 0);
    [-0.33, 0, 0.33].forEach((bx, idx) => {
      addBox(grp, 0.26, 0.02, 0.14, idx === 1 ? mats.recycleAccentMat : mats.steelMat, bx, 0.785, -0.02);
      addBox(grp, 0.24, 0.08, 0.015, idx === 0 ? mats.darkSteelMat : mats.recycleAccentMat, bx, 0.56, 0.205);
    });
    return grp;
  }

  function createModernPlanter(mats) {
    const grp = new THREE.Group();
    // Wide rectangular architectural concrete planter + lush curved foliage (modernPlanterMat, darkTimberMat, leafMat = 3 mats)
    addBox(grp, 1.10, 0.46, 0.46, mats.modernPlanterMat, 0, 0.23, 0);
    addBox(grp, 1.12, 0.04, 0.48, mats.modernPlanterMat, 0, 0.46, 0);
    addBox(grp, 1.00, 0.03, 0.36, mats.darkTimberMat, 0, 0.468, 0);
    [-0.34, 0, 0.34].forEach((px, pIdx) => {
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + pIdx * 0.65;
        addCurvedBotanicalLeaf(grp, mats.leafMat, px, 0.50 + (i % 2) * 0.04, 0, ang, 0.68 + (i % 2) * 0.16, 0.30, 0.085);
      }
    });
    return grp;
  }

  function createMetalRailing(mats) {
    const grp = new THREE.Group();
    // 1.5m modern architectural steel & glass guardrail (steelMat, ironMat, glassPanelMat = 3 mats)
    [-0.70, 0, 0.70].forEach((px) => {
      addBox(grp, 0.045, 0.98, 0.045, mats.steelMat, px, 0.50, 0);
      addBox(grp, 0.10, 0.025, 0.10, mats.ironMat, px, 0.0125, 0);
    });
    addBox(grp, 1.50, 0.045, 0.06, mats.steelMat, 0, 1.00, 0);
    addBox(grp, 1.42, 0.03, 0.03, mats.ironMat, 0, 0.14, 0);
    // Two separate glass panes fitting between the 3 posts (no post-through-glass overlap)
    [-0.35, 0.35].forEach((gx) => {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.78, 0.018), mats.glassPanelMat);
      glass.position.set(gx, 0.56, 0);
      glass.renderOrder = 2;
      grp.add(glass);
    });
    return grp;
  }

  function createStandingAshtray(mats) {
    const grp = new THREE.Group();
    // Standalone brushed stainless outdoor ashtray pillar (steelMat, darkSteelMat = 2 mats)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 12), mats.darkSteelMat);
    base.position.set(0, 0.02, 0);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.10, 0.84, 12), mats.steelMat);
    body.position.set(0, 0.46, 0);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.05, 12), mats.darkSteelMat);
    collar.position.set(0, 0.885, 0);
    const slot = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 10), mats.darkSteelMat);
    slot.position.set(0, 0.915, 0);
    grp.add(base, body, collar, slot);
    return grp;
  }

  function createFumeHood(mats) {
    const grp = new THREE.Group();
    // Laboratory chemical fume hood (whiteFrameMat, rgbDarkMat, glassPanelMat = 3 mats)
    // Lower storage cabinet (y=0..0.82) + chemical-resistant recessed work deck (y=0.82..0.88)
    addBox(grp, 1.40, 0.82, 0.76, mats.whiteFrameMat, 0, 0.41, 0);
    addBox(grp, 1.38, 0.05, 0.76, mats.rgbDarkMat, 0, 0.845, 0);
    // Side walls, rear baffle, and upper exhaust canopy (y=0.87..2.02)
    addBox(grp, 0.10, 1.15, 0.76, mats.whiteFrameMat, -0.65, 1.445, 0);
    addBox(grp, 0.10, 1.15, 0.76, mats.whiteFrameMat, 0.65, 1.445, 0);
    addBox(grp, 1.20, 1.15, 0.14, mats.whiteFrameMat, 0, 1.445, -0.31);
    addBox(grp, 1.40, 0.24, 0.76, mats.whiteFrameMat, 0, 1.90, 0);
    // Top exhaust duct collar & dark front control panel
    const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.08, 10), mats.rgbDarkMat);
    duct.position.set(0, 2.06, -0.14);
    grp.add(duct);
    addBox(grp, 0.08, 0.36, 0.02, mats.rgbDarkMat, 0.65, 1.56, 0.385);
    // Sash grip handle bar + translucent safety sash glass (spans inner side walls +-0.60, canopy bottom 1.78)
    addBox(grp, 1.20, 0.03, 0.04, mats.rgbDarkMat, 0, 1.24, 0.35);
    const sash = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.53, 0.02), mats.glassPanelMat);
    sash.position.set(0, 1.515, 0.35);
    sash.renderOrder = 2;
    grp.add(sash);
    return grp;
  }

  function createMicroscope(mats) {
    const grp = new THREE.Group();
    // Tabletop optical research microscope (whiteFrameMat, darkSteelMat, steelMat = 3 mats)
    addBox(grp, 0.22, 0.04, 0.30, mats.whiteFrameMat, 0, 0.02, 0);
    // Curved upright arm + head body
    addBox(grp, 0.06, 0.26, 0.07, mats.whiteFrameMat, 0, 0.17, -0.10, 0.14, 0, 0);
    addBox(grp, 0.08, 0.08, 0.15, mats.whiteFrameMat, 0, 0.32, -0.02);
    // Mechanical specimen stage (rear z=-0.075 anchored inside tilted arm) + dual focus knobs
    addBox(grp, 0.16, 0.02, 0.17, mats.darkSteelMat, 0, 0.16, 0.01);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.13, 8), mats.darkSteelMat);
    knob.rotation.z = Math.PI * 0.5;
    knob.position.set(0, 0.10, -0.09);
    // Revolving nosepiece + 2 objectives + inclined binocular eyepiece
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.025, 8), mats.darkSteelMat);
    turret.position.set(0, 0.27, 0.03);
    const obj1 = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.009, 0.06, 6), mats.steelMat);
    obj1.position.set(0, 0.23, 0.03);
    const obj2 = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.008, 0.05, 6), mats.steelMat);
    obj2.position.set(0.026, 0.24, 0.01);
    obj2.rotation.z = 0.35;
    const eyeL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.12, 8), mats.darkSteelMat);
    eyeL.position.set(-0.026, 0.39, 0.05);
    eyeL.rotation.x = 0.55;
    const eyeR = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.12, 8), mats.darkSteelMat);
    eyeR.position.set(0.026, 0.39, 0.05);
    eyeR.rotation.x = 0.55;
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.02, 8), mats.steelMat);
    lampBase.position.set(0, 0.05, 0.03);
    grp.add(knob, turret, obj1, obj2, eyeL, eyeR, lampBase);
    return grp;
  }

  function createPrinter3d(mats) {
    const grp = new THREE.Group();
    // Enclosed CoreXY 3D printer (darkSteelMat, glassPanelMat, espressoGlowMat = 3 mats)
    addBox(grp, 0.48, 0.08, 0.48, mats.darkSteelMat, 0, 0.04, 0);
    addBox(grp, 0.48, 0.06, 0.48, mats.darkSteelMat, 0, 0.50, 0);
    // 4 corner extrusion pillars
    [-0.22, 0.22].forEach((px) => {
      [-0.22, 0.22].forEach((pz) => {
        addBox(grp, 0.04, 0.40, 0.04, mats.darkSteelMat, px, 0.28, pz);
      });
    });
    // Back panel, rear-anchored heated build plate, XY gantry + side Y-rails & extruder head
    addBox(grp, 0.40, 0.40, 0.02, mats.darkSteelMat, 0, 0.28, -0.22);
    addBox(grp, 0.30, 0.02, 0.36, mats.darkSteelMat, 0, 0.14, -0.03);
    addBox(grp, 0.40, 0.025, 0.025, mats.darkSteelMat, 0, 0.38, 0);
    addBox(grp, 0.025, 0.025, 0.40, mats.darkSteelMat, -0.20, 0.38, 0);
    addBox(grp, 0.025, 0.025, 0.40, mats.darkSteelMat, 0.20, 0.38, 0);
    addBox(grp, 0.07, 0.08, 0.07, mats.darkSteelMat, 0.04, 0.34, 0);
    // Glowing status bar + sample printed part on bed
    addBox(grp, 0.36, 0.015, 0.015, mats.espressoGlowMat, 0, 0.465, 0.225);
    addBox(grp, 0.10, 0.09, 0.10, mats.espressoGlowMat, 0, 0.195, 0);
    // Transparent front/side enclosure glass panels between corner posts
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.38, 0.014), mats.glassPanelMat);
    frontGlass.position.set(0, 0.28, 0.22);
    frontGlass.renderOrder = 2;
    const leftGlass = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.38, 0.39), mats.glassPanelMat);
    leftGlass.position.set(-0.22, 0.28, 0);
    leftGlass.renderOrder = 2;
    const rightGlass = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.38, 0.39), mats.glassPanelMat);
    rightGlass.position.set(0.22, 0.28, 0);
    rightGlass.renderOrder = 2;
    grp.add(frontGlass, leftGlass, rightGlass);
    return grp;
  }

  function createFridge(mats) {
    const grp = new THREE.Group();
    // Brushed stainless double-door lab/lounge refrigerator (espressoSteelMat, darkSteelMat, steelMat = 3 mats)
    addBox(grp, 0.70, 0.06, 0.66, mats.darkSteelMat, 0, 0.03, -0.02);
    addBox(grp, 0.70, 1.76, 0.60, mats.espressoSteelMat, 0, 0.94, -0.04);
    // Upper fresh-food door & lower freezer drawer separated by recessed dark seam
    addBox(grp, 0.69, 1.12, 0.06, mats.espressoSteelMat, 0, 1.25, 0.29);
    addBox(grp, 0.69, 0.56, 0.06, mats.espressoSteelMat, 0, 0.36, 0.29);
    addBox(grp, 0.68, 0.04, 0.04, mats.darkSteelMat, 0, 0.66, 0.28);
    // Dispenser panel on upper door
    addBox(grp, 0.20, 0.28, 0.02, mats.darkSteelMat, -0.14, 1.24, 0.315);
    // Vertical brushed steel handles (seated flush into door front at z=0.32)
    addBox(grp, 0.028, 0.66, 0.035, mats.steelMat, 0.27, 1.22, 0.335);
    addBox(grp, 0.028, 0.36, 0.035, mats.steelMat, 0.27, 0.38, 0.335);
    return grp;
  }

  function createWaterDispenser(mats) {
    const grp = new THREE.Group();
    // Slim modern floor-standing water purifier (whiteFrameMat, darkSteelMat, vendingHeaderMat = 3 mats)
    addBox(grp, 0.36, 0.72, 0.38, mats.whiteFrameMat, 0, 0.36, 0);
    // Recessed dispensing bay rear & upper head canopy (y=0.72..1.16)
    addBox(grp, 0.36, 0.44, 0.18, mats.whiteFrameMat, 0, 0.94, -0.10);
    addBox(grp, 0.36, 0.16, 0.38, mats.whiteFrameMat, 0, 1.08, 0);
    // Drip tray & dark dispensing backdrop + spigot
    addBox(grp, 0.32, 0.03, 0.18, mats.darkSteelMat, 0, 0.735, 0.10);
    addBox(grp, 0.30, 0.26, 0.02, mats.darkSteelMat, 0, 0.87, 0.0);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, 0.05, 6), mats.darkSteelMat);
    nozzle.position.set(0, 0.98, 0.12);
    grp.add(nozzle);
    // Illuminated cool/hot indicator panel on upper front
    addBox(grp, 0.22, 0.05, 0.015, mats.vendingHeaderMat, 0, 1.09, 0.192);
    return grp;
  }

  function createSmokingGlassPartition(mats) {
    const grp = new THREE.Group();
    // Tall smoking booth tempered glass partition (darkSteelMat, steelMat, glassPanelMat = 3 mats)
    // Outer posts at x=+-0.76 (width 0.06 -> inner faces +-0.73), top rail y=2.02, bottom rail y=0.04, mid bar y=1.04
    [-0.76, 0.76].forEach((px) => {
      addBox(grp, 0.06, 2.02, 0.06, mats.darkSteelMat, px, 1.02, 0);
      addBox(grp, 0.08, 0.025, 0.14, mats.steelMat, px, 0.0125, 0);
    });
    addBox(grp, 1.58, 0.06, 0.06, mats.darkSteelMat, 0, 2.02, 0);
    addBox(grp, 1.46, 0.06, 0.05, mats.darkSteelMat, 0, 0.04, 0);
    addBox(grp, 1.46, 0.05, 0.05, mats.darkSteelMat, 0, 1.04, 0);
    // Brushed privacy trim strip proud of mid transom bar
    addBox(grp, 1.44, 0.06, 0.056, mats.steelMat, 0, 1.04, 0);
    // Two separate tempered glass panes between posts & rails
    [
      { y: 0.5425, h: 0.945 },
      { y: 1.5275, h: 0.925 }
    ].forEach(({ y, h }) => {
      const pane = new THREE.Mesh(new THREE.BoxGeometry(1.46, h, 0.018), mats.glassPanelMat);
      pane.position.set(0, y, 0);
      pane.renderOrder = 2;
      grp.add(pane);
    });
    return grp;
  }

  function createRug(mats) {
    const grp = new THREE.Group();
    // Low-profile walkable woven area rug (sofaFabricMat, sofaCushionMat = 2 mats; geometry top 0.022m, def.height 0.025m)
    addBox(grp, 2.48, 0.016, 1.68, mats.sofaFabricMat, 0, 0.008, 0);
    // Subtle inset woven border strips
    addBox(grp, 2.18, 0.006, 0.08, mats.sofaCushionMat, 0, 0.019, -0.66);
    addBox(grp, 2.18, 0.006, 0.08, mats.sofaCushionMat, 0, 0.019, 0.66);
    addBox(grp, 0.08, 0.006, 1.24, mats.sofaCushionMat, -1.05, 0.019, 0);
    addBox(grp, 0.08, 0.006, 1.24, mats.sofaCushionMat, 1.05, 0.019, 0);
    return grp;
  }

  function createCeilingLight(mats) {
    const grp = new THREE.Group();
    // Ceiling-mounted emissive architectural LED fixture (top at y=0.14 == def.height; ZERO PointLight; 2 mats)
    addBox(grp, 0.88, 0.06, 0.88, mats.steelMat, 0, 0.11, 0);
    addBox(grp, 0.78, 0.03, 0.78, mats.lampGlowMat, 0, 0.065, 0);
    return grp;
  }

  function createWallTv(mats, meta) {
    const grp = new THREE.Group();
    // Wall-mounted 65" display (rear bracket z=-0.0745..-0.0095, bezel z=-0.0105..0.0345, screen at z=+0.038 facing +Z; 3 draw calls)
    addBox(grp, 0.56, 0.32, 0.065, mats.darkSteelMat, 0, 0.43, -0.042);
    addBox(grp, 1.42, 0.84, 0.045, mats.screenBezelMat, 0, 0.43, 0.012);
    mergeGroupByMaterial(grp, false);

    // Dynamic 512x288 interactive canvas screen facing +Z
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 288;
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    const screenMat = new THREE.MeshBasicMaterial({ map: tex });
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.76), screenMat);
    screenMesh.position.set(0, 0.43, 0.038);
    screenMesh.userData.noMerge = true;
    grp.add(screenMesh);

    const updateScreen = (nextMeta) => {
      grp.userData.screenMeta = nextMeta && typeof nextMeta === "object" ? Object.assign({}, nextMeta) : {};
      renderSamtanbymeCanvas(cv, tex, grp.userData.screenMeta, {
        brand: "DI LAB · WALL TV",
        name: "벽걸이 TV"
      });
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
    { id: "sofa", name: "2인 소파", cat: "좌석", sittable: true, seatHeight: 0.46, seatOffsets: [{ x: -0.36, z: 0.04 }, { x: 0.36, z: 0.04 }], halfX: 0.84, halfZ: 0.40, height: 0.86 },
    { id: "park_bench", name: "공원 벤치", cat: "좌석", sittable: true, seatHeight: 0.48, seatOffsets: [{ x: -0.40, z: 0 }, { x: 0.40, z: 0 }], halfX: 0.83, halfZ: 0.24, height: 0.54 },
    { id: "bar_stool", name: "바 스툴", cat: "좌석", sittable: true, seatHeight: 0.72, halfX: 0.22, halfZ: 0.22, height: 0.96 },
    { id: "beanbag", name: "라운지 빈백", cat: "좌석", sittable: true, seatHeight: 0.45, halfX: 0.42, halfZ: 0.42, height: 0.68 },
    { id: "lab_desk", name: "연구실 책상", cat: "책상·작업", sittable: false, halfX: 0.78, halfZ: 0.40, height: 0.76, isBasic: true },
    { id: "standing_desk", name: "스탠딩 데스크", cat: "책상·작업", sittable: false, halfX: 0.76, halfZ: 0.38, height: 1.06 },
    { id: "conference_table", name: "회의 테이블", cat: "책상·작업", sittable: false, halfX: 1.20, halfZ: 0.55, height: 0.76 },
    { id: "rgb_desk", name: "트리플 모니터 데스크", cat: "책상·작업", sittable: false, halfX: 0.86, halfZ: 0.42, height: 1.25, worldUnique: true },
    { id: "lab_bench", name: "화학 실험대", cat: "책상·작업", sittable: false, halfX: 0.90, halfZ: 0.42, height: 1.56 },
    { id: "fume_hood", name: "화학 흄후드", cat: "책상·작업", sittable: false, halfX: 0.72, halfZ: 0.40, height: 2.10 },
    { id: "bookcase", name: "모던 책장", cat: "책상·작업", sittable: false, halfX: 0.52, halfZ: 0.20, height: 1.76 },
    { id: "file_cabinet", name: "파일 캐비닛", cat: "책상·작업", sittable: false, halfX: 0.24, halfZ: 0.30, height: 0.72 },
    { id: "pc_setup", name: "모니터·PC", cat: "디지털 기기", sittable: false, halfX: 0.42, halfZ: 0.26, height: 0.56, isBasic: true },
    { id: "samtanbyme", name: "삼탠바이미 (글·사진 디스플레이)", cat: "디지털 기기", sittable: false, isDisplay: true, halfX: 0.60, halfZ: 0.34, height: 1.72, isBasic: true },
    { id: "wall_tv", name: "벽걸이 TV (벽면 부착·화면 공유)", cat: "디지털 기기", sittable: false, isDisplay: true, mount: "wall", halfX: 0.72, halfZ: 0.08, height: 0.86 },
    { id: "whiteboard", name: "화이트보드 (글·그림 보드)", cat: "디지털 기기", sittable: false, isDisplay: true, halfX: 0.76, halfZ: 0.28, height: 1.82 },
    { id: "server_rack", name: "HPC 서버 랙", cat: "디지털 기기", sittable: false, halfX: 0.36, halfZ: 0.44, height: 1.92 },
    { id: "microscope", name: "광학 현미경", cat: "디지털 기기", sittable: false, halfX: 0.18, halfZ: 0.22, height: 0.46 },
    { id: "printer_3d", name: "3D 프린터", cat: "디지털 기기", sittable: false, halfX: 0.26, halfZ: 0.26, height: 0.54 },
    { id: "floor_lamp", name: "스탠드 조명", cat: "조명", sittable: false, halfX: 0.22, halfZ: 0.22, height: 1.65 },
    { id: "ceiling_light", name: "천장 LED 조명 (천장 부착)", cat: "조명", sittable: false, mount: "ceiling", halfX: 0.45, halfZ: 0.45, height: 0.14 },
    { id: "potted_plant", name: "화분", cat: "식물·수조", sittable: false, halfX: 0.24, halfZ: 0.24, height: 1.05 },
    { id: "modern_planter", name: "모던 플랜터", cat: "식물·수조", sittable: false, halfX: 0.56, halfZ: 0.24, height: 0.92 },
    { id: "glow_aquarium", name: "대형 어항", cat: "식물·수조", sittable: false, halfX: 0.76, halfZ: 0.30, height: 1.50, worldUnique: true },
    { id: "coffee_table", name: "커피 테이블", cat: "라운지·편의", sittable: false, halfX: 0.58, halfZ: 0.34, height: 0.44 },
    { id: "vending_machine", name: "자판기", cat: "라운지·편의", sittable: false, halfX: 0.46, halfZ: 0.36, height: 1.86 },
    { id: "espresso_machine", name: "에스프레소 머신", cat: "라운지·편의", sittable: false, halfX: 0.40, halfZ: 0.30, height: 1.28, isEspresso: true, worldUnique: true },
    { id: "fridge", name: "연구실 냉장고", cat: "라운지·편의", sittable: false, halfX: 0.36, halfZ: 0.36, height: 1.84 },
    { id: "water_dispenser", name: "냉온 정수기", cat: "라운지·편의", sittable: false, halfX: 0.20, halfZ: 0.22, height: 1.18 },
    { id: "arcade_machine", name: "아케이드 오락기", cat: "라운지·편의", sittable: false, halfX: 0.40, halfZ: 0.38, height: 1.72, worldUnique: true },
    { id: "recycling_bin", name: "분리수거함", cat: "라운지·편의", sittable: false, halfX: 0.54, halfZ: 0.22, height: 0.80 },
    { id: "standing_ashtray", name: "스탠드 재떨이", cat: "라운지·편의", sittable: false, halfX: 0.18, halfZ: 0.18, height: 0.92 },
    { id: "smoking_glass_partition", name: "흡연부스 유리 칸막이", cat: "라운지·편의", sittable: false, halfX: 0.80, halfZ: 0.08, height: 2.05 },
    { id: "rug", name: "모던 러그 (밟기 가능)", cat: "기념·장식", sittable: false, walkable: true, halfX: 1.25, halfZ: 0.85, height: 0.025 },
    { id: "metal_railing", name: "금속 난간", cat: "기념·장식", sittable: false, halfX: 0.75, halfZ: 0.08, height: 1.02 },
    { id: "nature_trophy", name: "Nature 논문 트로피 (관리자 수여)", cat: "기념·장식", sittable: false, halfX: 0.30, halfZ: 0.30, height: 1.42, worldUnique: true, adminOnly: true }
  ];
  // Display order of the furniture menu sections.
  const PROP_CATEGORIES = ["좌석", "책상·작업", "디지털 기기", "조명", "식물·수조", "라운지·편의", "기념·장식"];

  const PROP_DEF_BY_ID = {};
  PROP_CATALOG.forEach((p) => {
    PROP_DEF_BY_ID[p.id] = p;
  });

  const STATIC_PROP_BUILDERS = {
    office_chair: createOfficeChair,
    park_bench: createParkBench,
    sofa: createSofa,
    bar_stool: createBarStool,
    beanbag: createBeanbag,
    lab_desk: createLabDesk,
    standing_desk: createStandingDesk,
    conference_table: createConferenceTable,
    rgb_desk: createRgbDesk,
    lab_bench: createLabBench,
    fume_hood: createFumeHood,
    bookcase: createBookcase,
    file_cabinet: createFileCabinet,
    pc_setup: createPcSetup,
    server_rack: createServerRack,
    microscope: createMicroscope,
    printer_3d: createPrinter3d,
    floor_lamp: createFloorLamp,
    ceiling_light: createCeilingLight,
    potted_plant: createPottedPlant,
    modern_planter: createModernPlanter,
    glow_aquarium: createGlowAquarium,
    coffee_table: createCoffeeTable,
    vending_machine: createVendingMachine,
    espresso_machine: createEspressoMachine,
    fridge: createFridge,
    water_dispenser: createWaterDispenser,
    arcade_machine: createArcadeMachine,
    recycling_bin: createRecyclingBin,
    standing_ashtray: createStandingAshtray,
    smoking_glass_partition: createSmokingGlassPartition,
    rug: createRug,
    metal_railing: createMetalRailing,
    nature_trophy: createNatureTrophy
  };

  function createCatalogProp(typeId, meta) {
    const def = PROP_DEF_BY_ID[typeId];
    if (!def) return null;
    const mats = getSharedMats();
    let group = null;
    const light = null;
    if (typeId === "samtanbyme") {
      group = createSamtanbyme(mats, meta);
    } else if (typeId === "wall_tv") {
      group = createWallTv(mats, meta);
    } else if (typeId === "whiteboard") {
      group = createWhiteboard(mats, meta);
    } else if (STATIC_PROP_BUILDERS[typeId]) {
      group = instantiateCachedStaticProp(typeId, () => STATIC_PROP_BUILDERS[typeId](mats));
    }
    if (!group) return null;
    group.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.propType = typeId;
        if (def.walkable) obj.userData.noCastShadow = true;
      }
    });
    if (mats.blobShadowMat && !def.walkable && !def.mount) {
      const sh = new THREE.Mesh(getSharedBlobShadowGeo(def.halfX, def.halfZ), mats.blobShadowMat);
      sh.rotation.x = -Math.PI * 0.5;
      sh.position.y = 0.015;
      sh.raycast = function () {};
      sh.userData.isBlobShadow = true;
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
        if (
          obj.isMesh &&
          obj.geometry &&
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
      if (group.userData && group.userData.screenTex && typeof group.userData.screenTex.dispose === "function" && !disposedTex.has(group.userData.screenTex)) {
        disposedTex.add(group.userData.screenTex);
        group.userData.screenTex.dispose();
      }
    };
    return { group, def, light, dispose };
  }

  function isAllowedScreenImageUrl(src) {
    if (typeof src !== "string") return false;
    const s = src.trim();
    return s.startsWith("data:image/") || s.startsWith("https://") || s.startsWith("http://");
  }

  window.YHIHProps = {
    PROP_CATALOG,
    PROP_CATEGORIES,
    PROP_DEF_BY_ID,
    createCatalogProp,
    mergeGroupByMaterial,
    updatePropScreen: updateSamtanbymeScreen,
    updateSamtanbymeScreen,
    isAllowedScreenImageUrl,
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
      { id: "ashtray_bin", name: "재떨이 쓰레기통", cat: "야외", halfX: 0.25, halfZ: 0.25, height: 0.9, factory: () => ({ group: createAshtrayBin(getSharedMats()), light: null }) },
      { id: "street_lamp", name: "가로등", cat: "야외", halfX: 0.22, halfZ: 0.22, height: 4.0, factory: () => createStreetLamp(getSharedMats()) },
      {
        id: "smoking_pavilion",
        name: "흡연 부스",
        cat: "야외",
        halfX: 2.2,
        halfZ: 1.5,
        height: 2.8,
        factory: () => {
          const built = createSmokingPavilion(0, 0, 0);
          return { group: built.group, light: (built.lights && built.lights[0]) || null };
        }
      }
    ];
    extraOutdoor.forEach((ex) => {
      window.YHIHRegistry.registerProp(
        { id: ex.id, name: ex.name, cat: ex.cat, halfX: ex.halfX, halfZ: ex.halfZ, height: ex.height, tags: ["prop", "outdoor"], games: ["all"] },
        () => {
          const out = ex.factory();
          return { group: out.group, def: ex, light: out.light || null };
        }
      );
    });
  }
})();
