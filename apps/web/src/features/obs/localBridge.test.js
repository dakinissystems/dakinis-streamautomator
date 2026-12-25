import { describe, expect, it } from 'vitest';
import { summarizeLocalObs, fetchLocalObsStatus, switchLocalObsScene, postLocalObsAction, localObsStatusLine, nextStreamBadge } from './localBridge.js';

describe('local OBS bridge client', () => {
  it('marks the bridge down when the PC is not reachable', () => {
    expect(summarizeLocalObs({ reachable: false }).label).toBe('bridge_down');
  });

  it('does not call a connected OBS session Offline', () => {
    const summary = summarizeLocalObs({
      reachable: true,
      obs: { connected: true, streaming: false, currentScene: 'Escena' },
    });
    expect(localObsStatusLine(summary)).toBe('OBS conectado · Escena');
    expect(nextStreamBadge({ localObs: summary, platformLive: false, platformLabel: 'Offline' })).toEqual({
      text: 'OBS conectado',
      tone: 'obs',
    });
  });

  it('does not flash Offline before the local bridge answers', () => {
    const pending = summarizeLocalObs({ reachable: false });
    expect(nextStreamBadge({
      localObs: pending,
      localObsChecked: false,
      platformLabel: 'Offline',
    })).toEqual({ text: 'OBS…', tone: 'idle' });
  });

  it('keeps platform live ahead of an idle OBS badge', () => {
    const summary = summarizeLocalObs({
      reachable: true,
      obs: { connected: true, streaming: false, currentScene: 'Escena' },
    });
    expect(nextStreamBadge({ localObs: summary, platformLive: true }).text).toBe('EN DIRECTO');
  });

  it('separates OBS connected from platform live', () => {
    const summary = summarizeLocalObs({
      reachable: true,
      obs: { connected: true, streaming: false, currentScene: 'Game' },
    });
    expect(summary.connected).toBe(true);
    expect(summary.streaming).toBe(false);
    expect(summary.currentScene).toBe('Game');
    expect(summary.label).toBe('obs_connected');
  });

  it('keeps the scene list from the bridge payload', () => {
    const summary = summarizeLocalObs({
      reachable: true,
      obs: { connected: true, currentScene: 'Game', scenes: ['Game', 'BRB'] },
    });
    expect(summary.scenes).toEqual(['Game', 'BRB']);
  });

  it('returns unreachable when fetch fails', async () => {
    const result = await fetchLocalObsStatus({
      fetchImpl: async () => {
        throw new Error('Failed to fetch');
      },
    });
    expect(result.reachable).toBe(false);
    expect(result.obs.connected).toBe(false);
  });

  it('posts a scene switch to the local bridge', async () => {
    const calls = [];
    const result = await switchLocalObsScene('BRB', {
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        return {
          ok: true,
          json: async () => ({ ok: true, sceneName: 'BRB' }),
        };
      },
    });
    expect(result.sceneName).toBe('BRB');
    expect(calls[0].url).toContain('/v1/scenes/switch');
    expect(calls[0].options.method).toBe('POST');
  });

  it('sends confirm true for stream start', async () => {
    const calls = [];
    await postLocalObsAction('/v1/stream/start', {
      confirm: true,
      fetchImpl: async (url, options) => {
        calls.push({ url, body: JSON.parse(options.body) });
        return { ok: true, json: async () => ({ ok: true, action: 'StartStream' }) };
      },
    });
    expect(calls[0].url).toContain('/v1/stream/start');
    expect(calls[0].body.confirm).toBe(true);
  });
});
