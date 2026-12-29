import { useEffect, useMemo, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import { downloadPlayerCardsPdf } from '../lib/exportPlayerCardsPdf.js';

const LAYOUT_OPTIONS = [
  { count: 1, title: '1 / Page', sub: 'Full Page Poster', grid: 'grid-cols-1' },
  { count: 2, title: '2 / Page', sub: '2 Side-by-Side', grid: 'grid-cols-2' },
  { count: 4, title: '4 / Page', sub: '2×2 Classic Grid', grid: 'grid-cols-2' },
  { count: 6, title: '6 / Page', sub: '3×2 Compact Grid', grid: 'grid-cols-3' },
  { count: 8, title: '8 / Page', sub: '4×2 Pocket Grid', grid: 'grid-cols-4' },
];

export function PlayerCardsPdfModal({
  open,
  onClose,
  tournament,
  allPlayers = [],
  filteredPlayers = [],
  isOrganizer = false,
  defaultToFiltered = false,
  filterLabel = '',
}) {
  const [cardsPerPage, setCardsPerPage] = useState(4);
  const [scope, setScope] = useState(isOrganizer ? 'ALL_REGISTERED' : 'ALL_VISIBLE');
  const [showPhone, setShowPhone] = useState(Boolean(isOrganizer));
  const [showStatus, setShowStatus] = useState(true);
  const [showBasePrice, setShowBasePrice] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');

  useEffect(() => {
    setShowPhone(Boolean(isOrganizer));
    if (open) {
      if (defaultToFiltered || (filteredPlayers.length > 0 && filteredPlayers.length < allPlayers.length)) {
        setScope('CURRENT_VIEW');
      } else {
        setScope(isOrganizer ? 'ALL_REGISTERED' : 'ALL_VISIBLE');
      }
    }
  }, [isOrganizer, open, defaultToFiltered, filteredPlayers.length, allPlayers.length]);

  const scopes = useMemo(() => {
    if (isOrganizer) {
      return [
        {
          key: 'ALL_REGISTERED',
          label: 'All Registered (excl. Rejected)',
          list: allPlayers.filter((p) => p.approval_status !== 'REJECTED'),
        },
        {
          key: 'CURRENT_VIEW',
          label: filterLabel ? `Current Filtered (${filterLabel})` : 'Current Filtered Tab',
          list: filteredPlayers,
        },
        {
          key: 'APPROVED',
          label: 'Approved Pool Only',
          list: allPlayers.filter((p) => p.approval_status === 'APPROVED'),
        },
        {
          key: 'PENDING',
          label: 'Pending Approval Only',
          list: allPlayers.filter((p) => p.approval_status === 'PENDING'),
        },
        {
          key: 'SOLD',
          label: 'Sold Players Only',
          list: allPlayers.filter((p) => p.approval_status === 'APPROVED' && p.auction_status === 'SOLD'),
        },
        {
          key: 'UNSOLD',
          label: 'Unsold Players Only',
          list: allPlayers.filter((p) => p.approval_status === 'APPROVED' && p.auction_status === 'UNSOLD'),
        },
        {
          key: 'ALL_INCLUDING_REJECTED',
          label: 'Everything (incl. Rejected)',
          list: allPlayers,
        },
      ];
    }

    return [
      {
        key: 'ALL_VISIBLE',
        label: 'All Approved Players',
        list: allPlayers,
      },
      {
        key: 'CURRENT_VIEW',
        label: filterLabel ? `Current Filtered (${filterLabel})` : 'Current Filtered List',
        list: filteredPlayers,
      },
      {
        key: 'SOLD',
        label: 'Sold Players Only',
        list: allPlayers.filter((p) => p.auction_status === 'SOLD'),
      },
      {
        key: 'YET_TO_CALL',
        label: 'Upcoming Players Only',
        list: allPlayers.filter((p) => p.auction_status === 'YET_TO_CALL'),
      },
      {
        key: 'UNSOLD',
        label: 'Unsold Players Only',
        list: allPlayers.filter((p) => p.auction_status === 'UNSOLD'),
      },
    ];
  }, [isOrganizer, allPlayers, filteredPlayers]);

  const activeScope = scopes.find((s) => s.key === scope) || scopes[0];
  const targetPlayers = activeScope?.list || [];

  if (!open) return null;

  async function handleGenerate() {
    if (targetPlayers.length === 0) {
      setError('No players found in this selection.');
      return;
    }
    setError('');
    setGenerating(true);
    setProgress({ done: 0, total: targetPlayers.length });
    try {
      await downloadPlayerCardsPdf(tournament, targetPlayers, {
        cardsPerPage,
        scopeLabel: activeScope.label,
        showPhone: isOrganizer && showPhone,
        showStatus,
        showBasePrice,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to generate PDF.');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div
      onClick={() => !generating && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl border border-slate-700 bg-[#131722] p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-amber-400" />
            <h3 className="font-display text-xl font-black uppercase text-white">
              Download Player Cards PDF
            </h3>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={onClose}
            className="text-slate-400 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2">
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            1. Cards Per Page (A4 Print Layout)
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {LAYOUT_OPTIONS.map((opt) => {
              const selected = cardsPerPage === opt.count;
              return (
                <button
                  key={opt.count}
                  type="button"
                  disabled={generating}
                  onClick={() => setCardsPerPage(opt.count)}
                  className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                    selected
                      ? 'border-amber-400 bg-amber-400/15 ring-1 ring-amber-400/40'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black text-white">{opt.title}</span>
                    <div className={`grid ${opt.grid} gap-0.5 w-7 h-5 p-0.5 rounded bg-slate-950 border border-slate-700`}>
                      {Array.from({ length: opt.count }).map((_, i) => (
                        <span
                          key={i}
                          className={`rounded-[1px] ${selected ? 'bg-amber-400' : 'bg-slate-600'}`}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">{opt.sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            2. Which Players to Include
          </label>
          <select
            value={scope}
            disabled={generating}
            onChange={(e) => setScope(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
          >
            {scopes.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label} ({s.list.length} players)
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900/50 p-3 text-xs">
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="font-semibold text-slate-200">Include Base Price on Player Cards</span>
            <input
              type="checkbox"
              checked={showBasePrice}
              disabled={generating}
              onChange={(e) => setShowBasePrice(e.target.checked)}
              className="accent-amber-400 h-4 w-4"
            />
          </label>
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="font-semibold text-slate-200">Show Sold / Pending / Unsold Status Badge</span>
            <input
              type="checkbox"
              checked={showStatus}
              disabled={generating}
              onChange={(e) => setShowStatus(e.target.checked)}
              className="accent-amber-400 h-4 w-4"
            />
          </label>
          {isOrganizer && (
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="font-semibold text-slate-200">Include Player Phone Number (Organiser Print)</span>
              <input
                type="checkbox"
                checked={showPhone}
                disabled={generating}
                onChange={(e) => setShowPhone(e.target.checked)}
                className="accent-amber-400 h-4 w-4"
              />
            </label>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="text-[11px] text-slate-400">
            {targetPlayers.length > 0 ? (
              <>
                <strong className="text-white">{targetPlayers.length}</strong> cards •{' '}
                <strong className="text-amber-300">{Math.ceil(targetPlayers.length / cardsPerPage)}</strong> A4 page(s)
              </>
            ) : (
              '0 players selected'
            )}
          </div>

          <button
            type="button"
            disabled={generating || targetPlayers.length === 0}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 disabled:opacity-45 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            {generating
              ? `Generating (${progress.done}/${progress.total})...`
              : 'Download PDF'}
          </button>
        </div>
      </div>
    </div>
  );
}
