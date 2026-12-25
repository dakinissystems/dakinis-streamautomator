import PlatformWebhookEvent from '../infrastructure/PlatformWebhookEvent.model.js';
import logger from '../../../utils/logger.js';

const ramSeen = new Map();
const RAM_TTL_MS = 24 * 60 * 60 * 1000;

function ramRemember(key) {
  const now = Date.now();
  for (const [id, at] of ramSeen) {
    if (now - at > RAM_TTL_MS) ramSeen.delete(id);
  }
  if (ramSeen.has(key)) return false;
  ramSeen.set(key, now);
  return true;
}

/**
 * Returns true the first time this provider+messageId is seen.
 * Survives process restarts when PlatformWebhookEvents exists.
 * Falls back to RAM if the table is missing.
 */
export async function rememberWebhookMessage({
  provider,
  messageId,
  eventType = null,
  userId = null,
} = {}) {
  const id = String(messageId || '').trim();
  const source = String(provider || '').trim();
  if (!id || !source) return true;

  const key = `${source}:${id}`;
  if (!ramRemember(key)) return false;

  try {
    const existing = await PlatformWebhookEvent.findOne({
      where: { provider: source, messageId: id },
    });
    if (existing) return false;
    await PlatformWebhookEvent.create({
      provider: source,
      messageId: id,
      eventType: eventType ? String(eventType).slice(0, 80) : null,
      userId: userId == null ? null : Number(userId),
    });
    return true;
  } catch (err) {
    if (err?.name === 'SequelizeUniqueConstraintError') return false;
    logger.warn('Webhook idempotency persist failed; using memory fallback', {
      provider: source,
      error: err.message,
    });
    return true;
  }
}
