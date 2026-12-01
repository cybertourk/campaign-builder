// campaign-reader.js
// Distraction-free Read-Only Campaign Tome ("Campaign Bible") that compiles all
// populated chapters, hero sheets, NPCs, factions, adversaries, world lore, maps,
// session logs, and travel tables into a formatted book view with PDF export.

import { isDnd5e, isDaggerheart, getRulesetLabel, parseAbilityScore } from "./system-rulesets.js";
import { applyThemeToImages } from "./theme-manager.js";

let includeMediaInReader = true;

/**
 * Renders the complete Read-Only Campaign Tome view inside `container`.
 * @param {HTMLElement} container - Main workspace container.
 * @param {Object} state - Current application state.
 * @param {Function} onExitReader - Callback to return to the interactive editor.
 */
export function renderCampaignReaderView(container, state, onExitReader) {
  const sys = state.activeSystem;
  const camp = state.activeCampaign;
  if (!sys || !camp) return;

  const dndMode = isDnd5e(state);
  const dhMode = isDaggerheart(state);
  const entities = Array.isArray(state.entities) ? state.entities : [];

  const getData = (type) => entities.find((e) => e.type === type)?.systemData || {};

  const setting = getData("campaign-setting");
  const plot = getData("plot-adventures");
  const chars = getData("character-sheets");
  const npc = getData("npc");
  const factions = getData("faction");
  const enemies = getData("enemies");
  const deities = getData("deities");
  const items = getData("item-list");
  const sessions = getData("session-log");
  const initiative = getData("initiative-tracker");
  const encounters = getData("random-encounters");
  const travel = getData("overland-travel");

  // Collect all chapter misc notes (both inside systemData.miscNotes and standalone *-misc entities)
  const miscNotesList = collectAllMiscNotes(entities);

  // Build populated chapters array for Table of Contents & Document Body
  const sections = [];

  if (dhMode && hasCampaignFrameContent(plot, setting)) {
    sections.push({
      id: "reader-campaign-frame",
      phase: "Phase I • The Spark & Story",
      title: plot.frameName ? `Campaign Frame: ${plot.frameName}` : "Daggerheart Campaign Frame",
      html: renderCampaignFrameSection(plot, setting)
    });
  }

  if (hasPlotContent(plot)) {
    sections.push({
      id: "reader-plot",
      phase: "Phase I • The Spark & Story",
      title: "Premise, Core Conflict & Quests",
      html: renderPlotSection(plot)
    });
  }

  if (Array.isArray(chars.characters) && chars.characters.length > 0) {
    sections.push({
      id: "reader-heroes",
      phase: "Phase I • The Spark & Story",
      title: "Heroes & Party Roster",
      html: renderCharactersSection(chars.characters, dndMode, dhMode)
    });
  }

  if (hasNpcContent(npc)) {
    sections.push({
      id: "reader-npcs",
      phase: "Phase II • Cast & Factions",
      title: "Cast of Characters",
      html: renderNpcSection(npc, dhMode)
    });
  }

  if (hasFactionContent(factions)) {
    sections.push({
      id: "reader-factions",
      phase: "Phase II • Cast & Factions",
      title: "Factions & Rivalries",
      html: renderFactionsSection(factions)
    });
  }

  if (hasEnemiesContent(enemies)) {
    sections.push({
      id: "reader-enemies",
      phase: "Phase II • Cast & Factions",
      title: "Villains & Threats",
      html: renderEnemiesSection(enemies, dndMode, dhMode)
    });
  }

  if (hasSettingContent(setting)) {
    sections.push({
      id: "reader-setting",
      phase: "Phase III • The Living World",
      title: setting.worldName ? `Atlas & Realms: ${setting.worldName}` : "Atlas & Realms",
      html: renderSettingSection(setting)
    });
  }

  if (hasDeitiesContent(deities)) {
    sections.push({
      id: "reader-deities",
      phase: "Phase III • The Living World",
      title: "Pantheons & Mythos",
      html: renderDeitiesSection(deities)
    });
  }

  if (hasItemsContent(items)) {
    sections.push({
      id: "reader-items",
      phase: "Phase III • The Living World",
      title: dhMode ? "Vault of Treasures & Domain Cards" : "Vault of Treasures & Spells",
      html: renderItemsSection(items, dndMode, dhMode)
    });
  }

  if (Array.isArray(sessions.sessions) && sessions.sessions.length > 0) {
    sections.push({
      id: "reader-sessions",
      phase: "Phase IV • At the Table",
      title: "Chronicle & Session Recaps",
      html: renderSessionsSection(sessions.sessions)
    });
  }

  if (hasInitiativeContent(initiative)) {
    sections.push({
      id: "reader-encounter-board",
      phase: "Phase IV • At the Table",
      title: dhMode ? "Encounter & Spotlight Board" : "Encounter & Initiative Roster",
      html: renderInitiativeSection(initiative, dhMode)
    });
  }

  if (hasEncountersContent(encounters)) {
    sections.push({
      id: "reader-random-encounters",
      phase: "Phase IV • At the Table",
      title: "Wilderness & Road Events",
      html: renderRandomEncountersSection(encounters)
    });
  }

  if (hasTravelContent(travel)) {
    sections.push({
      id: "reader-travel",
      phase: "Phase IV • At the Table",
      title: "Journeys & Exploration Tables",
      html: renderTravelSection(travel)
    });
  }

  if (miscNotesList.length > 0) {
    sections.push({
      id: "reader-misc-notes",
      phase: "Appendix",
      title: "GM Scratchpads & Miscellaneous Notes",
      html: renderMiscNotesSection(miscNotesList)
    });
  }

  const todayFormatted = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric"
  });

  container.innerHTML = `
    <!-- Sticky Reader & Export Control Bar (Hidden when printing / exporting PDF) -->
    <div class="no-print rpg-panel rounded-xl p-3.5 sm:p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="flex items-center gap-2.5 flex-wrap">
        <button type="button" id="exit-reader-mode-btn"
          class="rpg-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5">
          <i data-lucide="arrow-left" class="w-4 h-4"></i>
          <span>Back to Editor</span>
        </button>
        <span class="rpg-slot-long text-xs px-3 py-1 rounded-full font-semibold">
          Read-Only Campaign Tome
        </span>
      </div>

      <div class="flex items-center gap-3 flex-wrap">
        <label class="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
          <input type="checkbox" id="reader-toggle-media" ${includeMediaInReader ? "checked" : ""}
            class="rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500" />
          <span>Include Maps &amp; Portraits</span>
        </label>

        <button type="button" id="export-campaign-pdf-btn"
          class="rpg-btn-primary px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5">
          <i data-lucide="printer" class="w-4 h-4"></i>
          <span>Export as PDF</span>
        </button>
      </div>
    </div>

    <!-- Printable / Readable Campaign Tome Document -->
    <article id="campaign-tome-printable" class="rpg-panel-ornate rounded-2xl p-5 sm:p-8 lg:p-12 space-y-8">
      <!-- Tome Title Page / Banner -->
      <header class="text-center border-b border-slate-800 pb-7 space-y-3">
        <div class="flex items-center justify-center gap-2 flex-wrap">
          <span class="rpg-slot-long text-xs uppercase tracking-widest px-3 py-0.5 rounded-full font-bold">
            ${escapeHtml(sys.name)} • ${escapeHtml(getRulesetLabel(sys.templateType))}
          </span>
          ${
            camp.status
              ? `<span class="text-xs px-2.5 py-0.5 rounded-full bg-slate-900/80 border border-slate-700 text-slate-300 font-semibold">${escapeHtml(camp.status)}</span>`
              : ""
          }
        </div>

        <h1 class="font-rpg-display text-2xl sm:text-4xl font-extrabold text-amber-100 tracking-wide">
          ${escapeHtml(camp.title)}
        </h1>

        ${
          camp.summary
            ? `<p class="max-w-3xl mx-auto text-sm sm:text-base text-slate-300 leading-relaxed italic">
                "${escapeHtml(camp.summary)}"
              </p>`
            : ""
        }

        <p class="text-[11px] text-slate-400 pt-1">
          Compiled in RealmForge • ${escapeHtml(todayFormatted)} • ${sections.length} Populated Section${sections.length === 1 ? "" : "s"}
        </p>
      </header>

      ${
        sections.length === 0
          ? `
            <div class="text-center py-16 space-y-3">
              <i data-lucide="book-open" class="w-10 h-10 text-slate-500 mx-auto"></i>
              <h2 class="font-rpg-display text-lg font-bold text-amber-100">This Campaign Tome Is Still Blank</h2>
              <p class="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
                Head back to the editor or launch <strong>Guide Me (Prompts)</strong> to start filling out your world, characters, and story—everything you save will automatically appear here in readable form!
              </p>
            </div>
          `
          : `
            <!-- Table of Contents (Interactive on Screen, Clean Summary in PDF) -->
            <nav class="reader-toc bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
              <div class="text-xs font-bold uppercase tracking-widest text-amber-300">
                Table of Contents
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                ${sections
                  .map(
                    (sec, idx) => `
                  <a href="#${sec.id}" class="reader-toc-link flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900/75 border border-slate-800 hover:border-amber-400/50 text-xs transition">
                    <span class="font-bold text-amber-300">${idx + 1}.</span>
                    <span class="font-semibold text-white truncate">${escapeHtml(sec.title)}</span>
                  </a>
                `
                  )
                  .join("")}
              </div>
            </nav>

            <!-- Populated Campaign Sections -->
            <div class="space-y-10">
              ${sections
                .map(
                  (sec, idx) => `
                <section id="${sec.id}" class="reader-chapter-section space-y-4 pt-2">
                  <div class="border-b-2 border-amber-500/35 pb-2.5">
                    <div class="text-[10px] font-bold uppercase tracking-widest text-amber-300/90">
                      ${escapeHtml(sec.phase)}
                    </div>
                    <h2 class="font-rpg-display text-xl sm:text-2xl font-bold text-amber-100 mt-0.5">
                      ${idx + 1}. ${escapeHtml(sec.title)}
                    </h2>
                  </div>
                  <div class="space-y-4">
                    ${sec.html}
                  </div>
                </section>
              `
                )
                .join("")}
            </div>
          `
      }
    </article>
  `;

  if (window.lucide) window.lucide.createIcons();
  applyThemeToImages(container);

  container.querySelector("#exit-reader-mode-btn")?.addEventListener("click", () => {
    if (typeof onExitReader === "function") onExitReader();
  });

  container.querySelector("#reader-toggle-media")?.addEventListener("change", (e) => {
    includeMediaInReader = Boolean(e.target.checked);
    renderCampaignReaderView(container, state, onExitReader);
  });

  container.querySelector("#export-campaign-pdf-btn")?.addEventListener("click", () => {
    triggerPdfPrintExport(camp.title);
  });
}

function triggerPdfPrintExport(campaignTitle) {
  const originalTitle = document.title;
  if (campaignTitle) {
    document.title = `${campaignTitle} — Campaign Tome`;
  }
  document.body.classList.add("printing-campaign-tome");

  const cleanup = () => {
    document.body.classList.remove("printing-campaign-tome");
    document.title = originalTitle;
    window.removeEventListener("afterprint", cleanup);
  };

  window.addEventListener("afterprint", cleanup);

  // Give browser one frame to apply print classes before opening the Save as PDF dialog
  requestAnimationFrame(() => {
    window.print();
    setTimeout(cleanup, 1500);
  });
}

// ============================================================================
// PRESENCE HELPERS (ONLY RENDER SECTIONS THAT ACTUALLY HAVE CONTENT)
// ============================================================================

function hasText(val) {
  return typeof val === "string" ? val.trim().length > 0 : Boolean(val);
}

function hasAnyField(obj, keys) {
  if (!obj) return false;
  return keys.some((k) => hasText(obj[k]));
}

function hasCampaignFrameContent(plot, setting) {
  return (
    hasAnyField(plot, [
      "frameName",
      "framePitch",
      "frameToneFeel",
      "frameThemes",
      "frameTouchstones",
      "framePlayerPrinciples",
      "frameGmPrinciples",
      "frameHeritageGuidance",
      "frameDistinctions",
      "frameIncitingIncident",
      "frameCustomMechanics",
      "frameMapUrl",
      "frameMapLandmarks"
    ]) ||
    hasAnyField(setting, [
      "dhFramePitch",
      "dhFrameToneFeel",
      "dhFrameThemes",
      "dhFrameTouchstones",
      "dhFrameDistinctions",
      "dhFrameIncitingIncident",
      "dhFrameMechanics",
      "dhFrameSessionZero"
    ]) ||
    (Array.isArray(plot.frameClocks) && plot.frameClocks.length > 0) ||
    (Array.isArray(plot.frameSessionZero) &&
      plot.frameSessionZero.some((q) => hasText(q.question) || hasText(q.answer)))
  );
}

function hasPlotContent(plot) {
  return (
    hasAnyField(plot, [
      "apocalypticEvent",
      "eventCause",
      "eventMotivation",
      "howToStop",
      "escalationPlotPoints",
      "centralTensionSynopsis"
    ]) ||
    (Array.isArray(plot.adventures) && plot.adventures.length > 0)
  );
}

function hasNpcContent(npc) {
  return (
    hasAnyField(npc, ["mainPlotNpcsNeeded", "townNpcsNeeded", "importantVsMinorNpcs"]) ||
    (Array.isArray(npc.keyNpcs) && npc.keyNpcs.length > 0) ||
    (Array.isArray(npc.minorNpcs) && npc.minorNpcs.length > 0)
  );
}

function hasFactionContent(factions) {
  return (
    hasAnyField(factions, [
      "opposingFactionsCount",
      "playersAlliedOrAgainst",
      "factionsHierarchy",
      "factionsSummaryList",
      "mainQuestInteraction"
    ]) ||
    (Array.isArray(factions.factions) && factions.factions.length > 0)
  );
}

function hasEnemiesContent(enemies) {
  return (
    hasAnyField(enemies, [
      "mainVillain",
      "villainMotivation",
      "enemyHierarchy",
      "alliedEnemiesList"
    ]) ||
    (Array.isArray(enemies.enemies) && enemies.enemies.length > 0)
  );
}

function hasSettingContent(setting) {
  return (
    hasAnyField(setting, [
      "worldName",
      "timePeriod",
      "terrain",
      "governmentSystem",
      "languageAndNaming",
      "generalCulture",
      "worldbuildingPrompts",
      "worldCharacteristics",
      "kingdomsSummary",
      "currentEvents",
      "environmentalBuffs",
      "naturalDisasters",
      "animalLife",
      "plantLife",
      "natureNotes",
      "diseasesIllnesses",
      "magicSystem",
      "technologicalLevel",
      "races",
      "arcanaNotes",
      "politicalFactions",
      "languages",
      "importsExports",
      "currencyEconomy",
      "economyNotes",
      "deities",
      "religionsCults",
      "gangsCrime",
      "socialStatus",
      "societyNotes",
      "worldMapUrl",
      "worldMapNotes"
    ]) ||
    (Array.isArray(setting.kingdoms) && setting.kingdoms.length > 0) ||
    (Array.isArray(setting.towns) && setting.towns.length > 0) ||
    (Array.isArray(setting.markets) && setting.markets.length > 0)
  );
}

function hasDeitiesContent(deities) {
  return (
    hasAnyField(deities, [
      "religionEssentialToPlot",
      "godsCountFocus",
      "playersNeedFollowers",
      "godsAndCharacteristicsOverview"
    ]) ||
    (Array.isArray(deities.deities) && deities.deities.length > 0)
  );
}

function hasItemsContent(items) {
  return (
    (Array.isArray(items.items) && items.items.length > 0) ||
    (Array.isArray(items.armor) && items.armor.length > 0) ||
    (Array.isArray(items.weapons) && items.weapons.length > 0) ||
    (Array.isArray(items.spells) && items.spells.length > 0)
  );
}

function hasInitiativeContent(init) {
  const hasPcs = Array.isArray(init.pcNpcs) && init.pcNpcs.some((r) => hasText(r.name));
  const hasFoes = Array.isArray(init.enemies) && init.enemies.some((r) => hasText(r.name));
  return hasPcs || hasFoes || hasText(init.battleMapUrl);
}

function hasEncountersContent(enc) {
  return (
    Array.isArray(enc.rows) &&
    enc.rows.some((r) => hasText(r.day) || hasText(r.night) || hasText(r.enemies))
  );
}

function hasTravelContent(travel) {
  const tableKeys = [
    "weatherSpringDay",
    "weatherSpringNight",
    "weatherWinterDay",
    "weatherWinterNight",
    "terrainForestPlains",
    "terrainMountains",
    "terrainUnderground",
    "terrainTundraSnow",
    "huntingSuccess",
    "huntingFailure",
    "discoverySuccess",
    "discoveryFailure",
    "campingSuccess",
    "campingFailure",
    "explorationSuccess",
    "explorationFailure",
    "npcSuccess",
    "npcFailure",
    "bardSuccess",
    "bardFailure"
  ];
  const anyTableRow = tableKeys.some(
    (k) =>
      Array.isArray(travel[k]) &&
      travel[k].some((r) => hasText(r.condition) || hasText(r.event) || hasText(r.result))
  );
  return anyTableRow || hasText(travel.travelMapUrl);
}

function collectAllMiscNotes(entities) {
  const notes = [];
  const labelMap = {
    "campaign-setting": "Atlas & Realms",
    "plot-adventures": "Premise & Story Arcs",
    "character-sheets": "Heroes & Party Roster",
    "npc": "Cast of Characters",
    "faction": "Factions & Rivalries",
    "enemies": "Villains & Threats",
    "deities": "Pantheons & Mythos",
    "item-list": "Vault of Treasures",
    "session-log": "Chronicle & Recaps",
    "initiative-tracker": "Encounter & Spotlight Board",
    "random-encounters": "Wilderness & Road Events",
    "overland-travel": "Journeys & Exploration"
  };

  Object.entries(labelMap).forEach(([type, label]) => {
    const doc = entities.find((e) => e.type === type);
    const miscDoc = entities.find((e) => e.type === `${type}-misc`);
    const combined = [doc?.systemData?.miscNotes, miscDoc?.content]
      .filter((t) => hasText(t))
      .map((t) => t.trim())
      .join("\n\n");
    if (combined) {
      notes.push({ chapter: label, text: combined });
    }
  });

  return notes;
}

// ============================================================================
// SECTION RENDERERS (CLEAN BOOK CARDS & READABLE TYPOGRAPHY)
// ============================================================================

function renderFieldBlock(label, text, fullWidth = false) {
  if (!hasText(text)) return "";
  return `
    <div class="${fullWidth ? "col-span-full" : ""} space-y-1">
      <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300">${escapeHtml(label)}</div>
      <div class="text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line">${escapeHtml(text.trim())}</div>
    </div>
  `;
}

function renderImageBlock(url, altText) {
  if (!includeMediaInReader || !hasText(url)) return "";
  return `
    <div class="my-3 text-center">
      <img src="${escapeHtml(url.trim())}" alt="${escapeHtml(altText)}"
        class="max-h-80 mx-auto rounded-xl border border-slate-700 object-contain"
        onerror="this.style.display='none'" />
    </div>
  `;
}

function renderCampaignFrameSection(plot, setting) {
  const pitch = plot.framePitch || setting.dhFramePitch;
  const tone = plot.frameToneFeel || setting.dhFrameToneFeel;
  const themes = plot.frameThemes || setting.dhFrameThemes;
  const touchstones = plot.frameTouchstones || setting.dhFrameTouchstones;
  const distinctions = plot.frameDistinctions || setting.dhFrameDistinctions;
  const incident = plot.frameIncitingIncident || setting.dhFrameIncitingIncident;
  const mechanics = plot.frameCustomMechanics || setting.dhFrameMechanics;
  const complexity = Math.max(1, Math.min(4, Number(plot.frameComplexity) || 1));
  const clocks = Array.isArray(plot.frameClocks) ? plot.frameClocks : [];
  const s0 = Array.isArray(plot.frameSessionZero)
    ? plot.frameSessionZero.filter((q) => hasText(q.question) || hasText(q.answer))
    : [];

  return `
    <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
      <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2.5">
        <h3 class="text-base sm:text-lg font-bold text-white">
          ${escapeHtml(plot.frameName || "Custom Campaign Frame")}
        </h3>
        <span class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/40">
          Complexity: ${"◆".repeat(complexity)}
        </span>
      </div>

      ${renderFieldBlock("The Pitch", pitch, true)}

      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        ${renderFieldBlock("Tone & Feel", tone)}
        ${renderFieldBlock("Core Themes", themes)}
        ${renderFieldBlock("Touchstones", touchstones)}
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${renderFieldBlock("Player Principles", plot.framePlayerPrinciples)}
        ${renderFieldBlock("GM Principles", plot.frameGmPrinciples)}
        ${renderFieldBlock("Communities & Ancestries in This Frame", plot.frameHeritageGuidance)}
        ${renderFieldBlock("World Distinctions & Truths", distinctions)}
        ${renderFieldBlock("The Inciting Incident", incident)}
        ${renderFieldBlock("Custom Frame Mechanics", mechanics)}
      </div>

      ${
        clocks.length > 0
          ? `
            <div class="pt-2 border-t border-slate-800 space-y-2">
              <div class="text-xs font-bold uppercase tracking-wider text-amber-300">Countdown Clocks</div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                ${clocks
                  .map((c) => {
                    const segs = Number(c.segments) || 6;
                    const filled = Number(c.filled) || 0;
                    return `
                      <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs">
                        <div class="flex items-center justify-between font-bold text-white">
                          <span>${escapeHtml(c.name || "Clock")}</span>
                          <span class="text-amber-300">${filled} / ${segs}</span>
                        </div>
                        ${hasText(c.notes) ? `<p class="text-slate-300 mt-1">${escapeHtml(c.notes)}</p>` : ""}
                      </div>
                    `;
                  })
                  .join("")}
              </div>
            </div>
          `
          : ""
      }

      ${
        s0.length > 0
          ? `
            <div class="pt-2 border-t border-slate-800 space-y-2">
              <div class="text-xs font-bold uppercase tracking-wider text-amber-300">Session Zero Q&amp;A</div>
              <div class="space-y-2">
                ${s0
                  .map(
                    (q) => `
                  <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
                    <div class="font-bold text-white">
                      Q: ${escapeHtml(q.question)}
                      ${hasText(q.heroName) ? `<span class="text-amber-300 font-semibold ml-1">(${escapeHtml(q.heroName)})</span>` : ""}
                    </div>
                    ${hasText(q.answer) ? `<div class="text-slate-200 leading-relaxed">A: ${escapeHtml(q.answer)}</div>` : ""}
                  </div>
                `
                  )
                  .join("")}
              </div>
            </div>
          `
          : ""
      }

      ${renderImageBlock(plot.frameMapUrl, "Campaign Frame Map")}
      ${renderFieldBlock("Map Legend & Discovered Landmarks", plot.frameMapLandmarks, true)}
    </div>
  `;
}

function renderPlotSection(plot) {
  const hasConflict = hasAnyField(plot, [
    "apocalypticEvent",
    "eventCause",
    "eventMotivation",
    "howToStop",
    "escalationPlotPoints"
  ]);
  const adventures = Array.isArray(plot.adventures) ? plot.adventures : [];

  return `
    ${
      hasConflict
        ? `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
            <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">The Core Conflict</h3>
            ${renderFieldBlock("Overarching Crisis / Threat", plot.apocalypticEvent, true)}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${renderFieldBlock("Driving Force / Culprit", plot.eventCause)}
              ${renderFieldBlock("Motivation & Endgame", plot.eventMotivation)}
            </div>
            ${renderFieldBlock("How the Party Can Turn the Tide", plot.howToStop, true)}
            ${renderFieldBlock("Escalation Beats", plot.escalationPlotPoints, true)}
          </div>
        `
        : ""
    }

    ${
      hasText(plot.centralTensionSynopsis)
        ? `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-2">
            <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Story Arc Overview</h3>
            <div class="text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line">${escapeHtml(plot.centralTensionSynopsis.trim())}</div>
          </div>
        `
        : ""
    }

    ${adventures
      .map(
        (adv, idx) => `
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
        <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
          <h3 class="text-base font-bold text-white">Quest #${idx + 1}: ${escapeHtml(adv.title || "Untitled Adventure")}</h3>
          <div class="flex items-center gap-2 text-xs text-amber-300 font-semibold">
            ${hasText(adv.startLocation) ? `<span>Start: ${escapeHtml(adv.startLocation)}</span>` : ""}
            ${hasText(adv.playerLevel) ? `<span>• ${escapeHtml(adv.playerLevel)}</span>` : ""}
            ${hasText(adv.experiencePts) ? `<span>• ${escapeHtml(adv.experiencePts)}</span>` : ""}
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          ${renderFieldBlock("Plot Hook", adv.plotHook)}
          ${renderFieldBlock("Key NPCs", adv.keyNpcs)}
          ${renderFieldBlock("Encounters & Adversaries", adv.battlesEnemiesXp)}
          ${renderFieldBlock("Rewards & Loot", adv.loot)}
        </div>
        ${renderFieldBlock("Walkthrough & Scene Notes", adv.description, true)}
        ${renderImageBlock(adv.battleMapUrl, adv.title || "Adventure Map")}
      </div>
    `
      )
      .join("")}
  `;
}

function renderCharactersSection(characters, dndMode, dhMode) {
  return characters
    .map((ch) => {
      if (dhMode) {
        const tr = ch.dhTraits || {};
        const cards = Array.isArray(ch.dhDomainCards) ? ch.dhDomainCards : [];
        const exps = Array.isArray(ch.dhExperiences)
          ? ch.dhExperiences.filter((e) => hasText(e.name))
          : [];
        return `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
            <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2.5">
              <div>
                <h3 class="text-lg font-bold text-white">${escapeHtml(ch.characterName || "Hero")}</h3>
                <p class="text-xs text-amber-300 font-semibold">
                  ${[
                    ch.dhLevel ? `Level ${ch.dhLevel}` : "",
                    ch.dhClass,
                    ch.dhSubclass ? `(${ch.dhSubclass})` : "",
                    [ch.dhCommunity, ch.dhAncestry].filter(Boolean).join(" ")
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                  ${hasText(ch.dhPronouns) ? ` • ${escapeHtml(ch.dhPronouns)}` : ""}
                </p>
              </div>
              <div class="flex items-center gap-3 text-xs font-bold">
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-sky-300">Evasion ${escapeHtml(ch.dhEvasion || "10")}</span>
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-amber-300">Armor ${escapeHtml(ch.dhArmorScore || "0")}</span>
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-rose-300">HP ${escapeHtml(ch.dhHpTotal || "6")}</span>
                <span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-purple-300">Stress ${escapeHtml(ch.dhStressTotal || "6")}</span>
              </div>
            </div>

            ${renderImageBlock(ch.imageUrl, ch.characterName || "Hero Portrait")}

            <div class="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              ${[
                ["Agility", tr.agility],
                ["Strength", tr.strength],
                ["Finesse", tr.finesse],
                ["Instinct", tr.instinct],
                ["Presence", tr.presence],
                ["Knowledge", tr.knowledge]
              ]
                .map(
                  ([lbl, val]) => `
                <div class="p-2 rounded-lg bg-slate-900/80 border border-slate-800">
                  <div class="text-[10px] font-bold uppercase text-slate-400">${lbl}</div>
                  <div class="text-sm font-bold text-white">${escapeHtml(val || "+0")}</div>
                </div>
              `
                )
                .join("")}
            </div>

            <div class="text-xs text-slate-200 flex flex-wrap gap-4">
              <span><strong>Damage Thresholds:</strong> Major ≥ ${escapeHtml(ch.dhThresholdMajor || "5")} • Severe ≥ ${escapeHtml(ch.dhThresholdSevere || "10")}</span>
              <span><strong>Hope:</strong> ${Number(ch.dhHopeCount) ?? 2} / 6</span>
              <span><strong>Gold:</strong> ${escapeHtml(ch.dhGoldHandfuls || "0")} Handfuls, ${escapeHtml(ch.dhGoldBags || "0")} Bags, ${escapeHtml(ch.dhGoldChests || "0")} Chests</span>
            </div>

            ${
              exps.length > 0
                ? `<div class="text-xs text-slate-200"><strong>Experiences:</strong> ${exps
                    .map((e) => `${escapeHtml(e.name)} (${escapeHtml(e.modifier || "+2")})`)
                    .join(" • ")}</div>`
                : ""
            }

            <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              ${
                hasText(ch.dhPrimaryWeapon?.name)
                  ? `<div class="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                      <div class="font-bold text-rose-300">Primary: ${escapeHtml(ch.dhPrimaryWeapon.name)}</div>
                      <div class="text-slate-300">${escapeHtml(ch.dhPrimaryWeapon.traitRange || "")} • ${escapeHtml(ch.dhPrimaryWeapon.damageDice || "")}</div>
                      ${hasText(ch.dhPrimaryWeapon.feature) ? `<div class="text-slate-400 mt-0.5">${escapeHtml(ch.dhPrimaryWeapon.feature)}</div>` : ""}
                    </div>`
                  : ""
              }
              ${
                hasText(ch.dhSecondaryWeapon?.name)
                  ? `<div class="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                      <div class="font-bold text-rose-300">Secondary: ${escapeHtml(ch.dhSecondaryWeapon.name)}</div>
                      <div class="text-slate-300">${escapeHtml(ch.dhSecondaryWeapon.traitRange || "")} • ${escapeHtml(ch.dhSecondaryWeapon.damageDice || "")}</div>
                      ${hasText(ch.dhSecondaryWeapon.feature) ? `<div class="text-slate-400 mt-0.5">${escapeHtml(ch.dhSecondaryWeapon.feature)}</div>` : ""}
                    </div>`
                  : ""
              }
              ${
                hasText(ch.dhActiveArmor?.name)
                  ? `<div class="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                      <div class="font-bold text-sky-300">Armor: ${escapeHtml(ch.dhActiveArmor.name)}</div>
                      <div class="text-slate-300">Thresholds ${escapeHtml(ch.dhActiveArmor.baseThresholds || "")} • Score ${escapeHtml(ch.dhActiveArmor.baseScore || "")}</div>
                      ${hasText(ch.dhActiveArmor.feature) ? `<div class="text-slate-400 mt-0.5">${escapeHtml(ch.dhActiveArmor.feature)}</div>` : ""}
                    </div>`
                  : ""
              }
            </div>

            ${
              cards.length > 0
                ? `<div class="space-y-1.5">
                    <div class="text-xs font-bold uppercase tracking-wider text-purple-300">Domain Cards</div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      ${cards
                        .map(
                          (card) => `
                        <div class="p-2.5 rounded-lg bg-slate-900/75 border border-slate-800 text-xs">
                          <div class="font-bold text-white">${escapeHtml(card.name || "Card")} <span class="text-amber-300 font-normal">(${escapeHtml(card.domain || "")} • ${escapeHtml(card.level || "")} • ${escapeHtml(card.zone || "Loadout")})</span></div>
                          ${hasText(card.effect) ? `<div class="text-slate-300 mt-1">${escapeHtml(card.effect)}</div>` : ""}
                        </div>
                      `
                        )
                        .join("")}
                    </div>
                  </div>`
                : ""
            }

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${renderFieldBlock("Class & Hope Features", ch.dhClassHopeFeature)}
              ${renderFieldBlock("Community & Ancestry Features", ch.dhHeritageFeatures)}
              ${renderFieldBlock("Party Connections & Session Zero", ch.dhConnectionsNotes)}
              ${renderFieldBlock("Inventory & Class Items", ch.equipment)}
            </div>
          </div>
        `;
      }

      // D&D 5e / Universal Hero Card
      const attacks = Array.isArray(ch.attacks) ? ch.attacks.filter((a) => hasText(a.name)) : [];
      return `
        <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
          <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2.5">
            <div>
              <h3 class="text-lg font-bold text-white">${escapeHtml(ch.characterName || "Hero")}</h3>
              <p class="text-xs text-amber-300 font-semibold">
                ${[ch.classAndLevel, ch.race, ch.background, ch.alignment, ch.playerName ? `Player: ${ch.playerName}` : ""]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            </div>
            <div class="flex items-center gap-2.5 text-xs font-bold flex-wrap">
              ${hasText(ch.armorClass) ? `<span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-sky-300">AC ${escapeHtml(ch.armorClass)}</span>` : ""}
              ${hasText(ch.hpMax) ? `<span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-emerald-300">HP ${escapeHtml(ch.hpCurrent || ch.hpMax)}/${escapeHtml(ch.hpMax)}</span>` : ""}
              ${hasText(ch.speed) ? `<span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-white">Speed ${escapeHtml(ch.speed)}</span>` : ""}
              ${hasText(ch.passiveWisdom) ? `<span class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-amber-300">Passive ${escapeHtml(ch.passiveWisdom)}</span>` : ""}
            </div>
          </div>

          ${renderImageBlock(ch.imageUrl, ch.characterName || "Hero Portrait")}

          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
            ${[
              ["STR", ch.strength],
              ["DEX", ch.dexterity],
              ["CON", ch.constitution],
              ["INT", ch.intelligence],
              ["WIS", ch.wisdom],
              ["CHA", ch.charisma]
            ]
              .map(([abbr, val]) => {
                const parsed = parseAbilityScore(val);
                return `
                  <div class="p-2 rounded-lg bg-slate-900/80 border border-slate-800">
                    <div class="text-[10px] font-bold uppercase text-slate-400">${abbr}</div>
                    <div class="text-sm font-bold text-white">${escapeHtml(val || "10")} ${parsed ? `<span class="text-amber-300">(${parsed.modStr})</span>` : ""}</div>
                  </div>
                `;
              })
              .join("")}
          </div>

          ${
            attacks.length > 0
              ? `<div class="text-xs text-slate-200"><strong>Attacks:</strong> ${attacks
                  .map((a) => `${escapeHtml(a.name)} (${escapeHtml(a.atkBonus || "+0")}, ${escapeHtml(a.damageType || "")})`)
                  .join(" • ")}</div>`
              : ""
          }

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderFieldBlock("Class Features & Abilities", ch.classFeatures)}
            ${renderFieldBlock("Racial Traits & Feats", ch.racialTraits)}
            ${renderFieldBlock("Equipment & Treasure", ch.equipment)}
            ${renderFieldBlock("Spellcasting Notes", ch.spellNotes)}
            ${renderFieldBlock("Personality Traits", ch.personalityTraits)}
            ${renderFieldBlock("Ideals, Bonds & Flaws", [ch.ideals, ch.bonds, ch.flaws].filter(Boolean).join(" • "))}
          </div>
        </div>
      `;
    })
    .join("");
}

function renderNpcSection(npc, dhMode) {
  const renderNpcCard = (person, roleLabel) => `
    <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
      <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
        <div>
          <h4 class="text-base font-bold text-white">${escapeHtml(person.name || roleLabel)}</h4>
          <p class="text-xs text-amber-300">
            ${[
              roleLabel,
              dhMode ? [person.dhCommunity, person.dhAncestry || person.race].filter(Boolean).join(" ") : person.race,
              person.profession,
              person.location
            ]
              .filter(Boolean)
              .join(" • ")}
          </p>
        </div>
        ${
          dhMode && (hasText(person.dhDifficulty) || hasText(person.dhHp))
            ? `<span class="text-xs font-semibold text-slate-300">Diff ${escapeHtml(person.dhDifficulty || "12")} • HP ${escapeHtml(person.dhHp || "5")} • Stress ${escapeHtml(person.dhStress || "3")}</span>`
            : ""
        }
      </div>
      ${renderImageBlock(person.imageUrl, person.name || roleLabel)}
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        ${renderFieldBlock("Appearance", person.appearance)}
        ${renderFieldBlock("Personality", person.personality)}
        ${renderFieldBlock("Motivation", person.motivation)}
        ${renderFieldBlock("Plot Hook", person.plotHook)}
        ${dhMode ? renderFieldBlock("Experiences & Tactics", person.dhExperiences) : renderFieldBlock("Languages", person.languages)}
        ${renderFieldBlock("Equipment & Items", person.equipmentItems)}
      </div>
      ${renderFieldBlock("Backstory", person.backstory, true)}
    </div>
  `;

  return `
    ${
      hasAnyField(npc, ["mainPlotNpcsNeeded", "townNpcsNeeded", "importantVsMinorNpcs"])
        ? `<div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderFieldBlock("Main Plot Cast Notes", npc.mainPlotNpcsNeeded)}
            ${renderFieldBlock("Town & Local Cast Notes", npc.townNpcsNeeded)}
            ${renderFieldBlock("Key vs. Supporting Roles", npc.importantVsMinorNpcs, true)}
          </div>`
        : ""
    }
    ${(npc.keyNpcs || []).map((k) => renderNpcCard(k, "Major Ally / Rival")).join("")}
    ${(npc.minorNpcs || []).map((m) => renderNpcCard(m, "Townsfolk / Contact")).join("")}
  `;
}

function renderFactionsSection(factions) {
  return `
    ${
      hasAnyField(factions, [
        "opposingFactionsCount",
        "playersAlliedOrAgainst",
        "factionsHierarchy",
        "factionsSummaryList",
        "mainQuestInteraction"
      ])
        ? `<div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderFieldBlock("Opposing Forces", factions.opposingFactionsCount)}
            ${renderFieldBlock("Party Allegiances", factions.playersAlliedOrAgainst)}
            ${renderFieldBlock("Power Hierarchy", factions.factionsHierarchy)}
            ${renderFieldBlock("Main Plot Involvement", factions.mainQuestInteraction)}
            ${renderFieldBlock("Factions Summary", factions.factionsSummaryList, true)}
          </div>`
        : ""
    }
    ${(factions.factions || [])
      .map(
        (f) => `
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
          <h3 class="text-base font-bold text-white">${escapeHtml(f.factionName || "Faction")}</h3>
          <span class="text-xs text-amber-300">
            ${[f.leader ? `Leader: ${f.leader}` : "", f.location, f.alignment].filter(Boolean).join(" • ")}
          </span>
        </div>
        ${renderImageBlock(f.imageUrl, f.factionName || "Faction Crest")}
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${renderFieldBlock("Goal & Motivation", f.motivationGoal)}
          ${renderFieldBlock("Description & Methods", f.description)}
          ${renderFieldBlock("Allies", f.allies)}
          ${renderFieldBlock("Enemies", f.enemies)}
          ${renderFieldBlock("Characteristics & Symbols", f.characteristics)}
          ${renderFieldBlock("Key Members & Roles", f.keyMembersRoles)}
        </div>
      </div>
    `
      )
      .join("")}
  `;
}

function renderEnemiesSection(enemies, dndMode, dhMode) {
  return `
    ${
      hasAnyField(enemies, ["mainVillain", "villainMotivation", "enemyHierarchy", "alliedEnemiesList"])
        ? `<div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderFieldBlock("Primary Antagonist / Mastermind", enemies.mainVillain)}
            ${renderFieldBlock("Motivation & Endgame", enemies.villainMotivation)}
            ${renderFieldBlock("Chain of Command", enemies.enemyHierarchy)}
            ${renderFieldBlock("Allied Threats", enemies.alliedEnemiesList)}
          </div>`
        : ""
    }
    ${(enemies.enemies || [])
      .map((en) => {
        if (dhMode) {
          return `
            <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
              <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
                <div>
                  <h3 class="text-base font-bold text-white">${escapeHtml(en.name || "Adversary")}</h3>
                  <p class="text-xs text-amber-300 font-semibold">
                    ${[en.tier, en.adversaryType, en.battlePoints ? `${en.battlePoints} BP` : ""].filter(Boolean).join(" • ")}
                  </p>
                </div>
                <div class="text-xs font-bold text-slate-200">
                  Diff ${escapeHtml(en.difficulty || "12")} • Thresholds ${escapeHtml(en.thresholdMajor || "6")}/${escapeHtml(en.thresholdSevere || "12")} • HP ${escapeHtml(en.hitPoints || "5")} • Stress ${escapeHtml(en.stress || "3")}
                </div>
              </div>
              ${renderImageBlock(en.imageUrl, en.name || "Adversary")}
              <div class="text-xs text-slate-200">
                <strong>Attack:</strong> ${escapeHtml(en.attackMod || "+1")} ${escapeHtml(en.weaponName || "")} (${escapeHtml(en.rangeBand || "Melee")}, ${escapeHtml(en.damageDice || "")})
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                ${renderFieldBlock("Motives & Tactics", en.motivesTactics)}
                ${renderFieldBlock("Experiences", en.experiences)}
                ${renderFieldBlock("Features & Fear Moves", en.traitsDescription, true)}
                ${renderFieldBlock("Loot & Salvage", en.droppedLoot, true)}
              </div>
            </div>
          `;
        }

        return `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
              <div>
                <h3 class="text-base font-bold text-white">${escapeHtml(en.name || "Threat")}</h3>
                <p class="text-xs text-amber-300">
                  ${[en.size, en.creatureType, en.alignment, en.challenge].filter(Boolean).join(" • ")}
                </p>
              </div>
              <div class="text-xs font-bold text-slate-200">
                ${[en.armorClass ? `AC ${en.armorClass}` : "", en.hitPoints ? `HP ${en.hitPoints}` : "", en.speed ? `Speed ${en.speed}` : ""]
                  .filter(Boolean)
                  .join(" • ")}
              </div>
            </div>
            ${renderImageBlock(en.imageUrl, en.name || "Enemy")}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${renderFieldBlock("Saving Throws & Defenses", [en.savingThrows, en.damageResistances, en.damageImmunities, en.conditionImmunities].filter(Boolean).join(" | "))}
              ${renderFieldBlock("Skills, Senses & Languages", [en.skills, en.senses, en.languages].filter(Boolean).join(" | "))}
              ${renderFieldBlock("Traits & Passives", en.traitsDescription, true)}
              ${renderFieldBlock("Actions", en.actions, true)}
              ${dndMode ? renderFieldBlock("Bonus Actions & Reactions", en.bonusReactions) : ""}
              ${dndMode ? renderFieldBlock("Legendary & Lair Actions", en.legendaryActions) : ""}
              ${renderFieldBlock("Dropped Loot", en.droppedLoot, true)}
            </div>
          </div>
        `;
      })
      .join("")}
  `;
}

function renderSettingSection(setting) {
  const kingdoms = Array.isArray(setting.kingdoms) ? setting.kingdoms : [];
  const towns = Array.isArray(setting.towns) ? setting.towns : [];
  const markets = Array.isArray(setting.markets) ? setting.markets : [];

  return `
    <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${renderFieldBlock("Time Period & Genre", setting.timePeriod)}
        ${renderFieldBlock("Terrain & Geography", setting.terrain)}
        ${renderFieldBlock("Governance & Politics", setting.governmentSystem)}
        ${renderFieldBlock("Languages & Naming", setting.languageAndNaming)}
        ${renderFieldBlock("General Culture", setting.generalCulture, true)}
        ${renderFieldBlock("World Characteristics", setting.worldCharacteristics, true)}
        ${renderFieldBlock("Current Events", setting.currentEvents, true)}
        ${renderFieldBlock("Magic System", setting.magicSystem)}
        ${renderFieldBlock("Technological Level", setting.technologicalLevel)}
        ${renderFieldBlock("Peoples & Ancestries", setting.races)}
        ${renderFieldBlock("Currency & Economy", setting.currencyEconomy)}
        ${renderFieldBlock("Flora & Fauna", [setting.animalLife, setting.plantLife].filter(Boolean).join("\n"))}
        ${renderFieldBlock("Environmental Phenomena & Disasters", [setting.environmentalBuffs, setting.naturalDisasters].filter(Boolean).join("\n"))}
        ${renderFieldBlock("Social Hierarchy & Underworld", [setting.socialStatus, setting.gangsCrime].filter(Boolean).join("\n"))}
      </div>
      ${renderImageBlock(setting.worldMapUrl, "Realm Atlas Map")}
      ${renderFieldBlock("Realm Map Notes", setting.worldMapNotes, true)}
    </div>

    ${kingdoms
      .map(
        (k) => `
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Province / Realm: ${escapeHtml(k.name || "Unnamed Realm")}</h3>
        ${renderImageBlock(k.kingdomMapUrl, k.name || "Kingdom Map")}
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${renderFieldBlock("Characteristics", k.characteristics)}
          ${renderFieldBlock("Government & Laws", [k.government, k.laws].filter(Boolean).join("\n"))}
          ${renderFieldBlock("Key Leaders & NPCs", k.keyNpcs)}
          ${renderFieldBlock("Major Settlements", k.settlements)}
          ${renderFieldBlock("History", k.history)}
          ${renderFieldBlock("Local Rumors", k.rumors)}
        </div>
      </div>
    `
      )
      .join("")}

    ${towns
      .map(
        (t) => `
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Settlement: ${escapeHtml(t.name || "Unnamed Settlement")}</h3>
        ${renderImageBlock(t.townMapUrl, t.name || "Town Map")}
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${renderFieldBlock("Notable Locations & Landmarks", t.notableLocations)}
          ${renderFieldBlock("Key Locals", t.keyNpcs)}
          ${renderFieldBlock("Leadership & Laws", [t.localGovernment, t.laws].filter(Boolean).join("\n"))}
          ${renderFieldBlock("Economy & Demographics", [t.socialEconomic, t.racesLanguages].filter(Boolean).join("\n"))}
          ${renderFieldBlock("Local History", t.localHistory)}
          ${renderFieldBlock("Tavern Rumors", t.rumors)}
        </div>
      </div>
    `
      )
      .join("")}

    ${
      markets.length > 0
        ? `
          <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
            <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Taverns, Shops &amp; Bazaars</h3>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              ${markets
                .map(
                  (m) => `
                <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
                  <div class="font-bold text-white">${escapeHtml(m.marketName || "Shop")} <span class="text-amber-300 font-normal">${[m.traderName, m.townLocation].filter(Boolean).join(" • ")}</span></div>
                  ${hasText(m.itemsAndPrices) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(m.itemsAndPrices)}</div>` : ""}
                </div>
              `
                )
                .join("")}
            </div>
          </div>
        `
        : ""
    }
  `;
}

function renderDeitiesSection(deities) {
  return `
    ${
      hasAnyField(deities, [
        "religionEssentialToPlot",
        "godsCountFocus",
        "playersNeedFollowers",
        "godsAndCharacteristicsOverview"
      ])
        ? `<div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderFieldBlock("Role of Faith in the Story", deities.religionEssentialToPlot)}
            ${renderFieldBlock("Pantheon Scope", deities.godsCountFocus)}
            ${renderFieldBlock("Player Devotion", deities.playersNeedFollowers)}
            ${renderFieldBlock("Pantheon Overview", deities.godsAndCharacteristicsOverview, true)}
          </div>`
        : ""
    }
    ${(deities.deities || [])
      .map(
        (d) => `
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
          <h3 class="text-base font-bold text-white">${escapeHtml(d.name || "Deity")}</h3>
          <span class="text-xs text-amber-300">${[d.alignment, d.domain].filter(Boolean).join(" • ")}</span>
        </div>
        ${renderImageBlock(d.imageUrl, d.name || "Deity Symbol")}
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${renderFieldBlock("Titles", d.titles)}
          ${renderFieldBlock("Holy Symbol & Tenets", d.symbolTenets)}
          ${renderFieldBlock("Characteristics & Dogma", d.characteristics)}
          ${renderFieldBlock("Temples & Sacred Sites", d.templeLocations)}
          ${renderFieldBlock("Sacred Symbols (Animal/Plant/Gem/Color)", d.alignedSymbols, true)}
        </div>
      </div>
    `
      )
      .join("")}
  `;
}

function renderItemsSection(items, dndMode, dhMode) {
  const blocks = [];

  if (Array.isArray(items.items) && items.items.length > 0) {
    blocks.push(`
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Relics &amp; Curiosities</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${items.items
            .map(
              (it) => `
            <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
              <div class="font-bold text-white">
                ${escapeHtml(it.name || "Item")}
                ${dndMode && it.rarity ? `<span class="text-amber-300 font-normal">(${escapeHtml(it.rarity)}${it.requiresAttunement ? ", Attunement" : ""})</span>` : ""}
              </div>
              ${renderImageBlock(it.imageUrl, it.name || "Item")}
              ${hasText(it.description) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(it.description)}</div>` : ""}
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `);
  }

  if (Array.isArray(items.armor) && items.armor.length > 0) {
    blocks.push(`
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Armor &amp; Wardings</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${items.armor
            .map(
              (arm) => `
            <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
              <div class="font-bold text-white">
                ${escapeHtml(arm.nameLevel || "Armor")}
                <span class="text-sky-300 font-normal">${[arm.ac ? (dhMode ? `Score ${arm.ac}` : `AC ${arm.ac}`) : "", arm.cost].filter(Boolean).join(" • ")}</span>
              </div>
              ${hasText(arm.description) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(arm.description)}</div>` : ""}
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `);
  }

  if (Array.isArray(items.weapons) && items.weapons.length > 0) {
    blocks.push(`
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">Armory &amp; Weapons</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${items.weapons
            .map(
              (wpn) => `
            <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
              <div class="font-bold text-white">
                ${escapeHtml(wpn.nameLevel || "Weapon")}
                <span class="text-rose-300 font-normal">${[wpn.damage, dhMode ? wpn.dhTrait : "", dhMode ? wpn.dhRange : ""].filter(Boolean).join(" • ")}</span>
              </div>
              ${hasText(wpn.description) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(wpn.description)}</div>` : ""}
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `);
  }

  if (Array.isArray(items.spells) && items.spells.length > 0) {
    blocks.push(`
      <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white border-b border-slate-800 pb-2">${dhMode ? "Domain Cards & Grimoires" : "Grimoire & Spells"}</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${items.spells
            .map(
              (spl) => `
            <div class="p-3 rounded-lg bg-slate-900/75 border border-slate-800 text-xs space-y-1">
              <div class="font-bold text-white">
                ${escapeHtml(spl.nameLevel || "Spell")}
                <span class="text-purple-300 font-normal">
                  ${
                    dhMode
                      ? [spl.dhDomain, spl.spellLevel, spl.dhCardType, spl.damage].filter(Boolean).join(" • ")
                      : [spl.spellLevel, spl.school, spl.castingTime, spl.range].filter(Boolean).join(" • ")
                  }
                </span>
              </div>
              ${hasText(spl.description) ? `<div class="text-slate-200 whitespace-pre-line">${escapeHtml(spl.description)}</div>` : ""}
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `);
  }

  return blocks.join("");
}

function renderSessionsSection(sessions) {
  return sessions
    .map((s) => {
      const events = Array.isArray(s.events) ? s.events.filter((e) => hasText(e.text)) : [];
      return `
        <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-2">
            <h3 class="text-base font-bold text-white">${escapeHtml(s.sessionTitle || "Session Recap")}</h3>
            <span class="text-xs text-amber-300">${[s.date, s.time, s.length].filter(Boolean).join(" • ")}</span>
          </div>
          ${renderImageBlock(s.imageUrl, s.sessionTitle || "Session Handout")}
          ${
            events.length > 0
              ? `<div class="space-y-1.5">
                  <div class="text-xs font-bold uppercase tracking-wider text-amber-300">Key Session Events</div>
                  <ul class="space-y-1 text-xs sm:text-sm text-slate-100">
                    ${events
                      .map(
                        (ev) => `
                      <li class="flex items-start gap-2">
                        <span class="font-bold text-emerald-400 shrink-0">${ev.completed ? "✓" : "•"}</span>
                        <span class="whitespace-pre-line">${escapeHtml(ev.text.trim())}</span>
                      </li>
                    `
                      )
                      .join("")}
                  </ul>
                </div>`
              : ""
          }
          ${renderFieldBlock("Session Notes & Cliffhangers", s.notes, true)}
        </div>
      `;
    })
    .join("");
}

function renderInitiativeSection(init, dhMode) {
  const pcs = (init.pcNpcs || []).filter((p) => hasText(p.name));
  const foes = (init.enemies || []).filter((e) => hasText(e.name));
  return `
    <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
      <div class="flex items-center justify-between flex-wrap gap-2 text-xs text-amber-300 font-semibold border-b border-slate-800 pb-2">
        <span>${[init.campaignName, init.session, init.date].filter(Boolean).join(" • ") || "Active Encounter Roster"}</span>
        <span>${dhMode ? `GM Fear Pool: ${init.dhGmFear ?? 2} / 12` : `Round ${init.currentRound || 1}`}</span>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        ${
          pcs.length > 0
            ? `<div>
                <div class="font-bold text-emerald-400 uppercase mb-1">Party &amp; Allies</div>
                <ul class="space-y-1 text-slate-200">
                  ${pcs
                    .map(
                      (p) => `<li><strong>${escapeHtml(p.name)}</strong> — ${dhMode ? `Evasion ${escapeHtml(p.ac || "10")}, HP ${escapeHtml(p.hp || "6")}` : `Init ${escapeHtml(p.initiative || "0")}, AC ${escapeHtml(p.ac || "—")}, HP ${escapeHtml(p.hp || "—")}`}</li>`
                    )
                    .join("")}
                </ul>
              </div>`
            : ""
        }
        ${
          foes.length > 0
            ? `<div>
                <div class="font-bold text-rose-400 uppercase mb-1">${dhMode ? "Adversaries" : "Enemies"}</div>
                <ul class="space-y-1 text-slate-200">
                  ${foes
                    .map(
                      (e) => `<li><strong>${escapeHtml(e.name)}</strong> — ${dhMode ? `Diff ${escapeHtml(e.ac || "12")}, HP ${escapeHtml(e.hp || "5")}` : `Init ${escapeHtml(e.initiative || "0")}, AC ${escapeHtml(e.ac || "—")}, HP ${escapeHtml(e.hp || "—")}`}</li>`
                    )
                    .join("")}
                </ul>
              </div>`
            : ""
        }
      </div>
      ${renderImageBlock(init.battleMapUrl, "Encounter Battle Map")}
    </div>
  `;
}

function renderRandomEncountersSection(enc) {
  const rows = (enc.rows || []).filter((r) => hasText(r.day) || hasText(r.night) || hasText(r.enemies));
  return `
    <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-5 overflow-x-auto">
      <table class="w-full text-left text-xs border-collapse">
        <thead>
          <tr class="border-b border-slate-800 text-amber-300 uppercase text-[10px]">
            <th class="py-2 px-2.5">Day</th>
            <th class="py-2 px-2.5">Night</th>
            <th class="py-2 px-2.5">Encounter / Enemies</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-800/70 text-slate-200">
          ${rows
            .map(
              (r) => `
            <tr>
              <td class="py-2 px-2.5 font-semibold">${escapeHtml(r.day || "—")}</td>
              <td class="py-2 px-2.5 font-semibold">${escapeHtml(r.night || "—")}</td>
              <td class="py-2 px-2.5">${escapeHtml(r.enemies || "")}</td>
            </tr>
          `
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderTravelSection(travel) {
  const groups = [
    ["weatherSpringDay", "Mild Season — Day Weather"],
    ["weatherSpringNight", "Mild Season — Night Weather"],
    ["weatherWinterDay", "Winter — Day Weather"],
    ["weatherWinterNight", "Winter — Night Weather"],
    ["terrainForestPlains", "Forest / Plains / Hills"],
    ["terrainMountains", "Mountains / High Passes"],
    ["terrainUnderground", "Underground / Caverns"],
    ["terrainTundraSnow", "Tundra / Snow"],
    ["huntingSuccess", "Foraging & Hunt (Success)"],
    ["huntingFailure", "Foraging & Hunt (Complication)"],
    ["discoverySuccess", "Landmarks & Ruins (Success)"],
    ["discoveryFailure", "Landmarks & Ruins (Complication)"],
    ["campingSuccess", "Making Camp (Success)"],
    ["campingFailure", "Making Camp (Complication)"],
    ["explorationSuccess", "Wayfinding (Success)"],
    ["explorationFailure", "Wayfinding (Complication)"],
    ["npcSuccess", "Wayfarers (Friendly)"],
    ["npcFailure", "Wayfarers (Complication)"],
    ["bardSuccess", "Tavern Tales (Triumph)"],
    ["bardFailure", "Tavern Tales (Tough Crowd)"]
  ];

  const populatedGroups = groups
    .map(([key, label]) => {
      const filledRows = (travel[key] || []).filter(
        (r) => hasText(r.condition) || hasText(r.event) || hasText(r.result)
      );
      return filledRows.length > 0 ? { label, rows: filledRows } : null;
    })
    .filter(Boolean);

  return `
    ${renderImageBlock(travel.travelMapUrl, "Overland Route Map")}
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      ${populatedGroups
        .map(
          (g) => `
        <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
          <h4 class="text-xs font-bold uppercase tracking-wider text-amber-300">${escapeHtml(g.label)}</h4>
          <ul class="space-y-1 text-xs text-slate-200">
            ${g.rows
              .map(
                (r) => `
              <li>
                <strong class="text-white">${r.roll}.</strong>
                ${escapeHtml(r.condition || r.event || "")}
                ${hasText(r.check) ? `<span class="text-amber-300">(${escapeHtml(r.check)})</span>` : ""}
                ${hasText(r.result) ? `→ ${escapeHtml(r.result)}` : ""}
              </li>
            `
              )
              .join("")}
          </ul>
        </div>
      `
        )
        .join("")}
    </div>
  `;
}

function renderMiscNotesSection(miscNotesList) {
  return `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      ${miscNotesList
        .map(
          (n) => `
        <div class="reader-card bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-1.5">
          <h4 class="text-xs font-bold uppercase tracking-wider text-amber-300">${escapeHtml(n.chapter)}</h4>
          <div class="text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line">${escapeHtml(n.text)}</div>
        </div>
      `
        )
        .join("")}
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
