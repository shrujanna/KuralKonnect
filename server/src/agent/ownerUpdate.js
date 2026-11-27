// Owner voice update -> proposed change set (applied only after Confirm).
import { store, nextId } from '../state/store.js';
import { matchProduct } from './matcher.js';
import { parseOwnerUpdate } from './nlu.mock.js';

export const OWNER_SYSTEM = (products) => `You convert a shop owner's spoken stock update (any Indian language, mixed with English) into JSON.
Products: ${JSON.stringify(products.map((p) => ({ id: p.id, name: p.name, stock: p.stock, price: p.price })))}
Return {"changes":[{"productId": string, "field": "stock"|"price", "value": number, "mode": "set"|"add"}], "unclear":[string]}
Rules: "sold out"/"khatam"/"nahi hai" -> stock set 0. "N aaye"/"N new" -> stock add N. A rupee amount for a product -> price set. If new stock arrived with NO count stated, only emit the price change if given, do NOT invent a stock number. "naye recliners aaye hain, 24,000 rupaye" -> price of the recliner = 24000. Put anything you could not map in "unclear". JSON only.`;

export function changesFromRules(text) {
  const changes = [], unclear = [];
  let last = null; // "new recliners arrived, 24,000 rupees": the price clause refers to the previous product
  for (const c of parseOwnerUpdate(text)) {
    const m = matchProduct(store.products, { phrase: c.clause, raw: c.clause });
    let p = m.status === 'match' ? m.product : null;
    if (p) last = p;
    else if (last && (c.amount != null || c.stock != null || c.soldOut)) p = last;
    if (!p) { unclear.push(c.clause); continue; }
    let used = false;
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
    const v = Number(ch.value);
    if (!p || !['stock', 'price'].includes(ch.field) || !Number.isFinite(v) || v < 0) { unclear.push(JSON.stringify(ch)); continue; }
    const from = p[ch.field];
    const to = ch.mode === 'add' ? from + v : v;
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
    p[it.field] = it.to;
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
