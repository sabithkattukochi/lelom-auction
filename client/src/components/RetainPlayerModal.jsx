import { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { formatMoney } from '../lib/format.js';

export function RetainPlayerModal({ player, teams = [], currencySymbol = '₹', onClose, onConfirm }) {
  const [teamId, setTeamId] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (player) {
      setTeamId(teams[0]?.id ? String(teams[0].id) : '');
      setAmount(String(player.base_price || 0));
    }
  }, [player, teams]);

  if (!player) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!teamId) return;
    setSaving(true);
    try {
      await onConfirm(player.id, Number(teamId), Number(amount || 0));
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-md rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-amber-400" />
            <h3 className="font-display text-xl font-black uppercase text-white">Retain / Assign Player</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 cursor-pointer"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
          <img src={player.photo_url} alt={player.name} className="h-14 w-12 rounded-xl object-cover border border-slate-700" />
          <div>
            <div className="font-black text-white">#{player.lot_number} {player.name}</div>
            <div className="text-xs font-bold text-amber-400">{player.category}</div>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Assign to Franchise *</label>
          <select
            required
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white"
          >
            <option value="">Select Team...</option>
            {teams.map((tm) => (
              <option key={tm.id} value={tm.id} disabled={tm.isSquadFull}>
                {tm.name} (Purse: {formatMoney(tm.remainingPurse, currencySymbol)} • {tm.playersCount}/{tm.maxSquad})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Retention Fee (Deducted from Purse)</label>
          <input
            type="number"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm font-bold text-white"
          />
          <p className="mt-1 text-[11px] text-slate-400">Set to 0 for a free Captain/Icon slot without purse deduction.</p>
        </div>

        <button
          type="submit"
          disabled={saving || !teamId}
          className="w-full rounded-xl bg-amber-400 py-3 text-xs font-black uppercase text-slate-950 disabled:opacity-40 cursor-pointer"
        >
          {saving ? 'Assigning...' : 'Confirm Retention / Assignment'}
        </button>
      </form>
    </div>
  );
}
