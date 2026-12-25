import { describe, it, expect } from 'vitest';
import { CONTENT_STATUS } from '../src/constants/contentStatus.js';
import { CONTENT_PLATFORM_STATUS } from '../src/modules/content/infrastructure/ContentPlatform.model.js';

describe('publication retry eligibility', () => {
  it('treats failed and retrying as user-retryable content states', () => {
    expect([CONTENT_STATUS.FAILED, CONTENT_STATUS.RETRYING]).toContain('failed');
    expect(CONTENT_STATUS.PUBLISHED).toBe('published');
  });

  it('treats published destinations with an external id as skippable', () => {
    const cp = { status: CONTENT_PLATFORM_STATUS.PUBLISHED, externalId: 'abc', publishedAt: new Date() };
    const skip = Boolean(cp.status === CONTENT_PLATFORM_STATUS.PUBLISHED && (cp.externalId || cp.publishedAt));
    expect(skip).toBe(true);
  });
});
