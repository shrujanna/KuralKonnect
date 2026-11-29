import { useState } from 'react';
import { api } from '../lib/ws.js';
import { rupees } from '../lib/langs.js';
import { MessageStatus, time } from './shared.jsx';

function Decide({ order }) {
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const act = async (what, body) => { setBusy(true); try { await api(`/orders/${order.id}/${what}`, { method: 'POST', body }); } finally { setBusy(false); } };
  if (choosing) {
    return (
      <div className="actions" role="group" aria-label="Who handles payment?">
        <b>Who handles payment?</b>
        <button type="button" className="primary sm" disabled={busy} onClick={() => act('approve', { payment: 'agent' })}>Agent sends payment details</button>
        <button type="button" className="sm" disabled={busy} onClick={() => act('approve', { payment: 'owner' })}>I'll handle it</button>
        <button type="button" className="sm" disabled={busy} onClick={() => setChoosing(false)}>Back</button>
      </div>
    );
  }
  return (
    <div className="actions">
      <button type="button" className="primary sm" onClick={() => setChoosing(true)}>Approve</button>
      <button type="button" className="sm" disabled={busy} onClick={() => act('reject')}>Reject</button>
    </div>
  );
}

export default function Bookings({ orders, messages, flash }) {
  const sorted = [...orders.filter((o) => o.status === 'pending'), ...orders.filter((o) => o.status !== 'pending')];
  return (
    <section className="panel">
      <h3>Bookings<span className="count">{orders.filter((o) => o.status === 'pending').length} to approve</span></h3>
      {!sorted.length && <p className="muted">No bookings yet.</p>}
      <ul className="list">
        {sorted.map((o) => (
          <li key={o.id} className={flash[o.id] ? 'flash' : ''}>
            <div className="li-top">
              <b>{o.id}</b>
              <span className={`chip ${o.status === 'approved' ? 'ok' : o.status === 'rejected' ? 'bad' : 'warn'}`}>{o.status === 'pending' ? 'Pending owner approval' : o.status}</span>
              <small>{time(o.ts)}</small>
              {o.phone && <a href={`tel:${o.phone}`}>{o.phone}</a>}
            </div>
            <p>{o.callerName}: {o.items[0].qty} × {o.items[0].name}, <b>{rupees(o.total)}</b><br />
              <small>{o.locality} · {o.delivery.date} · {o.delivery.slotLabel}{o.payment ? ` · payment: ${o.payment === 'agent' ? 'details sent by agent' : 'you handle it'}` : ''}</small></p>
            {messages.filter((m) => m.callId === o.callId && ['payment', 'followup'].includes(m.kind)).map((m) => (
              <div key={m.id}><MessageStatus m={m} /><pre className="wa-text">{m.text}</pre></div>
            ))}
            {o.status === 'pending' && <Decide order={o} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
