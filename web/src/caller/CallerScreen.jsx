import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { openConversation, api } from '../lib/ws.js';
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
  const silence = useRef([]); const promptSent = useRef(false); const settingsRef = useRef(null);
  const { shop: shopId } = useParams();
  const [info, setInfo] = useState(null);
  const shopName = info?.shop.name || 'Shop';
  useEffect(() => { api(`/shops/${shopId}`).then(setInfo).catch((e) => setError(e.message)); }, [shopId]);
  const callId = useRef(null); const closing = useRef(false); const scroller = useRef(null); const lastTyping = useRef(0);
  const agentBatch = useRef(false); const agentTurnFinished = useRef(false); const closeSent = useRef(false);

  useEffect(() => {
    const leave = () => ws.current?.endOnExit();
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); cleanup(); };
  }, []);
  useEffect(() => {
    if (phase !== 'active') return undefined;
    const id = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }, [items, thinking]);

  function cleanup() {
    clearSilence(); player.current?.stop(); mic.current?.close(); ws.current?.close();
    mic.current = null; ws.current = null; player.current = null;
  }

  // Any activity stops the silence clock; an abandoned clip or more typing restarts it.
  const activity = (kind) => { if (kind === 'speaking') clearSilence(); else startSilence(); };

  async function startCall() {
    callId.current = null;
    agentBatch.current = false; agentTurnFinished.current = false; closeSent.current = false;
    setError(''); setItems([]); setSecs(0); setPhase('connecting'); setEndStatus(null); closing.current = false;
    let settings = null;
    let mockStt = false;
    try { const state = await api(`/shops/${shopId}`); settings = state.settings; setProviders(state.providers); mockStt = state.providers.stt === 'mock'; } catch { /* server down handled below */ }
    settingsRef.current = settings;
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
          setThinking(true); clearSilence(); promptSent.current = false;
          try { await ws.current.sendAudio(blob); } catch (e) { setError(e.message); startSilence(); }
          setThinking(false);
        },
      });
      setMicOk(true);
    } catch {
      setMicOk(false); // mic blocked or unavailable: typing still works
    }

    ws.current = openConversation(shopId, {
      speak: () => true,
      onMessage: (m) => {
        const p = m.payload;
        if (m.type === 'call.started') { callId.current = ws.current.id; setPhase('active'); }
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
        else if (m.type === 'call.ended') { clearSilence(); setEndStatus(p); setPhase('ended'); mic.current?.close(); mic.current = null; setThinking(false); }
      },
    });
    try { await ws.current.start({ channel: 'call', noise: noiseOn }); }
    catch (e) { setError(e.message); cleanup(); setPhase('idle'); }
  }

  // The server can't keep timers between requests, so the browser watches for a silent caller.
  function clearSilence() { silence.current.forEach(clearTimeout); silence.current = []; }
  function startSilence() {
    clearSilence();
    if (closing.current) return;
    const s = settingsRef.current || {};
    silence.current = [
      setTimeout(() => { promptSent.current = true; ws.current?.action('silencePrompt').catch(() => {}); }, s.silencePromptMs || 6000),
      setTimeout(() => ws.current?.action('silenceEnd').catch(() => {}), s.silenceEndMs || 15000),
    ];
  }

  function finishAgentTurn() {
    if (agentBatch.current || player.current?.isBusy() || agentTurnFinished.current) return;
    agentTurnFinished.current = true;
    setSpeaking(false);
    setTimeout(() => {
      if (!agentBatch.current && !player.current?.isBusy()) mic.current?.setListening(true);
    }, 650);
    // The "are you there?" line must not restart the clock it came from.
    if (promptSent.current) promptSent.current = false; else startSilence();
    maybeEndCall();
  }

  function maybeEndCall() {
    if (!closing.current || agentBatch.current || player.current?.isBusy() || closeSent.current) return;
    closeSent.current = true;
    clearSilence();
    setTimeout(() => ws.current?.action('end'), 600);
  }

  function endCall() { clearSilence(); ws.current?.action('end'); player.current?.stop(); }

  async function sendText(e) {
    e.preventDefault();
    if (speaking) return;
    const v = text.trim();
    if (!v || !callId.current) return;
    setText(''); setThinking(true); clearSilence(); promptSent.current = false;
    try { await ws.current.sendText(v); } catch (e2) { setError(e2.message); }
    setThinking(false);
  }

  function toggleNoise() {
    const on = !noise;
    setNoise(on); mic.current?.setNoise(on);
    ws.current?.action('noise', { on }).catch(() => {});
  }

  const active = phase === 'active';

  return (
    <main className="messenger call-messenger">
      <header className="messenger-head">
        <Link to={`/chat/${shopId}`} className="chat-back" aria-label="Back to chat">‹</Link>
        <div className="chat-avatar">{shopName.slice(0, 2).toUpperCase()}</div>
        <div className="chat-contact"><b>{shopName}</b><small>{info ? `${info.shop.area}, ${info.shop.city} · ` : ''}simulated call</small></div>
        {active && <div className="call-live" aria-label="Call duration"><span className="dot" /> {fmt(secs)}</div>}
      </header>

        {phase === 'idle' || phase === 'connecting' ? (
          <section className="chat-thread call-welcome-thread">
            <div className="chat-date">VOICE CALL</div>
            <div className="chat-welcome">
              <b>{phase === 'connecting' ? 'Connecting…' : 'Talk with the shop'}</b>
              <span>Start a simulated browser call. Speak in Hindi, Kannada, Tamil, Telugu, Bengali, Malayalam, Marathi, Gujarati, Punjabi, Odia, or English.</span>
              <button className="start-call" onClick={startCall} disabled={phase === 'connecting'}>
                {phase === 'connecting' ? 'Connecting…' : `☎　Call ${shopName}`}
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
