import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

export default function CustomerDirectory() {
  const [shops, setShops] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/demo/shops').then(async (r) => {
      if (!r.ok) throw new Error('Could not load demo shops.');
      return r.json();
    }).then(setShops).catch((e) => setError(e.message));
  }, []);

  return (
    <main className="directory-page">
      <Link className="entry-brand" to="/"><span className="entry-mark">க</span><span>Kural<span>Konnect</span></span></Link>
      <header className="directory-heading"><Link to="/">← Back</Link><small>Customer demo</small><h1>Choose a shop</h1><p>Start a simulated chat or call. The shop owner will see your activity in their dashboard.</p></header>
      {error && <p className="err-text">{error}</p>}
      {!shops && !error && <p className="muted">Loading shops…</p>}
      <div className="directory-list">{shops?.map((shop) => <article className="directory-card" key={shop.id}>
        <div><small>Furniture · {shop.area}, {shop.city}</small><h2>{shop.name}</h2><p>Ask about products, delivery, or make a demo booking.</p></div>
        <div className="directory-actions"><Link className="directory-primary" to="/chat">Chat with shop</Link><Link className="directory-secondary" to="/caller">Try a call</Link></div>
      </article>)}</div>
      <small className="directory-note">Chat runs in KuralKonnect's WhatsApp-style demo and appears in the shop dashboard. No external WhatsApp message or phone call is placed.</small>
    </main>
  );
}
