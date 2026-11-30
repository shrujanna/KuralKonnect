import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, authFetch, setToken } from '../lib/ws.js';
import { AddProduct, DeliveryAreas } from './AddStock.jsx';
import { LANG_OPTIONS, LANG_NATIVE_NAMES, rupees } from '../lib/langs.js';
import { openMic } from '../lib/audio.js';
import { VoiceButton } from './Voice.jsx';
import { useOwnerI18n } from './useOwnerI18n.js';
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
function HoldToSpeak({ onChange, enabled, t = (s) => s }) {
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
        onDiscard: () => { setState('idle'); setErr(t('Too short. Hold the button while you speak.')); },
        onUtterance: async (blob) => {
          setState('working');
          const fd = new FormData(); fd.append('audio', blob, 'owner.webm');
          try {
            const r = await authFetch('/api/owner/voice', { method: 'POST', body: fd }).then((x) => x.json());
            if (r.error) setErr(r.message); else onChange?.(r);
          } catch { setErr(t('Could not reach the server.')); }
          setState('idle');
        },
      });
      // Released while the mic was still opening (e.g. permission prompt): don't start recording.
      if (!held.current) {
        opened.close(); setErr(t('Mic is ready. Hold the button and speak.'));
      } else {
        mic.current = opened;
        opened.startManual();
        setState('recording');
      }
    } catch { setErr(t('Microphone unavailable. Use the text box.')); setState('idle'); }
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
        {state === 'recording' ? `● ${t('Recording…')}` : state === 'working' ? t('Understanding…') : `🎤 ${t('Hold to speak')}`}
      </button>
      {!enabled && <small className="muted">{t('Voice needs a Sarvam key.')}</small>}
      {err && <small className="err-text">{err}</small>}
    </div>
  );
}

function TextUpdate({ onChange, t = (s) => s }) {
  const [v, setV] = useState('');
  return (
    <form className="typebox owner-type" onSubmit={async (e) => { e.preventDefault(); if (!v.trim()) return; const r = await api('/owner/text', { method: 'POST', body: { text: v } }); setV(''); onChange?.(r); }}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={t('…or type: "Grey sofa sold out" or "blue sofa 5 December ko aayega"')} />
      <button disabled={!v.trim()}>{t('Understand')}</button>
    </form>
  );
}

function ChangeCard({ c, onDone, t = (s) => s }) {
  const [busy, setBusy] = useState(false);
  const act = async (what) => { setBusy(true); await api(`/owner/changes/${c.id}/${what}`, { method: 'POST' }); setBusy(false); onDone?.(c.id); };
  return (
    <div className="change-card" role="group" aria-label={t('Understood changes')}>
      <div className="ctitle">{t('I understood these changes')}</div>
      <div className="said">“{c.transcript}”</div>
      {c.items.length ? (
        <ul className="diff">
          {c.items.map((it, i) => (
            <li key={i}>
              <b>{it.name}</b>{' '}
              {it.field === 'restock' ? <>{t('back in stock')} <s>{it.from || t('not set')}</s> → <b>{it.to}</b></> : it.field === 'stock' ? <>{t('stock')} <s>{it.from}</s> → <b>{it.to}</b></> : <>{t('price')} <s>{rupees(it.from)}</s> → <b>{rupees(it.to)}</b></>}
            </li>
          ))}
        </ul>
      ) : <p className="muted">{t('No inventory changes found.')}</p>}
      {c.unclear?.length > 0 && <p className="warn-text">{t("Didn't understand:")} {c.unclear.map((u) => `"${u}"`).join(', ')}</p>}
      <div className="actions">
        <button className="primary" disabled={busy || !c.items.length} onClick={() => act('confirm')}>{t('Confirm')}</button>
        <button disabled={busy} onClick={() => act('cancel')}>{t('Cancel')}</button>
      </div>
    </div>
  );
}

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD

function Inventory({ products, flash, t = (s) => s }) {
  return (
    <section className="panel">
      <h3>{t('Inventory')}<span className="count">{products.length}</span></h3>
      <div className="scroll-x">
        <table>
          <thead><tr><th>{t('Product')}</th><th>{t('Category')}</th><th>{t('Colour')}</th><th>{t('Size')}</th><th>{t('Price')}</th><th>{t('Stock')}</th><th>{t('Back in stock on')}</th></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className={flash[p.id] ? 'flash' : ''}>
                <td><span className="sw" style={{ background: p.photo }} /> {p.name}</td>
                <td>{p.category}</td><td>{p.colour}</td><td><small>{p.size}</small></td>
                <td>{rupees(p.price)}</td>
                <td><span className={`chip ${p.available <= 0 ? 'bad' : p.available <= 1 ? 'warn' : 'ok'}`}>{p.available}</span>{p.reserved > 0 && <small> ({p.reserved} {t('reserved')})</small>}</td>
                <td>{p.available <= 0 && (
                  <input type="date" min={today()} value={p.restockDate || ''} aria-label={`restock date for ${p.name}`}
                    onChange={(e) => api(`/owner/inventory/${p.id}/restock`, { method: 'PUT', body: { date: e.target.value || null } }).catch(() => {})} />
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Demand({ unmet, t = (s) => s }) {
  return (
    <Panel title={t("Asked for, but couldn't get (7 days)")} className="demand">
      {unmet.length === 0 ? <p className="muted">{t('No unmet requests yet.')}</p> : (
        <ul className="bars">
          {unmet.map((u) => (
            <li key={u.label}>
              <span className="bl">{u.unmet} {t(u.unmet > 1 ? 'callers asked for a' : 'caller asked for a')} <b>{u.label}</b></span>
              <span className="bar"><i style={{ width: `${(u.unmet / unmet[0].unmet) * 100}%` }} /></span>
            </li>
          ))}
        </ul>
      )}
      <small className="muted">{t('Seeded with sample history; live calls add to it. Restock what people actually ask for.')}</small>
    </Panel>
  );
}

function Overview({ data, setTab, t }) {
  const openQuestions = data.needsYou.filter((n) => n.status === 'open' && n.type !== 'approval');
  const pendingOrders = data.orders.filter((o) => o.status === 'pending');
  const recentCalls = data.calls.slice(0, 4);
  return (
    <div className="owner-overview">
      <section className="overview-welcome">
        <div><span className="eyebrow">{t('Your shop today')}</span><h2>{t('A clear view of the day.')}</h2>
          <p>{t('Calls, customer requests and orders, together in one place.')}</p></div>
        <span className="welcome-mark" aria-hidden="true">க</span>
      </section>
      <div className="overview-stats">
        <button className="stat-card" onClick={() => setTab('questions')}><span>{t('Needs your reply')}</span><b>{openQuestions.length}</b><small>{t('Open customer requests')}</small></button>
        <button className="stat-card" onClick={() => setTab('bookings')}><span>{t('Bookings to review')}</span><b>{pendingOrders.length}</b><small>{t('Pending approval')}</small></button>
        <button className="stat-card" onClick={() => setTab('summaries')}><span>{t('Recent conversations')}</span><b>{data.calls.length}</b><small>{t('Call and chat summaries')}</small></button>
      </div>
      <section className="panel overview-recent">
        <div className="section-heading"><div><span className="eyebrow">{t('LATEST ACTIVITY')}</span><h3>{t('Recent conversations')}</h3></div>
          <button className="text-action" onClick={() => setTab('summaries')}>{t('View all')} <span aria-hidden="true">→</span></button></div>
        {!recentCalls.length ? <p className="muted">{t('No conversations yet.')}</p> : <ul className="overview-call-list">{recentCalls.map((call) => <li key={call.id}>
          <span className="activity-dot" aria-hidden="true"/><div><b>{call.callerName || call.phone || 'Customer conversation'}</b><p>{call.oneLine || t('Conversation summary available')}</p></div><span className="chip">{t(call.status || 'Complete')}</span>
        </li>)}</ul>}
      </section>
    </div>
  );
}

function VoiceCommands({ uiLang, setUiLang, tabs, setTab, t, voiceOn, onVoiceText }) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const recognition = useRef(null);
  const audioContext = useRef(null);
  const replySource = useRef(null);
  useEffect(() => () => {
    recognition.current?.stop();
    try { replySource.current?.stop(); } catch { /* already ended */ }
    audioContext.current?.close();
  }, []);
  function unlockReplyAudio() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    if (!audioContext.current || audioContext.current.state === 'closed') audioContext.current = new AudioContext();
    if (audioContext.current.state === 'suspended') audioContext.current.resume().catch(() => {});
  }
  function speakWithBrowserVoice(message, lang) {
    if (!('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) return;
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(message);
    utterance.lang = lang;
    const voices = window.speechSynthesis.getVoices();
    const prefix = lang.split('-')[0].toLowerCase();
    const voice = voices.find((v) => v.lang?.toLowerCase() === lang.toLowerCase())
      || voices.find((v) => v.lang?.toLowerCase().startsWith(`${prefix}-`));
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }
  async function respond(message, lang = uiLang, transcript = '') {
    setFeedback(message);
    setError('');
    let fallbackText = message;
    let fallbackLang = lang;
    try { replySource.current?.stop(); } catch { /* already ended */ }
    replySource.current = null;
    try {
      const response = await authFetch('/api/owner/speak', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: message, lang, ...(transcript ? { transcript } : {}) }),
      });
      const result = await response.json();
      const { audio } = result;
      fallbackText = result.text || message;
      fallbackLang = result.lang || lang;
      setFeedback(fallbackText);
      if (!response.ok || !audio?.audioBase64) throw new Error(result.error || 'ElevenLabs returned no audio. Check its API key and voice configuration.');
      const ctx = audioContext.current;
      if (!ctx) throw new Error('Tap the voice button once to enable audio playback, then try again.');
      if (ctx.state === 'suspended') await ctx.resume();
      const binary = window.atob(audio.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const decoded = await ctx.decodeAudioData(bytes.buffer);
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.connect(ctx.destination);
      source.onended = () => { if (replySource.current === source) replySource.current = null; };
      replySource.current = source;
      source.start();
    } catch (e) {
      // Keep talk-back available when ElevenLabs or audio decoding is unavailable.
      speakWithBrowserVoice(fallbackText, fallbackLang);
    }
  }
  function runCommand(raw, spokenLang = uiLang, languageDetected = false) {
    const text = String(raw || '').toLocaleLowerCase();
    setHeard(raw); setError(''); setFeedback('');
    const reply = (message) => languageDetected && spokenLang
      ? respond(message, spokenLang)
      : respond(message, uiLang, raw);
    const pendingBookings = Number(tabs.find(([id]) => id === 'bookings')?.[2] || 0);
    const openQuestions = Number(tabs.find(([id]) => id === 'questions')?.[2] || 0);
    if (/(anything|what|is there|do i have).*(have to do|need to do|waiting|pending|needs? attention|action)|have to do|anything.*to do/i.test(text)) {
      if (pendingBookings > 0) {
        setTab('bookings');
        const template = pendingBookings === 1 ? 'You have {count} booking waiting for approval.' : 'You have {count} bookings waiting for approval.';
        reply(t(template).replace('{count}', pendingBookings));
      } else if (openQuestions > 0) {
        setTab('questions');
        const template = openQuestions === 1 ? 'You have {count} customer question waiting for a reply.' : 'You have {count} customer questions waiting for a reply.';
        reply(t(template).replace('{count}', openQuestions));
      } else { setTab('overview'); reply(t("You're all caught up. Nothing needs your attention.")); }
      return;
    }
    if (/approv|approval|approve|pending booking|pending order/i.test(text)) {
      setTab('bookings');
      const message = pendingBookings === 0 ? t('There are no bookings pending approval.')
        : pendingBookings === 1 ? t('There is {count} booking pending approval. Opening Bookings.').replace('{count}', pendingBookings)
          : t('There are {count} bookings pending approval. Opening Bookings.').replace('{count}', pendingBookings);
      reply(message); return;
    }
    if (/unanswered question|pending question|question.*waiting|anything.*question|need.*reply/i.test(text)) {
      setTab('questions');
      const message = openQuestions === 0 ? t('There are no customer questions waiting.')
        : openQuestions === 1 ? t('There is {count} customer question waiting. Opening Questions.').replace('{count}', openQuestions)
          : t('There are {count} customer questions waiting. Opening Questions.').replace('{count}', openQuestions);
      reply(message); return;
    }
    const target = LANG_OPTIONS.find((l) => text.includes(l.name.toLocaleLowerCase()) || text.includes(LANG_NATIVE_NAMES[l.code]));
    if (target && /\bfull\s*ui\b/i.test(text)) { setUiLang(target.code); respond(`✓ ${LANG_NATIVE_NAMES[target.code]}`, target.code); return; }
    if (target && /\b(change|switch|set)\b/i.test(text) && /\b(ui|interface|language)\b/i.test(text)) { setUiLang(target.code); respond(`✓ ${LANG_NATIVE_NAMES[target.code]}`, target.code); return; }
    if (/(change|switch|set|interface|language|தமிழ்|हिंदी|भाषा|மொழி|ಭಾಷೆ|తెలుగు|ಭাষা)/i.test(text) && target) { setUiLang(target.code); return; }
    const aliases = {
      overview:['overview','home','dashboard','முகப்பு','होम'], questions:['questions','question','queries','வினாக்கள்','சवाल','ಪ್ರಶ್ನೆ'],
      bookings:['bookings','booking','orders','ஆர்டர்கள்','ஆர்டர்','आर्डर'], summaries:['summaries','summary','calls','சுருக்கம்','ಸಾರಾಂಶ','सारांश'],
      inventory:['inventory','stock','products','சரக்கு','பங்கு','स्टॉक'], shop:['shop details','shop info','store details','கடை விவரம்','दुकान जानकारी'],
      demand:['demand','unmet demand','விற்பனை தேவை','मांग'],
    };
    const found = tabs.find(([id, label]) => (aliases[id] || [label.toLowerCase()]).some((a) => text.includes(a.toLowerCase()) || text.includes(t(label).toLowerCase())));
    if (found) { setTab(found[0]); reply(`${t('Opening')} ${t(found[1])}`); return; }
    setError('');
    onVoiceText?.(raw, spokenLang, reply);
  }
  function toggle() {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) return;
    if (recognition.current) { recognition.current.stop(); return; }
    unlockReplyAudio();
    const r = new Speech(); recognition.current = r; r.lang = uiLang; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e) => runCommand(e.results?.[0]?.[0]?.transcript || '', uiLang);
    r.onerror = () => { setError(t('Could not understand that command.')); respond(t('Could not understand that command.')); };
    r.onend = () => { recognition.current = null; setListening(false); };
    setError(''); setHeard(''); setFeedback(''); setListening(true); r.start();
  }
  const NativeSpeech = window.SpeechRecognition || window.webkitSpeechRecognition;
  return <div className="voice-command-block">
    {NativeSpeech ? <button className={`voice-command ${listening ? 'listening' : ''}`} onClick={toggle} aria-pressed={listening}>
      <span aria-hidden="true">{listening ? '◼' : '🎙'}</span>{listening ? t('Listening…') : t('Speak to KuralKonnect')}
    </button> : <VoiceButton enabled={voiceOn} onStart={unlockReplyAudio} onText={(text, lang) => runCommand(text, lang, true)} label={`🎙 ${t('Speak to KuralKonnect')}`} />}
    <small className="voice-command-hint">{t('Navigate · stock · replies · shop details')}</small>
    {heard && <small className="voice-command-heard" aria-live="polite">{t('Heard:')} “{heard}”</small>}
    {feedback && <small className="voice-command-feedback" aria-live="polite">{feedback}</small>}
    {error && <small className="err-text" aria-live="polite">{error}</small>}
  </div>;
}

export default function OwnerScreen() {
  const { data, live, flash, refresh } = useOwner();
  const [tab, setTab] = useState('overview');
  const [localChange, setLocalChange] = useState([]);
  const [voiceDraft, setVoiceDraft] = useState(null);
  const [activeVoiceNeed, setActiveVoiceNeed] = useState(null);
  const { uiLang, setUiLang, t } = useOwnerI18n();
  if (!data) return <div className="page"><p>Loading…</p></div>;

  const ownerLang = data.settings.ownerLang;
  const voiceOn = data.providers.stt !== 'mock';
  const changeLang = (lang) => api('/owner/settings', { method: 'PUT', body: { ownerLang: lang } });
  const pending = [...data.pendingChanges, ...localChange.filter((c) => !data.pendingChanges.find((p) => p.id === c.id))];
  const dropLocal = (id) => setLocalChange((l) => l.filter((c) => c.id !== id));
  const tabs = [
    ['overview', 'Overview', null], ['questions', 'Questions', data.needsYou.filter((n) => n.status === 'open' && n.type !== 'approval').length],
    ['bookings', 'Bookings', data.orders.filter((o) => o.status === 'pending').length],
    ['summaries', 'Summaries', null], ['inventory', 'Inventory', null],
    ['shop', 'Shop details', null], ['demand', 'Demand', null],
  ];
  async function handleVoiceText(text, spokenLang, report) {
    const inventoryIntent = /\b(stock|price|restock|sold out|inventory|quantity|cost|available)\b|വില|സ്റ്റോക്ക്|कीमत|भंडार|ಬೆಲೆ|ದಾಸ್ತಾನು|ధర|నిల్వ|দাম|স্টক|கையிருப்பு|விலை|કિંમત|ਸਟਾਕ|ଦାମ/i.test(text);
    if (!inventoryIntent && tab === 'questions') {
      const openNeeds = data.needsYou.filter((n) => n.status === 'open' && n.type !== 'approval');
      const targetId = activeVoiceNeed || (openNeeds.length === 1 ? openNeeds[0].id : null);
      if (!targetId) { report(t('Click the answer field for the question first, then speak.')); return; }
      setVoiceDraft({ id: Date.now(), kind:'reply', needId:targetId, text, lang:spokenLang });
      report(t('Transcript added to the answer for review.')); return;
    }
    if (!inventoryIntent && tab === 'shop') {
      setVoiceDraft({ id: Date.now(), kind:'shop', text, lang:spokenLang });
      report(t('Transcript added to shop details for review.')); return;
    }
    report(t('Preparing inventory update for review…'));
    try {
      const change = await api('/owner/text', { method:'POST', body:{ text } });
      if (change.error) { report(change.message || t('Could not understand that update.')); return; }
      setLocalChange((items) => [change, ...items]);
      report(t('Inventory update is ready for review.'));
    } catch { report(t('Could not reach the server.')); }
  }

  return (
    <div className="owner-layout">
      <aside className="owner-sidebar">
        <Link to="/owner" className="owner-brand"><span className="brand-monogram">க</span><span>Kural<span>Konnect</span></span></Link>
        <div className="sidebar-shop"><small>{t('SHOP WORKSPACE')}</small><b>{data.shop.name}</b><span>{data.shop.area}, {data.shop.city}</span></div>
        <nav className="owner-menu" aria-label="Shop workspace">
          <small className="menu-label">{t('WORKSPACE')}</small>
          {tabs.map(([id, label, count]) => <button key={id} type="button" className={tab === id ? 'selected' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            <span className={`menu-glyph glyph-${id}`} aria-hidden="true">{{overview:'⌂',questions:'◌',bookings:'▤',summaries:'◷',inventory:'▦',shop:'▧',demand:'⌁'}[id]}</span>{t(label)}{count !== null && count > 0 && <span className="menu-count">{count}</span>}
          </button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="connection-state"><i className={live ? 'connected' : ''}/><span>{t(live ? 'Live connection' : 'Reconnecting…')}</span></div>
          <Link to={`/chat/${data.shop.id}`} target="_blank">{t('Chat demo')} <span>↗</span></Link><Link to={`/call/${data.shop.id}`} target="_blank">{t('Call demo')} <span>↗</span></Link><Link to="/setup">{t('Settings')} <span>⚙</span></Link>
          <button type="button" className="sm" onClick={() => { setToken(''); window.location.assign('/'); }}>{t('Sign out')}</button></div>
      </aside>
      <main className="owner-main">
      <header className="owner-head">
        <div>
          <h1>{t(tabs.find(([id]) => id === tab)?.[1] || data.shop.name)}</h1>
          <span className="muted">{data.shop.name} · {data.shop.area}, {data.shop.city}</span>
          <span className="chip">{t('WhatsApp')} · {data.providers.whatsapp}</span>
        </div>
        <div className="owner-tools">
          <label className="inline">{t('Summary language')}
            <select value={ownerLang} onChange={(e) => changeLang(e.target.value)}>
              {LANG_OPTIONS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </label>
          <VoiceCommands uiLang={uiLang} setUiLang={setUiLang} tabs={tabs} setTab={setTab} t={t} voiceOn={voiceOn} onVoiceText={handleVoiceText}/>
        </div>
      </header>
      <TextUpdate onChange={(c) => !c.error && setLocalChange((l) => [c, ...l])} t={t} />

      {pending.map((c) => <ChangeCard key={c.id} c={c} onDone={dropLocal} t={t} />)}

      {/* Inboxes stay mounted so a half-written reply or shop note survives switching tabs. */}
      {tab === 'overview' && data.products.length === 0 && <section className="panel"><h3>{t('Set up your shop')}</h3>
        <p>{t('Add your furniture and delivery areas so the agent can answer customers.')}</p>
        <button type="button" className="primary" onClick={() => setTab('inventory')}>{t('Add inventory')}</button></section>}
      {tab === 'overview' && <Overview data={data} setTab={setTab} t={t} />}
      <div hidden={tab !== 'questions'}><Questions needs={data.needsYou} calls={data.calls} voiceOn={voiceOn} flash={flash} t={t} voiceDraft={voiceDraft} onVoiceNeed={setActiveVoiceNeed}/></div>
      <div hidden={tab !== 'bookings'}><Bookings orders={data.orders} messages={data.messages} flash={flash} t={t} /></div>
      <div hidden={tab !== 'summaries'}><Summaries calls={data.calls} messages={data.messages} ownerLang={ownerLang} flash={flash} t={t} /></div>
      <div hidden={tab !== 'shop'}><ShopDetails notes={data.shopNotes} voiceOn={voiceOn} t={t} voiceDraft={voiceDraft} /></div>
      {tab === 'inventory' && <>
        <Inventory products={data.products} flash={flash} t={t} />
        <AddProduct categories={data.categories} count={data.products.length} refresh={refresh} t={t} />
        <DeliveryAreas localities={data.localities} refresh={refresh} t={t} />
      </>}
      {tab === 'demand' && <Demand unmet={data.demand?.unmet || []} t={t} />}
      </main>
    </div>
  );
}
