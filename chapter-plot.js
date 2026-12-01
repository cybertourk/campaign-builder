// chapter-plot.js
// Dedicated interactive workbook for Chapter 2: Plot and Adventures.
// Renders the active section selected from the vertical nested sidebar in ui-campaign.js.

import { createEntity, updateEntity } from "./firebase-manager.js";
import { isDaggerheart, DAGGERHEART_CAMPAIGN_FRAMES } from "./system-rulesets.js";

export const PLOT_TABS = [
  { id: "central-tension", label: "The Core Conflict", icon: "flame" },
  { id: "synopsis", label: "Story Arc Overview", icon: "file-text" },
  { id: "adventures", label: "Quests & Encounter Maps", icon: "swords" },
  { id: "misc-notes", label: "Story Scratchpad", icon: "sticky-note" }
];

export const DAGGERHEART_PLOT_TABS = [
  { id: "campaign-frame", label: "Campaign Frame", icon: "sparkles" },
  ...PLOT_TABS
];

let activePlotTab = "central-tension";
let selectedAdventureIndex = 0;

function getDefaultPlotData() {
  return {
    // Daggerheart Campaign Frame (Custom or Scaffolded)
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

    // Central Tension of the World
    apocalypticEvent: "",
    eventCause: "",
    eventMotivation: "",
    howToStop: "",
    escalationPlotPoints: "",

    // Central Tension Synopsis
    centralTensionSynopsis: "",

    // Repeatable Adventure Sheets + Dungeon Battle Maps
    adventures: [],

    // Misc Notes
    miscNotes: ""
  };
}

export function renderPlotChapter(paneContainer, state, options = {}) {
  const dhMode = isDaggerheart(state);
  const tabList = dhMode ? DAGGERHEART_PLOT_TABS : PLOT_TABS;

  if (options.activeSectionId) {
    activePlotTab = options.activeSectionId;
  } else if (!tabList.some((t) => t.id === activePlotTab)) {
    activePlotTab = tabList[0].id;
  }

  const existingDoc = state.entities.find((e) => e.type === "plot-adventures");
  const settingData = state.entities.find((e) => e.type === "campaign-setting")?.systemData || {};
  const data = {
    ...getDefaultPlotData(),
    ...(existingDoc?.systemData || {})
  };

  // Backwards-compatible hydration from legacy campaign-setting dhFrame* fields if blank
  if (!data.framePitch && settingData.dhFramePitch) data.framePitch = settingData.dhFramePitch;
  if (!data.frameToneFeel && settingData.dhFrameToneFeel) data.frameToneFeel = settingData.dhFrameToneFeel;
  if (!data.frameThemes && settingData.dhFrameThemes) data.frameThemes = settingData.dhFrameThemes;
  if (!data.frameTouchstones && settingData.dhFrameTouchstones) data.frameTouchstones = settingData.dhFrameTouchstones;
  if (!data.frameDistinctions && settingData.dhFrameDistinctions) data.frameDistinctions = settingData.dhFrameDistinctions;
  if (!data.frameIncitingIncident && settingData.dhFrameIncitingIncident) {
    data.frameIncitingIncident = settingData.dhFrameIncitingIncident;
  }
  if (!data.frameCustomMechanics && settingData.dhFrameMechanics) {
    data.frameCustomMechanics = settingData.dhFrameMechanics;
  }

  if (!Array.isArray(data.adventures)) data.adventures = [];
  if (!Array.isArray(data.frameClocks)) data.frameClocks = [];
  if (!Array.isArray(data.frameSessionZero)) data.frameSessionZero = [];

  if (selectedAdventureIndex >= data.adventures.length) {
    selectedAdventureIndex = Math.max(0, data.adventures.length - 1);
  }

  const currentSection =
    tabList.find((t) => t.id === activePlotTab) || tabList[0];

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
              Phase I • Premise & Story Arcs${dhMode ? " • Daggerheart" : ""}
            </span>
          </div>
          <p class="text-slate-400 text-xs sm:text-sm mt-1">
            ${
              activePlotTab === "campaign-frame"
                ? "Build your own custom Daggerheart Campaign Frame—or start from a Core Rulebook scaffold and tailor every principle, clock, and Session Zero question."
                : "Start with what makes your campaign exciting right now: the central conflict, key turning points, and first quests."
            }
          </p>
        </div>
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <span id="plot-save-status" class="text-xs text-slate-400">
          ${existingDoc ? "All changes saved" : "Not saved yet"}
        </span>
        <button id="save-plot-btn" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-xs font-medium transition shadow-lg shadow-indigo-600/20">
          <i data-lucide="save" class="w-4 h-4"></i> Save Story
        </button>
      </div>
    </div>

    <!-- Active Section Body -->
    <div id="plot-tab-body" class="space-y-6 flex-1">
      ${renderPlotTabContent(activePlotTab, data, state)}
    </div>
  `;

  // Preserve unsaved edits in memory when switching vertical sections in the sidebar
  const sidebarSectionBtns = document.querySelectorAll('.chapter-section-btn[data-chapter-id="plot-adventures"]');
  sidebarSectionBtns.forEach((btn) => {
    btn.addEventListener(
      "click",
      () => {
        collectPlotForm(paneContainer, data);
        if (existingDoc) {
          existingDoc.systemData = data;
        }
      },
      { capture: true }
    );
  });

  // Unsaved indicator
  const statusEl = paneContainer.querySelector("#plot-save-status");
  paneContainer.querySelectorAll("input, textarea, select").forEach((el) => {
    const ev = el.tagName === "SELECT" ? "change" : "input";
    el.addEventListener(ev, () => {
      statusEl.textContent = "Unsaved changes";
      statusEl.className = "text-xs text-amber-400";
    });
  });

  if (activePlotTab === "campaign-frame") {
    wireCampaignFrameControls(paneContainer, state, existingDoc, data);
  } else if (activePlotTab === "adventures") {
    wireAdventureControls(paneContainer, state, existingDoc, data);
  }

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
      .join(" | ");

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
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-5">
          <div class="border-b border-slate-800 pb-3">
            <h3 class="text-sm font-bold text-white">The Core Conflict</h3>
            <p class="text-xs text-slate-400 mt-0.5">Don't worry about the whole world yet—just define the main threat or tension pulling the heroes into action.</p>
          </div>

          ${renderField(
            "apocalypticEvent",
            "What Major Crisis or Upheaval Is Threatening the Realm?",
            "e.g., A spreading arcane blight, a looming border war, a vanished monarch, or an awakening ancient power...",
            data.apocalypticEvent,
            3
          )}

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderField(
              "eventCause",
              "Who or What Is Driving This Crisis?",
              "A ruthless warlord, a secret cabal, a broken ancient seal, or a desperate faction...",
              data.eventCause,
              3
            )}
            ${renderField(
              "eventMotivation",
              "What Do They Want, and Why Now?",
              "Vengeance, survival, ideological zeal, stolen magic, or reclaiming a lost homeland...",
              data.eventMotivation,
              3
            )}
          </div>

          ${renderField(
            "howToStop",
            "How Can the Party Turn the Tide?",
            "Forging fragile alliances, recovering lost relics, exposing a conspiracy, or interrupting a ritual...",
            data.howToStop,
            3
          )}

          <div class="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-2">
            <label class="block text-xs font-semibold text-white">
              Escalation Beats (If the Heroes Don't Intervene)
            </label>
            <p class="text-[11px] text-slate-400">
              Jot down 3–4 escalating milestones showing how the threat grows if left unchecked.
            </p>
            <textarea data-plot-field="escalationPlotPoints" rows="6"
              placeholder="1. First warning sign / rumor...&#10;2. Escalation milestone...&#10;3. Point of no return...&#10;4. Climax / Final confrontation..."
              class="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(data.escalationPlotPoints)}</textarea>
          </div>
        </div>
      `;

    case "synopsis":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
          <h3 class="text-sm font-bold text-white">Story Arc Overview</h3>
          <p class="text-xs text-slate-400">Sketch the broad acts, potential twists, and overarching narrative of your campaign.</p>
          ${renderField(
            "centralTensionSynopsis",
            "Campaign Narrative Overview",
            "Outline Act I, Act II, and the endgame climax—leaving plenty of room for player choices...",
            data.centralTensionSynopsis,
            16
          )}
        </div>
      `;

    case "adventures":
      return renderAdventuresTab(data);

    case "misc-notes":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
          <h3 class="text-sm font-bold text-white flex items-center gap-2">
            <i data-lucide="sticky-note" class="w-4 h-4 text-amber-400"></i> Story Scratchpad
          </h3>
          <p class="text-xs text-slate-400">Save side-quest sparks, alternate plot twists, pacing reminders, or clues for future sessions.</p>
          ${renderField(
            "miscNotes",
            "Miscellaneous Story & Quest Notes",
            "Write any extra plot hooks, rumors, or adventure ideas here...",
            data.miscNotes,
            12
          )}
        </div>
      `;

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

  return `
    <!-- Custom Frame Builder & Starter Scaffold Loader -->
    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
        <div>
          <h3 class="text-sm font-bold text-white flex items-center gap-2">
            <i data-lucide="sparkles" class="w-4 h-4 text-amber-400"></i>
            Custom Frame Designer &amp; Core Scaffolds
          </h3>
          <p class="text-xs text-slate-400 mt-0.5">
            Fill out your own custom Campaign Frame from scratch, or load a starter scaffold from Chapter 5 to customize.
          </p>
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <select id="frame-scaffold-select"
            class="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-indigo-500">
            ${DAGGERHEART_CAMPAIGN_FRAMES.map(
              (f) =>
                `<option value="${f.id}" ${(data.framePresetId || "custom") === f.id ? "selected" : ""}>${escapeHtml(
                  f.id === "custom" ? "Custom Frame (Blank Slate)" : `${f.name} (${"◆".repeat(f.complexity)})`
                )}</option>`
            ).join("")}
          </select>
          <button type="button" id="apply-frame-scaffold-btn"
            class="text-xs bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg font-semibold transition">
            Load Selected
          </button>
          <button type="button" id="clear-custom-frame-btn"
            class="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg border border-slate-700 transition">
            New Blank Frame
          </button>
        </div>
      </div>

      <!-- Frame Title & Complexity Rating -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <div class="lg:col-span-7">
          <label class="block text-xs font-semibold uppercase tracking-wider text-indigo-400 mb-1.5">
            Campaign Frame Title
          </label>
          <input type="text" data-plot-field="frameName" value="${escapeHtml(data.frameName || "")}"
            placeholder="e.g., Ashes of the Sky-Vault, The Clockwork Reach, or your custom Frame title..."
            class="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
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
                    ? "bg-amber-500/25 border-amber-400 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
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

      <!-- Pitch, Tone, Themes & Touchstones -->
      ${renderField(
        "framePitch",
        "The Pitch (Read Aloud to Players Before Session Zero)",
        "A punchy 2–3 sentence hook explaining what this world feels like, what threatens it, and why the heroes are drawn into the adventure...",
        data.framePitch,
        3
      )}

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        ${renderField(
          "frameToneFeel",
          "Tone & Feel",
          "e.g., Hopeful, Swashbuckling, Mythic, Grim, Cozy, Eerie, Kinetic...",
          data.frameToneFeel,
          3
        )}
        ${renderField(
          "frameThemes",
          "Core Themes",
          "e.g., Found family, healing corrupted land, loyalty vs. conscience...",
          data.frameThemes,
          3
        )}
        ${renderField(
          "frameTouchstones",
          "Touchstones (Media Inspiration)",
          "e.g., Princess Mononoke, The Witcher, Shadow of the Colossus, Arcane...",
          data.frameTouchstones,
          3
        )}
      </div>
    </div>

    <!-- Player & GM Principles + Heritage & Distinctions -->
    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-5">
      <div class="border-b border-slate-800 pb-3">
        <h3 class="text-sm font-bold text-white">Table Principles, Heritage &amp; World Distinctions</h3>
        <p class="text-xs text-slate-400 mt-0.5">Define the shared expectations for players and GM, how Communities &amp; Ancestries fit, and what makes this setting unique.</p>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        ${renderField(
          "framePlayerPrinciples",
          "Player Principles",
          "How should players lean into this Frame? (e.g., Protect the frontier, celebrate meals together, take bold faction stances...)",
          data.framePlayerPrinciples,
          4
        )}
        ${renderField(
          "frameGmPrinciples",
          "GM Principles",
          "How will you bring this Frame to life? (e.g., Make the wilds feel reactive, give every faction sympathetic leaders, advance clocks between sessions...)",
          data.frameGmPrinciples,
          4
        )}
        ${renderField(
          "frameHeritageGuidance",
          "Communities & Ancestries in This Frame",
          "How do Daggerheart's Communities (Highborne, Wildborne, Underborne...) and Ancestries (Clank, Fungril, Drakona...) exist in this world?",
          data.frameHeritageGuidance,
          4
        )}
        ${renderField(
          "frameDistinctions",
          "World Distinctions & Truths",
          "Unique rules of magic, gods, technology, geography, or daily survival in this Campaign Frame...",
          data.frameDistinctions,
          4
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
    </div>

    <!-- Live Campaign Frame Countdown Clocks -->
    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h3 class="text-sm font-bold text-white flex items-center gap-2">
            <i data-lucide="clock" class="w-4 h-4 text-amber-400"></i>
            Custom Frame Countdown Clocks &amp; Trackers
          </h3>
          <p class="text-xs text-slate-400 mt-0.5">
            Create 4-, 6-, 8-, or 12-segment clocks for Blight spread, Rival Factions, or Titan marches—also synced to your live Encounter Board!
          </p>
        </div>
        <button type="button" id="add-frame-clock-btn"
          class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0">
          <i data-lucide="plus" class="w-4 h-4"></i> Add Countdown Clock
        </button>
      </div>

      ${
        clocks.length === 0
          ? `<p class="text-xs text-slate-400">No countdown clocks yet. Click "+ Add Countdown Clock" to track creeping threats, rituals, or faction timers.</p>`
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
            </div>`
      }
    </div>

    <!-- Interactive Session Zero Q&A Board -->
    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h3 class="text-sm font-bold text-white flex items-center gap-2">
            <i data-lucide="message-square-plus" class="w-4 h-4 text-indigo-400"></i>
            Session Zero Questions &amp; Collaborative Worldbuilding
          </h3>
          <p class="text-xs text-slate-400 mt-0.5">
            Write custom Session Zero questions for your players, tag which Hero answered each one, and save the lore they create.
          </p>
        </div>
        <button type="button" id="add-s0-question-btn"
          class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0">
          <i data-lucide="plus" class="w-4 h-4"></i> Add Question
        </button>
      </div>

      ${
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
            </div>`
      }
    </div>

    <!-- Campaign Frame Map & Player-Discovered Landmarks -->
    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
      <h3 class="text-sm font-bold text-white">Campaign Frame Map &amp; Discovered Landmarks</h3>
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
            8
          )}
        </div>
      </div>
    </div>
  `;
}

function wireCampaignFrameControls(paneContainer, state, existingDoc, data) {
  const rerenderWithLocalData = () => {
    const tempEntity = existingDoc
      ? { ...existingDoc, systemData: data }
      : { type: "plot-adventures", title: "Plot and Adventures", systemData: data };
    const otherEntities = state.entities.filter((e) => e.type !== "plot-adventures");
    renderPlotChapter(paneContainer, {
      ...state,
      entities: [tempEntity, ...otherEntities]
    });
    if (window.lucide) window.lucide.createIcons();
  };

  // Load selected scaffold or reset to blank custom frame
  paneContainer.querySelector("#apply-frame-scaffold-btn")?.addEventListener("click", () => {
    const selId = paneContainer.querySelector("#frame-scaffold-select")?.value || "custom";
    const preset = DAGGERHEART_CAMPAIGN_FRAMES.find((f) => f.id === selId);
    if (!preset) return;

    data.framePresetId = preset.id;
    data.frameName = preset.id === "custom" ? "" : preset.name;
    data.frameComplexity = preset.complexity;
    data.framePitch = preset.pitch;
    data.frameToneFeel = preset.toneFeel;
    data.frameThemes = preset.themes;
    data.frameTouchstones = preset.touchstones;
    data.framePlayerPrinciples = preset.playerPrinciples;
    data.frameGmPrinciples = preset.gmPrinciples;
    data.frameHeritageGuidance = preset.heritageGuidance;
    data.frameDistinctions = preset.distinctions;
    data.frameIncitingIncident = preset.incitingIncident;
    data.frameCustomMechanics = preset.customMechanics;
    data.frameClocks = JSON.parse(JSON.stringify(preset.clocks || []));
    data.frameSessionZero = JSON.parse(JSON.stringify(preset.sessionZeroQuestions || []));
    rerenderWithLocalData();
  });

  paneContainer.querySelector("#clear-custom-frame-btn")?.addEventListener("click", () => {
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
    data.frameSessionZero = [
      { question: "", heroName: "", answer: "" },
      { question: "", heroName: "", answer: "" }
    ];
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

  // Countdown Clocks
  paneContainer.querySelector("#add-frame-clock-btn")?.addEventListener("click", () => {
    collectPlotForm(paneContainer, data);
    if (!Array.isArray(data.frameClocks)) data.frameClocks = [];
    data.frameClocks.push({
      name: `Countdown Clock #${data.frameClocks.length + 1}`,
      segments: 6,
      filled: 0,
      notes: ""
    });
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

  paneContainer.querySelectorAll(".clock-seg-select").forEach((sel) => {
    sel.addEventListener("change", () => {
      collectPlotForm(paneContainer, data);
      rerenderWithLocalData();
    });
  });

  paneContainer.querySelectorAll(".clock-pip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectPlotForm(paneContainer, data);
      const idx = Number(btn.getAttribute("data-clock-idx"));
      const nextVal = Number(btn.getAttribute("data-clock-set")) || 0;
      if (data.frameClocks[idx]) {
        data.frameClocks[idx].filled = nextVal;
        rerenderWithLocalData();
      }
    });
  });

  // Session Zero Questions
  paneContainer.querySelector("#add-s0-question-btn")?.addEventListener("click", () => {
    collectPlotForm(paneContainer, data);
    if (!Array.isArray(data.frameSessionZero)) data.frameSessionZero = [];
    data.frameSessionZero.push({ question: "", heroName: "", answer: "" });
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

  // Live Frame Map preview
  const mapInput = paneContainer.querySelector('[data-plot-field="frameMapUrl"]');
  const mapPreview = paneContainer.querySelector("#frame-map-preview");
  mapInput?.addEventListener("input", () => {
    const val = mapInput.value.trim();
    if (mapPreview) {
      if (val) {
        mapPreview.innerHTML = `<img src="${escapeHtml(val)}" alt="Campaign Frame Map" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" onerror="this.outerHTML='<p class=\\'text-xs text-rose-400 py-4\\'>Could not load image from that URL.</p>'" />`;
      } else {
        mapPreview.innerHTML = `<p class="text-xs text-slate-500 py-5">Paste a Campaign Frame map URL above to preview it here.</p>`;
      }
    }
  });
}

function renderAdventuresTab(data) {
  const adventures = data.adventures || [];
  const activeAdv = adventures[selectedAdventureIndex] || null;

  return `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
      <div>
        <h3 class="text-sm font-bold text-white">Adventures & Dungeon Battle Maps</h3>
        <p class="text-xs text-slate-400">Plan individual quests, dungeons, encounters, loot, and attach battle maps.</p>
      </div>
      <button type="button" id="add-adventure-btn" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium transition shrink-0">
        <i data-lucide="plus" class="w-4 h-4"></i> Add Adventure
      </button>
    </div>

    ${
      adventures.length === 0
        ? `
          <div class="text-center py-12 border border-dashed border-slate-800 rounded-xl bg-slate-950/30">
            <i data-lucide="swords" class="w-8 h-8 text-slate-600 mx-auto mb-2"></i>
            <p class="text-sm font-medium text-slate-300">No Adventures Added Yet</p>
            <p class="text-xs text-slate-500 mt-1">Click "Add Adventure" to build an adventure sheet and dungeon battle map.</p>
          </div>
        `
        : `
          <!-- Adventure Selector Pills -->
          <div class="flex items-center gap-2 flex-wrap">
            ${adventures
              .map(
                (adv, i) => `
              <button type="button" data-adv-idx="${i}" class="select-adv-btn px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  i === selectedAdventureIndex
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700"
                }">
                ${escapeHtml(adv.title || `Adventure #${i + 1}`)}
              </button>
            `
              )
              .join("")}
          </div>

          ${
            activeAdv
              ? `
                <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-5">
                  <div class="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
                    <div class="flex-1">
                      <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">Adventure Title</label>
                      <input type="text" data-adv-field="title" value="${escapeHtml(activeAdv.title || "")}"
                        placeholder="e.g., The Sunken Vault of Vael"
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
                    </div>
                    <button type="button" id="delete-adventure-btn" class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-1.5 rounded border border-slate-800 hover:border-rose-800/60 transition self-end">
                      Remove Adventure
                    </button>
                  </div>

                  <!-- Top Metadata Row: Start Location, Player Level, Experience Pts -->
                  <div class="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div class="sm:col-span-6">
                      <label class="block text-xs font-semibold text-slate-300 mb-1">Start Location</label>
                      <input type="text" data-adv-field="startLocation" value="${escapeHtml(activeAdv.startLocation || "")}"
                        placeholder="Town, tavern, crossroads, or region..."
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
                    </div>
                    <div class="sm:col-span-3">
                      <label class="block text-xs font-semibold text-slate-300 mb-1">Player Level / Tier</label>
                      <input type="text" data-adv-field="playerLevel" value="${escapeHtml(activeAdv.playerLevel || "")}"
                        placeholder="e.g., Levels 3–5"
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
                    </div>
                    <div class="sm:col-span-3">
                      <label class="block text-xs font-semibold text-slate-300 mb-1">Experience Pts / Milestone</label>
                      <input type="text" data-adv-field="experiencePts" value="${escapeHtml(activeAdv.experiencePts || "")}"
                        placeholder="e.g., 2,500 XP / +1 Level"
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
                    </div>
                  </div>

                  <!-- Middle Grid: Key NPCs + Plot Hook -->
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label class="block text-xs font-semibold text-slate-300 mb-1">Key NPCs</label>
                      <textarea data-adv-field="keyNpcs" rows="4"
                        placeholder="Quest givers, patrons, rivals, prisoners..."
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.keyNpcs || "")}</textarea>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-300 mb-1">Plot Hook</label>
                      <textarea data-adv-field="plotHook" rows="4"
                        placeholder="How the party gets pulled into this adventure..."
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.plotHook || "")}</textarea>
                    </div>
                  </div>

                  <!-- Combat & Rewards Grid: Battles (Enemies / Experience Points) + Loot -->
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label class="block text-xs font-semibold text-slate-300 mb-1">Battles — Enemies / Experience Points</label>
                      <textarea data-adv-field="battlesEnemiesXp" rows="5"
                        placeholder="Encounter 1: 4x Cultists, 1x Acolyte (450 XP)&#10;Boss: Bone Naga (1,100 XP)..."
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.battlesEnemiesXp || "")}</textarea>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-300 mb-1">Loot</label>
                      <textarea data-adv-field="loot" rows="5"
                        placeholder="Gold, magic items, quest clues, deeds, boons..."
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.loot || "")}</textarea>
                    </div>
                  </div>

                  <!-- Description -->
                  <div>
                    <label class="block text-xs font-semibold text-slate-300 mb-1">Description</label>
                    <textarea data-adv-field="description" rows="6"
                      placeholder="Scene-by-scene walkthrough, dungeon rooms, traps, puzzles, and possible endings..."
                      class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.description || "")}</textarea>
                  </div>

                  <!-- Page 49: Dungeon Battle Map -->
                  <div class="pt-3 border-t border-slate-800/80 space-y-3">
                    <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Dungeon Battle Map Image URL (Optional)
                    </label>
                    <input type="url" data-adv-field="battleMapUrl" value="${escapeHtml(activeAdv.battleMapUrl || "")}"
                      placeholder="https://... (Paste a DungeonDraft, Inkarnate, or battle map image link)"
                      class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
                    <div id="adventure-map-preview" class="border border-dashed border-slate-700 rounded-xl bg-slate-900/60 p-3 text-center">
                      ${
                        activeAdv.battleMapUrl
                          ? `<img src="${escapeHtml(activeAdv.battleMapUrl)}" alt="Dungeon Battle Map" class="max-h-96 mx-auto rounded-lg border border-slate-700 object-contain" />`
                          : `<p class="text-xs text-slate-500 py-5">Paste a dungeon or encounter battle map URL above to preview it here.</p>`
                      }
                    </div>
                  </div>
                </div>
              `
              : ""
          }
        `
    }
  `;
}

function wireAdventureControls(paneContainer, state, existingDoc, data) {
  const rerenderWithLocalData = () => {
    const tempEntity = existingDoc
      ? { ...existingDoc, systemData: data }
      : { type: "plot-adventures", title: "Plot and Adventures", systemData: data };
    const otherEntities = state.entities.filter((e) => e.type !== "plot-adventures");
    renderPlotChapter(paneContainer, {
      ...state,
      entities: [tempEntity, ...otherEntities]
    });
    if (window.lucide) window.lucide.createIcons();
  };

  paneContainer.querySelector("#add-adventure-btn")?.addEventListener("click", () => {
    collectPlotForm(paneContainer, data);
    data.adventures.push({
      title: `Adventure ${data.adventures.length + 1}`,
      startLocation: "",
      playerLevel: "",
      experiencePts: "",
      keyNpcs: "",
      plotHook: "",
      battlesEnemiesXp: "",
      loot: "",
      description: "",
      battleMapUrl: ""
    });
    selectedAdventureIndex = data.adventures.length - 1;
    rerenderWithLocalData();
  });

  paneContainer.querySelectorAll(".select-adv-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectPlotForm(paneContainer, data);
      selectedAdventureIndex = Number(btn.getAttribute("data-adv-idx")) || 0;
      rerenderWithLocalData();
    });
  });

  const delBtn = paneContainer.querySelector("#delete-adventure-btn");
  delBtn?.addEventListener("click", () => {
    if (delBtn.dataset.armed !== "true") {
      delBtn.dataset.armed = "true";
      delBtn.textContent = "Click again to confirm";
      delBtn.classList.add("text-rose-400", "border-rose-700");
      return;
    }
    data.adventures.splice(selectedAdventureIndex, 1);
    selectedAdventureIndex = Math.max(0, selectedAdventureIndex - 1);
    rerenderWithLocalData();
  });

  const mapInput = paneContainer.querySelector('[data-adv-field="battleMapUrl"]');
  const mapPreview = paneContainer.querySelector("#adventure-map-preview");
  mapInput?.addEventListener("input", () => {
    const val = mapInput.value.trim();
    if (val) {
      mapPreview.innerHTML = `<img src="${escapeHtml(val)}" alt="Dungeon Battle Map" class="max-h-96 mx-auto rounded-lg border border-slate-700 object-contain" onerror="this.outerHTML='<p class=\\'text-xs text-rose-400 py-4\\'>Could not load image from that URL.</p>'" />`;
    } else {
      mapPreview.innerHTML = `<p class="text-xs text-slate-500 py-5">Paste a dungeon or encounter battle map URL above to preview it here.</p>`;
    }
  });
}

function collectPlotForm(container, data) {
  container.querySelectorAll("[data-plot-field]").forEach((el) => {
    const key = el.getAttribute("data-plot-field");
    data[key] = el.value;
  });

  if (activePlotTab === "campaign-frame") {
    container.querySelectorAll("[data-clock-idx][data-clock-field]").forEach((el) => {
      const idx = Number(el.getAttribute("data-clock-idx"));
      const field = el.getAttribute("data-clock-field");
      if (Array.isArray(data.frameClocks) && data.frameClocks[idx]) {
        data.frameClocks[idx][field] = field === "segments" ? Number(el.value) || 6 : el.value;
      }
    });

    container.querySelectorAll("[data-s0-idx][data-s0-field]").forEach((el) => {
      const idx = Number(el.getAttribute("data-s0-idx"));
      const field = el.getAttribute("data-s0-field");
      if (Array.isArray(data.frameSessionZero) && data.frameSessionZero[idx]) {
        data.frameSessionZero[idx][field] = el.value;
      }
    });
  }

  if (activePlotTab === "adventures" && data.adventures[selectedAdventureIndex]) {
    container.querySelectorAll("[data-adv-field]").forEach((el) => {
      const aField = el.getAttribute("data-adv-field");
      data.adventures[selectedAdventureIndex][aField] = el.value;
    });
  }
}

function renderField(fieldName, label, placeholder, value, rows = 3) {
  return `
    <div>
      <label class="block text-xs font-semibold text-slate-300 mb-1.5">${escapeHtml(label)}</label>
      <textarea data-plot-field="${fieldName}" rows="${rows}" placeholder="${escapeHtml(placeholder)}"
        class="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(value)}</textarea>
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
