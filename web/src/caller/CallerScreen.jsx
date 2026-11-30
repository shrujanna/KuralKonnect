import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { connect, api } from '../lib/ws.js';
import { openMic, createPlayer } from '../lib/audio.js';
import { badge } from '../lib/langs.js';
import { ProductCard, ReadbackCard, OrderCard, PaymentCard } from './Cards.jsx';

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function Turn({ t }) {
  const agent = t.who === 'agent';
  const sentences = !agent && t.sentences?.length > 1 && !t.noise ? t.sentences : null;
  return (
    <div className={`chat-bubble ${agent ? 'theirs' : 'mine'} ${t.noise ? 'turn-noise' : ''}`}>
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
  const agentBatch = useRef(false); const agentTurnFinished = useRef(false); const closeSent = useRef(false);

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
    callId.current = null;
    agentBatch.current = false; agentTurnFinished.current = false; closeSent.current = false;
    setError(''); setItems([]); setSecs(0); setPhase('connecting'); setEndStatus(null); closing.current = false;
    let settings = null;
    let mockStt = false;
    try { const state = await api('/state'); settings = state.settings; mockStt = state.providers.stt === 'mock'; } catch { /* server down handled below */ }
    const noiseOn = settings?.noiseDefault || noise;
    setNoise(noiseOn);

    player.current = createPlayer({
      onStart: () => { setSpeaking(true); mic.current?.setListening(false); },
      onIdle: () => {
        if (agentBatch.current) return;
        finishAgentTurn();
        maybeEndCall();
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
      onOpen: () => ws.current.send({ type: 'call.start', channel: 'call', simulated: true, startLang: settings?.callStartLang || settings?.startLang, noise: noiseOn }),
      onClose: () => setPhase((p) => (p === 'active' || p === 'connecting' ? 'ended' : p)),
      onMessage: (m) => {
        const p = m.payload;
        if (m.type === 'call.started') { callId.current = p.callId; setProviders(p.providers); setPhase('active'); }
        else if (m.type === 'turn') {
          setItems((x) => [...x, { type: 'turn', t: p, k: p.id }]);
          if (p.who === 'agent') {
            agentBatch.current = true;
            agentTurnFinished.current = false;
            mic.current?.setListening(false);
            setSpeaking(true);
            setThinking(false);
          }
        }
        else if (m.type === 'agent.audio') player.current?.push({ audio: p.audio, speech: p.speech, lang: p.lang });
        else if (m.type === 'agent.batch.done') {
          agentBatch.current = false;
          if (!player.current?.isBusy()) finishAgentTurn();
          maybeEndCall();
        }
        else if (m.type === 'card' && p.kind !== 'message') setItems((x) => [...x, { type: 'card', c: p, k: `${Date.now()}${Math.random()}` }]);
        else if (m.type === 'call.closing') {
          closing.current = true;
          finishAgentTurn();
          maybeEndCall();
        }
        else if (m.type === 'call.ended') { setEndStatus(p); setPhase('ended'); mic.current?.close(); mic.current = null; setThinking(false); }
        else if (m.type === 'error') { setError(p.message); setThinking(false); if (!callId.current) { cleanup(); setPhase('idle'); } }
      },
    });
  }

  function finishAgentTurn() {
    if (agentBatch.current || player.current?.isBusy() || agentTurnFinished.current) return;
    agentTurnFinished.current = true;
    setSpeaking(false);
    setTimeout(() => {
      if (!agentBatch.current && !player.current?.isBusy()) mic.current?.setListening(true);
    }, 650);
    ws.current?.send({ type: 'agent.done' });
    maybeEndCall();
  }

  function maybeEndCall() {
    if (!closing.current || agentBatch.current || player.current?.isBusy() || closeSent.current) return;
    closeSent.current = true;
    setTimeout(() => ws.current?.send({ type: 'call.end' }), 600);
  }

  function endCall() { ws.current?.send({ type: 'call.end' }); player.current?.stop(); }

  async function sendText(e) {
    e.preventDefault();
    if (speaking) return;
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
    <main className="messenger call-messenger">
      <header className="messenger-head">
        <Link to="/chat" className="chat-back" aria-label="Back to chat">‹</Link>
        <div className="chat-avatar">SF</div>
        <div className="chat-contact"><b>Sharma Furniture</b><small>Indiranagar, Bengaluru · simulated call</small></div>
        {active && <div className="call-live" aria-label="Call duration"><span className="dot" /> {fmt(secs)}</div>}
      </header>

        {phase === 'idle' || phase === 'connecting' ? (
          <section className="chat-thread call-welcome-thread">
            <div className="chat-date">VOICE CALL</div>
            <div className="chat-welcome">
              <b>{phase === 'connecting' ? 'Connecting…' : 'Talk with the shop'}</b>
              <span>Start a simulated browser call. Speak in Hindi, Kannada, Tamil, Telugu, Bengali, Malayalam, Marathi, Gujarati, Punjabi, Odia, or English.</span>
              <button className="start-call" onClick={startCall} disabled={phase === 'connecting'}>
                {phase === 'connecting' ? 'Connecting…' : '☎　Call Sharma Furniture'}
              </button>
              <small>No phone number is used. Allow microphone access when prompted.</small>
            </div>
            <label className="toggle"><input type="checkbox" checked={noise} onChange={(e) => setNoise(e.target.checked)} /> Simulate shop noise</label>
            {error && <div className="chat-error">{error}</div>}
          </section>
        ) : (
          <>
            <div className="chat-thread" ref={scroller}>
              <div className="chat-date">CALL TRANSCRIPT</div>
              {items.map((it) => {
                if (it.type === 'turn') return <Turn key={it.k} t={it.t} />;
                const c = it.c;
                if (c.kind === 'product') return <ProductCard key={it.k} product={c.product} />;
                if (c.kind === 'readback') return <ReadbackCard key={it.k} c={c} />;
                if (c.kind === 'order') return <OrderCard key={it.k} order={c.order} />;
                if (c.kind === 'payment') return <PaymentCard key={it.k} payment={c.payment} />;
                return null;
              })}
              {thinking && <div className="chat-bubble theirs typing-chat">Thinking…</div>}
              {phase === 'ended' && (
                <div className="chat-system">
                  Call ended · {fmt(secs)}{endStatus?.status === 'dropped' ? ' · line was silent' : ''}
                  · Call details stay in this demo.
                </div>
              )}
            </div>

            {active && (
              <>
                <div className="chat-options call-options">
                  {speaking ? <span className="pill speak">Agent speaking…</span>
                    : micOk ? <span className="pill listen">Listening <span className="meter"><b style={{ width: `${Math.min(100, level * 900)}%` }} /></span></span>
                    : <span className="pill warn">{providers?.stt === 'mock' ? 'Typing mode (no speech key)' : 'Mic unavailable, type below'}</span>}
                  <label className="toggle small"><input type="checkbox" checked={noise} onChange={toggleNoise} /> Simulate noise</label>
                </div>
                <form className="chat-compose" onSubmit={sendText}>
                  <input value={text} disabled={speaking} onChange={(e) => {
                    setText(e.target.value);
                    if (Date.now() - lastTyping.current > 1000) { lastTyping.current = Date.now(); activity('typing'); }
                  }} placeholder="…or type what you'd say" aria-label="type instead of speaking" />
                  <button className="chat-send" type="submit" disabled={!text.trim() || speaking} aria-label="Send">➤</button>
                </form>
                <button className="call-end" onClick={endCall}>End call</button>
              </>
            )}
            {phase === 'ended' && (
              <div className="call-ended-actions"><button className="start-call" onClick={() => { cleanup(); setPhase('idle'); }}>Call again</button></div>
            )}
          </>
        )}
    </main>
  );
}
