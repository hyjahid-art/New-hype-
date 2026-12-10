import express from 'express';
import {
  addCustomPaymentItem,
  createPaymentReminder,
  createStudentPaymentPlan,
  duplicatePaymentTemplate,
  getFinanceState,
  generateInvoice,
  recordPaymentAdjustment,
  recordPaymentTransaction,
  saveCategoryConfig,
  saveCommissionRecord,
  savePaymentTemplate,
  setPaymentItemCancelled,
  toggleTemplateActive,
  updateAgencyFinancialSettings,
} from './financeDb.ts';
import type { FinanceActor } from './financeDb.ts';

export const financeRouter = express.Router();

function extractAuthContext(req: express.Request): {
  agencyId: string;
  actor: FinanceActor;
  canViewFinancials: boolean;
} {
  const rawAgency = (req.header('x-agency-id') || 'org-meridian-01').trim();
  const safeAgencyId = /^[a-zA-Z0-9_-]{2,64}$/.test(rawAgency)
    ? rawAgency
    : 'org-meridian-01';
  const userId = (req.header('x-user-id') || 'usr-ananya').trim().slice(0, 64);
  const userName = (req.header('x-user-name') || 'Ananya Verma').trim().slice(0, 120);
  const canViewFinancials = req.header('x-can-view-financials') === 'true';
  return {
    agencyId: safeAgencyId,
    actor: { userId, userName },
    canViewFinancials,
  };
}

function requireFinancialAccess(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const ctx = extractAuthContext(req);
  if (!ctx.canViewFinancials) {
    res.status(403).json({
      error:
        'Access denied: your active role is not authorized to view or modify financial records.',
    });
    return;
  }
  (req as express.Request & { financeCtx?: typeof ctx }).financeCtx = ctx;
  next();
}

financeRouter.use(requireFinancialAccess);

function getCtx(req: express.Request) {
  return (
    req as express.Request & {
      financeCtx: ReturnType<typeof extractAuthContext>;
    }
  ).financeCtx;
}

financeRouter.get('/state', (req, res) => {
  try {
    const { agencyId } = getCtx(req);
    res.json(getFinanceState(agencyId));
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load financial state.',
    });
  }
});

financeRouter.post('/templates', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const body = req.body || {};
    if (!body.name || !body.destinationCountry || !body.category || !Array.isArray(body.items)) {
      res.status(400).json({ error: 'Template name, country, category, and items are required.' });
      return;
    }
    const saved = savePaymentTemplate(agencyId, actor, body);
    res.json({ saved, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to save payment template.',
    });
  }
});

financeRouter.post('/templates/:id/duplicate', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const saved = duplicatePaymentTemplate(agencyId, actor, req.params.id);
    res.json({ saved, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to duplicate template.',
    });
  }
});

financeRouter.patch('/templates/:id/active', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const active = Boolean(req.body?.active);
    toggleTemplateActive(agencyId, actor, req.params.id, active);
    res.json({ state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to toggle template status.',
    });
  }
});

financeRouter.post('/plans', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const body = req.body || {};
    if (!body.studentId || !body.studentName || !body.destinationCountry || !body.planTitle) {
      res.status(400).json({
        error: 'Student ID, student name, destination country, and plan title are required.',
      });
      return;
    }
    const result = createStudentPaymentPlan(agencyId, actor, body);
    res.json({ ...result, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to create payment plan.',
    });
  }
});

financeRouter.post('/items', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const body = req.body || {};
    if (!body.studentId || !body.studentName || !body.itemName || !body.currency || !body.dueDate) {
      res.status(400).json({ error: 'Student, item name, currency, and due date are required.' });
      return;
    }
    const result = addCustomPaymentItem(agencyId, actor, body);
    res.json({ ...result, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to add custom payment item.',
    });
  }
});

financeRouter.patch('/items/:id/cancel', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const cancelled = Boolean(req.body?.cancelled);
    setPaymentItemCancelled(agencyId, actor, req.params.id, cancelled);
    res.json({ state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to update payment item status.',
    });
  }
});

financeRouter.post('/transactions', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const body = req.body || {};
    if (!body.paymentItemId || !body.studentName || !body.paymentDate || !body.paymentMethod) {
      res.status(400).json({
        error: 'Payment item, student name, payment date, and method are required.',
      });
      return;
    }
    const result = recordPaymentTransaction(agencyId, actor, body);
    res.json({ ...result, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to record payment transaction.',
    });
  }
});

financeRouter.post('/adjustments', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const body = req.body || {};
    if (!body.paymentItemId || !body.studentName || !body.adjustmentType || !body.reason) {
      res.status(400).json({
        error: 'Payment item, student name, adjustment type, and reason are required.',
      });
      return;
    }
    const result = recordPaymentAdjustment(agencyId, actor, body);
    res.json({ ...result, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to record payment adjustment.',
    });
  }
});

financeRouter.post('/invoices', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const body = req.body || {};
    const hasItems = Array.isArray(body.items) && body.items.length > 0;
    if (
      !body.studentId ||
      !body.studentName ||
      (!body.paymentDescription && !hasItems) ||
      !body.currency ||
      !body.dueDate
    ) {
      res.status(400).json({
        error: 'Student, description (or line items), currency, and due date are required to issue an invoice.',
      });
      return;
    }
    const result = generateInvoice(agencyId, actor, body);
    res.json({ ...result, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to generate invoice.',
    });
  }
});

financeRouter.post('/reminders', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const body = req.body || {};
    if (!body.paymentItemId || !body.studentId || !body.channel || !body.note) {
      res.status(400).json({ error: 'Payment item, student, channel, and note are required.' });
      return;
    }
    const result = createPaymentReminder(agencyId, actor, body);
    res.json({ ...result, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to log payment reminder.',
    });
  }
});

financeRouter.post('/commissions', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const body = req.body || {};
    if (!body.studentId || !body.studentName || !body.university || !body.currency) {
      res.status(400).json({
        error: 'Student, university, and currency are required for commission tracking.',
      });
      return;
    }
    const result = saveCommissionRecord(agencyId, actor, body);
    res.json({ ...result, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to save commission record.',
    });
  }
});

financeRouter.patch('/settings', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const updated = updateAgencyFinancialSettings(agencyId, actor, req.body || {});
    res.json({ updated, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to update financial settings.',
    });
  }
});

financeRouter.post('/categories', (req, res) => {
  try {
    const { agencyId, actor } = getCtx(req);
    const body = req.body || {};
    if (!body.name || !body.groupType) {
      res.status(400).json({ error: 'Category name and group type are required.' });
      return;
    }
    const result = saveCategoryConfig(agencyId, actor, body);
    res.json({ ...result, state: getFinanceState(agencyId) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to save category.',
    });
  }
});
