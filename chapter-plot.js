// chapter-plot.js
// Dedicated interactive workbook for Phase I: Premise & Story Arcs (Plot & Adventures).
// Includes the Daggerheart Campaign Frame Studio (custom frames + Core Rulebook scaffolds,
// collapsible section cards, live Countdown Clocks, Session Zero Q&A board, and Frame Map),
// The Core Conflict, Story Arc Overview, Quests & Encounter Maps with a numbered Act/Quest
// stepper, and Story Scratchpad.

import { createEntity, updateEntity } from "./firebase-manager.js";
import {
  loadChapterDataWithDraft,
  getChapterStatusMeta,
  wireChapterDraftLifecycle
} from "./state.js";
import { isDaggerheart, DAGGERHEART_CAMPAIGN_FRAMES } from "./system-rulesets.js";
import { renderEventDateFormHtml, wireCopyStartDateButtons } from "./timeline-utils.js";

export const PLOT_TABS = [
  { id: "central-tension", label: "The Core Conflict", icon: "flame" },
  { id: "adventures", label: "Quests & Encounter Maps", icon: "swords" }
];

export const DAGGERHEART_PLOT_TABS = [
  { id: "campaign-frame", label: "Campaign Frame", icon: "sparkles" },
  { id: "central-tension", label: "The Core Conflict", icon: "flame" },
  { id: "adventures", label: "Quests & Encounter Maps", icon: "swords" }
];

let activePlotTab = "central-tension";
let selectedAdventureIndex = 0;
let showFrameTemplatesDrawer = false;

const collapsedFrameCards = {
  identity: false,
  principles: false,
  clocks: false,
  sessionZero: true,
  frameMap: true
};

function getDefaultPlotData() {
  return {
    // Daggerheart Campaign Frame Fields
    framePresetId: "custom",
    frameName: "",
    frameComplexity: 1,
    framePitch: "",
    frameToneFeel: "",
    frameThemes: "",
    frameTouchstones: "",
    framePlayerPrinciples: "",
    frameGmPrinciples: "",
    frameHeritageGuidance: "",
    frameDistinctions: "",
    frameIncitingIncident: "",
    frameCustomMechanics: "",
    frameClocks: [],
    frameSessionZero: [
      { question: "What tie binds your character to our starting location or patron?", heroName: "", answer: "" },
      { question: "What rumor have you heard about the encroaching threat?", heroName: "", answer: "" }
    ],
    frameMapUrl: "",
    frameMapLandmarks: "",
    frameNotes: "",

    // Core Conflict / Central Tension
    apocalypticEvent: "",
    eventCause: "",
    eventMotivation: "",
    howToStop: "",
    escalationPlotPoints: "",

    // Story Arc Synopsis (now merged into Core Conflict)
    centralTensionSynopsis: "",

    // Quests & Adventures
    adventures: [],

    // Core Conflict Notes (preserves legacy Story Scratchpad notes)
    miscNotes: ""
  };
}

let pendingFocusAdventureTitle = false;

function createBlankAdventure() {
  return {
    title: "",
    startLocation: "",
    playerLevel: "",
    experiencePts: "",
    keyNpcs: "",
    plotHook: "",
    battlesEnemiesXp: "",
    loot: "",
    description: "",
    battleMapUrl: "",
    eventCategory: "milestone",
    startDate: { month: "", day: "", year: "" },
    endDate: { month: "", day: "", year: "" },
    notes: ""
  };
}

export function renderPlotChapter(paneContainer, state, options = {}) {
  const dhMode = isDaggerheart(state);
  const tabList = dhMode ? DAGGERHEART_PLOT_TABS : PLOT_TABS;

  if (options.activeSectionId) {
    activePlotTab =
      options.activeSectionId === "synopsis" || options.activeSectionId === "misc-notes"
        ? "central-tension"
        : options.activeSectionId;
  }
  if (!tabList.some((t) => t.id === activePlotTab)) {
    activePlotTab = tabList[0].id;
  }

  const { campId, existingDoc, isDirty, data } = loadChapterDataWithDraft(
    state,
    "plot-adventures",
    getDefaultPlotData()
  );
  const settingData = state.entities.find((e) => e.type === "campaign-setting")?.systemData || {};

  // Seamless migration if older Daggerheart Frame fields were entered in campaign-setting
  if (dhMode) {
    if (!data.framePitch && settingData.dhFramePitch) data.framePitch = settingData.dhFramePitch;
    if (!data.frameToneFeel && settingData.dhFrameToneFeel) data.frameToneFeel = settingData.dhFrameToneFeel;
    if (!data.frameThemes && settingData.dhFrameThemes) data.frameThemes = settingData.dhFrameThemes;
    if (!data.frameTouchstones && settingData.dhFrameTouchstones) data.frameTouchstones = settingData.dhFrameTouchstones;
    if (!data.frameDistinctions && settingData.dhFrameDistinctions) data.frameDistinctions = settingData.dhFrameDistinctions;
    if (!data.frameIncitingIncident && settingData.dhFrameIncitingIncident) data.frameIncitingIncident = settingData.dhFrameIncitingIncident;
    if (!data.frameCustomMechanics && settingData.dhFrameMechanics) data.frameCustomMechanics = settingData.dhFrameMechanics;
  }

  if (!Array.isArray(data.adventures)) data.adventures = [];
  if (!Array.isArray(data.frameClocks)) data.frameClocks = [];
  if (!Array.isArray(data.frameSessionZero)) data.frameSessionZero = [];

  if (selectedAdventureIndex >= data.adventures.length) {
    selectedAdventureIndex = Math.max(0, data.adventures.length - 1);
  }

  const currentSection =
    tabList.find((t) => t.id === activePlotTab) || tabList[0];
  const statusMeta = getChapterStatusMeta(existingDoc, isDirty);

  paneContainer.innerHTML = `
    <!-- Chapter & Active Section Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 mb-6 border-b border-slate-800">
      <div class="flex items-start gap-3">
        <div class="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center shrink-0 mt-0.5">
          <i data-lucide="${currentSection.icon}" class="w-5 h-5 text-indigo-400"></i>
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h1 class="text-xl font-bold text-white">${escapeHtml(currentSection.label)}</h1>
            <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-950/80 text-indigo-300 border border-indigo-800/50">
              Phase I • Premise &amp; Story Arcs${dhMode ? " • Daggerheart" : ""}
            </span>
          </div>
          <p class="text-slate-400 text-xs sm:text-sm mt-1">
            ${
              dhMode && activePlotTab === "campaign-frame"
                ? "Craft your custom Daggerheart Campaign Frame—or load a Chapter 5 scaffold—with Pitch, Table Principles, Countdown Clocks, and Session Zero Q&A."
                : "Shape your campaign's central conflict, dramatic turning points, and session-ready quest hooks."
            }
          </p>
        </div>
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <span id="plot-save-status" class="${statusMeta.className}">
          ${statusMeta.text}
        </span>
        <button id="save-plot-btn" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-xs font-medium transition shadow-lg shadow-indigo-600/20">
          <i data-lucide="save" class="w-4 h-4"></i> Save Story
        </button>
      </div>
    </div>

    <!-- Active Section Content -->
    <div class="space-y-6 flex-1">
      ${renderPlotTabContent(activePlotTab, data, state)}
    </div>
  `;

  const statusEl = paneContainer.querySelector("#plot-save-status");
  const draftLifecycle = wireChapterDraftLifecycle({
    paneContainer,
    campId,
    chapterType: "plot-adventures",
    data,
    statusEl,
    collectFn: collectPlotForm,
    initialDirty: isDirty
  });

  wirePlotControls(paneContainer, state, existingDoc, data, campId, draftLifecycle);

  // Save to Firestore
  paneContainer.querySelector("#save-plot-btn").addEventListener("click", async () => {
    collectPlotForm(paneContainer, data);
    statusEl.textContent = "Saving...";
    statusEl.className = "text-xs text-amber-400";

    const summary = [
      data.frameName && `Frame: ${data.frameName}`,
      data.apocalypticEvent && `Conflict: ${data.apocalypticEvent}`,
      data.adventures.length > 0 && `Quests: ${data.adventures.map((a) => a.title || "Untitled").join(", ")}`
    ]
      .filter(Boolean)
      .join(" | ") || "Plot and Adventures";

    try {
      if (existingDoc && existingDoc.id) {
        await updateEntity(existingDoc.id, {
          title: "Plot and Adventures",
          content: summary,
          systemData: data
        });
      } else {
        await createEntity({
          type: "plot-adventures",
          title: "Plot and Adventures",
          content: summary,
          systemData: data
        });
      }
      statusEl.textContent = "Saved to cloud";
      statusEl.className = "text-xs text-emerald-400";
    } catch (err) {
      statusEl.textContent = "Save failed";
      statusEl.className = "text-xs text-rose-400";
    }
  });
}

function renderPlotTabContent(tabId, data, state) {
  switch (tabId) {
    case "campaign-frame":
      return renderCampaignFrameTab(data, state);

    case "central-tension":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
          ${renderField(
            "apocalypticEvent",
            "What Is the Central Conflict or Looming Crisis?",
            "Describe the overarching war, curse, vanishing monarch, waking titan, or creeping disaster threatening the realm (define your main villain in Villains & Threats)...",
            data.apocalypticEvent,
            4
          )}

          ${renderField(
            "howToStop",
            "How Can the Heroes Turn the Tide?",
            "Lost relics, fragile alliances, a hidden weakness, or a ritual that must be interrupted before time runs out...",
            data.howToStop,
            3
          )}

          ${renderField(
            "escalationPlotPoints",
            "Escalating Warning Signs & Turning Points",
            "1. Early rumor or omen in Session 1...\n2. Mid-campaign escalation if unchecked...\n3. Point of no return...",
            data.escalationPlotPoints,
            4
          )}

          ${renderField(
            "centralTensionSynopsis",
            "Story Arc & Narrative Outline",
            "Act I: The Opening Hook...\nAct II: Rising Complications & Faction Clashes...\nAct III: The Climax...",
            data.centralTensionSynopsis,
            6
          )}

          <div class="pt-3 border-t border-slate-800/80">
            ${renderField(
              "miscNotes",
              "Notes:",
              "Additional story hooks, foreshadowing clues, cliffhangers, or twists...",
              data.miscNotes,
              3
            )}
          </div>
        </div>
      `;

    case "adventures":
      return renderAdventuresTab(data);

    default:
      return "";
  }
}

function renderCampaignFrameTab(data, state) {
  const complexity = Math.max(1, Math.min(4, Number(data.frameComplexity) || 1));
  const clocks = Array.isArray(data.frameClocks) ? data.frameClocks : [];
  const sessionZero = Array.isArray(data.frameSessionZero) ? data.frameSessionZero : [];
  const partyHeroes =
    state.entities.find((e) => e.type === "character-sheets")?.systemData?.characters || [];

  const complexityLabels = {
    1: "◆ Low Complexity — Light custom flavor over standard Daggerheart rules",
    2: "◆◆ Moderate — Adds 1–2 custom clocks, resource pools, or travel twists",
    3: "◆◆◆ High — Significant new campaign mechanics & environmental pressures",
    4: "◆◆◆◆ Extensive — Overhauls combat/rest structures or multi-part boss systems"
  };

  const renderFrameSectionCard = (key, icon, title, subtitle, innerHtml, rightControlsHtml = "") => {
    const isCollapsed = Boolean(collapsedFrameCards[key]);
    return `
      <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5">
        <div class="flex items-center justify-between gap-3 ${isCollapsed ? "" : "pb-3.5 mb-4 border-b border-slate-800"}">
          <button type="button" data-frame-collapse="${key}" class="rpg-collapse-toggle flex-1 min-w-0">
            <div class="flex items-center gap-2 min-w-0">
              <i data-lucide="${icon}" class="w-4 h-4 text-amber-400 shrink-0"></i>
              <h3 class="text-sm font-bold text-white truncate">${escapeHtml(title)}</h3>
              ${subtitle ? `<span class="hidden lg:inline text-xs text-slate-400 truncate">— ${escapeHtml(subtitle)}</span>` : ""}
            </div>
            <span class="text-xs text-slate-400 inline-flex items-center gap-1 shrink-0 ml-2">
              <span>${isCollapsed ? "Expand" : "Collapse"}</span>
              <i data-lucide="${isCollapsed ? "chevron-down" : "chevron-up"}" class="w-4 h-4"></i>
            </span>
          </button>
          ${rightControlsHtml}
        </div>
        ${isCollapsed ? "" : `<div class="space-y-4">${innerHtml}</div>`}
      </div>
    `;
  };

  return `
    <!-- Section 1: Frame Pitch, Title, Tone & Touchstones -->
    ${renderFrameSectionCard(
      "identity",
      "sparkles",
      "1. Frame Pitch, Tone & Touchstones",
      "Core hook and genre feel",
      `
        ${
          showFrameTemplatesDrawer
            ? `
              <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-900/50 border border-slate-800/80 rounded-lg p-3">
                <span class="text-xs text-slate-300">Load a Chapter 5 Campaign Frame scaffold or reset to blank:</span>
                <div class="flex items-center gap-2 flex-wrap">
                  <select id="frame-scaffold-select"
                    class="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400">
                    ${DAGGERHEART_CAMPAIGN_FRAMES.map(
                      (f) =>
                        `<option value="${f.id}" ${(data.framePresetId || "custom") === f.id ? "selected" : ""}>${escapeHtml(
                          f.id === "custom" ? "Custom Frame (Blank Slate)" : `${f.name} (${"◆".repeat(f.complexity)})`
                        )}</option>`
                    ).join("")}
                  </select>
                  <button type="button" id="apply-frame-scaffold-btn"
                    class="rpg-btn-secondary text-xs px-3 py-1.5 rounded-lg font-semibold text-amber-200 transition">
                    Load Selected
                  </button>
                  <button type="button" id="clear-custom-frame-btn"
                    class="text-xs bg-slate-900/80 hover:bg-slate-800 text-slate-300 px-3 py-1.5 rounded-lg border border-slate-700/80 transition">
                    New Blank Frame
                  </button>
                </div>
              </div>
            `
            : ""
        }

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div class="lg:col-span-7">
            <label class="block text-xs font-semibold uppercase tracking-wider text-amber-200/90 mb-1.5">
              Campaign Frame Title
            </label>
            <input type="text" data-plot-field="frameName" value="${escapeHtml(data.frameName || "")}"
              placeholder="e.g., Ashes of the Sky-Vault, The Clockwork Reach, or your custom Frame title..."
              class="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-amber-400" />
          </div>

          <div class="lg:col-span-5">
            <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Frame Complexity Rating
            </label>
            <div class="flex items-center gap-2">
              ${[1, 2, 3, 4]
                .map(
                  (lvl) => `
                <button type="button" data-frame-complexity="${lvl}"
                  class="frame-complexity-btn flex-1 py-2 px-2 rounded-lg text-xs font-bold border transition ${
                    complexity === lvl
                      ? "bg-amber-500/20 border-amber-400/80 text-amber-200"
                      : "bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white"
                  }">
                  ${"◆".repeat(lvl)}
                </button>
              `
                )
                .join("")}
            </div>
            <p class="text-[11px] text-slate-400 mt-1">${complexityLabels[complexity]}</p>
          </div>
        </div>

        ${renderField(
          "framePitch",
          "The Pitch (Read Aloud to Players Before Session Zero)",
          "A punchy 2–3 sentence hook explaining what this world feels like, what threatens it, and why the heroes are drawn into the adventure...",
          data.framePitch,
          3
        )}

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${renderField(
            "frameToneFeel",
            "Tone & Feel",
            "e.g., Hopeful, Swashbuckling, Mythic, Grim, Cozy, Eerie, Kinetic...",
            data.frameToneFeel,
            2
          )}
          ${renderField(
            "frameThemes",
            "Core Themes",
            "e.g., Found family, healing corrupted land, loyalty vs. conscience...",
            data.frameThemes,
            2
          )}
        </div>

        ${renderField(
          "frameTouchstones",
          "Touchstones (Media Inspiration)",
          "e.g., Princess Mononoke, The Witcher, Shadow of the Colossus, Arcane...",
          data.frameTouchstones,
          2
        )}
      `,
      `
        <button type="button" id="toggle-frame-templates-btn"
          title="Load a Chapter 5 Campaign Frame scaffold or reset to blank"
          class="text-[11px] px-2.5 py-1 rounded-lg bg-slate-900/75 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-amber-200 inline-flex items-center gap-1.5 transition shrink-0">
          <i data-lucide="layout-template" class="w-3.5 h-3.5 text-amber-300"></i>
          <span>Templates</span>
          <i data-lucide="${showFrameTemplatesDrawer ? "chevron-up" : "chevron-down"}" class="w-3 h-3 opacity-75"></i>
        </button>
      `
    )}

    <!-- Section 2: Table Principles, Heritage & World Distinctions -->
    ${renderFrameSectionCard(
      "principles",
      "compass",
      "2. Table Principles, Heritage & World Truths",
      "Player & GM principles, Communities, Ancestries & custom mechanics",
      `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          ${renderField(
            "framePlayerPrinciples",
            "Player Principles",
            "How should players lean into this Frame? (e.g., Protect the frontier, celebrate meals together, take bold faction stances...)",
            data.framePlayerPrinciples,
            3
          )}
          ${renderField(
            "frameGmPrinciples",
            "GM Principles",
            "How will you bring this Frame to life? (e.g., Make the wilds feel reactive, give every faction sympathetic leaders, advance clocks between sessions...)",
            data.frameGmPrinciples,
            3
          )}
          ${renderField(
            "frameHeritageGuidance",
            "Communities & Ancestries in This Frame",
            "How do Daggerheart's Communities (Highborne, Wildborne, Underborne...) and Ancestries (Clank, Fungril, Drakona...) exist in this world?",
            data.frameHeritageGuidance,
            3
          )}
          ${renderField(
            "frameDistinctions",
            "World Distinctions & Truths",
            "Unique rules of magic, gods, technology, geography, or daily survival in this Campaign Frame...",
            data.frameDistinctions,
            3
          )}
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          ${renderField(
            "frameIncitingIncident",
            "The Inciting Incident (Session 1 Launch)",
            "What dramatic event launches Session 1 and binds the party together right out of the gate?",
            data.frameIncitingIncident,
            3
          )}
          ${renderField(
            "frameCustomMechanics",
            "Custom Frame Mechanics & Special Rules",
            "Write any custom Frame rules here—Corruption tracks, Cooking/Crafting bonuses, Soul-Pyres, or custom Hope/Fear spends...",
            data.frameCustomMechanics,
            3
          )}
        </div>
      `
    )}

    <!-- Section 3: Live Campaign Frame Countdown Clocks -->
    ${renderFrameSectionCard(
      "clocks",
      "clock",
      `3. Frame Countdown Clocks (${clocks.length})`,
      "Synced live with your Encounter & Spotlight Board",
      clocks.length === 0
        ? `<p class="text-xs text-slate-400">No countdown clocks yet. Click "+ Add Clock" to track creeping threats, rituals, or faction timers.</p>`
        : `<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${clocks
              .map((clk, cIdx) => {
                const segs = Math.max(4, Math.min(12, Number(clk.segments) || 6));
                const filled = Math.max(0, Math.min(segs, Number(clk.filled) || 0));
                return `
                  <div class="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <input type="text" data-clock-idx="${cIdx}" data-clock-field="name" value="${escapeHtml(clk.name || "")}"
                        placeholder="Clock Name (e.g., Blight Encroachment)"
                        class="flex-1 px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-white" />
                      <select data-clock-idx="${cIdx}" data-clock-field="segments"
                        class="clock-seg-select px-2 py-1 bg-slate-950 border border-slate-800 rounded text-[11px] text-amber-300 font-semibold">
                        ${[4, 6, 8, 10, 12]
                          .map((n) => `<option value="${n}" ${segs === n ? "selected" : ""}>${n} Segs</option>`)
                          .join("")}
                      </select>
                      <button type="button" data-del-clock="${cIdx}" class="del-frame-clock-btn text-slate-500 hover:text-rose-400 p-1">
                        <i data-lucide="x" class="w-3.5 h-3.5"></i>
                      </button>
                    </div>

                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        ${Array.from({ length: segs }, (_, sIdx) => {
                          const isFilled = sIdx < filled;
                          const nextVal = isFilled && sIdx + 1 === filled ? sIdx : sIdx + 1;
                          return `
                            <button type="button" data-clock-idx="${cIdx}" data-clock-set="${nextVal}"
                              class="clock-pip-btn w-6 h-6 rounded-md text-[11px] font-bold border transition ${
                                isFilled
                                  ? "bg-amber-500 border-amber-300 text-slate-950"
                                  : "bg-slate-950 border-slate-700 text-slate-400 hover:border-slate-500"
                              }" title="Set Clock to ${nextVal}/${segs}">
                              ${sIdx + 1}
                            </button>
                          `;
                        }).join("")}
                      </div>
                      <span class="text-xs font-bold text-amber-300">${filled} / ${segs}</span>
                    </div>

                    <input type="text" data-clock-idx="${cIdx}" data-clock-field="notes" value="${escapeHtml(clk.notes || "")}"
                      placeholder="What triggers this clock, and what happens when it fills?"
                      class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-[11px] text-slate-200" />
                  </div>
                `;
              })
              .join("")}
          </div>`,
      `<button type="button" id="add-frame-clock-btn"
        class="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold shrink-0">
        <i data-lucide="plus" class="w-3.5 h-3.5"></i> Add Clock
      </button>`
    )}

    <!-- Section 4: Interactive Session Zero Q&A Board -->
    ${renderFrameSectionCard(
      "sessionZero",
      "message-square-plus",
      `4. Session Zero Questions & Party Ties (${sessionZero.length})`,
      "Collaborative worldbuilding prompts answered by players",
      sessionZero.length === 0
        ? `<p class="text-xs text-slate-400">No Session Zero questions yet. Click "+ Add Question" to create prompts for your players.</p>`
        : `<div class="space-y-3">
            ${sessionZero
              .map(
                (item, qIdx) => `
              <div class="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                <div class="flex items-start justify-between gap-2">
                  <div class="flex-1 grid grid-cols-1 md:grid-cols-12 gap-2.5">
                    <div class="md:col-span-8">
                      <label class="block text-[10px] font-bold uppercase text-indigo-400 mb-1">Question #${qIdx + 1}</label>
                      <input type="text" data-s0-idx="${qIdx}" data-s0-field="question" value="${escapeHtml(item.question || "")}"
                        placeholder="Ask a player a leading worldbuilding question..."
                        class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs font-semibold text-white" />
                    </div>
                    <div class="md:col-span-4">
                      <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Answered By (Hero / Player)</label>
                      <input type="text" list="frame-hero-list-${qIdx}" data-s0-idx="${qIdx}" data-s0-field="heroName"
                        value="${escapeHtml(item.heroName || "")}" placeholder="Hero or Player name..."
                        class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-amber-200" />
                      <datalist id="frame-hero-list-${qIdx}">
                        ${partyHeroes
                          .map((h) => `<option value="${escapeHtml(h.characterName || "")}"></option>`)
                          .join("")}
                      </datalist>
                    </div>
                  </div>
                  <button type="button" data-del-s0="${qIdx}" class="del-s0-btn text-slate-500 hover:text-rose-400 p-1 mt-4">
                    <i data-lucide="x" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
                <textarea data-s0-idx="${qIdx}" data-s0-field="answer" rows="2"
                  placeholder="Record the player's answer and any new NPCs, factions, or locations they invented..."
                  class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-slate-100">${escapeHtml(item.answer || "")}</textarea>
              </div>
            `
              )
              .join("")}
          </div>`,
      `<button type="button" id="add-s0-question-btn"
        class="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold shrink-0">
        <i data-lucide="plus" class="w-3.5 h-3.5"></i> Add Question
      </button>`
    )}

    <!-- Section 5: Campaign Frame Map & Discovered Landmarks -->
    ${renderFrameSectionCard(
      "frameMap",
      "map",
      "5. Frame Map & Discovered Landmarks",
      "Optional regional map and player-named locations",
      `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div class="lg:col-span-6 space-y-2">
            <label class="block text-xs font-semibold text-slate-300">Frame Map Image URL (Optional)</label>
            <input type="url" data-plot-field="frameMapUrl" value="${escapeHtml(data.frameMapUrl || "")}"
              placeholder="https://... (Paste your Campaign Frame map or blank fill-in map link)"
              class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white" />
            <div id="frame-map-preview" class="border border-dashed border-slate-700 rounded-xl bg-slate-900/60 p-3 text-center">
              ${
                data.frameMapUrl
                  ? `<img src="${escapeHtml(data.frameMapUrl)}" alt="Campaign Frame Map" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" />`
                  : `<p class="text-xs text-slate-500 py-5">Paste a Campaign Frame map URL above to preview it here.</p>`
              }
            </div>
          </div>
          <div class="lg:col-span-6">
            ${renderField(
              "frameMapLandmarks",
              "Map Legend & Player-Named Landmarks",
              "Record regions, beacons, ruins, and landmarks named collaboratively during Session Zero and play...",
              data.frameMapLandmarks,
              6
            )}
          </div>
        </div>
      `
    )}
    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5">
      ${renderField(
        "frameNotes",
        "Notes:",
        "Additional Campaign Frame notes, house rules, or table reminders...",
        data.frameNotes,
        3
      )}
    </div>
  `;
}

function renderAdventuresTab(data) {
  const adventures = data.adventures || [];
  const isStarterDraft = adventures.length === 0;
  const activeAdv = isStarterDraft ? createBlankAdventure() : adventures[selectedAdventureIndex] || adventures[0];

  return `
    <!-- Quest-by-Quest Prompt Header & Add Button -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
      <div>
        <h3 class="text-sm font-bold text-white">What is a quest or adventure in your campaign?</h3>
        <p class="text-xs text-slate-400 mt-0.5">
          Start by sketching one quest or act below—add more quests, hooks, and battle maps as your story unfolds.
        </p>
      </div>
      <button type="button" id="add-adventure-btn"
        class="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium transition shrink-0">
        <i data-lucide="plus" class="w-4 h-4"></i>
        <span>Add Another Quest</span>
      </button>
    </div>

    ${
      adventures.length > 0
        ? `
          <!-- Numbered Quest / Act Progression Track -->
          <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div class="flex items-center gap-1.5 flex-wrap">
              ${adventures
                .map(
                  (adv, i) => `
                <button type="button" data-adv-idx="${i}" class="select-adv-btn px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                    i === selectedAdventureIndex
                      ? "bg-indigo-600 text-white shadow"
                      : "bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-700"
                  }">
                  <span class="opacity-75">#${i + 1}</span>
                  <span>${escapeHtml(adv.title || `Quest #${i + 1}`)}</span>
                </button>
              `
                )
                .join("")}
            </div>

            ${
              adventures.length > 1
                ? `<div class="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                    <button type="button" id="prev-adventure-step-btn" ${selectedAdventureIndex <= 0 ? "disabled" : ""}
                      class="rpg-btn-secondary text-xs px-2.5 py-1 rounded disabled:opacity-40">
                      ← Prev
                    </button>
                    <button type="button" id="next-adventure-step-btn" ${selectedAdventureIndex >= adventures.length - 1 ? "disabled" : ""}
                      class="rpg-btn-secondary text-xs px-2.5 py-1 rounded disabled:opacity-40">
                      Next →
                    </button>
                  </div>`
                : ""
            }
          </div>
        `
        : ""
    }

    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-800 pb-3">
        <div class="flex-1">
          <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">
            Quest / Act Title
          </label>
          <input type="text" data-adv-field="title" value="${escapeHtml(activeAdv.title || "")}"
            placeholder="e.g., Act One: The Merchant Cart, Shadows Over Oakhaven"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
        </div>
        ${
          !isStarterDraft
            ? `
              <button type="button" id="delete-adventure-btn"
                class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-1.5 rounded border border-slate-800 hover:border-rose-800/60 transition self-start sm:self-end shrink-0">
                Remove Quest
              </button>
            `
            : ""
        }
      </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-900/50 border border-slate-800 rounded-xl p-3.5">
                    <div>
                      <label class="block text-[11px] font-semibold text-slate-400 mb-1">Starting Location</label>
                      <input type="text" data-adv-field="startLocation" value="${escapeHtml(activeAdv.startLocation || "")}"
                        placeholder="e.g., Oakhaven Tavern"
                        class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
                    </div>
                    <div>
                      <label class="block text-[11px] font-semibold text-slate-400 mb-1">Recommended Level / Tier</label>
                      <input type="text" data-adv-field="playerLevel" value="${escapeHtml(activeAdv.playerLevel || "")}"
                        placeholder="e.g., Level 1 (Tier 1)"
                        class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
                    </div>
                    <div>
                      <label class="block text-[11px] font-semibold text-slate-400 mb-1">Milestone / XP</label>
                      <input type="text" data-adv-field="experiencePts" value="${escapeHtml(activeAdv.experiencePts || "")}"
                        placeholder="e.g., Milestone • Act 1"
                        class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-amber-300" />
                    </div>
                    <div>
                      <label class="block text-[11px] font-semibold text-slate-400 mb-1">Key NPCs Involved</label>
                      <input type="text" data-adv-field="keyNpcs" value="${escapeHtml(activeAdv.keyNpcs || "")}"
                        placeholder="Patron, rival, guide..."
                        class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
                    </div>
                  </div>

                  <details class="p-3 rounded-xl bg-slate-900/55 border border-slate-800/90" ${
                    activeAdv.startDate?.year || activeAdv.endDate?.year ? "open" : ""
                  }>
                    <summary class="cursor-pointer text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center justify-between gap-2 select-none">
                      <span class="inline-flex items-center gap-1.5">
                        <i data-lucide="calendar-clock" class="w-3.5 h-3.5"></i>
                        <span>Timeline Dates (Optional — Auto-plots on Interactive Timeline)</span>
                      </span>
                      <span class="text-[10px] text-slate-400 font-normal">Click to expand</span>
                    </summary>
                    <div class="mt-3">
                      ${renderEventDateFormHtml({
                        prefix: "questtl",
                        eventCategory: activeAdv.eventCategory || "milestone",
                        startDate: activeAdv.startDate || {},
                        endDate: activeAdv.endDate || {},
                        compact: true,
                        showCategory: true
                      })}
                    </div>
                  </details>

                  <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div class="space-y-4">
                      <div>
                        <label class="block text-xs font-semibold text-slate-300 mb-1.5">Plot Hook &amp; Opening Scene</label>
                        <textarea data-adv-field="plotHook" rows="4"
                          placeholder="What draws the party in, and what happens in the opening moment?"
                          class="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.plotHook || "")}</textarea>
                      </div>

                      <div>
                        <label class="block text-xs font-semibold text-slate-300 mb-1.5">Encounters, Adversaries &amp; Hazards</label>
                        <textarea data-adv-field="battlesEnemiesXp" rows="4"
                          placeholder="List combat encounters, skill challenges, or environmental hazards..."
                          class="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.battlesEnemiesXp || "")}</textarea>
                      </div>

                      <div>
                        <label class="block text-xs font-semibold text-slate-300 mb-1.5">Rewards, Loot &amp; Clues</label>
                        <textarea data-adv-field="loot" rows="3"
                          placeholder="Treasure, magic items, gold, allies gained, or clues pointing to the next arc..."
                          class="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.loot || "")}</textarea>
                      </div>
                    </div>

                    <div class="space-y-4">
                      <div>
                        <label class="block text-xs font-semibold text-slate-300 mb-1.5">Scene Walkthrough &amp; GM Notes</label>
                        <textarea data-adv-field="description" rows="8"
                          placeholder="Key locations, NPC dialogue prompts, branching choices, and secrets to reveal..."
                          class="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.description || "")}</textarea>
                      </div>

                      <div class="space-y-2">
                        <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                          Quest / Encounter Map URL (Optional)
                        </label>
                        <input type="url" data-adv-field="battleMapUrl" value="${escapeHtml(activeAdv.battleMapUrl || "")}"
                          placeholder="https://... (Paste a battle map or dungeon layout image URL)"
                          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
                        <div id="adventure-map-preview" class="border border-dashed border-slate-700 rounded-xl bg-slate-900/60 p-3 text-center">
                          ${
                            activeAdv.battleMapUrl
                              ? `<img src="${escapeHtml(activeAdv.battleMapUrl)}" alt="Quest Map" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" />`
                              : `<p class="text-xs text-slate-500 py-5">Paste a battle map URL above to preview it here.</p>`
                          }
                        </div>
                      </div>
                    </div>
                  </div>

                  <div class="pt-3 border-t border-slate-800/80">
                    <label class="block text-xs font-semibold text-slate-300 mb-1.5">Notes:</label>
                    <textarea data-adv-field="notes" rows="3"
                      placeholder="Additional notes, secrets, or reminders for this quest..."
                      class="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.notes || "")}</textarea>
                  </div>
                </div>
  `;
}

function wirePlotControls(paneContainer, state, existingDoc, data, campId, draftLifecycle) {
  const rerenderWithLocalData = (mutated = true) => {
    draftLifecycle?.persistLocalBeforeRerender(mutated);
    renderPlotChapter(paneContainer, state);
    if (window.lucide) window.lucide.createIcons();
  };

  // Collapsible Campaign Frame cards
  paneContainer.querySelectorAll("[data-frame-collapse]").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectPlotForm(paneContainer, data);
      const key = btn.getAttribute("data-frame-collapse");
      collapsedFrameCards[key] = !collapsedFrameCards[key];
      rerenderWithLocalData(false);
    });
  });

  // Toggle Campaign Frame Templates drawer
  paneContainer.querySelector("#toggle-frame-templates-btn")?.addEventListener("click", () => {
    collectPlotForm(paneContainer, data);
    showFrameTemplatesDrawer = !showFrameTemplatesDrawer;
    if (showFrameTemplatesDrawer) {
      collapsedFrameCards.identity = false;
    }
    rerenderWithLocalData(false);
  });

  // Load selected Daggerheart Campaign Frame scaffold
  paneContainer.querySelector("#apply-frame-scaffold-btn")?.addEventListener("click", () => {
    collectPlotForm(paneContainer, data);
    const chosenId = paneContainer.querySelector("#frame-scaffold-select")?.value || "custom";
    const scaffold = DAGGERHEART_CAMPAIGN_FRAMES.find((f) => f.id === chosenId);
    if (!scaffold) return;

    data.framePresetId = scaffold.id;
    data.frameName = scaffold.id === "custom" ? "" : scaffold.name;
    data.frameComplexity = scaffold.complexity || 1;
    data.framePitch = scaffold.pitch || "";
    data.frameToneFeel = scaffold.toneFeel || "";
    data.frameThemes = scaffold.themes || "";
    data.frameTouchstones = scaffold.touchstones || "";
    data.framePlayerPrinciples = scaffold.playerPrinciples || "";
    data.frameGmPrinciples = scaffold.gmPrinciples || "";
    data.frameHeritageGuidance = scaffold.heritageGuidance || "";
    data.frameDistinctions = scaffold.distinctions || "";
    data.frameIncitingIncident = scaffold.incitingIncident || "";
    data.frameCustomMechanics = scaffold.customMechanics || "";
    data.frameClocks = JSON.parse(JSON.stringify(scaffold.clocks || []));
    data.frameSessionZero = JSON.parse(JSON.stringify(scaffold.sessionZeroQuestions || []));
    showFrameTemplatesDrawer = false;
    rerenderWithLocalData();
  });

  // Reset to blank Custom Frame
  paneContainer.querySelector("#clear-custom-frame-btn")?.addEventListener("click", () => {
    const blank = getDefaultPlotData();
    data.framePresetId = "custom";
    data.frameName = "";
    data.frameComplexity = 1;
    data.framePitch = "";
    data.frameToneFeel = "";
    data.frameThemes = "";
    data.frameTouchstones = "";
    data.framePlayerPrinciples = "";
    data.frameGmPrinciples = "";
    data.frameHeritageGuidance = "";
    data.frameDistinctions = "";
    data.frameIncitingIncident = "";
    data.frameCustomMechanics = "";
    data.frameClocks = [];
    data.frameSessionZero = blank.frameSessionZero;
    data.frameMapUrl = "";
    data.frameMapLandmarks = "";
    showFrameTemplatesDrawer = false;
    rerenderWithLocalData();
  });

  // Complexity diamond buttons
  paneContainer.querySelectorAll(".frame-complexity-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectPlotForm(paneContainer, data);
      data.frameComplexity = Number(btn.getAttribute("data-frame-complexity")) || 1;
      rerenderWithLocalData();
    });
  });

  // Countdown Clocks controls
  paneContainer.querySelector("#add-frame-clock-btn")?.addEventListener("click", () => {
    collectPlotForm(paneContainer, data);
    if (!Array.isArray(data.frameClocks)) data.frameClocks = [];
    data.frameClocks.push({
      name: `Countdown Clock #${data.frameClocks.length + 1}`,
      segments: 6,
      filled: 0,
      notes: ""
    });
    collapsedFrameCards.clocks = false;
    rerenderWithLocalData();
  });

  paneContainer.querySelectorAll(".del-frame-clock-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-del-clock"));
      collectPlotForm(paneContainer, data);
      data.frameClocks.splice(idx, 1);
      rerenderWithLocalData();
    });
  });

  paneContainer.querySelectorAll(".clock-pip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-clock-idx"));
      const nextVal = Number(btn.getAttribute("data-clock-set")) || 0;
      collectPlotForm(paneContainer, data);
      if (data.frameClocks[idx]) {
        data.frameClocks[idx].filled = nextVal;
        rerenderWithLocalData();
      }
    });
  });

  paneContainer.querySelectorAll(".clock-seg-select").forEach((sel) => {
    sel.addEventListener("change", () => {
      const idx = Number(sel.getAttribute("data-clock-idx"));
      collectPlotForm(paneContainer, data);
      if (data.frameClocks[idx]) {
        const newSegs = Number(sel.value) || 6;
        data.frameClocks[idx].segments = newSegs;
        data.frameClocks[idx].filled = Math.min(newSegs, Number(data.frameClocks[idx].filled) || 0);
        rerenderWithLocalData();
      }
    });
  });

  // Session Zero Q&A controls
  paneContainer.querySelector("#add-s0-question-btn")?.addEventListener("click", () => {
    collectPlotForm(paneContainer, data);
    if (!Array.isArray(data.frameSessionZero)) data.frameSessionZero = [];
    data.frameSessionZero.push({ question: "", heroName: "", answer: "" });
    collapsedFrameCards.sessionZero = false;
    rerenderWithLocalData();
  });

  paneContainer.querySelectorAll(".del-s0-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-del-s0"));
      collectPlotForm(paneContainer, data);
      data.frameSessionZero.splice(idx, 1);
      rerenderWithLocalData();
    });
  });

  // Frame Map live preview
  const frameMapInput = paneContainer.querySelector('[data-plot-field="frameMapUrl"]');
  const frameMapPreview = paneContainer.querySelector("#frame-map-preview");
  frameMapInput?.addEventListener("input", () => {
    const val = frameMapInput.value.trim();
    if (frameMapPreview) {
      if (val) {
        frameMapPreview.innerHTML = `<img src="${escapeHtml(val)}" alt="Campaign Frame Map" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" onerror="this.outerHTML='<p class=\\'text-xs text-rose-400 py-4\\'>Could not load image from that URL.</p>'" />`;
      } else {
        frameMapPreview.innerHTML = `<p class="text-xs text-slate-500 py-5">Paste a Campaign Frame map URL above to preview it here.</p>`;
      }
    }
  });

  if (pendingFocusAdventureTitle) {
    pendingFocusAdventureTitle = false;
    requestAnimationFrame(() => {
      const titleInput = paneContainer.querySelector('[data-adv-field="title"]');
      if (titleInput) {
        titleInput.focus();
        titleInput.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }

  // Quests & Adventures controls
  const handleAddAdventure = () => {
    collectPlotForm(paneContainer, data);
    data.adventures.push(createBlankAdventure());
    selectedAdventureIndex = data.adventures.length - 1;
    pendingFocusAdventureTitle = true;
    rerenderWithLocalData(true);
  };

  paneContainer.querySelector("#add-adventure-btn")?.addEventListener("click", handleAddAdventure);
  paneContainer.querySelector("#add-adventure-pill-btn")?.addEventListener("click", handleAddAdventure);

  paneContainer.querySelectorAll(".select-adv-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectPlotForm(paneContainer, data);
      selectedAdventureIndex = Number(btn.getAttribute("data-adv-idx")) || 0;
      rerenderWithLocalData(false);
    });
  });

  paneContainer.querySelector("#prev-adventure-step-btn")?.addEventListener("click", () => {
    if (selectedAdventureIndex > 0) {
      collectPlotForm(paneContainer, data);
      selectedAdventureIndex -= 1;
      rerenderWithLocalData(false);
    }
  });

  paneContainer.querySelector("#next-adventure-step-btn")?.addEventListener("click", () => {
    if (selectedAdventureIndex < data.adventures.length - 1) {
      collectPlotForm(paneContainer, data);
      selectedAdventureIndex += 1;
      rerenderWithLocalData(false);
    }
  });

  const delAdvBtn = paneContainer.querySelector("#delete-adventure-btn");
  delAdvBtn?.addEventListener("click", () => {
    if (delAdvBtn.dataset.armed !== "true") {
      delAdvBtn.dataset.armed = "true";
      delAdvBtn.textContent = "Click again to confirm";
      delAdvBtn.classList.add("text-rose-400", "border-rose-700");
      return;
    }
    data.adventures.splice(selectedAdventureIndex, 1);
    selectedAdventureIndex = Math.max(0, selectedAdventureIndex - 1);
    rerenderWithLocalData(true);
  });

  // Adventure Map live preview
  const advMapInput = paneContainer.querySelector('[data-adv-field="battleMapUrl"]');
  const advMapPreview = paneContainer.querySelector("#adventure-map-preview");
  advMapInput?.addEventListener("input", () => {
    const val = advMapInput.value.trim();
    if (advMapPreview) {
      if (val) {
        advMapPreview.innerHTML = `<img src="${escapeHtml(val)}" alt="Quest Map" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" onerror="this.outerHTML='<p class=\\'text-xs text-rose-400 py-4\\'>Could not load image from that URL.</p>'" />`;
      } else {
        advMapPreview.innerHTML = `<p class="text-xs text-slate-500 py-5">Paste a battle map URL above to preview it here.</p>`;
      }
    }
  });

  // Wire "Same as Start" button for Quest Timeline Dates
  wireCopyStartDateButtons(paneContainer);
}

function collectPlotForm(container, data) {
  container.querySelectorAll("[data-plot-field]").forEach((el) => {
    data[el.getAttribute("data-plot-field")] = el.value;
  });

  container.querySelectorAll("[data-clock-idx]").forEach((el) => {
    const idx = Number(el.getAttribute("data-clock-idx"));
    const field = el.getAttribute("data-clock-field");
    if (field && Array.isArray(data.frameClocks) && data.frameClocks[idx]) {
      data.frameClocks[idx][field] = field === "segments" ? Number(el.value) || 6 : el.value;
    }
  });

  container.querySelectorAll("[data-s0-idx]").forEach((el) => {
    const idx = Number(el.getAttribute("data-s0-idx"));
    const field = el.getAttribute("data-s0-field");
    if (field && Array.isArray(data.frameSessionZero) && data.frameSessionZero[idx]) {
      data.frameSessionZero[idx][field] = el.value;
    }
  });

  if (activePlotTab === "adventures") {
    const fieldEls = container.querySelectorAll("[data-adv-field]");
    if (fieldEls.length === 0) return;

    const readTimelineMeta = () => ({
      eventCategory: container.querySelector("#questtl-event-category")?.value || "milestone",
      startDate: {
        month: container.querySelector("#questtl-start-month")?.value.trim() || "",
        day: container.querySelector("#questtl-start-day")?.value.trim() || "",
        year: container.querySelector("#questtl-start-year")?.value.trim() || ""
      },
      endDate: {
        month: container.querySelector("#questtl-end-month")?.value.trim() || "",
        day: container.querySelector("#questtl-end-day")?.value.trim() || "",
        year: container.querySelector("#questtl-end-year")?.value.trim() || ""
      }
    });

    if (data.adventures[selectedAdventureIndex]) {
      fieldEls.forEach((el) => {
        const aField = el.getAttribute("data-adv-field");
        data.adventures[selectedAdventureIndex][aField] = el.value;
      });
      if (container.querySelector("#questtl-start-year")) {
        const tlMeta = readTimelineMeta();
        data.adventures[selectedAdventureIndex].eventCategory = tlMeta.eventCategory;
        data.adventures[selectedAdventureIndex].startDate = tlMeta.startDate;
        data.adventures[selectedAdventureIndex].endDate = tlMeta.endDate;
      }
    } else {
      const draftEntry = createBlankAdventure();
      let hasAnyContent = false;
      fieldEls.forEach((el) => {
        const aField = el.getAttribute("data-adv-field");
        draftEntry[aField] = el.value;
        if (String(el.value || "").trim().length > 0) {
          hasAnyContent = true;
        }
      });
      if (container.querySelector("#questtl-start-year")) {
        const tlMeta = readTimelineMeta();
        draftEntry.eventCategory = tlMeta.eventCategory;
        draftEntry.startDate = tlMeta.startDate;
        draftEntry.endDate = tlMeta.endDate;
        if (tlMeta.startDate.year || tlMeta.endDate.year) hasAnyContent = true;
      }
      if (hasAnyContent) {
        data.adventures.push(draftEntry);
        selectedAdventureIndex = data.adventures.length - 1;
      }
    }
  }
}

function renderField(fieldName, label, placeholder, value, rows = 3) {
  return `
    <div>
      <label class="block text-xs font-semibold text-slate-300 mb-1.5">${escapeHtml(label)}</label>
      <textarea data-plot-field="${fieldName}" rows="${rows}" placeholder="${escapeHtml(placeholder)}"
        class="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(value)}</textarea>
    </div>
  `;
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
