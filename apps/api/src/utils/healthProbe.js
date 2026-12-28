/**
 * Timeouts and in-flight sharing for health checks.
 * Does not change Redis retry policy used by BullMQ workers.
 */

const DEFAULT_HEALTH_CHECK_TIMEOUT_MS = 2500;
const inflight = new Map();

export function getHealthCheckTimeoutMs() {
  const parsed = Number.parseInt(process.env.HEALTH_CHECK_TIMEOUT_MS, 10);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return DEFAULT_HEALTH_CHECK_TIMEOUT_MS;
}

export function isHealthTimeout(error) {
  return error?.code === 'HEALTH_TIMEOUT';
}

export function withTimeout(promise, ms, label = 'operation') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`${label} timed out after ${ms}ms`);
      error.code = 'HEALTH_TIMEOUT';
      reject(error);
    }, ms);
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => {
    clearTimeout(timer);
  });
}

export function shareInflight(key, factory) {
  const existing = inflight.get(key);
  if (existing) return existing;
  const pending = Promise.resolve()
    .then(factory)
    .finally(() => {
      if (inflight.get(key) === pending) inflight.delete(key);
    });
  inflight.set(key, pending);
  return pending;
}

export async function settleWithin(key, factory, timeoutMs, fallback) {
  try {
    return await withTimeout(shareInflight(key, factory), timeoutMs, key);
  } catch (error) {
    return typeof fallback === 'function' ? fallback(error) : fallback;
  }
}

export function resetHealthProbes() {
  inflight.clear();
}
