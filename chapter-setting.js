// chapter-setting.js
// Top-Down Living World Folder Hierarchy for Phase III • Atlas & Realms.
// Six cascading tiers:
//   1. Worlds (Planet / Plane level — supports one or multiple worlds)
//   2. Regions & Continents (Geographical regions inside a World)
//   3. Realms & Kingdoms (Political realms inside a World / optional Region)
//   4. Cities & Settlements (Settlements inside a World / Region / Kingdom)
//   5. Districts & Landmarks (Wards, dungeons, ruins inside any parent tier)
//   6. Streets & Buildings (Taverns, shops, streets, interiors inside any parent tier)
//   + Lore Scratchpad (misc-notes)
// Preserves 100% of legacy campaign-setting data via automatic lossless migration
// and keeps top-level world fields synced with the primary world for Prompts,
// Codex, Interactive Atlas, and Read-Only Tome compatibility.

import { createEntity, updateEntity } from "./firebase-manager.js";
import {
  loadChapterDataWithDraft,
  getChapterStatusMeta,
  wireChapterDraftLifecycle
} from "./state.js";
import { isDaggerheart } from "./system-rulesets.js";

export const SETTING_TABS = [
  { id: "worlds", label: "Worlds", icon: "globe" },
  { id: "regions", label: "Regions & Continents", icon: "mountain" },
  { id: "kingdoms", label: "Realms & Kingdoms", icon: "castle" },
  { id: "towns", label: "Cities & Settlements", icon: "building-2" },
  { id: "districts", label: "Districts & Landmarks", icon: "signpost" },
  { id: "markets", label: "Streets & Buildings", icon: "store" },
  { id: "misc-notes", label: "Lore Scratchpad", icon: "sticky-note" }
];

export const LEGACY_WORLD_FIELDS = [
  "timePeriod",
  "terrain",
  "governmentSystem",
  "languageAndNaming",
  "generalCulture",
  "worldbuildingPrompts",
  "dhFramePitch",
  "dhFrameToneFeel",
  "dhFrameThemes",
  "dhFrameTouchstones",
  "dhFrameDistinctions",
  "dhFrameIncitingIncident",
  "dhFrameMechanics",
  "dhFrameSessionZero",
  "worldName",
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
];

const TIER_META = {
  worlds: {
    key: "worlds",
    singular: "World",
    plural: "Worlds",
    icon: "globe",
    nameField: "worldName",
    ancestors: [],
    nextTier: "regions",
    types: [
      "Planet / Material World",
      "Realm / Plane of Existence",
      "Continent-World",
      "Star System / Sector",
      "Demiplane / Pocket Realm"
    ]
  },
  regions: {
    key: "regions",
    singular: "Region",
    plural: "Regions & Continents",
    icon: "mountain",
    nameField: "name",
    ancestors: ["worlds"],
    nextTier: "kingdoms",
    types: [
      "Continent",
      "Geographical Region",
      "Archipelago / Isles",
      "Mountain Range",
      "Forest / Jungle",
      "Desert / Badlands",
      "Tundra / Frozen Wastes",
      "Ocean / Sea",
      "Underdark / Subterranean",
      "Planar Expanse"
    ]
  },
  kingdoms: {
    key: "kingdoms",
    singular: "Kingdom",
    plural: "Realms & Kingdoms",
    icon: "castle",
    nameField: "name",
    ancestors: ["worlds", "regions"],
    nextTier: "towns",
    types: [
      "Kingdom",
      "Empire",
      "Duchy / Province",
      "Republic / Free State",
      "Confederation / League",
      "Theocracy",
      "Tribal Territory",
      "Frontier / March"
    ]
  },
  towns: {
    key: "towns",
    singular: "Settlement",
    plural: "Cities & Settlements",
    icon: "building-2",
    nameField: "name",
    ancestors: ["worlds", "regions", "kingdoms"],
    nextTier: "districts",
    types: [
      "Metropolis",
      "Capital City",
      "City",
      "Town",
      "Village / Hamlet",
      "Port / Harbor Town",
      "Fortress / Citadel",
      "Outpost / Camp"
    ]
  },
  districts: {
    key: "districts",
    singular: "District / Landmark",
    plural: "Districts & Landmarks",
    icon: "signpost",
    nameField: "name",
    ancestors: ["worlds", "regions", "kingdoms", "towns"],
    nextTier: "markets",
    types: [
      "City District / Ward",
      "Quarter / Plaza",
      "Harbor / Docks",
      "Citadel / Keep",
      "Dungeon / Crypt",
      "Ancient Ruins",
      "Wilderness Landmark",
      "Sacred Site / Grove"
    ]
  },
  markets: {
    key: "markets",
    singular: "Street / Building",
    plural: "Streets & Buildings",
    icon: "store",
    nameField: "marketName",
    ancestors: ["worlds", "regions", "kingdoms", "towns", "districts"],
    nextTier: null,
    types: [
      "Tavern / Inn",
      "Shop / Market",
      "Street / Alley",
      "Temple / Shrine",
      "Guildhall",
      "Manor / Estate",
      "Civic Building",
      "Hideout / Lair",
      "Room / Chamber"
    ]
  }
};

const TIER_ORDER = ["worlds", "regions", "kingdoms", "towns", "districts", "markets"];

const PARENT_ID_KEY = {
  worlds: "worldId",
  regions: "regionId",
  kingdoms: "kingdomId",
  towns: "townId",
  districts: "districtId"
};

const ANCESTOR_GRID_COLS = {
  1: "lg:grid-cols-1",
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "lg:grid-cols-5"
};

function getAncestorGridClass(count) {
  return ANCESTOR_GRID_COLS[Math.max(1, Math.min(5, count))] || "lg:grid-cols-3";
}

let activeSettingTab = "worlds";

// Active cascading folder filter shared across tiers so top-down navigation feels fluid
const folderFilter = {
  worldId: "",
  regionId: "",
  kingdomId: "",
  townId: "",
  districtId: ""
};

// Currently selected item ID per tier
const selectedIdByTier = {
  worlds: "",
  regions: "",
  kingdoms: "",
  towns: "",
  districts: "",
  markets: ""
};

// Inline "Create New [Tier]" folder-picker panel state
let createPanelState = {
  open: false,
  tier: "",
  worldId: "",
  regionId: "",
  kingdomId: "",
  townId: "",
  districtId: "",
  newWorldName: "",
  name: "",
  subType: ""
};

// Inline "Move Folder" panel state for reparenting an existing item
let movePanelState = {
  open: false,
  tier: "",
  itemId: "",
  worldId: "",
  regionId: "",
  kingdomId: "",
  townId: "",
  districtId: ""
};

let pendingFocusSelector = null;

// Collapsible cards on the World (Planet) editor so it stays clean & uncluttered
const collapsedWorldCards = {
  dhFrame: false,
  worldIdentity: false,
  worldNature: true,
  worldArcana: true,
  worldSociety: true,
  worldPrompts: true
};

// Pending deep-link target from Codex, Bookmarks, or Folder Sub-location clicks
let pendingSettingTarget = null;

export function setPendingSettingTarget(target = null) {
  pendingSettingTarget = target ? { ...target } : null;
}

export function normalizeSettingSectionId(sectionId) {
  if (!sectionId) return "worlds";
  if (sectionId === "overview" || sectionId === "world-profile" || sectionId === "world-details") {
    return "worlds";
  }
  if (sectionId === "world-map") return "interactive-atlas";
  return sectionId;
}

// ============================================================================
// 1. FACTORIES & NORMALIZATION / LOSSLESS MIGRATION
// ============================================================================

function generateLocId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createBlankWorld(overrides = {}) {
  return {
    id: generateLocId("world"),
    worldName: "",
    worldType: "Planet / Material World",
    timePeriod: "",
    terrain: "",
    governmentSystem: "",
    languageAndNaming: "",
    generalCulture: "",
    worldbuildingPrompts: "",
    dhFramePitch: "",
    dhFrameToneFeel: "",
    dhFrameThemes: "",
    dhFrameTouchstones: "",
    dhFrameDistinctions: "",
    dhFrameIncitingIncident: "",
    dhFrameMechanics: "",
    dhFrameSessionZero: "",
    worldCharacteristics: "",
    kingdomsSummary: "",
    currentEvents: "",
    environmentalBuffs: "",
    naturalDisasters: "",
    animalLife: "",
    plantLife: "",
    natureNotes: "",
    diseasesIllnesses: "",
    magicSystem: "",
    technologicalLevel: "",
    races: "",
    arcanaNotes: "",
    politicalFactions: "",
    languages: "",
    importsExports: "",
    currencyEconomy: "",
    economyNotes: "",
    deities: "",
    religionsCults: "",
    gangsCrime: "",
    socialStatus: "",
    societyNotes: "",
    worldMapUrl: "",
    worldMapNotes: "",
    ...overrides
  };
}

export function createBlankRegion(overrides = {}) {
  return {
    id: generateLocId("region"),
    worldId: "",
    name: "",
    regionType: "Continent",
    climateTerrain: "",
    characteristics: "",
    floraFauna: "",
    naturalHazards: "",
    magicPhenomena: "",
    travelRoutes: "",
    history: "",
    rumors: "",
    mapUrl: "",
    notes: "",
    ...overrides
  };
}

export function createBlankKingdom(overrides = {}) {
  return {
    id: generateLocId("kingdom"),
    worldId: "",
    regionId: "",
    name: "",
    realmType: "Kingdom",
    characteristics: "",
    keyNpcs: "",
    settlements: "",
    history: "",
    government: "",
    laws: "",
    socialEconomic: "",
    racesLanguages: "",
    rumors: "",
    kingdomMapUrl: "",
    ...overrides
  };
}

export function createBlankTown(overrides = {}) {
  return {
    id: generateLocId("town"),
    worldId: "",
    regionId: "",
    kingdomId: "",
    name: "",
    settlementType: "Town",
    population: "",
    keyNpcs: "",
    notableLocations: "",
    localHistory: "",
    localGovernment: "",
    laws: "",
    socialEconomic: "",
    racesLanguages: "",
    rumors: "",
    townMapUrl: "",
    ...overrides
  };
}

export function createBlankDistrict(overrides = {}) {
  return {
    id: generateLocId("district"),
    worldId: "",
    regionId: "",
    kingdomId: "",
    townId: "",
    name: "",
    districtType: "City District / Ward",
    atmosphere: "",
    keyNpcs: "",
    notableSpots: "",
    factionsPresence: "",
    hazardsSecrets: "",
    history: "",
    rumors: "",
    mapUrl: "",
    ...overrides
  };
}

export function createBlankMarket(overrides = {}) {
  return {
    id: generateLocId("locale"),
    worldId: "",
    regionId: "",
    kingdomId: "",
    townId: "",
    districtId: "",
    localeType: "Tavern / Inn",
    marketName: "",
    traderName: "",
    townLocation: "",
    atmosphere: "",
    secretsRumors: "",
    itemsAndPrices: "",
    imageUrl: "",
    ...overrides
  };
}

export function getDefaultSettingData() {
  return {
    timePeriod: "",
    terrain: "",
    governmentSystem: "",
    languageAndNaming: "",
    generalCulture: "",
    worldbuildingPrompts: "",
    dhFramePitch: "",
    dhFrameToneFeel: "",
    dhFrameThemes: "",
    dhFrameTouchstones: "",
    dhFrameDistinctions: "",
    dhFrameIncitingIncident: "",
    dhFrameMechanics: "",
    dhFrameSessionZero: "",
    worldName: "",
    worldCharacteristics: "",
    kingdomsSummary: "",
    currentEvents: "",
    environmentalBuffs: "",
    naturalDisasters: "",
    animalLife: "",
    plantLife: "",
    natureNotes: "",
    diseasesIllnesses: "",
    magicSystem: "",
    technologicalLevel: "",
    races: "",
    arcanaNotes: "",
    politicalFactions: "",
    languages: "",
    importsExports: "",
    currencyEconomy: "",
    economyNotes: "",
    deities: "",
    religionsCults: "",
    gangsCrime: "",
    socialStatus: "",
    societyNotes: "",
    worldMapUrl: "",
    worldMapNotes: "",
    worlds: [],
    regions: [],
    kingdoms: [],
    towns: [],
    districts: [],
    markets: [],
    miscNotes: ""
  };
}

export function getItemDisplayName(tier, item, fallbackIdx = 0) {
  if (!item) return "";
  const field = TIER_META[tier]?.nameField || "name";
  const raw = String(item[field] || item.name || item.worldName || item.marketName || "").trim();
  if (raw) return raw;
  return `${TIER_META[tier]?.singular || "Location"} #${fallbackIdx + 1}`;
}

/**
 * Lossless, idempotent normalizer that ensures legacy campaign-setting docs
 * automatically populate the 6-tier top-down folder hierarchy without losing
 * any worlds, kingdoms, towns, or taverns/markets.
 */
export function normalizeSettingHierarchy(rawData) {
  const data = rawData && typeof rawData === "object" ? rawData : getDefaultSettingData();
  if (!Array.isArray(data.worlds)) data.worlds = [];
  if (!Array.isArray(data.regions)) data.regions = [];
  if (!Array.isArray(data.kingdoms)) data.kingdoms = [];
  if (!Array.isArray(data.towns)) data.towns = [];
  if (!Array.isArray(data.districts)) data.districts = [];
  if (!Array.isArray(data.markets)) data.markets = [];

  const hasLegacyWorldContent = LEGACY_WORLD_FIELDS.some(
    (f) => typeof data[f] === "string" && data[f].trim().length > 0
  );
  const hasAnySubLocations =
    data.regions.length > 0 ||
    data.kingdoms.length > 0 ||
    data.towns.length > 0 ||
    data.districts.length > 0 ||
    data.markets.length > 0;

  if (data.worlds.length === 0 && (hasLegacyWorldContent || hasAnySubLocations)) {
    const migrated = createBlankWorld({ id: "world-primary" });
    LEGACY_WORLD_FIELDS.forEach((f) => {
      if (typeof data[f] === "string") migrated[f] = data[f];
    });
    if (!migrated.worldName.trim()) {
      migrated.worldName = "Primary World";
    }
    data.worlds.push(migrated);
  } else if (data.worlds.length > 0) {
    // If prompt-guide or legacy tools updated a top-level field on primary world, pull any non-empty missing field
    const primary = data.worlds[0];
    LEGACY_WORLD_FIELDS.forEach((f) => {
      if (
        typeof data[f] === "string" &&
        data[f].trim().length > 0 &&
        (!primary[f] || !String(primary[f]).trim())
      ) {
        primary[f] = data[f];
      }
    });
  }

  // Ensure deterministic IDs on all items
  data.worlds.forEach((w, idx) => {
    if (!w.id) w.id = idx === 0 ? "world-primary" : `world-legacy-${idx}`;
    if (!w.worldType) w.worldType = "Planet / Material World";
  });

  const defaultWorldId = data.worlds[0]?.id || "";
  const validWorldIds = new Set(data.worlds.map((w) => w.id));

  data.regions.forEach((r, idx) => {
    if (!r.id) r.id = `region-legacy-${idx}`;
    if (!r.regionType) r.regionType = "Continent";
    if (!r.worldId || !validWorldIds.has(r.worldId)) {
      r.worldId = defaultWorldId;
    }
  });
  const regionMap = new Map(data.regions.map((r) => [r.id, r]));

  data.kingdoms.forEach((k, idx) => {
    if (!k.id) k.id = `kingdom-legacy-${idx}`;
    if (!k.realmType) k.realmType = "Kingdom";
    if (k.regionId && regionMap.has(k.regionId)) {
      k.worldId = regionMap.get(k.regionId).worldId || defaultWorldId;
    } else {
      k.regionId = "";
      if (!k.worldId || !validWorldIds.has(k.worldId)) {
        k.worldId = defaultWorldId;
      }
    }
  });
  const kingdomMap = new Map(data.kingdoms.map((k) => [k.id, k]));

  data.towns.forEach((t, idx) => {
    if (!t.id) t.id = `town-legacy-${idx}`;
    if (!t.settlementType) t.settlementType = "Town";
    if (t.kingdomId && kingdomMap.has(t.kingdomId)) {
      const parentK = kingdomMap.get(t.kingdomId);
      t.regionId = parentK.regionId || "";
      t.worldId = parentK.worldId || defaultWorldId;
    } else {
      t.kingdomId = "";
      if (t.regionId && regionMap.has(t.regionId)) {
        t.worldId = regionMap.get(t.regionId).worldId || defaultWorldId;
      } else {
        t.regionId = "";
        if (!t.worldId || !validWorldIds.has(t.worldId)) {
          t.worldId = defaultWorldId;
        }
      }
    }
  });
  const townMap = new Map(data.towns.map((t) => [t.id, t]));

  data.districts.forEach((d, idx) => {
    if (!d.id) d.id = `district-legacy-${idx}`;
    if (!d.districtType) d.districtType = "City District / Ward";
    if (d.townId && townMap.has(d.townId)) {
      const parentT = townMap.get(d.townId);
      d.kingdomId = parentT.kingdomId || "";
      d.regionId = parentT.regionId || "";
      d.worldId = parentT.worldId || defaultWorldId;
    } else {
      d.townId = "";
      if (d.kingdomId && kingdomMap.has(d.kingdomId)) {
        const parentK = kingdomMap.get(d.kingdomId);
        d.regionId = parentK.regionId || "";
        d.worldId = parentK.worldId || defaultWorldId;
      } else {
        d.kingdomId = "";
        if (d.regionId && regionMap.has(d.regionId)) {
          d.worldId = regionMap.get(d.regionId).worldId || defaultWorldId;
        } else {
          d.regionId = "";
          if (!d.worldId || !validWorldIds.has(d.worldId)) {
            d.worldId = defaultWorldId;
          }
        }
      }
    }
  });
  const districtMap = new Map(data.districts.map((d) => [d.id, d]));

  data.markets.forEach((m, idx) => {
    if (!m.id) m.id = `locale-legacy-${idx}`;
    if (!m.localeType) m.localeType = "Tavern / Inn";

    // Auto-match legacy markets to an existing settlement by townLocation text if not yet linked
    if (!m.districtId && !m.townId && m.townLocation && data.towns.length > 0) {
      const locLower = String(m.townLocation).toLowerCase();
      const matchedTown = data.towns.find(
        (t) => t.name && t.name.trim().length > 1 && locLower.includes(t.name.trim().toLowerCase())
      );
      if (matchedTown) {
        m.townId = matchedTown.id;
      }
    }

    if (m.districtId && districtMap.has(m.districtId)) {
      const parentD = districtMap.get(m.districtId);
      m.townId = parentD.townId || "";
      m.kingdomId = parentD.kingdomId || "";
      m.regionId = parentD.regionId || "";
      m.worldId = parentD.worldId || defaultWorldId;
    } else {
      m.districtId = "";
      if (m.townId && townMap.has(m.townId)) {
        const parentT = townMap.get(m.townId);
        m.kingdomId = parentT.kingdomId || "";
        m.regionId = parentT.regionId || "";
        m.worldId = parentT.worldId || defaultWorldId;
      } else {
        m.townId = "";
        if (m.kingdomId && kingdomMap.has(m.kingdomId)) {
          const parentK = kingdomMap.get(m.kingdomId);
          m.regionId = parentK.regionId || "";
          m.worldId = parentK.worldId || defaultWorldId;
        } else {
          m.kingdomId = "";
          if (m.regionId && regionMap.has(m.regionId)) {
            m.worldId = regionMap.get(m.regionId).worldId || defaultWorldId;
          } else {
            m.regionId = "";
            if (!m.worldId || !validWorldIds.has(m.worldId)) {
              m.worldId = defaultWorldId;
            }
          }
        }
      }
    }
  });

  return data;
}

export function syncLegacyWorldFields(data) {
  const primary = Array.isArray(data.worlds) && data.worlds.length > 0 ? data.worlds[0] : null;
  if (!primary) return;
  LEGACY_WORLD_FIELDS.forEach((f) => {
    data[f] = typeof primary[f] === "string" ? primary[f] : "";
  });
}

// ============================================================================
// 2. HIERARCHY HELPERS (BREADCRUMBS, FILTERING, SUB-LOCATIONS, REPARENTING)
// ============================================================================

export function buildLocationBreadcrumbSegments(data, tier, item) {
  if (!item) return [];
  const segs = [];
  const ancestors = TIER_META[tier]?.ancestors || [];
  ancestors.forEach((ancTier) => {
    const idKey = PARENT_ID_KEY[ancTier];
    const ancId = item[idKey];
    if (!ancId) return;
    const list = data[ancTier] || [];
    const idx = list.findIndex((x) => x.id === ancId);
    if (idx !== -1) {
      segs.push({
        tier: ancTier,
        id: ancId,
        icon: TIER_META[ancTier].icon,
        label: getItemDisplayName(ancTier, list[idx], idx)
      });
    }
  });
  return segs;
}

export function formatLocationPathString(data, tier, item) {
  return buildLocationBreadcrumbSegments(data, tier, item)
    .map((s) => s.label)
    .join(" › ");
}

/**
 * Returns direct children of a folder (items whose closest assigned parent is this item).
 * Supports flexible skipped tiers (e.g. a Dungeon placed directly inside a Region appears
 * right inside that Region's sub-locations!).
 */
export function getDirectSubLocations(data, parentTier, parentId) {
  const parentIdx = TIER_ORDER.indexOf(parentTier);
  if (parentIdx === -1 || !parentId) return [];
  const results = [];

  for (let i = parentIdx + 1; i < TIER_ORDER.length; i++) {
    const childTier = TIER_ORDER[i];
    const childList = data[childTier] || [];
    const childAncestors = TIER_META[childTier].ancestors;
    childList.forEach((item, idx) => {
      // Find closest non-empty ancestor of `item`
      let closestTier = "";
      let closestId = "";
      for (let a = childAncestors.length - 1; a >= 0; a--) {
        const aTier = childAncestors[a];
        const val = item[PARENT_ID_KEY[aTier]];
        if (val) {
          closestTier = aTier;
          closestId = val;
          break;
        }
      }
      if (closestTier === parentTier && closestId === parentId) {
        results.push({
          tier: childTier,
          item,
          idx,
          id: item.id,
          name: getItemDisplayName(childTier, item, idx),
          icon: TIER_META[childTier].icon,
          badge: TIER_META[childTier].singular,
          subType:
            item.regionType ||
            item.realmType ||
            item.settlementType ||
            item.districtType ||
            item.localeType ||
            ""
        });
      }
    });
  }
  return results;
}

export function countAllDescendants(data, parentTier, parentId) {
  const parentIdx = TIER_ORDER.indexOf(parentTier);
  if (parentIdx === -1 || !parentId) return 0;
  const idKey = PARENT_ID_KEY[parentTier];
  let total = 0;
  for (let i = parentIdx + 1; i < TIER_ORDER.length; i++) {
    const childList = data[TIER_ORDER[i]] || [];
    childList.forEach((item) => {
      if (item[idKey] === parentId) total += 1;
    });
  }
  return total;
}

function getFilteredItemsForTier(data, tier) {
  const list = data[tier] || [];
  const ancestors = TIER_META[tier]?.ancestors || [];
  if (ancestors.length === 0) return list;

  return list.filter((item) => {
    for (const ancTier of ancestors) {
      const idKey = PARENT_ID_KEY[ancTier];
      const fVal = folderFilter[idKey];
      if (!fVal) continue;
      if (fVal === "__direct__") {
        if (item[idKey]) return false;
      } else {
        if (item[idKey] !== fVal) return false;
      }
    }
    return true;
  });
}

function resolveCanonicalParentChain(data, targetTier, selection) {
  const ancestors = TIER_META[targetTier]?.ancestors || [];
  const out = {
    worldId: selection.worldId || "",
    regionId: selection.regionId || "",
    kingdomId: selection.kingdomId || "",
    townId: selection.townId || "",
    districtId: selection.districtId || ""
  };

  // Work from deepest selected ancestor upward so ancestors stay 100% consistent
  if (ancestors.includes("districts") && out.districtId) {
    const d = (data.districts || []).find((x) => x.id === out.districtId);
    if (d) {
      out.townId = d.townId || "";
      out.kingdomId = d.kingdomId || "";
      out.regionId = d.regionId || "";
      out.worldId = d.worldId || out.worldId;
    } else {
      out.districtId = "";
    }
  }
  if (ancestors.includes("towns") && out.townId) {
    const t = (data.towns || []).find((x) => x.id === out.townId);
    if (t) {
      out.kingdomId = t.kingdomId || "";
      out.regionId = t.regionId || "";
      out.worldId = t.worldId || out.worldId;
    } else {
      out.townId = "";
    }
  }
  if (ancestors.includes("kingdoms") && out.kingdomId) {
    const k = (data.kingdoms || []).find((x) => x.id === out.kingdomId);
    if (k) {
      out.regionId = k.regionId || "";
      out.worldId = k.worldId || out.worldId;
    } else {
      out.kingdomId = "";
    }
  }
  if (ancestors.includes("regions") && out.regionId) {
    const r = (data.regions || []).find((x) => x.id === out.regionId);
    if (r) {
      out.worldId = r.worldId || out.worldId;
    } else {
      out.regionId = "";
    }
  }
  if (!out.worldId && data.worlds?.length > 0) {
    out.worldId = data.worlds[0].id;
  }

  return out;
}

/**
 * Moves an item to a new parent folder AND cascades its updated ancestor IDs
 * down to every child sub-location inside it (just like moving a real folder).
 */
function reparentItemAndDescendants(data, tier, item, newParents) {
  const tierIdx = TIER_ORDER.indexOf(tier);
  const ancestors = TIER_META[tier].ancestors;
  const canonical = resolveCanonicalParentChain(data, tier, newParents);

  ancestors.forEach((ancTier) => {
    const key = PARENT_ID_KEY[ancTier];
    item[key] = canonical[key] || "";
  });

  // Keep market readable townLocation synced with its folder path
  if (tier === "markets") {
    const pathStr = formatLocationPathString(data, "markets", item);
    if (pathStr) item.townLocation = pathStr;
  }

  // Cascade updated ancestors to all descendants of `item`
  const selfKey = PARENT_ID_KEY[tier];
  if (selfKey) {
    for (let i = tierIdx + 1; i < TIER_ORDER.length; i++) {
      const descTier = TIER_ORDER[i];
      (data[descTier] || []).forEach((desc) => {
        if (desc[selfKey] === item.id) {
          ancestors.forEach((ancTier) => {
            const key = PARENT_ID_KEY[ancTier];
            desc[key] = item[key] || "";
          });
          if (descTier === "markets") {
            const pathStr = formatLocationPathString(data, "markets", desc);
            if (pathStr) desc.townLocation = pathStr;
          }
        }
      });
    }
  }
}

/**
 * Safely deletes a folder item and promotes any descendants up to the deleted
 * item's own parent so no sub-locations are ever accidentally lost.
 */
function deleteItemSafely(data, tier, itemId) {
  const list = data[tier] || [];
  const idx = list.findIndex((x) => x.id === itemId);
  if (idx === -1) return;
  const [removed] = list.splice(idx, 1);

  const tierIdx = TIER_ORDER.indexOf(tier);
  const selfKey = PARENT_ID_KEY[tier];
  if (selfKey) {
    for (let i = tierIdx + 1; i < TIER_ORDER.length; i++) {
      const descTier = TIER_ORDER[i];
      (data[descTier] || []).forEach((desc) => {
        if (desc[selfKey] === removed.id) {
          desc[selfKey] = "";
          if (tier === "worlds") {
            desc.worldId = data.worlds[0]?.id || "";
          }
          if (descTier === "markets") {
            const pathStr = formatLocationPathString(data, "markets", desc);
            if (pathStr) desc.townLocation = pathStr;
          }
        }
      });
    }
  }

  if (tier === "worlds") {
    syncLegacyWorldFields(data);
  }
}

function getAvailableParentsForLevel(data, ancestorTier, currentSelection) {
  const list = data[ancestorTier] || [];
  if (ancestorTier === "worlds") return list;
  if (ancestorTier === "regions") {
    return currentSelection.worldId
      ? list.filter((r) => r.worldId === currentSelection.worldId)
      : list;
  }
  if (ancestorTier === "kingdoms") {
    return list.filter((k) => {
      if (currentSelection.worldId && k.worldId !== currentSelection.worldId) return false;
      if (currentSelection.regionId && currentSelection.regionId !== "__direct__" && k.regionId !== currentSelection.regionId) {
        return false;
      }
      if (currentSelection.regionId === "__direct__" && k.regionId) return false;
      return true;
    });
  }
  if (ancestorTier === "towns") {
    return list.filter((t) => {
      if (currentSelection.worldId && t.worldId !== currentSelection.worldId) return false;
      if (currentSelection.regionId && currentSelection.regionId !== "__direct__" && t.regionId !== currentSelection.regionId) {
        return false;
      }
      if (currentSelection.regionId === "__direct__" && t.regionId) return false;
      if (currentSelection.kingdomId && currentSelection.kingdomId !== "__direct__" && t.kingdomId !== currentSelection.kingdomId) {
        return false;
      }
      if (currentSelection.kingdomId === "__direct__" && t.kingdomId) return false;
      return true;
    });
  }
  if (ancestorTier === "districts") {
    return list.filter((d) => {
      if (currentSelection.worldId && d.worldId !== currentSelection.worldId) return false;
      if (currentSelection.regionId && currentSelection.regionId !== "__direct__" && d.regionId !== currentSelection.regionId) {
        return false;
      }
      if (currentSelection.regionId === "__direct__" && d.regionId) return false;
      if (currentSelection.kingdomId && currentSelection.kingdomId !== "__direct__" && d.kingdomId !== currentSelection.kingdomId) {
        return false;
      }
      if (currentSelection.kingdomId === "__direct__" && d.kingdomId) return false;
      if (currentSelection.townId && currentSelection.townId !== "__direct__" && d.townId !== currentSelection.townId) {
        return false;
      }
      if (currentSelection.townId === "__direct__" && d.townId) return false;
      return true;
    });
  }
  return list;
}

function openCreatePanelForTier(data, tier, explicitParents = null) {
  const ancestors = TIER_META[tier]?.ancestors || [];
  const baseParents = explicitParents || {
    worldId:
      folderFilter.worldId ||
      (data.worlds?.length === 1 ? data.worlds[0].id : data.worlds?.[0]?.id || ""),
    regionId: folderFilter.regionId === "__direct__" ? "" : folderFilter.regionId || "",
    kingdomId: folderFilter.kingdomId === "__direct__" ? "" : folderFilter.kingdomId || "",
    townId: folderFilter.townId === "__direct__" ? "" : folderFilter.townId || "",
    districtId: folderFilter.districtId === "__direct__" ? "" : folderFilter.districtId || ""
  };

  createPanelState = {
    open: true,
    tier,
    worldId: ancestors.includes("worlds") ? baseParents.worldId || "" : "",
    regionId: ancestors.includes("regions") ? baseParents.regionId || "" : "",
    kingdomId: ancestors.includes("kingdoms") ? baseParents.kingdomId || "" : "",
    townId: ancestors.includes("towns") ? baseParents.townId || "" : "",
    districtId: ancestors.includes("districts") ? baseParents.districtId || "" : "",
    newWorldName: "",
    name: "",
    subType: TIER_META[tier]?.types?.[0] || ""
  };
  movePanelState.open = false;
}

// ============================================================================
// 3. MAIN RENDER ENTRYPOINT
// ============================================================================

export function renderCampaignSettingChapter(paneContainer, state, options = {}) {
  if (options.activeSectionId) {
    activeSettingTab = normalizeSettingSectionId(options.activeSectionId);
  }

  const dhMode = isDaggerheart(state);
  const { campId, existingDoc, isDirty, data } = loadChapterDataWithDraft(
    state,
    "campaign-setting",
    getDefaultSettingData()
  );

  normalizeSettingHierarchy(data);

  // Consume deep-link target (from Codex, Bookmarks, or Sub-location click)
  if (pendingSettingTarget) {
    const target = pendingSettingTarget;
    pendingSettingTarget = null;
    const targetSec = normalizeSettingSectionId(target.sectionId || activeSettingTab);
    if (TIER_META[targetSec]) {
      activeSettingTab = targetSec;
      const list = data[targetSec] || [];
      let found = null;
      if (target.itemId) {
        found = list.find((x) => x.id === target.itemId);
      }
      if (!found && typeof target.itemIndex === "number" && list[target.itemIndex]) {
        found = list[target.itemIndex];
      }
      if (found) {
        selectedIdByTier[targetSec] = found.id;
        // Clear any conflicting filters so the target item is guaranteed visible
        const ancestors = TIER_META[targetSec].ancestors || [];
        ancestors.forEach((aTier) => {
          const key = PARENT_ID_KEY[aTier];
          if (folderFilter[key] && folderFilter[key] !== (found[key] || "__direct__")) {
            folderFilter[key] = "";
          }
        });
      }
      if (target.openCreateWithParents) {
        openCreatePanelForTier(data, targetSec, target.openCreateWithParents);
      }
    }
  }

  // Close stale create/move panels if user switched tabs
  if (createPanelState.open && createPanelState.tier !== activeSettingTab) {
    createPanelState.open = false;
  }
  if (movePanelState.open && movePanelState.tier !== activeSettingTab) {
    movePanelState.open = false;
  }

  const currentSection =
    SETTING_TABS.find((t) => t.id === activeSettingTab) || SETTING_TABS[0];
  const statusMeta = getChapterStatusMeta(existingDoc, isDirty);

  const sectionSubtitle = getTierSubtitle(activeSettingTab, dhMode);

  paneContainer.innerHTML = `
    <!-- Chapter & Active Section Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 mb-5 border-b border-slate-800">
      <div class="flex items-start gap-3">
        <div class="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center shrink-0 mt-0.5">
          <i data-lucide="${currentSection.icon}" class="w-5 h-5 text-indigo-400"></i>
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h1 class="text-xl font-bold text-white">${escapeHtml(currentSection.label)}</h1>
            <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-950/80 text-indigo-300 border border-indigo-800/50">
              Phase III • The Living World${dhMode ? " • Daggerheart" : ""}
            </span>
          </div>
          <p class="text-slate-400 text-xs sm:text-sm mt-1">${escapeHtml(sectionSubtitle)}</p>
        </div>
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <span id="setting-save-status" class="${statusMeta.className}">
          ${statusMeta.text}
        </span>
        <button id="save-setting-btn" class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-xs font-medium transition shadow-lg shadow-indigo-600/20">
          <i data-lucide="save" class="w-4 h-4"></i> Save World
        </button>
      </div>
    </div>

    <!-- Active Section Content -->
    <div id="setting-tab-body" class="space-y-5 flex-1">
      ${renderActiveTabContent(activeSettingTab, data, dhMode)}
    </div>
  `;

  const statusEl = paneContainer.querySelector("#setting-save-status");
  const draftLifecycle = wireChapterDraftLifecycle({
    paneContainer,
    campId,
    chapterType: "campaign-setting",
    data,
    statusEl,
    collectFn: collectFormIntoData,
    initialDirty: isDirty
  });

  const navigateToSection = (secId, targetOptions = null) => {
    collectFormIntoData(paneContainer, data);
    syncLegacyWorldFields(data);
    draftLifecycle.persistLocalBeforeRerender(false);
    if (targetOptions) {
      setPendingSettingTarget({ sectionId: secId, ...targetOptions });
    }
    if (typeof options.onNavigateSection === "function") {
      options.onNavigateSection(secId);
    } else {
      activeSettingTab = normalizeSettingSectionId(secId);
      renderCampaignSettingChapter(paneContainer, state, options);
      if (window.lucide) window.lucide.createIcons();
    }
  };

  const rerenderLocal = (mutated = true) => {
    syncLegacyWorldFields(data);
    draftLifecycle.persistLocalBeforeRerender(mutated);
    renderCampaignSettingChapter(paneContainer, state, options);
    if (window.lucide) window.lucide.createIcons();
  };

  // Wire tier-specific controls
  if (TIER_META[activeSettingTab]) {
    wireTierControls(paneContainer, activeSettingTab, data, rerenderLocal, navigateToSection);
  }

  // Focus any newly opened input
  if (pendingFocusSelector) {
    const sel = pendingFocusSelector;
    pendingFocusSelector = null;
    requestAnimationFrame(() => {
      const el = paneContainer.querySelector(sel);
      if (el) {
        el.focus();
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }

  // Cloud Save button
  paneContainer.querySelector("#save-setting-btn")?.addEventListener("click", async () => {
    collectFormIntoData(paneContainer, data);
    syncLegacyWorldFields(data);
    statusEl.textContent = "Saving...";
    statusEl.className = "text-xs text-amber-400";

    const title = data.worldName?.trim() || data.worlds?.[0]?.worldName?.trim() || "Campaign Setting";
    const summaryContent = buildSearchableSummary(data);

    try {
      if (existingDoc && existingDoc.id) {
        await updateEntity(existingDoc.id, {
          title,
          content: summaryContent,
          systemData: data
        });
      } else {
        await createEntity({
          type: "campaign-setting",
          title,
          content: summaryContent,
          systemData: data
        });
      }
      statusEl.textContent = "Saved to cloud";
      statusEl.className = "text-xs text-emerald-400";
    } catch (_err) {
      statusEl.textContent = "Save failed";
      statusEl.className = "text-xs text-rose-400";
    }
  });
}

function getTierSubtitle(tabId, dhMode) {
  switch (tabId) {
    case "worlds":
      return dhMode
        ? "Start at the planet level: Campaign Frame, cosmology, climate, magic, and global culture—each World organizes all regions and realms inside it."
        : "Start from the top down: define your planet or plane as a whole—era, climate, magic, peoples, and global events—then drill down into regions and realms.";
    case "regions":
      return "Filter by World to organize continents, mountain ranges, deserts, seas, and major geographical regions.";
    case "kingdoms":
      return "Filter by World and Region to build kingdoms, empires, provinces, and political territories inside each land.";
    case "towns":
      return "Filter by World, Region, or Kingdom to craft cities, towns, villages, ports, and fortresses.";
    case "districts":
      return "Organize city wards, quarters, dungeons, ancient ruins, or wilderness landmarks inside any settlement, kingdom, or region.";
    case "markets":
      return "Zoom all the way to street level: taverns, shops, alleys, temples, guildhalls, and interiors organized inside their parent folders.";
    case "misc-notes":
      return "Jot down loose setting ideas, brainstorms, or uncategorized worldbuilding notes.";
    default:
      return "Organize your campaign world from planet scale down to street level.";
  }
}

// ============================================================================
// 4. SHARED HIERARCHY UI COMPONENTS (FILTER BAR, CREATE PANEL, BREADCRUMBS, SUB-FOLDERS)
// ============================================================================

function renderFolderFilterBar(tier, data, filteredCount, totalCount) {
  const meta = TIER_META[tier];
  const ancestors = meta.ancestors || [];
  if (ancestors.length === 0) return "";

  const hasActiveFilter = ancestors.some((aTier) => Boolean(folderFilter[PARENT_ID_KEY[aTier]]));

  return `
    <div id="living-world-filter-bar" class="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-3">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
          <i data-lucide="folder-tree" class="w-4 h-4 shrink-0"></i>
          <span>Filter by Parent Folder</span>
          <span class="font-normal normal-case text-slate-400">
            (Showing ${filteredCount} of ${totalCount} ${escapeHtml(meta.plural.toLowerCase())})
          </span>
        </div>
        ${
          hasActiveFilter
            ? `<button type="button" id="clear-folder-filter-btn"
                class="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2 self-start sm:self-auto">
                Show All ${escapeHtml(meta.plural)}
              </button>`
            : ""
        }
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 ${getAncestorGridClass(ancestors.length)} gap-2.5">
        ${ancestors
          .map((ancTier) => {
            const ancMeta = TIER_META[ancTier];
            const idKey = PARENT_ID_KEY[ancTier];
            const currentVal = folderFilter[idKey] || "";
            const options = getAvailableParentsForLevel(data, ancTier, folderFilter);
            const allowDirect = ancTier !== "worlds";
            return `
              <div class="min-w-0">
                <label class="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  <i data-lucide="${ancMeta.icon}" class="w-3 h-3 text-indigo-400 shrink-0"></i>
                  <span class="truncate">${escapeHtml(ancMeta.singular)}</span>
                </label>
                <select data-filter-tier="${ancTier}"
                  class="folder-filter-select w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700/80 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-amber-400">
                  <option value="">All ${escapeHtml(ancMeta.plural)} (${options.length})</option>
                  ${
                    allowDirect
                      ? `<option value="__direct__" ${currentVal === "__direct__" ? "selected" : ""}>— Unassigned / Direct (No ${escapeHtml(ancMeta.singular)}) —</option>`
                      : ""
                  }
                  ${options
                    .map((opt, idx) => {
                      const label = getItemDisplayName(ancTier, opt, idx);
                      return `<option value="${escapeHtml(opt.id)}" ${currentVal === opt.id ? "selected" : ""}>${escapeHtml(label)}</option>`;
                    })
                    .join("")}
                </select>
              </div>
            `;
          })
          .join("")}
      </div>
    </div>
  `;
}

function renderCreateLocationPanel(tier, data) {
  if (!createPanelState.open || createPanelState.tier !== tier) return "";
  const meta = TIER_META[tier];
  const ancestors = meta.ancestors || [];
  const hasWorlds = (data.worlds || []).length > 0;

  return `
    <div id="create-location-panel" class="bg-indigo-950/40 border border-amber-500/45 rounded-xl p-4 sm:p-5 space-y-4 shadow-lg">
      <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
        <div class="flex items-center gap-2">
          <i data-lucide="folder-plus" class="w-4 h-4 text-amber-300 shrink-0"></i>
          <h3 class="text-sm font-bold text-white">
            Create New ${escapeHtml(meta.singular)}
          </h3>
        </div>
        <button type="button" id="cancel-create-location-btn"
          class="text-xs text-slate-400 hover:text-white px-2 py-1 rounded">
          Cancel
        </button>
      </div>

      ${
        ancestors.length > 0
          ? `
            <div class="space-y-2.5">
              <p class="text-xs text-slate-300">
                <span class="font-semibold text-amber-200">Step 1 — Choose Parent Folder:</span>
                Select which ${ancestors.map((a) => TIER_META[a].singular).join(" → ")} this ${escapeHtml(meta.singular.toLowerCase())} belongs to. You can skip optional middle tiers when needed.
              </p>

              ${
                !hasWorlds
                  ? `
                    <div class="bg-slate-900/80 border border-amber-500/40 rounded-lg p-3 space-y-2">
                      <label class="block text-xs font-semibold text-amber-200">
                        You haven't named a World yet — name your World first:
                      </label>
                      <input type="text" id="create-loc-new-world" value="${escapeHtml(createPanelState.newWorldName)}"
                        placeholder="e.g., Aethelgard, Terra Nova, The Shattered Realms"
                        class="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400" />
                    </div>
                  `
                  : `
                    <div class="grid grid-cols-1 sm:grid-cols-2 ${getAncestorGridClass(ancestors.length)} gap-3">
                      ${ancestors
                        .map((ancTier) => {
                          const ancMeta = TIER_META[ancTier];
                          const idKey = PARENT_ID_KEY[ancTier];
                          const options = getAvailableParentsForLevel(data, ancTier, createPanelState);
                          const isRequired = ancTier === "worlds";
                          const currentVal = createPanelState[idKey] || "";
                          return `
                            <div>
                              <label class="block text-[11px] font-semibold uppercase tracking-wider ${
                                isRequired ? "text-amber-300" : "text-slate-300"
                              } mb-1">
                                ${escapeHtml(ancMeta.singular)} ${isRequired ? "*" : "(Optional)"}
                              </label>
                              <select data-create-parent-tier="${ancTier}"
                                class="create-parent-select w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-amber-400">
                                ${
                                  isRequired
                                    ? `<option value="" ${!currentVal ? "selected" : ""}>— Select a World —</option>`
                                    : `<option value="" ${!currentVal ? "selected" : ""}>— None (Skip ${escapeHtml(ancMeta.singular)}) —</option>`
                                }
                                ${options
                                  .map((opt, idx) => {
                                    const label = getItemDisplayName(ancTier, opt, idx);
                                    return `<option value="${escapeHtml(opt.id)}" ${currentVal === opt.id ? "selected" : ""}>${escapeHtml(label)}</option>`;
                                  })
                                  .join("")}
                              </select>
                            </div>
                          `;
                        })
                        .join("")}
                    </div>
                  `
              }
            </div>
          `
          : ""
      }

      <div class="space-y-2.5">
        <p class="text-xs text-slate-300">
          <span class="font-semibold text-amber-200">${ancestors.length > 0 ? "Step 2 — " : ""}Name &amp; Type:</span>
        </p>
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div class="sm:col-span-6">
            <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
              ${escapeHtml(meta.singular)} Name
            </label>
            <input type="text" id="create-loc-name" value="${escapeHtml(createPanelState.name)}"
              placeholder="${escapeHtml(getNamePlaceholder(tier))}"
              class="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm font-semibold text-white focus:outline-none focus:border-amber-400" />
          </div>
          <div class="sm:col-span-4">
            <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
              Type / Scale
            </label>
            <select id="create-loc-type"
              class="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-amber-400">
              ${(meta.types || [])
                .map(
                  (t) =>
                    `<option value="${escapeHtml(t)}" ${createPanelState.subType === t ? "selected" : ""}>${escapeHtml(t)}</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="sm:col-span-2">
            <button type="button" id="confirm-create-location-btn"
              class="rpg-btn-primary w-full inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-2 rounded-lg text-xs font-semibold transition">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Create</span>
            </button>
          </div>
        </div>
        <p id="create-loc-error" class="hidden text-xs text-rose-400"></p>
      </div>
    </div>
  `;
}

function getNamePlaceholder(tier) {
  switch (tier) {
    case "worlds":
      return "e.g., Aethelgard, The Sundered Sphere";
    case "regions":
      return "e.g., The Northern Wastes, Sunspire Continent";
    case "kingdoms":
      return "e.g., The Duchy of Valenwood, Ironcrown Empire";
    case "towns":
      return "e.g., Oakhaven, Port Brass, Frosthold";
    case "districts":
      return "e.g., Dockside Ward, Sunken Crypts of Mor";
    case "markets":
      return "e.g., The Lantern & Pine Tavern, Copper Alley";
    default:
      return "Enter name...";
  }
}

function renderBreadcrumbAndMoveBar(tier, item, data) {
  const ancestors = TIER_META[tier]?.ancestors || [];
  if (ancestors.length === 0 || !item) return "";

  const segments = buildLocationBreadcrumbSegments(data, tier, item);
  const isMoveOpen = movePanelState.open && movePanelState.tier === tier && movePanelState.itemId === item.id;
  const selfName = getItemDisplayName(tier, item);
  const directAncTier = ancestors[ancestors.length - 1];
  const hasImmediateParent = Boolean(item[PARENT_ID_KEY[directAncTier]]);

  return `
    <div id="living-world-breadcrumb-bar" class="bg-slate-900/75 border border-slate-800 rounded-lg px-3 py-2.5 space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 flex-wrap text-xs">
          <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">Folder Path:</span>
          ${
            segments.length > 0
              ? segments
                  .map(
                    (seg) => `
                <button type="button" data-crumb-tier="${seg.tier}" data-crumb-id="${escapeHtml(seg.id)}"
                  class="breadcrumb-jump-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/90 border border-slate-700/80 text-amber-200 hover:border-amber-400 transition">
                  <i data-lucide="${seg.icon}" class="w-3 h-3 text-indigo-400"></i>
                  <span>${escapeHtml(seg.label)}</span>
                </button>
                <span class="text-slate-600">›</span>
              `
                  )
                  .join("")
              : `<span class="text-slate-400 italic">Top-level (Unassigned)</span> <span class="text-slate-600">›</span>`
          }
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-950/80 border border-indigo-700/60 text-white font-semibold">
            <i data-lucide="${TIER_META[tier].icon}" class="w-3 h-3 text-amber-300"></i>
            <span>${escapeHtml(selfName)}</span>
          </span>
          ${
            !hasImmediateParent && ancestors.length > 1
              ? `<span class="text-[10.5px] text-slate-400 ml-1">(Placed directly under ${escapeHtml(
                  segments.length > 0 ? segments[segments.length - 1].label : "World"
                )})</span>`
              : ""
          }
        </div>

        <button type="button" id="toggle-move-folder-btn"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-950 border border-slate-700/80 text-amber-200 hover:border-amber-400 transition shrink-0">
          <i data-lucide="folder-input" class="w-3.5 h-3.5"></i>
          <span>${isMoveOpen ? "Close Move" : "Move Folder"}</span>
        </button>
      </div>

      ${
        isMoveOpen
          ? `
            <div class="pt-2.5 border-t border-slate-800 space-y-2.5">
              <p class="text-[11px] text-slate-300">
                Choose the new parent folder for <strong>${escapeHtml(selfName)}</strong>. Any sub-locations inside it will move along with it automatically.
              </p>
              <div class="grid grid-cols-1 sm:grid-cols-2 ${getAncestorGridClass(ancestors.length)} gap-2.5">
                ${ancestors
                  .map((ancTier) => {
                    const ancMeta = TIER_META[ancTier];
                    const idKey = PARENT_ID_KEY[ancTier];
                    const options = getAvailableParentsForLevel(data, ancTier, movePanelState);
                    const currentVal = movePanelState[idKey] || "";
                    const isRequired = ancTier === "worlds";
                    return `
                      <div>
                        <label class="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                          ${escapeHtml(ancMeta.singular)}
                        </label>
                        <select data-move-parent-tier="${ancTier}"
                          class="move-parent-select w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-amber-400">
                          ${
                            isRequired
                              ? ""
                              : `<option value="" ${!currentVal ? "selected" : ""}>— None (Skip ${escapeHtml(ancMeta.singular)}) —</option>`
                          }
                          ${options
                            .map((opt, idx) => {
                              const label = getItemDisplayName(ancTier, opt, idx);
                              return `<option value="${escapeHtml(opt.id)}" ${currentVal === opt.id ? "selected" : ""}>${escapeHtml(label)}</option>`;
                            })
                            .join("")}
                        </select>
                      </div>
                    `;
                  })
                  .join("")}
              </div>
              <div class="flex items-center gap-2">
                <button type="button" id="apply-move-folder-btn"
                  class="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition">
                  <i data-lucide="check" class="w-3.5 h-3.5"></i>
                  <span>Apply Move</span>
                </button>
                <button type="button" id="cancel-move-folder-btn"
                  class="text-xs text-slate-400 hover:text-white px-2.5 py-1.5">
                  Cancel
                </button>
              </div>
            </div>
          `
          : ""
      }
    </div>
  `;
}

function renderSubLocationsFolderPanel(parentTier, parentItem, data) {
  const nextTier = TIER_META[parentTier]?.nextTier;
  if (!nextTier || !parentItem?.id) return "";

  const directChildren = getDirectSubLocations(data, parentTier, parentItem.id);
  const totalDescendants = countAllDescendants(data, parentTier, parentItem.id);
  const parentName = getItemDisplayName(parentTier, parentItem);
  const nextMeta = TIER_META[nextTier];

  // Also offer a quick skip-level shortcut when helpful (e.g. adding a Dungeon/Landmark under a Region/Kingdom, or Street/Building under a Settlement)
  const parentIdx = TIER_ORDER.indexOf(parentTier);
  const quickAddTiers = [];
  quickAddTiers.push(nextTier);
  if (parentTier === "regions" || parentTier === "kingdoms") {
    if (!quickAddTiers.includes("districts")) quickAddTiers.push("districts");
  }
  if (parentTier === "towns") {
    if (!quickAddTiers.includes("markets")) quickAddTiers.push("markets");
  }

  // Group direct children by tier in top-down order
  const grouped = [];
  for (let i = parentIdx + 1; i < TIER_ORDER.length; i++) {
    const t = TIER_ORDER[i];
    const items = directChildren.filter((c) => c.tier === t);
    if (items.length > 0) {
      grouped.push({ tier: t, meta: TIER_META[t], items });
    }
  }

  return `
    <div id="living-world-sublocations-panel" class="bg-slate-950/75 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3.5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-800/80">
        <div>
          <h4 class="text-xs sm:text-sm font-bold text-amber-200 flex items-center gap-2">
            <i data-lucide="folder-open" class="w-4 h-4 text-amber-400 shrink-0"></i>
            <span>Sub-Locations Inside ${escapeHtml(parentName)}</span>
            <span class="text-[11px] font-normal text-slate-400">
              (${directChildren.length} direct${totalDescendants > directChildren.length ? ` • ${totalDescendants} total nested` : ""})
            </span>
          </h4>
          <p class="text-[11px] text-slate-400 mt-0.5">
            Click any folder below to jump straight into it, or add a new sub-location inside this ${escapeHtml(TIER_META[parentTier].singular.toLowerCase())}.
          </p>
        </div>

        <div class="flex items-center gap-2 flex-wrap shrink-0">
          ${quickAddTiers
            .map(
              (addTier, idx) => `
            <button type="button" data-quick-add-tier="${addTier}"
              class="quick-add-child-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                idx === 0
                  ? "bg-indigo-600 hover:bg-indigo-500 text-white"
                  : "bg-slate-900 border border-slate-700 text-amber-200 hover:border-amber-400"
              }">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Add ${escapeHtml(TIER_META[addTier].singular)}</span>
            </button>
          `
            )
            .join("")}
        </div>
      </div>

      ${
        grouped.length === 0
          ? `
            <div class="text-xs text-slate-400 py-3 px-3 rounded-lg bg-slate-900/50 border border-dashed border-slate-800">
              No sub-locations inside <strong>${escapeHtml(parentName)}</strong> yet. Click
              <strong>+ Add ${escapeHtml(nextMeta.singular)}</strong> above to start nesting locations inside this folder.
            </div>
          `
          : `
            <div class="space-y-3">
              ${grouped
                .map(
                  (grp) => `
                <div class="space-y-1.5">
                  <div class="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <i data-lucide="${grp.meta.icon}" class="w-3.5 h-3.5 text-indigo-400"></i>
                    <span>${escapeHtml(grp.meta.plural)} (${grp.items.length})</span>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    ${grp.items
                      .map((child) => {
                        const nestedCount = countAllDescendants(data, child.tier, child.id);
                        return `
                          <button type="button" data-open-child-tier="${child.tier}" data-open-child-id="${escapeHtml(child.id)}"
                            class="open-sublocation-btn group flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900/85 border border-slate-800 hover:border-amber-400/70 text-left transition">
                            <div class="flex items-center gap-2 min-w-0">
                              <i data-lucide="${child.icon}" class="w-4 h-4 text-amber-300/80 group-hover:text-amber-300 shrink-0"></i>
                              <div class="min-w-0">
                                <div class="text-xs font-semibold text-white truncate">${escapeHtml(child.name)}</div>
                                ${
                                  child.subType
                                    ? `<div class="text-[10px] text-slate-400 truncate">${escapeHtml(child.subType)}</div>`
                                    : ""
                                }
                              </div>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                              ${
                                nestedCount > 0
                                  ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-200">${nestedCount}</span>`
                                  : ""
                              }
                              <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-300"></i>
                            </div>
                          </button>
                        `;
                      })
                      .join("")}
                  </div>
                </div>
              `
                )
                .join("")}
            </div>
          `
      }
    </div>
  `;
}

function renderSelectorPillBar(tier, filteredItems, activeItem, data) {
  const meta = TIER_META[tier];
  if (filteredItems.length === 0) return "";
  const hasFilter = (meta.ancestors || []).some((a) => Boolean(folderFilter[PARENT_ID_KEY[a]]));

  return `
    <div class="flex items-center gap-2 flex-wrap">
      ${filteredItems
        .map((item) => {
          const allList = data[tier] || [];
          const realIdx = allList.indexOf(item);
          const isSelected = activeItem && item.id === activeItem.id;
          const displayName = getItemDisplayName(tier, item, realIdx);
          const childCount = countAllDescendants(data, tier, item.id);
          const shortParent =
            !hasFilter && meta.ancestors.length > 0
              ? buildLocationBreadcrumbSegments(data, tier, item).slice(-1)[0]?.label || ""
              : "";
          return `
            <button type="button" data-select-item-id="${escapeHtml(item.id)}"
              class="select-tier-item-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                isSelected
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700"
              }">
              <i data-lucide="${meta.icon}" class="w-3.5 h-3.5 opacity-80 shrink-0"></i>
              <span>${escapeHtml(displayName)}</span>
              ${
                shortParent
                  ? `<span class="text-[10px] opacity-70 hidden sm:inline">• ${escapeHtml(shortParent)}</span>`
                  : ""
              }
              ${
                childCount > 0
                  ? `<span class="text-[10px] px-1.5 py-0.5 rounded-full ${
                      isSelected ? "bg-indigo-800/90 text-amber-200" : "bg-slate-900 text-slate-400"
                    }">${childCount}</span>`
                  : ""
              }
            </button>
          `;
        })
        .join("")}
      <button type="button" id="add-tier-pill-btn"
        class="px-3 py-1.5 rounded-lg text-xs font-medium transition bg-slate-950/80 text-amber-200 border border-dashed border-amber-500/45 hover:border-amber-400 inline-flex items-center gap-1">
        <i data-lucide="plus" class="w-3.5 h-3.5"></i>
        <span>New ${escapeHtml(meta.singular)}</span>
      </button>
    </div>
  `;
}

// ============================================================================
// 5. TAB RENDERERS (ALL 6 TOP-DOWN TIERS + LORE SCRATCHPAD)
// ============================================================================

function renderActiveTabContent(tabId, data, dhMode = false) {
  switch (tabId) {
    case "worlds":
      return renderWorldsTab(data, dhMode);
    case "regions":
      return renderSubTierTab("regions", data);
    case "kingdoms":
      return renderSubTierTab("kingdoms", data);
    case "towns":
      return renderSubTierTab("towns", data);
    case "districts":
      return renderSubTierTab("districts", data);
    case "markets":
      return renderSubTierTab("markets", data);
    case "misc-notes":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-3">
          <h3 class="text-sm font-bold text-white flex items-center gap-2">
            <i data-lucide="sticky-note" class="w-4 h-4 text-amber-400"></i> Living World — Lore Scratchpad
          </h3>
          <p class="text-xs text-slate-400">Jot down uncategorized setting ideas, brainstorms, inspiration sources, or leftover worldbuilding notes.</p>
          ${renderTopField(
            "miscNotes",
            "Miscellaneous Setting Notes",
            "Write any extra worldbuilding notes, table rules, or loose ideas here...",
            data.miscNotes,
            12
          )}
        </div>
      `;
    default:
      return renderWorldsTab(data, dhMode);
  }
}

function renderCollapsibleWorldCard(key, icon, title, subtitle, innerHtml) {
  const isCollapsed = Boolean(collapsedWorldCards[key]);
  return `
    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6">
      <button type="button" data-collapse-key="${key}" class="rpg-collapse-toggle ${isCollapsed ? "" : "pb-3 mb-4 border-b border-slate-800"}">
        <div class="flex items-center gap-2.5 min-w-0">
          <i data-lucide="${icon}" class="w-4 h-4 text-amber-400 shrink-0"></i>
          <h3 class="text-sm sm:text-base font-bold text-white truncate">${escapeHtml(title)}</h3>
          ${subtitle ? `<span class="hidden md:inline text-xs text-slate-400 truncate">— ${escapeHtml(subtitle)}</span>` : ""}
        </div>
        <span class="text-xs text-slate-400 inline-flex items-center gap-1 shrink-0">
          <span>${isCollapsed ? "Expand" : "Collapse"}</span>
          <i data-lucide="${isCollapsed ? "chevron-down" : "chevron-up"}" class="w-4 h-4"></i>
        </span>
      </button>
      ${isCollapsed ? "" : `<div class="space-y-5">${innerHtml}</div>`}
    </div>
  `;
}

function renderWorldsTab(data, dhMode) {
  const worlds = data.worlds || [];
  const isStarterDraft = worlds.length === 0;
  let activeWorld = null;
  if (!isStarterDraft) {
    activeWorld = worlds.find((w) => w.id === selectedIdByTier.worlds) || worlds[0];
    selectedIdByTier.worlds = activeWorld.id;
  } else {
    activeWorld = createBlankWorld({ id: "world-primary" });
  }

  return `
    <!-- Top-Down World Prompt Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
      <div>
        <h3 class="text-sm font-bold text-white">Your Campaign World(s) &amp; Planes</h3>
        <p class="text-xs text-slate-400 mt-0.5">
          Fill out the big-picture traits for the entire planet as a whole. Each World acts as the top-level folder for its Regions, Kingdoms, Settlements, Districts, and Streets.
        </p>
      </div>
      <button type="button" id="add-tier-btn"
        class="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium transition shrink-0">
        <i data-lucide="plus" class="w-4 h-4"></i>
        <span>Add Another World / Plane</span>
      </button>
    </div>

    ${renderCreateLocationPanel("worlds", data)}

    ${worlds.length > 0 ? renderSelectorPillBar("worlds", worlds, activeWorld, data) : ""}

    <!-- World Editor Header -->
    <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-800 pb-4">
        <div class="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1">
          <div class="md:col-span-8">
            <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">
              World / Planet Name
            </label>
            <input type="text" data-tier-field="worldName" value="${escapeHtml(activeWorld.worldName || "")}"
              placeholder="e.g., Aethelgard, The Shattered Sphere, Earth-9..."
              class="w-full px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
          </div>
          <div class="md:col-span-4">
            <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Scale / World Type
            </label>
            <select data-tier-field="worldType"
              class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">
              ${TIER_META.worlds.types
                .map(
                  (t) =>
                    `<option value="${escapeHtml(t)}" ${(activeWorld.worldType || "Planet / Material World") === t ? "selected" : ""}>${escapeHtml(t)}</option>`
                )
                .join("")}
            </select>
          </div>
        </div>
        ${
          !isStarterDraft && worlds.length > 1
            ? `
              <button type="button" id="delete-tier-item-btn"
                class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-2 rounded border border-slate-800 hover:border-rose-800/60 transition self-start sm:self-end shrink-0">
                Remove World
              </button>
            `
            : ""
        }
      </div>

      <!-- Planet-Level Core Identity (Always Visible) -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div class="xl:col-span-7 space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${renderTierTextarea("timePeriod", "Era, Genre & Setting Tone", "e.g., High Fantasy, Dark Medieval, Steampunk, Sci-Fi, Mythic Bronze Age...", activeWorld.timePeriod, 3)}
            ${renderTierTextarea("terrain", "Planetary Climate & Geography", "e.g., Twin-moon tidal oceans, shattered supercontinent, endless ash belts, lush rings...", activeWorld.terrain, 3)}
          </div>
          ${renderTierTextarea("worldCharacteristics", "Planetary Traits, Cosmology & Defining Truths", "Suns, moons, calendar/seasons, planar quirks, overarching atmosphere of the planet as a whole...", activeWorld.worldCharacteristics, 4)}
          ${renderTierTextarea("currentEvents", "Current Global Events & Headlines", "What world-shaking wars, omens, festivals, or turning points are unfolding as the campaign begins?", activeWorld.currentEvents, 4)}
        </div>

        <div class="xl:col-span-5 space-y-4">
          <div class="space-y-2">
            <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              World / Planet Map Image URL (Optional)
            </label>
            <input type="url" data-tier-field="worldMapUrl" data-map-preview-target="world-map-preview"
              value="${escapeHtml(activeWorld.worldMapUrl || "")}"
              placeholder="https://... (Paste a world map or planet artwork image URL)"
              class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
            <div id="world-map-preview" class="border border-dashed border-slate-700 rounded-xl bg-slate-900/60 p-3 text-center">
              ${
                activeWorld.worldMapUrl
                  ? `<img src="${escapeHtml(activeWorld.worldMapUrl)}" alt="World Map" class="max-h-64 mx-auto rounded-lg border border-slate-700 object-contain" />`
                  : `<p class="text-xs text-slate-500 py-5">Paste a world map URL above to preview it here (or use the Interactive Atlas for pinned maps).</p>`
              }
            </div>
          </div>
          ${renderTierTextarea("kingdomsSummary", "At-a-Glance Global Overview Notes (Optional)", "Rough notes on major continents, seas, or global borders before you break them into sub-folders...", activeWorld.kingdomsSummary, 4)}
        </div>
      </div>
    </div>

    ${
      !isStarterDraft
        ? renderSubLocationsFolderPanel("worlds", activeWorld, data)
        : ""
    }

    ${
      dhMode
        ? renderCollapsibleWorldCard(
            "dhFrame",
            "sparkles",
            "Daggerheart Campaign Frame",
            "Pitch, Tone, Themes, Touchstones & Inciting Incident",
            `
              ${renderTierTextarea("dhFramePitch", "Campaign Pitch (Player Hook)", "A punchy 2–3 sentence pitch that tells your players what the campaign is about...", activeWorld.dhFramePitch, 3)}
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${renderTierTextarea("dhFrameToneFeel", "Tone & Feel", "e.g., Hopeful, Swashbuckling, Mythic, Grim, Cozy...", activeWorld.dhFrameToneFeel, 2)}
                ${renderTierTextarea("dhFrameThemes", "Core Themes", "e.g., Found family, restoring forgotten magic, survival...", activeWorld.dhFrameThemes, 2)}
              </div>
              ${renderTierTextarea("dhFrameTouchstones", "Touchstones (Media Inspiration)", "e.g., Princess Mononoke, The Witcher, Critical Role...", activeWorld.dhFrameTouchstones, 2)}
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                ${renderTierTextarea("dhFrameDistinctions", "World Distinctions (Communities, Ancestries & Truths)", "What makes this world unique for Daggerheart Communities and Ancestries?", activeWorld.dhFrameDistinctions, 4)}
                ${renderTierTextarea("dhFrameIncitingIncident", "The Inciting Incident", "What dramatic event launches Session 1 and binds the party together?", activeWorld.dhFrameIncitingIncident, 4)}
              </div>
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                ${renderTierTextarea("dhFrameMechanics", "Campaign Frame Mechanics (Optional Custom Rules)", "Corruption tracks, Blight clocks, Colossus rules, etc...", activeWorld.dhFrameMechanics, 3)}
                ${renderTierTextarea("dhFrameSessionZero", "Session Zero Questions & Safety Tools", "Questions to weave character backstories into the world...", activeWorld.dhFrameSessionZero, 3)}
              </div>
            `
          )
        : ""
    }

    ${renderCollapsibleWorldCard(
      "worldNature",
      "trees",
      "Global Environment, Flora & Fauna",
      "Planetary ecology, leylines, natural disasters, beasts, and plagues",
      `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          ${renderTierTextarea("environmentalBuffs", "Global Environmental Phenomena / Buffs", "Leylines, planar convergences, seasonal boons, restorative springs...", activeWorld.environmentalBuffs, 3)}
          ${renderTierTextarea("naturalDisasters", "Natural Disasters & Weather Cycles", "Ash storms, magical tempests, eclipses, quakes, tide surges...", activeWorld.naturalDisasters, 3)}
          ${renderTierTextarea("animalLife", "Global Animal Life & Beasts", "Iconic mounts, apex predators, mythical fauna across the planet...", activeWorld.animalLife, 3)}
          ${renderTierTextarea("plantLife", "Global Plant Life & Alchemical Flora", "Rare herbs, giant canopies, hazardous plants, staple crops...", activeWorld.plantLife, 3)}
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          ${renderTierTextarea("diseasesIllnesses", "Global Diseases, Curses & Plagues", "Endemic plagues, planar blights, magical afflictions, remedies...", activeWorld.diseasesIllnesses, 3)}
          ${renderTierTextarea("natureNotes", "Additional Ecological Notes", "Extra notes on the planet's biosphere...", activeWorld.natureNotes, 3)}
        </div>
      `
    )}

    ${renderCollapsibleWorldCard(
      "worldArcana",
      "wand-2",
      "Magic, Technology, Peoples & Languages",
      "How magic works, tech era, major ancestries, languages, and culture",
      `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          ${renderTierTextarea("magicSystem", "Magic System & Rules of Arcana", "How magic is sourced, regulated, feared, or woven into daily life...", activeWorld.magicSystem, 3)}
          ${renderTierTextarea("technologicalLevel", "Technological Level", "Weapons, transport, communication, industry, lost ancient tech...", activeWorld.technologicalLevel, 3)}
          ${renderTierTextarea("races", "Major Races / Ancestries", "Peoples of the planet, origins, homelands, and relations...", activeWorld.races, 3)}
          ${renderTierTextarea("languageAndNaming", "Languages & Naming Conventions", "Common trade tongue vs. ancient scripts; clan names, earned titles...", activeWorld.languageAndNaming, 3)}
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          ${renderTierTextarea("generalCulture", "General World Culture & Daily Life", "Traditions, architecture, travel, festivals, everyday atmosphere...", activeWorld.generalCulture, 3)}
          ${renderTierTextarea("languages", "Additional Languages & Dialects", "Dead scripts, regional tongues, thieves' cant...", activeWorld.languages, 3)}
        </div>
        ${renderTierTextarea("arcanaNotes", "Magic & Peoples Notes", "Additional notes...", activeWorld.arcanaNotes, 2)}
      `
    )}

    ${renderCollapsibleWorldCard(
      "worldSociety",
      "scale",
      "Global Politics, Economy & Faith",
      "Governance patterns, coinage, trade arteries, religions, and social order",
      `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          ${renderTierTextarea("governmentSystem", "Dominant Governance & Political Systems", "Feudal monarchies, merchant oligarchies, fractured city-states, empires...", activeWorld.governmentSystem, 3)}
          ${renderTierTextarea("politicalFactions", "Global Powers & Alliances", "Continental treaties, noble houses, councils, rebel movements...", activeWorld.politicalFactions, 3)}
          ${renderTierTextarea("currencyEconomy", "Global Currency & Economy", "Coinage standards, banking guilds, trade tariffs, barter...", activeWorld.currencyEconomy, 3)}
          ${renderTierTextarea("importsExports", "Major Trade Goods & Arteries", "Rare resources, silk roads, sea lanes, scarce commodities...", activeWorld.importsExports, 3)}
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          ${renderTierTextarea("deities", "Planetary Faiths & Pantheons Overview", "High-level cosmic powers (build full deities in Pantheons & Mythos)...", activeWorld.deities, 3)}
          ${renderTierTextarea("religionsCults", "Religions, Churches & Cults", "Major churches, heresies, pilgrimage orders, secret cults...", activeWorld.religionsCults, 3)}
          ${renderTierTextarea("gangsCrime", "Global Underworld & Syndicates", "Smuggler rings, pirates, continental thieves' guilds...", activeWorld.gangsCrime, 3)}
          ${renderTierTextarea("socialStatus", "Social Structure & Class", "Nobility vs. commoners, guilds, social mobility, wealth gap...", activeWorld.socialStatus, 3)}
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          ${renderTierTextarea("economyNotes", "Economy & Politics Notes", "Additional notes...", activeWorld.economyNotes, 2)}
          ${renderTierTextarea("societyNotes", "Society & Faith Notes", "Additional notes...", activeWorld.societyNotes, 2)}
        </div>
      `
    )}

    ${renderCollapsibleWorldCard(
      "worldPrompts",
      "lightbulb",
      "Worldbuilding Spark Questions (Optional Brainstorm)",
      "Quick planet-level questions if you want inspiration",
      `
        <ul class="list-disc list-inside text-xs text-slate-400 space-y-1">
          <li>What single geographic or magical quirk makes this planet immediately unforgettable?</li>
          <li>Which neighboring continents or empires share an uneasy truce or active rivalry?</li>
          <li>How do travelers cross long distances—safe imperial roads, airships, sea lanes, or perilous wilds?</li>
          <li>What everyday detail (weather, food, coinage, architecture) tells players they are in this world?</li>
        </ul>
        ${renderTierTextarea("worldbuildingPrompts", "Brainstorm Notes", "Jot down quick answers to whichever prompts spark an idea...", activeWorld.worldbuildingPrompts, 4)}
      `
    )}
  `;
}

function renderSubTierTab(tier, data) {
  const meta = TIER_META[tier];
  const allItems = data[tier] || [];
  const filteredItems = getFilteredItemsForTier(data, tier);

  let activeItem = null;
  if (filteredItems.length > 0) {
    activeItem =
      filteredItems.find((x) => x.id === selectedIdByTier[tier]) || filteredItems[0];
    selectedIdByTier[tier] = activeItem.id;
  }

  // If the entire tier is completely empty and create panel isn't open, show a welcoming CTA
  const hasFilter = meta.ancestors.some((a) => Boolean(folderFilter[PARENT_ID_KEY[a]]));

  return `
    <!-- Tier Header + Add New Button -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
      <div>
        <h3 class="text-sm font-bold text-white">
          ${escapeHtml(getTierQuestionHeading(tier))}
        </h3>
        <p class="text-xs text-slate-400 mt-0.5">
          Filter by parent folder below, or click <strong>New ${escapeHtml(meta.singular)}</strong> to pick its parent folder and create one.
        </p>
      </div>
      <button type="button" id="add-tier-btn"
        class="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium transition shrink-0">
        <i data-lucide="folder-plus" class="w-4 h-4"></i>
        <span>New ${escapeHtml(meta.singular)}</span>
      </button>
    </div>

    ${renderFolderFilterBar(tier, data, filteredItems.length, allItems.length)}

    ${renderCreateLocationPanel(tier, data)}

    ${
      filteredItems.length === 0
        ? renderEmptyTierState(tier, allItems.length, hasFilter)
        : `
          ${renderSelectorPillBar(tier, filteredItems, activeItem, data)}
          ${renderTierEditorCard(tier, activeItem, data)}
          ${renderSubLocationsFolderPanel(tier, activeItem, data)}
        `
    }
  `;
}

function getTierQuestionHeading(tier) {
  switch (tier) {
    case "regions":
      return "Geographical Regions, Continents & Wildernesses";
    case "kingdoms":
      return "Realms, Kingdoms, Empires & Provinces";
    case "towns":
      return "Cities, Towns, Villages & Fortresses";
    case "districts":
      return "Districts, Quarters, Dungeons & Landmarks";
    case "markets":
      return "Streets, Taverns, Shops & Buildings";
    default:
      return "Locations";
  }
}

function renderEmptyTierState(tier, totalCount, hasFilter) {
  const meta = TIER_META[tier];
  if (createPanelState.open && createPanelState.tier === tier) {
    return "";
  }
  return `
    <div class="bg-slate-950/60 border border-dashed border-slate-700 rounded-xl p-8 text-center space-y-3">
      <div class="w-11 h-11 rounded-xl bg-indigo-950/80 border border-indigo-700/50 flex items-center justify-center mx-auto">
        <i data-lucide="${meta.icon}" class="w-5 h-5 text-amber-300"></i>
      </div>
      ${
        totalCount > 0 && hasFilter
          ? `
            <h4 class="text-sm font-bold text-white">No ${escapeHtml(meta.plural)} inside this filtered folder yet</h4>
            <p class="text-xs text-slate-400 max-w-md mx-auto">
              You have ${totalCount} ${escapeHtml(meta.plural.toLowerCase())} in other folders. Create one right inside this folder or clear the filter to view all.
            </p>
            <div class="flex items-center justify-center gap-2.5 flex-wrap pt-1">
              <button type="button" id="empty-create-tier-btn"
                class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs font-semibold transition">
                <i data-lucide="folder-plus" class="w-4 h-4"></i>
                <span>Create ${escapeHtml(meta.singular)} Here</span>
              </button>
              <button type="button" id="empty-clear-filter-btn"
                class="inline-flex items-center gap-1.5 bg-slate-900 border border-slate-700 hover:border-amber-400 text-amber-200 px-3.5 py-2 rounded-lg text-xs font-semibold transition">
                <span>Show All ${escapeHtml(meta.plural)} (${totalCount})</span>
              </button>
            </div>
          `
          : `
            <h4 class="text-sm font-bold text-white">No ${escapeHtml(meta.plural)} created yet</h4>
            <p class="text-xs text-slate-400 max-w-md mx-auto">
              Start by selecting the parent folder and creating your first ${escapeHtml(meta.singular.toLowerCase())}.
            </p>
            <div class="pt-1">
              <button type="button" id="empty-create-tier-btn"
                class="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-xs font-semibold transition">
                <i data-lucide="folder-plus" class="w-4 h-4"></i>
                <span>Select Folder &amp; Create First ${escapeHtml(meta.singular)}</span>
              </button>
            </div>
          `
      }
    </div>
  `;
}

function renderTierEditorCard(tier, item, data) {
  if (!item) return "";
  const meta = TIER_META[tier];
  const descendantCount = countAllDescendants(data, tier, item.id);

  switch (tier) {
    case "regions":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
          ${renderBreadcrumbAndMoveBar("regions", item, data)}

          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-800 pb-3">
            <div class="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1">
              <div class="md:col-span-8">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">Region / Continent Name</label>
                <input type="text" data-tier-field="name" value="${escapeHtml(item.name || "")}"
                  placeholder="e.g., The Northern Wastes, Sunspire Continent"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
              </div>
              <div class="md:col-span-4">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Geography Type</label>
                <select data-tier-field="regionType"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">
                  ${meta.types
                    .map(
                      (t) =>
                        `<option value="${escapeHtml(t)}" ${(item.regionType || "Continent") === t ? "selected" : ""}>${escapeHtml(t)}</option>`
                    )
                    .join("")}
                </select>
              </div>
            </div>
            <button type="button" id="delete-tier-item-btn" data-descendant-count="${descendantCount}"
              class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-2 rounded border border-slate-800 hover:border-rose-800/60 transition self-start sm:self-end shrink-0">
              Remove Region
            </button>
          </div>

          <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div class="xl:col-span-6 space-y-4">
              ${renderTierTextarea("climateTerrain", "Climate, Geography & Borders", "Biomes, seasons, mountain passes, coastlines, natural boundaries...", item.climateTerrain, 3)}
              ${renderTierTextarea("characteristics", "Defining Characteristics & Natural Wonders", "What makes this region famous? Rare resources, ancient monuments, signature atmosphere...", item.characteristics, 3)}
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${renderTierTextarea("floraFauna", "Local Flora, Fauna & Monsters", "Beasts, wild herds, apex predators, regional herbs...", item.floraFauna, 3)}
                ${renderTierTextarea("naturalHazards", "Natural Hazards & Weather", "Blizzards, quicksand, volcanic ash, treacherous tides...", item.naturalHazards, 3)}
              </div>
              ${renderTierTextarea("magicPhenomena", "Regional Magic & Leylines", "Wild magic zones, planar rifts, cursed groves, blessed waters...", item.magicPhenomena, 3)}
            </div>

            <div class="xl:col-span-6 space-y-4">
              ${renderTierTextarea("travelRoutes", "Major Roads, Rivers & Travel Routes", "Caravan trails, mountain passes, sea lanes, travel dangers...", item.travelRoutes, 3)}
              ${renderTierTextarea("history", "Regional History & Myths", "Ancient empires, cataclysms, migrations, forgotten battles...", item.history, 3)}
              ${renderTierTextarea("rumors", "Rumors & Exploration Hooks", "Lost ruins, roaming monsters, frontier bounties...", item.rumors, 3)}
              ${renderMapUrlField("mapUrl", "Region Map Image URL (Optional)", item.mapUrl, "region-map-preview", "Paste a regional or continental map image URL above to preview it.")}
            </div>
          </div>
        </div>
      `;

    case "kingdoms":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
          ${renderBreadcrumbAndMoveBar("kingdoms", item, data)}

          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-800 pb-3">
            <div class="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1">
              <div class="md:col-span-8">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">Realm / Kingdom Name</label>
                <input type="text" data-tier-field="name" value="${escapeHtml(item.name || "")}"
                  placeholder="e.g., The Duchy of Valenwood"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
              </div>
              <div class="md:col-span-4">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Realm Type</label>
                <select data-tier-field="realmType"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">
                  ${meta.types
                    .map(
                      (t) =>
                        `<option value="${escapeHtml(t)}" ${(item.realmType || "Kingdom") === t ? "selected" : ""}>${escapeHtml(t)}</option>`
                    )
                    .join("")}
                </select>
              </div>
            </div>
            <button type="button" id="delete-tier-item-btn" data-descendant-count="${descendantCount}"
              class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-2 rounded border border-slate-800 hover:border-rose-800/60 transition self-start sm:self-end shrink-0">
              Remove Kingdom
            </button>
          </div>

          <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div class="xl:col-span-6 space-y-4">
              ${renderTierTextarea("characteristics", "Characteristics (Capital, Industries, Size, Wealth & Trade)", "Capital city, primary industries (farming/fishing/mining), size, demographics, wealth & trade...", item.characteristics, 3)}
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${renderTierTextarea("government", "Government & Leadership", "Who holds power, succession rules, local magistrates...", item.government, 3)}
                ${renderTierTextarea("laws", "Laws & Edicts", "Strict edicts, banned magic/weapons, punishments, taxes...", item.laws, 3)}
                ${renderTierTextarea("socialEconomic", "Social / Economic Factors", "Prosperity, poverty, guild influence, class tensions...", item.socialEconomic, 3)}
                ${renderTierTextarea("racesLanguages", "Peoples & Languages", "Dominant populations, minorities, regional dialects...", item.racesLanguages, 3)}
              </div>
            </div>

            <div class="xl:col-span-6 space-y-4">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${renderTierTextarea("keyNpcs", "Key NPCs", "Rulers, advisors, guildmasters, notable figures...", item.keyNpcs, 3)}
                ${renderTierTextarea("settlements", "Major Cities & Towns (Quick Notes)", "Summary of walled cities, ports, border forts (you can also nest full Settlements below)...", item.settlements, 3)}
              </div>
              ${renderTierTextarea("history", "History", "Founding myths, past wars, treaties, turning points...", item.history, 3)}
              ${renderTierTextarea("rumors", "Rumors & Intrigue", "Tavern whispers, conspiracies, adventure hooks tied to this realm...", item.rumors, 3)}
              ${renderMapUrlField("kingdomMapUrl", "Kingdom Map Image URL (Optional)", item.kingdomMapUrl, "kingdom-map-preview", "Paste a kingdom or province map image URL above to preview it.")}
            </div>
          </div>
        </div>
      `;

    case "towns":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
          ${renderBreadcrumbAndMoveBar("towns", item, data)}

          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-800 pb-3">
            <div class="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1">
              <div class="md:col-span-6">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">City / Settlement Name</label>
                <input type="text" data-tier-field="name" value="${escapeHtml(item.name || "")}"
                  placeholder="e.g., Oakhaven, Port Brass"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
              </div>
              <div class="md:col-span-3">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Settlement Type</label>
                <select data-tier-field="settlementType"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">
                  ${meta.types
                    .map(
                      (t) =>
                        `<option value="${escapeHtml(t)}" ${(item.settlementType || "Town") === t ? "selected" : ""}>${escapeHtml(t)}</option>`
                    )
                    .join("")}
                </select>
              </div>
              <div class="md:col-span-3">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Population (Optional)</label>
                <input type="text" data-tier-field="population" value="${escapeHtml(item.population || "")}"
                  placeholder="e.g., ~4,500"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
              </div>
            </div>
            <button type="button" id="delete-tier-item-btn" data-descendant-count="${descendantCount}"
              class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-2 rounded border border-slate-800 hover:border-rose-800/60 transition self-start sm:self-end shrink-0">
              Remove Settlement
            </button>
          </div>

          <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div class="xl:col-span-6 space-y-4">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${renderTierTextarea("keyNpcs", "Key NPCs", "Mayor, captain of the guard, innkeepers, guild leaders...", item.keyNpcs, 3)}
                ${renderTierTextarea("notableLocations", "Notable Locations & Atmosphere", "Quick overview of landmarks, defenses, sights, and sounds...", item.notableLocations, 3)}
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${renderTierTextarea("localGovernment", "Local Government & Leadership", "Council, lord, sheriff, guild magistrates...", item.localGovernment, 3)}
                ${renderTierTextarea("laws", "Local Laws & Defenses", "Gate taxes, weapon restrictions, curfews, town watch...", item.laws, 3)}
                ${renderTierTextarea("socialEconomic", "Social / Economic Factors", "Primary exports, wealth gap, slums vs. noble quarters...", item.socialEconomic, 3)}
                ${renderTierTextarea("racesLanguages", "Peoples & Languages", "Local demographics, enclaves, spoken tongues...", item.racesLanguages, 3)}
              </div>
            </div>

            <div class="xl:col-span-6 space-y-4">
              ${renderTierTextarea("localHistory", "Local History", "How the settlement was founded, past disasters, famous events...", item.localHistory, 4)}
              ${renderTierTextarea("rumors", "Rumors & Job Postings", "Local gossip, missing persons, haunted cellars, bounty boards...", item.rumors, 4)}
              ${renderMapUrlField("townMapUrl", "Settlement Map Image URL (Optional)", item.townMapUrl, "town-map-preview", "Paste a Watabou, Inkarnate, or town map URL above to preview it.")}
            </div>
          </div>
        </div>
      `;

    case "districts":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
          ${renderBreadcrumbAndMoveBar("districts", item, data)}

          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-800 pb-3">
            <div class="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1">
              <div class="md:col-span-8">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">District / Ward / Landmark Name</label>
                <input type="text" data-tier-field="name" value="${escapeHtml(item.name || "")}"
                  placeholder="e.g., Dockside Ward, Sunken Crypts of Mor, Whispering Grove"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
              </div>
              <div class="md:col-span-4">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">District / Site Type</label>
                <select data-tier-field="districtType"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">
                  ${meta.types
                    .map(
                      (t) =>
                        `<option value="${escapeHtml(t)}" ${(item.districtType || "City District / Ward") === t ? "selected" : ""}>${escapeHtml(t)}</option>`
                    )
                    .join("")}
                </select>
              </div>
            </div>
            <button type="button" id="delete-tier-item-btn" data-descendant-count="${descendantCount}"
              class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-2 rounded border border-slate-800 hover:border-rose-800/60 transition self-start sm:self-end shrink-0">
              Remove District
            </button>
          </div>

          <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div class="xl:col-span-6 space-y-4">
              ${renderTierTextarea("atmosphere", "Atmosphere, Sights & Sounds", "Architecture, lighting, smells, crowds, mood when the party enters...", item.atmosphere, 3)}
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${renderTierTextarea("keyNpcs", "Key Figures / Guardians", "Ward bosses, patrol captains, dungeon guardians, notable locals...", item.keyNpcs, 3)}
                ${renderTierTextarea("factionsPresence", "Controlling Factions / Presence", "Which guilds, gangs, cults, or monster tribes hold sway here?", item.factionsPresence, 3)}
              </div>
              ${renderTierTextarea("notableSpots", "Notable Spots & Points of Interest", "Plazas, gates, shrines, choke points, secret entrances...", item.notableSpots, 3)}
            </div>

            <div class="xl:col-span-6 space-y-4">
              ${renderTierTextarea("hazardsSecrets", "Hazards, Traps & Secrets", "Hidden passages, patrols, magical wards, dungeon dangers...", item.hazardsSecrets, 3)}
              ${renderTierTextarea("history", "History & Lore", "What happened here in the past? Why is it feared or celebrated?", item.history, 3)}
              ${renderTierTextarea("rumors", "Rumors & Hooks", "Whispers, leads, treasure tales, or problems waiting for heroes...", item.rumors, 3)}
              ${renderMapUrlField("mapUrl", "District / Dungeon Map Image URL (Optional)", item.mapUrl, "district-map-preview", "Paste a ward map, dungeon layout, or artwork URL above to preview it.")}
            </div>
          </div>
        </div>
      `;

    case "markets":
      return `
        <div class="bg-slate-950/60 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
          ${renderBreadcrumbAndMoveBar("markets", item, data)}

          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-800 pb-3">
            <div class="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1">
              <div class="md:col-span-6">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-1">Street / Building / Tavern Name</label>
                <input type="text" data-tier-field="marketName" value="${escapeHtml(item.marketName || "")}"
                  placeholder="e.g., The Lantern & Pine Tavern, Copper Kettle Alley, Gilded Anvil"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-base font-bold text-white focus:outline-none focus:border-indigo-500" />
              </div>
              <div class="md:col-span-3">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Location Type</label>
                <select data-tier-field="localeType"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500">
                  ${meta.types
                    .map(
                      (t) =>
                        `<option value="${escapeHtml(t)}" ${(item.localeType || "Tavern / Inn") === t ? "selected" : ""}>${escapeHtml(t)}</option>`
                    )
                    .join("")}
                </select>
              </div>
              <div class="md:col-span-3">
                <label class="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Proprietor / Key Contact</label>
                <input type="text" data-tier-field="traderName" value="${escapeHtml(item.traderName || "")}"
                  placeholder="e.g., Mistress Vespera"
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
              </div>
            </div>
            <button type="button" id="delete-tier-item-btn" data-descendant-count="0"
              class="text-xs text-slate-400 hover:text-rose-400 px-2.5 py-2 rounded border border-slate-800 hover:border-rose-800/60 transition self-start sm:self-end shrink-0">
              Remove Location
            </button>
          </div>

          <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div class="xl:col-span-6 space-y-4">
              ${renderTierTextarea("atmosphere", "Street / Interior Atmosphere & Layout", "What do players see, hear, and smell? Signboard, seating, lighting, back alleys, escape exits...", item.atmosphere, 4)}
              ${renderTierTextarea("secretsRumors", "Regulars, Secrets & Local Hooks", "Who hangs out here? Hidden cellars, overheard rumors, secret services, rival patrons...", item.secretsRumors, 4)}
              <div>
                <label class="block text-xs font-semibold text-slate-300 mb-1">Street Address / Location Note (Optional)</label>
                <input type="text" data-tier-field="townLocation" value="${escapeHtml(item.townLocation || "")}"
                  placeholder="Auto-filled from folder path or add exact corner / cross-street..."
                  class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-indigo-500" />
              </div>
            </div>

            <div class="xl:col-span-6 space-y-4">
              ${renderTierTextarea("itemsAndPrices", "Menu, Wares, Services & Prices (Optional)", "List notable items for sale, tavern menu, room rates, or special services (e.g., Healing Potion — 50 gp, Spiced Ale — 4 cp)...", item.itemsAndPrices, 6)}
              ${renderMapUrlField("imageUrl", "Interior / Floorplan / Exterior Image URL (Optional)", item.imageUrl, "locale-map-preview", "Paste a battlemap, floorplan, or tavern/building art URL above to preview it.")}
            </div>
          </div>
        </div>
      `;

    default:
      return "";
  }
}

function renderTierTextarea(field, label, placeholder, value, rows = 3) {
  return `
    <div>
      <label class="block text-xs font-semibold text-slate-300 mb-1">${escapeHtml(label)}</label>
      <textarea data-tier-field="${field}" rows="${rows}" placeholder="${escapeHtml(placeholder)}"
        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(value || "")}</textarea>
    </div>
  `;
}

function renderTopField(fieldName, label, placeholder, value, rows = 3) {
  return `
    <div>
      <label class="block text-xs font-semibold text-slate-300 mb-1.5">${escapeHtml(label)}</label>
      <textarea data-field="${fieldName}" rows="${rows}" placeholder="${escapeHtml(placeholder)}"
        class="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500">${escapeHtml(value || "")}</textarea>
    </div>
  `;
}

function renderMapUrlField(fieldName, label, value, previewId, emptyHint) {
  return `
    <div class="space-y-2">
      <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300">${escapeHtml(label)}</label>
      <input type="url" data-tier-field="${fieldName}" data-map-preview-target="${previewId}" value="${escapeHtml(value || "")}"
        placeholder="https://..."
        class="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500" />
      <div id="${previewId}" class="border border-dashed border-slate-700 rounded-xl bg-slate-900/60 p-3 text-center">
        ${
          value
            ? `<img src="${escapeHtml(value)}" alt="Location Map" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" />`
            : `<p class="text-xs text-slate-500 py-4">${escapeHtml(emptyHint)}</p>`
        }
      </div>
    </div>
  `;
}

// ============================================================================
// 6. EVENT WIRING FOR ALL 6 TIERS
// ============================================================================

function wireTierControls(paneContainer, tier, data, rerenderLocal, navigateToSection) {
  const meta = TIER_META[tier];

  // Collapsible cards on Worlds tab
  paneContainer.querySelectorAll("[data-collapse-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectFormIntoData(paneContainer, data);
      const key = btn.getAttribute("data-collapse-key");
      collapsedWorldCards[key] = !collapsedWorldCards[key];
      rerenderLocal(false);
    });
  });

  // Live map URL preview inputs
  paneContainer.querySelectorAll("[data-map-preview-target]").forEach((input) => {
    input.addEventListener("input", () => {
      const targetId = input.getAttribute("data-map-preview-target");
      const previewEl = paneContainer.querySelector(`#${targetId}`);
      if (!previewEl) return;
      const val = input.value.trim();
      if (val) {
        previewEl.innerHTML = `<img src="${escapeHtml(val)}" alt="Location Preview" class="max-h-72 mx-auto rounded-lg border border-slate-700 object-contain" onerror="this.outerHTML='<p class=\\'text-xs text-rose-400 py-4\\'>Could not load image from that URL.</p>'" />`;
      } else {
        previewEl.innerHTML = `<p class="text-xs text-slate-500 py-4">Paste an image URL above to preview it here.</p>`;
      }
    });
  });

  // Cascading Folder Filter Dropdowns
  paneContainer.querySelectorAll(".folder-filter-select").forEach((select) => {
    select.addEventListener("change", () => {
      collectFormIntoData(paneContainer, data);
      const changedTier = select.getAttribute("data-filter-tier");
      const val = select.value;
      const changedIdx = TIER_ORDER.indexOf(changedTier);

      folderFilter[PARENT_ID_KEY[changedTier]] = val;

      // Reset deeper filter levels when a higher level changes
      for (let i = changedIdx + 1; i < TIER_ORDER.length - 1; i++) {
        folderFilter[PARENT_ID_KEY[TIER_ORDER[i]]] = "";
      }

      // Auto-sync higher parent filter levels if a specific deeper item was selected
      if (val && val !== "__direct__") {
        const chosen = (data[changedTier] || []).find((x) => x.id === val);
        if (chosen) {
          (TIER_META[changedTier].ancestors || []).forEach((ancTier) => {
            const k = PARENT_ID_KEY[ancTier];
            if (chosen[k]) folderFilter[k] = chosen[k];
          });
        }
      }

      rerenderLocal(false);
    });
  });

  const clearFilters = () => {
    collectFormIntoData(paneContainer, data);
    folderFilter.worldId = "";
    folderFilter.regionId = "";
    folderFilter.kingdomId = "";
    folderFilter.townId = "";
    folderFilter.districtId = "";
    rerenderLocal(false);
  };
  paneContainer.querySelector("#clear-folder-filter-btn")?.addEventListener("click", clearFilters);
  paneContainer.querySelector("#empty-clear-filter-btn")?.addEventListener("click", clearFilters);

  // Open Create Location panel
  const handleOpenCreate = () => {
    collectFormIntoData(paneContainer, data);
    openCreatePanelForTier(data, tier);
    pendingFocusSelector =
      tier !== "worlds" && (data.worlds || []).length === 0
        ? "#create-loc-new-world"
        : "#create-loc-name";
    rerenderLocal(false);
  };
  paneContainer.querySelector("#add-tier-btn")?.addEventListener("click", handleOpenCreate);
  paneContainer.querySelector("#add-tier-pill-btn")?.addEventListener("click", handleOpenCreate);
  paneContainer.querySelector("#empty-create-tier-btn")?.addEventListener("click", handleOpenCreate);

  // Create Panel interactions
  paneContainer.querySelector("#cancel-create-location-btn")?.addEventListener("click", () => {
    createPanelState.open = false;
    rerenderLocal(false);
  });

  paneContainer.querySelector("#create-loc-new-world")?.addEventListener("input", (e) => {
    createPanelState.newWorldName = e.target.value;
  });
  paneContainer.querySelector("#create-loc-name")?.addEventListener("input", (e) => {
    createPanelState.name = e.target.value;
  });
  paneContainer.querySelector("#create-loc-type")?.addEventListener("change", (e) => {
    createPanelState.subType = e.target.value;
  });

  paneContainer.querySelectorAll(".create-parent-select").forEach((sel) => {
    sel.addEventListener("change", () => {
      const changedTier = sel.getAttribute("data-create-parent-tier");
      const val = sel.value;
      const changedIdx = TIER_ORDER.indexOf(changedTier);
      createPanelState[PARENT_ID_KEY[changedTier]] = val;

      // Reset deeper parent dropdowns inside the create panel
      for (let i = changedIdx + 1; i < TIER_ORDER.length - 1; i++) {
        createPanelState[PARENT_ID_KEY[TIER_ORDER[i]]] = "";
      }
      // Auto-fill higher parents if a specific deeper parent was chosen
      if (val) {
        const chosen = (data[changedTier] || []).find((x) => x.id === val);
        if (chosen) {
          (TIER_META[changedTier].ancestors || []).forEach((ancTier) => {
            const k = PARENT_ID_KEY[ancTier];
            if (chosen[k]) createPanelState[k] = chosen[k];
          });
        }
      }
      rerenderLocal(false);
    });
  });

  const confirmCreate = () => {
    const errEl = paneContainer.querySelector("#create-loc-error");
    const nameVal = (paneContainer.querySelector("#create-loc-name")?.value || createPanelState.name || "").trim();
    const typeVal = paneContainer.querySelector("#create-loc-type")?.value || createPanelState.subType || meta.types[0];

    if (tier !== "worlds") {
      if ((data.worlds || []).length === 0) {
        const wName = (paneContainer.querySelector("#create-loc-new-world")?.value || "").trim() || "Primary World";
        const newW = createBlankWorld({ id: "world-primary", worldName: wName });
        data.worlds.push(newW);
        createPanelState.worldId = newW.id;
      }
      if (!createPanelState.worldId) {
        if (errEl) {
          errEl.textContent = "Please select a World folder first.";
          errEl.classList.remove("hidden");
        }
        return;
      }
    }

    const parents = resolveCanonicalParentChain(data, tier, createPanelState);
    let created = null;

    if (tier === "worlds") {
      created = createBlankWorld({
        worldName: nameVal || `World #${(data.worlds || []).length + 1}`,
        worldType: typeVal
      });
      data.worlds.push(created);
    } else if (tier === "regions") {
      created = createBlankRegion({
        worldId: parents.worldId,
        name: nameVal,
        regionType: typeVal
      });
      data.regions.push(created);
    } else if (tier === "kingdoms") {
      created = createBlankKingdom({
        worldId: parents.worldId,
        regionId: parents.regionId,
        name: nameVal,
        realmType: typeVal
      });
      data.kingdoms.push(created);
    } else if (tier === "towns") {
      created = createBlankTown({
        worldId: parents.worldId,
        regionId: parents.regionId,
        kingdomId: parents.kingdomId,
        name: nameVal,
        settlementType: typeVal
      });
      data.towns.push(created);
    } else if (tier === "districts") {
      created = createBlankDistrict({
        worldId: parents.worldId,
        regionId: parents.regionId,
        kingdomId: parents.kingdomId,
        townId: parents.townId,
        name: nameVal,
        districtType: typeVal
      });
      data.districts.push(created);
    } else if (tier === "markets") {
      created = createBlankMarket({
        worldId: parents.worldId,
        regionId: parents.regionId,
        kingdomId: parents.kingdomId,
        townId: parents.townId,
        districtId: parents.districtId,
        marketName: nameVal,
        localeType: typeVal
      });
      created.townLocation = formatLocationPathString(data, "markets", created);
      data.markets.push(created);
    }

    if (created) {
      selectedIdByTier[tier] = created.id;
      // Align folder filters so the newly created item is immediately shown
      (meta.ancestors || []).forEach((ancTier) => {
        const k = PARENT_ID_KEY[ancTier];
        if (folderFilter[k] && folderFilter[k] !== (created[k] || "__direct__")) {
          folderFilter[k] = created[k] || "";
        }
      });
      createPanelState.open = false;
      pendingFocusSelector = `[data-tier-field="${meta.nameField}"]`;
      rerenderLocal(true);
    }
  };

  paneContainer.querySelector("#confirm-create-location-btn")?.addEventListener("click", confirmCreate);
  paneContainer.querySelector("#create-loc-name")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      confirmCreate();
    }
  });

  // Select existing item pill
  paneContainer.querySelectorAll(".select-tier-item-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectFormIntoData(paneContainer, data);
      selectedIdByTier[tier] = btn.getAttribute("data-select-item-id") || "";
      movePanelState.open = false;
      rerenderLocal(false);
    });
  });

  // Delete active item (2-step arm with child promotion warning)
  const delBtn = paneContainer.querySelector("#delete-tier-item-btn");
  delBtn?.addEventListener("click", () => {
    const descCount = Number(delBtn.getAttribute("data-descendant-count")) || 0;
    if (delBtn.dataset.armed !== "true") {
      delBtn.dataset.armed = "true";
      delBtn.textContent =
        descCount > 0
          ? `Confirm? (${descCount} sub-location${descCount === 1 ? "" : "s"} will move up)`
          : "Click again to confirm";
      delBtn.classList.add("text-rose-400", "border-rose-700");
      return;
    }
    const targetId = selectedIdByTier[tier];
    deleteItemSafely(data, tier, targetId);
    selectedIdByTier[tier] = "";
    movePanelState.open = false;
    rerenderLocal(true);
  });

  // Breadcrumb ancestor jump buttons
  paneContainer.querySelectorAll(".breadcrumb-jump-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetTier = btn.getAttribute("data-crumb-tier");
      const targetId = btn.getAttribute("data-crumb-id");
      if (!targetTier || !targetId) return;
      navigateToSection(targetTier, { itemId: targetId });
    });
  });

  // Move Folder panel
  const activeItem = (data[tier] || []).find((x) => x.id === selectedIdByTier[tier]);
  paneContainer.querySelector("#toggle-move-folder-btn")?.addEventListener("click", () => {
    collectFormIntoData(paneContainer, data);
    if (!activeItem) return;
    if (movePanelState.open && movePanelState.itemId === activeItem.id) {
      movePanelState.open = false;
    } else {
      movePanelState = {
        open: true,
        tier,
        itemId: activeItem.id,
        worldId: activeItem.worldId || data.worlds?.[0]?.id || "",
        regionId: activeItem.regionId || "",
        kingdomId: activeItem.kingdomId || "",
        townId: activeItem.townId || "",
        districtId: activeItem.districtId || ""
      };
    }
    rerenderLocal(false);
  });

  paneContainer.querySelector("#cancel-move-folder-btn")?.addEventListener("click", () => {
    movePanelState.open = false;
    rerenderLocal(false);
  });

  paneContainer.querySelectorAll(".move-parent-select").forEach((sel) => {
    sel.addEventListener("change", () => {
      const changedTier = sel.getAttribute("data-move-parent-tier");
      const val = sel.value;
      const changedIdx = TIER_ORDER.indexOf(changedTier);
      movePanelState[PARENT_ID_KEY[changedTier]] = val;
      for (let i = changedIdx + 1; i < TIER_ORDER.length - 1; i++) {
        movePanelState[PARENT_ID_KEY[TIER_ORDER[i]]] = "";
      }
      if (val) {
        const chosen = (data[changedTier] || []).find((x) => x.id === val);
        if (chosen) {
          (TIER_META[changedTier].ancestors || []).forEach((ancTier) => {
            const k = PARENT_ID_KEY[ancTier];
            if (chosen[k]) movePanelState[k] = chosen[k];
          });
        }
      }
      rerenderLocal(false);
    });
  });

  paneContainer.querySelector("#apply-move-folder-btn")?.addEventListener("click", () => {
    if (!activeItem) return;
    collectFormIntoData(paneContainer, data);
    reparentItemAndDescendants(data, tier, activeItem, movePanelState);
    movePanelState.open = false;
    // Update filters so the moved item stays visible in view
    (meta.ancestors || []).forEach((ancTier) => {
      const k = PARENT_ID_KEY[ancTier];
      if (folderFilter[k] && folderFilter[k] !== (activeItem[k] || "__direct__")) {
        folderFilter[k] = activeItem[k] || "";
      }
    });
    rerenderLocal(true);
  });

  // Sub-Locations Folder Panel: open child or quick-add child inside this parent
  paneContainer.querySelectorAll(".open-sublocation-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const childTier = btn.getAttribute("data-open-child-tier");
      const childId = btn.getAttribute("data-open-child-id");
      if (!childTier || !childId) return;
      // Pre-set folder filter to the current parent so the child opens in context!
      if (activeItem) {
        (meta.ancestors || []).forEach((aTier) => {
          folderFilter[PARENT_ID_KEY[aTier]] = activeItem[PARENT_ID_KEY[aTier]] || "";
        });
        if (PARENT_ID_KEY[tier]) {
          folderFilter[PARENT_ID_KEY[tier]] = activeItem.id;
        }
      }
      navigateToSection(childTier, { itemId: childId });
    });
  });

  paneContainer.querySelectorAll(".quick-add-child-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const childTier = btn.getAttribute("data-quick-add-tier");
      if (!childTier || !activeItem) return;
      const parentsForChild = {
        worldId: tier === "worlds" ? activeItem.id : activeItem.worldId || "",
        regionId: tier === "regions" ? activeItem.id : activeItem.regionId || "",
        kingdomId: tier === "kingdoms" ? activeItem.id : activeItem.kingdomId || "",
        townId: tier === "towns" ? activeItem.id : activeItem.townId || "",
        districtId: tier === "districts" ? activeItem.id : activeItem.districtId || ""
      };
      // Set folderFilter to this parent so user lands cleanly inside this folder
      folderFilter.worldId = parentsForChild.worldId;
      folderFilter.regionId = parentsForChild.regionId;
      folderFilter.kingdomId = parentsForChild.kingdomId;
      folderFilter.townId = parentsForChild.townId;
      folderFilter.districtId = parentsForChild.districtId;
      pendingFocusSelector = "#create-loc-name";
      navigateToSection(childTier, { openCreateWithParents: parentsForChild });
    });
  });
}

// ============================================================================
// 7. FORM COLLECTION & SEARCH SUMMARY
// ============================================================================

function collectFormIntoData(container, data) {
  // Top-level fields (e.g., miscNotes)
  container.querySelectorAll("[data-field]").forEach((el) => {
    const key = el.getAttribute("data-field");
    data[key] = el.value;
  });

  if (!TIER_META[activeSettingTab]) return;
  const fieldEls = container.querySelectorAll("[data-tier-field]");
  if (fieldEls.length === 0) return;

  const list = data[activeSettingTab] || [];
  let activeItem = list.find((x) => x.id === selectedIdByTier[activeSettingTab]);

  // Starter World draft auto-creation on first keystroke
  if (!activeItem && activeSettingTab === "worlds") {
    let hasAnyText = false;
    const draft = createBlankWorld({ id: "world-primary" });
    fieldEls.forEach((el) => {
      const f = el.getAttribute("data-tier-field");
      draft[f] = el.value;
      if (f !== "worldType" && String(el.value || "").trim().length > 0) {
        hasAnyText = true;
      }
    });
    if (hasAnyText) {
      data.worlds.push(draft);
      selectedIdByTier.worlds = draft.id;
      activeItem = draft;
    }
  }

  if (activeItem) {
    fieldEls.forEach((el) => {
      const f = el.getAttribute("data-tier-field");
      activeItem[f] = el.value;
    });
    if (activeSettingTab === "worlds") {
      syncLegacyWorldFields(data);
    }
  }
}

function buildSearchableSummary(data) {
  const parts = [
    data.worldName && `World: ${data.worldName}`,
    data.worlds?.length > 1 && `Worlds: ${data.worlds.length}`,
    data.regions?.length > 0 && `Regions: ${data.regions.length}`,
    data.kingdoms?.length > 0 && `Kingdoms: ${data.kingdoms.length}`,
    data.towns?.length > 0 && `Settlements: ${data.towns.length}`,
    data.districts?.length > 0 && `Districts: ${data.districts.length}`,
    data.markets?.length > 0 && `Streets/Buildings: ${data.markets.length}`
  ].filter(Boolean);
  return parts.join(" | ");
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
