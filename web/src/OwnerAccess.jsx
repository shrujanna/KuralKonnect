import { useState } from 'react';
import { Link } from 'react-router-dom';

const ACCESS_KEY = 'kk-demo-owner-access';

export default function OwnerAccess({ children }) {
  const [authorized, setAuthorized] = useState(() => sessionStorage.getItem(ACCESS_KEY) === 'yes');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (authorized) return children;

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/demo/owner-login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not open this workspace.');
      sessionStorage.setItem(ACCESS_KEY, 'yes');
      setAuthorized(true);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  return (
    <main className="access-page">
      <Link className="entry-brand" to="/"><span className="entry-mark">க</span><span>Kural<span>Konnect</span></span></Link>
      <form className="access-card" onSubmit={submit}>
        <Link className="access-back" to="/">← Back to demo choices</Link>
        <small>Owner workspace</small><h1>Open your shop</h1>
        <p>Enter the shop name and demo password to view its dashboard.</p>
        <label>Business name<input required autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} placeholder="Sharma Furniture" /></label>
        <label>Password<input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <small className="err-text" role="alert">{error}</small>}
        <button className="primary" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Open dashboard'}</button>
        <small className="access-disclaimer">Demo access only; this POC login is not production authentication.</small>
      </form>
    </main>
  );
}
