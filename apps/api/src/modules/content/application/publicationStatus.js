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
