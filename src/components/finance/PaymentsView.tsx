import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellPlus,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileText,
  Lock,
  Plus,
  ReceiptText,
  Search,
  Settings2,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useFinance } from '../../context/FinanceContext';
import { CountrySelector } from '../CountrySelector';
import {
  CollectionMode,
  Invoice,
  PaymentAccountDetails,
  PaymentAmountType,
  PaymentMethod,
  PaymentRecipient,
  PaymentTemplate,
  PaymentTemplateCategory,
  Receipt,
  StudentPaymentItem,
  SupportedCurrency,
  UniversityCommissionRecord,
} from '../../types/finance';
import {
  computeInvoiceFinancials,
  computePaymentItemMetrics,
  downloadInvoicePdf,
  downloadReceiptPdf,
  formatMoney,
  getPaymentStatusTone,
  SUPPORTED_CURRENCIES,
} from '../../utils/financeRules';
import { formatDateTime, formatShortDate, getTodayISO } from '../../utils/crmRules';
import { StatusText } from '../StatusText';
import { CreatePaymentPlanModal } from './CreatePaymentPlanModal';
import { RecordPaymentModal } from './RecordPaymentModal';
import { FinancialDocumentModal } from './FinancialDocumentModal';
import { CommissionModal } from './CommissionModal';
import { CreateInvoiceModal } from './CreateInvoiceModal';

export type PaymentsSubSection =
  | 'overview'
  | 'templates'
  | 'students'
  | 'transactions'
  | 'due-overdue'
  | 'invoices-receipts'
  | 'reports';

interface PaymentsViewProps {
  onOpenStudentPayments: (studentId: string) => void;
  onOpenStudent: (studentId: string) => void;
}

const SUB_SECTIONS: { key: PaymentsSubSection; label: string }[] = [
  { key: 'overview', label: 'Payment Overview' },
  { key: 'templates', label: 'Payment Templates' },
  { key: 'students', label: 'Student Payments' },
  { key: 'transactions', label: 'All Transactions' },
  { key: 'due-overdue', label: 'Payment Due & Overdue' },
  { key: 'invoices-receipts', label: 'Invoices & Receipts' },
  { key: 'reports', label: 'Financial Reports' },
];

const TEMPLATE_CATEGORIES: PaymentTemplateCategory[] = [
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

const ALL_PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'Bank Transfer',
  'bKash',
  'Nagad',
  'Card',
  'Other',
];

export function PaymentsView({
  onOpenStudentPayments,
  onOpenStudent,
}: PaymentsViewProps) {
  const { state, currentUser, permissions, createTask } = useWorkspace();
  const {
    finance,
    loading,
    error,
    activeAgencyId,
    setActiveAgencyId,
    refreshFinance,
    savePaymentTemplate,
    duplicatePaymentTemplate,
    toggleTemplateActive,
    createPaymentReminder,
    updateAgencyFinancialSettings,
  } = useFinance();

  const [subSection, setSubSection] = useState<PaymentsSubSection>('overview');

  // Shared modals
  const [planStudentId, setPlanStudentId] = useState<string | null>(null);
  const [paymentModal, setPaymentModal] = useState<{
    item: StudentPaymentItem;
    studentName: string;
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
  const [commissionModal, setCommissionModal] = useState<{
    open: boolean;
    existing?: UniversityCommissionRecord;
  }>({ open: false });
  const [showCreateInvoiceModal, setShowCreateInvoiceModal] = useState(false);

  // Overview Filters
  const [overviewCurrency, setOverviewCurrency] = useState<SupportedCurrency>('BDT');
  const [overviewCountry, setOverviewCountry] = useState<string>('all');

  // Template Filters & Editor State
  const [tplCategoryTab, setTplCategoryTab] = useState<'all' | PaymentTemplateCategory>('all');
  const [tplCountryFilter, setTplCountryFilter] = useState<string>('all');
  const [tplSearch, setTplSearch] = useState('');
  const [editingTemplate, setEditingTemplate] = useState<{
    open: boolean;
    id?: string;
    name: string;
    destinationCountry: string;
    category: PaymentTemplateCategory;
    description: string;
    active: boolean;
    items: {
      itemName: string;
      description: string;
      amount: number;
      currency: SupportedCurrency;
      paymentType: PaymentAmountType;
      paymentRecipient: PaymentRecipient;
      collectionMode: CollectionMode;
      suggestedStage: string;
      dueDateRule: string;
      sortOrder: number;
    }[];
  } | null>(null);

  // Student Payments Filter
  const [studentSearch, setStudentSearch] = useState('');

  // Transactions Filter
  const [txSearch, setTxSearch] = useState('');
  const [txMethodFilter, setTxMethodFilter] = useState<string>('all');
  const [txModeFilter, setTxModeFilter] = useState<string>('all');

  // Due & Overdue Filter
  const [dueStatusFilter, setDueStatusFilter] = useState<string>('actionable');
  const [dueCountryFilter, setDueCountryFilter] = useState<string>('all');
  const [dueCounsellorFilter, setDueCounsellorFilter] = useState<string>('all');
  const [taskFeedback, setTaskFeedback] = useState<string | null>(null);

  // Invoices & Receipts Filter
  const [docSearch, setDocSearch] = useState('');
  const [docKindFilter, setDocKindFilter] = useState<'all' | 'invoices' | 'receipts'>('all');

  // Financial Reports Sub-tabs
  const [reportsSubTab, setReportsSubTab] = useState<'summary' | 'commissions' | 'settings'>(
    'summary'
  );
  const [settingsForm, setSettingsForm] = useState<{
    agencyName: string;
    agencyLogoText: string;
    brandColor: string;
    agencyAddress: string;
    contactEmail: string;
    contactPhone: string;
    defaultCurrency: SupportedCurrency;
    invoicePrefix: string;
    receiptPrefix: string;
    paymentInstructions: string;
    paymentAccountDetails: PaymentAccountDetails;
    footerThankYouNote: string;
    termsAndConditions: string;
    enabledPaymentMethods: PaymentMethod[];
  } | null>(null);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const today = getTodayISO();

  useEffect(() => {
    if (!finance) return;
    setSettingsForm({
      agencyName: finance.agencySettings.agencyName,
      agencyLogoText: finance.agencySettings.agencyLogoText,
      brandColor: finance.agencySettings.brandColor || '#1D4ED8',
      agencyAddress: finance.agencySettings.agencyAddress,
      contactEmail: finance.agencySettings.contactEmail,
      contactPhone: finance.agencySettings.contactPhone,
      defaultCurrency: finance.agencySettings.defaultCurrency,
      invoicePrefix: finance.agencySettings.invoicePrefix,
      receiptPrefix: finance.agencySettings.receiptPrefix,
      paymentInstructions: finance.agencySettings.paymentInstructions,
      paymentAccountDetails: finance.agencySettings.paymentAccountDetails || {},
      footerThankYouNote: finance.agencySettings.footerThankYouNote,
      termsAndConditions: finance.agencySettings.termsAndConditions || '',
      enabledPaymentMethods: finance.agencySettings.enabledPaymentMethods,
    });
  }, [finance?.agencySettings]);

  const itemsWithMetrics = useMemo(() => {
    if (!finance) return [];
    return finance.items.map((item) => {
      const student = state.students.find((s) => s.id === item.studentId);
      const metrics = computePaymentItemMetrics(
        item,
        finance.transactions,
        finance.adjustments,
        today
      );
      return {
        item,
        student,
        studentName: student?.fullName || item.studentId,
        metrics,
      };
    });
  }, [finance, state.students, today]);

  const availableCurrencies = useMemo(() => {
    if (!finance) return SUPPORTED_CURRENCIES;
    const set = new Set<SupportedCurrency>();
    for (const it of finance.items) set.add(it.currency);
    if (set.size === 0) set.add(finance.agencySettings.defaultCurrency);
    return Array.from(set);
  }, [finance]);

  const activeOverviewCurrency = availableCurrencies.includes(overviewCurrency)
    ? overviewCurrency
    : availableCurrencies[0] || 'BDT';

  // Overview KPIs (strictly single-currency & excludes third-party direct payments from agency revenue)
  const overviewStats = useMemo(() => {
    const filtered = itemsWithMetrics.filter(({ item }) => {
      if (item.cancelled) return false;
      if (item.currency !== activeOverviewCurrency) return false;
      if (overviewCountry !== 'all' && item.destinationCountry !== overviewCountry) return false;
      return true;
    });

    let totalExpected = 0;
    let totalCollected = 0;
    let totalOutstanding = 0;
    let totalOverdue = 0;
    let agencyRevenue = 0;
    let thirdPartyCollected = 0;
    const outstandingStudents = new Set<string>();
    const overdueStudents = new Set<string>();

    const statusCounts: Record<string, number> = {
      Paid: 0,
      'Partially Paid': 0,
      Overdue: 0,
      Due: 0,
      Upcoming: 0,
    };

    const byCountry = new Map<
      string,
      { expected: number; collected: number; outstanding: number }
    >();

    for (const { item, metrics } of filtered) {
      totalExpected += metrics.netExpected;
      totalCollected += metrics.netCollected;
      totalOutstanding += metrics.outstandingBalance;
      if (metrics.isOverdue) {
        totalOverdue += metrics.outstandingBalance;
        overdueStudents.add(item.studentId);
      }
      if (metrics.outstandingBalance > 0) {
        outstandingStudents.add(item.studentId);
      }

      // Agency Revenue excludes external / third-party payments
      if (
        item.paymentRecipient === 'Consultancy / Agency' &&
        item.collectionMode === 'Collected by Agency'
      ) {
        agencyRevenue += metrics.netCollected;
      } else {
        thirdPartyCollected += metrics.netCollected;
      }

      if (statusCounts[metrics.status] !== undefined) {
        statusCounts[metrics.status] += 1;
      }

      const cBucket = byCountry.get(item.destinationCountry) || {
        expected: 0,
        collected: 0,
        outstanding: 0,
      };
      cBucket.expected += metrics.netExpected;
      cBucket.collected += metrics.netCollected;
      cBucket.outstanding += metrics.outstandingBalance;
      byCountry.set(item.destinationCountry, cBucket);
    }

    return {
      totalExpected,
      totalCollected,
      totalOutstanding,
      totalOverdue,
      agencyRevenue,
      thirdPartyCollected,
      outstandingStudentsCount: outstandingStudents.size,
      overdueStudentsCount: overdueStudents.size,
      statusCounts,
      byCountry: Array.from(byCountry.entries()),
    };
  }, [itemsWithMetrics, activeOverviewCurrency, overviewCountry]);

  // All distinct countries
  const allCountries = useMemo(() => {
    const set = new Set<string>(state.organization.targetDestinations);
    if (finance) {
      finance.templates.forEach((t) => set.add(t.destinationCountry));
      finance.items.forEach((i) => set.add(i.destinationCountry));
    }
    return Array.from(set).sort();
  }, [state.organization.targetDestinations, finance]);

  if (!permissions.canViewFinancials) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 flex items-start gap-4 max-w-2xl">
        <Lock className="w-6 h-6 text-slate-500 shrink-0 mt-0.5" />
        <div className="space-y-2">
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Financial &amp; Payment Module Restricted
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Your active role ({state.roles.find((r) => r.key === currentUser.role)?.name}) does not have financial access enabled. Switch to Super Admin or Administrator, or update role permissions in Settings to access Payments.
          </p>
        </div>
      </div>
    );
  }

  if (loading && !finance) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
        Loading financial &amp; payment workspace...
      </div>
    );
  }

  if (error || !finance) {
    return (
      <div className="bg-white border border-red-200 rounded-lg p-8 space-y-3">
        <h2 className="font-display text-base font-semibold text-red-800">
          Unable to load financial workspace
        </h2>
        <p className="text-xs text-red-700">{error || 'Financial API unavailable.'}</p>
        <button
          type="button"
          onClick={refreshFinance}
          className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  const openTemplateEditor = (tpl?: PaymentTemplate) => {
    if (tpl) {
      setEditingTemplate({
        open: true,
        id: tpl.id,
        name: tpl.name,
        destinationCountry: tpl.destinationCountry,
        category: tpl.category,
        description: tpl.description,
        active: tpl.active,
        items: tpl.items.map((it) => ({
          itemName: it.itemName,
          description: it.description,
          amount: it.amount,
          currency: it.currency,
          paymentType: it.paymentType,
          paymentRecipient: it.paymentRecipient,
          collectionMode: it.collectionMode,
          suggestedStage: it.suggestedStage,
          dueDateRule: it.dueDateRule,
          sortOrder: it.sortOrder,
        })),
      });
    } else {
      setEditingTemplate({
        open: true,
        name: '',
        destinationCountry: 'United Kingdom',
        category:
          tplCategoryTab === 'all' ? 'Document Payment' : tplCategoryTab,
        description: '',
        active: true,
        items: [
          {
            itemName: '',
            description: '',
            amount: 0,
            currency: finance.agencySettings.defaultCurrency,
            paymentType: 'Fixed',
            paymentRecipient: 'Consultancy / Agency',
            collectionMode: 'Collected by Agency',
            suggestedStage: 'Application Prep',
            dueDateRule: '+14 days',
            sortOrder: 1,
          },
        ],
      });
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTemplate) return;
    if (!editingTemplate.name.trim() || editingTemplate.items.length === 0) return;
    await savePaymentTemplate({
      id: editingTemplate.id,
      name: editingTemplate.name,
      destinationCountry: editingTemplate.destinationCountry,
      category: editingTemplate.category,
      description: editingTemplate.description,
      active: editingTemplate.active,
      items: editingTemplate.items,
    });
    setEditingTemplate(null);
  };

  const handleCreateOverdueTask = async (entry: {
    item: StudentPaymentItem;
    studentName: string;
    metrics: ReturnType<typeof computePaymentItemMetrics>;
  }) => {
    const stu = state.students.find((s) => s.id === entry.item.studentId);
    const title = `Follow up payment: ${entry.item.itemName} (${formatMoney(entry.metrics.outstandingBalance, entry.item.currency)})`;
    createTask({
      title,
      description: `Student: ${entry.studentName} (${entry.item.studentId}). Due ${formatShortDate(entry.item.dueDate)}.`,
      studentId: entry.item.studentId,
      applicationId: entry.item.applicationId,
      assignedToId: stu?.assignedCounsellorId || currentUser.id,
      dueDate: today,
      priority: entry.metrics.isOverdue ? 'High' : 'Medium',
    });
    await createPaymentReminder({
      paymentItemId: entry.item.id,
      studentId: entry.item.studentId,
      channel: 'Task Linked',
      note: `Created follow-up task: ${title}`,
    });
    setTaskFeedback(`Follow-up task added to Tasks & Reminders for ${entry.studentName}.`);
    setTimeout(() => setTaskFeedback(null), 4000);
  };

  const openInvoiceDoc = (inv: Invoice) => {
    const fin = computeInvoiceFinancials(
      inv,
      finance.items,
      finance.transactions,
      finance.adjustments,
      today
    );
    setPreviewDoc({
      kind: 'invoice',
      invoice: inv,
      paidAmount: fin.paidAmount,
      outstandingAmount: fin.outstandingAmount,
      statusLabel: fin.statusLabel,
    });
  };

  // Filtered lists per tab
  const filteredTemplates = finance.templates.filter((t) => {
    if (tplCategoryTab !== 'all' && t.category !== tplCategoryTab) return false;
    if (tplCountryFilter !== 'all' && t.destinationCountry !== tplCountryFilter) return false;
    if (tplSearch.trim()) {
      const q = tplSearch.trim().toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.destinationCountry.toLowerCase().includes(q) ||
        t.items.some((i) => i.itemName.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const filteredTransactions = finance.transactions.filter((tx) => {
    if (txMethodFilter !== 'all' && tx.paymentMethod !== txMethodFilter) return false;
    if (txModeFilter !== 'all' && tx.collectionMode !== txModeFilter) return false;
    if (txSearch.trim()) {
      const q = txSearch.trim().toLowerCase();
      const stu = state.students.find((s) => s.id === tx.studentId);
      const item = finance.items.find((i) => i.id === tx.paymentItemId);
      return (
        tx.studentId.toLowerCase().includes(q) ||
        (stu?.fullName.toLowerCase().includes(q) ?? false) ||
        (item?.itemName.toLowerCase().includes(q) ?? false) ||
        tx.referenceNumber.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const dueOverdueRows = itemsWithMetrics
    .filter(({ item, student, metrics }) => {
      if (item.cancelled) return false;
      if (dueCountryFilter !== 'all' && item.destinationCountry !== dueCountryFilter) return false;
      if (
        dueCounsellorFilter !== 'all' &&
        student?.assignedCounsellorId !== dueCounsellorFilter
      ) {
        return false;
      }
      if (dueStatusFilter === 'actionable') {
        return (
          metrics.status === 'Overdue' ||
          metrics.status === 'Due' ||
          metrics.status === 'Partially Paid' ||
          metrics.status === 'Upcoming'
        );
      }
      if (dueStatusFilter === 'today') return item.dueDate === today && metrics.outstandingBalance > 0;
      if (dueStatusFilter !== 'all') return metrics.status === dueStatusFilter;
      return true;
    })
    .sort((a, b) => a.item.dueDate.localeCompare(b.item.dueDate));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Financial &amp; Payment Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Country-based fee templates, student payment schedules, sequential invoices &amp; receipts, overdue tracking, and commissions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {state.students.length > 0 && (
            <button
              type="button"
              onClick={() => setPlanStudentId(state.students[0].id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Student Payment Plan</span>
            </button>
          )}
        </div>
      </div>

      {/* Section Sub-Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-full">
        {SUB_SECTIONS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setSubSection(tab.key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subSection === tab.key
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. PAYMENT OVERVIEW */}
      {subSection === 'overview' && (
        <div className="space-y-6">
          {/* Currency & Country Scope Selector */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-600">
              Showing metrics in <span className="font-mono font-semibold text-slate-900">{activeOverviewCurrency}</span> — currencies are strictly isolated and never summed together unlabelled.
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={activeOverviewCurrency}
                onChange={(e) => setOverviewCurrency(e.target.value as SupportedCurrency)}
                aria-label="Filter overview by currency"
                className="px-3 py-1.5 text-xs font-mono font-medium bg-white border border-slate-200 rounded-md"
              >
                {availableCurrencies.map((c) => (
                  <option key={c} value={c}>
                    Currency: {c}
                  </option>
                ))}
              </select>
              <select
                value={overviewCountry}
                onChange={(e) => setOverviewCountry(e.target.value)}
                aria-label="Filter overview by country"
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
              >
                <option value="all">All Countries</option>
                {allCountries.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Primary Financial KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Total Expected ({activeOverviewCurrency})</div>
              <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatMoney(overviewStats.totalExpected, activeOverviewCurrency)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overviewStats.outstandingStudentsCount} student(s) with open balance
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Agency Revenue Collected</div>
              <div className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {formatMoney(overviewStats.agencyRevenue, activeOverviewCurrency)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Excludes third-party direct funds ({formatMoney(overviewStats.thirdPartyCollected, activeOverviewCurrency)})
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Outstanding Balance</div>
              <div className="mt-2 font-mono text-2xl font-bold text-blue-700 tabular-nums">
                {formatMoney(overviewStats.totalOutstanding, activeOverviewCurrency)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Total collected all modes: {formatMoney(overviewStats.totalCollected, activeOverviewCurrency)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">Total Overdue</div>
              <div className="mt-2 font-mono text-2xl font-bold text-red-700 tabular-nums">
                {formatMoney(overviewStats.totalOverdue, activeOverviewCurrency)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overviewStats.overdueStudentsCount} student(s) overdue
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Country-Wise Overview */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Country-Wise Breakdown ({activeOverviewCurrency})
                </h2>
              </div>
              {overviewStats.byCountry.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No scheduled fees in {activeOverviewCurrency}. Switch currency above to inspect other countries.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Destination Country</th>
                      <th className="py-2.5 px-4 text-right">Expected</th>
                      <th className="py-2.5 px-4 text-right">Collected</th>
                      <th className="py-2.5 px-4 text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overviewStats.byCountry.map(([country, vals]) => (
                      <tr key={country}>
                        <td className="py-3 px-4 font-medium text-slate-900">{country}</td>
                        <td className="py-3 px-4 text-right font-mono">
                          {formatMoney(vals.expected, activeOverviewCurrency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-700">
                          {formatMoney(vals.collected, activeOverviewCurrency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold">
                          {formatMoney(vals.outstanding, activeOverviewCurrency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Status Distribution & Recent Transactions */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Payment Status Distribution ({activeOverviewCurrency})
              </h2>
              <div className="space-y-2.5 text-xs">
                {Object.entries(overviewStats.statusCounts).map(([label, cnt]) => {
                  const total = Math.max(
                    1,
                    Object.values(overviewStats.statusCounts).reduce((a, b) => a + b, 0)
                  );
                  const pct = Math.round((cnt / total) * 100);
                  return (
                    <div key={label} className="space-y-1">
                      <div className="flex justify-between">
                        <span className="font-medium text-slate-700">{label}</span>
                        <span className="font-mono text-slate-500">
                          {cnt} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            label === 'Paid'
                              ? 'bg-emerald-600'
                              : label === 'Overdue'
                                ? 'bg-red-600'
                                : label === 'Partially Paid' || label === 'Due'
                                  ? 'bg-amber-500'
                                  : 'bg-blue-600'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Overdue Attention List + Recent Receipts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Upcoming &amp; Overdue Attention
                </h2>
                <button
                  type="button"
                  onClick={() => setSubSection('due-overdue')}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  Open Full Queue →
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {itemsWithMetrics
                  .filter((r) => !r.item.cancelled && r.metrics.outstandingBalance > 0)
                  .slice(0, 5)
                  .map(({ item, studentName, metrics }) => (
                    <div
                      key={item.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => onOpenStudentPayments(item.studentId)}
                          className="font-semibold text-slate-900 hover:text-blue-700 text-left"
                        >
                          {studentName}
                        </button>
                        <div className="text-slate-500 mt-0.5">
                          {item.itemName} · Due {formatShortDate(item.dueDate)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <div className="font-mono font-semibold text-slate-900">
                            {formatMoney(metrics.outstandingBalance, item.currency)}
                          </div>
                          <StatusText
                            label={metrics.status}
                            tone={getPaymentStatusTone(metrics.status)}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setPaymentModal({
                              item,
                              studentName,
                              initialMode: 'collect',
                            })
                          }
                          className="px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 rounded hover:bg-blue-800"
                        >
                          Collect
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Recent Receipts &amp; Acknowledgements
                </h2>
                <button
                  type="button"
                  onClick={() => setSubSection('invoices-receipts')}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  All Documents →
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {finance.receipts.slice(0, 5).map((rec) => (
                  <div
                    key={rec.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-mono font-semibold text-slate-900">
                        {rec.receiptNumber}{' '}
                        <span className="font-sans font-normal text-slate-500">
                          · {rec.studentName}
                        </span>
                      </div>
                      <div className="text-slate-500 mt-0.5">
                        {rec.paymentDescription} · {rec.paymentMethod}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono font-semibold text-emerald-700">
                        {formatMoney(rec.amountReceived, rec.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ kind: 'receipt', receipt: rec })}
                        className="text-blue-700 font-medium hover:underline"
                      >
                        View
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. PAYMENT TEMPLATES */}
      {subSection === 'templates' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', ...TEMPLATE_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTplCategoryTab(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                    tplCategoryTab === cat
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat === 'all' ? 'All Categories' : cat}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tplSearch}
                  onChange={(e) => setTplSearch(e.target.value)}
                  placeholder="Search template or fee..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md"
                />
              </div>
              <select
                value={tplCountryFilter}
                onChange={(e) => setTplCountryFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
              >
                <option value="all">All Countries</option>
                {allCountries.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => openTemplateEditor()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Payment Template</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-sm font-semibold text-slate-900">
                          {tpl.name}
                        </h3>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {tpl.destinationCountry} · {tpl.category}
                      </div>
                    </div>
                    <StatusText
                      label={tpl.active ? 'Active' : 'Inactive'}
                      tone={tpl.active ? 'success' : 'neutral'}
                    />
                  </div>
                  <p className="text-xs text-slate-600">{tpl.description}</p>

                  <div className="border-t border-slate-100 pt-3 space-y-2">
                    {tpl.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 truncate">
                            {item.itemName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {item.paymentRecipient} · {item.collectionMode} · {item.dueDateRule}
                          </div>
                        </div>
                        <div className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {formatMoney(item.amount, item.currency)} ({item.paymentType})
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-400">
                    {tpl.items.length} fee item(s) · Snapshot-safe
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => openTemplateEditor(tpl)}
                      className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicatePaymentTemplate(tpl.id)}
                      className="inline-flex items-center gap-1 font-medium text-slate-600 hover:underline"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Duplicate</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleTemplateActive(tpl.id, !tpl.active)}
                      className="font-medium text-slate-600 hover:underline"
                    >
                      {tpl.active ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. STUDENT PAYMENTS */}
      {subSection === 'students' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search student name, ID, or target country..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <span className="text-xs text-slate-500">
              {state.students.length} student profiles connected
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Destination</th>
                    <th className="py-3 px-4">Active Plans &amp; Items</th>
                    <th className="py-3 px-4">Totals by Currency (Expected / Paid / Balance)</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.students
                    .filter((s) => {
                      if (!studentSearch.trim()) return true;
                      const q = studentSearch.trim().toLowerCase();
                      return (
                        s.fullName.toLowerCase().includes(q) ||
                        s.id.toLowerCase().includes(q) ||
                        s.targetCountries.some((c) => c.toLowerCase().includes(q))
                      );
                    })
                    .map((student) => {
                      const sItems = itemsWithMetrics.filter(
                        (r) => r.item.studentId === student.id && !r.item.cancelled
                      );
                      const curMap = new Map<
                        SupportedCurrency,
                        { exp: number; paid: number; bal: number }
                      >();
                      let hasOverdue = false;
                      for (const { item, metrics } of sItems) {
                        if (metrics.isOverdue) hasOverdue = true;
                        const entry = curMap.get(item.currency) || {
                          exp: 0,
                          paid: 0,
                          bal: 0,
                        };
                        entry.exp += metrics.netExpected;
                        entry.paid += metrics.netCollected;
                        entry.bal += metrics.outstandingBalance;
                        curMap.set(item.currency, entry);
                      }
                      const curEntries = Array.from(curMap.entries());
                      const allPaid =
                        sItems.length > 0 && curEntries.every(([, v]) => v.bal <= 0);
                      return (
                        <tr key={student.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 text-sm">
                              {student.fullName}
                            </div>
                            <div className="font-mono text-slate-500">{student.id}</div>
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            {student.targetCountries.join(', ') || '—'}
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {sItems.length} scheduled item(s)
                          </td>
                          <td className="py-3 px-4">
                            {curEntries.length === 0 ? (
                              <span className="text-slate-400">No payment plan</span>
                            ) : (
                              <div className="space-y-1">
                                {curEntries.map(([cur, v]) => (
                                  <div key={cur} className="font-mono">
                                    <span className="font-semibold text-slate-700">{cur}:</span>{' '}
                                    {formatMoney(v.exp, cur)} /{' '}
                                    <span className="text-emerald-700">
                                      {formatMoney(v.paid, cur)}
                                    </span>{' '}
                                    /{' '}
                                    <span className="font-semibold text-slate-900">
                                      {formatMoney(v.bal, cur)} due
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {sItems.length === 0 ? (
                              <StatusText label="No Plan" tone="neutral" />
                            ) : hasOverdue ? (
                              <StatusText label="Overdue" tone="danger" showIcon />
                            ) : allPaid ? (
                              <StatusText label="Settled" tone="success" showIcon />
                            ) : (
                              <StatusText label="Active Balance" tone="warning" />
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2.5">
                            <button
                              type="button"
                              onClick={() => setPlanStudentId(student.id)}
                              className="font-medium text-slate-700 hover:underline"
                            >
                              + Plan
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenStudentPayments(student.id)}
                              className="font-medium text-blue-700 hover:underline"
                            >
                              Open Payments Tab →
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. ALL TRANSACTIONS */}
      {subSection === 'transactions' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder="Search student, fee item, reference..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={txMethodFilter}
                onChange={(e) => setTxMethodFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
              >
                <option value="all">All Payment Methods</option>
                {ALL_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={txModeFilter}
                onChange={(e) => setTxModeFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
              >
                <option value="all">All Collection Modes</option>
                <option value="Collected by Agency">Collected by Agency</option>
                <option value="Paid Directly by Student to Provider">
                  Paid Directly by Student to Provider
                </option>
              </select>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Fee Item</th>
                    <th className="py-3 px-4">Method &amp; Ref</th>
                    <th className="py-3 px-4">Recipient &amp; Mode</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTransactions.map((tx) => {
                    const stu = state.students.find((s) => s.id === tx.studentId);
                    const item = finance.items.find((i) => i.id === tx.paymentItemId);
                    const receipt = finance.receipts.find((r) => r.transactionId === tx.id);
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                          {formatShortDate(tx.paymentDate)}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => onOpenStudent(tx.studentId)}
                            className="font-medium text-slate-900 hover:text-blue-700"
                          >
                            {stu?.fullName || tx.studentId}
                          </button>
                          <div className="font-mono text-[11px] text-slate-400">
                            {tx.studentId}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-800">
                            {item?.itemName || tx.paymentItemId}
                          </div>
                          {tx.notes && (
                            <div className="text-[11px] text-slate-400 truncate max-w-xs">
                              {tx.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div>{tx.paymentMethod}</div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {tx.referenceNumber}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          <div>{tx.paymentRecipient}</div>
                          <div className="text-[11px] text-slate-400">
                            {tx.collectionMode}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                          {formatMoney(tx.amount, tx.currency)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {receipt ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({ kind: 'receipt', receipt })
                              }
                              className="font-mono font-medium text-blue-700 hover:underline"
                            >
                              {receipt.receiptNumber}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 5. PAYMENT DUE & OVERDUE */}
      {subSection === 'due-overdue' && (
        <div className="space-y-4">
          {taskFeedback && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{taskFeedback}</span>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'actionable', label: 'Actionable Balances' },
                { key: 'Overdue', label: 'Overdue' },
                { key: 'today', label: 'Due Today' },
                { key: 'Partially Paid', label: 'Partially Paid' },
                { key: 'Upcoming', label: 'Upcoming' },
                { key: 'Paid', label: 'Paid' },
                { key: 'all', label: 'All' },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setDueStatusFilter(f.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                    dueStatusFilter === f.key
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={dueCountryFilter}
                onChange={(e) => setDueCountryFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
              >
                <option value="all">All Countries</option>
                {allCountries.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={dueCounsellorFilter}
                onChange={(e) => setDueCounsellorFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
              >
                <option value="all">All Counsellors</option>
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

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-3 px-4">Student &amp; Country</th>
                    <th className="py-3 px-4">Fee Item</th>
                    <th className="py-3 px-4">Due Date &amp; Timing</th>
                    <th className="py-3 px-4 text-right">Remaining Balance</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dueOverdueRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No payment items match the selected due/overdue filter.
                      </td>
                    </tr>
                  ) : (
                    dueOverdueRows.map(({ item, studentName, metrics }) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => onOpenStudentPayments(item.studentId)}
                            className="font-semibold text-slate-900 hover:text-blue-700"
                          >
                            {studentName}
                          </button>
                          <div className="text-slate-500 mt-0.5">
                            {item.destinationCountry} · {item.studentId}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{item.itemName}</div>
                          <div className="text-slate-400">
                            {item.paymentRecipient} · {item.collectionMode}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono whitespace-nowrap">
                          <div className="text-slate-800">{formatShortDate(item.dueDate)}</div>
                          <div
                            className={`text-[11px] ${
                              metrics.daysDelta < 0
                                ? 'text-red-700 font-semibold'
                                : metrics.daysDelta === 0
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-slate-400'
                            }`}
                          >
                            {metrics.daysDelta < 0
                              ? `${Math.abs(metrics.daysDelta)} day(s) overdue`
                              : metrics.daysDelta === 0
                                ? 'Due today'
                                : `In ${metrics.daysDelta} day(s)`}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {formatMoney(metrics.outstandingBalance, item.currency)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusText
                            label={metrics.status}
                            tone={getPaymentStatusTone(metrics.status)}
                            showIcon
                          />
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleCreateOverdueTask({ item, studentName, metrics })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 rounded hover:bg-slate-200"
                          >
                            <BellPlus className="w-3 h-3" />
                            <span>Create Follow-up Task</span>
                          </button>
                          {metrics.outstandingBalance > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPaymentModal({
                                  item,
                                  studentName,
                                  initialMode: 'collect',
                                })
                              }
                              className="px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 rounded hover:bg-blue-800"
                            >
                              Collect
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 6. INVOICES & RECEIPTS */}
      {subSection === 'invoices-receipts' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={docSearch}
                onChange={(e) => setDocSearch(e.target.value)}
                placeholder="Search Invoice #, Receipt #, Student Name or ID..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { key: 'all', label: 'All Financial Documents' },
                  { key: 'invoices', label: `Invoices (${finance.invoices.length})` },
                  { key: 'receipts', label: `Receipts & Ack (${finance.receipts.length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setDocKindFilter(f.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                    docKindFilter === f.key
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {docKindFilter !== 'receipts' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-slate-400" />
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Sequential Invoices
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateInvoiceModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Invoice</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Invoice #</th>
                      <th className="py-2.5 px-4">Student</th>
                      <th className="py-2.5 px-4">Description</th>
                      <th className="py-2.5 px-4">Issued / Due</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {finance.invoices
                      .filter((inv) => {
                        if (!docSearch.trim()) return true;
                        const q = docSearch.trim().toLowerCase();
                        return (
                          inv.invoiceNumber.toLowerCase().includes(q) ||
                          inv.studentName.toLowerCase().includes(q) ||
                          inv.studentId.toLowerCase().includes(q) ||
                          inv.paymentDescription.toLowerCase().includes(q)
                        );
                      })
                      .map((inv) => {
                        const fin = computeInvoiceFinancials(
                          inv,
                          finance.items,
                          finance.transactions,
                          finance.adjustments,
                          today
                        );
                        return (
                          <tr key={inv.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                              {inv.invoiceNumber}
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => onOpenStudentPayments(inv.studentId)}
                                className="font-medium text-slate-900 hover:text-blue-700"
                              >
                                {inv.studentName}
                              </button>
                              <div className="font-mono text-[11px] text-slate-400">
                                {inv.studentId}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-700">
                              {inv.paymentDescription}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-500">
                              {formatShortDate(inv.issueDate)} → {formatShortDate(inv.dueDate)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                              {formatMoney(inv.totalAmount, inv.currency)}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-2.5">
                              <button
                                type="button"
                                onClick={() => openInvoiceDoc(inv)}
                                className="font-medium text-blue-700 hover:underline"
                              >
                                View / Print
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadInvoicePdf(
                                    inv,
                                    finance.agencySettings,
                                    fin.paidAmount,
                                    fin.outstandingAmount,
                                    fin.statusLabel
                                  )
                                }
                                className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline"
                              >
                                <Download className="w-3 h-3" />
                                <span>PDF</span>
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

          {docKindFilter !== 'invoices' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Official Receipts &amp; External Acknowledgements
                </h2>
                <ReceiptText className="w-4 h-4 text-slate-400" />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Document #</th>
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-4">Student</th>
                      <th className="py-2.5 px-4">Description &amp; Method</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {finance.receipts
                      .filter((rec) => {
                        if (!docSearch.trim()) return true;
                        const q = docSearch.trim().toLowerCase();
                        return (
                          rec.receiptNumber.toLowerCase().includes(q) ||
                          rec.studentName.toLowerCase().includes(q) ||
                          rec.studentId.toLowerCase().includes(q) ||
                          rec.paymentDescription.toLowerCase().includes(q)
                        );
                      })
                      .map((rec) => (
                        <tr key={rec.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                            {rec.receiptNumber}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText
                              label={rec.documentKind}
                              tone={
                                rec.documentKind === 'External Acknowledgement'
                                  ? 'info'
                                  : 'success'
                              }
                            />
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => onOpenStudentPayments(rec.studentId)}
                              className="font-medium text-slate-900 hover:text-blue-700"
                            >
                              {rec.studentName}
                            </button>
                            <div className="font-mono text-[11px] text-slate-400">
                              {rec.studentId}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-slate-800">{rec.paymentDescription}</div>
                            <div className="text-[11px] text-slate-400">
                              {rec.paymentMethod} · Ref {rec.transactionReference}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500">
                            {formatShortDate(rec.paymentDate)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700">
                            {formatMoney(rec.amountReceived, rec.currency)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({ kind: 'receipt', receipt: rec })
                              }
                              className="font-medium text-blue-700 hover:underline"
                            >
                              View / Print
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadReceiptPdf(rec, finance.agencySettings)
                              }
                              className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline"
                            >
                              <Download className="w-3 h-3" />
                              <span>PDF</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 7. FINANCIAL REPORTS (+ University Commissions & Financial Settings) */}
      {subSection === 'reports' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReportsSubTab('summary')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                  reportsSubTab === 'summary'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                Currency &amp; Method Reports
              </button>
              <button
                type="button"
                onClick={() => setReportsSubTab('commissions')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
                  reportsSubTab === 'commissions'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                University Commissions &amp; Partner Payouts ({finance.commissions.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setReportsSubTab('settings');
                  setSettingsForm({
                    agencyName: finance.agencySettings.agencyName,
                    agencyLogoText: finance.agencySettings.agencyLogoText,
                    brandColor: finance.agencySettings.brandColor || '#1D4ED8',
                    agencyAddress: finance.agencySettings.agencyAddress,
                    contactEmail: finance.agencySettings.contactEmail,
                    contactPhone: finance.agencySettings.contactPhone,
                    defaultCurrency: finance.agencySettings.defaultCurrency,
                    invoicePrefix: finance.agencySettings.invoicePrefix,
                    receiptPrefix: finance.agencySettings.receiptPrefix,
                    paymentInstructions: finance.agencySettings.paymentInstructions,
                    paymentAccountDetails: finance.agencySettings.paymentAccountDetails || {},
                    footerThankYouNote: finance.agencySettings.footerThankYouNote,
                    termsAndConditions: finance.agencySettings.termsAndConditions || '',
                    enabledPaymentMethods: finance.agencySettings.enabledPaymentMethods,
                  });
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border inline-flex items-center gap-1.5 ${
                  reportsSubTab === 'settings'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Financial Settings &amp; Audit Log</span>
              </button>
            </div>
          </div>

          {reportsSubTab === 'summary' && (
            <div className="space-y-6">
              {/* Multi-Currency Financial Ledger Summary */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Multi-Currency Financial Summary (Agency Revenue vs Third-Party Funds)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Third-party funds paid directly or held for universities/embassies are reported separately from consultancy agency revenue.
                  </p>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Currency</th>
                      <th className="py-2.5 px-4 text-right">Total Expected</th>
                      <th className="py-2.5 px-4 text-right">Agency Revenue Collected</th>
                      <th className="py-2.5 px-4 text-right">Third-Party Collected</th>
                      <th className="py-2.5 px-4 text-right">Outstanding</th>
                      <th className="py-2.5 px-4 text-right">Refunded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {availableCurrencies.map((cur) => {
                      const rows = itemsWithMetrics.filter(
                        (r) => !r.item.cancelled && r.item.currency === cur
                      );
                      let exp = 0;
                      let agRev = 0;
                      let tp = 0;
                      let out = 0;
                      let ref = 0;
                      for (const { item, metrics } of rows) {
                        exp += metrics.netExpected;
                        out += metrics.outstandingBalance;
                        ref += metrics.refundedTotal;
                        if (
                          item.paymentRecipient === 'Consultancy / Agency' &&
                          item.collectionMode === 'Collected by Agency'
                        ) {
                          agRev += metrics.netCollected;
                        } else {
                          tp += metrics.netCollected;
                        }
                      }
                      return (
                        <tr key={cur}>
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">{cur}</td>
                          <td className="py-3 px-4 text-right font-mono">
                            {formatMoney(exp, cur)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700">
                            {formatMoney(agRev, cur)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-600">
                            {formatMoney(tp, cur)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-blue-700">
                            {formatMoney(out, cur)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-red-700">
                            {formatMoney(ref, cur)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Payment Method Breakdown */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Collections by Payment Method &amp; Currency
                  </h2>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Payment Method</th>
                      <th className="py-2.5 px-4">Currency</th>
                      <th className="py-2.5 px-4 text-right">Transactions</th>
                      <th className="py-2.5 px-4 text-right">Gross Volume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {Array.from(
                      finance.transactions
                        .reduce((map, tx) => {
                          const key = `${tx.paymentMethod}::${tx.currency}`;
                          const prev = map.get(key) || {
                            method: tx.paymentMethod,
                            currency: tx.currency,
                            count: 0,
                            sum: 0,
                          };
                          prev.count += 1;
                          prev.sum += tx.amount;
                          map.set(key, prev);
                          return map;
                        }, new Map<string, { method: string; currency: SupportedCurrency; count: number; sum: number }>())
                        .values()
                    ).map((row) => (
                      <tr key={`${row.method}-${row.currency}`}>
                        <td className="py-3 px-4 font-medium text-slate-900">{row.method}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">{row.currency}</td>
                        <td className="py-3 px-4 text-right font-mono">{row.count}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                          {formatMoney(row.sum, row.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {reportsSubTab === 'commissions' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    University Commissions &amp; Partner Payouts
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Track tuition commission receivables from partner universities and sub-agent commission payouts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCommissionModal({ open: true })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Commission</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">University &amp; Student</th>
                      <th className="py-2.5 px-4">Rate</th>
                      <th className="py-2.5 px-4 text-right">Expected</th>
                      <th className="py-2.5 px-4 text-right">Received</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Partner Payout</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {finance.commissions.map((comm) => (
                      <tr key={comm.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{comm.university}</div>
                          <div className="text-slate-500 mt-0.5">
                            {comm.studentName} ({comm.studentId}) · {comm.intake}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono">{comm.commissionRatePct}%</td>
                        <td className="py-3 px-4 text-right font-mono font-medium">
                          {formatMoney(comm.expectedCommissionAmount, comm.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700">
                          {formatMoney(comm.receivedAmount, comm.currency)}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText
                            label={comm.status}
                            tone={
                              comm.status === 'Received'
                                ? 'success'
                                : comm.status === 'Partially Received'
                                  ? 'warning'
                                  : 'info'
                            }
                          />
                        </td>
                        <td className="py-3 px-4">
                          {comm.partnerName ? (
                            <div>
                              <div className="font-medium text-slate-800">{comm.partnerName}</div>
                              <div className="font-mono text-[11px] text-slate-500">
                                {formatMoney(comm.partnerPayoutAmount, comm.currency)} ·{' '}
                                {comm.partnerPayoutStatus}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">Direct (No partner split)</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setCommissionModal({ open: true, existing: comm })}
                            className="font-medium text-blue-700 hover:underline"
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {reportsSubTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Agency Financial Branding & Multi-Agency Isolation Switcher */}
              <div className="lg:col-span-6 space-y-6">
                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-blue-700" />
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Multi-Agency Financial Scope
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500">
                    All templates, student payment plans, invoices, receipts, and audit logs are strictly isolated by agency workspace ID on the database server.
                  </p>
                  <select
                    value={activeAgencyId}
                    onChange={(e) => setActiveAgencyId(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-md"
                  >
                    <option value="org-meridian-01">
                      Meridian Global Education (org-meridian-01)
                    </option>
                    <option value="org-horizon-02">
                      Horizon Overseas Advisory (org-horizon-02 — Isolated Tenant)
                    </option>
                  </select>
                </div>

                {settingsForm && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await updateAgencyFinancialSettings(settingsForm);
                      setSettingsSavedMsg('Agency financial branding and prefixes saved.');
                      setTimeout(() => setSettingsSavedMsg(null), 3500);
                    }}
                    className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
                  >
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      Invoice &amp; Receipt Branding Configuration
                    </h3>
                    {settingsSavedMsg && (
                      <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-800">
                        {settingsSavedMsg}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-slate-600 mb-1">Agency Display Name</label>
                        <input
                          type="text"
                          value={settingsForm.agencyName}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, agencyName: e.target.value })
                          }
                          className="w-full px-3 py-1.5 border border-slate-200 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Monogram (2–3 chars)</label>
                        <input
                          type="text"
                          maxLength={3}
                          value={settingsForm.agencyLogoText}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, agencyLogoText: e.target.value })
                          }
                          className="w-full px-3 py-1.5 font-mono border border-slate-200 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Brand Accent Color</label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={
                              /^#[0-9a-fA-F]{6}$/.test(settingsForm.brandColor)
                                ? settingsForm.brandColor
                                : '#1D4ED8'
                            }
                            onChange={(e) =>
                              setSettingsForm({ ...settingsForm, brandColor: e.target.value })
                            }
                            className="h-8 w-10 rounded border border-slate-200 cursor-pointer bg-white p-0.5"
                          />
                          <input
                            type="text"
                            maxLength={7}
                            value={settingsForm.brandColor}
                            onChange={(e) =>
                              setSettingsForm({ ...settingsForm, brandColor: e.target.value })
                            }
                            placeholder="#1D4ED8"
                            className="flex-1 px-2.5 py-1.5 font-mono border border-slate-200 rounded"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Default Currency</label>
                        <select
                          value={settingsForm.defaultCurrency}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              defaultCurrency: e.target.value as SupportedCurrency,
                            })
                          }
                          className="w-full px-3 py-1.5 font-mono border border-slate-200 rounded bg-white"
                        >
                          {SUPPORTED_CURRENCIES.map((cur) => (
                            <option key={cur} value={cur}>
                              {cur}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Invoice Prefix</label>
                        <input
                          type="text"
                          value={settingsForm.invoicePrefix}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, invoicePrefix: e.target.value })
                          }
                          className="w-full px-3 py-1.5 font-mono border border-slate-200 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Receipt Prefix</label>
                        <input
                          type="text"
                          value={settingsForm.receiptPrefix}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, receiptPrefix: e.target.value })
                          }
                          className="w-full px-3 py-1.5 font-mono border border-slate-200 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Contact Email</label>
                        <input
                          type="email"
                          value={settingsForm.contactEmail}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, contactEmail: e.target.value })
                          }
                          className="w-full px-3 py-1.5 border border-slate-200 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Contact Phone</label>
                        <input
                          type="text"
                          value={settingsForm.contactPhone}
                          onChange={(e) =>
                            setSettingsForm({ ...settingsForm, contactPhone: e.target.value })
                          }
                          className="w-full px-3 py-1.5 border border-slate-200 rounded"
                        />
                      </div>
                    </div>
                    <div className="text-xs">
                      <label className="block text-slate-600 mb-1">Office Address</label>
                      <input
                        type="text"
                        value={settingsForm.agencyAddress}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, agencyAddress: e.target.value })
                        }
                        className="w-full px-3 py-1.5 border border-slate-200 rounded"
                      />
                    </div>
                    <div className="text-xs">
                      <label className="block text-slate-600 mb-1">Payment Instructions</label>
                      <textarea
                        rows={2}
                        value={settingsForm.paymentInstructions}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            paymentInstructions: e.target.value,
                          })
                        }
                        className="w-full px-3 py-1.5 border border-slate-200 rounded"
                      />
                    </div>
                    <div className="pt-2 border-t border-slate-100 space-y-2.5 text-xs">
                      <div className="font-medium text-slate-700">
                        Configured Payment Account Details (shown on invoices only if entered)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          placeholder="Bank Transfer account / IBAN"
                          value={settingsForm.paymentAccountDetails.bankTransfer || ''}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              paymentAccountDetails: {
                                ...settingsForm.paymentAccountDetails,
                                bankTransfer: e.target.value,
                              },
                            })
                          }
                          className="px-3 py-1.5 border border-slate-200 rounded"
                        />
                        <input
                          type="text"
                          placeholder="bKash merchant / wallet number"
                          value={settingsForm.paymentAccountDetails.bkash || ''}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              paymentAccountDetails: {
                                ...settingsForm.paymentAccountDetails,
                                bkash: e.target.value,
                              },
                            })
                          }
                          className="px-3 py-1.5 border border-slate-200 rounded"
                        />
                        <input
                          type="text"
                          placeholder="Nagad merchant / wallet number"
                          value={settingsForm.paymentAccountDetails.nagad || ''}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              paymentAccountDetails: {
                                ...settingsForm.paymentAccountDetails,
                                nagad: e.target.value,
                              },
                            })
                          }
                          className="px-3 py-1.5 border border-slate-200 rounded"
                        />
                        <input
                          type="text"
                          placeholder="Card / POS payment details"
                          value={settingsForm.paymentAccountDetails.card || ''}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              paymentAccountDetails: {
                                ...settingsForm.paymentAccountDetails,
                                card: e.target.value,
                              },
                            })
                          }
                          className="px-3 py-1.5 border border-slate-200 rounded"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 text-xs">
                      <div>
                        <label className="block text-slate-600 mb-1">Footer Thank-You Note</label>
                        <input
                          type="text"
                          value={settingsForm.footerThankYouNote}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              footerThankYouNote: e.target.value,
                            })
                          }
                          className="w-full px-3 py-1.5 border border-slate-200 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">
                          Terms &amp; Conditions (optional)
                        </label>
                        <textarea
                          rows={2}
                          placeholder="Optional concise invoice terms or refund note..."
                          value={settingsForm.termsAndConditions}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              termsAndConditions: e.target.value,
                            })
                          }
                          className="w-full px-3 py-1.5 border border-slate-200 rounded"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                    >
                      Save Financial Settings
                    </button>
                  </form>
                )}
              </div>

              {/* Financial Audit Trail */}
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Immutable Financial Audit Log ({finance.auditLogs.length})
                  </h2>
                </div>
                <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                  {finance.auditLogs.map((log) => (
                    <div key={log.id} className="px-5 py-3 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{log.action}</span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatDateTime(log.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-600">{log.details}</p>
                      <div className="text-[11px] text-slate-400">By {log.actorName}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Template Editor Modal */}
      {editingTemplate && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                {editingTemplate.id ? 'Edit Payment Template' : 'Create Country Payment Template'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleSaveTemplate} className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Template Name</label>
                  <input
                    type="text"
                    required
                    value={editingTemplate.name}
                    onChange={(e) =>
                      setEditingTemplate({ ...editingTemplate, name: e.target.value })
                    }
                    placeholder="e.g. Germany APS & Blocked Account Pack"
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Destination Country
                  </label>
                  <CountrySelector
                    mode="single"
                    value={editingTemplate.destinationCountry}
                    onChange={(country) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        destinationCountry: country,
                      })
                    }
                    allowAdd
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={editingTemplate.category}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        category: e.target.value as PaymentTemplateCategory,
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md"
                  >
                    {TEMPLATE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  value={editingTemplate.description}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, description: e.target.value })
                  }
                  placeholder="Summary of documents, agency charges, or external payments included"
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>

              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Template Payment Items ({editingTemplate.items.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingTemplate({
                        ...editingTemplate,
                        items: [
                          ...editingTemplate.items,
                          {
                            itemName: '',
                            description: '',
                            amount: 0,
                            currency: finance.agencySettings.defaultCurrency,
                            paymentType: 'Fixed',
                            paymentRecipient: 'Consultancy / Agency',
                            collectionMode: 'Collected by Agency',
                            suggestedStage: 'Application Stage',
                            dueDateRule: '+14 days',
                            sortOrder: editingTemplate.items.length + 1,
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 rounded"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Fee Row</span>
                  </button>
                </div>

                {editingTemplate.items.map((it, idx) => (
                  <div
                    key={idx}
                    className="border border-slate-200 rounded-md p-3 space-y-2.5 text-xs bg-slate-50/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        required
                        value={it.itemName}
                        onChange={(e) => {
                          const next = [...editingTemplate.items];
                          next[idx] = { ...next[idx], itemName: e.target.value };
                          setEditingTemplate({ ...editingTemplate, items: next });
                        }}
                        placeholder="Fee Item Name (e.g. APS Verification Fee)"
                        className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = editingTemplate.items.filter((_, i) => i !== idx);
                          setEditingTemplate({ ...editingTemplate, items: next });
                        }}
                        className="p-1 text-slate-400 hover:text-red-700"
                        aria-label="Remove row"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                      <input
                        type="number"
                        step="0.01"
                        value={it.amount}
                        onChange={(e) => {
                          const next = [...editingTemplate.items];
                          next[idx] = {
                            ...next[idx],
                            amount: parseFloat(e.target.value) || 0,
                          };
                          setEditingTemplate({ ...editingTemplate, items: next });
                        }}
                        className="px-2 py-1.5 font-mono bg-white border border-slate-200 rounded"
                      />
                      <select
                        value={it.currency}
                        onChange={(e) => {
                          const next = [...editingTemplate.items];
                          next[idx] = {
                            ...next[idx],
                            currency: e.target.value as SupportedCurrency,
                          };
                          setEditingTemplate({ ...editingTemplate, items: next });
                        }}
                        className="px-2 py-1.5 bg-white border border-slate-200 rounded"
                      >
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <select
                        value={it.paymentType}
                        onChange={(e) => {
                          const next = [...editingTemplate.items];
                          next[idx] = {
                            ...next[idx],
                            paymentType: e.target.value as PaymentAmountType,
                          };
                          setEditingTemplate({ ...editingTemplate, items: next });
                        }}
                        className="px-2 py-1.5 bg-white border border-slate-200 rounded"
                      >
                        <option value="Fixed">Fixed</option>
                        <option value="Variable">Variable</option>
                      </select>
                      <select
                        value={it.paymentRecipient}
                        onChange={(e) => {
                          const next = [...editingTemplate.items];
                          next[idx] = {
                            ...next[idx],
                            paymentRecipient: e.target.value as PaymentRecipient,
                          };
                          setEditingTemplate({ ...editingTemplate, items: next });
                        }}
                        className="px-2 py-1.5 bg-white border border-slate-200 rounded"
                      >
                        {RECIPIENTS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <select
                        value={it.collectionMode}
                        onChange={(e) => {
                          const next = [...editingTemplate.items];
                          next[idx] = {
                            ...next[idx],
                            collectionMode: e.target.value as CollectionMode,
                          };
                          setEditingTemplate({ ...editingTemplate, items: next });
                        }}
                        className="px-2 py-1.5 bg-white border border-slate-200 rounded"
                      >
                        <option value="Collected by Agency">Collected by Agency</option>
                        <option value="Paid Directly by Student to Provider">
                          Paid Directly
                        </option>
                      </select>
                      <input
                        type="text"
                        value={it.dueDateRule}
                        onChange={(e) => {
                          const next = [...editingTemplate.items];
                          next[idx] = { ...next[idx], dueDateRule: e.target.value };
                          setEditingTemplate({ ...editingTemplate, items: next });
                        }}
                        placeholder="+14 days"
                        className="px-2 py-1.5 font-mono bg-white border border-slate-200 rounded"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </form>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveTemplate}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Save Payment Template
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Payment Plan Modal */}
      {planStudentId && (
        <CreatePaymentPlanModal
          student={
            state.students.find((s) => s.id === planStudentId) || state.students[0]
          }
          applications={state.applications.filter(
            (a) => a.studentId === planStudentId
          )}
          onClose={() => setPlanStudentId(null)}
        />
      )}

      {/* Record Payment Modal */}
      {paymentModal && (
        <RecordPaymentModal
          item={paymentModal.item}
          studentName={paymentModal.studentName}
          initialMode={paymentModal.initialMode}
          onClose={() => setPaymentModal(null)}
          onReceiptCreated={(receiptId) => {
            const created = finance.receipts.find((r) => r.id === receiptId);
            if (created) {
              setPreviewDoc({ kind: 'receipt', receipt: created });
            }
          }}
        />
      )}

      {/* Document Viewer Modal */}
      {previewDoc && (
        <FinancialDocumentModal
          document={previewDoc}
          settings={finance.agencySettings}
          onClose={() => setPreviewDoc(null)}
        />
      )}

      {/* Commission Modal */}
      {commissionModal.open && (
        <CommissionModal
          existing={commissionModal.existing}
          onClose={() => setCommissionModal({ open: false })}
        />
      )}

      {/* Multi-Item Invoice Creation Modal */}
      {showCreateInvoiceModal && (
        <CreateInvoiceModal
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
