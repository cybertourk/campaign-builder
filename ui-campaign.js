// ui-campaign.js
// Renders Level 3: The Campaign Planner Workspace.
// Features a top-bar "GM Tools" popup menu with a star notification counter
// (open Bookmarks + incomplete Session 1 goals + DM-flagged Incomplete areas),
// allowing the 4-Phase Campaign Tome navigation to begin right at the top of
// the left sidebar (or slim right-edge icon dock in Simple UI mode).

import {
  createEntity,
  updateEntity,
  deleteEntity
} from "./firebase-manager.js";
import {
  setState,
  flushActiveChapterDraft,
  registerActiveChapterFlush
} from "./state.js";
import { isDaggerheart, getRulesetLabel } from "./system-rulesets.js";
import { getTheme, applyThemeToImages } from "./theme-manager.js";
import {
  renderCampaignSettingChapter,
  SETTING_TABS,
  normalizeSettingSectionId,
  setPendingSettingTarget
} from "./chapter-setting.js";
import { renderInteractiveAtlasChapter, setPendingAtlasTarget } from "./chapter-atlas.js";
import { renderPlotChapter, PLOT_TABS, DAGGERHEART_PLOT_TABS } from "./chapter-plot.js";
import {
  renderTimelineChapter,
  setPendingTimelineTarget,
  getTimelineStats,
  openTimelineEventModal
} from "./chapter-timeline.js";
import { getAllTimelineEntries } from "./timeline-utils.js";
import { renderEncountersChapter } from "./chapter-encounters.js";
import { renderEnemiesChapter, ENEMIES_TABS } from "./chapter-enemies.js";
import { renderDeitiesChapter, DEITIES_TABS } from "./chapter-deities.js";
import { renderItemsChapter, ITEMS_TABS } from "./chapter-items.js";
import { renderCharactersChapter, CHARACTERS_TABS } from "./chapter-characters.js";
import { renderSessionLogChapter, SESSION_LOG_TABS } from "./chapter-session-log.js";
import { renderInitiativeChapter, INITIATIVE_TABS } from "./chapter-initiative.js";
import { renderTravelChapter, TRAVEL_TABS } from "./chapter-travel.js";
import { renderFactionsChapter, FACTIONS_TABS } from "./chapter-factions.js";
import {
  renderRelationshipWebChapter,
  setPendingWebTarget,
  getWebsData
} from "./chapter-webs.js";
import { renderNpcChapter, NPC_TABS } from "./chapter-npc.js";
import {
  renderWorkspacePromptBanner,
  openPromptInterviewModal,
  getPromptProgress
} from "./prompt-guide.js";
import { renderCampaignReaderView } from "./campaign-reader.js";
import {
  openCodexDirectoryModal,
  openCodexDossierModal,
  setCodexNavigationHandler,
  setCodexAtlasHandlers,
  setCodexWebHandlers,
  setCodexTimelineHandlers,
  buildCodexRegistry
} from "./codex-linker.js";
import {
  configureBookmarkNavigation,
  renderSidebarBookmarksCard,
  wireSidebarBookmarkControls,
  openBookmarksTodoModal,
  getCampaignBookmarks
} from "./ui-bookmarks.js";
import {
  configureNoteHandlers,
  renderSidebarNotesCard,
  wireSidebarNotesControls
} from "./ui-notes.js";

// ============================================================================
// 1. 4-PHASE CAMPAIGN TOME STRUCTURE
// ============================================================================

export const CAMPAIGN_PHASES = [
  { id: "phase-1", label: "Phase I • The Spark & Story" },
  { id: "phase-2", label: "Phase II • Cast & Factions" },
  { id: "phase-3", label: "Phase III • The Living World" },
  { id: "phase-4", label: "Phase IV • At the Table" }
];

function getResolvedChapters(state) {
  const dhMode = isDaggerheart(state);
  return [
    // Phase I: The Spark & Story
    {
      id: "plot-adventures",
      phaseId: "phase-1",
      label: "Premise & Story Arcs",
      shortLabel: "Story",
      dockIcon: "flame",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/papyrus-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/171-parchment-experience-medallion-with-ochre-open-book-silhouette.png",
      sections: [
        ...(dhMode ? DAGGERHEART_PLOT_TABS : PLOT_TABS),
        { id: "timeline", label: "Interactive Timeline", icon: "calendar-clock" }
      ]
    },
    {
      id: "character-sheets",
      phaseId: "phase-1",
      label: "Heroes & Party Roster",
      shortLabel: "Heroes",
      dockIcon: "user-check",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/potion-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/332-healing-bloom.png",
      sections: CHARACTERS_TABS
    },

    // Phase II: Cast & Factions
    {
      id: "npc",
      phaseId: "phase-2",
      label: "Cast of Characters",
      shortLabel: "NPCs",
      dockIcon: "users",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/key-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/100-small-wooden-padlock-badge.png",
      sections: NPC_TABS
    },
    {
      id: "faction",
      phaseId: "phase-2",
      label: "Factions & Rivalries",
      shortLabel: "Factions",
      dockIcon: "shield",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/shield-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/338-protective-ward.png",
      sections: [
        ...FACTIONS_TABS,
        { id: "relationship-web", label: "Relationship Web", icon: "network" }
      ]
    },
    {
      id: "enemies",
      phaseId: "phase-2",
      label: "Villains & Threats",
      shortLabel: "Threats",
      dockIcon: "skull",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/heart-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/115-crimson-boss-encounter-crest-with-a-horned-skull.png",
      sections: ENEMIES_TABS
    },

    // Phase III: The Living World
    {
      id: "campaign-setting",
      phaseId: "phase-3",
      label: "Atlas & Realms",
      shortLabel: "Atlas",
      dockIcon: "compass",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/chest-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/102-rolled-treasure-map-with-a-dotted-route-and-small-crimson-X-blank-margins.png",
      sections: [
        ...SETTING_TABS,
        { id: "interactive-atlas", label: "Interactive Atlas", icon: "map" }
      ]
    },
    {
      id: "deities",
      phaseId: "phase-3",
      label: "Pantheons & Mythos",
      shortLabel: "Deities",
      dockIcon: "sun",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/star-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/341-sun-ray.png",
      sections: DEITIES_TABS
    },
    {
      id: "item-list",
      phaseId: "phase-3",
      label: "Vault of Treasures",
      shortLabel: "Vault",
      dockIcon: "package",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/coins-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/129-ochre-coin-stack-emblem-with-dark-engraved-diamond-symbols.png",
      sections: ITEMS_TABS
    },

    // Phase IV: At the Table
    {
      id: "session-log",
      phaseId: "phase-4",
      label: "Chronicle & Recaps",
      shortLabel: "Sessions",
      dockIcon: "scroll-text",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/papyrus-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/171-parchment-experience-medallion-with-ochre-open-book-silhouette.png",
      sections: SESSION_LOG_TABS
    },
    {
      id: "initiative-tracker",
      phaseId: "phase-4",
      label: "Encounter & Spotlight Board",
      shortLabel: "Combat",
      dockIcon: "swords",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/sword-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/301-power-slash.png",
      sections: INITIATIVE_TABS
    },
    {
      id: "overland-travel",
      phaseId: "phase-4",
      label: "Journeys & Encounters",
      shortLabel: "Travel",
      dockIcon: "mountain",
      rpgIcon: "./GUI_Fantasy_RPG_Kit/sack-icon.png",
      parchmentIcon: "./Parchwood_UI_Kit/112-parchment-reward-pouch-card-with-a-drawstring-pouch-illustration-and-blank-lower-field.png",
      sections: TRAVEL_TABS
    }
  ];
}

const SIDEBAR_COLLAPSE_KEY = "realmforge_sidebar_collapsed";
let activeChapterId = "plot-adventures";
const activeSectionMap = {};
let mobileSidebarOpen = false;
let desktopSidebarCollapsed = (() => {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "true";
  } catch (_e) {
    return false;
  }
})();
let isReaderMode = false;
let isGmToolsOpen = false;
let isSectionStatusOpen = false;
let gmToolsDismissWired = false;

// ============================================================================
// 2. SESSION 1 READINESS, LIVE COUNTS & DM SECTION OVERRIDES
// ============================================================================

export function getCampaignProgressionStats(state, resolvedChapters) {
  const entities = Array.isArray(state.entities) ? state.entities : [];
  const getData = (type) => entities.find((e) => e.type === type)?.systemData || {};

  const settingDoc = getData("campaign-setting");
  const atlasDoc = getData("interactive-atlas");
  const websDoc = getData("relationship-webs");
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
  const overridesMap = getData("section-overrides");

  const hasText = (v) => (typeof v === "string" ? v.trim().length > 0 : Boolean(v));

  const autoDoneMap = {
    "plot-adventures:campaign-frame": hasText(plotDoc.frameName) || hasText(plotDoc.framePitch),
    "plot-adventures:central-tension":
      hasText(plotDoc.apocalypticEvent) ||
      hasText(plotDoc.howToStop) ||
      hasText(plotDoc.escalationPlotPoints) ||
      hasText(plotDoc.centralTensionSynopsis),
    "plot-adventures:adventures": (plotDoc.adventures || []).length > 0,
    "plot-adventures:timeline": (getData("timeline-events").events || []).length > 0,

    "character-sheets:party-roster": (charsDoc.characters || []).length > 0,

    "npc:key-npcs": (npcDoc.keyNpcs || []).length > 0,
    "npc:minor-npcs": (npcDoc.minorNpcs || []).length > 0,

    "faction:faction-profiles": (factionsDoc.factions || []).length > 0,
    "faction:relationship-web":
      (websDoc.webs || []).some((w) => (w.nodes || []).length > 0 || (w.connections || []).length > 0),

    "enemies:bbg-hierarchy":
      hasText(enemiesDoc.mainVillain) || hasText(enemiesDoc.villainMotivation) || hasText(enemiesDoc.enemyHierarchy),
    "enemies:bestiary": (enemiesDoc.enemies || []).length > 0,

    "campaign-setting:worlds":
      (settingDoc.worlds || []).length > 0 ||
      hasText(settingDoc.worldName) ||
      hasText(settingDoc.worldCharacteristics) ||
      hasText(settingDoc.timePeriod) ||
      hasText(settingDoc.terrain) ||
      hasText(settingDoc.generalCulture) ||
      hasText(settingDoc.magicSystem) ||
      hasText(settingDoc.currentEvents),
    "campaign-setting:regions": (settingDoc.regions || []).length > 0,
    "campaign-setting:kingdoms": (settingDoc.kingdoms || []).length > 0,
    "campaign-setting:towns": (settingDoc.towns || []).length > 0,
    "campaign-setting:districts": (settingDoc.districts || []).length > 0,
    "campaign-setting:markets": (settingDoc.markets || []).length > 0,
    "campaign-setting:interactive-atlas":
      (atlasDoc.pins || []).length > 0 ||
      (atlasDoc.routes || []).length > 0 ||
      (atlasDoc.stickers || []).length > 0 ||
      (atlasDoc.maps || []).length > 1 ||
      (atlasDoc.maps || []).some(
        (m) =>
          hasText(m.url) &&
          !String(m.url).includes("transparenttextures.com/patterns/aged-paper.png")
      ) ||
      hasText(atlasDoc.worldMapNotes) ||
      hasText(settingDoc.worldMapUrl) ||
      hasText(settingDoc.worldMapNotes),

    "deities:deity-profiles": (deitiesDoc.deities || []).length > 0,

    "item-list:general-items": (itemsDoc.items || []).length > 0,
    "item-list:armor-list": (itemsDoc.armor || []).length > 0,
    "item-list:weapon-list": (itemsDoc.weapons || []).length > 0,
    "item-list:spell-list": (itemsDoc.spells || []).length > 0,

    "session-log:session-entries": (sessionsDoc.sessions || []).length > 0,

    "initiative-tracker:combat-tracker":
      (initDoc.pcNpcs || []).some((r) => hasText(r.name)) || (initDoc.enemies || []).some((r) => hasText(r.name)),

    "overland-travel:examples": true,
    "overland-travel:encounter-tables": (encountersDoc.rows || []).some(
      (r) => hasText(r.enemies) || hasText(r.day) || hasText(r.night)
    ),
    "overland-travel:weather": (travelDoc.weatherSpringDay || []).some((r) => hasText(r.condition)),
    "overland-travel:terrain": (travelDoc.terrainForestPlains || []).some((r) => hasText(r.condition)),
    "overland-travel:hunting": (travelDoc.huntingSuccess || []).some((r) => hasText(r.event)),
    "overland-travel:discovery": (travelDoc.discoverySuccess || []).some((r) => hasText(r.event)),
    "overland-travel:camping": (travelDoc.campingSuccess || []).some((r) => hasText(r.event)),
    "overland-travel:exploration": (travelDoc.explorationSuccess || []).some((r) => hasText(r.event)),
    "overland-travel:travel-npc": (travelDoc.npcSuccess || []).some((r) => hasText(r.event)),
    "overland-travel:bard-performance": (travelDoc.bardSuccess || []).some((r) => hasText(r.event))
  };

  const sectionDoneMap = {};
  const sectionIncompleteMap = {};
  const allKeys = new Set([...Object.keys(autoDoneMap), ...Object.keys(overridesMap || {})]);

  allKeys.forEach((key) => {
    const ov = overridesMap?.[key];
    if (ov?.status === "complete") {
      sectionDoneMap[key] = true;
      sectionIncompleteMap[key] = false;
    } else if (ov?.status === "incomplete") {
      sectionDoneMap[key] = false;
      sectionIncompleteMap[key] = true;
    } else {
      sectionDoneMap[key] = Boolean(autoDoneMap[key]);
      sectionIncompleteMap[key] = false;
    }
  });

  const chapterStatusMap = {};
  const chapterNoteMap = {};
  const incompleteSectionsList = [];

  resolvedChapters.forEach((chap) => {
    const secs = chap.sections || [];
    let hasReady = false;
    let hasFlaggedIncomplete = false;
    const notes = [];

    secs.forEach((sec) => {
      const key = `${chap.id}:${sec.id}`;
      const ov = overridesMap?.[key];
      const trimmedNote = ov?.note ? ov.note.trim() : "";
      if (trimmedNote) {
        notes.push(`${sec.label}: ${trimmedNote}`);
      }
      if (sectionIncompleteMap[key]) {
        hasFlaggedIncomplete = true;
        incompleteSectionsList.push({
          chapterId: chap.id,
          chapterLabel: chap.label,
          sectionId: sec.id,
          sectionLabel: sec.label,
          note: trimmedNote
        });
      } else if (sec.id !== "misc-notes" && sec.id !== "examples" && sectionDoneMap[key]) {
        hasReady = true;
      }
    });

    chapterStatusMap[chap.id] = hasFlaggedIncomplete
      ? "incomplete"
      : hasReady
      ? "ready"
      : "none";
    chapterNoteMap[chap.id] = notes.join(" | ");
  });

  const dhMode = isDaggerheart(state);
  const milestones = [
    {
      id: "m-spark",
      label: "1. The Spark & Premise",
      chapterId: "plot-adventures",
      sectionId: dhMode ? "campaign-frame" : "central-tension",
      done: Boolean(
        sectionDoneMap["plot-adventures:campaign-frame"] ||
          sectionDoneMap["plot-adventures:central-tension"]
      )
    },
    {
      id: "m-stage",
      label: "2. Opening Stage",
      chapterId: "campaign-setting",
      sectionId: "worlds",
      done: Boolean(
        sectionDoneMap["campaign-setting:worlds"] ||
          sectionDoneMap["campaign-setting:regions"] ||
          sectionDoneMap["campaign-setting:kingdoms"] ||
          sectionDoneMap["campaign-setting:towns"] ||
          sectionDoneMap["campaign-setting:districts"] ||
          sectionDoneMap["campaign-setting:markets"]
      )
    },
    {
      id: "m-cast",
      label: "3. Starting Cast",
      chapterId: "npc",
      sectionId: "key-npcs",
      done: Boolean(
        sectionDoneMap["npc:key-npcs"] ||
          sectionDoneMap["npc:minor-npcs"] ||
          sectionDoneMap["character-sheets:party-roster"]
      )
    },
    {
      id: "m-hook",
      label: "4. First Hook & Danger",
      chapterId: "plot-adventures",
      sectionId: "adventures",
      done: Boolean(
        sectionDoneMap["plot-adventures:adventures"] ||
          sectionDoneMap["enemies:bestiary"] ||
          sectionDoneMap["enemies:bbg-hierarchy"]
      )
    }
  ];

  const session1Done = milestones.filter((m) => m.done).length;
  const session1Total = milestones.length;
  const session1Remaining = session1Total - session1Done;
  const session1Percent = Math.round((session1Done / session1Total) * 100);
  const isSession1Ready = session1Done === session1Total;

  const liveCounts = {
    npcs: (npcDoc.keyNpcs || []).length + (npcDoc.minorNpcs || []).length,
    locations:
      (settingDoc.worlds || []).length +
      (settingDoc.regions || []).length +
      (settingDoc.kingdoms || []).length +
      (settingDoc.towns || []).length +
      (settingDoc.districts || []).length +
      (settingDoc.markets || []).length,
    quests: (plotDoc.adventures || []).length,
    treasures:
      (itemsDoc.items || []).length +
      (itemsDoc.armor || []).length +
      (itemsDoc.weapons || []).length +
      (itemsDoc.spells || []).length,
    sessions: (sessionsDoc.sessions || []).length
  };

  return {
    autoDoneMap,
    sectionDoneMap,
    sectionIncompleteMap,
    overridesMap,
    chapterStatusMap,
    chapterNoteMap,
    incompleteSectionsList,
    milestones,
    session1Done,
    session1Total,
    session1Remaining,
    session1Percent,
    isSession1Ready,
    liveCounts
  };
}

// ============================================================================
// 3. TOP-BAR "GM TOOLS" POPUP MENU (WITH STAR NOTIFICATION COUNTER)
// ============================================================================

function ensureGmToolsDismissListener() {
  if (gmToolsDismissWired || typeof document === "undefined") return;
  gmToolsDismissWired = true;

  document.addEventListener("click", (e) => {
    if (isGmToolsOpen && !e.target.closest("#gm-tools-wrapper")) {
      isGmToolsOpen = false;
      document.getElementById("gm-tools-popover")?.classList.add("hidden");
    }
    if (isSectionStatusOpen && !e.target.closest("#dm-section-status-wrapper")) {
      isSectionStatusOpen = false;
      document.getElementById("dm-section-status-popover")?.classList.add("hidden");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (isGmToolsOpen) {
        isGmToolsOpen = false;
        document.getElementById("gm-tools-popover")?.classList.add("hidden");
      }
      if (isSectionStatusOpen) {
        isSectionStatusOpen = false;
        document.getElementById("dm-section-status-popover")?.classList.add("hidden");
      }
      if (mobileSidebarOpen) {
        mobileSidebarOpen = false;
        document.getElementById("campaign-tome-sidebar")?.classList.remove("is-mobile-drawer-open");
        document.getElementById("campaign-tome-sidebar")?.classList.add("hidden");
        document.getElementById("mobile-chapters-backdrop")?.classList.add("hidden");
      }
    }
  });
}

function renderTopBarWorkspaceControls(
  topActionsSlot,
  container,
  state,
  progressionStats,
  promptProgress,
  codexCount,
  openBookmarksCount,
  jumpToChapterSection
) {
  if (!topActionsSlot) return;
  ensureGmToolsDismissListener();

  const incompleteCount = progressionStats.incompleteSectionsList.length;
  const session1RemCount = progressionStats.session1Remaining;
  const totalStarCount = openBookmarksCount + session1RemCount + incompleteCount;

  const breakdownParts = [
    `${openBookmarksCount} open bookmark${openBookmarksCount === 1 ? "" : "s"}`,
    `${session1RemCount} Session 1 goal${session1RemCount === 1 ? "" : "s"} left`,
    `${incompleteCount} area${incompleteCount === 1 ? "" : "s"} marked incomplete`
  ];

  topActionsSlot.innerHTML = `
    <!-- GM Tools Dropdown Trigger with Star Notification Badge -->
    <div id="gm-tools-wrapper" class="relative">
      <button type="button" id="gm-tools-toggle-btn"
        aria-label="GM Tools (${totalStarCount} active items)"
        aria-expanded="${isGmToolsOpen ? "true" : "false"}"
        title="GM Tools: ${escapeHtml(breakdownParts.join(" • "))}"
        class="rpg-btn-secondary px-2 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 ${
          isGmToolsOpen ? "rpg-info-btn-active" : ""
        }">
        <i data-lucide="compass" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>
        <span class="hidden sm:inline">GM Tools</span>
        <span class="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
          totalStarCount > 0
            ? "bg-amber-500/25 text-amber-200 border border-amber-400/70"
            : "bg-slate-950/90 text-emerald-300 border border-emerald-600/50"
        }">
          <span aria-hidden="true">★</span>
          <span>${totalStarCount}</span>
        </span>
      </button>

      <!-- GM Tools Popover Panel -->
      <div id="gm-tools-popover"
        class="${isGmToolsOpen ? "" : "hidden"} fixed sm:absolute left-2 right-2 sm:left-auto sm:right-0 top-16 sm:top-full sm:mt-2 sm:w-[640px] max-w-[96vw] rpg-panel-ornate rounded-2xl p-3.5 sm:p-5 shadow-2xl z-50 max-h-[82dvh] overflow-y-auto space-y-4">
        <div class="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div class="flex items-center gap-2">
            <span class="text-amber-300 font-bold text-sm">★ GM Tools &amp; Campaign Prep</span>
            <span class="text-[11px] text-slate-400">(${totalStarCount} active item${totalStarCount === 1 ? "" : "s"})</span>
          </div>
          <button type="button" id="close-gm-tools-btn" class="rpg-icon-btn w-6 h-6" title="Close GM Tools">
            <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                 data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                 alt="Close" class="w-6 h-6 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white text-xs\\'>✕</span>'" />
          </button>
        </div>

        <!-- 2-Column Grid inside GM Tools -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
          <!-- Left Column: Session 1 Readiness + Areas Marked Incomplete -->
          <div class="space-y-3">
            <div id="session1-readiness-box" class="p-3 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
              ${
                progressionStats.isSession1Ready
                  ? `
                    <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                      <span class="text-emerald-400">Session 1 Ready! ✓</span>
                      <span class="text-amber-300">Living Tome</span>
                    </div>
                    <div class="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                      <div class="px-1.5 py-1 rounded bg-slate-900/90 border border-slate-800">
                        <div class="font-bold text-white">${progressionStats.liveCounts.npcs}</div>
                        <div class="text-slate-400">NPCs</div>
                      </div>
                      <div class="px-1.5 py-1 rounded bg-slate-900/90 border border-slate-800">
                        <div class="font-bold text-white">${progressionStats.liveCounts.locations}</div>
                        <div class="text-slate-400">Places</div>
                      </div>
                      <div class="px-1.5 py-1 rounded bg-slate-900/90 border border-slate-800">
                        <div class="font-bold text-white">${progressionStats.liveCounts.quests}</div>
                        <div class="text-slate-400">Quests</div>
                      </div>
                    </div>
                  `
                  : `
                    <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                      <span class="text-slate-300">Session 1 Readiness</span>
                      <span class="text-amber-300">${progressionStats.session1Done}/${progressionStats.session1Total} Goals</span>
                    </div>
                    <div class="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div class="h-full bg-amber-400 rounded-full transition-all duration-300" style="width: ${progressionStats.session1Percent}%"></div>
                    </div>
                    <div class="space-y-1 pt-0.5">
                      ${progressionStats.milestones
                        .map(
                          (m) => `
                        <button type="button" data-milestone-chap="${m.chapterId}" data-milestone-sec="${m.sectionId}"
                          class="session1-milestone-btn w-full flex items-center justify-between gap-1.5 text-left text-[11px] px-2 py-1 rounded hover:bg-slate-900/80 transition ${
                            m.done ? "text-emerald-300" : "text-slate-300"
                          }">
                          <span class="truncate">${escapeHtml(m.label)}</span>
                          <span class="font-bold shrink-0">${m.done ? "✓" : "○"}</span>
                        </button>
                      `
                        )
                        .join("")}
                    </div>
                  `
              }
            </div>

            <!-- Areas Marked Incomplete by DM -->
            <div class="p-3 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                  <span>! Areas Marked Incomplete</span>
                </span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-amber-200 border border-amber-500/30 font-semibold">
                  ${incompleteCount}
                </span>
              </div>

              ${
                incompleteCount === 0
                  ? `<p class="text-[11px] text-slate-400">No sections are currently flagged as <strong>! Incomplete</strong>.</p>`
                  : `<div class="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                      ${progressionStats.incompleteSectionsList
                        .map(
                          (item) => `
                        <button type="button" data-inc-chap="${item.chapterId}" data-inc-sec="${item.sectionId}"
                          class="gm-tools-incomplete-jump w-full text-left p-2 rounded-lg bg-slate-900/85 border border-amber-500/35 hover:border-amber-400 transition">
                          <div class="text-[11px] font-semibold text-amber-200 truncate">
                            ${escapeHtml(item.chapterLabel)} › ${escapeHtml(item.sectionLabel)}
                          </div>
                          ${
                            item.note
                              ? `<div class="text-[10px] text-slate-300 truncate mt-0.5">"${escapeHtml(item.note)}"</div>`
                              : ""
                          }
                        </button>
                      `
                        )
                        .join("")}
                    </div>`
              }
            </div>
            <!-- Bookmarks & To-Do -->
            <div class="-mt-2.5">
              ${renderSidebarBookmarksCard(state.entities)}
            </div>
            <!-- GM Field Notes -->
            <div class="-mt-2.5">
              ${renderSidebarNotesCard(state.entities)}
            </div>
          </div>

          <!-- Right Column: Prompts, Codex, Web, Timeline & Tome Launchers -->
          <div class="space-y-2">
              <button type="button" id="open-guide-interview-btn"
                class="rpg-btn-secondary w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-between gap-2">
                <span class="flex items-center gap-1.5 min-w-0">
                  <i data-lucide="sparkles" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>
                  <span class="truncate">Guide Me (Prompts)</span>
                </span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-950/90 text-amber-200 border border-amber-500/30 shrink-0">
                  ${promptProgress.answeredCount}/${promptProgress.totalCount}
                </span>
              </button>

              <button type="button" id="open-codex-directory-btn"
                class="rpg-btn-secondary w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-between gap-2">
                <span class="flex items-center gap-1.5 min-w-0">
                  <i data-lucide="book-marked" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>
                  <span class="truncate">Campaign Codex</span>
                </span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-950/90 text-amber-200 border border-amber-500/30 shrink-0">
                  ${codexCount}
                </span>
              </button>

              <button type="button" id="open-relationship-web-shortcut-btn"
                class="rpg-btn-secondary w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-between gap-2">
                <span class="flex items-center gap-1.5 min-w-0">
                  <i data-lucide="network" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>
                  <span class="truncate">Relationship Web</span>
                </span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-950/90 text-amber-200 border border-amber-500/30 shrink-0">
                  ${getWebsData(state).webs.length}
                </span>
              </button>

              <button type="button" id="open-timeline-shortcut-btn"
                class="rpg-btn-secondary w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-between gap-2">
                <span class="flex items-center gap-1.5 min-w-0">
                  <i data-lucide="calendar-clock" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>
                  <span class="truncate">Interactive Timeline</span>
                </span>
                <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-950/90 text-amber-200 border border-amber-500/30 shrink-0">
                  ${getTimelineStats(state).total}
                </span>
              </button>

              <button type="button" id="open-reader-mode-btn"
                title="${isReaderMode ? "Return to Interactive Chapter Editor" : "View Read-Only Campaign Tome & Export PDF"}"
                class="rpg-btn-primary w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-between gap-2">
                <span class="flex items-center gap-1.5 min-w-0">
                  <i data-lucide="${isReaderMode ? "edit-3" : "book-open"}" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>
                  <span class="truncate">${isReaderMode ? "Back to Chapter Editor" : "Read Tome / Export PDF"}</span>
                </span>
                <span class="text-[10px] opacity-85 shrink-0">↗</span>
              </button>
          </div>
        </div>
      </div>
    </div>
  `;

  // Wire GM Tools popover toggle & internal controls
  const popoverEl = topActionsSlot.querySelector("#gm-tools-popover");
  topActionsSlot.querySelector("#gm-tools-toggle-btn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    isGmToolsOpen = !isGmToolsOpen;
    if (popoverEl) {
      popoverEl.classList.toggle("hidden", !isGmToolsOpen);
    }
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(topActionsSlot);
  });

  const closeGmToolsPopover = () => {
    isGmToolsOpen = false;
    popoverEl?.classList.add("hidden");
  };

  topActionsSlot.querySelector("#close-gm-tools-btn")?.addEventListener("click", closeGmToolsPopover);

  wireSidebarBookmarkControls(topActionsSlot);
  wireSidebarNotesControls(topActionsSlot, { onCloseGmTools: closeGmToolsPopover });

  topActionsSlot.querySelectorAll(".session1-milestone-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mChap = btn.getAttribute("data-milestone-chap");
      const mSec = btn.getAttribute("data-milestone-sec");
      isGmToolsOpen = false;
      if (mChap) jumpToChapterSection(mChap, mSec);
    });
  });

  topActionsSlot.querySelectorAll(".gm-tools-incomplete-jump").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chapId = btn.getAttribute("data-inc-chap");
      const secId = btn.getAttribute("data-inc-sec");
      isGmToolsOpen = false;
      if (chapId) jumpToChapterSection(chapId, secId);
    });
  });

  topActionsSlot.querySelector("#open-guide-interview-btn")?.addEventListener("click", () => {
    closeGmToolsPopover();
    openPromptInterviewModal(state, null, jumpToChapterSection);
  });

  topActionsSlot.querySelector("#open-codex-directory-btn")?.addEventListener("click", () => {
    closeGmToolsPopover();
    openCodexDirectoryModal("all");
  });

  topActionsSlot.querySelector("#open-relationship-web-shortcut-btn")?.addEventListener("click", () => {
    isGmToolsOpen = false;
    popoverEl?.classList.add("hidden");
    jumpToChapterSection("faction", "relationship-web");
  });

  topActionsSlot.querySelector("#open-timeline-shortcut-btn")?.addEventListener("click", () => {
    isGmToolsOpen = false;
    popoverEl?.classList.add("hidden");
    jumpToChapterSection("plot-adventures", "timeline");
  });

  topActionsSlot.querySelector("#open-reader-mode-btn")?.addEventListener("click", () => {
    flushActiveChapterDraft();
    isGmToolsOpen = false;
    popoverEl?.classList.add("hidden");
    isReaderMode = !isReaderMode;
    renderCampaignWorkspace(container, state);
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(container);
  });
}

// ============================================================================
// 4. LEVEL 3 WORKSPACE RENDERER (CLEAN SIDEBAR NAVIGATION + FOCUSED WORKBOOK)
// ============================================================================

export function renderCampaignWorkspace(container, state) {
  const sys = state.activeSystem;
  const camp = state.activeCampaign;
  if (!sys || !camp) return;

  const resolvedChapters = getResolvedChapters(state);

  const jumpToChapterSection = (chapterId, sectionId = null, targetOptions = null) => {
    flushActiveChapterDraft();
    isReaderMode = false;
    isGmToolsOpen = false;
    isSectionStatusOpen = false;

    let targetChap = chapterId;
    let targetSec = sectionId;
    if (targetChap === "random-encounters") {
      targetChap = "overland-travel";
      targetSec = "encounter-tables";
    }

    activeChapterId = targetChap;
    if (targetSec) {
      let normalizedSec = targetSec;
      if (targetChap === "campaign-setting") {
        normalizedSec = normalizeSettingSectionId(targetSec);
      } else if (targetChap === "plot-adventures" && (targetSec === "synopsis" || targetSec === "misc-notes")) {
        normalizedSec = "central-tension";
      } else if (targetChap === "npc" && (targetSec === "npc-overview" || targetSec === "misc-notes")) {
        normalizedSec = "key-npcs";
      } else if (targetChap === "faction" && (targetSec === "factions-overview" || targetSec === "misc-notes")) {
        normalizedSec = "faction-profiles";
      } else if (targetChap === "deities" && (targetSec === "religion-overview" || targetSec === "misc-notes")) {
        normalizedSec = "deity-profiles";
      } else if (targetSec === "misc-notes") {
        const matchedChap = resolvedChapters.find((c) => c.id === targetChap);
        normalizedSec = matchedChap?.sections?.[0]?.id || targetSec;
      }

      activeSectionMap[targetChap] = normalizedSec;
      if (targetChap === "campaign-setting" && targetOptions) {
        setPendingSettingTarget({ sectionId: normalizedSec, ...targetOptions });
      }
    }
    mobileSidebarOpen = false;
    renderCampaignWorkspace(container, state);
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(container);
  };

  setCodexNavigationHandler(jumpToChapterSection);
  setCodexAtlasHandlers({
    onViewOnAtlas: ({ mapId = null, codexId = null, pinId = null, routeId = null } = {}) => {
      setPendingAtlasTarget({ mapId, codexId, pinId, routeId });
      jumpToChapterSection("campaign-setting", "interactive-atlas");
    },
    onSwitchAtlasMap: (mapId) => {
      setPendingAtlasTarget({ mapId });
      jumpToChapterSection("campaign-setting", "interactive-atlas");
    }
  });
  setCodexWebHandlers({
    onViewOnWeb: ({ webId = null, codexId = null } = {}) => {
      setPendingWebTarget({ webId, codexId });
      jumpToChapterSection("faction", "relationship-web");
    }
  });
  setCodexTimelineHandlers({
    onViewOnTimeline: ({ eventId = null, codexId = null } = {}) => {
      setPendingTimelineTarget({ eventId, codexId });
      jumpToChapterSection("plot-adventures", "timeline");
    },
    onEditTimelineEvent: (entry, opts = {}) => {
      openTimelineEventModal(state, entry, {
        ...opts,
        onSaved: (rec) => {
          if (typeof opts.onSaved === "function") opts.onSaved(rec);
          renderCampaignWorkspace(container, state);
          if (window.lucide) window.lucide.createIcons();
          applyThemeToImages(container);
        }
      });
    },
    onCodexMutated: () => {
      renderCampaignWorkspace(container, state);
      if (window.lucide) window.lucide.createIcons();
      applyThemeToImages(container);
    }
  });

  configureBookmarkNavigation({
    onJumpToLocation: jumpToChapterSection,
    onOpenCodexBookmark: (bookmark) => {
      if (bookmark.timelineEventId) {
        setPendingTimelineTarget({
          eventId: bookmark.timelineEventId,
          codexId: bookmark.codexId || null
        });
      }
      if (bookmark.chapterId) {
        jumpToChapterSection(bookmark.chapterId, bookmark.sectionId || null);
      }
      setTimeout(() => {
        const registry = buildCodexRegistry(state.entities);
        const match =
          registry.find((r) => r.id === bookmark.codexId) ||
          (bookmark.codexName
            ? registry.find((r) => r.normName === String(bookmark.codexName).trim().toLowerCase())
            : null);
        if (match) {
          openCodexDossierModal(match, "", {
            initialMode: bookmark.codexEditFieldId ? "edit" : "view",
            focusFieldId: bookmark.codexEditFieldId || ""
          });
        }
      }, 60);
    },
    onOpenTimelineFieldBookmark: (bookmark) => {
      setPendingTimelineTarget({
        eventId: bookmark.timelineEventId,
        codexId: bookmark.codexId || null
      });
      jumpToChapterSection("plot-adventures", "timeline");
      setTimeout(() => {
        const { entries } = getAllTimelineEntries(state.entities);
        const target = entries.find((e) => e.id === bookmark.timelineEventId);
        if (!target) return;
        openTimelineEventModal(state, target, {
          onSaved: () => {
            renderCampaignWorkspace(container, state);
            if (window.lucide) window.lucide.createIcons();
            applyThemeToImages(container);
          }
        });
        if (bookmark.openTimelineFieldId) {
          setTimeout(() => {
            const field = document.getElementById(bookmark.openTimelineFieldId);
            if (field) {
              field.scrollIntoView({ behavior: "smooth", block: "center" });
              field.focus({ preventScroll: true });
            }
          }, 80);
        }
      }, 60);
    },
    getLocationContext: () => {
      const chap = resolvedChapters.find((c) => c.id === activeChapterId) || resolvedChapters[0];
      const secId = activeSectionMap[chap.id] || chap.sections?.[0]?.id || "";
      const sec = (chap.sections || []).find((s) => s.id === secId) || chap.sections?.[0];
      return {
        chapterId: chap.id,
        chapterLabel: chap.label,
        sectionId: sec?.id || "",
        sectionLabel: sec?.label || ""
      };
    }
  });

  configureNoteHandlers({
    onOpenNoteDossier: (codexId, noteRecord) => {
      const registry = buildCodexRegistry(state.entities);
      const match =
        registry.find((r) => r.id === codexId) ||
        (noteRecord?.id ? registry.find((r) => r.id === `note-${noteRecord.id}`) : null);
      if (match) {
        openCodexDossierModal(match);
      }
    },
    onOpenNotesDirectory: () => {
      openCodexDirectoryModal("note");
    },
    onNotesMutated: () => {
      renderCampaignWorkspace(container, state);
      if (window.lucide) window.lucide.createIcons();
      applyThemeToImages(container);
    }
  });

  const openBookmarksCount = getCampaignBookmarks(state.entities).filter((b) => !b.completed).length;
  const promptProgress = getPromptProgress(state.entities);
  const codexCount = buildCodexRegistry(state.entities).length;
  const progressionStats = getCampaignProgressionStats(state, resolvedChapters);

  // Render GM Tools (with Star counter), Bookmarks & Read Tome / PDF inside the fixed top bar
  const topActionsSlot = document.getElementById("workspace-top-actions-slot");
  renderTopBarWorkspaceControls(
    topActionsSlot,
    container,
    state,
    progressionStats,
    promptProgress,
    codexCount,
    openBookmarksCount,
    jumpToChapterSection
  );

  if (isReaderMode) {
    registerActiveChapterFlush(null);
    renderCampaignReaderView(container, state, () => {
      isReaderMode = false;
      renderCampaignWorkspace(container, state);
      if (window.lucide) window.lucide.createIcons();
      applyThemeToImages(container);
    });
    return;
  }

  const currentChapterIndex = Math.max(
    0,
    resolvedChapters.findIndex((c) => c.id === activeChapterId)
  );
  const currentChapter = resolvedChapters[currentChapterIndex] || resolvedChapters[0];
  activeChapterId = currentChapter.id;

  const currentSecList = currentChapter.sections || [];
  if (currentSecList.length > 0 && !activeSectionMap[currentChapter.id]) {
    activeSectionMap[currentChapter.id] = currentSecList[0].id;
  }
  const currentSecId = activeSectionMap[currentChapter.id] || currentSecList[0]?.id || null;
  const currentSecObj = currentSecList.find((s) => s.id === currentSecId) || currentSecList[0] || null;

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

  const chapterEntities = state.entities.filter(
    (e) => e.type === currentChapter.id || e.type === currentChapter.label
  );
  const activeEntity = chapterEntities[0] || null;

  const fallbackWorkbookHtml = activeEntity
    ? `
      <div class="space-y-4">
        <div class="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <input type="text" id="edit-entity-title" value="${escapeHtml(activeEntity.title || "")}"
            class="flex-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-base font-bold text-white" />
          <div class="flex items-center gap-2">
            <button type="button" id="delete-entity-btn" class="rpg-btn-secondary text-xs px-3 py-1.5 rounded-lg text-rose-300">
              Delete
            </button>
            <button type="button" id="save-entity-btn" class="rpg-btn-primary text-xs px-4 py-1.5 rounded-lg font-semibold">
              Save Note
            </button>
          </div>
        </div>
        <textarea id="edit-entity-content" rows="12"
          class="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed">${escapeHtml(activeEntity.content || "")}</textarea>
      </div>
    `
    : `<div class="text-center py-16 text-slate-400 text-sm">Select a chapter to begin.</div>`;

  // Active section DM status / reminder metadata (rendered in compact breadcrumb popover)
  const activeSectionKey = currentSecObj ? `${currentChapter.id}:${currentSecObj.id}` : null;
  const activeOverride =
    (activeSectionKey && progressionStats.overridesMap?.[activeSectionKey]) || {
      status: "auto",
      note: ""
    };
  const overrideStatus = activeOverride.status || "auto";
  const overrideNote = activeOverride.note || "";
  const autoIsDone = activeSectionKey ? Boolean(progressionStats.autoDoneMap[activeSectionKey]) : false;

  const statusPillClass =
    overrideStatus === "complete" || (overrideStatus === "auto" && autoIsDone)
      ? "is-ready"
      : overrideStatus === "incomplete"
      ? "is-incomplete"
      : "";
  const statusPillLabel =
    overrideStatus === "complete"
      ? "Ready ✓"
      : overrideStatus === "incomplete"
      ? "Incomplete !"
      : autoIsDone
      ? "Ready ✓"
      : "Not Started";

  const mainPaneLayoutClass = desktopSidebarCollapsed
    ? "lg:col-span-12 w-full"
    : "lg:col-span-9 xl:col-span-9";

  const currentChapterSections = currentChapter.sections || [];
  const desktopSidebarClasses = desktopSidebarCollapsed
    ? "lg:hidden"
    : "lg:block lg:col-span-3 xl:col-span-3";
  const mobileSidebarClasses = mobileSidebarOpen ? "is-mobile-drawer-open" : "hidden";

  // ==========================================================================
  // UNIFIED 2-COLUMN 4-PHASE CAMPAIGN TOME (STONE, PARCHMENT & SIMPLE UI)
  // ==========================================================================
  container.innerHTML = `
    <!-- Top Hierarchical Breadcrumb + Sidebar Toggle & Compact Section Status -->
    <div class="flex items-center justify-between gap-2 flex-wrap mb-3 sm:mb-4">
      <nav class="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-slate-300 flex-wrap min-w-0">
        <button type="button" id="toggle-mobile-chapters-btn"
          aria-expanded="${mobileSidebarOpen ? "true" : "false"}"
          title="Open Chapters Menu"
          class="lg:hidden inline-flex items-center gap-1.5 rpg-btn-secondary px-2.5 py-1 rounded-lg text-xs font-semibold">
          <i data-lucide="menu" class="w-3.5 h-3.5 text-amber-300"></i>
          <span>Chapters</span>
        </button>
        <button type="button" id="toggle-desktop-sidebar-btn"
          title="${desktopSidebarCollapsed ? "Show Chapters Sidebar" : "Hide Chapters Sidebar for Focused Writing"}"
          class="hidden lg:inline-flex items-center gap-1.5 rpg-btn-secondary px-2.5 py-1 rounded-lg text-xs font-medium">
          <i data-lucide="${desktopSidebarCollapsed ? "panel-left-open" : "panel-left-close"}" class="w-3.5 h-3.5 text-amber-300"></i>
          <span>${desktopSidebarCollapsed ? "Chapters" : "Hide Chapters"}</span>
        </button>
        <button id="ws-to-systems" class="rpg-btn-secondary px-2 sm:px-2.5 py-1 rounded-lg text-xs font-medium">
          <span class="hidden sm:inline">Game Systems</span>
          <span class="sm:hidden">Systems</span>
        </button>
        <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-500 shrink-0"></i>
        <button id="ws-to-campaigns" class="rpg-btn-secondary px-2 sm:px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 sm:gap-1.5 max-w-[140px] sm:max-w-none">
          <span class="truncate">${escapeHtml(sys.name)}</span>
          <span class="hidden sm:inline text-[10px] opacity-80">(${escapeHtml(getRulesetLabel(sys.templateType))})</span>
        </button>
        <i data-lucide="chevron-right" class="hidden sm:inline-block w-3.5 h-3.5 text-slate-500 shrink-0"></i>
        <span class="hidden sm:inline-flex rpg-slot-long px-3 py-0.5 rounded-full text-amber-200 font-semibold text-xs">
          ${escapeHtml(camp.title)}
        </span>
      </nav>

      ${
        currentSecObj
          ? `
            <div id="dm-section-status-wrapper" class="relative ml-auto shrink-0">
              <button type="button" id="dm-section-status-toggle"
                aria-expanded="${isSectionStatusOpen ? "true" : "false"}"
                title="${overrideNote ? `Section Reminder: ${escapeHtml(overrideNote)}` : "Section status & optional DM reminder note"}"
                class="rpg-override-pill ${statusPillClass} cursor-pointer hover:brightness-110 transition inline-flex items-center gap-1.5">
                <span>${statusPillLabel}</span>
                ${
                  overrideNote.trim()
                    ? `<i data-lucide="sticky-note" class="w-3 h-3 text-amber-300"></i>`
                    : ""
                }
                <i data-lucide="chevron-down" class="w-3 h-3 opacity-75"></i>
              </button>

              <div id="dm-section-status-popover"
                class="${isSectionStatusOpen ? "" : "hidden"} absolute right-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] z-40 rpg-panel-ornate rounded-xl p-3.5 shadow-2xl space-y-3">
                <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-amber-200 truncate">
                    ${escapeHtml(currentSecObj.label)} Status
                  </span>
                  <span class="text-[10px] text-slate-400">
                    ${overrideStatus === "auto" ? "Auto-tracked" : "DM Override"}
                  </span>
                </div>

                <div class="inline-flex w-full items-center rounded-lg bg-slate-950/90 border border-slate-800 p-0.5 text-[11px]">
                  <button type="button" data-set-section-override="auto"
                    class="dm-section-override-btn flex-1 px-2 py-1.5 rounded-md font-semibold transition ${
                      overrideStatus === "auto"
                        ? "bg-slate-800 text-amber-200"
                        : "text-slate-400 hover:text-white"
                    }">
                    Auto
                  </button>
                  <button type="button" data-set-section-override="complete"
                    class="dm-section-override-btn flex-1 px-2 py-1.5 rounded-md font-semibold transition ${
                      overrideStatus === "complete"
                        ? "bg-emerald-900/90 text-emerald-200"
                        : "text-slate-400 hover:text-emerald-300"
                    }">
                    ✓ Ready
                  </button>
                  <button type="button" data-set-section-override="incomplete"
                    class="dm-section-override-btn flex-1 px-2 py-1.5 rounded-md font-semibold transition ${
                      overrideStatus === "incomplete"
                        ? "bg-amber-900/90 text-amber-200"
                        : "text-slate-400 hover:text-amber-300"
                    }">
                    ! Incomplete
                  </button>
                </div>

                <div class="space-y-1.5">
                  <label class="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Optional Reminder Note
                  </label>
                  <div class="flex items-center gap-1.5">
                    <input type="text" id="dm-section-override-note-input" value="${escapeHtml(overrideNote)}"
                      placeholder="e.g., Add tavern rumor here..."
                      class="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-amber-400" />
                    <button type="button" id="save-section-override-note-btn"
                      class="rpg-btn-secondary text-[11px] px-2.5 py-1.5 rounded-lg font-semibold shrink-0">
                      Save
                    </button>
                  </div>
                </div>
              </div>
            </div>
          `
          : ""
      }
    </div>

    <!-- Guided Worldbuilding Prompt Banner -->
    <div id="workspace-prompt-banner-slot"></div>

    ${
      currentChapterSections.length > 1
        ? `
          <!-- Mobile / Tablet Quick Section Switcher Strip -->
          <div id="mobile-section-pills" class="lg:hidden mb-3 rpg-subtab-bar">
            ${currentChapterSections
              .map((sec) => {
                const isActive = sec.id === currentSecId;
                const secKey = `${currentChapter.id}:${sec.id}`;
                const isDone = Boolean(progressionStats.sectionDoneMap[secKey]);
                const isInc = Boolean(progressionStats.sectionIncompleteMap[secKey]);
                return `
                  <button type="button" data-chapter-id="${currentChapter.id}" data-section-id="${sec.id}"
                    class="mobile-section-pill-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                      isActive
                        ? "rpg-sidebar-section-active border border-amber-400/50"
                        : "bg-slate-900/75 border border-slate-800 text-slate-300"
                    }">
                    ${
                      isInc
                        ? `<span class="text-amber-300 font-bold">!</span>`
                        : isDone
                        ? `<span class="text-emerald-400 font-bold">✓</span>`
                        : `<i data-lucide="${sec.icon}" class="w-3.5 h-3.5 shrink-0 opacity-80"></i>`
                    }
                    <span class="whitespace-nowrap">${escapeHtml(sec.label)}</span>
                  </button>
                `;
              })
              .join("")}
          </div>
        `
        : ""
    }

    <!-- Dimmed Backdrop for Mobile Slide-Over Chapter Drawer -->
    <div id="mobile-chapters-backdrop" class="${mobileSidebarOpen ? "" : "hidden"} lg:hidden rpg-mobile-drawer-backdrop"></div>

    <!-- 2-Column Campaign Tome Layout -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <!-- Slide-Over Drawer on Mobile/Tablet • Collapsible Left Sidebar on Desktop -->
      <aside id="campaign-tome-sidebar"
        class="${mobileSidebarClasses} ${desktopSidebarClasses} rpg-panel rounded-2xl p-3.5 sm:p-4">
        <div class="rpg-sidebar-scroll-inner rpg-sidebar-scroll space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-[10px] font-bold uppercase tracking-widest text-amber-300/80">
                Campaign Tome
              </div>
              <h2 class="font-rpg-display text-base sm:text-lg font-bold text-amber-100 truncate">
                ${escapeHtml(camp.title)}
              </h2>
            </div>

            <button type="button" id="close-mobile-chapters-btn"
              aria-label="Close Chapters Menu"
              class="lg:hidden rpg-icon-btn w-8 h-8 shrink-0" title="Close Chapters">
              <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                   data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                   alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-300 text-sm font-bold\\'>✕</span>'" />
            </button>
          </div>

          <div class="rpg-divider"></div>

          <!-- 4-Phase Chapter List -->
          <nav id="campaign-chapters-nav" class="block space-y-4">
            ${CAMPAIGN_PHASES.map((phase) => {
              const phaseChapters = resolvedChapters.filter((c) => c.phaseId === phase.id);
              return `
                <div class="space-y-1">
                  <div class="px-2 pt-0.5 pb-0.5 text-[10px] font-bold uppercase tracking-widest text-amber-300/75">
                    ${escapeHtml(phase.label)}
                  </div>
                  ${phaseChapters
                    .map((chap) => {
                      const idx = resolvedChapters.findIndex((c) => c.id === chap.id);
                      const isSelected = chap.id === currentChapter.id;
                      const chapStatus = progressionStats.chapterStatusMap[chap.id] || "none";
                      const chapTooltip = progressionStats.chapterNoteMap[chap.id] || "";
                      const sections = chap.sections || [];
                      const activeSecId = activeSectionMap[chap.id] || sections[0]?.id;
                      const count = state.entities.filter(
                        (e) => e.type === chap.id || e.type === chap.label
                      ).length;

                      return `
                        <div class="rpg-sidebar-group rounded-lg ${isSelected ? "rpg-sidebar-group-active pb-1.5" : ""}">
                          <button data-chapter-id="${chap.id}" ${chapTooltip ? `title="${escapeHtml(chapTooltip)}"` : ""} class="chapter-nav-btn w-full flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-left text-xs font-medium transition ${
                            isSelected
                              ? "rpg-sidebar-chapter-active text-amber-100 font-semibold"
                              : "text-slate-300 hover:bg-slate-900/60 hover:text-amber-100"
                          }">
                            <span class="flex items-center gap-2 min-w-0">
                              <img src="${chap.rpgIcon}" data-parchment-src="${chap.parchmentIcon}" alt="" class="w-4 h-4 object-contain shrink-0 opacity-90" onerror="this.style.display='none'" />
                              <span class="truncate">${idx + 1}. ${escapeHtml(chap.label)}</span>
                            </span>
                            <span class="flex items-center gap-1.5 shrink-0">
                              ${
                                chapStatus === "incomplete"
                                  ? `<span class="text-[10px] text-amber-300 font-bold" title="${escapeHtml(chapTooltip || "Marked Incomplete by DM")}">!</span>`
                                  : chapStatus === "ready" && !isSelected
                                  ? `<span class="text-[11px] text-emerald-400/85 font-bold" title="${escapeHtml(chapTooltip || "Ready")}">✓</span>`
                                  : ""
                              }
                              ${
                                count > 0 && sections.length === 0
                                  ? `<span class="text-[10px] text-slate-400">${count}</span>`
                                  : ""
                              }
                              ${
                                sections.length > 0
                                  ? `<i data-lucide="${isSelected ? "chevron-down" : "chevron-right"}" class="w-3.5 h-3.5 opacity-65"></i>`
                                  : ""
                              }
                            </span>
                          </button>

                          ${
                            isSelected && sections.length > 0
                              ? `
                                <div class="mt-1 mx-2 pl-2.5 border-l border-amber-500/25 space-y-0.5">
                                  ${sections
                                    .map((sec) => {
                                      const isSecActive = sec.id === activeSecId;
                                      const secKey = `${chap.id}:${sec.id}`;
                                      const isSecDone = Boolean(progressionStats.sectionDoneMap[secKey]);
                                      const isSecIncomplete = Boolean(progressionStats.sectionIncompleteMap[secKey]);
                                      const secOvNote = progressionStats.overridesMap?.[secKey]?.note || "";
                                      let secCount = 0;
                                      if (sec.id === "worlds") {
                                        secCount = (settingDoc.worlds || []).length || (settingDoc.worldName ? 1 : 0);
                                      }
                                      if (sec.id === "regions") secCount = (settingDoc.regions || []).length;
                                      if (sec.id === "kingdoms") secCount = (settingDoc.kingdoms || []).length;
                                      if (sec.id === "towns") secCount = (settingDoc.towns || []).length;
                                      if (sec.id === "districts") secCount = (settingDoc.districts || []).length;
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
                                          ${secOvNote ? `title="Reminder: ${escapeHtml(secOvNote)}"` : ""}
                                          class="chapter-section-btn w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-md text-left text-[11.5px] transition ${
                                            isSecActive
                                              ? "rpg-sidebar-section-active font-semibold"
                                              : "text-slate-400 hover:text-amber-100 hover:bg-slate-900/50"
                                          }">
                                          <span class="flex items-center gap-1.5 min-w-0">
                                            ${
                                              isSecIncomplete
                                                ? `<span class="text-amber-300 font-bold text-[11px] shrink-0" title="Marked Incomplete">!</span>`
                                                : isSecDone
                                                ? `<span class="text-emerald-400/85 font-bold text-[10px] shrink-0">✓</span>`
                                                : `<i data-lucide="${sec.icon}" class="w-3.5 h-3.5 shrink-0 ${
                                                    isSecActive ? "text-amber-300" : "text-slate-500"
                                                  }"></i>`
                                            }
                                            <span class="truncate">${escapeHtml(sec.label)}</span>
                                          </span>
                                          ${
                                            secCount > 0
                                              ? `<span class="text-[10px] text-amber-200/75 font-medium shrink-0">${secCount}</span>`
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
            }).join("")}
          </nav>
        </div>
      </aside>

      <!-- Main Chapter Workbook Area -->
      <section id="chapter-main-pane" class="${mainPaneLayoutClass} rpg-panel-ornate rounded-2xl p-5 sm:p-7 lg:p-8 min-h-[540px] flex flex-col">
        ${fallbackWorkbookHtml}
      </section>
    </div>
  `;

  // Wire desktop sidebar collapse toggle
  container.querySelector("#toggle-desktop-sidebar-btn")?.addEventListener("click", () => {
    flushActiveChapterDraft();
    desktopSidebarCollapsed = !desktopSidebarCollapsed;
    try {
      localStorage.setItem(SIDEBAR_COLLAPSE_KEY, desktopSidebarCollapsed ? "true" : "false");
    } catch (_e) {
      // ignore storage errors
    }
    renderCampaignWorkspace(container, state);
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(container);
  });

  // Wire top breadcrumbs
  container.querySelector("#ws-to-systems")?.addEventListener("click", () => {
    flushActiveChapterDraft();
    registerActiveChapterFlush(null);
    isSectionStatusOpen = false;
    setState({
      activeSystem: null,
      activeCampaign: null,
      entities: [],
      currentView: "systems"
    });
  });

  container.querySelector("#ws-to-campaigns")?.addEventListener("click", () => {
    flushActiveChapterDraft();
    registerActiveChapterFlush(null);
    isSectionStatusOpen = false;
    setState({
      activeCampaign: null,
      entities: [],
      currentView: "campaigns"
    });
  });

  const setMobileDrawerState = (open) => {
    mobileSidebarOpen = Boolean(open);
    const sidebarEl = container.querySelector("#campaign-tome-sidebar");
    const backdropEl = container.querySelector("#mobile-chapters-backdrop");
    const toggleBtn = container.querySelector("#toggle-mobile-chapters-btn");
    if (sidebarEl) {
      sidebarEl.classList.toggle("is-mobile-drawer-open", mobileSidebarOpen);
      sidebarEl.classList.toggle("hidden", !mobileSidebarOpen);
    }
    if (backdropEl) {
      backdropEl.classList.toggle("hidden", !mobileSidebarOpen);
    }
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", mobileSidebarOpen ? "true" : "false");
    }
  };

  container.querySelector("#toggle-mobile-chapters-btn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    isGmToolsOpen = false;
    isSectionStatusOpen = false;
    document.getElementById("gm-tools-popover")?.classList.add("hidden");
    container.querySelector("#dm-section-status-popover")?.classList.add("hidden");
    setMobileDrawerState(!mobileSidebarOpen);
  });

  container.querySelector("#close-mobile-chapters-btn")?.addEventListener("click", () => {
    setMobileDrawerState(false);
  });

  container.querySelector("#mobile-chapters-backdrop")?.addEventListener("click", () => {
    setMobileDrawerState(false);
  });

  // Render Guided Prompt Banner
  const bannerSlot = container.querySelector("#workspace-prompt-banner-slot");
  renderWorkspacePromptBanner(bannerSlot, state, jumpToChapterSection);

  // Wire Chapter Navigation
  container.querySelectorAll(".chapter-nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chapId = btn.getAttribute("data-chapter-id");
      if (chapId) {
        flushActiveChapterDraft();
        activeChapterId = chapId;
        mobileSidebarOpen = false;
        isGmToolsOpen = false;
        isSectionStatusOpen = false;
        renderCampaignWorkspace(container, state);
        if (window.lucide) window.lucide.createIcons();
        applyThemeToImages(container);
        if (window.innerWidth < 1024) {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }
    });
  });

  container.querySelectorAll(".chapter-section-btn, .mobile-section-pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chapId = btn.getAttribute("data-chapter-id");
      const secId = btn.getAttribute("data-section-id");
      if (chapId && secId) {
        jumpToChapterSection(chapId, secId);
        if (window.innerWidth < 1024) {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }
    });
  });

  // Dispatch Dedicated Chapter Workbooks
  const mainPane = container.querySelector("#chapter-main-pane");
  if (mainPane) {
    registerActiveChapterFlush(null);
    const activeSec = activeSectionMap[currentChapter.id];
    switch (currentChapter.id) {
      case "campaign-setting":
        if (activeSec === "interactive-atlas" || activeSec === "world-map") {
          renderInteractiveAtlasChapter(mainPane, state);
        } else {
          renderCampaignSettingChapter(mainPane, state, {
            activeSectionId: activeSec,
            onNavigateSection: (secId) => jumpToChapterSection("campaign-setting", secId)
          });
        }
        break;
      case "plot-adventures":
        if (activeSec === "timeline") {
          renderTimelineChapter(mainPane, state);
        } else {
          renderPlotChapter(mainPane, state, { activeSectionId: activeSec });
        }
        break;
      case "random-encounters":
        renderEncountersChapter(mainPane, state, { activeSectionId: activeSec });
        break;
      case "enemies":
        renderEnemiesChapter(mainPane, state, { activeSectionId: activeSec });
        break;
      case "deities":
        renderDeitiesChapter(mainPane, state, {
          activeSectionId: activeSec,
          onNavigateSection: (secId) => jumpToChapterSection("deities", secId)
        });
        break;
      case "faction":
        if (activeSec === "relationship-web") {
          renderRelationshipWebChapter(mainPane, state);
        } else {
          renderFactionsChapter(mainPane, state, {
            activeSectionId: activeSec,
            onNavigateSection: (secId) => jumpToChapterSection("faction", secId)
          });
        }
        break;
      case "npc":
        renderNpcChapter(mainPane, state, {
          activeSectionId: activeSec,
          onNavigateSection: (secId) => jumpToChapterSection("npc", secId)
        });
        break;
      case "item-list":
        renderItemsChapter(mainPane, state, { activeSectionId: activeSec });
        break;
      case "character-sheets":
        renderCharactersChapter(mainPane, state, { activeSectionId: activeSec });
        break;
      case "session-log":
        renderSessionLogChapter(mainPane, state, { activeSectionId: activeSec });
        break;
      case "initiative-tracker":
        renderInitiativeChapter(mainPane, state, { activeSectionId: activeSec });
        break;
      case "overland-travel":
        if (activeSec === "encounter-tables") {
          renderEncountersChapter(mainPane, state, { activeSectionId: activeSec });
        } else {
          renderTravelChapter(mainPane, state, { activeSectionId: activeSec });
        }
        break;
      default:
        break;
    }

    // Wire compact DM Section Status & Reminder Popover (lives in top breadcrumb bar)
    const statusPopover = container.querySelector("#dm-section-status-popover");
    const statusToggleBtn = container.querySelector("#dm-section-status-toggle");

    if (statusToggleBtn && statusPopover && activeSectionKey) {
      statusToggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        isSectionStatusOpen = !isSectionStatusOpen;
        if (isSectionStatusOpen) {
          isGmToolsOpen = false;
          document.getElementById("gm-tools-popover")?.classList.add("hidden");
        }
        statusPopover.classList.toggle("hidden", !isSectionStatusOpen);
        statusToggleBtn.setAttribute("aria-expanded", isSectionStatusOpen ? "true" : "false");
      });

      const persistSectionOverride = async (nextStatus, nextNote) => {
        flushActiveChapterDraft();
        const existingOvDoc = state.entities.find((e) => e.type === "section-overrides");
        const updatedMap = { ...(existingOvDoc?.systemData || {}) };

        if (nextStatus === "auto" && !nextNote.trim()) {
          delete updatedMap[activeSectionKey];
        } else {
          updatedMap[activeSectionKey] = {
            status: nextStatus,
            note: nextNote.trim()
          };
        }

        isSectionStatusOpen = false;
        if (existingOvDoc && existingOvDoc.id) {
          await updateEntity(existingOvDoc.id, { systemData: updatedMap });
        } else {
          await createEntity({
            type: "section-overrides",
            title: "DM Section Overrides",
            content: "Custom DM section readiness overrides and reminders",
            systemData: updatedMap
          });
        }
      };

      statusPopover.querySelectorAll(".dm-section-override-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const nextStatus = btn.getAttribute("data-set-section-override") || "auto";
          const currentNote = statusPopover.querySelector("#dm-section-override-note-input")?.value || "";
          await persistSectionOverride(nextStatus, currentNote);
        });
      });

      const saveNoteHandler = async () => {
        const noteInput = statusPopover.querySelector("#dm-section-override-note-input");
        const saveNoteBtn = statusPopover.querySelector("#save-section-override-note-btn");
        if (!noteInput) return;
        const noteVal = noteInput.value;
        const effectiveStatus =
          overrideStatus === "auto" && noteVal.trim() ? "incomplete" : overrideStatus;
        if (saveNoteBtn) saveNoteBtn.textContent = "Saving...";
        await persistSectionOverride(effectiveStatus, noteVal);
      };

      statusPopover.querySelector("#save-section-override-note-btn")?.addEventListener("click", saveNoteHandler);
      statusPopover.querySelector("#dm-section-override-note-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          saveNoteHandler();
        }
      });
    }

    // Calm bottom Previous / Next Section navigation bar so it's always clear where to go next
    const flatSequence = [];
    resolvedChapters.forEach((chap) => {
      const secs = chap.sections || [];
      if (secs.length > 0) {
        secs.forEach((sec) => {
          flatSequence.push({
            chapterId: chap.id,
            chapterLabel: chap.label,
            sectionId: sec.id,
            sectionLabel: sec.label
          });
        });
      } else {
        flatSequence.push({
          chapterId: chap.id,
          chapterLabel: chap.label,
          sectionId: null,
          sectionLabel: chap.label
        });
      }
    });

    const curFlatIdx = flatSequence.findIndex(
      (item) => item.chapterId === currentChapter.id && item.sectionId === (currentSecObj?.id || null)
    );
    const prevItem = curFlatIdx > 0 ? flatSequence[curFlatIdx - 1] : null;
    const nextItem = curFlatIdx >= 0 && curFlatIdx < flatSequence.length - 1 ? flatSequence[curFlatIdx + 1] : null;

    if (prevItem || nextItem) {
      const footerNav = document.createElement("div");
      footerNav.className =
        "rpg-section-footer-nav mt-8 pt-4 border-t border-slate-800/70 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5";
      footerNav.innerHTML = `
        <div>
          ${
            prevItem
              ? `
                <button type="button" id="workspace-prev-section-btn"
                  class="rpg-footer-nav-btn w-full sm:w-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs text-slate-300 hover:text-amber-100 transition text-left">
                  <i data-lucide="arrow-left" class="w-3.5 h-3.5 shrink-0 opacity-75"></i>
                  <span class="min-w-0">
                    <span class="block text-[10px] uppercase tracking-wider text-slate-400">Previous</span>
                    <span class="block font-semibold truncate">${escapeHtml(prevItem.sectionLabel)}${prevItem.chapterId !== currentChapter.id ? ` (${escapeHtml(prevItem.chapterLabel)})` : ""}</span>
                  </span>
                </button>
              `
              : ""
          }
        </div>
        <div class="sm:text-right">
          ${
            nextItem
              ? `
                <button type="button" id="workspace-next-section-btn"
                  class="rpg-footer-nav-btn is-next w-full sm:w-auto inline-flex items-center justify-end gap-2 px-3.5 py-2 rounded-lg text-xs text-amber-100 transition text-right">
                  <span class="min-w-0">
                    <span class="block text-[10px] uppercase tracking-wider text-amber-300/85">Next Step</span>
                    <span class="block font-semibold truncate">${escapeHtml(nextItem.sectionLabel)}${nextItem.chapterId !== currentChapter.id ? ` (${escapeHtml(nextItem.chapterLabel)})` : ""}</span>
                  </span>
                  <i data-lucide="arrow-right" class="w-3.5 h-3.5 shrink-0 text-amber-300"></i>
                </button>
              `
              : ""
          }
        </div>
      `;
      mainPane.appendChild(footerNav);

      footerNav.querySelector("#workspace-prev-section-btn")?.addEventListener("click", () => {
        if (prevItem) {
          jumpToChapterSection(prevItem.chapterId, prevItem.sectionId);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
      footerNav.querySelector("#workspace-next-section-btn")?.addEventListener("click", () => {
        if (nextItem) {
          jumpToChapterSection(nextItem.chapterId, nextItem.sectionId);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    }
  }

  const fallbackSaveBtn = container.querySelector("#save-entity-btn");
  const fallbackTitleInput = container.querySelector("#edit-entity-title");
  const fallbackContentInput = container.querySelector("#edit-entity-content");
  const fallbackDeleteBtn = container.querySelector("#delete-entity-btn");

  if (fallbackSaveBtn && activeEntity) {
    fallbackSaveBtn.addEventListener("click", async () => {
      const updatedTitle = fallbackTitleInput?.value.trim() || activeEntity.title;
      const updatedContent = fallbackContentInput?.value || "";
      await updateEntity(activeEntity.id, {
        title: updatedTitle,
        content: updatedContent
      });
    });
  }

  if (fallbackDeleteBtn && activeEntity) {
    fallbackDeleteBtn.addEventListener("click", async () => {
      if (fallbackDeleteBtn.dataset.armed !== "true") {
        fallbackDeleteBtn.dataset.armed = "true";
        fallbackDeleteBtn.textContent = "Confirm?";
        return;
      }
      await deleteEntity(activeEntity.id);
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
