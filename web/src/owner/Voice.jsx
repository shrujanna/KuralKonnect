import { useEffect, useRef, useState } from 'react';
import { transcribeAudio } from '../lib/voice.js';

/** Tap to record, tap to stop; the transcript is handed back for review. */
export function VoiceButton({ enabled, onText, onStart, label = '🎤 Speak' }) {
  const [state, setState] = useState('idle'); // idle | starting | recording | working
  const [err, setErr] = useState('');
  const rec = useRef(null);
  const alive = useRef(true);
  const latest = useRef(onText); latest.current = onText; // text typed while recording must not be lost
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; rec.current?.stream.getTracks().forEach((t) => t.stop()); };
  }, []);

  async function toggle() {
    if (state === 'recording') { rec.current?.stop(); return; }
    onStart?.();
    setErr(''); setState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      const r = new MediaRecorder(stream);
      const chunks = [];
      const limit = setTimeout(() => r.state === 'recording' && r.stop(), 180000);
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = async () => {
        clearTimeout(limit);
        stream.getTracks().forEach((t) => t.stop());
        if (!alive.current) return;
        setState('working');
        try { const t = await transcribeAudio(new Blob(chunks, { type: r.mimeType })); latest.current(t.text, t.lang); } catch (e) { setErr(e.message); }
        setState('idle');
      };
      rec.current = r;
      r.start();
      setState('recording');
    } catch { setErr('Microphone unavailable. Type instead.'); setState('idle'); }
  }

  return (
    <span className="voice">
      <button type="button" className={`mic sm ${state}`} onClick={toggle} disabled={!enabled || state === 'starting' || state === 'working'}>
        {state === 'recording' ? '■ Stop recording' : state === 'working' ? 'Understanding…' : label}
      </button>
      {!enabled && <small className="muted"> Voice needs a Sarvam key.</small>}
      {err && <small className="err-text"> {err}</small>}
    </span>
  );
}
