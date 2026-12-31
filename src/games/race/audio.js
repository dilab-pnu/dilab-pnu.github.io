// Sound: the only owner of the race AudioContext and the BGM element.
// BGM: Juhani Junkala (SubspaceAudio), "5 Chiptunes (Action) · Level 1", CC0 1.0 — opengameart.org/content/5-chiptunes-action
const BGM_SRC = "assets/bgm_race.mp3";
const BGM_VOLUME = 0.36;

let audioCtx = null;
let bgmAudio = null;
let bgmPrimed = false;

/** isMuted() is read on every sound, so toggling needs no extra wiring for effects. */
export function createAudio(isMuted) {
  const cueTimers = new Set();
  const bgm = { wanted: false, volume: BGM_VOLUME, rate: 1 };
  let fadeRaf = null;

  // --- Effects ---

  function tone(freqFrom, freqTo, durationSec, type, volume) {
    if (isMuted() || document.hidden) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    if (!audioCtx) audioCtx = new Context();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, now);
    if (freqTo !== freqFrom) osc.frequency.exponentialRampToValueAtTime(freqTo, now + durationSec);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  function toneLater(delayMs, ...args) {
    const id = setTimeout(() => {
      cueTimers.delete(id);
      tone(...args);
    }, delayMs);
    cueTimers.add(id);
  }

  const cues = {
    countdown: () => tone(520, 520, 0.1, "triangle", 0.055),
    boost: () => tone(620, 980, 0.18, "triangle", 0.065),
    superTurbo: () => {
      cues.boost();
      tone(880, 1180, 0.12, "triangle", 0.05);
    },
    pickUp: () => tone(360, 660, 0.1, "sine", 0.055),
    throwItem: () => tone(520, 210, 0.15, "triangle", 0.055),
    spin: () => tone(210, 110, 0.18, "sawtooth", 0.055),
    chime: () => {
      tone(523, 659, 0.1, "sine", 0.05);
      toneLater(85, 659, 784, 0.15, "sine", 0.05);
    },
    fanfare: () => {
      tone(523, 659, 0.12, "sine", 0.06);
      toneLater(110, 784, 1046, 0.22, "sine", 0.065);
    },
    wallBump: () => tone(185, 110, 0.09, "triangle", 0.055),
    kartBump: () => tone(240, 125, 0.1, "triangle", 0.06),
    overtake: () => tone(660, 880, 0.08, "triangle", 0.04),
    ready: () => tone(660, 880, 0.09, "triangle", 0.05),
    unready: () => tone(380, 280, 0.09, "triangle", 0.05),
    nameSaved: () => tone(620, 820, 0.07, "triangle", 0.04),
    drawCount: () => tone(520, 520, 0.12, "triangle", 0.08),
    drawGo: () => tone(880, 880, 0.24, "triangle", 0.11),
    drawBoost: () => tone(760, 760, 0.14, "sawtooth", 0.05),
    drawTrip: () => tone(170, 170, 0.16, "square", 0.06),
    drawFinish: () => tone(988, 988, 0.25, "triangle", 0.1)
  };

  // --- BGM ---

  function bgmElement() {
    if (!bgmAudio) {
      bgmAudio = new Audio(BGM_SRC);
      bgmAudio.loop = true;
      bgmAudio.preload = "none";
    }
    return bgmAudio;
  }

  function cancelFade() {
    if (fadeRaf !== null) cancelAnimationFrame(fadeRaf);
    fadeRaf = null;
  }

  function rewindBgm() {
    if (!bgmAudio) return;
    bgmAudio.pause();
    bgmAudio.currentTime = 0;
  }

  function playBgm() {
    cancelFade();
    if (!bgm.wanted || isMuted() || document.hidden) return;
    const el = bgmElement();
    el.volume = bgm.volume;
    el.playbackRate = bgm.rate;
    // Autoplay may be refused until the next gesture; the game goes on without music
    el.play().catch(() => {});
  }

  function startBgm(volume) {
    Object.assign(bgm, { wanted: true, volume, rate: 1 });
    if (bgmAudio) bgmAudio.currentTime = 0;
    playBgm();
  }

  function tuneBgm({ volume = bgm.volume, rate = bgm.rate }) {
    Object.assign(bgm, { volume, rate });
    if (!bgmAudio || !bgm.wanted) return;
    bgmAudio.volume = volume;
    bgmAudio.playbackRate = rate;
  }

  function stopBgm(fadeMs = 0) {
    bgm.wanted = false;
    cancelFade();
    if (!bgmAudio || fadeMs <= 0 || bgmAudio.paused || document.hidden) {
      rewindBgm();
      return;
    }
    const startVolume = bgmAudio.volume;
    const startMs = performance.now();
    const step = (nowMs) => {
      const left = 1 - Math.max(0, nowMs - startMs) / fadeMs;
      if (left <= 0) {
        fadeRaf = null;
        rewindBgm();
        return;
      }
      bgmAudio.volume = Math.min(1, startVolume * left);
      fadeRaf = requestAnimationFrame(step);
    };
    fadeRaf = requestAnimationFrame(step);
  }

  /**
   * iOS Safari only allows a later programmatic play() (an online start arrives over WebSocket) after the
   * element has played once inside a gesture, so READY clicks play it silently.
   */
  function primeBgm() {
    if (bgmPrimed || bgm.wanted || isMuted()) return;
    const el = bgmElement();
    if (!el.paused) return;
    bgmPrimed = true;
    el.muted = true;
    el.play().then(
      () => {
        if (!bgm.wanted) {
          el.pause();
          el.currentTime = 0;
        }
        el.muted = false;
      },
      () => {
        el.muted = false;
        bgmPrimed = false;
      }
    );
  }

  function pauseAll() {
    const fading = fadeRaf !== null;
    cancelFade();
    if (fading) rewindBgm();
    else if (bgmAudio) bgmAudio.pause();
    if (audioCtx && audioCtx.state === "running") audioCtx.suspend().catch(() => {});
  }

  function resumeAll() {
    if (audioCtx && audioCtx.state === "suspended" && !isMuted()) audioCtx.resume().catch(() => {});
    playBgm();
  }

  function dispose() {
    cueTimers.forEach(clearTimeout);
    cueTimers.clear();
    bgm.wanted = false;
    cancelFade();
    if (bgmAudio) {
      bgmAudio.pause();
      // Dropping the source and reloading makes the browser release the decoder and network buffer
      bgmAudio.removeAttribute("src");
      bgmAudio.load();
      bgmAudio = null;
    }
    bgmPrimed = false;
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  }

  return {
    play: (cue) => cues[cue](),
    startBgm,
    tuneBgm,
    stopBgm,
    primeBgm,
    pauseAll,
    resumeAll,
    dispose
  };
}
