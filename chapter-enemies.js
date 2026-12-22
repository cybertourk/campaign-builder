// chapter-enemies.js
// Dedicated interactive workbook for Phase II: Villains & Threats.
// Supports Universal Core, D&D 5e Monster Statblocks, Pathfinder 1e Monster & NPC
// Statblocks (Defense/Offense/Statistics/Ecology), and Daggerheart Adversary Statblocks.

import { createEntity, updateEntity } from "./firebase-manager.js";
import {
  loadChapterDataWithDraft,
  getChapterStatusMeta,
  wireChapterDraftLifecycle
} from "./state.js";
import {
  isDnd5e,
  isPf1e,
  isDaggerheart,
  DND5E_CREATURE_SIZES,
  PF1E_CREATURE_SIZES,
  parseAbilityScore,
  DAGGERHEART_TIERS,
  DAGGERHEART_ADVERSARY_TYPES,
  DAGGERHEART_RANGE_BANDS,
  getDaggerheartBattlePointCost
} from "./system-rulesets.js";

export const ENEMIES_TABS = [
  { id: "bbg-hierarchy", label: "Masterminds & Forces", icon: "crown" },
  { id: "bestiary", label: "Threat & Adversary Codex", icon: "skull" }
];

let activeEnemiesTab = "bbg-hierarchy";
let activeEnemySubView = "all"; // 'all' | 'stats' | 'actions'
let selectedEnemyIndex = 0;

function getDefaultEnemiesData() {
  return {
    mainVillain: "",
    villainMotivation: "",
    enemyHierarchy: "",
    alliedEnemiesList: "",
    enemies: [],
    miscNotes: ""
  };
}

function renderEnemySubtabBar(pf1eMode = false) {
  const tabs = [
    ["all", "layout-grid", "Full Statblock"],
    ["stats", "shield", pf1eMode ? "Defense & Statistics" : "Stats & Defenses"],
    ["actions", "swords", pf1eMode ? "Offense, Spells & Loot" : "Actions, Features & Loot"]
  ];

  return `
    <div class="rpg-subtab-bar">
      ${tabs
        .map(
          ([subId, icon, label]) => `
        <button type="button" data-enemy-subtab="${subId}"
          class="enemy-subtab-btn rpg-subtab-btn ${activeEnemySubView === subId ? "is-active" : ""}">
          <i data-lucide="${icon}" class="w-3.5 h-3.5"></i>
          <span>${label}</span>
        </button>
      `
        )
        .join("")}
    </div>
  `;
}

export function renderEnemiesChapter(paneContainer, state, options = {}) {
  if (options.activeSectionId) {
    activeEnemiesTab =
      options.activeSectionId === "misc-notes" ? "bbg-hierarchy" : options.activeSectionId;
  }
  if (!ENEMIES_TABS.some((t) => t.id === activeEnemiesTab)) {
    activeEnemiesTab = "bbg-hierarchy";
  }

  const dndMode = isDnd5e(state);
  const pf1eMode = isPf1e(state);
  const dhMode = isDaggerheart(state);
  const { campId, existingDoc, isDirty, data } = loadChapterDataWithDraft(
    state,
    "enemies",
    getDefaultEnemiesData()
  );
  if (!Array.isArray(data.enemies)) data.enemies = [];

  if (selectedEnemyIndex >= data.enemies.length) {
    selectedEnemyIndex = Math.max(0, data.enemies.length - 1);
  }

  const currentSection =
    ENEMIES_TABS.find((t) => t.id === activeEnemiesTab) || ENEMIES_TABS[0];
  const statusMeta = getChapterStatusMeta(existingDoc, isDirty);

  const rulesetBadge = dhMode
    ? " • Daggerheart"
    : pf1eMode
    ? " • Pathfinder 1e"
    : dndMode
    ? " • D&D 5e"
    : "";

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
              Phase II • Villains & Threats${rulesetBadge}
            </span>
          </div>
          <p class="text-slate-400 text-xs sm:text-sm mt-1">
            ${
              dhMode
                ? "Design your primary antagonists, enemy hierarchies, and Daggerheart Adversaries with Tier, Role, Battle Points, and Fear Moves."
                : pf1eMode
                ? "Design your primary antagonists, enemy hierarchies, and complete Pathfinder 1e Monster & NPC Statblocks (Defense, Offense, Statistics & Ecology)."
                : `Design your primary antagonists, enemy hierarchies, and ${dndMode ? "full D&D 5e monster statblocks" : "custom threat statblocks"}.`
            }
          </p>
        </div>
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <span id="enemies-save-status" class="${statusMeta.className}">
          ${statusMeta.text}
        </span>
        <button id="save-enemies-btn" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-xs font-medium transition shadow-lg shadow-indigo-600/20">
          <i data-lucide="save" class="w-4 h-4"></i> Save Enemies
        </button>
      </div>
    </div>

    <!-- Active Section Content -->
    <div class="space-y-6 flex-1">
      ${renderEnemiesTabContent(activeEnemiesTab, data, dndMode, pf1eMode, dhMode)}
    </div>
  `;

  const statusEl = paneContainer.querySelector("#enemies-save-status");
  const draftLifecycle = wireChapterDraftLifecycle({
    paneContainer,
    campId,
    chapterType: "enemies",
    data,
    statusEl,
    collectFn: collectEnemiesForm,
    initialDirty: isDirty
  });

  if (activeEnemiesTab === "bestiary") {
    wireEnemyControls(paneContainer, state, existingDoc, data, draftLifecycle);
  }

  paneContainer.querySelector("#save-enemies-btn").addEventListener("click", async () => {
    collectEnemiesForm(paneContainer, data);
    statusEl.textContent = "Saving...";
    statusEl.className = "text-xs text-amber-400";

    const summary = [
      data.mainVillain && `BBG: ${data.mainVillain}`,
      data.enemies.length > 0 && `Statblocks: ${data.enemies.map((e) => e.name || "Unnamed").join(", ")}`
    ]
      .filter(Boolean)
      .join(" | ");

    try {
      if (existingDoc && existingDoc.id) {
        await updateEntity(existingDoc.id, {
          title: "Enemies",
          content: summary,
          systemData: data
        });
      } else {
        await createEntity({
          type: "enemies",
          title: "Enemies",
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

function renderEnemiesTabContent(tabId, data, dndMode, pf1eMode, dhMode) {
  switch (tabId) {
    case "bbg-hierarchy":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            ${renderField(
              "mainVillain",
              "Primary Antagonist / Mastermind",
              "Name, title, appearance, and stronghold of the main villain driving the conflict...",
              data.mainVillain,
              4
            )}
            ${renderField(
              "villainMotivation",
              "Motivation & Endgame",
              "Why are they pursuing their plan? Vengeance, ascension, fanaticism, survival...",
              data.villainMotivation,
              4
            )}
            ${renderField(
              "enemyHierarchy",
              "Chain of Command & Lieutenants",
              "Map the hierarchy from low-level foot soldiers up to lieutenants and the apex threat...",
              data.enemyHierarchy,
              4
            )}
            ${renderField(
              "alliedEnemiesList",
              "Allied Threats & Mercenary Pacts",
              "List monster pairings, hired blades, beast handlers, or uneasy villain alliances...",
              data.alliedEnemiesList,
              4
            )}
          </div>
          <div class="pt-3 border-t border-slate-800/80">
            ${renderField(
              "miscNotes",
              "Notes:",
              "Additional villain schemes, boss phase ideas, or encounter tactics...",
              data.miscNotes,
              3
            )}
          </div>
        </div>
      `;

    case "bestiary":
      if (dhMode) return renderDaggerheartAdversaryBestiary(data);
      if (pf1eMode) return renderPf1eBestiaryTab(data);
      return renderBestiaryTab(data, dndMode);

    default:
      return "";
  }
}

// ============================================================================
// PATHFINDER 1ST EDITION MONSTER & NPC STATBLOCK EDITOR
// ============================================================================

function renderPf1eBestiaryTab(data) {
  const enemies = data.enemies || [];
  const activeEnemy = enemies[selectedEnemyIndex] || null;
  const showStats = activeEnemySubView === "all" || activeEnemySubView === "stats";
  const showActions = activeEnemySubView === "all" || activeEnemySubView === "actions";
  const isTwoCol = activeEnemySubView === "all";

  const pf1eDefenseStatsColumn = activeEnemy
    ? `
      <!-- Classification: Alignment, Size, Creature Type/Subtypes, CR/XP -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-900/50 border border-slate-800 rounded-xl p-3">
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">CR &amp; XP</label>
          <input type="text" data-enemy-field="challenge" value="${escapeHtml(activeEnemy.challenge || "")}"
            placeholder="CR 5 (1,600 XP)"
            class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-amber-300" />
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Alignment</label>
          <input type="text" data-enemy-field="alignment" value="${escapeHtml(activeEnemy.alignment || "")}"
            placeholder="LE, CE, N..."
            class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Size</label>
          <select data-enemy-field="size"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white">
            ${PF1E_CREATURE_SIZES.map(
              (sz) => `<option value="${sz}" ${(activeEnemy.size || "Medium") === sz ? "selected" : ""}>${sz}</option>`
            ).join("")}
          </select>
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Type &amp; Subtypes</label>
          <input type="text" data-enemy-field="creatureType" value="${escapeHtml(activeEnemy.creatureType || "")}"
            placeholder="Outsider (evil, extraplanar)"
            class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
        </div>
      </div>

      <!-- Init, Senses & Aura -->
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-slate-900/50 border border-slate-800 rounded-xl p-3">
        <div class="sm:col-span-3">
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Initiative</label>
          <input type="text" data-enemy-field="pf1eInit" value="${escapeHtml(activeEnemy.pf1eInit || "")}"
            placeholder="+6"
            class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-center text-amber-300" />
        </div>
        <div class="sm:col-span-5">
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Senses &amp; Perception</label>
          <input type="text" data-enemy-field="senses" value="${escapeHtml(activeEnemy.senses || "")}"
            placeholder="darkvision 60 ft.; Perception +12"
            class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
        </div>
        <div class="sm:col-span-4">
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Aura</label>
          <input type="text" data-enemy-field="pf1eAura" value="${escapeHtml(activeEnemy.pf1eAura || "")}"
            placeholder="frightful presence (30 ft., DC 16)"
            class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
        </div>
      </div>

      <!-- DEFENSE BLOCK: Normal / Touch / Flat-Footed AC + Breakdown -->
      <div class="bg-slate-900/70 border border-sky-500/30 rounded-xl p-3.5 space-y-2.5">
        <div class="text-[11px] font-bold uppercase tracking-wider text-sky-400">Defense</div>
        <div class="grid grid-cols-3 gap-2.5">
          <div>
            <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Normal AC</label>
            <input type="text" data-enemy-field="armorClass" value="${escapeHtml(activeEnemy.armorClass || "")}"
              placeholder="18"
              class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-sky-300" />
          </div>
          <div>
            <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Touch AC</label>
            <input type="text" data-enemy-field="pf1eTouchAc" value="${escapeHtml(activeEnemy.pf1eTouchAc || "")}"
              placeholder="13"
              class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-sky-200" />
          </div>
          <div>
            <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Flat-Footed AC</label>
            <input type="text" data-enemy-field="pf1eFlatFootedAc" value="${escapeHtml(activeEnemy.pf1eFlatFootedAc || "")}"
              placeholder="15"
              class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-sky-200" />
          </div>
        </div>
        <div>
          <label class="block text-[10px] font-semibold text-slate-400 mb-1">AC Bonus Breakdown</label>
          <input type="text" data-enemy-field="pf1eAcBreakdown" value="${escapeHtml(activeEnemy.pf1eAcBreakdown || "")}"
            placeholder="(+4 armor, +3 Dex, +1 natural)"
            class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-slate-200" />
        </div>

        <!-- HP / HD & Fort / Ref / Will -->
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
          <div class="sm:col-span-6">
            <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">HP &amp; Hit Dice</label>
            <input type="text" data-enemy-field="hitPoints" value="${escapeHtml(activeEnemy.hitPoints || "")}"
              placeholder="52 (7d10+14); fast healing 5"
              class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-emerald-300" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Fort</label>
            <input type="text" data-enemy-field="pf1eFort" value="${escapeHtml(activeEnemy.pf1eFort || "")}"
              placeholder="+7"
              class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-center text-white" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Ref</label>
            <input type="text" data-enemy-field="pf1eRef" value="${escapeHtml(activeEnemy.pf1eRef || "")}"
              placeholder="+5"
              class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-center text-white" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Will</label>
            <input type="text" data-enemy-field="pf1eWill" value="${escapeHtml(activeEnemy.pf1eWill || "")}"
              placeholder="+4"
              class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-center text-white" />
          </div>
        </div>

        <!-- DR, SR, Immunities, Resistances & Weaknesses -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div>
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Damage Reduction (DR) &amp; Defensive Abilities</label>
            <input type="text" data-enemy-field="pf1eDr" value="${escapeHtml(activeEnemy.pf1eDr || "")}"
              placeholder="DR 10/cold iron or good; evasion"
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
          <div>
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Spell Resistance (SR)</label>
            <input type="text" data-enemy-field="pf1eSr" value="${escapeHtml(activeEnemy.pf1eSr || "")}"
              placeholder="SR 16"
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-purple-300 font-semibold" />
          </div>
          <div>
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Immunities</label>
            <input type="text" data-enemy-field="damageImmunities" value="${escapeHtml(activeEnemy.damageImmunities || "")}"
              placeholder="fire, poison, mind-affecting"
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
          <div>
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Resistances &amp; Weaknesses</label>
            <input type="text" data-enemy-field="damageResistances" value="${escapeHtml(activeEnemy.damageResistances || "")}"
              placeholder="cold 10, electricity 10; vulnerable to silver"
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
        </div>
      </div>

      <!-- STATISTICS BLOCK: 6 Ability Scores, BAB, CMB, CMD, Feats, Skills, SQ -->
      <div class="bg-slate-900/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
        <div class="text-[11px] font-bold uppercase tracking-wider text-indigo-400">Statistics</div>
        <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
          ${[
            ["strength", "STR"],
            ["dexterity", "DEX"],
            ["constitution", "CON"],
            ["intelligence", "INT"],
            ["wisdom", "WIS"],
            ["charisma", "CHA"]
          ]
            .map(([key, abbr]) => {
              const parsed = parseAbilityScore(activeEnemy[key]);
              return `
                <div class="text-center">
                  <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">${abbr}</label>
                  <input type="text" data-enemy-field="${key}" value="${escapeHtml(activeEnemy[key] || "")}"
                    placeholder="10"
                    class="w-full px-1.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-center text-white" />
                  ${
                    parsed
                      ? `<span class="block text-[10px] font-bold text-amber-300 mt-0.5">${parsed.modStr}</span>`
                      : ""
                  }
                </div>
              `;
            })
            .join("")}
        </div>

        <div class="grid grid-cols-3 gap-2.5 pt-1">
          <div>
            <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Base Atk (BAB)</label>
            <input type="text" data-enemy-field="pf1eBab" value="${escapeHtml(activeEnemy.pf1eBab || "")}"
              placeholder="+7"
              class="w-full px-2 py-1 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-center text-white" />
          </div>
          <div>
            <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">CMB</label>
            <input type="text" data-enemy-field="pf1eCmb" value="${escapeHtml(activeEnemy.pf1eCmb || "")}"
              placeholder="+10 (+12 grapple)"
              class="w-full px-2 py-1 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-center text-amber-200" />
          </div>
          <div>
            <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">CMD</label>
            <input type="text" data-enemy-field="pf1eCmd" value="${escapeHtml(activeEnemy.pf1eCmd || "")}"
              placeholder="23 (25 vs. trip)"
              class="w-full px-2 py-1 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-center text-sky-200" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div>
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Feats</label>
            <input type="text" data-enemy-field="pf1eFeats" value="${escapeHtml(activeEnemy.pf1eFeats || "")}"
              placeholder="Power Attack, Cleave, Improved Initiative, Iron Will"
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
          <div>
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Skills &amp; Racial Modifiers</label>
            <input type="text" data-enemy-field="skills" value="${escapeHtml(activeEnemy.skills || "")}"
              placeholder="Acrobatics +11, Stealth +14 (+18 in shadows)"
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
          <div>
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Languages</label>
            <input type="text" data-enemy-field="languages" value="${escapeHtml(activeEnemy.languages || "")}"
              placeholder="Common, Abyssal, Draconic; telepathy 100 ft."
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
          <div>
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Special Qualities (SQ)</label>
            <input type="text" data-enemy-field="pf1eSq" value="${escapeHtml(activeEnemy.pf1eSq || "")}"
              placeholder="change shape, amphibious, shadow blend"
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
        </div>
      </div>
    `
    : "";

  const pf1eOffenseEcologyColumn = activeEnemy
    ? `
      <!-- OFFENSE BLOCK: Speed, Space/Reach, Melee, Ranged, Special Attacks, Spells -->
      <div class="bg-slate-900/70 border border-rose-500/30 rounded-xl p-3.5 space-y-3">
        <div class="text-[11px] font-bold uppercase tracking-wider text-rose-400">Offense</div>
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div class="sm:col-span-7">
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Speed</label>
            <input type="text" data-enemy-field="speed" value="${escapeHtml(activeEnemy.speed || "")}"
              placeholder="30 ft., fly 60 ft. (good), swim 30 ft."
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
          <div class="sm:col-span-5">
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Space / Reach</label>
            <input type="text" data-enemy-field="pf1eSpaceReach" value="${escapeHtml(activeEnemy.pf1eSpaceReach || "")}"
              placeholder="5 ft. / 5 ft. (10 ft. with glaive)"
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Melee Attacks</label>
          <textarea data-enemy-field="actions" rows="2"
            placeholder="+1 longsword +12/+7 (1d8+5/19–20), bite +6 (1d6+2 plus poison)"
            class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm text-slate-100">${escapeHtml(activeEnemy.actions || "")}</textarea>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Ranged Attacks</label>
          <textarea data-enemy-field="pf1eRanged" rows="2"
            placeholder="mwk composite longbow +10/+5 (1d8+4/×3)"
            class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm text-slate-100">${escapeHtml(activeEnemy.pf1eRanged || "")}</textarea>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Special Attacks &amp; Tactics</label>
          <textarea data-enemy-field="traitsDescription" rows="3"
            placeholder="Breath weapon (30-ft. cone, 6d6 fire, Reflex DC 16 half), pounce, rake (2 claws +11, 1d4+4), sneak attack +3d6..."
            class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm text-slate-100">${escapeHtml(activeEnemy.traitsDescription || "")}</textarea>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Spell-Like Abilities &amp; Spells Prepared / Known</label>
          <textarea data-enemy-field="pf1eSpells" rows="3"
            placeholder="Spell-Like Abilities (CL 7th; concentration +10):&#10;At will—detect magic, invisibility (self only)&#10;3/day—fireball (DC 16), lightning bolt (DC 16)"
            class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm text-slate-100">${escapeHtml(activeEnemy.pf1eSpells || "")}</textarea>
        </div>
      </div>

      <!-- ECOLOGY & TREASURE -->
      <div class="bg-slate-900/50 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
        <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300">Ecology &amp; Treasure</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Environment</label>
            <input type="text" data-enemy-field="pf1eEnvironment" value="${escapeHtml(activeEnemy.pf1eEnvironment || "")}"
              placeholder="any temperate forest or underground"
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
          <div>
            <label class="block text-[10px] font-semibold text-slate-400 mb-1">Organization</label>
            <input type="text" data-enemy-field="pf1eOrganization" value="${escapeHtml(activeEnemy.pf1eOrganization || "")}"
              placeholder="solitary, pair, or warband (3–12)"
              class="w-full px-2.5 py-1 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
          </div>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Treasure &amp; Combat Gear</label>
          <textarea data-enemy-field="droppedLoot" rows="2"
            placeholder="Standard treasure (+1 chain shirt, +1 longsword, cloak of resistance +1, 240 gp)"
            class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm text-slate-100">${escapeHtml(activeEnemy.droppedLoot || "")}</textarea>
        </div>
      </div>

      <div class="space-y-2">
        <label class="block text-xs font-semibold text-slate-300">Monster Artwork / Token Image URL (Optional)</label>
        <input type="url" data-enemy-field="imageUrl" value="${escapeHtml(activeEnemy.imageUrl || "")}"
          placeholder="https://... (Paste a monster artwork or VTT token image link)"
          class="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white" />
        <div id="enemy-image-preview" class="border border-dashed border-slate-700 rounded-xl bg-slate-900/60 p-3 text-center">
          ${
            activeEnemy.imageUrl
              ? `<img src="${escapeHtml(activeEnemy.imageUrl)}" alt="Enemy Artwork" class="max-h-48 mx-auto rounded-lg border border-slate-700 object-contain" />`
              : `<p class="text-xs text-slate-500 py-4">Paste an image URL above to preview monster artwork or a token here.</p>`
          }
        </div>
      </div>
    `
    : "";

  return `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
      <div>
        <h3 class="text-sm font-bold text-white">Pathfinder 1e Monster &amp; NPC Statblocks</h3>
        <p class="text-xs text-slate-400">Build full PF1e statblocks with Normal/Touch/Flat-Footed AC, Fort/Ref/Will, DR/SR, BAB/CMB/CMD, and CR/XP.</p>
      </div>
      <button type="button" id="add-enemy-btn" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium transition shrink-0">
        <i data-lucide="plus" class="w-4 h-4"></i> Add PF1e Creature
      </button>
    </div>

    ${
      enemies.length === 0
        ? `
          <div class="text-center py-12 border border-dashed border-slate-800 rounded-xl bg-slate-950/30">
            <i data-lucide="skull" class="w-8 h-8 text-slate-600 mx-auto mb-2"></i>
            <p class="text-sm font-medium text-slate-300">No Pathfinder 1e Creatures Added Yet</p>
            <p class="text-xs text-slate-500 mt-1">Click "Add PF1e Creature" to create a statblock sheet.</p>
          </div>
        `
        : `
          <div class="flex items-center gap-2 flex-wrap">
            ${enemies
              .map(
                (en, i) => `
              <button type="button" data-enemy-idx="${i}" class="select-enemy-btn px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  i === selectedEnemyIndex
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700"
                }">
                ${escapeHtml(en.name || `Creature #${i + 1}`)}${en.challenge ? ` (${escapeHtml(en.challenge)})` : ""}
              </button>
            `
              )
              .join("")}
          </div>

          ${
            activeEnemy
              ? `
                <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
                  <div class="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
                    <div class="flex-1">
                      <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">Creature / Antagonist Name</label>
                      <input type="text" data-enemy-field="name" value="${escapeHtml(activeEnemy.name || "")}"
                        placeholder="e.g., Goblin Commando, Sinspawn, Black Dragon"
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white" />
                    </div>
                    <button type="button" id="delete-enemy-btn" class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-1.5 rounded border border-slate-800 transition self-end">
                      Remove
                    </button>
                  </div>

                  ${renderEnemySubtabBar(true)}

                  ${
                    isTwoCol
                      ? `
                        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                          <div class="xl:col-span-6 space-y-4">
                            ${pf1eDefenseStatsColumn}
                          </div>
                          <div class="xl:col-span-6 space-y-4">
                            ${pf1eOffenseEcologyColumn}
                          </div>
                        </div>
                      `
                      : `
                        <div class="space-y-4">
                          ${showStats ? pf1eDefenseStatsColumn : ""}
                          ${showActions ? pf1eOffenseEcologyColumn : ""}
                        </div>
                      `
                  }

                  <div class="pt-3 border-t border-slate-800/80">
                    <label class="block text-xs font-semibold text-slate-300 mb-1">Notes:</label>
                    <textarea data-enemy-field="notes" rows="3"
                      placeholder="Additional tactics, lore, or GM reminders for this creature..."
                      class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeEnemy.notes || "")}</textarea>
                  </div>
                </div>
              `
              : ""
          }
        `
    }
  `;
}

// ============================================================================
// D&D 5E & UNIVERSAL BESTIARY STATBLOCK EDITOR
// ============================================================================

function renderBestiaryTab(data, dndMode) {
  const enemies = data.enemies || [];
  const activeEnemy = enemies[selectedEnemyIndex] || null;
  const showStats = activeEnemySubView === "all" || activeEnemySubView === "stats";
  const showActions = activeEnemySubView === "all" || activeEnemySubView === "actions";
  const isTwoCol = activeEnemySubView === "all";

  const statsColumnHtml = activeEnemy
    ? `
      ${
        dndMode
          ? `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-900/50 border border-slate-800 rounded-xl p-3">
              <div>
                <label class="block text-[11px] font-semibold text-slate-400 mb-1">Size</label>
                <select data-enemy-field="size"
                  class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white">
                  <option value="">Select Size...</option>
                  ${DND5E_CREATURE_SIZES.map(
                    (sz) => `<option value="${sz}" ${activeEnemy.size === sz ? "selected" : ""}>${sz}</option>`
                  ).join("")}
                </select>
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-400 mb-1">Creature Type</label>
                <input type="text" data-enemy-field="creatureType" value="${escapeHtml(activeEnemy.creatureType || "")}"
                  placeholder="e.g., Undead, Fiend"
                  class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-400 mb-1">Alignment</label>
                <input type="text" data-enemy-field="alignment" value="${escapeHtml(activeEnemy.alignment || "")}"
                  placeholder="e.g., Lawful Evil"
                  class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
              </div>
            </div>
          `
          : ""
      }

      <div class="grid grid-cols-3 sm:grid-cols-6 gap-2.5 bg-slate-900/70 border border-slate-800 rounded-xl p-3">
        ${[
          ["strength", "STR"],
          ["dexterity", "DEX"],
          ["constitution", "CON"],
          ["intelligence", "INT"],
          ["wisdom", "WIS"],
          ["charisma", "CHA"]
        ]
          .map(([key, abbr]) => {
            const parsed = parseAbilityScore(activeEnemy[key]);
            return `
              <div class="text-center">
                <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">${abbr}</label>
                <input type="text" data-enemy-field="${key}" value="${escapeHtml(activeEnemy[key] || "")}"
                  placeholder="10 (+0)"
                  class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm font-semibold text-center text-white" />
                ${
                  dndMode && parsed
                    ? `<span class="block text-[10px] font-bold text-amber-300 mt-0.5">${parsed.modStr}</span>`
                    : ""
                }
              </div>
            `;
          })
          .join("")}
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Armor Class</label>
          <input type="text" data-enemy-field="armorClass" value="${escapeHtml(activeEnemy.armorClass || "")}"
            placeholder="e.g., 16 (Plate)"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Hit Points</label>
          <input type="text" data-enemy-field="hitPoints" value="${escapeHtml(activeEnemy.hitPoints || "")}"
            placeholder="e.g., 78 (12d8 + 24)"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Speed</label>
          <input type="text" data-enemy-field="speed" value="${escapeHtml(activeEnemy.speed || "")}"
            placeholder="e.g., 30 ft., fly 60 ft."
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Challenge / XP</label>
          <input type="text" data-enemy-field="challenge" value="${escapeHtml(activeEnemy.challenge || "")}"
            placeholder="e.g., CR 4 (1,100 XP)"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-amber-300" />
        </div>
      </div>

      ${
        dndMode
          ? `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-900/50 border border-slate-800 rounded-xl p-3">
              <div>
                <label class="block text-[11px] font-semibold text-slate-400 mb-1">Saving Throws</label>
                <input type="text" data-enemy-field="savingThrows" value="${escapeHtml(activeEnemy.savingThrows || "")}"
                  placeholder="e.g., Dex +5, Con +6, Wis +4"
                  class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-400 mb-1">Damage Vulnerabilities</label>
                <input type="text" data-enemy-field="damageVulnerabilities" value="${escapeHtml(activeEnemy.damageVulnerabilities || "")}"
                  placeholder="e.g., Radiant, Fire"
                  class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-400 mb-1">Damage Resistances</label>
                <input type="text" data-enemy-field="damageResistances" value="${escapeHtml(activeEnemy.damageResistances || "")}"
                  placeholder="e.g., Cold; nonmagical B/P/S"
                  class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
              </div>
              <div>
                <label class="block text-[11px] font-semibold text-slate-400 mb-1">Damage Immunities</label>
                <input type="text" data-enemy-field="damageImmunities" value="${escapeHtml(activeEnemy.damageImmunities || "")}"
                  placeholder="e.g., Poison, Necrotic"
                  class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
              </div>
              <div class="sm:col-span-2">
                <label class="block text-[11px] font-semibold text-slate-400 mb-1">Condition Immunities</label>
                <input type="text" data-enemy-field="conditionImmunities" value="${escapeHtml(activeEnemy.conditionImmunities || "")}"
                  placeholder="e.g., Charmed, Exhaustion, Frightened, Poisoned"
                  class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
              </div>
            </div>
          `
          : ""
      }

      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Skills</label>
          <input type="text" data-enemy-field="skills" value="${escapeHtml(activeEnemy.skills || "")}"
            placeholder="e.g., Perception +5"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Senses</label>
          <input type="text" data-enemy-field="senses" value="${escapeHtml(activeEnemy.senses || "")}"
            placeholder="e.g., Darkvision 60 ft."
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-300 mb-1">Languages</label>
          <input type="text" data-enemy-field="languages" value="${escapeHtml(activeEnemy.languages || "")}"
            placeholder="e.g., Common, Infernal"
            class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
        </div>
      </div>
    `
    : "";

  const actionsColumnHtml = activeEnemy
    ? `
      <div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Traits &amp; Passives</label>
        <textarea data-enemy-field="traitsDescription" rows="4"
          placeholder="Magic Resistance, Pack Tactics, Sunlight Sensitivity, aura effects..."
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeEnemy.traitsDescription || "")}</textarea>
      </div>
      <div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Actions &amp; Multiattack</label>
        <textarea data-enemy-field="actions" rows="4"
          placeholder="Multiattack: Makes two greatsword attacks.&#10;Greatsword: +7 to hit, 2d6+4 slashing damage..."
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeEnemy.actions || "")}</textarea>
      </div>

      ${
        dndMode
          ? `
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-300 mb-1">Bonus Actions &amp; Reactions</label>
                <textarea data-enemy-field="bonusReactions" rows="3"
                  placeholder="Parry (Reaction): Adds +3 to AC against one melee attack..."
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeEnemy.bonusReactions || "")}</textarea>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-300 mb-1">Legendary &amp; Lair Actions</label>
                <textarea data-enemy-field="legendaryActions" rows="3"
                  placeholder="Legendary Resistance (3/Day) or 3 Legendary Actions per round..."
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeEnemy.legendaryActions || "")}</textarea>
              </div>
            </div>
          `
          : ""
      }

      <div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Dropped Loot &amp; Harvestable Components</label>
        <textarea data-enemy-field="droppedLoot" rows="3"
          placeholder="Coin pouch, magic weapons, alchemical reagents, quest clues..."
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeEnemy.droppedLoot || "")}</textarea>
      </div>

      <div class="space-y-2">
        <label class="block text-xs font-semibold text-slate-300">Enemy Artwork / Token Image URL (Optional)</label>
        <input type="url" data-enemy-field="imageUrl" value="${escapeHtml(activeEnemy.imageUrl || "")}"
          placeholder="https://... (Paste a monster artwork or VTT token image link)"
          class="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white" />
        <div id="enemy-image-preview" class="border border-dashed border-slate-700 rounded-xl bg-slate-900/60 p-3 text-center">
          ${
            activeEnemy.imageUrl
              ? `<img src="${escapeHtml(activeEnemy.imageUrl)}" alt="Enemy Artwork" class="max-h-48 mx-auto rounded-lg border border-slate-700 object-contain" />`
              : `<p class="text-xs text-slate-500 py-4">Paste an image URL above to preview enemy artwork or a token here.</p>`
          }
        </div>
      </div>
    `
    : "";

  return `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
      <div>
        <h3 class="text-sm font-bold text-white">Enemy Statblocks &amp; Profiles</h3>
        <p class="text-xs text-slate-400">Create custom stat sheets for monsters, villains, and hostile NPCs.</p>
      </div>
      <button type="button" id="add-enemy-btn" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium transition shrink-0">
        <i data-lucide="plus" class="w-4 h-4"></i> Add Enemy
      </button>
    </div>

    ${
      enemies.length === 0
        ? `
          <div class="text-center py-12 border border-dashed border-slate-800 rounded-xl bg-slate-950/30">
            <i data-lucide="skull" class="w-8 h-8 text-slate-600 mx-auto mb-2"></i>
            <p class="text-sm font-medium text-slate-300">No Enemies Added Yet</p>
            <p class="text-xs text-slate-500 mt-1">Click "Add Enemy" to create a statblock sheet.</p>
          </div>
        `
        : `
          <div class="flex items-center gap-2 flex-wrap">
            ${enemies
              .map(
                (en, i) => `
              <button type="button" data-enemy-idx="${i}" class="select-enemy-btn px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  i === selectedEnemyIndex
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700"
                }">
                ${escapeHtml(en.name || `Enemy #${i + 1}`)}${en.challenge ? ` (${escapeHtml(en.challenge)})` : ""}
              </button>
            `
              )
              .join("")}
          </div>

          ${
            activeEnemy
              ? `
                <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
                  <div class="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
                    <div class="flex-1">
                      <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">Enemy Name</label>
                      <input type="text" data-enemy-field="name" value="${escapeHtml(activeEnemy.name || "")}"
                        placeholder="e.g., Dread Knight, Mire Stalker, Void Cultist"
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white" />
                    </div>
                    <button type="button" id="delete-enemy-btn" class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-1.5 rounded border border-slate-800 transition self-end">
                      Remove Enemy
                    </button>
                  </div>

                  ${renderEnemySubtabBar(false)}

                  ${
                    isTwoCol
                      ? `
                        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                          <div class="xl:col-span-6 space-y-4">
                            ${statsColumnHtml}
                          </div>
                          <div class="xl:col-span-6 space-y-4">
                            ${actionsColumnHtml}
                          </div>
                        </div>
                      `
                      : `
                        <div class="space-y-4">
                          ${showStats ? statsColumnHtml : ""}
                          ${showActions ? actionsColumnHtml : ""}
                        </div>
                      `
                  }

                  <div class="pt-3 border-t border-slate-800/80">
                    <label class="block text-xs font-semibold text-slate-300 mb-1">Notes:</label>
                    <textarea data-enemy-field="notes" rows="3"
                      placeholder="Additional tactics, lore, or GM reminders for this creature..."
                      class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeEnemy.notes || "")}</textarea>
                  </div>
                </div>
              `
              : ""
          }
        `
    }
  `;
}

// ============================================================================
// DAGGERHEART ADVERSARY STATBLOCK EDITOR
// ============================================================================

function renderDaggerheartAdversaryBestiary(data) {
  const enemies = data.enemies || [];
  const activeAdv = enemies[selectedEnemyIndex] || null;
  const showStats = activeEnemySubView === "all" || activeEnemySubView === "stats";
  const showActions = activeEnemySubView === "all" || activeEnemySubView === "actions";
  const isTwoCol = activeEnemySubView === "all";

  const dhStatsColumn = activeAdv
    ? `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-900/50 border border-slate-800 rounded-xl p-3">
        <div>
          <label class="block text-[11px] font-semibold text-slate-400 mb-1">Tier</label>
          <select data-enemy-field="tier" class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white">
            ${DAGGERHEART_TIERS.map(
              (t) => `<option value="${t}" ${(activeAdv.tier || "Tier 1 (Lvl 1)") === t ? "selected" : ""}>${t}</option>`
            ).join("")}
          </select>
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-slate-400 mb-1">Adversary Role / Type</label>
          <select data-enemy-field="adversaryType" class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white">
            ${DAGGERHEART_ADVERSARY_TYPES.map(
              (at) => `<option value="${at.type}" ${(activeAdv.adversaryType || "Standard") === at.type ? "selected" : ""}>${at.type} (${at.points} BP)</option>`
            ).join("")}
          </select>
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-slate-400 mb-1">Battle Points Cost</label>
          <input type="text" data-enemy-field="battlePoints"
            value="${escapeHtml(activeAdv.battlePoints || String(getDaggerheartBattlePointCost(activeAdv.adversaryType || "Standard")))}"
            placeholder="2"
            class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-amber-300 text-center" />
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-slate-900/70 border border-slate-800 rounded-xl p-3">
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Difficulty</label>
          <input type="text" data-enemy-field="difficulty" value="${escapeHtml(activeAdv.difficulty || "12")}"
            placeholder="12"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-sky-300" />
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Major Thresh.</label>
          <input type="text" data-enemy-field="thresholdMajor" value="${escapeHtml(activeAdv.thresholdMajor || "6")}"
            placeholder="6"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-amber-300" />
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Severe Thresh.</label>
          <input type="text" data-enemy-field="thresholdSevere" value="${escapeHtml(activeAdv.thresholdSevere || "12")}"
            placeholder="12"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-rose-300" />
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Hit Points</label>
          <input type="text" data-enemy-field="hitPoints" value="${escapeHtml(activeAdv.hitPoints || "5")}"
            placeholder="5"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-emerald-300" />
        </div>
        <div>
          <label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Stress</label>
          <input type="text" data-enemy-field="stress" value="${escapeHtml(activeAdv.stress || "3")}"
            placeholder="3"
            class="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded text-sm font-bold text-center text-purple-300" />
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-900/50 border border-slate-800 rounded-xl p-3">
        <div>
          <label class="block text-[11px] font-semibold text-slate-400 mb-1">Attack Mod</label>
          <input type="text" data-enemy-field="attackMod" value="${escapeHtml(activeAdv.attackMod || "+1")}"
            placeholder="+1"
            class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs font-bold text-white" />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-slate-400 mb-1">Weapon / Attack</label>
          <input type="text" data-enemy-field="weaponName" value="${escapeHtml(activeAdv.weaponName || "")}"
            placeholder="Jagged Dagger"
            class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white" />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-slate-400 mb-1">Range Band</label>
          <select data-enemy-field="rangeBand" class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white">
            ${DAGGERHEART_RANGE_BANDS.map(
              (rb) => `<option value="${rb}" ${(activeAdv.rangeBand || "Melee") === rb ? "selected" : ""}>${rb}</option>`
            ).join("")}
          </select>
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-slate-400 mb-1">Damage Dice</label>
          <input type="text" data-enemy-field="damageDice" value="${escapeHtml(activeAdv.damageDice || "")}"
            placeholder="1d8+2 phy"
            class="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-rose-300 font-semibold" />
        </div>
      </div>

      <div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Adversary Experiences</label>
        <input type="text" data-enemy-field="experiences" value="${escapeHtml(activeAdv.experiences || "")}"
          placeholder="e.g., Forest Ambush +2, Keen Scent +3"
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-xs text-amber-200" />
      </div>
    `
    : "";

  const dhActionsColumn = activeAdv
    ? `
      <div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Motives &amp; Tactics</label>
        <input type="text" data-enemy-field="motivesTactics" value="${escapeHtml(activeAdv.motivesTactics || "")}"
          placeholder="e.g., Ambush isolated travelers, steal shiny valuables, flee when reduced to 2 HP"
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white" />
      </div>

      <div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Features (Passives, Actions &amp; Spend Fear Moves)</label>
        <textarea data-enemy-field="traitsDescription" rows="5"
          placeholder="Pack Tactics (Passive): ...&#10;Shadow Strike (Action - Spend 1 Fear): ...&#10;Relentless (Reaction): ..."
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeAdv.traitsDescription || "")}</textarea>
      </div>

      <div>
        <label class="block text-xs font-semibold text-slate-300 mb-1">Loot, Salvage &amp; Drops</label>
        <textarea data-enemy-field="droppedLoot" rows="3"
          placeholder="Gold handfuls, consumables, crafting materials..."
          class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100">${escapeHtml(activeAdv.droppedLoot || "")}</textarea>
      </div>

      <div class="space-y-2">
        <label class="block text-xs font-semibold text-slate-300">Adversary Artwork / Token URL (Optional)</label>
        <input type="url" data-enemy-field="imageUrl" value="${escapeHtml(activeAdv.imageUrl || "")}"
          placeholder="https://... (Paste a monster artwork or VTT token image link)"
          class="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white" />
        <div id="enemy-image-preview" class="border border-dashed border-slate-700 rounded-xl bg-slate-900/60 p-3 text-center">
          ${
            activeAdv.imageUrl
              ? `<img src="${escapeHtml(activeAdv.imageUrl)}" alt="Adversary Artwork" class="max-h-48 mx-auto rounded-lg border border-slate-700 object-contain" />`
              : `<p class="text-xs text-slate-500 py-4">Paste an image URL above to preview adversary artwork or a token here.</p>`
          }
        </div>
      </div>
    `
    : "";

  return `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
      <div>
        <h3 class="text-sm font-bold text-white">Daggerheart Adversary &amp; Environment Statblocks</h3>
        <p class="text-xs text-slate-400">Create adversaries with Tier, Role, Battle Points, Motives &amp; Tactics, Difficulty, Thresholds, and Fear Features.</p>
      </div>
      <button type="button" id="add-enemy-btn" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium transition shrink-0">
        <i data-lucide="plus" class="w-4 h-4"></i> Add Adversary
      </button>
    </div>

    ${
      enemies.length === 0
        ? `
          <div class="text-center py-12 border border-dashed border-slate-800 rounded-xl bg-slate-950/30">
            <i data-lucide="skull" class="w-8 h-8 text-slate-600 mx-auto mb-2"></i>
            <p class="text-sm font-medium text-slate-300">No Adversaries Added Yet</p>
            <p class="text-xs text-slate-500 mt-1">Click "Add Adversary" to create a Daggerheart statblock.</p>
          </div>
        `
        : `
          <div class="flex items-center gap-2 flex-wrap">
            ${enemies
              .map((en, i) => {
                const bp = getDaggerheartBattlePointCost(en.adversaryType || "Standard");
                return `
                  <button type="button" data-enemy-idx="${i}" class="select-enemy-btn px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    i === selectedEnemyIndex
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700"
                  }">
                    ${escapeHtml(en.name || `Adversary #${i + 1}`)}${en.adversaryType ? ` • ${escapeHtml(en.adversaryType)} (${bp} BP)` : ""}
                  </button>
                `;
              })
              .join("")}
          </div>

          ${
            activeAdv
              ? `
                <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
                  <div class="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
                    <div class="flex-1">
                      <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">Adversary / Environment Name</label>
                      <input type="text" data-enemy-field="name" value="${escapeHtml(activeAdv.name || "")}"
                        placeholder="e.g., Jagged Knife Bandit, Forest Wraith, Blighted Treant"
                        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white" />
                    </div>
                    <button type="button" id="delete-enemy-btn" class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-1.5 rounded border border-slate-800 transition self-end">
                      Remove
                    </button>
                  </div>

                  ${renderEnemySubtabBar(false)}

                  ${
                    isTwoCol
                      ? `
                        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                          <div class="xl:col-span-6 space-y-4">
                            ${dhStatsColumn}
                          </div>
                          <div class="xl:col-span-6 space-y-4">
                            ${dhActionsColumn}
                          </div>
                        </div>
                      `
                      : `
                        <div class="space-y-4">
                          ${showStats ? dhStatsColumn : ""}
                          ${showActions ? dhActionsColumn : ""}
                        </div>
                      `
                  }

                  <div class="pt-3 border-t border-slate-800/80">
                    <label class="block text-xs font-semibold text-slate-300 mb-1">Notes:</label>
                    <textarea data-enemy-field="notes" rows="3"
                      placeholder="Additional tactics, lore, or GM reminders for this adversary..."
                      class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">${escapeHtml(activeAdv.notes || "")}</textarea>
                  </div>
                </div>
              `
              : ""
          }
        `
    }
  `;
}

function wireEnemyControls(paneContainer, state, existingDoc, data, draftLifecycle) {
  const rerenderWithLocalData = (mutated = true) => {
    draftLifecycle?.persistLocalBeforeRerender(mutated);
    renderEnemiesChapter(paneContainer, state);
    if (window.lucide) window.lucide.createIcons();
  };

  paneContainer.querySelectorAll(".enemy-subtab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectEnemiesForm(paneContainer, data);
      activeEnemySubView = btn.getAttribute("data-enemy-subtab") || "all";
      rerenderWithLocalData(false);
    });
  });

  paneContainer.querySelector("#add-enemy-btn")?.addEventListener("click", () => {
    collectEnemiesForm(paneContainer, data);
    data.enemies.push({
      name: `Enemy ${data.enemies.length + 1}`,
      size: "Medium",
      creatureType: "",
      alignment: "",
      pf1eInit: "",
      pf1eAura: "",
      pf1eTouchAc: "",
      pf1eFlatFootedAc: "",
      pf1eAcBreakdown: "",
      pf1eFort: "",
      pf1eRef: "",
      pf1eWill: "",
      pf1eDr: "",
      pf1eSr: "",
      pf1eBab: "",
      pf1eCmb: "",
      pf1eCmd: "",
      pf1eFeats: "",
      pf1eSq: "",
      pf1eSpaceReach: "5 ft. / 5 ft.",
      pf1eRanged: "",
      pf1eSpells: "",
      pf1eEnvironment: "",
      pf1eOrganization: "",
      tier: "Tier 1 (Lvl 1)",
      adversaryType: "Standard",
      battlePoints: "2",
      motivesTactics: "",
      difficulty: "12",
      thresholdMajor: "6",
      thresholdSevere: "12",
      stress: "3",
      attackMod: "+1",
      weaponName: "",
      rangeBand: "Melee",
      damageDice: "",
      experiences: "",
      imageUrl: "",
      strength: "",
      dexterity: "",
      constitution: "",
      intelligence: "",
      wisdom: "",
      charisma: "",
      armorClass: "",
      hitPoints: "",
      speed: "",
      savingThrows: "",
      damageVulnerabilities: "",
      damageResistances: "",
      damageImmunities: "",
      conditionImmunities: "",
      traitsDescription: "",
      actions: "",
      bonusReactions: "",
      legendaryActions: "",
      droppedLoot: "",
      skills: "",
      senses: "",
      languages: "",
      challenge: ""
    });
    selectedEnemyIndex = data.enemies.length - 1;
    rerenderWithLocalData();
  });

  paneContainer.querySelectorAll(".select-enemy-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectEnemiesForm(paneContainer, data);
      selectedEnemyIndex = Number(btn.getAttribute("data-enemy-idx")) || 0;
      rerenderWithLocalData(false);
    });
  });

  const delBtn = paneContainer.querySelector("#delete-enemy-btn");
  delBtn?.addEventListener("click", () => {
    if (delBtn.dataset.armed !== "true") {
      delBtn.dataset.armed = "true";
      delBtn.textContent = "Click again to confirm";
      delBtn.classList.add("text-rose-400", "border-rose-700");
      return;
    }
    data.enemies.splice(selectedEnemyIndex, 1);
    selectedEnemyIndex = Math.max(0, selectedEnemyIndex - 1);
    rerenderWithLocalData();
  });

  const imgInput = paneContainer.querySelector('[data-enemy-field="imageUrl"]');
  const imgPreview = paneContainer.querySelector("#enemy-image-preview");
  imgInput?.addEventListener("input", () => {
    const val = imgInput.value.trim();
    if (imgPreview) {
      if (val) {
        imgPreview.innerHTML = `<img src="${escapeHtml(val)}" alt="Enemy Artwork" class="max-h-48 mx-auto rounded-lg border border-slate-700 object-contain" onerror="this.outerHTML='<p class=\\'text-xs text-rose-400 py-4\\'>Could not load image from that URL.</p>'" />`;
      } else {
        imgPreview.innerHTML = `<p class="text-xs text-slate-500 py-4">Paste an image URL above to preview enemy artwork or a token here.</p>`;
      }
    }
  });
}

function collectEnemiesForm(container, data) {
  container.querySelectorAll("[data-enemies-field]").forEach((el) => {
    data[el.getAttribute("data-enemies-field")] = el.value;
  });

  if (activeEnemiesTab === "bestiary" && data.enemies[selectedEnemyIndex]) {
    container.querySelectorAll("[data-enemy-field]").forEach((el) => {
      const eField = el.getAttribute("data-enemy-field");
      data.enemies[selectedEnemyIndex][eField] = el.value;
    });
  }
}

function renderField(fieldName, label, placeholder, value, rows = 3) {
  return `
    <div>
      <label class="block text-xs font-semibold text-slate-300 mb-1.5">${escapeHtml(label)}</label>
      <textarea data-enemies-field="${fieldName}" rows="${rows}" placeholder="${escapeHtml(placeholder)}"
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
