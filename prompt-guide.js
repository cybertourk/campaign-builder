// prompt-guide.js
// Interactive guided worldbuilding prompt system ("Campaign Muse").
// Interviews the GM one question at a time using selectable guide personalities
// (configured inside User Settings), adapts to the active Game System ruleset,
// and auto-saves answers straight into the Campaign Planner chapters.

import { appState } from "./state.js";
import { createEntity, updateEntity, saveUserPreferencesToCloud } from "./firebase-manager.js";
import { applyThemeToImages } from "./theme-manager.js";
import { isDnd5e, isDaggerheart } from "./system-rulesets.js";
import {
  getUserSettings,
  updateUserSettings,
  openUserSettingsModal
} from "./ui-user-settings.js";

const GUIDE_SETTINGS_KEY = "realmforge_guide_settings";

// ============================================================================
// 1. GUIDE PERSONALITIES & SETTINGS STORAGE
// ============================================================================

export const GUIDE_PERSONALITIES = {
  fan: {
    id: "fan",
    name: "The Enthusiastic Fan",
    tagline: "A super-hyped young fan who cannot wait to hear every cool detail about your world.",
    badge: "Enthusiastic Fan",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/star-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/341-sun-ray.png",
    tokenImg: "./RF Prompt Fan-Token.png",
    introQuote:
      "Wait, wait, wait—you're making a whole campaign?! Tell me EVERYTHING! I don't care what order, I just wanna hear the coolest parts first!",
    savedToast: "WHOA, that is SO cool!! I wrote it down right in the tome—what's next, what's next?!"
  },
  scholar: {
    id: "scholar",
    name: "The Grand Archivist",
    tagline: "A sharp, methodical librarian preserving your realm's history, lore, and records.",
    badge: "Royal Archivist",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/papyrus-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/171-parchment-experience-medallion-with-ochre-open-book-silhouette.png",
    tokenImg: "./RF Prompt Archivist-Token.png",
    introQuote:
      "Ah, welcome to the stacks. Let us catalog the foundational facts of your realm with care—proper indexing now saves many a headache later.",
    savedToast: "Filed, cross-referenced, and neatly preserved. Shall we move to the next folio?"
  },
  bard: {
    id: "bard",
    name: "The Fireside Chronicler",
    tagline: "A booming, theatrical tavern bard turning every plot hook into an unforgettable legend.",
    badge: "Fireside Bard",
    rpgIcon: "./GUI_Fantasy_RPG_Kit/chest-icon.png",
    parchmentIcon: "./Parchwood_UI_Kit/102-rolled-treasure-map-with-a-dotted-route-and-small-crimson-X-blank-margins.png",
    tokenImg: "./RF Prompt Bard-Token.png",
    introQuote:
      "HARK, friend! Pull a stool close to the roaring hearth and tune your ears—together, we shall sing a saga so grand the very rafters will weep!",
    savedToast: "HA! PURE GOLD! The crowd is already shouting for an encore—strike the next chord!"
  }
};

export const PREP_PATHS = {
  session1: {
    id: "session1",
    name: "Session 1 First (Bottom-Up)",
    description: "Start small with your opening town, local tavern, first NPC, and initial quest hook."
  },
  bigpicture: {
    id: "bigpicture",
    name: "Big Picture First (Top-Down)",
    description: "Start with your world's vibe, central crisis, main villain, and major factions."
  }
};

let guideSettings = {
  personality: "fan",
  prepPath: "session1"
};

let activeRound = 1;
let activePromptIndex = 0;
let activeSparkIndex = -1;

export function initGuideSettings() {
  try {
    const raw = localStorage.getItem(GUIDE_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.personality && GUIDE_PERSONALITIES[parsed.personality]) {
        guideSettings.personality = parsed.personality;
      }
      if (parsed.prepPath && PREP_PATHS[parsed.prepPath]) {
        guideSettings.prepPath = parsed.prepPath;
      }
    }
  } catch (e) {
    // Default to enthusiastic fan + session1
  }
}

export function getGuideSettings() {
  return { ...guideSettings };
}

export function saveGuideSettings(partial, options = {}) {
  guideSettings = { ...guideSettings, ...partial };
  try {
    localStorage.setItem(GUIDE_SETTINGS_KEY, JSON.stringify(guideSettings));
  } catch (e) {
    // Ignore storage restriction errors
  }

  if (!options.skipCloudSync) {
    const cloudPayload = {};
    if (partial.personality !== undefined) cloudPayload.guidePersonality = partial.personality;
    if (partial.prepPath !== undefined) cloudPayload.guidePrepPath = partial.prepPath;
    if (Object.keys(cloudPayload).length > 0) {
      saveUserPreferencesToCloud(cloudPayload);
    }
  }
}

// ============================================================================
// 2. DYNAMIC WORLD CONTEXT EXTRACTOR (FOR CONNECT-THE-DOTS FOLLOW-UPS)
// ============================================================================

function extractWorldContext(entities = []) {
  const setting = entities.find((e) => e.type === "campaign-setting")?.systemData || {};
  const plot = entities.find((e) => e.type === "plot-adventures")?.systemData || {};
  const enemies = entities.find((e) => e.type === "enemies")?.systemData || {};
  const factions = entities.find((e) => e.type === "faction")?.systemData || {};
  const npc = entities.find((e) => e.type === "npc")?.systemData || {};
  const deities = entities.find((e) => e.type === "deities")?.systemData || {};
  const encounters = entities.find((e) => e.type === "random-encounters")?.systemData || {};
  const items = entities.find((e) => e.type === "item-list")?.systemData || {};

  const firstTown = Array.isArray(setting.towns) && setting.towns[0]?.name ? setting.towns[0].name.trim() : "";
  const firstMarket = Array.isArray(setting.markets) && setting.markets[0]?.marketName ? setting.markets[0].marketName.trim() : "";
  const firstFaction = Array.isArray(factions.factions) && factions.factions[0]?.factionName ? factions.factions[0].factionName.trim() : "";
  const firstLocalNpcName = Array.isArray(npc.minorNpcs) && npc.minorNpcs[0]?.name ? npc.minorNpcs[0].name.trim() : "";
  const firstKeyNpcName = Array.isArray(npc.keyNpcs) && npc.keyNpcs[0]?.name ? npc.keyNpcs[0].name.trim() : "";
  const firstAdventureTitle = Array.isArray(plot.adventures) && plot.adventures[0]?.title ? plot.adventures[0].title.trim() : "";
  const firstKingdomName = Array.isArray(setting.kingdoms) && setting.kingdoms[0]?.name ? setting.kingdoms[0].name.trim() : "";

  const primaryWorld = Array.isArray(setting.worlds) && setting.worlds[0] ? setting.worlds[0] : {};

  return {
    setting,
    primaryWorld,
    plot,
    enemies,
    factions,
    npc,
    deities,
    encounters,
    items,
    worldName: (primaryWorld.worldName || setting.worldName || "").trim(),
    timePeriod: (primaryWorld.timePeriod || setting.timePeriod || "").trim(),
    magicSystem: (primaryWorld.magicSystem || setting.magicSystem || "").trim(),
    frameName: (plot.frameName || "").trim(),
    framePitch: (plot.framePitch || primaryWorld.dhFramePitch || setting.dhFramePitch || "").trim(),
    frameCustomMechanics: (
      plot.frameCustomMechanics ||
      primaryWorld.dhFrameMechanics ||
      setting.dhFrameMechanics ||
      ""
    ).trim(),
    firstTown,
    firstMarket,
    firstLocalNpcName,
    firstKeyNpcName,
    firstAdventureTitle,
    firstKingdomName,
    apocalypticEvent: (plot.apocalypticEvent || "").trim(),
    howToStop: (plot.howToStop || "").trim(),
    mainVillain: (enemies.mainVillain || "").trim(),
    villainMotivation: (enemies.villainMotivation || "").trim(),
    firstFaction
  };
}

function applyWorldFieldsToSetting(existingSysData, patch) {
  const sysData = { ...(existingSysData || {}), ...patch };
  if (Array.isArray(sysData.worlds) && sysData.worlds.length > 0) {
    sysData.worlds = sysData.worlds.map((w, idx) => (idx === 0 ? { ...w, ...patch } : w));
  }
  return sysData;
}

// ============================================================================
// 3. CURATED PROMPT BANK (ROUND 1: FOUNDATIONS + ROUND 2: DEEP DIVE)
// ============================================================================

const PROMPT_TEMPLATES = [
  // ROUND 1: CORE FOUNDATIONS & INITIAL HOOKS
  {
    id: "dh-campaign-frame-pitch",
    round: 1,
    daggerheartOnly: true,
    stage: "Round 1 • Campaign Frame",
    session1Order: 0,
    bigPictureOrder: 0,
    chapterId: "plot-adventures",
    sectionId: "campaign-frame",
    chapterLabel: "Premise & Story Arcs › Campaign Frame",
    hasNameField: true,
    nameLabel: "Custom Campaign Frame Title",
    namePlaceholder: "e.g., Ashes of the Sky-Vault, The Witherwild, Salt & Lanterns",
    answerLabel: "Your Campaign Frame Pitch (The Hook)",
    answerPlaceholder: "Give a punchy 2–3 sentence pitch that sells the vibe, the danger, and why the party is drawn in...",
    getQuestion: (persona) => {
      if (persona === "scholar") {
        return "For our Daggerheart index, every chronicle begins with a Campaign Frame. Under what title shall I catalog yours, and what concise premise introduces it to the table?";
      }
      if (persona === "bard") {
        return "SILENCE IN THE TAVERN! Before the Duality Dice thunder across the table, give me the grand marquee title of your Campaign Frame—and the opening hook that steals the show!";
      }
      return "OH! We're making a Daggerheart Campaign Frame?! What's its awesome title, and what's the pitch you're gonna tell your friends so they freak out?!";
    },
    sparkIdeas: [
      "Sky-Skiffs of Aetherfall — rival island guilds race across storm-tossed clouds to salvage falling star-cores before a creeping void-mist swallows the archipelago.",
      "The Glass Orchard — in a valley where memory-fruit grows on crystal trees, the party must protect a fragile truce between immortal orchard-keepers and desperate frontier settlers.",
      "Cinder & Salt — monster-hunting mariners sail a boiling sea atop giant turtle-fortresses, harvesting leviathan scales to keep their floating cities afloat."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.frameName || ctx.framePitch),
      nameValue: ctx.frameName,
      answerValue: ctx.framePitch
    }),
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "plot-adventures");
      const sysData = {
        ...(existing?.systemData || {}),
        frameName: nameVal || existing?.systemData?.frameName || "Custom Campaign Frame",
        framePitch: answerVal
      };
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "plot-adventures",
          title: "Plot and Adventures",
          content: `Frame: ${sysData.frameName}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "dh-campaign-frame-mechanics",
    round: 1,
    daggerheartOnly: true,
    stage: "Round 1 • Campaign Frame",
    session1Order: 1.5,
    bigPictureOrder: 1.5,
    chapterId: "plot-adventures",
    sectionId: "campaign-frame",
    chapterLabel: "Premise & Story Arcs › Campaign Frame",
    hasNameField: false,
    answerLabel: "Custom Frame Mechanics & Table Principles",
    answerPlaceholder: "Describe any special clocks, Corruption/Blight rules, crafting systems, or Player & GM Principles...",
    getQuestion: (persona, ctx) => {
      const frameRef = ctx.frameName ? ` in "${ctx.frameName}"` : "";
      if (persona === "scholar") {
        return `Please note any bespoke mechanics, countdown clocks, or formal principles that govern play${frameRef} so the rules remain consistent in the ledger.`;
      }
      if (persona === "bard") {
        return `Now for the theatrical flair! What dazzling custom rule, ticking clock of doom, or grand principle makes${frameRef} utterly unforgettable when Hope and Fear collide?!`;
      }
      return `Ooh, homebrew rules! What cool secret mechanic, countdown clock, or special rule are you putting${frameRef} to make Hope and Fear rolls super wild?!`;
    },
    sparkIdeas: [
      "Blight Exposure Clock: Rolling with Fear inside corrupted ruins advances a 6-segment Blight Clock unless a hero marks 1 Stress to shield the party.",
      "Campfire Feast Craft: During a Rest, spending harvested monster ingredients lets the party cook a dish that grants +1 Hope or temporary Armor Slots.",
      "Renown & Rumor Clocks: Each major faction has a 6-segment Agenda Clock that ticks forward whenever the party ignores a regional crisis."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.frameCustomMechanics),
      nameValue: "",
      answerValue: ctx.frameCustomMechanics
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "plot-adventures");
      const sysData = {
        ...(existing?.systemData || {}),
        frameCustomMechanics: answerVal
      };
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "plot-adventures",
          title: "Plot and Adventures",
          content: `Frame Mechanics: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "starting-town",
    round: 1,
    stage: "Round 1 • Starting Sandbox",
    session1Order: 1,
    bigPictureOrder: 6,
    chapterId: "campaign-setting",
    sectionId: "towns",
    chapterLabel: "Atlas & Realms › Settlements & Hubs",
    hasNameField: true,
    nameLabel: "Starting Town or City Name",
    namePlaceholder: "e.g., Oakhaven, Port Brass, Lantern's Rest",
    answerLabel: "First Impressions, Atmosphere & Notable Spots",
    answerPlaceholder: "Describe what it looks, smells, and feels like when the story opens—plus a landmark or two...",
    getQuestion: (persona) => {
      if (persona === "scholar") {
        return "Every historical record requires a clear point of origin. What is the name of the opening settlement, and what notable architecture or landmarks appear on its map?";
      }
      if (persona === "bard") {
        return "Raise the velvet curtain on Act One! Name the bustling town or shadowed hamlet where our heroes first tread—and paint me the sight that takes their breath away!";
      }
      return "Okay, okay, where do we start?! What's the name of the starting town, and what's the very first awesome thing you see when you walk in?!";
    },
    sparkIdeas: [
      "A cliffside port town built around the ribcage of a colossal sea leviathan, where lantern oil is worth more than silver.",
      "A quiet logging village bordering an ancient mist-shrouded forest where the trees subtly shift positions every full moon.",
      "A bustling crossroads market town resting atop ancient dwarven aqueducts that hum softly whenever magic is cast nearby."
    ],
    readState: (ctx) => {
      const t = ctx.setting.towns?.[0];
      return {
        isAnswered: Boolean(t && (t.name || t.notableLocations)),
        nameValue: t?.name || "",
        answerValue: t?.notableLocations || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const sysData = { ...(existing?.systemData || {}) };
      const towns = Array.isArray(sysData.towns) ? [...sysData.towns] : [];
      if (towns.length === 0) {
        towns.push({
          name: nameVal || "Starting Town",
          keyNpcs: "",
          notableLocations: answerVal,
          localHistory: "",
          localGovernment: "",
          laws: "",
          socialEconomic: "",
          racesLanguages: "",
          rumors: "",
          townMapUrl: ""
        });
      } else {
        towns[0] = {
          ...towns[0],
          name: nameVal || towns[0].name,
          notableLocations: answerVal
        };
      }
      sysData.towns = towns;
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title: sysData.worldName || "Campaign Setting",
          content: `Starting Town: ${towns[0].name}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "local-hangout",
    round: 1,
    stage: "Round 1 • Starting Sandbox",
    session1Order: 2,
    bigPictureOrder: 8,
    chapterId: "campaign-setting",
    sectionId: "markets",
    chapterLabel: "Atlas & Realms › Taverns & Bazaars",
    hasNameField: true,
    nameLabel: "Tavern, Shop, or Market Name",
    namePlaceholder: "e.g., The Copper Kettle, Vespera's Curiosities",
    answerLabel: "Owner, Vibe & Signature Goods or Drinks",
    answerPlaceholder: "Who runs the place, what do they sell or serve, and why do locals gather here?",
    getQuestion: (persona, ctx) => {
      const townRef = ctx.firstTown ? ` in ${ctx.firstTown}` : "";
      if (persona === "scholar") {
        return `In documenting daily commerce${townRef}, which tavern, shop, or market serves as the primary social hub—and what notable goods do they keep in stock?`;
      }
      if (persona === "bard") {
        return `Ah, the sacred sanctuary of weary wanderers! Name the finest tavern, shop, or bazaar${townRef}, tell me who holds court behind the bar, and boast of their legendary specialty!`;
      }
      return `Every campaign needs a cool hangout spot! What's the best tavern, shop, or market${townRef}, and what weird or awesome stuff do they sell?!`;
    },
    sparkIdeas: [
      "The Tarnished Compass — a cozy tavern where travelers trade strange trinkets instead of coin for a mug of spiced cider.",
      "Ember & Anvil — a forge run by a retired adventurer who tests every blade against a chunk of meteorite on the counter.",
      "The Whispering Bazaar — a lantern-lit night market that only sets up its stalls when fog rolls in from the harbor."
    ],
    readState: (ctx) => {
      const m = ctx.setting.markets?.[0];
      return {
        isAnswered: Boolean(m && (m.marketName || m.itemsAndPrices)),
        nameValue: m?.marketName || "",
        answerValue: m?.itemsAndPrices || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const sysData = { ...(existing?.systemData || {}) };
      const markets = Array.isArray(sysData.markets) ? [...sysData.markets] : [];
      const defaultLoc = sysData.towns?.[0]?.name || "";
      if (markets.length === 0) {
        markets.push({
          marketName: nameVal || "Local Market",
          traderName: "",
          townLocation: defaultLoc,
          itemsAndPrices: answerVal
        });
      } else {
        markets[0] = {
          ...markets[0],
          marketName: nameVal || markets[0].marketName,
          townLocation: markets[0].townLocation || defaultLoc,
          itemsAndPrices: answerVal
        };
      }
      sysData.markets = markets;
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title: sysData.worldName || "Campaign Setting",
          content: `Market: ${markets[0].marketName}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "friendly-local-npc",
    round: 1,
    stage: "Round 1 • Starting Sandbox",
    session1Order: 3,
    bigPictureOrder: 9,
    chapterId: "npc",
    sectionId: "minor-npcs",
    chapterLabel: "Cast of Characters › Townsfolk & Contacts",
    hasNameField: true,
    nameLabel: "Local NPC Name & Role",
    namePlaceholder: "e.g., Barnaby Finch (Retired Cartographer)",
    answerLabel: "Personality, Quirks & Why Everyone Remembers Them",
    answerPlaceholder: "How do they talk or act, what do they care about, and what rumor or favor do they have?",
    getQuestion: (persona, ctx) => {
      const townRef = ctx.firstTown ? ` in ${ctx.firstTown}` : "";
      if (persona === "scholar") {
        return `Which recurring local figure${townRef} warrants a dedicated folio—and what distinct mannerisms or traits should be recorded for reference?`;
      }
      if (persona === "bard") {
        return "Mark my words, the audience always picks a favorite! Who is the unforgettable local rascal, sage, or charmer" + townRef + " who'll steal every single scene they enter?!";
      }
      return `Tell me about the coolest local NPC${townRef}! Is there someone super funny, mysterious, or weirdly awesome that the whole party is gonna instantly adopt?!`;
    },
    sparkIdeas: [
      "An overly dramatic Halfling archivist who treats every minor errand like a world-shattering prophecy.",
      "A soft-spoken half-orc florist who secretly knows every piece of criminal gossip in the district.",
      "A jittery clockwork tinkerer whose pocket-sized mechanical owl keeps interrupting conversations."
    ],
    readState: (ctx) => {
      const n = ctx.npc.minorNpcs?.[0];
      return {
        isAnswered: Boolean(n && (n.name || n.personality)),
        nameValue: n?.name || "",
        answerValue: n?.personality || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "npc");
      const setting = entities.find((e) => e.type === "campaign-setting")?.systemData || {};
      const defaultLoc = setting.towns?.[0]?.name || "";
      const sysData = {
        mainPlotNpcsNeeded: "",
        townNpcsNeeded: "",
        importantVsMinorNpcs: "",
        keyNpcs: [],
        minorNpcs: [],
        miscNotes: "",
        ...(existing?.systemData || {})
      };
      if (sysData.minorNpcs.length === 0) {
        sysData.minorNpcs.push({
          name: nameVal || "Local Contact",
          imageUrl: "",
          strength: "",
          dexterity: "",
          constitution: "",
          intelligence: "",
          wisdom: "",
          charisma: "",
          age: "",
          gender: "",
          race: "",
          alignment: "",
          profession: "",
          location: defaultLoc,
          equipmentItems: "",
          appearance: "",
          languages: "",
          motivation: "",
          plotHook: "",
          personality: answerVal
        });
      } else {
        sysData.minorNpcs[0] = {
          ...sysData.minorNpcs[0],
          name: nameVal || sysData.minorNpcs[0].name,
          location: sysData.minorNpcs[0].location || defaultLoc,
          personality: answerVal
        };
      }
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "npc",
          title: "NPCs",
          content: `Local NPC: ${sysData.minorNpcs[0].name}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "first-adventure-hook",
    round: 1,
    stage: "Round 1 • Starting Sandbox",
    session1Order: 4,
    bigPictureOrder: 7,
    chapterId: "plot-adventures",
    sectionId: "adventures",
    chapterLabel: "Premise & Story Arcs › Quests & Encounter Maps",
    hasNameField: true,
    nameLabel: "First Adventure / Quest Title",
    namePlaceholder: "e.g., Trouble at Bellweather Mine",
    answerLabel: "The Inciting Incident / Plot Hook",
    answerPlaceholder: "What sudden event, plea for help, or mystery kicks off the very first adventure?",
    getQuestion: (persona, ctx, dndMode, dhMode) => {
      const placeRef = ctx.firstMarket
        ? `at ${ctx.firstMarket}`
        : ctx.firstTown
        ? `in ${ctx.firstTown}`
        : "in the opening scene";
      const sysTag = dhMode
        ? " (your Daggerheart Campaign Frame's Inciting Incident!)"
        : dndMode
        ? " (and what tier/level are the adventurers starting at?)"
        : "";
      if (persona === "scholar") {
        return `What recorded inciting incident ${placeRef} compels the party to depart their routine and undertake their first formal quest${sysTag}?`;
      }
      if (persona === "bard") {
        return `THE LUTE FALLS SILENT ${placeRef.toUpperCase()}! The doors slam open! Tell me—what sudden calamity, desperate plea, or glittering bounty launches their very first legend${sysTag}?!`;
      }
      return `Whoa, imagine you're right there ${placeRef}—what suddenly bursts through the door or goes totally wrong to kick off the VERY first quest${sysTag}?!`;
    },
    sparkIdeas: [
      "A courier stumbles in clutching a locked iron strongbox that's ticking—and says three different factions are already tracking it.",
      "The town's ancient beacon flame suddenly turns violet, and every compass in the room spins wildly toward the old quarry.",
      "A local merchant offers triple pay to escort a sealed wagon overnight—with one rule: never open the canvas tarp."
    ],
    readState: (ctx) => {
      const adv = ctx.plot.adventures?.[0];
      return {
        isAnswered: Boolean(adv && (adv.title || adv.plotHook)),
        nameValue: adv?.title || "",
        answerValue: adv?.plotHook || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "plot-adventures");
      const setting = entities.find((e) => e.type === "campaign-setting")?.systemData || {};
      const defaultLoc = setting.towns?.[0]?.name || "";
      const sysData = {
        apocalypticEvent: "",
        eventCause: "",
        eventMotivation: "",
        howToStop: "",
        escalationPlotPoints: "",
        centralTensionSynopsis: "",
        adventures: [],
        miscNotes: "",
        ...(existing?.systemData || {})
      };
      if (sysData.adventures.length === 0) {
        sysData.adventures.push({
          title: nameVal || "First Adventure",
          startLocation: defaultLoc,
          playerLevel: "Levels 1–3",
          experiencePts: "",
          keyNpcs: "",
          plotHook: answerVal,
          battlesEnemiesXp: "",
          loot: "",
          description: "",
          battleMapUrl: ""
        });
      } else {
        sysData.adventures[0] = {
          ...sysData.adventures[0],
          title: nameVal || sysData.adventures[0].title,
          startLocation: sysData.adventures[0].startLocation || defaultLoc,
          plotHook: answerVal
        };
      }
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "plot-adventures",
          title: "Plot and Adventures",
          content: `Adventure 1: ${sysData.adventures[0].title}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "world-vibe",
    round: 1,
    stage: "Round 1 • Driving Conflict",
    session1Order: 5,
    bigPictureOrder: 1,
    chapterId: "campaign-setting",
    sectionId: "worlds",
    chapterLabel: "Atlas & Realms › Worlds",
    hasNameField: false,
    answerLabel: "World Era, Genre & Atmosphere",
    answerPlaceholder: "e.g., Gritty medieval fantasy after a fallen arcane empire, sun-drenched sky-pirate archipelago, gothic steampunk...",
    getQuestion: (persona, _ctx, dndMode, dhMode) => {
      const sysAddon = dhMode
        ? " (What's your Daggerheart Campaign Frame's Tone, Feel & Touchstones?)"
        : dndMode
        ? " (And are we doing Milestone leveling or classic XP?)"
        : "";
      if (persona === "scholar") {
        return `For proper archival classification, how would you define the era, genre conventions, and prevailing atmosphere of this world${sysAddon}?`;
      }
      if (persona === "bard") {
        return `Set the stage, my friend! Are we singing of gleaming knights in high fantasy, shadowed alleyways of noir, sky-sailing rogues, or a wondrous world wholly untamed${sysAddon}?!`;
      }
      return `Wait—what's the whole vibe of your world?! Like classic knights-and-dragons, spooky dark fantasy, sky-pirates, or something totally crazy${sysAddon}?!`;
    },
    sparkIdeas: [
      "Post-apocalyptic high fantasy: civilization survives in walled city-states built inside the ruins of colossal fallen titans.",
      "Frontier arcane-western: rail lines powered by bound elementals push into untamed wilderness full of ancient elven vaults.",
      "Nautical age-of-sail fantasy: thousands of volcanic islands connected by storm-chasers, sea monsters, and rival merchant navies."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.timePeriod),
      nameValue: "",
      answerValue: ctx.timePeriod
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const sysData = applyWorldFieldsToSetting(existing?.systemData, { timePeriod: answerVal });
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title: sysData.worldName || "Campaign Setting",
          content: `Setting: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "world-name-hook",
    round: 1,
    stage: "Round 1 • Driving Conflict",
    session1Order: 6,
    bigPictureOrder: 2,
    chapterId: "campaign-setting",
    sectionId: "worlds",
    chapterLabel: "Atlas & Realms › Worlds",
    hasNameField: true,
    nameLabel: "World or Realm Name",
    namePlaceholder: "e.g., Aethelgard, The Shattered Reach, Vaelora",
    answerLabel: "What Makes This World Instantly Memorable?",
    answerPlaceholder: "e.g., Two moons that control the tides of magic, a continent where the sun never fully sets, floating stone islands...",
    getQuestion: (persona) => {
      if (persona === "scholar") {
        return "What is the official name of this world or realm, and what singular geographic or cosmological feature distinguishes it in our atlas?";
      }
      if (persona === "bard") {
        return "Etch it in stars and thunder! What glorious name does this world bear—and what single wonder upon its map makes even kings gasp in awe?!";
      }
      return "Okay, what's the world called?! And what's one giant, super-cool thing about it that makes you go 'WHOA, I wanna go there!'?";
    },
    sparkIdeas: [
      "The Sundering Sea — a world where the ocean floor is a glowing crystalline abyss and islands float on giant coral rafts.",
      "Cinderfall — a realm locked in perpetual autumn where golden leaves fall year-round and carry faint whispers of past memories.",
      "Aurelia — a land lit by three moons, each governing a different school of magic as it waxes and wanes."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.worldName || ctx.primaryWorld.worldCharacteristics || ctx.setting.worldCharacteristics),
      nameValue: ctx.worldName,
      answerValue: ctx.primaryWorld.worldCharacteristics || ctx.setting.worldCharacteristics || ""
    }),
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const resolvedName = nameVal || existing?.systemData?.worldName || "";
      const sysData = applyWorldFieldsToSetting(existing?.systemData, {
        worldName: resolvedName,
        worldCharacteristics: answerVal
      });
      const title = sysData.worldName || "Campaign Setting";
      if (existing) {
        await updateEntity(existing.id, { title, systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title,
          content: `World: ${title} — ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "central-tension",
    round: 1,
    stage: "Round 1 • Driving Conflict",
    session1Order: 7,
    bigPictureOrder: 3,
    chapterId: "plot-adventures",
    sectionId: "central-tension",
    chapterLabel: "Premise & Story Arcs › The Core Conflict",
    hasNameField: false,
    answerLabel: "The Overarching Crisis or Threat",
    answerPlaceholder: "What big conflict, war, curse, or looming disaster threatens the realm if nobody steps up?",
    getQuestion: (persona, ctx) => {
      const worldRef = ctx.worldName ? ` in ${ctx.worldName}` : "";
      if (persona === "scholar") {
        return `What overarching crisis, conflict, or destabilizing threat currently looms${worldRef} that drives the primary narrative arc?`;
      }
      if (persona === "bard") {
        return `THUNDER ROLLS ACROSS THE HORIZON${worldRef ? ` OF ${ctx.worldName.toUpperCase()}` : ""}! What catastrophic war, ancient curse, or rising shadow threatens to swallow everything whole?!`;
      }
      return `Ooh, now for the big scary part! What huge war, curse, or disaster is about to happen${worldRef} that the heroes HAVE to stop?!`;
    },
    sparkIdeas: [
      "The ancient ward-stones sealing away an immortal lich-king are cracking one by one across the continent.",
      "A magical blight is turning iron and steel into brittle rust, throwing kingdoms into panic over dwindling weapons and tools.",
      "The immortal Empress vanished without naming an heir, and four ruthless dukes are racing to claim the throne."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.apocalypticEvent),
      nameValue: "",
      answerValue: ctx.apocalypticEvent
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "plot-adventures");
      const sysData = {
        apocalypticEvent: answerVal,
        eventCause: "",
        eventMotivation: "",
        howToStop: "",
        escalationPlotPoints: "",
        centralTensionSynopsis: "",
        adventures: [],
        miscNotes: "",
        ...(existing?.systemData || {}),
        apocalypticEvent: answerVal
      };
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "plot-adventures",
          title: "Plot and Adventures",
          content: `Central Tension: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "main-villain",
    round: 1,
    stage: "Round 1 • Driving Conflict",
    session1Order: 8,
    bigPictureOrder: 4,
    chapterId: "enemies",
    sectionId: "bbg-hierarchy",
    chapterLabel: "Villains & Threats › Masterminds & Forces",
    hasNameField: true,
    nameLabel: "Main Villain (Big Bad Guy) Name & Title",
    namePlaceholder: "e.g., High Inquisitor Malakor, The Ashen Queen",
    answerLabel: "Why Are They Doing This? (Their Motivation)",
    answerPlaceholder: "What do they want to achieve, and why do they believe they're justified (or unstoppable)?",
    getQuestion: (persona, ctx) => {
      const crisisRef = ctx.apocalypticEvent
        ? ` behind "${ctx.apocalypticEvent.slice(0, 65)}${ctx.apocalypticEvent.length > 65 ? "..." : ""}"`
        : "";
      if (persona === "scholar") {
        return `Identify the principal antagonist${crisisRef}, along with the rationale, grievance, or ambition documented behind their actions.`;
      }
      if (persona === "bard") {
        return `BEHOLD THE ARCH-VILLAIN${crisisRef}! Who is this dark maestro of ruin, and what burning passion drives them to shake the very pillars of the world?!`;
      }
      return `YESSS, tell me about the Big Bad!! Who's the main villain${crisisRef}, and why are they doing all this crazy stuff?!`;
    },
    sparkIdeas: [
      "A former paladin general who believes the gods abandoned mortals and is trying to forge a new god out of stolen souls.",
      "An aristocratic alchemist prince who discovered a way to grant immortality—at the cost of draining life from neighboring provinces.",
      "An ancient dragon disguising herself as a benevolent merchant guild leader to bankrupt and conquer rival kingdoms from within."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.mainVillain || ctx.villainMotivation),
      nameValue: ctx.mainVillain,
      answerValue: ctx.villainMotivation
    }),
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "enemies");
      const sysData = {
        mainVillain: "",
        villainMotivation: "",
        enemyHierarchy: "",
        alliedEnemiesList: "",
        enemies: [],
        miscNotes: "",
        ...(existing?.systemData || {}),
        mainVillain: nameVal || existing?.systemData?.mainVillain || "",
        villainMotivation: answerVal
      };
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "enemies",
          title: "Enemies",
          content: `BBG: ${sysData.mainVillain}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "how-to-stop-crisis",
    round: 1,
    stage: "Round 1 • Driving Conflict",
    session1Order: 9,
    bigPictureOrder: 5,
    chapterId: "plot-adventures",
    sectionId: "central-tension",
    chapterLabel: "Premise & Story Arcs › The Core Conflict",
    hasNameField: false,
    answerLabel: "How Can the Heroes Turn the Tide?",
    answerPlaceholder: "Lost relics, fragile alliances, a hidden weakness, or a ritual that must be interrupted...",
    getQuestion: (persona, ctx) => {
      const villainRef = ctx.mainVillain ? `stop ${ctx.mainVillain}` : "stop the looming crisis";
      if (persona === "scholar") {
        return `According to the available lore, what specific artifacts, alliances, or countermeasures offer a viable means to ${villainRef}?`;
      }
      if (persona === "bard") {
        return `Yet hope still flickers in the darkest night! What legendary relic, secret flaw, or daring gamble could possibly ${villainRef}?!`;
      }
      return `Wait—how can the heroes actually ${villainRef}?! Is there a secret glowing sword, a hidden weakness, or a huge team-up they need?!`;
    },
    sparkIdeas: [
      "Three shattered crown-keys hidden in ancient vaults must be reforged at the Mount of Dawn before the winter solstice.",
      "Convincing two bitterly feuding kingdoms to combine their navies before the enemy armada crosses the strait.",
      "Destroying the villain's three soul-anchors hidden inside monuments they built in their own honor."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.howToStop),
      nameValue: "",
      answerValue: ctx.howToStop
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "plot-adventures");
      const sysData = {
        apocalypticEvent: "",
        eventCause: "",
        eventMotivation: "",
        howToStop: answerVal,
        escalationPlotPoints: "",
        centralTensionSynopsis: "",
        adventures: [],
        miscNotes: "",
        ...(existing?.systemData || {}),
        howToStop: answerVal
      };
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "plot-adventures",
          title: "Plot and Adventures",
          content: `Solution: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "major-faction",
    round: 1,
    stage: "Round 1 • Powers & People",
    session1Order: 10,
    bigPictureOrder: 10,
    chapterId: "faction",
    sectionId: "faction-profiles",
    chapterLabel: "Factions & Rivalries › Faction Dossiers",
    hasNameField: true,
    nameLabel: "Faction / Guild / Order Name",
    namePlaceholder: "e.g., The Iron Vanguard, The Veilwalkers",
    answerLabel: "Their Goal, Reputation & Methods",
    answerPlaceholder: "What do they stand for, how do commoners view them, and what are they secretly after?",
    getQuestion: (persona) => {
      if (persona === "scholar") {
        return "Which prominent guild, order, or political faction exerts influence in this realm, and what are its stated objectives and methods?";
      }
      if (persona === "bard") {
        return "Banners fly and whispers trade in the dark! Name one mighty faction, noble house, or shadowy syndicate—and the fierce ambition stamped upon their crest!";
      }
      return `Ooh, tell me about a cool faction! Like a knight order, a wizard club, or sneaky thieves—who are they and what do they want?!`;
    },
    sparkIdeas: [
      "The Lantern Wardens — monster-hunting rangers who patrol the wild roads, respected by villagers but distrusted by corrupt nobles.",
      "The Gilded Ledger — a merchant banking syndicate whose debt contracts are enforced by bound shadow-assassins.",
      "The Ashen Choir — mystic scholars who collect forbidden magic items to lock them away before they can be misused."
    ],
    readState: (ctx) => {
      const f = ctx.factions.factions?.[0];
      return {
        isAnswered: Boolean(f && (f.factionName || f.motivationGoal)),
        nameValue: f?.factionName || "",
        answerValue: f?.motivationGoal || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "faction");
      const sysData = {
        opposingFactionsCount: "",
        playersAlliedOrAgainst: "",
        factionsHierarchy: "",
        factionsSummaryList: "",
        mainQuestInteraction: "",
        factions: [],
        miscNotes: "",
        ...(existing?.systemData || {})
      };
      if (sysData.factions.length === 0) {
        sysData.factions.push({
          factionName: nameVal || "Major Faction",
          imageUrl: "",
          leader: "",
          location: "",
          alignment: "",
          motivationGoal: answerVal,
          enemies: "",
          allies: "",
          characteristics: "",
          description: "",
          keyMembersRoles: ""
        });
      } else {
        sysData.factions[0] = {
          ...sysData.factions[0],
          factionName: nameVal || sysData.factions[0].factionName,
          motivationGoal: answerVal
        };
      }
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "faction",
          title: "Factions",
          content: `Faction: ${sysData.factions[0].factionName}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "connect-faction-town",
    round: 1,
    stage: "Round 1 • Powers & People",
    session1Order: 11,
    bigPictureOrder: 11,
    chapterId: "campaign-setting",
    sectionId: "towns",
    chapterLabel: "Atlas & Realms › Settlements & Hubs (Rumors)",
    hasNameField: false,
    answerLabel: "Local Rumors & Faction Presence",
    answerPlaceholder: "What are townsfolk whispering about? Are agents recruiting, extorting, or protecting the town?",
    getQuestion: (persona, ctx) => {
      const townName = ctx.firstTown || "your starting town";
      const facName = ctx.firstFaction || "the local powers";
      if (persona === "scholar") {
        return `Cross-referencing your entries: how does ${facName} currently affect civic life or inspire local rumors in ${townName}?`;
      }
      if (persona === "bard") {
        return `WINE SPILLS AND WHISPERS FLY in ${townName}! What scandalous rumor or midnight plot involving ${facName} is setting every tavern tongue wagging?!`;
      }
      return `Whoa, connect-the-dots time! You made ${facName} AND ${townName}—so what crazy rumor are people saying about what they're up to in town?!`;
    },
    sparkIdeas: [
      "Locals whisper that disguised agents have been buying up every silver weapon in town at double price.",
      "A mysterious bounty notice appeared on the town gate overnight bearing their wax seal—and no one admits to posting it.",
      "Two scouts from the faction vanished in the old ruins just outside town three nights ago."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.setting.towns?.[0]?.rumors),
      nameValue: "",
      answerValue: ctx.setting.towns?.[0]?.rumors || ""
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const sysData = { ...(existing?.systemData || {}) };
      const towns = Array.isArray(sysData.towns) ? [...sysData.towns] : [];
      if (towns.length === 0) {
        towns.push({
          name: "Starting Town",
          keyNpcs: "",
          notableLocations: "",
          localHistory: "",
          localGovernment: "",
          laws: "",
          socialEconomic: "",
          racesLanguages: "",
          rumors: answerVal,
          townMapUrl: ""
        });
      } else {
        towns[0] = { ...towns[0], rumors: answerVal };
      }
      sysData.towns = towns;
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title: sysData.worldName || "Campaign Setting",
          content: `Town Rumors: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "key-plot-npc",
    round: 1,
    stage: "Round 1 • Powers & People",
    session1Order: 12,
    bigPictureOrder: 12,
    chapterId: "npc",
    sectionId: "key-npcs",
    chapterLabel: "Cast of Characters › Major Allies & Rivals",
    hasNameField: true,
    nameLabel: "Key NPC Name & Title",
    namePlaceholder: "e.g., Lady Seraphina Thorne, Archmage Vaelen",
    answerLabel: "Their Secret, Agenda & Connection to the Main Plot",
    answerPlaceholder: "What do they want, what secret are they hiding, and how will they help or complicate the party's journey?",
    getQuestion: (persona) => {
      if (persona === "scholar") {
        return "Which pivotal patron, ruler, or key non-player character anchors the central storyline—and what private agenda should be noted in their dossier?";
      }
      if (persona === "bard") {
        return "Enter the magnificent patron—or treacherous ally—with a dagger behind their velvet cloak! Who is your greatest Key NPC, and what tantalizing secret do they keep?!";
      }
      return `Who's the super-important main-story NPC—like a cool queen, mysterious wizard, or secret mentor—and what big secret are they hiding?!`;
    },
    sparkIdeas: [
      "The young Regent who hires the party to investigate treason—while secretly trying to break an ancestral blood-pact of their own.",
      "An eccentric scholar who deciphers ancient prophecies for the party, hiding the fact that they once served the villain.",
      "A charismatic rebel leader whose cause is just, but whose next planned strike could endanger innocent townsfolk."
    ],
    readState: (ctx) => {
      const k = ctx.npc.keyNpcs?.[0];
      return {
        isAnswered: Boolean(k && (k.name || k.motivation)),
        nameValue: k?.name || "",
        answerValue: k?.motivation || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "npc");
      const sysData = {
        mainPlotNpcsNeeded: "",
        townNpcsNeeded: "",
        importantVsMinorNpcs: "",
        keyNpcs: [],
        minorNpcs: [],
        miscNotes: "",
        ...(existing?.systemData || {})
      };
      if (sysData.keyNpcs.length === 0) {
        sysData.keyNpcs.push({
          name: nameVal || "Key NPC",
          imageUrl: "",
          strength: "",
          dexterity: "",
          constitution: "",
          intelligence: "",
          wisdom: "",
          charisma: "",
          age: "",
          gender: "",
          race: "",
          alignment: "",
          profession: "",
          location: "",
          equipmentItems: "",
          appearance: "",
          languages: "",
          motivation: answerVal,
          plotHook: "",
          personality: "",
          backstory: ""
        });
      } else {
        sysData.keyNpcs[0] = {
          ...sysData.keyNpcs[0],
          name: nameVal || sysData.keyNpcs[0].name,
          motivation: answerVal
        };
      }
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "npc",
          title: "NPCs",
          content: `Key NPC: ${sysData.keyNpcs[0].name}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "magic-rules",
    round: 1,
    stage: "Round 1 • Living World",
    session1Order: 13,
    bigPictureOrder: 13,
    chapterId: "campaign-setting",
    sectionId: "worlds",
    chapterLabel: "Atlas & Realms › Worlds (Magic & Tech)",
    hasNameField: false,
    answerLabel: "How Magic & Magic Items Work",
    answerPlaceholder: "Is magic common and sold in shops, feared by commoners, regulated by guilds, or wildly unpredictable?",
    getQuestion: (persona, ctx, dndMode) => {
      const worldRef = ctx.worldName ? ` in ${ctx.worldName}` : "";
      const dndTag = dndMode ? " (and how rare are magic items and attuned relics?)" : "";
      if (persona === "scholar") {
        return `How is arcane or supernatural power sourced, practiced, and regulated within society${worldRef}${dndTag}?`;
      }
      if (persona === "bard") {
        return `Do sparks of wonder dance in every market stall, or do mortals tremble at a single whispered spell?! Tell me how magic sings${worldRef}${dndTag}!`;
      }
      return `How does magic work${worldRef}${dndTag}?! Can anybody just do cool spells, or is it super rare and kinda dangerous?!`;
    },
    sparkIdeas: [
      "Magic leaves visible glowing frost or embers on the caster's hands for hours, making secret spellcasting risky.",
      "Arcane spells are powered by harvested starlight stored in glass vials—and supplies are running dangerously low.",
      "Divine magic is common in cities, while wild primal magic rules the untamed forests beyond the walls."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.magicSystem),
      nameValue: "",
      answerValue: ctx.magicSystem
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const sysData = applyWorldFieldsToSetting(existing?.systemData, { magicSystem: answerVal });
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title: sysData.worldName || "Campaign Setting",
          content: `Magic: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "faith-pantheon",
    round: 1,
    stage: "Round 1 • Living World",
    session1Order: 14,
    bigPictureOrder: 14,
    chapterId: "deities",
    sectionId: "deity-profiles",
    chapterLabel: "Pantheons & Mythos › Deity & Patron Profiles",
    hasNameField: false,
    answerLabel: "Role of Gods, Faith & Patrons",
    answerPlaceholder: "Are the gods active and vocal, distant myths, locked in celestial war, or central to the main plot?",
    getQuestion: (persona, _ctx, dndMode, dhMode) => {
      const sysTag = dhMode
        ? " (Forgotten Gods trapped in the Mortal Realm vs. the New Gods in the Hallows Above?)"
        : dndMode
        ? " (for Clerics, Paladins, and Warlock patrons)"
        : "";
      if (persona === "scholar") {
        return `What theological role do deities, temples, and cosmological patrons occupy in the events of this world${sysTag}?`;
      }
      if (persona === "bard") {
        return `Look to the heavens! Do mighty gods thunder down upon mortal affairs, or are their golden temples merely echoes of a vanished age${sysTag}?!`;
      }
      return `What's the deal with the gods${sysTag}?! Do they actually show up and do crazy stuff, or are they just ancient legends?`;
    },
    sparkIdeas: [
      "The gods went silent a century ago, and now their abandoned cathedrals are suddenly relighting their sacred braziers.",
      "A tight pantheon of seven seasonal deities whose temples act as neutral sanctuaries across warring kingdoms.",
      "Mortals worship ancestral spirits and local river/mountain guardians rather than distant cosmic gods."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.deities.religionEssentialToPlot || (ctx.deities.deities || []).length > 0),
      nameValue: "",
      answerValue: ctx.deities.religionEssentialToPlot || ctx.deities.deities?.[0]?.notes || ""
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "deities");
      const prevDeities = Array.isArray(existing?.systemData?.deities) ? [...existing.systemData.deities] : [];
      if (prevDeities.length === 0) {
        prevDeities.push({
          name: "Pantheon / Faith Overview",
          alignment: "",
          imageUrl: "",
          domain: "",
          titles: "",
          characteristics: answerVal,
          symbolTenets: "",
          templeLocations: "",
          alignedSymbols: "",
          notes: answerVal
        });
      } else if (!prevDeities[0].notes) {
        prevDeities[0] = { ...prevDeities[0], notes: answerVal };
      }
      const sysData = {
        religionEssentialToPlot: answerVal,
        godsCountFocus: "",
        playersNeedFollowers: "",
        godsAndCharacteristicsOverview: "",
        ...(existing?.systemData || {}),
        deities: prevDeities,
        religionEssentialToPlot: answerVal
      };
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "deities",
          title: "Deities",
          content: `Faith & Pantheon: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "wilderness-danger",
    round: 1,
    stage: "Round 1 • Living World",
    session1Order: 15,
    bigPictureOrder: 15,
    chapterId: "overland-travel",
    sectionId: "encounter-tables",
    chapterLabel: "Journeys & Encounters › Day / Night Encounters",
    hasNameField: false,
    answerLabel: "Signature Road or Wilderness Encounter",
    answerPlaceholder: "e.g., 1d4+1 Rust-Eater Wolves hunting at dusk, or a traveling clockwork merchant with a broken axle...",
    getQuestion: (persona) => {
      if (persona === "scholar") {
        return "What characteristic hazard, creature group, or roadside encounter should be cataloged for travelers moving between settlements?";
      }
      if (persona === "bard") {
        return "No road stays quiet for long, traveler! What snarling beast, cunning ambush, or wondrous roadside spectacle leaps out when night falls upon the trail?!";
      }
      return `If you leave town and go down the road, what's one awesome monster or surprise encounter you could bump into?!`;
    },
    sparkIdeas: [
      "1d4+1 Lantern-Moths — giant nocturnal moths whose hypnotic wing patterns lure travelers off the trail toward a spider nest.",
      "A desperate band of deserters guarding a broken bridge, willing to trade safe passage for food and healing.",
      "A wandering stone colossus covered in wildflowers that ignores travelers unless someone tries to mine the crystals on its back."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.encounters.rows?.[0]?.enemies),
      nameValue: "",
      answerValue: ctx.encounters.rows?.[0]?.enemies || ""
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "random-encounters");
      const sysData = {
        rows: [],
        miscNotes: "",
        ...(existing?.systemData || {})
      };
      if (!Array.isArray(sysData.rows)) sysData.rows = [];
      if (sysData.rows.length === 0) {
        sysData.rows.push({
          day: "Lvl 1–3",
          night: "Lvl 1–3",
          enemies: answerVal
        });
      } else {
        sysData.rows[0] = {
          ...sysData.rows[0],
          enemies: answerVal
        };
      }
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "random-encounters",
          title: "Random Encounters",
          content: `1 encounter table row(s)`,
          systemData: sysData
        });
      }
    }
  },

  // ROUND 2: DEEP DIVE & PARTICULARS
  {
    id: "deep-dh-frame-principles",
    round: 2,
    daggerheartOnly: true,
    stage: "Round 2 • Frame Deep Dive",
    session1Order: 1,
    bigPictureOrder: 1,
    chapterId: "plot-adventures",
    sectionId: "campaign-frame",
    chapterLabel: "Premise & Story Arcs › Campaign Frame (Principles)",
    hasNameField: true,
    nameLabel: "Player Principles (How Heroes Lean In)",
    namePlaceholder: "e.g., Protect the frontier, celebrate meals together, take bold faction stances...",
    answerLabel: "GM Principles & Heritage Guidance (Communities & Ancestries)",
    answerPlaceholder: "How will you bring this Frame to life as GM, and how do Daggerheart Communities & Ancestries fit in?",
    getQuestion: (persona, ctx) => {
      const frameRef = ctx.frameName ? ` "${ctx.frameName}"` : " your Campaign Frame";
      if (persona === "scholar") {
        return `To complete the record for${frameRef}, what Player and GM Principles establish tone at the table, and how are Communities and Ancestries distributed?`;
      }
      if (persona === "bard") {
        return `Hone the blade of${frameRef}! Declare the grand Player & GM Principles that guide this tale—and tell me how every Community and Ancestry walks upon your stage!`;
      }
      return `Round two, let's gooo!! Zooming in on${frameRef}—what cool rules/vibes do the players and GM follow, and how do Communities and Ancestries fit in?!`;
    },
    sparkIdeas: [
      "Player Principle: 'Hold fast to Hope when Fear mounts.' GM Principle: 'Make the wilds reactive and advance faction clocks between sessions.' Fungril and Wildborne serve as frontier scouts.",
      "Player Principle: 'Take bold political stances.' GM Principle: 'Give every faction both sympathetic leaders and ruthless extremists.' Orderborne and Highborne dominate the border courts.",
      "Player Principle: 'Treat every monster hunt as a shared feast.' GM Principle: 'Describe strange ingredients vividly.' Galapa, Underborne, and Ridgeborne hunters lead deep-cavern expeditions."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.plot.framePlayerPrinciples || ctx.plot.frameGmPrinciples || ctx.plot.frameHeritageGuidance),
      nameValue: ctx.plot.framePlayerPrinciples || "",
      answerValue: ctx.plot.frameGmPrinciples || ctx.plot.frameHeritageGuidance || ""
    }),
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "plot-adventures");
      const sysData = {
        ...(existing?.systemData || {}),
        framePlayerPrinciples: nameVal || existing?.systemData?.framePlayerPrinciples || "",
        frameGmPrinciples: answerVal
      };
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "plot-adventures",
          title: "Plot and Adventures",
          content: `Frame Principles: ${nameVal || answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-town-governance-laws",
    round: 2,
    stage: "Round 2 • Settlement Deep Dive",
    session1Order: 2,
    bigPictureOrder: 6,
    chapterId: "campaign-setting",
    sectionId: "towns",
    chapterLabel: "Atlas & Realms › Settlements & Hubs (Leadership & Laws)",
    hasNameField: true,
    nameLabel: "Who Runs Things? (Mayor, Council, Guild, or Lord)",
    namePlaceholder: "e.g., Magistrate Corvus & the Harbor Guild Council",
    answerLabel: "Local Laws, Taxes & Unspoken Rules",
    answerPlaceholder: "What rules do guards enforce strictly, what's taxed at the gate, or what taboo gets visitors in trouble?",
    getQuestion: (persona, ctx) => {
      const town = ctx.firstTown || "your starting town";
      if (persona === "scholar") {
        return `Examining the civic administration of ${town}: who exercises formal authority there, and what specific statutes, taxes, or customs bind visitors?`;
      }
      if (persona === "bard") {
        return `Beware the watchful eyes of ${town}! Who sits upon its highest chair—and what quirky law or ruthless gate-tax will land an unwary hero straight in the stocks?!`;
      }
      return `Wait—who's the boss of ${town}, and what weird local rule or gate tax is totally gonna get someone in trouble?!`;
    },
    sparkIdeas: [
      "Ruled by an elected Guildmaster of Lantern-Makers; open flames without a brass safety hood carry a steep fine.",
      "Governed by a retired sea captain council; all weapons heavier than a dagger must be peace-bonded with red cord at the gate.",
      "Officially overseen by a distant Duke's tax collector, though everyone knows the local apothecary guild actually settles disputes."
    ],
    readState: (ctx) => {
      const t = ctx.setting.towns?.[0];
      return {
        isAnswered: Boolean(t && (t.localGovernment || t.laws)),
        nameValue: t?.localGovernment || "",
        answerValue: t?.laws || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const sysData = { ...(existing?.systemData || {}) };
      const towns = Array.isArray(sysData.towns) ? [...sysData.towns] : [];
      if (towns.length === 0) {
        towns.push({
          name: "Starting Town",
          keyNpcs: "",
          notableLocations: "",
          localHistory: "",
          localGovernment: nameVal,
          laws: answerVal,
          socialEconomic: "",
          racesLanguages: "",
          rumors: "",
          townMapUrl: ""
        });
      } else {
        towns[0] = {
          ...towns[0],
          localGovernment: nameVal || towns[0].localGovernment,
          laws: answerVal
        };
      }
      sysData.towns = towns;
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title: sysData.worldName || "Campaign Setting",
          content: `Town Leadership: ${nameVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-town-history",
    round: 2,
    stage: "Round 2 • Settlement Deep Dive",
    session1Order: 3,
    bigPictureOrder: 7,
    chapterId: "campaign-setting",
    sectionId: "towns",
    chapterLabel: "Atlas & Realms › Settlements & Hubs (Local History)",
    hasNameField: false,
    answerLabel: "Defining History & Hidden Past",
    answerPlaceholder: "How was the settlement founded, what disaster or war did it survive, and what lies buried beneath it?",
    getQuestion: (persona, ctx) => {
      const town = ctx.firstTown || "your starting town";
      if (persona === "scholar") {
        return `What documented founding event, conflict, or earlier era in ${town}'s history continues to shape its institutions and physical layout?`;
      }
      if (persona === "bard") {
        return `Every cobblestone in ${town} remembers blood and glory! What sweeping triumph, haunting tragedy, or buried secret sleeps beneath its streets?!`;
      }
      return `I bet ${town} has super cool secret lore! How was it built, or what wild stuff happened there way back in the day?!`;
    },
    sparkIdeas: [
      "Founded by survivors of a shipwrecked treasure fleet who dismantled their galleons to build the town's oldest timber halls.",
      "Built directly over a sealed subterranean vault; every decade, residents hold a festival to reinforce the ward-stones in the cellars.",
      "Once a neutral peace-summit outpost that grew into a bustling town after the treaty failed and neither army marched home."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.setting.towns?.[0]?.localHistory),
      nameValue: "",
      answerValue: ctx.setting.towns?.[0]?.localHistory || ""
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const sysData = { ...(existing?.systemData || {}) };
      const towns = Array.isArray(sysData.towns) ? [...sysData.towns] : [];
      if (towns.length === 0) {
        towns.push({
          name: "Starting Town",
          keyNpcs: "",
          notableLocations: "",
          localHistory: answerVal,
          localGovernment: "",
          laws: "",
          socialEconomic: "",
          racesLanguages: "",
          rumors: "",
          townMapUrl: ""
        });
      } else {
        towns[0] = { ...towns[0], localHistory: answerVal };
      }
      sysData.towns = towns;
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title: sysData.worldName || "Campaign Setting",
          content: `Town History: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-tavern-keeper",
    round: 2,
    stage: "Round 2 • Settlement Deep Dive",
    session1Order: 4,
    bigPictureOrder: 8,
    chapterId: "campaign-setting",
    sectionId: "markets",
    chapterLabel: "Atlas & Realms › Taverns & Bazaars (Proprietor)",
    hasNameField: true,
    nameLabel: "Proprietor / Shopkeeper Name",
    namePlaceholder: "e.g., Mama Sorrel, Gideon Brass, Old Man Rook",
    answerLabel: "Their Side-Hustle, Secret Backroom, or House Rule",
    answerPlaceholder: "What special favor do they trade in, what's hidden behind the counter, or who owes them a debt?",
    getQuestion: (persona, ctx) => {
      const hub = ctx.firstMarket || "your starting tavern or shop";
      if (persona === "scholar") {
        return `Who holds proprietorship over ${hub}, and what discreet services, backroom arrangements, or house policies should be entered into their file?`;
      }
      if (persona === "bard") {
        return `Every legend begins across a polished counter! Who reigns over ${hub}, and what forbidden favor or secret backroom bargain awaits those who know the knock?!`;
      }
      return `Tell me about the person who runs ${hub}! What's their name, and do they have a secret backroom or cool side-hustle?!`;
    },
    sparkIdeas: [
      "A retired monster-hunter with a clockwork arm who trades rare maps in exchange for tall tales from the road.",
      "A cheerful herbalist who keeps a hidden cellar tunnel leading straight to the harbor docks for discreet exits.",
      "An ex-royal archivist who appraises mysterious relics for free—provided they get to copy any ancient runes first."
    ],
    readState: (ctx) => {
      const m = ctx.setting.markets?.[0];
      return {
        isAnswered: Boolean(m && m.traderName),
        nameValue: m?.traderName || "",
        answerValue: ctx.setting.towns?.[0]?.keyNpcs || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const sysData = { ...(existing?.systemData || {}) };
      const markets = Array.isArray(sysData.markets) ? [...sysData.markets] : [];
      if (markets.length === 0) {
        markets.push({
          marketName: "Local Hub",
          traderName: nameVal || "Proprietor",
          townLocation: sysData.towns?.[0]?.name || "",
          itemsAndPrices: answerVal
        });
      } else {
        markets[0] = {
          ...markets[0],
          traderName: nameVal || markets[0].traderName
        };
      }
      sysData.markets = markets;

      if (answerVal) {
        const towns = Array.isArray(sysData.towns) ? [...sysData.towns] : [];
        const noteLine = `${nameVal || markets[0].traderName} (${markets[0].marketName}): ${answerVal}`;
        if (towns.length === 0) {
          towns.push({
            name: "Starting Town",
            keyNpcs: noteLine,
            notableLocations: "",
            localHistory: "",
            localGovernment: "",
            laws: "",
            socialEconomic: "",
            racesLanguages: "",
            rumors: "",
            townMapUrl: ""
          });
        } else {
          const prev = (towns[0].keyNpcs || "").trim();
          towns[0] = {
            ...towns[0],
            keyNpcs: prev && !prev.includes(noteLine) ? `${prev}\n${noteLine}` : noteLine
          };
        }
        sysData.towns = towns;
      }

      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title: sysData.worldName || "Campaign Setting",
          content: `Proprietor: ${nameVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-local-npc-hook",
    round: 2,
    stage: "Round 2 • Character Deep Dive",
    session1Order: 5,
    bigPictureOrder: 9,
    chapterId: "npc",
    sectionId: "minor-npcs",
    chapterLabel: "Cast of Characters › Townsfolk & Contacts (Motivation & Hook)",
    hasNameField: true,
    nameLabel: "What They Want Most (Their Motivation)",
    namePlaceholder: "e.g., Paying off a guild debt, finding their missing sibling, protecting the old shrine",
    answerLabel: "The Favor, Secret, or Side-Quest They Offer",
    answerPlaceholder: "What specific task, clue, or complication do they bring to the party when befriended?",
    getQuestion: (persona, ctx) => {
      const npcName = ctx.firstLocalNpcName || "your local contact";
      if (persona === "scholar") {
        return `Regarding ${npcName}: what core motivation directs their behavior, and what specific task or confidential detail might they share with reliable allies?`;
      }
      if (persona === "bard") {
        return `Ah, even the humblest soul harbors a burning heart! What does ${npcName} crave more than gold—and what daring favor will they beg of our heroes?!`;
      }
      return `Ooh, tell me the secret scoop on ${npcName}!! What do they want more than anything, and what mini-quest will they give the party?!`;
    },
    sparkIdeas: [
      "Motivation: Saving enough coin to buy back their family's ancestral ferryboat. Hook: Knows a smugglers' shortcut through the river marshes.",
      "Motivation: Hiding a runaway apprentice mage from inquisitors. Hook: Offers rare potions if the party retrieves a spellbook from an abandoned tower.",
      "Motivation: Proving that strange lights in the hills aren't ghost stories. Hook: Pays a reward for investigating the old watchtower at midnight."
    ],
    readState: (ctx) => {
      const n = ctx.npc.minorNpcs?.[0];
      return {
        isAnswered: Boolean(n && (n.motivation || n.plotHook)),
        nameValue: n?.motivation || "",
        answerValue: n?.plotHook || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "npc");
      const sysData = {
        mainPlotNpcsNeeded: "",
        townNpcsNeeded: "",
        importantVsMinorNpcs: "",
        keyNpcs: [],
        minorNpcs: [],
        miscNotes: "",
        ...(existing?.systemData || {})
      };
      if (sysData.minorNpcs.length === 0) {
        sysData.minorNpcs.push({
          name: "Local Contact",
          imageUrl: "",
          strength: "",
          dexterity: "",
          constitution: "",
          intelligence: "",
          wisdom: "",
          charisma: "",
          age: "",
          gender: "",
          race: "",
          alignment: "",
          profession: "",
          location: "",
          equipmentItems: "",
          appearance: "",
          languages: "",
          motivation: nameVal,
          plotHook: answerVal,
          personality: ""
        });
      } else {
        sysData.minorNpcs[0] = {
          ...sysData.minorNpcs[0],
          motivation: nameVal || sysData.minorNpcs[0].motivation,
          plotHook: answerVal
        };
      }
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "npc",
          title: "NPCs",
          content: `Local NPC Hook: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-adventure-twist-loot",
    round: 2,
    stage: "Round 2 • Quest Deep Dive",
    session1Order: 6,
    bigPictureOrder: 10,
    chapterId: "plot-adventures",
    sectionId: "adventures",
    chapterLabel: "Premise & Story Arcs › Quests & Encounter Maps (Encounters & Loot)",
    hasNameField: true,
    nameLabel: "Signature Reward / Treasure",
    namePlaceholder: "e.g., A map to the Sunken Vault, 250 gp, or a glowing Moon-Silver Blade",
    answerLabel: "Key Encounters, Obstacles & Mid-Quest Twist",
    answerPlaceholder: "What guards the objective, what unexpected twist complicates the mission, and how can clever players bypass danger?",
    getQuestion: (persona, ctx) => {
      const quest = ctx.firstAdventureTitle ? `"${ctx.firstAdventureTitle}"` : "your first quest";
      if (persona === "scholar") {
        return `To finalize the dossier for ${quest}, please specify the primary obstacles or adversaries encountered and the expected reward upon completion.`;
      }
      if (persona === "bard") {
        return `OH, FOR A GLORIOUS TWIST IN ${quest.toUpperCase()}! What sudden betrayal or ferocious guardian blocks the way—and what gleaming treasure crowns their victory?!`;
      }
      return `Yes!! Let's pack ${quest} with the good stuff—what cool surprise twist or boss happens, and what awesome loot do they win?!`;
    },
    sparkIdeas: [
      "Twist: The 'bandits' guarding the mine are actually trapped miners defending an ancient seal they accidentally cracked open. Reward: A Lantern of Revealing + deed to a share of the mine.",
      "Encounter: A flooded shrine guarded by two animated stone hounds and a rising tide puzzle. Reward: A Vial of Starlight and a ciphered letter naming the main villain.",
      "Twist: A rival adventuring crew arrives at the vault door at the exact same moment—forcing a race or uneasy truce. Reward: A Storm-Glass Compass + 300 gold."
    ],
    readState: (ctx) => {
      const adv = ctx.plot.adventures?.[0];
      return {
        isAnswered: Boolean(adv && (adv.battlesEnemiesXp || adv.loot)),
        nameValue: adv?.loot || "",
        answerValue: adv?.battlesEnemiesXp || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "plot-adventures");
      const sysData = {
        apocalypticEvent: "",
        eventCause: "",
        eventMotivation: "",
        howToStop: "",
        escalationPlotPoints: "",
        centralTensionSynopsis: "",
        adventures: [],
        miscNotes: "",
        ...(existing?.systemData || {})
      };
      if (sysData.adventures.length === 0) {
        sysData.adventures.push({
          title: "First Adventure",
          startLocation: "",
          playerLevel: "Levels 1–3",
          experiencePts: "",
          keyNpcs: "",
          plotHook: "",
          battlesEnemiesXp: answerVal,
          loot: nameVal,
          description: "",
          battleMapUrl: ""
        });
      } else {
        sysData.adventures[0] = {
          ...sysData.adventures[0],
          loot: nameVal || sysData.adventures[0].loot,
          battlesEnemiesXp: answerVal
        };
      }
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "plot-adventures",
          title: "Plot and Adventures",
          content: `Quest Encounters & Loot`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-villain-lieutenants",
    round: 2,
    stage: "Round 2 • Conflict Deep Dive",
    session1Order: 7,
    bigPictureOrder: 2,
    chapterId: "enemies",
    sectionId: "bbg-hierarchy",
    chapterLabel: "Villains & Threats › Masterminds & Forces (Hierarchy)",
    hasNameField: false,
    answerLabel: "Lieutenants, Enforcers & Foot Soldiers",
    answerPlaceholder: "Who carries out the villain's orders in the field before the party ever meets the mastermind face-to-face?",
    getQuestion: (persona, ctx) => {
      const villain = ctx.mainVillain || "your main villain";
      if (persona === "scholar") {
        return `Please outline the command structure beneath ${villain}: which lieutenants, agents, or subordinate units execute their directives in the field?`;
      }
      if (persona === "bard") {
        return `Even a dark sovereign commands a terrifying court! Who are the wicked lieutenants, ruthless captains, and fanatical zealots carrying ${villain}'s banner into battle?!`;
      }
      return `${villain} totally has minions, right?! Who are their coolest lieutenants or mini-bosses that the heroes fight first?!`;
    },
    sparkIdeas: [
      "Three 'Heralds': an iron-masked inquisitor who leads shock troops, a silver-tongued diplomat who bribes mayors, and a beast-tamer hunting relics.",
      "The Obsidian Vanguard — elite mercenaries paid in crystallized magic, led by a disgraced knight who still follows a twisted code of honor.",
      "Local cult cells disguised as charitable dockside soup kitchens, overseen by a mysterious masked alchemist."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.enemies.enemyHierarchy),
      nameValue: "",
      answerValue: ctx.enemies.enemyHierarchy || ""
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "enemies");
      const sysData = {
        mainVillain: "",
        villainMotivation: "",
        enemyHierarchy: answerVal,
        alliedEnemiesList: "",
        enemies: [],
        miscNotes: "",
        ...(existing?.systemData || {}),
        enemyHierarchy: answerVal
      };
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "enemies",
          title: "Enemies",
          content: `Hierarchy: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-crisis-escalation",
    round: 2,
    stage: "Round 2 • Conflict Deep Dive",
    session1Order: 8,
    bigPictureOrder: 3,
    chapterId: "plot-adventures",
    sectionId: "central-tension",
    chapterLabel: "Premise & Story Arcs › The Core Conflict (Escalation)",
    hasNameField: false,
    answerLabel: "3 Escalating Warning Signs / Story Beats",
    answerPlaceholder: "1. Early omen or rumor...\n2. Mid-campaign escalation...\n3. Point of no return if unchecked...",
    getQuestion: (persona, ctx) => {
      const crisis = ctx.apocalypticEvent
        ? `"${ctx.apocalypticEvent.slice(0, 60)}${ctx.apocalypticEvent.length > 60 ? "..." : ""}"`
        : "your central crisis";
      if (persona === "scholar") {
        return `Should ${crisis} remain unchecked, document three sequential escalations or warning signs that indicate the deteriorating state of the realm.`;
      }
      if (persona === "bard") {
        return `HEAR THE TOLLING OF THE BELL! If our heroes linger idle while ${crisis} festers, what THREE catastrophic omens prove the hour is nearly lost?!`;
      }
      return `Oh no, what if the heroes are too slow?! What are 3 bigger and crazier things that happen as ${crisis} gets worse and worse?!`;
    },
    sparkIdeas: [
      "1. Livestock and wild birds flee the borderlands in silence. 2. A major trade bridge collapses as the blight reaches the river. 3. The capital's protective ward-tower flickers out.",
      "1. Forged royal decrees spark border skirmishes. 2. Supply caravans vanish along the King's Road. 3. An entire frontier fortress declares independence overnight.",
      "1. Strange eclipses turn night skies violet. 2. Ancient constructs awaken inside ruined temples. 3. A rift tears open above the valley."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(ctx.plot.escalationPlotPoints),
      nameValue: "",
      answerValue: ctx.plot.escalationPlotPoints || ""
    }),
    saveAnswer: async (entities, _nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "plot-adventures");
      const sysData = {
        apocalypticEvent: "",
        eventCause: "",
        eventMotivation: "",
        howToStop: "",
        escalationPlotPoints: answerVal,
        centralTensionSynopsis: "",
        adventures: [],
        miscNotes: "",
        ...(existing?.systemData || {}),
        escalationPlotPoints: answerVal
      };
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "plot-adventures",
          title: "Plot and Adventures",
          content: `Escalation: ${answerVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-faction-leader-rivals",
    round: 2,
    stage: "Round 2 • Faction Deep Dive",
    session1Order: 9,
    bigPictureOrder: 4,
    chapterId: "faction",
    sectionId: "faction-profiles",
    chapterLabel: "Factions & Rivalries › Faction Dossiers (Leader & Rivals)",
    hasNameField: true,
    nameLabel: "Faction Leader Name & Title",
    namePlaceholder: "e.g., Commander Vaelen, Matriarch Nyx",
    answerLabel: "Sworn Rivals, Enemies & Methods",
    answerPlaceholder: "Which rival guild, noble house, or monster threat opposes them—and how do they strike back?",
    getQuestion: (persona, ctx) => {
      const fac = ctx.firstFaction || "your primary faction";
      if (persona === "scholar") {
        return `Who currently holds leadership of ${fac}, and which rival organizations or adversaries actively oppose their objectives?`;
      }
      if (persona === "bard") {
        return `Every proud banner hides a fierce commander and a bitter foe! Who leads ${fac} to glory—and which rival faction vows to see them crushed to dust?!`;
      }
      return `Ooh, who's the leader of ${fac}, and which other faction do they totally hate?!`;
    },
    sparkIdeas: [
      "Leader: High Warden Kaelen, a scarred veteran who values results over protocol. Enemies: The Gilded Ledger syndicate, who try to buy out their outposts.",
      "Leader: Lady Isolde, an enigmatic astronomer. Enemies: Royal inquisitors who view her order's star-magic as heresy.",
      "Leader: Captain Brick, a jovial goblin airship ace. Enemies: The Iron Armada blockade fleet."
    ],
    readState: (ctx) => {
      const f = ctx.factions.factions?.[0];
      return {
        isAnswered: Boolean(f && (f.leader || f.enemies)),
        nameValue: f?.leader || "",
        answerValue: f?.enemies || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "faction");
      const sysData = {
        opposingFactionsCount: "",
        playersAlliedOrAgainst: "",
        factionsHierarchy: "",
        factionsSummaryList: "",
        mainQuestInteraction: "",
        factions: [],
        miscNotes: "",
        ...(existing?.systemData || {})
      };
      if (sysData.factions.length === 0) {
        sysData.factions.push({
          factionName: "Major Faction",
          imageUrl: "",
          leader: nameVal,
          location: "",
          alignment: "",
          motivationGoal: "",
          enemies: answerVal,
          allies: "",
          characteristics: "",
          description: "",
          keyMembersRoles: ""
        });
      } else {
        sysData.factions[0] = {
          ...sysData.factions[0],
          leader: nameVal || sysData.factions[0].leader,
          enemies: answerVal
        };
      }
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "faction",
          title: "Factions",
          content: `Faction Leader: ${nameVal}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-key-npc-backstory",
    round: 2,
    stage: "Round 2 • Character Deep Dive",
    session1Order: 10,
    bigPictureOrder: 5,
    chapterId: "npc",
    sectionId: "key-npcs",
    chapterLabel: "Cast of Characters › Major Allies & Rivals (Backstory)",
    hasNameField: true,
    nameLabel: "Signature Item, Relic, or Calling Card",
    namePlaceholder: "e.g., A cracked silver astrolabe, a crimson wax signet ring",
    answerLabel: "Their Backstory & Past Turning Point",
    answerPlaceholder: "What event in their past shaped their loyalties, scars, or secret connection to the central conflict?",
    getQuestion: (persona, ctx) => {
      const keyNpc = ctx.firstKeyNpcName || "your major plot NPC";
      if (persona === "scholar") {
        return `What pivotal past event shaped ${keyNpc}'s current allegiances, and what distinctive heirloom or identifying item do they habitually carry?`;
      }
      if (persona === "bard") {
        return `Lift the veil upon ${keyNpc}'s haunting past! What tragic or glorious turning point forged their soul—and what iconic keepsake never leaves their side?!`;
      }
      return `Origin story time!! What huge moment made ${keyNpc} who they are today, and what awesome item do they ALWAYS have on them?!`;
    },
    sparkIdeas: [
      "Item: A scorched brass compass that points toward broken magic. Backstory: Survived the fall of the old capital as a young apprentice and swore never to let history repeat.",
      "Item: A raven-feather cloak clasped with a royal seal. Backstory: Once served as the villain's trusted advisor before uncovering their true endgame.",
      "Item: A pocket ledger written in two colors of ink. Backstory: Built a trade empire from nothing after losing their homeland to the encroaching wilds."
    ],
    readState: (ctx) => {
      const k = ctx.npc.keyNpcs?.[0];
      return {
        isAnswered: Boolean(k && (k.backstory || k.equipmentItems)),
        nameValue: k?.equipmentItems || "",
        answerValue: k?.backstory || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "npc");
      const sysData = {
        mainPlotNpcsNeeded: "",
        townNpcsNeeded: "",
        importantVsMinorNpcs: "",
        keyNpcs: [],
        minorNpcs: [],
        miscNotes: "",
        ...(existing?.systemData || {})
      };
      if (sysData.keyNpcs.length === 0) {
        sysData.keyNpcs.push({
          name: "Key NPC",
          imageUrl: "",
          strength: "",
          dexterity: "",
          constitution: "",
          intelligence: "",
          wisdom: "",
          charisma: "",
          age: "",
          gender: "",
          race: "",
          alignment: "",
          profession: "",
          location: "",
          equipmentItems: nameVal,
          appearance: "",
          languages: "",
          motivation: "",
          plotHook: "",
          personality: "",
          backstory: answerVal
        });
      } else {
        sysData.keyNpcs[0] = {
          ...sysData.keyNpcs[0],
          equipmentItems: nameVal || sysData.keyNpcs[0].equipmentItems,
          backstory: answerVal
        };
      }
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "npc",
          title: "NPCs",
          content: `Key NPC Backstory`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-kingdom-region",
    round: 2,
    stage: "Round 2 • World Deep Dive",
    session1Order: 11,
    bigPictureOrder: 11,
    chapterId: "campaign-setting",
    sectionId: "kingdoms",
    chapterLabel: "Atlas & Realms › Realms & Provinces",
    hasNameField: true,
    nameLabel: "Surrounding Kingdom, Province, or Region Name",
    namePlaceholder: "e.g., The Duchy of Valenwood, The Sun-Scorched Reach",
    answerLabel: "Capital, Primary Industries & Regional Identity",
    answerPlaceholder: "What is this region known for—mining, shipyards, ancient academies, frontier lawlessness?",
    getQuestion: (persona, ctx) => {
      const town = ctx.firstTown || "your starting town";
      if (persona === "scholar") {
        return `Expanding our cartographic scope beyond ${town}: what is the surrounding kingdom or province called, and what defines its primary trade and identity?`;
      }
      if (persona === "bard") {
        return `Cast your gaze far beyond the gates of ${town}! What sweeping kingdom, gilded duchy, or untamed frontier surrounds it—and what songs are sung of its people?!`;
      }
      return `Let's zoom the map way out past ${town}! What's the big kingdom or region around it called, and what is it famous for?!`;
    },
    sparkIdeas: [
      "The Whispering March — a forested borderland province famous for timber, monster-hunting lodges, and stubbornly independent towns.",
      "The Sunken Crown — a prosperous coastal league of merchant city-states linked by lighthouse signal towers and fast galleys.",
      "The Cinder-Steppe — high volcanic plateaus rich in rare star-iron ore, patrolled by nomadic riders and fortress monasteries."
    ],
    readState: (ctx) => {
      const k = ctx.setting.kingdoms?.[0];
      return {
        isAnswered: Boolean(k && (k.name || k.characteristics)),
        nameValue: k?.name || "",
        answerValue: k?.characteristics || ""
      };
    },
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const sysData = { ...(existing?.systemData || {}) };
      const kingdoms = Array.isArray(sysData.kingdoms) ? [...sysData.kingdoms] : [];
      if (kingdoms.length === 0) {
        kingdoms.push({
          name: nameVal || "Home Realm",
          characteristics: answerVal,
          keyNpcs: "",
          settlements: sysData.towns?.[0]?.name || "",
          history: "",
          government: "",
          laws: "",
          socialEconomic: "",
          racesLanguages: "",
          rumors: "",
          kingdomMapUrl: ""
        });
      } else {
        kingdoms[0] = {
          ...kingdoms[0],
          name: nameVal || kingdoms[0].name,
          characteristics: answerVal
        };
      }
      sysData.kingdoms = kingdoms;
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title: sysData.worldName || "Campaign Setting",
          content: `Realm: ${kingdoms[0].name}`,
          systemData: sysData
        });
      }
    }
  },
  {
    id: "deep-world-economy-trade",
    round: 2,
    stage: "Round 2 • World Deep Dive",
    session1Order: 12,
    bigPictureOrder: 12,
    chapterId: "campaign-setting",
    sectionId: "worlds",
    chapterLabel: "Atlas & Realms › Worlds (Economy)",
    hasNameField: true,
    nameLabel: "Currency / Coinage Standard",
    namePlaceholder: "e.g., Royal Crowns & Copper Bits, or Handfuls & Bags of Gold",
    answerLabel: "Prized Resources, Trade Routes & Scarcity",
    answerPlaceholder: "What valuable good, magical fuel, or rare resource do merchants, guilds, and armies fight to control?",
    getQuestion: (persona, ctx) => {
      const worldRef = ctx.worldName ? ` across ${ctx.worldName}` : "";
      if (persona === "scholar") {
        return `For the economic ledger: what currency circulates${worldRef}, and which scarce resources or trade routes represent major strategic interests?`;
      }
      if (persona === "bard") {
        return `What gleams in the merchant's palm${worldRef}, and what priceless, fought-over treasure drives pirates, princes, and armies to risk it all?!`;
      }
      return `One more cool detail: what kind of money do people spend${worldRef}, and what rare treasure or resource is everybody fighting over?!`;
    },
    sparkIdeas: [
      "Currency: Stamped Iron Marks and Silver Suns. Prized Resource: Glowing amber resin harvested from deep-forest leviathan trees.",
      "Currency: Gold Handfuls & Guild Scrip. Prized Resource: Pure sky-salt needed to keep airships and floating docks buoyant.",
      "Currency: Imperial Crowns. Prized Resource: Cold-forged star-metal that can harm planar creatures."
    ],
    readState: (ctx) => ({
      isAnswered: Boolean(
        ctx.primaryWorld.currencyEconomy ||
          ctx.primaryWorld.importsExports ||
          ctx.setting.currencyEconomy ||
          ctx.setting.importsExports
      ),
      nameValue: ctx.primaryWorld.currencyEconomy || ctx.setting.currencyEconomy || "",
      answerValue: ctx.primaryWorld.importsExports || ctx.setting.importsExports || ""
    }),
    saveAnswer: async (entities, nameVal, answerVal) => {
      const existing = entities.find((e) => e.type === "campaign-setting");
      const sysData = applyWorldFieldsToSetting(existing?.systemData, {
        currencyEconomy: nameVal || existing?.systemData?.currencyEconomy || "",
        importsExports: answerVal
      });
      if (existing) {
        await updateEntity(existing.id, { systemData: sysData });
      } else {
        await createEntity({
          type: "campaign-setting",
          title: sysData.worldName || "Campaign Setting",
          content: `Economy: ${nameVal}`,
          systemData: sysData
        });
      }
    }
  }
];

export function getOrderedPrompts(roundFilter = null) {
  const dhMode = isDaggerheart(appState);
  const orderKey = guideSettings.prepPath === "bigpicture" ? "bigPictureOrder" : "session1Order";
  return PROMPT_TEMPLATES.filter((p) => (!p.daggerheartOnly || dhMode) && (!roundFilter || (p.round || 1) === roundFilter)).sort(
    (a, b) => a[orderKey] - b[orderKey]
  );
}

export function getPromptProgress(entities = []) {
  const ctx = extractWorldContext(entities);
  const round1Prompts = getOrderedPrompts(1);
  const round2Prompts = getOrderedPrompts(2);

  const round1Items = round1Prompts.map((p) => ({ prompt: p, ...p.readState(ctx) }));
  const round2Items = round2Prompts.map((p) => ({ prompt: p, ...p.readState(ctx) }));

  const round1Answered = round1Items.filter((i) => i.isAnswered).length;
  const round2Answered = round2Items.filter((i) => i.isAnswered).length;

  const isRound1Complete = round1Items.length > 0 && round1Answered >= round1Items.length;
  const isRound2Complete = round2Items.length > 0 && round2Answered >= round2Items.length;

  const nextR1Idx = round1Items.findIndex((i) => !i.isAnswered);
  const nextR2Idx = round2Items.findIndex((i) => !i.isAnswered);

  const recommendedRound = isRound1Complete && !isRound2Complete ? 2 : 1;
  const recommendedItems = recommendedRound === 2 ? round2Items : round1Items;
  const recommendedNextIdx =
    recommendedRound === 2
      ? nextR2Idx >= 0
        ? nextR2Idx
        : 0
      : nextR1Idx >= 0
      ? nextR1Idx
      : 0;

  return {
    round1Items,
    round2Items,
    round1Answered,
    round1Total: round1Items.length,
    round2Answered,
    round2Total: round2Items.length,
    isRound1Complete,
    isRound2Complete,
    answeredCount: round1Answered + round2Answered,
    totalCount: round1Items.length + round2Items.length,
    recommendedRound,
    items: recommendedItems,
    nextUnansweredIndex: recommendedNextIdx,
    nextPromptItem: recommendedItems[recommendedNextIdx] || recommendedItems[0]
  };
}

// ============================================================================
// 4. WORKSPACE "NEXT PROMPT" BANNER & INTERVIEW MODAL
// ============================================================================

export function renderWorkspacePromptBanner(bannerSlot, state, onJumpToChapter) {
  if (!bannerSlot) return;

  const prefs = getUserSettings();
  if (!prefs.showPromptBanner) {
    bannerSlot.innerHTML = "";
    return;
  }

  const dndMode = isDnd5e(state);
  const dhMode = isDaggerheart(state);
  const persona = GUIDE_PERSONALITIES[guideSettings.personality] || GUIDE_PERSONALITIES.fan;
  const ctx = extractWorldContext(state.entities);
  const progress = getPromptProgress(state.entities);
  const nextItem = progress.nextPromptItem;

  if (!nextItem) {
    bannerSlot.innerHTML = "";
    return;
  }

  const questionPreview = nextItem.prompt.getQuestion(persona.id, ctx, dndMode, dhMode);
  const isRound2Banner = progress.recommendedRound === 2;
  const roundBadgeText = isRound2Banner
    ? `Round 2 Deep Dive • ${progress.round2Answered}/${progress.round2Total}`
    : `Round 1 Foundations • ${progress.round1Answered}/${progress.round1Total}`;

  bannerSlot.innerHTML = `
    <div class="rpg-panel rounded-xl p-3.5 sm:p-4 mb-5">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div class="flex items-center gap-3.5 min-w-0 flex-1">
          <div class="rpg-muse-token w-12 h-12 sm:w-14 sm:h-14 rounded-full shrink-0 overflow-hidden">
            <img src="${persona.tokenImg}" alt="${escapeHtml(persona.name)}"
                 class="w-full h-full object-cover"
                 onerror="this.src='${persona.rpgIcon}'" />
          </div>
          <div class="rpg-muse-bubble min-w-0 flex-1">
            <div class="flex items-center gap-2 flex-wrap mb-1">
              <span class="rpg-slot-long text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full">
                ${escapeHtml(persona.badge)} • ${roundBadgeText}
              </span>
              <span class="text-[11px] text-slate-400 truncate">${escapeHtml(nextItem.prompt.stage)}</span>
            </div>
            <p class="text-xs sm:text-sm text-slate-100 leading-relaxed">
              "${escapeHtml(questionPreview)}"
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0 self-end md:self-center">
          <button type="button" id="banner-answer-prompt-btn"
            class="rpg-btn-primary text-xs px-3.5 py-2 rounded-lg font-semibold flex items-center gap-1.5">
            <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
            <span>${isRound2Banner ? "Answer Deep Dive" : "Answer Prompt"}</span>
          </button>
          <button type="button" id="dismiss-prompt-banner-btn" title="Hide Prompt Banner (Re-enable anytime in User Settings)"
            class="p-1.5 text-slate-400 hover:text-rose-400 rounded transition">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
    </div>
  `;

  bannerSlot.querySelector("#banner-answer-prompt-btn")?.addEventListener("click", () => {
    openPromptInterviewModal(state, progress.nextUnansweredIndex, onJumpToChapter, progress.recommendedRound);
  });

  bannerSlot.querySelector("#dismiss-prompt-banner-btn")?.addEventListener("click", () => {
    updateUserSettings({ showPromptBanner: false });
    bannerSlot.innerHTML = "";
  });
}

export function openPromptInterviewModal(state, startIndex = null, onJumpToChapter = null, forceRound = null) {
  const progress = getPromptProgress(state.entities);
  if (forceRound === 1 || forceRound === 2) {
    activeRound = forceRound;
  } else if (progress.isRound1Complete && !progress.isRound2Complete) {
    activeRound = 2;
  } else {
    activeRound = 1;
  }

  const initialRoundItems = activeRound === 2 ? progress.round2Items : progress.round1Items;
  if (typeof startIndex === "number" && startIndex >= 0 && startIndex < initialRoundItems.length) {
    activePromptIndex = startIndex;
  } else {
    const firstUnanswered = initialRoundItems.findIndex((i) => !i.isAnswered);
    activePromptIndex = firstUnanswered >= 0 ? firstUnanswered : 0;
  }

  activeSparkIndex = -1;

  let modal = document.getElementById("realmforge-prompt-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "realmforge-prompt-modal";
    modal.className = "fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4";
    document.body.appendChild(modal);
  }

  const renderModalContent = (toastMessage = "") => {
    const dndMode = isDnd5e(appState);
    const dhMode = isDaggerheart(appState);
    const freshProgress = getPromptProgress(appState.entities);
    const roundItems = activeRound === 2 ? freshProgress.round2Items : freshProgress.round1Items;
    if (activePromptIndex >= roundItems.length) {
      activePromptIndex = 0;
    }

    const ctx = extractWorldContext(appState.entities);
    const persona = GUIDE_PERSONALITIES[guideSettings.personality] || GUIDE_PERSONALITIES.fan;
    const currentItem = roundItems[activePromptIndex] || roundItems[0];
    const promptObj = currentItem.prompt;
    const questionText = promptObj.getQuestion(persona.id, ctx, dndMode, dhMode);

    const activeSpark =
      activeSparkIndex >= 0 && promptObj.sparkIdeas?.[activeSparkIndex]
        ? promptObj.sparkIdeas[activeSparkIndex]
        : null;

    modal.innerHTML = `
      <div class="rpg-panel-ornate relative rounded-2xl max-w-2xl w-full p-4 sm:p-6 max-h-[88vh] flex flex-col">
        <!-- Floating Hero Portrait (Desktop: hangs half-on/half-off left edge, unclipped by scroll) -->
        <div class="hidden sm:flex flex-col items-center gap-1.5 absolute -left-24 top-28 z-30 pointer-events-none select-none">
          <div class="rpg-muse-token is-modal-hero w-44 h-44 rounded-full overflow-hidden">
            <img src="${persona.tokenImg}" alt="${escapeHtml(persona.name)}"
                 class="w-full h-full object-cover"
                 onerror="this.src='${persona.rpgIcon}'" />
          </div>
          <span class="text-[10px] font-bold uppercase tracking-wider text-amber-200 text-center bg-slate-950/90 border border-amber-400/50 px-2.5 py-0.5 rounded-full shadow-lg">
            ${escapeHtml(persona.badge)}
          </span>
        </div>

        <!-- Pinned Top Modal Header -->
        <div class="shrink-0">
          <div class="flex items-center justify-between gap-3 mb-2">
            <div class="flex items-center gap-3 min-w-0">
              <div class="rpg-slot-big w-11 h-11 sm:w-12 sm:h-12 p-1.5 shrink-0">
                <img src="${persona.rpgIcon}" data-parchment-src="${persona.parchmentIcon}" alt="" class="w-6 h-6 sm:w-7 sm:h-7 object-contain" onerror="this.style.display='none'" />
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <h2 class="font-rpg-display text-base sm:text-lg font-bold text-amber-100 truncate">
                    ${escapeHtml(persona.name)}
                  </h2>
                  <span class="rpg-slot-long text-[10px] font-semibold px-2.5 py-0.5 rounded-full">
                    ${freshProgress.answeredCount} of ${freshProgress.totalCount} Total Explored
                  </span>
                </div>
                <p class="text-[11px] text-slate-400 truncate mt-0.5">
                  Auto-saves to: <strong class="text-amber-200">${escapeHtml(promptObj.chapterLabel)}</strong>
                </p>
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" id="interview-settings-btn" title="Switch Guide Personality in User Settings"
                class="rpg-btn-secondary text-xs px-2.5 py-1.5 rounded-lg flex items-center gap-1">
                <i data-lucide="settings" class="w-3.5 h-3.5"></i>
                <span class="hidden sm:inline">Guide</span>
              </button>
              <button type="button" id="close-prompt-modal-btn" class="rpg-icon-btn w-7 h-7" title="Close">
                <img src="./GUI_Fantasy_RPG_Kit/close-btn.png"
                     data-parchment-src="./Parchwood_UI_Kit/038-round-crimson-close-button-with-cream-X.png"
                     alt="Close" class="w-7 h-7 object-contain" onerror="this.outerHTML='<span class=\\'text-slate-400 hover:text-white\\'>✕</span>'" />
              </button>
            </div>
          </div>

          <!-- Round 1 vs. Round 2 Switcher -->
          <div class="flex items-center gap-2 flex-wrap mt-2.5">
            <button type="button" data-switch-round="1"
              class="switch-prompt-round-btn px-3 py-1 rounded-lg text-xs font-semibold border transition flex items-center gap-1.5 ${
                activeRound === 1
                  ? "bg-amber-500/25 border-amber-400 text-amber-100"
                  : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700"
              }">
              <span>Round 1: Foundations (${freshProgress.round1Answered}/${freshProgress.round1Total})</span>
              ${freshProgress.isRound1Complete ? `<span class="text-emerald-400">✓</span>` : ""}
            </button>

            <button type="button" data-switch-round="2"
              class="switch-prompt-round-btn px-3 py-1 rounded-lg text-xs font-semibold border transition flex items-center gap-1.5 ${
                activeRound === 2
                  ? "bg-amber-500/25 border-amber-400 text-amber-100"
                  : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700"
              }">
              <i data-lucide="sparkles" class="w-3 h-3 text-amber-300"></i>
              <span>Round 2: Deep Dive (${freshProgress.round2Answered}/${freshProgress.round2Total})</span>
              ${
                freshProgress.isRound1Complete && !freshProgress.isRound2Complete
                  ? `<span class="text-[10px] px-1.5 py-0.2 rounded bg-emerald-950/90 text-emerald-300 border border-emerald-700/60">Unlocked</span>`
                  : ""
              }
            </button>
          </div>

          <div class="rpg-divider my-3"></div>
        </div>

        <!-- Inner Scrollable Question & Answer Area -->
        <div class="rpg-modal-body overflow-y-auto flex-1 min-h-0 pr-1 sm:pl-20">
          ${
            toastMessage
              ? `<div class="mb-4 p-3 rounded-xl bg-emerald-950/75 border border-emerald-600/50 text-emerald-200 text-xs flex items-center gap-2">
                  <i data-lucide="sparkles" class="w-4 h-4 shrink-0 text-emerald-400"></i>
                  <span>${escapeHtml(toastMessage)}</span>
                </div>`
              : ""
          }

          <div class="flex items-center justify-between gap-2 mb-3 text-xs">
            <span class="font-semibold text-amber-300">${escapeHtml(promptObj.stage)}</span>
            <div class="flex items-center gap-1.5">
              <span class="text-slate-400">Question ${activePromptIndex + 1} / ${roundItems.length}</span>
              ${
                currentItem.isAnswered
                  ? `<span class="px-2 py-0.5 rounded-full bg-emerald-950/80 text-emerald-300 border border-emerald-700/50 text-[10px] font-semibold">Answered ✓</span>`
                  : `<span class="px-2 py-0.5 rounded-full bg-slate-900 text-slate-300 border border-slate-700 text-[10px]">Unanswered</span>`
              }
            </div>
          </div>

          <div class="flex flex-col sm:flex-row sm:items-start gap-3.5 sm:gap-4 mb-4">
            <!-- Mobile-only inline portrait -->
            <div class="flex sm:hidden items-center gap-2.5 shrink-0">
              <div class="rpg-muse-token is-modal-hero w-20 h-20 rounded-full overflow-hidden">
                <img src="${persona.tokenImg}" alt="${escapeHtml(persona.name)}"
                     class="w-full h-full object-cover"
                     onerror="this.src='${persona.rpgIcon}'" />
              </div>
              <span class="text-[10px] font-bold uppercase tracking-wider text-amber-200 leading-tight">
                ${escapeHtml(persona.badge)}
              </span>
            </div>
            <div class="rpg-muse-bubble is-modal flex-1 min-w-0">
              <p class="text-sm sm:text-base text-amber-50 font-medium leading-relaxed">
                "${escapeHtml(questionText)}"
              </p>
            </div>
          </div>

          <div class="space-y-3.5">
            ${
              promptObj.hasNameField
                ? `
                  <div>
                    <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
                      ${escapeHtml(promptObj.nameLabel || "Name / Title")}
                    </label>
                    <input type="text" id="prompt-name-input" value="${escapeHtml(currentItem.nameValue || "")}"
                      placeholder="${escapeHtml(promptObj.namePlaceholder || "")}"
                      class="w-full px-3.5 py-2 rounded-lg text-sm font-semibold focus:outline-none" />
                  </div>
                `
                : ""
            }

            <div>
              <div class="flex items-center justify-between gap-2 mb-1">
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                  ${escapeHtml(promptObj.answerLabel || "Your Answer")}
                </label>
                <button type="button" id="spark-idea-btn"
                  class="rpg-btn-secondary text-[11px] px-2.5 py-1 rounded-lg flex items-center gap-1">
                  <i data-lucide="sparkles" class="w-3 h-3"></i>
                  <span>Spark an Idea</span>
                </button>
              </div>
              <textarea id="prompt-answer-input" rows="4"
                placeholder="${escapeHtml(promptObj.answerPlaceholder || "")}"
                class="w-full px-3.5 py-2.5 rounded-lg text-sm leading-relaxed focus:outline-none">${escapeHtml(currentItem.answerValue || "")}</textarea>
            </div>

            ${
              activeSpark
                ? `
                  <div class="p-3 rounded-xl bg-indigo-950/70 border border-indigo-500/40 text-xs text-indigo-100 flex items-start justify-between gap-3">
                    <div class="space-y-1">
                      <div class="font-bold text-amber-300 flex items-center gap-1">
                        <i data-lucide="lightbulb" class="w-3.5 h-3.5"></i> Idea Spark #${activeSparkIndex + 1}:
                      </div>
                      <p class="leading-relaxed">${escapeHtml(activeSpark)}</p>
                    </div>
                    <button type="button" id="use-spark-btn"
                      class="rpg-btn-secondary text-[11px] px-2.5 py-1 rounded shrink-0">
                      Use This
                    </button>
                  </div>
                `
                : ""
            }
          </div>
        </div>

        <!-- Pinned Bottom Action Controls -->
        <div class="shrink-0">
          <div class="rpg-divider my-3"></div>
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div class="flex items-center gap-2 flex-wrap">
              <button type="button" id="prev-prompt-btn" class="rpg-btn-secondary text-xs px-3 py-2 rounded-lg">
                ← Prev
              </button>
              <button type="button" id="skip-prompt-btn" class="rpg-btn-secondary text-xs px-3 py-2 rounded-lg">
                Ask Something Else →
              </button>
              ${
                typeof onJumpToChapter === "function"
                  ? `
                    <button type="button" id="jump-to-chapter-btn" title="Open Full Chapter Sheet"
                      class="text-xs text-amber-300 hover:underline px-2 py-1.5">
                      Open Sheet ↗
                    </button>
                  `
                  : ""
              }
            </div>

            <button type="button" id="save-next-prompt-btn"
              class="rpg-btn-primary text-xs px-4 py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5">
              <i data-lucide="save" class="w-4 h-4"></i>
              <span>Save &amp; Next Question →</span>
            </button>
          </div>
        </div>
      </div>
    `;

    modal.classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
    applyThemeToImages(modal);

    modal.querySelector("#close-prompt-modal-btn")?.addEventListener("click", () => {
      modal.classList.add("hidden");
    });

    modal.querySelector("#interview-settings-btn")?.addEventListener("click", () => {
      openUserSettingsModal("muse", () => renderModalContent());
    });

    modal.querySelectorAll(".switch-prompt-round-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextR = Number(btn.getAttribute("data-switch-round")) === 2 ? 2 : 1;
        if (nextR === activeRound) return;
        activeRound = nextR;
        activeSparkIndex = -1;
        const targetList = activeRound === 2 ? freshProgress.round2Items : freshProgress.round1Items;
        const nextUnans = targetList.findIndex((i) => !i.isAnswered);
        activePromptIndex = nextUnans >= 0 ? nextUnans : 0;
        renderModalContent();
      });
    });

    modal.querySelector("#spark-idea-btn")?.addEventListener("click", () => {
      const ideas = promptObj.sparkIdeas || [];
      if (ideas.length === 0) return;
      activeSparkIndex = (activeSparkIndex + 1) % ideas.length;
      renderModalContent();
    });

    modal.querySelector("#use-spark-btn")?.addEventListener("click", () => {
      const box = modal.querySelector("#prompt-answer-input");
      if (box && activeSpark) {
        box.value = activeSpark;
      }
    });

    modal.querySelector("#prev-prompt-btn")?.addEventListener("click", () => {
      activeSparkIndex = -1;
      activePromptIndex = (activePromptIndex - 1 + roundItems.length) % roundItems.length;
      renderModalContent();
    });

    modal.querySelector("#skip-prompt-btn")?.addEventListener("click", () => {
      activeSparkIndex = -1;
      activePromptIndex = (activePromptIndex + 1) % roundItems.length;
      renderModalContent();
    });

    modal.querySelector("#jump-to-chapter-btn")?.addEventListener("click", () => {
      modal.classList.add("hidden");
      if (typeof onJumpToChapter === "function") {
        onJumpToChapter(promptObj.chapterId, promptObj.sectionId);
      }
    });

    modal.querySelector("#save-next-prompt-btn")?.addEventListener("click", async () => {
      const saveBtn = modal.querySelector("#save-next-prompt-btn");
      const nameVal = modal.querySelector("#prompt-name-input")?.value.trim() || "";
      const answerVal = modal.querySelector("#prompt-answer-input")?.value.trim() || "";

      if (!nameVal && !answerVal) {
        activeSparkIndex = -1;
        activePromptIndex = (activePromptIndex + 1) % roundItems.length;
        renderModalContent();
        return;
      }

      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving to Tome...";
      }

      try {
        const wasRound1CompleteBefore = freshProgress.isRound1Complete;
        await promptObj.saveAnswer(appState.entities, nameVal, answerVal);
        activeSparkIndex = -1;

        const updatedProgress = getPromptProgress(appState.entities);

        if (activeRound === 1 && !wasRound1CompleteBefore && updatedProgress.isRound1Complete) {
          activeRound = 2;
          const nextR2 = updatedProgress.round2Items.findIndex((i) => !i.isAnswered);
          activePromptIndex = nextR2 >= 0 ? nextR2 : 0;
          const unlockMsg =
            guideSettings.personality === "scholar"
              ? "Round 1 Foundations are thoroughly indexed. Unlocking Round 2: Deep Dive & Particulars to complete your archive."
              : guideSettings.personality === "bard"
              ? "BRAVO! A standing ovation for Round 1! Now throw back the curtain on Round 2—where the legends grow richer and the plot thickens!"
              : "WOOHOO!! You crushed Round 1!! Now I've got a whole bunch of even cooler follow-up questions about all the awesome stuff you just made!";
          renderModalContent(unlockMsg);
          return;
        }

        const currentRoundList =
          activeRound === 2 ? updatedProgress.round2Items : updatedProgress.round1Items;
        const nextIdx = currentRoundList.findIndex(
          (item, idx) => idx > activePromptIndex && !item.isAnswered
        );
        const firstUnansInRound = currentRoundList.findIndex((item) => !item.isAnswered);

        if (nextIdx >= 0) {
          activePromptIndex = nextIdx;
        } else if (firstUnansInRound >= 0) {
          activePromptIndex = firstUnansInRound;
        } else {
          activePromptIndex = (activePromptIndex + 1) % currentRoundList.length;
        }

        renderModalContent(persona.savedToast);
      } catch (err) {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = "Save & Next Question →";
        }
      }
    });
  };

  renderModalContent();
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
