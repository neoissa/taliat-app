import React, { useState, useEffect, Suspense, lazy } from 'react';
import ErrorBoundary from './components/ErrorBoundary';
import Login from './components/Login';
import AppShell from './components/unified/AppShell';
import UnifiedDashboard from './components/unified/UnifiedDashboard';
import UnifiedRanksView from './components/unified/UnifiedRanksView';
import UnifiedMeritBadgesView from './components/unified/UnifiedMeritBadgesView';
import UnifiedScheduleView from './components/unified/UnifiedScheduleView';
import UnifiedDirectoryLogsView from './components/unified/UnifiedDirectoryLogsView';
import { useScoutTrackerData } from './hooks/useScoutTrackerData';
import { HASSAN_LEADERSHIP_PROFILE } from './data/leaderCredentialsData';
import { syncAnehmeBadges } from './utils/anehmeMeritBadges';
import { auth, db } from './firebase';
import { signOut } from 'firebase/auth';
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
import { X } from 'lucide-react';

// Lazy-load legacy AdminPanel only when Owner opens Troop Admin & Roster modal
const AdminPanel = lazy(() => import('./components/AdminPanel'));

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [rankStatusFilter, setRankStatusFilter] = useState('all');
  const [badgeInitialFilter, setBadgeInitialFilter] = useState('in-progress');
  const [directoryInitialSubView, setDirectoryInitialSubView] = useState('counselors');
  const [showAdminModal, setShowAdminModal] = useState(false);

  // 1. Real-time Firebase Auth & User Profile Listener (100% preserved)
  useEffect(() => {
    let unsubscribeProfile = () => {};

    const authTimeout = setTimeout(() => {
      setAuthLoading(false);
    }, 2500);

    const unsubscribeAuth = auth.onAuthStateChanged((user) => {
      clearTimeout(authTimeout);
      unsubscribeProfile();

      if (user) {
        const userRef = doc(db, 'users', user.uid);
        unsubscribeProfile = onSnapshot(
          userRef,
          (snap) => {
            if (snap.exists()) {
              setCurrentUser({
                uid: user.uid,
                email: user.email,
                ...snap.data(),
              });
            } else {
              setCurrentUser({
                uid: user.uid,
                email: user.email,
                role: user.email === 'neoissa@gmail.com' ? 'owner' : 'scout',
                isOwner: user.email === 'neoissa@gmail.com',
              });
            }
            setAuthLoading(false);
          },
          (err) => {
            console.warn('Firestore profile fetch failed, using auth profile:', err);
            setCurrentUser({
              uid: user.uid,
              email: user.email,
              role: user.email === 'neoissa@gmail.com' ? 'owner' : 'scout',
            });
            setAuthLoading(false);
          }
        );
      } else {
        setCurrentUser(null);
        setAuthLoading(false);
      }
    });

    return () => {
      clearTimeout(authTimeout);
      unsubscribeProfile();
      unsubscribeAuth();
    };
  }, []);

  // 2. Proactively sync Owner / Hissa leadership credentials & Anehme badges (100% preserved)
  useEffect(() => {
    if (!currentUser?.uid) return;

    const isNeo = currentUser.email === 'neoissa@gmail.com';
    const isHissa =
      currentUser.username === 'hissa' ||
      currentUser.username === 'hassan' ||
      currentUser.email === 'hissa@talia.app' ||
      currentUser.email === 'hassan@talia.app';
    const isAnehme =
      currentUser.username === 'anehme' ||
      currentUser.email === 'anehme@talia.app' ||
      currentUser.email?.toLowerCase().includes('anehme') ||
      currentUser.fullName?.toLowerCase().includes('anehme');

    if (isAnehme) {
      syncAnehmeBadges(db, currentUser.uid).catch((err) =>
        console.warn('Anehme badges sync failed:', err)
      );
    }

    if (isNeo || isHissa || currentUser.role === 'owner') {
      const userRef = doc(db, 'users', currentUser.uid);
      const updates = {};

      if (!currentUser.scoutingLeadership) updates.scoutingLeadership = HASSAN_LEADERSHIP_PROFILE.leadershipPositions;
      if (!currentUser.scoutingTrainings) updates.scoutingTrainings = HASSAN_LEADERSHIP_PROFILE.trainings;
      if (!currentUser.meritBadgeCounselorSubjects) updates.meritBadgeCounselorSubjects = HASSAN_LEADERSHIP_PROFILE.meritBadgeCounselorSubjects;
      if (!currentUser.credentialsValidThrough) updates.credentialsValidThrough = HASSAN_LEADERSHIP_PROFILE.credentialsValidThrough;
      if (!currentUser.credentialsValidFormatted) updates.credentialsValidFormatted = HASSAN_LEADERSHIP_PROFILE.validityFormatted;
      if (!currentUser.bsaCouncil) updates.bsaCouncil = HASSAN_LEADERSHIP_PROFILE.bsaCouncil;
      if (!currentUser.certifyingOrg) updates.certifyingOrg = HASSAN_LEADERSHIP_PROFILE.certifyingOrg;
      if (currentUser.yptCompleted === undefined) updates.yptCompleted = true;

      if (!currentUser.spt) {
        updates.spt = HASSAN_LEADERSHIP_PROFILE.credentialsValidThrough;
        updates.sptDate = HASSAN_LEADERSHIP_PROFILE.credentialsValidThrough;
      }

      if (isNeo && (currentUser.role !== 'owner' || !currentUser.isOwner)) {
        updates.role = 'owner';
        updates.isOwner = true;
        updates.email = 'neoissa@gmail.com';
      }

      if (Object.keys(updates).length > 0) {
        setDoc(userRef, updates, { merge: true }).catch((err) =>
          console.error('Leadership credentials sync failed:', err)
        );
      }
    }
  }, [currentUser?.uid, currentUser?.email, currentUser?.username, currentUser?.role]);

  // 3. Unified Firestore Data Hook
  const trackerData = useScoutTrackerData(currentUser);
  const {
    roleCtx,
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
  } = trackerData;

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setCurrentUser(null);
      setActiveTab('dashboard');
      setSearchQuery('');
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  // Smart "Needs Sign-Off" jump directly to pending items
  const handleJumpToPending = () => {
    if (summaryStats.pendingRankItems.length > 0) {
      setRankStatusFilter('pending');
      setActiveTab('ranks');
    } else if (summaryStats.pendingBadgeItems.length > 0) {
      setBadgeInitialFilter('pending');
      setActiveTab('merit-badges');
    } else if (summaryStats.pendingServiceLogs.length > 0) {
      setDirectoryInitialSubView('service');
      setActiveTab('directory');
    } else {
      setRankStatusFilter('pending');
      setActiveTab('ranks');
    }
  };

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    if (tabId !== 'ranks') {
      setRankStatusFilter('all');
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6 text-slate-700">
        <div className="w-10 h-10 rounded-full border-4 border-[#1B4332]/20 border-t-[#1B4332] animate-spin mb-3" />
        <p className="text-sm font-semibold text-slate-600">Loading Troop 1318 Portal...</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <ErrorBoundary>
        <Login onUserAuthenticated={(profile) => setCurrentUser(profile)} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <AppShell
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        currentUser={currentUser}
        roleBadge={roleCtx.roleBadge}
        canApprove={roleCtx.canApprove}
        isParent={roleCtx.isParent}
        isOwner={roleCtx.isOwner}
        accessibleScouts={accessibleScouts}
        activeScoutId={activeScoutId}
        onSelectScout={setSelectedScoutId}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        pendingCount={summaryStats.totalPendingCount}
        onJumpToPending={handleJumpToPending}
        onOpenAdminModal={roleCtx.isOwner ? () => setShowAdminModal(true) : undefined}
        onSignOut={handleSignOut}
      >
        {activeTab === 'dashboard' && (
          <UnifiedDashboard
            currentUser={currentUser}
            roleCtx={roleCtx}
            activeScout={activeScout}
            activeScoutId={activeScoutId}
            accessibleScouts={accessibleScouts}
            summaryStats={summaryStats}
            mergedEvents={mergedEvents}
            eventRsvps={eventRsvps}
            onNavigate={handleSelectTab}
            onJumpToPending={handleJumpToPending}
            searchQuery={searchQuery}
          />
        )}

        {activeTab === 'ranks' && (
          <UnifiedRanksView
            currentUser={currentUser}
            roleCtx={roleCtx}
            activeScout={activeScout}
            activeScoutId={activeScoutId}
            ranksProgress={ranksProgress}
            searchQuery={searchQuery}
            statusFilter={rankStatusFilter}
            onStatusFilterChange={setRankStatusFilter}
          />
        )}

        {activeTab === 'merit-badges' && (
          <UnifiedMeritBadgesView
            key={badgeInitialFilter}
            currentUser={currentUser}
            roleCtx={roleCtx}
            activeScout={activeScout}
            activeScoutId={activeScoutId}
            meritBadgeProgress={meritBadgeProgress}
            mergedEvents={mergedEvents}
            searchQuery={searchQuery}
            initialFilter={badgeInitialFilter}
          />
        )}

        {activeTab === 'schedule' && (
          <UnifiedScheduleView
            currentUser={currentUser}
            roleCtx={roleCtx}
            activeScout={activeScout}
            activeScoutId={activeScoutId}
            mergedEvents={mergedEvents}
            eventRsvps={eventRsvps}
            attendanceSessions={attendanceSessions}
            searchQuery={searchQuery}
          />
        )}

        {activeTab === 'directory' && (
          <UnifiedDirectoryLogsView
            key={directoryInitialSubView}
            currentUser={currentUser}
            roleCtx={roleCtx}
            activeScout={activeScout}
            activeScoutId={activeScoutId}
            serviceLogs={serviceLogs}
            searchQuery={searchQuery}
            initialSubView={directoryInitialSubView}
          />
        )}
      </AppShell>

      {/* Optional Owner-Only Admin Modal for User Provisioning */}
      {showAdminModal && roleCtx.isOwner && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="bg-slate-950 text-white rounded-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-800">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <span className="text-sm font-bold">Troop Admin & User Roster Management</span>
              <button
                type="button"
                onClick={() => setShowAdminModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Close admin panel"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <Suspense fallback={<div className="p-8 text-center text-sm text-slate-400">Loading Admin Panel...</div>}>
                <AdminPanel currentUser={currentUser} initialTab="users" />
              </Suspense>
            </div>
          </div>
        </div>
      )}
    </ErrorBoundary>
  );
}
