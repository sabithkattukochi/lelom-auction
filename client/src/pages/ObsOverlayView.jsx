import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Crown, Flame, Hand, MapPin, Shirt, Trophy, Zap } from 'lucide-react';
import { useTournamentLive, useTournamentVisitorPing } from '../lib/api.js';
import { formatCountdownClock, formatMoney, parseScheduleTimestampMs, resolveScheduleAndVenues } from '../lib/format.js';
import { playBidBeep, playCoinToss, playDrawTick, playSoldGavel, playUnsoldTone } from '../lib/sound.js';
import { SafeImg } from '../components/SafeImg.jsx';
import { ShotClockBadge } from '../components/ShotClockBadge.jsx';
import { StageEffectsOverlay, resolveEffectiveRevealMode } from '../components/StageEffectsOverlay.jsx';

const BG_STYLES = {
  transparent: 'bg-transparent',
  green: 'bg-[#00b140]',
  blue: 'bg-[#0047bb]',
  dark: 'bg-[#07090e]',
};

/**
 * Clean 1920x1080 Broadcast Overlay page for OBS Studio / YouTube Live.
 * Supports:
 *  - ?bg=transparent | green | blue | dark
 *  - ?layout=lower | corner | full
 *  - ?ticker=1 | 0
 *  - ?sound=0 | 1
 *  - ?reveal=AUTO | TOSS | DRAW | CONFETTI | NONE
 */
export function ObsOverlayView() {
  const { code } = useParams();
  const [searchParams] = useSearchParams();
  const { snapshot, loading } = useTournamentLive(code, { fastSync: true });

  const bgMode = String(searchParams.get('bg') || 'transparent').toLowerCase();
  const layoutMode = String(searchParams.get('layout') || 'lower').toLowerCase();
  const showTicker = searchParams.get('ticker') !== '0';
  const soundEnabled = searchParams.get('sound') === '1';
  const revealOverride = String(searchParams.get('reveal') || 'AUTO').toUpperCase();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const prevBidRef = useRef(0);
  const prevEventIdRef = useRef(null);

  const tournament = snapshot?.tournament;
  useTournamentVisitorPing(code, Boolean(tournament));
  const activePlayer = snapshot?.activePlayer;
  const leadingTeam = snapshot?.leadingTeam;
  const teams = snapshot?.teams || [];
  const activeBids = snapshot?.activeBids || [];
  const paddleRequests = tournament?.paddle_requests || [];
  const counts = snapshot?.counts || { approved: 0, sold: 0, assigned: 0 };
  const lastSold = snapshot?.highlights?.lastSoldPlayer || null;
  const mostExpensive = snapshot?.highlights?.mostExpensivePlayer || null;

  useEffect(() => {
    const html = document.documentElement;
    const prevMode = html.getAttribute('data-mode');
    html.setAttribute('data-mode', 'dark');
    if (bgMode === 'transparent') {
      html.classList.add('obs-transparent');
    } else {
      html.classList.remove('obs-transparent');
    }
    return () => {
      html.classList.remove('obs-transparent');
      if (prevMode) html.setAttribute('data-mode', prevMode);
    };
  }, [bgMode]);

  useEffect(() => {
    const startMs = parseScheduleTimestampMs(tournament?.auction_date_time);
    if (!Number.isFinite(startMs) || activePlayer || startMs <= Date.now()) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [tournament?.auction_date_time, activePlayer]);

  useEffect(() => {
    if (!soundEnabled || !tournament) return;
    if (tournament.current_bid > prevBidRef.current && tournament.current_bid > 0) {
      playBidBeep();
    }
    prevBidRef.current = tournament.current_bid;
  }, [tournament?.current_bid, soundEnabled, tournament]);

  useEffect(() => {
    const ev = snapshot?.lastEvent;
    if (!soundEnabled || !ev?.id || ev.id === prevEventIdRef.current) return;
    const ageMs = Date.now() - new Date(ev.timestamp).getTime();
    if (ageMs < 15000) {
      if (ev.type === 'SOLD') playSoldGavel();
      else if (ev.type === 'UNSOLD') playUnsoldTone();
      else if (ev.type === 'REVEAL') {
        const eff = resolveEffectiveRevealMode(ev.revealMode, revealOverride);
        if (eff === 'TOSS') playCoinToss();
        else if (eff === 'DRAW' || eff === 'CONFETTI') playDrawTick();
      }
    }
    prevEventIdRef.current = ev.id;
  }, [snapshot?.lastEvent, soundEnabled, revealOverride]);

  const scheduleInfo = useMemo(() => resolveScheduleAndVenues(tournament || {}), [tournament]);
  const auctionStartMs = parseScheduleTimestampMs(tournament?.auction_date_time);
  const countdownText = formatCountdownClock(auctionStartMs, nowMs);

  if (loading || !tournament) {
    return <div className={`min-h-screen ${BG_STYLES[bgMode] || 'bg-transparent'}`} />;
  }

  const currency = tournament.currency_symbol || '₹';
  const accentColor = leadingTeam?.color || '#f59e0b';
  const currentAmount = leadingTeam ? tournament.current_bid : activePlayer?.base_price || tournament.base_bid;

  return (
    <div
      className={`min-h-screen w-full flex flex-col justify-between p-4 sm:p-6 overflow-hidden select-none keep-white ${
        BG_STYLES[bgMode] || 'bg-transparent'
      }`}
    >
      <StageEffectsOverlay
        event={snapshot.lastEvent}
        currencySymbol={currency}
        tournamentName={tournament.name}
        tournamentLogo={tournament.logo_url}
        revealOverride={revealOverride}
      />

      {/* TOP BROADCAST BUG */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="inline-flex items-center gap-3 rounded-2xl border border-amber-400/50 bg-[#0b0d12]/90 px-4 py-2.5 shadow-2xl">
          {tournament.logo_url ? (
            <img
              src={tournament.logo_url}
              alt={tournament.name}
              className="h-10 w-10 rounded-xl object-contain bg-slate-950 p-0.5 border border-slate-700 shrink-0"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400 font-black text-slate-950 uppercase">
              {String(tournament.sport || 'LE').slice(0, 2)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-black uppercase tracking-wider text-white truncate max-w-[360px]">
                {tournament.name}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-black uppercase text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                {countdownText ? 'SOON' : 'LIVE'}
              </span>
            </div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              {counts.sold}/{counts.approved} Sold
              {counts.assigned > 0 ? ` • ${counts.assigned} Capt/Icon` : ''}
              {scheduleInfo.auctionVenue ? ` • ${scheduleInfo.auctionVenue}` : ''}
            </div>
          </div>
        </div>

        {/* Top-Right Compact Last Sold + Top Buy Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {lastSold && (
            <div className="inline-flex items-center gap-2 rounded-2xl border border-emerald-500/50 bg-[#0b0d12]/90 px-3.5 py-2 text-xs shadow-2xl">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">Last Sold:</span>
              <span className="font-black text-white">
                #{lastSold.lot_number} {lastSold.name}
              </span>
              {lastSold.sold_team_short && (
                <span className="font-bold text-amber-300">→ {lastSold.sold_team_short}</span>
              )}
              <span className="font-black text-emerald-400">{formatMoney(lastSold.sold_price, currency)}</span>
            </div>
          )}
          {mostExpensive && (
            <div className="hidden lg:inline-flex items-center gap-2 rounded-2xl border border-amber-400/50 bg-[#0b0d12]/90 px-3.5 py-2 text-xs shadow-2xl">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              <span className="text-[10px] font-black uppercase text-amber-300">Top:</span>
              <span className="font-black text-white">{mostExpensive.name}</span>
              <span className="font-black text-emerald-400">{formatMoney(mostExpensive.sold_price, currency)}</span>
            </div>
          )}
        </div>
      </div>

      {/* MIDDLE / CORNER OVERLAY AREA */}
      <div className={`flex-1 flex ${layoutMode === 'corner' ? 'items-center justify-end' : 'items-end justify-center'} py-3`}>
        {layoutMode === 'corner' ? (
          activePlayer ? (
            <div
              className="w-full max-w-sm rounded-3xl border-2 bg-[#0b0d12]/95 p-4 space-y-3 shadow-2xl"
              style={{ borderColor: accentColor }}
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <span className="rounded-xl bg-rose-600 px-3 py-0.5 text-xl font-black text-white">
                  SL #{activePlayer.lot_number}
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                  {activePlayer.auction_set || 'ON STAGE'}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <div className="h-28 w-24 shrink-0 overflow-hidden rounded-2xl bg-slate-950 p-1 border border-slate-800">
                  <SafeImg src={activePlayer.photo_url} alt={activePlayer.name} name={activePlayer.name} eager className="h-full w-full object-contain" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-2xl font-black uppercase text-white leading-tight break-words">
                    {activePlayer.name}
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-xs font-extrabold uppercase text-amber-400">
                    <Zap className="h-3.5 w-3.5 fill-amber-400" /> {activePlayer.category}
                  </div>
                  {activePlayer.place && (
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] font-bold text-slate-300">
                      <MapPin className="h-3 w-3 text-amber-400" /> {activePlayer.place}
                    </div>
                  )}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-400/40 bg-[#131722] p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    {leadingTeam ? 'Current Bid' : 'Base Price'}
                  </div>
                  <div className="font-display text-3xl font-black text-amber-400">
                    {formatMoney(currentAmount, currency)}
                  </div>
                </div>
                <div className="text-right min-w-0">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Leading Team</div>
                  <div className="text-sm font-black text-emerald-400 truncate">
                    {leadingTeam ? leadingTeam.name : 'Awaiting Bid'}
                  </div>
                </div>
              </div>
              {tournament.shot_clock_seconds > 0 && (
                <ShotClockBadge deadlineAt={tournament.bid_deadline_at} totalSeconds={tournament.shot_clock_seconds} compact />
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-amber-400/40 bg-[#0b0d12]/90 px-4 py-3 text-right shadow-2xl">
              <div className="text-xs font-black uppercase tracking-wider text-amber-400">
                {countdownText ? `Starts in ${countdownText}` : 'Draw the Next Player'}
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">
                {scheduleInfo.auctionVenue || tournament.name}
              </div>
            </div>
          )
        ) : activePlayer ? (
          /* BROADCAST LOWER-THIRD / FULL STAGE CARD */
          <div className="w-full max-w-6xl space-y-2">
            {paddleRequests.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-400/60 bg-[#0b0d12]/90 px-4 py-1.5 text-xs font-black uppercase text-amber-300 w-fit">
                <Hand className="h-3.5 w-3.5" />
                <span>Paddle Up:</span>
                {paddleRequests.map((pr) => (
                  <span key={pr.teamId} className="rounded-full bg-amber-400 px-2.5 py-0.5 text-slate-950">
                    {pr.teamName}
                  </span>
                ))}
              </div>
            )}

            <div
              className="rounded-3xl border-2 bg-[#0b0d12]/95 p-3.5 sm:p-4 shadow-[0_20px_60px_rgba(0,0,0,0.75)] flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4"
              style={{ borderColor: accentColor }}
            >
              {/* Left: SL# + Portrait + Player Details */}
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="flex flex-col items-center gap-1.5 shrink-0">
                  <span className="rounded-xl bg-rose-600 px-3 py-0.5 text-lg sm:text-xl font-black text-white shadow border border-amber-300/50">
                    SL #{activePlayer.lot_number}
                  </span>
                  <div className="h-24 w-24 sm:h-28 sm:w-28 overflow-hidden rounded-2xl bg-[#07090e] border border-slate-700 p-1">
                    <SafeImg src={activePlayer.photo_url} alt={activePlayer.name} name={activePlayer.name} eager className="h-full w-full object-contain" />
                  </div>
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-black uppercase text-amber-300">
                      <Zap className="h-3 w-3 fill-amber-400" /> {activePlayer.category}
                    </span>
                    {activePlayer.auction_set && (
                      <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-black uppercase text-slate-200">
                        {activePlayer.auction_set}
                      </span>
                    )}
                    {activePlayer.place && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-300 uppercase">
                        <MapPin className="h-3 w-3 text-amber-400" /> {activePlayer.place}
                      </span>
                    )}
                  </div>
                  <div className="font-display text-3xl sm:text-4xl font-black uppercase tracking-wide text-white leading-none break-words">
                    {activePlayer.name}
                  </div>
                  {(activePlayer.jersey_name || activePlayer.jersey_size) && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                      <Shirt className="h-3.5 w-3.5 text-amber-400" />
                      {activePlayer.jersey_name ? `${activePlayer.jersey_name} • ` : ''}
                      {activePlayer.jersey_size}
                      {activePlayer.jersey_number ? ` #${activePlayer.jersey_number}` : ''}
                    </div>
                  )}
                  {tournament.shot_clock_seconds > 0 && (
                    <div className="pt-1 max-w-xs">
                      <ShotClockBadge deadlineAt={tournament.bid_deadline_at} totalSeconds={tournament.shot_clock_seconds} compact />
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Live Bid Amount + Leading Team + Next Step */}
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-4 rounded-2xl border border-slate-800 bg-[#131722] px-4 py-3 shrink-0">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                    {leadingTeam ? 'Current Live Bid' : 'Opening Base Bid'}
                  </div>
                  <div className="font-display text-4xl sm:text-5xl font-black text-amber-400 leading-none mt-0.5">
                    {formatMoney(currentAmount, currency)}
                  </div>
                  <div className="text-[11px] font-bold text-slate-400 mt-1">
                    Next Step +{formatMoney(tournament.nextIncrement || tournament.bid_increment, currency)}
                  </div>
                </div>

                <div className="border-l border-slate-700/80 pl-4 min-w-[160px] max-w-[240px]">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    {leadingTeam ? 'Leading Team' : 'Status'}
                  </div>
                  {leadingTeam ? (
                    <div className="mt-1 flex items-center gap-2">
                      {leadingTeam.logo_url ? (
                        <img src={leadingTeam.logo_url} alt={leadingTeam.name} className="h-9 w-9 rounded-xl object-cover border border-slate-700 shrink-0" />
                      ) : (
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-black text-white"
                          style={{ backgroundColor: leadingTeam.color }}
                        >
                          {leadingTeam.short_name}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="font-display text-xl font-black uppercase text-white truncate">
                          {leadingTeam.name}
                        </div>
                        <div className="text-[11px] font-bold text-emerald-400">
                          Left {formatMoney(leadingTeam.remainingPurse, currency)}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 font-display text-lg font-bold uppercase text-slate-300">
                      Awaiting Bid...
                    </div>
                  )}
                  {activeBids.length >= 4 && (
                    <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-black uppercase text-rose-400">
                      <Flame className="h-3 w-3" /> Bidding War!
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* IDLE BROADCAST BANNER */
          <div className="w-full max-w-4xl rounded-3xl border border-amber-400/50 bg-[#0b0d12]/90 px-6 py-4 text-center shadow-2xl">
            <div className="font-display text-2xl sm:text-3xl font-black uppercase tracking-wider text-amber-400">
              {countdownText ? `Auction Starts in ${countdownText}` : 'Draw the Next Player'}
            </div>
            {lastSold && (
              <div className="mt-1 text-xs sm:text-sm font-bold text-slate-200 flex flex-wrap items-center justify-center gap-2">
                <Crown className="h-4 w-4 text-emerald-400" />
                <span>
                  Last Sold: <strong>#{lastSold.lot_number} {lastSold.name}</strong> →{' '}
                  <strong className="text-amber-300">{lastSold.sold_team_name}</strong> ({formatMoney(lastSold.sold_price, currency)})
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM TEAMS PURSE TICKER */}
      {showTicker && teams.length > 0 && (
        <div className="rounded-2xl border border-slate-800/90 bg-[#0b0d12]/90 px-3 py-2 shadow-xl">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {teams.map((tm) => {
              const isLeading = tournament.leading_team_id === tm.id;
              return (
                <div
                  key={tm.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] ${
                    isLeading ? 'border-emerald-400 bg-emerald-500/20' : 'border-slate-800 bg-[#131722]/90'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {tm.logo_url ? (
                      <img src={tm.logo_url} alt={tm.name} className="h-4 w-4 rounded object-cover shrink-0" />
                    ) : (
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: tm.color }} />
                    )}
                    <span className="font-extrabold text-white truncate">{tm.short_name || tm.name}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-black text-emerald-400">{formatMoney(tm.remainingPurse, currency)}</span>
                    <span className="text-slate-400 ml-1">({tm.playersCount}/{tm.maxSquad})</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
