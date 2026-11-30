// Adding products and delivery areas: what a new shop needs before the agent can sell.
import { useState } from 'react';
import { api } from '../lib/ws.js';
import { rupees } from '../lib/langs.js';

const EMPTY = { name: '', category: 'sofa', colour: '', price: '', stock: '', size: '', material: '' };

function useAction() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  return { error, busy, run };
}

export function AddProduct({ categories, count, refresh, t }) {
  const [f, setF] = useState(EMPTY);
  const { error, busy, run } = useAction();
  const field = (name, label, extra = {}) => <label>{t(label)}<input value={f[name]} onChange={(e) => setF({ ...f, [name]: e.target.value })} {...extra} /></label>;
  return (
    <section className="panel">
      <h3>{t('Add a product')}</h3>
      {count === 0 && <p>{t('Your shop is empty. Add your furniture below, or start with the sample list.')}</p>}
      <form className="add-grid" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/owner/products', { method: 'POST', body: f }); setF(EMPTY); await refresh(); }); }}>
        {field('name', 'Product name', { required: true, placeholder: 'e.g. Grey 3-seater sofa' })}
        <label>{t('Category')}<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
        {field('colour', 'Colour', { placeholder: 'e.g. grey' })}
        {field('price', 'Price', { required: true, type: 'number', min: 1 })}
        {field('stock', 'Stock', { required: true, type: 'number', min: 0 })}
        {field('size', 'Size')}
        {field('material', 'Material')}
        <button className="primary" type="submit" disabled={busy}>{t('Add product')}</button>
      </form>
      <div className="actions"><button type="button" disabled={busy} onClick={() => run(async () => { await api('/owner/products/sample', { method: 'POST' }); await refresh(); })}>{t('Add sample furniture')}</button></div>
      {error && <small className="err-text" role="alert">{error}</small>}
    </section>
  );
}

export function DeliveryAreas({ localities, refresh, t }) {
  const [f, setF] = useState({ name: '', charge: '0' });
  const { error, busy, run } = useAction();
  return (
    <section className="panel">
      <h3>{t('Delivery areas')}<span className="count">{localities.length}</span></h3>
      <p className="muted">{t('The agent only promises delivery to these areas. Delivery times for the next three days are open automatically.')}</p>
      <ul className="list">
        {localities.map((l) => (
          <li key={l.name} className="note">
            <span>{l.name} · {l.charge ? rupees(l.charge) : t('free')}</span>
            <button type="button" className="sm" disabled={busy} onClick={() => run(async () => { await api(`/owner/localities/${encodeURIComponent(l.name)}`, { method: 'DELETE' }); await refresh(); })}>{t('Remove')}</button>
          </li>
        ))}
      </ul>
      <form className="add-grid" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/owner/localities', { method: 'POST', body: f }); setF({ name: '', charge: '0' }); await refresh(); }); }}>
        <label>{t('Area name')}<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>{t('Delivery charge')}<input required type="number" min="0" value={f.charge} onChange={(e) => setF({ ...f, charge: e.target.value })} /></label>
        <button type="submit" disabled={busy}>{t('Add area')}</button>
      </form>
      {error && <small className="err-text" role="alert">{error}</small>}
    </section>
  );
}
