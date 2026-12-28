import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawFirstMatchesPerGroup,
  drawNextMatchesPerGroup,
  generateTournamentGroups,
} from './groupEngine.js';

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

test('generateTournamentGroups enforces multiple EXCLUDE_GROUP / INCLUDE_GROUP clauses', () => {
  const res = generateTournamentGroups({
    teams: sampleTeams,
    numGroups: 3,
    minPerGroup: 2,
    maxPerGroup: 2,
    constraints: [
      { type: 'EXCLUDE_GROUP', teamId: 1, groupIndex: 0 }, // Team 1 NOT in Group A
      { type: 'EXCLUDE_GROUP', teamId: 1, groupIndex: 1 }, // Team 1 NOT in Group B -> forced to Group C
      { type: 'EXCLUDE_GROUP', teamId: 2, groupIndices: [1, 2] }, // Team 2 NOT in Group B or C -> forced to Group A
    ],
    mode: 'DRAW',
  });

  assert.equal(res.ok, true);
  const groupIdxOf = (id) => res.groups.findIndex((g) => g.teams.some((t) => t.id === id));
  assert.equal(groupIdxOf(1), 2);
  assert.equal(groupIdxOf(2), 0);
});

test('generateTournamentGroups rejects contradictory group exclusion and inclusion rules', () => {
  const res = generateTournamentGroups({
    teams: sampleTeams,
    numGroups: 2,
    minPerGroup: 2,
    maxPerGroup: 4,
    constraints: [
      { type: 'EXCLUDE_GROUP', teamId: 1, groupIndex: 0 },
      { type: 'EXCLUDE_GROUP', teamId: 1, groupIndex: 1 },
    ],
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /excluded from every available group/i);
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

test('drawFirstMatchesPerGroup and drawNextMatchesPerGroup respect excluded teams', () => {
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

  // Draw next match excluding the two teams that just played in Group B -> cross-group open pool draws among remaining eligible teams
  const playedIds = [drawRes.matches[0].teamA.id, drawRes.matches[0].teamB.id];
  const nextRes = drawNextMatchesPerGroup({
    groups: grpRes.groups,
    excludedTeamIds: playedIds,
    withinGroups: true,
    pairAll: false,
    mode: 'DRAW',
  });
  assert.equal(nextRes.ok, true);
  assert.equal(nextRes.matches.length, 1);
  assert.equal(nextRes.matches[0].groupName, 'Group A');
  assert.ok(!playedIds.includes(nextRes.matches[0].teamA.id));
  assert.ok(!playedIds.includes(nextRes.matches[0].teamB.id));
});
