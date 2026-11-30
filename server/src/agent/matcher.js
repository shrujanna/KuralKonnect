// Product / locality matching: synonyms + fuzzy (edit distance + rough phonetic key).
import { CATEGORY_WORDS, COLOUR_WORDS } from '../state/seed.js';

export function norm(s) {
  return String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[​-‍﻿]/g, '')
    .replace(/[-_/]/g, ' ')
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const compact = (s) => norm(s).replace(/\s/g, '');
const isLatin = (s) => /^[a-z0-9]+$/.test(s);

export function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Rough phonetic key for romanised Indian words: sofa/safa, almari/almirah, kursi/kursee. */
export function phonetic(w) {
  if (!isLatin(w) || w.length < 4) return null;
  let s = w.replace(/ph/g, 'f').replace(/[wv]/g, 'v').replace(/[zj]/g, 'j').replace(/h/g, '').replace(/(.)\1+/g, '$1');
  s = s[0] + s.slice(1).replace(/[aeiouy]/g, '');
  s = s.replace(/[kq]/g, 'k').replace(/[cs]/g, 's');
  return s;
}

function tokenScore(tok, kw) {
  if (tok === kw) return 1;
  if (tok.length < 4 || kw.length < 4) return 0;
  if (!isLatin(tok) || !isLatin(kw)) {
    return lev(tok, kw) <= 1 && tok.length >= 5 ? 0.85 : 0;
  }
  const maxEd = kw.length >= 7 ? 2 : 1;
  if (lev(tok, kw) <= maxEd) return 0.85;
  const pt = phonetic(tok), pk = phonetic(kw);
  if (pt && pk && pt === pk && pt.length >= 2) return 0.7;
  return 0;
}

/** Does `keyword` appear in the query? Multi-word / numeric keywords match on the compacted string. */
function hit(q, keyword) {
  const kn = norm(keyword);
  if (!kn) return 0;
  if (kn.includes(' ') || /\d/.test(kn)) {
    return q.compact.includes(kn.replace(/\s/g, '')) ? 1 : 0;
  }
  let best = 0;
  for (const t of q.tokens) best = Math.max(best, tokenScore(t, kn));
  return best;
}

export function makeQuery(...parts) {
  const text = parts.filter(Boolean).join(' ');
  return { text, tokens: norm(text).split(' ').filter(Boolean), compact: compact(text) };
}

function colourIn(q) {
  const found = new Set();
  for (const [c, words] of Object.entries(COLOUR_WORDS)) {
    if (words.some((w) => hit(q, w) >= 0.85)) found.add(c);
  }
  return found;
}
function categoryIn(q) {
  let best = null, bs = 0;
  for (const [c, words] of Object.entries(CATEGORY_WORDS)) {
    const s = Math.max(...words.map((w) => hit(q, w)));
    if (s > bs) { bs = s; best = c; }
  }
  return bs >= 0.7 ? best : null;
}

const GENERIC_COLOURS = new Set(['green', 'red', 'yellow', 'pink', 'orange', 'purple', 'golden', 'silver', 'maroon', 'hara', 'lal', 'peela',
  'हरा', 'लाल', 'पीला', 'ಹಸಿರು', 'ಕೆಂಪು', 'பச்சை', 'சிவப்பு', 'పచ్చ', 'ఎరుపు']);

/**
 * Score every product against a query built from the LLM's entities and, as backup, the raw text.
 * Returns {status: 'match'|'ambiguous'|'none', product?, candidates?, category, colourAsked, label}
 */
export function matchProduct(products, { phrase = '', colour = '', raw = '' } = {}) {
  const run = (q) => {
    const cats = categoryIn(q);
    const cols = colourIn(q);
    const stocked = (t) => products.some((p) => [p.colour, ...(COLOUR_WORDS[p.colour] || [])].some((w) => norm(w) === t));
    const unknownColour = q.tokens.find((t) => GENERIC_COLOURS.has(t) && !stocked(t)) || null;
    const scored = products.map((p) => {
      let s = 0;
      const catWords = CATEGORY_WORDS[p.category] || [];
      if (catWords.some((w) => hit(q, w) >= 0.7)) s += 2;
      const colWords = COLOUR_WORDS[p.colour] || [p.colour];
      if (colWords.some((w) => hit(q, w) >= 0.85)) s += 1;
      else if (cols.size && !cols.has(p.colour)) s -= 0.75;
      let desc = 0;
      for (const w of p.synonyms) desc = Math.max(desc, hit(q, w));
      s += 1.5 * desc;
      return { p, s };
    }).sort((a, b) => b.s - a.s);
    return { scored, cats, cols, unknownColour };
  };

  let q = makeQuery(phrase, colour);
  let r = q.tokens.length ? run(q) : null;
  if (!r || !r.scored.length || r.scored[0].s < 1.5) {
    const q2 = makeQuery(phrase, colour, raw);
    const r2 = run(q2);
    if (!r || r2.scored[0].s > r.scored[0].s) { r = r2; q = q2; }
  }
  const category = r.cats || null;
  const colourAsked = r.unknownColour || (r.cols.size ? [...r.cols][0] : null);
  const label = [colourAsked, category].filter(Boolean).join(' ') || phrase || null;

  const top = r.scored[0];
  // Colour the shop doesn't stock (e.g. "green sofa") -> no match, caller gets alternatives.
  if (r.unknownColour && category) return { status: 'none', category, colourAsked, label: `${r.unknownColour} ${category}` };
  if (!top || top.s < 1.5) return { status: 'none', category, colourAsked, label };
  const ties = r.scored.filter((x) => x.s >= top.s - 0.01);
  if (ties.length > 1) {
    const ordered = ties.map((t) => t.p).sort((a, b) => (b.stock - b.reserved > 0) - (a.stock - a.reserved > 0));
    return { status: 'ambiguous', candidates: ordered, category, colourAsked, label };
  }
  return { status: 'match', product: top.p, category, colourAsked, label: top.p.name };
}

/** Choose between already-named candidates ("the grey one", "pehla", "second"). */
export function pickFromCandidates(candidates, { phrase = '', colour = '', raw = '', choice = null } = {}) {
  if (choice && candidates[choice - 1]) return candidates[choice - 1];
  const r = matchProduct(candidates, { phrase, colour, raw });
  if (r.status === 'match') return r.product;
  // "grey wala": a colour is enough when only one of the named options has it.
  const colours = colourIn(makeQuery(phrase, colour, raw));
  const same = candidates.filter((c) => colours.has(c.colour));
  return same.length === 1 ? same[0] : null;
}

/** Locality resolution. null = none mentioned, {ok} or {unlisted}. */
export function matchLocality(localities, rawText) {
  const text = norm(rawText);
  if (!text) return null;
  const tokens = text.split(' ');
  const comp = text.replace(/\s/g, '');
  for (const l of localities) {
    for (const a of l.aliases) {
      const an = norm(a);
      if (!an) continue;
      if (comp.includes(an.replace(/\s/g, ''))) return { ok: l };
      if (isLatin(an) && an.length >= 5 && tokens.some((t) => isLatin(t) && t.length >= 5 && lev(t, an) <= 2)) return { ok: l };
    }
  }
  return { unlisted: rawText.trim() };
}
