import { beforeEach, describe, expect, it, vi } from 'vitest';

const Integration = { findOne: vi.fn() };
const TwitchEventSubSubscription = { findOne: vi.fn() };
const User = { findByPk: vi.fn(), findOne: vi.fn() };
const StreamTimelineEvent = { findOne: vi.fn() };
const runAutomationForTrigger = vi.fn();

vi.mock('../src/modules/integrations/infrastructure/models.js', () => ({
  Integration,
  TwitchEventSubSubscription,
}));
vi.mock('../src/modules/users/infrastructure/models.js', () => ({ User }));
vi.mock('../src/modules/content/infrastructure/models.js', () => ({ StreamTimelineEvent }));
vi.mock('../src/modules/integrations/application/twitchService.js', () => ({
  twitchService: {
    deleteEventSubSubscription: vi.fn(),
    createEventSubSubscription: vi.fn(),
  },
}));
vi.mock('../src/services/platformIntegrationService.js', () => ({
  handleStreamStarted: vi.fn(),
  handleStreamEnded: vi.fn(),
}));
vi.mock('../src/modules/automation/application/automationExecutor.js', () => ({
  runAutomationForTrigger,
}));
vi.mock('../src/modules/integrations/application/liveStatusService.js', () => ({
  clearLiveStatusCache: vi.fn(),
}));
const seenEventSub = new Set();
vi.mock('../src/modules/integrations/application/webhookIdempotency.js', () => ({
  rememberWebhookMessage: vi.fn(async ({ messageId }) => {
    if (!messageId) return true;
    if (seenEventSub.has(messageId)) return false;
    seenEventSub.add(messageId);
    return true;
  }),
}));
vi.mock('../src/utils/logger.js', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const {
  eventSubCondition,
  handleTwitchEngagementNotification,
} = await import('../src/modules/integrations/application/twitchEventSubService.js');

describe('Twitch EventSub follow and subscribe', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seenEventSub.clear();
    Integration.findOne.mockResolvedValue({ userId: 7 });
    User.findByPk.mockResolvedValue({ id: 7 });
    runAutomationForTrigger.mockResolvedValue([]);
  });

  it('requires moderator_user_id for channel.follow', () => {
    expect(eventSubCondition('555', 'channel.follow')).toEqual({ moderator_user_id: '555' });
    expect(eventSubCondition('555', 'channel.subscribe')).toEqual({});
  });

  it('fires twitch.follow automation for a follow event', async () => {
    const result = await handleTwitchEngagementNotification({
      messageId: 'msg-follow-1',
      subscriptionType: 'channel.follow',
      event: {
        broadcaster_user_id: '555',
        user_id: '99',
        user_login: 'viewer1',
        user_name: 'Viewer1',
      },
      condition: { broadcaster_user_id: '555' },
    });

    expect(result).toEqual({ ok: true, action: 'follow' });
    expect(runAutomationForTrigger).toHaveBeenCalledWith(
      { id: 7 },
      'twitch.follow',
      expect.objectContaining({
        platform: 'twitch',
        payload: expect.objectContaining({ userLogin: 'viewer1' }),
      })
    );
  });

  it('fires twitch.subscription automation for a subscribe event', async () => {
    const result = await handleTwitchEngagementNotification({
      messageId: 'msg-sub-1',
      subscriptionType: 'channel.subscribe',
      event: {
        broadcaster_user_id: '555',
        user_id: '88',
        user_login: 'subber',
        user_name: 'Subber',
        tier: '1000',
        is_gift: false,
      },
      condition: { broadcaster_user_id: '555' },
    });

    expect(result).toEqual({ ok: true, action: 'subscribe' });
    expect(runAutomationForTrigger).toHaveBeenCalledWith(
      { id: 7 },
      'twitch.subscription',
      expect.objectContaining({
        payload: expect.objectContaining({ tier: '1000', isGift: false }),
      })
    );
  });

  it('dedupes the same EventSub message id', async () => {
    const payload = {
      messageId: 'msg-follow-dup',
      subscriptionType: 'channel.follow',
      event: { broadcaster_user_id: '555', user_login: 'viewer1' },
      condition: { broadcaster_user_id: '555' },
    };
    await handleTwitchEngagementNotification(payload);
    const second = await handleTwitchEngagementNotification(payload);
    expect(second).toEqual({ skipped: true, reason: 'duplicate_message' });
    expect(runAutomationForTrigger).toHaveBeenCalledTimes(1);
  });
});
