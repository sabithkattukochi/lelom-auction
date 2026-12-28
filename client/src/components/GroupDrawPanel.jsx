import { useEffect, useState } from 'react';
import { Dices, Shuffle, Plus, Trash2, Download, Swords, Users, CheckCircle2, Ban, RotateCcw } from 'lucide-react';
import { downloadGroupsPdf } from '../lib/exportSquad.js';
import { playDrawTick } from '../lib/sound.js';

export function GroupDrawPanel({
  tournament,
  teams = [],
  canManage = false,
  busy = false,
  soundOn = true,
  onApiCall,
  readOnly = false,
}) {
  const groupsData = tournament?.groups_data || null;

  const [targetTeamCount, setTargetTeamCount] = useState(() => teams.length || tournament?.max_teams || 8);
  const [numGroups, setNumGroups] = useState(() => groupsData?.config?.numGroups || 2);
  const [minPerGroup, setMinPerGroup] = useState(() => groupsData?.config?.minPerGroup || 2);
  const [maxPerGroup, setMaxPerGroup] = useState(() => groupsData?.config?.maxPerGroup || 6);
  const [selectedTeamIds, setSelectedTeamIds] = useState(() => teams.map((t) => String(t.id)));
  const [constraints, setConstraints] = useState(() => groupsData?.config?.constraints || []);
  const [ruleDraft, setRuleDraft] = useState({ type: 'DIFFERENT', teamAId: '', teamBId: '' });
  const [groupRuleDraft, setGroupRuleDraft] = useState({
    type: 'EXCLUDE_GROUP',
    teamId: '',
    groupIndices: [],
  });

  // First match draw state
  const [excludedTeamIds, setExcludedTeamIds] = useState(() =>
    (groupsData?.firstMatchDraw?.excludedTeamIds || []).map(String)
  );
  const [pairAllRound1, setPairAllRound1] = useState(() => Boolean(groupsData?.firstMatchDraw?.pairAllRound1));

  // Next match draw state (excluding selected teams)
  const [nextExcludedTeamIds, setNextExcludedTeamIds] = useState([]);
  const [nextWithinGroups, setNextWithinGroups] = useState(true);
  const [nextPairAll, setNextPairAll] = useState(false);

  const [animatingLabel, setAnimatingLabel] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (teams.length > 0 && selectedTeamIds.length === 0) {
      setSelectedTeamIds(teams.map((t) => String(t.id)));
      setTargetTeamCount(teams.length);
    }
  }, [teams, selectedTeamIds.length]);

  useEffect(() => {
    if (groupsData?.firstMatchDraw?.excludedTeamIds) {
      setExcludedTeamIds(groupsData.firstMatchDraw.excludedTeamIds.map(String));
    }
  }, [groupsData?.firstMatchDraw?.drawnAt]);

  // Build preview list of teams available for constraints
  const effectiveTeams = (() => {
    const chosen = teams.filter((t) => selectedTeamIds.includes(String(t.id)));
    const count = Math.max(2, Number(targetTeamCount) || chosen.length || 2);
    if (chosen.length >= count) return chosen.slice(0, count);
    const out = [...chosen];
    for (let i = chosen.length + 1; i <= count; i++) {
      out.push({ id: `slot-${i}`, name: `Team ${i}`, isPlaceholder: true });
    }
    return out;
  })();

  function addConstraint() {
    setLocalError('');
    if (!ruleDraft.teamAId || !ruleDraft.teamBId || ruleDraft.teamAId === ruleDraft.teamBId) {
      setLocalError('Select two different teams for a pair rule.');
      return;
    }
    setConstraints((prev) => [
      ...prev,
      { type: ruleDraft.type, teamAId: ruleDraft.teamAId, teamBId: ruleDraft.teamBId },
    ]);
    setRuleDraft((d) => ({ ...d, teamAId: '', teamBId: '' }));
  }

  function addGroupConstraint() {
    setLocalError('');
    const maxG = Math.max(2, Math.min(26, Number(numGroups) || 2));
    const validIndices = [...new Set(groupRuleDraft.groupIndices)].filter((i) => i >= 0 && i < maxG).sort((a, b) => a - b);
    if (!groupRuleDraft.teamId) {
      setLocalError('Select a team for the group placement/exclusion rule.');
      return;
    }
    if (validIndices.length === 0) {
      setLocalError('Select at least one group (e.g. Group A, Group B) for the rule.');
      return;
    }
    if (groupRuleDraft.type === 'INCLUDE_GROUP' && validIndices.length > 1) {
      setLocalError('A team can only be required in 1 specific group. Use "Not in Group" to exclude multiple groups.');
      return;
    }
    setConstraints((prev) => [
      ...prev,
      {
        type: groupRuleDraft.type,
        teamId: groupRuleDraft.teamId,
        groupIndices: validIndices,
        groupIndex: validIndices[0],
      },
    ]);
    setGroupRuleDraft((d) => ({ ...d, teamId: '', groupIndices: [] }));
  }

  function toggleGroupDraftIndex(gi) {
    setGroupRuleDraft((prev) => {
      if (prev.type === 'INCLUDE_GROUP') {
        return { ...prev, groupIndices: prev.groupIndices.includes(gi) ? [] : [gi] };
      }
      const next = prev.groupIndices.includes(gi)
        ? prev.groupIndices.filter((x) => x !== gi)
        : [...prev.groupIndices, gi];
      return { ...prev, groupIndices: next };
    });
  }

  async function runGroupFormation(mode) {
    setLocalError('');
    if (mode === 'DRAW') {
      setAnimatingLabel('Drawing Tournament Groups...');
      if (soundOn) playDrawTick();
      await new Promise((r) => setTimeout(r, 950));
    }
    try {
      await onApiCall('/groups/generate', 'POST', {
        numGroups: Number(numGroups),
        minPerGroup: Number(minPerGroup),
        maxPerGroup: Number(maxPerGroup),
        targetTeamCount: Number(targetTeamCount),
        selectedTeamIds,
        constraints,
        mode,
      });
      setExcludedTeamIds([]);
      if (soundOn) playDrawTick();
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setAnimatingLabel('');
    }
  }

  async function runFirstMatchDraw(mode) {
    setLocalError('');
    if (mode === 'DRAW') {
      setAnimatingLabel('Drawing First Matches From Each Group...');
      if (soundOn) playDrawTick();
      await new Promise((r) => setTimeout(r, 950));
    }
    try {
      await onApiCall('/groups/draw-matches', 'POST', {
        excludedTeamIds,
        pairAllRound1,
        mode,
      });
      setNextExcludedTeamIds([]);
      if (soundOn) playDrawTick();
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setAnimatingLabel('');
    }
  }

  async function runNextMatchDraw(mode) {
    setLocalError('');
    if (mode === 'DRAW') {
      setAnimatingLabel('Drawing Next Match (Excluding Selected Teams)...');
      if (soundOn) playDrawTick();
      await new Promise((r) => setTimeout(r, 950));
    }
    try {
      await onApiCall('/groups/draw-next-match', 'POST', {
        excludedTeamIds: nextExcludedTeamIds,
        withinGroups: nextWithinGroups,
        pairAll: nextPairAll,
        mode,
      });
      if (soundOn) playDrawTick();
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setAnimatingLabel('');
    }
  }

  function toggleNextExcluded(teamId) {
    const idStr = String(teamId);
    setNextExcludedTeamIds((prev) =>
      prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr]
    );
  }

  function excludePreviouslyDrawnTeams() {
    const ids = new Set();
    for (const m of groupsData?.firstMatchDraw?.matches || []) {
      if (m.teamA?.id) ids.add(String(m.teamA.id));
      if (m.teamB?.id) ids.add(String(m.teamB.id));
    }
    for (const d of groupsData?.nextMatchDraws || []) {
      for (const m of d.matches || []) {
        if (m.teamA?.id) ids.add(String(m.teamA.id));
        if (m.teamB?.id) ids.add(String(m.teamB.id));
      }
    }
    setNextExcludedTeamIds([...ids]);
  }

  function toggleTeamIncluded(teamId) {
    const idStr = String(teamId);
    setSelectedTeamIds((prev) => {
      const next = prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr];
      if (next.length >= 2) setTargetTeamCount(next.length);
      return next;
    });
  }

  function toggleExcludedFromMatch(teamId) {
    const idStr = String(teamId);
    setExcludedTeamIds((prev) =>
      prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr]
    );
  }

  if (readOnly && !groupsData?.groups?.length) {
    return null;
  }

  const teamNameById = (id) =>
    effectiveTeams.find((t) => String(t.id) === String(id))?.name ||
    teams.find((t) => String(t.id) === String(id))?.name ||
    String(id);

  return (
    <div className="rounded-3xl border border-slate-800 bg-[#131722] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-2xl font-black uppercase text-white flex items-center gap-2">
            <Users className="h-5 w-5 text-amber-400" />
            Tournament Groups &amp; First Match Draw
          </h3>
          <p className="text-xs text-slate-400">
            {readOnly
              ? 'Official tournament groups and opening match fixtures'
              : 'Form balanced groups with custom rules, download as PDF, and draw first matches from each group.'}
          </p>
        </div>
        {groupsData?.groups?.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadGroupsPdf(tournament, groupsData)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Download PDF
            </button>
            {canManage && !readOnly && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onApiCall('/groups', 'DELETE')}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            )}
          </div>
        )}
      </div>

      {animatingLabel && (
        <div className="rounded-2xl border border-amber-400 bg-amber-400/15 p-4 text-center text-sm font-black uppercase tracking-wider text-amber-300 animate-pulse">
          🎲 {animatingLabel}
        </div>
      )}

      {localError && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs font-semibold text-rose-200">
          {localError}
        </div>
      )}

      {/* Organiser Group Builder */}
      {canManage && !readOnly && (
        <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Number of Teams</label>
              <input
                type="number"
                min="2"
                max="64"
                value={targetTeamCount}
                onChange={(e) => setTargetTeamCount(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Number of Groups</label>
              <input
                type="number"
                min="2"
                max="26"
                value={numGroups}
                onChange={(e) => setNumGroups(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Min Teams / Group</label>
              <input
                type="number"
                min="1"
                max="32"
                value={minPerGroup}
                onChange={(e) => setMinPerGroup(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Max Teams / Group</label>
              <input
                type="number"
                min="1"
                max="32"
                value={maxPerGroup}
                onChange={(e) => setMaxPerGroup(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
              />
            </div>
          </div>

          {teams.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold uppercase text-slate-400">
                  Registered Teams Included ({selectedTeamIds.length}/{teams.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const allIds = teams.map((t) => String(t.id));
                    setSelectedTeamIds(allIds);
                    setTargetTeamCount(allIds.length);
                  }}
                  className="text-amber-400 hover:underline cursor-pointer"
                >
                  Select All Teams
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {teams.map((tm) => {
                  const on = selectedTeamIds.includes(String(tm.id));
                  return (
                    <button
                      key={tm.id}
                      type="button"
                      onClick={() => toggleTeamIncluded(tm.id)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                        on
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                          : 'border-slate-700 bg-slate-900 text-slate-500 line-through'
                      }`}
                    >
                      {on ? '✓ ' : ''}
                      {tm.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Custom Team & Group Exclusion / Placement Rules */}
          <div className="space-y-3 pt-2 border-t border-slate-800">
            <div className="text-[11px] font-extrabold uppercase text-amber-300">
              Custom Group Rules (Exclude / Place in Group, or Same / Different Pairs)
            </div>

            {/* Clause 1: Team NOT IN / MUST IN specific Group(s) */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Group Exclusion / Assignment Clause (add multiple clauses as needed)
              </div>
              <div className="grid sm:grid-cols-12 gap-2 items-center">
                <select
                  value={groupRuleDraft.teamId}
                  onChange={(e) => setGroupRuleDraft({ ...groupRuleDraft, teamId: e.target.value })}
                  className="sm:col-span-5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                >
                  <option value="">Select Team...</option>
                  {effectiveTeams.map((tm) => (
                    <option key={tm.id} value={tm.id}>{tm.name}</option>
                  ))}
                </select>
                <select
                  value={groupRuleDraft.type}
                  onChange={(e) =>
                    setGroupRuleDraft((d) => ({
                      ...d,
                      type: e.target.value,
                      groupIndices:
                        e.target.value === 'INCLUDE_GROUP' && d.groupIndices.length > 1
                          ? [d.groupIndices[0]]
                          : d.groupIndices,
                    }))
                  }
                  className="sm:col-span-5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-amber-300"
                >
                  <option value="EXCLUDE_GROUP">Should NOT be in Group(s)</option>
                  <option value="INCLUDE_GROUP">MUST be in Group</option>
                </select>
                <button
                  type="button"
                  onClick={addGroupConstraint}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-amber-400 px-3 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">Groups:</span>
                {Array.from({ length: Math.max(2, Math.min(26, Number(numGroups) || 2)) }, (_, gi) => {
                  const selected = groupRuleDraft.groupIndices.includes(gi);
                  const letter = String.fromCharCode(65 + gi);
                  return (
                    <button
                      key={gi}
                      type="button"
                      onClick={() => toggleGroupDraftIndex(gi)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                        selected
                          ? groupRuleDraft.type === 'EXCLUDE_GROUP'
                            ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                            : 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      Group {letter}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clause 2: Team A vs Team B (SAME / DIFFERENT) */}
            <div className="grid sm:grid-cols-12 gap-2">
              <select
                value={ruleDraft.teamAId}
                onChange={(e) => setRuleDraft({ ...ruleDraft, teamAId: e.target.value })}
                className="sm:col-span-4 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
              >
                <option value="">Team A...</option>
                {effectiveTeams.map((tm) => (
                  <option key={tm.id} value={tm.id}>{tm.name}</option>
                ))}
              </select>
              <select
                value={ruleDraft.type}
                onChange={(e) => setRuleDraft({ ...ruleDraft, type: e.target.value })}
                className="sm:col-span-3 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-amber-300"
              >
                <option value="DIFFERENT">Different Groups (≠)</option>
                <option value="SAME">Same Group (=)</option>
              </select>
              <select
                value={ruleDraft.teamBId}
                onChange={(e) => setRuleDraft({ ...ruleDraft, teamBId: e.target.value })}
                className="sm:col-span-3 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
              >
                <option value="">Team B...</option>
                {effectiveTeams.map((tm) => (
                  <option key={tm.id} value={tm.id}>{tm.name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={addConstraint}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-slate-800 border border-slate-700 px-3 py-2 text-xs font-bold text-amber-400 hover:border-amber-400 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Pair
              </button>
            </div>

            {constraints.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {constraints.map((c, idx) => {
                  const typeUpper = String(c.type || '').toUpperCase();
                  if (typeUpper === 'EXCLUDE_GROUP' || typeUpper === 'NOT_IN_GROUP' || typeUpper === 'INCLUDE_GROUP' || typeUpper === 'MUST_IN_GROUP') {
                    const gIndices = Array.isArray(c.groupIndices)
                      ? c.groupIndices
                      : c.groupIndex !== undefined
                        ? [Number(c.groupIndex)]
                        : [];
                    const gNames = gIndices.map((gi) => `Group ${String.fromCharCode(65 + Number(gi))}`).join(', ');
                    const isExclude = typeUpper === 'EXCLUDE_GROUP' || typeUpper === 'NOT_IN_GROUP';
                    return (
                      <span key={idx} className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-[11px]">
                        <strong className="text-white">{teamNameById(c.teamId ?? c.teamAId)}</strong>
                        <span className={isExclude ? 'text-rose-400 font-black' : 'text-emerald-400 font-black'}>
                          {isExclude ? 'NOT IN' : 'MUST IN'}
                        </span>
                        <strong className="text-amber-300">{gNames}</strong>
                        <button
                          type="button"
                          onClick={() => setConstraints((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-rose-400 hover:text-rose-300 cursor-pointer ml-1"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  }
                  return (
                    <span key={idx} className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-[11px]">
                      <strong className="text-white">{teamNameById(c.teamAId)}</strong>
                      <span className={c.type === 'SAME' ? 'text-emerald-400 font-black' : 'text-rose-400 font-black'}>
                        {c.type === 'SAME' ? 'SAME GROUP' : 'DIFFERENT GROUPS'}
                      </span>
                      <strong className="text-white">{teamNameById(c.teamBId)}</strong>
                      <button
                        type="button"
                        onClick={() => setConstraints((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-400 hover:text-rose-300 cursor-pointer ml-1"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy || Boolean(animatingLabel)}
              onClick={() => runGroupFormation('DRAW')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-xs font-black uppercase text-slate-950 hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              <Dices className="h-4 w-4" /> Form Groups via Draw
            </button>
            <button
              type="button"
              disabled={busy || Boolean(animatingLabel)}
              onClick={() => runGroupFormation('RANDOM')}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 py-3 text-xs font-black uppercase text-amber-300 hover:bg-amber-400/20 disabled:opacity-50 cursor-pointer"
            >
              <Shuffle className="h-4 w-4" /> Form Groups Randomly
            </button>
          </div>
        </div>
      )}

      {/* Formed Groups Result + Per-Team Include/Exclude for First Match Draw */}
      {groupsData?.groups?.length > 0 && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            {groupsData.groups.map((grp) => (
              <div key={grp.id} className="rounded-2xl border border-slate-800 bg-[#0d1018] p-4 space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="font-display text-lg font-black uppercase text-amber-400">{grp.name}</span>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
                    {grp.teams.length} Teams
                  </span>
                </div>
                <div className="space-y-1.5">
                  {grp.teams.map((tm, idx) => {
                    const isExcluded = excludedTeamIds.includes(String(tm.id));
                    return (
                      <div
                        key={tm.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                          isExcluded
                            ? 'border-slate-800/70 bg-slate-900/40 opacity-60'
                            : 'border-slate-800 bg-[#131722]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10px] font-mono text-slate-500">{idx + 1}.</span>
                          {tm.logo_url ? (
                            <img src={tm.logo_url} alt={tm.name} className="h-5 w-5 rounded object-cover shrink-0" />
                          ) : (
                            <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: tm.color || '#eab308' }} />
                          )}
                          <span className={`font-bold truncate ${isExcluded ? 'line-through text-slate-400' : 'text-white'}`}>
                            {tm.name}
                          </span>
                        </div>
                        {canManage && !readOnly && (
                          <button
                            type="button"
                            onClick={() => toggleExcludedFromMatch(tm.id)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold cursor-pointer shrink-0 ${
                              isExcluded
                                ? 'border border-rose-500/40 bg-rose-500/15 text-rose-300'
                                : 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                            }`}
                            title="Include or Exclude from First Match Draw"
                          >
                            {isExcluded ? (
                              <>
                                <Ban className="h-2.5 w-2.5" /> Excluded
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-2.5 w-2.5" /> Included
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Draw First Matches From Each Group Controls */}
          {canManage && !readOnly && (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-400/5 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold uppercase text-amber-300 flex items-center gap-1.5">
                    <Swords className="h-4 w-4" /> First Match Draw From Each Group
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Toggle Included / Excluded on any team above before drawing first matches.
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pairAllRound1}
                    onChange={(e) => setPairAllRound1(e.target.checked)}
                    className="h-4 w-4 accent-amber-400 cursor-pointer"
                  />
                  Pair All Included Teams (Round 1)
                </label>
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy || Boolean(animatingLabel)}
                  onClick={() => runFirstMatchDraw('DRAW')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                >
                  <Dices className="h-4 w-4" /> Draw First Matches
                </button>
                <button
                  type="button"
                  disabled={busy || Boolean(animatingLabel)}
                  onClick={() => runFirstMatchDraw('RANDOM')}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-xs font-black uppercase text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                >
                  <Shuffle className="h-4 w-4" /> Random First Matches
                </button>
              </div>
            </div>
          )}

          {/* Drawn First Matches Result */}
          {groupsData.firstMatchDraw?.matches?.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between">
                <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                  <Swords className="h-4 w-4" /> Drawn First Matches ({groupsData.firstMatchDraw.matches.length})
                </div>
                <button
                  type="button"
                  onClick={() => downloadGroupsPdf(tournament, groupsData)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:underline cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Save Matches &amp; Groups PDF
                </button>
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {groupsData.firstMatchDraw.matches.map((m) => (
                  <div key={m.id} className="rounded-2xl border border-emerald-500/30 bg-[#0d1018] p-3.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                      Match {m.matchNumber} • {m.groupName}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-sm font-black text-white">
                      <span className="truncate">{m.teamA?.name}</span>
                      <span className="rounded-lg bg-amber-400/15 px-2 py-0.5 text-[10px] font-black text-amber-300 shrink-0">
                        VS
                      </span>
                      <span className="truncate text-right">{m.teamB?.name}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Draw Next Match (Excluding Selected Teams) */}
              {canManage && !readOnly && (
                <div className="mt-4 rounded-2xl border border-sky-400/35 bg-sky-500/5 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold uppercase text-sky-300 flex items-center gap-1.5">
                        <Swords className="h-4 w-4" /> Draw Next Match (Exclude Selected Teams)
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Tap any teams below to exclude them (e.g. teams that already played or have a bye) before drawing the next match.
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={excludePreviouslyDrawnTeams}
                        className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-400/25 cursor-pointer"
                      >
                        Exclude Already-Drawn Teams
                      </button>
                      {nextExcludedTeamIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setNextExcludedTeamIds([])}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-slate-300 hover:text-white cursor-pointer"
                        >
                          Clear ({nextExcludedTeamIds.length})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Team Include/Exclude Selector Grid for Next Match */}
                  <div className="flex flex-wrap gap-1.5">
                    {groupsData.groups.flatMap((grp) =>
                      (grp.teams || []).map((tm) => {
                        const isExcl = nextExcludedTeamIds.includes(String(tm.id));
                        return (
                          <button
                            key={`next-${grp.id}-${tm.id}`}
                            type="button"
                            onClick={() => toggleNextExcluded(tm.id)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                              isExcl
                                ? 'border-rose-500/40 bg-rose-500/15 text-rose-300 line-through opacity-75'
                                : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                            }`}
                          >
                            {isExcl ? <Ban className="h-2.5 w-2.5 shrink-0" /> : <CheckCircle2 className="h-2.5 w-2.5 shrink-0" />}
                            <span>{tm.name}</span>
                            <span className="text-[9px] font-black opacity-75">({grp.name})</span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-bold text-slate-200">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={nextWithinGroups}
                        onChange={(e) => setNextWithinGroups(e.target.checked)}
                        className="h-4 w-4 accent-sky-400 cursor-pointer"
                      />
                      Keep Within Each Group
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={nextPairAll}
                        onChange={(e) => setNextPairAll(e.target.checked)}
                        className="h-4 w-4 accent-sky-400 cursor-pointer"
                      />
                      Pair All Remaining Teams
                    </label>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={busy || Boolean(animatingLabel)}
                      onClick={() => runNextMatchDraw('DRAW')}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-400 py-2.5 text-xs font-black uppercase text-slate-950 hover:bg-sky-300 disabled:opacity-50 cursor-pointer"
                    >
                      <Dices className="h-4 w-4" /> Draw Next Match
                    </button>
                    <button
                      type="button"
                      disabled={busy || Boolean(animatingLabel)}
                      onClick={() => runNextMatchDraw('RANDOM')}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-sky-400/15 py-2.5 text-xs font-black uppercase text-sky-300 hover:bg-sky-400/25 disabled:opacity-50 cursor-pointer"
                    >
                      <Shuffle className="h-4 w-4" /> Random Next Match
                    </button>
                  </div>
                </div>
              )}

              {/* Drawn Next Match Rounds */}
              {Array.isArray(groupsData.nextMatchDraws) && groupsData.nextMatchDraws.length > 0 && (
                <div className="space-y-3 pt-2">
                  {groupsData.nextMatchDraws.map((roundDraw) => (
                    <div key={roundDraw.id} className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                          <Swords className="h-4 w-4" />
                          {roundDraw.label || `Round ${roundDraw.roundNumber}`} ({roundDraw.matches?.length || 0})
                          {roundDraw.excludedTeamIds?.length > 0 && (
                            <span className="text-[10px] font-bold text-slate-400 normal-case">
                              • {roundDraw.excludedTeamIds.length} excluded
                            </span>
                          )}
                        </div>
                        {canManage && !readOnly && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onApiCall(`/groups/next-matches?id=${encodeURIComponent(roundDraw.id)}`, 'DELETE')}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" /> Remove
                          </button>
                        )}
                      </div>
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {(roundDraw.matches || []).map((m) => (
                          <div key={m.id} className="rounded-2xl border border-sky-500/35 bg-[#0d1018] p-3.5">
                            <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                              Match {m.matchNumber} • {m.groupName}
                            </div>
                            <div className="mt-1.5 flex items-center justify-between gap-2 text-sm font-black text-white">
                              <span className="truncate">{m.teamA?.name}</span>
                              <span className="rounded-lg bg-sky-400/15 px-2 py-0.5 text-[10px] font-black text-sky-300 shrink-0">
                                VS
                              </span>
                              <span className="truncate text-right">{m.teamB?.name}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
