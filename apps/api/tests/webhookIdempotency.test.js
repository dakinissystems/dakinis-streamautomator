import { beforeEach, describe, expect, it, vi } from 'vitest';

const PlatformWebhookEvent = { findOne: vi.fn(), create: vi.fn() };

vi.mock('../src/modules/integrations/infrastructure/PlatformWebhookEvent.model.js', () => ({
  default: PlatformWebhookEvent,
}));
vi.mock('../src/utils/logger.js', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const { rememberWebhookMessage } = await import(
  '../src/modules/integrations/application/webhookIdempotency.js'
);

describe('webhook idempotency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    PlatformWebhookEvent.findOne.mockResolvedValue(null);
    PlatformWebhookEvent.create.mockResolvedValue({ id: 1 });
  });

  it('accepts the first Kick message and rejects a persisted duplicate', async () => {
    const first = await rememberWebhookMessage({
      provider: 'kick',
      messageId: 'kick-msg-1',
      eventType: 'livestream.status.updated',
    });
    expect(first).toBe(true);
    expect(PlatformWebhookEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'kick', messageId: 'kick-msg-1' })
    );

    PlatformWebhookEvent.findOne.mockResolvedValue({ id: 1 });
    const second = await rememberWebhookMessage({
      provider: 'kick',
      messageId: 'kick-msg-1',
      eventType: 'livestream.status.updated',
    });
    expect(second).toBe(false);
  });

  it('falls back to memory when the table is missing', async () => {
    PlatformWebhookEvent.findOne.mockRejectedValue(new Error('relation "PlatformWebhookEvents" does not exist'));
    const first = await rememberWebhookMessage({
      provider: 'twitch-eventsub',
      messageId: 'evt-fallback-1',
    });
    const second = await rememberWebhookMessage({
      provider: 'twitch-eventsub',
      messageId: 'evt-fallback-1',
    });
    expect(first).toBe(true);
    expect(second).toBe(false);
  });
});
