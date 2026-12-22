(function () {
  "use strict";

  function makeGlowTexture(innerRgba, midRgba) {
    const cv = document.createElement("canvas");
    cv.width = 128;
    cv.height = 128;
    const c = cv.getContext("2d");
    const g = c.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, innerRgba || "rgba(255,255,255,1)");
    g.addColorStop(0.28, midRgba || "rgba(56,189,248,0.55)");
    g.addColorStop(0.62, "rgba(14,165,233,0.14)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createHoloSphereMaterial(opts) {
    const { baseHex, deepHex, rimHex, bands, scanFreq, fresnelPow, specPow, track } = opts;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBaseColor: { value: new THREE.Color(baseHex) },
        uDeepColor: { value: new THREE.Color(deepHex) },
        uRimColor: { value: new THREE.Color(rimHex || "#e0f2fe") },
        uOpacity: { value: 1.0 },
        uBands: { value: bands || 4.0 },
        uScanFreq: { value: scanFreq || 58.0 },
        uFresnelPow: { value: fresnelPow || 2.35 },
        uSpecPow: { value: specPow || 72.0 },
        uSelected: { value: 0.0 }
      },
      vertexShader: [
        "varying vec3 vLocalPos;",
        "varying vec3 vWorldPos;",
        "varying vec3 vWorldNormal;",
        "void main() {",
        "  vLocalPos = normalize(position);",
        "  vec4 wp = modelMatrix * vec4(position, 1.0);",
        "  vWorldPos = wp.xyz;",
        "  vWorldNormal = normalize(mat3(modelMatrix) * normal);",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime;",
        "uniform vec3 uBaseColor;",
        "uniform vec3 uDeepColor;",
        "uniform vec3 uRimColor;",
        "uniform float uOpacity;",
        "uniform float uBands;",
        "uniform float uScanFreq;",
        "uniform float uFresnelPow;",
        "uniform float uSpecPow;",
        "uniform float uSelected;",
        "varying vec3 vLocalPos;",
        "varying vec3 vWorldPos;",
        "varying vec3 vWorldNormal;",
        "void main() {",
        "  vec3 N = normalize(vWorldNormal);",
        "  vec3 V = normalize(cameraPosition - vWorldPos);",
        "  vec3 p = normalize(vLocalPos);",
        "  float horizLen = abs(p.x) + abs(p.z);",
        "  float lon = horizLen > 0.0005 ? atan(p.z, p.x) : 0.0;",
        "  float lat = asin(clamp(p.y, -0.999, 0.999));",
        "  float meridian = 0.5 + 0.5 * cos(lon * uBands + sin(lat * 3.0) * 1.4);",
        "  float cell = 0.5 + 0.5 * sin(p.x * 8.5) * cos(p.y * 8.5) * sin(p.z * 8.5);",
        "  float eqBand = exp(-pow(p.y * 4.2, 2.0));",
        "  float pattern = mix(meridian, cell, 0.42);",
        "  vec3 keyDir = normalize(vec3(-0.65, 0.85, 0.75));",
        "  vec3 fillDir = normalize(vec3(0.75, -0.45, 0.45));",
        "  float ndl1 = max(dot(N, keyDir), 0.0);",
        "  float ndl2 = max(dot(N, fillDir), 0.0);",
        "  vec3 H1 = normalize(keyDir + V);",
        "  vec3 H2 = normalize(fillDir + V);",
        "  float spec1 = pow(max(dot(N, H1), 0.0), uSpecPow);",
        "  float spec2 = pow(max(dot(N, H2), 0.0), 26.0);",
        "  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uFresnelPow);",
        "  float scan = 0.88 + 0.12 * sin(vWorldPos.y * uScanFreq - uTime * 5.2);",
        "  vec3 albedo = mix(uDeepColor, uBaseColor, 0.34 + 0.66 * pattern);",
        "  albedo = mix(albedo, uRimColor, eqBand * 0.24);",
        "  vec3 lit = albedo * (0.28 + 0.85 * ndl1 + 0.28 * ndl2);",
        "  lit += vec3(1.0) * spec1 * 1.35 + uRimColor * spec2 * 0.36;",
        "  lit += mix(uBaseColor, uRimColor, 0.68) * fresnel * (1.28 + 0.48 * uSelected);",
        "  lit += uRimColor * pow(max(dot(N, V), 0.0), 4.0) * (0.16 + 0.12 * uSelected);",
        "  lit *= scan;",
        "  float alpha = clamp((0.76 + 0.24 * fresnel + 0.14 * spec1) * uOpacity, 0.04, 1.0);",
        "  gl_FragColor = vec4(lit, alpha);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: true
    });
    if (track) track(mat);
    return mat;
  }

  window.initDILabOrbit3D = function initDILabOrbit3D(opts) {
    const { webglCanvas, labelCanvas, getState, shells, nodes, onSelectNode } = opts;
    if (!webglCanvas || !labelCanvas || typeof THREE === "undefined") {
      return () => {};
    }

    const disposables = [];
    const track = (item) => {
      if (item) disposables.push(item);
      return item;
    };

    const renderer = new THREE.WebGLRenderer({
      canvas: webglCanvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x050a14, 1);
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
    if (THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1.5, 0.1, 100);
    const labelCtx = labelCanvas.getContext("2d");

    let width = 720;
    let height = 470;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    function syncSize() {
      const wrap = webglCanvas.parentElement || webglCanvas;
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      const cw = Math.round(width * dpr);
      const ch = Math.round(height * dpr);
      if (labelCanvas.width !== cw || labelCanvas.height !== ch) {
        labelCanvas.width = cw;
        labelCanvas.height = ch;
      }
      const aspect = width / height;
      camera.aspect = aspect;
      camera.position.set(0, 0, aspect < 1.15 ? 15.2 / Math.max(0.68, aspect / 1.15) : 15.2);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    }
    syncSize();

    let resizeObs = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObs = new ResizeObserver(() => syncSize());
      resizeObs.observe(webglCanvas.parentElement || webglCanvas);
    }

    function holoPalette(node) {
      if (node.id === "e4") return { base: "#d946ef", deep: "#581c87", rim: "#fae8ff" };
      if (node.id === "e9") return { base: "#f59e0b", deep: "#78350f", rim: "#fef3c7" };
      if (node.shell === 1) return { base: "#3b82f6", deep: "#1e3a8a", rim: "#dbeafe" };
      if (node.shell === 2) return { base: "#8b5cf6", deep: "#3b0764", rim: "#ede9fe" };
      return { base: "#0ea5e9", deep: "#0c4a6e", rim: "#e0f2fe" };
    }

    // Shared holographic textures & base geometries
    const coreGlowTex = track(makeGlowTexture("rgba(224,242,254,0.95)", "rgba(56,189,248,0.48)"));
    const orbGlowTex = track(makeGlowTexture("rgba(255,255,255,0.98)", "rgba(125,211,252,0.52)"));
    const sphereGeo = track(new THREE.SphereGeometry(1, 36, 28));
    const nucGeo = track(new THREE.SphereGeometry(1, 24, 18));
    const gyroRingGeo = track(new THREE.TorusGeometry(0.285, 0.0085, 8, 48));
    const selRingGeo = track(new THREE.RingGeometry(0.34, 0.365, 48));
    const coreRingGeo = track(new THREE.TorusGeometry(0.92, 0.010, 8, 64));

    const worldRoot = new THREE.Group();
    scene.add(worldRoot);

    // 1. Subtle Holographic Base Emitter Reticle + Ambient Drifting Quantum Photons
    const chamberGroup = new THREE.Group();
    worldRoot.add(chamberGroup);
    const emitterMats = [];
    [1.45, 2.55, 3.85].forEach((rad, ri) => {
      const pts = [];
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rad, -3.55, Math.sin(a) * rad));
      }
      const g = track(new THREE.BufferGeometry().setFromPoints(pts));
      const m = track(
        new THREE.LineBasicMaterial({
          color: ri === 0 ? 0x38bdf8 : 0x1e40af,
          transparent: true,
          opacity: ri === 0 ? 0.24 : 0.13,
          blending: THREE.AdditiveBlending
        })
      );
      emitterMats.push({ mat: m, baseOp: ri === 0 ? 0.24 : 0.13 });
      chamberGroup.add(new THREE.LineLoop(g, m));
    });

    const coneGeo = track(new THREE.ConeGeometry(3.6, 5.2, 40, 1, true));
    const coneMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.028,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.position.y = -0.95;
    chamberGroup.add(coneMesh);

    const photonCount = 46;
    const photonPos = new Float32Array(photonCount * 3);
    const photonPhases = [];
    for (let i = 0; i < photonCount; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = 1.1 + ((i * 17) % 39) * 0.11;
      const py = (((i * 31) % 70) / 70 - 0.5) * 6.8;
      photonPos[i * 3] = Math.cos(ang) * rad;
      photonPos[i * 3 + 1] = py;
      photonPos[i * 3 + 2] = Math.sin(ang) * rad;
      photonPhases.push({ ang, rad, py, spd: 0.14 + (i % 5) * 0.04 });
    }
    const photonGeo = track(new THREE.BufferGeometry());
    photonGeo.setAttribute("position", new THREE.BufferAttribute(photonPos, 3));
    const photonMat = track(
      new THREE.PointsMaterial({
        map: orbGlowTex,
        color: 0x7dd3fc,
        size: 0.14,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    scene.add(new THREE.Points(photonGeo, photonMat));

    // 2. 3D Self-Rotating Holographic Nucleus (Protons + Neutrons + Geodesic Cage + Core Gyro)
    const nucleusGroup = new THREE.Group();
    worldRoot.add(nucleusGroup);

    const nucGlowSprite = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: coreGlowTex,
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      )
    );
    nucGlowSprite.scale.set(2.8, 2.8, 1);
    nucleusGroup.add(nucGlowSprite);

    const nucleonSpinRig = new THREE.Group();
    nucleonSpinRig.rotation.set(0.22, 0, 0.30);
    nucleusGroup.add(nucleonSpinRig);

    const protonMat = createHoloSphereMaterial({
      baseHex: "#0ea5e9",
      deepHex: "#062c49",
      rimHex: "#bae6fd",
      bands: 3.0,
      scanFreq: 68.0,
      fresnelPow: 2.1,
      specPow: 84.0,
      track
    });
    const neutronMat = createHoloSphereMaterial({
      baseHex: "#94a3b8",
      deepHex: "#1e293b",
      rimHex: "#f1f5f9",
      bands: 3.0,
      scanFreq: 68.0,
      fresnelPow: 2.4,
      specPow: 74.0,
      track
    });

    // Tightly packed 26-nucleon 3D spherical cluster
    const nucCoords = [
      [0.0, 0.0, 0.0, "p"],
      [0.32, 0.18, 0.16, "n"],
      [-0.31, 0.19, 0.15, "p"],
      [0.02, -0.34, 0.18, "n"],
      [0.24, -0.22, -0.26, "p"],
      [-0.26, -0.19, -0.24, "n"],
      [0.04, 0.35, -0.22, "p"],
      [0.44, -0.05, -0.06, "p"],
      [-0.44, 0.03, -0.04, "n"],
      [0.14, 0.16, 0.42, "p"],
      [-0.18, -0.15, 0.41, "n"],
      [0.16, -0.14, -0.43, "n"],
      [-0.14, 0.17, -0.42, "p"],
      [0.34, 0.33, -0.08, "n"],
      [-0.34, -0.31, 0.09, "p"],
      [0.35, -0.30, 0.12, "n"],
      [-0.32, 0.34, -0.08, "p"],
      [0.01, 0.46, 0.12, "n"],
      [-0.02, -0.46, -0.12, "p"],
      [0.48, 0.14, 0.16, "p"],
      [-0.47, -0.12, 0.18, "n"],
      [0.08, -0.28, 0.36, "p"],
      [-0.09, 0.29, 0.35, "n"],
      [0.26, 0.28, -0.31, "n"],
      [-0.27, -0.27, -0.30, "p"],
      [0.0, 0.0, -0.49, "n"]
    ];
    const nucleonMeshes = nucCoords.map(([nx, ny, nz, typ], idx) => {
      const m = new THREE.Mesh(nucGeo, typ === "p" ? protonMat : neutronMat);
      m.position.set(nx, ny, nz);
      m.scale.setScalar(typ === "p" ? 0.185 : 0.178);
      m.rotation.set(idx * 0.5, idx * 0.8, 0);
      nucleonSpinRig.add(m);
      return m;
    });

    const coreCageMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.19,
        blending: THREE.AdditiveBlending
      })
    );
    const coreCage = new THREE.Mesh(track(new THREE.IcosahedronGeometry(0.79, 1)), coreCageMat);
    nucleusGroup.add(coreCage);

    const coreGyroMat1 = track(
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending })
    );
    const coreGyroMat2 = track(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending })
    );
    const coreGyro1 = new THREE.Mesh(coreRingGeo, coreGyroMat1);
    coreGyro1.rotation.set(Math.PI / 2.8, 0.4, 0);
    const coreGyro2 = new THREE.Mesh(coreRingGeo, coreGyroMat2);
    coreGyro2.scale.setScalar(1.08);
    coreGyro2.rotation.set(-Math.PI / 3.1, -0.5, 0.3);
    nucleusGroup.add(coreGyro1, coreGyro2);

    const coreSelRing = new THREE.Mesh(
      track(new THREE.RingGeometry(0.98, 1.02, 56)),
      track(new THREE.MeshBasicMaterial({ color: 0xe0f2fe, side: THREE.DoubleSide, transparent: true, opacity: 0.65 }))
    );
    nucleusGroup.add(coreSelRing);

    // 3. Equatorial Shell Reference Rings + 3D Orbital Paths + Comet Trails + Self-Spinning Electrons
    const shellRadii = { 1: 1.96, 2: 3.12, 3: 4.28 };
    const shellRings = [1, 2, 3].map((shNum) => {
      const shMeta = shells.find((s) => s.n === shNum) || { color: "#60a5fa", era: "" };
      const rad = shellRadii[shNum];
      const segs = 96;
      const pts = [];
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 0.45) / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a0) * rad, Math.sin(a0) * rad, 0));
        pts.push(new THREE.Vector3(Math.cos(a1) * rad, Math.sin(a1) * rad, 0));
      }
      const g = track(new THREE.BufferGeometry().setFromPoints(pts));
      const m = track(
        new THREE.LineBasicMaterial({
          color: shMeta.color,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending
        })
      );
      const line = new THREE.LineSegments(g, m);
      worldRoot.add(line);
      return { shNum, shMeta, rad, line, mat: m };
    });

    const ORBIT_SEGS = 96;
    const TRAIL_SEGS = 28;
    const phases = {};
    const electronNodes = nodes.filter((n) => n.shell > 0);
    electronNodes.forEach((n) => {
      phases[n.id] = n.angle0 || 0;
    });

    const electronObjs = electronNodes.map((node, idx) => {
      const pal = holoPalette(node);
      const baseColor = new THREE.Color(pal.base);
      const spinDir = idx % 2 === 0 ? 1 : -1;

      // 3D Elliptical/Tilted Orbit Curve
      const orbitPosAttr = new THREE.BufferAttribute(new Float32Array(ORBIT_SEGS * 3), 3);
      const orbitGeo = track(new THREE.BufferGeometry());
      orbitGeo.setAttribute("position", orbitPosAttr);
      const orbitMat = track(
        new THREE.LineBasicMaterial({
          color: baseColor,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending
        })
      );
      const orbitLine = new THREE.LineLoop(orbitGeo, orbitMat);
      worldRoot.add(orbitLine);

      // Additive Fading 3D Comet Trail
      const trailPosAttr = new THREE.BufferAttribute(new Float32Array(TRAIL_SEGS * 3), 3);
      const trailColArr = new Float32Array(TRAIL_SEGS * 3);
      for (let t = 0; t < TRAIL_SEGS; t++) {
        const f = Math.pow(1 - t / (TRAIL_SEGS - 1), 1.7);
        trailColArr[t * 3] = baseColor.r * f;
        trailColArr[t * 3 + 1] = baseColor.g * f;
        trailColArr[t * 3 + 2] = baseColor.b * f;
      }
      const trailGeo = track(new THREE.BufferGeometry());
      trailGeo.setAttribute("position", trailPosAttr);
      trailGeo.setAttribute("color", new THREE.BufferAttribute(trailColArr, 3));
      const trailMat = track(
        new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending
        })
      );
      const trailLine = new THREE.Line(trailGeo, trailMat);
      worldRoot.add(trailLine);

      // Electron Holographic Self-Spin Assembly
      const group = new THREE.Group();
      worldRoot.add(group);

      const glowMat = track(
        new THREE.SpriteMaterial({
          map: orbGlowTex,
          color: baseColor,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      const glowSprite = new THREE.Sprite(glowMat);
      glowSprite.scale.set(0.95, 0.95, 1);
      group.add(glowSprite);

      // Tilted Spin Axis Rig (precesses + tilts spin needle & gyro ring)
      const spinRig = new THREE.Group();
      spinRig.rotation.set(0.24, idx * 0.7, spinDir * 0.44);
      group.add(spinRig);

      const sphereMat = createHoloSphereMaterial({
        baseHex: pal.base,
        deepHex: pal.deep,
        rimHex: pal.rim,
        bands: 4.0,
        scanFreq: 64.0,
        fresnelPow: 2.2,
        specPow: 88.0,
        track
      });
      const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
      sphereMesh.scale.setScalar(0.165);
      spinRig.add(sphereMesh);

      const gyroMat = track(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(pal.rim),
          transparent: true,
          opacity: 0.46,
          blending: THREE.AdditiveBlending
        })
      );
      const gyroRing = new THREE.Mesh(gyroRingGeo, gyroMat);
      gyroRing.rotation.x = Math.PI / 2;
      spinRig.add(gyroRing);

      // Phase marker bead on the equatorial gyro ring so axial rotation is crisp & unmistakable
      const beadMesh = new THREE.Mesh(
        nucGeo,
        track(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }))
      );
      beadMesh.scale.setScalar(0.028);
      beadMesh.position.set(0.285, 0, 0);
      gyroRing.add(beadMesh);

      // Fine holographic spin-axis polar needles (+Y / -Y of spinRig)
      const axisGeo = track(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -0.32, 0),
        new THREE.Vector3(0, -0.18, 0),
        new THREE.Vector3(0, 0.18, 0),
        new THREE.Vector3(0, 0.32, 0)
      ]));
      const axisMat = track(
        new THREE.LineBasicMaterial({
          color: new THREE.Color(pal.rim),
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending
        })
      );
      spinRig.add(new THREE.LineSegments(axisGeo, axisMat));

      const selRingMat = track(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(pal.rim),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.82
        })
      );
      const selRing = new THREE.Mesh(selRingGeo, selRingMat);
      selRing.visible = false;
      group.add(selRing);

      return {
        node,
        pal,
        baseColor,
        spinDir,
        orbitPosAttr,
        orbitGeo,
        orbitMat,
        orbitLine,
        trailPosAttr,
        trailGeo,
        trailMat,
        trailLine,
        group,
        spinRig,
        sphereMesh,
        sphereMat,
        gyroRing,
        gyroMat,
        axisMat,
        glowSprite,
        glowMat,
        selRing,
        selRingMat
      };
    });

    // 4. 3D Excitation Beam & Traveling Wave Packet from Nucleus to Selected Electron
    const beamPosAttr = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0]), 3);
    const beamGeo = track(new THREE.BufferGeometry());
    beamGeo.setAttribute("position", beamPosAttr);
    const beamMat = track(
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending
      })
    );
    const beamLine = new THREE.Line(beamGeo, beamMat);
    worldRoot.add(beamLine);

    const pulseOrbMat = track(
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 })
    );
    const pulseOrb = new THREE.Mesh(nucGeo, pulseOrbMat);
    pulseOrb.scale.setScalar(0.065);
    const pulseGlow = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: orbGlowTex,
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      )
    );
    pulseGlow.scale.set(0.55, 0.55, 1);
    pulseOrb.add(pulseGlow);
    worldRoot.add(pulseOrb);

    // 5. Orbital Geometry Helper + Camera Orbit State + Interactions
    let rotYaw = -0.28;
    let rotPitch = 0.40;
    let modeBlend = getState().orbMode === "shells" ? 1 : 0;
    let dragging = false;
    let dragMoved = false;
    let lastX = 0;
    let lastY = 0;
    let pointerX = -9999;
    let pointerY = -9999;
    let hoveredId = null;
    let pulseProgress = 0;
    let simClock = 0;
    let lastTs = performance.now();
    let rafId = null;
    let screenTargets = [];

    window.__triggerOrbPulse = () => {
      pulseProgress = 0.01;
    };

    function computeLocalOrbitPoint(node, theta, blend, outVec) {
      const r = shellRadii[node.shell];
      const lx = r * Math.cos(theta);
      const ly = r * Math.sin(theta);
      const tiltFactor = 1 - blend;
      const ix = (node.incX || 0) * tiltFactor;
      const iz = (node.incZ || 0) * tiltFactor;

      const y1 = ly * Math.cos(ix);
      const z1 = ly * Math.sin(ix);
      const x2 = lx * Math.cos(iz) - y1 * Math.sin(iz);
      const y2 = lx * Math.sin(iz) + y1 * Math.cos(iz);
      outVec.set(x2, y2 * (1 - 0.14 * tiltFactor), z1);
      return outVec;
    }

    let activePointerId = null;
    let downX = 0;
    let downY = 0;
    let lastOrbitBlend = -999;
    let isCanvasVisible = true;
    const labelWidthCache = new Map();

    function onPointerDown(e) {
      if (activePointerId !== null && activePointerId !== e.pointerId) return;
      const rect = webglCanvas.getBoundingClientRect();
      activePointerId = e.pointerId;
      dragging = true;
      dragMoved = false;
      downX = e.clientX - rect.left;
      downY = e.clientY - rect.top;
      lastX = downX;
      lastY = downY;
      try {
        webglCanvas.setPointerCapture?.(e.pointerId);
      } catch (_) {}
    }

    function onPointerMove(e) {
      const rect = webglCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      pointerX = mx;
      pointerY = my;

      if (dragging && (activePointerId === null || e.pointerId === activePointerId)) {
        const dx = mx - lastX;
        const dy = my - lastY;
        if (Math.hypot(mx - downX, my - downY) > 6) dragMoved = true;
        if (getState().orbMode === "3d") {
          rotYaw += dx * 0.0075;
          rotPitch = Math.max(-0.85, Math.min(0.95, rotPitch + dy * 0.0065));
        }
        lastX = mx;
        lastY = my;
      }
    }

    function onPointerUp(e) {
      if (!dragging) return;
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      try {
        webglCanvas.releasePointerCapture?.(e.pointerId);
      } catch (_) {}
      activePointerId = null;
      dragging = false;
      if (!dragMoved) {
        const rect = webglCanvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        let best = null;
        let bestDist = 34;
        for (const t of screenTargets) {
          const d = Math.hypot(mx - t.x, my - t.y);
          if (d < bestDist) {
            bestDist = d;
            best = t;
          }
        }
        if (best) {
          pulseProgress = 0.01;
          onSelectNode(best.id);
        }
      }
    }

    function onPointerCancel(e) {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      activePointerId = null;
      dragging = false;
      dragMoved = false;
    }

    function onPointerLeave() {
      if (dragging) return;
      pointerX = -9999;
      pointerY = -9999;
      hoveredId = null;
    }

    webglCanvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    webglCanvas.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("resize", syncSize);

    const tmpVec = new THREE.Vector3();
    const tmpWorld = new THREE.Vector3();
    const tmpRingVec = new THREE.Vector3();
    const projVec = new THREE.Vector3();

    function projectWorldToScreen(worldV) {
      projVec.copy(worldV).project(camera);
      return {
        x: (projVec.x * 0.5 + 0.5) * width,
        y: (-projVec.y * 0.5 + 0.5) * height,
        z: projVec.z
      };
    }

    function frame(now) {
      const dt = Math.max(0, Math.min(0.05, (now - lastTs) / 1000));
      lastTs = now;
      const stNow = getState();
      const ko = stNow.lang === "ko";
      const filterShell = stNow.orbFilterShell;

      const targetBlend = stNow.orbMode === "shells" ? 1 : 0;
      modeBlend += (targetBlend - modeBlend) * Math.min(1, dt * 7.5);
      const tiltFactor = 1 - modeBlend;

      hoveredId = null;
      let minHoverDist = 999;
      for (const t of screenTargets) {
        const d = Math.hypot(pointerX - t.x, pointerY - t.y);
        if (d < minHoverDist) minHoverDist = d;
        if (d < (t.id === "core" ? 34 : 26)) hoveredId = t.id;
      }
      webglCanvas.style.cursor = hoveredId ? "pointer" : dragging ? "grabbing" : "grab";

      const revScale = stNow.orbPaused ? 0 : minHoverDist < 42 ? 0.14 : 1.0;
      const spinScale = stNow.orbPaused ? 0.55 : 1.0;
      simClock += dt;

      // Rotate world group smoothly by user rotYaw/rotPitch (flattens in Timeline Rings mode)
      worldRoot.rotation.set(rotPitch * tiltFactor, rotYaw * tiltFactor, 0);
      worldRoot.updateMatrixWorld(true);

      // Update holographic chamber emitter & floating quantum photons
      emitterMats.forEach((em) => {
        em.mat.opacity = em.baseOp * tiltFactor;
      });
      coneMat.opacity = 0.028 * tiltFactor;
      const pAttr = photonGeo.attributes.position;
      for (let i = 0; i < photonCount; i++) {
        const ph = photonPhases[i];
        ph.ang += dt * ph.spd * (stNow.orbPaused ? 0.3 : 1.0);
        const bobY = ph.py + Math.sin(simClock * 0.9 + i) * 0.16;
        pAttr.setXYZ(i, Math.cos(ph.ang) * ph.rad, bobY, Math.sin(ph.ang) * ph.rad);
      }
      pAttr.needsUpdate = true;

      // Self-Rotate 3D Nucleus Cluster (nucleonSpinRig spins continuously on local Y axis!)
      const coreSelected = stNow.orbSelected === "core";
      const coreHovered = hoveredId === "core";
      const coreDimmed = filterShell !== "all" && filterShell !== "0";

      protonMat.uniforms.uTime.value = simClock;
      neutronMat.uniforms.uTime.value = simClock;
      protonMat.uniforms.uOpacity.value = coreDimmed ? 0.25 : 1.0;
      neutronMat.uniforms.uOpacity.value = coreDimmed ? 0.25 : 1.0;
      protonMat.uniforms.uSelected.value = coreSelected || coreHovered ? 1.0 : 0.0;
      neutronMat.uniforms.uSelected.value = coreSelected || coreHovered ? 1.0 : 0.0;

      nucleonSpinRig.rotation.y += dt * 0.92 * spinScale;
      nucleonMeshes.forEach((nm, i) => {
        nm.rotation.y += dt * (i % 2 === 0 ? 1.45 : -1.25) * spinScale;
      });
      coreCage.rotation.y -= dt * 0.48 * spinScale;
      coreCage.rotation.x += dt * 0.24 * spinScale;
      coreGyro1.rotation.z += dt * 0.85 * spinScale;
      coreGyro2.rotation.z -= dt * 0.70 * spinScale;
      coreCageMat.opacity = coreDimmed ? 0.05 : coreSelected ? 0.30 : 0.18;
      nucGlowSprite.material.opacity = (coreDimmed ? 0.22 : 0.72) + Math.sin(simClock * 2.2) * 0.08;
      coreSelRing.visible = coreSelected || coreHovered;
      if (coreSelRing.visible) {
        coreSelRing.quaternion.copy(worldRoot.quaternion).invert().multiply(camera.quaternion);
      }

      // Reference shell boundary rings
      shellRings.forEach((sr) => {
        const filteredOut = filterShell !== "all" && filterShell !== String(sr.shNum);
        sr.line.scale.set(1, 1 - 0.14 * tiltFactor, 1);
        sr.mat.opacity = filteredOut ? 0.04 : 0.14 + 0.24 * modeBlend;
      });

      if (pulseProgress > 0) {
        pulseProgress += dt * 1.45;
        if (pulseProgress > 1) pulseProgress = 0;
      }

      const rebuildOrbits = Math.abs(modeBlend - lastOrbitBlend) > 1e-4;
      if (rebuildOrbits) lastOrbitBlend = modeBlend;

      // Update Electrons (revolution + brisk 3D axial self-spin + gyro bead + trail)
      let selectedObj = null;
      const nextScreenTargets = [{ id: "core", x: width * 0.5, y: height * 0.5 }];

      electronObjs.forEach((eo) => {
        const { node } = eo;
        phases[node.id] = (phases[node.id] + node.speed * dt * revScale) % (Math.PI * 2);

        const isSelected = stNow.orbSelected === node.id;
        const isHovered = hoveredId === node.id;
        const shellDimmed = filterShell !== "all" && filterShell !== String(node.shell);
        if (isSelected) selectedObj = eo;

        // Recompute orbit loop geometry ONLY when modeBlend changes
        if (rebuildOrbits) {
          for (let i = 0; i < ORBIT_SEGS; i++) {
            const ang = (i / ORBIT_SEGS) * Math.PI * 2;
            computeLocalOrbitPoint(node, ang, modeBlend, tmpVec);
            eo.orbitPosAttr.setXYZ(i, tmpVec.x, tmpVec.y, tmpVec.z);
          }
          eo.orbitPosAttr.needsUpdate = true;
        }
        eo.orbitLine.visible = modeBlend < 0.96;
        eo.orbitMat.opacity = (1 - modeBlend) * (shellDimmed ? 0.04 : isSelected || isHovered ? 0.44 : 0.14);

        // Trail points behind current orbital angle
        const tailArc = 0.62;
        for (let s = 0; s < TRAIL_SEGS; s++) {
          const tang = phases[node.id] - (s / (TRAIL_SEGS - 1)) * tailArc;
          computeLocalOrbitPoint(node, tang, modeBlend, tmpVec);
          eo.trailPosAttr.setXYZ(s, tmpVec.x, tmpVec.y, tmpVec.z);
        }
        eo.trailPosAttr.needsUpdate = true;
        eo.trailLine.visible = !shellDimmed;
        eo.trailMat.opacity = isSelected ? 0.92 : 0.56;

        // Place electron in local 3D orbit space
        computeLocalOrbitPoint(node, phases[node.id], modeBlend, eo.group.position);

        // Brisk physical 3D axial self-spin + gyro precession
        const targetSc = isSelected ? 1.30 : isHovered ? 1.18 : 1.0;
        const curSc = eo.group.scale.x + (targetSc - eo.group.scale.x) * Math.min(1, dt * 10);
        eo.group.scale.setScalar(curSc);

        eo.sphereMesh.rotation.y += dt * eo.spinDir * 3.4 * spinScale;
        eo.gyroRing.rotation.z += dt * eo.spinDir * 3.8 * spinScale;
        eo.spinRig.rotation.y += dt * eo.spinDir * 0.55 * spinScale;

        eo.sphereMat.uniforms.uTime.value = simClock;
        eo.sphereMat.uniforms.uOpacity.value = shellDimmed ? 0.16 : 1.0;
        eo.sphereMat.uniforms.uSelected.value = isSelected || isHovered ? 1.0 : 0.0;
        eo.glowSprite.visible = !shellDimmed;
        eo.glowMat.opacity = isSelected || isHovered ? 0.92 : 0.64;
        eo.gyroMat.opacity = shellDimmed ? 0.08 : isSelected || isHovered ? 0.72 : 0.42;
        eo.axisMat.opacity = shellDimmed ? 0.08 : isSelected || isHovered ? 0.78 : 0.46;

        eo.selRing.visible = isSelected || isHovered;
        if (eo.selRing.visible) {
          eo.selRing.quaternion.copy(worldRoot.quaternion).invert().multiply(camera.quaternion);
        }

        // World coordinates -> exact screen coordinates for labels & picking
        tmpWorld.copy(eo.group.position).applyMatrix4(worldRoot.matrixWorld);
        const scr = projectWorldToScreen(tmpWorld);
        eo._screen = scr;
        eo._dimmed = shellDimmed;
        eo._active = isSelected || isHovered;
        nextScreenTargets.push({ id: node.id, x: scr.x, y: scr.y });
      });

      // Excitation Beam from Center to Selected Electron
      if (selectedObj) {
        beamLine.visible = true;
        pulseOrb.visible = true;
        const ep = selectedObj.group.position;
        beamPosAttr.setXYZ(0, 0, 0, 0);
        beamPosAttr.setXYZ(1, ep.x, ep.y, ep.z);
        beamPosAttr.needsUpdate = true;
        beamMat.color.copy(selectedObj.baseColor);
        pulseGlow.material.color.copy(selectedObj.baseColor);

        const waveT = pulseProgress > 0 ? pulseProgress : (simClock * 0.45) % 1;
        pulseOrb.position.set(ep.x * waveT, ep.y * waveT, ep.z * waveT);
      } else {
        beamLine.visible = false;
        pulseOrb.visible = false;
      }

      screenTargets = nextScreenTargets;
      renderer.render(scene, camera);

      // 6. Crisp 2D Canvas Overlay for Swiss Editorial Labels & Holo Reticle
      labelCtx.save();
      labelCtx.scale(dpr, dpr);
      labelCtx.clearRect(0, 0, width, height);

      // Corner optical instrument frame ticks + Holo status line
      labelCtx.strokeStyle = "rgba(56, 189, 248, 0.28)";
      labelCtx.lineWidth = 1;
      const m = 12;
      const tl = 10;
      labelCtx.beginPath();
      labelCtx.moveTo(m, m + tl);
      labelCtx.lineTo(m, m);
      labelCtx.lineTo(m + tl, m);
      labelCtx.moveTo(width - m - tl, m);
      labelCtx.lineTo(width - m, m);
      labelCtx.lineTo(width - m, m + tl);
      labelCtx.moveTo(m, height - m - tl);
      labelCtx.lineTo(m, height - m);
      labelCtx.lineTo(m + tl, height - m);
      labelCtx.moveTo(width - m - tl, height - m);
      labelCtx.lineTo(width - m, height - m);
      labelCtx.lineTo(width - m, height - m - tl);
      labelCtx.stroke();

      labelCtx.font = "600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
      labelCtx.fillStyle = "rgba(125, 211, 252, 0.74)";
      labelCtx.textAlign = "left";
      labelCtx.textBaseline = "top";
      labelCtx.fillText(
        stNow.orbPaused ? "HOLO-3D · AXIAL SPIN ACTIVE (ORBIT PAUSED)" : "HOLO-3D · QUANTUM AXIAL SPIN ACTIVE",
        28,
        14
      );

      // Era labels along shell rings
      shellRings.forEach((sr) => {
        if (filterShell !== "all" && filterShell !== String(sr.shNum)) return;
        tmpRingVec.set(0, sr.rad * (1 - 0.14 * tiltFactor), 0);
        tmpRingVec.applyMatrix4(worldRoot.matrixWorld);
        const pt = projectWorldToScreen(tmpRingVec);
        labelCtx.save();
        labelCtx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        labelCtx.fillStyle = sr.shMeta.color;
        labelCtx.globalAlpha = 0.42 + 0.42 * modeBlend;
        labelCtx.textAlign = "center";
        labelCtx.textBaseline = "bottom";
        labelCtx.fillText(sr.shMeta.era, pt.x, Math.max(26, pt.y - 4));
        labelCtx.restore();
      });

      // Nucleus tag directly below projected center
      const cxScreen = width * 0.5;
      const cyScreen = height * 0.5;
      labelCtx.save();
      labelCtx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      labelCtx.fillStyle = coreSelected || coreHovered ? "#f8fafc" : "rgba(203, 213, 225, 0.78)";
      labelCtx.textAlign = "center";
      labelCtx.textBaseline = "middle";
      labelCtx.fillText("DFT · 2014+", cxScreen, cyScreen + 36);
      labelCtx.restore();

      // Collect visible node labels & relax vertical overlaps
      const labelBoxes = [];
      electronObjs.forEach((eo) => {
        if (eo._dimmed) return;
        if (!(width >= 480 || eo._active || filterShell !== "all")) return;
        const scr = eo._screen;
        const dirX = scr.x >= cxScreen ? 1 : -1;
        const text = ko ? eo.node.shortKo : eo.node.shortEn;
        const fontStr = `${eo._active ? "600" : "500"} 11px 'Inter', 'Pretendard', sans-serif`;
        const cacheKey = `${eo._active ? 1 : 0}:${text}`;
        let tw = labelWidthCache.get(cacheKey);
        if (typeof tw !== "number") {
          labelCtx.font = fontStr;
          tw = labelCtx.measureText(text).width + 6;
          labelWidthCache.set(cacheKey, tw);
        }
        const th = 18;
        const radPx = eo._active ? 16 : 13;
        const lx = dirX > 0 ? scr.x + radPx : scr.x - radPx - tw;
        const ly = scr.y - th * 0.5;
        labelBoxes.push({
          pal: eo.pal,
          ax: scr.x,
          ay: scr.y,
          x: Math.max(10, Math.min(width - tw - 10, lx)),
          y: Math.max(24, Math.min(height - th - 14, ly)),
          w: tw,
          h: th,
          text,
          active: eo._active,
          alpha: Math.max(0.55, Math.min(1, 1.25 - scr.z * 0.4)),
          alignRight: dirX < 0
        });
      });

      const coreObstacles = [
        { x: cxScreen - 46, y: cyScreen + 24, w: 92, h: 24 },
        { x: cxScreen - 34, y: cyScreen - 34, w: 68, h: 58 }
      ];
      for (let iter = 0; iter < 6; iter++) {
        for (let i = 0; i < labelBoxes.length; i++) {
          const a = labelBoxes[i];
          for (const obs of coreObstacles) {
            const ox = Math.min(a.x + a.w, obs.x + obs.w) - Math.max(a.x, obs.x);
            const oy = Math.min(a.y + a.h + 3, obs.y + obs.h + 3) - Math.max(a.y, obs.y);
            if (ox > 0 && oy > 0) {
              a.y =
                a.y + a.h * 0.5 < obs.y + obs.h * 0.5
                  ? Math.max(24, obs.y - a.h - 4)
                  : Math.min(height - a.h - 14, obs.y + obs.h + 4);
            }
          }
          for (let j = i + 1; j < labelBoxes.length; j++) {
            const b = labelBoxes[j];
            const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
            const oy = Math.min(a.y + a.h + 4, b.y + b.h + 4) - Math.max(a.y, b.y);
            if (ox > 0 && oy > 0) {
              const push = oy * 0.54;
              if (a.y <= b.y) {
                a.y = Math.max(24, a.y - push);
                b.y = Math.min(height - b.h - 14, b.y + push);
              } else {
                a.y = Math.min(height - a.h - 14, a.y + push);
                b.y = Math.max(24, b.y - push);
              }
            }
          }
        }
      }

      labelBoxes
        .sort((a, b) => Number(a.active) - Number(b.active))
        .forEach((lb) => {
          labelCtx.save();
          const textX = lb.alignRight ? lb.x + lb.w - 2 : lb.x + 2;
          const midY = lb.y + lb.h * 0.5;
          if (lb.active) {
            const tickX = lb.alignRight ? lb.x + lb.w + 2 : lb.x - 2;
            labelCtx.beginPath();
            labelCtx.moveTo(lb.ax, lb.ay);
            labelCtx.lineTo(tickX, midY);
            labelCtx.strokeStyle = lb.pal.rim;
            labelCtx.globalAlpha = 0.78;
            labelCtx.lineWidth = 0.9;
            labelCtx.stroke();
          }
          labelCtx.globalAlpha = lb.active ? 1.0 : Math.max(0.45, Math.min(0.88, lb.alpha * 0.90));
          labelCtx.shadowColor = "rgba(4, 8, 17, 0.95)";
          labelCtx.shadowBlur = 7;
          labelCtx.font = `${lb.active ? "600" : "500"} 11px 'Inter', 'Pretendard', sans-serif`;
          labelCtx.fillStyle = lb.active ? "#ffffff" : "#cbd5e1";
          labelCtx.textAlign = lb.alignRight ? "right" : "left";
          labelCtx.textBaseline = "middle";
          labelCtx.fillText(lb.text, textX, midY);
          labelCtx.restore();
        });

      labelCtx.restore();
      rafId = 0;
      if (!document.hidden && isCanvasVisible) {
        rafId = requestAnimationFrame(frame);
      }
    }

    function resumeOrbitRaf() {
      if (!document.hidden && isCanvasVisible && rafId === 0) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    }

    function onVisibilityChange() {
      if (!document.hidden && isCanvasVisible) {
        resumeOrbitRaf();
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);

    let orbVisIo = null;
    if (typeof IntersectionObserver === "function") {
      orbVisIo = new IntersectionObserver(
        (entries) => {
          isCanvasVisible = Boolean(entries[0] && entries[0].isIntersecting);
          if (isCanvasVisible) resumeOrbitRaf();
          else if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
        },
        { threshold: 0.02 }
      );
      orbVisIo.observe(webglCanvas);
    }

    lastTs = performance.now();
    rafId = requestAnimationFrame(frame);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      if (resizeObs) resizeObs.disconnect();
      if (orbVisIo) orbVisIo.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      delete window.__triggerOrbPulse;
      webglCanvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      webglCanvas.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("resize", syncSize);
      disposables.forEach((d) => {
        if (d && typeof d.dispose === "function") d.dispose();
      });
      renderer.dispose();
      try {
        renderer.forceContextLoss?.();
      } catch (_) {}
    };
  };
})();
