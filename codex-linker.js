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
let lastCapturedSelection = "";
let lastCapturedField = null;
let codexListenersWired = false;
let activeDirectoryFilter = "all";
let activeDirectorySearch = "";

/**
 * Registers the workspace chapter-jump function from ui-campaign.js so
 * clicking "Edit in Chapter Sheet ↗" inside a Codex modal navigates directly there.
 */
export function setCodexNavigationHandler(fn) {
  codexNavCallback = typeof fn === "function" ? fn : null;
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

  const getData = (type) => entities.find((e) => e.type === type)?.systemData || {};

  const pushEntry = (entry) => {
    const cleanName = String(entry.name || "").trim();
    if (cleanName.length < 2) return;
    const norm = cleanName.toLowerCase();
    if (seenNames.has(norm)) return;
    seenNames.add(norm);
    list.push({
      ...entry,
      name: cleanName,
      normName: norm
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
 * Finds all chapters/sections across the campaign where `term` is mentioned.
 */
function findCodexBacklinks(term, entities = []) {
  const clean = String(term || "").trim();
  if (clean.length < 2) return [];
  const regex = buildWholePhraseRegex(clean);
  const backlinks = [];

  const chapterMeta = {
    "plot-adventures": { label: "Premise & Story Arcs", sectionId: "central-tension" },
    "character-sheets": { label: "Heroes & Party Roster", sectionId: "party-roster" },
    "npc": { label: "Cast of Characters", sectionId: "key-npcs" },
    "faction": { label: "Factions & Rivalries", sectionId: "faction-profiles" },
    "enemies": { label: "Villains & Threats", sectionId: "bbg-hierarchy" },
    "campaign-setting": { label: "Atlas & Realms", sectionId: "overview" },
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
          if (trimmed.toLowerCase() !== clean.toLowerCase() && snippets.length < 2) {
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
        chapterId: type,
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

function showFloatingSelectionPill(selectedText, clientX, clientY) {
  hideFloatingSelectionPill();
  if (!appState.activeCampaign || !selectedText) return;

  const registry = buildCodexRegistry(appState.entities);
  const existingEntry = registry.find((r) => r.normName === selectedText.toLowerCase());

  const pill = document.createElement("button");
  pill.id = "realmforge-codex-selection-pill";
  pill.type = "button";
  pill.className =
    "codex-floating-pill fixed z-50 rpg-btn-primary text-xs px-3 py-1.5 rounded-full shadow-2xl flex items-center gap-1.5 animate-fade-in";

  const safeX = Math.max(12, Math.min(window.innerWidth - 250, clientX - 40));
  const safeY = Math.max(64, Math.min(window.innerHeight - 54, clientY - 46));
  pill.style.left = `${safeX}px`;
  pill.style.top = `${safeY}px`;

  if (existingEntry) {
    const cat = getCategoryMeta(existingEntry.categoryId);
    pill.innerHTML = `<i data-lucide="book-open" class="w-3.5 h-3.5"></i><span>Codex: "${escapeHtml(existingEntry.name)}" (${escapeHtml(cat.shortLabel)})</span>`;
    pill.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideFloatingSelectionPill();
      openCodexDossierModal(existingEntry);
    });
  } else {
    pill.innerHTML = `<i data-lucide="sparkles" class="w-3.5 h-3.5"></i><span>Define "${escapeHtml(selectedText)}" in Codex</span>`;
    pill.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideFloatingSelectionPill();
      openDefineCodexModal(selectedText);
    });
  }

  document.body.appendChild(pill);
  if (window.lucide) window.lucide.createIcons();
}

function showCodexContextMenu(selectedText, clientX, clientY) {
  hideCodexContextMenu();
  hideFloatingSelectionPill();
  if (!appState.activeCampaign || !selectedText) return;

  const registry = buildCodexRegistry(appState.entities);
  const existingEntry = registry.find((r) => r.normName === selectedText.toLowerCase());

  const menu = document.createElement("div");
  menu.id = "realmforge-codex-context-menu";
  menu.className =
    "fixed z-50 rpg-panel-ornate rounded-xl p-2.5 w-64 shadow-2xl space-y-1.5 text-xs";

  const safeX = Math.max(10, Math.min(window.innerWidth - 270, clientX));
  const safeY = Math.max(60, Math.min(window.innerHeight - 330, clientY));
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
 * and Ctrl+Shift+C / Alt+C / Ctrl+Shift+D shortcuts for Smart Codex Linking.
 */
export function initCodexLinker() {
  if (codexListenersWired || typeof document === "undefined") return;
  codexListenersWired = true;

  let pointerDownField = null;

  document.addEventListener("mousedown", (e) => {
    if (
      e.target.closest("#realmforge-codex-context-menu") ||
      e.target.closest("#realmforge-codex-selection-pill") ||
      e.target.closest("#realmforge-codex-modal")
    ) {
      return;
    }
    pointerDownField = getUserWritingField(e.target);
  });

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
      showCodexContextMenu(selected, e.clientX, e.clientY);
    }
  });

  // 2. Mouseup selection pill (editable campaign text boxes only)
  document.addEventListener("mouseup", (e) => {
    if (
      e.target.closest("#realmforge-codex-context-menu") ||
      e.target.closest("#realmforge-codex-selection-pill") ||
      e.target.closest("#realmforge-codex-modal")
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
        showFloatingSelectionPill(selected, e.clientX, e.clientY);
      } else {
        lastCapturedSelection = "";
        lastCapturedField = null;
        hideFloatingSelectionPill();
      }
    }, 15);
  });

  // 3. Keyboard shortcuts (active only when editing inside a campaign text box):
  //    - Ctrl+Shift+C / Cmd+Shift+C / Ctrl+Shift+D / Alt+C -> Opens Define Codex modal immediately
  //    - Standard Ctrl+C / Cmd+C while text is highlighted -> Preserves native copy AND pops up the floating Define pill
  document.addEventListener("keydown", (e) => {
    if (appState.currentView !== "workspace" || !appState.activeCampaign) return;
    const field = getUserWritingField(document.activeElement);
    if (!field) return;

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
        showFloatingSelectionPill(selected, cx, cy);
      }
    }
  });

  // 4. Delegated click handler for inline .codex-inline-link buttons (e.g., in Read-Only Tome)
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
      registry.find((r) => r.normName === codexName.toLowerCase());
    if (found) {
      openCodexDossierModal(found);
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
    const currentInputNote = modal.querySelector("#codex-define-note")?.value ?? "";
    const duplicateMatch = registry.find(
      (r) => r.normName === String(currentInputName || "").trim().toLowerCase()
    );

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
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-amber-200 mb-1">
              Codex Term / Name *
            </label>
            <input type="text" id="codex-define-name" value="${escapeHtml(currentInputName)}"
              placeholder="e.g., Queen Stira, The Sunken Vault, Sunforged Blade"
              class="w-full px-3.5 py-2 rounded-lg text-sm font-bold focus:outline-none" />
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
      const noteText = modal.querySelector("#codex-define-note")?.value.trim() || "";
      if (!termName) return;

      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Linking to Tome...";
      }

      try {
        await createCodexEntryInChapter(appState, selectedCatId, termName, noteText);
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
async function createCodexEntryInChapter(state, categoryId, name, note) {
  const entities = state.entities || [];
  const dhMode = isDaggerheart(state);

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
// 5. CODEX DOSSIER MODAL (VIEW DETAILS + LIVE BACKLINKS + EDIT JUMP)
// ============================================================================

export function openCodexDossierModal(entry, bannerToast = "") {
  if (!entry) return;

  let modal = document.getElementById("realmforge-codex-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-codex-modal";
    modal.className = "fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";
    document.body.appendChild(modal);
  }

  const catMeta = getCategoryMeta(entry.categoryId);
  const populatedFields = (entry.fields || []).filter(
    (f) => f.value && String(f.value).trim().length > 0
  );
  const backlinks = findCodexBacklinks(entry.name, appState.entities);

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
                <h2 class="font-rpg-display text-lg sm:text-xl font-bold text-amber-100 truncate">
                  ${escapeHtml(entry.name)}
                </h2>
                <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${catMeta.badgeClass}">
                  ${escapeHtml(catMeta.label)}
                </span>
              </div>
              ${
                entry.subtitle
                  ? `<p class="text-xs text-amber-200/90 mt-0.5">${escapeHtml(entry.subtitle)}</p>`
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
          bannerToast
            ? `<div class="p-3 rounded-xl bg-emerald-950/75 border border-emerald-600/50 text-emerald-200 text-xs flex items-center gap-2">
                <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0 text-emerald-400"></i>
                <span>${escapeHtml(bannerToast)}</span>
              </div>`
            : ""
        }

        ${
          entry.imageUrl
            ? `<div class="text-center bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                <img src="${escapeHtml(entry.imageUrl)}" alt="${escapeHtml(entry.name)}"
                  class="max-h-60 mx-auto rounded-lg border border-slate-700 object-contain"
                  onerror="this.parentElement.style.display='none'" />
              </div>`
            : ""
        }

        ${
          populatedFields.length === 0
            ? `<div class="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-300">
                No detailed notes have been written for <strong>${escapeHtml(entry.name)}</strong> yet. Click <strong>Edit in Chapter Sheet ↗</strong> below to flesh out their full profile!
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
                      ${escapeHtml(String(f.value).trim())}
                    </div>
                  </div>
                `
                  )
                  .join("")}
              </div>`
        }

        <!-- Cross-App Backlinks ("Mentioned In") -->
        <div class="bg-slate-950/65 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
              <i data-lucide="link" class="w-3.5 h-3.5"></i>
              <span>Linked Mentions Across Campaign (${backlinks.length})</span>
            </span>
          </div>

          ${
            backlinks.length === 0
              ? `<p class="text-xs text-slate-400">Mention "${escapeHtml(entry.name)}" anywhere in your notes, quests, or session logs and it will automatically link here.</p>`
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

  const closeModal = () => modal.classList.add("hidden");
  modal.querySelector("#close-codex-dossier-btn")?.addEventListener("click", closeModal);
  modal.querySelector("#close-codex-dossier-footer-btn")?.addEventListener("click", closeModal);
  modal.querySelector("#open-codex-directory-from-dossier")?.addEventListener("click", () => {
    openCodexDirectoryModal();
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
}

// ============================================================================
// 6. FULL CODEX DIRECTORY MODAL (SEARCH & BROWSE ALL CODEX ENTRIES)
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

  const renderDirectory = () => {
    const q = activeDirectorySearch.trim().toLowerCase();
    const filtered = registry.filter((item) => {
      const matchesCat = activeDirectoryFilter === "all" || item.categoryId === activeDirectoryFilter;
      const matchesText =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(q));
      return matchesCat && matchesText;
    });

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
                  Highlight any word in your notes and right-click (or press Ctrl+Shift+C) to define &amp; link new entries.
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
              placeholder="Search characters, locations, items, factions..."
              class="flex-1 px-3 py-1.5 rounded-lg text-xs focus:outline-none" />
            <select id="codex-dir-cat-select" class="px-3 py-1.5 rounded-lg text-xs focus:outline-none">
              <option value="all" ${activeDirectoryFilter === "all" ? "selected" : ""}>All Categories (${registry.length})</option>
              ${CODEX_CATEGORIES.map((c) => {
                const cnt = registry.filter((r) => r.categoryId === c.id).length;
                return `<option value="${c.id}" ${activeDirectoryFilter === c.id ? "selected" : ""}>${escapeHtml(c.label)} (${cnt})</option>`;
              }).join("")}
            </select>
          </div>

          <div class="rpg-divider my-3"></div>
        </div>

        <!-- Scrollable Entries Grid -->
        <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1">
          ${
            filtered.length === 0
              ? `<div class="text-center py-12 text-xs text-slate-400">
                  No matching Codex entries found. Highlight any name in your campaign or click <strong>+ New Entry</strong> to add one!
                </div>`
              : `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  ${filtered
                    .map((item) => {
                      const cat = getCategoryMeta(item.categoryId);
                      return `
                        <button type="button" data-open-codex-entry="${escapeHtml(item.id)}"
                          class="open-codex-entry-card text-left p-3 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-amber-400/60 transition flex items-start justify-between gap-2.5">
                          <div class="min-w-0">
                            <div class="flex items-center gap-1.5 flex-wrap">
                              <span class="text-xs sm:text-sm font-bold text-white truncate">${escapeHtml(item.name)}</span>
                              <span class="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${cat.badgeClass}">
                                ${escapeHtml(cat.shortLabel)}
                              </span>
                            </div>
                            ${
                              item.subtitle
                                ? `<p class="text-[11px] text-slate-400 truncate mt-0.5">${escapeHtml(item.subtitle)}</p>`
                                : ""
                            }
                          </div>
                          <i data-lucide="chevron-right" class="w-4 h-4 text-slate-500 shrink-0 mt-0.5"></i>
                        </button>
                      `;
                    })
                    .join("")}
                </div>`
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
// 7. AUTOMATIC LINKING IN WORKSPACE CARDS & READ-ONLY HTML
// ============================================================================

function buildWholePhraseRegex(term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`, "i");
}

function buildGlobalWholePhraseRegex(entries) {
  const patterns = entries
    .map((e) => e.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .filter(Boolean);
  if (patterns.length === 0) return null;
  return new RegExp(`(?<![A-Za-z0-9_])(${patterns.join("|")})(?![A-Za-z0-9_])`, "gi");
}

/**
 * Enhances the active campaign workspace by scanning textareas/inputs inside
 * chapter cards and injecting clickable Codex Mention pills whenever defined
 * Codex entries appear in the text.
 */
export function enhanceCodexLinksInWorkspace(root = document.body, state = appState) {
  if (!root || state.currentView !== "workspace" || !state.activeCampaign) return;
  const pane = root.querySelector("#chapter-main-pane");
  if (!pane) return;

  const registry = buildCodexRegistry(state.entities);
  if (registry.length === 0) return;

  const compiled = registry.map((entry) => ({
    entry,
    regex: buildWholePhraseRegex(entry.name)
  }));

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
 * Safely linkifies all text nodes inside an HTML string (such as in the Read-Only
 * Campaign Tome) so every mention of a Codex entry becomes a clickable link that
 * opens its Codex Dossier Modal—without ever breaking HTML tags or attributes.
 */
export function linkifyHtmlWithCodex(htmlString, entities = []) {
  if (!htmlString || typeof document === "undefined") return htmlString;
  const registry = buildCodexRegistry(entities);
  if (registry.length === 0) return htmlString;

  const globalRegex = buildGlobalWholePhraseRegex(registry);
  if (!globalRegex) return htmlString;

  const lookup = new Map();
  registry.forEach((entry) => lookup.set(entry.normName, entry));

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
      const matchedStr = match[0];
      const entry = lookup.get(matchedStr.toLowerCase());
      if (!entry) continue;

      if (match.index > lastIdx) {
        frag.appendChild(document.createTextNode(val.slice(lastIdx, match.index)));
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "codex-inline-link";
      btn.setAttribute("data-codex-id", entry.id);
      btn.setAttribute("data-codex-name", entry.name);
      btn.title = `Open Codex: ${entry.name}`;
      btn.textContent = matchedStr;
      frag.appendChild(btn);

      lastIdx = match.index + matchedStr.length;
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
