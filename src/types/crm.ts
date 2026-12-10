export type RoleKey = 'super_admin' | 'admin' | 'counsellor' | 'reviewer';

export interface RolePermissions {
  canViewFinancials: boolean;
  canManageStudents: boolean;
  canCreateApplications: boolean;
  canReviewDocuments: boolean;
  canManageTemplates: boolean;
  canManageSettings: boolean;
  canUseAI: boolean;
}

export interface RoleDefinition {
  key: RoleKey;
  name: string;
  description: string;
  permissions: RolePermissions;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: RoleKey;
  title: string;
  avatarUrl?: string;
  active: boolean;
}

export interface CountryRecord {
  id: string;
  agencyId: string;
  name: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationSettings {
  id: string;
  name: string;
  tagline: string;
  country: string;
  defaultCurrency: string;
  logoDataUrl?: string;
  logoMimeType?: string;
  brandColor?: string;
  enabledIntakes: string[];
  documentCategories: string[];
  targetDestinations: string[];
}

export type StudentStatus =
  | 'Draft'
  | 'Active'
  | 'Application In Progress'
  | 'Offer Received'
  | 'Visa Stage'
  | 'Completed'
  | 'Archived';

export interface AcademicRecord {
  id: string;
  level: 'High School' | 'Diploma' | 'Bachelor' | 'Master' | 'Other';
  institution: string;
  country: string;
  fieldOfStudy: string;
  gradingScale: string;
  score: string;
  startYear: string;
  endYear: string;
  completed: boolean;
}

export interface EnglishTestRecord {
  id: string;
  testType: 'IELTS Academic' | 'PTE Academic' | 'TOEFL iBT' | 'Duolingo' | 'MOI Letter';
  overallScore: string;
  listening?: string;
  reading?: string;
  writing?: string;
  speaking?: string;
  testDate: string;
  expiryDate?: string;
  referenceNumber?: string;
}

export interface WorkExperienceRecord {
  id: string;
  employer: string;
  jobTitle: string;
  startDate: string;
  endDate?: string;
  isCurrent: boolean;
  responsibilities: string;
}

export interface VisaHistoryRecord {
  id: string;
  country: string;
  visaType: string;
  outcome: 'Approved' | 'Refused' | 'Pending' | 'Withdrawn';
  decisionDate: string;
  refusalReason?: string;
  notes?: string;
}

export interface FinancialRecord {
  fundingSource: 'Self / Family' | 'Education Loan' | 'Scholarship' | 'Government Sponsor' | 'Mixed';
  sponsorName: string;
  sponsorRelationship: string;
  estimatedBudget: number;
  currency: string;
  liquidFundsAvailable: number;
  scholarshipInterest: boolean;
  notes: string;
}

export interface Student {
  id: string; // Internal unique ID e.g. CW-2026-001
  status: StudentStatus;
  assignedCounsellorId: string;
  lastSavedStep: number; // 0..6 for draft resumption

  // Personal
  fullName: string;
  preferredName?: string;
  dateOfBirth: string;
  gender: 'Male' | 'Female' | 'Other' | 'Prefer not to say' | '';
  nationality: string;
  passportNumber: string;
  passportExpiry: string;
  email: string;
  phone: string;
  whatsapp?: string;
  address: string;
  city: string;
  countryOfResidence: string;

  // Family & Emergency
  fatherName?: string;
  motherName?: string;
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;

  // Relational sub-records
  academics: AcademicRecord[];
  englishTests: EnglishTestRecord[];
  workExperiences: WorkExperienceRecord[];
  visaHistories: VisaHistoryRecord[];

  // Study Preferences
  targetCountries: string[];
  targetStudyLevel: string;
  targetFields: string[];
  targetIntakes: string[];
  preferredUniversities: string[];

  // Sensitive Financial Data (permission gated)
  financial: FinancialRecord;

  // Follow-up & Metadata
  leadSource: string;
  initialCounsellingSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export type DocumentRequiredStatus = 'Required' | 'Optional' | 'Not Applicable';
export type DocumentVerificationStatus = 'Missing' | 'Received' | 'Approved' | 'Rejected';

export interface DocumentVersion {
  version: number;
  fileName: string;
  fileSize?: string;
  uploadDate: string;
  status: DocumentVerificationStatus;
  remarks?: string;
}

export interface StudentDocument {
  id: string;
  studentId: string;
  documentType: string;
  category: string;
  requiredStatus: DocumentRequiredStatus;
  status: DocumentVerificationStatus;
  fileName?: string;
  fileSize?: string;
  fileType?: string;
  fileDataUrl?: string;
  uploadDate?: string;
  expiryDate?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  remarks?: string;
  isConfidentialFinancial?: boolean;
  versionHistory: DocumentVersion[];
}

export interface DocumentTemplateItem {
  id: string;
  documentType: string;
  category: string;
  requiredStatus: DocumentRequiredStatus;
  description?: string;
}

export interface DocumentTemplate {
  id: string;
  agencyId?: string;
  countryId?: string;
  name: string;
  country: string;
  studyLevel: string;
  applicationType: string;
  university: string; // 'Any' or specific university
  items: DocumentTemplateItem[];
  updatedAt: string;
}

export type ApplicationStatus =
  | 'Draft'
  | 'Checklist Pending'
  | 'Submitted'
  | 'Conditional Offer'
  | 'Unconditional Offer'
  | 'Visa Lodged'
  | 'Enrolled'
  | 'Rejected'
  | 'Withdrawn';

export interface ApplicationRequirementItem {
  id: string;
  documentType: string;
  category: string;
  requiredStatus: DocumentRequiredStatus;
  status: DocumentVerificationStatus | 'Not Applicable';
  linkedDocumentId?: string; // Links to central StudentDocument for reuse
  remarks?: string;
}

export interface ApplicationNote {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface StudentSnapshot {
  capturedAt: string;
  fullName: string;
  email: string;
  phone: string;
  passportNumber: string;
  highestQualification: string;
  englishSummary: string;
}

export interface Application {
  id: string; // e.g. APP-2026-001
  studentId: string;
  university: string;
  country: string;
  programme: string;
  intake: string;
  applicationType: string;
  deadline: string;
  assignedCounsellorId: string;
  status: ApplicationStatus;
  templateIdUsed?: string;
  templateNameSnapshot?: string;
  studentSnapshot: StudentSnapshot;
  requirementsSnapshot: ApplicationRequirementItem[];
  notes: ApplicationNote[];
  createdAt: string;
  updatedAt: string;
}

export interface CounsellingNote {
  id: string;
  studentId: string;
  authorId: string;
  authorName: string;
  category: 'Initial Consultation' | 'Course Selection' | 'Document Follow-up' | 'Visa Prep' | 'General';
  content: string;
  createdAt: string;
}

export type TaskPriority = 'High' | 'Medium' | 'Low';
export type TaskBucket = 'Overdue' | 'Due Today' | 'Upcoming' | 'Completed';

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  studentId?: string;
  applicationId?: string;
  assignedToId: string;
  dueDate: string; // YYYY-MM-DD
  priority: TaskPriority;
  status: 'Pending' | 'Completed';
  completedAt?: string;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  entityType: 'student' | 'application' | 'document' | 'task' | 'note' | 'template' | 'settings' | 'payment';
  entityId: string;
  studentId?: string;
  action: string;
  details: string;
  createdAt: string;
}

export type ActiveNavSection =
  | 'dashboard'
  | 'students'
  | 'applications'
  | 'documents'
  | 'payments'
  | 'tasks'
  | 'ai-assistant'
  | 'settings';
