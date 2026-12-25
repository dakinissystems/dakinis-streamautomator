import { useCallback, useEffect, useState } from 'react';
import { fetchLocalObsStatus, summarizeLocalObs } from './localBridge.js';

export function useLocalObsStatus({ intervalMs = 4000 } = {}) {
  const [summary, setSummary] = useState(() => summarizeLocalObs({ reachable: false }));
  const [raw, setRaw] = useState(null);
  const [checked, setChecked] = useState(false);

  const refresh = useCallback(async () => {
    const payload = await fetchLocalObsStatus();
    setRaw(payload);
    setSummary(summarizeLocalObs(payload));
    setChecked(true);
  }, []);

  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, intervalMs);
    return () => window.clearInterval(id);
  }, [refresh, intervalMs]);

  return { summary, raw, refresh, checked };
}
