import { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { Gavel, Sparkles, Dices, XCircle, Coins, Zap, Trophy, CheckCircle2, Crown } from 'lucide-react';
import { formatMoney, getAssignedRoleMeta } from '../lib/format.js';

export const REVEAL_OVERRIDE_OPTIONS = [
  { key: 'AUTO', label: 'Follow Organiser' },
  { key: 'TOSS', label: 'Coin Toss' },
  { key: 'DRAW', label: 'Lucky Draw' },
  { key: 'CONFETTI', label: 'Confetti' },
  { key: 'NONE', label: 'Instant (No Spin)' },
];

export function resolveEffectiveRevealMode(eventRevealMode, revealOverride = 'AUTO') {
  const ov = String(revealOverride || 'AUTO').toUpperCase();
  if (ov === 'NONE') return 'NONE';
  if (ov === 'TOSS' || ov === 'DRAW' || ov === 'CONFETTI') return ov;
  const raw = String(eventRevealMode || '').toUpperCase();
  if (raw === 'TOSS' || raw === 'DRAW' || raw === 'CONFETTI') return raw;
  return 'NONE';
}

export function StageEffectsOverlay({
  event,
  currencySymbol = '₹',
  tournamentName = '',
  tournamentLogo = '',
  revealOverride = 'AUTO',
}) {
  const [visibleEventId, setVisibleEventId] = useState(null);
  const [tossPhase, setTossPhase] = useState('TOSSING'); // 'TOSSING' | 'REVEALED'
  const handledEventIdRef = useRef(null);
  const timerRef = useRef(null);
  const tossTimerRef = useRef(null);

  const effectiveRevealMode = resolveEffectiveRevealMode(event?.revealMode, revealOverride);

  function clearTimers() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (tossTimerRef.current) {
      clearTimeout(tossTimerRef.current);
      tossTimerRef.current = null;
    }
  }

  function dismissOverlay() {
    clearTimers();
    setVisibleEventId(null);
  }

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useEffect(() => {
    if (!event?.id) return;
    if (handledEventIdRef.current === event.id) return;

    const ageMs = Date.now() - new Date(event.timestamp).getTime();
    handledEventIdRef.current = event.id;
    if (ageMs > 15000) return;

    const chosenRevealMode = resolveEffectiveRevealMode(event.revealMode, revealOverride);
    if (event.type === 'REVEAL' && chosenRevealMode === 'NONE') {
      clearTimers();
      setVisibleEventId(null);
      return;
    }

    // Preload player portrait immediately so image appears instantaneously when spin finishes
    if (event.photoUrl && typeof Image !== 'undefined') {
      const preload = new Image();
      preload.src = event.photoUrl;
    }

    clearTimers();
    setVisibleEventId(event.id);

    if (event.type === 'REVEAL' && chosenRevealMode === 'TOSS') {
      setTossPhase('TOSSING');
      tossTimerRef.current = setTimeout(() => {
        tossTimerRef.current = null;
        setTossPhase('REVEALED');
        confetti({
          particleCount: 75,
          spread: 70,
          origin: { y: 0.6 },
        });
      }, 2200);

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setVisibleEventId(null);
      }, 5400);
      return;
    }

    if (event.type === 'SOLD' || (event.type === 'REVEAL' && chosenRevealMode === 'CONFETTI')) {
      confetti({
        particleCount: 80,
        spread: 75,
        origin: { y: 0.6 },
      });
    }

    const duration = event.type === 'REVEAL' ? 2100 : 3400;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setVisibleEventId(null);
    }, duration);
  }, [event, revealOverride]);

  if (!event || visibleEventId !== event.id) return null;
  if (!['REVEAL', 'SOLD', 'UNSOLD'].includes(event.type)) return null;

  if (event.type === 'REVEAL' && effectiveRevealMode === 'TOSS') {
    const labelName = String(tournamentName || event.tournamentName || 'LELOM AUCTION').toUpperCase();

    if (tossPhase === 'TOSSING') {
      return (
        <div
          onClick={dismissOverlay}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-4 cursor-pointer keep-white"
        >
          <div className="max-w-md w-full rounded-3xl border border-amber-400/40 bg-gradient-to-b from-[#171d2f] via-[#101522] to-[#080a10] p-8 text-center shadow-2xl relative overflow-hidden">
            <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-56 w-56 rounded-full bg-amber-400/20 blur-3xl" />

            {/* Pure 3D Two-Sided Spinning Coin: Side 1 = Tournament Name, Side 2 = NEXT PLAYER */}
            <div className="coin-stage flex flex-col items-center justify-center py-6">
              <div className="coin-3d animate-coin-toss h-56 w-56 sm:h-60 sm:w-60">
                {/* Side 1: Tournament Name Face */}
                <div
                  className="coin-face flex flex-col items-center justify-center p-5 text-center border-[6px] border-amber-200 shadow-[inset_0_0_24px_rgba(120,53,15,0.6),0_16px_45px_rgba(245,158,11,0.5)]"
                  style={{
                    background:
                      'radial-gradient(circle at 30% 25%, #fef08a 0%, #f59e0b 45%, #b45309 85%, #78350f 100%)',
                  }}
                >
                  <div className="w-full h-full rounded-full border-2 border-dashed border-amber-950/50 flex flex-col items-center justify-center px-4">
                    {tournamentLogo ? (
                      <img
                        src={tournamentLogo}
                        alt={labelName}
                        className="h-12 w-12 rounded-full object-contain bg-slate-950/85 p-1 border border-amber-200 mb-2 shadow shrink-0"
                      />
                    ) : (
                      <Trophy className="h-9 w-9 text-amber-950 mb-1.5 shrink-0" />
                    )}
                    <div className="font-display text-sm sm:text-base font-black uppercase leading-tight text-slate-950 break-words">
                      {labelName}
                    </div>
                  </div>
                </div>

                {/* Side 2: NEXT PLAYER Face */}
                <div
                  className="coin-face coin-face-back flex flex-col items-center justify-center p-5 text-center border-[6px] border-amber-300 shadow-[inset_0_0_24px_rgba(15,23,42,0.85),0_16px_45px_rgba(245,158,11,0.5)]"
                  style={{
                    background:
                      'radial-gradient(circle at 30% 25%, #334155 0%, #1e293b 48%, #0f172a 88%, #020617 100%)',
                  }}
                >
                  <div className="w-full h-full rounded-full border-2 border-dashed border-amber-400/60 flex flex-col items-center justify-center px-3">
                    <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-lg">
                      <Zap className="h-6 w-6 fill-slate-950" />
                    </div>
                    <div className="font-display text-2xl sm:text-3xl font-black uppercase tracking-wider text-white leading-none">
                      NEXT
                    </div>
                    <div className="font-display text-xl sm:text-2xl font-black uppercase tracking-wider text-amber-400 leading-tight">
                      PLAYER
                    </div>
                  </div>
                </div>
              </div>

              <div className="animate-coin-shadow mt-3 h-3 w-36 rounded-full bg-amber-500/40 blur-md" />
            </div>
          </div>
        </div>
      );
    }

    // Coin Toss Landed -> Clean Player Reveal Card (no mode labels like Coin Toss / Confetti)
    return (
      <div
        onClick={dismissOverlay}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 cursor-pointer keep-white"
      >
        <div className="animate-draw-reveal max-w-xl w-full max-h-[92dvh] overflow-y-auto rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-[#1a2234] to-[#0b0d12] p-5 sm:p-6 text-center shadow-[0_0_60px_rgba(245,158,11,0.3)]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
            <div className="inline-flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow">
                <Coins className="w-5 h-5" />
              </div>
              <span className="text-xs font-black uppercase tracking-[0.22em] text-amber-400">
                NEXT PLAYER
              </span>
            </div>
            <div className="rounded-xl bg-rose-600 px-3.5 py-1 text-2xl sm:text-3xl font-black tracking-tight text-white shadow-lg border border-amber-300/60">
              SL #{event.lotNumber}
            </div>
          </div>
          {event.photoUrl && (
            <img
              src={event.photoUrl}
              alt={event.playerName}
              className="mx-auto mt-3 w-full h-[46dvh] max-h-[400px] min-h-[220px] rounded-2xl object-contain bg-slate-950 p-1.5 border-2 border-amber-400/60 shadow-2xl"
            />
          )}
          <div className="mt-3 font-display text-2xl sm:text-3xl font-black uppercase text-white leading-tight">
            {event.playerName}
          </div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-400 mt-1">
            {event.playerCategory}
          </div>
        </div>
      </div>
    );
  }

  if (event.type === 'REVEAL') {
    if (effectiveRevealMode === 'NONE') return null;
    const isConfetti = effectiveRevealMode === 'CONFETTI';
    return (
      <div
        onClick={dismissOverlay}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 cursor-pointer keep-white"
      >
        <div className="animate-draw-reveal max-w-xl w-full max-h-[92dvh] overflow-y-auto rounded-3xl border-2 border-amber-400 bg-gradient-to-b from-[#1a2234] to-[#0b0d12] p-5 sm:p-6 text-center shadow-[0_0_60px_rgba(245,158,11,0.28)]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
            <div className="inline-flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow">
                {isConfetti ? <Sparkles className="w-5 h-5" /> : <Dices className="w-5 h-5" />}
              </div>
              <span className="text-xs font-black uppercase tracking-[0.22em] text-amber-400">
                NEXT PLAYER
              </span>
            </div>
            <div className="rounded-xl bg-rose-600 px-3.5 py-1 text-2xl sm:text-3xl font-black tracking-tight text-white shadow-lg border border-amber-300/60">
              SL #{event.lotNumber}
            </div>
          </div>
          {event.photoUrl && (
            <img
              src={event.photoUrl}
              alt={event.playerName}
              className="mx-auto mt-3 w-full h-[46dvh] max-h-[400px] min-h-[220px] rounded-2xl object-contain bg-slate-950 p-1.5 border-2 border-amber-400/60 shadow-2xl"
            />
          )}
          <div className="mt-3 font-display text-2xl sm:text-3xl font-black uppercase text-white leading-tight">
            {event.playerName}
          </div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-400 mt-1">
            {event.playerCategory}
          </div>
        </div>
      </div>
    );
  }

  const isSold = event.type === 'SOLD';
  if (!isSold) {
    return (
      <div
        onClick={dismissOverlay}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 cursor-pointer keep-white"
      >
        <div className="animate-hammer max-w-md w-full rounded-3xl border-4 border-rose-500 bg-gradient-to-b from-rose-950 to-[#0b0d12] p-6 sm:p-7 text-center shadow-2xl">
          <div className="flex items-center justify-center gap-2.5 mb-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-600 text-white">
              <XCircle className="w-6 h-6" />
            </div>
            <div className="font-display text-4xl sm:text-5xl font-black uppercase tracking-widest text-rose-400">
              UNSOLD
            </div>
          </div>
          {event.photoUrl && (
            <img
              src={event.photoUrl}
              alt={event.playerName}
              className="mx-auto my-3 h-48 w-44 rounded-2xl object-contain bg-slate-950 p-1 border-2 border-rose-400/60 shadow-2xl"
            />
          )}
          <div className="mt-2 font-display text-3xl font-black uppercase text-white">
            #{event.lotNumber} {event.playerName}
          </div>
          <div className="mt-2 text-sm font-semibold text-rose-200">Returned to Unsold Pool</div>
        </div>
      </div>
    );
  }

  const teamColor = event.teamColor || '#10b981';

  return (
    <div
      onClick={dismissOverlay}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 cursor-pointer keep-white"
    >
      <div
        className="animate-hammer relative max-w-md w-full overflow-hidden rounded-[2rem] border-2 border-amber-400/90 bg-gradient-to-b from-[#11241c] via-[#0e1522] to-[#080a10] p-6 sm:p-7 text-center shadow-[0_0_80px_rgba(245,158,11,0.35)]"
        style={{
          backgroundImage: `radial-gradient(circle at 50% 18%, ${teamColor}33 0%, transparent 58%), radial-gradient(circle at 50% 90%, rgba(245,158,11,0.22) 0%, transparent 60%)`,
        }}
      >
        {/* Top Championship Gold Ribbon */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-amber-300">
            <Crown className="h-3.5 w-3.5 text-amber-400" /> OFFICIAL DEAL
          </span>
          <span className="rounded-full bg-rose-600 px-3 py-1 text-xs font-black text-white shadow">
            #{event.lotNumber}
          </span>
        </div>

        {/* SOLD Crest */}
        <div className="flex items-center justify-center gap-3 mb-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-slate-950 shadow-lg ring-2 ring-amber-300/60">
            <Gavel className="w-6 h-6" />
          </div>
          <div className="font-display text-4xl sm:text-5xl font-black uppercase tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 via-amber-300 to-emerald-300">
            SOLD!
          </div>
        </div>

        {/* Player Image */}
        {event.photoUrl && (
          <div className="relative mx-auto my-3 w-48 rounded-2xl p-1 bg-gradient-to-br from-amber-400 via-emerald-400 to-amber-500 shadow-2xl">
            <img
              src={event.photoUrl}
              alt={event.playerName}
              className="h-52 w-full rounded-xl object-contain bg-slate-950 p-1"
            />
          </div>
        )}

        {/* Player Name & Role */}
        <div className="mt-2 font-display text-3xl font-black uppercase tracking-wide text-white leading-tight">
          {event.playerName}
        </div>
        {event.playerCategory && (
          <div className="mt-1 inline-flex items-center gap-1 text-xs font-black uppercase tracking-widest text-amber-400">
            <Zap className="h-3.5 w-3.5 fill-amber-400" /> {event.playerCategory}
          </div>
        )}

        {/* Rich SOLD TO Franchise Acquisition Banner */}
        <div
          className="mt-4 rounded-2xl border-2 bg-black/55 p-4 shadow-inner space-y-3"
          style={{ borderColor: `${teamColor}99` }}
        >
          <div className="flex items-center justify-center gap-3">
            {event.teamLogo ? (
              <img
                src={event.teamLogo}
                alt={event.teamName}
                className="h-12 w-12 rounded-2xl object-cover border-2 shadow-lg shrink-0 bg-slate-950"
                style={{ borderColor: teamColor }}
              />
            ) : (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-black text-white shadow-lg border border-white/25"
                style={{ backgroundColor: teamColor }}
              >
                {event.teamShort || String(event.teamName || 'TM').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="text-left min-w-0">
              <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.22em] text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />{' '}
                {getAssignedRoleMeta(event.assignedRole).eventBanner}
              </div>
              <div className="font-display text-2xl sm:text-3xl font-black uppercase text-white leading-tight truncate">
                {event.teamName}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-gradient-to-r from-amber-500/20 via-amber-400/25 to-emerald-500/20 border border-amber-400/40 py-2 px-4">
            <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-200">
              FINAL WINNING BID
            </div>
            <div className="font-display text-4xl font-black text-amber-300 leading-tight">
              {formatMoney(event.amount, currencySymbol)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
