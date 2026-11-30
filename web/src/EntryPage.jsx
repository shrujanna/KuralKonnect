import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

const emptyKeys = {
  name: '', password: '', sarvam: '', elevenlabs: '', elevenlabsVoiceId: '', gemini: '', groq: '',
  twilioSid: '', twilioToken: '', twilioWhatsAppFrom: '',
};

export default function EntryPage() {
  const [providers, setProviders] = useState(null);
  const [keys, setKeys] = useState(emptyKeys);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const refresh = () => fetch('/api/state').then((r) => r.json()).then((s) => setProviders(s.providers)).catch(() => {});
  useEffect(() => { refresh(); }, []);

  const change = (e) => setKeys((x) => ({ ...x, [e.target.name]: e.target.value }));
  const save = async (e) => {
    e.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const r = await fetch('/api/demo/provider-keys', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(keys),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error || 'Could not save provider settings.');
      setProviders(result.providers);
      setKeys(emptyKeys);
      setNotice(result.note);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  };

  return (
    <main className="entry-page">
      <header className="entry-brand"><span className="entry-mark">க</span><span>Kural<span>Konnect</span></span></header>
      <section className="entry-hero">
        <span className="entry-kicker">A small-business voice and chat demo</span>
        <h1>One shop. Two simple ways to try it.</h1>
        <p>Set up provider credentials for live features, or continue with the available demo features.</p>
      </section>

      <section className="provider-setup" aria-labelledby="provider-setup-title">
        <div className="provider-setup-heading"><div><span className="entry-kicker">Optional setup</span><h2 id="provider-setup-title">Enable full provider features</h2><p>Enter only the credentials you have. Keys are sent to the server over this connection and held in memory until it restarts.</p></div></div>
        {providers?.warnings?.length > 0 && <div className="provider-warnings" role="status" aria-label="Unavailable features">
          {providers.warnings.map((warning) => <p key={warning}><b>Feature unavailable:</b> {warning}</p>)}
        </div>}
        {providers?.warnings?.length === 0 && <p className="provider-ready">Configured provider features are ready. This does not verify the credentials until a provider request is made.</p>}
        <form className="provider-key-form" onSubmit={save}>
          <div className="provider-auth-fields">
            <label>Business name<input name="name" value={keys.name} onChange={change} autoComplete="username" required placeholder="Sharma Furniture" /></label>
            <label>Owner password<input name="password" value={keys.password} onChange={change} type="password" autoComplete="current-password" required /></label>
          </div>
          <div className="provider-key-grid">
            <label>Sarvam API key <small>Speech transcription and Indian language voice</small><input name="sarvam" value={keys.sarvam} onChange={change} type="password" autoComplete="off" placeholder="Optional" /></label>
            <label>ElevenLabs API key <small>Owner talk-back voice</small><input name="elevenlabs" value={keys.elevenlabs} onChange={change} type="password" autoComplete="off" placeholder="Optional" /></label>
            <label>ElevenLabs voice ID <small>Required with the ElevenLabs key</small><input name="elevenlabsVoiceId" value={keys.elevenlabsVoiceId} onChange={change} autoComplete="off" placeholder="Optional" /></label>
            <label>Gemini API key <small>AI interpretation and translation</small><input name="gemini" value={keys.gemini} onChange={change} type="password" autoComplete="off" placeholder="Optional" /></label>
            <label>Groq API key <small>Optional AI fallback</small><input name="groq" value={keys.groq} onChange={change} type="password" autoComplete="off" placeholder="Optional" /></label>
            <label>Twilio Account SID <small>WhatsApp delivery</small><input name="twilioSid" value={keys.twilioSid} onChange={change} autoComplete="off" placeholder="Optional" /></label>
            <label>Twilio Auth Token<input name="twilioToken" value={keys.twilioToken} onChange={change} type="password" autoComplete="off" placeholder="Optional" /></label>
            <label>WhatsApp sender number <small>Twilio WhatsApp-enabled number, e.g. whatsapp:+14155238886</small><input name="twilioWhatsAppFrom" value={keys.twilioWhatsAppFrom} onChange={change} autoComplete="off" placeholder="Optional" /></label>
          </div>
          {error && <p className="provider-error" role="alert">{error}</p>}
          {notice && <p className="provider-ready" role="status">{notice}</p>}
          <div className="provider-submit-row"><small>For a durable production setup, configure secrets in the deployment host instead of this temporary form. WhatsApp also needs an eligible sender and customer phone numbers.</small><button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save provider settings'}</button></div>
        </form>
      </section>

      <section className="entry-choices" aria-label="Choose a demo">
        <Link className="entry-choice" to="/owner">
          <span className="entry-choice-icon" aria-hidden="true">▤</span>
          <span className="entry-choice-copy"><b>Owner dashboard</b><small>Review customer questions, bookings, inventory and shop details.</small></span>
          <span className="entry-arrow" aria-hidden="true">→</span>
        </Link>
        <Link className="entry-choice" to="/customer">
          <span className="entry-choice-icon" aria-hidden="true">▣</span>
          <span className="entry-choice-copy"><b>Customer demo</b><small>Choose the demo shop, ask a question, or try a simulated call.</small></span>
          <span className="entry-arrow" aria-hidden="true">→</span>
        </Link>
      </section>
      <footer className="entry-foot">Prototype · in-app conversations and calls are simulated</footer>
    </main>
  );
}
