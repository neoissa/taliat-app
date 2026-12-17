import React, { useState, useEffect, useMemo } from 'react';
import { db } from '../../firebase';
import { doc, setDoc } from 'firebase/firestore';
import {
  RANKS_DATA,
  getRankCompletionPercentage,
  getLatestAchievedRank,
  getNextIncompleteRank,
} from '../../data/ranksData';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Award,
  CheckCheck,
  Filter,
} from 'lucide-react';
import StatusPill from './StatusPill';
import { dispatchScoutNotification } from '../../utils/notificationPipeline';

function getReqStatus(reqEntry) {
  if (!reqEntry) return 'not-started';
  if (reqEntry === true || reqEntry?.completed === true || reqEntry === 'completed' || reqEntry === 'approved' || reqEntry?.approved === true) {
    return 'done';
  }
  if (reqEntry === 'pending' || reqEntry?.pending === true) {
    return 'pending';
  }
  return 'not-started';
}

export default function UnifiedRanksView({
  currentUser,
  roleCtx,
  activeScout,
  activeScoutId,
  ranksProgress,
  searchQuery,
  statusFilter = 'all',
  onStatusFilterChange,
}) {
  // 7-rank BSA progression (Scout -> Eagle), plus Arrow of Light only if scout has AOL data
  const sevenRanks = useMemo(() => {
    const aolProgress = ranksProgress['arrow_of_light'];
    const hasAol = aolProgress && Object.keys(aolProgress.completedRequirements || aolProgress.steps || {}).length > 0;
    return hasAol ? RANKS_DATA : RANKS_DATA.filter(r => r.id !== 'arrow_of_light');
  }, [ranksProgress]);

  const defaultRank = useMemo(() => getNextIncompleteRank(ranksProgress), [ranksProgress]);
  const [selectedRankId, setSelectedRankId] = useState(defaultRank?.id || 'scout');
  const [collapsedCategories, setCollapsedCategories] = useState({});
  const [busyReqId, setBusyReqId] = useState('');
  const [toast, setToast] = useState('');

  // Auto-select a rank with pending items if user jumped in via "Needs Sign-Off"
  useEffect(() => {
    if (statusFilter === 'pending') {
      const rankWithPending = sevenRanks.find(r => getRankCompletionPercentage(r, ranksProgress).pending > 0);
      if (rankWithPending) setSelectedRankId(rankWithPending.id);
    }
  }, [statusFilter, sevenRanks, ranksProgress]);

  const selectedRank = useMemo(
    () => sevenRanks.find(r => r.id === selectedRankId) || sevenRanks[0],
    [sevenRanks, selectedRankId]
  );

  const activeRankDoc = ranksProgress[selectedRank?.id] || {};
  const reqsMap = activeRankDoc.completedRequirements || activeRankDoc.steps || {};
  const rankStats = getRankCompletionPercentage(selectedRank, ranksProgress);

  const toggleCategory = (catName) => {
    setCollapsedCategories(prev => ({ ...prev, [catName]: !prev[catName] }));
  };

  // Single-click handler for Leaders/Assistants (Approve / Undo) or Scouts (Mark Ready for Review)
  const handleToggleRequirement = async (req) => {
    if (!activeScoutId || !selectedRank) return;
    if (!roleCtx.canApprove && !roleCtx.canSubmitForReview) return;

    const existing = reqsMap[req.id] || {};
    const currentStatus = getReqStatus(existing);
    const docRef = doc(db, 'user_progress', activeScoutId, 'ranks', selectedRank.id);
    const today = new Date().toISOString().split('T')[0];

    setBusyReqId(req.id);

    try {
      if (roleCtx.canApprove) {
        const nextDone = currentStatus !== 'done';
        const reqData = {
          completed: nextDone,
          pending: false,
          notes: existing.notes || '',
          approvedAt: nextDone ? today : '',
          approvedBy: nextDone ? currentUser.uid : '',
          approvedByName: nextDone ? (currentUser.fullName || currentUser.username || 'Leader') : '',
          completedAt: nextDone ? (existing.completedAt || today) : '',
        };

        await setDoc(
          docRef,
          {
            completedRequirements: { [req.id]: reqData },
            steps: { [req.id]: reqData },
          },
          { merge: true }
        );

        // Sync achieved rank on users/{scoutId}
        const simulated = {
          ...ranksProgress,
          [selectedRank.id]: {
            ...activeRankDoc,
            completedRequirements: { ...reqsMap, [req.id]: reqData },
            steps: { ...reqsMap, [req.id]: reqData },
          },
        };
        const newAchieved = getLatestAchievedRank(simulated, activeScout?.rank);
        if (newAchieved?.name && newAchieved.name !== activeScout?.rank) {
          await setDoc(doc(db, 'users', activeScoutId), { rank: newAchieved.name }, { merge: true });
        }

        if (nextDone && activeScoutId !== currentUser?.uid) {
          dispatchScoutNotification({
            recipientUid: activeScoutId,
            scoutEmail: activeScout?.email || null,
            title: `Requirement Signed Off: ${selectedRank.name} (${req.number || req.id})`,
            message: `${currentUser?.fullName || 'Leader'} approved requirement ${req.number || req.id} for ${selectedRank.name}.`,
            type: 'rank',
            priority: 'normal',
            actionUrl: '/#ranks',
            metadata: { rankId: selectedRank.id, reqId: req.id },
          }).catch(() => {});
        }

        setToast(nextDone ? `Signed off Req ${req.number || req.id}` : `Reopened Req ${req.number || req.id}`);
        setTimeout(() => setToast(''), 2500);
      } else if (roleCtx.canSubmitForReview) {
        // Scout cannot uncheck an already leader-approved requirement
        if (currentStatus === 'done') return;
        const nextPending = currentStatus !== 'pending';
        const reqData = {
          completed: false,
          pending: nextPending,
          notes: existing.notes || '',
          submittedAt: nextPending ? today : '',
          completedAt: '',
        };

        await setDoc(
          docRef,
          {
            completedRequirements: { [req.id]: reqData },
            steps: { [req.id]: reqData },
          },
          { merge: true }
        );

        setToast(nextPending ? `Marked Req ${req.number || req.id} ready for review` : `Canceled review request`);
        setTimeout(() => setToast(''), 2500);
      }
    } catch (err) {
      console.error('Rank requirement toggle error:', err);
    } finally {
      setBusyReqId('');
    }
  };

  // Leader 1-click approve all pending in active rank
  const handleApproveAllPendingInRank = async () => {
    if (!roleCtx.canApprove || !activeScoutId || !selectedRank) return;
    const pendingReqs = (selectedRank.categories || [])
      .flatMap(c => c.requirements || [])
      .filter(r => getReqStatus(reqsMap[r.id]) === 'pending');

    if (pendingReqs.length === 0) return;

    const today = new Date().toISOString().split('T')[0];
    const updates = {};
    pendingReqs.forEach(r => {
      const existing = reqsMap[r.id] || {};
      updates[r.id] = {
        completed: true,
        pending: false,
        notes: existing.notes || '',
        approvedAt: today,
        approvedBy: currentUser.uid,
        approvedByName: currentUser.fullName || currentUser.username || 'Leader',
        completedAt: today,
      };
    });

    try {
      await setDoc(
        doc(db, 'user_progress', activeScoutId, 'ranks', selectedRank.id),
        { completedRequirements: updates, steps: updates },
        { merge: true }
      );
      setToast(`Approved ${pendingReqs.length} pending requirement${pendingReqs.length === 1 ? '' : 's'}`);
      setTimeout(() => setToast(''), 3000);
    } catch (err) {
      console.error('Approve all pending error:', err);
    }
  };

  const q = (searchQuery || '').trim().toLowerCase();

  const filteredCategories = useMemo(() => {
    if (!selectedRank?.categories) return [];
    return selectedRank.categories
      .map(cat => {
        const filteredReqs = (cat.requirements || []).filter(req => {
          const st = getReqStatus(reqsMap[req.id]);
          if (statusFilter !== 'all' && st !== statusFilter) return false;
          if (q) {
            const hay = `${req.number || req.id} ${req.text} ${cat.name}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        return { ...cat, filteredReqs };
      })
      .filter(cat => cat.filteredReqs.length > 0);
  }, [selectedRank, reqsMap, statusFilter, q]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Rank Progression</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {activeScout?.fullName || activeScout?.username || 'Scout'} ·{' '}
            {roleCtx.canApprove
              ? 'Click any requirement to sign off immediately'
              : roleCtx.canSubmitForReview
              ? 'Mark completed items ready for leader review'
              : 'Read-only advancement checklist'}
          </p>
        </div>
        {toast && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{toast}</span>
          </div>
        )}
      </div>

      {/* ── VISUAL 7-RANK PROGRESSION STEPPER ── */}
      <div className="unified-card p-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {sevenRanks.map((rank, index) => {
            const stats = getRankCompletionPercentage(rank, ranksProgress);
            const isSelected = rank.id === selectedRank?.id;
            const isComplete = stats.percentage === 100 && stats.total > 0;
            return (
              <button
                key={rank.id}
                type="button"
                onClick={() => setSelectedRankId(rank.id)}
                className={`relative min-w-[116px] flex-1 min-h-[68px] p-3 rounded-xl border text-left transition-all cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-[#1B4332] border-[#1B4332] text-white shadow-sm'
                    : isComplete
                    ? 'bg-emerald-50/70 border-emerald-200 text-slate-900 hover:border-emerald-300'
                    : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className={`text-[11px] font-bold ${isSelected ? 'text-emerald-200' : 'text-slate-400'}`}>
                    {index + 1}
                  </span>
                  {isComplete ? (
                    <CheckCircle2 className={`w-4 h-4 ${isSelected ? 'text-emerald-300' : 'text-emerald-600'}`} />
                  ) : stats.pending > 0 ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#D97706] text-white">
                      {stats.pending}
                    </span>
                  ) : null}
                </div>
                <div className="text-xs font-bold truncate">{rank.name}</div>
                <div className={`text-[11px] mt-0.5 ${isSelected ? 'text-emerald-100' : 'text-slate-500'}`}>
                  {stats.percentage}% · {stats.completed}/{stats.total}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── ACTIVE RANK SUMMARY + FILTER BAR ── */}
      {selectedRank && (
        <div className="unified-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <Award className="w-5 h-5 text-[#1B4332]" />
                <h2 className="text-lg font-bold text-slate-900">{selectedRank.name} Rank</h2>
                <StatusPill
                  status={rankStats.percentage === 100 ? 'done' : rankStats.pending > 0 ? 'pending' : 'not-started'}
                  label={
                    rankStats.percentage === 100
                      ? 'Rank Complete'
                      : `${rankStats.completed} of ${rankStats.total} Done`
                  }
                />
              </div>
              {selectedRank.description && (
                <p className="text-xs text-slate-500 mt-1">{selectedRank.description}</p>
              )}
            </div>

            {roleCtx.canApprove && rankStats.pending > 0 && (
              <button
                type="button"
                onClick={handleApproveAllPendingInRank}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D97706] hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Approve All Pending ({rankStats.pending})</span>
              </button>
            )}
          </div>

          {/* Visual Progress Bar */}
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
            <div
              className="h-full bg-[#1B4332] rounded-full transition-all duration-300"
              style={{ width: `${rankStats.percentage}%` }}
            />
          </div>

          {/* One-Tap Status Filter Pills */}
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 mr-1">
              <Filter className="w-3.5 h-3.5" />
              Filter:
            </span>
            {[
              { id: 'all', label: `All (${rankStats.total})` },
              { id: 'pending', label: `Pending Review (${rankStats.pending})` },
              { id: 'not-started', label: `Not Started (${rankStats.total - rankStats.completed - rankStats.pending})` },
              { id: 'done', label: `Done (${rankStats.completed})` },
            ].map((pill) => {
              const active = statusFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => onStatusFilterChange && onStatusFilterChange(pill.id)}
                  className={`min-h-[44px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? pill.id === 'pending'
                        ? 'bg-[#D97706] text-white border-[#D97706]'
                        : 'bg-[#1B4332] text-white border-[#1B4332]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── COLLAPSIBLE CATEGORY ACCORDION CARDS ── */}
      {filteredCategories.length === 0 ? (
        <div className="unified-card p-8 text-center">
          <p className="text-sm font-semibold text-slate-700">No requirements match the current filter.</p>
          <button
            type="button"
            onClick={() => onStatusFilterChange && onStatusFilterChange('all')}
            className="mt-3 min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Show All Requirements
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCategories.map((cat) => {
            const isCollapsed = !!collapsedCategories[cat.name];
            const catTotal = cat.requirements.length;
            const catDone = cat.requirements.filter(r => getReqStatus(reqsMap[r.id]) === 'done').length;
            const catPct = catTotal > 0 ? Math.round((catDone / catTotal) * 100) : 0;

            return (
              <div key={cat.name} className="unified-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleCategory(cat.name)}
                  className="w-full min-h-[56px] px-5 py-3.5 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/80 transition-colors cursor-pointer text-left"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-sm font-bold text-slate-900">{cat.name}</h3>
                      <span className="text-xs font-semibold text-slate-500">
                        {catDone}/{catTotal}
                      </span>
                    </div>
                    <div className="w-40 max-w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1.5">
                      <div className="h-full bg-[#1B4332] rounded-full transition-all" style={{ width: `${catPct}%` }} />
                    </div>
                  </div>
                  {isCollapsed ? (
                    <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
                  )}
                </button>

                {!isCollapsed && (
                  <div className="border-t border-slate-100 divide-y divide-slate-100">
                    {cat.filteredReqs.map((req) => {
                      const entry = reqsMap[req.id] || {};
                      const status = getReqStatus(entry);
                      const isBusy = busyReqId === req.id;

                      return (
                        <div
                          key={req.id}
                          className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 transition-colors"
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <span className="inline-flex items-center justify-center min-w-[36px] h-7 px-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold shrink-0 mt-0.5">
                              {req.number || req.id}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className={`text-sm leading-relaxed ${status === 'done' ? 'text-slate-500' : 'text-slate-800'}`}>
                                {req.text}
                              </p>
                              <div className="flex items-center gap-2 flex-wrap">
                                <StatusPill status={status} size="xs" />
                                {status === 'done' && entry.approvedAt && (
                                  <span className="text-[11px] text-slate-400">
                                    Signed {entry.approvedAt}
                                    {entry.approvedByName ? ` by ${entry.approvedByName}` : ''}
                                  </span>
                                )}
                                {status === 'pending' && entry.submittedAt && (
                                  <span className="text-[11px] text-amber-700">
                                    Submitted {entry.submittedAt}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Role-Specific Action Control */}
                          {roleCtx.canApprove ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleRequirement(req)}
                              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
                                status === 'done'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                                  : status === 'pending'
                                  ? 'bg-[#D97706] text-white hover:bg-amber-700'
                                  : 'bg-[#1B4332] text-white hover:bg-[#143326]'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>
                                {isBusy
                                  ? 'Saving...'
                                  : status === 'done'
                                  ? 'Signed Off'
                                  : 'Approve / Sign Off'}
                              </span>
                            </button>
                          ) : roleCtx.canSubmitForReview && status !== 'done' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleRequirement(req)}
                              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
                                status === 'pending'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100'
                                  : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <Clock className="w-4 h-4" />
                              <span>
                                {isBusy
                                  ? 'Saving...'
                                  : status === 'pending'
                                  ? 'Cancel Review'
                                  : 'Mark Ready for Review'}
                              </span>
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
