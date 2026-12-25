import { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { Gavel, Sparkles, Dices, XCircle } from 'lucide-react';
import { formatMoney } from '../lib/format.js';

export function StageEffectsOverlay({ event, currencySymbol = '₹' }) {
  const [visibleEventId, setVisibleEventId] = useState(null);
  const handledEventIdRef = useRef(null);
  const timerRef = useRef(null);

  function dismissOverlay() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setVisibleEventId(null);
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!event?.id) return;
    if (handledEventIdRef.current === event.id) return;

    const ageMs = Date.now() - new Date(event.timestamp).getTime();
    handledEventIdRef.current = event.id;
    if (ageMs > 10000) return;

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    setVisibleEventId(event.id);

    if (event.type === 'SOLD' || (event.type === 'REVEAL' && event.revealMode === 'CONFETTI')) {
      confetti({
        particleCount: 95,
        spread: 75,
        origin: { y: 0.6 },
      });
    }

    const duration = event.type === 'REVEAL' ? 2200 : 3400;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setVisibleEventId(null);
    }, duration);
  }, [event]);

  if (!event || visibleEventId !== event.id) return null;
  if (!['REVEAL', 'SOLD', 'UNSOLD'].includes(event.type)) return null;

  if (event.type === 'REVEAL') {
    const isConfetti = event.revealMode === 'CONFETTI';
    return (
      <div
        onClick={dismissOverlay}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 cursor-pointer"
      >
        <div className="animate-draw-reveal max-w-sm w-full rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-[#1a2234] to-[#0b0d12] p-7 text-center shadow-2xl">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-amber-400 text-slate-950">
            {isConfetti ? <Sparkles className="w-7 h-7" /> : <Dices className="w-7 h-7" />}
          </div>
          <div className="text-xs font-black uppercase tracking-[0.25em] text-amber-400">
            {isConfetti ? 'CONFETTI REVEAL' : 'LUCKY DRAW'}
          </div>
          {event.photoUrl && (
            <img
              src={event.photoUrl}
              alt={event.playerName}
              className="mx-auto mt-4 h-48 w-44 rounded-2xl object-contain bg-slate-950 p-1 border-2 border-amber-400/60 shadow-lg"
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
      onClick={dismissOverlay}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 cursor-pointer"
    >
      <div
        className={`animate-hammer max-w-md w-full rounded-3xl border-4 p-6 sm:p-7 text-center shadow-2xl ${
          isSold
            ? 'border-emerald-400 bg-gradient-to-b from-emerald-950 to-[#0b0d12]'
            : 'border-rose-500 bg-gradient-to-b from-rose-950 to-[#0b0d12]'
        }`}
      >
        <div className="flex items-center justify-center gap-2.5 mb-3">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-full ${
              isSold ? 'bg-emerald-500 text-slate-950' : 'bg-rose-600 text-white'
            }`}
          >
            {isSold ? <Gavel className="w-6 h-6" /> : <XCircle className="w-6 h-6" />}
          </div>
          <div
            className={`font-display text-4xl sm:text-5xl font-black uppercase tracking-widest ${
              isSold ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {isSold ? 'SOLD!' : 'UNSOLD'}
          </div>
        </div>

        {event.photoUrl && (
          <img
            src={event.photoUrl}
            alt={event.playerName}
            className={`mx-auto my-3 h-48 w-44 rounded-2xl object-contain bg-slate-950 p-1 border-2 shadow-2xl ${
              isSold ? 'border-emerald-400/75' : 'border-rose-400/60'
            }`}
          />
        )}

        <div className="mt-2 text-2xl font-black uppercase text-white">
          #{event.lotNumber} {event.playerName}
        </div>
        <div className="text-xs font-bold uppercase tracking-wider text-amber-400 mt-1">
          {event.playerCategory}
        </div>

        {isSold && (
          <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-black/45 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Acquired By</div>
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
