import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './lib/ws.js';
import { savedChat } from './caller/savedChat.js';

export default function CustomerDirectory() {
  const [shops, setShops] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/shops').then(setShops).catch((e) => setError(e.message)); }, []);

  return (
    <main className="directory-page">
      <Link className="entry-brand" to="/"><span className="entry-mark">க</span><span>Kural<span>Konnect</span></span></Link>
      <header className="directory-heading"><Link to="/">← Back</Link><small>Customer demo</small><h1>Your shop chats</h1><p>Chat with or call any shop. The owner sees it in their dashboard.</p></header>
      {error && <p className="err-text">{error}</p>}
      {!shops && !error && <p className="muted">Loading shops…</p>}
      <div className="directory-list">{shops?.map((shop) => <article className="directory-card" key={shop.id}>
        <div><small>Furniture · {shop.area}, {shop.city}</small><h2>{shop.name}</h2><p>{shop.demo ? 'Ready-made demo shop.' : 'Ask about products, delivery, or make a demo booking.'}</p></div>
        <div className="directory-actions"><Link className="directory-primary" to={`/chat/${shop.id}`}>{savedChat(shop.id) ? 'Continue chat' : 'Chat with shop'}</Link><Link className="directory-secondary" to={`/call/${shop.id}`}>Try a call</Link></div>
      </article>)}</div>
      <small className="directory-note">This is KuralKonnect's own WhatsApp-style demo. No external WhatsApp message or phone call is placed.</small>
    </main>
  );
}
