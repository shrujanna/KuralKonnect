// WebSocket hub: owner clients get every store event; caller clients get their own call's events.
import { WebSocketServer } from 'ws';
import { store } from '../state/store.js';
import { CallSession } from '../agent/callSession.js';
import { normLang } from '../agent/langs.js';
import { providerStatus } from '../providers/index.js';
import { normPhone } from '../agent/phone.js';
import { registerScreen, answerCallback, declineCallback } from './callbacks.js';

export const sessions = new Map(); // callId -> CallSession
export const hasCallClient = (callId) => (callSockets.get(callId)?.size || 0) > 0;
const owners = new Set();
const callSockets = new Map(); // callId -> Set<ws>

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const toCall = (callId, msg) => callSockets.get(callId)?.forEach((ws) => send(ws, msg));
const toOwners = (msg) => owners.forEach((ws) => send(ws, msg));

export function attachHub(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  store.on('event', ({ type, payload }) => toOwners({ type, payload }));

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://x');
    const role = url.searchParams.get('role') || 'caller';
    if (role === 'owner') {
      owners.add(ws);
      send(ws, { type: 'hello', payload: { role, providers: providerStatus() } });
      ws.on('close', () => owners.delete(ws));
      return;
    }
    let myCall = null;
    let myPhone = null; // set by the screen's presence connection
    ws.on('message', async (raw) => {
      let m; try { m = JSON.parse(raw.toString()); } catch { return; }
      try {
        if (m.type === 'caller.register') {
          myPhone = normPhone(m.phone);
          if (myPhone) registerScreen(myPhone, ws);
        } else if (m.type === 'callback.answer' && myPhone) {
          await answerCallback(m.id, ws, myPhone);
        } else if (m.type === 'callback.decline' && myPhone) {
          declineCallback(m.id, myPhone);
        } else if (m.type === 'caller.activity' && myCall) {
          sessions.get(myCall)?.callerActivity(m.kind);
        } else if (m.type === 'call.start' && !myCall) {
          const channel = m.channel === 'chat' ? 'chat' : 'call';
          const phone = channel === 'chat' ? null : normPhone(m.phone);
          if (channel === 'call' && !phone && m.simulated !== true) return send(ws, { type: 'error', payload: { message: 'Enter a valid WhatsApp number to call.' } });
          const channelStartLang = channel === 'chat' ? store.settings.chatStartLang : store.settings.callStartLang;
          const s = new CallSession({ startLang: normLang(m.startLang || channelStartLang || store.settings.startLang), phone, channel });
          myCall = s.call.id;
          sessions.set(myCall, s);
          if (!callSockets.has(myCall)) callSockets.set(myCall, new Set());
          callSockets.get(myCall).add(ws);
          s.call.noise = !!m.noise;
          s.on({
            onTurn: (turn) => toCall(myCall, { type: 'turn', payload: turn }),
            onAgent: ({ turn, audio, lang }) => toCall(myCall, { type: 'agent.audio', payload: { turnId: turn.id, text: turn.text, speech: turn.speech, lang, audio } }),
            onBatchDone: () => toCall(myCall, { type: 'agent.batch.done', payload: {} }),
            onCard: (card) => toCall(myCall, { type: 'card', payload: card }),
            onClosing: () => toCall(myCall, { type: 'call.closing', payload: {} }),
            onEnded: (call) => toCall(myCall, { type: 'call.ended', payload: { status: call.status, summarySent: call.summarySent } }),
          });
          send(ws, { type: 'call.started', payload: { callId: myCall, providers: providerStatus(), settings: store.settings } });
          await s.start();
        } else if (m.type === 'agent.done' && myCall) {
          sessions.get(myCall)?.agentDonePlaying();
        } else if (m.type === 'noise.toggle' && myCall) {
          const s = sessions.get(myCall); if (s) { s.call.noise = !!m.on; store.touchCall(s.call); }
        } else if (m.type === 'call.end' && myCall) {
          await sessions.get(myCall)?.end('caller_ended');
        }
      } catch (e) {
        console.error('[ws]', e);
        send(ws, { type: 'error', payload: { message: String(e.message || e) } });
      }
    });
    ws.on('close', () => {
      if (!myCall) return;
      callSockets.get(myCall)?.delete(ws);
      const s = sessions.get(myCall);
      if (s && !s.ended) s.end('caller_ended'); // dropped connection ends the call and logs it
    });
  });
  return wss;
}
