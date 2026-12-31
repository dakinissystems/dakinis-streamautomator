import { beforeEach, describe, expect, it, vi } from 'vitest';

const StreamTimelineEvent = { create: vi.fn() };
const AutomationRule = { findAll: vi.fn() };
const runAutomationForTrigger = vi.fn();
const startDirectorForStream = vi.fn();
const announceStreamStarted = vi.fn();
const dakinisInternalFetch = vi.fn();
const isDakinisInternalConfigured = vi.fn(() => true);

vi.mock('../src/utils/logger.js', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../src/lib/dakinisInternalClient.js', () => ({
  dakinisInternalFetch,
  isDakinisInternalConfigured,
}));
vi.mock('../src/modules/content/infrastructure/models.js', () => ({
  StreamTimelineEvent,
}));
vi.mock('../src/modules/automation/application/automationExecutor.js', () => ({
  runAutomationForTrigger,
}));
vi.mock('../src/modules/automation/infrastructure/AutomationRule.model.js', () => ({
  default: AutomationRule,
}));
vi.mock('../src/modules/automation/application/directorService.js', () => ({
  startDirectorForStream,
  endActiveDirectorSession: vi.fn(),
}));
vi.mock('../src/utils/discordAnnounce.js', () => ({ announceStreamStarted }));
vi.mock('../src/utils/publicStreamerShareUrl.js', () => ({
  buildPublicStreamerShareUrl: vi.fn(() => 'https://streamautomator.com/streamer/demo'),
}));

const { handleStreamStarted, handleStreamEnded, dispatchAssistantStreamEvent } = await import(
  '../src/services/platformIntegrationService.js'
);

function assistantCalls() {
  return dakinisInternalFetch.mock.calls.filter(([path]) =>
    String(path).includes('/assistant/events')
  );
}

describe('stream started AkoeNet notice', () => {
  const user = {
    id: 7,
    username: 'demo',
    platformAuthSub: 'plat-7',
    akoenetServerId: '42',
    discordAnnounceWebhookUrl: 'https://discord.com/api/webhooks/1/abc',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    StreamTimelineEvent.create.mockResolvedValue({ id: 1 });
    runAutomationForTrigger.mockResolvedValue([]);
    startDirectorForStream.mockResolvedValue({ ok: true });
    announceStreamStarted.mockResolvedValue(true);
    dakinisInternalFetch.mockResolvedValue({ ok: true });
    isDakinisInternalConfigured.mockReturnValue(true);
  });

  it('keeps the Internal AkoeNet dispatch when no start rule announces AkoeNet', async () => {
    AutomationRule.findAll.mockResolvedValue([
      {
        enabled: true,
        triggerType: 'stream.started',
        actions: [{ type: 'discord.announce' }],
      },
    ]);

    const result = await handleStreamStarted(user, { title: 'Live', platform: 'twitch' });

    expect(assistantCalls()).toHaveLength(1);
    expect(assistantCalls()[0][1]).toEqual(
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ type: 'stream.started' }),
      })
    );
    expect(result.akoenet).toEqual({ ok: true });
    expect(announceStreamStarted).not.toHaveBeenCalled();
  });

  it('skips the duplicate AkoeNet dispatch when a start rule already has akoenet.assistant', async () => {
    AutomationRule.findAll.mockResolvedValue([
      {
        enabled: true,
        triggerType: 'stream.started',
        actions: [{ type: 'akoenet.assistant', params: { type: 'stream.started' } }],
      },
    ]);

    const result = await handleStreamStarted(user, { title: 'Live', platform: 'twitch' });

    expect(assistantCalls()).toHaveLength(0);
    expect(result.akoenet).toEqual({ skipped: true, reason: 'handled_by_automation' });
    expect(runAutomationForTrigger).toHaveBeenCalledWith(
      user,
      'stream.started',
      expect.objectContaining({ title: 'Live' })
    );
  });

  it('keeps the Internal AkoeNet dispatch when no end rule announces AkoeNet', async () => {
    AutomationRule.findAll.mockResolvedValue([]);

    const result = await handleStreamEnded(user, { title: 'Live', platform: 'twitch' });

    expect(assistantCalls()).toHaveLength(1);
    expect(assistantCalls()[0][1]).toEqual(
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ type: 'stream.ended' }),
      })
    );
    expect(result.akoenet).toEqual({ ok: true });
  });

  it('skips the duplicate AkoeNet dispatch when an end rule already has akoenet.assistant', async () => {
    AutomationRule.findAll.mockResolvedValue([
      {
        enabled: true,
        triggerType: 'stream.ended',
        actions: [{ type: 'akoenet.assistant', params: { type: 'stream.ended' } }],
      },
    ]);

    const result = await handleStreamEnded(user, { title: 'Live', platform: 'twitch' });

    expect(assistantCalls()).toHaveLength(0);
    expect(result.akoenet).toEqual({ skipped: true, reason: 'handled_by_automation' });
    expect(runAutomationForTrigger).toHaveBeenCalledWith(
      user,
      'stream.ended',
      expect.objectContaining({ title: 'Live' })
    );
  });

  it('returns a skipped reason when the user has no AkoeNet server', async () => {
    const skipped = await dispatchAssistantStreamEvent(
      { id: 7, username: 'demo' },
      'stream.started',
      {}
    );
    expect(skipped).toEqual({ skipped: true, reason: 'no_akoenet_server' });
    expect(dakinisInternalFetch).not.toHaveBeenCalled();
  });
});
