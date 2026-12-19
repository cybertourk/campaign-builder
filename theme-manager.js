// theme-manager.js
// Manages switching between "stone" (Dark), "parchment" (Light), and "simple" (Minimalist Focused)
// UI themes, persists preference in localStorage, injects late-cascade theme surface overrides
import { saveUserPreferencesToCloud } from "./firebase-manager.js";

const THEME_STORAGE_KEY = "realmforge_ui_theme";
const PARCHMENT_STYLE_ID = "realmforge-parchment-cascade-guard";
const SIMPLE_STYLE_ID = "realmforge-simple-cascade-guard";

// Default mapping from Stone kit filenames to Parchwood_UI_Kit filenames
const STONE_TO_PARCHMENT_MAP = {
  "papyrus-icon.png": "171-parchment-experience-medallion-with-ochre-open-book-silhouette.png",
  "chest-icon.png": "102-rolled-treasure-map-with-a-dotted-route-and-small-crimson-X-blank-margins.png",
  "key-icon.png": "100-small-wooden-padlock-badge.png",
  "star-icon.png": "341-sun-ray.png",
  "settings-btn.png": "042-square-parchment-gear-button.png",
  "close-btn.png": "038-round-crimson-close-button-with-cream-X.png",
  "back-btn.png": "040-round-parchment-back-arrow-button.png",
  "bar-bottle.png": "351-trail-sense.png",
  "heart-icon.png": "115-crimson-boss-encounter-crest-with-a-horned-skull.png",
  "shield-icon.png": "338-protective-ward.png",
  "sack-icon.png": "112-parchment-reward-pouch-card-with-a-drawstring-pouch-illustration-and-blank-lower-field.png",
  "potion-icon.png": "332-healing-bloom.png",
  "sword-icon.png": "301-power-slash.png",
  "coins-icon.png": "129-ochre-coin-stack-emblem-with-dark-engraved-diamond-symbols.png"
};

let currentTheme = "stone";
let observerStarted = false;

/**
 * Appends high-priority <style> blocks at the very end of <head> so that
 * Tailwind Play CDN's dynamically injected utility classes never override
 * Parchment light-mode surfaces or Simple UI obsidian-charcoal surfaces.
 */
function ensureThemeCascadeGuards() {
  if (typeof document === "undefined" || !document.head) return;

  let parchmentStyleEl = document.getElementById(PARCHMENT_STYLE_ID);
  if (!parchmentStyleEl) {
    parchmentStyleEl = document.createElement("style");
    parchmentStyleEl.id = PARCHMENT_STYLE_ID;
    parchmentStyleEl.textContent = `
      html[data-theme="parchment"] .rpg-panel [class*="bg-slate-9"],
      html[data-theme="parchment"] .rpg-panel-ornate [class*="bg-slate-9"],
      html[data-theme="parchment"] .rpg-workspace-pane [class*="bg-slate-9"] {
        background-color: #f3e4c6 !important;
        border-color: rgba(133, 88, 46, 0.36) !important;
      }

      html[data-theme="parchment"] .rpg-panel [class*="bg-slate-8"],
      html[data-theme="parchment"] .rpg-panel-ornate [class*="bg-slate-8"],
      html[data-theme="parchment"] .rpg-workspace-pane [class*="bg-slate-8"] {
        background-color: #ead5ae !important;
        border-color: rgba(133, 88, 46, 0.42) !important;
        color: #231409 !important;
      }

      html[data-theme="parchment"] .rpg-panel-ornate [class*="bg-slate-9"] [class*="bg-slate-9"] {
        background-color: #faf0dc !important;
      }

      html[data-theme="parchment"] .rpg-panel-ornate [class*="bg-indigo-9"],
      html[data-theme="parchment"] .rpg-panel-ornate [class*="bg-amber-9"],
      html[data-theme="parchment"] .rpg-panel-ornate .bg-indigo-600\\/20,
      html[data-theme="parchment"] .rpg-panel-ornate .bg-amber-500\\/20 {
        background-color: #f6e2b6 !important;
        border-color: rgba(139, 38, 29, 0.38) !important;
        color: #231409 !important;
      }

      html[data-theme="parchment"] .rpg-panel-ornate [class*="bg-emerald-9"] {
        background-color: #d7f2e3 !important;
        border-color: rgba(22, 101, 52, 0.38) !important;
        color: #14532d !important;
      }

      html[data-theme="parchment"] .rpg-panel-ornate [class*="bg-rose-9"] {
        background-color: #fadbd8 !important;
        border-color: rgba(153, 27, 27, 0.38) !important;
        color: #7f1d1d !important;
      }

      html[data-theme="parchment"] .rpg-panel input,
      html[data-theme="parchment"] .rpg-panel textarea,
      html[data-theme="parchment"] .rpg-panel select,
      html[data-theme="parchment"] .rpg-panel-ornate input:not([type="checkbox"]),
      html[data-theme="parchment"] .rpg-panel-ornate textarea,
      html[data-theme="parchment"] .rpg-panel-ornate select {
        background-color: #fffdf8 !important;
        border-color: rgba(133, 88, 46, 0.45) !important;
        color: #231409 !important;
      }
    `;
  }

  let simpleStyleEl = document.getElementById(SIMPLE_STYLE_ID);
  if (!simpleStyleEl) {
    simpleStyleEl = document.createElement("style");
    simpleStyleEl.id = SIMPLE_STYLE_ID;
    simpleStyleEl.textContent = `
      html[data-theme="simple"] .rpg-panel [class*="bg-slate-9"],
      html[data-theme="simple"] .rpg-panel-ornate [class*="bg-slate-9"],
      html[data-theme="simple"] .rpg-workspace-pane [class*="bg-slate-9"] {
        background-color: #0d0d10 !important;
        border-color: #2c2c33 !important;
      }

      html[data-theme="simple"] .rpg-panel [class*="bg-slate-8"],
      html[data-theme="simple"] .rpg-panel-ornate [class*="bg-slate-8"],
      html[data-theme="simple"] .rpg-workspace-pane [class*="bg-slate-8"] {
        background-color: #17171c !important;
        border-color: #3a3a42 !important;
        color: #f0e6d2 !important;
      }

      html[data-theme="simple"] .rpg-panel-ornate [class*="bg-slate-9"] [class*="bg-slate-9"] {
        background-color: #08080a !important;
      }

      html[data-theme="simple"] .rpg-panel-ornate .bg-indigo-600 {
        background-color: #990f0f !important;
        border: 1px solid #d4af37 !important;
        color: #ffffff !important;
        box-shadow: none !important;
      }

      html[data-theme="simple"] .rpg-panel-ornate .bg-indigo-600:hover {
        background-color: #b81414 !important;
      }

      html[data-theme="simple"] .rpg-panel-ornate .bg-indigo-600\\/20,
      html[data-theme="simple"] .rpg-panel-ornate [class*="bg-indigo-9"] {
        background-color: rgba(153, 15, 15, 0.16) !important;
        border-color: rgba(212, 175, 55, 0.4) !important;
        color: #f0e6d2 !important;
      }

      html[data-theme="simple"] .rpg-panel input:not([type="checkbox"]):not([type="radio"]),
      html[data-theme="simple"] .rpg-panel textarea,
      html[data-theme="simple"] .rpg-panel select,
      html[data-theme="simple"] .rpg-panel-ornate input:not([type="checkbox"]):not([type="radio"]),
      html[data-theme="simple"] .rpg-panel-ornate textarea,
      html[data-theme="simple"] .rpg-panel-ornate select {
        background-color: #08080a !important;
        border: 1px solid #383840 !important;
        border-bottom: 1px solid #52525b !important;
        color: #f8fafc !important;
      }

      html[data-theme="simple"] .rpg-panel input:focus,
      html[data-theme="simple"] .rpg-panel textarea:focus,
      html[data-theme="simple"] .rpg-panel select:focus,
      html[data-theme="simple"] .rpg-panel-ornate input:focus,
      html[data-theme="simple"] .rpg-panel-ornate textarea:focus,
      html[data-theme="simple"] .rpg-panel-ornate select:focus {
        border-color: #d4af37 !important;
        background-color: rgba(255, 255, 255, 0.04) !important;
        box-shadow: 0 0 0 1px rgba(212, 175, 55, 0.35) !important;
      }
    `;
  }

  const head = document.head;
  if (
    parchmentStyleEl.parentNode !== head ||
    simpleStyleEl.parentNode !== head ||
    head.lastElementChild !== simpleStyleEl ||
    simpleStyleEl.previousElementSibling !== parchmentStyleEl
  ) {
    head.appendChild(parchmentStyleEl);
    head.appendChild(simpleStyleEl);
  }
}

/**
 * Loads the saved theme from localStorage (defaults to "stone") and starts
 * a DOM observer so dynamically rendered icons and styles always match.
 */
export function initTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "parchment" || saved === "stone" || saved === "simple") {
      currentTheme = saved;
    }
  } catch (_e) {
    currentTheme = "stone";
  }

  document.documentElement.setAttribute("data-theme", currentTheme);
  ensureThemeCascadeGuards();
  applyThemeToImages(document.body);

  if (!observerStarted && typeof MutationObserver !== "undefined") {
    observerStarted = true;
    let themeSyncScheduled = false;
    const observer = new MutationObserver(() => {
      if (themeSyncScheduled) return;
      themeSyncScheduled = true;
      requestAnimationFrame(() => {
        themeSyncScheduled = false;
        observer.disconnect();
        try {
          ensureThemeCascadeGuards();
          applyThemeToImages(document.body);
        } finally {
          observer.observe(document.documentElement, { childList: true, subtree: true });
        }
      });
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
}

export function getTheme() {
  return currentTheme;
}

/**
 * Applies a theme ("stone", "parchment", or "simple"), persists it locally
 * and in Firestore when signed in, and updates the UI.
 */
export function setTheme(theme, options = {}) {
  currentTheme =
    theme === "parchment" ? "parchment" : theme === "simple" ? "simple" : "stone";
  document.documentElement.setAttribute("data-theme", currentTheme);

  try {
    localStorage.setItem(THEME_STORAGE_KEY, currentTheme);
  } catch (_e) {
    // Ignore storage errors in restricted contexts
  }

  if (!options.skipCloudSync) {
    saveUserPreferencesToCloud({ theme: currentTheme });
  }

  ensureThemeCascadeGuards();
  applyThemeToImages(document.body);

  const toggleContainer = document.getElementById("theme-toggle-slot");
  if (toggleContainer) {
    renderThemeToggle(toggleContainer);
  }
}

export function toggleTheme() {
  const next =
    currentTheme === "stone"
      ? "parchment"
      : currentTheme === "parchment"
      ? "simple"
      : "stone";
  setTheme(next);
}

/**
 * Swaps any GUI_Fantasy_RPG_Kit image inside `root` to its Parchwood_UI_Kit
 * counterpart when "parchment" mode is active, and restores clean icons for "stone" & "simple".
 */
const PARCHMENT_TO_STONE_MAP = Object.fromEntries(
  Object.entries(STONE_TO_PARCHMENT_MAP).map(([stoneFile, parchFile]) => [parchFile, stoneFile])
);

export function applyThemeToImages(root = document.body) {
  if (!root) return;
  const images = root.querySelectorAll("img");

  images.forEach((img) => {
    const rawSrc = img.getAttribute("src") || "";

    if (!img.dataset.stoneSrc) {
      if (rawSrc.includes("GUI_Fantasy_RPG_Kit/")) {
        img.dataset.stoneSrc = rawSrc;
      } else if (rawSrc.includes("Parchwood_UI_Kit/")) {
        const parchFile = rawSrc.split("/").pop();
        const mappedStone = PARCHMENT_TO_STONE_MAP[parchFile];
        if (mappedStone) {
          img.dataset.stoneSrc = `./GUI_Fantasy_RPG_Kit/${mappedStone}`;
        }
      }
    }

    const stoneSrc = img.dataset.stoneSrc;
    if (!stoneSrc) return;

    if (currentTheme === "parchment") {
      let targetParchment = img.getAttribute("data-parchment-src");
      if (!targetParchment) {
        const fileName = stoneSrc.split("/").pop();
        const mapped = STONE_TO_PARCHMENT_MAP[fileName];
        if (mapped) {
          targetParchment = `./Parchwood_UI_Kit/${mapped}`;
        }
      }
      if (targetParchment && img.getAttribute("src") !== targetParchment) {
        img.setAttribute("src", targetParchment);
      }
    } else {
      if (img.getAttribute("src") !== stoneSrc) {
        img.setAttribute("src", stoneSrc);
      }
    }
  });
}

/**
 * Optional quick theme switcher button if mounted in a slot.
 */
export function renderThemeToggle(container) {
  if (!container) return;
  const label =
    currentTheme === "parchment"
      ? "Parchment"
      : currentTheme === "simple"
      ? "Simple UI"
      : "Stone";

  container.innerHTML = `
    <button type="button" id="theme-switch-btn"
      title="Cycle between Stone (Dark), Parchment (Light), and Simple UI themes"
      class="rpg-btn-secondary text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5">
      <span>${label}</span>
    </button>
  `;

  container.querySelector("#theme-switch-btn")?.addEventListener("click", () => {
    toggleTheme();
  });
}
