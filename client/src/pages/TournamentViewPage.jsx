import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Zap,
  Users,
  IdCard,
  Info,
  Search,
  ArrowUpDown,
  LayoutGrid,
  List,
  Wallet,
  Calendar,
  MapPin,
  TrendingUp,
  HandCoins,
  UserPlus,
  ChevronRight,
  X,
  ArrowLeft,
  Monitor,
  Gavel,
  Shield,
  Shirt,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  ImageDown,
  Flame,
  Trophy,
  Share2,
  Lock,
  LogIn,
  MessageCircle,
  Volume2,
  VolumeX,
  RotateCcw,
  ListOrdered,
} from 'lucide-react';
import { useTournamentLive, useTournamentVisitorPing, withShareKey } from '../lib/api.js';
import {
  buildTournamentPath,
  formatCountdownClock,
  formatMoney,
  formatNumber,
  formatScheduleDisplay,
  getAssignedRoleMeta,
  isGenuinePaidSale,
  isPreAssignedSlot,
  parseScheduleTimestampMs,
  resolveScheduleAndVenues,
} from '../lib/format.js';
import { resetDocumentSeo, updateDocumentSeo } from '../lib/seo.js';
import { playBidBeep, playCoinToss, playDrawTick, playSoldGavel, playUnsoldTone } from '../lib/sound.js';
import { useDebouncedValue } from '../lib/useDebouncedValue.js';
import { AuthModal } from '../components/AuthModal.jsx';
import { ErrorBoundary } from '../components/ErrorBoundary.jsx';
import { TournamentViewSkeleton } from '../components/PageSkeletons.jsx';
import { PlayerCardsPdfModal } from '../components/PlayerCardsPdfModal.jsx';
import {
  downloadFilteredPlayersImage,
  downloadFilteredPlayersPdf,
  downloadPlayerCardImage,
  downloadTeamCsv,
  downloadTeamExcel,
  downloadTeamImage,
  downloadTeamPdf,
  downloadTournamentSummaryPoster,
  sharePlayerCardOnWhatsApp,
} from '../lib/exportSquad.js';
import { PlayerCard } from '../components/PlayerCard.jsx';
import { DrawnPlayersList, getDrawnPlayers } from '../components/DrawnPlayersList.jsx';
import { LastSoldCard } from '../components/LastSoldCard.jsx';
import { SafeImg } from '../components/SafeImg.jsx';
import { StageEffectsOverlay, resolveEffectiveRevealMode } from '../components/StageEffectsOverlay.jsx';
import { ShotClockBadge } from '../components/ShotClockBadge.jsx';
import { ShareTournamentModal } from '../components/ShareTournamentModal.jsx';
import { SponsorDisplay } from '../components/SponsorDisplay.jsx';
import { GroupDrawPanel } from '../components/GroupDrawPanel.jsx';
import { AppFooter } from '../components/AppFooter.jsx';
import { HomeButton, ThemeControls } from '../components/ThemeControls.jsx';
import { TeamStandingsTable } from '../components/TeamStandingsTable.jsx';
import { TeamsFilterExportBar, useFilteredTeams } from '../components/TeamsFilterExportBar.jsx';

export function TournamentViewPage() {
  const { code } = useParams();
  const { snapshot, loading, error, connected, refresh } = useTournamentLive(code);

  const [tab, setTab] = useState('LIVE'); // LIVE | PLAYERS | TEAMS | INFO
  const [auctionFilter, setAuctionFilter] = useState('ALL'); // ALL | SOLD | UNSOLD | YET_TO_CALL
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('lot'); // lot | amount_desc | amount_asc | alpha | team
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [setFilter, setSetFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState('list');
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [showShare, setShowShare] = useState(false);
  const [showCardsPdfModal, setShowCardsPdfModal] = useState(false);
  const [showDrawnModal, setShowDrawnModal] = useState(false);
  const [showBasePriceInCard, setShowBasePriceInCard] = useState(true);
  const [showAuth, setShowAuth] = useState(false);
  const [visibleCount, setVisibleCount] = useState(24);
  const [soundOn, setSoundOn] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const prevBidRef = useRef(0);
  const prevEventIdRef = useRef(null);
  const debouncedSearch = useDebouncedValue(searchQuery, 220);

  const tournament = snapshot?.tournament;
  useTournamentVisitorPing(code, Boolean(tournament && !snapshot?.isOrganizer));
  const teams = snapshot?.teams || [];
  const players = snapshot?.players || [];
  const counts = snapshot?.counts || {};
  const highlights = snapshot?.highlights || {};
  const activePlayer = snapshot?.activePlayer;
  const leadingTeam = snapshot?.leadingTeam;
  const activeBids = snapshot?.activeBids || [];
  const isOrganizer = Boolean(snapshot?.isOrganizer);

  useEffect(() => {
    if (!tournament?.name) return undefined;
    const desc = [
      tournament.sport ? `${String(tournament.sport).toUpperCase()} Auction` : '',
      tournament.venue || '',
      tournament.auction_date_time ? `Auction: ${formatScheduleDisplay(tournament.auction_date_time)}` : '',
    ]
      .filter(Boolean)
      .join(' • ');
    updateDocumentSeo({
      title: `${tournament.name} — LELOM Auction`,
      description: desc || `Watch live auction, team purses, squads & player pool for ${tournament.name}.`,
      image: tournament.banner_url || tournament.logo_url || undefined,
    });
    return () => resetDocumentSeo();
  }, [tournament?.name, tournament?.sport, tournament?.venue, tournament?.auction_date_time, tournament?.banner_url, tournament?.logo_url]);

  useEffect(() => {
    if (!soundOn || !tournament) return;
    if (tournament.current_bid > prevBidRef.current && tournament.current_bid > 0) {
      playBidBeep();
    }
    prevBidRef.current = tournament.current_bid || 0;
  }, [tournament?.current_bid, soundOn, tournament]);

  useEffect(() => {
    const ev = snapshot?.lastEvent;
    if (!soundOn || !ev?.id || ev.id === prevEventIdRef.current) return;
    const ageMs = Date.now() - new Date(ev.timestamp).getTime();
    if (ageMs < 15000) {
      if (ev.type === 'SOLD') playSoldGavel();
      else if (ev.type === 'UNSOLD') playUnsoldTone();
      else if (ev.type === 'REVEAL') {
        const eff = resolveEffectiveRevealMode(ev.revealMode, 'AUTO');
        if (eff === 'TOSS') playCoinToss();
        else if (eff === 'DRAW' || eff === 'CONFETTI') playDrawTick();
      }
    }
    prevEventIdRef.current = ev.id;
  }, [snapshot?.lastEvent, soundOn]);

  useEffect(() => {
    setVisibleCount(24);
  }, [debouncedSearch, auctionFilter, teamFilter, setFilter, sortBy, tab]);

  const drawnPlayers = useMemo(() => getDrawnPlayers(players, activePlayer), [players, activePlayer]);
  const teamFilterState = useFilteredTeams(teams);

  const filteredPlayers = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    let list = players.filter((p) => {
      if (p.approval_status !== 'APPROVED') return false;
      if (auctionFilter === 'SOLD' && !isGenuinePaidSale(p)) return false;
      else if (auctionFilter === 'ASSIGNED' && !isPreAssignedSlot(p)) return false;
      else if (auctionFilter !== 'ALL' && auctionFilter !== 'SOLD' && auctionFilter !== 'ASSIGNED' && p.auction_status !== auctionFilter) return false;
      if (teamFilter !== 'ALL' && String(p.sold_team_id || '') !== teamFilter) return false;
      if (setFilter !== 'ALL' && (p.auction_set || '') !== setFilter) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.player_code.toLowerCase().includes(q) ||
          String(p.lot_number).includes(q) ||
          (p.place || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.sold_team_name || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
    if (sortBy === 'alpha') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'amount_desc') {
      list = [...list].sort((a, b) => (b.sold_price || b.base_price) - (a.sold_price || a.base_price));
    } else if (sortBy === 'amount_asc') {
      list = [...list].sort((a, b) => (a.sold_price || a.base_price) - (b.sold_price || b.base_price));
    } else if (sortBy === 'team') {
      list = [...list].sort((a, b) =>
        (a.sold_team_name || 'ZZZ').localeCompare(b.sold_team_name || 'ZZZ') ||
        (b.sold_price || 0) - (a.sold_price || 0)
      );
    } else {
      list = [...list].sort((a, b) => a.lot_number - b.lot_number || a.id - b.id);
    }
    return list;
  }, [players, auctionFilter, teamFilter, setFilter, debouncedSearch, sortBy]);

  const visiblePlayers = useMemo(() => filteredPlayers.slice(0, visibleCount), [filteredPlayers, visibleCount]);
  const activeExportPlayers = auctionFilter === 'DRAWN' ? drawnPlayers : filteredPlayers;
  const hasPlayerFilters = Boolean(
    auctionFilter !== 'ALL' || teamFilter !== 'ALL' || setFilter !== 'ALL' || searchQuery.trim()
  );
  const playerFilterLabel = [
    auctionFilter !== 'ALL' ? auctionFilter : '',
    teamFilter !== 'ALL' ? teams.find((tm) => String(tm.id) === teamFilter)?.name || '' : '',
    setFilter !== 'ALL' ? `Set: ${setFilter}` : '',
    searchQuery.trim() ? `Search: ${searchQuery.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' • ');

  const selectedTeam = teams.find((t) => t.id === selectedTeamId) || null;

  useEffect(() => {
    const startMs = parseScheduleTimestampMs(tournament?.auction_date_time);
    if (!Number.isFinite(startMs) || activePlayer || startMs <= Date.now()) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [tournament?.auction_date_time, activePlayer]);

  if (loading) {
    return <TournamentViewSkeleton />;
  }

  if (!tournament) {
    return (
      <div className="min-h-screen bg-[#0b0d12] flex flex-col items-center justify-center p-6 text-center">
        <AuthModal open={showAuth} onClose={() => setShowAuth(false)} onSuccess={() => refresh()} />
        <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-[#131722] p-6 space-y-4 shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-400">
            <Lock className="h-6 w-6" />
          </div>
          <div className="text-rose-300 font-bold text-sm">{error || 'Tournament not found'}</div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setShowAuth(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black uppercase text-slate-950 cursor-pointer"
            >
              <LogIn className="h-4 w-4" /> Login as Organiser
            </button>
            <Link to="/" className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:text-white">
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const sponsors = tournament.sponsors || [];
  const regOpen = tournament.registrationStatus?.isOpen !== false;
  const scheduleInfo = resolveScheduleAndVenues(tournament);
  const auctionStartMs = parseScheduleTimestampMs(tournament.auction_date_time);
  const countdownText = formatCountdownClock(auctionStartMs, nowMs);
  const isTodayAuction = Boolean(
    Number.isFinite(auctionStartMs) &&
      new Date(auctionStartMs).toDateString() === new Date(nowMs).toDateString()
  );

  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 pb-[calc(7.5rem+env(safe-area-inset-bottom))]">
      <StageEffectsOverlay
        event={snapshot.lastEvent}
        currencySymbol={tournament.currency_symbol}
        tournamentName={tournament.name}
        tournamentLogo={tournament.logo_url}
      />

      <DrawnPlayersList
        players={players}
        activePlayer={activePlayer}
        mode="modal"
        open={showDrawnModal}
        onClose={() => setShowDrawnModal(false)}
        onSelectPlayer={(p) => {
          setShowDrawnModal(false);
          setSelectedPlayer(p);
        }}
      />

      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0b0d12]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 sm:py-3">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <HomeButton />
            {tournament.logo_url ? (
              <img src={tournament.logo_url} alt="Logo" className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg object-contain bg-slate-950 p-0.5 border border-slate-700 shrink-0" />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-xs font-black text-slate-950 uppercase">
                {tournament.sport.slice(0, 2)}
              </div>
            )}
            <div className="truncate font-display text-sm sm:text-base font-extrabold uppercase tracking-wide text-white">
              {tournament.name}
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`} />
            <button
              type="button"
              onClick={() => setSoundOn((s) => !s)}
              className={`rounded-lg border p-1.5 transition cursor-pointer ${
                soundOn
                  ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-amber-400'
              }`}
              title={soundOn ? 'Mute Auction Sounds' : 'Enable Auction Sounds'}
            >
              {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            <ThemeControls tournamentUiTheme={tournament.ui_theme} />
            <button
              type="button"
              onClick={() => setShowShare(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/10 p-1.5 sm:px-2.5 sm:py-1.5 text-[11px] font-bold text-amber-300 hover:bg-amber-400/20 cursor-pointer"
              title="Share Viewer Link & QR"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Share</span>
            </button>
            {regOpen ? (
              <Link
                to={withShareKey(buildTournamentPath(tournament, 'register'))}
                className="rounded-lg bg-amber-400 px-2 sm:px-2.5 py-1.5 text-[11px] font-black text-slate-950 hover:bg-amber-300"
              >
                <span className="sm:hidden">+ Reg</span>
                <span className="hidden sm:inline">+ Player Reg</span>
              </Link>
            ) : tournament.registrationStatus?.reason === 'DEV_APPROVAL' ? (
              <Link
                to={withShareKey(buildTournamentPath(tournament, 'register'))}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 sm:px-2.5 py-1.5 text-[10px] font-extrabold text-rose-200 hover:bg-rose-500/25"
              >
                <Lock className="h-3 w-3" /> Reg Approval
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 sm:px-2.5 py-1.5 text-[10px] font-extrabold text-rose-300">
                <Lock className="h-3 w-3" /> Reg Closed
              </span>
            )}
            <Link
              to={withShareKey(buildTournamentPath(tournament, 'projector'))}
              className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:text-amber-400"
              title="Projector Screen"
            >
              <Monitor className="h-4 w-4" />
            </Link>
            {isOrganizer && (
              <Link
                to={`/t/${tournament.code}/console`}
                className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:text-amber-400"
                title="Organiser Console"
              >
                <Gavel className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-4">
        {error && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-200">
            <span>Temporary connection glitch ({error}) — live state preserved, reconnecting...</span>
            <button type="button" onClick={() => refresh()} className="underline font-bold cursor-pointer shrink-0">
              Retry
            </button>
          </div>
        )}
        {/* MODULE 1: LIVE AUCTION */}
        {tab === 'LIVE' && (
          <div className="space-y-4">
            <SponsorDisplay tournament={tournament} placement="LIVE_TOP" variant="strip" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowDrawnModal(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-[#131722] px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300 hover:border-amber-400 cursor-pointer"
              >
                <ListOrdered className="h-3.5 w-3.5" />
                Drawn Players List ({drawnPlayers.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuctionFilter('DRAWN');
                  setTab('PLAYERS');
                }}
                className="text-[11px] font-bold text-slate-400 hover:text-amber-300 cursor-pointer"
              >
                Open in Players Tab →
              </button>
            </div>
            {activePlayer ? (
              <>
                <div className="relative overflow-hidden rounded-3xl border border-slate-800 bg-[#131722] shadow-2xl">
                  {/* Large Serial Number + Status strictly ABOVE photo so nothing covers the player image */}
                  <div className="keep-white flex items-center justify-between gap-2 border-b border-slate-800/90 bg-[#111520] px-4 py-2.5">
                    <div className="rounded-xl bg-rose-600 px-3.5 py-1 text-2xl sm:text-3xl font-black tracking-tight text-white shadow-lg border border-amber-300/50">
                      SL #{activePlayer.lot_number}
                    </div>
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-600/95 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-white shadow-lg">
                      <span className="h-2 w-2 rounded-full bg-white animate-ping" />
                      ON THE BLOCK
                    </div>
                  </div>
                  <div className="relative h-[46dvh] min-h-[300px] sm:h-[54dvh] max-h-[540px] w-full overflow-hidden bg-slate-950 p-1.5">
                    <SafeImg src={activePlayer.photo_url} alt={activePlayer.name} name={activePlayer.name} eager className="h-full w-full object-contain" />
                  </div>

                  <div className="border-t border-slate-800/80 bg-[#131722] p-4 sm:p-5">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div className="min-w-0">
                        {activePlayer.place && (
                          <div className="mb-1 inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold uppercase text-slate-300">
                            <MapPin className="h-3 w-3 text-amber-400" />
                            {activePlayer.place}
                          </div>
                        )}
                        <h2 className="font-display text-2xl sm:text-4xl font-black uppercase tracking-wide text-white leading-none break-words">
                          {activePlayer.name}
                        </h2>
                        <div className="mt-1.5 flex items-center gap-2 text-xs sm:text-sm font-black uppercase tracking-widest text-amber-400">
                          <Zap className="h-4 w-4 fill-amber-400" />
                          {activePlayer.category}
                        </div>
                        {(activePlayer.jersey_name || activePlayer.jersey_size) && (
                          <div className="mt-1 text-xs text-slate-400 flex items-center gap-1.5">
                            <Shirt className="h-3.5 w-3.5 text-slate-400" />
                            {activePlayer.jersey_name ? `${activePlayer.jersey_name} • ` : ''}
                            {activePlayer.jersey_size}
                          </div>
                        )}
                      </div>

                      <div className="rounded-2xl border border-slate-700 bg-[#0d1018] px-3.5 py-2 text-right">
                        <div className="text-[10px] font-bold uppercase text-slate-400">Base Price</div>
                        <div className="text-base font-black text-white">
                          {formatMoney(activePlayer.base_price, tournament.currency_symbol)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Bid Box */}
                <ShotClockBadge
                  deadlineAt={tournament.bid_deadline_at}
                  totalSeconds={tournament.shot_clock_seconds}
                  compact
                />
                <div className="rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#161b28] to-[#111520] p-4 shadow-xl">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {leadingTeam ? 'Current Live Bid' : 'Opening Base Bid'}
                      </div>
                      <div key={tournament.current_bid} className="animate-bid-pop font-display text-4xl font-black text-amber-400">
                        {formatMoney(leadingTeam ? tournament.current_bid : activePlayer.base_price, tournament.currency_symbol)}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Leading Team</div>
                      {leadingTeam ? (
                        <div className="mt-1 inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-sm font-black text-emerald-300">
                          {leadingTeam.logo_url ? (
                            <img src={leadingTeam.logo_url} alt={leadingTeam.name} className="h-4 w-4 rounded-full object-cover" />
                          ) : (
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: leadingTeam.color }} />
                          )}
                          {leadingTeam.name}
                        </div>
                      ) : (
                        <div className="mt-1 text-sm font-bold text-slate-400">Awaiting Opening Bid</div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Teams & Remaining Purse */}
                {teams.length > 0 && (
                  <div className="rounded-3xl border border-slate-800 bg-[#131722] p-4">
                    <div className="flex items-center justify-between mb-2.5">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-white">Teams &amp; Remaining Purse</div>
                      <button onClick={() => setTab('TEAMS')} className="text-[11px] font-bold text-amber-400 cursor-pointer">
                        View All →
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {teams.map((tm) => (
                        <button
                          key={tm.id}
                          onClick={() => setSelectedTeamId(tm.id)}
                          className={`rounded-2xl border p-2.5 text-left transition cursor-pointer ${
                            tournament.leading_team_id === tm.id
                              ? 'border-emerald-400 bg-emerald-500/15'
                              : 'border-slate-800 bg-[#0d1018] hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {tm.logo_url ? (
                              <img src={tm.logo_url} alt={tm.name} className="h-5 w-5 rounded object-cover shrink-0" />
                            ) : (
                              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: tm.color }} />
                            )}
                            <span className="text-xs font-extrabold text-white truncate">{tm.name}</span>
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[11px]">
                            <span className="font-black text-emerald-400">
                              {formatMoney(tm.remainingPurse, tournament.currency_symbol)}
                            </span>
                            <span className="text-slate-400">{tm.playersCount}/{tm.maxSquad}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeBids.length > 0 && (
                  <div className="rounded-2xl border border-slate-800 bg-[#131722] p-4">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                        Recent Bids ({activeBids.length})
                      </div>
                      {activeBids.length >= 4 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-black uppercase text-rose-300">
                          <Flame className="h-3 w-3" /> Bidding War!
                        </span>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {activeBids.slice(0, 5).map((b, i) => (
                        <div key={b.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-800/60 last:border-0">
                          <div className="flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.team_color }} />
                            <span className={i === 0 ? 'font-extrabold text-white' : 'text-slate-300'}>{b.team_name}</span>
                          </div>
                          <span className={`font-bold ${i === 0 ? 'text-amber-400' : 'text-slate-300'}`}>
                            {formatMoney(b.amount, tournament.currency_symbol)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="overflow-hidden rounded-3xl border border-slate-800 bg-[#131722] text-center">
                {tournament.banner_url && (
                  <div className="relative aspect-[16/9] overflow-hidden border-b border-slate-800 bg-[#090b10]">
                    <img src={tournament.banner_url} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover blur-md scale-110 opacity-30" />
                    <img src={tournament.banner_url} alt={tournament.name} className="relative h-full w-full object-contain" />
                  </div>
                )}
                <div className="p-6 sm:p-8 space-y-3">
                  <Zap className="mx-auto h-10 w-10 text-amber-400" />
                  {countdownText ? (
                    <>
                      <h2 className="font-display text-2xl sm:text-3xl font-black uppercase text-white">
                        Auction Starts {isTodayAuction ? 'Today, ' : ''}{scheduleInfo.auctionDateText}
                      </h2>
                      <div className="inline-flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/15 px-5 py-2 font-mono text-xl sm:text-2xl font-black text-amber-300">
                        Starts in {countdownText}
                      </div>
                      {scheduleInfo.auctionVenue && (
                        <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-300">
                          <MapPin className="h-3.5 w-3.5 text-amber-400" /> {scheduleInfo.auctionVenue}
                        </div>
                      )}
                      {scheduleInfo.tournamentLine && (
                        <div className="text-[11px] text-slate-400">
                          Tournament: {scheduleInfo.tournamentLine}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <h2 className="text-xl font-black uppercase text-white">Draw the Next Player</h2>
                      <p className="text-xs text-slate-400">
                        Auction is underway{scheduleInfo.auctionVenue ? ` at ${scheduleInfo.auctionVenue}` : ''} — spin &amp; draw the next player onto the stage.
                      </p>
                    </>
                  )}
                  {isOrganizer && (
                    <div className="pt-2 flex justify-center">
                      <Link
                        to={`/t/${tournament.code}/console`}
                        className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-white"
                      >
                        Open Console
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            )}

            {highlights.lastSoldPlayer && (
              <LastSoldCard
                player={highlights.lastSoldPlayer}
                currencySymbol={tournament.currency_symbol}
                variant="banner"
                onClick={() => {
                  const full = players.find((pl) => pl.id === highlights.lastSoldPlayer.id);
                  if (full) setSelectedPlayer(full);
                }}
              />
            )}

            {(highlights.totalSpent > 0 && highlights.mostExpensivePlayer) && (
              <div className="rounded-3xl border border-amber-400/35 bg-gradient-to-br from-amber-500/10 via-[#131722] to-[#131722] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-300">
                    <Trophy className="h-4 w-4 text-amber-400" /> Auction Highlights &amp; Awards
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadTournamentSummaryPoster(tournament, teams, highlights, counts)}
                    className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <ImageDown className="h-3.5 w-3.5" /> Summary Poster
                  </button>
                </div>

                {highlights.mostExpensivePlayer && (
                  <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={highlights.mostExpensivePlayer.photo_url}
                        alt={highlights.mostExpensivePlayer.name}
                        className="h-14 w-14 rounded-xl object-contain bg-slate-950 p-0.5 border border-amber-400/50 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-400">
                          <Crown className="h-3.5 w-3.5" /> Most Expensive Player So Far
                        </div>
                        <div className="font-display text-lg font-black text-white truncate">
                          #{highlights.mostExpensivePlayer.lot_number} {highlights.mostExpensivePlayer.name}
                        </div>
                        <div className="text-xs text-slate-300 truncate">
                          {highlights.mostExpensivePlayer.category} • {highlights.mostExpensivePlayer.sold_team_name}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-display text-xl font-black text-emerald-400">
                      {formatMoney(highlights.mostExpensivePlayer.sold_price, tournament.currency_symbol)}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  {highlights.biggestBiddingWar && (
                    <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                      <div className="text-[10px] font-black uppercase text-rose-400 flex items-center gap-1">
                        <Flame className="h-3 w-3" /> Bidding War
                      </div>
                      <div className="font-bold text-white truncate mt-0.5">{highlights.biggestBiddingWar.name}</div>
                      <div className="text-[11px] text-slate-400">{highlights.biggestBiddingWar.bidsCount} bids</div>
                    </div>
                  )}
                  {highlights.topSpendingTeam && (
                    <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                      <div className="text-[10px] font-black uppercase text-sky-400">Top Spender</div>
                      <div className="font-bold text-white truncate mt-0.5">{highlights.topSpendingTeam.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {formatMoney(highlights.topSpendingTeam.spent, tournament.currency_symbol)}
                      </div>
                    </div>
                  )}
                  {highlights.biggestPurseLeftTeam && (
                    <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                      <div className="text-[10px] font-black uppercase text-emerald-400">Biggest Purse Left</div>
                      <div className="font-bold text-white truncate mt-0.5">{highlights.biggestPurseLeftTeam.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {formatMoney(highlights.biggestPurseLeftTeam.remainingPurse, tournament.currency_symbol)}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
            {tournament.sponsor_config?.showAuctioneerOnHome !== false &&
              (tournament.auctioneer_name || tournament.auctioneer_image_url) && (
                <div className="rounded-3xl border border-amber-400/30 bg-[#131722] p-4 flex items-center gap-4">
                  {tournament.auctioneer_image_url && (
                    <img
                      src={tournament.auctioneer_image_url}
                      alt={tournament.auctioneer_name || 'Official Auctioneer'}
                      className="h-16 w-16 rounded-2xl object-contain bg-slate-950 border border-amber-400/50 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                      Official Auctioneer
                    </div>
                    <div className="font-display text-2xl font-black uppercase text-white truncate">
                      {tournament.auctioneer_name || 'Tournament Auctioneer'}
                    </div>
                    {scheduleInfo.auctionVenue && (
                      <div className="text-xs text-slate-400 truncate mt-0.5">{scheduleInfo.auctionVenue}</div>
                    )}
                  </div>
                </div>
              )}
            <SponsorDisplay tournament={tournament} placement="LIVE_BOTTOM" variant="grid" />
          </div>
        )}

        {/* MODULE 2: PLAYERS (Viewer sees Players List, Sold List, Unsold List, Upcoming List) */}
        {tab === 'PLAYERS' && (
          <div className="space-y-4">
            <SponsorDisplay tournament={tournament} placement="PLAYERS" variant="strip" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-black uppercase text-white">Players</h2>
              <div className="flex flex-wrap items-center gap-1.5">
                {players.length > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={activeExportPlayers.length === 0}
                      onClick={() =>
                        downloadFilteredPlayersPdf(tournament, activeExportPlayers, { filterLabel: playerFilterLabel })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-2.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-40 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" /> PDF {hasPlayerFilters ? `(${activeExportPlayers.length})` : ''}
                    </button>
                    <button
                      type="button"
                      disabled={activeExportPlayers.length === 0}
                      onClick={() =>
                        downloadFilteredPlayersImage(tournament, activeExportPlayers, { filterLabel: playerFilterLabel })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/15 px-2.5 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25 disabled:opacity-40 cursor-pointer"
                    >
                      <ImageDown className="h-3.5 w-3.5" /> Image {hasPlayerFilters ? `(${activeExportPlayers.length})` : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCardsPdfModal(true)}
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/15 px-2.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25 cursor-pointer"
                    >
                      <IdCard className="h-3.5 w-3.5" /> Cards PDF
                    </button>
                  </>
                )}
                {regOpen ? (
                  <Link
                    to={withShareKey(`/t/${tournament.code}/register`)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Register New Player
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-300">
                    <Lock className="h-3.5 w-3.5" /> Registrations Closed
                  </span>
                )}
              </div>
            </div>

            {/* Most Expensive Player Highlight */}
            {(highlights.totalSpent > 0 && highlights.mostExpensivePlayer) && (
              <div className="rounded-3xl border border-amber-400/40 bg-gradient-to-r from-amber-500/15 via-[#131722] to-[#131722] p-4 flex items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={highlights.mostExpensivePlayer.photo_url}
                    alt={highlights.mostExpensivePlayer.name}
                    className="h-14 w-14 rounded-xl object-contain bg-slate-950 p-0.5 border border-amber-400/50 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-400">
                      <Crown className="h-3.5 w-3.5" /> Most Expensive Player
                    </div>
                    <div className="font-display text-xl font-black text-white truncate">
                      {highlights.mostExpensivePlayer.name}
                    </div>
                    <div className="text-xs text-slate-300 truncate">
                      {highlights.mostExpensivePlayer.category} • Sold to{' '}
                      <strong className="text-emerald-400">{highlights.mostExpensivePlayer.sold_team_name}</strong>
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-display text-2xl font-black text-emerald-400">
                    {formatMoney(highlights.mostExpensivePlayer.sold_price, tournament.currency_symbol)}
                  </div>
                  <div className="text-[10px] text-slate-400">Top Bid</div>
                </div>
              </div>
            )}

            {/* Search, Sort, Team Filter & View Toggles */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, place, team, serial #"
                  className="w-full rounded-xl border border-slate-800 bg-[#131722] pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-[#131722] px-2.5 py-1.5 text-xs">
                <ArrowUpDown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="bg-transparent text-xs font-bold text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value="lot" className="bg-[#131722]">Serial #</option>
                  <option value="amount_desc" className="bg-[#131722]">Amount: High → Low</option>
                  <option value="amount_asc" className="bg-[#131722]">Amount: Low → High</option>
                  <option value="team" className="bg-[#131722]">By Team</option>
                  <option value="alpha" className="bg-[#131722]">Alphabetical (A–Z)</option>
                </select>
              </div>

              {teams.length > 0 && (
                <select
                  value={teamFilter}
                  onChange={(e) => setTeamFilter(e.target.value)}
                  className="rounded-xl border border-slate-800 bg-[#131722] px-2.5 py-2 text-xs font-bold text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Teams</option>
                  {teams.map((tm) => (
                    <option key={tm.id} value={String(tm.id)}>{tm.name}</option>
                  ))}
                </select>
              )}

              {Array.isArray(tournament.auction_sets) && tournament.auction_sets.length > 0 && (
                <select
                  value={setFilter}
                  onChange={(e) => setSetFilter(e.target.value)}
                  className="rounded-xl border border-slate-800 bg-[#131722] px-2.5 py-2 text-xs font-bold text-amber-300 focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Sets</option>
                  {tournament.auction_sets.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              )}

              <div className="flex items-center rounded-xl border border-slate-800 bg-[#131722] p-0.5">
                {[
                  { key: 'card', icon: IdCard },
                  { key: 'grid', icon: LayoutGrid },
                  { key: 'list', icon: List },
                ].map(({ key, icon: Icon }) => (
                  <button
                    key={key}
                    onClick={() => setViewMode(key)}
                    className={`rounded-lg p-1.5 cursor-pointer ${
                      viewMode === key ? 'bg-amber-400 text-slate-950' : 'text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {[
                { key: 'ALL', label: `Players List (${counts.approved || 0})` },
                { key: 'DRAWN', label: `Drawn List (${drawnPlayers.length})` },
                { key: 'SOLD', label: `Sold (${counts.sold || 0})` },
                ...(counts.assigned > 0 ? [{ key: 'ASSIGNED', label: `Captain/Icon Assigned (${counts.assigned})` }] : []),
                { key: 'UNSOLD', label: `Unsold (${counts.unsold || 0})` },
                { key: 'YET_TO_CALL', label: `Upcoming (${counts.yetToCall || 0})` },
              ].map((pill) => (
                <button
                  key={pill.key}
                  onClick={() => setAuctionFilter(pill.key)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold uppercase cursor-pointer ${
                    auctionFilter === pill.key
                      ? 'bg-amber-400 text-slate-950'
                      : 'border border-slate-800 bg-[#131722] text-slate-300'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {auctionFilter === 'DRAWN' ? (
              <DrawnPlayersList
                players={players}
                activePlayer={activePlayer}
                mode="inline"
                onSelectPlayer={(p) => setSelectedPlayer(p)}
              />
            ) : filteredPlayers.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-[#131722] p-8 text-center space-y-2">
                <div className="text-sm font-bold text-slate-300">No players match your current filters.</div>
                {(searchQuery || auctionFilter !== 'ALL' || teamFilter !== 'ALL' || setFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setAuctionFilter('ALL');
                      setTeamFilter('ALL');
                      setSetFilter('ALL');
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-300 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" /> Clear Player Filters
                  </button>
                )}
              </div>
            ) : (
              <ErrorBoundary onReset={() => setVisibleCount(24)}>
                <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                  <span>
                    Showing <strong className="text-white">{visiblePlayers.length}</strong> of{' '}
                    <strong className="text-white">{filteredPlayers.length}</strong> players
                  </span>
                </div>
                {viewMode === 'grid' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {visiblePlayers.map((p, idx) => (
                      <PlayerCard key={p.id} player={p} currencySymbol={tournament.currency_symbol} variant="grid" cardThemeKey={tournament.card_theme} eager={idx < 4} onClick={() => setSelectedPlayer(p)} />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {visiblePlayers.map((p, idx) => (
                      <PlayerCard
                        key={p.id}
                        player={p}
                        currencySymbol={tournament.currency_symbol}
                        variant={viewMode}
                        cardThemeKey={tournament.card_theme}
                        cardLayout={tournament.sponsor_config?.cardLayout || 'VERTICAL'}
                        eager={idx < 4}
                        onClick={() => setSelectedPlayer(p)}
                      />
                    ))}
                  </div>
                )}
                {visibleCount < filteredPlayers.length && (
                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((c) => c + 24)}
                      className="inline-flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/15 px-6 py-3 text-xs font-black uppercase text-amber-300 hover:bg-amber-400/25 cursor-pointer"
                    >
                      Load More Players ({filteredPlayers.length - visibleCount} remaining)
                    </button>
                  </div>
                )}
              </ErrorBoundary>
            )}
          </div>
        )}

        {/* MODULE 3: TEAMS */}
        {tab === 'TEAMS' && (
          <div className="space-y-3">
            <SponsorDisplay tournament={tournament} placement="TEAMS" variant="strip" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-black uppercase text-white">Teams ({teams.length})</h2>
              {isOrganizer && (
                <Link
                  to={`/t/${tournament.code}/console`}
                  className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950"
                >
                  Manage Teams
                </Link>
              )}
            </div>

            {teams.length > 0 && (
              <TeamsFilterExportBar
                tournament={tournament}
                filteredTeams={teamFilterState.filteredTeams}
                totalCount={teams.length}
                filterState={teamFilterState}
              />
            )}

            {teams.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-[#131722] p-8 text-center text-sm text-slate-400">
                No teams added yet.
              </div>
            ) : teamFilterState.filteredTeams.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-[#131722] p-8 text-center space-y-2">
                <div className="text-sm font-bold text-slate-300">No teams match your current filters.</div>
                <button
                  type="button"
                  onClick={teamFilterState.resetFilters}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-300 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" /> Clear Team Filters
                </button>
              </div>
            ) : (
              <TeamStandingsTable
                tournament={tournament}
                teams={teamFilterState.filteredTeams}
                onSelectPlayer={setSelectedPlayer}
                showExports
                cardThemeKey={tournament.card_theme}
              />
            )}
          </div>
        )}

        {/* MODULE 4: TOURNAMENT INFO */}
        {tab === 'INFO' && (
          <div className="space-y-6">
            {tournament.banner_url && (
              <div className="relative aspect-[16/9] overflow-hidden rounded-3xl border border-slate-800 bg-[#090b10]">
                <img src={tournament.banner_url} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover blur-md scale-110 opacity-30" />
                <img src={tournament.banner_url} alt={tournament.name} className="relative h-full w-full object-contain" />
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setShowShare(true)}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/15 py-3.5 text-xs sm:text-sm font-black uppercase text-amber-300 hover:bg-amber-400/25 cursor-pointer"
              >
                <Share2 className="h-4 w-4" /> Share Link / QR
              </button>
              {regOpen ? (
                <Link
                  to={withShareKey(`/t/${tournament.code}/register`)}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3.5 text-xs sm:text-sm font-black uppercase text-slate-950 hover:bg-amber-300"
                >
                  <UserPlus className="h-4 w-4" /> Register Player
                </Link>
              ) : (
                <div className="inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/15 py-3.5 text-xs sm:text-sm font-bold uppercase text-rose-300">
                  <Lock className="h-4 w-4" /> Registrations Closed
                </div>
              )}
              {isOrganizer && (
                <Link
                  to={`/t/${tournament.code}/console`}
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-[#131722] py-3.5 text-xs sm:text-sm font-bold uppercase text-white"
                >
                  <Gavel className="h-4 w-4 text-amber-400" /> Edit Info in Console
                </Link>
              )}
            </div>

            <div>
              <h3 className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-300">
                <TrendingUp className="h-4 w-4 text-amber-400" />
                AUCTION RULES &amp; CAPACITY
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-slate-800 bg-[#131722] p-4 text-center">
                  <Wallet className="mx-auto h-5 w-5 text-amber-400 mb-1.5" />
                  <div className="text-lg font-black text-white">{formatNumber(tournament.budget_per_team)}</div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">PURSE PER TEAM</div>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#131722] p-4 text-center">
                  <HandCoins className="mx-auto h-5 w-5 text-amber-400 mb-1.5" />
                  <div className="text-lg font-black text-white">{formatNumber(tournament.base_bid)}</div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">MINIMUM BID</div>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#131722] p-4 text-center">
                  <TrendingUp className="mx-auto h-5 w-5 text-amber-400 mb-1.5" />
                  <div className="text-lg font-black text-white">{formatNumber(tournament.bid_increment)}</div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">INCREASING BID</div>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#131722] p-4 text-center">
                  <Shield className="mx-auto h-5 w-5 text-amber-400 mb-1.5" />
                  <div className="text-lg font-black text-white">{tournament.max_teams}</div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">NUMBER OF TEAMS</div>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#131722] p-4 text-center">
                  <Users className="mx-auto h-5 w-5 text-amber-400 mb-1.5" />
                  <div className="text-lg font-black text-white">{tournament.max_players}</div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">TOTAL PLAYERS CAP</div>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#131722] p-4 text-center">
                  <Calendar className="mx-auto h-5 w-5 text-amber-400 mb-1.5" />
                  <div className="text-xs font-black text-white">{scheduleInfo.tournamentDateText || 'TBD'}</div>
                  {scheduleInfo.tournamentVenue && (
                    <div className="text-[11px] font-semibold text-amber-300 mt-0.5">{scheduleInfo.tournamentVenue}</div>
                  )}
                  <div className="text-[10px] font-bold uppercase text-slate-400 mt-1">TOURNAMENT SCHEDULE</div>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#131722] p-4 text-center">
                  <Gavel className="mx-auto h-5 w-5 text-emerald-400 mb-1.5" />
                  <div className="text-xs font-black text-white">{scheduleInfo.auctionDateText || 'TBD'}</div>
                  {scheduleInfo.auctionVenue && (
                    <div className="text-[11px] font-semibold text-emerald-300 mt-0.5">{scheduleInfo.auctionVenue}</div>
                  )}
                  <div className="text-[10px] font-bold uppercase text-slate-400 mt-1">AUCTION SCHEDULE</div>
                </div>
              </div>
            </div>

            {/* Auctioneer */}
            {(tournament.auctioneer_name || tournament.auctioneer_image_url) && (
              <div className="rounded-3xl border border-slate-800 bg-[#131722] p-5 flex items-center gap-4">
                {tournament.auctioneer_image_url && (
                  <img
                    src={tournament.auctioneer_image_url}
                    alt={tournament.auctioneer_name}
                    className="h-20 w-20 rounded-2xl object-cover border border-amber-400/50"
                  />
                )}
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-amber-400">Official Auctioneer</div>
                  <div className="font-display text-2xl font-black text-white">{tournament.auctioneer_name}</div>
                  {scheduleInfo.auctionVenue && <div className="text-xs text-slate-400 mt-0.5">{scheduleInfo.auctionVenue}</div>}
                </div>
              </div>
            )}

            {/* Groups & First Matches */}
            <GroupDrawPanel tournament={tournament} teams={teams} readOnly />

            {/* Sponsors */}
            <SponsorDisplay tournament={tournament} placement="INFO" variant="grid" />
          </div>
        )}

        <AppFooter />
      </main>

      {/* Bottom 4-Module Nav */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#0b0d12]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-3xl grid-cols-4">
          {[
            { key: 'LIVE', label: 'LIVE', icon: Zap },
            { key: 'PLAYERS', label: 'PLAYERS', icon: IdCard },
            { key: 'TEAMS', label: 'TEAMS', icon: Users },
            { key: 'INFO', label: 'INFO', icon: Info },
          ].map(({ key, label, icon: Icon }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`flex flex-col items-center justify-center py-2.5 text-[10px] font-extrabold tracking-wider transition cursor-pointer ${
                  active ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className={`h-5 w-5 mb-1 ${active ? 'text-amber-400' : 'text-slate-400'}`} />
                {label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Team Profile & Squad Modal */}
      {selectedTeam && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-3">
                {selectedTeam.logo_url ? (
                  <img src={selectedTeam.logo_url} alt={selectedTeam.name} className="h-12 w-12 rounded-xl object-cover" />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl font-black text-white" style={{ backgroundColor: selectedTeam.color }}>
                    {selectedTeam.short_name}
                  </div>
                )}
                <div>
                  <h3 className="text-lg font-black text-white">{selectedTeam.name}</h3>
                  <div className="text-xs text-slate-400">
                    {selectedTeam.playersCount}/{selectedTeam.maxSquad} Players • Max Bid{' '}
                    <span className="text-amber-400 font-bold">
                      {formatMoney(selectedTeam.maxAllowedBid, tournament.currency_symbol)}
                    </span>
                  </div>
                </div>
              </div>
              <button onClick={() => setSelectedTeamId(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            {(selectedTeam.owner_name || selectedTeam.co_owner_name || selectedTeam.sponsor_name) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {selectedTeam.owner_name && (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0d1018] p-2.5">
                    {selectedTeam.owner_image_url && <img src={selectedTeam.owner_image_url} alt="Owner" className="h-8 w-8 rounded-full object-cover" />}
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase">Owner</div>
                      <div className="font-bold text-white">{selectedTeam.owner_name}</div>
                    </div>
                  </div>
                )}
                {selectedTeam.co_owner_name && (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0d1018] p-2.5">
                    {selectedTeam.co_owner_image_url && <img src={selectedTeam.co_owner_image_url} alt="Co-Owner" className="h-8 w-8 rounded-full object-cover" />}
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase">Co-Owner</div>
                      <div className="font-bold text-white">{selectedTeam.co_owner_name}</div>
                    </div>
                  </div>
                )}
                {selectedTeam.sponsor_name && (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0d1018] p-2.5">
                    {selectedTeam.sponsor_logo_url && <img src={selectedTeam.sponsor_logo_url} alt="Sponsor" className="h-8 w-8 rounded object-contain bg-white p-0.5" />}
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase">Team Sponsor</div>
                      <div className="font-bold text-white">{selectedTeam.sponsor_name}</div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[#0d1018] p-3 text-center text-xs">
              <div>
                <div className="text-slate-400 text-[10px] uppercase">Budget</div>
                <div className="font-bold text-white">{formatMoney(selectedTeam.budget, tournament.currency_symbol)}</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase">Spent</div>
                <div className="font-bold text-rose-400">{formatMoney(selectedTeam.spent, tournament.currency_symbol)}</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px] uppercase">Remaining</div>
                <div className="font-bold text-emerald-400">{formatMoney(selectedTeam.remainingPurse, tournament.currency_symbol)}</div>
              </div>
            </div>

            {selectedTeam.roleBreakdown && Object.keys(selectedTeam.roleBreakdown).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {Object.entries(selectedTeam.roleBreakdown).map(([role, cnt]) => (
                  <span key={role} className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-200">
                    {role}: <strong className="text-amber-400">{cnt}</strong>
                  </span>
                ))}
                {selectedTeam.playersNeeded > 0 && (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                    Needs {selectedTeam.playersNeeded} more
                  </span>
                )}
              </div>
            )}

            {/* Download Squad Buttons: PDF, Image, Excel, CSV */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                onClick={() => downloadTeamPdf(tournament, selectedTeam)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 py-2 text-xs font-extrabold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" /> PDF
              </button>
              <button
                onClick={() => downloadTeamImage(tournament, selectedTeam)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 py-2 text-xs font-extrabold text-sky-300 hover:bg-sky-500/25 cursor-pointer"
              >
                <ImageDown className="h-3.5 w-3.5" /> Image
              </button>
              <button
                onClick={() => downloadTeamExcel(tournament, selectedTeam)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-extrabold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
              </button>
              <button
                onClick={() => downloadTeamCsv(tournament, selectedTeam)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 py-2 text-xs font-extrabold text-amber-300 hover:bg-amber-400/25 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
            </div>

            {/* Icon / Captain Spotlight */}
            {selectedTeam.icon_name && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-3">
                <div className="flex items-center gap-3 min-w-0">
                  {selectedTeam.icon_image_url ? (
                    <img src={selectedTeam.icon_image_url} alt={selectedTeam.icon_name} className="h-12 w-12 rounded-xl object-cover border border-amber-400/50 shrink-0" />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
                      <Crown className="h-6 w-6" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">Icon / Captain</div>
                    <div className="font-extrabold text-sm text-white truncate">{selectedTeam.icon_name}</div>
                    <div className="text-[11px] font-bold text-amber-300">{selectedTeam.icon_role || 'CAPTAIN'}</div>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Squad Players ({selectedTeam.squad?.length || 0})
              </div>
              {selectedTeam.squad?.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">No players bought yet.</div>
              ) : (
                selectedTeam.squad.map((p) => (
                  <div key={p.id} className="flex items-start gap-3 rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-700 bg-slate-950 p-0.5">
                      <img src={p.photo_url} alt={p.name} className="h-full w-full object-contain" />
                      <span className="absolute top-0 right-0 bg-rose-600 px-1.5 py-0.5 text-[9px] font-black text-white rounded-bl">
                        #{p.lot_number}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-extrabold text-sm text-white truncate">{p.name}</div>
                          <div className="text-[11px] font-bold text-amber-400">
                            {p.category}{p.place ? ` • ${p.place}` : ''}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-black text-emerald-400 text-sm">
                            {Number(p.sold_price || 0) > 0
                              ? formatMoney(p.sold_price, tournament.currency_symbol)
                              : getAssignedRoleMeta(p.assigned_role, p.is_retained).badge || 'Assigned'}
                          </div>
                          {(p.assigned_role || p.is_retained) && (
                            <span className="inline-block rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                              {getAssignedRoleMeta(p.assigned_role, p.is_retained).badge}
                            </span>
                          )}
                          <div className="text-[10px] text-slate-500">
                            Base {formatMoney(p.base_price || tournament.base_bid, tournament.currency_symbol)}
                          </div>
                        </div>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                        <span>Jersey: <strong className="text-slate-200">{p.jersey_name || '-'}</strong> ({p.jersey_size || 'Medium'}{p.jersey_number ? ` #${p.jersey_number}` : ''})</span>
                        {p.auction_set && <span>Set: <strong className="text-amber-300">{p.auction_set}</strong></span>}
                        {p.stats_text && <span>{p.stats_text}</span>}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Player Card Detail & Download Modal */}
      {selectedPlayer && (
        <div onClick={() => setSelectedPlayer(null)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 py-6 overflow-y-auto cursor-pointer">
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${
              tournament.sponsor_config?.cardLayout === 'HORIZONTAL' ? 'max-w-2xl' : 'max-w-sm'
            } my-auto space-y-3 cursor-default`}
          >
            <PlayerCard
              player={selectedPlayer}
              currencySymbol={tournament.currency_symbol}
              variant="card"
              cardThemeKey={tournament.card_theme}
              cardLayout={tournament.sponsor_config?.cardLayout || 'VERTICAL'}
            />
            {selectedPlayer.auction_status !== 'SOLD' && (
              <label className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#131722] px-4 py-2.5 text-xs font-bold text-slate-200 cursor-pointer">
                <span>Include Base Price in Card Image</span>
                <input
                  type="checkbox"
                  checked={showBasePriceInCard}
                  onChange={(e) => setShowBasePriceInCard(e.target.checked)}
                  className="accent-amber-400 h-4 w-4"
                />
              </label>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => downloadPlayerCardImage(tournament, selectedPlayer, { showBasePrice: showBasePriceInCard })}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-amber-400 py-3 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 cursor-pointer"
              >
                <ImageDown className="h-4 w-4" /> Card PNG
              </button>
              <button
                type="button"
                onClick={() =>
                  sharePlayerCardOnWhatsApp(tournament, selectedPlayer, {
                    showBasePrice: showBasePriceInCard,
                    shareUrl: window.location.href,
                  })
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 py-3 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp Share
              </button>
              <button
                type="button"
                onClick={() => setSelectedPlayer(null)}
                className="col-span-2 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ShareTournamentModal
        tournament={showShare ? tournament : null}
        onClose={() => setShowShare(false)}
      />
      <PlayerCardsPdfModal
        open={showCardsPdfModal}
        onClose={() => setShowCardsPdfModal(false)}
        tournament={tournament}
        allPlayers={players}
        filteredPlayers={activeExportPlayers}
        isOrganizer={isOrganizer}
        defaultToFiltered={hasPlayerFilters}
        filterLabel={playerFilterLabel}
      />
    </div>
  );
}
