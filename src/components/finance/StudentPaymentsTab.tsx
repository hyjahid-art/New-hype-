import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FileText,
  Lock,
  Plus,
  ReceiptText,
  Wallet,
} from 'lucide-react';
import { Student } from '../../types/crm';
import {
  CollectionMode,
  Invoice,
  PaymentRecipient,
  PaymentTemplateCategory,
  Receipt,
  StudentPaymentItem,
  SupportedCurrency,
} from '../../types/finance';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useFinance } from '../../context/FinanceContext';
import {
  computeInvoiceFinancials,
  computePaymentItemMetrics,
  formatMoney,
  getPaymentStatusTone,
  SUPPORTED_CURRENCIES,
} from '../../utils/financeRules';
import { formatShortDate, getTodayISO } from '../../utils/crmRules';
import { StatusText } from '../StatusText';
import { CreatePaymentPlanModal } from './CreatePaymentPlanModal';
import { RecordPaymentModal } from './RecordPaymentModal';
import { FinancialDocumentModal } from './FinancialDocumentModal';
import { CreateInvoiceModal } from './CreateInvoiceModal';

interface StudentPaymentsTabProps {
  student: Student;
}

export function StudentPaymentsTab({ student }: StudentPaymentsTabProps) {
  const { state, permissions } = useWorkspace();
  const {
    finance,
    loading,
    addCustomPaymentItem,
    setPaymentItemCancelled,
    generateInvoice,
  } = useFinance();

  const [showPlanModal, setShowPlanModal] = useState(false);
  const [showCustomItemForm, setShowCustomItemForm] = useState(false);
  const [showCreateInvoiceModal, setShowCreateInvoiceModal] = useState(false);
  const [activePaymentModal, setActivePaymentModal] = useState<{
    item: StudentPaymentItem;
    initialMode: 'collect' | 'adjust';
  } | null>(null);
  const [previewDoc, setPreviewDoc] = useState<
    | {
        kind: 'invoice';
        invoice: Invoice;
        paidAmount: number;
        outstandingAmount: number;
        statusLabel: string;
      }
    | { kind: 'receipt'; receipt: Receipt }
    | null
  >(null);

  // Custom item inline form
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] =
    useState<PaymentTemplateCategory>('Agency Service Charge');
  const [customAmount, setCustomAmount] = useState('');
  const [customCurrency, setCustomCurrency] = useState<SupportedCurrency>(
    finance?.agencySettings.defaultCurrency || 'BDT'
  );
  const [customRecipient, setCustomRecipient] =
    useState<PaymentRecipient>('Consultancy / Agency');
  const [customCollectionMode, setCustomCollectionMode] =
    useState<CollectionMode>('Collected by Agency');
  const [customDueDate, setCustomDueDate] = useState(getTodayISO());
  const [customStage, setCustomStage] = useState('Application Stage');
  const [submittingCustom, setSubmittingCustom] = useState(false);

  const studentApps = useMemo(
    () => state.applications.filter((a) => a.studentId === student.id),
    [state.applications, student.id]
  );

  const studentPlans = useMemo(
    () => (finance?.plans || []).filter((p) => p.studentId === student.id),
    [finance?.plans, student.id]
  );

  const studentItems = useMemo(
    () => (finance?.items || []).filter((i) => i.studentId === student.id),
    [finance?.items, student.id]
  );

  const studentTransactions = useMemo(
    () => (finance?.transactions || []).filter((t) => t.studentId === student.id),
    [finance?.transactions, student.id]
  );

  const studentAdjustments = useMemo(
    () => (finance?.adjustments || []).filter((a) => a.studentId === student.id),
    [finance?.adjustments, student.id]
  );

  const studentInvoices = useMemo(
    () => (finance?.invoices || []).filter((inv) => inv.studentId === student.id),
    [finance?.invoices, student.id]
  );

  const studentReceipts = useMemo(
    () => (finance?.receipts || []).filter((r) => r.studentId === student.id),
    [finance?.receipts, student.id]
  );

  const currencySummaries = useMemo(() => {
    const map = new Map<
      SupportedCurrency,
      {
        expected: number;
        paid: number;
        outstanding: number;
        overdue: number;
      }
    >();
    for (const item of studentItems) {
      if (item.cancelled) continue;
      const m = computePaymentItemMetrics(item, studentTransactions, studentAdjustments);
      const bucket = map.get(item.currency) || {
        expected: 0,
        paid: 0,
        outstanding: 0,
        overdue: 0,
      };
      bucket.expected += m.netExpected;
      bucket.paid += m.netCollected;
      bucket.outstanding += m.outstandingBalance;
      if (m.isOverdue) bucket.overdue += m.outstandingBalance;
      map.set(item.currency, bucket);
    }
    return Array.from(map.entries());
  }, [studentItems, studentTransactions, studentAdjustments]);

  if (!permissions.canViewFinancials) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 flex items-start gap-3 text-sm text-slate-600">
        <Lock className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Financial Module Restricted
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Your active role ({state.roles.find((r) => r.key === state.users.find((u) => u.id === state.currentUserId)?.role)?.name}) does not have permission to view student payment plans, invoices, or receipts.
          </p>
        </div>
      </div>
    );
  }

  if (loading && !finance) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
        Loading student financial schedule...
      </div>
    );
  }

  const handleAddCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(customAmount);
    if (!customName.trim() || !Number.isFinite(amt) || amt <= 0) return;
    setSubmittingCustom(true);
    try {
      await addCustomPaymentItem({
        planId: studentPlans[0]?.id,
        studentId: student.id,
        studentName: student.fullName,
        destinationCountry: student.targetCountries[0] || 'United Kingdom',
        category: customCategory,
        itemName: customName.trim(),
        description: 'Added directly from Student Profile',
        expectedAmount: amt,
        currency: customCurrency,
        paymentType: 'Variable',
        paymentRecipient: customRecipient,
        collectionMode: customCollectionMode,
        paymentStage: customStage,
        dueDate: customDueDate,
      });
      setCustomName('');
      setCustomAmount('');
      setShowCustomItemForm(false);
    } finally {
      setSubmittingCustom(false);
    }
  };

  const openInvoicePreview = async (item: StudentPaymentItem) => {
    if (!finance) return;
    const m = computePaymentItemMetrics(item, studentTransactions, studentAdjustments);
    let existing = studentInvoices.find(
      (inv) => inv.paymentItemId === item.id && !inv.voided
    );
    if (!existing) {
      const created = await generateInvoice({
        studentId: student.id,
        studentName: student.fullName,
        destinationCountry: item.destinationCountry,
        planId: item.planId,
        paymentItemId: item.id,
        paymentDescription: item.itemName,
        totalAmount: m.netExpected,
        currency: item.currency,
        dueDate: item.dueDate,
      });
      existing = {
        id: created.invoiceId,
        agencyId: finance.agencySettings.agencyId,
        invoiceNumber: created.invoiceNumber,
        studentId: student.id,
        studentName: student.fullName,
        destinationCountry: item.destinationCountry,
        planId: item.planId,
        paymentItemId: item.id,
        paymentDescription: item.itemName,
        totalAmount: m.netExpected,
        currency: item.currency,
        issueDate: getTodayISO(),
        dueDate: item.dueDate,
        paymentInstructions: finance.agencySettings.paymentInstructions,
        voided: false,
        createdById: '',
        createdByName: '',
        createdAt: new Date().toISOString(),
      };
    }
    const fin = computeInvoiceFinancials(
      existing,
      finance.items,
      studentTransactions,
      studentAdjustments
    );
    setPreviewDoc({
      kind: 'invoice',
      invoice: existing,
      paidAmount: fin.paidAmount,
      outstandingAmount: fin.outstandingAmount,
      statusLabel: fin.statusLabel,
    });
  };

  const overdueCount = studentItems.filter(
    (i) => computePaymentItemMetrics(i, studentTransactions, studentAdjustments).isOverdue
  ).length;

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Student Financial &amp; Payment Schedule
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track consultancy service charges, document fees, external third-party payments, invoices, and official receipts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowCreateInvoiceModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Create Invoice</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCustomItemForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Custom Fee</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPlanModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Create Payment Plan</span>
          </button>
        </div>
      </div>

      {/* Overdue Warning */}
      {overdueCount > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3 text-xs text-red-800">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          <span>
            <span className="font-semibold">{overdueCount} overdue payment item{overdueCount > 1 ? 's' : ''}</span> require immediate collection or counsellor follow-up.
          </span>
        </div>
      )}

      {/* Multi-Currency Summary Cards (Never mixes currencies unlabelled) */}
      {currencySummaries.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {currencySummaries.map(([cur, stats]) => {
            const pct =
              stats.expected > 0
                ? Math.min(100, Math.round((stats.paid / stats.expected) * 100))
                : 0;
            return (
              <div
                key={cur}
                className="bg-white border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Currency Summary ({cur})
                  </span>
                  <span className="font-mono text-xs font-semibold text-blue-700">
                    {pct}% Settled
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-slate-500">Expected</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">
                      {formatMoney(stats.expected, cur)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Paid</div>
                    <div className="font-mono font-semibold text-emerald-700 mt-0.5">
                      {formatMoney(stats.paid, cur)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Remaining</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">
                      {formatMoney(stats.outstanding, cur)}
                    </div>
                  </div>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-700 rounded-full transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Inline Add Custom Item */}
      {showCustomItemForm && (
        <form
          onSubmit={handleAddCustomSubmit}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Add Custom Payment Requirement
            </h3>
            <button
              type="button"
              onClick={() => setShowCustomItemForm(false)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block text-slate-600 mb-1">Fee Title</label>
              <input
                type="text"
                required
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. Courier / DHL Transcript Dispatch"
                className="w-full px-3 py-2 border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Category</label>
              <select
                value={customCategory}
                onChange={(e) =>
                  setCustomCategory(e.target.value as PaymentTemplateCategory)
                }
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md"
              >
                <option value="Document Payment">Document Payment</option>
                <option value="Agency Service Charge">Agency Service Charge</option>
                <option value="External Payment">External Payment</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Due Date</label>
              <input
                type="date"
                required
                value={customDueDate}
                onChange={(e) => setCustomDueDate(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Amount</label>
              <input
                type="number"
                required
                step="0.01"
                min="0.01"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Currency</label>
              <select
                value={customCurrency}
                onChange={(e) => setCustomCurrency(e.target.value as SupportedCurrency)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Recipient</label>
              <select
                value={customRecipient}
                onChange={(e) => setCustomRecipient(e.target.value as PaymentRecipient)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md"
              >
                <option value="Consultancy / Agency">Consultancy / Agency</option>
                <option value="University">University</option>
                <option value="Embassy / Government">Embassy / Government</option>
                <option value="Insurance Provider">Insurance Provider</option>
                <option value="Accommodation Provider">Accommodation Provider</option>
                <option value="Other Third Party">Other Third Party</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Collection Mode</label>
              <select
                value={customCollectionMode}
                onChange={(e) => setCustomCollectionMode(e.target.value as CollectionMode)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md"
              >
                <option value="Collected by Agency">Collected by Agency</option>
                <option value="Paid Directly by Student to Provider">
                  Paid Directly to Provider
                </option>
              </select>
            </div>
          </div>
          <div className="flex items-center justify-between pt-2">
            <input
              type="text"
              value={customStage}
              onChange={(e) => setCustomStage(e.target.value)}
              placeholder="Stage (e.g. Visa Prep)"
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-md"
            />
            <button
              type="submit"
              disabled={submittingCustom}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submittingCustom ? 'Adding...' : 'Add Fee Item'}
            </button>
          </div>
        </form>
      )}

      {/* Itemized Payment Schedule */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Payment Plan Line Items ({studentItems.length})
            </h3>
            {studentPlans.length > 0 && (
              <p className="text-xs text-slate-500 mt-0.5">
                Active Plan: {studentPlans.map((p) => p.planTitle).join(' · ')}
              </p>
            )}
          </div>
        </div>

        {studentItems.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-500">
              No payment plans or fee items scheduled for {student.fullName} yet.
            </p>
            <button
              type="button"
              onClick={() => setShowPlanModal(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              Generate Country Payment Plan
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2.5 px-4">Fee Item</th>
                  <th className="py-2.5 px-4">Recipient &amp; Mode</th>
                  <th className="py-2.5 px-4">Due Date</th>
                  <th className="py-2.5 px-4 text-right">Expected</th>
                  <th className="py-2.5 px-4 text-right">Paid</th>
                  <th className="py-2.5 px-4 text-right">Balance</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {studentItems.map((item) => {
                  const m = computePaymentItemMetrics(
                    item,
                    studentTransactions,
                    studentAdjustments
                  );
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 text-sm">
                          {item.itemName}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {item.category} · {item.paymentStage}
                          {item.sourceTemplateName ? ` · Snapshot: ${item.sourceTemplateName}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{item.paymentRecipient}</div>
                        <div className="text-[11px] text-slate-400">
                          {item.collectionMode === 'Paid Directly by Student to Provider'
                            ? 'Direct to Provider'
                            : 'Collected by Agency'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {formatShortDate(item.dueDate)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-900 whitespace-nowrap">
                        {formatMoney(m.netExpected, item.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-700 font-medium whitespace-nowrap">
                        {formatMoney(m.netCollected, item.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {formatMoney(m.outstandingBalance, item.currency)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          label={m.status}
                          tone={getPaymentStatusTone(m.status)}
                          showIcon
                        />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2.5">
                        {!item.cancelled && m.outstandingBalance > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setActivePaymentModal({ item, initialMode: 'collect' })
                            }
                            className="font-medium text-blue-700 hover:underline"
                          >
                            Record Payment
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setActivePaymentModal({ item, initialMode: 'adjust' })
                          }
                          className="font-medium text-slate-600 hover:underline"
                        >
                          Adjust
                        </button>
                        {item.collectionMode === 'Collected by Agency' && (
                          <button
                            type="button"
                            onClick={() => openInvoicePreview(item)}
                            className="font-medium text-slate-700 hover:underline"
                          >
                            Invoice
                          </button>
                        )}
                        {m.netCollected === 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPaymentItemCancelled(item.id, !item.cancelled)
                            }
                            className="font-medium text-slate-500 hover:text-red-700"
                          >
                            {item.cancelled ? 'Restore' : 'Cancel'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Transactions & Receipts + Invoices Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Confirmed Transactions &amp; Receipts ({studentReceipts.length})
            </h3>
            <ReceiptText className="w-4 h-4 text-slate-400" />
          </div>
          {studentReceipts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No confirmed payment receipts issued yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {studentReceipts.map((rec) => (
                <div
                  key={rec.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        {rec.receiptNumber}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-medium text-slate-800">
                        {rec.paymentDescription}
                      </span>
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {formatShortDate(rec.paymentDate)} · {rec.paymentMethod} (Ref:{' '}
                      {rec.transactionReference}) · {rec.collectionMode}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono font-semibold text-emerald-700">
                      {formatMoney(rec.amountReceived, rec.currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewDoc({ kind: 'receipt', receipt: rec })}
                      className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 rounded hover:bg-blue-100"
                    >
                      View / PDF
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Issued Invoices ({studentInvoices.length})
            </h3>
            <FileText className="w-4 h-4 text-slate-400" />
          </div>
          {studentInvoices.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No invoices issued yet. Click "Invoice" on any agency-collected fee item.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {studentInvoices.map((inv) => {
                const linkedItem = studentItems.find((i) => i.id === inv.paymentItemId);
                const m = linkedItem
                  ? computePaymentItemMetrics(
                      linkedItem,
                      studentTransactions,
                      studentAdjustments
                    )
                  : null;
                return (
                  <div
                    key={inv.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-mono font-semibold text-slate-900">
                        {inv.invoiceNumber}
                      </div>
                      <div className="text-slate-600 mt-0.5">{inv.paymentDescription}</div>
                      <div className="text-slate-400 mt-0.5 font-mono">
                        Due {formatShortDate(inv.dueDate)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono font-semibold text-slate-900">
                        {formatMoney(inv.totalAmount, inv.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const fin = computeInvoiceFinancials(
                            inv,
                            finance?.items || [],
                            studentTransactions,
                            studentAdjustments
                          );
                          setPreviewDoc({
                            kind: 'invoice',
                            invoice: inv,
                            paidAmount: fin.paidAmount,
                            outstandingAmount: fin.outstandingAmount,
                            statusLabel: fin.statusLabel,
                          });
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 rounded hover:bg-blue-100"
                      >
                        View / PDF
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      {showPlanModal && (
        <CreatePaymentPlanModal
          student={student}
          applications={studentApps}
          onClose={() => setShowPlanModal(false)}
        />
      )}

      {activePaymentModal && (
        <RecordPaymentModal
          item={activePaymentModal.item}
          studentName={student.fullName}
          initialMode={activePaymentModal.initialMode}
          onClose={() => setActivePaymentModal(null)}
          onReceiptCreated={(receiptId) => {
            const created = finance?.receipts.find((r) => r.id === receiptId);
            if (created) {
              setPreviewDoc({ kind: 'receipt', receipt: created });
            }
          }}
        />
      )}

      {previewDoc && finance && (
        <FinancialDocumentModal
          document={previewDoc}
          settings={finance.agencySettings}
          onClose={() => setPreviewDoc(null)}
        />
      )}

      {showCreateInvoiceModal && (
        <CreateInvoiceModal
          preselectedStudentId={student.id}
          onClose={() => setShowCreateInvoiceModal(false)}
          onCreated={(invoice, fin) => {
            setPreviewDoc({
              kind: 'invoice',
              invoice,
              paidAmount: fin.paidAmount,
              outstandingAmount: fin.outstandingAmount,
              statusLabel: fin.statusLabel,
            });
          }}
        />
      )}
    </div>
  );
}
