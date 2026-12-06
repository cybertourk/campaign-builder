// ui-tutorial.js
// Renders a top-bar "i" (Info) button that toggles compact, context-aware tutorial
// callout boxes positioned directly above each visible section of the active screen.

import { appState } from "./state.js";
import { applyThemeToImages } from "./theme-manager.js";

let isTutorialActive = false;
let dismissedTargetKeys = new Set();
let listenersAttached = false;
let repositionScheduled = false;

/**
 * Renders the circular/RPG "i" Info toggle button in the top navigation bar.
 */
export function renderHeaderInfoButton(container) {
  if (!container) return;

  container.innerHTML = `
    <button type="button" id="toggle-info-tour-btn"
      aria-pressed="${isTutorialActive ? "true" : "false"}"
      title="${isTutorialActive ? "Hide Section Info Callouts" : "Show Section Info Callouts"}"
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
 * Toggles the on-screen section tutorial callout boxes on or off.
 */
export function toggleTutorialOverlays() {
  isTutorialActive = !isTutorialActive;
  if (isTutorialActive) {
    dismissedTargetKeys.clear();
  }
  const slot = document.getElementById("info-tour-btn-slot");
  if (slot) renderHeaderInfoButton(slot);
  syncTutorialOverlays(appState);
}

/**
 * Closes all tutorial callouts and resets the Info button state.
 */
export function closeTutorialOverlays() {
  isTutorialActive = false;
  dismissedTargetKeys.clear();
  removeOverlayLayer();
  const slot = document.getElementById("info-tour-btn-slot");
  if (slot) renderHeaderInfoButton(slot);
}

/**
 * Builds the list of section callouts relevant to the currently visible view.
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
        text: "Answer one fun worldbuilding prompt at a time (with Round 1 Foundations and Round 2 Deep Dive) and your answers auto-save into the right chapter."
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
        text: "Populated fields display as clean formatted cards (click any card to edit), or click Read Tome / PDF to view and export the whole campaign."
      },
      {
        key: "ws-main-sheet",
        selector: "#chapter-main-pane",
        title: "Active Chapter Workbook",
        text: "Fill out the active section here and click Save in the top-right corner of the sheet to sync changes to your cloud campaign."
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

  // Default: Game Systems view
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

function removeOverlayLayer() {
  document.getElementById("realmforge-info-tutorial-layer")?.remove();
  document.getElementById("realmforge-info-tutorial-bar")?.remove();
}

function wireGlobalRepositionListeners() {
  if (listenersAttached || typeof window === "undefined") return;
  listenersAttached = true;

  const scheduleReposition = () => {
    if (!isTutorialActive || repositionScheduled) return;
    repositionScheduled = true;
    requestAnimationFrame(() => {
      repositionScheduled = false;
      if (isTutorialActive) {
        syncTutorialOverlays(appState);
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
}

/**
 * Synchronizes the little popup tutorial boxes above each visible section
 * whenever the UI renders, scrolls, or resizes.
 */
export function syncTutorialOverlays(state = appState) {
  wireGlobalRepositionListeners();

  if (!isTutorialActive) {
    removeOverlayLayer();
    return;
  }

  const definitions = getCalloutDefinitionsForView(state);
  const visibleTargets = [];

  definitions.forEach((def) => {
    if (dismissedTargetKeys.has(def.key)) return;
    const el = document.querySelector(def.selector);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    // Skip targets scrolled completely out of the vertical viewport
    if (rect.bottom < 56 || rect.top > window.innerHeight - 24) return;
    visibleTargets.push({ def, el, rect });
  });

  removeOverlayLayer();

  const layer = document.createElement("div");
  layer.id = "realmforge-info-tutorial-layer";
  layer.className = "fixed inset-0 z-40 pointer-events-none";
  document.body.appendChild(layer);

  const placedRects = [];
  const topSafeEdge = 68;
  const bottomSafeEdge = window.innerHeight - 58;

  visibleTargets.forEach(({ def, rect }) => {
    const box = document.createElement("div");
    box.className = "rpg-info-callout pointer-events-auto";
    box.dataset.calloutKey = def.key;
    box.innerHTML = `
      <div class="flex items-start justify-between gap-2 mb-1">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="rpg-info-letter-badge is-mini" aria-hidden="true">i</span>
          <span class="font-rpg-display text-xs font-bold text-amber-200 truncate">${escapeHtml(def.title)}</span>
        </div>
        <button type="button" data-dismiss-callout="${escapeHtml(def.key)}" title="Dismiss this tip"
          class="dismiss-info-callout-btn text-slate-400 hover:text-white text-xs leading-none px-1 py-0.5 rounded">
          ✕
        </button>
      </div>
      <p class="text-[11px] sm:text-xs text-slate-100 leading-relaxed">${escapeHtml(def.text)}</p>
      <div class="rpg-info-callout-arrow" aria-hidden="true"></div>
    `;

    layer.appendChild(box);

    // Measure rendered dimensions so we can place it cleanly above the target area
    const boxRect = box.getBoundingClientRect();
    const boxW = boxRect.width || 270;
    const boxH = boxRect.height || 96;

    const targetCenterX = rect.left + Math.min(rect.width, 320) * 0.45;
    let left = Math.max(12, Math.min(window.innerWidth - boxW - 12, targetCenterX - boxW * 0.4));

    // Prefer positioning directly ABOVE the target area; flip below if near top bar
    let placeAbove = rect.top - boxH - 12 >= topSafeEdge;
    let top = placeAbove ? rect.top - boxH - 10 : Math.min(bottomSafeEdge - boxH, rect.bottom + 10);

    // Light collision avoidance so adjacent callouts don't stack on top of one another
    for (const prev of placedRects) {
      const horizOverlap = left < prev.right + 8 && left + boxW > prev.left - 8;
      const vertOverlap = top < prev.bottom + 8 && top + boxH > prev.top - 8;
      if (horizOverlap && vertOverlap) {
        if (placeAbove && top - (boxH + 10) >= topSafeEdge) {
          top = prev.top - boxH - 10;
        } else if (prev.bottom + 10 + boxH <= bottomSafeEdge) {
          top = prev.bottom + 10;
          placeAbove = false;
        } else if (prev.right + 12 + boxW <= window.innerWidth - 12) {
          left = prev.right + 12;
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

  // Wire individual dismiss buttons
  layer.querySelectorAll(".dismiss-info-callout-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const key = btn.getAttribute("data-dismiss-callout");
      if (key) {
        dismissedTargetKeys.add(key);
        syncTutorialOverlays(state);
      }
    });
  });

  // Floating bottom control bar to close all tips at once
  const bar = document.createElement("div");
  bar.id = "realmforge-info-tutorial-bar";
  bar.className =
    "fixed bottom-3 left-1/2 -translate-x-1/2 z-50 rpg-panel rounded-full px-4 py-2 flex items-center gap-3 shadow-2xl text-xs";
  bar.innerHTML = `
    <span class="flex items-center gap-1.5 font-semibold text-amber-200">
      <span class="rpg-info-letter-badge is-mini" aria-hidden="true">i</span>
      <span>Section Info Active (${visibleTargets.length})</span>
    </span>
    <button type="button" id="close-all-info-tips-btn"
      class="rpg-btn-primary text-[11px] px-3 py-1 rounded-full font-semibold">
      Close Tips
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
