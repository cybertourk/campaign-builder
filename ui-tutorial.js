// ui-tutorial.js
// Renders a top-bar "i" (Info) button that illuminates each explained UI area
// with a pulsing attention glow and a clickable corner "i" circle button.
// Supports the top-bar GM Tools popup menu and the 2-column Campaign Tome sidebar
// across Stone, Parchment, and Simple UI themes.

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
  const isAtlasOpen = Boolean(document.getElementById("atlas-root-wrapper"));
  const isWebOpen = Boolean(document.getElementById("web-root-wrapper"));
  const isTimelineOpen = Boolean(document.getElementById("rf-timeline-shell"));

  if (state.currentView === "workspace" && state.activeCampaign && isReaderOpen) {
    return [
      {
        key: "reader-exit",
        selector: "#exit-reader-mode-btn",
        title: "Return to Editor",
        text: "Click here anytime to switch back to the interactive chapter editor."
      },
      {
        key: "reader-media",
        selector: "#reader-toggle-media",
        title: "Include Maps & Portraits",
        text: "Toggle whether character portraits, battle maps, and Interactive Atlas map snapshots appear in your Read-Only Tome and exported PDF."
      },
      {
        key: "reader-pdf",
        selector: "#export-campaign-pdf-btn",
        title: "Direct PDF Export",
        text: "Compiles all populated chapters—including Interactive Atlas maps, pins, and routes—into a clean multi-page PDF and downloads it to your device."
      },
      {
        key: "reader-toc",
        selector: ".reader-toc",
        title: "Interactive Table of Contents",
        text: "Jump directly to any populated chapter—and click any highlighted Codex term in the text to open its full dossier."
      }
    ];
  }

  if (state.currentView === "workspace" && state.activeCampaign) {
    const workspaceCallouts = [
      {
        key: "ws-gm-tools",
        selector: "#gm-tools-toggle-btn",
        title: "GM Tools & ★ Notifications",
        text: "Opens your Session 1 Readiness milestones, DM-flagged Incomplete areas, Bookmarks & To-Do list, Guide Me (Prompts), Campaign Codex, Relationship Web, Interactive Timeline, and Read Tome / PDF Export."
      },
      {
        key: "ws-sidebar-toggle-desktop",
        selector: "#toggle-desktop-sidebar-btn",
        title: "Hide / Show Chapters Sidebar",
        text: "Collapse the left chapters panel whenever you want the main chapter workbook to expand across the full screen width."
      },
      {
        key: "ws-sidebar-toggle-mobile",
        selector: "#toggle-mobile-chapters-btn",
        title: "Chapters Drawer Menu",
        text: "Tap to open the slide-over 4-Phase Campaign Tome drawer and jump to any of the 12 chapters on phones or tablets."
      },
      {
        key: "ws-chapters",
        selector: "#campaign-chapters-nav",
        title: "4-Phase Campaign Tome Sidebar",
        text: "Navigate across all 12 campaign chapters organized from big-picture story to at-the-table tools. Active sections show counts and readiness checkmarks."
      },
      {
        key: "ws-mobile-sections",
        selector: "#mobile-section-pills",
        title: "Quick Section Switcher",
        text: "Swipe and tap to jump between sections inside the current chapter without opening the Chapters menu."
      },
      {
        key: "ws-stepper-override",
        selector: "#dm-section-status-toggle",
        title: "DM Section Status & Reminder Note",
        text: "Click to manually override this section's readiness status (Auto / ✓ Ready / ! Incomplete) and leave yourself a private reminder note."
      },
      {
        key: "ws-user-settings",
        selector: "#open-user-settings-btn",
        title: "User Settings & GM Profile",
        text: "Switch between Stone, Parchment, and Simple UI, pick your Campaign Muse persona, adjust table text size, download or restore a JSON vault backup, or sign out."
      },
      {
        key: "ws-prompt-banner",
        selector: "#workspace-prompt-banner-slot > div",
        title: "Campaign Muse Guided Prompt",
        text: "Suggests your next quick worldbuilding question and auto-saves answers straight into the matching chapter. You can hide this banner anytime in User Settings."
      }
    ];

    if (isAtlasOpen) {
      workspaceCallouts.push(
        {
          key: "atlas-maps",
          selector: "#atlas-map-switcher-group",
          title: "Multi-Map Switcher & Sub-Maps",
          text: "Switch between your overland world map and regional, city, or dungeon sub-maps—or click + New Map to add another map image URL."
        },
        {
          key: "atlas-tools",
          selector: "#atlas-mode-toolbar",
          title: "Map Tools: Pan, Pin, Route & Sticker",
          text: "Pan: drag to move (pinch/scroll to zoom) and click pins to open their Codex Dossier. Pin: drop Codex-linked markers. Route: plot paths & measure travel ETA. Sticker: place & drag custom map icons."
        },
        {
          key: "atlas-routes-layer",
          selector: "#atlas-toggle-layers-btn",
          title: "Saved Routes Layer",
          text: "Toggle saved travel routes on or off for this map and review each route's measured distance and estimated travel time."
        },
        {
          key: "atlas-settings",
          selector: "#atlas-toggle-settings-btn",
          title: "Map Image, Scale & Grid Settings",
          text: "Change the map image URL, calibrate pixel-to-distance scale (e.g., 50 px = 10 Miles), customize distance units, or toggle the coordinate grid overlay."
        },
        {
          key: "atlas-fullscreen",
          selector: "#atlas-fullscreen-btn",
          title: "Full-Screen Atlas View",
          text: "Expand the Interactive Atlas to fill your entire screen for tabletop play. Press Esc or click again to exit."
        },
        {
          key: "atlas-drawing-hud",
          selector: "#atlas-drawing-hud",
          title: "Live Route Drawing & Travel ETA",
          text: "Click or tap points along the map to measure distance live. Mark intermediate camp stops, undo points, or click Finish & Save Route to calculate travel time by mode, pace, and terrain."
        }
      );
    } else if (isWebOpen) {
      workspaceCallouts.push(
        {
          key: "web-switcher",
          selector: "#web-switcher-group",
          title: "Multiple Relationship Webs",
          text: "Create separate webs for different arcs, courts, or regions—switch between them, rename, or delete a web without touching your underlying Codex entries."
        },
        {
          key: "web-tools",
          selector: "#web-toggle-tools-btn",
          title: "Web Tools: Entities, Groups & Ties",
          text: "Open Web Tools to search & add entities from your Codex (or quick-create new ones), group members inside Factions, Locations, or Deities, and forge Ally, Enemy, Affiliated, Debt, or Family links."
        },
        {
          key: "web-direction",
          selector: "#web-direction-btn",
          title: "Layout Flow Direction",
          text: "Toggle the graph between Top → Down hierarchy view and Left → Right timeline/flow view."
        },
        {
          key: "web-sync",
          selector: "#web-sync-btn",
          title: "Sync with Campaign Codex",
          text: "Re-syncs nodes if you renamed or reordered entries in your chapters and removes any deleted orphans cleanly."
        },
        {
          key: "web-stage",
          selector: "#web-stage-canvas",
          title: "Interactive Relationship Canvas",
          text: "Click any node to open its Codex Dossier, click +/- on a Faction or Location to expand or collapse its members, drag to pan, and use +/- or Ctrl+Scroll to zoom."
        },
        {
          key: "web-fullscreen",
          selector: "#web-fullscreen-btn",
          title: "Full-Screen Web View",
          text: "Expand the Relationship Web across your whole screen when navigating sprawling faction intrigue. Press Esc or click again to exit."
        }
      );
    } else if (isTimelineOpen) {
      workspaceCallouts.push(
        {
          key: "tl-add",
          selector: "#tl-add-event-btn",
          title: "Add Event or Age Codex Entries",
          text: "Create Events or Ages using any custom calendar (e.g., Month '1 Alturiak', Day, Year) with Beginning and End dates. Entries auto-plot by Year → Month # → Day and link in your Codex."
        },
        {
          key: "tl-viewport",
          selector: "#rf-timeline-shell",
          title: "Pan & Zoom Horizontal Timeline",
          text: "Drag left or right to pan across history, scroll or use + / − to zoom down to individual months and days, click any Age bar to open its Codex dossier with all events inside it, or scrub along the minimap."
        }
      );
    } else {
      workspaceCallouts.push(
        {
          key: "ws-main-sheet",
          selector: "#chapter-main-pane > div:first-child",
          title: "Active Chapter Workbook & Cloud Save",
          text: "Edit fields directly below—unsaved drafts are preserved if you switch sections, and clicking Save syncs everything to the cloud. Focus any text box to drop a Bookmark or + Note Codex link, or highlight text to link it to your Codex."
        },
        {
          key: "ws-living-world-filter",
          selector: "#living-world-filter-bar",
          title: "Top-Down Parent Folder Filter",
          text: "Filter this location tier by its parent folders above (World › Region › Kingdom › Settlement › District). Click New to choose the parent folder first, or Show All to view everything at once."
        },
        {
          key: "ws-living-world-breadcrumb",
          selector: "#living-world-breadcrumb-bar",
          title: "Folder Path & Move Folder",
          text: "Click any ancestor in the breadcrumb trail to jump up a level, or click Move Folder to re-home this location—any sub-locations inside it automatically move with it."
        },
        {
          key: "ws-frame-templates",
          selector: "#toggle-frame-templates-btn",
          title: "Daggerheart Campaign Frame Templates",
          text: "Load any of the 6 official Chapter 5 Campaign Frame scaffolds (like The Witherwild or Age of Umbra) as a starting point, or reset to a blank custom frame."
        },
        {
          key: "ws-frame-clocks",
          selector: "#add-frame-clock-btn",
          title: "Campaign Countdown Clocks",
          text: "Create segmented countdown clocks to track looming dangers or story timers—any clocks you add also appear live on your Spotlight Board during play."
        },
        {
          key: "ws-dh-fear",
          selector: "#dh-fear-pool-panel",
          title: "Daggerheart GM Fear Pool (0–12)",
          text: "Click skulls or the +/- buttons to track Fear tokens live at the table when players roll with Fear or when you spotlight Adversaries."
        },
        {
          key: "ws-dh-bp",
          selector: "#dh-bp-budget-panel",
          title: "Battle Points Encounter Budget",
          text: "Automatically calculates your Daggerheart Battle Points budget from party size and tracks BP spent across Adversaries in the scene."
        },
        {
          key: "ws-d20-importer",
          selector: "#toggle-5e-importer-btn",
          title: "Roster Importer & Difficulty Meter",
          text: "Pull saved party heroes and monster statblocks directly into combat with one click while auto-calculating encounter CR/XP difficulty."
        },
        {
          key: "ws-sheet-subtabs",
          selector: "#chapter-main-pane .rpg-subtab-bar",
          title: "Sheet Section Filter Tabs",
          text: "View the entire sheet at once or focus on just Stats, Identity & Gear, Spells, or Story—especially handy on smaller screens."
        },
        {
          key: "ws-one-by-one-add",
          selector: "#add-faction-btn, #add-deity-btn, #add-npc-btn, #add-kingdom-btn, #add-town-btn, #add-market-btn, #add-adventure-btn",
          title: "Build One Entry at a Time",
          text: "Fill out the active card below and click here whenever you want to add another entry. Every named entry you save automatically links into your Campaign Codex."
        },
        {
          key: "ws-footer-nav",
          selector: ".rpg-section-footer-nav",
          title: "Previous & Next Step Navigation",
          text: "Step smoothly forward or backward through your Campaign Tome sections from the bottom of each page."
        }
      );
    }

    return workspaceCallouts;
  }

  if (state.currentView === "campaigns" && state.activeSystem) {
    return [
      {
        key: "camp-new",
        selector: "#open-new-campaign-modal",
        title: "Create a Campaign",
        text: "Start a new campaign or chronicle inside this Game System with its own world, cast, quests, Interactive Atlas, and session logs."
      },
      {
        key: "camp-card",
        selector: ".campaign-card",
        title: "Open Campaign Tome",
        text: "Click any campaign card to enter its 4-Phase Campaign Planner workspace."
      },
      {
        key: "camp-settings",
        selector: "#open-user-settings-btn",
        title: "User Settings & GM Profile",
        text: "Customize your Campaign Muse guide personality, switch between Stone, Parchment, and Simple UI, export/restore a JSON backup, edit your GM name, or sign out."
      }
    ];
  }

  return [
    {
      key: "sys-new",
      selector: "#open-new-system-modal",
      title: "Create a Game System",
      text: "Create a ruleset folder (D&D 5e, Pathfinder 1e, Daggerheart, or System-Agnostic) to organize your campaigns with tailored sheets and trackers."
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
      text: "Open User Settings to switch between Stone, Parchment, and Simple UI, customize your Campaign Muse personality, adjust table text size, download or restore a JSON backup, or sign out."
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
  layer.className = "fixed inset-0 z-[450] pointer-events-none";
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
    "fixed bottom-3 left-1/2 -translate-x-1/2 z-[460] rpg-panel rounded-full px-4 py-2 flex items-center gap-3 shadow-2xl text-xs max-w-[95vw]";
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
