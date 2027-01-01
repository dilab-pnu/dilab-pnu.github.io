// Research Chronicle Orbit: a softly lit matte 3D model of papers led by lab members.
// Core sphere = the PI's own papers, rings = years, beads = papers. Loaded on demand by the Research route.
(function () {
  const RING_RADIUS = [0, 2.15, 3.45, 4.75];
  const RING_TILT = [[0, 0], [0.1, -0.07], [-0.06, 0.09], [0.05, 0.05]];
  const BEAD_COLOR = { 1: "#8595a8", 2: "#4a8f91", 3: "#3b73ab" };
  const BEAD_RADIUS = 0.27;

  // opts: { stage, nodes: [{ id, shell, label }], getState, onSelect(id) } -> { wake, face(id), dispose }
  window.initDILabOrbit3D = function (opts) {
    const THREE = window.THREE;
    const { stage, nodes, getState, onSelect } = opts;
    // three.min.js is shared with the games, so convert colours here instead of changing the global ColorManagement mode.
    const col = (hex) => new THREE.Color(hex).convertSRGBToLinear();
    const disposables = [];
    const keep = (x) => {
      disposables.push(x);
      return x;
    };

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.domElement.setAttribute("aria-hidden", "true");
    stage.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);

    // Studio: a dim room with two large softboxes, baked once into an environment map.
    const room = new THREE.Scene();
    room.background = new THREE.Color(0.36, 0.385, 0.41);
    const addSoftbox = (x, y, z, w, h, intensity, hex) => {
      const mesh = new THREE.Mesh(
        keep(new THREE.PlaneGeometry(w, h)),
        keep(new THREE.MeshBasicMaterial({ color: col(hex).multiplyScalar(intensity), side: THREE.DoubleSide }))
      );
      mesh.position.set(x, y, z);
      mesh.lookAt(0, 0, 0);
      room.add(mesh);
    };
    addSoftbox(-6, 8, 4, 9, 7, 4.2, "#fff6ea");
    addSoftbox(8, 4, 2, 4, 8, 1.7, "#dfeaf2");
    addSoftbox(0, -7, 0, 16, 16, 0.35, "#cdd5da");
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = keep(pmrem.fromScene(room, 0.035));
    pmrem.dispose();
    scene.environment = envTarget.texture;

    const key = new THREE.DirectionalLight(col("#fff3e2"), 1.75);
    key.position.set(-5.5, 10, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 11;
    key.shadow.blurSamples = 20;
    key.shadow.bias = -0.0004;
    Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 26 });
    scene.add(key);

    const floor = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(40, 40)),
      keep(new THREE.ShadowMaterial({ color: col("#33424e"), opacity: 0.34 }))
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.5;
    floor.receiveShadow = true;
    scene.add(floor);

    const world = new THREE.Group();
    scene.add(world);

    // Core: matte porcelain with warm light seeping out from the inside.
    const glow = { value: 0.72 };
    const coreMat = keep(new THREE.MeshStandardMaterial({ color: col("#c9ccca"), roughness: 0.7, metalness: 0, envMapIntensity: 0.62 }));
    coreMat.onBeforeCompile = (shader) => {
      shader.uniforms.uGlow = glow;
      shader.fragmentShader =
        "uniform float uGlow;\n" +
        shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\nfloat facing = pow(clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.2);\ntotalEmissiveRadiance += uGlow * facing * vec3(1.0, 0.60, 0.26);"
        );
    };
    const core = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 96, 64)), coreMat);
    core.castShadow = core.receiveShadow = true;
    core.userData = { id: nodes.find((n) => n.shell === 0).id, shell: 0, scale: 1 };
    world.add(core);
    world.add(new THREE.PointLight(col("#ffc27a"), 7, 5, 2));

    const beads = [core];
    const ringMats = [];
    const beadGeo = keep(new THREE.SphereGeometry(BEAD_RADIUS, 48, 32));
    for (let s = 1; s <= 3; s++) {
      const ring = new THREE.Group();
      ring.rotation.set(RING_TILT[s][0], 0, RING_TILT[s][1]);
      world.add(ring);
      ringMats[s] = keep(new THREE.MeshStandardMaterial({ color: col("#b4bbc0"), metalness: 0.9, roughness: 0.36, transparent: true }));
      const torus = new THREE.Mesh(keep(new THREE.TorusGeometry(RING_RADIUS[s], 0.034, 24, 280)), ringMats[s]);
      torus.rotation.x = Math.PI / 2;
      torus.castShadow = torus.receiveShadow = true;
      ring.add(torus);
      const papers = nodes.filter((n) => n.shell === s);
      papers.forEach((n, i) => {
        const mat = keep(
          new THREE.MeshStandardMaterial({
            color: col(BEAD_COLOR[s]),
            roughness: 0.68,
            metalness: 0,
            envMapIntensity: 0.8,
            emissive: col(BEAD_COLOR[s]),
            emissiveIntensity: 0,
            transparent: true
          })
        );
        const bead = new THREE.Mesh(beadGeo, mat);
        const angle = (i / papers.length) * Math.PI * 2 + s * 1.1;
        bead.position.set(Math.cos(angle) * RING_RADIUS[s], 0, Math.sin(angle) * RING_RADIUS[s]);
        bead.castShadow = bead.receiveShadow = true;
        bead.userData = { id: n.id, shell: s, scale: 1 };
        ring.add(bead);
        beads.push(bead);
      });
    }

    const labels = {};
    beads.forEach((b) => {
      const el = document.createElement("div");
      el.className = "orbit-label";
      el.setAttribute("aria-hidden", "true");
      el.textContent = nodes.find((n) => n.id === b.userData.id).label;
      stage.append(el);
      labels[b.userData.id] = { el, on: false, w: 0, h: 0 };
    });

    const v = new THREE.Vector3();
    let W = 1;
    let H = 1;
    let narrow = false;
    let yaw = 0.4;
    let pitch = 0.47;
    let spin = 0;
    let target = null;
    let drag = null;
    let raf = 0;
    let last = 0;
    let idle = 0;
    let visible = true;
    let disposed = false;

    const inFilter = (b) => {
      const f = getState().orbFilterShell;
      return f === "all" || String(b.userData.shell) === f;
    };

    function wake() {
      idle = 0;
      if (!raf && visible && !disposed && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }

    function resize() {
      W = stage.clientWidth || 1;
      H = stage.clientHeight || 1;
      narrow = W < 560;
      renderer.setSize(W, H, false);
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
      Object.values(labels).forEach((l) => {
        l.w = 0;
      });
      wake();
    }

    // Selected label first, then nearest; a label that would collide is moved below its bead or hidden.
    function placeLabels(selected) {
      const used = [];
      const px = H / 2 / Math.tan((camera.fov * Math.PI) / 360);
      const spots = beads.map((b) => {
        b.getWorldPosition(v);
        const z = v.distanceTo(camera.position);
        v.project(camera);
        const r = ((b === core ? 1 : BEAD_RADIUS * b.userData.scale) * px) / z;
        return { b, z, r, x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H };
      });
      const order = spots.slice().sort((p, q) => (q.b.userData.id === selected) - (p.b.userData.id === selected) || p.z - q.z);
      order.forEach((o) => {
        const l = labels[o.b.userData.id];
        const on = o.b.userData.id === selected;
        if (l.on !== on) {
          l.on = on;
          l.el.classList.toggle("on", on);
          l.w = 0;
        }
        if (!l.w) {
          l.w = l.el.offsetWidth;
          l.h = l.el.offsetHeight;
        }
        const x = Math.max(8, Math.min(W - l.w - 8, o.x - l.w / 2));
        let y = 0;
        let box = null;
        let free = false;
        const tries = o.b === core ? [o.y + 6] : [o.y - o.r - l.h - 5, o.y + o.r + 5];
        for (const ty of tries) {
          y = Math.max(6, Math.min(H - l.h - 6, ty));
          box = [x - 5, y - 2, x + l.w + 5, y + l.h + 2];
          free =
            !used.some((u) => box[0] < u[2] && box[2] > u[0] && box[1] < u[3] && box[3] > u[1]) &&
            !spots.some(
              (q) =>
                q.b !== o.b &&
                Math.hypot(Math.max(box[0] - q.x, 0, q.x - box[2]), Math.max(box[1] - q.y, 0, q.y - box[3])) < q.r * 0.8
            );
          if (free) break;
        }
        const show = on || (!narrow && inFilter(o.b) && free);
        l.el.style.transform = `translate(${x}px,${y}px)`;
        l.el.style.opacity = show ? "1" : "0";
        if (show) used.push(box);
      });
    }

    function frame(t) {
      raf = 0;
      if (disposed) return;
      const dt = Math.max(0, Math.min(0.05, (t - last) / 1000));
      last = t;
      const st = getState();
      if (target !== null) {
        const d = target - yaw;
        yaw += d * (1 - Math.exp(-dt * 4));
        if (Math.abs(d) < 0.004) target = null;
      } else if (!drag) {
        yaw += spin * dt;
        spin *= Math.exp(-dt * 2.6);
        if (!st.orbPaused) yaw += 0.045 * dt;
      }
      world.rotation.y = yaw;
      const fit = (6 / Math.tan((camera.fov * Math.PI) / 360) / Math.min(camera.aspect, 1.25)) * 0.98;
      const dist = Math.max(18.5, fit);
      camera.position.set(0, Math.sin(pitch) * dist, Math.cos(pitch) * dist);
      camera.lookAt(0, -0.35, 0);

      const ease = 1 - Math.exp(-dt * 7);
      const f = st.orbFilterShell;
      beads.forEach((b) => {
        const u = b.userData;
        const on = u.id === st.orbSelected;
        const lit = on || inFilter(b);
        if (b === core) {
          glow.value += ((on ? 1.15 : 0.72) - glow.value) * ease;
          return;
        }
        u.scale += ((on ? 1.38 : 1) - u.scale) * ease;
        b.scale.setScalar(u.scale);
        b.material.emissiveIntensity += ((on ? 0.42 : 0) - b.material.emissiveIntensity) * ease;
        b.material.opacity += ((lit ? 1 : 0.22) - b.material.opacity) * ease;
        b.castShadow = lit;
      });
      for (let s = 1; s <= 3; s++) {
        ringMats[s].opacity += ((f === "all" || f === String(s) ? 1 : 0.25) - ringMats[s].opacity) * ease;
      }
      renderer.render(scene, camera);
      placeLabels(st.orbSelected);

      // Paused and settled: stop drawing until something changes.
      idle = st.orbPaused && !drag && target === null && Math.abs(spin) < 0.002 ? idle + dt : 0;
      if (visible && !document.hidden && idle < 1.5) raf = requestAnimationFrame(frame);
    }

    function face(id) {
      const b = beads.find((x) => x.userData.id === id);
      if (b && b !== core) {
        b.getWorldPosition(v);
        let d = (0.35 - Math.atan2(v.x, v.z)) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        spin = 0;
        target = yaw + d;
      }
      wake();
    }

    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    function hitTest(e) {
      const r = stage.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      ptr.set((mx / W) * 2 - 1, 1 - (my / H) * 2);
      ray.setFromCamera(ptr, camera);
      const hit = ray.intersectObjects(beads, false)[0];
      if (hit) return hit.object.userData.id;
      let best = null;
      let bestD = e.pointerType === "touch" ? 30 : 20;
      beads.forEach((b) => {
        if (b === core) return;
        b.getWorldPosition(v).project(camera);
        const d = Math.hypot(((v.x + 1) / 2) * W - mx, ((1 - v.y) / 2) * H - my);
        if (d < bestD) {
          bestD = d;
          best = b.userData.id;
        }
      });
      return best;
    }
    function onDown(e) {
      if (e.button > 0 || e.target.closest("button")) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t: performance.now() };
      spin = 0;
      target = null;
      stage.classList.add("dragging");
      stage.setPointerCapture(e.pointerId);
      wake();
    }
    function onMove(e) {
      if (!drag) {
        if (e.pointerType === "mouse") stage.style.cursor = hitTest(e) ? "pointer" : "";
        return;
      }
      if (e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      const now = performance.now();
      drag.moved += Math.abs(dx) + Math.abs(dy);
      yaw += dx * 0.006;
      if (e.pointerType === "mouse") pitch = Math.max(0.2, Math.min(1.1, pitch + dy * 0.003));
      spin = Math.max(-3, Math.min(3, (dx * 0.006) / Math.max(0.008, (now - drag.t) / 1000)));
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.t = now;
    }
    function onUp(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const tap = drag.moved < 8 && e.type === "pointerup";
      if (tap || performance.now() - drag.t > 90) spin = 0;
      drag = null;
      stage.classList.remove("dragging");
      stage.style.cursor = "";
      if (tap) {
        const id = hitTest(e);
        if (id) onSelect(id);
      }
      wake();
    }
    stage.addEventListener("pointerdown", onDown);
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerup", onUp);
    stage.addEventListener("pointercancel", onUp);
    document.addEventListener("visibilitychange", wake);

    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    const io = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) wake();
    });
    io.observe(stage);
    resize();

    return {
      wake,
      face,
      dispose() {
        if (disposed) return;
        disposed = true;
        if (raf) cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        document.removeEventListener("visibilitychange", wake);
        stage.removeEventListener("pointerdown", onDown);
        stage.removeEventListener("pointermove", onMove);
        stage.removeEventListener("pointerup", onUp);
        stage.removeEventListener("pointercancel", onUp);
        if (key.shadow.map) key.shadow.map.dispose();
        disposables.forEach((d) => d.dispose());
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
        Object.values(labels).forEach((l) => l.el.remove());
      }
    };
  };
})();
