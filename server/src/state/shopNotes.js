// Owner-approved shop details (timings, warranty, ...). The only source for general questions.
// Entries keep the owner's own words; nothing rewrites them.
import fs from 'node:fs';
import path from 'node:path';

export const TOPIC_WORDS = {
  timings: ['timing', 'timings', 'open', 'opens', 'close', 'closes', 'closing', 'opening', 'hours', 'sunday', 'holiday', 'kab khulta', 'kab band', 'kitne baje', 'समय', 'खुलता', 'बंद', 'कितने बजे', 'ಸಮಯ', 'நேரம்', 'సమయం', 'সময়'],
  warranty: ['warranty', 'guarantee', 'guaranty', 'वारंटी', 'गारंटी', 'ವಾರಂಟಿ', 'வாரண்டி', 'వారంటీ'],
  returns: ['return', 'returns', 'exchange', 'replacement', 'refund policy', 'वापसी', 'बदल'],
  payment: ['payment', 'payments', 'upi', 'emi', 'cash', 'cod', 'card', 'cards', 'advance', 'installment', 'पेमेंट', 'भुगतान'],
  assembly: ['assembly', 'assemble', 'installation', 'install', 'fitting', 'फिटिंग'],
  address: ['address', 'location', 'located', 'where is the shop', 'showroom', 'landmark', 'kahan hai', 'पता', 'कहाँ'],
  repair: ['repair', 'service', 'polish', 'मरम्मत'],
  custom: ['custom', 'customise', 'customize', 'made to order'],
};

const hasWord = (text, w) => (/^[a-z ]+$/.test(w) ? new RegExp(`\\b${w}\\b`).test(text) : text.includes(w));

export function topicsOf(text) {
  const t = String(text || '').toLowerCase();
  return Object.entries(TOPIC_WORDS).filter(([, words]) => words.some((w) => hasWord(t, w))).map(([k]) => k);
}

/** One entry per line or sentence, so each answer stays short. */
export function splitNotes(text) {
  return String(text || '')
    .split(/\r?\n|(?<=[।!?])\s+|(?<=\.)\s+(?=\p{Lu}|\p{Lo})/u)
    .map((s) => s.replace(/^\s*[-*•#]+\s*/, '').trim())
    .filter((s) => s.length > 3)
    .map((s) => s.slice(0, 400));
}

/** Keyword match, used only when no LLM is available. */
export function findNoteByKeywords(notes, question) {
  const wanted = topicsOf(question);
  if (!wanted.length) return null;
  return notes.find((n) => n.topics.some((t) => wanted.includes(t))) || null;
}

export function readNotes(file) {
  try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function writeNotes(file, notes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(notes, null, 2), 'utf8');
}
