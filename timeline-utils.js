// timeline-utils.js
// Shared custom-calendar date engine, Event/Age categorization, chronological sorting,
// Age span containment, and reusable Month/Day/Year form helpers for RealmForge.
//
// Custom Calendar Format:
// - Month: free-text with numerical label (e.g., "1 Alturiak", "12 Nightal", "3")
// - Day:   any integer number (e.g., "1", "14", "42")
// - Year:  any integer number (supports negative years, e.g., "-500", "0", "1492")
//
// Sorting & Plotting Order: Year -> Month Number -> Day Number.

export const TIMELINE_EVENT_CATEGORIES = [
  {
    id: "event",
    label: "Event",
    shortLabel: "Event",
    icon: "calendar",
    accentHex: "#f59e0b",
    badgeClass: "bg-amber-950/85 text-amber-200 border-amber-500/50",
    barClass: "bg-amber-500/25 border-amber-400/70 text-amber-100"
  },
  {
    id: "age",
    label: "Age (Era / Period)",
    shortLabel: "Age",
    icon: "hourglass",
    isAge: true,
    accentHex: "#a855f7",
    badgeClass: "bg-purple-950/85 text-purple-200 border-purple-400/60",
    barClass: "bg-purple-600/25 border-purple-400/75 text-purple-100"
  },
  {
    id: "battle",
    label: "Battle / Conflict",
    shortLabel: "Battle",
    icon: "swords",
    accentHex: "#f43f5e",
    badgeClass: "bg-rose-950/85 text-rose-200 border-rose-500/50",
    barClass: "bg-rose-500/25 border-rose-400/70 text-rose-100"
  },
  {
    id: "political",
    label: "Political / Treaty",
    shortLabel: "Political",
    icon: "scroll",
    accentHex: "#38bdf8",
    badgeClass: "bg-sky-950/85 text-sky-200 border-sky-500/50",
    barClass: "bg-sky-500/25 border-sky-400/70 text-sky-100"
  },
  {
    id: "cataclysm",
    label: "Cataclysm / Crisis",
    shortLabel: "Cataclysm",
    icon: "flame",
    accentHex: "#ef4444",
    badgeClass: "bg-red-950/85 text-red-200 border-red-500/55",
    barClass: "bg-red-500/25 border-red-400/75 text-red-100"
  },
  {
    id: "discovery",
    label: "Discovery / Founding",
    shortLabel: "Discovery",
    icon: "sparkles",
    accentHex: "#10b981",
    badgeClass: "bg-emerald-950/85 text-emerald-200 border-emerald-500/50",
    barClass: "bg-emerald-500/25 border-emerald-400/70 text-emerald-100"
  },
  {
    id: "milestone",
    label: "Campaign Quest / Milestone",
    shortLabel: "Quest",
    icon: "compass",
    accentHex: "#6366f1",
    badgeClass: "bg-indigo-950/85 text-indigo-200 border-indigo-400/55",
    barClass: "bg-indigo-500/25 border-indigo-400/70 text-indigo-100"
  }
];

export function getTimelineCategoryMeta(catId) {
  return (
    TIMELINE_EVENT_CATEGORIES.find((c) => c.id === catId) ||
    TIMELINE_EVENT_CATEGORIES[0]
  );
}

export function isAgeCategory(catId) {
  return String(catId || "").toLowerCase() === "age";
}

export function generateTimelineEventId() {
  return `tevt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeDatePart(raw) {
  if (!raw || typeof raw !== "object") {
    return { month: "", day: "", year: "" };
  }
  return {
    month: raw.month != null ? String(raw.month).trim() : "",
    day: raw.day != null ? String(raw.day).trim() : "",
    year: raw.year != null ? String(raw.year).trim() : ""
  };
}

export function createBlankTimelineEvent(overrides = {}) {
  return {
    id: overrides.id || generateTimelineEventId(),
    title: overrides.title || "",
    eventCategory: overrides.eventCategory || "event",
    startDate: normalizeDatePart(overrides.startDate),
    endDate: normalizeDatePart(overrides.endDate),
    location: overrides.location || "",
    keyFigures: overrides.keyFigures || "",
    factionsInvolved: overrides.factionsInvolved || "",
    causes: overrides.causes || "",
    summary: overrides.summary || "",
    outcomes: overrides.outcomes || "",
    secrets: overrides.secrets || "",
    notes: overrides.notes || "",
    imageUrl: overrides.imageUrl || "",
    color: overrides.color || ""
  };
}

/**
 * Extracts leading or embedded integer from Month text (e.g., "1 Alturiak" -> 1, "02 Ches" -> 2).
 */
export function extractMonthNumber(monthText) {
  const str = String(monthText || "").trim();
  if (!str) return null;
  const match = str.match(/-?\d+/);
  if (!match) return null;
  const n = parseInt(match[0], 10);
  return Number.isFinite(n) ? n : null;
}

export function extractInt(val) {
  const str = String(val ?? "").trim();
  if (!str) return null;
  const match = str.match(/-?\d+/);
  if (!match) return null;
  const n = parseInt(match[0], 10);
  return Number.isFinite(n) ? n : null;
}

export function hasAnyDateInput(dateObj) {
  if (!dateObj || typeof dateObj !== "object") return false;
  return Boolean(
    String(dateObj.year ?? "").trim() ||
      String(dateObj.month ?? "").trim() ||
      String(dateObj.day ?? "").trim()
  );
}

/**
 * Computes observed month/day bounds and custom month labels across a list of events.
 */
export function computeCalendarScale(rawEvents = []) {
  let minMonth = 1;
  let maxMonth = 12;
  let minDay = 1;
  let maxDay = 31;
  const monthLabelCounts = new Map();

  const inspect = (d) => {
    if (!d) return;
    const mNum = extractMonthNumber(d.month);
    const dNum = extractInt(d.day);
    if (mNum !== null) {
      if (mNum < minMonth) minMonth = mNum;
      if (mNum > maxMonth) maxMonth = mNum;
      const cleanLabel = String(d.month || "").trim();
      if (cleanLabel) {
        if (!monthLabelCounts.has(mNum)) monthLabelCounts.set(mNum, new Map());
        const cmap = monthLabelCounts.get(mNum);
        cmap.set(cleanLabel, (cmap.get(cleanLabel) || 0) + 1);
      }
    }
    if (dNum !== null) {
      if (dNum < minDay) minDay = dNum;
      if (dNum > maxDay) maxDay = dNum;
    }
  };

  rawEvents.forEach((ev) => {
    inspect(ev?.startDate);
    inspect(ev?.endDate);
  });

  const monthLabels = new Map();
  monthLabelCounts.forEach((cmap, mNum) => {
    let best = "";
    let bestCount = -1;
    cmap.forEach((cnt, lbl) => {
      if (cnt > bestCount) {
        best = lbl;
        bestCount = cnt;
      }
    });
    if (best) monthLabels.set(mNum, best);
  });

  return {
    minMonth,
    maxMonth,
    monthSpan: Math.max(1, maxMonth - minMonth + 1),
    minDay,
    maxDay,
    daySpan: Math.max(1, maxDay - minDay + 1),
    monthLabels
  };
}

/**
 * Parses a custom Month/Day/Year object into numeric comparison fields.
 */
export function parseCustomDate(dateObj, { isEnd = false, scale = null } = {}) {
  const norm = normalizeDatePart(dateObj);
  const year = extractInt(norm.year);
  const explicitMonth = extractMonthNumber(norm.month);
  const explicitDay = extractInt(norm.day);

  const minMonth = scale?.minMonth ?? 1;
  const maxMonth = scale?.maxMonth ?? 12;
  const minDay = scale?.minDay ?? 1;
  const maxDay = scale?.maxDay ?? 31;

  const valid = year !== null;
  const monthNum = explicitMonth !== null ? explicitMonth : isEnd ? maxMonth : minMonth;
  const dayNum = explicitDay !== null ? explicitDay : isEnd ? maxDay : minDay;

  return {
    valid,
    year: valid ? year : 0,
    monthNum,
    dayNum,
    monthRaw: norm.month,
    dayRaw: norm.day,
    yearRaw: norm.year,
    hasExplicitMonth: explicitMonth !== null,
    hasExplicitDay: explicitDay !== null,
    hasExplicitYear: valid
  };
}

/**
 * Strict chronological comparison: Year -> Month Number -> Day Number.
 */
export function compareCustomDates(a, b) {
  if (!a?.valid && !b?.valid) return 0;
  if (!a?.valid) return 1;
  if (!b?.valid) return -1;
  if (a.year !== b.year) return a.year - b.year;
  if (a.monthNum !== b.monthNum) return a.monthNum - b.monthNum;
  return a.dayNum - b.dayNum;
}

/**
 * Converts a parsed custom date into a strictly order-preserving continuous float coordinate.
 */
export function dateToNumericValue(parsed, scale) {
  if (!parsed || !parsed.valid) return null;
  const s = scale || { minMonth: 1, monthSpan: 12, minDay: 1, daySpan: 31 };
  const dayFrac = (parsed.dayNum - s.minDay) / s.daySpan;
  const monthFrac = (parsed.monthNum - s.minMonth + dayFrac) / s.monthSpan;
  return parsed.year + monthFrac;
}

/**
 * Formats a single custom date for clean human-readable display.
 * Example: { month: "1 Alturiak", day: "14", year: "1492" } -> "1 Alturiak, Day 14, Yr 1492"
 */
export function formatCustomDate(dateObj) {
  const norm = normalizeDatePart(dateObj);
  const parts = [];
  if (norm.month) {
    parts.push(norm.month);
  }
  if (norm.day) {
    parts.push(`Day ${norm.day}`);
  }
  if (norm.year) {
    parts.push(parts.length > 0 ? `Yr ${norm.year}` : `Year ${norm.year}`);
  }
  return parts.join(", ");
}

/**
 * Formats an event's start -> end date range cleanly.
 */
export function formatEventDateRange(startDate, endDate) {
  const startStr = formatCustomDate(startDate);
  const endStr = formatCustomDate(endDate);
  if (!startStr && !endStr) return "Undated";
  if (!endStr || startStr === endStr) return startStr || endStr;
  if (!startStr) return endStr;
  return `${startStr} → ${endStr}`;
}

/**
 * Resolves start/end parsed dates + numeric values for a single event/age.
 */
export function resolveEventChronology(ev, scale) {
  const rawStart = normalizeDatePart(ev?.startDate);
  const rawEnd = normalizeDatePart(ev?.endDate);
  let start = parseCustomDate(rawStart, { isEnd: false, scale });
  let end = parseCustomDate(rawEnd, { isEnd: true, scale });

  if (start.valid && !end.valid) {
    // If end date omitted, single-point event ending at start date
    end = { ...start };
  } else if (!start.valid && end.valid) {
    start = { ...end };
  }

  // Ensure visual span never inverts if user accidentally entered an end before start
  let spanStart = start;
  let spanEnd = end;
  if (start.valid && end.valid && compareCustomDates(end, start) < 0) {
    spanStart = end;
    spanEnd = start;
  }

  const startVal = dateToNumericValue(spanStart, scale);
  const endVal = dateToNumericValue(spanEnd, scale);
  const isRange =
    spanStart.valid &&
    spanEnd.valid &&
    compareCustomDates(spanStart, spanEnd) < 0;

  return {
    isDated: spanStart.valid,
    isRange,
    start: spanStart,
    end: spanEnd,
    startVal,
    endVal,
    dateRangeLabel: formatEventDateRange(rawStart, rawEnd)
  };
}

/**
 * Collects all Timeline Events & Ages from `timeline-events`, PLUS any dated Quests
 * from `plot-adventures.adventures`, returning them normalized and chronologically sorted.
 */
export function getAllTimelineEntries(entities = []) {
  const list = Array.isArray(entities) ? entities : [];
  const timelineDoc = list.find((e) => e.type === "timeline-events")?.systemData || {};
  const plotDoc = list.find((e) => e.type === "plot-adventures")?.systemData || {};

  const rawItems = [];

  (timelineDoc.events || []).forEach((ev, idx) => {
    if (!ev || !String(ev.title || "").trim()) return;
    const id = ev.id || `tevt-idx-${idx}`;
    rawItems.push({
      id,
      codexId: `timeline-${id}`,
      source: "timeline",
      sourceIndex: idx,
      title: String(ev.title || "").trim(),
      eventCategory: ev.eventCategory || "event",
      isAge: isAgeCategory(ev.eventCategory),
      startDate: normalizeDatePart(ev.startDate),
      endDate: normalizeDatePart(ev.endDate),
      location: ev.location || "",
      keyFigures: ev.keyFigures || "",
      factionsInvolved: ev.factionsInvolved || "",
      causes: ev.causes || "",
      summary: ev.summary || "",
      outcomes: ev.outcomes || "",
      secrets: ev.secrets || "",
      notes: ev.notes || "",
      imageUrl: ev.imageUrl || "",
      color: ev.color || ""
    });
  });

  (plotDoc.adventures || []).forEach((adv, idx) => {
    if (!adv || !String(adv.title || "").trim()) return;
    const sDate = normalizeDatePart(adv.startDate);
    const eDate = normalizeDatePart(adv.endDate);
    if (!hasAnyDateInput(sDate) && !hasAnyDateInput(eDate)) return;
    rawItems.push({
      id: `quest-${idx}`,
      codexId: `event-${idx}`,
      source: "quest",
      sourceIndex: idx,
      title: String(adv.title || "").trim(),
      eventCategory: adv.eventCategory || "milestone",
      isAge: isAgeCategory(adv.eventCategory),
      startDate: sDate,
      endDate: eDate,
      location: adv.startLocation || "",
      keyFigures: adv.keyNpcs || "",
      factionsInvolved: "",
      causes: adv.plotHook || "",
      summary: adv.description || adv.plotHook || "",
      outcomes: adv.loot || "",
      secrets: "",
      notes: adv.notes || "",
      imageUrl: adv.battleMapUrl || "",
      color: ""
    });
  });

  const scale = computeCalendarScale(rawItems);
  const enriched = rawItems.map((item) => ({
    ...item,
    catMeta: getTimelineCategoryMeta(item.eventCategory),
    chronology: resolveEventChronology(item, scale)
  }));

  enriched.sort((a, b) => {
    const cmpStart = compareCustomDates(a.chronology.start, b.chronology.start);
    if (cmpStart !== 0) return cmpStart;
    const cmpEnd = compareCustomDates(a.chronology.end, b.chronology.end);
    if (cmpEnd !== 0) return cmpEnd;
    return a.title.localeCompare(b.title);
  });

  return { entries: enriched, scale };
}

/**
 * Returns all non-Age events whose date span overlaps with or falls inside an Age's span,
 * sorted strictly by Year -> Month Number -> Day Number.
 */
export function getEventsInAge(ageEntry, allEntries = []) {
  if (!ageEntry?.chronology?.isDated) return [];
  const aStart = ageEntry.chronology.start;
  const aEnd = ageEntry.chronology.end;

  return allEntries
    .filter((ev) => {
      if (!ev || ev.id === ageEntry.id) return false;
      if (ev.isAge) return false;
      if (!ev.chronology?.isDated) return false;
      const eStart = ev.chronology.start;
      const eEnd = ev.chronology.end;
      // Overlaps or falls inside [aStart, aEnd]
      return compareCustomDates(eStart, aEnd) <= 0 && compareCustomDates(eEnd, aStart) >= 0;
    })
    .sort((a, b) => {
      const c = compareCustomDates(a.chronology.start, b.chronology.start);
      return c !== 0 ? c : a.title.localeCompare(b.title);
    });
}

/**
 * Returns all Ages whose span contains or overlaps the given Event, sorted chronologically.
 */
export function getAgesForEvent(eventEntry, allEntries = []) {
  if (!eventEntry?.chronology?.isDated || eventEntry.isAge) return [];
  const eStart = eventEntry.chronology.start;
  const eEnd = eventEntry.chronology.end;

  return allEntries
    .filter((age) => {
      if (!age || age.id === eventEntry.id || !age.isAge) return false;
      if (!age.chronology?.isDated) return false;
      return (
        compareCustomDates(eStart, age.chronology.end) <= 0 &&
        compareCustomDates(eEnd, age.chronology.start) >= 0
      );
    })
    .sort((a, b) => compareCustomDates(a.chronology.start, b.chronology.start));
}

/**
 * Computes oldest start coordinate and newest end coordinate across all dated entries.
 */
export function computeTimelineBounds(entries = []) {
  const dated = entries.filter((e) => e.chronology?.isDated);
  if (dated.length === 0) {
    return { hasDated: false, minVal: 0, maxVal: 1, span: 1, oldestEntry: null, newestEntry: null };
  }

  let minVal = Infinity;
  let maxVal = -Infinity;
  let oldestEntry = dated[0];
  let newestEntry = dated[0];

  dated.forEach((e) => {
    if (e.chronology.startVal < minVal) {
      minVal = e.chronology.startVal;
      oldestEntry = e;
    }
    if (e.chronology.endVal > maxVal) {
      maxVal = e.chronology.endVal;
      newestEntry = e;
    }
  });

  const rawSpan = maxVal - minVal;
  return {
    hasDated: true,
    minVal,
    maxVal,
    span: rawSpan > 0 ? rawSpan : 1,
    isSinglePoint: rawSpan === 0,
    oldestEntry,
    newestEntry
  };
}

/**
 * Escapes HTML entities safely.
 */
function esc(str) {
  if (str == null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Renders a reusable Beginning Date & End Date (Month / Day / Year) + Event Category form block.
 * `prefix` namespaces input IDs/data attributes cleanly across Codex, Timeline, and Quests.
 */
export function renderEventDateFormHtml({
  prefix = "tl",
  eventCategory = "event",
  startDate = {},
  endDate = {},
  compact = false,
  showCategory = true
} = {}) {
  const s = normalizeDatePart(startDate);
  const e = normalizeDatePart(endDate);
  const inputCls = compact
    ? "w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-amber-500"
    : "w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500";

  return `
    <div class="space-y-3" data-event-date-group="${esc(prefix)}">
      ${
        showCategory
          ? `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label class="block text-[11px] font-bold uppercase tracking-wider text-amber-200 mb-1">
                  Event Category
                </label>
                <select id="${esc(prefix)}-event-category" data-tl-field="eventCategory" class="${inputCls}">
                  ${TIMELINE_EVENT_CATEGORIES.map(
                    (cat) => `
                    <option value="${cat.id}" ${eventCategory === cat.id ? "selected" : ""}>
                      ${esc(cat.label)}
                    </option>
                  `
                  ).join("")}
                </select>
              </div>
              <div class="text-[11px] text-slate-400 leading-snug">
                Choose <strong class="text-purple-300">Age (Era / Period)</strong> to group every event that falls within its date span inside its Codex dossier.
              </div>
            </div>
          `
          : ""
      }

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <!-- Beginning Date -->
        <div class="p-3 rounded-xl bg-slate-950/65 border border-slate-800/90 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <i data-lucide="calendar" class="w-3.5 h-3.5"></i>
              <span>Beginning Date</span>
            </span>
            <span class="text-[10px] text-slate-500">Year → Month # → Day</span>
          </div>
          <div class="grid grid-cols-12 gap-2">
            <div class="col-span-6">
              <label class="block text-[10px] font-semibold text-slate-400 mb-0.5">Month (# + Name)</label>
              <input type="text" id="${esc(prefix)}-start-month" data-tl-field="startMonth"
                value="${esc(s.month)}" placeholder="e.g., 1 Alturiak" class="${inputCls}" />
            </div>
            <div class="col-span-3">
              <label class="block text-[10px] font-semibold text-slate-400 mb-0.5">Day</label>
              <input type="text" inputmode="numeric" id="${esc(prefix)}-start-day" data-tl-field="startDay"
                value="${esc(s.day)}" placeholder="14" class="${inputCls} text-center" />
            </div>
            <div class="col-span-3">
              <label class="block text-[10px] font-semibold text-slate-400 mb-0.5">Year</label>
              <input type="text" inputmode="numeric" id="${esc(prefix)}-start-year" data-tl-field="startYear"
                value="${esc(s.year)}" placeholder="1492" class="${inputCls} text-center" />
            </div>
          </div>
        </div>

        <!-- End Date -->
        <div class="p-3 rounded-xl bg-slate-950/65 border border-slate-800/90 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <i data-lucide="calendar-check" class="w-3.5 h-3.5"></i>
              <span>End Date</span>
            </span>
            <button type="button" data-copy-start-date="${esc(prefix)}"
              class="text-[10px] text-amber-300 hover:underline font-semibold">
              Same as Start
            </button>
          </div>
          <div class="grid grid-cols-12 gap-2">
            <div class="col-span-6">
              <label class="block text-[10px] font-semibold text-slate-400 mb-0.5">Month (# + Name)</label>
              <input type="text" id="${esc(prefix)}-end-month" data-tl-field="endMonth"
                value="${esc(e.month)}" placeholder="e.g., 1 Alturiak" class="${inputCls}" />
            </div>
            <div class="col-span-3">
              <label class="block text-[10px] font-semibold text-slate-400 mb-0.5">Day</label>
              <input type="text" inputmode="numeric" id="${esc(prefix)}-end-day" data-tl-field="endDay"
                value="${esc(e.day)}" placeholder="14" class="${inputCls} text-center" />
            </div>
            <div class="col-span-3">
              <label class="block text-[10px] font-semibold text-slate-400 mb-0.5">Year</label>
              <input type="text" inputmode="numeric" id="${esc(prefix)}-end-year" data-tl-field="endYear"
                value="${esc(e.year)}" placeholder="1492" class="${inputCls} text-center" />
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Wires the "Same as Start" button for any rendered `renderEventDateFormHtml` container.
 */
export function wireCopyStartDateButtons(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll("[data-copy-start-date]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prefix = btn.getAttribute("data-copy-start-date");
      const sM = rootEl.querySelector(`#${prefix}-start-month`);
      const sD = rootEl.querySelector(`#${prefix}-start-day`);
      const sY = rootEl.querySelector(`#${prefix}-start-year`);
      const eM = rootEl.querySelector(`#${prefix}-end-month`);
      const eD = rootEl.querySelector(`#${prefix}-end-day`);
      const eY = rootEl.querySelector(`#${prefix}-end-year`);
      if (eM && sM) {
        eM.value = sM.value;
        eM.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (eD && sD) {
        eD.value = sD.value;
        eD.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (eY && sY) {
        eY.value = sY.value;
        eY.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
  });
}
