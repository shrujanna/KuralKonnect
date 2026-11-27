import { useRef, useState } from 'react';
import { api } from '../lib/ws.js';
import { LANG_OPTIONS, badge, rupees } from '../lib/langs.js';
import { openMic } from '../lib/audio.js';
import { useOwner } from './useOwner.js';

const time = (ts) => new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const dur = (c) => (c.endedAt ? `${Math.max(1, Math.round((c.endedAt - c.startedAt) / 1000))}s` : 'live');

function Panel({ title, count, children, className = '' }) {
  return (
    <section className={`panel ${className}`}>
      <h3>{title}{count !== undefined && <span className="count">{count}</span>}</h3>
      {children}
    </section>
  );
}

/** Hold-to-speak: records while pressed, then sends to the server for change extraction. */
function HoldToSpeak({ onChange }) {
  const [state, setState] = useState('idle'); // idle | recording | working
  const [err, setErr] = useState('');
  const mic = useRef(null); const chunks = useRef(null);

  async function down(e) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setErr('');
    try {
      mic.current = await openMic({
        vad: false,
        onUtterance: async (blob) => {
          setState('working');
          const fd = new FormData(); fd.append('audio', blob, 'owner.webm');
          try {
            const r = await fetch('/api/owner/voice', { method: 'POST', body: fd }).then((x) => x.json());
            if (r.error) setErr(r.message); else onChange?.(r);
          } catch { setErr('Could not reach the server.'); }
          setState('idle');
        },
      });
      mic.current.startManual();
      setState('recording');
    } catch { setErr('Microphone unavailable. Use the text box.'); setState('idle'); }
  }
  function up() {
    if (!mic.current) return;
    mic.current.stopManual();
    setTimeout(() => { mic.current?.close(); mic.current = null; }, 400);
    if (state === 'recording') setState('working');
  }

  return (
    <div className="hold">
      <button
        className={`mic ${state}`}
        onPointerDown={down} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => state === 'recording' && up()}
        aria-label="Hold to speak a stock update"
      >
        {state === 'recording' ? '● Recording…' : state === 'working' ? 'Understanding…' : '🎤 Hold to speak'}
      </button>
      {err && <small className="err-text">{err}</small>}
    </div>
  );
}

function TextUpdate({ onChange }) {
  const [v, setV] = useState('');
  return (
    <form className="typebox owner-type" onSubmit={async (e) => { e.preventDefault(); if (!v.trim()) return; const r = await api('/owner/text', { method: 'POST', body: { text: v } }); setV(''); onChange?.(r); }}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder='…or type: "Grey sofa sold out, naye recliners aaye hain, 24,000 rupaye"' />
      <button disabled={!v.trim()}>Understand</button>
    </form>
  );
}

function ChangeCard({ c, onDone }) {
  const [busy, setBusy] = useState(false);
  const act = async (what) => { setBusy(true); await api(`/owner/changes/${c.id}/${what}`, { method: 'POST' }); setBusy(false); onDone?.(c.id); };
  return (
    <div className="change-card" role="group" aria-label="Understood changes">
      <div className="ctitle">I understood these changes</div>
      <div className="said">“{c.transcript}”</div>
      {c.items.length ? (
        <ul className="diff">
          {c.items.map((it, i) => (
            <li key={i}>
              <b>{it.name}</b>{' '}
              {it.field === 'stock' ? <>stock <s>{it.from}</s> → <b>{it.to}</b></> : <>price <s>{rupees(it.from)}</s> → <b>{rupees(it.to)}</b></>}
            </li>
          ))}
        </ul>
      ) : <p className="muted">No inventory changes found.</p>}
      {c.unclear?.length > 0 && <p className="warn-text">Didn't understand: {c.unclear.map((u) => `"${u}"`).join(', ')}</p>}
      <div className="actions">
        <button className="primary" disabled={busy || !c.items.length} onClick={() => act('confirm')}>Confirm</button>
        <button disabled={busy} onClick={() => act('cancel')}>Cancel</button>
      </div>
    </div>
  );
}

export default function OwnerScreen() {
  const { data, live, flash } = useOwner();
  const [open, setOpen] = useState(null);
  const [localChange, setLocalChange] = useState([]);
  if (!data) return <div className="page"><p>Loading…</p></div>;

  const ownerLang = data.settings.ownerLang;
  const changeLang = (lang) => api('/settings', { method: 'PUT', body: { ownerLang: lang } });
  const openNeeds = data.needsYou.filter((n) => n.status === 'open');
  const pending = [...data.pendingChanges, ...localChange.filter((c) => !data.pendingChanges.find((p) => p.id === c.id))];
  const dropLocal = (id) => setLocalChange((l) => l.filter((c) => c.id !== id));
  const callOne = (c) => c.summaries?.[ownerLang] || c.oneLine || (c.status === 'active' ? 'Call in progress…' : '—');
  const unmet = data.demand?.unmet || [];

  return (
    <div className="page owner">
      <header className="owner-head">
        <div>
          <h1>{data.shop.name}</h1>
          <span className="muted">{data.shop.area}, {data.shop.city}</span>
          <span className={`chip ${live ? 'ok' : 'bad'}`}>{live ? '● live' : 'reconnecting…'}</span>
        </div>
        <div className="owner-tools">
          <label className="inline">Summary language
            <select value={ownerLang} onChange={(e) => changeLang(e.target.value)}>
              {LANG_OPTIONS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </label>
          <HoldToSpeak onChange={(c) => setLocalChange((l) => [c, ...l])} />
        </div>
      </header>
      <TextUpdate onChange={(c) => !c.error && setLocalChange((l) => [c, ...l])} />

      {pending.map((c) => <ChangeCard key={c.id} c={c} onDone={dropLocal} />)}

      <div className="grid">
        <Panel title="Needs you" count={openNeeds.length} className={openNeeds.length ? 'attn' : ''}>
          {openNeeds.length === 0 && <p className="muted">Nothing waiting. 🎉</p>}
          <ul className="list">
            {openNeeds.map((n) => (
              <li key={n.id} className={flash[n.id] ? 'flash' : ''}>
                <div className="li-top">
                  <span className={`chip ${n.type === 'approval' ? 'warn' : 'bad'}`}>{{ approval: 'Approve order', handoff: 'Callback', question: 'Question', audio: 'Bad audio', dropped: 'Dropped call' }[n.type] || n.type}</span>
                  <small>{time(n.ts)}</small>
                </div>
                <p>{n.summaries?.[ownerLang] || n.reason}</p>
                <div className="actions">
                  {n.type === 'approval' && n.orderId && <>
                    <button className="primary sm" onClick={() => api(`/orders/${n.orderId}/approve`, { method: 'POST' })}>Approve</button>
                    <button className="sm" onClick={() => api(`/orders/${n.orderId}/reject`, { method: 'POST' })}>Reject</button>
                  </>}
                  {n.type !== 'approval' && <button className="sm" onClick={() => api(`/needs-you/${n.id}/done`, { method: 'POST' })}>Mark done</button>}
                </div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Call log" count={data.calls.length}>
          {data.calls.length === 0 && <p className="muted">No calls yet. Open the Caller screen and call the shop.</p>}
          <ul className="list">
            {data.calls.map((c) => (
              <li key={c.id} className={`${flash[c.id] ? 'flash' : ''} clickable`} onClick={() => setOpen(open === c.id ? null : c.id)}>
                <div className="li-top">
                  <b>{time(c.startedAt)}</b>
                  <span className={`chip ${c.status === 'active' ? 'ok' : c.status === 'dropped' ? 'bad' : c.status === 'handoff' ? 'warn' : ''}`}>{c.status}</span>
                  <small>{badge([c.mainLang])} · {dur(c)}</small>
                  {c.summarySent && <span className="chip ok">Summary sent</span>}
                  {c.noise && <span className="chip">noisy</span>}
                </div>
                <p>{callOne(c)}</p>
                {open === c.id && (
                  <div className="mini-transcript">
                    {c.turns.map((t) => <div key={t.id} className={t.who}><b>{t.who === 'agent' ? 'Agent' : 'Caller'}:</b> {t.text} <small>{badge(t.langMix)}</small></div>)}
                    {c.flags.length > 0 && <small className="warn-text">Flags: {c.flags.join('; ')}</small>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Orders" count={data.orders.length} className="wide">
          {data.orders.length === 0 ? <p className="muted">No orders yet.</p> : (
            <table>
              <thead><tr><th>Order</th><th>Customer</th><th>Item</th><th>Deliver</th><th>Total</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.orders.map((o) => (
                  <tr key={o.id} className={flash[o.id] ? 'flash' : ''}>
                    <td>{o.id}</td><td>{o.callerName}</td>
                    <td>{o.items[0].qty} × {o.items[0].name}</td>
                    <td>{o.locality}<br /><small>{o.delivery.date} · {o.delivery.slotLabel}</small></td>
                    <td>{rupees(o.total)}</td>
                    <td><span className={`chip ${o.status === 'approved' ? 'ok' : o.status === 'rejected' ? 'bad' : 'warn'}`}>{o.status === 'pending' ? 'Pending owner approval' : o.status}</span></td>
                    <td className="nowrap">{o.status === 'pending' && <>
                      <button className="primary sm" onClick={() => api(`/orders/${o.id}/approve`, { method: 'POST' })}>Approve</button>{' '}
                      <button className="sm" onClick={() => api(`/orders/${o.id}/reject`, { method: 'POST' })}>Reject</button></>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {data.messages.length > 0 && (
            <details className="msgs"><summary>WhatsApp messages sent / queued ({data.messages.length}, simulated)</summary>
              {data.messages.map((m) => <div key={m.id} className="msg"><span className={`chip ${m.kind === 'followup' ? 'warn' : 'ok'}`}>{m.kind}</span> <pre>{m.text}</pre></div>)}
            </details>
          )}
        </Panel>

        <Panel title="Inventory" count={data.products.length} className="wide">
          <table>
            <thead><tr><th>Product</th><th>Category</th><th>Colour</th><th>Size</th><th>Price</th><th>Stock</th></tr></thead>
            <tbody>
              {data.products.map((p) => (
                <tr key={p.id} className={flash[p.id] ? 'flash' : ''}>
                  <td><span className="sw" style={{ background: p.photo }} /> {p.name}</td>
                  <td>{p.category}</td><td>{p.colour}</td><td><small>{p.size}</small></td>
                  <td>{rupees(p.price)}</td>
                  <td><span className={`chip ${p.available <= 0 ? 'bad' : p.available <= 1 ? 'warn' : 'ok'}`}>{p.available}</span>{p.reserved > 0 && <small> ({p.reserved} reserved)</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="Asked for, but couldn't get (7 days)" className="wide demand">
          {unmet.length === 0 ? <p className="muted">No unmet requests yet.</p> : (
            <ul className="bars">
              {unmet.map((u) => (
                <li key={u.label}>
                  <span className="bl">{u.unmet} caller{u.unmet > 1 ? 's' : ''} asked for a <b>{u.label}</b></span>
                  <span className="bar"><i style={{ width: `${(u.unmet / unmet[0].unmet) * 100}%` }} /></span>
                </li>
              ))}
            </ul>
          )}
          <small className="muted">Seeded with sample history; live calls add to it. Restock what people actually ask for.</small>
        </Panel>
      </div>
    </div>
  );
}
