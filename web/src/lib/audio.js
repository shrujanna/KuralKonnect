// Browser mic = the phone line. Handles capture, voice-activity detection (one clip per utterance),
// shop-noise simulation mixed into the mic stream, and agent audio playback.

/** Synthetic shop ambience: low rumble + chatter-like filtered noise + occasional clatter. */
function makeNoiseBuffer(ctx, seconds = 6) {
  const rate = ctx.sampleRate;
  const buf = ctx.createBuffer(1, rate * seconds, rate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0; // pink-ish noise
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
    let v = (b0 + b1 + b2 + w * 0.1848) * 0.12;
    const t = i / rate;
    v *= 0.7 + 0.3 * Math.sin(2 * Math.PI * 3.1 * t) * Math.sin(2 * Math.PI * 0.7 * t); // chatter-like modulation
    d[i] = v;
  }
  for (let k = 0; k < seconds; k++) { // clatter bursts
    const start = Math.floor((k + Math.random()) * rate);
    for (let i = 0; i < rate * 0.05 && start + i < d.length; i++) d[start + i] += (Math.random() * 2 - 1) * 0.35 * Math.exp(-i / (rate * 0.012));
  }
  return buf;
}

export async function openMic({ noise = false, onUtterance, onLevel, onSpeechStart, onDiscard, vad = true }) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: !noise, channelCount: 1 } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaStreamSource(stream);
  const dest = ctx.createMediaStreamDestination();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  src.connect(dest);
  src.connect(analyser);

  const noiseGain = ctx.createGain();
  noiseGain.gain.value = noise ? 0.9 : 0;
  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = makeNoiseBuffer(ctx);
  noiseSrc.loop = true;
  noiseSrc.connect(noiseGain);
  noiseGain.connect(dest);
  noiseGain.connect(analyser);
  noiseSrc.start();

  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
  let recorder = null; let chunks = []; let startedAt = 0;
  let aborted = false;
  let listening = true; let speaking = false; let belowSince = 0; let aboveSince = 0; let floor = 0.01; let stopped = false;
  const buf = new Float32Array(analyser.fftSize);

  const begin = () => {
    chunks = [];
    aborted = false;
    recorder = new MediaRecorder(dest.stream, mime ? { mimeType: mime } : undefined);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      const dur = performance.now() - startedAt;
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      if (aborted) return; // capture was muted because the agent started speaking
      if (dur > 450 && blob.size > 1000) onUtterance?.(blob, dur);
      else onDiscard?.();
    };
    startedAt = performance.now();
    recorder.start();
    speaking = true;
    onSpeechStart?.();
  };
  const finish = () => { speaking = false; if (recorder?.state === 'recording') recorder.stop(); };

  const timer = setInterval(() => {
    if (stopped) return;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    onLevel?.(rms);
    if (!vad) { if (speaking && performance.now() - startedAt > 28000) finish(); return; } // push-to-talk: the button decides
    if (!listening) return;
    const now = performance.now();
    // adaptive noise floor (only learn while not speaking)
    if (!speaking) floor = floor * 0.95 + Math.min(rms, 0.08) * 0.05;
    const thr = Math.max(0.025, floor * 2.6);
    if (rms > thr) {
      belowSince = 0;
      if (!aboveSince) aboveSince = now;
      if (!speaking && now - aboveSince > 120) begin();
    } else {
      aboveSince = 0;
      if (speaking) {
        if (!belowSince) belowSince = now;
        if (now - belowSince > 850 || now - startedAt > 14000) finish();
      }
    }
    if (speaking && now - startedAt > 14000) finish();
  }, 50);

  return {
    setNoise(on) { noiseGain.gain.value = on ? 0.9 : 0; },
    /** Mute capture while the agent speaks (avoids echo) */
    setListening(v) { listening = v; if (!v && speaking) { aborted = true; finish(); } },
    /** Manual push-to-talk (owner) */
    startManual() { if (!speaking) begin(); },
    stopManual() { finish(); },
    close() {
      stopped = true; clearInterval(timer);
      try { noiseSrc.stop(); } catch { /* */ }
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
    },
  };
}

/** Plays agent replies in order. Uses Sarvam audio when present, else browser speechSynthesis. */
export function createPlayer({ onStart, onIdle }) {
  const queue = []; let busy = false; let current = null;
  const next = async () => {
    if (busy) return;
    const item = queue.shift();
    if (!item) { onIdle?.(); return; }
    busy = true; onStart?.();
    const done = () => { busy = false; current = null; setTimeout(next, 120); };
    try {
      if (item.audio?.audioBase64) {
        const a = new Audio(`data:${item.audio.mime || 'audio/wav'};base64,${item.audio.audioBase64}`);
        current = a; a.onended = done; a.onerror = done;
        await a.play();
      } else if ('speechSynthesis' in window && item.speech) {
        const u = new SpeechSynthesisUtterance(item.speech);
        u.lang = item.lang || 'en-IN'; u.rate = 1.0;
        u.onend = done; u.onerror = done;
        speechSynthesis.cancel();
        speechSynthesis.speak(u);
      } else done();
    } catch { done(); }
  };
  return {
    push(item) { queue.push(item); next(); },
    isBusy() { return busy || queue.length > 0; },
    stop() { queue.length = 0; busy = false; try { current?.pause(); speechSynthesis?.cancel(); } catch { /* */ } },
  };
}
