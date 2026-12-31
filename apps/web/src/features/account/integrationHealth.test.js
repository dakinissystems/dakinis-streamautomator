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

  it('flags Kick only when a failed Kick post exists and Kick is not linked', () => {
    expect(dashboardIntegrationIssues(
      { twitchPublishConnected: true, kick: false },
      [{ status: 'failed', platforms: ['kick'] }],
    ).map((issue) => issue.id)).toEqual(['kick-unlinked']);
    expect(dashboardIntegrationIssues(
      { twitchPublishConnected: true, kick: false },
      [{ status: 'published', platforms: ['kick'] }],
    )).toEqual([]);
  });

  it('blocks a Kick retry on the client when Kick is not linked', () => {
    expect(frontendRetryBlockReason(['Kick'], { kick: false })).toBe('kick-unlinked');
    expect(frontendRetryBlockReason(['kick'], { kick: true })).toBeNull();
  });

  it('flags YouTube only when a failed YouTube post exists and YouTube is not linked', () => {
    expect(dashboardIntegrationIssues(
      { twitchPublishConnected: true, youtube: false },
      [{ status: 'failed', platforms: ['youtube'] }],
    ).map((issue) => issue.id)).toEqual(['youtube-unlinked']);
    expect(dashboardIntegrationIssues(
      { twitchPublishConnected: true, youtube: false },
      [{ status: 'published', platforms: ['youtube'] }],
    )).toEqual([]);
  });

  it('blocks a YouTube retry on the client when YouTube is not linked', () => {
    expect(frontendRetryBlockReason(['YouTube'], { youtube: false })).toBe('youtube-unlinked');
    expect(frontendRetryBlockReason(['youtube'], { youtube: true })).toBeNull();
  });

  it('flags Discord only when a failed Discord post exists and Discord is not linked', () => {
    expect(dashboardIntegrationIssues(
      { twitchPublishConnected: true, discord: false },
      [{ status: 'failed', platforms: ['discord'] }],
    ).map((issue) => issue.id)).toEqual(['discord-unlinked']);
    expect(dashboardIntegrationIssues(
      { twitchPublishConnected: true, discord: false },
      [{ status: 'published', platforms: ['discord'] }],
    )).toEqual([]);
  });

  it('blocks a Discord retry on the client when Discord is not linked', () => {
    expect(frontendRetryBlockReason(['Discord'], { discord: false })).toBe('discord-unlinked');
    expect(frontendRetryBlockReason(['discord'], { discord: true })).toBeNull();
  });
});
