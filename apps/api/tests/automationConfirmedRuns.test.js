import { beforeEach, describe, expect, it, vi } from 'vitest';

const AutomationRule = { findAll: vi.fn() };
const AutomationRun = { create: vi.fn(), findOne: vi.fn(), findAll: vi.fn() };
const announceStreamStarted = vi.fn();
const notifyAkoeNetStreamScheduled = vi.fn();
const emitPlatformEvent = vi.fn();
const dispatchAssistantStreamEvent = vi.fn();
const sendPlatformNotification = vi.fn();
const StreamTimelineEvent = { create: vi.fn() };
const readAutomationRulesForTriggerFromStream = vi.fn();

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
  readAutomationRulesForTriggerFromStream,
}));
vi.mock('../src/lib/dakinisInternalClient.js', () => ({
  isDakinisInternalConfigured: vi.fn(() => true),
}));
vi.mock('../src/utils/akoenetWebhookResolve.js', () => ({
  resolveAkoenetWebhookAndSecret: vi.fn(() => ({ url: '', secret: '' })),
}));
vi.mock('../src/utils/logger.js', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { runAutomationForTrigger } = await import(
  '../src/modules/automation/application/automationExecutor.js'
);

describe('automation confirmed runs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readAutomationRulesForTriggerFromStream.mockResolvedValue(null);
    AutomationRun.findOne.mockResolvedValue(null);
    AutomationRun.create.mockImplementation(async (row) => ({
      ...row,
      save: vi.fn(async function save() {
        return this;
      }),
    }));
  });

  it('marks a Discord announce as confirmed when the webhook accepts it', async () => {
    AutomationRule.findAll.mockResolvedValue([
      {
        id: 3,
        enabled: true,
        triggerType: 'stream.started',
        triggerConfig: null,
        actions: [{ type: 'discord.announce' }],
      },
    ]);
    announceStreamStarted.mockResolvedValue(true);

    await runAutomationForTrigger(
      { id: 7, discordAnnounceWebhookUrl: 'https://discord.com/api/webhooks/1/abc' },
      'stream.started',
      { note: 'live' }
    );

    expect(AutomationRun.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'received', ruleId: 3 })
    );
    const created = await AutomationRun.create.mock.results[0].value;
    expect(created.status).toBe('confirmed');
    expect(created.save).toHaveBeenCalled();
  });

  it('marks a skipped Discord action as executed, not confirmed', async () => {
    AutomationRule.findAll.mockResolvedValue([
      {
        id: 3,
        enabled: true,
        triggerType: 'stream.started',
        triggerConfig: null,
        actions: [{ type: 'discord.announce' }],
      },
    ]);

    await runAutomationForTrigger(
      { id: 7, discordAnnounceWebhookUrl: '' },
      'stream.started',
      {}
    );

    const created = await AutomationRun.create.mock.results[0].value;
    expect(created.status).toBe('executed');
    expect(announceStreamStarted).not.toHaveBeenCalled();
  });

  it('skips a second fire of the same rule during cooldown', async () => {
    AutomationRule.findAll.mockResolvedValue([
      {
        id: 3,
        enabled: true,
        triggerType: 'content.publication.failed',
        triggerConfig: null,
        actions: [{ type: 'timeline.log', params: { label: 'fail' } }],
      },
    ]);
    AutomationRun.findOne.mockResolvedValue({
      status: 'confirmed',
      createdAt: new Date(),
    });

    const results = await runAutomationForTrigger(
      { id: 7 },
      'content.publication.failed',
      { platform: 'twitch' }
    );

    expect(results).toEqual([{ ruleId: 3, skipped: true, reason: 'cooldown' }]);
    expect(AutomationRun.create).not.toHaveBeenCalled();
    expect(StreamTimelineEvent.create).not.toHaveBeenCalled();
  });
});
