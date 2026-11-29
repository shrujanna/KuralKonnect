// Owner voice update -> proposed change set (applied only after Confirm).
import { store, nextId } from '../state/store.js';
import { matchProduct } from './matcher.js';
import { parseOwnerUpdate, parseRestockDate } from './nlu.mock.js';
import { isoDate } from '../state/seed.js';

export const isValidRestockDate = (v, now = new Date()) => /^\d{4}-\d{2}-\d{2}$/.test(String(v))
  && !Number.isNaN(Date.parse(`${v}T00:00:00`)) && isoDate(new Date(`${v}T00:00:00`)) === v && v >= isoDate(now);

export const OWNER_SYSTEM = (products, now = new Date()) => `You convert a shop owner's spoken stock update (any Indian language, mixed with English) into JSON.
Products: ${JSON.stringify(products.map((p) => ({ id: p.id, name: p.name, stock: p.stock, price: p.price })))}
Today is ${isoDate(now)} (${now.toLocaleDateString('en-IN', { weekday: 'long' })}).
Return {"changes":[{"productId": string, "field": "stock"|"price"|"restock", "value": number (for restock: "YYYY-MM-DD"), "mode": "set"|"add"}], "unclear":[string]}
If the owner says when a sold-out item will be back, use field "restock" with that date; never guess a date.
Rules: "sold out"/"khatam"/"nahi hai" -> stock set 0. "N aaye"/"N new" -> stock add N. A rupee amount for a product -> price set. If new stock arrived with NO count stated, only emit the price change if given, do NOT invent a stock number. "naye recliners aaye hain, 24,000 rupaye" -> price of the recliner = 24000. Put anything you could not map in "unclear". JSON only.`;

export function changesFromRules(text) {
  const changes = [], unclear = [];
  let last = null; // "new recliners arrived, 24,000 rupees": the price clause refers to the previous product
  for (const c of parseOwnerUpdate(text)) {
    const m = matchProduct(store.products, { phrase: c.clause, raw: c.clause });
    const back = parseRestockDate(c.clause);
    if (back) { c.amount = null; c.stock = null; }
    let p = m.status === 'match' ? m.product : null;
    if (p) last = p;
    else if (last && (back || c.amount != null || c.stock != null || c.soldOut)) p = last;
    if (!p) { unclear.push(c.clause); continue; }
    let used = false;
    if (back) { changes.push({ productId: p.id, field: 'restock', value: back, mode: 'set' }); used = true; }
    if (c.soldOut) { changes.push({ productId: p.id, field: 'stock', value: 0, mode: 'set' }); used = true; }
    if (c.amount != null) { changes.push({ productId: p.id, field: 'price', value: c.amount, mode: 'set' }); used = true; }
    if (!used && c.stock != null) { changes.push({ productId: p.id, field: 'stock', value: c.stock, mode: 'set' }); used = true; }
    // A clause that only names a product (e.g. "naye recliners aaye hain") is context for the next clause, not an error.
    if (!used && m.status !== 'match') unclear.push(c.clause);
  }
  return { changes, unclear };
}

/** Validate an LLM/rule result and turn it into a diff card with from/to values. */
export function buildPending({ transcript, lang, raw }) {
  const items = [];
  const unclear = [...(raw.unclear || [])];
  for (const ch of raw.changes || []) {
    const p = store.product(ch.productId);
    const restock = ch.field === 'restock';
    const v = restock ? ch.value : Number(ch.value);
    const ok = restock ? isValidRestockDate(v) : ['stock', 'price'].includes(ch.field) && Number.isFinite(v) && v >= 0;
    if (!p || !ok) { unclear.push(JSON.stringify(ch)); continue; }
    const from = restock ? p.restockDate || null : p[ch.field];
    const to = !restock && ch.mode === 'add' ? from + v : v;
    if (from === to) continue;
    items.push({ productId: p.id, name: p.name, field: ch.field, from, to });
  }
  const pending = { id: nextId('CHG'), transcript, lang, items, unclear, status: 'pending', ts: Date.now() };
  store.pendingChanges.set(pending.id, pending);
  store.emitEvent('change.pending', pending);
  return pending;
}

export function confirmChange(id) {
  const c = store.pendingChanges.get(id);
  if (!c || c.status !== 'pending') return c || null;
  const touched = new Set();
  for (const it of c.items) {
    const p = store.product(it.productId);
    if (it.field === 'restock') p.restockDate = it.to;
    else p[it.field] = it.to;
    if (it.field === 'stock' && it.to > 0) p.restockDate = null; // it is back
    touched.add(p.id);
  }
  c.status = 'applied';
  store.inventoryChanged([...touched]);
  store.emitEvent('change.resolved', c);
  return c;
}

export function cancelChange(id) {
  const c = store.pendingChanges.get(id);
  if (!c || c.status !== 'pending') return c || null;
  c.status = 'cancelled';
  store.emitEvent('change.resolved', c);
  return c;
}
