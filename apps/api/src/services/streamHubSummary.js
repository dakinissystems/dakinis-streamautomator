/**
 * Live Hub widget feed — stream.summary (parity Core stock.summary / order.summary).
 */
import { Op } from 'sequelize';
import Content from '../modules/content/infrastructure/Content.model.js';
import AutomationRule from '../modules/automation/infrastructure/AutomationRule.model.js';
import { CONTENT_STATUS } from '../constants/contentStatus.js';
import { emitPlatformEvent } from './platformIntegrationService.js';
import logger from '../utils/logger.js';

function platformUserId(user) {
  return user?.platformAuthSub || user?.platform_auth_sub || user?.id || null;
}

/**
 * @param {object} user — Sequelize User (needs id + platformAuthSub when linked to Hub)
 */
export async function computeStreamHubSummary(user) {
  const userId = user?.id;
  if (!userId) return null;

  const now = new Date();
  const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const weekStart = new Date(now);
  weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay());
  weekStart.setUTCHours(0, 0, 0, 0);
  const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [upcomingRows, weekCount, nextRow, automationTotal, automationEnabled] = await Promise.all([
    Content.count({
      where: {
        userId,
        deletedAt: null,
        scheduledFor: { [Op.gte]: now, [Op.lt]: weekAhead },
        status: { [Op.in]: [CONTENT_STATUS.SCHEDULED, CONTENT_STATUS.QUEUED] },
      },
    }),
    Content.count({
      where: {
        userId,
        deletedAt: null,
        scheduledFor: { [Op.gte]: weekStart, [Op.lt]: weekEnd },
      },
    }),
    Content.findOne({
      where: {
        userId,
        deletedAt: null,
        status: CONTENT_STATUS.SCHEDULED,
        scheduledFor: { [Op.gte]: now },
      },
      order: [['scheduledFor', 'ASC']],
      attributes: ['title', 'scheduledFor'],
    }),
    AutomationRule.count({ where: { userId } }),
    AutomationRule.count({ where: { userId, enabled: true } }),
  ]);

  return {
    upcoming: Number(upcomingRows) || 0,
    scheduledWeek: Number(weekCount) || 0,
    nextAt: nextRow?.scheduledFor ? new Date(nextRow.scheduledFor).toISOString() : null,
    nextTitle: nextRow?.title ? String(nextRow.title).slice(0, 200) : null,
    automationTotal: Number(automationTotal) || 0,
    automationEnabled: Number(automationEnabled) || 0,
    at: now.toISOString(),
    product: 'streamautomator',
  };
}

/**
 * Best-effort emit; never throws to callers.
 * @param {object} user
 */
export async function emitStreamHubSummary(user) {
  try {
    const summary = await computeStreamHubSummary(user);
    if (!summary) return { skipped: true, reason: 'no_user' };
    const userId = platformUserId(user);
    if (!userId) return { skipped: true, reason: 'no_platform_user' };

    return await emitPlatformEvent('stream.summary', summary, {
      userId,
      source: 'streamautomator-summary',
    });
  } catch (err) {
    logger.warn('stream.summary emit failed', {
      error: err instanceof Error ? err.message : String(err),
      userId: user?.id,
    });
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
