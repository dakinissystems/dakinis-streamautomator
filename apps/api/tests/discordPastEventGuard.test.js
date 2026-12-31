import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DiscordPastEventError,
  createDiscordScheduledEvent,
  isDiscordEventStartInPast,
} from '../src/utils/discordPublish.js';

describe('isDiscordEventStartInPast', () => {
  it('treats a February start as past in December', () => {
    expect(isDiscordEventStartInPast('2026-02-17T08:40:00.000Z', Date.parse('2026-12-30T23:57:00.000Z'))).toBe(true);
  });

  it('keeps a future start eligible for Discord create', () => {
    expect(isDiscordEventStartInPast('2026-12-31T01:00:00.000Z', Date.parse('2026-12-30T23:57:00.000Z'))).toBe(false);
  });
});

describe('createDiscordScheduledEvent past guard', () => {
  const originalToken = process.env.DISCORD_BOT_TOKEN;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    process.env.DISCORD_BOT_TOKEN = originalToken;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('refuses to recreate a past event as now plus five minutes', async () => {
    process.env.DISCORD_BOT_TOKEN = 'test-token';
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    await expect(createDiscordScheduledEvent(
      '943973180060606514',
      'test stream',
      '2026-02-20T08:56:00.000Z',
      {
        scheduledEndTime: '2026-02-20T09:56:00.000Z',
        location: 'Online Event',
      },
    )).rejects.toBeInstanceOf(DiscordPastEventError);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
