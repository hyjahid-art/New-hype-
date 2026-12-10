import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  CommissionStatus,
  PartnerPayoutStatus,
  SupportedCurrency,
  UniversityCommissionRecord,
} from '../../types/finance';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useFinance } from '../../context/FinanceContext';
import {
  roundCurrency,
  SUPPORTED_CURRENCIES,
} from '../../utils/financeRules';
import { addDaysISO } from '../../utils/crmRules';

interface CommissionModalProps {
  existing?: UniversityCommissionRecord;
  onClose: () => void;
}

const COMM_STATUSES: CommissionStatus[] = [
  'Pending',
  'Invoiced',
  'Partially Received',
  'Received',
];

export function CommissionModal({ existing, onClose }: CommissionModalProps) {
  const { state } = useWorkspace();
  const { saveCommissionRecord } = useFinance();

  const defaultStudent = existing
    ? state.students.find((s) => s.id === existing.studentId)
    : state.students[0];

  const [studentId, setStudentId] = useState(existing?.studentId || defaultStudent?.id || '');
  const [applicationId, setApplicationId] = useState(existing?.applicationId || '');
  const [university, setUniversity] = useState(existing?.university || '');
  const [country, setCountry] = useState(existing?.country || 'United Kingdom');
  const [intake, setIntake] = useState(existing?.intake || 'September 2027');
  const [currency, setCurrency] = useState<SupportedCurrency>(existing?.currency || 'GBP');
  const [tuitionFee, setTuitionFee] = useState(String(existing?.tuitionFeeAmount ?? 25000));
  const [ratePct, setRatePct] = useState(String(existing?.commissionRatePct ?? 12));
  const [receivedAmount, setReceivedAmount] = useState(String(existing?.receivedAmount ?? 0));
  const [status, setStatus] = useState<CommissionStatus>(existing?.status || 'Pending');
  const [expectedDate, setExpectedDate] = useState(existing?.expectedDate || addDaysISO(45));
  const [receivedDate, setReceivedDate] = useState(existing?.receivedDate || '');
  const [partnerName, setPartnerName] = useState(existing?.partnerName || '');
  const [partnerPayoutAmount, setPartnerPayoutAmount] = useState(
    String(existing?.partnerPayoutAmount ?? 0)
  );
  const [partnerPayoutStatus, setPartnerPayoutStatus] = useState<PartnerPayoutStatus>(
    existing?.partnerPayoutStatus || 'Not Applicable'
  );
  const [notes, setNotes] = useState(existing?.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const studentApps = state.applications.filter((a) => a.studentId === studentId);
  const parsedTuition = parseFloat(tuitionFee) || 0;
  const parsedRate = parseFloat(ratePct) || 0;
  const expectedCommissionAmount = roundCurrency((parsedTuition * parsedRate) / 100);

  const handleApplicationSelect = (appId: string) => {
    setApplicationId(appId);
    const app = state.applications.find((a) => a.id === appId);
    if (app) {
      setUniversity(app.university);
      setCountry(app.country);
      setIntake(app.intake);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = state.students.find((s) => s.id === studentId);
    if (!stu || !university.trim()) {
      setError('Select a student and enter the university name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveCommissionRecord({
        id: existing?.id,
        applicationId: applicationId || undefined,
        studentId: stu.id,
        studentName: stu.fullName,
        university: university.trim(),
        country: country.trim(),
        intake: intake.trim(),
        currency,
        tuitionFeeAmount: parsedTuition,
        commissionRatePct: parsedRate,
        expectedCommissionAmount,
        receivedAmount: parseFloat(receivedAmount) || 0,
        status,
        expectedDate,
        receivedDate: receivedDate || undefined,
        partnerName: partnerName.trim() || undefined,
        partnerPayoutAmount: parseFloat(partnerPayoutAmount) || 0,
        partnerPayoutStatus,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save commission record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            {existing ? 'Edit University Commission & Payout' : 'Add University Commission'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
              <select
                value={studentId}
                onChange={(e) => {
                  setStudentId(e.target.value);
                  setApplicationId('');
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Linked Application
              </label>
              <select
                value={applicationId}
                onChange={(e) => handleApplicationSelect(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                <option value="">Manual entry</option>
                {studentApps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.university} ({a.id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">University</label>
              <input
                type="text"
                value={university}
                onChange={(e) => setUniversity(e.target.value)}
                placeholder="e.g. University of Manchester"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Intake</label>
              <input
                type="text"
                value={intake}
                onChange={(e) => setIntake(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Annual Tuition</label>
              <input
                type="number"
                step="0.01"
                value={tuitionFee}
                onChange={(e) => setTuitionFee(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Rate (%)</label>
              <input
                type="number"
                step="0.1"
                value={ratePct}
                onChange={(e) => setRatePct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Expected Commission
              </label>
              <div className="px-3 py-2 text-sm font-mono font-semibold bg-slate-50 border border-slate-200 rounded-md text-slate-900">
                {currency} {expectedCommissionAmount.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Received Amount</label>
              <input
                type="number"
                step="0.01"
                value={receivedAmount}
                onChange={(e) => setReceivedAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CommissionStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                {COMM_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expected Date</label>
              <input
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Received Date</label>
              <input
                type="date"
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sub-Agent / Partner Name
              </label>
              <input
                type="text"
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
                placeholder="Optional referring partner"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Partner Payout ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                value={partnerPayoutAmount}
                onChange={(e) => setPartnerPayoutAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payout Status
              </label>
              <select
                value={partnerPayoutStatus}
                onChange={(e) =>
                  setPartnerPayoutStatus(e.target.value as PartnerPayoutStatus)
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                <option value="Not Applicable">Not Applicable</option>
                <option value="Pending">Pending</option>
                <option value="Paid">Paid</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Tranche schedule, bank invoice reference..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
            />
          </div>
        </form>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Commission Record'}
          </button>
        </div>
      </div>
    </div>
  );
}
