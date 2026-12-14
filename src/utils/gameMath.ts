import { HERO_MAP, HERO_TEMPLATES } from '../data/heroes';
import {
  CREST_MAP,
  CREST_TEMPLATES,
  GEAR_MAP,
  PET_MAP,
  PET_TEMPLATES,
  TEAM_UP_BONUSES,
} from '../data/worldsAndSystems';
import {
  ElementType,
  GearGrade,
  OwnedCrest,
  OwnedGear,
  OwnedHero,
  OwnedPet,
  Rarity,
  SaveState,
  TeamUpBonus,
} from '../types/game';

const STORAGE_KEY = 'anime_pixel_legends_save_v3';

export const MAX_SQUAD_SLOTS = 6;
export const SQUAD_SLOT_COSTS: Record<number, { gems: number; label: string }> = {
  4: { gems: 15000, label: '5º Slot de Herói' },
  5: { gems: 45000, label: '6º Slot de Herói' },
};

export const RARITY_COLORS: Record<
  Rarity,
  { text: string; border: string; bg: string; glow: string; label: string }
> = {
  Uncommon: {
    text: 'text-emerald-300',
    border: 'border-emerald-500/60',
    bg: 'bg-emerald-950/55',
    glow: '',
    label: 'Incomum 2★',
  },
  Rare: {
    text: 'text-sky-300',
    border: 'border-sky-500/60',
    bg: 'bg-sky-950/60',
    glow: '',
    label: 'Raro 3★',
  },
  Epic: {
    text: 'text-purple-300',
    border: 'border-purple-500/70',
    bg: 'bg-purple-950/60',
    glow: '',
    label: 'Épico 4★',
  },
  Legendary: {
    text: 'text-amber-300',
    border: 'border-amber-400/80',
    bg: 'bg-amber-950/50',
    glow: '',
    label: 'Lendário 5★',
  },
  Mythic: {
    text: 'text-rose-300',
    border: 'border-rose-500',
    bg: 'bg-rose-950/55',
    glow: 'shadow-[0_0_12px_rgba(244,63,94,0.28)]',
    label: 'Mítico 6★',
  },
  Secret: {
    text: 'text-cyan-200',
    border: 'border-cyan-400',
    bg: 'bg-cyan-950/60',
    glow: 'shadow-[0_0_16px_rgba(34,211,238,0.35)]',
    label: 'Secreto 8★',
  },
  Divine: {
    text: 'text-yellow-200',
    border: 'border-yellow-300',
    bg: 'bg-yellow-950/60',
    glow: 'shadow-[0_0_20px_rgba(253,224,71,0.45)]',
    label: 'Divino 9★',
  },
};

export const ELEMENT_INFO: Record<
  ElementType,
  { label: string; color: string; bg: string; beats: ElementType | null }
> = {
  Fire: { label: 'Fogo', color: 'text-orange-400', bg: 'bg-orange-500/15', beats: 'Nature' },
  Nature: { label: 'Natureza', color: 'text-emerald-400', bg: 'bg-emerald-500/15', beats: 'Water' },
  Water: { label: 'Água', color: 'text-sky-400', bg: 'bg-sky-500/15', beats: 'Fire' },
  Light: { label: 'Luz', color: 'text-yellow-300', bg: 'bg-yellow-500/15', beats: 'Dark' },
  Dark: { label: 'Trevas', color: 'text-violet-400', bg: 'bg-violet-500/15', beats: 'Light' },
};

export function getElementMultiplier(attacker: ElementType, defender: ElementType): number {
  if (ELEMENT_INFO[attacker].beats === defender) return 1.35;
  if (ELEMENT_INFO[defender].beats === attacker) return 0.78;
  return 1.0;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function getGradeFromRoll(rollPct: number): GearGrade {
  if (rollPct >= 98) return 'X';
  if (rollPct >= 90) return 'S';
  if (rollPct >= 70) return 'A';
  if (rollPct >= 45) return 'B';
  if (rollPct >= 25) return 'C';
  return 'D';
}

export function rollGearStats(): { grade: GearGrade; rollPct: number } {
  const r = Math.random();
  let rollPct: number;
  if (r < 0.03) rollPct = 98 + Math.floor(Math.random() * 3); // X
  else if (r < 0.14) rollPct = 90 + Math.floor(Math.random() * 8); // S
  else if (r < 0.36) rollPct = 70 + Math.floor(Math.random() * 20); // A
  else if (r < 0.65) rollPct = 45 + Math.floor(Math.random() * 25); // B
  else if (r < 0.85) rollPct = 25 + Math.floor(Math.random() * 20); // C
  else rollPct = 10 + Math.floor(Math.random() * 15); // D

  return { grade: getGradeFromRoll(rollPct), rollPct };
}

export function getGearComputedBonuses(gear: OwnedGear) {
  const tpl = GEAR_MAP[gear.templateId];
  if (!tpl) return { hp: 0, atk: 0, def: 0, crit: 0, spd: 0 };
  const rollMult = 0.55 + (gear.rollPct / 100) * 0.65;
  const upgradeMult = 1 + gear.upgradeLevel * 0.12;
  const mult = rollMult * upgradeMult;
  return {
    hp: Math.round(tpl.hpBonus * mult),
    atk: Math.round(tpl.atkBonus * mult),
    def: Math.round(tpl.defBonus * mult),
    crit: Math.round(tpl.critBonus * (0.7 + (gear.rollPct / 100) * 0.4) * (1 + gear.upgradeLevel * 0.04)),
    spd: Math.round(tpl.spdBonus * (0.75 + (gear.rollPct / 100) * 0.35)),
  };
}

export function getActiveTeamUps(squad: (string | null)[], heroes: OwnedHero[]): TeamUpBonus[] {
  const tagCounts: Record<string, number> = {};
  squad.forEach((instId) => {
    if (!instId) return;
    const owned = heroes.find((h) => h.instanceId === instId);
    if (!owned) return;
    const tpl = HERO_MAP[owned.templateId];
    if (!tpl) return;
    tpl.teamUpTags.forEach((tag) => {
      tagCounts[tag] = (tagCounts[tag] || 0) + 1;
    });
  });

  return TEAM_UP_BONUSES.filter((b) => (tagCounts[b.tag] || 0) >= b.requiredCount);
}

export interface ComputedHeroStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  crit: number;
  power: number;
}

export function computeHeroStats(
  owned: OwnedHero,
  gearInventory: OwnedGear[],
  crestInventory: OwnedCrest[],
  equippedPet: OwnedPet | null,
  activeTeamUps: TeamUpBonus[]
): ComputedHeroStats {
  const tpl = HERO_MAP[owned.templateId];
  if (!tpl) {
    return { hp: 500, atk: 100, def: 50, spd: 100, crit: 10, power: 1000 };
  }

  const lvlMult = 1 + (owned.level - 1) * 0.065;
  const awakenMult = owned.awakened ? 1.38 : 1.0;
  const bondMult = 1 + (owned.bondLevel - 1) * 0.04;
  const baseScale = lvlMult * awakenMult * bondMult;

  let hp = tpl.baseHp * baseScale;
  let atk = tpl.baseAtk * baseScale;
  let def = tpl.baseDef * baseScale;
  let spd = tpl.baseSpd + (owned.awakened ? 8 : 0);
  let crit = tpl.baseCrit + (owned.awakened ? 4 : 0);

  // Gear
  const gearIds = [owned.weaponGearId, owned.relicGearId];
  gearIds.forEach((gid) => {
    if (!gid) return;
    const gear = gearInventory.find((g) => g.instanceId === gid);
    if (!gear) return;
    const bonus = getGearComputedBonuses(gear);
    hp += bonus.hp;
    atk += bonus.atk;
    def += bonus.def;
    spd += bonus.spd;
    crit += bonus.crit;
  });

  // Crest
  if (owned.crestId) {
    const crestInst = crestInventory.find((c) => c.instanceId === owned.crestId);
    const crestTpl = crestInst ? CREST_MAP[crestInst.templateId] : null;
    if (crestTpl) {
      hp *= 1 + crestTpl.hpPct / 100;
      atk *= 1 + crestTpl.atkPct / 100;
      def *= 1 + crestTpl.defPct / 100;
      crit += crestTpl.critPct;
      spd += crestTpl.spdFlat;
    }
  }

  // Pet
  if (equippedPet) {
    const petTpl = PET_MAP[equippedPet.templateId];
    if (petTpl) {
      const shinyMult = equippedPet.shiny ? 1.25 : 1.0;
      const evoStage = equippedPet.evolutionStage || 1;
      const evoMult = evoStage === 3 ? 2.0 : evoStage === 2 ? 1.45 : 1.0;
      const lvlBonus = 1 + (equippedPet.level - 1) * 0.06;
      hp *= 1 + (petTpl.hpPct * shinyMult * evoMult * lvlBonus) / 100;
      atk *= 1 + (petTpl.atkPct * shinyMult * evoMult * lvlBonus) / 100;
      spd += Math.round(petTpl.spdFlat * shinyMult * evoMult);
    }
  }

  // Team-ups
  activeTeamUps.forEach((tu) => {
    hp *= 1 + tu.hpPct / 100;
    atk *= 1 + tu.atkPct / 100;
    spd += tu.spdFlat;
  });

  const finalHp = Math.round(hp);
  const finalAtk = Math.round(atk);
  const finalDef = Math.round(def);
  const finalSpd = Math.round(spd);
  const finalCrit = Math.min(95, Math.round(crit));
  const power = Math.round(finalHp * 0.65 + finalAtk * 3.8 + finalDef * 2.2 + finalSpd * 3 + finalCrit * 18);

  return { hp: finalHp, atk: finalAtk, def: finalDef, spd: finalSpd, crit: finalCrit, power };
}

export function getSquadPower(state: SaveState): number {
  const activeTeamUps = getActiveTeamUps(state.squad, state.heroes);
  const pet = state.equippedPetId ? state.pets.find((p) => p.instanceId === state.equippedPetId) || null : null;
  let total = 0;
  state.squad.forEach((instId) => {
    if (!instId) return;
    const h = state.heroes.find((x) => x.instanceId === instId);
    if (!h) return;
    total += computeHeroStats(h, state.gearInventory, state.crestInventory, pet, activeTeamUps).power;
  });
  return total;
}

export function rollSummonHero(
  pityLeg: number,
  pityMythic: number,
  pitySecret: number,
  featuredRateUpId?: string
): { templateId: string; rarity: Rarity; resetLeg: boolean; resetMythic: boolean; resetSecret: boolean } {
  let rarity: Rarity;
  let resetLeg = false;
  let resetMythic = false;
  let resetSecret = false;

  if (pitySecret >= 299) {
    rarity = Math.random() < 0.15 ? 'Divine' : 'Secret';
    resetSecret = true;
    resetMythic = true;
    resetLeg = true;
  } else if (pityMythic >= 119) {
    rarity = 'Mythic';
    resetMythic = true;
    resetLeg = true;
  } else if (pityLeg >= 49) {
    rarity = 'Legendary';
    resetLeg = true;
  } else {
    // Drop rates autênticos & difíceis: ~72% Incomum, ~21.5% Raro, ~4.8% Épico, ~1.35% Lendário, ~0.28% Mítico, ~0.05% Secreto, ~0.02% Divino
    const r = Math.random() * 100;
    if (r < 0.02) {
      rarity = 'Divine';
      resetSecret = true;
      resetMythic = true;
      resetLeg = true;
    } else if (r < 0.07) {
      rarity = 'Secret';
      resetSecret = true;
      resetMythic = true;
      resetLeg = true;
    } else if (r < 0.35) {
      rarity = 'Mythic';
      resetMythic = true;
      resetLeg = true;
    } else if (r < 1.7) {
      rarity = 'Legendary';
      resetLeg = true;
    } else if (r < 6.5) {
      rarity = 'Epic';
    } else if (r < 28.0) {
      rarity = 'Rare';
    } else {
      rarity = 'Uncommon';
    }
  }

  const pool = HERO_TEMPLATES.filter((h) => h.rarity === rarity);
  let chosen = pool[Math.floor(Math.random() * pool.length)] || HERO_TEMPLATES[HERO_TEMPLATES.length - 1];

  if (featuredRateUpId) {
    const feat = HERO_MAP[featuredRateUpId];
    if (feat && feat.rarity === rarity && Math.random() < 0.55) {
      chosen = feat;
    }
  }

  return {
    templateId: chosen.id,
    rarity,
    resetLeg,
    resetMythic,
    resetSecret,
  };
}

export function rollCrest(crestPity: number): { templateId: string; resetPity: boolean } {
  if (crestPity >= 99) {
    const secrets = CREST_TEMPLATES.filter((c) => c.rarity === 'Secret');
    const chosen = secrets[Math.floor(Math.random() * secrets.length)];
    return { templateId: chosen.id, resetPity: true };
  }

  const r = Math.random() * 100;
  let rarity: Rarity = 'Rare';
  let resetPity = false;
  if (r < 1.5) {
    rarity = 'Secret';
    resetPity = true;
  } else if (r < 8.5) {
    rarity = 'Mythic';
  } else if (r < 24) {
    rarity = 'Legendary';
  } else if (r < 55) {
    rarity = 'Epic';
  }

  const pool = CREST_TEMPLATES.filter((c) => c.rarity === rarity);
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  return { templateId: chosen.id, resetPity };
}

export function rollPetFromEgg(isBeastEgg: boolean): { templateId: string; shiny: boolean } {
  // Pets difíceis de conquistar: apenas 3% Shiny e chances raras baixas!
  const shiny = Math.random() < 0.03;
  const r = Math.random() * 100;
  let pool = PET_TEMPLATES;

  if (isBeastEgg) {
    if (r < 1.5) {
      pool = PET_TEMPLATES.filter((p) => p.id === 'ten_tails');
    } else if (r < 17.5) {
      pool = PET_TEMPLATES.filter((p) =>
        ['nine_tail_fox', 'five_tail_horse', 'six_tail_slug', 'seven_tail_beetle', 'eight_tail_ox'].includes(p.id)
      );
    } else {
      pool = PET_TEMPLATES.filter((p) =>
        ['four_tail_ape', 'monkey_king', 'one_tail_tanuki', 'two_tail_cat', 'three_tail_turtle'].includes(p.id)
      );
    }
  } else {
    // 77% Raro, 17.5% Épico, 4.3% Lendário, 1.0% Mítico, 0.18% Secreto, 0.02% Divino
    if (r < 0.02) pool = PET_TEMPLATES.filter((p) => p.rarity === 'Divine');
    else if (r < 0.2) pool = PET_TEMPLATES.filter((p) => p.rarity === 'Secret');
    else if (r < 1.2) pool = PET_TEMPLATES.filter((p) => p.rarity === 'Mythic');
    else if (r < 5.5) pool = PET_TEMPLATES.filter((p) => p.rarity === 'Legendary');
    else if (r < 23.0) pool = PET_TEMPLATES.filter((p) => p.rarity === 'Epic');
    else pool = PET_TEMPLATES.filter((p) => p.rarity === 'Rare');
  }

  const chosen = pool[Math.floor(Math.random() * pool.length)] || PET_TEMPLATES[PET_TEMPLATES.length - 1];
  return { templateId: chosen.id, shiny };
}

export function createInitialSaveState(): SaveState {
  // Começa com 4 personagens INCOMUNS (2★) fracos no Nível 1 — igual ao início difícil de Anime Pixel Legends!
  const starter1: OwnedHero = {
    instanceId: uid('hero'),
    templateId: 'dojo_swordsman',
    level: 1,
    xp: 0,
    awakened: false,
    bondLevel: 1,
    shards: 0,
    weaponGearId: null,
    relicGearId: null,
    crestId: null,
  };
  const starter2: OwnedHero = {
    instanceId: uid('hero'),
    templateId: 'rookie_genin',
    level: 1,
    xp: 0,
    awakened: false,
    bondLevel: 1,
    shards: 0,
    weaponGearId: null,
    relicGearId: null,
    crestId: null,
  };
  const starter3: OwnedHero = {
    instanceId: uid('hero'),
    templateId: 'ember_apprentice',
    level: 1,
    xp: 0,
    awakened: false,
    bondLevel: 1,
    shards: 0,
    weaponGearId: null,
    relicGearId: null,
    crestId: null,
  };
  const starter4: OwnedHero = {
    instanceId: uid('hero'),
    templateId: 'village_acolyte',
    level: 1,
    xp: 0,
    awakened: false,
    bondLevel: 1,
    shards: 0,
    weaponGearId: null,
    relicGearId: null,
    crestId: null,
  };

  const starterGear: OwnedGear = {
    instanceId: uid('gear'),
    templateId: 'iron_blade_common',
    grade: 'D',
    rollPct: 20,
    upgradeLevel: 0,
  };
  starter1.weaponGearId = starterGear.instanceId;

  const starterPet: OwnedPet = {
    instanceId: uid('pet'),
    templateId: 'sky_cat',
    shiny: false,
    level: 1,
    evolutionStage: 1,
  };

  return {
    resources: {
      gems: 300,
      gold: 1000,
      ore: 50,
      crestTokens: 20,
      mythicTokens: 0,
      petEggs: 0,
      beastEggs: 0,
      petEvoStones: 1,
      heroSpinTickets: 1,
      petSpinTickets: 1,
      xpScrollsSmall: 3,
      xpScrollsLarge: 0,
      gunDevilMedals: 0,
      twinDevilsMedals: 0,
      siegeGolemMedals: 0,
      fragments: {},
    },
    heroes: [starter1, starter2, starter3, starter4],
    squad: [starter1.instanceId, starter2.instanceId, starter3.instanceId, starter4.instanceId],
    gearInventory: [starterGear],
    crestInventory: [],
    pets: [starterPet],
    equippedPetId: starterPet.instanceId,
    progress: {
      playerLevel: 1,
      playerXp: 0,
      highestStoryStage: 0,
      stageStars: {},
      infiniteBestWave: 0,
      summonPityLegendary: 0,
      summonPityMythic: 0,
      summonPitySecret: 0,
      crestPity: 0,
      redeemedCodes: [],
      claimedQuests: [],
      claimedIndexMilestones: [],
      unlockedSquadSlots: 4,
      stats: {
        battlesWon: 0,
        summonsDone: 0,
        gearReforged: 0,
        crestsRolled: 0,
        raidsCleared: 0,
      },
    },
    discoveredHeroIds: [
      starter1.templateId,
      starter2.templateId,
      starter3.templateId,
      starter4.templateId,
    ],
    discoveredPetIds: [starterPet.templateId],
    soundEnabled: true,
  };
}

export function loadSaveState(): SaveState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSaveState();
    const parsed = JSON.parse(raw) as SaveState;
    if (!parsed.heroes || !parsed.resources || !parsed.progress) {
      return createInitialSaveState();
    }
    const base = createInitialSaveState();
    return {
      ...base,
      ...parsed,
      resources: {
        ...base.resources,
        ...parsed.resources,
        petEvoStones: parsed.resources.petEvoStones ?? base.resources.petEvoStones,
        heroSpinTickets: parsed.resources.heroSpinTickets ?? base.resources.heroSpinTickets,
        petSpinTickets: parsed.resources.petSpinTickets ?? base.resources.petSpinTickets,
      },
      pets: (parsed.pets || []).map((p) => ({
        ...p,
        evolutionStage: p.evolutionStage || 1,
      })),
      progress: {
        ...base.progress,
        ...parsed.progress,
        unlockedSquadSlots: Math.min(
          MAX_SQUAD_SLOTS,
          Math.max(4, parsed.progress?.unlockedSquadSlots ?? (parsed.squad?.length || 4))
        ),
      },
    };
  } catch {
    return createInitialSaveState();
  }
}

export function persistSaveState(state: SaveState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
