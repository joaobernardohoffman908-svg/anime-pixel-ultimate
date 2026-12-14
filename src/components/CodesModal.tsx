import React, { useState } from 'react';
import { Gift, RotateCcw, X } from 'lucide-react';
import { PROMO_CODES, PromoCode } from '../data/worldsAndSystems';
import { SaveState } from '../types/game';
import { sfx } from '../utils/sound';

interface CodesModalProps {
  saveState: SaveState;
  onClose: () => void;
  onRedeemCode: (promo: PromoCode) => void;
  onResetSave: () => void;
}

export const CodesModal: React.FC<CodesModalProps> = ({
  saveState,
  onClose,
  onRedeemCode,
  onResetSave,
}) => {
  const [inputCode, setInputCode] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputCode.trim().toUpperCase();
    if (!cleaned) return;

    const found = PROMO_CODES.find((c) => c.code === cleaned);
    if (!found) {
      setFeedback({ type: 'err', msg: 'Código inválido ou expirado.' });
      return;
    }
    if (saveState.progress.redeemedCodes.includes(found.code)) {
      setFeedback({ type: 'err', msg: 'Este código já foi resgatado nesta conta.' });
      return;
    }
    if (saveState.progress.playerLevel < found.minLevel) {
      setFeedback({
        type: 'err',
        msg: `Requer Nível de Jogador ${found.minLevel} (Você está no Nv.${saveState.progress.playerLevel}).`,
      });
      return;
    }

    sfx.victory();
    onRedeemCode(found);
    setFeedback({ type: 'ok', msg: `Resgatado: ${found.label}` });
    setInputCode('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="pixel-panel max-w-lg w-full p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="font-pixel text-base text-amber-300 flex items-center gap-2">
            <Gift className="w-4 h-4" />
            Códigos de Anime Pixel Legends
          </h3>
          <button
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 bg-[#1C2336] border border-[#2E3856] text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value)}
            placeholder="Digite o código (ex: PIXELSTART)"
            className="flex-1 bg-[#0B0E17] border border-[#2E3856] px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            className="pixel-btn px-4 py-2 text-xs font-pixel bg-amber-500 text-slate-950 font-bold cursor-pointer"
          >
            Resgatar
          </button>
        </form>

        {feedback && (
          <div
            className={`text-xs p-2.5 border ${
              feedback.type === 'ok'
                ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-300'
                : 'border-rose-500/60 bg-rose-950/40 text-rose-300'
            }`}
          >
            {feedback.msg}
          </div>
        )}

        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-300">
            Códigos Disponíveis (Seu Nível: {saveState.progress.playerLevel})
          </div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {PROMO_CODES.map((c) => {
              const redeemed = saveState.progress.redeemedCodes.includes(c.code);
              return (
                <div
                  key={c.code}
                  className="p-2.5 bg-[#0D111C] border border-[#252E47] flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-mono-num font-bold text-amber-300">{c.code}</div>
                    <div className="text-[11px] text-slate-400">{c.label}</div>
                  </div>
                  <button
                    type="button"
                    disabled={redeemed}
                    onClick={() => setInputCode(c.code)}
                    className="px-2.5 py-1 text-[11px] bg-[#1C2336] border border-[#2E3856] text-slate-200 disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    {redeemed ? 'Resgatado' : 'Usar'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="border-t border-white/10 pt-3 flex items-center justify-between text-xs">
          <span className="text-slate-400">Progresso salvo automaticamente no navegador.</span>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reiniciar Save
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onResetSave();
                setConfirmReset(false);
                onClose();
              }}
              className="px-2.5 py-1 bg-rose-600 text-white font-bold cursor-pointer"
            >
              Confirmar Reset
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
