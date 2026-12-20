// codex-linker.js
// Smart Codex Linking Engine for RealmForge:
// 1. Aggregates all PCs, NPCs, Locations, Markets, Factions, Villains, Deities,
//    Items, Weapons, Armor, Spells/Domain Cards, and Quests/Events into a live Codex.
// 2. Lets the GM highlight any phrase (e.g., "Queen Stira") and right-click,
//    press Ctrl+Shift+C / Alt+C / Ctrl+Shift+D, or click the floating selection pill
//    to define it and save it directly into the matching campaign chapter.
// 3. Automatically finds and links all mentions across workspace cards and inline
//    in the Read-Only Campaign Tome, opening a rich Codex Dossier Modal with backlinks.

import { appState, setState } from "./state.js";
import { createEntity, updateEntity } from "./firebase-manager.js";
import { isDaggerheart, isDnd5e } from "./system-rulesets.js";
import { applyThemeToImages } from "./theme-manager.js";

// ============================================================================
// 1. CODEX CATEGORIES & CHAPTER ROUTING DEFINITIONS
// ============================================================================

export const CODEX_CATEGORIES = [
  {
    id: "key-npc",
    label: "Major NPC",
    shortLabel: "Major NPC",
    icon: "star",
    badgeClass: "bg-amber-950/85 text-amber-200 border-amber-600/50",
    chapterId: "npc",
    sectionId: "key-npcs",
    chapterLabel: "Cast of Characters › Major Allies & Rivals",
    notePlaceholder: "Role, secret agenda, title, or first impression..."
  },
  {
    id: "minor-npc",
    label: "Townsfolk / Contact",
    shortLabel: "Local NPC",
    icon: "user",
    badgeClass: "bg-sky-950/85 text-sky-200 border-sky-600/50",
    chapterId: "npc",
    sectionId: "minor-npcs",
    chapterLabel: "Cast of Characters › Townsfolk & Contacts",
    notePlaceholder: "Profession, shop/tavern, personality quirk, or rumor..."
  },
  {
    id: "pc",
    label: "PC / Hero",
    shortLabel: "Hero / PC",
    icon: "user-check",
    badgeClass: "bg-emerald-950/85 text-emerald-200 border-emerald-600/50",
    chapterId: "character-sheets",
    sectionId: "party-roster",
    chapterLabel: "Heroes & Party Roster",
    notePlaceholder: "Class, heritage, player name, or party connection..."
  },
  {
    id: "town",
    label: "Town / Location",
    shortLabel: "Location",
    icon: "building-2",
    badgeClass: "bg-indigo-950/85 text-indigo-200 border-indigo-600/50",
    chapterId: "campaign-setting",
    sectionId: "towns",
    chapterLabel: "Atlas & Realms › Settlements & Hubs",
    notePlaceholder: "Atmosphere, notable landmarks, leadership, or local rumors..."
  },
  {
    id: "kingdom",
    label: "Kingdom / Region",
    shortLabel: "Region",
    icon: "castle",
    badgeClass: "bg-indigo-950/85 text-indigo-200 border-indigo-600/50",
    chapterId: "campaign-setting",
    sectionId: "kingdoms",
    chapterLabel: "Atlas & Realms › Realms & Provinces",
    notePlaceholder: "Capital, terrain, ruler, laws, or regional conflict..."
  },
  {
    id: "market",
    label: "Tavern / Shop",
    shortLabel: "Tavern / Shop",
    icon: "store",
    badgeClass: "bg-amber-950/85 text-amber-200 border-amber-600/50",
    chapterId: "campaign-setting",
    sectionId: "markets",
    chapterLabel: "Atlas & Realms › Taverns & Bazaars",
    notePlaceholder: "Proprietor, town location, and signature goods or prices..."
  },
  {
    id: "faction",
    label: "Faction / Guild",
    shortLabel: "Faction",
    icon: "flag",
    badgeClass: "bg-purple-950/85 text-purple-200 border-purple-600/50",
    chapterId: "faction",
    sectionId: "faction-profiles",
    chapterLabel: "Factions & Rivalries › Faction Dossiers",
    notePlaceholder: "Leader, headquarters, public reputation, and hidden agenda..."
  },
  {
    id: "enemy",
    label: "Villain / Threat",
    shortLabel: "Threat",
    icon: "skull",
    badgeClass: "bg-rose-950/85 text-rose-200 border-rose-600/50",
    chapterId: "enemies",
    sectionId: "bestiary",
    chapterLabel: "Villains & Threats › Threat & Adversary Codex",
    notePlaceholder: "Tier/CR, motives, tactics, or signature abilities..."
  },
  {
    id: "deity",
    label: "Deity / Patron",
    shortLabel: "Deity",
    icon: "sun",
    badgeClass: "bg-yellow-950/85 text-yellow-200 border-yellow-600/50",
    chapterId: "deities",
    sectionId: "deity-profiles",
    chapterLabel: "Pantheons & Mythos › Deity & Patron Profiles",
    notePlaceholder: "Domain, holy symbol, tenets, or sacred temple sites..."
  },
  {
    id: "item",
    label: "Item / Relic",
    shortLabel: "Item / Relic",
    icon: "package",
    badgeClass: "bg-teal-950/85 text-teal-200 border-teal-600/50",
    chapterId: "item-list",
    sectionId: "general-items",
    chapterLabel: "Vault of Treasures › Relics & Curiosities",
    notePlaceholder: "Appearance, magical properties, charges, or lore..."
  },
  {
    id: "event",
    label: "Quest / Event",
    shortLabel: "Quest / Event",
    icon: "compass",
    badgeClass: "bg-orange-950/85 text-orange-200 border-orange-600/50",
    chapterId: "plot-adventures",
    sectionId: "adventures",
    chapterLabel: "Premise & Story Arcs › Quests & Encounter Maps",
    notePlaceholder: "What happened, key figures involved, and stakes for the party..."
  }
];

function getCategoryMeta(catId) {
  return (
    CODEX_CATEGORIES.find((c) => c.id === catId) || {
      id: catId,
      label: "Codex Entry",
      shortLabel: "Lore",
      icon: "book-open",
      badgeClass: "bg-slate-800 text-amber-200 border-slate-700",
      chapterId: "campaign-setting",
      sectionId: "overview",
      chapterLabel: "Atlas & Realms"
    }
  );
}

let codexNavCallback = null;
let codexAtlasHandlers = {
  onViewOnAtlas: null,
  onSwitchAtlasMap: null
};
let codexWebHandlers = {
  onViewOnWeb: null
};
let lastCapturedSelection = "";
let lastCapturedField = null;
let codexListenersWired = false;
let activeDirectoryFilter = "all";
let activeDirectorySearch = "";
let dossierHistoryStack = [];
let directoryCollapsedCategories = new Set();
let directoryCollapseInitialized = false;

/**
 * Registers the workspace chapter-jump function from ui-campaign.js so
 * clicking "Edit in Chapter Sheet ↗" inside a Codex modal navigates directly there.
 */
export function setCodexNavigationHandler(fn) {
  codexNavCallback = typeof fn === "function" ? fn : null;
}

/**
 * Registers Atlas jump handlers from ui-campaign.js so Codex Dossiers can
 * jump straight to "View on Atlas" or "Enter Local Map".
 */
export function setCodexAtlasHandlers({ onViewOnAtlas = null, onSwitchAtlasMap = null } = {}) {
  codexAtlasHandlers = {
    onViewOnAtlas: typeof onViewOnAtlas === "function" ? onViewOnAtlas : null,
    onSwitchAtlasMap: typeof onSwitchAtlasMap === "function" ? onSwitchAtlasMap : null
  };
}

/**
 * Registers Relationship Web jump handler from ui-campaign.js so Codex Dossiers
 * can jump straight to "View on Web" for any linked node.
 */
export function setCodexWebHandlers({ onViewOnWeb = null } = {}) {
  codexWebHandlers = {
    onViewOnWeb: typeof onViewOnWeb === "function" ? onViewOnWeb : null
  };
}

export function parseAliasList(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : String(raw).split(",");
  const seen = new Set();
  const out = [];
  list.forEach((item) => {
    const clean = String(item || "").trim();
    const norm = clean.toLowerCase();
    if (clean.length >= 2 && !seen.has(norm)) {
      seen.add(norm);
      out.push(clean);
    }
  });
  return out;
}

function getCodexAliasesMap(entities = []) {
  const meta = entities.find((e) => e.type === "codex-meta")?.systemData || {};
  return meta.aliasesByKey && typeof meta.aliasesByKey === "object" ? meta.aliasesByKey : {};
}

async function saveCodexEntryAliases(state, entryName, aliasesInput) {
  const normKey = String(entryName || "").trim().toLowerCase();
  if (!normKey) return [];
  const cleaned = parseAliasList(aliasesInput).filter((a) => a.toLowerCase() !== normKey);
  const existing = (state.entities || []).find((e) => e.type === "codex-meta");
  const nextMeta = JSON.parse(JSON.stringify(existing?.systemData || {}));
  if (!nextMeta.aliasesByKey || typeof nextMeta.aliasesByKey !== "object") {
    nextMeta.aliasesByKey = {};
  }
  if (cleaned.length > 0) {
    nextMeta.aliasesByKey[normKey] = cleaned;
  } else {
    delete nextMeta.aliasesByKey[normKey];
  }

  if (existing && existing.id) {
    await updateEntity(existing.id, { systemData: nextMeta });
  } else if (cleaned.length > 0) {
    await createEntity({
      type: "codex-meta",
      title: "Codex Metadata",
      content: "Codex entry aliases and linking preferences",
      systemData: nextMeta
    });
  }
  return cleaned;
}

// ============================================================================
// 2. LIVE CODEX REGISTRY BUILDER
// ============================================================================

/**
 * Compiles all defined PCs, NPCs, Locations, Factions, Villains, Deities, Items,
 * Weapons, Armor, Spells/Domain Cards, and Quests/Events from `entities`.
 */
export function buildCodexRegistry(entities = []) {
  const list = [];
  const seenNames = new Set();
  const aliasesMap = getCodexAliasesMap(entities);

  const getData = (type) => entities.find((e) => e.type === type)?.systemData || {};

  const pushEntry = (entry) => {
    const cleanName = String(entry.name || "").trim();
    if (cleanName.length < 2) return;
    const norm = cleanName.toLowerCase();
    if (seenNames.has(norm)) return;
    seenNames.add(norm);
    const aliases = parseAliasList(aliasesMap[norm] || []).filter(
      (a) => a.toLowerCase() !== norm
    );
    list.push({
      ...entry,
      name: cleanName,
      normName: norm,
      aliases
    });
  };

  const chars = getData("character-sheets");
  (chars.characters || []).forEach((ch, idx) => {
    pushEntry({
      id: `pc-${idx}`,
      categoryId: "pc",
      name: ch.characterName,
      subtitle: [ch.dhClass || ch.classAndLevel, ch.dhCommunity, ch.dhAncestry || ch.race, ch.playerName && `Player: ${ch.playerName}`]
        .filter(Boolean)
        .join(" • "),
      imageUrl: ch.imageUrl || "",
      fields: [
        { label: "Class & Level", value: ch.dhClass ? `Level ${ch.dhLevel || 1} ${ch.dhClass}` : ch.classAndLevel },
        { label: "Heritage / Ancestry", value: [ch.dhCommunity, ch.dhAncestry || ch.race].filter(Boolean).join(" ") },
        { label: "Features & Connections", value: [ch.dhClassHopeFeature, ch.dhConnectionsNotes, ch.classFeatures, ch.personalityTraits].filter(Boolean).join("\n") },
        { label: "Equipment", value: ch.equipment }
      ]
    });
  });

  const npc = getData("npc");
  (npc.keyNpcs || []).forEach((person, idx) => {
    pushEntry({
      id: `key-npc-${idx}`,
      categoryId: "key-npc",
      name: person.name,
      subtitle: [person.profession, person.location, person.dhCommunity || person.race].filter(Boolean).join(" • "),
      imageUrl: person.imageUrl || "",
      fields: [
        { label: "Appearance", value: person.appearance },
        { label: "Personality", value: person.personality },
        { label: "Motivation & Agenda", value: person.motivation },
        { label: "Plot Hook", value: person.plotHook },
        { label: "Backstory", value: person.backstory }
      ]
    });
  });

  (npc.minorNpcs || []).forEach((person, idx) => {
    pushEntry({
      id: `minor-npc-${idx}`,
      categoryId: "minor-npc",
      name: person.name,
      subtitle: [person.profession, person.location, person.dhCommunity || person.race].filter(Boolean).join(" • "),
      imageUrl: person.imageUrl || "",
      fields: [
        { label: "Appearance", value: person.appearance },
        { label: "Personality", value: person.personality },
        { label: "Motivation", value: person.motivation },
        { label: "Plot Hook", value: person.plotHook }
      ]
    });
  });

  const setting = getData("campaign-setting");
  (setting.towns || []).forEach((t, idx) => {
    pushEntry({
      id: `town-${idx}`,
      categoryId: "town",
      name: t.name,
      subtitle: "Settlement / Town",
      imageUrl: t.townMapUrl || "",
      fields: [
        { label: "Notable Locations & Landmarks", value: t.notableLocations },
        { label: "Leadership & Laws", value: [t.localGovernment, t.laws].filter(Boolean).join("\n") },
        { label: "Key Locals", value: t.keyNpcs },
        { label: "Local History", value: t.localHistory },
        { label: "Tavern Rumors", value: t.rumors }
      ]
    });
  });

  (setting.kingdoms || []).forEach((k, idx) => {
    pushEntry({
      id: `kingdom-${idx}`,
      categoryId: "kingdom",
      name: k.name,
      subtitle: "Kingdom / Province",
      imageUrl: k.kingdomMapUrl || "",
      fields: [
        { label: "Characteristics", value: k.characteristics },
        { label: "Government & Laws", value: [k.government, k.laws].filter(Boolean).join("\n") },
        { label: "Major Settlements", value: k.settlements },
        { label: "History", value: k.history },
        { label: "Local Rumors", value: k.rumors }
      ]
    });
  });

  (setting.markets || []).forEach((m, idx) => {
    pushEntry({
      id: `market-${idx}`,
      categoryId: "market",
      name: m.marketName,
      subtitle: [m.traderName && `Proprietor: ${m.traderName}`, m.townLocation].filter(Boolean).join(" • "),
      imageUrl: "",
      fields: [
        { label: "Location", value: m.townLocation },
        { label: "Proprietor", value: m.traderName },
        { label: "Wares, Drinks & Prices", value: m.itemsAndPrices }
      ]
    });
  });

  const factions = getData("faction");
  (factions.factions || []).forEach((f, idx) => {
    pushEntry({
      id: `faction-${idx}`,
      categoryId: "faction",
      name: f.factionName,
      subtitle: [f.leader && `Leader: ${f.leader}`, f.location, f.alignment].filter(Boolean).join(" • "),
      imageUrl: f.imageUrl || "",
      fields: [
        { label: "Goal & Motivation", value: f.motivationGoal },
        { label: "Description & Methods", value: f.description },
        { label: "Allies", value: f.allies },
        { label: "Rivals & Enemies", value: f.enemies },
        { label: "Key Members", value: f.keyMembersRoles }
      ]
    });
  });

  const enemies = getData("enemies");
  (enemies.enemies || []).forEach((en, idx) => {
    pushEntry({
      id: `enemy-${idx}`,
      categoryId: "enemy",
      name: en.name,
      subtitle: [en.tier || en.challenge, en.adversaryType || en.creatureType].filter(Boolean).join(" • "),
      imageUrl: en.imageUrl || "",
      fields: [
        {
          label: "Combat Vitals",
          value: en.difficulty
            ? `Difficulty ${en.difficulty} • Thresholds ${en.thresholdMajor || 6}/${en.thresholdSevere || 12} • HP ${en.hitPoints || 5} • Stress ${en.stress || 3}`
            : [en.armorClass && `AC ${en.armorClass}`, en.hitPoints && `HP ${en.hitPoints}`, en.speed && `Speed ${en.speed}`].filter(Boolean).join(" • ")
        },
        { label: "Motives & Tactics", value: en.motivesTactics },
        { label: "Features & Actions", value: [en.traitsDescription, en.actions].filter(Boolean).join("\n") },
        { label: "Loot & Salvage", value: en.droppedLoot }
      ]
    });
  });

  const deities = getData("deities");
  (deities.deities || []).forEach((d, idx) => {
    pushEntry({
      id: `deity-${idx}`,
      categoryId: "deity",
      name: d.name,
      subtitle: [d.domain, d.alignment].filter(Boolean).join(" • "),
      imageUrl: d.imageUrl || "",
      fields: [
        { label: "Titles", value: d.titles },
        { label: "Holy Symbol & Tenets", value: d.symbolTenets },
        { label: "Characteristics & Dogma", value: d.characteristics },
        { label: "Temples & Sacred Sites", value: d.templeLocations }
      ]
    });
  });

  const items = getData("item-list");
  (items.items || []).forEach((it, idx) => {
    pushEntry({
      id: `item-${idx}`,
      categoryId: "item",
      name: it.name,
      subtitle: it.rarity ? `Relic • ${it.rarity}` : "Relic / Curiosity",
      imageUrl: it.imageUrl || "",
      fields: [{ label: "Description & Properties", value: it.description }]
    });
  });

  (items.weapons || []).forEach((wpn, idx) => {
    pushEntry({
      id: `weapon-${idx}`,
      categoryId: "item",
      name: wpn.nameLevel,
      subtitle: ["Weapon", wpn.damage, wpn.dhTrait, wpn.dhRange].filter(Boolean).join(" • "),
      imageUrl: wpn.imageUrl || "",
      fields: [{ label: "Weapon Properties", value: wpn.description }]
    });
  });

  (items.armor || []).forEach((arm, idx) => {
    pushEntry({
      id: `armor-${idx}`,
      categoryId: "item",
      name: arm.nameLevel,
      subtitle: ["Armor", arm.ac && `Score/AC ${arm.ac}`, arm.cost].filter(Boolean).join(" • "),
      imageUrl: arm.imageUrl || "",
      fields: [{ label: "Armor Properties", value: arm.description }]
    });
  });

  (items.spells || []).forEach((spl, idx) => {
    pushEntry({
      id: `spell-${idx}`,
      categoryId: "item",
      name: spl.nameLevel,
      subtitle: [spl.dhDomain || spl.school, spl.spellLevel, spl.damage].filter(Boolean).join(" • "),
      imageUrl: spl.imageUrl || "",
      fields: [{ label: "Rules & Effect", value: spl.description }]
    });
  });

  const plot = getData("plot-adventures");
  (plot.adventures || []).forEach((adv, idx) => {
    pushEntry({
      id: `event-${idx}`,
      categoryId: "event",
      name: adv.title,
      subtitle: [adv.startLocation && `Location: ${adv.startLocation}`, adv.playerLevel].filter(Boolean).join(" • "),
      imageUrl: adv.battleMapUrl || "",
      fields: [
        { label: "Plot Hook", value: adv.plotHook },
        { label: "Key Figures", value: adv.keyNpcs },
        { label: "Encounters & Obstacles", value: adv.battlesEnemiesXp },
        { label: "Rewards & Loot", value: adv.loot },
        { label: "Walkthrough & Notes", value: adv.description }
      ]
    });
  });

  // Sort longest names first so multi-word phrases (e.g., "Queen Stira") match before partial words
  list.sort((a, b) => b.name.length - a.name.length);
  return list;
}

/**
 * Returns every matchable term (primary entry names + aliases), longest first,
 * so multi-word names and aliases match cleanly before shorter substrings.
 */
export function getCodexSearchTerms(registry = []) {
  const termMap = new Map();
  // Primary names take precedence over aliases if they collide
  registry.forEach((entry) => {
    if (!termMap.has(entry.normName)) {
      termMap.set(entry.normName, {
        term: entry.name,
        normTerm: entry.normName,
        entry,
        isAlias: false
      });
    }
  });
  registry.forEach((entry) => {
    (entry.aliases || []).forEach((alias) => {
      const normAlias = alias.toLowerCase();
      if (normAlias.length >= 2 && !termMap.has(normAlias)) {
        termMap.set(normAlias, {
          term: alias,
          normTerm: normAlias,
          entry,
          isAlias: true
        });
      }
    });
  });
  return Array.from(termMap.values()).sort((a, b) => b.term.length - a.term.length);
}

function findEntryByPhrase(registry, phrase) {
  const norm = String(phrase || "").trim().toLowerCase();
  if (!norm) return null;
  return (
    registry.find((r) => r.normName === norm) ||
    registry.find((r) => (r.aliases || []).some((a) => a.toLowerCase() === norm)) ||
    null
  );
}

/**
 * Finds all chapters/sections across the campaign where an entry (or any of its aliases) is mentioned.
 */
function findCodexBacklinks(entryOrTerm, entities = []) {
  const terms =
    typeof entryOrTerm === "string"
      ? [entryOrTerm.trim()]
      : [entryOrTerm?.name || "", ...(entryOrTerm?.aliases || [])].map((t) => String(t).trim());
  const validTerms = terms.filter((t) => t.length >= 2);
  if (validTerms.length === 0) return [];
  const normSet = new Set(validTerms.map((t) => t.toLowerCase()));
  const regex = buildMultiTermRegex(validTerms);
  if (!regex) return [];
  const backlinks = [];

  const chapterMeta = {
    "plot-adventures": { label: "Premise & Story Arcs", sectionId: "central-tension" },
    "character-sheets": { label: "Heroes & Party Roster", sectionId: "party-roster" },
    "npc": { label: "Cast of Characters", sectionId: "key-npcs" },
    "faction": { label: "Factions & Rivalries", sectionId: "faction-profiles" },
    "enemies": { label: "Villains & Threats", sectionId: "bbg-hierarchy" },
    "campaign-setting": { label: "Atlas & Realms", sectionId: "overview" },
    "interactive-atlas": { label: "Atlas & Realms › Interactive Atlas", sectionId: "interactive-atlas" },
    "deities": { label: "Pantheons & Mythos", sectionId: "religion-overview" },
    "item-list": { label: "Vault of Treasures", sectionId: "general-items" },
    "session-log": { label: "Chronicle & Recaps", sectionId: "session-entries" },
    "initiative-tracker": { label: "Encounter & Spotlight Board", sectionId: "combat-tracker" },
    "random-encounters": { label: "Wilderness & Road Events", sectionId: "encounter-tables" },
    "overland-travel": { label: "Journeys & Exploration", sectionId: "examples" }
  };

  Object.entries(chapterMeta).forEach(([type, meta]) => {
    const doc = entities.find((e) => e.type === type);
    const miscDoc = entities.find((e) => e.type === `${type}-misc`);
    const snippets = [];

    const scanObject = (obj) => {
      if (!obj) return;
      if (typeof obj === "string") {
        if (regex.test(obj)) {
          const trimmed = obj.trim();
          if (!normSet.has(trimmed.toLowerCase()) && snippets.length < 2) {
            snippets.push(trimmed.length > 140 ? `${trimmed.slice(0, 140)}...` : trimmed);
          }
        }
      } else if (Array.isArray(obj)) {
        obj.forEach(scanObject);
      } else if (typeof obj === "object") {
        Object.entries(obj).forEach(([k, v]) => {
          if (!k.toLowerCase().includes("url")) scanObject(v);
        });
      }
    };

    if (doc?.systemData) scanObject(doc.systemData);
    if (miscDoc?.content && regex.test(miscDoc.content)) {
      const txt = miscDoc.content.trim();
      snippets.push(txt.length > 140 ? `${txt.slice(0, 140)}...` : txt);
    }

    if (snippets.length > 0) {
      backlinks.push({
        chapterId: type === "interactive-atlas" ? "campaign-setting" : type,
        sectionId: meta.sectionId,
        chapterLabel: meta.label,
        snippet: snippets[0]
      });
    }
  });

  return backlinks;
}

// ============================================================================
// 3. SELECTION CAPTURE, RIGHT-CLICK CONTEXT MENU & SHORTCUTS
// ============================================================================

function getUserWritingField(target) {
  if (!target || target.nodeType !== 1) return null;
  const chapterPane = document.getElementById("chapter-main-pane");
  if (!chapterPane || !chapterPane.contains(target)) return null;
  if (target.closest("[data-no-codex]") || target.closest("#atlas-settings-panel")) return null;
  if (target.readOnly || target.disabled) return null;

  if (target.tagName === "TEXTAREA") return target;
  if (target.tagName === "INPUT") {
    const rawType = (target.getAttribute("type") || "text").toLowerCase();
    if (rawType === "text") return target;
  }
  return null;
}

function getHighlightedTextInField(field) {
  const validField = getUserWritingField(field);
  if (!validField) return "";

  const start = validField.selectionStart ?? 0;
  const end = validField.selectionEnd ?? 0;
  if (end > start) {
    const slice = validField.value.slice(start, end).trim();
    if (slice.length >= 2 && slice.length <= 70 && !slice.includes("\n")) {
      return slice;
    }
  }
  return "";
}

function getActiveHighlightedText() {
  return getHighlightedTextInField(document.activeElement);
}

function hideFloatingSelectionPill() {
  document.getElementById("realmforge-codex-selection-pill")?.remove();
}

function hideCodexContextMenu() {
  document.getElementById("realmforge-codex-context-menu")?.remove();
}

let autocompleteState = {
  items: [],
  activeIdx: 0,
  field: null,
  triggerLen: 0,
  cursorPos: 0
};

function hideCodexAutocomplete() {
  document.getElementById("realmforge-codex-autocomplete")?.remove();
  autocompleteState = { items: [], activeIdx: 0, field: null, triggerLen: 0, cursorPos: 0 };
}

function applyAutocompleteSelection(item) {
  const { field, cursorPos, triggerLen } = autocompleteState;
  if (!field || !item) {
    hideCodexAutocomplete();
    return;
  }
  const val = field.value || "";
  const startIdx = Math.max(0, cursorPos - triggerLen);
  const replacement = item.term;
  field.value = `${val.slice(0, startIdx)}${replacement}${val.slice(cursorPos)}`;
  const nextCursor = startIdx + replacement.length;
  hideCodexAutocomplete();
  field.focus();
  try {
    field.setSelectionRange(nextCursor, nextCursor);
  } catch (_e) {
    // ignore if unsupported
  }
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function renderCodexAutocomplete(matches, field, cursorPos, triggerLen) {
  hideCodexAutocomplete();
  if (!matches || matches.length === 0 || !field) return;

  autocompleteState = {
    items: matches,
    activeIdx: 0,
    field,
    triggerLen,
    cursorPos
  };

  const menu = document.createElement("div");
  menu.id = "realmforge-codex-autocomplete";
  menu.className =
    "codex-autocomplete-menu fixed z-[80] w-72 max-w-[calc(100vw-1.5rem)] rounded-xl bg-slate-950/95 border border-amber-500/45 text-slate-100 overflow-hidden backdrop-blur-md";

  const rect = field.getBoundingClientRect();
  const safeLeft = Math.max(12, Math.min(window.innerWidth - 300, rect.left + 8));
  const preferBelow = rect.bottom + 220 <= window.innerHeight;
  const safeTop = preferBelow
    ? Math.min(window.innerHeight - 180, rect.bottom + 4)
    : Math.max(64, rect.top - Math.min(220, matches.length * 40 + 36));
  menu.style.left = `${safeLeft}px`;
  menu.style.top = `${safeTop}px`;

  const paintRows = () => {
    menu.innerHTML = `
      <div class="px-2.5 py-1.5 border-b border-slate-800/80 flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
        <span class="font-bold text-amber-300/90 flex items-center gap-1">
          <i data-lucide="sparkles" class="w-3 h-3"></i>
          <span>Codex Autocomplete</span>
        </span>
        <span>Tab / Enter</span>
      </div>
      <div class="max-h-52 overflow-y-auto divide-y divide-slate-800/60">
        ${autocompleteState.items
          .map((item, idx) => {
            const cat = getCategoryMeta(item.entry.categoryId);
            const isActive = idx === autocompleteState.activeIdx;
            return `
              <button type="button" data-ac-idx="${idx}" data-active="${isActive ? "true" : "false"}"
                class="w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 text-xs transition ${
                  isActive ? "bg-amber-500/20 text-white" : "hover:bg-slate-900/90 text-slate-200"
                }">
                <div class="min-w-0">
                  <div class="font-semibold truncate">${escapeHtml(item.term)}</div>
                  ${
                    item.isAlias
                      ? `<div class="text-[10px] text-slate-400 truncate">Alias of ${escapeHtml(item.entry.name)}</div>`
                      : ""
                  }
                </div>
                <span class="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${cat.badgeClass}">
                  ${escapeHtml(cat.shortLabel)}
                </span>
              </button>
            `;
          })
          .join("")}
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    menu.querySelectorAll("[data-ac-idx]").forEach((btn) => {
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute("data-ac-idx"), 10);
        applyAutocompleteSelection(autocompleteState.items[idx]);
      });
    });
  };

  menu._repaint = paintRows;
  paintRows();
  document.body.appendChild(menu);
}

function handleFieldAutocompleteInput(field) {
  if (!field || appState.currentView !== "workspace" || !appState.activeCampaign) {
    hideCodexAutocomplete();
    return;
  }
  const cursorPos = field.selectionStart ?? 0;
  const selEnd = field.selectionEnd ?? 0;
  if (selEnd !== cursorPos) {
    hideCodexAutocomplete();
    return;
  }

  const text = field.value || "";
  const textBefore = text.slice(Math.max(0, cursorPos - 40), cursorPos);
  if (textBefore.trim().length < 3) {
    hideCodexAutocomplete();
    return;
  }

  const registry = buildCodexRegistry(appState.entities);
  if (registry.length === 0) {
    hideCodexAutocomplete();
    return;
  }

  const searchTerms = getCodexSearchTerms(registry);
  const lowerBefore = textBefore.toLowerCase();

  let bestMatches = [];
  let matchLen = 0;

  for (const item of searchTerms) {
    const lowerTerm = item.normTerm;
    const maxCheck = Math.min(lowerTerm.length, lowerBefore.length);
    for (let len = maxCheck; len >= 3; len--) {
      if (lowerBefore.endsWith(lowerTerm.slice(0, len))) {
        const charBefore = textBefore.charAt(textBefore.length - len - 1);
        const isBoundary = textBefore.length === len || /[\s(\["'.,;:-]/.test(charBefore);
        if (!isBoundary) continue;
        // Skip if escaped with backslash
        if (charBefore === "\\") continue;

        if (len > matchLen) {
          matchLen = len;
          bestMatches = [item];
        } else if (len === matchLen && !bestMatches.some((m) => m.normTerm === item.normTerm)) {
          bestMatches.push(item);
        }
        break;
      }
    }
  }

  if (bestMatches.length === 0) {
    hideCodexAutocomplete();
    return;
  }

  const typedChunk = lowerBefore.slice(lowerBefore.length - matchLen);
  if (searchTerms.some((t) => t.normTerm === typedChunk)) {
    hideCodexAutocomplete();
    return;
  }

  renderCodexAutocomplete(bestMatches.slice(0, 6), field, cursorPos, matchLen);
}

function escapeSelectionInField(field) {
  const validField = getUserWritingField(field);
  if (!validField) return;
  const start = validField.selectionStart ?? 0;
  const end = validField.selectionEnd ?? 0;
  if (end <= start) return;

  const val = validField.value || "";
  if (start > 0 && val.charAt(start - 1) === "\\") {
    return;
  }
  validField.value = `${val.slice(0, start)}\\${val.slice(start)}`;
  validField.focus();
  try {
    validField.setSelectionRange(start + 1, end + 1);
  } catch (_e) {
    // ignore
  }
  validField.dispatchEvent(new Event("input", { bubbles: true }));
}

function showFloatingSelectionPill(selectedText, clientX, clientY, field = null) {
  hideFloatingSelectionPill();
  if (!appState.activeCampaign || !selectedText) return;

  const registry = buildCodexRegistry(appState.entities);
  const existingEntry = findEntryByPhrase(registry, selectedText);

  const wrap = document.createElement("div");
  wrap.id = "realmforge-codex-selection-pill";
  wrap.className = "fixed z-50 flex items-center gap-1 animate-fade-in";

  const safeX = Math.max(12, Math.min(window.innerWidth - 280, clientX - 40));
  const safeY = Math.max(64, Math.min(window.innerHeight - 54, clientY - 46));
  wrap.style.left = `${safeX}px`;
  wrap.style.top = `${safeY}px`;

  if (existingEntry) {
    const cat = getCategoryMeta(existingEntry.categoryId);
    const primaryBtn = document.createElement("button");
    primaryBtn.type = "button";
    primaryBtn.className =
      "codex-floating-pill rpg-btn-primary text-xs px-3 py-1.5 rounded-full shadow-2xl flex items-center gap-1.5";
    primaryBtn.innerHTML = `<i data-lucide="book-open" class="w-3.5 h-3.5"></i><span>Codex: "${escapeHtml(existingEntry.name)}" (${escapeHtml(cat.shortLabel)})</span>`;
    primaryBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideFloatingSelectionPill();
      openCodexDossierModal(existingEntry);
    });
    wrap.appendChild(primaryBtn);

    if (field) {
      const escBtn = document.createElement("button");
      escBtn.type = "button";
      escBtn.title = "Ignore auto-link for this occurrence (adds \\)";
      escBtn.className =
        "codex-floating-pill rpg-btn-secondary text-[11px] px-2.5 py-1.5 rounded-full shadow-2xl flex items-center gap-1";
      escBtn.innerHTML = `<i data-lucide="unlink-2" class="w-3 h-3"></i><span>Ignore</span>`;
      escBtn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideFloatingSelectionPill();
        escapeSelectionInField(field);
      });
      wrap.appendChild(escBtn);
    }
  } else {
    const primaryBtn = document.createElement("button");
    primaryBtn.type = "button";
    primaryBtn.className =
      "codex-floating-pill rpg-btn-primary text-xs px-3 py-1.5 rounded-full shadow-2xl flex items-center gap-1.5";
    primaryBtn.innerHTML = `<i data-lucide="sparkles" class="w-3.5 h-3.5"></i><span>Define "${escapeHtml(selectedText)}" in Codex</span>`;
    primaryBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideFloatingSelectionPill();
      openDefineCodexModal(selectedText);
    });
    wrap.appendChild(primaryBtn);
  }

  document.body.appendChild(wrap);
  if (window.lucide) window.lucide.createIcons();
}

function showCodexContextMenu(selectedText, clientX, clientY, field = null) {
  hideCodexContextMenu();
  hideFloatingSelectionPill();
  if (!appState.activeCampaign || !selectedText) return;

  const registry = buildCodexRegistry(appState.entities);
  const existingEntry = findEntryByPhrase(registry, selectedText);

  const menu = document.createElement("div");
  menu.id = "realmforge-codex-context-menu";
  menu.className =
    "fixed z-50 rpg-panel-ornate rounded-xl p-2.5 w-64 shadow-2xl space-y-1.5 text-xs";

  const safeX = Math.max(10, Math.min(window.innerWidth - 270, clientX));
  const safeY = Math.max(60, Math.min(window.innerHeight - 360, clientY));
  menu.style.left = `${safeX}px`;
  menu.style.top = `${safeY}px`;

  menu.innerHTML = `
    <div class="px-2 py-1 border-b border-slate-800 flex items-center justify-between gap-2">
      <span class="font-bold text-amber-200 truncate">"${escapeHtml(selectedText)}"</span>
      <span class="text-[10px] uppercase tracking-wider text-slate-400 shrink-0">Codex</span>
    </div>

    ${
      existingEntry
        ? `
          <button type="button" id="ctx-open-existing-codex"
            class="w-full text-left px-2.5 py-2 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-100 font-semibold flex items-center gap-2 hover:bg-amber-500/30 transition">
            <i data-lucide="book-open" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>
            <span class="truncate">Open Codex Dossier</span>
          </button>
          ${
            field
              ? `<button type="button" id="ctx-ignore-codex-link"
                  class="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center gap-2 transition">
                  <i data-lucide="unlink-2" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
                  <span class="truncate">Ignore Link Here (add \\)</span>
                </button>`
              : ""
          }
        `
        : ""
    }

    <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 pt-1">
      Define As...
    </div>

    <div class="grid grid-cols-2 gap-1">
      ${CODEX_CATEGORIES.slice(0, 10)
        .map(
          (cat) => `
        <button type="button" data-ctx-define-cat="${cat.id}"
          class="ctx-define-cat-btn text-left px-2 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-slate-100 flex items-center gap-1.5 transition">
          <i data-lucide="${cat.icon}" class="w-3 h-3 text-amber-300 shrink-0"></i>
          <span class="truncate text-[11px]">${escapeHtml(cat.shortLabel)}</span>
        </button>
      `
        )
        .join("")}
    </div>

    <button type="button" id="ctx-define-full-modal"
      class="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-amber-200 font-semibold flex items-center justify-between transition">
      <span>Custom / Quest / More...</span>
      <span>→</span>
    </button>
  `;

  document.body.appendChild(menu);
  if (window.lucide) window.lucide.createIcons();

  menu.querySelector("#ctx-open-existing-codex")?.addEventListener("click", () => {
    hideCodexContextMenu();
    openCodexDossierModal(existingEntry);
  });

  menu.querySelector("#ctx-ignore-codex-link")?.addEventListener("click", () => {
    hideCodexContextMenu();
    escapeSelectionInField(field);
  });

  menu.querySelectorAll(".ctx-define-cat-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const catId = btn.getAttribute("data-ctx-define-cat");
      hideCodexContextMenu();
      openDefineCodexModal(selectedText, catId);
    });
  });

  menu.querySelector("#ctx-define-full-modal")?.addEventListener("click", () => {
    hideCodexContextMenu();
    openDefineCodexModal(selectedText, "event");
  });
}

/**
 * Initializes global right-click context menu, floating selection pill,
 * live Codex autocomplete, and Ctrl+Shift+C / Alt+C / Ctrl+Shift+D shortcuts.
 */
export function initCodexLinker() {
  if (codexListenersWired || typeof document === "undefined") return;
  codexListenersWired = true;

  let pointerDownField = null;

  document.addEventListener("mousedown", (e) => {
    if (
      e.target.closest("#realmforge-codex-context-menu") ||
      e.target.closest("#realmforge-codex-selection-pill") ||
      e.target.closest("#realmforge-codex-modal") ||
      e.target.closest("#realmforge-codex-autocomplete")
    ) {
      return;
    }
    hideCodexAutocomplete();
    pointerDownField = getUserWritingField(e.target);
  });

  // 0. Live Codex autocomplete while typing inside editable campaign text boxes
  document.addEventListener("input", (e) => {
    const field = getUserWritingField(e.target);
    if (!field) {
      hideCodexAutocomplete();
      return;
    }
    handleFieldAutocompleteInput(field);
  });

  document.addEventListener("focusout", (e) => {
    if (getUserWritingField(e.target)) {
      setTimeout(() => {
        if (!document.getElementById("realmforge-codex-autocomplete")?.matches(":hover")) {
          hideCodexAutocomplete();
        }
      }, 120);
    }
  });

  window.addEventListener(
    "scroll",
    () => {
      if (autocompleteState.items.length > 0) hideCodexAutocomplete();
    },
    true
  );

  // 1. Right-click on highlighted text inside an editable campaign text box
  document.addEventListener("contextmenu", (e) => {
    if (appState.currentView !== "workspace" || !appState.activeCampaign) return;
    const field = getUserWritingField(e.target);
    if (!field) return;

    const selected =
      getHighlightedTextInField(field) ||
      (field === lastCapturedField ? lastCapturedSelection : "");
    if (selected) {
      e.preventDefault();
      hideCodexAutocomplete();
      showCodexContextMenu(selected, e.clientX, e.clientY, field);
    }
  });

  // 2. Mouseup selection pill (editable campaign text boxes only)
  document.addEventListener("mouseup", (e) => {
    if (
      e.target.closest("#realmforge-codex-context-menu") ||
      e.target.closest("#realmforge-codex-selection-pill") ||
      e.target.closest("#realmforge-codex-modal") ||
      e.target.closest("#realmforge-codex-autocomplete")
    ) {
      return;
    }

    hideCodexContextMenu();

    const startedField = pointerDownField;
    pointerDownField = null;

    if (appState.currentView !== "workspace" || !appState.activeCampaign) {
      lastCapturedSelection = "";
      lastCapturedField = null;
      hideFloatingSelectionPill();
      return;
    }

    const field = getUserWritingField(e.target) || startedField;
    if (!field) {
      lastCapturedSelection = "";
      lastCapturedField = null;
      hideFloatingSelectionPill();
      return;
    }

    setTimeout(() => {
      const selected = getHighlightedTextInField(field);
      if (selected) {
        lastCapturedSelection = selected;
        lastCapturedField = field;
        hideCodexAutocomplete();
        showFloatingSelectionPill(selected, e.clientX, e.clientY, field);
      } else {
        lastCapturedSelection = "";
        lastCapturedField = null;
        hideFloatingSelectionPill();
      }
    }, 15);
  });

  // 3. Keyboard shortcuts & autocomplete navigation (editable campaign text boxes only):
  //    - ArrowUp/ArrowDown/Tab/Enter/Escape when autocomplete is open
  //    - Ctrl+Shift+C / Cmd+Shift+C / Ctrl+Shift+D / Alt+C -> Opens Define Codex modal immediately
  //    - Standard Ctrl+C / Cmd+C while text is highlighted -> Preserves native copy AND pops up the floating Define pill
  document.addEventListener("keydown", (e) => {
    if (appState.currentView !== "workspace" || !appState.activeCampaign) return;
    const field = getUserWritingField(document.activeElement);
    if (!field) return;

    // Autocomplete keyboard controls
    if (autocompleteState.items.length > 0 && autocompleteState.field === field) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        autocompleteState.activeIdx = (autocompleteState.activeIdx + 1) % autocompleteState.items.length;
        document.getElementById("realmforge-codex-autocomplete")?._repaint?.();
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        autocompleteState.activeIdx =
          (autocompleteState.activeIdx - 1 + autocompleteState.items.length) % autocompleteState.items.length;
        document.getElementById("realmforge-codex-autocomplete")?._repaint?.();
        return;
      }
      if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        applyAutocompleteSelection(autocompleteState.items[autocompleteState.activeIdx]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        hideCodexAutocomplete();
        return;
      }
    }

    const isDirectShortcut =
      ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key.toLowerCase() === "c" || e.key.toLowerCase() === "d")) ||
      (e.altKey && e.key.toLowerCase() === "c");

    if (isDirectShortcut) {
      const selected =
        getHighlightedTextInField(field) ||
        (field === lastCapturedField ? lastCapturedSelection : "");
      if (selected) {
        e.preventDefault();
        hideCodexContextMenu();
        hideFloatingSelectionPill();
        hideCodexAutocomplete();
        openDefineCodexModal(selected);
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "c") {
      const selected = getHighlightedTextInField(field);
      if (selected) {
        lastCapturedSelection = selected;
        lastCapturedField = field;
        const rect = field.getBoundingClientRect?.();
        const cx = rect ? rect.left + Math.min(rect.width / 2, 180) : window.innerWidth / 2;
        const cy = rect ? Math.max(80, rect.top + 24) : 140;
        showFloatingSelectionPill(selected, cx, cy, field);
      }
    }
  });

  // 4. Delegated click handler for inline .codex-inline-link buttons (Read-Only Tome, workspace bars & inside Dossiers)
  document.addEventListener("click", (e) => {
    const linkBtn = e.target.closest(".codex-inline-link");
    if (!linkBtn) return;
    e.preventDefault();
    e.stopPropagation();
    const codexId = linkBtn.getAttribute("data-codex-id");
    const codexName = linkBtn.getAttribute("data-codex-name") || linkBtn.textContent.trim();
    const registry = buildCodexRegistry(appState.entities);
    const found =
      registry.find((r) => r.id === codexId) ||
      findEntryByPhrase(registry, codexName);
    if (found) {
      const fromDossier = Boolean(linkBtn.closest("#realmforge-codex-modal"));
      openCodexDossierModal(found, "", { pushHistory: fromDossier });
    }
  });
}

// ============================================================================
// 4. DEFINE CODEX ENTRY MODAL (CREATES & ROUTES TO APPROPRIATE CHAPTER)
// ============================================================================

export function openDefineCodexModal(initialName = "", preselectedCategory = "key-npc") {
  let modal = document.getElementById("realmforge-codex-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-codex-modal";
    modal.className = "fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";
    document.body.appendChild(modal);
  }

  let selectedCatId = preselectedCategory || "key-npc";
  const registry = buildCodexRegistry(appState.entities);

  const renderDefineForm = () => {
    const catMeta = getCategoryMeta(selectedCatId);
    const currentInputName = modal.querySelector("#codex-define-name")?.value ?? initialName;
    const currentInputAliases = modal.querySelector("#codex-define-aliases")?.value ?? "";
    const currentInputNote = modal.querySelector("#codex-define-note")?.value ?? "";
    const duplicateMatch = findEntryByPhrase(registry, currentInputName);

    modal.innerHTML = `
      <div class="rpg-panel-ornate rounded-2xl max-w-xl w-full p-4 sm:p-6 max-h-[88vh] flex flex-col">
        <!-- Pinned Header -->
        <div class="shrink-0">
          <div class="flex items-center justify-between gap-3 mb-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="rpg-slot-small w-9 h-9 p-1 shrink-0">
                <i data-lucide="sparkles" class="w-5 h-5 text-amber-300"></i>
              </div>
              <div class="min-w-0">
                <h2 class="font-rpg-display text-base sm:text-lg font-bold text-amber-100 truncate">
                  Define Codex Entry
                </h2>
                <p class="text-[11px] text-slate-400 truncate">
                  Adds straight to <strong class="text-amber-200">${escapeHtml(catMeta.chapterLabel)}</strong> &amp; links all mentions.
                </p>
              </div>
            </div>
            <button type="button" id="close-codex-modal-btn" class="rpg-icon-btn w-7 h-7 shrink-0" title="Close">
              <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                   data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                   alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
            </button>
          </div>
          <div class="rpg-divider my-3"></div>
        </div>

        <!-- Scrollable Body -->
        <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-1">
                Codex Term / Name *
              </label>
              <input type="text" id="codex-define-name" value="${escapeHtml(currentInputName)}"
                placeholder="e.g., Queen Stira, The Sunken Vault"
                class="w-full px-3.5 py-2 rounded-lg text-sm font-bold focus:outline-none" />
            </div>
            <div>
              <label class="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                Aliases / Nicknames (Optional)
              </label>
              <input type="text" id="codex-define-aliases" value="${escapeHtml(currentInputAliases)}"
                placeholder="Comma-separated (e.g., Scarlet Queen, Stira)"
                class="w-full px-3.5 py-2 rounded-lg text-sm focus:outline-none" />
            </div>
          </div>

          ${
            duplicateMatch
              ? `
                <div class="p-3 rounded-xl bg-amber-950/70 border border-amber-500/40 text-xs text-amber-100 flex items-center justify-between gap-2">
                  <span>"${escapeHtml(duplicateMatch.name)}" is already in your Codex!</span>
                  <button type="button" id="codex-open-dup-btn" class="rpg-btn-secondary text-[11px] px-2.5 py-1 rounded shrink-0">
                    Open Dossier
                  </button>
                </div>
              `
              : ""
          }

          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-2">
              Choose Entry Type (Where It Lives in Your Tome)
            </label>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              ${CODEX_CATEGORIES.map((cat) => {
                const isSel = cat.id === selectedCatId;
                return `
                  <button type="button" data-pick-codex-cat="${cat.id}"
                    class="pick-codex-cat-btn p-2 rounded-xl border text-left transition flex items-center gap-2 ${
                      isSel
                        ? "bg-amber-500/25 border-amber-400 text-white font-bold"
                        : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                    }">
                    <i data-lucide="${cat.icon}" class="w-3.5 h-3.5 text-amber-300 shrink-0"></i>
                    <span class="text-xs truncate">${escapeHtml(cat.label)}</span>
                  </button>
                `;
              }).join("")}
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
              Quick Summary / Lore Note (Optional)
            </label>
            <textarea id="codex-define-note" rows="3"
              placeholder="${escapeHtml(catMeta.notePlaceholder || "Add initial details...")}"
              class="w-full px-3.5 py-2 rounded-lg text-sm leading-relaxed focus:outline-none">${escapeHtml(currentInputNote)}</textarea>
          </div>
        </div>

        <!-- Pinned Footer -->
        <div class="shrink-0">
          <div class="rpg-divider my-3"></div>
          <div class="flex items-center justify-between gap-2">
            <button type="button" id="cancel-codex-define-btn" class="rpg-btn-secondary px-4 py-2 text-xs font-medium rounded-lg">
              Cancel
            </button>
            <button type="button" id="confirm-codex-define-btn" class="rpg-btn-primary px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5">
              <i data-lucide="sparkles" class="w-4 h-4"></i>
              <span>Add &amp; Link Codex Entry</span>
            </button>
          </div>
        </div>
      </div>
    `;

    modal.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(modal);

    const closeModal = () => modal.classList.add("hidden");
    modal.querySelector("#close-codex-modal-btn")?.addEventListener("click", closeModal);
    modal.querySelector("#cancel-codex-define-btn")?.addEventListener("click", closeModal);

    modal.querySelector("#codex-open-dup-btn")?.addEventListener("click", () => {
      if (duplicateMatch) openCodexDossierModal(duplicateMatch);
    });

    modal.querySelectorAll(".pick-codex-cat-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedCatId = btn.getAttribute("data-pick-codex-cat");
        renderDefineForm();
      });
    });

    modal.querySelector("#confirm-codex-define-btn")?.addEventListener("click", async () => {
      const saveBtn = modal.querySelector("#confirm-codex-define-btn");
      const termName = modal.querySelector("#codex-define-name")?.value.trim() || "";
      const aliasesRaw = modal.querySelector("#codex-define-aliases")?.value.trim() || "";
      const noteText = modal.querySelector("#codex-define-note")?.value.trim() || "";
      if (!termName) return;

      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Linking to Tome...";
      }

      try {
        await createCodexEntryInChapter(appState, selectedCatId, termName, noteText, aliasesRaw);
        closeModal();
        const updatedRegistry = buildCodexRegistry(appState.entities);
        const createdEntry = updatedRegistry.find((r) => r.normName === termName.toLowerCase());
        if (createdEntry) {
          openCodexDossierModal(createdEntry, `"${termName}" was added to ${catMeta.chapterLabel} and linked across your campaign!`);
        }
      } catch (err) {
        console.error("Failed to create Codex entry:", err);
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = "Add & Link Codex Entry";
        }
      }
    });
  };

  renderDefineForm();
}

/**
 * Persists a newly defined Codex term directly into the appropriate Firestore chapter document.
 */
export async function createCodexEntryInChapter(state, categoryId, name, note = "", aliasesInput = "") {
  const entities = state.entities || [];
  const dhMode = isDaggerheart(state);
  if (aliasesInput && parseAliasList(aliasesInput).length > 0) {
    await saveCodexEntryAliases(state, name, aliasesInput);
  }

  const upsertChapter = async (type, defaultTitle, mutateFn) => {
    const existing = entities.find((e) => e.type === type);
    const sysData = JSON.parse(JSON.stringify(existing?.systemData || {}));
    mutateFn(sysData);
    if (existing && existing.id) {
      await updateEntity(existing.id, { systemData: sysData });
    } else {
      await createEntity({
        type,
        title: defaultTitle,
        content: `${defaultTitle}: ${name}`,
        systemData: sysData
      });
    }
  };

  switch (categoryId) {
    case "key-npc":
      await upsertChapter("npc", "NPCs", (d) => {
        if (!Array.isArray(d.keyNpcs)) d.keyNpcs = [];
        d.keyNpcs.push({
          name,
          imageUrl: "",
          strength: "",
          dexterity: "",
          constitution: "",
          intelligence: "",
          wisdom: "",
          charisma: "",
          dhTraits: { agility: "+0", strength: "+0", finesse: "+0", instinct: "+0", presence: "+0", knowledge: "+0" },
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
          motivation: note,
          plotHook: "",
          personality: "",
          backstory: ""
        });
      });
      break;

    case "minor-npc":
      await upsertChapter("npc", "NPCs", (d) => {
        if (!Array.isArray(d.minorNpcs)) d.minorNpcs = [];
        d.minorNpcs.push({
          name,
          imageUrl: "",
          strength: "",
          dexterity: "",
          constitution: "",
          intelligence: "",
          wisdom: "",
          charisma: "",
          dhTraits: { agility: "+0", strength: "+0", finesse: "+0", instinct: "+0", presence: "+0", knowledge: "+0" },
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
          personality: note
        });
      });
      break;

    case "pc":
      await upsertChapter("character-sheets", "Character Sheets", (d) => {
        if (!Array.isArray(d.characters)) d.characters = [];
        d.characters.push({
          characterName: name,
          imageUrl: "",
          classAndLevel: "",
          playerName: "",
          race: "",
          alignment: "",
          background: "",
          personalityTraits: dhMode ? "" : note,
          dhLevel: "1",
          dhClass: "",
          dhSubclass: "",
          dhCommunity: "",
          dhAncestry: "",
          dhEvasion: "10",
          dhArmorScore: "0",
          dhThresholdMajor: "5",
          dhThresholdSevere: "10",
          dhHpTotal: "6",
          dhStressTotal: "6",
          dhHopeCount: 2,
          dhTraits: { agility: "+0", strength: "+0", finesse: "+0", instinct: "+0", presence: "+0", knowledge: "+0" },
          dhConnectionsNotes: dhMode ? note : ""
        });
      });
      break;

    case "town":
      await upsertChapter("campaign-setting", "Campaign Setting", (d) => {
        if (!Array.isArray(d.towns)) d.towns = [];
        d.towns.push({
          name,
          keyNpcs: "",
          notableLocations: note,
          localHistory: "",
          localGovernment: "",
          laws: "",
          socialEconomic: "",
          racesLanguages: "",
          rumors: "",
          townMapUrl: ""
        });
      });
      break;

    case "kingdom":
      await upsertChapter("campaign-setting", "Campaign Setting", (d) => {
        if (!Array.isArray(d.kingdoms)) d.kingdoms = [];
        d.kingdoms.push({
          name,
          characteristics: note,
          keyNpcs: "",
          settlements: "",
          history: "",
          government: "",
          laws: "",
          socialEconomic: "",
          racesLanguages: "",
          rumors: "",
          kingdomMapUrl: ""
        });
      });
      break;

    case "market":
      await upsertChapter("campaign-setting", "Campaign Setting", (d) => {
        if (!Array.isArray(d.markets)) d.markets = [];
        d.markets.push({
          marketName: name,
          traderName: "",
          townLocation: d.towns?.[0]?.name || "",
          itemsAndPrices: note
        });
      });
      break;

    case "faction":
      await upsertChapter("faction", "Factions", (d) => {
        if (!Array.isArray(d.factions)) d.factions = [];
        d.factions.push({
          factionName: name,
          imageUrl: "",
          leader: "",
          location: "",
          alignment: "",
          motivationGoal: note,
          enemies: "",
          allies: "",
          characteristics: "",
          description: "",
          keyMembersRoles: ""
        });
      });
      break;

    case "enemy":
      await upsertChapter("enemies", "Enemies", (d) => {
        if (!Array.isArray(d.enemies)) d.enemies = [];
        d.enemies.push({
          name,
          tier: "Tier 1 (Lvl 1)",
          adversaryType: "Standard",
          battlePoints: "2",
          difficulty: "12",
          thresholdMajor: "6",
          thresholdSevere: "12",
          hitPoints: "5",
          stress: "3",
          motivesTactics: dhMode ? note : "",
          traitsDescription: note,
          actions: "",
          droppedLoot: ""
        });
      });
      break;

    case "deity":
      await upsertChapter("deities", "Deities", (d) => {
        if (!Array.isArray(d.deities)) d.deities = [];
        d.deities.push({
          name,
          alignment: "",
          imageUrl: "",
          domain: "",
          titles: "",
          characteristics: note,
          symbolTenets: "",
          templeLocations: "",
          alignedSymbols: ""
        });
      });
      break;

    case "item":
      await upsertChapter("item-list", "Item List", (d) => {
        if (!Array.isArray(d.items)) d.items = [];
        d.items.push({
          name,
          description: note,
          rarity: "Common",
          requiresAttunement: false,
          imageUrl: ""
        });
      });
      break;

    case "event":
    default:
      await upsertChapter("plot-adventures", "Plot and Adventures", (d) => {
        if (!Array.isArray(d.adventures)) d.adventures = [];
        d.adventures.push({
          title: name,
          startLocation: "",
          playerLevel: "",
          experiencePts: "",
          keyNpcs: "",
          plotHook: note,
          battlesEnemiesXp: "",
          loot: "",
          description: "",
          battleMapUrl: ""
        });
      });
      break;
  }
}

// ============================================================================
// 5. CODEX DOSSIER MODAL (VIEW DETAILS + LIVE BACKLINKS + ATLAS JUMPS + ALIASES)
// ============================================================================

let currentDossierEntry = null;

export function openCodexDossierModal(entry, bannerToast = "", options = {}) {
  if (!entry) return;

  const { pushHistory = false, popHistory = false } = options || {};
  if (pushHistory && currentDossierEntry && currentDossierEntry.id !== entry.id) {
    dossierHistoryStack.push(currentDossierEntry);
    if (dossierHistoryStack.length > 15) dossierHistoryStack.shift();
  } else if (!pushHistory && !popHistory) {
    dossierHistoryStack = [];
  }

  // Re-fetch freshest entry data from live registry when available
  const liveRegistry = buildCodexRegistry(appState.entities);
  const resolvedEntry =
    liveRegistry.find((r) => r.id === entry.id) ||
    liveRegistry.find((r) => r.normName === entry.normName) ||
    entry;
  currentDossierEntry = resolvedEntry;

  let modal = document.getElementById("realmforge-codex-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-codex-modal";
    modal.className = "fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";
    document.body.appendChild(modal);
  }

  const catMeta = getCategoryMeta(resolvedEntry.categoryId);
  const populatedFields = (resolvedEntry.fields || []).filter(
    (f) => f.value && String(f.value).trim().length > 0
  );
  const backlinks = findCodexBacklinks(resolvedEntry, appState.entities);

  // Check Interactive Atlas links (linked sub-map, pin, or route)
  const atlasDoc = appState.entities.find((e) => e.type === "interactive-atlas")?.systemData || {};
  const atlasMaps = Array.isArray(atlasDoc.maps) ? atlasDoc.maps : [];
  const atlasPins = Array.isArray(atlasDoc.pins) ? atlasDoc.pins : [];
  const atlasRoutes = Array.isArray(atlasDoc.routes) ? atlasDoc.routes : [];

  const linkedSubMap = atlasMaps.find((m) => m.linkedCodexId && m.linkedCodexId === resolvedEntry.id);
  const linkedPin = atlasPins.find((p) => p.codexId && p.codexId === resolvedEntry.id);
  const linkedRoute = atlasRoutes.find((r) => r.codexId && r.codexId === resolvedEntry.id);
  const hasAtlasAnchor = Boolean(linkedPin || linkedRoute);

  // Check Relationship Web appearances & direct connections
  const websDoc = appState.entities.find((e) => e.type === "relationship-webs")?.systemData || {};
  const allWebs = Array.isArray(websDoc.webs) ? websDoc.webs : [];
  const fullRegistry = buildCodexRegistry(appState.entities);
  const entryNorm = String(resolvedEntry.name || "").trim().toLowerCase();
  const webAppearances = [];
  allWebs.forEach((w) => {
    const wNodes = Array.isArray(w.nodes) ? w.nodes : [];
    const matched = wNodes.find(
      (n) => n.id === resolvedEntry.id || (n.name && String(n.name).trim().toLowerCase() === entryNorm)
    );
    if (!matched) return;
    const nodeNameById = new Map();
    wNodes.forEach((n) => {
      const regHit =
        fullRegistry.find((r) => r.id === n.id) ||
        (n.name ? fullRegistry.find((r) => r.normName === String(n.name).trim().toLowerCase()) : null);
      nodeNameById.set(n.id, { name: regHit?.name || n.name || "Unknown", entry: regHit || null });
    });
    const rels = (w.connections || [])
      .filter((c) => c.source === matched.id || c.target === matched.id)
      .map((c) => {
        const otherId = c.source === matched.id ? c.target : c.source;
        const other = nodeNameById.get(otherId) || { name: "Unknown", entry: null };
        return {
          direction: c.source === matched.id ? "→" : "←",
          otherName: other.name,
          otherEntry: other.entry,
          type: c.type || "ally",
          label: c.label || ""
        };
      });
    webAppearances.push({
      webId: w.id,
      webName: w.name || "Untitled Web",
      nodeId: matched.id,
      relationships: rels
    });
  });
  const primaryWebAppearance = webAppearances[0] || null;

  const aliases = Array.isArray(resolvedEntry.aliases) ? resolvedEntry.aliases : [];
  let isEditingAliases = false;

  const renderDossier = (activeToast = bannerToast) => {
    const currentAliases = Array.isArray(resolvedEntry.aliases) ? resolvedEntry.aliases : [];
    modal.innerHTML = `
      <div class="rpg-panel-ornate rounded-2xl max-w-2xl w-full p-4 sm:p-6 max-h-[88vh] flex flex-col">
        <!-- Pinned Header -->
        <div class="shrink-0">
          <div class="flex items-start justify-between gap-3 mb-2">
            <div class="flex items-start gap-3 min-w-0">
              <div class="rpg-slot-medium w-10 h-10 p-1.5 shrink-0 mt-0.5">
                <i data-lucide="${catMeta.icon}" class="w-5 h-5 text-amber-300"></i>
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  ${
                    dossierHistoryStack.length > 0
                      ? `<button type="button" id="codex-dossier-back-btn"
                          class="rpg-btn-secondary text-[11px] px-2 py-0.5 rounded-md inline-flex items-center gap-1" title="Back to previous dossier">
                          <i data-lucide="arrow-left" class="w-3 h-3"></i>
                          <span>Back</span>
                        </button>`
                      : ""
                  }
                  <h2 class="font-rpg-display text-lg sm:text-xl font-bold text-amber-100 truncate">
                    ${escapeHtml(resolvedEntry.name)}
                  </h2>
                  <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${catMeta.badgeClass}">
                    ${escapeHtml(catMeta.label)}
                  </span>
                </div>
                ${
                  resolvedEntry.subtitle
                    ? `<p class="text-xs text-amber-200/90 mt-0.5">${escapeHtml(resolvedEntry.subtitle)}</p>`
                    : ""
                }
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" id="open-codex-directory-from-dossier"
                class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg">
                All Codex
              </button>
              <button type="button" id="close-codex-dossier-btn" class="rpg-icon-btn w-7 h-7" title="Close">
                <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                     data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                     alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
              </button>
            </div>
          </div>
          <div class="rpg-divider my-3"></div>
        </div>

        <!-- Scrollable Dossier Content -->
        <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 space-y-4">
          ${
            activeToast
              ? `<div class="p-3 rounded-xl bg-emerald-950/75 border border-emerald-600/50 text-emerald-200 text-xs flex items-center gap-2">
                  <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0 text-emerald-400"></i>
                  <span>${escapeHtml(activeToast)}</span>
                </div>`
              : ""
          }

          ${
            linkedSubMap || hasAtlasAnchor || primaryWebAppearance
              ? `<div class="flex flex-wrap items-center gap-2">
                  ${
                    linkedSubMap
                      ? `<button type="button" id="codex-enter-submap-btn"
                          class="flex-1 min-w-[200px] py-2.5 px-3.5 rounded-xl bg-emerald-900/75 hover:bg-emerald-800/85 border border-emerald-500/60 text-emerald-50 text-xs font-bold flex items-center justify-center gap-2 transition shadow-md">
                          <i data-lucide="map" class="w-4 h-4 text-emerald-300 shrink-0"></i>
                          <span class="truncate">Enter Local Map: ${escapeHtml(linkedSubMap.name)}</span>
                        </button>`
                      : ""
                  }
                  ${
                    hasAtlasAnchor
                      ? `<button type="button" id="codex-view-on-atlas-btn"
                          class="${linkedSubMap ? "" : "flex-1"} py-2.5 px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-100 text-xs font-bold flex items-center justify-center gap-2 transition">
                          <i data-lucide="map-pin" class="w-4 h-4 text-amber-300 shrink-0"></i>
                          <span>View on Atlas</span>
                        </button>`
                      : ""
                  }
                  ${
                    primaryWebAppearance
                      ? `<button type="button" id="codex-view-on-web-btn"
                          class="${linkedSubMap || hasAtlasAnchor ? "" : "flex-1"} py-2.5 px-3.5 rounded-xl bg-indigo-900/65 hover:bg-indigo-800/75 border border-indigo-400/50 text-indigo-100 text-xs font-bold flex items-center justify-center gap-2 transition">
                          <i data-lucide="network" class="w-4 h-4 text-indigo-300 shrink-0"></i>
                          <span>View on Web${webAppearances.length > 1 ? ` (${webAppearances.length})` : ""}</span>
                        </button>`
                      : ""
                  }
                </div>`
              : ""
          }

          <!-- Aliases / Nicknames Row -->
          <div class="bg-slate-950/55 border border-slate-800/80 rounded-xl px-3.5 py-2.5">
            ${
              isEditingAliases
                ? `<div class="space-y-2">
                    <label class="block text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      Aliases / Nicknames (comma-separated — all auto-link to this entry)
                    </label>
                    <div class="flex flex-col sm:flex-row gap-2">
                      <input type="text" id="codex-dossier-aliases-input" value="${escapeHtml(currentAliases.join(", "))}"
                        placeholder="e.g., The Scarlet Queen, Lady Stira"
                        class="flex-1 px-3 py-1.5 rounded-lg text-xs focus:outline-none" />
                      <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" id="codex-dossier-aliases-cancel" class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg">Cancel</button>
                        <button type="button" id="codex-dossier-aliases-save" class="rpg-btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold">Save</button>
                      </div>
                    </div>
                  </div>`
                : `<div class="flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-1.5 flex-wrap text-xs min-w-0">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">Aliases:</span>
                      ${
                        currentAliases.length > 0
                          ? currentAliases
                              .map(
                                (al) =>
                                  `<span class="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-amber-200/90 text-[11px]">${escapeHtml(al)}</span>`
                              )
                              .join("")
                          : `<span class="text-[11px] text-slate-500 italic">None added</span>`
                      }
                    </div>
                    <button type="button" id="codex-dossier-edit-aliases-btn"
                      class="text-[11px] text-amber-300 hover:underline font-semibold shrink-0">
                      ${currentAliases.length > 0 ? "Edit Aliases" : "+ Add Aliases"}
                    </button>
                  </div>`
            }
          </div>

          ${
            resolvedEntry.imageUrl
              ? `<div class="text-center bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                  <img src="${escapeHtml(resolvedEntry.imageUrl)}" alt="${escapeHtml(resolvedEntry.name)}"
                    class="max-h-60 mx-auto rounded-lg border border-slate-700 object-contain"
                    onerror="this.parentElement.style.display='none'" />
                </div>`
              : ""
          }

          ${
            populatedFields.length === 0
              ? `<div class="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-300">
                  No detailed notes have been written for <strong>${escapeHtml(resolvedEntry.name)}</strong> yet. Click <strong>Edit in Chapter Sheet ↗</strong> below to flesh out their full profile!
                </div>`
              : `<div class="space-y-3">
                  ${populatedFields
                    .map(
                      (f) => `
                    <div class="bg-slate-950/65 border border-slate-800 rounded-xl p-3.5 space-y-1">
                      <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                        ${escapeHtml(f.label)}
                      </div>
                      <div class="text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-line">
                        ${linkifyHtmlWithCodex(escapeHtml(String(f.value).trim()), appState.entities, { excludeId: resolvedEntry.id })}
                      </div>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
          }

          <!-- Cross-App Backlinks ("Mentioned In") -->
          ${
            webAppearances.length > 0
              ? `<div class="bg-slate-950/65 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                      <i data-lucide="network" class="w-3.5 h-3.5"></i>
                      <span>Relationship Web Ties</span>
                    </span>
                  </div>
                  <div class="space-y-2">
                    ${webAppearances
                      .map(
                        (wa) => `
                        <div class="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1.5">
                          <div class="flex items-center justify-between gap-2">
                            <span class="text-xs font-bold text-amber-200">${escapeHtml(wa.webName)}</span>
                            <button type="button" data-open-web-id="${escapeHtml(wa.webId)}"
                              class="codex-web-jump-btn text-[11px] text-amber-300 hover:underline font-semibold shrink-0">
                              Open Web ↗
                            </button>
                          </div>
                          ${
                            wa.relationships.length === 0
                              ? `<p class="text-[11px] text-slate-400 italic">Placed on this web (no direct links yet).</p>`
                              : `<div class="flex flex-wrap gap-1.5">
                                  ${wa.relationships
                                    .map((rel) => {
                                      const pillTone =
                                        rel.type === "enemy"
                                          ? "border-rose-500/45 text-rose-200 bg-rose-950/60"
                                          : rel.type === "debt"
                                          ? "border-amber-500/45 text-amber-200 bg-amber-950/60"
                                          : rel.type === "blood"
                                          ? "border-purple-500/45 text-purple-200 bg-purple-950/60"
                                          : rel.type === "affiliated"
                                          ? "border-slate-600/60 text-slate-200 bg-slate-800/70"
                                          : "border-emerald-500/45 text-emerald-200 bg-emerald-950/60";
                                      const partnerHtml = rel.otherEntry
                                        ? `<button type="button" data-codex-id="${escapeHtml(
                                            rel.otherEntry.id
                                          )}" data-codex-name="${escapeHtml(
                                            rel.otherEntry.name
                                          )}" class="codex-inline-link underline font-semibold">${escapeHtml(
                                            rel.otherName
                                          )}</button>`
                                        : `<span class="font-semibold">${escapeHtml(rel.otherName)}</span>`;
                                      return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${pillTone}">
                                        <span>${rel.direction}</span>
                                        ${partnerHtml}
                                        <span class="opacity-80">(${escapeHtml(rel.label || rel.type)})</span>
                                      </span>`;
                                    })
                                    .join("")}
                                </div>`
                          }
                        </div>
                      `
                      )
                      .join("")}
                  </div>
                </div>`
              : ""
          }

          <div class="bg-slate-950/65 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                <i data-lucide="link" class="w-3.5 h-3.5"></i>
                <span>Linked Mentions Across Campaign (${backlinks.length})</span>
              </span>
            </div>

            ${
              backlinks.length === 0
                ? `<p class="text-xs text-slate-400">Mention "${escapeHtml(resolvedEntry.name)}" anywhere in your notes, quests, or session logs and it will automatically link here.</p>`
                : `<div class="space-y-2">
                    ${backlinks
                      .map(
                        (bl) => `
                      <div class="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 flex items-start justify-between gap-2.5">
                        <div class="min-w-0">
                          <div class="text-xs font-bold text-amber-200">${escapeHtml(bl.chapterLabel)}</div>
                          <p class="text-[11px] text-slate-300 mt-0.5 leading-relaxed">${escapeHtml(bl.snippet)}</p>
                        </div>
                        <button type="button" data-jump-chap="${bl.chapterId}" data-jump-sec="${bl.sectionId}"
                          class="codex-jump-btn text-[11px] text-amber-300 hover:underline shrink-0 font-semibold">
                          Go ↗
                        </button>
                      </div>
                    `
                      )
                      .join("")}
                  </div>`
            }
          </div>
        </div>

        <!-- Pinned Footer -->
        <div class="shrink-0">
          <div class="rpg-divider my-3"></div>
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <button type="button" id="close-codex-dossier-footer-btn" class="rpg-btn-secondary px-4 py-2 text-xs font-medium rounded-lg">
              Close
            </button>
            <button type="button" data-jump-chap="${catMeta.chapterId}" data-jump-sec="${catMeta.sectionId}"
              class="codex-jump-btn rpg-btn-primary px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5">
              <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
              <span>Edit in ${escapeHtml(catMeta.chapterLabel.split("›")[0].trim())} ↗</span>
            </button>
          </div>
        </div>
      </div>
    `;

    modal.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(modal);

    const closeModal = () => {
      modal.classList.add("hidden");
      dossierHistoryStack = [];
      currentDossierEntry = null;
    };
    modal.querySelector("#close-codex-dossier-btn")?.addEventListener("click", closeModal);
    modal.querySelector("#close-codex-dossier-footer-btn")?.addEventListener("click", closeModal);
    modal.querySelector("#open-codex-directory-from-dossier")?.addEventListener("click", () => {
      dossierHistoryStack = [];
      currentDossierEntry = null;
      openCodexDirectoryModal();
    });

    modal.querySelector("#codex-dossier-back-btn")?.addEventListener("click", () => {
      const prev = dossierHistoryStack.pop();
      if (prev) {
        openCodexDossierModal(prev, "", { popHistory: true });
      }
    });

    modal.querySelector("#codex-enter-submap-btn")?.addEventListener("click", () => {
      if (!linkedSubMap) return;
      closeModal();
      if (codexAtlasHandlers.onSwitchAtlasMap) {
        codexAtlasHandlers.onSwitchAtlasMap(linkedSubMap.id);
      } else if (codexNavCallback) {
        codexNavCallback("campaign-setting", "interactive-atlas");
      }
    });

    modal.querySelector("#codex-view-on-atlas-btn")?.addEventListener("click", () => {
      closeModal();
      if (codexAtlasHandlers.onViewOnAtlas) {
        codexAtlasHandlers.onViewOnAtlas({
          codexId: resolvedEntry.id,
          mapId: linkedPin?.mapId || linkedRoute?.mapId || null,
          pinId: linkedPin?.id || null,
          routeId: linkedRoute?.id || null
        });
      } else if (codexNavCallback) {
        codexNavCallback("campaign-setting", "interactive-atlas");
      }
    });

    const jumpToWeb = (targetWebId) => {
      closeModal();
      if (codexWebHandlers.onViewOnWeb) {
        codexWebHandlers.onViewOnWeb({
          webId: targetWebId || primaryWebAppearance?.webId || null,
          codexId: resolvedEntry.id
        });
      } else if (codexNavCallback) {
        codexNavCallback("faction", "relationship-web");
      }
    };

    modal.querySelector("#codex-view-on-web-btn")?.addEventListener("click", () => {
      jumpToWeb(primaryWebAppearance?.webId || null);
    });

    modal.querySelectorAll(".codex-web-jump-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        jumpToWeb(btn.getAttribute("data-open-web-id"));
      });
    });

    modal.querySelector("#codex-dossier-edit-aliases-btn")?.addEventListener("click", () => {
      isEditingAliases = true;
      renderDossier("");
      modal.querySelector("#codex-dossier-aliases-input")?.focus();
    });

    modal.querySelector("#codex-dossier-aliases-cancel")?.addEventListener("click", () => {
      isEditingAliases = false;
      renderDossier("");
    });

    modal.querySelector("#codex-dossier-aliases-save")?.addEventListener("click", async () => {
      const val = modal.querySelector("#codex-dossier-aliases-input")?.value || "";
      const saveBtn = modal.querySelector("#codex-dossier-aliases-save");
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
      }
      try {
        const nextAliases = await saveCodexEntryAliases(appState, resolvedEntry.name, val);
        resolvedEntry.aliases = nextAliases;
        isEditingAliases = false;
        renderDossier(
          nextAliases.length > 0
            ? `Saved ${nextAliases.length} alias${nextAliases.length === 1 ? "" : "es"} for "${resolvedEntry.name}".`
            : `Cleared aliases for "${resolvedEntry.name}".`
        );
      } catch (err) {
        console.error("Failed to save Codex aliases:", err);
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = "Save";
        }
      }
    });

    modal.querySelectorAll(".codex-jump-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chapId = btn.getAttribute("data-jump-chap");
        const secId = btn.getAttribute("data-jump-sec");
        closeModal();
        if (codexNavCallback && chapId) {
          codexNavCallback(chapId, secId);
        }
      });
    });
  };

  renderDossier(bannerToast);
}

// ============================================================================
// 6. FULL CODEX DIRECTORY MODAL (COLLAPSIBLE FOLDERS, PORTRAITS & SEARCH)
// ============================================================================

export function openCodexDirectoryModal() {
  let modal = document.getElementById("realmforge-codex-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-codex-modal";
    modal.className = "fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";
    document.body.appendChild(modal);
  }

  const registry = buildCodexRegistry(appState.entities);
  const atlasDoc = appState.entities.find((e) => e.type === "interactive-atlas")?.systemData || {};
  const pinnedCodexIds = new Set(
    [
      ...(atlasDoc.pins || []).map((p) => p.codexId),
      ...(atlasDoc.maps || []).map((m) => m.linkedCodexId),
      ...(atlasDoc.routes || []).map((r) => r.codexId)
    ].filter(Boolean)
  );

  // If the campaign is large (> 18 entries), start folders collapsed on first open for calm scanning
  if (!directoryCollapseInitialized) {
    directoryCollapseInitialized = true;
    if (registry.length > 18) {
      CODEX_CATEGORIES.forEach((c) => directoryCollapsedCategories.add(c.id));
    }
  }

  const renderEntryCard = (item) => {
    const cat = getCategoryMeta(item.categoryId);
    const isPinned = pinnedCodexIds.has(item.id);
    const aliases = Array.isArray(item.aliases) ? item.aliases : [];
    return `
      <button type="button" data-open-codex-entry="${escapeHtml(item.id)}"
        class="open-codex-entry-card text-left p-2.5 sm:p-3 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-amber-400/60 transition flex items-center gap-2.5">
        ${
          item.imageUrl
            ? `<div class="w-11 h-11 rounded-lg overflow-hidden border border-slate-700/80 bg-slate-900 shrink-0">
                <img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.name)}" loading="lazy"
                  class="w-full h-full object-cover object-top" onerror="this.parentElement.style.display='none'" />
              </div>`
            : `<div class="w-9 h-9 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-center shrink-0">
                <i data-lucide="${cat.icon}" class="w-4 h-4 text-amber-300/85"></i>
              </div>`
        }
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-xs sm:text-sm font-bold text-white truncate">${escapeHtml(item.name)}</span>
            ${
              isPinned
                ? `<span class="text-amber-300 shrink-0" title="Linked on Interactive Atlas"><i data-lucide="map-pin" class="w-3 h-3"></i></span>`
                : ""
            }
          </div>
          ${
            item.subtitle
              ? `<p class="text-[11px] text-slate-400 truncate mt-0.5">${escapeHtml(item.subtitle)}</p>`
              : ""
          }
          ${
            aliases.length > 0
              ? `<p class="text-[10px] text-amber-300/75 truncate mt-0.5">aka ${escapeHtml(aliases.join(", "))}</p>`
              : ""
          }
        </div>
        <i data-lucide="chevron-right" class="w-4 h-4 text-slate-500 shrink-0"></i>
      </button>
    `;
  };

  const renderDirectory = () => {
    const q = activeDirectorySearch.trim().toLowerCase();
    const filtered = registry.filter((item) => {
      const matchesCat = activeDirectoryFilter === "all" || item.categoryId === activeDirectoryFilter;
      const matchesText =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(q)) ||
        (item.aliases || []).some((al) => al.toLowerCase().includes(q));
      return matchesCat && matchesText;
    });

    const groupedFolders = CODEX_CATEGORIES.map((cat) => ({
      cat,
      items: filtered
        .filter((item) => item.categoryId === cat.id)
        .sort((a, b) => a.name.localeCompare(b.name))
    })).filter((g) => g.items.length > 0);

    const anyExpanded = groupedFolders.some((g) => !directoryCollapsedCategories.has(g.cat.id));

    modal.innerHTML = `
      <div class="rpg-panel-ornate rounded-2xl max-w-3xl w-full p-4 sm:p-6 max-h-[88vh] flex flex-col">
        <!-- Pinned Header -->
        <div class="shrink-0">
          <div class="flex items-center justify-between gap-3 mb-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="rpg-slot-small w-9 h-9 p-1 shrink-0">
                <i data-lucide="book-marked" class="w-5 h-5 text-amber-300"></i>
              </div>
              <div class="min-w-0">
                <h2 class="font-rpg-display text-base sm:text-lg font-bold text-amber-100 truncate">
                  Campaign Codex (${registry.length} Entries)
                </h2>
                <p class="text-[11px] text-slate-400 truncate">
                  Type 3+ letters in any text box for autocomplete, or highlight text to define &amp; link.
                </p>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" id="codex-dir-new-btn" class="rpg-btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold">
                + New Entry
              </button>
              <button type="button" id="close-codex-dir-btn" class="rpg-icon-btn w-7 h-7" title="Close">
                <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                     data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                     alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
              </button>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row gap-2 mt-3">
            <input type="text" id="codex-dir-search-input" value="${escapeHtml(activeDirectorySearch)}"
              placeholder="Search names, aliases, locations, factions..."
              class="flex-1 px-3 py-1.5 rounded-lg text-xs focus:outline-none" />
            <div class="flex items-center gap-2">
              <select id="codex-dir-cat-select" class="flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs focus:outline-none">
                <option value="all" ${activeDirectoryFilter === "all" ? "selected" : ""}>All Categories (${registry.length})</option>
                ${CODEX_CATEGORIES.map((c) => {
                  const cnt = registry.filter((r) => r.categoryId === c.id).length;
                  return `<option value="${c.id}" ${activeDirectoryFilter === c.id ? "selected" : ""}>${escapeHtml(c.label)} (${cnt})</option>`;
                }).join("")}
              </select>
              ${
                activeDirectoryFilter === "all" && groupedFolders.length > 1 && !q
                  ? `<button type="button" id="codex-dir-toggle-all-btn" class="rpg-btn-secondary text-[11px] px-2.5 py-1.5 rounded-lg shrink-0">
                      ${anyExpanded ? "Collapse All" : "Expand All"}
                    </button>`
                  : ""
              }
            </div>
          </div>

          <div class="rpg-divider my-3"></div>
        </div>

        <!-- Scrollable Collapsible Category Folders / Entries Grid -->
        <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 space-y-3">
          ${
            filtered.length === 0
              ? `<div class="text-center py-12 text-xs text-slate-400">
                  No matching Codex entries found. Highlight any name in a text box or click <strong>+ New Entry</strong> to add one!
                </div>`
              : activeDirectoryFilter !== "all"
              ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  ${filtered
                    .slice()
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map(renderEntryCard)
                    .join("")}
                </div>`
              : groupedFolders
                  .map(({ cat, items }) => {
                    const isOpen = Boolean(q) || !directoryCollapsedCategories.has(cat.id);
                    return `
                      <div class="rounded-xl border border-slate-800/90 bg-slate-950/45 overflow-hidden">
                        <button type="button" data-toggle-codex-folder="${cat.id}"
                          class="codex-folder-toggle w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-900/75 hover:bg-slate-900 transition text-left">
                          <span class="flex items-center gap-2 min-w-0">
                            <i data-lucide="${cat.icon}" class="w-4 h-4 text-amber-300 shrink-0"></i>
                            <span class="font-rpg-display text-xs sm:text-sm font-bold text-amber-100 truncate">${escapeHtml(cat.label)}</span>
                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-950/80 border border-slate-700 text-slate-300">${items.length}</span>
                          </span>
                          <i data-lucide="chevron-down" class="w-4 h-4 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}"></i>
                        </button>
                        <div class="${isOpen ? "" : "hidden"} p-2.5 sm:p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-t border-slate-800/70">
                          ${items.map(renderEntryCard).join("")}
                        </div>
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>
    `;

    modal.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(modal);

    modal.querySelector("#close-codex-dir-btn")?.addEventListener("click", () => {
      modal.classList.add("hidden");
    });

    modal.querySelector("#codex-dir-new-btn")?.addEventListener("click", () => {
      openDefineCodexModal("");
    });

    modal.querySelector("#codex-dir-toggle-all-btn")?.addEventListener("click", () => {
      if (anyExpanded) {
        groupedFolders.forEach((g) => directoryCollapsedCategories.add(g.cat.id));
      } else {
        directoryCollapsedCategories.clear();
      }
      renderDirectory();
    });

    modal.querySelectorAll(".codex-folder-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const catId = btn.getAttribute("data-toggle-codex-folder");
        if (!catId) return;
        if (directoryCollapsedCategories.has(catId)) {
          directoryCollapsedCategories.delete(catId);
        } else {
          directoryCollapsedCategories.add(catId);
        }
        renderDirectory();
      });
    });

    modal.querySelector("#codex-dir-search-input")?.addEventListener("input", (e) => {
      activeDirectorySearch = e.target.value;
      renderDirectory();
      const inp = modal.querySelector("#codex-dir-search-input");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });

    modal.querySelector("#codex-dir-cat-select")?.addEventListener("change", (e) => {
      activeDirectoryFilter = e.target.value;
      renderDirectory();
    });

    modal.querySelectorAll(".open-codex-entry-card").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-open-codex-entry");
        const target = registry.find((r) => r.id === id);
        if (target) openCodexDossierModal(target);
      });
    });
  };

  renderDirectory();
}

// ============================================================================
// 7. AUTOMATIC LINKING IN WORKSPACE CARDS, DOSSIERS & READ-ONLY HTML
// ============================================================================

function escapeRegexChars(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildMultiTermRegex(terms = []) {
  const patterns = terms
    .map((t) => String(t || "").trim())
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegexChars);
  if (patterns.length === 0) return null;
  // Negative lookbehind skips \escaped occurrences as well as mid-word matches
  return new RegExp(`(?<![\\\\A-Za-z0-9_])(${patterns.join("|")})(?![A-Za-z0-9_])`, "i");
}

function buildGlobalSearchTermsRegex(searchTerms = []) {
  const patterns = searchTerms.map((t) => escapeRegexChars(t.term)).filter(Boolean);
  if (patterns.length === 0) return null;
  // Captures optional leading backslash so \Word renders cleanly as unlinked "Word"
  return new RegExp(`(\\\\?)(?<![A-Za-z0-9_])(${patterns.join("|")})(?![A-Za-z0-9_])`, "gi");
}

/**
 * Enhances the active campaign workspace by scanning textareas/inputs inside
 * chapter cards and injecting clickable Codex Mention pills whenever defined
 * Codex entries (or their aliases) appear unescaped in the text.
 */
export function enhanceCodexLinksInWorkspace(root = document.body, state = appState) {
  if (!root || state.currentView !== "workspace" || !state.activeCampaign) return;
  const pane = root.querySelector("#chapter-main-pane");
  if (!pane) return;

  const registry = buildCodexRegistry(state.entities);
  if (registry.length === 0) return;

  const compiled = registry
    .map((entry) => ({
      entry,
      regex: buildMultiTermRegex([entry.name, ...(entry.aliases || [])])
    }))
    .filter((c) => Boolean(c.regex));

  // Scan major form cards inside #chapter-main-pane
  const cards = pane.querySelectorAll(".bg-slate-950\\/60, .bg-slate-950\\/50");
  cards.forEach((card) => {
    const fields = card.querySelectorAll("textarea, input[type='text']");
    if (fields.length === 0) return;

    const combinedText = Array.from(fields)
      .map((f) => f.value || "")
      .join("\n");

    const matches = [];
    compiled.forEach(({ entry, regex }) => {
      if (regex.test(combinedText)) {
        matches.push(entry);
      }
    });

    const sig = matches.map((m) => m.id).join(",");
    const existingBar = card.querySelector(":scope > .codex-mentions-bar");

    if (matches.length === 0) {
      if (existingBar) existingBar.remove();
      return;
    }

    if (existingBar && existingBar.dataset.codexSig === sig) {
      return;
    }

    const bar = existingBar || document.createElement("div");
    bar.className =
      "codex-mentions-bar mt-3 pt-2.5 border-t border-slate-800/70 flex items-center gap-1.5 flex-wrap";
    bar.dataset.codexSig = sig;

    bar.innerHTML = `
      <span class="text-[10px] font-bold uppercase tracking-wider text-amber-300/90 flex items-center gap-1 mr-1">
        <i data-lucide="link" class="w-3 h-3"></i>
        <span>Codex Links:</span>
      </span>
      ${matches
        .map((m) => {
          const cat = getCategoryMeta(m.categoryId);
          return `
            <button type="button" data-codex-id="${escapeHtml(m.id)}" data-codex-name="${escapeHtml(m.name)}"
              class="codex-inline-link inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${cat.badgeClass} hover:brightness-110 transition">
              <span>${escapeHtml(m.name)}</span>
              <span class="opacity-75 text-[9px]">• ${escapeHtml(cat.shortLabel)}</span>
            </button>
          `;
        })
        .join("")}
    `;

    if (!existingBar) {
      card.appendChild(bar);
    }
  });
}

/**
 * Safely linkifies all text nodes inside an HTML string (Read-Only Campaign Tome
 * and Codex Dossiers) so every mention of a Codex entry or alias becomes a clickable
 * button—respecting \escaped words and optional self-link exclusion.
 */
export function linkifyHtmlWithCodex(htmlString, entities = [], options = {}) {
  if (!htmlString || typeof document === "undefined") return htmlString;
  const { excludeId = null } = options || {};
  const registry = buildCodexRegistry(entities);
  if (registry.length === 0) return htmlString;

  const searchTerms = getCodexSearchTerms(registry);
  const globalRegex = buildGlobalSearchTermsRegex(searchTerms);
  if (!globalRegex) return htmlString;

  const lookup = new Map();
  searchTerms.forEach((item) => lookup.set(item.normTerm, item.entry));

  const template = document.createElement("template");
  template.innerHTML = htmlString;

  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT, null);
  const textNodes = [];
  let node = walker.nextNode();
  while (node) {
    const parentTag = node.parentElement?.tagName;
    if (parentTag && !["SCRIPT", "STYLE", "BUTTON", "A", "INPUT", "TEXTAREA"].includes(parentTag)) {
      textNodes.push(node);
    }
    node = walker.nextNode();
  }

  textNodes.forEach((txtNode) => {
    const val = txtNode.nodeValue;
    if (!val || !globalRegex.test(val)) return;
    globalRegex.lastIndex = 0;

    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    let match;

    while ((match = globalRegex.exec(val)) !== null) {
      const backslash = match[1];
      const matchedStr = match[2];
      const entry = lookup.get(matchedStr.toLowerCase());
      if (!entry) continue;

      if (match.index > lastIdx) {
        frag.appendChild(document.createTextNode(val.slice(lastIdx, match.index)));
      }

      if (backslash === "\\" || (excludeId && entry.id === excludeId)) {
        // Strip leading escape backslash and keep as plain text
        frag.appendChild(document.createTextNode(matchedStr));
      } else {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "codex-inline-link";
        btn.setAttribute("data-codex-id", entry.id);
        btn.setAttribute("data-codex-name", entry.name);
        btn.title =
          matchedStr.toLowerCase() !== entry.normName
            ? `Open Codex: ${entry.name} (via "${matchedStr}")`
            : `Open Codex: ${entry.name}`;
        btn.textContent = matchedStr;
        frag.appendChild(btn);
      }

      lastIdx = match.index + match[0].length;
    }

    if (lastIdx > 0) {
      if (lastIdx < val.length) {
        frag.appendChild(document.createTextNode(val.slice(lastIdx)));
      }
      txtNode.parentNode.replaceChild(frag, txtNode);
    }
  });

  return template.innerHTML;
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
