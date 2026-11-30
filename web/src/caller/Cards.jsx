import { rupees } from '../lib/langs.js';

const ICON = { sofa: '🛋️', bed: '🛏️', wardrobe: '🚪', table: '🪑', chair: '💺', recliner: '🪑' };

export function ProductCard({ product: p }) {
  const out = p.stock <= 0;
  return (
    <div className="card product">
      <div className="photo" style={{ background: `linear-gradient(135deg, ${p.photo}, ${p.photo}99)` }} aria-label="placeholder photo">
        <span>{ICON[p.category] || '📦'}</span>
      </div>
      <div className="pbody">
        <div className="pname">{p.name}</div>
        <div className="pprice">{rupees(p.price)}</div>
        <span className={`chip ${out ? 'bad' : p.stock <= 1 ? 'warn' : 'ok'}`}>{out ? 'Out of stock' : `${p.stock} in stock`}</span>
      </div>
    </div>
  );
}

export function ReadbackCard({ c }) {
  return (
    <div className="card summary">
      <div className="ctitle">Please confirm</div>
      <dl>
        <dt>Item</dt><dd>{c.qty} × {c.product.name}</dd>
        <dt>Price</dt><dd>{rupees(c.price)}</dd>
        <dt>Delivery</dt><dd>{c.delivery ? rupees(c.delivery) : 'Free'} · {c.locality}</dd>
        <dt>Slot</dt><dd>{c.slot}</dd>
        <dt>Name</dt><dd>{c.name}</dd>
        <dt>Total</dt><dd><b>{rupees(c.total)}</b></dd>
      </dl>
    </div>
  );
}

export function OrderCard({ order: o }) {
  const status = { pending: 'Pending owner approval', approved: 'Approved', rejected: 'Not confirmed' }[o.status];
  return (
    <div className="card summary order">
      <div className="ctitle">Order {o.id} <span className="chip warn">{status}</span></div>
      <dl>
        <dt>Item</dt><dd>{o.items[0].qty} × {o.productName}</dd>
        <dt>Deliver to</dt><dd>{o.locality}</dd>
        <dt>Slot</dt><dd>{o.slotText}</dd>
        <dt>Name</dt><dd>{o.callerName}</dd>
        <dt>Total</dt><dd><b>{rupees(o.total)}</b> {o.delivery.charge ? `(incl. ${rupees(o.delivery.charge)} delivery)` : '(free delivery)'}</dd>
      </dl>
    </div>
  );
}

export function PaymentCard({ payment: p }) {
  return (
    <div className="card summary payment-card">
      <div className="ctitle">Payment details · demo only</div>
      <p>{p.text}</p>
      {p.image && <img src={p.image} alt="Sample QR code; not a payment QR" />}
      <small>This sample QR cannot accept payments.</small>
    </div>
  );
}

export function WhatsAppPreview({ messages }) {
  return (
    <div className="wa">
      <div className="wa-head">
        <span className="wa-avatar">SF</span>
        <div><b>Sharma Furniture</b><small>WhatsApp preview</small></div>
      </div>
      <div className="wa-body">
        {messages.map((m) => (
          <div key={m.id} className="wa-bubble">
            {m.image && <img src={m.image} alt={m.kind === 'payment' ? 'Sample QR, not payable' : 'Product'} />}
            {m.text.split('\n').map((l, i) => <div key={i}>{l || ' '}</div>)}
            <span className="wa-time">{new Date(m.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · {m.status}</span>
            {m.error && <small className="warn-text">{m.error}</small>}
          </div>
        ))}
      </div>
    </div>
  );
}
