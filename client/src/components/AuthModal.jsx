import { useEffect, useState } from 'react';
import { X, Phone, Mail, User, Lock, Eye, EyeOff, KeyRound, ArrowLeft } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { saveAuthSession } from '../lib/auth.js';

export function AuthModal({ open, onClose, onSuccess, initialMode = 'login' }) {
  const [mode, setMode] = useState(initialMode); // login | signup | forgot
  const [signupStep, setSignupStep] = useState(1); // 1 = form, 2 = email OTP
  const [forgotStep, setForgotStep] = useState(1); // 1 = identifier, 2 = OTP + new password
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  if (!open) return null;

  function switchMode(nextMode) {
    setMode(nextMode);
    setSignupStep(1);
    setForgotStep(1);
    setOtp('');
    setPassword('');
    setNewPassword('');
    setMaskedEmail('');
    setError('');
    setNotice('');
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    if (!phone.trim()) {
      setError('Phone number or email is required.');
      return;
    }
    if (!password) {
      setError('Password / PIN is required.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim(), password }),
      });
      saveAuthSession(res.token, res.user);
      onSuccess?.(res.user);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendEmailOtp(e) {
    if (e) e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Full name is required.');
      return;
    }
    if (!phone.trim() || phone.trim().length < 7) {
      setError('Valid phone number is required.');
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Valid email address is required for OTP verification.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/auth/request-email-otp', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          password,
        }),
      });
      setSignupStep(2);
      setCooldown(30);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifySignup(e) {
    e.preventDefault();
    setError('');
    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit OTP sent to your email.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest('/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          password,
          otp: otp.trim(),
        }),
      });
      saveAuthSession(res.token, res.user);
      onSuccess?.(res.user);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendResetOtp(e) {
    if (e) e.preventDefault();
    setError('');
    setNotice('');
    if (!phone.trim()) {
      setError('Please enter your registered phone number or email.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest('/auth/forgot-password/request-otp', {
        method: 'POST',
        body: JSON.stringify({ identifier: phone.trim() }),
      });
      setMaskedEmail(res.maskedEmail || 'your verified email');
      setForgotStep(2);
      setCooldown(30);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmResetPassword(e) {
    e.preventDefault();
    setError('');
    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit Email OTP.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest('/auth/forgot-password/reset', {
        method: 'POST',
        body: JSON.stringify({
          identifier: phone.trim(),
          otp: otp.trim(),
          newPassword,
        }),
      });
      setMode('login');
      setForgotStep(1);
      setOtp('');
      setPassword('');
      setNewPassword('');
      setNotice(res.message || 'Password updated! Please log in with your new password.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-[#131722] p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-2xl font-black uppercase text-white">
            {mode === 'signup'
              ? signupStep === 2
                ? 'Verify Email OTP'
                : 'Organiser Sign Up'
              : mode === 'forgot'
              ? 'Reset Password'
              : 'Organiser Login'}
          </h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-900 p-1 text-xs font-extrabold">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`rounded-lg py-2 cursor-pointer ${mode === 'login' || mode === 'forgot' ? 'bg-amber-400 text-slate-950' : 'text-slate-400'}`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`rounded-lg py-2 cursor-pointer ${mode === 'signup' ? 'bg-amber-400 text-slate-950' : 'text-slate-400'}`}
          >
            Sign Up (Email OTP)
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-300">
            {error}
          </div>
        )}

        {notice && (
          <div className="mb-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-300">
            {notice}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Phone Number or Email *</label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210 or email"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold uppercase text-slate-400">Password / PIN *</label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setForgotStep(1);
                    setOtp('');
                    setError('');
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password / PIN"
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
              disabled={busy}
              className="w-full rounded-xl bg-amber-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Logging in...' : 'Login →'}
            </button>
          </form>
        ) : mode === 'forgot' ? (
          forgotStep === 1 ? (
            <form onSubmit={handleSendResetOtp} className="space-y-3 text-sm">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 text-xs text-slate-300">
                Enter your registered phone number or email. We will send a 6-digit password reset OTP to your account email.
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Registered Phone Number or Email *</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+919876543210 or email"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-amber-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Sending Reset OTP...' : 'Send Password Reset OTP →'}
              </button>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full inline-flex items-center justify-center gap-1 text-xs font-bold text-slate-400 hover:text-white cursor-pointer pt-1"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Login
              </button>
            </form>
          ) : (
            <form onSubmit={handleConfirmResetPassword} className="space-y-3 text-sm">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 text-xs text-slate-300">
                Enter the 6-digit reset OTP sent to <strong className="text-amber-300">{maskedEmail}</strong> and choose a new password.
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
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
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
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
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

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setForgotStep(1);
                    setError('');
                  }}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Change account
                </button>
                <button
                  type="button"
                  disabled={cooldown > 0 || busy}
                  onClick={() => handleSendResetOtp()}
                  className="font-bold text-amber-400 hover:underline disabled:opacity-40 cursor-pointer"
                >
                  {cooldown > 0 ? `Resend OTP (${cooldown}s)` : 'Resend OTP'}
                </button>
              </div>

              <button
                type="submit"
                disabled={busy || otp.length !== 6 || newPassword.length < 8}
                className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Resetting...' : 'Reset Password →'}
              </button>
            </form>
          )
        ) : signupStep === 1 ? (
          <form onSubmit={handleSendEmailOtp} className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Full Name *</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Phone Number *</label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  required
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                Email ID * <span className="text-amber-400 font-normal">(OTP sent here)</span>
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Create Password / PIN *</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
              disabled={busy}
              className="w-full rounded-xl bg-amber-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Sending Email OTP...' : 'Send 6-Digit Email OTP →'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifySignup} className="space-y-3 text-sm">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 text-xs text-slate-300">
              Enter the 6-digit verification code sent to <strong className="text-amber-300">{email}</strong> (check Spam/Promotions if not in Inbox).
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
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-3 text-center text-xl font-mono tracking-[0.4em] text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => {
                  setSignupStep(1);
                  setError('');
                }}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Edit details
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || busy}
                onClick={() => handleSendEmailOtp()}
                className="font-bold text-amber-400 hover:underline disabled:opacity-40 cursor-pointer"
              >
                {cooldown > 0 ? `Resend OTP (${cooldown}s)` : 'Resend OTP'}
              </button>
            </div>

            <button
              type="submit"
              disabled={busy || otp.length !== 6}
              className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Verifying...' : 'Verify Email & Create Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
