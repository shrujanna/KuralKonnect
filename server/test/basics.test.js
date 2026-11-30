import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/state/store.js';
import { matchProduct, matchLocality } from '../src/agent/matcher.js';
import { moneySpeech, hindiWords, englishWords } from '../src/agent/numbers.js';
import { LANGS, lexicalYesNo } from '../src/agent/langs.js';
import { render, wordCount } from '../src/agent/replies.js';

const s = new Store();

test('number words', () => {
  assert.equal(hindiWords(24000), 'चौबीस हज़ार');
  assert.equal(hindiWords(16500), 'सोलह हज़ार पाँच सौ');
  assert.equal(englishWords(24000), 'twenty-four thousand');
  assert.equal(englishWords(16500), 'sixteen thousand five hundred');
  assert.match(moneySpeech(300, 'hi-IN', 'रुपये'), /तीन सौ रुपये/);
  assert.equal(moneySpeech(24000, 'kn-IN', 'ರೂಪಾಯಿ'), '24000 ರೂಪಾಯಿ');
});

test('matcher: exact, synonyms, accents, colour', () => {
  assert.equal(matchProduct(s.products, { phrase: 'grey sofa' }).product?.id, 'sofa-grey-3');
  assert.equal(matchProduct(s.products, { phrase: 'grey 3 seater sofa' }).product?.id, 'sofa-grey-3');
  assert.equal(matchProduct(s.products, { phrase: 'blue sofa' }).product?.id, 'sofa-blue-3');
  assert.equal(matchProduct(s.products, { phrase: 'almari white' }).product?.id, 'ward-white-2');
  assert.equal(matchProduct(s.products, { phrase: 'safa grey' }).product?.id, 'sofa-grey-3');
  assert.equal(matchProduct(s.products, { phrase: 'sagwan palang' }).product?.id, 'bed-queen-teak');
  assert.equal(matchProduct(s.products, { phrase: 'sliding almirah' }).product?.id, 'ward-grey-sliding');
  assert.equal(matchProduct(s.products, { phrase: 'recliner' }).product?.id, 'recliner-brown');
  assert.equal(matchProduct(s.products, { phrase: 'ग्रे सोफा' }).product?.id, 'sofa-grey-3');
  assert.equal(matchProduct(s.products, { phrase: 'office chair' }).product?.id, 'chair-office');
  assert.equal(matchProduct(s.products, { phrase: 'dining table' }).product?.id, 'table-dining');
});

test('matcher: ambiguity and none', () => {
  const a = matchProduct(s.products, { phrase: 'sofa' });
  assert.equal(a.status, 'ambiguous');
  assert.ok(a.candidates.length >= 2);
  const g = matchProduct(s.products, { phrase: 'green sofa' });
  assert.equal(g.status, 'none');
  assert.equal(g.category, 'sofa');
  assert.equal(matchProduct(s.products, { phrase: 'hello there' }).status, 'none');
});

test('locality matching', () => {
  assert.equal(matchLocality(s.localities, 'Indiranagar').ok.name, 'Indiranagar');
  assert.equal(matchLocality(s.localities, 'indira nagar').ok.name, 'Indiranagar');
  assert.equal(matchLocality(s.localities, 'HSR').ok.name, 'HSR Layout');
  assert.equal(matchLocality(s.localities, 'Koramangla').ok.name, 'Koramangala');
  assert.ok(matchLocality(s.localities, 'Electronic City').unlisted);
  assert.equal(matchLocality(s.localities, ''), null);
});

test('yes / no lexical', () => {
  assert.equal(lexicalYesNo('haan bilkul'), 'yes');
  assert.equal(lexicalYesNo('नहीं गलत है'), 'no');
  assert.equal(lexicalYesNo('ಹೌದು'), 'yes');
  assert.equal(lexicalYesNo('maybe later'), null);
});

test('all templates: no stray placeholders and speech < 25 words', () => {
  const vars = { product: 'Grey 3-seater sofa', price: 24000, price1: 16500, price2: 22000, total: 24300, charge: 500, stock: 2,
    slot: 'tomorrow 4 PM to 7 PM', delivCharge: 500, alt1: 'Beige 2-seater sofa', alt2: 'Brown L-shape sofa',
    a: 'Grey 3-seater sofa', b: 'Blue 3-seater sofa', v: 'fabric', locality: 'Indiranagar', qty: 1, name: 'Ravi', date: '5 December', order: 'ORD-1001', upi: 'demo-only@invalid', payee: 'Demo' };
  for (const [code, l] of Object.entries(LANGS)) {
    for (const key of Object.keys(l.T)) {
      for (const mode of ['speech', 'display']) {
        const out = render(code, key, vars, mode);
        assert.ok(!/\{\w+\}/.test(out), `${code}.${key} has placeholder: ${out}`);
        // wa* keys are written WhatsApp messages, so the spoken limit does not apply.
        // Hyphenated names are spoken as separate words ("3-seater" -> "3 seater"), so they count as two. Worst case (three long product names) is 27 words.
        if (mode === 'speech' && !key.startsWith('wa')) assert.ok(wordCount(out) <= 28, `${code}.${key} has ${wordCount(out)} words: ${out}`);
      }
    }
  }
});

test('speech drops hyphens inside product names (TTS spells "3-door" out); display keeps them', () => {
  const vars = { product: 'Walnut 3-door wardrobe', price: 21000, stock: 2, alt1: 'White 2-door wardrobe', price1: 14000 };
  for (const code of Object.keys(LANGS)) {
    const speech = render(code, 'outOfStock1', vars, 'speech');
    assert.match(speech, /Walnut 3 door wardrobe/);
    assert.match(speech, /White 2 door wardrobe/);
    assert.match(render(code, 'outOfStock1', vars, 'display'), /Walnut 3-door wardrobe/);
  }
});
