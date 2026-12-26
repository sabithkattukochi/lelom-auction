import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTeamFinancials,
  computeNextBidAmount,
  validateBidAttempt,
  getBidIncrementForAmount,
  findPlayerConflicts,
  evaluateRegistrationStatus,
  resolveTournamentStatus,
  validateTeamName,
} from './auctionEngine.js';

const baseTournament = {
  id: 1,
  base_bid: 1000,
  bid_increment: 1000,
  min_squad_size: 5,
  max_squad_size: 7,
  increment_rules_json: null,
  current_bid: 0,
  leading_team_id: null,
};

test('computeTeamFinancials reserves base bid for remaining needed players', () => {
  const team = { id: 10, name: 'Kochi Royals', budget: 20000 };
  const bought = [{ sold_price: 5000 }, { sold_price: 3000 }];
  const fin = computeTeamFinancials(baseTournament, team, bought);
  assert.equal(fin.spent, 8000);
  assert.equal(fin.remainingPurse, 12000);
  assert.equal(fin.playersCount, 2);
  assert.equal(fin.playersNeeded, 5);
  assert.equal(fin.reservedForRemainingSlots, 4000);
  assert.equal(fin.maxAllowedBid, 8000);
  assert.equal(fin.isSquadFull, false);

  // User example: 100,000 purse, 11 players, 1,000 base bid => max bid 90,000
  const standardTournament = { ...baseTournament, base_bid: 1000, max_squad_size: 11 };
  const freshTeam = { id: 11, name: 'Strikers', budget: 100000 };
  const freshFin = computeTeamFinancials(standardTournament, freshTeam, []);
  assert.equal(freshFin.reservedForRemainingSlots, 10000);
  assert.equal(freshFin.maxAllowedBid, 90000);
});

test('computeNextBidAmount uses player base price on opening bid and increment afterwards', () => {
  const player = { id: 1, base_price: 2000, status: 'YET_TO_CALL' };
  assert.equal(computeNextBidAmount(baseTournament, player), 2000);

  const liveTournament = { ...baseTournament, current_bid: 3000, leading_team_id: 10 };
  assert.equal(computeNextBidAmount(liveTournament, player), 4000);
});

test('tiered increment rules adjust step size cleanly', () => {
  const tieredTournament = {
    ...baseTournament,
    increment_rules_json: JSON.stringify([
      { upTo: 5000, step: 500 },
      { upTo: 15000, step: 1000 },
      { upTo: null, step: 2500 },
    ]),
  };
  assert.equal(getBidIncrementForAmount(tieredTournament, 2000), 500);
  assert.equal(getBidIncrementForAmount(tieredTournament, 5000), 1000);
  assert.equal(getBidIncrementForAmount(tieredTournament, 20000), 2500);
});

test('validateBidAttempt enforces maxAllowedBid, leading team, and squad cap', () => {
  const player = { id: 1, name: 'ARUN', base_price: 1000, status: 'YET_TO_CALL' };
  const team = { id: 10, name: 'Kochi Royals', budget: 10000 };
  const fin = computeTeamFinancials(baseTournament, team, []);

  const tooHigh = validateBidAttempt({
    tournament: baseTournament,
    activePlayer: player,
    team,
    teamFinancials: fin,
    proposedAmount: 5000,
  });
  assert.equal(tooHigh.ok, false);
  assert.match(tooHigh.error, /max allowed bid is 4000/i);

  const valid = validateBidAttempt({
    tournament: baseTournament,
    activePlayer: player,
    team,
    teamFinancials: fin,
    proposedAmount: 4000,
  });
  assert.equal(valid.ok, true);
});

test('computeTeamFinancials builds roleBreakdown and findPlayerConflicts flags duplicates', () => {
  const fin = computeTeamFinancials(baseTournament, { id: 10, budget: 50000 }, [
    { sold_price: 2000, category: 'BATTER' },
    { sold_price: 3000, category: 'BATTER' },
    { sold_price: 4000, category: 'BOWLER' },
  ]);
  assert.deepEqual(fin.roleBreakdown, { BATTER: 2, BOWLER: 1 });

  const conflicts = findPlayerConflicts([
    { id: 1, phone: '9876543210', jersey_number: '7', approval_status: 'APPROVED' },
    { id: 2, phone: '98765 43210', jersey_number: 'NIL', approval_status: 'PENDING' },
    { id: 3, phone: '9999999999', jersey_number: '7', approval_status: 'APPROVED' },
    { id: 4, phone: '9999999999', jersey_number: '10', approval_status: 'REJECTED' },
  ]);
  assert.equal(conflicts.duplicatePhones.has('9876543210'), true);
  assert.equal(conflicts.duplicatePhones.has('9999999999'), false);
  assert.equal(conflicts.duplicateJerseys.has('7'), true);
  assert.equal(conflicts.duplicateJerseys.has('NIL'), false);
});

test('evaluateRegistrationStatus enforces manual lock, deadline, and max player limit', () => {
  const open = evaluateRegistrationStatus(
    { max_players: 10, registration_locked: 0, registration_lock_on_max: 1 },
    { activeCount: 4, approvedCount: 2, now: 1000 }
  );
  assert.equal(open.isOpen, true);
  assert.equal(open.remainingSlots, 6);

  const manual = evaluateRegistrationStatus(
    { max_players: 10, registration_locked: 1 },
    { activeCount: 1, now: 1000 }
  );
  assert.equal(manual.isOpen, false);
  assert.equal(manual.reason, 'MANUAL');

  const pastDeadline = evaluateRegistrationStatus(
    { max_players: 10, registration_deadline: '2026-01-01T00:00:00.000Z' },
    { activeCount: 1, now: Date.parse('2026-01-01T00:00:01.000Z') }
  );
  assert.equal(pastDeadline.isOpen, false);
  assert.equal(pastDeadline.reason, 'DEADLINE');

  const capped = evaluateRegistrationStatus(
    { max_players: 5, registration_lock_on_max: 1, registration_cap_basis: 'APPROVED' },
    { activeCount: 5, approvedCount: 4, now: 1000 }
  );
  assert.equal(capped.isOpen, true);

  const cappedApproved = evaluateRegistrationStatus(
    { max_players: 5, registration_lock_on_max: 1, registration_cap_basis: 'APPROVED' },
    { activeCount: 6, approvedCount: 5, now: 1000 }
  );
  assert.equal(cappedApproved.isOpen, false);
  assert.equal(cappedApproved.reason, 'MAX_PLAYERS');

  const unapproved = evaluateRegistrationStatus(
    { max_players: 10, registration_approved: 0, registration_locked: 0 },
    { activeCount: 0, now: 1000 }
  );
  assert.equal(unapproved.isOpen, false);
  assert.equal(unapproved.reason, 'DEV_APPROVAL');
  assert.equal(unapproved.registrationApproved, false);

  const devApproved = evaluateRegistrationStatus(
    { max_players: 10, registration_approved: 1, registration_locked: 0 },
    { activeCount: 0, now: 1000 }
  );
  assert.equal(devApproved.isOpen, true);
  assert.equal(devApproved.registrationApproved, true);
});

test('validateBidAttempt enforces SOLD status, leading team lock, and squad player limit', () => {
  const soldPlayer = { id: 2, name: 'VIKRAM', base_price: 1000, status: 'SOLD' };
  const team = { id: 10, name: 'Kochi Royals', budget: 50000 };
  const fin = computeTeamFinancials(baseTournament, team, []);

  const soldAttempt = validateBidAttempt({
    tournament: baseTournament,
    activePlayer: soldPlayer,
    team,
    teamFinancials: fin,
    proposedAmount: 2000,
  });
  assert.equal(soldAttempt.ok, false);
  assert.match(soldAttempt.error, /already sold/i);

  const activePlayer = { id: 3, name: 'SANJU', base_price: 1000, status: 'YET_TO_CALL' };
  const leadingAttempt = validateBidAttempt({
    tournament: { ...baseTournament, leading_team_id: 10, current_bid: 3000 },
    activePlayer,
    team,
    teamFinancials: fin,
    proposedAmount: 4000,
  });
  assert.equal(leadingAttempt.ok, false);
  assert.match(leadingAttempt.error, /highest bid/i);

  const fullSquad = Array.from({ length: baseTournament.max_squad_size }, (_, i) => ({ sold_price: 1000 + i }));
  const fullFin = computeTeamFinancials(baseTournament, team, fullSquad);
  assert.equal(fullFin.isSquadFull, true);
  assert.equal(fullFin.maxAllowedBid, 0);

  const fullAttempt = validateBidAttempt({
    tournament: baseTournament,
    activePlayer,
    team,
    teamFinancials: fullFin,
    proposedAmount: 1000,
  });
  assert.equal(fullAttempt.ok, false);
  assert.match(fullAttempt.error, /max squad size/i);
});

test('resolveTournamentStatus forces future dates to UPCOMING and respects active auction window', () => {
  const now = Date.parse('2026-12-26T10:00:00+05:30');

  assert.equal(
    resolveTournamentStatus({ status: 'LIVE', auction_date_time: '2026-12-28 18:00' }, now),
    'UPCOMING'
  );
  assert.equal(
    resolveTournamentStatus({ status: 'UPCOMING', auction_date_time: '2026-12-26 09:30' }, now),
    'LIVE'
  );
  assert.equal(
    resolveTournamentStatus({ status: 'COMPLETED', auction_date_time: '2026-12-26 09:30' }, now),
    'COMPLETED'
  );
  assert.equal(
    resolveTournamentStatus({ status: 'LIVE', auction_date_time: '2026-12-20 09:00', active_player_id: null }, now),
    'COMPLETED'
  );
});

test('validateTeamName rejects single-letter placeholders and accepts valid names', () => {
  assert.equal(validateTeamName('a').ok, false);
  assert.equal(validateTeamName(' ! ').ok, false);
  assert.equal(validateTeamName('').ok, false);
  const okRes = validateTeamName('  Royal Strikers  ');
  assert.equal(okRes.ok, true);
  assert.equal(okRes.name, 'Royal Strikers');
});

test('computeTeamFinancials counts zero-amount Owner/Icon players without purse deduction', () => {
  const team = { id: 12, name: 'Super Kings', budget: 50000 };
  const fin = computeTeamFinancials(baseTournament, team, [
    { sold_price: 0, assigned_role: 'OWNER' },
    { sold_price: 0, assigned_role: 'ICON' },
    { sold_price: 5000, assigned_role: '' },
  ]);
  assert.equal(fin.spent, 5000);
  assert.equal(fin.remainingPurse, 45000);
  assert.equal(fin.playersCount, 3);
  assert.equal(fin.playersNeeded, 4);
  assert.equal(fin.reservedForRemainingSlots, 3000);
  assert.equal(fin.maxAllowedBid, 42000);
});
