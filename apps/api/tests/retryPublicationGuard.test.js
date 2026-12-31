import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTENT_STATUS } from '../src/constants/contentStatus.js';
import { CONTENT_PLATFORM_STATUS } from '../src/modules/content/infrastructure/ContentPlatform.model.js';

const enqueuePublication = vi.fn();
const Content = { findOne: vi.fn() };
const ContentPlatform = { findAll: vi.fn() };
const User = { findByPk: vi.fn() };
const Integration = { findOne: vi.fn() };

vi.mock('../src/modules/content/infrastructure/models.js', () => ({
  Content,
  ContentPlatform,
}));
vi.mock('../src/modules/users/infrastructure/models.js', () => ({ User }));
vi.mock('../src/modules/integrations/infrastructure/models.js', () => ({ Integration }));
vi.mock('../src/services/publicationQueueService.js', () => ({ enqueuePublication }));
vi.mock('../src/utils/logger.js', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { retryFailedPublication } = await import('../src/modules/content/application/retryPublicationService.js');

describe('retryFailedPublication destination guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Content.findOne.mockResolvedValue({
      id: 41,
      userId: 7,
      status: CONTENT_STATUS.FAILED,
      save: vi.fn(),
    });
    ContentPlatform.findAll.mockResolvedValue([
      {
        id: 9,
        platform: 'twitch',
        status: CONTENT_PLATFORM_STATUS.FAILED,
        save: vi.fn(),
      },
    ]);
    User.findByPk.mockResolvedValue({ id: 7, twitterAccessToken: null, discordAccessToken: null });
  });

  it('returns 409 and does not enqueue when Twitch is not linked', async () => {
    Integration.findOne.mockResolvedValue(null);

    await expect(retryFailedPublication(41, 7)).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/Twitch not linked/),
    });
    expect(enqueuePublication).not.toHaveBeenCalled();
  });

  it('returns 409 and does not enqueue when Kick is not linked', async () => {
    ContentPlatform.findAll.mockResolvedValue([
      {
        id: 11,
        platform: 'kick',
        status: CONTENT_PLATFORM_STATUS.FAILED,
        save: vi.fn(),
      },
    ]);
    Integration.findOne.mockResolvedValue(null);

    await expect(retryFailedPublication(41, 7)).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/Kick not linked/),
    });
    expect(enqueuePublication).not.toHaveBeenCalled();
  });

  it('enqueues when Twitch publishing has a refresh token', async () => {
    Integration.findOne.mockResolvedValue({ refreshToken: 'present', accessToken: null });
    enqueuePublication.mockResolvedValue(true);

    const result = await retryFailedPublication(41, 7);

    expect(result.ok).toBe(true);
    expect(enqueuePublication).toHaveBeenCalledTimes(1);
  });

  it('returns 409 and does not enqueue when YouTube is not linked', async () => {
    ContentPlatform.findAll.mockResolvedValue([
      {
        id: 12,
        platform: 'youtube',
        status: CONTENT_PLATFORM_STATUS.FAILED,
        save: vi.fn(),
      },
    ]);
    Integration.findOne.mockResolvedValue(null);

    await expect(retryFailedPublication(41, 7)).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/youtube not linked/i),
    });
    expect(enqueuePublication).not.toHaveBeenCalled();
  });

  it('returns 409 and does not enqueue when Discord is not linked', async () => {
    ContentPlatform.findAll.mockResolvedValue([
      {
        id: 14,
        platform: 'discord',
        status: CONTENT_PLATFORM_STATUS.FAILED,
        save: vi.fn(),
      },
    ]);
    Integration.findOne.mockResolvedValue(null);
    User.findByPk.mockResolvedValue({ id: 7, twitterAccessToken: null, discordAccessToken: null });

    await expect(retryFailedPublication(41, 7)).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/discord not linked/i),
    });
    expect(enqueuePublication).not.toHaveBeenCalled();
  });

  it('skips a failed destination that already has an external id', async () => {
    ContentPlatform.findAll.mockResolvedValue([
      {
        id: 13,
        platform: 'kick',
        status: CONTENT_PLATFORM_STATUS.FAILED,
        externalId: 'already-there',
        save: vi.fn(),
      },
    ]);

    const result = await retryFailedPublication(41, 7);

    expect(result.retried).toEqual([]);
    expect(result.skippedAlreadyPublished).toEqual(['kick']);
    expect(enqueuePublication).not.toHaveBeenCalled();
    expect(Integration.findOne).not.toHaveBeenCalled();
  });
});
