import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Gavel,
  Monitor,
  Plus,
  Trophy,
  Users,
  Wallet,
  Calendar,
  MapPin,
  X,
  LogIn,
  LogOut,
  UserPlus,
  Info,
  Wifi,
  Share2,
  Link2,
  Lock,
  ShieldCheck,
  Search,
  ArrowUpDown,
  RotateCcw,
  Sparkles,
  FileText,
  CreditCard,
  BarChart3,
  ChevronDown,
  CheckCircle2,
  Smartphone,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { clearAuthSession, getAuthToken, getStoredUser } from '../lib/auth.js';
import { buildTournamentPath, formatMoney, formatScheduleDisplay, parseScheduleTimestampMs, resolveScheduleAndVenues, SPORTS_LIST } from '../lib/format.js';
import { resetDocumentSeo } from '../lib/seo.js';
import { useDebouncedValue } from '../lib/useDebouncedValue.js';
import { AuthModal } from '../components/AuthModal.jsx';
import { ColoredDateTimeInput } from '../components/ColoredDateTimeInput.jsx';
import { ShareTournamentModal } from '../components/ShareTournamentModal.jsx';
import { SponsorDisplay } from '../components/SponsorDisplay.jsx';
import { AppFooter } from '../components/AppFooter.jsx';
import { ThemeControls } from '../components/ThemeControls.jsx';

const FAQ_ITEMS = [
  {
    q: 'How does the Maximum Bid calculation protect team purses?',
    a: 'LELOM automatically reserves the minimum base bid for each remaining empty squad slot: Max Bid = Remaining Balance − ((Players Needed − 1) × Base Price), so no team can accidentally lock itself out of completing its squad.',
  },
  {
    q: 'Can co-organisers help manage bids, player approvals, and teams?',
    a: 'Yes! Tournament creators can share an Organising Panel Invite Link or add co-organisers by verified email. Every bid, sale, approval, and team edit is recorded in the Organiser Activity Log.',
  },
  {
    q: 'How do player registration payments and PDF cards work?',
    a: 'Players upload their cropped photo and optional UPI payment proof screenshot. Organisers can toggle Paid / Pending status, view fee totals, export Players & Payments to Excel, CSV, or PDF, and generate printable multi-card PDFs.',
  },
  {
    q: 'Can we keep a tournament private or link-only?',
    a: 'Yes. Under Privacy & Access, choose Public (listed on home), Only With Shareable Link (hidden from home, requires secret link/QR), or Private (organiser accounts only).',
  },
  {
    q: 'Does the Projector screen work on smart TVs and mobile phones?',
    a: 'Yes. Open Projector Mode on any laptop, smart TV browser, or mobile screen for unobstructed player portraits, shot clock timer, leading franchise glow, coin-toss/confetti reveals, and live squad purses.',
  },
];

function parseDateSortValue(raw) {
  const ts = parseScheduleTimestampMs(raw);
  return Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts;
}

export function HomePortal() {
  const navigate = useNavigate();
  const [user, setUser] = useState(() => getStoredUser());
  const [showAuth, setShowAuth] = useState(false);
  const [pendingCreateAfterAuth, setPendingCreateAfterAuth] = useState(false);

  const [tournaments, setTournaments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sportFilter, setSportFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // all | UPCOMING | LIVE | COMPLETED
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest'); // newest | auction_asc | date_asc | name_asc
  const debouncedSearch = useDebouncedValue(searchQuery, 200);

  const [showCreate, setShowCreate] = useState(false);
  const [lanInfo, setLanInfo] = useState({ port: 3000, isDev: false, lanUrls: [] });
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const [shareTournament, setShareTournament] = useState(null);
  const [openFaqIdx, setOpenFaqIdx] = useState(0);

  const [form, setForm] = useState({
    name: '',
    code: '',
    sport: 'cricket',
    date_time: '',
    auction_date_time: '',
    venue: '',
    max_teams: 10,
    max_players: 100,
    helpline: '',
    coOrganizers: [],
  });
  const [coOrgDraft, setCoOrgDraft] = useState({ name: '', phone: '', email: '' });

  async function loadData() {
    try {
      const tPath = getAuthToken() ? '/tournaments' : '/tournaments?pub=1';
      const [tRes, infoRes] = await Promise.all([
        apiRequest(tPath),
        apiRequest('/server-info'),
      ]);
      setTournaments(tRes.tournaments || []);
      setLanInfo(infoRes || { port: 3000, isDev: false, lanUrls: [] });
    } catch {
      // handled
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    resetDocumentSeo();
    loadData();
    if (getAuthToken()) {
      apiRequest('/auth/me')
        .then((res) => {
          if (res?.user) {
            setUser(res.user);
            localStorage.setItem('lelom_auth_user', JSON.stringify(res.user));
          }
        })
        .catch(() => {});
    }
    const onAuthChanged = () => {
      setUser(getStoredUser());
      loadData();
    };
    const onPageShow = (e) => {
      if (e.persisted) loadData();
    };
    window.addEventListener('lelom-auth-changed', onAuthChanged);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('lelom-auth-changed', onAuthChanged);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  function handleCreateClick() {
    if (!user) {
      setPendingCreateAfterAuth(true);
      setShowAuth(true);
      return;
    }
    setShowCreate(true);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setCreateError('');
    setCreating(true);
    try {
      const res = await apiRequest('/tournaments', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      for (const co of form.coOrganizers) {
        await apiRequest(`/tournaments/${res.tournament.code}/panel/members`, {
          method: 'POST',
          body: JSON.stringify(co),
        }).catch(() => {});
      }
      setShowCreate(false);
      navigate(`/t/${res.tournament.code}/console`);
    } catch (err) {
      setCreateError(err.message);
    } finally {
      setCreating(false);
    }
  }

  const sportScoped = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return tournaments.filter((t) => {
      if (sportFilter !== 'all' && t.sport !== sportFilter) return false;
      if (q) {
        const hay = [t.name, t.venue, t.code, t.sport].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tournaments, sportFilter, debouncedSearch]);

  const statusCounts = useMemo(
    () => ({
      all: sportScoped.length,
      UPCOMING: sportScoped.filter((t) => t.status === 'UPCOMING').length,
      LIVE: sportScoped.filter((t) => t.status === 'LIVE').length,
      COMPLETED: sportScoped.filter((t) => t.status === 'COMPLETED').length,
    }),
    [sportScoped]
  );

  const filtered = useMemo(() => {
    const base = sportScoped.filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter));
    if (sortBy === 'auction_asc') {
      return [...base].sort((a, b) => parseDateSortValue(a.auction_date_time || a.date_time) - parseDateSortValue(b.auction_date_time || b.date_time));
    }
    if (sortBy === 'date_asc') {
      return [...base].sort((a, b) => parseDateSortValue(a.date_time || a.auction_date_time) - parseDateSortValue(b.date_time || b.auction_date_time));
    }
    if (sortBy === 'name_asc') {
      return [...base].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    }
    return base;
  }, [sportScoped, statusFilter, sortBy]);

  const hasActiveFilters = Boolean(
    sportFilter !== 'all' || statusFilter !== 'all' || searchQuery.trim() !== '' || sortBy !== 'newest'
  );

  function clearFilters() {
    setSportFilter('all');
    setStatusFilter('all');
    setSearchQuery('');
    setSortBy('newest');
  }

  const platformStats = useMemo(() => {
    const managed = tournaments.filter((t) => t.canManage);
    return {
      totalTournaments: tournaments.length,
      liveCount: tournaments.filter((t) => t.status === 'LIVE').length,
      totalTeams: tournaments.reduce((sum, t) => sum + (Number(t.teamsCount) || 0), 0),
      totalPlayers: tournaments.reduce((sum, t) => sum + (Number(t.approvedPlayersCount) || 0), 0),
      totalSold: tournaments.reduce((sum, t) => sum + (Number(t.soldCount) || 0), 0),
      managedCount: managed.length,
      managedPlayers: managed.reduce((sum, t) => sum + (Number(t.approvedPlayersCount) || 0), 0),
      managedTeams: managed.reduce((sum, t) => sum + (Number(t.teamsCount) || 0), 0),
      managedSold: managed.reduce((sum, t) => sum + (Number(t.soldCount) || 0), 0),
    };
  }, [tournaments]);

  const activeSportLabel = SPORTS_LIST.find((s) => s.key === sportFilter)?.label?.toLowerCase() || '';
  const emptyHeading =
    tournaments.length === 0
      ? 'No tournaments created yet'
      : hasActiveFilters
      ? sportFilter !== 'all'
        ? `No ${statusFilter !== 'all' ? `${statusFilter.toLowerCase()} ` : ''}${activeSportLabel} tournaments yet`
        : 'No matching tournaments found'
      : 'No tournaments created yet';

  const showDevLanBox = Boolean(import.meta.env.DEV && lanInfo?.isDev && lanInfo.lanUrls?.length > 0);

  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 pb-24 md:pb-12">
      <AuthModal
        open={showAuth}
        onClose={() => {
          setShowAuth(false);
          setPendingCreateAfterAuth(false);
        }}
        onSuccess={(loggedUser) => {
          setUser(loggedUser);
          if (pendingCreateAfterAuth) {
            setPendingCreateAfterAuth(false);
            setShowCreate(true);
          }
        }}
      />

      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0b0d12]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 sm:px-4 py-2.5 sm:py-3">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/lelom-logo.jpg"
              alt="LELOM Auction Logo"
              className="h-9 w-9 sm:h-11 sm:w-11 rounded-xl object-cover shadow-lg shadow-amber-500/20 border border-amber-400/50 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display text-lg sm:text-xl font-black tracking-wide text-white leading-none">
                LEL<span className="text-amber-400">OM</span>
              </div>
              <div className="text-[10px] sm:text-[11px] font-medium text-slate-400 truncate">
                Sports Player Auction Platform
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeControls showPalette />
            <button
              onClick={handleCreateClick}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 sm:px-4 py-2 text-xs sm:text-sm font-extrabold text-slate-950 hover:bg-amber-300 transition shadow-lg cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span className="sm:hidden">Create</span>
              <span className="hidden sm:inline">Create Tournament</span>
            </button>
            {user ? (
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-[#131722] px-2 sm:px-3 py-1.5 text-xs">
                <div className="hidden sm:block text-right">
                  <div className="font-bold text-white leading-tight flex items-center justify-end gap-1.5">
                    <span>{user.name}</span>
                    {user.isSuperAdmin && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[9px] font-black uppercase text-rose-300">
                        <ShieldCheck className="h-2.5 w-2.5" /> Super Admin
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">{user.phone}</div>
                </div>
                <button
                  onClick={() => clearAuthSession()}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
                  title="Logout"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowAuth(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#131722] px-2.5 sm:px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5 text-amber-400" />
                <span className="sm:hidden">Login</span>
                <span className="hidden sm:inline">Login / Sign Up</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:pt-8 space-y-10">
        {/* Hero Banner */}
        <section className="flex flex-col gap-5 rounded-3xl border border-slate-800 bg-[#131722] p-6 sm:p-8 md:flex-row md:items-center md:justify-between shadow-xl">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-xs font-bold text-emerald-300">
              <Wifi className="h-3.5 w-3.5" /> Multi-Sport Live Player Auctions
            </span>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-black uppercase tracking-wide text-white leading-tight">
              Cricket • Football • Volleyball &amp; More
            </h1>
            <p className="max-w-2xl text-sm text-slate-300 leading-relaxed">
              Run professional sports player auctions with smart purse limits, organiser &amp; co-organiser consoles, player registration &amp; UPI fee tracking, printable PDF cards, and a real-time stadium projector screen.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleCreateClick}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs sm:text-sm font-black uppercase text-slate-950 hover:bg-amber-300 transition shadow cursor-pointer"
              >
                <Plus className="h-4 w-4" /> Start Your Tournament
              </button>
              <a
                href="#how-it-works"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-200 hover:border-amber-400 transition"
              >
                See How It Works
              </a>
            </div>
          </div>

          <div className="flex flex-col gap-3 shrink-0">
            {!loading && platformStats.totalTournaments > 0 && (
              <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-800 bg-[#0d1018] p-3.5 min-w-[230px]">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Tournaments</div>
                  <div className="font-display text-2xl font-black text-amber-400">{platformStats.totalTournaments}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Live Now</div>
                  <div className="font-display text-2xl font-black text-rose-400">{platformStats.liveCount}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Teams</div>
                  <div className="font-display text-xl font-black text-white">{platformStats.totalTeams}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Players Pool</div>
                  <div className="font-display text-xl font-black text-emerald-400">{platformStats.totalPlayers}</div>
                </div>
              </div>
            )}

            {showDevLanBox && (
              <div className="rounded-2xl border border-slate-700/70 bg-[#0d1018] p-3.5 text-xs">
                <div className="font-bold uppercase tracking-wider text-amber-400 mb-1">
                  Dev LAN / Mobile Access URL
                </div>
                {lanInfo.lanUrls.map((url) => (
                  <div key={url} className="font-mono text-slate-200 select-all">
                    {url}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Organiser Portfolio Snapshot when logged in */}
        {!loading && user && platformStats.managedCount > 0 && (
          <section className="rounded-2xl border border-amber-400/35 bg-[#131722] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 text-amber-400">
                <BarChart3 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Your Organiser Portfolio
                </div>
                <div className="text-[11px] text-slate-400">
                  Signed in as {user.name}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-xs">
              <div>
                <span className="text-slate-400">Tournaments:</span>{' '}
                <strong className="text-white">{platformStats.managedCount}</strong>
              </div>
              <div>
                <span className="text-slate-400">Teams:</span>{' '}
                <strong className="text-white">{platformStats.managedTeams}</strong>
              </div>
              <div>
                <span className="text-slate-400">Approved Players:</span>{' '}
                <strong className="text-amber-300">{platformStats.managedPlayers}</strong>
              </div>
              <div>
                <span className="text-slate-400">Players Sold:</span>{' '}
                <strong className="text-emerald-400">{platformStats.managedSold}</strong>
              </div>
            </div>
          </section>
        )}

        {/* Tournament Directory & Search / Filters */}
        <section className="space-y-5">
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search tournaments by name, venue/place, or code..."
                  className="w-full rounded-2xl border border-slate-800 bg-[#131722] pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-800 bg-[#131722] px-3 py-2 text-xs flex-1 sm:flex-none">
                  <ArrowUpDown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Sort tournaments"
                    className="bg-transparent text-xs font-bold text-slate-200 focus:outline-none cursor-pointer w-full"
                  >
                    <option value="newest" className="bg-[#131722]">Sort: Latest Added</option>
                    <option value="auction_asc" className="bg-[#131722]">Sort: Auction Date (Soonest)</option>
                    <option value="date_asc" className="bg-[#131722]">Sort: Event Date (Soonest)</option>
                    <option value="name_asc" className="bg-[#131722]">Sort: Name (A–Z)</option>
                  </select>
                </div>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setSportFilter('all')}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                    sportFilter === 'all'
                      ? 'bg-amber-400 text-slate-950'
                      : 'border border-slate-800 bg-[#131722] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  All Sports
                </button>
                {SPORTS_LIST.map((sp) => (
                  <button
                    key={sp.key}
                    onClick={() => setSportFilter(sp.key)}
                    className={`rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                      sportFilter === sp.key
                        ? 'bg-amber-400 text-slate-950'
                        : 'border border-slate-800 bg-[#131722] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>

              {loading ? (
                <div className="h-4 w-28 animate-pulse rounded bg-slate-800" aria-label="Loading tournaments count" />
              ) : (
                <div className="text-xs text-slate-400">
                  <strong className="text-white">{filtered.length}</strong> tournament{filtered.length === 1 ? '' : 's'}
                </div>
              )}
            </div>

            {/* Upcoming / Live / Past Filter */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: 'all', label: loading ? 'All' : `All (${statusCounts.all})` },
                { key: 'UPCOMING', label: loading ? 'Upcoming' : `Upcoming (${statusCounts.UPCOMING})` },
                { key: 'LIVE', label: loading ? 'Live' : `Live (${statusCounts.LIVE})` },
                { key: 'COMPLETED', label: loading ? 'Past' : `Past (${statusCounts.COMPLETED})` },
              ].map((st) => {
                const active = statusFilter === st.key;
                return (
                  <button
                    key={st.key}
                    onClick={() => setStatusFilter(st.key)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wider transition cursor-pointer ${
                      active
                        ? st.key === 'LIVE'
                          ? 'border-rose-500 bg-rose-600 text-white shadow'
                          : st.key === 'COMPLETED'
                          ? 'border-slate-500 bg-slate-700 text-white'
                          : 'border-amber-400 bg-amber-400/20 text-amber-300'
                        : 'border-slate-800 bg-[#131722] text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {st.key === 'LIVE' && (
                      <span className={`h-2 w-2 rounded-full ${active ? 'bg-white animate-ping' : 'bg-rose-500'}`} />
                    )}
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tournament Grid */}
          {loading ? (
            <div className="grid gap-6 md:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="overflow-hidden rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-4">
                  <div className="h-44 animate-pulse rounded-2xl bg-slate-800" />
                  <div className="h-6 w-2/3 animate-pulse rounded bg-slate-800" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-slate-800" />
                  <div className="h-16 animate-pulse rounded-2xl bg-slate-800" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-800 bg-[#131722]/70 p-10 text-center space-y-3">
              <Trophy className="mx-auto h-10 w-10 text-amber-400/70" />
              <h3 className="text-lg font-bold text-white">{emptyHeading}</h3>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                {tournaments.length === 0
                  ? 'Sign up or log in with your phone number to create your first sports player auction.'
                  : 'Try clearing your sport, status, or search filters, or create a new tournament.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-2.5 text-xs font-extrabold uppercase text-amber-300 hover:bg-amber-400/25 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Clear Filters
                  </button>
                )}
                <button
                  onClick={handleCreateClick}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold uppercase text-slate-950 hover:bg-amber-300 cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Create Tournament
                </button>
              </div>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              {filtered.map((t) => {
                const isLive = t.status === 'LIVE';
                return (
                  <div
                    key={t.id}
                    className="flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-800 bg-[#131722] hover:border-amber-500/40 transition shadow-xl"
                  >
                    <div>
                      {/* Top Meta Bar (never overlaps banner artwork or venue text) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0d1018] px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-amber-400/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                            {t.sport}
                          </span>
                          <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-200">
                            {t.code}
                          </span>
                          {t.visibility && t.visibility !== 'PUBLIC' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 border border-slate-700 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-300">
                              {t.visibility === 'PRIVATE' ? <Lock className="h-2.5 w-2.5 text-rose-400" /> : <Link2 className="h-2.5 w-2.5 text-amber-400" />}
                              {t.visibility === 'PRIVATE' ? 'Private' : 'Link Only'}
                            </span>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                            isLive
                              ? 'bg-rose-600 text-white shadow keep-white'
                              : t.status === 'COMPLETED'
                              ? 'bg-slate-800 text-slate-300 border border-slate-600/60'
                              : 'bg-amber-400 text-slate-950'
                          }`}
                        >
                          {isLive && <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />}
                          {isLive
                            ? 'LIVE'
                            : t.status === 'COMPLETED'
                            ? 'PAST'
                            : `UPCOMING • ${
                                t.auction_date_time
                                  ? formatScheduleDisplay(t.auction_date_time, { includeTime: false }).toUpperCase()
                                  : t.date_time
                                  ? formatScheduleDisplay(t.date_time, { includeTime: false }).toUpperCase()
                                  : 'DATE TBD'
                              }`}
                        </span>
                      </div>

                      {/* Clean Unobstructed Banner Frame */}
                      <div className="relative aspect-[16/9] bg-slate-950 overflow-hidden">
                        {t.banner_url ? (
                          <>
                            <img src={t.banner_url} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover blur-md scale-110 opacity-35" />
                            <img src={t.banner_url} alt={t.name} loading="lazy" className="relative h-full w-full object-contain" />
                          </>
                        ) : (
                          <div className="h-full w-full flex items-center justify-center bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 keep-white">
                            <Trophy className="h-12 w-12 text-amber-400/35" />
                          </div>
                        )}
                      </div>

                      <div className="px-5 pt-4">
                        <div className="flex items-start gap-3">
                          {t.logo_url && (
                            <img
                              src={t.logo_url}
                              alt="Logo"
                              loading="lazy"
                              className="h-12 w-12 rounded-2xl border border-amber-400/40 object-contain p-1 bg-slate-950 shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <h2 className="font-display text-2xl font-black uppercase tracking-wide text-white leading-tight break-words">
                              {t.name}
                            </h2>
                            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                              {(() => {
                                const info = resolveScheduleAndVenues(t);
                                return (
                                  <>
                                    {info.auctionLine && (
                                      <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                                        <Gavel className="h-3.5 w-3.5 text-amber-400 shrink-0" /> Auction: {info.auctionLine}
                                      </span>
                                    )}
                                    {info.tournamentLine && (
                                      <span className="inline-flex items-center gap-1">
                                        <Calendar className="h-3.5 w-3.5 text-amber-400 shrink-0" /> Tournament: {info.tournamentLine}
                                      </span>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 grid grid-cols-3 gap-2.5 rounded-2xl border border-slate-800/90 bg-[#0d1018] p-3 text-center">
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center justify-center gap-1">
                              <Users className="h-3 w-3 text-amber-400" /> Teams
                            </div>
                            <div className="mt-0.5 text-base font-black text-white">
                              {t.teamsCount}<span className="text-[10px] font-normal text-slate-400">/{t.max_teams}</span>
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-400">Approved Pool</div>
                            <div className="mt-0.5 text-base font-black text-white">
                              {t.approvedPlayersCount}<span className="text-[10px] font-normal text-slate-400">/{t.max_players}</span>
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center justify-center gap-1">
                              <Wallet className="h-3 w-3 text-emerald-400" /> Purse
                            </div>
                            <div className="mt-0.5 text-base font-black text-emerald-400">
                              {formatMoney(t.budget_per_team, t.currency_symbol)}
                            </div>
                          </div>
                        </div>

                        <SponsorDisplay tournament={t} placement="HOME" variant="mini" className="mt-3" />

                        {t.sponsor_config?.showAuctioneerOnHome !== false && (t.auctioneer_name || t.auctioneer_image_url) && (
                          <div className="mt-3 flex items-center gap-3 rounded-2xl border border-amber-400/30 bg-[#0d1018] px-3 py-2">
                            {t.auctioneer_image_url && (
                              <img
                                src={t.auctioneer_image_url}
                                alt={t.auctioneer_name || 'Auctioneer'}
                                loading="lazy"
                                className="h-10 w-10 rounded-xl object-contain bg-slate-950 border border-amber-400/40 shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="text-[9px] font-black uppercase tracking-widest text-amber-400">
                                Official Auctioneer
                              </div>
                              <div className="text-xs font-extrabold uppercase text-white truncate">
                                {t.auctioneer_name || 'Tournament Auctioneer'}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Modules & Actions */}
                    <div className="p-5 pt-4 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <Link
                          to={buildTournamentPath(t)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300 transition"
                        >
                          <Info className="h-3.5 w-3.5" />
                          Open Tournament
                        </Link>
                        {t.registrationStatus?.isOpen === false ? (
                          t.registrationStatus?.reason === 'DEV_APPROVAL' ? (
                            <Link
                              to={buildTournamentPath(t, 'register')}
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25 transition"
                            >
                              <Lock className="h-3.5 w-3.5" /> Reg Approval
                            </Link>
                          ) : (
                            <span className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs font-bold text-rose-300">
                              <Lock className="h-3.5 w-3.5" /> Reg Closed
                            </span>
                          )
                        ) : (
                          <Link
                            to={buildTournamentPath(t, 'register')}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2.5 text-xs font-extrabold text-emerald-300 hover:bg-emerald-500/25 transition"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            Register Player
                          </Link>
                        )}
                      </div>

                      <div className={`grid gap-2 ${t.canManage ? 'grid-cols-3' : 'grid-cols-2'}`}>
                        {t.canManage && (
                          <Link
                            to={`/t/${t.code}/console`}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-2 text-xs font-bold text-white hover:bg-slate-700 transition"
                          >
                            <Gavel className="h-3.5 w-3.5 text-amber-400" />
                            Console
                          </Link>
                        )}
                        <Link
                          to={buildTournamentPath(t, 'projector')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-2 text-xs font-bold text-white hover:bg-slate-700 transition"
                        >
                          <Monitor className="h-3.5 w-3.5 text-sky-400" />
                          Projector
                        </Link>
                        <button
                          type="button"
                          onClick={() => setShareTournament(t)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-2.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/20 transition cursor-pointer"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          Share
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* How It Works (3 Steps) */}
        <section id="how-it-works" className="rounded-3xl border border-slate-800 bg-[#131722] p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="text-[11px] font-black uppercase tracking-widest text-amber-400">Simple 3-Step Workflow</span>
              <h2 className="font-display text-2xl sm:text-3xl font-black uppercase text-white mt-0.5">
                How LELOM Works
              </h2>
            </div>
            <button
              type="button"
              onClick={handleCreateClick}
              className="rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-2 text-xs font-black uppercase text-amber-300 hover:bg-amber-400/25 cursor-pointer"
            >
              Launch in 2 Mins →
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                step: '01',
                title: 'Create & Customise',
                desc: 'Choose Cricket, Football, Volleyball, or Kabaddi. Set purse per team, base bid, increments, custom player registration fields & UPI QR.',
                icon: Trophy,
              },
              {
                step: '02',
                title: 'Register & Verify Players',
                desc: 'Share one registration link or bulk import CSV/Excel. Crop photos automatically, track Paid/Pending fees, and download Player Cards PDF.',
                icon: UserPlus,
              },
              {
                step: '03',
                title: 'Run Live Stadium Auction',
                desc: 'Reveal players with 3D Coin Toss, Confetti, or Draw. Place bids with auto Max-Bid protection on Console + Big Projector Screen.',
                icon: Gavel,
              },
            ].map(({ step, title, desc, icon: Icon }) => (
              <div key={step} className="rounded-2xl border border-slate-800 bg-[#0d1018] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-400/15 border border-amber-400/35 text-amber-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-display text-2xl font-black text-slate-600">{step}</span>
                </div>
                <h3 className="font-display text-xl font-black uppercase text-white">{title}</h3>
                <p className="text-xs leading-relaxed text-slate-400">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Platform Features Grid */}
        <section className="space-y-4">
          <div>
            <span className="text-[11px] font-black uppercase tracking-widest text-amber-400">Built For Real Auctions</span>
            <h2 className="font-display text-2xl sm:text-3xl font-black uppercase text-white mt-0.5">
              Everything Organisers Need
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Monitor,
                title: 'Stadium Projector Mode',
                desc: 'Fullscreen live view with unobstructed player portraits, shot clock countdown, bidding war badge, and team purses.',
              },
              {
                icon: Wallet,
                title: 'Smart Max-Bid Engine',
                desc: 'Automatically reserves base bid for remaining slots on every team so budgets never miscalculate under pressure.',
              },
              {
                icon: CreditCard,
                title: 'Payment & Fee Tracking',
                desc: 'One-tap Paid / Pending verification toggle, UPI QR generation, fee totals, and instant Excel / CSV / PDF exports.',
              },
              {
                icon: FileText,
                title: 'Printable Player Cards PDF',
                desc: 'Download 1, 2, or 4 player cards per page with team logo, sponsor branding, and scannable LELOM QR.',
              },
              {
                icon: Sparkles,
                title: 'Coin Toss & Confetti Reveals',
                desc: 'Engage players and audience with 3D Coin Toss, Lucky Draw, Confetti reveal overlays, and sound effects.',
              },
              {
                icon: Smartphone,
                title: 'Digital Team Paddles & WhatsApp',
                desc: 'Private mobile paddle links for team captains plus one-click WhatsApp card & Open Graph link sharing.',
              },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="rounded-2xl border border-slate-800 bg-[#131722] p-5 space-y-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/15 text-amber-400">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-bold text-base text-white">{title}</h3>
                <p className="text-xs leading-relaxed text-slate-400">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Live Platform Showcase & Real Community Metrics */}
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-3xl border border-slate-800 bg-[#131722] p-6 space-y-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-amber-400">Live Interface Showcase</span>
            <h2 className="font-display text-2xl font-black uppercase text-white">
              Designed For Speed On Phone &amp; Projector
            </h2>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl border border-amber-400/30 bg-[#0d1018] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white keep-white">LIVE STAGE</span>
                  <span className="font-mono text-amber-400 font-bold">[N] Next • [S] Sold</span>
                </div>
                <div className="font-display text-lg font-black uppercase text-white">Keyboard + Tap Bidding</div>
                <p className="text-slate-400 leading-relaxed">
                  Bid by clicking team pads, pressing keys 1–9, entering custom jumps, or accepting raised mobile paddles.
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-500/30 bg-[#0d1018] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-emerald-500/20 text-emerald-300 px-2 py-0.5 text-[10px] font-black">ANALYTICS &amp; EXPORTS</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                </div>
                <div className="font-display text-lg font-black uppercase text-white">Top Buys &amp; Squad Posters</div>
                <p className="text-slate-400 leading-relaxed">
                  Track highest-sold charts, unsold pools, group match fixtures PDF, and downloadable PNG summary posters.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-3xl border border-slate-800 bg-[#131722] p-6 space-y-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-emerald-400">Real Platform Activity</span>
            <h2 className="font-display text-2xl font-black uppercase text-white">
              Verified Live Numbers
            </h2>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                <div className="font-display text-2xl font-black text-amber-400">
                  {loading ? '—' : platformStats.totalTournaments}
                </div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Public Tournaments</div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                <div className="font-display text-2xl font-black text-white">
                  {loading ? '—' : platformStats.totalTeams}
                </div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Franchise Teams</div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                <div className="font-display text-2xl font-black text-sky-400">
                  {loading ? '—' : platformStats.totalPlayers}
                </div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Approved Players</div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                <div className="font-display text-2xl font-black text-emerald-400">
                  {loading ? '—' : platformStats.totalSold}
                </div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Players Sold</div>
              </div>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Live statistics calculated directly from currently listed public LELOM tournaments — zero inflated or placeholder figures.
            </p>
          </div>
        </section>

        {/* FAQ Accordion */}
        <section className="rounded-3xl border border-slate-800 bg-[#131722] p-6 sm:p-8 space-y-4">
          <div>
            <span className="text-[11px] font-black uppercase tracking-widest text-amber-400">Quick Answers</span>
            <h2 className="font-display text-2xl sm:text-3xl font-black uppercase text-white mt-0.5">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="divide-y divide-slate-800/80">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="py-3 first:pt-1 last:pb-1">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    className="w-full flex items-center justify-between gap-3 text-left py-1.5 cursor-pointer"
                  >
                    <span className="font-bold text-sm text-white">{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-amber-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400 pr-6">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
        {/* Bottom Quick Action Tabs (Desktop & Mobile) */}
        <section className="rounded-3xl border border-amber-400/35 bg-gradient-to-r from-[#161b28] via-[#131722] to-[#161b28] p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-center sm:text-left">
            <div className="text-xs font-black uppercase tracking-widest text-amber-400">
              Ready to Host Your Auction?
            </div>
            <div className="text-sm font-bold text-white mt-0.5">
              {user
                ? `Signed in as ${user.name} (${user.phone})`
                : 'Create a tournament or log in / sign up to manage your auction.'}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleCreateClick}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs sm:text-sm font-black text-slate-950 hover:bg-amber-300 cursor-pointer shadow-lg"
            >
              <Plus className="h-4 w-4" /> Create Tournament
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => clearAuthSession()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-bold text-rose-300 hover:border-rose-400 cursor-pointer"
              >
                <LogOut className="h-4 w-4" /> Logout
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuth(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:border-amber-400 cursor-pointer"
              >
                <LogIn className="h-4 w-4 text-amber-400" /> Login / Sign Up
              </button>
            )}
          </div>
        </section>
      </main>

      {/* Create / Register Tournament Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="my-8 w-full max-w-2xl rounded-3xl border border-slate-800 bg-[#131722] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl font-black uppercase text-white">Register New Tournament</h3>
              <button onClick={() => setShowCreate(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            {createError && (
              <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-300">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4 text-sm max-h-[75vh] overflow-y-auto pr-1">
              {/* Sport Type */}
              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1.5">Type of Game *</label>
                <div className="flex flex-wrap gap-2">
                  {SPORTS_LIST.map((sp) => (
                    <button
                      key={sp.key}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, sport: sp.key }))}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-extrabold uppercase cursor-pointer ${
                        form.sport === sp.key
                          ? 'border-amber-400 bg-amber-400 text-slate-950'
                          : 'border-slate-700 bg-slate-900 text-slate-300'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Tournament Name *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Champions Premier League"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Tournament Code</label>
                  <input
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="Auto-generated if empty"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white font-mono uppercase focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Number of Teams *</label>
                  <input
                    type="number"
                    min="2"
                    required
                    value={form.max_teams}
                    onChange={(e) => setForm({ ...form, max_teams: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Number of Players *</label>
                  <input
                    type="number"
                    min="2"
                    required
                    value={form.max_players}
                    onChange={(e) => setForm({ ...form, max_players: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Venue</label>
                  <input
                    value={form.venue}
                    onChange={(e) => setForm({ ...form, venue: e.target.value })}
                    placeholder="Stadium / Ground"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">WhatsApp / Helpline</label>
                  <input
                    value={form.helpline}
                    onChange={(e) => setForm({ ...form, helpline: e.target.value })}
                    placeholder="Defaults to your phone"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  />
                </div>
              </div>

              <ColoredDateTimeInput
                value={form.date_time}
                onChange={(nextVal) => setForm({ ...form, date_time: nextVal })}
                dateLabel="Tournament Date"
                timeLabel="Tournament Time"
              />

              <ColoredDateTimeInput
                value={form.auction_date_time}
                onChange={(nextVal) => setForm({ ...form, auction_date_time: nextVal })}
                dateLabel="Auction Date"
                timeLabel="Auction Time"
              />

              {/* Add Co-organisers to Organising Panel */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5">
                <div className="text-xs font-extrabold uppercase text-white">Co-Organiser Details (Optional)</div>
                <div className="grid sm:grid-cols-4 gap-2">
                  <input
                    value={coOrgDraft.name}
                    onChange={(e) => setCoOrgDraft({ ...coOrgDraft, name: e.target.value })}
                    placeholder="Name *"
                    className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    value={coOrgDraft.phone}
                    onChange={(e) => setCoOrgDraft({ ...coOrgDraft, phone: e.target.value })}
                    placeholder="Phone (optional)"
                    className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="email"
                    value={coOrgDraft.email}
                    onChange={(e) => setCoOrgDraft({ ...coOrgDraft, email: e.target.value })}
                    placeholder="Verified Email *"
                    className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!coOrgDraft.name.trim() || !coOrgDraft.email.trim()) return;
                      setForm((f) => ({ ...f, coOrganizers: [...f.coOrganizers, coOrgDraft] }));
                      setCoOrgDraft({ name: '', phone: '', email: '' });
                    }}
                    className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950 cursor-pointer"
                  >
                    + Add Person
                  </button>
                </div>
                {form.coOrganizers.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {form.coOrganizers.map((co, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1 text-xs">
                        {co.name} ({co.phone || co.email})
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, coOrganizers: f.coOrganizers.filter((_, idx) => idx !== i) }))}
                          className="text-rose-400 cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-sky-500/25 bg-sky-500/10 px-3.5 py-2.5 text-[11px] text-sky-200">
                Auction purse, bid increments, player registration fields, payment QR, sponsors, logo &amp; group settings can be configured after creation under <strong>Tournament Info / Settings</strong>.
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create Tournament & Open Console'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ShareTournamentModal
        tournament={shareTournament}
        onClose={() => setShareTournament(null)}
      />
      <AppFooter className="max-w-6xl" />

      {/* Sticky Mobile Bottom Bar: Create Tournament + Login / Sign Up */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#0b0d12]/95 backdrop-blur-md md:hidden pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid grid-cols-2 gap-2 px-3 py-2">
          <button
            type="button"
            onClick={handleCreateClick}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 text-xs font-black uppercase text-slate-950 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Create Tournament
          </button>
          {user ? (
            <button
              type="button"
              onClick={() => clearAuthSession()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#131722] py-2.5 text-xs font-bold uppercase text-rose-300 cursor-pointer"
            >
              <LogOut className="h-4 w-4" /> Logout ({user.name?.split(' ')[0]})
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuth(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#131722] py-2.5 text-xs font-bold uppercase text-white cursor-pointer"
            >
              <LogIn className="h-4 w-4 text-amber-400" /> Login / Sign Up
            </button>
          )}
        </div>
      </nav>
    </div>
  );
}
