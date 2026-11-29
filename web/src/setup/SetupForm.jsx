import { useEffect, useState } from 'react';
import { api } from '../lib/ws.js';
import { LANG_OPTIONS } from '../lib/langs.js';

export default function SetupForm() {
  const [s, setS] = useState(null);
  const [saved, setSaved] = useState(false);
  const [health, setHealth] = useState(null);

  useEffect(() => { api('/state').then((d) => { setS(d.settings); setHealth(d.providers); }); }, []);
  if (!s) return <div className="page"><p>Loading…</p></div>;

  const set = (k, v) => { setSaved(false); setS((x) => ({ ...x, [k]: v })); };
  const save = async (e) => {
    e.preventDefault();
    await api('/settings', { method: 'PUT', body: s });
    setSaved(true);
  };

  return (
    <div className="page narrow">
      <h1>Setup</h1>
      <p className="muted">Sharma Furniture · Indiranagar, Bengaluru</p>
      <form onSubmit={save} className="panel form">
        <label>
          Starting language (greeting)
          <select value={s.startLang} onChange={(e) => set('startLang', e.target.value)}>
            {LANG_OPTIONS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
          <small>The agent greets in this language, then switches to the caller's.</small>
        </label>
        <label>
          Owner summary language
          <select value={s.ownerLang} onChange={(e) => set('ownerLang', e.target.value)}>
            {LANG_OPTIONS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </label>
        <label>
          Speech confidence threshold: <b>{Number(s.confThreshold).toFixed(2)}</b>
          <input type="range" min="0.1" max="0.95" step="0.05" value={s.confThreshold} onChange={(e) => set('confThreshold', Number(e.target.value))} />
          <small>Below this, the agent asks the caller to repeat.</small>
        </label>
        <div className="row2">
          <label>Silence prompt (seconds)<input type="number" min="2" max="30" value={s.silencePromptMs / 1000} onChange={(e) => set('silencePromptMs', Number(e.target.value) * 1000)} /></label>
          <label>End call after (seconds)<input type="number" min="5" max="60" value={s.silenceEndMs / 1000} onChange={(e) => set('silenceEndMs', Number(e.target.value) * 1000)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={s.noiseDefault} onChange={(e) => set('noiseDefault', e.target.checked)} /> Simulate shop noise by default</label>
        <button className="primary" type="submit">Save settings</button>
        {saved && <span className="ok-text">Saved ✓</span>}
      </form>

      {health && (
        <div className="panel">
          <h3>Providers</h3>
          <ul className="plain">
            <li>Speech-to-text: <code>{health.stt}</code></li>
            <li>Text-to-speech: <code>{health.tts}</code></li>
            <li>Language model: <code>{health.llm}</code></li>
            <li>WhatsApp: <code>{health.whatsapp}</code></li>
          </ul>
          <small className="muted">Keys are set in the server's <code>.env</code> (see <code>.env.example</code>). Without keys the demo runs in mock mode: typed input and the browser voice.</small>
        </div>
      )}
    </div>
  );
}
