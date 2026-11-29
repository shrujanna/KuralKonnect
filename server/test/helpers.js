import { config } from '../src/config.js';
config.mock = true; // rule-based NLU, no network, no audio
import { store } from '../src/state/store.js';
import { CallSession } from '../src/agent/callSession.js';

export function newCall(startLang = 'hi-IN') {
  store.reset();
  const s = new CallSession({ startLang, phone: '+919876543210' });
  const log = { agent: [], cards: [], turns: [], closing: false };
  s.on({
    onAgent: ({ turn }) => log.agent.push(turn),
    onCard: (c) => log.cards.push(c),
    onTurn: (t) => log.turns.push(t),
    onClosing: () => { log.closing = true; },
  });
  const say = async (text, extra = {}) => {
    const before = log.agent.length;
    await s.handleUtterance({ text, typed: true, ...extra });
    return log.agent.slice(before).map((t) => t.text).join(' | ');
  };
  return { s, log, say, store };
}
