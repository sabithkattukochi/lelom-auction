import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ShieldAlert, LogIn } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { getStoredUser } from '../lib/auth.js';
import { AuthModal } from '../components/AuthModal.jsx';
import { HomeButton } from '../components/ThemeControls.jsx';

export function JoinPanelPage() {
  const { code } = useParams();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('token') || '';
  const navigate = useNavigate();

  const [user, setUser] = useState(() => getStoredUser());
  const [showAuth, setShowAuth] = useState(false);
  const [status, setStatus] = useState('idle'); // idle | joining | joined | error
  const [error, setError] = useState('');

  useEffect(() => {
    const onAuthChanged = () => setUser(getStoredUser());
    window.addEventListener('lelom-auth-changed', onAuthChanged);
    return () => window.removeEventListener('lelom-auth-changed', onAuthChanged);
  }, []);

  async function acceptInvite() {
    if (!inviteToken) {
      setStatus('error');
      setError('Missing invite token in URL.');
      return;
    }
    setStatus('joining');
    setError('');
    try {
      await apiRequest(`/tournaments/${code}/panel/join`, {
        method: 'POST',
        body: JSON.stringify({ inviteToken }),
      });
      setStatus('joined');
      setTimeout(() => navigate(`/t/${code}/console`), 1000);
    } catch (err) {
      setStatus('error');
      setError(err.message);
    }
  }

  useEffect(() => {
    if (user && inviteToken && status === 'idle') {
      acceptInvite();
    }
  }, [user, inviteToken]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-screen bg-[#0b0d12] flex items-center justify-center p-4">
      <AuthModal open={showAuth} onClose={() => setShowAuth(false)} onSuccess={setUser} />
      <div className="w-full max-w-md space-y-3">
        <div className="flex justify-start">
          <HomeButton />
        </div>
        <div className="w-full rounded-3xl border border-slate-800 bg-[#131722] p-7 text-center shadow-2xl space-y-4">
        {status === 'joined' ? (
          <>
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
            <h1 className="font-display text-2xl font-black uppercase text-white">Joined Organising Panel!</h1>
            <p className="text-xs text-slate-400">Redirecting you to {code} Organiser Console...</p>
          </>
        ) : status === 'error' ? (
          <>
            <ShieldAlert className="mx-auto h-12 w-12 text-rose-400" />
            <h1 className="font-display text-2xl font-black uppercase text-white">Unable to Join Panel</h1>
            <p className="text-xs text-rose-300">{error}</p>
            <Link to="/" className="inline-block rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-black text-slate-950">
              Back to Home
            </Link>
          </>
        ) : !user ? (
          <>
            <h1 className="font-display text-2xl font-black uppercase text-white">Organising Panel Invite</h1>
            <p className="text-xs text-slate-400">
              You have been invited to join the organising panel for <strong className="text-amber-400">{code}</strong>. Sign up or log in to accept.
            </p>
            <button
              onClick={() => setShowAuth(true)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-xs font-black uppercase text-slate-950 cursor-pointer"
            >
              <LogIn className="h-4 w-4" /> Login / Sign Up
            </button>
          </>
        ) : (
          <div className="text-sm text-slate-300">Joining organising panel for {code}...</div>
        )}
        </div>
      </div>
    </div>
  );
}
