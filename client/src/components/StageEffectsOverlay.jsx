import { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { Gavel, Sparkles, Dices, XCircle } from 'lucide-react';
import { formatMoney } from '../lib/format.js';

export function StageEffectsOverlay({ event, currencySymbol = '₹' }) {
  const [visibleEventId, setVisibleEventId] = useState(null);

  useEffect(() => {
    if (!event?.id) return;
    const ageMs = Date.now() - new Date(event.timestamp).getTime();
    if (ageMs > 10000) return;

    setVisibleEventId(event.id);

    if (event.type === 'SOLD' || (event.type === 'REVEAL' && event.revealMode === 'CONFETTI')) {
      confetti({
        particleCount: 95,
        spread: 75,
        origin: { y: 0.6 },
      });
    }

    const duration = event.type === 'REVEAL' ? 2200 : 3200;
    const timer = setTimeout(() => setVisibleEventId(null), duration);
    return () => clearTimeout(timer);
  }, [event]);

  if (!event || visibleEventId !== event.id) return null;

  if (event.type === 'REVEAL') {
    const isConfetti = event.revealMode === 'CONFETTI';
    return (
      <div
        onClick={() => setVisibleEventId(null)}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 cursor-pointer"
      >
        <div className="animate-draw-reveal max-w-sm w-full rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-[#1a2234] to-[#0b0d12] p-7 text-center shadow-2xl">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-amber-400 text-slate-950">
            {isConfetti ? <Sparkles className="w-8 h-8" /> : <Dices className="w-8 h-8" />}
          </div>
          <div className="text-xs font-black uppercase tracking-[0.25em] text-amber-400">
            {isConfetti ? 'CONFETTI REVEAL' : 'LUCKY DRAW'}
          </div>
          {event.photoUrl && (
            <img
              src={event.photoUrl}
              alt={event.playerName}
              className="mx-auto mt-4 h-40 w-36 rounded-2xl object-cover border-2 border-amber-400/60 shadow-lg"
            />
          )}
          <div className="mt-4 font-display text-3xl font-black uppercase text-white">
            #{event.lotNumber} {event.playerName}
          </div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-400 mt-1">
            {event.playerCategory}
          </div>
        </div>
      </div>
    );
  }

  const isSold = event.type === 'SOLD';
  return (
    <div
      onClick={() => setVisibleEventId(null)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 cursor-pointer"
    >
      <div
        className={`animate-hammer max-w-md w-full rounded-3xl border-4 p-8 text-center shadow-2xl ${
          isSold
            ? 'border-emerald-400 bg-gradient-to-b from-emerald-950 to-[#0b0d12]'
            : 'border-rose-500 bg-gradient-to-b from-rose-950 to-[#0b0d12]'
        }`}
      >
        <div
          className={`mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full ${
            isSold ? 'bg-emerald-500 text-slate-950' : 'bg-rose-600 text-white'
          }`}
        >
          {isSold ? <Gavel className="w-10 h-10" /> : <XCircle className="w-10 h-10" />}
        </div>
        <div
          className={`font-display text-5xl font-black uppercase tracking-widest ${
            isSold ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {isSold ? 'SOLD!' : 'UNSOLD'}
        </div>
        <div className="mt-3 text-2xl font-black uppercase text-white">
          #{event.lotNumber} {event.playerName}
        </div>
        <div className="text-xs font-bold uppercase tracking-wider text-amber-400 mt-1">
          {event.playerCategory}
        </div>

        {isSold && (
          <div className="mt-5 rounded-2xl border border-emerald-500/30 bg-black/40 p-4">
            <div className="text-xs uppercase tracking-wider text-slate-400">Acquired By</div>
            <div className="text-xl font-black text-white mt-0.5">{event.teamName}</div>
            <div className="text-3xl font-black text-emerald-400 mt-1">
              {formatMoney(event.amount, currencySymbol)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
