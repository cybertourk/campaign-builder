// codex-editor.js
// Unified 1:1 Category-Specific Codex Form Engine for RealmForge.
// Used identically in BOTH "Define New Codex Entry" AND inline "Edit Entry" mode so every
// Codex category exposes its COMPLETE 1:1 RealmForge chapter field list (ruleset-aware for
// D&D 5e, Pathfinder 1e, Daggerheart, and Core) plus rich Event & Age chronicle fields.

import { updateEntity } from "./firebase-manager.js";
import { isDaggerheart, isPf1e, isDnd5e } from "./system-rulesets.js";
import {
  normalizeDatePart,
  renderEventDateFormHtml,
  wireCopyStartDateButtons
} from "./timeline-utils.js";

export const TIMELINE_ACCENT_SWATCHES = [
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
  event: { kind: "quest", entityType: "plot-adventures", listKey: "adventures", nameKey: "title", imageKey: "battleMapUrl" },
  note: { kind: "note", entityType: "campaign-notes", listKey: "notes", nameKey: "title", imageKey: "" }
};

export function categoryIdToEditorKind(catId) {
  if (catId === "event") return "timeline";
  return SOURCE_MAP[catId]?.kind || "generic";
}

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

  if (idStr.startsWith("note-")) {
    const noteId = idStr.slice("note-".length);
    const doc = entities.find((e) => e.type === "campaign-notes");
    const list = Array.isArray(doc?.systemData?.notes) ? doc.systemData.notes : [];
    const index = list.findIndex((n) => n.id === noteId);
    if (!doc || index < 0) return null;
    return {
      kind: "note",
      entityType: "campaign-notes",
      listKey: "notes",
      nameKey: "title",
      imageKey: "",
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

function renderInput(fieldKey, label, value, placeholder = "", extraCls = "", prefix = "cxedit") {
  return `
    <div class="${extraCls}">
      <label class="block text-[11px] font-semibold text-slate-300 mb-1">${esc(label)}</label>
      <input type="text" id="${esc(prefix)}-f-${esc(fieldKey)}" data-cx-field="${esc(fieldKey)}" value="${esc(value || "")}"
        placeholder="${esc(placeholder)}"
        class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
    </div>
  `;
}

function renderStatInput(fieldKey, abbr, fullLabel, value, placeholder = "10 (+0)", prefix = "cxedit") {
  return `
    <div class="text-center min-w-0">
      <label title="${esc(fullLabel)}" class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">${esc(abbr)}</label>
      <input type="text" id="${esc(prefix)}-f-${esc(fieldKey)}" data-cx-field="${esc(fieldKey)}" data-no-codex="true"
        value="${esc(value || "")}" placeholder="${esc(placeholder)}"
        class="w-full px-1.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-center text-white focus:outline-none focus:border-amber-500" />
    </div>
  `;
}

function renderArea(fieldKey, label, value, placeholder = "", rows = 3, prefix = "cxedit") {
  return `
    <div>
      <label class="block text-xs font-semibold text-slate-300 mb-1">${esc(label)}</label>
      <textarea id="${esc(prefix)}-f-${esc(fieldKey)}" data-cx-field="${esc(fieldKey)}" rows="${rows}"
        placeholder="${esc(placeholder)}"
        class="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs sm:text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-amber-500">${esc(value || "")}</textarea>
    </div>
  `;
}

function renderSectionBox(title, icon, innerHtml, { collapsible = false, open = true, accentClass = "text-amber-300" } = {}) {
  if (collapsible) {
    return `
      <details class="p-3.5 rounded-xl bg-slate-950/55 border border-slate-800/90" ${open ? "open" : ""}>
        <summary class="cursor-pointer text-xs font-bold uppercase tracking-wider ${accentClass} flex items-center justify-between gap-2 select-none">
          <span class="inline-flex items-center gap-1.5">
            <i data-lucide="${icon}" class="w-3.5 h-3.5"></i>
            <span>${esc(title)}</span>
          </span>
          <span class="text-[10px] text-slate-400 font-normal">Toggle</span>
        </summary>
        <div class="mt-3 space-y-3">${innerHtml}</div>
      </details>
    `;
  }
  return `
    <div class="p-3.5 rounded-xl bg-slate-950/55 border border-slate-800/90 space-y-3">
      <div class="text-xs font-bold uppercase tracking-wider ${accentClass} flex items-center gap-1.5 border-b border-slate-800/80 pb-1.5">
        <i data-lucide="${icon}" class="w-3.5 h-3.5"></i>
        <span>${esc(title)}</span>
      </div>
      ${innerHtml}
    </div>
  `;
}

/**
 * Renders the COMPLETE 1:1 category-specific field list for any Codex category.
 * Shared identically by Create New Codex Entry AND Inline Codex Edit Mode.
 */
export function renderCategoryFieldsHtml(kind, rec = {}, { state = null, prefix = "cxedit" } = {}) {
  const dhMode = state ? isDaggerheart(state) : false;
  const pf1eMode = state ? isPf1e(state) : false;
  const dndMode = state ? isDnd5e(state) : false;

  const inp = (k, lbl, val, ph = "", cls = "") => renderInput(k, lbl, val, ph, cls, prefix);
  const area = (k, lbl, val, ph = "", rows = 3) => renderArea(k, lbl, val, ph, rows, prefix);
  const stat = (k, ab, full, val, ph = "10 (+0)") => renderStatInput(k, ab, full, val, ph, prefix);

  switch (kind) {
    case "timeline": {
      const chosenColor = rec.color || "";
      const isAge = rec.eventCategory === "age";
      return `
        <div class="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/35 space-y-3">
          ${renderEventDateFormHtml({
            prefix,
            eventCategory: rec.eventCategory || "event",
            startDate: rec.startDate || {},
            endDate: rec.endDate || {},
            compact: true,
            showCategory: true
          })}
        </div>

        ${renderSectionBox(
          isAge ? "Age Context & Key Players" : "Event Context & Key Players",
          isAge ? "hourglass" : "calendar-clock",
          `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              ${inp("location", "Location / Realm", rec.location, "e.g., Waterdeep, The Ashen Reach")}
              ${inp("keyFigures", "Key Figures Involved", rec.keyFigures, "e.g., Queen Stira, Archmage Vael")}
              ${inp("factionsInvolved", "Factions / Organizations", rec.factionsInvolved, "e.g., Obsidian Syndicate, Iron Crown")}
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-slate-300 mb-1">Timeline Accent Color</label>
              <div class="flex items-center gap-1.5 flex-wrap" id="${esc(prefix)}-color-row" data-chosen-color="${esc(chosenColor)}">
                ${TIMELINE_ACCENT_SWATCHES.map((sw) => {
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
          `
        )}

        ${renderSectionBox(
          isAge ? "Chronicle of the Age" : "Chronicle & Record",
          "scroll-text",
          `
            ${area("causes", isAge ? "Dawn & Catalysts (How This Age Began)" : "Causes & Inciting Triggers", rec.causes, "What sparked this turning point or ushered in this Age?", 2)}
            ${area("summary", isAge ? "Age Overview & Defining Themes" : "Summary / Historical Record", rec.summary, "What happened, what defined this era, and what do people remember?", 4)}
            ${area("outcomes", isAge ? "End of the Age & Lasting Legacy" : "Outcomes, Legacy & Consequences", rec.outcomes, "How did this reshape borders, faiths, factions, or the modern world?", 3)}
            ${area("secrets", "Hidden Truths & GM Secrets", rec.secrets, "What really happened behind the scenes that history forgot?", 2)}
            ${area("notes", "Notes:", rec.notes, "Additional GM notes, session hooks, or reminders...", 3)}
          `
        )}
      `;
    }

    case "quest": {
      return `
        ${renderSectionBox(
          "Quest Metadata",
          "compass",
          `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${inp("startLocation", "Starting Location", rec.startLocation, "e.g., Oakhaven Tavern")}
              ${inp("playerLevel", "Recommended Level / Tier", rec.playerLevel, "e.g., Level 1 (Tier 1)")}
              ${inp("experiencePts", "Milestone / XP", rec.experiencePts, "e.g., Milestone • Act 1")}
              ${inp("keyNpcs", "Key NPCs Involved", rec.keyNpcs, "Patron, rival, guide...")}
            </div>
          `
        )}
        ${renderSectionBox(
          "Timeline Dates (Optional — Auto-plots on Interactive Timeline)",
          "calendar-clock",
          renderEventDateFormHtml({
            prefix,
            eventCategory: rec.eventCategory || "milestone",
            startDate: rec.startDate || {},
            endDate: rec.endDate || {},
            compact: true,
            showCategory: true
          }),
          { collapsible: true, open: Boolean(rec.startDate?.year || rec.endDate?.year) }
        )}
        ${renderSectionBox(
          "Quest Walkthrough & Encounters",
          "swords",
          `
            ${area("plotHook", "Plot Hook & Opening Scene", rec.plotHook, "What draws the party in?", 3)}
            ${area("battlesEnemiesXp", "Encounters, Adversaries & Hazards", rec.battlesEnemiesXp, "Combat encounters, skill challenges, hazards...", 3)}
            ${area("loot", "Rewards, Loot & Clues", rec.loot, "Treasure, magic items, allies, clues...", 2)}
            ${area("description", "Scene Walkthrough & GM Notes", rec.description, "Key locations, NPC prompts, branching choices, secrets...", 4)}
            ${area("notes", "Notes:", rec.notes, "Additional quest notes...", 3)}
          `
        )}
      `;
    }

    case "key-npc":
    case "minor-npc": {
      const statsBlock = dhMode
        ? `
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            ${stat("dhDifficulty", "Difficulty", "Difficulty", rec.dhDifficulty, "12")}
            ${stat("dhThresholdMajor", "Major", "Major Threshold", rec.dhThresholdMajor, "6")}
            ${stat("dhThresholdSevere", "Severe", "Severe Threshold", rec.dhThresholdSevere, "12")}
            ${stat("dhHp", "HP", "Hit Points", rec.dhHp, "5")}
            ${stat("dhStress", "Stress", "Stress", rec.dhStress, "3")}
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            ${inp("age", "Age", rec.age, "e.g., 42")}
            ${inp("gender", "Gender / Pronouns", rec.gender, "e.g., She/Her")}
            ${inp("dhCommunity", "Community", rec.dhCommunity, "e.g., Highborne")}
            ${inp("dhAncestry", "Ancestry", rec.dhAncestry || rec.race, "e.g., Elf, Galapa")}
          </div>
        `
        : `
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
            ${stat("strength", "STR", "Strength", rec.strength)}
            ${stat("dexterity", "DEX", "Dexterity", rec.dexterity)}
            ${stat("constitution", "CON", "Constitution", rec.constitution)}
            ${stat("intelligence", "INT", "Intelligence", rec.intelligence)}
            ${stat("wisdom", "WIS", "Wisdom", rec.wisdom)}
            ${stat("charisma", "CHA", "Charisma", rec.charisma)}
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            ${inp("age", "Age", rec.age, "e.g., 42")}
            ${inp("gender", "Gender / Pronouns", rec.gender, "e.g., She/Her")}
            ${inp("race", "Race / Ancestry", rec.race, "e.g., Elf, Human")}
            ${inp("alignment", "Alignment", rec.alignment, "e.g., Neutral Good")}
          </div>
        `;

      return `
        ${renderSectionBox(
          "Stats & Identity",
          "user",
          `
            ${statsBlock}
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              ${inp("profession", "Profession / Role", rec.profession, "e.g., Guildmaster, Blacksmith")}
              ${inp("location", "Location / Home", rec.location, "e.g., Port Mire")}
              ${dhMode ? inp("dhExperiences", "Experiences & Tactics", rec.dhExperiences, "e.g., Court Intrigue +3") : inp("languages", "Languages", rec.languages, "e.g., Common, Elvish")}
            </div>
            ${inp("equipmentItems", "Equipment & Notable Items", rec.equipmentItems, "Signature weapon, signet ring, ledger...")}
          `
        )}
        ${renderSectionBox(
          "Roleplay, Story & Notes",
          "book-open",
          `
            ${area("appearance", "Appearance", rec.appearance, "Visual details, scars, attire, first impression...", 2)}
            ${area("personality", "Personality & Voice", rec.personality, "Mannerisms, quirks, voice cue...", 2)}
            ${area("motivation", "Motivation & Agenda", rec.motivation, "What do they want most?", 2)}
            ${area("plotHook", "Plot Hook / Secrets", rec.plotHook, "How they draw the heroes into the story...", 2)}
            ${kind === "key-npc" ? area("backstory", "Backstory", rec.backstory, "History, past alliances, turning points...", 3) : ""}
            ${area("notes", "Notes:", rec.notes, "Additional NPC notes...", 3)}
          `
        )}
      `;
    }

    case "pc": {
      if (dhMode) {
        return `
          ${renderSectionBox(
            "Daggerheart Hero Identity",
            "user-check",
            `
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                ${inp("dhLevel", "Level", rec.dhLevel, "1")}
                ${inp("dhClass", "Class", rec.dhClass, "e.g., Guardian")}
                ${inp("dhSubclass", "Subclass", rec.dhSubclass, "e.g., Stalwart")}
                ${inp("dhPronouns", "Pronouns", rec.dhPronouns, "e.g., They/Them")}
                ${inp("dhCommunity", "Community", rec.dhCommunity, "e.g., Wildborne")}
                ${inp("dhAncestry", "Ancestry", rec.dhAncestry, "e.g., Ribbet")}
                ${inp("dhMulticlass", "Multiclass (Optional)", rec.dhMulticlass, "")}
                ${inp("playerName", "Player Name", rec.playerName, "Player")}
              </div>
              <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
                ${stat("dhEvasion", "Evasion", "Evasion", rec.dhEvasion, "10")}
                ${stat("dhArmorScore", "Armor", "Armor Score", rec.dhArmorScore, "0")}
                ${stat("dhProficiency", "Prof.", "Proficiency", rec.dhProficiency, "1")}
                ${stat("dhThresholdMajor", "Major", "Major Threshold", rec.dhThresholdMajor, "5")}
                ${stat("dhThresholdSevere", "Severe", "Severe Threshold", rec.dhThresholdSevere, "10")}
                ${stat("dhHpTotal", "Max HP", "Hit Points", rec.dhHpTotal, "6")}
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                ${inp("dhStressTotal", "Max Stress", rec.dhStressTotal, "6")}
                ${inp("dhGoldHandfuls", "Gold Handfuls", rec.dhGoldHandfuls, "0")}
                ${inp("dhGoldBags", "Gold Bags", rec.dhGoldBags, "0")}
                ${inp("dhGoldChests", "Gold Chests", rec.dhGoldChests, "0")}
              </div>
            `
          )}
          ${renderSectionBox(
            "Features, Connections & Gear",
            "sparkles",
            `
              ${area("dhClassHopeFeature", "Class & Hope Features", rec.dhClassHopeFeature, "", 3)}
              ${area("dhHeritageFeatures", "Community & Ancestry Features", rec.dhHeritageFeatures, "", 2)}
              ${area("dhConnectionsNotes", "Party Connections & Session Zero", rec.dhConnectionsNotes, "", 3)}
              ${area("equipment", "Inventory & Class Items", rec.equipment, "", 3)}
              ${area("notes", "Notes:", rec.notes, "GM hero notes...", 3)}
            `
          )}
        `;
      }

      const combatGrid = pf1eMode
        ? `
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            ${inp("classAndLevel", "Class & Level", rec.classAndLevel, "e.g., Fighter 5")}
            ${inp("pf1eArchetype", "Archetype", rec.pf1eArchetype, "Optional")}
            ${inp("race", "Race", rec.race, "e.g., Dwarf")}
            ${inp("pf1eSize", "Size", rec.pf1eSize, "Medium")}
            ${inp("alignment", "Alignment", rec.alignment, "e.g., LG")}
            ${inp("pf1eDeity", "Deity", rec.pf1eDeity, "")}
            ${inp("playerName", "Player Name", rec.playerName, "")}
            ${inp("experiencePoints", "XP", rec.experiencePoints, "")}
          </div>
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
            ${stat("strength", "STR", "Strength", rec.strength)}
            ${stat("dexterity", "DEX", "Dexterity", rec.dexterity)}
            ${stat("constitution", "CON", "Constitution", rec.constitution)}
            ${stat("intelligence", "INT", "Intelligence", rec.intelligence)}
            ${stat("wisdom", "WIS", "Wisdom", rec.wisdom)}
            ${stat("charisma", "CHA", "Charisma", rec.charisma)}
          </div>
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
            ${stat("armorClass", "AC", "Armor Class", rec.armorClass, "10")}
            ${stat("pf1eTouchAc", "Touch", "Touch AC", rec.pf1eTouchAc, "10")}
            ${stat("pf1eFlatFootedAc", "Flat-Ft", "Flat-Footed AC", rec.pf1eFlatFootedAc, "10")}
            ${stat("hpMax", "Max HP", "Max HP", rec.hpMax, "")}
            ${stat("initiative", "Init", "Initiative", rec.initiative, "+0")}
            ${stat("speed", "Speed", "Speed", rec.speed, "30 ft.")}
          </div>
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
            ${stat("pf1eBab", "BAB", "Base Attack Bonus", rec.pf1eBab, "+0")}
            ${stat("pf1eCmb", "CMB", "Combat Maneuver Bonus", rec.pf1eCmb, "+0")}
            ${stat("pf1eCmd", "CMD", "Combat Maneuver Defense", rec.pf1eCmd, "10")}
            ${stat("pf1eFort", "Fort", "Fortitude Save", rec.pf1eFort, "+0")}
            ${stat("pf1eRef", "Ref", "Reflex Save", rec.pf1eRef, "+0")}
            ${stat("pf1eWill", "Will", "Will Save", rec.pf1eWill, "+0")}
          </div>
        `
        : `
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            ${inp("classAndLevel", "Class & Level", rec.classAndLevel, "e.g., Paladin 4")}
            ${inp("race", "Race / Ancestry", rec.race, "e.g., Half-Elf")}
            ${inp("background", "Background", rec.background, "e.g., Noble")}
            ${inp("alignment", "Alignment", rec.alignment, "e.g., Neutral Good")}
            ${inp("playerName", "Player Name", rec.playerName, "")}
            ${inp("experiencePoints", "XP", rec.experiencePoints, "")}
            ${inp("proficiencyBonus", "Proficiency Bonus", rec.proficiencyBonus, "+2")}
            ${inp("passiveWisdom", "Passive Perception", rec.passiveWisdom, "12")}
          </div>
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
            ${stat("strength", "STR", "Strength", rec.strength)}
            ${stat("dexterity", "DEX", "Dexterity", rec.dexterity)}
            ${stat("constitution", "CON", "Constitution", rec.constitution)}
            ${stat("intelligence", "INT", "Intelligence", rec.intelligence)}
            ${stat("wisdom", "WIS", "Wisdom", rec.wisdom)}
            ${stat("charisma", "CHA", "Charisma", rec.charisma)}
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
            ${stat("armorClass", "AC", "Armor Class", rec.armorClass, "10")}
            ${stat("hpCurrent", "Curr HP", "Current HP", rec.hpCurrent, "")}
            ${stat("hpMax", "Max HP", "Max HP", rec.hpMax, "")}
            ${stat("initiative", "Init", "Initiative", rec.initiative, "+0")}
            ${stat("speed", "Speed", "Speed", rec.speed, "30 ft.")}
          </div>
        `;

      return `
        ${renderSectionBox("Hero Stats & Identity", "user-check", combatGrid)}
        ${renderSectionBox(
          "Features, Gear & Story",
          "book-open",
          `
            ${area("classFeatures", "Class Features & Abilities", rec.classFeatures, "", 3)}
            ${pf1eMode ? area("feats", "Feats", rec.feats, "", 2) : ""}
            ${area("racialTraits", "Racial Traits & Feats", rec.racialTraits, "", 2)}
            ${area("languagesProficiencies", "Languages & Proficiencies", rec.languagesProficiencies, "", 2)}
            ${area("equipment", "Equipment & Treasure", rec.equipment, "", 3)}
            ${area("spellNotes", "Spellcasting & Spells", rec.spellNotes, "", 2)}
            ${area("personalityTraits", "Personality Traits", rec.personalityTraits, "", 2)}
            ${!pf1eMode ? area("ideals", "Ideals", rec.ideals, "", 2) : ""}
            ${area("bonds", "Bonds & Allies", rec.bonds, "", 2)}
            ${!pf1eMode ? area("flaws", "Flaws", rec.flaws, "", 2) : ""}
            ${area("notes", "Notes:", rec.notes, "GM notes & arcs for this hero...", 3)}
          `
        )}
      `;
    }

    case "world": {
      return `
        ${renderSectionBox(
          "Core World Identity & Culture",
          "globe",
          `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${inp("worldType", "World / Plane Type", rec.worldType, "Planet / Material World")}
              ${inp("timePeriod", "Time Period & Genre", rec.timePeriod, "e.g., High Fantasy, Renaissance")}
              ${inp("governmentSystem", "Governance & Politics", rec.governmentSystem, "Empires, city-states, councils...")}
              ${inp("languageAndNaming", "Languages & Naming", rec.languageAndNaming, "Common tongues, naming traditions...")}
            </div>
            ${area("terrain", "Terrain & Geography", rec.terrain, "Continents, oceans, climates...", 2)}
            ${area("generalCulture", "General Culture & Traditions", rec.generalCulture, "Customs, festivals, values...", 2)}
            ${area("worldCharacteristics", "World Characteristics & Defining Themes", rec.worldCharacteristics, "What makes this world unforgettable?", 3)}
            ${area("currentEvents", "Current Global Events", rec.currentEvents, "Wars, omens, upheavals...", 2)}
          `
        )}
        ${renderSectionBox(
          "Nature, Climate & Ecology",
          "trees",
          `
            ${area("environmentalBuffs", "Environmental Phenomena & Cosmic Cycles", rec.environmentalBuffs, "Moons, planar alignments, weather buffs...", 2)}
            ${area("naturalDisasters", "Natural Disasters & Cataclysms", rec.naturalDisasters, "Storm seasons, volcanic arcs, blights...", 2)}
            ${area("animalLife", "Fauna & Wildlife", rec.animalLife, "Signature beasts and monsters...", 2)}
            ${area("plantLife", "Flora & Plant Life", rec.plantLife, "Rare herbs, ancient forests...", 2)}
            ${area("diseasesIllnesses", "Diseases, Plagues & Curses", rec.diseasesIllnesses, "Known maladies or planar afflictions...", 2)}
          `,
          { collapsible: true, open: Boolean(rec.environmentalBuffs || rec.naturalDisasters || rec.animalLife || rec.plantLife || rec.diseasesIllnesses) }
        )}
        ${renderSectionBox(
          "Magic, Technology, Peoples & Economy",
          "sparkles",
          `
            ${area("magicSystem", "Magic System & Arcana", rec.magicSystem, "Source of magic, rarity, rules...", 2)}
            ${area("technologicalLevel", "Technological Level", rec.technologicalLevel, "Medieval, clockwork, gunpowder...", 2)}
            ${area("races", "Peoples & Ancestries", rec.races, "Major lineages and ancestries...", 2)}
            ${area("currencyEconomy", "Currency & Economy", rec.currencyEconomy, "Coinage, banks, wealth...", 2)}
            ${area("importsExports", "Major Trade Goods & Resources", rec.importsExports, "Key exports, scarce resources...", 2)}
            ${area("socialStatus", "Social Hierarchy & Society", rec.socialStatus, "Nobility, guilds, caste systems...", 2)}
          `,
          { collapsible: true, open: Boolean(rec.magicSystem || rec.technologicalLevel || rec.races || rec.currencyEconomy || rec.socialStatus) }
        )}
        ${renderSectionBox("Notes:", "sticky-note", area("notes", "Notes:", rec.notes, "Additional world lore & GM notes...", 3))}
      `;
    }

    case "region": {
      return `
        ${renderSectionBox(
          "Region / Continent Details",
          "mountain",
          `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${inp("regionType", "Region / Continent Type", rec.regionType, "e.g., Continent, Mountain Range, Archipelago")}
              ${inp("climateTerrain", "Climate & Geography", rec.climateTerrain, "e.g., Alpine tundra, misty pine forests")}
            </div>
            ${area("characteristics", "Characteristics & Wonders", rec.characteristics, "Landmarks, atmosphere, defining traits...", 3)}
            ${area("floraFauna", "Flora & Fauna", rec.floraFauna, "Native creatures, resources, vegetation...", 2)}
            ${area("naturalHazards", "Natural Hazards & Dangers", rec.naturalHazards, "Storms, blizzards, treacherous terrain...", 2)}
            ${area("magicPhenomena", "Magic & Leylines", rec.magicPhenomena, "Planar rifts, wild magic zones, shrines...", 2)}
            ${area("travelRoutes", "Travel Routes & Borders", rec.travelRoutes, "Roads, passes, rivers, sea lanes...", 2)}
            ${area("history", "Regional History", rec.history, "Ancient wars, fallen empires...", 2)}
            ${area("rumors", "Rumors & Hooks", rec.rumors, "Local legends and adventure hooks...", 2)}
            ${area("notes", "Notes:", rec.notes, "Additional region notes...", 3)}
          `
        )}
      `;
    }

    case "kingdom": {
      return `
        ${renderSectionBox(
          "Realm / Kingdom Details",
          "castle",
          `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${inp("realmType", "Realm / Province Type", rec.realmType, "e.g., Kingdom, Empire, Republic, Duchy")}
              ${inp("government", "Government & Ruler", rec.government, "Monarch, council, senate...")}
            </div>
            ${area("characteristics", "Characteristics & Culture", rec.characteristics, "Identity, banner, customs...", 3)}
            ${area("keyNpcs", "Key Leaders & NPCs", rec.keyNpcs, "Rulers, nobles, rivals...", 2)}
            ${area("laws", "Laws, Military & Enforcement", rec.laws, "Decrees, taxes, standing armies...", 2)}
            ${area("socialEconomic", "Economy & Social Structure", rec.socialEconomic, "Trade guilds, wealth, class structure...", 2)}
            ${area("racesLanguages", "Peoples & Languages", rec.racesLanguages, "Demographics and common tongues...", 2)}
            ${area("history", "History", rec.history, "Founding and major turning points...", 2)}
            ${area("rumors", "Local Rumors", rec.rumors, "Whispers at court or border...", 2)}
            ${area("notes", "Notes:", rec.notes, "Additional realm notes...", 3)}
          `
        )}
      `;
    }

    case "town": {
      return `
        ${renderSectionBox(
          "Settlement Details",
          "building-2",
          `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              ${inp("settlementType", "Settlement Type", rec.settlementType, "e.g., City, Town, Village, Port")}
              ${inp("population", "Population", rec.population, "e.g., ~12,000")}
              ${inp("localGovernment", "Local Leadership", rec.localGovernment, "Mayor, Lord, Guild Council")}
            </div>
            ${area("notableLocations", "Notable Locations & Landmarks", rec.notableLocations, "Squares, shrines, walls, taverns...", 3)}
            ${area("keyNpcs", "Key Locals", rec.keyNpcs, "Notable townsfolk & contacts...", 2)}
            ${area("laws", "Laws & City Watch", rec.laws, "Local rules, guards, curfews...", 2)}
            ${area("socialEconomic", "Economy & Trade", rec.socialEconomic, "Markets, industries, prosperity...", 2)}
            ${area("racesLanguages", "Demographics & Languages", rec.racesLanguages, "Peoples and dialects spoken...", 2)}
            ${area("localHistory", "Local History", rec.localHistory, "Origins and past crises...", 2)}
            ${area("rumors", "Tavern Rumors", rec.rumors, "What travelers hear...", 2)}
            ${area("notes", "Notes:", rec.notes, "Additional settlement notes...", 3)}
          `
        )}
      `;
    }

    case "district": {
      return `
        ${renderSectionBox(
          "District / Landmark Details",
          "signpost",
          `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${inp("districtType", "District / Landmark Type", rec.districtType, "e.g., Ward, Docks, Dungeon, Ruins")}
              ${inp("factionsPresence", "Controlling Factions", rec.factionsPresence, "Guilds, gangs, watch...")}
            </div>
            ${area("atmosphere", "Atmosphere & Sights", rec.atmosphere, "Sights, smells, architecture...", 3)}
            ${area("keyNpcs", "Key Figures / Guardians", rec.keyNpcs, "Important people or monsters here...", 2)}
            ${area("notableSpots", "Notable Spots", rec.notableSpots, "Alleys, plazas, shrines, chambers...", 2)}
            ${area("hazardsSecrets", "Hazards & Secrets", rec.hazardsSecrets, "Hidden passages, traps, threats...", 2)}
            ${area("history", "History", rec.history, "How this place came to be...", 2)}
            ${area("rumors", "Rumors & Hooks", rec.rumors, "Local whispers and hooks...", 2)}
            ${area("notes", "Notes:", rec.notes, "Additional district notes...", 3)}
          `
        )}
      `;
    }

    case "market": {
      return `
        ${renderSectionBox(
          "Street / Establishment Details",
          "store",
          `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              ${inp("localeType", "Venue / Building Type", rec.localeType, "e.g., Tavern, Smithy, Street, Temple")}
              ${inp("traderName", "Proprietor / Contact", rec.traderName, "Shopkeeper or innkeeper")}
              ${inp("townLocation", "Parent Town / Area", rec.townLocation, "e.g., Oakhaven Docks")}
            </div>
            ${area("atmosphere", "Atmosphere & Description", rec.atmosphere, "Interior vibe, patrons, lighting...", 2)}
            ${area("itemsAndPrices", "Wares, Menu & Services", rec.itemsAndPrices, "Notable goods, rooms, prices...", 3)}
            ${area("secretsRumors", "Secrets & Rumors", rec.secretsRumors, "Hidden rooms or overheard hooks...", 2)}
            ${area("notes", "Notes:", rec.notes, "Additional notes...", 3)}
          `
        )}
      `;
    }

    case "faction": {
      return `
        ${renderSectionBox(
          "Faction Profile",
          "flag",
          `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              ${inp("leader", "Leader", rec.leader, "Faction head")}
              ${inp("location", "HQ / Territory", rec.location, "Base of operations")}
              ${inp("alignment", "Alignment / Stance", rec.alignment, "e.g., Lawful Neutral")}
            </div>
            ${area("motivationGoal", "Goal & Motivation", rec.motivationGoal, "Primary agenda...", 2)}
            ${area("description", "Description & Methods", rec.description, "How they operate...", 3)}
            ${area("characteristics", "Characteristics, Symbols & Motto", rec.characteristics, "Insignia, colors, code of conduct...", 2)}
            ${area("keyMembersRoles", "Key Members & Roles", rec.keyMembersRoles, "Notable officers and agents...", 2)}
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${area("allies", "Allies", rec.allies, "Friendly groups", 2)}
              ${area("enemies", "Enemies", rec.enemies, "Rival groups", 2)}
            </div>
            ${area("notes", "Notes:", rec.notes, "Additional faction notes...", 3)}
          `
        )}
      `;
    }

    case "enemy": {
      if (dhMode) {
        return `
          ${renderSectionBox(
            "Daggerheart Adversary Stats",
            "skull",
            `
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                ${inp("tier", "Tier", rec.tier, "Tier 1 (Lvl 1)")}
                ${inp("adversaryType", "Adversary Type", rec.adversaryType, "Standard, Solo, Bruiser...")}
                ${inp("battlePoints", "Battle Points", rec.battlePoints, "2")}
                ${inp("difficulty", "Difficulty", rec.difficulty, "12")}
                ${inp("thresholdMajor", "Major Threshold", rec.thresholdMajor, "6")}
                ${inp("thresholdSevere", "Severe Threshold", rec.thresholdSevere, "12")}
                ${inp("hitPoints", "HP", rec.hitPoints, "5")}
                ${inp("stress", "Stress", rec.stress, "3")}
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                ${inp("attackMod", "Attack Mod", rec.attackMod, "+2")}
                ${inp("weaponName", "Weapon / Attack", rec.weaponName, "Claws, Greatsword...")}
                ${inp("rangeBand", "Range Band", rec.rangeBand, "Melee, Close, Far")}
                ${inp("damageDice", "Damage Dice", rec.damageDice, "1d10+2 phy")}
              </div>
            `
          )}
          ${renderSectionBox(
            "Tactics, Features & Loot",
            "swords",
            `
              ${area("motivesTactics", "Motives & Tactics", rec.motivesTactics, "", 2)}
              ${area("experiences", "Experiences", rec.experiences, "", 2)}
              ${area("traitsDescription", "Features & Fear Moves", rec.traitsDescription, "", 4)}
              ${area("droppedLoot", "Loot & Salvage", rec.droppedLoot, "", 2)}
              ${area("notes", "Notes:", rec.notes, "Additional combat notes...", 3)}
            `
          )}
        `;
      }

      if (pf1eMode) {
        return `
          ${renderSectionBox(
            "Pathfinder 1e Creature Stat Block",
            "skull",
            `
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                ${inp("challenge", "CR", rec.challenge, "CR 5")}
                ${inp("alignment", "Alignment", rec.alignment, "CE")}
                ${inp("size", "Size", rec.size, "Large")}
                ${inp("creatureType", "Creature Type", rec.creatureType, "Magical Beast")}
                ${inp("pf1eInit", "Initiative", rec.pf1eInit, "+2")}
                ${inp("senses", "Senses", rec.senses, "Darkvision 60 ft.")}
                ${inp("pf1eAura", "Aura", rec.pf1eAura, "")}
                ${inp("speed", "Speed", rec.speed, "40 ft.")}
              </div>
              <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
                ${stat("armorClass", "AC", "Armor Class", rec.armorClass, "16")}
                ${stat("pf1eTouchAc", "Touch", "Touch AC", rec.pf1eTouchAc, "11")}
                ${stat("pf1eFlatFootedAc", "Flat-Ft", "Flat-Footed AC", rec.pf1eFlatFootedAc, "14")}
                ${stat("hitPoints", "HP", "Hit Points", rec.hitPoints, "52")}
                ${stat("pf1eFort", "Fort", "Fortitude", rec.pf1eFort, "+6")}
                ${stat("pf1eRef", "Ref", "Reflex", rec.pf1eRef, "+4")}
              </div>
              <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
                ${stat("pf1eWill", "Will", "Will Save", rec.pf1eWill, "+3")}
                ${stat("pf1eBab", "BAB", "BAB", rec.pf1eBab, "+5")}
                ${stat("pf1eCmb", "CMB", "CMB", rec.pf1eCmb, "+8")}
                ${stat("pf1eCmd", "CMD", "CMD", rec.pf1eCmd, "20")}
                ${stat("pf1eDr", "DR", "Damage Reduction", rec.pf1eDr, "")}
                ${stat("pf1eSr", "SR", "Spell Resistance", rec.pf1eSr, "")}
              </div>
              <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
                ${stat("strength", "STR", "Strength", rec.strength)}
                ${stat("dexterity", "DEX", "Dexterity", rec.dexterity)}
                ${stat("constitution", "CON", "Constitution", rec.constitution)}
                ${stat("intelligence", "INT", "Intelligence", rec.intelligence)}
                ${stat("wisdom", "WIS", "Wisdom", rec.wisdom)}
                ${stat("charisma", "CHA", "Charisma", rec.charisma)}
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                ${inp("damageImmunities", "Immunities", rec.damageImmunities, "")}
                ${inp("damageResistances", "Resistances", rec.damageResistances, "")}
              </div>
            `
          )}
          ${renderSectionBox(
            "Offense, Spells, Ecology & Notes",
            "swords",
            `
              ${area("actions", "Melee Attacks", rec.actions, "", 2)}
              ${area("pf1eRanged", "Ranged Attacks", rec.pf1eRanged, "", 2)}
              ${area("traitsDescription", "Special Attacks & Tactics", rec.traitsDescription, "", 3)}
              ${area("pf1eSpells", "Spell-Like Abilities & Spells", rec.pf1eSpells, "", 2)}
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                ${inp("pf1eFeats", "Feats", rec.pf1eFeats, "")}
                ${inp("skills", "Skills", rec.skills, "")}
                ${inp("languages", "Languages", rec.languages, "")}
                ${inp("pf1eSq", "Special Qualities (SQ)", rec.pf1eSq, "")}
                ${inp("pf1eEnvironment", "Environment", rec.pf1eEnvironment, "")}
                ${inp("pf1eOrganization", "Organization", rec.pf1eOrganization, "")}
              </div>
              ${area("droppedLoot", "Treasure & Loot", rec.droppedLoot, "", 2)}
              ${area("notes", "Notes:", rec.notes, "Additional GM notes...", 3)}
            `
          )}
        `;
      }

      return `
        ${renderSectionBox(
          "Threat Stat Block",
          "skull",
          `
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              ${inp("size", "Size", rec.size, "Medium, Large...")}
              ${inp("creatureType", "Creature Type", rec.creatureType, "Fiend, Undead...")}
              ${inp("alignment", "Alignment", rec.alignment, "Chaotic Evil")}
              ${inp("challenge", "Challenge (CR)", rec.challenge, "CR 5")}
            </div>
            <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
              ${stat("strength", "STR", "Strength", rec.strength)}
              ${stat("dexterity", "DEX", "Dexterity", rec.dexterity)}
              ${stat("constitution", "CON", "Constitution", rec.constitution)}
              ${stat("intelligence", "INT", "Intelligence", rec.intelligence)}
              ${stat("wisdom", "WIS", "Wisdom", rec.wisdom)}
              ${stat("charisma", "CHA", "Charisma", rec.charisma)}
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              ${inp("armorClass", "Armor Class", rec.armorClass, "16 (Natural Armor)")}
              ${inp("hitPoints", "Hit Points", rec.hitPoints, "85 (10d10 + 30)")}
              ${inp("speed", "Speed", rec.speed, "30 ft., fly 60 ft.")}
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${inp("savingThrows", "Saving Throws", rec.savingThrows, "Dex +5, Wis +4")}
              ${inp("skills", "Skills", rec.skills, "Perception +6, Stealth +5")}
              ${inp("senses", "Senses", rec.senses, "Darkvision 60 ft.")}
              ${inp("languages", "Languages", rec.languages, "Common, Abyssal")}
              ${inp("damageResistances", "Damage Resistances", rec.damageResistances, "")}
              ${inp("damageImmunities", "Damage Immunities", rec.damageImmunities, "")}
              ${inp("damageVulnerabilities", "Damage Vulnerabilities", rec.damageVulnerabilities, "")}
              ${inp("conditionImmunities", "Condition Immunities", rec.conditionImmunities, "")}
            </div>
          `
        )}
        ${renderSectionBox(
          "Traits, Actions & Loot",
          "swords",
          `
            ${area("traitsDescription", "Traits & Passives", rec.traitsDescription, "", 3)}
            ${area("actions", "Actions", rec.actions, "", 3)}
            ${dndMode ? area("bonusReactions", "Bonus Actions & Reactions", rec.bonusReactions, "", 2) : ""}
            ${dndMode ? area("legendaryActions", "Legendary & Lair Actions", rec.legendaryActions, "", 2) : ""}
            ${area("droppedLoot", "Dropped Loot", rec.droppedLoot, "", 2)}
            ${area("notes", "Notes:", rec.notes, "Additional GM notes...", 3)}
          `
        )}
      `;
    }

    case "deity": {
      return `
        ${renderSectionBox(
          "Divine Profile",
          "sun",
          `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              ${inp("alignment", "Alignment", rec.alignment, "e.g., Neutral Good")}
              ${inp("domain", "Domains / Portfolio", rec.domain, "e.g., Light, Life, Tempest")}
              ${inp("titles", "Titles & Epithets", rec.titles, "e.g., The Dawnfather")}
            </div>
            ${area("symbolTenets", "Holy Symbol & Tenets", rec.symbolTenets, "Symbol, oaths, and core commandments...", 2)}
            ${area("characteristics", "Characteristics & Dogma", rec.characteristics, "Personality, myths, and clergy...", 3)}
            ${area("templeLocations", "Temples & Sacred Sites", rec.templeLocations, "Cathedrals, shrines, holy mountains...", 2)}
            ${area("alignedSymbols", "Sacred Symbols (Animal / Plant / Gem / Color)", rec.alignedSymbols, "Sacred eagle, golden lotus, sunstone...", 2)}
            ${area("notes", "Notes:", rec.notes, "Additional deity notes...", 3)}
          `
        )}
      `;
    }

    case "item":
    case "weapon":
    case "armor":
    case "spell": {
      const statBlock =
        kind === "item"
          ? pf1eMode
            ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                ${inp("pf1ePrice", "Price", rec.pf1ePrice, "2,000 gp")}
                ${inp("pf1eSlot", "Body Slot", rec.pf1eSlot, "Shoulders, Ring...")}
                ${inp("pf1eCasterLevel", "Caster Level", rec.pf1eCasterLevel, "CL 5th")}
                ${inp("pf1eAura", "Aura", rec.pf1eAura, "Faint Transmutation")}
              </div>`
            : `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                ${inp("rarity", "Rarity", rec.rarity, "Common, Uncommon, Rare, Legendary...")}
                ${inp("cost", "Value / Cost (Optional)", rec.cost || rec.pf1ePrice, "e.g., 500 gp")}
              </div>`
          : kind === "weapon"
          ? pf1eMode
            ? `<div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                ${inp("damage", "Damage", rec.damage, "1d8")}
                ${inp("pf1eCrit", "Crit", rec.pf1eCrit, "19-20/x2")}
                ${inp("pf1eDmgType", "Type", rec.pf1eDmgType, "S")}
                ${inp("pf1eRange", "Range", rec.pf1eRange, "—")}
                ${inp("pf1ePrice", "Price", rec.pf1ePrice, "15 gp")}
              </div>`
            : `<div class="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                ${inp("damage", "Damage", rec.damage, "1d8 slashing")}
                ${inp("dhTrait", "Trait / Ability", rec.dhTrait, "Strength, Finesse...")}
                ${inp("dhRange", "Range / Properties", rec.dhRange || rec.pf1eRange, "Melee, Thrown...")}
                ${dhMode ? inp("dhTier", "Tier", rec.dhTier, "Tier 1") : inp("cost", "Cost", rec.cost || rec.pf1ePrice, "15 gp")}
              </div>`
          : kind === "armor"
          ? pf1eMode
            ? `<div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                ${inp("ac", "Armor Bonus", rec.ac, "+6")}
                ${inp("pf1eMaxDex", "Max Dex", rec.pf1eMaxDex, "+3")}
                ${inp("pf1eAcp", "ACP", rec.pf1eAcp, "-4")}
                ${inp("pf1eSpellFailure", "Spell Failure", rec.pf1eSpellFailure, "25%")}
                ${inp("cost", "Cost", rec.cost, "200 gp")}
              </div>`
            : `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                ${inp("ac", dhMode ? "Armor Score / Thresholds" : "Armor Class (AC)", rec.ac, dhMode ? "Score 3" : "15 + Dex (max 2)")}
                ${inp("cost", "Cost", rec.cost, "400 gp")}
              </div>`
          : dhMode
          ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              ${inp("dhDomain", "Domain", rec.dhDomain, "Arcana, Blade, Codex...")}
              ${inp("spellLevel", "Level", rec.spellLevel, "Level 1")}
              ${inp("dhCardType", "Card Type", rec.dhCardType, "Spell, Ability, Grimoire")}
              ${inp("damage", "Recall Cost / Damage", rec.damage, "1 Stress")}
            </div>`
          : `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              ${inp("spellLevel", "Spell Level", rec.spellLevel, "3rd Level")}
              ${inp("school", "School", rec.school, "Evocation")}
              ${inp("castingTime", "Casting Time", rec.castingTime, "1 action")}
              ${inp("range", "Range", rec.range, "150 ft.")}
              ${inp("components", "Components", rec.components, "V, S, M")}
              ${inp("duration", "Duration", rec.duration, "Instantaneous")}
              ${pf1eMode ? inp("pf1eSave", "Saving Throw", rec.pf1eSave, "Reflex half") : inp("damage", "Damage / Effect", rec.damage, "8d6 fire")}
              ${pf1eMode ? inp("pf1eSr", "Spell Resistance", rec.pf1eSr, "Yes") : ""}
            </div>`;

      return `
        ${renderSectionBox(
          kind === "spell" ? (dhMode ? "Domain Card Details" : "Spell Details") : "Item / Gear Details",
          "package",
          `
            ${statBlock}
            ${area("description", "Description, Lore & Rules", rec.description, "Properties, activation, mechanics, history...", 4)}
            ${area("notes", "Notes:", rec.notes, "Additional GM notes...", 3)}
          `
        )}
      `;
    }

    case "note":
      return area(
        "body",
        "Note",
        rec.body || "",
        "Write your personal longer notes, brainstorms, secrets, or session prep here...",
        10
      );

    default:
      return area("notes", "Notes:", rec.notes || "", "Add notes...", 4);
  }
}

/**
 * Renders the unified Edit Mode form body for an existing Codex entry.
 */
export function renderCodexInlineEditFormHtml(
  entry,
  source,
  {
    state = null,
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
  const isNoteKind = kind === "note";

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
      ${
        isNoteKind
          ? `<div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 space-y-3">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block text-[11px] font-bold uppercase tracking-wider text-amber-200 mb-1">
                    Note Title *
                  </label>
                  <input type="text" id="cx-edit-name" value="${esc(currentName)}"
                    class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-sm font-bold text-white focus:outline-none focus:border-amber-500" />
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-slate-300 mb-1">
                    Tags (Optional, Comma-Separated)
                  </label>
                  <input type="text" id="cx-edit-tags" data-no-codex="true" value="${esc((customTags || []).join(", "))}"
                    placeholder="e.g., Session Prep, Ideas, Secrets"
                    class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500" />
                </div>
              </div>
            </div>`
          : `<div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 space-y-3">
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
            </div>`
      }

      ${renderCategoryFieldsHtml(kind, rec, { state, prefix: "cxedit" })}

      <div id="cx-edit-error" class="hidden p-2.5 rounded-lg bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200"></div>
    </div>
  `;
}

/**
 * Wires interactive helpers (Same as Start button, Accent Color swatches) inside Create or Edit forms.
 */
export function wireCodexInlineEditForm(modalEl, prefix = "cxedit") {
  if (!modalEl) return;
  wireCopyStartDateButtons(modalEl);

  const colorRow = modalEl.querySelector(`#${prefix}-color-row`);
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
 * Collects all category-specific form fields from a rendered `renderCategoryFieldsHtml` container.
 */
export function collectCategoryFieldsFromDom(kind, rootEl, prefix = "cxedit") {
  const out = {};
  if (!rootEl) return out;

  rootEl.querySelectorAll("[data-cx-field]").forEach((el) => {
    const key = el.getAttribute("data-cx-field");
    if (key) out[key] = el.value;
  });

  if (kind === "timeline" || kind === "quest") {
    const catSel = rootEl.querySelector(`#${prefix}-event-category`);
    if (catSel) out.eventCategory = catSel.value || (kind === "quest" ? "milestone" : "event");

    if (rootEl.querySelector(`#${prefix}-start-year`)) {
      const sDate = normalizeDatePart({
        month: rootEl.querySelector(`#${prefix}-start-month`)?.value || "",
        day: rootEl.querySelector(`#${prefix}-start-day`)?.value || "",
        year: rootEl.querySelector(`#${prefix}-start-year`)?.value || ""
      });
      let eDate = normalizeDatePart({
        month: rootEl.querySelector(`#${prefix}-end-month`)?.value || "",
        day: rootEl.querySelector(`#${prefix}-end-day`)?.value || "",
        year: rootEl.querySelector(`#${prefix}-end-year`)?.value || ""
      });
      if (sDate.year && !eDate.year && !eDate.month && !eDate.day) {
        eDate = { ...sDate };
      }
      out.startDate = sDate;
      out.endDate = eDate;
    }

    const colorRow = rootEl.querySelector(`#${prefix}-color-row`);
    if (colorRow && kind === "timeline") {
      out.color = colorRow.getAttribute("data-chosen-color") || "";
    }
  }

  return out;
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

  const aliasesEl = modalEl.querySelector("#cx-edit-aliases");
  const tagsEl = modalEl.querySelector("#cx-edit-tags");
  const imageEl = modalEl.querySelector("#cx-edit-image");
  const aliasesRaw = aliasesEl?.value.trim() || "";
  const tagsRaw = tagsEl?.value.trim() || "";
  const imageRaw = imageEl?.value.trim() || "";

  const nextSys = JSON.parse(JSON.stringify(source.doc.systemData || {}));
  const targetRecord = nextSys[source.listKey]?.[source.index];
  if (!targetRecord) {
    throw new Error("Target Codex record no longer exists.");
  }

  targetRecord[source.nameKey] = nextName;
  if (source.imageKey && imageEl) {
    targetRecord[source.imageKey] = imageRaw;
  }
  if (source.kind === "world" && source.index === 0) {
    nextSys.worldName = nextName;
    if (imageRaw) nextSys.worldMapUrl = imageRaw;
  }
  if (source.kind === "note") {
    targetRecord.updatedIso = new Date().toISOString();
  }

  const collected = collectCategoryFieldsFromDom(source.kind, modalEl, "cxedit");
  Object.assign(targetRecord, collected);

  await updateEntity(source.doc.id, { systemData: nextSys });

  if (aliasesEl && typeof saveAliasesFn === "function") {
    await saveAliasesFn(state, nextName, aliasesRaw);
  }
  if (tagsEl && typeof saveTagsFn === "function") {
    await saveTagsFn(state, nextName, tagsRaw);
  }
  if (imageEl && typeof saveImageFn === "function") {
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
