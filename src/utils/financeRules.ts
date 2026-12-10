import { jsPDF } from 'jspdf';
import {
  AgencyFinancialSettings,
  Invoice,
  InvoiceLineItem,
  PaymentAdjustment,
  PaymentItemStatus,
  PaymentTransaction,
  Receipt,
  StudentPaymentItem,
  SupportedCurrency,
} from '../types/finance';
import { formatShortDate, getTodayISO } from './crmRules';
import {
  drawPdfMoney,
  drawPdfText,
  ensurePdfFonts,
  parseHexColor,
  RgbColor,
} from './pdfFonts';

export const SUPPORTED_CURRENCIES: SupportedCurrency[] = [
  'BDT',
  'GBP',
  'USD',
  'EUR',
  'CAD',
  'AUD',
];

const CURRENCY_SYMBOLS: Record<SupportedCurrency, string> = {
  BDT: '৳',
  GBP: '£',
  USD: '$',
  EUR: '€',
  CAD: 'CA$',
  AUD: 'A$',
};

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatMoney(amount: number, currency: SupportedCurrency): string {
  const rounded = roundCurrency(amount);
  const symbol = CURRENCY_SYMBOLS[currency] || `${currency} `;
  const formatted = rounded.toLocaleString('en-US', {
    minimumFractionDigits: rounded % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${symbol}${formatted}`;
}

export interface ComputedPaymentItemMetrics {
  grossExpected: number;
  discountAndWaiverTotal: number;
  netExpected: number;
  grossCollected: number;
  refundedTotal: number;
  netCollected: number;
  outstandingBalance: number;
  status: PaymentItemStatus;
  daysDelta: number; // positive = days remaining, negative = days overdue
  isOverdue: boolean;
}

export function computePaymentItemMetrics(
  item: StudentPaymentItem,
  transactions: PaymentTransaction[],
  adjustments: PaymentAdjustment[],
  todayISO: string = getTodayISO()
): ComputedPaymentItemMetrics {
  const itemTx = transactions.filter((t) => t.paymentItemId === item.id);
  const itemAdj = adjustments.filter((a) => a.paymentItemId === item.id);

  const grossExpected = roundCurrency(item.expectedAmount);
  const discountAndWaiverTotal = roundCurrency(
    itemAdj
      .filter((a) => a.adjustmentType === 'Discount' || a.adjustmentType === 'Waiver')
      .reduce((sum, a) => sum + a.amount, 0)
  );
  const correctionTotal = roundCurrency(
    itemAdj
      .filter((a) => a.adjustmentType === 'Correction')
      .reduce((sum, a) => sum + a.amount, 0)
  );
  const hasExplicitWaiver = itemAdj.some((a) => a.adjustmentType === 'Waiver');

  const netExpected = Math.max(
    0,
    roundCurrency(grossExpected - discountAndWaiverTotal + correctionTotal)
  );

  const grossCollected = roundCurrency(itemTx.reduce((sum, t) => sum + t.amount, 0));
  const refundedTotal = roundCurrency(
    itemAdj
      .filter((a) => a.adjustmentType === 'Refund')
      .reduce((sum, a) => sum + a.amount, 0)
  );
  const netCollected = Math.max(0, roundCurrency(grossCollected - refundedTotal));
  const outstandingBalance = Math.max(0, roundCurrency(netExpected - netCollected));

  const dueMs = new Date(`${item.dueDate}T00:00:00`).getTime();
  const todayMs = new Date(`${todayISO}T00:00:00`).getTime();
  const daysDelta = Number.isNaN(dueMs)
    ? 0
    : Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));

  let status: PaymentItemStatus;
  if (item.cancelled) {
    status = 'Cancelled';
  } else if (refundedTotal > 0 && netCollected === 0 && grossCollected > 0) {
    status = 'Refunded';
  } else if (
    (hasExplicitWaiver && netExpected === 0) ||
    (discountAndWaiverTotal >= grossExpected && grossExpected > 0 && netCollected === 0)
  ) {
    status = 'Waived';
  } else if (netExpected > 0 && netCollected >= netExpected) {
    status = 'Paid';
  } else if (netExpected === 0 && grossExpected === 0) {
    status = 'Upcoming';
  } else if (netCollected > 0 && outstandingBalance > 0) {
    status = 'Partially Paid';
  } else if (item.dueDate < todayISO && outstandingBalance > 0) {
    status = 'Overdue';
  } else if (item.dueDate === todayISO && outstandingBalance > 0) {
    status = 'Due';
  } else {
    status = 'Upcoming';
  }

  return {
    grossExpected,
    discountAndWaiverTotal,
    netExpected,
    grossCollected,
    refundedTotal,
    netCollected,
    outstandingBalance,
    status,
    daysDelta,
    isOverdue:
      !item.cancelled &&
      outstandingBalance > 0 &&
      item.dueDate < todayISO &&
      status !== 'Waived' &&
      status !== 'Refunded',
  };
}

export function getPaymentStatusTone(
  status: PaymentItemStatus
): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'Paid':
      return 'success';
    case 'Partially Paid':
    case 'Due':
      return 'warning';
    case 'Overdue':
    case 'Refunded':
      return 'danger';
    case 'Upcoming':
      return 'info';
    case 'Waived':
    case 'Cancelled':
    default:
      return 'neutral';
  }
}

export type CanonicalInvoiceStatus = 'PAID' | 'PARTIALLY PAID' | 'UNPAID' | 'VOIDED';

export function getInvoiceStatusLabel(
  paidAmount: number,
  outstandingAmount: number,
  voided?: boolean,
  rawStatus?: string
): CanonicalInvoiceStatus {
  if (voided) return 'VOIDED';
  const normalizedRaw = (rawStatus || '').trim().toUpperCase();
  if (normalizedRaw === 'VOIDED') return 'VOIDED';
  if (
    roundCurrency(outstandingAmount) <= 0 &&
    (roundCurrency(paidAmount) > 0 ||
      normalizedRaw === 'PAID' ||
      normalizedRaw === 'WAIVED')
  ) {
    return 'PAID';
  }
  if (roundCurrency(paidAmount) > 0 && roundCurrency(outstandingAmount) > 0) {
    return 'PARTIALLY PAID';
  }
  return 'UNPAID';
}

export function computeInvoiceFinancials(
  invoice: Invoice,
  items: StudentPaymentItem[],
  transactions: PaymentTransaction[],
  adjustments: PaymentAdjustment[],
  todayISO: string = getTodayISO()
): {
  paidAmount: number;
  outstandingAmount: number;
  statusLabel: CanonicalInvoiceStatus;
} {
  if (invoice.voided) {
    return { paidAmount: 0, outstandingAmount: 0, statusLabel: 'VOIDED' };
  }

  const linkedIds =
    invoice.paymentItemIds && invoice.paymentItemIds.length > 0
      ? invoice.paymentItemIds
      : invoice.paymentItemId
        ? [invoice.paymentItemId]
        : [];

  if (linkedIds.length === 1) {
    const linkedItem = items.find((i) => i.id === linkedIds[0]);
    if (linkedItem) {
      const m = computePaymentItemMetrics(linkedItem, transactions, adjustments, todayISO);
      const statusLabel = getInvoiceStatusLabel(
        m.netCollected,
        m.outstandingBalance,
        false,
        m.status
      );
      return {
        paidAmount: m.netCollected,
        outstandingAmount: m.outstandingBalance,
        statusLabel,
      };
    }
  } else if (linkedIds.length > 1) {
    const matchedItems = items.filter((i) => linkedIds.includes(i.id));
    if (matchedItems.length > 0) {
      const paidSum = roundCurrency(
        matchedItems.reduce(
          (sum, it) =>
            sum + computePaymentItemMetrics(it, transactions, adjustments, todayISO).netCollected,
          0
        )
      );
      const paidAmount = Math.min(roundCurrency(invoice.totalAmount), paidSum);
      const outstandingAmount = Math.max(
        0,
        roundCurrency(invoice.totalAmount - paidAmount)
      );
      return {
        paidAmount,
        outstandingAmount,
        statusLabel: getInvoiceStatusLabel(paidAmount, outstandingAmount, false),
      };
    }
  }

  // Standalone invoice or directly tagged invoice transactions
  const directPaid = roundCurrency(
    transactions
      .filter((t) => t.invoiceId === invoice.id)
      .reduce((sum, t) => sum + t.amount, 0)
  );
  const paidAmount = Math.min(roundCurrency(invoice.totalAmount), directPaid);
  const outstandingAmount = Math.max(0, roundCurrency(invoice.totalAmount - paidAmount));

  return {
    paidAmount,
    outstandingAmount,
    statusLabel: getInvoiceStatusLabel(paidAmount, outstandingAmount, false),
  };
}

export function getInvoiceLineItems(invoice: Invoice): InvoiceLineItem[] {
  if (invoice.items && invoice.items.length > 0) {
    return invoice.items;
  }
  return [
    {
      id: 'line-primary',
      description: invoice.paymentDescription,
      amount: invoice.totalAmount,
    },
  ];
}

export function buildConfiguredPaymentMethodLines(
  settings: AgencyFinancialSettings
): { label: string; detail?: string }[] {
  const detailsMap = settings.paymentAccountDetails;
  const methodKeyMap: Record<string, keyof NonNullable<typeof detailsMap>> = {
    'Bank Transfer': 'bankTransfer',
    bKash: 'bkash',
    Nagad: 'nagad',
    Card: 'card',
    Cash: 'cash',
    Other: 'other',
  };

  const results: { label: string; detail?: string }[] = [];
  for (const method of settings.enabledPaymentMethods || []) {
    const key = methodKeyMap[method];
    const configured = key && detailsMap ? detailsMap[key]?.trim() : undefined;
    results.push({
      label: method,
      detail: configured || undefined,
    });
  }
  return results;
}

export function computeDueDateFromRule(rule: string, baseDateISO: string = getTodayISO()): string {
  const d = new Date(`${baseDateISO}T00:00:00`);
  if (rule === 'Immediate') return baseDateISO;
  const match = rule.match(/\+(\d+)\s*day/i);
  if (match) {
    d.setDate(d.getDate() + parseInt(match[1], 10));
  } else {
    d.setDate(d.getDate() + 14);
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function rasterizeLogoForPdf(
  logoDataUrl?: string
): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> {
  if (!logoDataUrl) return null;
  if (logoDataUrl.startsWith('data:image/png')) {
    return { dataUrl: logoDataUrl, format: 'PNG' };
  }
  if (logoDataUrl.startsWith('data:image/jpeg') || logoDataUrl.startsWith('data:image/jpg')) {
    return { dataUrl: logoDataUrl, format: 'JPEG' };
  }
  if (logoDataUrl.startsWith('data:image/svg+xml') && typeof document !== 'undefined') {
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('SVG load failed'));
        img.src = logoDataUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 192;
      canvas.height = 192;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const ratio = Math.min(176 / (img.width || 176), 176 / (img.height || 176));
      const drawW = (img.width || 140) * ratio;
      const drawH = (img.height || 140) * ratio;
      ctx.drawImage(img, (192 - drawW) / 2, (192 - drawH) / 2, drawW, drawH);
      return { dataUrl: canvas.toDataURL('image/png'), format: 'PNG' };
    } catch {
      return null;
    }
  }
  return null;
}

function drawPdfHeaderMonogram(
  doc: jsPDF,
  margin: number,
  y: number,
  logoText: string,
  accentRgb: RgbColor
) {
  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.roundedRect(margin, y, 12, 12, 1.5, 1.5, 'F');
  drawPdfText(doc, (logoText || 'CW').slice(0, 3), margin + 6, y + 7.5, {
    font: 'InvoiceSans',
    style: 'bold',
    fontSize: 9.5,
    color: [255, 255, 255],
    align: 'center',
  });
}

function getStatusBadgeColors(status: CanonicalInvoiceStatus): {
  bg: RgbColor;
  border: RgbColor;
  text: RgbColor;
} {
  switch (status) {
    case 'PAID':
      return {
        bg: [240, 253, 244],
        border: [187, 247, 208],
        text: [21, 128, 61],
      };
    case 'PARTIALLY PAID':
      return {
        bg: [255, 251, 235],
        border: [253, 230, 138],
        text: [180, 83, 9],
      };
    case 'UNPAID':
      return {
        bg: [254, 242, 242],
        border: [254, 202, 202],
        text: [185, 28, 28],
      };
    case 'VOIDED':
    default:
      return {
        bg: [248, 250, 252],
        border: [226, 232, 240],
        text: [71, 85, 105],
      };
  }
}

export async function generateInvoicePdfDoc(
  invoice: Invoice,
  settings: AgencyFinancialSettings,
  paidAmount: number,
  outstandingAmount: number,
  computedStatus: string
): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  await ensurePdfFonts(doc);

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 18;
  const rightEdge = pageWidth - margin; // 192
  const contentWidth = pageWidth - margin * 2; // 174
  const footerReserveTop = settings.termsAndConditions ? 264 : 271;
  const safeContentBottom = footerReserveTop - 6;

  const brandRgb = parseHexColor(settings.brandColor, [29, 78, 216]);
  const slate900: RgbColor = [15, 23, 42];
  const slate700: RgbColor = [51, 65, 85];
  const slate500: RgbColor = [100, 116, 139];
  const borderLight: RgbColor = [226, 232, 240];

  const statusBadge = getInvoiceStatusLabel(
    paidAmount,
    outstandingAmount,
    invoice.voided,
    computedStatus
  );

  // Thin top accent line on page 1
  doc.setFillColor(brandRgb[0], brandRgb[1], brandRgb[2]);
  doc.rect(0, 0, pageWidth, 1.4, 'F');

  let y = 16;

  // --- SECTION 1: TWO-COLUMN HEADER ---
  const rasterized = await rasterizeLogoForPdf(settings.logoDataUrl);
  if (rasterized) {
    try {
      doc.addImage(rasterized.dataUrl, rasterized.format, margin, y, 12, 12);
    } catch {
      drawPdfHeaderMonogram(doc, margin, y, settings.agencyLogoText, brandRgb);
    }
  } else {
    drawPdfHeaderMonogram(doc, margin, y, settings.agencyLogoText, brandRgb);
  }

  const leftTextX = margin + 15.5;
  const leftMaxW = 92;
  drawPdfText(doc, settings.agencyName, leftTextX, y + 4.3, {
    font: 'InvoiceSans',
    style: 'bold',
    fontSize: 13,
    color: slate900,
    maxWidthMm: leftMaxW,
  });

  doc.setFont('InvoiceSans', 'normal');
  doc.setFontSize(8.5);
  const addressLines = doc.splitTextToSize(settings.agencyAddress || '', leftMaxW) as string[];
  let addrY = y + 9;
  for (const line of addressLines) {
    drawPdfText(doc, line, leftTextX, addrY, {
      font: 'InvoiceSans',
      style: 'normal',
      fontSize: 8.5,
      color: slate700,
      maxWidthMm: leftMaxW,
    });
    addrY += 3.8;
  }
  const contactLine = [settings.contactEmail, settings.contactPhone]
    .filter(Boolean)
    .join('  ·  ');
  drawPdfText(doc, contactLine, leftTextX, addrY, {
    font: 'InvoiceSans',
    style: 'normal',
    fontSize: 8.2,
    color: slate500,
    maxWidthMm: leftMaxW,
  });

  // Header Right Side: INVOICE + Number + Issue Date
  drawPdfText(doc, 'INVOICE', rightEdge, y + 4.8, {
    font: 'InvoiceSans',
    style: 'bold',
    fontSize: 17,
    color: brandRgb,
    align: 'right',
  });
  drawPdfText(doc, invoice.invoiceNumber, rightEdge, y + 10.5, {
    font: 'InvoiceMono',
    style: 'bold',
    fontSize: 9.5,
    color: slate900,
    align: 'right',
  });
  drawPdfText(doc, `Issued ${formatShortDate(invoice.issueDate)}`, rightEdge, y + 15.2, {
    font: 'InvoiceSans',
    style: 'normal',
    fontSize: 8.5,
    color: slate500,
    align: 'right',
  });

  y = Math.max(y + 18, addrY + 4);
  doc.setDrawColor(borderLight[0], borderLight[1], borderLight[2]);
  doc.setLineWidth(0.3);
  doc.line(margin, y, rightEdge, y);
  y += 8;

  // --- SECTION 2: BILLED TO & INVOICE DETAILS ---
  drawPdfText(doc, 'BILLED TO', margin, y, {
    font: 'InvoiceSans',
    style: 'bold',
    fontSize: 7.8,
    color: slate500,
  });
  drawPdfText(doc, 'INVOICE DETAILS', 120, y, {
    font: 'InvoiceSans',
    style: 'bold',
    fontSize: 7.8,
    color: slate500,
  });

  const blockStartY = y + 5.5;
  doc.setFont('InvoiceSans', 'bold');
  doc.setFontSize(10.5);
  const studentNameLines = doc.splitTextToSize(invoice.studentName, 92) as string[];
  let leftY = blockStartY;
  for (const nameLine of studentNameLines) {
    drawPdfText(doc, nameLine, margin, leftY, {
      font: 'InvoiceSans',
      style: 'bold',
      fontSize: 10.5,
      color: slate900,
      maxWidthMm: 92,
    });
    leftY += 4.8;
  }
  drawPdfText(doc, `Student ID: ${invoice.studentId}`, margin, leftY + 0.5, {
    font: 'InvoiceMono',
    style: 'normal',
    fontSize: 8.8,
    color: slate700,
  });
  leftY += 5;
  drawPdfText(
    doc,
    `Destination: ${invoice.destinationCountry || 'General'}`,
    margin,
    leftY + 0.5,
    {
      font: 'InvoiceSans',
      style: 'normal',
      fontSize: 8.8,
      color: slate700,
    }
  );
  leftY += 4;

  // Right Details Column
  let rightY = blockStartY;
  const metaRows: [string, string, boolean][] = [
    ['Invoice Number', invoice.invoiceNumber, true],
    ['Issue Date', formatShortDate(invoice.issueDate), true],
    ['Due Date', formatShortDate(invoice.dueDate), true],
  ];
  for (const [k, v, mono] of metaRows) {
    drawPdfText(doc, k, 120, rightY, {
      font: 'InvoiceSans',
      style: 'normal',
      fontSize: 8.5,
      color: slate500,
    });
    drawPdfText(doc, v, rightEdge, rightY, {
      font: mono ? 'InvoiceMono' : 'InvoiceSans',
      style: 'bold',
      fontSize: 8.5,
      color: slate900,
      align: 'right',
    });
    rightY += 5;
  }

  // Status indicator row
  drawPdfText(doc, 'Status', 120, rightY + 0.5, {
    font: 'InvoiceSans',
    style: 'normal',
    fontSize: 8.5,
    color: slate500,
  });
  const badgeColors = getStatusBadgeColors(statusBadge);
  doc.setFont('InvoiceSans', 'bold');
  doc.setFontSize(7.5);
  const badgeW = doc.getTextWidth(statusBadge) + 6;
  doc.setFillColor(badgeColors.bg[0], badgeColors.bg[1], badgeColors.bg[2]);
  doc.setDrawColor(badgeColors.border[0], badgeColors.border[1], badgeColors.border[2]);
  doc.roundedRect(rightEdge - badgeW, rightY - 3.3, badgeW, 5.2, 1, 1, 'FD');
  drawPdfText(doc, statusBadge, rightEdge - badgeW / 2, rightY + 0.3, {
    font: 'InvoiceSans',
    style: 'bold',
    fontSize: 7.5,
    color: badgeColors.text,
    align: 'center',
  });
  rightY += 6;

  y = Math.max(leftY, rightY) + 7;

  // --- SECTION 3: INVOICE ITEMS TABLE (Auto-Paginating) ---
  const colDescX = margin + 3;
  const colDescW = 90;
  const colQtyRightX = 128;
  const colUnitRightX = 159;
  const colAmtRightX = rightEdge - 3;

  const drawTableHeader = (headerY: number) => {
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, headerY, contentWidth, 8.5, 'F');
    doc.setDrawColor(borderLight[0], borderLight[1], borderLight[2]);
    doc.setLineWidth(0.3);
    doc.line(margin, headerY, rightEdge, headerY);
    doc.line(margin, headerY + 8.5, rightEdge, headerY + 8.5);

    drawPdfText(doc, 'Description', colDescX, headerY + 5.7, {
      font: 'InvoiceSans',
      style: 'bold',
      fontSize: 8,
      color: slate700,
    });
    drawPdfText(doc, 'Qty', colQtyRightX, headerY + 5.7, {
      font: 'InvoiceSans',
      style: 'bold',
      fontSize: 8,
      color: slate700,
      align: 'right',
    });
    drawPdfText(doc, 'Unit Price', colUnitRightX, headerY + 5.7, {
      font: 'InvoiceSans',
      style: 'bold',
      fontSize: 8,
      color: slate700,
      align: 'right',
    });
    drawPdfText(doc, 'Total Amount', colAmtRightX, headerY + 5.7, {
      font: 'InvoiceSans',
      style: 'bold',
      fontSize: 8,
      color: slate700,
      align: 'right',
    });
    return headerY + 8.5;
  };

  y = drawTableHeader(y);

  const lineItems = getInvoiceLineItems(invoice);

  for (const item of lineItems) {
    doc.setFont('InvoiceSans', 'normal');
    doc.setFontSize(9.2);
    const descLines = doc.splitTextToSize(item.description, colDescW) as string[];
    doc.setFontSize(7.8);
    const detailLines = item.details
      ? (doc.splitTextToSize(item.details, colDescW) as string[])
      : [];

    const rowHeight = Math.max(
      11,
      descLines.length * 4.4 + detailLines.length * 3.6 + 6
    );

    if (y + rowHeight > safeContentBottom) {
      doc.addPage();
      y = 18;
      y = drawTableHeader(y);
    }

    let lineY = y + 6;
    for (const dLine of descLines) {
      drawPdfText(doc, dLine, colDescX, lineY, {
        font: 'InvoiceSans',
        style: 'normal',
        fontSize: 9.2,
        color: slate900,
        maxWidthMm: colDescW,
      });
      lineY += 4.4;
    }
    for (const subLine of detailLines) {
      drawPdfText(doc, subLine, colDescX, lineY, {
        font: 'InvoiceSans',
        style: 'normal',
        fontSize: 7.8,
        color: slate500,
        maxWidthMm: colDescW,
      });
      lineY += 3.6;
    }

    const qtyDisplay = item.quantity != null ? String(item.quantity) : '—';
    const unitDisplay =
      item.unitPrice != null
        ? formatMoney(item.unitPrice, invoice.currency)
        : item.quantity != null
          ? formatMoney(roundCurrency(item.amount / item.quantity), invoice.currency)
          : '—';
    const amountDisplay = formatMoney(item.amount, invoice.currency);

    const amountBaseline = y + 6;
    drawPdfText(doc, qtyDisplay, colQtyRightX, amountBaseline, {
      font: 'InvoiceMono',
      style: 'normal',
      fontSize: 8.8,
      color: slate700,
      align: 'right',
    });

    if (unitDisplay === '—') {
      drawPdfText(doc, '—', colUnitRightX, amountBaseline, {
        font: 'InvoiceMono',
        style: 'normal',
        fontSize: 8.8,
        color: slate500,
        align: 'right',
      });
    } else {
      drawPdfMoney(doc, unitDisplay, colUnitRightX, amountBaseline, {
        align: 'right',
        fontSize: 8.8,
        bold: false,
        color: slate700,
      });
    }

    drawPdfMoney(doc, amountDisplay, colAmtRightX, amountBaseline, {
      align: 'right',
      fontSize: 9.2,
      bold: true,
      color: slate900,
    });

    y += rowHeight;
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.25);
    doc.line(margin, y, rightEdge, y);
  }

  y += 8;

  // --- SECTION 4: ATOMIC PAYMENT SUMMARY ---
  const summaryBlockH = 30;
  if (y + summaryBlockH > safeContentBottom) {
    doc.addPage();
    y = 20;
  }

  const sumLabelX = 122;
  drawPdfText(doc, 'Total Invoiced', sumLabelX, y, {
    font: 'InvoiceSans',
    style: 'normal',
    fontSize: 9.2,
    color: slate700,
  });
  drawPdfMoney(doc, formatMoney(invoice.totalAmount, invoice.currency), rightEdge, y, {
    align: 'right',
    fontSize: 9.2,
    bold: false,
    color: slate900,
  });

  y += 6.2;
  drawPdfText(doc, 'Previously Paid', sumLabelX, y, {
    font: 'InvoiceSans',
    style: 'normal',
    fontSize: 9.2,
    color: slate700,
  });
  drawPdfMoney(doc, formatMoney(paidAmount, invoice.currency), rightEdge, y, {
    align: 'right',
    fontSize: 9.2,
    bold: false,
    color: paidAmount > 0 ? [21, 128, 61] : slate700,
  });

  y += 5;
  doc.setDrawColor(brandRgb[0], brandRgb[1], brandRgb[2]);
  doc.setLineWidth(0.45);
  doc.line(sumLabelX, y, rightEdge, y);

  y += 6.5;
  drawPdfText(doc, 'Outstanding Balance', sumLabelX, y, {
    font: 'InvoiceSans',
    style: 'bold',
    fontSize: 10.5,
    color: slate900,
  });
  drawPdfMoney(doc, formatMoney(outstandingAmount, invoice.currency), rightEdge, y, {
    align: 'right',
    fontSize: 11,
    bold: true,
    color: outstandingAmount <= 0 ? [21, 128, 61] : slate900,
  });

  y += 12;

  // --- SECTION 5: PAYMENT INSTRUCTIONS & CONFIGURED ACCOUNTS ---
  const baseInstructions = (invoice.paymentInstructions || settings.paymentInstructions || '').trim();
  const refInstruction = `Please reference Invoice ${invoice.invoiceNumber} and Student ID ${invoice.studentId} on all transfers.`;
  const configuredMethods = buildConfiguredPaymentMethodLines(settings);

  doc.setFont('InvoiceSans', 'normal');
  doc.setFontSize(8.5);
  const instrLines = baseInstructions
    ? (doc.splitTextToSize(baseInstructions, contentWidth - 8) as string[])
    : [];
  const methodDisplayLines: string[] = [];
  for (const m of configuredMethods) {
    const lineText = m.detail ? `${m.label}: ${m.detail}` : m.label;
    const wrapped = doc.splitTextToSize(lineText, contentWidth - 12) as string[];
    methodDisplayLines.push(...wrapped);
  }

  const instrBoxHeight =
    14 +
    instrLines.length * 4 +
    4.5 +
    (methodDisplayLines.length > 0 ? 5 + methodDisplayLines.length * 3.8 : 0);

  if (y + instrBoxHeight > safeContentBottom) {
    doc.addPage();
    y = 20;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(borderLight[0], borderLight[1], borderLight[2]);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentWidth, instrBoxHeight, 1.5, 1.5, 'FD');

  let iy = y + 6.5;
  drawPdfText(doc, 'PAYMENT INSTRUCTIONS', margin + 4, iy, {
    font: 'InvoiceSans',
    style: 'bold',
    fontSize: 7.8,
    color: slate700,
  });
  iy += 4.8;

  for (const l of instrLines) {
    drawPdfText(doc, l, margin + 4, iy, {
      font: 'InvoiceSans',
      style: 'normal',
      fontSize: 8.5,
      color: slate700,
      maxWidthMm: contentWidth - 8,
    });
    iy += 4;
  }

  drawPdfText(doc, refInstruction, margin + 4, iy, {
    font: 'InvoiceSans',
    style: 'bold',
    fontSize: 8.3,
    color: slate900,
    maxWidthMm: contentWidth - 8,
  });
  iy += 4.8;

  if (methodDisplayLines.length > 0) {
    const hasExplicitDetails = configuredMethods.some((m) => Boolean(m.detail));
    if (hasExplicitDetails) {
      drawPdfText(doc, 'Accepted Payment Channels:', margin + 4, iy, {
        font: 'InvoiceSans',
        style: 'bold',
        fontSize: 8,
        color: slate500,
      });
      iy += 4;
      for (const mLine of methodDisplayLines) {
        drawPdfText(doc, mLine, margin + 6, iy, {
          font: 'InvoiceSans',
          style: 'normal',
          fontSize: 8.2,
          color: slate700,
          maxWidthMm: contentWidth - 10,
        });
        iy += 3.8;
      }
    } else {
      const joinedMethods = `Accepted Methods: ${configuredMethods.map((m) => m.label).join('  ·  ')}`;
      drawPdfText(doc, joinedMethods, margin + 4, iy, {
        font: 'InvoiceSans',
        style: 'normal',
        fontSize: 8.2,
        color: slate500,
        maxWidthMm: contentWidth - 8,
      });
    }
  }

  // --- SECTION 6: MINIMAL FOOTER & PAGE NUMBERS ON EVERY PAGE ---
  const totalPages = doc.getNumberOfPages();
  for (let pageIdx = 1; pageIdx <= totalPages; pageIdx += 1) {
    doc.setPage(pageIdx);
    const footerLineY = footerReserveTop;
    doc.setDrawColor(borderLight[0], borderLight[1], borderLight[2]);
    doc.setLineWidth(0.3);
    doc.line(margin, footerLineY, rightEdge, footerLineY);

    let fy = footerLineY + 5;
    drawPdfText(
      doc,
      settings.footerThankYouNote || `Thank you for choosing ${settings.agencyName}.`,
      margin,
      fy,
      {
        font: 'InvoiceSans',
        style: 'normal',
        fontSize: 8.2,
        color: slate700,
        maxWidthMm: totalPages > 1 ? 142 : contentWidth,
      }
    );

    if (totalPages > 1) {
      drawPdfText(doc, `Page ${pageIdx} of ${totalPages}`, rightEdge, fy, {
        font: 'InvoiceMono',
        style: 'normal',
        fontSize: 8,
        color: slate500,
        align: 'right',
      });
    }

    fy += 4.2;
    const footerContact = `${settings.agencyName}  ·  ${settings.contactEmail}  ·  ${settings.contactPhone}`;
    drawPdfText(doc, footerContact, margin, fy, {
      font: 'InvoiceSans',
      style: 'normal',
      fontSize: 7.6,
      color: slate500,
      maxWidthMm: contentWidth,
    });

    if (settings.termsAndConditions?.trim()) {
      fy += 4;
      doc.setFont('InvoiceSans', 'normal');
      doc.setFontSize(7.4);
      const termLines = (doc.splitTextToSize(
        `Terms: ${settings.termsAndConditions.trim()}`,
        contentWidth
      ) as string[]).slice(0, 2);
      for (const tl of termLines) {
        if (fy <= pageHeight - 6) {
          drawPdfText(doc, tl, margin, fy, {
            font: 'InvoiceSans',
            style: 'normal',
            fontSize: 7.4,
            color: slate500,
            maxWidthMm: contentWidth,
          });
          fy += 3.5;
        }
      }
    }
  }

  return doc;
}

export async function downloadInvoicePdf(
  invoice: Invoice,
  settings: AgencyFinancialSettings,
  paidAmount: number,
  outstandingAmount: number,
  computedStatus: string
) {
  const doc = await generateInvoicePdfDoc(
    invoice,
    settings,
    paidAmount,
    outstandingAmount,
    computedStatus
  );
  doc.save(`${invoice.invoiceNumber}.pdf`);
}

export async function generateReceiptPdfDoc(
  receipt: Receipt,
  settings: AgencyFinancialSettings
): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  await ensurePdfFonts(doc);

  const pageWidth = 210;
  const margin = 18;
  const rightEdge = pageWidth - margin;
  const contentWidth = pageWidth - margin * 2;
  const brandRgb = parseHexColor(settings.brandColor, [21, 128, 61]);
  const slate900: RgbColor = [15, 23, 42];
  const slate700: RgbColor = [51, 65, 85];
  const slate500: RgbColor = [100, 116, 139];

  doc.setFillColor(brandRgb[0], brandRgb[1], brandRgb[2]);
  doc.rect(0, 0, pageWidth, 1.4, 'F');

  let y = 16;

  // Header Logo
  const rasterized = await rasterizeLogoForPdf(settings.logoDataUrl);
  if (rasterized) {
    try {
      doc.addImage(rasterized.dataUrl, rasterized.format, margin, y, 12, 12);
    } catch {
      drawPdfHeaderMonogram(doc, margin, y, settings.agencyLogoText, brandRgb);
    }
  } else {
    drawPdfHeaderMonogram(doc, margin, y, settings.agencyLogoText, brandRgb);
  }

  const leftX = margin + 15.5;
  drawPdfText(doc, settings.agencyName, leftX, y + 4.3, {
    font: 'InvoiceSans',
    style: 'bold',
    fontSize: 13,
    color: slate900,
    maxWidthMm: 92,
  });
  drawPdfText(doc, settings.agencyAddress, leftX, y + 9, {
    font: 'InvoiceSans',
    style: 'normal',
    fontSize: 8.5,
    color: slate700,
    maxWidthMm: 92,
  });
  drawPdfText(
    doc,
    `${settings.contactEmail}  ·  ${settings.contactPhone}`,
    leftX,
    y + 13.3,
    {
      font: 'InvoiceSans',
      style: 'normal',
      fontSize: 8.2,
      color: slate500,
      maxWidthMm: 92,
    }
  );

  drawPdfText(
    doc,
    receipt.documentKind === 'External Acknowledgement'
      ? 'PAYMENT ACKNOWLEDGEMENT'
      : 'OFFICIAL RECEIPT',
    rightEdge,
    y + 4.8,
    {
      font: 'InvoiceSans',
      style: 'bold',
      fontSize: 13.5,
      color: [21, 128, 61],
      align: 'right',
    }
  );
  drawPdfText(doc, receipt.receiptNumber, rightEdge, y + 10.5, {
    font: 'InvoiceMono',
    style: 'bold',
    fontSize: 9.5,
    color: slate900,
    align: 'right',
  });

  y += 22;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(margin, y, rightEdge, y);
  y += 10;

  const rows: { label: string; value: string; isMoney?: boolean; highlight?: boolean }[] = [
    { label: 'Receipt Number', value: receipt.receiptNumber },
    { label: 'Receipt Date', value: formatShortDate(receipt.paymentDate) },
    { label: 'Student Name', value: receipt.studentName },
    { label: 'Student ID', value: receipt.studentId },
    { label: 'Destination Country', value: receipt.destinationCountry || 'General' },
    { label: 'Payment Description', value: receipt.paymentDescription },
    {
      label: 'Amount Received',
      value: formatMoney(receipt.amountReceived, receipt.currency),
      isMoney: true,
      highlight: true,
    },
    { label: 'Payment Method', value: receipt.paymentMethod },
    { label: 'Transaction Reference', value: receipt.transactionReference || '—' },
    { label: 'Payment Recipient', value: receipt.paymentRecipient },
    { label: 'Collection Mode', value: receipt.collectionMode },
    { label: 'Recorded By', value: receipt.receivedByName },
    {
      label: 'Remaining Balance',
      value: formatMoney(receipt.remainingBalanceAtIssue, receipt.currency),
      isMoney: true,
    },
  ];

  const labelColW = 58;
  const valColW = contentWidth - labelColW;

  for (const row of rows) {
    doc.setFont('InvoiceSans', 'normal');
    doc.setFontSize(9.2);
    const valLines = row.isMoney
      ? [row.value]
      : (doc.splitTextToSize(row.value, valColW - 6) as string[]);
    const rowH = Math.max(9, valLines.length * 4.4 + 4.6);

    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, labelColW, rowH, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, labelColW, rowH, 'S');
    doc.rect(margin + labelColW, y, valColW, rowH, 'S');

    drawPdfText(doc, row.label, margin + 3, y + 6, {
      font: 'InvoiceSans',
      style: 'bold',
      fontSize: 8.8,
      color: slate700,
    });

    if (row.isMoney) {
      drawPdfMoney(doc, row.value, margin + labelColW + 3, y + 6, {
        align: 'left',
        fontSize: row.highlight ? 10 : 9.2,
        bold: Boolean(row.highlight),
        color: row.highlight ? [21, 128, 61] : slate900,
      });
    } else {
      let vy = y + 6;
      for (const vl of valLines) {
        drawPdfText(doc, vl, margin + labelColW + 3, vy, {
          font: 'InvoiceSans',
          style: 'normal',
          fontSize: 9.2,
          color: slate900,
          maxWidthMm: valColW - 6,
        });
        vy += 4.4;
      }
    }
    y += rowH;
  }

  y += 22;
  doc.setDrawColor(148, 163, 184);
  doc.line(margin, y, margin + 60, y);
  drawPdfText(doc, 'Authorized Signature', margin, y + 5, {
    font: 'InvoiceSans',
    style: 'normal',
    fontSize: 8.8,
    color: slate700,
  });

  drawPdfText(
    doc,
    receipt.documentKind === 'External Acknowledgement'
      ? 'RECORDED (DIRECT TO PROVIDER)'
      : 'STATUS: PAID / CONFIRMED',
    rightEdge,
    y,
    {
      font: 'InvoiceSans',
      style: 'bold',
      fontSize: 8.8,
      color: [21, 128, 61],
      align: 'right',
    }
  );

  const footerY = 272;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, footerY, rightEdge, footerY);
  drawPdfText(
    doc,
    settings.footerThankYouNote || `Thank you for choosing ${settings.agencyName}.`,
    margin,
    footerY + 5.5,
    {
      font: 'InvoiceSans',
      style: 'normal',
      fontSize: 8.2,
      color: slate500,
    }
  );
  drawPdfText(
    doc,
    `${settings.agencyName}  ·  ${settings.contactEmail}  ·  ${settings.contactPhone}`,
    margin,
    footerY + 9.8,
    {
      font: 'InvoiceSans',
      style: 'normal',
      fontSize: 7.6,
      color: slate500,
    }
  );

  return doc;
}

export async function downloadReceiptPdf(
  receipt: Receipt,
  settings: AgencyFinancialSettings
) {
  const doc = await generateReceiptPdfDoc(receipt, settings);
  doc.save(`${receipt.receiptNumber}.pdf`);
}

