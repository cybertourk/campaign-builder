// chapter-timeline.js
// Dedicated Interactive Horizontal Timeline for RealmForge (GM Tools & Story Chronicle).
// Features:
// - Custom-calendar Month ("1 Alturiak"), Day (any integer), Year (any integer) Start & End dates
// - Automatic chronological plotting (Year -> Month Number -> Day Number) from oldest to newest event
// - First-class AGE category bars spanning periods, linked to Codex Dossiers showing all events in each Age
// - Smooth drag-to-pan (mouse & touch), cursor-centered zoom (wheel & buttons), Fit All, Jump-to, & Minimap scrubber
// - Auto-packed non-overlapping event lanes + Chronological Scale / Even Spacing toggle
// - Seamless sync with Codex Dossiers, Quests with dates, and Stone / Parchment / Simple UI themes

import { createEntity, updateEntity } from "./firebase-manager.js";
import { appState } from "./state.js";
import { applyThemeToImages } from "./theme-manager.js";
import {
  TIMELINE_EVENT_CATEGORIES,
  getTimelineCategoryMeta,
  createBlankTimelineEvent,
  getAllTimelineEntries,
  getEventsInAge,
  getAgesForEvent,
  computeTimelineBounds,
  normalizeDatePart,
  renderEventDateFormHtml,
  wireCopyStartDateButtons
} from "./timeline-utils.js";
import { buildCodexRegistry, openCodexDossierModal, openDefineCodexModal } from "./codex-linker.js";
import { openCreateEntityBookmarkModal, getCampaignBookmarks } from "./ui-bookmarks.js";
import {
  renderCategoryFieldsHtml,
  wireCodexInlineEditForm,
  collectCategoryFieldsFromDom
} from "./codex-editor.js";

// ============================================================================
// 1. MODULE VIEWPORT STATE
// ============================================================================

let viewState = {
  campaignId: null,
  viewStart: null,
  viewEnd: null,
  spacingMode: "chronological", // "chronological" | "even"
  filterCategory: "all",
  searchQuery: "",
  highlightedId: null,
  selectedEventId: null,
  showChronicleList: true
};

let pendingTimelineTarget = null;

export function setPendingTimelineTarget({ eventId = null, codexId = null } = {}) {
  pendingTimelineTarget = { eventId, codexId };
}

export function getTimelineStats(state) {
  const { entries } = getAllTimelineEntries(state?.entities || []);
  const agesCount = entries.filter((e) => e.isAge).length;
  const eventsCount = entries.length - agesCount;
  return {
    total: entries.length,
    agesCount,
    eventsCount
  };
}

// ============================================================================
// 2. FIRESTORE PERSISTENCE HELPERS
// ============================================================================

async function upsertTimelineDoc(state, mutateFn) {
  const entities = state?.entities || appState.entities || [];
  const existing = entities.find((e) => e.type === "timeline-events");
  const sysData = JSON.parse(JSON.stringify(existing?.systemData || { events: [] }));
  if (!Array.isArray(sysData.events)) sysData.events = [];

  mutateFn(sysData);

  const summary =
    sysData.events.length > 0
      ? `Timeline: ${sysData.events.slice(0, 6).map((e) => e.title || "Event").join(", ")}`
      : "Campaign Timeline";

  if (existing && existing.id) {
    await updateEntity(existing.id, {
      title: "Campaign Timeline",
      content: summary,
      systemData: sysData
    });
  } else {
    await createEntity({
      type: "timeline-events",
      title: "Campaign Timeline",
      content: summary,
      systemData: sysData
    });
  }
}

export async function saveTimelineEventRecord(state, eventPayload, existingId = null) {
  let savedRecord = null;
  await upsertTimelineDoc(state, (d) => {
    const idx = existingId ? d.events.findIndex((e) => e.id === existingId) : -1;
    const base = idx >= 0 ? d.events[idx] : createBlankTimelineEvent();
    const merged = {
      ...base,
      title: String(eventPayload.title || "").trim(),
      eventCategory: eventPayload.eventCategory || "event",
      startDate: normalizeDatePart(eventPayload.startDate),
      endDate: normalizeDatePart(eventPayload.endDate),
      location: String(eventPayload.location ?? base.location ?? "").trim(),
      keyFigures: String(eventPayload.keyFigures ?? base.keyFigures ?? "").trim(),
      factionsInvolved: String(eventPayload.factionsInvolved ?? base.factionsInvolved ?? "").trim(),
      causes: String(eventPayload.causes ?? base.causes ?? "").trim(),
      summary: String(eventPayload.summary ?? base.summary ?? "").trim(),
      outcomes: String(eventPayload.outcomes ?? base.outcomes ?? "").trim(),
      secrets: String(eventPayload.secrets ?? base.secrets ?? "").trim(),
      notes: String(eventPayload.notes ?? base.notes ?? "").trim(),
      imageUrl: String(eventPayload.imageUrl ?? base.imageUrl ?? "").trim(),
      color: String(eventPayload.color ?? base.color ?? "").trim()
    };
    // Ensure end date defaults cleanly to start date if user left end date completely blank
    if (
      merged.startDate.year &&
      !merged.endDate.year &&
      !merged.endDate.month &&
      !merged.endDate.day
    ) {
      merged.endDate = { ...merged.startDate };
    }
    if (idx >= 0) {
      d.events[idx] = merged;
    } else {
      d.events.push(merged);
    }
    savedRecord = merged;
  });
  return savedRecord;
}

export async function deleteTimelineEventRecord(state, eventId) {
  await upsertTimelineDoc(state, (d) => {
    d.events = d.events.filter((e) => e.id !== eventId);
  });
}

async function updateQuestTimelineDates(state, questIndex, eventPayload) {
  const entities = state?.entities || appState.entities || [];
  const plotDoc = entities.find((e) => e.type === "plot-adventures");
  if (!plotDoc || !plotDoc.id) return;
  const sysData = JSON.parse(JSON.stringify(plotDoc.systemData || {}));
  if (!Array.isArray(sysData.adventures) || !sysData.adventures[questIndex]) return;

  const adv = sysData.adventures[questIndex];
  const merged = { ...adv, ...eventPayload };
  merged.title = String(eventPayload.title || adv.title || "").trim();
  merged.eventCategory = eventPayload.eventCategory || adv.eventCategory || "milestone";
  merged.startDate = normalizeDatePart(eventPayload.startDate);
  merged.endDate = normalizeDatePart(eventPayload.endDate);
  if (
    merged.startDate.year &&
    !merged.endDate.year &&
    !merged.endDate.month &&
    !merged.endDate.day
  ) {
    merged.endDate = { ...merged.startDate };
  }
  if (eventPayload.location !== undefined && eventPayload.startLocation === undefined) {
    merged.startLocation = eventPayload.location;
  }
  if (eventPayload.keyFigures !== undefined && eventPayload.keyNpcs === undefined) {
    merged.keyNpcs = eventPayload.keyFigures;
  }
  if (eventPayload.imageUrl !== undefined && eventPayload.battleMapUrl === undefined) {
    merged.battleMapUrl = eventPayload.imageUrl;
  }
  sysData.adventures[questIndex] = merged;

  await updateEntity(plotDoc.id, { systemData: sysData });
}

// ============================================================================
// 3. ADD / EDIT EVENT & AGE MODAL
// ============================================================================

const ACCENT_SWATCHES = [
  { hex: "", label: "Category Default" },
  { hex: "#f59e0b", label: "Amber Gold" },
  { hex: "#a855f7", label: "Royal Purple" },
  { hex: "#f43f5e", label: "Crimson" },
  { hex: "#38bdf8", label: "Sky Blue" },
  { hex: "#10b981", label: "Emerald" },
  { hex: "#6366f1", label: "Indigo" },
  { hex: "#ec4899", label: "Rose" }
];

export function openTimelineEventModal(state, existingEntry = null, options = {}) {
  let modal = document.getElementById("realmforge-timeline-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-timeline-modal";
    document.body.appendChild(modal);
  }
  modal.className =
    "fixed inset-0 z-[55] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";

  const isEdit = Boolean(existingEntry && !options.isNewPrefill);
  const isQuestSource = isEdit && existingEntry?.source === "quest";
  const initialCategory =
    existingEntry?.eventCategory || options.defaultCategory || "event";
  const draft = existingEntry
    ? {
        id: existingEntry.id,
        title: existingEntry.title || "",
        eventCategory: initialCategory,
        startDate: normalizeDatePart(existingEntry.startDate),
        endDate: normalizeDatePart(existingEntry.endDate),
        location: existingEntry.location || "",
        keyFigures: existingEntry.keyFigures || "",
        summary: existingEntry.summary || "",
        notes: existingEntry.notes || "",
        imageUrl: existingEntry.imageUrl || "",
        color: existingEntry.color || ""
      }
    : createBlankTimelineEvent({ eventCategory: initialCategory });

  modal.setAttribute("data-tl-modal-event-id", isEdit ? String(draft.id || "") : "");
  modal.setAttribute("data-tl-modal-event-title", String(draft.title || ""));

  const isAgeMode = draft.eventCategory === "age";

  modal.innerHTML = `
    <div class="rpg-panel-ornate rounded-2xl max-w-2xl w-full p-4 sm:p-6 max-h-[90vh] flex flex-col">
      <!-- Pinned Header -->
      <div class="shrink-0">
        <div class="flex items-center justify-between gap-3 mb-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="rpg-slot-small w-9 h-9 p-1.5 shrink-0">
              <i data-lucide="${isAgeMode ? "hourglass" : "calendar-clock"}" class="w-5 h-5 text-amber-300"></i>
            </div>
            <div class="min-w-0">
              <h2 class="font-rpg-display text-base sm:text-lg font-bold text-amber-100 truncate">
                ${isEdit ? `Edit ${isQuestSource ? "Quest Timeline Dates" : isAgeMode ? "Age" : "Timeline Event"}` : isAgeMode ? "Add New Age / Era" : "Add Event Codex Entry"}
              </h2>
              <p class="text-[11px] text-slate-400 truncate">
                Plots automatically on your timeline by Year → Month # → Day and links in your Campaign Codex.
              </p>
            </div>
          </div>
          <button type="button" id="close-tl-modal-btn" class="rpg-icon-btn w-7 h-7 shrink-0" title="Close">
            <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                 data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                 alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
          </button>
        </div>
        <div class="rpg-divider my-3"></div>
      </div>

      <!-- Scrollable Form -->
      <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 space-y-4">
        <div>
          <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-1">
            Event / Age Title *
          </label>
          <input type="text" id="tl-modal-title" value="${escapeHtml(draft.title)}"
            placeholder="${isAgeMode ? "e.g., The Age of Falling Stars, First Era" : "e.g., The Siege of Oakhaven, Signing of the Concord"}"
            class="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm font-bold text-white focus:outline-none focus:border-amber-500" />
        </div>

        ${renderEventDateFormHtml({
          prefix: "tlmodal",
          eventCategory: draft.eventCategory,
          startDate: draft.startDate,
          endDate: draft.endDate,
          compact: false,
          showCategory: true
        })}

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Location / Realm (Optional)</label>
            <input type="text" id="tl-modal-location" value="${escapeHtml(draft.location)}"
              placeholder="e.g., Waterdeep, The Ashen Reach"
              class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Key Figures &amp; Factions (Optional)</label>
            <input type="text" id="tl-modal-figures" value="${escapeHtml(draft.keyFigures)}"
              placeholder="e.g., Queen Stira, The Obsidian Syndicate"
              class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
          </div>
        </div>

        ${
          !isQuestSource
            ? `
              <div>
                <label class="block text-xs font-semibold text-slate-300 mb-1">Summary / Historical Record</label>
                <textarea id="tl-modal-summary" rows="3"
                  placeholder="What happened, what triggered it, and how did it reshape the world?"
                  class="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-amber-500">${escapeHtml(draft.summary)}</textarea>
              </div>
            `
            : ""
        }

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
          <div>
            <label class="block text-xs font-semibold text-slate-300 mb-1">Artwork / Illustration URL (Optional)</label>
            <input type="url" id="tl-modal-image" value="${escapeHtml(draft.imageUrl)}"
              placeholder="https://..."
              class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
          </div>
          ${
            !isQuestSource
              ? `
                <div>
                  <label class="block text-xs font-semibold text-slate-300 mb-1">Timeline Accent Color</label>
                  <div class="flex items-center gap-1.5 flex-wrap pt-0.5" id="tl-modal-color-row">
                    ${ACCENT_SWATCHES.map((sw) => {
                      const active = (draft.color || "") === sw.hex;
                      return `
                        <button type="button" data-tl-color="${sw.hex}" title="${sw.label}"
                          class="tl-color-swatch w-6 h-6 rounded-full border-2 transition flex items-center justify-center ${
                            active ? "border-white scale-110 ring-2 ring-amber-400/70" : "border-slate-700 hover:border-slate-400"
                          }"
                          style="background:${sw.hex || "linear-gradient(135deg,#f59e0b,#a855f7)"};">
                          ${sw.hex === "" ? `<span class="text-[9px] font-bold text-white drop-shadow">A</span>` : ""}
                        </button>
                      `;
                    }).join("")}
                  </div>
                </div>
              `
              : ""
          }
        </div>

        <div class="pt-2 border-t border-slate-800/80">
          <label class="block text-xs font-semibold text-slate-300 mb-1">Notes:</label>
          <textarea id="tl-modal-notes" rows="3"
            placeholder="Secret GM lore, hidden causes, or session hooks tied to this date..."
            class="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-amber-500">${escapeHtml(draft.notes)}</textarea>
        </div>

        <div id="tl-modal-error" class="hidden p-2.5 rounded-lg bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200"></div>
      </div>

      <!-- Pinned Footer -->
      <div class="shrink-0">
        <div class="rpg-divider my-3"></div>
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2">
            ${
              isEdit && !isQuestSource
                ? `<button type="button" id="tl-modal-delete-btn"
                    class="px-3 py-2 rounded-lg text-xs font-semibold bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/45 text-rose-200 transition">
                    Delete Event
                  </button>`
                : ""
            }
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="tl-modal-cancel-btn" class="rpg-btn-secondary px-4 py-2 text-xs font-medium rounded-lg">
              Cancel
            </button>
            ${
              isEdit
                ? `<button type="button" id="tl-modal-bookmark-btn"
                    class="rpg-btn-secondary px-3 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5" title="Drop a Bookmark / To-Do on this entry">
                    <i data-lucide="bookmark-plus" class="w-3.5 h-3.5 text-amber-300"></i>
                    <span>Bookmark</span>
                  </button>`
                : ""
            }
            <button type="button" id="tl-modal-save-btn" class="rpg-btn-primary px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5">
              <i data-lucide="save" class="w-4 h-4"></i>
              <span>${isEdit ? "Save Changes" : "Save &amp; Plot on Timeline"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  modal.classList.remove("hidden");
  if (window.lucide) window.lucide.createIcons();
  applyThemeToImages(modal);
  wireCopyStartDateButtons(modal);

  let chosenColor = draft.color || "";
  modal.querySelectorAll(".tl-color-swatch").forEach((btn) => {
    btn.addEventListener("click", () => {
      chosenColor = btn.getAttribute("data-tl-color") || "";
      modal.querySelectorAll(".tl-color-swatch").forEach((b) => {
        const isMe = (b.getAttribute("data-tl-color") || "") === chosenColor;
        b.classList.toggle("border-white", isMe);
        b.classList.toggle("scale-110", isMe);
        b.classList.toggle("ring-2", isMe);
        b.classList.toggle("ring-amber-400/70", isMe);
        b.classList.toggle("border-slate-700", !isMe);
      });
    });
  });

  const closeModal = () => modal.classList.add("hidden");
  modal.querySelector("#close-tl-modal-btn")?.addEventListener("click", closeModal);
  modal.querySelector("#tl-modal-cancel-btn")?.addEventListener("click", closeModal);
  modal.onclick = (e) => {
    if (e.target === modal) closeModal();
  };

  modal.querySelector("#tl-modal-bookmark-btn")?.addEventListener("click", () => {
    const liveTitle = modal.querySelector("#tl-modal-title")?.value.trim() || draft.title || "Timeline Entry";
    const liveCat = modal.querySelector("#tlmodal-event-category")?.value || draft.eventCategory;
    openCreateEntityBookmarkModal({
      title: `${liveCat === "age" ? "Age: " : ""}${liveTitle}`,
      chapterId: "plot-adventures",
      chapterLabel: "Premise & Story Arcs",
      sectionId: "timeline",
      sectionLabel: "Interactive Timeline",
      subItemName: liveTitle,
      fieldLabel: liveCat === "age" ? "Age / Era Codex Entry" : "Timeline Event Codex Entry",
      snippet: existingEntry?.chronology?.dateRangeLabel || draft.summary || "",
      codexId: existingEntry?.codexId || (draft.id ? `timeline-${draft.id}` : ""),
      codexName: liveTitle,
      timelineEventId: existingEntry?.id || draft.id || ""
    });
  });

  modal.querySelector("#tl-modal-delete-btn")?.addEventListener("click", async () => {
    if (!existingEntry?.id) return;
    if (!confirm(`Delete "${existingEntry.title}" from the timeline and Codex?`)) return;
    await deleteTimelineEventRecord(state, existingEntry.id);
    closeModal();
    if (typeof options.onSaved === "function") options.onSaved(null);
  });

  modal.querySelector("#tl-modal-save-btn")?.addEventListener("click", async () => {
    const errEl = modal.querySelector("#tl-modal-error");
    const saveBtn = modal.querySelector("#tl-modal-save-btn");
    const title = modal.querySelector("#tl-modal-title")?.value.trim() || "";
    const eventCategory = modal.querySelector("#tlmodal-event-category")?.value || "event";
    const startDate = {
      month: modal.querySelector("#tlmodal-start-month")?.value.trim() || "",
      day: modal.querySelector("#tlmodal-start-day")?.value.trim() || "",
      year: modal.querySelector("#tlmodal-start-year")?.value.trim() || ""
    };
    const endDate = {
      month: modal.querySelector("#tlmodal-end-month")?.value.trim() || "",
      day: modal.querySelector("#tlmodal-end-day")?.value.trim() || "",
      year: modal.querySelector("#tlmodal-end-year")?.value.trim() || ""
    };
    const location = modal.querySelector("#tl-modal-location")?.value.trim() || "";
    const keyFigures = modal.querySelector("#tl-modal-figures")?.value.trim() || "";
    const summary = modal.querySelector("#tl-modal-summary")?.value.trim() || "";
    const imageUrl = modal.querySelector("#tl-modal-image")?.value.trim() || "";
    const notes = modal.querySelector("#tl-modal-notes")?.value.trim() || "";

    if (!title) {
      if (errEl) {
        errEl.textContent = "Please enter an Event or Age title.";
        errEl.classList.remove("hidden");
      }
      modal.querySelector("#tl-modal-title")?.focus();
      return;
    }

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";
    }

    try {
      const payload = {
        title,
        eventCategory,
        startDate,
        endDate,
        location,
        keyFigures,
        summary,
        imageUrl,
        notes,
        color: chosenColor
      };

      let resultRecord = null;
      if (isQuestSource) {
        await updateQuestTimelineDates(state, existingEntry.sourceIndex, payload);
        resultRecord = { id: existingEntry.id, ...payload };
      } else {
        resultRecord = await saveTimelineEventRecord(state, payload, isEdit ? existingEntry?.id : null);
      }

      closeModal();
      // Reset viewport bounds on new event if needed so it's immediately visible
      if (resultRecord?.id) {
        viewState.highlightedId = resultRecord.id;
      }
      if (typeof options.onSaved === "function") {
        options.onSaved(resultRecord);
      }
    } catch (err) {
      console.error("Failed to save timeline event:", err);
      if (errEl) {
        errEl.textContent = "Failed to save event. Please try again.";
        errEl.classList.remove("hidden");
      }
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save & Plot on Timeline";
      }
    }
  });

  setTimeout(() => modal.querySelector("#tl-modal-title")?.focus(), 40);
}

// ============================================================================
// 4. AXIS TICK GENERATOR & LAYOUT PACKING
// ============================================================================

function pickNiceStep(rawStep) {
  const candidates = [
    1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 25000, 50000
  ];
  for (const c of candidates) {
    if (c >= rawStep) return c;
  }
  return Math.pow(10, Math.ceil(Math.log10(Math.max(1, rawStep))));
}

function buildChronologicalTicks(viewStart, viewEnd, viewportWidth, scale) {
  const span = Math.max(1e-6, viewEnd - viewStart);
  const targetCount = Math.max(4, Math.min(12, Math.floor(viewportWidth / 125)));
  const ticks = [];

  // Mode 1: Year-level ticks (span >= 2 years)
  if (span >= 2) {
    const step = pickNiceStep(span / targetCount);
    const firstYear = Math.ceil(viewStart / step) * step;
    for (let y = firstYear; y <= viewEnd + 1e-6 && ticks.length < 40; y += step) {
      ticks.push({
        val: y,
        label: `Yr ${Math.round(y)}`,
        subLabel: "",
        major: true
      });
    }
    return ticks;
  }

  // Mode 2: Month-level ticks (span >= 0.16 years)
  const monthStepFrac = 1 / scale.monthSpan;
  if (span >= monthStepFrac * 2.2) {
    const startYear = Math.floor(viewStart) - 1;
    const endYear = Math.ceil(viewEnd) + 1;
    const totalMonthsVisible = span * scale.monthSpan;
    const monthStride = Math.max(1, Math.ceil(totalMonthsVisible / targetCount));

    for (let y = startYear; y <= endYear && ticks.length < 50; y++) {
      for (let m = scale.minMonth; m <= scale.maxMonth; m += monthStride) {
        const val = y + (m - scale.minMonth) / scale.monthSpan;
        if (val < viewStart - 1e-6 || val > viewEnd + 1e-6) continue;
        const mLabel = scale.monthLabels.get(m) || `Month ${m}`;
        ticks.push({
          val,
          label: mLabel,
          subLabel: `Yr ${y}`,
          major: m === scale.minMonth
        });
      }
    }
    return ticks;
  }

  // Mode 3: Day-level ticks (zoomed right down to days!)
  const totalDaysVisible = span * scale.monthSpan * scale.daySpan;
  const dayStride = Math.max(1, Math.ceil(totalDaysVisible / targetCount));
  const startYear = Math.floor(viewStart) - 1;
  const endYear = Math.ceil(viewEnd) + 1;

  for (let y = startYear; y <= endYear && ticks.length < 60; y++) {
    for (let m = scale.minMonth; m <= scale.maxMonth; m++) {
      const mStart = y + (m - scale.minMonth) / scale.monthSpan;
      const mEnd = y + (m - scale.minMonth + 1) / scale.monthSpan;
      if (mEnd < viewStart || mStart > viewEnd) continue;
      const mLabel = scale.monthLabels.get(m) || `M${m}`;
      for (let d = scale.minDay; d <= scale.maxDay; d += dayStride) {
        const val =
          y + (m - scale.minMonth + (d - scale.minDay) / scale.daySpan) / scale.monthSpan;
        if (val < viewStart - 1e-6 || val > viewEnd + 1e-6) continue;
        ticks.push({
          val,
          label: `${mLabel} • D${d}`,
          subLabel: `Yr ${y}`,
          major: d === scale.minDay
        });
      }
    }
  }
  return ticks;
}

/**
 * Packs items with [startPx, endPx] intervals into non-overlapping horizontal lanes.
 */
function packHorizontalLanes(items, gapPx = 12) {
  const laneEnds = [];
  const placed = [];

  const sorted = [...items].sort((a, b) => a.leftPx - b.leftPx || a.rightPx - b.rightPx);
  for (const item of sorted) {
    let assignedLane = -1;
    for (let i = 0; i < laneEnds.length; i++) {
      if (item.leftPx >= laneEnds[i] + gapPx) {
        assignedLane = i;
        break;
      }
    }
    if (assignedLane === -1) {
      assignedLane = laneEnds.length;
      laneEnds.push(-Infinity);
    }
    laneEnds[assignedLane] = Math.max(laneEnds[assignedLane], item.rightPx);
    placed.push({ ...item, lane: assignedLane });
  }

  return { placed, laneCount: Math.max(1, laneEnds.length) };
}

// ============================================================================
// 5. MAIN WORKSPACE RENDERER
// ============================================================================

export function renderTimelineChapter(paneContainer, state) {
  const campId = state?.activeCampaignId || "default";
  const { entries: allEntries, scale } = getAllTimelineEntries(state?.entities || []);

  // Reset viewport bounds when switching campaigns
  if (viewState.campaignId !== campId) {
    viewState.campaignId = campId;
    viewState.viewStart = null;
    viewState.viewEnd = null;
    viewState.highlightedId = null;
    viewState.selectedEventId = null;
  }

  // Filter entries for display (while keeping allEntries intact for Age counts)
  const query = viewState.searchQuery.trim().toLowerCase();
  const visibleEntries = allEntries.filter((ev) => {
    if (viewState.filterCategory === "age" && !ev.isAge) return false;
    if (
      viewState.filterCategory !== "all" &&
      viewState.filterCategory !== "age" &&
      ev.eventCategory !== viewState.filterCategory
    ) {
      return false;
    }
    if (query) {
      const hay = `${ev.title} ${ev.location} ${ev.keyFigures} ${ev.factionsInvolved || ""} ${ev.causes || ""} ${ev.summary} ${ev.outcomes || ""} ${ev.notes} ${ev.chronology.dateRangeLabel}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const datedEntries = visibleEntries.filter((e) => e.chronology.isDated);
  const undatedEntries = visibleEntries.filter((e) => !e.chronology.isDated);
  const allDatedEntries = allEntries.filter((e) => e.chronology.isDated);
  const agesList = datedEntries.filter((e) => e.isAge);
  const eventsList = datedEntries.filter((e) => !e.isAge);

  const bounds = computeTimelineBounds(allDatedEntries);

  // Build coordinate mapping (Chronological Scale vs Even Spacing)
  const evenIndexMap = new Map();
  let evenIndexCounter = 0;
  allDatedEntries.forEach((ev) => {
    if (!ev.isAge) {
      evenIndexMap.set(ev.id, evenIndexCounter++);
    }
  });
  const totalEvenSlots = Math.max(1, evenIndexCounter - 1);

  const getCoordSpan = (ev) => {
    if (viewState.spacingMode === "even" && evenIndexCounter > 1) {
      if (!ev.isAge) {
        const idx = evenIndexMap.get(ev.id) ?? 0;
        return { s: idx, e: idx };
      }
      // For an Age in Even mode, span across the first & last events inside it (or fallback to proportional)
      const childEvents = getEventsInAge(ev, allDatedEntries);
      if (childEvents.length > 0) {
        const firstIdx = evenIndexMap.get(childEvents[0].id) ?? 0;
        const lastIdx = evenIndexMap.get(childEvents[childEvents.length - 1].id) ?? firstIdx;
        return { s: Math.max(0, firstIdx - 0.35), e: Math.min(totalEvenSlots, lastIdx + 0.35) };
      }
      const normS = bounds.span > 0 ? ((ev.chronology.startVal - bounds.minVal) / bounds.span) * totalEvenSlots : 0;
      const normE = bounds.span > 0 ? ((ev.chronology.endVal - bounds.minVal) / bounds.span) * totalEvenSlots : normS;
      return { s: normS, e: Math.max(normS + 0.25, normE) };
    }
    return { s: ev.chronology.startVal, e: ev.chronology.endVal };
  };

  const getDomainBounds = () => {
    if (!bounds.hasDated) return { min: 0, max: 10, span: 10 };
    if (viewState.spacingMode === "even" && evenIndexCounter > 1) {
      const pad = Math.max(0.6, totalEvenSlots * 0.08);
      return { min: -pad, max: totalEvenSlots + pad, span: totalEvenSlots + pad * 2 };
    }
    if (bounds.isSinglePoint) {
      return { min: bounds.minVal - 0.6, max: bounds.maxVal + 0.6, span: 1.2 };
    }
    const pad = Math.max(bounds.span * 0.08, 1 / (scale.monthSpan * 2));
    return {
      min: bounds.minVal - pad,
      max: bounds.maxVal + pad,
      span: bounds.span + pad * 2
    };
  };

  const domain = getDomainBounds();

  const fitAllBounds = () => {
    viewState.viewStart = domain.min;
    viewState.viewEnd = domain.max;
  };

  if (
    viewState.viewStart === null ||
    viewState.viewEnd === null ||
    !Number.isFinite(viewState.viewStart) ||
    !Number.isFinite(viewState.viewEnd) ||
    viewState.viewEnd <= viewState.viewStart
  ) {
    fitAllBounds();
  }

  // Handle pending deep-link target from Codex Dossier or Bookmarks ("View on Timeline")
  if (pendingTimelineTarget) {
    const target = allEntries.find(
      (e) =>
        (pendingTimelineTarget.eventId && e.id === pendingTimelineTarget.eventId) ||
        (pendingTimelineTarget.codexId && e.codexId === pendingTimelineTarget.codexId)
    );
    pendingTimelineTarget = null;
    if (target) {
      viewState.highlightedId = target.id;
      viewState.selectedEventId = target.id;
      if (target.chronology?.isDated) {
        const { s, e } = getCoordSpan(target);
        const itemSpan = Math.max(e - s, domain.span * 0.14);
        const center = (s + e) / 2;
        viewState.viewStart = center - itemSpan * 0.85;
        viewState.viewEnd = center + itemSpan * 0.85;
      }
    }
  }

  // Resolve active entry for the inline Events & Ages Workbook sheet
  let selectedEntry =
    allEntries.find((e) => e.id === viewState.selectedEventId) ||
    visibleEntries[0] ||
    allEntries[0] ||
    null;
  viewState.selectedEventId = selectedEntry ? selectedEntry.id : null;

  let selectedRawRecord = selectedEntry || null;
  if (selectedEntry?.source === "quest") {
    const plotDoc = (state?.entities || appState.entities || []).find((e) => e.type === "plot-adventures");
    const rawAdv = plotDoc?.systemData?.adventures?.[selectedEntry.sourceIndex];
    if (rawAdv) selectedRawRecord = rawAdv;
  }
  const selectedChildEvents = selectedEntry?.isAge ? getEventsInAge(selectedEntry, allEntries) : [];
  const selectedParentAges =
    selectedEntry && !selectedEntry.isAge ? getAgesForEvent(selectedEntry, allEntries) : [];

  const totalAges = allEntries.filter((e) => e.isAge).length;
  const totalNonAges = allEntries.length - totalAges;

  paneContainer.innerHTML = `
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-800">
      <div class="flex items-start gap-3">
        <div class="w-10 h-10 rounded-xl bg-amber-600/20 border border-amber-500/35 flex items-center justify-center shrink-0 mt-0.5">
          <i data-lucide="calendar-clock" class="w-5 h-5 text-amber-400"></i>
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h1 class="text-xl font-bold text-white">Interactive Timeline</h1>
            <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-950/80 text-amber-200 border border-amber-700/50">
              GM Tools • ${totalAges} Age${totalAges === 1 ? "" : "s"} &amp; ${totalNonAges} Event${totalNonAges === 1 ? "" : "s"}
            </span>
          </div>
          <p class="text-slate-400 text-xs sm:text-sm mt-1">
            Plot historical Ages, campaign events, and dated quests using any custom calendar (Year → Month # → Day). Drag to pan, scroll to zoom.
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2 flex-wrap shrink-0">
        <button type="button" id="tl-add-age-btn"
          class="inline-flex items-center gap-1.5 bg-purple-700/80 hover:bg-purple-600 text-white px-3 py-2 rounded-lg text-xs font-semibold transition border border-purple-400/40 shadow">
          <i data-lucide="hourglass" class="w-3.5 h-3.5"></i>
          <span>+ Add Age</span>
        </button>
        <button type="button" id="tl-add-event-btn"
          class="inline-flex items-center gap-1.5 bg-amber-600 hover:bg-amber-500 text-slate-950 px-3.5 py-2 rounded-lg text-xs font-bold transition shadow">
          <i data-lucide="plus" class="w-4 h-4"></i>
          <span>+ Add Event</span>
        </button>
      </div>
    </div>

    <!-- Filter & Search Row -->
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 mb-3">
      <div class="flex items-center gap-1.5 flex-wrap">
        ${[
          { id: "all", label: "All" },
          ...TIMELINE_EVENT_CATEGORIES.map((c) => ({ id: c.id, label: c.shortLabel }))
        ]
          .map((f) => {
            const active = viewState.filterCategory === f.id;
            return `
              <button type="button" data-tl-filter="${f.id}"
                class="tl-filter-btn px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                  active
                    ? "bg-amber-500/25 border-amber-400 text-amber-100"
                    : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700"
                }">
                ${escapeHtml(f.label)}
              </button>
            `;
          })
          .join("")}
      </div>

      <div class="flex items-center gap-2 flex-wrap">
        <div class="relative flex-1 sm:flex-initial">
          <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
          <input type="text" id="tl-search-input" value="${escapeHtml(viewState.searchQuery)}"
            placeholder="Filter timeline..."
            class="w-full sm:w-44 pl-8 pr-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
        </div>
        ${
          allDatedEntries.length > 0
            ? `
              <select id="tl-jump-select"
                class="px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-amber-500 max-w-[200px]">
                <option value="">Jump to Age / Event...</option>
                ${allDatedEntries
                  .map(
                    (ev) =>
                      `<option value="${escapeHtml(ev.id)}">${ev.isAge ? "⏳ [Age] " : "• "}${escapeHtml(ev.title)} (${escapeHtml(ev.chronology.dateRangeLabel)})</option>`
                  )
                  .join("")}
              </select>
            `
            : ""
        }
      </div>
    </div>

    <!-- Interactive Horizontal Timeline Panel -->
    <div id="rf-timeline-shell" class="rf-timeline-shell bg-slate-950/75 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
      <!-- Canvas Toolbar -->
      <div class="px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 flex-wrap text-xs">
          ${
            bounds.hasDated
              ? `
                <span class="text-[11px] text-slate-400">
                  Span: <strong class="text-amber-200">${escapeHtml(bounds.oldestEntry?.chronology?.dateRangeLabel?.split("→")[0]?.trim() || "")}</strong>
                  <span class="mx-1 text-slate-500">→</span>
                  <strong class="text-amber-200">${escapeHtml(bounds.newestEntry?.chronology?.dateRangeLabel?.split("→").pop()?.trim() || "")}</strong>
                </span>
              `
              : `<span class="text-[11px] text-slate-400">Add your first dated Event or Age to begin plotting your chronicle.</span>`
          }
        </div>

        <div class="flex items-center gap-1.5 flex-wrap">
          <div class="inline-flex rounded-lg border border-slate-800 bg-slate-950/80 p-0.5 text-[11px]">
            <button type="button" id="tl-mode-chrono"
              class="px-2 py-1 rounded-md font-semibold transition ${
                viewState.spacingMode === "chronological"
                  ? "bg-amber-500/25 text-amber-200"
                  : "text-slate-400 hover:text-slate-200"
              }" title="Plot by exact Year / Month / Day distance">
              Chronological
            </button>
            <button type="button" id="tl-mode-even"
              class="px-2 py-1 rounded-md font-semibold transition ${
                viewState.spacingMode === "even"
                  ? "bg-amber-500/25 text-amber-200"
                  : "text-slate-400 hover:text-slate-200"
              }" title="Space events evenly in chronological order">
              Even Spacing
            </button>
          </div>

          <div class="inline-flex items-center rounded-lg border border-slate-800 bg-slate-950/80 overflow-hidden">
            <button type="button" id="tl-zoom-out-btn" title="Zoom Out"
              class="px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 transition">−</button>
            <span id="tl-zoom-readout" class="px-2 text-[11px] font-mono text-amber-300 border-x border-slate-800 min-w-[52px] text-center">100%</span>
            <button type="button" id="tl-zoom-in-btn" title="Zoom In"
              class="px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 transition">+</button>
          </div>

          <button type="button" id="tl-fit-all-btn" title="Fit entire timeline (oldest to newest event)"
            class="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-[11px] font-semibold text-slate-200 transition inline-flex items-center gap-1">
            <i data-lucide="maximize-2" class="w-3.5 h-3.5 text-amber-300"></i>
            <span>Fit All</span>
          </button>
        </div>
      </div>

      ${
        !bounds.hasDated
          ? `
            <div class="p-10 text-center space-y-4">
              <div class="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
                <i data-lucide="calendar-clock" class="w-7 h-7 text-amber-400"></i>
              </div>
              <div class="max-w-md mx-auto space-y-1.5">
                <h3 class="text-base font-bold text-white">Your World's Timeline Awaits</h3>
                <p class="text-xs text-slate-400 leading-relaxed">
                  Add an <strong>Age</strong> (like <em>Age of Dragons</em>, Year 1 to Year 500) or an <strong>Event</strong> with a custom calendar Month (e.g. <code>1 Alturiak</code>), Day, and Year. Everything saves straight to your Campaign Codex and plots automatically from oldest to newest.
                </p>
              </div>
              <div class="flex items-center justify-center gap-2.5 flex-wrap pt-1">
                <button type="button" id="tl-empty-add-age" class="px-4 py-2 rounded-lg bg-purple-700/80 hover:bg-purple-600 text-white text-xs font-semibold border border-purple-400/40 transition">
                  + Create First Age
                </button>
                <button type="button" id="tl-empty-add-event" class="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 text-xs font-bold transition">
                  + Create First Event
                </button>
              </div>
            </div>
          `
          : `
            <!-- Pan & Zoom Horizontal Viewport -->
            <div id="tl-viewport"
              class="rf-timeline-viewport relative w-full select-none overflow-hidden cursor-grab active:cursor-grabbing"
              style="min-height: 410px; touch-action: none;">
              <div id="tl-grid-layer" class="absolute inset-0 pointer-events-none"></div>
              <div id="tl-ages-band" class="relative z-10 border-b border-slate-800/70 bg-slate-900/35"></div>
              <div id="tl-axis-band" class="relative z-20 h-11 border-b border-slate-700/80 bg-slate-900/75"></div>
              <div id="tl-events-band" class="relative z-10 overflow-y-auto" style="min-height: 290px; max-height: 440px;"></div>
            </div>

            <!-- Interactive Minimap Scrubber -->
            <div class="px-3.5 py-2 bg-slate-900/90 border-t border-slate-800 flex items-center gap-3">
              <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0 hidden sm:inline">Overview</span>
              <div id="tl-minimap" class="relative flex-1 h-7 rounded-lg bg-slate-950 border border-slate-800 overflow-hidden cursor-pointer select-none"></div>
              <span class="text-[10px] text-slate-500 shrink-0 hidden md:inline">Drag canvas to pan • Scroll to zoom</span>
            </div>
          `
      }
    </div>

    <!-- Full Inline Events & Ages Workbook Sheet (Inside #chapter-main-pane for native Bookmarks & Codex tools) -->
    ${
      allEntries.length > 0
        ? `
          <div id="tl-inline-workbook" class="mt-6 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <i data-lucide="book-open" class="w-4 h-4 text-amber-400"></i>
                  <span>Events &amp; Ages Sheet</span>
                </span>
                <span class="text-[11px] text-slate-400">
                  Full inline editor • Click any field to drop a Bookmark or highlight text to link in Codex
                </span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" id="tl-inline-new-age-btn"
                  class="px-2.5 py-1 rounded-lg bg-purple-900/60 hover:bg-purple-800/80 border border-purple-500/45 text-[11px] font-semibold text-purple-100 transition">
                  + New Age
                </button>
                <button type="button" id="tl-inline-new-event-btn"
                  class="px-2.5 py-1 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/45 text-[11px] font-semibold text-amber-200 transition">
                  + New Event
                </button>
              </div>
            </div>

            <!-- Entry Selector Pills (compatible with ui-bookmarks.js auto-restoration) -->
            <div class="flex items-center gap-1.5 flex-wrap">
              ${allEntries
                .map((ev) => {
                  const isSel = selectedEntry && selectedEntry.id === ev.id;
                  const accent = ev.color || ev.catMeta.accentHex;
                  return `
                    <button type="button" data-tl-select-id="${escapeHtml(ev.id)}"
                      class="select-tl-event-btn px-3 py-1.5 rounded-lg text-xs font-semibold border transition inline-flex items-center gap-1.5 max-w-[260px] ${
                        isSel
                          ? "bg-indigo-600 text-white border-indigo-400 shadow"
                          : "bg-slate-950/75 text-slate-300 border-slate-800 hover:border-amber-500/50 hover:text-white"
                      }">
                      <span class="w-2 h-2 rounded-full shrink-0" style="background:${escapeHtml(accent)};"></span>
                      <span class="truncate">${ev.isAge ? "⏳ " : ""}${escapeHtml(ev.title)}</span>
                    </button>
                  `;
                })
                .join("")}
            </div>

            ${
              selectedEntry
                ? (() => {
                    const selAccent = selectedEntry.color || selectedEntry.catMeta.accentHex;
                    const selKind = selectedEntry.source === "quest" ? "quest" : "timeline";
                    const selIsBookmarked = getCampaignBookmarks(state?.entities || appState.entities || []).some(
                      (b) => !b.completed && (b.timelineEventId === selectedEntry.id || b.codexId === selectedEntry.codexId)
                    );
                    return `
                      <div id="tl-inline-workbook-card"
                        class="p-4 sm:p-5 rounded-2xl bg-slate-900/75 border border-slate-800 shadow-lg space-y-4"
                        style="border-top: 3px solid ${escapeHtml(selAccent)};">
                        <!-- Sheet Header Bar -->
                        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
                          <div class="flex items-center gap-3 min-w-0">
                            ${
                              selectedEntry.imageUrl
                                ? `<img src="${escapeHtml(selectedEntry.imageUrl)}" alt="${escapeHtml(selectedEntry.title)}" referrerpolicy="no-referrer"
                                    class="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0"
                                    onerror="this.classList.add('hidden')" />`
                                : `<div class="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">
                                    <i data-lucide="${selectedEntry.catMeta.icon}" class="w-5 h-5" style="color:${escapeHtml(selAccent)};"></i>
                                  </div>`
                            }
                            <div class="min-w-0">
                              <div class="flex items-center gap-2 flex-wrap">
                                <h2 class="text-base sm:text-lg font-bold text-white truncate">${escapeHtml(selectedEntry.title)}</h2>
                                <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${selectedEntry.catMeta.badgeClass}">
                                  ${escapeHtml(selectedEntry.isAge ? "Age / Era" : selectedEntry.catMeta.label)}
                                </span>
                                ${
                                  selectedEntry.source === "quest"
                                    ? `<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-950/80 text-indigo-200 border border-indigo-500/40">Synced Quest</span>`
                                    : ""
                                }
                              </div>
                              <p class="text-xs text-amber-300/90 mt-0.5">
                                ${escapeHtml(selectedEntry.chronology.dateRangeLabel)}
                                ${selectedEntry.location ? ` • ${escapeHtml(selectedEntry.location)}` : ""}
                              </p>
                            </div>
                          </div>

                          <div class="flex items-center gap-1.5 flex-wrap shrink-0">
                            <button type="button" id="tl-inline-open-dossier-btn"
                              class="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-amber-200 transition inline-flex items-center gap-1">
                              <i data-lucide="book-marked" class="w-3.5 h-3.5"></i>
                              <span>Codex</span>
                            </button>
                            <button type="button" id="tl-inline-bookmark-btn"
                              title="Drop a Bookmark / To-Do on this ${selectedEntry.isAge ? "Age" : "Event"}"
                              class="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border ${
                                selIsBookmarked ? "border-amber-400/80 text-amber-200" : "border-slate-700 text-slate-200"
                              } text-xs font-semibold transition inline-flex items-center gap-1">
                              <i data-lucide="bookmark-plus" class="w-3.5 h-3.5 text-amber-300"></i>
                              <span>Bookmark</span>
                            </button>
                            ${
                              selectedEntry.source === "timeline"
                                ? `<button type="button" id="tl-inline-delete-btn"
                                    class="px-2.5 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/45 text-xs font-semibold text-rose-200 transition">
                                    Delete
                                  </button>`
                                : ""
                            }
                            <button type="button" id="tl-inline-save-btn"
                              class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition inline-flex items-center gap-1.5 shadow">
                              <i data-lucide="save" class="w-3.5 h-3.5"></i>
                              <span>Save Changes</span>
                            </button>
                          </div>
                        </div>

                        <div id="tl-inline-status" class="hidden p-2.5 rounded-lg text-xs"></div>

                        <!-- Core Title & Image URL -->
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-1">
                              ${selectedEntry.isAge ? "Age / Era Name *" : selectedEntry.source === "quest" ? "Quest Title *" : "Event Title *"}
                            </label>
                            <input type="text" id="tlinline-title" data-tl-field="title" value="${escapeHtml(selectedEntry.title)}"
                              placeholder="${selectedEntry.isAge ? "e.g., Age of Dragons" : "e.g., The Siege of Oakhaven"}"
                              class="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm font-bold text-white focus:outline-none focus:border-amber-500" />
                          </div>
                          <div>
                            <label class="block text-xs font-semibold text-slate-300 mb-1">
                              Artwork / Illustration URL (Optional)
                            </label>
                            <input type="url" id="tlinline-image" data-tl-field="imageUrl" data-no-codex="true" value="${escapeHtml(selectedEntry.imageUrl || "")}"
                              placeholder="https://..."
                              class="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
                          </div>
                        </div>

                        <!-- Events in This Age (when editing an Age) -->
                        ${
                          selectedEntry.isAge
                            ? `
                              <div class="p-3.5 rounded-xl bg-purple-950/25 border border-purple-500/35 space-y-2.5">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                  <span class="text-xs font-bold uppercase tracking-wider text-purple-200 flex items-center gap-1.5">
                                    <i data-lucide="hourglass" class="w-3.5 h-3.5 text-purple-300"></i>
                                    <span>Events Recorded in This Age (${selectedChildEvents.length})</span>
                                  </span>
                                  <button type="button" id="tl-inline-add-child-event-btn"
                                    class="px-2.5 py-1 rounded-lg bg-purple-700/75 hover:bg-purple-600 text-white text-[11px] font-semibold border border-purple-400/40 transition">
                                    + Add Event in This Age
                                  </button>
                                </div>
                                ${
                                  selectedChildEvents.length === 0
                                    ? `<p class="text-xs text-slate-400 italic">No events fall within ${escapeHtml(selectedEntry.chronology.dateRangeLabel)} yet. Add an event with a date inside this span and it will appear here automatically.</p>`
                                    : `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        ${selectedChildEvents
                                          .map(
                                            (child) => `
                                              <div class="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 hover:border-purple-400/50 transition flex items-center justify-between gap-2">
                                                <button type="button" data-tl-select-id="${escapeHtml(child.id)}"
                                                  class="text-left min-w-0 flex-1 group">
                                                  <div class="text-xs font-bold text-white group-hover:text-amber-300 truncate">${escapeHtml(child.title)}</div>
                                                  <div class="text-[10px] text-amber-300/85 truncate">${escapeHtml(child.chronology.dateRangeLabel)}</div>
                                                </button>
                                                <button type="button" data-tl-open-dossier="${escapeHtml(child.id)}"
                                                  class="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-amber-200 shrink-0">
                                                  Codex ↗
                                                </button>
                                              </div>
                                            `
                                          )
                                          .join("")}
                                      </div>`
                                }
                              </div>
                            `
                            : ""
                        }

                        <!-- Part of Age Pills (when editing a regular Event inside one or more Ages) -->
                        ${
                          !selectedEntry.isAge && selectedParentAges.length > 0
                            ? `
                              <div class="px-3.5 py-2.5 rounded-xl bg-purple-950/25 border border-purple-500/35 flex items-center gap-2 flex-wrap">
                                <span class="text-[11px] font-bold uppercase tracking-wider text-purple-300 flex items-center gap-1 shrink-0">
                                  <i data-lucide="hourglass" class="w-3.5 h-3.5"></i>
                                  <span>Part of Age:</span>
                                </span>
                                ${selectedParentAges
                                  .map(
                                    (age) => `
                                      <button type="button" data-tl-select-id="${escapeHtml(age.id)}"
                                        class="px-2.5 py-0.5 rounded-full bg-purple-900/60 hover:bg-purple-800/80 border border-purple-400/50 text-purple-100 text-[11px] font-semibold transition">
                                        ${escapeHtml(age.title)} (${escapeHtml(age.chronology.dateRangeLabel)})
                                      </button>
                                    `
                                  )
                                  .join("")}
                              </div>
                            `
                            : ""
                        }

                        <!-- Full 1:1 Category Fields (Timeline Event/Age OR Quest) -->
                        ${renderCategoryFieldsHtml(selKind, selectedRawRecord, { state, prefix: "tlinline" })}

                        <!-- Bottom Save Bar -->
                        <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                          <span class="text-[11px] text-slate-400">
                            Changes sync instantly to your Timeline canvas, Campaign Codex, and Living Tome.
                          </span>
                          <button type="button" id="tl-inline-save-bottom-btn"
                            class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition inline-flex items-center gap-1.5 shadow">
                            <i data-lucide="save" class="w-3.5 h-3.5"></i>
                            <span>Save Changes</span>
                          </button>
                        </div>
                      </div>
                    `;
                  })()
                : ""
            }
          </div>
        `
        : ""
    }

    <!-- Chronological Ledger (Below Workbook) -->
    <div class="mt-6 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <button type="button" id="tl-toggle-ledger-btn"
          class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300 hover:text-amber-200 transition">
          <i data-lucide="${viewState.showChronicleList ? "chevron-down" : "chevron-right"}" class="w-4 h-4"></i>
          <span>Chronological Chronicle Ledger (${visibleEntries.length})</span>
        </button>
        ${
          undatedEntries.length > 0
            ? `<span class="text-[11px] text-amber-300/80">${undatedEntries.length} undated entr${undatedEntries.length === 1 ? "y" : "ies"} (add a Year to plot)</span>`
            : ""
        }
      </div>

      ${
        viewState.showChronicleList && visibleEntries.length > 0
          ? `
            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              ${visibleEntries
                .map((ev) => {
                  const childCount = ev.isAge ? getEventsInAge(ev, allEntries).length : 0;
                  const accent = ev.color || ev.catMeta.accentHex;
                  return `
                    <div class="rf-timeline-ledger-card p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-amber-500/45 transition flex flex-col justify-between gap-2.5"
                      style="border-left: 3px solid ${escapeHtml(accent)};">
                      <div class="space-y-1.5">
                        <div class="flex items-start justify-between gap-2">
                          <div class="flex items-center gap-2 min-w-0">
                            ${
                              ev.imageUrl
                                ? `<img src="${escapeHtml(ev.imageUrl)}" alt="" referrerpolicy="no-referrer"
                                    class="w-7 h-7 rounded-md object-cover border border-slate-700 shrink-0"
                                    onerror="this.classList.add('hidden')" />`
                                : `<div class="w-7 h-7 rounded-md bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                                    <i data-lucide="${ev.catMeta.icon}" class="w-3.5 h-3.5" style="color:${escapeHtml(accent)};"></i>
                                  </div>`
                            }
                            <div class="min-w-0">
                              <div class="text-sm font-bold text-white truncate">${escapeHtml(ev.title)}</div>
                              <div class="text-[11px] text-amber-300/90 truncate">${escapeHtml(ev.chronology.dateRangeLabel)}</div>
                            </div>
                          </div>
                          <span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full border shrink-0 ${ev.catMeta.badgeClass}">
                            ${escapeHtml(ev.catMeta.shortLabel)}
                          </span>
                        </div>
                        ${
                          ev.isAge
                            ? `<div class="text-[11px] text-purple-300 font-semibold">${childCount} recorded event${childCount === 1 ? "" : "s"} in this Age</div>`
                            : ""
                        }
                        ${
                          ev.summary
                            ? `<p class="text-xs text-slate-300 line-clamp-2 leading-relaxed">${escapeHtml(ev.summary)}</p>`
                            : ""
                        }
                      </div>

                      <div class="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-800/70">
                        <div class="flex items-center gap-1.5">
                          <button type="button" data-tl-open-dossier="${escapeHtml(ev.id)}"
                            class="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-amber-200 transition">
                            Open Codex
                          </button>
                          ${
                            ev.chronology.isDated
                              ? `<button type="button" data-tl-focus-id="${escapeHtml(ev.id)}"
                                  class="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200 transition" title="Center on timeline">
                                  Locate
                                </button>`
                              : ""
                          }
                        </div>
                        <div class="flex items-center gap-1.5">
                          <button type="button" data-tl-bookmark-id="${escapeHtml(ev.id)}" title="Drop Bookmark / To-Do on this ${ev.isAge ? "Age" : "Event"}"
                            class="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border ${
                              getCampaignBookmarks(state?.entities || appState.entities || []).some(
                                (b) => !b.completed && (b.timelineEventId === ev.id || b.codexId === ev.codexId)
                              )
                                ? "border-amber-400/70 text-amber-300"
                                : "border-slate-700 text-slate-300 hover:text-amber-200"
                            } text-[11px] inline-flex items-center gap-1 transition">
                            <i data-lucide="bookmark-plus" class="w-3 h-3"></i>
                          </button>
                          <button type="button" data-tl-edit-id="${escapeHtml(ev.id)}"
                            class="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 hover:text-white transition">
                            Edit
                          </button>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          `
          : ""
      }
    </div>
  `;

  if (window.lucide) window.lucide.createIcons();
  applyThemeToImages(paneContainer);
  wireCodexInlineEditForm(paneContainer, "tlinline");

  // Helpers to open Codex Dossier or jump directly to the inline sheet Editor
  const openDossierForItem = (item) => {
    if (!item) return;
    viewState.selectedEventId = item.id;
    const registry = buildCodexRegistry(state?.entities || appState.entities || []);
    const match =
      registry.find((r) => r.id === item.codexId) ||
      registry.find((r) => r.normName === item.title.toLowerCase());
    if (match) {
      openCodexDossierModal(match);
    } else {
      openTimelineEventModal(state, item, {
        onSaved: () => renderTimelineChapter(paneContainer, state)
      });
    }
  };

  const openEditorForItem = (item) => {
    if (!item) return;
    viewState.selectedEventId = item.id;
    viewState.highlightedId = item.id;
    renderTimelineChapter(paneContainer, state);
    setTimeout(() => {
      const card = paneContainer.querySelector("#tl-inline-workbook-card");
      card?.scrollIntoView({ behavior: "smooth", block: "start" });
      paneContainer.querySelector("#tlinline-title")?.focus({ preventScroll: true });
    }, 30);
  };

  // Wire Inline Events & Ages Workbook Sheet
  paneContainer.querySelectorAll("[data-tl-select-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-tl-select-id");
      if (!id) return;
      viewState.selectedEventId = id;
      viewState.highlightedId = id;
      renderTimelineChapter(paneContainer, state);
    });
  });

  paneContainer.querySelector("#tl-inline-new-age-btn")?.addEventListener("click", () => {
    paneContainer.querySelector("#tl-add-age-btn")?.click();
  });

  paneContainer.querySelector("#tl-inline-new-event-btn")?.addEventListener("click", () => {
    paneContainer.querySelector("#tl-add-event-btn")?.click();
  });

  paneContainer.querySelector("#tl-inline-open-dossier-btn")?.addEventListener("click", () => {
    if (selectedEntry) openDossierForItem(selectedEntry);
  });

  paneContainer.querySelector("#tl-inline-bookmark-btn")?.addEventListener("click", () => {
    if (!selectedEntry) return;
    const liveTitle = paneContainer.querySelector("#tlinline-title")?.value.trim() || selectedEntry.title;
    openCreateEntityBookmarkModal({
      title: `${selectedEntry.isAge ? "Age: " : ""}${liveTitle}`,
      chapterId: "plot-adventures",
      chapterLabel: "Premise & Story Arcs",
      sectionId: "timeline",
      sectionLabel: "Interactive Timeline",
      subItemName: liveTitle,
      fieldLabel: selectedEntry.isAge ? "Age / Era Sheet" : "Timeline Event Sheet",
      snippet: selectedEntry.chronology?.dateRangeLabel || selectedEntry.summary || "",
      codexId: selectedEntry.codexId,
      codexName: liveTitle,
      timelineEventId: selectedEntry.id,
      onSaved: () => renderTimelineChapter(paneContainer, state)
    });
  });

  paneContainer.querySelector("#tl-inline-delete-btn")?.addEventListener("click", async () => {
    if (!selectedEntry || selectedEntry.source !== "timeline") return;
    if (!confirm(`Delete "${selectedEntry.title}" from the Timeline and Codex?`)) return;
    await deleteTimelineEventRecord(state, selectedEntry.id);
    viewState.selectedEventId = null;
    viewState.viewStart = null;
    renderTimelineChapter(paneContainer, state);
  });

  paneContainer.querySelector("#tl-inline-add-child-event-btn")?.addEventListener("click", () => {
    if (!selectedEntry) return;
    openDefineCodexModal("", "event", {
      eventCategory: "event",
      startDate: selectedEntry.startDate || {},
      endDate: selectedEntry.startDate || {},
      onCreated: (createdEntry) => {
        viewState.viewStart = null;
        if (createdEntry?.id?.startsWith("timeline-")) {
          viewState.selectedEventId = createdEntry.id.slice("timeline-".length);
        }
        renderTimelineChapter(paneContainer, state);
      }
    });
  });

  const handleInlineWorkbookSave = async () => {
    if (!selectedEntry) return;
    const cardEl = paneContainer.querySelector("#tl-inline-workbook-card");
    const statusEl = paneContainer.querySelector("#tl-inline-status");
    const saveBtns = [
      paneContainer.querySelector("#tl-inline-save-btn"),
      paneContainer.querySelector("#tl-inline-save-bottom-btn")
    ].filter(Boolean);

    const title = paneContainer.querySelector("#tlinline-title")?.value.trim() || "";
    const imageUrl = paneContainer.querySelector("#tlinline-image")?.value.trim() || "";
    if (!title) {
      if (statusEl) {
        statusEl.className = "p-2.5 rounded-lg text-xs bg-rose-950/80 border border-rose-500/50 text-rose-200";
        statusEl.textContent = "Please enter a title before saving.";
      }
      paneContainer.querySelector("#tlinline-title")?.focus();
      return;
    }

    const selKind = selectedEntry.source === "quest" ? "quest" : "timeline";
    const collected = collectCategoryFieldsFromDom(selKind, cardEl, "tlinline");
    const payload = { ...collected, title, imageUrl };

    saveBtns.forEach((b) => {
      b.disabled = true;
      b.textContent = "Saving...";
    });

    try {
      if (selectedEntry.source === "quest") {
        await updateQuestTimelineDates(state, selectedEntry.sourceIndex, payload);
      } else {
        await saveTimelineEventRecord(state, payload, selectedEntry.id);
      }
      viewState.selectedEventId = selectedEntry.id;
      viewState.highlightedId = selectedEntry.id;
      renderTimelineChapter(paneContainer, state);
      const nextStatus = paneContainer.querySelector("#tl-inline-status");
      if (nextStatus) {
        nextStatus.className = "p-2.5 rounded-lg text-xs bg-emerald-950/80 border border-emerald-500/50 text-emerald-200";
        nextStatus.textContent = `Saved "${title}" to your Timeline & Campaign Codex.`;
        setTimeout(() => nextStatus.classList.add("hidden"), 3200);
      }
    } catch (err) {
      console.error("Failed to save inline timeline sheet:", err);
      if (statusEl) {
        statusEl.className = "p-2.5 rounded-lg text-xs bg-rose-950/80 border border-rose-500/50 text-rose-200";
        statusEl.textContent = "Failed to save changes. Please try again.";
      }
      saveBtns.forEach((b) => {
        b.disabled = false;
        b.textContent = "Save Changes";
      });
    }
  };

  paneContainer.querySelector("#tl-inline-save-btn")?.addEventListener("click", handleInlineWorkbookSave);
  paneContainer.querySelector("#tl-inline-save-bottom-btn")?.addEventListener("click", handleInlineWorkbookSave);

  // Wire header/toolbar creation & filter controls (routes straight through the unified Codex modal)
  paneContainer.querySelector("#tl-add-event-btn")?.addEventListener("click", () => {
    openDefineCodexModal("", "event", {
      eventCategory: "event",
      onCreated: (createdEntry) => {
        viewState.viewStart = null;
        if (createdEntry?.id?.startsWith("timeline-")) {
          viewState.selectedEventId = createdEntry.id.slice("timeline-".length);
        }
        renderTimelineChapter(paneContainer, state);
        if (createdEntry) {
          openCodexDossierModal(createdEntry, `"${createdEntry.name}" was added to your Codex and plotted on the Timeline!`);
        }
      }
    });
  });

  paneContainer.querySelector("#tl-add-age-btn")?.addEventListener("click", () => {
    openDefineCodexModal("", "event", {
      eventCategory: "age",
      onCreated: (createdEntry) => {
        viewState.viewStart = null;
        if (createdEntry?.id?.startsWith("timeline-")) {
          viewState.selectedEventId = createdEntry.id.slice("timeline-".length);
        }
        renderTimelineChapter(paneContainer, state);
        if (createdEntry) {
          openCodexDossierModal(createdEntry, `"${createdEntry.name}" was added as an Age in your Codex and plotted on the Timeline!`);
        }
      }
    });
  });

  paneContainer.querySelector("#tl-empty-add-event")?.addEventListener("click", () => {
    paneContainer.querySelector("#tl-add-event-btn")?.click();
  });

  paneContainer.querySelector("#tl-empty-add-age")?.addEventListener("click", () => {
    paneContainer.querySelector("#tl-add-age-btn")?.click();
  });

  paneContainer.querySelectorAll(".tl-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      viewState.filterCategory = btn.getAttribute("data-tl-filter") || "all";
      renderTimelineChapter(paneContainer, state);
    });
  });

  paneContainer.querySelector("#tl-search-input")?.addEventListener("input", (e) => {
    viewState.searchQuery = e.target.value || "";
    const cursorPos = e.target.selectionStart;
    renderTimelineChapter(paneContainer, state);
    const nextInput = paneContainer.querySelector("#tl-search-input");
    if (nextInput) {
      nextInput.focus();
      try {
        nextInput.setSelectionRange(cursorPos, cursorPos);
      } catch (_) {}
    }
  });

  paneContainer.querySelector("#tl-mode-chrono")?.addEventListener("click", () => {
    if (viewState.spacingMode !== "chronological") {
      viewState.spacingMode = "chronological";
      viewState.viewStart = null;
      renderTimelineChapter(paneContainer, state);
    }
  });

  paneContainer.querySelector("#tl-mode-even")?.addEventListener("click", () => {
    if (viewState.spacingMode !== "even") {
      viewState.spacingMode = "even";
      viewState.viewStart = null;
      renderTimelineChapter(paneContainer, state);
    }
  });

  paneContainer.querySelector("#tl-toggle-ledger-btn")?.addEventListener("click", () => {
    viewState.showChronicleList = !viewState.showChronicleList;
    renderTimelineChapter(paneContainer, state);
  });

  // Ledger card buttons
  paneContainer.querySelectorAll("[data-tl-open-dossier]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-tl-open-dossier");
      const item = allEntries.find((e) => e.id === id);
      openDossierForItem(item);
    });
  });

  paneContainer.querySelectorAll("[data-tl-bookmark-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-tl-bookmark-id");
      const item = allEntries.find((e) => e.id === id);
      if (!item) return;
      openCreateEntityBookmarkModal({
        title: `${item.isAge ? "Age: " : ""}${item.title}`,
        chapterId: "plot-adventures",
        chapterLabel: "Premise & Story Arcs",
        sectionId: "timeline",
        sectionLabel: "Interactive Timeline",
        subItemName: item.title,
        fieldLabel: item.isAge ? "Age / Era Codex Entry" : "Timeline Event Codex Entry",
        snippet: item.chronology?.dateRangeLabel || item.summary || "",
        codexId: item.codexId,
        codexName: item.title,
        timelineEventId: item.id,
        onSaved: () => renderTimelineChapter(paneContainer, state)
      });
    });
  });

  paneContainer.querySelectorAll("[data-tl-edit-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-tl-edit-id");
      const item = allEntries.find((e) => e.id === id);
      if (item) openEditorForItem(item);
    });
  });

  // Stop here if no dated entries yet
  if (!bounds.hasDated) return;

  // ============================================================================
  // 6. INTERACTIVE CANVAS DRAW + PAN / ZOOM / MINIMAP ENGINE
  // ============================================================================

  const viewportEl = paneContainer.querySelector("#tl-viewport");
  const gridLayerEl = paneContainer.querySelector("#tl-grid-layer");
  const agesBandEl = paneContainer.querySelector("#tl-ages-band");
  const axisBandEl = paneContainer.querySelector("#tl-axis-band");
  const eventsBandEl = paneContainer.querySelector("#tl-events-band");
  const minimapEl = paneContainer.querySelector("#tl-minimap");
  const zoomReadoutEl = paneContainer.querySelector("#tl-zoom-readout");

  const getMinVisibleSpan = () => {
    if (viewState.spacingMode === "even") return 1.5;
    // Allow zooming right down to ~5 days even on a 10,000-year timeline!
    return Math.min(domain.span, Math.max(5 / (scale.monthSpan * scale.daySpan), 0.01));
  };

  const getMaxVisibleSpan = () => domain.span * 2.5;

  const clampViewport = () => {
    let span = viewState.viewEnd - viewState.viewStart;
    const minSpan = getMinVisibleSpan();
    const maxSpan = getMaxVisibleSpan();
    if (span < minSpan) {
      const mid = (viewState.viewStart + viewState.viewEnd) / 2;
      viewState.viewStart = mid - minSpan / 2;
      viewState.viewEnd = mid + minSpan / 2;
      span = minSpan;
    } else if (span > maxSpan) {
      const mid = (viewState.viewStart + viewState.viewEnd) / 2;
      viewState.viewStart = mid - maxSpan / 2;
      viewState.viewEnd = mid + maxSpan / 2;
      span = maxSpan;
    }

    // Soft pan bounds so user can never lose the timeline off-screen
    const slack = Math.max(span * 0.45, domain.span * 0.2);
    const minAllowed = domain.min - slack;
    const maxAllowed = domain.max + slack;
    if (viewState.viewStart < minAllowed) {
      viewState.viewStart = minAllowed;
      viewState.viewEnd = minAllowed + span;
    }
    if (viewState.viewEnd > maxAllowed) {
      viewState.viewEnd = maxAllowed;
      viewState.viewStart = maxAllowed - span;
    }
  };

  const focusOnItem = (item) => {
    if (!item || !item.chronology?.isDated) return;
    viewState.highlightedId = item.id;
    const { s, e } = getCoordSpan(item);
    const rawSpan = e - s;
    const targetSpan =
      rawSpan > 0
        ? Math.max(rawSpan * 1.45, getMinVisibleSpan() * 2)
        : Math.max(domain.span * 0.18, getMinVisibleSpan() * 4);
    const center = (s + e) / 2;
    viewState.viewStart = center - targetSpan / 2;
    viewState.viewEnd = center + targetSpan / 2;
    clampViewport();
    drawTimelineCanvas();
    viewportEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const zoomAtRatio = (factor, anchorRatio = 0.5) => {
    const oldSpan = viewState.viewEnd - viewState.viewStart;
    const anchorVal = viewState.viewStart + oldSpan * anchorRatio;
    const newSpan = Math.max(getMinVisibleSpan(), Math.min(getMaxVisibleSpan(), oldSpan * factor));
    viewState.viewStart = anchorVal - newSpan * anchorRatio;
    viewState.viewEnd = viewState.viewStart + newSpan;
    clampViewport();
    drawTimelineCanvas();
  };

  const drawTimelineCanvas = () => {
    if (!viewportEl) return;
    clampViewport();

    const vpWidth = Math.max(320, viewportEl.clientWidth || 800);
    const visibleSpan = Math.max(1e-6, viewState.viewEnd - viewState.viewStart);
    const valToX = (v) => ((v - viewState.viewStart) / visibleSpan) * vpWidth;

    const zoomPct = Math.round((domain.span / visibleSpan) * 100);
    if (zoomReadoutEl) {
      zoomReadoutEl.textContent = zoomPct >= 1000 ? `${(zoomPct / 100).toFixed(0)}x` : `${zoomPct}%`;
    }

    // 1. Axis Ticks & Vertical Gridlines
    let ticks = [];
    if (viewState.spacingMode === "even" && evenIndexCounter > 1) {
      const stride = Math.max(1, Math.ceil(visibleSpan / Math.max(4, Math.floor(vpWidth / 135))));
      const firstI = Math.max(0, Math.floor(viewState.viewStart));
      const lastI = Math.min(evenIndexCounter - 1, Math.ceil(viewState.viewEnd));
      const nonAgeDated = allDatedEntries.filter((e) => !e.isAge);
      for (let i = firstI; i <= lastI; i += stride) {
        const ev = nonAgeDated[i];
        if (!ev) continue;
        ticks.push({
          val: i,
          label: `Yr ${ev.chronology.start.year}`,
          subLabel: ev.chronology.start.monthRaw || "",
          major: true
        });
      }
    } else {
      ticks = buildChronologicalTicks(viewState.viewStart, viewState.viewEnd, vpWidth, scale);
    }

    gridLayerEl.innerHTML = ticks
      .map((t) => {
        const x = valToX(t.val);
        if (x < -20 || x > vpWidth + 20) return "";
        return `<div class="absolute top-0 bottom-0 border-l ${
          t.major ? "border-slate-700/55" : "border-slate-800/45 border-dashed"
        }" style="left:${x.toFixed(1)}px;"></div>`;
      })
      .join("");

    axisBandEl.innerHTML = `
      <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] bg-gradient-to-r from-amber-500/20 via-amber-400/60 to-amber-500/20"></div>
      ${ticks
        .map((t) => {
          const x = valToX(t.val);
          if (x < -40 || x > vpWidth + 40) return "";
          return `
            <div class="absolute top-0 bottom-0 flex flex-col items-center justify-center pointer-events-none"
              style="left:${x.toFixed(1)}px; transform:translateX(-50%);">
              <div class="w-px h-2 ${t.major ? "bg-amber-400" : "bg-slate-500"}"></div>
              <div class="px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-800/80 text-[10px] font-bold ${
                t.major ? "text-amber-200" : "text-slate-300"
              } whitespace-nowrap leading-tight shadow-sm">
                ${escapeHtml(t.label)}${t.subLabel ? ` <span class="text-slate-400 font-normal">${escapeHtml(t.subLabel)}</span>` : ""}
              </div>
            </div>
          `;
        })
        .join("")}
    `;

    // 2. Ages Band (Top Track)
    const visibleAges = agesList
      .map((age) => {
        const { s, e } = getCoordSpan(age);
        const x1 = valToX(s);
        const x2 = Math.max(x1 + 28, valToX(e));
        return { age, x1, x2, leftPx: x1, rightPx: x2 };
      })
      .filter((a) => a.x2 > 0 && a.x1 < vpWidth);

    if (visibleAges.length > 0) {
      const { placed: placedAges, laneCount: ageLanes } = packHorizontalLanes(visibleAges, 8);
      const ageRowHeight = 36;
      const bandHeight = ageLanes * ageRowHeight + 24;
      agesBandEl.style.height = `${bandHeight}px`;
      agesBandEl.classList.remove("hidden");

      agesBandEl.innerHTML = `
        <div class="absolute left-2.5 top-1 text-[9px] font-bold uppercase tracking-widest text-purple-300/80 pointer-events-none">
          Ages &amp; Eras
        </div>
        ${placedAges
          .map((item) => {
            const { age, x1, x2, lane } = item;
            const clampedLeft = Math.max(0, x1);
            const clampedRight = Math.min(vpWidth, x2);
            const visWidth = Math.max(0, clampedRight - clampedLeft);
            if (visWidth <= 2) return "";
            const topPx = 18 + lane * ageRowHeight;
            const childCount = getEventsInAge(age, allEntries).length;
            const accent = age.color || age.catMeta.accentHex;
            const isHi = viewState.highlightedId === age.id;

            return `
              <div data-canvas-event-id="${escapeHtml(age.id)}"
                title="${escapeHtml(age.title)} (${escapeHtml(age.chronology.dateRangeLabel)}) — Click to view all ${childCount} event${childCount === 1 ? "" : "s"} in Codex"
                class="rf-tl-age-bar absolute h-7 rounded-lg border px-2 flex items-center justify-between gap-2 cursor-pointer transition hover:brightness-125 overflow-hidden ${
                  isHi ? "ring-2 ring-amber-300 shadow-lg" : ""
                }"
                style="left:${clampedLeft.toFixed(1)}px; width:${visWidth.toFixed(1)}px; top:${topPx}px; background:${escapeHtml(accent)}2e; border-color:${escapeHtml(accent)}b3;">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="w-2 h-2 rounded-full shrink-0" style="background:${escapeHtml(accent)};"></span>
                  <span class="text-[11px] font-bold text-white truncate">${escapeHtml(age.title)}</span>
                  <span class="text-[10px] text-purple-200/85 truncate hidden sm:inline">(${escapeHtml(age.chronology.dateRangeLabel)})</span>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-950/75 text-purple-200 border border-purple-400/40 whitespace-nowrap">
                    ${childCount} ${childCount === 1 ? "event" : "events"}
                  </span>
                </div>
              </div>
            `;
          })
          .join("")}
      `;
    } else {
      agesBandEl.style.height = "0px";
      agesBandEl.classList.add("hidden");
      agesBandEl.innerHTML = "";
    }

    // 3. Events Band (Auto-Packed Cards + Duration Spans — scroll naturally with their true dates)
    const cardWidth = 205;
    const rawVisibleEvents = eventsList
      .map((ev) => {
        const { s, e } = getCoordSpan(ev);
        const startX = valToX(s);
        const endX = Math.max(startX, valToX(e));
        const spanW = endX - startX;
        const leftPx = startX - 10;
        const rightPx = Math.max(startX - 10 + cardWidth, endX + 10);
        return { ev, startX, endX, spanW, leftPx, rightPx };
      })
      .filter((item) => item.rightPx >= -20 && item.leftPx <= vpWidth + 20);

    const { placed: placedEvents, laneCount: eventLanes } = packHorizontalLanes(rawVisibleEvents, 14);
    const laneHeight = 76;
    const innerHeight = Math.max(270, eventLanes * laneHeight + 30);

    eventsBandEl.innerHTML = `
      <div class="relative w-full overflow-x-hidden" style="height:${innerHeight}px;">
        ${
          placedEvents.length === 0
            ? `<div class="absolute inset-0 flex items-center justify-center text-xs text-slate-400 pointer-events-none">
                Pan left/right or click <strong class="mx-1 text-amber-300">Fit All</strong> to view plotted events.
              </div>`
            : placedEvents
                .map((item) => {
                  const { ev, startX, endX, spanW, lane } = item;
                  const accent = ev.color || ev.catMeta.accentHex;
                  const topPx = 18 + lane * laneHeight;
                  const isHi = viewState.highlightedId === ev.id;
                  const cardLeft = startX - 10;

                  return `
                    <!-- Vertical Stem to Axis -->
                    <div class="absolute top-0 pointer-events-none"
                      style="left:${startX.toFixed(1)}px; height:${topPx + 6}px; border-left: 1.5px dashed ${escapeHtml(accent)}88;"></div>
                    <!-- Axis Pin Dot -->
                    <div class="absolute top-0 w-2.5 h-2.5 rounded-full border border-slate-950 pointer-events-none"
                      style="left:${(startX - 5).toFixed(1)}px; top:-5px; background:${escapeHtml(accent)};"></div>
                    ${
                      spanW > 12
                        ? `
                          <!-- Duration Span Bar -->
                          <div class="absolute h-1.5 rounded-full pointer-events-none"
                            style="left:${startX.toFixed(1)}px; width:${spanW.toFixed(1)}px; top:${topPx - 7}px; background:${escapeHtml(accent)}aa;"></div>
                          <div class="absolute w-2 h-2 rounded-full pointer-events-none"
                            style="left:${(endX - 4).toFixed(1)}px; top:${topPx - 9}px; background:${escapeHtml(accent)};"></div>
                        `
                        : ""
                    }

                    <!-- Event Card -->
                    <div data-canvas-event-id="${escapeHtml(ev.id)}"
                      class="rf-tl-event-card group absolute rounded-xl bg-slate-900/95 border border-slate-700/85 hover:border-amber-400 px-2.5 py-2 cursor-pointer transition shadow-md ${
                        isHi ? "ring-2 ring-amber-400 border-amber-400 shadow-amber-500/20" : ""
                      }"
                      style="left:${cardLeft.toFixed(1)}px; top:${topPx}px; width:${cardWidth}px; border-left: 3px solid ${escapeHtml(accent)};">
                      <div class="flex items-start gap-2">
                        ${
                          ev.imageUrl
                            ? `<img src="${escapeHtml(ev.imageUrl)}" alt="" referrerpolicy="no-referrer"
                                class="w-7 h-7 rounded-md object-cover border border-slate-700 shrink-0 mt-0.5"
                                onerror="this.classList.add('hidden')" />`
                            : `<div class="w-6 h-6 rounded-md bg-slate-950/90 border border-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                                <span class="w-2 h-2 rounded-full" style="background:${escapeHtml(accent)};"></span>
                              </div>`
                        }
                        <div class="min-w-0 flex-1">
                          <div class="flex items-center justify-between gap-1">
                            <span class="text-[9px] font-bold uppercase tracking-wider truncate" style="color:${escapeHtml(accent)};">
                              ${escapeHtml(ev.catMeta.shortLabel)}
                            </span>
                            <button type="button" data-canvas-edit-id="${escapeHtml(ev.id)}" title="Edit Event"
                              class="opacity-0 group-hover:opacity-100 px-1 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[9px] text-amber-200 transition">
                              Edit
                            </button>
                          </div>
                          <div class="text-xs font-bold text-white truncate leading-tight mt-0.5">${escapeHtml(ev.title)}</div>
                          <div class="text-[10px] text-slate-300 truncate mt-0.5">${escapeHtml(ev.chronology.dateRangeLabel)}</div>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join("")
        }
      </div>
    `;

    // Wire clicks on rendered cards (ignoring drag gestures)
    viewportEl.querySelectorAll("[data-canvas-edit-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-canvas-edit-id");
        const item = allEntries.find((x) => x.id === id);
        if (item) openEditorForItem(item);
      });
    });

    viewportEl.querySelectorAll("[data-canvas-event-id]").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (didDragCanvas) return;
        e.stopPropagation();
        const id = card.getAttribute("data-canvas-event-id");
        const item = allEntries.find((x) => x.id === id);
        if (item) {
          viewState.highlightedId = item.id;
          openDossierForItem(item);
        }
      });
    });

    // 4. Minimap Scrubber
    if (minimapEl) {
      const mmSpan = Math.max(1e-6, domain.max - domain.min);
      const toPct = (v) => Math.max(0, Math.min(100, ((v - domain.min) / mmSpan) * 100));
      const winLeft = toPct(viewState.viewStart);
      const winRight = toPct(viewState.viewEnd);
      const winWidth = Math.max(3, winRight - winLeft);

      minimapEl.innerHTML = `
        ${agesList
          .map((a) => {
            const { s, e } = getCoordSpan(a);
            const l = toPct(s);
            const r = toPct(e);
            const accent = a.color || a.catMeta.accentHex;
            return `<div class="absolute top-1 h-1.5 rounded-full pointer-events-none"
              style="left:${l.toFixed(2)}%; width:${Math.max(1.5, r - l).toFixed(2)}%; background:${escapeHtml(accent)}99;"></div>`;
          })
          .join("")}
        ${eventsList
          .map((ev) => {
            const { s } = getCoordSpan(ev);
            const l = toPct(s);
            const accent = ev.color || ev.catMeta.accentHex;
            return `<div class="absolute bottom-1.5 w-1.5 h-2 rounded-sm pointer-events-none"
              style="left:${l.toFixed(2)}%; background:${escapeHtml(accent)}; transform:translateX(-50%);"></div>`;
          })
          .join("")}
        <div id="tl-minimap-window"
          class="absolute top-0 bottom-0 bg-amber-400/20 border-x-2 border-amber-400/90 pointer-events-none"
          style="left:${winLeft.toFixed(2)}%; width:${winWidth.toFixed(2)}%;"></div>
      `;
    }
  };

  // Drag-to-pan on viewport (defers pointer capture & redraw until drag > 4px so clicks on Age bars & Event cards always fire)
  let isDragging = false;
  let didDragCanvas = false;
  let hasPointerCapture = false;
  let dragStartX = 0;
  let dragStartViewStart = 0;
  let dragStartViewEnd = 0;

  viewportEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (e.target.closest("button")) return;
    isDragging = true;
    didDragCanvas = false;
    hasPointerCapture = false;
    dragStartX = e.clientX;
    dragStartViewStart = viewState.viewStart;
    dragStartViewEnd = viewState.viewEnd;
  });

  viewportEl.addEventListener("pointermove", (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    if (!didDragCanvas) {
      if (Math.abs(dx) <= 4) return;
      didDragCanvas = true;
      try {
        viewportEl.setPointerCapture(e.pointerId);
        hasPointerCapture = true;
      } catch (_) {}
    }
    const vpWidth = Math.max(320, viewportEl.clientWidth || 800);
    const span = dragStartViewEnd - dragStartViewStart;
    const deltaVal = -(dx / vpWidth) * span;
    viewState.viewStart = dragStartViewStart + deltaVal;
    viewState.viewEnd = dragStartViewEnd + deltaVal;
    drawTimelineCanvas();
  });

  const endDrag = (e) => {
    if (!isDragging) return;
    isDragging = false;
    if (hasPointerCapture) {
      hasPointerCapture = false;
      try {
        viewportEl.releasePointerCapture(e.pointerId);
      } catch (_) {}
    }
    setTimeout(() => {
      didDragCanvas = false;
    }, 30);
  };
  viewportEl.addEventListener("pointerup", endDrag);
  viewportEl.addEventListener("pointercancel", endDrag);

  // Mouse wheel zoom (centered on cursor) + horizontal trackpad pan
  viewportEl.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const rect = viewportEl.getBoundingClientRect();
      const anchorRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));

      // Horizontal pan if Shift held or strong horizontal trackpad swipe
      if (e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 2)) {
        const panPx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const span = viewState.viewEnd - viewState.viewStart;
        const shiftVal = (panPx / Math.max(320, rect.width)) * span;
        viewState.viewStart += shiftVal;
        viewState.viewEnd += shiftVal;
        drawTimelineCanvas();
        return;
      }

      const factor = e.deltaY < 0 ? 0.8 : 1.25;
      zoomAtRatio(factor, anchorRatio);
    },
    { passive: false }
  );

  // Minimap click & drag scrubbing
  if (minimapEl) {
    let mmDragging = false;
    const scrubToClientX = (clientX) => {
      const rect = minimapEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const centerVal = domain.min + ratio * (domain.max - domain.min);
      const span = viewState.viewEnd - viewState.viewStart;
      viewState.viewStart = centerVal - span / 2;
      viewState.viewEnd = centerVal + span / 2;
      drawTimelineCanvas();
    };
    minimapEl.addEventListener("pointerdown", (e) => {
      mmDragging = true;
      scrubToClientX(e.clientX);
      try {
        minimapEl.setPointerCapture(e.pointerId);
      } catch (_) {}
    });
    minimapEl.addEventListener("pointermove", (e) => {
      if (!mmDragging) return;
      scrubToClientX(e.clientX);
    });
    const endMm = (e) => {
      mmDragging = false;
      try {
        minimapEl.releasePointerCapture(e.pointerId);
      } catch (_) {}
    };
    minimapEl.addEventListener("pointerup", endMm);
    minimapEl.addEventListener("pointercancel", endMm);
  }

  // Toolbar Zoom & Fit buttons
  paneContainer.querySelector("#tl-zoom-in-btn")?.addEventListener("click", () => zoomAtRatio(0.65, 0.5));
  paneContainer.querySelector("#tl-zoom-out-btn")?.addEventListener("click", () => zoomAtRatio(1.5, 0.5));
  paneContainer.querySelector("#tl-fit-all-btn")?.addEventListener("click", () => {
    fitAllBounds();
    drawTimelineCanvas();
  });

  // Jump dropdown & Ledger Locate buttons
  paneContainer.querySelector("#tl-jump-select")?.addEventListener("change", (e) => {
    const id = e.target.value;
    if (!id) return;
    const item = allDatedEntries.find((x) => x.id === id);
    if (item) focusOnItem(item);
    e.target.value = "";
  });

  paneContainer.querySelectorAll("[data-tl-focus-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-tl-focus-id");
      const item = allDatedEntries.find((x) => x.id === id);
      if (item) focusOnItem(item);
    });
  });

  // Initial draw & resize observer
  drawTimelineCanvas();
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => {
      if (document.body.contains(viewportEl)) {
        drawTimelineCanvas();
      } else {
        ro.disconnect();
      }
    });
    ro.observe(viewportEl);
  }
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
