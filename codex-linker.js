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
import {
  normalizeSettingHierarchy,
  formatLocationPathString,
  createBlankWorld,
  createBlankRegion,
  createBlankKingdom,
  createBlankTown,
  createBlankDistrict,
  createBlankMarket
} from "./chapter-setting.js";
import {
  getTimelineCategoryMeta,
  createBlankTimelineEvent,
  getAllTimelineEntries,
  getEventsInAge,
  getAgesForEvent,
  formatEventDateRange,
  normalizeDatePart,
  renderEventDateFormHtml,
  wireCopyStartDateButtons
} from "./timeline-utils.js";
import {
  openCreateEntityBookmarkModal,
  getCampaignBookmarks,
  formatBookmarkDateStamp
} from "./ui-bookmarks.js";
import {
  getCampaignNotes,
  openCreateEntityNoteModal,
  navigateToNoteSpot,
  hasPinnedSpot,
  formatNotePinnedBreadcrumb
} from "./ui-notes.js";
import {
  categoryIdToEditorKind,
  resolveCodexSource,
  renderCategoryFieldsHtml,
  renderCodexInlineEditFormHtml,
  wireCodexInlineEditForm,
  collectCategoryFieldsFromDom,
  saveCodexInlineEditForm,
  deleteCodexSourceRecord
} from "./codex-editor.js";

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
    id: "world",
    label: "World / Plane",
    shortLabel: "World",
    icon: "globe",
    badgeClass: "bg-indigo-950/85 text-indigo-200 border-indigo-600/50",
    chapterId: "campaign-setting",
    sectionId: "worlds",
    chapterLabel: "Atlas & Realms › Worlds",
    notePlaceholder: "Planetary traits, climate, era, magic, or current global events..."
  },
  {
    id: "region",
    label: "Region / Continent",
    shortLabel: "Region",
    icon: "mountain",
    badgeClass: "bg-indigo-950/85 text-indigo-200 border-indigo-600/50",
    chapterId: "campaign-setting",
    sectionId: "regions",
    chapterLabel: "Atlas & Realms › Regions & Continents",
    notePlaceholder: "Climate, terrain, hazards, travel routes, or regional wonders..."
  },
  {
    id: "kingdom",
    label: "Realm / Kingdom",
    shortLabel: "Kingdom",
    icon: "castle",
    badgeClass: "bg-indigo-950/85 text-indigo-200 border-indigo-600/50",
    chapterId: "campaign-setting",
    sectionId: "kingdoms",
    chapterLabel: "Atlas & Realms › Realms & Kingdoms",
    notePlaceholder: "Capital, terrain, ruler, laws, or regional conflict..."
  },
  {
    id: "town",
    label: "City / Settlement",
    shortLabel: "Settlement",
    icon: "building-2",
    badgeClass: "bg-indigo-950/85 text-indigo-200 border-indigo-600/50",
    chapterId: "campaign-setting",
    sectionId: "towns",
    chapterLabel: "Atlas & Realms › Cities & Settlements",
    notePlaceholder: "Atmosphere, notable landmarks, leadership, or local rumors..."
  },
  {
    id: "district",
    label: "District / Landmark",
    shortLabel: "District",
    icon: "signpost",
    badgeClass: "bg-indigo-950/85 text-indigo-200 border-indigo-600/50",
    chapterId: "campaign-setting",
    sectionId: "districts",
    chapterLabel: "Atlas & Realms › Districts & Landmarks",
    notePlaceholder: "Ward atmosphere, dungeon hazards, factions, or secrets..."
  },
  {
    id: "market",
    label: "Street / Building / Tavern",
    shortLabel: "Street / Tavern",
    icon: "store",
    badgeClass: "bg-amber-950/85 text-amber-200 border-amber-600/50",
    chapterId: "campaign-setting",
    sectionId: "markets",
    chapterLabel: "Atlas & Realms › Streets & Buildings",
    notePlaceholder: "Proprietor, atmosphere, street address, or wares and prices..."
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
    label: "Event / Age",
    shortLabel: "Event / Age",
    icon: "calendar-clock",
    badgeClass: "bg-orange-950/85 text-orange-200 border-orange-600/50",
    chapterId: "plot-adventures",
    sectionId: "timeline",
    chapterLabel: "Premise & Story Arcs › Interactive Timeline",
    notePlaceholder: "What happened, key figures involved, and how it shaped your world..."
  },
  {
    id: "note",
    label: "GM Note",
    shortLabel: "Note",
    icon: "sticky-note",
    badgeClass: "bg-emerald-950/85 text-emerald-200 border-emerald-500/50",
    chapterId: "",
    sectionId: "",
    chapterLabel: "GM Field Notes",
    notePlaceholder: "Write personal longer GM notes, brainstorms, secrets, or prep thoughts..."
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
      sectionId: "worlds",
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
let codexTimelineHandlers = {
  onViewOnTimeline: null,
  onEditTimelineEvent: null,
  onCodexMutated: null
};
let lastCapturedSelection = "";
let lastCapturedField = null;
let codexListenersWired = false;
let activeDirectoryFilter = "all";
let activeDirectorySearch = "";
let activeDirectoryTags = new Set();
let isTagFilterDrawerOpen = false;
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

/**
 * Registers Interactive Timeline & live workspace refresh handlers from ui-campaign.js.
 */
export function setCodexTimelineHandlers({
  onViewOnTimeline = null,
  onEditTimelineEvent = null,
  onCodexMutated = null
} = {}) {
  codexTimelineHandlers = {
    onViewOnTimeline: typeof onViewOnTimeline === "function" ? onViewOnTimeline : null,
    onEditTimelineEvent: typeof onEditTimelineEvent === "function" ? onEditTimelineEvent : null,
    onCodexMutated: typeof onCodexMutated === "function" ? onCodexMutated : null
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

function getCodexImagesMap(entities = []) {
  const meta = entities.find((e) => e.type === "codex-meta")?.systemData || {};
  return meta.imagesByKey && typeof meta.imagesByKey === "object" ? meta.imagesByKey : {};
}

function getCodexTagsMap(entities = []) {
  const meta = entities.find((e) => e.type === "codex-meta")?.systemData || {};
  return meta.tagsByKey && typeof meta.tagsByKey === "object" ? meta.tagsByKey : {};
}

async function upsertCodexMeta(state, mutatorFn) {
  const existing = (state.entities || []).find((e) => e.type === "codex-meta");
  const nextMeta = JSON.parse(JSON.stringify(existing?.systemData || {}));
  mutatorFn(nextMeta);
  if (existing && existing.id) {
    await updateEntity(existing.id, { systemData: nextMeta });
  } else {
    await createEntity({
      type: "codex-meta",
      title: "Codex Metadata",
      content: "Codex entry aliases, tags, images, and linking preferences",
      systemData: nextMeta
    });
  }
}

async function saveCodexEntryAliases(state, entryName, aliasesInput) {
  const normKey = String(entryName || "").trim().toLowerCase();
  if (!normKey) return [];
  const cleaned = parseAliasList(aliasesInput).filter((a) => a.toLowerCase() !== normKey);
  await upsertCodexMeta(state, (nextMeta) => {
    if (!nextMeta.aliasesByKey || typeof nextMeta.aliasesByKey !== "object") {
      nextMeta.aliasesByKey = {};
    }
    if (cleaned.length > 0) {
      nextMeta.aliasesByKey[normKey] = cleaned;
    } else {
      delete nextMeta.aliasesByKey[normKey];
    }
  });
  return cleaned;
}

async function saveCodexEntryTags(state, entryName, tagsInput) {
  const normKey = String(entryName || "").trim().toLowerCase();
  if (!normKey) return [];
  const cleaned = parseAliasList(tagsInput);
  await upsertCodexMeta(state, (nextMeta) => {
    if (!nextMeta.tagsByKey || typeof nextMeta.tagsByKey !== "object") {
      nextMeta.tagsByKey = {};
    }
    if (cleaned.length > 0) {
      nextMeta.tagsByKey[normKey] = cleaned;
    } else {
      delete nextMeta.tagsByKey[normKey];
    }
  });
  return cleaned;
}

/**
 * Saves an image URL for any Codex entry—both in its underlying chapter document
 * (keeping Character Sheets, NPCs, Factions, Towns, Deities, Items in sync) AND
 * in `codex-meta.imagesByKey` so every category (including Markets & Quests) supports artwork.
 */
async function saveCodexEntryImage(state, entry, rawImageUrl) {
  const url = String(rawImageUrl || "").trim();
  const normKey = String(entry?.name || "").trim().toLowerCase();
  if (!normKey) return "";

  // 1. Persist in codex-meta.imagesByKey (universal support for all categories)
  await upsertCodexMeta(state, (nextMeta) => {
    if (!nextMeta.imagesByKey || typeof nextMeta.imagesByKey !== "object") {
      nextMeta.imagesByKey = {};
    }
    if (url) {
      nextMeta.imagesByKey[normKey] = url;
    } else {
      delete nextMeta.imagesByKey[normKey];
    }
  });

  // 2. Also mirror directly into the underlying chapter record if it has an image/map field
  const idStr = String(entry?.id || "");
  if (idStr.startsWith("timeline-")) {
    const tlId = idStr.slice("timeline-".length);
    const tlDoc = (state.entities || []).find((e) => e.type === "timeline-events");
    if (tlDoc && tlDoc.id && Array.isArray(tlDoc.systemData?.events)) {
      const idx = tlDoc.systemData.events.findIndex((ev) => ev.id === tlId);
      if (idx >= 0) {
        const nextSys = JSON.parse(JSON.stringify(tlDoc.systemData));
        nextSys.events[idx].imageUrl = url;
        await updateEntity(tlDoc.id, { systemData: nextSys });
      }
    }
    return url;
  }

  const dashIdx = idStr.lastIndexOf("-");
  const prefix = dashIdx > 0 ? idStr.slice(0, dashIdx) : "";
  const itemIdx = dashIdx > 0 ? parseInt(idStr.slice(dashIdx + 1), 10) : -1;

  const syncMap = {
    pc: { entityType: "character-sheets", listKey: "characters", field: "imageUrl" },
    "key-npc": { entityType: "npc", listKey: "keyNpcs", field: "imageUrl" },
    "minor-npc": { entityType: "npc", listKey: "minorNpcs", field: "imageUrl" },
    world: { entityType: "campaign-setting", listKey: "worlds", field: "worldMapUrl" },
    region: { entityType: "campaign-setting", listKey: "regions", field: "mapUrl" },
    kingdom: { entityType: "campaign-setting", listKey: "kingdoms", field: "kingdomMapUrl" },
    town: { entityType: "campaign-setting", listKey: "towns", field: "townMapUrl" },
    district: { entityType: "campaign-setting", listKey: "districts", field: "mapUrl" },
    market: { entityType: "campaign-setting", listKey: "markets", field: "imageUrl" },
    faction: { entityType: "faction", listKey: "factions", field: "imageUrl" },
    enemy: { entityType: "enemies", listKey: "enemies", field: "imageUrl" },
    deity: { entityType: "deities", listKey: "deities", field: "imageUrl" },
    item: { entityType: "item-list", listKey: "items", field: "imageUrl" },
    weapon: { entityType: "item-list", listKey: "weapons", field: "imageUrl" },
    armor: { entityType: "item-list", listKey: "armor", field: "imageUrl" },
    spell: { entityType: "item-list", listKey: "spells", field: "imageUrl" },
    event: { entityType: "plot-adventures", listKey: "adventures", field: "battleMapUrl" }
  };

  const target = syncMap[prefix];
  if (target && Number.isInteger(itemIdx) && itemIdx >= 0) {
    const doc = (state.entities || []).find((e) => e.type === target.entityType);
    if (doc && doc.id && Array.isArray(doc.systemData?.[target.listKey]) && doc.systemData[target.listKey][itemIdx]) {
      const nextSys = JSON.parse(JSON.stringify(doc.systemData));
      nextSys[target.listKey][itemIdx][target.field] = url;
      await updateEntity(doc.id, { systemData: nextSys });
    }
  }

  return url;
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
  const imagesMap = getCodexImagesMap(entities);
  const tagsMap = getCodexTagsMap(entities);

  const getData = (type) => entities.find((e) => e.type === type)?.systemData || {};

  const normalizeTagList = (rawTags = []) => {
    const seen = new Set();
    const out = [];
    rawTags.forEach((t) => {
      const clean = String(t || "").trim();
      if (clean.length < 2 || clean.length > 36) return;
      const lower = clean.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        out.push(clean);
      }
    });
    return out;
  };

  const buildSnippet = (fields = [], fallback = "") => {
    for (const f of fields) {
      const txt = String(f?.value || "").replace(/\s+/g, " ").trim();
      if (txt.length > 0) {
        return txt.length > 140 ? `${txt.slice(0, 137)}...` : txt;
      }
    }
    return fallback;
  };

  const pushEntry = (entry) => {
    const cleanName = String(entry.name || "").trim();
    if (cleanName.length < 2) return;
    const norm = cleanName.toLowerCase();
    const dedupeKey = entry.categoryId === "note" ? `note:${entry.id}` : norm;
    if (seenNames.has(dedupeKey)) return;
    seenNames.add(dedupeKey);
    const aliases = entry.categoryId === "note"
      ? []
      : parseAliasList(aliasesMap[norm] || []).filter((a) => a.toLowerCase() !== norm);
    const customTags = parseAliasList(tagsMap[norm] || []);
    const autoTags = Array.isArray(entry.autoTags) ? entry.autoTags : [];
    const tags = normalizeTagList([...customTags, ...autoTags]);
    const resolvedImage =
      entry.categoryId === "note"
        ? ""
        : (imagesMap[norm] !== undefined ? imagesMap[norm] : "") || entry.imageUrl || "";
    const metaGrid = (Array.isArray(entry.metaGrid) ? entry.metaGrid : []).filter(
      (m) => m && String(m.value || "").trim().length > 0
    );
    const snippet = entry.snippet || buildSnippet(entry.fields, entry.subtitle || "");

    list.push({
      ...entry,
      name: cleanName,
      normName: norm,
      imageUrl: resolvedImage,
      aliases,
      customTags,
      tags,
      metaGrid,
      snippet
    });
  };

  const chars = getData("character-sheets");
  (chars.characters || []).forEach((ch, idx) => {
    const classStr = ch.dhClass ? `Level ${ch.dhLevel || 1} ${ch.dhClass}` : ch.classAndLevel;
    const heritageStr = [ch.dhCommunity, ch.dhAncestry || ch.race].filter(Boolean).join(" ");
    pushEntry({
      id: `pc-${idx}`,
      categoryId: "pc",
      name: ch.characterName,
      subtitle: [ch.dhClass || ch.classAndLevel, ch.dhCommunity, ch.dhAncestry || ch.race, ch.playerName && `Player: ${ch.playerName}`]
        .filter(Boolean)
        .join(" • "),
      imageUrl: ch.imageUrl || "",
      autoTags: ["Hero", ch.dhClass || ch.classAndLevel, ch.dhAncestry || ch.race, ch.dhCommunity, ch.alignment],
      metaGrid: [
        { label: "Class & Level", value: classStr },
        { label: "Heritage / Race", value: heritageStr },
        { label: "Player", value: ch.playerName },
        { label: "Alignment", value: ch.alignment },
        { label: "Background", value: ch.background }
      ],
      fields: [
        { label: "Features & Connections", value: [ch.dhClassHopeFeature, ch.dhConnectionsNotes, ch.classFeatures, ch.personalityTraits].filter(Boolean).join("\n") },
        { label: "Equipment", value: ch.equipment },
        { label: "Notes", value: ch.notes }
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
      autoTags: ["Major NPC", person.profession, person.location, person.dhAncestry || person.race, person.alignment],
      metaGrid: [
        { label: "Profession / Role", value: person.profession },
        { label: "Location", value: person.location },
        { label: "Race / Ancestry", value: [person.dhCommunity, person.dhAncestry || person.race].filter(Boolean).join(" ") },
        { label: "Alignment", value: person.alignment },
        { label: "Age", value: person.age },
        { label: "Gender", value: person.gender },
        { label: "Languages", value: person.languages }
      ],
      fields: [
        { label: "Appearance", value: person.appearance },
        { label: "Personality", value: person.personality },
        { label: "Motivation & Agenda", value: person.motivation },
        { label: "Plot Hook", value: person.plotHook },
        { label: "Backstory", value: person.backstory },
        { label: "Notes", value: person.notes }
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
      autoTags: ["Townsfolk", person.profession, person.location, person.dhAncestry || person.race],
      metaGrid: [
        { label: "Profession / Role", value: person.profession },
        { label: "Location", value: person.location },
        { label: "Race / Ancestry", value: [person.dhCommunity, person.dhAncestry || person.race].filter(Boolean).join(" ") },
        { label: "Alignment", value: person.alignment },
        { label: "Age", value: person.age },
        { label: "Gender", value: person.gender }
      ],
      fields: [
        { label: "Appearance", value: person.appearance },
        { label: "Personality", value: person.personality },
        { label: "Motivation", value: person.motivation },
        { label: "Plot Hook", value: person.plotHook },
        { label: "Notes", value: person.notes }
      ]
    });
  });

  const rawSetting = getData("campaign-setting");
  const setting = normalizeSettingHierarchy(JSON.parse(JSON.stringify(rawSetting || {})));

  (setting.worlds || []).forEach((w, idx) => {
    pushEntry({
      id: `world-${idx}`,
      settingItemId: w.id,
      categoryId: "world",
      name: w.worldName,
      subtitle: [w.worldType || "World / Planet", w.timePeriod].filter(Boolean).join(" • "),
      imageUrl: w.worldMapUrl || "",
      autoTags: ["World", w.worldType],
      metaGrid: [
        { label: "Scale / Type", value: w.worldType || "Planet / Material World" },
        { label: "Era / Setting", value: w.timePeriod },
        { label: "Governance", value: w.governmentSystem }
      ],
      fields: [
        { label: "Planetary Traits & Cosmology", value: w.worldCharacteristics },
        { label: "Climate & Geography", value: w.terrain },
        { label: "Current Global Events", value: w.currentEvents },
        { label: "Magic System", value: w.magicSystem },
        { label: "Notes", value: w.notes }
      ]
    });
  });

  (setting.regions || []).forEach((r, idx) => {
    const pathStr = formatLocationPathString(setting, "regions", r);
    pushEntry({
      id: `region-${idx}`,
      settingItemId: r.id,
      categoryId: "region",
      name: r.name,
      subtitle: [r.regionType || "Region / Continent", pathStr].filter(Boolean).join(" • "),
      imageUrl: r.mapUrl || "",
      autoTags: ["Region", r.regionType, pathStr],
      metaGrid: [
        { label: "Scale / Type", value: r.regionType || "Region" },
        { label: "Folder Path", value: pathStr }
      ],
      fields: [
        { label: "Climate & Geography", value: r.climateTerrain },
        { label: "Characteristics & Wonders", value: r.characteristics },
        { label: "Flora, Fauna & Hazards", value: [r.floraFauna, r.naturalHazards].filter(Boolean).join("\n") },
        { label: "Regional History", value: r.history },
        { label: "Rumors & Hooks", value: r.rumors },
        { label: "Notes", value: r.notes }
      ]
    });
  });

  (setting.kingdoms || []).forEach((k, idx) => {
    const pathStr = formatLocationPathString(setting, "kingdoms", k);
    pushEntry({
      id: `kingdom-${idx}`,
      settingItemId: k.id,
      categoryId: "kingdom",
      name: k.name,
      subtitle: [k.realmType || "Kingdom / Province", pathStr].filter(Boolean).join(" • "),
      imageUrl: k.kingdomMapUrl || "",
      autoTags: ["Kingdom", k.realmType, pathStr],
      metaGrid: [
        { label: "Scale / Type", value: k.realmType || "Kingdom / Province" },
        { label: "Folder Path", value: pathStr },
        { label: "Government", value: k.government },
        { label: "Laws", value: k.laws }
      ],
      fields: [
        { label: "Characteristics", value: k.characteristics },
        { label: "History", value: k.history },
        { label: "Local Rumors", value: k.rumors },
        { label: "Notes", value: k.notes || k.settlements }
      ]
    });
  });

  (setting.towns || []).forEach((t, idx) => {
    const pathStr = formatLocationPathString(setting, "towns", t);
    pushEntry({
      id: `town-${idx}`,
      settingItemId: t.id,
      categoryId: "town",
      name: t.name,
      subtitle: [t.settlementType || "Settlement / Town", pathStr].filter(Boolean).join(" • "),
      imageUrl: t.townMapUrl || "",
      autoTags: ["Settlement", t.settlementType || "Town", pathStr],
      metaGrid: [
        { label: "Scale / Type", value: t.settlementType || "Settlement / Town" },
        { label: "Folder Path", value: pathStr },
        { label: "Population", value: t.population },
        { label: "Government", value: t.localGovernment },
        { label: "Laws", value: t.laws }
      ],
      fields: [
        { label: "Atmosphere & Defenses", value: t.notableLocations },
        { label: "Key Locals", value: t.keyNpcs },
        { label: "Local History", value: t.localHistory },
        { label: "Tavern Rumors", value: t.rumors },
        { label: "Notes", value: t.notes }
      ]
    });
  });

  (setting.districts || []).forEach((d, idx) => {
    const pathStr = formatLocationPathString(setting, "districts", d);
    pushEntry({
      id: `district-${idx}`,
      settingItemId: d.id,
      categoryId: "district",
      name: d.name,
      subtitle: [d.districtType || "District / Landmark", pathStr].filter(Boolean).join(" • "),
      imageUrl: d.mapUrl || "",
      autoTags: ["District", d.districtType, pathStr],
      metaGrid: [
        { label: "Scale / Type", value: d.districtType || "District / Landmark" },
        { label: "Folder Path", value: pathStr },
        { label: "Controlling Factions", value: d.factionsPresence }
      ],
      fields: [
        { label: "Atmosphere & Sights", value: d.atmosphere },
        { label: "Key Figures / Guardians", value: d.keyNpcs },
        { label: "Notable Spots", value: d.notableSpots },
        { label: "Hazards & Secrets", value: d.hazardsSecrets },
        { label: "Rumors & Hooks", value: d.rumors },
        { label: "Notes", value: d.notes }
      ]
    });
  });

  (setting.markets || []).forEach((m, idx) => {
    const pathStr = formatLocationPathString(setting, "markets", m) || m.townLocation || "";
    pushEntry({
      id: `market-${idx}`,
      settingItemId: m.id,
      categoryId: "market",
      name: m.marketName,
      subtitle: [m.localeType || "Tavern / Building", m.traderName && `Proprietor: ${m.traderName}`, pathStr]
        .filter(Boolean)
        .join(" • "),
      imageUrl: m.imageUrl || "",
      autoTags: [m.localeType || "Tavern / Shop", pathStr],
      metaGrid: [
        { label: "Type", value: m.localeType || "Tavern / Shop" },
        { label: "Folder Path", value: pathStr },
        { label: "Proprietor / Contact", value: m.traderName }
      ],
      fields: [
        { label: "Atmosphere & Layout", value: m.atmosphere },
        { label: "Secrets & Local Hooks", value: m.secretsRumors },
        { label: "Menu, Wares & Prices", value: m.itemsAndPrices },
        { label: "Notes", value: m.notes }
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
      autoTags: ["Faction", f.location, f.alignment],
      metaGrid: [
        { label: "Leader", value: f.leader },
        { label: "Headquarters / Location", value: f.location },
        { label: "Alignment", value: f.alignment },
        { label: "Allies", value: f.allies },
        { label: "Rivals & Enemies", value: f.enemies }
      ],
      fields: [
        { label: "Goal & Motivation", value: f.motivationGoal },
        { label: "Description & Methods", value: f.description },
        { label: "Key Members", value: f.keyMembersRoles },
        { label: "Notes", value: f.notes }
      ]
    });
  });

  const enemies = getData("enemies");
  (enemies.enemies || []).forEach((en, idx) => {
    const vitalsStr = en.difficulty
      ? `Difficulty ${en.difficulty} • Thresholds ${en.thresholdMajor || 6}/${en.thresholdSevere || 12} • HP ${en.hitPoints || 5} • Stress ${en.stress || 3}`
      : [en.armorClass && `AC ${en.armorClass}`, en.hitPoints && `HP ${en.hitPoints}`, en.speed && `Speed ${en.speed}`].filter(Boolean).join(" • ");
    pushEntry({
      id: `enemy-${idx}`,
      categoryId: "enemy",
      name: en.name,
      subtitle: [en.tier || en.challenge, en.adversaryType || en.creatureType].filter(Boolean).join(" • "),
      imageUrl: en.imageUrl || "",
      autoTags: ["Threat", en.tier || en.challenge, en.adversaryType || en.creatureType],
      metaGrid: [
        { label: "Tier / CR", value: en.tier || en.challenge },
        { label: "Type", value: en.adversaryType || en.creatureType },
        { label: "Combat Vitals", value: vitalsStr }
      ],
      fields: [
        { label: "Motives & Tactics", value: en.motivesTactics },
        { label: "Features & Actions", value: [en.traitsDescription, en.actions].filter(Boolean).join("\n") },
        { label: "Loot & Salvage", value: en.droppedLoot },
        { label: "Notes", value: en.notes }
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
      autoTags: ["Deity", d.domain, d.alignment],
      metaGrid: [
        { label: "Domains", value: d.domain },
        { label: "Alignment", value: d.alignment },
        { label: "Titles", value: d.titles }
      ],
      fields: [
        { label: "Holy Symbol & Tenets", value: d.symbolTenets },
        { label: "Characteristics & Dogma", value: d.characteristics },
        { label: "Temples & Sacred Sites", value: d.templeLocations },
        { label: "Notes", value: d.notes }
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
      autoTags: ["Relic", it.rarity],
      metaGrid: [
        { label: "Category", value: "Relic / Item" },
        { label: "Rarity", value: it.rarity }
      ],
      fields: [
        { label: "Description & Properties", value: it.description },
        { label: "Notes", value: it.notes }
      ]
    });
  });

  (items.weapons || []).forEach((wpn, idx) => {
    pushEntry({
      id: `weapon-${idx}`,
      categoryId: "item",
      name: wpn.nameLevel,
      subtitle: ["Weapon", wpn.damage, wpn.dhTrait, wpn.dhRange].filter(Boolean).join(" • "),
      imageUrl: wpn.imageUrl || "",
      autoTags: ["Weapon", wpn.dhTrait, wpn.dhRange],
      metaGrid: [
        { label: "Category", value: "Weapon" },
        { label: "Damage", value: wpn.damage },
        { label: "Trait / Range", value: [wpn.dhTrait, wpn.dhRange].filter(Boolean).join(" • ") }
      ],
      fields: [
        { label: "Weapon Properties", value: wpn.description },
        { label: "Notes", value: wpn.notes }
      ]
    });
  });

  (items.armor || []).forEach((arm, idx) => {
    pushEntry({
      id: `armor-${idx}`,
      categoryId: "item",
      name: arm.nameLevel,
      subtitle: ["Armor", arm.ac && `Score/AC ${arm.ac}`, arm.cost].filter(Boolean).join(" • "),
      imageUrl: arm.imageUrl || "",
      autoTags: ["Armor"],
      metaGrid: [
        { label: "Category", value: "Armor" },
        { label: "Score / AC", value: arm.ac },
        { label: "Cost", value: arm.cost }
      ],
      fields: [
        { label: "Armor Properties", value: arm.description },
        { label: "Notes", value: arm.notes }
      ]
    });
  });

  (items.spells || []).forEach((spl, idx) => {
    pushEntry({
      id: `spell-${idx}`,
      categoryId: "item",
      name: spl.nameLevel,
      subtitle: [spl.dhDomain || spl.school, spl.spellLevel, spl.damage].filter(Boolean).join(" • "),
      imageUrl: spl.imageUrl || "",
      autoTags: ["Spell", spl.dhDomain || spl.school, spl.spellLevel],
      metaGrid: [
        { label: "Domain / School", value: spl.dhDomain || spl.school },
        { label: "Level", value: spl.spellLevel },
        { label: "Damage / Effect", value: spl.damage }
      ],
      fields: [
        { label: "Rules & Effect", value: spl.description },
        { label: "Notes", value: spl.notes }
      ]
    });
  });

  const plot = getData("plot-adventures");
  (plot.adventures || []).forEach((adv, idx) => {
    const dateRange = formatEventDateRange(adv.startDate, adv.endDate);
    const hasDates = dateRange && dateRange !== "Undated";
    pushEntry({
      id: `event-${idx}`,
      categoryId: "event",
      name: adv.title,
      subtitle: [
        hasDates ? dateRange : "",
        adv.startLocation && `Location: ${adv.startLocation}`,
        adv.playerLevel
      ]
        .filter(Boolean)
        .join(" • "),
      imageUrl: adv.battleMapUrl || "",
      autoTags: ["Quest", adv.startLocation, adv.playerLevel],
      metaGrid: [
        ...(hasDates ? [{ label: "Timeline Dates", value: dateRange }] : []),
        { label: "Starting Location", value: adv.startLocation },
        { label: "Party Level / Tier", value: adv.playerLevel },
        { label: "Key Figures", value: adv.keyNpcs }
      ],
      fields: [
        { label: "Plot Hook", value: adv.plotHook },
        { label: "Encounters & Obstacles", value: adv.battlesEnemiesXp },
        { label: "Rewards & Loot", value: adv.loot },
        { label: "Walkthrough & GM Notes", value: adv.description },
        { label: "Notes", value: adv.notes }
      ]
    });
  });

  // Timeline Events & Ages (from Interactive Timeline)
  const { entries: timelineEntries } = getAllTimelineEntries(entities);
  timelineEntries
    .filter((ev) => ev.source === "timeline")
    .forEach((ev) => {
      const catInfo = getTimelineCategoryMeta(ev.eventCategory);
      const startLabel = formatEventDateRange(ev.startDate, null);
      const endLabel = formatEventDateRange(ev.endDate, null);
      pushEntry({
        id: ev.codexId,
        categoryId: "event",
        name: ev.title,
        subtitle: [
          catInfo.shortLabel,
          ev.chronology.dateRangeLabel !== "Undated" ? ev.chronology.dateRangeLabel : "",
          ev.location
        ]
          .filter(Boolean)
          .join(" • "),
        imageUrl: ev.imageUrl || "",
        autoTags: [catInfo.shortLabel, ev.isAge ? "Age" : "Timeline", ev.location].filter(Boolean),
        metaGrid: [
          { label: "Event Category", value: catInfo.label },
          { label: "Beginning Date", value: startLabel !== "Undated" ? startLabel : "" },
          { label: "End Date", value: endLabel !== "Undated" ? endLabel : "" },
          { label: "Location / Realm", value: ev.location },
          { label: "Key Figures", value: ev.keyFigures },
          { label: "Factions Involved", value: ev.factionsInvolved }
        ],
        fields: [
          { label: ev.isAge ? "Dawn & Catalysts" : "Causes & Inciting Triggers", value: ev.causes },
          { label: ev.isAge ? "Age Overview & Defining Themes" : "Summary & Historical Record", value: ev.summary },
          { label: ev.isAge ? "End of the Age & Lasting Legacy" : "Outcomes, Legacy & Consequences", value: ev.outcomes },
          { label: "Hidden Truths & GM Secrets", value: ev.secrets },
          { label: "Notes", value: ev.notes }
        ]
      });
    });

  // Personal GM Notes (dropped from any text field, Codex entry, or created standalone)
  const gmNotes = getCampaignNotes(entities);
  gmNotes.forEach((n) => {
    if (!n || !n.id) return;
    const pinnedPath = formatNotePinnedBreadcrumb(n);
    const pinned = hasPinnedSpot(n);
    pushEntry({
      id: `note-${n.id}`,
      categoryId: "note",
      name: n.title || "Untitled Note",
      subtitle: [pinnedPath || "Standalone Note", n.createdAt].filter(Boolean).join(" • "),
      imageUrl: "",
      autoTags: ["Note", n.chapterLabel].filter(Boolean),
      metaGrid: [
        ...(pinned ? [{ label: "Pinned Spot", value: pinnedPath || n.codexName || "Campaign Spot" }] : []),
        ...(pinned && n.fieldLabel ? [{ label: "Pinned Field", value: n.fieldLabel }] : []),
        ...(n.createdAt ? [{ label: "Created", value: n.createdAt }] : [])
      ],
      fields: [{ label: "Note", value: n.body || "" }],
      noteRecord: n
    });
  });

  // Sort longest names first so multi-word phrases (e.g., "Queen Stira") match before partial words
  list.sort((a, b) => b.name.length - a.name.length);
  return list;
}

/**
 * Returns every matchable term (primary entry names + aliases), longest first,
 * so multi-word names and aliases match cleanly before shorter substrings.
 * Excludes personal GM Notes so note titles do not auto-link campaign prose.
 */
export function getCodexSearchTerms(registry = []) {
  const termMap = new Map();
  // Primary names take precedence over aliases if they collide
  registry.forEach((entry) => {
    if (entry.categoryId === "note") return;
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
    if (entry.categoryId === "note") return;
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
    registry.find((r) => r.categoryId !== "note" && r.normName === norm) ||
    registry.find((r) => r.categoryId !== "note" && (r.aliases || []).some((a) => a.toLowerCase() === norm)) ||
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
    "timeline-events": { label: "Premise & Story Arcs › Interactive Timeline", sectionId: "timeline" },
    "character-sheets": { label: "Heroes & Party Roster", sectionId: "party-roster" },
    "npc": { label: "Cast of Characters", sectionId: "key-npcs" },
    "faction": { label: "Factions & Rivalries", sectionId: "faction-profiles" },
    "enemies": { label: "Villains & Threats", sectionId: "bbg-hierarchy" },
    "campaign-setting": { label: "Atlas & Realms", sectionId: "worlds" },
    "interactive-atlas": { label: "Atlas & Realms › Interactive Atlas", sectionId: "interactive-atlas" },
    "deities": { label: "Pantheons & Mythos", sectionId: "deity-profiles" },
    "item-list": { label: "Vault of Treasures", sectionId: "general-items" },
    "session-log": { label: "Chronicle & Recaps", sectionId: "session-entries" },
    "initiative-tracker": { label: "Encounter & Spotlight Board", sectionId: "combat-tracker" },
    "random-encounters": { label: "Journeys & Encounters › Day / Night Encounters", sectionId: "encounter-tables" },
    "overland-travel": { label: "Journeys & Encounters", sectionId: "examples" }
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
        chapterId:
          type === "interactive-atlas"
            ? "campaign-setting"
            : type === "timeline-events"
            ? "plot-adventures"
            : type,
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
  const inMainPane = Boolean(chapterPane && chapterPane.contains(target));
  const inCodexEdit = Boolean(target.closest("#realmforge-codex-modal [data-codex-edit-form]"));
  if (!inMainPane && !inCodexEdit) return null;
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
  wrap.className = "fixed z-[70] flex items-center gap-1 animate-fade-in";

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
    "fixed z-[70] rpg-panel-ornate rounded-xl p-2.5 w-64 shadow-2xl space-y-1.5 text-xs";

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

export function openDefineCodexModal(
  initialName = "",
  preselectedCategory = "key-npc",
  prefillOptions = {}
) {
  let modal = document.getElementById("realmforge-codex-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-codex-modal";
    document.body.appendChild(modal);
  }
  modal.className = "fixed inset-0 z-[55] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";

  let selectedCatId = preselectedCategory || "key-npc";
  const registry = buildCodexRegistry(appState.entities);
  const initEventCategory = prefillOptions?.eventCategory || "event";
  const initStartDate = normalizeDatePart(prefillOptions?.startDate);
  const initEndDate = normalizeDatePart(prefillOptions?.endDate);

  // Preserve typed values per category kind when switching tabs or toggling Event <-> Age
  const draftsByKind = {
    timeline: {
      eventCategory: initEventCategory,
      startDate: initStartDate,
      endDate: initEndDate,
      location: prefillOptions?.location || "",
      keyFigures: prefillOptions?.keyFigures || "",
      factionsInvolved: prefillOptions?.factionsInvolved || "",
      causes: prefillOptions?.causes || "",
      summary: prefillOptions?.summary || "",
      outcomes: prefillOptions?.outcomes || "",
      secrets: prefillOptions?.secrets || "",
      notes: prefillOptions?.notes || "",
      color: prefillOptions?.color || ""
    }
  };

  let sharedDraft = {
    name: initialName || "",
    aliases: "",
    image: prefillOptions?.imageUrl || "",
    tags: ""
  };

  const captureCurrentDraft = () => {
    const nameEl = modal.querySelector("#codex-define-name");
    if (nameEl) {
      sharedDraft = {
        name: nameEl.value,
        aliases: modal.querySelector("#codex-define-aliases")?.value ?? sharedDraft.aliases,
        image: modal.querySelector("#codex-define-image")?.value ?? sharedDraft.image,
        tags: modal.querySelector("#codex-define-tags")?.value ?? sharedDraft.tags
      };
      const curKind = categoryIdToEditorKind(selectedCatId);
      const collected = collectCategoryFieldsFromDom(curKind, modal, "codexdef");
      draftsByKind[curKind] = { ...(draftsByKind[curKind] || {}), ...collected };
    }
  };

  const renderDefineForm = () => {
    const catMeta = getCategoryMeta(selectedCatId);
    const editorKind = categoryIdToEditorKind(selectedCatId);
    const currentDraft = draftsByKind[editorKind] || {};
    const isAge = selectedCatId === "event" && currentDraft.eventCategory === "age";
    const isNoteCat = selectedCatId === "note";
    const duplicateMatch = isNoteCat ? null : findEntryByPhrase(registry, sharedDraft.name);

    modal.innerHTML = `
      <div class="rpg-panel-ornate rounded-2xl max-w-3xl w-full p-4 sm:p-6 max-h-[90vh] flex flex-col">
        <!-- Pinned Header -->
        <div class="shrink-0">
          <div class="flex items-center justify-between gap-3 mb-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="rpg-slot-small w-9 h-9 p-1 shrink-0">
                <i data-lucide="${isAge ? "hourglass" : catMeta.icon || "sparkles"}" class="w-5 h-5 ${isNoteCat ? "text-emerald-300" : "text-amber-300"}"></i>
              </div>
              <div class="min-w-0">
                <h2 class="font-rpg-display text-base sm:text-lg font-bold text-amber-100 truncate">
                  ${isAge ? "Define Age / Era Codex Entry" : isNoteCat ? "New GM Note Codex Entry" : `Define ${catMeta.label} Codex Entry`}
                </h2>
                <p class="text-[11px] text-slate-400 truncate">
                  ${
                    isNoteCat
                      ? `Saves a personal <strong class="text-emerald-200">GM Note</strong> to your Codex (tip: click <strong class="text-emerald-200">+ Note</strong> inside any text box to pin a note link to that exact spot).`
                      : `Saves every field directly to <strong class="text-amber-200">${escapeHtml(catMeta.chapterLabel)}</strong> &amp; auto-links all mentions.`
                  }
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
        <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 space-y-4" data-codex-edit-form="true">
          <!-- Entry Type Selector -->
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-2">
              Choose Entry Type (Category Determines Full Field List)
            </label>
            <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              ${CODEX_CATEGORIES.map((cat) => {
                const isSel = cat.id === selectedCatId;
                return `
                  <button type="button" data-pick-codex-cat="${cat.id}"
                    class="pick-codex-cat-btn p-2 rounded-xl border text-left transition flex items-center gap-2 ${
                      isSel
                        ? "bg-amber-500/25 border-amber-400 text-white font-bold"
                        : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                    }">
                    <i data-lucide="${cat.icon}" class="w-3.5 h-3.5 ${cat.id === "note" ? "text-emerald-300" : "text-amber-300"} shrink-0"></i>
                    <span class="text-xs truncate">${escapeHtml(cat.label)}</span>
                  </button>
                `;
              }).join("")}
            </div>
          </div>

          <!-- Core Identity & Codex Metadata -->
          ${
            isNoteCat
              ? `<div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 space-y-3">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-1">
                        Note Title *
                      </label>
                      <input type="text" id="codex-define-name" value="${escapeHtml(sharedDraft.name)}"
                        placeholder="e.g., Session 5 Twist Ideas, Villain Backup Plan"
                        class="w-full px-3.5 py-2 rounded-lg text-sm font-bold focus:outline-none" />
                    </div>
                    <div>
                      <label class="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                        Tags (Optional)
                      </label>
                      <input type="text" id="codex-define-tags" data-no-codex="true" value="${escapeHtml(sharedDraft.tags)}"
                        placeholder="Comma-separated (e.g., Prep, Secrets, Ideas)"
                        class="w-full px-3.5 py-2 rounded-lg text-xs focus:outline-none" />
                    </div>
                  </div>
                </div>`
              : `<div class="p-3.5 rounded-xl bg-slate-950/65 border border-slate-800 space-y-3">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-1">
                        Codex Term / Name *
                      </label>
                      <input type="text" id="codex-define-name" value="${escapeHtml(sharedDraft.name)}"
                        placeholder="${isAge ? "e.g., The First Age, Age of Dragons" : "e.g., Queen Stira, The Sunken Vault"}"
                        class="w-full px-3.5 py-2 rounded-lg text-sm font-bold focus:outline-none" />
                    </div>
                    <div>
                      <label class="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                        Aliases / Nicknames (Optional)
                      </label>
                      <input type="text" id="codex-define-aliases" data-no-codex="true" value="${escapeHtml(sharedDraft.aliases)}"
                        placeholder="Comma-separated (e.g., Scarlet Queen, Stira)"
                        class="w-full px-3.5 py-2 rounded-lg text-sm focus:outline-none" />
                    </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                        Portrait / Artwork Image URL (Optional)
                      </label>
                      <input type="url" id="codex-define-image" data-no-codex="true" value="${escapeHtml(sharedDraft.image)}"
                        placeholder="https://... (portrait, crest, or map)"
                        class="w-full px-3.5 py-2 rounded-lg text-xs focus:outline-none" />
                    </div>
                    <div>
                      <label class="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                        Tags (Optional)
                      </label>
                      <input type="text" id="codex-define-tags" data-no-codex="true" value="${escapeHtml(sharedDraft.tags)}"
                        placeholder="Comma-separated (e.g., Royalty, Ally, Harbor)"
                        class="w-full px-3.5 py-2 rounded-lg text-xs focus:outline-none" />
                    </div>
                  </div>
                </div>`
          }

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

          <!-- Complete 1:1 Category-Specific Field List -->
          ${renderCategoryFieldsHtml(editorKind, currentDraft, { state: appState, prefix: "codexdef" })}

          <div id="codex-define-error" class="hidden p-2.5 rounded-lg bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200"></div>
        </div>

        <!-- Pinned Footer -->
        <div class="shrink-0">
          <div class="rpg-divider my-3"></div>
          <div class="flex items-center justify-between gap-2">
            <button type="button" id="cancel-codex-define-btn" class="rpg-btn-secondary px-4 py-2 text-xs font-medium rounded-lg">
              Cancel
            </button>
            <button type="button" id="confirm-codex-define-btn" class="rpg-btn-primary px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5">
              <i data-lucide="${isNoteCat ? "sticky-note" : "sparkles"}" class="w-4 h-4"></i>
              <span>${isNoteCat ? "Save GM Note" : "Add & Link Codex Entry"}</span>
            </button>
          </div>
        </div>
      </div>
    `;

    modal.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(modal);
    wireCodexInlineEditForm(modal, "codexdef");

    const closeModal = () => modal.classList.add("hidden");
    modal.querySelector("#close-codex-modal-btn")?.addEventListener("click", closeModal);
    modal.querySelector("#cancel-codex-define-btn")?.addEventListener("click", closeModal);

    modal.querySelector("#codex-open-dup-btn")?.addEventListener("click", () => {
      if (duplicateMatch) openCodexDossierModal(duplicateMatch);
    });

    modal.querySelectorAll(".pick-codex-cat-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        captureCurrentDraft();
        selectedCatId = btn.getAttribute("data-pick-codex-cat");
        renderDefineForm();
      });
    });

    // If Event Category dropdown switches between Event and Age, refresh labels live while preserving draft
    modal.querySelector("#codexdef-event-category")?.addEventListener("change", () => {
      captureCurrentDraft();
      renderDefineForm();
    });

    modal.querySelector("#confirm-codex-define-btn")?.addEventListener("click", async () => {
      captureCurrentDraft();
      const saveBtn = modal.querySelector("#confirm-codex-define-btn");
      const errEl = modal.querySelector("#codex-define-error");
      const termName = sharedDraft.name.trim();
      const aliasesRaw = isNoteCat ? "" : sharedDraft.aliases.trim();
      const imageRaw = isNoteCat ? "" : sharedDraft.image.trim();
      const tagsRaw = sharedDraft.tags.trim();

      if (!termName) {
        if (errEl) {
          errEl.textContent = isNoteCat
            ? "Please enter a Note Title before saving."
            : "Please enter a Codex Term / Name before saving.";
          errEl.classList.remove("hidden");
        }
        modal.querySelector("#codex-define-name")?.focus();
        return;
      }

      const collectedFields = collectCategoryFieldsFromDom(editorKind, modal, "codexdef");
      if (imageRaw) collectedFields.imageUrl = imageRaw;

      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = isNoteCat ? "Saving Note..." : "Linking to Tome...";
      }

      try {
        await createCodexEntryInChapter(appState, selectedCatId, termName, "", aliasesRaw, collectedFields);
        const createdLookup = buildCodexRegistry(appState.entities).find((r) =>
          isNoteCat
            ? r.categoryId === "note" && r.normName === termName.toLowerCase()
            : r.normName === termName.toLowerCase()
        );
        if (imageRaw && createdLookup) {
          await saveCodexEntryImage(appState, createdLookup, imageRaw);
        }
        if (tagsRaw) {
          await saveCodexEntryTags(appState, termName, tagsRaw);
        }
        if (codexTimelineHandlers.onCodexMutated) {
          codexTimelineHandlers.onCodexMutated();
        }
        closeModal();
        const updatedRegistry = buildCodexRegistry(appState.entities);
        const createdEntry = updatedRegistry.find((r) =>
          isNoteCat
            ? r.categoryId === "note" && r.normName === termName.toLowerCase()
            : r.normName === termName.toLowerCase()
        );
        if (typeof prefillOptions?.onCreated === "function") {
          prefillOptions.onCreated(createdEntry);
        } else if (createdEntry) {
          openCodexDossierModal(
            createdEntry,
            isNoteCat
              ? `Saved GM Note "${termName}" to your Codex!`
              : `"${termName}" was added to ${catMeta.chapterLabel} and linked across your campaign!`
          );
        }
      } catch (err) {
        console.error("Failed to create Codex entry:", err);
        if (errEl) {
          errEl.textContent = err?.message || "Failed to create Codex entry. Please try again.";
          errEl.classList.remove("hidden");
        }
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = isNoteCat ? "Save GM Note" : "Add & Link Codex Entry";
        }
      }
    });
  };

  renderDefineForm();
}

/**
 * Persists a newly defined Codex term directly into the appropriate Firestore chapter document.
 * Merges all category-specific 1:1 fields from `extraMeta` cleanly onto the new record.
 */
export async function createCodexEntryInChapter(
  state,
  categoryId,
  name,
  note = "",
  aliasesInput = "",
  extraMeta = {}
) {
  const entities = state.entities || [];
  const dhMode = isDaggerheart(state);
  const meta = extraMeta && typeof extraMeta === "object" ? { ...extraMeta } : {};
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
          backstory: "",
          notes: "",
          ...meta,
          name,
          imageUrl: meta.imageUrl || ""
        });
      });
      break;

    case "minor-npc":
      await upsertChapter("npc", "NPCs", (d) => {
        if (!Array.isArray(d.minorNpcs)) d.minorNpcs = [];
        d.minorNpcs.push({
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
          personality: note,
          notes: "",
          ...meta,
          name,
          imageUrl: meta.imageUrl || ""
        });
      });
      break;

    case "pc":
      await upsertChapter("character-sheets", "Character Sheets", (d) => {
        if (!Array.isArray(d.characters)) d.characters = [];
        d.characters.push({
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
          dhConnectionsNotes: dhMode ? note : "",
          notes: "",
          ...meta,
          characterName: name,
          imageUrl: meta.imageUrl || ""
        });
      });
      break;

    case "world":
      await upsertChapter("campaign-setting", "Campaign Setting", (d) => {
        normalizeSettingHierarchy(d);
        const worldRec = createBlankWorld({
          worldCharacteristics: note,
          ...meta,
          worldName: name,
          worldMapUrl: meta.worldMapUrl || meta.imageUrl || ""
        });
        d.worlds.push(worldRec);
        if (d.worlds.length === 1) {
          d.worldName = name;
          d.worldCharacteristics = worldRec.worldCharacteristics || "";
          if (worldRec.worldMapUrl) d.worldMapUrl = worldRec.worldMapUrl;
        }
      });
      break;

    case "region":
      await upsertChapter("campaign-setting", "Campaign Setting", (d) => {
        normalizeSettingHierarchy(d);
        if (d.worlds.length === 0) {
          d.worlds.push(createBlankWorld({ id: "world-primary", worldName: d.worldName || "Primary World" }));
        }
        d.regions.push(
          createBlankRegion({
            worldId: d.worlds[0].id,
            characteristics: note,
            ...meta,
            name,
            mapUrl: meta.mapUrl || meta.imageUrl || ""
          })
        );
      });
      break;

    case "town":
      await upsertChapter("campaign-setting", "Campaign Setting", (d) => {
        normalizeSettingHierarchy(d);
        if (d.worlds.length === 0) {
          d.worlds.push(createBlankWorld({ id: "world-primary", worldName: d.worldName || "Primary World" }));
        }
        d.towns.push(
          createBlankTown({
            worldId: d.worlds[0].id,
            notableLocations: note,
            ...meta,
            name,
            townMapUrl: meta.townMapUrl || meta.imageUrl || ""
          })
        );
      });
      break;

    case "kingdom":
      await upsertChapter("campaign-setting", "Campaign Setting", (d) => {
        normalizeSettingHierarchy(d);
        if (d.worlds.length === 0) {
          d.worlds.push(createBlankWorld({ id: "world-primary", worldName: d.worldName || "Primary World" }));
        }
        d.kingdoms.push(
          createBlankKingdom({
            worldId: d.worlds[0].id,
            characteristics: note,
            ...meta,
            name,
            kingdomMapUrl: meta.kingdomMapUrl || meta.imageUrl || ""
          })
        );
      });
      break;

    case "district":
      await upsertChapter("campaign-setting", "Campaign Setting", (d) => {
        normalizeSettingHierarchy(d);
        if (d.worlds.length === 0) {
          d.worlds.push(createBlankWorld({ id: "world-primary", worldName: d.worldName || "Primary World" }));
        }
        d.districts.push(
          createBlankDistrict({
            worldId: d.worlds[0].id,
            atmosphere: note,
            ...meta,
            name,
            mapUrl: meta.mapUrl || meta.imageUrl || ""
          })
        );
      });
      break;

    case "market":
      await upsertChapter("campaign-setting", "Campaign Setting", (d) => {
        normalizeSettingHierarchy(d);
        if (d.worlds.length === 0) {
          d.worlds.push(createBlankWorld({ id: "world-primary", worldName: d.worldName || "Primary World" }));
        }
        const firstTown = d.towns?.[0] || null;
        d.markets.push(
          createBlankMarket({
            worldId: firstTown?.worldId || d.worlds[0].id,
            regionId: firstTown?.regionId || "",
            kingdomId: firstTown?.kingdomId || "",
            townId: firstTown?.id || "",
            townLocation: firstTown?.name || "",
            itemsAndPrices: note,
            ...meta,
            marketName: name,
            imageUrl: meta.imageUrl || ""
          })
        );
      });
      break;

    case "faction":
      await upsertChapter("faction", "Factions", (d) => {
        if (!Array.isArray(d.factions)) d.factions = [];
        d.factions.push({
          leader: "",
          location: "",
          alignment: "",
          motivationGoal: note,
          enemies: "",
          allies: "",
          characteristics: "",
          description: "",
          keyMembersRoles: "",
          notes: "",
          ...meta,
          factionName: name,
          imageUrl: meta.imageUrl || ""
        });
      });
      break;

    case "enemy":
      await upsertChapter("enemies", "Enemies", (d) => {
        if (!Array.isArray(d.enemies)) d.enemies = [];
        d.enemies.push({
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
          droppedLoot: "",
          notes: "",
          ...meta,
          name,
          imageUrl: meta.imageUrl || ""
        });
      });
      break;

    case "deity":
      await upsertChapter("deities", "Deities", (d) => {
        if (!Array.isArray(d.deities)) d.deities = [];
        d.deities.push({
          alignment: "",
          domain: "",
          titles: "",
          characteristics: note,
          symbolTenets: "",
          templeLocations: "",
          alignedSymbols: "",
          notes: "",
          ...meta,
          name,
          imageUrl: meta.imageUrl || ""
        });
      });
      break;

    case "item":
      await upsertChapter("item-list", "Item List", (d) => {
        if (!Array.isArray(d.items)) d.items = [];
        d.items.push({
          description: note,
          rarity: "Common",
          requiresAttunement: false,
          notes: "",
          ...meta,
          name,
          imageUrl: meta.imageUrl || ""
        });
      });
      break;

    case "note": {
      const now = new Date();
      const dateStamp = formatBookmarkDateStamp(now);
      await upsertChapter("campaign-notes", "Campaign GM Notes", (d) => {
        if (!Array.isArray(d.notes)) d.notes = [];
        d.notes.unshift({
          id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          title: name,
          body: meta.body ?? note ?? "",
          createdAt: dateStamp,
          createdIso: now.toISOString(),
          updatedIso: now.toISOString(),
          chapterId: meta.chapterId || "",
          chapterLabel: meta.chapterLabel || "",
          sectionId: meta.sectionId || "",
          sectionLabel: meta.sectionLabel || "",
          subPillSelector: meta.subPillSelector || "",
          subItemName: meta.subItemName || "",
          dataAttrs: meta.dataAttrs || {},
          fallbackIndex: typeof meta.fallbackIndex === "number" ? meta.fallbackIndex : -1,
          fieldLabel: meta.fieldLabel || "",
          snippet: meta.snippet || "",
          cursorStart: typeof meta.cursorStart === "number" ? meta.cursorStart : 0,
          cursorEnd: typeof meta.cursorEnd === "number" ? meta.cursorEnd : 0,
          codexId: meta.codexId || "",
          codexName: meta.codexName || "",
          codexEditFieldId: meta.codexEditFieldId || "",
          timelineEventId: meta.timelineEventId || "",
          openTimelineFieldId: meta.openTimelineFieldId || ""
        });
      });
      break;
    }

    case "event":
    default:
      await upsertChapter("timeline-events", "Campaign Timeline", (d) => {
        if (!Array.isArray(d.events)) d.events = [];
        const sDate = normalizeDatePart(meta.startDate);
        let eDate = normalizeDatePart(meta.endDate);
        if (sDate.year && !eDate.year && !eDate.month && !eDate.day) {
          eDate = { ...sDate };
        }
        d.events.push(
          createBlankTimelineEvent({
            ...meta,
            title: name,
            eventCategory: meta.eventCategory || "event",
            startDate: sDate,
            endDate: eDate,
            summary: meta.summary ?? note,
            imageUrl: meta.imageUrl || ""
          })
        );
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
    document.body.appendChild(modal);
  }
  modal.className = "fixed inset-0 z-[55] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";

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

  // Check Interactive Timeline links & Age containment
  const { entries: allTimelineEntries } = getAllTimelineEntries(appState.entities);
  const matchedTimelineEntry =
    allTimelineEntries.find((t) => t.codexId === resolvedEntry.id) || null;
  const eventsInThisAge = matchedTimelineEntry?.isAge
    ? getEventsInAge(matchedTimelineEntry, allTimelineEntries)
    : [];
  const containingAges =
    matchedTimelineEntry && !matchedTimelineEntry.isAge
      ? getAgesForEvent(matchedTimelineEntry, allTimelineEntries)
      : [];

  const isQuestEntry = String(resolvedEntry.id || "").startsWith("event-");
  const isNoteEntry = resolvedEntry.categoryId === "note";
  const footerJumpChap = isQuestEntry ? "plot-adventures" : catMeta.chapterId;
  const footerJumpSec = isQuestEntry ? "adventures" : catMeta.sectionId;
  const footerJumpLabel = isQuestEntry
    ? "Edit in Quests"
    : matchedTimelineEntry
    ? "Open in Timeline"
    : `Edit in ${catMeta.chapterLabel.split("›")[0].trim()}`;

  const sourceRecord = resolveCodexSource(appState.entities, resolvedEntry);
  const noteRecord = isNoteEntry ? resolvedEntry.noteRecord || sourceRecord?.record || null : null;
  const noteHasPinnedSpot = isNoteEntry && hasPinnedSpot(noteRecord);
  const canInlineEdit = Boolean(sourceRecord);
  let isEditMode = Boolean(options?.initialMode === "edit" && canInlineEdit);
  let pendingFocusFieldId = String(options?.focusFieldId || "");

  let isEditingAliases = false;
  let isEditingTags = false;
  let isEditingImage = false;

  const detailsHeadingByCategory = {
    pc: { title: "Hero Characteristics", icon: "user-check" },
    "key-npc": { title: "Character Details", icon: "star" },
    "minor-npc": { title: "Character Details", icon: "user" },
    town: { title: "Location Details", icon: "building-2" },
    kingdom: { title: "Realm Details", icon: "castle" },
    market: { title: "Establishment Details", icon: "store" },
    faction: { title: "Faction Details", icon: "flag" },
    enemy: { title: "Threat Profile", icon: "skull" },
    deity: { title: "Divine Details", icon: "sun" },
    item: { title: "Relic & Gear Details", icon: "package" },
    note: { title: "Pinned Spot & Details", icon: "sticky-note" },
    event: {
      title: matchedTimelineEntry?.isAge
        ? "Age / Era Details"
        : isQuestEntry
        ? "Quest Details"
        : "Event Timeline Details",
      icon: matchedTimelineEntry?.isAge ? "hourglass" : "calendar-clock"
    }
  };

  const renderDossier = (activeToast = bannerToast) => {
    const currentAliases = Array.isArray(resolvedEntry.aliases) ? resolvedEntry.aliases : [];
    const currentTags = Array.isArray(resolvedEntry.tags) ? resolvedEntry.tags : [];
    const currentCustomTags = Array.isArray(resolvedEntry.customTags) ? resolvedEntry.customTags : [];
    const currentImage = resolvedEntry.imageUrl || "";
    const metaGrid = Array.isArray(resolvedEntry.metaGrid) ? resolvedEntry.metaGrid : [];
    const detailsHeading = detailsHeadingByCategory[resolvedEntry.categoryId] || {
      title: "Entry Details",
      icon: catMeta.icon
    };
    const chapParts = String(catMeta.chapterLabel || "").split("›").map((s) => s.trim());
    const attachedNotes = isNoteEntry
      ? []
      : getCampaignNotes(appState.entities).filter(
          (n) => n.codexId === resolvedEntry.id || (matchedTimelineEntry && n.timelineEventId === matchedTimelineEntry.id)
        );

    modal.innerHTML = `
      <div class="rpg-panel-ornate rounded-2xl max-w-3xl w-full p-4 sm:p-6 max-h-[90vh] flex flex-col">
        <!-- Pinned Header -->
        <div class="shrink-0">
          <div class="flex items-start justify-between gap-3 mb-2">
            <div class="flex items-start gap-3 min-w-0">
              <div class="rpg-slot-medium w-10 h-10 p-1.5 shrink-0 mt-0.5">
                <i data-lucide="${detailsHeading.icon || catMeta.icon}" class="w-5 h-5 ${isNoteEntry ? "text-emerald-300" : "text-amber-300"}"></i>
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  ${
                    dossierHistoryStack.length > 0 && !isEditMode
                      ? `<button type="button" id="codex-dossier-back-btn"
                          class="rpg-btn-secondary text-[11px] px-2 py-0.5 rounded-md inline-flex items-center gap-1" title="Back to previous dossier">
                          <i data-lucide="arrow-left" class="w-3 h-3"></i>
                          <span>Back</span>
                        </button>`
                      : ""
                  }
                  <h2 class="font-rpg-display text-lg sm:text-2xl font-bold text-amber-100 truncate">
                    ${isEditMode ? `Editing: ${escapeHtml(resolvedEntry.name)}` : escapeHtml(resolvedEntry.name)}
                  </h2>
                  <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${catMeta.badgeClass}">
                    ${escapeHtml(matchedTimelineEntry?.isAge ? "Age / Era" : catMeta.label)}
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
              ${
                canInlineEdit
                  ? `<button type="button" id="codex-dossier-toggle-edit-btn"
                      title="${isEditMode ? "Switch back to View Mode" : "Edit this Codex entry inline"}"
                      class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 ${
                        isEditMode ? "border-amber-400/80 text-amber-200" : ""
                      }">
                      <i data-lucide="${isEditMode ? "eye" : "pencil"}" class="w-3.5 h-3.5 text-amber-300"></i>
                      <span class="hidden sm:inline">${isEditMode ? "View" : "Edit"}</span>
                    </button>`
                  : ""
              }
              ${
                !isNoteEntry
                  ? `<button type="button" id="codex-dossier-note-btn"
                      title="Drop a personal GM Note link on this Codex entry"
                      class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 ${
                        attachedNotes.length > 0 ? "border-emerald-400/80 text-emerald-200" : ""
                      }">
                      <i data-lucide="sticky-note" class="w-3.5 h-3.5 text-emerald-300"></i>
                      <span class="hidden sm:inline">+ Note${attachedNotes.length > 0 ? ` (${attachedNotes.length})` : ""}</span>
                    </button>`
                  : ""
              }
              <button type="button" id="codex-dossier-bookmark-btn"
                title="Drop a Bookmark / To-Do reminder on this Codex entry"
                class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 ${
                  getCampaignBookmarks(appState.entities).some(
                    (b) => !b.completed && (b.codexId === resolvedEntry.id || (matchedTimelineEntry && b.timelineEventId === matchedTimelineEntry.id))
                  )
                    ? "border-amber-400/80 text-amber-200"
                    : ""
                }">
                <i data-lucide="bookmark-plus" class="w-3.5 h-3.5 text-amber-300"></i>
                <span class="hidden sm:inline">Bookmark</span>
              </button>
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

        <!-- Scrollable Dossier Content (View Mode OR Unified Inline Edit Mode) -->
        <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 space-y-4">
          ${
            isEditMode
              ? renderCodexInlineEditFormHtml(resolvedEntry, sourceRecord, {
                  state: appState,
                  aliases: currentAliases,
                  customTags: currentCustomTags,
                  imageUrl: currentImage,
                  chapterId: footerJumpChap,
                  chapterLabel: chapParts[0] || "Campaign Tome",
                  sectionId: footerJumpSec,
                  sectionLabel: chapParts[1] || catMeta.label,
                  timelineEventId: matchedTimelineEntry?.id || ""
                })
              : `
          ${
            activeToast
              ? `<div class="p-3 rounded-xl bg-emerald-950/75 border border-emerald-600/50 text-emerald-200 text-xs flex items-center gap-2">
                  <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0 text-emerald-400"></i>
                  <span>${escapeHtml(activeToast)}</span>
                </div>`
              : ""
          }

          <!-- Hero Portrait / Artwork Banner (AdventureJournal-Style; omitted for simple GM Notes) -->
          ${
            isNoteEntry
              ? ""
              : isEditingImage
              ? `<div class="bg-slate-950/75 border border-amber-500/45 rounded-xl p-3.5 space-y-2.5">
                  <label class="block text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Portrait / Artwork Image URL (syncs to your Chapter Sheet &amp; Codex cards)
                  </label>
                  <div class="flex flex-col sm:flex-row gap-2">
                    <input type="url" id="codex-dossier-image-input" value="${escapeHtml(currentImage)}"
                      placeholder="https://... (leave blank to remove image)"
                      class="flex-1 px-3 py-1.5 rounded-lg text-xs focus:outline-none" />
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button type="button" id="codex-dossier-image-cancel" class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg">Cancel</button>
                      <button type="button" id="codex-dossier-image-save" class="rpg-btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold">Save Image</button>
                    </div>
                  </div>
                </div>`
              : currentImage
              ? `<div class="rf-codex-hero-frame relative w-full h-52 sm:h-64 bg-slate-950/90 border border-slate-800 rounded-xl overflow-hidden shadow-inner group">
                  <img src="${escapeHtml(currentImage)}" alt="${escapeHtml(resolvedEntry.name)}"
                    referrerpolicy="no-referrer"
                    class="w-full h-full object-contain object-top"
                    onerror="this.parentElement.classList.add('hidden')" />
                  <button type="button" id="codex-dossier-edit-image-btn"
                    class="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-slate-950/85 hover:bg-slate-900 border border-slate-700 hover:border-amber-400 text-[11px] font-semibold text-amber-200 inline-flex items-center gap-1 shadow-lg transition">
                    <i data-lucide="image" class="w-3.5 h-3.5"></i>
                    <span>Change Image</span>
                  </button>
                </div>`
              : `<div class="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-950/50 border border-dashed border-slate-800 text-xs">
                  <span class="text-slate-400 inline-flex items-center gap-1.5">
                    <i data-lucide="image" class="w-3.5 h-3.5 text-amber-300/80"></i>
                    <span>No portrait or artwork set yet.</span>
                  </span>
                  <button type="button" id="codex-dossier-edit-image-btn"
                    class="text-[11px] text-amber-300 hover:underline font-semibold shrink-0">
                    + Add Image URL
                  </button>
                </div>`
          }

          <!-- Quick Jump Buttons (Pinned Note Spot / Atlas Sub-Map / Atlas Pin / Relationship Web / Timeline) -->
          ${
            noteHasPinnedSpot || linkedSubMap || hasAtlasAnchor || primaryWebAppearance || matchedTimelineEntry?.chronology?.isDated
              ? `<div class="flex flex-wrap items-center gap-2">
                  ${
                    noteHasPinnedSpot
                      ? `<button type="button" id="codex-note-quick-jump-btn"
                          class="flex-1 min-w-[200px] py-2.5 px-3.5 rounded-xl bg-emerald-900/65 hover:bg-emerald-800/80 border border-emerald-400/55 text-emerald-50 text-xs font-bold flex items-center justify-center gap-2 transition shadow-md">
                          <i data-lucide="map-pin" class="w-4 h-4 text-emerald-300 shrink-0"></i>
                          <span class="truncate">Go to Pinned Spot: ${escapeHtml(formatNotePinnedBreadcrumb(noteRecord) || noteRecord.codexName || "Field")}</span>
                        </button>`
                      : ""
                  }
                  ${
                    matchedTimelineEntry?.chronology?.isDated
                      ? `<button type="button" id="codex-view-on-timeline-btn"
                          class="flex-1 min-w-[180px] py-2.5 px-3.5 rounded-xl bg-amber-600/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-100 text-xs font-bold flex items-center justify-center gap-2 transition">
                          <i data-lucide="calendar-clock" class="w-4 h-4 text-amber-300 shrink-0"></i>
                          <span>View on Timeline</span>
                        </button>`
                      : ""
                  }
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

          <!-- Tags & Aliases Strip -->
          <div class="bg-slate-950/55 border border-slate-800/80 rounded-xl px-3.5 py-2.5 space-y-2">
            <!-- Tags Row -->
            ${
              isEditingTags
                ? `<div class="space-y-2">
                    <label class="block text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      Custom Tags (comma-separated — filterable in Codex Archive)
                    </label>
                    <div class="flex flex-col sm:flex-row gap-2">
                      <input type="text" id="codex-dossier-tags-input" value="${escapeHtml(currentCustomTags.join(", "))}"
                        placeholder="e.g., Royalty, Quest Giver, Port City, Secret Spy"
                        class="flex-1 px-3 py-1.5 rounded-lg text-xs focus:outline-none" />
                      <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" id="codex-dossier-tags-cancel" class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg">Cancel</button>
                        <button type="button" id="codex-dossier-tags-save" class="rpg-btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold">Save</button>
                      </div>
                    </div>
                  </div>`
                : `<div class="flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-1.5 flex-wrap text-xs min-w-0">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">Tags:</span>
                      ${
                        currentTags.length > 0
                          ? currentTags
                              .map(
                                (tg) =>
                                  `<span class="rf-codex-tag-chip px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 text-[10px] uppercase font-bold tracking-wider">${escapeHtml(tg)}</span>`
                              )
                              .join("")
                          : `<span class="text-[11px] text-slate-500 italic">None</span>`
                      }
                    </div>
                    <button type="button" id="codex-dossier-edit-tags-btn"
                      class="text-[11px] text-amber-300 hover:underline font-semibold shrink-0">
                      ${currentCustomTags.length > 0 ? "Edit Tags" : "+ Add Tags"}
                    </button>
                  </div>`
            }

            <!-- Aliases Row (omitted for GM Notes since Notes do not auto-link prose) -->
            ${
              isNoteEntry
                ? ""
                : `<div class="pt-2 border-t border-slate-800/70">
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
            </div>`
            }
          </div>

          <!-- Structured Characteristics / Details Grid (AdventureJournal-Style) -->
          ${
            metaGrid.length > 0
              ? `<div class="bg-slate-950/65 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h3 class="text-xs font-bold uppercase tracking-wider text-amber-300 border-b border-slate-800 pb-1.5 flex items-center gap-1.5">
                    <i data-lucide="${detailsHeading.icon}" class="w-3.5 h-3.5"></i>
                    <span>${escapeHtml(detailsHeading.title)}</span>
                  </h3>
                  <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    ${metaGrid
                      .map(
                        (m) => `
                        <div class="min-w-0">
                          <span class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">${escapeHtml(m.label)}</span>
                          <div class="text-slate-100 font-medium leading-snug break-words">
                            ${linkifyHtmlWithCodex(escapeHtml(String(m.value).trim()), appState.entities, { excludeId: resolvedEntry.id })}
                          </div>
                        </div>
                      `
                      )
                      .join("")}
                  </div>
                </div>`
              : ""
          }

          ${
            populatedFields.length === 0 && (isNoteEntry || metaGrid.length === 0)
              ? `<div class="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-300">
                  ${
                    isNoteEntry
                      ? `This GM Note is empty right now. Click <strong>Edit Note</strong> below to start writing your personal notes.`
                      : `No detailed notes have been written for <strong>${escapeHtml(resolvedEntry.name)}</strong> yet. Click <strong>Edit Entry</strong> below to flesh out their full profile!`
                  }
                </div>`
              : populatedFields.length > 0
              ? `<div class="space-y-3">
                  ${populatedFields
                    .map(
                      (f) => `
                    <div class="bg-slate-950/65 border border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-1.5">
                      <div class="text-[11px] font-bold uppercase tracking-wider text-amber-300 border-b border-slate-800/70 pb-1">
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
              : ""
          }

          <!-- Events Within This Age (for AGE category entries) -->
          ${
            matchedTimelineEntry?.isAge
              ? `<div class="bg-purple-950/35 border border-purple-500/45 rounded-xl p-4 space-y-3">
                  <div class="flex items-center justify-between gap-2 flex-wrap border-b border-purple-500/30 pb-2">
                    <div class="flex items-center gap-2">
                      <i data-lucide="hourglass" class="w-4 h-4 text-purple-300"></i>
                      <span class="text-xs font-bold uppercase tracking-wider text-purple-200">
                        Events in This Age (${eventsInThisAge.length})
                      </span>
                    </div>
                    <button type="button" id="codex-add-event-in-age-btn"
                      class="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-purple-700/60 hover:bg-purple-600/80 border border-purple-400/40 text-purple-100 transition">
                      + Add Event in Age
                    </button>
                  </div>
                  ${
                    eventsInThisAge.length === 0
                      ? `<p class="text-xs text-slate-300 leading-relaxed">
                          No recorded events fall between <strong>${escapeHtml(matchedTimelineEntry.chronology.dateRangeLabel)}</strong> yet. Add Event Codex entries with dates inside this span and they will automatically appear here in chronological order.
                        </p>`
                      : `<div class="space-y-2">
                          ${eventsInThisAge
                            .map((ev) => {
                              const evCodex = fullRegistry.find((r) => r.id === ev.codexId) || fullRegistry.find((r) => r.normName === ev.title.toLowerCase());
                              const accent = ev.color || ev.catMeta.accentHex;
                              return `
                                <div class="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 hover:border-amber-400/50 transition flex items-start justify-between gap-3"
                                  style="border-left: 3px solid ${escapeHtml(accent)};">
                                  <div class="min-w-0 flex-1 space-y-0.5">
                                    <div class="flex items-center gap-2 flex-wrap">
                                      ${
                                        evCodex
                                          ? `<button type="button" data-codex-id="${escapeHtml(evCodex.id)}" data-codex-name="${escapeHtml(evCodex.name)}"
                                              class="codex-inline-link text-xs sm:text-sm font-bold text-white hover:text-amber-200 underline text-left">
                                              ${escapeHtml(ev.title)}
                                            </button>`
                                          : `<span class="text-xs sm:text-sm font-bold text-white">${escapeHtml(ev.title)}</span>`
                                      }
                                      <span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full border ${ev.catMeta.badgeClass}">
                                        ${escapeHtml(ev.catMeta.shortLabel)}
                                      </span>
                                    </div>
                                    <div class="text-[11px] font-semibold text-amber-300/90">
                                      ${escapeHtml(ev.chronology.dateRangeLabel)}
                                    </div>
                                    ${
                                      ev.summary
                                        ? `<p class="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">${escapeHtml(ev.summary)}</p>`
                                        : ""
                                    }
                                  </div>
                                  ${
                                    evCodex
                                      ? `<button type="button" data-codex-id="${escapeHtml(evCodex.id)}" data-codex-name="${escapeHtml(evCodex.name)}"
                                          class="codex-inline-link text-[11px] text-amber-300 hover:underline font-semibold shrink-0">
                                          Open ↗
                                        </button>`
                                      : ""
                                  }
                                </div>
                              `;
                            })
                            .join("")}
                        </div>`
                  }
                </div>`
              : ""
          }

          <!-- Containing Ages (for regular Events falling within one or more Ages) -->
          ${
            !matchedTimelineEntry?.isAge && containingAges.length > 0
              ? `<div class="bg-purple-950/30 border border-purple-500/35 rounded-xl px-3.5 py-2.5 flex items-center gap-2 flex-wrap">
                  <span class="text-[10px] font-bold uppercase tracking-wider text-purple-300 flex items-center gap-1 shrink-0">
                    <i data-lucide="hourglass" class="w-3.5 h-3.5"></i>
                    <span>Part of Age:</span>
                  </span>
                  ${containingAges
                    .map((age) => {
                      const ageCodex = fullRegistry.find((r) => r.id === age.codexId);
                      if (ageCodex) {
                        return `<button type="button" data-codex-id="${escapeHtml(ageCodex.id)}" data-codex-name="${escapeHtml(ageCodex.name)}"
                          class="codex-inline-link px-2.5 py-0.5 rounded-full bg-purple-900/60 hover:bg-purple-800/80 border border-purple-400/50 text-purple-100 text-[11px] font-semibold transition">
                          ${escapeHtml(age.title)} (${escapeHtml(age.chronology.dateRangeLabel)})
                        </button>`;
                      }
                      return `<span class="px-2.5 py-0.5 rounded-full bg-purple-900/60 border border-purple-400/50 text-purple-100 text-[11px] font-semibold">${escapeHtml(age.title)}</span>`;
                    })
                    .join("")}
                </div>`
              : ""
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

          <!-- Linked GM Notes pinned directly to this Codex entry -->
          ${
            !isNoteEntry && attachedNotes.length > 0
              ? `<div class="bg-emerald-950/30 border border-emerald-500/40 rounded-xl p-3.5 space-y-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                      <i data-lucide="sticky-note" class="w-3.5 h-3.5"></i>
                      <span>Linked GM Notes (${attachedNotes.length})</span>
                    </span>
                  </div>
                  <div class="space-y-2">
                    ${attachedNotes
                      .map((n) => {
                        const snippet = String(n.body || "").replace(/\s+/g, " ").trim().slice(0, 140);
                        return `
                          <button type="button" data-open-attached-note-id="note-${escapeHtml(n.id)}"
                            class="codex-attached-note-open-btn w-full text-left p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 hover:border-emerald-400/60 transition flex items-start justify-between gap-2.5">
                            <div class="min-w-0">
                              <div class="text-xs font-bold text-emerald-200 truncate">${escapeHtml(n.title || "Untitled Note")}</div>
                              ${
                                snippet
                                  ? `<p class="text-[11px] text-slate-300 mt-0.5 line-clamp-2 leading-relaxed">${escapeHtml(snippet)}</p>`
                                  : `<p class="text-[11px] text-slate-500 italic mt-0.5">Empty note — click to open and write...</p>`
                              }
                            </div>
                            <span class="text-[11px] text-emerald-300 font-semibold shrink-0">Open ↗</span>
                          </button>
                        `;
                      })
                      .join("")}
                  </div>
                </div>`
              : ""
          }

          ${
            isNoteEntry
              ? ""
              : `<div class="bg-slate-950/65 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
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
          </div>`
          }
          `
          }
        </div>

        <!-- Pinned Footer -->
        <div class="shrink-0">
          <div class="rpg-divider my-3"></div>
          ${
            isEditMode
              ? `<div class="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <button type="button" id="codex-inline-delete-btn"
                      class="px-3 py-2 rounded-lg text-xs font-semibold bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/45 text-rose-200 transition">
                      ${isNoteEntry ? "Delete Note" : "Delete Entry"}
                    </button>
                  </div>
                  <div class="flex items-center gap-2 flex-wrap">
                    <button type="button" id="codex-inline-cancel-btn" class="rpg-btn-secondary px-4 py-2 text-xs font-medium rounded-lg">
                      Cancel
                    </button>
                    <button type="button" id="codex-inline-save-btn" class="rpg-btn-primary px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5">
                      <i data-lucide="save" class="w-3.5 h-3.5"></i>
                      <span>Save Changes</span>
                    </button>
                  </div>
                </div>`
              : `<div class="flex items-center justify-between gap-2 flex-wrap">
                  <button type="button" id="close-codex-dossier-footer-btn" class="rpg-btn-secondary px-4 py-2 text-xs font-medium rounded-lg">
                    Close
                  </button>
                  <div class="flex items-center gap-2 flex-wrap">
                    ${
                      canInlineEdit
                        ? `<button type="button" id="codex-dossier-footer-edit-btn"
                            class="${isNoteEntry && !noteHasPinnedSpot ? "rpg-btn-primary" : "rpg-btn-secondary"} px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5">
                            <i data-lucide="pencil" class="w-3.5 h-3.5 text-amber-300"></i>
                            <span>${isNoteEntry ? "Edit Note" : "Edit Entry"}</span>
                          </button>`
                        : ""
                    }
                    ${
                      isNoteEntry
                        ? noteHasPinnedSpot
                          ? `<button type="button" id="codex-note-jump-spot-btn"
                              class="rpg-btn-primary px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5">
                              <i data-lucide="map-pin" class="w-3.5 h-3.5"></i>
                              <span>Go to Pinned Spot ↗</span>
                            </button>`
                          : ""
                        : `<button type="button" data-jump-chap="${footerJumpChap}" data-jump-sec="${footerJumpSec}"
                            class="codex-jump-btn rpg-btn-primary px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5">
                            <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                            <span>${escapeHtml(footerJumpLabel)} ↗</span>
                          </button>`
                    }
                  </div>
                </div>`
          }
        </div>
      </div>
    `;

    modal.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(modal);
    if (isEditMode) {
      wireCodexInlineEditForm(modal);
      if (pendingFocusFieldId) {
        const targetId = pendingFocusFieldId;
        pendingFocusFieldId = "";
        setTimeout(() => {
          const f = modal.querySelector(`#${CSS.escape(targetId)}`);
          if (f) {
            f.scrollIntoView({ behavior: "smooth", block: "center" });
            f.focus({ preventScroll: true });
            const box = f.parentElement || f;
            box.classList.remove("rpg-bookmark-flash");
            void box.offsetWidth;
            box.classList.add("rpg-bookmark-flash");
            setTimeout(() => box.classList.remove("rpg-bookmark-flash"), 2400);
          }
        }, 60);
      }
    }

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

    const enterEditMode = () => {
      isEditMode = true;
      renderDossier("");
    };
    const exitEditMode = () => {
      isEditMode = false;
      renderDossier("");
    };

    modal.querySelector("#codex-dossier-toggle-edit-btn")?.addEventListener("click", () => {
      if (isEditMode) exitEditMode();
      else enterEditMode();
    });
    modal.querySelector("#codex-dossier-footer-edit-btn")?.addEventListener("click", enterEditMode);
    modal.querySelector("#codex-inline-cancel-btn")?.addEventListener("click", exitEditMode);

    modal.querySelector("#codex-inline-save-btn")?.addEventListener("click", async () => {
      const saveBtn = modal.querySelector("#codex-inline-save-btn");
      const errEl = modal.querySelector("#cx-edit-error");
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
      }
      try {
        const { updatedName, codexId } = await saveCodexInlineEditForm(appState, resolvedEntry, modal, {
          saveAliasesFn: saveCodexEntryAliases,
          saveTagsFn: saveCodexEntryTags,
          saveImageFn: saveCodexEntryImage
        });
        if (codexTimelineHandlers.onCodexMutated) {
          codexTimelineHandlers.onCodexMutated();
        }
        const refreshed = buildCodexRegistry(appState.entities);
        const updated =
          refreshed.find((r) => r.id === codexId) ||
          refreshed.find((r) => r.normName === updatedName.toLowerCase()) ||
          resolvedEntry;
        openCodexDossierModal(updated, `Saved changes to "${updatedName}".`, {
          popHistory: true,
          initialMode: "view"
        });
      } catch (err) {
        console.error("Failed to save Codex entry inline:", err);
        if (errEl) {
          errEl.textContent = err?.message || "Failed to save changes. Please try again.";
          errEl.classList.remove("hidden");
        }
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = "Save Changes";
        }
      }
    });

    modal.querySelector("#codex-inline-delete-btn")?.addEventListener("click", async () => {
      if (!confirm(`Delete "${resolvedEntry.name}" from your Codex and campaign?`)) return;
      try {
        await deleteCodexSourceRecord(appState, resolvedEntry);
        if (codexTimelineHandlers.onCodexMutated) {
          codexTimelineHandlers.onCodexMutated();
        }
        closeModal();
      } catch (err) {
        console.error("Failed to delete Codex entry:", err);
      }
    });

    modal.querySelector("#codex-dossier-back-btn")?.addEventListener("click", () => {
      const prev = dossierHistoryStack.pop();
      if (prev) {
        openCodexDossierModal(prev, "", { popHistory: true });
      }
    });

    const jumpToNoteSpot = () => {
      if (!noteHasPinnedSpot) return;
      closeModal();
      navigateToNoteSpot(noteRecord);
    };
    modal.querySelector("#codex-note-quick-jump-btn")?.addEventListener("click", jumpToNoteSpot);
    modal.querySelector("#codex-note-jump-spot-btn")?.addEventListener("click", jumpToNoteSpot);

    modal.querySelectorAll(".codex-attached-note-open-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-open-attached-note-id");
        const targetNote = buildCodexRegistry(appState.entities).find((r) => r.id === targetId);
        if (targetNote) {
          openCodexDossierModal(targetNote, "", { pushHistory: true });
        }
      });
    });

    modal.querySelector("#codex-dossier-note-btn")?.addEventListener("click", () => {
      const chapParts = String(catMeta.chapterLabel || "").split("›").map((s) => s.trim());
      openCreateEntityNoteModal({
        title: `${resolvedEntry.name} — Notes`,
        chapterId: footerJumpChap,
        chapterLabel: chapParts[0] || "Campaign Tome",
        sectionId: footerJumpSec,
        sectionLabel: chapParts[1] || catMeta.label,
        subItemName: resolvedEntry.name,
        fieldLabel: matchedTimelineEntry?.isAge
          ? "Age / Era Codex Entry"
          : matchedTimelineEntry
          ? "Timeline Event Codex Entry"
          : `${catMeta.label} Codex Entry`,
        snippet: resolvedEntry.subtitle || resolvedEntry.snippet || "",
        codexId: resolvedEntry.id,
        codexName: resolvedEntry.name,
        timelineEventId: matchedTimelineEntry?.id || "",
        onSaved: (newNote) => {
          renderDossier(`Saved GM Note "${newNote.title}" and linked it to "${resolvedEntry.name}"!`);
        }
      });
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

    modal.querySelector("#codex-view-on-timeline-btn")?.addEventListener("click", () => {
      closeModal();
      if (codexTimelineHandlers.onViewOnTimeline) {
        codexTimelineHandlers.onViewOnTimeline({
          eventId: matchedTimelineEntry?.id || null,
          codexId: resolvedEntry.id
        });
      } else if (codexNavCallback) {
        codexNavCallback("plot-adventures", "timeline");
      }
    });

    modal.querySelector("#codex-add-event-in-age-btn")?.addEventListener("click", () => {
      if (!matchedTimelineEntry) return;
      const ageRef = resolvedEntry;
      openDefineCodexModal("", "event", {
        eventCategory: "event",
        startDate: normalizeDatePart(matchedTimelineEntry.startDate),
        endDate: normalizeDatePart(matchedTimelineEntry.startDate),
        onCreated: () => {
          openCodexDossierModal(ageRef, `Added a new event inside "${ageRef.name}"!`, {
            popHistory: true
          });
        }
      });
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

    modal.querySelector("#codex-dossier-edit-image-btn")?.addEventListener("click", () => {
      isEditingImage = true;
      renderDossier("");
      modal.querySelector("#codex-dossier-image-input")?.focus();
    });

    modal.querySelector("#codex-dossier-image-cancel")?.addEventListener("click", () => {
      isEditingImage = false;
      renderDossier("");
    });

    modal.querySelector("#codex-dossier-image-save")?.addEventListener("click", async () => {
      const val = modal.querySelector("#codex-dossier-image-input")?.value || "";
      const saveBtn = modal.querySelector("#codex-dossier-image-save");
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
      }
      try {
        const savedUrl = await saveCodexEntryImage(appState, resolvedEntry, val);
        resolvedEntry.imageUrl = savedUrl;
        isEditingImage = false;
        renderDossier(
          savedUrl
            ? `Updated portrait / artwork for "${resolvedEntry.name}".`
            : `Removed image for "${resolvedEntry.name}".`
        );
      } catch (err) {
        console.error("Failed to save Codex image:", err);
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = "Save Image";
        }
      }
    });

    modal.querySelector("#codex-dossier-edit-tags-btn")?.addEventListener("click", () => {
      isEditingTags = true;
      renderDossier("");
      modal.querySelector("#codex-dossier-tags-input")?.focus();
    });

    modal.querySelector("#codex-dossier-tags-cancel")?.addEventListener("click", () => {
      isEditingTags = false;
      renderDossier("");
    });

    modal.querySelector("#codex-dossier-tags-save")?.addEventListener("click", async () => {
      const val = modal.querySelector("#codex-dossier-tags-input")?.value || "";
      const saveBtn = modal.querySelector("#codex-dossier-tags-save");
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";
      }
      try {
        const nextCustomTags = await saveCodexEntryTags(appState, resolvedEntry.name, val);
        const refreshed = buildCodexRegistry(appState.entities).find((r) => r.id === resolvedEntry.id);
        resolvedEntry.customTags = nextCustomTags;
        resolvedEntry.tags = refreshed?.tags || nextCustomTags;
        isEditingTags = false;
        renderDossier(
          nextCustomTags.length > 0
            ? `Saved ${nextCustomTags.length} custom tag${nextCustomTags.length === 1 ? "" : "s"} for "${resolvedEntry.name}".`
            : `Cleared custom tags for "${resolvedEntry.name}".`
        );
      } catch (err) {
        console.error("Failed to save Codex tags:", err);
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = "Save";
        }
      }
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

    modal.querySelector("#codex-dossier-bookmark-btn")?.addEventListener("click", () => {
      const chapParts = String(catMeta.chapterLabel || "").split("›").map((s) => s.trim());
      openCreateEntityBookmarkModal({
        title: matchedTimelineEntry?.isAge ? `Age: ${resolvedEntry.name}` : resolvedEntry.name,
        chapterId: footerJumpChap,
        chapterLabel: chapParts[0] || "Campaign Tome",
        sectionId: footerJumpSec,
        sectionLabel: chapParts[1] || catMeta.label,
        subItemName: resolvedEntry.name,
        fieldLabel: matchedTimelineEntry?.isAge
          ? "Age / Era Codex Entry"
          : matchedTimelineEntry
          ? "Timeline Event Codex Entry"
          : `${catMeta.label} Codex Entry`,
        snippet: resolvedEntry.subtitle || resolvedEntry.snippet || "",
        codexId: resolvedEntry.id,
        codexName: resolvedEntry.name,
        timelineEventId: matchedTimelineEntry?.id || "",
        onSaved: () => {
          renderDossier(`Added a Bookmark for "${resolvedEntry.name}" in GM Tools → Bookmarks & To-Do!`);
        }
      });
    });

    modal.querySelectorAll(".codex-jump-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chapId = btn.getAttribute("data-jump-chap");
        const secId = btn.getAttribute("data-jump-sec");
        closeModal();
        if (chapId === "plot-adventures" && secId === "timeline" && matchedTimelineEntry && codexTimelineHandlers.onViewOnTimeline) {
          codexTimelineHandlers.onViewOnTimeline({
            eventId: matchedTimelineEntry.id,
            codexId: resolvedEntry.id
          });
          return;
        }
        if (codexNavCallback && chapId) {
          const targetOpts =
            chapId === "campaign-setting" && resolvedEntry?.settingItemId
              ? { itemId: resolvedEntry.settingItemId }
              : null;
          codexNavCallback(chapId, secId, targetOpts);
        }
      });
    });
  };

  renderDossier(bannerToast);
}

// ============================================================================
// 6. FULL CODEX DIRECTORY MODAL (ADVENTUREJOURNAL-STYLE ARCHIVE & IMAGE CARDS)
// ============================================================================

export function openCodexDirectoryModal(initialCategoryFilter = null) {
  if (typeof initialCategoryFilter === "string" && initialCategoryFilter) {
    activeDirectoryFilter = initialCategoryFilter;
  }

  let modal = document.getElementById("realmforge-codex-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-codex-modal";
    document.body.appendChild(modal);
  }
  modal.className = "fixed inset-0 z-[55] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4";

  const registry = buildCodexRegistry(appState.entities);
  const atlasDoc = appState.entities.find((e) => e.type === "interactive-atlas")?.systemData || {};
  const pinnedCodexIds = new Set(
    [
      ...(atlasDoc.pins || []).map((p) => p.codexId),
      ...(atlasDoc.maps || []).map((m) => m.linkedCodexId),
      ...(atlasDoc.routes || []).map((r) => r.codexId)
    ].filter(Boolean)
  );

  const websDoc = appState.entities.find((e) => e.type === "relationship-webs")?.systemData || {};
  const webNodeIds = new Set();
  const webNodeNames = new Set();
  (websDoc.webs || []).forEach((w) => {
    (w.nodes || []).forEach((n) => {
      if (n.id) webNodeIds.add(n.id);
      if (n.name) webNodeNames.add(String(n.name).trim().toLowerCase());
    });
  });

  // Extract all unique tags across the Codex and group alphabetically (A–Z, #)
  const allTags = [...new Set(registry.flatMap((c) => c.tags || []))].sort((a, b) =>
    a.localeCompare(b)
  );
  // Drop stale active tags that no longer exist
  for (const t of [...activeDirectoryTags]) {
    if (!allTags.includes(t)) activeDirectoryTags.delete(t);
  }
  const groupedTags = {};
  allTags.forEach((tag) => {
    let letter = tag.charAt(0).toUpperCase();
    if (!/[A-Z]/.test(letter)) letter = "#";
    if (!groupedTags[letter]) groupedTags[letter] = [];
    groupedTags[letter].push(tag);
  });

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
    const isOnWeb = webNodeIds.has(item.id) || webNodeNames.has(item.normName);
    const cardTags = (item.tags || []).slice(0, 4);
    const aliases = Array.isArray(item.aliases) ? item.aliases : [];
    const snippetText = item.snippet || (aliases.length > 0 ? `aka ${aliases.join(", ")}` : "");

    return `
      <button type="button" data-open-codex-entry="${escapeHtml(item.id)}"
        class="open-codex-entry-card rf-codex-card group relative text-left p-0 rounded-xl bg-slate-950/75 border border-slate-800 hover:border-amber-400/70 hover:-translate-y-[1px] transition-all duration-200 flex items-stretch overflow-hidden h-24 shadow-sm hover:shadow-lg w-full">
        <!-- Left hover accent strip -->
        <div class="rf-codex-card-accent absolute top-0 left-0 w-1 h-full bg-slate-600/70 group-hover:bg-amber-400 transition-colors z-20"></div>

        <!-- Edge-to-edge Portrait / Artwork Thumbnail (or Category Emblem Fallback) -->
        ${
          item.imageUrl
            ? `<div class="w-20 sm:w-24 h-full shrink-0 border-r border-slate-800/90 bg-slate-900 overflow-hidden relative z-10">
                <img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.name)}"
                  loading="lazy" decoding="async" referrerpolicy="no-referrer"
                  class="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                  onerror="this.parentElement.innerHTML='<div class=\\'w-full h-full flex items-center justify-center bg-slate-900/90 text-amber-300/60\\'><span class=\\'text-xs font-bold uppercase\\'>${escapeHtml(cat.shortLabel.slice(0, 2))}</span></div>'" />
              </div>`
            : `<div class="w-14 sm:w-16 h-full shrink-0 border-r border-slate-800/80 bg-slate-900/70 flex items-center justify-center relative z-10">
                <i data-lucide="${cat.icon}" class="w-5 h-5 text-amber-300/75 group-hover:text-amber-300 transition-colors"></i>
              </div>`
        }

        <!-- Card Text Body -->
        <div class="p-2.5 sm:p-3 flex-1 flex flex-col justify-center min-w-0 relative z-10">
          <div class="flex items-start justify-between gap-1.5 mb-1">
            <h3 class="font-rpg-display font-bold text-xs sm:text-sm text-amber-100 truncate leading-tight" title="${escapeHtml(item.name)}">
              ${escapeHtml(item.name)}
            </h3>
            <div class="flex items-center gap-1 shrink-0">
              ${
                isPinned
                  ? `<span class="text-amber-300" title="Linked on Interactive Atlas"><i data-lucide="map-pin" class="w-3 h-3"></i></span>`
                  : ""
              }
              ${
                isOnWeb
                  ? `<span class="text-indigo-300" title="Linked on Relationship Web"><i data-lucide="network" class="w-3 h-3"></i></span>`
                  : ""
              }
            </div>
          </div>

          ${
            cardTags.length > 0
              ? `<div class="flex items-center gap-1 mb-1 flex-wrap overflow-hidden max-h-[19px]">
                  ${cardTags
                    .map(
                      (t) =>
                        `<span class="rf-codex-tag-chip text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700/80 text-slate-300 truncate max-w-[92px]" title="${escapeHtml(t)}">${escapeHtml(t)}</span>`
                    )
                    .join("")}
                </div>`
              : ""
          }

          <p class="text-[11px] text-slate-400 truncate italic leading-tight">
            ${snippetText ? `“${escapeHtml(snippetText)}”` : "No description recorded yet..."}
          </p>
        </div>
      </button>
    `;
  };

  const renderDirectory = () => {
    const q = activeDirectorySearch.trim().toLowerCase();
    const hasTagFilters = activeDirectoryTags.size > 0;

    const filtered = registry.filter((item) => {
      const matchesCat = activeDirectoryFilter === "all" || item.categoryId === activeDirectoryFilter;
      const matchesText =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(q)) ||
        (item.snippet && item.snippet.toLowerCase().includes(q)) ||
        (item.aliases || []).some((al) => al.toLowerCase().includes(q)) ||
        (item.tags || []).some((tg) => tg.toLowerCase().includes(q));

      let matchesTags = true;
      if (hasTagFilters) {
        const itemTagsLower = new Set((item.tags || []).map((t) => t.toLowerCase()));
        for (const reqTag of activeDirectoryTags) {
          if (!itemTagsLower.has(reqTag.toLowerCase())) {
            matchesTags = false;
            break;
          }
        }
      }

      return matchesCat && matchesText && matchesTags;
    });

    const groupedFolders = CODEX_CATEGORIES.map((cat) => ({
      cat,
      items: filtered
        .filter((item) => item.categoryId === cat.id)
        .sort((a, b) => a.name.localeCompare(b.name))
    })).filter((g) => g.items.length > 0);

    const anyExpanded = groupedFolders.some((g) => !directoryCollapsedCategories.has(g.cat.id));
    const isFiltering = Boolean(q) || hasTagFilters;

    const tagsDrawerHtml =
      allTags.length === 0
        ? `<p class="text-xs text-slate-400 italic py-2">No tags yet. Open any entry to add custom tags, or fill in roles, classes, and locations.</p>`
        : Object.keys(groupedTags)
            .sort()
            .map(
              (letter) => `
              <div class="mb-3 last:mb-0">
                <div class="sticky top-0 bg-slate-900/95 text-amber-200 font-bold text-[10px] px-2 py-0.5 rounded uppercase tracking-widest border border-slate-700/80 z-10">${letter}</div>
                <div class="flex flex-wrap gap-1.5 mt-1.5 pl-0.5">
                  ${groupedTags[letter]
                    .map((tag) => {
                      const isActive = activeDirectoryTags.has(tag);
                      return `<button type="button" data-codex-filter-tag="${escapeHtml(tag)}"
                        class="codex-tag-filter-btn px-2 py-1 rounded text-[10px] uppercase font-bold border transition ${
                          isActive
                            ? "bg-amber-500/25 border-amber-400 text-amber-100 shadow-sm"
                            : "bg-slate-950/80 border-slate-700/80 text-slate-300 hover:border-amber-400/60 hover:text-amber-200"
                        }">${escapeHtml(tag)}</button>`;
                    })
                    .join("")}
                </div>
              </div>
            `
            )
            .join("");

    modal.innerHTML = `
      <div class="rpg-panel-ornate rounded-2xl max-w-5xl w-full p-4 sm:p-6 max-h-[90vh] flex flex-col">
        <!-- Pinned Header & Archive Search -->
        <div class="shrink-0">
          <div class="flex items-center justify-between gap-3 mb-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="rpg-slot-small w-9 h-9 p-1 shrink-0">
                <i data-lucide="book-marked" class="w-5 h-5 text-amber-300"></i>
              </div>
              <div class="min-w-0">
                <h2 class="font-rpg-display text-base sm:text-xl font-bold text-amber-100 truncate">
                  Campaign Codex Archive (${registry.length})
                </h2>
                <p class="text-[11px] text-slate-400 truncate">
                  Browse portraits, dossiers, and tags • Type 3+ letters in any text box for live autocomplete.
                </p>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" id="codex-dir-new-btn" class="rpg-btn-primary text-xs px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>New Entry</span>
              </button>
              <button type="button" id="close-codex-dir-btn" class="rpg-icon-btn w-7 h-7" title="Close">
                <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                     data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                     alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
              </button>
            </div>
          </div>

          <!-- Search Bar + Category & Expand Controls -->
          <div class="space-y-2 mt-3">
            <div class="flex flex-col sm:flex-row gap-2">
              <div class="relative flex-1">
                <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                <input type="text" id="codex-dir-search-input" value="${escapeHtml(activeDirectorySearch)}"
                  placeholder="Search the archives by name, alias, tag, or lore..."
                  class="w-full pl-9 pr-3 py-2 rounded-lg text-xs sm:text-sm font-medium focus:outline-none" />
              </div>
              <div class="flex items-center gap-2">
                <select id="codex-dir-cat-select" class="flex-1 sm:flex-none px-3 py-2 rounded-lg text-xs focus:outline-none">
                  <option value="all" ${activeDirectoryFilter === "all" ? "selected" : ""}>All Categories (${registry.length})</option>
                  ${CODEX_CATEGORIES.map((c) => {
                    const cnt = registry.filter((r) => r.categoryId === c.id).length;
                    return `<option value="${c.id}" ${activeDirectoryFilter === c.id ? "selected" : ""}>${escapeHtml(c.label)} (${cnt})</option>`;
                  }).join("")}
                </select>
                ${
                  activeDirectoryFilter === "all" && groupedFolders.length > 1 && !isFiltering
                    ? `<button type="button" id="codex-dir-toggle-all-btn" class="rpg-btn-secondary text-[11px] px-2.5 py-2 rounded-lg shrink-0">
                        ${anyExpanded ? "Collapse All" : "Expand All"}
                      </button>`
                    : ""
                }
              </div>
            </div>

            <!-- Collapsible Alphabetical Filter by Tags -->
            ${
              allTags.length > 0
                ? `<div class="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden">
                    <button type="button" id="codex-dir-tag-drawer-toggle"
                      class="w-full flex items-center justify-between px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-300 hover:text-amber-200 transition">
                      <span class="inline-flex items-center gap-1.5">
                        <i data-lucide="tags" class="w-3.5 h-3.5 text-amber-300"></i>
                        <span>Filter by Tags</span>
                        ${
                          hasTagFilters
                            ? `<span class="px-1.5 py-0.5 rounded-full text-[9px] bg-amber-500/25 border border-amber-400/50 text-amber-200">${activeDirectoryTags.size} active</span>`
                            : ""
                        }
                      </span>
                      <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-slate-400 transition-transform ${isTagFilterDrawerOpen ? "rotate-180" : ""}"></i>
                    </button>
                    <div class="${isTagFilterDrawerOpen ? "" : "hidden"} p-3 border-t border-slate-800 space-y-2">
                      <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/80">
                        <span class="text-[10px] text-slate-400 italic">Entries must match all selected tags.</span>
                        ${
                          hasTagFilters
                            ? `<button type="button" id="codex-dir-clear-tags-btn" class="rpg-btn-secondary text-[10px] px-2.5 py-1 rounded">Clear Filters</button>`
                            : ""
                        }
                      </div>
                      <div class="max-h-40 overflow-y-auto pr-1">
                        ${tagsDrawerHtml}
                      </div>
                    </div>
                  </div>`
                : ""
            }
          </div>

          <div class="rpg-divider my-3"></div>
        </div>

        <!-- Scrollable Collapsible Archive Folders & Image Cards -->
        <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 space-y-3.5">
          ${
            filtered.length === 0
              ? `<div class="text-center py-12 px-4 space-y-2">
                  <i data-lucide="book-open" class="w-10 h-10 text-slate-500 mx-auto opacity-60"></i>
                  <p class="font-rpg-display text-sm text-amber-200">No Matching Codex Entries</p>
                  <p class="text-xs text-slate-400">
                    Try clearing your search or tag filters, highlight any name in a text box, or click <strong>+ New Entry</strong> to add one.
                  </p>
                </div>`
              : activeDirectoryFilter !== "all"
              ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  ${filtered
                    .slice()
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map(renderEntryCard)
                    .join("")}
                </div>`
              : groupedFolders
                  .map(({ cat, items }) => {
                    const isOpen = isFiltering || !directoryCollapsedCategories.has(cat.id);
                    return `
                      <div class="rf-codex-folder rounded-xl border border-slate-800/95 bg-slate-950/45 overflow-hidden shadow-sm">
                        <button type="button" data-toggle-codex-folder="${cat.id}"
                          class="codex-folder-toggle w-full px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2 bg-slate-900/90 hover:bg-slate-800/90 transition text-left">
                          <span class="flex items-center gap-2.5 min-w-0">
                            <i data-lucide="${cat.icon}" class="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 shrink-0"></i>
                            <span class="font-rpg-display text-sm sm:text-base font-bold text-amber-200 truncate tracking-wide">${escapeHtml(cat.label)}</span>
                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-950/90 border border-slate-700 text-slate-300 shrink-0">${items.length}</span>
                          </span>
                          <i data-lucide="chevron-down" class="w-4 h-4 text-slate-400 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}"></i>
                        </button>
                        <div class="${isOpen ? "" : "hidden"} p-3 sm:p-3.5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 border-t border-slate-800/80">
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

    modal.querySelector("#codex-dir-tag-drawer-toggle")?.addEventListener("click", () => {
      isTagFilterDrawerOpen = !isTagFilterDrawerOpen;
      renderDirectory();
    });

    modal.querySelector("#codex-dir-clear-tags-btn")?.addEventListener("click", () => {
      activeDirectoryTags.clear();
      renderDirectory();
    });

    modal.querySelectorAll(".codex-tag-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tag = btn.getAttribute("data-codex-filter-tag");
        if (!tag) return;
        if (activeDirectoryTags.has(tag)) {
          activeDirectoryTags.delete(tag);
        } else {
          activeDirectoryTags.add(tag);
        }
        renderDirectory();
      });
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
    .filter((entry) => entry.categoryId !== "note")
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
