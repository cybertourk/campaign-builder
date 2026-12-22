// codex-editor.js
// Unified Inline Edit Mode for ALL Codex Entry categories in RealmForge
// (modeled on AdventureJournal's unified Codex View/Edit modal).
// Every Codex entry opens and edits the same way—its category determines which
// specialized fields it holds and which app features it interacts with
// (Interactive Timeline, Interactive Atlas, Relationship Web, and Chapter Sheets).

import { updateEntity } from "./firebase-manager.js";
import {
  normalizeDatePart,
  renderEventDateFormHtml,
  wireCopyStartDateButtons
} from "./timeline-utils.js";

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

const SOURCE_MAP = {
  pc: { kind: "pc", entityType: "character-sheets", listKey: "characters", nameKey: "characterName", imageKey: "imageUrl" },
  "key-npc": { kind: "key-npc", entityType: "npc", listKey: "keyNpcs", nameKey: "name", imageKey: "imageUrl" },
  "minor-npc": { kind: "minor-npc", entityType: "npc", listKey: "minorNpcs", nameKey: "name", imageKey: "imageUrl" },
  world: { kind: "world", entityType: "campaign-setting", listKey: "worlds", nameKey: "worldName", imageKey: "worldMapUrl" },
  region: { kind: "region", entityType: "campaign-setting", listKey: "regions", nameKey: "name", imageKey: "mapUrl" },
  kingdom: { kind: "kingdom", entityType: "campaign-setting", listKey: "kingdoms", nameKey: "name", imageKey: "kingdomMapUrl" },
  town: { kind: "town", entityType: "campaign-setting", listKey: "towns", nameKey: "name", imageKey: "townMapUrl" },
  district: { kind: "district", entityType: "campaign-setting", listKey: "districts", nameKey: "name", imageKey: "mapUrl" },
  market: { kind: "market", entityType: "campaign-setting", listKey: "markets", nameKey: "marketName", imageKey: "imageUrl" },
  faction: { kind: "faction", entityType: "faction", listKey: "factions", nameKey: "factionName", imageKey: "imageUrl" },
  enemy: { kind: "enemy", entityType: "enemies", listKey: "enemies", nameKey: "name", imageKey: "imageUrl" },
  deity: { kind: "deity", entityType: "deities", listKey: "deities", nameKey: "name", imageKey: "imageUrl" },
  item: { kind: "item", entityType: "item-list", listKey: "items", nameKey: "name", imageKey: "imageUrl" },
  weapon: { kind: "weapon", entityType: "item-list", listKey: "weapons", nameKey: "nameLevel", imageKey: "imageUrl" },
  armor: { kind: "armor", entityType: "item-list", listKey: "armor", nameKey: "nameLevel", imageKey: "imageUrl" },
  spell: { kind: "spell", entityType: "item-list", listKey: "spells", nameKey: "nameLevel", imageKey: "imageUrl" },
  event: { kind: "quest", entityType: "plot-adventures", listKey: "adventures", nameKey: "title", imageKey: "battleMapUrl" }
};

/**
 * Resolves any Codex registry entry back to its live Firestore document and array item.
 */
export function resolveCodexSource(entities = [], entry = null) {
  if (!entry || !entry.id) return null;
  const idStr = String(entry.id);

  if (idStr.startsWith("timeline-")) {
    const tlId = idStr.slice("timeline-".length);
    const doc = entities.find((e) => e.type === "timeline-events");
    const list = Array.isArray(doc?.systemData?.events) ? doc.systemData.events : [];
    const index = list.findIndex((ev) => ev.id === tlId);
    if (!doc || index < 0) return null;
    return {
      kind: "timeline",
      entityType: "timeline-events",
      listKey: "events",
      nameKey: "title",
      imageKey: "imageUrl",
      doc,
      index,
      record: list[index]
    };
  }

  const dashIdx = idStr.lastIndexOf("-");
  if (dashIdx <= 0) return null;
  const prefix = idStr.slice(0, dashIdx);
  const index = parseInt(idStr.slice(dashIdx + 1), 10);
  const spec = SOURCE_MAP[prefix];
  if (!spec || !Number.isInteger(index) || index < 0) return null;

  const doc = entities.find((e) => e.type === spec.entityType);
  const list = Array.isArray(doc?.systemData?.[spec.listKey]) ? doc.systemData[spec.listKey] : [];
  if (!doc || !list[index]) return null;

  return {
    ...spec,
    doc,
    index,
    record: list[index]
  };
}

function esc(str) {
  if (str == null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderInput(fieldKey, label, value, placeholder = "", extraCls = "") {
  return `
    <div class="${extraCls}">
      <label class="block text-[11px] font-semibold text-slate-300 mb-1">${esc(label)}</label>
      <input type="text" id="cx-edit-f-${esc(fieldKey)}" data-cx-field="${esc(fieldKey)}" value="${esc(value || "")}"
        placeholder="${esc(placeholder)}"
        class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
    </div>
  `;
}

function renderArea(fieldKey, label, value, placeholder = "", rows = 3) {
  return `
    <div>
      <label class="block text-xs font-semibold text-slate-300 mb-1">${esc(label)}</label>
      <textarea id="cx-edit-f-${esc(fieldKey)}" data-cx-field="${esc(fieldKey)}" rows="${rows}"
        placeholder="${esc(placeholder)}"
        class="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-amber-500">${esc(value || "")}</textarea>
    </div>
  `;
}

/**
 * Renders the unified Edit Mode form body for any Codex entry.
 * Every text box inside `[data-codex-edit-form]` supports floating Bookmarks,
 * Codex autocomplete, and highlight-to-define automatically.
 */
export function renderCodexInlineEditFormHtml(
  entry,
  source,
  {
    aliases = [],
    customTags = [],
    imageUrl = "",
    chapterId = "",
    chapterLabel = "",
    sectionId = "",
    sectionLabel = "",
    timelineEventId = ""
  } = {}
) {
  const rec = source?.record || {};
  const kind = source?.kind || "generic";
  const currentName = rec[source?.nameKey] || entry.name || "";

  let categoryFieldsHtml = "";

  switch (kind) {
    case "timeline": {
      const chosenColor = rec.color || "";
      categoryFieldsHtml = `
        <div class="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/35 space-y-3">
          ${renderEventDateFormHtml({
            prefix: "cxedit",
            eventCategory: rec.eventCategory || "event",
            startDate: rec.startDate || {},
            endDate: rec.endDate || {},
            compact: true,
            showCategory: true
          })}
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${renderInput("location", "Location / Realm (Optional)", rec.location, "e.g., Waterdeep, The Ashen Reach")}
          ${renderInput("keyFigures", "Key Figures & Factions (Optional)", rec.keyFigures, "e.g., Queen Stira, Obsidian Syndicate")}
        </div>

        <div>
          <label class="block text-[11px] font-semibold text-slate-300 mb-1">Timeline Accent Color</label>
          <div class="flex items-center gap-1.5 flex-wrap" id="cx-edit-color-row" data-chosen-color="${esc(chosenColor)}">
            ${ACCENT_SWATCHES.map((sw) => {
              const active = chosenColor === sw.hex;
              return `
                <button type="button" data-cx-color="${sw.hex}" title="${sw.label}"
                  class="cx-color-swatch w-6 h-6 rounded-full border-2 transition flex items-center justify-center ${
                    active ? "border-white scale-110 ring-2 ring-amber-400/70" : "border-slate-700 hover:border-slate-400"
                  }"
                  style="background:${sw.hex || "linear-gradient(135deg,#f59e0b,#a855f7)"};">
                  ${sw.hex === "" ? `<span class="text-[9px] font-bold text-white drop-shadow">A</span>` : ""}
                </button>
              `;
            }).join("")}
          </div>
        </div>

        ${renderArea(
          "summary",
          rec.eventCategory === "age" ? "Age Overview & Historical Significance" : "Summary / Historical Record",
          rec.summary,
          "What happened, what triggered it, and how did it reshape your world?",
          4
        )}
        ${renderArea("notes", "Notes:", rec.notes, "Secret GM lore, hidden causes, or session hooks...", 3)}
      `;
      break;
    }

    case "quest": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${renderInput("startLocation", "Starting Location", rec.startLocation, "e.g., Oakhaven Tavern")}
          ${renderInput("playerLevel", "Recommended Level / Tier", rec.playerLevel, "e.g., Level 1 (Tier 1)")}
          ${renderInput("experiencePts", "Milestone / XP", rec.experiencePts, "e.g., Milestone • Act 1")}
          ${renderInput("keyNpcs", "Key NPCs Involved", rec.keyNpcs, "Patron, rival, guide...")}
        </div>

        <div class="p-3 rounded-xl bg-slate-900/55 border border-slate-800/90 space-y-2">
          <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <i data-lucide="calendar-clock" class="w-3.5 h-3.5"></i>
            <span>Timeline Dates (Optional — Auto-plots on Interactive Timeline)</span>
          </div>
          ${renderEventDateFormHtml({
            prefix: "cxedit",
            eventCategory: rec.eventCategory || "milestone",
            startDate: rec.startDate || {},
            endDate: rec.endDate || {},
            compact: true,
            showCategory: true
          })}
        </div>

        ${renderArea("plotHook", "Plot Hook & Opening Scene", rec.plotHook, "What draws the party in?", 3)}
        ${renderArea("battlesEnemiesXp", "Encounters, Adversaries & Hazards", rec.battlesEnemiesXp, "Combat encounters or challenges...", 3)}
        ${renderArea("loot", "Rewards, Loot & Clues", rec.loot, "Treasure, allies, clues...", 2)}
        ${renderArea("description", "Scene Walkthrough & GM Notes", rec.description, "Key scenes, branching choices, secrets...", 4)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional quest notes...", 3)}
      `;
      break;
    }

    case "key-npc":
    case "minor-npc": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          ${renderInput("race", "Race / Ancestry", rec.race, "e.g., Elf, Human")}
          ${renderInput("profession", "Role / Profession", rec.profession, "e.g., Guildmaster")}
          ${renderInput("location", "Location / Home", rec.location, "e.g., Port Mire")}
          ${renderInput("alignment", "Alignment / Demeanor", rec.alignment, "e.g., Neutral Good")}
        </div>
        ${renderArea("appearance", "Appearance", rec.appearance, "Visual details, clothing, mannerisms...", 2)}
        ${renderArea("personality", "Personality", rec.personality, "Voice, quirks, attitude...", 2)}
        ${renderArea("motivation", "Motivation & Agenda", rec.motivation, "What do they want most?", 2)}
        ${renderArea("plotHook", "Plot Hook / Secrets", rec.plotHook, "How they connect to the party...", 2)}
        ${kind === "key-npc" ? renderArea("backstory", "Backstory", rec.backstory, "History and past ties...", 3) : ""}
        ${renderArea("notes", "Notes:", rec.notes, "Additional NPC notes...", 3)}
      `;
      break;
    }

    case "pc": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          ${renderInput("classAndLevel", "Class & Level", rec.classAndLevel || rec.dhClass, "e.g., Ranger 3")}
          ${renderInput("race", "Race / Ancestry", rec.race || rec.dhAncestry, "e.g., Halfling")}
          ${renderInput("playerName", "Player Name", rec.playerName, "Player name")}
          ${renderInput("alignment", "Alignment / Background", rec.alignment || rec.background, "e.g., Chaotic Good")}
        </div>
        ${renderArea("equipment", "Equipment & Notable Gear", rec.equipment, "Signature items & gear...", 3)}
        ${renderArea("notes", "Notes:", rec.notes, "GM notes & story arcs for this hero...", 3)}
      `;
      break;
    }

    case "world": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${renderInput("worldType", "World / Plane Type", rec.worldType, "e.g., Material World, Shattered Realm")}
          ${renderInput("timePeriod", "Time Period & Genre", rec.timePeriod, "e.g., High Fantasy, Renaissance")}
          ${renderInput("governmentSystem", "Governance & Politics", rec.governmentSystem, "Empires, city-states, councils...")}
          ${renderInput("languageAndNaming", "Languages & Naming", rec.languageAndNaming, "Common tongues, naming traditions...")}
        </div>
        ${renderArea("terrain", "Terrain & Geography", rec.terrain, "Continents, seas, climate...", 2)}
        ${renderArea("magicSystem", "Magic & Cosmology", rec.magicSystem, "How magic works in this world...", 2)}
        ${renderArea("worldCharacteristics", "World Characteristics", rec.worldCharacteristics, "Defining themes and wonders...", 3)}
        ${renderArea("currentEvents", "Current Global Events", rec.currentEvents, "Wars, omens, upheavals...", 2)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional world notes...", 3)}
      `;
      break;
    }

    case "region": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${renderInput("regionType", "Region / Continent Type", rec.regionType, "e.g., Continent, Mountain Range")}
          ${renderInput("climateTerrain", "Climate & Geography", rec.climateTerrain, "e.g., Alpine tundra, misty pine forests")}
        </div>
        ${renderArea("characteristics", "Characteristics & Wonders", rec.characteristics, "Landmarks, atmosphere, defining traits...", 3)}
        ${renderArea("travelRoutes", "Travel Routes & Borders", rec.travelRoutes, "Roads, passes, sea lanes...", 2)}
        ${renderArea("history", "Regional History", rec.history, "Ancient wars, fallen empires...", 2)}
        ${renderArea("rumors", "Rumors & Hooks", rec.rumors, "Local legends and hooks...", 2)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional region notes...", 3)}
      `;
      break;
    }

    case "kingdom": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${renderInput("realmType", "Realm / Province Type", rec.realmType, "e.g., Kingdom, Republic, Duchy")}
          ${renderInput("government", "Government & Ruler", rec.government, "Monarch, council, senate...")}
        </div>
        ${renderArea("characteristics", "Characteristics & Culture", rec.characteristics, "Identity, banner, customs...", 3)}
        ${renderArea("keyNpcs", "Key Leaders & NPCs", rec.keyNpcs, "Rulers, nobles, rivals...", 2)}
        ${renderArea("history", "History", rec.history, "Founding and major turning points...", 2)}
        ${renderArea("rumors", "Local Rumors", rec.rumors, "Whispers at court or border...", 2)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional realm notes...", 3)}
      `;
      break;
    }

    case "town": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          ${renderInput("settlementType", "Settlement Type", rec.settlementType, "e.g., City, Village, Outpost")}
          ${renderInput("population", "Population", rec.population, "e.g., ~12,000")}
          ${renderInput("localGovernment", "Leadership", rec.localGovernment, "Mayor, Lord, Guild Council")}
        </div>
        ${renderArea("notableLocations", "Notable Locations & Landmarks", rec.notableLocations, "Squares, shrines, walls, taverns...", 3)}
        ${renderArea("keyNpcs", "Key Locals", rec.keyNpcs, "Notable townsfolk & contacts...", 2)}
        ${renderArea("localHistory", "Local History", rec.localHistory, "Origins and past crises...", 2)}
        ${renderArea("rumors", "Tavern Rumors", rec.rumors, "What travelers hear...", 2)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional settlement notes...", 3)}
      `;
      break;
    }

    case "district": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${renderInput("districtType", "District / Landmark Type", rec.districtType, "e.g., Ward, Docks, Dungeon")}
          ${renderInput("factionsPresence", "Controlling Factions", rec.factionsPresence, "Guilds, gangs, watch...")}
        </div>
        ${renderArea("atmosphere", "Atmosphere & Sights", rec.atmosphere, "Sights, smells, architecture...", 3)}
        ${renderArea("keyNpcs", "Key Figures / Guardians", rec.keyNpcs, "Important people here...", 2)}
        ${renderArea("notableSpots", "Notable Spots", rec.notableSpots, "Alleys, plazas, shrines...", 2)}
        ${renderArea("hazardsSecrets", "Hazards & Secrets", rec.hazardsSecrets, "Hidden passages, traps, threats...", 2)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional district notes...", 3)}
      `;
      break;
    }

    case "market": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${renderInput("localeType", "Building / Venue Type", rec.localeType, "e.g., Tavern, Smithy, Street, Temple")}
          ${renderInput("traderName", "Proprietor / Contact", rec.traderName, "Shopkeeper or innkeeper")}
        </div>
        ${renderArea("atmosphere", "Atmosphere & Description", rec.atmosphere, "Interior vibe, patrons, lighting...", 2)}
        ${renderArea("itemsAndPrices", "Wares, Menu & Services", rec.itemsAndPrices, "Notable goods, rooms, prices...", 3)}
        ${renderArea("secretsRumors", "Secrets & Rumors", rec.secretsRumors, "Hidden rooms or overheard hooks...", 2)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional notes...", 3)}
      `;
      break;
    }

    case "faction": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          ${renderInput("leader", "Leader", rec.leader, "Faction head")}
          ${renderInput("location", "HQ / Territory", rec.location, "Base of operations")}
          ${renderInput("alignment", "Alignment / Stance", rec.alignment, "e.g., Lawful Neutral")}
        </div>
        ${renderArea("motivationGoal", "Goal & Motivation", rec.motivationGoal, "Primary agenda...", 2)}
        ${renderArea("description", "Description & Methods", rec.description, "How they operate...", 3)}
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${renderInput("allies", "Allies", rec.allies, "Friendly groups")}
          ${renderInput("enemies", "Enemies", rec.enemies, "Rival groups")}
        </div>
        ${renderArea("keyMembersRoles", "Key Members & Roles", rec.keyMembersRoles, "Notable officers and agents...", 2)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional faction notes...", 3)}
      `;
      break;
    }

    case "enemy": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          ${renderInput("creatureType", "Type / Role", rec.creatureType || rec.adversaryType, "e.g., Undead, Solo")}
          ${renderInput("challenge", "CR / Tier", rec.challenge || rec.tier, "e.g., CR 5, Tier 2")}
          ${renderInput("armorClass", "AC / Difficulty", rec.armorClass || rec.difficulty, "e.g., 16")}
          ${renderInput("hitPoints", "Hit Points", rec.hitPoints, "e.g., 78")}
        </div>
        ${renderArea("traitsDescription", "Traits, Passives & Tactics", rec.traitsDescription, "Special traits and battle tactics...", 3)}
        ${renderArea("actions", "Actions & Attacks", rec.actions, "Signature attacks & abilities...", 3)}
        ${renderArea("droppedLoot", "Loot & Salvage", rec.droppedLoot, "Treasure or trophies...", 2)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional GM combat notes...", 3)}
      `;
      break;
    }

    case "deity": {
      categoryFieldsHtml = `
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          ${renderInput("domain", "Domain / Portfolio", rec.domain, "e.g., Light, Tempest")}
          ${renderInput("alignment", "Alignment", rec.alignment, "e.g., Neutral Good")}
          ${renderInput("titles", "Titles & Epithets", rec.titles, "e.g., The Dawnfather")}
        </div>
        ${renderArea("symbolTenets", "Holy Symbol & Tenets", rec.symbolTenets, "Symbol and core commandments...", 2)}
        ${renderArea("characteristics", "Characteristics & Dogma", rec.characteristics, "Myths, temperament, clergy...", 3)}
        ${renderArea("templeLocations", "Temples & Sacred Sites", rec.templeLocations, "Major shrines and cathedrals...", 2)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional deity notes...", 3)}
      `;
      break;
    }

    case "item":
    case "weapon":
    case "armor":
    case "spell": {
      const statRow =
        kind === "item"
          ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${renderInput("rarity", "Rarity", rec.rarity, "Common, Rare, Legendary...")}${renderInput("pf1ePrice", "Value / Price (Optional)", rec.pf1ePrice, "e.g., 500 gp")}</div>`
          : kind === "weapon"
          ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${renderInput("damage", "Damage", rec.damage, "e.g., 1d8 slashing")}${renderInput("dhRange", "Range / Properties", rec.dhRange || rec.pf1eRange, "Melee, Thrown, Finesse...")}</div>`
          : kind === "armor"
          ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${renderInput("ac", "AC / Armor Score", rec.ac, "e.g., 15 + Dex")}${renderInput("cost", "Cost", rec.cost, "e.g., 400 gp")}</div>`
          : `<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">${renderInput("spellLevel", "Level", rec.spellLevel, "e.g., 3rd Level")}${renderInput("school", "School / Domain", rec.school || rec.dhDomain, "Evocation, Arcana...")}${renderInput("damage", "Damage / Effect", rec.damage, "e.g., 8d6 fire")}</div>`;
      categoryFieldsHtml = `
        ${statRow}
        ${renderArea("description", "Description & Mechanics", rec.description, "Rules, lore, activation...", 4)}
        ${renderArea("notes", "Notes:", rec.notes, "Additional notes...", 3)}
      `;
      break;
    }

    default:
      categoryFieldsHtml = renderArea("notes", "Notes:", rec.notes || "", "Add notes...", 4);
      break;
  }

  return `
    <div class="space-y-4"
      data-codex-edit-form="true"
      data-codex-entry-id="${esc(entry.id)}"
      data-codex-entry-name="${esc(currentName)}"
      data-codex-chapter-id="${esc(chapterId)}"
      data-codex-chapter-label="${esc(chapterLabel)}"
      data-codex-section-id="${esc(sectionId)}"
      data-codex-section-label="${esc(sectionLabel)}"
      data-codex-timeline-id="${esc(timelineEventId)}">
      <div class="p-3 rounded-xl bg-slate-950/65 border border-slate-800 space-y-3">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-amber-200 mb-1">
              Name (Auto-Link Trigger) *
            </label>
            <input type="text" id="cx-edit-name" value="${esc(currentName)}"
              class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-sm font-bold text-white focus:outline-none focus:border-amber-500" />
          </div>
          <div>
            <label class="block text-[11px] font-semibold text-slate-300 mb-1">
              Aliases / Nicknames (Comma-Separated)
            </label>
            <input type="text" id="cx-edit-aliases" data-no-codex="true" value="${esc((aliases || []).join(", "))}"
              placeholder="e.g., First Era, The Golden Age"
              class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-[11px] font-semibold text-slate-300 mb-1">
              Custom Tags (Comma-Separated)
            </label>
            <input type="text" id="cx-edit-tags" data-no-codex="true" value="${esc((customTags || []).join(", "))}"
              placeholder="e.g., Royalty, Ancient, Key Plot"
              class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
          </div>
          <div>
            <label class="block text-[11px] font-semibold text-slate-300 mb-1">
              Portrait / Artwork Image URL
            </label>
            <input type="url" id="cx-edit-image" data-no-codex="true" value="${esc(imageUrl || "")}"
              placeholder="https://..."
              class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
          </div>
        </div>
      </div>

      ${categoryFieldsHtml}

      <div id="cx-edit-error" class="hidden p-2.5 rounded-lg bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200"></div>
    </div>
  `;
}

/**
 * Wires interactive helpers (Same as Start button, Accent Color swatches) inside Edit Mode.
 */
export function wireCodexInlineEditForm(modalEl) {
  if (!modalEl) return;
  wireCopyStartDateButtons(modalEl);

  const colorRow = modalEl.querySelector("#cx-edit-color-row");
  if (colorRow) {
    colorRow.querySelectorAll(".cx-color-swatch").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = btn.getAttribute("data-cx-color") || "";
        colorRow.setAttribute("data-chosen-color", chosen);
        colorRow.querySelectorAll(".cx-color-swatch").forEach((b) => {
          const isMe = (b.getAttribute("data-cx-color") || "") === chosen;
          b.classList.toggle("border-white", isMe);
          b.classList.toggle("scale-110", isMe);
          b.classList.toggle("ring-2", isMe);
          b.classList.toggle("ring-amber-400/70", isMe);
          b.classList.toggle("border-slate-700", !isMe);
        });
      });
    });
  }
}

/**
 * Saves inline Edit Mode changes back to the entry's Firestore chapter document + Codex metadata.
 */
export async function saveCodexInlineEditForm(
  state,
  entry,
  modalEl,
  { saveAliasesFn, saveTagsFn, saveImageFn } = {}
) {
  const source = resolveCodexSource(state.entities, entry);
  if (!source || !source.doc?.id) {
    throw new Error("Could not locate underlying campaign record for this Codex entry.");
  }

  const nextName = modalEl.querySelector("#cx-edit-name")?.value.trim() || "";
  if (!nextName) {
    throw new Error("Please enter a Name for this Codex entry.");
  }

  const aliasesRaw = modalEl.querySelector("#cx-edit-aliases")?.value.trim() || "";
  const tagsRaw = modalEl.querySelector("#cx-edit-tags")?.value.trim() || "";
  const imageRaw = modalEl.querySelector("#cx-edit-image")?.value.trim() || "";

  const nextSys = JSON.parse(JSON.stringify(source.doc.systemData || {}));
  const targetRecord = nextSys[source.listKey]?.[source.index];
  if (!targetRecord) {
    throw new Error("Target Codex record no longer exists.");
  }

  // 1. Update name & image on underlying record
  targetRecord[source.nameKey] = nextName;
  if (source.imageKey) {
    targetRecord[source.imageKey] = imageRaw;
  }

  // Keep primary world legacy mirror in sync if editing world #0
  if (source.kind === "world" && source.index === 0) {
    nextSys.worldName = nextName;
    if (imageRaw) nextSys.worldMapUrl = imageRaw;
  }

  // 2. Collect all [data-cx-field] values directly onto the record
  modalEl.querySelectorAll("[data-cx-field]").forEach((el) => {
    const key = el.getAttribute("data-cx-field");
    if (key) targetRecord[key] = el.value;
  });

  // 3. Collect Timeline Date & Category fields (for Timeline Events/Ages and Quests)
  if (source.kind === "timeline" || source.kind === "quest") {
    const catSel = modalEl.querySelector("#cxedit-event-category");
    if (catSel) targetRecord.eventCategory = catSel.value || (source.kind === "quest" ? "milestone" : "event");

    if (modalEl.querySelector("#cxedit-start-year")) {
      const sDate = normalizeDatePart({
        month: modalEl.querySelector("#cxedit-start-month")?.value || "",
        day: modalEl.querySelector("#cxedit-start-day")?.value || "",
        year: modalEl.querySelector("#cxedit-start-year")?.value || ""
      });
      let eDate = normalizeDatePart({
        month: modalEl.querySelector("#cxedit-end-month")?.value || "",
        day: modalEl.querySelector("#cxedit-end-day")?.value || "",
        year: modalEl.querySelector("#cxedit-end-year")?.value || ""
      });
      if (sDate.year && !eDate.year && !eDate.month && !eDate.day) {
        eDate = { ...sDate };
      }
      targetRecord.startDate = sDate;
      targetRecord.endDate = eDate;
    }

    const colorRow = modalEl.querySelector("#cx-edit-color-row");
    if (colorRow && source.kind === "timeline") {
      targetRecord.color = colorRow.getAttribute("data-chosen-color") || "";
    }
  }

  await updateEntity(source.doc.id, { systemData: nextSys });

  if (typeof saveAliasesFn === "function") {
    await saveAliasesFn(state, nextName, aliasesRaw);
  }
  if (typeof saveTagsFn === "function") {
    await saveTagsFn(state, nextName, tagsRaw);
  }
  if (typeof saveImageFn === "function") {
    await saveImageFn(state, { ...entry, name: nextName }, imageRaw);
  }

  return { updatedName: nextName, codexId: entry.id };
}

/**
 * Deletes an entry cleanly from its underlying Firestore list.
 */
export async function deleteCodexSourceRecord(state, entry) {
  const source = resolveCodexSource(state.entities, entry);
  if (!source || !source.doc?.id) return false;
  const nextSys = JSON.parse(JSON.stringify(source.doc.systemData || {}));
  if (!Array.isArray(nextSys[source.listKey])) return false;
  nextSys[source.listKey].splice(source.index, 1);
  await updateEntity(source.doc.id, { systemData: nextSys });
  return true;
}
