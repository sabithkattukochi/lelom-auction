import { useEffect, useMemo, useState } from 'react';
import { Award, Crown, Sparkles } from 'lucide-react';

export const SPONSOR_PLACEMENTS = [
  { key: 'INFO', label: 'Info Tab' },
  { key: 'LIVE_TOP', label: 'Live View (Top)' },
  { key: 'LIVE_BOTTOM', label: 'Live View (Bottom)' },
  { key: 'PROJECTOR', label: 'Projector Screen' },
  { key: 'PLAYERS', label: 'Players Tab' },
  { key: 'TEAMS', label: 'Teams Tab' },
  { key: 'REGISTRATION', label: 'Registration Page' },
  { key: 'HOME', label: 'Home Card' },
];

function isFeaturedTier(tier) {
  const t = String(tier || '').toUpperCase();
  return t.includes('TITLE') || t.includes('MAIN') || t.includes('PRESENT') || t.includes('POWER') || t.includes('GOLD');
}

export function filterSponsorsForPlacement(tournament, placement) {
  const sponsors = Array.isArray(tournament?.sponsors) ? tournament.sponsors : [];
  if (sponsors.length === 0) return { mode: 'STATIC', items: [] };

  const targetKey = String(placement || '').toUpperCase().trim();
  const cfg = tournament?.sponsor_config || { mode: 'STATIC', placements: ['INFO'] };
  const mode = String(cfg.mode || 'STATIC').toUpperCase() === 'DYNAMIC' ? 'DYNAMIC' : 'STATIC';
  const defaultPlacements = Array.isArray(cfg.placements)
    ? cfg.placements.map((p) => String(p || '').toUpperCase().trim()).filter(Boolean)
    : ['INFO'];

  const items = sponsors.filter((sp) => {
    const customPlacements = Array.isArray(sp?.placements)
      ? sp.placements.map((p) => String(p || '').toUpperCase().trim()).filter(Boolean)
      : [];
    const targetPlacements = customPlacements.length > 0 ? customPlacements : defaultPlacements;
    return targetPlacements.includes(targetKey);
  });

  return { mode, items };
}

function SponsorChip({ sponsor, compact = false }) {
  const featured = isFeaturedTier(sponsor?.tier);
  return (
    <div
      className={`inline-flex items-center gap-2.5 rounded-xl border shrink-0 transition shadow-sm ${
        featured
          ? 'border-amber-400/50 bg-gradient-to-r from-amber-500/15 via-[#131722] to-[#131722]'
          : 'border-slate-700/80 bg-[#0d1018]/95'
      } ${compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2'}`}
    >
      {sponsor.logo_url ? (
        <div
          className={`flex items-center justify-center rounded-lg bg-white shadow-sm ring-1 ring-black/10 shrink-0 ${
            compact ? 'h-7 w-7 p-0.5' : 'h-9 w-9 p-1'
          }`}
        >
          <img
            src={sponsor.logo_url}
            alt={sponsor.name}
            className="h-full w-full object-contain"
          />
        </div>
      ) : (
        <div
          className={`flex items-center justify-center rounded-lg bg-amber-400/15 border border-amber-400/35 text-amber-400 shrink-0 ${
            compact ? 'h-7 w-7' : 'h-9 w-9'
          }`}
        >
          {featured ? <Crown className="h-3.5 w-3.5" /> : <Award className="h-3.5 w-3.5" />}
        </div>
      )}
      <div className="min-w-0 leading-tight">
        {sponsor.tier && (
          <div className="text-[9px] font-black uppercase tracking-widest text-amber-400 truncate max-w-[140px]">
            {sponsor.tier}
          </div>
        )}
        <div className={`font-extrabold text-white truncate max-w-[170px] ${compact ? 'text-[11px]' : 'text-xs sm:text-sm'}`}>
          {sponsor.name}
        </div>
      </div>
    </div>
  );
}

export function SponsorDisplay({
  tournament,
  placement,
  variant = 'strip', // 'strip' | 'grid' | 'mini'
  title = 'Official Sponsors',
  className = '',
}) {
  const { mode, items } = useMemo(
    () => filterSponsorsForPlacement(tournament, placement),
    [tournament, placement]
  );

  const [spotlightIdx, setSpotlightIdx] = useState(0);

  useEffect(() => {
    setSpotlightIdx(0);
    if (mode !== 'DYNAMIC' || items.length <= 1) return undefined;
    const id = setInterval(() => {
      setSpotlightIdx((idx) => (idx + 1) % items.length);
    }, 3500);
    return () => clearInterval(id);
  }, [mode, items.length]);

  if (items.length === 0) return null;

  // Build enough seamless copies so wide laptop/projector screens never show blank gaps in marquee mode
  const marqueeLoop = (() => {
    if (mode !== 'DYNAMIC') return items;
    const unit = [...items];
    while (unit.length < 6) unit.push(...items);
    return [...unit, ...unit];
  })();

  // Compact / strip / mini placements
  if (variant === 'strip' || variant === 'mini') {
    const isMini = variant === 'mini';
    if (mode === 'DYNAMIC') {
      return (
        <div
          className={`overflow-hidden rounded-2xl border border-amber-400/35 bg-gradient-to-r from-amber-500/10 via-[#131722] to-[#131722] shadow-md ${
            isMini ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
          } ${className}`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-amber-300 shrink-0">
              <Sparkles className="h-2.5 w-2.5" /> {isMini ? 'Sponsors' : 'Powered By'}
            </span>
            <div className="flex-1 overflow-hidden">
              <div className="animate-sponsor-marquee gap-2.5 sm:gap-3">
                {marqueeLoop.map((sp, i) => (
                  <SponsorChip key={`${sp.name}-${i}`} sponsor={sp} compact={isMini} />
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`rounded-2xl border border-amber-400/25 bg-gradient-to-br from-[#131722] via-[#131722] to-amber-500/5 shadow-md ${
          isMini ? 'p-2.5' : 'p-3.5'
        } ${className}`}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-400">
            <Sparkles className="h-3 w-3" /> {title}
          </span>
          <span className="text-[10px] font-bold text-slate-400">{items.length} Partner{items.length > 1 ? 's' : ''}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {items.map((sp, i) => (
            <SponsorChip key={`${sp.name}-${i}`} sponsor={sp} compact={isMini} />
          ))}
        </div>
      </div>
    );
  }

  // Grid / full showcase placement
  if (mode === 'DYNAMIC') {
    const active = items[spotlightIdx % items.length] || items[0];
    return (
      <div className={`space-y-3 ${className}`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-amber-300">
            <Sparkles className="h-4 w-4 text-amber-400" /> {title}
          </h3>
          {items.length > 1 && (
            <div className="flex items-center gap-1.5">
              {items.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSpotlightIdx(idx)}
                  aria-label={`Show sponsor ${idx + 1}`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    idx === spotlightIdx ? 'w-6 bg-amber-400' : 'w-2 bg-slate-700 hover:bg-slate-500'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Dynamic Spotlight Card */}
        <div
          key={`${active.name}-${spotlightIdx}`}
          className="relative overflow-hidden rounded-3xl border border-amber-400/45 bg-gradient-to-br from-amber-500/15 via-[#131722] to-[#0f1420] p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-4 sm:gap-5 shadow-2xl transition-all text-center sm:text-left"
        >
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-amber-400/10 blur-2xl" />
          {active.logo_url ? (
            <div className="flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-2xl bg-white p-2 shadow-xl ring-2 ring-amber-400/40 shrink-0">
              <img
                src={active.logo_url}
                alt={active.name}
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div className="flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-2xl bg-amber-400/15 border border-amber-400/40 text-amber-400 shrink-0">
              <Crown className="h-9 w-9" />
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
              {active.tier || 'OFFICIAL SPONSOR'}
            </span>
            <div className="font-display text-2xl sm:text-3xl font-black uppercase tracking-wide text-white break-words">
              {active.name}
            </div>
          </div>
        </div>

        {/* Continuous Marquee Strip below */}
        {items.length > 1 && (
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1018] px-3 py-2.5">
            <div className="animate-sponsor-marquee gap-3">
              {marqueeLoop.map((sp, i) => (
                <SponsorChip key={`${sp.name}-m-${i}`} sponsor={sp} />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`rounded-3xl border border-amber-400/25 bg-gradient-to-b from-[#131722] to-[#0e121c] p-4 sm:p-5 shadow-xl space-y-4 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-amber-400">Powered By</div>
            <h3 className="font-display text-lg font-black uppercase tracking-wide text-white leading-none">
              {title}
            </h3>
          </div>
        </div>
        <span className="rounded-full border border-slate-700 bg-slate-900/80 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-300">
          {items.length} Partner{items.length > 1 ? 's' : ''}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {items.map((sp, i) => {
          const featured = isFeaturedTier(sp.tier);
          const spanFull = featured && items.length > 1 && i === 0 && items.length % 2 === 1;
          return (
            <div
              key={`${sp.name}-${i}`}
              className={`group relative overflow-hidden rounded-2xl border p-4 transition hover:-translate-y-0.5 ${
                featured
                  ? 'border-amber-400/45 bg-gradient-to-br from-amber-500/12 via-[#151b29] to-[#111520] shadow-lg'
                  : 'border-slate-800 bg-[#0d1018]/90 hover:border-amber-400/40'
              } ${spanFull ? 'sm:col-span-2' : ''}`}
            >
              <div className="flex flex-col items-center text-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest ${
                    featured
                      ? 'bg-amber-400 text-slate-950'
                      : 'border border-amber-400/30 bg-amber-400/10 text-amber-300'
                  }`}
                >
                  {featured && <Crown className="h-2.5 w-2.5" />}
                  {sp.tier || 'SPONSOR'}
                </span>

                {sp.logo_url ? (
                  <div className="flex h-20 w-full max-w-[160px] items-center justify-center rounded-2xl bg-white p-2 shadow-md ring-1 ring-black/10">
                    <img
                      src={sp.logo_url}
                      alt={sp.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-400/10 border border-amber-400/25 text-amber-400">
                    <Award className="h-7 w-7" />
                  </div>
                )}

                <div className="font-display text-lg font-black uppercase tracking-wide text-white break-words">
                  {sp.name}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
