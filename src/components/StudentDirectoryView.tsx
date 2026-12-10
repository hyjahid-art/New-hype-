import React, { useMemo, useState } from 'react';
import { Plus, Search, Users } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  computeStudentProfileCompleteness,
  formatShortDate,
  getMissingRequiredDocuments,
} from '../utils/crmRules';
import { getStudentStatusTone, StatusText } from './StatusText';

interface StudentDirectoryViewProps {
  onOpenStudent: (studentId: string) => void;
  onStartNewStudent: () => void;
  onResumeDraft: (studentId: string) => void;
}

type DirectoryTab = 'all' | 'active' | 'drafts' | 'completed';

export function StudentDirectoryView({
  onOpenStudent,
  onStartNewStudent,
  onResumeDraft,
}: StudentDirectoryViewProps) {
  const { state, permissions } = useWorkspace();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<DirectoryTab>('all');
  const [counsellorFilter, setCounsellorFilter] = useState<string>('all');

  const draftCount = useMemo(
    () => state.students.filter((s) => s.status === 'Draft').length,
    [state.students]
  );

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.students.filter((s) => {
      if (activeTab === 'drafts' && s.status !== 'Draft') return false;
      if (
        activeTab === 'active' &&
        ['Draft', 'Completed', 'Archived'].includes(s.status)
      ) {
        return false;
      }
      if (activeTab === 'completed' && s.status !== 'Completed') return false;
      if (counsellorFilter !== 'all' && s.assignedCounsellorId !== counsellorFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.id.toLowerCase().includes(q) ||
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.passportNumber.toLowerCase().includes(q) ||
        s.targetCountries.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [state.students, activeTab, counsellorFilter, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Central Student Database
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Collect once and reuse across university applications, checklists, and counselling workflows.
          </p>
        </div>
        {permissions.canManageStudents && (
          <button
            type="button"
            onClick={onStartNewStudent}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Add Student</span>
          </button>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Segmented Control Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { key: 'all', label: `All Students (${state.students.length})` },
              { key: 'active', label: 'In Pipeline' },
              { key: 'drafts', label: `Draft Profiles (${draftCount})` },
              { key: 'completed', label: 'Completed' },
            ] as { key: DirectoryTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search & Counsellor Filter */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, ID, email, phone, passport..."
              aria-label="Search students"
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <select
            value={counsellorFilter}
            onChange={(e) => setCounsellorFilter(e.target.value)}
            aria-label="Filter by assigned counsellor"
            className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">All Counsellors</option>
            {state.users
              .filter((u) => u.role === 'counsellor' || u.role === 'super_admin' || u.role === 'admin')
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </select>
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filteredStudents.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              No matching student records
            </h2>
            <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
              {searchQuery
                ? 'Adjust your search query or filter criteria to locate a student record.'
                : 'Register your first student to begin managing profiles, documents, and applications.'}
            </p>
            {permissions.canManageStudents && !searchQuery && (
              <button
                type="button"
                onClick={onStartNewStudent}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Register Student
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Student ID</th>
                  <th className="py-3 px-4">Student & Contact</th>
                  <th className="py-3 px-4">Study Preferences</th>
                  <th className="py-3 px-4">Counsellor</th>
                  <th className="py-3 px-4 text-right">Apps</th>
                  <th className="py-3 px-4 text-right">Missing Docs</th>
                  <th className="py-3 px-4 text-right">Profile</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredStudents.map((s) => {
                  const counsellor = state.users.find((u) => u.id === s.assignedCounsellorId);
                  const studentApps = state.applications.filter((a) => a.studentId === s.id);
                  const studentDocs = state.documents.filter(
                    (d) =>
                      d.studentId === s.id &&
                      (permissions.canViewFinancials || !d.isConfidentialFinancial)
                  );
                  const missingCount = getMissingRequiredDocuments(studentDocs).length;
                  const completeness = computeStudentProfileCompleteness(s);

                  return (
                    <tr
                      key={s.id}
                      onClick={() =>
                        s.status === 'Draft' ? onResumeDraft(s.id) : onOpenStudent(s.id)
                      }
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {s.id}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {s.fullName || 'Untitled Draft'}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {s.email || 'No email'} · {s.phone || 'No phone'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-medium text-slate-800">
                          {s.targetCountries.length > 0
                            ? s.targetCountries.join(', ')
                            : 'Not selected'}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {s.targetStudyLevel || 'Level TBD'}
                          {s.targetIntakes[0] ? ` · ${s.targetIntakes[0]}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {counsellor?.name || 'Unassigned'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {studentApps.length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        <span
                          className={
                            missingCount > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700'
                          }
                        >
                          {missingCount}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {completeness}%
                      </td>
                      <td className="py-3 px-4">
                        <StatusText
                          label={s.status}
                          tone={getStudentStatusTone(s.status)}
                        />
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {s.status === 'Draft' ? (
                          <button
                            type="button"
                            onClick={() => onResumeDraft(s.id)}
                            className="text-xs font-medium text-amber-700 hover:text-amber-800 hover:underline"
                          >
                            Resume Draft (Step {s.lastSavedStep + 1})
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenStudent(s.id)}
                            className="text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline"
                          >
                            Open Profile
                          </button>
                        )}
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                          {formatShortDate(s.updatedAt)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
