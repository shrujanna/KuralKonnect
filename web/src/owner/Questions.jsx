import { useEffect, useState } from 'react';
import { api } from '../lib/ws.js';
import { badge } from '../lib/langs.js';
import { Transcript, time } from './shared.jsx';

const TYPE = { handoff: 'Callback', question: 'Question', audio: 'Bad audio', dropped: 'Dropped call' };

/** Say or type -> cleaned-up translation -> owner reviews -> in-app chat or customer channel. */
function Reply({ need, inApp = false, t = (s) => s, voiceDraft, onVoiceNeed }) {
  const [said, setSaid] = useState('');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const change = (v) => { setSaid(v); setDraft(null); setMsg(''); };
  useEffect(() => { if (voiceDraft?.id) change(said ? `${said} ${voiceDraft.text}` : voiceDraft.text); }, [voiceDraft?.id]);

  async function prepare() {
    setBusy(true); setMsg('');
    try { setDraft(await api(`/owner/needs-you/${need.id}/draft`, { method: 'POST', body: { text: said } })); } catch { setMsg('Could not prepare the message.'); }
    setBusy(false);
  }
  async function send(channel) {
    setBusy(true); setMsg('');
    try {
      await api(`/owner/needs-you/${need.id}/reply`, { method: 'POST', body: { text: draft.draft, channel } });
      setSaid(''); setDraft(null);
    } catch { setMsg(inApp ? 'Could not send. This conversation may have ended.' : 'Could not send. A call may already be ringing.'); }
    setBusy(false);
  }

  return (
    <div className="reply">
      <textarea rows={2} value={said} onFocus={() => onVoiceNeed(need.id)} onChange={(e) => change(e.target.value)} placeholder={t('Say or type your answer in any language')} aria-label={t('your answer')} />
      <div className="row">
        <button type="button" className="sm" disabled={!said.trim() || busy} onClick={prepare}>{t('Prepare message')}</button>
      </div>
      {draft && (
        <div className="draft">
          <b>{t('Review before sending')} ({badge([draft.lang])})</b>
          <label className="reply-translation-label">{t('Original answer')} ({draft.sourceLang ? badge([draft.sourceLang]) : 'detected'})</label>
          <div className="reply-original" dir="auto">{draft.original}</div>
          <label className="reply-translation-label">{t('Customer reply')} ({badge([draft.lang])})</label>
          <textarea rows={3} dir="auto" value={draft.draft} onChange={(e) => setDraft({ ...draft, draft: e.target.value })} aria-label={t('message to send')} />
          {!draft.translated && <p className="warn-text">{t('Not translated (no language model available). Edit it yourself before sending.')}</p>}
          {!draft.numbersMatch && <p className="warn-text">{t('The numbers differ from what you said. Check them carefully.')}</p>}
          <div className="actions">
            {inApp ? <button type="button" className="primary sm" disabled={busy || !draft.draft.trim()} onClick={() => send('chat')}>{t('Send in conversation')}</button> : <>
              <button type="button" className="primary sm" disabled={busy || !draft.draft.trim()} onClick={() => send('whatsapp')}>{t('Send on WhatsApp')}</button>
              <button type="button" className="sm" disabled={busy || !draft.draft.trim()} onClick={() => send('call')}>📞 {t('Call back + WhatsApp copy')}</button>
            </>}
          </div>
        </div>
      )}
      {msg && <small className="err-text">{msg}</small>}
    </div>
  );
}

export default function Questions({ needs, calls, voiceOn, flash, t = (s) => s, voiceDraft, onVoiceNeed = () => {} }) {
  const items = needs.filter((n) => n.type !== 'approval');
  const sorted = [...items.filter((n) => n.status === 'open'), ...items.filter((n) => n.status !== 'open')];
  return (
    <section className="panel">
      <h3>{t('Questions for you')}<span className="count">{items.filter((n) => n.status === 'open').length} {t('open')}</span></h3>
      {!sorted.length && <p className="muted">{t('Nothing waiting. 🎉')}</p>}
      <ul className="list">
        {sorted.map((n) => {
          const call = calls.find((c) => c.id === n.callId);
          return (
            <li key={n.id} className={`${flash[n.id] ? 'flash' : ''} ${n.status === 'done' ? 'done' : ''}`}>
              <div className="li-top">
                <span className="chip bad">{t(TYPE[n.type] || n.type)}</span>
                {n.status === 'done' && <span className="chip ok">{t('done')}</span>}
                <small>{time(n.ts)} · {n.callerName || call?.facts?.callerName || 'Caller'} · {badge([n.lang])}{n.productName ? ` · ${n.productName}` : ''}</small>
                {n.phone && <a href={`tel:${n.phone}`}>{n.phone}</a>}
              </div>
              {n.question && <p className="question">“{n.question}”</p>}
              <p><small className="muted">{t('Why:')} {n.reason}</small></p>
              {call && (
                <details><summary>{t('Call details')}</summary>
                  {call.oneLine && <p>{call.oneLine}</p>}
                  <Transcript call={call} />
                </details>
              )}
              {n.replies?.map((r, i) => (
                <div key={i} className="sent-reply">
                  <span className={`chip ${['failed', 'missed', 'declined', 'unavailable'].includes(r.status) ? 'bad' : ''}`}>{r.channel === 'chat' ? 'in-app' : r.channel === 'call' ? 'callback' : 'WhatsApp'}: {r.status}</span>
                  {r.channel === 'call' && <span className={`chip ${r.whatsapp === 'failed' ? 'bad' : ''}`}>WhatsApp copy: {r.whatsapp}</span>} {r.text}
                  {r.error && <small className="warn-text"> {r.error}</small>}
                </div>
              ))}
              {n.status === 'open' && (
                <>
                  {(n.phone || n.channel === 'chat' || (n.channel === 'call' && call?.status === 'active')) && <Reply need={n} inApp={!n.phone} t={t} voiceDraft={voiceDraft?.needId === n.id ? voiceDraft : null} onVoiceNeed={onVoiceNeed} />}
                  <div className="actions"><button type="button" className="sm" onClick={() => api(`/owner/needs-you/${n.id}/done`, { method: 'POST' })}>{t('Mark done')}</button></div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
