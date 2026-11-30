// Customer conversations over plain requests. Each one is saved with its shop, so any server copy can continue it.
import { randomBytes } from 'node:crypto';
import { store } from '../state/store.js';
import { updateShop, readShop, fail } from '../state/shops.js';
import { CallSession } from '../agent/callSession.js';
import { normLang } from '../agent/langs.js';
import { synthesize } from '../providers/index.js';

const MAX_EVENTS = 150;
const MAX_AUDIO_CHARS = 3_000_000; // hosting limits the size of one response

/** Record what the conversation produces as numbered events the customer's screen can fetch. */
function listen(session, entry) {
  const push = (type, payload = {}) => {
    entry.seq += 1;
    entry.events.push({ seq: entry.seq, type, payload: JSON.parse(JSON.stringify(payload)) });
    if (entry.events.length > MAX_EVENTS) entry.events.splice(0, entry.events.length - MAX_EVENTS);
  };
  session.deferAudio = true;
  return session.on({
    onTurn: (turn) => push('turn', turn),
    onAgent: ({ turn, lang }) => push('agent.audio', { turnId: turn.id, text: turn.text, speech: turn.speech, lang, audio: null }),
    onBatchDone: () => push('agent.batch.done'),
    onCard: (card) => push('card', card),
    onClosing: () => push('call.closing'),
    onEnded: (call) => push('call.ended', { status: call.status, summarySent: call.summarySent }),
  });
}

const since = (entry, after) => ({
  events: entry.events.filter((e) => e.seq > after).map((e) => ({ ...e })),
  cursor: entry.seq,
  ended: !!entry.state.ended,
});

/** Add spoken audio to the agent's new lines. A line without audio is read by the browser's voice. */
export async function addSpeech(result) {
  let used = 0;
  for (const event of result.events.filter((e) => e.type === 'agent.audio')) {
    let audio = null;
    try { audio = await synthesize({ text: event.payload.speech, lang: event.payload.lang }); } catch { /* browser voice */ }
    const size = audio?.audioBase64?.length || 0;
    if (used + size > MAX_AUDIO_CHARS) break;
    used += size;
    event.payload = { ...event.payload, audio };
  }
  return result;
}

/** Inside a shop update: run an action on one saved conversation. */
export async function withSession(callId, action) {
  const entry = store.sessions.get(callId);
  const call = store.calls.get(callId);
  if (!entry || !call) return null;
  const session = listen(CallSession.restore(call, entry.state), entry);
  const result = await action(session);
  entry.state = session.snapshot();
  return { result, entry };
}

export async function startConversation(shopId, { channel, startLang, noise }) {
  return updateShop(shopId, async () => {
    const callId = `CALL-${randomBytes(9).toString('base64url')}`; // unguessable: it is the customer's only key
    const kind = channel === 'chat' ? 'chat' : 'call';
    const preferred = kind === 'chat' ? store.settings.chatStartLang : store.settings.callStartLang;
    const entry = { seq: 0, events: [], state: {} };
    store.sessions.set(callId, entry);
    const session = listen(new CallSession({ id: callId, channel: kind, startLang: normLang(startLang || preferred) }), entry);
    session.call.noise = !!noise;
    await session.start();
    entry.state = session.snapshot();
    return { callId, ...since(entry, 0) };
  });
}

/** Run something the customer did, and return what happened after event number `after`. */
export async function act(shopId, callId, after, action) {
  return updateShop(shopId, async () => {
    const done = await withSession(callId, action);
    if (!done) throw fail(404, 'This conversation is no longer available.');
    return since(done.entry, after);
  });
}

export async function eventsSince(shopId, callId, after) {
  return readShop(shopId, () => {
    const entry = store.sessions.get(callId);
    if (!entry) throw fail(404, 'This conversation is no longer available.');
    return since(entry, after);
  });
}
