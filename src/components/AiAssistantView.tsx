import React, { useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Lock,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

interface AiAssistantViewProps {
  preselectedStudentId?: string | null;
}

const PRESET_ACTIONS = [
  {
    key: 'profile_summary',
    label: 'Student Profile Summary',
    description: 'Synthesize academic qualifications, English scores, preferences, and readiness.',
  },
  {
    key: 'document_gap_analysis',
    label: 'Document Gap Analysis',
    description: 'Identify missing, rejected, or expired documents across central vault and applications.',
  },
  {
    key: 'counselling_notes_summary',
    label: 'Counselling Notes Summary',
    description: 'Distill prior counselling discussions into agreed next steps.',
  },
  {
    key: 'follow_up_draft',
    label: 'Follow-Up Message Draft',
    description: 'Generate ready-to-send email & WhatsApp follow-ups based on pending items.',
  },
  {
    key: 'application_progress',
    label: 'Application Progress Summary',
    description: 'Review active applications, offer statuses, and approaching deadlines.',
  },
] as const;

export function AiAssistantView({ preselectedStudentId }: AiAssistantViewProps) {
  const { state, permissions, currentRole } = useWorkspace();
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    preselectedStudentId || state.students[0]?.id || ''
  );
  const [includeFinancials, setIncludeFinancials] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');
  const [activeAction, setActiveAction] = useState<string>('profile_summary');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [responseText, setResponseText] = useState<string>('');
  const [lastFinancialState, setLastFinancialState] = useState<boolean>(false);
  const [copied, setCopied] = useState(false);

  const selectedStudent = useMemo(
    () => state.students.find((s) => s.id === selectedStudentId),
    [state.students, selectedStudentId]
  );

  if (!permissions.canUseAI) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center max-w-2xl mx-auto">
        <Lock className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <h1 className="font-display text-lg font-semibold text-slate-900">
          AI Assistant Restricted for {currentRole.name}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Your current role does not have permission to use AI productivity tools. Administrators can adjust role access in Settings.
        </p>
      </div>
    );
  }

  const buildAuthorizedContext = () => {
    if (!selectedStudent) return null;
    const allowFinancials = permissions.canViewFinancials && includeFinancials;

    const studentDocs = state.documents
      .filter((d) => d.studentId === selectedStudent.id)
      .filter((d) => allowFinancials || (!d.isConfidentialFinancial && d.category !== 'Financial'))
      .map((d) => ({
        documentType: d.documentType,
        category: d.category,
        requiredStatus: d.requiredStatus,
        status: d.status,
        uploadDate: d.uploadDate,
        expiryDate: d.expiryDate,
        rejectionReason: d.rejectionReason,
        remarks: d.remarks,
      }));

    const studentApps = state.applications
      .filter((a) => a.studentId === selectedStudent.id)
      .map((a) => ({
        id: a.id,
        university: a.university,
        country: a.country,
        programme: a.programme,
        intake: a.intake,
        deadline: a.deadline,
        status: a.status,
        requirements: a.requirementsSnapshot.map((r) => ({
          documentType: r.documentType,
          requiredStatus: r.requiredStatus,
          status: r.status,
        })),
        notes: a.notes,
      }));

    const notes = state.counsellingNotes
      .filter((n) => n.studentId === selectedStudent.id)
      .map((n) => ({
        category: n.category,
        author: n.authorName,
        createdAt: n.createdAt,
        content: n.content,
      }));

    const tasks = state.tasks
      .filter((t) => t.studentId === selectedStudent.id)
      .map((t) => ({
        title: t.title,
        dueDate: t.dueDate,
        priority: t.priority,
        status: t.status,
      }));

    const baseContext: Record<string, unknown> = {
      id: selectedStudent.id,
      fullName: selectedStudent.fullName,
      status: selectedStudent.status,
      nationality: selectedStudent.nationality,
      passportExpiry: selectedStudent.passportExpiry,
      academics: selectedStudent.academics,
      englishTests: selectedStudent.englishTests,
      workExperiences: selectedStudent.workExperiences,
      visaHistories: selectedStudent.visaHistories,
      targetCountries: selectedStudent.targetCountries,
      targetStudyLevel: selectedStudent.targetStudyLevel,
      targetFields: selectedStudent.targetFields,
      targetIntakes: selectedStudent.targetIntakes,
      preferredUniversities: selectedStudent.preferredUniversities,
      documents: studentDocs,
      applications: studentApps,
      counsellingNotes: notes,
      tasks,
    };

    if (allowFinancials) {
      baseContext.financial = selectedStudent.financial;
    }

    return baseContext;
  };

  const runAssistant = async (actionKey: string, promptOverride?: string) => {
    const contextPayload = buildAuthorizedContext();
    if (!contextPayload) return;

    setActiveAction(actionKey);
    setLoading(true);
    setError(null);
    setCopied(false);

    try {
      const res = await fetch('/api/ai-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actionType: actionKey,
          customPrompt: promptOverride ?? customPrompt,
          roleCanViewFinancials: permissions.canViewFinancials,
          includeFinancials: permissions.canViewFinancials && includeFinancials,
          studentContext: contextPayload,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setError(
          'AI Assistant requires the Node.js server backend (/api/ai-assistant). Static hosting such as GitHub Pages runs all CRM features locally but does not execute server API routes.'
        );
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to generate AI response.');
      } else {
        setResponseText(data.text || '');
        setLastFinancialState(Boolean(data.financialsIncluded));
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Network error connecting to AI Assistant.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!responseText) return;
    try {
      await navigator.clipboard.writeText(responseText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Counsellor AI Assistant
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Generate profile summaries, document gap analyses, and follow-up drafts grounded strictly in authorized student records.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <label
                htmlFor="ai-student-select"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Target Student Record
              </label>
              <select
                id="ai-student-select"
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                {state.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.id} · {s.status})
                  </option>
                ))}
              </select>
            </div>

            {/* Financial Data Privacy Guard (FR-10 + Business Rule) */}
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 text-xs">
              {!permissions.canViewFinancials ? (
                <div className="flex items-start gap-2.5 text-slate-600">
                  <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-slate-800">
                      Financial Records Automatically Excluded
                    </div>
                    <p className="mt-0.5">
                      Your role ({currentRole.name}) does not have financial access. Sponsor balances and financial documents are stripped before sending context to AI.
                    </p>
                  </div>
                </div>
              ) : (
                <label className="flex items-start gap-2.5 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={includeFinancials}
                    onChange={(e) => setIncludeFinancials(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-700"
                  />
                  <div>
                    <span className="font-semibold text-slate-900">
                      Authorize Financial Context for AI
                    </span>
                    <p className="text-slate-500 mt-0.5">
                      Off by default. Enable only when financial budgets or sponsor funding must be included in this analysis.
                    </p>
                  </div>
                </label>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              One-Click Productivity Workflows
            </h2>
            <div className="space-y-2">
              {PRESET_ACTIONS.map((action) => (
                <button
                  key={action.key}
                  type="button"
                  disabled={loading || !selectedStudent}
                  onClick={() => runAssistant(action.key)}
                  className={`w-full text-left p-3 rounded-md border transition-colors ${
                    activeAction === action.key && responseText
                      ? 'border-blue-600 bg-blue-50/60'
                      : 'border-slate-200 hover:bg-slate-50'
                  } disabled:opacity-50`}
                >
                  <div className="text-xs font-semibold text-slate-900">{action.label}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{action.description}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Output & Custom Question */}
        <div className="lg:col-span-7 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!customPrompt.trim()) return;
              runAssistant('custom_query', customPrompt.trim());
            }}
            className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3"
          >
            <input
              type="text"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder={`Ask a specific question about ${selectedStudent?.fullName || 'this student'}...`}
              aria-label="Custom question for AI Assistant"
              className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={loading || !customPrompt.trim() || !selectedStudent}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Ask</span>
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg min-h-[420px] flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <Bot className="w-4 h-4 text-blue-700" />
                <span>
                  {selectedStudent
                    ? `Context: ${selectedStudent.fullName} (${selectedStudent.id})`
                    : 'No student selected'}
                </span>
                {responseText && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {lastFinancialState ? 'Financials included' : 'Financials excluded'}
                    </span>
                  </>
                )}
              </div>
              {responseText && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>

            <div className="p-6 flex-1">
              {loading ? (
                <div className="space-y-3 animate-pulse">
                  <div className="h-4 bg-slate-100 rounded w-1/3" />
                  <div className="h-3 bg-slate-100 rounded w-full" />
                  <div className="h-3 bg-slate-100 rounded w-5/6" />
                  <div className="h-3 bg-slate-100 rounded w-4/6" />
                </div>
              ) : error ? (
                <div className="p-4 bg-red-50 border border-red-200 rounded-md text-sm text-red-800">
                  {error}
                </div>
              ) : responseText ? (
                <div className="prose prose-sm max-w-none text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {responseText}
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center py-16">
                  <Bot className="w-10 h-10 text-slate-300 mb-3" />
                  <p className="text-sm font-medium text-slate-700">
                    Select a workflow on the left or ask a custom question
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-md">
                    Responses are grounded strictly on the student&apos;s academic records, documents, counselling notes, and active applications.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
