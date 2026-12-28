import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import http from 'node:http';

const sequelize = { query: vi.fn() };
const Content = { count: vi.fn() };
const ContentPlatform = { count: vi.fn() };
const getQueueStats = vi.fn();
const getReminderQueueStats = vi.fn();
const getRedis = vi.fn();
const isRedisAvailable = vi.fn();

vi.mock('../src/modules/users/infrastructure/models.js', () => ({ sequelize }));
vi.mock('../src/modules/content/infrastructure/models.js', () => ({
  Content,
  ContentPlatform,
}));
vi.mock('../src/services/publicationQueueService.js', () => ({ getQueueStats }));
vi.mock('../src/services/reminderQueueService.js', () => ({ getReminderQueueStats }));
vi.mock('../src/utils/redisConnection.js', () => ({ getRedis, isRedisAvailable }));
vi.mock('../src/utils/logger.js', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('../src/utils/sentry.js', () => ({
  dakinisIsSentryEnabled: () => false,
}));

const { default: healthRoutes } = await import('../src/routes/health.js');
const { resetHealthProbes } = await import('../src/utils/healthProbe.js');

function hang() {
  return new Promise(() => {});
}

async function withServer(run) {
  const app = express();
  app.use('/api/health', healthRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
}

async function getJson(base, path) {
  const started = Date.now();
  const response = await fetch(`${base}${path}`);
  const body = await response.json();
  return { status: response.status, body, ms: Date.now() - started };
}

describe('health checks', () => {
  beforeEach(() => {
    process.env.HEALTH_CHECK_TIMEOUT_MS = '80';
    resetHealthProbes();
    sequelize.query.mockReset();
    Content.count.mockReset();
    ContentPlatform.count.mockReset();
    getQueueStats.mockReset();
    getReminderQueueStats.mockReset();
    getRedis.mockReset();
    isRedisAvailable.mockReset();

    sequelize.query.mockResolvedValue([[{ '?column?': 1 }]]);
    Content.count.mockResolvedValue(0);
    ContentPlatform.count.mockResolvedValue(0);
    getQueueStats.mockResolvedValue({ enabled: false });
    getReminderQueueStats.mockResolvedValue({ enabled: false });
    isRedisAvailable.mockReturnValue(false);
    getRedis.mockResolvedValue(null);
  });

  afterEach(() => {
    resetHealthProbes();
    delete process.env.HEALTH_CHECK_TIMEOUT_MS;
  });

  it('keeps liveness independent of Redis and the database', async () => {
    sequelize.query.mockImplementation(hang);
    isRedisAvailable.mockReturnValue(true);
    getRedis.mockImplementation(hang);

    await withServer(async (base) => {
      const live = await getJson(base, '/api/health/live');
      expect(live.status).toBe(200);
      expect(live.body).toEqual({ status: 'ok' });
      expect(live.ms).toBeLessThan(80);
    });
  });

  it('treats Redis as not_configured when it is absent and the database is up', async () => {
    await withServer(async (base) => {
      const ready = await getJson(base, '/api/health/ready');
      expect(ready.status).toBe(200);
      expect(ready.body.status).toBe('ok');
      expect(ready.body.redis).toBe('not_configured');
      expect(ready.body.db).toBe('connected');
    });
  });

  it('returns 503 when Redis is configured but ping hangs', async () => {
    isRedisAvailable.mockReturnValue(true);
    getRedis.mockResolvedValue({ ping: hang });

    await withServer(async (base) => {
      const ready = await getJson(base, '/api/health/ready');
      expect(ready.status).toBe(503);
      expect(ready.body.status).toBe('error');
      expect(ready.body.redis).toBe('disconnected');
      expect(ready.body.db).toBe('connected');
      expect(ready.ms).toBeLessThan(500);
    });
  });

  it('returns 503 when the database check hangs', async () => {
    sequelize.query.mockImplementation(hang);

    await withServer(async (base) => {
      const ready = await getJson(base, '/api/health/ready');
      expect(ready.status).toBe(503);
      expect(ready.body.db).toBe('error');
      expect(ready.body.redis).toBe('not_configured');
      expect(ready.ms).toBeLessThan(500);
    });
  });

  it('recovers readiness after Redis ping starts succeeding', async () => {
    isRedisAvailable.mockReturnValue(true);
    const ping = vi.fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce('PONG');
    getRedis.mockResolvedValue({ ping });

    await withServer(async (base) => {
      const down = await getJson(base, '/api/health/ready');
      expect(down.status).toBe(503);
      expect(down.body.redis).toBe('disconnected');

      resetHealthProbes();
      const up = await getJson(base, '/api/health/ready');
      expect(up.status).toBe(200);
      expect(up.body.redis).toBe('connected');
      expect(up.body.db).toBe('connected');
    });
  });

  it('shares one in-flight Redis probe across concurrent readiness checks', async () => {
    isRedisAvailable.mockReturnValue(true);
    let release;
    const ping = vi.fn(() => new Promise((resolve) => {
      release = resolve;
    }));
    getRedis.mockResolvedValue({ ping });

    await withServer(async (base) => {
      const first = getJson(base, '/api/health/ready');
      const second = getJson(base, '/api/health/ready');
      await vi.waitFor(() => {
        expect(ping).toHaveBeenCalledTimes(1);
      });
      release('PONG');
      const [a, b] = await Promise.all([first, second]);
      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      expect(ping).toHaveBeenCalledTimes(1);
      expect(getRedis).toHaveBeenCalledTimes(1);
    });
  });

  it('hides internal database errors from the public health payload', async () => {
    Content.count.mockRejectedValue(new Error('SQLITE_ERROR: no such table: ContentPlatforms'));

    await withServer(async (base) => {
      const health = await getJson(base, '/api/health');
      expect(health.status).toBe(503);
      expect(health.body.db).toBe('connected');
      expect(health.body.database.error).toBe('Database unavailable');
      expect(JSON.stringify(health.body)).not.toContain('SQLITE_ERROR');
      expect(JSON.stringify(health.body)).not.toContain('ContentPlatforms');
      expect(health.ms).toBeLessThan(500);
    });
  });

  it('does not hang the full health payload when queue stats stall', async () => {
    isRedisAvailable.mockReturnValue(true);
    getRedis.mockResolvedValue({ ping: async () => 'PONG' });
    getQueueStats.mockImplementation(hang);
    getReminderQueueStats.mockImplementation(hang);

    await withServer(async (base) => {
      const health = await getJson(base, '/api/health');
      expect(health.status).toBe(503);
      expect(health.body.redis).toBe('connected');
      expect(health.body.db).toBe('connected');
      expect(health.body.queue.error).toBe('Queue stats timed out');
      expect(health.ms).toBeLessThan(500);
    });
  });
});
