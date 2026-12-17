import React, { useMemo, useState } from 'react';
import { db } from '../../firebase';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  Calendar,
  MapPin,
  Clock,
  Award,
  Medal,
  CheckCircle2,
  ArrowRight,
  Bell,
  ClipboardCheck,
  Sparkles,
  Users,
  Backpack,
  HeartHandshake,
} from 'lucide-react';
import StatusPill from './StatusPill';
import { TOTAL_EAGLE_REQUIRED_FOR_RANK, TOTAL_MERIT_BADGES_FOR_EAGLE } from '../../data/meritBadges';

function formatReadableDate(dateStr) {
  if (!dateStr) return 'TBD';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export default function UnifiedDashboard({
  currentUser,
  roleCtx,
  activeScout,
  activeScoutId,
  accessibleScouts,
  summaryStats,
  mergedEvents,
  eventRsvps,
  onNavigate,
  onJumpToPending,
  searchQuery,
}) {
  const [busyKey, setBusyKey] = useState('');
  const [feedback, setFeedback] = useState('');

  const todayStr = new Date().toISOString().split('T')[0];

  // Next upcoming event (prioritizing Friday sessions or special outings >= today)
  const nextEvent = useMemo(() => {
    const upcoming = mergedEvents.filter(e => (e.date || '') >= todayStr);
    if (upcoming.length > 0) return upcoming[0];
    return mergedEvents[mergedEvents.length - 1] || null;
  }, [mergedEvents, todayStr]);

  // Next Merit Badge Mania event
  const maniaEvent = useMemo(() => {
    return mergedEvents.find(e => (e.title || '').toLowerCase().includes('merit badge mania')) || null;
  }, [mergedEvents]);

  // Active scout RSVP for nextEvent
  const nextEventRsvp = useMemo(() => {
    if (!nextEvent || !activeScoutId) return null;
    return eventRsvps.find(
      r => r.eventId === nextEvent.id && (r.userId === activeScoutId || r.scoutId === activeScoutId)
    ) || null;
  }, [nextEvent, eventRsvps, activeScoutId]);

  const scoutName = activeScout?.fullName || activeScout?.username || 'Scout';

  // Quick 1-click approval from Dashboard for Leaders/Assistants
  const handleQuickApproveRank = async (item) => {
    if (!roleCtx.canApprove || !activeScoutId) return;
    const key = `rank-${item.rankId}-${item.reqId}`;
    setBusyKey(key);
    const today = new Date().toISOString().split('T')[0];
    const reqData = {
      completed: true,
      pending: false,
      approvedAt: today,
      approvedBy: currentUser.uid,
      approvedByName: currentUser.fullName || currentUser.username || 'Leader',
      completedAt: today,
    };
    try {
      await setDoc(
        doc(db, 'user_progress', activeScoutId, 'ranks', item.rankId),
        {
          completedRequirements: { [item.reqId]: reqData },
          steps: { [item.reqId]: reqData },
        },
        { merge: true }
      );
      setFeedback(`Signed off ${item.rankName} Req ${item.number}`);
      setTimeout(() => setFeedback(''), 3000);
    } catch (err) {
      console.error('Quick rank approve error:', err);
    } finally {
      setBusyKey('');
    }
  };

  const handleQuickApproveBadgeStep = async (item) => {
    if (!roleCtx.canApprove || !activeScoutId) return;
    const key = `badge-${item.badgeId}-${item.reqId}`;
    setBusyKey(key);
    try {
      await setDoc(
        doc(db, 'user_progress', activeScoutId, 'merit_badges', item.badgeId),
        {
          steps: { [item.reqId]: true },
          approvedBy: currentUser.uid,
          approvedByName: currentUser.fullName || currentUser.username || 'Leader',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      setFeedback(`Signed off ${item.badgeName} #${item.reqId}`);
      setTimeout(() => setFeedback(''), 3000);
    } catch (err) {
      console.error('Quick badge approve error:', err);
    } finally {
      setBusyKey('');
    }
  };

  const handleQuickVerifyService = async (log) => {
    if (!roleCtx.canApprove) return;
    const key = `service-${log.id}`;
    setBusyKey(key);
    try {
      await updateDoc(doc(db, 'service_logs', log.id), {
        verified: true,
        verifiedBy: currentUser.uid,
        verifiedByName: currentUser.fullName || currentUser.username || currentUser.email,
      });
      setFeedback(`Verified ${log.hours}h service log`);
      setTimeout(() => setFeedback(''), 3000);
    } catch (err) {
      console.error('Quick service verify error:', err);
    } finally {
      setBusyKey('');
    }
  };

  const q = (searchQuery || '').trim().toLowerCase();
  const filteredPendingRanks = summaryStats.pendingRankItems.filter(
    i => !q || i.rankName.toLowerCase().includes(q) || i.text.toLowerCase().includes(q) || String(i.number).toLowerCase().includes(q)
  );
  const filteredPendingBadges = summaryStats.pendingBadgeItems.filter(
    i => !q || i.badgeName.toLowerCase().includes(q) || i.text.toLowerCase().includes(q)
  );
  const filteredPendingService = summaryStats.pendingServiceLogs.filter(
    l => !q || (l.location || '').toLowerCase().includes(q) || (l.notes || '').toLowerCase().includes(q)
  );

  const totalFilteredPending = filteredPendingRanks.length + filteredPendingBadges.length + filteredPendingService.length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {roleCtx.canApprove ? `${scoutName} — Overview` : `Assalāmu ʿAlaykum, ${scoutName}`}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {roleCtx.canApprove
              ? `Viewing ${scoutName} · ${accessibleScouts.length} scout${accessibleScouts.length === 1 ? '' : 's'} in your patrol scope`
              : roleCtx.isParent
              ? `Family view for ${scoutName} · Read-only advancement & schedule overview`
              : 'Your rank progress, upcoming Friday session, and action items'}
          </p>
        </div>

        {feedback && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{feedback}</span>
          </div>
        )}
      </div>

      {/* ── TOP PRIORITY CARDS (3-Column Grid) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Next Event & Prerequisites */}
        <div className="unified-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1B4332]">
                <Calendar className="w-4 h-4" />
                Next Event & Prerequisites
              </span>
              {nextEventRsvp?.status ? (
                <StatusPill
                  status={nextEventRsvp.status === 'going' ? 'done' : nextEventRsvp.status === 'maybe' ? 'pending' : 'not-started'}
                  label={nextEventRsvp.status === 'going' ? 'Going' : nextEventRsvp.status === 'maybe' ? 'Maybe' : 'Not Going'}
                  size="xs"
                />
              ) : (
                <StatusPill status="not-started" label="Open" size="xs" />
              )}
            </div>

            {nextEvent ? (
              <div>
                <h2 className="text-base font-bold text-slate-900 leading-snug">{nextEvent.title}</h2>
                <div className="mt-2 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>
                      {formatReadableDate(nextEvent.date)}
                      {nextEvent.time ? ` · ${nextEvent.time}` : ''}
                    </span>
                  </div>
                  {nextEvent.location && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{nextEvent.location}</span>
                    </div>
                  )}
                  {nextEvent.requiredItems && (
                    <div className="flex items-start gap-2 pt-1">
                      <Backpack className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                      <span className="text-slate-700 line-clamp-2">{nextEvent.requiredItems}</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No upcoming sessions scheduled yet.</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('schedule')}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
          >
            <span>View Full Schedule</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 2. Current Rank Progress */}
        <div className="unified-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1B4332]">
                <Award className="w-4 h-4" />
                Current Rank Progress
              </span>
              <span className="text-xs font-bold text-[#1B4332] bg-[#E8F3EE] px-2.5 py-0.5 rounded-full">
                {summaryStats.targetRankStats.percentage}%
              </span>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Working on: {summaryStats.targetRank?.name || 'Scout'}
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Current Rank: <span className="font-semibold text-slate-700">{summaryStats.achievedRank?.name || activeScout?.rank || 'Scout'}</span>
              </p>

              {/* Progress Bar */}
              <div className="mt-3">
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
                  <div
                    className="h-full bg-[#1B4332] rounded-full transition-all duration-300"
                    style={{ width: `${summaryStats.targetRankStats.percentage}%` }}
                  />
                </div>
                <div className="flex items-center justify-between mt-2 text-xs text-slate-600">
                  <span>
                    <strong className="text-slate-900">{summaryStats.targetRankStats.completed}</strong> of {summaryStats.targetRankStats.total} done
                  </span>
                  {summaryStats.targetRankStats.pending > 0 && (
                    <span className="text-[#D97706] font-semibold">
                      {summaryStats.targetRankStats.pending} pending review
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('ranks')}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            <span>Open Rank Checklist</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 3. Needs Sign-Off (Leaders/Assistants) OR Advancement Snapshot (Scouts/Parents) */}
        {roleCtx.canApprove ? (
          <div className={`unified-card p-5 flex flex-col justify-between gap-4 ${summaryStats.totalPendingCount > 0 ? 'border-amber-300 bg-amber-50/30' : ''}`}>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D97706]">
                  <Bell className="w-4 h-4" />
                  Needs Sign-Off
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${summaryStats.totalPendingCount > 0 ? 'bg-[#D97706] text-white' : 'bg-slate-100 text-slate-600'}`}>
                  {summaryStats.totalPendingCount}
                </span>
              </div>

              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {summaryStats.totalPendingCount > 0
                    ? `${summaryStats.totalPendingCount} item${summaryStats.totalPendingCount === 1 ? '' : 's'} awaiting review`
                    : 'All caught up!'}
                </h2>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <div className="bg-white border border-slate-200 rounded-xl p-2">
                    <div className="text-base font-bold text-slate-900">{summaryStats.pendingRankItems.length}</div>
                    <div className="text-[11px] text-slate-500">Rank Reqs</div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-2">
                    <div className="text-base font-bold text-slate-900">{summaryStats.pendingBadgeItems.length}</div>
                    <div className="text-[11px] text-slate-500">Badge Steps</div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-2">
                    <div className="text-base font-bold text-slate-900">{summaryStats.pendingServiceLogs.length}</div>
                    <div className="text-[11px] text-slate-500">Service Logs</div>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onJumpToPending}
              className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                summaryStats.totalPendingCount > 0
                  ? 'bg-[#D97706] hover:bg-amber-700 text-white'
                  : 'bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700'
              }`}
            >
              <span>Filter Pending Items</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="unified-card p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1B4332]">
                  <Medal className="w-4 h-4" />
                  Badges & Service
                </span>
                {summaryStats.totalPendingCount > 0 && (
                  <StatusPill status="pending" label={`${summaryStats.totalPendingCount} In Review`} size="xs" />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div className="text-lg font-bold text-[#1B4332]">{summaryStats.eagleEarned}/{TOTAL_EAGLE_REQUIRED_FOR_RANK}</div>
                  <div className="text-[11px] text-slate-500">Eagle Badges</div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div className="text-lg font-bold text-slate-900">{summaryStats.earnedBadges}/{TOTAL_MERIT_BADGES_FOR_EAGLE}</div>
                  <div className="text-[11px] text-slate-500">Total Earned</div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div className="text-lg font-bold text-slate-900">{summaryStats.verifiedServiceHours}h</div>
                  <div className="text-[11px] text-slate-500">Service Hrs</div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('merit-badges')}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
            >
              <span>Explore Merit Badges</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* ── IMMEDIATE ACTION ITEMS (Pending Review Queue) ── */}
      <section className="unified-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-[#1B4332]" />
            <h2 className="text-base font-bold text-slate-900">
              {roleCtx.canApprove ? 'Pending Sign-Off Queue' : 'Items Awaiting Leader Review'}
            </h2>
          </div>
          <StatusPill
            status={totalFilteredPending > 0 ? 'pending' : 'done'}
            label={totalFilteredPending > 0 ? `${totalFilteredPending} Pending` : 'None Pending'}
          />
        </div>

        {totalFilteredPending === 0 ? (
          <div className="px-5 py-8 text-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-800">No items pending review for {scoutName}</p>
            <p className="text-xs text-slate-500 mt-1">
              {roleCtx.canApprove
                ? 'Select another scout from the header switcher or open Ranks / Merit Badges to record new sign-offs.'
                : 'Mark requirements ready for review in Ranks or Merit Badges to notify your patrol leader.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredPendingRanks.slice(0, 6).map((item) => {
              const key = `rank-${item.rankId}-${item.reqId}`;
              return (
                <div key={key} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-[#1B4332] bg-[#E8F3EE] px-2 py-0.5 rounded-md">
                        {item.rankName} · Req {item.number}
                      </span>
                      <StatusPill status="pending" size="xs" />
                    </div>
                    <p className="text-sm text-slate-700 line-clamp-2">{item.text}</p>
                  </div>
                  {roleCtx.canApprove && (
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => handleQuickApproveRank(item)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{busyKey === key ? 'Signing...' : 'Approve / Sign Off'}</span>
                    </button>
                  )}
                </div>
              );
            })}

            {filteredPendingBadges.slice(0, 6).map((item) => {
              const key = `badge-${item.badgeId}-${item.reqId}`;
              return (
                <div key={key} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md">
                        {item.badgeName} · #{item.reqId}
                      </span>
                      {item.eagleRequired && (
                        <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                          Eagle Required
                        </span>
                      )}
                      <StatusPill status="pending" size="xs" />
                    </div>
                    <p className="text-sm text-slate-700 line-clamp-2">{item.text}</p>
                  </div>
                  {roleCtx.canApprove && (
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => handleQuickApproveBadgeStep(item)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{busyKey === key ? 'Signing...' : 'Approve / Sign Off'}</span>
                    </button>
                  )}
                </div>
              );
            })}

            {filteredPendingService.slice(0, 4).map((log) => {
              const key = `service-${log.id}`;
              return (
                <div key={key} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md">
                        Service Log · {log.hours}h
                      </span>
                      <StatusPill status="pending" size="xs" />
                    </div>
                    <p className="text-sm text-slate-700">
                      {log.location} ({formatReadableDate(log.date)}) — {log.notes}
                    </p>
                  </div>
                  {roleCtx.canApprove && (
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => handleQuickVerifyService(log)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{busyKey === key ? 'Verifying...' : 'Verify Hours'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── QUICK NAVIGATION STRIP (Merit Badge Mania + Directory) ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('merit-badges')}
          className="unified-card-interactive p-4 text-left flex items-center justify-between gap-4 cursor-pointer min-h-[72px]"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#D97706]" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900">Merit Badge Mania & Tracker</div>
              <div className="text-xs text-slate-500 truncate">
                {maniaEvent ? `${formatReadableDate(maniaEvent.date)} · ` : ''}
                {summaryStats.inProgressBadges} in progress · {summaryStats.earnedBadges} earned
              </div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('directory')}
          className="unified-card-interactive p-4 text-left flex items-center justify-between gap-4 cursor-pointer min-h-[72px]"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#E8F3EE] border border-[#1B4332]/20 flex items-center justify-center shrink-0">
              <HeartHandshake className="w-5 h-5 text-[#1B4332]" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900">Service Logs & 27-Subject Counselors</div>
              <div className="text-xs text-slate-500 truncate">
                {summaryStats.verifiedServiceHours} verified service hrs · Search Michigan Crossroads counselors
              </div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </div>
    </div>
  );
}
