// Owner routes. Every one needs a sign-in token, and only ever touches that owner's shop.
import express from 'express';
import { store } from '../state/store.js';
import { verifyToken, findShop, readShop, updateShop, version, fail } from '../state/shops.js';
import { approveOrder, rejectOrder, avail } from '../agent/inventory.js';
import { config } from '../config.js';
import { render } from '../agent/replies.js';
import { qrImagePath } from '../media/images.js';
import { unmetDemand } from '../agent/demand.js';
import { buildPending, confirmChange, cancelChange, isValidRestockDate } from '../agent/ownerUpdate.js';
import { makeProduct, productFields, sampleProducts, CATEGORIES, MAX_PRODUCTS, MAX_LOCALITIES } from '../agent/catalog.js';
import { llm, transcribe, providerStatus, synthesizeOwnerSpeech } from '../providers/index.js';
import { LANGS, normLang } from '../agent/langs.js';
import { scriptLang } from '../agent/translate.js';
import { withSession } from '../service/conversations.js';
import { upload, route, spend } from './http.js';

export const owner = express.Router();

owner.use(async (req, res, next) => {
  try {
    const shopId = await verifyToken(String(req.headers.authorization || '').replace(/^Bearer /, ''));
    if (!shopId || !(await findShop(shopId))) return res.status(401).json({ error: 'Please sign in again.' });
    req.shopId = shopId;
    return next();
  } catch (e) {
    console.error('[api]', e);
    return res.status(500).json({ error: 'Something went wrong on the server.' });
  }
});

const reading = (fn) => route((req, res) => readShop(req.shopId, () => fn(req, res)));
const writing = (fn) => route((req, res) => updateShop(req.shopId, () => fn(req, res)));

const pubProduct = (p) => ({ ...p, available: avail(p) });
const keyterms = () => [...new Set(store.products.flatMap((p) => [p.name, p.category]).concat(store.localities.map((l) => l.name)))].slice(0, 50);
const byNewest = () => [...store.calls.values()].sort((a, b) => b.startedAt - a.startedAt);

function snapshot() {
  return {
    shop: store.shop, settings: store.settings, providers: providerStatus(),
    languages: Object.values(LANGS).map((l) => ({ code: l.code, name: l.name, native: l.native })),
    products: store.products.map(pubProduct), localities: store.localities.map(({ name, charge }) => ({ name, charge })),
    categories: CATEGORIES,
    orders: store.orders, needsYou: store.needsYou, calls: byNewest(), messages: store.messages,
    pendingChanges: [...store.pendingChanges.values()].filter((c) => c.status === 'pending'),
    slots: store.slots, demand: unmetDemand(7), shopNotes: store.shopNotes,
  };
}

// The dashboard asks every few seconds; the full data is sent only after something changed.
owner.get('/state', route(async (req) => {
  const v = await version(req.shopId);
  if (req.query.v === v) return { unchanged: true, v };
  return readShop(req.shopId, () => ({ ...snapshot(), v }));
}));

/** Write missing summaries in the owner's language. The slow part runs without the shop's lock. */
async function ensureOwnerLang(shopId) {
  const todo = await readShop(shopId, () => {
    const lang = store.settings.ownerLang;
    return { lang, calls: byNewest().filter((c) => c.facts && c.endedAt && !c.summaries[lang]).slice(0, 8).map((c) => ({ id: c.id, facts: c.facts })) };
  });
  if (!todo.calls.length) return;
  const done = await Promise.all(todo.calls.map(async (c) => ({ id: c.id, text: (await llm.summarize(c.facts, todo.lang, 'owner')).text })));
  await updateShop(shopId, () => {
    for (const r of done) { const c = store.calls.get(r.id); if (c) c.summaries[todo.lang] = r.text; }
  });
}

owner.put('/settings', route(async (req) => {
  const b = req.body || {};
  const patch = {};
  if (b.callStartLang) patch.callStartLang = normLang(b.callStartLang);
  if (b.chatStartLang) patch.chatStartLang = normLang(b.chatStartLang);
  if (b.ownerLang) patch.ownerLang = normLang(b.ownerLang, 'en-IN');
  const clamp = (v, lo, hi, other) => Math.min(hi, Math.max(lo, Number(v) || other));
  if (b.confThreshold !== undefined) patch.confThreshold = clamp(b.confThreshold, 0.1, 0.95, 0.6);
  if (b.silencePromptMs) patch.silencePromptMs = clamp(b.silencePromptMs, 2000, 30000, 6000);
  if (b.silenceEndMs) patch.silenceEndMs = clamp(b.silenceEndMs, 5000, 60000, 15000);
  if (b.noiseDefault !== undefined) patch.noiseDefault = !!b.noiseDefault;
  const settings = await updateShop(req.shopId, () => { store.updateSettings(patch); return store.settings; });
  if (patch.ownerLang) await ensureOwnerLang(req.shopId).catch((e) => console.error(e));
  return settings;
}));

owner.post('/speak', route(async (req) => {
  const text = String(req.body?.text || '').trim().slice(0, 600);
  if (!text) throw fail(400, 'text required');
  await spend();
  const fallbackLang = normLang(req.body?.lang, 'en-IN');
  const transcript = String(req.body?.transcript || '').trim().slice(0, 500);
  const lang = transcript ? await llm.detectLanguage(transcript, fallbackLang) : fallbackLang;
  let spokenText = text;
  if (lang !== 'en-IN' && scriptLang(text) !== lang) {
    const translation = await llm.translateForSpeech(text, lang);
    if (translation.translated && translation.numbersMatch) spokenText = translation.text;
  }
  return { text: spokenText, lang, audio: await synthesizeOwnerSpeech({ text: spokenText, lang }) };
}));

owner.post('/ui-translations', route(async (req) => {
  const lang = normLang(req.body?.lang, 'en-IN');
  const strings = Array.isArray(req.body?.strings) ? req.body.strings.slice(0, 300).map((s) => String(s).slice(0, 240)) : [];
  if (!strings.length) throw fail(400, 'strings required');
  if (lang === 'en-IN') return { strings };
  await spend();
  const translated = await llm.translateInterface(strings, lang);
  if (!translated) throw fail(503, 'Interface translation needs a language model key.');
  return { strings: translated };
}));

// ---- orders ----
/** Order updates go into the customer's conversation, in their language, from fixed templates. */
async function notifyOrder(order, status, payment) {
  const vars = { name: order.callerName, order: order.id };
  const say = (key, extra = {}) => render(order.lang, key, { ...vars, ...extra });
  let text;
  let card = null;
  if (status === 'rejected') text = say('waRejected');
  else if (payment === 'agent') {
    const details = say('waPayAgent', { total: order.total, upi: config.payment.upiId, payee: `${store.shop.name} (DEMO)` });
    text = `${say('waApproved')}\n${details}`;
    card = { orderId: order.id, text: details, image: qrImagePath(order.id) };
  } else text = `${say('waApproved')}\n${say('waPayOwner')}`;
  // A chat stays readable after it ends; a call can only be told while it is still open.
  const done = await withSession(order.callId, async (session) => {
    if (session.ended && session.call.channel !== 'chat') return false;
    await session.orderUpdate(text, order.lang, card);
    return true;
  });
  return done?.result ? [{ channel: 'in-app', status: 'sent', text, image: card?.image || null }] : [];
}

const decideOrder = (status) => writing(async (req) => {
  const existing = store.orders.find((x) => x.id === req.params.id);
  if (!existing) throw fail(404, 'not found');
  if (existing.status !== 'pending') throw fail(409, `order already ${existing.status}`);
  const payment = status === 'approved' ? req.body?.payment : null;
  if (status === 'approved' && !['agent', 'owner'].includes(payment)) throw fail(400, "payment must be 'agent' or 'owner'");
  existing.payment = payment;
  const order = status === 'approved' ? approveOrder(existing.id) : rejectOrder(existing.id);
  for (const n of store.needsYou.filter((x) => x.orderId === order.id && x.status === 'open')) n.status = 'done';
  const messages = await notifyOrder(order, status, payment);
  if (status === 'approved') order.paymentDelivery = messages.length ? 'in-app' : 'not-delivered';
  return { order, messages };
});
owner.post('/orders/:id/approve', decideOrder('approved'));
owner.post('/orders/:id/reject', decideOrder('rejected'));

// ---- questions for the owner ----
const findNeed = (id) => {
  const n = store.needsYou.find((x) => x.id === id);
  if (!n) throw fail(404, 'not found');
  return n;
};

owner.post('/needs-you/:id/done', writing((req) => {
  const n = findNeed(req.params.id);
  n.status = 'done';
  return n;
}));

/** The owner's words, cleaned up and translated for review. Nothing is sent yet. */
owner.post('/needs-you/:id/draft', route(async (req) => {
  const lang = await readShop(req.shopId, () => findNeed(req.params.id).lang);
  const original = String(req.body?.text || '').trim().slice(0, 1000);
  if (!original) throw fail(400, 'text required');
  await spend();
  const r = await llm.translate(original, lang);
  return { original, draft: r.text, sourceLang: scriptLang(original), lang, translated: r.translated, numbersMatch: r.numbersMatch };
}));

owner.post('/needs-you/:id/reply', writing(async (req) => {
  const n = findNeed(req.params.id);
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  if (!text) throw fail(400, 'text required');
  const done = await withSession(n.callId, (session) => session.ownerReply(text));
  if (!done?.result) throw fail(409, 'the in-app conversation has ended');
  n.replies.push({ channel: 'chat', text, status: 'sent', ts: Date.now() });
  n.status = 'done';
  return { need: n, channel: 'chat' };
}));

// ---- shop details ----
owner.post('/shop-notes', writing((req) => {
  const text = String(req.body?.text || '').trim();
  if (!text || text.length > 20000) throw fail(400, 'text required (max 20,000 characters)');
  if (store.shopNotes.length >= 200) throw fail(409, 'Remove some shop details before adding more.');
  return { added: store.addNotes(text, req.body?.lang ? normLang(req.body.lang, null) : null) };
}));
owner.delete('/shop-notes/:id', writing((req) => {
  if (!store.removeNote(req.params.id)) throw fail(404, 'not found');
  return { ok: true };
}));

// ---- inventory ----
function addProducts(list) {
  if (store.products.length + list.length > MAX_PRODUCTS) throw fail(409, `A demo shop can list up to ${MAX_PRODUCTS} products.`);
  store.products.push(...list);
}
const findProduct = (id) => {
  const p = store.product(id);
  if (!p) throw fail(404, 'not found');
  return p;
};

owner.post('/products', writing((req) => {
  const product = makeProduct(req.body || {}, store.products);
  addProducts([product]);
  return pubProduct(product);
}));
owner.post('/products/sample', writing(() => {
  const list = sampleProducts(store.products);
  if (!list.length) throw fail(409, 'The sample furniture is already listed.');
  addProducts(list);
  return { added: list.length };
}));
owner.put('/products/:id', writing((req) => {
  const p = findProduct(req.params.id);
  const { price, stock } = productFields({ ...p, ...req.body });
  if (stock < p.reserved) throw fail(409, `${p.reserved} are reserved for pending bookings.`);
  Object.assign(p, { price, stock });
  if (p.stock > 0) p.restockDate = null;
  return pubProduct(p);
}));
owner.delete('/products/:id', writing((req) => {
  const p = findProduct(req.params.id);
  if (store.orders.some((o) => o.status === 'pending' && o.items.some((i) => i.productId === p.id))) throw fail(409, 'Approve or reject its pending booking first.');
  store.products = store.products.filter((x) => x.id !== p.id);
  return { ok: true };
}));
owner.put('/inventory/:id/restock', writing((req) => {
  const p = findProduct(req.params.id);
  const date = req.body?.date || null;
  if (date && !isValidRestockDate(date)) throw fail(400, 'date must be today or later (YYYY-MM-DD)');
  p.restockDate = date;
  return pubProduct(p);
}));

// ---- delivery areas ----
owner.post('/localities', writing((req) => {
  const name = String(req.body?.name || '').replace(/[<>{}]/g, '').trim().slice(0, 40);
  const charge = Math.round(Number(req.body?.charge));
  if (name.length < 2 || !Number.isFinite(charge) || charge < 0 || charge > 100000) throw fail(400, 'Enter an area name and a delivery charge (0 for free).');
  const existing = store.localities.find((l) => l.name.toLowerCase() === name.toLowerCase());
  if (existing) existing.charge = charge;
  else {
    if (store.localities.length >= MAX_LOCALITIES) throw fail(409, `Up to ${MAX_LOCALITIES} delivery areas.`);
    store.localities.push({ name, charge, aliases: [name.toLowerCase()] });
  }
  return { ok: true };
}));
owner.delete('/localities/:name', writing((req) => {
  const before = store.localities.length;
  store.localities = store.localities.filter((l) => l.name !== req.params.name);
  if (store.localities.length === before) throw fail(404, 'not found');
  return { ok: true };
}));

// ---- owner voice ----
async function pendingFrom(shopId, text, lang) {
  const raw = await readShop(shopId, () => llm.parseOwnerUpdate(text));
  return updateShop(shopId, () => buildPending({ transcript: text, lang, raw }));
}
const heard = async (req) => {
  if (!req.file) throw fail(400, 'audio required');
  if (providerStatus().stt === 'mock') throw fail(503, 'Voice needs a Sarvam API key. Type or upload a text file instead.');
  await spend();
  const terms = await readShop(req.shopId, keyterms);
  return transcribe({ audio: req.file.buffer, mime: req.file.mimetype, langHint: null, keyterms: terms });
};
/** One clip (30 s max for Sarvam) to text, for shop details and spoken replies. */
owner.post('/transcribe', upload.single('audio'), route(async (req) => {
  const stt = await heard(req);
  if (stt.error) throw fail(502, 'Speech-to-text failed. Try again.');
  return { text: stt.text, lang: stt.lang };
}));
owner.post('/voice', upload.single('audio'), route(async (req) => {
  const stt = await heard(req);
  if (!stt.text) return { error: 'unclear', message: "Couldn't hear that clearly. Try again or type it." };
  return pendingFrom(req.shopId, stt.text, stt.lang);
}));
owner.post('/text', route(async (req) => {
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  if (!text) throw fail(400, 'text required');
  await spend();
  return pendingFrom(req.shopId, text, null);
}));
const resolveChange = (fn) => writing((req) => {
  const c = fn(req.params.id);
  if (!c) throw fail(404, 'not found');
  return c;
});
owner.post('/changes/:id/confirm', resolveChange(confirmChange));
owner.post('/changes/:id/cancel', resolveChange(cancelChange));

owner.get('/demand', reading((req) => unmetDemand(Number(req.query.days) || 7)));
