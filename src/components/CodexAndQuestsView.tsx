import React, { useState } from 'react';
import { Award, BookOpen, CheckCircle2 } from 'lucide-react';
import { HERO_TEMPLATES } from '../data/heroes';
import { PET_TEMPLATES, QUEST_DEFS } from '../data/worldsAndSystems';
import { SaveState } from '../types/game';
import { ELEMENT_INFO, RARITY_COLORS } from '../utils/gameMath';
import { sfx } from '../utils/sound';
import { HeroPortrait, PetPixelSprite } from './PixelSprite';

interface CodexAndQuestsViewProps {
  saveState: SaveState;
  onClaimQuest: (questId: string) => void;
  onClaimIndexMilestone: (milestoneCount: number) => void;
}

const INDEX_MILESTONES = [
  { count: 8, rewardGems: 1500, rewardEggs: 1 },
  { count: 15, rewardGems: 3000, rewardEggs: 2 },
  { count: 25, rewardGems: 5500, rewardEggs: 3 },
  { count: 35, rewardGems: 10000, rewardEggs: 5 },
];

export const CodexAndQuestsView: React.FC<CodexAndQuestsViewProps> = ({
  saveState,
  onClaimQuest,
  onClaimIndexMilestone,
}) => {
  const [subTab, setSubTab] = useState<'heroes' | 'pets' | 'quests'>('heroes');

  const discoveredHeroSet = new Set(saveState.discoveredHeroIds);
  const discoveredPetSet = new Set(saveState.discoveredPetIds);
  const totalDiscovered = discoveredHeroSet.size + discoveredPetSet.size;

  const getQuestProgress = (metric: (typeof QUEST_DEFS)[number]['metric']) => {
    if (metric === 'infiniteWave') return saveState.progress.infiniteBestWave;
    return saveState.progress.stats[metric];
  };

  return (
    <div className="space-y-5">
      {/* Header & Index Milestone Strip */}
      <div className="pixel-panel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              sfx.click();
              setSubTab('heroes');
            }}
            className={`px-4 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer ${
              subTab === 'heroes'
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'bg-[#1B2236] border border-[#2E3856] text-slate-300'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Heróis ({discoveredHeroSet.size}/{HERO_TEMPLATES.length})
          </button>
          <button
            onClick={() => {
              sfx.click();
              setSubTab('pets');
            }}
            className={`px-4 py-2 text-xs font-pixel cursor-pointer ${
              subTab === 'pets'
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'bg-[#1B2236] border border-[#2E3856] text-slate-300'
            }`}
          >
            Mascotes ({discoveredPetSet.size}/{PET_TEMPLATES.length})
          </button>
          <button
            onClick={() => {
              sfx.click();
              setSubTab('quests');
            }}
            className={`px-4 py-2 text-xs font-pixel flex items-center gap-1.5 cursor-pointer ${
              subTab === 'quests'
                ? 'bg-sky-500 text-slate-950 font-bold'
                : 'bg-[#1B2236] border border-[#2E3856] text-slate-300'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Missões & Conquistas
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
          <span className="text-slate-400">Marcos do Códex ({totalDiscovered}):</span>
          {INDEX_MILESTONES.map((ms) => {
            const claimed = saveState.progress.claimedIndexMilestones.includes(ms.count);
            const ready = totalDiscovered >= ms.count && !claimed;
            return (
              <button
                key={ms.count}
                disabled={!ready}
                onClick={() => {
                  sfx.victory();
                  onClaimIndexMilestone(ms.count);
                }}
                className={`px-2.5 py-1 border text-[11px] ${
                  claimed
                    ? 'border-emerald-500/40 text-emerald-400 bg-emerald-950/30'
                    : ready
                      ? 'border-amber-400 bg-amber-500 text-slate-950 font-bold cursor-pointer'
                      : 'border-[#2E3856] bg-[#0D111C] text-slate-400'
                }`}
              >
                {ms.count} Descobertos {claimed ? '✓' : ready ? '· Resgatar!' : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* HERO CODEX */}
      {subTab === 'heroes' && (
        <div className="pixel-panel p-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {HERO_TEMPLATES.map((hero) => {
              const unlocked = discoveredHeroSet.has(hero.id);
              const rc = RARITY_COLORS[hero.rarity];
              return (
                <div
                  key={hero.id}
                  className={`p-3 border-2 ${rc.border} ${
                    unlocked ? rc.bg : 'bg-[#0B0E17] opacity-55 grayscale'
                  } flex flex-col items-center text-center gap-2`}
                >
                  <HeroPortrait hero={hero} size={72} />
                  <div className="w-full">
                    <div className={`text-[10px] font-mono-num ${rc.text}`}>{rc.label}</div>
                    <div className="text-xs font-semibold text-white truncate">{hero.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {ELEMENT_INFO[hero.element].label} · {hero.role}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PET CODEX */}
      {subTab === 'pets' && (
        <div className="pixel-panel p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {PET_TEMPLATES.map((pet) => {
              const unlocked = discoveredPetSet.has(pet.id);
              const rc = RARITY_COLORS[pet.rarity];
              return (
                <div
                  key={pet.id}
                  className={`p-3 border-2 ${rc.border} ${
                    unlocked ? rc.bg : 'bg-[#0B0E17] opacity-55 grayscale'
                  } flex items-center gap-3`}
                >
                  <PetPixelSprite
                    species={pet.species}
                    primaryColor={pet.primaryColor}
                    secondaryColor={pet.secondaryColor}
                    size={50}
                  />
                  <div className="text-xs space-y-0.5 min-w-0">
                    <div className={`font-semibold ${rc.text}`}>
                      {pet.name} · {pet.rarity}
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-300">
                      +{pet.atkPct}% ATQ · +{pet.hpPct}% HP · +{pet.spdFlat} VEL
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{pet.activeSkillDesc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* QUESTS */}
      {subTab === 'quests' && (
        <div className="pixel-panel p-5 space-y-3">
          {QUEST_DEFS.map((q) => {
            const current = getQuestProgress(q.metric);
            const claimed = saveState.progress.claimedQuests.includes(q.id);
            const done = current >= q.target;

            return (
              <div
                key={q.id}
                className="p-4 border border-[#2A334D] bg-[#0D111C] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <div className="font-pixel text-sm text-white flex items-center gap-2">
                    {claimed && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                    {q.title}
                  </div>
                  <div className="text-slate-300">{q.description}</div>
                  <div className="font-mono-num text-amber-300">
                    Progresso: {Math.min(current, q.target)} / {q.target} · Recompensa: {q.rewardGems.toLocaleString('pt-BR')} Gemas, {q.rewardOre} Minério, {q.rewardCrestTokens} Tokens
                    {q.rewardEggs > 0 ? `, ${q.rewardEggs} Ovos` : ''}
                  </div>
                </div>

                <button
                  disabled={!done || claimed}
                  onClick={() => {
                    sfx.victory();
                    onClaimQuest(q.id);
                  }}
                  className={`pixel-btn px-4 py-2 text-xs font-pixel shrink-0 ${
                    claimed
                      ? 'bg-emerald-950/60 text-emerald-400 border-emerald-500/40'
                      : done
                        ? 'bg-amber-500 text-slate-950 font-bold cursor-pointer'
                        : 'bg-slate-800 text-slate-400 opacity-60'
                  }`}
                >
                  {claimed ? 'Resgatada' : done ? 'Resgatar' : 'Em Progresso'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
