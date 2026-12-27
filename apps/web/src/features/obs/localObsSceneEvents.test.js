import { describe, expect, it } from 'vitest';
import {
  isLocalObsSceneEvent,
  nextSceneForward,
  sceneEvents,
} from './localObsSceneEvents.js';

describe('local OBS scene events', () => {
  it('accepts the old OBS name and the normalized Dakinis name', () => {
    expect(isLocalObsSceneEvent({ id: 'evt_1', type: 'CurrentProgramSceneChanged' })).toBe(true);
    expect(isLocalObsSceneEvent({ id: 'evt_2', type: 'obs.scene.changed' })).toBe(true);
    expect(isLocalObsSceneEvent({ id: 'evt_3', type: 'SceneTransitionEnded' })).toBe(false);
    expect(isLocalObsSceneEvent({ type: 'obs.scene.changed' })).toBe(false);
  });

  it('keeps both formats from the bridge payload', () => {
    expect(
      sceneEvents({
        events: [
          { id: 'evt_a', type: 'obs.scene.changed' },
          { id: 'evt_b', type: 'SceneTransitionEnded' },
          { id: 'evt_c', type: 'CurrentProgramSceneChanged' },
        ],
      }).map((event) => event.id)
    ).toEqual(['evt_a', 'evt_c']);
  });

  it('does not forward history on the first poll after load or reconnect', () => {
    const first = nextSceneForward({
      primed: false,
      seenIds: [],
      events: [
        { id: 'evt_old', type: 'obs.scene.changed' },
        { id: 'evt_older', type: 'CurrentProgramSceneChanged' },
      ],
    });
    expect(first.primed).toBe(true);
    expect(first.forward).toEqual([]);
    expect(first.seenIds).toEqual(['evt_old', 'evt_older']);
  });

  it('forwards each new scene change once', () => {
    const next = nextSceneForward({
      primed: true,
      seenIds: ['evt_old'],
      events: [
        { id: 'evt_new', type: 'obs.scene.changed' },
        { id: 'evt_old', type: 'obs.scene.changed' },
      ],
    });
    expect(next.forward.map((event) => event.id)).toEqual(['evt_new']);
  });
});
