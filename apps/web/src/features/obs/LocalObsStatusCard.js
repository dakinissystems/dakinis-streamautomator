import React, { useEffect, useState } from 'react';
import { Monitor } from 'lucide-react';
import {
  DEFAULT_BRIDGE_URL,
  writeBridgeToken,
  readBridgeToken,
  switchLocalObsScene,
  postLocalObsAction,
  fetchLocalObsEvents,
} from './localBridge.js';
import { useLocalObsStatus } from './useLocalObsStatus.js';

function statusCopy(summary, t) {
  if (!summary.reachable) {
    return t('bots.obsBridgeDown') || 'No encuentro el bridge en este PC. Arranca Stream Studio (npm start) y deja OBS abierto.';
  }
  if (!summary.connected) {
    return t('bots.obsDisconnected') || 'Bridge listo. Abre OBS y activa Herramientas → WebSocket Server.';
  }
  if (summary.streaming) {
    return (t('bots.obsLiveScene') || 'OBS está emitiendo. Escena: {scene}').replace('{scene}', summary.currentScene || '—');
  }
  return (t('bots.obsConnectedScene') || 'OBS conectado. Escena: {scene}').replace('{scene}', summary.currentScene || '—');
}

export default function LocalObsStatusCard({ t, streamMode }) {
  const { summary, refresh } = useLocalObsStatus();
  const [token, setToken] = useState(() => readBridgeToken());
  const [pendingScene, setPendingScene] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [events, setEvents] = useState([]);
  const scenes = summary.scenes || [];
  const selected = pendingScene && scenes.includes(pendingScene)
    ? pendingScene
    : (summary.currentScene || '');

  useEffect(() => {
    if (pendingScene && pendingScene === summary.currentScene) setPendingScene('');
  }, [pendingScene, summary.currentScene]);

  useEffect(() => {
    let cancelled = false;
    async function loadEvents() {
      if (!summary.reachable) {
        if (!cancelled) setEvents([]);
        return;
      }
      try {
        const payload = await fetchLocalObsEvents();
        if (!cancelled) setEvents((payload.events || []).slice(0, 5));
      } catch {
        if (!cancelled) setEvents([]);
      }
    }
    loadEvents();
    return () => {
      cancelled = true;
    };
  }, [summary.reachable, summary.currentScene, summary.streaming, summary.recording]);

  const run = async (fn) => {
    setBusy(true);
    setActionError('');
    try {
      await fn();
      await refresh();
    } catch (err) {
      setActionError(err.message || 'No se pudo completar la acción');
    } finally {
      setBusy(false);
    }
  };

  const onSwitch = () => {
    if (!selected) return;
    return run(async () => {
      await switchLocalObsScene(selected);
      setPendingScene('');
    });
  };

  const onStream = () => {
    const stopping = Boolean(summary.streaming);
    const ok = window.confirm(
      stopping
        ? (t('bots.obsConfirmStopStream') || '¿Detener el directo en OBS?')
        : (t('bots.obsConfirmStartStream') || '¿Iniciar el directo en OBS?'),
    );
    if (!ok) return;
    return run(() => postLocalObsAction(stopping ? '/v1/stream/stop' : '/v1/stream/start', { confirm: true }));
  };

  const onRecord = () => {
    const stopping = Boolean(summary.recording);
    const ok = window.confirm(
      stopping
        ? (t('bots.obsConfirmStopRecord') || '¿Detener la grabación en OBS?')
        : (t('bots.obsConfirmStartRecord') || '¿Iniciar la grabación en OBS?'),
    );
    if (!ok) return;
    return run(() => postLocalObsAction(stopping ? '/v1/record/stop' : '/v1/record/start', { confirm: true }));
  };

  return (
    <div id="bots-obs-local" className="rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 p-5 sm:p-6">
      <div className="flex items-center gap-2 text-gray-900 dark:text-gray-100 font-medium mb-1">
        <Monitor className="w-5 h-5 text-indigo-500" />
        {t('bots.obsLocalTitle') || 'OBS en este PC'}
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
        {t('bots.obsLocalIntro') || 'StreamAutomator lee OBS desde el bridge local. El vídeo no sale de tu ordenador. Stream Studio todavía no sustituye a OBS.'}
      </p>
      <p className="text-sm text-gray-800 dark:text-gray-200 mb-3">{statusCopy(summary, t)}</p>
      {summary.connected && scenes.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <select
            value={selected}
            onChange={(e) => setPendingScene(e.target.value)}
            className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
          >
            {scenes.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={onSwitch}
            disabled={busy || !selected}
            className="text-xs px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {t('bots.obsSwitchScene') || 'Cambiar escena'}
          </button>
        </div>
      )}
      {summary.connected && (
        <div className="mb-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onStream}
            disabled={busy}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50"
          >
            {summary.streaming
              ? (t('bots.obsStopStream') || 'Detener directo')
              : (t('bots.obsStartStream') || 'Iniciar directo')}
          </button>
          <button
            type="button"
            onClick={onRecord}
            disabled={busy}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50"
          >
            {summary.recording
              ? (t('bots.obsStopRecord') || 'Detener grabación')
              : (t('bots.obsStartRecord') || 'Iniciar grabación')}
          </button>
        </div>
      )}
      {actionError && <p className="text-xs text-red-600 mb-3">{actionError}</p>}
      {events.length > 0 && (
        <ul className="mb-3 text-xs text-gray-500 space-y-1">
          {events.map((event) => (
            <li key={`${event.at}-${event.type}`}>{event.type}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <a
          href={DEFAULT_BRIDGE_URL}
          target="_blank"
          rel="noreferrer"
          className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700"
        >
          {t('bots.obsOpenStudio') || 'Abrir control local'}
        </a>
        <button
          type="button"
          onClick={refresh}
          className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700"
        >
          {t('bots.obsRefresh') || 'Comprobar ahora'}
        </button>
      </div>
      {!streamMode && (
        <label className="mt-4 block text-xs text-gray-500">
          {t('bots.obsTokenLabel') || 'Token de comandos de Stream Studio (cópialo desde el control local)'}
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            onBlur={() => {
              writeBridgeToken(token);
              refresh();
            }}
            className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm"
            autoComplete="off"
          />
        </label>
      )}
    </div>
  );
}
