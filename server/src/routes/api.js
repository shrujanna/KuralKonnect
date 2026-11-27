import express from 'express';
import multer from 'multer';
import { store } from '../state/store.js';
import { sessions } from '../ws/hub.js';
import { approveOrder, rejectOrder, avail, slotLabel } from '../agent/inventory.js';
import { unmetDemand } from '../agent/demand.js';
import { buildPending, confirmChange, cancelChange } from '../agent/ownerUpdate.js';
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
    slots: store.slots, demand: unmetDemand(7),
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

// ---- orders / needs-you ----
async function queueFollowUp(order, status) {
  const call = store.calls.get(order.callId);
  if (!call?.summarySent) return null; // caller never opted in to WhatsApp messages
  const facts = {
    products: order.items.map((i) => ({ name: i.name, price: i.price, available: avail(store.product(i.productId)) })),
    callerName: order.callerName,
    delivery: { slot: slotLabel(store.slots.find((s) => s.id === order.delivery.slotId) || { date: order.delivery.date, label: order.delivery.slotLabel }, 'en-IN'), locality: order.locality, charge: order.delivery.charge },
    order: { id: order.id, status, statusText: status === 'approved' ? 'approved by the owner' : 'could not be confirmed', total: order.total },
    callback: false,
  };
  const r = await llm.summarize(facts, order.lang, 'caller');
  return sender.send({ callId: order.callId, lang: order.lang, text: r.text, kind: 'followup' });
}

api.post('/orders/:id/approve', async (req, res) => {
  const o = approveOrder(req.params.id);
  if (!o) return res.status(404).json({ error: 'not found' });
  for (const n of store.needsYou.filter((n) => n.orderId === o.id && n.status === 'open')) { n.status = 'done'; store.updateNeed(n); }
  const msg = await queueFollowUp(o, 'approved');
  res.json({ order: o, followUp: msg });
});
api.post('/orders/:id/reject', async (req, res) => {
  const o = rejectOrder(req.params.id);
  if (!o) return res.status(404).json({ error: 'not found' });
  for (const n of store.needsYou.filter((n) => n.orderId === o.id && n.status === 'open')) { n.status = 'done'; store.updateNeed(n); }
  const msg = await queueFollowUp(o, 'rejected');
  res.json({ order: o, followUp: msg });
});
api.post('/needs-you/:id/done', (req, res) => {
  const n = store.needsYou.find((x) => x.id === req.params.id);
  if (!n) return res.status(404).json({ error: 'not found' });
  n.status = 'done'; store.updateNeed(n);
  res.json(n);
});

// ---- owner voice updates ----
async function ownerPending(text, lang) {
  const raw = await llm.parseOwnerUpdate(text);
  return buildPending({ transcript: text, lang, raw });
}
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
  store.reset();
  store.emitEvent('reset', {});
  res.json({ ok: true });
});
