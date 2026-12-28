import { afterEach, describe, expect, it } from 'vitest';
import {
  resetHealthProbes,
  settleWithin,
  withTimeout,
} from '../src/utils/healthProbe.js';

describe('healthProbe', () => {
  afterEach(() => {
    resetHealthProbes();
  });

  it('rejects a hung promise when the timeout elapses', async () => {
    await expect(withTimeout(new Promise(() => {}), 30, 'hang')).rejects.toMatchObject({
      code: 'HEALTH_TIMEOUT',
    });
  });

  it('returns the fallback when a shared probe times out', async () => {
    const value = await settleWithin('probe', () => new Promise(() => {}), 30, 'disconnected');
    expect(value).toBe('disconnected');
  });

  it('reuses the in-flight probe instead of starting another', async () => {
    let starts = 0;
    let release;
    const factory = () => {
      starts += 1;
      return new Promise((resolve) => {
        release = resolve;
      });
    };

    const first = settleWithin('shared', factory, 200, 'timeout');
    const second = settleWithin('shared', factory, 200, 'timeout');
    await Promise.resolve();
    expect(starts).toBe(1);
    release('connected');
    await expect(Promise.all([first, second])).resolves.toEqual(['connected', 'connected']);
  });
});
