import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTENT_STATUS } from '../src/constants/contentStatus.js';
import { CONTENT_PLATFORM_STATUS } from '../src/modules/content/infrastructure/ContentPlatform.model.js';

const Content = { findByPk: vi.fn() };
const ContentPlatform = { findOne: vi.fn(), create: vi.fn(), findAll: vi.fn() };

vi.mock('../src/modules/content/infrastructure/models.js', () => ({
  Content,
  ContentPlatform,
}));

const {
  applyPlatformPublishResult,
  decideStalePendingRepair,
  inferPlatformExternalId,
} = await import('../src/modules/content/application/publicationStatus.js');

describe('inferPlatformExternalId', () => {
  it('prefers the Discord event id when the destination has no external id yet', () => {
    expect(inferPlatformExternalId({ discordEventId: 'evt-1' }, 'discord', {})).toBe('evt-1');
  });

  it('prefers the Twitch segment id for a successful schedule publish', () => {
    expect(inferPlatformExternalId({ twitchSegmentId: 'seg-1' }, 'twitch', {})).toBe('seg-1');
  });
});

describe('applyPlatformPublishResult', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('marks a destination published and stores the Discord event id', async () => {
    const save = vi.fn();
    const row = {
      status: CONTENT_PLATFORM_STATUS.PENDING,
      save,
    };
    Content.findByPk.mockResolvedValue({
      id: 86,
      discordEventId: '1475297223825821696',
      publishedAt: new Date('2026-02-20T15:00:32.022Z'),
    });
    ContentPlatform.findOne.mockResolvedValue(row);

    await applyPlatformPublishResult({ id: 86 }, 'discord', { success: true });

    expect(row.status).toBe(CONTENT_PLATFORM_STATUS.PUBLISHED);
    expect(row.externalId).toBe('1475297223825821696');
    expect(row.errorMessage).toBeNull();
    expect(save).toHaveBeenCalledOnce();
  });

  it('marks a destination failed without republishing', async () => {
    const save = vi.fn();
    const row = {
      status: CONTENT_PLATFORM_STATUS.PENDING,
      save,
    };
    Content.findByPk.mockResolvedValue({ id: 93 });
    ContentPlatform.findOne.mockResolvedValue(row);

    await applyPlatformPublishResult(
      { id: 93 },
      'twitch',
      { success: false, failed: true, reason: 'twitch not linked. Connect twitch in Settings.' }
    );

    expect(row.status).toBe(CONTENT_PLATFORM_STATUS.FAILED);
    expect(row.errorMessage).toContain('twitch not linked');
    expect(save).toHaveBeenCalledOnce();
  });
});

describe('decideStalePendingRepair', () => {
  it('repairs a published Discord destination that already has an event id', () => {
    expect(decideStalePendingRepair(
      { status: CONTENT_STATUS.PUBLISHED, discordEventId: 'evt-9', deletedAt: null },
      { status: CONTENT_PLATFORM_STATUS.PENDING, platform: 'discord' }
    )).toEqual({
      status: CONTENT_PLATFORM_STATUS.PUBLISHED,
      externalId: 'evt-9',
      errorMessage: null,
    });
  });

  it('marks a leftover Twitch destination failed when publishError names Twitch', () => {
    expect(decideStalePendingRepair(
      {
        status: CONTENT_STATUS.PUBLISHED,
        publishError: 'twitch not linked. Connect twitch in Settings.',
        deletedAt: null,
      },
      { status: CONTENT_PLATFORM_STATUS.PENDING, platform: 'twitch' }
    )).toEqual({
      status: CONTENT_PLATFORM_STATUS.FAILED,
      errorMessage: 'twitch not linked. Connect twitch in Settings.',
    });
  });

  it('leaves a past Discord destination pending when no event id exists', () => {
    expect(decideStalePendingRepair(
      { status: CONTENT_STATUS.PUBLISHED, discordEventId: null, deletedAt: null },
      { status: CONTENT_PLATFORM_STATUS.PENDING, platform: 'discord' }
    )).toBeNull();
  });

  it('marks pending destinations failed when the content itself failed', () => {
    expect(decideStalePendingRepair(
      {
        status: CONTENT_STATUS.FAILED,
        publishError: 'No active integration found for platform twitch',
        deletedAt: null,
      },
      { status: CONTENT_PLATFORM_STATUS.PENDING, platform: 'twitch' }
    )).toEqual({
      status: CONTENT_PLATFORM_STATUS.FAILED,
      errorMessage: 'No active integration found for platform twitch',
    });
  });
});
