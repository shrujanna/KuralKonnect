import { authFetch } from './ws.js';
// Longer owner audio (shop details, replies). Sarvam takes at most 30 s per request,
// so recordings and uploaded files are cut into 25 s WAV clips and transcribed in order.
const RATE = 16000;
const CLIP_SECONDS = 25;

function wavBlob(samples) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  return new Blob([view], { type: 'audio/wav' });
}

async function toClips(blob) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    if (decoded.duration > 600) throw new Error('Audio is longer than 10 minutes.');
    const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * RATE), RATE);
    const src = offline.createBufferSource();
    src.buffer = decoded; src.connect(offline.destination); src.start();
    const all = (await offline.startRendering()).getChannelData(0);
    const clips = [];
    for (let i = 0; i < all.length; i += RATE * CLIP_SECONDS) clips.push(wavBlob(all.subarray(i, i + RATE * CLIP_SECONDS)));
    return clips;
  } finally { ctx.close(); }
}

export async function transcribeAudio(blob) {
  const parts = [];
  let lang = null;
  for (const clip of await toClips(blob)) {
    const fd = new FormData();
    fd.append('audio', clip, 'clip.wav');
    const res = await authFetch('/api/owner/transcribe', { method: 'POST', body: fd });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'Could not transcribe.');
    if (j.text) parts.push(j.text);
    lang = lang || j.lang;
  }
  if (!parts.length) throw new Error("Couldn't hear any words. Try again or type it.");
  return { text: parts.join(' '), lang };
}
