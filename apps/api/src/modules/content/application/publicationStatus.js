/**
 * Roll Content.status up from destination rows so a worker failure is visible.
 */

import { Content, ContentPlatform } from '../infrastructure/models.js';
import { CONTENT_STATUS } from '../../../constants/contentStatus.js';
import { CONTENT_PLATFORM_STATUS } from '../infrastructure/ContentPlatform.model.js';

export function rollupContentStatus(platformStatuses = []) {
  const statuses = platformStatuses.map((status) => String(status || '').toLowerCase()).filter(Boolean);
  if (statuses.length === 0) return null;
  if (statuses.every((status) => status === CONTENT_PLATFORM_STATUS.PUBLISHED)) {
    return CONTENT_STATUS.PUBLISHED;
  }
  if (statuses.some((status) => (
    status === CONTENT_PLATFORM_STATUS.RETRYING || status === CONTENT_PLATFORM_STATUS.PUBLISHING
  ))) {
    return CONTENT_STATUS.RETRYING;
  }
  const stillOpen = statuses.some((status) => (
    status === CONTENT_PLATFORM_STATUS.PENDING || status === CONTENT_PLATFORM_STATUS.QUEUED
  ));
  if (statuses.some((status) => status === CONTENT_PLATFORM_STATUS.FAILED) && !stillOpen) {
    return statuses.some((status) => status === CONTENT_PLATFORM_STATUS.PUBLISHED)
      ? CONTENT_STATUS.PUBLISHED
      : CONTENT_STATUS.FAILED;
  }
  if (stillOpen) return CONTENT_STATUS.QUEUED;
  return null;
}

export async function syncContentPublicationStatus(contentId) {
  const content = await Content.findByPk(contentId);
  if (!content) return null;

  const platforms = await ContentPlatform.findAll({ where: { contentId } });
  const nextStatus = rollupContentStatus(platforms.map((row) => row.status));
  if (!nextStatus) return content.status;

  const failed = platforms.find((row) => row.errorMessage);
  content.status = nextStatus;
  if (nextStatus === CONTENT_STATUS.PUBLISHED) {
    content.publishError = platforms.some((row) => row.status === CONTENT_PLATFORM_STATUS.FAILED)
      ? (failed?.errorMessage || content.publishError)
      : null;
    content.publishedAt = content.publishedAt || new Date();
  } else if (nextStatus === CONTENT_STATUS.FAILED || nextStatus === CONTENT_STATUS.RETRYING) {
    content.publishError = failed?.errorMessage || content.publishError;
  }
  await content.save();
  return content.status;
}

export function inferPlatformExternalId(content, platform, result = {}) {
  if (result?.externalId) return String(result.externalId);
  const normalized = String(platform || '').trim().toLowerCase();
  if (normalized === 'discord' && content?.discordEventId) return String(content.discordEventId);
  if (normalized === 'twitch' && content?.twitchSegmentId) return String(content.twitchSegmentId);
  return null;
}

/**
 * Persist the per-destination result of a legacy in-process publish.
 * Does not roll Content.status up: the legacy scheduler still owns that.
 */
export async function applyPlatformPublishResult(content, platform, result = {}) {
  const normalized = String(platform || '').trim().toLowerCase();
  if (!content?.id || !normalized) return null;

  const latest = await Content.findByPk(content.id);
  const source = latest || content;

  let row = await ContentPlatform.findOne({
    where: { contentId: content.id, platform: normalized },
  });
  if (!row) {
    row = await ContentPlatform.create({
      contentId: content.id,
      platform: normalized,
      status: CONTENT_PLATFORM_STATUS.PENDING,
    });
  }

  if (row.status === CONTENT_PLATFORM_STATUS.PUBLISHED && (row.externalId || row.publishedAt)) {
    return row;
  }

  const queued = result.queued === true;
  const retrying = result.willRetry === true;
  const succeeded = (result.success === true || result.skipped === true) && result.failed !== true && !queued;

  if (succeeded) {
    row.status = CONTENT_PLATFORM_STATUS.PUBLISHED;
    row.errorMessage = null;
    row.retryCount = 0;
    row.nextRetryAt = null;
    row.publishedAt = row.publishedAt || source.publishedAt || new Date();
    const externalId = inferPlatformExternalId(source, normalized, result);
    if (externalId) row.externalId = externalId;
  } else if (queued) {
    row.status = CONTENT_PLATFORM_STATUS.QUEUED;
    row.errorMessage = result.reason || row.errorMessage || null;
  } else if (retrying) {
    row.status = CONTENT_PLATFORM_STATUS.RETRYING;
    row.errorMessage = result.reason || result.error || row.errorMessage || null;
  } else {
    row.status = CONTENT_PLATFORM_STATUS.FAILED;
    row.errorMessage = result.reason || result.error || 'publication failed';
    row.nextRetryAt = null;
  }

  await row.save();
  return row;
}

export function decideStalePendingRepair(content, platformRow) {
  if (!content || content.deletedAt || !platformRow) return null;
  if (String(platformRow.status || '').toLowerCase() !== CONTENT_PLATFORM_STATUS.PENDING) return null;

  const platform = String(platformRow.platform || '').trim().toLowerCase();
  if (platform === 'discord' && content.discordEventId) {
    return {
      status: CONTENT_PLATFORM_STATUS.PUBLISHED,
      externalId: String(content.discordEventId),
      errorMessage: null,
    };
  }
  if (platform === 'twitch' && content.twitchSegmentId) {
    return {
      status: CONTENT_PLATFORM_STATUS.PUBLISHED,
      externalId: String(content.twitchSegmentId),
      errorMessage: null,
    };
  }

  const error = String(content.publishError || '').trim();
  if (!error) return null;

  if (content.status === CONTENT_STATUS.FAILED) {
    return {
      status: CONTENT_PLATFORM_STATUS.FAILED,
      errorMessage: error,
    };
  }

  if (content.status === CONTENT_STATUS.PUBLISHED && error.toLowerCase().includes(platform)) {
    return {
      status: CONTENT_PLATFORM_STATUS.FAILED,
      errorMessage: error,
    };
  }

  return null;
}

/**
 * Repair leftover pending destination rows using stored success IDs or errors.
 * Does not republish and does not change Content.status.
 */
export async function reconcileStalePendingPlatforms({ limit = 200 } = {}) {
  const pending = await ContentPlatform.findAll({
    where: { status: CONTENT_PLATFORM_STATUS.PENDING },
    limit,
  });

  let repaired = 0;
  for (const row of pending) {
    const content = await Content.findByPk(row.contentId);
    const decision = decideStalePendingRepair(content, row);
    if (!decision) continue;

    row.status = decision.status;
    row.errorMessage = decision.errorMessage ?? null;
    if (decision.externalId) row.externalId = decision.externalId;
    if (decision.status === CONTENT_PLATFORM_STATUS.PUBLISHED) {
      row.publishedAt = row.publishedAt || content.publishedAt || new Date();
      row.nextRetryAt = null;
    }
    await row.save();
    repaired += 1;
  }

  return { scanned: pending.length, repaired };
}
