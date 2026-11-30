import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/ws.js';
import { LANG_OPTIONS, LANG_NATIVE_NAMES } from '../lib/langs.js';
import { useOwnerI18n } from '../owner/useOwnerI18n.js';

export default function SetupForm() {
  const { uiLang, setUiLang, uiTranslationLoading, uiTranslationError, t } = useOwnerI18n();
  const [s, setS] = useState(null);
  const [saved, setSaved] = useState(false);
  const [health, setHealth] = useState(null);
  const [shop, setShop] = useState(null);

  useEffect(() => {
    api('/owner/state').then((d) => {
      setShop(d.shop);
      setS({
        ...d.settings,
        callStartLang: d.settings.callStartLang || d.settings.startLang || 'hi-IN',
        chatStartLang: d.settings.chatStartLang || d.settings.startLang || 'hi-IN',
      });
      setHealth(d.providers);
    });
  }, []);
  if (!s) return <div className="page"><p>Loading…</p></div>;

  const set = (k, v) => { setSaved(false); setS((x) => ({ ...x, [k]: v })); };
  const save = async (e) => {
    e.preventDefault();
    await api('/owner/settings', { method: 'PUT', body: s });
    setSaved(true);
  };

  return (
    <main className="settings-page">
      <div className="settings-content">
      <Link to="/owner" className="settings-back">← {t('Back to dashboard')}</Link>
      <header className="settings-heading"><h1>{t('Settings')}</h1>
        <p className="muted">{shop?.name} · {shop?.area}, {shop?.city}</p></header>
      <section className="settings-language panel">
        <label className="ui-language setup-ui-language">{t('Change interface language')}<select value={uiLang} onChange={(e) => setUiLang(e.target.value)}>
          {LANG_OPTIONS.map((l) => <option key={l.code} value={l.code}>{LANG_NATIVE_NAMES[l.code]} · {l.name}</option>)}
        </select></label>
        {uiTranslationLoading && <p className="muted">Translating interface…</p>}
        {uiTranslationError && <p className="warn-text">{t(uiTranslationError)}</p>}
      </section>
      <form onSubmit={save} className="panel form">
        <label>
          {t('Call greeting language')}
          <select value={s.callStartLang} onChange={(e) => set('callStartLang', e.target.value)}>
            {LANG_OPTIONS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
          <small>{t('Used for the first greeting in simulated calls, then the agent adapts to the caller.')}</small>
        </label>
        <label>
          {t('Chat greeting language')}
          <select value={s.chatStartLang} onChange={(e) => set('chatStartLang', e.target.value)}>
            {LANG_OPTIONS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
          <small>{t('Used for the first greeting in in-app chats, then the agent adapts to the caller.')}</small>
        </label>
        <label>
          {t('Owner summary language')}
          <select value={s.ownerLang} onChange={(e) => set('ownerLang', e.target.value)}>
            {LANG_OPTIONS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </label>
        <label>
          {t('Speech confidence threshold')}: <b>{Number(s.confThreshold).toFixed(2)}</b>
          <input type="range" min="0.1" max="0.95" step="0.05" value={s.confThreshold} onChange={(e) => set('confThreshold', Number(e.target.value))} />
          <small>{t('Below this, the agent asks the caller to repeat.')}</small>
        </label>
        <div className="row2">
          <label>{t('Silence prompt (seconds)')}<input type="number" min="2" max="30" value={s.silencePromptMs / 1000} onChange={(e) => set('silencePromptMs', Number(e.target.value) * 1000)} /></label>
          <label>{t('End call after (seconds)')}<input type="number" min="5" max="60" value={s.silenceEndMs / 1000} onChange={(e) => set('silenceEndMs', Number(e.target.value) * 1000)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={s.noiseDefault} onChange={(e) => set('noiseDefault', e.target.checked)} /> {t('Simulate shop noise by default')}</label>
        <button className="primary" type="submit">{t('Save settings')}</button>
        {saved && <span className="ok-text">{t('Saved ✓')}</span>}
      </form>

      {health && (
        <div className="panel">
          <h3>{t('Providers')}</h3>
          <ul className="plain">
            <li>{t('Speech-to-text')}: <code>{health.stt}</code></li>
            <li>{t('Text-to-speech')}: <code>{health.tts}</code></li>
            <li>{t('Language model')}: <code>{health.llm}</code></li>
            <li>{t('WhatsApp')}: <code>{health.whatsapp}</code></li>
          </ul>
          <small className="muted">Keys are set in the server's <code>.env</code> (see <code>.env.example</code>). Without keys the demo runs in mock mode: typed input and the browser voice.</small>
        </div>
      )}
      </div>
    </main>
  );
}
