/**
 * Lee el Local Bridge de Stream Studio en este PC.
 * La API cloud de StreamAutomator no puede alcanzar 127.0.0.1.
 */

export const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:17890';
export const BRIDGE_TOKEN_KEY = 'streamautomator.obsBridgeToken';

export function readBridgeToken() {
  try {
    return sessionStorage.getItem(BRIDGE_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function writeBridgeToken(token) {
  try {
    const value = String(token || '').trim();
    if (value) sessionStorage.setItem(BRIDGE_TOKEN_KEY, value);
    else sessionStorage.removeItem(BRIDGE_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function localObsStatusLine(summary) {
  if (!summary?.reachable) return 'OBS en este PC: bridge no detectado';
  if (!summary.connected) return 'OBS en este PC: desconectado';
  return `OBS conectado${summary.currentScene ? ` · ${summary.currentScene}` : ''}${summary.streaming ? ' · emitiendo' : ''}`;
}

export function nextStreamBadge({
  localObs,
  localObsChecked = true,
  platformLive = false,
  directorActive = false,
  platformLabel = 'Offline',
} = {}) {
  if (localObs?.streaming || platformLive) {
    return { text: 'EN DIRECTO', tone: 'live' };
  }
  if (localObs?.connected) {
    return { text: 'OBS conectado', tone: 'obs' };
  }
  if (!localObsChecked) {
    return { text: 'OBS…', tone: 'idle' };
  }
  if (directorActive) {
    return { text: 'Director', tone: 'idle' };
  }
  return { text: platformLabel || 'Offline', tone: 'idle' };
}

export function summarizeLocalObs(payload) {
  if (!payload || payload.reachable === false) {
    return {
      reachable: false,
      connected: false,
      streaming: false,
      recording: false,
      currentScene: null,
      label: 'bridge_down',
    };
  }
  const obs = payload.obs || {};
  return {
    reachable: true,
    connected: Boolean(obs.connected),
    streaming: Boolean(obs.streaming),
    recording: Boolean(obs.recording),
    currentScene: obs.currentScene || null,
    scenes: Array.isArray(obs.scenes) ? obs.scenes : [],
    error: obs.error || payload.error || null,
    label: obs.connected ? (obs.streaming ? 'obs_live' : 'obs_connected') : 'obs_disconnected',
  };
}

export async function fetchLocalObsStatus({
  baseUrl = DEFAULT_BRIDGE_URL,
  token = readBridgeToken(),
  timeoutMs = 2500,
  fetchImpl = fetch,
} = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {};
    if (token) headers['X-Stream-Studio-Token'] = token;
    const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/v1/status`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        reachable: true,
        error: data.error || `HTTP ${res.status}`,
        obs: { connected: false },
      };
    }
    return { reachable: true, ...data };
  } catch (err) {
    return {
      reachable: false,
      error: err.name === 'AbortError' ? 'timeout' : (err.message || 'bridge_unreachable'),
      obs: { connected: false },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function switchLocalObsScene(sceneName, {
  baseUrl = DEFAULT_BRIDGE_URL,
  token = readBridgeToken(),
  timeoutMs = 4000,
  fetchImpl = fetch,
} = {}) {
  const name = String(sceneName || '').trim();
  if (!name) throw new Error('sceneName required');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['X-Stream-Studio-Token'] = token;
    const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/v1/scenes/switch`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ sceneName: name }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function postLocalObsAction(actionPath, {
  confirm = false,
  baseUrl = DEFAULT_BRIDGE_URL,
  token = readBridgeToken(),
  timeoutMs = 5000,
  fetchImpl = fetch,
} = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['X-Stream-Studio-Token'] = token;
    const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}${actionPath}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ confirm: confirm === true }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export function fetchLocalObsEvents(opts = {}) {
  return fetchLocalObsJson('/v1/events', opts);
}

async function fetchLocalObsJson(pathname, {
  baseUrl = DEFAULT_BRIDGE_URL,
  token = readBridgeToken(),
  timeoutMs = 2500,
  fetchImpl = fetch,
} = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {};
    if (token) headers['X-Stream-Studio-Token'] = token;
    const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}${pathname}`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}
