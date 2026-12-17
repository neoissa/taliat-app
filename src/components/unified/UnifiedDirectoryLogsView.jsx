import React, { useState, useMemo } from 'react';
import { db } from '../../firebase';
import { collection, addDoc, doc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { HASSAN_LEADERSHIP_PROFILE } from '../../data/leaderCredentialsData';
import { MERIT_BADGE_COUNSELORS } from '../../data/counselorsData';
import {
  BookOpen,
  HeartHandshake,
  Plus,
  CheckCircle2,
  Trash2,
  Star,
  Mail,
  Send,
  X,
  Calendar,
  MapPin,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import StatusPill from './StatusPill';

export default function UnifiedDirectoryLogsView({
  currentUser,
  roleCtx,
  activeScout,
  activeScoutId,
  serviceLogs,
  searchQuery,
  initialSubView = 'counselors',
}) {
  const [subView, setSubView] = useState(initialSubView); // 'counselors' | 'service'
  const [subjectCategory, setSubjectCategory] = useState('all');
  const [toast, setToast] = useState('');

  // Service log form state
  const [showLogForm, setShowLogForm] = useState(false);
  const [logType, setLogType] = useState('service');
  const [logDate, setLogDate] = useState(new Date().toISOString().split('T')[0]);
  const [logLocation, setLogLocation] = useState('');
  const [logHours, setLogHours] = useState('');
  const [logNotes, setLogNotes] = useState('');
  const [submittingLog, setSubmittingLog] = useState(false);

  // Build unified 27-subject counselor entries from HASSAN_LEADERSHIP_PROFILE + MERIT_BADGE_COUNSELORS
  const counselorSubjects = useMemo(() => {
    const primaryCounselor = MERIT_BADGE_COUNSELORS[0] || {
      leaderName: HASSAN_LEADERSHIP_PROFILE.fullName,
      email: 'neoissa@gmail.com',
      bsaCouncil: HASSAN_LEADERSHIP_PROFILE.bsaCouncil,
      validityFormatted: HASSAN_LEADERSHIP_PROFILE.validityFormatted,
      leaderId: 'user_hassan_issa',
    };

    const subjectsMap = new Map();
    (HASSAN_LEADERSHIP_PROFILE.meritBadgeCounselorSubjects || []).forEach(subj => {
      subjectsMap.set(subj.name.toLowerCase(), {
        ...subj,
        counselors: [primaryCounselor],
      });
    });

    // Merge additional counselors from MERIT_BADGE_COUNSELORS
    MERIT_BADGE_COUNSELORS.slice(1).forEach(c => {
      (c.authorizedBadges || []).forEach(bName => {
        const key = bName.toLowerCase();
        if (subjectsMap.has(key)) {
          subjectsMap.get(key).counselors.push(c);
        } else {
          subjectsMap.set(key, {
            id: key.replace(/[^a-z0-9]+/g, '-'),
            name: bName,
            eagleRequired: false,
            category: 'Troop Counseling',
            icon: '🏅',
            counselors: [c],
          });
        }
      });
    });

    return Array.from(subjectsMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, []);

  const categories = useMemo(() => {
    const set = new Set(counselorSubjects.map(s => s.category).filter(Boolean));
    return ['all', 'eagle', ...Array.from(set).sort()];
  }, [counselorSubjects]);

  const q = (searchQuery || '').trim().toLowerCase();

  const filteredSubjects = useMemo(() => {
    return counselorSubjects.filter(s => {
      if (subjectCategory === 'eagle' && !s.eagleRequired) return false;
      if (subjectCategory !== 'all' && subjectCategory !== 'eagle' && s.category !== subjectCategory) return false;
      if (q) {
        const counselorNames = s.counselors.map(c => c.leaderName).join(' ');
        const hay = `${s.name} ${s.category || ''} ${counselorNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [counselorSubjects, subjectCategory, q]);

  const filteredLogs = useMemo(() => {
    return serviceLogs.filter(l => {
      if (!q) return true;
      const hay = `${l.location || ''} ${l.notes || ''} ${l.type || ''} ${l.date || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [serviceLogs, q]);

  const verifiedHours = serviceLogs.filter(l => l.verified).reduce((sum, l) => sum + (Number(l.hours) || 0), 0);
  const pendingHours = serviceLogs.filter(l => !l.verified).reduce((sum, l) => sum + (Number(l.hours) || 0), 0);

  const handleRequestCounselor = async (subject, counselor) => {
    try {
      const payload = {
        type: 'counselor_request',
        scoutId: activeScoutId || currentUser.uid,
        scoutName: activeScout?.fullName || currentUser.fullName || currentUser.username || 'Scout',
        badgeName: subject.name,
        counselorName: counselor.leaderName,
        counselorEmail: counselor.email || '',
        status: 'pending',
        createdAt: serverTimestamp(),
      };
      await addDoc(collection(db, 'leader_notifications'), payload);
      setToast(`Counselor request sent for ${subject.name}`);
      setTimeout(() => setToast(''), 3000);
    } catch (err) {
      console.error('Counselor request error:', err);
    }
  };

  const handleAddServiceLog = async (e) => {
    e.preventDefault();
    const numericHours = parseFloat(logHours);
    if (!activeScoutId || !logLocation.trim() || !logNotes.trim() || isNaN(numericHours) || numericHours <= 0) return;

    setSubmittingLog(true);
    try {
      await addDoc(collection(db, 'service_logs'), {
        scoutId: activeScoutId,
        scoutName: activeScout?.fullName || activeScout?.username || currentUser.fullName || 'Scout',
        type: logType,
        date: logDate,
        timeOfDay: '',
        location: logLocation.trim(),
        hours: numericHours,
        notes: logNotes.trim(),
        fileUrl: '',
        fileName: '',
        verified: roleCtx.canApprove,
        verifiedBy: roleCtx.canApprove ? currentUser.uid : '',
        verifiedByName: roleCtx.canApprove ? (currentUser.fullName || currentUser.username || 'Leader') : '',
        createdAt: serverTimestamp(),
      });
      setLogLocation('');
      setLogHours('');
      setLogNotes('');
      setShowLogForm(false);
      setToast(roleCtx.canApprove ? 'Service hours logged & verified' : 'Service hours logged for review');
      setTimeout(() => setToast(''), 3000);
    } catch (err) {
      console.error('Add service log error:', err);
    } finally {
      setSubmittingLog(false);
    }
  };

  const handleVerifyLog = async (log) => {
    if (!roleCtx.canApprove) return;
    try {
      await updateDoc(doc(db, 'service_logs', log.id), {
        verified: !log.verified,
        verifiedBy: !log.verified ? currentUser.uid : '',
        verifiedByName: !log.verified ? (currentUser.fullName || currentUser.username || currentUser.email) : '',
      });
      setToast(!log.verified ? `Verified ${log.hours}h service log` : 'Marked service log pending');
      setTimeout(() => setToast(''), 2500);
    } catch (err) {
      console.error('Verify service log error:', err);
    }
  };

  const handleDeleteLog = async (logId) => {
    if (!window.confirm('Delete this service log entry?')) return;
    try {
      await deleteDoc(doc(db, 'service_logs', logId));
      setToast('Service log removed');
      setTimeout(() => setToast(''), 2500);
    } catch (err) {
      console.error('Delete service log error:', err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Directory & Service Logs</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            27-subject Merit Badge Counselor directory and verified community service hours
          </p>
        </div>

        {toast && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{toast}</span>
          </div>
        )}
      </div>

      {/* ── SUB-VIEW SWITCHER ── */}
      <div className="inline-flex p-1 bg-white border border-slate-200 rounded-2xl shadow-xs">
        <button
          type="button"
          onClick={() => setSubView('counselors')}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
            subView === 'counselors' ? 'bg-[#1B4332] text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Counselor Directory ({counselorSubjects.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubView('service')}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
            subView === 'service' ? 'bg-[#1B4332] text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <HeartHandshake className="w-4 h-4" />
          <span>Service Hours Log ({verifiedHours}h)</span>
        </button>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: 27-SUBJECT MERIT BADGE COUNSELOR DIRECTORY                     */}
      {/* ══════════════════════════════════════════════════════════════════════ */}
      {subView === 'counselors' && (
        <div className="space-y-4">
          {/* Council Credentials Banner */}
          <div className="unified-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#E8F3EE]/50 border-[#1B4332]/20">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#1B4332] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {HASSAN_LEADERSHIP_PROFILE.bsaCouncil} · Certified In-House Counselors
                </div>
                <div className="text-xs text-slate-600">
                  Credentials valid through {HASSAN_LEADERSHIP_PROFILE.validityFormatted} · Use quick search above to find any subject
                </div>
              </div>
            </div>
          </div>

          {/* One-Tap Subject Category Filters */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {categories.map(cat => {
              const active = subjectCategory === cat;
              const label = cat === 'all' ? 'All Subjects' : cat === 'eagle' ? 'Eagle Required' : cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSubjectCategory(cat)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1B4332] text-white border-[#1B4332]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Searchable Subject Cards Grid */}
          {filteredSubjects.length === 0 ? (
            <div className="unified-card p-8 text-center">
              <p className="text-sm font-semibold text-slate-700">No counselor subjects match your search.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSubjects.map(subj => {
                const leadCounselor = subj.counselors[0];
                return (
                  <div key={subj.id} className="unified-card p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-lg shrink-0" aria-hidden="true">{subj.icon || '🏅'}</span>
                          <h3 className="text-sm font-bold text-slate-900 truncate">{subj.name}</h3>
                        </div>
                        {subj.eagleRequired && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F3EE] text-[#1B4332] shrink-0">
                            <Star className="w-2.5 h-2.5 fill-current" />
                            Eagle
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-500">{subj.category}</div>

                      <div className="pt-2 border-t border-slate-100 space-y-1">
                        {subj.counselors.map((c, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800 truncate">{c.leaderName}</span>
                            {c.email && (
                              <a
                                href={`mailto:${c.email}?subject=Merit Badge Counseling: ${encodeURIComponent(subj.name)}`}
                                className="inline-flex items-center gap-1 text-[#1B4332] hover:underline shrink-0"
                              >
                                <Mail className="w-3.5 h-3.5" />
                                <span>Email</span>
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {!roleCtx.isParent && (
                      <button
                        type="button"
                        onClick={() => handleRequestCounselor(subj, leadCounselor)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5 text-[#1B4332]" />
                        <span>Request Blue Card / Review</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: SERVICE HOURS LOG                                              */}
      {/* ══════════════════════════════════════════════════════════════════════ */}
      {subView === 'service' && (
        <div className="space-y-4">
          {/* Summary Stats + Log Button */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="unified-card p-4">
              <div className="text-xs font-semibold text-slate-500">Verified Hours</div>
              <div className="text-2xl font-bold text-[#1B4332] mt-1">{verifiedHours} hrs</div>
            </div>
            <div className="unified-card p-4">
              <div className="text-xs font-semibold text-slate-500">Pending Review</div>
              <div className="text-2xl font-bold text-[#D97706] mt-1">{pendingHours} hrs</div>
            </div>
            <div className="unified-card p-4 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-500">Total Logged</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">{verifiedHours + pendingHours} hrs</div>
              </div>
              {(roleCtx.canApprove || roleCtx.canSubmitForReview) && (
                <button
                  type="button"
                  onClick={() => setShowLogForm(v => !v)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {showLogForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  <span>{showLogForm ? 'Close' : 'Log Hours'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Add Service Hours Form */}
          {showLogForm && (
            <form onSubmit={handleAddServiceLog} className="unified-card p-5 space-y-4 border-[#1B4332]/30">
              <h2 className="text-sm font-bold text-slate-900">Log Community Service / Volunteering Hours</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Type</label>
                  <select
                    value={logType}
                    onChange={(e) => setLogType(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
                  >
                    <option value="service">Rank Service Project</option>
                    <option value="volunteering">General Volunteering</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Hours</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    required
                    value={logHours}
                    onChange={(e) => setLogHours(e.target.value)}
                    placeholder="e.g. 2.5"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Location / Organization</label>
                  <input
                    type="text"
                    required
                    value={logLocation}
                    onChange={(e) => setLogLocation(e.target.value)}
                    placeholder="e.g. Local Food Bank"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Work Description</label>
                <textarea
                  rows={2}
                  required
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="Describe what you did during this service project..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLogForm(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingLog}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submittingLog ? 'Saving...' : 'Submit Hours'}
                </button>
              </div>
            </form>
          )}

          {/* Service Log Cards */}
          {filteredLogs.length === 0 ? (
            <div className="unified-card p-8 text-center">
              <HeartHandshake className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700">No service hours logged yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLogs.map(log => (
                <div key={log.id} className="unified-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">{log.location}</span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-bold">
                        {log.hours} hrs
                      </span>
                      <StatusPill
                        status={log.verified ? 'done' : 'pending'}
                        label={log.verified ? 'Done (Verified)' : 'Pending Review'}
                        size="xs"
                      />
                    </div>
                    <p className="text-sm text-slate-600">{log.notes}</p>
                    <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {log.date}
                      </span>
                      <span className="capitalize">{log.type || 'service'}</span>
                      {log.verified && log.verifiedByName && (
                        <span>Verified by {log.verifiedByName}</span>
                      )}
                    </div>
                  </div>

                  {roleCtx.canApprove && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleVerifyLog(log)}
                        className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          log.verified
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                            : 'bg-[#D97706] text-white hover:bg-amber-700'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{log.verified ? 'Verified' : 'Approve / Verify'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLog(log.id)}
                        title="Delete log"
                        aria-label="Delete log"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
