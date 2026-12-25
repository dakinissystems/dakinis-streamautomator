import { beforeEach, describe, expect, it, vi } from 'vitest';

const AutomationRule = { findOne: vi.fn() };
const AutomationRun = { create: vi.fn(), findAll: vi.fn() };
const announceStreamStarted = vi.fn();
const notifyAkoeNetStreamScheduled = vi.fn();
const emitPlatformEvent = vi.fn();
const dispatchAssistantStreamEvent = vi.fn();
const sendPlatformNotification = vi.fn();
const StreamTimelineEvent = { create: vi.fn() };
const isDakinisInternalConfigured = vi.fn(() => true);
const resolveAkoenetWebhookAndSecret = vi.fn(() => ({ url: '', secret: '' }));

vi.mock('../src/modules/automation/infrastructure/AutomationRule.model.js', () => ({
  default: AutomationRule,
}));
vi.mock('../src/modules/automation/infrastructure/AutomationRun.model.js', () => ({
  default: AutomationRun,
}));
vi.mock('../src/modules/content/infrastructure/models.js', () => ({
  StreamTimelineEvent,
}));
vi.mock('../src/services/platformIntegrationService.js', () => ({
  emitPlatformEvent,
  dispatchAssistantStreamEvent,
  sendPlatformNotification,
  PLATFORM_EVENTS: { STREAM_STARTED: 'stream.started' },
}));
vi.mock('../src/utils/discordAnnounce.js', () => ({ announceStreamStarted }));
vi.mock('../src/services/akoeNetWebhookService.js', () => ({ notifyAkoeNetStreamScheduled }));
vi.mock('../src/lib/automationStreamSync.js', () => ({
  readAutomationRulesForTriggerFromStream: vi.fn(),
}));
vi.mock('../src/lib/dakinisInternalClient.js', () => ({ isDakinisInternalConfigured }));
vi.mock('../src/utils/akoenetWebhookResolve.js', () => ({ resolveAkoenetWebhookAndSecret }));
vi.mock('../src/utils/logger.js', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const {
  previewAutomationRule,
  dryRunAutomationRule,
} = await import('../src/modules/automation/application/automationExecutor.js');

describe('automation dry-run', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isDakinisInternalConfigured.mockReturnValue(true);
    resolveAkoenetWebhookAndSecret.mockReturnValue({ url: '', secret: '' });
    AutomationRun.create.mockResolvedValue({ id: 1 });
  });

  it('reports missing Discord webhook without sending', () => {
    const preview = previewAutomationRule(
      { id: 7, discordAnnounceWebhookUrl: '' },
      {
        id: 3,
        enabled: true,
        triggerType: 'stream.started',
        actions: [{ type: 'discord.announce', params: { message: 'hola' } }],
      }
    );

    expect(preview.dryRun).toBe(true);
    expect(preview.wouldExecute).toBe(false);
    expect(preview.actions[0]).toEqual({
      action: 'discord.announce',
      wouldRun: false,
      reason: 'no_discord_webhook',
    });
    expect(announceStreamStarted).not.toHaveBeenCalled();
  });

  it('marks a configured Discord action as runnable without posting', () => {
    const preview = previewAutomationRule(
      { id: 7, discordAnnounceWebhookUrl: 'https://discord.example/webhook' },
      {
        id: 3,
        enabled: true,
        triggerType: 'stream.started',
        actions: [{ type: 'discord.announce' }],
      }
    );

    expect(preview.wouldExecute).toBe(true);
    expect(preview.actions[0].wouldRun).toBe(true);
    expect(announceStreamStarted).not.toHaveBeenCalled();
  });

  it('persists a dry-run record and never executes actions', async () => {
    AutomationRule.findOne.mockResolvedValue({
      id: 3,
      enabled: true,
      triggerType: 'stream.started',
      actions: [
        { type: 'discord.announce' },
        { type: 'timeline.log', params: { label: 'live' } },
      ],
    });

    const preview = await dryRunAutomationRule(
      { id: 7, discordAnnounceWebhookUrl: 'https://discord.example/webhook' },
      3
    );

    expect(preview.wouldExecute).toBe(true);
    expect(AutomationRun.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        ruleId: 3,
        status: 'dry_run',
      })
    );
    expect(announceStreamStarted).not.toHaveBeenCalled();
    expect(StreamTimelineEvent.create).not.toHaveBeenCalled();
    expect(notifyAkoeNetStreamScheduled).not.toHaveBeenCalled();
    expect(emitPlatformEvent).not.toHaveBeenCalled();
    expect(dispatchAssistantStreamEvent).not.toHaveBeenCalled();
    expect(sendPlatformNotification).not.toHaveBeenCalled();
  });

  it('returns 404 when the rule belongs to someone else', async () => {
    AutomationRule.findOne.mockResolvedValue(null);
    await expect(dryRunAutomationRule({ id: 7 }, 99)).rejects.toMatchObject({
      status: 404,
      message: 'not_found',
    });
    expect(AutomationRun.create).not.toHaveBeenCalled();
  });
});
