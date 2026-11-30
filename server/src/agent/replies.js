// Builds factual replies from templates. Returns {speech, display}.
// speech = prices in words (TTS); display = "₹24,000" for the screen.
import { LANGS } from './langs.js';
import { moneySpeech, moneyDisplay } from './numbers.js';
import { store } from '../state/store.js';

// The reply templates are written with the demo shop's name; each shop's own name replaces it.
export const withShopName = (s) => s.replaceAll('Sharma Furniture', () => store.shop.name);

const MONEY_KEYS = new Set(['price', 'price1', 'price2', 'total', 'charge']);

function fill(tpl, vars, lang, mode) {
  return tpl.replace(/\{(\w+)\}/g, (m, k) => {
    if (!(k in vars)) return m;
    const v = vars[k];
    if (MONEY_KEYS.has(k) && typeof v === 'number') {
      return mode === 'speech' ? moneySpeech(v, lang.code, lang.rupees) : moneyDisplay(v);
    }
    return mode === 'speech' ? spokenName(v) : String(v);
  });
}

// TTS spells out hyphenated words ("3-door" -> "3, d, o, o, r"), so speak "3 door".
// Only inserted values are changed: hyphens in the templates themselves (e.g. Tamil "stock-ல்") are grammar.
const spokenName = (v) => String(v).replace(/(?<=[\p{L}\p{N}])-(?=[\p{L}\p{N}])/gu, ' ');

export function render(langCode, key, vars = {}, mode = 'display') {
  const lang = LANGS[langCode] || LANGS['en-IN'];
  const T = lang.T;
  const v = { ...vars };
  if ('delivCharge' in vars) {
    const tpl = vars.delivCharge === 0 ? T.delivFree : T.delivCharge;
    v.deliv = fill(tpl, { charge: vars.delivCharge }, lang, mode);
  }
  const tpl = T[key] ?? LANGS['en-IN'].T[key];
  if (!tpl) throw new Error(`Missing template: ${key}`);
  return fill(withShopName(tpl), v, lang, mode);
}

export function say(langCode, key, vars = {}) {
  return { key, lang: langCode, speech: render(langCode, key, vars, 'speech'), display: render(langCode, key, vars, 'display') };
}

export const wordCount = (s) => s.trim().split(/\s+/).filter(Boolean).length;
