import React, { useEffect, useRef, useState } from 'react';
import { Crown, Disc, Gem, Lock, ShoppingBag, Sparkles, Star, Swords, Users, X } from 'lucide-react';
import { HERO_MAP, HERO_TEMPLATES } from '../data/heroes';
import {
  GEAR_MAP,
  PET_MAP,
  PET_TEMPLATES,
  SHOP_BUNDLES,
  SHOP_SWORDS,
  ShopBundleItem,
  ShopSwordItem,
} from '../data/worldsAndSystems';
import { Rarity, SaveState } from '../types/game';
import { ELEMENT_INFO, MAX_SQUAD_SLOTS, RARITY_COLORS, SQUAD_SLOT_COSTS } from '../utils/gameMath';
import { sfx } from '../utils/sound';
import { HeroCoverCard, HeroPortrait, PetPixelSprite } from './PixelSprite';

interface ShopAndRouletteViewProps {
  saveState: SaveState;
  initialSubTab?: 'hero_wheel' | 'pet_wheel' | 'swords' | 'market';
  onSpinHeroWheel: (
    count: 1 | 5,
    useTickets: boolean
  ) => { instanceId: string; templateId: string; rarity: Rarity; isNew: boolean }[];
  onSpinPetWheel: (
    count: 1 | 5,
    useTickets: boolean
  ) => { instanceId: string; templateId: string; shiny: boolean }[];
  onEquipPet: (petInstanceId: string) => void;
  onQuickEquipHero: (heroInstanceId: string) => void;
  onBuySquadSlot: () => void;
  onBuySword: (item: ShopSwordItem) => void;
  onBuyBundle: (bundle: ShopBundleItem) => void;
}

const RARITY_RANK: Record<Rarity, number> = {
  Uncommon: 1,
  Rare: 2,
  Epic: 3,
  Legendary: 4,
  Mythic: 5,
  Secret: 6,
  Divine: 7,
};

const HERO_WHEEL_WEDGES: { label: string; rarity: Rarity; color: string }[] = [
  { label: 'Incomum 2★', rarity: 'Uncommon', color: '#059669' },
  { label: 'Raro 3★', rarity: 'Rare', color: '#0284C7' },
  { label: 'Épico 4★', rarity: 'Epic', color: '#7C3AED' },
  { label: 'Incomum 2★', rarity: 'Uncommon', color: '#047857' },
  { label: 'Lendário 5★', rarity: 'Legendary', color: '#D97706' },
  { label: 'Mítico 6★', rarity: 'Mythic', color: '#E11D48' },
  { label: 'Secreto 8★', rarity: 'Secret', color: '#0891B2' },
  { label: 'Divino 9★', rarity: 'Divine', color: '#CA8A04' },
];

const PET_WHEEL_WEDGES: { label: string; rarity: Rarity; color: string }[] = [
  { label: 'Pilot Duck', rarity: 'Rare', color: '#334155' },
  { label: 'Sky Cat', rarity: 'Epic', color: '#0284C7' },
  { label: 'Four-Tail Ape', rarity: 'Legendary', color: '#D97706' },
  { label: 'Sage Cat', rarity: 'Rare', color: '#475569' },
  { label: 'Nine-Tail Fox', rarity: 'Mythic', color: '#EA580C' },
  { label: 'Boss Toad', rarity: 'Epic', color: '#B91C1C' },
  { label: 'Ten-Tails', rarity: 'Secret', color: '#7C3AED' },
  { label: 'Wish Dragon', rarity: 'Divine', color: '#10B981' },
];

export const ShopAndRouletteView: React.FC<ShopAndRouletteViewProps> = ({
  saveState,
  initialSubTab = 'hero_wheel',
  onSpinHeroWheel,
  onSpinPetWheel,
  onEquipPet,
  onQuickEquipHero,
  onBuySquadSlot,
  onBuySword,
  onBuyBundle,
}) => {
  const [subTab, setSubTab] = useState<'hero_wheel' | 'pet_wheel' | 'swords' | 'market'>(initialSubTab);

  // Hero roulette & cover reveal state
  const [heroAngle, setHeroAngle] = useState(0);
  const [heroSpinning, setHeroSpinning] = useState(false);
  const [heroPreviewIdx, setHeroPreviewIdx] = useState(0);
  const [heroPrizes, setHeroPrizes] = useState<
    { instanceId: string; templateId: string; rarity: Rarity; isNew: boolean }[]
  >([]);
  const [selectedHeroIdx, setSelectedHeroIdx] = useState(0);
  const [heroRevealOpen, setHeroRevealOpen] = useState(false);

  // Pet roulette & reveal state
  const [petAngle, setPetAngle] = useState(0);
  const [petSpinning, setPetSpinning] = useState(false);
  const [petPreviewIdx, setPetPreviewIdx] = useState(0);
  const [petPrizes, setPetPrizes] = useState<{ instanceId: string; templateId: string; shiny: boolean }[]>([]);
  const [selectedPetIdx, setSelectedPetIdx] = useState(0);
  const [petRevealOpen, setPetRevealOpen] = useState(false);

  const [shopNotice, setShopNotice] = useState<string | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => {
        clearInterval(id);
        clearTimeout(id);
      });
    };
  }, []);

  const triggerHeroSpin = (count: 1 | 5, useTickets: boolean) => {
    if (heroSpinning) return;
    if (useTickets && saveState.resources.heroSpinTickets < count) return;
    if (!useTickets && saveState.resources.gems < (count === 1 ? 250 : 1150)) return;

    sfx.click();
    const won = onSpinHeroWheel(count, useTickets);
    if (won.length === 0) return;

    // Pick best prize to highlight on the wheel & cover reveal
    let bestIdx = 0;
    won.forEach((item, idx) => {
      if (RARITY_RANK[item.rarity] > RARITY_RANK[won[bestIdx].rarity]) {
        bestIdx = idx;
      }
    });

    const topRarity = won[bestIdx].rarity;
    const matchIdx = HERO_WHEEL_WEDGES.findIndex((w) => w.rarity === topRarity);
    const step = 360 / HERO_WHEEL_WEDGES.length;
    const targetSector = matchIdx >= 0 ? matchIdx : 0;
    const targetMod = (360 - (targetSector * step + step / 2) + 360) % 360;

    setHeroPrizes([]);
    setHeroRevealOpen(false);
    setHeroSpinning(true);
    setHeroAngle((prev) => {
      const base = Math.ceil(prev / 360) * 360 + 2160;
      return base + targetMod + Math.floor(Math.random() * 14 - 7);
    });

    // Rapidly cycle candidate hero covers while spinning ("escolhendo personagem com a capa")
    const cycleTimer = window.setInterval(() => {
      sfx.rouletteTick();
      setHeroPreviewIdx((prev) => (prev + 3 + Math.floor(Math.random() * 5)) % HERO_TEMPLATES.length);
    }, 95);
    timersRef.current.push(cycleTimer);

    const endTimer = window.setTimeout(() => {
      clearInterval(cycleTimer);
      setHeroPrizes(won);
      setSelectedHeroIdx(bestIdx);
      setHeroSpinning(false);
      setHeroRevealOpen(true);
      sfx.summon(won.some((w) => ['Epic', 'Legendary', 'Mythic', 'Secret', 'Divine'].includes(w.rarity)));
    }, 1850);
    timersRef.current.push(endTimer);
  };

  const triggerPetSpin = (count: 1 | 5, useTickets: boolean) => {
    if (petSpinning) return;
    if (useTickets && saveState.resources.petSpinTickets < count) return;
    if (!useTickets && saveState.resources.gems < (count === 1 ? 200 : 900)) return;

    sfx.click();
    const won = onSpinPetWheel(count, useTickets);
    if (won.length === 0) return;

    let bestIdx = 0;
    won.forEach((item, idx) => {
      const rItem = RARITY_RANK[PET_MAP[item.templateId]?.rarity || 'Rare'];
      const rBest = RARITY_RANK[PET_MAP[won[bestIdx].templateId]?.rarity || 'Rare'];
      if (rItem > rBest || (item.shiny && !won[bestIdx].shiny)) {
        bestIdx = idx;
      }
    });

    const bestRarity = PET_MAP[won[bestIdx].templateId]?.rarity || 'Rare';
    const matchIdx = PET_WHEEL_WEDGES.findIndex((w) => w.rarity === bestRarity);
    const step = 360 / PET_WHEEL_WEDGES.length;
    const targetSector = matchIdx >= 0 ? matchIdx : 0;
    const targetMod = (360 - (targetSector * step + step / 2) + 360) % 360;

    setPetPrizes([]);
    setPetRevealOpen(false);
    setPetSpinning(true);
    setPetAngle((prev) => {
      const base = Math.ceil(prev / 360) * 360 + 2160;
      return base + targetMod + Math.floor(Math.random() * 14 - 7);
    });

    const cycleTimer = window.setInterval(() => {
      sfx.rouletteTick();
      setPetPreviewIdx((prev) => (prev + 2 + Math.floor(Math.random() * 4)) % PET_TEMPLATES.length);
    }, 95);
    timersRef.current.push(cycleTimer);

    const endTimer = window.setTimeout(() => {
      clearInterval(cycleTimer);
      setPetPrizes(won);
      setSelectedPetIdx(bestIdx);
      setPetSpinning(false);
      setPetRevealOpen(true);
      sfx.summon(won.some((w) => w.shiny || ['Legendary', 'Mythic', 'Secret', 'Divine'].includes(PET_MAP[w.templateId]?.rarity || '')));
    }, 1850);
    timersRef.current.push(endTimer);
  };

  const cyclingHero = HERO_TEMPLATES[heroPreviewIdx] || HERO_TEMPLATES[0];
  const cyclingPet = PET_TEMPLATES[petPreviewIdx] || PET_TEMPLATES[0];
  const spotlightHeroPrize = heroPrizes[selectedHeroIdx] || heroPrizes[0];
  const spotlightHeroTpl = spotlightHeroPrize ? HERO_MAP[spotlightHeroPrize.templateId] : null;
  const spotlightPetPrize = petPrizes[selectedPetIdx] || petPrizes[0];
  const spotlightPetTpl = spotlightPetPrize ? PET_MAP[spotlightPetPrize.templateId] : null;

  return (
    <div className="space-y-5">
      {/* Organized Shop & Roulette Sub-Menu */}
      <div className="pixel-panel p-3.5 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#1A2138] via-[#171C30] to-[#1A2138]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              sfx.click();
              setSubTab('hero_wheel');
            }}
            className={`px-3.5 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'hero_wheel'
                ? 'bg-amber-400 text-slate-950 font-bold shadow-[0_2px_0_#78350F]'
                : 'bg-[#1B2236] border border-[#2E3856] text-slate-300 hover:text-white'
            }`}
          >
            <Disc className="w-3.5 h-3.5" />
            Roleta de Heróis
          </button>
          <button
            onClick={() => {
              sfx.click();
              setSubTab('pet_wheel');
            }}
            className={`px-3.5 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'pet_wheel'
                ? 'bg-emerald-400 text-slate-950 font-bold shadow-[0_2px_0_#064E3B]'
                : 'bg-[#1B2236] border border-[#2E3856] text-slate-300 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Roleta de Pets
          </button>
          <button
            onClick={() => {
              sfx.click();
              setSubTab('swords');
            }}
            className={`px-3.5 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'swords'
                ? 'bg-rose-500 text-white font-bold shadow-[0_2px_0_#881337]'
                : 'bg-[#1B2236] border border-[#2E3856] text-slate-300 hover:text-white'
            }`}
          >
            <Swords className="w-3.5 h-3.5" />
            Loja de Espadas
          </button>
          <button
            onClick={() => {
              sfx.click();
              setSubTab('market');
            }}
            className={`px-3.5 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'market'
                ? 'bg-sky-400 text-slate-950 font-bold shadow-[0_2px_0_#0C4A6E]'
                : 'bg-[#1B2236] border border-[#2E3856] text-slate-300 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Vários Negócios
          </button>
        </div>

        <div className="text-xs font-mono-num text-slate-300 flex flex-wrap items-center gap-3">
          <span className="bg-[#0F1424] border border-amber-400/40 px-2.5 py-1">
            Tickets Herói: <strong className="text-amber-300">{saveState.resources.heroSpinTickets}</strong>
          </span>
          <span className="bg-[#0F1424] border border-emerald-400/40 px-2.5 py-1">
            Tickets Pet: <strong className="text-emerald-300">{saveState.resources.petSpinTickets}</strong>
          </span>
          <span className="bg-[#0F1424] border border-cyan-400/40 px-2.5 py-1">
            Pedras Evolução: <strong className="text-cyan-300">{saveState.resources.petEvoStones}</strong>
          </span>
        </div>
      </div>

      {shopNotice && (
        <div className="pixel-panel px-4 py-2.5 border-emerald-400 text-xs text-emerald-300 font-medium">
          {shopNotice}
        </div>
      )}

      {/* ================= ROLETA DE HERÓIS ================= */}
      {subTab === 'hero_wheel' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
            {/* Left: Spinning Wheel + Buttons + Hard Rates */}
            <div className="pixel-panel p-5 sm:p-6 flex flex-col items-center justify-between gap-5">
              <div className="text-center">
                <h2 className="font-pixel text-lg text-amber-300">Roleta Suprema de Heróis</h2>
                <p className="text-xs text-slate-300 mt-1">
                  Conquiste heróis apenas na raça girando a roleta! Raridades altas são realmente raras.
                </p>
              </div>

              <PixelRouletteWheel wedges={HERO_WHEEL_WEDGES} rotationDeg={heroAngle} spinning={heroSpinning} />

              <div className="w-full space-y-3">
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={() => triggerHeroSpin(1, true)}
                    disabled={heroSpinning || saveState.resources.heroSpinTickets < 1}
                    className="pixel-btn px-4 py-2 text-xs font-pixel bg-emerald-400 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Girar 1x (1 Ticket)
                  </button>
                  <button
                    onClick={() => triggerHeroSpin(1, false)}
                    disabled={heroSpinning || saveState.resources.gems < 250}
                    className="pixel-btn px-4 py-2 text-xs font-pixel bg-sky-400 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Girar 1x (250 Gemas)
                  </button>
                  <button
                    onClick={() => triggerHeroSpin(5, false)}
                    disabled={heroSpinning || saveState.resources.gems < 1150}
                    className="pixel-btn px-4 py-2 text-xs font-pixel bg-amber-400 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Girar 5x (1.150 Gemas)
                  </button>
                </div>

                {/* Drop Rates & Pity Counters */}
                <div className="bg-[#0B0E18] border border-[#2A334D] p-2.5 text-[10px] font-mono-num text-slate-300 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                    <span className="text-emerald-300">Incomum 72%</span>
                    <span className="text-sky-300">Raro 21.5%</span>
                    <span className="text-purple-300">Épico 4.8%</span>
                    <span className="text-amber-300">Lendário 1.35%</span>
                    <span className="text-rose-300">Mítico+ 0.35%</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-4 text-slate-400 border-t border-white/10 pt-1">
                    <span>Garantia Lendário: <strong className="text-amber-300">{saveState.progress.summonPityLegendary}/50</strong></span>
                    <span>Mítico: <strong className="text-rose-300">{saveState.progress.summonPityMythic}/120</strong></span>
                    <span>Secreto: <strong className="text-cyan-300">{saveState.progress.summonPitySecret}/300</strong></span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Live Animated Character Cover Selection + Prize Showcase */}
            <div className="pixel-panel p-5 flex flex-col justify-between gap-4 min-h-[420px]">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <h3 className="font-pixel text-sm text-white flex items-center gap-2">
                  <Crown className="w-4 h-4 text-amber-300" />
                  {heroSpinning
                    ? 'Escolhendo Personagem...'
                    : spotlightHeroTpl
                      ? 'Capa do Personagem Sorteado'
                      : 'Vitrine da Roleta'}
                </h3>
                {heroPrizes.length > 0 && !heroSpinning && (
                  <span className="text-[11px] font-mono-num text-emerald-300">
                    {heroPrizes.length}x Sorteado{heroPrizes.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>

              {heroSpinning ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 py-2">
                  <div className="text-[11px] font-pixel text-amber-300 animate-pulse tracking-wider">
                    GIRANDO CAPAS DOS HERÓIS...
                  </div>
                  <div className="w-56 scale-95 transition-transform duration-75 ring-2 ring-amber-400/80 shadow-[0_0_24px_rgba(250,204,21,0.35)]">
                    <HeroCoverCard
                      hero={cyclingHero}
                      rarityLabel={RARITY_COLORS[cyclingHero.rarity].label}
                      rarityTextClass={RARITY_COLORS[cyclingHero.rarity].text}
                      rarityBorderClass={RARITY_COLORS[cyclingHero.rarity].border}
                      badgeText="SORTEANDO..."
                      size="md"
                    />
                  </div>
                </div>
              ) : spotlightHeroTpl && spotlightHeroPrize ? (
                <div className="flex-1 flex flex-col gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-4 items-center">
                    <div className="animate-roulette-pop">
                      <HeroCoverCard
                        hero={spotlightHeroTpl}
                        rarityLabel={RARITY_COLORS[spotlightHeroPrize.rarity].label}
                        rarityTextClass={RARITY_COLORS[spotlightHeroPrize.rarity].text}
                        rarityBorderClass={RARITY_COLORS[spotlightHeroPrize.rarity].border}
                        rarityGlowClass={RARITY_COLORS[spotlightHeroPrize.rarity].glow}
                        badgeText={spotlightHeroPrize.isNew ? 'NOVO!' : '+15 FRAG'}
                        size="md"
                      />
                    </div>
                    <div className="space-y-2 text-xs bg-[#0B0F1B] border border-[#2A334D] p-3.5">
                      <div className="font-pixel text-sm text-amber-300">{spotlightHeroTpl.name}</div>
                      <div className="text-slate-400">
                        Universo: <strong className="text-slate-200">{spotlightHeroTpl.animeOrigin}</strong> ·{' '}
                        <span className={ELEMENT_INFO[spotlightHeroTpl.element].color}>
                          {ELEMENT_INFO[spotlightHeroTpl.element].label}
                        </span>
                      </div>
                      <div className="border-t border-white/10 pt-2">
                        <div className="text-[11px] font-pixel text-sky-300">{spotlightHeroTpl.skill.name}</div>
                        <p className="text-slate-300 text-[11px] mt-0.5 leading-relaxed">
                          {spotlightHeroTpl.skill.description}
                        </p>
                      </div>
                      <div className="text-[11px] text-emerald-300 bg-emerald-950/35 border border-emerald-500/30 px-2 py-1">
                        {spotlightHeroPrize.isNew
                          ? 'Novo herói desbloqueado no seu time e Códex!'
                          : 'Herói repetido convertido em +15 Fragmentos de Vínculo!'}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          sfx.upgrade();
                          onQuickEquipHero(spotlightHeroPrize.instanceId);
                        }}
                        className={`pixel-btn w-full py-1.5 text-[11px] font-pixel font-bold cursor-pointer ${
                          saveState.squad.includes(spotlightHeroPrize.instanceId)
                            ? 'bg-emerald-400 text-slate-950'
                            : 'bg-amber-400 text-slate-950'
                        }`}
                      >
                        {saveState.squad.includes(spotlightHeroPrize.instanceId)
                          ? 'Já Está na Equipe ✓'
                          : 'Colocar na Equipe Agora'}
                      </button>
                    </div>
                  </div>

                  {heroPrizes.length > 1 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[10px] font-pixel text-slate-400">
                        TODOS OS GIROS (CLIQUE NA CAPA PARA AMPLIAR):
                      </div>
                      <div className="grid grid-cols-5 gap-2">
                        {heroPrizes.map((p, idx) => {
                          const tpl = HERO_MAP[p.templateId];
                          const rc = RARITY_COLORS[p.rarity];
                          return (
                            <button
                              key={`${p.templateId}_${idx}`}
                              onClick={() => {
                                sfx.click();
                                setSelectedHeroIdx(idx);
                              }}
                              className={`p-1.5 border-2 ${rc.border} ${rc.bg} flex flex-col items-center gap-1 cursor-pointer transition-transform ${
                                selectedHeroIdx === idx ? 'ring-2 ring-amber-300 scale-105' : 'opacity-80 hover:opacity-100'
                              }`}
                            >
                              <HeroPortrait hero={tpl} size={44} />
                              <span className="text-[9px] text-white truncate w-full text-center">{tpl.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-4">
                  <div className="grid grid-cols-3 gap-2.5 opacity-85">
                    {['soul_king', 'flame_hashira', 'cursed_king'].map((id) => {
                      const tpl = HERO_MAP[id];
                      if (!tpl) return null;
                      const rc = RARITY_COLORS[tpl.rarity];
                      return (
                        <div key={id} className={`p-1.5 border ${rc.border} ${rc.bg} flex flex-col items-center gap-1`}>
                          <HeroPortrait hero={tpl} size={62} />
                          <span className={`text-[9px] font-pixel ${rc.text} truncate max-w-[74px]`}>{tpl.name}</span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-slate-300 max-w-sm leading-relaxed">
                    Gire a roleta para ver a animação escolhendo o personagem e revelar a <strong className="text-amber-300">Capa do Herói</strong> conquistado!
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= ROLETA DE PETS ================= */}
      {subTab === 'pet_wheel' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          <div className="pixel-panel p-5 sm:p-6 flex flex-col items-center justify-between gap-5">
            <div className="text-center">
              <h2 className="font-pixel text-lg text-emerald-300">Roleta de Mascotes (18 Pets)</h2>
              <p className="text-xs text-slate-300 mt-1">
                Mascotes fortes são difíceis de sair! Gire e evolua seus pets favoritos na aba Mascotes.
              </p>
            </div>

            <PixelRouletteWheel wedges={PET_WHEEL_WEDGES} rotationDeg={petAngle} spinning={petSpinning} />

            <div className="w-full space-y-3">
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  onClick={() => triggerPetSpin(1, true)}
                  disabled={petSpinning || saveState.resources.petSpinTickets < 1}
                  className="pixel-btn px-4 py-2 text-xs font-pixel bg-emerald-400 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
                >
                  Girar 1x (1 Ticket Pet)
                </button>
                <button
                  onClick={() => triggerPetSpin(1, false)}
                  disabled={petSpinning || saveState.resources.gems < 200}
                  className="pixel-btn px-4 py-2 text-xs font-pixel bg-sky-400 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
                >
                  Girar 1x (200 Gemas)
                </button>
                <button
                  onClick={() => triggerPetSpin(5, false)}
                  disabled={petSpinning || saveState.resources.gems < 900}
                  className="pixel-btn px-4 py-2 text-xs font-pixel bg-amber-400 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
                >
                  Girar 5x (900 Gemas)
                </button>
              </div>

              <div className="bg-[#0B0E18] border border-[#2A334D] p-2.5 text-[10px] font-mono-num text-slate-300 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                <span className="text-sky-300">Raro 77%</span>
                <span className="text-purple-300">Épico 17.5%</span>
                <span className="text-amber-300">Lendário 4.3%</span>
                <span className="text-rose-300">Mítico 1.0%</span>
                <span className="text-cyan-300">Secreto+ 0.2%</span>
                <span className="text-yellow-300">Shiny 3%</span>
              </div>
            </div>
          </div>

          <div className="pixel-panel p-5 flex flex-col justify-between gap-4 min-h-[420px]">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="font-pixel text-sm text-white flex items-center gap-2">
                <Star className="w-4 h-4 text-emerald-300" />
                {petSpinning
                  ? 'Escolhendo Mascote...'
                  : spotlightPetTpl
                    ? 'Mascote Conquistado'
                    : 'Vitrine de Mascotes'}
              </h3>
            </div>

            {petSpinning ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-4">
                <div className="text-[11px] font-pixel text-emerald-300 animate-pulse">
                  SORTEANDO MASCOTE PIXEL...
                </div>
                <div
                  className={`p-5 border-2 ${RARITY_COLORS[cyclingPet.rarity].border} ${RARITY_COLORS[cyclingPet.rarity].bg} flex flex-col items-center gap-2 w-52`}
                >
                  <PetPixelSprite
                    species={cyclingPet.species}
                    primaryColor={cyclingPet.primaryColor}
                    secondaryColor={cyclingPet.secondaryColor}
                    size={88}
                  />
                  <div className="font-pixel text-xs text-white truncate max-w-full">{cyclingPet.name}</div>
                  <div className={`text-[10px] font-mono-num ${RARITY_COLORS[cyclingPet.rarity].text}`}>
                    {RARITY_COLORS[cyclingPet.rarity].label}
                  </div>
                </div>
              </div>
            ) : spotlightPetTpl && spotlightPetPrize ? (
              <div className="flex-1 flex flex-col gap-3">
                <div
                  className={`p-4 border-2 ${RARITY_COLORS[spotlightPetTpl.rarity].border} ${RARITY_COLORS[spotlightPetTpl.rarity].bg} ${RARITY_COLORS[spotlightPetTpl.rarity].glow} animate-roulette-pop flex flex-col sm:flex-row items-center gap-4`}
                >
                  <div className="p-3 bg-[#090D16] border-2 border-emerald-400/50">
                    <PetPixelSprite
                      species={spotlightPetTpl.species}
                      primaryColor={spotlightPetTpl.primaryColor}
                      secondaryColor={spotlightPetTpl.secondaryColor}
                      shiny={spotlightPetPrize.shiny}
                      size={88}
                    />
                  </div>
                  <div className="space-y-1.5 text-xs flex-1">
                    <div className={`text-[11px] font-mono-num ${RARITY_COLORS[spotlightPetTpl.rarity].text}`}>
                      {RARITY_COLORS[spotlightPetTpl.rarity].label} · {spotlightPetTpl.category}
                    </div>
                    <div className="font-pixel text-base text-white">
                      {spotlightPetPrize.shiny ? '★ Shiny ' : ''}
                      {spotlightPetTpl.name}
                    </div>
                    <div className="font-mono-num text-emerald-300 text-[11px]">
                      +{spotlightPetTpl.atkPct}% ATQ · +{spotlightPetTpl.hpPct}% HP · +{spotlightPetTpl.spdFlat} VEL
                    </div>
                    <p className="text-slate-300 text-[11px]">{spotlightPetTpl.activeSkillDesc}</p>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.upgrade();
                        onEquipPet(spotlightPetPrize.instanceId);
                      }}
                      className={`pixel-btn mt-1 px-3 py-1.5 text-[11px] font-pixel font-bold cursor-pointer ${
                        saveState.equippedPetId === spotlightPetPrize.instanceId
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-amber-400 text-slate-950'
                      }`}
                    >
                      {saveState.equippedPetId === spotlightPetPrize.instanceId
                        ? 'Equipado na Arena ✓'
                        : 'Equipar Mascote Agora'}
                    </button>
                  </div>
                </div>

                {petPrizes.length > 1 && (
                  <div className="grid grid-cols-5 gap-2">
                    {petPrizes.map((p, idx) => {
                      const pt = PET_MAP[p.templateId];
                      const rc = RARITY_COLORS[pt.rarity];
                      return (
                        <button
                          key={`${p.templateId}_${idx}`}
                          onClick={() => {
                            sfx.click();
                            setSelectedPetIdx(idx);
                          }}
                          className={`p-2 border-2 ${rc.border} ${rc.bg} flex flex-col items-center gap-1 cursor-pointer ${
                            selectedPetIdx === idx ? 'ring-2 ring-emerald-300' : 'opacity-80 hover:opacity-100'
                          }`}
                        >
                          <PetPixelSprite
                            species={pt.species}
                            primaryColor={pt.primaryColor}
                            secondaryColor={pt.secondaryColor}
                            shiny={p.shiny}
                            size={40}
                          />
                          <span className="text-[9px] text-white truncate w-full text-center">
                            {p.shiny ? '★ ' : ''}
                            {pt.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-4">
                <div className="flex items-center gap-4 opacity-85">
                  {['sky_cat', 'nine_tail_fox', 'wish_dragon'].map((pid) => {
                    const pt = PET_MAP[pid];
                    if (!pt) return null;
                    return (
                      <div key={pid} className="p-2.5 bg-[#0D111C] border border-emerald-500/40 flex flex-col items-center gap-1">
                        <PetPixelSprite
                          species={pt.species}
                          primaryColor={pt.primaryColor}
                          secondaryColor={pt.secondaryColor}
                          size={48}
                        />
                        <span className="text-[9px] font-pixel text-emerald-300">{pt.name}</span>
                      </div>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-300 max-w-sm">
                  Gire a Roleta de Mascotes para tentar conquistar companheiros raros e variantes Shiny!
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= LOJA DE ESPADAS ================= */}
      {subTab === 'swords' && (
        <div className="pixel-panel p-5 space-y-4">
          <div>
            <h2 className="font-pixel text-base text-rose-300">Arsenal de Espadas & Armas Pixel</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Compre espadas diretamente para equipar seus heróis e reforjar notas até S/X no Ferreiro.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {SHOP_SWORDS.map((item) => {
              const gt = GEAR_MAP[item.templateId];
              if (!gt) return null;
              const rc = RARITY_COLORS[gt.rarity];
              const canAfford =
                item.currency === 'gold'
                  ? saveState.resources.gold >= item.price
                  : saveState.resources.gems >= item.price;

              return (
                <div
                  key={item.templateId}
                  className={`p-4 border-2 ${rc.border} bg-gradient-to-b from-[#13192B] to-[#0B0F1A] flex flex-col justify-between gap-3 shadow-[0_4px_0_#070910]`}
                >
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                      <span className={`font-pixel text-sm ${rc.text}`}>{gt.name}</span>
                      <Swords className={`w-4 h-4 shrink-0 ${rc.text}`} />
                    </div>
                    <div className="text-slate-400">{rc.label} · {gt.slot === 'Weapon' ? 'Espada/Arma' : 'Relíquia'}</div>
                    <p className="text-slate-300">{item.tagline}</p>
                    <div className="font-mono-num text-[11px] text-sky-300 bg-[#090D16] border border-sky-500/25 px-2.5 py-1.5">
                      +{gt.atkBonus} ATQ · +{gt.hpBonus} HP · +{gt.critBonus}% CRIT · +{gt.spdBonus} VEL
                    </div>
                  </div>

                  <button
                    disabled={!canAfford}
                    onClick={() => {
                      sfx.purchase();
                      onBuySword(item);
                      setShopNotice(`Você comprou ${gt.name}! Veja no inventário de Heróis ou Forja.`);
                    }}
                    className={`pixel-btn w-full py-2 text-xs font-pixel font-bold cursor-pointer disabled:opacity-40 ${
                      item.currency === 'gold'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-sky-400 text-slate-950'
                    }`}
                  >
                    Comprar · {item.price.toLocaleString('pt-BR')} {item.currency === 'gold' ? 'Ouro' : 'Gemas'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= VÁRIOS NEGÓCIOS (MERCADO) ================= */}
      {subTab === 'market' && (() => {
        const unlockedSlots = Math.min(
          MAX_SQUAD_SLOTS,
          Math.max(4, saveState.progress.unlockedSquadSlots || saveState.squad.length || 4)
        );
        const nextSlotCost = unlockedSlots < MAX_SQUAD_SLOTS ? SQUAD_SLOT_COSTS[unlockedSlots] : null;
        const canBuySlot = nextSlotCost ? saveState.resources.gems >= nextSlotCost.gems : false;

        return (
          <div className="pixel-panel p-5 space-y-4">
            <div>
              <h2 className="font-pixel text-base text-sky-300">Mercado Geral (Vários Negócios)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Expanda os slots da sua equipe, compre Pedras de Evolução de Mascotes, Tickets de Roleta, Ovos e Materiais de Forja.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Expensive Extra Squad Slot Upgrade */}
              <div className="p-4 border-2 border-amber-400 bg-gradient-to-b from-[#231936] to-[#110D1B] flex flex-col justify-between gap-3 shadow-[0_4px_0_#07050A]">
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                    <span className="font-pixel text-sm text-amber-300">
                      {nextSlotCost ? `Expandir: ${nextSlotCost.label}` : 'Slots no Máximo (6/6)'}
                    </span>
                    <Users className="w-4 h-4 text-amber-300 shrink-0" />
                  </div>
                  <p className="text-slate-300 leading-relaxed pt-1">
                    {nextSlotCost
                      ? `Libere mais 1 espaço permanente para lutar com ${unlockedSlots + 1} heróis ao mesmo tempo na arena! (${unlockedSlots}/${MAX_SQUAD_SLOTS} atuais)`
                      : 'Você já desbloqueou todos os 6 slots de heróis na arena!'}
                  </p>
                </div>

                {nextSlotCost ? (
                  <button
                    disabled={!canBuySlot}
                    onClick={() => {
                      sfx.purchase();
                      onBuySquadSlot();
                      setShopNotice(`Novo slot liberado! Agora você pode lutar com ${unlockedSlots + 1} heróis!`);
                    }}
                    className="pixel-btn w-full py-2 text-xs font-pixel font-bold bg-amber-400 text-slate-950 disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Gem className="w-3.5 h-3.5" />
                    Comprar · {nextSlotCost.gems.toLocaleString('pt-BR')} Gemas
                  </button>
                ) : (
                  <div className="py-2 text-center text-xs font-pixel text-emerald-300 border border-emerald-500/40 bg-emerald-950/30 flex items-center justify-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" /> 6/6 Slots Desbloqueados
                  </div>
                )}
              </div>

              {SHOP_BUNDLES.map((bundle) => {
                const canAfford =
                  bundle.currency === 'gold'
                    ? saveState.resources.gold >= bundle.price
                    : saveState.resources.gems >= bundle.price;

                return (
                  <div
                    key={bundle.id}
                    className="p-4 border-2 border-[#344166] bg-gradient-to-b from-[#13192B] to-[#0B0F1A] flex flex-col justify-between gap-3 shadow-[0_4px_0_#070910]"
                  >
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                        <span className="font-pixel text-sm text-amber-300">{bundle.name}</span>
                        <ShoppingBag className="w-4 h-4 text-sky-300 shrink-0" />
                      </div>
                      <p className="text-slate-300 leading-relaxed pt-1">{bundle.description}</p>
                    </div>

                    <button
                      disabled={!canAfford}
                      onClick={() => {
                        sfx.purchase();
                        onBuyBundle(bundle);
                        setShopNotice(`Compra realizada: ${bundle.name}!`);
                      }}
                      className={`pixel-btn w-full py-2 text-xs font-pixel font-bold cursor-pointer disabled:opacity-40 ${
                        bundle.currency === 'gold'
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-sky-400 text-slate-950'
                      }`}
                    >
                      Comprar · {bundle.price.toLocaleString('pt-BR')} {bundle.currency === 'gold' ? 'Ouro' : 'Gemas'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* ================= DRAMATIC COVER REVEAL POPUP FOR HERO SPIN ================= */}
      {heroRevealOpen && spotlightHeroTpl && spotlightHeroPrize && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setHeroRevealOpen(false)}
        >
          <div
            className="pixel-panel animate-roulette-pop w-full max-w-md border-2 border-amber-400 p-5 space-y-4 shadow-[0_0_40px_rgba(250,204,21,0.35)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/15 pb-2">
              <div className="font-pixel text-sm text-amber-300 flex items-center gap-2">
                <Sparkles className="w-4 h-4" /> HERÓI CONQUISTADO NA ROLETA!
              </div>
              <button
                onClick={() => setHeroRevealOpen(false)}
                aria-label="Fechar revelação"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <HeroCoverCard
              hero={spotlightHeroTpl}
              rarityLabel={RARITY_COLORS[spotlightHeroPrize.rarity].label}
              rarityTextClass={RARITY_COLORS[spotlightHeroPrize.rarity].text}
              rarityBorderClass={RARITY_COLORS[spotlightHeroPrize.rarity].border}
              rarityGlowClass={RARITY_COLORS[spotlightHeroPrize.rarity].glow}
              badgeText={spotlightHeroPrize.isNew ? 'NOVO!' : '+15 FRAGMENTOS'}
              size="lg"
            />

            <p className="text-xs text-slate-300 text-center leading-relaxed">
              {spotlightHeroTpl.skill.description}
            </p>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  sfx.upgrade();
                  onQuickEquipHero(spotlightHeroPrize.instanceId);
                  setHeroRevealOpen(false);
                }}
                className="pixel-btn flex-1 py-2.5 text-xs font-pixel bg-emerald-400 text-slate-950 font-bold cursor-pointer"
              >
                {saveState.squad.includes(spotlightHeroPrize.instanceId)
                  ? 'Na Equipe ✓'
                  : 'Colocar na Equipe'}
              </button>
              <button
                onClick={() => {
                  sfx.click();
                  setHeroRevealOpen(false);
                }}
                className="pixel-btn flex-1 py-2.5 text-xs font-pixel bg-amber-400 text-slate-950 font-bold cursor-pointer"
              >
                Continuar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= DRAMATIC COVER REVEAL POPUP FOR PET SPIN ================= */}
      {petRevealOpen && spotlightPetTpl && spotlightPetPrize && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPetRevealOpen(false)}
        >
          <div
            className="pixel-panel animate-roulette-pop w-full max-w-sm border-2 border-emerald-400 p-5 space-y-4 shadow-[0_0_40px_rgba(16,185,129,0.3)] text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/15 pb-2">
              <div className="font-pixel text-sm text-emerald-300 flex items-center gap-2">
                <Sparkles className="w-4 h-4" /> MASCOTE CONQUISTADO!
              </div>
              <button
                onClick={() => setPetRevealOpen(false)}
                aria-label="Fechar revelação de mascote"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className={`p-5 border-2 ${RARITY_COLORS[spotlightPetTpl.rarity].border} ${RARITY_COLORS[spotlightPetTpl.rarity].bg} flex flex-col items-center gap-2`}
            >
              <PetPixelSprite
                species={spotlightPetTpl.species}
                primaryColor={spotlightPetTpl.primaryColor}
                secondaryColor={spotlightPetTpl.secondaryColor}
                shiny={spotlightPetPrize.shiny}
                size={96}
              />
              <div className={`text-xs font-mono-num ${RARITY_COLORS[spotlightPetTpl.rarity].text}`}>
                {RARITY_COLORS[spotlightPetTpl.rarity].label} · {spotlightPetTpl.category}
              </div>
              <div className="font-pixel text-base text-white">
                {spotlightPetPrize.shiny ? '★ SHINY ' : ''}
                {spotlightPetTpl.name}
              </div>
              <div className="text-[11px] font-mono-num text-emerald-300">
                +{spotlightPetTpl.atkPct}% ATQ · +{spotlightPetTpl.hpPct}% HP · +{spotlightPetTpl.spdFlat} VEL
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  sfx.upgrade();
                  onEquipPet(spotlightPetPrize.instanceId);
                  setPetRevealOpen(false);
                }}
                className="pixel-btn flex-1 py-2.5 text-xs font-pixel bg-amber-400 text-slate-950 font-bold cursor-pointer"
              >
                {saveState.equippedPetId === spotlightPetPrize.instanceId
                  ? 'Equipado ✓'
                  : 'Equipar Mascote'}
              </button>
              <button
                onClick={() => {
                  sfx.click();
                  setPetRevealOpen(false);
                }}
                className="pixel-btn flex-1 py-2.5 text-xs font-pixel bg-emerald-400 text-slate-950 font-bold cursor-pointer"
              >
                Continuar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface PixelRouletteWheelProps {
  wedges: { label: string; rarity: Rarity; color: string }[];
  rotationDeg: number;
  spinning?: boolean;
}

const PixelRouletteWheel: React.FC<PixelRouletteWheelProps> = ({
  wedges,
  rotationDeg,
  spinning = false,
}) => {
  const step = 360 / wedges.length;
  const gradientStops = wedges
    .map((w, i) => `${w.color} ${i * step}deg ${(i + 1) * step}deg`)
    .join(', ');

  return (
    <div className="relative w-60 h-60 sm:w-68 sm:h-68 flex items-center justify-center">
      {/* Top Pointer Needle with Tick Bounce */}
      <div
        className={`absolute -top-3 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[12px] border-l-transparent border-r-[12px] border-r-transparent border-t-[22px] border-t-amber-300 drop-shadow-[0_3px_2px_rgba(0,0,0,0.95)] ${
          spinning ? 'animate-needle-tick' : ''
        }`}
        aria-hidden="true"
      />

      {/* Outer Decorative Rim Studs */}
      <div
        className={`absolute inset-0 rounded-full border-4 border-amber-300/70 pointer-events-none ${
          spinning ? 'animate-roulette-glow' : ''
        }`}
      />

      {/* Spinning Wheel */}
      <div
        className="w-full h-full rounded-full border-4 border-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.35)] relative overflow-hidden"
        style={{
          background: `conic-gradient(${gradientStops})`,
          transform: `rotate(${rotationDeg}deg)`,
          transition: 'transform 1850ms cubic-bezier(0.12, 0.92, 0.2, 1)',
        }}
      >
        {wedges.map((w, idx) => {
          const midAngle = idx * step + step / 2;
          return (
            <div
              key={idx}
              className="absolute inset-0 flex items-start justify-center pt-4 pointer-events-none"
              style={{ transform: `rotate(${midAngle}deg)` }}
            >
              <span className="text-[9px] font-pixel text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] bg-black/60 px-1.5 py-0.5 border border-white/20">
                {w.label}
              </span>
            </div>
          );
        })}

        {/* Center Hub */}
        <div className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-gradient-to-b from-[#1F2742] to-[#0D111E] border-4 border-amber-300 flex items-center justify-center shadow-[0_0_12px_rgba(0,0,0,0.9)]">
          <span className="font-pixel text-[10px] text-amber-300">
            {spinning ? '...' : 'GIRAR'}
          </span>
        </div>
      </div>
    </div>
  );
};
