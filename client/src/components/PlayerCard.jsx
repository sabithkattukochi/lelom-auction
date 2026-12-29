import { memo, useEffect, useState } from 'react';
import { CheckCircle2, MapPin, Zap, Clock, XCircle, Shirt, Crown } from 'lucide-react';
import { formatMoney, getAssignedRoleMeta, isPreAssignedSlot } from '../lib/format.js';
import { getLelomHomeQrDataUrl } from '../lib/lelomQr.js';
import { resolveCardTheme } from '../lib/themes.js';
import { SafeImg } from './SafeImg.jsx';

export const PlayerCard = memo(function PlayerCard({
  player,
  currencySymbol = '₹',
  variant = 'card',
  cardThemeKey = '',
  cardLayout = 'VERTICAL',
  eager = false,
  onClick,
}) {
  const isSold = player.auction_status === 'SOLD';
  const isPreAssigned = isPreAssignedSlot(player);
  const isPaidSold = isSold && !isPreAssigned;
  const roleMeta = getAssignedRoleMeta(player.assigned_role, player.is_retained);
  const preAssignedText =
    roleMeta.code === 'CAPTAIN'
      ? 'Captain Assigned'
      : roleMeta.code === 'ICON'
      ? 'Icon Assigned'
      : roleMeta.code === 'VC'
      ? 'VC Assigned'
      : roleMeta.code === 'OWNER'
      ? 'Owner Assigned'
      : 'Captain/Icon Assigned';
  const isUnsold = player.auction_status === 'UNSOLD';
  const theme = resolveCardTheme(cardThemeKey);
  const [lelomQr, setLelomQr] = useState('');

  useEffect(() => {
    if (variant !== 'card') return undefined;
    let active = true;
    getLelomHomeQrDataUrl().then((url) => {
      if (active && url) setLelomQr(url);
    });
    return () => {
      active = false;
    };
  }, [variant]);

  if (variant === 'list') {
    return (
      <div
        onClick={onClick}
        className={`flex items-center justify-between gap-3 rounded-2xl border p-3 hover:border-amber-400/50 transition cursor-pointer shadow-sm ${theme.surfaceClass}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-slate-700 p-0.5">
            <SafeImg src={player.photo_url} alt={player.name} name={player.name} className="h-full w-full object-contain" />
            <span className="absolute top-0 right-0 bg-rose-600 text-white text-[9px] font-bold px-1 rounded-bl">
              #{player.lot_number}
            </span>
          </div>
          <div className="min-w-0">
            <div className="font-bold text-white truncate tracking-wide">{player.name}</div>
            <div className={`flex items-center gap-2 text-xs font-semibold ${theme.badgeClass}`}>
              <span className="flex items-center gap-1"><Zap className="w-3 h-3" /> {player.category}</span>
              {player.place && <span className="text-slate-400 font-normal truncate">• {player.place}</span>}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          {isSold ? (
            <>
              <div className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                <CheckCircle2 className="w-3 h-3" />
                {player.sold_team_short || player.sold_team_name}
              </div>
              {isPaidSold ? (
                <div className="text-xs font-black text-amber-300 mt-0.5">{formatMoney(player.sold_price, currencySymbol)}</div>
              ) : (
                <div className="text-[10px] font-black uppercase text-amber-300 mt-0.5">{preAssignedText}</div>
              )}
            </>
          ) : isUnsold ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
              UNSOLD
            </span>
          ) : (
            <div className="text-right">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                YET TO CALL
              </span>
              <div className="text-[11px] text-slate-400 mt-0.5">Base {formatMoney(player.base_price, currencySymbol)}</div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'grid') {
    return (
      <div
        onClick={onClick}
        className={`relative overflow-hidden rounded-2xl border p-2.5 hover:border-amber-400/50 transition cursor-pointer shadow-md ${theme.surfaceClass}`}
      >
        <div className="relative aspect-[4/4.2] overflow-hidden rounded-xl bg-slate-950">
          <SafeImg src={player.photo_url} alt={player.name} name={player.name} eager={eager} className="h-full w-full object-contain" />
          <div className="absolute top-0 right-0 bg-rose-600 text-white text-[11px] font-extrabold px-2 py-0.5 rounded-bl-lg shadow">
            #{player.lot_number}
          </div>
          {isSold && (
            <div className={`absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-gradient-to-r ${theme.soldBannerClass} px-2.5 py-0.5 text-[10px] font-black text-white shadow-lg keep-white`}>
              <CheckCircle2 className="w-3 h-3" />
              <span className="truncate max-w-[105px]">
                {player.sold_team_short || player.sold_team_name}
                {isPreAssigned && roleMeta.code ? ` • ${roleMeta.badge}` : ''}
              </span>
            </div>
          )}
          {isUnsold && (
            <div className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-rose-600/90 px-2 py-0.5 text-[10px] font-extrabold text-white">
              UNSOLD
            </div>
          )}
          {player.place && (
            <div className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/75 backdrop-blur px-2 py-0.5 text-[10px] font-semibold text-slate-200 keep-white">
              <MapPin className="w-2.5 h-2.5 text-amber-400" />
              {player.place}
            </div>
          )}
        </div>
        <div className="mt-2.5 dashed-divider pt-2">
          <div className="font-extrabold text-sm text-white truncate tracking-wide">{player.name}</div>
          <div className="flex items-center justify-between mt-1">
            <span className={`inline-flex items-center gap-1 text-[11px] font-bold ${theme.badgeClass}`}>
              <Zap className="w-3 h-3" /> {player.category}
            </span>
            <span className={`text-[11px] font-black ${isPaidSold ? 'text-emerald-400' : isPreAssigned ? 'text-amber-300' : 'text-slate-200'}`}>
              {isPaidSold ? formatMoney(player.sold_price, currencySymbol) : isPreAssigned ? preAssignedText : formatMoney(player.base_price, currencySymbol)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const isHorizontal = String(cardLayout || 'VERTICAL').toUpperCase() === 'HORIZONTAL';
  const statusPill = isSold ? (
    <div className={`keep-white inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r ${theme.soldBannerClass} border border-amber-300/60 px-3 py-1 text-[11px] font-black uppercase tracking-wide text-white shadow`}>
      <Crown className="w-3.5 h-3.5 text-amber-200" />
      {isPreAssigned ? `${preAssignedText}: ${player.sold_team_name}` : `SOLD: ${player.sold_team_name}`}
    </div>
  ) : isUnsold ? (
    <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white shadow">
      <XCircle className="w-3.5 h-3.5" />
      UNSOLD
    </div>
  ) : (
    <div className="keep-white inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 border border-amber-400/40 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-300 shadow">
      <Clock className="w-3.5 h-3.5" />
      {player.auction_set ? player.auction_set : 'YET TO CALL'}
    </div>
  );

  const infoContent = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-xl font-black uppercase tracking-wide text-white leading-tight break-words">{player.name}</h3>
          <div className={`mt-1 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider ${theme.badgeClass}`}>
            <Zap className="w-3.5 h-3.5 fill-current shrink-0" />
            {player.category}
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {isPaidSold ? 'Sold Price' : isPreAssigned ? 'Assignment' : 'Base Price'}
          </div>
          <div className={`text-lg font-black ${isPaidSold ? 'text-emerald-400' : isPreAssigned ? 'text-amber-300' : 'text-slate-100'}`}>
            {isPaidSold
              ? formatMoney(player.sold_price, currencySymbol)
              : isPreAssigned
              ? preAssignedText
              : formatMoney(player.base_price, currencySymbol)}
          </div>
        </div>
      </div>

      {isSold && (
        <div className="mt-2.5 flex items-center justify-between rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs">
          <span className="font-bold uppercase tracking-wider text-emerald-300">
            {getAssignedRoleMeta(player.assigned_role, player.is_retained).cardLabel}
          </span>
          <span className="font-black uppercase text-white truncate ml-2">{player.sold_team_name}</span>
        </div>
      )}

      <div className="mt-2.5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          {(player.jersey_name || player.jersey_size) ? (
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Shirt className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="truncate">
                {player.jersey_name ? `${player.jersey_name} • ` : ''}
                Size: {player.jersey_size}
                {player.jersey_number ? ` • #${player.jersey_number}` : ''}
              </span>
            </div>
          ) : (
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              LELOM Official Player Card
            </div>
          )}
        </div>
        {lelomQr && (
          <div
            className="flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-900/80 px-2 py-1 shrink-0"
            title="Scan to open LELOM Home"
          >
            <span className="text-[9px] font-black uppercase tracking-wider text-amber-400">LELOM</span>
            <img src={lelomQr} alt="LELOM Home QR" className="h-8 w-8 rounded bg-white p-0.5" />
          </div>
        )}
      </div>
    </>
  );

  if (isHorizontal) {
    return (
      <div
        onClick={onClick}
        className={`relative overflow-hidden rounded-3xl border p-3.5 sm:p-4 shadow-2xl cursor-pointer hover:border-amber-400/50 transition ${theme.surfaceClass}`}
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
          <div className="rounded-xl bg-rose-600 px-3 py-0.5 text-xl sm:text-2xl font-black tracking-tight text-white shadow border border-amber-300/40">
            SL #{player.lot_number}
          </div>
          {statusPill}
        </div>

        <div className="flex flex-col sm:flex-row gap-4 items-stretch">
          <div className="sm:w-52 md:w-60 shrink-0 rounded-2xl bg-slate-950 p-1.5 flex items-center justify-center h-56 sm:h-auto min-h-[200px]">
            <SafeImg src={player.photo_url} alt={player.name} name={player.name} eager={eager} className="h-full w-full object-contain" />
          </div>

          <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
            {player.place && (
              <div>
                <div className="inline-flex items-center gap-1 rounded-full bg-black/40 border border-white/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-200">
                  <MapPin className="w-3 h-3 text-amber-400" />
                  {player.place}
                </div>
              </div>
            )}
            <div className="dashed-divider pt-2.5 flex-1 flex flex-col justify-between">
              {infoContent}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden rounded-3xl border p-3.5 shadow-2xl cursor-pointer hover:border-amber-400/50 transition ${theme.surfaceClass}`}
    >
      {/* Large Serial Number + Status strictly ABOVE photo so nothing covers the player image */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
        <div className="rounded-xl bg-rose-600 px-3 py-0.5 text-xl sm:text-2xl font-black tracking-tight text-white shadow border border-amber-300/40">
          SL #{player.lot_number}
        </div>
        {statusPill}
      </div>

      <div className="relative aspect-[4/4.2] max-h-72 w-full overflow-hidden rounded-2xl bg-slate-950">
        <SafeImg src={player.photo_url} alt={player.name} name={player.name} eager={eager} className="h-full w-full object-contain" />
      </div>

      {player.place && (
        <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-black/40 border border-white/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-200">
          <MapPin className="w-3 h-3 text-amber-400" />
          {player.place}
        </div>
      )}

      <div className="mt-4 dashed-divider pt-3.5 px-1">
        {infoContent}
      </div>
    </div>
  );
});
