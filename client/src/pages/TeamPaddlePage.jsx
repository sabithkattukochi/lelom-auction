import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Hand, CheckCircle2, ArrowLeft, Wallet, Users, Zap, AlertTriangle } from 'lucide-react';
import { apiRequest, useTournamentLive } from '../lib/api.js';
import { formatMoney } from '../lib/format.js';
import { ShotClockBadge } from '../components/ShotClockBadge.jsx';
import { HomeButton, ThemeControls } from '../components/ThemeControls.jsx';

export function TeamPaddlePage() {
  const { code, teamId } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const { snapshot, loading } = useTournamentLive(code);

  const [privateTeam, setPrivateTeam] = useState(null);
  const [tokenError, setTokenError] = useState('');
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const loadPaddleAuth = useCallback(async () => {
    if (!code || !teamId || !token) {
      setTokenError('Missing team paddle token in URL.');
      return;
    }
    try {
      const data = await apiRequest(`/tournaments/${encodeURIComponent(code)}/teams/${encodeURIComponent(teamId)}/paddle?token=${encodeURIComponent(token)}`);
      setPrivateTeam(data.team);
      setTokenError('');
    } catch (err) {
      setTokenError(err.message);
    }
  }, [code, teamId, token]);

  useEffect(() => {
    loadPaddleAuth();
  }, [loadPaddleAuth]);

  const tournament = snapshot?.tournament;
  const activePlayer = snapshot?.activePlayer;
  const leadingTeam = snapshot?.leadingTeam;
  const liveTeam = snapshot?.teams?.find((tm) => tm.id === Number(teamId)) || privateTeam;
  const paddleRequests = tournament?.paddle_requests || [];
  const hasActiveRequest = Boolean(
    activePlayer && paddleRequests.some((r) => Number(r.teamId) === Number(teamId) && Number(r.playerId) === activePlayer.id)
  );

  const nextBidAmount =
    tournament?.leading_team_id && tournament?.current_bid > 0
      ? tournament.current_bid + (tournament.nextIncrement || tournament.bid_increment)
      : activePlayer?.base_price || tournament?.base_bid || 0;

  const isLeading = Boolean(liveTeam && tournament?.leading_team_id === liveTeam.id);
  const cannotAfford = Boolean(liveTeam && nextBidAmount > liveTeam.maxAllowedBid);
  const canRaise = Boolean(
    tournament?.paddle_mode &&
      activePlayer &&
      liveTeam &&
      !isLeading &&
      !liveTeam.isSquadFull &&
      !cannotAfford
  );

  async function handleRaisePaddle() {
    setSending(true);
    setStatusMsg('');
    try {
      await apiRequest(`/tournaments/${encodeURIComponent(code)}/teams/${encodeURIComponent(teamId)}/paddle-raise`, {
        method: 'POST',
        body: JSON.stringify({ paddleToken: token }),
      });
      setStatusMsg('Paddle raised! Organiser has been notified.');
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setSending(false);
    }
  }

  if (loading && !liveTeam) {
    return <div className="min-h-screen bg-[#0b0d12] flex items-center justify-center text-slate-400">Connecting Team Paddle...</div>;
  }

  if (tokenError) {
    return (
      <div className="min-h-screen bg-[#0b0d12] flex flex-col items-center justify-center p-6 text-center space-y-3">
        <AlertTriangle className="h-10 w-10 text-rose-400" />
        <div className="font-bold text-rose-300">{tokenError}</div>
        <Link to={`/t/${code}`} className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950">
          Open Public View
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 p-4 pb-10">
      <div className="mx-auto max-w-md space-y-4">
        <header className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <HomeButton />
            <Link to={`/t/${code}`} className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300" title="Public View">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">Digital Team Paddle</div>
              <div className="font-display text-xl font-black uppercase text-white truncate">{liveTeam?.name}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeControls showPalette={false} />
            {liveTeam?.logo_url ? (
              <img src={liveTeam.logo_url} alt={liveTeam.name} className="h-10 w-10 rounded-xl object-cover border border-slate-700" />
            ) : (
              <span className="h-8 w-8 rounded-xl" style={{ backgroundColor: liveTeam?.color || '#eab308' }} />
            )}
          </div>
        </header>

        {liveTeam && (
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-800 bg-[#131722] p-3 text-center text-xs">
            <div>
              <div className="text-[10px] uppercase text-slate-400 flex items-center justify-center gap-1"><Wallet className="h-3 w-3" /> Purse</div>
              <div className="font-black text-emerald-400 mt-0.5">{formatMoney(liveTeam.remainingPurse, tournament?.currency_symbol)}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400">Max Bid</div>
              <div className="font-black text-amber-400 mt-0.5">{formatMoney(liveTeam.maxAllowedBid, tournament?.currency_symbol)}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400 flex items-center justify-center gap-1"><Users className="h-3 w-3" /> Squad</div>
              <div className="font-black text-white mt-0.5">{liveTeam.playersCount}/{liveTeam.maxSquad}</div>
            </div>
          </div>
        )}

        {!tournament?.paddle_mode && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200 text-center">
            Digital Team Paddle mode is currently turned OFF by the organiser (enable it in Tournament Info).
          </div>
        )}

        {activePlayer ? (
          <div className="rounded-3xl border border-slate-800 bg-[#131722] p-4 space-y-4">
            <div className="flex items-center gap-3.5">
              <img src={activePlayer.photo_url} alt={activePlayer.name} className="h-24 w-20 rounded-2xl object-cover border border-slate-700 shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white">#{activePlayer.lot_number}</span>
                <div className="mt-1 font-display text-2xl font-black uppercase text-white truncate">{activePlayer.name}</div>
                <div className="inline-flex items-center gap-1 text-xs font-black uppercase text-amber-400">
                  <Zap className="h-3.5 w-3.5" /> {activePlayer.category}
                </div>
                {activePlayer.place && <div className="text-[11px] text-slate-400">{activePlayer.place}</div>}
              </div>
            </div>

            <ShotClockBadge
              deadlineAt={tournament?.bid_deadline_at}
              totalSeconds={tournament?.shot_clock_seconds}
              compact
            />

            <div className="rounded-2xl bg-[#0b0d12] p-4 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">{leadingTeam ? 'Current Bid' : 'Opening Base'}</div>
                <div className="font-display text-3xl font-black text-amber-400">
                  {formatMoney(leadingTeam ? tournament.current_bid : activePlayer.base_price, tournament?.currency_symbol)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase text-slate-400">Leading</div>
                <div className="text-sm font-black text-emerald-400">{leadingTeam ? leadingTeam.name : '— None —'}</div>
              </div>
            </div>

            {statusMsg && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200 text-center">
                {statusMsg}
              </div>
            )}

            <button
              type="button"
              disabled={!canRaise || sending}
              onClick={handleRaisePaddle}
              className={`w-full rounded-2xl py-5 font-display text-2xl font-black uppercase tracking-wider shadow-xl transition flex items-center justify-center gap-3 ${
                isLeading
                  ? 'bg-emerald-500 text-slate-950'
                  : hasActiveRequest
                  ? 'bg-amber-300 text-slate-950 ring-4 ring-amber-400/40'
                  : canRaise
                  ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 cursor-pointer active:scale-95'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              {isLeading ? (
                <>
                  <CheckCircle2 className="h-7 w-7" /> You Are Leading
                </>
              ) : (
                <>
                  <Hand className="h-7 w-7" />
                  {hasActiveRequest
                    ? `Paddle Raised (${formatMoney(nextBidAmount, tournament?.currency_symbol)})`
                    : liveTeam?.isSquadFull
                    ? 'Squad Full'
                    : cannotAfford
                    ? 'Exceeds Max Bid'
                    : `Raise Paddle • ${formatMoney(nextBidAmount, tournament?.currency_symbol)}`}
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="rounded-3xl border border-slate-800 bg-[#131722] p-10 text-center space-y-2">
            <Hand className="mx-auto h-10 w-10 text-amber-400" />
            <div className="font-display text-xl font-black uppercase text-white">Waiting for Next Player</div>
            <p className="text-xs text-slate-400">Your digital paddle activates automatically as soon as a player hits the stage.</p>
          </div>
        )}
      </div>
    </div>
  );
}
