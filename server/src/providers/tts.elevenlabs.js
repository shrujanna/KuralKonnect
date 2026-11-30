import { config } from '../config.js';

/** Owner-only talk-back voice. Customer chat and call audio continue using the existing provider. */
export async function synthesize({ text, lang }) {
  if (!config.keys.elevenlabs) throw new Error('ELEVENLABS_API_KEY missing');
  if (!config.models.elevenlabsVoiceId) throw new Error('ELEVENLABS_VOICE_ID missing');
  const languageCode = String(lang || 'en').split('-')[0].toLowerCase();
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(config.models.elevenlabsVoiceId)}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': config.keys.elevenlabs, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: String(text || '').slice(0, 2500),
      model_id: config.models.elevenlabsTts,
      language_code: languageCode,
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`ElevenLabs TTS ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const audio = Buffer.from(await response.arrayBuffer());
  if (!audio.length) throw new Error('ElevenLabs returned no audio');
  return { audioBase64: audio.toString('base64'), mime: 'audio/mpeg' };
}
