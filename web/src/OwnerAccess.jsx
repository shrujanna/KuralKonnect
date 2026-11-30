import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken, setToken } from './lib/ws.js';

export default function OwnerAccess({ children }) {
  const [authorized, setAuthorized] = useState(() => !!getToken());
  const [mode, setMode] = useState('login'); // login | signup
  const [form, setForm] = useState({ name: '', area: '', city: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signup = mode === 'signup';

  if (authorized) return children;

  const change = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api(signup ? '/shops' : '/login', { method: 'POST', body: form });
      setToken(result.token);
      setAuthorized(true);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <main className="access-page">
      <Link className="entry-brand" to="/"><span className="entry-mark">க</span><span>Kural<span>Konnect</span></span></Link>
      <form className="access-card" onSubmit={submit}>
        <Link className="access-back" to="/">← Back to demo choices</Link>
        <small>Owner workspace</small><h1>{signup ? 'Add your furniture shop' : 'Open your shop'}</h1>
        <p>{signup ? 'You start with an empty dashboard. Add your furniture, delivery areas and shop details.' : 'Enter your business name and password.'}</p>
        <label>Business name<input name="name" required autoComplete="username" value={form.name} onChange={change} /></label>
        {signup && <>
          <label>Area<input name="area" required value={form.area} onChange={change} placeholder="e.g. Jayanagar" /></label>
          <label>City<input name="city" required value={form.city} onChange={change} placeholder="e.g. Bengaluru" /></label>
        </>}
        <label>Password<input name="password" required type="password" minLength={signup ? 6 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} value={form.password} onChange={change} /></label>
        {error && <small className="err-text" role="alert">{error}</small>}
        <button className="primary" type="submit" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create shop' : 'Open dashboard'}</button>
        <button type="button" onClick={() => { setMode(signup ? 'login' : 'signup'); setError(''); }}>{signup ? 'I already have a shop' : 'New here? Add your shop'}</button>
        {!signup && <small>Try the ready-made demo shop: <b>Sharma Furniture</b> / <b>sharma-demo</b></small>}
        <small className="access-disclaimer">Demo only. Use a new password and no real customer data.</small>
      </form>
    </main>
  );
}
