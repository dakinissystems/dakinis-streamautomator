/**
 * Real live status from Twitch Helix + Kick. Calendar windows are not used.
 */

import { Integration } from '../infrastructure/models.js';
import { User } from '../../users/infrastructure/models.js';
import { twitchService } from './twitchService.js';
import { KickService } from './kickService.js';
import { refreshIntegrationToken } from './integrationTokenService.js';
import logger from '../../../utils/logger.js';

const kickService = new KickService();

const CACHE_TTL_MS = 15_000;
const cache = new Map();

function cacheKey(userId) {
  return String(userId);
}

/**
 * @param {number} userId
 * @returns {Promise<{
 *   live: boolean,
 *   liveOnTwitch: boolean,
 *   liveOnKick: boolean,
 *   twitchStreamUrl: string|null,
 *   twitchStreamTitle: string|null,
 *   kickStreamUrl: string|null,
 *   kickStreamTitle: string|null,
 * }>}
 */
export async function getLiveStatusForUser(userId) {
  const key = cacheKey(userId);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return hit.value;
  }

  const value = {
    live: false,
    liveOnTwitch: false,
    liveOnKick: false,
    twitchStreamUrl: null,
    twitchStreamTitle: null,
    kickStreamUrl: null,
    kickStreamTitle: null,
  };

  const integrations = await Integration.findAll({
    where: { userId, status: 'active' },
    attributes: ['provider', 'providerUserId', 'metadata', 'accessToken'],
  });
  const byProvider = Object.fromEntries(integrations.map((row) => [row.provider, row]));

  try {
    const twitch = byProvider.twitch;
    let twitchUserId = twitch?.providerUserId;
    if (!twitchUserId) {
      const user = await User.findByPk(userId, { attributes: ['twitchId'] });
      twitchUserId = user?.twitchId || null;
    }
    if (twitchUserId) {
      const stream = await twitchService.getStreamByUserId(twitchUserId);
      if (stream?.live) {
        value.liveOnTwitch = true;
        value.twitchStreamTitle = stream.title || null;
        value.twitchStreamUrl = stream.user_name
          ? `https://www.twitch.tv/${stream.user_name}`
          : null;
      }
    }
  } catch (err) {
    logger.warn('Live status Twitch check failed', { userId, error: err.message });
  }

  try {
    const kickMeta = byProvider.kick;
    if (kickMeta?.providerUserId) {
      let kickIntegration = await Integration.findOne({
        where: { userId, provider: 'kick', status: 'active' },
      });
      if (kickIntegration?.accessToken) {
        try {
          kickIntegration = (await refreshIntegrationToken(userId, 'kick')) || kickIntegration;
        } catch {
          // keep existing token
        }
        const liveInfo = await kickService.getLivestreamByUserId(
          kickIntegration.accessToken,
          kickIntegration.providerUserId
        );
        if (liveInfo?.live) {
          value.liveOnKick = true;
          value.kickStreamTitle = liveInfo.title || null;
          const slug = liveInfo.slug || kickMeta.metadata?.channelSlug;
          value.kickStreamUrl = slug ? `https://kick.com/${slug}` : null;
        }
      }
    }
  } catch (err) {
    logger.warn('Live status Kick check failed', { userId, error: err.message });
  }

  value.live = Boolean(value.liveOnTwitch || value.liveOnKick);
  cache.set(key, { at: Date.now(), value });
  return value;
}

export function clearLiveStatusCache(userId) {
  if (userId == null) {
    cache.clear();
    return;
  }
  cache.delete(cacheKey(userId));
}
