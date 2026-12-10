import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Lock,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  AcademicRecord,
  EnglishTestRecord,
  Student,
  VisaHistoryRecord,
  WorkExperienceRecord,
} from '../types/crm';
import { findPotentialDuplicates } from '../utils/crmRules';
import { CountrySelector } from './CountrySelector';

interface StudentRegistrationWizardProps {
  existingStudentId?: string;
  onCancel: () => void;
  onSaved: (studentId: string, wasDraft: boolean) => void;
  onOpenExistingStudent: (studentId: string) => void;
}

const STEPS = [
  'Personal Details',
  'Family & Contacts',
  'Academic History',
  'English & Work',
  'Study & Visa History',
  'Financial & Assignment',
  'Review & Submit',
];

function createEmptyStudent(defaultCounsellorId: string, defaultCurrency: string): Omit<Student, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    status: 'Active',
    assignedCounsellorId: defaultCounsellorId,
    lastSavedStep: 0,
    fullName: '',
    preferredName: '',
    dateOfBirth: '',
    gender: '',
    nationality: '',
    passportNumber: '',
    passportExpiry: '',
    email: '',
    phone: '',
    whatsapp: '',
    address: '',
    city: '',
    countryOfResidence: '',
    fatherName: '',
    motherName: '',
    emergencyContactName: '',
    emergencyContactRelation: '',
    emergencyContactPhone: '',
    academics: [],
    englishTests: [],
    workExperiences: [],
    visaHistories: [],
    targetCountries: [],
    targetStudyLevel: 'Postgraduate',
    targetFields: [],
    targetIntakes: [],
    preferredUniversities: [],
    financial: {
      fundingSource: 'Self / Family',
      sponsorName: '',
      sponsorRelationship: '',
      estimatedBudget: 0,
      currency: defaultCurrency,
      liquidFundsAvailable: 0,
      scholarshipInterest: false,
      notes: '',
    },
    leadSource: 'Direct Walk-in',
    initialCounsellingSummary: '',
  };
}

export function StudentRegistrationWizard({
  existingStudentId,
  onCancel,
  onSaved,
  onOpenExistingStudent,
}: StudentRegistrationWizardProps) {
  const { state, currentUser, permissions, saveStudent } = useWorkspace();

  const existingStudent = useMemo(
    () =>
      existingStudentId
        ? state.students.find((s) => s.id === existingStudentId)
        : undefined,
    [state.students, existingStudentId]
  );

  const [form, setForm] = useState<Omit<Student, 'id' | 'createdAt' | 'updatedAt'>>(() => {
    if (existingStudent) {
      const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = existingStudent;
      return rest;
    }
    return createEmptyStudent(currentUser.id, state.organization.defaultCurrency);
  });

  const [step, setStep] = useState<number>(() =>
    existingStudent && existingStudent.status === 'Draft'
      ? Math.min(STEPS.length - 1, Math.max(0, existingStudent.lastSavedStep))
      : 0
  );

  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [targetFieldInput, setTargetFieldInput] = useState('');
  const [preferredUniInput, setPreferredUniInput] = useState('');

  // Live Duplicate Detection (FR-09)
  const duplicateMatches = useMemo(
    () =>
      findPotentialDuplicates(
        state.students,
        {
          phone: form.phone,
          email: form.email,
          passportNumber: form.passportNumber,
        },
        existingStudent?.id
      ),
    [state.students, form.phone, form.email, form.passportNumber, existingStudent?.id]
  );

  const updateField = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key === 'phone' || key === 'email' || key === 'passportNumber') {
      setDuplicateConfirmed(false);
    }
  };

  const toggleArrayValue = (
    key: 'targetCountries' | 'targetIntakes',
    value: string
  ) => {
    setForm((prev) => {
      const list = prev[key];
      return {
        ...prev,
        [key]: list.includes(value) ? list.filter((i) => i !== value) : [...list, value],
      };
    });
  };

  // Academic sub-record helpers
  const addAcademicRecord = () => {
    const rec: AcademicRecord = {
      id: `ac-${Date.now()}`,
      level: 'Bachelor',
      institution: '',
      country: '',
      fieldOfStudy: '',
      gradingScale: 'Percentage',
      score: '',
      startYear: '',
      endYear: '',
      completed: true,
    };
    updateField('academics', [...form.academics, rec]);
  };

  const updateAcademicRecord = (id: string, patch: Partial<AcademicRecord>) => {
    updateField(
      'academics',
      form.academics.map((a) => (a.id === id ? { ...a, ...patch } : a))
    );
  };

  const removeAcademicRecord = (id: string) => {
    updateField(
      'academics',
      form.academics.filter((a) => a.id !== id)
    );
  };

  // English sub-record helpers
  const addEnglishTest = () => {
    const rec: EnglishTestRecord = {
      id: `eng-${Date.now()}`,
      testType: 'IELTS Academic',
      overallScore: '',
      listening: '',
      reading: '',
      writing: '',
      speaking: '',
      testDate: '',
      expiryDate: '',
      referenceNumber: '',
    };
    updateField('englishTests', [...form.englishTests, rec]);
  };

  const updateEnglishTest = (id: string, patch: Partial<EnglishTestRecord>) => {
    updateField(
      'englishTests',
      form.englishTests.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );
  };

  const removeEnglishTest = (id: string) => {
    updateField(
      'englishTests',
      form.englishTests.filter((t) => t.id !== id)
    );
  };

  // Work Experience helpers
  const addWorkExperience = () => {
    const rec: WorkExperienceRecord = {
      id: `wk-${Date.now()}`,
      employer: '',
      jobTitle: '',
      startDate: '',
      endDate: '',
      isCurrent: false,
      responsibilities: '',
    };
    updateField('workExperiences', [...form.workExperiences, rec]);
  };

  const updateWorkExperience = (id: string, patch: Partial<WorkExperienceRecord>) => {
    updateField(
      'workExperiences',
      form.workExperiences.map((w) => (w.id === id ? { ...w, ...patch } : w))
    );
  };

  const removeWorkExperience = (id: string) => {
    updateField(
      'workExperiences',
      form.workExperiences.filter((w) => w.id !== id)
    );
  };

  // Visa History helpers
  const addVisaHistory = () => {
    const rec: VisaHistoryRecord = {
      id: `vs-${Date.now()}`,
      country: '',
      visaType: 'Student Visa',
      outcome: 'Approved',
      decisionDate: '',
      refusalReason: '',
      notes: '',
    };
    updateField('visaHistories', [...form.visaHistories, rec]);
  };

  const updateVisaHistory = (id: string, patch: Partial<VisaHistoryRecord>) => {
    updateField(
      'visaHistories',
      form.visaHistories.map((v) => (v.id === id ? { ...v, ...patch } : v))
    );
  };

  const removeVisaHistory = (id: string) => {
    updateField(
      'visaHistories',
      form.visaHistories.filter((v) => v.id !== id)
    );
  };

  const handleNextStep = () => {
    setValidationError(null);
    if (step === 0) {
      if (!form.fullName.trim()) {
        setValidationError('Full Name is required to proceed.');
        return;
      }
      if (!form.email.trim() && !form.phone.trim()) {
        setValidationError('Provide at least an Email address or Phone number.');
        return;
      }
      if (duplicateMatches.length > 0 && !duplicateConfirmed) {
        setValidationError(
          'Potential duplicate profile detected. Review the matching record below or confirm to proceed.'
        );
        return;
      }
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const handleSaveDraft = () => {
    setValidationError(null);
    if (!form.fullName.trim() && !form.email.trim() && !form.phone.trim()) {
      setValidationError('Enter at least a student name, email, or phone number before saving a draft.');
      return;
    }
    const saved = saveStudent({
      ...form,
      id: existingStudent?.id,
      status: 'Draft',
      lastSavedStep: step,
    });
    onSaved(saved.id, true);
  };

  const handleSubmitFinal = () => {
    setValidationError(null);
    if (!form.fullName.trim()) {
      setValidationError('Full Name is required before submitting the student profile.');
      setStep(0);
      return;
    }
    if (!form.email.trim() && !form.phone.trim()) {
      setValidationError('At least an email address or phone number is required.');
      setStep(0);
      return;
    }
    if (duplicateMatches.length > 0 && !duplicateConfirmed) {
      setValidationError('Please confirm duplicate check on Step 1 before submitting.');
      setStep(0);
      return;
    }

    const nextStatus =
      existingStudent && existingStudent.status !== 'Draft'
        ? existingStudent.status
        : 'Active';

    const saved = saveStudent({
      ...form,
      id: existingStudent?.id,
      status: nextStatus,
      lastSavedStep: STEPS.length - 1,
    });
    onSaved(saved.id, false);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {existingStudent
              ? existingStudent.status === 'Draft'
                ? `Resume Draft: ${existingStudent.fullName || existingStudent.id}`
                : `Edit Profile: ${existingStudent.fullName}`
              : 'Register New Student'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Structured central intake. Optional fields never block profile creation.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveDraft}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Draft</span>
          </button>
        </div>
      </div>

      {/* Stepper Bar */}
      <nav aria-label="Registration Steps" className="bg-white border border-slate-200 rounded-lg p-3 overflow-x-auto">
        <ol className="flex items-center gap-2 min-w-max">
          {STEPS.map((label, idx) => {
            const isCurrent = idx === step;
            const isDone = idx < step;
            return (
              <li key={label} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep(idx)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    isCurrent
                      ? 'bg-blue-700 text-white'
                      : isDone
                        ? 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                        : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="font-mono">{idx + 1}.</span>
                  <span>{label}</span>
                </button>
                {idx < STEPS.length - 1 && (
                  <span className="text-slate-300 text-xs" aria-hidden="true">
                    /
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Validation Banner */}
      {validationError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3 text-sm text-red-800"
        >
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Duplicate Detection Alert (FR-09) */}
      {duplicateMatches.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-lg p-4 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h2 className="font-display text-sm font-semibold text-amber-900">
                Potential Duplicate Student Record Detected
              </h2>
              <p className="text-xs text-amber-800 mt-0.5">
                Existing central student profile(s) match the entered phone, email, or passport number.
              </p>
            </div>
          </div>

          <div className="divide-y divide-amber-200 bg-white border border-amber-200 rounded-md">
            {duplicateMatches.map((m) => (
              <div
                key={m.student.id}
                className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900">{m.student.fullName}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="font-mono text-slate-600">{m.student.id}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="text-amber-800 font-medium">
                    Matched on: {m.matchedFields.join(', ')}
                  </span>
                  <div className="text-slate-500 mt-0.5">
                    {m.student.email} · {m.student.phone}
                    {m.student.passportNumber ? ` · Passport ${m.student.passportNumber}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenExistingStudent(m.student.id)}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100 whitespace-nowrap self-start sm:self-center"
                >
                  Open Existing Profile
                </button>
              </div>
            ))}
          </div>

          <label className="flex items-center gap-2.5 text-xs font-medium text-amber-950 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={duplicateConfirmed}
              onChange={(e) => setDuplicateConfirmed(e.target.checked)}
              className="w-4 h-4 rounded border-amber-400 text-blue-700 focus:ring-blue-600"
            />
            <span>
              I have verified the existing record(s) above and confirm I want to proceed with this profile.
            </span>
          </label>
        </div>
      )}

      {/* Step Content Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        {step === 0 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                1. Personal & Identity Details
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Email, phone, and passport number are checked in real time against existing students.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Legal Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.fullName}
                  onChange={(e) => updateField('fullName', e.target.value)}
                  placeholder="As shown on passport"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Address <span className="text-red-600">*</span>
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="student@example.com"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Phone Number <span className="text-red-600">*</span>
                </label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  placeholder="+91 98204 51209"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  WhatsApp Number
                </label>
                <input
                  type="tel"
                  value={form.whatsapp || ''}
                  onChange={(e) => updateField('whatsapp', e.target.value)}
                  placeholder="Optional if same as phone"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(e) => updateField('dateOfBirth', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
                <select
                  value={form.gender}
                  onChange={(e) =>
                    updateField('gender', e.target.value as Student['gender'])
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nationality</label>
                <input
                  type="text"
                  value={form.nationality}
                  onChange={(e) => updateField('nationality', e.target.value)}
                  placeholder="e.g. Indian, Nigerian"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Passport Number
                </label>
                <input
                  type="text"
                  value={form.passportNumber}
                  onChange={(e) => updateField('passportNumber', e.target.value)}
                  placeholder="Checked for duplicates"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Passport Expiry Date
                </label>
                <input
                  type="date"
                  value={form.passportExpiry}
                  onChange={(e) => updateField('passportExpiry', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Residential Address
                </label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => updateField('address', e.target.value)}
                  placeholder="Street address"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Country of Residence
                </label>
                <input
                  type="text"
                  value={form.countryOfResidence}
                  onChange={(e) => updateField('countryOfResidence', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                2. Family & Emergency Contacts
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Parent and emergency contact details reused across university & visa forms.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Father&apos;s Full Name
                </label>
                <input
                  type="text"
                  value={form.fatherName || ''}
                  onChange={(e) => updateField('fatherName', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mother&apos;s Full Name
                </label>
                <input
                  type="text"
                  value={form.motherName || ''}
                  onChange={(e) => updateField('motherName', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Emergency Contact Name
                </label>
                <input
                  type="text"
                  value={form.emergencyContactName}
                  onChange={(e) => updateField('emergencyContactName', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Relationship
                </label>
                <input
                  type="text"
                  value={form.emergencyContactRelation}
                  onChange={(e) => updateField('emergencyContactRelation', e.target.value)}
                  placeholder="e.g. Father, Mother, Guardian"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Emergency Contact Phone
                </label>
                <input
                  type="tel"
                  value={form.emergencyContactPhone}
                  onChange={(e) => updateField('emergencyContactPhone', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  3. Academic History
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add multiple qualifications (High School, Diploma, Bachelor&apos;s, Master&apos;s).
                </p>
              </div>
              <button
                type="button"
                onClick={addAcademicRecord}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Qualification</span>
              </button>
            </div>

            {form.academics.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-lg p-8 text-center text-sm text-slate-500">
                No academic records added yet. Click &quot;Add Qualification&quot; to record transcripts or degrees.
              </div>
            ) : (
              <div className="space-y-4">
                {form.academics.map((rec, idx) => (
                  <div
                    key={rec.id}
                    className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/40"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        Qualification {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeAcademicRecord(rec.id)}
                        className="text-xs text-red-700 hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Level</label>
                        <select
                          value={rec.level}
                          onChange={(e) =>
                            updateAcademicRecord(rec.id, {
                              level: e.target.value as AcademicRecord['level'],
                            })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                        >
                          <option value="High School">High School</option>
                          <option value="Diploma">Diploma</option>
                          <option value="Bachelor">Bachelor</option>
                          <option value="Master">Master</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Institution
                        </label>
                        <input
                          type="text"
                          value={rec.institution}
                          onChange={(e) =>
                            updateAcademicRecord(rec.id, { institution: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Field / Stream
                        </label>
                        <input
                          type="text"
                          value={rec.fieldOfStudy}
                          onChange={(e) =>
                            updateAcademicRecord(rec.id, { fieldOfStudy: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Country
                        </label>
                        <input
                          type="text"
                          value={rec.country}
                          onChange={(e) =>
                            updateAcademicRecord(rec.id, { country: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Score / GPA
                        </label>
                        <input
                          type="text"
                          value={rec.score}
                          onChange={(e) =>
                            updateAcademicRecord(rec.id, { score: e.target.value })
                          }
                          placeholder="e.g. 8.5 CGPA or 86%"
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Start Year
                          </label>
                          <input
                            type="text"
                            value={rec.startYear}
                            onChange={(e) =>
                              updateAcademicRecord(rec.id, { startYear: e.target.value })
                            }
                            placeholder="2020"
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            End Year
                          </label>
                          <input
                            type="text"
                            value={rec.endYear}
                            onChange={(e) =>
                              updateAcademicRecord(rec.id, { endYear: e.target.value })
                            }
                            placeholder="2024"
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-8">
            {/* English Tests */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    4A. English Proficiency Records
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Record one or more IELTS, PTE, TOEFL, Duolingo, or MOI tests.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addEnglishTest}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add English Test</span>
                </button>
              </div>

              {form.englishTests.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center text-sm text-slate-500">
                  No English test records added yet (optional if awaiting test booking).
                </div>
              ) : (
                <div className="space-y-3">
                  {form.englishTests.map((t, idx) => (
                    <div key={t.id} className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/40">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700">
                          English Test {idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeEnglishTest(t.id)}
                          className="text-xs text-red-700 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                        <div className="col-span-2">
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Test Type
                          </label>
                          <select
                            value={t.testType}
                            onChange={(e) =>
                              updateEnglishTest(t.id, {
                                testType: e.target.value as EnglishTestRecord['testType'],
                              })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          >
                            <option value="IELTS Academic">IELTS Academic</option>
                            <option value="PTE Academic">PTE Academic</option>
                            <option value="TOEFL iBT">TOEFL iBT</option>
                            <option value="Duolingo">Duolingo</option>
                            <option value="MOI Letter">MOI Letter</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Overall
                          </label>
                          <input
                            type="text"
                            value={t.overallScore}
                            onChange={(e) =>
                              updateEnglishTest(t.id, { overallScore: e.target.value })
                            }
                            placeholder="7.5"
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">L</label>
                          <input
                            type="text"
                            value={t.listening || ''}
                            onChange={(e) =>
                              updateEnglishTest(t.id, { listening: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">R</label>
                          <input
                            type="text"
                            value={t.reading || ''}
                            onChange={(e) =>
                              updateEnglishTest(t.id, { reading: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">W</label>
                          <input
                            type="text"
                            value={t.writing || ''}
                            onChange={(e) =>
                              updateEnglishTest(t.id, { writing: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">S</label>
                          <input
                            type="text"
                            value={t.speaking || ''}
                            onChange={(e) =>
                              updateEnglishTest(t.id, { speaking: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Test Date
                          </label>
                          <input
                            type="date"
                            value={t.testDate}
                            onChange={(e) =>
                              updateEnglishTest(t.id, { testDate: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Expiry Date
                          </label>
                          <input
                            type="date"
                            value={t.expiryDate || ''}
                            onChange={(e) =>
                              updateEnglishTest(t.id, { expiryDate: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            TRF / Reference #
                          </label>
                          <input
                            type="text"
                            value={t.referenceNumber || ''}
                            onChange={(e) =>
                              updateEnglishTest(t.id, { referenceNumber: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Work Experience */}
            <div className="pt-6 border-t border-slate-200 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    4B. Work Experience (Optional)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Add internships or full-time employment history.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addWorkExperience}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Employment</span>
                </button>
              </div>

              {form.workExperiences.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center text-sm text-slate-500">
                  No work experience recorded.
                </div>
              ) : (
                <div className="space-y-3">
                  {form.workExperiences.map((w, idx) => (
                    <div key={w.id} className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/40">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700">
                          Role {idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeWorkExperience(w.id)}
                          className="text-xs text-red-700 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Employer
                          </label>
                          <input
                            type="text"
                            value={w.employer}
                            onChange={(e) =>
                              updateWorkExperience(w.id, { employer: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Job Title
                          </label>
                          <input
                            type="text"
                            value={w.jobTitle}
                            onChange={(e) =>
                              updateWorkExperience(w.id, { jobTitle: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Start Date
                          </label>
                          <input
                            type="date"
                            value={w.startDate}
                            onChange={(e) =>
                              updateWorkExperience(w.id, { startDate: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            End Date
                          </label>
                          <input
                            type="date"
                            disabled={w.isCurrent}
                            value={w.endDate || ''}
                            onChange={(e) =>
                              updateWorkExperience(w.id, { endDate: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md disabled:bg-slate-100"
                          />
                          <label className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600">
                            <input
                              type="checkbox"
                              checked={w.isCurrent}
                              onChange={(e) =>
                                updateWorkExperience(w.id, { isCurrent: e.target.checked })
                              }
                            />
                            <span>Currently working here</span>
                          </label>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Key Responsibilities
                        </label>
                        <input
                          type="text"
                          value={w.responsibilities}
                          onChange={(e) =>
                            updateWorkExperience(w.id, { responsibilities: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-8">
            {/* Study Preferences */}
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  5A. Study Preferences
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Target destinations, study level, intakes, and shortlisted universities.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Target Destinations
                  </label>
                  <CountrySelector
                    mode="multi"
                    values={form.targetCountries}
                    onChange={(countries) => updateField('targetCountries', countries)}
                    allowAdd
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Target Study Level
                  </label>
                  <select
                    value={form.targetStudyLevel}
                    onChange={(e) => updateField('targetStudyLevel', e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                  >
                    <option value="Foundation">Foundation</option>
                    <option value="Undergraduate">Undergraduate</option>
                    <option value="Postgraduate">Postgraduate</option>
                    <option value="PhD / Research">PhD / Research</option>
                  </select>

                  <label className="block text-xs font-medium text-slate-700 mt-3 mb-1.5">
                    Target Intakes
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {state.organization.enabledIntakes.map((intake) => {
                      const active = form.targetIntakes.includes(intake);
                      return (
                        <button
                          key={intake}
                          type="button"
                          onClick={() => toggleArrayValue('targetIntakes', intake)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                            active
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {intake}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Preferred Academic Fields
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={targetFieldInput}
                      onChange={(e) => setTargetFieldInput(e.target.value)}
                      placeholder="Add field (e.g. Data Science)"
                      className="flex-1 px-3 py-1.5 text-sm border border-slate-200 rounded-md"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (targetFieldInput.trim()) {
                          updateField('targetFields', [
                            ...form.targetFields,
                            targetFieldInput.trim(),
                          ]);
                          setTargetFieldInput('');
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200"
                    >
                      Add
                    </button>
                  </div>
                  {form.targetFields.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-700">
                      {form.targetFields.map((f, i) => (
                        <span
                          key={`${f}-${i}`}
                          className="inline-flex items-center gap-1 bg-slate-100 px-2 py-1 rounded"
                        >
                          {f}
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'targetFields',
                                form.targetFields.filter((_, idx) => idx !== i)
                              )
                            }
                            className="text-slate-400 hover:text-red-700"
                            aria-label={`Remove ${f}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Preferred Universities
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={preferredUniInput}
                      onChange={(e) => setPreferredUniInput(e.target.value)}
                      placeholder="Add university name"
                      className="flex-1 px-3 py-1.5 text-sm border border-slate-200 rounded-md"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (preferredUniInput.trim()) {
                          updateField('preferredUniversities', [
                            ...form.preferredUniversities,
                            preferredUniInput.trim(),
                          ]);
                          setPreferredUniInput('');
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200"
                    >
                      Add
                    </button>
                  </div>
                  {form.preferredUniversities.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-700">
                      {form.preferredUniversities.map((u, i) => (
                        <span
                          key={`${u}-${i}`}
                          className="inline-flex items-center gap-1 bg-slate-100 px-2 py-1 rounded"
                        >
                          {u}
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'preferredUniversities',
                                form.preferredUniversities.filter((_, idx) => idx !== i)
                              )
                            }
                            className="text-slate-400 hover:text-red-700"
                            aria-label={`Remove ${u}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Visa History */}
            <div className="pt-6 border-t border-slate-200 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    5B. Immigration & Visa History (Optional)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Track prior visa approvals or refusals for compliance screening.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addVisaHistory}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Visa Record</span>
                </button>
              </div>

              {form.visaHistories.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center text-sm text-slate-500">
                  No prior visa history recorded.
                </div>
              ) : (
                <div className="space-y-3">
                  {form.visaHistories.map((v, idx) => (
                    <div key={v.id} className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/40">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700">
                          Visa Record {idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeVisaHistory(v.id)}
                          className="text-xs text-red-700 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Country
                          </label>
                          <input
                            type="text"
                            value={v.country}
                            onChange={(e) =>
                              updateVisaHistory(v.id, { country: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Visa Type
                          </label>
                          <input
                            type="text"
                            value={v.visaType}
                            onChange={(e) =>
                              updateVisaHistory(v.id, { visaType: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Outcome
                          </label>
                          <select
                            value={v.outcome}
                            onChange={(e) =>
                              updateVisaHistory(v.id, {
                                outcome: e.target.value as VisaHistoryRecord['outcome'],
                              })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          >
                            <option value="Approved">Approved</option>
                            <option value="Refused">Refused</option>
                            <option value="Pending">Pending</option>
                            <option value="Withdrawn">Withdrawn</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Decision Date
                          </label>
                          <input
                            type="date"
                            value={v.decisionDate}
                            onChange={(e) =>
                              updateVisaHistory(v.id, { decisionDate: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                      </div>
                      {v.outcome === 'Refused' && (
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Refusal Reason
                          </label>
                          <input
                            type="text"
                            value={v.refusalReason || ''}
                            onChange={(e) =>
                              updateVisaHistory(v.id, { refusalReason: e.target.value })
                            }
                            placeholder="Document refusal grounds for future visa prep"
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                6. Counsellor Assignment & Financial Profile
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Assign ownership and capture sponsor details where authorized.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assigned Counsellor
                </label>
                <select
                  value={form.assignedCounsellorId}
                  onChange={(e) => updateField('assignedCounsellorId', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                >
                  {state.users
                    .filter((u) => u.active && u.role !== 'reviewer')
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.title})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Lead Source
                </label>
                <select
                  value={form.leadSource}
                  onChange={(e) => updateField('leadSource', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                >
                  <option value="Direct Walk-in">Direct Walk-in</option>
                  <option value="Website Inquiry">Website Inquiry</option>
                  <option value="Alumni Referral">Alumni Referral</option>
                  <option value="Education Fair">Education Fair</option>
                  <option value="Partner Agent">Partner Agent</option>
                  <option value="Instagram Campaign">Instagram Campaign</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Initial Counselling Summary
                </label>
                <textarea
                  rows={2}
                  value={form.initialCounsellingSummary || ''}
                  onChange={(e) => updateField('initialCounsellingSummary', e.target.value)}
                  placeholder="Optional summary of student goals and next steps..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>
            </div>

            {/* Financial section gated by RBAC */}
            <div className="pt-5 border-t border-slate-200">
              {!permissions.canViewFinancials ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex items-start gap-3">
                  <Lock className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div className="text-xs text-slate-600">
                    <div className="font-semibold text-slate-800">
                      Sensitive Financial Fields Restricted
                    </div>
                    <p className="mt-1">
                      Your active role does not have permission to view or edit student financial
                      records. You can still complete registration without financial data.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Sponsor & Financial Details (Restricted Access)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Funding Source
                      </label>
                      <select
                        value={form.financial.fundingSource}
                        onChange={(e) =>
                          updateField('financial', {
                            ...form.financial,
                            fundingSource: e.target.value as Student['financial']['fundingSource'],
                          })
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                      >
                        <option value="Self / Family">Self / Family</option>
                        <option value="Education Loan">Education Loan</option>
                        <option value="Scholarship">Scholarship</option>
                        <option value="Government Sponsor">Government Sponsor</option>
                        <option value="Mixed">Mixed</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Primary Sponsor Name
                      </label>
                      <input
                        type="text"
                        value={form.financial.sponsorName}
                        onChange={(e) =>
                          updateField('financial', {
                            ...form.financial,
                            sponsorName: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Sponsor Relationship
                      </label>
                      <input
                        type="text"
                        value={form.financial.sponsorRelationship}
                        onChange={(e) =>
                          updateField('financial', {
                            ...form.financial,
                            sponsorRelationship: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Currency
                      </label>
                      <input
                        type="text"
                        value={form.financial.currency}
                        onChange={(e) =>
                          updateField('financial', {
                            ...form.financial,
                            currency: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Estimated Annual Budget
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={form.financial.estimatedBudget || ''}
                        onChange={(e) =>
                          updateField('financial', {
                            ...form.financial,
                            estimatedBudget: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Liquid Funds Available
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={form.financial.liquidFundsAvailable || ''}
                        onChange={(e) =>
                          updateField('financial', {
                            ...form.financial,
                            liquidFundsAvailable: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md"
                      />
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.financial.scholarshipInterest}
                      onChange={(e) =>
                        updateField('financial', {
                          ...form.financial,
                          scholarshipInterest: e.target.checked,
                        })
                      }
                    />
                    <span>Interested in merit scholarships / tuition waivers</span>
                  </label>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Financial Notes
                    </label>
                    <textarea
                      rows={2}
                      value={form.financial.notes}
                      onChange={(e) =>
                        updateField('financial', {
                          ...form.financial,
                          notes: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                7. Review Registration Summary
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Verify details before saving the centralized student profile.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div className="space-y-2 border border-slate-200 rounded-lg p-4">
                <h3 className="font-semibold text-slate-900 text-xs uppercase tracking-wider text-slate-500">
                  Identity & Contact
                </h3>
                <div><span className="text-slate-500">Name:</span> <span className="font-medium">{form.fullName || '—'}</span></div>
                <div><span className="text-slate-500">Email:</span> {form.email || '—'}</div>
                <div><span className="text-slate-500">Phone:</span> {form.phone || '—'}</div>
                <div><span className="text-slate-500">Passport:</span> <span className="font-mono">{form.passportNumber || '—'}</span></div>
                <div><span className="text-slate-500">Nationality:</span> {form.nationality || '—'}</div>
              </div>

              <div className="space-y-2 border border-slate-200 rounded-lg p-4">
                <h3 className="font-semibold text-slate-900 text-xs uppercase tracking-wider text-slate-500">
                  Academic & Preferences
                </h3>
                <div><span className="text-slate-500">Qualifications:</span> <span className="font-mono">{form.academics.length}</span> record(s)</div>
                <div><span className="text-slate-500">English Tests:</span> <span className="font-mono">{form.englishTests.length}</span> record(s)</div>
                <div><span className="text-slate-500">Work Experience:</span> <span className="font-mono">{form.workExperiences.length}</span> record(s)</div>
                <div><span className="text-slate-500">Visa History:</span> <span className="font-mono">{form.visaHistories.length}</span> record(s)</div>
                <div>
                  <span className="text-slate-500">Targets:</span>{' '}
                  {form.targetCountries.join(', ') || 'None selected'} ({form.targetStudyLevel})
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Wizard Footer Navigation */}
        <div className="mt-8 pt-4 border-t border-slate-200 flex items-center justify-between gap-4">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>

          <div className="flex items-center gap-2.5">
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={handleNextStep}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                <span>Continue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmitFinal}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                <Check className="w-4 h-4" />
                <span>{existingStudent && existingStudent.status !== 'Draft' ? 'Save Profile Changes' : 'Complete Registration'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
