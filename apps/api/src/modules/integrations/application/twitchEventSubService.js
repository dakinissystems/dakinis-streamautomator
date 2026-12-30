/**
 * Twitch EventSub subscriptions: bits, live, follow and subscribe.
 * One row per (broadcasterUserId, subscriptionType).
 */

import crypto from 'crypto';
import { Op } from 'sequelize';
import { Integration, TwitchEventSubSubscription } from '../infrastructure/models.js';
import { User } from '../../users/infrastructure/models.js';
import { StreamTimelineEvent } from '../../content/infrastructure/models.js';
import { twitchService } from './twitchService.js';
import { handleStreamStarted, handleStreamEnded } from '../../../services/platformIntegrationService.js';
import { runAutomationForTrigger } from '../../automation/application/automationExecutor.js';
import { clearLiveStatusCache } from './liveStatusService.js';
import { rememberWebhookMessage } from './webhookIdempotency.js';
import logger from '../../../utils/logger.js';
import { getEventSubCallbackUrl } from '../../../utils/publicUrls.js';

export const EVENTSUB_TYPES = [
  { type: 'channel.cheer', version: '1' },
  { type: 'stream.online', version: '1' },
  { type: 'stream.offline', version: '1' },
  { type: 'channel.follow', version: '2' },
  { type: 'channel.subscribe', version: '1' },
];

export function eventSubCondition(broadcasterUserId, type) {
  const id = String(broadcasterUserId);
  if (type === 'channel.follow') {
    return { moderator_user_id: id };
  }
  return {};
}

async function rememberMessage(messageId, eventType) {
  return rememberWebhookMessage({
    provider: 'twitch-eventsub',
    messageId,
    eventType,
  });
}

export function eventSubCallbackUrl() {
  return getEventSubCallbackUrl();
}

function callbackUrl() {
  return eventSubCallbackUrl();
}

async function ensureOneSubscription(broadcasterUserId, type, version) {
  const id = String(broadcasterUserId);
  const existing = await TwitchEventSubSubscription.findOne({
    where: { broadcasterUserId: id, subscriptionType: type },
  });
  if (existing?.subscriptionId && existing.status === 'enabled') {
    return existing;
  }
  if (existing?.subscriptionId) {
    await twitchService.deleteEventSubSubscription(existing.subscriptionId).catch(() => {});
    await existing.destroy();
  } else if (existing) {
    await existing.destroy();
  }

  const secret = crypto.randomBytes(32).toString('hex');
  const row = await TwitchEventSubSubscription.create({
    broadcasterUserId: id,
    subscriptionType: type,
    secret,
    status: 'pending',
  });
  // Keep subscriptionId null until Twitch challenge; verification looks up the pending row.
  await twitchService.createEventSubSubscription(
    id,
    callbackUrl(),
    secret,
    type,
    version,
    eventSubCondition(id, type)
  );
  logger.info('Twitch EventSub subscription requested', { broadcasterUserId: id, type });
  return row;
}

/**
 * Best-effort; logs warnings, does not throw.
 */
export async function ensureTwitchEventSubSubscriptions(broadcasterUserId) {
  if (!broadcasterUserId) return;
  for (const item of EVENTSUB_TYPES) {
    try {
      await ensureOneSubscription(broadcasterUserId, item.type, item.version);
    } catch (err) {
      logger.warn('Twitch EventSub subscribe failed', {
        error: err.message,
        broadcasterUserId: String(broadcasterUserId),
        type: item.type,
      });
    }
  }
}

export async function ensureEventSubForConnectedBroadcasters() {
  const integrations = await Integration.findAll({
    where: { provider: 'twitch', status: 'active' },
    attributes: ['userId', 'providerUserId'],
  });
  const seen = new Set();
  for (const row of integrations) {
    const id = row.providerUserId ? String(row.providerUserId) : null;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    await ensureTwitchEventSubSubscriptions(id);
  }
  const users = await User.findAll({
    where: { twitchId: { [Op.ne]: null } },
    attributes: ['twitchId'],
  });
  for (const user of users) {
    const id = user.twitchId ? String(user.twitchId) : null;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    await ensureTwitchEventSubSubscriptions(id);
  }
}

async function findUserForBroadcaster(broadcasterUserId) {
  const id = String(broadcasterUserId);
  const integration = await Integration.findOne({
    where: { provider: 'twitch', providerUserId: id, status: 'active' },
  });
  if (integration) {
    return User.findByPk(integration.userId);
  }
  return User.findOne({ where: { twitchId: id } });
}

async function recentlyLogged(userId, type, platform) {
  const recent = await StreamTimelineEvent.findOne({
    where: {
      userId,
      type,
      createdAt: { [Op.gte]: new Date(Date.now() - 2 * 60 * 1000) },
    },
    order: [['createdAt', 'DESC']],
  });
  if (!recent) return false;
  const payloadPlatform = recent.payload?.platform;
  return !payloadPlatform || payloadPlatform === platform;
}

export async function handleTwitchLiveNotification({ messageId, subscriptionType, event, condition }) {
  if (messageId && !(await rememberMessage(messageId, subscriptionType))) {
    return { skipped: true, reason: 'duplicate_message' };
  }

  const broadcasterUserId =
    event?.broadcaster_user_id || condition?.broadcaster_user_id;
  if (!broadcasterUserId) return { skipped: true, reason: 'missing_broadcaster' };

  const user = await findUserForBroadcaster(broadcasterUserId);
  if (!user) {
    logger.debug('Twitch live EventSub: no user for broadcaster', { broadcasterUserId });
    return { skipped: true, reason: 'user_not_found' };
  }

  clearLiveStatusCache(user.id);

  if (subscriptionType === 'stream.online') {
    if (await recentlyLogged(user.id, 'stream_start', 'twitch')) {
      return { skipped: true, reason: 'recent_start' };
    }
    const title = event?.title || 'Live on Twitch';
    await handleStreamStarted(user, { title, platform: 'twitch', note: title });
    return { ok: true, action: 'started' };
  }

  if (subscriptionType === 'stream.offline') {
    if (await recentlyLogged(user.id, 'stream_end', 'twitch')) {
      return { skipped: true, reason: 'recent_end' };
    }
    await handleStreamEnded(user, { platform: 'twitch', source: 'twitch-eventsub' });
    return { ok: true, action: 'ended' };
  }

  return { skipped: true, reason: 'unhandled_type' };
}

export async function handleTwitchEngagementNotification({ messageId, subscriptionType, event, condition }) {
  if (messageId && !(await rememberMessage(messageId, subscriptionType))) {
    return { skipped: true, reason: 'duplicate_message' };
  }

  const broadcasterUserId =
    event?.broadcaster_user_id || condition?.broadcaster_user_id;
  if (!broadcasterUserId) return { skipped: true, reason: 'missing_broadcaster' };

  const user = await findUserForBroadcaster(broadcasterUserId);
  if (!user) {
    logger.debug('Twitch engagement EventSub: no user for broadcaster', { broadcasterUserId });
    return { skipped: true, reason: 'user_not_found' };
  }

  const follower = String(event?.user_name || event?.user_login || '').trim();
  if (subscriptionType === 'channel.follow') {
    await runAutomationForTrigger(user, 'twitch.follow', {
      platform: 'twitch',
      title: follower || 'Nuevo follow',
      note: follower ? `${follower} te ha seguido` : 'Nuevo follow',
      payload: {
        userId: event?.user_id || null,
        userLogin: event?.user_login || null,
        userName: event?.user_name || null,
      },
    });
    return { ok: true, action: 'follow' };
  }

  if (subscriptionType === 'channel.subscribe') {
    await runAutomationForTrigger(user, 'twitch.subscription', {
      platform: 'twitch',
      title: follower || 'Nueva suscripción',
      note: follower ? `${follower} se ha suscrito` : 'Nueva suscripción',
      payload: {
        userId: event?.user_id || null,
        userLogin: event?.user_login || null,
        userName: event?.user_name || null,
        tier: event?.tier || null,
        isGift: Boolean(event?.is_gift),
      },
    });
    return { ok: true, action: 'subscribe' };
  }

  return { skipped: true, reason: 'unhandled_type' };
}

export async function findPendingEventSubRow(broadcasterUserId, subscriptionType) {
  const type = subscriptionType || 'channel.cheer';
  return TwitchEventSubSubscription.findOne({
    where: {
      broadcasterUserId: String(broadcasterUserId),
      subscriptionType: type,
      subscriptionId: null,
    },
    order: [['createdAt', 'DESC']],
  });
}
