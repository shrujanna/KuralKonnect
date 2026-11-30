import { useState } from 'react';
import { api } from '../lib/ws.js';
import { rupees } from '../lib/langs.js';
import { MessageStatus, time } from './shared.jsx';

function Decide({ order, t }) {
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const act = async (what, body) => { setBusy(true); try { await api(`/owner/orders/${order.id}/${what}`, { method: 'POST', body }); } finally { setBusy(false); } };
  if (choosing) {
    return (
      <div className="actions" role="group" aria-label={t('Who handles payment?')}>
        <b>{t('Who handles payment?')}</b>
        <button type="button" className="primary sm" disabled={busy} onClick={() => act('approve', { payment: 'agent' })}>{t('Agent sends payment details')}</button>
        <button type="button" className="sm" disabled={busy} onClick={() => act('approve', { payment: 'owner' })}>{t("I'll handle it")}</button>
        <button type="button" className="sm" disabled={busy} onClick={() => setChoosing(false)}>{t('Back')}</button>
      </div>
    );
  }
  return (
    <div className="actions">
      <button type="button" className="primary sm" onClick={() => setChoosing(true)}>{t('Approve')}</button>
      <button type="button" className="sm" disabled={busy} onClick={() => act('reject')}>{t('Reject')}</button>
    </div>
  );
}

export default function Bookings({ orders, messages, flash, t = (s) => s }) {
  const sorted = [...orders.filter((o) => o.status === 'pending'), ...orders.filter((o) => o.status !== 'pending')];
  const paymentLabel = (o) => {
    if (!o.payment) return '';
    if (o.paymentDelivery === 'in-app') return o.payment === 'agent' ? 'payment details shown in customer demo' : 'owner follow-up shown in customer demo';
    if (o.paymentDelivery === 'whatsapp') return o.payment === 'agent' ? 'payment details sent by WhatsApp' : 'owner follow-up sent by WhatsApp';
    if (o.paymentDelivery === 'not-delivered') return 'customer was offline; details not delivered';
    return o.payment === 'agent' ? 'payment details pending delivery' : 'owner follow-up pending delivery';
  };
  return (
    <section className="panel">
      <h3>{t('Bookings')}<span className="count">{orders.filter((o) => o.status === 'pending').length} {t('to approve')}</span></h3>
      {!sorted.length && <p className="muted">{t('No bookings yet.')}</p>}
      <ul className="list">
        {sorted.map((o) => (
          <li key={o.id} className={flash[o.id] ? 'flash' : ''}>
            <div className="li-top">
              <b>{o.id}</b>
              <span className={`chip ${o.status === 'approved' ? 'ok' : o.status === 'rejected' ? 'bad' : 'warn'}`}>{t(o.status === 'pending' ? 'Pending owner approval' : o.status)}</span>
              <small>{time(o.ts)}</small>
              {o.phone && <a href={`tel:${o.phone}`}>{o.phone}</a>}
            </div>
            <p>{o.callerName}: {o.items[0].qty} × {o.items[0].name}, <b>{rupees(o.total)}</b><br />
              <small>{o.locality} · {o.delivery.date} · {o.delivery.slotLabel}{o.payment ? ` · ${t(paymentLabel(o))}` : ''}</small></p>
            {messages.filter((m) => m.callId === o.callId && ['payment', 'followup'].includes(m.kind)).map((m) => (
              <div key={m.id}><MessageStatus m={m} /><pre className="wa-text">{m.text}</pre></div>
            ))}
            {o.status === 'pending' && <Decide order={o} t={t} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
