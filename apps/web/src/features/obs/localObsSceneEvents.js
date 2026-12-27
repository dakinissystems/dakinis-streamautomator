/**
 * Scene-change events the local bridge may deliver.
 * Old bridges still send CurrentProgramSceneChanged.
 * The current bridge stores the same change as obs.scene.changed.
 */

export const LOCAL_OBS_SCENE_EVENT_TYPES = Object.freeze([
  'CurrentProgramSceneChanged',
  'obs.scene.changed',
]);

const SCENE_EVENT_TYPES = new Set(LOCAL_OBS_SCENE_EVENT_TYPES);

export function isLocalObsSceneEvent(event) {
  return Boolean(event?.id && SCENE_EVENT_TYPES.has(event?.type));
}

export function sceneEvents(payload) {
  const events = Array.isArray(payload?.events) ? payload.events : [];
  return events.filter(isLocalObsSceneEvent);
}

/**
 * First poll only records a baseline so a reload or reconnect
 * does not treat stored history as a new scene change.
 */
export function nextSceneForward({ events, seenIds, primed, limit = 10 } = {}) {
  const list = Array.isArray(events) ? events.filter(isLocalObsSceneEvent) : [];
  const seen = new Set(Array.isArray(seenIds) ? seenIds : seenIds instanceof Set ? [...seenIds] : []);

  if (!primed) {
    list.forEach((event) => seen.add(event.id));
    return { primed: true, seenIds: [...seen], forward: [] };
  }

  const forward = list.filter((event) => !seen.has(event.id)).slice(-limit);
  return { primed: true, seenIds: [...seen], forward };
}
