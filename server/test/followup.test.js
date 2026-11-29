import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import WebSocket from 'ws';
import { newCall } from './helpers.js';
import { api } from '../src/routes/api.js';
import { attachHub } from '../src/ws/hub.js';
import { mediaRouter, sampleQrText } from '../src/media/images.js';
import { normPhone } from '../src/agent/phone.js';
import { parseRestockDate } from '../src/agent/nlu.mock.js';
import { changesFromRules, buildPending, confirmChange } from '../src/agent/ownerUpdate.js';
import { sameNumbers } from '../src/agent/translate.js';
import { isoDate } from '../src/state/seed.js';

const inDays = (n) => { const d = new Date(); return isoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };

test('phone numbers are normalised or rejected', () => {
  assert.equal(normPhone('98765 43210'), '+919876543210');
  assert.equal(normPhone('+91-9876543210'), '+919876543210');
  assert.equal(normPhone('+14155238886'), '+14155238886');
  for (const bad of ['12345', '1234567890', '+91 12345', '', null]) assert.equal(normPhone(bad), null, String(bad));
});

test('shop questions: answered from owner-approved details only', async () => {
  const { say, store } = newCall('en-IN');
  store.addNotes('We are open 10 AM to 9 PM, all days.\nSofas have a 1 year warranty.');
  assert.equal(await say('what time do you close?'), 'We are open 10 AM to 9 PM, all days.');
  assert.equal(await say('is there any warranty'), 'Sofas have a 1 year warranty.');
  assert.equal(store.needsYou.length, 0);
});

test('unknown question goes to the owner with the exact question and caller details', async () => {
  const { say, store, s } = newCall('en-IN');
  assert.match(await say('do you offer assembly at home?'), /owner will get back to you/i);
  const [need] = store.needsYou;
  assert.equal(need.type, 'question');
  assert.equal(need.question, 'do you offer assembly at home?');
  assert.equal(need.phone, '+919876543210');
  assert.equal(need.lang, 'en-IN');
  await s.end();
  assert.match(store.messages[0].text, /Still open: do you offer assembly at home\?/);
});

test('a note in another language is not read out untranslated', async () => {
  const { say, store } = newCall('en-IN');
  store.addNotes('वारंटी एक साल की है।');
  assert.match(await say('what about warranty'), /owner will get back to you/i);
});

test('name step: a question is answered, not saved as the name', async () => {
  for (const q of ['what is the size', 'which material is it', 'do you give warranty', 'delivery charge kitna hai']) {
    const { say, s } = newCall('en-IN');
    await say('grey sofa available?');
    await say('book it, tomorrow to Indiranagar');
    const r = await say(q);
    assert.match(r, /May I have your name\?$/, q);
    assert.equal(s.cart.name, null, q);
    assert.match(await say('Ravi Kumar'), /Is that correct/, q);
    assert.equal(s.cart.name, 'Ravi Kumar');
  }
});

test('demo path: "book it" on a sold-out item asks which alternative; short turns keep the language', async () => {
  const { say, s } = newCall('hi-IN');
  await say('Bhaiya, woh grey sofa available hai? Kal Indiranagar deliver kar sakte ho?');
  await say('Blue sofa available hai?');
  assert.match(await say('Book it'), /Grey 3-seater sofa या Beige 2-seater sofa/);
  await say('grey wala');
  assert.match(await say('Book it'), /नाम/);
  assert.match(await say('Ravi'), /सही है/);
  assert.equal(s.call.mainLang, 'hi-IN');
});

test('out of stock: restock date only when the owner gave one, then catalog on request', async () => {
  const a = newCall('en-IN');
  assert.match(await a.say('blue sofa available?'), /restock date isn't confirmed.*catalog/);
  assert.equal(a.store.messages.length, 0); // nothing sent without a yes
  assert.match(await a.say('yes please'), /sending the catalog/);
  const sent = a.store.messages.filter((m) => m.kind === 'catalog');
  assert.ok(sent.length > 1);
  const images = sent.filter((m) => m.image);
  assert.ok(images.every((m) => m.image.startsWith('/media/product/sofa-')));
  assert.ok(!images.some((m) => m.image.includes('sofa-blue-3')), 'sold-out item is not in the catalog');

  const b = newCall('en-IN');
  b.store.product('sofa-blue-3').restockDate = inDays(5);
  assert.match(await b.say('blue sofa available?'), /back in stock on \d+ \w+/);
  b.store.product('sofa-blue-3').restockDate = inDays(-1);
  const c = await b.say('blue sofa available?');
  assert.match(c, /isn't confirmed/, 'a past date is not promised');
});

test('declining the catalog sends nothing; asking for it later does', async () => {
  const { say, store } = newCall('en-IN');
  await say('blue sofa available?');
  assert.match(await say('no'), /Which product/);
  assert.equal(store.messages.length, 0);
  assert.match(await say('send me the catalog'), /sending the catalog/);
  assert.ok(store.messages.length > 1);
});

test('owner voice update can set a restock date; adding stock clears it', () => {
  const { store } = newCall('en-IN');
  assert.equal(parseRestockDate('blue sofa will be back on 2030-01-05'), '2030-01-05');
  assert.equal(parseRestockDate('blue sofa 3 din mein aayega'), inDays(3));
  assert.equal(parseRestockDate('naye recliners aaye hain'), null);
  const p = buildPending({ transcript: 'x', raw: changesFromRules(`blue sofa will be back on ${inDays(6)}`) });
  assert.deepEqual(p.items.map((i) => [i.productId, i.field, i.to]), [['sofa-blue-3', 'restock', inDays(6)]]);
  assert.ok(!store.product('sofa-blue-3').restockDate);
  confirmChange(p.id);
  assert.equal(store.product('sofa-blue-3').restockDate, inDays(6));
  confirmChange(buildPending({ transcript: 'y', raw: { changes: [{ productId: 'sofa-blue-3', field: 'stock', value: 2, mode: 'set' }] } }).id);
  assert.equal(store.product('sofa-blue-3').restockDate, null);
});

test('silence clock stops while the caller speaks and restarts afterwards', async () => {
  const { s, log } = newCall('en-IN');
  s.settings.silencePromptMs = 40; s.settings.silenceEndMs = 100;
  await s.start();
  s.agentDonePlaying();
  s.callerActivity('speaking');
  await new Promise((r) => setTimeout(r, 180));
  assert.equal(s.ended, false);
  assert.ok(!log.agent.some((t) => t.key === 'areYouThere'));
  s.callerActivity('idle');
  await new Promise((r) => setTimeout(r, 220));
  assert.equal(s.call.status, 'dropped');
});

test('translation safety net notices changed numbers', () => {
  assert.ok(sameNumbers('Price is 24,000, delivery in 2 days', '2 दिन में delivery, price 24000'));
  assert.ok(!sameNumbers('price 24000', 'price 2400'));
});

// ---------- API + WebSocket (mock mode: nothing is sent anywhere) ----------
async function withServer(fn) {
  const app = express();
  app.use(express.json()); app.use('/api', api); app.use(mediaRouter());
  const server = http.createServer(app);
  const wss = attachHub(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, body, method = 'POST') => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  try { await fn({ base, call }); } finally {
    wss.clients.forEach((c) => c.terminate()); wss.close(); server.closeAllConnections(); server.close();
  }
}

async function book() {
  const c = newCall('en-IN');
  await c.say('grey sofa available?');
  await c.say('book it, tomorrow to Domlur');
  await c.say('Ravi');
  await c.say('yes');
  return c;
}

test('approve: agent sends payment details with a sample QR, once', async () => {
  await withServer(async ({ base, call }) => {
    const { store } = await book(); // caller never ends or opts in to anything
    const id = store.orders[0].id;
    assert.equal((await call(`/api/orders/${id}/approve`, {})).status, 400);
    const r = await call(`/api/orders/${id}/approve`, { payment: 'agent' });
    assert.equal(r.status, 200);
    const [msg] = r.body.messages;
    assert.equal(msg.kind, 'payment');
    assert.match(msg.text, /₹24,300.*demo-only@invalid.*DEMO/s);
    assert.equal(msg.image, `/media/qr/${id}.png`);
    const qr = await fetch(base + msg.image);
    assert.equal(qr.headers.get('content-type'), 'image/png');
    assert.ok(!sampleQrText(id).includes('upi://'));
    assert.equal((await call(`/api/orders/${id}/approve`, { payment: 'agent' })).status, 409);
    assert.equal(store.messages.length, 1);
    const photo = await fetch(`${base}/media/product/sofa-grey-3.png`);
    assert.equal(photo.status, 200);
    assert.equal((await fetch(`${base}/media/product/..%2F..%2Fpackage.json`)).status, 404);
  });
});

test('approve with "I\'ll handle payment" sends no payment details; reject apologises', async () => {
  await withServer(async ({ call }) => {
    let { store } = await book();
    let r = await call(`/api/orders/${store.orders[0].id}/approve`, { payment: 'owner' });
    assert.match(r.body.messages[0].text, /owner will contact you about payment/);
    assert.equal(r.body.messages[0].image, null);
    assert.doesNotMatch(r.body.messages[0].text, /UPI/);
    ({ store } = await book());
    r = await call(`/api/orders/${store.orders[0].id}/reject`);
    assert.match(r.body.messages[0].text, /couldn't confirm/);
  });
});

test('owner reply: draft sends nothing; WhatsApp and callback deliver the reviewed text', async () => {
  await withServer(async ({ base, call }) => {
    const { say, store } = newCall('en-IN');
    await say('do you offer assembly at home?');
    const need = store.needsYou[0];

    const d = await call(`/api/needs-you/${need.id}/draft`, { text: 'yes assembly is free' });
    assert.equal(d.body.translated, false); // no LLM in mock mode, and the UI is told so
    assert.equal(store.messages.length, 0);

    // no caller screen open
    let r = await call(`/api/needs-you/${need.id}/reply`, { text: 'Yes, assembly is free.', channel: 'call' });
    assert.equal(r.body.callback.status, 'unavailable');
    assert.equal(r.body.message.status, 'simulated');
    assert.match(r.body.message.text, /Yes, assembly is free\./);
    assert.equal(need.status, 'done');
    need.status = 'open';

    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=caller`);
    const inbox = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      inbox.push(m);
      if (m.type === 'callback.ring') ws.send(JSON.stringify({ type: 'callback.answer', id: m.payload.id }));
    });
    await new Promise((res) => ws.on('open', res));
    ws.send(JSON.stringify({ type: 'caller.register', phone: need.phone }));
    await new Promise((res) => setTimeout(res, 50));

    r = await call(`/api/needs-you/${need.id}/reply`, { text: 'Yes, assembly is free.', channel: 'call' });
    assert.equal(r.body.callback.status, 'ringing');
    await new Promise((res) => setTimeout(res, 150));
    assert.match(inbox.find((m) => m.type === 'callback.audio').payload.speech, /calling you back\. Yes, assembly is free\./);
    assert.equal(need.status, 'done');
    assert.equal(need.replies.at(-1).status, 'answered');
    assert.equal(need.replies.at(-1).whatsapp, 'simulated');
    assert.equal(store.messages.filter((m) => m.kind === 'reply').length, 2); // one copy per callback

    // A copy that fails later never hides an answered call, but reopens an unconnected one.
    const [answeredCopy, unavailableCopy] = [need.replies.at(-1), need.replies[0]].map((x) => store.messages.find((m) => m.id === x.messageId));
    store.updateMessage(Object.assign(answeredCopy, { status: 'failed' }));
    assert.equal(need.status, 'done');
    store.updateMessage(Object.assign(unavailableCopy, { status: 'failed' }));
    assert.equal(need.status, 'open');
    assert.equal(need.replies[0].status, 'unavailable');
    assert.equal(need.replies[0].whatsapp, 'failed');

    r = await call(`/api/needs-you/${need.id}/reply`, { text: 'Yes, assembly is free.', channel: 'whatsapp' });
    assert.equal(r.body.message.status, 'simulated');
    await new Promise((res) => setTimeout(res, 50));
    assert.match(inbox.find((m) => m.type === 'message').payload.text, /Reply from Sharma Furniture:\nYes, assembly is free\./);
  });
});

test('calls over WebSocket need a valid number; shop details and restock APIs validate input', async () => {
  await withServer(async ({ base, call }) => {
    newCall('en-IN');
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=caller`);
    await new Promise((res) => ws.on('open', res));
    const first = new Promise((res) => ws.once('message', (raw) => res(JSON.parse(raw))));
    ws.send(JSON.stringify({ type: 'call.start', phone: '123' }));
    assert.equal((await first).type, 'error');

    const added = await call('/api/shop-notes', { text: 'We are open 10 to 9. No returns after 7 days.' });
    assert.equal(added.body.added.length, 2);
    assert.equal((await call(`/api/shop-notes/${added.body.added[0].id}`, null, 'DELETE')).status, 200);
    assert.equal((await call('/api/shop-notes', { text: ' ' })).status, 400);
    assert.equal((await call('/api/inventory/sofa-blue-3/restock', { date: '2020-01-01' }, 'PUT')).status, 400);
    assert.equal((await call('/api/inventory/sofa-blue-3/restock', { date: inDays(2) }, 'PUT')).body.restockDate, inDays(2));
  });
});
