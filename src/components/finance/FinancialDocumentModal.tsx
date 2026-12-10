import React, { useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import {
  AgencyFinancialSettings,
  Invoice,
  Receipt,
} from '../../types/finance';
import {
  buildConfiguredPaymentMethodLines,
  CanonicalInvoiceStatus,
  downloadInvoicePdf,
  downloadReceiptPdf,
  formatMoney,
  getInvoiceLineItems,
  getInvoiceStatusLabel,
  roundCurrency,
} from '../../utils/financeRules';
import { formatShortDate } from '../../utils/crmRules';

interface FinancialDocumentModalProps {
  document:
    | {
        kind: 'invoice';
        invoice: Invoice;
        paidAmount: number;
        outstandingAmount: number;
        statusLabel: string;
      }
    | {
        kind: 'receipt';
        receipt: Receipt;
      };
  settings: AgencyFinancialSettings;
  onClose: () => void;
}

function getSafeBrandHex(hex?: string, fallback: string = '#1D4ED8'): string {
  if (!hex) return fallback;
  const trimmed = hex.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function getStatusTagClasses(status: CanonicalInvoiceStatus): string {
  switch (status) {
    case 'PAID':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'PARTIALLY PAID':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'UNPAID':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'VOIDED':
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export function FinancialDocumentModal({
  document,
  settings,
  onClose,
}: FinancialDocumentModalProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const brandHex = getSafeBrandHex(
    settings.brandColor,
    document.kind === 'invoice' ? '#1D4ED8' : '#15803D'
  );

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    setPdfError(null);
    try {
      if (document.kind === 'invoice') {
        await downloadInvoicePdf(
          document.invoice,
          settings,
          document.paidAmount,
          document.outstandingAmount,
          document.statusLabel
        );
      } else {
        await downloadReceiptPdf(document.receipt, settings);
      }
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to generate PDF document.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const canonicalStatus =
    document.kind === 'invoice'
      ? getInvoiceStatusLabel(
          document.paidAmount,
          document.outstandingAmount,
          document.invoice.voided,
          document.statusLabel
        )
      : null;

  const lineItems =
    document.kind === 'invoice' ? getInvoiceLineItems(document.invoice) : [];

  const configuredMethods =
    document.kind === 'invoice' ? buildConfiguredPaymentMethodLines(settings) : [];
  const hasExplicitMethodDetails = configuredMethods.some((m) => Boolean(m.detail));

  const baseInstructions =
    document.kind === 'invoice'
      ? (document.invoice.paymentInstructions || settings.paymentInstructions || '').trim()
      : '';

  const contactLine = [settings.contactEmail, settings.contactPhone]
    .filter(Boolean)
    .join('  ·  ');

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
      <div
        style={{ '--brand-accent': brandHex } as React.CSSProperties}
        className="bg-white border border-slate-200 rounded-lg max-w-3xl w-full overflow-hidden shadow-lg print:border-0 print:shadow-none print:max-w-none"
      >
        {/* Toolbar (Hidden when printing) */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between print:hidden">
          <div className="text-xs font-medium text-slate-700">
            {document.kind === 'invoice'
              ? `Invoice Preview · ${document.invoice.invoiceNumber}`
              : `${document.receipt.documentKind} Preview · ${document.receipt.receiptNumber}`}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print (A4)</span>
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
              aria-label="Close document preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {pdfError && (
          <div className="px-6 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-700 print:hidden">
            {pdfError}
          </div>
        )}

        {/* Slim Restrained Agency Brand Accent Strip */}
        <div className="h-1 w-full bg-[var(--brand-accent)]" />

        {/* Minimal Premium A4 Sheet */}
        <div className="p-8 sm:p-10 bg-white text-slate-900 space-y-7 print:p-6">
          {/* Header: Two-Column Clean Layout */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 border-b border-slate-200 pb-6">
            <div className="flex items-start gap-3.5 min-w-0">
              {settings.logoDataUrl ? (
                <div className="w-12 h-12 rounded-md bg-white border border-slate-200 overflow-hidden p-1 flex items-center justify-center shrink-0">
                  <img
                    src={settings.logoDataUrl}
                    alt={`${settings.agencyName} logo`}
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <div className="w-11 h-11 rounded-md bg-[var(--brand-accent)] text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                  {(settings.agencyLogoText || 'CW').slice(0, 3)}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="font-display text-lg font-bold text-slate-900 leading-tight">
                  {settings.agencyName}
                </h1>
                {settings.agencyAddress && (
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed max-w-sm">
                    {settings.agencyAddress}
                  </p>
                )}
                {contactLine && (
                  <p className="text-xs text-slate-500 mt-0.5">{contactLine}</p>
                )}
              </div>
            </div>

            <div className="sm:text-right shrink-0">
              <div
                className={`font-display text-xl font-bold tracking-tight ${
                  document.kind === 'invoice'
                    ? 'text-[var(--brand-accent)]'
                    : 'text-emerald-700'
                }`}
              >
                {document.kind === 'invoice'
                  ? 'INVOICE'
                  : document.receipt.documentKind === 'External Acknowledgement'
                    ? 'PAYMENT ACKNOWLEDGEMENT'
                    : 'OFFICIAL RECEIPT'}
              </div>
              <div className="font-mono text-sm font-semibold text-slate-900 mt-1">
                {document.kind === 'invoice'
                  ? document.invoice.invoiceNumber
                  : document.receipt.receiptNumber}
              </div>
              {document.kind === 'invoice' && (
                <div className="text-xs text-slate-500 mt-0.5">
                  Issued {formatShortDate(document.invoice.issueDate)}
                </div>
              )}
            </div>
          </div>

          {document.kind === 'invoice' ? (
            <>
              {/* Billed To & Invoice Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Billed To
                  </div>
                  <div className="text-sm font-semibold text-slate-900 break-words leading-snug">
                    {document.invoice.studentName}
                  </div>
                  <div className="text-slate-600 font-mono mt-1">
                    Student ID: {document.invoice.studentId}
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    Destination: {document.invoice.destinationCountry || 'General'}
                  </div>
                </div>

                <div className="sm:text-right space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Invoice Details
                  </div>
                  <div className="flex sm:justify-end gap-2">
                    <span className="text-slate-500">Invoice Number:</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {document.invoice.invoiceNumber}
                    </span>
                  </div>
                  <div className="flex sm:justify-end gap-2">
                    <span className="text-slate-500">Issue Date:</span>
                    <span className="font-mono font-medium text-slate-900">
                      {formatShortDate(document.invoice.issueDate)}
                    </span>
                  </div>
                  <div className="flex sm:justify-end gap-2">
                    <span className="text-slate-500">Due Date:</span>
                    <span className="font-mono font-medium text-slate-900">
                      {formatShortDate(document.invoice.dueDate)}
                    </span>
                  </div>
                  <div className="flex sm:justify-end items-center gap-2 pt-0.5">
                    <span className="text-slate-500">Status:</span>
                    {canonicalStatus && (
                      <span
                        className={`inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide border rounded ${getStatusTagClasses(
                          canonicalStatus
                        )}`}
                      >
                        {canonicalStatus}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Clean 4-Column Invoice Items Table */}
              <div className="border-t border-b border-slate-200 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3.5">Description</th>
                      <th className="py-2.5 px-3 text-right w-16">Qty</th>
                      <th className="py-2.5 px-3 text-right w-28">Unit Price</th>
                      <th className="py-2.5 px-3.5 text-right w-32">Total Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lineItems.map((item, idx) => {
                      const qtyDisplay = item.quantity != null ? String(item.quantity) : '—';
                      const unitDisplay =
                        item.unitPrice != null
                          ? formatMoney(item.unitPrice, document.invoice.currency)
                          : item.quantity != null && item.quantity > 0
                            ? formatMoney(
                                roundCurrency(item.amount / item.quantity),
                                document.invoice.currency
                              )
                            : '—';

                      return (
                        <tr key={item.id || `${idx}-${item.description}`}>
                          <td className="py-3.5 px-3.5 align-top">
                            <div className="text-sm text-slate-900 font-medium break-words">
                              {item.description}
                            </div>
                            {item.details && (
                              <div className="text-xs text-slate-500 mt-0.5 break-words">
                                {item.details}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700 align-top">
                            {qtyDisplay}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700 align-top whitespace-nowrap">
                            {unitDisplay}
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-mono tabular-nums font-semibold text-sm text-slate-900 align-top whitespace-nowrap">
                            {formatMoney(item.amount, document.invoice.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Right-Aligned Payment Summary */}
              <div className="flex justify-end print-keep-together">
                <div className="w-72 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Total Invoiced</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {formatMoney(document.invoice.totalAmount, document.invoice.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Previously Paid</span>
                    <span
                      className={`font-mono tabular-nums font-medium ${
                        document.paidAmount > 0 ? 'text-emerald-700' : 'text-slate-700'
                      }`}
                    >
                      {formatMoney(document.paidAmount, document.invoice.currency)}
                    </span>
                  </div>
                  <div className="pt-2.5 border-t-2 border-[var(--brand-accent)] flex justify-between items-baseline text-sm font-bold text-slate-900">
                    <span>Outstanding Balance</span>
                    <span
                      className={`font-mono tabular-nums text-base ${
                        document.outstandingAmount <= 0 ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {formatMoney(
                        document.outstandingAmount,
                        document.invoice.currency
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payment Instructions & Agency-Configured Accounts */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-2 print-keep-together">
                <div className="font-semibold text-slate-700 uppercase tracking-wider text-[11px]">
                  Payment Instructions
                </div>
                {baseInstructions && (
                  <p className="text-slate-700 leading-relaxed">{baseInstructions}</p>
                )}
                <p className="font-medium text-slate-900">
                  Please reference Invoice{' '}
                  <span className="font-mono">{document.invoice.invoiceNumber}</span> and Student
                  ID <span className="font-mono">{document.invoice.studentId}</span> on all
                  transfers.
                </p>

                {configuredMethods.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-200/80 space-y-1">
                    {hasExplicitMethodDetails ? (
                      <>
                        <div className="text-[11px] font-semibold text-slate-500">
                          Accepted Payment Channels:
                        </div>
                        <ul className="space-y-0.5 text-slate-700">
                          {configuredMethods.map((m) => (
                            <li key={m.label}>
                              <span className="font-medium text-slate-900">{m.label}</span>
                              {m.detail ? <span>: {m.detail}</span> : null}
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        Accepted Methods:{' '}
                        {configuredMethods.map((m) => m.label).join('  ·  ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600 w-48">
                        Receipt Number
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                        {document.receipt.receiptNumber}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">
                        Payment Date
                      </td>
                      <td className="py-2.5 px-4 font-mono">
                        {formatShortDate(document.receipt.paymentDate)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">
                        Student Name &amp; ID
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="font-semibold text-slate-900">
                          {document.receipt.studentName}
                        </span>{' '}
                        <span className="font-mono text-slate-500">
                          ({document.receipt.studentId})
                        </span>
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">
                        Destination Country
                      </td>
                      <td className="py-2.5 px-4">
                        {document.receipt.destinationCountry || 'General'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">
                        Payment Description
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {document.receipt.paymentDescription}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">
                        Amount Received
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums font-bold text-base text-emerald-700">
                        {formatMoney(
                          document.receipt.amountReceived,
                          document.receipt.currency
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">
                        Payment Method &amp; Ref
                      </td>
                      <td className="py-2.5 px-4">
                        {document.receipt.paymentMethod} · Ref:{' '}
                        <span className="font-mono">
                          {document.receipt.transactionReference || '—'}
                        </span>
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">
                        Recipient &amp; Collection Mode
                      </td>
                      <td className="py-2.5 px-4">
                        {document.receipt.paymentRecipient} · {document.receipt.collectionMode}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">
                        Received / Logged By
                      </td>
                      <td className="py-2.5 px-4">{document.receipt.receivedByName}</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">
                        Remaining Balance After Payment
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(
                          document.receipt.remainingBalanceAtIssue,
                          document.receipt.currency
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="pt-6 flex items-end justify-between text-xs print-keep-together">
                <div>
                  <div className="w-48 border-t border-slate-400 pt-1.5 text-slate-600">
                    Authorized Signature
                  </div>
                </div>
                <div className="font-semibold text-emerald-700 uppercase tracking-wide">
                  {document.receipt.documentKind === 'External Acknowledgement'
                    ? 'Logged: Direct Payment to Provider'
                    : 'Status: Confirmed & Paid'}
                </div>
              </div>
            </>
          )}

          {/* Unobtrusive Footer */}
          <div className="pt-4 border-t border-slate-200 text-[11px] text-slate-500 space-y-1">
            <div>
              {settings.footerThankYouNote ||
                `Thank you for choosing ${settings.agencyName}.`}
            </div>
            <div className="text-slate-400">
              {settings.agencyName}
              {contactLine ? `  ·  ${contactLine}` : ''}
            </div>
            {document.kind === 'invoice' && settings.termsAndConditions?.trim() && (
              <div className="text-slate-400 pt-0.5 leading-relaxed">
                Terms: {settings.termsAndConditions.trim()}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
