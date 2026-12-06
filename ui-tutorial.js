// ui-tutorial.js
// Renders a top-bar "i" (Info) button that illuminates each explained UI area
// with a pulsing attention glow and corner "i" beacon pin. Hovering or clicking
// any glowing area reveals its explanation popup, capped at 2 open popups on
// desktop (1 on mobile) so callouts never stack or overlap.

import { appState } from "./state.js";
import { applyThemeToImages } from "./theme-manager.js";

let isTutorialActive = false;
let openCalloutKeys = []; // Ordered list of currently open popup keys (oldest first)
let globalListenersAttached = false;
let repositionScheduled = false;

function getMaxOpenPopups() {
  if (typeof window === "undefined") return 2;
  return window.innerWidth < 768 ? 1 : 2;
}

/**
 * Renders the top-bar "i" Info toggle button.
 */
export function renderHeaderInfoButton(container) {
  if (!container) return;

  container.innerHTML = `
    <button type="button" id="toggle-info-tour-btn"
      aria-pressed="${isTutorialActive ? "true" : "false"}"
      title="${isTutorialActive ? "Turn Off Section Info Glow" : "Highlight Sections & Show Info Tips"}"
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

/**
 * Toggles Info Glow mode on or off.
 */
export function toggleTutorialOverlays() {
  isTutorialActive = !isTutorialActive;
  openCalloutKeys = [];
  const slot = document.getElementById("info-tour-btn-slot");
  if (slot) renderHeaderInfoButton(slot);
  syncTutorialOverlays(appState);
}

/**
 * Turns off Info Glow mode and cleans up all glows, beacons, and popups.
 */
export function closeTutorialOverlays() {
  isTutorialActive = false;
  openCalloutKeys = [];
  clearAllGlowTargets();
  removeOverlayLayer();
  const slot = document.getElementById("info-tour-btn-slot");
  if (slot) renderHeaderInfoButton(slot);
}

/**
 * Opens a specific section's popup while enforcing the 2-popup (1 on mobile) cap.
 */
function activateCalloutKey(key) {
  if (!isTutorialActive || !key) return;
  const maxPopups = getMaxOpenPopups();

  // If already the newest open popup, no need to re-render
  if (openCalloutKeys[openCalloutKeys.length - 1] === key) {
    return;
  }

  const nextKeys = openCalloutKeys.filter((k) => k !== key);
  nextKeys.push(key);

  while (nextKeys.length > maxPopups) {
    nextKeys.shift();
  }

  openCalloutKeys = nextKeys;
  renderOpenPopupsAndBeacons(appState);
}

/**
 * Dismisses a single popup without turning off Info Glow mode.
 */
function dismissCalloutKey(key) {
  openCalloutKeys = openCalloutKeys.filter((k) => k !== key);
  renderOpenPopupsAndBeacons(appState);
}

/**
 * Returns the target definitions for the currently active view.
 */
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
        selector: "#session1-readiness-box",
        title: "Session 1 Readiness & Live Counts",
        text: "This is the Readiness area where your progress is tracked. Click any milestone to jump straight to that sheet, or view live counts once ready."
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
        selector: "#campaign-chapters-nav",
        title: "4-Phase Campaign Tome",
        text: "Navigate your campaign in 4 progressive phases—from Phase I (The Spark & Story) through Phase IV (At the Table)."
      },
      {
        key: "ws-stepper-override",
        selector: ".rpg-progression-stepper",
        title: "Step Trail & Manual DM Override",
        text: "Move step-by-step through sections here, or manually override a section's status (Auto / ✓ Ready / ! Incomplete) and leave yourself a reminder note for why you overrode it."
      },
      {
        key: "ws-view-modes",
        selector: "#toggle-bulk-edit-btn",
        title: "Formatted Cards & Read Tome",
        text: "Toggle between scannable formatted cards and raw edit boxes, or click Read Tome / PDF to view and export the whole campaign."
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
        text: "Click any campaign card to enter its 4-Phase Campaign Planner workspace."
      },
      {
        key: "camp-settings",
        selector: "#open-global-settings-btn",
        title: "Guide & Theme Settings",
        text: "Customize your Campaign Muse guide personality, prompt order, or switch between Stone (Dark) and Parchment (Light) themes."
      }
    ];
  }

  return [
    {
      key: "sys-new",
      selector: "#open-new-system-modal",
      title: "Create a Game System",
      text: "Create a ruleset folder (such as D&D 5e, Daggerheart, or System-Agnostic) to organize your campaigns."
    },
    {
      key: "sys-card",
      selector: ".system-card",
      title: "Select a Game System",
      text: "Click a Game System card to browse or create campaigns tailored to that ruleset."
    },
    {
      key: "sys-settings",
      selector: "#open-global-settings-btn",
      title: "RealmForge Settings",
      text: "Customize your Campaign Muse personality, prep order, or Stone / Parchment visual theme anytime."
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

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isTutorialActive) {
      closeTutorialOverlays();
    }
  });

  // Hovering over any glowing target area opens its popup
  document.addEventListener(
    "mouseover",
    (e) => {
      if (!isTutorialActive) return;
      if (e.target.closest("#realmforge-info-tutorial-layer") || e.target.closest("#realmforge-info-tutorial-bar")) {
        return;
      }
      const glowTarget = e.target.closest(".rpg-info-glow-target");
      if (glowTarget && glowTarget.dataset.infoTargetKey) {
        activateCalloutKey(glowTarget.dataset.infoTargetKey);
      }
    },
    true
  );

  // Clicking/tapping any glowing target area opens its popup
  document.addEventListener(
    "click",
    (e) => {
      if (!isTutorialActive) return;
      if (
        e.target.closest("#toggle-info-tour-btn") ||
        e.target.closest("#realmforge-info-tutorial-layer") ||
        e.target.closest("#realmforge-info-tutorial-bar")
      ) {
        return;
      }
      const glowTarget = e.target.closest(".rpg-info-glow-target");
      if (glowTarget && glowTarget.dataset.infoTargetKey) {
        activateCalloutKey(glowTarget.dataset.infoTargetKey);
      }
    },
    true
  );
}

/**
 * Synchronizes the attention glow on target sections and renders the active
 * beacons and open popups (strictly capped at 2 on desktop, 1 on mobile).
 */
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

  // Trim openCalloutKeys if viewport narrowed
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

    // Idempotent class updates so MutationObserver in main.js does not loop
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

  // Remove glow from any stale elements no longer in definitions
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

  // 1. Place small clickable/hoverable "i" beacon pins on each glowing area
  activeTargets.forEach(({ def, rect, isSelected }) => {
    const beacon = document.createElement("button");
    beacon.type = "button";
    beacon.className = `rpg-info-beacon-pin pointer-events-auto ${isSelected ? "is-open" : ""}`;
    beacon.dataset.beaconKey = def.key;
    beacon.title = `Show info: ${def.title}`;
    beacon.setAttribute("aria-label", `Show info: ${def.title}`);
    beacon.textContent = "i";

    const pinLeft = Math.max(10, Math.min(window.innerWidth - 30, rect.right - 12));
    const pinTop = Math.max(62, Math.min(window.innerHeight - 54, rect.top - 8));
    beacon.style.left = `${Math.round(pinLeft)}px`;
    beacon.style.top = `${Math.round(pinTop)}px`;

    beacon.addEventListener("mouseenter", () => activateCalloutKey(def.key));
    beacon.addEventListener("click", (e) => {
      e.stopPropagation();
      if (openCalloutKeys.includes(def.key)) {
        dismissCalloutKey(def.key);
      } else {
        activateCalloutKey(def.key);
      }
    });

    layer.appendChild(beacon);
  });

  // 2. Render only the currently selected popups (max 2 on desktop, 1 on mobile)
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

    // Prevent the 2 open popups from overlapping each other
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

  // 3. Bottom instruction & close pill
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
      <span class="truncate">Hover or click any glowing area (${visibleOpenCount}/${maxPopups} open)</span>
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
