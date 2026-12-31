// DI Lab @ PNU — Public SPA Router & Modular Bootstrap (pure Native ESM).

import {
  ASSET_VER,
  OFFICIAL_LOGO_SVG,
  OFFICIAL_LOGO_DARK_BG_SVG,
  getSiteConfig,
  getLabData,
  state,
  runtime,
  dom
} from "./state.js";
import {
  loadedStyles,
  loadScriptOnce,
  loadStyleOnce,
  getRouteStyles,
  escapeHtml,
  resolveAsset,
  activateInlineVideos,
  initScrollReveals,
  openLightbox,
  stepLightbox,
  closeLightbox,
  fetchGameLikes,
  toggleGameLike,
  fetchOpenAlexMetrics,
  hasMembersHubBottomNav,
  mountDILabUtil
} from "./util.js";
import { mountDILabAuth } from "./auth.js";
import { mountVisitorLogsGlobal } from "./visitor-logs.js";
import { syncShellTranslations, syncSiteChromeFromData } from "./i18n.js";
import { openMemberDossier, closeMemberDossier } from "./dossier.js";
import {
  renderHome,
  initOrbitalChronicleCanvas,
  initHeroInteractiveShowcase
} from "./routes/home.js";
import { renderMembers } from "./routes/members.js";
import { renderResearch } from "./routes/research.js";
import { renderPublications, buildPubResultsHtml } from "./routes/publications.js";
import { renderSoftware } from "./routes/software.js";
import { renderNews } from "./routes/news.js";
import { renderPhoto, getPhotoSlides } from "./routes/photo.js";
import { renderLocation, mountLocationMap } from "./routes/location.js";
import {
  getPlaygroundGames,
  buildActivePlaygroundNpcs,
  renderPlayground,
  syncPlaygroundHudTranslations,
  ensureYHIHEngineLoaded,
  initPlaygroundCanvas,
  leavePlaygroundGame
} from "./routes/playground.js";

export function bindDynamicEvents() {
  // Member dossier clicks (PI card + Student cards)
  const membersEditShortcutBtn = document.getElementById("members-edit-shortcut-btn");
  if (membersEditShortcutBtn) {
    membersEditShortcutBtn.addEventListener("click", () => {
      window.__dilabAdminInitialTab = "members";
      window.location.hash = "#admin";
    });
  }
  document.querySelectorAll("[data-member-id]").forEach((card) => {
    const mId = card.getAttribute("data-member-id");
    card.addEventListener("click", () => openMemberDossier(mId));
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMemberDossier(mId);
      }
    });
  });

  // Cover cards, Hero quad tiles, and Research figures (multi-image/video gallery enabled)
  const coverEls = Array.from(document.querySelectorAll("[data-cover-img]"));
  const coverGallery = coverEls.map((el) => ({
    src: el.getAttribute("data-cover-img"),
    video: el.getAttribute("data-cover-video") || "",
    title: el.getAttribute("data-cover-title") || "",
    date: ""
  }));
  coverEls.forEach((el, idx) => {
    const openItem = () => {
      const curSrc = el.getAttribute("data-cover-img");
      const curVideo = el.getAttribute("data-cover-video") || "";
      const curTitle = el.getAttribute("data-cover-title") || "";
      coverGallery[idx] = { src: curSrc, video: curVideo, title: curTitle, date: "" };
      openLightbox(curSrc, curTitle, "", coverGallery, idx);
    };
    el.addEventListener("click", openItem);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openItem();
      }
    });
  });

  // News thumbnails (multi-image gallery enabled)
  const newsImgEls = Array.from(document.querySelectorAll(".news-thumbs img"));
  const newsGallery = newsImgEls.map((img) => ({
    src: img.src,
    title: img.getAttribute("data-lb-title") || "",
    date: img.getAttribute("data-lb-date") || ""
  }));
  newsImgEls.forEach((img, idx) => {
    const openNewsImg = () => {
      openLightbox(
        img.src,
        img.getAttribute("data-lb-title"),
        img.getAttribute("data-lb-date"),
        newsGallery,
        idx
      );
    };
    img.addEventListener("click", openNewsImg);
    img.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openNewsImg();
      }
    });
  });

  // Photo gallery cards (in-card slide navigation + full-event Lightbox gallery)
  document.querySelectorAll(".photo-card[data-photo-idx]").forEach((card) => {
    const phIdx = Number(card.getAttribute("data-photo-idx"));
    const ph = getLabData().photos[phIdx];
    if (!ph) return;
    const slides = getPhotoSlides(ph);
    const badgeEl = card.querySelector(".photo-count-badge");
    const imgEl = card.querySelector(".photo-img-wrap img");

    card.querySelectorAll("[data-ph-step]").forEach((navBtn) => {
      navBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (slides.length <= 1) return;
        const delta = Number(navBtn.getAttribute("data-ph-step")) || 1;
        const cur = Number(card.getAttribute("data-cur-slide")) || 0;
        const next = (cur + delta + slides.length) % slides.length;
        card.setAttribute("data-cur-slide", String(next));
        if (imgEl) imgEl.src = resolveAsset(slides[next]);
        if (badgeEl) badgeEl.textContent = `${next + 1} / ${slides.length}`;
      });
    });

    const openEventLightbox = () => {
      const cur = Number(card.getAttribute("data-cur-slide")) || 0;
      const baseTitle = ph.caption ? `${ph.title} — ${ph.caption}` : ph.title;
      const eventGallery = slides.map((s) => ({
        src: resolveAsset(s),
        title: baseTitle,
        date: ph.date || ""
      }));
      openLightbox(resolveAsset(slides[cur] || ph.image), baseTitle, ph.date || "", eventGallery, cur);
    };

    card.addEventListener("click", openEventLightbox);
    card.addEventListener("keydown", (e) => {
      // Enter/Space on the prev/next arrows is their own click; only the card itself opens the lightbox.
      if (e.target && e.target.closest && e.target.closest("[data-ph-step]")) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openEventLightbox();
      }
    });
  });

  // Publications filters
  document.querySelectorAll("[data-pub-year]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pubYear = btn.getAttribute("data-pub-year");
      render();
    });
  });

  const pubSearch = document.getElementById("pub-search");
  if (pubSearch) {
    pubSearch.addEventListener("input", (e) => {
      state.pubQuery = e.target.value;
      const resultsEl = document.getElementById("pub-results");
      if (resultsEl) resultsEl.innerHTML = buildPubResultsHtml();
    });
  }

  // News filters
  document.querySelectorAll("[data-news-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.newsFilter = btn.getAttribute("data-news-filter");
      render();
    });
  });

  // Photo filters
  document.querySelectorAll("[data-photo-year]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.photoYear = btn.getAttribute("data-photo-year");
      render();
    });
  });

  // Software page tool switcher, workflow tabs & one-click copy buttons
  document.querySelectorAll("[data-sw-tool]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.swTool = btn.getAttribute("data-sw-tool") || "atmos";
      const keepY = window.scrollY;
      render();
      window.scrollTo(0, keepY);
    });
  });
  document.querySelectorAll("[data-sw-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.swTab = btn.getAttribute("data-sw-tab");
      const keepY = window.scrollY;
      render();
      window.scrollTo(0, keepY);
    });
  });
  document.querySelectorAll("[data-kd-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.kdTab = btn.getAttribute("data-kd-tab");
      const keepY = window.scrollY;
      render();
      window.scrollTo(0, keepY);
    });
  });
  document.querySelectorAll("[data-copy-text]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const txt = btn.getAttribute("data-copy-text") || "";
      const koNow = state.lang === "ko";
      let copied = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(txt);
          copied = true;
        }
      } catch (_) {}
      if (!copied) {
        const ta = document.createElement("textarea");
        ta.value = txt;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try {
          copied = document.execCommand("copy");
        } catch (_) {}
        document.body.removeChild(ta);
      }
      btn.classList.add("copied");
      btn.textContent = koNow ? "복사됨!" : "Copied!";
      setTimeout(() => {
        btn.classList.remove("copied");
        btn.textContent = state.lang === "ko" ? "복사" : "Copy";
      }, 1600);
    });
  });

  // Journal cover infinite horizontal card carousels (3x seamless loop, center focus, swipe/drag/arrows)
  const journalCoverLightboxList = getLabData().covers.map((c) => ({
    src: resolveAsset(c.image),
    video: "",
    title: `${c.journal} (${c.year})`,
    date: ""
  }));
  document.querySelectorAll(".cover-carousel").forEach((carousel) => {
    const track = carousel.querySelector(".cover-carousel-track");
    const slides = Array.from(carousel.querySelectorAll(".cover-slide"));
    const dots = Array.from(carousel.querySelectorAll("[data-cover-dot]"));
    const counterEl = carousel.querySelector("[data-cover-counter]");
    const N = Number(carousel.getAttribute("data-cover-count")) || getLabData().covers.length;
    if (!track || !slides.length || !N) return;

    let activeDomIdx = N;
    const totalStr = String(N).padStart(2, "0");
    let isTeleporting = false;
    let settleTimer = 0;

    const getLoopPitch = () => {
      if (slides.length > N) {
        const pitch = slides[N].offsetLeft - slides[0].offsetLeft;
        if (pitch > 0) return pitch;
      }
      return 0;
    };

    const setActiveUI = (domIdx) => {
      activeDomIdx = Math.max(0, Math.min(slides.length - 1, domIdx));
      const realIdx = ((activeDomIdx % N) + N) % N;
      slides.forEach((s, i) => s.classList.toggle("is-active", i === activeDomIdx));
      dots.forEach((d, i) => {
        d.classList.toggle("active", i === realIdx);
        d.setAttribute("aria-selected", String(i === realIdx));
      });
      if (counterEl) {
        counterEl.textContent = `${String(realIdx + 1).padStart(2, "0")} / ${totalStr}`;
      }
    };

    const scrollToDomSlide = (domIdx, instant) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, domIdx));
      const target = slides[clamped];
      if (!target) return;
      const left = target.offsetLeft - (track.clientWidth - target.offsetWidth) / 2;
      if (instant) {
        isTeleporting = true;
        track.classList.add("is-teleporting");
        track.scrollLeft = Math.max(0, left);
        setActiveUI(clamped);
        // Force style commit before re-enabling transitions & snap
        void track.offsetWidth;
        track.classList.remove("is-teleporting");
        isTeleporting = false;
      } else {
        track.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
        setActiveUI(clamped);
      }
    };

    const recenterIntoMiddleCopy = () => {
      if (activeDomIdx >= N && activeDomIdx < 2 * N) return;
      const pitch = getLoopPitch();
      if (!pitch) return;
      const realIdx = ((activeDomIdx % N) + N) % N;
      const deltaSets = activeDomIdx < N ? 1 : -1;
      isTeleporting = true;
      track.classList.add("is-teleporting");
      track.scrollLeft += deltaSets * pitch;
      setActiveUI(N + realIdx);
      void track.offsetWidth;
      track.classList.remove("is-teleporting");
      isTeleporting = false;
    };

    // Slide clicks: side slide centers smoothly; active centered slide opens Lightbox (1..N)
    slides.forEach((slide) => {
      const handleSelect = () => {
        if (carousel.dataset.justDragged === "1") return;
        const domIdx = Number(slide.getAttribute("data-dom-idx")) || 0;
        const realIdx = Number(slide.getAttribute("data-real-idx")) || 0;
        if (!slide.classList.contains("is-active")) {
          scrollToDomSlide(domIdx, false);
        } else {
          const item = journalCoverLightboxList[realIdx];
          if (item) openLightbox(item.src, item.title, "", journalCoverLightboxList, realIdx);
        }
      };
      slide.addEventListener("click", handleSelect);
      slide.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleSelect();
        }
      });
    });

    carousel.querySelectorAll("[data-cover-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        recenterIntoMiddleCopy();
        const delta = Number(btn.getAttribute("data-cover-nav")) || 0;
        scrollToDomSlide(activeDomIdx + delta, false);
      });
    });

    dots.forEach((dot) => {
      dot.addEventListener("click", () => {
        recenterIntoMiddleCopy();
        const targetReal = Number(dot.getAttribute("data-cover-dot")) || 0;
        const candidates = [targetReal, N + targetReal, 2 * N + targetReal];
        let bestDom = N + targetReal;
        let bestDist = Infinity;
        candidates.forEach((cIdx) => {
          const d = Math.abs(cIdx - activeDomIdx);
          if (d < bestDist) {
            bestDist = d;
            bestDom = cIdx;
          }
        });
        scrollToDomSlide(bestDom, false);
      });
    });

    carousel.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        recenterIntoMiddleCopy();
        scrollToDomSlide(activeDomIdx + 1, false);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        recenterIntoMiddleCopy();
        scrollToDomSlide(activeDomIdx - 1, false);
      }
    });

    let rafTick = 0;
    const syncFromScroll = () => {
      rafTick = 0;
      if (isTeleporting) return;
      const refX = track.scrollLeft + track.clientWidth * 0.5;
      let bestIdx = activeDomIdx;
      let bestDist = Infinity;
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        const pos = s.offsetLeft + s.offsetWidth * 0.5;
        const dist = Math.abs(pos - refX);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      setActiveUI(bestIdx);

      // Immediately wrap if approaching far edges during fast swipe
      if (bestIdx <= 1 || bestIdx >= slides.length - 2) {
        recenterIntoMiddleCopy();
        return;
      }
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        if (!dragging) recenterIntoMiddleCopy();
      }, 140);
    };

    track.addEventListener(
      "scroll",
      () => {
        if (!rafTick) rafTick = window.requestAnimationFrame(syncFromScroll);
      },
      { passive: true }
    );

    // Desktop mouse drag-to-flip scoped to track (zero global listener leaks)
    let dragging = false;
    let startX = 0;
    let startScroll = 0;
    let moved = false;
    let capturedId = null;
    let dragClearTimer = 0;

    track.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      dragging = true;
      moved = false;
      capturedId = null;
      startX = e.clientX;
      startScroll = track.scrollLeft;
      track.classList.add("is-dragging");
    });

    track.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 6) {
        moved = true;
        try {
          track.setPointerCapture(e.pointerId);
          capturedId = e.pointerId;
        } catch (_) {}
      }
      if (moved) track.scrollLeft = startScroll - dx;
    });

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      track.classList.remove("is-dragging");
      if (capturedId !== null) {
        try {
          if (track.hasPointerCapture(capturedId)) track.releasePointerCapture(capturedId);
        } catch (_) {}
        capturedId = null;
      }
      if (moved) {
        carousel.dataset.justDragged = "1";
        if (dragClearTimer) clearTimeout(dragClearTimer);
        dragClearTimer = setTimeout(() => {
          delete carousel.dataset.justDragged;
        }, 220);
        recenterIntoMiddleCopy();
      }
    };
    track.addEventListener("pointerup", endDrag);
    track.addEventListener("pointercancel", endDrag);
    track.addEventListener("pointerleave", (e) => {
      if (dragging && capturedId === null) endDrag();
    });

    window.requestAnimationFrame(() => scrollToDomSlide(N, true));
  });

  initScrollReveals();
  if (state.route === "home") {
    initHeroInteractiveShowcase();
  } else if (state.route === "research") {
    initOrbitalChronicleCanvas();
  } else if (state.route === "playground" && state.pgActiveGame === "proctor_race") {
    runtime.pgCleanupFn = () => {
      if (typeof window.disposeDILabProctorRace === "function") {
        window.disposeDILabProctorRace();
      }
    };
    window.__dilabExitPlaygroundGame = () => {
      if (typeof window.disposeDILabProctorRace === "function") {
        window.disposeDILabProctorRace();
      }
      leavePlaygroundGame();
    };
    const raceRoot = document.getElementById("race-app-root");
    if (raceRoot) {
      const launchRace = () => {
        const curRoot = document.getElementById("race-app-root");
        if (
          state.route === "playground" &&
          state.pgActiveGame === "proctor_race" &&
          curRoot &&
          typeof window.initDILabProctorRace === "function"
        ) {
          window.initDILabProctorRace(curRoot, { npcs: buildActivePlaygroundNpcs() });
        }
      };
      const depsReady =
        typeof THREE !== "undefined" &&
        typeof window.YHIHRegistry === "object" &&
        typeof window.YHIHCore === "object" &&
        typeof window.YHIHAvatar === "object" &&
        typeof window.YHIHLabObjects === "object" &&
        typeof window.initDILabProctorRace === "function";

      if (depsReady) {
        if (window.YHIHCore) window.YHIHCore.configure({ assetBase: "assets/" });
        launchRace();
      } else {
        const tokenAtStart = runtime.asyncMountToken;
        (async () => {
          await ensureYHIHEngineLoaded();
          if (typeof window.initDILabProctorRace !== "function") {
            await loadScriptOnce(`js/race.js?v=${ASSET_VER}`);
          }
        })()
          .then(() => {
            if (tokenAtStart !== runtime.asyncMountToken) return;
            launchRace();
          })
          .catch((err) => {
            if (tokenAtStart !== runtime.asyncMountToken || state.route !== "playground") return;
            dom.getMain().innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">ERROR</div><p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(err && err.message ? err.message : "Failed to load Proctor Sprint.")}</p><button type="button" class="sim-btn" id="race-retry-load">Retry</button></div></div>`;
            const retry = document.getElementById("race-retry-load");
            if (retry) retry.addEventListener("click", render);
          });
      }
    }
  } else if (state.route === "playground" && state.pgActiveGame === "your_home_is_here") {
    document.body.style.overflow = "hidden";
    runtime.pgCleanupFn = () => {
      document.body.style.overflow = "";
    };
    const exitBtn = document.getElementById("yhih-exit-btn");
    if (exitBtn) {
      exitBtn.addEventListener("click", () => {
        document.body.style.overflow = "";
        leavePlaygroundGame();
      });
    }
  } else if (state.route === "playground" && state.pgActiveGame) {
    initPlaygroundCanvas();
  } else if (state.route === "admin") {
    if (typeof window.bindDILabAdminEvents === "function") {
      window.bindDILabAdminEvents(render);
    } else {
      const tokenAtStart = runtime.asyncMountToken;
      Promise.all([
        loadScriptOnce(`js/face_crop.js?v=${ASSET_VER}`),
        import("../admin/index.js")
      ])
        .then(() => {
          if (tokenAtStart === runtime.asyncMountToken && state.route === "admin") render();
        })
        .catch((err) => {
          if (tokenAtStart !== runtime.asyncMountToken || state.route !== "admin") return;
          dom.getMain().innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">ERROR</div><p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(err && err.message ? err.message : "Failed to load Admin Studio.")}</p><button type="button" class="sim-btn" id="adm-retry-load">Retry</button></div></div>`;
          const retry = document.getElementById("adm-retry-load");
          if (retry) retry.addEventListener("click", render);
        });
    }
  } else if (state.route === "calendar") {
    const calRoot = document.getElementById("calendar-app-root");
    if (calRoot) {
      if (typeof window.initDILabCalendar === "function") {
        window.initDILabCalendar(calRoot);
      } else {
        const tokenAtStart = runtime.asyncMountToken;
        loadScriptOnce(`js/calendar.js?v=${ASSET_VER}`)
          .then(() => {
            const curRoot = document.getElementById("calendar-app-root");
            if (tokenAtStart === runtime.asyncMountToken && state.route === "calendar" && curRoot && typeof window.initDILabCalendar === "function") {
              window.initDILabCalendar(curRoot);
            }
          })
          .catch((err) => {
            if (tokenAtStart !== runtime.asyncMountToken || state.route !== "calendar") return;
            dom.getMain().innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">ERROR</div><p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(err && err.message ? err.message : "Failed to load Lab Calendar.")}</p><button type="button" class="sim-btn" id="cal-retry-load">Retry</button></div></div>`;
            const retry = document.getElementById("cal-retry-load");
            if (retry) retry.addEventListener("click", render);
          });
      }
    }
  } else if (state.route === "board") {
    const boardRoot = document.getElementById("board-app-root");
    if (boardRoot) {
      if (typeof window.initDILabBoard === "function") {
        window.initDILabBoard(boardRoot);
      } else {
        const tokenAtStart = runtime.asyncMountToken;
        loadScriptOnce(`js/board.js?v=${ASSET_VER}`)
          .then(() => {
            const curRoot = document.getElementById("board-app-root");
            if (tokenAtStart === runtime.asyncMountToken && state.route === "board" && curRoot && typeof window.initDILabBoard === "function") {
              window.initDILabBoard(curRoot);
            }
          })
          .catch((err) => {
            if (tokenAtStart !== runtime.asyncMountToken || state.route !== "board") return;
            dom.getMain().innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">ERROR</div><p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(err && err.message ? err.message : "Failed to load Lab Board.")}</p><button type="button" class="sim-btn" id="board-retry-load">Retry</button></div></div>`;
            const retry = document.getElementById("board-retry-load");
            if (retry) retry.addEventListener("click", render);
          });
      }
    }
  } else if (state.route === "location") {
    mountLocationMap();
  }

  // Game heart reaction buttons & Playground Hub cards
  document.querySelectorAll("[data-like-game]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleGameLike(btn.getAttribute("data-like-game"));
    });
  });
  if (state.route === "playground") {
    getPlaygroundGames().filter((g) => g.playable).forEach((g) => fetchGameLikes(g.id));
  }

  // Playground Game Hub launcher cards & Back-to-Hub button
  document.querySelectorAll("[data-launch-game]").forEach((card) => {
    const launch = (e) => {
      if (e && e.target && e.target.closest("[data-like-game]")) return;
      const nextGame = card.getAttribute("data-launch-game");
      state.pgActiveGame = nextGame;
      state.pgStation = "kg";
      // Own history entry so Back returns to the hub instead of leaving #playground.
      try {
        window.history.pushState({ pgGame: nextGame, pgPushed: true }, "", "#playground");
      } catch (_) {}
      if (nextGame === "proctor_race" && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      render();
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    card.addEventListener("click", launch);
    card.addEventListener("keydown", (e) => {
      if (e.target && e.target.closest("[data-like-game]")) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        launch(e);
      }
    });
  });

  const pgMobileComposeBtn = document.getElementById("pg-mobile-compose-btn");
  if (pgMobileComposeBtn) {
    pgMobileComposeBtn.addEventListener("click", () => {
      try {
        window.sessionStorage.setItem("dilab_board_open_compose", "1");
      } catch (_) {}
      window.location.hash = "#board";
    });
  }

  const backToHubBtn = document.getElementById("pg-back-to-hub");
  if (backToHubBtn) {
    backToHubBtn.addEventListener("click", () => {
      // Defer to Proctor Race's cleanup handler once mounted so history.back() runs only once.
      if (state.pgActiveGame === "proctor_race" && backToHubBtn.dataset.raceBound === "1") return;
      const leaveNow = () => leavePlaygroundGame();
      if (state.pgActiveGame === "superliminal" && typeof window.__pgRunExitTerminal === "function") {
        window.__pgRunExitTerminal(leaveNow);
      } else {
        leaveNow();
      }
    });
  }
}


const VIEWPORT_DEFAULT = "width=device-width, initial-scale=1.0, viewport-fit=cover";
const VIEWPORT_IMMERSIVE = "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover";

export function setImmersiveViewportLock(locked) {
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp) vp.setAttribute("content", locked ? VIEWPORT_IMMERSIVE : VIEWPORT_DEFAULT);
}


export function render() {
  runtime.asyncMountToken++;
  document.documentElement.lang = state.lang;
  syncSiteChromeFromData();

  const ROUTE_LAZY_DOMAIN = {
    photo: "photos",
    software: "software",
    playground: "games"
  };
  const lazyDomain = ROUTE_LAZY_DOMAIN[state.route];
  const needLazyDomain = Boolean(lazyDomain && window.DILabContent && !window.DILabContent.isLoaded(lazyDomain));
  const missingStyles = getRouteStyles(state.route).filter((href) => !loadedStyles.has(href));

  // Clear stale or admin-disabled game IDs before applying immersive body/viewport lock
  if (!needLazyDomain && state.route === "playground" && state.pgActiveGame) {
    const enabledPlayable = getPlaygroundGames().some(
      (g) => g.id === state.pgActiveGame && g.playable
    );
    if (!enabledPlayable) {
      state.pgActiveGame = null;
    }
  }

  const isImmersivePg =
    !needLazyDomain &&
    missingStyles.length === 0 &&
    state.route === "playground" &&
    (state.pgActiveGame === "superliminal" || state.pgActiveGame === "proctor_race" || state.pgActiveGame === "your_home_is_here");
  const isMembersApp =
    state.route === "calendar" ||
    state.route === "board" ||
    (state.route === "playground" && !isImmersivePg && hasMembersHubBottomNav());
  document.body.classList.toggle("pg-immersive-active", isImmersivePg);
  document.body.classList.toggle("members-app-mode", isMembersApp);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute("content", isMembersApp ? "#ffffff" : "#0b111a");
  }
  setImmersiveViewportLock(isImmersivePg);
  if (!isImmersivePg && document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => {});
  }
  if (runtime.heroCleanupFn) {
    runtime.heroCleanupFn();
    runtime.heroCleanupFn = null;
  }
  if (runtime.pgCleanupFn) {
    runtime.pgCleanupFn();
    runtime.pgCleanupFn = null;
  }
  if (runtime.orbCleanupFn) {
    runtime.orbCleanupFn();
    runtime.orbCleanupFn = null;
  }
  if (runtime.locMapCleanupFn) {
    runtime.locMapCleanupFn();
    runtime.locMapCleanupFn = null;
  }
  if (dom.getHeaderBrandSlot()) {
    dom.getHeaderBrandSlot().innerHTML = OFFICIAL_LOGO_SVG;
  }
  if (dom.getFooterBrandSlot()) {
    dom.getFooterBrandSlot().innerHTML = OFFICIAL_LOGO_DARK_BG_SVG;
  }
  dom.getNavLinks().forEach((link) => {
    link.classList.toggle("active", link.getAttribute("data-route") === state.route);
  });
  if (dom.getHeaderCalLink()) {
    dom.getHeaderCalLink().classList.toggle("active", state.route === "calendar" || state.route === "board");
    dom.getHeaderCalLink().setAttribute("href", "#calendar");
  }

  if (needLazyDomain || missingStyles.length > 0) {
    const tokenAtStart = runtime.asyncMountToken;
    const routeAtStart = state.route;
    dom.getMain().innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">DI LAB</div><p style="margin:0;color:var(--ink-secondary);">${
      state.lang === "ko" ? "콘텐츠를 불러오는 중입니다..." : "Loading content..."
    }</p></div></div>`;
    const pending = missingStyles.map((href) => loadStyleOnce(href));
    if (needLazyDomain) pending.push(window.DILabContent.loadDomain(lazyDomain));
    Promise.all(pending)
      .then(() => {
        if (tokenAtStart === runtime.asyncMountToken && state.route === routeAtStart) render();
      })
      .catch((err) => {
        if (tokenAtStart !== runtime.asyncMountToken || state.route !== routeAtStart) return;
        dom.getMain().innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">ERROR</div><p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(
          err && err.message ? err.message : "Failed to load route assets."
        )}</p><button type="button" class="sim-btn" id="content-retry-load">${
          state.lang === "ko" ? "다시 시도" : "Retry"
        }</button></div></div>`;
        const retry = document.getElementById("content-retry-load");
        if (retry) retry.addEventListener("click", render);
      });
    return;
  }

  let html = "";
  switch (state.route) {
    case "members":
      html = renderMembers();
      break;
    case "research":
      html = renderResearch();
      break;
    case "publications":
      html = renderPublications();
      break;
    case "software":
      html = renderSoftware();
      break;
    case "news":
      html = renderNews();
      break;
    case "photo":
      html = renderPhoto();
      break;
    case "location":
      html = renderLocation();
      break;
    case "playground":
      html = renderPlayground();
      break;
    case "calendar":
      html = `<div id="calendar-app-root" class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">DI LAB CALENDAR</div><p style="margin:0;color:var(--ink-secondary);">${
        state.lang === "ko" ? "연구실 캘린더를 불러오는 중입니다..." : "Loading Lab Calendar..."
      }</p></div></div>`;
      break;
    case "board":
      html = `<div id="board-app-root" class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">DI LAB BOARD</div><p style="margin:0;color:var(--ink-secondary);">${
        state.lang === "ko" ? "연구실 건의 게시판을 불러오는 중입니다..." : "Loading Lab Suggestion Board..."
      }</p></div></div>`;
      break;
    case "admin":
      html =
        typeof window.renderDILabAdmin === "function"
          ? window.renderDILabAdmin()
          : `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">DI LAB STUDIO</div><p style="margin:0;color:var(--ink-secondary);">${
              state.lang === "ko" ? "관리자 모듈을 불러오는 중입니다..." : "Loading Admin Studio..."
            }</p></div></div>`;
      break;
    default:
      html = renderHome();
      break;
  }

  dom.getMain().innerHTML = html;
  bindDynamicEvents();
  activateInlineVideos(dom.getMain());
}

export function syncRouteFromHash() {
  const hash = (window.location.hash || "#home").replace("#", "").toLowerCase();
  const valid = ["home", "members", "research", "publications", "software", "news", "photo", "location", "playground", "calendar", "board", "admin"];
  const nextRoute = valid.includes(hash) ? hash : "home";
  if (
    state.route === "admin" &&
    nextRoute !== "admin" &&
    typeof window.__dilabAdminHasUnsavedChanges === "function" &&
    window.__dilabAdminHasUnsavedChanges()
  ) {
    const okLeave = window.confirm(
      state.lang === "ko"
        ? "관리자 스튜디오에 배포하지 않은 변경사항이 있습니다. 저장하지 않고 이동할까요?"
        : "You have unpublished changes in Admin Studio. Leave without publishing?"
    );
    if (!okLeave) {
      try {
        window.history.replaceState(null, "", "#admin");
      } catch (_) {
        window.location.hash = "#admin";
      }
      return;
    }
  }
  closeLightbox();
  closeMemberDossier();
  if (nextRoute === "playground" && state.route !== "playground") {
    // Entering #playground shows the hub unless this history entry belongs to a launched game.
    state.pgActiveGame = (window.history.state && window.history.state.pgGame) || null;
  }
  state.route = nextRoute;
  const navEl = dom.getNavEl();
  if (navEl) navEl.classList.remove("open");
  const navToggle = dom.getNavToggle();
  if (navToggle) navToggle.setAttribute("aria-expanded", "false");
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}


runtime.render = render;

let siteBooted = false;
export function bootSite() {
  if (siteBooted || typeof window === "undefined" || typeof document === "undefined") return;
  siteBooted = true;

  mountDILabUtil();
  mountDILabAuth();
  mountVisitorLogsGlobal();

  window.__dilabDeferredInstallPrompt = window.__dilabDeferredInstallPrompt || null;
  if (!window.__dilabInstallListenersBound) {
    window.__dilabInstallListenersBound = true;
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      window.__dilabDeferredInstallPrompt = e;
      window.dispatchEvent(new CustomEvent("dilab:pwa-prompt-ready"));
    });
    window.addEventListener("appinstalled", function () {
      window.__dilabDeferredInstallPrompt = null;
      window.dispatchEvent(new CustomEvent("dilab:pwa-installed"));
    });
  }

  if (!window.__dilabZoomGuardBound) {
    window.__dilabZoomGuardBound = true;
    const blockPinch = (e) => {
      if (document.body.classList.contains("pg-immersive-active")) {
        e.preventDefault();
      }
    };
    document.addEventListener("gesturestart", blockPinch, { passive: false });
    document.addEventListener("gesturechange", blockPinch, { passive: false });
    document.addEventListener("gestureend", blockPinch, { passive: false });
  }

  document.getElementById("lightbox-close")?.addEventListener("click", closeLightbox);
  const lbPrevBtn = document.getElementById("lightbox-prev");
  const lbNextBtn = document.getElementById("lightbox-next");
  if (lbPrevBtn) lbPrevBtn.addEventListener("click", () => stepLightbox(-1));
  if (lbNextBtn) lbNextBtn.addEventListener("click", () => stepLightbox(1));
  document.getElementById("lightbox")?.addEventListener("click", (e) => {
    if (e.target.id === "lightbox") closeLightbox();
  });
  const dossierModalEl = document.getElementById("member-dossier-modal");
  if (dossierModalEl) {
    dossierModalEl.addEventListener("click", (e) => {
      if (e.target.id === "member-dossier-modal") closeMemberDossier();
    });
  }
  window.addEventListener("keydown", (e) => {
    const lb = document.getElementById("lightbox");
    if (lb && lb.classList.contains("open")) {
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") stepLightbox(-1);
      else if (e.key === "ArrowRight") stepLightbox(1);
      return;
    }
    const dm = document.getElementById("member-dossier-modal");
    if (dm && dm.classList.contains("open") && e.key === "Escape") {
      closeMemberDossier();
    }
  });
  
  const _nt = dom.getNavToggle();
  const _ne = dom.getNavEl();
  if (_nt && _ne) {
    _nt.addEventListener("click", () => {
      const open = _ne.classList.toggle("open");
      _nt.setAttribute("aria-expanded", String(open));
    });
  }
  

  const _langBtn = dom.getLangBtn();
  if (_langBtn) _langBtn.addEventListener("click", () => {
    state.lang = state.lang === "en" ? "ko" : "en";
    try {
      window.localStorage.setItem("dilab_lang", state.lang);
    } catch (_) {}
    syncShellTranslations();
  
    const dm = document.getElementById("member-dossier-modal");
    if (dm && dm.classList.contains("open") && runtime.activeDossierMemberId) {
      openMemberDossier(runtime.activeDossierMemberId);
    }
  
    if (state.route === "playground" && state.pgActiveGame && document.getElementById("metaverse-canvas")) {
      syncPlaygroundHudTranslations();
      return;
    }
    if (state.route === "playground" && state.pgActiveGame === "proctor_race") {
      // Do not abort an active Quick Draw or Kart Racing session when toggling header language.
      return;
    }
    if (state.route === "admin" || state.route === "calendar" || state.route === "board") {
      // Do not wipe active Admin / Calendar / Board forms on header language toggle
      return;
    }
    render();
  });

  // Skip link focuses <main> instead of routing to the unknown "#app-main" hash (which fell back to Home).
  const skipLink = document.querySelector('a.skip-link[href="#app-main"]');
  if (skipLink) {
    skipLink.addEventListener("click", (e) => {
      e.preventDefault();
      const mainEl = dom.getMain();
      if (mainEl) {
        mainEl.setAttribute("tabindex", "-1");
        mainEl.focus();
      }
    });
  }
  // "Open ATMOS" on Home always opens ATMOS, even if KANG-D3 was the last tool viewed.
  document.addEventListener("click", (e) => {
    if (e.target && e.target.closest && e.target.closest("a.hero-software-link")) state.swTool = "atmos";
  });
  
  const pgNavLink = document.querySelector('.nav-link[data-route="playground"]');
  if (pgNavLink) {
    pgNavLink.addEventListener("click", () => {
      if (state.route === "playground" && state.pgActiveGame) {
        try {
          window.history.replaceState(null, "", "#playground");
        } catch (_) {}
        state.pgActiveGame = null;
        render();
      }
    });
  }
  
  // Back/Forward between the hub entry and a launched game's entry (same #playground hash).
  window.addEventListener("popstate", () => {
    if (state.route !== "playground" || (window.location.hash || "").toLowerCase() !== "#playground") return;
    const histGame = (window.history.state && window.history.state.pgGame) || null;
    if (state.pgActiveGame === histGame) return;
    state.pgActiveGame = histGame;
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  

  const initialSearchForBeacon = window.location.search || "";
  let skipVisitBeacon = false;
  try {
    const rawHash = (window.location.hash || "").replace(/^#/, "");
    const hashParams =
      rawHash.includes("oauth_token=") || rawHash.includes("oauth_session=") ? new URLSearchParams(rawHash) : null;
    const urlParams = new URLSearchParams(initialSearchForBeacon);
    const oauthTok = (hashParams && hashParams.get("oauth_token")) || urlParams.get("oauth_token");
    const oauthSession = (hashParams && hashParams.get("oauth_session")) || urlParams.get("oauth_session");
    const oauthNext = (hashParams && hashParams.get("oauth_next")) || urlParams.get("oauth_next");
    const oauthPopup = ((hashParams && hashParams.get("oauth_popup")) || urlParams.get("oauth_popup")) === "1";
    if (oauthTok || oauthSession) {
      skipVisitBeacon = true;
      if (oauthSession) window.DILabAuth.saveHubSession(oauthSession);
      if (oauthTok) window.DILabAuth.saveToken(oauthTok);
      if (typeof BroadcastChannel === "function") {
        try {
          const bc = new BroadcastChannel("dilab_auth");
          bc.postMessage({ type: "dilab_github_oauth", token: oauthTok || "", hubSession: oauthSession || "" });
          bc.close();
        } catch (_) {}
      }
      let returnToYhih = "";
      try {
        const rawRet = localStorage.getItem("dilab_oauth_return_yhih");
        if (rawRet) {
          localStorage.removeItem("dilab_oauth_return_yhih");
          const parsedRet = JSON.parse(rawRet);
          if (parsedRet && Date.now() - Number(parsedRet.ts || 0) < 10 * 60 * 1000) {
            returnToYhih = parsedRet.mode || "playground";
          }
        }
      } catch (_) {}
      if (!oauthPopup && returnToYhih === "standalone") {
        window.location.replace("your-home-is-here/");
        return;
      }
      const curHash = hashParams ? "" : (window.location.hash || "").toLowerCase();
      const validNext = oauthNext === "calendar" || oauthNext === "board" || oauthNext === "admin";
      let resolvedHash =
        curHash === "#calendar" || curHash === "#board" || curHash === "#admin"
          ? curHash
          : validNext
          ? `#${oauthNext}`
          : "#calendar";
      if (!oauthPopup && returnToYhih === "playground") {
        resolvedHash = "#playground";
        state.pgActiveGame = "your_home_is_here";
      }
      window.history.replaceState(
        state.pgActiveGame === "your_home_is_here" ? { pgGame: "your_home_is_here" } : null,
        "",
        window.location.pathname + resolvedHash
      );
      if (oauthPopup) {
        setTimeout(() => {
          try {
            window.close();
          } catch (_) {}
        }, 120);
      }
    }
    const isStandalonePwa =
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
    if (isStandalonePwa && !window.location.hash && localStorage.getItem("dilab_pwa_start_calendar") !== "0") {
      window.history.replaceState(null, "", "#calendar");
    }
  } catch (_) {}
  function sendSiteVisitBeacon(searchOverride) {
    if (skipVisitBeacon) return;
    try {
      const host = String(window.location.hostname || "").toLowerCase();
      if (!host || host === "localhost" || host === "127.0.0.1" || window.location.protocol === "file:") return;
      const params = new URLSearchParams(searchOverride != null ? searchOverride : (window.location.search || ""));
      const rawRef = String(params.get("ref") || "").trim();
      const ref = /^[a-zA-Z0-9._-]{1,48}$/.test(rawRef) ? rawRef : "";
      const key = "dilab_visit_pinged_v1";
      const prev = sessionStorage.getItem(key) || "";
      const marker = ref ? `ref:${ref}` : "base";
      if (prev === marker || (!ref && prev)) return;
      sessionStorage.setItem(key, marker);
      const rawHash = String(window.location.hash || "#home").split("?")[0];
      const route = /^#[a-z0-9_-]{1,32}$/i.test(rawHash) ? rawHash.toLowerCase() : "#home";
      const relayBase = getSiteConfig().OAUTH_API_ORIGIN;
      if (!relayBase) return;
      const endpoint = `${String(relayBase).replace(/\/+$/, "")}/visits`;
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ route, ref, referrer: document.referrer || "" }),
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  }
  
  const bootContentPromise =
    window.DILabContent && window.DILabContent.ready
      ? window.DILabContent.ready
      : Promise.resolve();
  
  let hashListenerBound = false;
  function finishBoot() {
    if (!hashListenerBound) {
      hashListenerBound = true;
      window.addEventListener("hashchange", syncRouteFromHash);
    }
    if (Array.isArray(getLabData().publications) && getLabData().publications.length) {
      state.scholarMetrics.works = Math.max(Number(state.scholarMetrics.works) || 0, getLabData().publications.length);
    }
    fetchOpenAlexMetrics();
    syncRouteFromHash();
    sendSiteVisitBeacon(initialSearchForBeacon);
  }
  
  function renderCoreBootError(err) {
    dom.getMain().innerHTML = `<div class="container admin-shell"><div class="admin-gate-card"><div class="admin-gate-badge">CONTENT ERROR</div><p style="margin:0 0 14px;color:var(--ink-secondary);">${escapeHtml(
      (err && err.message) || "Failed to load site content."
    )}</p><button type="button" class="sim-btn" id="core-retry-load">Retry</button></div></div>`;
    const retryBtn = document.getElementById("core-retry-load");
    if (retryBtn && window.DILabContent) {
      retryBtn.addEventListener("click", () => {
        retryBtn.disabled = true;
        retryBtn.textContent = "Retrying...";
        window.DILabContent.loadCore({ reload: true }).then(finishBoot).catch(renderCoreBootError);
      });
    }
  }
  
  

  bootContentPromise.then(finishBoot).catch(renderCoreBootError);
}

export { state, runtime, ASSET_VER };

if (typeof window !== "undefined" && typeof document !== "undefined" && document.getElementById("app-main")) {
  bootSite();
}
