// ui-campaign.js
// Level 3: Campaign Builder workspace organized into the 12 Campaign Planner chapters,
// featuring a sleek fixed-width sticky Campaign Tome sidebar on desktop so the active
// chapter worksheet expands across wide PC monitors without wasted side margins.

import {
  createEntity,
  updateEntity,
  deleteEntity
} from "./firebase-manager.js";
import { setState } from "./state.js";
import { renderCampaignSettingChapter, SETTING_TABS } from "./chapter-setting.js";
import { renderPlotChapter, PLOT_TABS, DAGGERHEART_PLOT_TABS } from "./chapter-plot.js";
import { renderEncountersChapter, ENCOUNTERS_TABS } from "./chapter-encounters.js";
import { renderEnemiesChapter, ENEMIES_TABS } from "./chapter-enemies.js";
import { renderDeitiesChapter, DEITIES_TABS } from "./chapter-deities.js";
import { renderFactionsChapter, FACTIONS_TABS } from "./chapter-factions.js";
import { renderNpcChapter, NPC_TABS } from "./chapter-npc.js";
import { renderItemsChapter, ITEMS_TABS } from "./chapter-items.js";
import { renderCharactersChapter, CHARACTERS_TABS } from "./chapter-characters.js";
import { renderSessionLogChapter, SESSION_LOG_TABS } from "./chapter-session-log.js";
import { renderInitiativeChapter, INITIATIVE_TABS } from "./chapter-initiative.js";
import { renderTravelChapter, TRAVEL_TABS } from "./chapter-travel.js";
import {
  getPromptProgress,
  renderWorkspacePromptBanner,
  openPromptInterviewModal
} from "./prompt-guide.js";
import { isDaggerheart } from "./system-rulesets.js";
import { renderCampaignReaderView } from "./campaign-reader.js";
import {
  buildCodexRegistry,
  openCodexDirectoryModal,
  setCodexNavigationHandler
} from "./codex-linker.js";

export const PREP_PHASES = [
  { id: "phase-1", label: "Phase I • The Spark & Story" },
  { id: "phase-2", label: "Phase II • Cast & Factions" },
  { id: "phase-3", label: "Phase III • The Living World" },
  { id: "phase-4", label: "Phase IV • At the Table" }
];

export const CAMPAIGN_CHAPTERS = [
  {
    id: "plot-adventures",
    phaseId: "phase-1",
    label: "Premise & Story Arcs",
    icon: "compass",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/papyrus-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/101-circular-compass-rose-with-eight-ivory-points-and-teal-north-tip.png",
    mode: "collection",
    description: "Start here: define the central conflict, dramatic turning points, and session-ready quest hooks.",
    sections: PLOT_TABS
  },
  {
    id: "character-sheets",
    phaseId: "phase-1",
    label: "Heroes & Party Roster",
    icon: "user-check",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/potion-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/332-healing-bloom.png",
    mode: "collection",
    description: "Track your players' heroes, traits, gear, domain cards or spells, and party connections.",
    sections: CHARACTERS_TABS
  },
  {
    id: "npc",
    phaseId: "phase-2",
    label: "Cast of Characters",
    icon: "users",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/key-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/171-parchment-experience-medallion-with-ochre-open-book-silhouette.png",
    mode: "collection",
    description: "Create memorable allies, patrons, shopkeepers, and local townsfolk.",
    sections: NPC_TABS
  },
  {
    id: "faction",
    phaseId: "phase-2",
    label: "Factions & Rivalries",
    icon: "flag",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/shield-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/338-protective-ward.png",
    mode: "collection",
    description: "Map out guilds, orders, syndicates, political alliances, and competing agendas.",
    sections: FACTIONS_TABS
  },
  {
    id: "enemies",
    phaseId: "phase-2",
    label: "Villains & Threats",
    icon: "skull",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/heart-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/115-crimson-boss-encounter-crest-with-a-horned-skull.png",
    mode: "collection",
    description: "Design your primary antagonists, threat hierarchies, and adversary statblocks.",
    sections: ENEMIES_TABS
  },
  {
    id: "campaign-setting",
    phaseId: "phase-3",
    label: "Atlas & Realms",
    icon: "globe",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/chest-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/102-rolled-treasure-map-with-a-dotted-route-and-small-crimson-X-blank-margins.png",
    mode: "single",
    description: "Expand outward into your campaign frame, world truths, realms, settlements, and markets.",
    sections: SETTING_TABS
  },
  {
    id: "deities",
    phaseId: "phase-3",
    label: "Pantheons & Mythos",
    icon: "sun",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/star-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/341-sun-ray.png",
    mode: "collection",
    description: "Establish the gods, cosmic patrons, sacred orders, and creation myths of your world.",
    sections: DEITIES_TABS
  },
  {
    id: "item-list",
    phaseId: "phase-3",
    label: "Vault of Treasures",
    icon: "sword",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/sack-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/112-parchment-reward-pouch-card-with-a-drawstring-pouch-illustration-and-blank-lower-field.png",
    mode: "collection",
    description: "Catalog signature weapons, armor, relics, and domain cards or spells.",
    sections: ITEMS_TABS
  },
  {
    id: "session-log",
    phaseId: "phase-4",
    label: "Chronicle & Recaps",
    icon: "scroll-text",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/papyrus-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/396-scribing.png",
    mode: "collection",
    description: "Log session dates, key story beats, handouts, and cliffhangers for next time.",
    sections: SESSION_LOG_TABS
  },
  {
    id: "initiative-tracker",
    phaseId: "phase-4",
    label: "Encounter & Spotlight Board",
    icon: "swords",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/sword-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/301-power-slash.png",
    mode: "tool",
    description: "Run live combat with turn/spotlight tracking, HP/Stress/Fear, and battle maps.",
    sections: INITIATIVE_TABS
  },
  {
    id: "random-encounters",
    phaseId: "phase-4",
    label: "Wilderness & Road Events",
    icon: "dices",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/bar-bottle.png",
    parchmentIcon: "./Parchwood_UI_Kit/351-trail-sense.png",
    mode: "collection",
    description: "Build rollable day and night road encounters scaled to your party's tier.",
    sections: ENCOUNTERS_TABS
  },
  {
    id: "overland-travel",
    phaseId: "phase-4",
    label: "Journeys & Exploration",
    icon: "map",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/coins-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/129-ochre-coin-stack-emblem-with-dark-engraved-diamond-symbols.png",
    mode: "tool",
    description: "Roll weather, terrain hazards, foraging, camp events, and quick rules references.",
    sections: TRAVEL_TABS
  }
];

let activeChapterId = "plot-adventures";
let isMobileNavOpen = false;
let isReaderMode = false;
let isBulkEditMode = false;
let lastDhCampaignId = null;
let activeSectionMap = {
  "campaign-setting": "overview",
  "plot-adventures": "central-tension",
  "random-encounters": "encounter-tables",
  "enemies": "bbg-hierarchy",
  "deities": "religion-overview",
  "faction": "factions-overview",
  "npc": "npc-overview",
  "item-list": "general-items",
  "character-sheets": "party-roster",
  "session-log": "session-entries",
  "initiative-tracker": "combat-tracker",
  "overland-travel": "examples"
};

/**
 * Evaluates which chapters and subsections have populated content so the UI can
 * display a clear visual progression path (completed checkmarks & overall progress).
 */
export function getCampaignProgressionStats(state, resolvedChapters) {
  const entities = Array.isArray(state.entities) ? state.entities : [];
  const getData = (type) => entities.find((e) => e.type === type)?.systemData || {};

  const settingDoc = getData("campaign-setting");
  const plotDoc = getData("plot-adventures");
  const encountersDoc = getData("random-encounters");
  const enemiesDoc = getData("enemies");
  const deitiesDoc = getData("deities");
  const factionsDoc = getData("faction");
  const npcDoc = getData("npc");
  const itemsDoc = getData("item-list");
  const charsDoc = getData("character-sheets");
  const sessionsDoc = getData("session-log");
  const initDoc = getData("initiative-tracker");
  const travelDoc = getData("overland-travel");

  const hasText = (v) => typeof v === "string" ? v.trim().length > 0 : Boolean(v);

  const sectionDoneMap = {
    "plot-adventures:campaign-frame": hasText(plotDoc.frameName) || hasText(plotDoc.framePitch),
    "plot-adventures:central-tension":
      hasText(plotDoc.apocalypticEvent) || hasText(plotDoc.howToStop) || hasText(plotDoc.escalationPlotPoints),
    "plot-adventures:synopsis": hasText(plotDoc.centralTensionSynopsis),
    "plot-adventures:adventures": (plotDoc.adventures || []).length > 0,
    "plot-adventures:misc-notes": hasText(plotDoc.miscNotes),

    "character-sheets:party-roster": (charsDoc.characters || []).length > 0,
    "character-sheets:misc-notes": hasText(charsDoc.miscNotes),

    "npc:npc-overview":
      hasText(npcDoc.mainPlotNpcsNeeded) || hasText(npcDoc.townNpcsNeeded) || hasText(npcDoc.importantVsMinorNpcs),
    "npc:key-npcs": (npcDoc.keyNpcs || []).length > 0,
    "npc:minor-npcs": (npcDoc.minorNpcs || []).length > 0,
    "npc:misc-notes": hasText(npcDoc.miscNotes),

    "faction:factions-overview":
      hasText(factionsDoc.opposingFactionsCount) ||
      hasText(factionsDoc.factionsSummaryList) ||
      hasText(factionsDoc.mainQuestInteraction),
    "faction:faction-profiles": (factionsDoc.factions || []).length > 0,
    "faction:misc-notes": hasText(factionsDoc.miscNotes),

    "enemies:bbg-hierarchy":
      hasText(enemiesDoc.mainVillain) || hasText(enemiesDoc.villainMotivation) || hasText(enemiesDoc.enemyHierarchy),
    "enemies:bestiary": (enemiesDoc.enemies || []).length > 0,
    "enemies:misc-notes": hasText(enemiesDoc.miscNotes),

    "campaign-setting:overview":
      hasText(settingDoc.timePeriod) ||
      hasText(settingDoc.terrain) ||
      hasText(settingDoc.generalCulture) ||
      hasText(settingDoc.dhFramePitch),
    "campaign-setting:world-profile":
      hasText(settingDoc.worldName) || hasText(settingDoc.worldCharacteristics) || hasText(settingDoc.currentEvents),
    "campaign-setting:world-details":
      hasText(settingDoc.magicSystem) ||
      hasText(settingDoc.races) ||
      hasText(settingDoc.currencyEconomy) ||
      hasText(settingDoc.animalLife),
    "campaign-setting:world-map": hasText(settingDoc.worldMapUrl) || hasText(settingDoc.worldMapNotes),
    "campaign-setting:kingdoms": (settingDoc.kingdoms || []).length > 0,
    "campaign-setting:towns": (settingDoc.towns || []).length > 0,
    "campaign-setting:markets": (settingDoc.markets || []).length > 0,
    "campaign-setting:misc-notes": hasText(settingDoc.miscNotes),

    "deities:religion-overview":
      hasText(deitiesDoc.religionEssentialToPlot) || hasText(deitiesDoc.godsAndCharacteristicsOverview),
    "deities:deity-profiles": (deitiesDoc.deities || []).length > 0,
    "deities:misc-notes": hasText(deitiesDoc.miscNotes),

    "item-list:general-items": (itemsDoc.items || []).length > 0,
    "item-list:armor-list": (itemsDoc.armor || []).length > 0,
    "item-list:weapon-list": (itemsDoc.weapons || []).length > 0,
    "item-list:spell-list": (itemsDoc.spells || []).length > 0,
    "item-list:misc-notes": hasText(itemsDoc.miscNotes),

    "session-log:session-entries": (sessionsDoc.sessions || []).length > 0,
    "session-log:misc-notes": hasText(sessionsDoc.miscNotes),

    "initiative-tracker:combat-tracker":
      (initDoc.pcNpcs || []).some((r) => hasText(r.name)) || (initDoc.enemies || []).some((r) => hasText(r.name)),
    "initiative-tracker:misc-notes": hasText(initDoc.miscNotes),

    "random-encounters:encounter-tables": (encountersDoc.rows || []).some(
      (r) => hasText(r.enemies) || hasText(r.day) || hasText(r.night)
    ),
    "random-encounters:misc-notes": hasText(encountersDoc.miscNotes),

    "overland-travel:examples": true,
    "overland-travel:weather": (travelDoc.weatherSpringDay || []).some((r) => hasText(r.condition)),
    "overland-travel:terrain":
      (travelDoc.terrainForestPlains || []).some((r) => hasText(r.condition)) || hasText(travelDoc.travelMapUrl),
    "overland-travel:hunting": (travelDoc.huntingSuccess || []).some((r) => hasText(r.event)),
    "overland-travel:discovery": (travelDoc.discoverySuccess || []).some((r) => hasText(r.event)),
    "overland-travel:camping": (travelDoc.campingSuccess || []).some((r) => hasText(r.event)),
    "overland-travel:exploration": (travelDoc.explorationSuccess || []).some((r) => hasText(r.event)),
    "overland-travel:travel-npc": (travelDoc.npcSuccess || []).some((r) => hasText(r.event)),
    "overland-travel:bard-performance": (travelDoc.bardSuccess || []).some((r) => hasText(r.event)),
    "overland-travel:misc-notes": hasText(travelDoc.miscNotes)
  };

  let coreTotal = 0;
  let coreCompleted = 0;
  const chapterCompleteMap = {};

  resolvedChapters.forEach((chap) => {
    const coreSecs = (chap.sections || []).filter((s) => s.id !== "misc-notes" && s.id !== "examples");
    let chapHasAny = false;
    coreSecs.forEach((sec) => {
      coreTotal += 1;
      if (sectionDoneMap[`${chap.id}:${sec.id}`]) {
        coreCompleted += 1;
        chapHasAny = true;
      }
    });
    chapterCompleteMap[chap.id] = chapHasAny;
  });

  const percent = coreTotal > 0 ? Math.round((coreCompleted / coreTotal) * 100) : 0;

  return {
    sectionDoneMap,
    chapterCompleteMap,
    coreCompleted,
    coreTotal,
    percent
  };
}

export function renderCampaignWorkspace(container, state) {
  const sys = state.activeSystem;
  const camp = state.activeCampaign;
  if (!sys || !camp) return;

  if (isReaderMode) {
    renderCampaignReaderView(container, state, () => {
      isReaderMode = false;
      renderCampaignWorkspace(container, state);
      if (window.lucide) window.lucide.createIcons();
    });
    return;
  }

  const dhMode = isDaggerheart(state);
  if (dhMode && lastDhCampaignId !== camp.id) {
    lastDhCampaignId = camp.id;
    activeSectionMap["plot-adventures"] = "campaign-frame";
  } else if (!dhMode && activeSectionMap["plot-adventures"] === "campaign-frame") {
    activeSectionMap["plot-adventures"] = "central-tension";
  }

  const resolvedChapters = CAMPAIGN_CHAPTERS.map((chap) =>
    chap.id === "plot-adventures"
      ? { ...chap, sections: dhMode ? DAGGERHEART_PLOT_TABS : PLOT_TABS }
      : chap
  );

  const currentChapter =
    resolvedChapters.find((c) => c.id === activeChapterId) || resolvedChapters[0];

  const currentChapterIndex = resolvedChapters.findIndex((c) => c.id === currentChapter.id);
  const currentSecList = currentChapter.sections || [];
  const currentSecId = activeSectionMap[currentChapter.id] || currentSecList[0]?.id;
  const currentSecObj = currentSecList.find((s) => s.id === currentSecId) || currentSecList[0] || null;
  const promptProgress = getPromptProgress(state.entities);
  const codexEntries = buildCodexRegistry(state.entities);
  const progressionStats = getCampaignProgressionStats(state, resolvedChapters);

  const chapterEntries = state.entities.filter(
    (e) => e.type === currentChapter.id || e.type === currentChapter.label
  );

  const activeEntry =
    chapterEntries.find((e) => e.id === state.activeEntity?.id) || chapterEntries[0] || null;

  container.innerHTML = `
    <!-- Breadcrumb Hierarchy: Game Systems > Active System > Active Campaign -->
    <nav class="flex items-center justify-between gap-2 text-sm text-slate-300 mb-4 sm:mb-5 flex-wrap">
      <div class="flex items-center gap-1.5 sm:gap-2.5 flex-wrap min-w-0">
        <button id="ws-nav-systems" class="rpg-btn-secondary px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5">
          <img src="./GUI_Fantasy_RPG_Kit/back-btn.png" alt="Systems" class="w-4 h-4 object-contain" onerror="this.style.display='none'" />
          <span>Game Systems</span>
        </button>
        <i data-lucide="chevron-right" class="w-4 h-4 text-slate-500"></i>
        <button id="ws-nav-campaigns" class="rpg-btn-secondary px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium max-w-[140px] sm:max-w-none truncate">
          ${escapeHtml(sys.name)}
        </button>
        <i data-lucide="chevron-right" class="w-4 h-4 text-slate-500"></i>
        <span class="rpg-slot-long px-2.5 sm:px-3 py-1 rounded-full text-amber-200 font-medium text-xs max-w-[180px] sm:max-w-none truncate">
          ${escapeHtml(camp.title)}
        </span>
      </div>

      <div class="flex items-center gap-2 flex-wrap shrink-0">
        <button type="button" id="toggle-bulk-edit-mode-btn"
          title="Switch between scannable formatted cards and open text boxes"
          class="rpg-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5">
          <i data-lucide="${isBulkEditMode ? "eye" : "edit-3"}" class="w-3.5 h-3.5"></i>
          <span>${isBulkEditMode ? "Formatted View" : "Edit All Boxes"}</span>
        </button>

        <button type="button" id="open-reader-mode-btn"
          class="rpg-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0">
          <i data-lucide="book-open-check" class="w-3.5 h-3.5"></i>
          <span>Read Tome / PDF</span>
        </button>
      </div>
    </nav>

    <!-- Campaign Muse Guided Prompt Banner -->
    <div id="workspace-prompt-banner-slot"></div>

    <!-- Widescreen Desktop Flex Shell: Fixed-Width Sticky Sidebar + Full-Width Active Worksheet -->
    <div class="flex flex-col lg:flex-row gap-4 sm:gap-6 items-start">

      <!-- Left Sidebar: Campaign Header & 12-Chapter Nested Vertical Navigation -->
      <aside class="w-full lg:w-[295px] xl:w-[315px] shrink-0 lg:sticky lg:top-20 rpg-panel rounded-xl overflow-hidden">
        <div class="p-3 sm:p-3.5 border-b border-slate-800/80">
          <div class="rpg-bar-stamina w-full mb-2 sm:mb-2.5 opacity-90"></div>
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-[10px] font-bold uppercase tracking-widest text-amber-300/90 mb-0.5">
                Campaign Tome
              </div>
              <h2 class="font-rpg-display text-sm sm:text-base font-bold text-amber-50 truncate">
                ${escapeHtml(camp.title)}
              </h2>
            </div>

            <button type="button" id="mobile-tome-toggle-btn"
              class="lg:hidden rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 shrink-0">
              <i data-lucide="${isMobileNavOpen ? "chevron-up" : "menu"}" class="w-3.5 h-3.5"></i>
              <span>${isMobileNavOpen ? "Hide" : "Chapters"}</span>
            </button>
          </div>

          <!-- Overall Campaign Build Progress Bar -->
          <div class="mt-2.5 p-2 rounded-lg bg-slate-950/65 border border-slate-800/80 space-y-1.5">
            <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
              <span class="text-slate-300">Tome Progress</span>
              <span class="text-amber-300">${progressionStats.coreCompleted}/${progressionStats.coreTotal} Parts (${progressionStats.percent}%)</span>
            </div>
            <div class="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
              <div class="h-full bg-amber-400 rounded-full transition-all duration-300" style="width: ${progressionStats.percent}%"></div>
            </div>
          </div>

          <!-- Launch Guided Worldbuilding Interview & Codex Buttons -->
          <div class="mt-2 space-y-1.5">
            <button type="button" id="open-campaign-muse-btn"
              class="rpg-btn-primary w-full text-xs py-1.5 px-2.5 rounded-lg font-semibold flex items-center justify-between gap-1.5">
              <span class="flex items-center gap-1.5 min-w-0">
                <i data-lucide="sparkles" class="w-3.5 h-3.5 shrink-0"></i>
                <span class="truncate">Guide Me (Prompts)</span>
              </span>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-black/25 shrink-0 whitespace-nowrap">
                ${promptProgress.answeredCount}/${promptProgress.totalCount}
              </span>
            </button>

            <button type="button" id="open-campaign-codex-btn"
              class="rpg-btn-secondary w-full text-xs py-1.5 px-2.5 rounded-lg font-semibold flex items-center justify-between gap-1.5">
              <span class="flex items-center gap-1.5 min-w-0">
                <i data-lucide="book-marked" class="w-3.5 h-3.5 shrink-0"></i>
                <span class="truncate">Campaign Codex</span>
              </span>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-black/25 shrink-0 whitespace-nowrap">
                ${codexEntries.length}
              </span>
            </button>
          </div>
        </div>
        <nav id="campaign-tome-nav" class="${isMobileNavOpen ? "block" : "hidden"} lg:block p-2.5 space-y-3 max-h-[65vh] lg:max-h-[76vh] overflow-y-auto">
          ${(() => {
            const settingDoc = state.entities.find((e) => e.type === "campaign-setting")?.systemData || {};
            const plotDoc = state.entities.find((e) => e.type === "plot-adventures")?.systemData || {};
            const encountersDoc = state.entities.find((e) => e.type === "random-encounters")?.systemData || {};
            const enemiesDoc = state.entities.find((e) => e.type === "enemies")?.systemData || {};
            const deitiesDoc = state.entities.find((e) => e.type === "deities")?.systemData || {};
            const factionsDoc = state.entities.find((e) => e.type === "faction")?.systemData || {};
            const npcDoc = state.entities.find((e) => e.type === "npc")?.systemData || {};
            const itemsDoc = state.entities.find((e) => e.type === "item-list")?.systemData || {};
            const charsDoc = state.entities.find((e) => e.type === "character-sheets")?.systemData || {};
            const sessionsDoc = state.entities.find((e) => e.type === "session-log")?.systemData || {};

            return PREP_PHASES.map((phase) => {
              const phaseChapters = resolvedChapters.filter((c) => c.phaseId === phase.id);
              return `
                <div class="space-y-1.5">
                  <div class="px-2 pt-1 text-[10px] font-bold uppercase tracking-widest text-amber-300/80">
                    ${escapeHtml(phase.label)}
                  </div>
                  ${phaseChapters
                    .map((chap) => {
                      const idx = resolvedChapters.findIndex((c) => c.id === chap.id);
                      const isSelected = chap.id === currentChapter.id;
                      const isChapStarted = Boolean(progressionStats.chapterCompleteMap[chap.id]);
                      const sections = chap.sections || [];
                      const activeSecId = activeSectionMap[chap.id] || sections[0]?.id;
                      const count = state.entities.filter(
                        (e) => e.type === chap.id || e.type === chap.label
                      ).length;

                      return `
                        <div class="rpg-sidebar-group rounded-lg ${isSelected ? "bg-slate-950/75 border border-amber-500/30 pb-1.5 shadow-inner" : ""}">
                          <button data-chapter-id="${chap.id}" class="chapter-nav-btn w-full flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-left text-xs font-medium transition ${
                            isSelected
                              ? "rpg-btn-primary text-amber-100 font-semibold"
                              : "text-slate-300 hover:bg-slate-900/80 hover:text-amber-100"
                          }">
                            <span class="flex items-center gap-2 min-w-0">
                              <span class="rpg-slot-small w-6 h-6 p-0.5 shrink-0">
                                <img src="${chap.rpgIcon}" data-parchment-src="${chap.parchmentIcon}" alt="" class="w-4 h-4 object-contain" onerror="this.style.display='none'" />
                              </span>
                              <span class="truncate">${idx + 1}. ${escapeHtml(chap.label)}</span>
                            </span>
                            <span class="flex items-center gap-1 shrink-0">
                              ${
                                isChapStarted && !isSelected
                                  ? `<span class="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-950/90 text-emerald-300 border border-emerald-700/60 font-bold" title="Chapter started">✓</span>`
                                  : ""
                              }
                              ${
                                count > 0 && sections.length === 0
                                  ? `<span class="text-[10px] px-1.5 py-0.5 rounded-full ${
                                      isSelected
                                        ? "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                                        : "bg-slate-800 text-slate-400"
                                    }">${count}</span>`
                                  : ""
                              }
                              ${
                                sections.length > 0
                                  ? `<i data-lucide="${isSelected ? "chevron-down" : "chevron-right"}" class="w-3.5 h-3.5 opacity-85"></i>`
                                  : ""
                              }
                            </span>
                          </button>

                          ${
                            isSelected && sections.length > 0
                              ? `
                                <div class="mt-1.5 mx-1.5 pl-2 border-l border-amber-500/30 space-y-1">
                                  ${sections
                                    .map((sec) => {
                                      const isSecActive = sec.id === activeSecId;
                                      const isSecDone = Boolean(
                                        progressionStats.sectionDoneMap[`${chap.id}:${sec.id}`]
                                      );
                                      let secCount = 0;
                                      if (sec.id === "kingdoms") secCount = (settingDoc.kingdoms || []).length;
                                      if (sec.id === "towns") secCount = (settingDoc.towns || []).length;
                                      if (sec.id === "markets") secCount = (settingDoc.markets || []).length;
                                      if (sec.id === "campaign-frame" && (plotDoc.frameName || plotDoc.framePitch)) secCount = 1;
                                      if (sec.id === "adventures") secCount = (plotDoc.adventures || []).length;
                                      if (sec.id === "encounter-tables") secCount = (encountersDoc.rows || []).length;
                                      if (sec.id === "bestiary") secCount = (enemiesDoc.enemies || []).length;
                                      if (sec.id === "deity-profiles") secCount = (deitiesDoc.deities || []).length;
                                      if (sec.id === "faction-profiles") secCount = (factionsDoc.factions || []).length;
                                      if (sec.id === "key-npcs") secCount = (npcDoc.keyNpcs || []).length;
                                      if (sec.id === "minor-npcs") secCount = (npcDoc.minorNpcs || []).length;
                                      if (sec.id === "general-items") secCount = (itemsDoc.items || []).length;
                                      if (sec.id === "armor-list") secCount = (itemsDoc.armor || []).length;
                                      if (sec.id === "weapon-list") secCount = (itemsDoc.weapons || []).length;
                                      if (sec.id === "spell-list") secCount = (itemsDoc.spells || []).length;
                                      if (sec.id === "party-roster") secCount = (charsDoc.characters || []).length;
                                      if (sec.id === "session-entries") secCount = (sessionsDoc.sessions || []).length;

                                      return `
                                        <button type="button" data-chapter-id="${chap.id}" data-section-id="${sec.id}"
                                          class="chapter-section-btn w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-md text-left text-[11px] transition ${
                                            isSecActive
                                              ? "rpg-slot-long text-amber-200 font-semibold"
                                              : "text-slate-400 hover:text-amber-100 hover:bg-slate-900/70"
                                          }">
                                          <span class="flex items-center gap-1.5 min-w-0">
                                            ${
                                              isSecDone
                                                ? `<span class="text-emerald-400 font-bold text-[10px] shrink-0">✓</span>`
                                                : `<i data-lucide="${sec.icon}" class="w-3.5 h-3.5 shrink-0 ${
                                                    isSecActive ? "text-amber-300" : "text-slate-500"
                                                  }"></i>`
                                            }
                                            <span class="truncate">${escapeHtml(sec.label)}</span>
                                          </span>
                                          ${
                                            secCount > 0
                                              ? `<span class="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-950/90 text-amber-200/90 border border-amber-500/30 shrink-0">${secCount}</span>`
                                              : ""
                                          }
                                        </button>
                                      `;
                                    })
                                    .join("")}
                                </div>
                              `
                              : ""
                          }
                        </div>
                      `;
                    })
                    .join("")}
                </div>
              `;
            }).join("");
          })()}
        </nav>
      </aside>

      <!-- Right Main Pane: Expands Across Full Desktop Screen Width -->
      <section id="chapter-main-pane" class="rpg-workspace-pane w-full flex-1 min-w-0 rpg-panel-ornate rounded-xl p-4 sm:p-6 xl:p-7 min-h-[65vh] sm:min-h-[72vh] flex flex-col">
        
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-5 border-b border-slate-800">
          <div class="flex items-start gap-3">
            <div class="rpg-slot-medium w-11 h-11 p-1.5 shrink-0">
              <img src="${currentChapter.rpgIcon}" data-parchment-src="${currentChapter.parchmentIcon}" alt="" class="w-7 h-7 object-contain" onerror="this.style.display='none'" />
            </div>
            <div>
              <h1 class="text-xl font-bold text-amber-100">${escapeHtml(currentChapter.label)}</h1>
              <p class="text-slate-300 text-xs sm:text-sm mt-1">${escapeHtml(currentChapter.description)}</p>
            </div>
          </div>

          <button id="chapter-new-entry-btn" class="rpg-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold shrink-0">
            <i data-lucide="plus" class="w-4 h-4 text-amber-300"></i> Add ${escapeHtml(currentChapter.label)} Entry
          </button>
        </div>

        ${
          chapterEntries.length === 0
            ? `
              <div class="flex-1 flex flex-col items-center justify-center text-center py-12 border border-slate-800/60 rounded-xl bg-slate-950/40">
                <i data-lucide="${currentChapter.icon}" class="w-8 h-8 text-slate-600 mb-2"></i>
                <p class="text-sm font-medium text-slate-300">No entries in ${escapeHtml(currentChapter.label)} yet</p>
              </div>
            `
            : `
              <div class="grid grid-cols-1 md:grid-cols-12 gap-4 flex-1">
                <div class="md:col-span-4 border border-slate-800 rounded-xl bg-slate-950/50 divide-y divide-slate-800/70 max-h-[50vh] overflow-y-auto">
                  ${chapterEntries
                    .map(
                      (ent) => `
                    <div data-entity-id="${ent.id}" class="entity-item p-3 cursor-pointer transition ${
                        activeEntry?.id === ent.id
                          ? "bg-amber-950/40 border-l-2 border-amber-400"
                          : "hover:bg-slate-850"
                      }">
                      <div class="font-medium text-xs text-white truncate">${escapeHtml(ent.title)}</div>
                    </div>
                  `
                    )
                    .join("")}
                </div>

                <div class="md:col-span-8 flex flex-col border border-slate-800 rounded-xl bg-slate-950/50 p-4">
                  ${
                    activeEntry
                      ? `
                        <div class="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-800">
                          <input type="text" id="edit-entity-title" value="${escapeHtml(activeEntry.title)}"
                            class="flex-1 bg-transparent text-base font-bold text-white focus:outline-none border-b border-transparent focus:border-amber-400" />
                          <div class="flex items-center gap-2">
                            <span id="save-indicator" class="text-xs text-slate-400">Saved</span>
                            <button id="save-entity-btn" class="rpg-btn-primary inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold">
                              <i data-lucide="save" class="w-3.5 h-3.5"></i> Save
                            </button>
                            <button id="delete-entity-btn" title="Delete Entry" class="p-1 text-slate-400 hover:text-rose-400 rounded transition">
                              <i data-lucide="trash-2" class="w-4 h-4"></i>
                            </button>
                          </div>
                        </div>
                        <textarea id="edit-entity-content" placeholder="Notes for ${escapeHtml(currentChapter.label)}..."
                          class="flex-1 min-h-[260px] w-full rounded-lg p-3 text-xs sm:text-sm leading-relaxed focus:outline-none resize-none font-mono">${escapeHtml(activeEntry.content || "")}</textarea>
                      `
                      : ""
                  }
                </div>
              </div>
            `
        }

        <!-- Chapter Misc Notes -->
        <div class="mt-6 pt-5 border-t border-slate-800">
          <div class="flex items-center justify-between mb-2">
            <label class="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <i data-lucide="sticky-note" class="w-3.5 h-3.5 text-amber-400"></i> ${escapeHtml(currentChapter.label)} — Misc Notes
            </label>
            <div class="flex items-center gap-2">
              <span id="misc-notes-status" class="text-[11px] text-slate-500"></span>
              <button type="button" id="save-misc-notes-btn" class="rpg-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium">
                <i data-lucide="save" class="w-3 h-3"></i> Save Notes
              </button>
            </div>
          </div>
          <textarea id="chapter-misc-notes-input" rows="4"
            placeholder="Jot down general notes, ideas, or reminders for ${escapeHtml(currentChapter.label)}..."
            class="w-full px-3.5 py-2 rounded-lg text-sm focus:outline-none">${escapeHtml(
              state.entities.find((e) => e.type === `${currentChapter.id}-misc`)?.content || ""
            )}</textarea>
        </div>

      </section>
    </div>

    <!-- New Entry Modal -->
    <div id="new-entity-modal" class="hidden fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div class="rpg-panel-ornate rounded-2xl max-w-md w-full p-5 sm:p-6 max-h-[90vh] overflow-y-auto">
        <div class="flex items-center justify-between mb-2">
          <h2 class="text-lg font-bold text-amber-100">New ${escapeHtml(currentChapter.label)} Entry</h2>
          <button id="close-entity-modal" class="rpg-icon-btn w-7 h-7" title="Close">
            <img src="./GUI_Fantasy_RPG_Kit/close-btn.png" alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
          </button>
        </div>
        <div class="rpg-divider mb-4"></div>
        <form id="create-entity-form" class="space-y-4">
          <div>
            <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">Entry Title *</label>
            <input type="text" id="new-ent-title" required placeholder="e.g. Session 1, Lord Vance, Tavern Rumors..."
              class="w-full px-3.5 py-2 rounded-lg text-sm focus:outline-none" />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" id="cancel-entity-modal" class="rpg-btn-secondary px-4 py-2 text-xs font-medium rounded-lg">Cancel</button>
            <button type="submit" class="rpg-btn-primary px-4 py-2 text-xs font-semibold rounded-lg">Create Entry</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const jumpToChapterSection = (chapId, secId) => {
    activeChapterId = chapId;
    if (secId) {
      activeSectionMap[chapId] = secId;
    }
    isMobileNavOpen = false;
    renderCampaignWorkspace(container, state);
    if (window.lucide) window.lucide.createIcons();
    document.getElementById("chapter-main-pane")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  setCodexNavigationHandler(jumpToChapterSection);

  const bannerSlot = container.querySelector("#workspace-prompt-banner-slot");
  renderWorkspacePromptBanner(bannerSlot, state, jumpToChapterSection);

  container.querySelector("#open-campaign-muse-btn")?.addEventListener("click", () => {
    openPromptInterviewModal(state, null, jumpToChapterSection);
  });

  container.querySelector("#open-campaign-codex-btn")?.addEventListener("click", () => {
    openCodexDirectoryModal();
  });

  container.querySelector("#open-reader-mode-btn")?.addEventListener("click", () => {
    isReaderMode = true;
    renderCampaignWorkspace(container, state);
    if (window.lucide) window.lucide.createIcons();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  container.querySelector("#toggle-bulk-edit-mode-btn")?.addEventListener("click", () => {
    isBulkEditMode = !isBulkEditMode;
    document.body.dataset.bulkEditMode = isBulkEditMode ? "true" : "false";
    renderCampaignWorkspace(container, state);
    if (window.lucide) window.lucide.createIcons();
  });
  document.body.dataset.bulkEditMode = isBulkEditMode ? "true" : "false";

  const mainPane = container.querySelector("#chapter-main-pane");
  if (currentChapter.id === "campaign-setting") {
    renderCampaignSettingChapter(mainPane, state, {
      activeSectionId: activeSectionMap["campaign-setting"],
      onSectionChange: (secId) => {
        activeSectionMap["campaign-setting"] = secId;
        renderCampaignWorkspace(container, state);
        if (window.lucide) window.lucide.createIcons();
      }
    });
  } else if (currentChapter.id === "plot-adventures") {
    renderPlotChapter(mainPane, state, {
      activeSectionId: activeSectionMap["plot-adventures"],
      onSectionChange: (secId) => {
        activeSectionMap["plot-adventures"] = secId;
        renderCampaignWorkspace(container, state);
        if (window.lucide) window.lucide.createIcons();
      }
    });
  } else if (currentChapter.id === "random-encounters") {
    renderEncountersChapter(mainPane, state, {
      activeSectionId: activeSectionMap["random-encounters"],
      onSectionChange: (secId) => {
        activeSectionMap["random-encounters"] = secId;
        renderCampaignWorkspace(container, state);
        if (window.lucide) window.lucide.createIcons();
      }
    });
  } else if (currentChapter.id === "enemies") {
    renderEnemiesChapter(mainPane, state, {
      activeSectionId: activeSectionMap["enemies"],
      onSectionChange: (secId) => {
        activeSectionMap["enemies"] = secId;
        renderCampaignWorkspace(container, state);
        if (window.lucide) window.lucide.createIcons();
      }
    });
  } else if (currentChapter.id === "deities") {
    renderDeitiesChapter(mainPane, state, {
      activeSectionId: activeSectionMap["deities"],
      onSectionChange: (secId) => {
        activeSectionMap["deities"] = secId;
        renderCampaignWorkspace(container, state);
        if (window.lucide) window.lucide.createIcons();
      }
    });
  } else if (currentChapter.id === "faction") {
    renderFactionsChapter(mainPane, state, {
      activeSectionId: activeSectionMap["faction"],
      onSectionChange: (secId) => {
        activeSectionMap["faction"] = secId;
        renderCampaignWorkspace(container, state);
        if (window.lucide) window.lucide.createIcons();
      }
    });
  } else if (currentChapter.id === "npc") {
    renderNpcChapter(mainPane, state, {
  // Inject Step-by-Step Sectional Progression Trail + DM Section Readiness Override Bar
  const activeStepIdx = Math.max(
    0,
    currentSecList.findIndex((s) => s.id === currentSecId)
  );
  const nextStepObj = currentSecList[activeStepIdx + 1] || null;
  const nextChapterObj = resolvedChapters[currentChapterIndex + 1] || null;
  const activeSecFullKey = `${currentChapter.id}:${currentSecId}`;
  const activeSecMeta = progressionStats.sectionMetaMap[activeSecFullKey] || {
    autoDone: false,
    overrideStatus: "auto",
    overrideNote: "",
    effectiveDone: false,
    isInfinite: false,
    count: 0
  };

  const statusPillHtml =
    activeSecMeta.overrideStatus === "complete"
      ? `<span class="rpg-override-pill is-ready">✓ Ready (DM Override)</span>`
      : activeSecMeta.overrideStatus === "incomplete"
      ? `<span class="rpg-override-pill is-incomplete">✎ Needs Prep (DM Override)</span>`
      : activeSecMeta.autoDone
      ? `<span class="rpg-override-pill is-ready">✓ ${activeSecMeta.isInfinite ? `Populated (${activeSecMeta.count})` : "Ready (Auto)"}</span>`
      : `<span class="rpg-override-pill is-auto">○ Not Started Yet</span>`;

  const stepperBar = document.createElement("div");
  stepperBar.className = "rpg-progression-stepper mb-5 space-y-3";
  stepperBar.innerHTML = `
    ${
      currentSecList.length > 1
        ? `
          <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div class="flex items-center gap-1.5 flex-wrap">
              ${currentSecList
                .map((sec, sIdx) => {
                  const isCur = sec.id === currentSecId;
                  const sMeta = progressionStats.sectionMetaMap[`${currentChapter.id}:${sec.id}`] || {};
                  const isDone = Boolean(sMeta.effectiveDone);
                  const isIncOv = sMeta.overrideStatus === "incomplete";
                  return `
                    <button type="button" data-step-sec-id="${sec.id}"
                      title="${escapeHtml(sMeta.overrideNote || "")}"
                      class="workspace-step-pill rpg-step-pill ${
                        isCur ? "is-current" : isIncOv ? "is-incomplete" : isDone ? "is-done" : ""
                      }">
                      <span class="rpg-step-num">${isIncOv ? "✎" : isDone ? "✓" : sIdx + 1}</span>
                      <span>${escapeHtml(sec.label)}</span>
                      ${sMeta.count > 0 ? `<span class="opacity-80 text-[10px]">(${sMeta.count})</span>` : ""}
                    </button>
                    ${
                      sIdx < currentSecList.length - 1
                        ? `<i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-600 shrink-0"></i>`
                        : ""
                    }
                  `;
                })
                .join("")}
            </div>

            <div class="flex items-center gap-2 shrink-0 self-end xl:self-auto">
              ${
                nextStepObj
                  ? `<button type="button" id="workspace-next-step-btn"
                      class="rpg-btn-secondary text-xs px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5">
                      <span>Next: ${escapeHtml(nextStepObj.label)}</span>
                      <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                    </button>`
                  : nextChapterObj
                  ? `<button type="button" id="workspace-next-chapter-btn"
                      class="rpg-btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5">
                      <span>Next Chapter: ${escapeHtml(nextChapterObj.label)}</span>
                      <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                    </button>`
                  : ""
              }
            </div>
          </div>
        `
        : ""
    }

    <!-- DM Section Readiness Override & Reminder Note Strip -->
    <div class="rpg-dm-override-bar ${currentSecList.length > 1 ? "pt-2.5 border-t border-slate-800/70" : ""} flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
      <div class="flex items-center gap-2 flex-wrap shrink-0">
        ${statusPillHtml}
        <div class="flex items-center gap-1">
          <button type="button" id="dm-override-complete-btn"
            title="Mark this section Ready for play"
            class="px-2.5 py-1 rounded-md text-[11px] font-semibold border transition ${
              activeSecMeta.overrideStatus === "complete"
                ? "bg-emerald-700/80 border-emerald-400 text-white"
                : "bg-slate-900/80 border-slate-700 text-slate-300 hover:border-emerald-500/60 hover:text-emerald-200"
            }">
            ✓ Mark Ready
          </button>
          <button type="button" id="dm-override-incomplete-btn"
            title="Override as Incomplete / Needs More Prep"
            class="px-2.5 py-1 rounded-md text-[11px] font-semibold border transition ${
              activeSecMeta.overrideStatus === "incomplete"
                ? "bg-amber-600/85 border-amber-300 text-white"
                : "bg-slate-900/80 border-slate-700 text-slate-300 hover:border-amber-500/60 hover:text-amber-200"
            }">
            ✎ Needs Prep
          </button>
          ${
            activeSecMeta.overrideStatus !== "auto"
              ? `<button type="button" id="dm-override-auto-btn"
                  title="Return to automatic status detection"
                  class="px-2 py-1 rounded-md text-[11px] text-slate-400 hover:text-white underline">
                  Reset Auto
                </button>`
              : ""
          }
        </div>
      </div>

      <div class="flex items-center gap-1.5 flex-1 min-w-0 max-w-2xl">
        <i data-lucide="message-square-warning" class="w-3.5 h-3.5 text-amber-400/80 shrink-0"></i>
        <input type="text" id="dm-override-note-input"
          value="${escapeHtml(activeSecMeta.overrideNote || "")}"
          placeholder="Optional prep reminder (e.g., &quot;A cool shop with flying cats maybe&quot;)..."
          class="flex-1 min-w-0 px-2.5 py-1 rounded-md text-xs focus:outline-none" />
        <button type="button" id="dm-override-note-save-btn"
          class="rpg-btn-secondary px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0">
          Save Note
        </button>
      </div>
    </div>
  `;

  const firstHeaderBlock = mainPane.firstElementChild;
  if (firstHeaderBlock && firstHeaderBlock.nextSibling) {
    mainPane.insertBefore(stepperBar, firstHeaderBlock.nextSibling);
  } else {
    mainPane.prepend(stepperBar);
  }

  // Persist DM Section Override & Reminder Note in Firestore (`type: "section-status"`)
  const persistSectionOverride = async (nextStatus, nextNote) => {
    const existingStatusDoc = state.entities.find((e) => e.type === "section-status");
    const sysData = JSON.parse(JSON.stringify(existingStatusDoc?.systemData || {}));
    if (!sysData.overrides || typeof sysData.overrides !== "object") {
      sysData.overrides = {};
    }

    const cleanNote = String(nextNote || "").trim();
    if (nextStatus === "auto" && !cleanNote) {
      delete sysData.overrides[activeSecFullKey];
    } else {
      sysData.overrides[activeSecFullKey] = {
        status: nextStatus,
        note: cleanNote
      };
    }

    if (existingStatusDoc && existingStatusDoc.id) {
      await updateEntity(existingStatusDoc.id, { systemData: sysData });
    } else {
      await createEntity({
        type: "section-status",
        title: "DM Section Readiness Overrides",
        content: "Section readiness statuses and prep reminders",
        systemData: sysData
      });
    }
  };

  stepperBar.querySelector("#dm-override-complete-btn")?.addEventListener("click", async () => {
    const noteVal = stepperBar.querySelector("#dm-override-note-input")?.value || "";
    const nextStatus = activeSecMeta.overrideStatus === "complete" ? "auto" : "complete";
    await persistSectionOverride(nextStatus, noteVal);
  });

  stepperBar.querySelector("#dm-override-incomplete-btn")?.addEventListener("click", async () => {
    const noteVal = stepperBar.querySelector("#dm-override-note-input")?.value || "";
    const nextStatus = activeSecMeta.overrideStatus === "incomplete" ? "auto" : "incomplete";
    await persistSectionOverride(nextStatus, noteVal);
  });

  stepperBar.querySelector("#dm-override-auto-btn")?.addEventListener("click", async () => {
    const noteVal = stepperBar.querySelector("#dm-override-note-input")?.value || "";
    await persistSectionOverride("auto", noteVal);
  });

  const noteInputEl = stepperBar.querySelector("#dm-override-note-input");
  const noteSaveBtn = stepperBar.querySelector("#dm-override-note-save-btn");
  const handleSaveOverrideNote = async () => {
    const noteVal = noteInputEl?.value || "";
    if (noteSaveBtn) noteSaveBtn.textContent = "Saving...";
    await persistSectionOverride(activeSecMeta.overrideStatus, noteVal);
  };
  noteSaveBtn?.addEventListener("click", handleSaveOverrideNote);
  noteInputEl?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSaveOverrideNote();
    }
  });

  stepperBar.querySelectorAll(".workspace-step-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetSec = btn.getAttribute("data-step-sec-id");
      if (targetSec && targetSec !== currentSecId) {
        jumpToChapterSection(currentChapter.id, targetSec);
      }
    });
  });

  stepperBar.querySelector("#workspace-next-step-btn")?.addEventListener("click", () => {
    if (nextStepObj) {
      jumpToChapterSection(currentChapter.id, nextStepObj.id);
    }
  });

  stepperBar.querySelector("#workspace-next-chapter-btn")?.addEventListener("click", () => {
    if (nextChapterObj) {
      const firstNextSec = nextChapterObj.sections?.[0]?.id || null;
      jumpToChapterSection(nextChapterObj.id, firstNextSec);
    }
  });

  // Wire Session 1 Readiness Milestone & World Tally buttons in the sidebar
  container.querySelectorAll(".rpg-milestone-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetChap = btn.getAttribute("data-milestone-chap");
      const targetSec = btn.getAttribute("data-milestone-sec");
      if (targetChap) {
        jumpToChapterSection(targetChap, targetSec || null);
      }
    });
  });

  container.querySelectorAll(".chapter-section-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chapId = btn.getAttribute("data-chapter-id");
      const secId = btn.getAttribute("data-section-id");
      activeChapterId = chapId;
      activeSectionMap[chapId] = secId;
      if (window.innerWidth < 1024) {
        isMobileNavOpen = false;
      }
      renderCampaignWorkspace(container, state);
      if (window.lucide) window.lucide.createIcons();
      if (window.innerWidth < 1024) {
        document.getElementById("chapter-main-pane")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });

  const modal = container.querySelector("#new-entity-modal");
  const openModal = () => modal.classList.remove("hidden");
  const closeModal = () => modal.classList.add("hidden");

  container.querySelector("#chapter-new-entry-btn")?.addEventListener("click", openModal);
  container.querySelector("#close-entity-modal")?.addEventListener("click", closeModal);
  container.querySelector("#cancel-entity-modal")?.addEventListener("click", closeModal);

  container.querySelector("#create-entity-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = container.querySelector("#new-ent-title").value;
    closeModal();
    await createEntity({ type: currentChapter.id, title, content: "" });
  });

  container.querySelectorAll(".entity-item").forEach((item) => {
    item.addEventListener("click", () => {
      const id = item.getAttribute("data-entity-id");
      const found = state.entities.find((ent) => ent.id === id);
      if (found) setState({ activeEntity: found });
    });
  });

  if (activeEntry) {
    const saveBtn = container.querySelector("#save-entity-btn");
    const saveIndicator = container.querySelector("#save-indicator");
    const titleInput = container.querySelector("#edit-entity-title");
    const contentArea = container.querySelector("#edit-entity-content");

    if (saveBtn && titleInput && contentArea) {
      saveBtn.addEventListener("click", async () => {
        if (saveIndicator) {
          saveIndicator.textContent = "Saving...";
          saveIndicator.className = "text-xs text-amber-400";
        }
        await updateEntity(activeEntry.id, {
          title: titleInput.value.trim() || "Untitled Entry",
          content: contentArea.value
        });
        if (saveIndicator) {
          saveIndicator.textContent = "Saved";
          saveIndicator.className = "text-xs text-emerald-400";
        }
      });

      [titleInput, contentArea].forEach((el) => {
        el.addEventListener("input", () => {
          if (saveIndicator) {
            saveIndicator.textContent = "Unsaved changes";
            saveIndicator.className = "text-xs text-amber-400";
          }
        });
      });
    }

    const delBtn = container.querySelector("#delete-entity-btn");
    delBtn?.addEventListener("click", async () => {
      if (delBtn.dataset.armed !== "true") {
        delBtn.dataset.armed = "true";
        delBtn.innerHTML = `<span class="text-xs font-semibold text-rose-400">Confirm?</span>`;
        setTimeout(() => {
          if (delBtn) {
            delBtn.dataset.armed = "false";
            delBtn.innerHTML = `<i data-lucide="trash-2" class="w-4 h-4"></i>`;
            if (window.lucide) window.lucide.createIcons();
          }
        }, 3000);
        return;
      }
      await deleteEntity(activeEntry.id);
    });
  }
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
