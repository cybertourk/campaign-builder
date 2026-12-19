// main.js
// Master application entry point for RealmForge.
// Connects centralized state, Firebase Authentication, theme management (Stone & Parchment),
// the Campaign Muse guide settings, unified User Settings & GM Profile modal,
// scannable sectional reading cards, universal field bookmarks, and the 3-tier UI views.

import {
  appState,
  subscribe,
  hasAnyUnsavedChapterDrafts,
  flushActiveChapterDraft
} from "./state.js";
import {
  initAuthListener,
  registerPreferencesHydrateCallback
} from "./firebase-manager.js";
import { renderAuthView, renderHeaderAuth } from "./ui-auth.js";
import { renderSystemsView, renderCampaignsView } from "./ui-systems.js";
import { renderCampaignWorkspace } from "./ui-campaign.js";
import { initTheme, setTheme, applyThemeToImages } from "./theme-manager.js";
import { initGuideSettings, saveGuideSettings } from "./prompt-guide.js";
import { initUserSettings, updateUserSettings } from "./ui-user-settings.js";
import { renderHeaderInfoButton, syncTutorialOverlays } from "./ui-tutorial.js";
import {
  initCodexLinker,
  enhanceCodexLinksInWorkspace,
  linkifyHtmlWithCodex
} from "./codex-linker.js";
import {
  initBookmarkSystem,
  enhanceBookmarkFieldIndicators
} from "./ui-bookmarks.js";

const mainContainer = document.getElementById("app-main");
const headerAuthContainer = document.getElementById("auth-status");
const infoTourBtnContainer = document.getElementById("info-tour-btn-slot");

// Fields that render best as visual pill chips when populated
const CHIP_FIELD_NAMES = new Set([
  "dhFrameToneFeel",
  "dhFrameThemes",
  "dhFrameTouchstones",
  "frameToneFeel",
  "frameThemes",
  "frameTouchstones",
  "dhExperiences",
  "keyNpcs",
  "races"
]);

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTextIntoScannableHtml(rawText, fieldKey = "", entities = []) {
  const clean = String(rawText || "").trim();
  if (!clean) return "";

  if (CHIP_FIELD_NAMES.has(fieldKey) && !clean.includes("\n") && clean.length < 240) {
    const tokens = clean
      .split(/[,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length >= 2) {
      const chipsHtml = tokens
        .map((tok) => `<span class="rpg-formatted-chip">${escapeHtml(tok)}</span>`)
        .join("");
      return linkifyHtmlWithCodex(`<div class="flex flex-wrap gap-1.5">${chipsHtml}</div>`, entities);
    }
  }

  const lines = clean.split(/\r?\n/);
  const blocks = [];
  let listItems = [];
  let listOrdered = false;

  const formatInlineLeadIn = (lineText) => {
    const escaped = escapeHtml(lineText);
    const leadMatch = escaped.match(/^([A-Za-z0-9'’"()&/ -]{2,52}?(?::|—))\s+(.+)$/);
    if (leadMatch) {
      return `<strong class="rpg-lead-in">${leadMatch[1]}</strong> ${leadMatch[2]}`;
    }
    return escaped;
  };

  const flushList = () => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        `<ol class="rpg-scannable-list is-ordered">${listItems
          .map((item) => `<li>${formatInlineLeadIn(item)}</li>`)
          .join("")}</ol>`
      );
    } else {
      blocks.push(
        `<ul class="rpg-scannable-list">${listItems
          .map((item) => `<li>${formatInlineLeadIn(item)}</li>`)
          .join("")}</ul>`
      );
    }
    listItems = [];
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      return;
    }

    const bulletMatch = line.match(/^(?:•|-|\*)\s+(.+)$/);
    const numMatch = line.match(/^(\d+[\.\)])\s+(.+)$/);

    if (bulletMatch) {
      if (listItems.length > 0 && listOrdered) flushList();
      listOrdered = false;
      listItems.push(bulletMatch[1]);
    } else if (numMatch) {
      if (listItems.length > 0 && !listOrdered) flushList();
      listOrdered = true;
      listItems.push(numMatch[2]);
    } else {
      flushList();
      blocks.push(`<p class="rpg-scannable-para">${formatInlineLeadIn(line)}</p>`);
    }
  });

  flushList();
  return linkifyHtmlWithCodex(blocks.join(""), entities);
}

function autoResizeTextarea(ta) {
  if (!ta) return;
  ta.style.height = "auto";
  if (ta.scrollHeight > 0) {
    ta.style.height = `${ta.scrollHeight + 4}px`;
  }
}

export function enhanceWorkspaceForms(root = document.body) {
  if (!root) return;

  // 1. Sectional Scannable Reading Cards + Auto-Grow Textareas
  root.querySelectorAll("textarea").forEach((ta) => {
    if (!ta.dataset.autoGrowWired) {
      ta.dataset.autoGrowWired = "true";
      ta.addEventListener("input", () => autoResizeTextarea(ta));
    }
    if (ta.value && ta.value.trim().length > 0) {
      autoResizeTextarea(ta);
    }

    if (
      ta.closest("#realmforge-prompt-modal") ||
      ta.closest("#realmforge-codex-modal") ||
      ta.closest("#realmforge-bookmark-modal") ||
      ta.closest("#realmforge-user-settings-modal") ||
      ta.closest("#realmforge-atlas-modal") ||
      ta.closest("#system-form-modal") ||
      ta.closest("#new-campaign-modal")
    ) {
      return;
    }

    const parent = ta.parentElement;
    if (!parent) return;

    const fieldKey =
      ta.getAttribute("data-field") ||
      ta.getAttribute("data-plot-field") ||
      ta.getAttribute("data-adv-field") ||
      ta.getAttribute("data-npc-field") ||
      ta.getAttribute("data-npc-overview-field") ||
      ta.getAttribute("data-faction-field") ||
      ta.getAttribute("data-factions-field") ||
      ta.getAttribute("data-enemy-field") ||
      ta.getAttribute("data-enemies-field") ||
      ta.getAttribute("data-char-field") ||
      ta.getAttribute("data-row-field") ||
      "";

    let previewCard = parent.querySelector(":scope > .rpg-sectional-read-card");
    let doneBtn = parent.querySelector(":scope > .rpg-sectional-done-btn");

    const hasContent = Boolean(ta.value && ta.value.trim().length > 0);
    const isActivelyEditing = ta.dataset.activelyEditing === "true";

    if (!hasContent || isActivelyEditing) {
      ta.classList.remove("hidden");
      if (ta.value && ta.value.trim().length > 0) {
        autoResizeTextarea(ta);
      }
      if (previewCard) previewCard.classList.add("hidden");

      if (hasContent) {
        if (!doneBtn) {
          doneBtn = document.createElement("button");
          doneBtn.type = "button";
          doneBtn.className = "rpg-sectional-done-btn";
          doneBtn.innerHTML = `<i data-lucide="check" class="w-3 h-3"></i><span>Done Editing</span>`;
          parent.appendChild(doneBtn);

          doneBtn.addEventListener("click", () => {
            ta.dataset.activelyEditing = "false";
            enhanceWorkspaceForms(parent);
            if (window.lucide) window.lucide.createIcons();
          });
        }
        doneBtn.classList.remove("hidden");
      } else if (doneBtn) {
        doneBtn.classList.add("hidden");
      }
      return;
    }

    ta.classList.add("hidden");
    if (doneBtn) doneBtn.classList.add("hidden");

    if (!previewCard) {
      previewCard = document.createElement("div");
      previewCard.className = "rpg-sectional-read-card group";
      previewCard.title = "Click to edit this section";
      parent.insertBefore(previewCard, ta);

      previewCard.addEventListener("click", (e) => {
        if (e.target.closest(".codex-inline-link")) return;
        ta.dataset.activelyEditing = "true";
        enhanceWorkspaceForms(parent);
        if (window.lucide) window.lucide.createIcons();
        ta.focus();
      });

      ta.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          ta.dataset.activelyEditing = "false";
          enhanceWorkspaceForms(parent);
          if (window.lucide) window.lucide.createIcons();
        }
      });
    }

    const formattedInner = formatTextIntoScannableHtml(ta.value, fieldKey, appState.entities);
    previewCard.innerHTML = `
      <span class="rpg-sectional-edit-hint">
        <i data-lucide="pencil" class="w-3 h-3"></i>
        <span>Edit</span>
      </span>
      <div class="rpg-sectional-read-body">
        ${formattedInner}
      </div>
    `;
    previewCard.classList.remove("hidden");
  });

  // 2. Collapse empty image/map preview drawers until clicked or populated
  const previewSelectors = [
    "#npc-image-preview",
    "#char-image-preview",
    "#enemy-image-preview",
    "#deity-image-preview",
    "#faction-image-preview",
    "#world-map-preview",
    "#kingdom-map-preview",
    "#town-map-preview",
    "#adventure-map-preview",
    "#frame-map-preview",
    "#session-image-preview",
    "#init-map-preview",
    "#travel-map-preview",
    '[id^="item-img-preview-"]'
  ];

  root.querySelectorAll(previewSelectors.join(",")).forEach((previewBox) => {
    const parentBlock = previewBox.parentElement;
    if (!parentBlock || parentBlock.dataset.mediaCollapseWired === "true") return;

    const urlInput = parentBlock.querySelector('input[type="url"]');
    if (!urlInput) return;

    parentBlock.dataset.mediaCollapseWired = "true";
    const labelEl = parentBlock.querySelector("label");
    const rawLabel = labelEl ? labelEl.textContent.replace(/\(Optional\)/i, "").trim() : "Artwork / Map URL";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className =
      "rpg-btn-secondary text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5";
    toggleBtn.innerHTML = `<i data-lucide="image-plus" class="w-3.5 h-3.5"></i><span>+ Add ${rawLabel}</span>`;

    const setExpanded = (expanded) => {
      if (expanded) {
        toggleBtn.classList.add("hidden");
        if (labelEl) labelEl.classList.remove("hidden");
        urlInput.classList.remove("hidden");
        previewBox.classList.remove("hidden");
      } else {
        toggleBtn.classList.remove("hidden");
        if (labelEl) labelEl.classList.add("hidden");
        urlInput.classList.add("hidden");
        previewBox.classList.add("hidden");
      }
    };

    parentBlock.insertBefore(toggleBtn, parentBlock.firstChild);

    toggleBtn.addEventListener("click", () => {
      setExpanded(true);
      urlInput.focus();
    });

    const hasUrl = Boolean(urlInput.value && urlInput.value.trim().length > 0);
    setExpanded(hasUrl);
  });
}

function renderApp(state) {
  const topBarHeader = document.querySelector("header.rpg-topbar");
  const isSplashScreen = !state.user || state.currentView === "auth";

  if (topBarHeader) {
    topBarHeader.classList.toggle("hidden", isSplashScreen);
  }
  if (mainContainer) {
    mainContainer.classList.toggle("pt-20", !isSplashScreen);
    mainContainer.classList.toggle("sm:pt-24", !isSplashScreen);
    mainContainer.classList.toggle("pt-6", isSplashScreen);
    mainContainer.classList.toggle("sm:pt-10", isSplashScreen);
  }

  const wsTopActionsSlot = document.getElementById("workspace-top-actions-slot");
  if (
    wsTopActionsSlot &&
    (!state.user || state.currentView !== "workspace" || !state.activeSystem || !state.activeCampaign)
  ) {
    wsTopActionsSlot.innerHTML = "";
  }

  if (!isSplashScreen) {
    renderHeaderInfoButton(infoTourBtnContainer);
    renderHeaderAuth(headerAuthContainer, state);
  }

  if (!mainContainer) return;

  if (!state.isAuthReady) {
    mainContainer.innerHTML = `
      <div class="flex flex-col items-center justify-center py-24 text-center">
        <div class="rpg-slot-big w-16 h-16 mb-4 p-2 animate-pulse">
          <img src="./GUI_Fantasy_RPG_Kit/papyrus-icon.png"
               data-parchment-src="./Parchwood_UI_Kit/102-rolled-treasure-map-with-a-dotted-route-and-small-crimson-X-blank-margins.png"
               alt="Loading" class="w-10 h-10 object-contain" onerror="this.style.display='none'" />
        </div>
        <p class="font-rpg-display text-sm font-semibold tracking-wider uppercase text-amber-200">
          Opening Campaign Vault...
        </p>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(document.body);
    return;
  }

  if (!state.user || state.currentView === "auth") {
    renderAuthView(mainContainer, state);
  } else if (state.currentView === "campaigns" && state.activeSystem) {
    renderCampaignsView(mainContainer, state);
  } else if (
    state.currentView === "workspace" &&
    state.activeSystem &&
    state.activeCampaign
  ) {
    renderCampaignWorkspace(mainContainer, state);
  } else {
    renderSystemsView(mainContainer, state);
  }

  enhanceWorkspaceForms(mainContainer);
  enhanceCodexLinksInWorkspace(mainContainer, state);
  enhanceBookmarkFieldIndicators(mainContainer, state);

  if (window.lucide) {
    window.lucide.createIcons();
  }
  applyThemeToImages(document.body);
  syncTutorialOverlays(state);
}

if (typeof MutationObserver !== "undefined" && mainContainer) {
  let enhanceScheduled = false;
  const formObserver = new MutationObserver(() => {
    if (enhanceScheduled) return;
    enhanceScheduled = true;
    requestAnimationFrame(() => {
      enhanceScheduled = false;
      formObserver.disconnect();
      try {
        enhanceWorkspaceForms(mainContainer);
        enhanceCodexLinksInWorkspace(mainContainer, appState);
        enhanceBookmarkFieldIndicators(mainContainer, appState);
        if (window.lucide && mainContainer.querySelector("[data-lucide]")) {
          window.lucide.createIcons();
        }
      } finally {
        formObserver.observe(mainContainer, { childList: true, subtree: true });
      }
    });
  });
  formObserver.observe(mainContainer, { childList: true, subtree: true });
}

initTheme();
initGuideSettings();
initUserSettings();
initCodexLinker();
initBookmarkSystem();

// Hydrate UI & Campaign Muse preferences from Cloud Firestore on sign-in
registerPreferencesHydrateCallback((prefs) => {
  if (!prefs || typeof prefs !== "object") return;

  if (prefs.theme === "stone" || prefs.theme === "parchment" || prefs.theme === "simple") {
    setTheme(prefs.theme, { skipCloudSync: true });
  }

  const userUpdates = {};
  if (typeof prefs.showPromptBanner === "boolean") {
    userUpdates.showPromptBanner = prefs.showPromptBanner;
  }
  if (["compact", "standard", "large"].includes(prefs.textScale)) {
    userUpdates.textScale = prefs.textScale;
  }
  if (typeof prefs.codexUnderlines === "boolean") {
    userUpdates.codexUnderlines = prefs.codexUnderlines;
  }
  if (typeof prefs.pdfIncludeMedia === "boolean") {
    userUpdates.pdfIncludeMedia = prefs.pdfIncludeMedia;
  }
  if (Object.keys(userUpdates).length > 0) {
    updateUserSettings(userUpdates, { skipCloudSync: true });
  }

  const guideUpdates = {};
  if (typeof prefs.guidePersonality === "string") {
    guideUpdates.personality = prefs.guidePersonality;
  }
  if (typeof prefs.guidePrepPath === "string") {
    guideUpdates.prepPath = prefs.guidePrepPath;
  }
  if (Object.keys(guideUpdates).length > 0) {
    saveGuideSettings(guideUpdates, { skipCloudSync: true });
  }
});

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    flushActiveChapterDraft();
    if (hasAnyUnsavedChapterDrafts()) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
}

subscribe(renderApp);
renderApp(appState);
initAuthListener();
