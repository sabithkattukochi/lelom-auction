import { useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';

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

export function filterSponsorsForPlacement(tournament, placement) {
  const sponsors = Array.isArray(tournament?.sponsors) ? tournament.sponsors : [];
  if (sponsors.length === 0) return { mode: 'STATIC', items: [] };

  const cfg = tournament?.sponsor_config || { mode: 'STATIC', placements: ['INFO'] };
  const mode = String(cfg.mode || 'STATIC').toUpperCase() === 'DYNAMIC' ? 'DYNAMIC' : 'STATIC';
  const defaultPlacements = Array.isArray(cfg.placements) ? cfg.placements : ['INFO'];

  const items = sponsors.filter((sp) => {
    const targetPlacements =
      Array.isArray(sp?.placements) && sp.placements.length > 0 ? sp.placements : defaultPlacements;
    return targetPlacements.includes(placement);
  });

  return { mode, items };
}

function SponsorChip({ sponsor }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0d1018]/90 px-3 py-1.5 shrink-0">
      {sponsor.logo_url && (
        <img
          src={sponsor.logo_url}
          alt={sponsor.name}
          className="h-6 w-6 rounded-lg bg-white/95 object-contain p-0.5 shrink-0"
        />
      )}
      <div className="min-w-0 leading-tight">
        {sponsor.tier && (
          <div className="text-[9px] font-black uppercase tracking-wider text-amber-400 truncate">
            {sponsor.tier}
          </div>
        )}
        <div className="text-xs font-extrabold text-white truncate">{sponsor.name}</div>
      </div>
    </div>
  );
}

export function SponsorDisplay({
  tournament,
  placement,
  variant = 'strip', // 'strip' | 'grid' | 'mini'
  title = 'Tournament Sponsors',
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

  // Compact / strip / mini placements
  if (variant === 'strip' || variant === 'mini') {
    if (mode === 'DYNAMIC') {
      const loopItems = items.length === 1 ? [items[0], items[0], items[0], items[0]] : [...items, ...items];
      return (
        <div
          className={`overflow-hidden rounded-2xl border border-amber-400/25 bg-[#131722]/90 ${
            variant === 'mini' ? 'px-2.5 py-2' : 'px-3 py-2.5'
          } ${className}`}
        >
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300 shrink-0">
              <Sparkles className="h-2.5 w-2.5" /> Sponsors
            </span>
            <div className="flex-1 overflow-hidden">
              <div className="animate-sponsor-marquee gap-3">
                {loopItems.map((sp, i) => (
                  <SponsorChip key={`${sp.name}-${i}`} sponsor={sp} />
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`rounded-2xl border border-slate-800 bg-[#131722]/90 ${
          variant === 'mini' ? 'p-2.5' : 'p-3'
        } ${className}`}
      >
        <div className="mb-1.5 text-[9px] font-extrabold uppercase tracking-widest text-amber-400">
          {title}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {items.map((sp, i) => (
            <SponsorChip key={`${sp.name}-${i}`} sponsor={sp} />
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
          <h3 className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-300">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" /> {title}
          </h3>
          {items.length > 1 && (
            <div className="flex items-center gap-1">
              {items.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSpotlightIdx(idx)}
                  aria-label={`Show sponsor ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === spotlightIdx ? 'w-5 bg-amber-400' : 'w-1.5 bg-slate-700 hover:bg-slate-500'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Dynamic Spotlight Card */}
        <div
          key={`${active.name}-${spotlightIdx}`}
          className="rounded-3xl border border-amber-400/35 bg-gradient-to-r from-amber-500/10 via-[#131722] to-[#131722] p-5 flex items-center gap-4 shadow-xl transition-all"
        >
          {active.logo_url && (
            <img
              src={active.logo_url}
              alt={active.name}
              className="h-16 w-16 rounded-2xl bg-white p-1.5 object-contain shrink-0 border border-slate-700"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
              {active.tier || 'SPONSOR'}
            </div>
            <div className="font-display text-2xl font-black uppercase text-white truncate">
              {active.name}
            </div>
          </div>
        </div>

        {/* Continuous Marquee Strip below */}
        {items.length > 1 && (
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1018] px-3 py-2">
            <div className="animate-sponsor-marquee gap-3">
              {[...items, ...items].map((sp, i) => (
                <SponsorChip key={`${sp.name}-m-${i}`} sponsor={sp} />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-300">
        {title}
      </h3>
      <div className="grid grid-cols-2 gap-3">
        {items.map((sp, i) => (
          <div key={i} className="rounded-2xl border border-slate-800 bg-[#131722] p-4 text-center">
            <div className="text-[10px] font-bold uppercase text-amber-400 mb-2">{sp.tier || 'SPONSOR'}</div>
            {sp.logo_url && <img src={sp.logo_url} alt={sp.name} className="mx-auto h-14 object-contain mb-2 bg-white/95 rounded-xl p-1" />}
            <div className="text-sm font-extrabold text-white">{sp.name}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
