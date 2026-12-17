import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTeamFinancials,
  computeNextBidAmount,
  validateBidAttempt,
  getBidIncrementForAmount,
  findPlayerConflicts,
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
