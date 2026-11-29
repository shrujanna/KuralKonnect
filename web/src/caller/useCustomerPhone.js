// The customer's "own phone": their number, WhatsApp preview and incoming (simulated) callbacks.
import { useEffect, useRef, useState } from 'react';
import { connect } from '../lib/ws.js';
import { createPlayer } from '../lib/audio.js';

const KEY = 'kk.phone';
const load = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const save = (v) => { try { localStorage.setItem(KEY, v); } catch { /* private window */ } };

/** Same rules as the server (server/src/agent/phone.js), which has the final say. */
export function normPhone(input) {
  const s = String(input || '').trim();
  const d = s.replace(/\D/g, '');
  if (s.startsWith('+') && !d.startsWith('91')) return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
  const local = d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : d;
  return /^[6-9]\d{9}$/.test(local) ? `+91${local}` : null;
}

export function useCustomerPhone() {
  const [input, setInput] = useState(load);
  const [messages, setMessages] = useState([]);
  const [incoming, setIncoming] = useState(null); // {id, state: 'ringing'|'connecting'|'speaking'|'done', text}
  const socket = useRef(null); const number = useRef(null); const player = useRef(null);

  function register() {
    const phone = normPhone(input);
    if (!phone || phone === number.current) return phone;
    save(input);
    socket.current?.close();
    if (number.current) setMessages([]);
    number.current = phone;
    const conn = connect('/ws?role=caller', {
      reconnect: true,
      onOpen: () => setTimeout(() => conn.send({ type: 'caller.register', phone }), 0),
      onMessage: ({ type, payload: p }) => {
        if (type === 'message') {
          setMessages((list) => (list.some((m) => m.id === p.id) ? list.map((m) => (m.id === p.id ? p : m)) : [...list, p]));
        } else if (type === 'callback.ring') setIncoming({ id: p.id, state: 'ringing' });
        else if (type === 'callback.closed' && p.status !== 'answered') setIncoming((c) => (c?.id === p.id ? null : c));
        else if (type === 'callback.audio') {
          setIncoming({ id: p.id, state: 'speaking', text: p.text });
          player.current = createPlayer({ onIdle: () => setIncoming((c) => (c?.id === p.id ? { ...c, state: 'done' } : c)) });
          player.current.push({ audio: p.audio, speech: p.speech, lang: p.lang });
        }
      },
    });
    socket.current = conn;
    return phone;
  }

  useEffect(() => {
    register();
    return () => { socket.current?.close(); socket.current = null; number.current = null; player.current?.stop(); };
  }, []);

  return {
    input, setInput, messages, incoming, register,
    answer: () => { socket.current?.send({ type: 'callback.answer', id: incoming.id }); setIncoming((c) => ({ ...c, state: 'connecting' })); },
    decline: () => { socket.current?.send({ type: 'callback.decline', id: incoming.id }); setIncoming(null); },
    dismiss: () => { player.current?.stop(); setIncoming(null); },
  };
}
