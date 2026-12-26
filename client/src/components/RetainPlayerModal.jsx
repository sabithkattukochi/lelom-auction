import { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { formatMoney } from '../lib/format.js';

const ROLE_OPTIONS = [
  { value: 'RETAINED', label: 'Retained / Direct', hint: 'Standard direct squad slot' },
  { value: 'ICON', label: 'Icon / Captain', hint: 'Sets team Icon Player & photo' },
  { value: 'OWNER', label: 'Team Owner', hint: 'Sets team Owner name & photo' },
];

export function RetainPlayerModal({
  player,
  teams = [],
  currencySymbol = '₹',
  initialTeamId = '',
  initialAmount = null,
  initialRole = 'RETAINED',
  title = 'Assign / Retain Player',
  onClose,
  onConfirm,
}) {
  const [teamId, setTeamId] = useState('');
  const [amount, setAmount] = useState('');
  const [assignedRole, setAssignedRole] = useState('RETAINED');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (player) {
      setTeamId(initialTeamId ? String(initialTeamId) : teams[0]?.id ? String(teams[0].id) : '');
      const startingAmount = initialAmount !== null && initialAmount !== undefined ? initialAmount : player.base_price || 0;
      setAmount(String(startingAmount));
      setAssignedRole(initialRole || 'RETAINED');
    }
  }, [player, teams, initialTeamId, initialAmount, initialRole]);

  if (!player) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!teamId) return;
    setSaving(true);
    try {
      await onConfirm(player.id, Number(teamId), Math.max(0, Number(amount || 0)), assignedRole);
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
            <h3 className="font-display text-xl font-black uppercase text-white">{title}</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 cursor-pointer"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
          <img src={player.photo_url} alt={player.name} className="h-14 w-12 rounded-xl object-contain bg-slate-950 border border-slate-700" />
          <div>
            <div className="font-black text-white">#{player.lot_number} {player.name}</div>
            <div className="text-xs font-bold text-amber-400">{player.category}</div>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">Assignment Role *</label>
          <div className="grid grid-cols-3 gap-2">
            {ROLE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setAssignedRole(opt.value)}
                className={`rounded-xl border px-2 py-2 text-center transition cursor-pointer ${
                  assignedRole === opt.value
                    ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="text-[11px] font-black uppercase">{opt.label}</div>
              </button>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {ROLE_OPTIONS.find((r) => r.value === assignedRole)?.hint}
          </p>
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
          <div className="flex items-center justify-between mb-1">
            <label className="block text-[11px] font-bold uppercase text-slate-400">Sale / Retention Amount</label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAmount('0')}
                className={`rounded-lg border px-2 py-0.5 text-[10px] font-black uppercase cursor-pointer ${
                  Number(amount) === 0
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-400/50'
                }`}
              >
                {currencySymbol}0 (Free)
              </button>
              {Number(player.base_price) > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(player.base_price))}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-black text-amber-300 hover:border-amber-400/50 cursor-pointer"
                >
                  Base ({formatMoney(player.base_price, currencySymbol)})
                </button>
              )}
            </div>
          </div>
          <input
            type="number"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm font-bold text-white"
          />
          <p className="mt-1 text-[11px] text-slate-400">Set to 0 to assign as Owner, Icon, or free squad player without purse deduction.</p>
        </div>

        <button
          type="submit"
          disabled={saving || !teamId}
          className="w-full rounded-xl bg-amber-400 py-3 text-xs font-black uppercase text-slate-950 disabled:opacity-40 cursor-pointer"
        >
          {saving ? 'Assigning...' : `Confirm ${assignedRole === 'OWNER' ? 'Team Owner' : assignedRole === 'ICON' ? 'Team Icon' : 'Assignment'}`}
        </button>
      </form>
    </div>
  );
}
