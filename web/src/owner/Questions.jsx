import { useState } from 'react';
import { api } from '../lib/ws.js';
import { badge } from '../lib/langs.js';
import { VoiceButton } from './Voice.jsx';
import { Transcript, time } from './shared.jsx';

const TYPE = { handoff: 'Callback', question: 'Question', audio: 'Bad audio', dropped: 'Dropped call' };

/** Say or type -> cleaned-up translation -> owner reviews -> WhatsApp or callback. */
function Reply({ need, voiceOn }) {
  const [said, setSaid] = useState('');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const change = (v) => { setSaid(v); setDraft(null); setMsg(''); };

  async function prepare() {
    setBusy(true); setMsg('');
    try { setDraft(await api(`/needs-you/${need.id}/draft`, { method: 'POST', body: { text: said } })); } catch { setMsg('Could not prepare the message.'); }
    setBusy(false);
  }
  async function send(channel) {
    setBusy(true); setMsg('');
    try {
      await api(`/needs-you/${need.id}/reply`, { method: 'POST', body: { text: draft.draft, channel } });
      setSaid(''); setDraft(null);
    } catch { setMsg('Could not send. A call may already be ringing.'); }
    setBusy(false);
  }

  return (
    <div className="reply">
      <textarea rows={2} value={said} onChange={(e) => change(e.target.value)} placeholder="Say or type your answer in any language" aria-label="your answer" />
      <div className="row">
        <VoiceButton enabled={voiceOn} onText={(t) => change(said ? `${said} ${t}` : t)} label="🎤 Speak answer" />
        <button type="button" className="sm" disabled={!said.trim() || busy} onClick={prepare}>Prepare message</button>
      </div>
      {draft && (
        <div className="draft">
          <b>Review before sending ({badge([draft.lang])})</b>
          <textarea rows={3} value={draft.draft} onChange={(e) => setDraft({ ...draft, draft: e.target.value })} aria-label="message to send" />
          {!draft.translated && <p className="warn-text">Not translated (no language model available). Edit it yourself before sending.</p>}
          {!draft.numbersMatch && <p className="warn-text">The numbers differ from what you said. Check them carefully.</p>}
          <div className="actions">
            <button type="button" className="primary sm" disabled={busy || !draft.draft.trim()} onClick={() => send('whatsapp')}>Send on WhatsApp</button>
            <button type="button" className="sm" disabled={busy || !draft.draft.trim()} onClick={() => send('call')}>📞 Call back + WhatsApp copy</button>
          </div>
        </div>
      )}
      {msg && <small className="err-text">{msg}</small>}
    </div>
  );
}

export default function Questions({ needs, calls, voiceOn, flash }) {
  const items = needs.filter((n) => n.type !== 'approval');
  const sorted = [...items.filter((n) => n.status === 'open'), ...items.filter((n) => n.status !== 'open')];
  return (
    <section className="panel">
      <h3>Questions for you<span className="count">{items.filter((n) => n.status === 'open').length} open</span></h3>
      {!sorted.length && <p className="muted">Nothing waiting. 🎉</p>}
      <ul className="list">
        {sorted.map((n) => {
          const call = calls.find((c) => c.id === n.callId);
          return (
            <li key={n.id} className={`${flash[n.id] ? 'flash' : ''} ${n.status === 'done' ? 'done' : ''}`}>
              <div className="li-top">
                <span className="chip bad">{TYPE[n.type] || n.type}</span>
                {n.status === 'done' && <span className="chip ok">done</span>}
                <small>{time(n.ts)} · {n.callerName || call?.facts?.callerName || 'Caller'} · {badge([n.lang])}{n.productName ? ` · ${n.productName}` : ''}</small>
                {n.phone && <a href={`tel:${n.phone}`}>{n.phone}</a>}
              </div>
              {n.question && <p className="question">“{n.question}”</p>}
              <p><small className="muted">Why: {n.reason}</small></p>
              {call && (
                <details><summary>Call details</summary>
                  {call.oneLine && <p>{call.oneLine}</p>}
                  <Transcript call={call} />
                </details>
              )}
              {n.replies?.map((r, i) => (
                <div key={i} className="sent-reply">
                  <span className={`chip ${['failed', 'missed', 'declined', 'unavailable'].includes(r.status) ? 'bad' : ''}`}>{r.channel === 'call' ? 'callback' : 'WhatsApp'}: {r.status}</span>
                  {r.channel === 'call' && <span className={`chip ${r.whatsapp === 'failed' ? 'bad' : ''}`}>WhatsApp copy: {r.whatsapp}</span>} {r.text}
                  {r.error && <small className="warn-text"> {r.error}</small>}
                </div>
              ))}
              {n.status === 'open' && (
                <>
                  {n.phone && <Reply need={n} voiceOn={voiceOn} />}
                  <div className="actions"><button type="button" className="sm" onClick={() => api(`/needs-you/${n.id}/done`, { method: 'POST' })}>Mark done</button></div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
