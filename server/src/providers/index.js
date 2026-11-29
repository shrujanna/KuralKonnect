// Provider selection + retry/fallback. Everything real is behind these functions so mocks can swap in.
import { config } from '../config.js';
import * as sttSarvam from './stt.sarvam.js';
import * as sttMock from './stt.mock.js';
import * as ttsSarvam from './tts.sarvam.js';
import * as ttsMock from './tts.mock.js';
import { geminiJSON, groqJSON } from './llm.http.js';
import * as sender from './sender.js';
import { NLU_SYSTEM, nluUserPrompt, validateNLU, ruleParse } from '../agent/nlu.js';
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
  async parseUtterance(text, ctx) {
    const r = await viaChain({ system: NLU_SYSTEM, user: nluUserPrompt(text, ctx), validate: (o) => validateNLU(o, text) });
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
