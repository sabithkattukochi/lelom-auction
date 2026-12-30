import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Cpu,
  Crown,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Gavel,
  Globe,
  HardDrive,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { clearAuthSession, getAuthToken, getStoredUser, saveAuthSession } from '../lib/auth.js';
import { AuthModal } from '../components/AuthModal.jsx';
import { HomeButton, ThemeControls } from '../components/ThemeControls.jsx';
import { downloadTournamentBackupJson } from '../lib/exportSquad.js';

function formatShortDate(raw) {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString();
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 KB';
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function SuperAdminPage() {
  const [user, setUser] = useState(() => getStoredUser());
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('TOURNAMENTS'); // TOURNAMENTS | USERS

  // Dedicated Super Admin Phone Login & Forgot Password state
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [showSignupModal, setShowSignupModal] = useState(false);
  const [forgotStep, setForgotStep] = useState(0); // 0 = login, 1 = request OTP, 2 = verify OTP + new pass
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetMaskedEmail, setResetMaskedEmail] = useState('');

  // Per-tournament transfer target state
  const [transferTargets, setTransferTargets] = useState({});

  const loadOverview = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setOverview(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const meRes = await apiRequest('/auth/me');
      if (meRes?.user) {
        setUser(meRes.user);
        localStorage.setItem('lelom_auth_user', JSON.stringify(meRes.user));
      }
      if (!meRes?.user?.isSuperAdmin) {
        setOverview(null);
        setLoading(false);
        return;
      }
      const data = await apiRequest('/super-admin/overview');
      setOverview(data);
    } catch (err) {
      setOverview(null);
      setError(err.message || 'Unable to load Super Admin console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
    const onAuthChanged = () => {
      setUser(getStoredUser());
      loadOverview();
    };
    window.addEventListener('lelom-auth-changed', onAuthChanged);
    return () => window.removeEventListener('lelom-auth-changed', onAuthChanged);
  }, [loadOverview]);

  async function handlePhoneLogin(e) {
    e.preventDefault();
    setLoginError('');
    const clean = phoneInput.trim();
    if (!clean || clean.includes('@')) {
      setLoginError('Please enter your authorized phone number (email login is not allowed for Super Admin).');
      return;
    }
    if (!passwordInput) {
      setLoginError('Password / PIN is required.');
      return;
    }

    setLoggingIn(true);
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone: clean, password: passwordInput }),
      });
      saveAuthSession(res.token, res.user);
      if (!res.user?.isSuperAdmin) {
        setLoginError(
          'Signed in, but this phone number is not authorized in SUPER_ADMIN_PHONES on the server.'
        );
      }
      setPasswordInput('');
    } catch (err) {
      setLoginError(err.message || 'Login failed.');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleRequestResetOtp(e) {
    e.preventDefault();
    setLoginError('');
    setNotice('');
    const clean = phoneInput.trim();
    if (!clean) {
      setLoginError('Please enter your phone number.');
      return;
    }
    setLoggingIn(true);
    try {
      const res = await apiRequest('/auth/forgot-password/request-otp', {
        method: 'POST',
        body: JSON.stringify({ identifier: clean }),
      });
      setResetMaskedEmail(res.maskedEmail || 'your verified email');
      setForgotStep(2);
    } catch (err) {
      setLoginError(err.message || 'Failed to send reset OTP.');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleConfirmReset(e) {
    e.preventDefault();
    setLoginError('');
    if (resetOtp.trim().length !== 6) {
      setLoginError('Please enter the 6-digit Email OTP.');
      return;
    }
    if (resetNewPass.length < 8) {
      setLoginError('New password must be at least 8 characters.');
      return;
    }
    setLoggingIn(true);
    try {
      const res = await apiRequest('/auth/forgot-password/reset', {
        method: 'POST',
        body: JSON.stringify({
          identifier: phoneInput.trim(),
          otp: resetOtp.trim(),
          newPassword: resetNewPass,
        }),
      });
      setForgotStep(0);
      setResetOtp('');
      setResetNewPass('');
      setPasswordInput('');
      setNotice(res.message || 'Password updated! Log in with your phone number and new password.');
    } catch (err) {
      setLoginError(err.message || 'Failed to reset password.');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleClaimOwnership(code, { targetUserId = null, removeOldOrganizers = false } = {}) {
    setError('');
    setNotice('');
    setBusyKey(`claim:${code}`);
    try {
      const res = await apiRequest(`/super-admin/tournaments/${code}/claim-organizer`, {
        method: 'POST',
        body: JSON.stringify({
          ...(targetUserId ? { targetUserId: Number(targetUserId) } : {}),
          removeOldOrganizers,
        }),
      });
      if (res?.overview) setOverview(res.overview);
      setNotice(
        targetUserId
          ? `Ownership of ${code} transferred successfully.`
          : `You are now the official Creator / Organiser of ${code}.`
      );
    } catch (err) {
      setError(err.message || 'Failed to update tournament organiser.');
    } finally {
      setBusyKey('');
    }
  }

  async function handleRemoveOrganizer(code, member) {
    if (!window.confirm(`Remove ${member.name || member.phone} (${member.role}) from ${code}?`)) return;
    setError('');
    setNotice('');
    setBusyKey(`rm-org:${member.id}`);
    try {
      const next = await apiRequest(`/super-admin/tournaments/${code}/organizers/${member.id}`, {
        method: 'DELETE',
      });
      setOverview(next);
      setNotice(`Removed ${member.name || member.phone} from ${code}.`);
    } catch (err) {
      setError(err.message || 'Failed to remove organiser.');
    } finally {
      setBusyKey('');
    }
  }

  async function handleVisibilityChange(code, visibility) {
    setError('');
    setNotice('');
    setBusyKey(`vis:${code}`);
    try {
      const next = await apiRequest(`/super-admin/tournaments/${code}/visibility`, {
        method: 'PATCH',
        body: JSON.stringify({ visibility }),
      });
      setOverview(next);
      setNotice(`${code} visibility changed to ${visibility}.`);
    } catch (err) {
      setError(err.message || 'Failed to update visibility.');
    } finally {
      setBusyKey('');
    }
  }

  async function handleAuctionApproval(code, approved) {
    setError('');
    setNotice('');
    setBusyKey(`approve:${code}`);
    try {
      const data = await apiRequest(`/super-admin/tournaments/${code}/auction-approval`, {
        method: 'POST',
        body: JSON.stringify({ approved }),
      });
      if (data?.overview) setOverview(data.overview);
      setNotice(
        approved
          ? `Approved & unlocked live auction for ${code}.`
          : `Locked live auction for ${code}.`
      );
    } catch (err) {
      setError(err.message || 'Failed to update auction approval.');
    } finally {
      setBusyKey('');
    }
  }

  async function handleRegistrationApproval(code, approved) {
    setError('');
    setNotice('');
    setBusyKey(`reg-approve:${code}`);
    try {
      const data = await apiRequest(`/super-admin/tournaments/${code}/registration-approval`, {
        method: 'POST',
        body: JSON.stringify({ approved }),
      });
      if (data?.overview) setOverview(data.overview);
      setNotice(
        approved
          ? `Approved & unlocked player registration for ${code}.`
          : `Locked player registration for ${code}.`
      );
    } catch (err) {
      setError(err.message || 'Failed to update registration approval.');
    } finally {
      setBusyKey('');
    }
  }

  async function handleDeleteTournament(code, name) {
    if (!window.confirm(`Permanently delete tournament "${name}" (${code}) and all its players & bids?`)) return;
    setError('');
    setNotice('');
    setBusyKey(`del:${code}`);
    try {
      const next = await apiRequest(`/super-admin/tournaments/${code}`, { method: 'DELETE' });
      setOverview(next);
      setNotice(`Deleted tournament ${code}.`);
    } catch (err) {
      setError(err.message || 'Failed to delete tournament.');
    } finally {
      setBusyKey('');
    }
  }

  async function handleStorageCleanup(code, mode) {
    const label =
      mode === 'ARCHIVE_MEDIA'
        ? `Archive all player photos & payment proofs for ${code}? Sold results & names stay intact, and photos turn into lightweight avatars.`
        : `Clear uploaded payment screenshots for ${code}? Player photos and auction data stay intact.`;
    if (!window.confirm(label)) return;
    setError('');
    setNotice('');
    setBusyKey(`clean:${code}`);
    try {
      const data = await apiRequest(`/super-admin/tournaments/${code}/storage/cleanup`, {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      if (data?.overview) setOverview(data.overview);
      setNotice(
        mode === 'ARCHIVE_MEDIA'
          ? `Archived media for ${data.clearedCount || 0} player(s) in ${code}.`
          : `Cleared ${data.clearedCount || 0} payment screenshot(s) in ${code}.`
      );
    } catch (err) {
      setError(err.message || 'Storage cleanup failed.');
    } finally {
      setBusyKey('');
    }
  }

  const tournaments = overview?.tournaments || [];
  const users = overview?.users || [];
  const stats = overview?.stats || {};
  const storageStats = overview?.storageStats || null;
  const dbUsagePct = storageStats?.dbLimitBytes
    ? Math.min(100, Math.round((Number(storageStats.dbBytes || 0) / storageStats.dbLimitBytes) * 1000) / 10)
    : 0;

  const filteredTournaments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tournaments;
    return tournaments.filter((t) => {
      const hay = [
        t.name,
        t.code,
        t.sport,
        t.venue,
        t.owner?.name,
        t.owner?.phone,
        t.owner?.email,
        ...(t.organizers || []).flatMap((o) => [o.name, o.phone, o.email]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [tournaments, search]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.name, u.phone, u.email].filter(Boolean).join(' ').toLowerCase().includes(q)
    );
  }, [users, search]);

  const isSuperAdmin = Boolean(user?.isSuperAdmin && overview);

  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 pb-16">
      <AuthModal
        open={showSignupModal}
        initialMode="signup"
        onClose={() => setShowSignupModal(false)}
        onSuccess={() => {
          setShowSignupModal(false);
          setNotice('Account created. Now log in below using your authorized phone number to unlock Super Admin access.');
        }}
      />

      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0b0d12]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <HomeButton />
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 text-slate-950 shadow-lg shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-xl font-black uppercase tracking-wide text-white leading-none">
                Super Admin <span className="text-amber-400">Console</span>
              </div>
              <div className="text-[11px] font-medium text-slate-400">
                Developer Recovery &amp; Platform Organiser Control
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ThemeControls showPalette={false} />
            {user && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#131722] px-3 py-1.5 text-xs">
                <div className="text-right">
                  <div className="font-bold text-white leading-tight">{user.name}</div>
                  <div className="text-[10px] text-amber-400 font-mono">{user.phone}</div>
                </div>
                <button
                  onClick={() => clearAuthSession()}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
                  title="Logout"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-8">
        {loading ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 animate-pulse rounded-2xl border border-slate-800 bg-[#131722]" />
              ))}
            </div>
            <div className="h-64 animate-pulse rounded-3xl border border-slate-800 bg-[#131722]" />
          </div>
        ) : !isSuperAdmin ? (
          <div className="mx-auto max-w-md rounded-3xl border border-slate-800 bg-[#131722] p-6 shadow-2xl space-y-5">
            <div className="text-center space-y-2">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 border border-amber-400/30 text-amber-400">
                <Lock className="h-7 w-7" />
              </div>
              <h1 className="font-display text-2xl font-black uppercase text-white">
                Developer Phone Login
              </h1>
              <p className="text-xs text-slate-400 leading-relaxed">
                This console is strictly restricted to the developer phone number configured in{' '}
                <code className="text-amber-300">SUPER_ADMIN_PHONES</code>. Sign in with your phone number &amp; password to view or reclaim any tournament as the new organiser.
              </p>
            </div>

            {user && !user.isSuperAdmin && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 space-y-1.5">
                <div className="flex items-center gap-1.5 font-extrabold uppercase text-amber-300">
                  <ShieldAlert className="h-4 w-4" /> Not Signed In As Super Admin
                </div>
                <div>
                  Currently signed in as <strong>{user.name}</strong> ({user.phone || user.email}). Email logins and non-developer phone numbers cannot open Super Admin tools.
                </div>
              </div>
            )}

            {(loginError || error) && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-300">
                {loginError || error}
              </div>
            )}

            {notice && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-300">
                {notice}
              </div>
            )}

            {forgotStep === 0 ? (
              <form onSubmit={handlePhoneLogin} className="space-y-3 text-sm">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                    Developer Phone Number *
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                    <input
                      required
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold uppercase text-slate-400">
                      Account Password / PIN *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotStep(1);
                        setLoginError('');
                        setNotice('');
                      }}
                      className="text-xs font-bold text-amber-400 hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-10 py-2.5 text-white focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loggingIn}
                  className="w-full rounded-xl bg-amber-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                >
                  {loggingIn ? 'Verifying Phone Login...' : 'Login With Phone Number →'}
                </button>
              </form>
            ) : forgotStep === 1 ? (
              <form onSubmit={handleRequestResetOtp} className="space-y-3 text-sm">
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-300">
                  Enter your phone number to receive a 6-digit password reset OTP on your account email.
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                    Developer Phone Number *
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                    <input
                      required
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loggingIn}
                  className="w-full rounded-xl bg-amber-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                >
                  {loggingIn ? 'Sending Reset OTP...' : 'Send Reset OTP to Email →'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForgotStep(0);
                    setLoginError('');
                  }}
                  className="w-full text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
                >
                  ← Back to Phone Login
                </button>
              </form>
            ) : (
              <form onSubmit={handleConfirmReset} className="space-y-3 text-sm">
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-300">
                  Enter the 6-digit OTP sent to <strong className="text-amber-300">{resetMaskedEmail}</strong> and choose a new password.
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">6-Digit Email OTP *</label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                    <input
                      required
                      autoFocus
                      inputMode="numeric"
                      maxLength={6}
                      value={resetOtp}
                      onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-3 text-center text-xl font-mono tracking-[0.4em] text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-400 mb-1">New Password (min 8 chars) *</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      minLength={8}
                      value={resetNewPass}
                      onChange={(e) => setResetNewPass(e.target.value)}
                      placeholder="Min 8 characters"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-10 py-2.5 text-white focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loggingIn || resetOtp.length !== 6 || resetNewPass.length < 8}
                  className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                >
                  {loggingIn ? 'Updating...' : 'Reset Password →'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForgotStep(0);
                    setLoginError('');
                  }}
                  className="w-full text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
                >
                  ← Back to Phone Login
                </button>
              </form>
            )}

            <div className="border-t border-slate-800 pt-3 text-center">
              <button
                type="button"
                onClick={() => setShowSignupModal(true)}
                className="text-xs font-bold text-amber-400 hover:underline cursor-pointer"
              >
                No account for your phone number yet? Sign Up with Email OTP →
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {error && (
              <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-300">
                {error}
              </div>
            )}
            {notice && (
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-300">
                {notice}
              </div>
            )}

            {/* Stats Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-7 gap-3">
              {[
                { label: 'Total Tournaments', val: stats.totalTournaments ?? 0, color: 'text-amber-400' },
                { label: 'Pending Reg', val: stats.pendingRegistrationApproval ?? 0, color: 'text-orange-400' },
                { label: 'Pending Auction', val: stats.pendingAuctionApproval ?? 0, color: 'text-rose-400' },
                { label: 'Live Auctions', val: stats.liveTournaments ?? 0, color: 'text-emerald-400' },
                { label: 'Registered Users', val: stats.totalUsers ?? 0, color: 'text-sky-400' },
                { label: 'Total Teams', val: stats.totalTeams ?? 0, color: 'text-purple-400' },
                { label: 'Total Players', val: stats.totalPlayers ?? 0, color: 'text-amber-300' },
              ].map((s) => (
                <div key={s.label} className="rounded-2xl border border-slate-800 bg-[#131722] p-4">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{s.label}</div>
                  <div className={`mt-1 font-display text-3xl font-black ${s.color}`}>{s.val}</div>
                </div>
              ))}
            </div>

            {/* Database Storage & Compute Monitor */}
            {storageStats && (
              <div className="rounded-3xl border border-slate-800 bg-[#131722] p-5 shadow-xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
                      <Database className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-sm font-black uppercase tracking-wide text-white">
                        Database &amp; Storage Monitor
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Engine:{' '}
                        <strong className="text-emerald-400 uppercase">
                          {storageStats.engine === 'postgres' ? 'Neon Postgres' : 'Local SQLite'}
                        </strong>
                        {storageStats.checkedAt ? ` • Checked ${formatShortDate(storageStats.checkedAt)}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={loadOverview}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh Stats
                  </button>
                </div>

                {storageStats.hasNewTargetDb && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs">
                    <div>
                      <div className="font-black uppercase tracking-wide text-emerald-300">
                        New Neon DB Detected (NEW_DATABASE_URL)
                      </div>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        Copy all users, tournament settings, teams, and player photos from the current DB into the fresh Neon DB before switching over.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === 'migrate-new-db'}
                      onClick={async () => {
                        setError('');
                        setNotice('');
                        setBusyKey('migrate-new-db');
                        try {
                          const res = await apiRequest('/super-admin/migrate-new-db', { method: 'POST' });
                          const tc = res?.targetCounts || {};
                          setNotice(
                            `Copied to NEW_DATABASE_URL ✓ — Tournaments: ${tc.tournaments ?? 0}, Teams: ${tc.teams ?? 0}, Players: ${tc.players ?? 0}, Users: ${tc.users ?? 0}. Tell the assistant "copied" to finish switching live traffic!`
                          );
                        } catch (err) {
                          setError(err.message || 'Database copy failed.');
                        } finally {
                          setBusyKey('');
                        }
                      }}
                      className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {busyKey === 'migrate-new-db' ? 'Copying Data (~150 MB)...' : 'Copy All Data to New DB'}
                    </button>
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-3">
                  {/* Live DB Size vs Limit */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-bold uppercase text-slate-400">
                        <HardDrive className="h-3.5 w-3.5 text-sky-400" /> Database Used
                      </span>
                      <span className="font-mono font-black text-sky-300">
                        {storageStats.dbLimitBytes ? `${dbUsagePct}%` : 'Local'}
                      </span>
                    </div>
                    <div className="font-display text-2xl font-black text-white">
                      {formatBytes(storageStats.dbBytes)}
                      {storageStats.dbLimitBytes && (
                        <span className="text-xs font-sans font-semibold text-slate-400">
                          {' '}
                          / {formatBytes(storageStats.dbLimitBytes)}
                        </span>
                      )}
                    </div>
                    {storageStats.dbLimitBytes && (
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all ${
                            dbUsagePct >= 85
                              ? 'bg-rose-500'
                              : dbUsagePct >= 60
                              ? 'bg-amber-400'
                              : 'bg-emerald-400'
                          }`}
                          style={{ width: `${Math.max(2, dbUsagePct)}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Embedded Media Breakdown */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-1.5">
                    <div className="text-xs font-bold uppercase text-slate-400">Stored Image Payloads</div>
                    <div className="font-display text-2xl font-black text-amber-300">
                      {formatBytes(storageStats.mediaBytes)}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      <span>Players: <strong className="text-slate-200">{formatBytes(storageStats.playerMediaBytes)}</strong></span>
                      <span>Teams: <strong className="text-slate-200">{formatBytes(storageStats.teamMediaBytes)}</strong></span>
                      <span>Banners/Logos: <strong className="text-slate-200">{formatBytes(storageStats.tournamentMediaBytes)}</strong></span>
                    </div>
                  </div>

                  {/* Compute Quota & Row Volume */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-bold uppercase text-slate-400">
                        <Cpu className="h-3.5 w-3.5 text-emerald-400" /> Compute &amp; Rows
                      </span>
                      {storageStats.computeLimitCuHours && (
                        <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                          {storageStats.computeLimitCuHours} CU-hrs/mo Free
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-300 pt-0.5">
                      Bids: <strong className="text-white">{storageStats.bidsCount ?? 0}</strong> • Audit Logs:{' '}
                      <strong className="text-white">{storageStats.auditLogsCount ?? 0}</strong>
                    </div>
                    <p className="text-[11px] leading-snug text-slate-400">
                      Check exact monthly CU-hours &amp; cap Max CU (0.25–2 CU) via{' '}
                      <strong className="text-slate-200">Vercel → Storage → Open in Neon</strong>.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Filter & Tab Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#131722] p-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('TOURNAMENTS')}
                  className={`rounded-xl px-4 py-2 text-xs font-black uppercase cursor-pointer ${
                    activeTab === 'TOURNAMENTS'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  All Tournaments ({tournaments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('USERS')}
                  className={`rounded-xl px-4 py-2 text-xs font-black uppercase cursor-pointer ${
                    activeTab === 'USERS'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  Registered Users ({users.length})
                </button>
              </div>

              <div className="flex flex-1 min-w-[220px] max-w-md items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search code, name, organiser phone or email..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={loadOverview}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </button>
              </div>
            </div>

            {activeTab === 'TOURNAMENTS' ? (
              filteredTournaments.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-800 bg-[#131722] p-12 text-center text-sm text-slate-400">
                  No tournaments found matching your search.
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredTournaments.map((t) => {
                    const isAlreadyOwner = Number(t.owner_user_id) === Number(user?.id);
                    const publicHref =
                      t.visibility === 'UNLISTED' && t.share_access_token
                        ? `/t/${t.code}?shareKey=${encodeURIComponent(t.share_access_token)}`
                        : `/t/${t.code}`;
                    const selectedTarget = transferTargets[t.code] || '';

                    return (
                      <div
                        key={t.id}
                        className="rounded-3xl border border-slate-800 bg-[#131722] p-5 shadow-xl space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-2xl font-black uppercase text-white">
                                {t.name}
                              </span>
                              <span className="rounded-lg bg-slate-900 border border-slate-700 px-2 py-0.5 font-mono text-xs font-bold text-amber-400">
                                {t.code}
                              </span>
                              <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-black uppercase text-slate-300">
                                {t.sport}
                              </span>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                                  t.status === 'LIVE'
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                    : t.status === 'COMPLETED'
                                    ? 'bg-slate-700 text-slate-300'
                                    : 'bg-amber-400/15 text-amber-300'
                                }`}
                              >
                                {t.status}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                                  t.registration_approved
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                    : 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                                }`}
                              >
                                {t.registration_approved ? (
                                  <>
                                    <UserCheck className="h-3 w-3" /> Reg Approved
                                  </>
                                ) : (
                                  <>
                                    <Lock className="h-3 w-3" /> Reg Locked
                                  </>
                                )}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                                  t.auction_approved
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                }`}
                              >
                                {t.auction_approved ? (
                                  <>
                                    <ShieldCheck className="h-3 w-3" /> Auction Approved
                                  </>
                                ) : (
                                  <>
                                    <Lock className="h-3 w-3" /> Auction Locked
                                  </>
                                )}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                              <span>
                                Creator:{' '}
                                <strong className="text-white">
                                  {t.owner ? `${t.owner.name} (${t.owner.phone}${t.owner.email ? ` • ${t.owner.email}` : ''})` : 'Unassigned'}
                                </strong>
                              </span>
                              <span>Teams: <strong className="text-slate-200">{t.teamsCount}</strong></span>
                              <span>
                                Players: <strong className="text-slate-200">{t.playersCount}</strong>
                                {t.pendingPlayersCount > 0 && (
                                  <span className="ml-1 text-amber-400">({t.pendingPlayersCount} pending)</span>
                                )}
                              </span>
                              <span>Sold: <strong className="text-emerald-400">{t.soldPlayersCount}</strong></span>
                              <span>Created: {formatShortDate(t.created_at)}</span>
                            </div>
                          </div>

                          {/* Primary Actions */}
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busyKey === `reg-approve:${t.code}`}
                              onClick={() => handleRegistrationApproval(t.code, !t.registration_approved)}
                              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black uppercase shadow cursor-pointer disabled:opacity-50 ${
                                t.registration_approved
                                  ? 'border border-orange-500/40 bg-orange-500/15 text-orange-200 hover:bg-orange-500/25'
                                  : 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                              }`}
                            >
                              {t.registration_approved ? (
                                <>
                                  <Lock className="h-4 w-4" /> Lock Reg
                                </>
                              ) : (
                                <>
                                  <Unlock className="h-4 w-4" /> Approve Reg
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={busyKey === `approve:${t.code}`}
                              onClick={() => handleAuctionApproval(t.code, !t.auction_approved)}
                              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black uppercase shadow cursor-pointer disabled:opacity-50 ${
                                t.auction_approved
                                  ? 'border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                              }`}
                            >
                              {t.auction_approved ? (
                                <>
                                  <Lock className="h-4 w-4" /> Lock Auction
                                </>
                              ) : (
                                <>
                                  <Unlock className="h-4 w-4" /> Approve Auction
                                </>
                              )}
                            </button>

                            <Link
                              to={`/t/${t.code}/console`}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 shadow"
                            >
                              <Gavel className="h-4 w-4" /> View as Organiser (Console)
                            </Link>

                            {Array.isArray(t.recoverableTeams) && t.recoverableTeams.map((rt) => (
                              <button
                                key={rt}
                                type="button"
                                disabled={busyKey === `recover:${t.code}:${rt}`}
                                onClick={async () => {
                                  setError('');
                                  setNotice('');
                                  setBusyKey(`recover:${t.code}:${rt}`);
                                  try {
                                    const res = await apiRequest(`/super-admin/tournaments/${t.code}/recover-team`, {
                                      method: 'POST',
                                      body: JSON.stringify({ teamName: rt }),
                                    });
                                    if (res?.overview) setOverview(res.overview);
                                    setNotice(
                                      `Recovered "${res.teamName}" with ${res.playersRestoredCount} player(s) restored!`
                                    );
                                  } catch (err) {
                                    setError(err.message || 'Failed to recover deleted team.');
                                  } finally {
                                    setBusyKey('');
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400 shadow cursor-pointer disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                {busyKey === `recover:${t.code}:${rt}` ? 'Restoring...' : `Restore Deleted Team: ${rt}`}
                              </button>
                            ))}

                            <Link
                              to={publicHref}
                              target="_blank"
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400"
                            >
                              <ExternalLink className="h-3.5 w-3.5" /> Public View
                            </Link>

                            <select
                              value={t.visibility}
                              disabled={busyKey === `vis:${t.code}`}
                              onChange={(e) => handleVisibilityChange(t.code, e.target.value)}
                              className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-slate-200 focus:border-amber-400 focus:outline-none cursor-pointer"
                              title="Tournament Visibility"
                            >
                              <option value="PUBLIC">PUBLIC</option>
                              <option value="UNLISTED">UNLISTED</option>
                              <option value="PRIVATE">PRIVATE</option>
                            </select>

                            <button
                              type="button"
                              onClick={() => downloadTournamentBackupJson(t.code).catch((e) => setError(e.message))}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-[11px] font-bold text-sky-300 hover:border-sky-400 cursor-pointer"
                              title="Download full JSON backup"
                            >
                              <Download className="h-3.5 w-3.5" /> Backup
                            </button>

                            <button
                              type="button"
                              disabled={busyKey === `clean:${t.code}`}
                              onClick={() => handleStorageCleanup(t.code, 'PAYMENT_PROOFS')}
                              className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-[11px] font-bold text-amber-300 hover:border-amber-400 disabled:opacity-40 cursor-pointer"
                              title="Free storage by clearing payment screenshots"
                            >
                              Clear Proofs
                            </button>

                            <button
                              type="button"
                              disabled={busyKey === `clean:${t.code}`}
                              onClick={() => handleStorageCleanup(t.code, 'ARCHIVE_MEDIA')}
                              className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-[11px] font-bold text-purple-300 hover:border-purple-400 disabled:opacity-40 cursor-pointer"
                              title="Archive player photos on completed tournament to free Neon MB"
                            >
                              Archive Photos
                            </button>

                            <button
                              type="button"
                              disabled={busyKey === `del:${t.code}`}
                              onClick={() => handleDeleteTournament(t.code, t.name)}
                              className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                              title="Delete Tournament"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {/* Ownership & Organiser Recovery Row */}
                        <div className="grid gap-3 rounded-2xl border border-slate-800/90 bg-slate-950/60 p-4 lg:grid-cols-2">
                          <div className="space-y-2">
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                              <Crown className="h-3.5 w-3.5 text-amber-400" /> Organiser Ownership Recovery
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busyKey === `claim:${t.code}` || isAlreadyOwner}
                                onClick={() => handleClaimOwnership(t.code, { removeOldOrganizers: false })}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400 disabled:opacity-45 cursor-pointer"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                {isAlreadyOwner ? 'You Are Official Creator' : 'Claim Ownership (Keep Old Panel)'}
                              </button>

                              <button
                                type="button"
                                disabled={busyKey === `claim:${t.code}`}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `Make yourself (${user?.phone}) the ONLY creator/organiser of ${t.code} and remove all previous organisers?`
                                    )
                                  ) {
                                    handleClaimOwnership(t.code, { removeOldOrganizers: true });
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-45 cursor-pointer"
                              >
                                <UserX className="h-3.5 w-3.5" /> Take Exclusive Control
                              </button>
                            </div>

                            {/* Transfer to another registered user */}
                            <div className="flex items-center gap-2 pt-1">
                              <select
                                value={selectedTarget}
                                onChange={(e) =>
                                  setTransferTargets((prev) => ({ ...prev, [t.code]: e.target.value }))
                                }
                                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                              >
                                <option value="">Transfer creator ownership to user...</option>
                                {users.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.name} — {u.phone} {u.email ? `(${u.email})` : ''}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!selectedTarget || busyKey === `claim:${t.code}`}
                                onClick={() =>
                                  handleClaimOwnership(t.code, {
                                    targetUserId: selectedTarget,
                                    removeOldOrganizers: false,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25 disabled:opacity-40 cursor-pointer"
                              >
                                <UserPlus className="h-3.5 w-3.5" /> Assign
                              </button>
                            </div>
                          </div>

                          {/* Panel Members */}
                          <div className="space-y-2">
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                              <Users className="h-3.5 w-3.5 text-sky-400" /> Organising Panel ({t.organizers?.length || 0})
                            </div>
                            {t.organizers?.length ? (
                              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                                {t.organizers.map((m) => (
                                  <div
                                    key={m.id}
                                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-bold text-white">{m.name || 'Unnamed'}</span>
                                      <span
                                        className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                                          m.role === 'CREATOR'
                                            ? 'bg-amber-400/20 text-amber-300'
                                            : 'bg-slate-800 text-slate-400'
                                        }`}
                                      >
                                        {m.role}
                                      </span>
                                      <div className="truncate text-[11px] text-slate-400">
                                        {m.phone || 'No phone'} {m.email ? `• ${m.email}` : ''}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={busyKey === `rm-org:${m.id}`}
                                      onClick={() => handleRemoveOrganizer(t.code, m)}
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400 cursor-pointer"
                                      title="Remove from panel"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-xs text-slate-500">No organising panel members linked yet.</div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="overflow-x-auto rounded-3xl border border-slate-800 bg-[#131722]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-900/70 text-[11px] uppercase text-slate-400">
                    <tr>
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Phone Number</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Signed Up</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-900/40">
                        <td className="px-4 py-3 font-mono text-slate-400">#{u.id}</td>
                        <td className="px-4 py-3 font-bold text-white">{u.name}</td>
                        <td className="px-4 py-3 font-mono text-amber-300">{u.phone}</td>
                        <td className="px-4 py-3 text-slate-300">{u.email || '—'}</td>
                        <td className="px-4 py-3 text-slate-400">{formatShortDate(u.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
