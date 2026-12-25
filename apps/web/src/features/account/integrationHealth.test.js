import { describe, expect, it } from 'vitest';
import { dashboardIntegrationIssues, frontendRetryBlockReason } from './integrationHealth.js';

describe('dashboard integration health', () => {
  it('flags Twitch when publishing is not connected', () => {
    expect(dashboardIntegrationIssues({ twitch: true, twitchPublishConnected: false })).toEqual([
      { id: 'twitch-publish', href: '/settings?tab=platforms' },
    ]);
  });

  it('stays quiet when Twitch publishing and X tokens are ready', () => {
    expect(dashboardIntegrationIssues({
      twitchPublishConnected: true,
      twitterTokenMissing: false,
    })).toEqual([]);
  });

  it('flags a missing X token even if the account looks linked', () => {
    expect(dashboardIntegrationIssues({
      twitchPublishConnected: true,
      twitter: true,
      twitterTokenMissing: true,
    }).map((issue) => issue.id)).toEqual(['twitter-token']);
  });

  it('fails open on the client when account health has not loaded', () => {
    expect(frontendRetryBlockReason(['twitch'], null)).toBeNull();
  });

  it('blocks a Twitch retry on the client when publishing is not connected', () => {
    expect(frontendRetryBlockReason(['Twitch'], { twitchPublishConnected: false })).toBe('twitch-publish');
  });
});
