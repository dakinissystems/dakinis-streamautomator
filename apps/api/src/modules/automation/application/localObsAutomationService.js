import { rememberWebhookMessage } from '../../integrations/application/webhookIdempotency.js';
import { runAutomationForTrigger } from './automationExecutor.js';

const SCENE_EVENT_TYPES = new Set(['CurrentProgramSceneChanged', 'obs.scene.changed']);

export function mapLocalObsEvent(event) {
  if (!SCENE_EVENT_TYPES.has(event?.type)) return null;
  const sceneName = String(event?.data?.sceneName || '').trim();
  return {
    triggerType: 'obs.scene.changed',
    ctx: {
      platform: 'obs',
      sceneName: sceneName || null,
      title: sceneName || 'Escena OBS',
      note: sceneName ? `Escena: ${sceneName}` : 'Cambio de escena OBS',
      payload: {
        sceneName: sceneName || null,
        eventId: event?.id || null,
        at: event?.at || null,
      },
    },
  };
}

export async function ingestLocalObsEvents(user, events) {
  const list = Array.isArray(events) ? events.slice(0, 20) : [];
  const results = [];

  for (const event of list) {
    const id = String(event?.id || '').trim();
    if (!id) {
      results.push({ skipped: true, reason: 'missing_id' });
      continue;
    }

    const mapped = mapLocalObsEvent(event);
    if (!mapped) {
      results.push({ id, skipped: true, reason: 'ignored_type' });
      continue;
    }

    const fresh = await rememberWebhookMessage({
      provider: 'local-obs',
      messageId: `${user.id}:${id}`,
      eventType: mapped.triggerType,
      userId: user.id,
    });
    if (!fresh) {
      results.push({ id, skipped: true, reason: 'duplicate' });
      continue;
    }

    const runs = await runAutomationForTrigger(user, mapped.triggerType, mapped.ctx);
    results.push({ id, triggerType: mapped.triggerType, runs });
  }

  return { accepted: results.length, results };
}
