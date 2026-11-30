import test from 'node:test';
import assert from 'node:assert/strict';
import { newCall } from './helpers.js';

test('greeting is in the vendor-configured language', async () => {
  const { s, log } = newCall('kn-IN');
  await s.start();
  assert.match(log.agent[0].text, /ನಮಸ್ಕಾರ/);
  const h = newCall('hi-IN'); await h.s.start();
  assert.match(h.log.agent[0].text, /नमस्ते/);
});

test('in stock: price, stock, nearest open slot, delivery charge + card', async () => {
  const { say, log } = newCall('en-IN');
  const r = await say('Is the grey 3-seater sofa available? Can you deliver tomorrow to Domlur?');
  assert.match(r, /Grey 3-seater sofa is available, ₹24,000/);
  assert.match(r, /2 in stock/);
  assert.match(r, /tomorrow 4 PM to 7 PM/); // tomorrow morning is full
  assert.match(r, /₹300/);
  assert.equal(log.cards.find((c) => c.kind === 'product').product.id, 'sofa-grey-3');
});

test('Hinglish request, Indiranagar free delivery, reply in Hindi', async () => {
  const { say } = newCall('hi-IN');
  const r = await say('Bhaiya, woh grey sofa available hai? Kal Indiranagar deliver kar sakte ho?');
  assert.match(r, /Grey 3-seater sofa available है, ₹24,000/);
  assert.match(r, /delivery free/);
});

test('out of stock: two closest alternatives with cards', async () => {
  const { say, log } = newCall('en-IN');
  const r = await say('Do you have the blue sofa available?');
  assert.match(r, /Blue 3-seater sofa is out of stock/);
  const cards = log.cards.filter((c) => c.kind === 'product').map((c) => c.product.id);
  // Blue 3-seater is 22,000: nearest in-stock sofas are Grey 24,000 and Brown L 32,000 / Beige 16,500
  assert.deepEqual(cards.slice(1).sort(), ['sofa-beige-2', 'sofa-grey-3'].sort());
});

test('ambiguity names both products', async () => {
  const { say } = newCall('en-IN');
  const r = await say('do you have a sofa available');
  assert.match(r, /sofa or .*sofa\? Which one/);
});

test('follow-ups answered from inventory only; unknown goes to owner', async () => {
  const { say, store } = newCall('en-IN');
  await say('grey sofa available?');
  assert.match(await say('what is the size?'), /210 x 90 x 85 cm/);
  assert.match(await say('which material is it made of'), /fabric upholstery/);
  assert.match(await say('delivery charge to Whitefield'), /₹900/);
  assert.equal(store.needsYou.length, 0);
});

test('handoff: bargaining, complaint, human, payment, unlisted locality', async () => {
  for (const [text, re] of [
    ['can you give a discount on this sofa', /owner will get back to you/],
    ['I have a complaint about my last order', /owner will get back to you/],
    ['I want to talk to owner', /owner will get back to you/],
    ['Can I pay by UPI or EMI?', /owner will get back to you/],
  ]) {
    const { say, store } = newCall('en-IN');
    assert.match(await say(text), re);
    assert.equal(store.needsYou.length, 1, text);
  }
  const c = newCall('en-IN');
  await c.say('grey sofa available?');
  assert.match(await c.say('deliver to Electronic City please'), /owner will get back to you/);
  assert.match(c.store.needsYou[0].reason, /unlisted locality/);
});

test('full booking: read back, name, only yes books, order pending, stock reserved', async () => {
  const { say, store, s } = newCall('en-IN');
  await say('grey 3 seater sofa available?');
  let r = await say('I want to book it, deliver tomorrow to Indiranagar');
  assert.match(r, /name/i);
  r = await say('My name is Ravi');
  assert.match(r, /1 Grey 3-seater sofa, ₹24,000, tomorrow 4 PM to 7 PM, to Indiranagar\. Is that correct/);
  assert.equal(store.orders.length, 0); // nothing booked before a clear yes
  r = await say('hmm let me think');
  assert.match(r, /Is that correct/);
  assert.equal(store.orders.length, 0);
  r = await say('yes');
  assert.match(r, /Ravi, your order is placed/);
  assert.equal(store.orders.length, 1);
  assert.equal(store.orders[0].status, 'pending');
  assert.equal(store.product('sofa-grey-3').reserved, 1);
  assert.equal(store.product('sofa-grey-3').stock, 2);
  assert.ok(store.needsYou.some((n) => n.type === 'approval'));
  assert.equal(s.call.orderId, store.orders[0].id);
});

test('misheard detail: "no" asks which, re-asks only that', async () => {
  const { say, store } = newCall('en-IN');
  await say('grey sofa available?');
  await say('book it, tomorrow to Indiranagar');
  await say('Ravi');
  let r = await say('no');
  assert.match(r, /Which detail is wrong/);
  r = await say('the locality is wrong');
  assert.match(r, /Which area/);
  r = await say('Domlur');
  assert.match(r, /to Domlur\. Is that correct/);
  assert.equal(store.orders.length, 0);
  r = await say('yes');
  assert.equal(store.orders[0].locality, 'Domlur');
  assert.equal(store.orders[0].total, 24300);
});

test('close: asks for more questions, then permission to end; call details go to the customer, summary to the owner', async () => {
  const { say, store, s, log } = newCall('en-IN');
  await say('grey sofa available? deliver tomorrow to Indiranagar');
  assert.match(await say('thank you'), /any other questions/);
  assert.ok(!log.closing);
  assert.match(await say('no'), /okay if I end the call/);
  assert.ok(!log.closing);
  assert.match(await say('yes'), /send these call details on WhatsApp/);
  assert.ok(log.closing);
  await s.end();
  assert.ok(s.call.summarySent);
  assert.ok(s.call.oneLine);
  assert.equal(store.messages.length, 1);
  assert.equal(store.messages[0].phone, '+919876543210');
  assert.equal(store.messages[0].status, 'simulated');
  assert.match(store.messages[0].text, /Grey 3-seater sofa: ₹24,000/);
  assert.match(store.messages[0].text, /210 x 90 x 85 cm/);
});

test('noise: low confidence twice -> callback + Needs you', async () => {
  const { s, log, store } = newCall('hi-IN');
  await s.handleUtterance({ text: 'mmm', confidence: 0.3 });
  assert.match(log.agent.at(-1).text, /आवाज़ साफ़ नहीं आई/);
  await s.handleUtterance({ text: '', confidence: 0 });
  assert.match(log.agent.at(-1).text, /Owner आपसे संपर्क करेंगे/);
  assert.equal(store.needsYou[0].type, 'audio');
});

test('language: reply follows caller language with hysteresis', async () => {
  const { s, say } = newCall('hi-IN');
  await s.handleUtterance({ text: 'ನನಗೆ grey sofa ಬೇಕು', typed: true });
  assert.equal(s.call.mainLang, 'kn-IN');
  await s.handleUtterance({ text: 'what is the price', typed: true });
  assert.equal(s.call.mainLang, 'kn-IN'); // one English sentence does not flip it
});

test('silence: 6s prompt then 15s end, call logged as dropped', async () => {
  const { s, log, store } = newCall('en-IN');
  s.settings.silencePromptMs = 30; s.settings.silenceEndMs = 80;
  await s.start();
  s.agentDonePlaying();
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(log.agent.some((t) => t.key === 'areYouThere'));
  assert.ok(log.agent.some((t) => t.key === 'endSilence'));
  assert.equal(s.call.status, 'dropped');
  assert.ok(store.needsYou.some((n) => n.type === 'dropped'));
});

test('owner voice update: example from the brief', async () => {
  const { store } = newCall('en-IN');
  const { changesFromRules, buildPending, confirmChange } = await import('../src/agent/ownerUpdate.js');
  const raw = changesFromRules('Grey sofa sold out, naye recliners aaye hain, 24,000 rupaye');
  const pending = buildPending({ transcript: 'x', lang: null, raw });
  assert.deepEqual(pending.items.map((i) => [i.productId, i.field, i.from, i.to]),
    [['sofa-grey-3', 'stock', 2, 0], ['recliner-brown', 'price', 19500, 24000]]);
  assert.equal(pending.unclear.length, 0);
  assert.equal(store.product('sofa-grey-3').stock, 2); // nothing saved before Confirm
  confirmChange(pending.id);
  assert.equal(store.product('sofa-grey-3').stock, 0);
  assert.equal(store.product('recliner-brown').price, 24000);
});
