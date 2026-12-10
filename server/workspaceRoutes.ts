import express from 'express';
import {
  createCountryForAgency,
  deleteDocumentTemplateForAgency,
  getWorkspaceAgencyState,
  saveDocumentTemplateForAgency,
  toggleCountryActiveForAgency,
  updateAgencyBranding,
} from './workspaceDb.ts';

export const workspaceRouter = express.Router();

function extractWorkspaceAuth(req: express.Request) {
  const rawAgency = (req.header('x-agency-id') || 'org-meridian-01').trim();
  const agencyId = /^[a-zA-Z0-9_-]{2,64}$/.test(rawAgency)
    ? rawAgency
    : 'org-meridian-01';
  const canManageSettings = req.header('x-can-manage-settings') === 'true';
  const canManageTemplates = req.header('x-can-manage-templates') === 'true';
  const canManageStudents = req.header('x-can-manage-students') === 'true';
  return {
    agencyId,
    canManageSettings,
    canManageTemplates,
    canManageStudents,
  };
}

workspaceRouter.get('/state', (req, res) => {
  try {
    const { agencyId } = extractWorkspaceAuth(req);
    res.json(getWorkspaceAgencyState(agencyId));
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load workspace state.',
    });
  }
});

workspaceRouter.patch('/branding', (req, res) => {
  try {
    const { agencyId, canManageSettings } = extractWorkspaceAuth(req);
    if (!canManageSettings) {
      res.status(403).json({
        error: 'Access denied: only authorized agency administrators can modify agency branding or logo.',
      });
      return;
    }
    const state = updateAgencyBranding(agencyId, req.body || {});
    res.json({ state });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to update agency branding.',
    });
  }
});

workspaceRouter.post('/countries', (req, res) => {
  try {
    const { agencyId, canManageSettings, canManageTemplates, canManageStudents } =
      extractWorkspaceAuth(req);
    if (!canManageSettings && !canManageTemplates && !canManageStudents) {
      res.status(403).json({
        error: 'Access denied: your role cannot add destination countries.',
      });
      return;
    }
    const rawName = typeof req.body?.name === 'string' ? req.body.name : '';
    const result = createCountryForAgency(agencyId, rawName);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create country.';
    const isDuplicate = message.toLowerCase().includes('already exists');
    res.status(isDuplicate ? 409 : 400).json({ error: message });
  }
});

workspaceRouter.patch('/countries/:id', (req, res) => {
  try {
    const { agencyId, canManageSettings, canManageTemplates } = extractWorkspaceAuth(req);
    if (!canManageSettings && !canManageTemplates) {
      res.status(403).json({
        error: 'Access denied: only administrators can activate or deactivate countries.',
      });
      return;
    }
    const active = Boolean(req.body?.active);
    const state = toggleCountryActiveForAgency(agencyId, req.params.id, active);
    res.json({ state });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to update country status.',
    });
  }
});

workspaceRouter.post('/templates', (req, res) => {
  try {
    const { agencyId, canManageTemplates } = extractWorkspaceAuth(req);
    if (!canManageTemplates) {
      res.status(403).json({
        error: 'Access denied: your active role is not authorized to manage document templates.',
      });
      return;
    }
    const result = saveDocumentTemplateForAgency(agencyId, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to save document template.',
    });
  }
});

workspaceRouter.delete('/templates/:id', (req, res) => {
  try {
    const { agencyId, canManageTemplates } = extractWorkspaceAuth(req);
    if (!canManageTemplates) {
      res.status(403).json({
        error: 'Access denied: your active role is not authorized to delete document templates.',
      });
      return;
    }
    const state = deleteDocumentTemplateForAgency(agencyId, req.params.id);
    res.json({ state });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to delete document template.',
    });
  }
});
