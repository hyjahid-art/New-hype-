import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActivityLog,
  Application,
  ApplicationNote,
  ApplicationRequirementItem,
  ApplicationStatus,
  CounsellingNote,
  CountryRecord,
  DocumentRequiredStatus,
  DocumentTemplate,
  DocumentVerificationStatus,
  OrganizationSettings,
  RoleDefinition,
  RoleKey,
  RolePermissions,
  Student,
  StudentDocument,
  TaskItem,
  UserAccount,
} from '../types/crm';
import { createInitialWorkspaceState, WorkspaceState } from '../data/seedData';
import {
  generateNextApplicationId,
  generateNextStudentId,
} from '../utils/crmRules';

const STORAGE_KEY = 'cw_workspace_state_v1';
const AGENCY_STORAGE_KEY = 'cw_active_agency_id_v1';

interface WorkspaceServerPayload {
  branding: {
    agencyId: string;
    name: string;
    tagline: string;
    country: string;
    defaultCurrency: string;
    logoDataUrl?: string;
    logoMimeType?: string;
    brandColor?: string;
    updatedAt: string;
  };
  countries: CountryRecord[];
  templates: DocumentTemplate[];
}

interface WorkspaceContextValue {
  state: WorkspaceState;
  activeAgencyId: string;
  setActiveAgencyId: (agencyId: string) => void;
  countries: CountryRecord[];
  currentUser: UserAccount;
  currentRole: RoleDefinition;
  permissions: RolePermissions;
  switchCurrentUser: (userId: string) => void;
  resetDemoData: () => void;
  refreshWorkspaceSync: () => Promise<void>;

  // Centralized Countries & Branding
  addCountry: (name: string) => Promise<CountryRecord>;
  toggleCountryActive: (countryId: string, active: boolean) => Promise<void>;
  updateAgencyBranding: (patch: {
    name?: string;
    tagline?: string;
    country?: string;
    defaultCurrency?: string;
    logoDataUrl?: string | null;
    logoMimeType?: string | null;
    brandColor?: string | null;
  }) => Promise<void>;

  // Students
  saveStudent: (studentData: Omit<Student, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Student;
  updateStudentStatus: (studentId: string, status: Student['status']) => void;
  assignStudentCounsellor: (studentId: string, counsellorId: string) => void;

  // Documents
  addOrUploadDocument: (params: {
    studentId: string;
    existingDocId?: string;
    documentType: string;
    category: string;
    requiredStatus: DocumentRequiredStatus;
    fileName?: string;
    fileSize?: string;
    fileType?: string;
    fileDataUrl?: string;
    expiryDate?: string;
    remarks?: string;
    isConfidentialFinancial?: boolean;
  }) => StudentDocument;
  reviewDocument: (params: {
    documentId: string;
    decision: 'Approved' | 'Rejected';
    rejectionReason?: string;
    remarks?: string;
  }) => void;
  updateDocumentRequiredStatus: (documentId: string, requiredStatus: DocumentRequiredStatus) => void;

  // Templates
  saveTemplate: (tpl: Omit<DocumentTemplate, 'id' | 'updatedAt'> & { id?: string }) => DocumentTemplate;
  deleteTemplate: (templateId: string) => void;

  // Applications
  createApplication: (params: {
    studentId: string;
    university: string;
    country: string;
    programme: string;
    intake: string;
    applicationType: string;
    deadline: string;
    assignedCounsellorId: string;
    templateId?: string;
    customRequirements: ApplicationRequirementItem[];
  }) => Application;
  updateApplicationStatus: (applicationId: string, status: ApplicationStatus) => void;
  updateApplicationRequirement: (
    applicationId: string,
    requirementId: string,
    patch: Partial<ApplicationRequirementItem>
  ) => void;
  addApplicationNote: (applicationId: string, content: string) => void;

  // Notes & Tasks
  addCounsellingNote: (params: {
    studentId: string;
    category: CounsellingNote['category'];
    content: string;
  }) => void;
  createTask: (params: Omit<TaskItem, 'id' | 'createdAt' | 'status'>) => void;
  toggleTaskComplete: (taskId: string) => void;
  deleteTask: (taskId: string) => void;

  // Settings & RBAC
  updateOrganization: (patch: Partial<OrganizationSettings>) => void;
  updateRolePermissions: (roleKey: RoleKey, patch: Partial<RolePermissions>) => void;
  saveUserAccount: (user: Omit<UserAccount, 'id'> & { id?: string }) => void;

  // Audit
  appendActivityLog: (entry: Omit<ActivityLog, 'id' | 'actorId' | 'actorName' | 'createdAt'>) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function loadState(): WorkspaceState {
  const initial = createInitialWorkspaceState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceState;
      if (
        parsed &&
        parsed.organization &&
        Array.isArray(parsed.students) &&
        Array.isArray(parsed.users) &&
        parsed.users.length > 0 &&
        Array.isArray(parsed.roles) &&
        parsed.roles.length > 0 &&
        Array.isArray(parsed.applications) &&
        Array.isArray(parsed.documents) &&
        Array.isArray(parsed.templates) &&
        Array.isArray(parsed.tasks) &&
        Array.isArray(parsed.counsellingNotes) &&
        Array.isArray(parsed.activityLogs)
      ) {
        return {
          ...initial,
          ...parsed,
          users: parsed.users.map((u) => {
            const seeded = initial.users.find((su) => su.id === u.id);
            if (u.avatarUrl?.startsWith('/src/assets/') && seeded?.avatarUrl) {
              return { ...u, avatarUrl: seeded.avatarUrl };
            }
            return u;
          }),
        };
      }
    }
  } catch {
    // Fallback to initial seed data if localStorage is unavailable or malformed
  }
  return initial;
}

function loadInitialAgencyId(): string {
  try {
    const saved = localStorage.getItem(AGENCY_STORAGE_KEY);
    if (saved && /^[a-zA-Z0-9_-]{2,64}$/.test(saved)) {
      return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return 'org-meridian-01';
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(() => loadState());
  const [activeAgencyId, setActiveAgencyIdState] = useState<string>(() => loadInitialAgencyId());
  const [countries, setCountries] = useState<CountryRecord[]>(() =>
    state.organization.targetDestinations.map((name, idx) => ({
      id: `cty-seed-${idx}`,
      agencyId: 'org-meridian-01',
      name,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }))
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors safely
    }
  }, [state]);

  const currentUser = useMemo(() => {
    return state.users.find((u) => u.id === state.currentUserId) || state.users[0];
  }, [state.users, state.currentUserId]);

  const currentRole = useMemo(() => {
    return state.roles.find((r) => r.key === currentUser.role) || state.roles[0];
  }, [state.roles, currentUser]);

  const permissions = currentRole.permissions;

  const setActiveAgencyId = useCallback((agencyId: string) => {
    setActiveAgencyIdState(agencyId);
    try {
      localStorage.setItem(AGENCY_STORAGE_KEY, agencyId);
    } catch {
      // ignore storage errors
    }
  }, []);

  const applyServerWorkspacePayload = useCallback((payload: WorkspaceServerPayload) => {
    setCountries(payload.countries);
    const activeCountryNames = payload.countries
      .filter((c) => c.active)
      .map((c) => c.name);
    setState((prev) => ({
      ...prev,
      organization: {
        ...prev.organization,
        id: payload.branding.agencyId,
        name: payload.branding.name,
        tagline: payload.branding.tagline,
        country: payload.branding.country,
        defaultCurrency: payload.branding.defaultCurrency,
        logoDataUrl: payload.branding.logoDataUrl,
        logoMimeType: payload.branding.logoMimeType,
        brandColor: payload.branding.brandColor,
        targetDestinations:
          activeCountryNames.length > 0
            ? activeCountryNames
            : prev.organization.targetDestinations,
      },
      templates: payload.templates,
    }));
  }, []);

  const workspaceApiFetch = useCallback(
    async <T,>(path: string, options?: RequestInit): Promise<T> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-agency-id': activeAgencyId,
        'x-user-id': currentUser.id,
        'x-user-name': currentUser.name,
        'x-can-manage-settings': permissions.canManageSettings ? 'true' : 'false',
        'x-can-manage-templates': permissions.canManageTemplates ? 'true' : 'false',
        'x-can-manage-students': permissions.canManageStudents ? 'true' : 'false',
        ...(options?.headers as Record<string, string> | undefined),
      };
      const res = await fetch(`/api/workspace${path}`, {
        ...options,
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Workspace request failed (${res.status})`);
      }
      return data as T;
    },
    [
      activeAgencyId,
      currentUser.id,
      currentUser.name,
      permissions.canManageSettings,
      permissions.canManageTemplates,
      permissions.canManageStudents,
    ]
  );

  const refreshWorkspaceSync = useCallback(async () => {
    try {
      const payload = await workspaceApiFetch<WorkspaceServerPayload>('/state');
      applyServerWorkspacePayload(payload);
    } catch {
      // Fall back cleanly if offline
    }
  }, [workspaceApiFetch, applyServerWorkspacePayload]);

  useEffect(() => {
    refreshWorkspaceSync();
  }, [refreshWorkspaceSync]);

  const makeLog = (
    prev: WorkspaceState,
    entry: Omit<ActivityLog, 'id' | 'actorId' | 'actorName' | 'createdAt'>
  ): ActivityLog => {
    const actor = prev.users.find((u) => u.id === prev.currentUserId) || prev.users[0];
    return {
      ...entry,
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: actor.id,
      actorName: actor.name,
      createdAt: new Date().toISOString(),
    };
  };

  const switchCurrentUser = (userId: string) => {
    setState((prev) => ({
      ...prev,
      currentUserId: userId,
    }));
  };

  const resetDemoData = () => {
    const fresh = createInitialWorkspaceState();
    setState(fresh);
  };

  const appendActivityLog: WorkspaceContextValue['appendActivityLog'] = (entry) => {
    setState((prev) => ({
      ...prev,
      activityLogs: [makeLog(prev, entry), ...prev.activityLogs].slice(0, 200),
    }));
  };

  const saveStudent: WorkspaceContextValue['saveStudent'] = (studentData) => {
    const now = new Date().toISOString();
    const existing = studentData.id
      ? state.students.find((s) => s.id === studentData.id)
      : undefined;

    const savedStudent: Student = existing
      ? {
          ...existing,
          ...studentData,
          id: existing.id,
          createdAt: existing.createdAt,
          updatedAt: now,
        }
      : {
          ...studentData,
          id: generateNextStudentId(state.students),
          createdAt: now,
          updatedAt: now,
        };

    setState((prev) => {
      const existingIndex = prev.students.findIndex((s) => s.id === savedStudent.id);
      if (existingIndex >= 0) {
        const updatedStudents = [...prev.students];
        updatedStudents[existingIndex] = savedStudent;

        const log = makeLog(prev, {
          entityType: 'student',
          entityId: savedStudent.id,
          studentId: savedStudent.id,
          action: savedStudent.status === 'Draft' ? 'Draft Profile Updated' : 'Student Profile Updated',
          details: `Updated profile for ${savedStudent.fullName || savedStudent.id}.`,
        });

        return {
          ...prev,
          students: updatedStudents,
          activityLogs: [log, ...prev.activityLogs].slice(0, 200),
        };
      } else {
        const log = makeLog(prev, {
          entityType: 'student',
          entityId: savedStudent.id,
          studentId: savedStudent.id,
          action: savedStudent.status === 'Draft' ? 'Draft Profile Created' : 'Student Registered',
          details: `Created ${savedStudent.status === 'Draft' ? 'draft' : 'central'} record for ${savedStudent.fullName || savedStudent.id} (${savedStudent.id}).`,
        });

        return {
          ...prev,
          students: [savedStudent, ...prev.students],
          activityLogs: [log, ...prev.activityLogs].slice(0, 200),
        };
      }
    });

    return savedStudent;
  };

  const updateStudentStatus = (studentId: string, status: Student['status']) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const target = prev.students.find((s) => s.id === studentId);
      if (!target) return prev;
      const log = makeLog(prev, {
        entityType: 'student',
        entityId: studentId,
        studentId,
        action: 'Student Status Updated',
        details: `Changed ${target.fullName} status from ${target.status} to ${status}.`,
      });
      return {
        ...prev,
        students: prev.students.map((s) =>
          s.id === studentId ? { ...s, status, updatedAt: now } : s
        ),
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });
  };

  const assignStudentCounsellor = (studentId: string, counsellorId: string) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const target = prev.students.find((s) => s.id === studentId);
      const counsellor = prev.users.find((u) => u.id === counsellorId);
      if (!target || !counsellor) return prev;
      const log = makeLog(prev, {
        entityType: 'student',
        entityId: studentId,
        studentId,
        action: 'Counsellor Assigned',
        details: `Assigned ${counsellor.name} to ${target.fullName}.`,
      });
      return {
        ...prev,
        students: prev.students.map((s) =>
          s.id === studentId
            ? { ...s, assignedCounsellorId: counsellorId, updatedAt: now }
            : s
        ),
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });
  };

  const addOrUploadDocument: WorkspaceContextValue['addOrUploadDocument'] = (params) => {
    const today = new Date().toISOString().slice(0, 10);
    const existing = params.existingDocId
      ? state.documents.find((d) => d.id === params.existingDocId)
      : state.documents.find(
          (d) =>
            d.studentId === params.studentId &&
            d.documentType.toLowerCase() === params.documentType.toLowerCase()
        );

    const hasFile = Boolean(params.fileName);
    const nextStatus: DocumentVerificationStatus = hasFile ? 'Received' : 'Missing';
    const nextVersionNumber = existing ? existing.versionHistory.length + 1 : 1;

    const resultDoc: StudentDocument = existing
      ? {
          ...existing,
          category: params.category,
          requiredStatus: params.requiredStatus,
          status: hasFile ? 'Received' : existing.status,
          fileName: params.fileName ?? existing.fileName,
          fileSize: params.fileSize ?? existing.fileSize,
          fileType: params.fileType ?? existing.fileType,
          fileDataUrl: params.fileDataUrl ?? existing.fileDataUrl,
          uploadDate: hasFile ? today : existing.uploadDate,
          expiryDate: params.expiryDate !== undefined ? params.expiryDate : existing.expiryDate,
          rejectionReason: hasFile ? undefined : existing.rejectionReason,
          remarks: params.remarks ?? existing.remarks,
          isConfidentialFinancial:
            params.isConfidentialFinancial ??
            (params.category === 'Financial' || existing.isConfidentialFinancial),
          versionHistory: hasFile
            ? [
                ...existing.versionHistory,
                {
                  version: nextVersionNumber,
                  fileName: params.fileName!,
                  fileSize: params.fileSize,
                  uploadDate: today,
                  status: 'Received' as DocumentVerificationStatus,
                  remarks: params.remarks,
                },
              ]
            : existing.versionHistory,
        }
      : {
          id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          studentId: params.studentId,
          documentType: params.documentType,
          category: params.category,
          requiredStatus: params.requiredStatus,
          status: nextStatus,
          fileName: params.fileName,
          fileSize: params.fileSize,
          fileType: params.fileType,
          fileDataUrl: params.fileDataUrl,
          uploadDate: hasFile ? today : undefined,
          expiryDate: params.expiryDate,
          remarks: params.remarks,
          isConfidentialFinancial:
            params.isConfidentialFinancial ?? params.category === 'Financial',
          versionHistory: hasFile
            ? [
                {
                  version: 1,
                  fileName: params.fileName!,
                  fileSize: params.fileSize,
                  uploadDate: today,
                  status: 'Received',
                  remarks: params.remarks,
                },
              ]
            : [],
        };

    setState((prev) => {
      const existsInPrev = prev.documents.some((d) => d.id === resultDoc.id);
      if (existsInPrev) {
        const updatedApps = prev.applications.map((app) => {
          if (app.studentId !== params.studentId) return app;
          let changed = false;
          const nextReqs = app.requirementsSnapshot.map((req) => {
            if (req.linkedDocumentId === resultDoc.id && hasFile) {
              changed = true;
              return { ...req, status: 'Received' as DocumentVerificationStatus };
            }
            return req;
          });
          return changed ? { ...app, requirementsSnapshot: nextReqs } : app;
        });

        const log = makeLog(prev, {
          entityType: 'document',
          entityId: resultDoc.id,
          studentId: params.studentId,
          action: hasFile ? `Document Uploaded (v${nextVersionNumber})` : 'Document Requirement Updated',
          details: hasFile
            ? `Uploaded ${params.fileName} for ${resultDoc.documentType}.`
            : `Updated metadata for ${resultDoc.documentType}.`,
        });

        return {
          ...prev,
          documents: prev.documents.map((d) => (d.id === resultDoc.id ? resultDoc : d)),
          applications: updatedApps,
          activityLogs: [log, ...prev.activityLogs].slice(0, 200),
        };
      } else {
        const log = makeLog(prev, {
          entityType: 'document',
          entityId: resultDoc.id,
          studentId: params.studentId,
          action: hasFile ? 'Document Uploaded' : 'Document Requested',
          details: hasFile
            ? `Uploaded ${params.fileName} (${params.documentType}).`
            : `Added required document slot: ${params.documentType}.`,
        });

        return {
          ...prev,
          documents: [resultDoc, ...prev.documents],
          activityLogs: [log, ...prev.activityLogs].slice(0, 200),
        };
      }
    });

    return resultDoc;
  };

  const reviewDocument: WorkspaceContextValue['reviewDocument'] = ({
    documentId,
    decision,
    rejectionReason,
    remarks,
  }) => {
    const today = new Date().toISOString().slice(0, 10);
    setState((prev) => {
      const target = prev.documents.find((d) => d.id === documentId);
      if (!target) return prev;
      const reviewer = prev.users.find((u) => u.id === prev.currentUserId) || prev.users[0];

      const updatedHistory = [...target.versionHistory];
      if (updatedHistory.length > 0) {
        const lastIdx = updatedHistory.length - 1;
        updatedHistory[lastIdx] = {
          ...updatedHistory[lastIdx],
          status: decision,
          remarks: decision === 'Rejected' ? rejectionReason : remarks,
        };
      }

      const updatedDoc: StudentDocument = {
        ...target,
        status: decision,
        reviewedBy: reviewer.name,
        reviewedAt: today,
        rejectionReason: decision === 'Rejected' ? rejectionReason : undefined,
        remarks: remarks ?? target.remarks,
        versionHistory: updatedHistory,
      };

      const updatedApps = prev.applications.map((app) => {
        if (app.studentId !== target.studentId) return app;
        let changed = false;
        const nextReqs = app.requirementsSnapshot.map((req) => {
          if (req.linkedDocumentId === target.id) {
            changed = true;
            return { ...req, status: decision };
          }
          return req;
        });
        return changed ? { ...app, requirementsSnapshot: nextReqs } : app;
      });

      const log = makeLog(prev, {
        entityType: 'document',
        entityId: target.id,
        studentId: target.studentId,
        action: `Document ${decision}`,
        details:
          decision === 'Rejected'
            ? `Rejected ${target.documentType}: ${rejectionReason}`
            : `Approved ${target.documentType}.`,
      });

      return {
        ...prev,
        documents: prev.documents.map((d) => (d.id === documentId ? updatedDoc : d)),
        applications: updatedApps,
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });
  };

  const updateDocumentRequiredStatus = (
    documentId: string,
    requiredStatus: DocumentRequiredStatus
  ) => {
    setState((prev) => ({
      ...prev,
      documents: prev.documents.map((d) =>
        d.id === documentId ? { ...d, requiredStatus } : d
      ),
    }));
  };

  const addCountry: WorkspaceContextValue['addCountry'] = async (name) => {
    const res = await workspaceApiFetch<{ created: CountryRecord; state: WorkspaceServerPayload }>(
      '/countries',
      {
        method: 'POST',
        body: JSON.stringify({ name }),
      }
    );
    applyServerWorkspacePayload(res.state);
    appendActivityLog({
      entityType: 'settings',
      entityId: res.created.id,
      action: 'Destination Country Added',
      details: `Added "${res.created.name}" to centralized country registry.`,
    });
    return res.created;
  };

  const toggleCountryActive: WorkspaceContextValue['toggleCountryActive'] = async (
    countryId,
    active
  ) => {
    const res = await workspaceApiFetch<{ state: WorkspaceServerPayload }>(
      `/countries/${encodeURIComponent(countryId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      }
    );
    applyServerWorkspacePayload(res.state);
  };

  const updateAgencyBranding: WorkspaceContextValue['updateAgencyBranding'] = async (patch) => {
    const res = await workspaceApiFetch<{ state: WorkspaceServerPayload }>('/branding', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    applyServerWorkspacePayload(res.state);
    appendActivityLog({
      entityType: 'settings',
      entityId: activeAgencyId,
      action:
        patch.logoDataUrl === null
          ? 'Agency Logo Removed'
          : patch.logoDataUrl
            ? 'Agency Logo Updated'
            : 'Agency Branding Updated',
      details:
        patch.logoDataUrl === null
          ? 'Removed custom company logo.'
          : patch.logoDataUrl
            ? 'Uploaded updated agency company logo.'
            : 'Updated agency organization branding.',
    });
  };

  const saveTemplate: WorkspaceContextValue['saveTemplate'] = (tpl) => {
    const now = new Date().toISOString();
    const saved: DocumentTemplate = {
      ...tpl,
      agencyId: activeAgencyId,
      id: tpl.id || `tpl-${Date.now()}`,
      updatedAt: now,
    };

    setState((prev) => {
      const existingIdx = prev.templates.findIndex((t) => t.id === saved.id);
      if (existingIdx >= 0) {
        const nextTemplates = [...prev.templates];
        nextTemplates[existingIdx] = saved;
        const log = makeLog(prev, {
          entityType: 'template',
          entityId: saved.id,
          action: 'Template Updated',
          details: `Updated document requirement template "${saved.name}". Existing application snapshots remain preserved.`,
        });
        return {
          ...prev,
          templates: nextTemplates,
          activityLogs: [log, ...prev.activityLogs].slice(0, 200),
        };
      } else {
        const log = makeLog(prev, {
          entityType: 'template',
          entityId: saved.id,
          action: 'Template Created',
          details: `Created document requirement template "${saved.name}".`,
        });
        return {
          ...prev,
          templates: [saved, ...prev.templates],
          activityLogs: [log, ...prev.activityLogs].slice(0, 200),
        };
      }
    });

    workspaceApiFetch<{ saved: DocumentTemplate; state: WorkspaceServerPayload }>('/templates', {
      method: 'POST',
      body: JSON.stringify(saved),
    })
      .then((res) => applyServerWorkspacePayload(res.state))
      .catch(() => {
        // Keep optimistic UI state if offline
      });

    return saved;
  };

  const deleteTemplate = (templateId: string) => {
    setState((prev) => {
      const target = prev.templates.find((t) => t.id === templateId);
      if (!target) return prev;
      const log = makeLog(prev, {
        entityType: 'template',
        entityId: templateId,
        action: 'Template Deleted',
        details: `Removed template "${target.name}". Existing application checklists unaffected.`,
      });
      return {
        ...prev,
        templates: prev.templates.filter((t) => t.id !== templateId),
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });

    workspaceApiFetch<{ state: WorkspaceServerPayload }>(
      `/templates/${encodeURIComponent(templateId)}`,
      { method: 'DELETE' }
    )
      .then((res) => applyServerWorkspacePayload(res.state))
      .catch(() => {
        // Keep optimistic UI state if offline
      });
  };

  const createApplication: WorkspaceContextValue['createApplication'] = (params) => {
    const now = new Date().toISOString();
    const student = state.students.find((s) => s.id === params.studentId);
    const tpl = params.templateId
      ? state.templates.find((t) => t.id === params.templateId)
      : undefined;
    const appId = generateNextApplicationId(state.applications);

    const highestAc = student?.academics[0];
    const latestEng = student?.englishTests[0];

    const createdApp: Application = {
      id: appId,
      studentId: params.studentId,
      university: params.university,
      country: params.country,
      programme: params.programme,
      intake: params.intake,
      applicationType: params.applicationType,
      deadline: params.deadline,
      assignedCounsellorId: params.assignedCounsellorId,
      status: 'Checklist Pending',
      templateIdUsed: tpl?.id,
      templateNameSnapshot: tpl?.name,
      studentSnapshot: {
        capturedAt: now,
        fullName: student?.fullName || 'Unknown Student',
        email: student?.email || '',
        phone: student?.phone || '',
        passportNumber: student?.passportNumber || '',
        highestQualification: highestAc
          ? `${highestAc.level} in ${highestAc.fieldOfStudy} (${highestAc.score})`
          : 'Not recorded at creation',
        englishSummary: latestEng
          ? `${latestEng.testType} ${latestEng.overallScore}`
          : 'Not recorded at creation',
      },
      requirementsSnapshot: params.customRequirements,
      notes: [],
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => {
      const log = makeLog(prev, {
        entityType: 'application',
        entityId: appId,
        studentId: params.studentId,
        action: 'Application Created',
        details: `Created ${appId} for ${params.university} (${params.programme}) reusing central student profile.`,
      });

      const updatedStudents = prev.students.map((s) =>
        s.id === params.studentId && (s.status === 'Active' || s.status === 'Draft')
          ? { ...s, status: 'Application In Progress' as Student['status'], updatedAt: now }
          : s
      );

      return {
        ...prev,
        applications: [createdApp, ...prev.applications],
        students: updatedStudents,
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });

    return createdApp;
  };

  const updateApplicationStatus = (applicationId: string, status: ApplicationStatus) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const app = prev.applications.find((a) => a.id === applicationId);
      if (!app) return prev;
      const log = makeLog(prev, {
        entityType: 'application',
        entityId: applicationId,
        studentId: app.studentId,
        action: 'Application Status Updated',
        details: `Updated ${app.university} (${applicationId}) status from ${app.status} to ${status}.`,
      });
      return {
        ...prev,
        applications: prev.applications.map((a) =>
          a.id === applicationId ? { ...a, status, updatedAt: now } : a
        ),
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });
  };

  const updateApplicationRequirement: WorkspaceContextValue['updateApplicationRequirement'] = (
    applicationId,
    requirementId,
    patch
  ) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      applications: prev.applications.map((app) => {
        if (app.id !== applicationId) return app;
        return {
          ...app,
          updatedAt: now,
          requirementsSnapshot: app.requirementsSnapshot.map((r) =>
            r.id === requirementId ? { ...r, ...patch } : r
          ),
        };
      }),
    }));
  };

  const addApplicationNote = (applicationId: string, content: string) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const app = prev.applications.find((a) => a.id === applicationId);
      if (!app) return prev;
      const actor = prev.users.find((u) => u.id === prev.currentUserId) || prev.users[0];
      const newNote: ApplicationNote = {
        id: `an-${Date.now()}`,
        authorId: actor.id,
        authorName: actor.name,
        content,
        createdAt: now,
      };
      const log = makeLog(prev, {
        entityType: 'application',
        entityId: applicationId,
        studentId: app.studentId,
        action: 'Application Note Added',
        details: `Added note to ${app.university} (${applicationId}).`,
      });
      return {
        ...prev,
        applications: prev.applications.map((a) =>
          a.id === applicationId
            ? { ...a, notes: [newNote, ...a.notes], updatedAt: now }
            : a
        ),
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });
  };

  const addCounsellingNote: WorkspaceContextValue['addCounsellingNote'] = ({
    studentId,
    category,
    content,
  }) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const actor = prev.users.find((u) => u.id === prev.currentUserId) || prev.users[0];
      const note: CounsellingNote = {
        id: `cn-${Date.now()}`,
        studentId,
        authorId: actor.id,
        authorName: actor.name,
        category,
        content,
        createdAt: now,
      };
      const student = prev.students.find((s) => s.id === studentId);
      const log = makeLog(prev, {
        entityType: 'note',
        entityId: note.id,
        studentId,
        action: 'Counselling Note Recorded',
        details: `Added ${category} note for ${student?.fullName || studentId}.`,
      });
      return {
        ...prev,
        counsellingNotes: [note, ...prev.counsellingNotes],
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });
  };

  const createTask: WorkspaceContextValue['createTask'] = (params) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const task: TaskItem = {
        ...params,
        id: `tsk-${Date.now()}`,
        status: 'Pending',
        createdAt: now,
      };
      const log = makeLog(prev, {
        entityType: 'task',
        entityId: task.id,
        studentId: task.studentId,
        action: 'Follow-Up Task Created',
        details: `Scheduled "${task.title}" due ${task.dueDate}.`,
      });
      return {
        ...prev,
        tasks: [task, ...prev.tasks],
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });
  };

  const toggleTaskComplete = (taskId: string) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const target = prev.tasks.find((t) => t.id === taskId);
      if (!target) return prev;
      const nextStatus = target.status === 'Completed' ? 'Pending' : 'Completed';
      const log = makeLog(prev, {
        entityType: 'task',
        entityId: taskId,
        studentId: target.studentId,
        action: nextStatus === 'Completed' ? 'Task Completed' : 'Task Reopened',
        details: `${nextStatus === 'Completed' ? 'Completed' : 'Reopened'} task "${target.title}".`,
      });
      return {
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: nextStatus,
                completedAt: nextStatus === 'Completed' ? now : undefined,
              }
            : t
        ),
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });
  };

  const deleteTask = (taskId: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
  };

  const updateOrganization = (patch: Partial<OrganizationSettings>) => {
    setState((prev) => {
      const log = makeLog(prev, {
        entityType: 'settings',
        entityId: prev.organization.id,
        action: 'Organization Settings Updated',
        details: 'Updated consultancy configuration.',
      });
      return {
        ...prev,
        organization: { ...prev.organization, ...patch },
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });

    if (
      patch.name !== undefined ||
      patch.tagline !== undefined ||
      patch.country !== undefined ||
      patch.defaultCurrency !== undefined ||
      patch.logoDataUrl !== undefined ||
      patch.brandColor !== undefined
    ) {
      workspaceApiFetch<{ state: WorkspaceServerPayload }>('/branding', {
        method: 'PATCH',
        body: JSON.stringify({
          name: patch.name,
          tagline: patch.tagline,
          country: patch.country,
          defaultCurrency: patch.defaultCurrency,
          logoDataUrl: patch.logoDataUrl,
          logoMimeType: patch.logoMimeType,
          brandColor: patch.brandColor,
        }),
      })
        .then((res) => applyServerWorkspacePayload(res.state))
        .catch(() => {
          // Keep optimistic local updates cleanly
        });
    }
  };

  const updateRolePermissions = (roleKey: RoleKey, patch: Partial<RolePermissions>) => {
    setState((prev) => {
      const role = prev.roles.find((r) => r.key === roleKey);
      const log = makeLog(prev, {
        entityType: 'settings',
        entityId: roleKey,
        action: 'Role Permissions Updated',
        details: `Updated permissions for ${role?.name || roleKey}.`,
      });
      return {
        ...prev,
        roles: prev.roles.map((r) =>
          r.key === roleKey ? { ...r, permissions: { ...r.permissions, ...patch } } : r
        ),
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });
  };

  const saveUserAccount: WorkspaceContextValue['saveUserAccount'] = (user) => {
    setState((prev) => {
      const existingIdx = user.id ? prev.users.findIndex((u) => u.id === user.id) : -1;
      if (existingIdx >= 0) {
        const nextUsers = [...prev.users];
        nextUsers[existingIdx] = { ...nextUsers[existingIdx], ...user, id: user.id! };
        return { ...prev, users: nextUsers };
      }
      const newUser: UserAccount = {
        ...user,
        id: `usr-${Date.now()}`,
      };
      const log = makeLog(prev, {
        entityType: 'settings',
        entityId: newUser.id,
        action: 'User Account Created',
        details: `Added team member ${newUser.name} (${newUser.role}).`,
      });
      return {
        ...prev,
        users: [...prev.users, newUser],
        activityLogs: [log, ...prev.activityLogs].slice(0, 200),
      };
    });
  };

  return (
    <WorkspaceContext.Provider
      value={{
        state,
        activeAgencyId,
        setActiveAgencyId,
        countries,
        currentUser,
        currentRole,
        permissions,
        switchCurrentUser,
        resetDemoData,
        refreshWorkspaceSync,
        addCountry,
        toggleCountryActive,
        updateAgencyBranding,
        saveStudent,
        updateStudentStatus,
        assignStudentCounsellor,
        addOrUploadDocument,
        reviewDocument,
        updateDocumentRequiredStatus,
        saveTemplate,
        deleteTemplate,
        createApplication,
        updateApplicationStatus,
        updateApplicationRequirement,
        addApplicationNote,
        addCounsellingNote,
        createTask,
        toggleTaskComplete,
        deleteTask,
        updateOrganization,
        updateRolePermissions,
        saveUserAccount,
        appendActivityLog,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
