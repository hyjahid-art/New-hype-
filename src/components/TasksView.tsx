import React, { useMemo, useState } from 'react';
import { Check, CheckSquare, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { TaskBucket, TaskPriority } from '../types/crm';
import { formatShortDate, getTaskBucket, getTodayISO } from '../utils/crmRules';
import { StatusText } from './StatusText';

interface TasksViewProps {
  onOpenStudent: (studentId: string) => void;
  onOpenApplication: (applicationId: string) => void;
}

type TaskFilterTab = 'open' | TaskBucket;

export function TasksView({ onOpenStudent, onOpenApplication }: TasksViewProps) {
  const { state, currentUser, createTask, toggleTaskComplete, deleteTask } = useWorkspace();
  const [activeTab, setActiveTab] = useState<TaskFilterTab>('open');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [studentId, setStudentId] = useState('');
  const [applicationId, setApplicationId] = useState('');
  const [assignedToId, setAssignedToId] = useState(currentUser.id);
  const [dueDate, setDueDate] = useState(getTodayISO());
  const [priority, setPriority] = useState<TaskPriority>('Medium');

  const counts = useMemo(() => {
    const map = { Overdue: 0, 'Due Today': 0, Upcoming: 0, Completed: 0 };
    for (const t of state.tasks) {
      map[getTaskBucket(t)] += 1;
    }
    return map;
  }, [state.tasks]);

  const studentApps = useMemo(
    () => (studentId ? state.applications.filter((a) => a.studentId === studentId) : []),
    [state.applications, studentId]
  );

  const filteredTasks = useMemo(() => {
    return state.tasks
      .filter((t) => {
        const bucket = getTaskBucket(t);
        if (activeTab === 'open' && bucket === 'Completed') return false;
        if (activeTab !== 'open' && bucket !== activeTab) return false;
        if (assigneeFilter !== 'all' && t.assignedToId !== assigneeFilter) return false;
        return true;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [state.tasks, activeTab, assigneeFilter]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    createTask({
      title: title.trim(),
      description: description.trim() || undefined,
      studentId: studentId || undefined,
      applicationId: applicationId || undefined,
      assignedToId,
      dueDate,
      priority,
    });
    setTitle('');
    setDescription('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Tasks & Reminders
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage counsellor follow-ups, document chases, and submission deadlines.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Create Task Form */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-blue-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              New Follow-Up Task
            </h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Task Title <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Request updated bank statement"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Link to Student (Optional)
            </label>
            <select
              value={studentId}
              onChange={(e) => {
                setStudentId(e.target.value);
                setApplicationId('');
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
            >
              <option value="">General / No student</option>
              {state.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.id})
                </option>
              ))}
            </select>
          </div>

          {studentApps.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Link to Application (Optional)
              </label>
              <select
                value={applicationId}
                onChange={(e) => setApplicationId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                <option value="">None</option>
                {studentApps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.university} ({a.id})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Assign To</label>
            <select
              value={assignedToId}
              onChange={(e) => setAssignedToId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
            >
              {state.users
                .filter((u) => u.active)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </div>

          <button
            type="submit"
            className="w-full px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
          >
            Create Task
          </button>
        </form>

        {/* Right: Task Buckets & List */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(
                [
                  {
                    key: 'open',
                    label: `All Open (${counts.Overdue + counts['Due Today'] + counts.Upcoming})`,
                  },
                  { key: 'Overdue', label: `Overdue (${counts.Overdue})` },
                  { key: 'Due Today', label: `Due Today (${counts['Due Today']})` },
                  { key: 'Upcoming', label: `Upcoming (${counts.Upcoming})` },
                  { key: 'Completed', label: `Completed (${counts.Completed})` },
                ] as { key: TaskFilterTab; label: string }[]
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

            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              aria-label="Filter tasks by team member"
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
            >
              <option value="all">All Team Members</option>
              {state.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
            {filteredTasks.length === 0 ? (
              <div className="p-12 text-center">
                <CheckSquare className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm text-slate-600">No tasks in this category.</p>
              </div>
            ) : (
              filteredTasks.map((task) => {
                const bucket = getTaskBucket(task);
                const student = task.studentId
                  ? state.students.find((s) => s.id === task.studentId)
                  : undefined;
                const app = task.applicationId
                  ? state.applications.find((a) => a.id === task.applicationId)
                  : undefined;
                const assignee = state.users.find((u) => u.id === task.assignedToId);

                return (
                  <div
                    key={task.id}
                    className="p-4 flex items-start gap-3.5 hover:bg-slate-50/70 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => toggleTaskComplete(task.id)}
                      className="mt-0.5 w-4 h-4 rounded border border-slate-300 hover:border-blue-600 flex items-center justify-center shrink-0"
                      aria-label={`Toggle "${task.title}"`}
                    >
                      {task.status === 'Completed' && <Check className="w-3 h-3 text-blue-700" />}
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`text-sm font-medium ${
                            task.status === 'Completed'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <StatusText
                            label={bucket}
                            tone={
                              bucket === 'Completed'
                                ? 'success'
                                : bucket === 'Overdue'
                                  ? 'danger'
                                  : bucket === 'Due Today'
                                    ? 'warning'
                                    : 'neutral'
                            }
                            showIcon
                          />
                          <button
                            type="button"
                            onClick={() => deleteTask(task.id)}
                            className="p-1 text-slate-400 hover:text-red-700"
                            aria-label={`Delete task ${task.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {task.description && (
                        <p className="text-xs text-slate-600 mt-1">{task.description}</p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {student && (
                          <button
                            type="button"
                            onClick={() => onOpenStudent(student.id)}
                            className="text-blue-700 hover:underline font-medium"
                          >
                            {student.fullName}
                          </button>
                        )}
                        {app && (
                          <>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              onClick={() => onOpenApplication(app.id)}
                              className="text-blue-700 hover:underline"
                            >
                              {app.university} ({app.id})
                            </button>
                          </>
                        )}
                        {(student || app) && <span aria-hidden="true">·</span>}
                        <span>Assigned: {assignee?.name || 'Unassigned'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">Due {formatShortDate(task.dueDate)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{task.priority} priority</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
