// state.js
// Centralized state store with a lightweight pub/sub pattern so UI modules
// automatically stay in sync when authentication, systems, or campaigns change.

const listeners = new Set();

export const appState = {
  // Authentication state
  user: null,
  isAuthReady: false,

  // Navigation & UI state ('auth' | 'systems' | 'campaigns' | 'workspace')
  currentView: 'auth',
  isLoading: false,
  errorMessage: null,

  // Data hierarchy: User -> Systems -> Campaigns -> Entities (NPCs, Locations, Sessions, Lore)
  systems: [],
  activeSystem: null,

  campaigns: [],
  activeCampaign: null,

  entities: [],
  activeEntity: null
};

/**
 * Subscribe a UI render function to state changes.
 * @param {Function} callback - Function called whenever state updates.
 * @returns {Function} Unsubscribe function.
 */
export function subscribe(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

/**
 * Update one or more properties on appState and notify all subscribed UI modules.
 * @param {Object} partialState - Key-value pairs to merge into appState.
 */
export function setState(partialState) {
  Object.assign(appState, partialState);
  listeners.forEach((callback) => {
    try {
      callback(appState);
    } catch (err) {
      console.error("Error in state subscriber:", err);
    }
  });
}

/**
 * Helper to clear error messages or set loading indicators cleanly.
 */
export function setLoading(isLoading, errorMessage = null) {
  setState({ isLoading, errorMessage });
}

// ============================================================================
// IN-MEMORY CHAPTER DRAFT & DIRTY STATE MANAGER
// Preserves unsaved edits across section/chapter switches without falsely
// marking them as saved to Firestore.
// ============================================================================

const chapterDrafts = new Map();
let activeChapterFlushFn = null;

function draftKey(campaignId, chapterType) {
  return `${campaignId || "default"}:${chapterType}`;
}

export function getChapterDraft(campaignId, chapterType) {
  return chapterDrafts.get(draftKey(campaignId, chapterType)) || null;
}

export function saveChapterDraft(campaignId, chapterType, data, isDirty = true) {
  if (!chapterType) return;
  chapterDrafts.set(draftKey(campaignId, chapterType), {
    data,
    isDirty: Boolean(isDirty)
  });
}

export function clearChapterDraft(campaignId, chapterType) {
  chapterDrafts.delete(draftKey(campaignId, chapterType));
}

export function clearCampaignDrafts(campaignId) {
  const prefix = `${campaignId || "default"}:`;
  for (const key of chapterDrafts.keys()) {
    if (key.startsWith(prefix)) {
      chapterDrafts.delete(key);
    }
  }
}

export function clearAllChapterDrafts() {
  chapterDrafts.clear();
  activeChapterFlushFn = null;
}

export function hasAnyUnsavedChapterDrafts() {
  for (const entry of chapterDrafts.values()) {
    if (entry && entry.isDirty) return true;
  }
  return false;
}

export function registerActiveChapterFlush(fn) {
  activeChapterFlushFn = typeof fn === "function" ? fn : null;
}

export function flushActiveChapterDraft() {
  if (typeof activeChapterFlushFn !== "function") return;
  try {
    activeChapterFlushFn();
  } catch (err) {
    console.error("Error flushing active chapter draft:", err);
  }
}

/**
 * Loads chapter data from any active unsaved draft first, or deep-clones the
 * saved Firestore entity so edits never mutate appState before Save.
 */
export function loadChapterDataWithDraft(state, chapterType, defaultData) {
  const campId = state.activeCampaign?.id || "default";
  const existingDoc = (state.entities || []).find((e) => e.type === chapterType && e.id) || null;
  const draft = getChapterDraft(campId, chapterType);
  const baseSource = draft
    ? draft.data
    : existingDoc?.systemData
    ? JSON.parse(JSON.stringify(existingDoc.systemData))
    : {};

  return {
    campId,
    existingDoc,
    isDirty: Boolean(draft?.isDirty),
    data: {
      ...defaultData,
      ...baseSource
    }
  };
}

/**
 * Computes consistent save-status text and color class for chapter headers.
 */
export function getChapterStatusMeta(existingDoc, isDirty) {
  if (isDirty) {
    return { text: "Unsaved changes", className: "text-xs text-amber-400" };
  }
  return {
    text: existingDoc ? "All changes saved" : "Not saved yet",
    className: "text-xs text-slate-400"
  };
}

/**
 * Wires dirty-tracking on form inputs and registers the active chapter flush
 * callback so switching sections, chapters, or views preserves unsaved edits.
 */
export function wireChapterDraftLifecycle({
  paneContainer,
  campId,
  chapterType,
  data,
  statusEl,
  collectFn,
  initialDirty = false
}) {
  let dirty = Boolean(initialDirty);

  const markDirty = () => {
    dirty = true;
    saveChapterDraft(campId, chapterType, data, true);
    if (statusEl) {
      statusEl.textContent = "Unsaved changes";
      statusEl.className = "text-xs text-amber-400";
    }
  };

  paneContainer.querySelectorAll("input, textarea, select").forEach((el) => {
    const ev = el.tagName === "SELECT" || el.type === "checkbox" || el.type === "radio" ? "change" : "input";
    el.addEventListener(ev, markDirty);
  });

  registerActiveChapterFlush(() => {
    if (!paneContainer.isConnected) return;
    if (typeof collectFn === "function") {
      collectFn(paneContainer, data);
    }
    if (dirty) {
      saveChapterDraft(campId, chapterType, data, true);
    }
  });

  return {
    markDirty,
    isDirty: () => dirty,
    persistLocalBeforeRerender: (mutated = true) => {
      if (mutated) {
        dirty = true;
      }
      if (dirty) {
        saveChapterDraft(campId, chapterType, data, true);
      }
    }
  };
}


