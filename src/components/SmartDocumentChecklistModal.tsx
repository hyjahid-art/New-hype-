import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FilePlus2,
  FolderCheck,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  DocumentRequiredStatus,
  DocumentTemplateItem,
  Student,
  StudentDocument,
} from '../types/crm';
import { isDocumentExpired } from '../utils/crmRules';
import { getDocumentStatusTone, StatusText } from './StatusText';
import { CountrySelector } from './CountrySelector';

interface SmartDocumentChecklistModalProps {
  student: Student;
  studentDocs: StudentDocument[];
  studentAppCountries: string[];
  onClose: () => void;
  onOpenUploadModal: (params: {
    existingDoc?: StudentDocument;
    prefill?: {
      documentType: string;
      category: string;
      requiredStatus: DocumentRequiredStatus;
    };
  }) => void;
}

export function SmartDocumentChecklistModal({
  student,
  studentDocs,
  studentAppCountries,
  onClose,
  onOpenUploadModal,
}: SmartDocumentChecklistModalProps) {
  const {
    state,
    countries,
    permissions,
    addOrUploadDocument,
    saveTemplate,
  } = useWorkspace();

  // Detect student's target countries first, then linked application countries
  const detectedCountries = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of [...student.targetCountries, ...studentAppCountries]) {
      const clean = c.trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        list.push(clean);
      }
    }
    return list;
  }, [student.targetCountries, studentAppCountries]);

  const initialCountry =
    detectedCountries[0] ||
    countries.find((c) => c.active)?.name ||
    state.organization.targetDestinations[0] ||
    'United Kingdom';

  const [selectedCountry, setSelectedCountry] = useState<string>(initialCountry);
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Quick inline template creation when a country has no templates yet
  const [creatingTemplate, setCreatingTemplate] = useState(false);
  const [quickTplName, setQuickTplName] = useState('');
  const [quickDocName, setQuickDocName] = useState('');
  const [quickDocCategory, setQuickDocCategory] = useState('Academic');
  const [quickDocRequired, setQuickDocRequired] =
    useState<DocumentRequiredStatus>('Required');
  const [quickItems, setQuickItems] = useState<DocumentTemplateItem[]>([]);

  const matchingTemplates = useMemo(
    () =>
      state.templates.filter(
        (t) => t.country.toLowerCase() === selectedCountry.toLowerCase()
      ),
    [state.templates, selectedCountry]
  );

  // Auto-select templates matching country & study level when country changes
  useEffect(() => {
    if (matchingTemplates.length === 0) {
      setSelectedTemplateIds([]);
      return;
    }
    const studyMatches = matchingTemplates.filter(
      (t) => t.studyLevel.toLowerCase() === student.targetStudyLevel.toLowerCase()
    );
    const defaults = studyMatches.length > 0 ? studyMatches : matchingTemplates;
    setSelectedTemplateIds(defaults.map((t) => t.id));
  }, [selectedCountry, matchingTemplates, student.targetStudyLevel]);

  const toggleTemplateId = (id: string) => {
    setSelectedTemplateIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // Merge selected template items (deduplicated case-insensitively; Required overrides Optional)
  const checklistItems = useMemo(() => {
    const map = new Map<
      string,
      {
        documentType: string;
        category: string;
        requiredStatus: DocumentRequiredStatus;
        description?: string;
        sourceTemplateNames: string[];
      }
    >();

    const selectedTemplates = matchingTemplates.filter((t) =>
      selectedTemplateIds.includes(t.id)
    );

    for (const tpl of selectedTemplates) {
      for (const item of tpl.items) {
        const key = item.documentType.trim().toLowerCase();
        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            documentType: item.documentType,
            category: item.category,
            requiredStatus: item.requiredStatus,
            description: item.description,
            sourceTemplateNames: [tpl.name],
          });
        } else {
          if (item.requiredStatus === 'Required') {
            existing.requiredStatus = 'Required';
          }
          if (!existing.sourceTemplateNames.includes(tpl.name)) {
            existing.sourceTemplateNames.push(tpl.name);
          }
        }
      }
    }

    return Array.from(map.values()).map((entry) => {
      const matchedDoc = studentDocs.find(
        (d) =>
          d.documentType.trim().toLowerCase() ===
          entry.documentType.trim().toLowerCase()
      );
      const expired = matchedDoc ? isDocumentExpired(matchedDoc) : false;
      return {
        ...entry,
        matchedDoc,
        expired,
      };
    });
  }, [matchingTemplates, selectedTemplateIds, studentDocs]);

  // Progress counts computed against live vault documents
  const progress = useMemo(() => {
    const reqItems = checklistItems.filter((i) => i.requiredStatus === 'Required');
    const optItems = checklistItems.filter((i) => i.requiredStatus === 'Optional');

    let requiredSubmitted = 0;
    let requiredMissing = 0;
    let pendingReview = 0;
    let needsReplacement = 0;
    let optionalUploaded = 0;
    let notSyncedYetCount = 0;

    for (const item of checklistItems) {
      if (!item.matchedDoc) {
        notSyncedYetCount += 1;
      }
      const st = item.matchedDoc?.status;
      if (item.matchedDoc && item.expired) {
        needsReplacement += 1;
      } else if (st === 'Rejected') {
        needsReplacement += 1;
      } else if (st === 'Received') {
        pendingReview += 1;
      }
    }

    for (const item of reqItems) {
      const doc = item.matchedDoc;
      if (doc && !item.expired && (doc.status === 'Approved' || doc.status === 'Received')) {
        requiredSubmitted += 1;
      } else {
        requiredMissing += 1;
      }
    }

    for (const item of optItems) {
      const doc = item.matchedDoc;
      if (doc && !item.expired && (doc.status === 'Approved' || doc.status === 'Received')) {
        optionalUploaded += 1;
      }
    }

    const pct =
      reqItems.length > 0
        ? Math.round((requiredSubmitted / reqItems.length) * 100)
        : 0;

    return {
      totalRequired: reqItems.length,
      totalOptional: optItems.length,
      requiredSubmitted,
      requiredMissing,
      pendingReview,
      needsReplacement,
      optionalUploaded,
      notSyncedYetCount,
      pct,
    };
  }, [checklistItems]);

  const handleSyncMissingToVault = () => {
    let addedCount = 0;
    for (const item of checklistItems) {
      if (item.matchedDoc) continue; // Preserve all existing documents & avoid duplicates
      addOrUploadDocument({
        studentId: student.id,
        documentType: item.documentType,
        category: item.category,
        requiredStatus: item.requiredStatus,
        isConfidentialFinancial: item.category === 'Financial',
      });
      addedCount += 1;
    }

    if (addedCount > 0) {
      setSyncMessage(
        `Added ${addedCount} checklist item${addedCount === 1 ? '' : 's'} to ${student.fullName}'s Document Vault.`
      );
    } else {
      setSyncMessage('All selected checklist documents are already tracked in the vault.');
    }
    setTimeout(() => setSyncMessage(null), 4000);
  };

  const handleQuickCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTplName.trim() || quickItems.length === 0) return;
    const saved = saveTemplate({
      name: quickTplName.trim(),
      country: selectedCountry,
      studyLevel: student.targetStudyLevel || 'Postgraduate',
      applicationType: 'Direct University Application',
      university: 'Any',
      items: quickItems,
    });
    setSelectedTemplateIds([saved.id]);
    setCreatingTemplate(false);
    setQuickTplName('');
    setQuickItems([]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Country-Based Document Checklist &amp; Upload
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Auto-matched for {student.fullName} ({student.id}). Existing uploaded documents and history remain preserved if destination country changes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-800 rounded"
            aria-label="Close checklist modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Country Detection & Switcher */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-800">
                  Destination Country Context
                </div>
                {detectedCountries.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 mr-1">
                      Detected from profile:
                    </span>
                    {detectedCountries.map((country) => {
                      const active =
                        selectedCountry.toLowerCase() === country.toLowerCase();
                      return (
                        <button
                          key={country}
                          type="button"
                          onClick={() => setSelectedCountry(country)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                            active
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {country}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-amber-800">
                    No target destination saved on student profile yet — select any destination country below to load its checklist.
                  </p>
                )}
              </div>

              <div className="w-full md:w-64 shrink-0">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Switch or Add Country
                </label>
                <CountrySelector
                  mode="single"
                  value={selectedCountry}
                  onChange={(c) => setSelectedCountry(c)}
                  allowAdd
                />
              </div>
            </div>
          </div>

          {/* Matching Templates Selection */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Saved Document Templates for {selectedCountry} ({matchingTemplates.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  onOpenUploadModal({
                    prefill: undefined,
                  })
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Add Custom / Ad-hoc Document</span>
              </button>
            </div>

            {matchingTemplates.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-lg p-5 text-center space-y-3">
                <p className="text-xs text-slate-600">
                  No document requirement template has been created yet for{' '}
                  <span className="font-semibold text-slate-900">{selectedCountry}</span>.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {permissions.canManageTemplates && !creatingTemplate && (
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingTemplate(true);
                        setQuickTplName(
                          `${selectedCountry} ${student.targetStudyLevel || 'Standard'} Pack`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Template for {selectedCountry}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenUploadModal({})}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Single Custom Document</span>
                  </button>
                </div>

                {creatingTemplate && permissions.canManageTemplates && (
                  <form
                    onSubmit={handleQuickCreateTemplate}
                    className="mt-4 pt-4 border-t border-slate-200 text-left space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Template Name
                        </label>
                        <input
                          type="text"
                          required
                          value={quickTplName}
                          onChange={(e) => setQuickTplName(e.target.value)}
                          className="w-full px-3 py-1.5 border border-slate-200 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Add Checklist Document
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={quickDocName}
                            onChange={(e) => setQuickDocName(e.target.value)}
                            placeholder="e.g. Valid Passport Bio Page"
                            className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-md"
                          />
                          <select
                            value={quickDocCategory}
                            onChange={(e) => setQuickDocCategory(e.target.value)}
                            className="px-2 py-1.5 bg-white border border-slate-200 rounded-md"
                          >
                            {state.organization.documentCategories.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <select
                            value={quickDocRequired}
                            onChange={(e) =>
                              setQuickDocRequired(
                                e.target.value as DocumentRequiredStatus
                              )
                            }
                            className="px-2 py-1.5 bg-white border border-slate-200 rounded-md"
                          >
                            <option value="Required">Required</option>
                            <option value="Optional">Optional</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              if (!quickDocName.trim()) return;
                              setQuickItems((prev) => [
                                ...prev,
                                {
                                  id: `qti-${Date.now()}-${prev.length}`,
                                  documentType: quickDocName.trim(),
                                  category: quickDocCategory,
                                  requiredStatus: quickDocRequired,
                                },
                              ]);
                              setQuickDocName('');
                            }}
                            className="px-2.5 py-1.5 bg-slate-100 text-slate-800 rounded-md hover:bg-slate-200"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    </div>

                    {quickItems.length > 0 && (
                      <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md text-xs">
                        {quickItems.map((qi) => (
                          <li
                            key={qi.id}
                            className="px-3 py-1.5 flex items-center justify-between"
                          >
                            <span>
                              <strong>{qi.documentType}</strong> · {qi.category} ·{' '}
                              {qi.requiredStatus}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setQuickItems((prev) =>
                                  prev.filter((x) => x.id !== qi.id)
                                )
                              }
                              className="text-red-700 hover:underline"
                            >
                              Remove
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setCreatingTemplate(false)}
                        className="px-3 py-1.5 text-xs text-slate-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={quickItems.length === 0}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-40"
                      >
                        Save Template
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {matchingTemplates.map((tpl) => {
                  const checked = selectedTemplateIds.includes(tpl.id);
                  return (
                    <label
                      key={tpl.id}
                      className={`p-3 border rounded-lg cursor-pointer flex items-start gap-2.5 text-xs transition-colors ${
                        checked
                          ? 'bg-blue-50/70 border-blue-300'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTemplateId(tpl.id)}
                        className="mt-0.5 rounded border-slate-300 text-blue-700"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{tpl.name}</div>
                        <div className="text-slate-500 mt-0.5">
                          {tpl.studyLevel} · {tpl.university} · {tpl.items.length} document
                          {tpl.items.length === 1 ? '' : 's'}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Checklist Progress Summary & Items Table */}
          {checklistItems.length > 0 && (
            <div className="space-y-4">
              {/* Progress Indicator Strip */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-semibold text-slate-900">
                    Checklist Readiness ({selectedCountry})
                  </div>
                  <div className="font-mono font-semibold text-blue-700">
                    {progress.requiredSubmitted}/{progress.totalRequired} Required Submitted ({progress.pct}%)
                  </div>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      progress.pct === 100 ? 'bg-emerald-600' : 'bg-blue-700'
                    }`}
                    style={{ width: `${progress.pct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                  <span>
                    Required Missing:{' '}
                    <strong className={progress.requiredMissing > 0 ? 'text-amber-700' : 'text-slate-900'}>
                      {progress.requiredMissing}
                    </strong>
                  </span>
                  <span>
                    Optional Uploaded:{' '}
                    <strong className="text-slate-900">
                      {progress.optionalUploaded}/{progress.totalOptional}
                    </strong>
                  </span>
                  <span>
                    Pending Review:{' '}
                    <strong className="text-blue-700">{progress.pendingReview}</strong>
                  </span>
                  {progress.needsReplacement > 0 && (
                    <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Rejected / Expired: {progress.needsReplacement}
                    </span>
                  )}
                </div>
              </div>

              {syncMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{syncMessage}</span>
                </div>
              )}

              {/* Checklist Rows */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Document Type</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Requirement</th>
                      <th className="py-2.5 px-3">Vault Status</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {checklistItems.map((item) => {
                      const doc = item.matchedDoc;
                      return (
                        <tr key={item.documentType} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">
                              {item.documentType}
                            </div>
                            {item.description && (
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {item.description}
                              </div>
                            )}
                            {doc?.fileName && (
                              <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                                Stored: {doc.fileName} (v{Math.max(1, doc.versionHistory.length)})
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-600">{item.category}</td>
                          <td className="py-3 px-3">
                            <span
                              className={`font-medium ${
                                item.requiredStatus === 'Required'
                                  ? 'text-slate-900'
                                  : 'text-slate-500'
                              }`}
                            >
                              {item.requiredStatus}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            {doc ? (
                              <StatusText
                                label={
                                  item.expired
                                    ? 'Expired'
                                    : doc.status === 'Received'
                                      ? 'Pending Review'
                                      : doc.status
                                }
                                tone={getDocumentStatusTone(doc.status, item.expired)}
                                showIcon
                              />
                            ) : (
                              <span className="text-slate-400">Not in Vault Yet</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenUploadModal({
                                  existingDoc: doc,
                                  prefill: doc
                                    ? undefined
                                    : {
                                        documentType: item.documentType,
                                        category: item.category,
                                        requiredStatus: item.requiredStatus,
                                      },
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
                            >
                              <Upload className="w-3 h-3" />
                              <span>
                                {doc?.fileName
                                  ? item.expired || doc.status === 'Rejected'
                                    ? 'Replace File'
                                    : 'New Version'
                                  : 'Upload'}
                              </span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            {progress.notSyncedYetCount > 0
              ? `${progress.notSyncedYetCount} template item(s) not yet tracked in student vault.`
              : 'All checklist items are synced with this student’s central vault.'}
          </div>
          <div className="flex items-center gap-2.5">
            {checklistItems.length > 0 && progress.notSyncedYetCount > 0 && (
              <button
                type="button"
                onClick={handleSyncMissingToVault}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                <FolderCheck className="w-3.5 h-3.5" />
                <span>
                  Add {progress.notSyncedYetCount} Missing Slot
                  {progress.notSyncedYetCount === 1 ? '' : 's'} to Vault
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
