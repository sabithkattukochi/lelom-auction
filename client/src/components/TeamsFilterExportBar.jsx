import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, FileSpreadsheet, FileText, ImageDown, RotateCcw, Search } from 'lucide-react';
import {
  downloadAllTeamsCsv,
  downloadAllTeamsExcel,
  downloadAllTeamsImage,
  downloadAllTeamsPdf,
} from '../lib/exportSquad.js';

/**
 * Shared filter/sort hook for the Teams tab so both public view and organiser console
 * filter and export identical team slices.
 */
export function useFilteredTeams(teams = []) {
  const [teamSearch, setTeamSearch] = useState('');
  const [teamStatus, setTeamStatus] = useState('ALL'); // ALL | NEEDS_PLAYERS | FULL | HAS_SPEND
  const [teamSort, setTeamSort] = useState('default'); // default | spent_desc | balance_desc | maxbid_desc | alpha

  const filteredTeams = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    let list = (teams || []).filter((tm) => {
      if (teamStatus === 'NEEDS_PLAYERS' && (tm.playersNeeded ?? 1) <= 0) return false;
      if (teamStatus === 'FULL' && (tm.playersNeeded ?? 1) > 0) return false;
      if (teamStatus === 'HAS_SPEND' && (tm.spent || 0) <= 0) return false;
      if (q) {
        return (
          String(tm.name || '').toLowerCase().includes(q) ||
          String(tm.short_name || '').toLowerCase().includes(q) ||
          String(tm.owner_name || '').toLowerCase().includes(q) ||
          String(tm.icon_name || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    if (teamSort === 'spent_desc') {
      list = [...list].sort((a, b) => (b.spent || 0) - (a.spent || 0));
    } else if (teamSort === 'balance_desc') {
      list = [...list].sort((a, b) => (b.remainingPurse || 0) - (a.remainingPurse || 0));
    } else if (teamSort === 'maxbid_desc') {
      list = [...list].sort((a, b) => (b.maxAllowedBid || 0) - (a.maxAllowedBid || 0));
    } else if (teamSort === 'alpha') {
      list = [...list].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    }
    return list;
  }, [teams, teamSearch, teamStatus, teamSort]);

  const hasFilters = Boolean(teamSearch.trim() || teamStatus !== 'ALL' || teamSort !== 'default');
  const filterLabel = [
    teamStatus === 'NEEDS_PLAYERS'
      ? 'Needs Players'
      : teamStatus === 'FULL'
        ? 'Squad Full'
        : teamStatus === 'HAS_SPEND'
          ? 'Has Spend'
          : '',
    teamSearch.trim() ? `Search: ${teamSearch.trim()}` : '',
    teamSort !== 'default' ? `Sort: ${teamSort.replace('_', ' ')}` : '',
  ]
    .filter(Boolean)
    .join(' • ');

  function resetFilters() {
    setTeamSearch('');
    setTeamStatus('ALL');
    setTeamSort('default');
  }

  return {
    teamSearch,
    setTeamSearch,
    teamStatus,
    setTeamStatus,
    teamSort,
    setTeamSort,
    filteredTeams,
    hasFilters,
    filterLabel,
    resetFilters,
  };
}

/**
 * Search, status, sort, and filtered PDF/Image/Excel/CSV export controls for Teams.
 */
export function TeamsFilterExportBar({
  tournament,
  filteredTeams = [],
  totalCount = 0,
  filterState,
  compact = false,
}) {
  const {
    teamSearch,
    setTeamSearch,
    teamStatus,
    setTeamStatus,
    teamSort,
    setTeamSort,
    hasFilters,
    filterLabel,
    resetFilters,
  } = filterState;

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#131722] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[150px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={teamSearch}
            onChange={(e) => setTeamSearch(e.target.value)}
            placeholder="Filter teams by name, owner, icon..."
            className="w-full rounded-xl border border-slate-800 bg-[#0d1018] pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
          />
        </div>

        <select
          value={teamStatus}
          onChange={(e) => setTeamStatus(e.target.value)}
          className="rounded-xl border border-slate-800 bg-[#0d1018] px-2.5 py-1.5 text-xs font-bold text-slate-200 focus:outline-none cursor-pointer"
        >
          <option value="ALL">All Teams ({totalCount})</option>
          <option value="NEEDS_PLAYERS">Needs Players</option>
          <option value="FULL">Squad Full</option>
          <option value="HAS_SPEND">Has Spend (&gt; 0)</option>
        </select>

        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-[#0d1018] px-2.5 py-1.5 text-xs">
          <ArrowUpDown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <select
            value={teamSort}
            onChange={(e) => setTeamSort(e.target.value)}
            className="bg-transparent text-xs font-bold text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="default" className="bg-[#0d1018]">Default Order</option>
            <option value="spent_desc" className="bg-[#0d1018]">Most Spent</option>
            <option value="balance_desc" className="bg-[#0d1018]">Highest Balance</option>
            <option value="maxbid_desc" className="bg-[#0d1018]">Highest Max Bid</option>
            <option value="alpha" className="bg-[#0d1018]">Name (A–Z)</option>
          </select>
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" /> Clear
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
        <span className="text-[11px] font-bold text-slate-400">
          {hasFilters ? (
            <>
              Filtered: <strong className="text-white">{filteredTeams.length}</strong> of {totalCount} teams
            </>
          ) : (
            <>Export {compact ? '' : 'Teams '}({filteredTeams.length} teams)</>
          )}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={filteredTeams.length === 0}
            onClick={() => downloadAllTeamsPdf(tournament, filteredTeams, { filterLabel })}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-40 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" /> PDF {hasFilters ? `(${filteredTeams.length})` : ''}
          </button>
          <button
            type="button"
            disabled={filteredTeams.length === 0}
            onClick={() => downloadAllTeamsImage(tournament, filteredTeams, { filterLabel })}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25 disabled:opacity-40 cursor-pointer"
          >
            <ImageDown className="h-3.5 w-3.5" /> Image {hasFilters ? `(${filteredTeams.length})` : ''}
          </button>
          <button
            type="button"
            disabled={filteredTeams.length === 0}
            onClick={() => downloadAllTeamsExcel(tournament, filteredTeams)}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
          </button>
          <button
            type="button"
            disabled={filteredTeams.length === 0}
            onClick={() => downloadAllTeamsCsv(tournament, filteredTeams)}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-amber-500/25 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
        </div>
      </div>
    </div>
  );
}
