// Sarvam Saaras speech-to-text, language auto-detect per utterance.
// Docs: POST https://api.sarvam.ai/speech-to-text (multipart: file, model, mode, language_code). WebM accepted. <= 30 s.
import { config } from '../config.js';
import { normLang } from '../agent/langs.js';

export async function transcribe({ audio, mime = 'audio/webm', langHint = null, keyterms = [] }) {
  if (!config.keys.sarvam) throw new Error('SARVAM_API_KEY missing');
  const form = new FormData();
  const ext = mime.includes('wav') ? 'wav' : mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';
  form.append('file', new Blob([audio], { type: mime }), `utterance.${ext}`);
  form.append('model', config.models.sttModel);
  form.append('mode', 'codemix'); // English words stay in English, Indic words in native script
  form.append('language_code', langHint || 'unknown');
  if (keyterms.length && config.models.sttModel.includes('v4')) form.append('keyterms', JSON.stringify(keyterms.slice(0, 50)));
  const res = await fetch('https://api.sarvam.ai/speech-to-text', {
    method: 'POST',
    headers: { 'api-subscription-key': config.keys.sarvam },
    body: form,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Sarvam STT ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  const text = (j.transcript || '').trim();
  // Saaras returns no per-utterance ASR confidence; language_probability is the closest signal.
  // Proxy: empty/very short transcript => 0; else language_probability (if given) else 0.8.
  let confidence = 0;
  if (text) {
    confidence = typeof j.language_probability === 'number' ? j.language_probability : 0.8;
    if (text.replace(/\s/g, '').length < 2) confidence = Math.min(confidence, 0.3);
  }
  return { text, lang: j.language_code ? normLang(j.language_code, null) : null, confidence };
}
