// Location route: interactive campus map (Leaflet) and PNU lab directions.

import { ASSET_VER, getLabData, state, runtime } from "../state.js";
import { escapeHtml, safeUrl, loadScriptOnce, loadStyleOnce } from "../util.js";
import { getPageDesc } from "../i18n.js";

export function getLocationPlaces() {
  if (getLabData().location && Array.isArray(getLabData().location.places) && getLabData().location.places.length) {
    return getLabData().location.places;
  }
  return [
    {
      id: "lab",
      roleKo: "연구실",
      roleEn: "Research Lab",
      shortKo: "공동연구기기동 410B호",
      shortEn: "Joint Research Bldg. 410B",
      detailKo: "공동연구기기동 (311동) 410B호",
      detailEn: "Joint Research Bldg. (311) · Rm 410B",
      lat: 35.2345002,
      lng: 129.0827275,
      accent: "#38bdf8",
      naverMapUrl: getLabData().location && getLabData().location.naverMapUrl,
      googleMapUrl: getLabData().location && getLabData().location.googleMapUrl
    },
    {
      id: "office",
      roleKo: "교수님 사무실",
      roleEn: "PI Office",
      shortKo: "삼성산학협력관 101호",
      shortEn: "Samsung Coop. Bldg. 101",
      detailKo: "삼성산학협력관 (508동) 101호",
      detailEn: "Samsung Coop. Bldg. (508) · Rm 101",
      lat: 35.2328327,
      lng: 129.078178,
      accent: "#10b981",
      naverMapUrl: "https://map.naver.com/v5/search/%EB%B6%80%EC%82%B0%EB%8C%80%ED%95%99%EA%B5%90%20%EC%82%BC%EC%84%B1%EC%82%B0%ED%95%99%ED%98%91%EB%8F%99%EA%B4%80",
      googleMapUrl: "https://www.google.com/maps/search/?api=1&query=35.2328327,129.078178"
    }
  ];
}

export async function mountLocationMap() {
  const mapEl = document.getElementById("loc-leaflet-map");
  if (!mapEl) return;
  const tokenAtStart = runtime.asyncMountToken;
  const ko = state.lang === "ko";
  const places = getLocationPlaces();
  const labPlace = places.find((p) => p.id === "lab") || places[0];

  try {
    await Promise.all([
      loadStyleOnce(`css/leaflet.min.css?v=${ASSET_VER}`),
      typeof window.L === "undefined" ? loadScriptOnce(`js/leaflet.min.js?v=${ASSET_VER}`) : Promise.resolve()
    ]);
  } catch (err) {
    console.error("Failed to load Leaflet map:", err);
    return;
  }

  const activeMapEl = document.getElementById("loc-leaflet-map");
  if (
    tokenAtStart !== runtime.asyncMountToken ||
    state.route !== "location" ||
    !activeMapEl ||
    typeof window.L === "undefined"
  ) {
    return;
  }

  const L = window.L;
  const map = L.map(activeMapEl, {
    center: [labPlace.lat, labPlace.lng],
    zoom: 16,
    zoomControl: false,
    attributionControl: false,
    scrollWheelZoom: false
  });

  L.control.zoom({ position: "topright" }).addTo(map);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    crossOrigin: true
  }).addTo(map);

  const bounds = L.latLngBounds([]);
  const focusHandlers = [];

  function focusLocation(targetId, animate) {
    document.querySelectorAll("[data-loc-focus]").forEach((el) => {
      el.classList.toggle("active", el.getAttribute("data-loc-focus") === targetId);
    });
    if (targetId === "all") {
      if (bounds.isValid()) {
        const isNarrowMap = activeMapEl.clientWidth < 520;
        map.fitBounds(bounds, {
          paddingTopLeft: isNarrowMap ? [84, 108] : [58, 92],
          paddingBottomRight: isNarrowMap ? [88, 68] : [58, 62],
          maxZoom: 16,
          animate: Boolean(animate)
        });
      }
      return;
    }
    const p = places.find((item) => item.id === targetId);
    if (p) {
      map.flyTo([p.lat, p.lng], 17, { duration: animate ? 0.55 : 0 });
    }
  }

  places.forEach((p) => {
    const isOffice = p.id === "office";
    const accent = p.accent || (isOffice ? "#10b981" : "#38bdf8");
    const pinIcon = L.divIcon({
      className: `loc-pin-wrapper ${isOffice ? "loc-pin-office" : "loc-pin-lab"}`,
      iconSize: [40, 40],
      iconAnchor: [20, 36],
      html: `
        <span class="loc-pin-pulse ${isOffice ? "loc-pin-pulse-office" : ""}" aria-hidden="true"></span>
        <svg class="loc-pin-svg" viewBox="0 0 36 42" width="32" height="38" aria-hidden="true">
          <path d="M18 1C9.16 1 2 8.16 2 17c0 11.4 13.72 22.74 15.16 23.89a1.35 1.35 0 0 0 1.68 0C20.28 39.74 34 28.4 34 17 34 8.16 26.84 1 18 1Z" fill="#0f2942" stroke="#ffffff" stroke-width="2.4"/>
          <circle cx="18" cy="16.5" r="6.2" fill="${escapeHtml(accent)}" stroke="#ffffff" stroke-width="2"/>
        </svg>
      `
    });

    const marker = L.marker([p.lat, p.lng], { icon: pinIcon }).addTo(map);
    marker.bindTooltip(
      `<div class="loc-pin-tip-role ${isOffice ? "loc-role-office" : "loc-role-lab"}">${escapeHtml(
        ko ? p.roleKo : p.roleEn
      )}</div><div class="loc-pin-tip-title">${escapeHtml(ko ? p.shortKo : p.shortEn)}</div>`,
      {
        permanent: true,
        direction: isOffice ? "bottom" : "top",
        offset: isOffice ? [0, 6] : [0, -34],
        className: `loc-pin-tooltip ${isOffice ? "loc-pin-tooltip-office" : "loc-pin-tooltip-lab"}`
      }
    );
    marker.on("click", () => focusLocation(p.id, true));
    bounds.extend([p.lat, p.lng]);
  });

  document.querySelectorAll("[data-loc-focus]").forEach((el) => {
    const handler = (e) => {
      if (e.target && e.target.closest("a")) return;
      const targetId = el.getAttribute("data-loc-focus") || "all";
      focusLocation(targetId, true);
    };
    el.addEventListener("click", handler);
    focusHandlers.push(() => el.removeEventListener("click", handler));
  });

  map.on("click", () => map.scrollWheelZoom.enable());
  map.on("mouseout", () => map.scrollWheelZoom.disable());

  const attribEl = document.getElementById("loc-map-attrib");
  const attribBtn = document.getElementById("loc-map-attrib-btn");
  const collapseAttrib = () => {
    const el = document.getElementById("loc-map-attrib");
    if (el) el.classList.add("is-collapsed");
  };
  const collapseTimer = window.setTimeout(collapseAttrib, 4500);
  map.once("movestart", collapseAttrib);
  map.once("zoomstart", collapseAttrib);

  if (attribBtn && attribEl) {
    attribBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (attribEl.classList.contains("is-collapsed")) {
        attribEl.classList.toggle("is-pinned");
      } else {
        attribEl.classList.add("is-collapsed");
        attribEl.classList.remove("is-pinned");
      }
    });
  }

  focusLocation("all", false);
  window.requestAnimationFrame(() => {
    try {
      map.invalidateSize();
      focusLocation("all", false);
    } catch (_) {}
  });

  runtime.locMapCleanupFn = () => {
    window.clearTimeout(collapseTimer);
    focusHandlers.forEach((off) => off());
    try {
      map.remove();
    } catch (_) {}
  };
}

export function renderLocation() {
  const ko = state.lang === "ko";
  const places = getLocationPlaces();
  const labPlace = places.find((p) => p.id === "lab") || places[0];
  const officePlace = places.find((p) => p.id === "office") || places[1] || places[0];
  return `
    <div class="container">
      <div class="page-header">
        <div class="page-eyebrow">${ko ? "오시는 길 및 지원" : "Contact"}</div>
        <h1 class="page-title">Location</h1>
        <p class="page-desc">${escapeHtml(
          getPageDesc(
            "location",
            ko,
            "부산대학교 나노에너지공학과 Data Intelligence Lab(공동연구기기동 410B호) 및 교수님 사무실(삼성산학협력관 101호) 위치 안내입니다.",
            "Visit Data Intelligence Lab (Joint Research Bldg. 410B) or the PI Office (Samsung Coop. Bldg. 101) at Pusan National University."
          )
        )}</p>
      </div>

      <div class="location-grid">
        <div class="loc-map-column">
          <div class="loc-map-card">
            <div id="loc-leaflet-map" class="loc-leaflet-map" role="region" aria-label="${ko ? "Data Intelligence Lab 위치 지도" : "Data Intelligence Lab Campus Map"}"></div>
            <div class="loc-map-switcher" role="group" aria-label="${ko ? "건물 선택" : "Select location"}">
              <button type="button" class="loc-switch-btn active" data-loc-focus="all">${ko ? "전체" : "All"}</button>
              <button type="button" class="loc-switch-btn" data-loc-focus="lab">
                <span class="loc-dot loc-dot-lab" aria-hidden="true"></span>
                <span>${ko ? "연구실 · 410B" : "Lab · 410B"}</span>
              </button>
              <button type="button" class="loc-switch-btn" data-loc-focus="office">
                <span class="loc-dot loc-dot-office" aria-hidden="true"></span>
                <span>${ko ? "교수님 사무실 · 101" : "PI Office · 101"}</span>
              </button>
            </div>
            <div class="loc-map-attrib" id="loc-map-attrib">
              <button type="button" class="loc-map-attrib-btn" id="loc-map-attrib-btn" aria-label="${ko ? "지도 저작권 정보" : "Map attribution"}" title="${ko ? "지도 출처 보기" : "Map attribution"}">i</button>
              <span class="loc-map-attrib-text">&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a></span>
            </div>
          </div>

          <div class="loc-place-list">
            ${places
              .map((p) => {
                const isOffice = p.id === "office";
                return `
                  <div class="loc-place-row" data-loc-focus="${escapeHtml(p.id)}">
                    <div class="loc-place-info">
                      <span class="loc-place-badge ${isOffice ? "loc-badge-office" : "loc-badge-lab"}">${escapeHtml(
                        ko ? p.roleKo : p.roleEn
                      )}</span>
                      <div class="loc-place-name">${escapeHtml(ko ? p.detailKo : p.detailEn)}</div>
                    </div>
                    <div class="loc-place-links">
                      <a class="loc-map-btn loc-map-btn-naver" href="${escapeHtml(safeUrl(p.naverMapUrl || getLabData().location.naverMapUrl))}" target="_blank" rel="noopener noreferrer">
                        <span class="loc-naver-badge" aria-hidden="true">N</span>
                        <span>${ko ? "네이버 지도" : "Naver"} &nearr;</span>
                      </a>
                      <a class="loc-map-btn loc-map-btn-google" href="${escapeHtml(safeUrl(p.googleMapUrl || getLabData().location.googleMapUrl))}" target="_blank" rel="noopener noreferrer">
                        <span class="loc-google-badge" aria-hidden="true">G</span>
                        <span>${ko ? "Google 지도" : "Google"} &nearr;</span>
                      </a>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>

        <div class="contact-card">
          <h2>Data Intelligence Lab @ PNU</h2>
          <div class="contact-row">
            <strong>${ko ? "연구실 · Research Lab (공동연구기기동 311동 410B호)" : "Research Lab (Joint Research Bldg. Rm 410B)"}</strong>
            <div>${escapeHtml(getLabData().location.addressKo || (labPlace && labPlace.detailKo) || "")}</div>
            <div class="contact-addr-sub">${escapeHtml(getLabData().location.addressEn || (labPlace && labPlace.detailEn) || "")}</div>
          </div>
          <div class="contact-row">
            <strong>${ko ? "교수님 사무실 · PI Office (삼성산학협력관 508동 101호)" : "PI Office (Samsung Coop. Bldg. Rm 101)"}</strong>
            <div>${escapeHtml(getLabData().location.officeAddressKo || (officePlace && officePlace.detailKo) || "")}</div>
            <div class="contact-addr-sub">${escapeHtml(getLabData().location.officeAddressEn || (officePlace && officePlace.detailEn) || "")}</div>
          </div>
          <div class="contact-row">
            <strong>Email</strong>
            <div class="mono">${escapeHtml(getLabData().location.email)}</div>
          </div>
          <div class="contact-row">
            <strong>Open Positions</strong>
            <div style="font-size:14.5px;color:var(--ink-secondary);">${escapeHtml(
              ko ? getLabData().home.openPositionsKo : getLabData().home.openPositionsEn
            )}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}
