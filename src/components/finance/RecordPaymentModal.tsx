import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ReceiptText, X } from 'lucide-react';
import {
  AdjustmentType,
  CollectionMode,
  PaymentMethod,
  PaymentRecipient,
  StudentPaymentItem,
  SupportedCurrency,
} from '../../types/finance';
import { useFinance } from '../../context/FinanceContext';
import {
  computePaymentItemMetrics,
  formatMoney,
  roundCurrency,
  SUPPORTED_CURRENCIES,
} from '../../utils/financeRules';
import { getTodayISO } from '../../utils/crmRules';

interface RecordPaymentModalProps {
  item: StudentPaymentItem;
  studentName: string;
  initialMode?: 'collect' | 'adjust';
  onClose: () => void;
  onReceiptCreated?: (receiptId: string) => void;
}

const RECIPIENTS: PaymentRecipient[] = [
  'Consultancy / Agency',
  'University',
  'Embassy / Government',
  'Insurance Provider',
  'Accommodation Provider',
  'Other Third Party',
];

export function RecordPaymentModal({
  item,
  studentName,
  initialMode = 'collect',
  onClose,
  onReceiptCreated,
}: RecordPaymentModalProps) {
  const { finance, recordPaymentTransaction, recordPaymentAdjustment } = useFinance();

  const metrics = useMemo(
    () =>
      computePaymentItemMetrics(
        item,
        finance?.transactions || [],
        finance?.adjustments || []
      ),
    [item, finance?.transactions, finance?.adjustments]
  );

  const linkedInvoice = useMemo(
    () =>
      (finance?.invoices || []).find(
        (inv) => inv.paymentItemId === item.id && !inv.voided
      ),
    [finance?.invoices, item.id]
  );

  const enabledMethods: PaymentMethod[] =
    finance?.agencySettings.enabledPaymentMethods || [
      'Cash',
      'Bank Transfer',
      'bKash',
      'Nagad',
      'Card',
      'Other',
    ];

  const [mode, setMode] = useState<'collect' | 'adjust'>(initialMode);
  const [amount, setAmount] = useState<string>(
    metrics.outstandingBalance > 0 ? String(metrics.outstandingBalance) : ''
  );
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(enabledMethods[0] || 'Bank Transfer');
  const [recipient, setRecipient] = useState<PaymentRecipient>(item.paymentRecipient);
  const [collectionMode, setCollectionMode] = useState<CollectionMode>(item.collectionMode);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [proofAttachmentName, setProofAttachmentName] = useState('');
  const [notes, setNotes] = useState('');

  // Optional FX conversion display fields
  const [showFx, setShowFx] = useState(false);
  const [originalCurrency, setOriginalCurrency] = useState<SupportedCurrency>('BDT');
  const [originalAmount, setOriginalAmount] = useState('');
  const [exchangeRate, setExchangeRate] = useState('');

  // Adjustment state
  const [adjustmentType, setAdjustmentType] = useState<AdjustmentType>('Discount');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [confirmSensitiveAdj, setConfirmSensitiveAdj] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(
    () => `tx-key-${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  );

  const handleCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = roundCurrency(parseFloat(amount));
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      setError('Enter a valid payment amount greater than zero.');
      return;
    }
    if (numericAmt > metrics.outstandingBalance + 0.001) {
      setError(
        `Amount cannot exceed outstanding balance of ${formatMoney(metrics.outstandingBalance, item.currency)}. Use an adjustment if the fee changed.`
      );
      return;
    }
    if (!paymentDate) {
      setError('Select a payment date.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await recordPaymentTransaction({
        paymentItemId: item.id,
        studentId: item.studentId,
        studentName,
        invoiceId: linkedInvoice?.id,
        amount: numericAmt,
        originalAmount: showFx && originalAmount ? parseFloat(originalAmount) : undefined,
        originalCurrency: showFx ? originalCurrency : undefined,
        exchangeRate: showFx && exchangeRate ? parseFloat(exchangeRate) : undefined,
        conversionDate: showFx ? paymentDate : undefined,
        paymentDate,
        paymentMethod,
        paymentRecipient: recipient,
        collectionMode,
        referenceNumber: referenceNumber.trim() || 'CASH-COUNTER',
        proofAttachmentName: proofAttachmentName.trim() || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey,
      });

      if (res.receiptId && onReceiptCreated) {
        onReceiptCreated(res.receiptId);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = roundCurrency(parseFloat(adjAmount));
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      setError('Enter a valid adjustment amount greater than zero.');
      return;
    }
    if (!adjReason.trim()) {
      setError('Reason / justification is required for financial audit logs.');
      return;
    }
    if (
      (adjustmentType === 'Refund' || adjustmentType === 'Waiver') &&
      !confirmSensitiveAdj
    ) {
      setError(`Please confirm the ${adjustmentType.toLowerCase()} authorization checkbox below.`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await recordPaymentAdjustment({
        paymentItemId: item.id,
        studentId: item.studentId,
        studentName,
        adjustmentType,
        amount: numericAmt,
        reason: adjReason.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record adjustment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {mode === 'collect' ? 'Record Payment' : 'Fee Adjustment / Refund'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {studentName} ({item.studentId}) · {item.itemName}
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

        {/* Summary Strip */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-3 gap-3 text-xs">
          <div>
            <div className="text-slate-500">Net Expected</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5">
              {formatMoney(metrics.netExpected, item.currency)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Previously Collected</div>
            <div className="font-mono font-semibold text-emerald-700 mt-0.5">
              {formatMoney(metrics.netCollected, item.currency)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Remaining Balance</div>
            <div className="font-mono font-semibold text-blue-700 mt-0.5">
              {formatMoney(metrics.outstandingBalance, item.currency)}
            </div>
          </div>
        </div>

        {/* Mode Switch */}
        <div className="px-5 pt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('collect');
              setError(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
              mode === 'collect'
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Collect / Log Payment
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('adjust');
              setError(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
              mode === 'adjust'
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Discount / Waiver / Refund / Correction
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
              {error}
            </div>
          )}

          {mode === 'collect' ? (
            <form id="record-payment-form" onSubmit={handleCollectSubmit} className="space-y-4">
              {metrics.outstandingBalance <= 0 ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-md flex items-start gap-2.5 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    This payment item is already settled in full. Switch to the Adjustment tab if you need to issue a refund or correction.
                  </span>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-slate-700">
                          Amount Received ({item.currency})
                        </label>
                        <button
                          type="button"
                          onClick={() => setAmount(String(metrics.outstandingBalance))}
                          className="text-[11px] font-medium text-blue-700 hover:underline"
                        >
                          Fill Full Balance
                        </button>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={metrics.outstandingBalance}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Payment Date
                      </label>
                      <input
                        type="date"
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Payment Method
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                      >
                        {enabledMethods.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Transaction Reference #
                      </label>
                      <input
                        type="text"
                        value={referenceNumber}
                        onChange={(e) => setReferenceNumber(e.target.value)}
                        placeholder="e.g. BKX-901284 / Bank Slip #"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Payment Recipient
                      </label>
                      <select
                        value={recipient}
                        onChange={(e) => setRecipient(e.target.value as PaymentRecipient)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                      >
                        {RECIPIENTS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Collection Mode
                      </label>
                      <select
                        value={collectionMode}
                        onChange={(e) => setCollectionMode(e.target.value as CollectionMode)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                      >
                        <option value="Collected by Agency">Collected by Agency</option>
                        <option value="Paid Directly by Student to Provider">
                          Paid Directly by Student to Provider
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex items-start gap-2.5 text-xs text-slate-600">
                    <ReceiptText className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <span>
                      {collectionMode === 'Paid Directly by Student to Provider'
                        ? 'Generates an External Payment Acknowledgement (ACK) — excluded from agency revenue totals.'
                        : 'Automatically generates an immutable sequential Official Receipt (REC) upon confirmation.'}
                    </span>
                  </div>

                  <div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showFx}
                        onChange={(e) => setShowFx(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>Student paid in another currency (record exchange rate snapshot)</span>
                    </label>
                    {showFx && (
                      <div className="mt-2 grid grid-cols-3 gap-2.5">
                        <select
                          value={originalCurrency}
                          onChange={(e) =>
                            setOriginalCurrency(e.target.value as SupportedCurrency)
                          }
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                        >
                          {SUPPORTED_CURRENCIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          value={originalAmount}
                          onChange={(e) => setOriginalAmount(e.target.value)}
                          placeholder="Original amount"
                          className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded"
                        />
                        <input
                          type="number"
                          step="0.0001"
                          value={exchangeRate}
                          onChange={(e) => setExchangeRate(e.target.value)}
                          placeholder="FX rate"
                          className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Proof / Slip Filename (Optional)
                      </label>
                      <input
                        type="file"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) setProofAttachmentName(file.name);
                        }}
                        className="w-full text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border file:border-slate-200 file:bg-slate-50 file:text-xs"
                      />
                      {proofAttachmentName && (
                        <div className="text-[11px] text-slate-500 mt-1 truncate">
                          Attached: {proofAttachmentName}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Notes (Optional)
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Instalment note or sponsor detail"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
                      />
                    </div>
                  </div>
                </>
              )}
            </form>
          ) : (
            <form id="record-adjustment-form" onSubmit={handleAdjustSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Adjustment Type
                  </label>
                  <select
                    value={adjustmentType}
                    onChange={(e) => {
                      setAdjustmentType(e.target.value as AdjustmentType);
                      setConfirmSensitiveAdj(false);
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                  >
                    <option value="Discount">Discount (Reduces Payable)</option>
                    <option value="Waiver">Fee Waiver (Partial or Full)</option>
                    <option value="Refund">Refund (Returns Collected Funds)</option>
                    <option value="Correction">Fee Correction (Adds to Payable)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Amount ({item.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mandatory Audit Reason
                </label>
                <textarea
                  rows={3}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Document scholarship approval, refund reason, or correction details..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
                />
              </div>

              {(adjustmentType === 'Refund' || adjustmentType === 'Waiver') && (
                <label className="p-3 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2.5 text-xs text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmSensitiveAdj}
                    onChange={(e) => setConfirmSensitiveAdj(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400"
                  />
                  <span>
                    I confirm this {adjustmentType.toLowerCase()} is authorized. Original payment transactions remain immutable and this adjustment will be recorded in the financial audit trail.
                  </span>
                </label>
              )}

              {metrics.netCollected === 0 && adjustmentType === 'Refund' && (
                <div className="flex items-center gap-2 text-xs text-red-700">
                  <AlertTriangle className="w-4 h-4" />
                  <span>No collected funds available to refund on this item.</span>
                </div>
              )}
            </form>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            Cancel
          </button>
          {mode === 'collect' ? (
            <button
              type="submit"
              form="record-payment-form"
              disabled={submitting || metrics.outstandingBalance <= 0}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Confirming...' : 'Confirm & Issue Receipt'}
            </button>
          ) : (
            <button
              type="submit"
              form="record-adjustment-form"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : `Record ${adjustmentType}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
