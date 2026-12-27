import { useEffect } from 'react';
import { fetchLocalObsEvents } from './localBridge.js';
import { nextSceneForward, sceneEvents } from './localObsSceneEvents.js';
import { postLocalObsEvents } from '../creator/api/creatorApi.js';

const SEEN_KEY = 'streamautomator.obsForwardedEvents';

function readSeen() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(SEEN_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

function writeSeen(seen) {
  try {
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-80)));
  } catch {
    // ignore
  }
}

/**
 * Forwards new local OBS scene changes to StreamAutomator.
 * The cloud API cannot reach 127.0.0.1; this PC's browser can.
 * The first poll only records a baseline so old events do not fire rules.
 */
export function useLocalObsAutomationBridge(enabled) {
  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    let primed = false;

    const tick = async () => {
      try {
        const payload = await fetchLocalObsEvents();
        if (cancelled) return;
        const events = sceneEvents(payload);
        const seen = readSeen();
        const next = nextSceneForward({
          events,
          seenIds: seen,
          primed,
        });
        primed = next.primed;
        writeSeen(new Set(next.seenIds));
        if (next.forward.length === 0) return;
        await postLocalObsEvents(next.forward);
        next.forward.forEach((event) => seen.add(event.id));
        next.seenIds.forEach((id) => seen.add(id));
        writeSeen(seen);
      } catch {
        // Bridge down or API unavailable: try again on the next interval.
      }
    };

    tick();
    const id = window.setInterval(tick, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [enabled]);
}

export default function LocalObsAutomationBridge({ enabled }) {
  useLocalObsAutomationBridge(Boolean(enabled));
  return null;
}
