import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  FileCheck2,
  GraduationCap,
  Link2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useFinance } from '../context/FinanceContext';
import { formatMoney } from '../utils/financeRules';
import {
  Application,
  ApplicationRequirementItem,
  ApplicationStatus,
  DocumentRequiredStatus,
} from '../types/crm';
import {
  addDaysISO,
  formatDateTime,
  formatShortDate,
  getApplicationCompletionPct,
  getApplicationMissingCount,
} from '../utils/crmRules';
import {
  getApplicationStatusTone,
  getDocumentStatusTone,
  StatusText,
} from './StatusText';
import { CountrySelector } from './CountrySelector';

interface ApplicationsViewProps {
  selectedApplicationId: string | null;
  creatingForStudentId: string | null;
  onSelectApplication: (appId: string | null) => void;
  onStartCreate: (studentId?: string) => void;
  onCancelCreate: () => void;
  onOpenStudent: (studentId: string) => void;
}

const ALL_STATUSES: ApplicationStatus[] = [
  'Draft',
  'Checklist Pending',
  'Submitted',
  'Conditional Offer',
  'Unconditional Offer',
  'Visa Lodged',
  'Enrolled',
  'Rejected',
  'Withdrawn',
];

export function ApplicationsView({
  selectedApplicationId,
  creatingForStudentId,
  onSelectApplication,
  onStartCreate,
  onCancelCreate,
  onOpenStudent,
}: ApplicationsViewProps) {
  const {
    state,
    currentUser,
    permissions,
    createApplication,
    updateApplicationStatus,
    updateApplicationRequirement,
    addApplicationNote,
  } = useWorkspace();
  const { finance } = useFinance();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [noteDraft, setNoteDraft] = useState('');

  // Create Application Form State
  const isCreating = creatingForStudentId !== null;
  const activeStudents = state.students.filter((s) => s.status !== 'Archived');
  const [formStudentId, setFormStudentId] = useState<string>(
    creatingForStudentId && creatingForStudentId !== 'new'
      ? creatingForStudentId
      : activeStudents[0]?.id || ''
  );
  const [formCountry, setFormCountry] = useState('United Kingdom');
  const [formUniversity, setFormUniversity] = useState('');
  const [formProgramme, setFormProgramme] = useState('');
  const [formIntake, setFormIntake] = useState(
    state.organization.enabledIntakes[0] || 'September 2027'
  );
  const [formAppType, setFormAppType] = useState('Direct University Application');
  const [formDeadline, setFormDeadline] = useState(addDaysISO(30));
  const [formCounsellorId, setFormCounsellorId] = useState(currentUser.id);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [draftChecklist, setDraftChecklist] = useState<ApplicationRequirementItem[]>([]);
  const [customDocName, setCustomDocName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const selectedStudentForForm = state.students.find((s) => s.id === formStudentId);
  const studentVaultDocs = useMemo(
    () =>
      state.documents.filter(
        (d) =>
          d.studentId === formStudentId &&
          (permissions.canViewFinancials || !d.isConfidentialFinancial)
      ),
    [state.documents, formStudentId, permissions.canViewFinancials]
  );

  // Sync checklist whenever template or student changes
  const applyTemplateToChecklist = (tplId: string, targetStudentId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = state.templates.find((t) => t.id === tplId);
    if (!tpl) {
      setDraftChecklist([]);
      return;
    }
    const docsForStudent = state.documents.filter((d) => d.studentId === targetStudentId);
    const items: ApplicationRequirementItem[] = tpl.items.map((item, idx) => {
      const match = docsForStudent.find(
        (d) => d.documentType.toLowerCase() === item.documentType.toLowerCase()
      );
      return {
        id: `req-new-${Date.now()}-${idx}`,
        documentType: item.documentType,
        category: item.category,
        requiredStatus: item.requiredStatus,
        status:
          item.requiredStatus === 'Not Applicable'
            ? 'Not Applicable'
            : match
              ? match.status
              : 'Missing',
        linkedDocumentId: match?.id,
      };
    });
    setDraftChecklist(items);
  };

  // Initialize template once when opening create view
  React.useEffect(() => {
    if (!isCreating) return;
    if (creatingForStudentId && creatingForStudentId !== 'new') {
      setFormStudentId(creatingForStudentId);
      const stu = state.students.find((s) => s.id === creatingForStudentId);
      const defaultCountry = stu?.targetCountries[0] || 'United Kingdom';
      setFormCountry(defaultCountry);
      const matchingTpl =
        state.templates.find(
          (t) => t.country === defaultCountry && t.studyLevel === stu?.targetStudyLevel
        ) || state.templates[0];
      if (matchingTpl) {
        applyTemplateToChecklist(matchingTpl.id, creatingForStudentId);
      }
    } else if (activeStudents[0]) {
      const matchingTpl = state.templates[0];
      if (matchingTpl) {
        applyTemplateToChecklist(matchingTpl.id, activeStudents[0].id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creatingForStudentId]);

  const selectedApplication = selectedApplicationId
    ? state.applications.find((a) => a.id === selectedApplicationId)
    : undefined;

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.applications.filter((app) => {
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (!q) return true;
      const stu = state.students.find((s) => s.id === app.studentId);
      return (
        app.id.toLowerCase().includes(q) ||
        app.university.toLowerCase().includes(q) ||
        app.programme.toLowerCase().includes(q) ||
        app.country.toLowerCase().includes(q) ||
        (stu?.fullName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [state.applications, state.students, searchQuery, statusFilter]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formStudentId) {
      setCreateError('Select an existing student profile.');
      return;
    }
    if (!formUniversity.trim() || !formProgramme.trim()) {
      setCreateError('University name and Programme title are required.');
      return;
    }
    const created = createApplication({
      studentId: formStudentId,
      university: formUniversity.trim(),
      country: formCountry,
      programme: formProgramme.trim(),
      intake: formIntake,
      applicationType: formAppType,
      deadline: formDeadline,
      assignedCounsellorId: formCounsellorId,
      templateId: selectedTemplateId || undefined,
      customRequirements: draftChecklist,
    });
    setFormUniversity('');
    setFormProgramme('');
    setCreateError(null);
    onCancelCreate();
    onSelectApplication(created.id);
  };

  // 1. CREATE APPLICATION VIEW (WORKFLOW B)
  if (isCreating) {
    return (
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <button
              type="button"
              onClick={onCancelCreate}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Cancel & Back</span>
            </button>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Create University Application
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Reuses saved student details and generates an isolated checklist snapshot from a template.
            </p>
          </div>
        </div>

        {createError && (
          <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
            {createError}
          </div>
        )}

        <form onSubmit={handleCreateSubmit} className="space-y-6">
          {/* Student Selection + Retrieved Central Record Summary */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              1. Student Record Reuse
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Select Student <span className="text-red-600">*</span>
                </label>
                <select
                  value={formStudentId}
                  onChange={(e) => {
                    setFormStudentId(e.target.value);
                    if (selectedTemplateId) {
                      applyTemplateToChecklist(selectedTemplateId, e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                >
                  {activeStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.id})
                    </option>
                  ))}
                </select>
              </div>

              {selectedStudentForForm && (
                <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 text-xs space-y-1">
                  <div className="font-semibold text-slate-900">
                    Retrieved Central Data ({selectedStudentForForm.id})
                  </div>
                  <div className="text-slate-600">
                    Passport: <span className="font-mono">{selectedStudentForForm.passportNumber || '—'}</span> · Email: {selectedStudentForForm.email || '—'}
                  </div>
                  <div className="text-slate-600">
                    Academics:{' '}
                    {selectedStudentForForm.academics[0]
                      ? `${selectedStudentForForm.academics[0].level} in ${selectedStudentForForm.academics[0].fieldOfStudy} (${selectedStudentForForm.academics[0].score})`
                      : 'None recorded'}
                  </div>
                  <div className="text-slate-600">
                    English:{' '}
                    {selectedStudentForForm.englishTests[0]
                      ? `${selectedStudentForForm.englishTests[0].testType} ${selectedStudentForForm.englishTests[0].overallScore}`
                      : 'None recorded'}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Application Details */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              2. Target University & Programme
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Destination Country
                </label>
                <CountrySelector
                  mode="single"
                  value={formCountry}
                  onChange={(country) => {
                    setFormCountry(country);
                    const match = state.templates.find(
                      (t) => t.country.toLowerCase() === country.toLowerCase()
                    );
                    if (match) applyTemplateToChecklist(match.id, formStudentId);
                  }}
                  allowAdd
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  University Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={formUniversity}
                  onChange={(e) => setFormUniversity(e.target.value)}
                  placeholder="e.g. University of Edinburgh"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Programme Title <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={formProgramme}
                  onChange={(e) => setFormProgramme(e.target.value)}
                  placeholder="e.g. MSc Artificial Intelligence"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Intake</label>
                <select
                  value={formIntake}
                  onChange={(e) => setFormIntake(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                >
                  {state.organization.enabledIntakes.map((intake) => (
                    <option key={intake} value={intake}>
                      {intake}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Application Type
                </label>
                <select
                  value={formAppType}
                  onChange={(e) => setFormAppType(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                >
                  <option value="Direct University Application">Direct University Application</option>
                  <option value="UCAS Portal">UCAS Portal</option>
                  <option value="Uni-Assist Portal">Uni-Assist Portal</option>
                  <option value="Common App">Common App</option>
                  <option value="Partner Agent Portal">Partner Agent Portal</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Application Deadline
                </label>
                <input
                  type="date"
                  value={formDeadline}
                  onChange={(e) => setFormDeadline(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assigned Counsellor
                </label>
                <select
                  value={formCounsellorId}
                  onChange={(e) => setFormCounsellorId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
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
            </div>
          </section>

          {/* Document Template & Central Vault Reuse */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  3. Document Requirement Checklist Snapshot
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Matching documents from {selectedStudentForForm?.fullName}&apos;s central vault are linked automatically.
                </p>
              </div>
              <select
                value={selectedTemplateId}
                onChange={(e) => applyTemplateToChecklist(e.target.value, formStudentId)}
                aria-label="Select document requirement template"
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-md"
              >
                <option value="">Custom Empty Checklist</option>
                {state.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.country} · {t.items.length} items)
                  </option>
                ))}
              </select>
            </div>

            {draftChecklist.length > 0 && (
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 px-3">Required Document</th>
                      <th className="py-2 px-3">Category</th>
                      <th className="py-2 px-3">Requirement</th>
                      <th className="py-2 px-3">Vault Match / Reuse</th>
                      <th className="py-2 px-3 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draftChecklist.map((item) => {
                      const linkedDoc = item.linkedDocumentId
                        ? studentVaultDocs.find((d) => d.id === item.linkedDocumentId)
                        : undefined;
                      return (
                        <tr key={item.id}>
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            {item.documentType}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{item.category}</td>
                          <td className="py-2.5 px-3">
                            <select
                              value={item.requiredStatus}
                              onChange={(e) =>
                                setDraftChecklist((prev) =>
                                  prev.map((r) =>
                                    r.id === item.id
                                      ? {
                                          ...r,
                                          requiredStatus: e.target.value as DocumentRequiredStatus,
                                        }
                                      : r
                                  )
                                )
                              }
                              className="px-2 py-1 bg-white border border-slate-200 rounded"
                            >
                              <option value="Required">Required</option>
                              <option value="Optional">Optional</option>
                              <option value="Not Applicable">Not Applicable</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-3">
                            {linkedDoc ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <Link2 className="w-3.5 h-3.5" />
                                Reused ({linkedDoc.status})
                              </span>
                            ) : (
                              <span className="text-amber-700">Missing in vault</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setDraftChecklist((prev) => prev.filter((r) => r.id !== item.id))
                              }
                              className="text-slate-400 hover:text-red-700"
                              aria-label={`Remove ${item.documentType}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={customDocName}
                onChange={(e) => setCustomDocName(e.target.value)}
                placeholder="Add custom requirement (e.g. Portfolio PDF)"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-md"
              />
              <button
                type="button"
                onClick={() => {
                  if (!customDocName.trim()) return;
                  setDraftChecklist((prev) => [
                    ...prev,
                    {
                      id: `req-custom-${Date.now()}`,
                      documentType: customDocName.trim(),
                      category: 'Application Support',
                      requiredStatus: 'Required',
                      status: 'Missing',
                    },
                  ]);
                  setCustomDocName('');
                }}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200"
              >
                Add Requirement
              </button>
            </div>
          </section>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onCancelCreate}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              Create Application & Save Snapshot
            </button>
          </div>
        </form>
      </div>
    );
  }

  // 2. APPLICATION DETAIL VIEW
  if (selectedApplication) {
    const student = state.students.find((s) => s.id === selectedApplication.studentId);
    const completionPct = getApplicationCompletionPct(selectedApplication);
    const missingCount = getApplicationMissingCount(selectedApplication);
    const vaultDocs = state.documents.filter(
      (d) =>
        d.studentId === selectedApplication.studentId &&
        (permissions.canViewFinancials || !d.isConfidentialFinancial)
    );

    const handleAddNote = (e: React.FormEvent) => {
      e.preventDefault();
      if (!noteDraft.trim()) return;
      addApplicationNote(selectedApplication.id, noteDraft.trim());
      setNoteDraft('');
    };

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <button
            type="button"
            onClick={() => onSelectApplication(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Applications</span>
          </button>

          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-xs text-slate-500">{selectedApplication.id}</span>
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  {selectedApplication.university}
                </h1>
              </div>
              <div className="text-sm text-slate-600 mt-1">
                {selectedApplication.programme} · {selectedApplication.country} ·{' '}
                {selectedApplication.intake}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span>
                  Student:{' '}
                  {student ? (
                    <button
                      type="button"
                      onClick={() => onOpenStudent(student.id)}
                      className="font-medium text-blue-700 hover:underline"
                    >
                      {student.fullName} ({student.id})
                    </button>
                  ) : (
                    selectedApplication.studentSnapshot.fullName
                  )}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  Deadline: {formatShortDate(selectedApplication.deadline)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  Checklist: {completionPct}% ({missingCount} missing)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <label htmlFor="app-status-select" className="text-xs font-medium text-slate-500">
                Status:
              </label>
              <select
                id="app-status-select"
                value={selectedApplication.status}
                onChange={(e) =>
                  updateApplicationStatus(
                    selectedApplication.id,
                    e.target.value as ApplicationStatus
                  )
                }
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md text-slate-900"
              >
                {ALL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Application Checklist Snapshot */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Application Document Checklist Snapshot
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Template: {selectedApplication.templateNameSnapshot || 'Custom Checklist'} (isolated from future template edits)
                </p>
              </div>
              <FileCheck2 className="w-4 h-4 text-slate-400" />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2.5 px-4">Document Requirement</th>
                    <th className="py-2.5 px-4">Rule</th>
                    <th className="py-2.5 px-4">Linked Central Document</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedApplication.requirementsSnapshot.map((req) => {
                    const linkedDoc = req.linkedDocumentId
                      ? vaultDocs.find((d) => d.id === req.linkedDocumentId)
                      : undefined;
                    return (
                      <tr key={req.id}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 text-sm">
                            {req.documentType}
                          </div>
                          <div className="text-slate-400">{req.category}</div>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={req.requiredStatus}
                            onChange={(e) =>
                              updateApplicationRequirement(selectedApplication.id, req.id, {
                                requiredStatus: e.target.value as DocumentRequiredStatus,
                                status:
                                  e.target.value === 'Not Applicable'
                                    ? 'Not Applicable'
                                    : req.status === 'Not Applicable'
                                      ? 'Missing'
                                      : req.status,
                              })
                            }
                            className="px-2 py-1 bg-white border border-slate-200 rounded"
                          >
                            <option value="Required">Required</option>
                            <option value="Optional">Optional</option>
                            <option value="Not Applicable">Not Applicable</option>
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={req.linkedDocumentId || ''}
                            onChange={(e) => {
                              const docId = e.target.value || undefined;
                              const chosen = vaultDocs.find((d) => d.id === docId);
                              updateApplicationRequirement(selectedApplication.id, req.id, {
                                linkedDocumentId: docId,
                                status: chosen ? chosen.status : 'Missing',
                              });
                            }}
                            className="max-w-[220px] px-2 py-1 bg-white border border-slate-200 rounded"
                          >
                            <option value="">— Select from student vault —</option>
                            {vaultDocs.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.documentType} ({d.status})
                              </option>
                            ))}
                          </select>
                          {linkedDoc?.fileName && (
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[220px]">
                              {linkedDoc.fileName}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText
                            label={req.status}
                            tone={getDocumentStatusTone(req.status)}
                            showIcon
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Col: Historical Snapshot & Application Notes */}
          <div className="lg:col-span-4 space-y-6">
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Historical Student Snapshot
                </h2>
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="text-xs text-slate-500">
                Captured {formatDateTime(selectedApplication.studentSnapshot.capturedAt)} — preserved against later profile edits.
              </p>
              <dl className="space-y-2 text-xs pt-2 border-t border-slate-100">
                <div>
                  <dt className="text-slate-500">Name at Submission</dt>
                  <dd className="font-medium text-slate-900">
                    {selectedApplication.studentSnapshot.fullName}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Passport at Submission</dt>
                  <dd className="font-mono text-slate-900">
                    {selectedApplication.studentSnapshot.passportNumber || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Highest Qualification</dt>
                  <dd className="text-slate-800">
                    {selectedApplication.studentSnapshot.highestQualification}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">English Summary</dt>
                  <dd className="text-slate-800">
                    {selectedApplication.studentSnapshot.englishSummary}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Application Notes ({selectedApplication.notes.length})
              </h2>
              <form onSubmit={handleAddNote} className="space-y-2">
                <textarea
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Add offer conditions, portal ID, or submission remarks..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
                />
                <button
                  type="submit"
                  className="w-full px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                >
                  Add Application Note
                </button>
              </form>
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {selectedApplication.notes.map((n) => (
                  <div key={n.id} className="py-2.5 text-xs space-y-1">
                    <p className="text-slate-800">{n.content}</p>
                    <div className="text-[11px] text-slate-400">
                      {n.authorName} · {formatDateTime(n.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {permissions.canViewFinancials && finance && (
              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Linked Financial Status
                  </h2>
                  <button
                    type="button"
                    onClick={() => onOpenStudent(selectedApplication.studentId)}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    Student Profile →
                  </button>
                </div>
                {(() => {
                  const linkedPlans = finance.plans.filter(
                    (p) =>
                      p.applicationId === selectedApplication.id ||
                      p.studentId === selectedApplication.studentId
                  );
                  const linkedComms = finance.commissions.filter(
                    (c) =>
                      c.applicationId === selectedApplication.id ||
                      (c.studentId === selectedApplication.studentId &&
                        c.university === selectedApplication.university)
                  );
                  return (
                    <div className="space-y-1.5 text-xs text-slate-600">
                      <div>
                        Payment Plans:{' '}
                        <span className="font-semibold text-slate-900">
                          {linkedPlans.length} active
                        </span>
                      </div>
                      {linkedComms.map((comm) => (
                        <div key={comm.id}>
                          University Commission:{' '}
                          <span className="font-mono font-semibold text-slate-900">
                            {formatMoney(comm.expectedCommissionAmount, comm.currency)}
                          </span>{' '}
                          ({comm.status})
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </section>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. APPLICATIONS PIPELINE TABLE
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            University Applications
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Track admissions progress, deadlines, and isolated document checklists per student.
          </p>
        </div>
        {permissions.canCreateApplications && (
          <button
            type="button"
            onClick={() => onStartCreate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Create Application</span>
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student, university, programme, ID..."
            aria-label="Search applications"
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by application status"
          className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
        >
          <option value="all">All Statuses ({state.applications.length})</option>
          {ALL_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filteredApplications.length === 0 ? (
          <div className="p-12 text-center">
            <GraduationCap className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              No applications found
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Create an application from a student record to generate a checklist and track deadlines.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">App ID</th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">University & Programme</th>
                  <th className="py-3 px-4">Country / Intake</th>
                  <th className="py-3 px-4">Deadline</th>
                  <th className="py-3 px-4 text-right">Checklist</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredApplications.map((app: Application) => {
                  const student = state.students.find((s) => s.id === app.studentId);
                  const pct = getApplicationCompletionPct(app);
                  return (
                    <tr
                      key={app.id}
                      onClick={() => onSelectApplication(app.id)}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {app.id}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {student?.fullName || app.studentSnapshot.fullName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono">{app.studentId}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{app.university}</div>
                        <div className="text-xs text-slate-500">{app.programme}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div>{app.country}</div>
                        <div className="text-slate-400">{app.intake}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {formatShortDate(app.deadline)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {pct}%
                      </td>
                      <td className="py-3 px-4">
                        <StatusText
                          label={app.status}
                          tone={getApplicationStatusTone(app.status)}
                        />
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
