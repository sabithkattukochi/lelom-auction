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

export const JERSEY_SIZES = ['Small', 'Medium', 'Large', 'XL', 'XXL', 'XXXL'];

export function getCategoriesForSport(sport) {
  return SPORT_CATEGORIES[String(sport || 'cricket').toLowerCase()] || SPORT_CATEGORIES.cricket;
}
