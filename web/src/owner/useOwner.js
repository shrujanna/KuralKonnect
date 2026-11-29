import { useCallback, useEffect, useRef, useState } from 'react';
import { api, connect } from '../lib/ws.js';

const upsert = (list, item, key = 'id', front = true) => {
  const i = list.findIndex((x) => x[key] === item[key]);
  if (i === -1) return front ? [item, ...list] : [...list, item];
  const copy = list.slice(); copy[i] = item; return copy;
};

/** Live owner state: initial snapshot + WebSocket events. */
export function useOwner() {
  const [data, setData] = useState(null);
  const [live, setLive] = useState(false);
  const [flash, setFlash] = useState({}); // id -> ts, for brief highlight of live changes
  const wsRef = useRef(null);

  const mark = useCallback((id) => {
    setFlash((f) => ({ ...f, [id]: Date.now() }));
    setTimeout(() => setFlash((f) => { const n = { ...f }; delete n[id]; return n; }), 2500);
  }, []);

  const refresh = useCallback(() => api('/state').then(setData), []);

  useEffect(() => {
    refresh();
    wsRef.current = connect('/ws?role=owner', {
      reconnect: true,
      onOpen: () => { setLive(true); refresh(); },
      onClose: () => setLive(false),
      onMessage: ({ type, payload: p }) => {
        setData((d) => {
          if (!d) return d;
          switch (type) {
            case 'call.updated': return { ...d, calls: upsert(d.calls, { ...p }) };
            case 'order.created': case 'order.updated': return { ...d, orders: upsert(d.orders, { ...p }) };
            case 'needs.added': case 'needs.updated': return { ...d, needsYou: upsert(d.needsYou, { ...p }) };
            case 'inventory.updated': {
              let products = d.products;
              for (const x of p) products = upsert(products, { ...x, available: x.stock - x.reserved }, 'id', false);
              return { ...d, products };
            }
            case 'message.queued': case 'message.updated': return { ...d, messages: upsert(d.messages, { ...p }) };
            case 'notes.updated': return { ...d, shopNotes: p };
            case 'change.pending': return { ...d, pendingChanges: upsert(d.pendingChanges, p) };
            case 'change.resolved': return { ...d, pendingChanges: d.pendingChanges.filter((c) => c.id !== p.id) };
            case 'settings.updated': return { ...d, settings: p };
            default: return d;
          }
        });
        if (['call.updated', 'order.created', 'needs.added'].includes(type)) mark(p.id);
        if (type === 'inventory.updated') p.forEach((x) => mark(x.id));
        if (type === 'demand.updated') api('/demand').then((demand) => setData((d) => d && { ...d, demand }));
        if (type === 'reset') refresh();
      },
    });
    return () => wsRef.current?.close();
  }, [refresh, mark]);

  return { data, live, flash, refresh };
}
