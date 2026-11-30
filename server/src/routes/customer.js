// Public routes: the shop directory, sign-up, sign-in and customer conversations.
import express from 'express';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { store } from '../state/store.js';
import { listShops, findShop, createShop, login, readShop, fail } from '../state/shops.js';
import { kvKind } from '../state/kv.js';
import { startConversation, act, eventsSince, addSpeech } from '../service/conversations.js';
import { sampleQrText } from '../media/images.js';
import { transcribe, providerStatus } from '../providers/index.js';
import { upload, route, clientIp, limit, spend } from './http.js';

export const customer = express.Router();

const pubShop = ({ id, name, area, city, demo }) => ({ id, name, area, city, demo: !!demo });
const keyterms = () => [...new Set(store.products.flatMap((p) => [p.name, p.category]).concat(store.localities.map((l) => l.name)))].slice(0, 50);
const cursor = (v) => Math.max(0, Number(v) || 0);

async function shopOr404(id) {
  const shop = await findShop(id);
  if (!shop) throw fail(404, 'No such shop.');
  return shop;
}

customer.get('/health', route(() => ({ ok: true, storage: kvKind(), providers: providerStatus() })));
customer.get('/shops', route(async () => (await listShops()).map(pubShop)));

customer.post('/shops', route(async (req) => {
  await limit(`signup:${clientIp(req)}`, config.limits.newShopsPerHour, 3600, 'Too many new shops from this network. Try again in an hour.');
  const shop = await createShop(req.body || {});
  return login(shop.name, req.body.password);
}));

customer.post('/login', route(async (req) => {
  await limit(`login:${clientIp(req)}`, 30, 600, 'Too many sign-in attempts. Try again in a few minutes.');
  return login(req.body?.name, req.body?.password);
}));

customer.get('/shops/:shop', route(async (req) => {
  const shop = await shopOr404(req.params.shop);
  return readShop(shop.id, () => {
    const { callStartLang, chatStartLang, silencePromptMs, silenceEndMs, noiseDefault } = store.settings;
    return { shop: pubShop(shop), providers: providerStatus(), settings: { callStartLang, chatStartLang, silencePromptMs, silenceEndMs, noiseDefault } };
  });
}));

customer.post('/shops/:shop/calls', route(async (req) => {
  const shop = await shopOr404(req.params.shop);
  await spend();
  const { channel, startLang, noise, speak } = req.body || {};
  const result = await startConversation(shop.id, { channel, startLang, noise });
  return speak ? addSpeech(result) : result;
}));

customer.get('/shops/:shop/calls/:call', route(async (req) => {
  const after = cursor(req.query.after);
  const result = await eventsSince(req.params.shop, req.params.call, after);
  // after=0 reloads a conversation's history, which should stay silent.
  return req.query.speak === '1' && after > 0 ? addSpeech(result) : result;
}));

const open = (session) => { if (session.ended) throw fail(409, 'This conversation has ended.'); return session; };

customer.post('/shops/:shop/calls/:call/text', route(async (req) => {
  const text = String(req.body?.text || '').trim().slice(0, 500);
  if (!text) throw fail(400, 'text required');
  await spend();
  const result = await act(req.params.shop, req.params.call, cursor(req.body.after), (s) => open(s).handleUtterance({ text, lang: null, confidence: 1, typed: true }));
  return req.body.speak ? addSpeech(result) : result;
}));

customer.post('/shops/:shop/calls/:call/utterance', upload.single('audio'), route(async (req) => {
  if (!req.file) throw fail(400, 'audio required');
  await spend();
  // Check the conversation exists, then transcribe without holding the shop's lock.
  const terms = await readShop(req.params.shop, () => {
    if (!store.sessions.has(req.params.call)) throw fail(404, 'This conversation is no longer available.');
    return keyterms();
  });
  const stt = await transcribe({ audio: req.file.buffer, mime: req.file.mimetype || req.body.mime, langHint: null, keyterms: terms });
  const result = await act(req.params.shop, req.params.call, cursor(req.body.after), (s) => open(s).handleUtterance({ text: stt.text, lang: stt.lang, confidence: stt.confidence }));
  return req.body.speak === '1' ? addSpeech(result) : result;
}));

const ACTIONS = {
  end: (s) => s.end('caller_ended'),
  silencePrompt: (s) => s.silencePrompt(),
  silenceEnd: (s) => s.silenceEnd(),
  noise: (s, body) => { s.call.noise = !!body.on; },
};

customer.post('/shops/:shop/calls/:call/action', route(async (req) => {
  const run = Object.hasOwn(ACTIONS, req.body?.type) ? ACTIONS[req.body.type] : null;
  if (!run) throw fail(400, 'unknown action');
  const result = await act(req.params.shop, req.params.call, cursor(req.body.after), (s) => run(s, req.body));
  return req.body.speak ? addSpeech(result) : result;
}));

customer.get('/shops/:shop/qr/:file', route(async (req, res) => {
  const shop = await shopOr404(req.params.shop);
  const text = await readShop(shop.id, () => {
    const order = store.orders.find((o) => `${o.id}.png` === req.params.file);
    return order ? sampleQrText(order.id) : null;
  });
  if (!text) throw fail(404, 'not found');
  res.type('png').send(await QRCode.toBuffer(text, { width: 480, margin: 3 }));
}));
