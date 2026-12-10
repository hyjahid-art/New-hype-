import React, { useMemo, useState } from 'react';
import { Check, FilePlus2, Plus, Trash2, X } from 'lucide-react';
import { Student, Application } from '../../types/crm';
import {
  CollectionMode,
  PaymentAmountType,
  PaymentRecipient,
  PaymentTemplateCategory,
  SupportedCurrency,
} from '../../types/finance';
import { useFinance } from '../../context/FinanceContext';
import {
  computeDueDateFromRule,
  formatMoney,
  SUPPORTED_CURRENCIES,
} from '../../utils/financeRules';
import { getTodayISO } from '../../utils/crmRules';

interface CreatePaymentPlanModalProps {
  student: Student;
  applications: Application[];
  onClose: () => void;
  onCreated?: (planId: string) => void;
}

interface DraftPlanItem {
  draftId: string;
  sourceTemplateId?: string;
  sourceTemplateName?: string;
  category: PaymentTemplateCategory;
  itemName: string;
  description: string;
  expectedAmount: number;
  currency: SupportedCurrency;
  paymentType: PaymentAmountType;
  paymentRecipient: PaymentRecipient;
  collectionMode: CollectionMode;
  paymentStage: string;
  dueDate: string;
}

const CATEGORIES: PaymentTemplateCategory[] = [
  'Document Payment',
  'Agency Service Charge',
  'External Payment',
];

const RECIPIENTS: PaymentRecipient[] = [
  'Consultancy / Agency',
  'University',
  'Embassy / Government',
  'Insurance Provider',
  'Accommodation Provider',
  'Other Third Party',
];

export function CreatePaymentPlanModal({
  student,
  applications,
  onClose,
  onCreated,
}: CreatePaymentPlanModalProps) {
  const { finance, createStudentPaymentPlan } = useFinance();

  const defaultCountry =
    student.targetCountries[0] || applications[0]?.country || 'United Kingdom';

  const [destinationCountry, setDestinationCountry] = useState(defaultCountry);
  const [applicationId, setApplicationId] = useState<string>(applications[0]?.id || '');
  const [planTitle, setPlanTitle] = useState(`${defaultCountry} Fee & Payment Plan`);
  const [showAllCountries, setShowAllCountries] = useState(false);
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [draftItems, setDraftItems] = useState<DraftPlanItem[]>([]);
  const [notes, setNotes] = useState('');
  const [autoGenerateInvoices, setAutoGenerateInvoices] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeTemplates = useMemo(() => {
    const all = (finance?.templates || []).filter((t) => t.active);
    if (showAllCountries) return all;
    const countryMatches = all.filter(
      (t) => t.destinationCountry.toLowerCase() === destinationCountry.toLowerCase()
    );
    return countryMatches.length > 0 ? countryMatches : all;
  }, [finance?.templates, destinationCountry, showAllCountries]);

  const toggleTemplate = (templateId: string) => {
    const tpl = (finance?.templates || []).find((t) => t.id === templateId);
    if (!tpl) return;

    if (selectedTemplateIds.includes(templateId)) {
      setSelectedTemplateIds((prev) => prev.filter((id) => id !== templateId));
      setDraftItems((prev) => prev.filter((item) => item.sourceTemplateId !== templateId));
    } else {
      const today = getTodayISO();
      const added: DraftPlanItem[] = tpl.items.map((ti, idx) => ({
        draftId: `draft-${templateId}-${idx}-${Date.now()}`,
        sourceTemplateId: tpl.id,
        sourceTemplateName: tpl.name,
        category: tpl.category,
        itemName: ti.itemName,
        description: ti.description,
        expectedAmount: ti.amount,
        currency: ti.currency,
        paymentType: ti.paymentType,
        paymentRecipient: ti.paymentRecipient,
        collectionMode: ti.collectionMode,
        paymentStage: ti.suggestedStage,
        dueDate: computeDueDateFromRule(ti.dueDateRule, today),
      }));
      setSelectedTemplateIds((prev) => [...prev, templateId]);
      setDraftItems((prev) => [...prev, ...added]);
    }
  };

  const addCustomRow = () => {
    setDraftItems((prev) => [
      ...prev,
      {
        draftId: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        category: 'Agency Service Charge',
        itemName: '',
        description: '',
        expectedAmount: 0,
        currency: finance?.agencySettings.defaultCurrency || 'BDT',
        paymentType: 'Variable',
        paymentRecipient: 'Consultancy / Agency',
        collectionMode: 'Collected by Agency',
        paymentStage: 'Application Stage',
        dueDate: computeDueDateFromRule('+14 days', getTodayISO()),
      },
    ]);
  };

  const updateItem = (draftId: string, patch: Partial<DraftPlanItem>) => {
    setDraftItems((prev) =>
      prev.map((it) => (it.draftId === draftId ? { ...it, ...patch } : it))
    );
  };

  const removeItem = (draftId: string) => {
    setDraftItems((prev) => prev.filter((it) => it.draftId !== draftId));
  };

  // Currency-grouped totals preview (never mixes currencies!)
  const totalsByCurrency = useMemo(() => {
    const map = new Map<SupportedCurrency, number>();
    for (const it of draftItems) {
      map.set(it.currency, (map.get(it.currency) || 0) + (Number(it.expectedAmount) || 0));
    }
    return Array.from(map.entries());
  }, [draftItems]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draftItems.length === 0) {
      setError('Select at least one template or add a custom fee item.');
      return;
    }
    for (const it of draftItems) {
      if (!it.itemName.trim()) {
        setError('Every payment item must have a title.');
        return;
      }
      if (!Number.isFinite(it.expectedAmount) || it.expectedAmount <= 0) {
        setError(`Enter a valid amount greater than zero for "${it.itemName}".`);
        return;
      }
      if (!it.dueDate) {
        setError(`Select a due date for "${it.itemName}".`);
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      const capturedAt = new Date().toISOString();
      const snapshots = selectedTemplateIds
        .map((tid) => (finance?.templates || []).find((t) => t.id === tid))
        .filter((t): t is NonNullable<typeof t> => Boolean(t))
        .map((t) => ({
          templateId: t.id,
          templateName: t.name,
          category: t.category,
          capturedAt,
        }));

      const res = await createStudentPaymentPlan({
        studentId: student.id,
        studentName: student.fullName,
        applicationId: applicationId || undefined,
        destinationCountry,
        planTitle: planTitle.trim() || `${destinationCountry} Payment Plan`,
        appliedTemplateSnapshots: snapshots,
        notes: notes.trim() || undefined,
        autoGenerateInvoices,
        items: draftItems.map((it) => ({
          sourceTemplateId: it.sourceTemplateId,
          sourceTemplateName: it.sourceTemplateName,
          category: it.category,
          itemName: it.itemName.trim(),
          description: it.description.trim(),
          expectedAmount: Number(it.expectedAmount),
          currency: it.currency,
          paymentType: it.paymentType,
          paymentRecipient: it.paymentRecipient,
          collectionMode: it.collectionMode,
          paymentStage: it.paymentStage,
          dueDate: it.dueDate,
        })),
      });

      onCreated?.(res.planId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save payment plan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Create Student Payment Plan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {student.fullName} ({student.id}) · Saves an immutable template snapshot unaffected by future template edits.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Step 1: Plan Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Destination Country
              </label>
              <input
                type="text"
                value={destinationCountry}
                onChange={(e) => setDestinationCountry(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Plan Title
              </label>
              <input
                type="text"
                value={planTitle}
                onChange={(e) => setPlanTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Linked University Application (Optional)
              </label>
              <select
                value={applicationId}
                onChange={(e) => setApplicationId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                <option value="">General Student Plan</option>
                {applications.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.university} ({app.country})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Step 2: Select Country Payment Templates */}
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  1. Apply Country Payment Templates
                </h3>
                <p className="text-xs text-slate-500">
                  Select one or more templates across Document, Agency Service, or External categories.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAllCountries}
                  onChange={(e) => setShowAllCountries(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Show all countries</span>
              </label>
            </div>

            {activeTemplates.length === 0 ? (
              <p className="text-xs text-slate-500">
                No active templates found. Add a custom fee item below or create templates first.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {activeTemplates.map((tpl) => {
                  const selected = selectedTemplateIds.includes(tpl.id);
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => toggleTemplate(tpl.id)}
                      className={`text-left p-3 rounded-md border transition-colors ${
                        selected
                          ? 'bg-blue-50/70 border-blue-600'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-slate-900">{tpl.name}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {tpl.destinationCountry} · {tpl.category} · {tpl.items.length} item(s)
                          </div>
                        </div>
                        <span
                          className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-blue-700 border-blue-700 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {selected && <Check className="w-3.5 h-3.5" />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Step 3: Review & Customize Snapshot Items */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  2. Customize Student Fee Schedule ({draftItems.length} items)
                </h3>
                <p className="text-xs text-slate-500">
                  Adjust variable/fixed amounts, collection mode, stage, or due dates for this student.
                </p>
              </div>
              <button
                type="button"
                onClick={addCustomRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Custom Item</span>
              </button>
            </div>

            {draftItems.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center text-xs text-slate-500">
                Select a template above or click "Add Custom Item" to populate this payment plan.
              </div>
            ) : (
              <div className="space-y-3">
                {draftItems.map((it) => (
                  <div
                    key={it.draftId}
                    className="border border-slate-200 rounded-md p-3.5 bg-white space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Payment Item Name
                          </label>
                          <input
                            type="text"
                            value={it.itemName}
                            onChange={(e) =>
                              updateItem(it.draftId, { itemName: e.target.value })
                            }
                            placeholder="e.g. UKVI Priority Visa Fee"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Category
                          </label>
                          <select
                            value={it.category}
                            onChange={(e) =>
                              updateItem(it.draftId, {
                                category: e.target.value as PaymentTemplateCategory,
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                          >
                            {CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(it.draftId)}
                        className="p-1.5 text-slate-400 hover:text-red-700 mt-4"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Amount ({it.paymentType})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={it.expectedAmount}
                          onChange={(e) =>
                            updateItem(it.draftId, {
                              expectedAmount: parseFloat(e.target.value) || 0,
                            })
                          }
                          className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Currency</label>
                        <select
                          value={it.currency}
                          onChange={(e) =>
                            updateItem(it.draftId, {
                              currency: e.target.value as SupportedCurrency,
                            })
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                        >
                          {SUPPORTED_CURRENCIES.map((cur) => (
                            <option key={cur} value={cur}>
                              {cur}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Recipient</label>
                        <select
                          value={it.paymentRecipient}
                          onChange={(e) =>
                            updateItem(it.draftId, {
                              paymentRecipient: e.target.value as PaymentRecipient,
                            })
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                        >
                          {RECIPIENTS.map((rec) => (
                            <option key={rec} value={rec}>
                              {rec}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Collection Mode
                        </label>
                        <select
                          value={it.collectionMode}
                          onChange={(e) =>
                            updateItem(it.draftId, {
                              collectionMode: e.target.value as CollectionMode,
                            })
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                        >
                          <option value="Collected by Agency">Collected by Agency</option>
                          <option value="Paid Directly by Student to Provider">
                            Paid Directly to Provider
                          </option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Due Date</label>
                        <input
                          type="date"
                          value={it.dueDate}
                          onChange={(e) => updateItem(it.draftId, { dueDate: e.target.value })}
                          className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Plan Notes (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Installment agreement or sponsor remarks..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
            </div>
            <div className="flex items-end">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer pb-2">
                <input
                  type="checkbox"
                  checked={autoGenerateInvoices}
                  onChange={(e) => setAutoGenerateInvoices(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Auto-issue invoices for items collected by agency</span>
              </label>
            </div>
          </div>
        </form>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            {totalsByCurrency.length > 0 ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium text-slate-500">Scheduled Totals:</span>
                {totalsByCurrency.map(([cur, sum]) => (
                  <span key={cur} className="font-mono font-semibold text-slate-900">
                    {cur} {formatMoney(sum, cur)}
                  </span>
                ))}
              </div>
            ) : (
              <span>No fee items selected yet</span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || draftItems.length === 0}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving Plan...' : 'Save Payment Plan'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
