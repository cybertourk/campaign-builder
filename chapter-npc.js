// chapter-npc.js
// Dedicated interactive workbook for Chapter 7: NPC (Pages 136–169+).
// Organized with clean pill sub-tabs (All Sections, Traits & Stats, Identity & Gear,
// Story & Backstory) and a spacious 2-column desktop layout for wide PC monitors.

import { createEntity, updateEntity } from "./firebase-manager.js";
import {
  loadChapterDataWithDraft,
  getChapterStatusMeta,
  wireChapterDraftLifecycle
} from "./state.js";
import {
  isDaggerheart,
  DAGGERHEART_TRAITS,
  DAGGERHEART_COMMUNITIES,
  DAGGERHEART_ANCESTRIES
} from "./system-rulesets.js";

export const NPC_TABS = [
  { id: "key-npcs", label: "Major Allies & Rivals", icon: "star" },
  { id: "minor-npcs", label: "Townsfolk & Contacts", icon: "user" }
];

let activeNpcTab = "key-npcs";
let activeNpcSubView = "all"; // 'all' | 'stats' | 'identity' | 'story'
let selectedKeyNpcIndex = 0;
let selectedMinorNpcIndex = 0;
let pendingFocusNpcName = false;

function createBlankNpc(kind = "key") {
  const entry = {
    name: "",
    imageUrl: "",
    strength: "",
    dexterity: "",
    constitution: "",
    intelligence: "",
    wisdom: "",
    charisma: "",
    dhTraits: {
      agility: "+0",
      strength: "+0",
      finesse: "+0",
      instinct: "+0",
      presence: "+0",
      knowledge: "+0"
    },
    dhDifficulty: "",
    dhThresholdMajor: "",
    dhThresholdSevere: "",
    dhHp: "",
    dhStress: "",
    dhCommunity: "",
    dhAncestry: "",
    dhExperiences: "",
    age: "",
    gender: "",
    race: "",
    alignment: "",
    profession: "",
    location: "",
    equipmentItems: "",
    appearance: "",
    languages: "",
    motivation: "",
    plotHook: "",
    personality: "",
    notes: ""
  };
  if (kind === "key") {
    entry.backstory = "";
  }
  return entry;
}

function getDefaultNpcData() {
  return {
    mainPlotNpcsNeeded: "",
    townNpcsNeeded: "",
    importantVsMinorNpcs: "",
    keyNpcs: [],
    minorNpcs: [],
    miscNotes: ""
  };
}

export function renderNpcChapter(paneContainer, state, options = {}) {
  if (options.activeSectionId) {
    activeNpcTab =
      options.activeSectionId === "npc-overview" || options.activeSectionId === "misc-notes"
        ? "key-npcs"
        : options.activeSectionId;
  }
  if (!NPC_TABS.some((t) => t.id === activeNpcTab)) {
    activeNpcTab = "key-npcs";
  }

  const dhMode = isDaggerheart(state);
  const { campId, existingDoc, isDirty, data } = loadChapterDataWithDraft(
    state,
    "npc",
    getDefaultNpcData()
  );
  if (!Array.isArray(data.keyNpcs)) data.keyNpcs = [];
  if (!Array.isArray(data.minorNpcs)) data.minorNpcs = [];

  if (selectedKeyNpcIndex >= data.keyNpcs.length) {
    selectedKeyNpcIndex = Math.max(0, data.keyNpcs.length - 1);
  }
  if (selectedMinorNpcIndex >= data.minorNpcs.length) {
    selectedMinorNpcIndex = Math.max(0, data.minorNpcs.length - 1);
  }

  const currentSection =
    NPC_TABS.find((t) => t.id === activeNpcTab) || NPC_TABS[0];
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
              Phase II • Cast of Characters${dhMode ? " • Daggerheart" : ""}
            </span>
          </div>
          <p class="text-slate-400 text-xs sm:text-sm mt-1">
            ${
              dhMode
                ? "Build your Daggerheart cast one character at a time—major patrons, rivals, and memorable locals with Traits, Heritage, and Experiences."
                : "Build your world's cast one character at a time—major plot-driving allies, rivals, and memorable locals."
            }
          </p>
        </div>
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <span id="npc-save-status" class="${statusMeta.className}">
          ${statusMeta.text}
        </span>
        <button id="save-npc-btn" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-xs font-medium transition shadow-lg shadow-indigo-600/20">
          <i data-lucide="save" class="w-4 h-4"></i> Save NPCs
        </button>
      </div>
    </div>

    <!-- Active Section Content -->
    <div class="space-y-6 flex-1">
      ${renderNpcTabContent(activeNpcTab, data, dhMode)}
    </div>
  `;

  const statusEl = paneContainer.querySelector("#npc-save-status");
  const draftLifecycle = wireChapterDraftLifecycle({
    paneContainer,
    campId,
    chapterType: "npc",
    data,
    statusEl,
    collectFn: collectNpcForm,
    initialDirty: isDirty
  });

  if (activeNpcTab === "key-npcs") {
    wireNpcListControls(paneContainer, state, existingDoc, data, "key", draftLifecycle, options);
  } else if (activeNpcTab === "minor-npcs") {
    wireNpcListControls(paneContainer, state, existingDoc, data, "minor", draftLifecycle, options);
  } else if (activeNpcTab === "npc-overview") {
    wireNpcOverviewShortcuts(paneContainer, state, data, draftLifecycle, options);
  }

  paneContainer.querySelector("#save-npc-btn").addEventListener("click", async () => {
    collectNpcForm(paneContainer, data);
    statusEl.textContent = "Saving...";
    statusEl.className = "text-xs text-amber-400";

    const summary = [
      data.keyNpcs.length > 0 && `Key NPCs: ${data.keyNpcs.map((n) => n.name || "Unnamed").join(", ")}`,
      data.minorNpcs.length > 0 && `Minor NPCs: ${data.minorNpcs.map((n) => n.name || "Unnamed").join(", ")}`
    ]
      .filter(Boolean)
      .join(" | ");

    try {
      if (existingDoc && existingDoc.id) {
        await updateEntity(existingDoc.id, {
          title: "NPCs",
          content: summary,
          systemData: data
        });
      } else {
        await createEntity({
          type: "npc",
          title: "NPCs",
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

function renderNpcTabContent(tabId, data, dhMode = false) {
  switch (tabId) {
    case "npc-overview": {
      const keyNpcs = data.keyNpcs || [];
      const minorNpcs = data.minorNpcs || [];
      const totalCount = keyNpcs.length + minorNpcs.length;
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
          <!-- Quick link to the character-by-character builders -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
            <div class="space-y-1.5 min-w-0">
              <div class="text-xs font-bold uppercase tracking-wider text-amber-200">
                Cast in Your World (${totalCount})
              </div>
              ${
                totalCount === 0
                  ? `<p class="text-xs text-slate-400">No NPCs created yet—add characters one at a time in <strong>Major Allies &amp; Rivals</strong> or <strong>Townsfolk &amp; Contacts</strong>.</p>`
                  : `<div class="flex items-center gap-1.5 flex-wrap">
                      ${keyNpcs
                        .map(
                          (n, i) => `
                        <button type="button" data-jump-npc-kind="key" data-jump-npc-idx="${i}"
                          class="overview-jump-npc-btn px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-900 border border-amber-500/40 text-amber-100 hover:border-amber-400 transition">
                          ★ ${escapeHtml(n.name || `Key NPC #${i + 1}`)}
                        </button>
                      `
                        )
                        .join("")}
                      ${minorNpcs
                        .map(
                          (n, i) => `
                        <button type="button" data-jump-npc-kind="minor" data-jump-npc-idx="${i}"
                          class="overview-jump-npc-btn px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-900 border border-slate-700/80 text-slate-200 hover:border-amber-400/70 transition">
                          ${escapeHtml(n.name || `Local NPC #${i + 1}`)}
                        </button>
                      `
                        )
                        .join("")}
                    </div>`
              }
            </div>
            <div class="flex items-center gap-2 flex-wrap shrink-0">
              <button type="button" id="overview-add-key-npc-btn"
                class="rpg-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold">
                <i data-lucide="plus" class="w-3.5 h-3.5 text-amber-300"></i>
                <span>Add Major NPC</span>
              </button>
              <button type="button" id="overview-add-minor-npc-btn"
                class="rpg-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold">
                <i data-lucide="plus" class="w-3.5 h-3.5 text-amber-300"></i>
                <span>Add Local NPC</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            ${renderField(
              "mainPlotNpcsNeeded",
              "Story Roles to Keep in Mind for the Main Plot (Optional)",
              "Jot down rough ideas for patrons, rivals, informants, or power brokers you might introduce later...",
              data.mainPlotNpcsNeeded,
              4
            )}

            ${renderField(
              "townNpcsNeeded",
              "Everyday Town & Road Roles to Keep Handy (Optional)",
              "e.g., Blacksmiths, tavern keepers, harbor masters, local guards, herbalists, priests...",
              data.townNpcsNeeded,
              4
            )}
          </div>

          ${renderField(
            "importantVsMinorNpcs",
            "Recurring Faces vs. One-Off Encounters (Optional)",
            "Optional notes on which characters anchor recurring scenes and which minor locals might unexpectedly rise to prominence...",
            data.importantVsMinorNpcs,
            4
          )}
        </div>
      `;
    }

    case "key-npcs":
      return renderNpcSheetEditor(data.keyNpcs, selectedKeyNpcIndex, "key", true, dhMode);

    case "minor-npcs":
      return renderNpcSheetEditor(data.minorNpcs, selectedMinorNpcIndex, "minor", false, dhMode);

    case "misc-notes":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-3">
          <h3 class="text-sm font-bold text-white flex items-center gap-2">
            <i data-lucide="sticky-note" class="w-4 h-4 text-amber-400"></i> NPCs — Misc Notes
          </h3>
          <p class="text-xs text-slate-400">Keep a quick name bank, voice/mannerism ideas, or improvised NPCs met during sessions.</p>
          ${renderField(
            "miscNotes",
            "Miscellaneous NPC Notes & Name Bank",
            "Write extra NPC names, quirks, voices, or relationship webs here...",
            data.miscNotes,
            12
          )}
        </div>
      `;

    default:
      return "";
  }
}

function renderNpcSheetEditor(npcList, selectedIdx, kind, includeBackstory, dhMode = false) {
  const isStarterDraft = npcList.length === 0;
  const activeNpc = isStarterDraft ? createBlankNpc(kind) : npcList[selectedIdx] || npcList[0];
  const labelSingular = kind === "key" ? "Key NPC" : "Local NPC";
  const dhTraits = activeNpc?.dhTraits || {
    agility: "+0",
    strength: "+0",
    finesse: "+0",
    instinct: "+0",
    presence: "+0",
    knowledge: "+0"
  };

  const showStats = activeNpcSubView === "all" || activeNpcSubView === "stats";
  const showIdentity = activeNpcSubView === "all" || activeNpcSubView === "identity";
  const showStory = activeNpcSubView === "all" || activeNpcSubView === "story";
  const isTwoColDesktop = activeNpcSubView === "all";

  const statsBlockHtml = dhMode
    ? `
      <div class="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-bold uppercase tracking-wider text-indigo-400">Daggerheart NPC Traits</span>
          <span class="text-[10px] text-slate-400">Reaction / Action Modifiers</span>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          ${DAGGERHEART_TRAITS.map(
            (tr) => `
            <div class="bg-slate-950/90 border border-slate-800 rounded-lg p-2 text-center">
              <label class="block text-xs font-bold uppercase tracking-wider text-amber-300">${tr.label}</label>
              <input type="text" data-npc-dh-trait="${tr.key}" value="${escapeHtml(dhTraits[tr.key] || "+0")}"
                placeholder="+0"
                class="w-full mt-1 px-2 py-1 bg-slate-900 border border-slate-800 rounded text-sm font-bold text-center text-white" />
              <div class="text-[9px] text-slate-400 mt-1 leading-tight">${tr.verbs}</div>
            </div>
          `
          ).join("")}
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-slate-900/50 border border-slate-800 rounded-xl p-3.5">
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Difficulty</label>
          <input type="text" data-npc-field="dhDifficulty" value="${escapeHtml(activeNpc?.dhDifficulty || "")}"
            placeholder="12"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-sky-300" />
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Major Thresh.</label>
          <input type="text" data-npc-field="dhThresholdMajor" value="${escapeHtml(activeNpc?.dhThresholdMajor || "")}"
            placeholder="6"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-amber-300" />
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Severe Thresh.</label>
          <input type="text" data-npc-field="dhThresholdSevere" value="${escapeHtml(activeNpc?.dhThresholdSevere || "")}"
            placeholder="12"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-rose-300" />
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Hit Points</label>
          <input type="text" data-npc-field="dhHp" value="${escapeHtml(activeNpc?.dhHp || "")}"
            placeholder="5"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-emerald-300" />
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Stress</label>
          <input type="text" data-npc-field="dhStress" value="${escapeHtml(activeNpc?.dhStress || "")}"
            placeholder="3"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-purple-300" />
        </div>
      </div>
    `
    : `
      <div class="grid grid-cols-3 sm:grid-cols-6 gap-2.5 bg-slate-900/70 border border-slate-800 rounded-xl p-3.5">
        ${[
          ["strength", "STR", "Strength"],
          ["dexterity", "DEX", "Dexterity"],
          ["constitution", "CON", "Constitution"],
          ["intelligence", "INT", "Intelligence"],
          ["wisdom", "WIS", "Wisdom"],
          ["charisma", "CHA", "Charisma"]
        ]
          .map(
            ([key, abbr, fullLabel]) => `
          <div class="text-center min-w-0">
            <label title="${fullLabel}" class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">${abbr}</label>
            <input type="text" data-npc-field="${key}" value="${escapeHtml(activeNpc?.[key] || "")}"
              placeholder="10 (+0)"
              class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm font-semibold text-center text-white" />
          </div>
        `
          )
          .join("")}
      </div>
    `;

  const identityBlockHtml = dhMode
    ? `
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Age</label>
          <input type="text" data-npc-field="age" value="${escapeHtml(activeNpc?.age || "")}"
            placeholder="e.g., 42"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Pronouns / Gender</label>
          <input type="text" data-npc-field="gender" value="${escapeHtml(activeNpc?.gender || "")}"
            placeholder="e.g., she/her, they/them"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Community (Heritage)</label>
          <input type="text" list="dh-npc-communities" data-npc-field="dhCommunity" value="${escapeHtml(activeNpc?.dhCommunity || "")}"
            placeholder="e.g., Highborne, Slyborne"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
          <datalist id="dh-npc-communities">
            ${DAGGERHEART_COMMUNITIES.map((c) => `<option value="${c}"></option>`).join("")}
          </datalist>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Ancestry (Heritage)</label>
          <input type="text" list="dh-npc-ancestries" data-npc-field="dhAncestry" value="${escapeHtml(activeNpc?.dhAncestry || activeNpc?.race || "")}"
            placeholder="e.g., Ribbet, Fungril, Elf"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
          <datalist id="dh-npc-ancestries">
            ${DAGGERHEART_ANCESTRIES.map((a) => `<option value="${a}"></option>`).join("")}
          </datalist>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Profession / Role</label>
          <input type="text" data-npc-field="profession" value="${escapeHtml(activeNpc?.profession || "")}"
            placeholder="e.g., Harbor Master"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Location</label>
          <input type="text" data-npc-field="location" value="${escapeHtml(activeNpc?.location || "")}"
            placeholder="e.g., Oakhaven — Crown Ward"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Equipment / Items</label>
          <textarea data-npc-field="equipmentItems" rows="3"
            placeholder="Notable weapons, signet rings, keys, spellbooks, valuables..."
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeNpc?.equipmentItems || "")}</textarea>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Appearance</label>
          <textarea data-npc-field="appearance" rows="3"
            placeholder="Build, clothing, scars, distinguishing features, posture..."
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeNpc?.appearance || "")}</textarea>
        </div>
      </div>
    `
    : `
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Age</label>
          <input type="text" data-npc-field="age" value="${escapeHtml(activeNpc?.age || "")}"
            placeholder="e.g., 42"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Gender</label>
          <input type="text" data-npc-field="gender" value="${escapeHtml(activeNpc?.gender || "")}"
            placeholder="e.g., Female, Male"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Race / Ancestry</label>
          <input type="text" data-npc-field="race" value="${escapeHtml(activeNpc?.race || "")}"
            placeholder="e.g., Human, Elf, Tiefling"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Alignment</label>
          <input type="text" data-npc-field="alignment" value="${escapeHtml(activeNpc?.alignment || "")}"
            placeholder="e.g., Neutral Good"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Profession / Role</label>
          <input type="text" data-npc-field="profession" value="${escapeHtml(activeNpc?.profession || "")}"
            placeholder="e.g., Harbor Master"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Location</label>
          <input type="text" data-npc-field="location" value="${escapeHtml(activeNpc?.location || "")}"
            placeholder="e.g., Oakhaven — Crown Ward"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Equipment / Items</label>
          <textarea data-npc-field="equipmentItems" rows="3"
            placeholder="Notable weapons, signet rings, keys, spellbooks, valuables..."
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeNpc?.equipmentItems || "")}</textarea>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Appearance</label>
          <textarea data-npc-field="appearance" rows="3"
            placeholder="Build, clothing, scars, distinguishing features, posture..."
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeNpc?.appearance || "")}</textarea>
        </div>
      </div>
    `;

  const storyBlockHtml = `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      ${
        dhMode
          ? `
            <div>
              <label class="block text-xs font-semibold text-slate-300 mb-1">NPC Experiences &amp; Tactics</label>
              <textarea data-npc-field="dhExperiences" rows="3"
                placeholder="e.g., Royal Archivist +3, Hears Every Rumor +2; calls for city watch if cornered..."
                class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-amber-200">${escapeHtml(activeNpc?.dhExperiences || "")}</textarea>
            </div>
          `
          : `
            <div>
              <label class="block text-xs font-semibold text-slate-300 mb-1">Languages</label>
              <textarea data-npc-field="languages" rows="3"
                placeholder="e.g., Common, Elvish, Thieves' Cant..."
                class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeNpc?.languages || "")}</textarea>
            </div>
          `
      }
      <div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Motivation</label>
        <textarea data-npc-field="motivation" rows="3"
          placeholder="What do they want most? What are they afraid of losing?"
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeNpc?.motivation || "")}</textarea>
      </div>
      <div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Plot Hook</label>
        <textarea data-npc-field="plotHook" rows="3"
          placeholder="Quests they offer, secrets they hold, favors they need..."
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeNpc?.plotHook || "")}</textarea>
      </div>
      <div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Personality</label>
        <textarea data-npc-field="personality" rows="3"
          placeholder="Mannerisms, speech cadence, ideals, bonds, flaws..."
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeNpc?.personality || "")}</textarea>
      </div>
    </div>

    ${
      includeBackstory
        ? `
          <div class="pt-2">
            <label class="block text-xs font-semibold uppercase tracking-wider text-indigo-400 mb-1.5">
              Key NPC Backstory
            </label>
            <textarea data-npc-field="backstory" rows="5"
              placeholder="Write this Key NPC's history, turning points, hidden loyalties, and connection to the main plot..."
              class="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed">${escapeHtml(activeNpc?.backstory || "")}</textarea>
          </div>
        `
        : ""
    }
  `;

  return `
    <!-- Character-by-Character Prompt Header & Add Button -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
      <div>
        <h3 class="text-sm font-bold text-white">
          ${
            includeBackstory
              ? "Who is an important ally, patron, or rival in your world?"
              : "Who is a memorable local or contact your party might meet?"
          }
        </h3>
        <p class="text-xs text-slate-400 mt-0.5">
          ${
            includeBackstory
              ? "Start by filling out one major character below—add more allies, patrons, or rivals anytime."
              : "Start by filling out one innkeeper, merchant, guard, or local contact below—add more whenever you need them."
          }
        </p>
      </div>
      <button type="button" id="add-npc-btn" class="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium transition shrink-0">
        <i data-lucide="plus" class="w-4 h-4"></i>
        <span>Add Another ${labelSingular}</span>
      </button>
    </div>

    ${
      npcList.length > 0
        ? `
          <!-- NPC Selector Pills -->
          <div class="flex items-center gap-2 flex-wrap">
            ${npcList
              .map(
                (n, i) => `
              <button type="button" data-npc-idx="${i}" class="select-npc-btn px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  i === selectedIdx
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700"
                }">
                ${escapeHtml(n.name || `${labelSingular} #${i + 1}`)}
              </button>
            `
              )
              .join("")}
          </div>
        `
        : ""
    }

    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
      <!-- Top Header: NPC Name + Remove -->
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-800 pb-3">
        <div class="flex-1">
          <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">${labelSingular} Name</label>
          <input type="text" data-npc-field="name" value="${escapeHtml(activeNpc.name || "")}"
            placeholder="${includeBackstory ? "e.g., Lord Cassian Vance, Archmage Lyra..." : "e.g., Marta the Innkeeper, Old Barnaby the Blacksmith..."}"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
        </div>
        ${
          !isStarterDraft
            ? `
              <button type="button" id="delete-npc-btn" class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-1.5 rounded border border-slate-800 hover:border-rose-800/60 transition self-start sm:self-end shrink-0">
                Remove ${labelSingular}
              </button>
            `
            : ""
        }
      </div>

      <!-- Inner Sheet Pill Sub-Tabs -->
      <div class="rpg-subtab-bar">
        ${[
          ["all", "layout-grid", "All Sections"],
          ["stats", "shield", "Traits & Stats"],
          ["identity", "user", "Identity & Gear"],
          ["story", "book-open", includeBackstory ? "Story & Backstory" : "Story & Hooks"]
        ]
          .map(
            ([subId, icon, label]) => `
          <button type="button" data-npc-subtab="${subId}"
            class="npc-subtab-btn rpg-subtab-btn ${activeNpcSubView === subId ? "is-active" : ""}">
            <i data-lucide="${icon}" class="w-3.5 h-3.5"></i>
            <span>${label}</span>
          </button>
        `
          )
          .join("")}
      </div>

      <!-- Collapsible Portrait URL & Preview -->
      <div class="space-y-2.5">
        <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300">
          ${labelSingular} Portrait Image URL (Optional)
        </label>
        <input type="url" data-npc-field="imageUrl" value="${escapeHtml(activeNpc.imageUrl || "")}"
          placeholder="https://... (Paste a character portrait or token image link)"
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
        <div id="npc-image-preview" class="border border-dashed border-slate-700 rounded-xl bg-slate-900/60 p-3 text-center">
          ${
            activeNpc.imageUrl
              ? `<img src="${escapeHtml(activeNpc.imageUrl)}" alt="${labelSingular} Portrait" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" />`
              : `<p class="text-xs text-slate-500 py-4">Paste an image URL above to preview the character portrait here.</p>`
          }
        </div>
      </div>

      ${
        isTwoColDesktop
          ? `
            <!-- Widescreen 2-Column Desktop Layout -->
            <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <div class="xl:col-span-6 space-y-5">
                ${statsBlockHtml}
                ${identityBlockHtml}
              </div>
              <div class="xl:col-span-6 space-y-5">
                ${storyBlockHtml}
              </div>
            </div>
          `
          : `
            <div class="space-y-5">
              ${showStats ? statsBlockHtml : ""}
              ${showIdentity ? identityBlockHtml : ""}
              ${showStory ? storyBlockHtml : ""}
            </div>
          `
      }

      <div class="pt-3 border-t border-slate-800/80">
        <label class="block text-xs font-semibold text-slate-300 mb-1">Notes:</label>
        <textarea data-npc-field="notes" rows="3"
          placeholder="Additional notes, voice cues, secrets, or session reminders for this NPC..."
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeNpc.notes || "")}</textarea>
      </div>
    </div>
  `;
}

function wireNpcOverviewShortcuts(paneContainer, state, data, draftLifecycle, options = {}) {
  const navigateTo = (targetSec) => {
    if (typeof options.onNavigateSection === "function") {
      options.onNavigateSection(targetSec);
    } else {
      activeNpcTab = targetSec;
      renderNpcChapter(paneContainer, state, options);
      if (window.lucide) window.lucide.createIcons();
    }
  };

  paneContainer.querySelectorAll(".overview-jump-npc-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectNpcForm(paneContainer, data);
      draftLifecycle?.persistLocalBeforeRerender(false);
      const kind = btn.getAttribute("data-jump-npc-kind") || "key";
      const idx = Number(btn.getAttribute("data-jump-npc-idx")) || 0;
      if (kind === "key") {
        selectedKeyNpcIndex = idx;
        navigateTo("key-npcs");
      } else {
        selectedMinorNpcIndex = idx;
        navigateTo("minor-npcs");
      }
    });
  });

  paneContainer.querySelector("#overview-add-key-npc-btn")?.addEventListener("click", () => {
    collectNpcForm(paneContainer, data);
    if (data.keyNpcs.length > 0) {
      data.keyNpcs.push(createBlankNpc("key"));
      selectedKeyNpcIndex = data.keyNpcs.length - 1;
      draftLifecycle?.persistLocalBeforeRerender(true);
    } else {
      selectedKeyNpcIndex = 0;
      draftLifecycle?.persistLocalBeforeRerender(false);
    }
    pendingFocusNpcName = true;
    navigateTo("key-npcs");
  });

  paneContainer.querySelector("#overview-add-minor-npc-btn")?.addEventListener("click", () => {
    collectNpcForm(paneContainer, data);
    if (data.minorNpcs.length > 0) {
      data.minorNpcs.push(createBlankNpc("minor"));
      selectedMinorNpcIndex = data.minorNpcs.length - 1;
      draftLifecycle?.persistLocalBeforeRerender(true);
    } else {
      selectedMinorNpcIndex = 0;
      draftLifecycle?.persistLocalBeforeRerender(false);
    }
    pendingFocusNpcName = true;
    navigateTo("minor-npcs");
  });
}

function wireNpcListControls(paneContainer, state, existingDoc, data, kind, draftLifecycle, options = {}) {
  const listKey = kind === "key" ? "keyNpcs" : "minorNpcs";

  const rerenderWithLocalData = (mutated = true) => {
    draftLifecycle?.persistLocalBeforeRerender(mutated);
    renderNpcChapter(paneContainer, state, options);
    if (window.lucide) window.lucide.createIcons();
  };

  if (pendingFocusNpcName) {
    pendingFocusNpcName = false;
    requestAnimationFrame(() => {
      const nameInput = paneContainer.querySelector('[data-npc-field="name"]');
      if (nameInput) {
        nameInput.focus();
        nameInput.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }

  paneContainer.querySelectorAll(".npc-subtab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectNpcForm(paneContainer, data);
      activeNpcSubView = btn.getAttribute("data-npc-subtab") || "all";
      rerenderWithLocalData(false);
    });
  });

  const handleAddNpc = () => {
    collectNpcForm(paneContainer, data);
    data[listKey].push(createBlankNpc(kind));

    if (kind === "key") {
      selectedKeyNpcIndex = data.keyNpcs.length - 1;
    } else {
      selectedMinorNpcIndex = data.minorNpcs.length - 1;
    }
    pendingFocusNpcName = true;
    rerenderWithLocalData(true);
  };

  paneContainer.querySelector("#add-npc-btn")?.addEventListener("click", handleAddNpc);
  paneContainer.querySelector("#add-npc-pill-btn")?.addEventListener("click", handleAddNpc);

  paneContainer.querySelectorAll(".select-npc-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectNpcForm(paneContainer, data);
      const idx = Number(btn.getAttribute("data-npc-idx")) || 0;
      if (kind === "key") {
        selectedKeyNpcIndex = idx;
      } else {
        selectedMinorNpcIndex = idx;
      }
      rerenderWithLocalData(false);
    });
  });

  const delBtn = paneContainer.querySelector("#delete-npc-btn");
  delBtn?.addEventListener("click", () => {
    if (delBtn.dataset.armed !== "true") {
      delBtn.dataset.armed = "true";
      delBtn.textContent = "Click again to confirm";
      delBtn.classList.add("text-rose-400", "border-rose-700");
      return;
    }
    if (kind === "key") {
      data.keyNpcs.splice(selectedKeyNpcIndex, 1);
      selectedKeyNpcIndex = Math.max(0, selectedKeyNpcIndex - 1);
    } else {
      data.minorNpcs.splice(selectedMinorNpcIndex, 1);
      selectedMinorNpcIndex = Math.max(0, selectedMinorNpcIndex - 1);
    }
    rerenderWithLocalData(true);
  });

  const imgInput = paneContainer.querySelector('[data-npc-field="imageUrl"]');
  const imgPreview = paneContainer.querySelector("#npc-image-preview");
  imgInput?.addEventListener("input", () => {
    const val = imgInput.value.trim();
    if (val) {
      imgPreview.innerHTML = `<img src="${escapeHtml(val)}" alt="NPC Portrait" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" onerror="this.outerHTML='<p class=\\'text-xs text-rose-400 py-4\\'>Could not load image from that URL.</p>'" />`;
    } else {
      imgPreview.innerHTML = `<p class="text-xs text-slate-500 py-4">Paste an image URL above to preview the character portrait here.</p>`;
    }
  });
}

function collectNpcForm(container, data) {
  container.querySelectorAll("[data-npc-overview-field]").forEach((el) => {
    data[el.getAttribute("data-npc-overview-field")] = el.value;
  });

  if (activeNpcTab !== "key-npcs" && activeNpcTab !== "minor-npcs") return;

  const isKey = activeNpcTab === "key-npcs";
  const listKey = isKey ? "keyNpcs" : "minorNpcs";
  const selectedIdx = isKey ? selectedKeyNpcIndex : selectedMinorNpcIndex;
  const fieldEls = container.querySelectorAll("[data-npc-field]");
  const traitEls = container.querySelectorAll("[data-npc-dh-trait]");
  if (fieldEls.length === 0 && traitEls.length === 0) return;

  let targetNpc = data[listKey][selectedIdx];
  if (targetNpc) {
    fieldEls.forEach((el) => {
      const nField = el.getAttribute("data-npc-field");
      targetNpc[nField] = el.value;
    });
    if (!targetNpc.dhTraits) targetNpc.dhTraits = {};
    traitEls.forEach((el) => {
      const trKey = el.getAttribute("data-npc-dh-trait");
      targetNpc.dhTraits[trKey] = el.value;
    });
  } else {
    const draftEntry = createBlankNpc(isKey ? "key" : "minor");
    let hasAnyContent = false;
    fieldEls.forEach((el) => {
      const nField = el.getAttribute("data-npc-field");
      draftEntry[nField] = el.value;
      if (String(el.value || "").trim().length > 0) {
        hasAnyContent = true;
      }
    });
    traitEls.forEach((el) => {
      const trKey = el.getAttribute("data-npc-dh-trait");
      draftEntry.dhTraits[trKey] = el.value;
      if (String(el.value || "").trim() && String(el.value || "").trim() !== "+0") {
        hasAnyContent = true;
      }
    });
    if (hasAnyContent) {
      data[listKey].push(draftEntry);
      if (isKey) {
        selectedKeyNpcIndex = data.keyNpcs.length - 1;
      } else {
        selectedMinorNpcIndex = data.minorNpcs.length - 1;
      }
    }
  }
}

function renderField(fieldName, label, placeholder, value, rows = 3) {
  return `
    <div>
      <label class="block text-xs font-semibold text-slate-300 mb-1.5">${escapeHtml(label)}</label>
      <textarea data-npc-overview-field="${fieldName}" rows="${rows}" placeholder="${escapeHtml(placeholder)}"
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
