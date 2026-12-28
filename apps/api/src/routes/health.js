/**
 * Health Check Endpoint
 * - GET /api/health/live  → 200 OK only (for load balancers / Railway).
 * - GET /api/health/ready → DB + Redis check; 200 if both OK, else 503.
 * - GET /api/health       → Full status: status, redis, db, dbResponseTimeMs, memoryUsageMb, queue, uptime.
 * Copyright © 2024-2026 Dakinis Systems. All rights reserved.
 */

import express from 'express';
import { sequelize } from '../modules/users/infrastructure/models.js';
import { getQueueStats } from '../services/publicationQueueService.js';
import { getReminderQueueStats } from '../services/reminderQueueService.js';
import { Content, ContentPlatform } from '../modules/content/infrastructure/models.js';
import { CONTENT_STATUS } from '../constants/contentStatus.js';
import { CONTENT_PLATFORM_STATUS } from '../modules/content/infrastructure/ContentPlatform.model.js';
import logger from '../utils/logger.js';
import { dakinisIsSentryEnabled } from '../utils/sentry.js';
import { getRedis, isRedisAvailable } from '../utils/redisConnection.js';
import { COPYRIGHT_BRAND_NAME, dakinisCopyrightNotice } from '../constants/copyright.js';
import {
  getHealthCheckTimeoutMs,
  isHealthTimeout,
  settleWithin,
  shareInflight,
  withTimeout,
} from '../utils/healthProbe.js';

const router = express.Router();

/** Cache queue stats to reduce Redis calls (Upstash free tier limit). TTL 30s. */
const QUEUE_STATS_CACHE_MS = 30000;
let queueStatsCache = { value: null, at: 0 };

function publicHealthError(kind, error) {
  if (isHealthTimeout(error) || error === 'timeout') {
    if (kind === 'database') return 'Database stats timed out';
    if (kind === 'queue') return 'Queue stats timed out';
    return 'Health check timed out';
  }
  if (kind === 'database') return 'Database unavailable';
  if (kind === 'queue') return 'Queue unavailable';
  return 'Health check failed';
}

function logHealthError(scope, error) {
  logger.error('Health check dependency error', {
    scope,
    error: error?.original?.message || error?.message || String(error),
  });
}

async function probeRedis() {
  if (!isRedisAvailable()) return 'not_configured';
  return settleWithin(
    'health.redis',
    async () => {
      const redis = await getRedis();
      if (!redis) return 'disconnected';
      await redis.ping();
      return 'connected';
    },
    getHealthCheckTimeoutMs(),
    (error) => {
      logHealthError('redis', error);
      return 'disconnected';
    }
  );
}

async function probeDatabase() {
  return settleWithin(
    'health.db',
    async () => {
      const dbStart = Date.now();
      await sequelize.query('SELECT 1');
      return {
        status: 'connected',
        dbResponseTimeMs: Date.now() - dbStart,
      };
    },
    getHealthCheckTimeoutMs(),
    (error) => {
      logHealthError('database', error);
      return { status: 'error', dbResponseTimeMs: null };
    }
  );
}

function redisIsReady(redisStatus) {
  return redisStatus === 'connected' || redisStatus === 'not_configured';
}

function sanitizeQueueStats(stats) {
  if (!stats || typeof stats !== 'object') return stats;
  if (!stats.error) return stats;
  logHealthError('queue', stats.error);
  return { ...stats, error: publicHealthError('queue', stats.error) };
}

async function getQueueStatsCached() {
  const now = Date.now();
  if (queueStatsCache.value !== null && now - queueStatsCache.at < QUEUE_STATS_CACHE_MS) {
    return queueStatsCache.value;
  }
  const value = await getQueueStats();
  queueStatsCache = { value, at: now };
  return value;
}

/**
 * GET /api/health/live
 * Liveness: process is up. Returns 200 only (for Railway, K8s liveness).
 */
router.get('/live', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

/**
 * GET /api/health/ready
 * Readiness: DB + Redis reachable. 200 if ready, 503 if not.
 */
router.get('/ready', async (req, res) => {
  const [redisStatus, db] = await Promise.all([probeRedis(), probeDatabase()]);
  const ready = db.status === 'connected' && redisIsReady(redisStatus);
  const body = {
    status: ready ? 'ok' : 'error',
    redis: redisStatus,
    db: db.status,
    dbResponseTimeMs: db.dbResponseTimeMs,
    uptimeSeconds: Math.round(process.uptime()),
    memoryUsageMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
  };
  res.status(ready ? 200 : 503).json(body);
});

/**
 * GET /api/health
 * Full health: status, redis, db, dbResponseTimeMs, memoryUsageMb, queue, uptime.
 */
router.get('/', async (req, res) => {
  try {
    const startTime = Date.now();
    const timeoutMs = getHealthCheckTimeoutMs();
    const health = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      environment: process.env.NODE_ENV || 'development',
      memoryUsageMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      sentry: dakinisIsSentryEnabled(),
      copyright: dakinisCopyrightNotice(),
      copyrightBrand: COPYRIGHT_BRAND_NAME,
    };

    const redisStatus = await probeRedis();
    health.redis = redisStatus;
    if (!redisIsReady(redisStatus)) health.status = 'degraded';

    const db = await probeDatabase();
    health.dbResponseTimeMs = db.dbResponseTimeMs;
    health.db = db.status;
    if (db.status !== 'connected') {
      health.database = { error: 'Database unavailable' };
      health.status = 'degraded';
    } else {
      try {
        health.database = await withTimeout(
          shareInflight('health.db.counts', async () => {
            const [totalContent, scheduledContent, queuedContent, publishedContent, failedContent] = await Promise.all([
              Content.count({ where: { deletedAt: null } }),
              Content.count({ where: { status: CONTENT_STATUS.SCHEDULED, deletedAt: null } }),
              Content.count({ where: { status: CONTENT_STATUS.QUEUED, deletedAt: null } }),
              Content.count({ where: { status: CONTENT_STATUS.PUBLISHED, deletedAt: null } }),
              Content.count({ where: { status: CONTENT_STATUS.FAILED, deletedAt: null } }),
            ]);
            const [pendingPlatforms, publishingPlatforms, publishedPlatforms, failedPlatforms, retryingPlatforms] = await Promise.all([
              ContentPlatform.count({ where: { status: CONTENT_PLATFORM_STATUS.PENDING } }),
              ContentPlatform.count({ where: { status: CONTENT_PLATFORM_STATUS.PUBLISHING } }),
              ContentPlatform.count({ where: { status: CONTENT_PLATFORM_STATUS.PUBLISHED } }),
              ContentPlatform.count({ where: { status: CONTENT_PLATFORM_STATUS.FAILED } }),
              ContentPlatform.count({ where: { status: CONTENT_PLATFORM_STATUS.RETRYING } }),
            ]);
            return {
              content: { total: totalContent, scheduled: scheduledContent, queued: queuedContent, published: publishedContent, failed: failedContent },
              platforms: { pending: pendingPlatforms, publishing: publishingPlatforms, published: publishedPlatforms, failed: failedPlatforms, retrying: retryingPlatforms },
            };
          }),
          timeoutMs,
          'health.db.counts'
        );
      } catch (error) {
        logHealthError('database.stats', error);
        health.database = { error: publicHealthError('database', error) };
        health.status = 'degraded';
      }
    }

    let queueStatus = 'unavailable';
    const queueResult = await settleWithin(
      'health.queue',
      async () => {
        const [queueStats, reminderQueueStats] = await Promise.all([
          getQueueStatsCached(),
          getReminderQueueStats(),
        ]);
        return { queueStats, reminderQueueStats };
      },
      timeoutMs,
      (error) => {
        logHealthError('queue', error);
        return { error: publicHealthError('queue', error) };
      }
    );

    if (queueResult?.error) {
      health.queue = { error: queueResult.error };
      health.reminderQueue = health.reminderQueue || { error: queueResult.error };
    } else {
      health.queue = sanitizeQueueStats(queueResult.queueStats);
      health.reminderQueue = sanitizeQueueStats(queueResult.reminderQueueStats);
      if (queueResult.queueStats?.enabled) {
        queueStatus = queueResult.queueStats.error ? 'degraded' : 'healthy';
      }
    }
    health.queueStatus = queueStatus;

    health.responseTime_ms = Date.now() - startTime;
    if (health.queue?.error && health.queue?.enabled) health.status = 'degraded';
    if (health.queue?.error && redisStatus === 'connected') {
      health.status = 'degraded';
    }

    const statusCode = health.status === 'ok' ? 200 : 503;
    res.status(statusCode).json(health);
  } catch (error) {
    logHealthError('health', error);
    res.status(503).json({
      status: 'unhealthy',
      redis: 'disconnected',
      db: 'unavailable',
      queue: 'unavailable',
      uptimeSeconds: Math.round(process.uptime()),
      error: 'Health check failed',
      timestamp: new Date().toISOString(),
    });
  }
});

/**
 * GET /api/health/queue
 * Returns detailed queue statistics
 */
router.get('/queue', async (req, res) => {
  const stats = await settleWithin(
    'health.queue.stats',
    () => getQueueStatsCached(),
    getHealthCheckTimeoutMs(),
    (error) => {
      logHealthError('queue', error);
      return null;
    }
  );
  if (!stats) {
    res.status(503).json({ error: 'Queue stats timed out' });
    return;
  }
  const sanitized = sanitizeQueueStats(stats);
  res.status(sanitized?.error ? 503 : 200).json(sanitized);
});

export default router;
