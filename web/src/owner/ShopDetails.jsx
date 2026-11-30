import { useEffect, useState } from 'react';
import { api } from '../lib/ws.js';
import { transcribeAudio } from '../lib/voice.js';

export default function ShopDetails({ notes, voiceOn, t = (s) => s, voiceDraft }) {
  const [draft, setDraft] = useState('');
  const [lang, setLang] = useState(null);
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');
  const add = (text, l = null) => { setDraft((d) => (d ? `${d}\n${text}` : text)); if (l) setLang(l); };
  useEffect(() => { if (voiceDraft?.kind === 'shop') add(voiceDraft.text, voiceDraft.lang); }, [voiceDraft?.id]);

  async function upload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr('');
    try {
      if (/\.(txt|md)$/i.test(file.name)) {
        add((await file.text()).trim());
      } else if (file.type.startsWith('audio/') || file.type.startsWith('video/')) {
        if (!voiceOn) throw new Error(t('Audio files need a Sarvam key. Upload a .txt file instead.'));
        setStatus(t('Listening to the file…'));
        const heard = await transcribeAudio(file);
        add(heard.text, heard.lang);
      } else throw new Error(t('Use an audio file, .txt or .md (PDF and Word are not supported).'));
    } catch (x) { setErr(x.message); }
    setStatus('');
  }

  async function save() {
    setErr('');
    try { await api('/owner/shop-notes', { method: 'POST', body: { text: draft, lang } }); setDraft(''); setLang(null); } catch { setErr(t('Could not save.')); }
  }

  return (
    <section className="panel">
      <h3>{t('Shop details')}<span className="count">{notes.length}</span></h3>
      <p className="muted">{t('Tell the agent about timings, warranty, returns, payment methods and so on. It answers general questions only from what you save here.')}</p>
      <div className="row">
        <label className="filebtn">📄 {t('Upload file')}<input type="file" accept="audio/*,.txt,.md" onChange={upload} /></label>
        {status && <small>{status}</small>}
      </div>
      <textarea rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('Check the text before saving. One fact per line, for example:\nWe are open 10 AM to 9 PM, all days.')} aria-label={t('shop details to review')} />
      <div className="actions"><button type="button" className="primary" disabled={!draft.trim()} onClick={save}>{t('Approve and save')}</button></div>
      {err && <small className="err-text">{err}</small>}
      <ul className="list">
        {notes.map((n) => (
          <li key={n.id} className="note">
            <span>{n.text}</span>
            <button type="button" className="sm" onClick={() => api(`/owner/shop-notes/${n.id}`, { method: 'DELETE' })}>{t('Remove')}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
