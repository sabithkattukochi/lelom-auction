/**
 * Pure group formation & first-match draw engine with min/max group sizes,
 * SAME/DIFFERENT team constraints, and include/exclude team filtering.
 */

function shuffleInPlace(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function groupLabel(index) {
  if (index < 26) return `Group ${String.fromCharCode(65 + index)}`;
  return `Group ${index + 1}`;
}

/**
 * Generates randomized tournament groups satisfying:
 * - numGroups groups
 * - minPerGroup <= size <= maxPerGroup for every group
 * - SAME constraints (both teams placed in same group)
 * - DIFFERENT constraints (both teams placed in different groups)
 */
export function generateTournamentGroups({
  teams = [],
  numGroups = 2,
  minPerGroup = 1,
  maxPerGroup = 16,
  constraints = [],
  mode = 'RANDOM',
  rng = Math.random,
}) {
  const nTeams = teams.length;
  const k = Math.floor(Number(numGroups) || 0);
  const minSz = Math.max(1, Math.floor(Number(minPerGroup) || 1));
  const maxSz = Math.max(minSz, Math.floor(Number(maxPerGroup) || nTeams || 1));

  if (nTeams < 2) {
    return { ok: false, error: 'At least 2 teams are required to form groups.' };
  }
  if (k < 2) {
    return { ok: false, error: 'Number of groups must be at least 2.' };
  }
  if (k > nTeams) {
    return { ok: false, error: `Number of groups (${k}) cannot exceed number of teams (${nTeams}).` };
  }
  if (nTeams < k * minSz) {
    return {
      ok: false,
      error: `Not enough teams (${nTeams}) for ${k} groups with minimum ${minSz} teams per group (need at least ${k * minSz}).`,
    };
  }
  if (nTeams > k * maxSz) {
    return {
      ok: false,
      error: `Too many teams (${nTeams}) for ${k} groups with maximum ${maxSz} teams per group (capacity is ${k * maxSz}).`,
    };
  }

  const teamById = new Map(teams.map((t) => [String(t.id), t]));
  const parent = new Map(teams.map((t) => [String(t.id), String(t.id)]));

  function find(x) {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  }

  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  }

  const diffPairs = [];
  const bannedGroupsByTeam = new Map();
  const requiredGroupsByTeam = new Map();

  const normalizeGroupIndices = (c) => {
    const rawList = Array.isArray(c?.groupIndices)
      ? c.groupIndices
      : c?.groupIndex !== undefined && c?.groupIndex !== null && c?.groupIndex !== ''
        ? [c.groupIndex]
        : [];
    return rawList
      .map((g) => Number(g))
      .filter((gi) => Number.isInteger(gi) && gi >= 0 && gi < k);
  };

  for (const c of constraints || []) {
    const type = String(c?.type || '').toUpperCase();
    if (type === 'SAME' || type === 'DIFFERENT') {
      const a = String(c?.teamAId ?? '');
      const b = String(c?.teamBId ?? '');
      if (!a || !b || a === b || !teamById.has(a) || !teamById.has(b)) continue;
      if (type === 'SAME') {
        union(a, b);
      } else {
        diffPairs.push([a, b]);
      }
      continue;
    }

    const tid = String(c?.teamId ?? c?.teamAId ?? '');
    if (!tid || !teamById.has(tid)) continue;
    const indices = normalizeGroupIndices(c);
    if (indices.length === 0) continue;

    if (type === 'EXCLUDE_GROUP' || type === 'NOT_IN_GROUP') {
      if (!bannedGroupsByTeam.has(tid)) bannedGroupsByTeam.set(tid, new Set());
      for (const gi of indices) bannedGroupsByTeam.get(tid).add(gi);
    } else if (type === 'INCLUDE_GROUP' || type === 'MUST_IN_GROUP' || type === 'IN_GROUP') {
      if (!requiredGroupsByTeam.has(tid)) requiredGroupsByTeam.set(tid, new Set());
      for (const gi of indices) requiredGroupsByTeam.get(tid).add(gi);
    }
  }

  // Group teams into SAME-components
  const compMap = new Map();
  for (const t of teams) {
    const root = find(String(t.id));
    if (!compMap.has(root)) compMap.set(root, []);
    compMap.get(root).push(t);
  }

  // Verify no SAME-component has an internal DIFFERENT conflict, conflicting group lock/ban, or exceeds maxSz
  const diffComponents = new Map();
  for (const root of compMap.keys()) diffComponents.set(root, new Set());

  for (const [a, b] of diffPairs) {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) {
      const nameA = teamById.get(a)?.name || a;
      const nameB = teamById.get(b)?.name || b;
      return {
        ok: false,
        error: `Conflicting custom rules: "${nameA}" and "${nameB}" cannot be in both the SAME and DIFFERENT groups.`,
      };
    }
    diffComponents.get(ra).add(rb);
    diffComponents.get(rb).add(ra);
  }

  const components = [];
  for (const [root, members] of compMap.entries()) {
    if (members.length > maxSz) {
      return {
        ok: false,
        error: `${members.length} teams are linked in the SAME group, which exceeds max teams per group (${maxSz}).`,
      };
    }

    const bannedGroups = new Set();
    const reqSet = new Set();
    for (const m of members) {
      const mid = String(m.id);
      for (const gi of bannedGroupsByTeam.get(mid) || []) bannedGroups.add(gi);
      for (const gi of requiredGroupsByTeam.get(mid) || []) reqSet.add(gi);
    }

    const labelNames = members.map((m) => `"${m.name}"`).join(' & ');
    if (reqSet.size > 1) {
      return {
        ok: false,
        error: `Conflicting custom rules: ${labelNames} cannot be forced into multiple different groups (${[...reqSet].map(groupLabel).join(', ')}).`,
      };
    }

    const requiredGroup = reqSet.size === 1 ? [...reqSet][0] : null;
    if (requiredGroup !== null && bannedGroups.has(requiredGroup)) {
      return {
        ok: false,
        error: `Conflicting custom rules: ${labelNames} cannot be both placed in and excluded from ${groupLabel(requiredGroup)}.`,
      };
    }

    if (bannedGroups.size >= k) {
      return {
        ok: false,
        error: `Conflicting custom rules: ${labelNames} is excluded from every available group.`,
      };
    }

    components.push({
      id: root,
      members: shuffleInPlace([...members], rng),
      conflicts: diffComponents.get(root),
      bannedGroups,
      requiredGroup,
    });
  }

  // Sort most-constrained / largest components first, randomize ties
  shuffleInPlace(components, rng);
  components.sort((a, b) => {
    const aReq = a.requiredGroup !== null ? 1 : 0;
    const bReq = b.requiredGroup !== null ? 1 : 0;
    return (
      bReq - aReq ||
      b.bannedGroups.size - a.bannedGroups.size ||
      b.members.length - a.members.length ||
      b.conflicts.size - a.conflicts.size
    );
  });

  // Target balanced capacities within [minSz, maxSz] (with slight randomness if uneven)
  const baseSize = Math.floor(nTeams / k);
  const extra = nTeams % k;
  const targetCaps = Array.from({ length: k }, (_, i) => baseSize + (i < extra ? 1 : 0));
  shuffleInPlace(targetCaps, rng);

  // Try balanced caps first, then fallback to flexible [minSz, maxSz] backtracking
  function solveWithCaps(caps) {
    const buckets = Array.from({ length: k }, () => []);
    const bucketCompIds = Array.from({ length: k }, () => new Set());
    let steps = 0;
    const MAX_STEPS = 25000;

    function backtrack(idx) {
      if (++steps > MAX_STEPS) return false;
      if (idx === components.length) {
        return buckets.every((b, gi) => b.length >= minSz && b.length <= caps[gi]);
      }
      const comp = components[idx];
      const order =
        comp.requiredGroup !== null
          ? [comp.requiredGroup]
          : shuffleInPlace(
              Array.from({ length: k }, (_, i) => i),
              rng
            );

      for (const gi of order) {
        if (comp.bannedGroups.has(gi)) continue;
        if (buckets[gi].length + comp.members.length > caps[gi]) continue;
        let conflict = false;
        for (const otherId of comp.conflicts) {
          if (bucketCompIds[gi].has(otherId)) {
            conflict = true;
            break;
          }
        }
        if (conflict) continue;

        buckets[gi].push(...comp.members);
        bucketCompIds[gi].add(comp.id);
        if (backtrack(idx + 1)) return true;
        bucketCompIds[gi].delete(comp.id);
        buckets[gi].length -= comp.members.length;
      }
      return false;
    }

    return backtrack(0) ? buckets : null;
  }

  let solved = solveWithCaps(targetCaps);
  if (!solved) {
    solved = solveWithCaps(Array.from({ length: k }, () => maxSz));
  }
  if (!solved) {
    return {
      ok: false,
      error: 'Could not form groups matching all min/max sizes and custom team rules. Try relaxing a rule or adjusting group limits.',
    };
  }

  const groups = solved.map((members, idx) => ({
    id: `grp-${idx + 1}`,
    name: groupLabel(idx),
    teams: members.map((t) => ({
      id: t.id,
      name: t.name,
      short_name: t.short_name || String(t.name || '').slice(0, 3).toUpperCase(),
      color: t.color || '#eab308',
      logo_url: t.logo_url || '',
      isPlaceholder: Boolean(t.isPlaceholder),
    })),
  }));

  return {
    ok: true,
    mode: String(mode || 'RANDOM').toUpperCase() === 'DRAW' ? 'DRAW' : 'RANDOM',
    groups,
  };
}

function drawRoundMatches({
  groups = [],
  excludedTeamIds = [],
  withinGroups = true,
  pairAll = false,
  startMatchNumber = 1,
  mode = 'DRAW',
  rng = Math.random,
  emptyError = 'Each group needs at least 2 included teams to draw a match. Adjust your included teams.',
}) {
  if (!Array.isArray(groups) || groups.length === 0) {
    return { ok: false, error: 'Please form groups before drawing matches.' };
  }

  const excludedSet = new Set((excludedTeamIds || []).map((id) => String(id)));
  const matches = [];
  let matchNo = Math.max(1, Number(startMatchNumber) || 1);

  if (withinGroups) {
    for (const grp of groups) {
      const eligible = shuffleInPlace(
        (grp.teams || []).filter((t) => !excludedSet.has(String(t.id))),
        rng
      );
      if (eligible.length < 2) continue;

      if (pairAll) {
        for (let i = 0; i + 1 < eligible.length; i += 2) {
          matches.push({
            id: `m-${grp.id}-${matchNo}`,
            matchNumber: matchNo++,
            groupId: grp.id,
            groupName: grp.name,
            teamA: eligible[i],
            teamB: eligible[i + 1],
          });
        }
      } else {
        matches.push({
          id: `m-${grp.id}-${matchNo}`,
          matchNumber: matchNo++,
          groupId: grp.id,
          groupName: grp.name,
          teamA: eligible[0],
          teamB: eligible[1],
        });
      }
    }
  } else {
    const seenIds = new Set();
    const pool = [];
    for (const grp of groups) {
      for (const t of grp.teams || []) {
        const sid = String(t.id);
        if (excludedSet.has(sid) || seenIds.has(sid)) continue;
        seenIds.add(sid);
        pool.push({ ...t, _groupName: grp.name });
      }
    }
    shuffleInPlace(pool, rng);
    if (pool.length >= 2) {
      if (pairAll) {
        for (let i = 0; i + 1 < pool.length; i += 2) {
          matches.push({
            id: `m-open-${matchNo}`,
            matchNumber: matchNo++,
            groupId: 'open',
            groupName: 'Open Draw',
            teamA: pool[i],
            teamB: pool[i + 1],
          });
        }
      } else {
        matches.push({
          id: `m-open-${matchNo}`,
          matchNumber: matchNo++,
          groupId: 'open',
          groupName: 'Open Draw',
          teamA: pool[0],
          teamB: pool[1],
        });
      }
    }
  }

  if (matches.length === 0) {
    return { ok: false, error: emptyError };
  }

  return {
    ok: true,
    mode: String(mode || 'DRAW').toUpperCase() === 'RANDOM' ? 'RANDOM' : 'DRAW',
    excludedTeamIds: [...excludedSet],
    withinGroups: Boolean(withinGroups),
    matches,
  };
}

/**
 * Draws the opening / first match(es) from each formed group, excluding any
 * organiser-excluded team IDs.
 */
export function drawFirstMatchesPerGroup({
  groups = [],
  excludedTeamIds = [],
  pairAllRound1 = false,
  mode = 'DRAW',
  rng = Math.random,
}) {
  const res = drawRoundMatches({
    groups,
    excludedTeamIds,
    withinGroups: true,
    pairAll: pairAllRound1,
    startMatchNumber: 1,
    mode,
    rng,
    emptyError: 'Each group needs at least 2 included teams to draw a first match. Adjust your included teams.',
  });
  if (!res.ok) return res;
  return {
    ok: true,
    mode: res.mode,
    excludedTeamIds: res.excludedTeamIds,
    pairAllRound1: Boolean(pairAllRound1),
    matches: res.matches,
  };
}

/**
 * Draws subsequent ("Next") match(es) after first matches are drawn,
 * excluding any organiser-selected team IDs (such as teams already drawn or sitting out).
 */
export function drawNextMatchesPerGroup({
  groups = [],
  excludedTeamIds = [],
  withinGroups = true,
  pairAll = false,
  startMatchNumber = 1,
  mode = 'DRAW',
  rng = Math.random,
}) {
  return drawRoundMatches({
    groups,
    excludedTeamIds,
    withinGroups,
    pairAll,
    startMatchNumber,
    mode,
    rng,
    emptyError: withinGroups
      ? 'Need at least 2 non-excluded teams inside at least one group (or switch to Open Cross-Group Pool) to draw next matches.'
      : 'Need at least 2 non-excluded teams overall to draw a next match.',
  });
}
