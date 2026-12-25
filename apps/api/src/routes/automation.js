import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  listRules,
  createRule,
  updateRule,
  deleteRule,
  seedDefaultRules,
  getAutomationCatalog,
  listRuleRuns,
  dryRunRule,
  listTriggerTypes,
} from '../modules/automation/application/automationService.js';
import { ingestLocalObsEvents } from '../modules/automation/application/localObsAutomationService.js';
import {
  automationRuleCreateSchema,
  automationRuleUpdateSchema,
  parseOrThrow,
  z,
} from '@dakinissystems/shared-validation/stream';
import { mapToHttp } from '@dakinissystems/shared-error';
import logger from '../utils/logger.js';

const triggerTypeSchema = z.enum(listTriggerTypes());
const ruleCreateSchema = automationRuleCreateSchema.extend({
  triggerType: triggerTypeSchema,
});
const ruleUpdateSchema = automationRuleUpdateSchema.extend({
  triggerType: triggerTypeSchema.optional(),
});

const router = express.Router();

router.get('/catalog', requireAuth, (_req, res) => {
  res.json(getAutomationCatalog());
});

router.post('/local-obs-events', requireAuth, async (req, res) => {
  try {
    const result = await ingestLocalObsEvents(req.user, req.body?.events);
    res.json(result);
  } catch (err) {
    logger.error('Local OBS automation ingest error', { error: err.message });
    res.status(500).json({ error: 'obs_ingest_failed' });
  }
});

router.get('/rules', requireAuth, async (req, res) => {
  try {
    const items = await listRules(req.user.id);
    res.json({ items });
  } catch (err) {
    logger.error('Automation list error', { error: err.message });
    res.status(500).json({ error: 'Failed to load automation rules' });
  }
});

router.post('/rules', requireAuth, async (req, res) => {
  try {
    const input = parseOrThrow(ruleCreateSchema, req.body || {});
    const rule = await createRule(req.user.id, input);
    res.status(201).json(rule);
  } catch (err) {
    const mapped = mapToHttp(err);
    res.status(mapped.status).json(mapped.body);
  }
});

router.patch('/rules/:id', requireAuth, async (req, res) => {
  try {
    const patch = parseOrThrow(ruleUpdateSchema, req.body || {});
    const rule = await updateRule(req.user.id, Number(req.params.id), patch);
    res.json(rule);
  } catch (err) {
    const mapped = mapToHttp(err);
    res.status(mapped.status).json(mapped.body);
  }
});

router.delete('/rules/:id', requireAuth, async (req, res) => {
  try {
    await deleteRule(req.user.id, Number(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'delete_failed' });
  }
});

router.post('/rules/seed-defaults', requireAuth, async (req, res) => {
  try {
    const result = await seedDefaultRules(req.user.id);
    res.json(result);
  } catch (err) {
    logger.error('Automation seed error', { error: err.message });
    res.status(500).json({ error: 'seed_failed' });
  }
});

router.get('/runs', requireAuth, async (req, res) => {
  try {
    const items = await listRuleRuns(req.user.id, {
      ruleId: req.query.ruleId,
      limit: req.query.limit,
    });
    res.json({ items });
  } catch (err) {
    logger.error('Automation runs list error', { error: err.message });
    res.status(500).json({ error: 'Failed to load automation runs' });
  }
});

router.post('/rules/:id/dry-run', requireAuth, async (req, res) => {
  try {
    const preview = await dryRunRule(req.user, req.params.id);
    res.json(preview);
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) {
      logger.error('Automation dry-run error', { error: err.message });
    }
    res.status(status).json({ error: err.message || 'dry_run_failed' });
  }
});

router.get('/rules/:id/runs', requireAuth, async (req, res) => {
  try {
    const items = await listRuleRuns(req.user.id, {
      ruleId: req.params.id,
      limit: req.query.limit,
    });
    res.json({ items });
  } catch (err) {
    logger.error('Automation rule runs list error', { error: err.message });
    res.status(500).json({ error: 'Failed to load automation runs' });
  }
});

export default router;
