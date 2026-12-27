// ui-bookmarks.js
// Universal Field Bookmarks & Campaign To-Do Reminder System for RealmForge.
// Lets the DM drop a titled, date-stamped bookmark inside ANY text field across
// any chapter, view all reminders in a sidebar To-Do list or full modal, check off
// completed reminders, and click any bookmark to jump straight back to that exact
// chapter, section, sub-item tab, text box, and cursor position.

import { appState } from "./state.js";
import { createEntity, updateEntity } from "./firebase-manager.js";
import { applyThemeToImages } from "./theme-manager.js";

let bookmarksInitialized = false;
let activeFocusedField = null;
let lastTrackedField = null;
let jumpHandlerFn = null;
let getLocationContextFn = null;
let openCodexBookmarkFn = null;
let openTimelineFieldBookmarkFn = null;
let openNoteTriggerFn = null;
let activeTodoFilter = "open"; // 'open' | 'completed' | 'all'

// ============================================================================
// 1. INITIALIZATION & DEPENDENCY HOOKS
// ============================================================================

/**
 * Registers workspace navigation and chapter/section context callbacks from ui-campaign.js.
 */
export function configureBookmarkNavigation({
  onJumpToLocation,
  getLocationContext,
  onOpenCodexBookmark,
  onOpenTimelineFieldBookmark
}) {
  if (typeof onJumpToLocation === "function") {
    jumpHandlerFn = onJumpToLocation;
  }
  if (typeof getLocationContext === "function") {
    getLocationContextFn = getLocationContext;
  }
  if (typeof onOpenCodexBookmark === "function") {
    openCodexBookmarkFn = onOpenCodexBookmark;
  }
  if (typeof onOpenTimelineFieldBookmark === "function") {
    openTimelineFieldBookmarkFn = onOpenTimelineFieldBookmark;
  }
}

/**
 * Registers the Drop Note callback from ui-notes.js so focused fields show both
 * Bookmark and + Note floating pills side by side and support Alt+N.
 */
export function registerNoteTriggerHandler(fn) {
  openNoteTriggerFn = typeof fn === "function" ? fn : null;
}

export function getBookmarkLocationContext() {
  return typeof getLocationContextFn === "function" ? getLocationContextFn() : {};
}

/**
 * Attaches global focus, selection, and keyboard shortcut (Alt+B / Ctrl+Shift+B, Alt+N)
 * listeners once so any text input or textarea in the workspace can be bookmarked or noted.
 */
export function initBookmarkSystem() {
  if (bookmarksInitialized || typeof document === "undefined") return;
  bookmarksInitialized = true;

  document.addEventListener("focusin", (e) => {
    const field = getBookmarkableField(e.target);
    if (!field) return;
    activeFocusedField = field;
    lastTrackedField = field;
    positionFloatingBookmarkTrigger(field);
  });

  document.addEventListener("click", (e) => {
    if (
      e.target.closest("#realmforge-field-action-pills") ||
      e.target.closest("#realmforge-bookmark-trigger-pill") ||
      e.target.closest("#realmforge-note-trigger-pill") ||
      e.target.closest("#realmforge-bookmark-modal") ||
      e.target.closest("#realmforge-note-modal")
    ) {
      return;
    }
    const field = getBookmarkableField(e.target);
    if (field) {
      activeFocusedField = field;
      lastTrackedField = field;
      positionFloatingBookmarkTrigger(field);
    } else {
      hideFloatingBookmarkTrigger();
    }
  });

  document.addEventListener(
    "scroll",
    () => {
      if (activeFocusedField && document.body.contains(activeFocusedField)) {
        positionFloatingBookmarkTrigger(activeFocusedField);
      } else {
        hideFloatingBookmarkTrigger();
      }
    },
    { passive: true, capture: true }
  );

  window.addEventListener("resize", () => {
    if (activeFocusedField && document.body.contains(activeFocusedField)) {
      positionFloatingBookmarkTrigger(activeFocusedField);
    } else {
      hideFloatingBookmarkTrigger();
    }
  });

  // Keyboard shortcuts:
  // - Alt+B or Ctrl+Shift+B / Cmd+Shift+B drops a Bookmark at the active field
  // - Alt+N drops a Note Codex link at the active field
  document.addEventListener("keydown", (e) => {
    if (appState.currentView !== "workspace" || !appState.activeCampaign) return;
    const keyLower = (e.key || "").toLowerCase();
    const isBookmarkShortcut =
      (e.altKey && !e.ctrlKey && !e.metaKey && keyLower === "b") ||
      ((e.ctrlKey || e.metaKey) && e.shiftKey && keyLower === "b");

    if (isBookmarkShortcut) {
      const target = getBookmarkableField(document.activeElement) || lastTrackedField;
      if (target && document.body.contains(target)) {
        e.preventDefault();
        hideFloatingBookmarkTrigger();
        openCreateBookmarkModal(target);
      }
      return;
    }

    const isNoteShortcut = e.altKey && !e.ctrlKey && !e.metaKey && keyLower === "n";
    if (isNoteShortcut && typeof openNoteTriggerFn === "function") {
      const target = getBookmarkableField(document.activeElement) || lastTrackedField;
      if (target && document.body.contains(target)) {
        e.preventDefault();
        hideFloatingBookmarkTrigger();
        openNoteTriggerFn(target);
      }
    }
  });
}

export function getBookmarkableField(el) {
  if (!el || !(el instanceof HTMLElement)) return null;
  if (appState.currentView !== "workspace" || !appState.activeCampaign) return null;

  if (
    el.closest("#realmforge-bookmark-modal") ||
    el.closest("#realmforge-note-modal") ||
    el.closest("#realmforge-prompt-modal")
  ) {
    return null;
  }

  const pane = document.getElementById("chapter-main-pane");
  const codexEditForm = el.closest("#realmforge-codex-modal [data-codex-edit-form]");
  const tlModal = el.closest("#realmforge-timeline-modal");
  const inMainPane = Boolean(pane && pane.contains(el));
  const inCodexEdit = Boolean(codexEditForm);
  const inTimelineModal = Boolean(tlModal && !tlModal.classList.contains("hidden"));
  if (!inMainPane && !inCodexEdit && !inTimelineModal) return null;

  // Skip the DM section override input bar itself and timeline filter box
  if (el.id === "dm-section-override-note-input" || el.id === "tl-search-input") return null;

  if (el.tagName === "TEXTAREA") return el;
  if (
    el.tagName === "INPUT" &&
    ["text", "url", "number", "search"].includes((el.type || "text").toLowerCase())
  ) {
    return el;
  }
  return null;
}

// ============================================================================
// 2. FIRESTORE BOOKMARK STORAGE HELPERS
// ============================================================================

export function getCampaignBookmarks(entities = appState.entities) {
  const doc = (entities || []).find((e) => e.type === "campaign-bookmarks");
  const list = doc?.systemData?.bookmarks;
  return Array.isArray(list) ? list : [];
}

async function persistCampaignBookmarks(nextBookmarks) {
  const existingDoc = (appState.entities || []).find((e) => e.type === "campaign-bookmarks");
  const payload = { bookmarks: nextBookmarks };

  if (existingDoc && existingDoc.id) {
    await updateEntity(existingDoc.id, {
      title: "Campaign Bookmarks & To-Do",
      content: `${nextBookmarks.filter((b) => !b.completed).length} active bookmark(s)`,
      systemData: payload
    });
  } else {
    await createEntity({
      type: "campaign-bookmarks",
      title: "Campaign Bookmarks & To-Do",
      content: `${nextBookmarks.filter((b) => !b.completed).length} active bookmark(s)`,
      systemData: payload
    });
  }
}

export function formatBookmarkDateStamp(dateObj = new Date()) {
  try {
    const datePart = dateObj.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
    const timePart = dateObj.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit"
    });
    return `${datePart} • ${timePart}`;
  } catch (_e) {
    return new Date().toISOString().slice(0, 16).replace("T", " ");
  }
}

// ============================================================================
// 3. EXACT FIELD LOCATOR CAPTURE & RESTORATION
// ============================================================================

/**
 * Inspects a focused `<textarea>` or `<input>` and builds a deterministic locator
 * capturing chapter, section, active entity sub-pill (e.g. Town #2, Character #1),
 * `data-*` attributes, field label, snippet, and cursor offset.
 */
export function captureFieldLocator(fieldEl) {
  const ctx = typeof getLocationContextFn === "function" ? getLocationContextFn() : {};
  const chapterId = ctx.chapterId || "plot-adventures";
  const chapterLabel = ctx.chapterLabel || "Campaign Tome";
  const sectionId = ctx.sectionId || "";
  const sectionLabel = ctx.sectionLabel || "";

  // Detect any active sub-item selector pill in the current chapter (Character, Town, Quest, NPC, etc.)
  let subPillSelector = "";
  let subItemName = "";
  const pane = document.getElementById("chapter-main-pane");
  if (pane) {
    const pillClasses = [
      "select-char-btn",
      "select-town-btn",
      "select-kingdom-btn",
      "select-adv-btn",
      "select-npc-btn",
      "select-faction-btn",
      "select-enemy-btn",
      "select-session-btn",
      "select-tl-event-btn"
    ];
    for (const cls of pillClasses) {
      const activePill = pane.querySelector(`.${cls}.bg-indigo-600`);
      if (activePill) {
        subItemName = activePill.textContent.trim();
        const dataAttr = Array.from(activePill.attributes).find((a) => a.name.startsWith("data-"));
        if (dataAttr) {
          subPillSelector = `.${cls}[${dataAttr.name}="${CSS.escape(dataAttr.value)}"]`;
        }
        break;
      }
    }
  }

  // Capture all data-* attributes on the input/textarea for exact targeting
  const dataAttrs = {};
  Array.from(fieldEl.attributes).forEach((attr) => {
    if (attr.name.startsWith("data-") && attr.name !== "data-has-bookmark") {
      dataAttrs[attr.name] = attr.value;
    }
  });

  // Fallback index among fields inside #chapter-main-pane if a field lacks data-* attributes
  let fallbackIndex = -1;
  if (pane) {
    const allFields = Array.from(pane.querySelectorAll("textarea, input[type='text'], input[type='url'], input[type='number']"));
    fallbackIndex = allFields.indexOf(fieldEl);
  }

  // Find human-readable field label
  let fieldLabel = "";
  const parentWrap = fieldEl.closest("div");
  const labelEl = parentWrap?.querySelector("label");
  if (labelEl && labelEl.textContent.trim()) {
    fieldLabel = labelEl.textContent.trim().replace(/\s+/g, " ");
  } else if (fieldEl.getAttribute("placeholder")) {
    fieldLabel = fieldEl.getAttribute("placeholder").slice(0, 42);
  } else {
    fieldLabel = "Text Field";
  }

  const cursorStart = typeof fieldEl.selectionStart === "number" ? fieldEl.selectionStart : (fieldEl.value || "").length;
  const cursorEnd = typeof fieldEl.selectionEnd === "number" ? fieldEl.selectionEnd : cursorStart;

  const rawVal = String(fieldEl.value || "").trim();
  const snippet = rawVal
    ? rawVal.length > 90
      ? `${rawVal.slice(0, 90)}...`
      : rawVal
    : "";

  // Check if the focused field lives inside the Unified Codex Entry Edit Form or Timeline Editor Modal
  const codexForm = fieldEl.closest("#realmforge-codex-modal [data-codex-edit-form]");
  const tlModal = fieldEl.closest("#realmforge-timeline-modal");

  const codexFormId = codexForm?.getAttribute("data-codex-entry-id") || "";
  const codexFormName =
    codexForm?.querySelector("#cx-edit-name")?.value?.trim() ||
    codexForm?.getAttribute("data-codex-entry-name") ||
    "";
  const codexFormChap = codexForm?.getAttribute("data-codex-chapter-id") || "";
  const codexFormChapLabel = codexForm?.getAttribute("data-codex-chapter-label") || "";
  const codexFormSec = codexForm?.getAttribute("data-codex-section-id") || "";
  const codexFormSecLabel = codexForm?.getAttribute("data-codex-section-label") || "";
  const codexFormTimelineId = codexForm?.getAttribute("data-codex-timeline-id") || "";
  const codexEditFieldId = codexForm && fieldEl.id ? fieldEl.id : "";

  const timelineEventId = codexFormTimelineId || tlModal?.getAttribute("data-tl-modal-event-id") || "";
  const timelineEventTitle =
    codexFormName ||
    tlModal?.querySelector("#tl-modal-title")?.value?.trim() ||
    tlModal?.getAttribute("data-tl-modal-event-title") ||
    "";
  const openTimelineFieldId = !codexForm && tlModal && fieldEl.id ? fieldEl.id : "";

  const resolvedChapterId = codexForm ? codexFormChap || chapterId : tlModal ? "plot-adventures" : chapterId;
  const resolvedChapterLabel = codexForm
    ? codexFormChapLabel || chapterLabel
    : tlModal
    ? "Premise & Story Arcs"
    : chapterLabel;
  const resolvedSectionId = codexForm ? codexFormSec || sectionId : tlModal ? "timeline" : sectionId;
  const resolvedSectionLabel = codexForm
    ? codexFormSecLabel || sectionLabel
    : tlModal
    ? "Interactive Timeline"
    : sectionLabel;
  const resolvedSubItemName = codexFormName || timelineEventTitle || subItemName;

  const defaultTitle = resolvedSubItemName
    ? `${resolvedSubItemName} — ${fieldLabel}`
    : resolvedSectionLabel
    ? `${resolvedSectionLabel}: ${fieldLabel}`
    : fieldLabel;

  return {
    chapterId: resolvedChapterId,
    chapterLabel: resolvedChapterLabel,
    sectionId: resolvedSectionId,
    sectionLabel: resolvedSectionLabel,
    subPillSelector,
    subItemName: resolvedSubItemName,
    dataAttrs,
    fallbackIndex,
    fieldLabel,
    snippet,
    cursorStart,
    cursorEnd,
    defaultTitle,
    codexId: codexFormId || (timelineEventId ? `timeline-${timelineEventId}` : ""),
    codexName: codexFormName || timelineEventTitle,
    codexEditFieldId,
    timelineEventId,
    openTimelineFieldId
  };
}

export function findFieldByLocator(locator) {
  const pane = document.getElementById("chapter-main-pane");
  if (!pane || !locator) return null;

  const entries = Object.entries(locator.dataAttrs || {});
  if (entries.length > 0) {
    const selector = entries
      .map(([k, v]) => `[${k}="${CSS.escape(String(v))}"]`)
      .join("");
    const exact = pane.querySelector(`textarea${selector}, input${selector}`);
    if (exact) return exact;
  }

  if (typeof locator.fallbackIndex === "number" && locator.fallbackIndex >= 0) {
    const allFields = Array.from(
      pane.querySelectorAll("textarea, input[type='text'], input[type='url'], input[type='number']")
    );
    if (allFields[locator.fallbackIndex]) {
      return allFields[locator.fallbackIndex];
    }
  }

  return null;
}

/**
 * Navigates directly to a saved bookmark's (or pinned note's) chapter, section, sub-item tab,
 * expands the text box if it's in Formatted View, scrolls to it, highlights it,
 * and restores the saved cursor position.
 */
export function navigateToBookmark(bookmark) {
  if (!bookmark) return;

  // Close any open bookmark, note, or codex modal first
  document.getElementById("realmforge-bookmark-modal")?.classList.add("hidden");
  document.getElementById("realmforge-note-modal")?.classList.add("hidden");
  document.getElementById("realmforge-codex-modal")?.classList.add("hidden");

  if (bookmark.timelineEventId && bookmark.openTimelineFieldId && typeof openTimelineFieldBookmarkFn === "function") {
    openTimelineFieldBookmarkFn(bookmark);
    return;
  }

  if (bookmark.codexId && typeof openCodexBookmarkFn === "function") {
    openCodexBookmarkFn(bookmark);
    return;
  }

  if (typeof jumpHandlerFn === "function" && bookmark.chapterId) {
    jumpHandlerFn(bookmark.chapterId, bookmark.sectionId || null);
  }

  // Wait one frame for workspace DOM to render, then select sub-pill & focus field
  requestAnimationFrame(() => {
    setTimeout(() => {
      const pane = document.getElementById("chapter-main-pane");
      if (!pane) return;

      // If this bookmark is inside a specific sub-item (e.g. Town #2 or Character #1), switch to it
      if (bookmark.subPillSelector) {
        const subBtn = pane.querySelector(bookmark.subPillSelector);
        if (subBtn && !subBtn.classList.contains("bg-indigo-600")) {
          subBtn.click();
        }
      }

      setTimeout(() => {
        const targetField = findFieldByLocator(bookmark);
        if (!targetField) return;

        // If the textarea is currently collapsed into a Formatted Reading Card, open it for editing
        if (targetField.classList.contains("hidden")) {
          const readCard = targetField.parentElement?.querySelector(":scope > .rpg-sectional-read-card");
          if (readCard) {
            readCard.click();
          } else {
            targetField.classList.remove("hidden");
          }
        }

        targetField.scrollIntoView({ behavior: "smooth", block: "center" });
        targetField.focus({ preventScroll: true });

        if (
          typeof bookmark.cursorStart === "number" &&
          typeof targetField.setSelectionRange === "function"
        ) {
          const maxLen = (targetField.value || "").length;
          const start = Math.min(bookmark.cursorStart, maxLen);
          const end = Math.min(bookmark.cursorEnd ?? start, maxLen);
          try {
            targetField.setSelectionRange(start, end);
          } catch (_e) {
            // Ignore selection errors on non-selectable inputs
          }
        }

        // Golden attention flash on the target box
        const highlightBox = targetField.parentElement || targetField;
        highlightBox.classList.remove("rpg-bookmark-flash");
        void highlightBox.offsetWidth;
        highlightBox.classList.add("rpg-bookmark-flash");
        setTimeout(() => {
          highlightBox.classList.remove("rpg-bookmark-flash");
        }, 2400);
      }, 40);
    }, 35);
  });
}

// ============================================================================
// 4. FLOATING "BOOKMARK" & "+ NOTE" PILLS + FIELD BADGES
// ============================================================================

export function hideFloatingBookmarkTrigger() {
  document.getElementById("realmforge-field-action-pills")?.remove();
  document.getElementById("realmforge-bookmark-trigger-pill")?.remove();
  document.getElementById("realmforge-note-trigger-pill")?.remove();
}

function positionFloatingBookmarkTrigger(fieldEl) {
  hideFloatingBookmarkTrigger();
  if (!fieldEl || !document.body.contains(fieldEl)) return;

  const rect = fieldEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const hasNoteHandler = typeof openNoteTriggerFn === "function";

  const wrapper = document.createElement("div");
  wrapper.id = "realmforge-field-action-pills";
  wrapper.className = "rpg-field-action-pills";

  if (hasNoteHandler) {
    const notePill = document.createElement("button");
    notePill.id = "realmforge-note-trigger-pill";
    notePill.type = "button";
    notePill.className = "rpg-note-float-pill";
    notePill.title = "Drop a Note Codex link here (Alt+N)";
    notePill.setAttribute("aria-label", "Drop a Note Codex link here (Alt+N)");
    notePill.innerHTML = `<i data-lucide="sticky-note" class="w-3.5 h-3.5"></i>`;
    notePill.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideFloatingBookmarkTrigger();
      openNoteTriggerFn(fieldEl);
    });
    wrapper.appendChild(notePill);
  }

  const pill = document.createElement("button");
  pill.id = "realmforge-bookmark-trigger-pill";
  pill.type = "button";
  pill.className = "rpg-bookmark-float-pill";
  pill.title = "Drop a Bookmark & To-Do Reminder here (Alt+B)";
  pill.setAttribute("aria-label", "Drop a Bookmark & To-Do Reminder here (Alt+B)");
  pill.innerHTML = `<i data-lucide="bookmark-plus" class="w-3.5 h-3.5"></i>`;

  const triggerOpen = (e) => {
    e.preventDefault();
    e.stopPropagation();
    hideFloatingBookmarkTrigger();
    openCreateBookmarkModal(fieldEl);
  };
  pill.addEventListener("pointerdown", triggerOpen);
  wrapper.appendChild(pill);

  const vpHeight = window.visualViewport?.height || window.innerHeight;
  const vpWidth = window.visualViewport?.width || window.innerWidth;
  const approxWidth = hasNoteHandler ? 58 : 26;
  const top = Math.max(60, Math.min(vpHeight - 36, rect.top - 22));
  const left = Math.max(10, Math.min(vpWidth - approxWidth - 8, rect.right - approxWidth));
  wrapper.style.top = `${Math.round(top)}px`;
  wrapper.style.left = `${Math.round(left)}px`;

  document.body.appendChild(wrapper);
  if (window.lucide) window.lucide.createIcons();
}

/**
 * Marks any text field (or its Formatted Reading Card) that currently has an open
 * bookmark in the active chapter so the DM can spot bookmarked fields visually.
 */
export function enhanceBookmarkFieldIndicators(root = document.body, state = appState) {
  if (!root || state.currentView !== "workspace" || !state.activeCampaign) return;
  const pane = root.querySelector("#chapter-main-pane");
  if (!pane) return;

  // Clear previous badges
  pane.querySelectorAll(".rpg-field-bookmark-badge").forEach((b) => b.remove());

  const openBookmarks = getCampaignBookmarks(state.entities).filter((b) => !b.completed);
  if (openBookmarks.length === 0) return;

  const ctx = typeof getLocationContextFn === "function" ? getLocationContextFn() : {};
  const matchingBookmarks = openBookmarks.filter(
    (b) =>
      b.chapterId === ctx.chapterId &&
      (!b.sectionId || !ctx.sectionId || b.sectionId === ctx.sectionId)
  );

  matchingBookmarks.forEach((bm) => {
    const field = findFieldByLocator(bm);
    if (!field || !field.parentElement) return;
    if (field.parentElement.querySelector(":scope > .rpg-field-bookmark-badge")) return;

    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "rpg-field-bookmark-badge";
    badge.title = `Bookmarked (${bm.createdAt}): ${bm.title}`;
    badge.innerHTML = `<i data-lucide="bookmark" class="w-3 h-3"></i><span>${escapeHtml(bm.title)}</span>`;

    badge.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openBookmarksTodoModal();
    });

    field.parentElement.insertBefore(badge, field.parentElement.firstChild);
  });
}

// ============================================================================
// 5. DROP BOOKMARK POPUP MODAL (TITLE + AUTO DATE STAMP)
// ============================================================================

export function openCreateBookmarkModal(fieldEl) {
  if (!fieldEl) return;
  const locator = captureFieldLocator(fieldEl);
  openBookmarkDialogWithLocator(locator);
}

/**
 * Opens the Drop Bookmark dialog for any Codex Entry, Age, or Timeline Event
 * (even when not focused inside a chapter text box).
 */
export function openCreateEntityBookmarkModal({
  title = "",
  chapterId = "plot-adventures",
  chapterLabel = "Premise & Story Arcs",
  sectionId = "timeline",
  sectionLabel = "Interactive Timeline",
  subItemName = "",
  fieldLabel = "Codex Entry",
  snippet = "",
  codexId = "",
  codexName = "",
  timelineEventId = "",
  openTimelineFieldId = "",
  onSaved = null
} = {}) {
  openBookmarkDialogWithLocator(
    {
      chapterId,
      chapterLabel,
      sectionId,
      sectionLabel,
      subPillSelector: "",
      subItemName: subItemName || codexName || title,
      dataAttrs: {},
      fallbackIndex: -1,
      fieldLabel,
      snippet,
      cursorStart: 0,
      cursorEnd: 0,
      defaultTitle: title || codexName || "Campaign Bookmark",
      codexId,
      codexName,
      timelineEventId,
      openTimelineFieldId
    },
    onSaved
  );
}

function openBookmarkDialogWithLocator(locator, onSaved = null) {
  const now = new Date();
  const dateStamp = formatBookmarkDateStamp(now);

  let modal = document.getElementById("realmforge-bookmark-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-bookmark-modal";
    modal.className =
      "fixed inset-0 z-[80] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";
    document.body.appendChild(modal);
  } else {
    modal.className =
      "fixed inset-0 z-[80] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";
  }

  const locationBreadcrumb = [
    locator.chapterLabel,
    locator.sectionLabel,
    locator.subItemName
  ]
    .filter(Boolean)
    .join(" › ");

  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-4 sm:p-6 flex flex-col">
      <div class="flex items-center justify-between gap-2 mb-2">
        <div class="flex items-center gap-2 min-w-0">
          <div class="rpg-slot-small w-8 h-8 p-1 shrink-0">
            <i data-lucide="bookmark-plus" class="w-4 h-4 text-amber-300"></i>
          </div>
          <div class="min-w-0">
            <h2 class="font-rpg-display text-base font-bold text-amber-100 truncate">Drop Bookmark</h2>
            <p class="text-[11px] text-slate-400 truncate">${escapeHtml(dateStamp)}</p>
          </div>
        </div>
        <button type="button" id="close-create-bm-modal" class="rpg-icon-btn w-7 h-7 shrink-0" title="Close">
          <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
               data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
               alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
        </button>
      </div>

      <div class="rpg-divider my-3"></div>

      <div class="space-y-3.5">
        <div class="p-2.5 rounded-xl bg-slate-950/75 border border-slate-800 text-xs space-y-1">
          <div class="text-[10px] font-bold uppercase tracking-wider text-amber-300">Pinned Spot</div>
          <div class="font-semibold text-white">${escapeHtml(locationBreadcrumb)}</div>
          <div class="text-[11px] text-slate-300">${locator.codexEditFieldId || locator.openTimelineFieldId ? "Field" : locator.codexId || locator.timelineEventId ? "Entry" : "Field"}: <strong>${escapeHtml(locator.fieldLabel)}</strong></div>
          ${
            locator.snippet
              ? `<div class="text-[11px] text-slate-400 italic truncate">"${escapeHtml(locator.snippet)}"</div>`
              : ""
          }
        </div>

        <div>
          <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-1">
            Bookmark / To-Do Title *
          </label>
          <input type="text" id="new-bookmark-title-input" value="${escapeHtml(locator.defaultTitle)}"
            placeholder="e.g., Flesh out events in this Age, Add NPC ties..."
            class="w-full px-3.5 py-2 rounded-lg text-sm font-semibold focus:outline-none" />
        </div>
      </div>

      <div class="rpg-divider my-3"></div>

      <div class="flex items-center justify-end gap-2">
        <button type="button" id="cancel-create-bm-btn" class="rpg-btn-secondary px-3.5 py-1.5 text-xs font-medium rounded-lg">
          Cancel
        </button>
        <button type="button" id="confirm-create-bm-btn" class="rpg-btn-primary px-4 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5">
          <i data-lucide="bookmark" class="w-3.5 h-3.5"></i>
          <span>Save Bookmark</span>
        </button>
      </div>
    </div>
  `;

  modal.classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
  applyThemeToImages(modal);

  const titleInput = modal.querySelector("#new-bookmark-title-input");
  if (titleInput) {
    titleInput.focus();
    titleInput.select();
  }

  const closeModal = () => modal.classList.add("hidden");
  modal.querySelector("#close-create-bm-modal")?.addEventListener("click", closeModal);
  modal.querySelector("#cancel-create-bm-btn")?.addEventListener("click", closeModal);

  const saveBookmarkHandler = async () => {
    const saveBtn = modal.querySelector("#confirm-create-bm-btn");
    const titleVal = titleInput?.value.trim() || locator.defaultTitle || "Untitled Bookmark";
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
    }

    const newEntry = {
      id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: titleVal,
      createdAt: dateStamp,
      createdIso: now.toISOString(),
      completed: false,
      chapterId: locator.chapterId,
      chapterLabel: locator.chapterLabel,
      sectionId: locator.sectionId,
      sectionLabel: locator.sectionLabel,
      subPillSelector: locator.subPillSelector,
      subItemName: locator.subItemName,
      dataAttrs: locator.dataAttrs,
      fallbackIndex: locator.fallbackIndex,
      fieldLabel: locator.fieldLabel,
      snippet: locator.snippet,
      cursorStart: locator.cursorStart,
      cursorEnd: locator.cursorEnd,
      codexId: locator.codexId || "",
      codexName: locator.codexName || "",
      codexEditFieldId: locator.codexEditFieldId || "",
      timelineEventId: locator.timelineEventId || "",
      openTimelineFieldId: locator.openTimelineFieldId || ""
    };

    try {
      const existing = getCampaignBookmarks(appState.entities);
      await persistCampaignBookmarks([newEntry, ...existing]);
      closeModal();
      if (typeof onSaved === "function") onSaved(newEntry);
    } catch (err) {
      console.error("Failed to save bookmark:", err);
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save Bookmark";
      }
    }
  };

  modal.querySelector("#confirm-create-bm-btn")?.addEventListener("click", saveBookmarkHandler);
  titleInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveBookmarkHandler();
    } else if (e.key === "Escape") {
      closeModal();
    }
  });
}

// ============================================================================
// 6. SIDEBAR TO-DO CARD RENDERER & EVENT WIRING
// ============================================================================

/**
 * Renders the compact Bookmarks & To-Do List widget inside the left Campaign Tome sidebar.
 */
export function renderSidebarBookmarksCard(entities = appState.entities) {
  const allBookmarks = getCampaignBookmarks(entities);
  const openBookmarks = allBookmarks.filter((b) => !b.completed);
  const visibleItems = openBookmarks.slice(0, 4);

  return `
    <div id="sidebar-bookmarks-todo-box" class="mt-2.5 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/80 space-y-2">
      <div class="flex items-center justify-between gap-1.5">
        <span class="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
          <i data-lucide="bookmark" class="w-3 h-3"></i>
          <span>Bookmarks &amp; To-Do</span>
        </span>
        <button type="button" id="open-all-bookmarks-btn"
          class="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-amber-200 border border-amber-500/30 font-semibold transition">
          ${openBookmarks.length} Open${allBookmarks.length > openBookmarks.length ? ` / ${allBookmarks.length}` : ""}
        </button>
      </div>

      ${
        openBookmarks.length === 0
          ? `<p class="text-[11px] text-slate-400 leading-snug">
              Click inside any text box and hit <strong class="text-amber-200">Bookmark</strong> (or <kbd class="px-1 py-0.2 bg-slate-900 rounded border border-slate-700 text-[10px]">Alt+B</kbd>) to drop a reminder here.
            </p>`
          : `<div class="space-y-1.5">
              ${visibleItems
                .map(
                  (bm) => `
                <div class="rpg-bookmark-todo-item flex items-start gap-1.5 p-1.5 rounded-md bg-slate-900/85 border border-slate-800 hover:border-amber-400/50 transition">
                  <input type="checkbox" data-toggle-bm-id="${escapeHtml(bm.id)}"
                    title="Mark reminder complete"
                    class="toggle-bookmark-done-cb mt-0.5 rounded border-slate-700 bg-slate-950 text-emerald-500 focus:ring-emerald-500 cursor-pointer shrink-0" />
                  <button type="button" data-jump-bm-id="${escapeHtml(bm.id)}"
                    title="Jump to ${escapeHtml(bm.chapterLabel)}${bm.sectionLabel ? ` › ${escapeHtml(bm.sectionLabel)}` : ""}"
                    class="jump-bookmark-btn flex-1 min-w-0 text-left">
                    <div class="text-[11px] font-semibold text-white truncate hover:text-amber-200">
                      ${escapeHtml(bm.title)}
                    </div>
                    <div class="text-[9.5px] text-slate-400 truncate">
                      ${escapeHtml(bm.createdAt)} • ${escapeHtml(bm.sectionLabel || bm.chapterLabel)}
                    </div>
                  </button>
                  <button type="button" data-del-bm-id="${escapeHtml(bm.id)}"
                    title="Delete bookmark"
                    class="delete-bookmark-btn text-slate-500 hover:text-rose-400 p-0.5 shrink-0">
                    <i data-lucide="x" class="w-3 h-3"></i>
                  </button>
                </div>
              `
                )
                .join("")}
              ${
                openBookmarks.length > visibleItems.length
                  ? `<button type="button" id="view-more-bookmarks-btn"
                      class="w-full text-center text-[10px] text-amber-300 hover:underline pt-0.5 font-semibold">
                      + View all ${openBookmarks.length} open bookmarks...
                    </button>`
                  : ""
              }
            </div>`
      }
    </div>
  `;
}

/**
 * Wires click and checkbox handlers for the sidebar Bookmarks & To-Do list.
 */
export function wireSidebarBookmarkControls(container) {
  if (!container) return;

  container.querySelector("#open-all-bookmarks-btn")?.addEventListener("click", () => {
    openBookmarksTodoModal();
  });

  container.querySelector("#view-more-bookmarks-btn")?.addEventListener("click", () => {
    openBookmarksTodoModal();
  });

  container.querySelectorAll(".jump-bookmark-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-jump-bm-id");
      const bm = getCampaignBookmarks(appState.entities).find((b) => b.id === id);
      if (bm) navigateToBookmark(bm);
    });
  });

  container.querySelectorAll(".toggle-bookmark-done-cb").forEach((cb) => {
    cb.addEventListener("change", async () => {
      const id = cb.getAttribute("data-toggle-bm-id");
      const list = getCampaignBookmarks(appState.entities).map((b) =>
        b.id === id ? { ...b, completed: cb.checked } : b
      );
      await persistCampaignBookmarks(list);
    });
  });

  container.querySelectorAll(".delete-bookmark-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const id = btn.getAttribute("data-del-bm-id");
      const list = getCampaignBookmarks(appState.entities).filter((b) => b.id !== id);
      await persistCampaignBookmarks(list);
    });
  });
}

// ============================================================================
// 7. FULL BOOKMARKS & TO-DO MANAGER MODAL
// ============================================================================

export function openBookmarksTodoModal() {
  let modal = document.getElementById("realmforge-bookmark-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-bookmark-modal";
    modal.className =
      "fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";
    document.body.appendChild(modal);
  }

  const renderManager = () => {
    const all = getCampaignBookmarks(appState.entities);
    const openCount = all.filter((b) => !b.completed).length;
    const doneCount = all.filter((b) => b.completed).length;

    const filtered = all.filter((b) => {
      if (activeTodoFilter === "open") return !b.completed;
      if (activeTodoFilter === "completed") return Boolean(b.completed);
      return true;
    });

    modal.innerHTML = `
      <div class="rpg-panel-ornate rounded-2xl max-w-2xl w-full p-4 sm:p-6 max-h-[88vh] flex flex-col">
        <!-- Pinned Header -->
        <div class="shrink-0">
          <div class="flex items-center justify-between gap-3 mb-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="rpg-slot-small w-9 h-9 p-1 shrink-0">
                <i data-lucide="bookmark" class="w-5 h-5 text-amber-300"></i>
              </div>
              <div class="min-w-0">
                <h2 class="font-rpg-display text-base sm:text-lg font-bold text-amber-100 truncate">
                  Campaign Bookmarks &amp; To-Do List
                </h2>
                <p class="text-[11px] text-slate-400 truncate">
                  Click any reminder to jump straight back to that exact text box and cursor spot.
                </p>
              </div>
            </div>
            <button type="button" id="close-bm-manager-btn" class="rpg-icon-btn w-7 h-7 shrink-0" title="Close">
              <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                   data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                   alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
            </button>
          </div>

          <div class="flex items-center justify-between gap-2 flex-wrap mt-2.5">
            <div class="flex items-center gap-1.5">
              <button type="button" data-bm-filter="open"
                class="bm-filter-btn px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                  activeTodoFilter === "open"
                    ? "bg-amber-500/25 border-amber-400 text-amber-100"
                    : "bg-slate-950/70 border-slate-800 text-slate-300"
                }">
                Open (${openCount})
              </button>
              <button type="button" data-bm-filter="completed"
                class="bm-filter-btn px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                  activeTodoFilter === "completed"
                    ? "bg-emerald-950/80 border-emerald-500 text-emerald-200"
                    : "bg-slate-950/70 border-slate-800 text-slate-300"
                }">
                Completed (${doneCount})
              </button>
              <button type="button" data-bm-filter="all"
                class="bm-filter-btn px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                  activeTodoFilter === "all"
                    ? "bg-slate-800 border-slate-600 text-white"
                    : "bg-slate-950/70 border-slate-800 text-slate-300"
                }">
                All (${all.length})
              </button>
            </div>

            ${
              doneCount > 0
                ? `<button type="button" id="clear-completed-bm-btn"
                    class="text-xs text-rose-300 hover:underline px-2 py-1">
                    Clear Completed (${doneCount})
                  </button>`
                : ""
            }
          </div>

          <div class="rpg-divider my-3"></div>
        </div>

        <!-- Scrollable List -->
        <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 space-y-2.5">
          ${
            filtered.length === 0
              ? `<div class="text-center py-12 text-xs text-slate-400 space-y-2">
                  <i data-lucide="bookmark" class="w-8 h-8 text-slate-600 mx-auto"></i>
                  <p>No bookmarks in this view.</p>
                  <p class="text-[11px] text-slate-500">Click into any text field in your campaign and hit <strong>Bookmark</strong> (or <strong>Alt+B</strong>) to save your spot.</p>
                </div>`
              : filtered
                  .map((bm) => {
                    const loc = [bm.chapterLabel, bm.sectionLabel, bm.subItemName]
                      .filter(Boolean)
                      .join(" › ");
                    return `
                      <div class="p-3 rounded-xl bg-slate-950/75 border ${
                        bm.completed ? "border-slate-800/60 opacity-75" : "border-slate-800"
                      } flex items-start justify-between gap-3">
                        <div class="flex items-start gap-2.5 min-w-0 flex-1">
                          <input type="checkbox" data-modal-toggle-bm="${escapeHtml(bm.id)}"
                            ${bm.completed ? "checked" : ""}
                            class="modal-bm-check mt-1 w-4 h-4 rounded border-slate-700 bg-slate-900 text-emerald-500 cursor-pointer shrink-0" />
                          <div class="min-w-0 flex-1 space-y-1">
                            <input type="text" data-rename-bm-id="${escapeHtml(bm.id)}"
                              value="${escapeHtml(bm.title)}"
                              class="modal-bm-title-input w-full px-2 py-1 bg-slate-900/80 border border-slate-800 rounded text-xs sm:text-sm font-bold ${
                                bm.completed ? "line-through text-slate-400" : "text-white"
                              }" />
                            <div class="flex items-center gap-2 flex-wrap text-[11px] text-amber-300/90">
                              <span>${escapeHtml(bm.createdAt)}</span>
                              <span>•</span>
                              <span>${escapeHtml(loc)}</span>
                            </div>
                            <div class="text-[11px] text-slate-400">
                              Field: <strong>${escapeHtml(bm.fieldLabel || "Text Box")}</strong>
                              ${bm.snippet ? ` — <em>"${escapeHtml(bm.snippet)}"</em>` : ""}
                            </div>
                          </div>
                        </div>

                        <div class="flex items-center gap-1.5 shrink-0">
                          <button type="button" data-modal-jump-bm="${escapeHtml(bm.id)}"
                            class="modal-bm-jump-btn rpg-btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1">
                            <span>Go</span>
                            <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                          </button>
                          <button type="button" data-modal-del-bm="${escapeHtml(bm.id)}"
                            title="Delete bookmark"
                            class="modal-bm-del-btn p-1.5 text-slate-400 hover:text-rose-400 rounded">
                            <i data-lucide="trash-2" class="w-4 h-4"></i>
                          </button>
                        </div>
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>
    `;

    modal.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(modal);

    modal.querySelector("#close-bm-manager-btn")?.addEventListener("click", () => {
      modal.classList.add("hidden");
    });

    modal.querySelectorAll(".bm-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTodoFilter = btn.getAttribute("data-bm-filter") || "open";
        renderManager();
      });
    });

    modal.querySelector("#clear-completed-bm-btn")?.addEventListener("click", async () => {
      const remaining = getCampaignBookmarks(appState.entities).filter((b) => !b.completed);
      await persistCampaignBookmarks(remaining);
      renderManager();
    });

    modal.querySelectorAll(".modal-bm-check").forEach((cb) => {
      cb.addEventListener("change", async () => {
        const id = cb.getAttribute("data-modal-toggle-bm");
        const updated = getCampaignBookmarks(appState.entities).map((b) =>
          b.id === id ? { ...b, completed: cb.checked } : b
        );
        await persistCampaignBookmarks(updated);
        renderManager();
      });
    });

    modal.querySelectorAll(".modal-bm-title-input").forEach((inp) => {
      inp.addEventListener("change", async () => {
        const id = inp.getAttribute("data-rename-bm-id");
        const nextTitle = inp.value.trim();
        if (!nextTitle) return;
        const updated = getCampaignBookmarks(appState.entities).map((b) =>
          b.id === id ? { ...b, title: nextTitle } : b
        );
        await persistCampaignBookmarks(updated);
      });
    });

    modal.querySelectorAll(".modal-bm-jump-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-modal-jump-bm");
        const bm = getCampaignBookmarks(appState.entities).find((b) => b.id === id);
        if (bm) navigateToBookmark(bm);
      });
    });

    modal.querySelectorAll(".modal-bm-del-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-modal-del-bm");
        const remaining = getCampaignBookmarks(appState.entities).filter((b) => b.id !== id);
        await persistCampaignBookmarks(remaining);
        renderManager();
      });
    });
  };

  renderManager();
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
