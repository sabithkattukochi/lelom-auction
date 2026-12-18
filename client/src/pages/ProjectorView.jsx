import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPin, Zap, Maximize2, Minimize2, ArrowLeft, Volume2, VolumeX, Wifi, Shirt, Trophy, Flame, Hand } from 'lucide-react';
import { useTournamentLive, withShareKey } from '../lib/api.js';
import { formatMoney } from '../lib/format.js';
import { playBidBeep, playDrawTick, playSoldGavel, playUnsoldTone } from '../lib/sound.js';
import { StageEffectsOverlay } from '../components/StageEffectsOverlay.jsx';
import { ShotClockBadge } from '../components/ShotClockBadge.jsx';
import { SponsorDisplay } from '../components/SponsorDisplay.jsx';

export function ProjectorView() {
  const { code } = useParams();
  const { snapshot, loading, error, connected } = useTournamentLive(code);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundOn, setSoundOn] = useState(true);

  const prevBidRef = useRef(0);
  const prevEventIdRef = useRef(null);

  const tournament = snapshot?.tournament;
  const activePlayer = snapshot?.activePlayer;
  const leadingTeam = snapshot?.leadingTeam;
  const teams = snapshot?.teams || [];
  const activeBids = snapshot?.activeBids || [];
  const paddleRequests = tournament?.paddle_requests || [];
  const counts = snapshot?.counts || { approved: 0, sold: 0 };
  const mostExpensive = snapshot?.highlights?.mostExpensivePlayer || null;

  useEffect(() => {
    if (!soundOn || !tournament) return;
    if (tournament.current_bid > prevBidRef.current && tournament.current_bid > 0) {
      playBidBeep();
    }
    prevBidRef.current = tournament.current_bid;
  }, [tournament?.current_bid, soundOn, tournament]);

  useEffect(() => {
    const ev = snapshot?.lastEvent;
    if (!soundOn || !ev?.id || ev.id === prevEventIdRef.current) return;
    const ageMs = Date.now() - new Date(ev.timestamp).getTime();
    if (ageMs < 8000) {
      if (ev.type === 'SOLD') playSoldGavel();
      else if (ev.type === 'UNSOLD') playUnsoldTone();
      else if (ev.type === 'REVEAL') playDrawTick();
    }
    prevEventIdRef.current = ev.id;
  }, [snapshot?.lastEvent, soundOn]);

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }

  if (loading) {
    return <div className="min-h-screen bg-[#07090e] flex items-center justify-center text-slate-400">Connecting Projector...</div>;
  }

  if (error || !tournament) {
    return <div className="min-h-screen bg-[#07090e] flex items-center justify-center text-rose-400">{error || 'Tournament not found'}</div>;
  }

  const glowColor = leadingTeam?.color || '#eab308';

  return (
    <div
      className="min-h-screen bg-[#07090e] text-slate-100 flex flex-col justify-between p-4 lg:p-6 overflow-hidden relative"
      style={{
        backgroundImage: `radial-gradient(circle at 75% 35%, ${glowColor}22 0%, transparent 52%), radial-gradient(circle at 20% 25%, #eab30818 0%, transparent 45%)`,
      }}
    >
      <StageEffectsOverlay event={snapshot.lastEvent} currencySymbol={tournament.currency_symbol} />

      <header className="flex items-center justify-between gap-4 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link to={withShareKey(`/t/${tournament.code}`)} className="rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-slate-400 hover:text-white">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          {tournament.logo_url ? (
            <img src={tournament.logo_url} alt="Logo" className="h-11 w-11 rounded-2xl object-contain bg-slate-950 p-0.5 border border-slate-700 shrink-0" />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-400 font-black text-base text-slate-950 uppercase">
              {tournament.sport.slice(0, 2)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="font-display text-2xl lg:text-3xl font-black uppercase tracking-wider text-white truncate">
                {tournament.name}
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-500/40 px-3 py-0.5 text-xs font-black uppercase text-rose-300 shrink-0">
                <span className="h-2 w-2 rounded-full bg-rose-400 animate-ping" />
                LIVE AUCTION
              </span>
            </div>
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-widest mt-0.5">
              {tournament.venue || tournament.code} • {counts.sold}/{counts.approved} Players Sold
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mostExpensive && (
            <div className="hidden xl:flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-xs">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              <span className="font-bold text-amber-300">Top Buy:</span>
              <span className="font-black text-white">{mostExpensive.name}</span>
              <span className="font-black text-emerald-400">{formatMoney(mostExpensive.sold_price, tournament.currency_symbol)}</span>
            </div>
          )}
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs font-bold text-slate-300">
            <Wifi className={`h-3.5 w-3.5 ${connected ? 'text-emerald-400' : 'text-amber-400'}`} />
            {connected ? 'LIVE SYNC' : 'OFFLINE'}
          </span>
          <button onClick={() => setSoundOn((s) => !s)} className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-slate-300 hover:text-amber-400 cursor-pointer">
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <button onClick={toggleFullscreen} className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-slate-300 hover:text-white cursor-pointer">
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="my-4 grid flex-1 items-center gap-6 lg:grid-cols-12">
        {activePlayer ? (
          <>
            <div className="lg:col-span-6 flex justify-center h-full">
              <div className="relative w-full h-[56vh] lg:h-[64vh] overflow-hidden rounded-[2rem] border-2 border-slate-800 bg-[#121622] shadow-2xl">
                <img src={activePlayer.photo_url} alt={activePlayer.name} className="h-full w-full object-cover object-top" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07090e] via-[#07090e]/20 to-transparent" />

                <div
                  className="absolute top-0 right-0 flex h-24 w-24 items-start justify-end bg-rose-600 p-3.5 shadow-xl"
                  style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }}
                >
                  <span className="text-2xl font-black text-white">#{activePlayer.lot_number}</span>
                </div>

                <div className="absolute bottom-0 inset-x-0 p-6 flex flex-wrap items-end justify-between gap-4">
                  <div>
                    {activePlayer.place && (
                      <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-black/80 border border-white/10 backdrop-blur px-4 py-1 text-sm font-bold uppercase text-white">
                        <MapPin className="h-4 w-4 text-amber-400" />
                        {activePlayer.place}
                      </div>
                    )}
                    <div className="font-display text-4xl lg:text-5xl font-black uppercase tracking-wide text-white leading-none">
                      {activePlayer.name}
                    </div>
                    <div className="mt-2 inline-flex items-center gap-2 text-lg font-black uppercase tracking-widest text-amber-400">
                      <Zap className="h-5 w-5 fill-amber-400" />
                      {activePlayer.category}
                    </div>
                    {(activePlayer.jersey_name || activePlayer.jersey_size) && (
                      <div className="mt-1.5 text-sm text-slate-300 flex items-center gap-2">
                        <Shirt className="h-4 w-4 text-amber-400" />
                        {activePlayer.jersey_name ? `${activePlayer.jersey_name} • ` : ''}
                        {activePlayer.jersey_size}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-black/75 backdrop-blur px-4 py-2.5 text-right">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Base Price</div>
                    <div className="text-2xl font-black text-slate-100">
                      {formatMoney(activePlayer.base_price, tournament.currency_symbol)}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-5">
              {tournament.shot_clock_seconds > 0 && (
                <ShotClockBadge
                  deadlineAt={tournament.bid_deadline_at}
                  totalSeconds={tournament.shot_clock_seconds}
                  soundOn={soundOn}
                />
              )}

              <div
                className="rounded-[2rem] border-2 bg-[#111520]/90 p-7 lg:p-9 shadow-2xl transition-colors"
                style={{ borderColor: leadingTeam ? `${leadingTeam.color}88` : '#334155' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-extrabold uppercase tracking-[0.25em] text-slate-400">
                    {leadingTeam ? 'CURRENT HIGHEST BID' : 'OPENING BASE BID'}
                  </div>
                  {activeBids.length >= 4 && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-500/40 px-3 py-1 text-xs font-black uppercase text-rose-300 animate-pulse">
                      <Flame className="h-3.5 w-3.5" /> Bidding War ({activeBids.length})
                    </span>
                  )}
                </div>

                <div key={tournament.current_bid} className="animate-bid-pop mt-2 font-display text-6xl sm:text-7xl lg:text-8xl font-black tracking-tight text-amber-400">
                  {formatMoney(leadingTeam ? tournament.current_bid : activePlayer.base_price, tournament.currency_symbol)}
                </div>

                <div className="mt-6 pt-6 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-widest text-slate-400">Leading Franchise</div>
                    {leadingTeam ? (
                      <div className="mt-2 flex items-center gap-3">
                        {leadingTeam.logo_url ? (
                          <img src={leadingTeam.logo_url} alt={leadingTeam.name} className="h-12 w-12 rounded-2xl object-cover border border-slate-700" />
                        ) : (
                          <div className="flex h-12 w-12 items-center justify-center rounded-2xl font-black text-lg text-white shadow-lg" style={{ backgroundColor: leadingTeam.color }}>
                            {leadingTeam.short_name}
                          </div>
                        )}
                        <div>
                          <div className="font-display text-3xl lg:text-4xl font-black uppercase text-white">{leadingTeam.name}</div>
                          <div className="text-xs font-semibold text-emerald-400">
                            Purse Left: {formatMoney(leadingTeam.remainingPurse, tournament.currency_symbol)}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 font-display text-2xl font-bold uppercase text-slate-500">Waiting for Opening Bid...</div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-800 bg-black/40 px-5 py-3 text-right">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Next Bid Step</div>
                    <div className="text-2xl font-black text-white">
                      +{formatMoney(tournament.nextIncrement || tournament.bid_increment, tournament.currency_symbol)}
                    </div>
                  </div>
                </div>
              </div>

              {paddleRequests.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-400/50 bg-amber-400/15 px-4 py-2.5 text-xs font-black uppercase text-amber-300 animate-pulse">
                  <Hand className="h-4 w-4" />
                  <span>Paddle Up:</span>
                  {paddleRequests.map((pr) => (
                    <span key={pr.teamId} className="rounded-full bg-amber-400 px-2.5 py-0.5 text-slate-950">
                      {pr.teamName}
                    </span>
                  ))}
                </div>
              )}

              {activeBids.length > 0 && (
                <div className="grid grid-cols-3 gap-3">
                  {activeBids.slice(0, 3).map((b, i) => (
                    <div key={b.id} className={`rounded-2xl border p-3.5 ${i === 0 ? 'border-amber-400/50 bg-amber-400/10' : 'border-slate-800 bg-[#111520]/70 opacity-75'}`}>
                      <div className="flex items-center gap-2 text-xs font-bold text-white truncate">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: b.team_color }} />
                        <span className="truncate">{b.team_name}</span>
                      </div>
                      <div className="mt-1 font-display text-xl font-black text-amber-400">
                        {formatMoney(b.amount, tournament.currency_symbol)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="lg:col-span-12 py-20 text-center">
            <div className="font-display text-5xl font-black uppercase tracking-wider text-amber-400">Auction Stage Ready</div>
            <p className="mt-3 text-lg text-slate-400">Waiting for the organising panel to avail the next player...</p>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-800/80 pt-3 space-y-2.5">
        <SponsorDisplay tournament={tournament} placement="PROJECTOR" variant="strip" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {teams.map((tm) => {
            const isLeading = tournament.leading_team_id === tm.id;
            return (
              <div key={tm.id} className={`rounded-2xl border p-3 transition ${isLeading ? 'border-emerald-400 bg-emerald-500/15 shadow-lg' : 'border-slate-800 bg-[#111520]/85'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {tm.logo_url ? (
                      <img src={tm.logo_url} alt={tm.name} className="h-5 w-5 rounded object-cover shrink-0" />
                    ) : (
                      <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: tm.color }} />
                    )}
                    <span className="truncate text-xs font-black uppercase text-white">{tm.name}</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-400 shrink-0">{tm.playersCount}/{tm.maxSquad}</span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-sm font-black text-emerald-400">{formatMoney(tm.remainingPurse, tournament.currency_symbol)}</span>
                  <span className="text-[10px] text-slate-400">Max {formatMoney(tm.maxAllowedBid, tournament.currency_symbol)}</span>
                </div>
                {tm.roleBreakdown && Object.keys(tm.roleBreakdown).length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {Object.entries(tm.roleBreakdown).slice(0, 4).map(([role, cnt]) => (
                      <span key={role} className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-300">
                        {role.slice(0, 3)}:{cnt}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </footer>
    </div>
  );
}
