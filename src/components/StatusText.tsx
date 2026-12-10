import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  XCircle,
} from 'lucide-react';

interface StatusTextProps {
  label: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  showIcon?: boolean;
}

const TONE_CLASSES: Record<NonNullable<StatusTextProps['tone']>, string> = {
  neutral: 'text-slate-600',
  success: 'text-emerald-700',
  warning: 'text-amber-700',
  danger: 'text-red-700',
  info: 'text-blue-700',
};

export function StatusText({ label, tone = 'neutral', showIcon = false }: StatusTextProps) {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'danger'
        ? XCircle
        : tone === 'warning'
          ? AlertTriangle
          : tone === 'info'
            ? Clock
            : FileWarning;

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {showIcon && <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}

export function getDocumentStatusTone(
  status: string,
  expired = false
): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  if (expired || status === 'Rejected' || status === 'Missing') return 'danger';
  if (status === 'Approved') return 'success';
  if (status === 'Received') return 'info';
  return 'neutral';
}

export function getApplicationStatusTone(
  status: string
): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'Enrolled':
    case 'Unconditional Offer':
      return 'success';
    case 'Conditional Offer':
    case 'Visa Lodged':
    case 'Submitted':
      return 'info';
    case 'Checklist Pending':
      return 'warning';
    case 'Rejected':
    case 'Withdrawn':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function getStudentStatusTone(
  status: string
): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'Completed':
    case 'Offer Received':
      return 'success';
    case 'Visa Stage':
    case 'Application In Progress':
    case 'Active':
      return 'info';
    case 'Draft':
      return 'warning';
    default:
      return 'neutral';
  }
}
