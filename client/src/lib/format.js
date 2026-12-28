export function formatMoney(amount, symbol = '₹') {
  const num = Number(amount) || 0;
  const formatted = num.toLocaleString('en-IN');
  if (!symbol || symbol === 'PTS') {
    return `${formatted} PTS`;
  }
  return `${symbol}${formatted}`;
}

export function formatNumber(amount) {
  return (Number(amount) || 0).toLocaleString('en-IN');
}

export const SPORTS_LIST = [
  { key: 'cricket', label: 'Cricket' },
  { key: 'football', label: 'Football' },
  { key: 'volleyball', label: 'Volleyball' },
  { key: 'kabaddi', label: 'Kabaddi' },
  { key: 'basketball', label: 'Basketball' },
  { key: 'badminton', label: 'Badminton' },
];

export const SPORT_CATEGORIES = {
  cricket: ['BATTER', 'BOWLER', 'WK', 'ALLROUNDER', 'FIELDER'],
  football: ['FORWARD', 'MIDFIELDER', 'DEFENDER', 'GOALKEEPER'],
  volleyball: ['SETTER', 'OUTSIDE HITTER', 'MIDDLE BLOCKER', 'OPPOSITE', 'LIBERO'],
  kabaddi: ['RAIDER', 'DEFENDER', 'ALLROUNDER'],
  basketball: ['POINT GUARD', 'SHOOTING GUARD', 'SMALL FORWARD', 'POWER FORWARD', 'CENTER'],
  badminton: ['SINGLES', 'DOUBLES', 'MIXED DOUBLES'],
};

export const JERSEY_SIZES_LETTERS = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
export const JERSEY_SIZES_NUMERIC = ['36', '38', '40', '42', '44', '46', '48'];
export const JERSEY_SIZES = JERSEY_SIZES_LETTERS;

export function getJerseySizesForConfig(regConfig) {
  return regConfig?.standardFields?.jersey_size?.sizeMode === 'NUMERIC'
    ? JERSEY_SIZES_NUMERIC
    : JERSEY_SIZES_LETTERS;
}

export function getDefaultJerseySizeForConfig(regConfig) {
  return regConfig?.standardFields?.jersey_size?.sizeMode === 'NUMERIC' ? '40' : 'M';
}

export function getCategoriesForSport(sport) {
  return SPORT_CATEGORIES[String(sport || 'cricket').toLowerCase()] || SPORT_CATEGORIES.cricket;
}

export function getDefaultCategoryForSport(sport) {
  const categories = getCategoriesForSport(sport);
  if (categories.includes('ALLROUNDER')) return 'ALLROUNDER';
  return categories[0] || '';
}

export const ASSIGNED_ROLE_OPTIONS = [
  { value: 'ICON', label: 'Icon Player', shortLabel: 'Icon', hint: 'Assign as Team Icon & showcase photo' },
  { value: 'CAPTAIN', label: 'Captain', shortLabel: 'Captain', hint: 'Assign as Team Captain' },
  { value: 'VC', label: 'Vice Captain', shortLabel: 'VC', hint: 'Assign as Team Vice Captain' },
  { value: 'OWNER', label: 'Team Owner', shortLabel: 'Owner', hint: 'Sets team Owner name & photo' },
  { value: 'RETAINED', label: 'Retained / Direct', shortLabel: 'Retained', hint: 'Standard direct squad slot' },
];

const ASSIGNED_ROLE_META = {
  OWNER: { code: 'OWNER', badge: 'OWNER', cardLabel: 'Team Owner', eventBanner: 'ASSIGNED TEAM OWNER' },
  ICON: { code: 'ICON', badge: 'ICON', cardLabel: 'Icon Player', eventBanner: 'ASSIGNED TEAM ICON' },
  CAPTAIN: { code: 'CAPTAIN', badge: 'CAPTAIN', cardLabel: 'Team Captain', eventBanner: 'ASSIGNED TEAM CAPTAIN' },
  VC: { code: 'VC', badge: 'VC', cardLabel: 'Vice Captain', eventBanner: 'ASSIGNED VICE CAPTAIN' },
  RETAINED: { code: 'RETAINED', badge: 'RETAINED', cardLabel: 'Retained By', eventBanner: 'RETAINED BY FRANCHISE' },
};

export function getAssignedRoleMeta(assignedRole, isRetained = false) {
  const key = String(assignedRole || '').trim().toUpperCase();
  if (ASSIGNED_ROLE_META[key]) return ASSIGNED_ROLE_META[key];
  if (isRetained) return ASSIGNED_ROLE_META.RETAINED;
  return { code: '', badge: 'SOLD', cardLabel: 'Sold To', eventBanner: 'SOLD TO FRANCHISE' };
}

export function isGenuinePaidSale(player) {
  return Boolean(player && player.auction_status === 'SOLD' && Number(player.sold_price || 0) > 0);
}

export function isPreAssignedSlot(player) {
  return Boolean(player && player.auction_status === 'SOLD' && !(Number(player.sold_price || 0) > 0));
}

export function parseScheduleTimestampMs(raw) {
  const s = String(raw || '').trim();
  if (!s) return NaN;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (m && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) {
    const [, y, mo, d, hh = '00', mm = '00'] = m;
    return Date.parse(`${y}-${mo}-${d}T${hh}:${mm}:00+05:30`);
  }
  return Date.parse(s);
}

export function formatCountdownClock(targetMs, nowMs = Date.now()) {
  if (!Number.isFinite(targetMs) || targetMs <= nowMs) return '';
  const totalSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (days > 0) return `${days}d ${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
  return `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
}

export function resolveScheduleAndVenues(tournament) {
  if (!tournament) {
    return {
      auctionDateText: '',
      auctionVenue: '',
      auctionLine: '',
      tournamentDateText: '',
      tournamentVenue: '',
      tournamentLine: '',
    };
  }
  const code = String(tournament.code || '').trim().toUpperCase();
  const rawVenue = String(tournament.venue || '').trim();
  const normalizedVenue = rawVenue.toUpperCase() === 'FORT VIEW SUITS' ? 'Fort View Suits' : rawVenue;

  const auctionVenue = String(tournament.auction_venue || tournament.auctionVenue || normalizedVenue || '').trim();
  const tournamentVenue = String(
    tournament.tournament_venue ||
      tournament.tournamentVenue ||
      (code.startsWith('ABOVE40_KSD') ? 'Municipal Stadium, Vidyanagar' : normalizedVenue) ||
      ''
  ).trim();

  const rawAuctionDt = String(tournament.auction_date_time || '').trim();
  const auctionDateFormatted = rawAuctionDt ? `${formatScheduleDisplay(rawAuctionDt)} IST` : '';

  const rawTournamentDt = String(tournament.date_time || '').trim();
  let tournamentDateText = rawTournamentDt ? formatScheduleDisplay(rawTournamentDt, { includeTime: false }) : '';
  if (code.startsWith('ABOVE40_KSD') && rawTournamentDt.startsWith('2027-01-08')) {
    tournamentDateText = '8–10 Jan 2027';
  }

  const auctionLine = [auctionDateFormatted, auctionVenue].filter(Boolean).join(' — ');
  const tournamentLine = [tournamentDateText, tournamentVenue].filter(Boolean).join(' — ');
  return {
    auctionDateText: auctionDateFormatted,
    auctionVenue,
    auctionLine,
    tournamentDateText,
    tournamentVenue,
    tournamentLine,
  };
}

/**
 * Computes auto-fitted font size and 1-2 line layout so a long title renders
 * in full within maxWidth on a Canvas 2D context without truncation.
 */
export function layoutFittedCanvasText(
  ctx,
  rawText,
  maxWidth,
  { maxFont = 26, minFont = 13, weight = '900', family = 'Arial, sans-serif' } = {}
) {
  const text = String(rawText || '').trim();
  if (!text) return { lines: [''], fontSize: maxFont };

  for (let size = Math.floor(maxFont); size >= Math.floor(minFont); size -= 1) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) {
      return { lines: [text], fontSize: size };
    }
  }

  // Wrap cleanly into up to 2 lines at a fitted font size
  const words = text.split(/\s+/).filter(Boolean);
  for (let size = Math.floor(minFont); size >= Math.max(8, Math.floor(minFont * 0.7)); size -= 1) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (words.length >= 2) {
      let bestSplit = null;
      let bestMaxLineW = Infinity;
      for (let i = 1; i < words.length; i += 1) {
        const line1 = words.slice(0, i).join(' ');
        const line2 = words.slice(i).join(' ');
        const w1 = ctx.measureText(line1).width;
        const w2 = ctx.measureText(line2).width;
        const peak = Math.max(w1, w2);
        if (peak <= maxWidth && peak < bestMaxLineW) {
          bestMaxLineW = peak;
          bestSplit = [line1, line2];
        }
      }
      if (bestSplit) {
        return { lines: bestSplit, fontSize: size };
      }
    }
    if (ctx.measureText(text).width <= maxWidth) {
      return { lines: [text], fontSize: size };
    }
  }

  // Last-resort character split into 2 lines so nothing is clipped off-canvas
  const finalSize = Math.max(8, Math.floor(minFont * 0.7));
  ctx.font = `${weight} ${finalSize}px ${family}`;
  let cut = text.length;
  while (cut > 1 && ctx.measureText(text.slice(0, cut)).width > maxWidth) {
    cut -= 1;
  }
  return {
    lines: [text.slice(0, cut).trimEnd(), text.slice(cut).trimStart()].filter(Boolean),
    fontSize: finalSize,
  };
}

export function toDatetimeLocalValue(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDatetimeLocalValue(localVal) {
  const s = String(localVal || '').trim();
  if (!s) return '';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

export function formatScheduleDisplay(raw, { includeTime = true } = {}) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (m) {
    const [, y, mo, d, hh, mm] = m;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mon = months[Number(mo) - 1] || mo;
    const datePart = `${Number(d)} ${mon} ${y}`;
    if (!includeTime || hh === undefined) return datePart;
    const hNum = Number(hh);
    const ampm = hNum >= 12 ? 'PM' : 'AM';
    const h12 = hNum % 12 || 12;
    return `${datePart}, ${h12}:${mm} ${ampm}`;
  }
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      ...(includeTime ? { hour: 'numeric', minute: '2-digit' } : {}),
    });
  }
  return s;
}

const RESERVED_TOURNAMENT_SLUGS = new Set(['register', 'console', 'projector', 'join-panel', 'paddle']);

export function toTournamentSlug(name) {
  const base = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  if (!base) return '';
  return RESERVED_TOURNAMENT_SLUGS.has(base) ? `${base}-auction` : base;
}

export function buildTournamentPath(tournament, subPath = '', explicitKey = '') {
  const code = tournament?.code || '';
  if (!code) return '/';
  const slug = toTournamentSlug(tournament?.name);
  const cleanSub = subPath ? `/${String(subPath).replace(/^\/+/, '')}` : '';
  const visibility = String(tournament?.visibility || 'PUBLIC').toUpperCase();
  const keyParam = visibility === 'UNLISTED' && explicitKey ? `?key=${encodeURIComponent(explicitKey)}` : '';
  return slug ? `/t/${code}/${slug}${cleanSub}${keyParam}` : `/t/${code}${cleanSub}${keyParam}`;
}

export async function copyToClipboard(text) {
  const val = String(text ?? '');
  if (!val) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(val);
      return true;
    }
  } catch {
    // Fallback for iOS Safari / non-HTTPS contexts
  }
  try {
    const el = document.createElement('textarea');
    el.value = val;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.focus();
    el.select();
    el.setSelectionRange(0, val.length);
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch {
    return false;
  }
}
