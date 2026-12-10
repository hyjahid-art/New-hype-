import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AdjustmentType,
  AgencyFinancialSettings,
  CollectionMode,
  FinanceStatePayload,
  InvoiceLineItem,
  PaymentAmountType,
  PaymentMethod,
  PaymentRecipient,
  PaymentReminder,
  PaymentTemplate,
  PaymentTemplateCategory,
  PaymentTemplateItem,
  SupportedCurrency,
  UniversityCommissionRecord,
} from '../types/finance';
import { useWorkspace } from './WorkspaceContext';

interface FinanceContextValue {
  finance: FinanceStatePayload | null;
  loading: boolean;
  error: string | null;
  activeAgencyId: string;
  setActiveAgencyId: (agencyId: string) => void;
  refreshFinance: () => Promise<void>;

  savePaymentTemplate: (payload: {
    id?: string;
    name: string;
    destinationCountry: string;
    category: PaymentTemplateCategory;
    description: string;
    active: boolean;
    items: Omit<PaymentTemplateItem, 'id' | 'templateId' | 'agencyId'>[];
  }) => Promise<PaymentTemplate>;
  duplicatePaymentTemplate: (templateId: string) => Promise<void>;
  toggleTemplateActive: (templateId: string, active: boolean) => Promise<void>;

  createStudentPaymentPlan: (payload: {
    studentId: string;
    studentName: string;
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
    autoGenerateInvoices?: boolean;
    items: {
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
    }[];
  }) => Promise<{ planId: string }>;

  addCustomPaymentItem: (payload: {
    planId?: string;
    studentId: string;
    studentName: string;
    destinationCountry: string;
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
  }) => Promise<void>;

  setPaymentItemCancelled: (itemId: string, cancelled: boolean) => Promise<void>;

  recordPaymentTransaction: (payload: {
    paymentItemId: string;
    studentId: string;
    studentName: string;
    invoiceId?: string;
    amount: number;
    originalAmount?: number;
    originalCurrency?: SupportedCurrency;
    exchangeRate?: number;
    conversionDate?: string;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    paymentRecipient: PaymentRecipient;
    collectionMode: CollectionMode;
    referenceNumber: string;
    proofAttachmentName?: string;
    notes?: string;
    idempotencyKey: string;
  }) => Promise<{
    receiptId?: string;
    receiptNumber?: string;
    duplicate?: boolean;
  }>;

  recordPaymentAdjustment: (payload: {
    paymentItemId: string;
    studentId: string;
    studentName: string;
    adjustmentType: AdjustmentType;
    amount: number;
    reason: string;
  }) => Promise<void>;

  generateInvoice: (payload: {
    studentId: string;
    studentName: string;
    destinationCountry: string;
    planId?: string;
    paymentItemId?: string;
    paymentItemIds?: string[];
    paymentDescription?: string;
    items?: InvoiceLineItem[];
    totalAmount?: number;
    currency: SupportedCurrency;
    dueDate: string;
    paymentInstructions?: string;
  }) => Promise<{ invoiceId: string; invoiceNumber: string }>;

  createPaymentReminder: (payload: {
    paymentItemId: string;
    studentId: string;
    channel: PaymentReminder['channel'];
    note: string;
    linkedTaskId?: string;
  }) => Promise<void>;

  saveCommissionRecord: (
    payload: Omit<UniversityCommissionRecord, 'agencyId' | 'updatedAt' | 'id'> & {
      id?: string;
    }
  ) => Promise<void>;

  updateAgencyFinancialSettings: (patch: Partial<AgencyFinancialSettings>) => Promise<void>;

  saveCategoryConfig: (payload: {
    id?: string;
    name: string;
    groupType: PaymentTemplateCategory;
    active: boolean;
  }) => Promise<void>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const {
    state,
    activeAgencyId,
    setActiveAgencyId,
    currentUser,
    permissions,
    appendActivityLog,
    refreshWorkspaceSync,
  } = useWorkspace();
  const [finance, setFinance] = useState<FinanceStatePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const apiFetch = useCallback(
    async <T,>(path: string, options?: RequestInit): Promise<T> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-agency-id': activeAgencyId,
        'x-user-id': currentUser.id,
        'x-user-name': currentUser.name,
        'x-can-view-financials': permissions.canViewFinancials ? 'true' : 'false',
        ...(options?.headers as Record<string, string> | undefined),
      };
      const res = await fetch(`/api/finance${path}`, {
        ...options,
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Financial request failed (${res.status})`);
      }
      return data as T;
    },
    [activeAgencyId, currentUser.id, currentUser.name, permissions.canViewFinancials]
  );

  const refreshFinance = useCallback(async () => {
    if (!permissions.canViewFinancials) {
      setFinance(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const payload = await apiFetch<FinanceStatePayload>('/state');
      setFinance(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load financial workspace.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, permissions.canViewFinancials]);

  useEffect(() => {
    refreshFinance();
  }, [
    refreshFinance,
    state.organization.logoDataUrl,
    state.organization.name,
    state.organization.brandColor,
  ]);

  const savePaymentTemplate: FinanceContextValue['savePaymentTemplate'] = async (payload) => {
    const res = await apiFetch<{ saved: PaymentTemplate; state: FinanceStatePayload }>(
      '/templates',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    setFinance(res.state);
    return res.saved;
  };

  const duplicatePaymentTemplate = async (templateId: string) => {
    const res = await apiFetch<{ state: FinanceStatePayload }>(
      `/templates/${encodeURIComponent(templateId)}/duplicate`,
      { method: 'POST' }
    );
    setFinance(res.state);
  };

  const toggleTemplateActive = async (templateId: string, active: boolean) => {
    const res = await apiFetch<{ state: FinanceStatePayload }>(
      `/templates/${encodeURIComponent(templateId)}/active`,
      {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      }
    );
    setFinance(res.state);
  };

  const createStudentPaymentPlan: FinanceContextValue['createStudentPaymentPlan'] = async (
    payload
  ) => {
    const res = await apiFetch<{ planId: string; state: FinanceStatePayload }>('/plans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setFinance(res.state);
    appendActivityLog({
      entityType: 'payment',
      entityId: res.planId,
      studentId: payload.studentId,
      action: 'Payment Plan Created',
      details: `Created "${payload.planTitle}" with ${payload.items.length} item(s) for ${payload.studentName}.`,
    });
    return { planId: res.planId };
  };

  const addCustomPaymentItem: FinanceContextValue['addCustomPaymentItem'] = async (payload) => {
    const res = await apiFetch<{ itemId: string; state: FinanceStatePayload }>('/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setFinance(res.state);
    appendActivityLog({
      entityType: 'payment',
      entityId: res.itemId,
      studentId: payload.studentId,
      action: 'Custom Fee Added',
      details: `Added "${payload.itemName}" (${payload.expectedAmount} ${payload.currency}).`,
    });
  };

  const setPaymentItemCancelled = async (itemId: string, cancelled: boolean) => {
    const res = await apiFetch<{ state: FinanceStatePayload }>(
      `/items/${encodeURIComponent(itemId)}/cancel`,
      {
        method: 'PATCH',
        body: JSON.stringify({ cancelled }),
      }
    );
    setFinance(res.state);
  };

  const recordPaymentTransaction: FinanceContextValue['recordPaymentTransaction'] = async (
    payload
  ) => {
    const res = await apiFetch<{
      receiptId?: string;
      receiptNumber?: string;
      duplicate?: boolean;
      state: FinanceStatePayload;
    }>('/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setFinance(res.state);
    if (!res.duplicate) {
      appendActivityLog({
        entityType: 'payment',
        entityId: res.receiptId || payload.paymentItemId,
        studentId: payload.studentId,
        action:
          payload.collectionMode === 'Paid Directly by Student to Provider'
            ? 'Direct Provider Payment Recorded'
            : 'Payment Collected & Receipt Issued',
        details: `Recorded ${payload.amount} via ${payload.paymentMethod}${res.receiptNumber ? ` (${res.receiptNumber})` : ''}.`,
      });
    }
    return res;
  };

  const recordPaymentAdjustment: FinanceContextValue['recordPaymentAdjustment'] = async (
    payload
  ) => {
    const res = await apiFetch<{ adjustmentId: string; state: FinanceStatePayload }>(
      '/adjustments',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    setFinance(res.state);
    appendActivityLog({
      entityType: 'payment',
      entityId: res.adjustmentId,
      studentId: payload.studentId,
      action: `Payment ${payload.adjustmentType}`,
      details: `${payload.adjustmentType} of ${payload.amount}: ${payload.reason}`,
    });
  };

  const generateInvoice: FinanceContextValue['generateInvoice'] = async (payload) => {
    const res = await apiFetch<{
      invoiceId: string;
      invoiceNumber: string;
      state: FinanceStatePayload;
    }>('/invoices', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setFinance(res.state);
    appendActivityLog({
      entityType: 'payment',
      entityId: res.invoiceId,
      studentId: payload.studentId,
      action: 'Invoice Issued',
      details: `Issued invoice ${res.invoiceNumber} (${
        payload.items && payload.items.length > 0
          ? payload.items.reduce((s, i) => s + i.amount, 0)
          : payload.totalAmount ?? 0
      } ${payload.currency}).`,
    });
    return { invoiceId: res.invoiceId, invoiceNumber: res.invoiceNumber };
  };

  const createPaymentReminder: FinanceContextValue['createPaymentReminder'] = async (payload) => {
    const res = await apiFetch<{ state: FinanceStatePayload }>('/reminders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setFinance(res.state);
  };

  const saveCommissionRecord: FinanceContextValue['saveCommissionRecord'] = async (payload) => {
    const res = await apiFetch<{ state: FinanceStatePayload }>('/commissions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setFinance(res.state);
  };

  const updateAgencyFinancialSettings = async (patch: Partial<AgencyFinancialSettings>) => {
    const res = await apiFetch<{ state: FinanceStatePayload }>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setFinance(res.state);
    await refreshWorkspaceSync();
  };

  const saveCategoryConfig: FinanceContextValue['saveCategoryConfig'] = async (payload) => {
    const res = await apiFetch<{ state: FinanceStatePayload }>('/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setFinance(res.state);
  };

  return (
    <FinanceContext.Provider
      value={{
        finance,
        loading,
        error,
        activeAgencyId,
        setActiveAgencyId,
        refreshFinance,
        savePaymentTemplate,
        duplicatePaymentTemplate,
        toggleTemplateActive,
        createStudentPaymentPlan,
        addCustomPaymentItem,
        setPaymentItemCancelled,
        recordPaymentTransaction,
        recordPaymentAdjustment,
        generateInvoice,
        createPaymentReminder,
        saveCommissionRecord,
        updateAgencyFinancialSettings,
        saveCategoryConfig,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance() {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error('useFinance must be used inside FinanceProvider');
  }
  return ctx;
}
