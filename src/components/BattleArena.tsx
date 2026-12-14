import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Backpack,
  BarChart3,
  Cloud,
  CloudOff,
  Disc,
  Egg,
  FastForward,
  Gem,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  Shield,
  Swords,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HERO_MAP } from '../data/heroes';
import { PET_MAP, RAIDS, STORY_MAPS } from '../data/worldsAndSystems';
import {
  BattleMode,
  Difficulty,
  ElementType,
  OwnedGear,
  OwnedHero,
  RoleType,
  SaveState,
  WeaponStyle,
} from '../types/game';
import {
  computeHeroStats,
  ELEMENT_INFO,
  getActiveTeamUps,
  getElementMultiplier,
  getSquadPower,
  rollGearStats,
  uid,
} from '../utils/gameMath';
import { sfx } from '../utils/sound';
import {
  EnemyPixelSprite,
  HeroPixelSprite,
  HeroPortrait,
  PetPixelSprite,
  ProjectileBurstSprite,
} from './PixelSprite';

const ARENA_BACKDROP = '/src/assets/images/pixel_arena_backdrop_1797216541721.jpg';

export type RobloxMenuTab =
  | 'play'
  | 'heroes'
  | 'bag'
  | 'pets'
  | 'guild'
  | 'more'
  | 'shop';

interface CombatUnit {
  uid: string;
  side: 'ally' | 'enemy';
  name: string;
  templateId?: string;
  role: RoleType;
  element: ElementType;
  weapon?: WeaponStyle;
  isBoss?: boolean;
  awakened?: boolean;
  hp: number;
  maxHp: number;
  shield: number;
  atk: number;
  def: number;
  spd: number;
  crit: number;
  energy: number;
  atb: number;
  stunTurns: number;
  burnTurns: number;
  moonlessTurns: number;
  armorBreakTurns: number;
  atkBuffTurns: number;
  reviveUsed?: boolean;
}

interface FloatingPopup {
  id: string;
  targetUid: string;
  text: string;
  kind: 'dmg' | 'crit' | 'heal' | 'status' | 'shield';
}

interface ActiveProjectile {
  id: string;
  element: ElementType;
  weapon?: WeaponStyle;
  isUlt: boolean;
  fromSide: 'ally' | 'enemy';
  topPct: number;
}

export interface BattleRewardPayload {
  gems: number;
  gold: number;
  ore: number;
  crestTokens: number;
  mythicTokens: number;
  xpScrollsSmall: number;
  xpScrollsLarge: number;
  petEggs: number;
  beastEggs: number;
  petEvoStones?: number;
  heroSpinTickets?: number;
  petSpinTickets?: number;
  playerXp: number;
  fragmentMapId?: string;
  fragments?: number;
  raidMedalType?: 'gun_devil' | 'twin_devils' | 'siege_golem';
  raidMedals?: number;
  newGear?: OwnedGear;
  storyStageClearedIndex?: number;
  storyStarsKey?: string;
  infiniteWaveReached?: number;
  isRaidClear?: boolean;
}

interface BattleArenaProps {
  saveState: SaveState;
  mode: BattleMode;
  selectedMapIdx: number;
  selectedStageInMap: number;
  difficulty: Difficulty;
  selectedRaidId: 'gun_devil' | 'twin_devils' | 'siege_golem';
  bgmEnabled: boolean;
  cloudUserEmail?: string | null;
  cloudSyncStatus?: 'synced' | 'syncing' | 'local' | 'error';
  onChangeStage: (mapIdx: number, stageInMap: number) => void;
  onApplyRewards: (rewards: BattleRewardPayload) => void;
  onOpenMenu: (menu: RobloxMenuTab) => void;
  onToggleSound: () => void;
  onToggleBgm: () => void;
  onOpenAccount?: () => void;
}

const DIFFICULTY_MULT: Record<Difficulty, { stat: number; reward: number; label: string }> = {
  Normal: { stat: 1.0, reward: 1.0, label: 'Normal' },
  Hard: { stat: 1.65, reward: 1.45, label: 'Difícil' },
  Nightmare: { stat: 2.75, reward: 2.1, label: 'Pesadelo' },
  Abyss: { stat: 4.4, reward: 3.1, label: 'Abismo' },
};

export const BattleArena: React.FC<BattleArenaProps> = ({
  saveState,
  mode,
  selectedMapIdx,
  selectedStageInMap,
  difficulty,
  selectedRaidId,
  bgmEnabled,
  cloudUserEmail,
  cloudSyncStatus = 'local',
  onChangeStage,
  onApplyRewards,
  onOpenMenu,
  onToggleSound,
  onToggleBgm,
  onOpenAccount,
}) => {
  const [speed, setSpeed] = useState<1 | 2 | 3>(2);
  const [paused, setPaused] = useState<boolean>(false);
  const [autoMode, setAutoMode] = useState<boolean>(true);
  const [statsOpen, setStatsOpen] = useState<boolean>(false);

  const [infiniteWave, setInfiniteWave] = useState<number>(1);
  const [allies, setAllies] = useState<CombatUnit[]>([]);
  const [enemies, setEnemies] = useState<CombatUnit[]>([]);
  const [animatingUid, setAnimatingUid] = useState<{ uid: string; kind: 'atk' | 'hit' } | null>(null);
  const [castingUid, setCastingUid] = useState<string | null>(null);
  const [hitTargetUids, setHitTargetUids] = useState<string[]>([]);
  const [projectiles, setProjectiles] = useState<ActiveProjectile[]>([]);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [damageByUnit, setDamageByUnit] = useState<Record<string, number>>({});
  const [skillBanner, setSkillBanner] = useState<string | null>(null);
  const [petCooldown, setPetCooldown] = useState<number>(0);

  const squadPower = useMemo(() => getSquadPower(saveState), [saveState]);
  const activeTeamUps = useMemo(
    () => getActiveTeamUps(saveState.squad, saveState.heroes),
    [saveState.squad, saveState.heroes]
  );
  const equippedPet = useMemo(
    () => saveState.pets.find((p) => p.instanceId === saveState.equippedPetId) || null,
    [saveState.pets, saveState.equippedPetId]
  );
  const equippedPetTpl = equippedPet ? PET_MAP[equippedPet.templateId] : null;

  const currentMap = STORY_MAPS[selectedMapIdx] || STORY_MAPS[0];
  const currentRaid = RAIDS.find((r) => r.id === selectedRaidId) || RAIDS[0];

  const alliesRef = useRef<CombatUnit[]>([]);
  const enemiesRef = useRef<CombatUnit[]>([]);
  const pausedRef = useRef<boolean>(false);
  const autoModeRef = useRef<boolean>(true);
  const petCdRef = useRef<number>(0);
  const infWaveRef = useRef<number>(1);
  const stageLockRef = useRef<boolean>(false);

  alliesRef.current = allies;
  enemiesRef.current = enemies;
  pausedRef.current = paused;
  autoModeRef.current = autoMode;
  petCdRef.current = petCooldown;
  infWaveRef.current = infiniteWave;

  const showSkillTicker = useCallback((text: string) => {
    setSkillBanner(text);
    setTimeout(() => {
      setSkillBanner((cur) => (cur === text ? null : cur));
    }, 1500);
  }, []);

  const spawnPopup = useCallback((targetUid: string, text: string, kind: FloatingPopup['kind']) => {
    const id = uid('pop');
    setPopups((prev) => [...prev.slice(-12), { id, targetUid, text, kind }]);
    setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 820);
  }, []);

  const spawnProjectile = useCallback(
    (element: ElementType, weapon: WeaponStyle | undefined, isUlt: boolean, fromSide: 'ally' | 'enemy') => {
      const id = uid('proj');
      const topPct = 34 + Math.round(Math.random() * 28);
      setProjectiles((prev) => [...prev.slice(-10), { id, element, weapon, isUlt, fromSide, topPct }]);
      setTimeout(() => {
        setProjectiles((prev) => prev.filter((p) => p.id !== id));
      }, 420);
    },
    []
  );

  const buildAllies = useCallback((): CombatUnit[] => {
    const units: CombatUnit[] = [];
    saveState.squad.forEach((instId) => {
      if (!instId) return;
      const owned = saveState.heroes.find((h) => h.instanceId === instId);
      if (!owned) return;
      const tpl = HERO_MAP[owned.templateId];
      if (!tpl) return;
      const stats = computeHeroStats(
        owned,
        saveState.gearInventory,
        saveState.crestInventory,
        equippedPet,
        activeTeamUps
      );
      const startEnergy = tpl.id === 'soul_king' ? 45 : 25;
      units.push({
        uid: owned.instanceId,
        side: 'ally',
        name: owned.awakened ? tpl.awakenedName : tpl.name,
        templateId: tpl.id,
        role: tpl.role,
        element: tpl.element,
        weapon: tpl.sprite.weapon,
        awakened: owned.awakened,
        hp: stats.hp,
        maxHp: stats.hp,
        shield: 0,
        atk: stats.atk,
        def: stats.def,
        spd: stats.spd,
        crit: stats.crit,
        energy: startEnergy,
        atb: Math.random() * 25,
        stunTurns: 0,
        burnTurns: 0,
        moonlessTurns: 0,
        armorBreakTurns: 0,
        atkBuffTurns: 0,
        reviveUsed: false,
      });
    });
    return units;
  }, [saveState.squad, saveState.heroes, saveState.gearInventory, saveState.crestInventory, equippedPet, activeTeamUps]);

  const buildEnemiesForWave = useCallback(
    (waveOverride?: number, mapIdxOverride?: number, stageOverride?: number): CombatUnit[] => {
      const diffMult = DIFFICULTY_MULT[difficulty].stat;
      if (mode === 'story') {
        const mIdx = mapIdxOverride ?? selectedMapIdx;
        const stInMap = stageOverride ?? selectedStageInMap;
        const mapObj = STORY_MAPS[mIdx] || STORY_MAPS[0];
        const globalStage = mIdx * 5 + (stInMap - 1);
        // Steep Anime Pixel Legends difficulty curve: Wave 1-2 tough for Uncommons, Wave 4-5 Boss demands upgrades & Roulette pulls!
        const stageScale = Math.pow(1.24, globalStage) * diffMult;
        const baseHp = Math.round(240 * stageScale);
        const baseAtk = Math.round(32 * stageScale);
        const baseDef = Math.round(14 * stageScale);

        const list: CombatUnit[] = mapObj.enemies.map((e, i) => ({
          uid: `enemy_${mIdx}_${stInMap}_${i}_${Date.now()}`,
          side: 'enemy',
          name: e.name,
          role: e.role,
          element: e.element,
          weapon: e.role === 'Ranged' ? 'orb' : e.role === 'Tank' ? 'shield' : 'spiritKatana',
          hp: Math.round(baseHp * (e.role === 'Tank' ? 1.35 : 0.92)),
          maxHp: Math.round(baseHp * (e.role === 'Tank' ? 1.35 : 0.92)),
          shield: 0,
          atk: Math.round(baseAtk * (e.role === 'Ranged' ? 1.15 : 1)),
          def: Math.round(baseDef * (e.role === 'Tank' ? 1.25 : 0.9)),
          spd: 92 + i * 5,
          crit: 10,
          energy: 0,
          atb: i * 10,
          stunTurns: 0,
          burnTurns: 0,
          moonlessTurns: 0,
          armorBreakTurns: 0,
          atkBuffTurns: 0,
        }));

        if (stInMap === 5) {
          list.push({
            uid: `boss_${mIdx}_${Date.now()}`,
            side: 'enemy',
            name: mapObj.bossName,
            role: 'Fighter',
            element: mapObj.bossElement,
            weapon: 'greatsword',
            isBoss: true,
            hp: Math.round(baseHp * 2.65),
            maxHp: Math.round(baseHp * 2.65),
            shield: 0,
            atk: Math.round(baseAtk * 1.45),
            def: Math.round(baseDef * 1.25),
            spd: 108,
            crit: 16,
            energy: 20,
            atb: 15,
            stunTurns: 0,
            burnTurns: 0,
            moonlessTurns: 0,
            armorBreakTurns: 0,
            atkBuffTurns: 0,
          });
        }
        return list;
      }

      if (mode === 'infinite') {
        const w = waveOverride ?? infWaveRef.current;
        const scale = Math.pow(1.23, w - 1);
        const isBossWave = w % 5 === 0;
        const pool = STORY_MAPS[(w - 1) % STORY_MAPS.length];
        const baseHp = Math.round(230 * scale);
        const baseAtk = Math.round(34 * scale);
        const list: CombatUnit[] = pool.enemies.map((e, i) => ({
          uid: `inf_${w}_${i}_${Date.now()}`,
          side: 'enemy',
          name: `${e.name}`,
          role: e.role,
          element: e.element,
          weapon: e.role === 'Ranged' ? 'orb' : 'spiritKatana',
          hp: Math.round(baseHp * (isBossWave ? 1.2 : 1)),
          maxHp: Math.round(baseHp * (isBossWave ? 1.2 : 1)),
          shield: 0,
          atk: baseAtk,
          def: Math.round(14 * scale),
          spd: 94 + i * 4,
          crit: 10,
          energy: 0,
          atb: i * 8,
          stunTurns: 0,
          burnTurns: 0,
          moonlessTurns: 0,
          armorBreakTurns: 0,
          atkBuffTurns: 0,
        }));
        if (isBossWave) {
          list.push({
            uid: `inf_boss_${w}_${Date.now()}`,
            side: 'enemy',
            name: `${pool.bossName}`,
            role: 'Fighter',
            element: pool.bossElement,
            weapon: 'scythe',
            isBoss: true,
            hp: Math.round(baseHp * 2.6),
            maxHp: Math.round(baseHp * 2.6),
            shield: 0,
            atk: Math.round(baseAtk * 1.5),
            def: Math.round(20 * scale),
            spd: 110,
            crit: 16,
            energy: 25,
            atb: 10,
            stunTurns: 0,
            burnTurns: 0,
            moonlessTurns: 0,
            armorBreakTurns: 0,
            atkBuffTurns: 0,
          });
        }
        return list;
      }

      // Raid Mode
      const raidIdx = RAIDS.findIndex((r) => r.id === selectedRaidId);
      const raidScale = (1 + raidIdx * 0.95) * diffMult;
      const bossHp = Math.round(16500 * raidScale);
      const bossAtk = Math.round(520 * raidScale);
      return [
        {
          uid: `raid_guard_${Date.now()}`,
          side: 'enemy',
          name: 'Guardião da Raid',
          role: 'Tank',
          element: currentRaid.element,
          weapon: 'shield',
          hp: Math.round(bossHp * 0.35),
          maxHp: Math.round(bossHp * 0.35),
          shield: 0,
          atk: Math.round(bossAtk * 0.65),
          def: Math.round(160 * raidScale),
          spd: 96,
          crit: 10,
          energy: 0,
          atb: 10,
          stunTurns: 0,
          burnTurns: 0,
          moonlessTurns: 0,
          armorBreakTurns: 0,
          atkBuffTurns: 0,
        },
        {
          uid: `raid_boss_${Date.now()}`,
          side: 'enemy',
          name: currentRaid.bossName,
          role: 'Fighter',
          element: currentRaid.element,
          weapon: 'scythe',
          isBoss: true,
          hp: bossHp,
          maxHp: bossHp,
          shield: 0,
          atk: bossAtk,
          def: Math.round(210 * raidScale),
          spd: 112,
          crit: 18,
          energy: 30,
          atb: 20,
          stunTurns: 0,
          burnTurns: 0,
          moonlessTurns: 0,
          armorBreakTurns: 0,
          atkBuffTurns: 0,
        },
      ];
    },
    [mode, difficulty, selectedMapIdx, selectedStageInMap, selectedRaidId, currentRaid]
  );

  // Sync live combat whenever mode, stage, raid, difficulty, or squad gear/stats change
  useEffect(() => {
    stageLockRef.current = false;
    const myAllies = buildAllies();
    const myEnemies = buildEnemiesForWave(mode === 'infinite' ? infiniteWave : 1);
    setAllies(myAllies);
    setEnemies(myEnemies);
    setPetCooldown(0);
    alliesRef.current = myAllies;
    enemiesRef.current = myEnemies;
  }, [mode, selectedMapIdx, selectedStageInMap, difficulty, selectedRaidId, buildAllies, buildEnemiesForWave]);

  // Also refresh ally max stats smoothly if squad composition changes mid-battle
  useEffect(() => {
    setAllies((prev) => {
      if (prev.length === 0) return buildAllies();
      const fresh = buildAllies();
      return fresh.map((f) => {
        const old = prev.find((p) => p.uid === f.uid);
        if (!old) return f;
        const ratio = old.maxHp > 0 ? old.hp / old.maxHp : 1;
        return {
          ...f,
          hp: Math.max(1, Math.round(f.maxHp * ratio)),
          energy: old.energy,
          atb: old.atb,
        };
      });
    });
  }, [buildAllies]);

  const computeAndGrantSilentRewards = useCallback(
    (waveForInf?: number) => {
      const diffBonus = DIFFICULTY_MULT[difficulty].reward;
      if (mode === 'story') {
        const stageIdx = selectedMapIdx * 5 + (selectedStageInMap - 1);
        const scale = (1 + stageIdx * 0.16) * diffBonus;
        const aliveCount = alliesRef.current.filter((a) => a.hp > 0).length;
        const stars = aliveCount >= 4 ? 3 : aliveCount >= 2 ? 2 : 1;
        const payload: BattleRewardPayload = {
          gems: Math.round(55 * scale),
          gold: Math.round(185 * scale),
          ore: Math.round(16 * scale),
          crestTokens: Math.round(6 * scale),
          mythicTokens: selectedStageInMap === 5 && difficulty !== 'Normal' ? 1 : 0,
          xpScrollsSmall: 1,
          xpScrollsLarge: selectedStageInMap === 5 ? 1 : 0,
          petEggs: selectedStageInMap === 5 && stars === 3 ? 1 : 0,
          beastEggs: 0,
          petEvoStones: selectedStageInMap === 5 ? 1 : 0,
          heroSpinTickets: selectedStageInMap === 5 && Math.random() < 0.45 ? 1 : 0,
          petSpinTickets: selectedStageInMap === 5 && Math.random() < 0.45 ? 1 : 0,
          playerXp: Math.round(45 * scale),
          fragmentMapId: currentMap.id,
          fragments: Math.round((selectedStageInMap === 5 ? 6 : 2) * diffBonus),
          storyStageClearedIndex: stageIdx,
          storyStarsKey: `${currentMap.id}-${selectedStageInMap}-${difficulty}`,
        };
        onApplyRewards(payload);
      } else if (mode === 'infinite') {
        const w = waveForInf ?? infWaveRef.current;
        const isBoss = w % 5 === 0;
        const payload: BattleRewardPayload = {
          gems: Math.round(35 + w * 10),
          gold: Math.round(140 + w * 50),
          ore: Math.round(14 + w * 6),
          crestTokens: isBoss ? 18 + w * 2 : 5 + Math.floor(w / 2),
          mythicTokens: isBoss && w >= 10 ? 2 : 0,
          xpScrollsSmall: 1,
          xpScrollsLarge: isBoss ? 1 : 0,
          petEggs: isBoss && Math.random() < 0.45 ? 1 : 0,
          beastEggs: isBoss && w % 10 === 0 ? 1 : 0,
          petEvoStones: isBoss ? 1 : 0,
          heroSpinTickets: isBoss && w % 10 === 0 ? 1 : 0,
          petSpinTickets: isBoss ? 1 : 0,
          playerXp: 30 + w * 6,
          infiniteWaveReached: w,
        };
        onApplyRewards(payload);
      } else {
        const raidIdx = RAIDS.findIndex((r) => r.id === selectedRaidId);
        const scale = (1 + raidIdx * 0.6) * diffBonus;
        let droppedSecret: OwnedGear | undefined;
        const dropChance = difficulty === 'Abyss' ? 0.25 : difficulty === 'Nightmare' ? 0.14 : 0.06;
        if (Math.random() < dropChance) {
          const rolled = rollGearStats();
          droppedSecret = {
            instanceId: uid('gear'),
            templateId: currentRaid.secretWeaponId,
            grade: rolled.grade,
            rollPct: rolled.rollPct,
            upgradeLevel: 0,
          };
        }
        const payload: BattleRewardPayload = {
          gems: Math.round(280 * scale),
          gold: Math.round(1200 * scale),
          ore: Math.round(95 * scale),
          crestTokens: Math.round(35 * scale),
          mythicTokens: Math.round(3 * diffBonus),
          xpScrollsSmall: 3,
          xpScrollsLarge: 2,
          petEggs: Math.random() < 0.35 ? 1 : 0,
          beastEggs: difficulty === 'Abyss' && Math.random() < 0.35 ? 1 : 0,
          petEvoStones: 2,
          heroSpinTickets: 1,
          petSpinTickets: 1,
          playerXp: Math.round(140 * scale),
          raidMedalType: selectedRaidId,
          raidMedals: Math.round(5 * diffBonus),
          newGear: droppedSecret,
          isRaidClear: true,
        };
        onApplyRewards(payload);
      }
    },
    [difficulty, mode, selectedMapIdx, selectedStageInMap, currentMap.id, selectedRaidId, currentRaid.secretWeaponId, onApplyRewards]
  );

  // Perform a unit turn (fires pixel rajada/poder on EVERY attack & ult)
  const executeSkillOrAttack = useCallback(
    (actorUid: string, forceUlt = false) => {
      const allA = alliesRef.current.map((u) => ({ ...u }));
      const allE = enemiesRef.current.map((u) => ({ ...u }));

      const actor = [...allA, ...allE].find((u) => u.uid === actorUid);
      if (!actor || actor.hp <= 0) return;

      if (actor.burnTurns > 0) {
        const burnDmg = Math.max(25, Math.round(actor.maxHp * 0.06));
        actor.hp = Math.max(0, actor.hp - burnDmg);
        actor.burnTurns -= 1;
        spawnPopup(actor.uid, `-${burnDmg}`, 'status');
        if (actor.hp <= 0) {
          setAllies(allA);
          setEnemies(allE);
          return;
        }
      }

      if (actor.stunTurns > 0) {
        actor.stunTurns -= 1;
        actor.atb = 0;
        spawnPopup(actor.uid, 'PARADO', 'status');
        setAllies(allA);
        setEnemies(allE);
        return;
      }

      const targets = actor.side === 'ally' ? allE.filter((e) => e.hp > 0) : allA.filter((a) => a.hp > 0);
      const friends = actor.side === 'ally' ? allA.filter((a) => a.hp > 0) : allE.filter((e) => e.hp > 0);
      if (targets.length === 0) return;

      const tpl = actor.templateId ? HERO_MAP[actor.templateId] : null;
      const canUlt = actor.energy >= 100 && (forceUlt || autoModeRef.current || actor.side === 'enemy');
      const isUlt = canUlt && (actor.side === 'ally' ? !!tpl : true);

      setAnimatingUid({ uid: actor.uid, kind: 'atk' });
      setCastingUid(actor.uid);
      setTimeout(() => {
        setAnimatingUid(null);
        setCastingUid(null);
      }, 300);

      // Every hero & enemy launches a visible pixel rajada / poder!
      spawnProjectile(actor.element, actor.weapon, isUlt, actor.side);
      if (actor.role === 'Ranged' || actor.weapon === 'gun' || actor.weapon === 'orb' || actor.weapon === 'staff') {
        sfx.blaster();
      }

      if (isUlt) {
        actor.energy = 0;
        sfx.skill();
      } else {
        actor.energy = Math.min(100, actor.energy + 36);
      }
      actor.atb = 0;

      const atkPower = actor.atk * (actor.atkBuffTurns > 0 ? 1.3 : 1.0);
      if (actor.atkBuffTurns > 0) actor.atkBuffTurns -= 1;

      const hitIds: string[] = [];
      let dealtTotal = 0;

      if (isUlt && tpl && actor.side === 'ally') {
        const skill = tpl.skill;
        showSkillTicker(`${skill.name.toUpperCase()}`);

        if (skill.targetType === 'teamHeal' || skill.targetType === 'teamBuff') {
          friends.forEach((f) => {
            if (f.moonlessTurns > 0) {
              spawnPopup(f.uid, 'Sem Lua!', 'status');
            } else {
              const healAmt = Math.round(atkPower * skill.multiplier * 0.9);
              f.hp = Math.min(f.maxHp, f.hp + healAmt);
              spawnPopup(f.uid, `+${healAmt}`, 'heal');
            }
            if (skill.targetType === 'teamBuff') f.atkBuffTurns = 3;
            if (skill.effect === 'cleanse') {
              f.burnTurns = 0;
              f.armorBreakTurns = 0;
            }
            if (skill.effect === 'shield') {
              const sh = Math.round(actor.maxHp * 0.22);
              f.shield += sh;
              spawnPopup(f.uid, `+${sh}`, 'shield');
            }
          });
        } else {
          const hitList =
            skill.targetType === 'aoe'
              ? targets
              : skill.targetType === 'frontline'
                ? targets.slice(0, 2)
                : [targets[0]];

          hitList.forEach((t) => {
            hitIds.push(t.uid);
            const elemMult = getElementMultiplier(actor.element, t.element);
            const defEffective = t.armorBreakTurns > 0 ? t.def * 0.65 : t.def;
            const isCrit = Math.random() * 100 < actor.crit;
            const raw = atkPower * skill.multiplier * elemMult * (100 / (100 + defEffective * 0.8));
            let dmg = Math.max(20, Math.round(raw * (isCrit ? 1.65 : 1.0) * (0.94 + Math.random() * 0.12)));
            dealtTotal += dmg;

            if (t.shield > 0) {
              const absorbed = Math.min(t.shield, dmg);
              t.shield -= absorbed;
              dmg -= absorbed;
            }
            t.hp = Math.max(0, t.hp - dmg);
            spawnPopup(t.uid, `${dmg}`, isCrit ? 'crit' : 'dmg');

            if (skill.effect === 'timeStop') {
              t.stunTurns = Math.max(t.stunTurns, 2);
              t.energy = Math.max(0, t.energy - 35);
            } else if (skill.effect === 'stun') {
              t.stunTurns = Math.max(t.stunTurns, 1);
            } else if (skill.effect === 'burn') {
              t.burnTurns = 3;
            } else if (skill.effect === 'moonless') {
              t.moonlessTurns = 3;
            } else if (skill.effect === 'energyDrain') {
              t.energy = Math.max(0, t.energy - 45);
            } else if (skill.effect === 'armorBreak') {
              t.armorBreakTurns = 3;
            }
          });

          if (skill.effect === 'shield') {
            const sh = Math.round(actor.maxHp * 0.35);
            actor.shield += sh;
            spawnPopup(actor.uid, `+${sh}`, 'shield');
          }
        }
      } else {
        const target = targets.find((t) => t.role === 'Tank') || targets[0];
        hitIds.push(target.uid);
        const elemMult = getElementMultiplier(actor.element, target.element);
        const defEffective = target.armorBreakTurns > 0 ? target.def * 0.65 : target.def;
        const isCrit = Math.random() * 100 < actor.crit;
        const mult = isUlt ? 1.75 : 1.0;
        const raw = atkPower * mult * elemMult * (100 / (100 + defEffective * 0.8));
        let dmg = Math.max(15, Math.round(raw * (isCrit ? 1.6 : 1.0) * (0.92 + Math.random() * 0.16)));
        if (actor.side === 'ally') dealtTotal += dmg;

        if (isCrit) sfx.crit();
        else sfx.hit();

        if (target.shield > 0) {
          const absorbed = Math.min(target.shield, dmg);
          target.shield -= absorbed;
          dmg -= absorbed;
        }
        target.hp = Math.max(0, target.hp - dmg);
        target.energy = Math.min(100, target.energy + 12);

        if (target.hp <= 0 && target.templateId === 'soul_king' && !target.reviveUsed) {
          target.reviveUsed = true;
          target.hp = target.maxHp;
          target.energy = 100;
          spawnPopup(target.uid, 'REVIVEU!', 'heal');
        } else {
          spawnPopup(target.uid, `${dmg}`, isCrit ? 'crit' : 'dmg');
        }
      }

      if (actor.side === 'ally' && dealtTotal > 0) {
        setDamageByUnit((prev) => ({
          ...prev,
          [actor.uid]: (prev[actor.uid] || 0) + dealtTotal,
        }));
      }

      if (hitIds.length > 0) {
        setHitTargetUids(hitIds);
        setTimeout(() => setHitTargetUids([]), 250);
      }

      if (actor.armorBreakTurns > 0) actor.armorBreakTurns -= 1;
      if (actor.moonlessTurns > 0) actor.moonlessTurns -= 1;

      alliesRef.current = allA;
      enemiesRef.current = allE;
      setAllies(allA);
      setEnemies(allE);
    },
    [showSkillTicker, spawnPopup, spawnProjectile]
  );

  // Continuous Real-Time ATB Loop + Seamless Silent Stage Transitions (NO completion modal!)
  useEffect(() => {
    const tickMs = Math.round(130 / speed);
    const timer = setInterval(() => {
      if (pausedRef.current) return;

      const curAllies = alliesRef.current;
      const curEnemies = enemiesRef.current;
      const aliveA = curAllies.filter((a) => a.hp > 0);
      const aliveE = curEnemies.filter((e) => e.hp > 0);

      // All enemies defeated -> silently reward and seamlessly advance without showing any "stage finished" popup!
      if (aliveE.length === 0 && !stageLockRef.current) {
        stageLockRef.current = true;
        if (mode === 'story') {
          computeAndGrantSilentRewards();
          // Silently advance 1 -> 2 -> 3 -> 4 -> 5 -> next map 1 (loops cleanly at final stage)
          let nextStage = selectedStageInMap + 1;
          let nextMap = selectedMapIdx;
          if (nextStage > 5) {
            nextStage = 1;
            nextMap = selectedMapIdx + 1 < STORY_MAPS.length ? selectedMapIdx + 1 : 0;
          }
          setAllies((prev) =>
            prev.map((a) =>
              a.hp > 0 ? { ...a, hp: Math.min(a.maxHp, a.hp + Math.round(a.maxHp * 0.35)) } : a
            )
          );
          onChangeStage(nextMap, nextStage);
        } else if (mode === 'infinite') {
          const clearedWave = infWaveRef.current;
          computeAndGrantSilentRewards(clearedWave);
          const nextWave = clearedWave + 1;
          setInfiniteWave(nextWave);
          infWaveRef.current = nextWave;
          setAllies((prev) =>
            prev.map((a) =>
              a.hp > 0 ? { ...a, hp: Math.min(a.maxHp, a.hp + Math.round(a.maxHp * 0.25)) } : a
            )
          );
          const nextEnemies = buildEnemiesForWave(nextWave);
          enemiesRef.current = nextEnemies;
          setEnemies(nextEnemies);
          stageLockRef.current = false;
        } else {
          computeAndGrantSilentRewards();
          setAllies((prev) =>
            prev.map((a) => ({ ...a, hp: a.maxHp }))
          );
          const nextEnemies = buildEnemiesForWave(1);
          enemiesRef.current = nextEnemies;
          setEnemies(nextEnemies);
          stageLockRef.current = false;
        }
        return;
      }

      // All allies defeated -> seamlessly recover & restart wave so gameplay stays uninterrupted
      if (aliveA.length === 0 && curAllies.length > 0 && !stageLockRef.current) {
        stageLockRef.current = true;
        const freshAllies = buildAllies();
        alliesRef.current = freshAllies;
        setAllies(freshAllies);

        if (mode === 'infinite') {
          setInfiniteWave(1);
          infWaveRef.current = 1;
        }
        const resetEnemies = buildEnemiesForWave(1);
        enemiesRef.current = resetEnemies;
        setEnemies(resetEnemies);
        setTimeout(() => {
          stageLockRef.current = false;
        }, 180);
        return;
      }

      if (aliveE.length === 0 || aliveA.length === 0) return;

      // Pet periodic rajada/poder
      if (equippedPetTpl) {
        const nextCd = petCdRef.current + 1;
        if (nextCd >= 16) {
          setPetCooldown(0);
          petCdRef.current = 0;
          const evoStage = equippedPet?.evolutionStage || 1;
          const evoScale = evoStage === 3 ? 1.85 : evoStage === 2 ? 1.35 : 1.0;

          if (equippedPetTpl.category === 'Support' || equippedPetTpl.category === 'Defense') {
            setAllies((prev) =>
              prev.map((a) =>
                a.hp > 0
                  ? {
                      ...a,
                      hp: Math.min(a.maxHp, a.hp + Math.round(a.maxHp * 0.14 * evoScale)),
                      energy: Math.min(100, a.energy + 15),
                    }
                  : a
              )
            );
          } else {
            spawnProjectile('Fire', 'orb', evoStage >= 2, 'ally');
            const petDmg = Math.round(aliveA[0].atk * 1.45 * evoScale);
            setEnemies((prev) =>
              prev.map((e) => (e.hp > 0 ? { ...e, hp: Math.max(0, e.hp - petDmg) } : e))
            );
            if (aliveE[0]) spawnPopup(aliveE[0].uid, `PET -${petDmg}`, 'crit');
          }
        } else {
          setPetCooldown(nextCd);
          petCdRef.current = nextCd;
        }
      }

      // Advance ATB
      let readyUid: string | null = null;
      let highestAtb = 99;

      const updatedAllies = curAllies.map((u) => {
        if (u.hp <= 0) return u;
        const nextAtb = u.atb + u.spd * 0.22;
        if (nextAtb >= 100 && nextAtb > highestAtb) {
          highestAtb = nextAtb;
          readyUid = u.uid;
        }
        return { ...u, atb: nextAtb };
      });

      const updatedEnemies = curEnemies.map((u) => {
        if (u.hp <= 0) return u;
        const nextAtb = u.atb + u.spd * 0.22;
        if (nextAtb >= 100 && nextAtb > highestAtb) {
          highestAtb = nextAtb;
          readyUid = u.uid;
        }
        return { ...u, atb: nextAtb };
      });

      alliesRef.current = updatedAllies;
      enemiesRef.current = updatedEnemies;
      setAllies(updatedAllies);
      setEnemies(updatedEnemies);

      if (readyUid) {
        executeSkillOrAttack(readyUid, false);
      }
    }, tickMs);

    return () => clearInterval(timer);
  }, [
    speed,
    mode,
    selectedMapIdx,
    selectedStageInMap,
    equippedPet,
    equippedPetTpl,
    computeAndGrantSilentRewards,
    onChangeStage,
    buildAllies,
    buildEnemiesForWave,
    executeSkillOrAttack,
    spawnPopup,
    spawnProjectile,
  ]);

  // Strictly hide eliminated enemies immediately!
  const visibleEnemies = enemies.filter((e) => e.hp > 0);
  const activeBoss = visibleEnemies.find((e) => e.isBoss) || null;
  const frontCount = Math.ceil(allies.length / 2);
  const frontAllies = allies.slice(0, frontCount);
  const backAllies = allies.slice(frontCount, 6);

  const playerMaxXp = saveState.progress.playerLevel * 150;
  const waveTitle =
    mode === 'story'
      ? `Onda ${selectedMapIdx * 5 + selectedStageInMap}`
      : mode === 'infinite'
        ? `Onda ${infiniteWave}`
        : `${currentRaid.name}`;
  const bestLabel =
    mode === 'infinite'
      ? saveState.progress.infiniteBestWave
      : Math.max(1, saveState.progress.highestStoryStage + 1);
  const isBossPhase =
    (mode === 'story' && selectedStageInMap === 5) ||
    (mode === 'infinite' && infiniteWave % 5 === 0) ||
    mode === 'raid';

  useEffect(() => {
    sfx.setBossMode(isBossPhase);
  }, [isBossPhase]);

  const squadOwnedMap = useMemo(() => {
    const map: Record<string, OwnedHero> = {};
    saveState.heroes.forEach((h) => {
      map[h.instanceId] = h;
    });
    return map;
  }, [saveState.heroes]);

  const totalDamageDealt = Object.values(damageByUnit).reduce((a, b) => a + b, 0);

  const LEFT_DOCK: {
    id: RobloxMenuTab;
    label: string;
    bg: string;
    icon: React.ReactNode;
    badge?: boolean;
  }[] = [
    {
      id: 'play',
      label: 'JOGAR',
      bg: 'from-orange-500 to-rose-600 border-amber-300',
      icon: <Swords className="w-6 h-6 text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.65)]" />,
    },
    {
      id: 'heroes',
      label: 'HERÓIS',
      bg: 'from-violet-600 to-indigo-800 border-violet-300',
      icon: <Users className="w-6 h-6 text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.65)]" />,
      badge: saveState.resources.xpScrollsSmall + saveState.resources.xpScrollsLarge >= 3,
    },
    {
      id: 'bag',
      label: 'BAG',
      bg: 'from-amber-600 to-orange-800 border-amber-300',
      icon: <Backpack className="w-6 h-6 text-amber-100 drop-shadow-[0_2px_0_rgba(0,0,0,0.65)]" />,
    },
    {
      id: 'pets',
      label: 'MASCOTES',
      bg: 'from-emerald-500 to-teal-800 border-emerald-300',
      icon: <Egg className="w-6 h-6 text-amber-200 drop-shadow-[0_2px_0_rgba(0,0,0,0.65)]" />,
      badge: saveState.resources.petEggs + saveState.resources.beastEggs > 0,
    },
    {
      id: 'guild',
      label: 'GUILDA',
      bg: 'from-emerald-600 to-indigo-800 border-emerald-300',
      icon: <Shield className="w-6 h-6 text-amber-300 drop-shadow-[0_2px_0_rgba(0,0,0,0.65)]" />,
    },
    {
      id: 'more',
      label: 'MAIS',
      bg: 'from-sky-500 to-blue-800 border-sky-300',
      icon: <MoreHorizontal className="w-6 h-6 text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.65)]" />,
    },
    {
      id: 'shop',
      label: 'LOJA',
      bg: 'from-rose-500 to-pink-800 border-rose-300',
      icon: <Gem className="w-6 h-6 text-pink-200 drop-shadow-[0_2px_0_rgba(0,0,0,0.65)]" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 w-full h-[100dvh] overflow-hidden bg-[#120A10] flex flex-col justify-between select-none touch-manipulation"
      onPointerDown={() => {
        if (bgmEnabled) sfx.startMusic();
      }}
    >
      {/* Full-Screen Pixel Japanese Temple / Dojo Backdrop */}
      <img
        src={ARENA_BACKDROP}
        alt="Arena Anime Pixel Legends"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover pixelated opacity-80 pointer-events-none"
      />
      {/* Warm Crimson & Golden Dojo Atmospheric Tint matching the Roblox reference */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#2A0B14]/70 via-[#381410]/25 to-[#160A10]/88 pointer-events-none" />

      {/* ================= TOP ROBLOX HUD BAR ================= */}
      <header className="relative z-20 px-3 sm:px-5 pt-2.5 flex items-start justify-between gap-2">
        {/* Top-Left: Nível + XP Bar + Current Map Strip */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="bg-[#18121E]/95 border-2 border-amber-400 px-2.5 py-1.5 flex items-center gap-2.5 shadow-[0_3px_0_#07050A]">
            <div className="font-pixel text-xs sm:text-sm text-amber-300 whitespace-nowrap">
              Nível <span className="text-white">{saveState.progress.playerLevel}</span>
            </div>
            <div className="w-28 sm:w-40 h-5 bg-[#2A1E36] border border-purple-400/50 relative overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.round((saveState.progress.playerXp / playerMaxXp) * 100))}%` }}
              />
              <span className="absolute inset-0 flex items-center justify-center font-mono-num text-[10px] font-bold text-white drop-shadow-[0_1px_1px_#000]">
                {saveState.progress.playerXp} / {playerMaxXp} XP
              </span>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 bg-[#140E1A]/90 border border-amber-500/40 px-2.5 py-1 text-[10px] font-pixel text-slate-200 w-fit">
            <span className="text-amber-300">
              {mode === 'story'
                ? `${currentMap.name} (${selectedStageInMap}/5)`
                : mode === 'infinite'
                  ? 'MODO INFINITO'
                  : currentRaid.name}
            </span>
            {skillBanner && <span className="text-cyan-300">· {skillBanner}</span>}
          </div>
        </div>

        {/* Top-Center: Onda / Best / Boss Banner + PAUSA / 2x / AUTOMÁTICO */}
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <div className="bg-[#18121E]/95 border-2 border-amber-400 px-4 sm:px-7 py-1.5 text-center shadow-[0_3px_0_#07050A] min-w-[190px] sm:min-w-[260px]">
            <div className="font-pixel text-sm sm:text-lg text-amber-300 tracking-wide leading-tight">
              {waveTitle}
            </div>
            <div className="flex items-center justify-center gap-3 text-[10px] font-mono-num mt-0.5">
              <span className="text-slate-300">MELHORES {bestLabel}</span>
              {isBossPhase && <span className="text-amber-400 font-bold">Onda de Chefes!</span>}
              <span className="text-orange-300 hidden sm:inline">{squadPower.toLocaleString('pt-BR')}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => {
                sfx.click();
                setPaused((p) => !p);
              }}
              className={`pixel-btn px-3 sm:px-4 py-1 text-[10px] sm:text-xs font-pixel font-bold cursor-pointer flex items-center gap-1 ${
                paused ? 'bg-amber-400 text-slate-950' : 'bg-[#6D55D6] text-white'
              }`}
            >
              {paused ? <Play className="w-3 h-3 fill-current" /> : <Pause className="w-3 h-3" />}
              {paused ? 'RETOMAR' : 'PAUSA'}
            </button>

            <button
              onClick={() => {
                sfx.click();
                setSpeed((s) => (s === 1 ? 2 : s === 2 ? 3 : 1));
              }}
              className="pixel-btn px-3 sm:px-4 py-1 text-[10px] sm:text-xs font-pixel font-bold bg-[#1D8CE0] text-white cursor-pointer flex items-center gap-1"
            >
              <FastForward className="w-3 h-3" />
              {speed}x
            </button>

            <button
              onClick={() => {
                sfx.click();
                setAutoMode((v) => !v);
              }}
              className={`pixel-btn px-3 sm:px-4 py-1 text-[10px] sm:text-xs font-pixel font-bold cursor-pointer ${
                autoMode ? 'bg-[#22C55E] text-slate-950' : 'bg-[#252E47] text-slate-300'
              }`}
            >
              AUTOMÁTICO
            </button>
          </div>
        </div>

        {/* Top-Right: Mythic Ruby, Blue Gems (+), Audio Buttons & ESTATÍSTICAS */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5">
            <div className="hidden md:flex items-center gap-1.5 bg-[#18121E]/95 border-2 border-amber-400 px-2.5 py-1.5 shadow-[0_3px_0_#07050A]">
              <Gem className="w-4 h-4 text-rose-400" />
              <span className="font-mono-num text-xs font-bold text-white">
                {saveState.resources.mythicTokens.toLocaleString('pt-BR')}
              </span>
            </div>

            <div className="flex items-center bg-[#18121E]/95 border-2 border-amber-400 shadow-[0_3px_0_#07050A]">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5">
                <Gem className="w-4 h-4 text-sky-400" />
                <span className="font-mono-num text-xs sm:text-sm font-bold text-white">
                  {saveState.resources.gems.toLocaleString('pt-BR')}
                </span>
              </div>
              <button
                onClick={() => {
                  sfx.click();
                  onOpenMenu('shop');
                }}
                aria-label="Abrir Loja"
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-1.5 py-1.5 border-l-2 border-amber-400 cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 relative">
            <button
              onClick={() => {
                onToggleBgm();
              }}
              title={bgmEnabled ? 'Desligar Música' : 'Ligar Música'}
              className={`pixel-btn p-1.5 text-xs cursor-pointer ${
                bgmEnabled ? 'bg-[#1D2842] text-amber-300' : 'bg-[#17121D] text-slate-500'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => {
                onToggleSound();
              }}
              title={saveState.soundEnabled ? 'Silenciar Efeitos' : 'Ativar Efeitos'}
              className={`pixel-btn p-1.5 text-xs cursor-pointer ${
                saveState.soundEnabled ? 'bg-[#1D2842] text-emerald-300' : 'bg-[#17121D] text-slate-500'
              }`}
            >
              {saveState.soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={() => {
                sfx.click();
                if (onOpenAccount) onOpenAccount();
                else onOpenMenu('more');
              }}
              title={cloudUserEmail ? `Conta conectada: ${cloudUserEmail}` : 'Conectar Conta na Nuvem'}
              className={`pixel-btn px-2.5 py-1.5 text-[10px] font-pixel flex items-center gap-1 cursor-pointer ${
                cloudSyncStatus === 'synced'
                  ? 'bg-emerald-950/90 border border-emerald-400 text-emerald-200'
                  : cloudSyncStatus === 'syncing'
                    ? 'bg-amber-950/90 border border-amber-400 text-amber-200'
                    : cloudSyncStatus === 'error'
                      ? 'bg-rose-950/90 border border-rose-400 text-rose-200'
                      : 'bg-[#1D2842] border border-sky-400/60 text-sky-200'
              }`}
            >
              {cloudSyncStatus === 'error' ? (
                <CloudOff className="w-3.5 h-3.5 text-rose-300" />
              ) : (
                <Cloud className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {cloudSyncStatus === 'synced'
                  ? 'SALVO'
                  : cloudSyncStatus === 'syncing'
                    ? 'SALVANDO'
                    : 'CONTA'}
              </span>
            </button>

            <button
              onClick={() => {
                sfx.click();
                setStatsOpen((v) => !v);
              }}
              className="pixel-btn bg-[#18121E]/95 border border-sky-400/70 px-3 py-1.5 text-[10px] sm:text-xs font-pixel text-slate-100 flex items-center gap-1.5 cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />
              ESTATÍSTICAS
            </button>

            {statsOpen && (
              <div className="absolute top-full right-0 mt-1.5 w-64 bg-[#14101D]/95 border-2 border-amber-400 p-3 z-40 shadow-[0_6px_0_#07050A] space-y-2 text-xs">
                <div className="font-pixel text-[11px] text-amber-300 flex justify-between">
                  <span>Dano da Equipe</span>
                  <span className="font-mono-num text-white">{totalDamageDealt.toLocaleString('pt-BR')}</span>
                </div>
                <div className="space-y-1.5">
                  {allies.map((u) => {
                    const dmg = damageByUnit[u.uid] || 0;
                    const pct = totalDamageDealt > 0 ? Math.round((dmg / totalDamageDealt) * 100) : 0;
                    return (
                      <div key={u.uid} className="space-y-0.5">
                        <div className="flex justify-between text-[10px] text-slate-200">
                          <span className="truncate max-w-[120px]">{u.name}</span>
                          <span className="font-mono-num text-sky-300">
                            {dmg.toLocaleString('pt-BR')} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-900">
                          <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="border-t border-white/10 pt-2 grid grid-cols-2 gap-1 font-mono-num text-[10px] text-slate-300">
                  <div>Ouro: {saveState.resources.gold.toLocaleString('pt-BR')}</div>
                  <div>Minério: {saveState.resources.ore.toLocaleString('pt-BR')}</div>
                  <div>Tickets: {saveState.resources.heroSpinTickets + saveState.resources.petSpinTickets}</div>
                  <div>Pedras Pet: {saveState.resources.petEvoStones}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Boss Wide HP Bar just like in the Roblox screenshot */}
      {activeBoss && (
        <div className="relative z-20 mx-auto w-[72%] max-w-2xl mt-1">
          <div className="h-3.5 bg-[#1A0D12] border-2 border-amber-400/80 relative overflow-hidden shadow-[0_2px_0_#000]">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 via-lime-400 to-amber-400 transition-all duration-150"
              style={{ width: `${Math.max(0, Math.round((activeBoss.hp / activeBoss.maxHp) * 100))}%` }}
            />
            <span className="absolute inset-0 flex items-center justify-center font-pixel text-[9px] text-white drop-shadow-[0_1px_1px_#000]">
              CHEFÃO - {activeBoss.name} ({activeBoss.hp.toLocaleString('pt-BR')})
            </span>
          </div>
        </div>
      )}

      {/* ================= CENTER ARENA + LEFT VERTICAL DOCK ================= */}
      <div className="relative z-10 flex-1 flex items-center px-2 sm:px-4 min-h-0">
        {/* Left Vertical Square Icon Dock (Roblox layout) */}
        <nav
          aria-label="Menu Lateral"
          className="relative z-30 flex flex-col gap-1.5 sm:gap-2 py-1 shrink-0"
        >
          {LEFT_DOCK.map((btn) => (
            <button
              key={btn.id}
              onClick={() => {
                sfx.click();
                onOpenMenu(btn.id);
              }}
              className="group relative flex flex-col items-center cursor-pointer"
            >
              <div
                className={`w-11 h-11 sm:w-12 sm:h-12 bg-gradient-to-b ${btn.bg} border-2 rounded-sm flex items-center justify-center shadow-[0_3px_0_#08060C] group-hover:brightness-110 group-active:translate-y-0.5 transition-transform`}
              >
                {btn.icon}
              </div>
              {btn.badge && (
                <span className="absolute -top-1 -right-0.5 w-3 h-3 rounded-full bg-rose-500 border border-white" />
              )}
              <span className="font-pixel text-[8px] sm:text-[9px] text-white drop-shadow-[0_1px_2px_#000] mt-0.5 tracking-tight">
                {btn.label}
              </span>
            </button>
          ))}
        </nav>

        {/* Live Pixel Combat Battlefield */}
        <div className="relative flex-1 h-full flex items-center justify-between px-3 sm:px-12 md:px-16 overflow-hidden">
          {/* Projectile Rajadas Layer */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
            {projectiles.map((proj) => (
              <div
                key={proj.id}
                style={{
                  top: `${proj.topPct}%`,
                  left: proj.fromSide === 'ally' ? '32%' : '64%',
                }}
                className={`absolute ${
                  proj.fromSide === 'ally' ? 'animate-projectile-ally' : 'animate-projectile-enemy'
                }`}
              >
                <ProjectileBurstSprite
                  element={proj.element}
                  weapon={proj.weapon}
                  isUlt={proj.isUlt}
                  fromSide={proj.fromSide}
                />
              </div>
            ))}
          </div>

          {/* LEFT: 4-Hero Squad Formation + Active Evolved Pet */}
          <div className="flex items-center justify-center gap-3 sm:gap-8">
            {equippedPet && equippedPetTpl && (
              <div className="hidden md:flex flex-col items-center gap-1 self-end pb-4">
                <div className="animate-pixel-bob">
                  <PetPixelSprite
                    species={equippedPetTpl.species}
                    primaryColor={equippedPetTpl.primaryColor}
                    secondaryColor={equippedPetTpl.secondaryColor}
                    shiny={equippedPet.shiny}
                    evolutionStage={equippedPet.evolutionStage || 1}
                    size={56}
                  />
                </div>
                <span className="text-[9px] font-pixel text-amber-200 bg-black/75 px-1.5 py-0.5">
                  {equippedPetTpl.name}
                </span>
              </div>
            )}

            <div className="flex flex-col gap-5 sm:gap-8">
              {backAllies.map((unit) => (
                <ArenaUnitSprite
                  key={unit.uid}
                  unit={unit}
                  popups={popups.filter((p) => p.targetUid === unit.uid)}
                  isAnimating={animatingUid?.uid === unit.uid}
                  isCasting={castingUid === unit.uid}
                  isHit={hitTargetUids.includes(unit.uid)}
                  onManualUlt={() => executeSkillOrAttack(unit.uid, true)}
                />
              ))}
            </div>

            <div className="flex flex-col gap-5 sm:gap-8">
              {frontAllies.map((unit) => (
                <ArenaUnitSprite
                  key={unit.uid}
                  unit={unit}
                  popups={popups.filter((p) => p.targetUid === unit.uid)}
                  isAnimating={animatingUid?.uid === unit.uid}
                  isCasting={castingUid === unit.uid}
                  isHit={hitTargetUids.includes(unit.uid)}
                  onManualUlt={() => executeSkillOrAttack(unit.uid, true)}
                />
              ))}
            </div>
          </div>

          {/* RIGHT: Alive Enemies Only (dead enemies removed immediately!) */}
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-8 max-w-[46%]">
            {visibleEnemies.map((enemy) => (
              <ArenaUnitSprite
                key={enemy.uid}
                unit={enemy}
                popups={popups.filter((p) => p.targetUid === enemy.uid)}
                isAnimating={animatingUid?.uid === enemy.uid}
                isCasting={castingUid === enemy.uid}
                isHit={hitTargetUids.includes(enemy.uid)}
              />
            ))}
          </div>
        </div>
      </div>

      {/* ================= BOTTOM ROBLOX SQUAD CARDS + ROLETA BUTTON ================= */}
      <footer className="relative z-20 px-3 sm:px-5 pb-2.5 pt-1 flex items-end justify-between gap-3">
        {/* Active Synergies Pill on Desktop */}
        <div className="hidden xl:flex flex-col gap-1 shrink-0 pb-1">
          <div className="bg-[#18121E]/95 border-2 border-indigo-400/70 px-3 py-1.5 text-[10px] font-pixel text-sky-300 shadow-[0_3px_0_#000]">
            SINERGIAS: <span className="text-emerald-300">{activeTeamUps.length} ATIVAS</span>
          </div>
        </div>

        {/* Active Squad Hero Status Cards (4 to 6 slots) */}
        <div
          className={`flex-1 grid gap-1.5 sm:gap-2 mx-auto ${
            allies.length > 4
              ? 'grid-cols-3 lg:grid-cols-6 max-w-5xl'
              : 'grid-cols-2 md:grid-cols-4 max-w-4xl'
          }`}
        >
          {allies.slice(0, 6).map((unit) => {
            const owned = squadOwnedMap[unit.uid];
            const tpl = unit.templateId ? HERO_MAP[unit.templateId] : null;
            if (!tpl) return null;
            const elem = ELEMENT_INFO[unit.element];
            const hpPct = Math.max(0, Math.min(100, Math.round((unit.hp / unit.maxHp) * 100)));
            const readyUlt = unit.energy >= 100 && unit.hp > 0;

            return (
              <div
                key={unit.uid}
                onClick={() => {
                  if (readyUlt) executeSkillOrAttack(unit.uid, true);
                  else onOpenMenu('heroes');
                }}
                className={`relative bg-[#17121E]/95 border-2 p-1.5 sm:p-2 flex items-center gap-2 shadow-[0_3px_0_#07050A] cursor-pointer transition-colors ${
                  readyUlt
                    ? 'border-amber-300 hover:bg-[#231B2E]'
                    : 'border-slate-500/80 hover:border-amber-400/80'
                } ${unit.hp <= 0 ? 'opacity-50 grayscale' : ''}`}
              >
                <div className="shrink-0 border border-white/20 bg-[#0D0A12]">
                  <HeroPortrait hero={tpl} size={46} awakened={unit.awakened} />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-pixel text-[10px] text-white truncate">{unit.name}</span>
                    <span className={`text-[9px] font-mono-num ${elem.color} shrink-0`}>
                      Nv.{owned?.level || 1}
                    </span>
                  </div>

                  {/* HP Bar */}
                  <div className="w-full h-3.5 bg-[#0A080F] border border-slate-700 relative overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-600 to-green-400 transition-all duration-150"
                      style={{ width: `${hpPct}%` }}
                    />
                    <span className="absolute inset-0 flex items-center justify-center font-mono-num text-[9px] font-bold text-white drop-shadow-[0_1px_1px_#000]">
                      {unit.hp.toLocaleString('pt-BR')} / {unit.maxHp.toLocaleString('pt-BR')}
                    </span>
                  </div>

                  {/* Energy Bar or PRONTO Button */}
                  {readyUlt ? (
                    <div className="w-full py-0.5 bg-amber-400 text-slate-950 font-pixel text-[9px] font-bold text-center tracking-wider">
                      PRONTO
                    </div>
                  ) : (
                    <div className="w-full h-1.5 bg-[#0A080F] border border-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all duration-150"
                        style={{ width: `${Math.min(100, Math.round(unit.energy))}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom-Right Golden ROLETA Button (heroes earned strictly by spinning the Roulette!) */}
        <button
          onClick={() => {
            sfx.click();
            onOpenMenu('shop');
          }}
          className="pixel-btn shrink-0 bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-amber-100 px-3 sm:px-5 py-2 flex flex-col items-center justify-center gap-1 shadow-[0_4px_0_#78350F] cursor-pointer"
        >
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-br from-violet-600 to-indigo-800 border-2 border-white flex items-center justify-center">
            <Disc className="w-4 h-4 text-amber-200" />
          </div>
          <span className="font-pixel text-[10px] sm:text-xs text-slate-950 font-bold tracking-wide">
            ROLETA
          </span>
        </button>
      </footer>
    </div>
  );
};

interface ArenaUnitSpriteProps {
  unit: CombatUnit;
  popups: FloatingPopup[];
  isAnimating: boolean;
  isCasting: boolean;
  isHit: boolean;
  onManualUlt?: () => void;
}

const ArenaUnitSprite: React.FC<ArenaUnitSpriteProps> = ({
  unit,
  popups,
  isAnimating,
  isCasting,
  isHit,
  onManualUlt,
}) => {
  const hpPct = Math.max(0, Math.min(100, Math.round((unit.hp / unit.maxHp) * 100)));
  const tpl = unit.templateId ? HERO_MAP[unit.templateId] : null;
  const dead = unit.hp <= 0;
  const canManualUlt = unit.side === 'ally' && !dead && unit.energy >= 100 && onManualUlt;

  return (
    <div
      className={`relative flex flex-col items-center w-24 sm:w-32 transition-opacity duration-150 ${
        dead ? 'opacity-25 grayscale' : 'opacity-100'
      }`}
    >
      {/* Floating Damage Numbers */}
      {popups.map((p) => (
        <div
          key={p.id}
          className={`absolute -top-4 left-1/2 z-30 pointer-events-none font-pixel font-bold text-xs sm:text-sm whitespace-nowrap animate-float-dmg drop-shadow-[0_2px_0_#000] ${
            p.kind === 'crit'
              ? 'text-amber-300 text-sm sm:text-base'
              : p.kind === 'heal'
                ? 'text-emerald-300'
                : p.kind === 'shield'
                  ? 'text-sky-300'
                  : p.kind === 'status'
                    ? 'text-violet-300'
                    : 'text-white'
          }`}
        >
          {p.text}
        </div>
      ))}

      {/* Overhead Mini Status + HP Bar */}
      <div className="w-20 sm:w-24 mb-0.5 text-center">
        <div className="text-[9px] font-pixel text-white truncate drop-shadow-[0_1px_1px_#000]">
          {unit.name}
        </div>
        <div className="w-full h-2 bg-black/80 border border-black mt-0.5 overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${
              unit.side === 'ally' ? 'bg-emerald-400' : 'bg-rose-500'
            }`}
            style={{ width: `${hpPct}%` }}
          />
        </div>
      </div>

      {/* Animated Side-Profile Pixel Sprite */}
      <div
        onClick={canManualUlt ? onManualUlt : undefined}
        className={`relative ${canManualUlt ? 'cursor-pointer' : ''} ${
          isHit
            ? 'animate-pixel-hit'
            : isAnimating
              ? unit.side === 'ally'
                ? 'animate-attack-right'
                : 'animate-attack-left'
              : !dead
                ? 'animate-pixel-bob'
                : ''
        }`}
      >
        {unit.side === 'ally' && tpl ? (
          <HeroPixelSprite
            recipe={tpl.sprite}
            size={88}
            awakened={unit.awakened}
            casting={isCasting}
          />
        ) : (
          <EnemyPixelSprite
            element={unit.element}
            isBoss={unit.isBoss}
            role={unit.role}
            name={unit.name}
            size={unit.isBoss ? 116 : 86}
          />
        )}
      </div>
    </div>
  );
};
