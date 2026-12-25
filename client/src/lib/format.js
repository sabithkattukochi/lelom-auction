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
