// Simulated callbacks: the customer's open caller screen "rings"; on answer the agent speaks the owner's message.
import { store, nextId } from '../state/store.js';
import { synthesize } from '../providers/index.js';
import { render } from '../agent/replies.js';

const RING_MS = 30000;
const phones = new Map();    // phone -> Set<ws> of caller screens
const callbacks = new Map(); // id -> {record, timer, onDone}

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
export const toPhone = (phone, msg) => phones.get(phone)?.forEach((ws) => send(ws, msg));

export function registerScreen(phone, ws) {
  if (!phones.has(phone)) phones.set(phone, new Set());
  phones.get(phone).add(ws);
  ws.on('close', () => phones.get(phone)?.delete(ws));
}

function finish(id, status) {
  const cb = callbacks.get(id);
  if (!cb) return;
  callbacks.delete(id);
  clearTimeout(cb.timer);
  cb.record.status = status;
  toPhone(cb.record.phone, { type: 'callback.closed', payload: { id, status } });
  cb.onDone?.(status);
}

/** status: ringing -> answered | declined | missed, or unavailable when no screen is open. */
export function ringCustomer({ phone, lang, text, onDone }) {
  const record = { id: nextId('CB'), phone, lang, text, status: 'ringing', ts: Date.now() };
  if (![...(phones.get(phone) || [])].some((ws) => ws.readyState === 1)) {
    record.status = 'unavailable';
    return record;
  }
  callbacks.set(record.id, { record, onDone, timer: setTimeout(() => finish(record.id, 'missed'), RING_MS) });
  toPhone(phone, { type: 'callback.ring', payload: { id: record.id } });
  return record;
}

export const isRinging = (phone) => [...callbacks.values()].some((c) => c.record.phone === phone);

export async function answerCallback(id, ws, phone) {
  const cb = callbacks.get(id);
  if (!cb || cb.record.phone !== phone) return;
  const { lang, text } = cb.record;
  finish(id, 'answered');
  const speech = `${render(lang, 'callbackIntro', {}, 'speech')} ${text}`;
  let audio = null;
  try { audio = await synthesize({ text: speech, lang }); } catch { /* browser voice */ }
  send(ws, { type: 'callback.audio', payload: { id, speech, text: speech, lang, audio } });
}

export const declineCallback = (id, phone) => { if (callbacks.get(id)?.record.phone === phone) finish(id, 'declined'); };

export function resetCallbacks() {
  callbacks.forEach((c) => clearTimeout(c.timer));
  callbacks.clear();
}

// Deliver every WhatsApp message (and later status changes) to that customer's screen preview.
store.on('event', ({ type, payload }) => {
  if ((type === 'message.queued' || type === 'message.updated') && payload.phone) toPhone(payload.phone, { type: 'message', payload });
});
