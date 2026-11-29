import { badge } from '../lib/langs.js';

export const time = (ts) => new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

export function Transcript({ call }) {
  return (
    <div className="mini-transcript">
      {call.turns.map((t) => <div key={t.id} className={t.who}><b>{t.who === 'agent' ? 'Agent' : 'Caller'}:</b> {t.text} <small>{badge(t.langMix)}</small></div>)}
      {call.flags.length > 0 && <small className="warn-text">Flags: {call.flags.join('; ')}</small>}
    </div>
  );
}

export function MessageStatus({ m }) {
  if (!m) return null;
  return (
    <>
      <span className={`chip ${m.status === 'failed' ? 'bad' : m.status === 'simulated' ? 'warn' : 'ok'}`}>WhatsApp: {m.status}</span>
      {m.error && <small className="warn-text">{m.error}</small>}
    </>
  );
}
