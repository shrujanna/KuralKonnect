import { useEffect, useRef, useState } from 'react';
import { connect, api } from '../lib/ws.js';
import { openMic, createPlayer } from '../lib/audio.js';
import { badge } from '../lib/langs.js';
import { useCustomerPhone, normPhone } from './useCustomerPhone.js';
import IncomingCall from './IncomingCall.jsx';
import { ProductCard, ReadbackCard, OrderCard, WhatsAppPreview } from './Cards.jsx';

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function Turn({ t }) {
  const agent = t.who === 'agent';
  const sentences = !agent && t.sentences?.length > 1 && !t.noise ? t.sentences : null;
  return (
    <div className={`turn ${agent ? 'agent' : 'caller'} ${t.noise ? 'noise' : ''}`}>
      <div className="bubble">
        {sentences
          ? sentences.map((s, i) => (
              <div key={i} className="sent">
                {s.text} {s.langs?.length ? <span className="lang">{badge(s.langs)}</span> : null}
              </div>
            ))
          : <>{t.text}</>}
        {!sentences && (t.langMix?.length ? <span className="lang">{badge(t.langMix)}</span> : null)}
        {t.noise && <span className="lang warn">unclear audio</span>}
      </div>
    </div>
  );
}

export default function CallerScreen() {
  const [phase, setPhase] = useState('idle'); // idle | connecting | active | ended
  const [items, setItems] = useState([]);
  const [secs, setSecs] = useState(0);
  const [noise, setNoise] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [level, setLevel] = useState(0);
  const [micOk, setMicOk] = useState(true);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [providers, setProviders] = useState(null);
  const [endStatus, setEndStatus] = useState(null);

  const ws = useRef(null); const mic = useRef(null); const player = useRef(null);
  const callId = useRef(null); const closing = useRef(false); const scroller = useRef(null); const lastTyping = useRef(0);
  const customer = useCustomerPhone();

  useEffect(() => () => cleanup(), []);
  useEffect(() => {
    if (phase !== 'active') return undefined;
    const id = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }, [items, thinking]);

  function cleanup() {
    player.current?.stop(); mic.current?.close(); ws.current?.close();
    mic.current = null; ws.current = null; player.current = null;
  }

  const activity = (kind) => ws.current?.send({ type: 'caller.activity', kind });

  async function startCall() {
    const phone = customer.register();
    if (!phone) { setError('Enter a valid WhatsApp number, for example 98765 43210.'); return; }
    callId.current = null;
    setError(''); setItems([]); setSecs(0); setPhase('connecting'); setEndStatus(null); closing.current = false;
    let settings = null;
    let mockStt = false;
    try { const state = await api('/state'); settings = state.settings; mockStt = state.providers.stt === 'mock'; } catch { /* server down handled below */ }
    const noiseOn = settings?.noiseDefault || noise;
    setNoise(noiseOn);

    player.current = createPlayer({
      onStart: () => { setSpeaking(true); mic.current?.setListening(false); },
      onIdle: () => {
        setSpeaking(false);
        setTimeout(() => mic.current?.setListening(true), 350); // let the room tail die before listening again
        ws.current?.send({ type: 'agent.done' });
        if (closing.current) setTimeout(() => ws.current?.send({ type: 'call.end' }), 600);
      },
    });

    // Without speech-to-text every sound would count as "unclear audio", so keep the mic off.
    if (mockStt) setMicOk(false);
    else try {
      mic.current = await openMic({
        noise: noiseOn,
        onLevel: setLevel,
        onSpeechStart: () => activity('speaking'),
        onDiscard: () => activity('idle'),
        onUtterance: async (blob) => {
          if (!callId.current) return;
          setThinking(true);
          const fd = new FormData();
          fd.append('audio', blob, 'utterance.webm');
          fd.append('mime', blob.type);
          try { await fetch(`/api/calls/${callId.current}/utterance`, { method: 'POST', body: fd }); } catch { setThinking(false); }
        },
      });
      setMicOk(true);
    } catch {
      setMicOk(false); // mic blocked or unavailable: typing still works
    }

    ws.current = connect('/ws?role=caller', {
      onOpen: () => ws.current.send({ type: 'call.start', phone, startLang: settings?.startLang, noise: noiseOn }),
      onClose: () => setPhase((p) => (p === 'active' || p === 'connecting' ? 'ended' : p)),
      onMessage: (m) => {
        const p = m.payload;
        if (m.type === 'call.started') { callId.current = p.callId; setProviders(p.providers); setPhase('active'); }
        else if (m.type === 'turn') { setItems((x) => [...x, { type: 'turn', t: p, k: p.id }]); if (p.who === 'agent') setThinking(false); }
        else if (m.type === 'agent.audio') player.current?.push({ audio: p.audio, speech: p.speech, lang: p.lang });
        else if (m.type === 'card' && p.kind !== 'message') setItems((x) => [...x, { type: 'card', c: p, k: `${Date.now()}${Math.random()}` }]);
        else if (m.type === 'call.closing') closing.current = true;
        else if (m.type === 'call.ended') { setEndStatus(p); setPhase('ended'); mic.current?.close(); mic.current = null; setThinking(false); }
        else if (m.type === 'error') { setError(p.message); setThinking(false); if (!callId.current) { cleanup(); setPhase('idle'); } }
      },
    });
  }

  function endCall() { ws.current?.send({ type: 'call.end' }); player.current?.stop(); }

  async function sendText(e) {
    e.preventDefault();
    const v = text.trim();
    if (!v || !callId.current) return;
    setText(''); setThinking(true);
    await fetch(`/api/calls/${callId.current}/text`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: v }) });
  }

  function toggleNoise() {
    const on = !noise;
    setNoise(on); mic.current?.setNoise(on);
    ws.current?.send({ type: 'noise.toggle', on });
  }

  const active = phase === 'active';

  return (
    <div className="phone-wrap">
      <div className="phone">
        {customer.incoming && phase !== 'active' && <IncomingCall call={customer.incoming} onAnswer={customer.answer} onDecline={customer.decline} onClose={customer.dismiss} />}
        <header className="phone-head">
          <div>
            <div className="shopname">Sharma Furniture</div>
            <small>Indiranagar, Bengaluru</small>
          </div>
          {active && <div className="timer" aria-label="call timer"><span className="dot" /> {fmt(secs)}</div>}
        </header>

        {phase === 'idle' || phase === 'connecting' ? (
          <div className="dial">
            <div className="dial-art">📞</div>
            <p>Speak in any language: Hindi, Kannada, Tamil, Telugu, Bengali, Malayalam, Marathi, Gujarati, Punjabi, Odia or English. Mixing is fine.</p>
            <label className="phone-field">Your WhatsApp number
              <input type="tel" inputMode="tel" autoComplete="tel" value={customer.input} onChange={(e) => customer.setInput(e.target.value)} onBlur={() => customer.register()} placeholder="98765 43210" />
            </label>
            <small className="hint">We'll send your call details and requested updates to this WhatsApp number.</small>
            <button className="call-btn" onClick={startCall} disabled={phase === 'connecting'}>
              {phase === 'connecting' ? 'Connecting…' : 'Call Sharma Furniture'}
            </button>
            <label className="toggle"><input type="checkbox" checked={noise} onChange={(e) => setNoise(e.target.checked)} /> Simulate shop noise</label>
            <small className="hint">Use headphones to avoid echo. Allow the microphone when asked.</small>
            {error && <div className="err">{error}</div>}
            {normPhone(customer.input) && <small className="hint">Keep this screen open to receive a callback.</small>}
            {customer.messages.length > 0 && <WhatsAppPreview messages={customer.messages} />}
          </div>
        ) : (
          <>
            <div className="transcript" ref={scroller}>
              {items.map((it) => {
                if (it.type === 'turn') return <Turn key={it.k} t={it.t} />;
                const c = it.c;
                if (c.kind === 'product') return <ProductCard key={it.k} product={c.product} />;
                if (c.kind === 'readback') return <ReadbackCard key={it.k} c={c} />;
                if (c.kind === 'order') return <OrderCard key={it.k} order={c.order} />;
                return null;
              })}
              {phase === 'active' && customer.messages.length > 0 && <WhatsAppPreview messages={customer.messages} />}
              {thinking && <div className="turn agent"><div className="bubble typing"><i /><i /><i /></div></div>}
              {phase === 'ended' && (
                <div className="ended">
                  Call ended · {fmt(secs)}{endStatus?.status === 'dropped' ? ' · line was silent' : ''}
                  <small>Your call details go to {normPhone(customer.input)} on WhatsApp.</small>
                  {customer.messages.length > 0 && <WhatsAppPreview messages={customer.messages} />}
                </div>
              )}
            </div>

            {active && (
              <div className="controls">
                <div className="status">
                  {speaking ? <span className="pill speak">Agent speaking…</span>
                    : micOk ? <span className="pill listen">Listening <span className="meter"><b style={{ width: `${Math.min(100, level * 900)}%` }} /></span></span>
                    : <span className="pill warn">{providers?.stt === 'mock' ? 'Typing mode (no speech key)' : 'Mic unavailable, type below'}</span>}
                  <label className="toggle small"><input type="checkbox" checked={noise} onChange={toggleNoise} /> Simulate noise</label>
                </div>
                <form className="typebox" onSubmit={sendText}>
                  <input value={text} onChange={(e) => {
                    setText(e.target.value);
                    if (Date.now() - lastTyping.current > 1000) { lastTyping.current = Date.now(); activity('typing'); }
                  }} placeholder="…or type what you'd say" aria-label="type instead of speaking" />
                  <button type="submit" disabled={!text.trim()}>Send</button>
                </form>
                <button className="end-btn" onClick={endCall}>End call</button>
                {providers && <small className="hint">{providers.stt} · {providers.llm}</small>}
              </div>
            )}
            {phase === 'ended' && (
              <div className="controls"><button className="call-btn" onClick={() => { cleanup(); setPhase('idle'); }}>Call again</button></div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
