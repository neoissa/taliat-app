import React, { useState, useMemo } from 'react';
import { db } from '../../firebase';
import { doc, setDoc } from 'firebase/firestore';
import {
  Calendar,
  MapPin,
  Clock,
  Backpack,
  CheckCircle2,
  Plus,
  X,
  Users,
} from 'lucide-react';
import StatusPill from './StatusPill';

function parseDateParts(dateStr) {
  if (!dateStr) return { month: 'TBD', day: '--', weekday: '' };
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return { month: 'TBD', day: '--', weekday: '' };
  const dt = new Date(y, m - 1, d);
  return {
    month: dt.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
    day: String(d),
    weekday: dt.toLocaleDateString('en-US', { weekday: 'short' }),
    isFriday: dt.getDay() === 5,
  };
}

function getAttendanceStatusForScout(event, attendanceSessions, scoutId) {
  if (!event?.date || !scoutId) return null;
  const match = attendanceSessions.find(
    s => s.date === event.date || s.eventId === event.id
  );
  if (!match) return null;
  const rec = match.records?.[scoutId] || match.attendance?.[scoutId];
  if (!rec) return null;
  const val = typeof rec === 'string' ? rec : rec.status;
  if (!val) return null;
  const lower = String(val).toLowerCase();
  if (lower === 'present' || lower === 'late') return { status: 'done', label: lower === 'late' ? 'Present (Late)' : 'Present' };
  if (lower === 'excused') return { status: 'pending', label: 'Excused' };
  return { status: 'not-started', label: 'Absent' };
}

export default function UnifiedScheduleView({
  currentUser,
  roleCtx,
  activeScout,
  activeScoutId,
  mergedEvents,
  eventRsvps,
  attendanceSessions,
  searchQuery,
}) {
  const [filter, setFilter] = useState('upcoming'); // 'upcoming' | 'friday' | 'campout' | 'mania' | 'past'
  const [busyRsvpId, setBusyRsvpId] = useState('');
  const [toast, setToast] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // Quick Add Event form state (Leaders/Assistants)
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);
  const [newTime, setNewTime] = useState('6:30 PM – 9:30 PM');
  const [newLocation, setNewLocation] = useState('6514 Kinloch St., Dearborn Heights, MI 48127');
  const [newPrereqs, setNewPrereqs] = useState('Class A Uniform, Scout Handbook, Water Bottle');
  const [newCategory, setNewCategory] = useState('troop_meeting');
  const [savingEvent, setSavingEvent] = useState(false);

  const todayStr = new Date().toISOString().split('T')[0];
  const q = (searchQuery || '').trim().toLowerCase();

  const filteredEvents = useMemo(() => {
    return mergedEvents.filter(ev => {
      const dateStr = ev.date || '';
      const parts = parseDateParts(dateStr);
      const titleLower = (ev.title || '').toLowerCase();
      const catLower = `${ev.category || ''} ${ev.eventType || ''} ${ev.categoryLabel || ''}`.toLowerCase();

      if (q) {
        const hay = `${ev.title || ''} ${ev.location || ''} ${ev.description || ''} ${ev.requiredItems || ''} ${dateStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (filter === 'upcoming') return dateStr >= todayStr;
      if (filter === 'past') return dateStr < todayStr;
      if (filter === 'friday') return parts.isFriday || titleLower.includes('friday') || titleLower.includes('scouting program');
      if (filter === 'campout') return catLower.includes('camp') || catLower.includes('hike') || catLower.includes('outdoor') || titleLower.includes('camp') || titleLower.includes('hike');
      if (filter === 'mania') return titleLower.includes('mania') || catLower.includes('merit_badge');
      return true;
    });
  }, [mergedEvents, filter, todayStr, q]);

  const handleRsvp = async (event, status) => {
    if (!activeScoutId || !event?.id) return;
    const key = `${event.id}-${status}`;
    setBusyRsvpId(key);
    const scoutName = activeScout?.fullName || activeScout?.username || currentUser?.fullName || 'Scout';
    const rsvpData = {
      eventId: event.id,
      userId: activeScoutId,
      scoutId: activeScoutId,
      userName: scoutName,
      scoutName,
      status,
      updatedBy: currentUser.uid,
      updatedAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'events', event.id, 'rsvps', activeScoutId), rsvpData, { merge: true });
      await setDoc(doc(db, 'event_rsvps', `rsvp_${event.id}_${activeScoutId}`), rsvpData, { merge: true });
      setToast(`RSVP updated to "${status === 'going' ? 'Going' : status === 'maybe' ? 'Maybe' : "Can't Go"}"`);
      setTimeout(() => setToast(''), 2500);
    } catch (err) {
      console.error('RSVP update error:', err);
    } finally {
      setBusyRsvpId('');
    }
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    if (!roleCtx.canApprove || !newTitle.trim() || !newDate) return;
    setSavingEvent(true);
    const docId = `event_${newDate.replace(/-/g, '')}_${Date.now().toString().slice(-4)}`;
    try {
      await setDoc(
        doc(db, 'events', docId),
        {
          id: docId,
          title: newTitle.trim(),
          date: newDate,
          time: newTime.trim(),
          location: newLocation.trim(),
          requiredItems: newPrereqs.trim(),
          category: newCategory,
          eventType: newCategory,
          pushToAllPatrols: true,
          targetGroupId: 'all',
          createdBy: currentUser.email || currentUser.uid,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      setNewTitle('');
      setShowAddForm(false);
      setToast('Event published to schedule');
      setTimeout(() => setToast(''), 3000);
    } catch (err) {
      console.error('Create event error:', err);
    } finally {
      setSavingEvent(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Troop Schedule</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Weekly Friday sessions, campouts, prerequisites, and attendance / RSVP status
          </p>
        </div>

        <div className="flex items-center gap-2">
          {toast && (
            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{toast}</span>
            </div>
          )}
          {roleCtx.canApprove && (
            <button
              type="button"
              onClick={() => setShowAddForm(v => !v)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showAddForm ? 'Close' : 'Add Event'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Add Event Drawer (Leaders/Assistants only) */}
      {roleCtx.canApprove && showAddForm && (
        <form onSubmit={handleCreateEvent} className="unified-card p-5 space-y-4 border-[#1B4332]/30">
          <h2 className="text-sm font-bold text-slate-900">Publish New Session or Outing</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Event Title</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Friday Troop Meeting — Knots & First Aid"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
              >
                <option value="troop_meeting">Friday Troop Meeting</option>
                <option value="campout">Campout / Overnight</option>
                <option value="hike">Day Hike / Outing</option>
                <option value="merit_badge">Merit Badge Workshop / Mania</option>
                <option value="service">Community Service</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
              <input
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Time</label>
              <input
                type="text"
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Location</label>
              <input
                type="text"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Prerequisites / Required Gear</label>
              <input
                type="text"
                value={newPrereqs}
                onChange={(e) => setNewPrereqs(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEvent}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingEvent ? 'Publishing...' : 'Publish Event'}
            </button>
          </div>
        </form>
      )}

      {/* ── ONE-TAP FILTERS ── */}
      <div className="flex items-center gap-2 flex-wrap">
        {[
          { id: 'upcoming', label: 'Upcoming' },
          { id: 'friday', label: 'Friday Sessions' },
          { id: 'campout', label: 'Campouts & Outings' },
          { id: 'mania', label: 'Merit Badge Mania' },
          { id: 'past', label: 'Past' },
        ].map(pill => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1B4332] text-white border-[#1B4332]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* ── CHRONOLOGICAL TIMELINE CARDS ── */}
      {filteredEvents.length === 0 ? (
        <div className="unified-card p-8 text-center">
          <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">No events found for this filter.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEvents.slice(0, 40).map(ev => {
            const parts = parseDateParts(ev.date);
            const isPast = (ev.date || '') < todayStr;
            const myRsvp = eventRsvps.find(
              r => r.eventId === ev.id && (r.userId === activeScoutId || r.scoutId === activeScoutId)
            );
            const goingCount = eventRsvps.filter(r => r.eventId === ev.id && r.status === 'going').length;
            const attStatus = getAttendanceStatusForScout(ev, attendanceSessions, activeScoutId);

            return (
              <div key={ev.id} className="unified-card p-4 sm:p-5 flex flex-col md:flex-row md:items-center gap-4">
                {/* Date Badge */}
                <div
                  className={`w-16 h-16 rounded-2xl border flex flex-col items-center justify-center shrink-0 ${
                    isPast
                      ? 'bg-slate-50 border-slate-200 text-slate-500'
                      : 'bg-[#E8F3EE] border-[#1B4332]/20 text-[#1B4332]'
                  }`}
                >
                  <span className="text-[10px] font-bold tracking-wider">{parts.month}</span>
                  <span className="text-xl font-bold leading-none mt-0.5">{parts.day}</span>
                  <span className="text-[10px] font-medium opacity-80">{parts.weekday}</span>
                </div>

                {/* Details */}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900">{ev.title}</h3>
                    {attStatus ? (
                      <StatusPill status={attStatus.status} label={attStatus.label} size="xs" />
                    ) : myRsvp?.status ? (
                      <StatusPill
                        status={myRsvp.status === 'going' ? 'done' : myRsvp.status === 'maybe' ? 'pending' : 'not-started'}
                        label={myRsvp.status === 'going' ? 'RSVP: Going' : myRsvp.status === 'maybe' ? 'RSVP: Maybe' : "RSVP: Can't Go"}
                        size="xs"
                      />
                    ) : (
                      <StatusPill status="not-started" label={isPast ? 'No Record' : 'Open'} size="xs" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    {ev.time && (
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {ev.time}
                      </span>
                    )}
                    {ev.location && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        <span className="truncate max-w-xs sm:max-w-md">{ev.location}</span>
                      </span>
                    )}
                    {roleCtx.canApprove && goingCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#1B4332] font-semibold">
                        <Users className="w-3.5 h-3.5" />
                        {goingCount} going
                      </span>
                    )}
                  </div>

                  {ev.requiredItems && (
                    <div className="flex items-start gap-1.5 text-xs text-slate-600 pt-0.5">
                      <Backpack className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-slate-700">Prerequisites / Gear:</strong> {ev.requiredItems}
                      </span>
                    </div>
                  )}
                </div>

                {/* RSVP Quick Actions for Upcoming Events */}
                {!isPast && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {[
                      { id: 'going', label: 'Going' },
                      { id: 'maybe', label: 'Maybe' },
                      { id: 'not_going', label: "Can't Go" },
                    ].map(opt => {
                      const active = myRsvp?.status === opt.id;
                      const key = `${ev.id}-${opt.id}`;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={busyRsvpId === key}
                          onClick={() => handleRsvp(ev, opt.id)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                            active
                              ? opt.id === 'going'
                                ? 'bg-[#1B4332] text-white border-[#1B4332]'
                                : opt.id === 'maybe'
                                ? 'bg-[#D97706] text-white border-[#D97706]'
                                : 'bg-slate-700 text-white border-slate-700'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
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
