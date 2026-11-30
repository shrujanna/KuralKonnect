import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/ws.js';

const POLL_MS = 2500;
const stamps = (d) => new Map([...d.calls.map((c) => [c.id, c.turns.length]), ...d.orders.map((o) => [o.id, o.status]), ...d.needsYou.map((n) => [n.id, n.status]), ...d.products.map((p) => [p.id, `${p.price}|${p.available}`])]);

/** Owner state, refreshed every few seconds. */
export function useOwner() {
  const [data, setData] = useState(null);
  const [live, setLive] = useState(false);
  const [flash, setFlash] = useState({}); // id -> ts, for brief highlight of changes
  const version = useRef(''); const seen = useRef(null); const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const next = await api(`/owner/state?v=${encodeURIComponent(version.current)}`);
      setLive(true);
      if (!next.unchanged) {
        version.current = next.v;
        const now = stamps(next);
        const changed = seen.current ? [...now].filter(([k, v]) => seen.current.get(k) !== v).map(([k]) => k) : [];
        seen.current = now;
        setData(next);
        if (changed.length) {
          setFlash((f) => ({ ...f, ...Object.fromEntries(changed.map((id) => [id, Date.now()])) }));
          setTimeout(() => setFlash({}), 2500);
        }
      }
    } catch { setLive(false); }
    busy.current = false;
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  return { data, live, flash, refresh };
}
