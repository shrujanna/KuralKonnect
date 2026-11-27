// Sarvam Bulbul text-to-speech. Docs: POST https://api.sarvam.ai/text-to-speech -> {audios:[base64 wav]}.
import { config } from '../config.js';

export async function synthesize({ text, lang }) {
  if (!config.keys.sarvam) throw new Error('SARVAM_API_KEY missing');
  const body = {
    text: text.slice(0, 2500),
    language_code: lang,
    model: config.models.ttsModel,
    speaker: config.models.ttsSpeaker,
    pace: 1.0,
    speech_sample_rate: 22050,
    enable_preprocessing: true, // reads digits (e.g. prices in languages without our number-word tables) aloud
  };
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': config.keys.sarvam, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Sarvam TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  const audio = j.audios?.[0];
  if (!audio) throw new Error('Sarvam TTS returned no audio');
  return { audioBase64: audio, mime: 'audio/wav' };
}
