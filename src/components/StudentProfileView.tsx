import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  Edit3,
  FileText,
  FolderCheck,
  GraduationCap,
  Lock,
  Plus,
  Upload,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  CounsellingNote,
  DocumentRequiredStatus,
  Student,
  StudentDocument,
  TaskPriority,
} from '../types/crm';
import {
  computeStudentProfileCompleteness,
  formatDateTime,
  formatShortDate,
  getApplicationCompletionPct,
  getMissingRequiredDocuments,
  getTaskBucket,
  getTodayISO,
  isDocumentExpired,
  isDocumentExpiringSoon,
} from '../utils/crmRules';
import {
  getApplicationStatusTone,
  getDocumentStatusTone,
  getStudentStatusTone,
  StatusText,
} from './StatusText';
import { ReviewDocumentModal, UploadDocumentModal } from './DocumentActionModals';
import { SmartDocumentChecklistModal } from './SmartDocumentChecklistModal';
import { StudentPaymentsTab } from './finance/StudentPaymentsTab';

interface StudentProfileViewProps {
  studentId: string;
  initialTab?: ProfileTab;
  onBack: () => void;
  onEditStudent: (studentId: string) => void;
  onCreateApplicationForStudent: (studentId: string) => void;
  onOpenApplication: (applicationId: string) => void;
  onOpenAIForStudent: (studentId: string) => void;
}

export type ProfileTab =
  | 'overview'
  | 'documents'
  | 'applications'
  | 'payments'
  | 'notes'
  | 'tasks'
  | 'activity';

const STUDENT_STATUSES: Student['status'][] = [
  'Draft',
  'Active',
  'Application In Progress',
  'Offer Received',
  'Visa Stage',
  'Completed',
  'Archived',
];

export function StudentProfileView({
  studentId,
  initialTab = 'overview',
  onBack,
  onEditStudent,
  onCreateApplicationForStudent,
  onOpenApplication,
  onOpenAIForStudent,
}: StudentProfileViewProps) {
  const {
    state,
    currentUser,
    permissions,
    updateStudentStatus,
    assignStudentCounsellor,
    addCounsellingNote,
    createTask,
    toggleTaskComplete,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab);
  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, studentId]);
  const [checklistModalOpen, setChecklistModalOpen] = useState(false);
  const [uploadModalState, setUploadModalState] = useState<{
    existingDoc?: StudentDocument;
    prefill?: {
      documentType: string;
      category: string;
      requiredStatus: DocumentRequiredStatus;
    };
  } | null>(null);
  const [reviewModalDoc, setReviewModalDoc] = useState<StudentDocument | null>(null);

  // Counselling Note form state
  const [noteCategory, setNoteCategory] =
    useState<CounsellingNote['category']>('Initial Consultation');
  const [noteContent, setNoteContent] = useState('');

  // Task form state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(getTodayISO());
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('Medium');

  const student = state.students.find((s) => s.id === studentId);

  const studentDocs = useMemo(
    () =>
      state.documents.filter(
        (d) =>
          d.studentId === studentId &&
          (permissions.canViewFinancials || !d.isConfidentialFinancial)
      ),
    [state.documents, studentId, permissions.canViewFinancials]
  );

  const studentApps = useMemo(
    () => state.applications.filter((a) => a.studentId === studentId),
    [state.applications, studentId]
  );

  const studentNotes = useMemo(
    () =>
      state.counsellingNotes
        .filter((n) => n.studentId === studentId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.counsellingNotes, studentId]
  );

  const studentTasks = useMemo(
    () =>
      state.tasks
        .filter((t) => t.studentId === studentId)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [state.tasks, studentId]
  );

  const studentLogs = useMemo(
    () =>
      state.activityLogs
        .filter((l) => l.studentId === studentId || l.entityId === studentId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.activityLogs, studentId]
  );

  const vaultChecklistSummary = useMemo(() => {
    if (!student) return null;
    const seenCountries = new Set<string>();
    const detectedCountries: string[] = [];
    for (const c of [
      ...(student.targetCountries || []),
      ...studentApps.map((a) => a.country),
    ]) {
      const clean = c.trim();
      if (clean && !seenCountries.has(clean.toLowerCase())) {
        seenCountries.add(clean.toLowerCase());
        detectedCountries.push(clean);
      }
    }

    const matchedTemplates: typeof state.templates = [];
    for (const country of detectedCountries) {
      const countryTpls = state.templates.filter(
        (t) => t.country.toLowerCase() === country.toLowerCase()
      );
      if (countryTpls.length === 0) continue;
      const studyMatches = countryTpls.filter(
        (t) =>
          t.studyLevel.toLowerCase() === student.targetStudyLevel.toLowerCase()
      );
      matchedTemplates.push(...(studyMatches.length > 0 ? studyMatches : countryTpls));
    }

    const itemMap = new Map<
      string,
      { documentType: string; requiredStatus: DocumentRequiredStatus }
    >();
    for (const tpl of matchedTemplates) {
      for (const item of tpl.items) {
        const key = item.documentType.trim().toLowerCase();
        const prev = itemMap.get(key);
        if (!prev) {
          itemMap.set(key, {
            documentType: item.documentType,
            requiredStatus: item.requiredStatus,
          });
        } else if (item.requiredStatus === 'Required') {
          prev.requiredStatus = 'Required';
        }
      }
    }

    const checklistItems = Array.from(itemMap.values());
    const pendingReview = studentDocs.filter(
      (d) => !isDocumentExpired(d) && d.status === 'Received'
    ).length;
    const needsReplacement = studentDocs.filter(
      (d) => isDocumentExpired(d) || d.status === 'Rejected'
    ).length;

    if (checklistItems.length > 0) {
      const reqItems = checklistItems.filter((i) => i.requiredStatus === 'Required');
      const optItems = checklistItems.filter((i) => i.requiredStatus === 'Optional');

      let requiredSubmitted = 0;
      for (const item of reqItems) {
        const doc = studentDocs.find(
          (d) =>
            d.documentType.trim().toLowerCase() ===
            item.documentType.trim().toLowerCase()
        );
        if (
          doc &&
          !isDocumentExpired(doc) &&
          (doc.status === 'Approved' || doc.status === 'Received')
        ) {
          requiredSubmitted += 1;
        }
      }

      let optionalUploaded = 0;
      for (const item of optItems) {
        const doc = studentDocs.find(
          (d) =>
            d.documentType.trim().toLowerCase() ===
            item.documentType.trim().toLowerCase()
        );
        if (
          doc &&
          !isDocumentExpired(doc) &&
          (doc.status === 'Approved' || doc.status === 'Received')
        ) {
          optionalUploaded += 1;
        }
      }

      const requiredMissing = Math.max(0, reqItems.length - requiredSubmitted);
      const pct =
        reqItems.length > 0
          ? Math.round((requiredSubmitted / reqItems.length) * 100)
          : 0;

      return {
        detectedCountries,
        matchedTemplatesCount: matchedTemplates.length,
        totalRequired: reqItems.length,
        totalOptional: optItems.length,
        requiredSubmitted,
        requiredMissing,
        optionalUploaded,
        pendingReview,
        needsReplacement,
        pct,
      };
    }

    const reqDocs = studentDocs.filter((d) => d.requiredStatus === 'Required');
    const optDocs = studentDocs.filter((d) => d.requiredStatus === 'Optional');
    const requiredSubmitted = reqDocs.filter(
      (d) => !isDocumentExpired(d) && (d.status === 'Approved' || d.status === 'Received')
    ).length;
    const optionalUploaded = optDocs.filter(
      (d) => !isDocumentExpired(d) && (d.status === 'Approved' || d.status === 'Received')
    ).length;
    const requiredMissing = Math.max(0, reqDocs.length - requiredSubmitted);
    const pct =
      reqDocs.length > 0 ? Math.round((requiredSubmitted / reqDocs.length) * 100) : 0;

    return {
      detectedCountries,
      matchedTemplatesCount: 0,
      totalRequired: reqDocs.length,
      totalOptional: optDocs.length,
      requiredSubmitted,
      requiredMissing,
      optionalUploaded,
      pendingReview,
      needsReplacement,
      pct,
    };
  }, [student, studentApps, state.templates, studentDocs]);

  if (!student) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <p className="text-sm text-slate-600">Student record not found.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-4 py-2 text-xs font-medium text-blue-700 bg-blue-50 rounded-md"
        >
          Back to Students
        </button>
      </div>
    );
  }

  const missingDocs = getMissingRequiredDocuments(studentDocs);
  const expiredDocs = studentDocs.filter((d) => isDocumentExpired(d));
  const completeness = computeStudentProfileCompleteness(student);

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteContent.trim()) return;
    addCounsellingNote({
      studentId: student.id,
      category: noteCategory,
      content: noteContent.trim(),
    });
    setNoteContent('');
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    createTask({
      title: taskTitle.trim(),
      studentId: student.id,
      assignedToId: student.assignedCounsellorId || currentUser.id,
      dueDate: taskDueDate,
      priority: taskPriority,
    });
    setTaskTitle('');
  };

  return (
    <div className="space-y-6">
      {/* Top Profile Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Student Directory</span>
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                {student.fullName}
              </h1>
              <span className="font-mono text-xs text-slate-500">{student.id}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <StatusText
                label={student.status}
                tone={getStudentStatusTone(student.status)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span>{student.email || 'No email'}</span>
              <span aria-hidden="true">·</span>
              <span>{student.phone || 'No phone'}</span>
              <span aria-hidden="true">·</span>
              <span>Passport: <span className="font-mono">{student.passportNumber || '—'}</span></span>
              <span aria-hidden="true">·</span>
              <span>Completeness: <span className="font-mono font-medium">{completeness}%</span></span>
              {missingDocs.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-red-700 font-medium">
                    {missingDocs.length} missing required doc{missingDocs.length === 1 ? '' : 's'}
                  </span>
                </>
              )}
              {expiredDocs.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-red-700 font-medium">
                    {expiredDocs.length} expired doc{expiredDocs.length === 1 ? '' : 's'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {permissions.canUseAI && (
              <button
                type="button"
                onClick={() => onOpenAIForStudent(student.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5 text-blue-700" />
                <span>AI Summary</span>
              </button>
            )}
            {permissions.canManageStudents && (
              <button
                type="button"
                onClick={() => onEditStudent(student.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>
            )}
            {permissions.canCreateApplications && (
              <button
                type="button"
                onClick={() => onCreateApplicationForStudent(student.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Create Application</span>
              </button>
            )}
          </div>
        </div>

        {/* Status & Counsellor Assignment Row */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-6 text-xs">
          <div className="flex items-center gap-2">
            <label htmlFor="profile-status-select" className="text-slate-500 font-medium">
              Stage:
            </label>
            <select
              id="profile-status-select"
              disabled={!permissions.canManageStudents}
              value={student.status}
              onChange={(e) =>
                updateStudentStatus(student.id, e.target.value as Student['status'])
              }
              className="px-2.5 py-1 bg-white border border-slate-200 rounded text-slate-800 disabled:bg-slate-50"
            >
              {STUDENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="profile-counsellor-select" className="text-slate-500 font-medium">
              Assigned Counsellor:
            </label>
            <select
              id="profile-counsellor-select"
              disabled={!permissions.canManageStudents}
              value={student.assignedCounsellorId}
              onChange={(e) => assignStudentCounsellor(student.id, e.target.value)}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded text-slate-800 disabled:bg-slate-50"
            >
              {state.users
                .filter((u) => u.active && u.role !== 'reviewer')
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="text-slate-500 ml-auto font-mono">
            Updated {formatShortDate(student.updatedAt)}
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-fit max-w-full">
        {(
          [
            { key: 'overview', label: 'Profile Overview' },
            { key: 'documents', label: `Documents (${studentDocs.length})` },
            { key: 'applications', label: `Applications (${studentApps.length})` },
            { key: 'payments', label: 'Payments' },
            { key: 'notes', label: `Counselling Notes (${studentNotes.length})` },
            { key: 'tasks', label: `Tasks (${studentTasks.length})` },
            { key: 'activity', label: `Activity History (${studentLogs.length})` },
          ] as { key: ProfileTab; label: string }[]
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

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Personal & Family */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 border-b border-slate-100 pb-2">
              Personal & Family Details
            </h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-slate-500">Date of Birth</dt>
                <dd className="text-slate-900 font-medium mt-0.5 font-mono">
                  {formatShortDate(student.dateOfBirth)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Nationality</dt>
                <dd className="text-slate-900 font-medium mt-0.5">{student.nationality || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Passport Number</dt>
                <dd className="text-slate-900 font-medium mt-0.5 font-mono">
                  {student.passportNumber || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Passport Expiry</dt>
                <dd
                  className={`font-medium mt-0.5 font-mono ${
                    student.passportExpiry && student.passportExpiry < getTodayISO()
                      ? 'text-red-700'
                      : 'text-slate-900'
                  }`}
                >
                  {formatShortDate(student.passportExpiry)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Residence</dt>
                <dd className="text-slate-900 font-medium mt-0.5">
                  {[student.address, student.city, student.countryOfResidence]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Emergency Contact</dt>
                <dd className="text-slate-900 font-medium mt-0.5">
                  {student.emergencyContactName || '—'}
                  {student.emergencyContactRelation
                    ? ` (${student.emergencyContactRelation})`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Emergency Phone</dt>
                <dd className="text-slate-900 font-medium mt-0.5 font-mono">
                  {student.emergencyContactPhone || '—'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Study Preferences & Financial */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 border-b border-slate-100 pb-2">
                Study Preferences
              </h2>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                <div>
                  <dt className="text-slate-500">Target Countries</dt>
                  <dd className="text-slate-900 font-medium mt-0.5">
                    {student.targetCountries.join(', ') || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Study Level</dt>
                  <dd className="text-slate-900 font-medium mt-0.5">
                    {student.targetStudyLevel || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Target Intakes</dt>
                  <dd className="text-slate-900 font-medium mt-0.5">
                    {student.targetIntakes.join(', ') || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Fields of Study</dt>
                  <dd className="text-slate-900 font-medium mt-0.5">
                    {student.targetFields.join(', ') || '—'}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500">Preferred Universities</dt>
                  <dd className="text-slate-900 font-medium mt-0.5">
                    {student.preferredUniversities.join(', ') || '—'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Financial Information (Strict RBAC Check) */}
            <div className="pt-4 border-t border-slate-100">
              <h2 className="font-display text-base font-semibold text-slate-900 mb-2">
                Financial & Sponsor Details
              </h2>
              {!permissions.canViewFinancials ? (
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 flex items-start gap-2.5 text-xs text-slate-600">
                  <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    Financial details are restricted for your active role. Only authorized roles
                    (e.g., Super Admin, Administrator) can access sponsor balances and budgets.
                  </span>
                </div>
              ) : (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                  <div>
                    <dt className="text-slate-500">Funding Source</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">
                      {student.financial.fundingSource}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Sponsor</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">
                      {student.financial.sponsorName || '—'}
                      {student.financial.sponsorRelationship
                        ? ` (${student.financial.sponsorRelationship})`
                        : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Estimated Annual Budget</dt>
                    <dd className="text-slate-900 font-mono font-semibold mt-0.5">
                      {student.financial.currency}{' '}
                      {student.financial.estimatedBudget.toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Liquid Funds Available</dt>
                    <dd className="text-slate-900 font-mono font-semibold mt-0.5">
                      {student.financial.currency}{' '}
                      {student.financial.liquidFundsAvailable.toLocaleString()}
                    </dd>
                  </div>
                  {student.financial.notes && (
                    <div className="col-span-2">
                      <dt className="text-slate-500">Notes</dt>
                      <dd className="text-slate-700 mt-0.5">{student.financial.notes}</dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          </section>

          {/* Academic History */}
          <section className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="font-display text-base font-semibold text-slate-900 border-b border-slate-100 pb-2 mb-3">
              Academic History ({student.academics.length})
            </h2>
            {student.academics.length === 0 ? (
              <p className="text-xs text-slate-500">No academic records recorded.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {student.academics.map((ac) => (
                  <div key={ac.id} className="py-3 first:pt-0 last:pb-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {ac.level} — {ac.fieldOfStudy}
                      </span>
                      <span className="font-mono font-medium text-blue-700">{ac.score}</span>
                    </div>
                    <div className="text-slate-500 mt-1">
                      {ac.institution} · {ac.country} · {ac.startYear}–{ac.endYear}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* English Proficiency, Work & Visa History */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 border-b border-slate-100 pb-2 mb-3">
                English Proficiency ({student.englishTests.length})
              </h2>
              {student.englishTests.length === 0 ? (
                <p className="text-xs text-slate-500">No English test scores recorded.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {student.englishTests.map((t) => (
                    <div key={t.id} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">{t.testType}</span>
                        <span className="font-mono font-semibold text-slate-900">
                          Overall: {t.overallScore}
                        </span>
                      </div>
                      <div className="text-slate-500 mt-1 font-mono">
                        L:{t.listening || '—'} / R:{t.reading || '—'} / W:{t.writing || '—'} / S:{t.speaking || '—'} · Tested {formatShortDate(t.testDate)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Work Experience ({student.workExperiences.length})
              </h3>
              {student.workExperiences.length === 0 ? (
                <p className="text-xs text-slate-500">No employment records.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {student.workExperiences.map((w) => (
                    <li key={w.id}>
                      <div className="font-medium text-slate-900">
                        {w.jobTitle} · {w.employer}
                      </div>
                      <div className="text-slate-500">
                        {formatShortDate(w.startDate)} –{' '}
                        {w.isCurrent ? 'Present' : formatShortDate(w.endDate)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Visa History ({student.visaHistories.length})
              </h3>
              {student.visaHistories.length === 0 ? (
                <p className="text-xs text-slate-500">No prior visa records.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {student.visaHistories.map((v) => (
                    <li key={v.id} className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-slate-900">
                          {v.country} — {v.visaType}
                        </span>
                        <span className="text-slate-500 ml-2 font-mono">
                          {formatShortDate(v.decisionDate)}
                        </span>
                      </div>
                      <StatusText
                        label={v.outcome}
                        tone={
                          v.outcome === 'Approved'
                            ? 'success'
                            : v.outcome === 'Refused'
                              ? 'danger'
                              : 'warning'
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'documents' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Central Student Document Vault
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Stored once and reusable across all university applications. Version history is preserved automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setUploadModalState({})}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Custom Upload</span>
              </button>
              <button
                type="button"
                onClick={() => setChecklistModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Add / Upload Document</span>
              </button>
            </div>
          </div>

          {vaultChecklistSummary && (
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <FolderCheck className="w-4 h-4 text-blue-700 shrink-0" />
                  <span className="font-semibold text-slate-800">
                    {vaultChecklistSummary.detectedCountries.length > 0
                      ? `Destination Checklist (${vaultChecklistSummary.detectedCountries.join(', ')})`
                      : 'Vault Document Progress'}
                  </span>
                  {vaultChecklistSummary.matchedTemplatesCount > 0 ? (
                    <span className="text-slate-500">
                      · {vaultChecklistSummary.matchedTemplatesCount} template
                      {vaultChecklistSummary.matchedTemplatesCount === 1 ? '' : 's'} matched
                    </span>
                  ) : vaultChecklistSummary.detectedCountries.length > 0 ? (
                    <span className="text-amber-800">
                      · No template configured yet for{' '}
                      {vaultChecklistSummary.detectedCountries.join(', ')}
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold text-blue-700">
                    {vaultChecklistSummary.requiredSubmitted}/
                    {vaultChecklistSummary.totalRequired} Required ({vaultChecklistSummary.pct}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => setChecklistModalOpen(true)}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    Manage Checklist
                  </button>
                </div>
              </div>

              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    vaultChecklistSummary.pct === 100 ? 'bg-emerald-600' : 'bg-blue-700'
                  }`}
                  style={{ width: `${vaultChecklistSummary.pct}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                <span>
                  Required Missing:{' '}
                  <strong
                    className={
                      vaultChecklistSummary.requiredMissing > 0
                        ? 'text-amber-700'
                        : 'text-slate-900'
                    }
                  >
                    {vaultChecklistSummary.requiredMissing}
                  </strong>
                </span>
                <span>
                  Optional Uploaded:{' '}
                  <strong className="text-slate-900">
                    {vaultChecklistSummary.optionalUploaded}/
                    {vaultChecklistSummary.totalOptional}
                  </strong>
                </span>
                <span>
                  Pending Review:{' '}
                  <strong className="text-blue-700">
                    {vaultChecklistSummary.pendingReview}
                  </strong>
                </span>
                <span>
                  Rejected / Expired:{' '}
                  <strong
                    className={
                      vaultChecklistSummary.needsReplacement > 0
                        ? 'text-red-700'
                        : 'text-slate-900'
                    }
                  >
                    {vaultChecklistSummary.needsReplacement}
                  </strong>
                </span>
              </div>
            </div>
          )}

          {studentDocs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No documents tracked for this student yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Document Type</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Requirement</th>
                    <th className="py-2.5 px-4">File Reference</th>
                    <th className="py-2.5 px-4">Expiry</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {studentDocs.map((doc) => {
                    const expired = isDocumentExpired(doc);
                    const expiringSoon = isDocumentExpiringSoon(doc);
                    return (
                      <tr key={doc.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{doc.documentType}</div>
                          {doc.rejectionReason && (
                            <div className="text-xs text-red-700 mt-0.5">
                              Reason: {doc.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">{doc.category}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">{doc.requiredStatus}</td>
                        <td className="py-3 px-4 text-xs">
                          {doc.fileName ? (
                            <div>
                              <span className="font-medium text-slate-800">{doc.fileName}</span>
                              <div className="text-[11px] text-slate-400 font-mono">
                                v{Math.max(1, doc.versionHistory.length)} · {doc.fileSize} ·{' '}
                                {formatShortDate(doc.uploadDate)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">Not uploaded</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono">
                          {doc.expiryDate ? (
                            <span
                              className={
                                expired
                                  ? 'text-red-700 font-semibold'
                                  : expiringSoon
                                    ? 'text-amber-700 font-medium'
                                    : 'text-slate-600'
                              }
                            >
                              {formatShortDate(doc.expiryDate)}
                              {expired ? ' (Expired)' : expiringSoon ? ' (Soon)' : ''}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText
                            label={expired ? 'Expired' : doc.status}
                            tone={getDocumentStatusTone(doc.status, expired)}
                            showIcon
                          />
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => setUploadModalState({ existingDoc: doc })}
                            className="text-xs font-medium text-blue-700 hover:underline"
                          >
                            {doc.fileName ? 'Upload New Version' : 'Upload File'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setReviewModalDoc(doc)}
                            className="text-xs font-medium text-slate-700 hover:underline"
                          >
                            {permissions.canReviewDocuments && doc.fileName
                              ? 'Review / History'
                              : 'History'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'applications' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                University Applications ({studentApps.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Each application preserves its own historical profile snapshot and document checklist.
              </p>
            </div>
            {permissions.canCreateApplications && (
              <button
                type="button"
                onClick={() => onCreateApplicationForStudent(student.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Application</span>
              </button>
            )}
          </div>

          {studentApps.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No university applications created for this student yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {studentApps.map((app) => {
                const pct = getApplicationCompletionPct(app);
                return (
                  <div
                    key={app.id}
                    onClick={() => onOpenApplication(app.id)}
                    className="p-5 hover:bg-slate-50 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-xs text-slate-500">{app.id}</span>
                        <span className="font-semibold text-slate-900">{app.university}</span>
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        {app.programme} · {app.country} · {app.intake}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 font-mono">
                        Deadline: {formatShortDate(app.deadline)} · Checklist completion: {pct}%
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <StatusText
                        label={app.status}
                        tone={getApplicationStatusTone(app.status)}
                      />
                      <span className="text-xs font-medium text-blue-700">Open →</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'payments' && <StudentPaymentsTab student={student} />}

      {activeTab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddNote}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4 h-fit"
          >
            <h2 className="font-display text-base font-semibold text-slate-900">
              Record Counselling Note
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={noteCategory}
                onChange={(e) =>
                  setNoteCategory(e.target.value as CounsellingNote['category'])
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                <option value="Initial Consultation">Initial Consultation</option>
                <option value="Course Selection">Course Selection</option>
                <option value="Document Follow-up">Document Follow-up</option>
                <option value="Visa Prep">Visa Prep</option>
                <option value="General">General</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Counselling Note
              </label>
              <textarea
                rows={4}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Document advice given, student preferences, or action items..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <button
              type="submit"
              className="w-full px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              Save Counselling Note
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Counselling History ({studentNotes.length})
              </h2>
            </div>
            {studentNotes.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No counselling notes recorded yet.
              </div>
            ) : (
              studentNotes.map((note) => (
                <div key={note.id} className="p-5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-slate-800">{note.category}</span>
                    <span className="font-mono">{formatDateTime(note.createdAt)}</span>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">{note.content}</p>
                  <div className="text-xs text-slate-400">Author: {note.authorName}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateTask}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4 h-fit"
          >
            <h2 className="font-display text-base font-semibold text-slate-900">
              Schedule Follow-Up Task
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Task Title</label>
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Call student regarding transcript upload"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="w-full px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              Add Follow-Up Task
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Linked Tasks ({studentTasks.length})
              </h2>
            </div>
            {studentTasks.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No tasks scheduled for this student.
              </div>
            ) : (
              studentTasks.map((t) => {
                const bucket = getTaskBucket(t);
                return (
                  <div key={t.id} className="p-4 flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => toggleTaskComplete(t.id)}
                      className="mt-0.5 w-4 h-4 rounded border border-slate-300 flex items-center justify-center shrink-0"
                      aria-label={`Toggle "${t.title}"`}
                    >
                      {t.status === 'Completed' && <Check className="w-3 h-3 text-blue-700" />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm font-medium ${
                            t.status === 'Completed'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900'
                          }`}
                        >
                          {t.title}
                        </span>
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
                        />
                      </div>
                      <div className="text-xs text-slate-500 mt-1 font-mono">
                        Due {formatShortDate(t.dueDate)} · {t.priority}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {activeTab === 'activity' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Audit & Activity Trail
            </h2>
          </div>
          {studentLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No recorded activity events yet.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {studentLogs.map((log) => (
                <li key={log.id} className="px-5 py-3.5 flex items-start justify-between gap-4 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{log.action}</span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="text-slate-600">{log.details}</span>
                    <div className="text-slate-400 mt-0.5">By {log.actorName}</div>
                  </div>
                  <span className="font-mono text-slate-400 whitespace-nowrap">
                    {formatDateTime(log.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Modals */}
      {checklistModalOpen && (
        <SmartDocumentChecklistModal
          student={student}
          studentDocs={studentDocs}
          studentAppCountries={studentApps.map((a) => a.country)}
          onClose={() => setChecklistModalOpen(false)}
          onOpenUploadModal={(params) => setUploadModalState(params)}
        />
      )}
      {uploadModalState && (
        <UploadDocumentModal
          studentId={student.id}
          existingDoc={uploadModalState.existingDoc}
          prefill={uploadModalState.prefill}
          onClose={() => setUploadModalState(null)}
        />
      )}
      {reviewModalDoc && (
        <ReviewDocumentModal
          doc={reviewModalDoc}
          onClose={() => setReviewModalDoc(null)}
        />
      )}
    </div>
  );
}
