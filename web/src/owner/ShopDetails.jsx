import { useState } from 'react';
import { api } from '../lib/ws.js';
import { transcribeAudio } from '../lib/voice.js';
import { VoiceButton } from './Voice.jsx';

export default function ShopDetails({ notes, voiceOn }) {
  const [draft, setDraft] = useState('');
  const [lang, setLang] = useState(null);
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');
  const add = (text, l = null) => { setDraft((d) => (d ? `${d}\n${text}` : text)); if (l) setLang(l); };

  async function upload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr('');
    try {
      if (/\.(txt|md)$/i.test(file.name)) {
        add((await file.text()).trim());
      } else if (file.type.startsWith('audio/') || file.type.startsWith('video/')) {
        if (!voiceOn) throw new Error('Audio files need a Sarvam key. Upload a .txt file instead.');
        setStatus('Listening to the file…');
        const t = await transcribeAudio(file);
        add(t.text, t.lang);
      } else throw new Error('Use an audio file, .txt or .md (PDF and Word are not supported).');
    } catch (x) { setErr(x.message); }
    setStatus('');
  }

  async function save() {
    setErr('');
    try { await api('/shop-notes', { method: 'POST', body: { text: draft, lang } }); setDraft(''); setLang(null); } catch { setErr('Could not save.'); }
  }

  return (
    <section className="panel">
      <h3>Shop details<span className="count">{notes.length}</span></h3>
      <p className="muted">Tell the agent about timings, warranty, returns, payment methods and so on. It answers general questions only from what you save here.</p>
      <div className="row">
        <VoiceButton enabled={voiceOn} onText={add} label="🎤 Record shop details" />
        <label className="filebtn">📄 Upload file<input type="file" accept="audio/*,.txt,.md" onChange={upload} /></label>
        {status && <small>{status}</small>}
      </div>
      <textarea rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={'Check the text before saving. One fact per line, for example:\nWe are open 10 AM to 9 PM, all days.'} aria-label="shop details to review" />
      <div className="actions"><button type="button" className="primary" disabled={!draft.trim()} onClick={save}>Approve and save</button></div>
      {err && <small className="err-text">{err}</small>}
      <ul className="list">
        {notes.map((n) => (
          <li key={n.id} className="note">
            <span>{n.text}</span>
            <button type="button" className="sm" onClick={() => api(`/shop-notes/${n.id}`, { method: 'DELETE' })}>Remove</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
