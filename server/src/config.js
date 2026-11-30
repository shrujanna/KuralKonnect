// Runtime configuration. Keys are read from env vars only and never leave the server.
const env = process.env;
const num = (v, d) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);

export const config = {
  port: num(env.PORT, 3001),
  dataDir: env.DATA_DIR || '',
  // Redis over HTTPS (Upstash). Vercel's integration sets the KV_* names.
  redis: {
    url: env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL || '',
    token: env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN || '',
  },
  onVercel: !!env.VERCEL,
  sessionSecret: env.SESSION_SECRET || '',
  // Protects the speech and AI allowances on a public site. 0 turns a limit off.
  limits: {
    messagesPerDay: num(env.DAILY_MESSAGE_LIMIT, 600),
    newShopsPerHour: num(env.NEW_SHOPS_PER_HOUR, 5),
    maxShops: num(env.MAX_SHOPS, 100),
  },
  demoOwnerPassword: env.DEMO_OWNER_PASSWORD || 'sharma-demo',
  mock: env.MOCK_PROVIDERS === '1',
  llmPrimary: env.LLM_PRIMARY || 'gemini',
  keys: {
    sarvam: env.SARVAM_API_KEY || '',
    elevenlabs: env.ELEVENLABS_API_KEY || '',
    gemini: env.GEMINI_API_KEY || '',
    groq: env.GROQ_API_KEY || '',
  },
  models: {
    gemini: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    groq: env.GROQ_MODEL || 'openai/gpt-oss-120b',
    sttModel: env.SARVAM_STT_MODEL || 'saaras:v4',
    ttsModel: env.SARVAM_TTS_MODEL || 'bulbul:v3',
    ttsSpeaker: env.SARVAM_TTS_SPEAKER || 'shubh',
    elevenlabsTts: env.ELEVENLABS_TTS_MODEL || 'eleven_v4_turbo',
    elevenlabsVoiceId: env.ELEVENLABS_VOICE_ID || '',
  },
  twilio: {
    sid: env.TWILIO_ACCOUNT_SID || '',
    token: env.TWILIO_AUTH_TOKEN || '',
    from: env.TWILIO_WHATSAPP_FROM || '',
  },
  publicMediaUrl: env.PUBLIC_MEDIA_URL || '',
  mediaPort: num(env.MEDIA_PORT, 3002),
  payment: {
    upiId: env.DEMO_UPI_ID || 'demo-only@invalid',
    payee: env.DEMO_PAYEE || 'Sharma Furniture (DEMO)',
  },
  defaults: {
    callStartLang: 'hi-IN',
    chatStartLang: 'hi-IN',
    ownerLang: 'en-IN',
    confThreshold: num(env.CONF_THRESHOLD, 0.6),
    silencePromptMs: 6000,
    silenceEndMs: 15000,
    noiseDefault: false,
  },
};
