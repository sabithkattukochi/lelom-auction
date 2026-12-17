/**
 * Pure auction calculations and validation rules shared across REST, WebSocket, and tests.
 */

export function computeTeamFinancials(tournament, team, soldPlayersForTeam) {
  const spent = soldPlayersForTeam.reduce((sum, p) => sum + (Number(p.sold_price) || 0), 0);
  const playersCount = soldPlayersForTeam.length;
  const remainingPurse = Math.max(0, (Number(team.budget) || 0) - spent);
  const maxSquad = Number(tournament.max_squad_size) || 10;
  const minSquad = Math.min(maxSquad, Number(tournament.min_squad_size) || maxSquad);
  const baseBid = Number(tournament.base_bid) || 0;

  const isSquadFull = playersCount >= maxSquad;
  const playersNeeded = Math.max(0, maxSquad - playersCount);
  const remainingSlotsAfterThis = Math.max(0, playersNeeded - 1);
  const reservedForRemainingSlots = isSquadFull ? 0 : remainingSlotsAfterThis * baseBid;
  const maxAllowedBid = isSquadFull ? 0 : Math.max(0, remainingPurse - reservedForRemainingSlots);

  const roleBreakdown = {};
  for (const p of soldPlayersForTeam) {
    const cat = String(p.category || 'OTHER').trim().toUpperCase() || 'OTHER';
    roleBreakdown[cat] = (roleBreakdown[cat] || 0) + 1;
  }

  return {
    teamId: team.id,
    spent,
    remainingPurse,
    playersCount,
    maxSquad,
    minSquad,
    playersNeeded,
    isSquadFull,
    reservedForRemainingSlots,
    maxAllowedBid,
    roleBreakdown,
  };
}

/**
 * Identify duplicate phone numbers and duplicate non-NIL jersey numbers
 * among non-rejected tournament players.
 */
export function findPlayerConflicts(players) {
  const phoneCounts = new Map();
  const jerseyCounts = new Map();

  for (const p of players || []) {
    if (p.approval_status === 'REJECTED') continue;
    const cleanPhone = String(p.phone || '').replace(/[\s\-()]/g, '');
    if (cleanPhone) {
      phoneCounts.set(cleanPhone, (phoneCounts.get(cleanPhone) || 0) + 1);
    }
    const cleanJersey = String(p.jersey_number || '').trim().toUpperCase();
    if (cleanJersey && cleanJersey !== 'NIL' && cleanJersey !== 'N/A' && cleanJersey !== '-') {
      jerseyCounts.set(cleanJersey, (jerseyCounts.get(cleanJersey) || 0) + 1);
    }
  }

  const duplicatePhones = new Set();
  for (const [k, count] of phoneCounts) {
    if (count > 1) duplicatePhones.add(k);
  }
  const duplicateJerseys = new Set();
  for (const [k, count] of jerseyCounts) {
    if (count > 1) duplicateJerseys.add(k);
  }

  return { duplicatePhones, duplicateJerseys };
}

export function getBidIncrementForAmount(tournament, currentBid) {
  if (tournament.increment_rules_json) {
    try {
      const rules = JSON.parse(tournament.increment_rules_json);
      if (Array.isArray(rules) && rules.length > 0) {
        for (const rule of rules) {
          if (rule.upTo == null || currentBid < Number(rule.upTo)) {
            return Number(rule.step) || Number(tournament.bid_increment) || 1000;
          }
        }
      }
    } catch {
      // Fallback to flat bid_increment
    }
  }
  return Number(tournament.bid_increment) || 1000;
}

export function computeNextBidAmount(tournament, activePlayer, explicitAmount = null) {
  const playerBase = Number(activePlayer?.base_price) || Number(tournament.base_bid) || 1000;
  const currentBid = Number(tournament.current_bid) || 0;
  const hasLeadingBid = Boolean(tournament.leading_team_id && currentBid > 0);

  if (explicitAmount !== null && explicitAmount !== undefined) {
    return Number(explicitAmount);
  }
  if (!hasLeadingBid) {
    return playerBase;
  }
  return currentBid + getBidIncrementForAmount(tournament, currentBid);
}

export function validateBidAttempt({
  tournament,
  activePlayer,
  team,
  teamFinancials,
  proposedAmount,
}) {
  if (!activePlayer) {
    return { ok: false, error: 'No player is currently on the auction block.' };
  }
  if (activePlayer.status === 'SOLD') {
    return { ok: false, error: `${activePlayer.name} is already sold.` };
  }
  if (!team) {
    return { ok: false, error: 'Selected team was not found in this tournament.' };
  }
  if (teamFinancials.isSquadFull) {
    return { ok: false, error: `${team.name} has already reached max squad size (${teamFinancials.maxSquad}).` };
  }
  if (tournament.leading_team_id === team.id) {
    return { ok: false, error: `${team.name} already holds the highest bid.` };
  }

  const playerBase = Number(activePlayer.base_price) || Number(tournament.base_bid) || 1000;
  const currentBid = Number(tournament.current_bid) || 0;
  const hasLeadingBid = Boolean(tournament.leading_team_id && currentBid > 0);

  if (!Number.isFinite(proposedAmount) || proposedAmount <= 0) {
    return { ok: false, error: 'Bid amount must be a positive number.' };
  }
  if (!hasLeadingBid && proposedAmount < playerBase) {
    return { ok: false, error: `Opening bid must be at least base price (${playerBase}).` };
  }
  if (hasLeadingBid && proposedAmount <= currentBid) {
    return { ok: false, error: `Bid (${proposedAmount}) must exceed current bid (${currentBid}).` };
  }
  if (proposedAmount > teamFinancials.remainingPurse) {
    return { ok: false, error: `${team.name} only has ${teamFinancials.remainingPurse} remaining in purse.` };
  }
  if (proposedAmount > teamFinancials.maxAllowedBid) {
    return {
      ok: false,
      error: `${team.name} max allowed bid is ${teamFinancials.maxAllowedBid} (${teamFinancials.reservedForRemainingSlots} reserved for remaining squad slots).`,
    };
  }

  return { ok: true };
}

