// chapter-atlas.js
// Dedicated interactive Leaflet Atlas module for RealmForge (Phase III • Atlas & Realms).
// Adapted from the user's Leaflet atlas with zero-lag GPU CSS variable scaling,
// multi-map support, SVG grid overlay, Codex-linked pins, draggable stickers,
// route drawing with live travel time calculation, and RealmForge tri-theme modals.
// All data persists in Firestore as an entity with type "interactive-atlas".

import { createEntity, updateEntity } from "./firebase-manager.js";
import {
  buildCodexRegistry,
  openCodexDossierModal,
  CODEX_CATEGORIES,
  createCodexEntryInChapter
} from "./codex-linker.js";
import { applyThemeToImages } from "./theme-manager.js";
import { isDnd5e, isPf1e, isDaggerheart } from "./system-rulesets.js";
import { syncTutorialOverlays } from "./ui-tutorial.js";

// ============================================================================
// 1. MODULE STATE, PIN ICON PALETTE & HELPERS
// ============================================================================

let mapInstance = null;
let imageOverlay = null;
let gridOverlayLayer = null;
let entityLayer = null;
let currentMode = "pan"; // 'pan' | 'pin' | 'draw' | 'sticker'
let currentMapId = null;

let drawingPolyline = null;
let drawingPoints = [];
let drawingMarkers = [];
let drawingStopIndices = [];

let activeRouteIds = [];
let isFullScreen = false;
let isSettingsOpen = false;
let isLayersOpen = false;
let isNotesOpen = false;

let savedMapCenter = null;
let savedMapZoom = null;
let isMapAnimating = false;
let atlasInitToken = 0;
let lastAtlasCampaignId = null;
let pendingAtlasFocus = null; // { codexId, pinId, routeId }

let rightDrag = false;
let lastMousePos = null;
let globalListenersWired = false;
let currentImgDimensions = { w: 2000, h: 1500 };

const DEFAULT_ATLAS_PAPER_URL = "https://www.transparenttextures.com/patterns/aged-paper.png";

const ATLAS_PIN_ICONS = [
  { id: "star", label: "Capital / Star" },
  { id: "crown", label: "Royal Seat" },
  { id: "castle", label: "Castle / Keep" },
  { id: "building-2", label: "City" },
  { id: "home", label: "Town / Village" },
  { id: "tent", label: "Camp / Outpost" },
  { id: "landmark", label: "Temple / Ruin" },
  { id: "skull", label: "Dungeon / Danger" },
  { id: "flame", label: "Lair / Fire" },
  { id: "swords", label: "Battle / Arena" },
  { id: "shield", label: "Fortress / Guard" },
  { id: "beer", label: "Tavern / Inn" },
  { id: "gem", label: "Treasure / Mine" },
  { id: "coins", label: "Market / Trade" },
  { id: "flag", label: "Faction HQ" },
  { id: "mountain", label: "Mountain / Peak" },
  { id: "trees", label: "Forest / Grove" },
  { id: "waves", label: "Lake / Coast" },
  { id: "anchor", label: "Port / Harbor" },
  { id: "ship", label: "Ship / Wreck" },
  { id: "compass", label: "Crossroads" },
  { id: "scroll-text", label: "Lore / Shrine" },
  { id: "sparkles", label: "Arcane / Portal" },
  { id: "map-pin", label: "Point of Interest" }
];

const ATLAS_PIN_COLORS = [
  { id: "#7c2218", label: "Crimson" },
  { id: "#92400e", label: "Amber" },
  { id: "#1e3a8a", label: "Royal Blue" },
  { id: "#14532d", label: "Forest" },
  { id: "#4c1d95", label: "Arcane" },
  { id: "#1e293b", label: "Obsidian" }
];

/**
 * Sets the target map and/or Codex pin/route to focus when Interactive Atlas opens.
 */
export function setPendingAtlasTarget({ mapId = null, codexId = null, pinId = null, routeId = null } = {}) {
  if (mapId) {
    currentMapId = mapId;
    savedMapCenter = null;
    savedMapZoom = null;
  }
  if (codexId || pinId || routeId) {
    pendingAtlasFocus = { codexId, pinId, routeId };
  } else {
    pendingAtlasFocus = null;
  }
}

function captureCurrentMapView() {
  if (mapInstance && !isMapAnimating) {
    try {
      savedMapCenter = mapInstance.getCenter();
      savedMapZoom = mapInstance.getZoom();
    } catch (_e) {
      // ignore if map container is detached
    }
  }
}

function genId(prefix = "id") {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getDefaultAtlasData(state) {
  const settingData =
    state.entities.find((e) => e.type === "campaign-setting")?.systemData || {};
  const settingMapUrl = settingData.worldMapUrl || "";
  const defaultUrl = settingMapUrl.trim() || DEFAULT_ATLAS_PAPER_URL;

  return {
    maps: [
      {
        id: "default-world",
        name: "Overland Realm Map",
        url: defaultUrl,
        pixelsPerSquare: 50,
        milesPerSquare: 10,
        unit: "Miles",
        showGrid: true,
        linkedCodexId: ""
      }
    ],
    pins: [],
    routes: [],
    stickers: [],
    worldMapNotes: settingData.worldMapNotes || ""
  };
}

function getAtlasEntity(state) {
  return state.entities.find((e) => e.type === "interactive-atlas") || null;
}

function getAtlasData(state) {
  const doc = getAtlasEntity(state);
  const defaults = getDefaultAtlasData(state);
  const settingData =
    state.entities.find((e) => e.type === "campaign-setting")?.systemData || {};
  const raw = doc?.systemData || {};
  let maps = Array.isArray(raw.maps) && raw.maps.length > 0 ? raw.maps.map((m) => ({ ...m })) : defaults.maps;

  // Migrate legacy Realm Atlas Map URL into the default placeholder map if no custom map URL was set yet
  const legacyUrl = (settingData.worldMapUrl || "").trim();
  if (
    legacyUrl &&
    maps.length === 1 &&
    (!maps[0].url || String(maps[0].url).includes("transparenttextures.com/patterns/aged-paper.png"))
  ) {
    maps[0] = { ...maps[0], url: legacyUrl };
  }

  const worldMapNotes =
    typeof raw.worldMapNotes === "string"
      ? raw.worldMapNotes
      : settingData.worldMapNotes || "";

  return {
    maps,
    pins: Array.isArray(raw.pins) ? raw.pins : [],
    routes: Array.isArray(raw.routes) ? raw.routes : [],
    stickers: Array.isArray(raw.stickers) ? raw.stickers : [],
    worldMapNotes
  };
}

async function persistAtlasData(state, nextData, { resetView = false } = {}) {
  if (resetView) {
    savedMapCenter = null;
    savedMapZoom = null;
  } else {
    captureCurrentMapView();
  }

  const existing = getAtlasEntity(state);
  const summary = `${nextData.maps.length} map(s) • ${nextData.pins.length} pin(s) • ${nextData.routes.length} route(s)`;
  if (existing && existing.id) {
    await updateEntity(existing.id, {
      title: "Interactive Atlas",
      content: summary,
      systemData: nextData
    });
  } else {
    await createEntity({
      type: "interactive-atlas",
      title: "Interactive Atlas",
      content: summary,
      systemData: nextData
    });
  }
}

function showAtlasToast(message, tone = "info") {
  const existing = document.getElementById("atlas-toast-banner");
  if (existing) existing.remove();

  const toneClasses =
    tone === "error"
      ? "bg-rose-950/95 border-rose-500/60 text-rose-100"
      : tone === "success"
      ? "bg-emerald-950/95 border-emerald-500/60 text-emerald-100"
      : "bg-slate-900/95 border-amber-400/60 text-amber-100";

  const toast = document.createElement("div");
  toast.id = "atlas-toast-banner";
  toast.className = `fixed bottom-5 right-5 z-[90] px-4 py-2.5 rounded-xl border shadow-2xl text-xs font-semibold flex items-center gap-2 ${toneClasses}`;
  toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 3200);
}

// ============================================================================
// 2. TRAVEL SPEED / PACE MATH (ADAPTED TO D&D 5E, PF1E & GENERIC)
// ============================================================================

const TRAVEL_MODES = [
  // Overland
  { id: "foot", group: "Overland", label: "On Foot (Standard)", mph: 3, hoursPerDay: 8, canBeDifficult: true },
  { id: "horse", group: "Overland", label: "Riding Horse / Mount", mph: 4, hoursPerDay: 8, canBeDifficult: true },
  { id: "wagon", group: "Overland", label: "Wagon / Draft Horse", mph: 2.5, hoursPerDay: 8, canBeDifficult: true },
  { id: "mule", group: "Overland", label: "Pack Mule / Pony", mph: 3, hoursPerDay: 8, canBeDifficult: true },
  // Nautical
  { id: "rowboat", group: "Nautical", label: "Rowboat", mph: 1.5, hoursPerDay: 8, canBeDifficult: false },
  { id: "keelboat", group: "Nautical", label: "River Keelboat", mph: 2, hoursPerDay: 12, canBeDifficult: false },
  { id: "longship", group: "Nautical", label: "Longship", mph: 3.5, hoursPerDay: 24, canBeDifficult: false },
  { id: "ship", group: "Nautical", label: "Sailing Ship", mph: 4, hoursPerDay: 24, canBeDifficult: false },
  { id: "galley", group: "Nautical", label: "Warship / Galley", mph: 4.5, hoursPerDay: 24, canBeDifficult: false },
  // Aerial
  { id: "flying-mount", group: "Aerial", label: "Flying Mount (Griffon/Pegasus)", mph: 7, hoursPerDay: 8, canBeDifficult: false },
  { id: "airship", group: "Aerial", label: "Airship / Carpet of Flying", mph: 8, hoursPerDay: 24, canBeDifficult: false }
];

function computeRouteDuration(distance, modeId, pace, isDifficult, stopHours = 0) {
  const preset = TRAVEL_MODES.find((m) => m.id === modeId) || TRAVEL_MODES[0];
  let mph = preset.mph;
  if (isDifficult && preset.canBeDifficult) mph *= 0.5;
  if (pace === "fast") mph *= 1.25;
  if (pace === "slow") mph *= 0.75;
  if (mph <= 0) mph = 1;

  const hoursPerDay = pace === "forced" ? Math.min(24, preset.hoursPerDay + 4) : preset.hoursPerDay;
  const movingHours = distance / mph;

  let elapsedHours = 0;
  if (movingHours > 0) {
    const fullBlocks = Math.floor(movingHours / hoursPerDay);
    let remainder = movingHours % hoursPerDay;
    if (remainder < 0.01) remainder = 0;
    if (remainder === 0 && fullBlocks > 0) {
      elapsedHours = (fullBlocks - 1) * 24 + hoursPerDay;
    } else {
      elapsedHours = fullBlocks * 24 + remainder;
    }
  }

  elapsedHours = Math.max(0, elapsedHours + (parseFloat(stopHours) || 0));
  const finalDays = Math.floor(elapsedHours / 24);
  const finalHours = parseFloat((elapsedHours % 24).toFixed(1));

  let display = "Instant";
  if (finalDays > 0 && finalHours > 0) display = `${finalDays} Day(s), ${finalHours} Hr(s)`;
  else if (finalDays > 0) display = `${finalDays} Day(s)`;
  else if (finalHours > 0) display = `${finalHours} Hr(s)`;

  return { display, mph: mph.toFixed(1), calendarDays: Math.max(1, Math.ceil(elapsedHours / 24)) };
}

// ============================================================================
// 3. CSS VARIABLE GPU SCALING ENGINE
// ============================================================================

function updateCursor() {
  const container = document.getElementById("atlas-map-canvas");
  if (!container) return;
  if (currentMode === "pan") {
    container.style.cursor = rightDrag ? "grabbing" : "grab";
  } else {
    container.style.cursor = "crosshair";
  }
}

function updateScales() {
  if (!mapInstance) return;
  const zoom = mapInstance.getZoom();
  const pinScale = Math.max(0.35, 1 + zoom * 0.25);
  const stickerScale = Math.pow(2, zoom);
  const isZoomedIn = zoom >= 0.5;

  const container = document.getElementById("atlas-map-canvas");
  if (container) {
    container.style.setProperty("--pin-scale", pinScale);
    container.style.setProperty("--sticker-scale", stickerScale);
  }

  if (entityLayer) {
    entityLayer.eachLayer((layer) => {
      if (layer.isAtlasRouteLine) {
        layer.setStyle({ weight: Math.max(2, 4 * pinScale) });
      }
      if (layer.isAtlasPin) {
        const tt = layer.getTooltip();
        if (tt) {
          const newOffset = [0, -(layer.baseH * pinScale) + 4 * pinScale];
          tt.options.offset = L.point(newOffset[0], newOffset[1]);
          if (isZoomedIn && !tt.options.permanent) {
            layer.unbindTooltip();
            layer.bindTooltip(layer.hoverTitle, { ...layer.tooltipConfig, offset: newOffset, permanent: true });
          } else if (!isZoomedIn && tt.options.permanent) {
            layer.unbindTooltip();
            layer.bindTooltip(layer.hoverTitle, { ...layer.tooltipConfig, offset: newOffset, permanent: false });
          } else {
            tt.update();
          }
        }
      }
    });
  }

  if (drawingPolyline) {
    drawingPolyline.setStyle({ weight: Math.max(2, 4 * pinScale) });
  }
}

function ensureGlobalWindowListeners() {
  if (globalListenersWired || typeof window === "undefined") return;
  globalListenersWired = true;

  window.addEventListener("mousemove", (e) => {
    if (rightDrag && lastMousePos && mapInstance) {
      const dx = lastMousePos.x - e.clientX;
      const dy = lastMousePos.y - e.clientY;
      mapInstance.panBy([dx, dy], { animate: false });
      lastMousePos = { x: e.clientX, y: e.clientY };
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (e.button === 2) {
      rightDrag = false;
      updateCursor();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isFullScreen) return;
    // If an Atlas modal is open, let the user close that first rather than exiting fullscreen
    const modal = document.getElementById("realmforge-atlas-modal");
    if (modal && !modal.classList.contains("hidden")) {
      modal.classList.add("hidden");
      return;
    }
    const fsBtn = document.getElementById("atlas-fullscreen-btn");
    if (fsBtn) {
      fsBtn.click();
    } else {
      isFullScreen = false;
    }
  });
}

// ============================================================================
// 4. MAIN CHAPTER RENDERER
// ============================================================================

export function renderInteractiveAtlasChapter(paneContainer, state) {
  ensureGlobalWindowListeners();

  if (typeof window.L === "undefined") {
    paneContainer.innerHTML = `
      <div class="p-8 text-center bg-slate-950/60 border border-slate-800 rounded-2xl space-y-3">
        <i data-lucide="map" class="w-10 h-10 text-amber-300 mx-auto"></i>
        <h2 class="font-rpg-display text-lg font-bold text-amber-100">Leaflet Library Loading...</h2>
        <p class="text-xs text-slate-300 max-w-md mx-auto">
          Make sure the Leaflet CSS &amp; JS links are added inside <code>index.html</code>, then refresh the page to launch the Interactive Atlas.
        </p>
      </div>
    `;
    return;
  }

  const activeCampId = state.activeCampaign?.id || null;
  if (activeCampId !== lastAtlasCampaignId) {
    lastAtlasCampaignId = activeCampId;
    currentMapId = null;
    activeRouteIds = [];
    savedMapCenter = null;
    savedMapZoom = null;
    currentMode = "pan";
    isFullScreen = false;
    isSettingsOpen = false;
    isLayersOpen = false;
    isNotesOpen = false;
  }

  const atlasData = getAtlasData(state);
  const codexRegistry = buildCodexRegistry(state.entities);
  if (!currentMapId || !atlasData.maps.some((m) => m.id === currentMapId)) {
    currentMapId = atlasData.maps[0].id;
  }
  const activeMap = atlasData.maps.find((m) => m.id === currentMapId) || atlasData.maps[0];
  const primaryMap = atlasData.maps[0];
  const isSubMap = primaryMap && activeMap.id !== primaryMap.id;
  const linkedMapCodex = activeMap.linkedCodexId
    ? codexRegistry.find((c) => c.id === activeMap.linkedCodexId)
    : null;

  const mainMaps = atlasData.maps.filter((m) => !m.linkedCodexId);
  const linkedSubMaps = atlasData.maps.filter((m) => Boolean(m.linkedCodexId));
  const mapSelectorOptionsHtml =
    linkedSubMaps.length > 0
      ? `
          <optgroup label="Overland &amp; General Maps">
            ${mainMaps
              .map(
                (m) =>
                  `<option value="${escapeHtml(m.id)}" ${m.id === currentMapId ? "selected" : ""}>${escapeHtml(m.name)}</option>`
              )
              .join("")}
          </optgroup>
          <optgroup label="Linked Local Sub-Maps">
            ${linkedSubMaps
              .map((m) => {
                const parent = codexRegistry.find((c) => c.id === m.linkedCodexId);
                const lbl = parent ? `${m.name} (${parent.name})` : m.name;
                return `<option value="${escapeHtml(m.id)}" ${m.id === currentMapId ? "selected" : ""}>${escapeHtml(lbl)}</option>`;
              })
              .join("")}
          </optgroup>
        `
      : atlasData.maps
          .map(
            (m) =>
              `<option value="${escapeHtml(m.id)}" ${m.id === currentMapId ? "selected" : ""}>${escapeHtml(m.name)}</option>`
          )
          .join("");

  const rulesetLabel = isDaggerheart(state)
    ? "Daggerheart"
    : isPf1e(state)
    ? "Pathfinder 1e"
    : isDnd5e(state)
    ? "D&D 5e"
    : "Universal";

  // Enable all routes on active map initially if none selected yet
  const mapRoutes = atlasData.routes.filter((r) => (r.mapId || "default-world") === currentMapId);
  if (activeRouteIds.length === 0 && mapRoutes.length > 0) {
    activeRouteIds = mapRoutes.map((r) => r.id);
  }
  if (pendingAtlasFocus?.routeId && !activeRouteIds.includes(pendingAtlasFocus.routeId)) {
    activeRouteIds.push(pendingAtlasFocus.routeId);
  }

  const wrapperClass = isFullScreen
    ? "fixed inset-0 z-[70] bg-slate-950 flex flex-col pt-16 sm:pt-20 p-2.5 sm:p-3 h-[100dvh] w-screen"
    : "flex flex-col flex-1 space-y-3";

  const stageClass = isFullScreen
    ? "relative flex-1 w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-950 shadow-inner"
    : "relative w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-950 shadow-inner";

  const stageStyle = isFullScreen
    ? "min-height: 0;"
    : "height: clamp(420px, 64dvh, 660px); min-height: 380px;";

  paneContainer.innerHTML = `
    <div id="atlas-root-wrapper" class="${wrapperClass}">
      <!-- Chapter Header & Multi-Map Bar -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-800 shrink-0">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center shrink-0">
            <i data-lucide="map" class="w-5 h-5 text-amber-300"></i>
          </div>
          <div class="min-w-0">
            <h1 class="font-rpg-display text-lg font-bold text-amber-100 truncate">Interactive Realm Atlas</h1>
            <p class="text-[11px] text-slate-400 truncate">
              Pan: click pins/routes • Pin: place, drag or click to edit • Route: plot stops &amp; ETA (${rulesetLabel})
            </p>
          </div>
        </div>

        <div class="flex items-center gap-1.5 sm:gap-2 flex-wrap shrink-0">
          ${
            isSubMap
              ? `<button type="button" id="atlas-back-overland-btn" class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1" title="Return to ${escapeHtml(primaryMap.name)}">
                  <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
                  <span class="hidden sm:inline">Overland</span>
                </button>`
              : ""
          }
          <div id="atlas-map-switcher-group" class="inline-flex items-center gap-1.5">
            <select id="atlas-map-selector"
              class="max-w-[175px] sm:max-w-[230px] px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-amber-200 focus:outline-none focus:border-amber-400">
              ${mapSelectorOptionsHtml}
            </select>

            <button type="button" id="atlas-new-map-btn" class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1" title="Add Sub-Map">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span class="hidden sm:inline">New Map</span>
            </button>
          </div>

          <button type="button" id="atlas-toggle-layers-btn" class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1" title="Toggle Routes Layer">
            <i data-lucide="layers" class="w-3.5 h-3.5"></i>
            <span class="hidden sm:inline">Routes (${mapRoutes.length})</span>
          </button>

          <button type="button" id="atlas-toggle-settings-btn" class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1" title="Map & Grid Settings">
            <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i>
            <span class="hidden sm:inline">Settings</span>
          </button>

          <button type="button" id="atlas-fullscreen-btn" class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg" title="${isFullScreen ? "Exit Full Screen" : "Full Screen"}">
            <i data-lucide="${isFullScreen ? "minimize-2" : "maximize-2"}" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- Map Canvas Stage -->
      <div class="${stageClass}" style="${stageStyle}">
        <div id="atlas-map-canvas" class="absolute inset-0 w-full h-full bg-slate-950"></div>

        <!-- Floating Tool Pill (Pan / Pin / Route / Sticker) -->
        <div id="atlas-mode-toolbar" class="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 z-[400] flex items-center gap-1 p-1 rounded-full bg-slate-950/90 border border-amber-500/40 shadow-2xl backdrop-blur-sm">
          <button type="button" data-atlas-mode="pan"
            class="atlas-mode-btn px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="hand" class="w-3.5 h-3.5"></i>
            <span class="hidden sm:inline">Pan</span>
          </button>
          <button type="button" data-atlas-mode="pin"
            class="atlas-mode-btn px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="map-pin" class="w-3.5 h-3.5"></i>
            <span class="hidden sm:inline">Pin</span>
          </button>
          <button type="button" data-atlas-mode="draw"
            class="atlas-mode-btn px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="route" class="w-3.5 h-3.5"></i>
            <span class="hidden sm:inline">Route</span>
          </button>
          <button type="button" data-atlas-mode="sticker"
            class="atlas-mode-btn px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition">
            <i data-lucide="stamp" class="w-3.5 h-3.5"></i>
            <span class="hidden sm:inline">Sticker</span>
          </button>
        </div>

        <!-- Floating Live Route Drawing Bar -->
        <div id="atlas-drawing-hud"
          class="${currentMode === "draw" ? "" : "hidden"} absolute bottom-3 left-1/2 -translate-x-1/2 z-[400] w-[max-content] max-w-[calc(100%-1rem)] rpg-panel rounded-xl px-3 sm:px-4 py-2 flex items-center justify-center gap-2 flex-wrap shadow-2xl text-xs">
          <span class="font-bold text-amber-200">Distance: <span id="atlas-dist-val" class="text-white">0 ${escapeHtml(activeMap.unit || "Miles")}</span></span>
          <button type="button" id="atlas-mark-stop-btn" class="rpg-btn-secondary text-[11px] px-2.5 py-1 rounded-lg">
            + Mark Stop
          </button>
          <button type="button" id="atlas-undo-pt-btn" class="rpg-btn-secondary text-[11px] px-2.5 py-1 rounded-lg">
            Undo
          </button>
          <button type="button" id="atlas-finish-route-btn" class="rpg-btn-primary text-[11px] px-3 py-1 rounded-lg font-semibold">
            Finish &amp; Save Route
          </button>
        </div>

        <!-- Scale Bar -->
        <div class="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 z-[390] pointer-events-none select-none bg-slate-950/80 border border-slate-700/70 rounded-lg px-2.5 py-1.5 backdrop-blur-sm">
          <div id="atlas-scale-text" class="text-[10px] font-bold text-amber-200 mb-0.5 text-center">
            ${escapeHtml(String(activeMap.milesPerSquare || 10))} ${escapeHtml(activeMap.unit || "Miles")}
          </div>
          <div id="atlas-scale-bar" class="h-1.5 border-x-2 border-b-2 border-amber-300" style="width: 50px;"></div>
        </div>

        <!-- Collapsible Routes / Layers Panel -->
        <div id="atlas-layers-panel"
          class="${isLayersOpen ? "" : "hidden"} absolute top-14 right-2.5 sm:right-3 z-[400] w-[min(16rem,calc(100%-1.25rem))] max-h-[68%] overflow-y-auto rpg-panel-ornate rounded-xl p-3 space-y-2 shadow-2xl">
          <div class="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <span class="text-xs font-bold uppercase tracking-wider text-amber-200">Saved Routes</span>
            <button type="button" id="atlas-close-layers-btn" class="text-slate-400 hover:text-white text-xs p-1">✕</button>
          </div>
          <div id="atlas-route-list" class="space-y-1.5"></div>
        </div>

        <!-- Collapsible Map Settings Panel (Live Grid Preview + Linked Sub-Map Parent) -->
        <div id="atlas-settings-panel"
          class="${isSettingsOpen ? "" : "hidden"} absolute top-14 right-2.5 sm:right-3 z-[410] w-[min(19rem,calc(100%-1.25rem))] max-h-[75%] overflow-y-auto rpg-panel-ornate rounded-xl p-3.5 sm:p-4 space-y-3 shadow-2xl">
          <div class="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <span class="text-xs font-bold uppercase tracking-wider text-amber-200">Map Settings</span>
            <button type="button" id="atlas-close-settings-btn" class="text-slate-400 hover:text-white text-xs p-1">✕</button>
          </div>

          <div class="space-y-2.5 text-xs">
            <div>
              <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Map Name</label>
              <input type="text" id="atlas-cfg-name" value="${escapeHtml(activeMap.name)}"
                class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white" />
            </div>
            <div>
              <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Map Image URL</label>
              <input type="url" id="atlas-cfg-url" value="${escapeHtml(activeMap.url)}"
                placeholder="https://... (Inkarnate, Wonderdraft, Imgur)"
                class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white" />
            </div>
            <div class="grid grid-cols-3 gap-2">
              <div>
                <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Px / Sq</label>
                <input type="number" id="atlas-cfg-px" min="10" max="500" value="${escapeHtml(String(activeMap.pixelsPerSquare || 50))}"
                  class="w-full px-2 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
              </div>
              <div>
                <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Dist / Sq</label>
                <input type="number" id="atlas-cfg-dist" min="0.1" step="0.5" value="${escapeHtml(String(activeMap.milesPerSquare || 10))}"
                  class="w-full px-2 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
              </div>
              <div>
                <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Unit</label>
                <input type="text" id="atlas-cfg-unit" value="${escapeHtml(activeMap.unit || "Miles")}"
                  class="w-full px-2 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
              </div>
            </div>

            <div class="relative">
              <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1" title="Link this sub-map to a Codex location so clicking its pin shows an 'Enter Local Map' button.">
                Linked Codex Location (Sub-Map)
              </label>
              <div class="flex items-center gap-1">
                <input type="text" id="atlas-cfg-linked-search" value="${escapeHtml(linkedMapCodex?.name || "")}"
                  placeholder="Search location to link..." autocomplete="off"
                  class="flex-1 px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white" />
                <button type="button" id="atlas-cfg-linked-clear" class="text-[10px] text-slate-400 hover:text-white px-1.5 py-1 ${activeMap.linkedCodexId ? "" : "hidden"}" title="Unlink">✕</button>
              </div>
              <input type="hidden" id="atlas-cfg-linked-id" value="${escapeHtml(activeMap.linkedCodexId || "")}" />
              <div id="atlas-cfg-linked-results" class="hidden absolute left-0 right-0 top-[48px] z-20 max-h-40 overflow-y-auto rounded-lg bg-slate-950 border border-amber-500/40 shadow-2xl divide-y divide-slate-800/70"></div>
            </div>

            <label class="inline-flex items-center gap-2 cursor-pointer pt-1">
              <input type="checkbox" id="atlas-cfg-grid" ${activeMap.showGrid !== false ? "checked" : ""}
                class="rounded border-slate-700 bg-slate-900 text-amber-500" />
              <span class="text-slate-200">Show Grid Overlay (live preview)</span>
            </label>
          </div>

          <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
            <button type="button" id="atlas-delete-map-btn" class="text-[11px] text-rose-400 hover:underline ${atlasData.maps.length <= 1 ? "opacity-40 pointer-events-none" : ""}">
              Delete Map
            </button>
            <button type="button" id="atlas-save-settings-btn" class="rpg-btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold">
              Save Settings
            </button>
          </div>
        </div>
      </div>

      ${
        isFullScreen
          ? ""
          : `
      <!-- Collapsible Geography & Travel Scale Notes (merged from Realm Atlas Map) -->
      <details id="atlas-notes-details" ${isNotesOpen ? "open" : ""} class="rounded-xl border border-slate-800/80 bg-slate-950/60 overflow-hidden shrink-0">
        <summary class="px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer select-none hover:bg-slate-900/60 transition">
          <span class="flex items-center gap-2 text-xs font-semibold text-amber-200 min-w-0">
            <i data-lucide="scroll-text" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>
            <span class="truncate">Geography, Landmarks &amp; Travel Scale Notes</span>
          </span>
          <span class="text-[11px] text-slate-400 shrink-0">
            ${atlasData.worldMapNotes && atlasData.worldMapNotes.trim() ? "Has notes" : "Optional"}
          </span>
        </summary>
        <div class="px-3.5 pb-3.5 pt-2 border-t border-slate-800/70 space-y-2.5">
          <textarea id="atlas-world-notes" rows="4"
            placeholder="Hex/mile scale, major mountain ranges, seas, borders, and key map coordinates..."
            class="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400/70">${escapeHtml(atlasData.worldMapNotes || "")}</textarea>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span id="atlas-notes-status" class="text-[11px] text-slate-400">
              Tip: Change the map image URL or grid scale anytime via Settings above.
            </span>
            <button type="button" id="atlas-save-notes-btn" class="rpg-btn-primary text-xs px-3.5 py-1.5 rounded-lg font-semibold">
              Save Notes
            </button>
          </div>
        </div>
      </details>
      `
      }
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();
  applyThemeToImages(paneContainer);

  wireAtlasToolbar(paneContainer, state, atlasData);
  renderRouteCheckboxes(paneContainer, state, atlasData);
  setModeButtonsUI(paneContainer, currentMode);
  initLeafletMap(paneContainer, state, atlasData, activeMap);
}

// ============================================================================
// 5. LEAFLET INITIALIZATION & ENTITY RENDERING
// ============================================================================

function initLeafletMap(paneContainer, state, atlasData, activeMap) {
  const container = paneContainer.querySelector("#atlas-map-canvas");
  if (!container) return;

  atlasInitToken++;
  const currentToken = atlasInitToken;

  if (mapInstance) {
    try {
      mapInstance.remove();
    } catch (_e) {
      // ignore if detached
    }
    mapInstance = null;
    imageOverlay = null;
    gridOverlayLayer = null;
    entityLayer = null;
    drawingPolyline = null;
    drawingPoints = [];
    drawingMarkers = [];
    drawingStopIndices = [];
  }

  mapInstance = L.map(container, {
    crs: L.CRS.Simple,
    minZoom: -4,
    maxZoom: 2,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    zoomControl: false,
    attributionControl: false,
    center: [0, 0],
    zoom: -1,
    dragging: true
  });

  isMapAnimating = true;
  L.control.zoom({ position: "bottomright" }).addTo(mapInstance);
  entityLayer = L.layerGroup().addTo(mapInstance);

  mapInstance.on("moveend", () => {
    if (isMapAnimating || !mapInstance) return;
    savedMapCenter = mapInstance.getCenter();
    savedMapZoom = mapInstance.getZoom();
  });

  const img = new Image();
  img.onload = function () {
    if (currentToken !== atlasInitToken || !mapInstance) return;
    const w = this.width || 2000;
    const h = this.height || 1500;
    currentImgDimensions = { w, h };

    const bounds = [[0, 0], [h, w]];
    imageOverlay = L.imageOverlay(activeMap.url, bounds).addTo(mapInstance);

    updateGridAndScale(paneContainer, activeMap);
    renderEntities(paneContainer, state, atlasData);

    const applyView = (isFinal = false) => {
      if (currentToken !== atlasInitToken || !mapInstance) return;
      mapInstance.invalidateSize();
      if (pendingAtlasFocus) {
        const focused = applyPendingAtlasFocus(atlasData, bounds, isFinal);
        if (!focused) {
          if (savedMapCenter && savedMapZoom !== null) {
            mapInstance.setView(savedMapCenter, savedMapZoom, { animate: false });
          } else {
            mapInstance.fitBounds(bounds, { padding: [20, 20], animate: false });
          }
        }
      } else if (savedMapCenter && savedMapZoom !== null) {
        mapInstance.setView(savedMapCenter, savedMapZoom, { animate: false });
      } else {
        mapInstance.fitBounds(bounds, { padding: [20, 20], animate: false });
      }
      updateScales();
      if (isFinal) {
        if (pendingAtlasFocus) pendingAtlasFocus = null;
        setTimeout(() => {
          if (currentToken === atlasInitToken) {
            isMapAnimating = false;
          }
        }, 120);
      }
    };

    setTimeout(() => applyView(false), 30);
    setTimeout(() => applyView(true), 250);
  };
  img.onerror = function () {
    if (currentToken !== atlasInitToken) return;
    showAtlasToast("Could not load map image URL. Check Settings.", "error");
  };
  img.src = activeMap.url;

  container.oncontextmenu = (e) => e.preventDefault();
  container.onmousedown = (e) => {
    if (e.button === 2) {
      rightDrag = true;
      lastMousePos = { x: e.clientX, y: e.clientY };
      updateCursor();
    }
  };

  mapInstance.on("zoomend", () => {
    updateGridAndScale(paneContainer, activeMap);
    if (!isMapAnimating && mapInstance) {
      savedMapCenter = mapInstance.getCenter();
      savedMapZoom = mapInstance.getZoom();
    }
    updateScales();
  });

  mapInstance.on("click", (e) => {
    if (currentMode === "pin") {
      openPinModal(paneContainer, state, e.latlng.lat, e.latlng.lng);
    } else if (currentMode === "sticker") {
      openStickerModal(paneContainer, state, e.latlng.lat, e.latlng.lng);
    } else if (currentMode === "draw") {
      drawingPoints.push(e.latlng);
      const zoom = mapInstance.getZoom();
      const scale = Math.max(0.35, 1 + zoom * 0.25);
      if (!drawingPolyline) {
        drawingPolyline = L.polyline(drawingPoints, {
          color: "#f59e0b",
          weight: Math.max(2, 4 * scale),
          dashArray: "6, 10"
        }).addTo(mapInstance);
      } else {
        drawingPolyline.setLatLngs(drawingPoints);
      }
      renderDrawingMarkers();
      updateDrawingDistanceUI(paneContainer, activeMap);
    }
  });
}

function applyPendingAtlasFocus(atlasData, fallbackBounds, openTooltip = false) {
  if (!pendingAtlasFocus || !mapInstance) return false;
  const { codexId, pinId, routeId } = pendingAtlasFocus;

  const mapPins = atlasData.pins.filter((p) => (p.mapId || "default-world") === currentMapId);
  const targetPin =
    (pinId && mapPins.find((p) => p.id === pinId)) ||
    (codexId && mapPins.find((p) => p.codexId === codexId)) ||
    null;

  if (targetPin) {
    mapInstance.setView([targetPin.lat, targetPin.lng], 0.5, { animate: false });
    if (openTooltip && entityLayer) {
      entityLayer.eachLayer((layer) => {
        if (layer.isAtlasPin && layer.atlasPinId === targetPin.id) {
          layer.openTooltip?.();
        }
      });
    }
    return true;
  }

  const mapRoutes = atlasData.routes.filter((r) => (r.mapId || "default-world") === currentMapId);
  const targetRoute =
    (routeId && mapRoutes.find((r) => r.id === routeId)) ||
    (codexId && mapRoutes.find((r) => r.codexId === codexId)) ||
    null;

  if (targetRoute && Array.isArray(targetRoute.points) && targetRoute.points.length > 0) {
    const latLngs = targetRoute.points.map((pt) => [pt.lat, pt.lng]);
    mapInstance.fitBounds(L.latLngBounds(latLngs), { padding: [60, 60], animate: false });
    return true;
  }

  if (fallbackBounds) {
    mapInstance.fitBounds(fallbackBounds, { padding: [20, 20], animate: false });
  }
  return false;
}

function updateGridAndScale(paneContainer, activeMap) {
  if (!mapInstance) return;
  const pxSq = Math.max(10, parseFloat(paneContainer.querySelector("#atlas-cfg-px")?.value) || activeMap.pixelsPerSquare || 50);
  const distSq = Math.max(0.1, parseFloat(paneContainer.querySelector("#atlas-cfg-dist")?.value) || activeMap.milesPerSquare || 10);
  const unit = paneContainer.querySelector("#atlas-cfg-unit")?.value || activeMap.unit || "Miles";
  const showGrid = paneContainer.querySelector("#atlas-cfg-grid")?.checked ?? activeMap.showGrid !== false;

  const multiplier = Math.pow(2, mapInstance.getZoom());
  const scaleBar = paneContainer.querySelector("#atlas-scale-bar");
  const scaleText = paneContainer.querySelector("#atlas-scale-text");
  if (scaleBar) scaleBar.style.width = `${Math.max(24, Math.min(240, pxSq * multiplier))}px`;
  if (scaleText) scaleText.textContent = `${distSq} ${unit}`;

  if (gridOverlayLayer) {
    mapInstance.removeLayer(gridOverlayLayer);
    gridOverlayLayer = null;
  }

  if (showGrid) {
    const { w, h } = currentImgDimensions;
    const svgString = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">
        <defs>
          <pattern id="rfGridPattern" width="${pxSq}" height="${pxSq}" patternUnits="userSpaceOnUse">
            <path d="M ${pxSq} 0 L 0 0 0 ${pxSq}" fill="none" stroke="rgba(255,255,255,0.32)" stroke-width="1.5"/>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#rfGridPattern)" />
      </svg>
    `;
    const svgEl = new DOMParser().parseFromString(svgString, "image/svg+xml").documentElement;
    gridOverlayLayer = L.svgOverlay(svgEl, [[0, 0], [h, w]], { interactive: false }).addTo(mapInstance);
  }
}

function buildPinVisualHtml(pin) {
  const iconVal = (pin.icon || "star").trim();
  const bg = pin.color || "#7c2218";
  const isImageUrl = iconVal.startsWith("http://") || iconVal.startsWith("https://") || iconVal.startsWith("data:image");

  if (isImageUrl) {
    return {
      baseH: 38,
      html: `<div style="position:absolute;top:0;left:0;width:36px;height:38px;transform:translate(-50%,-100%) scale(var(--pin-scale,1));transform-origin:bottom center;pointer-events:auto;display:flex;align-items:center;justify-content:center;">
               <img src="${escapeHtml(iconVal)}" alt="" style="width:34px;height:34px;object-fit:contain;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.75));pointer-events:none;" onerror="this.outerHTML='<span style=&quot;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:999px;background:${escapeHtml(bg)};border:2px solid #fbbf24;color:#fef3c7;font-size:13px;&quot;>★</span>'" />
             </div>`
    };
  }

  return {
    baseH: 32,
    html: `<div style="position:absolute;top:0;left:0;width:32px;height:32px;transform:translate(-50%,-100%) scale(var(--pin-scale,1));transform-origin:bottom center;pointer-events:auto;display:flex;align-items:center;justify-content:center;">
             <span style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:999px;background:${escapeHtml(bg)};border:2px solid #fbbf24;color:#fef3c7;box-shadow:0 4px 10px rgba(0,0,0,0.68);">
               <i data-lucide="${escapeHtml(iconVal)}" style="width:14px;height:14px;stroke-width:2.3;"></i>
             </span>
           </div>`
  };
}

function renderEntities(paneContainer, state, atlasData) {
  if (!entityLayer || !mapInstance) return;
  entityLayer.clearLayers();

  const codexRegistry = buildCodexRegistry(state.entities);
  const zoom = mapInstance.getZoom();
  const isZoomedIn = zoom >= 0.5;
  const initScale = Math.max(0.35, 1 + zoom * 0.25);

  // Stickers
  atlasData.stickers
    .filter((s) => (s.mapId || "default-world") === currentMapId)
    .forEach((sticker) => {
      const icon = L.divIcon({
        className: "",
        html: `<div style="position:absolute;top:0;left:0;width:${sticker.width}px;height:${sticker.height}px;transform:translate(-50%,-50%) scale(var(--sticker-scale,1));transform-origin:center;pointer-events:auto;">
                <img src="${escapeHtml(sticker.url)}" style="width:100%;height:100%;object-fit:contain;opacity:${sticker.opacity ?? 1};pointer-events:none;" onerror="this.style.display='none'" />
              </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });

      const marker = L.marker([sticker.lat, sticker.lng], {
        icon,
        draggable: currentMode === "sticker",
        zIndexOffset: -500
      }).addTo(entityLayer);
      marker.isAtlasSticker = true;

      marker.on("dragend", async (e) => {
        const pos = e.target.getLatLng();
        const fresh = getAtlasData(state);
        const idx = fresh.stickers.findIndex((s) => s.id === sticker.id);
        if (idx > -1) {
          fresh.stickers[idx].lat = pos.lat;
          fresh.stickers[idx].lng = pos.lng;
          await persistAtlasData(state, fresh);
        }
      });

      marker.on("click", () => {
        if (currentMode === "sticker") {
          openStickerEditModal(paneContainer, state, sticker);
        }
      });
    });

  // Pins
  atlasData.pins
    .filter((p) => (p.mapId || "default-world") === currentMapId)
    .forEach((pin) => {
      const { baseH, html } = buildPinVisualHtml(pin);

      const marker = L.marker([pin.lat, pin.lng], {
        icon: L.divIcon({ className: "custom-map-pin", html, iconSize: [0, 0], iconAnchor: [0, 0] }),
        draggable: currentMode === "pin"
      }).addTo(entityLayer);

      marker.isAtlasPin = true;
      marker.atlasPinId = pin.id;
      marker.baseH = baseH;

      const codexEntry = pin.codexId
        ? codexRegistry.find((c) => c.id === pin.codexId || c.normName === (pin.customLabel || "").toLowerCase())
        : null;
      const linkedSubMap = codexEntry
        ? atlasData.maps.find((m) => m.linkedCodexId && m.linkedCodexId === codexEntry.id)
        : null;
      const hoverTitle = codexEntry?.name || pin.customLabel || "Map Pin";
      marker.hoverTitle = linkedSubMap ? `${hoverTitle} 🗺️` : hoverTitle;
      marker.tooltipConfig = {
        direction: "top",
        offset: [0, -(baseH * initScale) + 4 * initScale],
        className: "bg-slate-950 text-amber-100 border border-amber-400/70 rounded font-bold text-[10px] px-2 py-0.5 shadow-md whitespace-nowrap",
        opacity: 0.95
      };
      marker.bindTooltip(marker.hoverTitle, { ...marker.tooltipConfig, permanent: isZoomedIn });

      marker.on("dragend", async (e) => {
        const pos = e.target.getLatLng();
        const fresh = getAtlasData(state);
        const idx = fresh.pins.findIndex((p) => p.id === pin.id);
        if (idx > -1) {
          fresh.pins[idx].lat = pos.lat;
          fresh.pins[idx].lng = pos.lng;
          await persistAtlasData(state, fresh);
        }
      });

      marker.on("click", () => {
        if (currentMode === "pin") {
          openPinModal(paneContainer, state, pin.lat, pin.lng, pin);
        } else if (currentMode === "pan") {
          if (codexEntry) {
            openCodexDossierModal(codexEntry);
          } else {
            openPinDetailsModal(paneContainer, state, pin);
          }
        }
      });
    });

  // Routes + Start / Stop / End Markers
  const makeRouteDot = (color, size = 10) =>
    L.divIcon({
      className: "",
      html: `<div style="position:absolute;top:0;left:0;width:${size}px;height:${size}px;transform:translate(-50%,-50%) scale(var(--pin-scale,1));border-radius:999px;background:${color};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.65);pointer-events:none;"></div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });

  atlasData.routes
    .filter((r) => (r.mapId || "default-world") === currentMapId && activeRouteIds.includes(r.id))
    .forEach((route) => {
      const pts = Array.isArray(route.points) ? route.points : [];
      const polyline = L.polyline(pts, {
        color: "#ef4444",
        weight: Math.max(2, 4 * initScale),
        dashArray: "6, 10"
      }).addTo(entityLayer);
      polyline.isAtlasRouteLine = true;
      polyline.bindTooltip(`${route.name || "Route"} (${route.distance || 0} ${route.unit || "Miles"})`, {
        sticky: true,
        className: "bg-slate-950 text-amber-100 border border-amber-400/70 rounded font-bold text-[10px] px-2 py-0.5 shadow-md whitespace-nowrap"
      });

      if (pts.length > 0) {
        L.marker(pts[0], { icon: makeRouteDot("#10b981", 11), interactive: false }).addTo(entityLayer);
        if (pts.length > 1) {
          L.marker(pts[pts.length - 1], { icon: makeRouteDot("#ef4444", 11), interactive: false }).addTo(entityLayer);
        }
        (route.stopIndices || []).forEach((sIdx) => {
          if (sIdx > 0 && sIdx < pts.length - 1 && pts[sIdx]) {
            L.marker(pts[sIdx], { icon: makeRouteDot("#f59e0b", 9), interactive: false }).addTo(entityLayer);
          }
        });
      }

      polyline.on("click", () => {
        if (currentMode === "pan") {
          openRouteDetailsModal(paneContainer, state, route);
        }
      });
    });

  // Render Lucide SVG icons inside freshly mounted Leaflet pin markers
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

function renderDrawingMarkers() {
  drawingMarkers.forEach((m) => {
    if (mapInstance) mapInstance.removeLayer(m);
  });
  drawingMarkers = [];
  if (!mapInstance || drawingPoints.length === 0) return;

  const dot = (color) =>
    L.divIcon({
      className: "",
      html: `<div style="position:absolute;top:0;left:0;width:12px;height:12px;transform:translate(-50%,-50%) scale(var(--pin-scale,1));border-radius:999px;background:${color};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.6);"></div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });

  drawingMarkers.push(L.marker(drawingPoints[0], { icon: dot("#10b981"), interactive: false }).addTo(mapInstance));
  if (drawingPoints.length > 1) {
    drawingMarkers.push(
      L.marker(drawingPoints[drawingPoints.length - 1], { icon: dot("#ef4444"), interactive: false }).addTo(mapInstance)
    );
  }
  drawingStopIndices.forEach((idx) => {
    if (idx > 0 && idx < drawingPoints.length - 1) {
      drawingMarkers.push(L.marker(drawingPoints[idx], { icon: dot("#f59e0b"), interactive: false }).addTo(mapInstance));
    }
  });
}

function computeDrawingDistance(activeMap) {
  if (drawingPoints.length < 2) return 0;
  let totalPx = 0;
  for (let i = 1; i < drawingPoints.length; i++) {
    const dx = drawingPoints[i].lng - drawingPoints[i - 1].lng;
    const dy = drawingPoints[i].lat - drawingPoints[i - 1].lat;
    totalPx += Math.sqrt(dx * dx + dy * dy);
  }
  const pxSq = Math.max(10, parseFloat(document.getElementById("atlas-cfg-px")?.value) || activeMap.pixelsPerSquare || 50);
  const distSq = Math.max(0.1, parseFloat(document.getElementById("atlas-cfg-dist")?.value) || activeMap.milesPerSquare || 10);
  return Math.round(((totalPx / pxSq) * distSq) * 10) / 10;
}

function updateDrawingDistanceUI(paneContainer, activeMap) {
  const el = paneContainer.querySelector("#atlas-dist-val");
  if (!el) return;
  const dist = computeDrawingDistance(activeMap);
  const unit = paneContainer.querySelector("#atlas-cfg-unit")?.value || activeMap.unit || "Miles";
  el.textContent = `${dist} ${unit}`;
}

function getCategoryShortLabel(categoryId) {
  return CODEX_CATEGORIES.find((c) => c.id === categoryId)?.shortLabel || categoryId || "Codex";
}

/**
 * Reusable searchable Codex picker for Map Settings, New Map, Pin, and Route modals.
 * Supports prioritizing location/faction entries and optional 1-click "Create New" callbacks.
 */
function wireCodexSearchPicker({
  inputEl,
  hiddenIdEl,
  resultsEl,
  clearBtnEl = null,
  registry = [],
  prioritizeCategories = ["town", "kingdom", "market", "faction", "event"],
  allowQuickCreate = false,
  onSelect = null
}) {
  if (!inputEl || !hiddenIdEl || !resultsEl) return;

  const sortedRegistry = [...registry].sort((a, b) => {
    const aPrio = prioritizeCategories.indexOf(a.categoryId);
    const bPrio = prioritizeCategories.indexOf(b.categoryId);
    const aRank = aPrio === -1 ? 99 : aPrio;
    const bRank = bPrio === -1 ? 99 : bPrio;
    if (aRank !== bRank) return aRank - bRank;
    return a.name.localeCompare(b.name);
  });

  const syncClearBtn = () => {
    if (clearBtnEl) {
      clearBtnEl.classList.toggle("hidden", !hiddenIdEl.value && !inputEl.value.trim());
    }
  };

  const renderMatches = (query) => {
    const q = String(query || "").trim().toLowerCase();
    const matches = q
      ? sortedRegistry.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            (c.aliases || []).some((al) => al.toLowerCase().includes(q))
        )
      : sortedRegistry.slice(0, 8);

    const exactMatch = q && matches.some((m) => m.normName === q);
    let html = "";

    matches.slice(0, 8).forEach((m) => {
      html += `
        <button type="button" data-pick-id="${escapeHtml(m.id)}" data-pick-name="${escapeHtml(m.name)}"
          class="atlas-codex-pick-item w-full text-left px-2.5 py-2 hover:bg-amber-500/20 text-xs flex items-center justify-between gap-2 transition">
          <span class="font-semibold text-white truncate">${escapeHtml(m.name)}</span>
          <span class="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-200 shrink-0">${escapeHtml(getCategoryShortLabel(m.categoryId))}</span>
        </button>
      `;
    });

    if (allowQuickCreate && q && !exactMatch) {
      html += `
        <button type="button" data-quick-create="town" data-pick-name="${escapeHtml(query.trim())}"
          class="atlas-codex-pick-item w-full text-left px-2.5 py-2 bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition">
          <i data-lucide="plus-circle" class="w-3.5 h-3.5 shrink-0"></i>
          <span class="truncate">Create Settlement "${escapeHtml(query.trim())}" in Codex</span>
        </button>
        <button type="button" data-quick-create="kingdom" data-pick-name="${escapeHtml(query.trim())}"
          class="atlas-codex-pick-item w-full text-left px-2.5 py-2 bg-indigo-950/60 hover:bg-indigo-900/70 text-indigo-200 text-xs font-semibold flex items-center gap-1.5 transition">
          <i data-lucide="plus-circle" class="w-3.5 h-3.5 shrink-0"></i>
          <span class="truncate">Create Realm / Province "${escapeHtml(query.trim())}"</span>
        </button>
      `;
    } else if (matches.length === 0) {
      html = `<div class="px-2.5 py-2 text-[11px] text-slate-400 italic">No matching Codex entries.</div>`;
    }

    resultsEl.innerHTML = html;
    resultsEl.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();

    resultsEl.querySelectorAll(".atlas-codex-pick-item").forEach((btn) => {
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        const pickId = btn.getAttribute("data-pick-id") || "";
        const pickName = btn.getAttribute("data-pick-name") || "";
        const createCat = btn.getAttribute("data-quick-create") || "";
        inputEl.value = pickName;
        hiddenIdEl.value = pickId;
        resultsEl.classList.add("hidden");
        syncClearBtn();
        if (onSelect) onSelect({ id: pickId, name: pickName, createCategory: createCat });
      });
    });
  };

  inputEl.addEventListener("focus", () => renderMatches(inputEl.value));
  inputEl.addEventListener("input", () => {
    hiddenIdEl.value = "";
    syncClearBtn();
    renderMatches(inputEl.value);
    if (onSelect) onSelect({ id: "", name: inputEl.value.trim(), createCategory: "" });
  });
  inputEl.addEventListener("blur", () => {
    setTimeout(() => resultsEl.classList.add("hidden"), 150);
  });

  clearBtnEl?.addEventListener("click", () => {
    inputEl.value = "";
    hiddenIdEl.value = "";
    resultsEl.classList.add("hidden");
    syncClearBtn();
    if (onSelect) onSelect({ id: "", name: "", createCategory: "" });
  });
}

// ============================================================================
// 6. TOOLBAR & MODAL WIRING (NO NATIVE ALERT/CONFIRM/PROMPT)
// ============================================================================

function setModeButtonsUI(paneContainer, mode) {
  paneContainer.querySelectorAll(".atlas-mode-btn").forEach((btn) => {
    const isAct = btn.getAttribute("data-atlas-mode") === mode;
    btn.className = `atlas-mode-btn px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition ${
      isAct
        ? "bg-amber-500/30 text-amber-200 border border-amber-400/70"
        : "text-slate-300 hover:text-white border border-transparent"
    }`;
  });

  const hud = paneContainer.querySelector("#atlas-drawing-hud");
  if (hud) hud.classList.toggle("hidden", mode !== "draw");

  if (entityLayer) {
    entityLayer.eachLayer((layer) => {
      if (layer.isAtlasPin && layer.dragging) {
        mode === "pin" ? layer.dragging.enable() : layer.dragging.disable();
      }
      if (layer.isAtlasSticker && layer.dragging) {
        mode === "sticker" ? layer.dragging.enable() : layer.dragging.disable();
      }
    });
  }

  if (mode !== "draw") {
    drawingPoints = [];
    drawingStopIndices = [];
    if (drawingPolyline && mapInstance) {
      mapInstance.removeLayer(drawingPolyline);
      drawingPolyline = null;
    }
    renderDrawingMarkers();
  }

  updateCursor();
  syncTutorialOverlays();
}

function renderRouteCheckboxes(paneContainer, state, atlasData) {
  const listEl = paneContainer.querySelector("#atlas-route-list");
  if (!listEl) return;

  const routes = atlasData.routes.filter((r) => (r.mapId || "default-world") === currentMapId);
  if (routes.length === 0) {
    listEl.innerHTML = `<p class="text-[11px] text-slate-400 italic">No routes saved on this map yet.</p>`;
    return;
  }

  listEl.innerHTML = routes
    .map(
      (r) => `
    <div class="flex items-start justify-between gap-1.5 p-1.5 rounded-lg bg-slate-900/80 border border-slate-800 text-[11px]">
      <label class="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
        <input type="checkbox" data-toggle-route-id="${escapeHtml(r.id)}" ${activeRouteIds.includes(r.id) ? "checked" : ""}
          class="atlas-route-cb mt-0.5 rounded border-slate-700 bg-slate-950 text-amber-500 shrink-0" />
        <div class="min-w-0">
          <div class="font-semibold text-white truncate">${escapeHtml(r.name)}</div>
          <div class="text-[10px] text-slate-400">${r.distance} ${escapeHtml(r.unit || "Miles")} • ${escapeHtml(r.travelTime || "—")}</div>
        </div>
      </label>
      <button type="button" data-inspect-route-id="${escapeHtml(r.id)}" class="atlas-inspect-route-btn text-[10px] text-amber-300 hover:underline shrink-0 px-1 py-0.5" title="View route details">
        Details
      </button>
    </div>
  `
    )
    .join("");

  listEl.querySelectorAll(".atlas-route-cb").forEach((cb) => {
    cb.addEventListener("change", () => {
      const id = cb.getAttribute("data-toggle-route-id");
      if (cb.checked) {
        if (!activeRouteIds.includes(id)) activeRouteIds.push(id);
      } else {
        activeRouteIds = activeRouteIds.filter((x) => x !== id);
      }
      renderEntities(paneContainer, state, getAtlasData(state));
    });
  });

  listEl.querySelectorAll(".atlas-inspect-route-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-inspect-route-id");
      const target = getAtlasData(state).routes.find((r) => r.id === id);
      if (target) openRouteDetailsModal(paneContainer, state, target);
    });
  });
}

function wireAtlasToolbar(paneContainer, state, atlasData) {
  const activeMap = atlasData.maps.find((m) => m.id === currentMapId) || atlasData.maps[0];
  const codexRegistry = buildCodexRegistry(state.entities);

  paneContainer.querySelectorAll(".atlas-mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentMode = btn.getAttribute("data-atlas-mode") || "pan";
      setModeButtonsUI(paneContainer, currentMode);
    });
  });

  paneContainer.querySelector("#atlas-back-overland-btn")?.addEventListener("click", () => {
    if (atlasData.maps[0]) {
      currentMapId = atlasData.maps[0].id;
      savedMapCenter = null;
      savedMapZoom = null;
      renderInteractiveAtlasChapter(paneContainer, state);
    }
  });

  paneContainer.querySelector("#atlas-map-selector")?.addEventListener("change", (e) => {
    currentMapId = e.target.value;
    savedMapCenter = null;
    savedMapZoom = null;
    renderInteractiveAtlasChapter(paneContainer, state);
  });

  paneContainer.querySelector("#atlas-fullscreen-btn")?.addEventListener("click", () => {
    isFullScreen = !isFullScreen;
    renderInteractiveAtlasChapter(paneContainer, state);
  });

  paneContainer.querySelector("#atlas-toggle-layers-btn")?.addEventListener("click", () => {
    isLayersOpen = !isLayersOpen;
    if (isLayersOpen) isSettingsOpen = false;
    paneContainer.querySelector("#atlas-layers-panel")?.classList.toggle("hidden", !isLayersOpen);
    paneContainer.querySelector("#atlas-settings-panel")?.classList.toggle("hidden", !isSettingsOpen);
  });
  paneContainer.querySelector("#atlas-close-layers-btn")?.addEventListener("click", () => {
    isLayersOpen = false;
    paneContainer.querySelector("#atlas-layers-panel")?.classList.add("hidden");
  });

  paneContainer.querySelector("#atlas-toggle-settings-btn")?.addEventListener("click", () => {
    isSettingsOpen = !isSettingsOpen;
    if (isSettingsOpen) isLayersOpen = false;
    paneContainer.querySelector("#atlas-settings-panel")?.classList.toggle("hidden", !isSettingsOpen);
    paneContainer.querySelector("#atlas-layers-panel")?.classList.toggle("hidden", !isLayersOpen);
  });
  paneContainer.querySelector("#atlas-close-settings-btn")?.addEventListener("click", () => {
    isSettingsOpen = false;
    paneContainer.querySelector("#atlas-settings-panel")?.classList.add("hidden");
  });

  // Live Grid & Scale Calibration Preview while editing Map Settings
  ["#atlas-cfg-px", "#atlas-cfg-dist", "#atlas-cfg-unit", "#atlas-cfg-grid"].forEach((sel) => {
    const el = paneContainer.querySelector(sel);
    if (!el) return;
    const onLiveUpdate = () => {
      updateGridAndScale(paneContainer, activeMap);
      updateDrawingDistanceUI(paneContainer, activeMap);
    };
    el.addEventListener("input", onLiveUpdate);
    el.addEventListener("change", onLiveUpdate);
  });

  // Searchable Linked Codex Location picker inside Map Settings
  wireCodexSearchPicker({
    inputEl: paneContainer.querySelector("#atlas-cfg-linked-search"),
    hiddenIdEl: paneContainer.querySelector("#atlas-cfg-linked-id"),
    resultsEl: paneContainer.querySelector("#atlas-cfg-linked-results"),
    clearBtnEl: paneContainer.querySelector("#atlas-cfg-linked-clear"),
    registry: codexRegistry,
    prioritizeCategories: ["town", "kingdom", "market", "faction", "event"]
  });

  paneContainer.querySelector("#atlas-new-map-btn")?.addEventListener("click", () => {
    openNewMapModal(paneContainer, state);
  });

  paneContainer.querySelector("#atlas-save-settings-btn")?.addEventListener("click", async () => {
    const fresh = getAtlasData(state);
    const prevMap = fresh.maps.find((m) => m.id === currentMapId);
    const name = paneContainer.querySelector("#atlas-cfg-name")?.value.trim() || "Overland Map";
    const url = paneContainer.querySelector("#atlas-cfg-url")?.value.trim() || "";
    const px = Math.max(10, parseFloat(paneContainer.querySelector("#atlas-cfg-px")?.value) || 50);
    const dist = Math.max(0.1, parseFloat(paneContainer.querySelector("#atlas-cfg-dist")?.value) || 10);
    const unit = paneContainer.querySelector("#atlas-cfg-unit")?.value.trim() || "Miles";
    const showGrid = Boolean(paneContainer.querySelector("#atlas-cfg-grid")?.checked);
    const linkedCodexId = paneContainer.querySelector("#atlas-cfg-linked-id")?.value || "";
    const urlChanged = prevMap && prevMap.url !== url;

    fresh.maps = fresh.maps.map((m) =>
      m.id === currentMapId
        ? { ...m, name, url, pixelsPerSquare: px, milesPerSquare: dist, unit, showGrid, linkedCodexId }
        : m
    );
    isSettingsOpen = false;
    await persistAtlasData(state, fresh, { resetView: Boolean(urlChanged) });
    showAtlasToast("Map settings saved!", "success");
    if (paneContainer.isConnected) {
      renderInteractiveAtlasChapter(paneContainer, state);
    }
  });

  paneContainer.querySelector("#atlas-delete-map-btn")?.addEventListener("click", () => {
    openDeleteConfirmModal("Delete Map?", `Delete "${activeMap.name}" from this campaign?`, async () => {
      const fresh = getAtlasData(state);
      if (fresh.maps.length <= 1) return;
      const deletedMapId = currentMapId;
      fresh.maps = fresh.maps.filter((m) => m.id !== deletedMapId);
      fresh.pins = fresh.pins.filter((p) => (p.mapId || "default-world") !== deletedMapId);
      fresh.routes = fresh.routes.filter((r) => (r.mapId || "default-world") !== deletedMapId);
      fresh.stickers = fresh.stickers.filter((s) => (s.mapId || "default-world") !== deletedMapId);
      currentMapId = fresh.maps[0].id;
      activeRouteIds = fresh.routes
        .filter((r) => (r.mapId || "default-world") === currentMapId)
        .map((r) => r.id);
      isSettingsOpen = false;
      await persistAtlasData(state, fresh, { resetView: true });
      showAtlasToast("Map deleted.", "success");
      if (paneContainer.isConnected) {
        renderInteractiveAtlasChapter(paneContainer, state);
      }
    });
  });

  paneContainer.querySelector("#atlas-mark-stop-btn")?.addEventListener("click", () => {
    if (drawingPoints.length < 2) {
      showAtlasToast("Draw at least two points before marking a stop.", "error");
      return;
    }
    const lastIdx = drawingPoints.length - 1;
    if (!drawingStopIndices.includes(lastIdx)) {
      drawingStopIndices.push(lastIdx);
      renderDrawingMarkers();
      showAtlasToast(`Marked Stop #${drawingStopIndices.length} on route.`, "info");
    }
  });

  paneContainer.querySelector("#atlas-undo-pt-btn")?.addEventListener("click", () => {
    if (drawingPoints.length > 0) {
      const poppedIdx = drawingPoints.length - 1;
      drawingPoints.pop();
      drawingStopIndices = drawingStopIndices.filter((i) => i !== poppedIdx);
      if (drawingPolyline) {
        drawingPolyline.setLatLngs(drawingPoints);
      }
      renderDrawingMarkers();
      updateDrawingDistanceUI(paneContainer, activeMap);
    }
  });

  paneContainer.querySelector("#atlas-finish-route-btn")?.addEventListener("click", () => {
    if (drawingPoints.length < 2) {
      showAtlasToast("Draw at least two points before saving a route.", "error");
      return;
    }
    openSaveRouteModal(paneContainer, state, activeMap);
  });

  const notesDetails = paneContainer.querySelector("#atlas-notes-details");
  notesDetails?.addEventListener("toggle", () => {
    isNotesOpen = Boolean(notesDetails.open);
  });

  paneContainer.querySelector("#atlas-save-notes-btn")?.addEventListener("click", async () => {
    const notesInput = paneContainer.querySelector("#atlas-world-notes");
    const statusEl = paneContainer.querySelector("#atlas-notes-status");
    const nextNotes = notesInput ? notesInput.value : "";
    if (statusEl) {
      statusEl.textContent = "Saving notes...";
      statusEl.className = "text-[11px] text-amber-300";
    }
    try {
      const fresh = getAtlasData(state);
      fresh.worldMapNotes = nextNotes;
      isNotesOpen = true;
      await persistAtlasData(state, fresh);
      showAtlasToast("Atlas notes saved!", "success");
      if (statusEl && statusEl.isConnected) {
        statusEl.textContent = "Notes saved to your campaign.";
        statusEl.className = "text-[11px] text-emerald-400";
      }
    } catch (err) {
      console.error("Failed to save Atlas notes:", err);
      showAtlasToast("Could not save Atlas notes. Please try again.", "error");
      if (statusEl && statusEl.isConnected) {
        statusEl.textContent = "Save failed. Please try again.";
        statusEl.className = "text-[11px] text-rose-400";
      }
    }
  });
}

// ============================================================================
// 7. REALMFORGE-STYLED ATLAS MODALS
// ============================================================================

function getOrCreateAtlasModal() {
  let modal = document.getElementById("realmforge-atlas-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-atlas-modal";
    modal.className = "fixed inset-0 z-[95] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";
    document.body.appendChild(modal);
  }
  modal.classList.remove("hidden");
  return modal;
}

function closeAtlasModal() {
  document.getElementById("realmforge-atlas-modal")?.classList.add("hidden");
}

function openNewMapModal(paneContainer, state) {
  const modal = getOrCreateAtlasModal();
  const codex = buildCodexRegistry(state.entities);
  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-5 space-y-4">
      <h2 class="font-rpg-display text-lg font-bold text-amber-100">Create New Map / Sub-Map</h2>
      <div class="space-y-3 text-xs">
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1">Map Name *</label>
          <input type="text" id="atlas-new-name" placeholder="e.g., Oakhaven City Map, Sunken Crypt"
            class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1">Image URL (Optional)</label>
          <input type="url" id="atlas-new-url" placeholder="https://... (defaults to parchment texture)"
            class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div class="relative">
          <label class="block font-bold uppercase text-slate-300 mb-1">Link to Codex Location (Optional Sub-Map)</label>
          <div class="flex items-center gap-1">
            <input type="text" id="atlas-new-linked-search" placeholder="Search city, realm, or dungeon..." autocomplete="off"
              class="flex-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white" />
            <button type="button" id="atlas-new-linked-clear" class="hidden text-slate-400 hover:text-white px-2 py-1">✕</button>
          </div>
          <input type="hidden" id="atlas-new-linked-id" value="" />
          <div id="atlas-new-linked-results" class="hidden absolute left-0 right-0 top-[54px] z-20 max-h-40 overflow-y-auto rounded-lg bg-slate-950 border border-amber-500/40 shadow-2xl divide-y divide-slate-800/70"></div>
          <p class="text-[11px] text-slate-400 mt-1">When linked, clicking that pin on your overland map reveals an <strong>Enter Local Map</strong> button.</p>
        </div>
      </div>
      <div class="flex justify-end gap-2">
        <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3.5 py-1.5 rounded-lg">Cancel</button>
        <button type="button" id="atlas-modal-confirm" class="rpg-btn-primary text-xs px-4 py-1.5 rounded-lg font-semibold">Create Map</button>
      </div>
    </div>
  `;

  wireCodexSearchPicker({
    inputEl: modal.querySelector("#atlas-new-linked-search"),
    hiddenIdEl: modal.querySelector("#atlas-new-linked-id"),
    resultsEl: modal.querySelector("#atlas-new-linked-results"),
    clearBtnEl: modal.querySelector("#atlas-new-linked-clear"),
    registry: codex
  });

  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-confirm")?.addEventListener("click", async () => {
    const name = modal.querySelector("#atlas-new-name")?.value.trim();
    if (!name) return;
    const url = modal.querySelector("#atlas-new-url")?.value.trim() || DEFAULT_ATLAS_PAPER_URL;
    const linkedCodexId = modal.querySelector("#atlas-new-linked-id")?.value || "";
    const fresh = getAtlasData(state);
    const newMap = {
      id: genId("map"),
      name,
      url,
      pixelsPerSquare: 50,
      milesPerSquare: 5,
      unit: "Miles",
      showGrid: true,
      linkedCodexId
    };
    fresh.maps.push(newMap);
    currentMapId = newMap.id;
    activeRouteIds = [];
    currentMode = "pan";
    closeAtlasModal();
    await persistAtlasData(state, fresh, { resetView: true });
    showAtlasToast(`Created "${name}"!`, "success");
    if (paneContainer.isConnected) {
      renderInteractiveAtlasChapter(paneContainer, state);
    }
  });
}

function openPinModal(paneContainer, state, lat, lng, existingPin = null) {
  const modal = getOrCreateAtlasModal();
  const codex = buildCodexRegistry(state.entities);
  const isEdit = Boolean(existingPin);
  let selectedIcon = existingPin?.icon || "star";
  let selectedColor = existingPin?.color || "#7c2218";
  let pendingQuickCreateCategory = "";

  const linkedExisting = existingPin?.codexId
    ? codex.find((c) => c.id === existingPin.codexId)
    : null;

  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-5 max-h-[88vh] flex flex-col">
      <div class="shrink-0 pb-3 border-b border-slate-800 flex items-center justify-between">
        <h2 class="font-rpg-display text-lg font-bold text-amber-100">
          ${isEdit ? "Edit Atlas Pin" : "Drop Atlas Pin"}
        </h2>
        <button type="button" id="atlas-modal-close-x" class="text-slate-400 hover:text-white text-sm px-1">✕</button>
      </div>

      <div class="overflow-y-auto flex-1 min-h-0 py-3 pr-1 space-y-3.5 text-xs">
        <!-- Searchable Location / Codex Picker -->
        <div class="relative">
          <label class="block font-bold uppercase text-slate-300 mb-1">Location / Pin Name *</label>
          <div class="flex items-center gap-1">
            <input type="text" id="atlas-pin-label" value="${escapeHtml(linkedExisting?.name || existingPin?.customLabel || "")}"
              placeholder="Search Codex or type a new location name..." autocomplete="off"
              class="flex-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white" />
            <button type="button" id="atlas-pin-clear-codex" class="${existingPin?.codexId ? "" : "hidden"} text-slate-400 hover:text-white px-2 py-1" title="Clear link">✕</button>
          </div>
          <input type="hidden" id="atlas-pin-codex" value="${escapeHtml(existingPin?.codexId || "")}" />
          <div id="atlas-pin-codex-results" class="hidden absolute left-0 right-0 top-[56px] z-30 max-h-48 overflow-y-auto rounded-lg bg-slate-950 border border-amber-500/40 shadow-2xl divide-y divide-slate-800/70"></div>
          <div id="atlas-pin-link-status" class="text-[11px] mt-1 ${linkedExisting ? "text-emerald-300" : "text-slate-400"}">
            ${
              linkedExisting
                ? `Linked to Codex: ${escapeHtml(linkedExisting.name)} (${escapeHtml(getCategoryShortLabel(linkedExisting.categoryId))})`
                : "Tip: Pick a Codex entry from the list or create a new Settlement/Realm right here."
            }
          </div>
        </div>

        <!-- Visual Pin Icon Picker -->
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1.5">Pin Icon</label>
          <div id="atlas-pin-icon-grid" class="grid grid-cols-8 gap-1 p-2 rounded-lg bg-slate-950/80 border border-slate-800 max-h-32 overflow-y-auto">
            ${ATLAS_PIN_ICONS.map(
              (ic) => `
              <button type="button" data-pin-icon="${ic.id}" title="${escapeHtml(ic.label)}"
                class="atlas-pin-icon-btn h-8 rounded-md border flex items-center justify-center transition ${
                  selectedIcon === ic.id
                    ? "bg-amber-500/30 border-amber-400 text-amber-100"
                    : "bg-slate-900/80 border-slate-800 text-slate-300 hover:border-amber-400/50 hover:text-white"
                }">
                <i data-lucide="${ic.id}" class="w-4 h-4"></i>
              </button>
            `
            ).join("")}
          </div>
          <input type="text" id="atlas-pin-icon-input" value="${escapeHtml(selectedIcon)}"
            placeholder="Lucide icon name or custom image URL (https://...)"
            class="mt-1.5 w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] text-slate-200" />
        </div>

        <!-- Badge Color Swatches -->
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1.5">Pin Color</label>
          <div class="flex items-center gap-2 flex-wrap">
            ${ATLAS_PIN_COLORS.map(
              (col) => `
              <button type="button" data-pin-color="${col.id}" title="${escapeHtml(col.label)}"
                class="atlas-pin-color-btn w-7 h-7 rounded-full border-2 transition ${
                  selectedColor === col.id ? "border-amber-300 scale-110 ring-2 ring-amber-400/40" : "border-slate-700"
                }"
                style="background:${col.id};"></button>
            `
            ).join("")}
          </div>
        </div>

        <!-- Note -->
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1">Short Landmark Note (Optional)</label>
          <input type="text" id="atlas-pin-note" value="${escapeHtml(existingPin?.note || "")}" placeholder="Quick landmark note..."
            class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white" />
        </div>
      </div>

      <div class="shrink-0 pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
        ${
          isEdit
            ? `<button type="button" id="atlas-pin-delete-btn" class="text-xs text-rose-400 hover:underline font-semibold">Delete Pin</button>`
            : `<span></span>`
        }
        <div class="flex items-center gap-2">
          <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3.5 py-1.5 rounded-lg">Cancel</button>
          <button type="button" id="atlas-modal-confirm" class="rpg-btn-primary text-xs px-4 py-1.5 rounded-lg font-semibold">
            ${isEdit ? "Save Pin" : "Drop Pin"}
          </button>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  const iconInput = modal.querySelector("#atlas-pin-icon-input");
  const statusEl = modal.querySelector("#atlas-pin-link-status");

  wireCodexSearchPicker({
    inputEl: modal.querySelector("#atlas-pin-label"),
    hiddenIdEl: modal.querySelector("#atlas-pin-codex"),
    resultsEl: modal.querySelector("#atlas-pin-codex-results"),
    clearBtnEl: modal.querySelector("#atlas-pin-clear-codex"),
    registry: codex,
    allowQuickCreate: true,
    onSelect: ({ id, name, createCategory }) => {
      pendingQuickCreateCategory = createCategory || "";
      if (!statusEl) return;
      if (id) {
        const entry = codex.find((c) => c.id === id);
        statusEl.textContent = `Linked to Codex: ${entry?.name || name} (${getCategoryShortLabel(entry?.categoryId)})`;
        statusEl.className = "text-[11px] mt-1 text-emerald-300";
      } else if (createCategory) {
        const catLabel = createCategory === "kingdom" ? "Realm / Province" : "Settlement";
        statusEl.textContent = `Will create a new ${catLabel} "${name}" in Atlas & Realms and link this pin.`;
        statusEl.className = "text-[11px] mt-1 text-amber-300";
      } else {
        statusEl.textContent = "Custom Map Pin (not linked to a Codex entry).";
        statusEl.className = "text-[11px] mt-1 text-slate-400";
      }
    }
  });

  modal.querySelectorAll(".atlas-pin-icon-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedIcon = btn.getAttribute("data-pin-icon") || "star";
      if (iconInput) iconInput.value = selectedIcon;
      modal.querySelectorAll(".atlas-pin-icon-btn").forEach((b) => {
        const active = b.getAttribute("data-pin-icon") === selectedIcon;
        b.className = `atlas-pin-icon-btn h-8 rounded-md border flex items-center justify-center transition ${
          active
            ? "bg-amber-500/30 border-amber-400 text-amber-100"
            : "bg-slate-900/80 border-slate-800 text-slate-300 hover:border-amber-400/50 hover:text-white"
        }`;
      });
    });
  });

  iconInput?.addEventListener("input", () => {
    selectedIcon = iconInput.value.trim() || "star";
  });

  modal.querySelectorAll(".atlas-pin-color-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedColor = btn.getAttribute("data-pin-color") || "#7c2218";
      modal.querySelectorAll(".atlas-pin-color-btn").forEach((b) => {
        const active = b.getAttribute("data-pin-color") === selectedColor;
        b.className = `atlas-pin-color-btn w-7 h-7 rounded-full border-2 transition ${
          active ? "border-amber-300 scale-110 ring-2 ring-amber-400/40" : "border-slate-700"
        }`;
      });
    });
  });

  modal.querySelector("#atlas-modal-close-x")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);

  modal.querySelector("#atlas-pin-delete-btn")?.addEventListener("click", () => {
    if (!existingPin) return;
    openDeleteConfirmModal(
      "Remove Map Pin?",
      `Remove "${existingPin.customLabel || "Map Pin"}" from this map? (Any linked Codex entry stays safe.)`,
      async () => {
        const fresh = getAtlasData(state);
        fresh.pins = fresh.pins.filter((p) => p.id !== existingPin.id);
        await persistAtlasData(state, fresh);
        if (paneContainer.isConnected) {
          renderEntities(paneContainer, state, fresh);
        }
        showAtlasToast("Pin removed.", "success");
      }
    );
  });

  modal.querySelector("#atlas-modal-confirm")?.addEventListener("click", async () => {
    const label = modal.querySelector("#atlas-pin-label")?.value.trim() || "";
    let codexId = modal.querySelector("#atlas-pin-codex")?.value || "";
    const note = modal.querySelector("#atlas-pin-note")?.value.trim() || "";
    const finalIcon = (iconInput?.value || selectedIcon || "star").trim();
    if (!label && !codexId) {
      showAtlasToast("Please enter a location name or pick a Codex entry.", "error");
      return;
    }

    const confirmBtn = modal.querySelector("#atlas-modal-confirm");
    if (confirmBtn) {
      confirmBtn.disabled = true;
      confirmBtn.textContent = "Saving...";
    }

    try {
      // Optional 1-click creation of a brand-new Settlement or Realm right from the map!
      if (!codexId && pendingQuickCreateCategory && label) {
        await createCodexEntryInChapter(state, pendingQuickCreateCategory, label, note);
        const refreshedCodex = buildCodexRegistry(state.entities);
        const created = refreshedCodex.find((c) => c.normName === label.toLowerCase());
        if (created) codexId = created.id;
      }

      const fresh = getAtlasData(state);
      if (isEdit) {
        fresh.pins = fresh.pins.map((p) =>
          p.id === existingPin.id
            ? { ...p, codexId, customLabel: label || p.customLabel || "Map Pin", note, icon: finalIcon, color: selectedColor }
            : p
        );
      } else {
        fresh.pins.push({
          id: genId("pin"),
          mapId: currentMapId,
          lat,
          lng,
          codexId,
          customLabel: label || "Map Pin",
          note,
          icon: finalIcon,
          color: selectedColor
        });
      }

      currentMode = "pan";
      closeAtlasModal();
      await persistAtlasData(state, fresh);
      if (paneContainer.isConnected) {
        setModeButtonsUI(paneContainer, "pan");
        renderEntities(paneContainer, state, fresh);
      }
      showAtlasToast(isEdit ? "Pin updated!" : "Pin placed on Atlas!", "success");
    } catch (err) {
      console.error("Failed to save Atlas pin:", err);
      showAtlasToast("Could not save pin. Please try again.", "error");
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.textContent = isEdit ? "Save Pin" : "Drop Pin";
      }
    }
  });
}

function openPinDetailsModal(paneContainer, state, pin) {
  const modal = getOrCreateAtlasModal();
  const iconVal = (pin.icon || "star").trim();
  const bg = pin.color || "#7c2218";
  const isImageUrl = iconVal.startsWith("http://") || iconVal.startsWith("https://") || iconVal.startsWith("data:image");

  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-sm w-full p-5 space-y-4">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          ${
            isImageUrl
              ? `<img src="${escapeHtml(iconVal)}" alt="" class="w-10 h-10 object-contain rounded-lg shrink-0" />`
              : `<span class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 border-2 border-amber-400 text-amber-100" style="background:${escapeHtml(bg)};">
                  <i data-lucide="${escapeHtml(iconVal)}" class="w-5 h-5"></i>
                </span>`
          }
          <div class="min-w-0">
            <h2 class="font-rpg-display text-lg font-bold text-amber-100 truncate">${escapeHtml(pin.customLabel || "Map Pin")}</h2>
            <span class="text-[10px] uppercase tracking-wider text-slate-400">Custom Map Pin</span>
          </div>
        </div>
        <button type="button" id="atlas-modal-close-x" class="text-slate-400 hover:text-white text-sm px-1">✕</button>
      </div>

      <div class="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-200 leading-relaxed whitespace-pre-line">
        ${pin.note ? escapeHtml(pin.note) : '<span class="text-slate-500 italic">No landmark notes yet. Click Edit Pin to add notes or link to the Codex.</span>'}
      </div>

      <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
        <button type="button" id="atlas-pin-detail-del" class="text-xs text-rose-400 hover:underline font-semibold">Delete Pin</button>
        <div class="flex items-center gap-2">
          <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3 py-1.5 rounded-lg">Close</button>
          <button type="button" id="atlas-pin-detail-edit" class="rpg-btn-primary text-xs px-3.5 py-1.5 rounded-lg font-semibold">Edit Pin</button>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();
  modal.querySelector("#atlas-modal-close-x")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-pin-detail-edit")?.addEventListener("click", () => {
    openPinModal(paneContainer, state, pin.lat, pin.lng, pin);
  });
  modal.querySelector("#atlas-pin-detail-del")?.addEventListener("click", () => {
    openDeleteConfirmModal("Remove Map Pin?", `Remove "${pin.customLabel || "Map Pin"}" from this map?`, async () => {
      const fresh = getAtlasData(state);
      fresh.pins = fresh.pins.filter((p) => p.id !== pin.id);
      await persistAtlasData(state, fresh);
      if (paneContainer.isConnected) {
        renderEntities(paneContainer, state, fresh);
      }
      showAtlasToast("Pin removed.", "success");
    });
  });
}

function openStickerModal(paneContainer, state, lat, lng) {
  const modal = getOrCreateAtlasModal();
  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-5 space-y-4">
      <h2 class="font-rpg-display text-lg font-bold text-amber-100">Add Map Sticker</h2>
      <div class="space-y-2 text-xs">
        <label class="block font-bold uppercase text-slate-300">Sticker Image URL *</label>
        <input type="url" id="atlas-sticker-url" placeholder="https://... (Transparent PNG crest, ship, monster icon)"
          class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white" />
      </div>
      <div class="flex justify-end gap-2">
        <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3.5 py-1.5 rounded-lg">Cancel</button>
        <button type="button" id="atlas-modal-confirm" class="rpg-btn-primary text-xs px-4 py-1.5 rounded-lg font-semibold">Place Sticker</button>
      </div>
    </div>
  `;
  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-confirm")?.addEventListener("click", () => {
    const url = modal.querySelector("#atlas-sticker-url")?.value.trim();
    if (!url) return;
    const probe = new Image();
    probe.onload = async function () {
      let w = this.width || 120;
      let h = this.height || 120;
      if (w > 200) {
        h = Math.round((h * 200) / w);
        w = 200;
      }
      const fresh = getAtlasData(state);
      fresh.stickers.push({
        id: genId("sticker"),
        mapId: currentMapId,
        url,
        lat,
        lng,
        width: w,
        height: h,
        opacity: 1
      });
      closeAtlasModal();
      await persistAtlasData(state, fresh);
      if (paneContainer.isConnected) {
        renderEntities(paneContainer, state, fresh);
      }
      showAtlasToast("Sticker placed!", "success");
    };
    probe.onerror = () => showAtlasToast("Could not load sticker image URL.", "error");
    probe.src = url;
  });
}

function openStickerEditModal(paneContainer, state, sticker) {
  const modal = getOrCreateAtlasModal();
  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-sm w-full p-5 space-y-4">
      <h2 class="font-rpg-display text-lg font-bold text-amber-100">Sticker Settings</h2>
      <div class="space-y-4 text-xs">
        <div>
          <label class="flex justify-between font-bold text-slate-300 mb-1">
            <span>Size</span>
            <span id="atlas-st-w-val" class="text-amber-300">${sticker.width}px</span>
          </label>
          <input type="range" id="atlas-st-w" min="20" max="600" value="${sticker.width}" class="w-full accent-amber-400" />
        </div>
        <div>
          <label class="flex justify-between font-bold text-slate-300 mb-1">
            <span>Opacity</span>
            <span id="atlas-st-op-val" class="text-amber-300">${Math.round((sticker.opacity ?? 1) * 100)}%</span>
          </label>
          <input type="range" id="atlas-st-op" min="0.1" max="1" step="0.05" value="${sticker.opacity ?? 1}" class="w-full accent-amber-400" />
        </div>
      </div>
      <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
        <button type="button" id="atlas-st-del" class="text-xs text-rose-400 hover:underline">Remove Sticker</button>
        <div class="flex gap-2">
          <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3 py-1.5 rounded-lg">Cancel</button>
          <button type="button" id="atlas-modal-confirm" class="rpg-btn-primary text-xs px-3.5 py-1.5 rounded-lg font-semibold">Apply</button>
        </div>
      </div>
    </div>
  `;
  const wInput = modal.querySelector("#atlas-st-w");
  const opInput = modal.querySelector("#atlas-st-op");
  wInput?.addEventListener("input", () => {
    modal.querySelector("#atlas-st-w-val").textContent = `${wInput.value}px`;
  });
  opInput?.addEventListener("input", () => {
    modal.querySelector("#atlas-st-op-val").textContent = `${Math.round(parseFloat(opInput.value) * 100)}%`;
  });
  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-st-del")?.addEventListener("click", async () => {
    const fresh = getAtlasData(state);
    fresh.stickers = fresh.stickers.filter((s) => s.id !== sticker.id);
    closeAtlasModal();
    await persistAtlasData(state, fresh);
    if (paneContainer.isConnected) {
      renderEntities(paneContainer, state, fresh);
    }
    showAtlasToast("Sticker removed.", "success");
  });
  modal.querySelector("#atlas-modal-confirm")?.addEventListener("click", async () => {
    const newW = parseInt(wInput.value, 10) || sticker.width;
    const ratio = sticker.height / Math.max(1, sticker.width);
    const fresh = getAtlasData(state);
    const idx = fresh.stickers.findIndex((s) => s.id === sticker.id);
    closeAtlasModal();
    if (idx > -1) {
      fresh.stickers[idx].width = newW;
      fresh.stickers[idx].height = Math.round(newW * ratio);
      fresh.stickers[idx].opacity = parseFloat(opInput.value) || 1;
      await persistAtlasData(state, fresh);
    }
    if (paneContainer.isConnected) {
      renderEntities(paneContainer, state, fresh);
    }
  });
}

function buildTravelModeOptionsHtml(selectedMode = "foot") {
  const groups = ["Overland", "Nautical", "Aerial"];
  return groups
    .map((grp) => {
      const items = TRAVEL_MODES.filter((m) => m.group === grp);
      return `<optgroup label="${grp}">
        ${items
          .map(
            (m) =>
              `<option value="${m.id}" ${m.id === selectedMode ? "selected" : ""}>${escapeHtml(m.label)}</option>`
          )
          .join("")}
      </optgroup>`;
    })
    .join("");
}

function openSaveRouteModal(paneContainer, state, activeMap, existingRoute = null) {
  const isEdit = Boolean(existingRoute);
  const dist = isEdit ? existingRoute.distance || 0 : computeDrawingDistance(activeMap);
  const unit = isEdit ? existingRoute.unit || "Miles" : activeMap.unit || "Miles";
  const codex = buildCodexRegistry(state.entities);
  const modal = getOrCreateAtlasModal();

  const initialStops = isEdit
    ? Array.isArray(existingRoute.stops)
      ? existingRoute.stops
      : []
    : drawingStopIndices.map((_ptIdx, idx) => ({ desc: `Camp / Stop ${idx + 1}`, hours: 8 }));

  const linkedCodexEntry = existingRoute?.codexId
    ? codex.find((c) => c.id === existingRoute.codexId)
    : null;

  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-5 max-h-[90vh] flex flex-col">
      <div class="shrink-0 pb-3 border-b border-slate-800 flex items-center justify-between">
        <h2 class="font-rpg-display text-lg font-bold text-amber-100">
          ${isEdit ? "Edit Travel Route" : "Save Travel Route"}
        </h2>
        <button type="button" id="atlas-modal-close-x" class="text-slate-400 hover:text-white text-sm px-1">✕</button>
      </div>

      <div class="overflow-y-auto flex-1 min-h-0 py-3 pr-1 space-y-3 text-xs">
        <div class="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between">
          <span class="text-slate-300">Measured Distance:</span>
          <strong class="text-amber-300 text-sm">${dist} ${escapeHtml(unit)}</strong>
        </div>

        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1">Route Name *</label>
          <input type="text" id="atlas-route-name" value="${escapeHtml(existingRoute?.name || "")}"
            placeholder="e.g., King's Road to Oakhaven"
            class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white" />
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block font-bold uppercase text-slate-300 mb-1">Travel Mode</label>
            <select id="atlas-rt-mode" class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white">
              ${buildTravelModeOptionsHtml(existingRoute?.travelMode || "foot")}
            </select>
          </div>
          <div>
            <label class="block font-bold uppercase text-slate-300 mb-1">Pace</label>
            <select id="atlas-rt-pace" class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white">
              <option value="normal" ${(existingRoute?.pace || "normal") === "normal" ? "selected" : ""}>Normal Pace</option>
              <option value="fast" ${existingRoute?.pace === "fast" ? "selected" : ""}>Fast (+25% speed)</option>
              <option value="slow" ${existingRoute?.pace === "slow" ? "selected" : ""}>Slow (-25% speed)</option>
              <option value="forced" ${existingRoute?.pace === "forced" ? "selected" : ""}>Forced March (+4 hrs/day)</option>
            </select>
          </div>
        </div>

        <label class="inline-flex items-center gap-2 cursor-pointer">
          <input type="checkbox" id="atlas-rt-diff" ${existingRoute?.isDifficult ? "checked" : ""} class="rounded border-slate-700 bg-slate-900 text-amber-500" />
          <span class="text-slate-200">Difficult Terrain (×0.5 speed for overland)</span>
        </label>

        <!-- Named Journey Stops & Events -->
        <div class="pt-2 border-t border-slate-800 space-y-2">
          <div class="flex items-center justify-between">
            <label class="font-bold uppercase text-slate-300">Journey Stops &amp; Events</label>
            <button type="button" id="atlas-rt-add-stop" class="text-[11px] text-amber-300 hover:underline font-semibold inline-flex items-center gap-1">
              <i data-lucide="plus" class="w-3 h-3"></i>
              <span>Add Stop</span>
            </button>
          </div>
          <div id="atlas-rt-stops-list" class="space-y-1.5"></div>
        </div>

        <!-- Optional Linked Codex Quest / Location -->
        <div class="relative pt-1">
          <label class="block font-bold uppercase text-slate-300 mb-1">Link to Codex Quest / Entry (Optional)</label>
          <div class="flex items-center gap-1">
            <input type="text" id="atlas-rt-codex-search" value="${escapeHtml(linkedCodexEntry?.name || "")}"
              placeholder="Search quest, town, or faction..." autocomplete="off"
              class="flex-1 px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white" />
            <button type="button" id="atlas-rt-codex-clear" class="${existingRoute?.codexId ? "" : "hidden"} text-slate-400 hover:text-white px-2 py-1">✕</button>
          </div>
          <input type="hidden" id="atlas-rt-codex-id" value="${escapeHtml(existingRoute?.codexId || "")}" />
          <div id="atlas-rt-codex-results" class="hidden absolute left-0 right-0 top-[50px] z-30 max-h-36 overflow-y-auto rounded-lg bg-slate-950 border border-amber-500/40 shadow-2xl divide-y divide-slate-800/70"></div>
        </div>

        <div class="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-600/40 text-emerald-200 flex items-center justify-between">
          <span>Estimated Travel Time:</span>
          <strong id="atlas-rt-eta">—</strong>
        </div>
      </div>

      <div class="shrink-0 pt-3 border-t border-slate-800 flex justify-end gap-2">
        <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3.5 py-1.5 rounded-lg">Cancel</button>
        <button type="button" id="atlas-modal-confirm" class="rpg-btn-primary text-xs px-4 py-1.5 rounded-lg font-semibold">
          ${isEdit ? "Update Route" : "Save Route"}
        </button>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();

  const stopsListEl = modal.querySelector("#atlas-rt-stops-list");

  const collectStops = () =>
    Array.from(stopsListEl?.querySelectorAll(".atlas-stop-row") || []).map((row) => ({
      desc: row.querySelector(".atlas-stop-desc")?.value.trim() || "Journey Stop",
      hours: Math.max(0, parseFloat(row.querySelector(".atlas-stop-hrs")?.value) || 0)
    }));

  const updateEta = () => {
    const stops = collectStops();
    const totalStopHours = stops.reduce((sum, s) => sum + s.hours, 0);
    const res = computeRouteDuration(
      dist,
      modal.querySelector("#atlas-rt-mode")?.value || "foot",
      modal.querySelector("#atlas-rt-pace")?.value || "normal",
      Boolean(modal.querySelector("#atlas-rt-diff")?.checked),
      totalStopHours
    );
    const etaEl = modal.querySelector("#atlas-rt-eta");
    if (etaEl) etaEl.textContent = `${res.display} (@ ${res.mph} ${unit.toLowerCase()}/hr)`;
  };

  const appendStopRow = (desc = "", hours = 8) => {
    if (!stopsListEl) return;
    const row = document.createElement("div");
    row.className = "atlas-stop-row flex items-center gap-1.5";
    row.innerHTML = `
      <input type="text" class="atlas-stop-desc flex-1 px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white"
        value="${escapeHtml(desc)}" placeholder="e.g., Camp at Old Bridge, Ambush..." />
      <div class="flex items-center bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 shrink-0">
        <input type="number" min="0" step="0.5" value="${escapeHtml(String(hours))}"
          class="atlas-stop-hrs w-11 bg-transparent text-xs text-white text-right focus:outline-none" />
        <span class="text-[10px] text-slate-400 ml-1">hrs</span>
      </div>
      <button type="button" class="atlas-stop-remove text-slate-400 hover:text-rose-400 px-1.5 py-1 text-xs" title="Remove stop">✕</button>
    `;
    row.querySelector(".atlas-stop-hrs")?.addEventListener("input", updateEta);
    row.querySelector(".atlas-stop-remove")?.addEventListener("click", () => {
      row.remove();
      updateEta();
    });
    stopsListEl.appendChild(row);
  };

  initialStops.forEach((st) => appendStopRow(st.desc || "", st.hours ?? 8));
  modal.querySelector("#atlas-rt-add-stop")?.addEventListener("click", () => {
    appendStopRow(`Stop ${(stopsListEl?.children.length || 0) + 1}`, 4);
    updateEta();
  });

  wireCodexSearchPicker({
    inputEl: modal.querySelector("#atlas-rt-codex-search"),
    hiddenIdEl: modal.querySelector("#atlas-rt-codex-id"),
    resultsEl: modal.querySelector("#atlas-rt-codex-results"),
    clearBtnEl: modal.querySelector("#atlas-rt-codex-clear"),
    registry: codex,
    prioritizeCategories: ["event", "town", "kingdom", "faction"]
  });

  updateEta();
  modal.querySelectorAll("#atlas-rt-mode, #atlas-rt-pace, #atlas-rt-diff").forEach((el) => {
    el.addEventListener("change", updateEta);
    el.addEventListener("input", updateEta);
  });

  modal.querySelector("#atlas-modal-close-x")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-confirm")?.addEventListener("click", async () => {
    const name = modal.querySelector("#atlas-route-name")?.value.trim() || "Unnamed Route";
    const travelMode = modal.querySelector("#atlas-rt-mode")?.value || "foot";
    const pace = modal.querySelector("#atlas-rt-pace")?.value || "normal";
    const isDifficult = Boolean(modal.querySelector("#atlas-rt-diff")?.checked);
    const codexId = modal.querySelector("#atlas-rt-codex-id")?.value || "";
    const stops = collectStops();
    const totalStopHours = stops.reduce((sum, s) => sum + s.hours, 0);
    const calc = computeRouteDuration(dist, travelMode, pace, isDifficult, totalStopHours);

    const fresh = getAtlasData(state);
    if (isEdit) {
      fresh.routes = fresh.routes.map((r) =>
        r.id === existingRoute.id
          ? { ...r, name, travelMode, pace, isDifficult, stops, codexId, travelTime: calc.display }
          : r
      );
    } else {
      const newRoute = {
        id: genId("route"),
        mapId: currentMapId,
        name,
        codexId,
        points: drawingPoints.map((p) => ({ lat: p.lat, lng: p.lng })),
        stopIndices: [...drawingStopIndices],
        stops,
        travelMode,
        pace,
        isDifficult,
        distance: dist,
        unit,
        travelTime: calc.display
      };
      fresh.routes.push(newRoute);
      activeRouteIds.push(newRoute.id);
      drawingPoints = [];
      drawingStopIndices = [];
    }

    currentMode = "pan";
    closeAtlasModal();
    await persistAtlasData(state, fresh);
    if (paneContainer.isConnected) {
      setModeButtonsUI(paneContainer, "pan");
      renderRouteCheckboxes(paneContainer, state, fresh);
      renderEntities(paneContainer, state, fresh);
    }
    showAtlasToast(isEdit ? `Updated route "${name}"!` : `Saved route "${name}"!`, "success");
  });
}

function openRouteDetailsModal(paneContainer, state, route) {
  const modal = getOrCreateAtlasModal();
  const codex = buildCodexRegistry(state.entities);
  const linkedEntry = route.codexId ? codex.find((c) => c.id === route.codexId) : null;
  const modeMeta = TRAVEL_MODES.find((m) => m.id === route.travelMode);
  const stops = Array.isArray(route.stops) ? route.stops : [];

  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-5 space-y-4">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
            <i data-lucide="route" class="w-5 h-5 text-amber-300"></i>
          </span>
          <div class="min-w-0">
            <h2 class="font-rpg-display text-lg font-bold text-amber-100 truncate">${escapeHtml(route.name || "Saved Route")}</h2>
            <p class="text-[11px] text-slate-400">
              ${escapeHtml(modeMeta?.label || "Travel Route")}${route.pace && route.pace !== "normal" ? ` • ${escapeHtml(route.pace)} pace` : ""}${route.isDifficult ? " • Difficult terrain" : ""}
            </p>
          </div>
        </div>
        <button type="button" id="atlas-modal-close-x" class="text-slate-400 hover:text-white text-sm px-1">✕</button>
      </div>

      <div class="grid grid-cols-2 gap-2.5 text-xs">
        <div class="p-3 rounded-xl bg-slate-950/75 border border-slate-800">
          <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Distance</div>
          <div class="text-sm font-bold text-amber-300 mt-0.5">${route.distance || 0} ${escapeHtml(route.unit || "Miles")}</div>
        </div>
        <div class="p-3 rounded-xl bg-slate-950/75 border border-slate-800">
          <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Estimated Time</div>
          <div class="text-sm font-bold text-emerald-300 mt-0.5">${escapeHtml(route.travelTime || "—")}</div>
        </div>
      </div>

      ${
        stops.length > 0
          ? `<div class="space-y-1.5 text-xs">
              <div class="text-[10px] uppercase tracking-wider text-amber-300 font-bold">Journey Stops &amp; Events (${stops.length})</div>
              <div class="space-y-1 max-h-40 overflow-y-auto pr-1">
                ${stops
                  .map(
                    (s) => `
                  <div class="p-2 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2">
                    <span class="text-slate-200 truncate">${escapeHtml(s.desc || "Stop")}</span>
                    <span class="text-[11px] font-semibold text-amber-300 shrink-0">${s.hours || 0} hr(s)</span>
                  </div>
                `
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }

      ${
        linkedEntry
          ? `<button type="button" id="atlas-route-open-codex"
              class="w-full py-2 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-100 text-xs font-semibold flex items-center justify-center gap-2 transition">
              <i data-lucide="book-open" class="w-4 h-4 text-amber-300"></i>
              <span>Open Linked Codex: ${escapeHtml(linkedEntry.name)}</span>
            </button>`
          : ""
      }

      <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
        <button type="button" id="atlas-route-detail-del" class="text-xs text-rose-400 hover:underline font-semibold">Delete Route</button>
        <div class="flex items-center gap-2">
          <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3 py-1.5 rounded-lg">Close</button>
          <button type="button" id="atlas-route-detail-edit" class="rpg-btn-primary text-xs px-3.5 py-1.5 rounded-lg font-semibold">Edit Route</button>
        </div>
      </div>
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();
  modal.querySelector("#atlas-modal-close-x")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-route-open-codex")?.addEventListener("click", () => {
    closeAtlasModal();
    if (linkedEntry) openCodexDossierModal(linkedEntry);
  });
  modal.querySelector("#atlas-route-detail-edit")?.addEventListener("click", () => {
    const activeMap = getAtlasData(state).maps.find((m) => m.id === (route.mapId || currentMapId)) || getAtlasData(state).maps[0];
    openSaveRouteModal(paneContainer, state, activeMap, route);
  });
  modal.querySelector("#atlas-route-detail-del")?.addEventListener("click", () => {
    openDeleteConfirmModal("Delete Route?", `Delete "${route.name || "Saved Route"}" from this map?`, async () => {
      const fresh = getAtlasData(state);
      fresh.routes = fresh.routes.filter((r) => r.id !== route.id);
      activeRouteIds = activeRouteIds.filter((id) => id !== route.id);
      await persistAtlasData(state, fresh);
      if (paneContainer.isConnected) {
        renderRouteCheckboxes(paneContainer, state, fresh);
        renderEntities(paneContainer, state, fresh);
      }
      showAtlasToast("Route deleted.", "success");
    });
  });
}

function openDeleteConfirmModal(title, message, onConfirm, confirmLabel = "Delete") {
  const modal = getOrCreateAtlasModal();
  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-sm w-full p-5 space-y-4">
      <h2 class="font-rpg-display text-lg font-bold text-amber-100">${escapeHtml(title)}</h2>
      <p class="text-xs text-slate-300 leading-relaxed">${escapeHtml(message)}</p>
      <div class="flex justify-end gap-2">
        <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3.5 py-1.5 rounded-lg">Close</button>
        <button type="button" id="atlas-modal-confirm" class="rpg-btn-primary text-xs px-4 py-1.5 rounded-lg font-semibold">${escapeHtml(confirmLabel)}</button>
      </div>
    </div>
  `;
  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-confirm")?.addEventListener("click", async () => {
    closeAtlasModal();
    await onConfirm();
  });
}
