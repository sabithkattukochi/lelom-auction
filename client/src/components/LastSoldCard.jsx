import { CheckCircle2, MapPin } from 'lucide-react';
import { formatMoney } from '../lib/format.js';
import { SafeImg } from './SafeImg.jsx';

/**
 * Displays the most recently sold auction player's summary (photo, lot #, name, role, team, and price).
 */
export function LastSoldCard({ player, currencySymbol = '₹', variant = 'banner', onClick }) {
  if (!player) return null;

  if (variant === 'pill') {
    return (
      <div className="hidden xl:flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs max-w-[340px]">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
        <span className="font-bold text-emerald-300 shrink-0">Last Sold:</span>
        <span className="font-black text-white truncate">
          #{player.lot_number} {player.name}
        </span>
        {player.sold_team_short || player.sold_team_name ? (
          <span className="text-[11px] font-bold text-amber-300 truncate shrink-0">
            → {player.sold_team_short || player.sold_team_name}
          </span>
        ) : null}
        <span className="font-black text-emerald-400 shrink-0">
          {formatMoney(player.sold_price, currencySymbol)}
        </span>
      </div>
    );
  }

  const isCompact = variant === 'compact';

  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-500/15 via-[#131722] to-[#131722] ${
        isCompact ? 'p-3' : 'p-3.5 sm:p-4'
      } flex items-center justify-between gap-3 shadow-lg ${onClick ? 'cursor-pointer hover:border-emerald-400 transition' : ''}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={`relative ${
            isCompact ? 'h-12 w-12' : 'h-14 w-14 sm:h-16 sm:w-16'
          } shrink-0 overflow-hidden rounded-xl bg-slate-950 p-0.5 border border-emerald-400/50`}
        >
          <SafeImg
            src={player.photo_url}
            alt={player.name}
            name={player.name}
            className="h-full w-full object-contain"
          />
          <span className="absolute top-0 right-0 rounded-bl bg-emerald-600 px-1 text-[9px] font-black text-white">
            #{player.lot_number}
          </span>
        </div>

        <div className="min-w-0">
          <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" /> Last Sold Player
          </div>
          <div className={`font-display ${isCompact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'} font-black uppercase text-white truncate leading-tight`}>
            {player.name}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-300">
            {player.category && (
              <span className="font-bold text-amber-300 uppercase">{player.category}</span>
            )}
            {player.place && (
              <span className="inline-flex items-center gap-0.5 text-slate-400 truncate">
                <MapPin className="h-2.5 w-2.5 text-amber-400 shrink-0" />
                {player.place}
              </span>
            )}
            {player.sold_team_name && (
              <span className="inline-flex items-center gap-1 font-bold text-emerald-300 truncate">
                • Sold to
                {player.sold_team_logo ? (
                  <img src={player.sold_team_logo} alt={player.sold_team_name} className="h-3.5 w-3.5 rounded object-cover" />
                ) : (
                  <span
                    className="h-2 w-2 rounded-full inline-block"
                    style={{ backgroundColor: player.sold_team_color || '#10b981' }}
                  />
                )}
                {player.sold_team_name}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="text-right shrink-0">
        <div className={`font-display ${isCompact ? 'text-xl' : 'text-xl sm:text-2xl'} font-black text-emerald-400`}>
          {formatMoney(player.sold_price, currencySymbol)}
        </div>
        <div className="text-[10px] font-bold uppercase text-slate-400">Final Bid</div>
      </div>
    </div>
  );
}
