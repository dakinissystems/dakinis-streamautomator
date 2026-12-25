/**
 * Executes automation rule actions for a trigger.
 */

import logger from '../../../utils/logger.js';
import AutomationRule from '../infrastructure/AutomationRule.model.js';
import AutomationRun from '../infrastructure/AutomationRun.model.js';
import { StreamTimelineEvent } from '../../content/infrastructure/models.js';
import {
  emitPlatformEvent,
  dispatchAssistantStreamEvent,
  sendPlatformNotification,
  PLATFORM_EVENTS,
} from '../../../services/platformIntegrationService.js';
import { announceStreamStarted } from '../../../utils/discordAnnounce.js';
import { notifyAkoeNetStreamScheduled } from '../../../services/akoeNetWebhookService.js';
import { isDakinisInternalConfigured } from '../../../lib/dakinisInternalClient.js';
import { resolveAkoenetWebhookAndSecret } from '../../../utils/akoenetWebhookResolve.js';
import { readAutomationRulesForTriggerFromStream } from '../../../lib/automationStreamSync.js';

const SUPPORTED_ACTIONS = new Set([
  'platform.event',
  'akoenet.assistant',
  'akoenet.schedule_notify',
  'discord.announce',
  'timeline.log',
  'platform.notification',
]);

function matchesTrigger(rule, triggerType, ctx) {
  if (rule.triggerType !== triggerType) return false;
  const cfg = rule.triggerConfig && typeof rule.triggerConfig === 'object' ? rule.triggerConfig : {};
  if (cfg.platform && ctx.platform && cfg.platform !== ctx.platform) return false;
  if (cfg.sceneName) {
    if (!ctx.sceneName || String(cfg.sceneName) !== String(ctx.sceneName)) return false;
  }
  return true;
}

async function runAction(user, action, ctx) {
  const type = String(action?.type || '').trim();
  const params = action?.params && typeof action.params === 'object' ? action.params : {};

  switch (type) {
    case 'platform.event': {
      const event = params.event || PLATFORM_EVENTS.STREAM_STARTED;
      return emitPlatformEvent(event, ctx.payload || {}, { userId: user.platformAuthSub, source: 'automation' });
    }
    case 'akoenet.assistant': {
      const assistantType = params.type || 'stream.started';
      return dispatchAssistantStreamEvent(user, assistantType, ctx.payload || {});
    }
    case 'akoenet.schedule_notify': {
      if (!ctx.content) return { skipped: true, reason: 'needs_scheduled_stream_or_event' };
      return notifyAkoeNetStreamScheduled(user.id, ctx.content);
    }
    case 'discord.announce': {
      const url = user.discordAnnounceWebhookUrl?.trim();
      if (!url) return { skipped: true, reason: 'no_discord_webhook' };
      const sent = await announceStreamStarted(url, params.message || ctx.note || '');
      return sent ? { ok: true } : { ok: false, error: 'discord_announce_failed' };
    }
    case 'timeline.log': {
      await StreamTimelineEvent.create({
        userId: user.id,
        type: params.type || 'automation',
        payload: { rule: params.label || type, ...(ctx.payload || {}) },
      });
      return { ok: true };
    }
    case 'platform.notification': {
      if (!user.platformAuthSub) return { skipped: true };
      return sendPlatformNotification(user.platformAuthSub, {
        title: params.title || 'StreamAutomator',
        body: params.body || ctx.title || '',
        type: params.notificationType || 'streamautomator.automation',
      });
    }
    default:
      logger.warn('Unknown automation action', { type, userId: user.id });
      return { skipped: true, reason: 'unknown_action' };
  }
}

const RUN_COOLDOWN_MS = 30 * 1000;

function classifyActionResult(result) {
  if (!result || result.skipped) {
    return { phase: 'skipped', confirmed: false, error: null };
  }
  if (result.ok === false || result.error) {
    return { phase: 'error', confirmed: false, error: result.error || result.reason || 'action_failed' };
  }
  return { phase: 'confirmed', confirmed: true, error: null };
}

function finalRunStatus(outcomes) {
  if (outcomes.some((item) => item.phase === 'error')) return 'error';
  const actionable = outcomes.filter((item) => item.phase !== 'skipped');
  if (actionable.length > 0 && actionable.every((item) => item.confirmed)) return 'confirmed';
  return 'executed';
}

async function recentlyRan(userId, ruleId, triggerType) {
  const since = new Date(Date.now() - RUN_COOLDOWN_MS);
  const last = await AutomationRun.findOne({
    where: { userId, ruleId, triggerType },
    order: [['createdAt', 'DESC']],
  });
  if (!last || last.status === 'dry_run') return false;
  const created = last.createdAt instanceof Date ? last.createdAt : new Date(last.createdAt);
  return created >= since;
}

/**
 * @param {object} user
 * @param {string} triggerType
 * @param {object} ctx
 */
export async function runAutomationForTrigger(user, triggerType, ctx = {}) {
  let rules = await readAutomationRulesForTriggerFromStream(user.id, triggerType);
  if (!rules) {
    rules = await AutomationRule.findAll({
      where: { userId: user.id, enabled: true, triggerType },
      order: [['id', 'ASC']],
    });
  }

  const results = [];
  for (const rule of rules) {
    if (!matchesTrigger(rule, triggerType, ctx)) continue;
    if (await recentlyRan(user.id, rule.id, triggerType)) {
      results.push({ ruleId: rule.id, skipped: true, reason: 'cooldown' });
      continue;
    }

    const actions = Array.isArray(rule.actions) ? rule.actions : [];
    const ruleResults = [];
    const outcomes = [];
    let runRow = null;
    try {
      runRow = await AutomationRun.create({
        userId: user.id,
        ruleId: rule.id,
        triggerType,
        status: 'received',
        result: { received: true, context: { platform: ctx.platform || null } },
        error: null,
      });
    } catch (persistErr) {
      logger.warn('Automation run persist failed', {
        ruleId: rule.id,
        error: persistErr.message,
      });
    }

    for (const action of actions) {
      const actionType = String(action?.type || '');
      if (!SUPPORTED_ACTIONS.has(actionType)) continue;
      try {
        const result = await runAction(user, action, ctx);
        const outcome = classifyActionResult(result);
        outcomes.push(outcome);
        ruleResults.push({ action: actionType, result, phase: outcome.phase });
        results.push({ ruleId: rule.id, action: actionType, result });
      } catch (err) {
        outcomes.push({ phase: 'error', confirmed: false, error: err.message });
        logger.warn('Automation action error', {
          ruleId: rule.id,
          action: actionType,
          error: err.message,
        });
        ruleResults.push({ action: actionType, error: err.message, phase: 'error' });
        results.push({ ruleId: rule.id, action: actionType, error: err.message });
      }
    }

    if (ruleResults.length > 0 && runRow) {
      const status = finalRunStatus(outcomes);
      const error = outcomes.find((item) => item.error)?.error || null;
      try {
        runRow.status = status;
        runRow.result = { actions: ruleResults, context: { platform: ctx.platform || null } };
        runRow.error = status === 'error' ? error : null;
        await runRow.save();
      } catch (persistErr) {
        logger.warn('Automation run persist failed', {
          ruleId: rule.id,
          error: persistErr.message,
        });
      }
    }
  }
  return results;
}

/**
 * @param {number} userId
 * @param {number} [ruleId]
 * @param {number} [limit]
 */
export async function listAutomationRuns(userId, ruleId = null, limit = 20) {
  const where = { userId };
  if (ruleId != null && Number.isFinite(Number(ruleId))) {
    where.ruleId = Number(ruleId);
  }
  return AutomationRun.findAll({
    where,
    order: [['createdAt', 'DESC']],
    limit: Math.min(Math.max(Number(limit) || 20, 1), 100),
  });
}

export function listSupportedAutomationActions() {
  return [...SUPPORTED_ACTIONS];
}

/**
 * Inspect one action without calling Discord, AkoeNet, or the platform.
 * @param {object} user
 * @param {{ type?: string, params?: object }} action
 */
export function previewAutomationAction(user, action) {
  const type = String(action?.type || '').trim();
  if (!SUPPORTED_ACTIONS.has(type)) {
    return { action: type || 'unknown', wouldRun: false, reason: 'unknown_action' };
  }

  if (type === 'discord.announce') {
    const url = user?.discordAnnounceWebhookUrl?.trim();
    if (!url) return { action: type, wouldRun: false, reason: 'no_discord_webhook' };
    return { action: type, wouldRun: true, reason: null };
  }

  if (type === 'akoenet.assistant') {
    const serverId = String(user?.akoenetServerId || '').trim();
    if (!serverId) return { action: type, wouldRun: false, reason: 'no_akoenet_server' };
    if (!isDakinisInternalConfigured()) {
      return { action: type, wouldRun: false, reason: 'internal_not_configured' };
    }
    return { action: type, wouldRun: true, reason: null };
  }

  if (type === 'akoenet.schedule_notify') {
    const { url, secret } = resolveAkoenetWebhookAndSecret(user);
    if (!url || !secret) return { action: type, wouldRun: false, reason: 'no_akoenet_webhook' };
    return { action: type, wouldRun: true, reason: 'needs_scheduled_stream_or_event' };
  }

  if (type === 'platform.event' || type === 'platform.notification') {
    if (type === 'platform.notification' && !user?.platformAuthSub) {
      return { action: type, wouldRun: false, reason: 'no_platform_auth' };
    }
    if (!isDakinisInternalConfigured()) {
      return { action: type, wouldRun: false, reason: 'internal_not_configured' };
    }
    return { action: type, wouldRun: true, reason: null };
  }

  return { action: type, wouldRun: true, reason: null };
}

/**
 * Dry-run a rule: report what would happen. Does not execute actions.
 * @param {object} user
 * @param {object} rule
 */
export function previewAutomationRule(user, rule) {
  const actions = Array.isArray(rule?.actions) ? rule.actions : [];
  const previewed = actions.map((action) => previewAutomationAction(user, action));
  const enabled = rule?.enabled !== false;
  return {
    dryRun: true,
    ruleId: rule?.id ?? null,
    enabled,
    triggerType: rule?.triggerType || null,
    actions: previewed,
    wouldExecute: enabled && previewed.some((item) => item.wouldRun),
  };
}

/**
 * Persist a dry-run record. Never calls runAction.
 * @param {object} user
 * @param {number|string} ruleId
 */
export async function dryRunAutomationRule(user, ruleId) {
  const rule = await AutomationRule.findOne({
    where: { id: Number(ruleId), userId: user.id },
  });
  if (!rule) {
    const err = new Error('not_found');
    err.status = 404;
    throw err;
  }

  const preview = previewAutomationRule(user, rule);
  try {
    await AutomationRun.create({
      userId: user.id,
      ruleId: rule.id,
      triggerType: rule.triggerType,
      status: 'dry_run',
      result: preview,
      error: null,
    });
  } catch (persistErr) {
    logger.warn('Automation dry-run persist failed', {
      ruleId: rule.id,
      error: persistErr.message,
    });
  }
  return preview;
}

export { SUPPORTED_ACTIONS };
