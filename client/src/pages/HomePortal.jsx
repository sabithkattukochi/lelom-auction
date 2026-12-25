import { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { clearAuthSession, getAuthToken, getStoredUser } from '../lib/auth.js';
import { buildTournamentPath, formatMoney, formatScheduleDisplay, SPORTS_LIST } from '../lib/format.js';
import { AuthModal } from '../components/AuthModal.jsx';
import { ColoredDateTimeInput } from '../components/ColoredDateTimeInput.jsx';
import { ShareTournamentModal } from '../components/ShareTournamentModal.jsx';
import { SponsorDisplay } from '../components/SponsorDisplay.jsx';
import { AppFooter } from '../components/AppFooter.jsx';
import { ThemeControls } from '../components/ThemeControls.jsx';

export function HomePortal() {
  const navigate = useNavigate();
  const [user, setUser] = useState(() => getStoredUser());
  const [showAuth, setShowAuth] = useState(false);
  const [pendingCreateAfterAuth, setPendingCreateAfterAuth] = useState(false);

  const [tournaments, setTournaments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sportFilter, setSportFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // all | UPCOMING | LIVE | COMPLETED
  const [showCreate, setShowCreate] = useState(false);
  const [lanInfo, setLanInfo] = useState({ port: 3000, lanUrls: [] });
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const [shareTournament, setShareTournament] = useState(null);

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
      const [tRes, infoRes] = await Promise.all([
        apiRequest('/tournaments'),
        apiRequest('/server-info'),
      ]);
      setTournaments(tRes.tournaments || []);
      setLanInfo(infoRes);
    } catch {
      // handled
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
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

  const sportScoped = tournaments.filter((t) => (sportFilter === 'all' ? true : t.sport === sportFilter));
  const statusCounts = {
    all: sportScoped.length,
    UPCOMING: sportScoped.filter((t) => t.status === 'UPCOMING').length,
    LIVE: sportScoped.filter((t) => t.status === 'LIVE').length,
    COMPLETED: sportScoped.filter((t) => t.status === 'COMPLETED').length,
  };
  const filtered = sportScoped.filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter));

  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 pb-16">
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
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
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

          <div className="flex items-center gap-1.5 sm:gap-2">
            <ThemeControls showPalette />
            {user ? (
              <div className="flex items-center gap-1.5 sm:gap-2 rounded-xl border border-slate-800 bg-[#131722] px-2 sm:px-3 py-1.5 text-xs">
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

            <button
              onClick={handleCreateClick}
              className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl bg-amber-400 px-3 sm:px-4 py-2 text-xs sm:text-sm font-extrabold text-slate-950 hover:bg-amber-300 transition shadow-lg cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span className="sm:hidden">Create</span>
              <span className="hidden sm:inline">Create Tournament</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-8">
        <div className="mb-8 flex flex-col gap-4 rounded-3xl border border-slate-800 bg-gradient-to-br from-[#131824] to-[#0f131d] p-6 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-xs font-bold text-emerald-300">
              <Wifi className="h-3.5 w-3.5" /> Multi-Sport Live Player Auctions
            </span>
            <h1 className="mt-3 font-display text-3xl md:text-4xl font-black uppercase tracking-wide text-white">
              Cricket • Football • Volleyball &amp; More
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
              Organise exclusive player auctions with organiser accounts, co-organiser panel invite links, player registration &amp; QR payments, franchise management, and live draw/confetti auctions.
            </p>
          </div>

          {lanInfo.lanUrls?.length > 0 && (
            <div className="rounded-2xl border border-slate-700/70 bg-black/40 p-3.5 text-xs shrink-0">
              <div className="font-bold uppercase tracking-wider text-amber-400 mb-1">
                Wi-Fi / Mobile Access URL
              </div>
              {lanInfo.lanUrls.map((url) => (
                <div key={url} className="font-mono text-slate-200 select-all">
                  {url}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sport & Status Filters */}
        <div className="mb-6 space-y-3">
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
            <div className="text-xs text-slate-400">
              <strong className="text-white">{filtered.length}</strong> tournament{filtered.length === 1 ? '' : 's'}
            </div>
          </div>

          {/* Upcoming / Live / Past Filter */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { key: 'all', label: `All (${statusCounts.all})` },
              { key: 'UPCOMING', label: `Upcoming (${statusCounts.UPCOMING})` },
              { key: 'LIVE', label: `Live (${statusCounts.LIVE})` },
              { key: 'COMPLETED', label: `Past (${statusCounts.COMPLETED})` },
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
          <div className="grid gap-5 md:grid-cols-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-72 animate-pulse rounded-3xl border border-slate-800 bg-[#131722]" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-800 bg-[#131722]/50 p-12 text-center">
            <Trophy className="mx-auto h-10 w-10 text-amber-400/70" />
            <h3 className="mt-3 text-lg font-bold text-white">No tournaments created yet</h3>
            <p className="mt-1 text-sm text-slate-400">
              Sign up or log in with your phone number to create your first sports player auction.
            </p>
            <button
              onClick={handleCreateClick}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold uppercase text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Create Tournament
            </button>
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
                    <div className="relative aspect-[16/9] bg-slate-950 overflow-hidden">
                      {t.banner_url ? (
                        <>
                          <img src={t.banner_url} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover blur-md scale-110 opacity-35" />
                          <img src={t.banner_url} alt={t.name} className="relative h-full w-full object-contain" />
                        </>
                      ) : (
                        <div className="h-full w-full bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950" />
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#131722] via-transparent to-black/30" />

                      <div className="absolute top-3 left-3 flex items-center gap-2">
                        <span className="rounded-full bg-amber-400/20 border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-200 backdrop-blur">
                          {t.sport}
                        </span>
                        <span className="rounded-full bg-black/70 backdrop-blur px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-200">
                          {t.code}
                        </span>
                        {t.visibility && t.visibility !== 'PUBLIC' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/90 border border-slate-700 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-300 backdrop-blur">
                            {t.visibility === 'PRIVATE' ? <Lock className="h-2.5 w-2.5 text-rose-400" /> : <Link2 className="h-2.5 w-2.5 text-amber-400" />}
                            {t.visibility === 'PRIVATE' ? 'Private' : 'Link Only'}
                          </span>
                        )}
                      </div>

                      <span
                        className={`absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider backdrop-blur shadow ${
                          isLive
                            ? 'bg-rose-600/95 text-white'
                            : t.status === 'COMPLETED'
                            ? 'bg-slate-800/95 text-slate-300 border border-slate-600/60'
                            : 'bg-amber-400 text-slate-950'
                        }`}
                      >
                        {isLive && <span className="h-2 w-2 rounded-full bg-white animate-ping" />}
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

                      {t.logo_url && (
                        <img
                          src={t.logo_url}
                          alt="Logo"
                          className="absolute bottom-3 left-4 h-14 w-14 rounded-2xl border-2 border-amber-400/50 object-contain p-1 shadow-xl bg-slate-950/90"
                        />
                      )}
                    </div>

                    <div className="px-5 pt-3">
                      <h2 className="font-display text-2xl font-black uppercase tracking-wide text-white">
                        {t.name}
                      </h2>

                      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                        {t.auction_date_time && (
                          <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                            <Gavel className="h-3.5 w-3.5 text-amber-400" /> Auction: {formatScheduleDisplay(t.auction_date_time)}
                          </span>
                        )}
                        {t.date_time && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-amber-400" /> Tournament: {formatScheduleDisplay(t.date_time)}
                          </span>
                        )}
                        {t.venue && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-amber-400" /> {t.venue}
                          </span>
                        )}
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
    </div>
  );
}
