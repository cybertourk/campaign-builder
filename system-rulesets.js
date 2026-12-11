// system-rulesets.js
// Central ruleset registry and mechanics helper module for RealmForge.
// Supports System-Agnostic, D&D 5e, Pathfinder 1st Edition (PF1e), and Daggerheart:
// ability modifier math, skill/save bonus calculation, encounter XP/CR difficulty
// thresholds, condition lists, item rarities/slots, spell metadata, and travel rules.

export const RULESET_DEFINITIONS = {
  generic: {
    id: "generic",
    label: "System-Agnostic",
    shortLabel: "Universal Core",
    available: true,
    description: "Flexible universal campaign planner suitable for any tabletop RPG."
  },
  dnd5e: {
    id: "dnd5e",
    label: "D&D 5e",
    shortLabel: "5th Edition",
    available: true,
    description:
      "Auto-calculated modifiers & skills, Spell Slots (1–9), Attunement, 5e Monster Statblocks, Condition pills, Party/Monster combat importer, Encounter XP meter, and 5e Travel Pace."
  },
  pf1e: {
    id: "pf1e",
    label: "Pathfinder 1e",
    shortLabel: "PF1e d20",
    available: true,
    description:
      "Full Pathfinder 1st Edition support: Normal/Touch/Flat-Footed AC, BAB, CMB/CMD, Fort/Ref/Will saves, Skill Ranks + Class Skill +3 bonuses, Body Slots, Levels 0–9 Spells, PF1e Monster Statblocks & APL/CR Encounter Math."
  },
  daggerheart: {
    id: "daggerheart",
    label: "Daggerheart",
    shortLabel: "Duality Dice",
    available: true,
    description:
      "Campaign Frames, 6 Character Traits, Hope/Fear/Stress/Armor Slots, Damage Thresholds, Experiences, Domain Cards, Adversary Tier/Role statblocks, Battle Points calculator & Spotlight tracker."
  },
  vtm5e: {
    id: "vtm5e",
    label: "Vampire 5e",
    shortLabel: "Coming Soon",
    available: false,
    description: "Hunger dice, Disciplines, Coterie tenets, Predator types, and Relationship maps."
  }
};

export function isDnd5e(stateOrSystem) {
  if (!stateOrSystem) return false;
  const sys = stateOrSystem.activeSystem ? stateOrSystem.activeSystem : stateOrSystem;
  return sys?.templateType === "dnd5e";
}

export function isPf1e(stateOrSystem) {
  if (!stateOrSystem) return false;
  const sys = stateOrSystem.activeSystem ? stateOrSystem.activeSystem : stateOrSystem;
  return sys?.templateType === "pf1e";
}

export function isDaggerheart(stateOrSystem) {
  if (!stateOrSystem) return false;
  const sys = stateOrSystem.activeSystem ? stateOrSystem.activeSystem : stateOrSystem;
  return sys?.templateType === "daggerheart";
}

export function getRulesetLabel(templateType) {
  return RULESET_DEFINITIONS[templateType]?.label || "System-Agnostic";
}

// ============================================================================
// 1. D20 ABILITY SCORE, BONUS & LEVEL MATH (D&D 5E & PATHFINDER 1E)
// ============================================================================

/**
 * Parses an ability score string such as "16" or "16 (+3)" and returns
 * { score: 16, mod: 3, modStr: "+3" }. Returns null if no leading integer is found.
 */
export function parseAbilityScore(raw) {
  if (raw === null || raw === undefined) return null;
  const match = String(raw).trim().match(/^(-?\d+)/);
  if (!match) return null;
  const score = parseInt(match[1], 10);
  if (isNaN(score)) return null;
  const mod = Math.floor((score - 10) / 2);
  return {
    score,
    mod,
    modStr: formatSigned(mod)
  };
}

/**
 * Parses a signed bonus string like "+3", "3", or "-1" into an integer (default 0).
 */
export function parseBonus(raw) {
  if (raw === null || raw === undefined) return 0;
  const match = String(raw).trim().match(/([+-]?\d+)/);
  if (!match) return 0;
  const num = parseInt(match[1], 10);
  return isNaN(num) ? 0 : num;
}

export function formatSigned(num) {
  const n = Number(num) || 0;
  return n >= 0 ? `+${n}` : `${n}`;
}

/**
 * Extracts total character level from strings like "Fighter 5" or "Wizard 3 / Cleric 2".
 */
export function parseLevelFromClass(classAndLevel) {
  if (!classAndLevel) return 0;
  const matches = String(classAndLevel).match(/\d+/g);
  if (!matches) return 0;
  return matches.reduce((sum, m) => sum + parseInt(m, 10), 0);
}

// ============================================================================
// 2. D&D 5E CONSTANTS (CONDITIONS, RARITIES, SCHOOLS, SIZES)
// ============================================================================

export const DND5E_CONDITIONS = [
  "Concentrating",
  "Blinded",
  "Charmed",
  "Deafened",
  "Frightened",
  "Grappled",
  "Incapacitated",
  "Invisible",
  "Paralyzed",
  "Petrified",
  "Poisoned",
  "Prone",
  "Restrained",
  "Stunned",
  "Unconscious"
];

export const DND5E_RARITIES = [
  "Common",
  "Uncommon",
  "Rare",
  "Very Rare",
  "Legendary",
  "Artifact"
];

export const DND5E_SPELL_SCHOOLS = [
  "Abjuration",
  "Conjuration",
  "Divination",
  "Enchantment",
  "Evocation",
  "Illusion",
  "Necromancy",
  "Transmutation"
];

export const DND5E_SPELL_LEVELS = [
  "Cantrip",
  "1st Level",
  "2nd Level",
  "3rd Level",
  "4th Level",
  "5th Level",
  "6th Level",
  "7th Level",
  "8th Level",
  "9th Level"
];

export const DND5E_CREATURE_SIZES = [
  "Tiny",
  "Small",
  "Medium",
  "Large",
  "Huge",
  "Gargantuan"
];

// ============================================================================
// 3. D&D 5E ENCOUNTER XP & DIFFICULTY CALCULATOR
// ============================================================================

export const DND5E_CR_TO_XP = {
  "0": 10,
  "1/8": 25,
  "1/4": 50,
  "1/2": 100,
  "1": 200,
  "2": 450,
  "3": 700,
  "4": 1100,
  "5": 1800,
  "6": 2300,
  "7": 2900,
  "8": 3900,
  "9": 5000,
  "10": 5900,
  "11": 7200,
  "12": 8400,
  "13": 10000,
  "14": 11500,
  "15": 13000,
  "16": 15000,
  "17": 18000,
  "18": 20000,
  "19": 22000,
  "20": 25000,
  "21": 33000,
  "22": 41000,
  "23": 50000,
  "24": 62000,
  "25": 75000,
  "26": 90000,
  "27": 105000,
  "28": 120000,
  "29": 135000,
  "30": 155000
};

const LEVEL_XP_THRESHOLDS = {
  1: [25, 50, 75, 100],
  2: [50, 100, 150, 200],
  3: [75, 150, 225, 400],
  4: [125, 250, 375, 500],
  5: [250, 500, 750, 1100],
  6: [300, 600, 900, 1400],
  7: [350, 750, 1100, 1700],
  8: [450, 900, 1400, 2100],
  9: [550, 1100, 1600, 2400],
  10: [600, 1200, 1900, 2800],
  11: [800, 1600, 2400, 3600],
  12: [1000, 2000, 3000, 4500],
  13: [1100, 2200, 3400, 5100],
  14: [1250, 2500, 3800, 5700],
  15: [1400, 2800, 4300, 6400],
  16: [1600, 3200, 4800, 7200],
  17: [2000, 3900, 5900, 8800],
  18: [2100, 4200, 6300, 9500],
  19: [2400, 4900, 7300, 10900],
  20: [2800, 5700, 8500, 12700]
};

export function parseEnemyXp(challengeOrXp) {
  if (!challengeOrXp) return 0;
  const str = String(challengeOrXp).trim();

  const xpMatch = str.match(/([\d,]+)\s*xp/i);
  if (xpMatch) {
    const val = parseInt(xpMatch[1].replace(/,/g, ""), 10);
    return isNaN(val) ? 0 : val;
  }

  const crMatch = str.match(/cr\s*(1\/8|1\/4|1\/2|\d+)/i);
  if (crMatch && DND5E_CR_TO_XP[crMatch[1]] !== undefined) {
    return DND5E_CR_TO_XP[crMatch[1]];
  }

  const plainNum = parseInt(str.replace(/,/g, ""), 10);
  if (!isNaN(plainNum)) {
    if (plainNum >= 10 && plainNum !== 10 && plainNum > 30) return plainNum;
    if (DND5E_CR_TO_XP[String(plainNum)] !== undefined) {
      return DND5E_CR_TO_XP[String(plainNum)];
    }
    return plainNum;
  }

  return 0;
}

export function calculate5eEncounterDifficulty(partyLevels = [], enemyXpValues = []) {
  const validEnemies = enemyXpValues.filter((x) => Number(x) > 0);
  const count = validEnemies.length;
  const rawXp = validEnemies.reduce((sum, x) => sum + Number(x), 0);

  let multiplier = 1;
  if (count === 2) multiplier = 1.5;
  else if (count >= 3 && count <= 6) multiplier = 2;
  else if (count >= 7 && count <= 10) multiplier = 2.5;
  else if (count >= 11 && count <= 14) multiplier = 3;
  else if (count >= 15) multiplier = 4;

  const adjustedXp = Math.round(rawXp * multiplier);

  const validLevels = partyLevels
    .map((l) => Math.max(1, Math.min(20, Number(l) || 0)))
    .filter((l) => l >= 1);

  const thresholds = { easy: 0, medium: 0, hard: 0, deadly: 0 };
  validLevels.forEach((lvl) => {
    const row = LEVEL_XP_THRESHOLDS[lvl] || LEVEL_XP_THRESHOLDS[1];
    thresholds.easy += row[0];
    thresholds.medium += row[1];
    thresholds.hard += row[2];
    thresholds.deadly += row[3];
  });

  let difficulty = "No Enemies";
  if (count > 0 && validLevels.length === 0) {
    difficulty = "Set Party Levels";
  } else if (count > 0) {
    if (adjustedXp >= thresholds.deadly) difficulty = "Deadly";
    else if (adjustedXp >= thresholds.hard) difficulty = "Hard";
    else if (adjustedXp >= thresholds.medium) difficulty = "Medium";
    else if (adjustedXp >= thresholds.easy) difficulty = "Easy";
    else difficulty = "Trivial";
  }

  return {
    rawXp,
    adjustedXp,
    multiplier,
    difficulty,
    thresholds,
    partySize: validLevels.length
  };
}

// ============================================================================
// 4. D&D 5E OVERLAND TRAVEL PACE & EXHAUSTION TABLES
// ============================================================================

export const DND5E_TRAVEL_PACE = [
  {
    pace: "Fast",
    minute: "400 feet",
    hour: "4 miles",
    day: "30 miles",
    effect: "-5 penalty to passive Wisdom (Perception) scores; cannot use Stealth."
  },
  {
    pace: "Normal",
    minute: "300 feet",
    hour: "3 miles",
    day: "24 miles",
    effect: "Standard travel pace; no penalty to passive Perception."
  },
  {
    pace: "Slow",
    minute: "200 feet",
    hour: "2 miles",
    day: "18 miles",
    effect: "Able to use Stealth while traveling."
  }
];

export const DND5E_EXHAUSTION_LEVELS = [
  { level: 1, effect: "Disadvantage on ability checks" },
  { level: 2, effect: "Speed halved" },
  { level: 3, effect: "Disadvantage on attack rolls and saving throws" },
  { level: 4, effect: "Hit point maximum halved" },
  { level: 5, effect: "Speed reduced to 0" },
  { level: 6, effect: "Death" }
];

// ============================================================================
// 5. PATHFINDER 1ST EDITION (PF1E) CONSTANTS, SKILLS, SLOTS & CR/APL MATH
// ============================================================================

export const PF1E_CREATURE_SIZES = [
  "Fine",
  "Diminutive",
  "Tiny",
  "Small",
  "Medium",
  "Large",
  "Huge",
  "Gargantuan",
  "Colossal"
];

export const PF1E_SIZE_MODIFIERS = {
  Fine: { acAtk: 8, cmbCmd: -8, stealth: 16 },
  Diminutive: { acAtk: 4, cmbCmd: -4, stealth: 12 },
  Tiny: { acAtk: 2, cmbCmd: -2, stealth: 8 },
  Small: { acAtk: 1, cmbCmd: -1, stealth: 4 },
  Medium: { acAtk: 0, cmbCmd: 0, stealth: 0 },
  Large: { acAtk: -1, cmbCmd: 1, stealth: -4 },
  Huge: { acAtk: -2, cmbCmd: 2, stealth: -8 },
  Gargantuan: { acAtk: -4, cmbCmd: 4, stealth: -12 },
  Colossal: { acAtk: -8, cmbCmd: 8, stealth: -16 }
};

export const PF1E_SKILLS = [
  { key: "acrobatics", label: "Acrobatics", stat: "DEX", statKey: "dexterity", trainedOnly: false, acp: true },
  { key: "appraise", label: "Appraise", stat: "INT", statKey: "intelligence", trainedOnly: false, acp: false },
  { key: "bluff", label: "Bluff", stat: "CHA", statKey: "charisma", trainedOnly: false, acp: false },
  { key: "climb", label: "Climb", stat: "STR", statKey: "strength", trainedOnly: false, acp: true },
  { key: "craft", label: "Craft", stat: "INT", statKey: "intelligence", trainedOnly: false, acp: false },
  { key: "diplomacy", label: "Diplomacy", stat: "CHA", statKey: "charisma", trainedOnly: false, acp: false },
  { key: "disableDevice", label: "Disable Device", stat: "DEX", statKey: "dexterity", trainedOnly: true, acp: true },
  { key: "disguise", label: "Disguise", stat: "CHA", statKey: "charisma", trainedOnly: false, acp: false },
  { key: "escapeArtist", label: "Escape Artist", stat: "DEX", statKey: "dexterity", trainedOnly: false, acp: true },
  { key: "fly", label: "Fly", stat: "DEX", statKey: "dexterity", trainedOnly: false, acp: true },
  { key: "handleAnimal", label: "Handle Animal", stat: "CHA", statKey: "charisma", trainedOnly: true, acp: false },
  { key: "heal", label: "Heal", stat: "WIS", statKey: "wisdom", trainedOnly: false, acp: false },
  { key: "intimidate", label: "Intimidate", stat: "CHA", statKey: "charisma", trainedOnly: false, acp: false },
  { key: "knowledgeArcana", label: "Knowledge (Arcana)", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "knowledgeDungeoneering", label: "Knowledge (Dungeoneering)", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "knowledgeEngineering", label: "Knowledge (Engineering)", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "knowledgeGeography", label: "Knowledge (Geography)", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "knowledgeHistory", label: "Knowledge (History)", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "knowledgeLocal", label: "Knowledge (Local)", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "knowledgeNature", label: "Knowledge (Nature)", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "knowledgeNobility", label: "Knowledge (Nobility)", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "knowledgePlanes", label: "Knowledge (Planes)", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "knowledgeReligion", label: "Knowledge (Religion)", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "linguistics", label: "Linguistics", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "perception", label: "Perception", stat: "WIS", statKey: "wisdom", trainedOnly: false, acp: false },
  { key: "perform", label: "Perform", stat: "CHA", statKey: "charisma", trainedOnly: false, acp: false },
  { key: "profession", label: "Profession", stat: "WIS", statKey: "wisdom", trainedOnly: true, acp: false },
  { key: "ride", label: "Ride", stat: "DEX", statKey: "dexterity", trainedOnly: false, acp: true },
  { key: "senseMotive", label: "Sense Motive", stat: "WIS", statKey: "wisdom", trainedOnly: false, acp: false },
  { key: "sleightOfHand", label: "Sleight of Hand", stat: "DEX", statKey: "dexterity", trainedOnly: true, acp: true },
  { key: "spellcraft", label: "Spellcraft", stat: "INT", statKey: "intelligence", trainedOnly: true, acp: false },
  { key: "stealth", label: "Stealth", stat: "DEX", statKey: "dexterity", trainedOnly: false, acp: true },
  { key: "survival", label: "Survival", stat: "WIS", statKey: "wisdom", trainedOnly: false, acp: false },
  { key: "swim", label: "Swim", stat: "STR", statKey: "strength", trainedOnly: false, acp: true },
  { key: "useMagicDevice", label: "Use Magic Device", stat: "CHA", statKey: "charisma", trainedOnly: true, acp: false }
];

export const PF1E_BODY_SLOTS = [
  "Head",
  "Headband",
  "Eyes",
  "Shoulders",
  "Neck",
  "Chest",
  "Body",
  "Armor",
  "Belt",
  "Wrists",
  "Hands",
  "Ring (Left)",
  "Ring (Right)",
  "Feet",
  "Slotless / Wondrous"
];

export const PF1E_SPELL_LEVELS = [
  "0-Level (Cantrip/Orison)",
  "1st Level",
  "2nd Level",
  "3rd Level",
  "4th Level",
  "5th Level",
  "6th Level",
  "7th Level",
  "8th Level",
  "9th Level"
];

export const PF1E_CONDITIONS = [
  "Bleed",
  "Blinded",
  "Confused",
  "Cowering",
  "Dazed",
  "Dazzled",
  "Deafened",
  "Entangled",
  "Exhausted",
  "Fascinated",
  "Fatigued",
  "Flat-Footed",
  "Frightened",
  "Grappled",
  "Helpless",
  "Incorporeal",
  "Invisible",
  "Nauseated",
  "Panicked",
  "Paralyzed",
  "Petrified",
  "Pinned",
  "Prone",
  "Shaken",
  "Sickened",
  "Staggered",
  "Stunned",
  "Unconscious"
];

export const PF1E_CR_TO_XP = {
  "1/8": 50,
  "1/6": 65,
  "1/4": 100,
  "1/3": 135,
  "1/2": 200,
  "1": 400,
  "2": 600,
  "3": 800,
  "4": 1200,
  "5": 1600,
  "6": 2400,
  "7": 3200,
  "8": 4800,
  "9": 6400,
  "10": 9600,
  "11": 12800,
  "12": 19200,
  "13": 25600,
  "14": 38400,
  "15": 51200,
  "16": 76800,
  "17": 102400,
  "18": 153600,
  "19": 204800,
  "20": 307200,
  "21": 409600,
  "22": 614400,
  "23": 819200,
  "24": 1228800,
  "25": 1638400
};

const PF1E_XP_TO_CR_TABLE = [
  { cr: "1/8", xp: 50 },
  { cr: "1/6", xp: 65 },
  { cr: "1/4", xp: 100 },
  { cr: "1/3", xp: 135 },
  { cr: "1/2", xp: 200 },
  { cr: "1", xp: 400 },
  { cr: "2", xp: 600 },
  { cr: "3", xp: 800 },
  { cr: "4", xp: 1200 },
  { cr: "5", xp: 1600 },
  { cr: "6", xp: 2400 },
  { cr: "7", xp: 3200 },
  { cr: "8", xp: 4800 },
  { cr: "9", xp: 6400 },
  { cr: "10", xp: 9600 },
  { cr: "11", xp: 12800 },
  { cr: "12", xp: 19200 },
  { cr: "13", xp: 25600 },
  { cr: "14", xp: 38400 },
  { cr: "15", xp: 51200 },
  { cr: "16", xp: 76800 },
  { cr: "17", xp: 102400 },
  { cr: "18", xp: 153600 },
  { cr: "19", xp: 204800 },
  { cr: "20", xp: 307200 }
];

/**
 * Extracts XP from a Pathfinder 1e CR string like "CR 4 (1,200 XP)", "CR 1/2", or "1600".
 */
export function parsePf1eCrXp(challengeOrXp) {
  if (!challengeOrXp) return 0;
  const str = String(challengeOrXp).trim();

  const xpMatch = str.match(/([\d,]+)\s*xp/i);
  if (xpMatch) {
    const val = parseInt(xpMatch[1].replace(/,/g, ""), 10);
    return isNaN(val) ? 0 : val;
  }

  const crMatch = str.match(/cr\s*(1\/8|1\/6|1\/4|1\/3|1\/2|\d+)/i);
  if (crMatch && PF1E_CR_TO_XP[crMatch[1]] !== undefined) {
    return PF1E_CR_TO_XP[crMatch[1]];
  }

  if (PF1E_CR_TO_XP[str] !== undefined) {
    return PF1E_CR_TO_XP[str];
  }

  const plainNum = parseInt(str.replace(/,/g, ""), 10);
  if (!isNaN(plainNum)) {
    if (plainNum > 25) return plainNum;
    if (PF1E_CR_TO_XP[String(plainNum)] !== undefined) {
      return PF1E_CR_TO_XP[String(plainNum)];
    }
    return plainNum;
  }

  return 0;
}

/**
 * Computes Pathfinder 1e Average Party Level (APL), Total XP, Effective Encounter CR,
 * and Difficulty Rating (Easy, Average, Challenging, Hard, Epic).
 */
export function calculatePf1eEncounterDifficulty(partyLevels = [], enemyXpValues = []) {
  const validEnemies = enemyXpValues.filter((x) => Number(x) > 0);
  const totalXp = validEnemies.reduce((sum, x) => sum + Number(x), 0);

  const validLevels = partyLevels
    .map((l) => Math.max(1, Math.min(20, Number(l) || 0)))
    .filter((l) => l >= 1);

  let apl = 0;
  if (validLevels.length > 0) {
    const avg = validLevels.reduce((s, l) => s + l, 0) / validLevels.length;
    apl = Math.round(avg);
    if (validLevels.length <= 3) apl = Math.max(1, apl - 1);
    else if (validLevels.length >= 6) apl = apl + 1;
  }

  let effectiveCr = "—";
  let effectiveCrNum = 0;
  if (totalXp > 0) {
    let best = PF1E_XP_TO_CR_TABLE[0];
    for (const row of PF1E_XP_TO_CR_TABLE) {
      if (totalXp >= row.xp) {
        best = row;
      }
    }
    effectiveCr = best.cr;
    effectiveCrNum = best.cr.includes("/") ? 0.5 : parseInt(best.cr, 10) || 1;
  }

  let difficulty = "No Enemies";
  if (validEnemies.length > 0 && validLevels.length === 0) {
    difficulty = "Set Party Levels";
  } else if (validEnemies.length > 0) {
    const diffDelta = effectiveCrNum - apl;
    if (diffDelta <= -1) difficulty = "Easy";
    else if (diffDelta === 0) difficulty = "Average";
    else if (diffDelta === 1) difficulty = "Challenging";
    else if (diffDelta === 2) difficulty = "Hard";
    else difficulty = "Epic";
  }

  return {
    apl,
    totalXp,
    effectiveCr,
    difficulty,
    partySize: validLevels.length
  };
}

export const PF1E_OVERLAND_MOVEMENT = [
  { speed: "15 ft.", walkHour: "1-1/2 miles", walkDay: "12 miles", hustleHour: "3 miles" },
  { speed: "20 ft.", walkHour: "2 miles", walkDay: "16 miles", hustleHour: "4 miles" },
  { speed: "30 ft.", walkHour: "3 miles", walkDay: "24 miles", hustleHour: "6 miles" },
  { speed: "40 ft.", walkHour: "4 miles", walkDay: "32 miles", hustleHour: "8 miles" },
  { speed: "50 ft.", walkHour: "5 miles", walkDay: "40 miles", hustleHour: "10 miles" },
  { speed: "60 ft.", walkHour: "6 miles", walkDay: "48 miles", hustleHour: "12 miles" }
];

export const PF1E_TERRAIN_MODIFIERS = [
  { terrain: "Desert, sandy", highway: "×1", roadTrail: "×1/2", trackless: "×1/2" },
  { terrain: "Forest", highway: "×1", roadTrail: "×1", trackless: "×1/2" },
  { terrain: "Hills", highway: "×1", roadTrail: "×3/4", trackless: "×1/2" },
  { terrain: "Jungle", highway: "×1", roadTrail: "×3/4", trackless: "×1/4" },
  { terrain: "Moor", highway: "×1", roadTrail: "×1", trackless: "×3/4" },
  { terrain: "Mountains", highway: "×3/4", roadTrail: "×3/4", trackless: "×1/2" },
  { terrain: "Plains", highway: "×1", roadTrail: "×1", trackless: "×3/4" },
  { terrain: "Swamp", highway: "×1", roadTrail: "×3/4", trackless: "×1/2" },
  { terrain: "Tundra, frozen", highway: "×1", roadTrail: "×3/4", trackless: "×3/4" }
];

// ============================================================================
// 6. DAGGERHEART CONSTANTS, TRAITS, DOMAINS & BATTLE POINTS CALCULATOR
// ============================================================================

export const DAGGERHEART_TRAITS = [
  { key: "agility", label: "Agility", verbs: "Sprint • Leap • Maneuver" },
  { key: "strength", label: "Strength", verbs: "Lift • Smash • Grapple" },
  { key: "finesse", label: "Finesse", verbs: "Control • Hide • Tinker" },
  { key: "instinct", label: "Instinct", verbs: "Perceive • Sense • Navigate" },
  { key: "presence", label: "Presence", verbs: "Charm • Perform • Deceive" },
  { key: "knowledge", label: "Knowledge", verbs: "Recall • Analyze • Comprehend" }
];

export const DAGGERHEART_CLASSES = [
  { name: "Bard", domains: ["Grace", "Codex"], evasion: 10, hp: 5 },
  { name: "Druid", domains: ["Sage", "Arcana"], evasion: 10, hp: 6 },
  { name: "Guardian", domains: ["Valor", "Blade"], evasion: 9, hp: 7 },
  { name: "Ranger", domains: ["Bone", "Sage"], evasion: 12, hp: 6 },
  { name: "Rogue", domains: ["Midnight", "Grace"], evasion: 12, hp: 6 },
  { name: "Seraph", domains: ["Splendor", "Valor"], evasion: 9, hp: 7 },
  { name: "Sorcerer", domains: ["Arcana", "Midnight"], evasion: 10, hp: 6 },
  { name: "Warrior", domains: ["Blade", "Bone"], evasion: 11, hp: 6 },
  { name: "Wizard", domains: ["Codex", "Splendor"], evasion: 11, hp: 5 }
];

export const DAGGERHEART_DOMAINS = [
  "Arcana",
  "Blade",
  "Bone",
  "Codex",
  "Grace",
  "Midnight",
  "Sage",
  "Splendor",
  "Valor"
];

export const DAGGERHEART_COMMUNITIES = [
  "Highborne",
  "Loreborne",
  "Orderborne",
  "Ridgeborne",
  "Seaborne",
  "Slyborne",
  "Underborne",
  "Wanderborne",
  "Wildborne"
];

export const DAGGERHEART_ANCESTRIES = [
  "Clank",
  "Drakona",
  "Dwarf",
  "Elf",
  "Faerie",
  "Faun",
  "Firbolg",
  "Fungril",
  "Galapa",
  "Giant",
  "Goblin",
  "Halfling",
  "Human",
  "Infernis",
  "Katari",
  "Orc",
  "Ribbet",
  "Simiah",
  "Mixed Ancestry"
];

export const DAGGERHEART_RANGE_BANDS = [
  "Melee",
  "Very Close",
  "Close",
  "Far",
  "Very Far"
];

export const DAGGERHEART_TIERS = [
  "Tier 1 (Lvl 1)",
  "Tier 2 (Lvls 2–4)",
  "Tier 3 (Lvls 5–7)",
  "Tier 4 (Lvls 8–10)"
];

export const DAGGERHEART_ADVERSARY_TYPES = [
  { type: "Minion", points: 1 },
  { type: "Social", points: 1 },
  { type: "Support", points: 1 },
  { type: "Horde", points: 2 },
  { type: "Ranged", points: 2 },
  { type: "Skulk", points: 2 },
  { type: "Standard", points: 2 },
  { type: "Leader", points: 3 },
  { type: "Bruiser", points: 4 },
  { type: "Solo", points: 5 }
];

export const DAGGERHEART_CONDITIONS = [
  "Hidden",
  "Restrained",
  "Vulnerable"
];

export const DAGGERHEART_DUALITY_OUTCOMES = [
  {
    outcome: "Critical Success (Matching Dice)",
    effect: "Succeed with bonus! Gain 1 Hope and clear 1 Stress. In combat, deal maximum base damage + roll."
  },
  {
    outcome: "Success with Hope (Total ≥ Difficulty, Hope > Fear)",
    effect: "You achieve what you set out to do, and you gain 1 Hope."
  },
  {
    outcome: "Success with Fear (Total ≥ Difficulty, Fear > Hope)",
    effect: "You succeed, but with a cost or complication. The GM gains 1 Fear and may take the Spotlight."
  },
  {
    outcome: "Failure with Hope (Total < Difficulty, Hope > Fear)",
    effect: "Things don't go as planned and the GM makes a move, but you still gain 1 Hope."
  },
  {
    outcome: "Failure with Fear (Total < Difficulty, Fear > Hope)",
    effect: "Things go badly wrong! The GM gains 1 Fear and makes a major GM move."
  }
];

export const DAGGERHEART_DOWNTIME_MOVES = [
  {
    move: "Tend to Wounds",
    shortRest: "Clear 1d4 + Tier Hit Points for yourself or an ally.",
    longRest: "Clear all Hit Points for yourself or an ally."
  },
  {
    move: "Clear Stress",
    shortRest: "Clear 1d4 + Tier Stress.",
    longRest: "Clear all Stress."
  },
  {
    move: "Repair Armor",
    shortRest: "Clear 1d4 + Tier Armor Slots on your or an ally's armor.",
    longRest: "Clear all Armor Slots on your or an ally's armor."
  },
  {
    move: "Prepare",
    shortRest: "Gain 1 Hope (or 2 Hope each if preparing with at least one party member).",
    longRest: "Gain 1 Hope (or 2 Hope each if preparing with at least one party member)."
  },
  {
    move: "Work on a Project",
    shortRest: "Advance a long-term project countdown clock.",
    longRest: "Advance a long-term project countdown clock."
  }
];

export function getDaggerheartTierForLevel(levelRaw) {
  const lvl = Math.max(1, Math.min(10, parseInt(levelRaw, 10) || 1));
  if (lvl === 1) return "Tier 1";
  if (lvl <= 4) return "Tier 2";
  if (lvl <= 7) return "Tier 3";
  return "Tier 4";
}

export function getDaggerheartBattlePointCost(adversaryType) {
  const found = DAGGERHEART_ADVERSARY_TYPES.find(
    (t) => t.type.toLowerCase() === String(adversaryType || "").toLowerCase()
  );
  return found ? found.points : 2;
}

export function calculateDaggerheartBattlePoints(pcCount = 4, adversaries = []) {
  const pcs = Math.max(1, parseInt(pcCount, 10) || 4);
  const budget = 3 * pcs + 2;
  const activeAdversaries = adversaries.filter((a) => a.name && a.name.trim());
  const spent = activeAdversaries.reduce((sum, a) => {
    const explicit = parseInt(a.battlePoints, 10);
    if (!isNaN(explicit) && explicit > 0) return sum + explicit;
    return sum + getDaggerheartBattlePointCost(a.adversaryType);
  }, 0);

  let rating = "Balanced";
  if (activeAdversaries.length === 0) rating = "No Adversaries";
  else if (spent < budget - 3) rating = "Light Skirmish";
  else if (spent <= budget) rating = "Standard Encounter";
  else if (spent <= budget + 3) rating = "Challenging";
  else rating = "Climactic / Deadly";

  return {
    budget,
    spent,
    remaining: budget - spent,
    rating
  };
}

// ============================================================================
// 7. DAGGERHEART CAMPAIGN FRAME SCAFFOLDS (CUSTOM + CORE RULEBOOK INSPIRATIONS)
// ============================================================================

export const DAGGERHEART_CAMPAIGN_FRAMES = [
  {
    id: "custom",
    name: "Custom Campaign Frame (Blank Slate)",
    complexity: 1,
    tagline: "Design your own original Daggerheart world, principles, custom mechanics, clocks, and Session Zero questions.",
    pitch: "",
    toneFeel: "",
    themes: "",
    touchstones: "",
    playerPrinciples: "",
    gmPrinciples: "",
    heritageGuidance: "",
    distinctions: "",
    incitingIncident: "",
    customMechanics: "",
    clocks: [],
    sessionZeroQuestions: [
      { question: "What tie binds your character to our starting location or patron?", heroName: "", answer: "" },
      { question: "What rumor have you heard about the encroaching threat?", heroName: "", answer: "" }
    ]
  },
  {
    id: "witherwild",
    name: "The Witherwild",
    complexity: 1,
    tagline: "Overgrown ancient forests, invasive fungal corruption, and desperate frontier communities.",
    pitch: "An unchecked surge of primal growth called the Witherwild is swallowing roads, twisting beasts, and mutating ancient ruins. Armed with warded lanterns and fragile alliances, the party must venture into the encroaching canopy to find the source of the bloom before civilization is overgrown.",
    toneFeel: "Mythic, Eerie, Hopeful, Verdant",
    themes: "Nature vs. civilization, healing corrupted land, found family on the frontier",
    touchstones: "Princess Mononoke, Nausicaä, Annihilation, Symbaroum",
    playerPrinciples: "Respect the wilds even when fighting them; protect those who cannot outrun the bloom; seek the root cause rather than burning everything down.",
    gmPrinciples: "Make the forest feel alive and reactive; blend beauty with unsettling mutation; reward creative use of terrain and herbal lore.",
    heritageGuidance: "Fungril, Firbolg, Wildborne, and Ribbet communities have deep ancestral ties to the canopy; Clanks and Highborne face unique corrosion and supply challenges.",
    distinctions: "Iron rusts rapidly in deep Witherwild spores; safe settlements rely on salt-warded perimeters and Wither-lanterns.",
    incitingIncident: "A neighboring logging outpost goes silent overnight, and a single survivor stumbles into town covered in luminous moss carrying an unhatched amber seed.",
    customMechanics: "Wither Corruption Clock: When failing a roll with Fear inside deep Blight zones, advance the Corruption Clock or mark 1 Stress to resist spore-sickness.",
    clocks: [
      { name: "Witherwild Canopy Encroachment", segments: 6, filled: 1, notes: "Advances when Blight nodes are left unchecked." }
    ],
    sessionZeroQuestions: [
      { question: "Which settlement or grove in the Witherwild do you call home, and what did the bloom take from it?", heroName: "", answer: "" },
      { question: "What keepsake or charm do you carry to ward off the forest's spores?", heroName: "", answer: "" }
    ]
  },
  {
    id: "five-banners",
    name: "Five Banners Burning",
    complexity: 2,
    tagline: "Five rival nations teetering on the edge of continental war, espionage, and shifting allegiances.",
    pitch: "A fragile ten-year armistice between five rival realms is unraveling. Caught between royal spymasters, mercenary companies, and desperate border towns, the party must navigate courtly intrigue and battlefield flashpoints to decide who holds the crown—or burn the old order down.",
    toneFeel: "Swashbuckling, Political, Dramatic, Tense",
    themes: "Loyalty vs. conscience, the human cost of war, diplomacy under fire",
    touchstones: "The Witcher, Game of Thrones, Fire Emblem: Three Houses, Suikoden",
    playerPrinciples: "Take bold stances on faction conflicts; keep personal bonds alive across enemy lines; weigh the political fallout of every sword drawn.",
    gmPrinciples: "Give every banner sympathetic leaders and ruthless extremists; make alliances costly; advance rival faction clocks between sessions.",
    heritageGuidance: "Orderborne, Highborne, Loreborne, and Slyborne backgrounds thrive in border courts; mixed-ancestry families often bridge rival nations.",
    distinctions: "Magic war-machines and sky-couriers link the five capitals, while border provinces bear the brunt of tariffs and conscription.",
    incitingIncident: "During a neutral peace summit, the mediator's flagship explodes—and forged evidence points to each of the five banners simultaneously.",
    customMechanics: "Banner Renown & War Escalation Clock: Track party standing with each of the five nations; spending 1 Hope in diplomatic scenes lets you invoke a faction favor.",
    clocks: [
      { name: "Continental War Escalation", segments: 8, filled: 2, notes: "At 8 segments, full-scale border invasion begins." }
    ],
    sessionZeroQuestions: [
      { question: "Which of the five banners did your family once serve—and why did you leave?", heroName: "", answer: "" },
      { question: "Which rival hero in the party saved your life during the last border skirmish?", heroName: "", answer: "" }
    ]
  },
  {
    id: "beast-feast",
    name: "Beast Feast",
    complexity: 2,
    tagline: "Hunt colossal subterranean monsters and cook magical feasts that fuel your party's powers.",
    pitch: "Beneath the surface lies an endless culinary labyrinth teeming with strange apex beasts and rare bioluminescent flora. As elite dungeon-chefs and monster hunters, your party descends into the depths to harvest ingredients, cook miraculous meals, and save your surface town from famine.",
    toneFeel: "Cozy, Adventurous, Whimsical, Scrappy",
    themes: "Community sustenance, resourcefulness, camaraderie around the campfire",
    touchstones: "Delicious in Dungeon (Dungeon Meshi), Monster Hunter, Toriko, Battle Chef Brigade",
    playerPrinciples: "Celebrate every meal together; treat defeated monsters as precious ingredients; share discoveries with the surface guild.",
    gmPrinciples: "Describe flavors, aromas, and bizarre monster anatomy vividly; make camp cooking a spotlight scene after tough fights.",
    heritageGuidance: "Halfling, Galapa, Goblin, Underborne, and Ridgeborne hunters bring prized culinary traditions and subterranean survival tricks.",
    distinctions: "Monster-forged cookware and preserved spice-kits are valued higher than gold coins inside the deep caverns.",
    incitingIncident: "The town's Great Hearthstone dims for the first time in centuries, and only a dish cooked from a Tier-2 Abyssal Leviathan can rekindle it.",
    customMechanics: "Feast Preparation: During a Short or Long Rest, combine harvested monster parts and herbs to cook a Feast granting bonus Hope, temporary Armor Slots, or Trait boosts.",
    clocks: [
      { name: "Surface Town Pantry Reserves", segments: 6, filled: 2, notes: "Tick down each expedition until fresh harvests return." }
    ],
    sessionZeroQuestions: [
      { question: "What is your character's signature dish or favorite cooking utensil?", heroName: "", answer: "" },
      { question: "What bizarre monster ingredient do you refuse to eat—and why?", heroName: "", answer: "" }
    ]
  },
  {
    id: "age-of-umbra",
    name: "Age of Umbra",
    complexity: 3,
    tagline: "Grim dark-fantasy survival in a world shrouded after the gods fell silent.",
    pitch: "The Pantheon fell in a cataclysm that bled shadow across the sky. Scattered bastions huddle around dying Soul-Pyres while Umbra-touched horrors prowl the dark. Your band of Soul-Wardens ventures beyond the beacon walls to escort survivors, recover divine embers, and defy the encroaching night.",
    toneFeel: "Grim, Solemn, Heroic against the Dark, Atmospheric",
    themes: "Hope flickering in despair, sacrifice, legacy of fallen gods",
    touchstones: "Dark Souls, Elden Ring, Berserk, Blasphemous",
    playerPrinciples: "Hold fast to Hope when Fear mounts; protect the light of your companions; face dreadful odds with resolve.",
    gmPrinciples: "Use Fear moves to heighten dread and environmental shadow; make safe havens feel hard-won and deeply meaningful.",
    heritageGuidance: "Infernis, Drakona, Dwarf, and Underborne survivors carry scars of the Umbra; sacred relics of the Forgotten Gods still hum in ruined cathedrals.",
    distinctions: "Outside consecrated Soul-Pyres, natural healing is sluggish and shadows whisper temptations when characters mark Stress.",
    incitingIncident: "A pilgrimage caravan arrives at the gate missing half its wagons—and the relic lantern they carried has cracked open.",
    customMechanics: "Soul-Pyre & Umbra Dread: When the GM spends 2 Fear in darkness, shadows surge; spending 1 Hope ignites a Soul-Ember to illuminate Close range.",
    clocks: [
      { name: "Sanctuary Soul-Pyre Ember", segments: 6, filled: 4, notes: "Represents remaining sacred fuel protecting the home bastion." }
    ],
    sessionZeroQuestions: [
      { question: "Which fallen god's ruined shrine did you last pray at, and what small miracle answered?", heroName: "", answer: "" },
      { question: "Who inside the bastion walls is counting on your return?", heroName: "", answer: "" }
    ]
  },
  {
    id: "motherboard",
    name: "Motherboard",
    complexity: 3,
    tagline: "Post-apocalyptic techno-fantasy where ancient machines, living code, and arcane circuits shape the world.",
    pitch: "Millennia after a hyper-advanced civilization merged magic with living machinery, its colossal subterranean processors—known as the Motherboard—are awakening. Scrap-knights, code-weavers, and rogue constructs must traverse overgrown server-cathedrals before a corrupted Protocol rewrites reality.",
    toneFeel: "Mythic Sci-Fantasy, Mysterious, High-Energy, Wonder-Filled",
    themes: "Memory vs. erasure, symbiosis between nature and machine, rewriting destiny",
    touchstones: "Horizon Zero Dawn, Nier: Automata, Numenera, Xenoblade Chronicles",
    playerPrinciples: "Experiment with ancient tech; question old protocols; treat sentient constructs as peers.",
    gmPrinciples: "Describe technology through a mythic fantasy lens; turn ancient terminals and drones into memorable puzzles and encounters.",
    heritageGuidance: "Clanks are awakened children of the Motherboard; Seaborne and Wanderborne salvagers trade glowing memory-cores across wasteland routes.",
    distinctions: "Spells and Domain abilities manifest as glowing geometric hard-light sigils and harmonic frequencies.",
    incitingIncident: "A dormant Spire at the center of your valley projects a sky-wide glyph—marking your party's location as 'Sector Zero: Pending Purge.'",
    customMechanics: "Overclock & System Glitch: Mark 1 Stress to Overclock a weapon or Domain card for +2; rolling with Fear on tech checks triggers a System Glitch.",
    clocks: [
      { name: "Sector Zero Purge Protocol", segments: 8, filled: 1, notes: "Advances whenever the party triggers ancient security nodes." }
    ],
    sessionZeroQuestions: [
      { question: "What piece of pre-collapse technology does your character carry that nobody else knows how to operate?", heroName: "", answer: "" },
      { question: "Which rogue construct or AI voice has spoken to you in your dreams?", heroName: "", answer: "" }
    ]
  },
  {
    id: "colossus-drylands",
    name: "Colossus of the Drylands",
    complexity: 4,
    tagline: "Roam sun-baked canyon wastes to scale and topple towering stone-and-storm Colossi.",
    pitch: "Across the glass-sand canyons of the Drylands stride the Colossi—mountain-sized titans of basalt, brass, and trapped lightning that crush settlements in their path. Riding sand-skiffs and armed with grappling rigs, your crew hunts these walking cataclysms to free the spirits bound inside them.",
    toneFeel: "Epic, Mythic, Desperate, Kinetic",
    themes: "David vs. Goliath, endurance in harsh lands, freeing trapped titans",
    touchstones: "Shadow of the Colossus, Dune, Mad Max: Fury Road, Attack on Titan",
    playerPrinciples: "Work together to scale impossible heights; conserve water and momentum; honor the fallen titans.",
    gmPrinciples: "Treat each Colossus as a multi-zone moving battlefield with weak-point sigils, wind shear, and dramatic shifts.",
    heritageGuidance: "Simiah, Katari, Giant, and Ridgeborne climbers excel on sheer stone hides; Seaborne navigators pilot sand-skiffs across dune seas.",
    distinctions: "Water-crystals and grappling anchors are essential gear; every Colossus bears three glowing Astral Seals along its anatomy.",
    incitingIncident: "Earthquakes rattle the canyon trade post as the 'Goliath of Ash' rises from a dried seabed, marching straight toward the Oasis of Wells.",
    customMechanics: "Colossus Anatomy & Grip Clock: Climbing a Colossus uses a Grip & Stamina Clock; destroying each Astral Seal requires a targeted strike at Close/Melee range.",
    clocks: [
      { name: "Colossus March to the Oasis", segments: 6, filled: 1, notes: "Ticks forward each day the titan goes unchallenged." },
      { name: "Active Colossus Astral Seals", segments: 4, filled: 0, notes: "Break all seals to topple the titan." }
    ],
    sessionZeroQuestions: [
      { question: "Which oasis or canyon settlement was crushed by a Colossus in your past?", heroName: "", answer: "" },
      { question: "What custom climbing rig, glider, or sand-skiff modification did you build for the crew?", heroName: "", answer: "" }
    ]
  }
];
