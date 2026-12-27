import { beforeEach, describe, expect, it, vi } from 'vitest';

const rememberWebhookMessage = vi.fn();
const runAutomationForTrigger = vi.fn();

vi.mock('../src/modules/integrations/application/webhookIdempotency.js', () => ({
  rememberWebhookMessage,
}));
vi.mock('../src/modules/automation/application/automationExecutor.js', () => ({
  runAutomationForTrigger,
}));

const { mapLocalObsEvent, ingestLocalObsEvents } = await import(
  '../src/modules/automation/application/localObsAutomationService.js'
);

describe('local OBS automation ingest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rememberWebhookMessage.mockResolvedValue(true);
    runAutomationForTrigger.mockResolvedValue([{ ruleId: 9 }]);
  });

  it('maps a program scene change to obs.scene.changed', () => {
    expect(
      mapLocalObsEvent({
        id: 'evt_1',
        type: 'CurrentProgramSceneChanged',
        data: { sceneName: 'Escena 2' },
      })
    ).toEqual(
      expect.objectContaining({
        triggerType: 'obs.scene.changed',
        ctx: expect.objectContaining({ sceneName: 'Escena 2', platform: 'obs' }),
      })
    );
    expect(
      mapLocalObsEvent({
        id: 'evt_new',
        type: 'obs.scene.changed',
        data: { sceneName: 'Escena 2', obsEventType: 'CurrentProgramSceneChanged' },
      })
    ).toEqual(
      expect.objectContaining({
        triggerType: 'obs.scene.changed',
        ctx: expect.objectContaining({ sceneName: 'Escena 2', platform: 'obs' }),
      })
    );
    expect(mapLocalObsEvent({ id: 'evt_2', type: 'StreamStateChanged' })).toBeNull();
  });

  it('fires obs.scene.changed once per local event id', async () => {
    const user = { id: 7 };
    const event = {
      id: 'evt_scene_1',
      type: 'CurrentProgramSceneChanged',
      at: '2026-12-25T20:00:00.000Z',
      data: { sceneName: 'Escena' },
    };

    const first = await ingestLocalObsEvents(user, [event]);
    expect(first.results[0]).toEqual(
      expect.objectContaining({ id: 'evt_scene_1', triggerType: 'obs.scene.changed' })
    );
    expect(runAutomationForTrigger).toHaveBeenCalledWith(
      user,
      'obs.scene.changed',
      expect.objectContaining({ sceneName: 'Escena' })
    );

    rememberWebhookMessage.mockResolvedValue(false);
    const second = await ingestLocalObsEvents(user, [event]);
    expect(second.results[0]).toEqual({ id: 'evt_scene_1', skipped: true, reason: 'duplicate' });
    expect(runAutomationForTrigger).toHaveBeenCalledTimes(1);
  });

  it('fires a normalized obs.scene.changed event once per local event id', async () => {
    const user = { id: 7 };
    const event = {
      id: 'evt_scene_normalized',
      type: 'obs.scene.changed',
      at: '2026-12-27T00:51:01.706Z',
      data: { sceneName: 'Escena 2', obsEventType: 'CurrentProgramSceneChanged' },
    };

    const first = await ingestLocalObsEvents(user, [event]);
    expect(first.results[0]).toEqual(
      expect.objectContaining({ id: 'evt_scene_normalized', triggerType: 'obs.scene.changed' })
    );
    expect(runAutomationForTrigger).toHaveBeenCalledWith(
      user,
      'obs.scene.changed',
      expect.objectContaining({ sceneName: 'Escena 2' })
    );

    rememberWebhookMessage.mockResolvedValue(false);
    const second = await ingestLocalObsEvents(user, [
      { ...event, type: 'CurrentProgramSceneChanged' },
    ]);
    expect(second.results[0]).toEqual({
      id: 'evt_scene_normalized',
      skipped: true,
      reason: 'duplicate',
    });
    expect(runAutomationForTrigger).toHaveBeenCalledTimes(1);
  });
});
