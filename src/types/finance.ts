export type SupportedCurrency = 'BDT' | 'GBP' | 'USD' | 'EUR' | 'CAD' | 'AUD';

export type PaymentTemplateCategory =
  | 'Document Payment'
  | 'Agency Service Charge'
  | 'External Payment';

export type PaymentRecipient =
  | 'Consultancy / Agency'
  | 'University'
  | 'Embassy / Government'
  | 'Insurance Provider'
  | 'Accommodation Provider'
  | 'Other Third Party';

export type CollectionMode =
  | 'Collected by Agency'
  | 'Paid Directly by Student to Provider';

export type PaymentMethod =
  | 'Cash'
  | 'Bank Transfer'
  | 'bKash'
  | 'Nagad'
  | 'Card'
  | 'Other';

export type PaymentAmountType = 'Fixed' | 'Variable';

export type PaymentItemStatus =
  | 'Upcoming'
  | 'Due'
  | 'Partially Paid'
  | 'Paid'
  | 'Overdue'
  | 'Waived'
  | 'Refunded'
  | 'Cancelled';

export interface PaymentAccountDetails {
  bankTransfer?: string;
  bkash?: string;
  nagad?: string;
  card?: string;
  cash?: string;
  other?: string;
}

export interface AgencyFinancialSettings {
  agencyId: string;
  agencyName: string;
  agencyLogoText: string;
  logoDataUrl?: string;
  logoMimeType?: string;
  brandColor?: string;
  agencyAddress: string;
  contactEmail: string;
  contactPhone: string;
  defaultCurrency: SupportedCurrency;
  invoicePrefix: string;
  receiptPrefix: string;
  paymentInstructions: string;
  paymentAccountDetails?: PaymentAccountDetails;
  footerThankYouNote: string;
  termsAndConditions?: string;
  enabledPaymentMethods: PaymentMethod[];
  updatedAt: string;
}

export interface PaymentCategoryConfig {
  id: string;
  agencyId: string;
  name: string;
  groupType: PaymentTemplateCategory;
  active: boolean;
}

export interface PaymentTemplateItem {
  id: string;
  templateId: string;
  agencyId: string;
  itemName: string;
  description: string;
  amount: number;
  currency: SupportedCurrency;
  paymentType: PaymentAmountType;
  paymentRecipient: PaymentRecipient;
  collectionMode: CollectionMode;
  suggestedStage: string;
  dueDateRule: string; // e.g. "Immediate", "+7 days", "+14 days", "+30 days", "Before Visa"
  sortOrder: number;
}

export interface PaymentTemplate {
  id: string;
  agencyId: string;
  name: string;
  destinationCountry: string;
  category: PaymentTemplateCategory;
  description: string;
  active: boolean;
  items: PaymentTemplateItem[];
  createdAt: string;
  updatedAt: string;
}

export interface StudentPaymentPlan {
  id: string;
  agencyId: string;
  studentId: string;
  applicationId?: string;
  destinationCountry: string;
  planTitle: string;
  appliedTemplateSnapshots: {
    templateId: string;
    templateName: string;
    category: PaymentTemplateCategory;
    capturedAt: string;
  }[];
  notes?: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentPaymentItem {
  id: string;
  agencyId: string;
  planId: string;
  studentId: string;
  applicationId?: string;
  destinationCountry: string;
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
  dueDate: string; // YYYY-MM-DD
  cancelled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentTransaction {
  id: string;
  agencyId: string;
  paymentItemId: string;
  planId: string;
  studentId: string;
  invoiceId?: string;
  amount: number;
  currency: SupportedCurrency;
  originalAmount?: number;
  originalCurrency?: SupportedCurrency;
  exchangeRate?: number;
  conversionDate?: string;
  paymentDate: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  paymentRecipient: PaymentRecipient;
  collectionMode: CollectionMode;
  referenceNumber: string;
  receivedById: string;
  receivedByName: string;
  proofAttachmentName?: string;
  notes?: string;
  idempotencyKey?: string;
  createdAt: string;
}

export type AdjustmentType = 'Discount' | 'Waiver' | 'Refund' | 'Correction';

export interface PaymentAdjustment {
  id: string;
  agencyId: string;
  paymentItemId: string;
  studentId: string;
  transactionId?: string;
  adjustmentType: AdjustmentType;
  amount: number;
  currency: SupportedCurrency;
  reason: string;
  approvedById: string;
  approvedByName: string;
  createdAt: string;
}

export interface InvoiceLineItem {
  id?: string;
  description: string;
  details?: string;
  quantity?: number;
  unitPrice?: number;
  amount: number;
  paymentItemId?: string;
}

export interface Invoice {
  id: string;
  agencyId: string;
  invoiceNumber: string;
  studentId: string;
  studentName: string;
  destinationCountry: string;
  planId?: string;
  paymentItemId?: string;
  paymentItemIds?: string[];
  paymentDescription: string;
  items?: InvoiceLineItem[];
  totalAmount: number;
  currency: SupportedCurrency;
  issueDate: string;
  dueDate: string;
  paymentInstructions: string;
  voided: boolean;
  createdById: string;
  createdByName: string;
  createdAt: string;
}

export interface Receipt {
  id: string;
  agencyId: string;
  receiptNumber: string;
  documentKind: 'Receipt' | 'External Acknowledgement';
  transactionId: string;
  invoiceId?: string;
  paymentItemId: string;
  studentId: string;
  studentName: string;
  destinationCountry: string;
  paymentDescription: string;
  amountReceived: number;
  currency: SupportedCurrency;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  transactionReference: string;
  paymentRecipient: PaymentRecipient;
  collectionMode: CollectionMode;
  receivedByName: string;
  remainingBalanceAtIssue: number;
  createdAt: string;
}

export interface PaymentReminder {
  id: string;
  agencyId: string;
  paymentItemId: string;
  studentId: string;
  channel: 'Email' | 'WhatsApp' | 'Phone Call' | 'Task Linked';
  note: string;
  linkedTaskId?: string;
  sentByName: string;
  createdAt: string;
}

export interface FinancialAuditLog {
  id: string;
  agencyId: string;
  actorId: string;
  actorName: string;
  entityType:
    | 'template'
    | 'plan'
    | 'payment_item'
    | 'transaction'
    | 'adjustment'
    | 'invoice'
    | 'receipt'
    | 'reminder'
    | 'commission'
    | 'settings';
  entityId: string;
  studentId?: string;
  action: string;
  details: string;
  createdAt: string;
}

export type CommissionStatus =
  | 'Pending'
  | 'Invoiced'
  | 'Partially Received'
  | 'Received';

export type PartnerPayoutStatus = 'Pending' | 'Paid' | 'Not Applicable';

export interface UniversityCommissionRecord {
  id: string;
  agencyId: string;
  applicationId?: string;
  studentId: string;
  studentName: string;
  university: string;
  country: string;
  intake: string;
  currency: SupportedCurrency;
  tuitionFeeAmount: number;
  commissionRatePct: number;
  expectedCommissionAmount: number;
  receivedAmount: number;
  status: CommissionStatus;
  expectedDate: string;
  receivedDate?: string;
  partnerName?: string;
  partnerPayoutAmount: number;
  partnerPayoutStatus: PartnerPayoutStatus;
  notes?: string;
  updatedAt: string;
}

export interface FinanceStatePayload {
  agencySettings: AgencyFinancialSettings;
  categories: PaymentCategoryConfig[];
  templates: PaymentTemplate[];
  plans: StudentPaymentPlan[];
  items: StudentPaymentItem[];
  transactions: PaymentTransaction[];
  adjustments: PaymentAdjustment[];
  invoices: Invoice[];
  receipts: Receipt[];
  reminders: PaymentReminder[];
  commissions: UniversityCommissionRecord[];
  auditLogs: FinancialAuditLog[];
}
