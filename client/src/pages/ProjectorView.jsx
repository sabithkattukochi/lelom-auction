import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPin, Zap, Maximize2, Minimize2, ArrowLeft, Volume2, VolumeX, Wifi, Shirt, Trophy, Flame, Hand, Lock, LogIn, ListOrdered, Dices, Sparkles, Coins, Shuffle, SkipForward } from 'lucide-react';
import { apiRequest, useTournamentLive, useTournamentVisitorPing, withShareKey } from '../lib/api.js';
import { formatCountdownClock, formatMoney, parseScheduleTimestampMs, resolveScheduleAndVenues } from '../lib/format.js';
import { resetDocumentSeo, updateDocumentSeo } from '../lib/seo.js';
import { playBidBeep, playCoinToss, playDrawTick, playSoldGavel, playUnsoldTone } from '../lib/sound.js';
import { AuthModal } from '../components/AuthModal.jsx';
import { DrawnPlayersList, getDrawnPlayers } from '../components/DrawnPlayersList.jsx';
import { LastSoldCard } from '../components/LastSoldCard.jsx';
import { ProjectorSkeleton } from '../components/PageSkeletons.jsx';
import { SafeImg } from '../components/SafeImg.jsx';
import { StageEffectsOverlay, REVEAL_OVERRIDE_OPTIONS, resolveEffectiveRevealMode } from '../components/StageEffectsOverlay.jsx';
import { ShotClockBadge } from '../components/ShotClockBadge.jsx';
import { SponsorDisplay } from '../components/SponsorDisplay.jsx';
import { HomeButton, ThemeControls } from '../components/ThemeControls.jsx';

export function ProjectorView() {
  const { code } = useParams();
  const { snapshot, setSnapshot, loading, error, connected, refresh } = useTournamentLive(code, { fastSync: true });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [showAuth, setShowAuth] = useState(false);
  const [showDrawnList, setShowDrawnList] = useState(false);
  const [spinBusy, setSpinBusy] = useState(false);
  const [spinError, setSpinError] = useState('');
  const [selectedSet, setSelectedSet] = useState('');
  const [projectorRevealMode, setProjectorRevealMode] = useState(() => {
    try {
      return localStorage.getItem(`lelom_proj_reveal_${code}`) || 'AUTO';
    } catch {
      return 'AUTO';
    }
  });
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
  const mostExpensive = snapshot?.highlights?.mostExpensivePlayer || null;
  const lastSold = snapshot?.highlights?.lastSoldPlayer || null;
  const isOrganizer = Boolean(snapshot?.isOrganizer);
  const auctionSets = Array.isArray(tournament?.auction_sets) ? tournament.auction_sets : [];

  const handleProjectorSpin = useCallback(
    async (explicitMode = null) => {
      if (!isOrganizer || spinBusy || !tournament) return;
      setSpinBusy(true);
      setSpinError('');
      try {
        const effectiveMode =
          explicitMode ||
          (projectorRevealMode !== 'AUTO' && projectorRevealMode !== 'NONE'
            ? projectorRevealMode
            : tournament.avail_mode || 'DRAW');
        const nextSnap = await apiRequest(`/tournaments/${encodeURIComponent(code)}/auction/select-player`, {
          method: 'POST',
          body: JSON.stringify({
            mode: effectiveMode,
            auctionSet: selectedSet || '',
          }),
        });
        setSnapshot(nextSnap);
        if (soundOn) {
          const eff = resolveEffectiveRevealMode(effectiveMode, projectorRevealMode);
          if (eff === 'TOSS') playCoinToss();
          else if (eff === 'DRAW' || eff === 'CONFETTI') playDrawTick();
        }
      } catch (err) {
        setSpinError(err.message || 'Could not draw next player.');
      } finally {
        setSpinBusy(false);
      }
    },
    [isOrganizer, spinBusy, tournament, projectorRevealMode, code, selectedSet, setSnapshot, soundOn]
  );

  useEffect(() => {
    if (!isOrganizer) return undefined;
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        handleProjectorSpin();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOrganizer, handleProjectorSpin]);
  const drawnPlayers = getDrawnPlayers(snapshot?.players || [], activePlayer);

  useEffect(() => {
    const startMs = parseScheduleTimestampMs(tournament?.auction_date_time);
    if (!Number.isFinite(startMs) || activePlayer || startMs <= Date.now()) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [tournament?.auction_date_time, activePlayer]);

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
    if (ageMs < 15000) {
      if (ev.type === 'SOLD') playSoldGavel();
      else if (ev.type === 'UNSOLD') playUnsoldTone();
      else if (ev.type === 'REVEAL') {
        const eff = resolveEffectiveRevealMode(ev.revealMode, projectorRevealMode);
        if (eff === 'TOSS') playCoinToss();
        else if (eff === 'DRAW' || eff === 'CONFETTI') playDrawTick();
      }
    }
    prevEventIdRef.current = ev.id;
  }, [snapshot?.lastEvent, soundOn, projectorRevealMode]);

  function updateProjectorRevealMode(nextMode) {
    setProjectorRevealMode(nextMode);
    try {
      localStorage.setItem(`lelom_proj_reveal_${code}`, nextMode);
    } catch {
      // ignore
    }
  }

  function toggleFullscreen() {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsEl) {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) {
        Promise.resolve(req.call(el))
          .then(() => setIsFullscreen(true))
          .catch(() => {});
      }
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) {
        Promise.resolve(exit.call(document))
          .then(() => setIsFullscreen(false))
          .catch(() => {});
      }
    }
  }

  useEffect(() => {
    if (!tournament?.name) return undefined;
    updateDocumentSeo({
      title: `${tournament.name} — Live Projector | LELOM`,
      description: `Live projector screen for ${tournament.name} (${tournament.sport || 'sports'} player auction).`,
      image: tournament.banner_url || tournament.logo_url || undefined,
    });
    return () => resetDocumentSeo();
  }, [tournament?.name, tournament?.sport, tournament?.banner_url, tournament?.logo_url]);

  if (loading) {
    return <ProjectorSkeleton />;
  }

  if (!tournament) {
    return (
      <div className="min-h-screen bg-[#07090e] text-slate-100 flex flex-col items-center justify-center p-6 text-center">
        <AuthModal open={showAuth} onClose={() => setShowAuth(false)} onSuccess={() => refresh()} />
        <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-[#131722] p-7 space-y-4 shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-400">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-black uppercase text-white">Projector Access Required</h1>
          <p className="text-xs leading-relaxed text-rose-300 font-semibold">
            {error || 'Tournament not found or requires login / share link access.'}
          </p>
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAuth(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              <LogIn className="h-4 w-4" /> Login as Organiser
            </button>
            <Link
              to={withShareKey(`/t/${code}`)}
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 hover:border-amber-400"
            >
              Open Tournament View
            </Link>
            <Link to="/" className="rounded-xl border border-slate-800 px-4 py-2 text-xs font-bold text-slate-400 hover:text-white">
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const glowColor = leadingTeam?.color || '#eab308';
  const scheduleInfo = resolveScheduleAndVenues(tournament);
  const auctionStartMs = parseScheduleTimestampMs(tournament.auction_date_time);
  const countdownText = formatCountdownClock(auctionStartMs, nowMs);

  return (
    <div
      className="min-h-screen bg-[#07090e] text-slate-100 flex flex-col justify-between p-3 sm:p-4 lg:px-5 lg:py-3 overflow-x-hidden overflow-y-auto lg:overflow-hidden relative"
      style={{
        backgroundImage: `radial-gradient(circle at 75% 35%, ${glowColor}22 0%, transparent 52%), radial-gradient(circle at 20% 25%, #eab30818 0%, transparent 45%)`,
      }}
    >
      <StageEffectsOverlay
        event={snapshot.lastEvent}
        currencySymbol={tournament.currency_symbol}
        tournamentName={tournament.name}
        tournamentLogo={tournament.logo_url}
        revealOverride={projectorRevealMode}
      />

      <DrawnPlayersList
        players={snapshot?.players || []}
        activePlayer={activePlayer}
        mode="modal"
        open={showDrawnList}
        onClose={() => setShowDrawnList(false)}
      />

      <header className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-slate-800/80 pb-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <HomeButton />
          <Link to={withShareKey(`/t/${tournament.code}`)} className="rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-slate-400 hover:text-white" title="Back to Tournament">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          {tournament.logo_url ? (
            <img src={tournament.logo_url} alt="Logo" className="h-10 w-10 rounded-xl object-contain bg-slate-950 p-0.5 border border-slate-700 shrink-0" />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400 font-black text-base text-slate-950 uppercase">
              {tournament.sport.slice(0, 2)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="font-display text-lg sm:text-xl lg:text-2xl font-black uppercase tracking-wider text-white truncate">
                {tournament.name}
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-black uppercase text-rose-300 shrink-0">
                <span className="h-2 w-2 rounded-full bg-rose-400 animate-ping" />
                {countdownText ? 'STARTING SOON' : 'LIVE AUCTION'}
              </span>
            </div>
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mt-0.5 truncate">
              {scheduleInfo.auctionVenue || tournament.code} • {counts.sold}/{counts.approved} Sold
              {counts.assigned > 0 ? ` • ${counts.assigned} Captain/Icon Assigned` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <LastSoldCard player={lastSold} currencySymbol={tournament.currency_symbol} variant="pill" />
          {mostExpensive && (
            <div className="hidden xl:flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-xs">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              <span className="font-bold text-amber-300">Top Buy:</span>
              <span className="font-black text-white">{mostExpensive.name}</span>
              <span className="font-black text-emerald-400">{formatMoney(mostExpensive.sold_price, tournament.currency_symbol)}</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowDrawnList((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-bold text-amber-300 hover:border-amber-400 cursor-pointer"
            title="Show Drawn Players (Sl # & Name List)"
          >
            <ListOrdered className="h-4 w-4" />
            <span className="hidden sm:inline">Drawn</span> ({drawnPlayers.length})
          </button>
          <select
            value={projectorRevealMode}
            onChange={(e) => updateProjectorRevealMode(e.target.value)}
            className="rounded-xl border border-amber-400/35 bg-slate-900 px-2.5 py-2 text-[11px] font-bold text-amber-300 hover:border-amber-400 focus:outline-none cursor-pointer"
            title="Projector Spin / Reveal Style (independent from Organiser Console)"
          >
            {REVEAL_OVERRIDE_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key} className="bg-[#0b0d12]">
                Projector: {opt.label}
              </option>
            ))}
          </select>
          {isOrganizer && (
            <div className="flex items-center gap-1.5">
              {auctionSets.length > 0 && (
                <select
                  value={selectedSet}
                  onChange={(e) => setSelectedSet(e.target.value)}
                  className="hidden md:block rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-[11px] font-bold text-slate-200 focus:outline-none cursor-pointer"
                  title="Filter Spin Set"
                >
                  <option value="">All Sets</option>
                  {auctionSets.map((s) => (
                    <option key={s} value={s} className="bg-[#0b0d12]">
                      {s}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={spinBusy}
                onClick={() => handleProjectorSpin()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-2 text-xs font-black uppercase text-slate-950 hover:opacity-95 disabled:opacity-50 cursor-pointer shadow-lg"
                title="Spin & Draw Next Player [Shortcut: N]"
              >
                {projectorRevealMode === 'TOSS' || (projectorRevealMode === 'AUTO' && tournament.avail_mode === 'TOSS') ? (
                  <Coins className="h-4 w-4" />
                ) : projectorRevealMode === 'CONFETTI' || (projectorRevealMode === 'AUTO' && tournament.avail_mode === 'CONFETTI') ? (
                  <Sparkles className="h-4 w-4" />
                ) : projectorRevealMode === 'NONE' ? (
                  <SkipForward className="h-4 w-4" />
                ) : (
                  <Dices className="h-4 w-4" />
                )}
                <span>{spinBusy ? 'Spinning...' : 'Spin Next'}</span>
              </button>
            </div>
          )}
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs font-bold text-slate-300">
            <Wifi className={`h-3.5 w-3.5 ${connected ? 'text-emerald-400' : 'text-amber-400'}`} />
            {connected ? 'LIVE SYNC' : 'OFFLINE'}
          </span>
          <ThemeControls tournamentUiTheme={tournament.ui_theme} />
          <button onClick={() => setSoundOn((s) => !s)} className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-slate-300 hover:text-amber-400 cursor-pointer">
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <button onClick={toggleFullscreen} className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-slate-300 hover:text-white cursor-pointer">
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {error && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-200">
          <span>Temporary sync delay ({error}) — displaying last synced stage, auto-reconnecting...</span>
        </div>
      )}
      {spinError && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200">
          <span>{spinError}</span>
          <button type="button" onClick={() => setSpinError('')} className="underline text-[11px] cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      <main className="my-2 lg:my-3 grid flex-1 min-h-0 items-center gap-4 lg:gap-5 lg:grid-cols-12">
        {activePlayer ? (
          <>
            <div className="lg:col-span-6 flex justify-center h-full">
              <div className="w-full h-[46dvh] sm:h-[56dvh] lg:h-[63dvh] flex flex-col overflow-hidden rounded-[2rem] border-2 border-slate-800 bg-[#0d111a] shadow-2xl">
                {/* Dedicated SL NO header bar strictly above image (never covers photo) */}
                <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-800/90 bg-[#111520] px-4 py-2">
                  <div className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-3.5 py-1 text-2xl sm:text-3xl font-black tracking-tight text-white shadow-lg border border-amber-300/50">
                    SL #{activePlayer.lot_number}
                  </div>
                  <div className="flex items-center gap-2">
                    {activePlayer.auction_set && (
                      <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-black uppercase text-amber-300">
                        {activePlayer.auction_set}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600/20 border border-rose-500/40 px-2.5 py-0.5 text-[11px] font-black uppercase text-rose-300">
                      <span className="h-2 w-2 rounded-full bg-rose-400 animate-ping" />
                      ON STAGE
                    </span>
                  </div>
                </div>

                {/* Pure unobstructed player image frame — full image always visible */}
                <div className="flex-1 min-h-0 flex items-center justify-center bg-[#07090e] p-1.5 sm:p-2">
                  <SafeImg
                    src={activePlayer.photo_url}
                    alt={activePlayer.name}
                    name={activePlayer.name}
                    eager
                    className="h-full w-full object-contain"
                  />
                </div>

                {/* Dedicated player info bar strictly below the image (never overlapping photo) */}
                <div className="shrink-0 border-t border-slate-800/90 bg-[#111520] px-4 py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-xl sm:text-2xl lg:text-3xl font-black uppercase tracking-wide text-white leading-tight break-words">
                      {activePlayer.name}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm font-bold">
                      <span className="inline-flex items-center gap-1.5 uppercase tracking-wider text-amber-400">
                        <Zap className="h-4 w-4 fill-amber-400" />
                        {activePlayer.category}
                      </span>
                      {activePlayer.place && (
                        <span className="inline-flex items-center gap-1 uppercase text-slate-300">
                          <MapPin className="h-3.5 w-3.5 text-amber-400" />
                          {activePlayer.place}
                        </span>
                      )}
                      {(activePlayer.jersey_name || activePlayer.jersey_size) && (
                        <span className="inline-flex items-center gap-1.5 text-slate-300">
                          <Shirt className="h-3.5 w-3.5 text-amber-400" />
                          {activePlayer.jersey_name ? `${activePlayer.jersey_name} • ` : ''}
                          {activePlayer.jersey_size}
                        </span>
                      )}
                      {activePlayer.auction_set && (
                        <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] uppercase text-slate-300">
                          {activePlayer.auction_set}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 rounded-2xl border border-slate-700/80 bg-[#090c14] px-3.5 py-2 text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Base Price</div>
                    <div className="text-xl sm:text-2xl font-black text-slate-100">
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
          <div className="lg:col-span-12 py-10 text-center space-y-4">
            <div className="text-xs font-black uppercase tracking-[0.25em] text-amber-300">
              {tournament.name}
            </div>
            {countdownText ? (
              <>
                <div className="font-display text-4xl sm:text-5xl font-black uppercase tracking-wider text-amber-400">
                  Auction Starts {scheduleInfo.auctionDateText}
                </div>
                <div className="inline-flex items-center gap-3 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-6 py-3 font-mono text-2xl sm:text-3xl font-black text-white shadow-lg">
                  Starts in {countdownText}
                </div>
                <p className="text-sm sm:text-base text-slate-400">
                  {scheduleInfo.auctionVenue ? `Venue: ${scheduleInfo.auctionVenue} • ` : ''}
                  Waiting for the organising panel to bring the next player to the stage...
                </p>
              </>
            ) : (
              <>
                <div className="font-display text-4xl sm:text-5xl font-black uppercase tracking-wider text-amber-400">
                  Draw the Next Player
                </div>
                <p className="mt-2 text-lg text-slate-400">
                  Spin &amp; draw the next player to bring them to the stage...
                </p>
                {isOrganizer && (
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={spinBusy}
                      onClick={() => handleProjectorSpin()}
                      className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 px-6 py-3 text-sm font-black uppercase text-slate-950 hover:opacity-95 disabled:opacity-50 cursor-pointer shadow-xl"
                    >
                      <Dices className="h-5 w-5" />
                      {spinBusy ? 'Spinning...' : 'Spin & Draw Next Player'}
                    </button>
                    <button
                      type="button"
                      disabled={spinBusy}
                      onClick={() => handleProjectorSpin('TOSS')}
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-400/40 bg-amber-400/15 px-4 py-3 text-xs font-black uppercase text-amber-300 hover:bg-amber-400/25 disabled:opacity-50 cursor-pointer"
                    >
                      <Coins className="h-4 w-4" /> Coin Toss
                    </button>
                    <button
                      type="button"
                      disabled={spinBusy}
                      onClick={() => handleProjectorSpin('CONFETTI')}
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-xs font-black uppercase text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4" /> Confetti
                    </button>
                    <button
                      type="button"
                      disabled={spinBusy}
                      onClick={() => handleProjectorSpin('RANDOM')}
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-sky-400/40 bg-sky-500/15 px-4 py-3 text-xs font-black uppercase text-sky-300 hover:bg-sky-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      <Shuffle className="h-4 w-4" /> Random
                    </button>
                  </div>
                )}
              </>
            )}

            {lastSold && (
              <div className="max-w-xl mx-auto text-left pt-2">
                <LastSoldCard
                  player={lastSold}
                  currencySymbol={tournament.currency_symbol}
                  variant="banner"
                />
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-800/80 pt-2.5 space-y-2 shrink-0">
        <SponsorDisplay tournament={tournament} placement="PROJECTOR" variant="strip" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {teams.map((tm) => {
            const isLeading = tournament.leading_team_id === tm.id;
            return (
              <div key={tm.id} className={`rounded-2xl border p-2.5 transition ${isLeading ? 'border-emerald-400 bg-emerald-500/15 shadow-lg' : 'border-slate-800 bg-[#111520]/85'}`}>
                <div className="flex items-start justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {tm.logo_url ? (
                      <img src={tm.logo_url} alt={tm.name} className="h-5 w-5 rounded object-cover shrink-0" />
                    ) : (
                      <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: tm.color }} />
                    )}
                    <span className="text-[11px] leading-tight line-clamp-2 font-black uppercase text-white break-words">
                      {tm.name}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400 shrink-0">{tm.playersCount}/{tm.maxSquad}</span>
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
