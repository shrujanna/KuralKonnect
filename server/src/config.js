// Runtime configuration. Keys are read from env vars only and never leave the server.
const env = process.env;
const num = (v, d) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);

export const config = {
  port: num(env.PORT, 3001),
  mock: env.MOCK_PROVIDERS === '1',
  llmPrimary: env.LLM_PRIMARY || 'gemini',
  keys: {
    sarvam: env.SARVAM_API_KEY || '',
    gemini: env.GEMINI_API_KEY || '',
    groq: env.GROQ_API_KEY || '',
  },
  models: {
    gemini: env.GEMINI_MODEL || 'gemini-2.5-flash',
    groq: env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    sttModel: env.SARVAM_STT_MODEL || 'saaras:v4',
    ttsModel: env.SARVAM_TTS_MODEL || 'bulbul:v3',
    ttsSpeaker: env.SARVAM_TTS_SPEAKER || 'shubh',
  },
  defaults: {
    startLang: 'hi-IN',
    ownerLang: 'en-IN',
    confThreshold: num(env.CONF_THRESHOLD, 0.6),
    silencePromptMs: 6000,
    silenceEndMs: 15000,
    noiseDefault: false,
  },
};
