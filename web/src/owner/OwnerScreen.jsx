import { useRef, useState } from 'react';
import { api } from '../lib/ws.js';
import { LANG_OPTIONS, rupees } from '../lib/langs.js';
import { openMic } from '../lib/audio.js';
import { useOwner } from './useOwner.js';
import Questions from './Questions.jsx';
import Bookings from './Bookings.jsx';
import Summaries from './Summaries.jsx';
import ShopDetails from './ShopDetails.jsx';

function Panel({ title, count, children, className = '' }) {
  return (
    <section className={`panel ${className}`}>
      <h3>{title}{count !== undefined && <span className="count">{count}</span>}</h3>
      {children}
    </section>
  );
}

/** Hold-to-speak: records while pressed, then sends to the server for change extraction. */
function HoldToSpeak({ onChange, enabled }) {
  const [state, setState] = useState('idle'); // idle | recording | working
  const [err, setErr] = useState('');
  const mic = useRef(null); const held = useRef(false); const opening = useRef(false);

  async function down(e) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (opening.current || mic.current || state === 'working') return;
    held.current = true; opening.current = true;
    setErr('');
    try {
      const opened = await openMic({
        vad: false,
        onDiscard: () => { setState('idle'); setErr('Too short. Hold the button while you speak.'); },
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
      // Released while the mic was still opening (e.g. permission prompt): don't start recording.
      if (!held.current) {
        opened.close(); setErr('Mic is ready. Hold the button and speak.');
      } else {
        mic.current = opened;
        opened.startManual();
        setState('recording');
      }
    } catch { setErr('Microphone unavailable. Use the text box.'); setState('idle'); }
    opening.current = false;
  }
  function up() {
    held.current = false;
    const m = mic.current;
    if (!m) return;
    mic.current = null;
    setState('working');
    m.stopManual();
    setTimeout(() => m.close(), 400);
  }

  return (
    <div className="hold">
      <button
        className={`mic ${state}`} disabled={!enabled}
        onPointerDown={down} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => state === 'recording' && up()}
        aria-label="Hold to speak a stock update"
      >
        {state === 'recording' ? '● Recording…' : state === 'working' ? 'Understanding…' : '🎤 Hold to speak'}
      </button>
      {!enabled && <small className="muted">Voice needs a Sarvam key.</small>}
      {err && <small className="err-text">{err}</small>}
    </div>
  );
}

function TextUpdate({ onChange }) {
  const [v, setV] = useState('');
  return (
    <form className="typebox owner-type" onSubmit={async (e) => { e.preventDefault(); if (!v.trim()) return; const r = await api('/owner/text', { method: 'POST', body: { text: v } }); setV(''); onChange?.(r); }}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder='…or type: "Grey sofa sold out" or "blue sofa 5 December ko aayega"' />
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
              {it.field === 'restock' ? <>back in stock <s>{it.from || 'not set'}</s> → <b>{it.to}</b></> : it.field === 'stock' ? <>stock <s>{it.from}</s> → <b>{it.to}</b></> : <>price <s>{rupees(it.from)}</s> → <b>{rupees(it.to)}</b></>}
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

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD

function Inventory({ products, flash }) {
  return (
    <section className="panel">
      <h3>Inventory<span className="count">{products.length}</span></h3>
      <div className="scroll-x">
        <table>
          <thead><tr><th>Product</th><th>Category</th><th>Colour</th><th>Size</th><th>Price</th><th>Stock</th><th>Back in stock on</th></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className={flash[p.id] ? 'flash' : ''}>
                <td><span className="sw" style={{ background: p.photo }} /> {p.name}</td>
                <td>{p.category}</td><td>{p.colour}</td><td><small>{p.size}</small></td>
                <td>{rupees(p.price)}</td>
                <td><span className={`chip ${p.available <= 0 ? 'bad' : p.available <= 1 ? 'warn' : 'ok'}`}>{p.available}</span>{p.reserved > 0 && <small> ({p.reserved} reserved)</small>}</td>
                <td>{p.available <= 0 && (
                  <input type="date" min={today()} value={p.restockDate || ''} aria-label={`restock date for ${p.name}`}
                    onChange={(e) => api(`/inventory/${p.id}/restock`, { method: 'PUT', body: { date: e.target.value || null } }).catch(() => {})} />
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Demand({ unmet }) {
  return (
    <Panel title="Asked for, but couldn't get (7 days)" className="demand">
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
  );
}

export default function OwnerScreen() {
  const { data, live, flash } = useOwner();
  const [tab, setTab] = useState('questions');
  const [localChange, setLocalChange] = useState([]);
  if (!data) return <div className="page"><p>Loading…</p></div>;

  const ownerLang = data.settings.ownerLang;
  const voiceOn = data.providers.stt !== 'mock';
  const changeLang = (lang) => api('/settings', { method: 'PUT', body: { ownerLang: lang } });
  const pending = [...data.pendingChanges, ...localChange.filter((c) => !data.pendingChanges.find((p) => p.id === c.id))];
  const dropLocal = (id) => setLocalChange((l) => l.filter((c) => c.id !== id));
  const tabs = [
    ['questions', 'Questions', data.needsYou.filter((n) => n.status === 'open' && n.type !== 'approval').length],
    ['bookings', 'Bookings', data.orders.filter((o) => o.status === 'pending').length],
    ['summaries', 'Summaries', data.calls.length],
    ['shop', 'Shop details', data.shopNotes.length],
    ['inventory', 'Inventory', null],
    ['demand', 'Demand', null],
  ];

  return (
    <div className="page owner">
      <header className="owner-head">
        <div>
          <h1>{data.shop.name}</h1>
          <span className="muted">{data.shop.area}, {data.shop.city}</span>
          <span className={`chip ${live ? 'ok' : 'bad'}`}>{live ? '● live' : 'reconnecting…'}</span>
          <span className="chip">WhatsApp: {data.providers.whatsapp}</span>
        </div>
        <div className="owner-tools">
          <label className="inline">Summary language
            <select value={ownerLang} onChange={(e) => changeLang(e.target.value)}>
              {LANG_OPTIONS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </label>
          <HoldToSpeak enabled={voiceOn} onChange={(c) => setLocalChange((l) => [c, ...l])} />
        </div>
      </header>
      <TextUpdate onChange={(c) => !c.error && setLocalChange((l) => [c, ...l])} />

      {pending.map((c) => <ChangeCard key={c.id} c={c} onDone={dropLocal} />)}

      <nav className="tabs" aria-label="Owner inboxes">
        {tabs.map(([id, label, count]) => (
          <button key={id} type="button" className={tab === id ? 'on' : ''} aria-current={tab === id} onClick={() => setTab(id)}>
            {label}{count !== null && <span className="count">{count}</span>}
          </button>
        ))}
      </nav>

      {/* Inboxes stay mounted so a half-written reply or shop note survives switching tabs. */}
      <div hidden={tab !== 'questions'}><Questions needs={data.needsYou} calls={data.calls} voiceOn={voiceOn} flash={flash} /></div>
      <div hidden={tab !== 'bookings'}><Bookings orders={data.orders} messages={data.messages} flash={flash} /></div>
      <div hidden={tab !== 'summaries'}><Summaries calls={data.calls} messages={data.messages} ownerLang={ownerLang} flash={flash} /></div>
      <div hidden={tab !== 'shop'}><ShopDetails notes={data.shopNotes} voiceOn={voiceOn} /></div>
      {tab === 'inventory' && <Inventory products={data.products} flash={flash} />}
      {tab === 'demand' && <Demand unmet={data.demand?.unmet || []} />}
    </div>
  );
}
