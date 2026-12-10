import React from 'react';
import {
  ArrowRight,
  CalendarClock,
  Check,
  FileWarning,
  Users,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { ActiveNavSection, ApplicationStatus } from '../types/crm';
import {
  computeStudentProfileCompleteness,
  formatShortDate,
  getApplicationMissingCount,
  getMissingRequiredDocuments,
  getTaskBucket,
  getTodayISO,
  isActiveApplicationStatus,
  isCompletedApplicationStatus,
  isDocumentExpired,
} from '../utils/crmRules';
import {
  getApplicationStatusTone,
  getStudentStatusTone,
  StatusText,
} from './StatusText';

interface DashboardViewProps {
  onNavigate: (section: ActiveNavSection) => void;
  onOpenStudent: (studentId: string) => void;
  onOpenApplication: (applicationId: string) => void;
  onStartNewStudent: () => void;
}

const APP_STATUS_ORDER: ApplicationStatus[] = [
  'Checklist Pending',
  'Submitted',
  'Conditional Offer',
  'Unconditional Offer',
  'Visa Lodged',
  'Enrolled',
  'Rejected',
];

export function DashboardView({
  onNavigate,
  onOpenStudent,
  onOpenApplication,
  onStartNewStudent,
}: DashboardViewProps) {
  const { state, toggleTaskComplete, permissions } = useWorkspace();
  const today = getTodayISO();

  const totalStudents = state.students.length;
  const draftStudentsCount = state.students.filter((s) => s.status === 'Draft').length;
  const activeApplications = state.applications.filter((a) =>
    isActiveApplicationStatus(a.status)
  );
  const completedApplications = state.applications.filter((a) =>
    isCompletedApplicationStatus(a.status)
  );

  const pendingTasks = state.tasks.filter((t) => t.status === 'Pending');
  const overdueTasks = pendingTasks.filter((t) => getTaskBucket(t) === 'Overdue');
  const dueTodayTasks = pendingTasks.filter((t) => getTaskBucket(t) === 'Due Today');
  const priorityTasks = [...overdueTasks, ...dueTodayTasks].slice(0, 6);

  const recentStudents = [...state.students]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  const upcomingDeadlines = [...activeApplications]
    .filter((a) => a.deadline)
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
    .slice(0, 5);

  // Document alerts (excluding confidential financial docs if user lacks permission)
  const visibleDocs = state.documents.filter(
    (d) => permissions.canViewFinancials || !d.isConfidentialFinancial
  );
  const missingDocsCount = getMissingRequiredDocuments(visibleDocs).length;
  const expiredDocsCount = visibleDocs.filter((d) => isDocumentExpired(d)).length;

  const statusCounts = APP_STATUS_ORDER.map((status) => ({
    status,
    count: state.applications.filter((a) => a.status === status).length,
  })).filter((row) => row.count > 0 || ['Checklist Pending', 'Submitted', 'Conditional Offer', 'Enrolled'].includes(row.status));

  const maxStatusCount = Math.max(1, ...statusCounts.map((s) => s.count));

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-center gap-3.5 min-w-0">
          {state.organization.logoDataUrl && (
            <div className="w-11 h-11 rounded-md bg-white border border-slate-200 overflow-hidden p-1 flex items-center justify-center shrink-0">
              <img
                src={state.organization.logoDataUrl}
                alt={`${state.organization.name} logo`}
                className="w-full h-full object-contain"
              />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500 truncate">
              {state.organization.name}
              {state.organization.tagline ? ` · ${state.organization.tagline}` : ''}
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Operations Overview
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Live metrics calculated from central student records, applications, documents, and tasks.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-500 font-mono">
          <span>Today: {formatShortDate(today)}</span>
          <span aria-hidden="true">·</span>
          <span>Missing Required Docs: {missingDocsCount}</span>
          {expiredDocsCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-red-700 font-medium">Expired Docs: {expiredDocsCount}</span>
            </>
          )}
        </div>
      </div>

      {/* KPI Strip: Single-elevation 4-column structured metrics */}
      <section aria-label="Key Operational Metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Total Students</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
              {totalStudents}
            </span>
            <span className="text-xs text-slate-500">
              {draftStudentsCount} draft{draftStudentsCount === 1 ? '' : 's'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('students')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
          >
            <span>Open student directory</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Active Applications</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
              {activeApplications.length}
            </span>
            <span className="text-xs text-slate-500">
              {state.applications.length} total
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('applications')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
          >
            <span>Track applications</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Pending Tasks</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
              {pendingTasks.length}
            </span>
            <span
              className={`text-xs font-medium ${
                overdueTasks.length > 0 ? 'text-red-700' : 'text-slate-500'
              }`}
            >
              {overdueTasks.length} overdue · {dueTodayTasks.length} today
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
          >
            <span>Manage follow-ups</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Completed Applications</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
              {completedApplications.length}
            </span>
            <span className="text-xs text-emerald-700 font-medium">Enrolled</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
          >
            <span>Review document queue</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Main 2-Column Operational Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Today's Priority Tasks + Recently Added Students */}
        <div className="lg:col-span-7 space-y-6">
          {/* Today's Priority Tasks */}
          <section className="bg-white border border-slate-200 rounded-lg">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Today&apos;s Priority Tasks
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Overdue items and follow-ups due today
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                View all tasks
              </button>
            </div>

            {priorityTasks.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-slate-600">No overdue or due-today tasks remaining.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="mt-3 px-3.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100"
                >
                  Schedule a follow-up
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {priorityTasks.map((task) => {
                  const bucket = getTaskBucket(task);
                  const student = task.studentId
                    ? state.students.find((s) => s.id === task.studentId)
                    : undefined;
                  const assignee = state.users.find((u) => u.id === task.assignedToId);

                  return (
                    <li
                      key={task.id}
                      className="px-5 py-3.5 flex items-start gap-3.5 hover:bg-slate-50/70 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => toggleTaskComplete(task.id)}
                        className="mt-0.5 w-4 h-4 rounded border border-slate-300 hover:border-blue-600 flex items-center justify-center shrink-0 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        aria-label={`Mark "${task.title}" completed`}
                      >
                        {task.status === 'Completed' && <Check className="w-3 h-3 text-blue-700" />}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <span className="text-sm font-medium text-slate-900">
                            {task.title}
                          </span>
                          <StatusText
                            label={bucket}
                            tone={bucket === 'Overdue' ? 'danger' : 'warning'}
                            showIcon
                          />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {student && (
                            <button
                              type="button"
                              onClick={() => onOpenStudent(student.id)}
                              className="text-blue-700 hover:underline font-medium"
                            >
                              {student.fullName}
                            </button>
                          )}
                          {student && <span aria-hidden="true">·</span>}
                          <span>Assigned: {assignee?.name || 'Unassigned'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">Due {formatShortDate(task.dueDate)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{task.priority} priority</span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Recently Added Students */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Recently Added Students
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Central profiles ready for application reuse
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('students')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                All students
              </button>
            </div>

            {recentStudents.length === 0 ? (
              <div className="p-8 text-center">
                <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-600">No students registered yet.</p>
                <button
                  type="button"
                  onClick={onStartNewStudent}
                  className="mt-3 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                >
                  Register First Student
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">ID</th>
                      <th className="py-2.5 px-4">Student</th>
                      <th className="py-2.5 px-4">Destinations</th>
                      <th className="py-2.5 px-4 text-right">Profile</th>
                      <th className="py-2.5 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {recentStudents.map((s) => {
                      const completeness = computeStudentProfileCompleteness(s);
                      return (
                        <tr
                          key={s.id}
                          onClick={() => onOpenStudent(s.id)}
                          className="hover:bg-slate-50 cursor-pointer transition-colors"
                        >
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                            {s.id}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900">{s.fullName}</div>
                            <div className="text-xs text-slate-500">{s.targetStudyLevel || 'Unspecified'}</div>
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600">
                            {s.targetCountries.length > 0 ? s.targetCountries.join(', ') : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                            {completeness}%
                          </td>
                          <td className="py-2.5 px-4">
                            <StatusText
                              label={s.status}
                              tone={getStudentStatusTone(s.status)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right 5 Cols: Application Status Overview + Upcoming Deadlines */}
        <div className="lg:col-span-5 space-y-6">
          {/* Application Status Overview */}
          <section className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Application Status Overview
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pipeline distribution across {state.applications.length} applications
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('applications')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                Open pipeline
              </button>
            </div>

            <div className="space-y-3">
              {statusCounts.map((row) => {
                const widthPct = Math.round((row.count / maxStatusCount) * 100);
                return (
                  <div key={row.status}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <StatusText
                        label={row.status}
                        tone={getApplicationStatusTone(row.status)}
                      />
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {row.count}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-700 rounded-full transition-all"
                        style={{ width: `${row.count === 0 ? 0 : Math.max(8, widthPct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Upcoming Deadlines */}
          <section className="bg-white border border-slate-200 rounded-lg">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Upcoming Deadlines
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active university submissions ordered by due date
                </p>
              </div>
              <CalendarClock className="w-4 h-4 text-slate-400" />
            </div>

            {upcomingDeadlines.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                No active application deadlines scheduled.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {upcomingDeadlines.map((app) => {
                  const student = state.students.find((s) => s.id === app.studentId);
                  const missingCount = getApplicationMissingCount(app);
                  const isUrgent = app.deadline <= today;

                  return (
                    <li
                      key={app.id}
                      onClick={() => onOpenApplication(app.id)}
                      className="px-5 py-3.5 hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {app.university}
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {student?.fullName} · {app.programme}
                          </div>
                        </div>
                        <span
                          className={`font-mono text-xs font-medium whitespace-nowrap ${
                            isUrgent ? 'text-red-700' : 'text-slate-700'
                          }`}
                        >
                          {formatShortDate(app.deadline)}
                        </span>
                      </div>

                      <div className="mt-2 flex items-center gap-3 text-xs text-slate-500">
                        <StatusText
                          label={app.status}
                          tone={getApplicationStatusTone(app.status)}
                        />
                        <span aria-hidden="true">·</span>
                        {missingCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <FileWarning className="w-3.5 h-3.5" />
                            {missingCount} missing doc{missingCount === 1 ? '' : 's'}
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-medium">Checklist complete</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
