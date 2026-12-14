import React, { useMemo, useState } from 'react';
import { Egg, Flame, Hammer, Sparkles, Trash2 } from 'lucide-react';
import { CREST_MAP, GEAR_MAP, GEAR_TEMPLATES, PET_MAP, PET_TEMPLATES, STORY_MAPS } from '../data/worldsAndSystems';
import { GearGrade, OwnedCrest, OwnedGear, OwnedPet, Rarity, SaveState } from '../types/game';
import { getGearComputedBonuses, RARITY_COLORS } from '../utils/gameMath';
import { sfx } from '../utils/sound';
import { PetPixelSprite } from './PixelSprite';

interface ForgeAndCrestsViewProps {
  saveState: SaveState;
  initialSubTab?: 'forge' | 'crests' | 'pets';
  onCraftGear: (templateId: string) => void;
  onReforgeGear: (gearInstanceId: string) => void;
  onUpgradeGear: (gearInstanceId: string) => void;
  onSellLowGradeGear: () => void;
  onRollCrests: (count: 1 | 5) => OwnedCrest[];
  onHatchEgg: (type: 'pet' | 'beast') => OwnedPet | null;
  onEquipPet: (petInstanceId: string | null) => void;
  onLevelUpPet: (petInstanceId: string) => void;
  onEvolvePet: (petInstanceId: string) => void;
}

const GRADE_STYLE: Record<GearGrade, string> = {
  X: 'text-yellow-300 font-bold',
  S: 'text-cyan-300 font-bold',
  A: 'text-rose-300 font-semibold',
  B: 'text-purple-300',
  C: 'text-sky-300',
  D: 'text-slate-400',
};

export const ForgeAndCrestsView: React.FC<ForgeAndCrestsViewProps> = ({
  saveState,
  initialSubTab = 'forge',
  onCraftGear,
  onReforgeGear,
  onUpgradeGear,
  onSellLowGradeGear,
  onRollCrests,
  onHatchEgg,
  onEquipPet,
  onLevelUpPet,
  onEvolvePet,
}) => {
  const [subTab, setSubTab] = useState<'forge' | 'crests' | 'pets'>(initialSubTab);
  const [lastCrests, setLastCrests] = useState<OwnedCrest[]>([]);
  const [lastPet, setLastPet] = useState<OwnedPet | null>(null);

  React.useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const craftableTemplates = GEAR_TEMPLATES.filter((g) => !!g.craftCost);

  const sortedPets = useMemo(() => {
    const rank: Record<Rarity, number> = {
      Divine: 7,
      Secret: 6,
      Mythic: 5,
      Legendary: 4,
      Epic: 3,
      Rare: 2,
      Uncommon: 1,
    };
    return [...saveState.pets].sort((a, b) => {
      const eqA = a.instanceId === saveState.equippedPetId ? 1 : 0;
      const eqB = b.instanceId === saveState.equippedPetId ? 1 : 0;
      if (eqA !== eqB) return eqB - eqA;
      const rA = rank[PET_MAP[a.templateId]?.rarity || 'Rare'] || 0;
      const rB = rank[PET_MAP[b.templateId]?.rarity || 'Rare'] || 0;
      if (rA !== rB) return rB - rA;
      if (a.shiny !== b.shiny) return a.shiny ? -1 : 1;
      return b.level - a.level;
    });
  }, [saveState.pets, saveState.equippedPetId]);

  return (
    <div className="space-y-5">
      {/* Sub-navigation Tabs */}
      <div className="pixel-panel p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              sfx.click();
              setSubTab('forge');
            }}
            className={`px-4 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer ${
              subTab === 'forge'
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'bg-[#1B2236] border border-[#2E3856] text-slate-300'
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            Ferreiro & Forja
          </button>
          <button
            onClick={() => {
              sfx.click();
              setSubTab('crests');
            }}
            className={`px-4 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer ${
              subTab === 'crests'
                ? 'bg-rose-500 text-white font-bold'
                : 'bg-[#1B2236] border border-[#2E3856] text-slate-300'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Brasões (Crests)
          </button>
          <button
            onClick={() => {
              sfx.click();
              setSubTab('pets');
            }}
            className={`px-4 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer ${
              subTab === 'pets'
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'bg-[#1B2236] border border-[#2E3856] text-slate-300'
            }`}
          >
            <Egg className="w-3.5 h-3.5" />
            Mascotes (18 Pets)
          </button>
        </div>

        <div className="text-xs font-mono-num text-slate-300 flex flex-wrap items-center gap-4">
          <span>Minério: <strong className="text-amber-300">{saveState.resources.ore.toLocaleString('pt-BR')}</strong></span>
          <span>Tokens Míticos: <strong className="text-rose-300">{saveState.resources.mythicTokens}</strong></span>
          <span>Tokens Brasão: <strong className="text-sky-300">{saveState.resources.crestTokens}</strong></span>
        </div>
      </div>

      {/* ================= BLACKSMITH FORGE ================= */}
      {subTab === 'forge' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Craft Blueprints */}
          <div className="pixel-panel p-5 space-y-4">
            <div>
              <h3 className="font-pixel text-sm text-amber-300">Forjar Equipamentos</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Use Fragmentos dos mapas do Modo História e Tokens Míticos para criar equipamentos lendários.
              </p>
            </div>

            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {craftableTemplates.map((gt) => {
                const cost = gt.craftCost!;
                const mapInfo = STORY_MAPS.find((m) => m.id === cost.mapId);
                const ownedFrag = cost.mapId ? saveState.resources.fragments[cost.mapId] || 0 : 0;
                const hasFrag = !cost.fragments || ownedFrag >= cost.fragments;
                const hasMythic = !cost.mythicTokens || saveState.resources.mythicTokens >= cost.mythicTokens;
                const hasGold = saveState.resources.gold >= cost.gold;
                const canCraft = hasFrag && hasMythic && hasGold;

                return (
                  <div
                    key={gt.id}
                    className={`p-3 border ${RARITY_COLORS[gt.rarity].border} bg-[#0D111C] flex items-center justify-between gap-3`}
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2">
                        <span className={`font-semibold ${RARITY_COLORS[gt.rarity].text}`}>{gt.name}</span>
                        <span className="text-slate-400">· {gt.slot === 'Weapon' ? 'Arma' : 'Relíquia'}</span>
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-300">
                        Base: +{gt.atkBonus} ATQ · +{gt.hpBonus} HP · +{gt.defBonus} DEF · +{gt.critBonus}% CRIT
                      </div>
                      {gt.passiveDesc && <div className="text-[11px] text-amber-200/80">{gt.passiveDesc}</div>}
                      <div className="text-[11px] font-mono-num text-slate-400">
                        Custo: {cost.gold.toLocaleString('pt-BR')} Ouro
                        {cost.fragments ? ` · ${ownedFrag}/${cost.fragments} ${mapInfo?.fragmentName || 'Frag'}` : ''}
                        {cost.mythicTokens ? ` · ${cost.mythicTokens} Tokens Míticos` : ''}
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        sfx.upgrade();
                        onCraftGear(gt.id);
                      }}
                      disabled={!canCraft}
                      className="pixel-btn px-3 py-2 text-xs font-pixel bg-amber-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      Forjar
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Owned Gear Reforge & Limit Break */}
          <div className="pixel-panel p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-pixel text-sm text-sky-300">
                  Inventário de Forja ({saveState.gearInventory.length})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Reforje com Minério para buscar Notas S/X (90%–100%) e aprimore até +10.
                </p>
              </div>
              <button
                onClick={() => {
                  sfx.click();
                  onSellLowGradeGear();
                }}
                className="px-2.5 py-1.5 text-xs bg-rose-950/70 border border-rose-500/60 text-rose-200 hover:bg-rose-900/70 cursor-pointer flex items-center gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Vender Notas D/C
              </button>
            </div>

            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {saveState.gearInventory.map((gear) => {
                const tpl = GEAR_MAP[gear.templateId];
                if (!tpl) return null;
                const bonus = getGearComputedBonuses(gear);
                const reforgeCost = 40;
                const upgradeCostGold = (gear.upgradeLevel + 1) * 800;

                return (
                  <div
                    key={gear.instanceId}
                    className={`p-3 border ${RARITY_COLORS[tpl.rarity].border} bg-[#0D111C] flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                  >
                    <div className="text-xs space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`font-mono-num ${GRADE_STYLE[gear.grade]}`}>
                          [{gear.grade} · {gear.rollPct}%]
                        </span>
                        <span className={`font-semibold ${RARITY_COLORS[tpl.rarity].text}`}>
                          {tpl.name} +{gear.upgradeLevel}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-300">
                        +{bonus.atk} ATQ · +{bonus.hp} HP · +{bonus.def} DEF · +{bonus.crit}% CRIT · +{bonus.spd} VEL
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => {
                          sfx.upgrade();
                          onReforgeGear(gear.instanceId);
                        }}
                        disabled={saveState.resources.ore < reforgeCost}
                        className="px-2.5 py-1.5 text-[11px] font-mono-num bg-sky-600 text-white disabled:opacity-40 cursor-pointer"
                      >
                        Reforjar ({reforgeCost} Minério)
                      </button>
                      <button
                        onClick={() => {
                          sfx.upgrade();
                          onUpgradeGear(gear.instanceId);
                        }}
                        disabled={gear.upgradeLevel >= 10 || saveState.resources.gold < upgradeCostGold}
                        className="px-2.5 py-1.5 text-[11px] font-mono-num bg-amber-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
                      >
                        {gear.upgradeLevel >= 10 ? 'MAX +10' : `+1 (${upgradeCostGold})`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= CRESTS SYSTEM ================= */}
      {subTab === 'crests' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="pixel-panel p-5 space-y-4">
            <h3 className="font-pixel text-sm text-rose-300">Rolar Brasões (Crests)</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Cada herói pode equipar 1 Brasão. Busque os lendários <strong>Drums of Liberation</strong> (DPS) e <strong>Moonlight Miracle</strong> (Tanque)!
            </p>

            <div className="bg-[#0D111C] border border-[#252E47] p-3 text-xs font-mono-num space-y-1.5">
              <div className="flex justify-between text-cyan-300">
                <span>Pity Brasão Secreto</span>
                <span>{saveState.progress.crestPity} / 100</span>
              </div>
              <div className="h-2 bg-slate-900 border border-slate-700">
                <div
                  className="h-full bg-cyan-400"
                  style={{ width: `${saveState.progress.crestPity}%` }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => {
                  const res = onRollCrests(1);
                  if (res.length) {
                    sfx.summon(res.some((c) => CREST_MAP[c.templateId]?.rarity === 'Secret'));
                    setLastCrests(res);
                  }
                }}
                disabled={saveState.resources.crestTokens < 20}
                className="pixel-btn px-4 py-2.5 text-xs font-pixel bg-rose-500 text-white font-bold disabled:opacity-40 cursor-pointer"
              >
                Rolar 1 Brasão · 20 Tokens
              </button>
              <button
                onClick={() => {
                  const res = onRollCrests(5);
                  if (res.length) {
                    sfx.summon(res.some((c) => ['Secret', 'Mythic'].includes(CREST_MAP[c.templateId]?.rarity || '')));
                    setLastCrests(res);
                  }
                }}
                disabled={saveState.resources.crestTokens < 100}
                className="pixel-btn px-4 py-2.5 text-xs font-pixel bg-amber-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
              >
                Rolar 5 Brasões · 100 Tokens
              </button>
            </div>

            {lastCrests.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="text-xs font-semibold text-amber-300">Últimos Obtidos:</div>
                {lastCrests.map((c) => {
                  const ct = CREST_MAP[c.templateId];
                  return (
                    <div key={c.instanceId} className={`p-2 border ${RARITY_COLORS[ct.rarity].border} bg-[#0D111C] text-xs`}>
                      <div className={RARITY_COLORS[ct.rarity].text}>
                        {ct.name} ({ct.rarity})
                      </div>
                      <div className="text-[11px] text-slate-400">{ct.specialDesc}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pixel-panel p-5 lg:col-span-2 space-y-3">
            <h3 className="font-pixel text-sm text-white">
              Coleção de Brasões ({saveState.crestInventory.length})
            </h3>
            {saveState.crestInventory.length === 0 ? (
              <p className="text-xs text-slate-400">
                Você ainda não rolou nenhum Brasão. Use seus Tokens de Brasão ao lado e depois equipe na aba Equipe!
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1">
                {saveState.crestInventory.map((crest) => {
                  const ct = CREST_MAP[crest.templateId];
                  if (!ct) return null;
                  return (
                    <div
                      key={crest.instanceId}
                      className={`p-3 border ${RARITY_COLORS[ct.rarity].border} bg-[#0D111C] text-xs space-y-1`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`font-semibold ${RARITY_COLORS[ct.rarity].text}`}>{ct.name}</span>
                        <span className="text-[11px] font-mono-num text-slate-400">{ct.rarity}</span>
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-300">
                        +{ct.atkPct}% ATQ · +{ct.hpPct}% HP · +{ct.defPct}% DEF · +{ct.critPct}% CRIT · +{ct.spdFlat} VEL
                      </div>
                      <div className="text-[11px] text-slate-400">{ct.specialDesc}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= PETS SYSTEM (ALL 18 PETS) ================= */}
      {subTab === 'pets' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="pixel-panel p-5 space-y-4">
            <h3 className="font-pixel text-sm text-emerald-300">Chocar Ovos de Mascote</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Mascotes concedem bônus passivos para toda a equipe e ativam habilidades em batalha. Variantes <strong>Shiny (12%)</strong> ganham +25% de poder!
            </p>

            <div className="space-y-2.5">
              <button
                onClick={() => {
                  const hatched = onHatchEgg('pet');
                  if (hatched) {
                    const pt = PET_MAP[hatched.templateId];
                    sfx.summon(hatched.shiny || ['Divine', 'Secret', 'Mythic'].includes(pt.rarity));
                    setLastPet(hatched);
                  }
                }}
                disabled={saveState.resources.petEggs < 1}
                className="w-full pixel-btn px-4 py-2.5 text-xs font-pixel bg-emerald-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
              >
                Chocar Ovo de Mascote ({saveState.resources.petEggs})
              </button>
              <button
                onClick={() => {
                  const hatched = onHatchEgg('beast');
                  if (hatched) {
                    sfx.summon(true);
                    setLastPet(hatched);
                  }
                }}
                disabled={saveState.resources.beastEggs < 1}
                className="w-full pixel-btn px-4 py-2.5 text-xs font-pixel bg-amber-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
              >
                Chocar Ovo Bestial ({saveState.resources.beastEggs})
              </button>
            </div>

            {lastPet && (
              <div className="bg-[#0D111C] border border-emerald-400 p-3 flex items-center gap-3">
                <PetPixelSprite
                  species={PET_MAP[lastPet.templateId].species}
                  primaryColor={PET_MAP[lastPet.templateId].primaryColor}
                  secondaryColor={PET_MAP[lastPet.templateId].secondaryColor}
                  shiny={lastPet.shiny}
                  size={52}
                />
                <div className="text-xs">
                  <div className="text-emerald-300 font-bold flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    {lastPet.shiny ? 'SHINY! ' : ''}
                    {PET_MAP[lastPet.templateId].name}
                  </div>
                  <div className="text-slate-300">{PET_MAP[lastPet.templateId].activeSkillName}</div>
                </div>
              </div>
            )}

            <div className="text-[11px] text-slate-400 border-t border-white/10 pt-3">
              Total de Espécies no Jogo: {PET_TEMPLATES.length} Mascotes (incluindo Wish Dragon, Ten-Tails e Cursed Queen).
            </div>
          </div>

          <div className="pixel-panel p-5 lg:col-span-2 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-pixel text-sm text-white">
                Meus Mascotes & Evolução ({saveState.pets.length})
              </h3>
              <span className="text-xs font-mono-num text-cyan-300">
                Pedras de Evolução: <strong>{saveState.resources.petEvoStones}</strong>
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto pr-1">
              {sortedPets.map((pet) => {
                const pt = PET_MAP[pet.templateId];
                if (!pt) return null;
                const isEquipped = saveState.equippedPetId === pet.instanceId;
                const upgCost = pet.level * 600;
                const evoStage = pet.evolutionStage || 1;
                const evoStoneCost = evoStage === 1 ? 2 : 4;
                const evoGoldCost = evoStage === 1 ? 1500 : 4000;
                const canEvolve =
                  evoStage < 3 &&
                  saveState.resources.petEvoStones >= evoStoneCost &&
                  saveState.resources.gold >= evoGoldCost;
                const evoLabel =
                  evoStage === 3 ? 'Supremo ★3' : evoStage === 2 ? 'Alpha ★2' : 'Base ★1';
                const evoMult = evoStage === 3 ? 2.0 : evoStage === 2 ? 1.45 : 1.0;

                return (
                  <div
                    key={pet.instanceId}
                    className={`p-3 border-2 ${
                      isEquipped
                        ? 'border-emerald-400 bg-emerald-950/25'
                        : `${RARITY_COLORS[pt.rarity].border} bg-[#0D111C]`
                    } flex items-center justify-between gap-3`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PetPixelSprite
                        species={pt.species}
                        primaryColor={pt.primaryColor}
                        secondaryColor={pt.secondaryColor}
                        shiny={pet.shiny}
                        evolutionStage={evoStage}
                        size={52}
                      />
                      <div className="text-xs min-w-0">
                        <div className={`font-semibold truncate ${RARITY_COLORS[pt.rarity].text}`}>
                          {pet.shiny ? '★ Shiny ' : ''}
                          {pt.name} (Nv.{pet.level})
                        </div>
                        <div className="text-[10px] font-mono-num text-cyan-300">{evoLabel}</div>
                        <div className="text-[11px] font-mono-num text-slate-300">
                          +{Math.round(pt.atkPct * evoMult)}% ATQ · +{Math.round(pt.hpPct * evoMult)}% HP · +
                          {Math.round(pt.spdFlat * evoMult)} VEL
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">{pt.activeSkillDesc}</div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button
                        onClick={() => {
                          sfx.click();
                          onEquipPet(isEquipped ? null : pet.instanceId);
                        }}
                        className={`pixel-btn px-2.5 py-1 text-[11px] font-pixel cursor-pointer ${
                          isEquipped
                            ? 'bg-emerald-400 text-slate-950 font-bold'
                            : 'bg-sky-500 text-slate-950 font-bold'
                        }`}
                      >
                        {isEquipped ? 'Equipado ✓' : 'Equipar'}
                      </button>
                      <button
                        onClick={() => {
                          sfx.upgrade();
                          onLevelUpPet(pet.instanceId);
                        }}
                        disabled={saveState.resources.gold < upgCost}
                        className="px-2.5 py-1 text-[10px] font-mono-num bg-amber-500/20 border border-amber-500/50 text-amber-200 disabled:opacity-40 cursor-pointer"
                      >
                        +Nv ({upgCost})
                      </button>
                      <button
                        onClick={() => {
                          sfx.summon(true);
                          onEvolvePet(pet.instanceId);
                        }}
                        disabled={!canEvolve}
                        className="px-2.5 py-1 text-[10px] font-mono-num bg-cyan-500/25 border border-cyan-400 text-cyan-200 disabled:opacity-40 cursor-pointer"
                      >
                        {evoStage >= 3 ? 'MAX ★3' : `Evoluir (${evoStoneCost}P)`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
