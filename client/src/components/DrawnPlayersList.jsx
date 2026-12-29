import { useMemo, useState } from 'react';
import { ListOrdered, Search, X } from 'lucide-react';
import { isPreAssignedSlot } from '../lib/format.js';

/**
 * Returns approved players that have been drawn / brought onto the stage in the auction
 * (currently on stage, sold in auction, or marked unsold — excluding pre-assigned slots and upcoming pool),
 * ordered latest / most recently drawn first.
 */
export function getDrawnPlayers(players = [], activePlayer = null) {
  return (players || [])
    .filter((p) => {
      if (p.approval_status !== 'APPROVED') return false;
      if (activePlayer && p.id === activePlayer.id) return true;
      if (p.auction_status === 'UNSOLD') return true;
      if (p.auction_status === 'SOLD' && !isPreAssignedSlot(p)) return true;
      return false;
    })
    .sort((a, b) => {
      const aActive = activePlayer && a.id === activePlayer.id ? 1 : 0;
      const bActive = activePlayer && b.id === activePlayer.id ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      const aTs = String(a.drawn_at || a.sold_at || '');
      const bTs = String(b.drawn_at || b.sold_at || '');
      if (aTs !== bTs) return bTs.localeCompare(aTs);

      return (b.lot_number || 0) - (a.lot_number || 0) || (b.id || 0) - (a.id || 0);
    });
}

function StatusTag({ player, isActive }) {
  if (isActive) {
    return (
      <span className="rounded-full bg-amber-400/20 border border-amber-400/50 px-2 py-0.5 text-[10px] font-black uppercase text-amber-300 shrink-0">
        On Stage
      </span>
    );
  }
  if (player.auction_status === 'SOLD') {
    return (
      <span className="rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-300 shrink-0">
        Sold
      </span>
    );
  }
  return (
    <span className="rounded-full bg-rose-500/15 border border-rose-500/35 px-2 py-0.5 text-[10px] font-black uppercase text-rose-300 shrink-0">
      Unsold
    </span>
  );
}

/**
 * Compact, list-only view of drawn players displaying Serial # (lot_number) and Player Name.
 */
export function DrawnPlayersList({
  players = [],
  activePlayer = null,
  mode = 'inline',
  open = false,
  onClose,
  onSelectPlayer,
  emptyText = 'No players have been drawn onto the stage yet.',
}) {
  const [query, setQuery] = useState('');

  const drawn = useMemo(() => getDrawnPlayers(players, activePlayer), [players, activePlayer]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return drawn;
    return drawn.filter(
      (p) => p.name.toLowerCase().includes(q) || String(p.lot_number).includes(q)
    );
  }, [drawn, query]);

  const listBody = (
    <div className="space-y-2.5">
      {drawn.length > 8 && (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter drawn players by name or Sl #..."
            className="w-full rounded-xl border border-slate-800 bg-[#0d1018] pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#0d1018] py-8 px-4 text-center text-xs text-slate-400">
          {drawn.length === 0 ? emptyText : 'No matching drawn players.'}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-[#0d1018] divide-y divide-slate-800/80 overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900/80 text-[10px] font-black uppercase tracking-wider text-slate-400">
            <div className="flex items-center gap-3">
              <span className="w-12">Sl #</span>
              <span>Player Name</span>
            </div>
            <span>Status</span>
          </div>
          {filtered.map((p, idx) => {
            const isActive = Boolean(activePlayer && p.id === activePlayer.id);
            const RowTag = onSelectPlayer ? 'button' : 'div';
            return (
              <RowTag
                key={p.id}
                {...(onSelectPlayer ? { type: 'button', onClick: () => onSelectPlayer(p) } : {})}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left text-xs ${
                  isActive ? 'bg-amber-400/10' : ''
                } ${onSelectPlayer ? 'hover:bg-slate-900/90 cursor-pointer' : ''}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-12 font-mono text-[11px] font-black text-amber-400 shrink-0">
                    #{p.lot_number || idx + 1}
                  </span>
                  <span className="font-bold text-white truncate">{p.name}</span>
                </div>
                <StatusTag player={p} isActive={isActive} />
              </RowTag>
            );
          })}
        </div>
      )}
    </div>
  );

  if (mode === 'modal') {
    if (!open) return null;
    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md max-h-[82dvh] flex flex-col rounded-3xl border border-slate-800 bg-[#131722] p-5 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3 shrink-0">
            <div className="flex items-center gap-2">
              <ListOrdered className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-lg font-black uppercase text-white">
                Drawn Players List ({drawn.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="overflow-y-auto pr-1">{listBody}</div>
        </div>
      </div>
    );
  }

  return listBody;
}
