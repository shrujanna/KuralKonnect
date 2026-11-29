import express from 'express';
import multer from 'multer';
import { store } from '../state/store.js';
import { sessions } from '../ws/hub.js';
import { approveOrder, rejectOrder, avail } from '../agent/inventory.js';
import { config } from '../config.js';
import { render } from '../agent/replies.js';
import { qrImagePath } from '../media/images.js';
import { ringCustomer, isRinging, resetCallbacks } from '../ws/callbacks.js';
import { unmetDemand } from '../agent/demand.js';
import { buildPending, confirmChange, cancelChange, isValidRestockDate } from '../agent/ownerUpdate.js';
import { llm, transcribe, sender, providerStatus } from '../providers/index.js';
import { LANGS, normLang } from '../agent/langs.js';
import { PRODUCTS } from '../state/seed.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
export const api = express.Router();

const pubProduct = (p) => ({ ...p, available: avail(p) });
const keyterms = () => [...new Set(PRODUCTS.flatMap((p) => [p.name, p.category]).concat(store.localities.map((l) => l.name)))].slice(0, 50);

function snapshot() {
  return {
    shop: store.shop, settings: store.settings, providers: providerStatus(),
    languages: Object.values(LANGS).map((l) => ({ code: l.code, name: l.name, native: l.native })),
    products: store.products.map(pubProduct),
    orders: store.orders, needsYou: store.needsYou,
    calls: [...store.calls.values()].sort((a, b) => b.startedAt - a.startedAt),
    messages: store.messages,
    pendingChanges: [...store.pendingChanges.values()].filter((c) => c.status === 'pending'),
    slots: store.slots, demand: unmetDemand(7), shopNotes: store.shopNotes,
  };
}

api.get('/health', (_req, res) => res.json({ ok: true, providers: providerStatus() }));
api.get('/state', (_req, res) => res.json(snapshot()));

api.put('/settings', async (req, res) => {
  const b = req.body || {};
  const patch = {};
  if (b.startLang) patch.startLang = normLang(b.startLang);
  if (b.ownerLang) patch.ownerLang = normLang(b.ownerLang, 'en-IN');
  if (b.confThreshold !== undefined) patch.confThreshold = Math.min(0.95, Math.max(0.1, Number(b.confThreshold) || 0.6));
  if (b.silencePromptMs) patch.silencePromptMs = Number(b.silencePromptMs);
  if (b.silenceEndMs) patch.silenceEndMs = Number(b.silenceEndMs);
  if (b.noiseDefault !== undefined) patch.noiseDefault = !!b.noiseDefault;
  store.updateSettings(patch);
  res.json(store.settings);
  if (patch.ownerLang) ensureOwnerLang(store.settings.ownerLang).catch((e) => console.error(e));
});

/** Generate summaries in the owner's language for calls and Needs-You items that lack one. */
async function ensureOwnerLang(lang) {
  const jobs = [];
  for (const c of store.calls.values()) {
    if (c.facts && !c.summaries[lang] && c.endedAt) {
      jobs.push(llm.summarize(c.facts, lang, 'owner').then((r) => { c.summaries[lang] = r.text; store.touchCall(c); }));
    }
  }
  for (const n of store.needsYou) {
    n.summaries = n.summaries || {};
    if (!n.summaries[lang]) {
      jobs.push(llm.summarize({ products: [], note: n.reason }, lang, 'owner').then((r) => { n.summaries[lang] = r.text; store.updateNeed(n); }));
    }
  }
  await Promise.allSettled(jobs);
}

// ---- calls ----
api.post('/calls/:id/utterance', upload.single('audio'), async (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'no such active call' });
  if (!req.file) return res.status(400).json({ error: 'audio required' });
  res.status(202).json({ accepted: true });
  s.callerActivity('speaking'); // no silence prompts while we transcribe
  const stt = await transcribe({ audio: req.file.buffer, mime: req.file.mimetype || req.body.mime, langHint: null, keyterms: keyterms() });
  await s.handleUtterance({ text: stt.text, lang: stt.lang, confidence: stt.confidence });
});

api.post('/calls/:id/text', async (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'no such active call' });
  const text = String(req.body?.text || '').slice(0, 500);
  res.status(202).json({ accepted: true });
  await s.handleUtterance({ text, lang: req.body?.lang || null, confidence: 1, typed: true });
});

api.get('/calls', async (req, res) => {
  const lang = normLang(req.query.lang || store.settings.ownerLang, 'en-IN');
  await ensureOwnerLang(lang);
  res.json([...store.calls.values()].sort((a, b) => b.startedAt - a.startedAt));
});

// ---- orders ----
/** Order updates always go to the customer, in their language, from fixed templates. */
async function notifyOrder(order, status, payment) {
  if (!order.phone) return [];
  const common = { callId: order.callId, phone: order.phone, lang: order.lang };
  const vars = { name: order.callerName, order: order.id };
  const say = (key, extra = {}) => render(order.lang, key, { ...vars, ...extra });
  if (status === 'rejected') return [await sender.send({ ...common, kind: 'followup', text: say('waRejected') })];
  const approved = say('waApproved');
  if (payment === 'agent') {
    const text = `${approved}\n${say('waPayAgent', { total: order.total, upi: config.payment.upiId, payee: config.payment.payee })}`;
    return [await sender.send({ ...common, kind: 'payment', text, image: qrImagePath(order.id) })];
  }
  return [await sender.send({ ...common, kind: 'followup', text: `${approved}\n${say('waPayOwner')}` })];
}

async function decideOrder(req, res, status) {
  const existing = store.orders.find((x) => x.id === req.params.id);
  if (!existing) return res.status(404).json({ error: 'not found' });
  if (existing.status !== 'pending') return res.status(409).json({ error: `order already ${existing.status}` });
  const payment = status === 'approved' ? req.body?.payment : null;
  if (status === 'approved' && !['agent', 'owner'].includes(payment)) return res.status(400).json({ error: "payment must be 'agent' or 'owner'" });
  existing.payment = payment;
  const order = status === 'approved' ? approveOrder(existing.id) : rejectOrder(existing.id);
  for (const n of store.needsYou.filter((n) => n.orderId === order.id && n.status === 'open')) { n.status = 'done'; store.updateNeed(n); }
  const messages = await notifyOrder(order, status, payment);
  return res.json({ order, messages });
}
api.post('/orders/:id/approve', (req, res) => decideOrder(req, res, 'approved'));
api.post('/orders/:id/reject', (req, res) => decideOrder(req, res, 'rejected'));

// ---- questions for the owner ----
const findNeed = (req, res) => {
  const n = store.needsYou.find((x) => x.id === req.params.id);
  if (!n) res.status(404).json({ error: 'not found' });
  return n;
};
const markDone = (n) => { n.status = 'done'; store.updateNeed(n); };

api.post('/needs-you/:id/done', (req, res) => {
  const n = findNeed(req, res);
  if (n) { markDone(n); res.json(n); }
});

/** The owner's words, cleaned up and translated for review. Nothing is sent yet. */
api.post('/needs-you/:id/draft', async (req, res) => {
  const n = findNeed(req, res);
  if (!n) return;
  const original = String(req.body?.text || '').trim().slice(0, 1000);
  if (!original) return res.status(400).json({ error: 'text required' });
  const r = await llm.translate(original, n.lang);
  res.json({ original, draft: r.text, lang: n.lang, translated: r.translated, numbersMatch: r.numbersMatch });
});

const sendReply = (n, text) => sender.send({ callId: n.callId, phone: n.phone, lang: n.lang, kind: 'reply', text: `${render(n.lang, 'waReply')}\n${text}` });

/** Send the reviewed reply on WhatsApp, or as a (simulated) callback with a WhatsApp copy. */
api.post('/needs-you/:id/reply', async (req, res) => {
  const n = findNeed(req, res);
  if (!n) return;
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  const channel = req.body?.channel;
  if (!text || !['whatsapp', 'call'].includes(channel)) return res.status(400).json({ error: "text and channel ('whatsapp' or 'call') required" });
  if (!n.phone) return res.status(400).json({ error: 'no phone number for this caller' });

  if (channel === 'whatsapp') {
    const msg = await sendReply(n, text);
    n.replies.push({ channel, text, messageId: msg.id, status: msg.status, ts: Date.now() });
    // If delivery fails later, the message.updated listener below reopens the question.
    markDone(n);
    return res.json({ need: n, message: msg });
  }

  if (isRinging(n.phone)) return res.status(409).json({ error: 'already ringing this customer' });
  const reply = { channel, text, status: 'ringing', ts: Date.now() };
  // The customer has the answer if they picked up, or if the WhatsApp copy has not failed.
  const settle = () => {
    if (reply.status === 'answered' || (reply.status !== 'ringing' && reply.whatsapp !== 'failed')) markDone(n);
    else store.updateNeed(n);
  };
  // Ring before the first await, so a second click sees this call as already ringing.
  const cb = ringCustomer({ phone: n.phone, lang: n.lang, text, onDone: (status) => { reply.status = status; settle(); } });
  reply.status = cb.status;
  const msg = await sendReply(n, text);
  reply.messageId = msg.id;
  reply.whatsapp = msg.status;
  n.replies.push(reply);
  settle();
  res.json({ need: n, callback: cb, message: msg });
});

store.on('event', ({ type, payload }) => {
  if (type !== 'message.updated') return;
  for (const n of store.needsYou) {
    const reply = n.replies?.find((r) => r.messageId === payload.id);
    if (!reply) continue;
    // For a callback, `status` is the call's outcome and `whatsapp` is the copy's delivery.
    if (reply.channel === 'call') reply.whatsapp = payload.status;
    else reply.status = payload.status;
    reply.error = payload.error;
    // Reopen only if nothing reached them. While ringing, the call's outcome decides.
    if (payload.status === 'failed' && !['answered', 'ringing'].includes(reply.status)) n.status = 'open';
    store.updateNeed(n);
  }
});

// ---- shop details ----
api.get('/shop-notes', (_req, res) => res.json(store.shopNotes));
api.post('/shop-notes', (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text || text.length > 20000) return res.status(400).json({ error: 'text required (max 20,000 characters)' });
  res.json({ added: store.addNotes(text, req.body?.lang ? normLang(req.body.lang, null) : null) });
});
api.delete('/shop-notes/:id', (req, res) => (store.removeNote(req.params.id) ? res.json({ ok: true }) : res.status(404).json({ error: 'not found' })));

// ---- restock dates ----
api.put('/inventory/:id/restock', (req, res) => {
  const p = store.product(req.params.id);
  if (!p) return res.status(404).json({ error: 'not found' });
  const date = req.body?.date || null;
  if (date && !isValidRestockDate(date)) return res.status(400).json({ error: 'date must be today or later (YYYY-MM-DD)' });
  p.restockDate = date;
  store.inventoryChanged([p.id]);
  res.json(pubProduct(p));
});

// ---- owner voice updates ----
async function ownerPending(text, lang) {
  const raw = await llm.parseOwnerUpdate(text);
  return buildPending({ transcript: text, lang, raw });
}
/** One clip (30 s max for Sarvam) to text, for shop details and spoken replies. */
api.post('/owner/transcribe', upload.single('audio'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'audio required' });
  if (providerStatus().stt === 'mock') return res.status(503).json({ error: 'Voice needs a Sarvam API key. Type or upload a text file instead.' });
  const stt = await transcribe({ audio: req.file.buffer, mime: req.file.mimetype, langHint: null, keyterms: keyterms() });
  if (stt.error) return res.status(502).json({ error: 'Speech-to-text failed. Try again.' });
  res.json({ text: stt.text, lang: stt.lang });
});
api.post('/owner/voice', upload.single('audio'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'audio required' });
  const stt = await transcribe({ audio: req.file.buffer, mime: req.file.mimetype, langHint: null, keyterms: keyterms() });
  if (!stt.text) return res.json({ error: 'unclear', message: "Couldn't hear that clearly. Try again or type it." });
  res.json(await ownerPending(stt.text, stt.lang));
});
api.post('/owner/text', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ error: 'text required' });
  res.json(await ownerPending(text, null));
});
api.post('/owner/changes/:id/confirm', (req, res) => { const c = confirmChange(req.params.id); c ? res.json(c) : res.status(404).json({ error: 'not found' }); });
api.post('/owner/changes/:id/cancel', (req, res) => { const c = cancelChange(req.params.id); c ? res.json(c) : res.status(404).json({ error: 'not found' }); });

api.get('/demand', (req, res) => res.json(unmetDemand(Number(req.query.days) || 7)));

api.post('/reset', (_req, res) => {
  sessions.clear();
  resetCallbacks();
  store.reset();
  store.emitEvent('reset', {});
  res.json({ ok: true });
});
