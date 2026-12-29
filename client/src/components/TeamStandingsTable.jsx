import { Fragment, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  ImageDown,
  MapPin,
  Pencil,
  Shirt,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { formatMoney, getAssignedRoleMeta } from '../lib/format.js';
import { downloadTeamCsv, downloadTeamExcel, downloadTeamImage, downloadTeamPdf } from '../lib/exportSquad.js';
import { resolveCardTheme } from '../lib/themes.js';

export function TeamStandingsTable({
  tournament,
  teams = [],
  onSelectPlayer = null,
  onEditTeam = null,
  showExports = true,
  cardThemeKey = '',
}) {
  const [expandedTeamId, setExpandedTeamId] = useState(null);
  const currency = tournament?.currency_symbol || '₹';
  const cardTheme = resolveCardTheme(cardThemeKey || tournament?.card_theme);

  if (!teams || teams.length === 0) {
    return null;
  }

  return (
    <div className={`rounded-3xl border overflow-hidden shadow-xl ${cardTheme.surfaceClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-slate-800/80 bg-black/20">
        <div>
          <h3 className="font-display text-lg sm:text-xl font-black uppercase tracking-wide text-white flex items-center gap-2">
            <Users className="h-4 w-4 text-amber-400" />
            Team-Wise Purse &amp; Squad Table
          </h3>
          <p className="text-[11px] text-slate-400">
            Tap any team to expand full squad &amp; money details
          </p>
        </div>
        <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-black uppercase text-amber-300">
          {teams.length} Teams
        </span>
      </div>

      {/* Mobile-first Responsive Cards (< md) so Balance & Max Bid are never clipped */}
      <div className="md:hidden divide-y divide-slate-800/70">
        {teams.map((tm) => {
          const isOpen = expandedTeamId === tm.id;
          const isLeading = tournament?.leading_team_id === tm.id;
          const spentPct = tm.budget > 0 ? Math.min(100, Math.round((tm.spent / tm.budget) * 100)) : 0;

          return (
            <div key={tm.id} className={isOpen ? 'bg-amber-400/10' : isLeading ? 'bg-emerald-500/10' : ''}>
              <button
                type="button"
                onClick={() => setExpandedTeamId(isOpen ? null : tm.id)}
                className="w-full p-3.5 text-left space-y-2.5 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {tm.logo_url ? (
                      <img
                        src={tm.logo_url}
                        alt={tm.name}
                        className="h-9 w-9 rounded-xl object-cover border border-slate-700 shrink-0 bg-slate-950"
                      />
                    ) : (
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-black text-white shadow"
                        style={{ backgroundColor: tm.color || '#eab308' }}
                      >
                        {tm.short_name || tm.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-white truncate">{tm.name}</div>
                      <div className="text-[11px] text-slate-400">
                        Squad {tm.playersCount}/{tm.maxSquad}
                        {tm.playersNeeded === 0 ? ' • FULL' : ` • Needs ${tm.playersNeeded}`}
                      </div>
                    </div>
                  </div>
                  <span className="text-slate-400 shrink-0">
                    {isOpen ? <ChevronDown className="h-4 w-4 text-amber-400" /> : <ChevronRight className="h-4 w-4" />}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800/80 bg-[#0d1018] p-2 text-center text-[11px]">
                  <div>
                    <div className="text-[9px] font-bold uppercase text-slate-400">Spent</div>
                    <div className="font-bold text-rose-300 truncate">{formatMoney(tm.spent, currency)}</div>
                  </div>
                  <div>
                    <div className="text-[9px] font-bold uppercase text-slate-400">Balance</div>
                    <div className="font-black text-emerald-400 truncate">{formatMoney(tm.remainingPurse, currency)}</div>
                  </div>
                  <div>
                    <div className="text-[9px] font-bold uppercase text-slate-400">Max Bid</div>
                    <div className="font-black text-amber-300 truncate">{formatMoney(tm.maxAllowedBid, currency)}</div>
                  </div>
                </div>
              </button>

              {isOpen && (
                <div className="px-3.5 pb-3.5">
                  <div className="rounded-2xl border border-slate-700/80 bg-[#0d1018] p-3 space-y-2.5 text-xs">
                    <div className="flex justify-between text-[11px] font-bold">
                      <span className="text-slate-400">Purse Used: {spentPct}%</span>
                      <span className="text-emerald-400">Left {formatMoney(tm.remainingPurse, currency)}</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400"
                        style={{ width: `${spentPct}%` }}
                      />
                    </div>
                    {(showExports || onEditTeam) && (
                      <div className="flex flex-wrap gap-1.5">
                        {onEditTeam && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditTeam(tm);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 text-[10px] font-black text-amber-300 cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" /> Edit Team
                          </button>
                        )}
                        {showExports && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadTeamExcel(tournament, tm);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-emerald-300 cursor-pointer"
                            >
                              <FileSpreadsheet className="h-3 w-3" /> Excel
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadTeamCsv(tournament, tm);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-amber-300 cursor-pointer"
                            >
                              <Download className="h-3 w-3" /> CSV
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadTeamImage(tournament, tm);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-sky-300 cursor-pointer"
                            >
                              <ImageDown className="h-3 w-3" /> Squad PNG
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadTeamPdf(tournament, tm);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-rose-300 cursor-pointer"
                            >
                              <FileText className="h-3 w-3" /> Squad PDF
                            </button>
                          </>
                        )}
                      </div>
                    )}
                    {tm.squad && tm.squad.length > 0 ? (
                      <div className="space-y-1.5 pt-1">
                        {tm.squad.map((p, idx) => {
                          const roleMeta = getAssignedRoleMeta(p.assigned_role, p.is_retained);
                          return (
                            <div
                              key={p.id}
                              onClick={() => onSelectPlayer && onSelectPlayer(p)}
                              className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#131722] p-2 cursor-pointer"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-[10px] font-black text-slate-400">#{p.lot_number}</span>
                                <span className="font-bold text-white truncate">{idx + 1}. {p.name}</span>
                                {roleMeta.code && (
                                  <span className="rounded bg-amber-400/20 border border-amber-400/40 px-1.5 py-0.5 text-[9px] font-black text-amber-300 shrink-0">
                                    {roleMeta.badge}
                                  </span>
                                )}
                              </div>
                              <span className="font-black text-emerald-400 shrink-0">
                                {Number(p.sold_price || 0) > 0 ? formatMoney(p.sold_price, currency) : roleMeta.badge || 'Assigned'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-2 text-center text-[11px] text-slate-400">No players bought yet.</div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop Table (md+) with visible horizontal scroll hint if constrained */}
      <div className="hidden md:block">
        <div className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800/60 lg:hidden">
          Swipe horizontally to view Balance &amp; Max Bid →
        </div>
        <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-800/90 bg-black/30 text-[10px] font-black uppercase tracking-wider text-slate-400">
              <th className="py-3 pl-4 pr-2">Team</th>
              <th className="py-3 px-2 text-center">Acquired</th>
              <th className="py-3 px-2 text-center">Needed</th>
              <th className="py-3 px-2 text-right">Spent</th>
              <th className="py-3 px-2 text-right">Balance</th>
              <th className="py-3 pl-2 pr-4 text-right">Max Bid</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {teams.map((tm) => {
              const isOpen = expandedTeamId === tm.id;
              const isLeading = tournament?.leading_team_id === tm.id;
              const spentPct = tm.budget > 0 ? Math.min(100, Math.round((tm.spent / tm.budget) * 100)) : 0;

              return (
                <Fragment key={tm.id}>
                  <tr
                    onClick={() => setExpandedTeamId(isOpen ? null : tm.id)}
                    className={`cursor-pointer transition ${
                      isOpen
                        ? 'bg-amber-400/10'
                        : isLeading
                        ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="py-3 pl-4 pr-2">
                      <div className="flex items-center gap-2.5 min-w-[155px]">
                        <span className="text-slate-400 shrink-0">
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4 text-amber-400" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </span>
                        {tm.logo_url ? (
                          <img
                            src={tm.logo_url}
                            alt={tm.name}
                            className="h-9 w-9 rounded-xl object-cover border border-slate-700 shrink-0 bg-slate-950"
                          />
                        ) : (
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-black text-white shadow"
                            style={{ backgroundColor: tm.color || '#eab308' }}
                          >
                            {tm.short_name || tm.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-extrabold text-white truncate flex items-center gap-1.5">
                            <span>{tm.name}</span>
                            {tm.short_name && (
                              <span className="hidden sm:inline rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-300">
                                {tm.short_name}
                              </span>
                            )}
                          </div>
                          {tm.icon_name && (
                            <div className="text-[10px] font-semibold text-amber-300 truncate flex items-center gap-1">
                              <Crown className="h-2.5 w-2.5 shrink-0" /> {tm.icon_name}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-2 text-center font-black text-white whitespace-nowrap">
                      {tm.playersCount}
                      <span className="text-slate-400 font-semibold">/{tm.maxSquad}</span>
                    </td>

                    <td className="py-3 px-2 text-center whitespace-nowrap">
                      {tm.playersNeeded === 0 ? (
                        <span className="inline-block rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                          FULL
                        </span>
                      ) : (
                        <span className="inline-block rounded-full bg-amber-400/15 border border-amber-400/35 px-2 py-0.5 text-[10px] font-black text-amber-300">
                          {tm.playersNeeded}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-2 text-right font-bold text-rose-300 whitespace-nowrap">
                      {formatMoney(tm.spent, currency)}
                    </td>

                    <td className="py-3 px-2 text-right font-black text-emerald-400 whitespace-nowrap">
                      {formatMoney(tm.remainingPurse, currency)}
                    </td>

                    <td className="py-3 pl-2 pr-4 text-right font-black text-amber-300 whitespace-nowrap">
                      {formatMoney(tm.maxAllowedBid, currency)}
                    </td>
                  </tr>

                  {isOpen && (
                    <tr className="bg-black/35">
                      <td colSpan={6} className="p-3 sm:p-4">
                        <div className="rounded-2xl border border-slate-700/80 bg-[#0d1018] p-3.5 sm:p-4 space-y-3">
                          {/* Team Header & Financials Summary */}
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                            <div className="flex flex-wrap items-center gap-3">
                              {tm.logo_url && (
                                <img
                                  src={tm.logo_url}
                                  alt={tm.name}
                                  className="h-12 w-12 rounded-2xl object-cover border border-slate-700"
                                />
                              )}
                              <div>
                                <div className="font-display text-xl font-black uppercase text-white">
                                  {tm.name}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                                  {tm.owner_name && (
                                    <span>
                                      Owner: <strong className="text-slate-200">{tm.owner_name}</strong>
                                    </span>
                                  )}
                                  {tm.co_owner_name && (
                                    <span>
                                      Co-Owner: <strong className="text-slate-200">{tm.co_owner_name}</strong>
                                    </span>
                                  )}
                                  {tm.sponsor_name && (
                                    <span>
                                      Sponsor: <strong className="text-amber-300">{tm.sponsor_name}</strong>
                                    </span>
                                  )}
                                  {tm.icon_name && (
                                    <span>
                                      Icon/Capt: <strong className="text-amber-300">{tm.icon_name}</strong>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {(showExports || onEditTeam) && (
                              <div className="flex flex-wrap gap-1.5">
                                {onEditTeam && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onEditTeam(tm);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-[10px] font-black text-amber-300 hover:bg-amber-400/25 cursor-pointer"
                                  >
                                    <Pencil className="h-3 w-3" /> Edit Team
                                  </button>
                                )}
                                {showExports && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        downloadTeamExcel(tournament, tm);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-emerald-300 hover:border-emerald-400 cursor-pointer"
                                    >
                                      <FileSpreadsheet className="h-3 w-3" /> Excel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        downloadTeamCsv(tournament, tm);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-amber-300 hover:border-amber-400 cursor-pointer"
                                    >
                                      <Download className="h-3 w-3" /> CSV
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        downloadTeamImage(tournament, tm);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-sky-300 hover:border-sky-400 cursor-pointer"
                                    >
                                      <ImageDown className="h-3 w-3" /> Squad PNG
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        downloadTeamPdf(tournament, tm);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-rose-300 hover:border-rose-400 cursor-pointer"
                                    >
                                      <FileText className="h-3 w-3" /> Squad PDF
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Purse Bar & Category Counts */}
                          <div className="grid sm:grid-cols-2 gap-3 items-center">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] font-bold">
                                <span className="text-slate-400 inline-flex items-center gap-1">
                                  <Wallet className="h-3 w-3 text-emerald-400" />
                                  Purse Used: {spentPct}% ({formatMoney(tm.spent, currency)} / {formatMoney(tm.budget, currency)})
                                </span>
                                <span className="text-emerald-400">
                                  Left {formatMoney(tm.remainingPurse, currency)}
                                </span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                                  style={{ width: `${spentPct}%` }}
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-1.5 sm:justify-end">
                              {tm.roleBreakdown && Object.keys(tm.roleBreakdown).length > 0 ? (
                                Object.entries(tm.roleBreakdown).map(([role, cnt]) => (
                                  <span
                                    key={role}
                                    className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[10px] font-bold text-slate-300"
                                  >
                                    {role}: <strong className="text-amber-300">{cnt}</strong>
                                  </span>
                                ))
                              ) : (
                                <span className="text-[11px] text-slate-500">No role breakdown yet</span>
                              )}
                            </div>
                          </div>

                          {/* Players Bought Table */}
                          {tm.squad && tm.squad.length > 0 ? (
                            <div className="space-y-2">
                              <div className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                                Players Bought ({tm.squad.length})
                              </div>
                              <div className="grid sm:grid-cols-2 gap-2">
                                {tm.squad.map((p, idx) => {
                                  const roleMeta = getAssignedRoleMeta(p.assigned_role, p.is_retained);
                                  return (
                                  <div
                                    key={p.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (onSelectPlayer) onSelectPlayer(p);
                                    }}
                                    className={`flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#131722] p-2.5 ${
                                      onSelectPlayer ? 'hover:border-amber-400/50 cursor-pointer transition' : ''
                                    }`}
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <span className="text-[10px] font-black text-slate-500 w-4 shrink-0">
                                        {idx + 1}.
                                      </span>
                                      <img
                                        src={p.photo_url}
                                        alt={p.name}
                                        className="h-12 w-12 rounded-lg object-contain bg-slate-950 p-0.5 border border-slate-700 shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <span className="rounded bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-black text-white shrink-0">
                                            #{p.lot_number}
                                          </span>
                                          <span className="font-extrabold text-white truncate">{p.name}</span>
                                          {roleMeta.code && (
                                            <span className="rounded bg-amber-400/20 border border-amber-400/40 px-1.5 py-0.5 text-[9px] font-black text-amber-300 shrink-0">
                                              {roleMeta.badge}
                                            </span>
                                          )}
                                        </div>
                                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] text-amber-300 font-bold">
                                          <span className="inline-flex items-center gap-0.5">
                                            <Zap className="h-2.5 w-2.5" /> {p.category}
                                          </span>
                                          {p.place && (
                                            <span className="text-slate-400 font-normal inline-flex items-center gap-0.5">
                                              <MapPin className="h-2.5 w-2.5" /> {p.place}
                                            </span>
                                          )}
                                          {p.jersey_size && (
                                            <span className="text-slate-400 font-normal inline-flex items-center gap-0.5">
                                              <Shirt className="h-2.5 w-2.5" /> {p.jersey_size}
                                              {p.jersey_number ? ` #${p.jersey_number}` : ''}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    <div className="text-right shrink-0">
                                      <div className="text-[9px] font-bold uppercase text-slate-400">
                                        {roleMeta.code ? roleMeta.badge : 'Sold Price'}
                                      </div>
                                      <div className="text-sm font-black text-emerald-400">
                                        {Number(p.sold_price || 0) > 0 ? formatMoney(p.sold_price, currency) : roleMeta.badge || 'Assigned'}
                                      </div>
                                      <div className="text-[9px] text-slate-500">
                                        Base {formatMoney(p.base_price, currency)}
                                      </div>
                                    </div>
                                  </div>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-xl border border-slate-800/70 bg-black/20 p-4 text-center text-xs text-slate-400">
                              No players bought by {tm.name} yet. Max allowed opening bid: <strong className="text-amber-300">{formatMoney(tm.maxAllowedBid, currency)}</strong>.
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}
