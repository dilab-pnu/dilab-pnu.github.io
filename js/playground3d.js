// Realistic PBR + Blender-Baked GI + Smooth Organic 3D Playground for Data Intelligence Lab (Room 101 @ PNU)
// Combines Cycles-baked Global Illumination floor lightmap, PMREM studio reflections, soft directional shadows,
// beveled ergonomic furniture, and smooth capsule/ovoid 3D characters at 60 FPS.

(function () {

  window.initDILabPlayground3D = function initDILabPlayground3D(opts) {
    const { canvas, getState, stations, npcs, onSelectStation, onExploreZone } = opts;
    if (!canvas || typeof THREE === "undefined") return () => {};

    const isTouchDevice =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 900px), (pointer: coarse)").matches;

    // Zero-byte procedural Web Audio synthesizer for game-feel sound effects
    const SoundFX = (() => {
      let ctx = null;
      let disposed = false;
      const pendingTimers = new Set();
      function getCtx() {
        if (disposed || getState().pgMuted) return null;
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
      function later(fn, ms) {
        if (disposed) return;
        const id = setTimeout(() => {
          pendingTimers.delete(id);
          if (!disposed) fn();
        }, ms);
        pendingTimers.add(id);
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
          later(() => tone(392, 523, 0.16, "sine", 0.05), 110);
        },
        pickUp: () => tone(360, 680, 0.11, "sine", 0.06),
        throwWhoosh: () => tone(520, 210, 0.16, "triangle", 0.06),
        whistle: () => {
          tone(780, 1040, 0.11, "sine", 0.06);
          later(() => tone(980, 1320, 0.14, "sine", 0.055), 95);
        },
        discover: () => {
          tone(523, 659, 0.11, "sine", 0.055);
          later(() => tone(659, 784, 0.16, "sine", 0.055), 90);
        },
        wakePrompt: () => tone(330, 440, 0.18, "triangle", 0.05),
        wakeSuccess: () => {
          tone(392, 523, 0.18, "sine", 0.06);
          later(() => tone(523, 784, 0.28, "sine", 0.06), 120);
        },
        dispose: () => {
          disposed = true;
          pendingTimers.forEach(clearTimeout);
          pendingTimers.clear();
          if (ctx) {
            try {
              ctx.close().catch(() => {});
            } catch (_) {}
            ctx = null;
          }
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
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.35 : 1.75));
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


    const {
      addFloorShadow,
      formatNpcLabel,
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
      whistleRingMat
    } = window.DILabMetaLabObjects.buildLabWorld({
      THREE,
      scene,
      track,
      loadImgTex,
      getState,
      stations,
      npcs,
      assetVer: "orb72",
      ROOM_W,
      ROOM_D,
      WALL_H,
      PARTITION_Z,
      gxToX,
      gyToZ
    });

    let lastLang = getState().lang;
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

    // Terminal Sync Sequence
    const matrixOverlay = document.getElementById("pg-matrix-overlay");
    const matrixLogEl = document.getElementById("pg-matrix-log");
    const fpCrosshairEl = document.getElementById("pg-fp-crosshair");
    const fpToggleBtn = document.getElementById("pg-fp-toggle");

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

    let activePointerId = null;
    const pendingHover = { x: 0, y: 0, dirty: false };

    function runCoalescedHoverRaycast() {
      if (!pendingHover.dirty || dragging) return;
      pendingHover.dirty = false;
      const rect = canvas.getBoundingClientRect();
      const promptEl = document.getElementById("pg-interact-prompt");
      if (
        pendingHover.x >= rect.left &&
        pendingHover.x <= rect.right &&
        pendingHover.y >= rect.top &&
        pendingHover.y <= rect.bottom
      ) {
        updateNdc(pendingHover.x, pendingHover.y);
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
    }

    function onPointerDown(e) {
      if (e.button === 2) return;
      if (activePointerId !== null && activePointerId !== e.pointerId) return;
      activePointerId = e.pointerId;
      dragging = true;
      dragDist = 0;
      lastMX = e.clientX;
      lastMY = e.clientY;
      pointerDownNpc = null;
      pointerDownAlum = null;
      cursorDraggingNpc = false;

      try {
        canvas.setPointerCapture?.(e.pointerId);
      } catch (_) {}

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
        pendingHover.x = e.clientX;
        pendingHover.y = e.clientY;
        pendingHover.dirty = true;
        return;
      }
      if (activePointerId !== null && e.pointerId !== activePointerId) return;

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

    function onPointerCancel(e) {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      activePointerId = null;
      dragging = false;
      if (cursorDraggingNpc && pointerDownNpc) {
        pointerDownNpc.mode = "idle";
        pikminAimRing.visible = false;
      }
      cursorDraggingNpc = false;
      pointerDownNpc = null;
      pointerDownAlum = null;
      canvas.style.cursor = "grab";
    }

    function onWindowBlur() {
      keysDown.clear();
      dpadHold.x = 0;
      dpadHold.y = 0;
      dragging = false;
      activePointerId = null;
    }

    function onPointerUp(e) {
      if (!dragging) return;
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      try {
        canvas.releasePointerCapture?.(e.pointerId);
      } catch (_) {}
      activePointerId = null;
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
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const ae = document.activeElement;
      if (ae && ["INPUT", "SELECT", "TEXTAREA"].includes(ae.tagName)) return;
      const onInteractiveControl = Boolean(ae && ["BUTTON", "A"].includes(ae.tagName));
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
        if (onInteractiveControl) return;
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
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("blur", onWindowBlur);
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

    let minimapGrad = null;
    let minimapGradSize = 0;
    let lastShadowX = -9999;
    let lastShadowZ = -9999;
    let lastRackJobsLen = -1;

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

      // Cache radial radar dial gradient unless size changes
      if (!minimapGrad || minimapGradSize !== w) {
        minimapGradSize = w;
        minimapGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
        minimapGrad.addColorStop(0, "rgba(15, 23, 42, 0.90)");
        minimapGrad.addColorStop(1, "rgba(5, 10, 20, 0.96)");
      }
      ctx.fillStyle = minimapGrad;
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

      runCoalescedHoverRaycast();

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

      // Dynamic shadow frustum following active focus (update only when focus shifts)
      const shadowRefX = camMode === "aerial" ? overviewFocus.x : pPos.x;
      const shadowRefZ = camMode === "aerial" ? overviewFocus.z : pPos.z;
      if (Math.hypot(shadowRefX - lastShadowX, shadowRefZ - lastShadowZ) > 0.05) {
        lastShadowX = shadowRefX;
        lastShadowZ = shadowRefZ;
        sunLight.target.position.set(shadowRefX, 0, shadowRefZ);
        sunLight.position.set(shadowRefX - 10, 22, shadowRefZ + 10);
        sunLight.target.updateMatrixWorld();
      }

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

      const curJobsLen = (st.pgSlurmJobs && st.pgSlurmJobs.length) || 0;
      const camDistToHpc = Math.hypot(camera.position.x + 6.12, camera.position.z + 10.0);
      const rackVisible = (!firstPersonMode || labDoorOpen) && camDistToHpc < 24.0;
      if (stationRings._drawRackSkin && ((rackVisible && now - rackTick > 150) || curJobsLen !== lastRackJobsLen)) {
        rackTick = now;
        lastRackJobsLen = curJobsLen;
        stationRings._drawRackSkin(tSec * (0.6 + curJobsLen * 0.25));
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
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("blur", onWindowBlur);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      delete window.__pgTeleport3D;
      delete window.__pgTalkToPI;
      delete window.__pgCycleCam;
      delete window.__pgNotifyJobSubmit;
      SoundFX.dispose();
      if (sunLight.shadow && typeof sunLight.shadow.dispose === "function") {
        sunLight.shadow.dispose();
      } else if (sunLight.shadow && sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
      }
      if (envRT) envRT.dispose();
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
