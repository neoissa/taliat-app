import React, { useState, useMemo } from 'react';
import { db } from '../../firebase';
import { doc, setDoc } from 'firebase/firestore';
import {
  MERIT_BADGES,
  TOTAL_EAGLE_REQUIRED_FOR_RANK,
  TOTAL_MERIT_BADGES_FOR_EAGLE,
} from '../../data/meritBadges';
import {
  Medal,
  Sparkles,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  CheckCheck,
  Bookmark,
  Star,
} from 'lucide-react';
import StatusPill from './StatusPill';

function getStepState(val) {
  if (val === true || val?.completed === true || val?.approved === true) return 'done';
  if (val === 'pending' || val?.pending === true) return 'pending';
  return 'not-started';
}

function getBadgeStats(badge, progressMap) {
  const p = progressMap[badge.id];
  const reqs = badge.requirements || [];
  const total = reqs.length;
  if (!p) {
    return { status: 'not-started', approved: 0, pending: 0, total, percentage: 0, planned: false };
  }
  const steps = p.steps || {};
  let approved = 0;
  let pending = 0;
  reqs.forEach(r => {
    const st = getStepState(steps[r.id] ?? steps[String(r.id)]);
    if (st === 'done') approved++;
    else if (st === 'pending') pending++;
  });
  const isCompleted = p.completed === true || (total > 0 && approved === total);
  const status = isCompleted
    ? 'done'
    : pending > 0
    ? 'pending'
    : approved > 0
    ? 'in-progress'
    : 'not-started';
  const percentage = isCompleted ? 100 : total > 0 ? Math.round((approved / total) * 100) : 0;
  return { status, approved, pending, total, percentage, planned: !!p.planned };
}

export default function UnifiedMeritBadgesView({
  currentUser,
  roleCtx,
  activeScout,
  activeScoutId,
  meritBadgeProgress,
  mergedEvents,
  searchQuery,
  initialFilter = 'in-progress',
}) {
  const [filter, setFilter] = useState(initialFilter); // 'in-progress' | 'eagle' | 'completed' | 'mania' | 'pending' | 'all'
  const [expandedBadgeId, setExpandedBadgeId] = useState(null);
  const [busyKey, setBusyKey] = useState('');
  const [toast, setToast] = useState('');

  const maniaEvent = useMemo(
    () => mergedEvents.find(e => (e.title || '').toLowerCase().includes('merit badge mania')) || null,
    [mergedEvents]
  );

  // Precompute stats for all 137 badges
  const badgesWithStats = useMemo(() => {
    return MERIT_BADGES.map(b => ({
      badge: b,
      stats: getBadgeStats(b, meritBadgeProgress),
    }));
  }, [meritBadgeProgress]);

  const counts = useMemo(() => {
    let earned = 0;
    let eagleEarned = 0;
    let inProgress = 0;
    let planned = 0;
    let pendingBadges = 0;
    badgesWithStats.forEach(({ badge, stats }) => {
      if (stats.status === 'done') {
        earned++;
        if (badge.eagleRequired) eagleEarned++;
      } else if (stats.approved > 0 || stats.pending > 0) {
        inProgress++;
      }
      if (stats.planned && stats.status !== 'done') planned++;
      if (stats.pending > 0) pendingBadges++;
    });
    return { earned, eagleEarned, inProgress, planned, pendingBadges };
  }, [badgesWithStats]);

  const q = (searchQuery || '').trim().toLowerCase();

  const visibleBadges = useMemo(() => {
    return badgesWithStats
      .filter(({ badge, stats }) => {
        if (q) {
          const hay = `${badge.name} ${badge.category || ''} ${badge.description || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (filter === 'in-progress') return stats.status === 'in-progress' || stats.status === 'pending' || stats.planned;
        if (filter === 'eagle') return !!badge.eagleRequired;
        if (filter === 'completed') return stats.status === 'done';
        if (filter === 'mania') return stats.planned;
        if (filter === 'pending') return stats.pending > 0;
        return true;
      })
      .sort((a, b) => {
        // Pending first, then Eagle required, then alphabetical
        if (a.stats.pending !== b.stats.pending) return b.stats.pending - a.stats.pending;
        if (a.badge.eagleRequired !== b.badge.eagleRequired) return a.badge.eagleRequired ? -1 : 1;
        return a.badge.name.localeCompare(b.badge.name);
      });
  }, [badgesWithStats, filter, q]);

  const progressCol = `user_progress/${activeScoutId}/merit_badges`;

  const handleTogglePlanned = async (badge) => {
    if (!activeScoutId || (!roleCtx.canApprove && !roleCtx.canSubmitForReview)) return;
    const existing = meritBadgeProgress[badge.id] || {};
    const nextPlanned = !existing.planned;
    try {
      await setDoc(
        doc(db, progressCol, badge.id),
        {
          ...existing,
          planned: nextPlanned,
          plannedAt: nextPlanned ? new Date().toISOString() : null,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      setToast(nextPlanned ? `Added ${badge.name} to Planned / Mania` : `Removed ${badge.name} from Planned`);
      setTimeout(() => setToast(''), 2500);
    } catch (err) {
      console.error('Toggle planned error:', err);
    }
  };

  const handleToggleStep = async (badge, req) => {
    if (!activeScoutId || (!roleCtx.canApprove && !roleCtx.canSubmitForReview)) return;
    const existing = meritBadgeProgress[badge.id] || {};
    const currentSteps = existing.steps || {};
    const currentState = getStepState(currentSteps[req.id] ?? currentSteps[String(req.id)]);
    const key = `${badge.id}-${req.id}`;
    setBusyKey(key);

    try {
      if (roleCtx.canApprove) {
        const nextVal = currentState === 'done' ? false : true;
        const steps = { ...currentSteps, [req.id]: nextVal };
        const total = badge.requirements?.length || 0;
        const approvedCount = (badge.requirements || []).filter(r => getStepState(steps[r.id] ?? steps[String(r.id)]) === 'done').length;
        const isFullyDone = total > 0 && approvedCount === total;
        const today = new Date().toISOString().split('T')[0];
        const leaderName = currentUser.fullName || currentUser.username || 'Leader';

        await setDoc(
          doc(db, progressCol, badge.id),
          {
            ...existing,
            steps,
            completed: isFullyDone,
            pending: false,
            dateCompleted: isFullyDone ? (existing.dateCompleted || today) : '',
            completedDate: isFullyDone ? (existing.completedDate || today) : '',
            counselorName: existing.counselorName || leaderName,
            approvedBy: currentUser.uid,
            approvedByName: leaderName,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        setToast(nextVal ? `Signed off ${badge.name} #${req.id}` : `Reopened ${badge.name} #${req.id}`);
        setTimeout(() => setToast(''), 2500);
      } else if (roleCtx.canSubmitForReview) {
        if (currentState === 'done') return;
        const nextVal = currentState === 'pending' ? false : 'pending';
        await setDoc(
          doc(db, progressCol, badge.id),
          {
            ...existing,
            steps: { ...currentSteps, [req.id]: nextVal },
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        setToast(nextVal === 'pending' ? `Submitted #${req.id} for review` : `Canceled review request`);
        setTimeout(() => setToast(''), 2500);
      }
    } catch (err) {
      console.error('Merit badge step toggle error:', err);
    } finally {
      setBusyKey('');
    }
  };

  const handleApproveAllBadge = async (badge) => {
    if (!roleCtx.canApprove || !activeScoutId) return;
    const existing = meritBadgeProgress[badge.id] || {};
    const allSteps = { ...(existing.steps || {}) };
    (badge.requirements || []).forEach(r => {
      allSteps[r.id] = true;
    });
    const today = new Date().toISOString().split('T')[0];
    const leaderName = currentUser.fullName || currentUser.username || 'Leader';
    try {
      await setDoc(
        doc(db, progressCol, badge.id),
        {
          ...existing,
          steps: allSteps,
          completed: true,
          pending: false,
          dateCompleted: existing.dateCompleted || today,
          completedDate: existing.completedDate || today,
          counselorName: existing.counselorName || leaderName,
          approvedBy: currentUser.uid,
          approvedByName: leaderName,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      setToast(`Certified ${badge.name} as 100% Completed`);
      setTimeout(() => setToast(''), 3000);
    } catch (err) {
      console.error('Approve all badge error:', err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Merit Badges</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {activeScout?.fullName || activeScout?.username || 'Scout'} · Track Eagle-required badges, electives, and Merit Badge Mania prep
          </p>
        </div>
        {toast && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{toast}</span>
          </div>
        )}
      </div>

      {/* ── KPI SUMMARY + MERIT BADGE MANIA STATUS ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="unified-card p-4">
          <div className="text-xs font-semibold text-slate-500">Total Earned</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {counts.earned} <span className="text-sm font-medium text-slate-400">/ {TOTAL_MERIT_BADGES_FOR_EAGLE}</span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
            <div
              className="h-full bg-[#1B4332] rounded-full"
              style={{ width: `${Math.min(100, Math.round((counts.earned / TOTAL_MERIT_BADGES_FOR_EAGLE) * 100))}%` }}
            />
          </div>
        </div>

        <div className="unified-card p-4">
          <div className="text-xs font-semibold text-slate-500">Eagle Required</div>
          <div className="text-2xl font-bold text-[#1B4332] mt-1">
            {counts.eagleEarned} <span className="text-sm font-medium text-slate-400">/ {TOTAL_EAGLE_REQUIRED_FOR_RANK}</span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
            <div
              className="h-full bg-[#1B4332] rounded-full"
              style={{ width: `${Math.min(100, Math.round((counts.eagleEarned / TOTAL_EAGLE_REQUIRED_FOR_RANK) * 100))}%` }}
            />
          </div>
        </div>

        <div className="unified-card p-4">
          <div className="text-xs font-semibold text-slate-500">In Progress</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{counts.inProgress}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            {counts.pendingBadges > 0 ? `${counts.pendingBadges} with pending review` : 'Active workbooks'}
          </div>
        </div>

        <div className="unified-card p-4 border-amber-200 bg-amber-50/40">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#D97706]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Merit Badge Mania</span>
          </div>
          <div className="text-base font-bold text-slate-900 mt-1">
            {counts.planned} Planned
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5 truncate">
            {maniaEvent ? `Next: ${maniaEvent.date}` : 'Tag badges to prep'}
          </div>
        </div>
      </div>

      {/* ── ONE-TAP FILTER BAR ── */}
      <div className="flex items-center gap-2 flex-wrap">
        {[
          { id: 'in-progress', label: `In Progress (${counts.inProgress + counts.planned})` },
          { id: 'eagle', label: 'Eagle Required' },
          { id: 'completed', label: `Completed (${counts.earned})` },
          { id: 'mania', label: `Mania / Planned (${counts.planned})` },
          ...(counts.pendingBadges > 0 ? [{ id: 'pending', label: `Pending Review (${counts.pendingBadges})` }] : []),
          { id: 'all', label: `All (${MERIT_BADGES.length})` },
        ].map(pill => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? pill.id === 'pending' || pill.id === 'mania'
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

      {/* ── FILTERABLE MERIT BADGE GRID ── */}
      {visibleBadges.length === 0 ? (
        <div className="unified-card p-8 text-center">
          <Medal className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">No merit badges match this filter.</p>
          <button
            type="button"
            onClick={() => setFilter('eagle')}
            className="mt-3 min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
          >
            Browse Eagle-Required Badges
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleBadges.map(({ badge, stats }) => {
            const isExpanded = expandedBadgeId === badge.id;
            const entry = meritBadgeProgress[badge.id] || {};
            const steps = entry.steps || {};

            return (
              <div
                key={badge.id}
                className={`unified-card overflow-hidden transition-all ${
                  isExpanded ? 'md:col-span-2 ring-2 ring-[#1B4332]/20 border-[#1B4332]/40' : ''
                }`}
              >
                {/* Card Summary Header */}
                <div className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        {badge.eagleRequired && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#E8F3EE] text-[#1B4332] border border-[#1B4332]/20">
                            <Star className="w-3 h-3 fill-current" />
                            Eagle Required
                          </span>
                        )}
                        {stats.planned && stats.status !== 'done' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                            Mania / Planned
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-slate-900">{badge.name}</h3>
                      {badge.category && (
                        <p className="text-xs text-slate-500 mt-0.5">{badge.category}</p>
                      )}
                    </div>

                    <StatusPill
                      status={stats.status === 'in-progress' ? 'pending' : stats.status}
                      label={
                        stats.status === 'done'
                          ? 'Done'
                          : stats.pending > 0
                          ? `${stats.pending} Pending Review`
                          : stats.status === 'in-progress'
                          ? `${stats.percentage}% In Progress`
                          : 'Not Started'
                      }
                      size="xs"
                    />
                  </div>

                  {/* Progress Bar */}
                  <div className="mt-3">
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          stats.status === 'done' ? 'bg-emerald-600' : 'bg-[#1B4332]'
                        }`}
                        style={{ width: `${stats.percentage}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between mt-1.5 text-xs text-slate-500">
                      <span>{stats.approved} of {stats.total} requirements signed</span>
                      <span>{stats.percentage}%</span>
                    </div>
                  </div>

                  {/* Action Row */}
                  <div className="mt-4 flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setExpandedBadgeId(isExpanded ? null : badge.id)}
                      className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>{isExpanded ? 'Hide Requirements' : 'View Requirements'}</span>
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>

                    {(roleCtx.canApprove || roleCtx.canSubmitForReview) && stats.status !== 'done' && (
                      <button
                        type="button"
                        onClick={() => handleTogglePlanned(badge)}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          stats.planned
                            ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        <span>{stats.planned ? 'Planned' : 'Plan'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Requirements Accordion */}
                {isExpanded && (
                  <div className="border-t border-slate-200 bg-slate-50/60">
                    {/* Quick Tools Bar */}
                    <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
                      <div className="flex items-center gap-3 flex-wrap text-xs">
                        {badge.packetPdfUrl && (
                          <a
                            href={badge.packetPdfUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#1B4332] hover:underline"
                          >
                            <span>Workbook PDF</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {badge.scoutingOrgUrl && (
                          <a
                            href={badge.scoutingOrgUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:underline"
                          >
                            <span>Official Pamphlet</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>

                      {roleCtx.canApprove && stats.status !== 'done' && (
                        <button
                          type="button"
                          onClick={() => handleApproveAllBadge(badge)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCheck className="w-4 h-4" />
                          <span>Sign Off Entire Badge</span>
                        </button>
                      )}
                    </div>

                    {/* Requirements List */}
                    <div className="divide-y divide-slate-200/70">
                      {(badge.requirements || []).map(req => {
                        const st = getStepState(steps[req.id] ?? steps[String(req.id)]);
                        const key = `${badge.id}-${req.id}`;
                        const isBusy = busyKey === key;

                        return (
                          <div
                            key={req.id}
                            className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/80"
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <span className="inline-flex items-center justify-center min-w-[32px] h-7 px-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold shrink-0">
                                {req.id}
                              </span>
                              <div className="min-w-0 flex-1 space-y-1">
                                <p className={`text-sm leading-relaxed ${st === 'done' ? 'text-slate-500' : 'text-slate-800'}`}>
                                  {req.text}
                                </p>
                                <StatusPill status={st} size="xs" />
                              </div>
                            </div>

                            {roleCtx.canApprove ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleStep(badge, req)}
                                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 ${
                                  st === 'done'
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                                    : st === 'pending'
                                    ? 'bg-[#D97706] text-white hover:bg-amber-700'
                                    : 'bg-[#1B4332] text-white hover:bg-[#143326]'
                                }`}
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>{isBusy ? 'Saving...' : st === 'done' ? 'Signed Off' : 'Approve / Sign Off'}</span>
                              </button>
                            ) : roleCtx.canSubmitForReview && st !== 'done' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleStep(badge, req)}
                                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 ${
                                  st === 'pending'
                                    ? 'bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100'
                                    : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                <Clock className="w-4 h-4" />
                                <span>{isBusy ? 'Saving...' : st === 'pending' ? 'Cancel Review' : 'Mark Ready for Review'}</span>
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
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
