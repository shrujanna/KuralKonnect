// Simulated WhatsApp sender. Swap this adapter for a real WhatsApp Business API sender later.
import { store, nextId } from '../state/store.js';

export async function send({ callId, lang, text, kind }) {
  const msg = { id: nextId('MSG'), callId, lang, text, kind, channel: 'whatsapp', simulated: true, ts: Date.now() };
  store.addMessage(msg);
  return msg;
}
