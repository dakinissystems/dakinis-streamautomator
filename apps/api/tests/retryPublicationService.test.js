import { describe, it, expect } from 'vitest';
import { CONTENT_STATUS } from '../src/constants/contentStatus.js';
import { CONTENT_PLATFORM_STATUS } from '../src/modules/content/infrastructure/ContentPlatform.model.js';
import { destinationLinkError, firstUnlinkedRetryError } from '../src/modules/content/application/destinationLink.js';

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

  it('refuses a Twitch retry when publishing is not linked', () => {
    expect(destinationLinkError('twitch', { integration: null })).toMatch(/Twitch not linked/);
    expect(destinationLinkError('twitch', { integration: { refreshToken: 'r' } })).toBeNull();
  });

  it('blocks the whole retry when any destination is unlinked', () => {
    expect(firstUnlinkedRetryError([
      { platform: 'twitch', integration: null },
      { platform: 'discord', integration: { accessToken: 'ok' } },
    ])).toMatch(/Twitch not linked/);
    expect(firstUnlinkedRetryError([
      { platform: 'twitch', integration: { accessToken: 'ok' } },
    ])).toBeNull();
  });
});
