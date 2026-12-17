import { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { filterScoutsForUser, isSuperUser as checkIsSuperUser } from '../utils/patrolScoping';
import { MASTER_CALENDAR_DATA } from '../data/masterCalendarData';
import { RANKS_DATA, getLatestAchievedRank, getNextIncompleteRank, getRankCompletionPercentage } from '../data/ranksData';
import { MERIT_BADGES } from '../data/meritBadges';

/**
 * Derives unified role permissions from the authenticated Firestore user profile.
 * Preserves 100% of existing role checks without altering auth schemas.
 */
export function getRoleContext(currentUser) {
  if (!currentUser) {
    return {
      isOwner: false,
      isSuperUser: false,
      isScoutmaster: false,
      isAssistantScoutmaster: false,
      isLeader: false,
      isParent: false,
      isScout: false,
      canApprove: false,
      canSubmitForReview: false,
      roleBadge: 'Guest',
    };
  }

  const isOwner = currentUser.role === 'owner' || currentUser.isOwner === true || currentUser.email === 'neoissa@gmail.com';
  const superUser = checkIsSuperUser(currentUser);
  const pos = (currentUser.leaderPosition || '').toLowerCase().trim();
  const isScoutmaster = (currentUser.role === 'leader' || currentUser.role === 'admin') && pos === 'scoutmaster';
  const isAssistantScoutmaster = (currentUser.role === 'leader' || currentUser.role === 'admin') && (pos === 'assistant scoutmaster' || pos === 'assistant scout master');
  const isLeader = !isOwner && (
    currentUser.role === 'leader' ||
    currentUser.role === 'admin' ||
    currentUser.role === 'executive' ||
    currentUser.role === 'assistant_leader' ||
    superUser
  );
  const isParent = !isOwner && !isLeader && currentUser.role === 'parent';
  const isScout = !isOwner && !isLeader && !isParent;

  const canApprove = isOwner || isLeader || superUser;
  const canSubmitForReview = isScout;

  let roleBadge = 'Scout';
  if (isOwner) roleBadge = 'Owner';
  else if (isScoutmaster) roleBadge = 'Scoutmaster';
  else if (isAssistantScoutmaster) roleBadge = 'Asst. Scoutmaster';
  else if (currentUser.role === 'admin') roleBadge = 'Admin';
  else if (currentUser.role === 'assistant_leader') roleBadge = 'Asst. Leader';
  else if (isLeader) roleBadge = currentUser.leaderPosition || 'Leader';
  else if (isParent) roleBadge = 'Parent';

  return {
    isOwner,
    isSuperUser: superUser,
    isScoutmaster,
    isAssistantScoutmaster,
    isLeader,
    isParent,
    isScout,
    canApprove,
    canSubmitForReview,
    roleBadge,
  };
}

/**
 * Unified real-time Firestore data hook preserving all existing collections:
 * - users
 * - groups
 * - user_progress/{scoutId}/ranks
 * - user_progress/{scoutId}/merit_badges
 * - events (merged with MASTER_CALENDAR_DATA)
 * - event_rsvps
 * - attendance_sessions
 * - service_logs
 */
export function useScoutTrackerData(currentUser) {
  const roleCtx = useMemo(() => getRoleContext(currentUser), [currentUser]);

  const [allUsers, setAllUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [selectedScoutId, setSelectedScoutId] = useState('');
  const [ranksProgress, setRanksProgress] = useState({});
  const [meritBadgeProgress, setMeritBadgeProgress] = useState({});
  const [firestoreEvents, setFirestoreEvents] = useState([]);
  const [eventRsvps, setEventRsvps] = useState([]);
  const [attendanceSessions, setAttendanceSessions] = useState([]);
  const [serviceLogs, setServiceLogs] = useState([]);
  const [loadingProgress, setLoadingProgress] = useState(true);

  // 1. Groups (patrols)
  useEffect(() => {
    if (!currentUser?.uid) return;
    const unsub = onSnapshot(collection(db, 'groups'), (snap) => {
      setGroups(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(g => !g.archived));
    }, (err) => console.warn('Groups listener error:', err));
    return () => unsub();
  }, [currentUser?.uid]);

  // 2. Users (for Leader/Assistant scout switcher or Parent linked children)
  useEffect(() => {
    if (!currentUser?.uid) return;
    if (!roleCtx.canApprove && !roleCtx.isParent) {
      setAllUsers([currentUser]);
      return;
    }
    const unsub = onSnapshot(collection(db, 'users'), (snap) => {
      setAllUsers(snap.docs.map(d => ({ uid: d.id, ...d.data() })));
    }, (err) => console.warn('Users listener error:', err));
    return () => unsub();
  }, [currentUser?.uid, roleCtx.canApprove, roleCtx.isParent]);

  // Compute accessible scouts list based on role
  const accessibleScouts = useMemo(() => {
    if (!currentUser?.uid) return [];
    if (roleCtx.isScout) {
      return [currentUser];
    }
    if (roleCtx.isParent) {
      const linkedIds = Array.isArray(currentUser.linkedScoutIds) ? currentUser.linkedScoutIds : [];
      const linked = allUsers.filter(u =>
        linkedIds.includes(u.uid) ||
        (Array.isArray(u.parentUids) && u.parentUids.includes(currentUser.uid))
      );
      return linked.sort((a, b) => (a.fullName || a.username || '').localeCompare(b.fullName || b.username || ''));
    }
    // Leader / Assistant / Owner
    const scoped = filterScoutsForUser(allUsers, currentUser, groups, 'all');
    return scoped.sort((a, b) => (a.fullName || a.username || '').localeCompare(b.fullName || b.username || ''));
  }, [allUsers, currentUser, groups, roleCtx.isScout, roleCtx.isParent]);

  // Keep selectedScoutId valid
  useEffect(() => {
    if (!currentUser?.uid) return;
    if (roleCtx.isScout) {
      setSelectedScoutId(currentUser.uid);
      return;
    }
    if (accessibleScouts.length > 0) {
      const stillValid = accessibleScouts.some(s => s.uid === selectedScoutId);
      if (!stillValid) {
        setSelectedScoutId(accessibleScouts[0].uid);
      }
    } else if (roleCtx.canApprove) {
      setSelectedScoutId(currentUser.uid);
    }
  }, [accessibleScouts, selectedScoutId, currentUser?.uid, roleCtx.isScout, roleCtx.canApprove]);

  const activeScoutId = roleCtx.isScout ? currentUser?.uid : (selectedScoutId || accessibleScouts[0]?.uid || currentUser?.uid || '');

  const activeScout = useMemo(() => {
    if (!activeScoutId) return currentUser || null;
    const found = accessibleScouts.find(s => s.uid === activeScoutId) || allUsers.find(u => u.uid === activeScoutId);
    return found || currentUser || null;
  }, [activeScoutId, accessibleScouts, allUsers, currentUser]);

  // 3. Real-time Ranks Progress for activeScoutId
  useEffect(() => {
    if (!activeScoutId) {
      setRanksProgress({});
      setLoadingProgress(false);
      return;
    }
    setLoadingProgress(true);
    const unsub = onSnapshot(collection(db, 'user_progress', activeScoutId, 'ranks'), (snap) => {
      const map = {};
      snap.docs.forEach(d => { map[d.id] = d.data(); });
      setRanksProgress(map);
      setLoadingProgress(false);
    }, (err) => {
      console.warn('Ranks listener error:', err);
      setLoadingProgress(false);
    });
    return () => unsub();
  }, [activeScoutId]);

  // 4. Real-time Merit Badges Progress for activeScoutId
  useEffect(() => {
    if (!activeScoutId) {
      setMeritBadgeProgress({});
      return;
    }
    const unsub = onSnapshot(collection(db, 'user_progress', activeScoutId, 'merit_badges'), (snap) => {
      const map = {};
      snap.docs.forEach(d => { map[d.id] = d.data(); });
      setMeritBadgeProgress(map);
    }, (err) => console.warn('Merit badges listener error:', err));
    return () => unsub();
  }, [activeScoutId]);

  // 5. Real-time Service Logs for activeScoutId
  useEffect(() => {
    if (!activeScoutId) {
      setServiceLogs([]);
      return;
    }
    const q = query(collection(db, 'service_logs'), where('scoutId', '==', activeScoutId));
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      setServiceLogs(list);
    }, (err) => console.warn('Service logs listener error:', err));
    return () => unsub();
  }, [activeScoutId]);

  // 6. Real-time Events
  useEffect(() => {
    if (!currentUser?.uid) return;
    const unsub = onSnapshot(collection(db, 'events'), (snap) => {
      setFirestoreEvents(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (err) => console.warn('Events listener error:', err));
    return () => unsub();
  }, [currentUser?.uid]);

  // 7. Real-time Global RSVPs
  useEffect(() => {
    if (!currentUser?.uid) return;
    const unsub = onSnapshot(collection(db, 'event_rsvps'), (snap) => {
      setEventRsvps(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (err) => console.warn('RSVPs listener error:', err));
    return () => unsub();
  }, [currentUser?.uid]);

  // 8. Real-time Attendance Sessions
  useEffect(() => {
    if (!currentUser?.uid) return;
    const unsub = onSnapshot(collection(db, 'attendance_sessions'), (snap) => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      setAttendanceSessions(list);
    }, (err) => console.warn('Attendance listener error:', err));
    return () => unsub();
  }, [currentUser?.uid]);

  // Merge Firestore events + Master Calendar events (Firestore overrides matching IDs)
  const mergedEvents = useMemo(() => {
    const map = new Map();
    (MASTER_CALENDAR_DATA.events || []).forEach(ev => {
      if (!ev.isBlackout) {
        map.set(ev.id, { ...ev, source: 'master' });
      }
    });
    firestoreEvents.forEach(ev => {
      if (!ev.isBlackout) {
        map.set(ev.id, { ...ev, source: 'firestore' });
      }
    });
    return Array.from(map.values())
      .filter(ev => !ev.leaderOnly || roleCtx.canApprove)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }, [firestoreEvents, roleCtx.canApprove]);

  // Derived rank & pending review stats for activeScout
  const summaryStats = useMemo(() => {
    const achievedRank = getLatestAchievedRank(ranksProgress, activeScout?.rank);
    const targetRank = getNextIncompleteRank(ranksProgress);
    const targetRankStats = getRankCompletionPercentage(targetRank, ranksProgress);

    // Count pending rank requirements across all ranks
    const pendingRankItems = [];
    RANKS_DATA.forEach(rank => {
      const rp = ranksProgress[rank.id];
      const reqs = rp?.completedRequirements || rp?.steps || {};
      (rank.categories || []).forEach(cat => {
        (cat.requirements || []).forEach(req => {
          const st = reqs[req.id];
          const isDone = st === true || st?.completed === true || st === 'completed' || st === 'approved' || st?.approved === true;
          const isPending = !isDone && (st?.pending === true || st === 'pending');
          if (isPending) {
            pendingRankItems.push({
              kind: 'rank',
              rankId: rank.id,
              rankName: rank.name,
              reqId: req.id,
              number: req.number || req.id,
              text: req.text,
              submittedAt: st?.submittedAt || '',
            });
          }
        });
      });
    });

    // Count merit badge stats & pending steps
    let earnedBadges = 0;
    let eagleEarned = 0;
    let inProgressBadges = 0;
    const pendingBadgeItems = [];

    MERIT_BADGES.forEach(badge => {
      const p = meritBadgeProgress[badge.id];
      if (!p) return;
      const steps = p.steps || {};
      let approved = 0;
      let pending = 0;
      (badge.requirements || []).forEach(r => {
        const val = steps[r.id] ?? steps[String(r.id)];
        const isDone = val === true || val?.completed === true || val?.approved === true;
        const isPend = !isDone && (val === 'pending' || val?.pending === true);
        if (isDone) approved++;
        else if (isPend) {
          pending++;
          pendingBadgeItems.push({
            kind: 'badge',
            badgeId: badge.id,
            badgeName: badge.name,
            reqId: r.id,
            text: r.text,
            eagleRequired: !!badge.eagleRequired,
          });
        }
      });
      const total = badge.requirements?.length || 0;
      if (p.completed === true || (total > 0 && approved === total)) {
        earnedBadges++;
        if (badge.eagleRequired) eagleEarned++;
      } else if (approved > 0 || pending > 0) {
        inProgressBadges++;
      }
    });

    // Service hours stats
    const verifiedServiceHours = serviceLogs.filter(l => l.verified).reduce((sum, l) => sum + (Number(l.hours) || 0), 0);
    const pendingServiceLogs = serviceLogs.filter(l => !l.verified);
    const totalPendingCount = pendingRankItems.length + pendingBadgeItems.length + pendingServiceLogs.length;

    return {
      achievedRank,
      targetRank,
      targetRankStats,
      earnedBadges,
      eagleEarned,
      inProgressBadges,
      verifiedServiceHours,
      pendingRankItems,
      pendingBadgeItems,
      pendingServiceLogs,
      totalPendingCount,
    };
  }, [ranksProgress, meritBadgeProgress, serviceLogs, activeScout]);

  return {
    roleCtx,
    groups,
    allUsers,
    accessibleScouts,
    activeScoutId,
    activeScout,
    setSelectedScoutId,
    ranksProgress,
    meritBadgeProgress,
    mergedEvents,
    eventRsvps,
    attendanceSessions,
    serviceLogs,
    summaryStats,
    loadingProgress,
  };
}
