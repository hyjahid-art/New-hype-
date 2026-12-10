import React, { useState } from 'react';
import {
  Bot,
  Briefcase,
  CheckSquare,
  FileCheck2,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Plus,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ActiveNavSection } from '../types/crm';
import { useWorkspace } from '../context/WorkspaceContext';

interface LayoutShellProps {
  activeSection: ActiveNavSection;
  breadcrumbs: { label: string; onClick?: () => void }[];
  onNavigate: (section: ActiveNavSection) => void;
  onStartNewStudent: () => void;
  onStartNewApplication: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: {
  key: ActiveNavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'students', label: 'Students', icon: Users },
  { key: 'applications', label: 'Applications', icon: GraduationCap },
  { key: 'documents', label: 'Documents', icon: FileCheck2 },
  { key: 'payments', label: 'Payments', icon: Wallet },
  { key: 'tasks', label: 'Tasks & Reminders', icon: CheckSquare },
  { key: 'ai-assistant', label: 'AI Assistant', icon: Bot },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export function LayoutShell({
  activeSection,
  breadcrumbs,
  onNavigate,
  onStartNewStudent,
  onStartNewApplication,
  children,
}: LayoutShellProps) {
  const { state, currentUser, currentRole, permissions, switchCurrentUser } = useWorkspace();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const initials = currentUser.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand Lockup */}
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            {state.organization.logoDataUrl ? (
              <div className="w-8 h-8 rounded-md bg-white border border-slate-200 overflow-hidden p-0.5 flex items-center justify-center shrink-0">
                <img
                  src={state.organization.logoDataUrl}
                  alt={`${state.organization.name} logo`}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-7 h-7 rounded-md bg-blue-700 text-white flex items-center justify-center shrink-0">
                <Briefcase className="w-4 h-4" />
              </div>
            )}
            <span className="font-display font-bold text-sm tracking-tight text-slate-900 truncate">
              Counsellor Workspace
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 truncate">{state.organization.name}</p>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Sidebar">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                onNavigate(item.key);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-700' : 'text-slate-400'}`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Account & Role Switcher */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full overflow-hidden bg-slate-200 border border-slate-300 flex items-center justify-center shrink-0">
            {currentUser.avatarUrl ? (
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xs font-semibold text-slate-700">{initials}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-900 truncate">{currentUser.name}</div>
            <div className="text-xs text-slate-500 truncate">{currentRole.name}</div>
          </div>
        </div>

        <div className="mt-3">
          <label htmlFor="active-user-switcher" className="block text-[11px] font-medium text-slate-500 mb-1">
            Active User & Role View
          </label>
          <select
            id="active-user-switcher"
            value={currentUser.id}
            onChange={(e) => switchCurrentUser(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {state.users
              .filter((u) => u.active)
              .map((u) => {
                const roleName = state.roles.find((r) => r.key === u.role)?.name || u.role;
                return (
                  <option key={u.id} value={u.id}>
                    {u.name} ({roleName})
                  </option>
                );
              })}
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb trail left, 1-2 primary actions right */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 && (
                      <span className="text-slate-300 select-none" aria-hidden="true">
                        /
                      </span>
                    )}
                    {crumb.onClick && !isLast ? (
                      <button
                        type="button"
                        onClick={crumb.onClick}
                        className="text-slate-500 hover:text-slate-900 truncate transition-colors whitespace-nowrap"
                      >
                        {crumb.label}
                      </button>
                    ) : (
                      <span
                        className={`truncate whitespace-nowrap ${
                          isLast ? 'font-semibold text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        {crumb.label}
                      </span>
                    )}
                  </React.Fragment>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {permissions.canCreateApplications && (
              <button
                type="button"
                onClick={onStartNewApplication}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Application</span>
              </button>
            )}
            {permissions.canManageStudents && (
              <button
                type="button"
                onClick={onStartNewStudent}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Register Student</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
