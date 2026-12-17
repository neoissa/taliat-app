import React from 'react';
import {
  LayoutDashboard,
  Award,
  Medal,
  Calendar,
  BookOpen,
  Search,
  LogOut,
  ChevronDown,
  Bell,
  Shield,
  Users,
  X,
  Settings,
} from 'lucide-react';

export type PrimaryTabId = 'dashboard' | 'ranks' | 'merit-badges' | 'schedule' | 'directory';

export interface NavDestination {
  id: PrimaryTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const PRIMARY_NAV_ITEMS: NavDestination[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'ranks', label: 'Ranks', shortLabel: 'Ranks', icon: Award },
  { id: 'merit-badges', label: 'Merit Badges', shortLabel: 'Badges', icon: Medal },
  { id: 'schedule', label: 'Schedule', shortLabel: 'Schedule', icon: Calendar },
  { id: 'directory', label: 'Directory & Logs', shortLabel: 'Directory', icon: BookOpen },
];

export interface ScoutOption {
  uid: string;
  fullName?: string;
  username?: string;
  rank?: string;
}

export interface AppShellProps {
  activeTab: PrimaryTabId;
  onSelectTab: (tab: PrimaryTabId) => void;
  currentUser: {
    uid: string;
    fullName?: string;
    username?: string;
    email?: string;
    role?: string;
  };
  roleBadge: string;
  canApprove: boolean;
  isParent: boolean;
  isOwner: boolean;
  accessibleScouts: ScoutOption[];
  activeScoutId: string;
  onSelectScout: (scoutId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  pendingCount: number;
  onJumpToPending: () => void;
  onOpenAdminModal?: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

export default function AppShell({
  activeTab,
  onSelectTab,
  currentUser,
  roleBadge,
  canApprove,
  isParent,
  isOwner,
  accessibleScouts,
  activeScoutId,
  onSelectScout,
  searchQuery,
  onSearchChange,
  pendingCount,
  onJumpToPending,
  onOpenAdminModal,
  onSignOut,
  children,
}: AppShellProps) {
  const showScoutSwitcher = (canApprove || (isParent && accessibleScouts.length > 1)) && accessibleScouts.length > 0;
  const userDisplayName = currentUser?.fullName || currentUser?.username || currentUser?.email?.split('@')[0] || 'Member';
  const userInitials = userDisplayName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen w-full bg-[#F8FAFC] text-slate-900 flex flex-col md:flex-row">
      {/* ── DESKTOP FIXED LEFT SIDEBAR ── */}
      <aside className="hidden md:flex md:flex-col md:w-64 lg:w-72 md:fixed md:inset-y-0 md:left-0 bg-white border-r border-slate-200 z-30 print-hide">
        {/* Brand Header */}
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200 shrink-0">
          <div className="w-10 h-10 rounded-xl bg-[#1B4332] text-white flex items-center justify-center font-bold text-lg shadow-sm shrink-0 overflow-hidden">
            <img
              src="/app-logo.jpg"
              alt="Troop 1318"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 text-sm tracking-tight truncate">
              Troop 1318 · Patrol 2
            </div>
            <div className="text-[11px] font-medium text-[#1B4332] truncate">
              Ṭalīʿat Abū al-Faḍl
            </div>
          </div>
        </div>

        {/* 5 Primary Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#1B4332] text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
                {item.id === 'dashboard' && canApprove && pendingCount > 0 && (
                  <span
                    className={`ml-auto px-2 py-0.5 text-[11px] font-bold rounded-full ${
                      isActive ? 'bg-[#D97706] text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom User Profile & Actions */}
        <div className="p-3 border-t border-slate-200 space-y-2 shrink-0 bg-slate-50/70">
          {isOwner && onOpenAdminModal && (
            <button
              type="button"
              onClick={onOpenAdminModal}
              className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-slate-500" />
              <span>Troop Admin & Roster</span>
            </button>
          )}
          <div className="flex items-center gap-3 px-2 py-1.5">
            <div className="w-9 h-9 rounded-full bg-[#E8F3EE] text-[#1B4332] border border-[#1B4332]/20 flex items-center justify-center font-bold text-xs shrink-0">
              {userInitials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 truncate">{userDisplayName}</div>
              <div className="text-[11px] font-medium text-slate-500 truncate">{roleBadge}</div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ── MAIN COLUMN (Header + Content) ── */}
      <div className="flex-1 flex flex-col min-w-0 md:pl-64 lg:pl-72">
        {/* UNIFIED TOP HEADER */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 print-hide">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-3">
            {/* Mobile Brand Pill */}
            <div className="flex items-center gap-2 md:hidden mr-auto">
              <div className="w-8 h-8 rounded-lg bg-[#1B4332] text-white flex items-center justify-center font-bold text-xs overflow-hidden shrink-0">
                <img
                  src="/app-logo.jpg"
                  alt="Troop 1318"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              </div>
              <span className="font-bold text-slate-900 text-sm tracking-tight">Troop 1318</span>
            </div>

            {/* Role Badge */}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0 ${
                canApprove
                  ? 'bg-[#E8F3EE] text-[#1B4332] border-[#1B4332]/20'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{roleBadge}</span>
            </span>

            {/* Scout Switcher (Leaders, Assistants, Owners, or Multi-Scout Parents) */}
            {showScoutSwitcher && (
              <div className="relative flex-1 sm:flex-initial sm:min-w-[210px] max-w-xs">
                <Users className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  aria-label="Select Scout"
                  value={activeScoutId}
                  onChange={(e) => onSelectScout(e.target.value)}
                  className="w-full min-h-[44px] pl-9 pr-8 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 appearance-none focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25 focus:border-[#1B4332] transition-colors cursor-pointer"
                >
                  {accessibleScouts.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.fullName || s.username || 'Scout'}
                      {s.rank ? ` (${s.rank})` : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}

            {/* Quick Search */}
            <div className="relative flex-1 min-w-[160px] max-w-sm order-last sm:order-none w-full sm:w-auto">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Quick search ranks, badges, events, counselors..."
                aria-label="Quick search"
                className="w-full min-h-[44px] pl-9 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25 focus:border-[#1B4332] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Needs Sign-Off Button (Leaders / Assistants / Owners) */}
            {canApprove && (
              <button
                type="button"
                onClick={onJumpToPending}
                className={`min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
                  pendingCount > 0
                    ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Bell className={`w-4 h-4 ${pendingCount > 0 ? 'text-[#D97706]' : 'text-slate-400'}`} />
                <span className="hidden sm:inline">Needs Sign-Off</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    pendingCount > 0 ? 'bg-[#D97706] text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {pendingCount}
                </span>
              </button>
            )}

            {/* Mobile Sign Out */}
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* MAIN SCROLLABLE VIEWPORT */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-10">
          {children}
        </main>
      </div>

      {/* ── MOBILE FIXED 5-TAB BOTTOM BAR ── */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-30 pb-safe shadow-[0_-4px_12px_rgba(15,23,42,0.06)] print-hide"
      >
        <div className="grid grid-cols-5 h-16">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-semibold transition-colors cursor-pointer ${
                  isActive ? 'text-[#1B4332]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-b-full bg-[#1B4332]" />
                )}
                <Icon className={`w-5 h-5 ${isActive ? 'text-[#1B4332]' : 'text-slate-400'}`} />
                <span className="truncate max-w-[68px]">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
