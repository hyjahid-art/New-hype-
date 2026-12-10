import {
  Application,
  Student,
  StudentDocument,
  TaskBucket,
  TaskItem,
} from '../types/crm';

export function getTodayISO(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatShortDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(dateStr?: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface DuplicateMatch {
  student: Student;
  matchedFields: ('Phone' | 'Email' | 'Passport')[];
}

function normalizePhone(val: string): string {
  return val.replace(/[\s\-()+]/g, '').replace(/^0+/, '');
}

export function findPotentialDuplicates(
  students: Student[],
  candidate: { phone?: string; email?: string; passportNumber?: string },
  excludeStudentId?: string
): DuplicateMatch[] {
  const normPhone = candidate.phone ? normalizePhone(candidate.phone) : '';
  const normEmail = candidate.email ? candidate.email.trim().toLowerCase() : '';
  const normPassport = candidate.passportNumber
    ? candidate.passportNumber.trim().toUpperCase().replace(/\s+/g, '')
    : '';

  const matches: DuplicateMatch[] = [];

  for (const s of students) {
    if (excludeStudentId && s.id === excludeStudentId) continue;
    const matchedFields: ('Phone' | 'Email' | 'Passport')[] = [];

    if (normPhone.length >= 6 && normalizePhone(s.phone) === normPhone) {
      matchedFields.push('Phone');
    }
    if (normEmail && s.email.trim().toLowerCase() === normEmail) {
      matchedFields.push('Email');
    }
    if (
      normPassport.length >= 5 &&
      s.passportNumber.trim().toUpperCase().replace(/\s+/g, '') === normPassport
    ) {
      matchedFields.push('Passport');
    }

    if (matchedFields.length > 0) {
      matches.push({ student: s, matchedFields });
    }
  }

  return matches;
}

export function isDocumentExpired(doc: Pick<StudentDocument, 'expiryDate'>): boolean {
  if (!doc.expiryDate) return false;
  return doc.expiryDate < getTodayISO();
}

export function isDocumentExpiringSoon(doc: Pick<StudentDocument, 'expiryDate'>): boolean {
  if (!doc.expiryDate) return false;
  const today = getTodayISO();
  const in30Days = addDaysISO(30);
  return doc.expiryDate >= today && doc.expiryDate <= in30Days;
}

/**
 * Business Rules:
 * - Optional and Not Applicable documents are excluded from missing-document calculations.
 * - Required documents with status 'Missing' or 'Rejected' are counted as missing/action-needed.
 */
export function getMissingRequiredDocuments(docs: StudentDocument[]): StudentDocument[] {
  return docs.filter(
    (d) =>
      d.requiredStatus === 'Required' &&
      (d.status === 'Missing' || d.status === 'Rejected')
  );
}

export function getApplicationMissingCount(app: Application): number {
  return app.requirementsSnapshot.filter(
    (r) =>
      r.requiredStatus === 'Required' &&
      r.status !== 'Not Applicable' &&
      (r.status === 'Missing' || r.status === 'Rejected')
  ).length;
}

export function getApplicationCompletionPct(app: Application): number {
  const required = app.requirementsSnapshot.filter(
    (r) => r.requiredStatus === 'Required' && r.status !== 'Not Applicable'
  );
  if (required.length === 0) return 100;
  const satisfied = required.filter((r) => r.status === 'Approved' || r.status === 'Received').length;
  return Math.round((satisfied / required.length) * 100);
}

export function getTaskBucket(task: TaskItem): TaskBucket {
  if (task.status === 'Completed') return 'Completed';
  const today = getTodayISO();
  if (task.dueDate < today) return 'Overdue';
  if (task.dueDate === today) return 'Due Today';
  return 'Upcoming';
}

export function computeStudentProfileCompleteness(student: Student): number {
  const checks = [
    Boolean(student.fullName && student.email && student.phone),
    Boolean(student.dateOfBirth && student.nationality && student.passportNumber),
    Boolean(student.emergencyContactName && student.emergencyContactPhone),
    student.academics.length > 0,
    student.englishTests.length > 0,
    student.targetCountries.length > 0 && Boolean(student.targetStudyLevel),
    Boolean(student.assignedCounsellorId),
  ];
  const passed = checks.filter(Boolean).length;
  return Math.round((passed / checks.length) * 100);
}

export function isActiveApplicationStatus(status: Application['status']): boolean {
  return !['Enrolled', 'Rejected', 'Withdrawn'].includes(status);
}

export function isCompletedApplicationStatus(status: Application['status']): boolean {
  return status === 'Enrolled';
}

export function generateNextStudentId(students: Student[]): string {
  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const s of students) {
    const match = s.id.match(/CW-\d{4}-(\d+)/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `CW-${year}-${String(maxNum + 1).padStart(3, '0')}`;
}

export function generateNextApplicationId(apps: Application[]): string {
  const year = new Date().getFullYear();
  let maxNum = 0;
  for (const a of apps) {
    const match = a.id.match(/APP-\d{4}-(\d+)/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `APP-${year}-${String(maxNum + 1).padStart(3, '0')}`;
}
