// chapter-atlas.js
// Dedicated interactive Leaflet Atlas module for RealmForge (Phase III • Atlas & Realms).
// Adapted from the user's Leaflet atlas with zero-lag GPU CSS variable scaling,
// multi-map support, SVG grid overlay, Codex-linked pins, draggable stickers,
// route drawing with live travel time calculation, and RealmForge tri-theme modals.
// All data persists in Firestore as an entity with type "interactive-atlas".

import { createEntity, updateEntity } from "./firebase-manager.js";
import { buildCodexRegistry, openCodexDossierModal } from "./codex-linker.js";
import { applyThemeToImages } from "./theme-manager.js";
import { isDnd5e, isPf1e, isDaggerheart } from "./system-rulesets.js";
import { syncTutorialOverlays } from "./ui-tutorial.js";

// ============================================================================
// 1. MODULE STATE & HELPERS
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

let rightDrag = false;
let lastMousePos = null;
let globalListenersWired = false;
let currentImgDimensions = { w: 2000, h: 1500 };

const DEFAULT_ATLAS_PAPER_URL = "https://www.transparenttextures.com/patterns/aged-paper.png";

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
  { id: "foot", label: "On Foot (Standard)", mph: 3, hoursPerDay: 8, canBeDifficult: true },
  { id: "horse", label: "Mounted / Horseback", mph: 4, hoursPerDay: 8, canBeDifficult: true },
  { id: "wagon", label: "Wagon / Carriage", mph: 2.5, hoursPerDay: 8, canBeDifficult: true },
  { id: "ship", label: "Sailing Ship", mph: 4, hoursPerDay: 24, canBeDifficult: false },
  { id: "airship", label: "Airship / Flying", mph: 8, hoursPerDay: 24, canBeDifficult: false }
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
  if (!currentMapId || !atlasData.maps.some((m) => m.id === currentMapId)) {
    currentMapId = atlasData.maps[0].id;
  }
  const activeMap = atlasData.maps.find((m) => m.id === currentMapId) || atlasData.maps[0];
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
              Drag to pan • Pinch or scroll to zoom • Drop Codex pins, stickers &amp; routes (${rulesetLabel})
            </p>
          </div>
        </div>

        <div class="flex items-center gap-1.5 sm:gap-2 flex-wrap shrink-0">
          <div id="atlas-map-switcher-group" class="inline-flex items-center gap-1.5">
            <select id="atlas-map-selector"
              class="max-w-[160px] sm:max-w-none px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-amber-200 focus:outline-none focus:border-amber-400">
              ${atlasData.maps
                .map(
                  (m) =>
                    `<option value="${escapeHtml(m.id)}" ${m.id === currentMapId ? "selected" : ""}>${escapeHtml(m.name)}</option>`
                )
                .join("")}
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

        <!-- Collapsible Map Settings Panel -->
        <div id="atlas-settings-panel"
          class="${isSettingsOpen ? "" : "hidden"} absolute top-14 right-2.5 sm:right-3 z-[410] w-[min(18rem,calc(100%-1.25rem))] max-h-[72%] overflow-y-auto rpg-panel-ornate rounded-xl p-3.5 sm:p-4 space-y-3 shadow-2xl">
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
            <label class="inline-flex items-center gap-2 cursor-pointer pt-1">
              <input type="checkbox" id="atlas-cfg-grid" ${activeMap.showGrid !== false ? "checked" : ""}
                class="rounded border-slate-700 bg-slate-900 text-amber-500" />
              <span class="text-slate-200">Show Grid Overlay</span>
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
      if (savedMapCenter && savedMapZoom !== null) {
        mapInstance.setView(savedMapCenter, savedMapZoom, { animate: false });
      } else {
        mapInstance.fitBounds(bounds, { padding: [20, 20], animate: false });
      }
      updateScales();
      if (isFinal) {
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

function updateGridAndScale(paneContainer, activeMap) {
  if (!mapInstance) return;
  const pxSq = parseFloat(paneContainer.querySelector("#atlas-cfg-px")?.value) || activeMap.pixelsPerSquare || 50;
  const distSq = parseFloat(paneContainer.querySelector("#atlas-cfg-dist")?.value) || activeMap.milesPerSquare || 10;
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
      const baseH = 30;
      const html = `<div style="position:absolute;top:0;left:0;width:30px;height:${baseH}px;transform:translate(-50%,-100%) scale(var(--pin-scale,1));transform-origin:bottom center;pointer-events:auto;display:flex;align-items:center;justify-content:center;">
                      <span style="display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:999px;background:#7c2218;border:2px solid #fbbf24;color:#fef3c7;font-size:13px;box-shadow:0 4px 10px rgba(0,0,0,0.65);">★</span>
                    </div>`;

      const marker = L.marker([pin.lat, pin.lng], {
        icon: L.divIcon({ className: "custom-map-pin", html, iconSize: [0, 0], iconAnchor: [0, 0] }),
        draggable: currentMode === "pin"
      }).addTo(entityLayer);

      marker.isAtlasPin = true;
      marker.baseH = baseH;

      const codexEntry = pin.codexId
        ? codexRegistry.find((c) => c.id === pin.codexId || c.normName === (pin.customLabel || "").toLowerCase())
        : null;
      const hoverTitle = codexEntry?.name || pin.customLabel || "Map Pin";
      marker.hoverTitle = hoverTitle;
      marker.tooltipConfig = {
        direction: "top",
        offset: [0, -(baseH * initScale) + 4 * initScale],
        className: "bg-slate-950 text-amber-100 border border-amber-400/70 rounded font-bold text-[10px] px-2 py-0.5 shadow-md whitespace-nowrap",
        opacity: 0.95
      };
      marker.bindTooltip(hoverTitle, { ...marker.tooltipConfig, permanent: isZoomedIn });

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
          openDeleteConfirmModal("Remove Map Pin?", `Remove "${hoverTitle}" from this map? (Your Codex entry stays safe.)`, async () => {
            const fresh = getAtlasData(state);
            fresh.pins = fresh.pins.filter((p) => p.id !== pin.id);
            await persistAtlasData(state, fresh);
            if (paneContainer.isConnected) {
              renderEntities(paneContainer, state, fresh);
            }
            showAtlasToast("Pin removed.", "success");
          });
        } else if (currentMode === "pan") {
          if (codexEntry) {
            openCodexDossierModal(codexEntry);
          } else {
            openDeleteConfirmModal(hoverTitle, `Custom Map Pin (${pin.note || "No extra notes"})`, async () => {
              const fresh = getAtlasData(state);
              fresh.pins = fresh.pins.filter((p) => p.id !== pin.id);
              await persistAtlasData(state, fresh);
              if (paneContainer.isConnected) {
                renderEntities(paneContainer, state, fresh);
              }
              showAtlasToast("Pin removed.", "success");
            }, "Delete Pin");
          }
        }
      });
    });

  // Routes
  atlasData.routes
    .filter((r) => (r.mapId || "default-world") === currentMapId && activeRouteIds.includes(r.id))
    .forEach((route) => {
      const polyline = L.polyline(route.points || [], {
        color: "#ef4444",
        weight: Math.max(2, 4 * initScale),
        dashArray: "6, 10"
      }).addTo(entityLayer);
      polyline.isAtlasRouteLine = true;
      polyline.bindTooltip(`${route.name || "Route"} (${route.distance || 0} ${route.unit || "Miles"})`, {
        sticky: true,
        className: "bg-slate-950 text-amber-100 border border-amber-400/70 rounded font-bold text-[10px] px-2 py-0.5 shadow-md whitespace-nowrap"
      });

      polyline.on("click", () => {
        if (currentMode === "pan") {
          const desc = `Distance: ${route.distance} ${route.unit || "Miles"} • Time: ${route.travelTime || "—"}`;
          openDeleteConfirmModal(route.name || "Saved Route", desc, async () => {
            const fresh = getAtlasData(state);
            fresh.routes = fresh.routes.filter((r) => r.id !== route.id);
            activeRouteIds = activeRouteIds.filter((id) => id !== route.id);
            await persistAtlasData(state, fresh);
            if (paneContainer.isConnected) {
              renderRouteCheckboxes(paneContainer, state, fresh);
              renderEntities(paneContainer, state, fresh);
            }
            showAtlasToast("Route deleted.", "success");
          }, "Delete Route");
        }
      });
    });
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
  const pxSq = activeMap.pixelsPerSquare || 50;
  const distSq = activeMap.milesPerSquare || 10;
  return Math.round(((totalPx / pxSq) * distSq) * 10) / 10;
}

function updateDrawingDistanceUI(paneContainer, activeMap) {
  const el = paneContainer.querySelector("#atlas-dist-val");
  if (!el) return;
  const dist = computeDrawingDistance(activeMap);
  el.textContent = `${dist} ${activeMap.unit || "Miles"}`;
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
    <label class="flex items-start gap-2 p-1.5 rounded-lg bg-slate-900/80 border border-slate-800 cursor-pointer text-[11px]">
      <input type="checkbox" data-toggle-route-id="${escapeHtml(r.id)}" ${activeRouteIds.includes(r.id) ? "checked" : ""}
        class="atlas-route-cb mt-0.5 rounded border-slate-700 bg-slate-950 text-amber-500" />
      <div class="min-w-0">
        <div class="font-semibold text-white truncate">${escapeHtml(r.name)}</div>
        <div class="text-[10px] text-slate-400">${r.distance} ${escapeHtml(r.unit || "Miles")} • ${escapeHtml(r.travelTime || "—")}</div>
      </div>
    </label>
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
}

function wireAtlasToolbar(paneContainer, state, atlasData) {
  const activeMap = atlasData.maps.find((m) => m.id === currentMapId) || atlasData.maps[0];

  paneContainer.querySelectorAll(".atlas-mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentMode = btn.getAttribute("data-atlas-mode") || "pan";
      setModeButtonsUI(paneContainer, currentMode);
    });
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

  paneContainer.querySelector("#atlas-new-map-btn")?.addEventListener("click", () => {
    openNewMapModal(paneContainer, state);
  });

  paneContainer.querySelector("#atlas-save-settings-btn")?.addEventListener("click", async () => {
    const fresh = getAtlasData(state);
    const prevMap = fresh.maps.find((m) => m.id === currentMapId);
    const name = paneContainer.querySelector("#atlas-cfg-name")?.value.trim() || "Overland Map";
    const url = paneContainer.querySelector("#atlas-cfg-url")?.value.trim() || "";
    const px = parseFloat(paneContainer.querySelector("#atlas-cfg-px")?.value) || 50;
    const dist = parseFloat(paneContainer.querySelector("#atlas-cfg-dist")?.value) || 10;
    const unit = paneContainer.querySelector("#atlas-cfg-unit")?.value.trim() || "Miles";
    const showGrid = Boolean(paneContainer.querySelector("#atlas-cfg-grid")?.checked);
    const urlChanged = prevMap && prevMap.url !== url;

    fresh.maps = fresh.maps.map((m) =>
      m.id === currentMapId ? { ...m, name, url, pixelsPerSquare: px, milesPerSquare: dist, unit, showGrid } : m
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
  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-5 space-y-4">
      <h2 class="font-rpg-display text-lg font-bold text-amber-100">Create New Map / Sub-Map</h2>
      <div class="space-y-3 text-xs">
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1">Map Name *</label>
          <input type="text" id="atlas-new-name" placeholder="e.g., Oakhaven Region, Sunken Crypt"
            class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1">Image URL (Optional)</label>
          <input type="url" id="atlas-new-url" placeholder="https://... (defaults to parchment texture)"
            class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
      </div>
      <div class="flex justify-end gap-2">
        <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3.5 py-1.5 rounded-lg">Cancel</button>
        <button type="button" id="atlas-modal-confirm" class="rpg-btn-primary text-xs px-4 py-1.5 rounded-lg font-semibold">Create Map</button>
      </div>
    </div>
  `;
  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-confirm")?.addEventListener("click", async () => {
    const name = modal.querySelector("#atlas-new-name")?.value.trim();
    if (!name) return;
    const url = modal.querySelector("#atlas-new-url")?.value.trim() || "https://www.transparenttextures.com/patterns/aged-paper.png";
    const fresh = getAtlasData(state);
    const newMap = {
      id: genId("map"),
      name,
      url,
      pixelsPerSquare: 50,
      milesPerSquare: 5,
      unit: "Miles",
      showGrid: true,
      linkedCodexId: ""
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

function openPinModal(paneContainer, state, lat, lng) {
  const modal = getOrCreateAtlasModal();
  const codex = buildCodexRegistry(state.entities);
  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-5 space-y-4">
      <h2 class="font-rpg-display text-lg font-bold text-amber-100">Drop Atlas Pin</h2>
      <div class="space-y-3 text-xs">
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1">Pin Label / Name *</label>
          <input type="text" id="atlas-pin-label" placeholder="e.g., Oakhaven, Whispering Spire"
            class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1">Link to Codex Entry (Optional)</label>
          <select id="atlas-pin-codex" class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white">
            <option value="">— None (Custom Pin) —</option>
            ${codex.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${escapeHtml(c.categoryId)})</option>`).join("")}
          </select>
        </div>
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1">Short Note (Optional)</label>
          <input type="text" id="atlas-pin-note" placeholder="Quick landmark note..."
            class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white" />
        </div>
      </div>
      <div class="flex justify-end gap-2">
        <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3.5 py-1.5 rounded-lg">Cancel</button>
        <button type="button" id="atlas-modal-confirm" class="rpg-btn-primary text-xs px-4 py-1.5 rounded-lg font-semibold">Drop Pin</button>
      </div>
    </div>
  `;
  modal.querySelector("#atlas-pin-codex")?.addEventListener("change", (e) => {
    const entry = codex.find((c) => c.id === e.target.value);
    const lbl = modal.querySelector("#atlas-pin-label");
    if (entry && lbl && !lbl.value.trim()) lbl.value = entry.name;
  });
  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-confirm")?.addEventListener("click", async () => {
    const label = modal.querySelector("#atlas-pin-label")?.value.trim();
    const codexId = modal.querySelector("#atlas-pin-codex")?.value || "";
    const note = modal.querySelector("#atlas-pin-note")?.value.trim() || "";
    if (!label && !codexId) return;

    const fresh = getAtlasData(state);
    fresh.pins.push({
      id: genId("pin"),
      mapId: currentMapId,
      lat,
      lng,
      codexId,
      customLabel: label || "Map Pin",
      note
    });
    currentMode = "pan";
    closeAtlasModal();
    await persistAtlasData(state, fresh);
    if (paneContainer.isConnected) {
      setModeButtonsUI(paneContainer, "pan");
      renderEntities(paneContainer, state, fresh);
    }
    showAtlasToast("Pin placed on Atlas!", "success");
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

function openSaveRouteModal(paneContainer, state, activeMap) {
  const dist = computeDrawingDistance(activeMap);
  const unit = activeMap.unit || "Miles";
  const modal = getOrCreateAtlasModal();
  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-5 space-y-4">
      <h2 class="font-rpg-display text-lg font-bold text-amber-100">Save Travel Route</h2>
      <div class="space-y-3 text-xs">
        <div class="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between">
          <span class="text-slate-300">Measured Distance:</span>
          <strong class="text-amber-300 text-sm">${dist} ${escapeHtml(unit)}</strong>
        </div>
        <div>
          <label class="block font-bold uppercase text-slate-300 mb-1">Route Name *</label>
          <input type="text" id="atlas-route-name" placeholder="e.g., King's Road to Oakhaven"
            class="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="block font-bold uppercase text-slate-300 mb-1">Travel Mode</label>
            <select id="atlas-rt-mode" class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white">
              ${TRAVEL_MODES.map((m) => `<option value="${m.id}">${escapeHtml(m.label)}</option>`).join("")}
            </select>
          </div>
          <div>
            <label class="block font-bold uppercase text-slate-300 mb-1">Pace</label>
            <select id="atlas-rt-pace" class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white">
              <option value="normal">Normal Pace</option>
              <option value="fast">Fast (+25% speed)</option>
              <option value="slow">Slow (-25% speed)</option>
              <option value="forced">Forced March (+4 hrs/day)</option>
            </select>
          </div>
        </div>
        <div class="flex items-center justify-between gap-2">
          <label class="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" id="atlas-rt-diff" class="rounded border-slate-700 bg-slate-900 text-amber-500" />
            <span class="text-slate-200">Difficult Terrain (×0.5 speed)</span>
          </label>
          <span class="text-slate-300">Extra hrs: <input type="number" id="atlas-rt-extra" min="0" value="0" class="w-12 px-1 py-0.5 bg-slate-950 border border-slate-800 rounded text-center text-white" /></span>
        </div>
        <div class="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-600/40 text-emerald-200 flex items-center justify-between">
          <span>Estimated Travel Time:</span>
          <strong id="atlas-rt-eta">—</strong>
        </div>
      </div>
      <div class="flex justify-end gap-2">
        <button type="button" id="atlas-modal-cancel" class="rpg-btn-secondary text-xs px-3.5 py-1.5 rounded-lg">Cancel</button>
        <button type="button" id="atlas-modal-confirm" class="rpg-btn-primary text-xs px-4 py-1.5 rounded-lg font-semibold">Save Route</button>
      </div>
    </div>
  `;

  const updateEta = () => {
    const res = computeRouteDuration(
      dist,
      modal.querySelector("#atlas-rt-mode")?.value || "foot",
      modal.querySelector("#atlas-rt-pace")?.value || "normal",
      Boolean(modal.querySelector("#atlas-rt-diff")?.checked),
      parseFloat(modal.querySelector("#atlas-rt-extra")?.value) || 0
    );
    const etaEl = modal.querySelector("#atlas-rt-eta");
    if (etaEl) etaEl.textContent = `${res.display} (@ ${res.mph} ${unit.toLowerCase()}/hr)`;
  };
  updateEta();
  modal.querySelectorAll("#atlas-rt-mode, #atlas-rt-pace, #atlas-rt-diff, #atlas-rt-extra").forEach((el) => {
    el.addEventListener("change", updateEta);
    el.addEventListener("input", updateEta);
  });

  modal.querySelector("#atlas-modal-cancel")?.addEventListener("click", closeAtlasModal);
  modal.querySelector("#atlas-modal-confirm")?.addEventListener("click", async () => {
    const name = modal.querySelector("#atlas-route-name")?.value.trim() || "Unnamed Route";
    const calc = computeRouteDuration(
      dist,
      modal.querySelector("#atlas-rt-mode")?.value || "foot",
      modal.querySelector("#atlas-rt-pace")?.value || "normal",
      Boolean(modal.querySelector("#atlas-rt-diff")?.checked),
      parseFloat(modal.querySelector("#atlas-rt-extra")?.value) || 0
    );
    const newRoute = {
      id: genId("route"),
      mapId: currentMapId,
      name,
      points: drawingPoints.map((p) => ({ lat: p.lat, lng: p.lng })),
      stopIndices: [...drawingStopIndices],
      distance: dist,
      unit,
      travelTime: calc.display
    };
    const fresh = getAtlasData(state);
    fresh.routes.push(newRoute);
    activeRouteIds.push(newRoute.id);
    currentMode = "pan";
    drawingPoints = [];
    drawingStopIndices = [];
    closeAtlasModal();
    await persistAtlasData(state, fresh);
    if (paneContainer.isConnected) {
      setModeButtonsUI(paneContainer, "pan");
      renderRouteCheckboxes(paneContainer, state, fresh);
      renderEntities(paneContainer, state, fresh);
    }
    showAtlasToast(`Saved route "${name}"!`, "success");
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
