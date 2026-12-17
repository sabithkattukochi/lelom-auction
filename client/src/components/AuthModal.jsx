import { useEffect, useState } from 'react';
import { X, Phone, Mail, User, KeyRound, ArrowLeft } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { saveAuthSession } from '../lib/auth.js';

export function AuthModal({ open, onClose, onSuccess, initialMode = 'login' }) {
  const [mode, setMode] = useState(initialMode); // login | signup
  const [step, setStep] = useState(1); // 1 = details, 2 = OTP
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  if (!open) return null;

  function switchMode(nextMode) {
    setMode(nextMode);
    setStep(1);
    setOtp('');
    setDevOtpHint('');
    setError('');
  }

  async function requestOtp(e) {
    if (e) e.preventDefault();
    setError('');
    if (!phone.trim() || phone.trim().length < 7) {
      setError('Valid phone number is required.');
      return;
    }
    if (mode === 'signup' && !name.trim()) {
      setError('Full name is required to sign up.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest('/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phone, mode, name }),
      });
      setDevOtpHint(res.devOtp || '');
      setStep(2);
      setCooldown(30);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp(e) {
    e.preventDefault();
    setError('');
    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit OTP.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({
          phone,
          otp: otp.trim(),
          name: mode === 'signup' ? name.trim() : undefined,
          email: mode === 'signup' ? email.trim() : undefined,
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-[#131722] p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-2xl font-black uppercase text-white">
            {step === 2 ? 'Enter OTP' : mode === 'signup' ? 'Organiser Sign Up' : 'Login with OTP'}
          </h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-900 p-1 text-xs font-extrabold">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`rounded-lg py-2 cursor-pointer ${mode === 'login' ? 'bg-amber-400 text-slate-950' : 'text-slate-400'}`}
          >
            Login with OTP
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`rounded-lg py-2 cursor-pointer ${mode === 'signup' ? 'bg-amber-400 text-slate-950' : 'text-slate-400'}`}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-300">
            {error}
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={requestOtp} className="space-y-3 text-sm">
            {mode === 'signup' && (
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
            )}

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

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                  Email ID <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-amber-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Sending OTP...' : 'Send 6-Digit OTP →'}
            </button>
          </form>
        ) : (
          <form onSubmit={verifyOtp} className="space-y-3 text-sm">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 text-xs text-slate-300">
              Enter the 6-digit OTP sent to <strong className="text-white">{phone}</strong>.
            </div>

            {devOtpHint && (
              <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-xs text-amber-200 flex items-center justify-between gap-2">
                <span>
                  Local OTP: <strong className="font-mono text-sm text-amber-300">{devOtpHint}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setOtp(devOtpHint)}
                  className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-slate-950 cursor-pointer"
                >
                  Fill OTP
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">6-Digit OTP *</label>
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
                  setStep(1);
                  setError('');
                }}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Change phone
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || busy}
                onClick={requestOtp}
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
              {busy ? 'Verifying...' : mode === 'signup' ? 'Verify OTP & Sign Up' : 'Verify OTP & Login'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
