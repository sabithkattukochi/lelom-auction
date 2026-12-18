import test from 'node:test';
import assert from 'node:assert/strict';
import { drawFirstMatchesPerGroup, generateTournamentGroups } from './groupEngine.js';

const sampleTeams = [
  { id: 1, name: 'Team Alpha', short_name: 'ALP' },
  { id: 2, name: 'Team Bravo', short_name: 'BRV' },
  { id: 3, name: 'Team Charlie', short_name: 'CHR' },
  { id: 4, name: 'Team Delta', short_name: 'DLT' },
  { id: 5, name: 'Team Echo', short_name: 'ECH' },
  { id: 6, name: 'Team Foxtrot', short_name: 'FOX' },
];

test('generateTournamentGroups enforces min/max per group and SAME/DIFFERENT constraints', () => {
  const res = generateTournamentGroups({
    teams: sampleTeams,
    numGroups: 2,
    minPerGroup: 2,
    maxPerGroup: 4,
    constraints: [
      { type: 'DIFFERENT', teamAId: 1, teamBId: 2 },
      { type: 'SAME', teamAId: 1, teamBId: 3 },
    ],
    mode: 'DRAW',
  });

  assert.equal(res.ok, true);
  assert.equal(res.groups.length, 2);
  for (const g of res.groups) {
    assert.ok(g.teams.length >= 2 && g.teams.length <= 4);
  }

  const groupIdxOf = (id) => res.groups.findIndex((g) => g.teams.some((t) => t.id === id));
  assert.notEqual(groupIdxOf(1), groupIdxOf(2));
  assert.equal(groupIdxOf(1), groupIdxOf(3));
});

test('generateTournamentGroups rejects contradictory SAME + DIFFERENT rules', () => {
  const res = generateTournamentGroups({
    teams: sampleTeams,
    numGroups: 2,
    minPerGroup: 2,
    maxPerGroup: 4,
    constraints: [
      { type: 'SAME', teamAId: 1, teamBId: 2 },
      { type: 'DIFFERENT', teamAId: 1, teamBId: 2 },
    ],
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /Conflicting custom rules/i);
});

test('drawFirstMatchesPerGroup respects excluded teams', () => {
  const grpRes = generateTournamentGroups({
    teams: sampleTeams,
    numGroups: 2,
    minPerGroup: 3,
    maxPerGroup: 3,
  });
  assert.equal(grpRes.ok, true);

  // Exclude 2 teams from Group A so Group A has only 1 eligible team -> only Group B gets drawn
  const groupAExcluded = grpRes.groups[0].teams.slice(0, 2).map((t) => t.id);
  const drawRes = drawFirstMatchesPerGroup({
    groups: grpRes.groups,
    excludedTeamIds: groupAExcluded,
    pairAllRound1: false,
    mode: 'DRAW',
  });

  assert.equal(drawRes.ok, true);
  assert.equal(drawRes.matches.length, 1);
  assert.equal(drawRes.matches[0].groupName, 'Group B');
  assert.ok(!groupAExcluded.includes(drawRes.matches[0].teamA.id));
  assert.ok(!groupAExcluded.includes(drawRes.matches[0].teamB.id));
});
