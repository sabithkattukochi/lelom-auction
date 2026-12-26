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

/**
 * Validate franchise/team names so single-character placeholders like "a" are rejected.
 */
export function validateTeamName(rawName) {
  const name = String(rawName || '').trim();
  if (name.length < 2) {
    return { ok: false, error: 'Team name must be at least 2 characters.' };
  }
  const meaningfulChars = name.replace(/[^a-zA-Z0-9\u0900-\u0D7F]/g, '');
  if (meaningfulChars.length < 2) {
    return { ok: false, error: 'Please enter a valid team name (at least 2 letters or numbers).' };
  }
  return { ok: true, name };
}

function parseScheduleWindowMs(rawSchedule) {
  const raw = String(rawSchedule || '').trim();
  if (!raw) return { startMs: null, endMs: null };

  const hasExplicitTz = /Z$|[+-]\d{2}:?\d{2}$/i.test(raw);
  if (hasExplicitTz) {
    const startMs = Date.parse(raw);
    return Number.isFinite(startMs)
      ? { startMs, endMs: startMs + 12 * 3600 * 1000 }
      : { startMs: null, endMs: null };
  }

  const dtMatch = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  if (dtMatch) {
    const startMs = Date.parse(`${dtMatch[1]}T${dtMatch[2]}:00+05:30`);
    return Number.isFinite(startMs)
      ? { startMs, endMs: startMs + 12 * 3600 * 1000 }
      : { startMs: null, endMs: null };
  }

  const dateOnlyMatch = raw.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (dateOnlyMatch) {
    const startMs = Date.parse(`${dateOnlyMatch[1]}T00:00:00+05:30`);
    const endMs = Date.parse(`${dateOnlyMatch[1]}T23:59:59+05:30`);
    return Number.isFinite(startMs) ? { startMs, endMs } : { startMs: null, endMs: null };
  }

  const fallbackMs = Date.parse(raw);
  return Number.isFinite(fallbackMs)
    ? { startMs: fallbackMs, endMs: fallbackMs + 12 * 3600 * 1000 }
    : { startMs: null, endMs: null };
}

/**
 * Derive accurate tournament lifecycle status from dates & auction state:
 * - Future-dated tournaments ALWAYS report UPCOMING (never LIVE).
 * - LIVE only during the active auction date/time window (or active un-dated live stage).
 */
export function resolveTournamentStatus(tournament, now = Date.now()) {
  const dbStatus = String(tournament?.status || 'UPCOMING').toUpperCase();
  if (dbStatus === 'COMPLETED') return 'COMPLETED';

  const hasActiveLot = Boolean(tournament?.active_player_id);
  const auctionRaw = String(tournament?.auction_date_time || '').trim();
  const tournamentRaw = String(tournament?.date_time || '').trim();
  const { startMs, endMs } = parseScheduleWindowMs(auctionRaw || tournamentRaw);

  if (startMs !== null) {
    if (now < startMs) return 'UPCOMING';
    if (now <= endMs) return 'LIVE';
    if (hasActiveLot) return 'LIVE';
    return dbStatus === 'UPCOMING' ? 'UPCOMING' : 'COMPLETED';
  }

  return dbStatus === 'LIVE' || hasActiveLot ? 'LIVE' : 'UPCOMING';
}

/**
 * Evaluate whether new player registrations are open or locked due to
 * manual lock, passed deadline, or reached maximum player capacity.
 */
export function evaluateRegistrationStatus(tournament, { activeCount = 0, approvedCount = 0, now = Date.now() } = {}) {
  const registrationApproved =
    tournament?.registration_approved === undefined ? true : Boolean(Number(tournament.registration_approved));
  const manualLocked = Boolean(tournament?.registration_locked);
  const lockOnMax =
    tournament?.registration_lock_on_max === undefined ? true : Boolean(Number(tournament.registration_lock_on_max));
  const capBasis =
    String(tournament?.registration_cap_basis || 'REGISTERED').toUpperCase() === 'APPROVED'
      ? 'APPROVED'
      : 'REGISTERED';
  const maxPlayers = Math.max(1, Number(tournament?.max_players) || 120);
  const usedCount = capBasis === 'APPROVED' ? Number(approvedCount) || 0 : Number(activeCount) || 0;
  const remainingSlots = Math.max(0, maxPlayers - usedCount);

  const rawDeadline = String(tournament?.registration_deadline || '').trim();
  const parsedDeadline = rawDeadline ? Date.parse(rawDeadline) : NaN;
  const deadlineMs = Number.isFinite(parsedDeadline) ? parsedDeadline : null;
  const deadlineExpired = Boolean(deadlineMs !== null && now > deadlineMs);
  const capReached = Boolean(lockOnMax && usedCount >= maxPlayers);

  let isOpen = true;
  let reason = null;
  let message = 'Player registrations are open.';

  if (!registrationApproved) {
    isOpen = false;
    reason = 'DEV_APPROVAL';
    message = 'Player registration is locked until approved by the developer. Please contact the developer on WhatsApp.';
  } else if (manualLocked) {
    isOpen = false;
    reason = 'MANUAL';
    message = 'Player registrations have been locked by the organiser.';
  } else if (deadlineExpired) {
    isOpen = false;
    reason = 'DEADLINE';
    message = 'Player registration last date and time has passed.';
  } else if (capReached) {
    isOpen = false;
    reason = 'MAX_PLAYERS';
    message = `Registrations closed — maximum player limit (${maxPlayers}) reached.`;
  }

  return {
    isOpen,
    reason,
    message,
    registrationApproved,
    manualLocked,
    lockOnMax,
    capBasis,
    deadline: rawDeadline || '',
    deadlineExpired,
    capReached,
    maxPlayers,
    usedCount,
    remainingSlots,
  };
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

