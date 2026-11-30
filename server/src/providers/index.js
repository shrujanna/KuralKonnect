// Provider selection + retry/fallback. Everything real is behind these functions so mocks can swap in.
import { config } from '../config.js';
import * as sttSarvam from './stt.sarvam.js';
import * as sttMock from './stt.mock.js';
import * as ttsSarvam from './tts.sarvam.js';
import * as ttsElevenLabs from './tts.elevenlabs.js';
import * as ttsMock from './tts.mock.js';
import { geminiJSON, groqJSON } from './llm.http.js';
import * as sender from './sender.js';
import { nluSystem, nluUserPrompt, validateNLU, ruleParse } from '../agent/nlu.js';
import { SUMMARY_SYSTEM, templateSummary, numbersOk } from '../agent/summaries.js';
import { OWNER_SYSTEM, changesFromRules } from '../agent/ownerUpdate.js';
import { store } from '../state/store.js';
import { LANGS } from '../agent/langs.js';
import { TRANSLATE_SYSTEM, scriptLang, sameNumbers } from '../agent/translate.js';

const useReal = (key) => !config.mock && !!key;
const log = (...a) => console.warn('[providers]', ...a);

export const providerStatus = () => ({
  mock: config.mock,
  stt: useReal(config.keys.sarvam) ? `sarvam:${config.models.sttModel}` : 'mock',
  tts: useReal(config.keys.sarvam) ? `sarvam:${config.models.ttsModel}` : 'mock (browser voice)',
  llm: llmChain().map((c) => c.name).concat('rules').join(' > '),
  whatsapp: sender.twilioEnabled() ? 'twilio' : 'simulated',
  warnings: [
    ...(config.mock ? ['Live provider features unavailable: mock-provider mode is enabled.'] : []),
    ...(!config.keys.sarvam ? ['Speech transcription unavailable: Sarvam API key not configured.'] : []),
    ...(!config.keys.sarvam ? ['Sarvam speech output unavailable: API key not configured; browser voice may be used.'] : []),
    ...(!config.keys.elevenlabs || !config.models.elevenlabsVoiceId ? ['ElevenLabs owner talk-back unavailable: API key or voice ID not configured; browser voice may be used.'] : []),
    ...(!config.keys.gemini && !config.keys.groq ? ['AI interpretation and translation unavailable: Gemini or Groq API key not configured; local rules are active.'] : []),
    ...(!(config.twilio.sid && config.twilio.token && config.twilio.from) ? ['Optional external WhatsApp delivery unavailable: Twilio is not configured. KuralKonnect in-app chat works without it.'] : []),
  ],
});

// ---- STT / TTS ----
export async function transcribe(opts) {
  if (!useReal(config.keys.sarvam)) return sttMock.transcribe(opts);
  let lastErr;
  for (let i = 0; i < 2; i++) {
    try { return await sttSarvam.transcribe(opts); } catch (e) { lastErr = e; log('STT attempt failed:', e.message); }
  }
  // Treated like unintelligible audio so the call continues gracefully.
  return { text: '', lang: null, confidence: 0, error: lastErr?.message };
}

export async function synthesize(opts) {
  if (!useReal(config.keys.sarvam)) return ttsMock.synthesize(opts);
  for (let i = 0; i < 2; i++) {
    try { return await ttsSarvam.synthesize(opts); } catch (e) { log('TTS attempt failed:', e.message); }
  }
  return null; // text-only reply (client falls back to browser speech)
}

/** Separate owner dashboard talk-back from customer chat/call audio. */
export async function synthesizeOwnerSpeech(opts) {
  if (!config.keys.elevenlabs || !config.models.elevenlabsVoiceId) return null;
  try { return await ttsElevenLabs.synthesize(opts); }
  catch (e) { log('ElevenLabs owner TTS failed:', e.message); return null; }
}

// ---- LLM chain: primary -> fallback -> rule-based ----
function llmChain() {
  const all = [
    { name: `gemini:${config.models.gemini}`, key: config.keys.gemini, fn: geminiJSON, id: 'gemini' },
    { name: `groq:${config.models.groq}`, key: config.keys.groq, fn: groqJSON, id: 'groq' },
  ];
  const ordered = config.llmPrimary === 'groq' ? [all[1], all[0]] : all;
  return config.mock ? [] : ordered.filter((c) => c.key);
}

async function viaChain({ system, user, validate }) {
  for (const c of llmChain()) {
    for (let i = 0; i < 2; i++) {
      try { return { value: validate(await c.fn({ system, user })), by: c.id }; } catch (e) { log(`${c.id} failed (try ${i + 1}):`, e.message); }
    }
  }
  return null;
}

export const llm = {
  /** Detect the language actually spoken, including romanized Indic speech and code-mixed commands. */
  async detectLanguage(text, fallback = 'en-IN') {
    const languageCodes = Object.entries(LANGS).map(([code, l]) => `${code} (${l.name})`).join(', ');
    const r = await viaChain({
      system: `Identify the dominant language the speaker is using, not the topic or the script. The utterance may be romanized Hindi or another romanized Indian language, or code-mixed with English words such as "booking" or "approval". Choose the language of the grammatical frame and function words. Allowed codes: ${languageCodes}. Return JSON only: {"code":"<one allowed code>"}.`,
      user: JSON.stringify({ utterance: text }),
      validate: (o) => { if (!LANGS[o?.code]) throw new Error('unsupported language code'); return o.code; },
    });
    return r?.value || fallback;
  },

  /** Translate a short dashboard reply fully into the spoken language for both display and TTS. */
  async translateForSpeech(text, lang) {
    const name = LANGS[lang]?.name || 'English';
    const languageNote = lang === 'hi-IN' ? ' For Hindi, prefer native wording over phonetic English loanwords; for example, translate "approval" as "मंज़ूरी" and "pending" as "बाकी" or "लंबित".' : '';
    const r = await viaChain({
      system: `Translate this short spoken dashboard reply into natural, conversational ${name} (${lang}). Translate ordinary English words too, including business terms such as booking, approval, pending, and opening. Keep only proper names and product names unchanged. Preserve every number exactly.${languageNote} Return JSON only: {"text":"..."}.`,
      user: JSON.stringify({ message: text }),
      validate: (o) => {
        if (!o?.text?.trim() || !sameNumbers(text, o.text)) throw new Error('speech translation changed a number or was empty');
        return o.text.trim();
      },
    });
    return r ? { text: r.value, translated: true, numbersMatch: true } : { text, translated: false, numbersMatch: true };
  },

  async parseUtterance(text, ctx) {
    const r = await viaChain({ system: nluSystem(store.shop), user: nluUserPrompt(text, ctx), validate: (o) => validateNLU(o, text) });
    if (r) return { ...r.value, by: r.by };
    return { ...ruleParse(text, ctx), by: 'rules' };
  },

  async parseOwnerUpdate(text) {
    const r = await viaChain({
      system: OWNER_SYSTEM(store.products), user: JSON.stringify({ utterance: text }),
      validate: (o) => { if (!o || !Array.isArray(o.changes)) throw new Error('bad owner JSON'); return o; },
    });
    return r ? { ...r.value, by: r.by } : { ...changesFromRules(text), by: 'rules' };
  },

  /** An approved shop detail in the caller's language, or null if it can't be given faithfully. */
  async noteInLanguage(note, lang) {
    // The script tells us the language when the note was typed (voice notes also carry the STT language).
    const noteLang = note.lang || scriptLang(note.text);
    if (noteLang === lang) return note.text;
    const r = await this.translate(note.text, lang);
    return r.translated && r.numbersMatch ? r.text : null;
  },

  /** Tidy up and translate owner-written text. Flags any change to the numbers. */
  async translate(text, lang) {
    const r = await viaChain({
      system: TRANSLATE_SYSTEM(LANGS[lang]?.name || 'English', lang),
      user: JSON.stringify({ message: text }),
      validate: (o) => { if (!o?.text?.trim()) throw new Error('empty translation'); return o.text.trim(); },
    });
    if (!r) return { text, translated: false, numbersMatch: true };
    return { text: r.value, translated: true, numbersMatch: sameNumbers(text, r.value) };
  },

  /** Translate fixed interface copy as a batch; return null when no model is configured. */
  async translateInterface(strings, lang) {
    const r = await viaChain({
      system: `Translate each user-interface string into ${LANGS[lang]?.name || 'English'} (${lang}). Preserve order, meaning, placeholders such as {count}, names, and all digits exactly. Return JSON only: {"strings":[...]} with the same number of strings.`,
      user: JSON.stringify({ strings }),
      validate: (o) => {
        if (!Array.isArray(o?.strings) || o.strings.length !== strings.length || o.strings.some((s) => typeof s !== 'string' || !s.trim())) throw new Error('bad interface translation');
        const placeholders = (s) => [...String(s).matchAll(/\{[^}]+\}/g)].map((m) => m[0]).sort().join('|');
        if (o.strings.some((s, i) => !sameNumbers(strings[i], s) || placeholders(strings[i]) !== placeholders(s))) throw new Error('interface translation changed a number or placeholder');
        return o.strings;
      },
    });
    return r?.value || null;
  },

  /** facts -> text. Numbers in LLM text are verified against facts; otherwise the template is used. */
  async summarize(facts, lang, audience) {
    const r = await viaChain({
      system: SUMMARY_SYSTEM(lang, audience), user: JSON.stringify({ facts }),
      validate: (o) => { if (!o?.text || !numbersOk(o.text, facts)) throw new Error('summary failed fact check'); return o.text; },
    });
    return r ? { text: r.value, by: r.by } : { text: templateSummary(facts, lang, audience), by: 'template' };
  },
};

export { sender };
