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
  for (const c of constraints || []) {
    const a = String(c?.teamAId ?? '');
    const b = String(c?.teamBId ?? '');
    const type = String(c?.type || '').toUpperCase();
    if (!a || !b || a === b || !teamById.has(a) || !teamById.has(b)) continue;
    if (type === 'SAME') {
      union(a, b);
    } else if (type === 'DIFFERENT') {
      diffPairs.push([a, b]);
    }
  }

  // Group teams into SAME-components
  const compMap = new Map();
  for (const t of teams) {
    const root = find(String(t.id));
    if (!compMap.has(root)) compMap.set(root, []);
    compMap.get(root).push(t);
  }

  // Verify no SAME-component has an internal DIFFERENT conflict, and no cluster exceeds maxSz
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
    components.push({
      id: root,
      members: shuffleInPlace([...members], rng),
      conflicts: diffComponents.get(root),
    });
  }

  // Sort most-constrained / largest components first, randomize ties
  shuffleInPlace(components, rng);
  components.sort((a, b) => b.members.length - a.members.length || b.conflicts.size - a.conflicts.size);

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
      const order = shuffleInPlace(
        Array.from({ length: k }, (_, i) => i),
        rng
      );

      for (const gi of order) {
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
  if (!Array.isArray(groups) || groups.length === 0) {
    return { ok: false, error: 'Please form groups before drawing first matches.' };
  }

  const excludedSet = new Set((excludedTeamIds || []).map((id) => String(id)));
  const matches = [];
  let matchNo = 1;

  for (const grp of groups) {
    const eligible = shuffleInPlace(
      (grp.teams || []).filter((t) => !excludedSet.has(String(t.id))),
      rng
    );
    if (eligible.length < 2) continue;

    if (pairAllRound1) {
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

  if (matches.length === 0) {
    return {
      ok: false,
      error: 'Each group needs at least 2 included teams to draw a first match. Adjust your included teams.',
    };
  }

  return {
    ok: true,
    mode: String(mode || 'DRAW').toUpperCase() === 'RANDOM' ? 'RANDOM' : 'DRAW',
    excludedTeamIds: [...excludedSet],
    pairAllRound1: Boolean(pairAllRound1),
    matches,
  };
}
