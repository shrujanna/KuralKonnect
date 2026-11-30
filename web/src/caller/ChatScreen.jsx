import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, openConversation } from '../lib/ws.js';
import { savedChat, saveChat } from './savedChat.js';
import { openMic, createPlayer } from '../lib/audio.js';
import { badge, rupees } from '../lib/langs.js';
import { PaymentCard } from './Cards.jsx';

function Bubble({ turn }) {
  const mine = turn.who === 'caller';
  return <div className={`chat-bubble ${mine ? 'mine' : 'theirs'}`}>
    <div>{turn.text}</div>
    {turn.langMix?.length > 0 && !mine && <small>{badge(turn.langMix)}</small>}
    <time>{new Date(turn.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</time>
  </div>;
}

function Product({ product: p }) {
  return <div className="chat-product"><b>{p.name}</b><span>{rupees(p.price)}</span>
    <small>{p.stock > 0 ? `${p.stock} in stock` : 'Out of stock'} · {p.size}</small></div>;
}

export default function ChatScreen() {
  const [phase, setPhase] = useState('idle');
  const [items, setItems] = useState([]);
  const [providers, setProviders] = useState(null);
  const [text, setText] = useState('');
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [error, setError] = useState('');
  const ws = useRef(null); const mic = useRef(null); const player = useRef(null);
  const held = useRef(false); const opening = useRef(false); const readAloudRef = useRef(readAloud);
  readAloudRef.current = readAloud;
  const chatId = useRef(null); const scroller = useRef(null); const resumed = useRef(false);
  const { shop: shopId } = useParams();
  const [info, setInfo] = useState(null);
  const shopName = info?.shop.name || 'Shop';

  useEffect(() => {
    cleanup(); chatId.current = null; setItems([]); setPhase('idle'); setError('');
    let gone = false;
    api(`/shops/${shopId}`).then((d) => {
      if (gone) return;
      setInfo(d); setProviders(d.providers);
      const previous = savedChat(shopId);
      if (previous) { connectChat(); ws.current.resume(previous); }
    }).catch((e) => setError(e.message));
    return () => { gone = true; cleanup(); };
  }, [shopId]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }, [items, thinking]);

  function cleanup() {
    player.current?.stop(); mic.current?.close(); ws.current?.close();
    player.current = null; mic.current = null; ws.current = null;
  }

  function onServer(m) {
    const p = m.payload;
    if (m.type === 'call.started') { chatId.current = ws.current.id; saveChat(shopId, ws.current.id); setPhase('active'); }
    else if (m.type === 'call.resumed') { chatId.current = p.callId; resumed.current = true; setPhase(p.ended ? 'ended' : 'active'); }
    else if (m.type === 'turn') {
      setItems((x) => [...x, { type: 'turn', value: p, key: p.id }]);
      if (p.who === 'agent') setThinking(false);
    } else if (m.type === 'card' && p.kind !== 'message') {
      setItems((x) => [...x, { type: 'card', value: p, key: `${Date.now()}-${Math.random()}` }]);
    } else if (m.type === 'agent.audio') {
      if (readAloudRef.current && p.audio !== undefined) { setSpeaking(true); player.current?.push({ audio: p.audio, speech: p.speech, lang: p.lang }); }
    } else if (m.type === 'call.closing') ws.current?.action('end');
    else if (m.type === 'call.ended') { setPhase('ended'); setThinking(false); }
  }

  function connectChat() {
    player.current = createPlayer({ onIdle: () => setSpeaking(false) });
    ws.current = openConversation(shopId, { onMessage: onServer, speak: () => readAloudRef.current });
  }

  async function startChat() {
    cleanup(); chatId.current = null; resumed.current = false;
    setError(''); setVoiceError(''); setItems([]); setPhase('connecting');
    connectChat();
    try { await ws.current.start({ channel: 'chat' }); }
    catch (e) { setError(e.message); cleanup(); setPhase('idle'); }
  }

  async function sendText(e) {
    e.preventDefault();
    const value = text.trim();
    if (!value || !chatId.current) return;
    setText(''); setThinking(true); setError('');
    try { await ws.current.sendText(value); }
    catch (e2) { setError(e2.message); }
    setThinking(false);
  }

  async function startRecording(e) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (mic.current || opening.current || speaking || providers?.stt === 'mock') return;
    held.current = true; opening.current = true;
    setVoiceError('');
    try {
      const opened = await openMic({
        vad: false,
        onDiscard: () => { setRecording(false); setThinking(false); setVoiceError('Recording was too short. Hold to record a voice message.'); },
        onUtterance: async (blob) => {
          setRecording(false); setThinking(true);
          try {
            await ws.current.sendAudio(blob);
          } catch (e2) { setVoiceError(e2.message); }
          setThinking(false);
        },
      });
      if (!held.current) { opened.close(); setVoiceError('Hold the button while you speak.'); }
      else { mic.current = opened; opened.startManual(); setRecording(true); }
    } catch { setVoiceError('Microphone unavailable. Type your message instead.'); }
    opening.current = false;
  }

  function stopRecording() {
    held.current = false;
    const opened = mic.current;
    if (!opened) return;
    mic.current = null; setRecording(false); setThinking(true); opened.stopManual();
    setTimeout(() => opened.close(), 400);
  }

  function endChat() {
    player.current?.stop(); ws.current?.action('end');
  }

  const canRecord = phase === 'active' && providers?.stt !== 'mock';
  return <main className="messenger">
    <header className="messenger-head">
      <Link to="/customer" className="chat-back" aria-label="Back to all chats">‹</Link>
      <div className="chat-avatar">{shopName.slice(0, 2).toUpperCase()}</div>
      <div className="chat-contact"><b>{shopName}</b><small>In-app demo · no phone number</small></div>
      <Link className="chat-call" to={`/call/${shopId}`} aria-label="Start simulated call" title="Open simulated browser call">☎</Link>
    </header>
    <div className="chat-thread" ref={scroller}>
      <div className="chat-date">TODAY</div>
      {phase === 'idle' && <div className="chat-welcome"><b>Chat with the shop</b><span>Ask about products, prices, stock, or delivery. This demo stays in the app.</span>
        <button className="primary" onClick={startChat} disabled={!info}>Start chat</button>
        {error && <div className="chat-error">{error}</div>}</div>}
      {phase === 'connecting' && <div className="chat-system">Connecting to the demo agent…</div>}
      {items.map((item) => item.type === 'turn'
        ? <Bubble key={item.key} turn={item.value} />
        : item.value.kind === 'product' ? <Product key={item.key} product={item.value.product} />
          : item.value.kind === 'order' ? <div className="chat-product" key={item.key}><b>Order {item.value.order.id}</b><span>{item.value.order.items[0].name} · {rupees(item.value.order.total)}</span><small>Pending owner approval</small></div>
            : item.value.kind === 'payment' ? <PaymentCard key={item.key} payment={item.value.payment} /> : null)}
      {thinking && <div className="chat-bubble theirs typing-chat">Typing…</div>}
      {phase === 'ended' && <div className="chat-system">Chat ended · <button onClick={startChat}>Start another chat</button></div>}
    </div>
    {phase === 'active' && <>
      <div className="chat-options">
        <label><input type="checkbox" checked={readAloud} onChange={(e) => setReadAloud(e.target.checked)} /> Read replies aloud</label>
        <small>{providers?.tts?.includes('sarvam') ? 'Sarvam voice' : 'Browser voice'} · {providers?.stt === 'mock' ? 'Voice input unavailable in mock mode' : 'Voice messages enabled'}</small>
      </div>
      <form className="chat-compose" onSubmit={sendText}>
        {canRecord && <button type="button" className={`chat-mic ${recording ? 'recording' : ''}`} disabled={speaking}
          onPointerDown={startRecording} onPointerUp={stopRecording} onPointerCancel={stopRecording} onPointerLeave={() => recording && stopRecording()}
          aria-label="Hold to record a voice message">{recording ? '●' : <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8" /></svg>}</button>}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={recording ? 'Recording voice message…' : 'Message'} aria-label="Message" disabled={recording} />
        <button className="chat-send" disabled={!text.trim() || recording} aria-label="Send message">➤</button>
      </form>
      {voiceError && <div className="chat-error">{voiceError}</div>}
      {error && <div className="chat-error">{error}</div>}
      <button className="chat-end" onClick={endChat}>End chat</button>
    </>}
  </main>;
}
