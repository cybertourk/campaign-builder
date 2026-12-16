// ui-tutorial.js
// Renders a top-bar "i" (Info) button that illuminates each explained UI area
// with a pulsing attention glow and a clickable corner "i" circle button.
// Supports both the 2-column Campaign Tome sidebar and Simple UI's slim right-edge dock.

import { appState } from "./state.js";
import { applyThemeToImages } from "./theme-manager.js";

let isTutorialActive = false;
let openCalloutKeys = [];
let globalListenersAttached = false;
let repositionScheduled = false;

function getMaxOpenPopups() {
  if (typeof window === "undefined") return 2;
  return window.innerWidth < 768 ? 1 : 2;
}

export function renderHeaderInfoButton(container) {
  if (!container) return;

  container.innerHTML = `
    <button type="button" id="toggle-info-tour-btn"
      aria-pressed="${isTutorialActive ? "true" : "false"}"
      title="${isTutorialActive ? "Turn Off Section Info Glow" : "Highlight Sections & Show Info Circles"}"
      class="rpg-btn-secondary text-xs px-2.5 sm:px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 ${
        isTutorialActive ? "rpg-info-btn-active" : ""
      }">
      <span class="rpg-info-letter-badge" aria-hidden="true">i</span>
      <span class="hidden md:inline">Info</span>
    </button>
  `;

  container.querySelector("#toggle-info-tour-btn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleTutorialOverlays();
  });
}

export function toggleTutorialOverlays() {
  isTutorialActive = !isTutorialActive;
  openCalloutKeys = [];
  const slot = document.getElementById("info-tour-btn-slot");
  if (slot) renderHeaderInfoButton(slot);
  syncTutorialOverlays(appState);
}

export function closeTutorialOverlays() {
  isTutorialActive = false;
  openCalloutKeys = [];
  clearAllGlowTargets();
  removeOverlayLayer();
  const slot = document.getElementById("info-tour-btn-slot");
  if (slot) renderHeaderInfoButton(slot);
}

function activateCalloutKey(key) {
  if (!isTutorialActive || !key) return;
  const maxPopups = getMaxOpenPopups();

  const nextKeys = openCalloutKeys.filter((k) => k !== key);
  nextKeys.push(key);

  while (nextKeys.length > maxPopups) {
    nextKeys.shift();
  }

  openCalloutKeys = nextKeys;
  renderOpenPopupsAndBeacons(appState);
}

function dismissCalloutKey(key) {
  openCalloutKeys = openCalloutKeys.filter((k) => k !== key);
  renderOpenPopupsAndBeacons(appState);
}

function getCalloutDefinitionsForView(state) {
  const isReaderOpen = Boolean(document.getElementById("campaign-tome-printable"));

  if (state.currentView === "workspace" && state.activeCampaign && isReaderOpen) {
    return [
      {
        key: "reader-exit",
        selector: "#exit-reader-mode-btn",
        title: "Return to Editor",
        text: "Click here anytime to switch back to the interactive chapter editor."
      },
      {
        key: "reader-pdf",
        selector: "#export-campaign-pdf-btn",
        title: "Direct PDF Export",
        text: "Compiles all populated chapters into a clean multi-page PDF book and downloads it straight to your device."
      },
      {
        key: "reader-toc",
        selector: ".reader-toc",
        title: "Interactive Table of Contents",
        text: "Jump directly to any populated chapter—and click any highlighted Codex term in the text to open its dossier."
      }
    ];
  }

  if (state.currentView === "workspace" && state.activeCampaign) {
    return [
      {
        key: "ws-readiness",
        selector: "#session1-readiness-box, #simple-readiness-toggle-btn",
        title: "Session 1 Readiness & Live Counts",
        text: "This is the Readiness area where your progress is tracked. Click any milestone to jump straight to that sheet, or view live counts once ready."
      },
      {
        key: "ws-bookmarks",
        selector: "#sidebar-bookmarks-todo-box",
        title: "Bookmarks & To-Do List",
        text: "Click inside any text box and hit Bookmark (or Alt+B) to drop a titled, date-stamped reminder. Click any bookmark here (or in the top bar) to jump right back to that exact spot!"
      },
      {
        key: "ws-top-bookmarks",
        selector: "#top-bookmarks-todo-btn",
        title: "Quick Bookmarks & To-Do",
        text: "Open your campaign's full Bookmarks & To-Do reminder list from anywhere in the workspace."
      },
      {
        key: "ws-top-reader",
        selector: "#open-reader-mode-btn",
        title: "Read-Only Campaign Tome & PDF",
        text: "Switch to a clean book view of all populated chapters and export your entire campaign as a formatted multi-page PDF."
      },
      {
        key: "ws-guide",
        selector: "#open-guide-interview-btn",
        title: "Guide Me (Campaign Muse)",
        text: "Answer one worldbuilding prompt at a time (Round 1 Foundations & Round 2 Deep Dive) and your answers auto-save into the right chapter."
      },
      {
        key: "ws-codex",
        selector: "#open-codex-directory-btn",
        title: "Campaign Codex",
        text: "This is the Campaign Codex where your linked codex entries can be viewed. Highlight any name in your notes and right-click (or press Ctrl+Shift+C) to define & link it!"
      },
      {
        key: "ws-chapters",
        selector: "#campaign-chapters-nav, #simple-right-dock",
        title: "Campaign Chapters Navigation",
        text: "Switch seamlessly between all 12 campaign chapters—via the 4-Phase Campaign Tome sidebar or Simple UI's slim right-edge icon dock."
      },
      {
        key: "ws-stepper-override",
        selector: ".rpg-progression-stepper",
        title: "Step Trail & Manual DM Override",
        text: "Move step-by-step through sections here, or manually override a section's status (Auto / ✓ Ready / ! Incomplete) and leave yourself a reminder note for why you overrode it."
      },
      {
        key: "ws-user-settings",
        selector: "#open-user-settings-btn",
        title: "User Settings & GM Profile",
        text: "Open User Settings to switch between Stone, Parchment, and Simple UI Focused Layout, change Campaign Muse personality, adjust table text size, download or restore a JSON backup, or sign out."
      },
      {
        key: "ws-main-sheet",
        selector: "#chapter-main-pane > div:first-child",
        title: "Active Chapter Workbook & Save",
        text: "Fill out the active section below and click Save here in the top-right corner to sync your work to the cloud."
      }
    ];
  }

  if (state.currentView === "campaigns" && state.activeSystem) {
    return [
      {
        key: "camp-new",
        selector: "#open-new-campaign-modal",
        title: "Create a Campaign",
        text: "Start a new campaign or chronicle inside this Game System with its own world, cast, quests, and session logs."
      },
      {
        key: "camp-card",
        selector: ".campaign-card",
        title: "Open Campaign Tome",
        text: "Click any campaign card to enter its Campaign Planner workspace."
      },
      {
        key: "camp-settings",
        selector: "#open-user-settings-btn",
        title: "User Settings & GM Profile",
        text: "Customize your Campaign Muse guide personality, switch between Stone, Parchment, and Simple UI Focused Layout, edit your GM name, or sign out."
      }
    ];
  }

  return [
    {
      key: "sys-new",
      selector: "#open-new-system-modal",
      title: "Create a Game System",
      text: "Create a ruleset folder (such as D&D 5e, Pathfinder 1e, Daggerheart, or System-Agnostic) to organize your campaigns."
    },
    {
      key: "sys-card",
      selector: ".system-card",
      title: "Select a Game System",
      text: "Click a Game System card to browse or create campaigns tailored to that ruleset."
    },
    {
      key: "sys-settings",
      selector: "#open-user-settings-btn",
      title: "User Settings & GM Profile",
      text: "Open User Settings to switch Stone, Parchment, and Simple UI Focused Layout, customize your Campaign Muse personality, download or restore a JSON backup, or sign out."
    }
  ];
}

function clearAllGlowTargets() {
  if (typeof document === "undefined") return;
  document.querySelectorAll(".rpg-info-glow-target").forEach((el) => {
    el.classList.remove("rpg-info-glow-target", "is-info-selected");
    delete el.dataset.infoTargetKey;
  });
}

function removeOverlayLayer() {
  if (typeof document === "undefined") return;
  document.getElementById("realmforge-info-tutorial-layer")?.remove();
  document.getElementById("realmforge-info-tutorial-bar")?.remove();
}

function wireGlobalTutorialListeners() {
  if (globalListenersAttached || typeof window === "undefined") return;
  globalListenersAttached = true;

  const scheduleReposition = () => {
    if (!isTutorialActive || repositionScheduled) return;
    repositionScheduled = true;
    requestAnimationFrame(() => {
      repositionScheduled = false;
      if (isTutorialActive) {
        renderOpenPopupsAndBeacons(appState);
      }
    });
  };

  window.addEventListener("resize", scheduleReposition);
  window.addEventListener("scroll", scheduleReposition, { passive: true });
  document.addEventListener("scroll", scheduleReposition, { passive: true, capture: true });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isTutorialActive) {
      closeTutorialOverlays();
    }
  });
}

export function syncTutorialOverlays(state = appState) {
  wireGlobalTutorialListeners();

  if (!isTutorialActive) {
    clearAllGlowTargets();
    removeOverlayLayer();
    return;
  }

  renderOpenPopupsAndBeacons(state);
}

function renderOpenPopupsAndBeacons(state) {
  const definitions = getCalloutDefinitionsForView(state);
  const maxPopups = getMaxOpenPopups();

  while (openCalloutKeys.length > maxPopups) {
    openCalloutKeys.shift();
  }

  const activeTargets = [];
  const validKeySet = new Set();

  definitions.forEach((def) => {
    const el = document.querySelector(def.selector);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    validKeySet.add(def.key);
    const isSelected = openCalloutKeys.includes(def.key);

    if (!el.classList.contains("rpg-info-glow-target")) {
      el.classList.add("rpg-info-glow-target");
    }
    if (el.dataset.infoTargetKey !== def.key) {
      el.dataset.infoTargetKey = def.key;
    }
    if (isSelected && !el.classList.contains("is-info-selected")) {
      el.classList.add("is-info-selected");
    } else if (!isSelected && el.classList.contains("is-info-selected")) {
      el.classList.remove("is-info-selected");
    }

    if (rect.bottom >= 54 && rect.top <= window.innerHeight - 20) {
      activeTargets.push({ def, el, rect, isSelected });
    }
  });

  document.querySelectorAll(".rpg-info-glow-target").forEach((el) => {
    if (!validKeySet.has(el.dataset.infoTargetKey)) {
      el.classList.remove("rpg-info-glow-target", "is-info-selected");
      delete el.dataset.infoTargetKey;
    }
  });

  removeOverlayLayer();

  const layer = document.createElement("div");
  layer.id = "realmforge-info-tutorial-layer";
  layer.className = "fixed inset-0 z-40 pointer-events-none";
  document.body.appendChild(layer);

  activeTargets.forEach(({ def, rect, isSelected }) => {
    const beacon = document.createElement("button");
    beacon.type = "button";
    beacon.className = `rpg-info-beacon-pin pointer-events-auto ${isSelected ? "is-open" : ""}`;
    beacon.dataset.beaconKey = def.key;
    beacon.title = isSelected ? `Hide info: ${def.title}` : `Click for info: ${def.title}`;
    beacon.setAttribute("aria-label", `Toggle info: ${def.title}`);
    beacon.textContent = "i";

    const pinLeft = Math.max(10, Math.min(window.innerWidth - 30, rect.right - 12));
    const pinTop = Math.max(62, Math.min(window.innerHeight - 54, rect.top - 8));
    beacon.style.left = `${Math.round(pinLeft)}px`;
    beacon.style.top = `${Math.round(pinTop)}px`;

    beacon.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (openCalloutKeys.includes(def.key)) {
        dismissCalloutKey(def.key);
      } else {
        activateCalloutKey(def.key);
      }
    });

    layer.appendChild(beacon);
  });

  const placedRects = [];
  const topSafeEdge = 68;
  const bottomSafeEdge = window.innerHeight - 62;

  openCalloutKeys.forEach((key) => {
    const targetObj = activeTargets.find((t) => t.def.key === key);
    if (!targetObj) return;
    const { def, rect } = targetObj;

    const box = document.createElement("div");
    box.className = "rpg-info-callout pointer-events-auto";
    box.dataset.calloutKey = def.key;
    box.innerHTML = `
      <div class="flex items-start justify-between gap-2 mb-1">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="rpg-info-letter-badge is-mini" aria-hidden="true">i</span>
          <span class="font-rpg-display text-xs font-bold text-amber-200 truncate">${escapeHtml(def.title)}</span>
        </div>
        <button type="button" data-dismiss-callout="${escapeHtml(def.key)}" title="Close tip"
          class="dismiss-info-callout-btn text-slate-400 hover:text-white text-xs leading-none px-1 py-0.5 rounded">
          ✕
        </button>
      </div>
      <p class="text-[11px] sm:text-xs text-slate-100 leading-relaxed">${escapeHtml(def.text)}</p>
      <div class="rpg-info-callout-arrow" aria-hidden="true"></div>
    `;

    layer.appendChild(box);

    const boxRect = box.getBoundingClientRect();
    const boxW = boxRect.width || 295;
    const boxH = boxRect.height || 98;

    const targetCenterX = rect.left + Math.min(rect.width, 340) * 0.45;
    let left = Math.max(12, Math.min(window.innerWidth - boxW - 12, targetCenterX - boxW * 0.4));

    let placeAbove = rect.top - boxH - 12 >= topSafeEdge;
    let top = placeAbove ? rect.top - boxH - 10 : Math.min(bottomSafeEdge - boxH, rect.bottom + 10);

    for (const prev of placedRects) {
      const horizOverlap = left < prev.right + 10 && left + boxW > prev.left - 10;
      const vertOverlap = top < prev.bottom + 10 && top + boxH > prev.top - 10;
      if (horizOverlap && vertOverlap) {
        if (prev.bottom + 12 + boxH <= bottomSafeEdge) {
          top = prev.bottom + 12;
          placeAbove = false;
        } else if (prev.top - boxH - 12 >= topSafeEdge) {
          top = prev.top - boxH - 12;
          placeAbove = true;
        } else if (prev.right + 14 + boxW <= window.innerWidth - 12) {
          left = prev.right + 14;
        }
      }
    }

    top = Math.max(topSafeEdge, Math.min(bottomSafeEdge - boxH, top));
    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(top)}px`;

    if (!placeAbove) {
      box.classList.add("is-below");
    }

    const arrowEl = box.querySelector(".rpg-info-callout-arrow");
    if (arrowEl) {
      const arrowOffset = Math.max(18, Math.min(boxW - 24, rect.left + Math.min(rect.width * 0.35, 90) - left));
      arrowEl.style.left = `${Math.round(arrowOffset)}px`;
    }

    placedRects.push({
      left,
      top,
      right: left + boxW,
      bottom: top + boxH
    });
  });

  layer.querySelectorAll(".dismiss-info-callout-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const key = btn.getAttribute("data-dismiss-callout");
      if (key) dismissCalloutKey(key);
    });
  });

  const visibleOpenCount = openCalloutKeys.filter((k) =>
    activeTargets.some((t) => t.def.key === k)
  ).length;

  const bar = document.createElement("div");
  bar.id = "realmforge-info-tutorial-bar";
  bar.className =
    "fixed bottom-3 left-1/2 -translate-x-1/2 z-50 rpg-panel rounded-full px-4 py-2 flex items-center gap-3 shadow-2xl text-xs max-w-[95vw]";
  bar.innerHTML = `
    <span class="flex items-center gap-1.5 font-semibold text-amber-200 truncate">
      <span class="rpg-info-letter-badge is-mini" aria-hidden="true">i</span>
      <span class="truncate">Click any glowing "i" circle for info (${visibleOpenCount}/${maxPopups} open)</span>
    </span>
    <button type="button" id="close-all-info-tips-btn"
      class="rpg-btn-primary text-[11px] px-3 py-1 rounded-full font-semibold shrink-0">
      Done
    </button>
  `;
  document.body.appendChild(bar);
  applyThemeToImages(bar);

  bar.querySelector("#close-all-info-tips-btn")?.addEventListener("click", () => {
    closeTutorialOverlays();
  });
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
