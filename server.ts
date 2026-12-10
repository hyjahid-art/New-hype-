import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { financeRouter } from './server/financeRoutes.ts';
import { workspaceRouter } from './server/workspaceRoutes.ts';
import { getFinanceDb } from './server/financeDb.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '4mb' }));

const PORT = Number(process.env.PORT) || 3000;

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AiAssistantRequestBody {
  actionType?: string;
  customPrompt?: string;
  roleCanViewFinancials?: boolean;
  includeFinancials?: boolean;
  studentContext?: Record<string, unknown>;
}

function sanitizeContext(
  rawContext: Record<string, unknown>,
  allowFinancials: boolean
): Record<string, unknown> {
  const cleaned: Record<string, unknown> = { ...rawContext };

  if (!allowFinancials) {
    delete cleaned.financial;
    delete cleaned.financialInfo;
    if (Array.isArray(cleaned.documents)) {
      cleaned.documents = cleaned.documents.filter((doc: unknown) => {
        if (typeof doc !== 'object' || doc === null) return true;
        const d = doc as Record<string, unknown>;
        return d.category !== 'Financial' && d.isConfidentialFinancial !== true;
      });
    }
  }

  return cleaned;
}

app.get('/api/health', (_req, res) => {
  getFinanceDb();
  res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY), financeDb: true });
});

app.use('/api/finance', financeRouter);
app.use('/api/workspace', workspaceRouter);

app.post('/api/ai-assistant', async (req, res) => {
  try {
    const body = (req.body || {}) as AiAssistantRequestBody;
    const actionType = typeof body.actionType === 'string' ? body.actionType : 'profile_summary';
    const customPrompt = typeof body.customPrompt === 'string' ? body.customPrompt.trim() : '';
    const roleCanViewFinancials = body.roleCanViewFinancials === true;
    const includeFinancials = body.includeFinancials === true;
    const allowFinancials = roleCanViewFinancials && includeFinancials;

    if (!body.studentContext || typeof body.studentContext !== 'object') {
      res.status(400).json({ error: 'Student context is required to run the AI Assistant.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable AI Assistant responses.',
      });
      return;
    }

    const sanitizedContext = sanitizeContext(body.studentContext, allowFinancials);

    const taskDirectives: Record<string, string> = {
      profile_summary:
        'Provide a concise, structured executive summary of this student profile covering academic background, English proficiency, study preferences, visa history, and readiness.',
      document_gap_analysis:
        'Analyze the student documents and application checklists. List all Missing, Rejected, or Expired required documents, note which existing central documents can be reused, and suggest immediate next actions.',
      counselling_notes_summary:
        'Summarize the chronological counselling notes into key decisions made, counsellor recommendations, student concerns, and agreed action items.',
      follow_up_draft:
        'Draft a polite, clear, ready-to-send follow-up message (provide both an Email version and a short WhatsApp version) addressed to the student based on their missing documents, upcoming deadlines, and open tasks.',
      application_progress:
        'Summarize the status of every linked university application, highlight approaching deadlines, offer conditions, and checklist completion progress.',
      custom_query:
        customPrompt ||
        'Answer the counsellor question using only the verified student record provided.',
    };

    const selectedDirective = taskDirectives[actionType] || taskDirectives.profile_summary;

    const systemInstruction = [
      'You are an internal operations assistant inside Counsellor Workspace, an international education consultancy CRM.',
      'Rely strictly on the authorized student JSON context provided. Do not invent grades, test scores, passport details, deadlines, or financial amounts.',
      allowFinancials
        ? 'Financial information is authorized for this request and may be referenced accurately.'
        : 'Financial information is excluded for privacy and role compliance. If asked about finances or bank balances, clearly state that financial records are restricted or excluded from this session.',
      'Format your response cleanly with short headings and crisp bullet points suitable for a busy education counsellor. Keep it under 400 words unless detailed gap analysis requires slightly more.',
    ].join(' ');

    const userPrompt = [
      `Task: ${selectedDirective}`,
      actionType === 'custom_query' && customPrompt ? `Counsellor Question: ${customPrompt}` : '',
      'Authorized Student Record (JSON):',
      JSON.stringify(sanitizedContext, null, 2),
    ]
      .filter(Boolean)
      .join('\n\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: userPrompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    res.json({
      text: response.text ?? 'No response generated.',
      financialsIncluded: allowFinancials,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected server error calling Gemini API.';
    console.error('AI Assistant error:', message);
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Counsellor Workspace server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
