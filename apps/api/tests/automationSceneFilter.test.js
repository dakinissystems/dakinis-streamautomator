import { beforeEach, describe, expect, it, vi } from 'vitest';

const AutomationRule = { findAll: vi.fn() };
const AutomationRun = { create: vi.fn(), findOne: vi.fn(), findAll: vi.fn() };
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
  emitPlatformEvent: vi.fn(),
  dispatchAssistantStreamEvent: vi.fn(),
  sendPlatformNotification: vi.fn(),
  PLATFORM_EVENTS: { STREAM_STARTED: 'stream.started' },
}));
vi.mock('../src/utils/discordAnnounce.js', () => ({ announceStreamStarted: vi.fn() }));
vi.mock('../src/services/akoeNetWebhookService.js', () => ({ notifyAkoeNetStreamScheduled: vi.fn() }));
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

describe('obs.scene.changed scene filter', () => {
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
    StreamTimelineEvent.create.mockResolvedValue({ id: 1 });
  });

  it('runs only when the configured scene matches', async () => {
    AutomationRule.findAll.mockResolvedValue([
      {
        id: 11,
        enabled: true,
        triggerType: 'obs.scene.changed',
        triggerConfig: { sceneName: 'Escena 2' },
        actions: [{ type: 'timeline.log', params: { label: 'scene' } }],
      },
    ]);

    await runAutomationForTrigger({ id: 7 }, 'obs.scene.changed', { sceneName: 'Escena' });
    expect(AutomationRun.create).not.toHaveBeenCalled();

    await runAutomationForTrigger({ id: 7 }, 'obs.scene.changed', { sceneName: 'Escena 2' });
    expect(AutomationRun.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'received', ruleId: 11 })
    );
    expect(StreamTimelineEvent.create).toHaveBeenCalled();
  });
});
