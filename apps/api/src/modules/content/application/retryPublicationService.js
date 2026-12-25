/**
 * User-initiated retry of failed publications.
 * Skips platforms that already have an externalId (provider already accepted the post).
 */

import { Content, ContentPlatform } from '../infrastructure/models.js';
import { User } from '../../users/infrastructure/models.js';
import { Integration } from '../../integrations/infrastructure/models.js';
import { CONTENT_STATUS } from '../../../constants/contentStatus.js';
import { CONTENT_PLATFORM_STATUS } from '../infrastructure/ContentPlatform.model.js';
import { enqueuePublication } from '../../../services/publicationQueueService.js';
import logger from '../../../utils/logger.js';
import { destinationLinkError, firstUnlinkedRetryError } from './destinationLink.js';

export { destinationLinkError, firstUnlinkedRetryError };

const RETRYABLE_CONTENT = new Set([
  CONTENT_STATUS.FAILED,
  CONTENT_STATUS.RETRYING,
]);

const RETRYABLE_PLATFORM = new Set([
  CONTENT_PLATFORM_STATUS.FAILED,
  CONTENT_PLATFORM_STATUS.RETRYING,
]);

/**
 * @param {number} contentId
 * @param {number} userId
 */
export async function retryFailedPublication(contentId, userId) {
  const content = await Content.findOne({
    where: { id: contentId, userId, deletedAt: null },
  });
  if (!content) {
    const err = new Error('Content not found');
    err.status = 404;
    throw err;
  }

  const platforms = await ContentPlatform.findAll({ where: { contentId: content.id } });
  const alreadyPublished = [];
  const toRetry = [];

  for (const cp of platforms) {
    if (cp.status === CONTENT_PLATFORM_STATUS.PUBLISHED && (cp.externalId || cp.publishedAt)) {
      alreadyPublished.push(cp.platform);
      continue;
    }
    if (RETRYABLE_PLATFORM.has(cp.status) || content.status === CONTENT_STATUS.FAILED) {
      if (cp.status === CONTENT_PLATFORM_STATUS.PUBLISHED) {
        alreadyPublished.push(cp.platform);
        continue;
      }
      toRetry.push(cp);
    }
  }

  if (!RETRYABLE_CONTENT.has(content.status) && toRetry.length === 0) {
    const err = new Error('Content is not in a failed or retrying state');
    err.status = 400;
    throw err;
  }

  if (toRetry.length === 0) {
    content.status = CONTENT_STATUS.PUBLISHED;
    content.publishError = null;
    await content.save();
    return {
      ok: true,
      retried: [],
      skippedAlreadyPublished: alreadyPublished,
      status: content.status,
    };
  }

  const user = await User.findByPk(userId, {
    attributes: ['id', 'twitterAccessToken', 'discordAccessToken'],
  });
  const destinations = [];
  for (const cp of toRetry) {
    const integration = await Integration.findOne({
      where: { userId, provider: cp.platform, status: 'active' },
    });
    destinations.push({ platform: cp.platform, integration, user });
  }
  const linkError = firstUnlinkedRetryError(destinations);
  if (linkError) {
    const err = new Error(linkError);
    err.status = 409;
    throw err;
  }

  const retried = [];
  let anyQueued = false;
  for (const cp of toRetry) {
    cp.errorMessage = null;
    cp.retryCount = 0;
    const queued = await enqueuePublication(
      content.id,
      cp.platform,
      cp.id,
      new Date(),
      { jobIdSuffix: `retry-${Date.now()}-${cp.id}` }
    );
    if (queued) {
      cp.status = CONTENT_PLATFORM_STATUS.QUEUED;
      cp.nextRetryAt = null;
      anyQueued = true;
    } else {
      cp.status = CONTENT_PLATFORM_STATUS.RETRYING;
      cp.nextRetryAt = new Date();
    }
    await cp.save();
    retried.push({
      platform: cp.platform,
      queued: Boolean(queued),
    });
  }

  content.status = anyQueued ? CONTENT_STATUS.QUEUED : CONTENT_STATUS.RETRYING;
  content.publishError = null;
  // Legacy scheduler waits 5 minutes after lastRetryAt; user retry without Redis should be eligible immediately.
  content.lastRetryAt = anyQueued ? new Date() : new Date(Date.now() - 6 * 60 * 1000);
  content.retryCount = (content.retryCount || 0) + 1;
  await content.save();

  logger.info('User retried failed publication', {
    contentId: content.id,
    userId,
    retried: retried.map((r) => r.platform),
    skippedAlreadyPublished: alreadyPublished,
  });

  return {
    ok: true,
    retried,
    skippedAlreadyPublished: alreadyPublished,
    status: content.status,
  };
}
