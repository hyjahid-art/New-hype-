import React, { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useFinance } from '../../context/FinanceContext';
import { Invoice, InvoiceLineItem, SupportedCurrency } from '../../types/finance';
import {
  computeInvoiceFinancials,
  computePaymentItemMetrics,
  formatMoney,
  roundCurrency,
  SUPPORTED_CURRENCIES,
} from '../../utils/financeRules';
import { getTodayISO } from '../../utils/crmRules';

interface CreateInvoiceModalProps {
  preselectedStudentId?: string;
  onClose: () => void;
  onCreated?: (
    invoice: Invoice,
    financials: {
      paidAmount: number;
      outstandingAmount: number;
      statusLabel: string;
    }
  ) => void;
}

interface CustomRowDraft {
  key: string;
  description: string;
  details: string;
  quantity: string;
  unitPrice: string;
  amount: string;
}

export function CreateInvoiceModal({
  preselectedStudentId,
  onClose,
  onCreated,
}: CreateInvoiceModalProps) {
  const { state, currentUser } = useWorkspace();
  const { finance, generateInvoice } = useFinance();

  const defaultDueDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }, []);

  const [studentId, setStudentId] = useState<string>(
    preselectedStudentId || state.students[0]?.id || ''
  );
  const [currency, setCurrency] = useState<SupportedCurrency>(
    finance?.agencySettings.defaultCurrency || 'BDT'
  );
  const [dueDate, setDueDate] = useState<string>(defaultDueDate);
  const [paymentInstructions, setPaymentInstructions] = useState<string>(
    finance?.agencySettings.paymentInstructions || ''
  );
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [customRows, setCustomRows] = useState<CustomRowDraft[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedStudent = useMemo(
    () => state.students.find((s) => s.id === studentId),
    [state.students, studentId]
  );

  const studentScheduleItems = useMemo(() => {
    if (!finance || !studentId) return [];
    return finance.items
      .filter((it) => it.studentId === studentId && !it.cancelled)
      .map((it) => ({
        item: it,
        metrics: computePaymentItemMetrics(
          it,
          finance.transactions,
          finance.adjustments
        ),
      }));
  }, [finance, studentId]);

  const handleStudentChange = (newStudentId: string) => {
    setStudentId(newStudentId);
    setSelectedItemIds([]);
    const stItems = (finance?.items || []).filter(
      (it) => it.studentId === newStudentId && !it.cancelled
    );
    if (stItems[0]) {
      setCurrency(stItems[0].currency);
    }
  };

  const toggleScheduledItem = (itemId: string, itemCurrency: SupportedCurrency) => {
    setFormError(null);
    setSelectedItemIds((prev) => {
      if (prev.includes(itemId)) {
        return prev.filter((id) => id !== itemId);
      }
      if (prev.length === 0) {
        setCurrency(itemCurrency);
      }
      return [...prev, itemId];
    });
  };

  const addCustomRow = () => {
    setCustomRows((prev) => [
      ...prev,
      {
        key: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        description: '',
        details: '',
        quantity: '1',
        unitPrice: '',
        amount: '',
      },
    ]);
  };

  const updateCustomRow = (
    key: string,
    patch: Partial<CustomRowDraft>
  ) => {
    setCustomRows((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        if ('quantity' in patch || 'unitPrice' in patch) {
          const qty = parseFloat(next.quantity);
          const unit = parseFloat(next.unitPrice);
          if (Number.isFinite(qty) && qty > 0 && Number.isFinite(unit) && unit >= 0) {
            next.amount = String(roundCurrency(qty * unit));
          }
        }
        return next;
      })
    );
  };

  const removeCustomRow = (key: string) => {
    setCustomRows((prev) => prev.filter((r) => r.key !== key));
  };

  const builtLineItems: {
    items: InvoiceLineItem[];
    paymentItemIds: string[];
    totalAmount: number;
  } = useMemo(() => {
    const items: InvoiceLineItem[] = [];
    const paymentItemIds: string[] = [];

    for (const entry of studentScheduleItems) {
      if (selectedItemIds.includes(entry.item.id)) {
        paymentItemIds.push(entry.item.id);
        items.push({
          id: entry.item.id,
          description: entry.item.itemName,
          details: entry.item.description || undefined,
          quantity: 1,
          unitPrice: entry.metrics.netExpected,
          amount: entry.metrics.netExpected,
          paymentItemId: entry.item.id,
        });
      }
    }

    for (const row of customRows) {
      const desc = row.description.trim();
      const amt = roundCurrency(parseFloat(row.amount));
      if (!desc || !Number.isFinite(amt) || amt <= 0) continue;
      const qtyNum = parseFloat(row.quantity);
      const unitNum = parseFloat(row.unitPrice);
      items.push({
        id: row.key,
        description: desc,
        details: row.details.trim() || undefined,
        quantity: Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : undefined,
        unitPrice:
          Number.isFinite(unitNum) && unitNum >= 0 ? roundCurrency(unitNum) : undefined,
        amount: amt,
      });
    }

    const totalAmount = roundCurrency(items.reduce((sum, it) => sum + it.amount, 0));
    return { items, paymentItemIds, totalAmount };
  }, [studentScheduleItems, selectedItemIds, customRows]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finance || !selectedStudent) {
      setFormError('Please select a valid student.');
      return;
    }
    if (builtLineItems.items.length === 0 || builtLineItems.totalAmount <= 0) {
      setFormError(
        'Select at least one scheduled payment item or add a valid custom service line item.'
      );
      return;
    }

    const summaryDescription =
      builtLineItems.items.length === 1
        ? builtLineItems.items[0].description
        : `${builtLineItems.items[0].description} (+${builtLineItems.items.length - 1} more)`;

    const primaryItem =
      builtLineItems.paymentItemIds.length === 1
        ? studentScheduleItems.find((s) => s.item.id === builtLineItems.paymentItemIds[0])
            ?.item
        : undefined;

    setSubmitting(true);
    setFormError(null);
    try {
      const created = await generateInvoice({
        studentId: selectedStudent.id,
        studentName: selectedStudent.fullName,
        destinationCountry:
          primaryItem?.destinationCountry ||
          selectedStudent.targetCountries[0] ||
          'General',
        planId: primaryItem?.planId,
        paymentItemId:
          builtLineItems.paymentItemIds.length === 1
            ? builtLineItems.paymentItemIds[0]
            : undefined,
        paymentItemIds: builtLineItems.paymentItemIds,
        paymentDescription: summaryDescription,
        items: builtLineItems.items,
        totalAmount: builtLineItems.totalAmount,
        currency,
        dueDate: dueDate || getTodayISO(),
        paymentInstructions: paymentInstructions.trim() || undefined,
      });

      const hydratedInvoice: Invoice = {
        id: created.invoiceId,
        agencyId: finance.agencySettings.agencyId,
        invoiceNumber: created.invoiceNumber,
        studentId: selectedStudent.id,
        studentName: selectedStudent.fullName,
        destinationCountry:
          primaryItem?.destinationCountry ||
          selectedStudent.targetCountries[0] ||
          'General',
        planId: primaryItem?.planId,
        paymentItemId:
          builtLineItems.paymentItemIds.length === 1
            ? builtLineItems.paymentItemIds[0]
            : undefined,
        paymentItemIds: builtLineItems.paymentItemIds,
        paymentDescription: summaryDescription,
        items: builtLineItems.items,
        totalAmount: builtLineItems.totalAmount,
        currency,
        issueDate: getTodayISO(),
        dueDate: dueDate || getTodayISO(),
        paymentInstructions:
          paymentInstructions.trim() || finance.agencySettings.paymentInstructions,
        voided: false,
        createdById: currentUser.id,
        createdByName: currentUser.name,
        createdAt: new Date().toISOString(),
      };

      const financials = computeInvoiceFinancials(
        hydratedInvoice,
        finance.items,
        finance.transactions,
        finance.adjustments
      );

      onCreated?.(hydratedInvoice, financials);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to generate invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full shadow-lg overflow-hidden my-8">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Create Student Invoice
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Issue a single or multi-item invoice from scheduled fees or custom service charges.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close create invoice modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
              {formError}
            </div>
          )}

          {/* Student, Currency, Due Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-1">
              <label className="block font-medium text-slate-700 mb-1">Student</label>
              <select
                value={studentId}
                disabled={Boolean(preselectedStudentId)}
                onChange={(e) => handleStudentChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white disabled:bg-slate-50"
              >
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white font-mono"
              >
                {SUPPORTED_CURRENCIES.map((cur) => (
                  <option key={cur} value={cur}>
                    {cur}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono"
              />
            </div>
          </div>

          {/* Select Scheduled Items */}
          {studentScheduleItems.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                Include Scheduled Payment Plan Items
              </div>
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100 max-h-44 overflow-y-auto">
                {studentScheduleItems.map(({ item, metrics }) => {
                  const checked = selectedItemIds.includes(item.id);
                  const currencyMismatch =
                    selectedItemIds.length > 0 && item.currency !== currency;
                  return (
                    <label
                      key={item.id}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs cursor-pointer hover:bg-slate-50 ${
                        currencyMismatch ? 'opacity-50' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={currencyMismatch}
                          onChange={() => toggleScheduledItem(item.id, item.currency)}
                          className="rounded border-slate-300 text-blue-700"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            {item.itemName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {item.category} · {metrics.status}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono font-semibold text-slate-900 shrink-0">
                        {formatMoney(metrics.netExpected, item.currency)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Custom Service Line Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-700">
                Custom Invoice Line Items
              </div>
              <button
                type="button"
                onClick={addCustomRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Line Item</span>
              </button>
            </div>

            {customRows.length === 0 ? (
              <div className="text-xs text-slate-500 border border-dashed border-slate-200 rounded-md p-3 text-center">
                No custom line items added. Select scheduled fees above or click &ldquo;Add Line Item&rdquo;.
              </div>
            ) : (
              <div className="space-y-2.5">
                {customRows.map((row) => (
                  <div
                    key={row.key}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2 text-xs"
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="text"
                        placeholder="Service / fee description *"
                        value={row.description}
                        onChange={(e) =>
                          updateCustomRow(row.key, { description: e.target.value })
                        }
                        className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                      />
                      <button
                        type="button"
                        onClick={() => removeCustomRow(row.key)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                        aria-label="Remove line item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        placeholder="Optional sub-detail"
                        value={row.details}
                        onChange={(e) =>
                          updateCustomRow(row.key, { details: e.target.value })
                        }
                        className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          placeholder="Qty"
                          value={row.quantity}
                          onChange={(e) =>
                            updateCustomRow(row.key, { quantity: e.target.value })
                          }
                          className="w-16 px-2 py-1.5 bg-white border border-slate-200 rounded font-mono"
                        />
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Unit Price"
                          value={row.unitPrice}
                          onChange={(e) =>
                            updateCustomRow(row.key, { unitPrice: e.target.value })
                          }
                          className="flex-1 min-w-0 px-2 py-1.5 bg-white border border-slate-200 rounded font-mono"
                        />
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="Total Amount *"
                        value={row.amount}
                        onChange={(e) =>
                          updateCustomRow(row.key, { amount: e.target.value })
                        }
                        className="px-2.5 py-1.5 bg-white border border-slate-200 rounded font-mono font-semibold"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Payment Instructions Override */}
          <div className="text-xs">
            <label className="block font-medium text-slate-700 mb-1">
              Invoice Payment Instructions
            </label>
            <textarea
              rows={2}
              value={paymentInstructions}
              onChange={(e) => setPaymentInstructions(e.target.value)}
              placeholder="Optional override for payment instructions on this invoice..."
              className="w-full px-3 py-2 border border-slate-200 rounded-md"
            />
          </div>

          {/* Footer Total & Submit */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-4">
            <div className="text-xs">
              <span className="text-slate-500">Invoice Total ({builtLineItems.items.length} item{builtLineItems.items.length === 1 ? '' : 's'}): </span>
              <span className="font-mono font-bold text-sm text-slate-900">
                {formatMoney(builtLineItems.totalAmount, currency)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || builtLineItems.items.length === 0}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? 'Generating...' : 'Generate Invoice'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
