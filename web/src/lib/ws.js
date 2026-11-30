// All traffic is ordinary HTTP requests, so the site runs on serverless hosting.
const TOKEN = 'kk-owner-token';
export const getToken = () => { try { return localStorage.getItem(TOKEN) || ''; } catch { return ''; } };
export const setToken = (t) => { try { if (t) localStorage.setItem(TOKEN, t); else localStorage.removeItem(TOKEN); } catch { /* private window */ } };

/** fetch() that signs owner requests, and sends you back to sign-in when the session has expired. */
export async function authFetch(url, opts = {}) {
  const owner = url.startsWith('/api/owner/');
  const res = await fetch(url, { ...opts, headers: { ...(owner ? { Authorization: `Bearer ${getToken()}` } : {}), ...opts.headers } });
  if (owner && res.status === 401) { setToken(''); window.location.assign('/owner'); }
  return res;
}

export async function api(path, opts = {}) {
  const json = opts.body && !(opts.body instanceof FormData);
  const res = await authFetch(`/api${path}`, {
    ...opts,
    headers: json ? { 'Content-Type': 'application/json', ...opts.headers } : opts.headers,
    body: json ? JSON.stringify(opts.body) : opts.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `${path}: ${res.status}`);
  return data;
}

const POLL_MS = 2500;

/**
 * One customer conversation. Delivers the server's events to onMessage as {type, payload}.
 * speak() says whether spoken audio is wanted (it uses speech credits).
 */
export function openConversation(shopId, { onMessage, speak = () => false }) {
  let callId = null; let cursor = 0; let closed = false; let timer = null; let queue = Promise.resolve();
  const base = `/shops/${shopId}/calls`;

  function deliver(result) {
    if (closed) return;
    for (const e of result.events) {
      if (e.seq <= cursor) continue; // a poll and a send can return the same event
      cursor = e.seq;
      onMessage({ type: e.type, payload: e.payload });
    }
  }
  // Requests run one at a time so events arrive in order.
  const run = (fn) => { const next = queue.then(fn); queue = next.catch(() => {}); return next; };
  const post = (path, body) => run(async () => deliver(await api(`${base}/${callId}/${path}`, { method: 'POST', body: { ...body, after: cursor, speak: speak() } })));

  function poll() {
    clearTimeout(timer);
    if (closed) return;
    timer = setTimeout(async () => {
      if (!document.hidden) await run(async () => deliver(await api(`${base}/${callId}?after=${cursor}&speak=${speak() ? 1 : 0}`))).catch(() => {});
      poll();
    }, POLL_MS);
  }

  return {
    get id() { return callId; },
    async start(options) {
      const result = await api(base, { method: 'POST', body: { ...options, speak: speak() } });
      callId = result.callId;
      onMessage({ type: 'call.started', payload: { callId } });
      deliver(result);
      poll();
    },
    /** Reload an earlier conversation. @returns false if it no longer exists. */
    async resume(id) {
      try {
        const result = await api(`${base}/${id}?after=0`);
        callId = id;
        onMessage({ type: 'call.resumed', payload: { callId: id, ended: result.ended } });
        deliver(result);
        poll();
        return true;
      } catch { return false; }
    },
    sendText: (text) => post('text', { text }),
    sendAudio: (blob) => run(async () => {
      const fd = new FormData();
      fd.append('audio', blob, 'utterance.webm');
      fd.append('mime', blob.type);
      fd.append('after', String(cursor));
      fd.append('speak', speak() ? '1' : '0');
      deliver(await api(`${base}/${callId}/utterance`, { method: 'POST', body: fd }));
    }),
    action: (type, extra = {}) => (callId ? post('action', { type, ...extra }) : Promise.resolve()),
    /** Used when the page is being closed. */
    endOnExit() {
      if (callId) navigator.sendBeacon?.(`/api${base}/${callId}/action`, new Blob([JSON.stringify({ type: 'end' })], { type: 'application/json' }));
    },
    close() { closed = true; clearTimeout(timer); },
  };
}
