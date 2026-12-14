import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Cloud,
  CloudOff,
  Coins,
  Gem,
  Gift,
  LogIn,
  LogOut,
  Music,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BattleArena, BattleRewardPayload, RobloxMenuTab } from './components/BattleArena';
import { CodesModal } from './components/CodesModal';
import { CodexAndQuestsView } from './components/CodexAndQuestsView';
import { ForgeAndCrestsView } from './components/ForgeAndCrestsView';
import { ShopAndRouletteView } from './components/ShopAndRouletteView';
import { TeamView } from './components/TeamView';
import { HERO_MAP } from './data/heroes';
import {
  GEAR_MAP,
  PromoCode,
  QUEST_DEFS,
  RAIDS,
  ShopBundleItem,
  ShopSwordItem,
  STORY_MAPS,
  TEAM_UP_BONUSES,
} from './data/worldsAndSystems';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  BattleMode,
  Difficulty,
  OwnedCrest,
  OwnedGear,
  OwnedHero,
  OwnedPet,
  Rarity,
  SaveState,
} from './types/game';
import {
  fetchServerVersionInfo,
  getLocalSaveModifiedMs,
  getOrCreateDeviceAccountId,
  loadCloudPlayerAccount,
  loadGuestAccountFromServer,
  markLocalSaveModified,
  migrateSaveState,
  pickBestSaveState,
  saveCloudPlayerAccount,
  SERVER_SAVE_VERSION,
  syncGuestAccountToServer,
} from './utils/cloudSync';
import {
  computeHeroStats,
  createInitialSaveState,
  getActiveTeamUps,
  loadSaveState,
  MAX_SQUAD_SLOTS,
  persistSaveState,
  rollCrest,
  rollGearStats,
  rollPetFromEgg,
  rollSummonHero,
  SQUAD_SLOT_COSTS,
  uid,
} from './utils/gameMath';
import { sfx } from './utils/sound';

const MENU_TITLES: Record<RobloxMenuTab, string> = {
  play: 'JOGAR · SELECIONAR MODO & FASE',
  heroes: 'HERÓIS · EQUIPE & DESPERTAR',
  bag: 'BAG · FORJA, ESPADAS & BRASÕES',
  pets: 'MASCOTES · OVOS & EVOLUÇÃO',
  guild: 'GUILDA · SINERGIAS & MISSÕES',
  more: 'MAIS · ÍNDICE, CÓDIGOS & ÁUDIO',
  shop: 'ROLETA & LOJA · HERÓIS, PETS & ESPADAS',
};

export function App() {
  const [saveState, setSaveState] = useState<SaveState>(() => migrateSaveState(loadSaveState()));
  const [activeModal, setActiveModal] = useState<RobloxMenuTab | null>(null);
  const [codesOpen, setCodesOpen] = useState(false);
  const [bgmEnabled, setBgmEnabled] = useState(true);

  // Cloud Account & Small Server Sync State
  const deviceAccountId = useMemo(() => getOrCreateDeviceAccountId(), []);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'synced' | 'syncing' | 'local' | 'error'>('local');
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [serverVersion, setServerVersion] = useState<number>(SERVER_SAVE_VERSION);
  const hasCloudDocRef = useRef<boolean>(false);
  const saveStateRef = useRef<SaveState>(saveState);
  const bgmEnabledRef = useRef<boolean>(bgmEnabled);
  saveStateRef.current = saveState;
  bgmEnabledRef.current = bgmEnabled;

  // Arena Mode & Stage State (controlled via JOGAR window and seamless auto-advance)
  const [mode, setMode] = useState<BattleMode>('story');
  const [selectedMapIdx, setSelectedMapIdx] = useState<number>(() =>
    Math.min(STORY_MAPS.length - 1, Math.floor(loadSaveState().progress.highestStoryStage / 5))
  );
  const [selectedStageInMap, setSelectedStageInMap] = useState<number>(
    () => (loadSaveState().progress.highestStoryStage % 5) + 1
  );
  const [difficulty, setDifficulty] = useState<Difficulty>('Normal');
  const [selectedRaidId, setSelectedRaidId] = useState<'gun_devil' | 'twin_devils' | 'siege_golem'>('gun_devil');

  // Check small server version & recover device account backup on startup/mobile reload
  useEffect(() => {
    let active = true;
    (async () => {
      const verInfo = await fetchServerVersionInfo();
      if (active && verInfo?.serverVersion) {
        setServerVersion(verInfo.serverVersion);
      }
      const remoteGuest = await loadGuestAccountFromServer(deviceAccountId);
      if (active && remoteGuest?.saveState) {
        const best = pickBestSaveState(
          saveStateRef.current,
          getLocalSaveModifiedMs(),
          remoteGuest.saveState,
          remoteGuest.updatedAt
        );
        setSaveState(migrateSaveState(best));
      }
    })();
    return () => {
      active = false;
    };
  }, [deviceAccountId]);

  // Listen to Firebase Auth state & auto-restore / migrate cloud account across app updates
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setCloudUser(null);
        hasCloudDocRef.current = false;
        setCloudSyncStatus('local');
        return;
      }

      setCloudUser(user);
      setCloudSyncStatus('syncing');
      setCloudMessage(null);

      try {
        const loaded = await loadCloudPlayerAccount(user.uid);
        if (loaded.exists && loaded.saveState) {
          hasCloudDocRef.current = true;
          const best = pickBestSaveState(
            saveStateRef.current,
            getLocalSaveModifiedMs(),
            loaded.saveState,
            loaded.clientUpdatedAtMs
          );
          const migrated = migrateSaveState(best);
          setSaveState(migrated);
          setBgmEnabled(loaded.bgmEnabled);
          persistSaveState(migrated);
          setCloudSyncStatus('synced');
        } else {
          hasCloudDocRef.current = false;
          if (user.emailVerified) {
            await saveCloudPlayerAccount(user, saveStateRef.current, bgmEnabledRef.current, false);
            hasCloudDocRef.current = true;
          }
          setCloudSyncStatus('synced');
        }
      } catch (err) {
        setCloudSyncStatus('error');
        setCloudMessage(err instanceof Error ? err.message : 'Erro ao carregar conta na nuvem.');
      }
    });

    return () => unsubscribe();
  }, []);

  // Persist locally immediately + debounce sync to Express small server & Firestore cloud
  useEffect(() => {
    sfx.sfxEnabled = saveState.soundEnabled;
    persistSaveState(saveState);
    markLocalSaveModified();

    const timer = window.setTimeout(async () => {
      await syncGuestAccountToServer(deviceAccountId, saveState);
      if (cloudUser && cloudUser.emailVerified) {
        setCloudSyncStatus('syncing');
        try {
          await saveCloudPlayerAccount(cloudUser, saveState, bgmEnabled, hasCloudDocRef.current);
          hasCloudDocRef.current = true;
          setCloudSyncStatus('synced');
        } catch (err) {
          setCloudSyncStatus('error');
          setCloudMessage(err instanceof Error ? err.message : 'Falha ao salvar na nuvem.');
        }
      }
    }, 1400);

    return () => clearTimeout(timer);
  }, [saveState, bgmEnabled, cloudUser, deviceAccountId]);

  useEffect(() => {
    sfx.setBgmEnabled(bgmEnabled);
  }, [bgmEnabled]);

  useEffect(() => {
    return () => {
      sfx.stopMusic();
    };
  }, []);

  const handleGoogleSignIn = async () => {
    sfx.click();
    setCloudMessage(null);
    setCloudSyncStatus('syncing');
    try {
      await signInWithGoogle();
    } catch (err) {
      setCloudSyncStatus(cloudUser ? 'synced' : 'local');
      const msg = err instanceof Error ? err.message : 'Login cancelado.';
      if (!msg.includes('popup-closed-by-user')) {
        setCloudMessage(msg);
      }
    }
  };

  const handleGoogleSignOut = async () => {
    sfx.click();
    await signOutUser();
    setCloudMessage('Você desconectou sua conta Google. O progresso local e do servidor continua salvo.');
  };

  const handleManualSyncNow = async () => {
    sfx.click();
    setCloudMessage(null);
    setCloudSyncStatus('syncing');
    const serverOk = await syncGuestAccountToServer(deviceAccountId, saveStateRef.current);
    if (cloudUser && cloudUser.emailVerified) {
      try {
        await saveCloudPlayerAccount(
          cloudUser,
          saveStateRef.current,
          bgmEnabledRef.current,
          hasCloudDocRef.current
        );
        hasCloudDocRef.current = true;
        setCloudSyncStatus('synced');
        setCloudMessage('Conta sincronizada na nuvem e no servidor com sucesso!');
      } catch (err) {
        setCloudSyncStatus('error');
        setCloudMessage(err instanceof Error ? err.message : 'Erro ao sincronizar.');
      }
    } else {
      setCloudSyncStatus('local');
      setCloudMessage(
        serverOk
          ? 'Salvo no servidor local! Entre com Google para salvar também na nuvem entre dispositivos.'
          : 'Salvo no navegador local.'
      );
    }
  };

  const activeTeamUps = useMemo(
    () => getActiveTeamUps(saveState.squad, saveState.heroes),
    [saveState.squad, saveState.heroes]
  );

  const handleApplyBattleRewards = (rewards: BattleRewardPayload) => {
    setSaveState((prev) => {
      let nextXp = prev.progress.playerXp + rewards.playerXp;
      let nextLvl = prev.progress.playerLevel;
      while (nextXp >= nextLvl * 150) {
        nextXp -= nextLvl * 150;
        nextLvl += 1;
      }

      const nextFragments = { ...prev.resources.fragments };
      if (rewards.fragmentMapId && rewards.fragments) {
        nextFragments[rewards.fragmentMapId] =
          (nextFragments[rewards.fragmentMapId] || 0) + rewards.fragments;
      }

      const nextStars = { ...prev.progress.stageStars };
      if (rewards.storyStarsKey) {
        nextStars[rewards.storyStarsKey] = 3;
      }

      const nextHighestStory =
        rewards.storyStageClearedIndex !== undefined
          ? Math.max(prev.progress.highestStoryStage, rewards.storyStageClearedIndex + 1)
          : prev.progress.highestStoryStage;

      const nextInfBest =
        rewards.infiniteWaveReached !== undefined
          ? Math.max(prev.progress.infiniteBestWave, rewards.infiniteWaveReached)
          : prev.progress.infiniteBestWave;

      return {
        ...prev,
        resources: {
          ...prev.resources,
          gems: prev.resources.gems + rewards.gems,
          gold: prev.resources.gold + rewards.gold,
          ore: prev.resources.ore + rewards.ore,
          crestTokens: prev.resources.crestTokens + rewards.crestTokens,
          mythicTokens: prev.resources.mythicTokens + rewards.mythicTokens,
          xpScrollsSmall: prev.resources.xpScrollsSmall + rewards.xpScrollsSmall,
          xpScrollsLarge: prev.resources.xpScrollsLarge + rewards.xpScrollsLarge,
          petEggs: prev.resources.petEggs + rewards.petEggs,
          beastEggs: prev.resources.beastEggs + rewards.beastEggs,
          petEvoStones: prev.resources.petEvoStones + (rewards.petEvoStones || 0),
          heroSpinTickets: prev.resources.heroSpinTickets + (rewards.heroSpinTickets || 0),
          petSpinTickets: prev.resources.petSpinTickets + (rewards.petSpinTickets || 0),
          gunDevilMedals:
            prev.resources.gunDevilMedals + (rewards.raidMedalType === 'gun_devil' ? rewards.raidMedals || 0 : 0),
          twinDevilsMedals:
            prev.resources.twinDevilsMedals + (rewards.raidMedalType === 'twin_devils' ? rewards.raidMedals || 0 : 0),
          siegeGolemMedals:
            prev.resources.siegeGolemMedals + (rewards.raidMedalType === 'siege_golem' ? rewards.raidMedals || 0 : 0),
          fragments: nextFragments,
        },
        gearInventory: rewards.newGear ? [rewards.newGear, ...prev.gearInventory] : prev.gearInventory,
        progress: {
          ...prev.progress,
          playerLevel: nextLvl,
          playerXp: nextXp,
          highestStoryStage: nextHighestStory,
          stageStars: nextStars,
          infiniteBestWave: nextInfBest,
          stats: {
            ...prev.progress.stats,
            battlesWon: prev.progress.stats.battlesWon + 1,
            raidsCleared: prev.progress.stats.raidsCleared + (rewards.isRaidClear ? 1 : 0),
          },
        },
      };
    });
  };

  const handleSpinHeroWheel = (
    count: 1 | 5,
    useTickets: boolean
  ): { instanceId: string; templateId: string; rarity: Rarity; isNew: boolean }[] => {
    const costGems = count === 1 ? 250 : 1150;
    if (useTickets && saveState.resources.heroSpinTickets < count) return [];
    if (!useTickets && saveState.resources.gems < costGems) return [];

    let pLeg = saveState.progress.summonPityLegendary;
    let pMyth = saveState.progress.summonPityMythic;
    let pSec = saveState.progress.summonPitySecret;
    const known = new Set(saveState.discoveredHeroIds);
    const templateToInstance = new Map<string, string>(
      saveState.heroes.map((h) => [h.templateId, h.instanceId])
    );
    const items: { instanceId: string; templateId: string; rarity: Rarity; isNew: boolean }[] = [];

    for (let i = 0; i < count; i++) {
      const pull = rollSummonHero(pLeg, pMyth, pSec);
      const isNew = !known.has(pull.templateId);
      known.add(pull.templateId);
      let instanceId = templateToInstance.get(pull.templateId);
      if (!instanceId) {
        instanceId = uid('hero');
        templateToInstance.set(pull.templateId, instanceId);
      }
      items.push({ instanceId, templateId: pull.templateId, rarity: pull.rarity, isNew });
      pLeg = pull.resetLeg ? 0 : pLeg + 1;
      pMyth = pull.resetMythic ? 0 : pMyth + 1;
      pSec = pull.resetSecret ? 0 : pSec + 1;
    }

    setSaveState((prev) => {
      const updatedHeroes = [...prev.heroes];
      items.forEach((res) => {
        const existingIdx = updatedHeroes.findIndex((h) => h.templateId === res.templateId);
        if (existingIdx >= 0) {
          updatedHeroes[existingIdx] = {
            ...updatedHeroes[existingIdx],
            shards: updatedHeroes[existingIdx].shards + 15,
          };
        } else {
          updatedHeroes.push({
            instanceId: res.instanceId,
            templateId: res.templateId,
            level: 1,
            xp: 0,
            awakened: false,
            bondLevel: 1,
            shards: 0,
            weaponGearId: null,
            relicGearId: null,
            crestId: null,
          });
        }
      });

      return {
        ...prev,
        resources: {
          ...prev.resources,
          gems: useTickets ? prev.resources.gems : prev.resources.gems - costGems,
          heroSpinTickets: useTickets
            ? prev.resources.heroSpinTickets - count
            : prev.resources.heroSpinTickets,
        },
        heroes: updatedHeroes,
        discoveredHeroIds: Array.from(known),
        progress: {
          ...prev.progress,
          summonPityLegendary: pLeg,
          summonPityMythic: pMyth,
          summonPitySecret: pSec,
          stats: {
            ...prev.progress.stats,
            summonsDone: prev.progress.stats.summonsDone + count,
          },
        },
      };
    });

    return items;
  };

  const handleSpinPetWheel = (
    count: 1 | 5,
    useTickets: boolean
  ): { instanceId: string; templateId: string; shiny: boolean }[] => {
    const costGems = count === 1 ? 200 : 900;
    if (useTickets && saveState.resources.petSpinTickets < count) return [];
    if (!useTickets && saveState.resources.gems < costGems) return [];

    const created: OwnedPet[] = [];
    for (let i = 0; i < count; i++) {
      const rolled = rollPetFromEgg(Math.random() < 0.45);
      created.push({
        instanceId: uid('pet'),
        templateId: rolled.templateId,
        shiny: rolled.shiny,
        level: 1,
        evolutionStage: 1,
      });
    }

    setSaveState((prev) => ({
      ...prev,
      resources: {
        ...prev.resources,
        gems: useTickets ? prev.resources.gems : prev.resources.gems - costGems,
        petSpinTickets: useTickets
          ? prev.resources.petSpinTickets - count
          : prev.resources.petSpinTickets,
      },
      pets: [...created, ...prev.pets],
      discoveredPetIds: Array.from(
        new Set([...prev.discoveredPetIds, ...created.map((p) => p.templateId)])
      ),
    }));

    return created.map((p) => ({
      instanceId: p.instanceId,
      templateId: p.templateId,
      shiny: p.shiny,
    }));
  };

  const handleBuySword = (item: ShopSwordItem) => {
    setSaveState((prev) => {
      if (item.currency === 'gold' && prev.resources.gold < item.price) return prev;
      if (item.currency === 'gems' && prev.resources.gems < item.price) return prev;

      const rolled = rollGearStats();
      const newGear: OwnedGear = {
        instanceId: uid('gear'),
        templateId: item.templateId,
        grade: rolled.grade,
        rollPct: Math.max(45, rolled.rollPct),
        upgradeLevel: 0,
      };
      return {
        ...prev,
        resources: {
          ...prev.resources,
          gold: item.currency === 'gold' ? prev.resources.gold - item.price : prev.resources.gold,
          gems: item.currency === 'gems' ? prev.resources.gems - item.price : prev.resources.gems,
        },
        gearInventory: [newGear, ...prev.gearInventory],
      };
    });
  };

  const handleBuyBundle = (bundle: ShopBundleItem) => {
    setSaveState((prev) => {
      if (bundle.currency === 'gold' && prev.resources.gold < bundle.price) return prev;
      if (bundle.currency === 'gems' && prev.resources.gems < bundle.price) return prev;
      const g = bundle.grant;
      return {
        ...prev,
        resources: {
          ...prev.resources,
          gold: bundle.currency === 'gold' ? prev.resources.gold - bundle.price : prev.resources.gold,
          gems: bundle.currency === 'gems' ? prev.resources.gems - bundle.price : prev.resources.gems,
          petEvoStones: prev.resources.petEvoStones + (g.petEvoStones || 0),
          heroSpinTickets: prev.resources.heroSpinTickets + (g.heroSpinTickets || 0),
          petSpinTickets: prev.resources.petSpinTickets + (g.petSpinTickets || 0),
          petEggs: prev.resources.petEggs + (g.petEggs || 0),
          beastEggs: prev.resources.beastEggs + (g.beastEggs || 0),
          xpScrollsLarge: prev.resources.xpScrollsLarge + (g.xpScrollsLarge || 0),
          ore: prev.resources.ore + (g.ore || 0),
          crestTokens: prev.resources.crestTokens + (g.crestTokens || 0),
          mythicTokens: prev.resources.mythicTokens + (g.mythicTokens || 0),
        },
      };
    });
  };

  const handleAssignSquadSlot = (slotIdx: number, heroInstanceId: string | null) => {
    setSaveState((prev) => {
      const unlockedSlots = Math.min(
        MAX_SQUAD_SLOTS,
        Math.max(4, prev.progress.unlockedSquadSlots || prev.squad.length || 4)
      );
      if (slotIdx < 0 || slotIdx >= unlockedSlots) return prev;

      const nextSquad = [...prev.squad].slice(0, unlockedSlots);
      while (nextSquad.length < unlockedSlots) nextSquad.push(null);

      if (heroInstanceId === null) {
        const remainingCount = nextSquad.filter((id, i) => Boolean(id) && i !== slotIdx).length;
        if (remainingCount < 1) return prev;
        nextSquad[slotIdx] = null;
        return { ...prev, squad: nextSquad };
      }

      const existingSlot = nextSquad.indexOf(heroInstanceId);
      if (existingSlot >= 0) {
        nextSquad[existingSlot] = nextSquad[slotIdx];
      }
      nextSquad[slotIdx] = heroInstanceId;
      return { ...prev, squad: nextSquad };
    });
  };

  const handleQuickEquipHero = (heroInstanceId: string) => {
    setSaveState((prev) => {
      const unlockedSlots = Math.min(
        MAX_SQUAD_SLOTS,
        Math.max(4, prev.progress.unlockedSquadSlots || prev.squad.length || 4)
      );
      const nextSquad = [...prev.squad].slice(0, unlockedSlots);
      while (nextSquad.length < unlockedSlots) nextSquad.push(null);

      if (nextSquad.includes(heroInstanceId)) return prev;

      const emptyIdx = nextSquad.findIndex((id) => !id);
      if (emptyIdx >= 0) {
        nextSquad[emptyIdx] = heroInstanceId;
        return { ...prev, squad: nextSquad };
      }

      let weakestIdx = 0;
      let weakestPower = Infinity;
      nextSquad.forEach((id, idx) => {
        const hero = prev.heroes.find((h) => h.instanceId === id);
        if (!hero) {
          weakestIdx = idx;
          weakestPower = -1;
          return;
        }
        const pwr = computeHeroStats(hero, prev.gearInventory, prev.crestInventory, null, []).power;
        if (pwr < weakestPower) {
          weakestPower = pwr;
          weakestIdx = idx;
        }
      });

      nextSquad[weakestIdx] = heroInstanceId;
      return { ...prev, squad: nextSquad };
    });
  };

  const handleAutoEquipStrongest = () => {
    setSaveState((prev) => {
      const unlockedSlots = Math.min(
        MAX_SQUAD_SLOTS,
        Math.max(4, prev.progress.unlockedSquadSlots || prev.squad.length || 4)
      );
      const sorted = [...prev.heroes].sort(
        (a, b) =>
          computeHeroStats(b, prev.gearInventory, prev.crestInventory, null, []).power -
          computeHeroStats(a, prev.gearInventory, prev.crestInventory, null, []).power
      );
      const nextSquad: (string | null)[] = Array.from(
        { length: unlockedSlots },
        (_, i) => sorted[i]?.instanceId ?? null
      );
      return { ...prev, squad: nextSquad };
    });
  };

  const handleBuySquadSlot = () => {
    setSaveState((prev) => {
      const unlockedSlots = Math.min(
        MAX_SQUAD_SLOTS,
        Math.max(4, prev.progress.unlockedSquadSlots || prev.squad.length || 4)
      );
      const cost = SQUAD_SLOT_COSTS[unlockedSlots];
      if (unlockedSlots >= MAX_SQUAD_SLOTS || !cost || prev.resources.gems < cost.gems) {
        return prev;
      }

      const nextUnlocked = unlockedSlots + 1;
      const nextSquad = [...prev.squad].slice(0, unlockedSlots);
      while (nextSquad.length < nextUnlocked) nextSquad.push(null);

      return {
        ...prev,
        resources: {
          ...prev.resources,
          gems: prev.resources.gems - cost.gems,
        },
        squad: nextSquad,
        progress: {
          ...prev.progress,
          unlockedSquadSlots: nextUnlocked,
        },
      };
    });
  };

  const handleLevelUpHero = (heroInstanceId: string, scrollType: 'small' | 'large') => {
    setSaveState((prev) => {
      if (scrollType === 'small' && prev.resources.xpScrollsSmall < 1) return prev;
      if (scrollType === 'large' && prev.resources.xpScrollsLarge < 1) return prev;
      const gain = scrollType === 'small' ? 1 : 5;
      return {
        ...prev,
        resources: {
          ...prev.resources,
          xpScrollsSmall: prev.resources.xpScrollsSmall - (scrollType === 'small' ? 1 : 0),
          xpScrollsLarge: prev.resources.xpScrollsLarge - (scrollType === 'large' ? 1 : 0),
        },
        heroes: prev.heroes.map((h) =>
          h.instanceId === heroInstanceId ? { ...h, level: Math.min(150, h.level + gain) } : h
        ),
      };
    });
  };

  const handleAwakenHero = (heroInstanceId: string) => {
    setSaveState((prev) => {
      const hero = prev.heroes.find((h) => h.instanceId === heroInstanceId);
      if (!hero || hero.awakened || hero.level < 20) return prev;
      const tpl = HERO_MAP[hero.templateId];
      if (!tpl) return prev;

      const needsMedal = ['Mythic', 'Secret', 'Divine'].includes(tpl.rarity);
      const medalType = tpl.raidMedalType || 'gun_devil';
      const gemCost = tpl.rarity === 'Legendary' ? 3000 : tpl.rarity === 'Epic' ? 1500 : 800;

      if (needsMedal) {
        if (medalType === 'gun_devil' && prev.resources.gunDevilMedals < 5) return prev;
        if (medalType === 'twin_devils' && prev.resources.twinDevilsMedals < 5) return prev;
        if (medalType === 'siege_golem' && prev.resources.siegeGolemMedals < 5) return prev;
      } else if (prev.resources.gems < gemCost) {
        return prev;
      }

      return {
        ...prev,
        resources: {
          ...prev.resources,
          gems: needsMedal ? prev.resources.gems : prev.resources.gems - gemCost,
          gunDevilMedals:
            needsMedal && medalType === 'gun_devil'
              ? prev.resources.gunDevilMedals - 5
              : prev.resources.gunDevilMedals,
          twinDevilsMedals:
            needsMedal && medalType === 'twin_devils'
              ? prev.resources.twinDevilsMedals - 5
              : prev.resources.twinDevilsMedals,
          siegeGolemMedals:
            needsMedal && medalType === 'siege_golem'
              ? prev.resources.siegeGolemMedals - 5
              : prev.resources.siegeGolemMedals,
        },
        heroes: prev.heroes.map((h) =>
          h.instanceId === heroInstanceId ? { ...h, awakened: true } : h
        ),
      };
    });
  };

  const handleUpgradeBond = (heroInstanceId: string) => {
    setSaveState((prev) => {
      const hero = prev.heroes.find((h) => h.instanceId === heroInstanceId);
      if (!hero) return prev;
      const cost = hero.bondLevel * 10;
      if (hero.shards < cost) return prev;
      return {
        ...prev,
        heroes: prev.heroes.map((h) =>
          h.instanceId === heroInstanceId
            ? { ...h, bondLevel: h.bondLevel + 1, shards: h.shards - cost }
            : h
        ),
      };
    });
  };

  const handleEquipGear = (
    heroInstanceId: string,
    slot: 'Weapon' | 'Relic',
    gearInstanceId: string | null
  ) => {
    setSaveState((prev) => ({
      ...prev,
      heroes: prev.heroes.map((h) => {
        if (h.instanceId === heroInstanceId) {
          return slot === 'Weapon'
            ? { ...h, weaponGearId: gearInstanceId }
            : { ...h, relicGearId: gearInstanceId };
        }
        if (gearInstanceId) {
          if (slot === 'Weapon' && h.weaponGearId === gearInstanceId) return { ...h, weaponGearId: null };
          if (slot === 'Relic' && h.relicGearId === gearInstanceId) return { ...h, relicGearId: null };
        }
        return h;
      }),
    }));
  };

  const handleEquipCrest = (heroInstanceId: string, crestInstanceId: string | null) => {
    setSaveState((prev) => ({
      ...prev,
      heroes: prev.heroes.map((h) => {
        if (h.instanceId === heroInstanceId) return { ...h, crestId: crestInstanceId };
        if (crestInstanceId && h.crestId === crestInstanceId) return { ...h, crestId: null };
        return h;
      }),
    }));
  };

  const handleCraftGear = (templateId: string) => {
    const gt = GEAR_MAP[templateId];
    if (!gt?.craftCost) return;
    const cost = gt.craftCost;
    setSaveState((prev) => {
      const fragOwned = cost.mapId ? prev.resources.fragments[cost.mapId] || 0 : 0;
      if (cost.fragments && fragOwned < cost.fragments) return prev;
      if (cost.mythicTokens && prev.resources.mythicTokens < cost.mythicTokens) return prev;
      if (prev.resources.gold < cost.gold) return prev;

      const rolled = rollGearStats();
      const newGear: OwnedGear = {
        instanceId: uid('gear'),
        templateId,
        grade: rolled.grade,
        rollPct: rolled.rollPct,
        upgradeLevel: 0,
      };
      const nextFrags = { ...prev.resources.fragments };
      if (cost.mapId && cost.fragments) {
        nextFrags[cost.mapId] = fragOwned - cost.fragments;
      }

      return {
        ...prev,
        resources: {
          ...prev.resources,
          gold: prev.resources.gold - cost.gold,
          mythicTokens: prev.resources.mythicTokens - (cost.mythicTokens || 0),
          fragments: nextFrags,
        },
        gearInventory: [newGear, ...prev.gearInventory],
      };
    });
  };

  const handleReforgeGear = (gearInstanceId: string) => {
    setSaveState((prev) => {
      if (prev.resources.ore < 40) return prev;
      const rolled = rollGearStats();
      return {
        ...prev,
        resources: { ...prev.resources, ore: prev.resources.ore - 40 },
        gearInventory: prev.gearInventory.map((g) =>
          g.instanceId === gearInstanceId ? { ...g, grade: rolled.grade, rollPct: rolled.rollPct } : g
        ),
        progress: {
          ...prev.progress,
          stats: { ...prev.progress.stats, gearReforged: prev.progress.stats.gearReforged + 1 },
        },
      };
    });
  };

  const handleUpgradeGear = (gearInstanceId: string) => {
    setSaveState((prev) => {
      const gear = prev.gearInventory.find((g) => g.instanceId === gearInstanceId);
      if (!gear || gear.upgradeLevel >= 10) return prev;
      const costGold = (gear.upgradeLevel + 1) * 800;
      if (prev.resources.gold < costGold) return prev;
      return {
        ...prev,
        resources: { ...prev.resources, gold: prev.resources.gold - costGold },
        gearInventory: prev.gearInventory.map((g) =>
          g.instanceId === gearInstanceId ? { ...g, upgradeLevel: g.upgradeLevel + 1 } : g
        ),
      };
    });
  };

  const handleSellLowGradeGear = () => {
    setSaveState((prev) => {
      const equippedIds = new Set(
        prev.heroes.flatMap((h) => [h.weaponGearId, h.relicGearId].filter(Boolean))
      );
      let soldCount = 0;
      const kept = prev.gearInventory.filter((g) => {
        if ((g.grade === 'D' || g.grade === 'C') && !equippedIds.has(g.instanceId)) {
          soldCount += 1;
          return false;
        }
        return true;
      });
      if (soldCount === 0) return prev;
      return {
        ...prev,
        resources: {
          ...prev.resources,
          gold: prev.resources.gold + soldCount * 350,
          ore: prev.resources.ore + soldCount * 20,
        },
        gearInventory: kept,
      };
    });
  };

  const handleRollCrests = (count: 1 | 5): OwnedCrest[] => {
    const cost = count * 20;
    if (saveState.resources.crestTokens < cost) return [];

    let pity = saveState.progress.crestPity;
    const created: OwnedCrest[] = [];
    for (let i = 0; i < count; i++) {
      const res = rollCrest(pity);
      created.push({ instanceId: uid('crest'), templateId: res.templateId });
      pity = res.resetPity ? 0 : pity + 1;
    }

    setSaveState((prev) => ({
      ...prev,
      resources: { ...prev.resources, crestTokens: prev.resources.crestTokens - cost },
      crestInventory: [...created, ...prev.crestInventory],
      progress: {
        ...prev.progress,
        crestPity: pity,
        stats: { ...prev.progress.stats, crestsRolled: prev.progress.stats.crestsRolled + count },
      },
    }));
    return created;
  };

  const handleHatchEgg = (type: 'pet' | 'beast'): OwnedPet | null => {
    if (type === 'pet' && saveState.resources.petEggs < 1) return null;
    if (type === 'beast' && saveState.resources.beastEggs < 1) return null;

    const rolled = rollPetFromEgg(type === 'beast');
    const newPet: OwnedPet = {
      instanceId: uid('pet'),
      templateId: rolled.templateId,
      shiny: rolled.shiny,
      level: 1,
      evolutionStage: 1,
    };

    setSaveState((prev) => ({
      ...prev,
      resources: {
        ...prev.resources,
        petEggs: prev.resources.petEggs - (type === 'pet' ? 1 : 0),
        beastEggs: prev.resources.beastEggs - (type === 'beast' ? 1 : 0),
      },
      pets: [newPet, ...prev.pets],
      discoveredPetIds: Array.from(new Set([...prev.discoveredPetIds, newPet.templateId])),
    }));
    return newPet;
  };

  const handleEquipPet = (petInstanceId: string | null) => {
    setSaveState((prev) => ({ ...prev, equippedPetId: petInstanceId }));
  };

  const handleLevelUpPet = (petInstanceId: string) => {
    setSaveState((prev) => {
      const pet = prev.pets.find((p) => p.instanceId === petInstanceId);
      if (!pet) return prev;
      const cost = pet.level * 600;
      if (prev.resources.gold < cost) return prev;
      return {
        ...prev,
        resources: { ...prev.resources, gold: prev.resources.gold - cost },
        pets: prev.pets.map((p) =>
          p.instanceId === petInstanceId ? { ...p, level: p.level + 1 } : p
        ),
      };
    });
  };

  const handleEvolvePet = (petInstanceId: string) => {
    setSaveState((prev) => {
      const pet = prev.pets.find((p) => p.instanceId === petInstanceId);
      if (!pet) return prev;
      const stage = pet.evolutionStage || 1;
      if (stage >= 3) return prev;
      const stoneCost = stage === 1 ? 2 : 4;
      const goldCost = stage === 1 ? 1500 : 4000;
      if (prev.resources.petEvoStones < stoneCost || prev.resources.gold < goldCost) return prev;

      return {
        ...prev,
        resources: {
          ...prev.resources,
          petEvoStones: prev.resources.petEvoStones - stoneCost,
          gold: prev.resources.gold - goldCost,
        },
        pets: prev.pets.map((p) =>
          p.instanceId === petInstanceId
            ? { ...p, evolutionStage: (stage + 1) as 2 | 3 }
            : p
        ),
      };
    });
  };

  const handleRedeemCode = (promo: PromoCode) => {
    setSaveState((prev) => ({
      ...prev,
      resources: {
        ...prev.resources,
        gems: prev.resources.gems + promo.gems,
        ore: prev.resources.ore + promo.ore,
        crestTokens: prev.resources.crestTokens + promo.crestTokens,
        petEggs: prev.resources.petEggs + promo.petEggs,
      },
      progress: {
        ...prev.progress,
        redeemedCodes: [...prev.progress.redeemedCodes, promo.code],
      },
    }));
  };

  const handleClaimQuest = (questId: string) => {
    const q = QUEST_DEFS.find((x) => x.id === questId);
    if (!q) return;
    setSaveState((prev) => {
      if (prev.progress.claimedQuests.includes(questId)) return prev;
      return {
        ...prev,
        resources: {
          ...prev.resources,
          gems: prev.resources.gems + q.rewardGems,
          ore: prev.resources.ore + q.rewardOre,
          crestTokens: prev.resources.crestTokens + q.rewardCrestTokens,
          petEggs: prev.resources.petEggs + q.rewardEggs,
        },
        progress: {
          ...prev.progress,
          claimedQuests: [...prev.progress.claimedQuests, questId],
        },
      };
    });
  };

  const handleClaimIndexMilestone = (milestoneCount: number) => {
    const rewardMap: Record<number, { gems: number; eggs: number }> = {
      8: { gems: 1500, eggs: 1 },
      15: { gems: 3000, eggs: 2 },
      25: { gems: 5500, eggs: 3 },
      35: { gems: 10000, eggs: 5 },
    };
    const rew = rewardMap[milestoneCount];
    if (!rew) return;
    setSaveState((prev) => {
      if (prev.progress.claimedIndexMilestones.includes(milestoneCount)) return prev;
      return {
        ...prev,
        resources: {
          ...prev.resources,
          gems: prev.resources.gems + rew.gems,
          petEggs: prev.resources.petEggs + rew.eggs,
        },
        progress: {
          ...prev.progress,
          claimedIndexMilestones: [...prev.progress.claimedIndexMilestones, milestoneCount],
        },
      };
    });
  };

  const getQuestProgress = (metric: (typeof QUEST_DEFS)[number]['metric']) => {
    if (metric === 'infiniteWave') return saveState.progress.infiniteBestWave;
    return saveState.progress.stats[metric];
  };

  return (
    <div className="fixed inset-0 w-full h-[100dvh] bg-[#120A10] text-slate-100 overflow-hidden select-none touch-manipulation">
      {/* Full-Viewport Live Roblox Battle Arena */}
      <BattleArena
        saveState={saveState}
        mode={mode}
        selectedMapIdx={selectedMapIdx}
        selectedStageInMap={selectedStageInMap}
        difficulty={difficulty}
        selectedRaidId={selectedRaidId}
        bgmEnabled={bgmEnabled}
        cloudUserEmail={cloudUser?.email || cloudUser?.displayName || null}
        cloudSyncStatus={cloudSyncStatus}
        onChangeStage={(mIdx, stInMap) => {
          setSelectedMapIdx(mIdx);
          setSelectedStageInMap(stInMap);
        }}
        onApplyRewards={handleApplyBattleRewards}
        onOpenMenu={(menu) => setActiveModal(menu)}
        onToggleSound={() =>
          setSaveState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
        }
        onToggleBgm={() => setBgmEnabled((v) => !v)}
        onOpenAccount={() => setActiveModal('more')}
      />

      {/* ================= ROBLOX PIXEL MODAL WINDOWS OVER ARENA ================= */}
      {activeModal && (
        <div
          className="fixed inset-0 z-50 bg-[#06040B]/85 flex items-center justify-center p-2 sm:p-4 touch-manipulation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveModal(null);
          }}
        >
          <div className="pixel-panel-gold animate-modal-enter w-full max-w-6xl max-h-[92dvh] flex flex-col overflow-hidden">
            {/* Ornate 16-bit Modal Title Bar */}
            <div className="bg-gradient-to-r from-[#28183D] via-[#1C1432] to-[#28183D] border-b-4 border-[#090C14] px-3 sm:px-5 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-3 h-3 bg-amber-300 border border-[#090C14] shrink-0" />
                <h2 className="font-pixel text-xs sm:text-base text-amber-300 drop-shadow-[0_2px_0_#000] truncate">
                  {MENU_TITLES[activeModal]}
                </h2>
              </div>

              {/* Compact Pixel Resource Chips */}
              <div className="hidden lg:flex items-center gap-2 text-xs font-mono-num shrink-0">
                <div className="bg-[#0B0F1B] border-2 border-[#3A4870] px-2.5 py-1 flex items-center gap-1.5">
                  <Gem className="w-3.5 h-3.5 text-sky-400" />
                  <strong className="text-sky-200">{saveState.resources.gems.toLocaleString('pt-BR')}</strong>
                </div>
                <div className="bg-[#0B0F1B] border-2 border-[#4F3B1B] px-2.5 py-1 flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-amber-400" />
                  <strong className="text-amber-200">{saveState.resources.gold.toLocaleString('pt-BR')}</strong>
                </div>
                <div className="bg-[#0B0F1B] border-2 border-[#4F351F] px-2.5 py-1 text-orange-200">
                  Minério <strong>{saveState.resources.ore.toLocaleString('pt-BR')}</strong>
                </div>
                <div className="bg-[#0B0F1B] border-2 border-[#1E4A3B] px-2.5 py-1 text-emerald-200">
                  Tickets <strong>{saveState.resources.heroSpinTickets}H/{saveState.resources.petSpinTickets}P</strong>
                </div>
              </div>

              <button
                onClick={() => {
                  sfx.click();
                  setActiveModal(null);
                }}
                aria-label="Fechar janela"
                className="pixel-btn bg-rose-600 hover:bg-rose-500 text-white p-1.5 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick-Switch Pixel Tab Bar */}
            <div className="bg-[#121728] border-b-2 border-[#2A3556] px-3 sm:px-4 py-2 flex items-center gap-1.5 overflow-x-auto pixel-scroll shrink-0">
              {(
                [
                  ['play', 'Jogar'],
                  ['heroes', 'Heróis'],
                  ['bag', 'Bag'],
                  ['pets', 'Mascotes'],
                  ['guild', 'Guilda'],
                  ['shop', 'Roleta & Loja'],
                  ['more', 'Mais'],
                ] as [RobloxMenuTab, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => {
                    sfx.click();
                    setActiveModal(id);
                  }}
                  className={`px-3 py-1.5 text-[11px] font-pixel whitespace-nowrap shrink-0 cursor-pointer border-2 transition-colors ${
                    activeModal === id
                      ? 'bg-amber-400 text-slate-950 font-bold border-[#FFF3B0] shadow-[inset_0_-2px_0_rgba(0,0,0,0.3)]'
                      : 'bg-[#1B2239] text-slate-300 hover:text-white border-[#2E3858]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Modal Scrollable Body */}
            <div className="pixel-scroll p-3.5 sm:p-5 overflow-y-auto flex-1 space-y-5 bg-[#0D111E]">
              {/* -------- JOGAR: Modo História, Infinito, Raids & Dificuldade -------- */}
              {activeModal === 'play' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <button
                      onClick={() => {
                        sfx.click();
                        setMode('story');
                      }}
                      className={`p-4 border-2 text-left cursor-pointer transition-colors ${
                        mode === 'story'
                          ? 'bg-amber-500/20 border-amber-400'
                          : 'bg-[#171E31] border-[#2B3554] hover:border-slate-400'
                      }`}
                    >
                      <div className="font-pixel text-sm text-amber-300 flex items-center gap-2">
                        <Swords className="w-4 h-4" /> Modo História
                      </div>
                      <p className="text-xs text-slate-300 mt-1">
                        13 Mapas de Anime (65 Fases) com avanço automático e fragmentos de forja.
                      </p>
                    </button>

                    <button
                      onClick={() => {
                        sfx.click();
                        setMode('infinite');
                      }}
                      className={`p-4 border-2 text-left cursor-pointer transition-colors ${
                        mode === 'infinite'
                          ? 'bg-sky-500/20 border-sky-400'
                          : 'bg-[#171E31] border-[#2B3554] hover:border-slate-400'
                      }`}
                    >
                      <div className="font-pixel text-sm text-sky-300 flex items-center gap-2">
                        <Sparkles className="w-4 h-4" /> Modo Infinito
                      </div>
                      <p className="text-xs text-slate-300 mt-1">
                        Ondas infinitas sem parar! Recorde atual: Onda {saveState.progress.infiniteBestWave}.
                      </p>
                    </button>

                    <button
                      onClick={() => {
                        sfx.click();
                        setMode('raid');
                      }}
                      className={`p-4 border-2 text-left cursor-pointer transition-colors ${
                        mode === 'raid'
                          ? 'bg-rose-500/20 border-rose-400'
                          : 'bg-[#171E31] border-[#2B3554] hover:border-slate-400'
                      }`}
                    >
                      <div className="font-pixel text-sm text-rose-300 flex items-center gap-2">
                        <Shield className="w-4 h-4" /> Chefes de Raid
                      </div>
                      <p className="text-xs text-slate-300 mt-1">
                        Enfrente Gun Devil, Twin Devils e Siege Golem para Medalhas & Armas Secretas.
                      </p>
                    </button>
                  </div>

                  {mode !== 'infinite' && (
                    <div className="pixel-panel p-4 flex flex-wrap items-center justify-between gap-3">
                      <span className="font-pixel text-xs text-slate-200">Dificuldade:</span>
                      <div className="flex flex-wrap gap-2">
                        {(['Normal', 'Hard', 'Nightmare', 'Abyss'] as Difficulty[]).map((d) => (
                          <button
                            key={d}
                            onClick={() => {
                              sfx.click();
                              setDifficulty(d);
                            }}
                            className={`px-3 py-1.5 text-xs font-pixel cursor-pointer ${
                              difficulty === d
                                ? 'bg-amber-500 text-slate-950 font-bold'
                                : 'bg-[#1A2136] border border-[#2E3856] text-slate-300'
                            }`}
                          >
                            {d === 'Hard' ? 'Difícil' : d === 'Nightmare' ? 'Pesadelo' : d === 'Abyss' ? 'Abismo' : 'Normal'}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {mode === 'story' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {STORY_MAPS.map((m, idx) => (
                        <div
                          key={m.id}
                          className={`p-3.5 border-2 bg-[#141A2B] space-y-2.5 ${
                            selectedMapIdx === idx ? 'border-amber-400' : 'border-[#27314D]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-pixel text-amber-300">
                              M{m.world} · {m.index}. {m.name}
                            </span>
                            <span className="text-[10px] font-mono-num text-slate-400">
                              Rec: {m.recommendedPower.toLocaleString('pt-BR')}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Chefe: <strong className="text-slate-200">{m.bossName}</strong>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {[1, 2, 3, 4, 5].map((st) => {
                              const active = selectedMapIdx === idx && selectedStageInMap === st;
                              return (
                                <button
                                  key={st}
                                  onClick={() => {
                                    sfx.click();
                                    setSelectedMapIdx(idx);
                                    setSelectedStageInMap(st);
                                    setActiveModal(null);
                                  }}
                                  className={`flex-1 py-1.5 text-[10px] font-mono-num cursor-pointer ${
                                    active
                                      ? 'bg-amber-500 text-slate-950 font-bold'
                                      : 'bg-[#1D253C] text-slate-300 hover:bg-[#283352]'
                                  }`}
                                >
                                  {st === 5 ? 'BOSS' : `F${st}`}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {mode === 'raid' && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {RAIDS.map((r) => (
                        <div
                          key={r.id}
                          className={`p-4 border-2 bg-[#141A2B] flex flex-col justify-between gap-3 ${
                            selectedRaidId === r.id ? 'border-rose-400' : 'border-[#27314D]'
                          }`}
                        >
                          <div className="space-y-1.5 text-xs">
                            <div className="font-pixel text-sm text-rose-300">{r.name}</div>
                            <div className="text-slate-400">
                              Chefe: {r.bossName} · Poder Rec: {r.recommendedPower.toLocaleString('pt-BR')}
                            </div>
                            <p className="text-slate-300">{r.description}</p>
                            <div className="text-amber-300 text-[11px]">
                              Drop Secreto: {r.secretWeaponName}
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              sfx.click();
                              setSelectedRaidId(r.id);
                              setActiveModal(null);
                            }}
                            className="pixel-btn w-full py-2 text-xs font-pixel bg-rose-600 text-white font-bold cursor-pointer"
                          >
                            Entrar nesta Raid
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {mode === 'infinite' && (
                    <div className="pixel-panel p-5 flex items-center justify-between gap-4">
                      <div className="text-xs text-slate-300">
                        O Modo Infinito já está configurado! Clique ao lado para fechar e acompanhar suas ondas infinitas na arena.
                      </div>
                      <button
                        onClick={() => {
                          sfx.click();
                          setActiveModal(null);
                        }}
                        className="pixel-btn px-5 py-2.5 text-xs font-pixel bg-sky-500 text-slate-950 font-bold cursor-pointer shrink-0"
                      >
                        Ir para Arena
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* -------- HERÓIS -------- */}
              {activeModal === 'heroes' && (
                <TeamView
                  saveState={saveState}
                  onAssignSquadSlot={handleAssignSquadSlot}
                  onQuickEquipHero={handleQuickEquipHero}
                  onAutoEquipStrongest={handleAutoEquipStrongest}
                  onBuySquadSlot={handleBuySquadSlot}
                  onLevelUpHero={handleLevelUpHero}
                  onAwakenHero={handleAwakenHero}
                  onUpgradeBond={handleUpgradeBond}
                  onEquipGear={handleEquipGear}
                  onEquipCrest={handleEquipCrest}
                />
              )}

              {/* -------- BAG (FORJA, ESPADAS & BRASÕES) -------- */}
              {activeModal === 'bag' && (
                <ForgeAndCrestsView
                  saveState={saveState}
                  initialSubTab="forge"
                  onCraftGear={handleCraftGear}
                  onReforgeGear={handleReforgeGear}
                  onUpgradeGear={handleUpgradeGear}
                  onSellLowGradeGear={handleSellLowGradeGear}
                  onRollCrests={handleRollCrests}
                  onHatchEgg={handleHatchEgg}
                  onEquipPet={handleEquipPet}
                  onLevelUpPet={handleLevelUpPet}
                  onEvolvePet={handleEvolvePet}
                />
              )}

              {/* -------- MASCOTES (OVOS & EVOLUÇÃO) -------- */}
              {activeModal === 'pets' && (
                <ForgeAndCrestsView
                  saveState={saveState}
                  initialSubTab="pets"
                  onCraftGear={handleCraftGear}
                  onReforgeGear={handleReforgeGear}
                  onUpgradeGear={handleUpgradeGear}
                  onSellLowGradeGear={handleSellLowGradeGear}
                  onRollCrests={handleRollCrests}
                  onHatchEgg={handleHatchEgg}
                  onEquipPet={handleEquipPet}
                  onLevelUpPet={handleLevelUpPet}
                  onEvolvePet={handleEvolvePet}
                />
              )}

              {/* -------- GUILDA (SINERGIAS & MISSÕES) -------- */}
              {activeModal === 'guild' && (
                <div className="space-y-5">
                  <div className="pixel-panel p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-pixel text-sm text-amber-300 flex items-center gap-2">
                        <Shield className="w-4 h-4" /> Sinergias de Guilda ({activeTeamUps.length} Ativas)
                      </h3>
                      <span className="text-xs text-slate-400">
                        Combine heróis do mesmo universo na equipe para bônus permanentes!
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {TEAM_UP_BONUSES.map((syn) => {
                        const isActive = activeTeamUps.some((a) => a.id === syn.id);
                        return (
                          <div
                            key={syn.id}
                            className={`p-3.5 border-2 text-xs space-y-1 ${
                              isActive
                                ? 'bg-emerald-500/15 border-emerald-400'
                                : 'bg-[#13192B] border-[#26304A] opacity-80'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-pixel text-white">{syn.name}</span>
                              <span
                                className={`text-[10px] font-mono-num px-1.5 py-0.5 ${
                                  isActive ? 'bg-emerald-500 text-slate-950 font-bold' : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {isActive ? 'ATIVA' : `${syn.requiredCount} Heróis`}
                              </span>
                            </div>
                            <p className="text-slate-300">{syn.description}</p>
                            <div className="text-[11px] font-mono-num text-amber-300">
                              +{syn.atkPct}% ATQ · +{syn.hpPct}% HP · +{syn.spdFlat} VEL
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pixel-panel p-4 space-y-3">
                    <h3 className="font-pixel text-sm text-sky-300 flex items-center gap-2">
                      <Award className="w-4 h-4" /> Missões da Guilda
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {QUEST_DEFS.map((q) => {
                        const cur = getQuestProgress(q.metric);
                        const done = cur >= q.target;
                        const claimed = saveState.progress.claimedQuests.includes(q.id);
                        return (
                          <div
                            key={q.id}
                            className={`p-3.5 border-2 flex items-center justify-between gap-3 ${
                              claimed
                                ? 'bg-[#101521] border-emerald-700/60 opacity-65'
                                : done
                                  ? 'bg-[#172133] border-amber-400'
                                  : 'bg-[#13192B] border-[#26304A]'
                            }`}
                          >
                            <div className="text-xs space-y-1">
                              <div className="font-pixel text-white">{q.title}</div>
                              <div className="text-slate-400">{q.description}</div>
                              <div className="font-mono-num text-[11px] text-sky-300">
                                {Math.min(cur, q.target)} / {q.target} · +{q.rewardGems} Gemas
                              </div>
                            </div>
                            {claimed ? (
                              <span className="text-emerald-400 text-xs font-pixel flex items-center gap-1 shrink-0">
                                <CheckCircle2 className="w-4 h-4" /> Resgatado
                              </span>
                            ) : (
                              <button
                                disabled={!done}
                                onClick={() => {
                                  sfx.victory();
                                  handleClaimQuest(q.id);
                                }}
                                className="pixel-btn px-3 py-1.5 text-xs font-pixel bg-amber-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer shrink-0"
                              >
                                Resgatar
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* -------- MAIS (CONTA NA NUVEM, ÍNDICE, CÓDIGOS & ÁUDIO) -------- */}
              {activeModal === 'more' && (
                <div className="space-y-5">
                  {/* Cloud Account & Server Migration Panel */}
                  <div className="pixel-panel p-4 border-2 border-sky-400/50 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="font-pixel text-xs sm:text-sm text-sky-300 flex items-center gap-2">
                          {cloudSyncStatus === 'error' ? (
                            <CloudOff className="w-4 h-4 text-rose-400" />
                          ) : (
                            <Cloud className="w-4 h-4 text-emerald-400" />
                          )}
                          Conta do Servidor & Salvamento na Nuvem (v{serverVersion})
                        </div>
                        <p className="text-xs text-slate-300">
                          {cloudUser
                            ? `Conectado como ${cloudUser.displayName || cloudUser.email}. Sua conta e heróis são atualizados automaticamente no servidor sempre que você entra pelo celular ou PC.`
                            : 'Seu progresso já é salvo automaticamente neste servidor local. Entre com Google para vincular sua conta na nuvem e não perder nada ao atualizar ou trocar de celular!'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-1 text-[10px] font-pixel border ${
                            cloudSyncStatus === 'synced'
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                              : cloudSyncStatus === 'syncing'
                                ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                                : cloudSyncStatus === 'error'
                                  ? 'bg-rose-500/20 border-rose-400 text-rose-300'
                                  : 'bg-sky-500/20 border-sky-400 text-sky-200'
                          }`}
                        >
                          {cloudSyncStatus === 'synced'
                            ? 'NUVEM SINCRONIZADA'
                            : cloudSyncStatus === 'syncing'
                              ? 'SINCRONIZANDO...'
                              : cloudSyncStatus === 'error'
                                ? 'ERRO NA NUVEM'
                                : 'SERVIDOR LOCAL ATIVO'}
                        </span>

                        {!cloudUser ? (
                          <button
                            onClick={handleGoogleSignIn}
                            className="pixel-btn px-3.5 py-2 text-xs font-pixel bg-sky-500 text-slate-950 font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <LogIn className="w-4 h-4" /> Entrar com Google
                          </button>
                        ) : (
                          <>
                            <button
                              onClick={handleManualSyncNow}
                              className="pixel-btn px-3 py-2 text-xs font-pixel bg-emerald-500 text-slate-950 font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" /> Sincronizar
                            </button>
                            <button
                              onClick={handleGoogleSignOut}
                              className="pixel-btn px-3 py-2 text-xs font-pixel bg-rose-600 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              <LogOut className="w-3.5 h-3.5" /> Sair
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {cloudMessage && (
                      <div className="text-xs text-amber-200 bg-black/40 border border-amber-400/30 px-3 py-1.5">
                        {cloudMessage}
                      </div>
                    )}
                  </div>

                  <div className="pixel-panel p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-pixel text-amber-300">
                      <BookOpen className="w-4 h-4" />
                      Opções do Cliente & Códigos
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => {
                          sfx.click();
                          setCodesOpen(true);
                        }}
                        className="pixel-btn px-3.5 py-2 text-xs font-pixel bg-amber-500 text-slate-950 font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Gift className="w-4 h-4" /> Códigos VIP
                      </button>

                      <button
                        onClick={() => setBgmEnabled((v) => !v)}
                        className={`pixel-btn px-3.5 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer ${
                          bgmEnabled ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        <Music className="w-4 h-4" /> Música: {bgmEnabled ? 'ON' : 'OFF'}
                      </button>

                      <button
                        onClick={() =>
                          setSaveState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
                        }
                        className={`pixel-btn px-3.5 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer ${
                          saveState.soundEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {saveState.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                        Efeitos: {saveState.soundEnabled ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>

                  <CodexAndQuestsView
                    saveState={saveState}
                    onClaimQuest={handleClaimQuest}
                    onClaimIndexMilestone={handleClaimIndexMilestone}
                  />
                </div>
              )}

              {/* -------- LOJA (ROLETAS DE HERÓIS, PETS, ESPADAS & VÁRIOS NEGÓCIOS) -------- */}
              {activeModal === 'shop' && (
                <ShopAndRouletteView
                  saveState={saveState}
                  initialSubTab="hero_wheel"
                  onSpinHeroWheel={handleSpinHeroWheel}
                  onSpinPetWheel={handleSpinPetWheel}
                  onEquipPet={handleEquipPet}
                  onQuickEquipHero={handleQuickEquipHero}
                  onBuySquadSlot={handleBuySquadSlot}
                  onBuySword={handleBuySword}
                  onBuyBundle={handleBuyBundle}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {codesOpen && (
        <CodesModal
          saveState={saveState}
          onClose={() => setCodesOpen(false)}
          onRedeemCode={handleRedeemCode}
          onResetSave={() => setSaveState(createInitialSaveState())}
        />
      )}
    </div>
  );
}

export default App;
