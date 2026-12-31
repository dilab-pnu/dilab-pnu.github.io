// Bilingual (EN/KO) shell translations, rotating scientist quotes, and editable siteCopy helpers.

import { state, dom, getLabData } from "./state.js";

export function syncShellTranslations() {
  document.documentElement.lang = state.lang;
  const _lb = dom.getLangBtn(); if (_lb) _lb.textContent = state.lang === "en" ? "KO" : "EN";
  const ko = state.lang === "ko";
  const LABELS = {
    home: ko ? "홈" : "Home",
    members: ko ? "멤버" : "Members",
    research: ko ? "연구" : "Research",
    publications: ko ? "논문" : "Publications",
    software: ko ? "소프트웨어" : "Software",
    news: ko ? "소식" : "News",
    photo: ko ? "사진" : "Photo",
    location: ko ? "위치" : "Location"
  };
  dom.getNavLinks().forEach((link) => {
    const r = link.getAttribute("data-route");
    if (LABELS[r]) link.textContent = LABELS[r];
  });
}

export const SCIENTIST_QUOTES = [
  // Richard P. Feynman
  {
    en: "Nature isn’t classical, dammit, and if you want to make a simulation of nature, you’d better make it quantum mechanical.",
    ko: "자연은 고전역학적이지 않다. 자연을 시뮬레이션하고 싶다면, 양자역학적으로 만들어야 한다.",
    author: "Richard P. Feynman"
  },
  {
    en: "What I cannot create, I do not understand.",
    ko: "스스로 만들어낼 수 없다면, 그것을 진정으로 이해한 것이 아니다.",
    author: "Richard P. Feynman"
  },
  {
    en: "There’s plenty of room at the bottom.",
    ko: "바닥(원자의 세계)에는 아직도 무궁무진한 공간이 남아 있다.",
    author: "Richard P. Feynman"
  },
  // Arthur C. Clarke
  {
    en: "Any sufficiently advanced technology is indistinguishable from magic.",
    ko: "충분히 발달한 기술은 마법과 구별할 수 없다.",
    author: "Arthur C. Clarke"
  },
  {
    en: "The only way of discovering the limits of the possible is to venture a little way past them into the impossible.",
    ko: "가능성의 한계를 발견하는 유일한 방법은, 그것을 살짝 넘어 불가능의 영역으로 발을 디뎌보는 것이다.",
    author: "Arthur C. Clarke"
  },
  {
    en: "When a distinguished but elderly scientist states that something is possible, he is almost certainly right. When he states that something is impossible, he is very probably wrong.",
    ko: "저명하지만 연륜 있는 과학자가 어떤 일이 가능하다고 말한다면 거의 틀림없이 옳다. 반대로 불가능하다고 말한다면 십중팔구 틀렸을 것이다.",
    author: "Arthur C. Clarke"
  },
  {
    en: "I don’t pretend we have all the answers. But the questions are certainly worth thinking about.",
    ko: "우리가 모든 해답을 가지고 있다고는 생각하지 않는다. 하지만 그 질문들은 분명히 깊이 사유할 가치가 있다.",
    author: "Arthur C. Clarke"
  }
];

let activeQuoteIdx = -1;
export function getActiveQuote() {
  const list = Array.isArray(getLabData().quotes) && getLabData().quotes.length ? getLabData().quotes : SCIENTIST_QUOTES;
  if (activeQuoteIdx >= 0 && activeQuoteIdx < list.length) {
    return list[activeQuoteIdx];
  }
  let prev = -1;
  try {
    const saved = window.sessionStorage.getItem("dilab_quote_idx");
    if (saved !== null) prev = Number(saved);
  } catch (_) {}
  let idx = Math.floor(Math.random() * list.length);
  if (list.length > 1 && idx === prev) {
    idx = (idx + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  }
  activeQuoteIdx = idx;
  try {
    window.sessionStorage.setItem("dilab_quote_idx", String(idx));
  } catch (_) {}
  return list[idx] || SCIENTIST_QUOTES[0];
}

export function getSiteCopy() {
  const d = getLabData();
  return (d && d.siteCopy) || {};
}

export function getPageDesc(pageKey, ko, fallbackKo, fallbackEn, replacements) {
  const sc = getSiteCopy();
  const entry = sc.pages && sc.pages[pageKey];
  let txt = entry ? (ko ? entry.ko : entry.en) : "";
  if (!txt) txt = ko ? fallbackKo : fallbackEn;
  if (replacements && typeof replacements === "object") {
    Object.keys(replacements).forEach((k) => {
      txt = String(txt).split(`{${k}}`).join(String(replacements[k]));
    });
  }
  return txt;
}

export function syncSiteChromeFromData() {
  const sc = getSiteCopy();
  const setText = (id, val) => {
    if (!val) return;
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText("header-brand-name", sc.brandName);
  setText("header-brand-sub", sc.brandSubHeader);
  setText("footer-brand-title", sc.brandName);
  setText("footer-brand-sub", sc.brandSubFooter);
  setText("footer-meta-dept", sc.footerDept);
  setText("footer-meta-rooms", sc.footerRooms);
  setText("footer-meta-addr", sc.footerAddress);
  setText("footer-copy-text", sc.footerCopyright);
  const email = (getLabData().location && getLabData().location.email) || (getLabData().pi && getLabData().pi.email);
  const emailEl = document.getElementById("footer-contact-email");
  if (email && emailEl) {
    emailEl.textContent = email;
    emailEl.setAttribute("href", `mailto:${email}`);
  }
}
