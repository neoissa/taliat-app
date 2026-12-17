import React from 'react';
import { CheckCircle2, Clock, Circle } from 'lucide-react';

/**
 * Unified Status Pill used across Ranks, Merit Badges, Schedule, and Service Logs.
 * Status values: 'done' | 'pending' | 'not-started'
 */
export default function StatusPill({ status = 'not-started', label, size = 'sm' }) {
  const normalized = String(status).toLowerCase();
  const isDone = normalized === 'done' || normalized === 'approved' || normalized === 'completed' || normalized === 'earned' || normalized === 'verified' || normalized === 'present' || normalized === 'going';
  const isPending = normalized === 'pending' || normalized === 'pending review' || normalized === 'in-progress' || normalized === 'maybe' || normalized === 'excused';

  const sizeClass = size === 'xs'
    ? 'px-2 py-0.5 text-[11px] gap-1'
    : 'px-2.5 py-1 text-xs gap-1.5';

  if (isDone) {
    return (
      <span className={`inline-flex items-center font-semibold rounded-full border bg-emerald-50 text-emerald-800 border-emerald-200 whitespace-nowrap ${sizeClass}`}>
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>{label || 'Done'}</span>
      </span>
    );
  }

  if (isPending) {
    return (
      <span className={`inline-flex items-center font-semibold rounded-full border bg-amber-50 text-amber-800 border-amber-200 whitespace-nowrap ${sizeClass}`}>
        <Clock className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
        <span>{label || 'Pending Review'}</span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center font-medium rounded-full border bg-slate-100 text-slate-600 border-slate-200 whitespace-nowrap ${sizeClass}`}>
      <Circle className="w-3 h-3 text-slate-400 shrink-0" />
      <span>{label || 'Not Started'}</span>
    </span>
  );
}
