// ui-notes.js
// Universal Field Notes & Personal Note Codex System for RealmForge.
// Works alongside Bookmarks & To-Do: lets the GM drop a Note link inside ANY text
// field (or on any Codex entry / Age / Timeline event), creating a simple "GM Note"
// Codex entry with a generous text box for longer personal notes while preserving
// an exact link back to the pinned spot.

import { appState } from "./state.js";
import { createEntity, updateEntity } from "./firebase-manager.js";
import { applyThemeToImages } from "./theme-manager.js";
import {
  captureFieldLocator,
  findFieldByLocator,
  formatBookmarkDateStamp,
  getBookmarkLocationContext,
  navigateToBookmark,
  registerNoteTriggerHandler
} from "./ui-bookmarks.js";

let notesInitialized = false;
let openNoteDossierFn = null;
let openNotesDirectoryFn = null;
let onNotesMutatedFn = null;

// ============================================================================
// 1. INITIALIZATION & HANDLER CONFIGURATION
// ============================================================================

export function configureNoteHandlers({
  onOpenNoteDossier = null,
  onOpenNotesDirectory = null,
  onNotesMutated = null
} = {}) {
  if (typeof onOpenNoteDossier === "function") {
    openNoteDossierFn = onOpenNoteDossier;
  }
  if (typeof onOpenNotesDirectory === "function") {
    openNotesDirectoryFn = onOpenNotesDirectory;
  }
  if (typeof onNotesMutated === "function") {
    onNotesMutatedFn = onNotesMutated;
  }
}

/**
 * Registers the + Note floating trigger pill & Alt+N shortcut with ui-bookmarks.js.
 */
export function initNoteSystem() {
  if (notesInitialized || typeof document === "undefined") return;
  notesInitialized = true;
  registerNoteTriggerHandler((fieldEl) => {
    openCreateNoteModal(fieldEl);
  });
}

// ============================================================================
// 2. FIRESTORE NOTE CODEX STORAGE HELPERS
// ============================================================================

export function getCampaignNotes(entities = appState.entities) {
  const doc = (entities || []).find((e) => e.type === "campaign-notes");
  const list = doc?.systemData?.notes;
  return Array.isArray(list) ? list : [];
}

export async function persistCampaignNotes(nextNotes) {
  const existingDoc = (appState.entities || []).find((e) => e.type === "campaign-notes");
  const payload = { notes: nextNotes };

  if (existingDoc && existingDoc.id) {
    await updateEntity(existingDoc.id, {
      title: "Campaign GM Notes",
      content: `${nextNotes.length} GM note(s)`,
      systemData: payload
    });
  } else {
    await createEntity({
      type: "campaign-notes",
      title: "Campaign GM Notes",
      content: `${nextNotes.length} GM note(s)`,
      systemData: payload
    });
  }
}

export function hasPinnedSpot(note) {
  if (!note) return false;
  return Boolean(note.chapterId || note.codexId || note.timelineEventId);
}

export function formatNotePinnedBreadcrumb(note) {
  if (!note) return "";
  return [note.chapterLabel, note.sectionLabel, note.subItemName]
    .filter(Boolean)
    .join(" › ");
}

/**
 * Jumps straight back to the exact chapter/section/field or Codex entry where a Note was dropped.
 */
export function navigateToNoteSpot(note) {
  if (!note || !hasPinnedSpot(note)) return;
  navigateToBookmark(note);
}

// ============================================================================
// 3. FIELD NOTE LINK BADGES (CLICKABLE LINKS ON PINNED TEXT FIELDS)
// ============================================================================

/**
 * Injects clickable emerald Note link badges onto any text field in `#chapter-main-pane`
 * that has one or more pinned GM Notes. Clicking a badge opens that Note's Codex Dossier.
 */
export function enhanceNoteFieldIndicators(root = document.body, state = appState) {
  if (!root || state.currentView !== "workspace" || !state.activeCampaign) return;
  const pane = root.querySelector("#chapter-main-pane");
  if (!pane) return;

  pane.querySelectorAll(".rpg-field-note-badge").forEach((b) => b.remove());

  const allNotes = getCampaignNotes(state.entities);
  if (allNotes.length === 0) return;

  const ctx = getBookmarkLocationContext();
  const matchingNotes = allNotes.filter((n) => {
    if (!n.chapterId || n.chapterId !== ctx.chapterId) return false;
    if (n.sectionId && ctx.sectionId && n.sectionId !== ctx.sectionId) return false;
    // Skip notes pinned strictly inside a Codex edit modal or timeline modal
    if (n.codexEditFieldId || n.openTimelineFieldId) return false;
    // If pinned to a specific sub-item tab (e.g., NPC #2, Town #3), only show when that tab is active
    if (n.subPillSelector) {
      const subPill = pane.querySelector(n.subPillSelector);
      if (subPill && !subPill.classList.contains("bg-indigo-600")) {
        return false;
      }
    }
    return true;
  });

  matchingNotes.forEach((note) => {
    const field = findFieldByLocator(note);
    if (!field || !field.parentElement) return;
    if (field.parentElement.querySelector(`:scope > .rpg-field-note-badge[data-note-id="${CSS.escape(note.id)}"]`)) {
      return;
    }

    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "rpg-field-note-badge";
    badge.setAttribute("data-note-id", note.id);
    const preview = String(note.body || "").trim().slice(0, 120);
    badge.title = preview
      ? `GM Note (${note.createdAt || "Saved"}): ${note.title}\n${preview}`
      : `Open GM Note Codex: ${note.title}`;
    badge.innerHTML = `<i data-lucide="sticky-note" class="w-3 h-3"></i><span>${escapeHtml(note.title || "GM Note")}</span>`;

    badge.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof openNoteDossierFn === "function") {
        openNoteDossierFn(`note-${note.id}`, note);
      }
    });

    // Place right after any existing bookmark/note badge at the top of the field wrapper
    const existingBadges = field.parentElement.querySelectorAll(
      ":scope > .rpg-field-bookmark-badge, :scope > .rpg-field-note-badge"
    );
    if (existingBadges.length > 0) {
      const lastBadge = existingBadges[existingBadges.length - 1];
      lastBadge.insertAdjacentElement("afterend", badge);
    } else {
      field.parentElement.insertBefore(badge, field.parentElement.firstChild);
    }
  });
}

// ============================================================================
// 4. DROP NOTE POPUP MODAL (TITLE + GENEROUS NOTE TEXT BOX)
// ============================================================================

export function openCreateNoteModal(fieldEl) {
  if (!fieldEl) return;
  const locator = captureFieldLocator(fieldEl);
  openNoteDialogWithLocator(locator);
}

/**
 * Opens the Drop Note dialog for any Codex Entry, Age, Timeline Event, or standalone note.
 */
export function openCreateEntityNoteModal({
  title = "",
  chapterId = "",
  chapterLabel = "",
  sectionId = "",
  sectionLabel = "",
  subItemName = "",
  fieldLabel = "Codex Entry",
  snippet = "",
  codexId = "",
  codexName = "",
  timelineEventId = "",
  openTimelineFieldId = "",
  onSaved = null
} = {}) {
  openNoteDialogWithLocator(
    {
      chapterId,
      chapterLabel,
      sectionId,
      sectionLabel,
      subPillSelector: "",
      subItemName: subItemName || codexName || "",
      dataAttrs: {},
      fallbackIndex: -1,
      fieldLabel,
      snippet,
      cursorStart: 0,
      cursorEnd: 0,
      defaultTitle: title || (codexName ? `${codexName} — Notes` : ""),
      codexId,
      codexName,
      codexEditFieldId: "",
      timelineEventId,
      openTimelineFieldId
    },
    onSaved
  );
}

function openNoteDialogWithLocator(locator, onSaved = null) {
  const now = new Date();
  const dateStamp = formatBookmarkDateStamp(now);

  let modal = document.getElementById("realmforge-note-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-note-modal";
    document.body.appendChild(modal);
  }
  modal.className =
    "fixed inset-0 z-[80] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";

  const locationBreadcrumb = [
    locator.chapterLabel,
    locator.sectionLabel,
    locator.subItemName
  ]
    .filter(Boolean)
    .join(" › ");
  const hasSpot = Boolean(locationBreadcrumb || locator.codexId || locator.timelineEventId);

  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-xl w-full p-4 sm:p-6 max-h-[90vh] flex flex-col">
      <div class="shrink-0">
        <div class="flex items-center justify-between gap-2 mb-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="rpg-slot-small w-8 h-8 p-1 shrink-0">
              <i data-lucide="sticky-note" class="w-4 h-4 text-emerald-300"></i>
            </div>
            <div class="min-w-0">
              <h2 class="font-rpg-display text-base sm:text-lg font-bold text-amber-100 truncate">
                ${hasSpot ? "Drop Note Link" : "New GM Note"}
              </h2>
              <p class="text-[11px] text-slate-400 truncate">
                Saves as a simple Note Codex entry • ${escapeHtml(dateStamp)}
              </p>
            </div>
          </div>
          <button type="button" id="close-create-note-modal" class="rpg-icon-btn w-7 h-7 shrink-0" title="Close">
            <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                 data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                 alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
          </button>
        </div>

        <div class="rpg-divider my-3"></div>
      </div>

      <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 space-y-3.5">
        ${
          hasSpot
            ? `<div class="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/35 text-xs space-y-1">
                <div class="text-[10px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                  <i data-lucide="map-pin" class="w-3 h-3"></i>
                  <span>Linked Spot</span>
                </div>
                <div class="font-semibold text-white">${escapeHtml(locationBreadcrumb || locator.codexName || "Campaign Spot")}</div>
                ${
                  locator.fieldLabel
                    ? `<div class="text-[11px] text-slate-300">${locator.codexEditFieldId || locator.openTimelineFieldId ? "Field" : locator.codexId || locator.timelineEventId ? "Entry" : "Field"}: <strong>${escapeHtml(locator.fieldLabel)}</strong></div>`
                    : ""
                }
                ${
                  locator.snippet
                    ? `<div class="text-[11px] text-slate-400 italic truncate">"${escapeHtml(locator.snippet)}"</div>`
                    : ""
                }
              </div>`
            : ""
        }

        <div>
          <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-1">
            Note Title *
          </label>
          <input type="text" id="new-note-title-input" value="${escapeHtml(locator.defaultTitle || "")}"
            placeholder="e.g., Secret motive behind the treaty, Ideas for Session 4..."
            class="w-full px-3.5 py-2 rounded-lg text-sm font-semibold focus:outline-none" />
        </div>

        <div>
          <div class="flex items-center justify-between gap-2 mb-1">
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-200">
              Personal Note
            </label>
            <span class="text-[10px] text-slate-400">Ctrl+Enter to save</span>
          </div>
          <textarea id="new-note-body-input" rows="8"
            placeholder="Write longer personal GM notes, brainstorms, alternate outcomes, secrets, or prep thoughts here..."
            class="w-full px-3.5 py-2.5 rounded-lg text-xs sm:text-sm leading-relaxed focus:outline-none"></textarea>
        </div>

        <div id="new-note-error" class="hidden p-2 rounded-lg bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200"></div>
      </div>

      <div class="shrink-0">
        <div class="rpg-divider my-3"></div>
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <label class="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none">
            <input type="checkbox" id="new-note-open-after-cb" class="rounded border-slate-700 bg-slate-950 text-emerald-500 focus:ring-emerald-500" />
            <span>Open Note Codex after saving</span>
          </label>
          <div class="flex items-center gap-2">
            <button type="button" id="cancel-create-note-btn" class="rpg-btn-secondary px-3.5 py-1.5 text-xs font-medium rounded-lg">
              Cancel
            </button>
            <button type="button" id="confirm-create-note-btn" class="rpg-btn-primary px-4 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5">
              <i data-lucide="sticky-note" class="w-3.5 h-3.5"></i>
              <span>Save Note</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  modal.classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
  applyThemeToImages(modal);

  const titleInput = modal.querySelector("#new-note-title-input");
  const bodyInput = modal.querySelector("#new-note-body-input");
  const errEl = modal.querySelector("#new-note-error");

  // If title is pre-filled from a field locator, focus the note body right away so the GM can type immediately!
  if (titleInput && !titleInput.value.trim()) {
    titleInput.focus();
  } else if (bodyInput) {
    bodyInput.focus();
  }

  const closeModal = () => modal.classList.add("hidden");
  modal.querySelector("#close-create-note-modal")?.addEventListener("click", closeModal);
  modal.querySelector("#cancel-create-note-btn")?.addEventListener("click", closeModal);

  const saveNoteHandler = async () => {
    const saveBtn = modal.querySelector("#confirm-create-note-btn");
    const titleVal = titleInput?.value.trim() || locator.defaultTitle || "Untitled Note";
    const bodyVal = bodyInput?.value || "";
    const shouldOpenAfter = Boolean(modal.querySelector("#new-note-open-after-cb")?.checked);

    if (!titleVal) {
      if (errEl) {
        errEl.textContent = "Please enter a title for your note.";
        errEl.classList.remove("hidden");
      }
      titleInput?.focus();
      return;
    }

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
    }

    const newNote = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: titleVal,
      body: bodyVal,
      createdAt: dateStamp,
      createdIso: now.toISOString(),
      updatedIso: now.toISOString(),
      chapterId: locator.chapterId || "",
      chapterLabel: locator.chapterLabel || "",
      sectionId: locator.sectionId || "",
      sectionLabel: locator.sectionLabel || "",
      subPillSelector: locator.subPillSelector || "",
      subItemName: locator.subItemName || "",
      dataAttrs: locator.dataAttrs || {},
      fallbackIndex: typeof locator.fallbackIndex === "number" ? locator.fallbackIndex : -1,
      fieldLabel: locator.fieldLabel || "",
      snippet: locator.snippet || "",
      cursorStart: typeof locator.cursorStart === "number" ? locator.cursorStart : 0,
      cursorEnd: typeof locator.cursorEnd === "number" ? locator.cursorEnd : 0,
      codexId: locator.codexId || "",
      codexName: locator.codexName || "",
      codexEditFieldId: locator.codexEditFieldId || "",
      timelineEventId: locator.timelineEventId || "",
      openTimelineFieldId: locator.openTimelineFieldId || ""
    };

    try {
      const existing = getCampaignNotes(appState.entities);
      await persistCampaignNotes([newNote, ...existing]);
      closeModal();
      enhanceNoteFieldIndicators(document.body, appState);
      if (window.lucide) window.lucide.createIcons();
      if (typeof onNotesMutatedFn === "function") onNotesMutatedFn();
      if (typeof onSaved === "function") {
        onSaved(newNote);
      } else if (shouldOpenAfter && typeof openNoteDossierFn === "function") {
        openNoteDossierFn(`note-${newNote.id}`, newNote);
      }
    } catch (err) {
      console.error("Failed to save GM Note:", err);
      if (errEl) {
        errEl.textContent = err?.message || "Failed to save note. Please try again.";
        errEl.classList.remove("hidden");
      }
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save Note";
      }
    }
  };

  modal.querySelector("#confirm-create-note-btn")?.addEventListener("click", saveNoteHandler);

  const handleKeydown = (e) => {
    if (e.key === "Escape") {
      closeModal();
    } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      saveNoteHandler();
    }
  };
  titleInput?.addEventListener("keydown", handleKeydown);
  bodyInput?.addEventListener("keydown", handleKeydown);
}

// ============================================================================
// 5. GM TOOLS SIDEBAR CARD (QUICK ACCESS TO FIELD NOTES)
// ============================================================================

export function renderSidebarNotesCard(entities = appState.entities) {
  const allNotes = getCampaignNotes(entities);
  const visibleItems = allNotes.slice(0, 4);

  return `
    <div id="sidebar-field-notes-box" class="mt-2.5 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/80 space-y-2">
      <div class="flex items-center justify-between gap-1.5">
        <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
          <i data-lucide="sticky-note" class="w-3 h-3"></i>
          <span>GM Field Notes</span>
        </span>
        <div class="flex items-center gap-1">
          <button type="button" id="sidebar-new-note-btn"
            title="Create a new standalone GM Note Codex entry"
            class="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-emerald-200 border border-emerald-500/35 font-semibold transition">
            + New
          </button>
          <button type="button" id="open-all-notes-codex-btn"
            title="Browse all GM Notes in the Campaign Codex"
            class="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-emerald-200 border border-emerald-500/35 font-semibold transition">
            ${allNotes.length}
          </button>
        </div>
      </div>

      ${
        allNotes.length === 0
          ? `<p class="text-[11px] text-slate-400 leading-snug">
              Click inside any text box and hit <strong class="text-emerald-200">+ Note</strong> (or <kbd class="px-1 py-0.2 bg-slate-900 rounded border border-slate-700 text-[10px]">Alt+N</kbd>) to drop a personal Note Codex link anywhere.
            </p>`
          : `<div class="space-y-1.5">
              ${visibleItems
                .map((note) => {
                  const pinned = hasPinnedSpot(note);
                  const locText = note.sectionLabel || note.chapterLabel || note.codexName || "Standalone Note";
                  return `
                    <div class="flex items-start gap-1.5 p-1.5 rounded-md bg-slate-900/85 border border-slate-800 hover:border-emerald-400/50 transition">
                      <button type="button" data-open-note-id="${escapeHtml(note.id)}"
                        title="Open Note Codex: ${escapeHtml(note.title)}"
                        class="open-sidebar-note-btn flex-1 min-w-0 text-left">
                        <div class="text-[11px] font-semibold text-white truncate hover:text-emerald-200">
                          ${escapeHtml(note.title || "Untitled Note")}
                        </div>
                        <div class="text-[9.5px] text-slate-400 truncate">
                          ${escapeHtml(note.createdAt || "")}${note.createdAt ? " • " : ""}${escapeHtml(locText)}
                        </div>
                      </button>
                      ${
                        pinned
                          ? `<button type="button" data-jump-note-id="${escapeHtml(note.id)}"
                              title="Jump to pinned spot: ${escapeHtml(formatNotePinnedBreadcrumb(note) || locText)}"
                              class="jump-sidebar-note-btn text-emerald-400 hover:text-emerald-200 p-0.5 shrink-0">
                              <i data-lucide="map-pin" class="w-3 h-3"></i>
                            </button>`
                          : ""
                      }
                    </div>
                  `;
                })
                .join("")}
              ${
                allNotes.length > visibleItems.length
                  ? `<button type="button" id="view-more-notes-btn"
                      class="w-full text-center text-[10px] text-emerald-300 hover:underline pt-0.5 font-semibold">
                      + View all ${allNotes.length} GM Notes in Codex...
                    </button>`
                  : ""
              }
            </div>`
      }
    </div>
  `;
}

export function wireSidebarNotesControls(container, { onCloseGmTools = null } = {}) {
  if (!container) return;

  container.querySelector("#sidebar-new-note-btn")?.addEventListener("click", () => {
    if (typeof onCloseGmTools === "function") onCloseGmTools();
    openCreateEntityNoteModal({ fieldLabel: "" });
  });

  const openNotesArchive = () => {
    if (typeof onCloseGmTools === "function") onCloseGmTools();
    if (typeof openNotesDirectoryFn === "function") {
      openNotesDirectoryFn();
    }
  };

  container.querySelector("#open-all-notes-codex-btn")?.addEventListener("click", openNotesArchive);
  container.querySelector("#view-more-notes-btn")?.addEventListener("click", openNotesArchive);

  container.querySelectorAll(".open-sidebar-note-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-open-note-id");
      const note = getCampaignNotes(appState.entities).find((n) => n.id === id);
      if (!note) return;
      if (typeof onCloseGmTools === "function") onCloseGmTools();
      if (typeof openNoteDossierFn === "function") {
        openNoteDossierFn(`note-${note.id}`, note);
      }
    });
  });

  container.querySelectorAll(".jump-sidebar-note-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.getAttribute("data-jump-note-id");
      const note = getCampaignNotes(appState.entities).find((n) => n.id === id);
      if (!note) return;
      if (typeof onCloseGmTools === "function") onCloseGmTools();
      navigateToNoteSpot(note);
    });
  });
}

function escapeHtml(str) {
  if (str == null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
