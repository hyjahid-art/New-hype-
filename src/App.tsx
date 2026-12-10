import React, { useMemo, useState } from 'react';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { FinanceProvider } from './context/FinanceContext';
import { ActiveNavSection } from './types/crm';
import { LayoutShell } from './components/LayoutShell';
import { DashboardView } from './components/DashboardView';
import { StudentDirectoryView } from './components/StudentDirectoryView';
import { StudentRegistrationWizard } from './components/StudentRegistrationWizard';
import { ProfileTab, StudentProfileView } from './components/StudentProfileView';
import { ApplicationsView } from './components/ApplicationsView';
import { DocumentsView } from './components/DocumentsView';
import { TasksView } from './components/TasksView';
import { AiAssistantView } from './components/AiAssistantView';
import { SettingsView } from './components/SettingsView';
import { PaymentsView } from './components/finance/PaymentsView';

function WorkspaceApp() {
  const { state } = useWorkspace();
  const [activeSection, setActiveSection] = useState<ActiveNavSection>('dashboard');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [studentInitialTab, setStudentInitialTab] = useState<ProfileTab>('overview');
  const [wizardMode, setWizardMode] = useState<{
    open: boolean;
    studentId?: string;
  }>({ open: false });

  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null);
  const [creatingAppForStudentId, setCreatingAppForStudentId] = useState<string | null>(null);
  const [aiStudentId, setAiStudentId] = useState<string | null>(null);

  const navigateToSection = (section: ActiveNavSection) => {
    setActiveSection(section);
    setWizardMode({ open: false });
    if (section !== 'students') {
      setSelectedStudentId(null);
      setStudentInitialTab('overview');
    }
    if (section !== 'applications') {
      setSelectedApplicationId(null);
      setCreatingAppForStudentId(null);
    }
  };

  const openStudentProfile = (studentId: string, tab: ProfileTab = 'overview') => {
    setActiveSection('students');
    setWizardMode({ open: false });
    setStudentInitialTab(tab);
    setSelectedStudentId(studentId);
  };

  const startNewStudent = () => {
    setActiveSection('students');
    setSelectedStudentId(null);
    setWizardMode({ open: true });
  };

  const editOrResumeStudent = (studentId: string) => {
    setActiveSection('students');
    setSelectedStudentId(null);
    setWizardMode({ open: true, studentId });
  };

  const startCreateApplication = (studentId?: string) => {
    setActiveSection('applications');
    setSelectedApplicationId(null);
    setCreatingAppForStudentId(studentId || 'new');
  };

  const openApplicationDetail = (applicationId: string) => {
    setActiveSection('applications');
    setCreatingAppForStudentId(null);
    setSelectedApplicationId(applicationId);
  };

  const openAIForStudent = (studentId: string) => {
    setAiStudentId(studentId);
    setActiveSection('ai-assistant');
  };

  const breadcrumbs = useMemo(() => {
    const orgCrumb = {
      label: state.organization.name,
      onClick: () => navigateToSection('dashboard'),
    };

    if (activeSection === 'dashboard') {
      return [orgCrumb, { label: 'Dashboard' }];
    }

    if (activeSection === 'students') {
      const base = {
        label: 'Students',
        onClick: () => {
          setWizardMode({ open: false });
          setSelectedStudentId(null);
        },
      };
      if (wizardMode.open) {
        return [
          orgCrumb,
          base,
          { label: wizardMode.studentId ? 'Edit / Resume Registration' : 'Register Student' },
        ];
      }
      if (selectedStudentId) {
        const stu = state.students.find((s) => s.id === selectedStudentId);
        return [orgCrumb, base, { label: stu ? `${stu.fullName} (${stu.id})` : selectedStudentId }];
      }
      return [orgCrumb, base];
    }

    if (activeSection === 'applications') {
      const base = {
        label: 'Applications',
        onClick: () => {
          setSelectedApplicationId(null);
          setCreatingAppForStudentId(null);
        },
      };
      if (creatingAppForStudentId !== null) {
        return [orgCrumb, base, { label: 'Create Application' }];
      }
      if (selectedApplicationId) {
        const app = state.applications.find((a) => a.id === selectedApplicationId);
        return [orgCrumb, base, { label: app ? `${app.university} (${app.id})` : selectedApplicationId }];
      }
      return [orgCrumb, base];
    }

    const sectionTitles: Record<ActiveNavSection, string> = {
      dashboard: 'Dashboard',
      students: 'Students',
      applications: 'Applications',
      documents: 'Documents & Templates',
      payments: 'Payments',
      tasks: 'Tasks & Reminders',
      'ai-assistant': 'AI Assistant',
      settings: 'Settings',
    };

    return [orgCrumb, { label: sectionTitles[activeSection] }];
  }, [
    state.organization.name,
    state.students,
    state.applications,
    activeSection,
    wizardMode,
    selectedStudentId,
    selectedApplicationId,
    creatingAppForStudentId,
  ]);

  return (
    <LayoutShell
      activeSection={activeSection}
      breadcrumbs={breadcrumbs}
      onNavigate={navigateToSection}
      onStartNewStudent={startNewStudent}
      onStartNewApplication={() => startCreateApplication()}
    >
      {activeSection === 'dashboard' && (
        <DashboardView
          onNavigate={navigateToSection}
          onOpenStudent={openStudentProfile}
          onOpenApplication={openApplicationDetail}
          onStartNewStudent={startNewStudent}
        />
      )}

      {activeSection === 'students' && (
        <>
          {wizardMode.open ? (
            <StudentRegistrationWizard
              existingStudentId={wizardMode.studentId}
              onCancel={() => {
                if (wizardMode.studentId) {
                  const target = state.students.find((s) => s.id === wizardMode.studentId);
                  setWizardMode({ open: false });
                  if (target && target.status !== 'Draft') {
                    setSelectedStudentId(target.id);
                  }
                } else {
                  setWizardMode({ open: false });
                }
              }}
              onSaved={(studentId, wasDraft) => {
                setWizardMode({ open: false });
                if (!wasDraft) {
                  setSelectedStudentId(studentId);
                } else {
                  setSelectedStudentId(null);
                }
              }}
              onOpenExistingStudent={(id) => openStudentProfile(id)}
            />
          ) : selectedStudentId ? (
            <StudentProfileView
              studentId={selectedStudentId}
              initialTab={studentInitialTab}
              onBack={() => setSelectedStudentId(null)}
              onEditStudent={editOrResumeStudent}
              onCreateApplicationForStudent={(id) => startCreateApplication(id)}
              onOpenApplication={openApplicationDetail}
              onOpenAIForStudent={openAIForStudent}
            />
          ) : (
            <StudentDirectoryView
              onOpenStudent={openStudentProfile}
              onStartNewStudent={startNewStudent}
              onResumeDraft={editOrResumeStudent}
            />
          )}
        </>
      )}

      {activeSection === 'applications' && (
        <ApplicationsView
          selectedApplicationId={selectedApplicationId}
          creatingForStudentId={creatingAppForStudentId}
          onSelectApplication={setSelectedApplicationId}
          onStartCreate={(studentId) => startCreateApplication(studentId)}
          onCancelCreate={() => setCreatingAppForStudentId(null)}
          onOpenStudent={openStudentProfile}
        />
      )}

      {activeSection === 'documents' && (
        <DocumentsView onOpenStudent={openStudentProfile} />
      )}

      {activeSection === 'payments' && (
        <PaymentsView
          onOpenStudentPayments={(studentId) => openStudentProfile(studentId, 'payments')}
          onOpenStudent={(studentId) => openStudentProfile(studentId, 'overview')}
        />
      )}

      {activeSection === 'tasks' && (
        <TasksView
          onOpenStudent={openStudentProfile}
          onOpenApplication={openApplicationDetail}
        />
      )}

      {activeSection === 'ai-assistant' && (
        <AiAssistantView preselectedStudentId={aiStudentId} />
      )}

      {activeSection === 'settings' && <SettingsView />}
    </LayoutShell>
  );
}

interface ErrorBoundaryState {
  error: Error | null;
}

class WorkspaceErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Unable to load workspace state
            </h1>
            <p className="text-sm text-slate-600">
              {this.state.error.message || 'An unexpected rendering error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem('cw_workspace_state_v1');
                } catch {
                  // Ignore storage errors
                }
                window.location.reload();
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              Reset Local Workspace &amp; Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <WorkspaceErrorBoundary>
      <WorkspaceProvider>
        <FinanceProvider>
          <WorkspaceApp />
        </FinanceProvider>
      </WorkspaceProvider>
    </WorkspaceErrorBoundary>
  );
}
