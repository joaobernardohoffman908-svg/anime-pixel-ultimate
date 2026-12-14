import React, { useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  Flame,
  Gem,
  Lock,
  PlusCircle,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { HERO_MAP } from '../data/heroes';
import { CREST_MAP, GEAR_MAP } from '../data/worldsAndSystems';
import { OwnedHero, Rarity, RoleType, SaveState } from '../types/game';
import {
  computeHeroStats,
  ELEMENT_INFO,
  getActiveTeamUps,
  getGearComputedBonuses,
  MAX_SQUAD_SLOTS,
  RARITY_COLORS,
  SQUAD_SLOT_COSTS,
} from '../utils/gameMath';
import { sfx } from '../utils/sound';
import { HeroPixelSprite, HeroPortrait } from './PixelSprite';

interface TeamViewProps {
  saveState: SaveState;
  onAssignSquadSlot: (slotIdx: number, heroInstanceId: string | null) => void;
  onQuickEquipHero: (heroInstanceId: string) => void;
  onAutoEquipStrongest: () => void;
  onBuySquadSlot: () => void;
  onLevelUpHero: (heroInstanceId: string, scrollType: 'small' | 'large') => void;
  onAwakenHero: (heroInstanceId: string) => void;
  onUpgradeBond: (heroInstanceId: string) => void;
  onEquipGear: (heroInstanceId: string, slot: 'Weapon' | 'Relic', gearInstanceId: string | null) => void;
  onEquipCrest: (heroInstanceId: string, crestInstanceId: string | null) => void;
}

const SLOT_LABELS = ['Slot 1', 'Slot 2', 'Slot 3', 'Slot 4', 'Slot 5', 'Slot 6'];

export const TeamView: React.FC<TeamViewProps> = ({
  saveState,
  onAssignSquadSlot,
  onQuickEquipHero,
  onAutoEquipStrongest,
  onBuySquadSlot,
  onLevelUpHero,
  onAwakenHero,
  onUpgradeBond,
  onEquipGear,
  onEquipCrest,
}) => {
  const [rarityFilter, setRarityFilter] = useState<'ALL' | Rarity>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | RoleType>('ALL');
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const [equippingSlotIdx, setEquippingSlotIdx] = useState<number | null>(null);

  const unlockedSlots = Math.min(
    MAX_SQUAD_SLOTS,
    Math.max(4, saveState.progress.unlockedSquadSlots || saveState.squad.length || 4)
  );
  const filledSquadCount = saveState.squad.slice(0, unlockedSlots).filter(Boolean).length;

  const activeTeamUps = useMemo(
    () => getActiveTeamUps(saveState.squad, saveState.heroes),
    [saveState.squad, saveState.heroes]
  );

  const equippedPet = useMemo(
    () => saveState.pets.find((p) => p.instanceId === saveState.equippedPetId) || null,
    [saveState.pets, saveState.equippedPetId]
  );

  const sortedHeroes = useMemo(() => {
    const rarityOrder: Record<Rarity, number> = {
      Divine: 6,
      Secret: 5,
      Mythic: 4,
      Legendary: 3,
      Epic: 2,
      Rare: 1,
      Uncommon: 0,
    };
    return [...saveState.heroes]
      .filter((h) => {
        const tpl = HERO_MAP[h.templateId];
        if (!tpl) return false;
        if (rarityFilter !== 'ALL' && tpl.rarity !== rarityFilter) return false;
        if (roleFilter !== 'ALL' && tpl.role !== roleFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const inA = saveState.squad.includes(a.instanceId) ? 1 : 0;
        const inB = saveState.squad.includes(b.instanceId) ? 1 : 0;
        if (inA !== inB) return inB - inA;
        const ta = HERO_MAP[a.templateId];
        const tb = HERO_MAP[b.templateId];
        const rDiff = (rarityOrder[tb?.rarity || 'Rare'] || 0) - (rarityOrder[ta?.rarity || 'Rare'] || 0);
        if (rDiff !== 0) return rDiff;
        return b.level - a.level;
      });
  }, [saveState.heroes, saveState.squad, rarityFilter, roleFilter]);

  const inspectedHero = useMemo(
    () => saveState.heroes.find((h) => h.instanceId === selectedHeroId) || null,
    [saveState.heroes, selectedHeroId]
  );

  const nextSlotCost = unlockedSlots < MAX_SQUAD_SLOTS ? SQUAD_SLOT_COSTS[unlockedSlots] : null;
  const canBuyNextSlot = nextSlotCost ? saveState.resources.gems >= nextSlotCost.gems : false;

  return (
    <div className="space-y-4">
      {/* Top: 6-Slot Squad Formation (4 unlocked + 2 expensive buyable slots) + Team-Up Synergies */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="pixel-panel p-4 lg:col-span-2 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
            <div>
              <h2 className="font-pixel text-sm sm:text-base text-amber-300 flex items-center gap-2">
                <Users className="w-4 h-4" />
                Formação da Equipe ({filledSquadCount}/{unlockedSlots} Slots)
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {equippingSlotIdx !== null
                  ? `Escolha um herói abaixo para colocar em ${SLOT_LABELS[equippingSlotIdx]}`
                  : 'Clique em "Tirar" para remover um herói comum ou clique em um herói abaixo para equipar.'}
              </p>
            </div>

            <button
              onClick={() => {
                sfx.upgrade();
                setEquippingSlotIdx(null);
                onAutoEquipStrongest();
              }}
              className="pixel-btn px-3 py-1.5 text-[11px] font-pixel bg-emerald-400 text-slate-950 font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Wand2 className="w-3.5 h-3.5" />
              Auto-Equipe (Mais Fortes)
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
            {Array.from({ length: MAX_SQUAD_SLOTS }, (_, idx) => {
              const isUnlocked = idx < unlockedSlots;
              const isNextToBuy = idx === unlockedSlots;
              const slotCost = SQUAD_SLOT_COSTS[idx];

              if (!isUnlocked) {
                return (
                  <div
                    key={idx}
                    className={`p-2.5 border-2 flex flex-col items-center justify-between text-center gap-2 min-h-[144px] ${
                      isNextToBuy
                        ? 'border-amber-400/70 bg-[#181229]'
                        : 'border-[#252D46] bg-[#0B0F1A] opacity-65'
                    }`}
                  >
                    <div className="text-[10px] font-pixel text-amber-200">{SLOT_LABELS[idx]}</div>
                    <Lock className={`w-6 h-6 ${isNextToBuy ? 'text-amber-300' : 'text-slate-500'}`} />
                    {isNextToBuy && slotCost ? (
                      <div className="w-full space-y-1.5">
                        <div className="text-[10px] font-mono-num text-sky-300 flex items-center justify-center gap-1">
                          <Gem className="w-3 h-3 text-sky-400" />
                          {slotCost.gems.toLocaleString('pt-BR')}
                        </div>
                        <button
                          onClick={() => {
                            sfx.purchase();
                            onBuySquadSlot();
                          }}
                          disabled={!canBuyNextSlot}
                          className="pixel-btn w-full py-1 px-1.5 text-[10px] font-pixel bg-amber-400 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
                        >
                          Comprar Slot
                        </button>
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-400 leading-tight">
                        Compre o {idx}º Slot primeiro
                      </div>
                    )}
                  </div>
                );
              }

              const instId = saveState.squad[idx] || null;
              const owned = instId ? saveState.heroes.find((h) => h.instanceId === instId) : null;
              const tpl = owned ? HERO_MAP[owned.templateId] : null;
              const stats =
                owned && tpl
                  ? computeHeroStats(
                      owned,
                      saveState.gearInventory,
                      saveState.crestInventory,
                      equippedPet,
                      activeTeamUps
                    )
                  : null;
              const isPicking = equippingSlotIdx === idx;
              const canRemove = Boolean(owned && filledSquadCount > 1);

              return (
                <div
                  key={idx}
                  onClick={() => {
                    sfx.click();
                    setEquippingSlotIdx(isPicking ? null : idx);
                  }}
                  className={`relative p-2.5 border-2 cursor-pointer transition-colors flex flex-col items-center justify-between text-center gap-1.5 min-h-[144px] ${
                    isPicking
                      ? 'border-amber-300 bg-amber-950/35 ring-2 ring-amber-400/50'
                      : tpl
                        ? `${RARITY_COLORS[tpl.rarity].border} ${RARITY_COLORS[tpl.rarity].bg}`
                        : 'border-dashed border-[#38466D] bg-[#0D1220] hover:border-sky-400'
                  }`}
                >
                  <div className="w-full flex items-center justify-between gap-1">
                    <span className="text-[10px] font-mono-num text-slate-300">{SLOT_LABELS[idx]}</span>
                    {canRemove && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          sfx.click();
                          setEquippingSlotIdx(null);
                          onAssignSquadSlot(idx, null);
                        }}
                        title="Tirar herói do slot"
                        className="px-1.5 py-0.5 text-[9px] font-pixel bg-rose-600 hover:bg-rose-500 text-white border border-rose-300/60 cursor-pointer flex items-center gap-0.5"
                      >
                        <Trash2 className="w-2.5 h-2.5" /> Tirar
                      </button>
                    )}
                  </div>

                  {owned && tpl && stats ? (
                    <>
                      <HeroPixelSprite recipe={tpl.sprite} size={50} awakened={owned.awakened} />
                      <div className="w-full space-y-0.5">
                        <div className="text-[11px] font-semibold text-white truncate">
                          {owned.awakened ? tpl.awakenedName : tpl.name}
                        </div>
                        <div className="text-[10px] font-mono-num text-sky-300">
                          Nv.{owned.level} · {stats.power.toLocaleString('pt-BR')}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center gap-1 text-slate-400">
                      <PlusCircle className="w-5 h-5 text-sky-400" />
                      <span className="text-[10px] font-pixel">Slot Vazio</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Team-Up Synergies */}
        <div className="pixel-panel p-4 space-y-2.5">
          <h3 className="font-pixel text-sm text-emerald-300 flex items-center gap-2 border-b border-white/10 pb-2">
            <Sparkles className="w-4 h-4" />
            Sinergias Ativas ({activeTeamUps.length})
          </h3>
          {activeTeamUps.length === 0 ? (
            <p className="text-xs text-slate-400 leading-relaxed">
              Combine 2 ou mais heróis do mesmo universo na equipe para ativar bônus extras de ATQ, HP e Velocidade!
            </p>
          ) : (
            <div className="space-y-2 max-h-[155px] overflow-y-auto pr-1">
              {activeTeamUps.map((tu) => (
                <div key={tu.id} className="bg-[#0B0F1B] border border-emerald-500/40 p-2 text-xs">
                  <div className="font-pixel text-[11px] text-emerald-300">{tu.name}</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">{tu.description}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Hero Inventory Filter & Grid */}
      <div className="pixel-panel p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 border-b border-white/10 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'Divine', 'Secret', 'Mythic', 'Legendary', 'Epic', 'Rare', 'Uncommon'] as const).map((r) => (
              <button
                key={r}
                onClick={() => {
                  sfx.click();
                  setRarityFilter(r);
                }}
                className={`px-2.5 py-1 text-[11px] font-pixel cursor-pointer whitespace-nowrap ${
                  rarityFilter === r
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'bg-[#192138] text-slate-300 border border-[#2E3A5E]'
                }`}
              >
                {r === 'ALL' ? 'Todos' : RARITY_COLORS[r].label.split(' ')[0]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'Tank', 'Fighter', 'Ranged', 'Support'] as const).map((role) => (
              <button
                key={role}
                onClick={() => {
                  sfx.click();
                  setRoleFilter(role);
                }}
                className={`px-2.5 py-1 text-[11px] font-pixel cursor-pointer whitespace-nowrap ${
                  roleFilter === role
                    ? 'bg-sky-400 text-slate-950 font-bold'
                    : 'bg-[#192138] text-slate-300 border border-[#2E3A5E]'
                }`}
              >
                {role === 'ALL' ? 'Todas Classes' : role}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {sortedHeroes.map((owned) => {
            const tpl = HERO_MAP[owned.templateId];
            if (!tpl) return null;
            const rc = RARITY_COLORS[tpl.rarity];
            const inSquadIdx = saveState.squad.slice(0, unlockedSlots).indexOf(owned.instanceId);
            const inSquad = inSquadIdx >= 0;
            const stats = computeHeroStats(
              owned,
              saveState.gearInventory,
              saveState.crestInventory,
              equippedPet,
              activeTeamUps
            );

            return (
              <div
                key={owned.instanceId}
                className={`p-2.5 border-2 ${rc.border} ${rc.bg} flex flex-col justify-between gap-2 transition-all hover:brightness-110`}
              >
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    if (equippingSlotIdx !== null) {
                      onAssignSquadSlot(equippingSlotIdx, owned.instanceId);
                      setEquippingSlotIdx(null);
                    } else {
                      setSelectedHeroId(owned.instanceId);
                    }
                  }}
                  className="flex flex-col items-center gap-1.5 text-center cursor-pointer w-full"
                >
                  <div className="relative">
                    <HeroPortrait hero={tpl} size={66} awakened={owned.awakened} />
                    {inSquad && (
                      <span className="absolute -top-1 -right-1 bg-emerald-400 text-slate-950 text-[9px] font-pixel font-bold px-1 border border-black">
                        S{inSquadIdx + 1}
                      </span>
                    )}
                  </div>
                  <div className="w-full">
                    <div className={`text-[10px] font-mono-num ${rc.text}`}>{rc.label}</div>
                    <div className="text-xs font-semibold text-white truncate">
                      {owned.awakened ? tpl.awakenedName : tpl.name}
                    </div>
                    <div className="text-[10px] font-mono-num text-slate-300">
                      Nv.{owned.level} · {ELEMENT_INFO[tpl.element].label}
                    </div>
                    <div className="text-[11px] font-mono-num text-sky-300 font-bold">
                      {stats.power.toLocaleString('pt-BR')} PWR
                    </div>
                  </div>
                </button>

                {inSquad ? (
                  <button
                    type="button"
                    disabled={filledSquadCount <= 1}
                    onClick={() => {
                      sfx.click();
                      onAssignSquadSlot(inSquadIdx, null);
                    }}
                    className="pixel-btn w-full py-1 text-[10px] font-pixel bg-rose-600 text-white disabled:opacity-40 cursor-pointer"
                  >
                    Tirar (Slot {inSquadIdx + 1})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      sfx.upgrade();
                      if (equippingSlotIdx !== null) {
                        onAssignSquadSlot(equippingSlotIdx, owned.instanceId);
                        setEquippingSlotIdx(null);
                      } else {
                        onQuickEquipHero(owned.instanceId);
                      }
                    }}
                    className="pixel-btn w-full py-1 text-[10px] font-pixel bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                  >
                    {equippingSlotIdx !== null ? `Colocar S${equippingSlotIdx + 1}` : 'Equipar'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Hero Inspector Modal */}
      {inspectedHero && (
        <HeroDetailModal
          hero={inspectedHero}
          saveState={saveState}
          unlockedSlots={unlockedSlots}
          filledSquadCount={filledSquadCount}
          onClose={() => setSelectedHeroId(null)}
          onLevelUpHero={onLevelUpHero}
          onAwakenHero={onAwakenHero}
          onUpgradeBond={onUpgradeBond}
          onEquipGear={onEquipGear}
          onEquipCrest={onEquipCrest}
          onAssignSquadSlot={onAssignSquadSlot}
        />
      )}
    </div>
  );
};

interface HeroDetailModalProps {
  hero: OwnedHero;
  saveState: SaveState;
  unlockedSlots: number;
  filledSquadCount: number;
  onClose: () => void;
  onLevelUpHero: (heroInstanceId: string, scrollType: 'small' | 'large') => void;
  onAwakenHero: (heroInstanceId: string) => void;
  onUpgradeBond: (heroInstanceId: string) => void;
  onEquipGear: (heroInstanceId: string, slot: 'Weapon' | 'Relic', gearInstanceId: string | null) => void;
  onEquipCrest: (heroInstanceId: string, crestInstanceId: string | null) => void;
  onAssignSquadSlot: (slotIdx: number, heroInstanceId: string | null) => void;
}

const HeroDetailModal: React.FC<HeroDetailModalProps> = ({
  hero,
  saveState,
  unlockedSlots,
  filledSquadCount,
  onClose,
  onLevelUpHero,
  onAwakenHero,
  onUpgradeBond,
  onEquipGear,
  onEquipCrest,
  onAssignSquadSlot,
}) => {
  const tpl = HERO_MAP[hero.templateId];
  if (!tpl) return null;

  const activeTeamUps = getActiveTeamUps(saveState.squad, saveState.heroes);
  const equippedPet = saveState.pets.find((p) => p.instanceId === saveState.equippedPetId) || null;
  const stats = computeHeroStats(hero, saveState.gearInventory, saveState.crestInventory, equippedPet, activeTeamUps);

  const needsMedal = ['Mythic', 'Secret', 'Divine'].includes(tpl.rarity);
  const medalType = tpl.raidMedalType || 'gun_devil';
  const medalOwned =
    medalType === 'gun_devil'
      ? saveState.resources.gunDevilMedals
      : medalType === 'twin_devils'
        ? saveState.resources.twinDevilsMedals
        : saveState.resources.siegeGolemMedals;
  const medalLabel =
    medalType === 'gun_devil'
      ? 'Medalhas Gun Devil'
      : medalType === 'twin_devils'
        ? 'Medalhas Twin Devils'
        : 'Medalhas Siege Golem';
  const awakenGemCost = tpl.rarity === 'Legendary' ? 3000 : tpl.rarity === 'Epic' ? 1500 : 800;
  const canAwaken =
    !hero.awakened &&
    hero.level >= 20 &&
    (needsMedal ? medalOwned >= 5 : saveState.resources.gems >= awakenGemCost);

  const bondCostShards = hero.bondLevel * 10;
  const canBond = hero.shards >= bondCostShards;

  const weapons = saveState.gearInventory.filter((g) => GEAR_MAP[g.templateId]?.slot === 'Weapon');
  const relics = saveState.gearInventory.filter((g) => GEAR_MAP[g.templateId]?.slot === 'Relic');
  const currentSlotIdx = saveState.squad.slice(0, unlockedSlots).indexOf(hero.instanceId);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="pixel-panel-gold max-w-3xl w-full p-5 space-y-5 max-h-[90dvh] pixel-scroll">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3">
          <div className="flex items-center gap-4">
            <HeroPortrait hero={tpl} size={84} awakened={hero.awakened} />
            <div>
              <div className={`text-xs font-mono-num ${RARITY_COLORS[tpl.rarity].text}`}>
                {RARITY_COLORS[tpl.rarity].label} · {tpl.animeOrigin} · {tpl.role}
              </div>
              <h3 className="font-pixel text-xl text-white">
                {hero.awakened ? tpl.awakenedName : tpl.name}
              </h3>
              <div className="text-xs font-mono-num text-slate-300 mt-1">
                Nível {hero.level} · Vínculo Nv.{hero.bondLevel} ({hero.shards} Fragmentos)
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Fechar"
            className="pixel-btn p-2 bg-rose-600 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stats & Skills */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#0D111C] border border-[#252E47] p-3.5 space-y-2.5 text-xs">
            <div className="font-pixel text-amber-300">Atributos Totais</div>
            <div className="grid grid-cols-2 gap-2 font-mono-num">
              <div>HP: {stats.hp.toLocaleString('pt-BR')}</div>
              <div>ATQ: {stats.atk.toLocaleString('pt-BR')}</div>
              <div>DEF: {stats.def.toLocaleString('pt-BR')}</div>
              <div>VEL: {stats.spd}</div>
              <div>CRÍT: {stats.crit}%</div>
              <div className="text-sky-300">PODER: {stats.power.toLocaleString('pt-BR')}</div>
            </div>
            <div className="pt-2 border-t border-white/10 text-slate-300">
              <strong className="text-amber-200">{tpl.skill.name}:</strong> {tpl.skill.description}
            </div>
            <div className="text-slate-400">
              <strong>Passiva:</strong> {tpl.passiveDesc}
            </div>
          </div>

          {/* Progression Actions */}
          <div className="bg-[#0D111C] border border-[#252E47] p-3.5 space-y-3 text-xs">
            <div className="font-pixel text-sky-300">Evolução & Despertar</div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  sfx.upgrade();
                  onLevelUpHero(hero.instanceId, 'small');
                }}
                disabled={saveState.resources.xpScrollsSmall < 1}
                className="pixel-btn px-3 py-1.5 bg-sky-600 text-white disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                +1 Nv (Pergaminho P: {saveState.resources.xpScrollsSmall})
              </button>
              <button
                onClick={() => {
                  sfx.upgrade();
                  onLevelUpHero(hero.instanceId, 'large');
                }}
                disabled={saveState.resources.xpScrollsLarge < 1}
                className="pixel-btn px-3 py-1.5 bg-indigo-600 text-white disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                +5 Nv (Pergaminho G: {saveState.resources.xpScrollsLarge})
              </button>
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-amber-300">Despertar (Awakening)</div>
                <div className="text-slate-400">
                  {hero.awakened
                    ? 'Já Despertado (+38% Atributos + Aura Dourada)'
                    : needsMedal
                      ? `Requer Nv.20 + 5 ${medalLabel} (Você tem: ${medalOwned})`
                      : `Requer Nv.20 + ${awakenGemCost.toLocaleString('pt-BR')} Gemas`}
                </div>
              </div>
              <button
                onClick={() => {
                  sfx.summon(true);
                  onAwakenHero(hero.instanceId);
                }}
                disabled={!canAwaken}
                className="pixel-btn px-3 py-1.5 bg-amber-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {hero.awakened ? 'Despertado' : 'Despertar'}
              </button>
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-emerald-300">Vínculo (Bond Nv.{hero.bondLevel})</div>
                <div className="text-slate-400">Requer {bondCostShards} Fragmentos (+4% Atributos)</div>
              </div>
              <button
                onClick={() => {
                  sfx.upgrade();
                  onUpgradeBond(hero.instanceId);
                }}
                disabled={!canBond}
                className="pixel-btn px-3 py-1.5 bg-emerald-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                Melhorar Vínculo
              </button>
            </div>
          </div>
        </div>

        {/* Gear & Crest Assignment */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="bg-[#0D111C] border border-[#252E47] p-3 space-y-2">
            <div className="font-semibold text-slate-200 flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5 text-amber-400" /> Arma Equipada
            </div>
            <select
              value={hero.weaponGearId || ''}
              onChange={(e) => onEquipGear(hero.instanceId, 'Weapon', e.target.value || null)}
              className="w-full bg-[#151B2C] border border-[#2E3856] px-2 py-1.5 text-slate-100"
            >
              <option value="">-- Nenhuma --</option>
              {weapons.map((w) => {
                const gt = GEAR_MAP[w.templateId];
                const b = getGearComputedBonuses(w);
                return (
                  <option key={w.instanceId} value={w.instanceId}>
                    [{w.grade}] {gt?.name} +{w.upgradeLevel} (+{b.atk} ATQ)
                  </option>
                );
              })}
            </select>
          </div>

          <div className="bg-[#0D111C] border border-[#252E47] p-3 space-y-2">
            <div className="font-semibold text-slate-200 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-sky-400" /> Relíquia Equipada
            </div>
            <select
              value={hero.relicGearId || ''}
              onChange={(e) => onEquipGear(hero.instanceId, 'Relic', e.target.value || null)}
              className="w-full bg-[#151B2C] border border-[#2E3856] px-2 py-1.5 text-slate-100"
            >
              <option value="">-- Nenhuma --</option>
              {relics.map((r) => {
                const gt = GEAR_MAP[r.templateId];
                const b = getGearComputedBonuses(r);
                return (
                  <option key={r.instanceId} value={r.instanceId}>
                    [{r.grade}] {gt?.name} +{r.upgradeLevel} (+{b.hp} HP)
                  </option>
                );
              })}
            </select>
          </div>

          <div className="bg-[#0D111C] border border-[#252E47] p-3 space-y-2">
            <div className="font-semibold text-slate-200 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-rose-400" /> Brasão (Crest)
            </div>
            <select
              value={hero.crestId || ''}
              onChange={(e) => onEquipCrest(hero.instanceId, e.target.value || null)}
              className="w-full bg-[#151B2C] border border-[#2E3856] px-2 py-1.5 text-slate-100"
            >
              <option value="">-- Nenhum --</option>
              {saveState.crestInventory.map((c) => {
                const ct = CREST_MAP[c.templateId];
                return (
                  <option key={c.instanceId} value={c.instanceId}>
                    {ct?.name} ({ct?.rarity})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Squad Placement & Removal */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
          <span className="font-pixel text-slate-300">Colocar / Tirar da Equipe:</span>
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: unlockedSlots }, (_, idx) => (
              <button
                key={idx}
                onClick={() => {
                  sfx.click();
                  onAssignSquadSlot(idx, hero.instanceId);
                }}
                className={`pixel-btn px-3 py-1.5 font-pixel cursor-pointer ${
                  saveState.squad[idx] === hero.instanceId
                    ? 'bg-emerald-400 text-slate-950 font-bold'
                    : 'bg-[#1B2236] text-slate-200'
                }`}
              >
                {SLOT_LABELS[idx]}
              </button>
            ))}
            {currentSlotIdx >= 0 && filledSquadCount > 1 && (
              <button
                onClick={() => {
                  sfx.click();
                  onAssignSquadSlot(currentSlotIdx, null);
                }}
                className="pixel-btn px-3 py-1.5 font-pixel bg-rose-600 text-white cursor-pointer"
              >
                Tirar da Equipe
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
